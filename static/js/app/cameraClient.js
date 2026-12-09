import * as THREE from 'three';
import { getActiveTerrainMeshes } from './worldClient.js';

const camTarget = new THREE.Vector3();
const freeCamPos = new THREE.Vector3();
let camInitialized = false;
let freeCamInitialized = false;
let currentBoomDist = 7.5;

const raycaster = new THREE.Raycaster();
const rayOrigin = new THREE.Vector3();
const rayDir = new THREE.Vector3();

export function createCamera(canvas) {
    const camera = new THREE.PerspectiveCamera(72, canvas.width / canvas.height, 0.04, 500);
    camera.position.set(0, 6, 10);
    return camera;
}

function raycastCenterBoom(origin, dir, maxDist, terrainMeshes) {
    if (terrainMeshes.length === 0) return maxDist;
    raycaster.set(origin, dir);
    raycaster.near = 0.02;
    raycaster.far = maxDist + 0.35;
    const hits = raycaster.intersectObjects(terrainMeshes, false);
    if (hits.length > 0) {
        return Math.max(0.25, hits[0].distance - 0.25);
    }
    return maxDist;
}

export function updateCameraSystem(camera, registry, dt = 1 / 60) {
    const yaw = registry.cameraYaw;
    const pitch = registry.cameraPitch;

    // --- 0. DETACHED DEBUG FREE-CAM (Noclip 3D Flight) ---
    if (registry.freeCamDetached) {
        if (!freeCamInitialized) {
            freeCamPos.copy(camera.position);
            freeCamInitialized = true;
        }

        const flyYaw = yaw + (registry.freeLookYaw || 0);
        const flyPitch = Math.max(-1.45, Math.min(1.45, pitch + (registry.freeLookPitch || 0)));

        const cosP = Math.cos(flyPitch);
        const fwdX = -Math.sin(flyYaw) * cosP;
        const fwdY = -Math.sin(flyPitch);
        const fwdZ = -Math.cos(flyYaw) * cosP;

        const rightX = Math.cos(flyYaw);
        const rightZ = -Math.sin(flyYaw);

        const moveForward = registry.input.moveZ || 0;
        const moveStrafe = registry.input.moveX || 0;
        const moveVert = (registry.input.buttons.cross ? 1 : 0) - (registry.input.buttons.circle ? 1 : 0);

        const baseFlySpeed = (registry.walkSpeed || 4.5) * 2.5;
        const flySpeed = baseFlySpeed * (registry.input.sprint ? 3.0 : 1.0);

        freeCamPos.x += (fwdX * moveForward + rightX * moveStrafe) * flySpeed * dt;
        freeCamPos.y += (fwdY * moveForward + moveVert) * flySpeed * dt;
        freeCamPos.z += (fwdZ * moveForward + rightZ * moveStrafe) * flySpeed * dt;

        camera.position.copy(freeCamPos);
        camera.lookAt(
            freeCamPos.x + fwdX * 10.0,
            freeCamPos.y + fwdY * 10.0,
            freeCamPos.z + fwdZ * 10.0
        );
        return;
    }

    // Reset freeCam flag when re-attached so next detach starts from current camera position
    freeCamInitialized = false;

    const lid = registry.localId;
    const eyeHeight = registry.firstPerson ? 1.62 : 1.45;
    const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + eyeHeight : eyeHeight;
    const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

    if (!camInitialized || Math.hypot(px - camTarget.x, pz - camTarget.z) > 6.0) {
        camTarget.set(px, py, pz);
        camInitialized = true;
    } else {
        const blend = 1.0 - Math.exp(-30.0 * dt);
        camTarget.x += (px - camTarget.x) * blend;
        camTarget.y += (py - camTarget.y) * blend;
        camTarget.z += (pz - camTarget.z) * blend;
    }

    const viewYaw = yaw + (registry.freeLookYaw || 0);
    const viewPitch = Math.max(-1.42, Math.min(1.42, pitch + (registry.freeLookPitch || 0)));
    const terrainMeshes = getActiveTerrainMeshes();

    // --- 1. FIRST-PERSON MODE ---
    if (registry.firstPerson) {
        const forwardEyeOffset = 0.16;
        const ex = camTarget.x - Math.sin(viewYaw) * forwardEyeOffset;
        const ey = camTarget.y;
        const ez = camTarget.z - Math.cos(viewYaw) * forwardEyeOffset;

        camera.position.set(ex, ey, ez);
        const lookDist = 10.0;
        const horiz = Math.cos(viewPitch) * lookDist;
        const vert = -Math.sin(viewPitch) * lookDist;
        camera.lookAt(
            ex - Math.sin(viewYaw) * horiz,
            ey + vert,
            ez - Math.cos(viewYaw) * horiz
        );
        return;
    }

    // --- 2. THIRD-PERSON OVER-THE-SHOULDER MODE ---
    rayOrigin.set(camTarget.x, camTarget.y, camTarget.z);
    const shoulderOffset = 0.55;
    rayDir.set(Math.cos(viewYaw), 0, -Math.sin(viewYaw));

    const safeShoulder = raycastCenterBoom(rayOrigin, rayDir, shoulderOffset, terrainMeshes);
    const tx = camTarget.x + rayDir.x * safeShoulder;
    const ty = camTarget.y;
    const tz = camTarget.z + rayDir.z * safeShoulder;

    const cosP = Math.cos(viewPitch);
    rayOrigin.set(tx, ty, tz);
    rayDir.set(Math.sin(viewYaw) * cosP, Math.sin(viewPitch), Math.cos(viewYaw) * cosP).normalize();

    const targetDist = raycastCenterBoom(rayOrigin, rayDir, registry.cameraDist, terrainMeshes);
    if (targetDist < currentBoomDist) {
        currentBoomDist = targetDist;
    } else {
        currentBoomDist += (targetDist - currentBoomDist) * (1.0 - Math.exp(-16.0 * dt));
    }

    camera.position.set(
        tx + rayDir.x * currentBoomDist,
        ty + rayDir.y * currentBoomDist,
        tz + rayDir.z * currentBoomDist
    );
    camera.lookAt(tx, ty, tz);
}












