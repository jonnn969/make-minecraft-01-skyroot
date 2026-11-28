// The player's body: a 0.6 x 1.8 x 0.6 box that walks, runs, jumps, swims and climbs.
// It has one unusual rule: its zone depends on whether its centre is above the gravity
// line, and in the sky zone gravity pulls upward instead of down.

import { B } from './blocks.js';
import { GRAVITY_BOUNDARY } from './config.js';

export const RADIUS = 0.3;
export const HEIGHT = 1.8;
export const WALK_SPEED = 5.2;
export const RUN_SPEED = 8.6;
export const JUMP_SPEED = 8.8;
export const GRAVITY = 26;
export const CLIMB_SPEED = 4.4;
export const TERMINAL_SPEED = 30;

const EPS = 1e-6;

export class Player {
  constructor(world, spawn) {
    this.world = world;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    this.inWater = false;
    this.climbing = false;
    this.inverted = false;
    this.reset(spawn);
  }

  // Gravity pulls up once the body centre crosses the line.
  get invertedNow() {
    return this.y + HEIGHT / 2 > GRAVITY_BOUNDARY;
  }

  eyeHeight() {
    return this.inverted ? 0.38 : 1.62;
  }

  centerY() {
    return this.y + HEIGHT / 2;
  }

  standing() {
    return this.grounded;
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    this.inverted = this.invertedNow;
    return this;
  }

  // True when the body box at (x, y, z) overlaps any solid cell.
  collides(x, y, z) {
    const world = this.world;
    const minX = Math.floor(x - RADIUS + EPS);
    const maxX = Math.floor(x + RADIUS - EPS);
    const minY = Math.floor(y + EPS);
    const maxY = Math.floor(y + HEIGHT - EPS);
    const minZ = Math.floor(z - RADIUS + EPS);
    const maxZ = Math.floor(z + RADIUS - EPS);
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        for (let cx = minX; cx <= maxX; cx++) {
          if (world.isSolid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  nearSkyroot() {
    const world = this.world;
    const minX = Math.floor(this.x - RADIUS - 0.3);
    const maxX = Math.floor(this.x + RADIUS + 0.3);
    const minY = Math.floor(this.y - 0.3);
    const maxY = Math.floor(this.y + HEIGHT + 0.3);
    const minZ = Math.floor(this.z - RADIUS - 0.3);
    const maxZ = Math.floor(this.z + RADIUS + 0.3);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const id = world.get(x, y, z);
          if (id === B.SKYROOT || id === B.CANOPY) return true;
        }
      }
    }
    return false;
  }

  // Axis moves are cut into small steps so a fast fall can never tunnel a block.
  moveHorizontal(axis, delta) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      if (axis === 'x') {
        if (this.collides(this.x + step, this.y, this.z)) {
          this.vx = 0;
          return;
        }
        this.x += step;
      } else {
        if (this.collides(this.x, this.y, this.z + step)) {
          this.vz = 0;
          return;
        }
        this.z += step;
      }
    }
  }

  // gravityDir is +1 when gravity pulls up (inverted) and -1 when it pulls down.
  moveVertical(delta, gravityDir) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      if (this.collides(this.x, this.y + step, this.z)) {
        if (Math.sign(step) === Math.sign(gravityDir)) this.grounded = true;
        this.vy = 0;
        return;
      }
      this.y += step;
    }
  }

  update(dt, { moveX = 0, moveZ = 0, jump = false, run = false } = {}) {
    const wasInverted = this.inverted;
    const world = this.world;

    // Push out of a block that grew into the body: try up against gravity first.
    if (this.collides(this.x, this.y, this.z)) {
      const gravityDir = this.invertedNow ? 1 : -1;
      let freed = false;
      for (let k = 1; k <= 2 && !freed; k++) {
        const y = this.y - gravityDir * k;
        if (!this.collides(this.x, y, this.z)) {
          this.y = y;
          freed = true;
        }
      }
      if (!freed) {
        for (let k = 1; k <= 2 && !freed; k++) {
          const y = this.y + gravityDir * k;
          if (!this.collides(this.x, y, this.z)) {
            this.y = y;
            freed = true;
          }
        }
      }
    }

    const gravityDir = this.inverted ? 1 : -1;

    // Water at the feet or the waist.
    const feet = world.get(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z));
    const waist = world.get(Math.floor(this.x), Math.floor(this.y + 0.9), Math.floor(this.z));
    this.inWater = feet === B.WATER || waist === B.WATER;

    // Horizontal: blend toward the wish direction rather than snapping to it.
    let wx = moveX;
    let wz = moveZ;
    const len = Math.hypot(wx, wz);
    if (len > 1) {
      wx /= len;
      wz /= len;
    }
    const speed = run ? RUN_SPEED : WALK_SPEED;
    const rate = this.grounded ? 18 : 9;
    const blend = Math.min(1, dt * rate);
    this.vx += (wx * speed - this.vx) * blend;
    this.vz += (wz * speed - this.vz) * blend;

    this.climbing = false;
    if (jump && this.nearSkyroot()) {
      // A skyroot ladder: hold jump to ride it up, against gravity.
      this.climbing = true;
      this.vy = -gravityDir * CLIMB_SPEED;
    } else if (this.inWater) {
      this.vy += gravityDir * 9 * dt;
      this.vy *= 0.9;
      if (jump) this.vy = -gravityDir * 3.6;
      if (this.vy > 4) this.vy = 4;
      if (this.vy < -4) this.vy = -4;
    } else {
      if (jump && this.grounded) {
        this.vy = -gravityDir * JUMP_SPEED;
        this.grounded = false;
      }
      this.vy += gravityDir * GRAVITY * dt;
      if (this.vy > TERMINAL_SPEED) this.vy = TERMINAL_SPEED;
      if (this.vy < -TERMINAL_SPEED) this.vy = -TERMINAL_SPEED;
    }

    this.grounded = false;
    this.moveHorizontal('x', this.vx * dt);
    this.moveHorizontal('z', this.vz * dt);
    this.moveVertical(this.vy * dt, gravityDir);

    // Standing still on a surface still counts as grounded.
    if (!this.grounded && this.collides(this.x, this.y + gravityDir * 0.02, this.z)) {
      this.grounded = true;
    }

    this.inverted = this.invertedNow;
    return this.inverted !== wasInverted;
  }
}
