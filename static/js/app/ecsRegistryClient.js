// static/js/app/ecsRegistryClient.js
import { createInputState } from './controllerClient.js';

export function createRegistry() {
    return {
        seed: 1337,
        worldTime: 0.28,
        walkSpeed: 4.5,
        localId: null,
        auth: null,
        connected: false,
        pingMs: 0,
        fps: 0,
        activeLayer: 0,
        // Unified Entity Component Stores
        kind: {},
        posX: {}, posY: {}, posZ: {},
        velX: {}, velZ: {},
        yaw: {}, neckYaw: {}, neckPitch: {},
        layer: {}, online: {},
        race: {}, bodyType: {}, skinTone: {},
        heldItem: {}, leftHand: {}, inventory: {},
        itemType: {}, itemState: {}, ownerId: {},
        activeSwings: {}, // entityId -> startTimeMs
        // Aim & Shot telemetry
        aimTarget: null,
        lastShot: null,
        shotTracers: [],
        // Input, Camera & DayZ Free-Look
        input: createInputState(),
        cameraYaw: 0,
        cameraPitch: 0.35,
        cameraDist: 7.5,
        firstPerson: false,
        freeCamDetached: false,
        freeLookActive: false,
        freeLookYaw: 0,
        freeLookPitch: 0,
        lastSentPacket: ""
    };
}

export function applyServerSnapshot(registry, serverEntities) {
    const activeIds = new Set(Object.keys(serverEntities));
    const stores = ['kind', 'posX', 'posY', 'posZ', 'velX', 'velZ', 'yaw', 'neckYaw', 'neckPitch', 'layer', 'online', 'race', 'bodyType', 'skinTone', 'heldItem', 'leftHand', 'inventory', 'itemType', 'itemState', 'ownerId'];

    for (const id of Object.keys(registry.posX)) {
        if (!activeIds.has(id)) {
            for (const s of stores) delete registry[s][id];
        }
    }
    for (const [id, ent] of Object.entries(serverEntities)) {
        const isLocalSpawned = (id === registry.localId && registry.posX[id] !== undefined);

        registry.kind[id] = ent.k;
        if (!isLocalSpawned) {
            registry.posX[id] = ent.x;
            registry.posY[id] = ent.y;
            registry.posZ[id] = ent.z;
            registry.velX[id] = ent.vx;
            registry.velZ[id] = ent.vz;
            registry.yaw[id] = ent.yaw;
            registry.neckYaw[id] = ent.ny ?? 0;
            registry.neckPitch[id] = ent.np ?? 0;
        }
        registry.layer[id] = ent.l;
        registry.online[id] = ent.on;
        registry.race[id] = ent.race;
        registry.bodyType[id] = ent.body;
        registry.skinTone[id] = ent.skin;
        registry.heldItem[id] = ent.held ?? null;
        registry.leftHand[id] = ent.left ?? null;
        registry.inventory[id] = ent.inv ?? [];
        registry.itemType[id] = ent.itype;
        registry.itemState[id] = ent.istate;
        registry.ownerId[id] = ent.owner ?? null;
    }
}















// // static/js/app/ecsRegistryClient.js
// import { createInputState } from './controllerClient.js';

// export function createRegistry() {
//     return {
//         seed: 1337,
//         worldTime: 0.28,
//         localId: null,
//         auth: null,
//         connected: false,
//         pingMs: 0,
//         fps: 0,
//         activeLayer: 0,
//         // Unified Entity Component Stores
//         kind: {},
//         posX: {}, posY: {}, posZ: {},
//         velX: {}, velZ: {},
//         yaw: {}, layer: {}, online: {},
//         race: {}, bodyType: {}, skinTone: {},
//         heldItem: {}, leftHand: {}, inventory: {},
//         itemType: {}, itemState: {}, ownerId: {},
//         activeSwings: {}, // entityId -> startTimeMs
//         // Aim & Shot telemetry
//         aimTarget: null,
//         lastShot: null,
//         shotTracers: [],
//         // Input, Camera & DayZ Free-Look
//         input: createInputState(),
//         cameraYaw: 0,
//         cameraPitch: 0.35,
//         cameraDist: 7.5,
//         firstPerson: false,
//         freeLookActive: false,
//         freeLookYaw: 0,
//         freeLookPitch: 0,
//         lastSentPacket: ""
//     };
// }

// export function applyServerSnapshot(registry, serverEntities) {
//     const activeIds = new Set(Object.keys(serverEntities));
//     const stores = ['kind', 'posX', 'posY', 'posZ', 'velX', 'velZ', 'yaw', 'layer', 'online', 'race', 'bodyType', 'skinTone', 'heldItem', 'leftHand', 'inventory', 'itemType', 'itemState', 'ownerId'];

