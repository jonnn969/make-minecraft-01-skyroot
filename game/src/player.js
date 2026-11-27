// The player's body: a 0.6 x 1.8 x 0.6 box that walks, runs, jumps, swims and — above the
// boundary worldgen calls GRAVITY_LINE — falls upward toward the floating islands.
//
// The gravity zone is decided every step from the body's centre: below the line gravity pulls down,
// above it gravity pulls up, and the jump pushes the other way. Collision is resolved one axis at a
// time against the World's solid cells, in small substeps so a fast fall cannot tunnel through a
// thin island. Skyroot and its canopy can be climbed: holding jump beside one lifts the body, which
// is how a player gets from the mainland up to the inverted zone.

import { B } from './blocks.js';
import { GRAVITY_LINE as BOUNDARY } from './worldgen.js';

export const PLAYER_RADIUS = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const WALK_SPEED = 5.2;
export const RUN_SPEED = 8.6;
export const JUMP_SPEED = 8.8;
export const GRAVITY = 26;
export const CLIMB_SPEED = 4.4;
export const TERMINAL_SPEED = 30;

export class Player {
  constructor(world, spawn = { x: 0, y: 40, z: 0 }) {
    this.world = world;
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    this.inverted = false;
    this.inWater = false;
    this.climbing = false;
    this.zone = 'normal';
  }

  reset(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    this.inWater = false;
    this.climbing = false;
  }

  centerY() {
    return this.y + PLAYER_HEIGHT / 2;
  }

  /** True when the body is on (or above) the line where gravity turns over. */
  isInverted() {
    return this.centerY() > BOUNDARY;
  }

  /** Camera height above the feet: the head is at the top normally, at the bottom when upside down. */
  eyeHeight() {
    return this.inverted ? 0.38 : 1.62;
  }

  /** True if the box at this position overlaps any solid cell. */
  collides(x, y, z) {
    const minX = Math.floor(x - PLAYER_RADIUS + 1e-6);
    const maxX = Math.floor(x + PLAYER_RADIUS - 1e-6);
    const minY = Math.floor(y + 1e-6);
    const maxY = Math.floor(y + PLAYER_HEIGHT - 1e-6);
    const minZ = Math.floor(z - PLAYER_RADIUS + 1e-6);
    const maxZ = Math.floor(z + PLAYER_RADIUS - 1e-6);
    for (let cy = minY; cy <= maxY; cy += 1) {
      for (let cz = minZ; cz <= maxZ; cz += 1) {
        for (let cx = minX; cx <= maxX; cx += 1) {
          if (this.world.isSolid(cx, cy, cz)) return true;
        }
      }
    }
    return false;
  }

  /** True when any skyroot trunk or canopy touches the body (a little beyond the box). */
  nearSkyroot() {
    const r = PLAYER_RADIUS + 0.3;
    const minX = Math.floor(this.x - r);
    const maxX = Math.floor(this.x + r);
    const minY = Math.floor(this.y - 0.25);
    const maxY = Math.floor(this.y + PLAYER_HEIGHT + 0.25);
    const minZ = Math.floor(this.z - r);
    const maxZ = Math.floor(this.z + r);
    for (let cy = minY; cy <= maxY; cy += 1) {
      for (let cz = minZ; cz <= maxZ; cz += 1) {
        for (let cx = minX; cx <= maxX; cx += 1) {
          const id = this.world.get(cx, cy, cz);
          if (id === B.SKYROOT || id === B.CANOPY) return true;
        }
      }
    }
    return false;
  }

  /** Move along one horizontal axis, stopping at the first solid cell. */
  moveHorizontal(axis, delta) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    const step = delta / steps;
    for (let i = 0; i < steps; i += 1) {
      const nx = this.x + (axis === 'x' ? step : 0);
      const nz = this.z + (axis === 'z' ? step : 0);
      if (!this.collides(nx, this.y, nz)) {
        this.x = nx;
        this.z = nz;
      } else {
        if (axis === 'x') this.vx = 0;
        else this.vz = 0;
        return;
      }
    }
  }

  /** Move vertically, landing on a ceiling when gravity pulls up and on a floor when it pulls down. */
  moveVertical(delta, gravityDir) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
    const step = delta / steps;
    for (let i = 0; i < steps; i += 1) {
      const ny = this.y + step;
      if (!this.collides(this.x, ny, this.z)) {
        this.y = ny;
      } else {
        if (Math.sign(this.vy) === gravityDir) this.grounded = true;
        this.vy = 0;
        return;
      }
    }
  }

  /**
   * Advance one fixed step. `controls` carries the already-yaw-rotated wish direction
   * (`moveX`, `moveZ`), `jump` and `run`. Returns true when the gravity zone changed this step.
   */
  update(dt, controls = {}) {
    const wasInverted = this.inverted;
    this.inverted = this.isInverted();
    this.zone = this.inverted ? 'inverted' : 'normal';
    const gravityDir = this.inverted ? 1 : -1;

    // A little push out of a block that grew into the body, so the player is never trapped.
    if (this.collides(this.x, this.y, this.z)) {
      for (let lift = 0.2; lift <= 2; lift += 0.2) {
        if (!this.collides(this.x, this.y + gravityDir * lift, this.z)) {
          this.y += gravityDir * lift;
          break;
        }
      }
    }

    // Horizontal wish direction, normalised so diagonals are not faster.
    let wishX = controls.moveX ?? 0;
    let wishZ = controls.moveZ ?? 0;
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 1) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }
    const speed = controls.run ? RUN_SPEED : WALK_SPEED;
    const blend = Math.min(1, dt * (this.grounded ? 18 : 9));
    this.vx += (wishX * speed - this.vx) * blend;
    this.vz += (wishZ * speed - this.vz) * blend;

    const feet = Math.floor(this.y + 0.2);
    const waist = Math.floor(this.y + PLAYER_HEIGHT * 0.5);
    this.inWater =
      this.world.get(Math.floor(this.x), feet, Math.floor(this.z)) === B.WATER ||
      this.world.get(Math.floor(this.x), waist, Math.floor(this.z)) === B.WATER;

    // Vertical: climb, swim or fall, with gravity pointing wherever the zone says.
    this.climbing = false;
    if (controls.jump && this.nearSkyroot()) {
      this.climbing = true;
      this.vy = CLIMB_SPEED;
      this.grounded = false;
    } else if (this.inWater) {
      this.vy += gravityDir * 9 * dt;
      this.vy *= 0.9;
      if (controls.jump) this.vy = -gravityDir * 3.6;
      this.vy = Math.max(-4, Math.min(4, this.vy));
    } else {
      if (controls.jump && this.grounded) this.vy = -gravityDir * JUMP_SPEED;
      this.vy += gravityDir * GRAVITY * dt;
      this.vy = Math.max(-TERMINAL_SPEED, Math.min(TERMINAL_SPEED, this.vy));
    }

    this.grounded = false;
    this.moveHorizontal('x', this.vx * dt);
    this.moveHorizontal('z', this.vz * dt);
    this.moveVertical(this.vy * dt, gravityDir);

    // Standing still on a surface also counts as grounded (the vertical move may be zero).
    if (!this.grounded && Math.abs(this.vy) < 0.001) {
      if (this.collides(this.x, this.y + gravityDir * 0.06, this.z)) this.grounded = true;
    }

    return this.inverted !== wasInverted;
  }

  /** Whether the feet are resting on a surface (a floor below, or a ceiling above when inverted). */
  standing() {
    return this.grounded;
  }
}
