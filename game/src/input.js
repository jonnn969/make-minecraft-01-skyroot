// Keyboard, mouse and pointer lock, plus the voxel raycast the mining and building use.
// The DDA march walks cell boundaries instead of sampling points, so it always reports the
// exact block under the crosshair and the face it entered through.

export function raycast(world, origin, dir, maxDistance = 5) {
  let dx = dir[0];
  let dy = dir[1];
  let dz = dir[2];
  const len = Math.hypot(dx, dy, dz);
  if (len === 0) return null;
  dx /= len;
  dy /= len;
  dz /= len;

  let x = Math.floor(origin[0]);
  let y = Math.floor(origin[1]);
  let z = Math.floor(origin[2]);

  if (world.isSolid(x, y, z)) {
    return { x, y, z, id: world.get(x, y, z), normal: [0, 0, 0], distance: 0 };
  }

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX =
    stepX === 0 ? Infinity : stepX > 0 ? (x + 1 - origin[0]) * tDeltaX : (origin[0] - x) * tDeltaX;
  let tMaxY =
    stepY === 0 ? Infinity : stepY > 0 ? (y + 1 - origin[1]) * tDeltaY : (origin[1] - y) * tDeltaY;
  let tMaxZ =
    stepZ === 0 ? Infinity : stepZ > 0 ? (z + 1 - origin[2]) * tDeltaZ : (origin[2] - z) * tDeltaZ;

  let normal = [0, 0, 0];
  for (let i = 0; i < 512; i++) {
    let distance;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      distance = tMaxX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      distance = tMaxY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      distance = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }
    if (distance > maxDistance) return null;
    if (world.isSolid(x, y, z)) {
      return { x, y, z, id: world.get(x, y, z), normal, distance };
    }
  }
  return null;
}

export class Input {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.document = canvas.ownerDocument ?? document;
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
      if (!event.repeat) this.pressed.add(event.code);
      this.keys.add(event.code);
      if (/^Digit[1-9]$/.test(event.code)) this.slot = Number(event.code.slice(5)) - 1;
      if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    };
    this.onKeyUp = (event) => {
      this.keys.delete(event.code);
    };
    this.onBlur = () => {
      this.keys.clear();
      this.digging = false;
      this.placing = false;
    };
    this.onMouseDown = (event) => {
      if (!this.locked) {
        this.requestLock();
        event.preventDefault();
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
      this.locked = this.document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.digging = false;
        this.placing = false;
      }
    };

    const doc = this.document;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    doc.addEventListener('mousemove', this.onMouseMove);
    doc.addEventListener('pointerlockchange', this.onLockChange);
  }

  requestLock() {
    const canvas = this.canvas;
    if (!canvas.requestPointerLock) return;
    try {
      const result = canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // A browser may refuse without a fresh gesture; the next click tries again.
    }
  }

  releaseLock() {
    const doc = this.document;
    if (doc.pointerLockElement === this.canvas && doc.exitPointerLock) doc.exitPointerLock();
  }

  consumeLook() {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  movement() {
    const keys = this.keys;
    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    return {
      forward,
      strafe,
      jump: keys.has('Space'),
      run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    };
  }

  takeSlot() {
    const slot = this.slot;
    this.slot = -1;
    return slot;
  }

  consumePressed(code) {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  target(world, camera, maxDistance = 5) {
    return raycast(world, [camera.x, camera.y, camera.z], camera.forward(), maxDistance);
  }

  dispose() {
    const doc = this.document;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    doc.removeEventListener('mousemove', this.onMouseMove);
    doc.removeEventListener('pointerlockchange', this.onLockChange);
  }
}