//     for (const id of Object.keys(registry.posX)) {
//         if (!activeIds.has(id)) {
//             for (const s of stores) delete registry[s][id];
//         }
//     }
//     for (const [id, ent] of Object.entries(serverEntities)) {
//         const isLocalSpawned = (id === registry.localId && registry.posX[id] !== undefined);

//         registry.kind[id] = ent.k;
//         if (!isLocalSpawned) {
//             registry.posX[id] = ent.x;
//             registry.posY[id] = ent.y;
//             registry.posZ[id] = ent.z;
//             registry.velX[id] = ent.vx;
//             registry.velZ[id] = ent.vz;
//             registry.yaw[id] = ent.yaw;
//         }
//         registry.layer[id] = ent.l;
//         registry.online[id] = ent.on;
//         registry.race[id] = ent.race;
//         registry.bodyType[id] = ent.body;
//         registry.skinTone[id] = ent.skin;
//         registry.heldItem[id] = ent.held ?? null;
//         registry.leftHand[id] = ent.left ?? null;
//         registry.inventory[id] = ent.inv ?? [];
//         registry.itemType[id] = ent.itype;
//         registry.itemState[id] = ent.istate;
//         registry.ownerId[id] = ent.owner ?? null;
//     }
// }












// // static/js/app/ecsRegistryClient.js
// import { createInputState } from './controllerClient.js';

// export function createRegistry() {
//     return {
//         seed: 1337,
//         worldTime: 0.28,
//         localId: null,
//         auth: null,
//         connected: false,
//         pingMs: 0,
//         fps: 0,
//         activeLayer: 0,
//         // Unified Entity Component Stores
//         kind: {},
//         posX: {}, posY: {}, posZ: {},
//         velX: {}, velZ: {},
//         yaw: {}, layer: {}, online: {},
//         race: {}, bodyType: {}, skinTone: {},
//         heldItem: {}, leftHand: {}, inventory: {},
//         itemType: {}, itemState: {}, ownerId: {},
//         activeSwings: {}, // entityId -> startTimeMs
//         // Aim & Shot telemetry
//         aimTarget: null,
//         lastShot: null,
//         shotTracers: [],
//         // Input & Camera
//         input: createInputState(),
//         cameraYaw: 0,
//         cameraPitch: 0.35,
//         cameraDist: 7.5,
//         firstPerson: false,
//         lastSentPacket: ""
//     };
// }

// export function applyServerSnapshot(registry, serverEntities) {
//     const activeIds = new Set(Object.keys(serverEntities));
//     const stores = ['kind', 'posX', 'posY', 'posZ', 'velX', 'velZ', 'yaw', 'layer', 'online', 'race', 'bodyType', 'skinTone', 'heldItem', 'leftHand', 'inventory', 'itemType', 'itemState', 'ownerId'];

//     for (const id of Object.keys(registry.posX)) {
//         if (!activeIds.has(id)) {
//             for (const s of stores) delete registry[s][id];
//         }
//     }
//     for (const [id, ent] of Object.entries(serverEntities)) {
//         const isLocalSpawned = (id === registry.localId && registry.posX[id] !== undefined);

//         registry.kind[id] = ent.k;
//         if (!isLocalSpawned) {
//             registry.posX[id] = ent.x;
//             registry.posY[id] = ent.y;
//             registry.posZ[id] = ent.z;
//             registry.velX[id] = ent.vx;
//             registry.velZ[id] = ent.vz;
//             registry.yaw[id] = ent.yaw;
//         }
//         registry.layer[id] = ent.l;
//         registry.online[id] = ent.on;
//         registry.race[id] = ent.race;
//         registry.bodyType[id] = ent.body;
//         registry.skinTone[id] = ent.skin;
//         registry.heldItem[id] = ent.held ?? null;
//         registry.leftHand[id] = ent.left ?? null;
//         registry.inventory[id] = ent.inv ?? [];
//         registry.itemType[id] = ent.itype;
//         registry.itemState[id] = ent.istate;
//         registry.ownerId[id] = ent.owner ?? null;
//     }
// }





















// // static/js/app/ecsRegistryClient.js
// import { createInputState } from './controllerClient.js';

