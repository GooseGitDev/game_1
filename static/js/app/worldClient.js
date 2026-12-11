import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { DEBUG_CONFIG } from './debugClient.js';
import { buildSurfaceNetsGeometry } from './isosurfaceClient.js';
import { getProceduralTexture } from './textureFactoryClient.js';

export const CHUNK_SIZE = 24;
export const VOXEL_SIZE = 1.5;
export const VIEW_RADIUS = 2;
export const VIEW_RADIUS_Y = 2;
export const SEA_LEVEL = -2.0;

export let AMBIENT_LIGHT_SCALE = 1.0;
export let CAVE_DARKNESS_SCALE = 2.0;
export let TORCH_LIGHT_INTENSITY = 6.0;

export function setLightingParams({ ambientScale, caveDarkness, torchIntensity }) {
    if (ambientScale !== undefined) AMBIENT_LIGHT_SCALE = ambientScale;
    if (caveDarkness !== undefined) CAVE_DARKNESS_SCALE = caveDarkness;
    if (torchIntensity !== undefined) TORCH_LIGHT_INTENSITY = torchIntensity;
}

export function getActiveTerrainMeshes() {
    const meshes = new Array();
    for (const group of loadedChunks.values()) {
        const m = group.getObjectByName('terrainMesh');
        if (m) meshes.push(m);
    }
    return meshes;
}

export const CHUNK_PROP_POPULATION = {
    trees:  { min: 2, max: 11, minScale: 0.75, maxScale: 1.40, clearRadius: 6.0, heightPad: 7.2, radiusPad: 1.8 },
    rocks:  { min: 2, max: 11, minScale: 0.55, maxScale: 1.45, clearRadius: 4.0, heightPad: 1.2, radiusPad: 1.0 },
    bushes: { min: 3, max: 11, minScale: 0.65, maxScale: 1.25, clearRadius: 4.0, heightPad: 1.2, radiusPad: 0.9 }
};

export function getMaxActiveProps(propKey) {
    const activeChunks = ((VIEW_RADIUS * 2 + 1) ** 2) * (VIEW_RADIUS_Y * 2 + 1);
    return activeChunks * (CHUNK_PROP_POPULATION[propKey]?.max || 6);
}

const loadedChunks = new Map();
const chunkPropData = new Map();
export const clientTerrainEdits = new Map();
const clientFloodedVoxels = new Map(); // "gx:gy:gz" -> currentWaterLevelY
const activeFloodWaves = new Array();
let originAxesGroup = null;

function seededHash(seed, a, b, c = 0) {
    let h = Math.imul(seed ^ a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export function getActiveChunkProps() {
    return chunkPropData;
}

export function getBaseSurfaceY(seed, x, z) {
    const s = seed * 0.013;
    let continent =
        Math.sin(x * 0.0045 + s) * 14.0 +
        Math.cos(z * 0.0045 - s * 0.7) * 14.0 +
        Math.sin((x + z) * 0.0025 + s) * 10.0;

    continent += 8.0 * Math.exp(-(x * x + z * z) / 2200.0);

    const ridgeRaw = 1.0 - Math.abs(Math.sin(x * 0.018 - s) * Math.cos(z * 0.018 + s));
    const mountainMask = Math.max(0.0, (continent - 2.0) / 18.0);
    const mountains = Math.pow(ridgeRaw, 2.2) * 24.0 * mountainMask;

    const hills = Math.sin(x * 0.07 - s * 2.0) * 2.0 + Math.cos(z * 0.065 + s) * 2.0;
    return continent + mountains + hills;
}

function getBaseTerrainDensity(seed, x, y, z) {
    const surfY = getBaseSurfaceY(seed, x, z);
    let d = Math.max(-2.5, y - surfY);

    const s = seed * 0.017;
    d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

    const caveRegion = Math.sin(x * 0.009 + s) * Math.cos(z * 0.009 - s);
    if (y < surfY + 1.0 && caveRegion > 0.25) {
        const w1 = Math.sin(x * 0.045 + y * 0.13 + Math.sin(z * 0.03 + s) * 1.6);
        const w2 = Math.cos(z * 0.045 - y * 0.12 + Math.cos(x * 0.03 - s) * 1.6);
        const tubeDist = Math.hypot(w1, w2);
        const tunnelRadius = 0.42 * Math.min(1.0, (caveRegion - 0.25) * 3.0);
        if (tubeDist < tunnelRadius) {
            d += (1.0 - tubeDist / tunnelRadius) * 10.0;
        }
    }
    return d;
}

export function getDensity(seed, x, y, z) {
    let d = getBaseTerrainDensity(seed, x, y, z);

    const cx = Math.floor(x / CHUNK_SIZE);
    const cy = Math.floor(y / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -1; dz <= 1; dz++) {
                const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
                if (!edits) continue;
                for (const ed of edits) {
                    const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
                    if (dist < ed.r) {
                        const falloff = 1.0 - dist / ed.r;
                        d += ed.strength * (falloff * falloff);
                    }
                }
            }
        }
    }
    return d;
}

export function isPointWater(seed, x, y, z) {
    if (getDensity(seed, x, y, z) < 0.0) return false;
    const gx = Math.round(x / VOXEL_SIZE);
    const gy = Math.round(y / VOXEL_SIZE);
    const gz = Math.round(z / VOXEL_SIZE);
    const floodTop = clientFloodedVoxels.get(`${gx}:${gy}:${gz}`);
    if (floodTop !== undefined) return y <= floodTop;
    return y <= SEA_LEVEL && getBaseTerrainDensity(seed, x, y, z) > 0.0;
}

let sunLight = null;
let hemiLight = null;
let skyDome = null;

const DAY_SKY = new THREE.Color(0x6ba4d9);
const DUSK_SKY = new THREE.Color(0xd96b43);
const NIGHT_SKY = new THREE.Color(0x05070c);
const CAVE_FOG = new THREE.Color(0x030407);
const WATER_FOG = new THREE.Color(0x0b3a4a);
const workColor = new THREE.Color();

export function initWorldScene(scene) {
    scene.background = NIGHT_SKY.clone();
    scene.fog = new THREE.FogExp2(0x05070c, 0.014);

    hemiLight = new THREE.HemisphereLight(0x88aacc, 0x1a221a, 0.25);
    scene.add(hemiLight);

    sunLight = new THREE.DirectionalLight(0xfff5e4, 1.6);
    sunLight.position.set(40, 80, 30);
    scene.add(sunLight);

    skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(240, 16, 12),
        new THREE.MeshBasicMaterial({ color: DAY_SKY, side: THREE.BackSide, fog: true })
    );
    scene.add(skyDome);

    originAxesGroup = new THREE.Group();
    originAxesGroup.add(makeAxisLine(0, 0.2, 0, 10, 0.2, 0, 0xff4d6d));
    originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 10.2, 0, 0x80ed99));
    originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 0.2, -10, 0x00ffcc));
    originAxesGroup.visible = DEBUG_CONFIG.enabled;
    scene.add(originAxesGroup);
}

export function updateDayNightLighting(scene, camera, registry) {
    if (!sunLight || !hemiLight) return;

    const t = registry.worldTime ?? 0.28;
    const sunAngle = (t - 0.25) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);

    sunLight.position.set(
        camera.position.x + Math.cos(sunAngle) * 90,
        camera.position.y + sunElev * 90,
        camera.position.z + 35
    );
    sunLight.target.position.copy(camera.position);
    sunLight.target.updateMatrixWorld();

    if (sunElev > 0.15) {
        const dayFactor = Math.min(1, (sunElev - 0.15) / 0.35);
        workColor.copy(DUSK_SKY).lerp(DAY_SKY, dayFactor);
    } else if (sunElev > -0.15) {
        const duskFactor = (sunElev + 0.15) / 0.30;
        workColor.copy(NIGHT_SKY).lerp(DUSK_SKY, duskFactor);
    } else {
        workColor.copy(NIGHT_SKY);
    }

    const surfY = getBaseSurfaceY(registry.seed, camera.position.x, camera.position.z);
    const depthUnderground = Math.max(0, surfY - camera.position.y);
    const rawFade = Math.min(1.0, (depthUnderground / 14.0) * CAVE_DARKNESS_SCALE);
    const caveExposure = Math.max(0.0, 1.0 - rawFade);

    workColor.lerp(CAVE_FOG, 1.0 - caveExposure);
    const inWater = isPointWater(registry.seed, camera.position.x, camera.position.y, camera.position.z);
    if (inWater) {
        workColor.copy(WATER_FOG).multiplyScalar(0.35 + 0.65 * Math.max(0, sunElev));
        scene.fog.density = 0.055;
    } else {
        scene.fog.density = 0.014 + (1.0 - caveExposure) * 0.022;
    }

    scene.background.copy(workColor);
    scene.fog.color.copy(workColor);
    if (skyDome) {
        skyDome.position.copy(camera.position);
        skyDome.material.color.copy(workColor);
    }

    const waterDim = inWater ? 0.55 : 1.0;
    const daySunIntensity = Math.max(0, sunElev) * 1.65 * caveExposure * waterDim;
    const moonIntensity = sunElev < 0 ? Math.min(0.18, -sunElev * 0.18) * caveExposure * waterDim : 0;
    sunLight.intensity = daySunIntensity + moonIntensity;
    sunLight.color.setHex(inWater ? 0x56b4d3 : (sunElev >= -0.05 ? 0xfff3dc : 0x6b8cce));

    const baseAmbient = (0.04 + Math.max(0, sunElev) * 0.22) * AMBIENT_LIGHT_SCALE;
    hemiLight.intensity = baseAmbient * (0.08 + 0.92 * caveExposure);
}

function makeAxisLine(x1, y1, z1, x2, y2, z2, colorHex) {
    const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]);
    return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: colorHex }));
}

function generateChunkProps3D(seed, cx, cy, cz) {
    const startX = cx * CHUNK_SIZE;
    const startY = cy * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;

    const midSurf = getBaseSurfaceY(seed, startX + 12, startZ + 12);
    if (startY > midSurf + 24 || startY + CHUNK_SIZE < midSurf - 24) {
        return { trees: { items: new Array(), sphere: null }, rocks: { items: new Array(), sphere: null }, bushes: { items: new Array(), sphere: null } };
    }

    return {
        trees:  scatterSurfaceProps3D(seed, cx, cy, cz, 10,  CHUNK_PROP_POPULATION.trees),
        rocks:  scatterSurfaceProps3D(seed, cx, cy, cz, 200, CHUNK_PROP_POPULATION.rocks),
        bushes: scatterSurfaceProps3D(seed, cx, cy, cz, 400, CHUNK_PROP_POPULATION.bushes)
    };
}

function scatterSurfaceProps3D(seed, cx, cy, cz, salt, cfg) {
    const items = new Array();
    const startX = cx * CHUNK_SIZE;
    const startY = cy * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const span = Math.max(0, cfg.max - cfg.min + 1);
    const count = cfg.min + Math.floor(seededHash(seed, cx * 31 + cy, cz, salt) * span);

    const bounds = new THREE.Box3();
    const ptMin = new THREE.Vector3();
    const ptMax = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
        const base = salt + i * 4;


        const wx = startX + seededHash(seed, cx, cz + cy, base + 1) * CHUNK_SIZE;
        const wz = startZ + seededHash(seed, cx + cy, cz, base + 2) * CHUNK_SIZE;
        if (Math.hypot(wx, wz) < cfg.clearRadius) continue;

        let wy = null;
        for (let y = startY + CHUNK_SIZE - 0.5; y >= startY; y -= 0.5) {
            if (y <= SEA_LEVEL + 0.3) break;
            const dFloor = getDensity(seed, wx, y, wz);
            const dAbove = getDensity(seed, wx, y + 1.2, wz);
            if (dFloor < 0 && dAbove > 0.4) {
                const dStepAbove = getDensity(seed, wx, y + 0.5, wz);
                const exactY = dStepAbove >= 0 ? y + 0.5 * (dStepAbove / (dStepAbove - dFloor)) : y;
                const solidFootprint =
                    getDensity(seed, wx + 0.6, exactY - 0.6, wz) < -0.2 &&
                    getDensity(seed, wx - 0.6, exactY - 0.6, wz) < -0.2 &&
                    getDensity(seed, wx, exactY - 0.6, wz + 0.6) < -0.2 &&
                    getDensity(seed, wx, exactY - 0.6, wz - 0.6) < -0.2;

                if (solidFootprint) {
                    wy = exactY - 0.12;
                }
                break;
            }
        }
        if (wy === null) continue;

        const yaw = seededHash(seed, cx, cz, base + 3) * Math.PI * 2;
        const scale = cfg.minScale + seededHash(seed, cx, cz, base + 4) * (cfg.maxScale - cfg.minScale);
        items.push({ x: wx, y: wy, z: wz, yaw, scale });

        const r = cfg.radiusPad * scale;
        ptMin.set(wx - r, wy - 0.5, wz - r);
        ptMax.set(wx + r, wy + cfg.heightPad * scale, wz + r);
        bounds.expandByPoint(ptMin);
        bounds.expandByPoint(ptMax);
    }

    const sphere = items.length > 0 ? bounds.getBoundingSphere(new THREE.Sphere()) : null;
    return { items, sphere };
}

const dirtyChunkKeys = new Set();
const appliedEditIds = new Set();

export function getAppliedEditCount() {
    return appliedEditIds.size;
}

// function markChunksAroundPointDirty(x, y, z, pad) {
//     const minCx = Math.floor((x - pad) / CHUNK_SIZE);
//     const maxCx = Math.floor((x + pad) / CHUNK_SIZE);
//     const minCy = Math.floor((y - pad) / CHUNK_SIZE);
//     const maxCy = Math.floor((y + pad) / CHUNK_SIZE);
//     const minCz = Math.floor((z - pad) / CHUNK_SIZE);
//     const maxCz = Math.floor((z + pad) / CHUNK_SIZE);

//     for (let ix = minCx; ix <= maxCx; ix++) {
//         for (let iy = minCy; iy <= maxCy; iy++) {
//             for (let iz = minCz; iz <= maxCz; iz++) {
//                 const nKey = `${ix}:${iy}:${iz}`;
//                 if (loadedChunks.has(nKey)) dirtyChunkKeys.add(nKey);
//             }
//         }
//     }
// }

function markChunksAroundPointDirty(x, y, z, pad) {
    const minCx = Math.floor((x - pad) / CHUNK_SIZE);
    const maxCx = Math.floor((x + pad) / CHUNK_SIZE);
    const minCy = Math.floor((y - pad) / CHUNK_SIZE);
    const maxCy = Math.floor((y + pad) / CHUNK_SIZE);
    const minCz = Math.floor((z - pad) / CHUNK_SIZE);
    const maxCz = Math.floor((z + pad) / CHUNK_SIZE);

    for (let ix = minCx; ix <= maxCx; ix++) {
        for (let iy = minCy; iy <= maxCy; iy++) {
            for (let iz = minCz; iz <= maxCz; iz++) {
                const nKey = `${ix}:${iy}:${iz}`;
                if (loadedChunks.has(nKey)) dirtyChunkKeys.add(nKey);
            }
        }
    }
}

const dirtyWaterChunkKeys = new Set();

function markWaterChunksAroundPointDirty(x, y, z, pad) {
    const minCx = Math.floor((x - pad) / CHUNK_SIZE);
    const maxCx = Math.floor((x + pad) / CHUNK_SIZE);
    const minCy = Math.floor((y - pad) / CHUNK_SIZE);
    const maxCy = Math.floor((y + pad) / CHUNK_SIZE);
    const minCz = Math.floor((z - pad) / CHUNK_SIZE);
    const maxCz = Math.floor((z + pad) / CHUNK_SIZE);

    for (let ix = minCx; ix <= maxCx; ix++) {
        for (let iy = minCy; iy <= maxCy; iy++) {
            for (let iz = minCz; iz <= maxCz; iz++) {
                const nKey = `${ix}:${iy}:${iz}`;
                if (loadedChunks.has(nKey)) dirtyWaterChunkKeys.add(nKey);
            }
        }
    }
}

// export function applyTerrainEdit(edit) {
//     if (!edit) return;
//     if (edit.id !== undefined) {
//         if (appliedEditIds.has(edit.id)) return;
//         appliedEditIds.add(edit.id);
//     }

//     const cx = Math.floor(edit.x / CHUNK_SIZE);
//     const cy = Math.floor(edit.y / CHUNK_SIZE);
//     const cz = Math.floor(edit.z / CHUNK_SIZE);
//     const key = `${cx}:${cy}:${cz}`;

//     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, new Array());
//     clientTerrainEdits.get(key).push(edit);

//     markChunksAroundPointDirty(edit.x, edit.y, edit.z, edit.r + VOXEL_SIZE * 2);

//     if (edit.flooded && Array.isArray(edit.flooded.voxels)) {
//         const startY = edit.flooded.start_y ?? SEA_LEVEL;
//         const targetY = edit.flooded.target_y ?? SEA_LEVEL;
//         for (const [fgx, fgy, fgz] of edit.flooded.voxels) {
//             clientFloodedVoxels.set(`${fgx}:${fgy}:${fgz}`, startY);
//             markChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
//         }
//         activeFloodWaves.push({
//             voxels: edit.flooded.voxels,
//             currentY: startY,
//             targetY: targetY,
//             lastRebuildY: startY
//         });
//     }
// }

// export function updateWorldChunks(scene, camera, registry) {
//     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

//     for (let i = activeFloodWaves.length - 1; i >= 0; i--) {
//         const w = activeFloodWaves[i];
//         w.currentY = Math.min(w.targetY, w.currentY + 1.8 * (1 / 60));
//         const shouldRemesh = (w.currentY - w.lastRebuildY >= 0.35) || (w.currentY >= w.targetY);

//         for (const [fgx, fgy, fgz] of w.voxels) {
//             clientFloodedVoxels.set(`${fgx}:${fgy}:${fgz}`, w.currentY);
//             if (shouldRemesh) {
//                 markChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
//             }
//         }
//         if (shouldRemesh) w.lastRebuildY = w.currentY;
//         if (w.currentY >= w.targetY) activeFloodWaves.splice(i, 1);
//     }

//     if (dirtyChunkKeys.size > 0) {
//         const lid = registry.freeCamDetached ? null : registry.localId;
//         const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//         const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//         const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//         let bestKey = null;
//         let bestDistSq = Infinity;
//         for (const key of dirtyChunkKeys) {
//             const [cx, cy, cz] = key.split(':').map(Number);
//             const wx = (cx + 0.5) * CHUNK_SIZE;
//             const wy = (cy + 0.5) * CHUNK_SIZE;
//             const wz = (cz + 0.5) * CHUNK_SIZE;
//             const dSq = (wx - px) ** 2 + (wy - py) ** 2 + (wz - pz) ** 2;
//             if (dSq < bestDistSq) {
//                 bestDistSq = dSq;
//                 bestKey = key;
//             }
//         }

//         if (bestKey) {
//             dirtyChunkKeys.delete(bestKey);
//             const [cx, cy, cz] = bestKey.split(':').map(Number);
//             const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//             scene.add(newGroup);

//             const oldGroup = loadedChunks.get(bestKey);
//             if (oldGroup) {
//                 scene.remove(oldGroup);
//                 oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             }
//             loadedChunks.set(bestKey, newGroup);
//             if (cy >= 0) {
//                 chunkPropData.set(bestKey, generateChunkProps3D(registry.seed, cx, cy, cz));
//             }
//         }
//     }

