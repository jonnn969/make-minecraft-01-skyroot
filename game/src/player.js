// The player body: an axis-aligned box stepping through the voxel grid under normal gravity. All
// motion is substepped, so a long fall or a fast run can never tunnel through a single block.
import { B } from './blocks.js';
const RADIUS = 0.3;
const HEIGHT = 1.8;
const WALK_SPEED = 5.4;
const RUN_SPEED = 8.8;
const JUMP_SPEED = 9.0;
const GRAVITY = 26;
const TERMINAL_SPEED = 32;
const EPS = 1e-6;

export class Player {
  constructor(world = null) {
    this.world = world;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
  }

  eyeHeight() {
    return 1.62;
  }

  centerY() {
    return this.y + HEIGHT / 2;
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
  }

  collides(x, y, z) {
    if (!this.world) return false;
    const minX = x - RADIUS + EPS;
    const maxX = x + RADIUS - EPS;
    const minY = y + EPS;
    const maxY = y + HEIGHT - EPS;
    const minZ = z - RADIUS + EPS;
    const maxZ = z + RADIUS - EPS;
    for (let cx = Math.floor(minX); cx <= Math.floor(maxX); cx++) {
      for (let cy = Math.floor(minY); cy <= Math.floor(maxY); cy++) {
        for (let cz = Math.floor(minZ); cz <= Math.floor(maxZ); cz++) {
          if (this.world.isSolid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  moveHorizontal(axis, delta) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      const previous = this[axis];
      this[axis] += step;
      if (this.collides(this.x, this.y, this.z)) {
        this[axis] = previous;
        if (axis === 'x') this.vx = 0;
        else this.vz = 0;
        break;
      }
    }
  }

  moveVertical(delta) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      const previous = this.y;
      this.y += step;
      if (this.collides(this.x, this.y, this.z)) {
        this.y = previous;
        if (step < 0) this.grounded = true;
        this.vy = 0;
        break;
      }
    }
  }

  update(dt, { moveX = 0, moveZ = 0, jump = false, run = false } = {}) {
    const length = Math.hypot(moveX, moveZ);
    let wishX = 0;
    let wishZ = 0;
    if (length > 0) {
      wishX = moveX / Math.max(1, length);
      wishZ = moveZ / Math.max(1, length);
    }
    const speed = run ? RUN_SPEED : WALK_SPEED;
    const blend = Math.min(1, dt * (this.grounded ? 18 : 9));
    this.vx += (wishX * speed - this.vx) * blend;
    this.vz += (wishZ * speed - this.vz) * blend;

    if (jump && this.grounded) {
      this.vy = JUMP_SPEED;
      this.grounded = false;
    }

    this.vy -= GRAVITY * dt;
    if (this.vy < -TERMINAL_SPEED) this.vy = -TERMINAL_SPEED;

    this.grounded = false;
    this.moveHorizontal('x', this.vx * dt);
    this.moveHorizontal('z', this.vz * dt);
    this.moveVertical(this.vy * dt);
    if (!this.grounded && Math.abs(this.vy) < 2 && this.collides(this.x, this.y - 0.06, this.z)) {
      this.grounded = true;
      this.vy = 0;
    }
  }

  standing() {
    return this.grounded;
  }

  isInLava(world) {
    const feet = world.get(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z));
    const waist = world.get(Math.floor(this.x), Math.floor(this.y + 1.0), Math.floor(this.z));
    return feet === B.LAVA || waist === B.LAVA;
  }
}
