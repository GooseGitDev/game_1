import * as THREE from 'three';
import { getDensity } from './worldClient.js';

const camTarget = new THREE.Vector3();
let camInitialized = false;
let currentBoomDist = 7.5;

export function createCamera(canvas) {
    const camera = new THREE.PerspectiveCamera(68, canvas.width / canvas.height, 0.08, 500);
    camera.position.set(0, 6, 10);
    return camera;
}

function isCameraPointClear(seed, x, y, z, margin = 1.05) {
    const r = 0.35;
    return (
        getDensity(seed, x, y, z) >= margin &&
        getDensity(seed, x + r, y, z) >= margin &&
        getDensity(seed, x - r, y, z) >= margin &&
        getDensity(seed, x, y + r, z) >= margin &&
        getDensity(seed, x, y - r, z) >= margin &&
        getDensity(seed, x, y, z + r) >= margin &&
        getDensity(seed, x, y, z - r) >= margin
    );
}

function resolveSafeCameraDistance(seed, ox, oy, oz, dirX, dirY, dirZ, maxDist) {
    const step = 0.2;
    for (let d = step; d <= maxDist; d += step) {
        const px = ox + dirX * d;
        const py = oy + dirY * d;
        const pz = oz + dirZ * d;
        if (!isCameraPointClear(seed, px, py, pz, 1.05)) {
            return Math.max(0.25, d - step);
        }
    }
    return maxDist;
}

export function updateCameraSystem(camera, registry, dt = 1 / 60) {
    const lid = registry.localId;
    const eyeHeight = registry.firstPerson ? 1.62 : 1.45;
    const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + eyeHeight : eyeHeight;
    const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

    if (!camInitialized || Math.hypot(px - camTarget.x, pz - camTarget.z) > 6.0) {
        camTarget.set(px, py, pz);
        camInitialized = true;
    } else {
        const blend = 1.0 - Math.exp(-26.0 * dt);
        camTarget.x += (px - camTarget.x) * blend;
        camTarget.y += (py - camTarget.y) * blend;
        camTarget.z += (pz - camTarget.z) * blend;
    }

    const yaw = registry.cameraYaw;
    const pitch = registry.cameraPitch;
    const seed = registry.seed;

    if (registry.firstPerson) {
        let ex = camTarget.x;
        let ey = camTarget.y;
        let ez = camTarget.z;

        // Keep first-person camera lens at least 0.9m clear of Surface Nets triangles
        if (!isCameraPointClear(seed, ex, ey, ez, 0.9)) {
            const eps = 0.35;
            const gx = getDensity(seed, ex + eps, ey, ez) - getDensity(seed, ex - eps, ey, ez);
            const gy = getDensity(seed, ex, ey + eps, ez) - getDensity(seed, ex, ey - eps, ez);
            const gz = getDensity(seed, ex, ey, ez + eps) - getDensity(seed, ex, ey, ez - eps);
            const glen = Math.hypot(gx, gy, gz);
            if (glen > 1e-4) {
                ex += (gx / glen) * 0.45;
                ey += (gy / glen) * 0.45;
                ez += (gz / glen) * 0.45;
            }
        }

        camera.position.set(ex, ey, ez);
        const lookDist = 10.0;
        const horiz = Math.cos(pitch) * lookDist;
        const vert = -Math.sin(pitch) * lookDist;
        camera.lookAt(
            ex - Math.sin(yaw) * horiz,
            ey + vert,
            ez - Math.cos(yaw) * horiz
        );
        return;
    }

    // Third-Person Over-the-Shoulder Orbit Camera
    const shoulderOffset = 0.55;
    let tx = camTarget.x + Math.cos(yaw) * shoulderOffset;
    const ty = camTarget.y;
    let tz = camTarget.z - Math.sin(yaw) * shoulderOffset;

    if (!isCameraPointClear(seed, tx, ty, tz, 0.9)) {
        tx = camTarget.x;
        tz = camTarget.z;
    }

    const cosP = Math.cos(pitch);
    const dirX = Math.sin(yaw) * cosP;
    const dirY = Math.sin(pitch);
    const dirZ = Math.cos(yaw) * cosP;

    const targetDist = resolveSafeCameraDistance(seed, tx, ty, tz, dirX, dirY, dirZ, registry.cameraDist);
    if (targetDist < currentBoomDist) {
        currentBoomDist = targetDist;
    } else {
        currentBoomDist += (targetDist - currentBoomDist) * (1.0 - Math.exp(-14.0 * dt));
    }

    camera.position.set(
        tx + dirX * currentBoomDist,
        ty + dirY * currentBoomDist,
        tz + dirZ * currentBoomDist
    );
    camera.lookAt(tx, ty, tz);
}