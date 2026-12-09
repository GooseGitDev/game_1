import * as THREE from 'three';
import {
    createCharacterPrefab,
    createTorchPrefab,
    createPickaxePrefab,
    createCrossbowPrefab,
    createTreeGeometries,
    createRockAsset,
    createBushAsset,
    animateCharacterPrefab
} from './prefabFactoryClient.js';
import { CHUNK_SIZE, VIEW_RADIUS, getActiveChunkProps, getMaxActiveProps, TORCH_LIGHT_INTENSITY } from './worldClient.js';
import { DEBUG_CONFIG } from './debugClient.js';

// Manual Frustum Test Knob: 1.0 = normal screen edge, 0.5 = inset so you can watch wire spheres cull
export const FRUSTUM_CULL_FOV_SCALE = 1.0;

export const entityMeshes = new Map();
const propPools = {};

const frustum = new THREE.Frustum();
const projScreenMatrix = new THREE.Matrix4();
const cullCamera = new THREE.PerspectiveCamera();
const dummyObj = new THREE.Object3D();
const testSphere = new THREE.Sphere();

export function createRenderer(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    return renderer;
}

function createPropPool(scene, propKey, meshes, wireColor) {
    const maxCount = getMaxActiveProps(propKey);
    const maxGroups = (VIEW_RADIUS * 2 + 1) ** 2;

    const instancedMeshes = meshes.map(({ geometry, material }) => {
        const im = new THREE.InstancedMesh(geometry, material, maxCount);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        scene.add(im);
        return im;
    });

    // Wireframe sphere visualizing this prop type's frustum-cull group per chunk
    const sphereWire = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshBasicMaterial({ color: wireColor, wireframe: true, transparent: true, opacity: 0.32 }),
        maxGroups
    );
    sphereWire.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sphereWire.frustumCulled = false;
    scene.add(sphereWire);

    return { maxCount, maxGroups, instancedMeshes, sphereWire, count: 0, sphereCount: 0 };
}

function initPropPools(scene) {
    const tree = createTreeGeometries();
    const rock = createRockAsset();
    const bush = createBushAsset();

    propPools.trees = createPropPool(scene, 'trees', [
        { geometry: tree.trunkGeom, material: tree.trunkMat },
        { geometry: tree.canopyGeom, material: tree.canopyMat }
    ], 0x00ffcc); // Cyan wire spheres for Tree groups

    propPools.rocks = createPropPool(scene, 'rocks', [rock], 0xffd166);   // Gold wire spheres for Rock groups
    propPools.bushes = createPropPool(scene, 'bushes', [bush], 0x80ed99); // Green wire spheres for Bush groups
}

// function updatePropGroupPool(pool, chunkLists, propKey) {
//     pool.count = 0;
//     pool.sphereCount = 0;
//     let culled = 0;

//     for (const chunkData of chunkLists) {
//         const group = chunkData[propKey];
//         if (!group || !group.sphere || group.items.length === 0) continue;

//         if (!frustum.intersectsSphere(group.sphere)) {
//             culled += group.items.length;
//             continue;
//         }

//         for (const p of group.items) {
//             if (pool.count >= pool.maxCount) break;
//             dummyObj.position.set(p.x, p.y, p.z);
//             dummyObj.rotation.set(0, p.yaw, 0);
//             dummyObj.scale.setScalar(p.scale);
//             dummyObj.updateMatrix();

//             for (const im of pool.instancedMeshes) im.setMatrixAt(pool.count, dummyObj.matrix);
//             pool.count++;
//         }

//         if (DEBUG_CONFIG.enabled && pool.sphereCount < pool.maxGroups) {
//             dummyObj.position.copy(group.sphere.center);
//             dummyObj.rotation.set(0, 0, 0);
//             dummyObj.scale.setScalar(group.sphere.radius);
//             dummyObj.updateMatrix();
//             pool.sphereWire.setMatrixAt(pool.sphereCount++, dummyObj.matrix);
//         }
//     }

//     for (const im of pool.instancedMeshes) {
//         im.count = pool.count;
//         im.instanceMatrix.needsUpdate = true;
//     }

//     pool.sphereWire.visible = DEBUG_CONFIG.enabled;
//     pool.sphereWire.count = DEBUG_CONFIG.enabled ? pool.sphereCount : 0;
//     if (DEBUG_CONFIG.enabled) pool.sphereWire.instanceMatrix.needsUpdate = true;

