// static/js/app/ecsRegistryClient.js
import { createInputState } from './controllerClient.js?v=30';

export function createRegistry() {
    return {
        seed: 1337,
        localId: null,
        auth: null,
        connected: false,
        pingMs: 0,
        fps: 0,
        activeLayer: 0,
        // Mirrored 3D component stores
        posX: {}, posY: {}, posZ: {},
        velX: {}, velZ: {},
        yaw: {}, layer: {}, online: {},
        race: {}, bodyType: {}, skinTone: {},
        // Unified device-agnostic input & camera state
        input: createInputState(),
        cameraYaw: 0,
        cameraPitch: 0.45,
        cameraDist: 9.0,
        lastSentPacket: "",
        debugQueue: []
    };
}

export function applyServerSnapshot(registry, serverEntities) {
    const activeIds = new Set(Object.keys(serverEntities));
    for (const id of Object.keys(registry.posX)) {
        if (!activeIds.has(id)) {
            for (const store of ['posX', 'posY', 'posZ', 'velX', 'velZ', 'yaw', 'layer', 'online', 'race', 'bodyType', 'skinTone']) {
                delete registry[store][id];
            }
        }
    }
    for (const [id, ent] of Object.entries(serverEntities)) {
        registry.posX[id] = ent.x;
        registry.posY[id] = ent.y;
        registry.posZ[id] = ent.z;
        registry.velX[id] = ent.vx;
        registry.velZ[id] = ent.vz;
        registry.yaw[id] = ent.yaw;
        registry.layer[id] = ent.l;
        registry.online[id] = ent.on;
        registry.race[id] = ent.race;
        registry.bodyType[id] = ent.body;
        registry.skinTone[id] = ent.skin;
    }
}
