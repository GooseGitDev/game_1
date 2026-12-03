// static/js/app/renderClient.js
import * as THREE from 'three';
import { createCharacterPrefab, animateCharacterPrefab } from './prefabFactoryClient.js?v=35';
import { CHUNK_SIZE, VIEW_RADIUS } from './worldClient.js?v=35';

const entityMeshes = new Map();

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
    const lid = registry.localId;
    const localCx = lid && registry.posX[lid] !== undefined ? Math.floor(registry.posX[lid] / CHUNK_SIZE) : 0;
    const localCz = lid && registry.posZ[lid] !== undefined ? Math.floor(registry.posZ[lid] / CHUNK_SIZE) : 0;

    for (const [id, mesh] of entityMeshes.entries()) {
        if (!activeIds.has(id)) {
            scene.remove(mesh);
            entityMeshes.delete(id);
        }
    }

    for (const id of activeIds) {
        let mesh = entityMeshes.get(id);
        if (!mesh) {
            mesh = createCharacterPrefab(
                registry.race[id] || 'humanoid',
                registry.bodyType[id] || 'adult_male',
                registry.skinTone[id] || '#d8a48f'
            );
            scene.add(mesh);
            entityMeshes.set(id, mesh);
        }

        const ex = registry.posX[id];
        const ez = registry.posZ[id];
        const entCx = Math.floor(ex / CHUNK_SIZE);
        const entCz = Math.floor(ez / CHUNK_SIZE);

        // Cull entities outside active chunk radius or on a different world layer
        const inRange = (registry.layer[id] === registry.activeLayer) &&
            (Math.abs(entCx - localCx) <= VIEW_RADIUS) &&
            (Math.abs(entCz - localCz) <= VIEW_RADIUS);

        mesh.visible = inRange;
        if (!inRange) continue;

        mesh.position.set(ex, registry.posY[id], ez);
        mesh.rotation.y = registry.yaw[id] || 0;

        const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
        animateCharacterPrefab(mesh, speed, timeSec);
    }

    renderer.render(scene, camera);
}
