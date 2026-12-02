// static/js/app/worldClient.js
import * as THREE from 'three';
import { DEBUG_CONFIG } from './debugClient.js?v=30';

export const CHUNK_SIZE = 32;
const CHUNK_SEGMENTS = 16;
const VIEW_RADIUS = 2;

const loadedChunks = new Map();
let originAxesGroup = null;

export function getTerrainHeight(seed, x, z, layer = 0) {
    if (layer !== 0) return 0.0;
    const s = seed * 0.013;
    const ridge = Math.sin(x * 0.025 + s) * mathCos(z * 0.025 - s) * 14.0;
    const hills = Math.sin(x * 0.09 - s * 2.0) * 2.2 + Math.cos(z * 0.08 + s) * 2.2;
    const detail = Math.sin((x + z) * 0.22) * 0.45;
    return ridge + hills + detail;
}
function mathCos(v) { return Math.cos(v); }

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
            // Sync terrain triangle wireframe visibility with F3 debug toggle
            const wire = group.getObjectByName('debugWireframe');
            if (wire) wire.visible = DEBUG_CONFIG.enabled;
        }
    }
}

function buildTerrainChunk(seed, cx, cz, layer) {
    const group = new THREE.Group();
    const geom = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SEGMENTS, CHUNK_SEGMENTS);
    geom.rotateX(-Math.PI / 2);

    const worldOffsetX = cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    const worldOffsetZ = cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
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

    const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
        color: 0x00ffcc, wireframe: true, transparent: true, opacity: 0.08
    }));
    wire.name = 'debugWireframe';
    wire.visible = DEBUG_CONFIG.enabled;
    wire.position.copy(mesh.position);
    wire.position.y += 0.02;
    group.add(wire);

    return group;
}
