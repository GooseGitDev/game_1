export function createRegistry() {
    return {
        localId: null,
        connected: false,
        pingMs: 0,
        fps: 0,
        // Mirrored component stores indexed by entityId string
        posX: {},
        posY: {},
        velX: {},
        velY: {},
        color: {},
        // Input & pointer state
        keys: { up: false, down: false, left: false, right: false },
        lastSentKeys: "",
        mouse: { x: 0, y: 0, inside: false },
        // Immediate-mode debug draw commands cleared every frame
        debugQueue: []
    };
}

export function applyServerSnapshot(registry, serverEntities) {
    const activeIds = new Set(Object.keys(serverEntities));

    // Remove disconnected players
    for (const id of Object.keys(registry.posX)) {
        if (!activeIds.has(id)) {
            delete registry.posX[id];
            delete registry.posY[id];
            delete registry.velX[id];
            delete registry.velY[id];
            delete registry.color[id];
        }
    }

    // Update or insert active players
    for (const [id, ent] of Object.entries(serverEntities)) {
        registry.posX[id] = ent.x;
        registry.posY[id] = ent.y;
        registry.velX[id] = ent.vx;
        registry.velY[id] = ent.vy;
        registry.color[id] = ent.c;
    }
}
