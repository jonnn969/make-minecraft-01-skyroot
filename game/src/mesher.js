// Turns the voxel grid into triangles. One unit-cube face table, six shades so the
// geometry reads as lit even before the shader touches it, and a per-cell grain so a big
// stone wall is not one flat colour. Solid faces and see-through faces go into separate
// index ranges so the renderer can draw water (and the portal) last and blended.

import { BLOCKS, isTransparent } from './blocks.js';

// Corners are counter-clockwise seen from outside the cube, two triangles each.
const FACES = [
  { normal: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { normal: [-1, 0, 0], shade: 0.56, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { normal: [0, 1, 0], shade: 1.16, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { normal: [0, -1, 0], shade: 0.4, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { normal: [0, 0, 1], shade: 0.96, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, 0, -1], shade: 0.66, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

// Cheap stable hash of a cell, used for the grain that keeps large surfaces alive.
function cellHash(x, y, z) {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function buildMesh(world) {
  const positions = [];
  const normals = [];
  const colors = [];
  const emissive = [];
  const solidIndices = [];
  const waterIndices = [];

  const { width, height, depth } = world;

  for (let y = 0; y < height; y++) {
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const id = world.store[(y * depth + z) * width + x];
        if (id === 0) continue;
        const block = BLOCKS[id];
        if (!block) continue;
        const transparent = isTransparent(id);
        const grain = 0.92 + cellHash(x, y, z) * 0.16;

        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f];
          const nx = x + face.normal[0];
          const ny = y + face.normal[1];
          const nz = z + face.normal[2];
          if (world.isOpaque(nx, ny, nz)) continue;
          // Two panes of the same water don't need the wall between them.
          if (transparent && world.get(nx, ny, nz) === id) continue;

          const base = positions.length / 3;
          const shade = face.shade * grain;
          const r = (block.color[0] / 255) * shade;
          const g = (block.color[1] / 255) * shade;
          const b = (block.color[2] / 255) * shade;

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.normal[0], face.normal[1], face.normal[2]);
            colors.push(r, g, b);
            emissive.push(block.emissive);
          }

          const target = transparent ? waterIndices : solidIndices;
          target.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }

  const indices = new Uint32Array(solidIndices.length + waterIndices.length);
  indices.set(solidIndices, 0);
  indices.set(waterIndices, solidIndices.length);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    emissive: new Float32Array(emissive),
    indices,
    waterStart: solidIndices.length,
    vertexCount: positions.length / 3,
  };
}
