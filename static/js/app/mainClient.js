import { createRegistry } from './ecsRegistryClient.js';
import { connectSocket, sendDebugUpdate } from './networkClient.js';
import { initControllerSystem } from './controllerClient.js';
import { startClientLoop } from './gameClient.js';
import { initDebugControls } from './debugClient.js';

export function bootGameEngine(authPayload) {
    const viewportWrap = document.getElementById('viewportWrap');
    const gameCanvas = document.getElementById('gameCanvas');
    const debugCanvas = document.getElementById('debugCanvas');

    const registry = createRegistry();
    registry.auth = authPayload;

    initDebugControls(viewportWrap, registry, (changes) => sendDebugUpdate(changes));
    initControllerSystem(viewportWrap, gameCanvas, registry);
    connectSocket(registry);
    startClientLoop(viewportWrap, gameCanvas, debugCanvas, registry);
}









// // static/js/app/mainClient.js
// import { createRegistry } from './ecsRegistryClient.js';
// import { connectSocket } from './networkClient.js';
// import { initControllerSystem } from './controllerClient.js';
// import { startClientLoop } from './gameClient.js';
// import { initDebugControls } from './debugClient.js';

// export async function bootGameEngine(viewportWrap, gameCanvas, debugCanvas, auth = null) {
//     if (!gameCanvas || !debugCanvas) return;

//     const registry = createRegistry();
//     registry.auth = auth;

//     initDebugControls();
//     initControllerSystem(viewportWrap, gameCanvas, registry);
//     connectSocket(registry);
//     startClientLoop(viewportWrap, gameCanvas, debugCanvas, registry);
// }
