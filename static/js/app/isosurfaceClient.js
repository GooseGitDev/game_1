import * as THREE from 'three';

const CUBE_EDGES = new Uint8Array([
    0, 1,  1, 3,  3, 2,  2, 0,
    4, 5,  5, 7,  7, 6,  6, 4,
    0, 4,  1, 5,  2, 6,  3, 7
]);

const CORNER_OFFSETS = new Uint8Array([
    0, 0, 0,  1, 0, 0,  0, 1, 0,  1, 1, 0,
    0, 0, 1,  1, 0, 1,  0, 1, 1,  1, 1, 1
]);

export function buildSurfaceNetsGeometry(size, voxelSize, originX, originY, originZ, densityFn) {
    const dim = Math.floor(size / voxelSize);
    const gridDim = dim + 1;
    const strideY = gridDim;
    const strideZ = gridDim * gridDim;

    const field = new Float32Array(gridDim * gridDim * gridDim);
    for (let z = 0; z < gridDim; z++) {
        const wz = originZ + z * voxelSize;
        for (let y = 0; y < gridDim; y++) {
            const wy = originY + y * voxelSize;
            for (let x = 0; x < gridDim; x++) {
                const wx = originX + x * voxelSize;
                field[x + y * strideY + z * strideZ] = densityFn(wx, wy, wz);
            }
        }
    }

    const cellVertIndex = new Int32Array(dim * dim * dim).fill(-1);
    const positions = [];
    const corners = new Float32Array(8);

    for (let z = 0; z < dim; z++) {
        for (let y = 0; y < dim; y++) {
            for (let x = 0; x < dim; x++) {
                let mask = 0;
                for (let c = 0; c < 8; c++) {
                    const ox = CORNER_OFFSETS[c * 3];
                    const oy = CORNER_OFFSETS[c * 3 + 1];
                    const oz = CORNER_OFFSETS[c * 3 + 2];
                    const d = field[(x + ox) + (y + oy) * strideY + (z + oz) * strideZ];
                    corners[c] = d;
                    if (d < 0) mask |= (1 << c);
                }
                if (mask === 0 || mask === 255) continue;

                let vx = 0, vy = 0, vz = 0, edgeHits = 0;
                for (let e = 0; e < 12; e++) {
                    const c0 = CUBE_EDGES[e * 2];
                    const c1 = CUBE_EDGES[e * 2 + 1];
                    const d0 = corners[c0], d1 = corners[c1];
                    if ((d0 < 0) === (d1 < 0)) continue;

                    const t = d0 / (d0 - d1);
                    const x0 = CORNER_OFFSETS[c0 * 3], y0 = CORNER_OFFSETS[c0 * 3 + 1], z0 = CORNER_OFFSETS[c0 * 3 + 2];
                    const x1 = CORNER_OFFSETS[c1 * 3], y1 = CORNER_OFFSETS[c1 * 3 + 1], z1 = CORNER_OFFSETS[c1 * 3 + 2];
                    vx += x0 + t * (x1 - x0);
                    vy += y0 + t * (y1 - y0);
                    vz += z0 + t * (z1 - z0);
                    edgeHits++;
                }

                const inv = 1.0 / edgeHits;
                const vertIdx = positions.length / 3;
                cellVertIndex[x + y * dim + z * dim * dim] = vertIdx;
                positions.push(
                    originX + (x + vx * inv) * voxelSize,
                    originY + (y + vy * inv) * voxelSize,
                    originZ + (z + vz * inv) * voxelSize
                );
            }
        }
    }

    if (positions.length === 0) return null;

    const indices = [];
    const idxAt = (cx, cy, cz) => cellVertIndex[cx + cy * dim + cz * dim * dim];

    for (let z = 1; z < dim; z++) {
        for (let y = 1; y < dim; y++) {
            for (let x = 1; x < dim; x++) {
                const d0 = field[x + y * strideY + z * strideZ];

                if (x < dim - 1) {
                    const dx = field[(x + 1) + y * strideY + z * strideZ];
                    if ((d0 < 0) !== (dx < 0)) {
                        const v0 = idxAt(x, y - 1, z - 1), v1 = idxAt(x, y, z - 1);
                        const v2 = idxAt(x, y, z),         v3 = idxAt(x, y - 1, z);
                        if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
                            if (d0 < 0) indices.push(v0, v1, v2, v0, v2, v3);
                            else        indices.push(v0, v2, v1, v0, v3, v2);
                        }
                    }
                }

                if (y < dim - 1) {
                    const dy = field[x + (y + 1) * strideY + z * strideZ];
                    if ((d0 < 0) !== (dy < 0)) {
                        const v0 = idxAt(x - 1, y, z - 1), v1 = idxAt(x - 1, y, z);
                        const v2 = idxAt(x, y, z),         v3 = idxAt(x, y, z - 1);
                        if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
                            if (d0 < 0) indices.push(v0, v1, v2, v0, v2, v3);
                            else        indices.push(v0, v2, v1, v0, v3, v2);
                        }
                    }
                }

                if (z < dim - 1) {
                    const dz = field[x + y * strideY + (z + 1) * strideZ];
                    if ((d0 < 0) !== (dz < 0)) {
                        const v0 = idxAt(x - 1, y - 1, z), v1 = idxAt(x, y - 1, z);
                        const v2 = idxAt(x, y, z),         v3 = idxAt(x - 1, y, z);
                        if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
                            if (d0 < 0) indices.push(v0, v1, v2, v0, v2, v3);
                            else        indices.push(v0, v2, v1, v0, v3, v2);
                        }
                    }
                }
            }
        }
    }

    if (indices.length === 0) return null;

    const indexedGeom = new THREE.BufferGeometry();
    indexedGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    indexedGeom.setIndex(indices);

    // Convert to non-indexed so every triangle gets its own face normal & consistent planar UVs (zero stretching!)
    const geom = indexedGeom.toNonIndexed();
    indexedGeom.dispose();
    geom.computeVertexNormals();

    const posAttr = geom.attributes.position;
    const uvs = new Float32Array(posAttr.count * 2);
    const texScale = 0.35; // 1 texture repeat per ~2.85 meters

    for (let i = 0; i < posAttr.count; i += 3) {
        const x0 = posAttr.getX(i),     y0 = posAttr.getY(i),     z0 = posAttr.getZ(i);
        const x1 = posAttr.getX(i + 1), y1 = posAttr.getY(i + 1), z1 = posAttr.getZ(i + 1);
        const x2 = posAttr.getX(i + 2), y2 = posAttr.getY(i + 2), z2 = posAttr.getZ(i + 2);

        // Compute true face normal for this single triangle
        const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
        const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
        const fnx = Math.abs(uy * vz - uz * vy);
        const fny = Math.abs(uz * vx - ux * vz);
        const fnz = Math.abs(ux * vy - uy * vx);

        // Project all 3 vertices onto the SAME dominant axis so UVs never stretch across edges
        for (let k = 0; k < 3; k++) {
            const px = posAttr.getX(i + k);
            const py = posAttr.getY(i + k);
            const pz = posAttr.getZ(i + k);
            const uvIdx = (i + k) * 2;
            if (fny >= fnx && fny >= fnz) {
                uvs[uvIdx] = px * texScale;
                uvs[uvIdx + 1] = pz * texScale;
            } else if (fnx >= fny && fnx >= fnz) {
                uvs[uvIdx] = pz * texScale;
                uvs[uvIdx + 1] = py * texScale;
            } else {
                uvs[uvIdx] = px * texScale;
                uvs[uvIdx + 1] = py * texScale;
            }
        }
    }

    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geom;
}
























