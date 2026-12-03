import * as THREE from 'three';
import { DEBUG_CONFIG } from './debugClient.js?v=35';

export const CHUNK_SIZE = 32;
export const VIEW_RADIUS = 2; // 5x5 active chunks (max 64m–80m render distance)
const CHUNK_SEGMENTS = 16;

const loadedChunks = new Map();
let originAxesGroup = null;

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
    const geom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, y1, z1),
        new THREE.Vector3(x2, y2, z2)
    ]);
    return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: colorHex }));
}

export function updateWorldChunks(scene, registry) {
    if (originAxesGroup) originAxesGroup.visible = DEBUG_CONFIG.enabled;

    const lid = registry.localId;
    const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;
    const layer = registry.activeLayer;

    const centerCx = Math.floor(px / CHUNK_SIZE);
    const centerCz = Math.floor(pz / CHUNK_SIZE);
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
            }
        }
    }

    for (const [key, group] of loadedChunks.entries()) {
        if (!needed.has(key)) {
            scene.remove(group);
            group.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
            loadedChunks.delete(key);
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
        color: layer === 0 ? 0x3b5238 : 0x383b42,
        flatShading: true,
        roughness: 0.9
    }));
    mesh.position.set(worldOffsetX, 0, worldOffsetZ);
    group.add(mesh);

    // Debug group: Triangle wireframe + bright 32m chunk perimeter border
    const debugGroup = new THREE.Group();
    debugGroup.name = 'debugChunkVisuals';
    debugGroup.visible = DEBUG_CONFIG.enabled;

    const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
        color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
    }));
    wire.position.set(worldOffsetX, 0.02, worldOffsetZ);
    debugGroup.add(wire);

    // Terrain-hugging 32m chunk perimeter border
    const borderPts = [];
    const step = CHUNK_SIZE / CHUNK_SEGMENTS;
    for (let i = 0; i <= CHUNK_SEGMENTS; i++) borderPts.push(new THREE.Vector3(startX + i * step, getTerrainHeight(seed, startX + i * step, startZ, layer) + 0.08, startZ));
    for (let i = 1; i <= CHUNK_SEGMENTS; i++) borderPts.push(new THREE.Vector3(startX + CHUNK_SIZE, getTerrainHeight(seed, startX + CHUNK_SIZE, startZ + i * step, layer) + 0.08, startZ + i * step));
    for (let i = CHUNK_SEGMENTS - 1; i >= 0; i--) borderPts.push(new THREE.Vector3(startX + i * step, getTerrainHeight(seed, startX + i * step, startZ + CHUNK_SIZE, layer) + 0.08, startZ + CHUNK_SIZE));
    for (let i = CHUNK_SEGMENTS - 1; i >= 0; i--) borderPts.push(new THREE.Vector3(startX, getTerrainHeight(seed, startX, startZ + i * step, layer) + 0.08, startZ + i * step));

    const borderLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(borderPts),
        new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.55 })
    );
    debugGroup.add(borderLine);

    group.add(debugGroup);
    return group;
}
