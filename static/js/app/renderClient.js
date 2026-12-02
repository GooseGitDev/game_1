// static/js/app/renderClient.js
import * as THREE from 'three';
import { createCharacterPrefab, animateCharacterPrefab } from './prefabFactoryClient.js?v=30';

const entityMeshes = new Map();

export function createRenderer(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    return renderer;
}

export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
    const activeIds = new Set(Object.keys(registry.posX));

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

        mesh.position.set(registry.posX[id], registry.posY[id], registry.posZ[id]);
        mesh.rotation.y = registry.yaw[id] || 0;

        const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
        animateCharacterPrefab(mesh, speed, timeSec);
    }

    renderer.render(scene, camera);
}