// import * as THREE from 'three';
// import { getActiveTerrainMeshes } from './worldClient.js';

// const camTarget = new THREE.Vector3();
// let camInitialized = false;
// let currentBoomDist = 7.5;

// const raycaster = new THREE.Raycaster();
// const rayOrigin = new THREE.Vector3();
// const rayDir = new THREE.Vector3();

// export function createCamera(canvas) {
//     const camera = new THREE.PerspectiveCamera(72, canvas.width / canvas.height, 0.04, 500);
//     camera.position.set(0, 6, 10);
//     return camera;
// }

// function raycastCenterBoom(origin, dir, maxDist, terrainMeshes) {
//     if (terrainMeshes.length === 0) return maxDist;
//     raycaster.set(origin, dir);
//     raycaster.near = 0.02;
//     raycaster.far = maxDist + 0.35;
//     const hits = raycaster.intersectObjects(terrainMeshes, false);
//     if (hits.length > 0) {
//         return Math.max(0.25, hits[0].distance - 0.25);
//     }
//     return maxDist;
// }

// export function updateCameraSystem(camera, registry, dt = 1 / 60) {
//     const lid = registry.localId;
//     const eyeHeight = registry.firstPerson ? 1.62 : 1.45;
//     const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
//     const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + eyeHeight : eyeHeight;
//     const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

//     if (!camInitialized || Math.hypot(px - camTarget.x, pz - camTarget.z) > 6.0) {
//         camTarget.set(px, py, pz);
//         camInitialized = true;
//     } else {
//         const blend = 1.0 - Math.exp(-30.0 * dt);
//         camTarget.x += (px - camTarget.x) * blend;
//         camTarget.y += (py - camTarget.y) * blend;
//         camTarget.z += (pz - camTarget.z) * blend;
//     }

//     const bodyYaw = registry.cameraYaw;
//     const viewYaw = bodyYaw + (registry.freeLookYaw || 0);
//     const viewPitch = Math.max(-1.42, Math.min(1.42, registry.cameraPitch + (registry.freeLookPitch || 0)));
//     const terrainMeshes = getActiveTerrainMeshes();

//     // --- 1. FIRST-PERSON MODE (Neck-Pivoted Eye Camera + Full Body Visible Below) ---
//     if (registry.firstPerson) {
//         // Offset eye camera slightly forward along view direction so torso/shoulders sit naturally below
//         const forwardEyeOffset = 0.16;
//         const ex = camTarget.x - Math.sin(viewYaw) * forwardEyeOffset;
//         const ey = camTarget.y;
//         const ez = camTarget.z - Math.cos(viewYaw) * forwardEyeOffset;

