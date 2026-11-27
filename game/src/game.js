// SKYROOT's rules, in one place: it builds the seeded world, owns the player, camera, input,
// renderer, HUD and sound, and advances them together. A run is: mine and build with the hotbar,
// plant skyroot and watch it climb, gather the five sky crystals for the portal, and try not to
// fall into the void.
//
// Modes are 'title' (the camera orbits the islands), 'play' and 'won'. The main loop calls update(dt)
// each fixed step and render(time) each frame.

import { B, BLOCKS } from './blocks.js';
import { generateWorld } from './worldgen.js';
import { Player } from './player.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Renderer } from './gl.js';
import { Hud } from './hud.js';
import { AudioSys } from './audio.js';

/** The nine blocks the player can put down, in hotbar order. */
export const HOTBAR = [B.SKYROOT, B.DIRT, B.STONE, B.SAND, B.WOOD, B.LEAVES, B.CANOPY, B.GRASS, B.CRYSTAL];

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

export const TOTAL_CRYSTALS = 5;
const DIG_DELAY = 0.18;
const PLACE_DELAY = 0.2;
const GROWTH_TIME = 0.6;
const GROWTH_HEIGHT = 12;
const REACH = 5;

function cellKey(x, y, z) {
  return `${x},${y},${z}`;
}