//     const lid = registry.freeCamDetached ? null : registry.localId;
//     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//     const centerCx = Math.floor(focusX / CHUNK_SIZE);
//     const centerCy = Math.floor(focusY / CHUNK_SIZE);
//     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

//     const needed = new Set();
//     const pendingBuilds = new Array();

//     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
//         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
//             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
//                 const cx = centerCx + dx;
//                 const cy = centerCy + dy;
//                 const cz = centerCz + dz;
//                 const key = `${cx}:${cy}:${cz}`;
//                 needed.add(key);

//                 if (!loadedChunks.has(key)) {
//                     const distSq = dx * dx + dy * dy + dz * dz;
//                     pendingBuilds.push({ cx, cy, cz, key, distSq });
//                 }
//             }
//         }
//     }

//     pendingBuilds.sort((a, b) => a.distSq - b.distSq);
//     const maxPerFrame = 2;
//     for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
//         const { cx, cy, cz, key } = pendingBuilds[i];
//         const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//         scene.add(chunkGroup);
//         loadedChunks.set(key, chunkGroup);
//         chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
//     }

//     for (const [key, group] of loadedChunks.entries()) {
//         if (!needed.has(key)) {
//             scene.remove(group);
//             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             loadedChunks.delete(key);
//             chunkPropData.delete(key);
//         } else {
//             const dbg = group.getObjectByName('debugChunkVisuals');
//             if (dbg) dbg.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;
//         }
//     }
// }

// export function updateWorldChunks(scene, camera, registry) {
//     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

//     // 1. Advance progressive rising flood waves (rebuilds ONLY lightweight waterMesh, never MeshBVH!)
//     for (let i = activeFloodWaves.length - 1; i >= 0; i--) {
//         const w = activeFloodWaves[i];
//         w.currentY = Math.min(w.targetY, w.currentY + 1.6 * (1 / 60));
//         const shouldRemesh = (w.currentY - w.lastRebuildY >= 0.65) || (w.currentY >= w.targetY);

//         for (const [fgx, fgy, fgz] of w.voxels) {
//             clientFloodedVoxels.set(`${fgx}:${fgy}:${fgz}`, w.currentY);
//             if (shouldRemesh) {
//                 markWaterChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
//             }
//         }
//         if (shouldRemesh) w.lastRebuildY = w.currentY;
//         if (w.currentY >= w.targetY) activeFloodWaves.splice(i, 1);
//     }

//     // 2. Fast water-only remesh pass (1 chunk per frame, zero BVH overhead)
//     if (dirtyWaterChunkKeys.size > 0) {
//         const wKey = dirtyWaterChunkKeys.values().next().value;
//         dirtyWaterChunkKeys.delete(wKey);
//         const group = loadedChunks.get(wKey);
//         if (group) {
//             const oldWater = group.getObjectByName('waterMesh');
//             if (oldWater) {
//                 group.remove(oldWater);
//                 if (oldWater.geometry) oldWater.geometry.dispose();
//             }
//             const [cx, cy, cz] = wKey.split(':').map(Number);
//             const newWater = buildWaterMeshForChunk(registry.seed, cx, cy, cz);
//             if (newWater) group.add(newWater);
//         }
//     }

//     // 3. Full terrain + BVH rebuild pass when pickaxe sculpts rock (1 chunk per frame)
//     if (dirtyChunkKeys.size > 0) {
//         const lid = registry.freeCamDetached ? null : registry.localId;
//         const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//         const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//         const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//         let bestKey = null;
//         let bestDistSq = Infinity;
//         for (const key of dirtyChunkKeys) {
//             const [cx, cy, cz] = key.split(':').map(Number);
//             const wx = (cx + 0.5) * CHUNK_SIZE;
//             const wy = (cy + 0.5) * CHUNK_SIZE;
//             const wz = (cz + 0.5) * CHUNK_SIZE;
//             const dSq = (wx - px) ** 2 + (wy - py) ** 2 + (wz - pz) ** 2;
//             if (dSq < bestDistSq) {
//                 bestDistSq = dSq;
//                 bestKey = key;
//             }
//         }

//         if (bestKey) {
//             dirtyChunkKeys.delete(bestKey);
//             const [cx, cy, cz] = bestKey.split(':').map(Number);
//             const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//             scene.add(newGroup);

//             const oldGroup = loadedChunks.get(bestKey);
//             if (oldGroup) {
//                 scene.remove(oldGroup);
//                 oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             }
//             loadedChunks.set(bestKey, newGroup);
//             if (cy >= 0) {
//                 chunkPropData.set(bestKey, generateChunkProps3D(registry.seed, cx, cy, cz));
//             }
//         }
//     }

//     const lid = registry.freeCamDetached ? null : registry.localId;
//     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//     const centerCx = Math.floor(focusX / CHUNK_SIZE);
//     const centerCy = Math.floor(focusY / CHUNK_SIZE);
//     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

//     const needed = new Set();
//     const pendingBuilds = new Array();

//     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
//         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
//             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
//                 const cx = centerCx + dx;
//                 const cy = centerCy + dy;
//                 const cz = centerCz + dz;
//                 const key = `${cx}:${cy}:${cz}`;
//                 needed.add(key);

//                 if (!loadedChunks.has(key)) {
//                     const distSq = dx * dx + dy * dy + dz * dz;
//                     pendingBuilds.push({ cx, cy, cz, key, distSq });
//                 }
//             }
//         }
//     }

//     pendingBuilds.sort((a, b) => a.distSq - b.distSq);
//     const maxPerFrame = 2;
//     for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
//         const { cx, cy, cz, key } = pendingBuilds[i];
//         const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//         scene.add(chunkGroup);
//         loadedChunks.set(key, chunkGroup);
//         chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
//     }

//     for (const [key, group] of loadedChunks.entries()) {
//         if (!needed.has(key)) {
//             scene.remove(group);
//             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             loadedChunks.delete(key);
//             chunkPropData.delete(key);
//         } else {
//             const dbg = group.getObjectByName('debugChunkVisuals');
//             if (dbg) dbg.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;
//         }
//     }
// }

// function buildWaterMeshForChunk(seed, cx, cy, cz) {
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;
//     if (startY > SEA_LEVEL + VOXEL_SIZE * 2) return null;

//     const waterGeom = buildSurfaceNetsGeometry(
//         CHUNK_SIZE + VOXEL_SIZE * 2,
//         VOXEL_SIZE,
//         startX,
//         startY,
//         startZ,
//         (wx, wy, wz) => {
//             const terrainD = getDensity(seed, wx, wy, wz);
//             // Deeper shoreline penetration (-2.3 into rock) hides ocean/tunnel edges cleanly under terrain
//             if (terrainD < -2.3) return 1.0;

//             const gx = Math.round(wx / VOXEL_SIZE);
//             const gy = Math.round(wy / VOXEL_SIZE);
//             const gz = Math.round(wz / VOXEL_SIZE);

//             let waterTop = null;
//             if (wy <= SEA_LEVEL + VOXEL_SIZE && getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz) > 0.0) {
//                 waterTop = SEA_LEVEL;
//             } else {
//                 const checkGy = wy > SEA_LEVEL ? gy - 1 : gy;
//                 const keys = new Array(
//                     `${gx}:${checkGy}:${gz}`,
//                     `${gx + 1}:${checkGy}:${gz}`, `${gx - 1}:${checkGy}:${gz}`,
//                     `${gx}:${checkGy}:${gz + 1}`, `${gx}:${checkGy}:${gz - 1}`
//                 );
//                 for (const k of keys) {
//                     if (clientFloodedVoxels.has(k)) {
//                         waterTop = clientFloodedVoxels.get(k);
//                         break;
//                     }
//                 }
//                 if (waterTop === null && wy <= SEA_LEVEL + VOXEL_SIZE) {
//                     if (
//                         getBaseTerrainDensity(seed, wx + VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                         getBaseTerrainDensity(seed, wx - VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                         getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz + VOXEL_SIZE) > 0.0 ||
//                         getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz - VOXEL_SIZE) > 0.0
//                     ) {
//                         waterTop = SEA_LEVEL;
//                     }
//                 }
//             }

//             if (waterTop === null) return 1.0;
//             return wy - waterTop;
//         }
//     );

//     if (!waterGeom) return null;
//     const waterTex = getProceduralTexture('water', 64, 2, 2);
//     const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
//         map: waterTex,
//         transparent: true,
//         opacity: 0.68,
//         roughness: 0.14,
//         metalness: 0.12,
//         depthWrite: false,
//         polygonOffset: true,
//         polygonOffsetFactor: -2,
//         side: THREE.FrontSide
//     }));
//     waterMesh.name = 'waterMesh';
//     return waterMesh;
// }


// function buildTerrainChunk3D(seed, cx, cy, cz) {
//     const group = new THREE.Group();
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;

//     const geom = buildSurfaceNetsGeometry(
//         CHUNK_SIZE + VOXEL_SIZE * 2,
//         VOXEL_SIZE,
//         startX,
//         startY,
//         startZ,
//         (wx, wy, wz) => getDensity(seed, wx, wy, wz)
//     );

//     if (geom) {
//         geom.boundsTree = new MeshBVH(geom);

//         const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
//         const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
//             map: terrainTex,
//             bumpMap: terrainTex,
//             bumpScale: 0.08,
//             flatShading: true,
//             roughness: 0.92,
//             side: THREE.DoubleSide
//         }));
//         mesh.name = 'terrainMesh';
//         mesh.updateMatrixWorld();
//         group.add(mesh);

//         const debugGroup = new THREE.Group();
//         debugGroup.name = 'debugChunkVisuals';
//         debugGroup.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;

//         const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
//             color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
//         }));
//         debugGroup.add(wire);

//         const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
//         const cubeLine = new THREE.LineSegments(
//             cubeEdges,
//             new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
//         );
//         cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
//         debugGroup.add(cubeLine);

//         group.add(debugGroup);
//     }

//     if (startY <= SEA_LEVEL + VOXEL_SIZE * 2) {
//         const waterGeom = buildSurfaceNetsGeometry(
//             CHUNK_SIZE + VOXEL_SIZE * 2,
//             VOXEL_SIZE,
//             startX,
//             startY,
//             startZ,
//             (wx, wy, wz) => {
//                 const terrainD = getDensity(seed, wx, wy, wz);
//                 if (terrainD < -1.4) return 1.0;

//                 const gx = Math.round(wx / VOXEL_SIZE);
//                 const gy = Math.round(wy / VOXEL_SIZE);
//                 const gz = Math.round(wz / VOXEL_SIZE);

//                 let waterTop = null;
//                 if (wy <= SEA_LEVEL + VOXEL_SIZE && getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz) > 0.0) {
//                     waterTop = SEA_LEVEL;
//                 } else {
//                     const checkGy = wy > SEA_LEVEL ? gy - 1 : gy;
//                     const keys = new Array(
//                         `${gx}:${checkGy}:${gz}`,
//                         `${gx + 1}:${checkGy}:${gz}`, `${gx - 1}:${checkGy}:${gz}`,
//                         `${gx}:${checkGy}:${gz + 1}`, `${gx}:${checkGy}:${gz - 1}`
//                     );
//                     for (const k of keys) {
//                         if (clientFloodedVoxels.has(k)) {
//                             waterTop = clientFloodedVoxels.get(k);
//                             break;
//                         }
//                     }
//                     if (waterTop === null && wy <= SEA_LEVEL + VOXEL_SIZE) {
//                         if (
//                             getBaseTerrainDensity(seed, wx + VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                             getBaseTerrainDensity(seed, wx - VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                             getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz + VOXEL_SIZE) > 0.0 ||
//                             getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz - VOXEL_SIZE) > 0.0
//                         ) {
//                             waterTop = SEA_LEVEL;
//                         }
//                     }
//                 }

//                 if (waterTop === null) return 1.0;
//                 return wy - waterTop;
//             }
//         );

//         if (waterGeom) {
//             const waterTex = getProceduralTexture('water', 64, 2, 2);
//             const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
//                 map: waterTex,
//                 transparent: true,
//                 opacity: 0.68,
//                 roughness: 0.14,
//                 metalness: 0.12,
//                 depthWrite: false,
//                 polygonOffset: true,
//                 polygonOffsetFactor: -2,
//                 side: THREE.FrontSide
//             }));
//             waterMesh.name = 'waterMesh';
//             group.add(waterMesh);
//         }
//     }

//     return group;
// }


// export const WATER_VOXEL_SIZE = 3.0; // 9.4x fewer samples than 1.5m terrain for instant water remeshing
// const clientFloodVisited = new Set();
// const activeFloodSpread = new Array(); // { queue: Array, voxels: Array, currentY: number, targetY: number, lastRebuildY: number }

// export function applyTerrainEdit(edit) {
//     if (!edit) return;
//     if (edit.id !== undefined) {
//         if (appliedEditIds.has(edit.id)) return;
//         appliedEditIds.add(edit.id);
//     }

//     const cx = Math.floor(edit.x / CHUNK_SIZE);
//     const cy = Math.floor(edit.y / CHUNK_SIZE);
//     const cz = Math.floor(edit.z / CHUNK_SIZE);
//     const key = `${cx}:${cy}:${cz}`;

//     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, new Array());
//     clientTerrainEdits.get(key).push(edit);

//     markChunksAroundPointDirty(edit.x, edit.y, edit.z, edit.r + VOXEL_SIZE * 2);

//     if (edit.breach) {
//         const b = edit.breach;
//         const gx0 = Math.round(b.x / VOXEL_SIZE);
//         const gy0 = Math.round(b.y / VOXEL_SIZE);
//         const gz0 = Math.round(b.z / VOXEL_SIZE);
//         const seedQueue = new Array();
//         for (let dx = -2; dx <= 2; dx++) {
//             for (let dy = -2; dy <= 2; dy++) {
//                 for (let dz = -2; dz <= 2; dz++) {
//                     const k = `${gx0 + dx}:${gy0 + dy}:${gz0 + dz}`;
//                     if (!clientFloodVisited.has(k)) {
//                         clientFloodVisited.add(k);
//                         seedQueue.push([gx0 + dx, gy0 + dy, gz0 + dz]);
//                     }
//                 }
//             }
//         }
//         const startY = Math.min(b.target_y, b.y - 0.5);
//         activeFloodSpread.push({
//             queue: seedQueue,
//             voxels: new Array(),
//             currentY: startY,
//             targetY: b.target_y,
//             lastRebuildY: startY
//         });
//     }
// }

// export function updateWorldChunks(scene, camera, registry) {
//     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

//     // 1. Time-sliced client flood spread + rising waterline (35 voxels/frame, zero stutter)
//     for (let i = activeFloodSpread.length - 1; i >= 0; i--) {
//         const w = activeFloodSpread[i];
//         let budget = 35;
//         let expanded = false;

//         while (w.queue.length > 0 && budget > 0 && w.voxels.length < 450) {
//             const [cgx, cgy, cgz] = w.queue.shift();
//             budget--;
//             const wx = cgx * VOXEL_SIZE;
//             const wy = cgy * VOXEL_SIZE;
//             const wz = cgz * VOXEL_SIZE;
//             if (wy > w.targetY) continue;
//             if (getDensity(registry.seed, wx, wy, wz) < 0.0) continue;

//             w.voxels.push([cgx, cgy, cgz]);
//             clientFloodedVoxels.set(`${cgx}:${cgy}:${cgz}`, w.currentY);
//             expanded = true;

//             const neighbors = [
//                 [cgx + 1, cgy, cgz], [cgx - 1, cgy, cgz],
//                 [cgx, cgy - 1, cgz], [cgx, cgy + 1, cgz],
//                 [cgx, cgy, cgz + 1], [cgx, cgy, cgz - 1]
//             ];
//             for (const [nx, ny, nz] of neighbors) {
//                 const nk = `${nx}:${ny}:${nz}`;
//                 if (!clientFloodVisited.has(nk)) {
//                     clientFloodVisited.add(nk);
//                     w.queue.push([nx, ny, nz]);
//                 }
//             }
//         }

//         w.currentY = Math.min(w.targetY, w.currentY + 1.8 * (1 / 60));
//         const shouldRemesh = expanded || (w.currentY - w.lastRebuildY >= 0.65) || (w.currentY >= w.targetY);

//         for (const [fgx, fgy, fgz] of w.voxels) {
//             clientFloodedVoxels.set(`${fgx}:${fgy}:${fgz}`, w.currentY);
//             if (shouldRemesh) {
//                 markWaterChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, WATER_VOXEL_SIZE);
//             }
//         }
//         if (shouldRemesh) w.lastRebuildY = w.currentY;
//         if (w.queue.length === 0 && w.currentY >= w.targetY) {
//             activeFloodSpread.splice(i, 1);
//         }
//     }

//     // 2. Fast water-only remesh pass (1 chunk per frame at 3.0m water resolution)
//     if (dirtyWaterChunkKeys.size > 0) {
//         const wKey = dirtyWaterChunkKeys.values().next().value;
//         dirtyWaterChunkKeys.delete(wKey);
//         const group = loadedChunks.get(wKey);
//         if (group) {
//             const oldWater = group.getObjectByName('waterMesh');
//             if (oldWater) {
//                 group.remove(oldWater);
//                 if (oldWater.geometry) oldWater.geometry.dispose();
//             }
//             const [cx, cy, cz] = wKey.split(':').map(Number);
//             const newWater = buildWaterMeshForChunk(registry.seed, cx, cy, cz);
//             if (newWater) group.add(newWater);
//         }
//     }

//     // 3. Full terrain + BVH rebuild pass when pickaxe sculpts rock (1 chunk per frame)
//     if (dirtyChunkKeys.size > 0) {
//         const lid = registry.freeCamDetached ? null : registry.localId;
//         const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//         const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//         const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//         let bestKey = null;
//         let bestDistSq = Infinity;
//         for (const key of dirtyChunkKeys) {
//             const [cx, cy, cz] = key.split(':').map(Number);
//             const wx = (cx + 0.5) * CHUNK_SIZE;
//             const wy = (cy + 0.5) * CHUNK_SIZE;
//             const wz = (cz + 0.5) * CHUNK_SIZE;
//             const dSq = (wx - px) ** 2 + (wy - py) ** 2 + (wz - pz) ** 2;
//             if (dSq < bestDistSq) {
//                 bestDistSq = dSq;
//                 bestKey = key;
//             }
//         }

//         if (bestKey) {
//             dirtyChunkKeys.delete(bestKey);
//             const [cx, cy, cz] = bestKey.split(':').map(Number);
//             const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//             scene.add(newGroup);

//             const oldGroup = loadedChunks.get(bestKey);
//             if (oldGroup) {
//                 scene.remove(oldGroup);
//                 oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             }
//             loadedChunks.set(bestKey, newGroup);
//             if (cy >= 0) {
//                 chunkPropData.set(bestKey, generateChunkProps3D(registry.seed, cx, cy, cz));
//             }
//         }
//     }

//     const lid = registry.freeCamDetached ? null : registry.localId;
//     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//     const centerCx = Math.floor(focusX / CHUNK_SIZE);
//     const centerCy = Math.floor(focusY / CHUNK_SIZE);
//     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

//     const needed = new Set();
//     const pendingBuilds = new Array();

//     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
//         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
//             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
//                 const cx = centerCx + dx;
//                 const cy = centerCy + dy;
//                 const cz = centerCz + dz;
//                 const key = `${cx}:${cy}:${cz}`;
//                 needed.add(key);

//                 if (!loadedChunks.has(key)) {
//                     const distSq = dx * dx + dy * dy + dz * dz;
//                     pendingBuilds.push({ cx, cy, cz, key, distSq });
//                 }
//             }
//         }
//     }

