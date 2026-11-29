// EMBERFALL — a WebGL2 voxel archipelago at golden sunset, handed in as static files.
//
// The game: seven floating islands drift above a sea of clouds around Mount Ember, a glowing volcano.
// The twist is that the islands crumble — blocks at each island's edge crack and fall away every
// eighteen seconds — so you mine, build bridges and keep moving. Gather five Ember Shards, step
// through the Ember Gate on the volcano island, and win; fall into the clouds or touch lava and you
// lose a shard and respawn on the home island. No libraries, no network requests, no audio files:
// the geometry, the palette and every sound are generated in the browser.
//
// Three craft touches:
//   - a hand-written sunset sky with a low sun, a golden cloud sea below the horizon, and warm
//     distance + height haze that makes the islands read as floating at altitude;
//   - the crumble warning bar, a thin gold line that turns orange and pulses when a wave is close,
//     then shakes red while blocks fall — the twist is always visible, never a surprise;
//   - the shard gold flash and the gate glow: each shard pops a full-screen gold flash and brightens
//     the gate halo in the world, so progress is felt before it is read.
//
// Run it locally with `node serve.ts` and open http://localhost:8080. The hand-in writes the game and
// the four screenshots to /output (or the directory in MAKEFUN_OUTPUT_DIR) plus dossier.json.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameSource = join(here, 'game');
if (!existsSync(gameSource)) {
  throw new Error(`EMBERFALL: cannot find the game directory at ${gameSource}`);
}

// The hand-in expects exactly the four staged scenes from shots.json. Fail loudly with the missing
// names rather than shipping a dossier with three screenshots and a mystery. Checked before anything
// is copied so a bad run cannot leave a half-written output directory behind.
const expectedShots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8')).map((shot: { name: string }) => shot.name);
const shotsSource = join(here, 'screenshots');
const presentShots = existsSync(shotsSource)
  ? readdirSync(shotsSource, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name)
  : [];
const missingShots = expectedShots.filter((name: string) => !presentShots.includes(name));
if (missingShots.length > 0) {
  throw new Error(
    `EMBERFALL: missing ${missingShots.length} of ${expectedShots.length} screenshots in ${shotsSource}: ${missingShots.join(', ')}`,
  );
}
const unexpectedShots = presentShots.filter((name) => !expectedShots.includes(name));
if (unexpectedShots.length > 0) {
  throw new Error(
    `EMBERFALL: expected exactly ${expectedShots.length} screenshots but ${shotsSource} also holds: ${unexpectedShots.join(', ')}`,
  );
}
console.log(`EMBERFALL: verified ${expectedShots.length} screenshots: ${expectedShots.join(', ')}`);

mkdirSync(out, { recursive: true });
cpSync(gameSource, join(out, 'game'), { recursive: true });

mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsSource, join(out, 'screenshots'), { recursive: true });

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);

console.log(`EMBERFALL: wrote ${out}/game, ${out}/screenshots and ${out}/dossier.json`);
