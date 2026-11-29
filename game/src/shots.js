// The four staged screenshot scenes. Each one poses the camera on a fixed vantage so the cover shows
// the whole archipelago at once, and the others show bridging, the crater and the open gate.
import { B } from './blocks.js';

export function lookAt(camera, from, target) {
  camera.setPosition(from[0], from[1], from[2]);
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  const dz = target[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  camera.pitch = Math.asin(Math.max(-1, Math.min(1, dy / len)));
  camera.yaw = Math.atan2(-dx, -dz);
}

export function groundY(world, x, z) {
  for (let y = world.height - 1; y >= 0; y--) {
    if (world.isSolid(Math.floor(x), y, Math.floor(z))) return y;
  }
  return -1;
}

export function standAt(game, x, z) {
  const y = groundY(game.world, x, z);
  game.player.reset({ x, y: Math.max(0, y + 1), z });
  game.player.grounded = true;
}

export function prepare(game) {
  game.mode = 'play';
  game.help = false;
  game.message = '';
  game.messageTimer = 0;
  game.target = null;
  game.renderer.highlight = null;
  game.shards = 0;
  game.camera.fov = 76;
  const px = Math.floor(game.player.x);
  const pz = Math.floor(game.player.z);
  standAt(game, px, pz);
}

export function openGate(game) {
  for (const [x, y, z] of game.gateCells) game.world.set(x, y, z, B.GATE);
  game.gateOpen = true;
  game.renderer.gate = [game.meta.gate.x, game.meta.gate.y + 2, game.meta.gate.z];
}

function homeTop(game) {
  return game.meta.islands[0].top;
}

export function stageShot(name, game) {
  prepare(game);
  const camera = game.camera;
  const gateBase = game.meta.gate.y;

  switch (name) {
    case 'bridge': {
      game.shards = 1;
      const top = homeTop(game);
      for (let z = 20; z >= 12; z--) game.world.set(32, top, z, B.STONE);
      standAt(game, 32, 24);
      lookAt(camera, [42, top + 7, 30], [30, top + 1, 13]);
      camera.fov = 72;
      game.renderer.highlight = { x: 32, y: top, z: 12 };
      game.setToast('Build bridges — the islands crumble behind you.', 30);
      break;
    }
    case 'volcano': {
      game.shards = 4;
      const summitY = game.meta.volcano.summitY;
      const skirtTop = groundY(game.world, 58, 70);
      game.player.reset({ x: 58, y: skirtTop + 1, z: 70 });
      lookAt(camera, [50, summitY + 2, 82], [64, summitY - 2, 64]);
      camera.fov = 72;
      game.renderer.highlight = { x: 64, y: summitY - 2, z: 64 };
      game.setToast('Four shards — one more, then the gate.', 30);
      break;
    }
    case 'gate': {
      game.shards = 5;
      openGate(game);
      game.player.reset({ x: 64, y: gateBase + 1, z: 84 });
      lookAt(camera, [70, gateBase + 3, 88], [64, gateBase + 2, 78]);
      camera.fov = 72;
      game.renderer.highlight = null;
      break;
    }
    case 'cover':
    default: {
      game.shards = 2;
      const top = homeTop(game);
      game.player.reset({ x: 32, y: top + 1, z: 44 });
      lookAt(camera, [4, top + 22, 24], [64, 32, 64]);
      camera.fov = 74;
      game.renderer.highlight = null;
      game.messageTimer = 0;
      break;
    }
  }

  game.setGateGlow(game.shards);
  game.renderer.world = game.world;
  game.renderer.rebuild();
  game.hud.update(game.hudState());
}
