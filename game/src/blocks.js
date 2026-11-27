// The block palette of SKYROOT: every kind of block in the world, by id, with the colour the mesher
// paints it, whether it is solid, whether it lets light and the player through, and how much it glows.
//
// Colours are plain [r, g, b] triples (0-255) chosen for one palette: sun-bleached grass on dark
// basalt, warm earth, and the bioluminescent cyan of skyroot and sky crystal against a twilight sky.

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

/**
 * One entry per id, indexed by id. `solid` blocks the player and culls the neighbouring face;
 * `transparent` blocks are drawn in the blended pass and never cull a solid face; `breakable`
 * blocks the player can mine (bedrock and air cannot); `emissive` (0..1) is added to the block's
 * own colour so crystal, skyroot and portal read as light sources.
 */
export const BLOCKS = [
  { id: B.AIR, name: 'Air', color: [0, 0, 0], emissive: 0, solid: false, transparent: true, breakable: false },
  { id: B.GRASS, name: 'Grass', color: [96, 168, 78], emissive: 0, solid: true, transparent: false, breakable: true },
  { id: B.DIRT, name: 'Dirt', color: [134, 92, 58], emissive: 0, solid: true, transparent: false, breakable: true },
  { id: B.STONE, name: 'Stone', color: [124, 130, 142], emissive: 0, solid: true, transparent: false, breakable: true },
  { id: B.SAND, name: 'Sand', color: [214, 195, 132], emissive: 0, solid: true, transparent: false, breakable: true },
  { id: B.WOOD, name: 'Skyroot Wood', color: [72, 132, 116], emissive: 0, solid: true, transparent: false, breakable: true },
  { id: B.LEAVES, name: 'Sky Leaves', color: [86, 190, 150], emissive: 0, solid: true, transparent: false, breakable: true },
  { id: B.WATER, name: 'Sky Water', color: [64, 156, 196], emissive: 0.05, solid: false, transparent: true, breakable: false },
  { id: B.CRYSTAL, name: 'Sky Crystal', color: [122, 246, 255], emissive: 0.85, solid: true, transparent: false, breakable: true },
  { id: B.SKYROOT, name: 'Skyroot', color: [94, 232, 206], emissive: 0.45, solid: true, transparent: false, breakable: true },
  { id: B.CANOPY, name: 'Sky Canopy', color: [128, 255, 212], emissive: 0.6, solid: true, transparent: false, breakable: true },
  { id: B.PORTAL, name: 'Sky Portal', color: [176, 130, 255], emissive: 0.9, solid: false, transparent: true, breakable: false },
  { id: B.BEDROCK, name: 'Bedrock', color: [48, 52, 64], emissive: 0, solid: true, transparent: false, breakable: false },
];

/** Whether a block id is solid (also true for out-of-range ids, so unknown cells block the player). */
export function isSolid(id) {
  return id >= 0 && id < BLOCKS.length ? BLOCKS[id].solid : true;
}

/** Whether a block id lets the mesher see through it (air, water, portal) and draw the face behind. */
export function isTransparent(id) {
  return id >= 0 && id < BLOCKS.length ? BLOCKS[id].transparent : false;
}

/** The display name of a block id. */
export function blockName(id) {
  return id >= 0 && id < BLOCKS.length ? BLOCKS[id].name : 'Unknown';
}