//         camera.position.set(ex, ey, ez);
//         const lookDist = 10.0;
//         const horiz = Math.cos(viewPitch) * lookDist;
//         const vert = -Math.sin(viewPitch) * lookDist;
//         camera.lookAt(
//             ex - Math.sin(viewYaw) * horiz,
//             ey + vert,
//             ez - Math.cos(viewYaw) * horiz
//         );
//         return;
//     }

//     // --- 2. THIRD-PERSON OVER-THE-SHOULDER MODE (With Free-Look Orbit) ---
//     rayOrigin.set(camTarget.x, camTarget.y, camTarget.z);
//     const shoulderOffset = 0.55;
//     rayDir.set(Math.cos(viewYaw), 0, -Math.sin(viewYaw));

//     const safeShoulder = raycastCenterBoom(rayOrigin, rayDir, shoulderOffset, terrainMeshes);
//     const tx = camTarget.x + rayDir.x * safeShoulder;
//     const ty = camTarget.y;
//     const tz = camTarget.z + rayDir.z * safeShoulder;

//     const cosP = Math.cos(viewPitch);
//     rayOrigin.set(tx, ty, tz);
//     rayDir.set(Math.sin(viewYaw) * cosP, Math.sin(viewPitch), Math.cos(viewYaw) * cosP).normalize();

//     const targetDist = raycastCenterBoom(rayOrigin, rayDir, registry.cameraDist, terrainMeshes);
//     if (targetDist < currentBoomDist) {
//         currentBoomDist = targetDist;
//     } else {
//         currentBoomDist += (targetDist - currentBoomDist) * (1.0 - Math.exp(-16.0 * dt));
//     }

//     camera.position.set(
//         tx + rayDir.x * currentBoomDist,
//         ty + rayDir.y * currentBoomDist,
//         tz + rayDir.z * currentBoomDist
//     );
//     camera.lookAt(tx, ty, tz);
// }

















// import * as THREE from 'three';
// import { getActiveTerrainMeshes } from './worldClient.js';

// const camTarget = new THREE.Vector3();
// let camInitialized = false;
// let currentBoomDist = 7.5;

// const raycaster = new THREE.Raycaster();
// const rayOrigin = new THREE.Vector3();
// const rayDir = new THREE.Vector3();

// export function createCamera(canvas) {
//     const camera = new THREE.PerspectiveCamera(68, canvas.width / canvas.height, 0.04, 500);
//     camera.position.set(0, 6, 10);
//     return camera;
// }

// function raycastCenterBoom(origin, dir, maxDist, terrainMeshes) {
//     if (terrainMeshes.length === 0) return maxDist;
//     raycaster.set(origin, dir);
//     raycaster.near = 0.02;
//     raycaster.far = maxDist + 0.35;
//     const hits = raycaster.intersectObjects(terrainMeshes, false);
//     if (hits.length > 0) {
//         return Math.max(0.25, hits[0].distance - 0.25);
//     }
//     return maxDist;
// }

// export function updateCameraSystem(camera, registry, dt = 1 / 60) {
//     const lid = registry.localId;
//     const eyeHeight = registry.firstPerson ? 1.60 : 1.45;
//     const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
//     const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + eyeHeight : eyeHeight;
//     const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

//     if (!camInitialized || Math.hypot(px - camTarget.x, pz - camTarget.z) > 6.0) {
//         camTarget.set(px, py, pz);
//         camInitialized = true;
//     } else {
//         const blend = 1.0 - Math.exp(-30.0 * dt);
//         camTarget.x += (px - camTarget.x) * blend;
//         camTarget.y += (py - camTarget.y) * blend;
//         camTarget.z += (pz - camTarget.z) * blend;
//     }

//     const yaw = registry.cameraYaw;
//     const pitch = registry.cameraPitch;
//     const terrainMeshes = getActiveTerrainMeshes();

//     // --- 1. FIRST-PERSON MODE ---
//     if (registry.firstPerson) {
//         camera.position.copy(camTarget);
//         const lookDist = 10.0;
//         const horiz = Math.cos(pitch) * lookDist;
//         const vert = -Math.sin(pitch) * lookDist;
//         camera.lookAt(
//             camTarget.x - Math.sin(yaw) * horiz,
//             camTarget.y + vert,
//             camTarget.z - Math.cos(yaw) * horiz
//         );
//         return;
//     }

