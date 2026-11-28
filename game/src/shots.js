// Screenshot staging. Each named scene puts the world, the player and the camera into a
// known pose and returns nothing; main.js then paints a few frames and flips
// window.__shotReady so the capture tool knows the picture is settled.

import { B } from './blocks.js';

export function lookAt(camera, from, target) {
  camera.setPosition(from[0], from[1], from[2]);
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  const dz = target[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  camera.yaw = Math.atan2(-dx / len, -dz / len);
  camera.pitch = Math.asin(dy / len);
}

export function groundY(world, x, z) {
  for (let y = world.height - 1; y >= 0; y--) {
    if (world.isSolid(x, y, z)) return y;
  }
  return 0;
}

function prepare(game) {
  game.mode = 'play';
  game.help = false;
  game.message = '';
  game.messageTimer = 0;
  game.target = null;
  game.renderer.highlight = null;
  game.camera.fov = 76;
  game.camera.roll = 0;
  game.player.inverted = false;
  game.crystals = 0;
}

function standAt(game, x, z) {
  const ground = groundY(game.world, x, z);
  game.player.reset({ x: x + 0.5, y: ground + 1, z: z + 0.5 });
  game.player.inverted = false;
  game.camera.setPosition(game.player.x, game.player.y + 1.62, game.player.z);
}

function growTower(game, x, z, height) {
  const base = groundY(game.world, x, z) + 1;
  for (let i = 0; i < height; i++) game.world.set(x, base + i, z, B.SKYROOT);
  const tip = base + height;
  game.world.set(x, tip, z, B.CRYSTAL);
  game.meshDirty = true;
  return tip;
}

function openPortal(game) {
  for (const [x, y, z] of game.world.meta.portal.interior) game.world.set(x, y, z, B.PORTAL);
  game.portalOpen = true;
  game.meshDirty = true;
}

const SCENES = {
  cover(game) {
    prepare(game);
    game.crystals = 2;
    standAt(game, 16, 62);
    game.camera.fov = 74;
    lookAt(game.camera, [12, 30, 66], [48, 43, 45]);
    const crystal = game.world.meta.crystals[0];
    if (crystal) game.renderer.highlight = { x: crystal[0], y: crystal[1], z: crystal[2] };
  },

  skyroot(game) {
    prepare(game);
    game.crystals = 1;
    const tip = growTower(game, 26, 30, 12);
    growTower(game, 33, 35, 5);
    const base = groundY(game.world, 32, 34);
    game.world.set(32, base + 1, 34, B.DIRT);
    game.world.set(32, base + 2, 34, B.SAND);
    standAt(game, 13, 18);
    game.camera.fov = 72;
    const camY = groundY(game.world, 11, 15) + 3.2;
    lookAt(game.camera, [11, camY, 15], [30, 44, 34]);
    game.renderer.highlight = { x: 26, y: tip, z: 30 };
    game.toast('Hold Space beside a skyroot tower to ride it up.', 30);
  },

  flip(game) {
    prepare(game);
    game.crystals = 3;
    game.player.reset({ x: 58, y: 38.2, z: 52 });
    game.player.inverted = true;
    game.camera.fov = 82;
    lookAt(game.camera, [60, 38.6, 54], [47, 42, 44]);
    game.camera.roll = Math.PI;
    const crystal = game.world.meta.crystals[0];
    if (crystal) game.renderer.highlight = { x: crystal[0], y: crystal[1], z: crystal[2] };
    game.toast('GRAVITY FLIPPED — the sky pulls you up', 30);
  },

  portal(game) {
    prepare(game);
    game.crystals = 5;
    openPortal(game);
    for (const x of [65, 75]) {
      const ground = groundY(game.world, x, 64);
      game.world.set(x, ground + 1, 64, B.STONE);
      game.world.set(x, ground + 2, 64, B.CRYSTAL);
    }
    standAt(game, 70, 74);
    const base = game.world.meta.portal.y;
    game.camera.fov = 72;
    lookAt(game.camera, [76, base + 3.6, 73], [70, base + 2.6, 61]);
    game.renderer.highlight = null;
  },
};

export function stageShot(name, game) {
  const scene = SCENES[name] ?? SCENES.cover;
  scene(game);
  game.setPortalGlow(game.crystals);
  game.meshDirty = true;
  game.renderer.rebuild();
  game.hud.update(game.hudState());
}
