// EMBERFALL boot: build the game, expose it for the screenshot runner, and either stage a shot or
// start the fixed-step loop. The simulation always advances in 1/60 s slices; rendering follows the
// display's own clock so the sunset drifts smoothly at any refresh rate.
import { Game } from './game.js';
import { STEP } from './config.js';

const params = new URLSearchParams(window.location.search);
const requestedSeed = Number(params.get('seed'));
const seed = Number.isFinite(requestedSeed) && requestedSeed !== 0 ? requestedSeed : 7;

const canvas = document.getElementById('game');
const game = new Game({ canvas, seed, document });
window.__game = game;
window.__shotReady = false;
window.__shotError = null;

window.addEventListener('resize', () => game.resize());

async function stageShot() {
  const shot = params.get('shot');
  try {
    const { stageShot: stage } = await import('./shots.js');
    stage(shot, game);
  } catch (error) {
    window.__shotError = String((error && error.stack) || error);
    game.mode = 'title';
    game.hud.update(game.hudState());
  }

  let frames = 0;
  const paint = () => {
    game.hud.update(game.hudState());
    game.render(performance.now() / 1000);
    frames += 1;
    if (frames < 10) {
      requestAnimationFrame(paint);
    } else {
      window.__shotReady = true;
    }
  };
  requestAnimationFrame(paint);
}

function run() {
  let last = performance.now() / 1000;
  let accumulator = 0;

  const frame = (nowMs) => {
    const now = nowMs / 1000;
    const delta = Math.min(0.1, now - last);
    last = now;
    accumulator += delta;

    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      game.update(STEP);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 5) accumulator = 0;

    game.render(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

if (params.get('shot')) {
  stageShot();
} else {
  run();
}