// import * as THREE from 'three';

// const CUBE_EDGES = new Uint8Array([
//     0, 1,  1, 3,  3, 2,  2, 0,
//     4, 5,  5, 7,  7, 6,  6, 4,
//     0, 4,  1, 5,  2, 6,  3, 7
// ]);

// const CORNER_OFFSETS = new Uint8Array([
//     0, 0, 0,  1, 0, 0,  0, 1, 0,  1, 1, 0,
//     0, 0, 1,  1, 0, 1,  0, 1, 1,  1, 1, 1
// ]);


// /**
//  * Generates a smooth low-poly Surface Nets BufferGeometry from a 3D scalar density function.
//  * density < 0 = solid, density >= 0 = air.
//  */
// export function buildSurfaceNetsGeometry(size, voxelSize, originX, originY, originZ, densityFn) {
//     const dim = Math.floor(size / voxelSize);
//     const gridDim = dim + 1;
//     const strideY = gridDim;
//     const strideZ = gridDim * gridDim;

//     // 1. Sample 3D density field across (dim + 1)^3 grid points
//     const field = new Float32Array(gridDim * gridDim * gridDim);
//     for (let z = 0; z < gridDim; z++) {
//         const wz = originZ + z * voxelSize;
//         for (let y = 0; y < gridDim; y++) {
//             const wy = originY + y * voxelSize;
//             for (let x = 0; x < gridDim; x++) {
//                 const wx = originX + x * voxelSize;
//                 field[x + y * strideY + z * strideZ] = densityFn(wx, wy, wz);
//             }
//         }
//     }

