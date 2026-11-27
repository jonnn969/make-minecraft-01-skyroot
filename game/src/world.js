// The voxel grid SKYROOT is built on: one flat Uint8Array of block ids, indexed x-major inside a z
// slice, plus the two questions the rest of the game asks of it most: is a cell solid (does it stop
// the player, does it hide the face behind it) and is it opaque (does the mesher draw its neighbour).
//
// Coordinates are integer cell corners: cell (x, y, z) covers [x, x+1) x [y, y+1) x [z, z+1).
// Out of bounds reads answer like the world's shell: bedrock below and around, open air above, so
// the player can never walk off the edge of the array and the mesher never draws a world wall.

import { B, BLOCKS, isSolid as idIsSolid, isTransparent } from './blocks.js';

export const DEFAULT_WIDTH = 128;
export const DEFAULT_HEIGHT = 96;
export const DEFAULT_DEPTH = 128;

export class World {
  constructor(width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT, depth = DEFAULT_DEPTH) {
    this.width = width;
    this.height = height;
    this.depth = depth;
    this.store = new Uint8Array(width * height * depth);
    /** Whatever the generator found worth remembering (spawn, portal, crystals, island list). */
    this.meta = {};
  }

  /** Flat index of a cell; callers pass cells already known to be in bounds. */
  index(x, y, z) {
    return (y * this.depth + z) * this.width + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.depth;
  }

  /** The block id at a cell; bedrock outside the sides and floor, air above the ceiling. */
  get(x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (y >= this.height) return B.AIR;
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return B.BEDROCK;
    return this.store[this.index(x, y, z)];
  }

  /** Write a block id; ignores cells outside the array so generation can scribble freely. */
  set(x, y, z, id) {
    if (this.inBounds(x, y, z)) this.store[this.index(x, y, z)] = id;
    return this;
  }

  /** True when the cell's block blocks movement (out-of-bounds cells count as solid). */
  isSolid(x, y, z) {
    return idIsSolid(this.get(x, y, z));
  }

  /** True when the cell hides the face of the block behind it (air, water and portal do not). */
  isOpaque(x, y, z) {
    return !isTransparent(this.get(x, y, z));
  }

  /** The block registry entry at a cell. */
  block(x, y, z) {
    return BLOCKS[this.get(x, y, z)];
  }
}
