// static/js/app/renderClient.js (Camera-Centered Culling + Socket Attachment for Equipped Items)
import * as THREE from 'three';
import { createCharacterPrefab, createCrossbowPrefab, animateCharacterPrefab } from './prefabFactoryClient.js';
import { CHUNK_SIZE, VIEW_RADIUS } from './worldClient.js';

export const entityMeshes = new Map();

export function createRenderer(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    return renderer;
}

export function resizeViewport(viewportWrap, gameCanvas, debugCanvas, renderer, camera) {
    const w = viewportWrap.clientWidth || 800;
    const h = viewportWrap.clientHeight || 500;
    if (gameCanvas.width !== w || gameCanvas.height !== h) {
        gameCanvas.width = w;
        gameCanvas.height = h;
        debugCanvas.width = w;
        debugCanvas.height = h;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
}

export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
    const activeIds = new Set(Object.keys(registry.posX));
    const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
    const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

    for (const [id, mesh] of entityMeshes.entries()) {
        if (!activeIds.has(id)) {
            if (mesh.parent) mesh.parent.remove(mesh);
            entityMeshes.delete(id);
        }
    }

    for (const id of activeIds) {
        const kind = registry.kind[id];
        let mesh = entityMeshes.get(id);
        if (!mesh) {
            mesh = kind === 'item'
                ? createCrossbowPrefab()
                : createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
            scene.add(mesh);
            entityMeshes.set(id, mesh);
        }

        // Handle item attachment states (world vs equipped in socket vs hidden in inventory)
        if (kind === 'item') {
            const istate = registry.itemState[id];
            const ownerId = String(registry.ownerId[id]);
            if (istate === 'equipped' && entityMeshes.has(ownerId)) {
                const socket = entityMeshes.get(ownerId).userData.rig?.rightHandSocket;
                if (socket && mesh.parent !== socket) {
                    socket.add(mesh);
                    mesh.position.set(0, -0.05, 0);
                    mesh.rotation.set(-Math.PI / 2, 0, 0);
                }
                mesh.visible = entityMeshes.get(ownerId).visible;
                continue;
            } else if (istate === 'inventory') {
                mesh.visible = false;
                continue;
            } else if (mesh.parent !== scene) {
                scene.add(mesh);
                mesh.rotation.set(0, 0, 0);
            }
        }

        const ex = registry.posX[id];
        const ez = registry.posZ[id];
        const entCx = Math.floor(ex / CHUNK_SIZE);
        const entCz = Math.floor(ez / CHUNK_SIZE);

        const inRange = (registry.layer[id] === registry.activeLayer) &&
            (Math.abs(entCx - camCx) <= VIEW_RADIUS) &&
            (Math.abs(entCz - camCz) <= VIEW_RADIUS);

        mesh.visible = inRange;
        if (!inRange) continue;

        mesh.position.set(ex, registry.posY[id], ez);
        mesh.rotation.y = registry.yaw[id] || 0;

        if (kind === 'character') {
            const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
            animateCharacterPrefab(mesh, speed, timeSec, registry.heldItem[id] !== null);
        }
    }

    renderer.render(scene, camera);
}
