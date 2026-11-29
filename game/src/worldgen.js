// Procedural world generation for EMBERFALL: a sea of golden clouds, seven drifting islands, Mount
// Ember with a lava crater, the Ember Gate on the volcano skirt, a starter bridge and a few beaches.
// Everything is driven by one seeded RNG, so seed 7 always produces the same archipelago.
import { B } from './blocks.js';
import { createRandom } from './random.js';
import { World } from './world.js';

export const CLOUD_TOP = 8;
export const FALL_LINE = 4;

const VOLCANO = { x: 64, z: 64 };
const ISLANDS = [
  { name: 'home', x: 32, z: 32, topY: 26, r: 13, shards: 0 },
  { name: 'north', x: 64, z: 20, topY: 32, r: 11, shards: 1 },
  { name: 'east', x: 96, z: 44, topY: 30, r: 12, shards: 1 },
  { name: 'south', x: 44, z: 96, topY: 34, r: 12, shards: 1 },
  { name: 'west', x: 16, z: 72, topY: 30, r: 11, shards: 1 },
  { name: 'far-east', x: 104, z: 88, topY: 36, r: 10, shards: 1 },
  { name: 'volcano-skirt', x: VOLCANO.x, z: VOLCANO.z, topY: 18, r: 16, shards: 0, skirt: true },
];

function topSolid(world, x, z) {
  for (let y = world.height - 1; y >= 0; y--) {
    if (world.isSolid(x, y, z)) return y;
  }
  return -1;
}

function key(x, z) {
  return `${x},${z}`;
}

function fillIsland(world, island, heights) {
  const { x: ix, z: iz, topY, r } = island;
  const minX = Math.max(0, Math.floor(ix - r));
  const maxX = Math.min(world.width - 1, Math.ceil(ix + r));
  const minZ = Math.max(0, Math.floor(iz - r));
  const maxZ = Math.min(world.depth - 1, Math.ceil(iz + r));

  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      const d = Math.min(1, Math.hypot(x - ix, z - iz) / r);
      if (d >= 1) continue;
      const dome = Math.sqrt(Math.max(0, 1 - d * d));
      const top = topY + Math.round(dome * 2);
      const bottom = topY - Math.round(2 + dome * 4);
      for (let y = bottom; y <= top; y++) world.set(x, y, z, B.STONE);
      world.set(x, top, z, B.GRASS);
      world.set(x, top - 1, z, B.DIRT);
      world.set(x, top - 2, z, B.DIRT);
      world.set(x, bottom, z, B.BASALT);
      world.set(x, bottom + 1, z, B.BASALT);
      heights[key(x, z)] = top;
    }
  }
}

