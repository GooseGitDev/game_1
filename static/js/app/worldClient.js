import * as THREE from 'three';
import { DEBUG_CONFIG } from './debugClient.js';

export const CHUNK_SIZE = 32;
export const VIEW_RADIUS = 2; // 5x5 = 25 active chunks
const CHUNK_SEGMENTS = 16;

// //Edit per-chunk prop population right here
// export const CHUNK_PROP_POPULATION = {
//     trees:  { min: 8,  max: 16, minScale: 0.75, maxScale: 1.40, clearRadius: 6.0, heightPad: 7.2, radiusPad: 1.8 },
//     rocks:  { min: 5,  max: 10, minScale: 0.55, maxScale: 1.45, clearRadius: 4.0, heightPad: 1.2, radiusPad: 1.0 },
//     bushes: { min: 8,  max: 14, minScale: 0.65, maxScale: 1.25, clearRadius: 4.0, heightPad: 1.2, radiusPad: 0.9 }
// };

export const CHUNK_PROP_POPULATION = {
    trees:  { min: 0,  max: 50, minScale: 0.75, maxScale: 1.40, clearRadius: 6.0, heightPad: 7.2, radiusPad: 1.8 },
    rocks:  { min: 0,  max: 50, minScale: 0.55, maxScale: 1.45, clearRadius: 4.0, heightPad: 1.2, radiusPad: 1.0 },
    bushes: { min: 0,  max: 50, minScale: 0.65, maxScale: 1.25, clearRadius: 4.0, heightPad: 1.2, radiusPad: 0.9 }
};

export function getMaxActiveProps(propKey) {
    const activeChunks = (VIEW_RADIUS * 2 + 1) ** 2;
    return activeChunks * (CHUNK_PROP_POPULATION[propKey]?.max || 16);
}

const loadedChunks = new Map();
const chunkPropData = new Map();
let originAxesGroup = null;

function seededHash(seed, a, b, c = 0) {
    let h = Math.imul(seed ^ a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export function getActiveChunkProps() {
    return chunkPropData;
}

export function getTerrainHeight(seed, x, z, layer = 0) {
    if (layer !== 0) return 0.0;
    const s = seed * 0.013;
    const ridge = Math.sin(x * 0.025 + s) * Math.cos(z * 0.025 - s) * 14.0;
    const hills = Math.sin(x * 0.09 - s * 2.0) * 2.2 + Math.cos(z * 0.08 + s) * 2.2;
    const detail = Math.sin((x + z) * 0.22) * 0.45;
    return ridge + hills + detail;
}

export function initWorldScene(scene) {
    scene.background = new THREE.Color(0x0b0e14);
    scene.fog = new THREE.FogExp2(0x0b0e14, 0.012);

    scene.add(new THREE.HemisphereLight(0xddeeff, 0x223322, 1.1));
    const sun = new THREE.DirectionalLight(0xfff5e4, 1.4);
    sun.position.set(40, 80, 30);
    scene.add(sun);

    originAxesGroup = new THREE.Group();
    originAxesGroup.add(makeAxisLine(0, 0.2, 0, 10, 0.2, 0, 0xff4d6d));
    originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 10.2, 0, 0x80ed99));
    originAxesGroup.add(makeAxisLine(0, 0.2, 0, 0, 0.2, -10, 0x00ffcc));
    originAxesGroup.visible = DEBUG_CONFIG.enabled;
    scene.add(originAxesGroup);
}

function makeAxisLine(x1, y1, z1, x2, y2, z2, colorHex) {
    const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]);
    return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: colorHex }));
}

function generateChunkProps(seed, cx, cz, layer) {
    if (layer !== 0) {
        return {
            trees:  { items: [], sphere: null },
            rocks:  { items: [], sphere: null },
            bushes: { items: [], sphere: null }
        };
    }
    return {
        trees:  scatterPropGroup(seed, cx, cz, layer, 10,  CHUNK_PROP_POPULATION.trees),
        rocks:  scatterPropGroup(seed, cx, cz, layer, 200, CHUNK_PROP_POPULATION.rocks),
        bushes: scatterPropGroup(seed, cx, cz, layer, 400, CHUNK_PROP_POPULATION.bushes)
    };
}

