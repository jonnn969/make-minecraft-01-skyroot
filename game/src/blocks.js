// The SKYROOT block palette. Everything the world is made of lives here: an id, a
// display name, a base colour, how much it glows, and the three questions the mesher
// and the player ask — is it solid, is it see-through, can I mine it.
//
// The palette is deliberately small and cool-toned: teal skywood, mint canopy, cyan
// crystal and a violet portal, so the whole game reads as one twilight sky.

export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WOOD: 5,
  LEAVES: 6,
  WATER: 7,
  CRYSTAL: 8,
  SKYROOT: 9,
  CANOPY: 10,
  PORTAL: 11,
  BEDROCK: 12,
};

// Indexed by block id. Every entry has the same shape so the renderer and the game can
// read fields without guarding: name, color [r,g,b] 0-255, emissive 0..1, solid,
// transparent, breakable.
export const BLOCKS = [
  { name: 'Air', color: [0, 0, 0], emissive: 0, solid: false, transparent: true, breakable: false },
  { name: 'Grass', color: [96, 168, 78], emissive: 0, solid: true, transparent: false, breakable: true },
  { name: 'Dirt', color: [134, 92, 58], emissive: 0, solid: true, transparent: false, breakable: true },
  { name: 'Stone', color: [124, 130, 142], emissive: 0, solid: true, transparent: false, breakable: true },
  { name: 'Sand', color: [214, 195, 132], emissive: 0, solid: true, transparent: false, breakable: true },
  { name: 'Skyroot Wood', color: [72, 132, 116], emissive: 0, solid: true, transparent: false, breakable: true },
  { name: 'Sky Leaves', color: [86, 190, 150], emissive: 0, solid: true, transparent: false, breakable: true },
  { name: 'Sky Water', color: [64, 156, 196], emissive: 0.05, solid: false, transparent: true, breakable: false },
  { name: 'Sky Crystal', color: [122, 246, 255], emissive: 0.85, solid: true, transparent: false, breakable: true },
  { name: 'Skyroot', color: [94, 232, 206], emissive: 0.45, solid: true, transparent: false, breakable: true },
  { name: 'Sky Canopy', color: [128, 255, 212], emissive: 0.6, solid: true, transparent: false, breakable: true },
  { name: 'Sky Portal', color: [176, 130, 255], emissive: 0.9, solid: false, transparent: true, breakable: false },
  { name: 'Bedrock', color: [48, 52, 64], emissive: 0, solid: true, transparent: false, breakable: false },
];

// Out-of-range ids are treated as solid and opaque, so a bug in the generator reads as
// rock rather than as a hole in the world you can fall through.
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
