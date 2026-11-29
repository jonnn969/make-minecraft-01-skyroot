// EMBERFALL's rules: the title orbit, mining and placing, shard collection, the Ember Gate, the
// crumble waves and the two ways to lose a shard. The renderer only knows geometry; everything that
// makes it a game lives here.
import { B, BLOCKS, blockName, isSolid } from './blocks.js';
import {
  CLOUD_TOP,
  CRUMBLE_INTERVAL,
  CRUMBLE_PER_WAVE,
  ERUPTION_INTERVAL,
  FALL_LINE,
  HOTBAR,
  SHARD_GOAL,
} from './config.js';
import { Renderer } from './gl.js';
import { Hud } from './hud.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { Camera } from './camera.js';
import { createRandom } from './random.js';
import { generateWorld } from './worldgen.js';

const START_INVENTORY = {
  [B.STONE]: 20,
  [B.DIRT]: 24,
  [B.SAND]: 12,
  [B.WOOD]: 10,
  [B.GRASS]: 16,
  [B.LEAVES]: 12,
  [B.BASALT]: 10,
  [B.EMBER]: 0,
};

const DIG_DELAY = 0.18;
const PLACE_DELAY = 0.2;
const REACH = 5;

const SHARD_NOTES = [
  'the gate stirs',
  'the gate hums louder',
  'light leaks through the arch',
  'the arch is almost awake',
];

function keyOf(x, y, z) {
  return `${x},${y},${z}`;
}

