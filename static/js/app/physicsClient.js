import * as THREE from 'three';
import { getActiveTerrainMeshes, isPointWater } from './worldClient.js';

const CAPSULE_RADIUS = 0.32;
const CAPSULE_HEIGHT = 1.72;
const WALK_SPEED = 4.5;
const GRAVITY = -18.0;
const MAX_WALK_SLOPE_Y = Math.cos(THREE.MathUtils.degToRad(38));

const tempBox = new THREE.Box3();
const segStart = new THREE.Vector3();
const segEnd = new THREE.Vector3();
const capSegment = new THREE.Line3();
const triPoint = new THREE.Vector3();
const capPoint = new THREE.Vector3();
const pushVec = new THREE.Vector3();
const triNormal = new THREE.Vector3();

let localInit = false;
let localPos = new THREE.Vector3();
let localVel = new THREE.Vector3();
let grounded = false;

export function stepLocalCapsulePhysics(registry, dt) {
    const lid = registry.localId;
    if (!lid || registry.posX[lid] === undefined) return;

    const terrainMeshes = getActiveTerrainMeshes();
    if (terrainMeshes.length === 0) return;
    if (registry.freeCamDetached) return;

    const sx = registry.posX[lid];
    const sy = registry.posY[lid];
    const sz = registry.posZ[lid];
    if (!localInit || Math.hypot(sx - localPos.x, sz - localPos.z) > 8.0) {
        localPos.set(sx, sy, sz);
        localVel.set(0, 0, 0);
        localInit = true;
    }

    const yaw = registry.cameraYaw;
    let strafe = registry.input.moveX;
    let forward = registry.input.moveZ;
    const mag = Math.hypot(strafe, forward);
    if (mag > 1.0) {
        strafe /= mag;
        forward /= mag;
    }

    const baseWalk = registry.walkSpeed ?? WALK_SPEED;
    const speed = baseWalk * (registry.input.sprint ? 1.65 : 1.0);
    const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);

    const wishVx = (fwdX * forward + rightX * strafe) * speed;
    const wishVz = (fwdZ * forward + rightZ * strafe) * speed;

    const inWater = isPointWater(registry.seed, localPos.x, localPos.y + 1.15, localPos.z);

    if (inWater) {
        // Buoyant 3D swimming: Space swims up, C dives down
        const swimSpeed = speed * 0.72;
        localVel.x += ((wishVx * 0.72) - localVel.x) * Math.min(1.0, 6.0 * dt);
        localVel.z += ((wishVz * 0.72) - localVel.z) * Math.min(1.0, 6.0 * dt);

        const swimVert = (registry.input.buttons.cross ? 1 : 0) - (registry.input.buttons.circle ? 1 : 0);
        const targetVy = swimVert !== 0 ? swimVert * swimSpeed * 0.85 : 0.15; // Gentle positive buoyancy
        localVel.y += (targetVy - localVel.y) * Math.min(1.0, 5.0 * dt);
    } else if (grounded) {
        localVel.x = wishVx;
        localVel.z = wishVz;
        localVel.y = Math.max(-28.0, localVel.y + GRAVITY * dt);
    } else {
        const steer = Math.min(1.0, 0.05 * 8.0 * dt);
        localVel.x += (wishVx - localVel.x) * steer;
        localVel.z += (wishVz - localVel.z) * steer;
        localVel.y = Math.max(-28.0, localVel.y + GRAVITY * dt);
    }

    localPos.addScaledVector(localVel, dt);
    grounded = false;

    for (let iter = 0; iter < 3; iter++) {
        segStart.set(localPos.x, localPos.y + CAPSULE_RADIUS, localPos.z);
        segEnd.set(localPos.x, localPos.y + CAPSULE_HEIGHT - CAPSULE_RADIUS, localPos.z);

        tempBox.makeEmpty();
        tempBox.expandByPoint(segStart);
        tempBox.expandByPoint(segEnd);
        tempBox.min.addScalar(-CAPSULE_RADIUS - 0.05);
        tempBox.max.addScalar(CAPSULE_RADIUS + 0.05);

        for (const mesh of terrainMeshes) {
            const bvh = mesh.geometry?.boundsTree;
            if (!bvh) continue;

            bvh.shapecast({
                intersectsBounds: (box) => box.intersectsBox(tempBox),
                intersectsTriangle: (tri) => {
                    tri.getNormal(triNormal);
                    capSegment.set(segStart, segEnd);
                    const dist = tri.closestPointToSegment(capSegment, triPoint, capPoint);
                    if (dist < CAPSULE_RADIUS) {
                        const depth = CAPSULE_RADIUS - dist;
                        pushVec.subVectors(capPoint, triPoint);
                        if (pushVec.lengthSq() < 1e-8) {
                            pushVec.copy(triNormal);
                        } else {
                            pushVec.normalize();
                        }

                        if (pushVec.dot(triNormal) < 0) pushVec.negate();

                        if (triNormal.y >= MAX_WALK_SLOPE_Y) {
                            localPos.y += depth;
                            segStart.y += depth;
                            segEnd.y += depth;
                            if (localVel.y < 0) localVel.y = 0;
                            grounded = true;
                        } else {
                            localPos.addScaledVector(pushVec, depth);
                            segStart.addScaledVector(pushVec, depth);
                            segEnd.addScaledVector(pushVec, depth);
                            const intoWall = localVel.dot(pushVec);
                            if (intoWall < 0) localVel.addScaledVector(pushVec, -intoWall);
                        }
                    }
                    return false;
                }
            });
        }
    }

    registry.posX[lid] = localPos.x;
    registry.posY[lid] = localPos.y;
    registry.posZ[lid] = localPos.z;
    registry.velX[lid] = localVel.x;
    registry.velZ[lid] = localVel.z;
    registry.yaw[lid] = yaw;
}




























