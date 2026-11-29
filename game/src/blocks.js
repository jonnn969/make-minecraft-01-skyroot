// Block registry for EMBERFALL, tuned to the sunset palette: warm grass, gold sand, dark basalt,
// glowing ember crystal, molten lava and the gold gate. Ids are stable and stored in the voxel grid.

export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WOOD: 5,
  LEAVES: 6,
  CLOUD: 7,
  EMBER: 8,
  BASALT: 9,
  LAVA: 10,
  GATE: 11,
  BEDROCK: 12,
};

function block(name, color, emissive, solid, transparent, breakable) {
  return { name, color, emissive, solid, transparent, breakable };
}

export const BLOCKS = [
  block('Air', [0, 0, 0], 0, false, true, false),
  block('Ember Grass', [112, 172, 74], 0, true, false, true),
  block('Dirt', [142, 96, 58], 0, true, false, true),
  block('Stone', [136, 128, 118], 0, true, false, true),
  block('Gold Sand', [222, 192, 122], 0, true, false, true),
  block('Ember Wood', [96, 62, 36], 0, true, false, true),
  block('Ember Leaves', [238, 162, 62], 0.25, true, false, true),
  block('Cloud', [246, 240, 232], 0.05, false, true, false),
  block('Ember Shard', [255, 140, 40], 0.9, true, false, true),
  block('Basalt', [52, 50, 58], 0, true, false, true),
  block('Lava', [255, 92, 22], 1.0, false, true, false),
  block('Ember Gate', [255, 212, 92], 0.95, false, true, false),
  block('Bedrock', [40, 40, 48], 0, true, false, false),
];

// Unknown ids are treated as solid walls, never transparent and unnamed: a bad cell cannot open a
// hole in the world or crash a raycast.
export function isSolid(id) {
  const b = BLOCKS[id];
  return b ? b.solid : true;
}

export function isTransparent(id) {
  const b = BLOCKS[id];
  return b ? b.transparent : false;
}

export function blockName(id) {
  const b = BLOCKS[id];
  return b ? b.name : 'Unknown';
}