//     return culled;
// }

function updatePropGroupPool(pool, chunkLists, propKey) {
    pool.count = 0;
    pool.sphereCount = 0;
    let culled = 0;
    const showSpheres = DEBUG_CONFIG.enabled && DEBUG_CONFIG.showPropSpheres;

    for (const chunkData of chunkLists) {
        const group = chunkData[propKey];
        if (!group || !group.sphere || group.items.length === 0) continue;

        if (!frustum.intersectsSphere(group.sphere)) {
            culled += group.items.length;
            continue;
        }

        for (const p of group.items) {
            if (pool.count >= pool.maxCount) break;
            dummyObj.position.set(p.x, p.y, p.z);
            dummyObj.rotation.set(0, p.yaw, 0);
            dummyObj.scale.setScalar(p.scale);
            dummyObj.updateMatrix();

            for (const im of pool.instancedMeshes) im.setMatrixAt(pool.count, dummyObj.matrix);
            pool.count++;
        }

        if (showSpheres && pool.sphereCount < pool.maxGroups) {
            dummyObj.position.copy(group.sphere.center);
            dummyObj.rotation.set(0, 0, 0);
            dummyObj.scale.setScalar(group.sphere.radius);
            dummyObj.updateMatrix();
            pool.sphereWire.setMatrixAt(pool.sphereCount++, dummyObj.matrix);
        }
    }

    for (const im of pool.instancedMeshes) {
        im.count = pool.count;
        im.instanceMatrix.needsUpdate = true;
    }

    pool.sphereWire.visible = showSpheres;
    pool.sphereWire.count = showSpheres ? pool.sphereCount : 0;
    if (showSpheres) pool.sphereWire.instanceMatrix.needsUpdate = true;

    return culled;
}