//     pendingBuilds.sort((a, b) => a.distSq - b.distSq);
//     const maxPerFrame = 2;
//     for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
//         const { cx, cy, cz, key } = pendingBuilds[i];
//         const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//         scene.add(chunkGroup);
//         loadedChunks.set(key, chunkGroup);
//         chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
//     }

//     for (const [key, group] of loadedChunks.entries()) {
//         if (!needed.has(key)) {
//             scene.remove(group);
//             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             loadedChunks.delete(key);
//             chunkPropData.delete(key);
//         } else {
//             const dbg = group.getObjectByName('debugChunkVisuals');
//             if (dbg) dbg.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;
//         }
//     }
// }

// function buildWaterMeshForChunk(seed, cx, cy, cz) {
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;
//     if (startY > SEA_LEVEL + WATER_VOXEL_SIZE * 2) return null;

//     const waterGeom = buildSurfaceNetsGeometry(
//         CHUNK_SIZE + WATER_VOXEL_SIZE * 2,
//         WATER_VOXEL_SIZE,
//         startX,
//         startY,
//         startZ,
//         (wx, wy, wz) => {
//             const terrainD = getDensity(seed, wx, wy, wz);
//             if (terrainD < -2.3) return 1.0;

//             const gx = Math.round(wx / VOXEL_SIZE);
//             const gy = Math.round(wy / VOXEL_SIZE);
//             const gz = Math.round(wz / VOXEL_SIZE);

//             let waterTop = null;
//             if (wy <= SEA_LEVEL + WATER_VOXEL_SIZE && getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz) > 0.0) {
//                 waterTop = SEA_LEVEL;
//             } else {
//                 const checkGy = wy > SEA_LEVEL ? gy - 1 : gy;
//                 const keys = new Array(
//                     `${gx}:${checkGy}:${gz}`,
//                     `${gx + 1}:${checkGy}:${gz}`, `${gx - 1}:${checkGy}:${gz}`,
//                     `${gx}:${checkGy}:${gz + 1}`, `${gx}:${checkGy}:${gz - 1}`
//                 );
//                 for (const k of keys) {
//                     if (clientFloodedVoxels.has(k)) {
//                         waterTop = clientFloodedVoxels.get(k);
//                         break;
//                     }
//                 }
//                 if (waterTop === null && wy <= SEA_LEVEL + WATER_VOXEL_SIZE) {
//                     if (
//                         getBaseTerrainDensity(seed, wx + WATER_VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                         getBaseTerrainDensity(seed, wx - WATER_VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                         getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz + WATER_VOXEL_SIZE) > 0.0 ||
//                         getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz - WATER_VOXEL_SIZE) > 0.0
//                     ) {
//                         waterTop = SEA_LEVEL;
//                     }
//                 }
//             }

//             if (waterTop === null) return 1.0;
//             return wy - waterTop;
//         }
//     );

//     if (!waterGeom) return null;
//     const waterTex = getProceduralTexture('water', 64, 2, 2);
//     const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
//         map: waterTex,
//         transparent: true,
//         opacity: 0.68,
//         roughness: 0.14,
//         metalness: 0.12,
//         depthWrite: false,
//         polygonOffset: true,
//         polygonOffsetFactor: -2,
//         side: THREE.FrontSide
//     }));
//     waterMesh.name = 'waterMesh';
//     return waterMesh;
// }


export const WATER_VOXEL_SIZE = VOXEL_SIZE; // Match 1.5m terrain grid so water walls tuck cleanly inside rock
const clientFloodVisited = new Set();
const activeFloodSpread = new Array();

// export function applyTerrainEdit(edit) {
//     if (!edit) return;
//     if (edit.id !== undefined) {
//         if (appliedEditIds.has(edit.id)) return;
//         appliedEditIds.add(edit.id);
//     }

//     const cx = Math.floor(edit.x / CHUNK_SIZE);
//     const cy = Math.floor(edit.y / CHUNK_SIZE);
//     const cz = Math.floor(edit.z / CHUNK_SIZE);
//     const key = `${cx}:${cy}:${cz}`;

//     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, new Array());
//     clientTerrainEdits.get(key).push(edit);

//     markChunksAroundPointDirty(edit.x, edit.y, edit.z, edit.r + VOXEL_SIZE * 2);

//     if (edit.breach) {
//         const b = edit.breach;
//         const gx0 = Math.round(b.x / VOXEL_SIZE);
//         const gy0 = Math.round(b.y / VOXEL_SIZE);
//         const gz0 = Math.round(b.z / VOXEL_SIZE);
//         const seedQueue = new Array();

//         for (let dx = -2; dx <= 2; dx++) {
//             for (let dy = -2; dy <= 2; dy++) {
//                 for (let dz = -2; dz <= 2; dz++) {
//                     const cgx = gx0 + dx;
//                     const cgy = gy0 + dy;
//                     const cgz = gz0 + dz;
//                     const wx = cgx * VOXEL_SIZE;
//                     const wy = cgy * VOXEL_SIZE;
//                     const wz = cgz * VOXEL_SIZE;
//                     // Only seed dry carved tunnel air (never seed open ocean voxels!)
//                     if (wy <= b.target_y && getBaseTerrainDensity(1337, wx, wy, wz) <= 0.0) {
//                         const k = `${cgx}:${cgy}:${cgz}`;
//                         if (!clientFloodVisited.has(k)) {
//                             clientFloodVisited.add(k);
//                             seedQueue.push([cgx, cgy, cgz]);
//                         }
//                     }
//                 }
//             }
//         }

//         const startY = Math.min(b.target_y, b.y - 0.5);
//         activeFloodSpread.push({
//             queue: seedQueue,
//             voxels: new Array(),
//             currentY: startY,
//             targetY: b.target_y,
//             lastRebuildY: startY,
//             lastVoxelCount: 0
//         });
//     }
// }

// export function updateWorldChunks(scene, camera, registry) {
//     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

//     // 1. Time-sliced client flood spread + rising waterline (45 voxels/frame into dry tunnel only)
//     for (let i = activeFloodSpread.length - 1; i >= 0; i--) {
//         const w = activeFloodSpread[i];
//         let budget = 45;

//         while (w.queue.length > 0 && budget > 0 && w.voxels.length < 600) {
//             const [cgx, cgy, cgz] = w.queue.shift();
//             budget--;
//             const wx = cgx * VOXEL_SIZE;
//             const wy = cgy * VOXEL_SIZE;
//             const wz = cgz * VOXEL_SIZE;
//             if (wy > w.targetY) continue;
//             // Stop at open ocean boundary so flood budget fills 100% of your dug tunnel
//             if (getBaseTerrainDensity(registry.seed, wx, wy, wz) > 0.0) continue;
//             if (getDensity(registry.seed, wx, wy, wz) < 0.0) continue;

//             w.voxels.push([cgx, cgy, cgz]);
//             clientFloodedVoxels.set(`${cgx}:${cgy}:${cgz}`, w.currentY);

//             const neighbors = [
//                 [cgx + 1, cgy, cgz], [cgx - 1, cgy, cgz],
//                 [cgx, cgy - 1, cgz], [cgx, cgy + 1, cgz],
//                 [cgx, cgy, cgz + 1], [cgx, cgy, cgz - 1]
//             ];
//             for (const [nx, ny, nz] of neighbors) {
//                 const nk = `${nx}:${ny}:${nz}`;
//                 if (!clientFloodVisited.has(nk)) {
//                     clientFloodVisited.add(nk);
//                     w.queue.push([nx, ny, nz]);
//                 }
//             }
//         }

//         w.currentY = Math.min(w.targetY, w.currentY + 1.8 * (1 / 60));
//         const grewEnough = (w.voxels.length - w.lastVoxelCount >= 25) || (w.queue.length === 0 && w.voxels.length !== w.lastVoxelCount);
//         const roseEnough = (w.currentY - w.lastRebuildY >= 0.55) || (w.currentY >= w.targetY);
//         const shouldRemesh = grewEnough || roseEnough;

//         for (const [fgx, fgy, fgz] of w.voxels) {
//             clientFloodedVoxels.set(`${fgx}:${fgy}:${fgz}`, w.currentY);
//             if (shouldRemesh) {
//                 markWaterChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
//             }
//         }
//         if (shouldRemesh) {
//             w.lastRebuildY = w.currentY;
//             w.lastVoxelCount = w.voxels.length;
//         }
//         if (w.queue.length === 0 && w.currentY >= w.targetY) {
//             activeFloodSpread.splice(i, 1);
//         }
//     }

//     // 2. Fast water-only remesh pass (1 chunk per frame, zero BVH overhead)
//     if (dirtyWaterChunkKeys.size > 0) {
//         const wKey = dirtyWaterChunkKeys.values().next().value;
//         dirtyWaterChunkKeys.delete(wKey);
//         const group = loadedChunks.get(wKey);
//         if (group) {
//             const oldWater = group.getObjectByName('waterMesh');
//             if (oldWater) {
//                 group.remove(oldWater);
//                 if (oldWater.geometry) oldWater.geometry.dispose();
//             }
//             const [cx, cy, cz] = wKey.split(':').map(Number);
//             const newWater = buildWaterMeshForChunk(registry.seed, cx, cy, cz);
//             if (newWater) group.add(newWater);
//         }
//     }

//     // 3. Full terrain + BVH rebuild pass when pickaxe sculpts rock (1 chunk per frame)
//     if (dirtyChunkKeys.size > 0) {
//         const lid = registry.freeCamDetached ? null : registry.localId;
//         const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//         const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//         const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//         let bestKey = null;
//         let bestDistSq = Infinity;
//         for (const key of dirtyChunkKeys) {
//             const [cx, cy, cz] = key.split(':').map(Number);
//             const wx = (cx + 0.5) * CHUNK_SIZE;
//             const wy = (cy + 0.5) * CHUNK_SIZE;
//             const wz = (cz + 0.5) * CHUNK_SIZE;
//             const dSq = (wx - px) ** 2 + (wy - py) ** 2 + (wz - pz) ** 2;
//             if (dSq < bestDistSq) {
//                 bestDistSq = dSq;
//                 bestKey = key;
//             }
//         }

//         if (bestKey) {
//             dirtyChunkKeys.delete(bestKey);
//             const [cx, cy, cz] = bestKey.split(':').map(Number);
//             const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//             scene.add(newGroup);

//             const oldGroup = loadedChunks.get(bestKey);
//             if (oldGroup) {
//                 scene.remove(oldGroup);
//                 oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             }
//             loadedChunks.set(bestKey, newGroup);
//             if (cy >= 0) {
//                 chunkPropData.set(bestKey, generateChunkProps3D(registry.seed, cx, cy, cz));
//             }
//         }
//     }

//     const lid = registry.freeCamDetached ? null : registry.localId;
//     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//     const centerCx = Math.floor(focusX / CHUNK_SIZE);
//     const centerCy = Math.floor(focusY / CHUNK_SIZE);
//     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

//     const needed = new Set();
//     const pendingBuilds = new Array();

//     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
//         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
//             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
//                 const cx = centerCx + dx;
//                 const cy = centerCy + dy;
//                 const cz = centerCz + dz;
//                 const key = `${cx}:${cy}:${cz}`;
//                 needed.add(key);

//                 if (!loadedChunks.has(key)) {
//                     const distSq = dx * dx + dy * dy + dz * dz;
//                     pendingBuilds.push({ cx, cy, cz, key, distSq });
//                 }
//             }
//         }
//     }

//     pendingBuilds.sort((a, b) => a.distSq - b.distSq);
//     const maxPerFrame = 2;
//     for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
//         const { cx, cy, cz, key } = pendingBuilds[i];
//         const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//         scene.add(chunkGroup);
//         loadedChunks.set(key, chunkGroup);
//         chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
//     }

//     for (const [key, group] of loadedChunks.entries()) {
//         if (!needed.has(key)) {
//             scene.remove(group);
//             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             loadedChunks.delete(key);
//             chunkPropData.delete(key);
//         } else {
//             const dbg = group.getObjectByName('debugChunkVisuals');
//             if (dbg) dbg.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;
//         }
//     }
// }

export function applyTerrainEdit(edit) {
    if (!edit) return;
    if (edit.id !== undefined) {
        if (appliedEditIds.has(edit.id)) return;
        appliedEditIds.add(edit.id);
    }

    const cx = Math.floor(edit.x / CHUNK_SIZE);
    const cy = Math.floor(edit.y / CHUNK_SIZE);
    const cz = Math.floor(edit.z / CHUNK_SIZE);
    const key = `${cx}:${cy}:${cz}`;

    if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, new Array());
    clientTerrainEdits.get(key).push(edit);

    markChunksAroundPointDirty(edit.x, edit.y, edit.z, edit.r + VOXEL_SIZE * 2);

    if (edit.breach) {
        const b = edit.breach;
        const gx0 = Math.round(b.x / VOXEL_SIZE);
        const gy0 = Math.round(b.y / VOXEL_SIZE);
        const gz0 = Math.round(b.z / VOXEL_SIZE);
        const seedQueue = new Array();

        for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -2; dy <= 2; dy++) {
                for (let dz = -2; dz <= 2; dz++) {
                    const cgx = gx0 + dx;
                    const cgy = gy0 + dy;
                    const cgz = gz0 + dz;
                    const wx = cgx * VOXEL_SIZE;
                    const wy = cgy * VOXEL_SIZE;
                    const wz = cgz * VOXEL_SIZE;
                    if (wy <= b.target_y && getBaseTerrainDensity(1337, wx, wy, wz) <= 0.0) {
                        const k = `${cgx}:${cgy}:${cgz}`;
                        // Allow newly carved pocket around breach to re-seed so digging outward extends water!
                        clientFloodVisited.add(k);
                        seedQueue.push([cgx, cgy, cgz]);
                    }
                }
            }
        }

        activeFloodSpread.push({
            discovering: true,
            queue: seedQueue,
            voxels: new Array(),
            minY: b.y,
            currentY: b.y,
            targetY: b.target_y,
            maxVoxels: Math.min(900, b.max_voxels ?? 450),
            riseSpeed: b.rise_speed ?? 1.4,
            lastRebuildY: -9999
        });
    }
}

export function updateWorldChunks(scene, camera, registry) {
    if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

    // 1. Two-phase realistic flood:
    //    Phase A: Fast silent basin discovery (finds true lowest floor minY & connected cave shape)
    //    Phase B: Smooth floor-up rising waterline scaled by breach throat size & source volume
    for (let i = activeFloodSpread.length - 1; i >= 0; i--) {
        const w = activeFloodSpread[i];

        if (w.discovering) {
            let budget = 250;
            while (w.queue.length > 0 && budget > 0 && w.voxels.length < w.maxVoxels) {
                const [cgx, cgy, cgz] = w.queue.shift();
                budget--;
                const wx = cgx * VOXEL_SIZE;
                const wy = cgy * VOXEL_SIZE;
                const wz = cgz * VOXEL_SIZE;
                if (wy > w.targetY) continue;
                if (getBaseTerrainDensity(registry.seed, wx, wy, wz) > 0.0) continue;
                if (getDensity(registry.seed, wx, wy, wz) < 0.0) continue;

                w.voxels.push([cgx, cgy, cgz]);
                if (wy < w.minY) w.minY = wy;

                const neighbors = [
                    [cgx + 1, cgy, cgz], [cgx - 1, cgy, cgz],
                    [cgx, cgy - 1, cgz], [cgx, cgy + 1, cgz],
                    [cgx, cgy, cgz + 1], [cgx, cgy, cgz - 1]
                ];
                for (const [nx, ny, nz] of neighbors) {
                    const nk = `${nx}:${ny}:${nz}`;
                    if (!clientFloodVisited.has(nk)) {
                        clientFloodVisited.add(nk);
                        w.queue.push([nx, ny, nz]);
                    }
                }
            }

            if (w.queue.length === 0 || w.voxels.length >= w.maxVoxels) {
                w.discovering = false;
                w.currentY = Math.min(w.targetY, w.minY - 0.35);
                w.lastRebuildY = -9999;
            }
            continue;
        }

        // Phase B: Rise smoothly from lowest floor up to targetY
        w.currentY = Math.min(w.targetY, w.currentY + w.riseSpeed * (1 / 60));
        const shouldRemesh = (w.currentY - w.lastRebuildY >= 0.45) || (w.currentY >= w.targetY);

        for (const [fgx, fgy, fgz] of w.voxels) {
            const existing = clientFloodedVoxels.get(`${fgx}:${fgy}:${fgz}`);
            const nextLevel = existing !== undefined ? Math.max(existing, w.currentY) : w.currentY;
            clientFloodedVoxels.set(`${fgx}:${fgy}:${fgz}`, nextLevel);
            if (shouldRemesh) {
                markWaterChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
            }
        }
        if (shouldRemesh) w.lastRebuildY = w.currentY;
        if (w.currentY >= w.targetY) {
            activeFloodSpread.splice(i, 1);
        }
    }

    // 2. Fast water-only remesh pass (1 chunk per frame, zero BVH overhead)
    if (dirtyWaterChunkKeys.size > 0) {
        const wKey = dirtyWaterChunkKeys.values().next().value;
        dirtyWaterChunkKeys.delete(wKey);
        const group = loadedChunks.get(wKey);
        if (group) {
            const oldWater = group.getObjectByName('waterMesh');
            if (oldWater) {
                group.remove(oldWater);
                if (oldWater.geometry) oldWater.geometry.dispose();
            }
            const [cx, cy, cz] = wKey.split(':').map(Number);
            const newWater = buildWaterMeshForChunk(registry.seed, cx, cy, cz);
            if (newWater) group.add(newWater);
        }
    }

    // 3. Full terrain + BVH rebuild pass when pickaxe sculpts rock (1 chunk per frame)
    if (dirtyChunkKeys.size > 0) {
        const lid = registry.freeCamDetached ? null : registry.localId;
        const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
        const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
        const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

        let bestKey = null;
        let bestDistSq = Infinity;
        for (const key of dirtyChunkKeys) {
            const [cx, cy, cz] = key.split(':').map(Number);
            const wx = (cx + 0.5) * CHUNK_SIZE;
            const wy = (cy + 0.5) * CHUNK_SIZE;
            const wz = (cz + 0.5) * CHUNK_SIZE;
            const dSq = (wx - px) ** 2 + (wy - py) ** 2 + (wz - pz) ** 2;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestKey = key;
            }
        }

        if (bestKey) {
            dirtyChunkKeys.delete(bestKey);
            const [cx, cy, cz] = bestKey.split(':').map(Number);
            const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
            scene.add(newGroup);

            const oldGroup = loadedChunks.get(bestKey);
            if (oldGroup) {
                scene.remove(oldGroup);
                oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
            }
            loadedChunks.set(bestKey, newGroup);
            if (cy >= 0) {
                chunkPropData.set(bestKey, generateChunkProps3D(registry.seed, cx, cy, cz));
            }
        }
    }

    const lid = registry.freeCamDetached ? null : registry.localId;
    const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
    const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
    const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

    const centerCx = Math.floor(focusX / CHUNK_SIZE);
    const centerCy = Math.floor(focusY / CHUNK_SIZE);
    const centerCz = Math.floor(focusZ / CHUNK_SIZE);

    const needed = new Set();
    const pendingBuilds = new Array();

    for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
        for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
            for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
                const cx = centerCx + dx;
                const cy = centerCy + dy;
                const cz = centerCz + dz;
                const key = `${cx}:${cy}:${cz}`;
                needed.add(key);

                if (!loadedChunks.has(key)) {
                    const distSq = dx * dx + dy * dy + dz * dz;
                    pendingBuilds.push({ cx, cy, cz, key, distSq });
                }
            }
        }
    }

    pendingBuilds.sort((a, b) => a.distSq - b.distSq);
    const maxPerFrame = 2;
    for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
        const { cx, cy, cz, key } = pendingBuilds[i];
        const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
        scene.add(chunkGroup);
        loadedChunks.set(key, chunkGroup);
        chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
    }

    for (const [key, group] of loadedChunks.entries()) {
        if (!needed.has(key)) {
            scene.remove(group);
            group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
            loadedChunks.delete(key);
            chunkPropData.delete(key);
        } else {
            const dbg = group.getObjectByName('debugChunkVisuals');
            if (dbg) dbg.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;
        }
    }
}

