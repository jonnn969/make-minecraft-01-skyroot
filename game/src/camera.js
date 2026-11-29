// First-person camera with normal gravity: yaw around the world up axis, pitch up and down, never
// any roll. Yaw 0 looks down -Z, so the view matrix and the sky ray basis agree by construction.

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.yaw = 0;
    this.pitch = 0;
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
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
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

  viewMatrix() {
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);

    const r0 = [cy, 0, -sy];
    const r1 = [sp * sy, cp, sp * cy];
    const r2 = [cp * sy, -sp, cp * cy];
    const px = this.x;
    const py = this.y;
    const pz = this.z;

    return new Float32Array([
      r0[0], r1[0], r2[0], 0,
      r0[1], r1[1], r2[1], 0,
      r0[2], r1[2], r2[2], 0,
      -(r0[0] * px + r0[1] * py + r0[2] * pz),
      -(r1[0] * px + r1[1] * py + r1[2] * pz),
      -(r2[0] * px + r2[1] * py + r2[2] * pz),
      1,
    ]);
  }
}
