// Local test helper: open a SKYROOT page in headless Chromium, report console errors, take a shot.
// Not part of the game (nothing under game/ references it).
const { chromium } = require('/home/hatch/workspace/makefun/node_modules/playwright');

(async () => {
  const url = process.argv[2];
  const out = process.argv[3];
  const shotMode = url.includes('shot=');
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`PAGEERROR: ${e.message}\n${e.stack ?? ''}`));
  page.on('requestfailed', (r) => logs.push(`REQFAIL: ${r.url()} ${r.failure()?.errorText}`));
  await page.goto(url, { waitUntil: 'load' });
  if (shotMode) {
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 }).catch(() => logs.push('TIMEOUT waiting for __shotReady'));
  }
  await page.waitForTimeout(shotMode ? 500 : 3500);
  await page.screenshot({ path: out, type: 'jpeg', quality: 88 });
  const info = await page.evaluate(() => ({
    ready: window.__shotReady,
    shotError: window.__shotError ?? null,
    hasGame: Boolean(window.__game),
    mode: window.__game?.mode,
    webgl: Boolean(window.__game?.renderer?.gl),
    mesh: Boolean(window.__game?.renderer?.mesh),
    verts: window.__game?.renderer?.mesh?.vertexCount ?? 0,
    crystals: window.__game?.crystals,
    fps: window.__game?.time,
  }));
  console.log(JSON.stringify({ url, info, logs }, null, 2));
  await browser.close();
})();