function scatterPropGroup(seed, cx, cz, layer, salt, cfg) {
    const items = [];
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const span = Math.max(0, cfg.max - cfg.min + 1);
    const count = cfg.min + Math.floor(seededHash(seed, cx, cz, salt) * span);

    const bounds = new THREE.Box3();
    const ptMin = new THREE.Vector3();
    const ptMax = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
        const base = salt + i * 4;
        const wx = startX + seededHash(seed, cx, cz, base + 1) * CHUNK_SIZE;
        const wz = startZ + seededHash(seed, cx, cz, base + 2) * CHUNK_SIZE;
        if (Math.hypot(wx, wz) < cfg.clearRadius) continue;

        const wy = getTerrainHeight(seed, wx, wz, layer);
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

export function updateWorldChunks(scene, camera, registry) {
    if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

    const centerCx = Math.floor(camera.position.x / CHUNK_SIZE);
    const centerCz = Math.floor(camera.position.z / CHUNK_SIZE);
    const layer = registry.activeLayer;
    const needed = new Set();

    for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
        for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
            const cx = centerCx + dx;
            const cz = centerCz + dz;
            const key = `${layer}:${cx}:${cz}`;
            needed.add(key);

            if (!loadedChunks.has(key)) {
                const chunkGroup = buildTerrainChunk(registry.seed, cx, cz, layer);
                scene.add(chunkGroup);
                loadedChunks.set(key, chunkGroup);
                chunkPropData.set(key, generateChunkProps(registry.seed, cx, cz, layer));
            }
        }
    }

    for (const [key, group] of loadedChunks.entries()) {
        if (!needed.has(key)) {
            scene.remove(group);
            group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
            loadedChunks.delete(key);
            chunkPropData.delete(key);
        } else {
            const dbg = group.getObjectByName('debugChunkVisuals');
            if (dbg) dbg.visible = DEBUG_CONFIG.enabled;
        }
    }
}

function buildTerrainChunk(seed, cx, cz, layer) {
    const group = new THREE.Group();
    const geom = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SEGMENTS, CHUNK_SEGMENTS);
    geom.rotateX(-Math.PI / 2);

    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const worldOffsetX = startX + CHUNK_SIZE * 0.5;
    const worldOffsetZ = startZ + CHUNK_SIZE * 0.5;
    const pos = geom.attributes.position;

    for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + worldOffsetX;
        const wz = pos.getZ(i) + worldOffsetZ;
        pos.setY(i, getTerrainHeight(seed, wx, wz, layer));
    }
    geom.computeVertexNormals();

    const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
        color: layer === 0 ? 0x3b5238 : 0x383b42, flatShading: true, roughness: 0.9
    }));
    mesh.position.set(worldOffsetX, 0, worldOffsetZ);
    group.add(mesh);

    const debugGroup = new THREE.Group();
    debugGroup.name = 'debugChunkVisuals';
    debugGroup.visible = DEBUG_CONFIG.enabled;

    const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
        color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
    }));
    wire.position.set(worldOffsetX, 0.02, worldOffsetZ);
    debugGroup.add(wire);

    const borderPts = [];
    const step = CHUNK_SIZE / CHUNK_SEGMENTS;
    for (let i = 0; i <= CHUNK_SEGMENTS; i++) borderPts.push(new THREE.Vector3(startX + i * step, getTerrainHeight(seed, startX + i * step, startZ, layer) + 0.08, startZ));
    for (let i = 1; i <= CHUNK_SEGMENTS; i++) borderPts.push(new THREE.Vector3(startX + CHUNK_SIZE, getTerrainHeight(seed, startX + CHUNK_SIZE, startZ + i * step, layer) + 0.08, startZ + i * step));
    for (let i = CHUNK_SEGMENTS - 1; i >= 0; i--) borderPts.push(new THREE.Vector3(startX + i * step, getTerrainHeight(seed, startX + i * step, startZ + CHUNK_SIZE, layer) + 0.08, startZ + CHUNK_SIZE));
    for (let i = CHUNK_SEGMENTS - 1; i >= 0; i--) borderPts.push(new THREE.Vector3(startX, getTerrainHeight(seed, startX, startZ + i * step, layer) + 0.08, startZ + i * step));

    debugGroup.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(borderPts),
        new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.6 })
    ));

    group.add(debugGroup);
    return group;
}
