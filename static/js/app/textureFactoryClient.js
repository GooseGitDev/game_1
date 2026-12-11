import * as THREE from 'three';

const textureCache = new Map();

function hash2D(ix, iy, period, seed) {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    let h = Math.imul(wx ^ seed, 0x27d4eb2d) ^ Math.imul(wy, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function tileNoise(u, v, freq, seed) {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const n00 = hash2D(ix, iy, freq, seed);
    const n10 = hash2D(ix + 1, iy, freq, seed);
    const n01 = hash2D(ix, iy + 1, freq, seed);
    const n11 = hash2D(ix + 1, iy + 1, freq, seed);

    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
}

function fbmTile(u, v, baseFreq, seed) {
    return (
        tileNoise(u, v, baseFreq, seed) * 0.55 +
        tileNoise(u, v, baseFreq * 2, seed + 31) * 0.30 +
        tileNoise(u, v, baseFreq * 4, seed + 73) * 0.15
    );
}

export function getProceduralTexture(type, size = 64, repeatX = 1, repeatY = 1) {
    const key = `${type}:${size}:${repeatX}:${repeatY}`;
    if (textureCache.has(key)) return textureCache.get(key);

    const data = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const idx = (y * size + x) * 4;
            let r = 128, g = 128, b = 128;

            if (type === 'bark') {
                const warp = tileNoise(u, v, 4, 11) * 0.12;
                const ridge = Math.sin((u + warp) * Math.PI * 16) * 0.5 + 0.5;
                const detail = fbmTile(u, v, 8, 17);
                const val = ridge * 0.6 + detail * 0.4;
                r = 62 + val * 44;
                g = 40 + val * 28;
                b = 25 + val * 18;
            } else if (type === 'foliage') {
                const clumping = fbmTile(u, v, 6, 41);
                const needles = tileNoise(u, v, 16, 53);
                const val = clumping * 0.7 + needles * 0.3;
                r = 28 + val * 30;
                g = 56 + val * 48;
                b = 26 + val * 24;
            } else if (type === 'rock' || type === 'terrain_stone') {
                const warp = fbmTile(u, v, 4, 61) * 0.25;
                const strata = Math.sin((v + warp) * Math.PI * 8) * 0.5 + 0.5;
                const grain = fbmTile(u, v, 10, 67);
                const crack = Math.abs(tileNoise(u, v, 6, 79) - 0.5) < 0.035 ? -24 : 0;
                const base = 74 + strata * 22 + grain * 26 + crack;
                r = base;
                g = base + 3;
                b = base + 7;
            } else if (type === 'terrain_grass') {
                const moss = fbmTile(u, v, 4, 83);
                const blades = tileNoise(u, v, 14, 89);
                const val = moss * 0.72 + blades * 0.28;
                r = 44 + val * 32;
                g = 68 + val * 44;
                b = 38 + val * 20;
            } else if (type === 'wood') {
                const warp = tileNoise(u, v, 4, 97) * 0.08;
                const ring = Math.sin((v + warp) * Math.PI * 10) * 0.5 + 0.5;
                const grain = fbmTile(u, v, 8, 103);
                const val = ring * 0.55 + grain * 0.45;
                r = 92 + val * 36;
                g = 56 + val * 24;
                b = 32 + val * 14;
            } else if (type === 'cloth') {
                const weave = (((x >> 1) + (y >> 1)) % 2 === 0 ? 7 : -7);
                const fold = fbmTile(u, v, 4, 113) * 18;
                r = 212 + weave + fold;
                g = 208 + weave + fold;
                b = 204 + weave + fold;
            } else if (type === 'water') {
                const wave1 = Math.sin((u * 6 + tileNoise(u, v, 4, 131) * 0.4) * Math.PI * 2) * 0.5 + 0.5;
                const wave2 = Math.cos((v * 6 + tileNoise(u, v, 4, 139) * 0.4) * Math.PI * 2) * 0.5 + 0.5;
                const caustic = wave1 * 0.5 + wave2 * 0.5;
                r = 24 + caustic * 35;
                g = 96 + caustic * 62;
                b = 148 + caustic * 78;
            }

            data[idx] = Math.max(0, Math.min(255, r));
            data[idx + 1] = Math.max(0, Math.min(255, g));
            data[idx + 2] = Math.max(0, Math.min(255, b));
            data[idx + 3] = 255;
        }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    textureCache.set(key, tex);
    return tex;
}










// import * as THREE from 'three';

// const textureCache = new Map();

// function hash2D(ix, iy, period, seed) {
//     const wx = ((ix % period) + period) % period;
//     const wy = ((iy % period) + period) % period;
//     let h = Math.imul(wx ^ seed, 0x27d4eb2d) ^ Math.imul(wy, 0x165667b1);
//     h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
//     return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
// }

// /**
//  * Tileable smooth bilinear value noise on [0..1) so textures wrap seamlessly with zero static.
//  */
// function tileNoise(u, v, freq, seed) {
//     const x = u * freq;
//     const y = v * freq;
//     const ix = Math.floor(x);
//     const iy = Math.floor(y);
//     const fx = x - ix;
//     const fy = y - iy;
//     const sx = fx * fx * (3 - 2 * fx);
//     const sy = fy * fy * (3 - 2 * fy);

//     const n00 = hash2D(ix, iy, freq, seed);
//     const n10 = hash2D(ix + 1, iy, freq, seed);
//     const n01 = hash2D(ix, iy + 1, freq, seed);
//     const n11 = hash2D(ix + 1, iy + 1, freq, seed);

//     const nx0 = n00 + (n10 - n00) * sx;
//     const nx1 = n01 + (n11 - n01) * sx;
//     return nx0 + (nx1 - nx0) * sy;
// }

// function fbmTile(u, v, baseFreq, seed) {
//     return (
//         tileNoise(u, v, baseFreq, seed) * 0.55 +
//         tileNoise(u, v, baseFreq * 2, seed + 31) * 0.30 +
//         tileNoise(u, v, baseFreq * 4, seed + 73) * 0.15
//     );
// }

// export function getProceduralTexture(type, size = 64, repeatX = 1, repeatY = 1) {
//     const key = `${type}:${size}:${repeatX}:${repeatY}`;
//     if (textureCache.has(key)) return textureCache.get(key);

//     const data = new Uint8Array(size * size * 4);

//     for (let y = 0; y < size; y++) {
//         const v = y / size;
//         for (let x = 0; x < size; x++) {
//             const u = x / size;
//             const idx = (y * size + x) * 4;
//             let r = 128, g = 128, b = 128;

//             if (type === 'bark') {
//                 const warp = tileNoise(u, v, 4, 11) * 0.12;
//                 const ridge = Math.sin((u + warp) * Math.PI * 16) * 0.5 + 0.5;
//                 const detail = fbmTile(u, v, 8, 17);
//                 const val = ridge * 0.6 + detail * 0.4;
//                 r = 62 + val * 44;
//                 g = 40 + val * 28;
//                 b = 25 + val * 18;
//             } else if (type === 'foliage') {
//                 const clumping = fbmTile(u, v, 6, 41);
//                 const needles = tileNoise(u, v, 16, 53);
//                 const val = clumping * 0.7 + needles * 0.3;
//                 r = 28 + val * 30;
//                 g = 56 + val * 48;
//                 b = 26 + val * 24;
//             } else if (type === 'rock' || type === 'terrain_stone') {
//                 // Layered sedimentary rock strata + natural fracture crevices
//                 const warp = fbmTile(u, v, 4, 61) * 0.25;
//                 const strata = Math.sin((v + warp) * Math.PI * 8) * 0.5 + 0.5;
//                 const grain = fbmTile(u, v, 10, 67);
//                 const crack = Math.abs(tileNoise(u, v, 6, 79) - 0.5) < 0.035 ? -24 : 0;
//                 const base = 74 + strata * 22 + grain * 26 + crack;
//                 r = base;
//                 g = base + 3;
//                 b = base + 7;
//             } else if (type === 'terrain_grass') {
//                 // Soft mossy grass patches & rich soil variation
//                 const moss = fbmTile(u, v, 4, 83);
//                 const blades = tileNoise(u, v, 14, 89);
//                 const val = moss * 0.72 + blades * 0.28;
//                 r = 44 + val * 32;
//                 g = 68 + val * 44;
//                 b = 38 + val * 20;
//             } else if (type === 'wood') {
//                 const warp = tileNoise(u, v, 4, 97) * 0.08;
//                 const ring = Math.sin((v + warp) * Math.PI * 10) * 0.5 + 0.5;
//                 const grain = fbmTile(u, v, 8, 103);
//                 const val = ring * 0.55 + grain * 0.45;
//                 r = 92 + val * 36;
//                 g = 56 + val * 24;
//                 b = 32 + val * 14;
//             } else if (type === 'cloth') {
//                 const weave = (((x >> 1) + (y >> 1)) % 2 === 0 ? 7 : -7);
//                 const fold = fbmTile(u, v, 4, 113) * 18;
//                 r = 212 + weave + fold;
//                 g = 208 + weave + fold;
//                 b = 204 + weave + fold;
//             }

//             data[idx] = Math.max(0, Math.min(255, r));
//             data[idx + 1] = Math.max(0, Math.min(255, g));
//             data[idx + 2] = Math.max(0, Math.min(255, b));
//             data[idx + 3] = 255;
//         }
//     }

//     const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
//     tex.wrapS = THREE.RepeatWrapping;
//     tex.wrapT = THREE.RepeatWrapping;
//     tex.repeat.set(repeatX, repeatY);
//     tex.magFilter = THREE.LinearFilter;
//     tex.minFilter = THREE.LinearMipmapLinearFilter;
//     tex.generateMipmaps = true;
//     tex.colorSpace = THREE.SRGBColorSpace;
//     tex.needsUpdate = true;

//     textureCache.set(key, tex);
//     return tex;
// }