// static/js/app/mainClient.js
import { createRegistry } from './ecsRegistryClient.js?v=30';
import { connectSocket } from './networkClient.js?v=30';
import { initControllerSystem } from './controllerClient.js?v=30';
import { startClientLoop } from './gameClient.js?v=30';
import { initDebugControls } from './debugClient.js?v=30';

export async function bootGameEngine(viewportWrap, gameCanvas, debugCanvas, auth = null) {
    if (!gameCanvas || !debugCanvas) return;

    const registry = createRegistry();
    registry.auth = auth;

    initDebugControls();
    initControllerSystem(viewportWrap, gameCanvas, registry);
    connectSocket(registry);
    startClientLoop(viewportWrap, gameCanvas, debugCanvas, registry);
}
