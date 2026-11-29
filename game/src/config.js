// Tuning constants for EMBERFALL. One place for the world size, the crumble rhythm, the reach of
// the player's hand and the look of the camera.
import { B } from './blocks.js';

export const STEP = 1 / 60;
export const WORLD = { width: 128, height: 96, depth: 128 };
export const CLOUD_TOP = 8;
export const FALL_LINE = 4;
export const WORLD_SEED = 7;

// Keys 1-9. Slot 9 repeats stone because bridges and towers eat it fastest.
export const HOTBAR = [
  B.STONE,
  B.DIRT,
  B.SAND,
  B.WOOD,
  B.GRASS,
  B.LEAVES,
  B.BASALT,
  B.EMBER,
  B.STONE,
];

export const CRUMBLE_INTERVAL = 18;
export const CRUMBLE_PER_WAVE = 2;
export const SHARD_GOAL = 5;
export const CAMERA_FOV = 72;
export const REACH = 5;
export const MOUSE_SENSITIVITY = 0.0022;
export const ERUPTION_INTERVAL = 40;
