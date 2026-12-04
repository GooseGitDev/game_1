import * as THREE from 'three';

export function createCamera(canvas) {
    const camera = new THREE.PerspectiveCamera(65, canvas.width / canvas.height, 0.1, 500);
    camera.position.set(0, 6, 10);
    return camera;
}

export function updateCameraSystem(camera, registry) {
    const lid = registry.localId;
    const px = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const py = lid && registry.posY[lid] !== undefined ? registry.posY[lid] + 1.45 : 1.45;
    const pz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;

    const yaw = registry.cameraYaw;
    const pitch = registry.cameraPitch;
    const dist = registry.cameraDist;

    // Right-shoulder lateral offset (+0.55m) so character head never blocks center reticle
    const shoulderOffset = 0.55;
    const rightX = Math.cos(yaw) * shoulderOffset;
    const rightZ = -Math.sin(yaw) * shoulderOffset;

    const tx = px + rightX;
    const ty = py;
    const tz = pz + rightZ;

    const horizDist = Math.cos(pitch) * dist;
    const vertDist = Math.sin(pitch) * dist;

    camera.position.set(
        tx + Math.sin(yaw) * horizDist,
        ty + vertDist,
        tz + Math.cos(yaw) * horizDist
    );
    camera.lookAt(tx, ty, tz);
}
