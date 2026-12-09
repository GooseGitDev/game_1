import * as THREE from 'three';
import { getProceduralTexture } from './textureFactoryClient.js';

export const RACE_PROFILES = {
    humanoid: {
        baseHeight: 1.80, shoulderW: 0.44, hipW: 0.34, torsoD: 0.22, headScale: 1.0, limbThick: 1.0,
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

export function createCharacterPrefab(race = 'humanoid', bodyType = 'adult_male', skinTone = '#d8a48f') {
    const spec = resolveArchetypeSpec(race, bodyType);
    const root = new THREE.Group();

    const clothTex = getProceduralTexture('cloth', 64, 2, 2);
    const skinMat = new THREE.MeshStandardMaterial({
        color: skinTone,
        map: clothTex,
        bumpMap: clothTex,
        bumpScale: 0.02,
        flatShading: true,
        roughness: 0.78
    });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e2229, flatShading: true });

    const legH = spec.height * 0.46;
    const torsoH = spec.height * 0.32;
    const headSize = 0.25 * spec.headScale;
    const armH = spec.height * 0.34;

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(spec.hipW, torsoH * 0.35, spec.torsoD), skinMat);
    pelvis.position.y = legH + torsoH * 0.17;
    root.add(pelvis);

    const legW = 0.14 * spec.limbThick;
    const legGeom = new THREE.BoxGeometry(legW, legH, legW * 1.1);
    const leftLeg = new THREE.Mesh(legGeom, skinMat);
    leftLeg.position.set(-spec.hipW * 0.28, legH * 0.5, 0);
    const rightLeg = new THREE.Mesh(legGeom, skinMat);
    rightLeg.position.set(spec.hipW * 0.28, legH * 0.5, 0);
    root.add(leftLeg, rightLeg);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(spec.shoulderW, torsoH * 0.65, spec.torsoD * 1.05), skinMat);
    chest.position.y = legH + torsoH * 0.67;
    root.add(chest);

    const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize * 1.08, headSize), skinMat);
    head.position.y = legH + torsoH + headSize * 0.62;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(headSize * 0.72, headSize * 0.16, 0.03), eyeMat);
    brow.position.set(0, headSize * 0.12, -headSize * 0.5);
    head.add(brow);
    root.add(head);

    const armW = 0.11 * spec.limbThick;
    const armGeom = new THREE.BoxGeometry(armW, armH, armW);
    const shoulderX = spec.shoulderW * 0.5 + armW * 0.6;
    const shoulderY = legH + torsoH - armH * 0.45;

    const leftArm = new THREE.Mesh(armGeom, skinMat);
    leftArm.position.set(-shoulderX, shoulderY, 0);
    const leftHandSocket = new THREE.Group();
    leftHandSocket.name = 'leftHandSocket';
    leftHandSocket.position.set(0, -armH * 0.45, -0.05);
    leftArm.add(leftHandSocket);

    const rightArm = new THREE.Mesh(armGeom, skinMat);
    rightArm.position.set(shoulderX, shoulderY, 0);
    const rightHandSocket = new THREE.Group();
    rightHandSocket.name = 'rightHandSocket';
    rightHandSocket.position.set(0, -armH * 0.45, -0.05);
    rightArm.add(rightHandSocket);

    root.add(leftArm, rightArm);
    root.userData.rig = { chest, leftLeg, rightLeg, leftArm, rightArm, head, leftHandSocket, rightHandSocket };
    return root;
}

export function createCrossbowPrefab() {
    const group = new THREE.Group();
    const woodTex = getProceduralTexture('wood', 64, 1, 2);
    const rockTex = getProceduralTexture('rock', 64, 1, 1);

    const woodMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        bumpMap: woodTex,
        bumpScale: 0.03,
        flatShading: true,
        roughness: 0.8
    });
    const steelMat = new THREE.MeshStandardMaterial({
        color: 0x7c8594,
        map: rockTex,
        flatShading: true,
        metalness: 0.65,
        roughness: 0.4
    });
    const stringMat = new THREE.LineBasicMaterial({ color: 0xe6dcc8 });

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 0.82), woodMat);
    stock.position.set(0, 0.05, -0.15);
    group.add(stock);

    const leftLimb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.04), steelMat);
    leftLimb.position.set(-0.19, 0.08, -0.52);
    leftLimb.rotation.y = 0.22;

    const rightLimb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.04), steelMat);
    rightLimb.position.set(0.19, 0.08, -0.52);
    rightLimb.rotation.y = -0.22;
    group.add(leftLimb, rightLimb);

    const stringGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.37, 0.08, -0.48),
        new THREE.Vector3(0, 0.08, -0.12),
        new THREE.Vector3(0.37, 0.08, -0.48)
    ]);
    group.add(new THREE.Line(stringGeom, stringMat));

    return group;
}

