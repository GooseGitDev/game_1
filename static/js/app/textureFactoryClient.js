import * as THREE from 'three';

const textureCache = new Map();

function hash2D(x, y, seed = 1337) {
    let h = Math.imul(x ^ seed, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * Generates and caches deterministic procedural textures (DataTexture) in memory.
 * Types: 'bark' | 'foliage' | 'rock' | 'wood' | 'terrain_grass' | 'terrain_stone' | 'cloth'
 */
export function getProceduralTexture(type, size = 64, repeatX = 1, repeatY = 1) {
    const key = `${type}:${size}:${repeatX}:${repeatY}`;
    if (textureCache.has(key)) return textureCache.get(key);

    const data = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const n1 = hash2D(x, y, 101);
            const n2 = hash2D(Math.floor(x / 2), Math.floor(y / 2), 202);
            let r = 128, g = 128, b = 128;

            if (type === 'bark') {
                // Vertical furrowed wood bark ridges
                const furrow = Math.sin((x / size) * Math.PI * 10 + n2 * 1.5) * 0.5 + 0.5;
                const grain = n1 * 0.25 + furrow * 0.75;
                r = 68 + grain * 42;
                g = 44 + grain * 28;
                b = 28 + grain * 18;
            } else if (type === 'foliage') {
                // Clustered pine needle / leaf speckles
                const cluster = n2 * 0.65 + n1 * 0.35;
                r = 32 + cluster * 28;
                g = 58 + cluster * 46;
                b = 30 + cluster * 24;
            } else if (type === 'rock' || type === 'terrain_stone') {
                // Craggy granite speckles & mineral flecks
                const speck = n1 > 0.86 ? 35 : (n1 < 0.14 ? -28 : 0);
                const base = 78 + n2 * 36 + speck;
                r = base;
                g = base + 3;
                b = base + 8;
            } else if (type === 'terrain_grass') {
                // Earthy moss, grass blades & soil variation
                const patch = Math.sin(x * 0.25) * Math.cos(y * 0.25) * 0.5 + 0.5;
                const mix = patch * 0.5 + n2 * 0.35 + n1 * 0.15;
                r = 46 + mix * 30;
                g = 68 + mix * 42;
                b = 42 + mix * 22;
            } else if (type === 'wood') {
                // Smooth plank / haft wood grain
                const streak = Math.sin((y / size) * Math.PI * 14 + n1 * 0.8) * 0.5 + 0.5;
                r = 95 + streak * 32;
                g = 58 + streak * 22;
                b = 34 + streak * 14;
            } else if (type === 'cloth') {
                // Subtle cross-weave fabric for humanoid tunics
                const weave = ((x + y) % 2 === 0 ? 10 : -10) + (n1 - 0.5) * 14;
                r = 215 + weave;
                g = 210 + weave;
                b = 205 + weave;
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
    // NearestFilter gives crisp Morrowind/Daggerfall retro texel detail; use LinearFilter for softer look
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    textureCache.set(key, tex);
    return tex;
}