function formatTime(seconds) {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class Game {
  constructor({ canvas, seed = 7, document: doc = document } = {}) {
    this.doc = doc;
    this.canvas = canvas;
    this.seed = seed;
    this.renderer = new Renderer().init(canvas);
    this.hud = new Hud(doc);
    this.audio = new AudioSys();
    this.input = new Input(canvas);
    this.mode = 'title';
    this.time = 0;
    this.help = false;
    this.slot = 0;
    this.message = '';
    this.messageTimer = 0;
    this.digTimer = 0;
    this.placeTimer = 0;
    this.growth = [];
    this.target = null;
    this.stats = { dug: 0, placed: 0 };
    this.meshDirty = false;
    this.build();
  }

  /** Generate the world and reset every run-scoped value. */
  build() {
    this.world = generateWorld(this.seed);
    const spawn = this.world.meta.spawn;
    this.spawn = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.player = new Player(this.world, this.spawn);
    this.camera = new Camera({ x: spawn.x, y: spawn.y + 1.62, z: spawn.z });
    this.camera.yaw = 0; // the spawn looks down -Z at the portal
    this.camera.pitch = 0.04;
    this.camera.roll = 0;

    this.crystals = 0;
    this.crystalTotal = this.world.meta.crystals.length;
    this.naturalCrystals = new Set(this.world.meta.crystals.map(([x, y, z]) => cellKey(x, y, z)));
    this.portalCells = this.world.meta.portal.interior.map(([x, y, z]) => ({ x, y, z }));
    this.portalOpen = false;

    this.inventory = { ...START_INVENTORY };
    this.slot = 0;
    this.growth = [];
    this.stats = { dug: 0, placed: 0 };
    this.digTimer = 0;
    this.placeTimer = 0;
    this.target = null;
    this.meshDirty = false;
    this.renderer.highlight = null;
    // The portal is a light source from the first frame, dim while it is shut and brighter with
    // every crystal; the arch's centre is where the renderer's halo blooms.
    this.renderer.portal = [this.world.meta.portal.x, this.world.meta.portal.y + 2, this.world.meta.portal.z];
    this.setPortalGlow(0);
    this.renderer.rebuild();

    // The stumps worldgen left on the mainland start climbing right away, so the first towers the
    // player sees are already on their way to the gravity line.
    this.world.meta.skyrootSpots.forEach((spot, index) => {
      this.growth.push({ x: spot.x, y: spot.y + 1, z: spot.z, ticks: 0, timer: 0.9 + index * 0.15 });
    });
  }

  /** Begin a run: leave the title orbit, take pointer lock and wake the audio context. */
  start() {
    if (this.mode === 'play') return;
    this.mode = 'play';
    this.camera.setPosition(this.player.x, this.player.y + this.player.eyeHeight(), this.player.z);
    this.camera.yaw = 0;
    this.camera.pitch = 0.04;
    this.audio.resume();
    this.audio.playPortal();
    this.input.requestLock();
    this.say('Find the five sky crystals. Plant skyroot to reach the floating islands.');
    this.hud.update(this.hudState());
  }

  /** Start over on the same seed. */
  restart() {
    this.build();
    this.mode = 'play';
    this.audio.resume();
    this.input.requestLock();
    this.say('A new sky. Find the five crystals.');
    this.hud.update(this.hudState());
  }

  /** Dim the portal's halo and surface while crystals are missing, bright at five. */
  setPortalGlow(crystals) {
    this.renderer.portalGlow = this.portalOpen ? 2.3 : 0.18 + crystals * 0.34;
  }

  say(text, seconds = 2.6) {
    this.message = text;
    this.messageTimer = seconds;
  }

  /** The plain object the HUD draws from. */
  hudState() {
    return {
      mode: this.mode,
      crystals: this.crystals,
      crystalTotal: TOTAL_CRYSTALS,
      gravity: this.player.inverted ? 'FLIPPED' : 'NORMAL',
      hotbar: HOTBAR.map((id) => ({
        id,
        name: BLOCKS[id].name,
        color: BLOCKS[id].color,
        count: this.inventory[id] ?? 0,
      })),
      slot: this.slot,
      message: this.messageTimer > 0 ? this.message : '',
      targetName: this.target ? BLOCKS[this.target.id].name : '',
      portalOpen: this.portalOpen,
      help: this.help,
      winStats: `Time ${formatTime(this.time)} · ${this.stats.dug} blocks mined · ${this.stats.placed} placed`,
    };
  }

  /** Add a mined block to the carried count; grass comes away as dirt. */
  addToInventory(id) {
    const carried = id === B.GRASS ? B.DIRT : id;
    if (Object.prototype.hasOwnProperty.call(this.inventory, carried)) this.inventory[carried] += 1;
  }

  /** Whether the player's box overlaps a cell, used by the portal gate. */
  overlapsCell(cell) {
    const r = 0.3;
    return (
      this.player.x - r < cell.x + 1 &&
      this.player.x + r > cell.x &&
      this.player.y < cell.y + 1 &&
      this.player.y + 1.8 > cell.y &&
      this.player.z - r < cell.z + 1 &&
      this.player.z + r > cell.z
    );
  }

  inPortal() {
    if (!this.portalOpen) return false;
    return this.portalCells.some((cell) => this.overlapsCell(cell));
  }

  /** Mine the block the crosshair is on. */
  tryDig() {
    if (this.digTimer > 0 || !this.target) return;
    const { x, y, z, id } = this.target;
    if (!BLOCKS[id].breakable) return;
    this.world.set(x, y, z, B.AIR);
    this.meshDirty = true;
    this.digTimer = DIG_DELAY;
    this.stats.dug += 1;
    this.audio.playDig();
    if (this.naturalCrystals.has(cellKey(x, y, z))) this.collectCrystal(x, y, z);
    else this.addToInventory(id);
  }

  /** Put the selected hotbar block on the face the crosshair is aimed at. */
  tryPlace() {
    if (this.placeTimer > 0 || !this.target) return;
    const id = HOTBAR[this.slot];
    if ((this.inventory[id] ?? 0) <= 0) {
      this.say('No ' + BLOCKS[id].name + ' left — mine some first.');
      return;
    }
    const { x, y, z, normal } = this.target;
    const cx = x + normal[0];
    const cy = y + normal[1];
    const cz = z + normal[2];
    if (this.world.get(cx, cy, cz) !== B.AIR) return;
    const cell = { x: cx, y: cy, z: cz };
    if (this.overlapsCell(cell)) return;
    this.world.set(cx, cy, cz, id);
    this.inventory[id] -= 1;
    this.stats.placed += 1;
    this.placeTimer = PLACE_DELAY;
    this.meshDirty = true;
    this.audio.playPlace();
    if (id === B.SKYROOT) {
      this.growth.push({ x: cx, y: cy + 1, z: cz, ticks: 0, timer: GROWTH_TIME });
      this.say('Skyroot planted — it climbs on its own. Hold jump beside it to ride up.');
    }
  }

  /** What the arch is doing at this many crystals, so the collection message has a voice. */
  static crystalNote(count) {
    switch (count) {
      case 1: return 'the portal stirs';
      case 2: return 'the portal hums louder';
      case 3: return 'light leaks through the arch';
      default: return 'the arch is almost awake';
    }
  }

  /** A sky crystal was reached: remove it, count it, flash the edge, chime, and open the portal at five. */
  collectCrystal(x, y, z) {
    if (this.world.get(x, y, z) !== B.CRYSTAL) return;
    this.world.set(x, y, z, B.AIR);
    this.meshDirty = true;
    this.naturalCrystals.delete(cellKey(x, y, z));
    this.crystals += 1;
    this.inventory[B.CRYSTAL] = (this.inventory[B.CRYSTAL] ?? 0) + 1;
    this.setPortalGlow(this.crystals);
    this.audio.playCrystal();
    if (this.crystals >= TOTAL_CRYSTALS) {
      this.activatePortal();
    } else {
      this.hud.flashCrystal();
      this.say(`Crystal ${this.crystals}/${TOTAL_CRYSTALS} — ${Game.crystalNote(this.crystals)}`, 2.9);
    }
  }

  /** Five crystals: fill the arch with portal light and make it the way home. */
  activatePortal() {
    if (this.portalOpen) return;
    this.portalOpen = true;
    for (const cell of this.portalCells) this.world.set(cell.x, cell.y, cell.z, B.PORTAL);
    this.meshDirty = true;
    this.setPortalGlow(TOTAL_CRYSTALS);
    this.hud.flashCrystal();
    this.audio.playPortal();
    this.say('The Sky Portal is open — step through the arch.', 4);
  }

  /** Touching a crystal collects it too, so a player falling up can take it in passing. */
  collectTouchingCrystals() {
    const r = 0.55;
    const minX = Math.floor(this.player.x - r);
    const maxX = Math.floor(this.player.x + r);
    const minY = Math.floor(this.player.y - 0.2);
    const maxY = Math.floor(this.player.y + 1.95);
    const minZ = Math.floor(this.player.z - r);
    const maxZ = Math.floor(this.player.z + r);
    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (!this.naturalCrystals.has(cellKey(x, y, z))) continue;
          if (this.world.get(x, y, z) === B.CRYSTAL) this.collectCrystal(x, y, z);
        }
      }
    }
  }

  /** Advance every planted skyroot one step when its timer comes due. */
  updateGrowth(dt) {
    for (let i = this.growth.length - 1; i >= 0; i -= 1) {
      const shoot = this.growth[i];
      shoot.timer -= dt;
      while (shoot.timer <= 0) {
        if (this.world.get(shoot.x, shoot.y, shoot.z) !== B.AIR || shoot.y >= this.world.height - 2) {
          this.growth.splice(i, 1);
          break;
        }
        const id = shoot.ticks >= GROWTH_HEIGHT - 1 ? B.CRYSTAL : B.SKYROOT;
        this.world.set(shoot.x, shoot.y, shoot.z, id);
        shoot.ticks += 1;
        shoot.y += 1;
        shoot.timer += GROWTH_TIME;
        this.meshDirty = true;
        if (shoot.ticks >= GROWTH_HEIGHT) {
          this.growth.splice(i, 1);
          break;
        }
      }
    }
  }

  /** Put the player back on the plateau after a fall out of the world. */
  respawn(reason) {
    this.player.reset(this.spawn);
    this.player.vy = 0;
    this.camera.roll = 0;
    this.camera.setPosition(this.spawn.x, this.spawn.y + 1.62, this.spawn.z);
    this.audio.playJump();
    this.say(reason, 3);
  }

  /** Ease the title camera around the islands. */
  updateTitleCamera() {
    const angle = this.time * 0.06;
    const cx = 62 + Math.cos(angle) * 64;
    const cz = 62 + Math.sin(angle) * 64;
    const cy = 37 + Math.sin(angle * 1.7) * 5;
    this.camera.setPosition(cx, cy, cz);
    const target = { x: 52, y: 47, z: 52 };
    const dx = target.x - cx;
    const dy = target.y - cy;
    const dz = target.z - cz;
    const length = Math.hypot(dx, dy, dz) || 1;
    this.camera.pitch = Math.asin(dy / length);
    this.camera.yaw = Math.atan2(-dx / length, -dz / length);
    this.camera.roll = 0;
  }

  /** One fixed step of everything that moves. */
  update(dt) {
    this.time += dt;
    if (this.messageTimer > 0) this.messageTimer = Math.max(0, this.messageTimer - dt);

    if (this.mode === 'title') {
      if (this.input.consumePressed('Space') || this.input.consumePressed('Enter') || this.input.locked) this.start();
      else {
        this.updateTitleCamera();
        this.hud.update(this.hudState());
        return;
      }
    }

    if (this.mode === 'won') {
      if (this.input.consumePressed('KeyR')) this.restart();
      this.hud.update(this.hudState());
      return;
    }

    // Look and hotbar.
    const look = this.input.consumeLook();
    if (this.input.locked) this.camera.look(look.x, look.y, this.input.sensitivity);
    const slot = this.input.takeSlot();
    if (slot >= 0 && slot < HOTBAR.length) this.slot = slot;
    if (this.input.consumePressed('KeyH')) this.help = !this.help;
    if (this.input.consumePressed('KeyR') && !this.input.locked) this.restart();

    // Walk, run, jump, swim, climb — all in world-space directions from the camera's yaw.
    const { forward, strafe } = this.input.movement();
    const forwardVec = this.camera.forward();
    const rightVec = this.camera.right();
    const moveX = forwardVec[0] * forward + rightVec[0] * strafe;
    const moveZ = forwardVec[2] * forward + rightVec[2] * strafe;
    const wasInverted = this.player.inverted;
    this.player.update(dt, { moveX, moveZ, jump: this.input.jump, run: this.input.run });
    if (this.player.inverted !== wasInverted) {
      this.say(this.player.inverted ? 'GRAVITY FLIPPED — the sky pulls you up' : 'GRAVITY NORMAL — the ground has you again');
      this.audio.playJump();
    }

    // Camera rides the body and tips over with the gravity.
    this.camera.setPosition(this.player.x, this.player.y + this.player.eyeHeight(), this.player.z);
    this.camera.approachFlip(this.player.inverted, dt);

    // Out of the world: the void below, the open sky above.
    if (this.player.y < 0) this.respawn('The void sent you back to the portal.');
    else if (this.player.y > this.world.height + 10) this.respawn('The sky swallowed you — back to the portal.');

    this.digTimer = Math.max(0, this.digTimer - dt);
    this.placeTimer = Math.max(0, this.placeTimer - dt);

    // Aim at the block under the crosshair and let the renderer outline it.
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

  /** Draw the current frame. */
  render(time = this.time) {
    this.renderer.render(this.world, this.camera, time);
  }

  resize() {
    this.renderer.resize();
  }
}
