import * as THREE from 'three';

const camTarget = new THREE.Vector3();
let camInitialized = false;

export function createCamera(canvas) {
    const camera = new THREE.PerspectiveCamera(68, canvas.width / canvas.height, 0.1, 500);
    camera.position.set(0, 6, 10);
    return camera;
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

    if (registry.firstPerson) {
        // First-Person Eye Camera: sits at character eyes, looks outward along yaw & pitch
        camera.position.copy(camTarget);
        const lookDist = 10.0;
        const horiz = Math.cos(pitch) * lookDist;
        const vert = -Math.sin(pitch) * lookDist;
        camera.lookAt(
            camTarget.x - Math.sin(yaw) * horiz,
            camTarget.y + vert,
            camTarget.z - Math.cos(yaw) * horiz
        );
        return;
    }

    // Third-Person Over-the-Shoulder Orbit Camera
    const dist = registry.cameraDist;
    const shoulderOffset = 0.55;
    const tx = camTarget.x + Math.cos(yaw) * shoulderOffset;
    const ty = camTarget.y;
    const tz = camTarget.z - Math.sin(yaw) * shoulderOffset;

    const horizDist = Math.cos(pitch) * dist;
    const vertDist = Math.sin(pitch) * dist;

    camera.position.set(
        tx + Math.sin(yaw) * horizDist,
        ty + vertDist,
        tz + Math.cos(yaw) * horizDist
    );
    camera.lookAt(tx, ty, tz);
}