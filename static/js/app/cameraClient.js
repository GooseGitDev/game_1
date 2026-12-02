import * as THREE from 'three';

export function createCamera(canvas) {
    const camera = new THREE.PerspectiveCamera(65, canvas.width / canvas.height, 0.1, 500);
    camera.position.set(0, 6, 10);
    return camera;
}

export function updateCameraSystem(camera, registry) {
    const lid = registry.localId;
    const tx = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const ty = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + 1.4 : 1.4;
    const tz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

    const yaw = registry.cameraYaw;
    const pitch = registry.cameraPitch;
    const dist = registry.cameraDist;

    // Offset behind character based on yaw (0 rad = North -Z, so camera sits at +Z)
    const horizDist = Math.cos(pitch) * dist;
    const vertDist = Math.sin(pitch) * dist;

    camera.position.set(
        tx + Math.sin(yaw) * horizDist,
        ty + vertDist,
        tz + Math.cos(yaw) * horizDist
    );
    camera.lookAt(tx, ty, tz);
}
