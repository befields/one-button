// Shared helpers for the headless checks (Playwright + headless Chrome, software WebGL).
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const GAME = path.join(ROOT, 'onebutton.html');
const GAME_URL = `file://${GAME}`;
const SHOTS = path.join(ROOT, 'shots');

const pageErrors = [];
async function launch() {
  if (!fs.existsSync(GAME)) throw new Error('onebutton.html missing: run npm run build first');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
  });
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (o) => { const page = await newPage(o); page.on('pageerror', (e) => pageErrors.push(String(e))); return page; };
  return browser;
}

/** Opens the game fresh at a viewport, with optional settings in localStorage. */
async function open(browser, viewport = { width: 1280, height: 800 }, settings = {}) {
  const page = await browser.newPage({ viewport });
  await page.goto(GAME_URL);
  await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(`onebutton.${k}`, JSON.stringify(v)); }, settings);
  await page.reload();
  await page.waitForFunction(() => window.__onebutton && window.__onebutton.screen === 'title');
  return page;
}
async function waitFrames(page, n = 4, timeout = 60000) {
  await page.waitForFunction((k) => window.__onebutton.frames() >= k, n, { timeout, polling: 100 });
}

let failures = 0;
function check(ok, msg) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failures++; }
function done() {
  check(pageErrors.length === 0, `no uncaught errors${pageErrors.length ? `: ${pageErrors.slice(0, 3).join(' | ')}` : ''}`);
  if (failures) { console.log(`${failures} check(s) failed`); process.exitCode = 1; } else console.log('all checks passed');
}
async function shot(page, name) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); }

module.exports = { ROOT, GAME, SHOTS, launch, open, waitFrames, check, done, shot };
