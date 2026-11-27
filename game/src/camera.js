// SKYROOT's first-person camera: a position, a yaw, a pitch and a roll. Yaw 0 looks down -Z, yaw
// turns left as it grows, pitch positive looks up, and roll tips the horizon a half turn when the
// player is in the sky's inverted gravity, so the world reads upside down for as long as the fall
// does. The camera never simulates anything: the game moves it and the renderer reads its matrix.
//
// Conventions match the renderer exactly: the world -> view rotation has rows
//   R0 = [ cos(yaw),             0,        -sin(yaw)            ]
//   R1 = [ sin(pitch)sin(yaw),  cos(pitch), sin(pitch)cos(yaw)  ]
//   R2 = [ cos(pitch)sin(yaw), -sin(pitch), cos(pitch)cos(yaw)  ]
// so the forward direction (view -Z) is -R2, the screen right (view +X) is R0, and screen up is R1.

const MAX_PITCH = Math.PI / 2 - 0.04;

export class Camera {
  constructor(position = { x: 0, y: 0, z: 0 }) {
    this.x = position.x;
    this.y = position.y;
    this.z = position.z;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    /** Vertical field of view, in degrees. */
    this.fov = 72;
  }

  setPosition(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  /** Turn by a mouse delta in pixels; yaw grows to the left, pitch grows upward. */
  look(dx, dy, sensitivity = 0.0022) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    if (this.pitch > MAX_PITCH) this.pitch = MAX_PITCH;
    if (this.pitch < -MAX_PITCH) this.pitch = -MAX_PITCH;
  }

  /** Set the roll directly: 0 upright, PI upside down. */
  setRoll(roll) {
    this.roll = roll;
  }

  /** Ease the roll toward upright or upside down as the gravity zone changes. */
  approachFlip(inverted, dt) {
    const target = inverted ? Math.PI : 0;
    const rate = Math.min(1, dt * 4);
    this.roll += (target - this.roll) * rate;
    if (Math.abs(target - this.roll) < 0.002) this.roll = target;
  }

  /** Unit forward vector, the direction the crosshair points. */
  forward() {
    const cp = Math.cos(this.pitch);
    return [-cp * Math.sin(this.yaw), Math.sin(this.pitch), -cp * Math.cos(this.yaw)];
  }

  /** Unit screen-right vector (ignores roll). */
  right() {
    return [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
  }

  /** Unit screen-up vector before roll. */
  up() {
    const sp = Math.sin(this.pitch);
    return [sp * Math.sin(this.yaw), Math.cos(this.pitch), sp * Math.cos(this.yaw)];
  }

  /** The camera's orthonormal frame, as arrays. */
  basis() {
    return { forward: this.forward(), right: this.right(), up: this.up() };
  }

  /** Column-major world -> view matrix, including the roll about the view axis. */
  viewMatrix() {
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cr = Math.cos(this.roll);
    const sr = Math.sin(this.roll);

    const r00 = cy, r01 = 0, r02 = -sy;
    const r10 = sp * sy, r11 = cp, r12 = sp * cy;
    const r20 = cp * sy, r21 = -sp, r22 = cp * cy;

    // Roll happens in view space: M = Rz(roll) * R.
    const m00 = cr * r00 - sr * r10;
    const m01 = cr * r01 - sr * r11;
    const m02 = cr * r02 - sr * r12;
    const m10 = sr * r00 + cr * r10;
    const m11 = sr * r01 + cr * r11;
    const m12 = sr * r02 + cr * r12;
    const m20 = r20;
    const m21 = r21;
    const m22 = r22;

    const tx = -(m00 * this.x + m01 * this.y + m02 * this.z);
    const ty = -(m10 * this.x + m11 * this.y + m12 * this.z);
    const tz = -(m20 * this.x + m21 * this.y + m22 * this.z);

    return new Float32Array([
      m00, m10, m20, 0,
      m01, m11, m21, 0,
      m02, m12, m22, 0,
      tx, ty, tz, 1,
    ]);
  }
}