function buildWaterMeshForChunk(seed, cx, cy, cz) {
    const startX = cx * CHUNK_SIZE;
    const startY = cy * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    if (startY > SEA_LEVEL + VOXEL_SIZE * 2) return null;

    const waterGeom = buildSurfaceNetsGeometry(
        CHUNK_SIZE + VOXEL_SIZE * 2,
        VOXEL_SIZE,
        startX,
        startY,
        startZ,
        (wx, wy, wz) => {
            const terrainD = getDensity(seed, wx, wy, wz);
            if (terrainD < -2.3) return 1.0;

            const gx = Math.round(wx / VOXEL_SIZE);
            const gy = Math.round(wy / VOXEL_SIZE);
            const gz = Math.round(wz / VOXEL_SIZE);

            let waterTop = null;
            if (wy <= SEA_LEVEL + VOXEL_SIZE && getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz) > 0.0) {
                waterTop = SEA_LEVEL;
            } else {
                const checkGy = wy > SEA_LEVEL ? gy - 1 : gy;
                const keys = new Array(
                    `${gx}:${checkGy}:${gz}`,
                    `${gx + 1}:${checkGy}:${gz}`, `${gx - 1}:${checkGy}:${gz}`,
                    `${gx}:${checkGy}:${gz + 1}`, `${gx}:${checkGy}:${gz - 1}`
                );
                for (const k of keys) {
                    if (clientFloodedVoxels.has(k)) {
                        waterTop = clientFloodedVoxels.get(k);
                        break;
                    }
                }
                if (waterTop === null && wy <= SEA_LEVEL + VOXEL_SIZE) {
                    if (
                        getBaseTerrainDensity(seed, wx + VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
                        getBaseTerrainDensity(seed, wx - VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
                        getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz + VOXEL_SIZE) > 0.0 ||
                        getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz - VOXEL_SIZE) > 0.0
                    ) {
                        waterTop = SEA_LEVEL;
                    }
                }
            }

            if (waterTop === null) return 1.0;
            return wy - waterTop;
        }
    );

    if (!waterGeom) return null;
    const waterTex = getProceduralTexture('water', 64, 2, 2);
    const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
        map: waterTex,
        transparent: true,
        opacity: 0.68,
        roughness: 0.14,
        metalness: 0.12,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: THREE.FrontSide
    }));
    waterMesh.name = 'waterMesh';
    return waterMesh;
}



// function buildTerrainChunk3D(seed, cx, cy, cz) {
//     const group = new THREE.Group();
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;

//     const geom = buildSurfaceNetsGeometry(
//         CHUNK_SIZE + VOXEL_SIZE * 2,
//         VOXEL_SIZE,
//         startX,
//         startY,
//         startZ,
//         (wx, wy, wz) => getDensity(seed, wx, wy, wz)
//     );

//     if (geom) {
//         geom.boundsTree = new MeshBVH(geom);

//         const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
//         const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
//             map: terrainTex,
//             bumpMap: terrainTex,
//             bumpScale: 0.08,
//             flatShading: true,
//             roughness: 0.92,
//             side: THREE.DoubleSide
//         }));
//         mesh.name = 'terrainMesh';
//         mesh.updateMatrixWorld();
//         group.add(mesh);

//         const debugGroup = new THREE.Group();
//         debugGroup.name = 'debugChunkVisuals';
//         debugGroup.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;

//         const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
//             color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
//         }));
//         debugGroup.add(wire);

//         const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
//         const cubeLine = new THREE.LineSegments(
//             cubeEdges,
//             new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
//         );
//         cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
//         debugGroup.add(cubeLine);

//         group.add(debugGroup);
//     }

//     const waterMesh = buildWaterMeshForChunk(seed, cx, cy, cz);
//     if (waterMesh) group.add(waterMesh);

//     return group;
// }


function buildTerrainChunk3D(seed, cx, cy, cz) {
    const group = new THREE.Group();
    const startX = cx * CHUNK_SIZE;
    const startY = cy * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;

    const geom = buildSurfaceNetsGeometry(
        CHUNK_SIZE + VOXEL_SIZE * 2,
        VOXEL_SIZE,
        startX,
        startY,
        startZ,
        (wx, wy, wz) => getDensity(seed, wx, wy, wz)
    );

    if (geom) {
        geom.boundsTree = new MeshBVH(geom);

        const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
        const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
            map: terrainTex,
            bumpMap: terrainTex,
            bumpScale: 0.08,
            flatShading: true,
            roughness: 0.92,
            side: THREE.DoubleSide
        }));
        mesh.name = 'terrainMesh';
        mesh.updateMatrixWorld();
        group.add(mesh);

        const debugGroup = new THREE.Group();
        debugGroup.name = 'debugChunkVisuals';
        debugGroup.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;

        const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
            color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
        }));
        debugGroup.add(wire);

        const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
        const cubeLine = new THREE.LineSegments(
            cubeEdges,
            new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
        );
        cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
        debugGroup.add(cubeLine);

        group.add(debugGroup);
    }

    const waterMesh = buildWaterMeshForChunk(seed, cx, cy, cz);
    if (waterMesh) group.add(waterMesh);

    return group;
}








// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////



// import * as THREE from 'three';
// import { MeshBVH } from 'three-mesh-bvh';
// import { DEBUG_CONFIG } from './debugClient.js';
// import { buildSurfaceNetsGeometry } from './isosurfaceClient.js';
// import { getProceduralTexture } from './textureFactoryClient.js';

// export const CHUNK_SIZE = 24;
// export const VOXEL_SIZE = 1.5;
// export const VIEW_RADIUS = 2;
// export const VIEW_RADIUS_Y = 2;
// export const SEA_LEVEL = -2.0;
// export const LAKE_LEVEL = 7.5;

// export let AMBIENT_LIGHT_SCALE = 1.0;
// export let CAVE_DARKNESS_SCALE = 2.0;
// export let TORCH_LIGHT_INTENSITY = 6.0;

// export function setLightingParams({ ambientScale, caveDarkness, torchIntensity }) {
//     if (ambientScale !== undefined) AMBIENT_LIGHT_SCALE = ambientScale;
//     if (caveDarkness !== undefined) CAVE_DARKNESS_SCALE = caveDarkness;
//     if (torchIntensity !== undefined) TORCH_LIGHT_INTENSITY = torchIntensity;
// }

// export function getActiveTerrainMeshes() {
//     const meshes = [];
//     for (const group of loadedChunks.values()) {
//         const m = group.getObjectByName('terrainMesh');
//         if (m) meshes.push(m);
//     }
//     return meshes;
// }

// export const CHUNK_PROP_POPULATION = {
//     trees:  { min: 2, max: 11, minScale: 0.75, maxScale: 1.40, clearRadius: 6.0, heightPad: 7.2, radiusPad: 1.8 },
//     rocks:  { min: 2, max: 11, minScale: 0.55, maxScale: 1.45, clearRadius: 4.0, heightPad: 1.2, radiusPad: 1.0 },
//     bushes: { min: 3, max: 11, minScale: 0.65, maxScale: 1.25, clearRadius: 4.0, heightPad: 1.2, radiusPad: 0.9 }
// };

// export function getMaxActiveProps(propKey) {
//     const activeChunks = ((VIEW_RADIUS * 2 + 1) ** 2) * (VIEW_RADIUS_Y * 2 + 1);
//     return activeChunks * (CHUNK_PROP_POPULATION[propKey]?.max || 6);
// }

// const loadedChunks = new Map();
// const chunkPropData = new Map();
// export const clientTerrainEdits = new Map();
// // const clientFloodedVoxels = new Set();
// const clientFloodedVoxels = new Map();
// let originAxesGroup = null;


// const clientFloodedChunks = new Map();
// export function getLocalWaterLevel(seed, x, z) {
//     const s = seed * 0.013;
//     const lakeBasin = Math.sin(x * 0.008 - s) * Math.cos(z * 0.008 + s);
//     if (lakeBasin > 0.55 && getBaseSurfaceY(seed, x, z) > 2.0) {
//         return LAKE_LEVEL;
//     }
//     return SEA_LEVEL;
// }

// // export function isPointWater(seed, x, y, z) {
// //     const waterTop = getLocalWaterLevel(seed, x, z);
// //     if (y > waterTop) return false;
// //     if (getDensity(seed, x, y, z) < 0.0) return false;
// //     const gx = Math.floor(x / VOXEL_SIZE);
// //     const gy = Math.floor(y / VOXEL_SIZE);
// //     const gz = Math.floor(z / VOXEL_SIZE);
// //     if (clientFloodedVoxels.has(`${gx}:${gy}:${gz}`)) return true;
// //     return getBaseSurfaceY(seed, x, z) < waterTop;
// // }



// function seededHash(seed, a, b, c = 0) {
//     let h = Math.imul(seed ^ a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b9);
//     h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
//     return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
// }

// export function getActiveChunkProps() {
//     return chunkPropData;
// }

// // export function getBaseSurfaceY(seed, x, z) {
// //     const s = seed * 0.013;
// //     const continent =
// //         Math.sin(x * 0.0045 + s) * 14.0 +
// //         Math.cos(z * 0.0045 - s * 0.7) * 14.0 +
// //         Math.sin((x + z) * 0.0025 + s) * 10.0;

// //     const ridgeRaw = 1.0 - Math.abs(Math.sin(x * 0.018 - s) * Math.cos(z * 0.018 + s));
// //     const mountainMask = Math.max(0.0, (continent - 2.0) / 18.0);
// //     const mountains = Math.pow(ridgeRaw, 2.2) * 24.0 * mountainMask;

// //     const hills = Math.sin(x * 0.07 - s * 2.0) * 2.0 + Math.cos(z * 0.065 + s) * 2.0;
// //     return continent + mountains + hills;
// // }

// export function getBaseSurfaceY(seed, x, z) {
//     const s = seed * 0.013;
//     let continent =
//         Math.sin(x * 0.0045 + s) * 14.0 +
//         Math.cos(z * 0.0045 - s * 0.7) * 14.0 +
//         Math.sin((x + z) * 0.0025 + s) * 10.0;

//     continent += 8.0 * Math.exp(-(x * x + z * z) / 2200.0);

//     const ridgeRaw = 1.0 - Math.abs(Math.sin(x * 0.018 - s) * Math.cos(z * 0.018 + s));
//     const mountainMask = Math.max(0.0, (continent - 2.0) / 18.0);
//     const mountains = Math.pow(ridgeRaw, 2.2) * 24.0 * mountainMask;

//     const hills = Math.sin(x * 0.07 - s * 2.0) * 2.0 + Math.cos(z * 0.065 + s) * 2.0;
//     return continent + mountains + hills;
// }

// export function getDensity(seed, x, y, z) {
//     const surfY = getBaseSurfaceY(seed, x, z);
//     let d = Math.max(-2.5, y - surfY);

//     const s = seed * 0.017;
//     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

//     const caveRegion = Math.sin(x * 0.009 + s) * Math.cos(z * 0.009 - s);
//     if (y < surfY + 1.0 && caveRegion > 0.25) {
//         const w1 = Math.sin(x * 0.045 + y * 0.13 + Math.sin(z * 0.03 + s) * 1.6);
//         const w2 = Math.cos(z * 0.045 - y * 0.12 + Math.cos(x * 0.03 - s) * 1.6);
//         const tubeDist = Math.hypot(w1, w2);
//         const tunnelRadius = 0.42 * Math.min(1.0, (caveRegion - 0.25) * 3.0);
//         if (tubeDist < tunnelRadius) {
//             const carve = (1.0 - tubeDist / tunnelRadius) * 10.0;
//             d += carve;
//         }
//     }

//     const cx = Math.floor(x / CHUNK_SIZE);
//     const cy = Math.floor(y / CHUNK_SIZE);
//     const cz = Math.floor(z / CHUNK_SIZE);
//     for (let dx = -1; dx <= 1; dx++) {
//         for (let dy = -1; dy <= 1; dy++) {
//             for (let dz = -1; dz <= 1; dz++) {
//                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
//                 if (!edits) continue;
//                 for (const ed of edits) {
//                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
//                     if (dist < ed.r) {
//                         const falloff = 1.0 - dist / ed.r;
//                         d += ed.strength * (falloff * falloff);
//                     }
//                 }
//             }
//         }
//     }
//     return d;
// }

// // export function isPointWater(seed, x, y, z) {
// //     if (y > SEA_LEVEL) return false;
// //     if (getDensity(seed, x, y, z) < 0.0) return false;
// //     const gx = Math.floor(x / VOXEL_SIZE);
// //     const gy = Math.floor(y / VOXEL_SIZE);
// //     const gz = Math.floor(z / VOXEL_SIZE);
// //     if (clientFloodedVoxels.has(`${gx}:${gy}:${gz}`)) return true;
// //     return getBaseSurfaceY(seed, x, z) < SEA_LEVEL;
// // }

// let sunLight = null;
// let hemiLight = null;
// let skyDome = null;

// const DAY_SKY = new THREE.Color(0x6ba4d9);
// const DUSK_SKY = new THREE.Color(0xd96b43);
// const NIGHT_SKY = new THREE.Color(0x05070c);
// const CAVE_FOG = new THREE.Color(0x030407);
// const WATER_FOG = new THREE.Color(0x0b3a4a);
// const workColor = new THREE.Color();

// export function initWorldScene(scene) {
//     scene.background = NIGHT_SKY.clone();
//     scene.fog = new THREE.FogExp2(0x05070c, 0.014);

//     hemiLight = new THREE.HemisphereLight(0x88aacc, 0x1a221a, 0.25);
//     scene.add(hemiLight);

//     sunLight = new THREE.DirectionalLight(0xfff5e4, 1.6);
//     sunLight.position.set(40, 80, 30);
//     scene.add(sunLight);

//     skyDome = new THREE.Mesh(
//         new THREE.SphereGeometry(240, 16, 12),
//         new THREE.MeshBasicMaterial({ color: DAY_SKY, side: THREE.BackSide, fog: true })
//     );
//     scene.add(skyDome);

//     originAxesGroup = new THREE.Group();
//     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 10, 0.2, 0, 0xff4d6d));
//     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 10.2, 0, 0x80ed99));
//     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 0.2, -10, 0x00ffcc));
//     originAxesGroup.visible = DEBUG_CONFIG.enabled;
//     scene.add(originAxesGroup);
// }

// export function updateDayNightLighting(scene, camera, registry) {
//     if (!sunLight || !hemiLight) return;

//     const t = registry.worldTime ?? 0.28;
//     const sunAngle = (t - 0.25) * Math.PI * 2;
//     const sunElev = Math.sin(sunAngle);

//     sunLight.position.set(
//         camera.position.x + Math.cos(sunAngle) * 90,
//         camera.position.y + sunElev * 90,
//         camera.position.z + 35
//     );
//     sunLight.target.position.copy(camera.position);
//     sunLight.target.updateMatrixWorld();

//     if (sunElev > 0.15) {
//         const dayFactor = Math.min(1, (sunElev - 0.15) / 0.35);
//         workColor.copy(DUSK_SKY).lerp(DAY_SKY, dayFactor);
//     } else if (sunElev > -0.15) {
//         const duskFactor = (sunElev + 0.15) / 0.30;
//         workColor.copy(NIGHT_SKY).lerp(DUSK_SKY, duskFactor);
//     } else {
//         workColor.copy(NIGHT_SKY);
//     }

//     const surfY = getBaseSurfaceY(registry.seed, camera.position.x, camera.position.z);
//     const depthUnderground = Math.max(0, surfY - camera.position.y);
//     const rawFade = Math.min(1.0, (depthUnderground / 14.0) * CAVE_DARKNESS_SCALE);
//     const caveExposure = Math.max(0.0, 1.0 - rawFade);

//     workColor.lerp(CAVE_FOG, 1.0 - caveExposure);
//     const inWater = isPointWater(registry.seed, camera.position.x, camera.position.y, camera.position.z);
//     if (inWater) {
//         workColor.copy(WATER_FOG).multiplyScalar(0.35 + 0.65 * Math.max(0, sunElev));
//         scene.fog.density = 0.055;
//     } else {
//         scene.fog.density = 0.014 + (1.0 - caveExposure) * 0.022;
//     }

//     scene.background.copy(workColor);
//     scene.fog.color.copy(workColor);
//     if (skyDome) {
//         skyDome.position.copy(camera.position);
//         skyDome.material.color.copy(workColor);
//     }

//     const waterDim = inWater ? 0.55 : 1.0;
//     const daySunIntensity = Math.max(0, sunElev) * 1.65 * caveExposure * waterDim;
//     const moonIntensity = sunElev < 0 ? Math.min(0.18, -sunElev * 0.18) * caveExposure * waterDim : 0;
//     sunLight.intensity = daySunIntensity + moonIntensity;
//     sunLight.color.setHex(inWater ? 0x56b4d3 : (sunElev >= -0.05 ? 0xfff3dc : 0x6b8cce));

//     const baseAmbient = (0.04 + Math.max(0, sunElev) * 0.22) * AMBIENT_LIGHT_SCALE;
//     hemiLight.intensity = baseAmbient * (0.08 + 0.92 * caveExposure);
// }

// function makeAxisLine(x1, y1, z1, x2, y2, z2, colorHex) {
//     const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]);
//     return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: colorHex }));
// }

// // function generateChunkProps3D(seed, cx, cy, cz) {
// //     const startX = cx * CHUNK_SIZE;
// //     const startY = cy * CHUNK_SIZE;
// //     const startZ = cz * CHUNK_SIZE;

// //     const midSurf = getBaseSurfaceY(seed, startX + 12, startZ + 12);
// //     if (startY > midSurf + 24 || startY + CHUNK_SIZE < midSurf - 24) {
// //         return { trees: { items: [], sphere: null }, rocks: { items: [], sphere: null }, bushes: { items: [], sphere: null } };
// //     }

// //     return {
// //         trees:  scatterSurfaceProps3D(seed, cx, cy, cz, 10,  CHUNK_PROP_POPULATION.trees),
// //         rocks:  scatterSurfaceProps3D(seed, cx, cy, cz, 200, CHUNK_PROP_POPULATION.rocks),
// //         bushes: scatterSurfaceProps3D(seed, cx, cy, cz, 400, CHUNK_PROP_POPULATION.bushes)
// //     };
// // }

// // function scatterSurfaceProps3D(seed, cx, cy, cz, salt, cfg) {
// //     const items = [];
// //     const startX = cx * CHUNK_SIZE;
// //     const startY = cy * CHUNK_SIZE;
// //     const startZ = cz * CHUNK_SIZE;
// //     const span = Math.max(0, cfg.max - cfg.min + 1);
// //     const count = cfg.min + Math.floor(seededHash(seed, cx * 31 + cy, cz, salt) * span);

// //     const bounds = new THREE.Box3();
// //     const ptMin = new THREE.Vector3();
// //     const ptMax = new THREE.Vector3();