// import * as THREE from 'three';
// import { getActiveTerrainMeshes } from './worldClient.js';

// const CAPSULE_RADIUS = 0.32;
// const CAPSULE_HEIGHT = 1.72; // Feet at y, top of head at y + 1.72
// const WALK_SPEED = 4.5;
// const GRAVITY = -18.0;
// const MAX_WALK_SLOPE_Y = Math.cos(THREE.MathUtils.degToRad(38)); // Walkable slope normal threshold

// const tempBox = new THREE.Box3();
// const segStart = new THREE.Vector3();
// const segEnd = new THREE.Vector3();
// const capSegment = new THREE.Line3();
// const triPoint = new THREE.Vector3();
// const capPoint = new THREE.Vector3();
// const pushVec = new THREE.Vector3();
// const triNormal = new THREE.Vector3();

// let localInit = false;
// let localPos = new THREE.Vector3();
// let localVel = new THREE.Vector3();
// let grounded = false;

// export function stepLocalCapsulePhysics(registry, dt) {
//     const lid = registry.localId;
//     if (!lid || registry.posX[lid] === undefined) return;

//     const terrainMeshes = getActiveTerrainMeshes();
//     if (terrainMeshes.length === 0) return;
//     if (registry.freeCamDetached) return;
//     // Sync initial spawn or large server correction
//     const sx = registry.posX[lid];
//     const sy = registry.posY[lid];
//     const sz = registry.posZ[lid];
//     if (!localInit || Math.hypot(sx - localPos.x, sz - localPos.z) > 8.0) {
//         localPos.set(sx, sy, sz);
//         localVel.set(0, 0, 0);
//         localInit = true;
//     }

//     // 1. Compute desired horizontal velocity from unified controller input
//     const yaw = registry.cameraYaw;
//     let strafe = registry.input.moveX;
//     let forward = registry.input.moveZ;
//     const mag = Math.hypot(strafe, forward);
//     if (mag > 1.0) {
//         strafe /= mag;
//         forward /= mag;
//     }