export function generateWorld(seed = 7) {
  const random = createRandom(seed);
  const world = new World(128, 96, 128);
  const heights = {};

  // 1. The cloud sea: a soft, non-solid layer you fall straight through. One 3x3 gap under the
  //    volcano so Mount Ember rises from the clouds instead of floating on them.
  for (let x = 0; x < world.width; x++) {
    for (let z = 0; z < world.depth; z++) {
      const underVolcano = x >= VOLCANO.x - 1 && x <= VOLCANO.x + 1 && z >= VOLCANO.z - 1 && z <= VOLCANO.z + 1;
      if (underVolcano) continue;
      for (let y = 6; y <= CLOUD_TOP; y++) world.set(x, y, z, B.CLOUD);
    }
  }

  // 2. Seven floating islands, each a stone dome with grass on top and a dark basalt underside.
  const islands = [];
  const shards = [];
  for (const island of ISLANDS) {
    fillIsland(world, island, heights);
    const centerTop = island.topY + 2;
    islands.push({
      name: island.name,
      x: island.x,
      z: island.z,
      topY: island.topY,
      top: centerTop,
      r: island.r,
      skirt: Boolean(island.skirt),
    });

    for (let s = 0; s < island.shards; s++) {
      const angle = random() * Math.PI * 2;
      const radius = island.r * (0.3 + random() * 0.4);
      const sx = Math.round(island.x + Math.cos(angle) * radius);
      const sz = Math.round(island.z + Math.sin(angle) * radius);
      const top = heights[key(sx, sz)];
      if (top === undefined) continue;
      world.set(sx, top + 1, sz, B.EMBER);
      shards.push([sx, top + 1, sz]);
    }
  }

  // 3. Ember trees: a short trunk and a golden 3x3 crown. Two per island, kept clear of shards.
  const trees = [];
  const shardSet = new Set(shards.map(([x, y, z]) => `${x},${y},${z}`));
  for (const island of ISLANDS) {
    if (island.skirt) continue;
    let placed = 0;
    let attempts = 0;
    while (placed < 2 && attempts < 14) {
      attempts += 1;
      const angle = random() * Math.PI * 2;
      const radius = island.r * (0.2 + random() * 0.35);
      const tx = Math.round(island.x + Math.cos(angle) * radius);
      const tz = Math.round(island.z + Math.sin(angle) * radius);
      const top = heights[key(tx, tz)];
      if (top === undefined) continue;
      if (shardSet.has(`${tx},${top + 1},${tz}`)) continue;
      // Never grow a crown around the spawn point: the player starts there and needs elbow room.
      if (Math.hypot(tx - 32, tz - 32) < 8) continue;
      if (world.get(tx, top, tz) !== B.GRASS) continue;

      const trunk = 3 + Math.floor(random() * 2);
      for (let i = 1; i <= trunk; i++) world.set(tx, top + i, tz, B.WOOD);
      const crownY = top + trunk;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (let dy = 0; dy <= 1; dy++) {
            if (dx === 0 && dz === 0 && dy === 0) continue;
            if (world.get(tx + dx, crownY + dy, tz + dz) === B.AIR) {
              world.set(tx + dx, crownY + dy, tz + dz, B.LEAVES);
            }
          }
        }
      }
      world.set(tx, crownY + 1, tz, B.LEAVES);
      const sides = [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ];
      for (const [dx, dz] of sides) {
        if (world.get(tx + dx, crownY - 1, tz + dz) === B.AIR) {
          world.set(tx + dx, crownY - 1, tz + dz, B.LEAVES);
        }
      }
      trees.push({ x: tx, y: top + 1, z: tz });
      placed += 1;
    }
  }

  // A small clearing at the spawn point, even if some future tree or overhang creeps in.
  for (let x = 29; x <= 35; x++) {
    for (let z = 29; z <= 35; z++) {
      for (let y = 29; y <= 34; y++) {
        const id = world.get(x, y, z);
        if (id === B.LEAVES || id === B.WOOD) world.set(x, y, z, B.AIR);
      }
    }
  }

  // 4. Mount Ember: a broad basalt cone, a glowing crater pool and three lava streams down the slope.
  let summitY = 0;
  for (let x = VOLCANO.x - 19; x <= VOLCANO.x + 19; x++) {
    for (let z = VOLCANO.z - 19; z <= VOLCANO.z + 19; z++) {
      if (!world.inBounds(x, 0, z)) continue;
      const r = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
      if (r > 18) continue;
      const h = 14 + Math.round((18 - r) * 1.9);
      summitY = Math.max(summitY, h);
      const id = r <= 6 ? B.BASALT : B.STONE;
      for (let y = 9; y <= h; y++) world.set(x, y, z, id);
      heights[key(x, z)] = h;
    }
  }

  // Crater bowl + lava pool.
  for (let x = VOLCANO.x - 5; x <= VOLCANO.x + 5; x++) {
    for (let z = VOLCANO.z - 5; z <= VOLCANO.z + 5; z++) {
      const r = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
      if (r > 4.2) continue;
      const h = 14 + Math.round((18 - r) * 1.9);
      for (let y = h - 3; y <= h; y++) world.set(x, y, z, B.AIR);
      world.set(x, h, z, B.BASALT);
      if (r <= 2.6) {
        for (let y = h - 2; y <= h; y++) world.set(x, y, z, B.LAVA);
      }
    }
  }
  // Rim: basalt ring around the bowl.
  for (let x = VOLCANO.x - 7; x <= VOLCANO.x + 7; x++) {
    for (let z = VOLCANO.z - 7; z <= VOLCANO.z + 7; z++) {
      const r = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
      if (r < 3.4 || r > 5.4) continue;
      const top = topSolid(world, x, z);
      if (top > 0) world.set(x, top, z, B.BASALT);
    }
  }
  // Lava streams: three bright veins running down the cone.
  for (const angle of [0.6, 2.4, 4.4]) {
    for (let i = 0; i < 6; i++) {
      const rr = 6 + i * 1.75;
      const x = Math.round(VOLCANO.x + Math.cos(angle) * rr);
      const z = Math.round(VOLCANO.z + Math.sin(angle) * rr);
      const top = topSolid(world, x, z);
      if (top <= CLOUD_TOP + 2) continue;
      const id = world.get(x, top, z);
      if (id === B.BASALT || id === B.STONE) world.set(x, top, z, B.LAVA);
    }
  }

  // 5. The Ember Gate, set into the southern slope of Mount Ember on its rocky skirt. The whole
  //    frame faces south across the home island.
  const gateZ = 78;
  let footing = 0;
  for (let x = 62; x <= 66; x++) {
    for (let z = 76; z <= 80; z++) footing = Math.max(footing, topSolid(world, x, z));
  }
  const baseY = footing + 1;
  for (let x = 62; x <= 66; x++) {
    for (let z = 76; z <= 80; z++) {
      // Solid basalt footing from the slope up to the platform, so the gate never floats.
      const foot = topSolid(world, x, z);
      for (let y = foot + 1; y <= baseY - 2; y++) world.set(x, y, z, B.BASALT);
      world.set(x, baseY - 1, z, B.BASALT);
    }
  }
  const interior = [];
  for (let y = baseY; y <= baseY + 2; y++) {
    // Open the arch and a shallow passage through it.
    for (let x = 63; x <= 65; x++) {
      for (let z = 77; z <= 79; z++) world.set(x, y, z, B.AIR);
      interior.push([x, y, gateZ]);
    }
  }
  for (let dx = -2; dx <= 2; dx++) {
    const x = 64 + dx;
    for (let y = baseY; y <= baseY + 4; y++) {
      const isPost = Math.abs(dx) === 2;
      if (isPost) world.set(x, y, gateZ, B.BASALT);
      else if (y >= baseY + 3) world.set(x, y, gateZ, B.EMBER);
    }
  }
  const gate = { x: 64, y: baseY, z: gateZ, interior, top: baseY + 4 };

  // 6. A starter stone bridge north off the home island: proof that building is how you travel.
  const homeTop = 26 + 2;
  const bridgeTop = topSolid(world, 32, 20);
  const bridgeY = Math.max(bridgeTop, homeTop - 1);
  const bridgeCells = [];
  for (let z = 20; z >= 15; z--) {
    world.set(32, bridgeY, z, B.STONE);
    bridgeCells.push([32, bridgeY, z]);
  }

  // 7. Gold-sand beaches on the two biggest islands.
  for (const islandName of ['home', 'south']) {
    const island = ISLANDS.find((i) => i.name === islandName);
    for (let p = 0; p < 4; p++) {
      const angle = random() * Math.PI * 2;
      const rr = island.r * (0.72 + random() * 0.18);
      const x = Math.round(island.x + Math.cos(angle) * rr);
      const z = Math.round(island.z + Math.sin(angle) * rr);
      const top = heights[key(x, z)];
      if (top === undefined) continue;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const t = heights[key(x + dx, z + dz)];
          if (t === undefined) continue;
          if (world.get(x + dx, t, z + dz) === B.GRASS) {
            world.set(x + dx, t, z + dz, B.SAND);
            if (random() > 0.4) world.set(x + dx, t - 1, z + dz, B.SAND);
          }
        }
      }
    }
  }

  const spawn = { x: 32, y: homeTop + 1, z: 32, yaw: Math.PI * 0.75 };
  world.meta = {
    seed,
    spawn,
    shards,
    islands,
    volcano: { x: VOLCANO.x, z: VOLCANO.z, summitY },
    gate,
    trees,
    bridge: { x: 32, y: bridgeY, z: 20, cells: bridgeCells },
    cloudTop: CLOUD_TOP,
  };
  return world;
}
