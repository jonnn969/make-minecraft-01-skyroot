// The four screenshot scenes behind ?shot=cover|skyroot|flip|portal. Each one stages the real
// game — same world, same renderer, same HUD — by building or opening a few blocks and placing the
// camera, then leaves it for main.js to paint. Nothing here is a mock-up: the cover really is the
// generated world seen from the valley, the portal scene really opens the arch, and the flip scene
// really sits above the gravity line with the camera rolled over.
//
// Camera angles use the same convention as camera.js: yaw 0 looks down -Z, pitch is up.

import { B } from './blocks.js';

/** Point the camera at a world position from a world position. */
function lookAt(camera, from, target) {
  camera.setPosition(from[0], from[1], from[2]);
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  const dz = target[2] - from[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  camera.pitch = Math.asin(dy / length);
  camera.yaw = Math.atan2(-dx / length, -dz / length);
}

/** The highest solid cell at a column, or a sensible default. */
function groundY(world, x, z) {
  for (let y = world.height - 1; y >= 0; y -= 1) {
    if (world.isSolid(x, y, z)) return y;
  }
  return 20;
}

/** Reset the run UI for a staged frame. */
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
  game.player.zone = 'normal';
  game.crystals = 0;
}

/** Stand the player quietly on solid ground so the HUD reads a real run. */
function standAt(game, x, z) {
  const ground = groundY(game.world, Math.floor(x), Math.floor(z));
  game.player.reset({ x, y: ground + 1, z });
}

/** Raise a skyroot tower from the ground, ending in a crystal tip. */
function growTower(game, x, z, height) {
  const ground = groundY(game.world, x, z) + 1;
  for (let i = 0; i < height; i += 1) {
    game.world.set(x, ground + i, z, B.SKYROOT);
  }
  game.world.set(x, ground + height, z, B.CRYSTAL);
  return ground + height;
}

/** Fill the portal interior with light, as collecting the fifth crystal does. */
function openPortal(game) {
  for (const cell of game.portalCells) game.world.set(cell.x, cell.y, cell.z, B.PORTAL);
  game.portalOpen = true;
}

const SCENES = {
  /** Wide shot from the valley: islands, the climbing waterfalls and the crystals beneath them. */
  cover(game) {
    prepare(game);
    game.crystals = 2;
    standAt(game, 16, 62);
    lookAt(game.camera, [12, 30, 66], [48, 43, 45]);
    game.camera.fov = 74;
    game.renderer.highlight = { x: game.world.meta.crystals[0][0], y: game.world.meta.crystals[0][1], z: game.world.meta.crystals[0][2] };
  },

  /** A grown skyroot tower beside a younger one, rising toward the floating island above. */
  skyroot(game) {
    prepare(game);
    game.crystals = 1;
    const tip = growTower(game, 26, 30, 12);
    const second = growTower(game, 33, 35, 5);
    const ground = groundY(game.world, 26, 30);
    game.world.set(32, groundY(game.world, 32, 34) + 1, 34, B.DIRT);
    game.world.set(32, groundY(game.world, 32, 34) + 2, 34, B.SAND);
    standAt(game, 13, 18);
    const camY = groundY(game.world, 11, 15) + 3.2;
    lookAt(game.camera, [11, camY, 15], [30, 44, 34]);
    game.camera.fov = 72;
    game.renderer.highlight = { x: 26, y: tip, z: 30 };
    game.say('Hold Space beside a skyroot tower to ride it up.', 30);
    void second;
  },

  /** In the inverted zone, camera rolled over, island underside and waterfall above the player. */
  flip(game) {
    prepare(game);
    game.crystals = 3;
    game.player.inverted = true;
    game.player.zone = 'inverted';
    game.player.reset({ x: 58, y: 38.2, z: 52 });
    lookAt(game.camera, [60, 38.6, 54], [47, 42, 44]);
    game.camera.roll = Math.PI;
    game.camera.fov = 82;
    const crystal = game.world.meta.crystals[0];
    game.renderer.highlight = { x: crystal[0], y: crystal[1], z: crystal[2] };
    game.say('GRAVITY FLIPPED — the sky pulls you up', 30);
  },

  /** The opened portal on the plateau, with crystals on pedestals either side. */
  portal(game) {
    prepare(game);
    game.crystals = 5;
    openPortal(game);
    const base = game.world.meta.portal.y;
    for (const x of [65, 75]) {
      const ground = groundY(game.world, x, 64);
      game.world.set(x, ground + 1, 64, B.STONE);
      game.world.set(x, ground + 2, 64, B.CRYSTAL);
    }
    standAt(game, 70, 74);
    lookAt(game.camera, [76, base + 3.6, 73], [70, base + 2.6, 61]);
    game.camera.fov = 72;
    game.renderer.highlight = null;
  },
};

/**
 * Stage the named scene on `game` (unknown names fall back to the cover). The world is edited in
 * place; the mesh rebuilds on the next render, which main.js performs.
 */
export function stageShot(name, game) {
  const scene = SCENES[name] ?? SCENES.cover;
  scene(game);
  // The staged run counts real crystals, so the portal's glow matches what the scene shows.
  game.setPortalGlow(game.crystals);
  game.renderer.rebuild();
  game.hud.update(game.hudState());
}