//     // 2. Place one surface vertex inside each active cell where density crosses 0
//     const cellVertIndex = new Int32Array(dim * dim * dim).fill(-1);
//     const positions = [];
//     const corners = new Float32Array(8);

//     for (let z = 0; z < dim; z++) {
//         for (let y = 0; y < dim; y++) {
//             for (let x = 0; x < dim; x++) {
//                 let mask = 0;
//                 for (let c = 0; c < 8; c++) {
//                     const ox = CORNER_OFFSETS[c * 3];
//                     const oy = CORNER_OFFSETS[c * 3 + 1];
//                     const oz = CORNER_OFFSETS[c * 3 + 2];
//                     const d = field[(x + ox) + (y + oy) * strideY + (z + oz) * strideZ];
//                     corners[c] = d;
//                     if (d < 0) mask |= (1 << c);
//                 }
//                 if (mask === 0 || mask === 255) continue;

//                 // Average zero-crossing points along the 12 cell edges
//                 let vx = 0, vy = 0, vz = 0, edgeHits = 0;
//                 for (let e = 0; e < 12; e++) {
//                     const c0 = CUBE_EDGES[e * 2];
//                     const c1 = CUBE_EDGES[e * 2 + 1];
//                     const d0 = corners[c0], d1 = corners[c1];
//                     if ((d0 < 0) === (d1 < 0)) continue;

//                     const t = d0 / (d0 - d1);
//                     const x0 = CORNER_OFFSETS[c0 * 3], y0 = CORNER_OFFSETS[c0 * 3 + 1], z0 = CORNER_OFFSETS[c0 * 3 + 2];
//                     const x1 = CORNER_OFFSETS[c1 * 3], y1 = CORNER_OFFSETS[c1 * 3 + 1], z1 = CORNER_OFFSETS[c1 * 3 + 2];
//                     vx += x0 + t * (x1 - x0);
//                     vy += y0 + t * (y1 - y0);
//                     vz += z0 + t * (z1 - z0);
//                     edgeHits++;
//                 }


//                 const inv = 1.0 / edgeHits;
//                 const vertIdx = positions.length / 3;
//                 cellVertIndex[x + y * dim + z * dim * dim] = vertIdx;
//                 positions.push(
//                     originX + (x + vx * inv) * voxelSize,
//                     originY + (y + vy * inv) * voxelSize,
//                     originZ + (z + vz * inv) * voxelSize
//                 );
//             }
//         }
//     }

//     if (positions.length === 0) return null;