// //     for (let i = 0; i < count; i++) {
// //         const base = salt + i * 4;
// //         const wx = startX + seededHash(seed, cx, cz + cy, base + 1) * CHUNK_SIZE;
// //         const wz = startZ + seededHash(seed, cx + cy, cz, base + 2) * CHUNK_SIZE;
// //         if (Math.hypot(wx, wz) < cfg.clearRadius) continue;

// //         let wy = null;
// //         for (let y = startY + CHUNK_SIZE - 0.5; y >= startY; y -= 0.5) {

// //         let wy = null;
// //         for (let y = startY + CHUNK_SIZE - 0.5; y >= startY; y -= 0.5) {
// //             if (y <= SEA_LEVEL + 0.3) break; // Never spawn trees/bushes underwater
// //             const dFloor = getDensity(seed, wx, y, wz);
// //             const dAbove = getDensity(seed, wx, y + 1.2, wz);
// //             if (dFloor < 0 && dAbove > 0.4) {
// //                 const dStepAbove = getDensity(seed, wx, y + 0.5, wz);
// //                 const exactY = dStepAbove >= 0 ? y + 0.5 * (dStepAbove / (dStepAbove - dFloor)) : y;
// //                 const solidFootprint =
// //                     getDensity(seed, wx + 0.6, exactY - 0.6, wz) < -0.2 &&
// //                     getDensity(seed, wx - 0.6, exactY - 0.6, wz) < -0.2 &&
// //                     getDensity(seed, wx, exactY - 0.6, wz + 0.6) < -0.2 &&
// //                     getDensity(seed, wx, exactY - 0.6, wz - 0.6) < -0.2;

// //                 if (solidFootprint) {
// //                     wy = exactY - 0.12;
// //                 }
// //                 break;
// //             }
// //         }
// //         if (wy === null) continue;

// //         const yaw = seededHash(seed, cx, cz, base + 3) * Math.PI * 2;
// //         const scale = cfg.minScale + seededHash(seed, cx, cz, base + 4) * (cfg.maxScale - cfg.minScale);
// //         items.push({ x: wx, y: wy, z: wz, yaw, scale });

// //         const r = cfg.radiusPad * scale;
// //         ptMin.set(wx - r, wy - 0.5, wz - r);
// //         ptMax.set(wx + r, wy + cfg.heightPad * scale, wz + r);
// //         bounds.expandByPoint(ptMin);
// //         bounds.expandByPoint(ptMax);
// //     }

// //     const sphere = items.length > 0 ? bounds.getBoundingSphere(new THREE.Sphere()) : null;
// //     return { items, sphere };
// // }

// // const dirtyChunkKeys = new Set();
// // const appliedEditIds = new Set();

// // export function getAppliedEditCount() {
// //     return appliedEditIds.size;
// // }


// function generateChunkProps3D(seed, cx, cy, cz) {
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;

//     const midSurf = getBaseSurfaceY(seed, startX + 12, startZ + 12);
//     if (startY > midSurf + 24 || startY + CHUNK_SIZE < midSurf - 24) {
//         return { trees: { items: new Array(), sphere: null }, rocks: { items: new Array(), sphere: null }, bushes: { items: new Array(), sphere: null } };
//     }

//     return {
//         trees:  scatterSurfaceProps3D(seed, cx, cy, cz, 10,  CHUNK_PROP_POPULATION.trees),
//         rocks:  scatterSurfaceProps3D(seed, cx, cy, cz, 200, CHUNK_PROP_POPULATION.rocks),
//         bushes: scatterSurfaceProps3D(seed, cx, cy, cz, 400, CHUNK_PROP_POPULATION.bushes)
//     };
// }

// function scatterSurfaceProps3D(seed, cx, cy, cz, salt, cfg) {
//     const items = new Array();
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;
//     const span = Math.max(0, cfg.max - cfg.min + 1);
//     const count = cfg.min + Math.floor(seededHash(seed, cx * 31 + cy, cz, salt) * span);

//     const bounds = new THREE.Box3();
//     const ptMin = new THREE.Vector3();
//     const ptMax = new THREE.Vector3();

//     for (let i = 0; i < count; i++) {
//         const base = salt + i * 4;
//         const wx = startX + seededHash(seed, cx, cz + cy, base + 1) * CHUNK_SIZE;
//         const wz = startZ + seededHash(seed, cx + cy, cz, base + 2) * CHUNK_SIZE;
//         if (Math.hypot(wx, wz) < cfg.clearRadius) continue;

//         let wy = null;
//         for (let y = startY + CHUNK_SIZE - 0.5; y >= startY; y -= 0.5) {
//             if (y <= SEA_LEVEL + 0.3) break;
//             const dFloor = getDensity(seed, wx, y, wz);
//             const dAbove = getDensity(seed, wx, y + 1.2, wz);
//             if (dFloor < 0 && dAbove > 0.4) {
//                 const dStepAbove = getDensity(seed, wx, y + 0.5, wz);
//                 const exactY = dStepAbove >= 0 ? y + 0.5 * (dStepAbove / (dStepAbove - dFloor)) : y;
//                 const solidFootprint =
//                     getDensity(seed, wx + 0.6, exactY - 0.6, wz) < -0.2 &&
//                     getDensity(seed, wx - 0.6, exactY - 0.6, wz) < -0.2 &&
//                     getDensity(seed, wx, exactY - 0.6, wz + 0.6) < -0.2 &&
//                     getDensity(seed, wx, exactY - 0.6, wz - 0.6) < -0.2;

//                 if (solidFootprint) {
//                     wy = exactY - 0.12;
//                 }
//                 break;
//             }
//         }
//         if (wy === null) continue;

//         const yaw = seededHash(seed, cx, cz, base + 3) * Math.PI * 2;
//         const scale = cfg.minScale + seededHash(seed, cx, cz, base + 4) * (cfg.maxScale - cfg.minScale);
//         items.push({ x: wx, y: wy, z: wz, yaw, scale });

//         const r = cfg.radiusPad * scale;
//         ptMin.set(wx - r, wy - 0.5, wz - r);
//         ptMax.set(wx + r, wy + cfg.heightPad * scale, wz + r);
//         bounds.expandByPoint(ptMin);
//         bounds.expandByPoint(ptMax);
//     }

//     const sphere = items.length > 0 ? bounds.getBoundingSphere(new THREE.Sphere()) : null;
//     return { items, sphere };
// }

// const dirtyChunkKeys = new Set();
// const appliedEditIds = new Set();

// export function getAppliedEditCount() {
//     return appliedEditIds.size;
// }


// function markChunksAroundPointDirty(x, y, z, pad) {
//     const minCx = Math.floor((x - pad) / CHUNK_SIZE);
//     const maxCx = Math.floor((x + pad) / CHUNK_SIZE);
//     const minCy = Math.floor((y - pad) / CHUNK_SIZE);
//     const maxCy = Math.floor((y + pad) / CHUNK_SIZE);
//     const minCz = Math.floor((z - pad) / CHUNK_SIZE);
//     const maxCz = Math.floor((z + pad) / CHUNK_SIZE);

//     for (let ix = minCx; ix <= maxCx; ix++) {
//         for (let iy = minCy; iy <= maxCy; iy++) {
//             for (let iz = minCz; iz <= maxCz; iz++) {
//                 const nKey = `${ix}:${iy}:${iz}`;
//                 if (loadedChunks.has(nKey)) dirtyChunkKeys.add(nKey);
//             }
//         }
//     }
// }

// // export function applyTerrainEdit(edit) {
// //     if (!edit) return;
// //     if (edit.id !== undefined) {
// //         if (appliedEditIds.has(edit.id)) return;
// //         appliedEditIds.add(edit.id);
// //     }

// //     const cx = Math.floor(edit.x / CHUNK_SIZE);
// //     const cy = Math.floor(edit.y / CHUNK_SIZE);
// //     const cz = Math.floor(edit.z / CHUNK_SIZE);
// //     const key = `${cx}:${cy}:${cz}`;

// //     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, new Array());
// //     clientTerrainEdits.get(key).push(edit);

// //     markChunksAroundPointDirty(edit.x, edit.y, edit.z, edit.r + VOXEL_SIZE * 2);

// //     // if (Array.isArray(edit.flooded)) {
// //     //     for (const [fgx, fgy, fgz] of edit.flooded) {
// //     //         clientFloodedVoxels.add(`${fgx}:${fgy}:${fgz}`);
// //     //         markChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
// //     //     }
// //     // }
// //     if (edit.flooded && Array.isArray(edit.flooded.voxels)) {
// //         const wLevel = edit.flooded.level ?? SEA_LEVEL;
// //         for (const [fgx, fgy, fgz] of edit.flooded.voxels) {
// //             clientFloodedVoxels.add(`${fgx}:${fgy}:${fgz}`);
// //             const fcx = Math.floor((fgx * VOXEL_SIZE) / CHUNK_SIZE);
// //             const fcy = Math.floor((fgy * VOXEL_SIZE) / CHUNK_SIZE);
// //             const fcz = Math.floor((fgz * VOXEL_SIZE) / CHUNK_SIZE);
// //             clientFloodedChunks.set(`${fcx}:${fcy}:${fcz}`, wLevel);
// //             markChunksAroundPointDirty(fgx * VOXEL_SIZE, fgy * VOXEL_SIZE, fgz * VOXEL_SIZE, VOXEL_SIZE * 2);
// //         }
// //     }
    
// // }





// // function buildTerrainChunk3D(seed, cx, cy, cz) {
// //     const group = new THREE.Group();
// //     const startX = cx * CHUNK_SIZE;
// //     const startY = cy * CHUNK_SIZE;
// //     const startZ = cz * CHUNK_SIZE;

// //     const geom = buildSurfaceNetsGeometry(
// //         CHUNK_SIZE + VOXEL_SIZE * 2,
// //         VOXEL_SIZE,
// //         startX,
// //         startY,
// //         startZ,
// //         (wx, wy, wz) => getDensity(seed, wx, wy, wz)
// //     );

// //     if (geom) {
// //         geom.boundsTree = new MeshBVH(geom);

// //         const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
// //         const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
// //             map: terrainTex,
// //             bumpMap: terrainTex,
// //             bumpScale: 0.08,
// //             flatShading: true,
// //             roughness: 0.92,
// //             side: THREE.DoubleSide
// //         }));
// //         mesh.name = 'terrainMesh';
// //         mesh.updateMatrixWorld();
// //         group.add(mesh);

// //         const debugGroup = new THREE.Group();
// //         debugGroup.name = 'debugChunkVisuals';
// //         debugGroup.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;

// //         const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
// //             color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
// //         }));
// //         debugGroup.add(wire);

// //         const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
// //         const cubeLine = new THREE.LineSegments(
// //             cubeEdges,
// //             new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
// //         );
// //         cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
// //         debugGroup.add(cubeLine);

// //         group.add(debugGroup);
// //     }

// //     // Clean, seamless water surface at SEA_LEVEL (no Z-fighting zebra stripes or overlapping grid seams)
// //     if (startY <= SEA_LEVEL && startY + CHUNK_SIZE > SEA_LEVEL) {
// //         const hasWaterInChunk =
// //             getBaseSurfaceY(seed, startX + 12, startZ + 12) < SEA_LEVEL + 4.0 ||
// //             getBaseSurfaceY(seed, startX + 4, startZ + 4) < SEA_LEVEL + 2.0 ||
// //             getBaseSurfaceY(seed, startX + 20, startZ + 20) < SEA_LEVEL + 2.0 ||
// //             clientFloodedVoxels.size > 0;

// //         if (hasWaterInChunk) {
// //             const waterGeom = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 8, 8);
// //             waterGeom.rotateX(-Math.PI / 2);
// //             const waterTex = getProceduralTexture('water', 64, 3, 3);
// //             const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
// //                 map: waterTex,
// //                 transparent: true,
// //                 opacity: 0.68,
// //                 roughness: 0.12,
// //                 metalness: 0.15,
// //                 depthWrite: false,
// //                 polygonOffset: true,
// //                 polygonOffsetFactor: -1,
// //                 side: THREE.DoubleSide
// //             }));
// //             waterMesh.name = 'waterMesh';
// //             waterMesh.position.set(startX + CHUNK_SIZE * 0.5, SEA_LEVEL, startZ + CHUNK_SIZE * 0.5);
// //             group.add(waterMesh);
// //         }
// //     }

// //     return group;
// // }

// // function buildTerrainChunk3D(seed, cx, cy, cz) {
// //     const group = new THREE.Group();
// //     const startX = cx * CHUNK_SIZE;
// //     const startY = cy * CHUNK_SIZE;
// //     const startZ = cz * CHUNK_SIZE;

// //     const geom = buildSurfaceNetsGeometry(
// //         CHUNK_SIZE + VOXEL_SIZE * 2,
// //         VOXEL_SIZE,
// //         startX,
// //         startY,
// //         startZ,
// //         (wx, wy, wz) => getDensity(seed, wx, wy, wz)
// //     );

// //     if (geom) {
// //         geom.boundsTree = new MeshBVH(geom);

// //         const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
// //         const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
// //             map: terrainTex,
// //             bumpMap: terrainTex,
// //             bumpScale: 0.08,
// //             flatShading: true,
// //             roughness: 0.92,
// //             side: THREE.DoubleSide
// //         }));
// //         mesh.name = 'terrainMesh';
// //         mesh.updateMatrixWorld();
// //         group.add(mesh);

// //         const debugGroup = new THREE.Group();
// //         debugGroup.name = 'debugChunkVisuals';
// //         debugGroup.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;

// //         const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
// //             color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
// //         }));
// //         debugGroup.add(wire);

// //         const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
// //         const cubeLine = new THREE.LineSegments(
// //             cubeEdges,
// //             new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
// //         );
// //         cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
// //         debugGroup.add(cubeLine);

// //         group.add(debugGroup);
// //     }

// //     // Render crisp water surface for oceans, elevated alpine lakes, AND flooded underground tunnels
// //     const chunkKey = `${cx}:${cy}:${cz}`;
// //     const localWaterTop = getLocalWaterLevel(seed, startX + 12, startZ + 12);
// //     const floodedTop = clientFloodedChunks.get(chunkKey);

// //     const waterLevelsToRender = [];
// //     if (startY <= localWaterTop && startY + CHUNK_SIZE > localWaterTop) {
// //         const hasNaturalWater =
// //             getBaseSurfaceY(seed, startX + 12, startZ + 12) < localWaterTop + 3.0 ||
// //             getBaseSurfaceY(seed, startX + 4, startZ + 4) < localWaterTop + 2.0 ||
// //             getBaseSurfaceY(seed, startX + 20, startZ + 20) < localWaterTop + 2.0;
// //         if (hasNaturalWater) waterLevelsToRender.push(localWaterTop);
// //     }
// //     if (floodedTop !== undefined && !waterLevelsToRender.includes(floodedTop)) {
// //         const sheetY = Math.min(startY + CHUNK_SIZE - 0.5, Math.max(startY + 0.5, floodedTop));
// //         waterLevelsToRender.push(sheetY);
// //     }

// //     for (const wy of waterLevelsToRender) {
// //         const waterGeom = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, 8, 8);
// //         waterGeom.rotateX(-Math.PI / 2);
// //         const waterTex = getProceduralTexture('water', 64, 3, 3);
// //         const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
// //             map: waterTex,
// //             transparent: true,
// //             opacity: 0.68,
// //             roughness: 0.12,
// //             metalness: 0.15,
// //             depthWrite: false,
// //             polygonOffset: true,
// //             polygonOffsetFactor: -1,
// //             side: THREE.DoubleSide
// //         }));
// //         waterMesh.name = 'waterMesh';
// //         waterMesh.position.set(startX + CHUNK_SIZE * 0.5, wy, startZ + CHUNK_SIZE * 0.5);
// //         group.add(waterMesh);
// //     }

// //     return group;
// // }


// function getBaseTerrainDensity(seed, x, y, z) {
//     const surfY = getBaseSurfaceY(seed, x, z);
//     let d = Math.max(-2.5, y - surfY);
//     const s = seed * 0.017;
//     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

//     const caveRegion = Math.sin(x * 0.009 + s) * Math.cos(z * 0.009 - s);
//     if (y < surfY + 1.0 && caveRegion > 0.25) {
//         const w1 = Math.sin(x * 0.045 + y * 0.13 + Math.sin(z * 0.03 + s) * 1.6);
//         const w2 = Math.cos(z * 0.045 - y * 0.12 + Math.cos(x * 0.03 - s) * 1.6);
//         const tubeDist = Math.hypot(w1, w2);
//         const tunnelRadius = 0.42 * Math.min(1.0, (caveRegion - 0.25) * 3.0);
//         if (tubeDist < tunnelRadius) {
//             d += (1.0 - tubeDist / tunnelRadius) * 10.0;
//         }
//     }
//     return d;
// }

// const activeFloodWaves = []; // { voxels: Array, currentY: number, targetY: number, lastRebuildY: number }

// export function isPointWater(seed, x, y, z) {
//     if (getDensity(seed, x, y, z) < 0.0) return false;
//     const gx = Math.round(x / VOXEL_SIZE);
//     const gy = Math.round(y / VOXEL_SIZE);
//     const gz = Math.round(z / VOXEL_SIZE);
//     const floodTop = clientFloodedVoxels.get(`${gx}:${gy}:${gz}`);
//     if (floodTop !== undefined) return y <= floodTop;
//     return y <= SEA_LEVEL && getBaseTerrainDensity(seed, x, y, z) > 0.0;
// }


// function buildTerrainChunk3D(seed, cx, cy, cz) {
//     const group = new THREE.Group();
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;

//     const geom = buildSurfaceNetsGeometry(
//         CHUNK_SIZE + VOXEL_SIZE * 2,
//         VOXEL_SIZE,
//         startX,
//         startY,
//         startZ,
//         (wx, wy, wz) => getDensity(seed, wx, wy, wz)
//     );

//     if (geom) {
//         geom.boundsTree = new MeshBVH(geom);

//         const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
//         const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
//             map: terrainTex,
//             bumpMap: terrainTex,
//             bumpScale: 0.08,
//             flatShading: true,
//             roughness: 0.92,
//             side: THREE.DoubleSide
//         }));
//         mesh.name = 'terrainMesh';
//         mesh.updateMatrixWorld();
//         group.add(mesh);

//         const debugGroup = new THREE.Group();
//         debugGroup.name = 'debugChunkVisuals';
//         debugGroup.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;

//         const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
//             color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
//         }));
//         debugGroup.add(wire);

//         const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
//         const cubeLine = new THREE.LineSegments(
//             cubeEdges,
//             new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
//         );
//         cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
//         debugGroup.add(cubeLine);

//         group.add(debugGroup);
//     }

//     // True SDF Volumetric Water:
//     // - Only wraps genuine open ocean basins & natural chasms (baseD > 0) + breached flood tunnels
//     // - Tucks 1.4m into surrounding rock so side/bottom borders stay hidden behind terrain
//     // - FrontSide rendering eliminates overlapping alpha grid lines along chunk boundaries
//     if (startY <= SEA_LEVEL + VOXEL_SIZE * 2) {
//         const waterGeom = buildSurfaceNetsGeometry(
//             CHUNK_SIZE + VOXEL_SIZE * 2,
//             VOXEL_SIZE,
//             startX,
//             startY,
//             startZ,
//             (wx, wy, wz) => {
//                 const terrainD = getDensity(seed, wx, wy, wz);
//                 if (terrainD < -1.4) return 1.0;

//                 const gx = Math.round(wx / VOXEL_SIZE);
//                 const gy = Math.round(wy / VOXEL_SIZE);
//                 const gz = Math.round(wz / VOXEL_SIZE);

