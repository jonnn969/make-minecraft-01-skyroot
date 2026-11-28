// The rules of SKYROOT: title / play / won, mining and building, crystal collection, the
// portal, skyroot growth, respawning and the gravity twist. The renderer, HUD, input and
// audio are all driven from here; main.js only steps and paints.

import { B, BLOCKS, blockName } from './blocks.js';
import {
  HOTBAR,
  SKYROOT_GROWTH_INTERVAL,
  SKYROOT_MAX_HEIGHT,
  CRYSTAL_GOAL,
  CAMERA_FOV,
  REACH,
  MOUSE_SENSITIVITY,
} from './config.js';
import { generateWorld } from './worldgen.js';
import { Player } from './player.js';
import { Camera } from './camera.js';
import { Renderer } from './gl.js';
import { Hud } from './hud.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';

const TOTAL_CRYSTALS = 5;
const DIG_DELAY = 0.18;
const PLACE_DELAY = 0.2;
// Growth timing comes from config.js, so the tuning file stays the one place to change it.
const GROWTH_TIME = SKYROOT_GROWTH_INTERVAL;
const GROWTH_HEIGHT = SKYROOT_MAX_HEIGHT;

const START_INVENTORY = {
  [B.SKYROOT]: 8,
  [B.DIRT]: 24,
  [B.STONE]: 18,
  [B.SAND]: 12,
  [B.WOOD]: 10,
  [B.LEAVES]: 12,
  [B.CANOPY]: 6,
  [B.GRASS]: 16,
  [B.CRYSTAL]: 0,
};

const keyOf = (x, y, z) => `${x},${y},${z}`;

