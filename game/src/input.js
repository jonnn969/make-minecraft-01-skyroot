// Keyboard and mouse for SKYROOT. Movement is held keys (WASD/arrows, shift to run, space to jump),
// looking is pointer-locked mouse movement, the left button digs and the right button places, and
// digits 1 to 9 choose a hotbar slot. The class only collects state: the game applies look deltas
// to the camera and asks for a target with the raycast helper.

/**
 * March a ray through the voxel grid and return the first solid cell it enters, with the face normal
 * and the distance travelled, or null. `origin` is {x,y,z}, `dir` a direction (need not be normalised),
 * `maxDistance` in blocks.
 */
export function raycast(world, origin, dir, maxDistance = 5) {
  const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const dx = dir[0] / length;
  const dy = dir[1] / length;
  const dz = dir[2] / length;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  if (world.isSolid(x, y, z)) {
    return { x, y, z, id: world.get(x, y, z), normal: [0, 0, 0], distance: 0 };
  }

  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const stepZ = Math.sign(dz);
  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(dx);
  let tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(dy);
  let tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(dz);

  let normal = [0, 0, 0];
  let travelled = 0;

  for (let guard = 0; guard < 512; guard += 1) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      travelled = tMaxX;
      if (travelled > maxDistance) break;
      x += stepX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      travelled = tMaxY;
      if (travelled > maxDistance) break;
      y += stepY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      travelled = tMaxZ;
      if (travelled > maxDistance) break;
      z += stepZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }
    if (world.isSolid(x, y, z)) {
      return { x, y, z, id: world.get(x, y, z), normal, distance: travelled };
    }
  }
  return null;
}

export class Input {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.sensitivity = options.sensitivity ?? 0.0022;
    this.keys = new Set();
    this.pressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.digging = false;
    this.placing = false;
    this.slot = -1;
    this.locked = false;

    this.onKeyDown = (event) => {
      this.keys.add(event.code);
      if (!event.repeat) this.pressed.add(event.code);
      if (/^Digit[1-9]$/.test(event.code)) this.slot = Number(event.code.slice(5)) - 1;
      if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    };
    this.onKeyUp = (event) => this.keys.delete(event.code);
    this.onBlur = () => {
      this.keys.clear();
      this.digging = false;
      this.placing = false;
    };
    this.onMouseDown = (event) => {
      if (!this.locked) {
        this.requestLock();
        return;
      }
      if (event.button === 0) this.digging = true;
      if (event.button === 2) this.placing = true;
      event.preventDefault();
    };
    this.onMouseUp = (event) => {
      if (event.button === 0) this.digging = false;
      if (event.button === 2) this.placing = false;
    };
    this.onContextMenu = (event) => event.preventDefault();
    this.onMouseMove = (event) => {
      if (!this.locked) return;
      this.lookX += event.movementX ?? 0;
      this.lookY += event.movementY ?? 0;
    };
    this.onLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.digging = false;
        this.placing = false;
      }
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onLockChange);
    canvas.addEventListener('mousedown', this.onMouseDown);
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  /** Ask for pointer lock; browsers only grant this from a user gesture such as a click. */
  requestLock() {
    if (this.canvas.requestPointerLock) {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Take the mouse movement since the last frame, in pixels, and reset it. */
  consumeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  /** Held movement: forward is W/up, strafe is D/right, both in -1..1. */
  movement() {
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    return { forward, strafe };
  }

  get jump() {
    return this.keys.has('Space');
  }

  get run() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  /** Take the hotbar slot a digit asked for (0..8), or -1. */
  takeSlot() {
    const slot = this.slot;
    this.slot = -1;
    return slot;
  }

  /** True once for a key press since this was last asked. */
  consumePressed(code) {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  /** The block the camera's crosshair reaches, up to 5 blocks away. */
  target(world, camera, maxDistance = 5) {
    return raycast(world, camera, camera.forward(), maxDistance);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }
}
