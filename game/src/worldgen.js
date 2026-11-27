// SKYROOT's world, grown from one fixed seed: a mainland of grassy hills around a sunken lake, one
// small cave under the western slope, three floating islands hanging over the valley with crystals
// on their undersides, two waterfalls that climb from the lake to an island's belly, a stone portal
// arch on the eastern plateau, and the five skyroot stumps the player grows into towers.
//
// Everything here is deterministic: the same seed produces the same heights, crystals and islands,
// which is what lets the screenshot scenes stage the same world every time. `generateWorld` returns
// the filled World and leaves its findings (spawn, portal, crystals, stumps) in world.meta.

import { B } from './blocks.js';
import { createRandom } from './random.js';
import { World } from './world.js';

export const SEA_LEVEL = 20;
export const GRAVITY_LINE = 36;

const ISLANDS = [
  { x: 44, z: 44, y: 46, r: 14, crystals: 2 },
  { x: 88, z: 62, y: 50, r: 12, crystals: 2 },
  { x: 66, z: 98, y: 54, r: 13, crystals: 1 },
];

/** Hash-based value noise, smoothed at the lattice, so the terrain has no visible grid. */
function makeNoise(seed) {
  const hash = (ix, iz) => {
    let h = (seed ^ Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const value = (x, z) => {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const tx = smooth(x - x0);
    const tz = smooth(z - z0);
    const a = hash(x0, z0);
    const b = hash(x0 + 1, z0);
    const c = hash(x0, z0 + 1);
    const d = hash(x0 + 1, z0 + 1);
    const top = a + (b - a) * tx;
    const bottom = c + (d - c) * tx;
    return top + (bottom - top) * tz;
  };
  const fbm = (x, z, octaves = 4) => {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i += 1) {
      sum += value(x * freq, z * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  };
  return { value, fbm };
}

/** The lowest and highest solid cell of an island column, from its dome shape. */
function islandColumn(island, x, z) {
  const d = Math.min(1, Math.hypot(x - island.x, z - island.z) / island.r);
  const dome = Math.sqrt(Math.max(0, 1 - d * d));
  const top = island.y + Math.round(dome * 2.5);
  const bottom = island.y - Math.round(2 + dome * 3.5);
  return { top, bottom, dome };
}

export function generateWorld(seed = 7) {
  const world = new World();
  const random = createRandom(seed);
  const noise = makeNoise(seed);
  const { width: w, height: h, depth: d } = world;
  const heights = new Int16Array(w * d);

  // 1. A rolling mainland: grass over a few cells of dirt over stone, with a broad hill east of
  //    centre where the portal stands. Heights are kept in a map so later steps can flatten ground.
  for (let z = 0; z < d; z += 1) {
    for (let x = 0; x < w; x += 1) {
      const n = noise.fbm(x * 0.037, z * 0.037, 4);
      const hill = Math.exp(-((x - 70) * (x - 70) + (z - 62) * (z - 62)) / 1100) * 6;
      heights[z * w + x] = 22 + Math.round(n * 9 - 2 + hill);
    }
  }

  // 2. The lake: a shallow bowl in the middle of the valley, carved below sea level. Its water is
  //    filled in step 4, and the upward waterfalls start from its surface.
  const lake = { x: 44, z: 52, r: 15 };
  for (let z = 0; z < d; z += 1) {
    for (let x = 0; x < w; x += 1) {
      const dist = Math.hypot(x - lake.x, z - lake.z);
      if (dist >= lake.r) continue;
      const falloff = 1 - dist / lake.r;
      const depth = Math.round(falloff * falloff * 6);
      const i = z * w + x;
      heights[i] = Math.min(heights[i], SEA_LEVEL - 2 - depth);
    }
  }

  // 3. A flat plateau for the portal, blended into the hill so it does not read as a cut block.
  const portal = { x: 70, z: 62 };
  const plateauHeight = heights[portal.z * w + portal.x];
  for (let dz = -8; dz <= 8; dz += 1) {
    for (let dx = -8; dx <= 8; dx += 1) {
      const x = portal.x + dx;
      const z = portal.z + dz;
      if (x < 0 || z < 0 || x >= w || z >= d) continue;
      const dist = Math.hypot(dx, dz);
      if (dist > 8) continue;
      const i = z * w + x;
      const blend = Math.max(0, Math.min(1, (dist - 5) / 3));
      heights[i] = Math.round(plateauHeight * (1 - blend) + heights[i] * blend);
    }
  }

  // 4. Lay the mainland down column by column: bedrock floor, stone body, dirt crust, grass or sand
  //    cap, and lake water up to sea level where the ground sits below it.
  for (let z = 0; z < d; z += 1) {
    for (let x = 0; x < w; x += 1) {
      const ground = heights[z * w + x];
      world.set(x, 0, z, B.BEDROCK);
      for (let y = 1; y <= ground; y += 1) {
        const depth = ground - y;
        let id = B.STONE;
        if (depth === 0) id = ground >= SEA_LEVEL ? B.GRASS : B.SAND;
        else if (depth < 4 && ground >= SEA_LEVEL) id = B.DIRT;
        world.set(x, y, z, id);
      }
      for (let y = ground + 1; y <= SEA_LEVEL; y += 1) world.set(x, y, z, B.WATER);
    }
  }

  // 5. One small cave under the western slope, with a sloped opening cut up to the daylight.
  for (let z = 70; z <= 86; z += 1) {
    for (let x = 27; x <= 45; x += 1) {
      for (let y = 6; y <= 17; y += 1) {
        const dx = (x - 36) / 9;
        const dy = (y - 11) / 4.2;
        const dz = (z - 78) / 9;
        if (dx * dx + dy * dy + dz * dz < 1) world.set(x, y, z, B.AIR);
      }
    }
  }
  const mouthX = 46;
  const mouthGround = heights[78 * w + mouthX];
  for (let step = 0; step <= 20; step += 1) {
    const t = step / 20;
    const cx = Math.round(mouthX - 10 * t);
    const cy = Math.round(mouthGround - (mouthGround - 11) * t);
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        world.set(cx + dz, cy + dy, 78 + Math.round(dz * 0.5), B.AIR);
      }
    }
  }

  // 6. The three floating islands: grass on top, dirt beneath it, stone hanging below, and crystal
  //    clusters jutting from their undersides where a falling-up player can reach them.
  const crystalCells = [];
  for (const island of ISLANDS) {
    for (let z = Math.round(island.z - island.r); z <= Math.round(island.z + island.r); z += 1) {
      for (let x = Math.round(island.x - island.r); x <= Math.round(island.x + island.r); x += 1) {
        if (Math.hypot(x - island.x, z - island.z) > island.r) continue;
        const { top, bottom } = islandColumn(island, x, z);
        for (let y = bottom; y <= top; y += 1) {
          let id = B.STONE;
          if (y === top) id = B.GRASS;
          else if (y >= top - 2) id = B.DIRT;
          world.set(x, y, z, id);
        }
      }
    }
    for (let k = 0; k < island.crystals; k += 1) {
      const angle = random() * Math.PI * 2;
      const radius = island.r * (0.25 + random() * 0.45);
      const cx = Math.round(island.x + Math.cos(angle) * radius);
      const cz = Math.round(island.z + Math.sin(angle) * radius);
      const { bottom } = islandColumn(island, cx, cz);
      const cy = bottom - 1;
      world.set(cx, cy, cz, B.CRYSTAL);
      crystalCells.push([cx, cy, cz]);
    }
  }

  // 7. Two waterfalls running the wrong way: 2x2 columns of water that climb from the lake surface
  //    to the first island's underside. Filled only through air, so the island itself stays solid.
  const falls = [
    { x: 38, z: 44 },
    { x: 48, z: 44 },
  ];
  for (const fall of falls) {
    for (let dx = 0; dx < 2; dx += 1) {
      for (let dz = 0; dz < 2; dz += 1) {
        const x = fall.x + dx;
        const z = fall.z + dz;
        for (let y = SEA_LEVEL + 1; y < h; y += 1) {
          if (world.get(x, y, z) !== B.AIR) break;
          world.set(x, y, z, B.WATER);
        }
      }
    }
  }

  // 8. The portal arch on the plateau: a stone frame of two pillars and a lintel around a 3x4 air
  //    gap. The gap stays empty until the fifth crystal opens the way home.
  const baseY = plateauHeight + 1;
  const frameTop = baseY + 5;
  for (let y = baseY; y <= frameTop; y += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const x = portal.x + dx;
      const isPost = Math.abs(dx) === 2;
      const isLintel = y >= frameTop - 1;
      if (isPost || isLintel) world.set(x, y, portal.z, isLintel ? B.SKYROOT : B.STONE);
    }
  }
  const interior = [];
  for (let y = baseY; y <= frameTop - 2; y += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      interior.push([portal.x + dx, y, portal.z]);
      world.set(portal.x + dx, y, portal.z, B.AIR);
    }
  }

  // 9. Five skyroot stumps on the mainland, clear of the lake and the plateau. Each is a seed the
  //    growth system can raise into a tower; the coordinates are handed on in world.meta.
  const spots = [
    [26, 30],
    [96, 28],
    [102, 100],
    [22, 108],
    [56, 114],
  ];
  const skyrootSpots = [];
  for (const [sx, sz] of spots) {
    let ground = heights[sz * w + sx];
    if (ground < SEA_LEVEL) ground = SEA_LEVEL;
    const sy = ground + 1;
    world.set(sx, sy, sz, B.SKYROOT);
    skyrootSpots.push({ x: sx, y: sy, z: sz });
  }

  const spawnZ = portal.z + 7;
  const spawnY = heights[spawnZ * w + portal.x] + 1;
  world.meta = {
    seed,
    spawn: { x: portal.x, y: spawnY, z: spawnZ, yaw: Math.PI },
    crystals: crystalCells,
    islands: ISLANDS.map((island) => ({ ...island })),
    lake,
    portal: { x: portal.x, y: baseY, z: portal.z, interior, top: frameTop },
    skyrootSpots,
    surface: heights,
  };
  return world;
}