//                 // Check if this voxel or a 1-voxel neighbor is open natural water (ocean or bottom half of chasm)
//                 let waterTop = null;
//                 if (wy <= SEA_LEVEL + VOXEL_SIZE && getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz) > 0.0) {
//                     waterTop = SEA_LEVEL;
//                 } else {
//                     const checkGy = wy > SEA_LEVEL ? gy - 1 : gy;
//                     const keys = [
//                         `${gx}:${checkGy}:${gz}`,
//                         `${gx + 1}:${checkGy}:${gz}`, `${gx - 1}:${checkGy}:${gz}`,
//                         `${gx}:${checkGy}:${gz + 1}`, `${gx}:${checkGy}:${gz - 1}`
//                     ];
//                     for (const k of keys) {
//                         if (clientFloodedVoxels.has(k)) {
//                             waterTop = clientFloodedVoxels.get(k);
//                             break;
//                         }
//                     }
//                     // Also check 1-ring horizontal neighbors for natural chasm wall encapsulation
//                     if (waterTop === null && wy <= SEA_LEVEL + VOXEL_SIZE) {
//                         if (
//                             getBaseTerrainDensity(seed, wx + VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                             getBaseTerrainDensity(seed, wx - VOXEL_SIZE, Math.min(wy, SEA_LEVEL), wz) > 0.0 ||
//                             getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz + VOXEL_SIZE) > 0.0 ||
//                             getBaseTerrainDensity(seed, wx, Math.min(wy, SEA_LEVEL), wz - VOXEL_SIZE) > 0.0
//                         ) {
//                             waterTop = SEA_LEVEL;
//                         }
//                     }
//                 }

//                 if (waterTop === null) return 1.0;
//                 return wy - waterTop;
//             }
//         );

//         if (waterGeom) {
//             const waterTex = getProceduralTexture('water', 64, 2, 2);
//             const waterMesh = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({
//                 map: waterTex,
//                 transparent: true,
//                 opacity: 0.68,
//                 roughness: 0.14,
//                 metalness: 0.12,
//                 depthWrite: false,
//                 polygonOffset: true,
//                 polygonOffsetFactor: -2,
//                 side: THREE.FrontSide
//             }));
//             waterMesh.name = 'waterMesh';
//             group.add(waterMesh);
//         }
//     }

//     return group;
// }






// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////



// ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////







// import * as THREE from 'three';
// import { DEBUG_CONFIG } from './debugClient.js';
// import { buildSurfaceNetsGeometry } from './isosurfaceClient.js';
// import { MeshBVH } from 'three-mesh-bvh';
// import { getProceduralTexture } from './textureFactoryClient.js';

// // export const CHUNK_SIZE = 16;   // 16m x 16m x 16m true 3D cubic chunks
// // export const VOXEL_SIZE = 1.0;  // 1.0m resolution (smooth curves & caves)
// // export const VIEW_RADIUS = 2;   // 5x5 horizontal chunks
// // export const VIEW_RADIUS_Y = 1; // 3 vertical chunk layers (48m vertical window)

// export const CHUNK_SIZE = 24;   // 24m x 24m x 24m 3D cubic chunks
// export const VOXEL_SIZE = 1.5;  // 1.5m smooth low-poly resolution (fast 60 FPS)
// export const VIEW_RADIUS = 2;   // 120m x 120m active area
// export const VIEW_RADIUS_Y = 2; // 72m vertical window


// export function getActiveTerrainMeshes() {
//     const meshes = [];
//     for (const group of loadedChunks.values()) {
//         const m = group.getObjectByName('terrainMesh');
//         if (m) meshes.push(m);
//     }
//     return meshes;
// }

// export const CHUNK_PROP_POPULATION = {
//     trees:  { min: 2, max: 11, minScale: 0.75, maxScale: 1.40, clearRadius: 6.0, heightPad: 7.2, radiusPad: 1.8 },
//     rocks:  { min: 2, max: 11, minScale: 0.55, maxScale: 1.45, clearRadius: 4.0, heightPad: 1.2, radiusPad: 1.0 },
//     bushes: { min: 3, max: 11, minScale: 0.65, maxScale: 1.25, clearRadius: 4.0, heightPad: 1.2, radiusPad: 0.9 }
// };

// export function getMaxActiveProps(propKey) {
//     const activeChunks = ((VIEW_RADIUS * 2 + 1) ** 2) * (VIEW_RADIUS_Y * 2 + 1);
//     return activeChunks * (CHUNK_PROP_POPULATION[propKey]?.max || 6);
// }

// const loadedChunks = new Map();
// const chunkPropData = new Map();
// export const clientTerrainEdits = new Map(); // Future pickaxe sculpt edits
// let originAxesGroup = null;

// function seededHash(seed, a, b, c = 0) {
//     let h = Math.imul(seed ^ a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b9);
//     h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
//     return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
// }

// export function getActiveChunkProps() {
//     return chunkPropData;
// }

// export function getBaseSurfaceY(seed, x, z) {
//     const s = seed * 0.013;
//     const ridge = Math.sin(x * 0.025 + s) * Math.cos(z * 0.025 - s) * 12.0;
//     const hills = Math.sin(x * 0.09 - s * 2.0) * 2.2 + Math.cos(z * 0.08 + s) * 2.2;
//     return ridge + hills;
// }



// ///version 1 of cave formation
// // // Mirrors world_server.py get_density() identically
// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     let d = y - surfY;

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.6;

// //     if (y < surfY + 1.5) {
// //         const caveWave =
// //             Math.sin(x * 0.11 + s) * Math.cos(y * 0.15) +
// //             Math.sin(y * 0.13 - s) * Math.cos(z * 0.11 + s) +
// //             Math.sin(z * 0.12 + x * 0.09);
// //         if (caveWave > 1.35) {
// //             d += (caveWave - 1.35) * 8.0;
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }



// ///version 2 of cave formation
// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     let d = y - surfY;

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.6;

// //     // Winding interconnected cave tunnels (must match world_server.py identically)
// //     if (y < surfY + 1.5) {
// //         const caveWave =
// //             Math.sin(x * 0.055 + s) * Math.cos(y * 0.09) +
// //             Math.sin(y * 0.08 - s) * Math.cos(z * 0.055 + s) +
// //             Math.sin(z * 0.06 + x * 0.05);
// //         if (caveWave > 0.85) {
// //             d += (caveWave - 0.85) * 10.0;
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }


// // ///version 3 of cave formation
// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     let d = y - surfY;

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

// //     // 3D Ridged Tunnel Tubes (must match world_server.py identically)
// //     if (y < surfY + 1.2) {
// //         const w1 = Math.sin(x * 0.045 + Math.sin(z * 0.03 + s) * 1.8) + Math.cos(y * 0.085 - z * 0.035);
// //         const w2 = Math.cos(z * 0.045 + Math.cos(x * 0.03 - s) * 1.8) + Math.sin(y * 0.075 + x * 0.035);
// //         const tubeDist = Math.hypot(w1, w2);
// //         const tunnelRadius = 0.48;
// //         if (tubeDist < tunnelRadius) {
// //             const carve = (1.0 - tubeDist / tunnelRadius) * 9.0;
// //             d += carve;
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }


// // ///version 4 of cave formation
// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     // let d = y - surfY;
// //     let d = Math.max(-2.5, y - surfY);

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

// //     // Regional cave mask + diving tunnels (must match world_server.py identically)
// //     const caveRegion = Math.sin(x * 0.009 + s) * Math.cos(z * 0.009 - s);
// //     if (y < surfY + 1.0 && caveRegion > 0.25) {
// //         const w1 = Math.sin(x * 0.045 + y * 0.13 + Math.sin(z * 0.03 + s) * 1.6);
// //         const w2 = Math.cos(z * 0.045 - y * 0.12 + Math.cos(x * 0.03 - s) * 1.6);
// //         const tubeDist = Math.hypot(w1, w2);
// //         const tunnelRadius = 0.42 * Math.min(1.0, (caveRegion - 0.25) * 3.0);
// //         if (tubeDist < tunnelRadius) {
// //             const carve = (1.0 - tubeDist / tunnelRadius) * 10.0;
// //             d += carve;
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }


// // // ///version 5 of cave formation
// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     let d = Math.max(-2.5, y - surfY);

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

// //     // Warped regional cave mask (must match world_server.py identically)
// //     const rx = x + Math.sin(z * 0.02 + s) * 28.0;
// //     const rz = z + Math.cos(x * 0.02 - s) * 28.0;
// //     const caveRegion = Math.sin(rx * 0.009 + s) * Math.cos(rz * 0.009 - s);

// //     if (y < surfY + 1.0 && caveRegion > 0.22) {
// //         // 1. Multi-octave 3D domain warp to bend straight tubes into organic tunnels
// //         const wx =
// //             x +
// //             Math.sin(y * 0.055 + z * 0.032 + s) * 11.0 +
// //             Math.cos(z * 0.085 - y * 0.04 + s * 1.3) * 4.5;
// //         const wy =
// //             y +
// //             Math.cos(x * 0.045 + z * 0.045 - s) * 6.5 +
// //             Math.sin(x * 0.09 - z * 0.07 + s * 0.7) * 2.5;
// //         const wz =
// //             z +
// //             Math.cos(y * 0.055 + x * 0.032 - s) * 11.0 +
// //             Math.sin(x * 0.085 + y * 0.04 - s * 1.7) * 4.5;

// //         // 2. Orthogonal warped waves (Perlin worms / spaghetti caves)
// //         const w1 = Math.sin(wx * 0.042 + wy * 0.065 + s);
// //         const w2 = Math.cos(wz * 0.042 - wy * 0.058 - s * 1.1);
// //         const tubeDist = Math.hypot(w1, w2);

// //         // 3. Modulate radius along the path for chambers & tight bottlenecks
// //         const sizeMod = 0.65 + 0.55 * Math.sin(wx * 0.025 - wz * 0.028 + wy * 0.03 + s);
// //         const regionFade = Math.min(1.0, (caveRegion - 0.22) * 3.5);
// //         const tunnelRadius = 0.44 * sizeMod * regionFade;

// //         if (tubeDist < tunnelRadius) {
// //             // 4. High-frequency roughness so walls/floors aren't smooth cylinders
// //             const roughness =
// //                 Math.sin(x * 0.23 + z * 0.19 + s) * Math.cos(y * 0.27 - s) * 0.28;
// //             const profile = 1.0 - tubeDist / tunnelRadius;
// //             const carve = profile * profile * 11.0 + roughness * profile * 4.0;
// //             if (carve > 0.0) {
// //                 d += carve;
// //             }
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }

// // ///version 6 of cave formation
// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     let d = Math.max(-2.5, y - surfY);

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

// //     // Surface entrance mask: keeps most caves hidden underground for digging,
// //     // while opening rare natural cave mouths at specific spots
// //     const entranceMask = Math.sin(x * 0.013 + s * 2.1) * Math.cos(z * 0.013 - s * 1.7);
// //     const maxY = entranceMask > 0.68 ? surfY + 1.5 : surfY - 4.5;

// //     if (y < maxY) {
// //         // 1. Strong 3D domain warp so paths twist, turn, and change pitch unpredictably
// //         const wx =
// //             x +
// //             Math.sin(y * 0.048 + z * 0.031 + s) * 15.0 +
// //             Math.cos(z * 0.095 - y * 0.052 + s * 1.3) * 5.5;
// //         const wy =
// //             y +
// //             Math.cos(x * 0.041 + z * 0.044 - s) * 8.5 +
// //             Math.sin(x * 0.088 - z * 0.073 + s * 0.7) * 3.2;
// //         const wz =
// //             z +
// //             Math.cos(y * 0.048 + x * 0.031 - s) * 15.0 +
// //             Math.sin(x * 0.095 + y * 0.052 - s * 1.7) * 5.5;

// //         // High-frequency rock roughness for jagged walls and natural floors
// //         const roughness =
// //             Math.sin(x * 0.22 + z * 0.19 + s) * Math.cos(y * 0.26 - s) * 0.35 +
// //             Math.sin(x * 0.47 - y * 0.41 + z * 0.38) * 0.15;

// //         let carve = 0.0;

// //         // 2. WORM A: Primary winding tunnels (changes shape/width along path)
// //         const a1 = Math.sin(wx * 0.038 + wy * 0.062 + s);
// //         const a2 = Math.cos(wz * 0.038 - wy * 0.054 - s * 1.1);
// //         const distA = Math.hypot(a1, a2);
// //         const modA = 0.55 + 0.65 * Math.sin(wx * 0.022 - wz * 0.027 + wy * 0.035 + s);
// //         const radA = 0.36 * modA;
// //         if (distA < radA) {
// //             const p = 1.0 - distA / radA;
// //             carve = Math.max(carve, p * p * 11.5 + roughness * p * 4.5);
// //         }

// //         // 3. WORM B: Secondary branching tunnels at an offset angle (creates junctions/forks)
// //         const b1 = Math.sin(wx * 0.046 - wz * 0.024 + wy * 0.045 + s * 2.3);
// //         const b2 = Math.cos(wz * 0.046 + wx * 0.024 - wy * 0.052 + s * 1.9);
// //         const distB = Math.hypot(b1, b2);
// //         const modB = 0.45 + 0.65 * Math.cos(wx * 0.031 + wz * 0.021 - wy * 0.028 - s);
// //         const radB = 0.31 * modB;
// //         if (distB < radB) {
// //             const p = 1.0 - distB / radB;
// //             carve = Math.max(carve, p * p * 10.5 + roughness * p * 4.0);
// //         }

// //         // 4. TUMBLING CAVERNS: Large hollowed-out rooms deeper underground
// //         if (y < surfY - 10.0) {
// //             const chamberField =
// //                 Math.sin(wx * 0.021 + s * 0.8) *
// //                 Math.cos(wy * 0.032 - s * 1.2) *
// //                 Math.sin(wz * 0.021 + s * 1.5);
// //             if (chamberField > 0.42) {
// //                 const p = (chamberField - 0.42) / 0.58;
// //                 carve = Math.max(carve, p * 16.0 + roughness * 3.5);
// //             }
// //         }

// //         if (carve > 0.0) {
// //             d += carve;
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }

// // // ///version 7 of cave formation
// // function hash3(ix, iy, iz, seed) {
// //     let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1274126177)) >>> 0;
// //     n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
// //     return ((n ^ (n >>> 16)) & 0xffff) / 32768.0 - 1.0;
// // }

// // function noise3(x, y, z, seed) {
// //     const ix = Math.floor(x);
// //     const iy = Math.floor(y);
// //     const iz = Math.floor(z);
// //     const fx = x - ix;
// //     const fy = y - iy;
// //     const fz = z - iz;
// //     const ux = fx * fx * (3.0 - 2.0 * fx);
// //     const uy = fy * fy * (3.0 - 2.0 * fy);
// //     const uz = fz * fz * (3.0 - 2.0 * fz);

// //     const c000 = hash3(ix, iy, iz, seed);
// //     const c100 = hash3(ix + 1, iy, iz, seed);
// //     const c010 = hash3(ix, iy + 1, iz, seed);
// //     const c110 = hash3(ix + 1, iy + 1, iz, seed);
// //     const c001 = hash3(ix, iy, iz + 1, seed);
// //     const c101 = hash3(ix + 1, iy, iz + 1, seed);
// //     const c011 = hash3(ix, iy + 1, iz + 1, seed);
// //     const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

// //     const x00 = c000 + (c100 - c000) * ux;
// //     const x10 = c010 + (c110 - c010) * ux;
// //     const x01 = c001 + (c101 - c001) * ux;
// //     const x11 = c011 + (c111 - c011) * ux;
// //     const y0 = x00 + (x10 - x00) * uy;
// //     const y1 = x01 + (x11 - x01) * uy;
// //     return y0 + (y1 - y0) * uz;
// // }

// // export function getDensity(seed, x, y, z) {
// //     const surfY = getBaseSurfaceY(seed, x, z);
// //     let d = Math.max(-2.5, y - surfY);

// //     const s = seed * 0.017;
// //     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

// //     // Non-repeating surface entrance mask (must match world_server.py identically)
// //     const entranceNoise = noise3(x * 0.018, 0.0, z * 0.018, seed + 11);
// //     const maxY = entranceNoise > 0.56 ? surfY + 1.5 : surfY - 3.8;

// //     if (y < maxY) {
// //         // 1. Aperiodic 3D domain warp (breaks all grid symmetry; keeps Y warp gentler for walkable grades)
// //         const warpX = noise3(x * 0.024, y * 0.028, z * 0.024, seed + 101) * 18.0;
// //         const warpY = noise3(x * 0.026, y * 0.032, z * 0.026, seed + 202) * 7.5;
// //         const warpZ = noise3(x * 0.024, y * 0.028, z * 0.024, seed + 303) * 18.0;

// //         const wx = x + warpX + Math.sin(z * 0.055 + y * 0.04 + s) * 4.5;
// //         const wy = y + warpY + Math.cos(x * 0.045 - z * 0.045 - s) * 2.2;
// //         const wz = z + warpZ + Math.cos(x * 0.055 - y * 0.04 - s) * 4.5;

// //         // Organic rock roughness
// //         const roughness =
// //             noise3(x * 0.14, y * 0.18, z * 0.14, seed + 404) * 0.65 +
// //             Math.sin(x * 0.31 + z * 0.27 + s) * Math.cos(y * 0.35) * 0.2;

// //         // Stretch Y slightly so tunnels and caverns are wider than tall (more walkable floors)
// //         const wyWalk = wy * 1.45;

// //         let carve = 0.0;

// //         // 2. WORM A: Main wide arterial tunnels (generous gauge + stays open longer)
// //         const a1 = Math.sin(wx * 0.034 + wyWalk * 0.042 + s);
// //         const a2 = Math.cos(wz * 0.034 - wyWalk * 0.039 - s * 1.1);
// //         const distA = Math.hypot(a1, a2);
// //         const gaugeA = noise3(wx * 0.022, wy * 0.022, wz * 0.022, seed + 505);
// //         const radA = 0.36 + Math.max(-0.08, gaugeA * 0.22);
// //         if (distA < radA) {
// //             const p = 1.0 - distA / radA;
// //             carve = Math.max(carve, p * p * 12.5 + roughness * p * 3.8);
// //         }

// //         // 3. WORM B: Primary branching network (crosses Worm A to create forks & loops)
// //         const b1 = Math.sin(wx * 0.043 - wz * 0.026 + wyWalk * 0.046 + s * 2.3);
// //         const b2 = Math.cos(wz * 0.043 + wx * 0.026 - wyWalk * 0.044 + s * 1.9);
// //         const distB = Math.hypot(b1, b2);
// //         const gaugeB = noise3(wx * 0.028, wy * 0.028, wz * 0.028, seed + 606);
// //         const radB = 0.31 + gaugeB * 0.20;
// //         if (distB < radB) {
// //             const p = 1.0 - distB / radB;
// //             carve = Math.max(carve, p * p * 11.0 + roughness * p * 3.5);
// //         }

// //         // 4. WORM C: Tighter side-passages & vertical connectors
// //         const c1 = Math.sin(wx * 0.031 + wz * 0.048 - wy * 0.068 - s * 0.7);
// //         const c2 = Math.cos(wz * 0.031 - wx * 0.048 + wy * 0.062 + s * 1.4);
// //         const distC = Math.hypot(c1, c2);
// //         const gaugeC = noise3(wx * 0.035, wy * 0.035, wz * 0.035, seed + 707);
// //         const radC = 0.24 + gaugeC * 0.16;
// //         if (distC < radC) {
// //             const p = 1.0 - distC / radC;
// //             carve = Math.max(carve, p * p * 10.0 + roughness * p * 3.2);
// //         }

