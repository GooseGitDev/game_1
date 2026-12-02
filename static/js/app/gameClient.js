// static/js/app/gameClient.js
import * as THREE from 'three';
import { sendInputIfChanged } from './networkClient.js?v=30';
import { pollControllerSystem } from './controllerClient.js?v=30';
import { initWorldScene, updateWorldChunks } from './worldClient.js?v=30';
import { createCamera, updateCameraSystem } from './cameraClient.js?v=30';
import { createRenderer, syncAndRenderEntities } from './renderClient.js?v=30';
import { renderDebugOverlay } from './debugClient.js?v=30';

export function startClientLoop(gameCanvas, debugCanvas, registry) {
    const scene = new THREE.Scene();
    const camera = createCamera(gameCanvas);
    const renderer = createRenderer(gameCanvas);
    const debugCtx = debugCanvas.getContext('2d');

    initWorldScene(scene);

    let lastTime = performance.now();
    function frame(now) {
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;
        registry.fps = dt > 0 ? Math.round(1 / dt) : 0;

        pollControllerSystem(registry, dt);
        sendInputIfChanged(registry);
        updateWorldChunks(scene, registry);
        updateCameraSystem(camera, registry);
        syncAndRenderEntities(renderer, scene, camera, registry, now / 1000);
        renderDebugOverlay(debugCtx, debugCanvas, camera, registry);

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}
