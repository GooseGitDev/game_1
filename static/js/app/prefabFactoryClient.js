import * as THREE from 'three';

// Composable Hierarchy: Base Race -> Body Variant overrides
export const RACE_PROFILES = {
    humanoid: {
        baseHeight: 1.80,
        shoulderW: 0.44,
        hipW: 0.34,
        torsoD: 0.22,
        headScale: 1.0,
        limbThick: 1.0,
        variants: {
            adult_male:   { scale: 1.00, shoulderMult: 1.08, hipMult: 0.95 },
            adult_female: { scale: 0.94, shoulderMult: 0.88, hipMult: 1.08 },
            child:        { scale: 0.68, shoulderMult: 0.85, hipMult: 0.90, headScale: 1.22 }
        }
    }
};

export function resolveArchetypeSpec(race = 'humanoid', bodyType = 'adult_male') {
    const base = RACE_PROFILES[race] || RACE_PROFILES.humanoid;
    const v = base.variants[bodyType] || base.variants.adult_male;
    return {
        height: base.baseHeight * v.scale,
        shoulderW: base.shoulderW * v.scale * v.shoulderMult,
        hipW: base.hipW * v.scale * v.hipMult,
        torsoD: base.torsoD * v.scale,
        headScale: base.headScale * (v.headScale || 1.0) * v.scale,
        limbThick: base.limbThick * v.scale
    };
}

/**
 * Generates an unclothed 1:1 metric character rig from hierarchical archetype data.
 * Exposes equipment sockets (headSocket, chestSocket, pelvisSocket, leftHandSocket, rightHandSocket)
 * for attaching Morrowind-style modular armor/clothing prefabs or GLTF meshes later.
 */
export function createCharacterPrefab(race = 'humanoid', bodyType = 'adult_male', skinTone = '#d8a48f') {
    const spec = resolveArchetypeSpec(race, bodyType);
    const root = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, flatShading: true, roughness: 0.75 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e2229, flatShading: true });

    const legH = spec.height * 0.46;
    const torsoH = spec.height * 0.32;
    const headSize = 0.25 * spec.headScale;
    const armH = spec.height * 0.34;

    // 1. Pelvis & Legs
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(spec.hipW, torsoH * 0.35, spec.torsoD), skinMat);
    pelvis.position.y = legH + torsoH * 0.17;
    const pelvisSocket = new THREE.Group();
    pelvisSocket.name = 'pelvisSocket';
    pelvis.add(pelvisSocket);
    root.add(pelvis);

    const legW = 0.14 * spec.limbThick;
    const legGeom = new THREE.BoxGeometry(legW, legH, legW * 1.1);
    const leftLeg = new THREE.Mesh(legGeom, skinMat);
    leftLeg.position.set(-spec.hipW * 0.28, legH * 0.5, 0);
    const rightLeg = new THREE.Mesh(legGeom, skinMat);
    rightLeg.position.set(spec.hipW * 0.28, legH * 0.5, 0);
    root.add(leftLeg, rightLeg);

    // 2. Upper Torso + Chest Armor Socket
    const chest = new THREE.Mesh(new THREE.BoxGeometry(spec.shoulderW, torsoH * 0.65, spec.torsoD * 1.05), skinMat);
    chest.position.y = legH + torsoH * 0.67;
    const chestSocket = new THREE.Group();
    chestSocket.name = 'chestSocket';
    chest.add(chestSocket);
    root.add(chest);

    // 3. Head + Facial Orientation (-Z North) + Helmet Socket
    const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize * 1.08, headSize), skinMat);
    head.position.y = legH + torsoH + headSize * 0.62;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(headSize * 0.72, headSize * 0.16, 0.03), eyeMat);
    brow.position.set(0, headSize * 0.12, -headSize * 0.5);
    head.add(brow);

    const headSocket = new THREE.Group();
    headSocket.name = 'headSocket';
    head.add(headSocket);
    root.add(head);

    // 4. Arms + Hand Sockets
    const armW = 0.11 * spec.limbThick;
    const armGeom = new THREE.BoxGeometry(armW, armH, armW);
    const shoulderX = spec.shoulderW * 0.5 + armW * 0.6;
    const shoulderY = legH + torsoH - armH * 0.45;

    const leftArm = new THREE.Mesh(armGeom, skinMat);
    leftArm.position.set(-shoulderX, shoulderY, 0);
    const leftHandSocket = new THREE.Group();
    leftHandSocket.name = 'leftHandSocket';
    leftHandSocket.position.set(0, -armH * 0.48, -0.04);
    leftArm.add(leftHandSocket);

    const rightArm = new THREE.Mesh(armGeom, skinMat);
    rightArm.position.set(shoulderX, shoulderY, 0);
    const rightHandSocket = new THREE.Group();
    rightHandSocket.name = 'rightHandSocket';
    rightHandSocket.position.set(0, -armH * 0.48, -0.04);
    rightArm.add(rightHandSocket);

    root.add(leftArm, rightArm);

    root.userData.rig = { leftLeg, rightLeg, leftArm, rightArm, head };
    return root;
}

export function animateCharacterPrefab(meshGroup, speed, timeSec) {
    const rig = meshGroup.userData.rig;
    if (!rig) return;

    if (speed > 0.15) {
        const freq = speed > 5.5 ? 14.0 : 10.0;
        const swing = Math.sin(timeSec * freq) * 0.55;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.7;
        rig.rightArm.rotation.x = swing * 0.7;
    } else {
        rig.leftLeg.rotation.x *= 0.85;
        rig.rightLeg.rotation.x *= 0.85;
        rig.leftArm.rotation.x *= 0.85;
        rig.rightArm.rotation.x *= 0.85;
    }
}