//     // --- 2. THIRD-PERSON OVER-THE-SHOULDER MODE (Single Center Ray Boom) ---
//     rayOrigin.set(camTarget.x, camTarget.y, camTarget.z);
//     const shoulderOffset = 0.55;
//     rayDir.set(Math.cos(yaw), 0, -Math.sin(yaw));

//     const safeShoulder = raycastCenterBoom(rayOrigin, rayDir, shoulderOffset, terrainMeshes);
//     const tx = camTarget.x + rayDir.x * safeShoulder;
//     const ty = camTarget.y;
//     const tz = camTarget.z + rayDir.z * safeShoulder;

//     const cosP = Math.cos(pitch);
//     rayOrigin.set(tx, ty, tz);
//     rayDir.set(Math.sin(yaw) * cosP, Math.sin(pitch), Math.cos(yaw) * cosP).normalize();

//     const targetDist = raycastCenterBoom(rayOrigin, rayDir, registry.cameraDist, terrainMeshes);
//     if (targetDist < currentBoomDist) {
//         currentBoomDist = targetDist;
//     } else {
//         currentBoomDist += (targetDist - currentBoomDist) * (1.0 - Math.exp(-16.0 * dt));
//     }

//     camera.position.set(
//         tx + rayDir.x * currentBoomDist,
//         ty + rayDir.y * currentBoomDist,
//         tz + rayDir.z * currentBoomDist
//     );
//     camera.lookAt(tx, ty, tz);
// }

















// import * as THREE from 'three';
// import { getActiveTerrainMeshes } from './worldClient.js';

// const camTarget = new THREE.Vector3();
// let camInitialized = false;
// let currentBoomDist = 7.5;

// const raycaster = new THREE.Raycaster();
// const rayOrigin = new THREE.Vector3();
// const rayDir = new THREE.Vector3();
// const testOrigin = new THREE.Vector3();
// const UP_VEC = new THREE.Vector3(0, 1, 0);

// const FP_HORIZ_WHISKERS = [
//     new THREE.Vector3(1, 0, 0),   new THREE.Vector3(-1, 0, 0),
//     new THREE.Vector3(0, 0, 1),   new THREE.Vector3(0, 0, -1),
//     new THREE.Vector3(0.7, 0, 0.7).normalize(),   new THREE.Vector3(-0.7, 0, 0.7).normalize(),
//     new THREE.Vector3(0.7, 0, -0.7).normalize(),  new THREE.Vector3(-0.7, 0, -0.7).normalize()
// ];

// const BOOM_OFFSETS = new Float32Array([
//     0, 0, 0,
//     0.25, 0, 0,
//     -0.25, 0, 0,
//     0, 0.25, 0,
//     0, -0.25, 0
// ]);

// export function createCamera(canvas) {
//     const camera = new THREE.PerspectiveCamera(68, canvas.width / canvas.height, 0.04, 500);
//     camera.position.set(0, 6, 10);
//     return camera;
// }

// function raycastBoomSafeDist(origin, dir, maxDist, terrainMeshes) {
//     if (terrainMeshes.length === 0) return maxDist;
//     let safest = maxDist;

//     for (let i = 0; i < BOOM_OFFSETS.length; i += 3) {
//         testOrigin.set(origin.x + BOOM_OFFSETS[i], origin.y + BOOM_OFFSETS[i + 1], origin.z + BOOM_OFFSETS[i + 2]);
//         raycaster.set(testOrigin, dir);
//         raycaster.near = 0.01;
//         raycaster.far = maxDist + 0.6;
//         const hits = raycaster.intersectObjects(terrainMeshes, false);
//         if (hits.length > 0) {
//             const safe = Math.max(0.2, hits[0].distance - 0.55);
//             if (safe < safest) safest = safe;
//         }
//     }
//     return safest;
// }

// export function updateCameraSystem(camera, registry, dt = 1 / 60) {
//     const lid = registry.localId;
//     // Anchor at chest height (1.15m) so ray origin is always safely inside open air
//     const chestHeight = 1.15;
//     const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
//     const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + chestHeight : chestHeight;
//     const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