// export function createRegistry() {
//     return {
//         seed: 1337,
//         localId: null,
//         auth: null,
//         connected: false,
//         pingMs: 0,
//         fps: 0,
//         activeLayer: 0,
//         // Unified Entity Component Stores
//         kind: {},
//         posX: {}, posY: {}, posZ: {},
//         velX: {}, velZ: {},
//         yaw: {}, layer: {}, online: {},
//         race: {}, bodyType: {}, skinTone: {},
//         heldItem: {}, inventory: {},
//         itemType: {}, itemState: {}, ownerId: {},
//         activeSwings: {}, // entityId -> startTimeMs
//         // Aim & Shot telemetry
//         aimTarget: null,
//         lastShot: null,
//         shotTracers: [],
//         // Input & Camera
//         input: createInputState(),
//         cameraYaw: 0,
//         cameraPitch: 0.35,
//         cameraDist: 7.5,
//         firstPerson: false,
//         lastSentPacket: ""
//     };
// }

// export function applyServerSnapshot(registry, serverEntities) {
//     const activeIds = new Set(Object.keys(serverEntities));
//     const stores = ['kind', 'posX', 'posY', 'posZ', 'velX', 'velZ', 'yaw', 'layer', 'online', 'race', 'bodyType', 'skinTone', 'heldItem', 'inventory', 'itemType', 'itemState', 'ownerId'];

//     for (const id of Object.keys(registry.posX)) {
//         if (!activeIds.has(id)) {
//             for (const s of stores) delete registry[s][id];
//         }
//     }
//     for (const [id, ent] of Object.entries(serverEntities)) {
//         const isLocalSpawned = (id === registry.localId && registry.posX[id] !== undefined);

//         registry.kind[id] = ent.k;
//         if (!isLocalSpawned) {
//             registry.posX[id] = ent.x;
//             registry.posY[id] = ent.y;
//             registry.posZ[id] = ent.z;
//             registry.velX[id] = ent.vx;
//             registry.velZ[id] = ent.vz;
//             registry.yaw[id] = ent.yaw;
//         }
//         registry.layer[id] = ent.l;
//         registry.online[id] = ent.on;
//         registry.race[id] = ent.race;
//         registry.bodyType[id] = ent.body;
//         registry.skinTone[id] = ent.skin;
//         registry.heldItem[id] = ent.held ?? null;
//         registry.inventory[id] = ent.inv ?? [];
//         registry.itemType[id] = ent.itype;
//         registry.itemState[id] = ent.istate;
//         registry.ownerId[id] = ent.owner ?? null;
//     }
// }



















// // static/js/app/ecsRegistryClient.js
// import { createInputState } from './controllerClient.js';

// export function createRegistry() {
//     return {
//         seed: 1337,
//         localId: null,
//         auth: null,
//         connected: false,
//         pingMs: 0,
//         fps: 0,
//         activeLayer: 0,
//         // Unified Entity Component Stores
//         kind: {},
//         posX: {}, posY: {}, posZ: {},
//         velX: {}, velZ: {},
//         yaw: {}, layer: {}, online: {},
//         race: {}, bodyType: {}, skinTone: {},
//         heldItem: {}, inventory: {},
//         itemType: {}, itemState: {}, ownerId: {},
//         activeSwings: {}, // entityId -> startTimeMs
//         // Aim & Shot telemetry
//         aimTarget: null,
//         lastShot: null,
//         shotTracers: [],
//         // Input & Camera
//         input: createInputState(),
//         cameraYaw: 0,
//         cameraPitch: 0.35,
//         cameraDist: 7.5,
//         firstPerson: false,
//         lastSentPacket: ""
//     };
// }

// export function applyServerSnapshot(registry, serverEntities) {
//     const activeIds = new Set(Object.keys(serverEntities));
//     const stores = ['kind', 'posX', 'posY', 'posZ', 'velX', 'velZ', 'yaw', 'layer', 'online', 'race', 'bodyType', 'skinTone', 'heldItem', 'inventory', 'itemType', 'itemState', 'ownerId'];

//     for (const id of Object.keys(registry.posX)) {
//         if (!activeIds.has(id)) {
//             for (const s of stores) delete registry[s][id];
//         }
//     }
//     for (const [id, ent] of Object.entries(serverEntities)) {
//         registry.kind[id] = ent.k;
//         registry.posX[id] = ent.x;
//         registry.posY[id] = ent.y;
//         registry.posZ[id] = ent.z;
//         registry.velX[id] = ent.vx;
//         registry.velZ[id] = ent.vz;
//         registry.yaw[id] = ent.yaw;
//         registry.layer[id] = ent.l;
//         registry.online[id] = ent.on;
//         registry.race[id] = ent.race;
//         registry.bodyType[id] = ent.body;
//         registry.skinTone[id] = ent.skin;
//         registry.heldItem[id] = ent.held ?? null;
//         registry.inventory[id] = ent.inv ?? [];
//         registry.itemType[id] = ent.itype;
//         registry.itemState[id] = ent.istate;
//         registry.ownerId[id] = ent.owner ?? null;
//     }
// }
