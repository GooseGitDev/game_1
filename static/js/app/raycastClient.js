import * as THREE from 'three';

const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);

export function updateAimRaycast(camera, entityMeshes, registry) {
    raycaster.setFromCamera(centerNDC, camera);
    raycaster.far = 65;

    const targets = [];
    for (const [id, mesh] of entityMeshes.entries()) {
        if (!mesh.visible || id === registry.localId) continue;
        mesh.userData.entityId = id;
        targets.push(mesh);
    }

    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj && !obj.userData.entityId) obj = obj.parent;
        if (obj && obj.userData.entityId) {
            const tid = obj.userData.entityId;
            registry.aimTarget = {
                id: tid,
                kind: registry.kind[tid],
                itemType: registry.itemType[tid] || null,
                dist: hits[0].distance,
                point: hits[0].point.clone()
            };
            return;
        }
    }
    registry.aimTarget = null;
}

export function getCameraAimRay(camera) {
    raycaster.setFromCamera(centerNDC, camera);
    return {
        origin: [raycaster.ray.origin.x, raycaster.ray.origin.y, raycaster.ray.origin.z],
        dir: [raycaster.ray.direction.x, raycaster.ray.direction.y, raycaster.ray.direction.z]
    };
}
