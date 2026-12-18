// Attract mode (ui/attract.ts): ?demo=1 plays the real game by itself and loops, shows its label
// (hidden with label=0), a key or a click returns to the title without starting a game, nothing in
// localStorage changes, and reduced motion keeps the idle demo from starting by itself.
const { GAME, launch, check, done } = require('./lib.cjs');
const URL = `file://${GAME}`;
const SEED = { mode: 'new', stars: { '1-1': 2, 'P-1': 3 }, coins: 7, sound: false, toured: ['1'], terms: ['host'] };

/** Opens the game with the given query and settings already in localStorage. */
async function openAt(browser, query, settings = SEED, opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...opts });
  await page.goto(URL);
  await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(`onebutton.${k}`, JSON.stringify(v)); }, settings);
  await page.goto(`${URL}${query}`);
  await page.waitForFunction(() => window.__onebutton && window.__onebutton.demo);
  return page;
}
const storage = (page) => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
const demo = (page) => page.evaluate(() => ({ ...window.__onebutton.demo(), screen: window.__onebutton.screen, level: window.__onebutton.level(), frames: window.__onebutton.frames(), music: window.__onebutton.music(), veil: !!document.querySelector('.veil'), labelText: document.querySelector('.attract-label')?.textContent ?? null }));
const waitActive = (page, on, timeout = 8000) => page.waitForFunction((x) => window.__onebutton.demo().active === x, on, { timeout, polling: 100 }).then(() => true, () => false);

