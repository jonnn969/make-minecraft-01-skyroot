// SKYROOT's tuning, in one place. Distances are blocks, times are seconds.
//
// This file is the design's numbers; worldgen, player and game each read their own constants for
// now, so change both here and there when tuning something that already has a local copy.

import { B } from './blocks.js';

/** The fixed simulation step the main loop advances the game by. */
export const STEP = 1 / 60;

/** The voxel world's size. */
export const WORLD = { width: 128, height: 64, depth: 128 };

/** Everything below this height is lake water and beach. */
export const SEA_LEVEL = 20;

/** Above this height gravity pulls up, toward the floating islands; below it, down. */
export const GRAVITY_BOUNDARY = 36;

/** The world is generated from this seed so the screenshots and every run match. */
export const WORLD_SEED = 7;

/** The nine blocks in the hotbar, keys 1 to 9. */
export const HOTBAR = [
  B.SKYROOT,
  B.DIRT,
  B.STONE,
  B.SAND,
  B.WOOD,
  B.LEAVES,
  B.CANOPY,
  B.GRASS,
  B.CRYSTAL,
];

/** A planted skyroot climbs one block every this many seconds. */
export const SKYROOT_GROWTH_INTERVAL = 0.6;

/** How many blocks a planted skyroot climbs before its crystal tip. */
export const SKYROOT_MAX_HEIGHT = 12;

/** Sky crystals needed to open the portal home. */
export const CRYSTAL_GOAL = 5;

/** Camera and interaction reach. */
export const CAMERA_FOV = 72;
export const REACH = 5;
export const MOUSE_SENSITIVITY = 0.0022;
