// SKYROOT screenshot tool (development only; nothing under game/ references it).
// Loads the staged ?shot= scenes from shots.json in headless Chromium, waits for
// window.__shotReady, prints any page errors, and writes the JPEGs.
//
//   node tools/capture.cjs [baseUrl] [outDir]
//
// Defaults: http://localhost:8080 and ./screenshots.
const { readFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('/home/hatch/workspace/makefun/node_modules/playwright');

const baseUrl = process.argv[2] || 'http://localhost:8080';
const outDir = process.argv[3] || 'screenshots';
const shots = JSON.parse(readFileSync(join(__dirname, '..', 'shots.json'), 'utf8'));

(async () => {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  let failed = 0;
  for (const shot of shots) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
    const url = baseUrl + '/' + shot.query;
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 45000 });
      await page.waitForTimeout(400);
      const info = await page.evaluate(() => ({
        mode: window.__game?.mode,
        verts: window.__game?.renderer?.mesh?.vertexCount ?? 0,
        shotError: window.__shotError ?? null,
      }));
      const path = join(outDir, shot.name);
      await page.screenshot({ path, type: 'jpeg', quality: 84 });
      console.log(`${shot.name}  mode=${info.mode} verts=${info.verts} shotError=${info.shotError ? 'YES' : 'no'}`);
      if (info.shotError) failed++;
    } catch (error) {
      failed++;
      console.log(`${shot.name}  FAILED: ${error.message}`);
    }
    for (const line of errors) console.log(`  ${line}`);
    await page.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