const clockText = (seconds) => {
  const whole = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}`;
};

export class Game {
  constructor({ canvas, seed = 7, document }) {
    this.canvas = canvas;
    this.document = document ?? window.document;
    this.seed = seed;
    this.renderer = new Renderer().init(canvas);
    this.hud = new Hud(this.document);
    this.audio = new AudioSys();
    this.input = new Input(canvas, { sensitivity: MOUSE_SENSITIVITY });
    this.mode = 'title';
    this.time = 0;
    this.message = '';
    this.messageTimer = 0;
    this.help = false;
    this.selected = 0;
    this.digTimer = 0;
    this.placeTimer = 0;
    this.target = null;
    this.meshDirty = true;
    this.stats = { dug: 0, placed: 0 };
    this.build();
  }

  build() {
    this.world = generateWorld(this.seed);
    this.spawn = { ...this.world.meta.spawn };
    this.player = new Player(this.world, this.spawn);
    this.camera = new Camera();
    this.camera.fov = CAMERA_FOV;
    this.camera.setPosition(this.player.x, this.player.y + 1.62, this.player.z);
    this.camera.yaw = 0;
    this.camera.pitch = 0.04;
    this.camera.roll = 0;

    this.crystals = 0;
    this.crystalTotal = this.world.meta.crystals.length;
    this.naturalCrystals = new Set(this.world.meta.crystals.map(([x, y, z]) => keyOf(x, y, z)));
    this.portalCells = this.world.meta.portal.interior.map(([x, y, z]) => ({ x, y, z }));
    this.portalOpen = false;

    this.inventory = { ...START_INVENTORY };
    this.selected = 0;
    this.stats = { dug: 0, placed: 0 };
    this.digTimer = 0;
    this.placeTimer = 0;
    this.meshDirty = true;
    this.target = null;
    this.help = false;

    this.growth = this.world.meta.skyrootSpots.map((spot, index) => ({
      x: spot.x,
      y: spot.y + 1,
      z: spot.z,
      ticks: 0,
      timer: 0.9 + index * 0.15,
    }));

    const portal = this.world.meta.portal;
    this.renderer.portal = [portal.x, portal.y + 2, portal.z];
    this.setPortalGlow(0);
    this.renderer.world = this.world;
    this.renderer.rebuild();
  }

  start() {
    this.mode = 'play';
    this.camera.setPosition(this.player.x, this.player.y + this.player.eyeHeight(), this.player.z);
    this.camera.yaw = 0;
    this.camera.pitch = 0.04;
    this.camera.roll = 0;
    this.audio.resume();
    this.audio.playPortal();
    this.input.requestLock();
    this.toast('Find the five sky crystals. Plant skyroot to reach the floating islands.', 7);
  }

  restart() {
    this.build();
    this.mode = 'play';
    this.camera.setPosition(this.player.x, this.player.y + this.player.eyeHeight(), this.player.z);
    this.camera.yaw = 0;
    this.camera.pitch = 0.04;
    this.camera.roll = 0;
    this.audio.resume();
    this.audio.playPortal();
    this.input.requestLock();
    this.toast('A new sky. Find the five crystals.', 6);
  }

  toast(message, seconds = 3.5) {
    this.message = message;
    this.messageTimer = seconds;
  }

  setPortalGlow(crystals) {
    this.renderer.portalGlow = this.portalOpen ? 2.3 : 0.18 + crystals * 0.34;
  }

  hudState() {
    return {
      mode: this.mode,
      crystals: this.crystals,
      crystalTotal: TOTAL_CRYSTALS,
      gravity: this.player.inverted ? 'FLIPPED' : 'NORMAL',
      hotbar: HOTBAR.map((id) => ({
        id,
        name: blockName(id),
        color: BLOCKS[id].color,
        count: this.inventory[id] ?? 0,
      })),
      slot: this.selected,
      message: this.messageTimer > 0 ? this.message : '',
      targetName: this.target ? blockName(this.target.id) : '',
      portalOpen: this.portalOpen,
      help: this.help,
      winStats: `Time ${clockText(this.time)} · ${this.stats.dug} blocks mined · ${this.stats.placed} placed`,
    };
  }

  addToInventory(id) {
    const type = id === B.GRASS ? B.DIRT : id;
    if (type === B.AIR) return;
    this.inventory[type] = (this.inventory[type] ?? 0) + 1;
  }

  overlapsCell(cell) {
    const p = this.player;
    const r = 0.3;
    return (
      cell.x + 1 > p.x - r &&
      cell.x < p.x + r &&
      cell.y + 1 > p.y &&
      cell.y < p.y + 1.8 &&
      cell.z + 1 > p.z - r &&
      cell.z < p.z + r
    );
  }

  inPortal() {
    if (!this.portalOpen) return false;
    return this.portalCells.some((cell) => this.overlapsCell(cell));
  }

  tryDig() {
    if (this.digTimer > 0) return;
    const target = this.target;
    if (!target) return;
    const block = BLOCKS[target.id];
    if (!block || !block.breakable) return;
    this.world.set(target.x, target.y, target.z, B.AIR);
    this.meshDirty = true;
    this.digTimer = DIG_DELAY;
    this.stats.dug++;
    this.audio.playDig();
    if (this.naturalCrystals.has(keyOf(target.x, target.y, target.z))) {
      this.collectCrystal(target.x, target.y, target.z);
    } else {
      this.addToInventory(target.id);
    }
  }

  tryPlace() {
    if (this.placeTimer > 0) return;
    const target = this.target;
    if (!target) return;
    const id = HOTBAR[this.selected];
    if ((this.inventory[id] ?? 0) <= 0) {
      this.toast(`No ${blockName(id)} left — mine some first.`);
      return;
    }
    const cell = {
      x: target.x + target.normal[0],
      y: target.y + target.normal[1],
      z: target.z + target.normal[2],
    };
    if (this.world.get(cell.x, cell.y, cell.z) !== B.AIR) return;
    if (this.overlapsCell(cell)) return;
    this.world.set(cell.x, cell.y, cell.z, id);
    this.inventory[id]--;
    this.stats.placed++;
    this.placeTimer = PLACE_DELAY;
    this.meshDirty = true;
    this.audio.playPlace();
    if (id === B.SKYROOT) {
      this.growth.push({ x: cell.x, y: cell.y + 1, z: cell.z, ticks: 0, timer: GROWTH_TIME });
      this.toast('Skyroot planted — it climbs on its own. Hold jump beside it to ride up.', 5);
    }
  }

  collectCrystal(x, y, z) {
    this.world.set(x, y, z, B.AIR);
    this.meshDirty = true;
    this.naturalCrystals.delete(keyOf(x, y, z));
    this.crystals++;
    this.inventory[B.CRYSTAL] = (this.inventory[B.CRYSTAL] ?? 0) + 1;
    this.setPortalGlow(this.crystals);
    this.audio.playCrystal();
    if (this.crystals >= CRYSTAL_GOAL) {
      this.activatePortal();
      return;
    }
    const notes = [
      'the portal stirs',
      'the portal hums louder',
      'light leaks through the arch',
      'the arch is almost awake',
    ];
    this.hud.flashCrystal();
    this.toast(`Crystal ${this.crystals}/${CRYSTAL_GOAL} — ${notes[this.crystals - 1] ?? 'the arch is almost awake'}`, 4);
  }

  activatePortal() {
    for (const [x, y, z] of this.world.meta.portal.interior) {
      this.world.set(x, y, z, B.PORTAL);
    }
    this.portalOpen = true;
    this.meshDirty = true;
    this.setPortalGlow(this.crystals);
    this.hud.flashCrystal();
    this.audio.playPortal();
    this.toast('The Sky Portal is open — step through the arch.', 4);
  }

  collectTouchingCrystals() {
    const p = this.player;
    const found = [];
    for (let y = Math.floor(p.y - 0.2); y <= Math.floor(p.y + 1.95); y++) {
      for (let z = Math.floor(p.z - 0.55); z <= Math.floor(p.z + 0.55); z++) {
        for (let x = Math.floor(p.x - 0.55); x <= Math.floor(p.x + 0.55); x++) {
          if (this.naturalCrystals.has(keyOf(x, y, z))) found.push([x, y, z]);
        }
      }
    }
    for (const [x, y, z] of found) this.collectCrystal(x, y, z);
  }

  updateGrowth(dt) {
    const survivors = [];
    for (const shoot of this.growth) {
      shoot.timer -= dt;
      let alive = true;
      while (shoot.timer <= 0) {
        if (shoot.y >= this.world.height - 2 || this.world.get(shoot.x, shoot.y, shoot.z) !== B.AIR) {
          alive = false;
          break;
        }
        const id = shoot.ticks >= GROWTH_HEIGHT - 1 ? B.CRYSTAL : B.SKYROOT;
        this.world.set(shoot.x, shoot.y, shoot.z, id);
        shoot.ticks++;
        shoot.y++;
        shoot.timer += GROWTH_TIME;
        this.meshDirty = true;
        if (shoot.ticks >= GROWTH_HEIGHT) {
          alive = false;
          break;
        }
      }
      if (alive) survivors.push(shoot);
    }
    this.growth = survivors;
  }

  respawn(reason) {
    this.player.reset(this.spawn);
    this.player.vy = 0;
    this.camera.roll = 0;
    this.camera.setPosition(this.player.x, this.player.y + this.player.eyeHeight(), this.player.z);
    this.audio.playJump();
    this.toast(reason, 4);
  }

  updateTitleCamera() {
    const angle = this.time * 0.06;
    const cx = 62;
    const cy = 37 + Math.sin(angle * 1.7) * 5;
    const cz = 62;
    this.camera.setPosition(cx + Math.cos(angle) * 64, cy + 8, cz + Math.sin(angle) * 64);
    const tx = 52;
    const ty = 47;
    const tz = 52;
    const dx = tx - this.camera.x;
    const dy = ty - this.camera.y;
    const dz = tz - this.camera.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    this.camera.yaw = Math.atan2(-dx / len, -dz / len);
    this.camera.pitch = Math.asin(dy / len);
    this.camera.roll = 0;
  }

  update(dt) {
    this.time += dt;
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.message = '';
    }

    if (this.mode === 'title') {
      if (this.input.consumePressed('Space') || this.input.consumePressed('Enter')) {
        this.start();
      } else if (this.input.locked) {
        this.start();
      } else {
        this.updateTitleCamera();
        this.renderer.highlight = null;
        this.hud.update(this.hudState());
        return;
      }
    }

    if (this.mode === 'won') {
      if (this.input.consumePressed('KeyR')) this.restart();
      this.renderer.highlight = null;
      this.hud.update(this.hudState());
      return;
    }

    // ---- play ----
    if (this.input.locked) {
      const look = this.input.consumeLook();
      this.camera.look(look.x, look.y, this.input.sensitivity);
    } else {
      this.input.consumeLook();
    }

    const slot = this.input.takeSlot();
    if (slot >= 0 && slot < HOTBAR.length) this.selected = slot;

    if (this.input.consumePressed('KeyH')) this.help = !this.help;
    if (this.input.consumePressed('KeyR') && !this.input.locked) this.restart();

    const move = this.input.movement();
    const yaw = this.camera.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const moveX = fx * move.forward + rx * move.strafe;
    const moveZ = fz * move.forward + rz * move.strafe;

    const flipped = this.player.update(dt, {
      moveX,
      moveZ,
      jump: move.jump,
      run: move.run,
    });
    if (flipped) {
      const message = this.player.inverted
        ? 'GRAVITY FLIPPED — the sky pulls you up'
        : 'GRAVITY NORMAL — the ground has you again';
      this.toast(message, 4);
      this.audio.playJump();
    }

    this.camera.setPosition(this.player.x, this.player.y + this.player.eyeHeight(), this.player.z);
    this.camera.approachFlip(this.player.inverted, dt);

    if (this.player.y < 0) this.respawn('The void sent you back to the portal.');
    else if (this.player.y > this.world.height + 10) this.respawn('The sky swallowed you — back to the portal.');

    if (this.digTimer > 0) this.digTimer -= dt;
    if (this.placeTimer > 0) this.placeTimer -= dt;

    this.target = this.input.locked ? this.input.target(this.world, this.camera, REACH) : null;
    this.renderer.highlight = this.target ? { x: this.target.x, y: this.target.y, z: this.target.z } : null;

    if (this.input.digging) this.tryDig();
    if (this.input.placing) this.tryPlace();

    this.updateGrowth(dt);
    this.collectTouchingCrystals();

    if (this.inPortal()) {
      this.mode = 'won';
      this.input.releaseLock();
      this.audio.playPortal();
      this.audio.playCrystal();
    }

    if (this.meshDirty) {
      this.renderer.rebuild();
      this.meshDirty = false;
    }

    this.hud.update(this.hudState());
  }

  render(time) {
    this.renderer.render(this.world, this.camera, time);
  }

  resize() {
    this.renderer.resize();
  }
}
