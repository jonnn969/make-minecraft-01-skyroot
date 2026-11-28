// SKYROOT — hand-in entrypoint (Node 22, standard library only).
//
// SKYROOT is a WebGL2 voxel sandbox built around a single twist: the world has a gravity
// line at y = 36, and above it gravity pulls UP. Step over the line and you fall upward onto
// floating islands. Skyroot blocks grow into towers you can climb, the waterfalls climb out
// of the lake, and five sky crystals open a portal home. The game itself is plain static
// files under game/ — no libraries, no network requests, playable offline.
//
// Three polish touches are worth naming: per-face shading plus height fog, so the voxel
// world has depth at a glance; a gravity compass that turns violet and rotates when the sky
// takes over; and a gold screen flash plus a brighter portal glow for every crystal found.
//
// Run it locally with `node serve.ts`, then open http://localhost:8080 in a desktop
// browser. Set MAKEFUN_OUTPUT_DIR to copy the game, screenshots and dossier somewhere
// other than /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

mkdirSync(join(out, 'screenshots'), { recursive: true });
const shots = join(here, 'screenshots');
if (existsSync(shots)) cpSync(shots, join(out, 'screenshots'), { recursive: true });

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`dossier written to ${join(out, 'dossier.json')}`);