export function createPickaxePrefab() {
    const group = new THREE.Group();
    const woodTex = getProceduralTexture('wood', 64, 1, 3);
    const rockTex = getProceduralTexture('rock', 64, 1, 1);

    const woodMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        bumpMap: woodTex,
        bumpScale: 0.03,
        flatShading: true,
        roughness: 0.85
    });
    const ironMat = new THREE.MeshStandardMaterial({
        color: 0x6b7380,
        map: rockTex,
        flatShading: true,
        metalness: 0.7,
        roughness: 0.42
    });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.95, 6), woodMat);
    handle.position.set(0, 0.45, 0);
    group.add(handle);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.08), ironMat);
    collar.position.set(0, 0.84, 0);
    group.add(collar);

    const frontPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.28, 4), ironMat);
    frontPick.rotation.x = -Math.PI / 2 - 0.18;
    frontPick.position.set(0, 0.82, -0.15);

    const backPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.26, 4), ironMat);
    backPick.rotation.x = Math.PI / 2 + 0.18;
    backPick.position.set(0, 0.82, 0.14);

    group.add(frontPick, backPick);
    return group;
}

export function createTorchPrefab() {
    const group = new THREE.Group();
    const woodTex = getProceduralTexture('wood', 64, 1, 2);
    const woodMat = new THREE.MeshStandardMaterial({
        map: woodTex,
        bumpMap: woodTex,
        bumpScale: 0.03,
        flatShading: true,
        roughness: 0.9
    });
    const emberMat = new THREE.MeshStandardMaterial({
        color: 0xff6b1a,
        emissive: 0xff5500,
        emissiveIntensity: 1.8,
        flatShading: true
    });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.62, 6), woodMat);
    shaft.position.set(0, 0.28, 0);
    group.add(shaft);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.065, 0), emberMat);
    head.position.set(0, 0.60, 0);
    group.add(head);

    const light = new THREE.PointLight(0xff9436, 2.6, 20.0, 1.5);
    light.position.set(0, 0.68, 0);
    group.add(light);

    group.userData.torchLight = light;
    return group;
}

export function createTreeGeometries() {
    const trunkGeom = new THREE.CylinderGeometry(0.18, 0.34, 3.2, 6);
    trunkGeom.translate(0, 1.6, 0);

    const lowerCone = new THREE.ConeGeometry(1.75, 2.8, 7);
    lowerCone.translate(0, 3.6, 0);
    const upperCone = new THREE.ConeGeometry(1.25, 2.6, 7);
    upperCone.translate(0, 5.4, 0);

    const canopyGeom = mergeSimpleGeometries([lowerCone, upperCone]);
    const barkTex = getProceduralTexture('bark', 64, 2, 3);
    const foliageTex = getProceduralTexture('foliage', 64, 2, 2);

    return {
        trunkGeom,
        trunkMat: new THREE.MeshStandardMaterial({
            map: barkTex,
            bumpMap: barkTex,
            bumpScale: 0.06,
            flatShading: true,
            roughness: 0.92
        }),
        canopyGeom,
        canopyMat: new THREE.MeshStandardMaterial({
            map: foliageTex,
            bumpMap: foliageTex,
            bumpScale: 0.04,
            flatShading: true,
            roughness: 0.85
        })
    };
}

export function createRockAsset() {
    const geometry = new THREE.DodecahedronGeometry(0.65, 0);
    geometry.scale(1.15, 0.72, 0.95);
    geometry.translate(0, 0.28, 0);

    const rockTex = getProceduralTexture('rock', 64, 2, 2);
    const material = new THREE.MeshStandardMaterial({
        map: rockTex,
        bumpMap: rockTex,
        bumpScale: 0.08,
        flatShading: true,
        roughness: 0.92
    });
    return { geometry, material };
}

export function createBushAsset() {
    const lower = new THREE.IcosahedronGeometry(0.55, 0);
    lower.translate(0, 0.36, 0);
    const upper = new THREE.IcosahedronGeometry(0.38, 0);
    upper.translate(0.18, 0.62, 0.12);

    const geometry = mergeSimpleGeometries([lower, upper]);
    const foliageTex = getProceduralTexture('foliage', 64, 2, 2);
    const material = new THREE.MeshStandardMaterial({
        map: foliageTex,
        bumpMap: foliageTex,
        bumpScale: 0.04,
        flatShading: true,
        roughness: 0.85
    });
    return { geometry, material };
}

