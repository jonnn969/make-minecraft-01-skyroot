#!/usr/bin/env node
// Screenshot tool for EMBERFALL: drives the staged scenes with Playwright's headless Chromium and
// saves a JPEG under 256 KiB with its long side at most 1280 px, the size the hand-in expects.
//
//   node tools/capture.cjs "<url>" screenshots/1-start.jpg
//   node tools/capture.cjs "http://localhost:8080/?shot=cover&seed=7" screenshots/1-start.jpg 1280 720
//
// It waits for window.__shotReady, surfaces window.__shotError, and retries with lower JPEG quality
// until the file fits. No network access is needed by the game itself; everything is local.

const { chromium } = require('playwright-core');
const { existsSync, mkdirSync, statSync, writeFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('usage: node tools/capture.cjs <url> <output.jpg> [width] [height]');
  process.exit(2);
}

const [url, output, widthArg, heightArg] = args;
const width = Number(widthArg) || 1280;
const height = Number(heightArg) || 720;
const outPath = resolve(output);
mkdirSync(dirname(outPath), { recursive: true });

const CANDIDATES = [
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-linux/headless_shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux/chrome`,
];
const executablePath = process.env.CHROME_PATH || CANDIDATES.find((path) => existsSync(path));

const MAX_BYTES = 256 * 1024;

async function main() {
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--enable-webgl',
      '--hide-scrollbars',
    ],
  });

  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 60000 });
    const shotError = await page.evaluate(() => window.__shotError || null);
    if (shotError) throw new Error(`scene failed: ${shotError}`);
    if (errors.length > 0) {
      console.warn(`page reported ${errors.length} error(s):\n${errors.join('\n')}`);
    }

    // Let one more frame flush the staged state before the shutter.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    let bytes = null;
    for (const quality of [90, 84, 78, 72, 66, 58, 50, 42]) {
      const buffer = await page.screenshot({ type: 'jpeg', quality });
      if (buffer.length <= MAX_BYTES) {
        bytes = buffer;
        break;
      }
      bytes = buffer;
    }
    if (bytes.length > MAX_BYTES) {
      throw new Error(`screenshot is ${bytes.length} bytes, over the ${MAX_BYTES} limit`);
    }
    writeFileSync(outPath, bytes);
    const info = await page.evaluate(() => ({
      mode: window.__game?.mode,
      shards: window.__game?.shards,
      gl: Boolean(window.__game?.renderer?.gl),
    }));
    console.log(
      `${outPath} ${(bytes.length / 1024).toFixed(1)} KiB · ${width}x${height} · mode=${info.mode} shards=${info.shards} webgl2=${info.gl}`,
    );
    if (errors.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`capture failed: ${error.message}`);
  process.exit(1);
});