// //         // 5. ATTACHED ROOM BULBS: Swells tunnels into irregular chambers along their path
// //         const nearestWorm = Math.min(distA, distB);
// //         if (nearestWorm < 0.55) {
// //             const bulbNoise = noise3(wx * 0.036, wy * 0.045, wz * 0.036, seed + 808);
// //             if (bulbNoise > 0.22) {
// //                 const bulbRad = 0.35 + (bulbNoise - 0.22) * 0.75;
// //                 if (nearestWorm < bulbRad) {
// //                     const p = 1.0 - nearestWorm / bulbRad;
// //                     carve = Math.max(carve, p * 14.0 + roughness * 3.0);
// //                 }
// //             }
// //         }

// //         // 6. APERIODIC LARGE CAVERNS: Truly irregular sizes, shapes, and walkable terraced floors
// //         if (y < surfY - 9.0) {
// //             const cavernShape =
// //                 noise3(wx * 0.017, wy * 0.028, wz * 0.017, seed + 909) * 0.72 +
// //                 noise3(wx * 0.041, wy * 0.055, wz * 0.041, seed + 1010) * 0.28;
// //             const localThresh = 0.34 + noise3(x * 0.008, 0.0, z * 0.008, seed + 1111) * 0.14;
// //             if (cavernShape > localThresh) {
// //                 const p = (cavernShape - localThresh) / (1.0 - localThresh);
// //                 const floorBias = Math.max(0.0, Math.sin(wy * 0.09 + s) * 0.25);
// //                 carve = Math.max(carve, p * 17.5 - floorBias + roughness * 2.8);
// //             }
// //         }

// //         if (carve > 0.0) {
// //             d += carve;
// //         }
// //     }

// //     const cx = Math.floor(x / CHUNK_SIZE);
// //     const cy = Math.floor(y / CHUNK_SIZE);
// //     const cz = Math.floor(z / CHUNK_SIZE);
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
// //                 if (!edits) continue;
// //                 for (const ed of edits) {
// //                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
// //                     if (dist < ed.r) {
// //                         const falloff = 1.0 - dist / ed.r;
// //                         d += ed.strength * (falloff * falloff);
// //                     }
// //                 }
// //             }
// //         }
// //     }
// //     return d;
// // }


// // // ///version 8 of cave formation
// function hash3(ix, iy, iz, seed) {
//     let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1274126177)) >>> 0;
//     n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
//     return ((n ^ (n >>> 16)) & 0xffff) / 32768.0 - 1.0;
// }

// function noise3(x, y, z, seed) {
//     const ix = Math.floor(x);
//     const iy = Math.floor(y);
//     const iz = Math.floor(z);
//     const fx = x - ix;
//     const fy = y - iy;
//     const fz = z - iz;
//     const ux = fx * fx * (3.0 - 2.0 * fx);
//     const uy = fy * fy * (3.0 - 2.0 * fy);
//     const uz = fz * fz * (3.0 - 2.0 * fz);

//     const c000 = hash3(ix, iy, iz, seed);
//     const c100 = hash3(ix + 1, iy, iz, seed);
//     const c010 = hash3(ix, iy + 1, iz, seed);
//     const c110 = hash3(ix + 1, iy + 1, iz, seed);
//     const c001 = hash3(ix, iy, iz + 1, seed);
//     const c101 = hash3(ix + 1, iy, iz + 1, seed);
//     const c011 = hash3(ix, iy + 1, iz + 1, seed);
//     const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

//     const x00 = c000 + (c100 - c000) * ux;
//     const x10 = c010 + (c110 - c010) * ux;
//     const x01 = c001 + (c101 - c001) * ux;
//     const x11 = c011 + (c111 - c011) * ux;
//     const y0 = x00 + (x10 - x00) * uy;
//     const y1 = x01 + (x11 - x01) * uy;
//     return y0 + (y1 - y0) * uz;
// }

// export function getDensity(seed, x, y, z) {
//     const surfY = getBaseSurfaceY(seed, x, z);
//     let d = Math.max(-2.5, y - surfY);

//     const s = seed * 0.017;
//     d += Math.sin(x * 0.14 + y * 0.18 + s) * Math.cos(z * 0.14 - s) * 1.4;

//     // === TUNING KNOBS (Keep mirrored in world_server.py) ===
//     const CAVE_SPREAD = 2.4;       // Higher = networks spaced further apart & longer tunnels (try 1.8 - 3.5)
//     const ENTRANCE_RARITY = 0.64;  // Higher = rarer surface openings (-1.0 to 1.0; 0.64 is quite rare)
//     const DEEP_START = 18.0;       // Depth (m) where dense branching & huge caverns begin ramping up
//     const DEEP_FULL = 65.0;        // Depth (m) where underground networks reach max density
//     // ======================================================

//     const depth = surfY - y;

//     // Rare surface entrances; otherwise keep caves buried under a solid crust for digging
//     const entranceNoise = noise3((x / CAVE_SPREAD) * 0.025, 0.0, (z / CAVE_SPREAD) * 0.025, seed + 11);
//     const maxY = entranceNoise > ENTRANCE_RARITY ? surfY + 1.5 : surfY - 5.0;

//     if (y < maxY) {
//         // Depth factor: 0.0 near surface -> 1.0 deep underground
//         const deepT = Math.max(0.0, Math.min(1.0, (depth - DEEP_START) / Math.max(1.0, DEEP_FULL - DEEP_START)));

//         // Regional cluster mask: makes shallow networks sparse & isolated, deep networks dense
//         const regionNoise = noise3(
//             (x / CAVE_SPREAD) * 0.016,
//             y * 0.008,
//             (z / CAVE_SPREAD) * 0.016,
//             seed + 55
//         );
//         const regionThresh = 0.22 - deepT * 0.67;

//         if (regionNoise > regionThresh) {
//             const sx = x / CAVE_SPREAD;
//             const sz = z / CAVE_SPREAD;

//             // 1. Long-wavelength 3D domain warp for sweeping, organic paths
//             const warpX = noise3(sx * 0.022, y * 0.022, sz * 0.022, seed + 101) * 14.0;
//             const warpY = noise3(sx * 0.024, y * 0.028, sz * 0.024, seed + 202) * 8.0;
//             const warpZ = noise3(sx * 0.022, y * 0.022, sz * 0.022, seed + 303) * 14.0;

//             const wx = sx + warpX + Math.sin(sz * 0.05 + y * 0.035 + s) * 3.2;
//             const wy = y + warpY + Math.cos(sx * 0.04 - sz * 0.04 - s) * 2.2;
//             const wz = sz + warpZ + Math.cos(sx * 0.05 - y * 0.035 - s) * 3.2;

//             // High-frequency rock detail stays in world-space (x, y, z) so walls stay crisp
//             const roughness =
//                 noise3(x * 0.14, y * 0.18, z * 0.14, seed + 404) * 0.65 +
//                 Math.sin(x * 0.31 + z * 0.27 + s) * Math.cos(y * 0.35) * 0.2;

//             const wyWalk = wy * 1.35;
//             let carve = 0.0;

//             // 2. WORM A: Long arterial tunnels (low-frequency gauge so they travel far before pinching)
//             const a1 = Math.sin(wx * 0.042 + wyWalk * 0.038 + s);
//             const a2 = Math.cos(wz * 0.042 - wyWalk * 0.035 - s * 1.1);
//             const distA = Math.hypot(a1, a2);
//             const gaugeA = noise3(wx * 0.012, wy * 0.015, wz * 0.012, seed + 505);
//             const radA = 0.32 + Math.max(-0.07, gaugeA * 0.18);
//             if (distA < radA) {
//                 const p = 1.0 - distA / radA;
//                 carve = Math.max(carve, p * p * 12.5 + roughness * p * 3.8);
//             }

//             // 3. WORM B: Branching network (sparse near surface, heavily active as you go deeper)
//             const b1 = Math.sin(wx * 0.052 - wz * 0.031 + wyWalk * 0.042 + s * 2.3);
//             const b2 = Math.cos(wz * 0.052 + wx * 0.031 - wyWalk * 0.040 + s * 1.9);
//             const distB = Math.hypot(b1, b2);
//             const gaugeB = noise3(wx * 0.016, wy * 0.020, wz * 0.016, seed + 606);
//             const radB = (0.20 + deepT * 0.12) + gaugeB * 0.18;
//             if (distB < radB) {
//                 const p = 1.0 - distB / radB;
//                 carve = Math.max(carve, p * p * 11.0 + roughness * p * 3.5);
//             }

//             // 4. WORM C: Deep-layer dense cross-tunnels & vertical connectors
//             if (deepT > 0.15) {
//                 const c1 = Math.sin(wx * 0.038 + wz * 0.058 - wy * 0.062 - s * 0.7);
//                 const c2 = Math.cos(wz * 0.038 - wx * 0.058 + wy * 0.058 + s * 1.4);
//                 const distC = Math.hypot(c1, c2);
//                 const gaugeC = noise3(wx * 0.022, wy * 0.025, wz * 0.022, seed + 707);
//                 const radC = (0.14 + deepT * 0.14) + gaugeC * 0.15;
//                 if (distC < radC) {
//                     const p = 1.0 - distC / radC;
//                     carve = Math.max(carve, p * p * 10.0 + roughness * p * 3.2);
//                 }
//             }

//             // 5. ATTACHED ROOM BULBS: Periodic chambers swelling along tunnel paths
//             const nearestWorm = Math.min(distA, distB);
//             if (nearestWorm < 0.52) {
//                 const bulbNoise = noise3(wx * 0.032, wy * 0.042, wz * 0.032, seed + 808);
//                 if (bulbNoise > 0.24) {
//                     const bulbRad = 0.30 + (bulbNoise - 0.24) * 0.70;
//                     if (nearestWorm < bulbRad) {
//                         const p = 1.0 - nearestWorm / bulbRad;
//                         carve = Math.max(carve, p * 14.0 + roughness * 3.0);
//                     }
//                 }
//             }

//             // 6. MASSIVE DEEP CAVERNS: Rare mid-depth pockets, huge & frequent deep underground
//             if (depth > 14.0) {
//                 const cavernShape =
//                     noise3(wx * 0.018, wy * 0.026, wz * 0.018, seed + 909) * 0.72 +
//                     noise3(wx * 0.042, wy * 0.052, wz * 0.042, seed + 1010) * 0.28;
//                 const depthCavernBias = deepT * 0.22;
//                 const localThresh =
//                     (0.48 - depthCavernBias) +
//                     noise3(sx * 0.012, 0.0, sz * 0.012, seed + 1111) * 0.12;
//                 if (cavernShape > localThresh) {
//                     const p = (cavernShape - localThresh) / (1.0 - localThresh);
//                     const floorBias = Math.max(0.0, Math.sin(wy * 0.09 + s) * 0.25);
//                     // carve = maxCarve(carve, p * 18.0 - floorBias + roughness * 2.8);
//                     carve = Math.max(carve, p * 18.0 - floorBias + roughness * 2.8);
//                 }
//             }

//             if (carve > 0.0) {
//                 d += carve;
//             }
//         }
//     }

//     const cx = Math.floor(x / CHUNK_SIZE);
//     const cy = Math.floor(y / CHUNK_SIZE);
//     const cz = Math.floor(z / CHUNK_SIZE);
//     for (let dx = -1; dx <= 1; dx++) {
//         for (let dy = -1; dy <= 1; dy++) {
//             for (let dz = -1; dz <= 1; dz++) {
//                 const edits = clientTerrainEdits.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
//                 if (!edits) continue;
//                 for (const ed of edits) {
//                     const dist = Math.hypot(x - ed.x, y - ed.y, z - ed.z);
//                     if (dist < ed.r) {
//                         const falloff = 1.0 - dist / ed.r;
//                         d += ed.strength * (falloff * falloff);
//                     }
//                 }
//             }
//         }
//     }
//     return d;
// }






// // export function initWorldScene(scene) {
// //     scene.background = new THREE.Color(0x0b0e14);
// //     scene.fog = new THREE.FogExp2(0x0b0e14, 0.014);

// //     scene.add(new THREE.HemisphereLight(0xddeeff, 0x223322, 1.1));
// //     const sun = new THREE.DirectionalLight(0xfff5e4, 1.4);
// //     sun.position.set(40, 80, 30);
// //     scene.add(sun);

// //     originAxesGroup = new THREE.Group();
// //     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 10, 0.2, 0, 0xff4d6d));
// //     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 10.2, 0, 0x80ed99));
// //     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 0.2, -10, 0x00ffcc));
// //     originAxesGroup.visible = DEBUG_CONFIG.enabled;
// //     scene.add(originAxesGroup);
// // }



// // export let AMBIENT_LIGHT_SCALE = 1.0; // Adjustable ambient slider variable (0.0 -> 2.0)

// // let sunLight = null;
// // let hemiLight = null;
// // let skyDome = null;

// // const DAY_SKY = new THREE.Color(0x6ba4d9);
// // const DUSK_SKY = new THREE.Color(0xd96b43);
// // const NIGHT_SKY = new THREE.Color(0x05070c);
// // const CAVE_SKY = new THREE.Color(0x020305);
// // const workColor = new THREE.Color();

// // export function initWorldScene(scene) {
// //     scene.background = NIGHT_SKY.clone();
// //     scene.fog = new THREE.FogExp2(0x05070c, 0.014);

// //     hemiLight = new THREE.HemisphereLight(0x88aacc, 0x1a221a, 0.25);
// //     scene.add(hemiLight);

// //     sunLight = new THREE.DirectionalLight(0xfff5e4, 1.6);
// //     sunLight.position.set(40, 80, 30);
// //     scene.add(sunLight);

// //     skyDome = new THREE.Mesh(
// //         new THREE.SphereGeometry(320, 16, 12),
// //         new THREE.MeshBasicMaterial({ color: DAY_SKY, side: THREE.BackSide, fog: false })
// //     );
// //     scene.add(skyDome);

// //     originAxesGroup = new THREE.Group();
// //     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 10, 0.2, 0, 0xff4d6d));
// //     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 10.2, 0, 0x80ed99));
// //     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 0.2, -10, 0x00ffcc));
// //     originAxesGroup.visible = DEBUG_CONFIG.enabled;
// //     scene.add(originAxesGroup);
// // }

// // export function updateDayNightLighting(scene, camera, registry) {
// //     if (!sunLight || !hemiLight) return;

// //     const t = registry.worldTime ?? 0.28;
// //     const sunAngle = (t - 0.25) * Math.PI * 2;
// //     const sunElev = Math.sin(sunAngle);

// //     sunLight.position.set(
// //         camera.position.x + Math.cos(sunAngle) * 90,
// //         camera.position.y + sunElev * 90,
// //         camera.position.z + 35
// //     );
// //     sunLight.target.position.copy(camera.position);
// //     sunLight.target.updateMatrixWorld();

// //     if (sunElev > 0.15) {
// //         const dayFactor = Math.min(1, (sunElev - 0.15) / 0.35);
// //         workColor.copy(DUSK_SKY).lerp(DAY_SKY, dayFactor);
// //     } else if (sunElev > -0.15) {
// //         const duskFactor = (sunElev + 0.15) / 0.30;
// //         workColor.copy(NIGHT_SKY).lerp(DUSK_SKY, duskFactor);
// //     } else {
// //         workColor.copy(NIGHT_SKY);
// //     }

// //     const surfY = getBaseSurfaceY(registry.seed, camera.position.x, camera.position.z);
// //     const depthUnderground = Math.max(0, surfY - camera.position.y);
// //     const caveExposure = Math.max(0.0, 1.0 - depthUnderground / 6.0);

// //     workColor.lerp(CAVE_SKY, 1.0 - caveExposure);
// //     scene.background.copy(workColor);
// //     scene.fog.color.copy(workColor);
// //     if (skyDome) skyDome.material.color.copy(workColor);

// //     const daySunIntensity = Math.max(0, sunElev) * 1.65 * caveExposure;
// //     const moonIntensity = sunElev < 0 ? Math.min(0.18, -sunElev * 0.18) * caveExposure : 0;
// //     sunLight.intensity = daySunIntensity + moonIntensity;
// //     sunLight.color.setHex(sunElev >= -0.05 ? 0xfff3dc : 0x6b8cce);

// //     const baseAmbient = (0.04 + Math.max(0, sunElev) * 0.22) * AMBIENT_LIGHT_SCALE;
// //     hemiLight.intensity = baseAmbient * (0.15 + 0.85 * caveExposure);
// // }


// export let AMBIENT_LIGHT_SCALE = 1.0;   // Debug slider: 0.0 -> 3.0
// export let CAVE_DARKNESS_SCALE = 2.0;   // Debug slider: 0.0 (no cave dim) -> 2.0 (fast dark)
// export let TORCH_LIGHT_INTENSITY = 6.0; // Debug slider: 0.0 -> 6.0

// export function setLightingParams({ ambientScale, caveDarkness, torchIntensity }) {
//     if (ambientScale !== undefined) AMBIENT_LIGHT_SCALE = ambientScale;
//     if (caveDarkness !== undefined) CAVE_DARKNESS_SCALE = caveDarkness;
//     if (torchIntensity !== undefined) TORCH_LIGHT_INTENSITY = torchIntensity;
// }

// let sunLight = null;
// let hemiLight = null;
// let skyDome = null;

// const DAY_SKY = new THREE.Color(0x6ba4d9);
// const DUSK_SKY = new THREE.Color(0xd96b43);
// const NIGHT_SKY = new THREE.Color(0x05070c);
// const CAVE_FOG = new THREE.Color(0x030407);
// const workColor = new THREE.Color();

// export function initWorldScene(scene) {
//     scene.background = NIGHT_SKY.clone();
//     scene.fog = new THREE.FogExp2(0x05070c, 0.014);

//     hemiLight = new THREE.HemisphereLight(0x88aacc, 0x1a221a, 0.25);
//     scene.add(hemiLight);

//     sunLight = new THREE.DirectionalLight(0xfff5e4, 1.6);
//     sunLight.position.set(40, 80, 30);
//     scene.add(sunLight);

//     skyDome = new THREE.Mesh(
//         new THREE.SphereGeometry(240, 16, 12),
//         new THREE.MeshBasicMaterial({ color: DAY_SKY, side: THREE.BackSide, fog: true })
//     );
//     scene.add(skyDome);

//     originAxesGroup = new THREE.Group();
//     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 10, 0.2, 0, 0xff4d6d));
//     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 10.2, 0, 0x80ed99));
//     originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 0.2, -10, 0x00ffcc));
//     originAxesGroup.visible = DEBUG_CONFIG.enabled;
//     scene.add(originAxesGroup);
// }

// export function updateDayNightLighting(scene, camera, registry) {
//     if (!sunLight || !hemiLight) return;

//     const t = registry.worldTime ?? 0.28;
//     const sunAngle = (t - 0.25) * Math.PI * 2;
//     const sunElev = Math.sin(sunAngle);

//     sunLight.position.set(
//         camera.position.x + Math.cos(sunAngle) * 90,
//         camera.position.y + sunElev * 90,
//         camera.position.z + 35
//     );
//     sunLight.target.position.copy(camera.position);
//     sunLight.target.updateMatrixWorld();

//     if (sunElev > 0.15) {
//         const dayFactor = Math.min(1, (sunElev - 0.15) / 0.35);
//         workColor.copy(DUSK_SKY).lerp(DAY_SKY, dayFactor);
//     } else if (sunElev > -0.15) {
//         const duskFactor = (sunElev + 0.15) / 0.30;
//         workColor.copy(NIGHT_SKY).lerp(DUSK_SKY, duskFactor);
//     } else {
//         workColor.copy(NIGHT_SKY);
//     }