function mergeSimpleGeometries(geoms) {
    const nonIndexed = geoms.map(g => g.index ? g.toNonIndexed() : g);
    let totalVerts = 0;
    for (const g of nonIndexed) totalVerts += g.attributes.position.count;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    let offset = 0;

    for (const g of nonIndexed) {
        positions.set(g.attributes.position.array, offset * 3);
        normals.set(g.attributes.normal.array, offset * 3);
        if (g.attributes.uv) {
            uvs.set(g.attributes.uv.array, offset * 2);
        }
        offset += g.attributes.position.count;
        g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return merged;
}

export function animateCharacterPrefab(meshGroup, speed, timeSec, heldType = null, swingProgress = 0, hasTorch = false, neckYaw = 0, neckPitch = 0) {
    const rig = meshGroup.userData.rig;
    if (!rig) return;

    if (rig.head) {
        rig.head.rotation.y = neckYaw * 0.75;
        rig.head.rotation.x = -neckPitch * 0.65;
    }
    if (rig.chest) {
        rig.chest.rotation.y = neckYaw * 0.25;
    }

    if (speed > 0.15) {
        const freq = speed > 5.5 ? 14.0 : 10.0;
        const swing = Math.sin(timeSec * freq) * 0.55;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = hasTorch ? 1.05 : -swing * 0.7;
    } else {
        rig.leftLeg.rotation.x *= 0.85;
        rig.rightLeg.rotation.x *= 0.85;
        rig.leftArm.rotation.x = hasTorch ? 1.05 : rig.leftArm.rotation.x * 0.85;
    }

    if (swingProgress > 0) {
        const angle = swingProgress < 0.35
            ? 0.9 + (swingProgress / 0.35) * 1.5
            : 2.4 - ((swingProgress - 0.35) / 0.65) * 1.9;
        rig.rightArm.rotation.x = angle;
    } else if (heldType === 'crossbow') {
        rig.rightArm.rotation.x = 1.15;
    } else if (heldType === 'pickaxe') {
        rig.rightArm.rotation.x = 0.75;
    } else if (speed > 0.15) {
        const freq = speed > 5.5 ? 14.0 : 10.0;
        rig.rightArm.rotation.x = Math.sin(timeSec * freq) * 0.55 * 0.7;
    } else {
        rig.rightArm.rotation.x *= 0.85;
    }
}


















// import * as THREE from 'three';

// export const RACE_PROFILES = {
//     humanoid: {
//         baseHeight: 1.80, shoulderW: 0.44, hipW: 0.34, torsoD: 0.22, headScale: 1.0, limbThick: 1.0,
//         variants: {
//             adult_male:   { scale: 1.00, shoulderMult: 1.08, hipMult: 0.95 },
//             adult_female: { scale: 0.94, shoulderMult: 0.88, hipMult: 1.08 },
//             child:        { scale: 0.68, shoulderMult: 0.85, hipMult: 0.90, headScale: 1.22 }
//         }
//     }
// };

// export function resolveArchetypeSpec(race = 'humanoid', bodyType = 'adult_male') {
//     const base = RACE_PROFILES[race] || RACE_PROFILES.humanoid;
//     const v = base.variants[bodyType] || base.variants.adult_male;
//     return {
//         height: base.baseHeight * v.scale,
//         shoulderW: base.shoulderW * v.scale * v.shoulderMult,
//         hipW: base.hipW * v.scale * v.hipMult,
//         torsoD: base.torsoD * v.scale,
//         headScale: base.headScale * (v.headScale || 1.0) * v.scale,
//         limbThick: base.limbThick * v.scale
//     };
// }

// export function createCharacterPrefab(race = 'humanoid', bodyType = 'adult_male', skinTone = '#d8a48f') {
//     const spec = resolveArchetypeSpec(race, bodyType);
//     const root = new THREE.Group();
//     const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, flatShading: true, roughness: 0.75 });
//     const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e2229, flatShading: true });

//     const legH = spec.height * 0.46;
//     const torsoH = spec.height * 0.32;
//     const headSize = 0.25 * spec.headScale;
//     const armH = spec.height * 0.34;

//     const pelvis = new THREE.Mesh(new THREE.BoxGeometry(spec.hipW, torsoH * 0.35, spec.torsoD), skinMat);
//     pelvis.position.y = legH + torsoH * 0.17;
//     root.add(pelvis);

//     const legW = 0.14 * spec.limbThick;
//     const legGeom = new THREE.BoxGeometry(legW, legH, legW * 1.1);
//     const leftLeg = new THREE.Mesh(legGeom, skinMat);
//     leftLeg.position.set(-spec.hipW * 0.28, legH * 0.5, 0);
//     const rightLeg = new THREE.Mesh(legGeom, skinMat);
//     rightLeg.position.set(spec.hipW * 0.28, legH * 0.5, 0);
//     root.add(leftLeg, rightLeg);

//     const chest = new THREE.Mesh(new THREE.BoxGeometry(spec.shoulderW, torsoH * 0.65, spec.torsoD * 1.05), skinMat);
//     chest.position.y = legH + torsoH * 0.67;
//     root.add(chest);

//     const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize * 1.08, headSize), skinMat);
//     head.position.y = legH + torsoH + headSize * 0.62;
//     const brow = new THREE.Mesh(new THREE.BoxGeometry(headSize * 0.72, headSize * 0.16, 0.03), eyeMat);
//     brow.position.set(0, headSize * 0.12, -headSize * 0.5);
//     head.add(brow);
//     root.add(head);

//     const armW = 0.11 * spec.limbThick;
//     const armGeom = new THREE.BoxGeometry(armW, armH, armW);
//     const shoulderX = spec.shoulderW * 0.5 + armW * 0.6;
//     const shoulderY = legH + torsoH - armH * 0.45;

//     const leftArm = new THREE.Mesh(armGeom, skinMat);
//     leftArm.position.set(-shoulderX, shoulderY, 0);
//     const leftHandSocket = new THREE.Group();
//     leftHandSocket.name = 'leftHandSocket';
//     leftHandSocket.position.set(0, -armH * 0.45, -0.05);
//     leftArm.add(leftHandSocket);

//     const rightArm = new THREE.Mesh(armGeom, skinMat);
//     rightArm.position.set(shoulderX, shoulderY, 0);
//     const rightHandSocket = new THREE.Group();
//     rightHandSocket.name = 'rightHandSocket';
//     rightHandSocket.position.set(0, -armH * 0.45, -0.05);
//     rightArm.add(rightHandSocket);

//     root.add(leftArm, rightArm);
//     root.userData.rig = { chest, leftLeg, rightLeg, leftArm, rightArm, head, leftHandSocket, rightHandSocket };
//     return root;
// }

// export function createCrossbowPrefab() {
//     const group = new THREE.Group();
//     const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4528, flatShading: true, roughness: 0.8 });
//     const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, flatShading: true, metalness: 0.6, roughness: 0.4 });
//     const stringMat = new THREE.LineBasicMaterial({ color: 0xe6dcc8 });

//     const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 0.82), woodMat);
//     stock.position.set(0, 0.05, -0.15);
//     group.add(stock);

//     const leftLimb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.04), steelMat);
//     leftLimb.position.set(-0.19, 0.08, -0.52);
//     leftLimb.rotation.y = 0.22;

//     const rightLimb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.04), steelMat);
//     rightLimb.position.set(0.19, 0.08, -0.52);
//     rightLimb.rotation.y = -0.22;
//     group.add(leftLimb, rightLimb);

//     const stringGeom = new THREE.BufferGeometry().setFromPoints([
//         new THREE.Vector3(-0.37, 0.08, -0.48),
//         new THREE.Vector3(0, 0.08, -0.12),
//         new THREE.Vector3(0.37, 0.08, -0.48)
//     ]);
//     group.add(new THREE.Line(stringGeom, stringMat));

//     return group;
// }

// export function createPickaxePrefab() {
//     const group = new THREE.Group();
//     const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4528, flatShading: true, roughness: 0.85 });
//     const ironMat = new THREE.MeshStandardMaterial({ color: 0x4b525c, flatShading: true, metalness: 0.65, roughness: 0.45 });

//     const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.95, 6), woodMat);
//     handle.position.set(0, 0.45, 0);
//     group.add(handle);

//     const collar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.08), ironMat);
//     collar.position.set(0, 0.84, 0);
//     group.add(collar);

//     const frontPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.28, 4), ironMat);
//     frontPick.rotation.x = -Math.PI / 2 - 0.18;
//     frontPick.position.set(0, 0.82, -0.15);

//     const backPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.26, 4), ironMat);
//     backPick.rotation.x = Math.PI / 2 + 0.18;
//     backPick.position.set(0, 0.82, 0.14);

//     group.add(frontPick, backPick);
//     return group;
// }

// export function createTorchPrefab() {
//     const group = new THREE.Group();
//     const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, flatShading: true, roughness: 0.9 });
//     const emberMat = new THREE.MeshStandardMaterial({
//         color: 0xff6b1a,
//         emissive: 0xff5500,
//         emissiveIntensity: 1.8,
//         flatShading: true
//     });

//     const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.62, 6), woodMat);
//     shaft.position.set(0, 0.28, 0);
//     group.add(shaft);

//     const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.065, 0), emberMat);
//     head.position.set(0, 0.60, 0);
//     group.add(head);

//     const light = new THREE.PointLight(0xff9436, 2.6, 20.0, 1.5);
//     light.position.set(0, 0.68, 0);
//     group.add(light);

//     group.userData.torchLight = light;
//     return group;
// }

// export function createTreeGeometries() {
//     const trunkGeom = new THREE.CylinderGeometry(0.18, 0.34, 3.2, 6);
//     trunkGeom.translate(0, 1.6, 0);

//     const lowerCone = new THREE.ConeGeometry(1.75, 2.8, 7);
//     lowerCone.translate(0, 3.6, 0);
//     const upperCone = new THREE.ConeGeometry(1.25, 2.6, 7);
//     upperCone.translate(0, 5.4, 0);

//     const canopyGeom = mergeSimpleGeometries([lowerCone, upperCone]);
//     return {
//         trunkGeom,
//         trunkMat: new THREE.MeshStandardMaterial({ color: 0x5c3d28, flatShading: true, roughness: 0.9 }),
//         canopyGeom,
//         canopyMat: new THREE.MeshStandardMaterial({ color: 0x2d4c2b, flatShading: true, roughness: 0.85 })
//     };
// }

// export function createRockAsset() {
//     const geometry = new THREE.DodecahedronGeometry(0.65, 0);
//     geometry.scale(1.15, 0.72, 0.95);
//     geometry.translate(0, 0.28, 0);
//     const material = new THREE.MeshStandardMaterial({ color: 0x6c727a, flatShading: true, roughness: 0.92 });
//     return { geometry, material };
// }

// export function createBushAsset() {
//     const lower = new THREE.IcosahedronGeometry(0.55, 0);
//     lower.translate(0, 0.36, 0);
//     const upper = new THREE.IcosahedronGeometry(0.38, 0);
//     upper.translate(0.18, 0.62, 0.12);

//     const geometry = mergeSimpleGeometries([lower, upper]);
//     const material = new THREE.MeshStandardMaterial({ color: 0x3a6332, flatShading: true, roughness: 0.85 });
//     return { geometry, material };
// }

// function mergeSimpleGeometries(geoms) {
//     const nonIndexed = geoms.map(g => g.index ? g.toNonIndexed() : g);
//     let totalVerts = 0;
//     for (const g of nonIndexed) totalVerts += g.attributes.position.count;

//     const positions = new Float32Array(totalVerts * 3);
//     const normals = new Float32Array(totalVerts * 3);
//     let offset = 0;

//     for (const g of nonIndexed) {
//         positions.set(g.attributes.position.array, offset * 3);
//         normals.set(g.attributes.normal.array, offset * 3);
//         offset += g.attributes.position.count;
//         g.dispose();
//     }

//     const merged = new THREE.BufferGeometry();
//     merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
//     merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
//     return merged;
// }

// // export function animateCharacterPrefab(meshGroup, speed, timeSec, heldType = null, swingProgress = 0, hasTorch = false) {
// //     const rig = meshGroup.userData.rig;
// //     if (!rig) return;

// //     if (speed > 0.15) {
// //         const freq = speed > 5.5 ? 14.0 : 10.0;
// //         const swing = Math.sin(timeSec * freq) * 0.55;
// //         rig.leftLeg.rotation.x = swing;
// //         rig.rightLeg.rotation.x = -swing;
// //         rig.leftArm.rotation.x = hasTorch ? 1.05 : -swing * 0.7;
// //     } else {
// //         rig.leftLeg.rotation.x *= 0.85;
// //         rig.rightLeg.rotation.x *= 0.85;
// //         rig.leftArm.rotation.x = hasTorch ? 1.05 : rig.leftArm.rotation.x * 0.85;
// //     }

// //     if (swingProgress > 0) {
// //         const angle = swingProgress < 0.35
// //             ? 0.9 + (swingProgress / 0.35) * 1.5
// //             : 2.4 - ((swingProgress - 0.35) / 0.65) * 1.9;
// //         rig.rightArm.rotation.x = angle;
// //     } else if (heldType === 'crossbow') {
// //         rig.rightArm.rotation.x = 1.15;
// //     } else if (heldType === 'pickaxe') {
// //         rig.rightArm.rotation.x = 0.75;
// //     } else if (speed > 0.15) {

// //         const freq = speed > 5.5 ? 14.0 : 10.0;
// //         rig.rightArm.rotation.x = Math.sin(timeSec * freq) * 0.55 * 0.7;
// //     } else {
// //         rig.rightArm.rotation.x *= 0.85;
// //     }
// // }




// export function animateCharacterPrefab(meshGroup, speed, timeSec, heldType = null, swingProgress = 0, hasTorch = false, neckYaw = 0, neckPitch = 0) {
//     const rig = meshGroup.userData.rig;
//     if (!rig) return;

//     // Neck / Head Free-Look articulation + subtle upper-torso shoulder twist
//     if (rig.head) {
//         rig.head.rotation.y = neckYaw * 0.75;
//         rig.head.rotation.x = -neckPitch * 0.65;
//     }
//     if (rig.chest) {
//         rig.chest.rotation.y = neckYaw * 0.25;
//     }

//     if (speed > 0.15) {
//         const freq = speed > 5.5 ? 14.0 : 10.0;
//         const swing = Math.sin(timeSec * freq) * 0.55;
//         rig.leftLeg.rotation.x = swing;
//         rig.rightLeg.rotation.x = -swing;
//         rig.leftArm.rotation.x = hasTorch ? 1.05 : -swing * 0.7;
//     } else {
//         rig.leftLeg.rotation.x *= 0.85;
//         rig.rightLeg.rotation.x *= 0.85;
//         rig.leftArm.rotation.x = hasTorch ? 1.05 : rig.leftArm.rotation.x * 0.85;
//     }

//     if (swingProgress > 0) {
//         const angle = swingProgress < 0.35
//             ? 0.9 + (swingProgress / 0.35) * 1.5
//             : 2.4 - ((swingProgress - 0.35) / 0.65) * 1.9;
//         rig.rightArm.rotation.x = angle;
//     } else if (heldType === 'crossbow') {
//         rig.rightArm.rotation.x = 1.15;
//     } else if (heldType === 'pickaxe') {
//         rig.rightArm.rotation.x = 0.75;
//     } else if (speed > 0.15) {
//         const freq = speed > 5.5 ? 14.0 : 10.0;
//         rig.rightArm.rotation.x = Math.sin(timeSec * freq) * 0.55 * 0.7;
//     } else {
//         rig.rightArm.rotation.x *= 0.85;
//     }
// }












///////////////////////////////////












// import * as THREE from 'three';

// export const RACE_PROFILES = {
//     humanoid: {
//         baseHeight: 1.80, shoulderW: 0.44, hipW: 0.34, torsoD: 0.22, headScale: 1.0, limbThick: 1.0,
//         variants: {
//             adult_male:   { scale: 1.00, shoulderMult: 1.08, hipMult: 0.95 },
//             adult_female: { scale: 0.94, shoulderMult: 0.88, hipMult: 1.08 },
//             child:        { scale: 0.68, shoulderMult: 0.85, hipMult: 0.90, headScale: 1.22 }

//         }
//     }
// };

// export function resolveArchetypeSpec(race = 'humanoid', bodyType = 'adult_male') {
//     const base = RACE_PROFILES[race] || RACE_PROFILES.humanoid;
//     const v = base.variants[bodyType] || base.variants.adult_male;
//     return {
//         height: base.baseHeight * v.scale,
//         shoulderW: base.shoulderW * v.scale * v.shoulderMult,
//         hipW: base.hipW * v.scale * v.hipMult,
//         torsoD: base.torsoD * v.scale,
//         headScale: base.headScale * (v.headScale || 1.0) * v.scale,
//         limbThick: base.limbThick * v.scale
//     };
// }

// export function createCharacterPrefab(race = 'humanoid', bodyType = 'adult_male', skinTone = '#d8a48f') {
//     const spec = resolveArchetypeSpec(race, bodyType);
//     const root = new THREE.Group();
//     const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, flatShading: true, roughness: 0.75 });
//     const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e2229, flatShading: true });

//     const legH = spec.height * 0.46;
//     const torsoH = spec.height * 0.32;
//     const headSize = 0.25 * spec.headScale;
//     const armH = spec.height * 0.34;

//     const pelvis = new THREE.Mesh(new THREE.BoxGeometry(spec.hipW, torsoH * 0.35, spec.torsoD), skinMat);
//     pelvis.position.y = legH + torsoH * 0.17;
//     root.add(pelvis);

//     const legW = 0.14 * spec.limbThick;
//     const legGeom = new THREE.BoxGeometry(legW, legH, legW * 1.1);
//     const leftLeg = new THREE.Mesh(legGeom, skinMat);
//     leftLeg.position.set(-spec.hipW * 0.28, legH * 0.5, 0);
//     const rightLeg = new THREE.Mesh(legGeom, skinMat);
//     rightLeg.position.set(spec.hipW * 0.28, legH * 0.5, 0);
//     root.add(leftLeg, rightLeg);

//     const chest = new THREE.Mesh(new THREE.BoxGeometry(spec.shoulderW, torsoH * 0.65, spec.torsoD * 1.05), skinMat);
//     chest.position.y = legH + torsoH * 0.67;
//     root.add(chest);

//     const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize * 1.08, headSize), skinMat);
//     head.position.y = legH + torsoH + headSize * 0.62;
//     const brow = new THREE.Mesh(new THREE.BoxGeometry(headSize * 0.72, headSize * 0.16, 0.03), eyeMat);
//     brow.position.set(0, headSize * 0.12, -headSize * 0.5);
//     head.add(brow);
//     root.add(head);

//     const armW = 0.11 * spec.limbThick;
//     const armGeom = new THREE.BoxGeometry(armW, armH, armW);
//     const shoulderX = spec.shoulderW * 0.5 + armW * 0.6;
//     const shoulderY = legH + torsoH - armH * 0.45;

//     const leftArm = new THREE.Mesh(armGeom, skinMat);
//     leftArm.position.set(-shoulderX, shoulderY, 0);
//     const rightArm = new THREE.Mesh(armGeom, skinMat);
//     rightArm.position.set(shoulderX, shoulderY, 0);

//     const rightHandSocket = new THREE.Group();
//     rightHandSocket.name = 'rightHandSocket';
//     rightHandSocket.position.set(0, -armH * 0.45, -0.05);
//     rightArm.add(rightHandSocket);

//     root.add(leftArm, rightArm);
//     root.userData.rig = { leftLeg, rightLeg, leftArm, rightArm, head, rightHandSocket };
//     return root;
// }

// /**
//  * Procedural 1:1 metric Crossbow (~0.85m long, 0.75m prod span), oriented along -Z North.
//  */
// export function createCrossbowPrefab() {
//     const group = new THREE.Group();
//     const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4528, flatShading: true, roughness: 0.8 });
//     const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, flatShading: true, metalness: 0.6, roughness: 0.4 });
//     const stringMat = new THREE.LineBasicMaterial({ color: 0xe6dcc8 });

//     // Wooden stock & flight groove (-Z forward)
//     const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 0.82), woodMat);
//     stock.position.set(0, 0.05, -0.15);
//     group.add(stock);

//     // Steel prod (curved bow arms at front -Z)
//     const leftLimb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.04), steelMat);
//     leftLimb.position.set(-0.19, 0.08, -0.52);
//     leftLimb.rotation.y = 0.22;

//     const rightLimb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.04), steelMat);
//     rightLimb.position.set(0.19, 0.08, -0.52);
//     rightLimb.rotation.y = -0.22;
//     group.add(leftLimb, rightLimb);

//     // Drawn bowstring
//     const stringGeom = new THREE.BufferGeometry().setFromPoints([
//         new THREE.Vector3(-0.37, 0.08, -0.48),
//         new THREE.Vector3(0, 0.08, -0.12),
//         new THREE.Vector3(0.37, 0.08, -0.48)
//     ]);
//     group.add(new THREE.Line(stringGeom, stringMat));

//     return group;
// }

// export function animateCharacterPrefab(meshGroup, speed, timeSec, heldType = null, swingProgress = 0) {
//     const rig = meshGroup.userData.rig;
//     if (!rig) return;

//     // Legs & Left Arm walk cycle
//     if (speed > 0.15) {
//         const freq = speed > 5.5 ? 14.0 : 10.0;
//         const swing = Math.sin(timeSec * freq) * 0.55;
//         rig.leftLeg.rotation.x = swing;
//         rig.rightLeg.rotation.x = -swing;
//         rig.leftArm.rotation.x = -swing * 0.7;
//     } else {
//         rig.leftLeg.rotation.x *= 0.85;
//         rig.rightLeg.rotation.x *= 0.85;
//         rig.leftArm.rotation.x *= 0.85;
//     }

//     // Right Arm pose based on equipped item & active swing
//     if (swingProgress > 0) {
//         // Wind up high (+2.4 rad) during first 35% of swing, then chop downward to +0.5 rad
//         const angle = swingProgress < 0.35
//             ? 0.9 + (swingProgress / 0.35) * 1.5
//             : 2.4 - ((swingProgress - 0.35) / 0.65) * 1.9;
//         rig.rightArm.rotation.x = angle;
//     } else if (heldType === 'crossbow') {
//         rig.rightArm.rotation.x = 1.15;
//     } else if (heldType === 'pickaxe') {
//         rig.rightArm.rotation.x = 0.75; // Ready carry angle
//     } else if (speed > 0.15) {
//         const freq = speed > 5.5 ? 14.0 : 10.0;
//         rig.rightArm.rotation.x = Math.sin(timeSec * freq) * 0.55 * 0.7;
//     } else {
//         rig.rightArm.rotation.x *= 0.85;
//     }
// }


// // Add to static/js/app/prefabFactoryClient.js
// export function createTreeGeometries() {
//     // 1. Tapered low-poly trunk (0m -> 3.2m height)
//     const trunkGeom = new THREE.CylinderGeometry(0.18, 0.34, 3.2, 6);
//     trunkGeom.translate(0, 1.6, 0);

//     // 2. Layered low-poly pine/fir canopy (2.4m -> 7.2m height)
//     const lowerCone = new THREE.ConeGeometry(1.75, 2.8, 7);
//     lowerCone.translate(0, 3.6, 0);
//     const upperCone = new THREE.ConeGeometry(1.25, 2.6, 7);
//     upperCone.translate(0, 5.4, 0);

//     // Merge two cones into one single canopy BufferGeometry for 1-draw-call instancing
//     const canopyGeom = mergeSimpleGeometries([lowerCone, upperCone]);
//     return {
//         trunkGeom,
//         trunkMat: new THREE.MeshStandardMaterial({ color: 0x5c3d28, flatShading: true, roughness: 0.9 }),
//         canopyGeom,
//         canopyMat: new THREE.MeshStandardMaterial({ color: 0x2d4c2b, flatShading: true, roughness: 0.85 })
//     };
// }




// function mergeSimpleGeometries(geoms) {
//     const nonIndexed = geoms.map(g => g.index ? g.toNonIndexed() : g);
//     let totalVerts = 0;
//     for (const g of nonIndexed) totalVerts += g.attributes.position.count;

//     const positions = new Float32Array(totalVerts * 3);
//     const normals = new Float32Array(totalVerts * 3);
//     let offset = 0;

//     for (const g of nonIndexed) {
//         positions.set(g.attributes.position.array, offset * 3);
//         normals.set(g.attributes.normal.array, offset * 3);
//         offset += g.attributes.position.count;
//         g.dispose();
//     }

//     const merged = new THREE.BufferGeometry();
//     merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
//     merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
//     return merged;
// }



// // Add to static/js/app/prefabFactoryClient.js

// export function createRockAsset() {
//     const geometry = new THREE.DodecahedronGeometry(0.65, 0);
//     geometry.scale(1.15, 0.72, 0.95);
//     geometry.translate(0, 0.28, 0);
//     const material = new THREE.MeshStandardMaterial({
//         color: 0x6c727a,
//         flatShading: true,
//         roughness: 0.92
//     });
//     return { geometry, material };
// }

// export function createBushAsset() {
//     const lower = new THREE.IcosahedronGeometry(0.55, 0);
//     lower.translate(0, 0.36, 0);
//     const upper = new THREE.IcosahedronGeometry(0.38, 0);
//     upper.translate(0.18, 0.62, 0.12);

//     const geometry = mergeSimpleGeometries([lower, upper]);
//     const material = new THREE.MeshStandardMaterial({
//         color: 0x3a6332,
//         flatShading: true,
//         roughness: 0.85
//     });
//     return { geometry, material };
// }

// export function createPickaxePrefab() {
//     const group = new THREE.Group();
//     const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4528, flatShading: true, roughness: 0.85 });
//     const ironMat = new THREE.MeshStandardMaterial({ color: 0x4b525c, flatShading: true, metalness: 0.65, roughness: 0.45 });

//     // Wooden handle (0.95m along Y when standing, rotates forward in hand socket)
//     const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.95, 6), woodMat);
//     handle.position.set(0, 0.45, 0);
//     group.add(handle);

//     // Iron socket collar near top of haft
//     const collar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.08), ironMat);
//     collar.position.set(0, 0.84, 0);
//     group.add(collar);

//     // Curved double-ended pick head pointing forward (-Z) and back (+Z)
//     const frontPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.28, 4), ironMat);
//     frontPick.rotation.x = -Math.PI / 2 - 0.18;
//     frontPick.position.set(0, 0.82, -0.15);

//     const backPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.26, 4), ironMat);
//     backPick.rotation.x = Math.PI / 2 + 0.18;
//     backPick.position.set(0, 0.82, 0.14);

//     group.add(frontPick, backPick);
//     return group;
// }