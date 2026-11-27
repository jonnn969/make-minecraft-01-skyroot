// Turns a World into one triangle mesh of its visible block faces. A face is emitted only when the
// neighbouring cell is see-through (air, water, portal) and, for see-through blocks, only when the
// neighbour is a different block, so a lake does not draw its own inner walls.
//
// Each vertex carries its world position, face normal, a colour already shaded per face with a
// strong light step (tops bright, the two sunlit sides next, the shaded sides dimmer, undersides
// darkest) plus a small per-block grain, and the block's emissive strength. The wide spread between
// the brightest and darkest face is what makes the block edges read at a glance: a lit top against a
// near-black underside turns a flat island rim into a stack of visible steps.
// Solid faces are indexed first and see-through faces after `waterStart`, so the renderer can draw
// the solid world, then the outline, then blend water and portal on top.

import { B, BLOCKS } from './blocks.js';

// Corners are counter-clockwise seen from outside the block, so the faces wind front-side out.
const FACES = [
  { n: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], shade: 0.56, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], shade: 1.16, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], shade: 0.4, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], shade: 0.96, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], shade: 0.66, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/** A stable 0..1 hash of a cell, used for the grain that keeps large faces from looking flat. */
function grainAt(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Build the whole world's mesh. Returns the four vertex attribute arrays (`positions`, `normals`,
 * `colors`, `emissive`), one `indices` array, how many indices are solid (`waterStart`), and the
 * total vertex count.
 */
export function buildMesh(world) {
  const positions = [];
  const normals = [];
  const colors = [];
  const emissive = [];
  const solidIndices = [];
  const waterIndices = [];
  let vertex = 0;

  const { width, height, depth } = world;

  for (let y = 0; y < height; y += 1) {
    for (let z = 0; z < depth; z += 1) {
      for (let x = 0; x < width; x += 1) {
        const id = world.get(x, y, z);
        if (id === B.AIR) continue;
        const block = BLOCKS[id];
        const grain = 0.92 + grainAt(x, y, z) * 0.16;
        const baseR = block.color[0] / 255;
        const baseG = block.color[1] / 255;
        const baseB = block.color[2] / 255;
        const targetIndices = block.transparent ? waterIndices : solidIndices;

        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          const neighbour = world.get(nx, ny, nz);
          if (world.isOpaque(nx, ny, nz)) continue;
          if (block.transparent && neighbour === id) continue;

          const shade = face.shade * grain;
          const r = baseR * shade;
          const g = baseG * shade;
          const b = baseB * shade;

          for (const corner of face.corners) {
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.n[0], face.n[1], face.n[2]);
            colors.push(r, g, b);
            emissive.push(block.emissive);
          }
          targetIndices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
          vertex += 4;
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
    vertexCount: vertex,
  };
}
