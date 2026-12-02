import { createRegistry } from './ecsRegistryClient.js';
import { connectSocket } from './networkClient.js';
import { initInputListeners, startClientLoop } from './gameClient.js';
import { initDebugControls } from './debugClient.js';

export async function bootGameEngine(canvas, auth = null) {
    if (!canvas) return;

    canvas.width = 600;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Initialize pure game state
    const registry = createRegistry();
    registry.auth = auth;

    // 2. Future async asset preloader hook:
    // await preloadAssets(registry);

    // 3. Boot engine systems & game loop
    initDebugControls();
    initInputListeners(canvas, registry);
    connectSocket(registry);
    startClientLoop(canvas, ctx, registry);
}
