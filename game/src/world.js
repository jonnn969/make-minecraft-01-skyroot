// The voxel grid: a flat Uint8Array plus the generator's findings in `meta`. Read helpers treat the
// world as an island of rock floating in an indefinite bedrock horizon, so the mesher never draws
// the world border and the player can never leave through it.
import { B, BLOCKS, isSolid, isTransparent } from './blocks.js';

export class World {
  constructor(width = 128, height = 96, depth = 128) {
    this.width = width;
    this.height = height;
    this.depth = depth;
    this.store = new Uint8Array(width * height * depth);
    this.meta = {};
  }

  index(x, y, z) {
    return (y * this.depth + z) * this.width + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.depth;
  }

  get(x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (y >= this.height) return B.AIR;
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return B.BEDROCK;
    return this.store[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return this;
    this.store[this.index(x, y, z)] = id;
    return this;
  }

  isSolid(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  isOpaque(x, y, z) {
    return !isTransparent(this.get(x, y, z));
  }

  block(x, y, z) {
    return BLOCKS[this.get(x, y, z)] ?? BLOCKS[0];
  }
}
