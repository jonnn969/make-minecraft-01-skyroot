// Keyboard, mouse and pointer-lock input, plus the voxel DDA raycast that finds the block the player
// is looking at. The raycast walks grid cells Amanatides & Woo style, so it never misses thin walls.
import { isSolid } from './blocks.js';

export function raycast(world, origin, dir, maxDistance = 5) {
  const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const dx = dir[0] / length;
  const dy = dir[1] / length;
  const dz = dir[2] / length;
  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];

  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const idHere = world.get(x, y, z);
  if (isSolid(idHere)) {
    return { x, y, z, id: idHere, normal: [0, 0, 0], distance: 0 };
  }

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX = stepX === 0 ? Infinity : stepX > 0 ? (x + 1 - ox) / dx : (ox - x) / -dx;
  let tMaxY = stepY === 0 ? Infinity : stepY > 0 ? (y + 1 - oy) / dy : (oy - y) / -dy;
  let tMaxZ = stepZ === 0 ? Infinity : stepZ > 0 ? (z + 1 - oz) / dz : (oz - z) / -dz;

  let normal = [0, 0, 0];
  for (let i = 0; i < 512; i++) {
    let t;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }
    if (t > maxDistance) return null;
    const id = world.get(x, y, z);
    if (isSolid(id)) {
      return { x, y, z, id, normal, distance: t };
    }
  }
  return null;
}

export class Input {
  constructor(canvas, { sensitivity = 0.0022, onSlot = null } = {}) {
    this.canvas = canvas;
    this.sensitivity = sensitivity;
    this.keys = new Set();
    this.pressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.digging = false;
    this.placing = false;
    this.slot = -1;
    this.locked = false;
    this.skipMoves = 0;
    this.onSlot = onSlot;

    this.handlers = {
      keydown: (event) => {
        if (!this.keys.has(event.code)) this.pressed.add(event.code);
        this.keys.add(event.code);
        const match = /^Digit([1-9])$/.exec(event.code);
        if (match) {
          this.takeSlot();
          this.slot = Number(match[1]) - 1;
          if (this.onSlot) this.onSlot(this.slot);
        }
        if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
      },
      keyup: (event) => {
        this.keys.delete(event.code);
      },
      blur: () => {
        this.keys.clear();
        this.digging = false;
        this.placing = false;
      },
      mousedown: (event) => {
        if (!this.locked) {
          this.requestLock();
          return;
        }
        if (event.button === 0) this.digging = true;
        else if (event.button === 2) this.placing = true;
        event.preventDefault();
      },
      mouseup: (event) => {
        if (event.button === 0) this.digging = false;
        else if (event.button === 2) this.placing = false;
      },
      contextmenu: (event) => {
        event.preventDefault();
      },
      mousemove: (event) => {
        if (!this.locked) return;
        // Entering pointer lock can report the cursor's screen position as one huge movement; the
        // first couple of events are discarded and any remaining jump is clamped so the view never
        // snaps. Real mouse motion below the clamp is untouched.
        if (this.skipMoves > 0) {
          this.skipMoves -= 1;
          return;
        }
        const mx = event.movementX ?? 0;
        const my = event.movementY ?? 0;
        if (Math.abs(mx) > 100 || Math.abs(my) > 100) return;
        this.lookX += mx;
        this.lookY += my;
      },
      pointerlockchange: () => {
        this.locked = document.pointerLockElement === this.canvas;
        if (this.locked) {
          this.lookX = 0;
          this.lookY = 0;
          this.skipMoves = 2;
        } else {
          this.digging = false;
          this.placing = false;
        }
      },
    };

    // Keys belong to the window: the canvas cannot hold focus while the pointer is locked, so a
    // canvas-only listener would swallow WASD and Space in the middle of play.
    for (const [name, handler] of Object.entries(this.handlers)) {
      if (name === 'keydown' || name === 'keyup' || name === 'blur') window.addEventListener(name, handler);
      else if (name === 'pointerlockchange') document.addEventListener(name, handler);
      else this.canvas.addEventListener(name, handler);
    }
  }

  requestLock() {
    try {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // A browser without pointer lock still plays with clicks; nothing to recover.
    }
  }

  releaseLock() {
    try {
      document.exitPointerLock?.();
    } catch {
      // ignore
    }
  }

  consumeLook() {
    const dx = this.lookX;
    const dy = this.lookY;
    this.lookX = 0;
    this.lookY = 0;
    return { dx, dy };
  }

  movement() {
    const on = (codes) => codes.some((code) => this.keys.has(code));
    return {
      forward: (on(['KeyW', 'ArrowUp']) ? 1 : 0) - (on(['KeyS', 'ArrowDown']) ? 1 : 0),
      strafe: (on(['KeyD', 'ArrowRight']) ? 1 : 0) - (on(['KeyA', 'ArrowLeft']) ? 1 : 0),
      jump: on(['Space']),
      run: on(['ShiftLeft', 'ShiftRight']),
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
    for (const [name, handler] of Object.entries(this.handlers)) {
      if (name === 'keydown' || name === 'keyup' || name === 'blur') window.removeEventListener(name, handler);
      else if (name === 'pointerlockchange') document.removeEventListener(name, handler);
      else this.canvas.removeEventListener(name, handler);
    }
    this.keys.clear();
    this.pressed.clear();
  }
}
