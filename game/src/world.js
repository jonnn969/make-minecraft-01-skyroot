// The voxel grid. A flat Uint8Array of block ids with a y-major layout, plus the lookup
// helpers every other module uses. Queries outside the world answer as if the world were
// walled with bedrock and floored with it too, which keeps the mesher and the physics
// collision checks from needing special cases.

import { BLOCKS, isSolid as blockIsSolid, isTransparent } from './blocks.js';

export class World {
  constructor(width = 128, height = 96, depth = 128) {
    this.width = width;
    this.height = height;
    this.depth = depth;
    this.store = new Uint8Array(width * height * depth);
    // Generated findings: spawn point, crystal cells, floating islands, the lake, the
    // portal arch, skyroot stumps and the height map. The game reads this instead of
    // searching the grid again.
    this.meta = {};
  }

  index(x, y, z) {
    return (y * this.depth + z) * this.width + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.depth;
  }

  get(x, y, z) {
    if (y < 0) return 12; // bedrock floor
    if (y >= this.height) return 0; // open sky above
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return 12;
    return this.store[(y * this.depth + z) * this.width + x];
  }

  set(x, y, z, id) {
    if (this.inBounds(x, y, z)) this.store[(y * this.depth + z) * this.width + x] = id;
    return this;
  }

  isSolid(x, y, z) {
    return blockIsSolid(this.get(x, y, z));
  }

  isOpaque(x, y, z) {
    return !isTransparent(this.get(x, y, z));
  }

  block(x, y, z) {
    return BLOCKS[this.get(x, y, z)] ?? BLOCKS[0];
  }
}