export function resizeViewport(viewportWrap, gameCanvas, debugCanvas, renderer, camera) {
    const w = viewportWrap.clientWidth || 800;
    const h = viewportWrap.clientHeight || 500;
    if (gameCanvas.width !== w || gameCanvas.height !== h) {
        gameCanvas.width = w;
        gameCanvas.height = h;
        debugCanvas.width = w;
        debugCanvas.height = h;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
}

// export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
//     if (!propPools.trees) initPropPools(scene);

//     cullCamera.copy(camera);
//     cullCamera.fov = camera.fov * FRUSTUM_CULL_FOV_SCALE;
//     cullCamera.updateProjectionMatrix();
//     cullCamera.updateMatrixWorld();

//     projScreenMatrix.multiplyMatrices(cullCamera.projectionMatrix, cullCamera.matrixWorldInverse);
//     frustum.setFromProjectionMatrix(projScreenMatrix);

//     const chunkLists = Array.from(getActiveChunkProps().values());
//     let culledCount = 0;
//     culledCount += updatePropGroupPool(propPools.trees, chunkLists, 'trees');
//     culledCount += updatePropGroupPool(propPools.rocks, chunkLists, 'rocks');
//     culledCount += updatePropGroupPool(propPools.bushes, chunkLists, 'bushes');

//     // Animated Characters & Dynamic World Items
//     const activeIds = new Set(Object.keys(registry.posX));
//     const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
//     const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

//     for (const [id, mesh] of entityMeshes.entries()) {
//         if (!activeIds.has(id)) {
//             if (mesh.parent) mesh.parent.remove(mesh);
//             entityMeshes.delete(id);
//         }
//     }

//     for (const id of activeIds) {
//         const kind = registry.kind[id];
//         let mesh = entityMeshes.get(id);
//         if (!mesh) {
//             mesh = kind === 'item'
//                 ? createCrossbowPrefab()
//                 : createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
//             scene.add(mesh);
//             entityMeshes.set(id, mesh);
//         }

//         if (kind === 'item') {
//             const istate = registry.itemState[id];
//             const ownerId = String(registry.ownerId[id]);
//             if (istate === 'equipped' && entityMeshes.has(ownerId)) {
//                 const socket = entityMeshes.get(ownerId).userData.rig?.rightHandSocket;
//                 if (socket && mesh.parent !== socket) {
//                     socket.add(mesh);
//                     mesh.position.set(0, -0.05, 0);
//                     mesh.rotation.set(-Math.PI / 2, 0, 0);
//                 }
//                 mesh.visible = entityMeshes.get(ownerId).visible;
//                 continue;
//             } else if (istate === 'inventory') {
//                 mesh.visible = false;
//                 continue;
//             } else if (mesh.parent !== scene) {
//                 scene.add(mesh);
//                 mesh.rotation.set(0, 0, 0);
//             }
//         }

//         const ex = registry.posX[id];
//         const ey = registry.posY[id];
//         const ez = registry.posZ[id];
//         const inChunkRange = (registry.layer[id] === registry.activeLayer) &&
//             (Math.abs(Math.floor(ex / CHUNK_SIZE) - camCx) <= VIEW_RADIUS) &&
//             (Math.abs(Math.floor(ez / CHUNK_SIZE) - camCz) <= VIEW_RADIUS);

//         testSphere.center.set(ex, ey + 0.9, ez);
//         testSphere.radius = 1.3;
//         const inFrustum = inChunkRange && frustum.intersectsSphere(testSphere);

//         mesh.visible = inFrustum;
//         if (!inFrustum) {
//             culledCount++;
//             continue;
//         }

//         mesh.position.set(ex, ey, ez);
//         mesh.rotation.y = registry.yaw[id] || 0;

//         if (kind === 'character') {
//             const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
//             animateCharacterPrefab(mesh, speed, timeSec, registry.heldItem[id] !== null);
//         }
//     }

//     renderer.render(scene, camera);

//     registry.renderStats = {
//         drawCalls: renderer.info.render.calls,
//         triangles: renderer.info.render.triangles,
//         instancedProps: propPools.trees.count + propPools.rocks.count + propPools.bushes.count,
//         culledObjects: culledCount
//     };
// }



// export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
//     if (!propPools.trees) initPropPools(scene);

//     cullCamera.copy(camera);
//     cullCamera.fov = camera.fov * FRUSTUM_CULL_FOV_SCALE;
//     cullCamera.updateProjectionMatrix();
//     cullCamera.updateMatrixWorld();

//     projScreenMatrix.multiplyMatrices(cullCamera.projectionMatrix, cullCamera.matrixWorldInverse);
//     frustum.setFromProjectionMatrix(projScreenMatrix);

//     const chunkLists = Array.from(getActiveChunkProps().values());
//     let culledCount = 0;
//     culledCount += updatePropGroupPool(propPools.trees, chunkLists, 'trees');
//     culledCount += updatePropGroupPool(propPools.rocks, chunkLists, 'rocks');
//     culledCount += updatePropGroupPool(propPools.bushes, chunkLists, 'bushes');

//     const activeIds = new Set(Object.keys(registry.posX));
//     const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
//     const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

//     for (const [id, mesh] of entityMeshes.entries()) {
//         if (!activeIds.has(id)) {
//             if (mesh.parent) mesh.parent.remove(mesh);
//             entityMeshes.delete(id);
//         }
//     }

//     const blend = 1.0 - Math.exp(-22.0 * (1 / 60));

//     for (const id of activeIds) {
//         const kind = registry.kind[id];
//         let mesh = entityMeshes.get(id);
//         // if (!mesh) {
//         //     mesh = kind === 'item'
//         //         ? createCrossbowPrefab()
//         //         : createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
//         //     scene.add(mesh);
//         //     entityMeshes.set(id, mesh);
//         // }
//         if (!mesh) {
//             if (kind === 'item') {
//                 mesh = registry.itemType[id] === 'pickaxe' ? createPickaxePrefab() : createCrossbowPrefab();
//             } else {
//                 mesh = createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
//             }
//             scene.add(mesh);
//             entityMeshes.set(id, mesh);
//         }


//         if (kind === 'item') {
//             const istate = registry.itemState[id];
//             const ownerId = String(registry.ownerId[id]);
//             if (istate === 'equipped' && entityMeshes.has(ownerId)) {
//                 const socket = entityMeshes.get(ownerId).userData.rig?.rightHandSocket;
//                 // if (socket && mesh.parent !== socket) {
//                 //     socket.add(mesh);
//                 //     mesh.position.set(0, -0.05, 0);
//                 //     mesh.rotation.set(-Math.PI / 2, 0, 0);
//                 // }
//                 if (socket && mesh.parent !== socket) {
//                     socket.add(mesh);
//                     if (registry.itemType[id] === 'pickaxe') {
//                         mesh.position.set(0, -0.02, -0.18);
//                         mesh.rotation.set(-Math.PI / 2, 0, 0);
//                     } else {
//                         mesh.position.set(0, -0.05, 0);
//                         mesh.rotation.set(-Math.PI / 2, 0, 0);
//                     }
//                 }
//                 mesh.visible = entityMeshes.get(ownerId).visible;
//                 continue;
//             } else if (istate === 'inventory') {
//                 mesh.visible = false;
//                 continue;
//             } else if (mesh.parent !== scene) {
//                 scene.add(mesh);
//                 mesh.rotation.set(0, 0, 0);
//                 mesh.userData.spawned = false;
//             }
//         }

//         const ex = registry.posX[id];
//         const ey = registry.posY[id];
//         const ez = registry.posZ[id];
//         const inChunkRange = (registry.layer[id] === registry.activeLayer) &&
//             (Math.abs(Math.floor(ex / CHUNK_SIZE) - camCx) <= VIEW_RADIUS) &&
//             (Math.abs(Math.floor(ez / CHUNK_SIZE) - camCz) <= VIEW_RADIUS);

//         testSphere.center.set(ex, ey + 0.9, ez);
//         testSphere.radius = 1.3;
//         const inFrustum = inChunkRange && frustum.intersectsSphere(testSphere);

//         mesh.visible = inFrustum;
//         if (!inFrustum) {
//             culledCount++;
//             continue;
//         }

//         // Snap immediately on first spawn or teleport; smoothly interpolate otherwise
//         if (!mesh.userData.spawned || Math.hypot(ex - mesh.position.x, ez - mesh.position.z) > 6.0) {
//             mesh.position.set(ex, ey, ez);
//             mesh.userData.spawned = true;
//         } else {
//             mesh.position.x += (ex - mesh.position.x) * blend;
//             mesh.position.y += (ey - mesh.position.y) * blend;
//             mesh.position.z += (ez - mesh.position.z) * blend;
//         }
//         mesh.rotation.y = registry.yaw[id] || 0;

//         // if (kind === 'character') {
//         //     const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
//         //     animateCharacterPrefab(mesh, speed, timeSec, registry.heldItem[id] !== null);
//         // }
//         if (kind === 'character') {
//             mesh.visible = inFrustum && !(registry.firstPerson && id === registry.localId);
//             const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
//             const heldId = registry.heldItem[id];
//             const heldType = heldId !== null ? registry.itemType[String(heldId)] : null;
//             const swingStart = registry.activeSwings?.[id] || 0;
//             const swingElapsed = (performance.now() - swingStart) / 1000;
//             const swingProgress = swingStart > 0 && swingElapsed < 0.42 ? swingElapsed / 0.42 : 0;
//             animateCharacterPrefab(mesh, speed, timeSec, heldType, swingProgress);
//         }
//     }

//     renderer.render(scene, camera);

//     registry.renderStats = {
//         drawCalls: renderer.info.render.calls,
//         triangles: renderer.info.render.triangles,
//         instancedProps: propPools.trees.count + propPools.rocks.count + propPools.bushes.count,
//         culledObjects: culledCount
//     };
// }





// export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
//     if (!propPools.trees) initPropPools(scene);

//     cullCamera.copy(camera);
//     cullCamera.fov = camera.fov * FRUSTUM_CULL_FOV_SCALE;
//     cullCamera.updateProjectionMatrix();
//     cullCamera.updateMatrixWorld();

//     projScreenMatrix.multiplyMatrices(cullCamera.projectionMatrix, cullCamera.matrixWorldInverse);
//     frustum.setFromProjectionMatrix(projScreenMatrix);

//     const chunkLists = Array.from(getActiveChunkProps().values());
//     let culledCount = 0;
//     culledCount += updatePropGroupPool(propPools.trees, chunkLists, 'trees');
//     culledCount += updatePropGroupPool(propPools.rocks, chunkLists, 'rocks');
//     culledCount += updatePropGroupPool(propPools.bushes, chunkLists, 'bushes');

//     const activeIds = new Set(Object.keys(registry.posX));
//     const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
//     const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

//     for (const [id, mesh] of entityMeshes.entries()) {
//         if (!activeIds.has(id)) {
//             if (mesh.parent) mesh.parent.remove(mesh);
//             entityMeshes.delete(id);
//         }
//     }

//     const blend = 1.0 - Math.exp(-22.0 * (1 / 60));

//     for (const id of activeIds) {
//         const kind = registry.kind[id];
//         let mesh = entityMeshes.get(id);
//         if (!mesh) {
//             if (kind === 'item') {
//                 const itype = registry.itemType[id];
//                 if (itype === 'pickaxe') mesh = createPickaxePrefab();
//                 else if (itype === 'torch') mesh = createTorchPrefab();
//                 else mesh = createCrossbowPrefab();
//             } else {
//                 mesh = createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
//             }
//             scene.add(mesh);
//             entityMeshes.set(id, mesh);
//         }

//         if (kind === 'item') {
//             if (mesh.userData.torchLight) {
//                 mesh.userData.torchLight.intensity = 2.4 + Math.sin(timeSec * 14.0 + Number(id)) * 0.35;
//             }

//             const istate = registry.itemState[id];
//             const ownerId = String(registry.ownerId[id]);
//             if (istate === 'equipped' && entityMeshes.has(ownerId)) {
//                 const socket = entityMeshes.get(ownerId).userData.rig?.rightHandSocket;
//                 if (socket && mesh.parent !== socket) {
//                     socket.add(mesh);
//                     if (registry.itemType[id] === 'pickaxe') {
//                         mesh.position.set(0, -0.02, -0.18);
//                         mesh.rotation.set(-Math.PI / 2, 0, 0);
//                     } else {
//                         mesh.position.set(0, -0.05, 0);
//                         mesh.rotation.set(-Math.PI / 2, 0, 0);
//                     }
//                 }
//                 mesh.visible = entityMeshes.get(ownerId).visible;
//                 continue;
//             } else if (istate === 'equipped_left' && entityMeshes.has(ownerId)) {
//                 const socket = entityMeshes.get(ownerId).userData.rig?.leftHandSocket;
//                 if (socket && mesh.parent !== socket) {
//                     socket.add(mesh);
//                     mesh.position.set(0, -0.04, -0.04);
//                     mesh.rotation.set(-0.45, 0, 0);
//                 }
//                 // Keep torch visible even in first-person so its flame lights the tunnel
//                 mesh.visible = true;
//                 continue;
//             } else if (istate === 'inventory') {
//                 mesh.visible = false;
//                 continue;
//             } else if (mesh.parent !== scene) {
//                 scene.add(mesh);
//                 mesh.rotation.set(0, 0, 0);
//                 mesh.userData.spawned = false;
//             }
//         }

//         const ex = registry.posX[id];
//         const ey = registry.posY[id];
//         const ez = registry.posZ[id];
//         const inChunkRange = (registry.layer[id] === registry.activeLayer) &&
//             (Math.abs(Math.floor(ex / CHUNK_SIZE) - camCx) <= VIEW_RADIUS) &&
//             (Math.abs(Math.floor(ez / CHUNK_SIZE) - camCz) <= VIEW_RADIUS);

//         testSphere.center.set(ex, ey + 0.9, ez);
//         testSphere.radius = 1.3;
//         const inFrustum = inChunkRange && frustum.intersectsSphere(testSphere);

//         mesh.visible = inFrustum;
//         if (!inFrustum) {
//             culledCount++;
//             continue;
//         }

//         if (!mesh.userData.spawned || Math.hypot(ex - mesh.position.x, ez - mesh.position.z) > 6.0) {
//             mesh.position.set(ex, ey, ez);
//             mesh.userData.spawned = true;
//         } else {
//             mesh.position.x += (ex - mesh.position.x) * blend;
//             mesh.position.y += (ey - mesh.position.y) * blend;
//             mesh.position.z += (ez - mesh.position.z) * blend;
//         }
//         mesh.rotation.y = registry.yaw[id] || 0;

//         if (kind === 'character') {
//             mesh.visible = inFrustum && !(registry.firstPerson && id === registry.localId);
//             const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
//             const heldId = registry.heldItem[id];
//             const heldType = heldId !== null ? registry.itemType[String(heldId)] : null;
//             const swingStart = registry.activeSwings?.[id] || 0;
//             const swingElapsed = (performance.now() - swingStart) / 1000;
//             const swingProgress = swingStart > 0 && swingElapsed < 0.42 ? swingElapsed / 0.42 : 0;
//             const hasTorch = Boolean(registry.leftHand[id]);
//             animateCharacterPrefab(mesh, speed, timeSec, heldType, swingProgress, hasTorch);
//         }
//     }

//     renderer.render(scene, camera);

//     registry.renderStats = {
//         drawCalls: renderer.info.render.calls,
//         triangles: renderer.info.render.triangles,
//         instancedProps: propPools.trees.count + propPools.rocks.count + propPools.bushes.count,
//         culledObjects: culledCount
//     };
// }


// export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
//     if (!propPools.trees) initPropPools(scene);

//     cullCamera.copy(camera);
//     cullCamera.fov = camera.fov * FRUSTUM_CULL_FOV_SCALE;
//     cullCamera.updateProjectionMatrix();
//     cullCamera.updateMatrixWorld();

//     projScreenMatrix.multiplyMatrices(cullCamera.projectionMatrix, cullCamera.matrixWorldInverse);
//     frustum.setFromProjectionMatrix(projScreenMatrix);

//     const chunkLists = Array.from(getActiveChunkProps().values());
//     let culledCount = 0;
//     culledCount += updatePropGroupPool(propPools.trees, chunkLists, 'trees');
//     culledCount += updatePropGroupPool(propPools.rocks, chunkLists, 'rocks');
//     culledCount += updatePropGroupPool(propPools.bushes, chunkLists, 'bushes');

//     const activeIds = new Set(Object.keys(registry.posX));
//     const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
//     const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

//     for (const [id, mesh] of entityMeshes.entries()) {
//         if (!activeIds.has(id)) {
//             if (mesh.parent) mesh.parent.remove(mesh);
//             entityMeshes.delete(id);
//         }
//     }

//     const blend = 1.0 - Math.exp(-22.0 * (1 / 60));

//     for (const id of activeIds) {
//         const kind = registry.kind[id];
//         let mesh = entityMeshes.get(id);
//         if (!mesh) {
//             if (kind === 'item') {
//                 const itype = registry.itemType[id];
//                 if (itype === 'pickaxe') mesh = createPickaxePrefab();
//                 else if (itype === 'torch') mesh = createTorchPrefab();
//                 else mesh = createCrossbowPrefab();
//             } else {
//                 mesh = createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
//             }
//             scene.add(mesh);
//             entityMeshes.set(id, mesh);
//         }

//         if (kind === 'item') {
//             if (mesh.userData.torchLight) {
//                 mesh.userData.torchLight.intensity = 2.4 + Math.sin(timeSec * 14.0 + Number(id)) * 0.35;
//             }

//             const istate = registry.itemState[id];
//             const ownerId = String(registry.ownerId[id]);
//             if (istate === 'equipped' && entityMeshes.has(ownerId)) {
//                 const socket = entityMeshes.get(ownerId).userData.rig?.rightHandSocket;
//                 if (socket && mesh.parent !== socket) {
//                     socket.add(mesh);
//                     if (registry.itemType[id] === 'pickaxe') {
//                         mesh.position.set(0, -0.02, -0.18);
//                         mesh.rotation.set(-Math.PI / 2, 0, 0);
//                     } else {
//                         mesh.position.set(0, -0.05, 0);
//                         mesh.rotation.set(-Math.PI / 2, 0, 0);
//                     }
//                 }
//                 mesh.visible = entityMeshes.get(ownerId).visible;
//                 continue;
//             } else if (istate === 'equipped_left' && entityMeshes.has(ownerId)) {
//                 const socket = entityMeshes.get(ownerId).userData.rig?.leftHandSocket;
//                 if (socket && mesh.parent !== socket) {
//                     socket.add(mesh);
//                     mesh.position.set(0, -0.04, -0.04);
//                     mesh.rotation.set(-0.45, 0, 0);
//                 }
//                 mesh.visible = entityMeshes.get(ownerId).visible;
//                 continue;
//             } else if (istate === 'inventory') {
//                 mesh.visible = false;
//                 continue;
//             } else if (mesh.parent !== scene) {
//                 scene.add(mesh);
//                 mesh.rotation.set(0, 0, 0);
//                 mesh.userData.spawned = false;
//             }
//         }

//         const ex = registry.posX[id];
//         const ey = registry.posY[id];
//         const ez = registry.posZ[id];
//         const inChunkRange = (registry.layer[id] === registry.activeLayer) &&
//             (Math.abs(Math.floor(ex / CHUNK_SIZE) - camCx) <= VIEW_RADIUS) &&
//             (Math.abs(Math.floor(ez / CHUNK_SIZE) - camCz) <= VIEW_RADIUS);

//         testSphere.center.set(ex, ey + 0.9, ez);
//         testSphere.radius = 1.3;
//         const inFrustum = inChunkRange && frustum.intersectsSphere(testSphere);

//         mesh.visible = inFrustum;
//         if (!inFrustum) {
//             culledCount++;
//             continue;
//         }

//         if (!mesh.userData.spawned || Math.hypot(ex - mesh.position.x, ez - mesh.position.z) > 6.0) {
//             mesh.position.set(ex, ey, ez);
//             mesh.userData.spawned = true;
//         } else {
//             mesh.position.x += (ex - mesh.position.x) * blend;
//             mesh.position.y += (ey - mesh.position.y) * blend;
//             mesh.position.z += (ez - mesh.position.z) * blend;
//         }
//         mesh.rotation.y = registry.yaw[id] || 0;

//         if (kind === 'character') {
//             const isLocalFP = (registry.firstPerson && id === registry.localId);
//             if (mesh.userData.rig?.head) {
//                 mesh.userData.rig.head.visible = !isLocalFP;
//             }

//             const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
//             const heldId = registry.heldItem[id];
//             const heldType = heldId !== null ? registry.itemType[String(heldId)] : null;
//             const swingStart = registry.activeSwings?.[id] || 0;
//             const swingElapsed = (performance.now() - swingStart) / 1000;
//             const swingProgress = swingStart > 0 && swingElapsed < 0.42 ? swingElapsed / 0.42 : 0;
//             const hasTorch = Boolean(registry.leftHand[id]);
//             const neckYaw = id === registry.localId ? (registry.freeLookYaw || 0) : 0;
//             const neckPitch = id === registry.localId ? (registry.freeLookPitch || 0) : 0;
//             animateCharacterPrefab(mesh, speed, timeSec, heldType, swingProgress, hasTorch, neckYaw, neckPitch);
//         }
//     }

//     renderer.render(scene, camera);

//     registry.renderStats = {
//         drawCalls: renderer.info.render.calls,
//         triangles: renderer.info.render.triangles,
//         instancedProps: propPools.trees.count + propPools.rocks.count + propPools.bushes.count,
//         culledObjects: culledCount
//     };
// }



export function syncAndRenderEntities(renderer, scene, camera, registry, timeSec) {
    if (!propPools.trees) initPropPools(scene);

    cullCamera.copy(camera);
    cullCamera.fov = camera.fov * FRUSTUM_CULL_FOV_SCALE;
    cullCamera.updateProjectionMatrix();
    cullCamera.updateMatrixWorld();

    projScreenMatrix.multiplyMatrices(cullCamera.projectionMatrix, cullCamera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);

    const chunkLists = Array.from(getActiveChunkProps().values());
    let culledCount = 0;
    culledCount += updatePropGroupPool(propPools.trees, chunkLists, 'trees');
    culledCount += updatePropGroupPool(propPools.rocks, chunkLists, 'rocks');
    culledCount += updatePropGroupPool(propPools.bushes, chunkLists, 'bushes');

    const activeIds = new Set(Object.keys(registry.posX));
    const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
    const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

    for (const [id, mesh] of entityMeshes.entries()) {
        if (!activeIds.has(id)) {
            if (mesh.parent) mesh.parent.remove(mesh);
            entityMeshes.delete(id);
        }
    }

    const blend = 1.0 - Math.exp(-22.0 * (1 / 60));

    for (const id of activeIds) {
        const kind = registry.kind[id];
        let mesh = entityMeshes.get(id);
        if (!mesh) {
            if (kind === 'item') {
                const itype = registry.itemType[id];
                if (itype === 'pickaxe') mesh = createPickaxePrefab();
                else if (itype === 'torch') mesh = createTorchPrefab();
                else mesh = createCrossbowPrefab();
            } else {
                mesh = createCharacterPrefab(registry.race[id], registry.bodyType[id], registry.skinTone[id]);
            }
            scene.add(mesh);
            entityMeshes.set(id, mesh);
        }

        if (kind === 'item') {
            // if (mesh.userData.torchLight) {
            //     mesh.userData.torchLight.intensity = 2.4 + Math.sin(timeSec * 14.0 + Number(id)) * 0.35;
            // }
            if (mesh.userData.torchLight) {
                const flicker = 1.0 + Math.sin(timeSec * 14.0 + Number(id)) * 0.14;
                mesh.userData.torchLight.intensity = TORCH_LIGHT_INTENSITY * flicker;
            }

            const istate = registry.itemState[id];
            const ownerId = String(registry.ownerId[id]);
            if (istate === 'equipped' && entityMeshes.has(ownerId)) {
                const socket = entityMeshes.get(ownerId).userData.rig?.rightHandSocket;
                if (socket && mesh.parent !== socket) {
                    socket.add(mesh);
                    if (registry.itemType[id] === 'pickaxe') {
                        mesh.position.set(0, -0.02, -0.18);
                        mesh.rotation.set(-Math.PI / 2, 0, 0);
                    } else {
                        mesh.position.set(0, -0.05, 0);
                        mesh.rotation.set(-Math.PI / 2, 0, 0);
                    }
                }
                mesh.visible = entityMeshes.get(ownerId).visible;
                continue;
            } else if (istate === 'equipped_left' && entityMeshes.has(ownerId)) {
                const socket = entityMeshes.get(ownerId).userData.rig?.leftHandSocket;
                if (socket && mesh.parent !== socket) {
                    socket.add(mesh);
                    mesh.position.set(0, -0.04, -0.04);
                    mesh.rotation.set(-0.45, 0, 0);
                }
                mesh.visible = entityMeshes.get(ownerId).visible;
                continue;
            } else if (istate === 'inventory') {
                mesh.visible = false;
                continue;
            } else if (mesh.parent !== scene) {
                scene.add(mesh);
                mesh.rotation.set(0, 0, 0);
                mesh.userData.spawned = false;
            }
        }

        const ex = registry.posX[id];
        const ey = registry.posY[id];
        const ez = registry.posZ[id];
        const inChunkRange = (registry.layer[id] === registry.activeLayer) &&
            (Math.abs(Math.floor(ex / CHUNK_SIZE) - camCx) <= VIEW_RADIUS) &&
            (Math.abs(Math.floor(ez / CHUNK_SIZE) - camCz) <= VIEW_RADIUS);

        testSphere.center.set(ex, ey + 0.9, ez);
        testSphere.radius = 1.3;
        const inFrustum = inChunkRange && frustum.intersectsSphere(testSphere);

        mesh.visible = inFrustum;
        if (!inFrustum) {
            culledCount++;
            continue;
        }

        if (!mesh.userData.spawned || Math.hypot(ex - mesh.position.x, ez - mesh.position.z) > 6.0) {
            mesh.position.set(ex, ey, ez);
            mesh.userData.spawned = true;
        } else {
            mesh.position.x += (ex - mesh.position.x) * blend;
            mesh.position.y += (ey - mesh.position.y) * blend;
            mesh.position.z += (ez - mesh.position.z) * blend;
        }
        mesh.rotation.y = registry.yaw[id] || 0;

        if (kind === 'character') {
            const isLocalFP = (registry.firstPerson && id === registry.localId);
            if (mesh.userData.rig?.head) {
                mesh.userData.rig.head.visible = !isLocalFP;
            }

            const speed = Math.hypot(registry.velX[id] || 0, registry.velZ[id] || 0);
            const heldId = registry.heldItem[id];
            const heldType = heldId !== null ? registry.itemType[String(heldId)] : null;
            const swingStart = registry.activeSwings?.[id] || 0;
            const swingElapsed = (performance.now() - swingStart) / 1000;
            const swingProgress = swingStart > 0 && swingElapsed < 0.42 ? swingElapsed / 0.42 : 0;
            const hasTorch = Boolean(registry.leftHand[id]);
            const neckYaw = id === registry.localId ? (registry.freeLookYaw || 0) : (registry.neckYaw[id] || 0);
            const neckPitch = id === registry.localId ? (registry.freeLookPitch || 0) : (registry.neckPitch[id] || 0);
            animateCharacterPrefab(mesh, speed, timeSec, heldType, swingProgress, hasTorch, neckYaw, neckPitch);
        }
    }

    renderer.render(scene, camera);

    registry.renderStats = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        instancedProps: propPools.trees.count + propPools.rocks.count + propPools.bushes.count,
        culledObjects: culledCount
    };
}

















