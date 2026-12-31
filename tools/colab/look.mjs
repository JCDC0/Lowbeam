/**
 * Opens the game in Chrome on the machine's GPU and runs a page script in it.
 *   node look.mjs <page-script.js>
 */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome-stable', headless: true, protocolTimeout: 0, userDataDir: '/content/profile',
  defaultViewport: { width: 1280, height: 720 },
  args: ['--no-sandbox', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
// The page as one sees it, HUD and all, for what is no canvas: `await grab('name')` in the page script.
await page.exposeFunction('grab', async (/** @type {string} */ name) => { await page.screenshot({ path: `/content/game/tools/shots/${name}.png` }); });
await page.exposeFunction('size', (/** @type {number} */ width, /** @type {number} */ height) => page.setViewport({ width, height }));
// The processor's profile of what lies between: `await profile()` starts it, `await profile('name')` writes tools/shots/name.cpuprofile.
const cdp = await page.createCDPSession();
await cdp.send('Profiler.enable');
await page.exposeFunction('profile', async (/** @type {string} */ name) => {
  if (!name) return cdp.send('Profiler.start').then(() => undefined);
  const { profile } = await cdp.send('Profiler.stop');
  fs.writeFileSync(`/content/game/tools/shots/${name}.cpuprofile`, JSON.stringify(profile));
});
await page.goto('http://localhost:8055/');
const gpu = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
});
console.log('renderer:', gpu);
if (!/NVIDIA/.test(gpu)) throw new Error('Chrome is not on the GPU');
await page.waitForFunction('window.__lowbeam', { timeout: 60000 });
const t0 = Date.now();
const out = await page.evaluate(`(async () => {\n${fs.readFileSync(process.argv[2], 'utf8')}\n})()`);
console.log('result:', JSON.stringify(out), `in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close();
