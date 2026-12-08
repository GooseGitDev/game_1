import * as THREE from 'three';
import { sendNetworkActions } from './networkClient.js';
import { pollControllerSystem } from './controllerClient.js';
import { initWorldScene, updateWorldChunks, updateDayNightLighting } from './worldClient.js';
import { stepLocalCapsulePhysics } from './physicsClient.js';
import { createCamera, updateCameraSystem } from './cameraClient.js';
import { createRenderer, resizeViewport, entityMeshes, syncAndRenderEntities } from './renderClient.js';
import { updateAimRaycast, getCameraAimRay } from './raycastClient.js';
import { renderDebugOverlay } from './debugClient.js';

export function startClientLoop(viewportWrap, gameCanvas, debugCanvas, registry) {
    const scene = new THREE.Scene();
    const camera = createCamera(gameCanvas);
    const renderer = createRenderer(gameCanvas);
    const debugCtx = debugCanvas.getContext('2d');

    initWorldScene(scene);

    let lastTime = performance.now();
    function frame(now) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        registry.fps = dt > 0 ? Math.round(1 / dt) : 0;

        resizeViewport(viewportWrap, gameCanvas, debugCanvas, renderer, camera);
        pollControllerSystem(registry, dt);
        updateWorldChunks(scene, camera, registry);
        stepLocalCapsulePhysics(registry, dt);
        updateCameraSystem(camera, registry, dt);
        updateDayNightLighting(scene, camera, registry);
        syncAndRenderEntities(renderer, scene, camera, registry, now / 1000);
        updateAimRaycast(camera, entityMeshes, registry);

        const aimRay = registry.input.events.fireTrigger ? getCameraAimRay(camera) : null;
        sendNetworkActions(registry, aimRay);
        renderDebugOverlay(debugCtx, debugCanvas, camera, registry);

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}













// import * as THREE from 'three';
// import { sendNetworkActions } from './networkClient.js';
// import { pollControllerSystem } from './controllerClient.js';
// import { initWorldScene, updateWorldChunks } from './worldClient.js';
// import { stepLocalCapsulePhysics } from './physicsClient.js';
// import { createCamera, updateCameraSystem } from './cameraClient.js';
// import { createRenderer, resizeViewport, entityMeshes, syncAndRenderEntities } from './renderClient.js';
// import { updateAimRaycast, getCameraAimRay } from './raycastClient.js';
// import { renderDebugOverlay } from './debugClient.js';

// export function startClientLoop(viewportWrap, gameCanvas, debugCanvas, registry) {
//     const scene = new THREE.Scene();
//     const camera = createCamera(gameCanvas);
//     const renderer = createRenderer(gameCanvas);
//     const debugCtx = debugCanvas.getContext('2d');

//     initWorldScene(scene);

//     let lastTime = performance.now();
//     function frame(now) {
//         const dt = Math.min(0.05, (now - lastTime) / 1000);
//         lastTime = now;
//         registry.fps = dt > 0 ? Math.round(1 / dt) : 0;

//         resizeViewport(viewportWrap, gameCanvas, debugCanvas, renderer, camera);
//         pollControllerSystem(registry, dt);
//         updateWorldChunks(scene, camera, registry);
//         stepLocalCapsulePhysics(registry, dt);
//         updateCameraSystem(camera, registry, dt);
//         syncAndRenderEntities(renderer, scene, camera, registry, now / 1000);
//         updateAimRaycast(camera, entityMeshes, registry);

//         const aimRay = registry.input.events.fireTrigger ? getCameraAimRay(camera) : null;
//         sendNetworkActions(registry, aimRay);
//         renderDebugOverlay(debugCtx, debugCanvas, camera, registry);

//         requestAnimationFrame(frame);
//     }

//     requestAnimationFrame(frame);
// }