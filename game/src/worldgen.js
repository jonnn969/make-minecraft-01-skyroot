// World generation for SKYROOT. One seed in, one whole sky out: a rolling mainland with
// a lake and a cave, a flat portal plateau, three floating islands with crystals tucked
// under their roots, two waterfalls that climb instead of fall, and five skyroot stumps
// already trying to grow. Everything is deterministic — the same seed is the same world,
// which is how the screenshots stay reproducible.

import { B } from './blocks.js';
import { World } from './world.js';
import { createRandom } from './random.js';

export const SEA_LEVEL = 20;
export const GRAVITY_LINE = 36;

// Integer hash of a lattice point, in [0,1).
function hash2(seed, ix, iz) {
  let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Value noise: four corner hashes, smoothstep weights, bilinear blend.
function noise2(seed, x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(seed, ix, iz);
  const b = hash2(seed, ix + 1, iz);
  const c = hash2(seed, ix, iz + 1);
  const d = hash2(seed, ix + 1, iz + 1);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fz;
}

// Fractal brownian motion: four octaves, amplitude halving, frequency doubling.
function fbm(seed, x, z, octaves) {
  let total = 0;
  let norm = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    total += noise2(seed + i * 7919, x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return total / norm;
}

export function generateWorld(seed = 7) {
  const world = new World(); // 128 x 96 x 128
  const w = world.width;
  const d = world.depth;
  const heights = new Int16Array(w * d);
  const at = (x, z) => heights[z * w + x];

  // --- 1. mainland -------------------------------------------------------
  const hillX = 70;
  const hillZ = 62;
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      const n = fbm(seed, x * 0.037, z * 0.037, 4);
      const hill = Math.exp(-((x - hillX) * (x - hillX) + (z - hillZ) * (z - hillZ)) / 1100) * 6;
      heights[z * w + x] = 22 + Math.round(n * 9 - 2 + hill);
    }
  }

  // --- 2. lake -----------------------------------------------------------
  const lake = { x: 44, z: 52, r: 15 };
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - lake.x, z - lake.z);
      if (dist >= lake.r) continue;
      const falloff = 1 - dist / lake.r;
      const depth = Math.round(falloff * falloff * 6);
      heights[z * w + x] = Math.min(at(x, z), SEA_LEVEL - 2 - depth);
    }
  }

  // --- 3. portal plateau -------------------------------------------------
  const portalX = 70;
  const portalZ = 62;
  const plateau = at(portalX, portalZ);
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - portalX, z - portalZ);
      if (dist >= 8) continue;
      const blend = clamp01((dist - 5) / 3);
      heights[z * w + x] = Math.round(plateau + (at(x, z) - plateau) * blend);
    }
  }

  // --- 4. columns --------------------------------------------------------
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      const ground = at(x, z);
      world.set(x, 0, z, B.BEDROCK);
      for (let y = 1; y <= ground; y++) {
        world.set(x, y, z, B.STONE);
      }
      if (ground >= SEA_LEVEL) {
        world.set(x, ground, z, B.GRASS);
        for (let k = 1; k <= 3; k++) {
          if (ground - k > 0) world.set(x, ground - k, z, B.DIRT);
        }
      } else {
        world.set(x, ground, z, B.SAND);
        for (let y = ground + 1; y <= SEA_LEVEL; y++) world.set(x, y, z, B.WATER);
      }
    }
  }

  // --- 5. cave -----------------------------------------------------------
  for (let y = 6; y <= 17; y++) {
    for (let z = 70; z <= 86; z++) {
      for (let x = 27; x <= 45; x++) {
        const dx = (x - 36) / 9;
        const dy = (y - 11) / 4.2;
        const dz = (z - 78) / 9;
        if (dx * dx + dy * dy + dz * dz < 1) world.set(x, y, z, B.AIR);
      }
    }
  }
  // A sloped mouth, so the cave can be walked into from the east.
  const mouthSteps = 21;
  const mouthY = at(46, 78);
  for (let i = 0; i < mouthSteps; i++) {
    const t = i / (mouthSteps - 1);
    const cx = Math.round(46 + (36 - 46) * t);
    const cy = Math.round(mouthY + (11 - mouthY) * t);
    const cz = 78;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        world.set(cx, cy + dy, cz + dz, B.AIR);
      }
    }
  }

  // --- 6. floating islands ----------------------------------------------
  const islandDefs = [
    { x: 44, z: 44, y: 46, r: 14, crystals: 2 },
    { x: 88, z: 62, y: 50, r: 12, crystals: 2 },
    { x: 66, z: 98, y: 54, r: 13, crystals: 1 },
  ];
  const islands = [];
  const crystals = [];

  islandDefs.forEach((def, islandIndex) => {
    const rng = createRandom((seed * 31 + islandIndex * 977 + 13) | 0);
    const { x: ix, z: iz, y: iy, r } = def;
    const span = Math.ceil(r);
    for (let z = iz - span; z <= iz + span; z++) {
      for (let x = ix - span; x <= ix + span; x++) {
        if (x < 0 || z < 0 || x >= w || z >= d) continue;
        const d2 = ((x - ix) * (x - ix) + (z - iz) * (z - iz)) / (r * r);
        if (d2 >= 1) continue;
        const dome = Math.sqrt(Math.max(0, 1 - d2));
        const top = iy + Math.round(dome * 2.5);
        const bottom = iy - Math.round(2 + dome * 3.5);
        for (let y = bottom; y <= top; y++) world.set(x, y, z, B.STONE);
        world.set(x, top, z, B.GRASS);
        world.set(x, top - 1, z, B.DIRT);
        world.set(x, top - 2, z, B.DIRT);
      }
    }
    // Crystals hang from the island's underside: random angle, radius 0.25..0.7 r.
    for (let c = 0; c < def.crystals; c++) {
      const angle = rng() * Math.PI * 2;
      const radius = r * (0.25 + rng() * 0.45);
      const x = Math.round(ix + Math.cos(angle) * radius);
      const z = Math.round(iz + Math.sin(angle) * radius);
      const d2 = ((x - ix) * (x - ix) + (z - iz) * (z - iz)) / (r * r);
      const dome = Math.sqrt(Math.max(0, 1 - d2));
      const bottom = iy - Math.round(2 + dome * 3.5);
      const y = Math.max(1, bottom - 1);
      world.set(x, y, z, B.CRYSTAL);
      crystals.push([x, y, z]);
    }
    islands.push({ x: ix, z: iz, y: iy, r: def.r, crystals: def.crystals });
  });

  // --- 7. upward waterfalls ---------------------------------------------
  // Four columns of water climbing from the lake surface toward the first island. Each
  // one only fills AIR, so it stops when it meets the island's underside.
  const falls = [
    [38, 44],
    [48, 44],
  ];
  for (const [fx, fz] of falls) {
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        const x = fx + dx;
        const z = fz + dz;
        for (let y = SEA_LEVEL + 1; y < world.height; y++) {
          if (world.get(x, y, z) !== B.AIR) break;
          world.set(x, y, z, B.WATER);
        }
      }
    }
  }

  // --- 8. portal arch ----------------------------------------------------
  const baseY = plateau + 1;
  const frameTop = baseY + 5;
  const interior = [];
  for (let y = baseY; y <= frameTop; y++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = portalX + dx;
      if (Math.abs(dx) === 2) world.set(x, y, portalZ, B.STONE);
      if (y >= frameTop - 1) world.set(x, y, portalZ, B.SKYROOT);
    }
  }
  for (let y = baseY; y <= frameTop - 2; y++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = portalX + dx;
      world.set(x, y, portalZ, B.AIR);
      interior.push([x, y, portalZ]);
    }
  }

  // --- 9. skyroot stumps -------------------------------------------------
  const stumpSpots = [
    [26, 30],
    [96, 28],
    [102, 100],
    [22, 108],
    [56, 114],
  ];
  const skyrootSpots = [];
  for (const [sx, sz] of stumpSpots) {
    const ground = Math.max(at(sx, sz), SEA_LEVEL);
    world.set(sx, ground + 1, sz, B.SKYROOT);
    skyrootSpots.push({ x: sx, y: ground, z: sz });
  }

  world.meta = {
    seed,
    spawn: { x: 70, y: at(70, 69) + 1, z: 69, yaw: Math.PI },
    crystals,
    islands,
    lake,
    portal: { x: portalX, y: baseY, z: portalZ, interior, top: frameTop },
    skyrootSpots,
    surface: heights,
  };

  return world;
}