//     const surfY = getBaseSurfaceY(registry.seed, camera.position.x, camera.position.z);
//     const depthUnderground = Math.max(0, surfY - camera.position.y);
//     const rawFade = Math.min(1.0, (depthUnderground / 14.0) * CAVE_DARKNESS_SCALE);
//     const caveExposure = Math.max(0.0, 1.0 - rawFade);

//     workColor.lerp(CAVE_FOG, 1.0 - caveExposure);
//     scene.background.copy(workColor);
//     scene.fog.color.copy(workColor);
//     scene.fog.density = 0.014 + (1.0 - caveExposure) * 0.022;
//     if (skyDome) {
//         skyDome.position.copy(camera.position);
//         skyDome.material.color.copy(workColor);
//     }

//     const daySunIntensity = Math.max(0, sunElev) * 1.65 * caveExposure;
//     const moonIntensity = sunElev < 0 ? Math.min(0.18, -sunElev * 0.18) * caveExposure : 0;
//     sunLight.intensity = daySunIntensity + moonIntensity;
//     sunLight.color.setHex(sunElev >= -0.05 ? 0xfff3dc : 0x6b8cce);

//     const baseAmbient = (0.04 + Math.max(0, sunElev) * 0.22) * AMBIENT_LIGHT_SCALE;
//     hemiLight.intensity = baseAmbient * (0.08 + 0.92 * caveExposure);
// }


// function makeAxisLine(x1, y1, z1, x2, y2, z2, colorHex) {
//     const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]);
//     return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: colorHex }));
// }

// function generateChunkProps3D(seed, cx, cy, cz) {
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;

//     // Quick reject: skip prop placement if chunk is high in sky or deep underground
//     const midSurf = getBaseSurfaceY(seed, startX + 8, startZ + 8);
//     if (startY > midSurf + 16 || startY + CHUNK_SIZE < midSurf - 16) {
//         return { trees: { items: [], sphere: null }, rocks: { items: [], sphere: null }, bushes: { items: [], sphere: null } };
//     }

//     return {
//         trees:  scatterSurfaceProps3D(seed, cx, cy, cz, 10,  CHUNK_PROP_POPULATION.trees),
//         rocks:  scatterSurfaceProps3D(seed, cx, cy, cz, 200, CHUNK_PROP_POPULATION.rocks),
//         bushes: scatterSurfaceProps3D(seed, cx, cy, cz, 400, CHUNK_PROP_POPULATION.bushes)
//     };
// }

// function scatterSurfaceProps3D(seed, cx, cy, cz, salt, cfg) {
//     const items = [];
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;
//     const span = Math.max(0, cfg.max - cfg.min + 1);
//     const count = cfg.min + Math.floor(seededHash(seed, cx * 31 + cy, cz, salt) * span);

//     const bounds = new THREE.Box3();
//     const ptMin = new THREE.Vector3();
//     const ptMax = new THREE.Vector3();

//     for (let i = 0; i < count; i++) {
//         const base = salt + i * 4;
//         const wx = startX + seededHash(seed, cx, cz + cy, base + 1) * CHUNK_SIZE;
//         const wz = startZ + seededHash(seed, cx + cy, cz, base + 2) * CHUNK_SIZE;
//         if (Math.hypot(wx, wz) < cfg.clearRadius) continue;

//         // Scan downward inside this 24m vertical chunk for solid ground with open sky above
//         let wy = null;
//         for (let y = startY + CHUNK_SIZE - 0.5; y >= startY; y -= 0.5) {
//             const dFloor = getDensity(seed, wx, y, wz);
//             const dAbove = getDensity(seed, wx, y + 1.2, wz);
//             if (dFloor < 0 && dAbove > 0.4) {
//                 // Interpolate exact surface Y and verify solid footing across prop footprint
//                 const dStepAbove = getDensity(seed, wx, y + 0.5, wz);
//                 const exactY = dStepAbove >= 0 ? y + 0.5 * (dStepAbove / (dStepAbove - dFloor)) : y;
//                 const solidFootprint =
//                     getDensity(seed, wx + 0.6, exactY - 0.6, wz) < -0.2 &&
//                     getDensity(seed, wx - 0.6, exactY - 0.6, wz) < -0.2 &&
//                     getDensity(seed, wx, exactY - 0.6, wz + 0.6) < -0.2 &&
//                     getDensity(seed, wx, exactY - 0.6, wz - 0.6) < -0.2;

//                 if (solidFootprint) {
//                     wy = exactY - 0.12; // Embed base slightly into slope so roots/rocks never float
//                 }
//                 break;
//             }
//         }
//         if (wy === null) continue;

//         const yaw = seededHash(seed, cx, cz, base + 3) * Math.PI * 2;
//         const scale = cfg.minScale + seededHash(seed, cx, cz, base + 4) * (cfg.maxScale - cfg.minScale);
//         items.push({ x: wx, y: wy, z: wz, yaw, scale });

//         const r = cfg.radiusPad * scale;
//         ptMin.set(wx - r, wy - 0.5, wz - r);
//         ptMax.set(wx + r, wy + cfg.heightPad * scale, wz + r);
//         bounds.expandByPoint(ptMin);
//         bounds.expandByPoint(ptMax);
//     }

//     const sphere = items.length > 0 ? bounds.getBoundingSphere(new THREE.Sphere()) : null;
//     return { items, sphere };
// }

// // export function updateWorldChunks(scene, camera, registry) {
// //     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

// //     // Stream around player focal point so zooming camera out never unloads terrain in front of you
// //     const lid = registry.localId;
// //     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
// //     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
// //     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

// //     const centerCx = Math.floor(focusX / CHUNK_SIZE);
// //     const centerCy = Math.floor(focusY / CHUNK_SIZE);
// //     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

// //     const needed = new Set();

// //     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
// //         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
// //             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
// //                 const cx = centerCx + dx;
// //                 const cy = centerCy + dy;
// //                 const cz = centerCz + dz;
// //                 const key = `${cx}:${cy}:${cz}`;
// //                 needed.add(key);

// //                 if (!loadedChunks.has(key)) {
// //                     const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
// //                     scene.add(chunkGroup);
// //                     loadedChunks.set(key, chunkGroup);
// //                     chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
// //                 }
// //             }
// //         }
// //     }

// //     for (const [key, group] of loadedChunks.entries()) {
// //         if (!needed.has(key)) {
// //             scene.remove(group);
// //             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
// //             loadedChunks.delete(key);
// //             chunkPropData.delete(key);
// //         } else {
// //             const dbg = group.getObjectByName('debugChunkVisuals');
// //             if (dbg) dbg.visible = DEBUG_CONFIG.enabled;
// //         }
// //     }
// // }


// const dirtyChunkKeys = new Set();

// // export function applyTerrainEdit(edit) {
// //     if (!edit) return;
// //     const cx = Math.floor(edit.x / CHUNK_SIZE);
// //     const cy = Math.floor(edit.y / CHUNK_SIZE);
// //     const cz = Math.floor(edit.z / CHUNK_SIZE);
// //     const key = `${cx}:${cy}:${cz}`;

// //     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, []);
// //     clientTerrainEdits.get(key).push(edit);

// //     // Mark the edited chunk + all 26 neighbors dirty so shared boundary seams re-stitch cleanly
// //     for (let dx = -1; dx <= 1; dx++) {
// //         for (let dy = -1; dy <= 1; dy++) {
// //             for (let dz = -1; dz <= 1; dz++) {
// //                 const nKey = `${cx + dx}:${cy + dy}:${cz + dz}`;
// //                 if (loadedChunks.has(nKey)) dirtyChunkKeys.add(nKey);
// //             }
// //         }
// //     }
// // }

// // export function applyTerrainEdit(edit) {
// //     if (!edit) return;
// //     const cx = Math.floor(edit.x / CHUNK_SIZE);
// //     const cy = Math.floor(edit.y / CHUNK_SIZE);
// //     const cz = Math.floor(edit.z / CHUNK_SIZE);
// //     const key = `${cx}:${cy}:${cz}`;

// //     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, []);
// //     clientTerrainEdits.get(key).push(edit);

// //     // Only rebuild chunks whose padded voxel grid actually intersects the brush sphere
// //     const pad = edit.r + VOXEL_SIZE * 2;
// //     const minCx = Math.floor((edit.x - pad) / CHUNK_SIZE);
// //     const maxCx = Math.floor((edit.x + pad) / CHUNK_SIZE);
// //     const minCy = Math.floor((edit.y - pad) / CHUNK_SIZE);
// //     const maxCy = Math.floor((edit.y + pad) / CHUNK_SIZE);
// //     const minCz = Math.floor((edit.z - pad) / CHUNK_SIZE);
// //     const maxCz = Math.floor((edit.z + pad) / CHUNK_SIZE);

// //     for (let ix = minCx; ix <= maxCx; ix++) {
// //         for (let iy = minCy; iy <= maxCy; iy++) {
// //             for (let iz = minCz; iz <= maxCz; iz++) {
// //                 const nKey = `${ix}:${iy}:${iz}`;
// //                 if (loadedChunks.has(nKey)) dirtyChunkKeys.add(nKey);
// //             }
// //         }
// //     }
// // }


// const appliedEditIds = new Set();

// export function getAppliedEditCount() {
//     return appliedEditIds.size;
// }

// export function applyTerrainEdit(edit) {
//     if (!edit) return;
//     if (edit.id !== undefined) {
//         if (appliedEditIds.has(edit.id)) return;
//         appliedEditIds.add(edit.id);
//     }

//     const cx = Math.floor(edit.x / CHUNK_SIZE);
//     const cy = Math.floor(edit.y / CHUNK_SIZE);
//     const cz = Math.floor(edit.z / CHUNK_SIZE);
//     const key = `${cx}:${cy}:${cz}`;

//     if (!clientTerrainEdits.has(key)) clientTerrainEdits.set(key, []);
//     clientTerrainEdits.get(key).push(edit);

//     const pad = edit.r + VOXEL_SIZE * 2;
//     const minCx = Math.floor((edit.x - pad) / CHUNK_SIZE);
//     const maxCx = Math.floor((edit.x + pad) / CHUNK_SIZE);
//     const minCy = Math.floor((edit.y - pad) / CHUNK_SIZE);
//     const maxCy = Math.floor((edit.y + pad) / CHUNK_SIZE);
//     const minCz = Math.floor((edit.z - pad) / CHUNK_SIZE);
//     const maxCz = Math.floor((edit.z + pad) / CHUNK_SIZE);

//     for (let ix = minCx; ix <= maxCx; ix++) {
//         for (let iy = minCy; iy <= maxCy; iy++) {
//             for (let iz = minCz; iz <= maxCz; iz++) {
//                 const nKey = `${ix}:${iy}:${iz}`;
//                 if (loadedChunks.has(nKey)) dirtyChunkKeys.add(nKey);
//             }
//         }
//     }
// }



// // export function updateWorldChunks(scene, camera, registry) {
// //     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

// //     // 1. Immediately rebuild any chunks modified by live pickaxe sculpting
// //     if (dirtyChunkKeys.size > 0) {
// //         for (const key of Array.from(dirtyChunkKeys)) {
// //             dirtyChunkKeys.delete(key);
// //             const oldGroup = loadedChunks.get(key);
// //             if (oldGroup) {
// //                 scene.remove(oldGroup);
// //                 oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
// //             }
// //             const [cx, cy, cz] = key.split(':').map(Number);
// //             const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
// //             scene.add(newGroup);
// //             loadedChunks.set(key, newGroup);
// //             chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
// //         }
// //     }

// //     // 2. Stream chunks around player focal point
// //     const lid = registry.localId;
// //     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
// //     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
// //     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

// //     const centerCx = Math.floor(focusX / CHUNK_SIZE);
// //     const centerCy = Math.floor(focusY / CHUNK_SIZE);
// //     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

// //     const needed = new Set();
// //     const pendingBuilds = [];

// //     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
// //         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
// //             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
// //                 const cx = centerCx + dx;
// //                 const cy = centerCy + dy;
// //                 const cz = centerCz + dz;
// //                 const key = `${cx}:${cy}:${cz}`;
// //                 needed.add(key);

// //                 if (!loadedChunks.has(key)) {
// //                     const distSq = dx * dx + dy * dy + dz * dz;
// //                     pendingBuilds.push({ cx, cy, cz, key, distSq });
// //                 }
// //             }
// //         }
// //     }

// //     pendingBuilds.sort((a, b) => a.distSq - b.distSq);
// //     const maxPerFrame = 2;
// //     for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
// //         const { cx, cy, cz, key } = pendingBuilds[i];
// //         const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
// //         scene.add(chunkGroup);
// //         loadedChunks.set(key, chunkGroup);
// //         chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
// //     }

// //     for (const [key, group] of loadedChunks.entries()) {
// //         if (!needed.has(key)) {
// //             scene.remove(group);
// //             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
// //             loadedChunks.delete(key);
// //             chunkPropData.delete(key);
// //         } else {
// //             const dbg = group.getObjectByName('debugChunkVisuals');
// //             if (dbg) dbg.visible = DEBUG_CONFIG.enabled;
// //         }
// //     }
// // }

// export function updateWorldChunks(scene, camera, registry) {
//     if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

//     // 1. Rebuild dirty sculpted chunks budgeted at 1 per frame (closest to player first) so spam-digging never stutters
//     if (dirtyChunkKeys.size > 0) {
//         // const lid = registry.localId;
//         const lid = registry.freeCamDetached ? null : registry.localId;
//         const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//         const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//         const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//         let bestKey = null;
//         let bestDistSq = Infinity;
//         for (const key of dirtyChunkKeys) {
//             const [cx, cy, cz] = key.split(':').map(Number);
//             const wx = (cx + 0.5) * CHUNK_SIZE;
//             const wy = (cy + 0.5) * CHUNK_SIZE;
//             const wz = (cz + 0.5) * CHUNK_SIZE;
//             const dSq = (wx - px) ** 2 + (wy - py) ** 2 + (wz - pz) ** 2;
//             if (dSq < bestDistSq) {
//                 bestDistSq = dSq;
//                 bestKey = key;
//             }
//         }

//         if (bestKey) {
//             dirtyChunkKeys.delete(bestKey);
//             const [cx, cy, cz] = bestKey.split(':').map(Number);
//             const newGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//             scene.add(newGroup);

//             const oldGroup = loadedChunks.get(bestKey);
//             if (oldGroup) {
//                 scene.remove(oldGroup);
//                 oldGroup.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             }
//             loadedChunks.set(bestKey, newGroup);
//             if (cy >= 0) {
//                 chunkPropData.set(bestKey, generateChunkProps3D(registry.seed, cx, cy, cz));
//             }
//         }
//     }

//     // 2. Stream chunks around player focal point
//     // const lid = registry.localId;
//     const lid = registry.freeCamDetached ? null : registry.localId;
//     const focusX = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : camera.position.x;
//     const focusY = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : camera.position.y;
//     const focusZ = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : camera.position.z;

//     const centerCx = Math.floor(focusX / CHUNK_SIZE);
//     const centerCy = Math.floor(focusY / CHUNK_SIZE);
//     const centerCz = Math.floor(focusZ / CHUNK_SIZE);

//     const needed = new Set();
//     const pendingBuilds = [];

//     for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
//         for (let dy = -VIEW_RADIUS_Y; dy <= VIEW_RADIUS_Y; dy++) {
//             for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
//                 const cx = centerCx + dx;
//                 const cy = centerCy + dy;
//                 const cz = centerCz + dz;
//                 const key = `${cx}:${cy}:${cz}`;
//                 needed.add(key);

//                 if (!loadedChunks.has(key)) {
//                     const distSq = dx * dx + dy * dy + dz * dz;
//                     pendingBuilds.push({ cx, cy, cz, key, distSq });
//                 }
//             }
//         }
//     }

//     pendingBuilds.sort((a, b) => a.distSq - b.distSq);
//     const maxPerFrame = 2;
//     for (let i = 0; i < Math.min(maxPerFrame, pendingBuilds.length); i++) {
//         const { cx, cy, cz, key } = pendingBuilds[i];
//         const chunkGroup = buildTerrainChunk3D(registry.seed, cx, cy, cz);
//         scene.add(chunkGroup);
//         loadedChunks.set(key, chunkGroup);
//         chunkPropData.set(key, generateChunkProps3D(registry.seed, cx, cy, cz));
//     }

//     for (const [key, group] of loadedChunks.entries()) {
//         if (!needed.has(key)) {
//             scene.remove(group);
//             group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
//             loadedChunks.delete(key);
//             chunkPropData.delete(key);
//         } else {
//             // const dbg = group.getObjectByName('debugChunkVisuals');
//             // if (dbg) dbg.visible = DEBUG_CONFIG.enabled;
//             const dbg = group.getObjectByName('debugChunkVisuals');
//             if (dbg) dbg.visible = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showChunkGrid;
//         }
//     }
// }


// function buildTerrainChunk3D(seed, cx, cy, cz) {
//     const group = new THREE.Group();
//     const startX = cx * CHUNK_SIZE;
//     const startY = cy * CHUNK_SIZE;
//     const startZ = cz * CHUNK_SIZE;

//     // Pad 1 voxel on +X/+Y/+Z so neighboring 3D chunks stitch seamlessly without cracks
//     const geom = buildSurfaceNetsGeometry(
//         CHUNK_SIZE + VOXEL_SIZE * 2,
//         VOXEL_SIZE,
//         startX,
//         startY,
//         startZ,
//         (wx, wy, wz) => getDensity(seed, wx, wy, wz)
//     );


//     // if (geom) {
//     //     const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
//     //         color: cy < 0 ? 0x454952 : 0x3b5238,
//     //         flatShading: true,
//     //         roughness: 0.9,
//     //         side: THREE.DoubleSide
//     //     }));
//     //     mesh.name = 'terrainMesh';
//     //     mesh.updateMatrixWorld();
//     //     group.add(mesh);


//     if (geom) {
//         geom.boundsTree = new MeshBVH(geom);

//         // const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
//         //     color: cy < 0 ? 0x454952 : 0x3b5238,
//         //     flatShading: true,
//         //     roughness: 0.9,
//         //     side: THREE.DoubleSide
//         // }));

//         const terrainTex = getProceduralTexture(cy < 0 ? 'terrain_stone' : 'terrain_grass', 64);
//         const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
//             map: terrainTex,
//             bumpMap: terrainTex,
//             bumpScale: 0.08,
//             flatShading: true,
//             roughness: 0.92,
//             side: THREE.DoubleSide
//         }));

//         mesh.name = 'terrainMesh';
//         mesh.updateMatrixWorld();
//         group.add(mesh);

//         const debugGroup = new THREE.Group();
//         debugGroup.name = 'debugChunkVisuals';
//         debugGroup.visible = DEBUG_CONFIG.enabled;

//         // Isosurface triangle wireframe
//         const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
//             color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
//         }));
//         debugGroup.add(wire);

//         // 16m x 16m x 16m 3D Cubic Chunk Wireframe Box
//         const cubeEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE));
//         const cubeLine = new THREE.LineSegments(
//             cubeEdges,
//             new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.35 })
//         );
//         cubeLine.position.set(startX + CHUNK_SIZE * 0.5, startY + CHUNK_SIZE * 0.5, startZ + CHUNK_SIZE * 0.5);
//         debugGroup.add(cubeLine);

//         group.add(debugGroup);
//     }

//     return group;
// }




