//     if (!camInitialized || Math.hypot(px - camTarget.x, pz - camTarget.z) > 6.0) {
//         camTarget.set(px, py, pz);
//         camInitialized = true;
//     } else {
//         const blend = 1.0 - Math.exp(-26.0 * dt);
//         camTarget.x += (px - camTarget.x) * blend;
//         camTarget.y += (py - camTarget.y) * blend;
//         camTarget.z += (pz - camTarget.z) * blend;
//     }

//     const yaw = registry.cameraYaw;
//     const pitch = registry.cameraPitch;
//     const terrainMeshes = getActiveTerrainMeshes();

//     // --- 1. FIRST-PERSON MODE (Chest-to-Eye Ceiling Duck + Horizontal Clearance) ---
//     if (registry.firstPerson) {
//         const eyePos = camTarget.clone();

//         // 1a. Push horizontally away from walls at chest height BEFORE raising to eyes
//         const wallClearance = 0.48;
//         for (const wDir of FP_HORIZ_WHISKERS) {
//             raycaster.set(eyePos, wDir);
//             raycaster.near = 0.005;
//             raycaster.far = wallClearance;
//             const hits = raycaster.intersectObjects(terrainMeshes, false);
//             if (hits.length > 0) {
//                 eyePos.addScaledVector(wDir, -(wallClearance - hits[0].distance));
//             }
//         }

//         // 1b. Raycast straight up from safe chest point (+0.47m to reach 1.62m eye height; ducks under ceilings)
//         let eyeOffset = 0.47;
//         raycaster.set(eyePos, UP_VEC);
//         raycaster.near = 0.005;
//         raycaster.far = eyeOffset + 0.25;
//         const ceilHits = raycaster.intersectObjects(terrainMeshes, false);
//         if (ceilHits.length > 0) {
//             eyeOffset = Math.max(0.05, ceilHits[0].distance - 0.25);
//         }
//         eyePos.y += eyeOffset;

//         // 1c. Final horizontal clearance pass at eye height
//         for (const wDir of FP_HORIZ_WHISKERS) {
//             raycaster.set(eyePos, wDir);
//             raycaster.near = 0.005;
//             raycaster.far = wallClearance;
//             const hits = raycaster.intersectObjects(terrainMeshes, false);
//             if (hits.length > 0) {
//                 eyePos.addScaledVector(wDir, -(wallClearance - hits[0].distance));
//             }
//         }

//         camera.position.copy(eyePos);
//         const lookDist = 10.0;
//         const horiz = Math.cos(pitch) * lookDist;
//         const vert = -Math.sin(pitch) * lookDist;
//         camera.lookAt(
//             eyePos.x - Math.sin(yaw) * horiz,
//             eyePos.y + vert,
//             eyePos.z - Math.cos(yaw) * horiz
//         );
//         return;
//     }

//     // --- 2. THIRD-PERSON OVER-THE-SHOULDER MODE ---
//     const pivotY = camTarget.y + 0.30; // 1.45m shoulder height
//     rayOrigin.set(camTarget.x, pivotY, camTarget.z);
//     const shoulderOffset = 0.55;
//     rayDir.set(Math.cos(yaw), 0, -Math.sin(yaw));

//     const safeShoulder = raycastBoomSafeDist(rayOrigin, rayDir, shoulderOffset, terrainMeshes);
//     const tx = camTarget.x + rayDir.x * safeShoulder;
//     const ty = pivotY;
//     const tz = camTarget.z + rayDir.z * safeShoulder;

//     const cosP = Math.cos(pitch);
//     rayOrigin.set(tx, ty, tz);
//     rayDir.set(Math.sin(yaw) * cosP, Math.sin(pitch), Math.cos(yaw) * cosP).normalize();

//     const targetDist = raycastBoomSafeDist(rayOrigin, rayDir, registry.cameraDist, terrainMeshes);
//     if (targetDist < currentBoomDist) {
//         currentBoomDist = targetDist;
//     } else {
//         currentBoomDist += (targetDist - currentBoomDist) * (1.0 - Math.exp(-14.0 * dt));
//     }

//     camera.position.set(
//         tx + rayDir.x * currentBoomDist,
//         ty + rayDir.y * currentBoomDist,
//         tz + rayDir.z * currentBoomDist
//     );
//     camera.lookAt(tx, ty, tz);
// }