//     // 3. Emit quads across all interior & boundary-overlap edges that cross the isosurface
//     const indices = [];
//     const idxAt = (cx, cy, cz) => cellVertIndex[cx + cy * dim + cz * dim * dim];

//     for (let z = 1; z < dim; z++) {
//         for (let y = 1; y < dim; y++) {
//             for (let x = 1; x < dim; x++) {
//                 const d0 = field[x + y * strideY + z * strideZ];

//                 // X-axis edge (connects cells around y-1..y, z-1..z)
//                 if (x < dim - 1) {
//                     const dx = field[(x + 1) + y * strideY + z * strideZ];
//                     if ((d0 < 0) !== (dx < 0)) {
//                         const v0 = idxAt(x, y - 1, z - 1), v1 = idxAt(x, y, z - 1);
//                         const v2 = idxAt(x, y, z),         v3 = idxAt(x, y - 1, z);
//                         if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
//                             if (d0 < 0) indices.push(v0, v1, v2, v0, v2, v3);
//                             else        indices.push(v0, v2, v1, v0, v3, v2);
//                         }
//                     }
//                 }

//                 // Y-axis edge (connects cells around x-1..x, z-1..z)
//                 if (y < dim - 1) {
//                     const dy = field[x + (y + 1) * strideY + z * strideZ];
//                     if ((d0 < 0) !== (dy < 0)) {
//                         const v0 = idxAt(x - 1, y, z - 1), v1 = idxAt(x - 1, y, z);
//                         const v2 = idxAt(x, y, z),         v3 = idxAt(x, y, z - 1);
//                         if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
//                             if (d0 < 0) indices.push(v0, v1, v2, v0, v2, v3);
//                             else        indices.push(v0, v2, v1, v0, v3, v2);
//                         }
//                     }
//                 }

//                 // Z-axis edge (connects cells around x-1..x, y-1..y)
//                 if (z < dim - 1) {
//                     const dz = field[x + y * strideY + (z + 1) * strideZ];
//                     if ((d0 < 0) !== (dz < 0)) {
//                         const v0 = idxAt(x - 1, y - 1, z), v1 = idxAt(x, y - 1, z);
//                         const v2 = idxAt(x, y, z),         v3 = idxAt(x - 1, y, z);
//                         if (v0 >= 0 && v1 >= 0 && v2 >= 0 && v3 >= 0) {
//                             if (d0 < 0) indices.push(v0, v1, v2, v0, v2, v3);
//                             else        indices.push(v0, v2, v1, v0, v3, v2);
//                         }
//                     }
//                 }
//             }
//         }
//     }


//     if (indices.length === 0) return null;

//     const geom = new THREE.BufferGeometry();
//     geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
//     geom.setIndex(indices);
//     geom.computeVertexNormals();

//     // Generate box-projected world UVs from vertex positions & normals so textures never stretch on steep walls
//     const posAttr = geom.attributes.position;
//     const normAttr = geom.attributes.normal;
//     const uvs = new Float32Array(posAttr.count * 2);
//     const texScale = 0.35; // 1 texture tile per ~2.8 meters
//     for (let i = 0; i < posAttr.count; i++) {
//         const px = posAttr.getX(i), py = posAttr.getY(i), pz = posAttr.getZ(i);
//         const nx = Math.abs(normAttr.getX(i)), ny = Math.abs(normAttr.getY(i)), nz = Math.abs(normAttr.getZ(i));
//         if (ny >= nx && ny >= nz) {
//             uvs[i * 2] = px * texScale;
//             uvs[i * 2 + 1] = pz * texScale;
//         } else if (nx >= ny && nx >= nz) {
//             uvs[i * 2] = pz * texScale;
//             uvs[i * 2 + 1] = py * texScale;
//         } else {
//             uvs[i * 2] = px * texScale;
//             uvs[i * 2 + 1] = py * texScale;
//         }
//     }
//     geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

//     return geom;
// }
