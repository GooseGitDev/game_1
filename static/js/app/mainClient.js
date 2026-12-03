// static/js/app/mainClient.js
import { createRegistry } from './ecsRegistryClient.js';
import { connectSocket } from './networkClient.js';
import { initControllerSystem } from './controllerClient.js';
import { startClientLoop } from './gameClient.js';
import { initDebugControls } from './debugClient.js';

export async function bootGameEngine(viewportWrap, gameCanvas, debugCanvas, auth = null) {
    if (!gameCanvas || !debugCanvas) return;

    const registry = createRegistry();
    registry.auth = auth;

    initDebugControls();
    initControllerSystem(viewportWrap, gameCanvas, registry);
    connectSocket(registry);
    startClientLoop(viewportWrap, gameCanvas, debugCanvas, registry);
}
