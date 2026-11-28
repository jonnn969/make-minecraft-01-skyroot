// Boot: read the URL, build the game, then either stage a screenshot or run the fixed-step
// play loop. The step is fixed at 1/60 s and the frame delta is clamped, so a slow frame
// costs simulation time rather than letting the player tunnel through the world.

import { Game } from './game.js';
import { STEP } from './config.js';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 7;
const shot = params.get('shot');
const canvas = document.getElementById('game');

const game = new Game({ canvas, seed, document });
window.__game = game;
window.__shotReady = false;

window.addEventListener('resize', () => game.resize());

async function paintShot() {
  try {
    const { stageShot } = await import('./shots.js');
    stageShot(shot, game);
  } catch (error) {
    window.__shotError = error && error.stack ? error.stack : String(error);
    game.mode = 'title';
  }
  let frames = 0;
  const paint = () => {
    game.hud.update(game.hudState());
    game.render(game.time);
    frames++;
    if (frames >= 10) {
      window.__shotReady = true;
      return;
    }
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}

if (shot) {
  paintShot();
} else {
  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    const delta = Math.min(0.1, (now - last) / 1000);
    last = now;
    accumulator += delta;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      game.update(STEP);
      accumulator -= STEP;
      steps++;
    }
    if (steps === 5) accumulator = 0;
    game.render(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