function lookAngles(from, target) {
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  const dz = target[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const pitch = Math.asin(Math.max(-1, Math.min(1, dy / len)));
  const yaw = Math.atan2(-dx, -dz);
  return { yaw, pitch };
}

export class Game {
  constructor({ canvas, seed = 7, document: doc = document }) {
    this.canvas = canvas;
    this.document = doc;
    this.seed = seed;
    this.renderer = new Renderer();
    this.renderer.init(canvas);
    this.hud = new Hud(doc);
    this.audio = new AudioSys();
    this.input = new Input(canvas, { sensitivity: 0.0022 });
    this.mode = 'title';
    this.help = false;
    this.time = 0;
    this.message = '';
    this.messageTimer = 0;
    this.target = null;
    this.build();
  }

  build() {
    const world = generateWorld(this.seed);
    this.world = world;
    this.meta = world.meta;
    this.spawn = this.meta.spawn;

    this.player = new Player(world);
    this.player.reset(this.spawn);
    this.camera = new Camera();
    this.camera.setPosition(
      this.spawn.x,
      this.spawn.y + this.player.eyeHeight(),
      this.spawn.z,
    );
    this.camera.yaw = this.spawn.yaw;
    this.camera.pitch = 0.04;
    this.camera.fov = 72;

    this.shards = 0;
    this.shardTotal = this.meta.shards.length;
    this.naturalShards = new Set(this.meta.shards.map(([x, y, z]) => keyOf(x, y, z)));
    this.lastCollected = null;
    this.gateCells = this.meta.gate.interior;
    this.gateOpen = false;

    this.inventory = { ...START_INVENTORY };
    this.slot = 0;
    this.digTimer = 0;
    this.placeTimer = 0;
    this.crumbleTimer = CRUMBLE_INTERVAL;
    this.crumbleFlash = 0;
    this.crumbleWaveCount = 0;
    this.edgeCache = null;
    this.eruptionTimer = ERUPTION_INTERVAL;
    this.eruptionGlow = 0;
    this.shakeTimer = 0;
    this.shakeJitter = { yaw: 0, pitch: 0 };
    this.stats = { dug: 0, placed: 0 };
    this.meshDirty = false;
    this.target = null;
    this.message = '';
    this.messageTimer = 0;
    this.mode = 'title';

    this.renderer.world = world;
    this.renderer.gate = [this.meta.gate.x, this.meta.gate.y + 2, this.meta.gate.z];
    this.setGateGlow(0);
    this.renderer.rebuild();
    this.renderer.dirty = false;
  }

  start() {
    this.mode = 'play';
    this.camera.setPosition(
      this.player.x,
      this.player.y + this.player.eyeHeight(),
      this.player.z,
    );
    this.audio.resume();
    this.audio.playGate();
    this.input.requestLock();
    this.setToast('Five Ember Shards are scattered across the islands. The edges crumble — keep moving.', 8);
  }

  restart() {
    this.build();
    this.mode = 'play';
    this.camera.setPosition(
      this.player.x,
      this.player.y + this.player.eyeHeight(),
      this.player.z,
    );
    this.audio.playGate();
    this.input.requestLock();
    this.setToast('A new sunset. Find the five shards.', 6);
  }

  setToast(text, duration = 3) {
    this.message = text;
    this.messageTimer = duration;
  }

  setGateGlow(shards) {
    this.renderer.gateGlow = this.gateOpen ? 2.3 : 0.18 + shards * 0.34;
  }

  hudState() {
    const crumble = this.crumbleTimer < 4 ? 'WARNING' : this.crumbleFlash > 0 ? 'CRUMBLING' : 'CALM';
    const stats = this.stats;
    const minutes = Math.floor(this.time / 60);
    const seconds = Math.floor(this.time % 60);
    const winStats = `Time ${minutes}:${String(seconds).padStart(2, '0')} · ${stats.dug} blocks mined · ${stats.placed} placed · ${this.shards} shards`;
    return {
      mode: this.mode,
      shards: this.shards,
      shardTotal: SHARD_GOAL,
      crumble,
      crumbleFill: Math.max(0, Math.min(1, this.crumbleTimer / CRUMBLE_INTERVAL)),
      hotbar: HOTBAR.map((id) => ({
        id,
        name: blockName(id),
        color: BLOCKS[id].color,
        count: this.inventory[id] ?? 0,
      })),
      slot: this.slot,
      message: this.messageTimer > 0 ? this.message : '',
      targetName: this.mode === 'play' && this.target ? blockName(this.target.id) : '',
      gateOpen: this.gateOpen,
      help: this.help,
      winStats,
    };
  }

  addToInventory(id) {
    const target = id === B.GRASS ? B.DIRT : id;
    if (this.inventory[target] === undefined) return;
    this.inventory[target] += 1;
  }

  overlapsCell(cell) {
    const p = this.player;
    return (
      cell.x + 1 > p.x - 0.3 &&
      cell.x < p.x + 0.3 &&
      cell.y + 1 > p.y &&
      cell.y < p.y + 1.8 &&
      cell.z + 1 > p.z - 0.3 &&
      cell.z < p.z + 0.3
    );
  }

  inGate() {
    if (!this.gateOpen) return false;
    for (const [x, y, z] of this.gateCells) {
      if (this.overlapsCell({ x, y, z })) return true;
    }
    return false;
  }

  tryDig() {
    if (this.digTimer > 0) return;
    const target = this.target;
    if (!target) return;
    const block = BLOCKS[target.id];
    if (!block || !block.breakable) return;

    const isNatural = this.naturalShards.has(keyOf(target.x, target.y, target.z));
    this.world.set(target.x, target.y, target.z, B.AIR);
    this.meshDirty = true;
    this.digTimer = DIG_DELAY;
    this.audio.playDig();
    this.stats.dug += 1;

    if (target.id === B.EMBER && isNatural) {
      this.collectShard(target.x, target.y, target.z);
    } else {
      this.addToInventory(target.id);
    }
  }

  tryPlace() {
    if (this.placeTimer > 0) return;
    const target = this.target;
    if (!target) return;
    const id = HOTBAR[this.slot];
    const count = this.inventory[id] ?? 0;
    if (count <= 0) {
      this.setToast(`No ${blockName(id)} left — mine some first.`, 2.5);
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
    this.inventory[id] -= 1;
    this.stats.placed += 1;
    this.placeTimer = PLACE_DELAY;
    this.meshDirty = true;
    this.audio.playPlace();
  }

  collectShard(x, y, z) {
    this.world.set(x, y, z, B.AIR);
    this.meshDirty = true;
    this.naturalShards.delete(keyOf(x, y, z));
    this.lastCollected = { x, y, z };
    this.shards += 1;
    this.inventory[B.EMBER] = (this.inventory[B.EMBER] ?? 0) + 1;
    this.setGateGlow(this.shards);
    this.audio.playShard();
    this.hud.flashShard();

    if (this.shards >= SHARD_GOAL) {
      this.activateGate();
    } else {
      const note = SHARD_NOTES[Math.min(this.shards - 1, SHARD_NOTES.length - 1)];
      this.setToast(`Shard ${this.shards}/${SHARD_GOAL} — ${note}`, 3.5);
    }
  }

  activateGate() {
    for (const [x, y, z] of this.gateCells) this.world.set(x, y, z, B.GATE);
    this.gateOpen = true;
    this.meshDirty = true;
    this.setGateGlow(this.shards);
    this.hud.flashShard();
    this.audio.playGate();
    this.setToast('The Ember Gate is open — step through the arch.', 4);
  }

  collectTouchingShards() {
    const p = this.player;
    const minX = Math.floor(p.x - 0.55);
    const maxX = Math.floor(p.x + 0.55);
    const minZ = Math.floor(p.z - 0.55);
    const maxZ = Math.floor(p.z + 0.55);
    const minY = Math.floor(p.y - 0.2);
    const maxY = Math.floor(p.y + 1.95);
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          if (this.world.get(x, y, z) !== B.EMBER) continue;
          if (!this.naturalShards.has(keyOf(x, y, z))) continue;
          this.collectShard(x, y, z);
        }
      }
    }
  }

  // A block is "edge" when it has an exposed side with nothing holding it up: an air neighbour
  // whose own cell below is also air. The spawn platform and the gate frame are left alone.
  edgeBlocks() {
    if (this.edgeCache) return this.edgeCache;
    const list = [];
    const { width, depth, height } = this.world;
    const spawn = this.spawn;
    const gate = this.meta.gate;
    for (let y = CLOUD_TOP + 3; y < height; y++) {
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          const id = this.world.get(x, y, z);
          if (id === B.AIR || id === B.EMBER) continue;
          if (Math.abs(x - spawn.x) <= 6 && Math.abs(z - spawn.z) <= 6) continue;
          if (Math.abs(x - gate.x) <= 4 && Math.abs(z - gate.z) <= 5) continue;

          const sides = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          for (const [dx, dz] of sides) {
            const nx = x + dx;
            const nz = z + dz;
            if (this.world.get(nx, y, nz) !== B.AIR) continue;
            if (isSolid(this.world.get(nx, y - 1, nz))) continue;
            list.push({ x, y, z });
            break;
          }
        }
      }
    }
    // Deterministic thinning if the archipelago has an unusually ragged edge.
    if (list.length > 400) {
      const stride = list.length / 400;
      const sampled = [];
      for (let i = 0; i < 400; i++) sampled.push(list[Math.floor(i * stride)]);
      this.edgeCache = sampled;
    } else {
      this.edgeCache = list;
    }
    return this.edgeCache;
  }

  crumbleWave() {
    const edges = this.edgeBlocks();
    this.crumbleWaveCount += 1;
    const random = createRandom(7 * 7919 + this.crumbleWaveCount * 104729);
    for (let i = 0; i < CRUMBLE_PER_WAVE && edges.length > 0; i++) {
      const pick = Math.floor(random() * edges.length);
      const cell = edges.splice(pick, 1)[0];
      this.world.set(cell.x, cell.y, cell.z, B.AIR);
    }
    this.edgeCache = null;
    this.meshDirty = true;
    this.crumbleFlash = 1.5;
    this.audio.playCrumble();
    this.setToast('The island crumbles — blocks fall into the clouds!', 2.5);
  }

  updateEruption(dt) {
    this.eruptionTimer -= dt;
    if (this.eruptionTimer <= 0) {
      this.eruptionTimer = ERUPTION_INTERVAL;
      this.eruptionGlow = 1;
      this.shakeTimer = 0.8;
      this.audio.playCrumble();
      this.setToast('Mount Ember breathes — embers rain on the islands.', 3);
    }
    this.eruptionGlow *= 0.92;
    this.renderer.eruptionGlow = this.eruptionGlow;
  }

  respawn(reason) {
    const lost = this.shards > 0;
    if (lost) {
      this.shards -= 1;
      this.inventory[B.EMBER] = Math.max(0, this.inventory[B.EMBER] - 1);
      // Put the shard back where it was found so the gate stays reachable after a fall.
      if (this.lastCollected) {
        const { x, y, z } = this.lastCollected;
        if (this.world.get(x, y, z) === B.AIR) {
          this.world.set(x, y, z, B.EMBER);
          this.naturalShards.add(keyOf(x, y, z));
          this.meshDirty = true;
        }
      }
      if (this.gateOpen) {
        for (const [x, y, z] of this.gateCells) this.world.set(x, y, z, B.AIR);
        this.gateOpen = false;
        this.meshDirty = true;
      }
      this.setGateGlow(this.shards);
      this.setToast(`${reason} — lost one Ember Shard.`, 4);
    } else {
      this.setToast(reason, 4);
    }
    this.player.reset(this.spawn);
    this.camera.setPosition(
      this.spawn.x,
      this.spawn.y + this.player.eyeHeight(),
      this.spawn.z,
    );
    this.audio.playFall();
  }

  updateTitleCamera() {
    const angle = this.time * 0.05;
    // A wide, slow orbit that stays inside the cloud sea: from outside the world edge the sheet ends
    // and the title view would look out over a flat void.
    this.camera.setPosition(
      64 + Math.cos(angle) * 62,
      56 + Math.sin(angle * 1.7) * 3,
      64 + Math.sin(angle) * 62,
    );
    const { yaw, pitch } = lookAngles([this.camera.x, this.camera.y, this.camera.z], [64, 30, 64]);
    this.camera.yaw = yaw;
    this.camera.pitch = pitch;
  }

  update(dt) {
    this.time += dt;
    if (this.messageTimer > 0) this.messageTimer = Math.max(0, this.messageTimer - dt);
    this.digTimer = Math.max(0, this.digTimer - dt);
    this.placeTimer = Math.max(0, this.placeTimer - dt);

    if (this.mode === 'title') {
      if (this.input.locked || this.input.consumePressed('Space') || this.input.consumePressed('Enter')) {
        this.start();
      }
      this.updateTitleCamera();
      this.hud.update(this.hudState());
      return;
    }

    if (this.mode === 'won') {
      if (this.input.consumePressed('KeyR')) this.restart();
      this.hud.update(this.hudState());
      return;
    }

    // Play mode. Remove last frame's quake before the player's own look input.
    this.camera.yaw -= this.shakeJitter.yaw;
    this.camera.pitch -= this.shakeJitter.pitch;
    this.shakeJitter.yaw = 0;
    this.shakeJitter.pitch = 0;

    if (this.input.locked) {
      const look = this.input.consumeLook();
      this.camera.look(look.dx, look.dy);
    }

    const slot = this.input.takeSlot();
    if (slot >= 0) this.slot = slot;
    if (this.input.consumePressed('KeyH')) this.help = !this.help;
    if (!this.input.locked && this.input.consumePressed('KeyR')) {
      this.restart();
      return;
    }

    const move = this.input.movement();
    const sinYaw = Math.sin(this.camera.yaw);
    const cosYaw = Math.cos(this.camera.yaw);
    const moveX = -sinYaw * move.forward + cosYaw * move.strafe;
    const moveZ = -cosYaw * move.forward - sinYaw * move.strafe;
    this.player.update(dt, {
      moveX,
      moveZ,
      jump: move.jump,
      run: move.run,
    });

    this.camera.setPosition(
      this.player.x,
      this.player.y + this.player.eyeHeight(),
      this.player.z,
    );

    if (this.player.isInLava(this.world)) {
      this.respawn('The lava took you — back to the home island.');
    } else if (this.player.y < FALL_LINE) {
      this.respawn('The clouds swallowed you — back to the home island.');
    }

    this.crumbleTimer -= dt;
    if (this.crumbleTimer <= 0) {
      this.crumbleWave();
      this.crumbleTimer = CRUMBLE_INTERVAL;
    }
    if (this.crumbleFlash > 0) this.crumbleFlash = Math.max(0, this.crumbleFlash - dt);
    this.updateEruption(dt);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakeJitter.yaw = (Math.random() - 0.5) * 0.005;
      this.shakeJitter.pitch = (Math.random() - 0.5) * 0.005;
      this.camera.yaw += this.shakeJitter.yaw;
      this.camera.pitch += this.shakeJitter.pitch;
    }

    this.target = this.input.locked
      ? this.input.target(this.world, this.camera, REACH)
      : null;
    this.renderer.highlight = this.target
      ? { x: this.target.x, y: this.target.y, z: this.target.z }
      : null;

    if (this.input.digging) this.tryDig();
    if (this.input.placing) this.tryPlace();

    this.collectTouchingShards();

    if (this.inGate()) {
      this.mode = 'won';
      this.input.releaseLock();
      this.audio.playGate();
      this.audio.playShard();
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