//     // const speed = WALK_SPEED * (registry.input.sprint ? 1.65 : 1.0);
//     const baseWalk = registry.walkSpeed ?? WALK_SPEED;
//     const speed = baseWalk * (registry.input.sprint ? 1.65 : 1.0);
//     const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
//     const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);

//     const wishVx = (fwdX * forward + rightX * strafe) * speed;
//     const wishVz = (fwdZ * forward + rightZ * strafe) * speed;

//     if (grounded) {
//         localVel.x = wishVx;
//         localVel.z = wishVz;
//     } else {
//         // 5% mid-air steering control (realistic momentum off cliffs)
//         const steer = Math.min(1.0, 0.05 * 8.0 * dt);
//         localVel.x += (wishVx - localVel.x) * steer;
//         localVel.z += (wishVz - localVel.z) * steer;
//     }

//     localVel.y = Math.max(-28.0, localVel.y + GRAVITY * dt);

//     // 2. Integrate candidate step & resolve exact triangle collisions via MeshBVH
//     localPos.addScaledVector(localVel, dt);
//     grounded = false;

//     for (let iter = 0; iter < 3; iter++) {
//         segStart.set(localPos.x, localPos.y + CAPSULE_RADIUS, localPos.z);
//         segEnd.set(localPos.x, localPos.y + CAPSULE_HEIGHT - CAPSULE_RADIUS, localPos.z);

//         tempBox.makeEmpty();
//         tempBox.expandByPoint(segStart);
//         tempBox.expandByPoint(segEnd);
//         tempBox.min.addScalar(-CAPSULE_RADIUS - 0.05);
//         tempBox.max.addScalar(CAPSULE_RADIUS + 0.05);

//         for (const mesh of terrainMeshes) {
//             const bvh = mesh.geometry?.boundsTree;
//             if (!bvh) continue;

//             bvh.shapecast({
//                 intersectsBounds: (box) => box.intersectsBox(tempBox),
//                 intersectsTriangle: (tri) => {
//                     tri.getNormal(triNormal);
//                     capSegment.set(segStart, segEnd);
//                     const dist = tri.closestPointToSegment(capSegment, triPoint, capPoint);
//                     if (dist < CAPSULE_RADIUS) {
//                         const depth = CAPSULE_RADIUS - dist;
//                         pushVec.subVectors(capPoint, triPoint);
//                         if (pushVec.lengthSq() < 1e-8) {
//                             pushVec.copy(triNormal);
//                         } else {
//                             pushVec.normalize();
//                         }

//                         // Ensure push points outward along triangle normal
//                         if (pushVec.dot(triNormal) < 0) pushVec.negate();

//                         // If standing on a walkable floor, push vertically so character doesn't slide down gentle hills
//                         if (triNormal.y >= MAX_WALK_SLOPE_Y) {
//                             localPos.y += depth;
//                             segStart.y += depth;
//                             segEnd.y += depth;
//                             if (localVel.y < 0) localVel.y = 0;
//                             grounded = true;
//                         } else {
//                             // Steep cliff, cave wall, or ceiling: slide cleanly along surface
//                             localPos.addScaledVector(pushVec, depth);
//                             segStart.addScaledVector(pushVec, depth);
//                             segEnd.addScaledVector(pushVec, depth);
//                             const intoWall = localVel.dot(pushVec);
//                             if (intoWall < 0) localVel.addScaledVector(pushVec, -intoWall);
//                         }
//                     }
//                     return false;
//                 }
//             });
//         }
//     }

//     // 3. Write exact triangle-resolved coordinates back to registry for instant 60 FPS rendering & server sync
//     registry.posX[lid] = localPos.x;
//     registry.posY[lid] = localPos.y;
//     registry.posZ[lid] = localPos.z;
//     registry.velX[lid] = localVel.x;
//     registry.velZ[lid] = localVel.z;
//     registry.yaw[lid] = yaw;
// }