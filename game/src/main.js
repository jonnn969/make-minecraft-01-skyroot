// Boot SKYROOT: build the game on the fixed seed, then run one fixed-step simulation with a render
// each animation frame. `?seed=N` picks another world; `?shot=<name>` loads game/src/shots.js and
// stages that scene instead of running the game, setting window.__shotReady once it has painted.
//
// The Game builds the World (generateWorld), Player, Camera, Input, WebGL Renderer, HUD and audio
// itself, so this file only owns the browser loop and the page-level events.

import { Game } from './game.js';
import { STEP } from './config.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;
const shot = params.get('shot');

const canvas = document.getElementById('game');
const game = new Game({ canvas, seed, document });
window.__game = game;
window.__shotReady = false;

window.addEventListener('resize', () => game.resize());

/** Stage a screenshot scene and paint it for a few frames so water and motes have moved. */
async function runShot(name) {
  try {
    const { stageShot } = await import('./shots.js');
    stageShot(name, game);
  } catch (error) {
    console.error('SKYROOT screenshot scene failed:', error);
    window.__shotError = String(error && error.message ? error.message : error);
    game.mode = 'title';
    game.updateTitleCamera();
  }
  let painted = 0;
  const start = performance.now();
  function paint(now) {
    game.hud.update(game.hudState());
    game.render((now - start) / 1000);
    painted += 1;
    if (painted < 10) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** The play loop: fixed 1/60 s steps, at most five per frame, then draw. */
function runLoop() {
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, 0.1);
    last = now;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      game.update(STEP);
      accumulator -= STEP;
      steps += 1;
    }
    game.render(now / 1000);
  }

  requestAnimationFrame(frame);
}

if (shot) await runShot(shot);
else runLoop();
