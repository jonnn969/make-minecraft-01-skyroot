// Turns the voxel grid into one triangle soup: solid faces in the first index range, transparent
// faces (cloud, lava, gate) in the second. Each face carries a warm per-face shade and a little grain
// so large stone walls still read as blocks under the sunset light.
import { B, BLOCKS } from './blocks.js';

// CCW winding seen from outside the cube, shade matching a low sun in the north-east.
const FACES = [
  { dir: [1, 0, 0], shade: 0.88, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { dir: [-1, 0, 0], shade: 0.58, corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { dir: [0, 1, 0], shade: 1.18, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.42, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], shade: 0.98, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.68, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

function grainAt(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return 0.92 + (h - Math.floor(h)) * 0.16;
}

export function buildMesh(world) {
  const positions = [];
  const normals = [];
  const colors = [];
  const emissives = [];
  const solidIndices = [];
  const waterIndices = [];
  const { width, height, depth } = world;

  for (let y = 0; y < height; y++) {
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const id = world.get(x, y, z);
        if (id === B.AIR) continue;
        const block = BLOCKS[id];
        if (!block) continue;
        const transparent = block.transparent;
        const grain = grainAt(x, y, z);
        const base = block.color;

        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          const neighbour = world.get(nx, ny, nz);
          // A transparent block only draws against something other than itself: one lava surface,
          // one cloud sheet, no hidden inner walls.
          if (transparent && neighbour === id) continue;
          if (world.isOpaque(nx, ny, nz)) continue;

          const vertexStart = positions.length / 3;
          const scale = face.shade * grain;
          const r = Math.min(1, (base[0] / 255) * scale);
          const g = Math.min(1, (base[1] / 255) * scale);
          const b = Math.min(1, (base[2] / 255) * scale);

          for (const corner of face.corners) {
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.dir[0], face.dir[1], face.dir[2]);
            colors.push(r, g, b);
            // Emissive cells carry their block's full glow; lighting it in the water pass would
            // double it, so the shader uses this only for classification here.
            emissives.push(block.emissive);
          }

          const target = transparent ? waterIndices : solidIndices;
          target.push(vertexStart, vertexStart + 1, vertexStart + 2);
          target.push(vertexStart, vertexStart + 2, vertexStart + 3);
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
    emissive: new Float32Array(emissives),
    indices,
    waterStart: solidIndices.length,
    vertexCount: positions.length / 3,
  };
}
