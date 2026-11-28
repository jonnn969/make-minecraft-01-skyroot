// Tuning constants shared by the world generator, the player and the game rules.
// Keeping them in one file is what makes the twist cheap to reason about: the boundary
// is a single number, and every other system reads it instead of inventing its own.

import { B } from './blocks.js';

// Fixed simulation step. The loop accumulates real time and spends it in whole steps so
// the physics behave the same on a 144 Hz monitor and a struggling laptop.
export const STEP = 1 / 60;

// Declared world size. The World class defaults to 96 high and the generator builds with
// those defaults, so the live world is 128 x 96 x 128; height here documents intent.
export const WORLD = { width: 128, height: 64, depth: 128 };

export const SEA_LEVEL = 20;

// The gravity line: a plane at y = 36. Your body centre above it means gravity pulls UP.
export const GRAVITY_BOUNDARY = 36;

export const WORLD_SEED = 7;

// Keys 1-9. Crystal is last, so a fresh player has to mine crystals to fill it.
export const HOTBAR = [B.SKYROOT, B.DIRT, B.STONE, B.SAND, B.WOOD, B.LEAVES, B.CANOPY, B.GRASS, B.CRYSTAL];

// Skyroot growth: one block per half second, twelve blocks tall at most.
export const SKYROOT_GROWTH_INTERVAL = 0.6;
export const SKYROOT_MAX_HEIGHT = 12;

export const CRYSTAL_GOAL = 5;
export const CAMERA_FOV = 72;
export const REACH = 5;
export const MOUSE_SENSITIVITY = 0.0022;
