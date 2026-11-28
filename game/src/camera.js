// First-person camera. Yaw 0 looks down -Z; pitch is positive upward. The camera can also
// roll, which is what sells the moment gravity lets go: the whole view tips toward
// upside-down as you cross the line, then settles.

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.fov = 72;
  }

  setPosition(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  look(dx, dy, sensitivity = 0.0022) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.04;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;
    return this;
  }

  setRoll(roll) {
    this.roll = roll;
    return this;
  }

  // Ease the roll toward PI when gravity is flipped, back to 0 when it is normal.
  approachFlip(inverted, dt) {
    const target = inverted ? Math.PI : 0;
    this.roll += (target - this.roll) * Math.min(1, dt * 4);
    if (Math.abs(target - this.roll) < 0.002) this.roll = target;
    return this.roll;
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return [-cp * Math.sin(this.yaw), Math.sin(this.pitch), -cp * Math.cos(this.yaw)];
  }

  right() {
    return [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
  }

  up() {
    const sp = Math.sin(this.pitch);
    return [sp * Math.sin(this.yaw), Math.cos(this.pitch), sp * Math.cos(this.yaw)];
  }

  basis() {
    return { forward: this.forward(), right: this.right(), up: this.up() };
  }

  // Column-major view matrix: rows R0/R1/R2 from the yaw/pitch frame, roll applied in
  // view space, translation = -M * position.
  viewMatrix() {
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cr = Math.cos(this.roll);
    const sr = Math.sin(this.roll);

    const r0 = [cy, 0, -sy];
    const r1 = [sp * sy, cp, sp * cy];
    const r2 = [cp * sy, -sp, cp * cy];

    const m0 = [0, 0, 0];
    const m1 = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      m0[i] = cr * r0[i] - sr * r1[i];
      m1[i] = sr * r0[i] + cr * r1[i];
    }
    const rows = [m0, m1, r2];
    const pos = [this.x, this.y, this.z];
    const t = [0, 0, 0];
    for (let i = 0; i < 3; i++) t[i] = -(rows[i][0] * pos[0] + rows[i][1] * pos[1] + rows[i][2] * pos[2]);

    return new Float32Array([
      rows[0][0], rows[1][0], rows[2][0], 0,
      rows[0][1], rows[1][1], rows[2][1], 0,
      rows[0][2], rows[1][2], rows[2][2], 0,
      t[0], t[1], t[2], 1,
    ]);
  }
}