(async () => {
  const browser = await launch();

  // ?demo=1: starts by itself after the short title gap, plays real requests, loops, saves nothing.
  {
    const page = await openAt(browser, '?demo=1');
    const before = await storage(page);
    const t0 = Date.now();
    await waitActive(page, true, 6000);
    let s = await demo(page);
    check(s.active && s.titleToStart !== null && s.titleToStart <= 3000, `?demo=1 starts the demo about 2 s after the title appears (${s.titleToStart} ms; page load to start ${s.firstStart} ms)`);
    check(s.label && /demo/i.test(s.labelText || '') && /press any key/i.test(s.labelText || ''), `the label shows: "${s.labelText}"`);
    check(s.music.level === 0, '?demo=1 is muted');
    await page.waitForFunction(() => window.__onebutton.screen === 'level' && window.__onebutton.level()?.id === '1-2', null, { timeout: 5000 });
    const g1 = (await demo(page)).level.groups;
    const f1 = (await demo(page)).frames;
    await page.waitForTimeout(2500);
    s = await demo(page);
    const placed = (g) => Object.values(g).reduce((n, x) => n + x.length, 0);
    check(placed(s.level.groups) > placed(g1), `the keeper writes hosts into groups (${placed(g1)} → ${placed(s.level.groups)} ticks)`);
    check(s.frames > f1, `the island keeps rendering (${f1} → ${s.frames} frames)`);
    // The ping runs and the request is won: the win card shows, with every host in the right group.
    const won = await page.waitForFunction(() => window.__onebutton.level()?.runs >= 1 && !!document.querySelector('.veil.app .win'), null, { timeout: 20000, polling: 100 }).then(() => true, () => false);
    s = await demo(page);
    check(won, `1-2 is run and won (runs ${s.level?.runs})`);
    check(JSON.stringify(s.level?.groups) === JSON.stringify({ web1: ['webservers'], web2: ['webservers'], web3: ['webservers'], db1: ['dbservers'], db2: ['dbservers'] }), 'every host is under the right group');
    // Then the ad hoc request and the playbook: the playbook gets its two tasks and wins.
    const pb = await page.waitForFunction(() => window.__onebutton.level()?.id === '3-1' && window.__onebutton.level()?.pb?.[0]?.tasks?.length === 2, null, { timeout: 30000, polling: 100 }).then(() => true, () => false);
    check(pb, 'the demo goes on to 3-1 and builds a two-task playbook');
    const pbWon = await page.waitForFunction(() => window.__onebutton.level()?.id === '3-1' && !!document.querySelector('.veil.app .win'), null, { timeout: 25000, polling: 100 }).then(() => true, () => false);
    check(pbWon, '3-1 is run and won');
    // Back to the title, then it loops.
    const back = await page.waitForFunction(() => !window.__onebutton.demo().active && window.__onebutton.screen === 'title', null, { timeout: 15000, polling: 100 }).then(() => true, () => false);
    const secs = Math.round((Date.now() - t0) / 1000);
    check(back, `the demo returns to the title by itself (${secs} s after load)`);
    check(secs >= 30 && secs <= 55, `one demo run lasts about 30 to 45 s plus the title gap (${secs} s)`);
    check(!(await demo(page)).label, 'the label is gone on the title');
    check(await waitActive(page, true, 6000) && (await demo(page)).runs === 2, 'with ?demo=1 it loops: a second run starts');
    check(await storage(page) === before, 'localStorage is byte-identical after a whole demo run');
    // A key press during the demo: back to the title at once, and the key does not start a game.
    await page.waitForFunction(() => window.__onebutton.screen === 'level', null, { timeout: 8000 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    s = await demo(page);
    check(!s.active && s.screen === 'title' && !s.veil && !s.label, `Enter ends the demo on the title (screen ${s.screen}, active ${s.active})`);
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    check((await demo(page)).screen === 'title', 'a later key on the title works as usual (Space does nothing there)');
    check(await storage(page) === before, 'localStorage is still byte-identical after the key press');
    check(!(await demo(page)).looping, 'after an input, ?demo=1 stops looping');
    await page.close();
  }

  // A click on the Start button's spot during the demo: back to the title, and Start is not pressed.
  {
    // Where Start sits, measured on a plain title (same viewport), before the demo page opens.
    const plain = await openAt(browser, '');
    const b = await plain.evaluate(() => { const r = document.querySelector('.one-button.hero').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await plain.close();
    const page = await openAt(browser, '?demo=1&idle=2');
    const before = await storage(page);
    check(await waitActive(page, true), 'the demo starts (?demo=1&idle=2)');
    await page.waitForFunction(() => window.__onebutton.screen === 'level', null, { timeout: 8000 });
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(600);
    let s = await demo(page);
    check(!s.active && s.screen === 'title' && !s.veil, `a click on Start's spot ends the demo on the title without starting a game (screen ${s.screen})`);
    // Left alone again (idle=2, motion on), the demo starts by itself; a tap-like second click later still works normally.
    check(await waitActive(page, true, 6000), 'left idle on the title, the demo starts again by itself');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    check((await demo(page)).screen === 'title', 'Escape ends it too');
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(600);
    s = await demo(page);
    check(s.screen === 'map' || s.screen === 'mode', `a normal click on Start afterwards starts the game (screen ${s.screen})`);
    check(await storage(page) === before, 'localStorage is unchanged by the demo runs');
    await page.close();
  }

  // ?demo=1&label=0 hides the label but still plays.
  {
    const page = await openAt(browser, '?demo=1&label=0');
    check(await waitActive(page, true), '?demo=1&label=0 starts the demo');
    await page.waitForTimeout(500);
    const s = await demo(page);
    check(!s.label && !(await page.$('.attract-label')), 'label=0 hides the label');
    await page.close();
  }

  // Idle auto-start, and reduced motion keeping it off.
  {
    let page = await openAt(browser, '?idle=1');
    check(await waitActive(page, true, 5000), 'idle on the title (idle=1) starts the demo by itself');
    await page.close();
    page = await openAt(browser, '?idle=1', SEED, { reducedMotion: 'reduce' });
    await page.waitForTimeout(4000);
    let s = await demo(page);
    check(s.runs === 0 && s.screen === 'title', `prefers-reduced-motion: the idle demo does not start (runs ${s.runs})`);
    await page.close();
    page = await openAt(browser, '?idle=1', { ...SEED, motion: false });
    await page.waitForTimeout(4000);
    s = await demo(page);
    check(s.runs === 0 && s.screen === 'title', `the game's own Motion: Reduced setting: the idle demo does not start (runs ${s.runs})`);
    await page.close();
    page = await openAt(browser, '?demo=1', SEED, { reducedMotion: 'reduce' });
    check(await waitActive(page, true, 6000), 'with reduced motion, ?demo=1 still plays');
    await page.waitForFunction(() => window.__onebutton.level()?.runs >= 1, null, { timeout: 25000, polling: 100 }).then(() => check(true, 'with reduced motion the demo still runs a request'), () => check(false, 'with reduced motion the demo still runs a request'));
    await page.close();
  }

  await browser.close();
  done();
})();
