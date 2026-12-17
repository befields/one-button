// The first minutes of a new keeper, with real clicks: title, mode, the map, the prologue by hand,
// the first Learn tour, the logbook in 1-1 with Beam's guide, and the plain report in world 2.
const { launch, open, waitFrames, check, done } = require('./lib.cjs');
(async () => {
  const browser = await launch();
  const page = await open(browser, { width: 1280, height: 800 }, { motion: false, sound: false });
  await waitFrames(page);
  check(await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)) >= 17, 'body text is at least 17 px');
  await page.click('.one-button.hero');
  await page.click('[data-mode="new"]');
  check(await page.evaluate(() => window.__onebutton.screen) === 'map', 'map after choosing New keeper');
  check(await page.evaluate(() => window.__onebutton.music().mood) === 'harbour', 'the map plays the harbour music');
  check(await page.locator('[data-world="1"].locked').count() === 1, 'world 1 waits for the prologue');
  check((await page.textContent('.nights')).includes('8 nights'), 'the map counts the nights to the festival');
  // The prologue: fix three stalls by hand.
  await page.click('[data-level="P-1"]');
  check(await page.evaluate(() => window.__onebutton.level()?.kind) === 'manual', 'P-1 is done by hand');
  check(await page.evaluate(() => window.__onebutton.music().mood) === 'rush', 'the prologue plays the ferry-clock music');
  await page.click('.coach .btn.primary');
  await page.click('.coach .btn.primary');
  for (const [i, n] of ['web1', 'web2', 'web3'].entries()) {
    await page.click(`.labels [data-host="${n}"]`);
    await page.click('[data-fix="right"]');
    await page.waitForFunction((k) => window.__onebutton.level().lit >= k, i + 1);
  }
  await page.waitForSelector('.veil.app .win', { timeout: 15000 });
  check(true, 'P-1 is won by logging in to each host');
  // World 1 opens with the tour, then the logbook.
  await page.evaluate(() => { localStorage.setItem('onebutton.stars', JSON.stringify({ 'P-1': 3, 'P-2': 3, 'P-3': 3 })); document.querySelector('.veil.app')?.remove(); window.__onebutton.map(1); });
  check(await page.locator('[data-world="1"].locked').count() === 0, 'world 1 opens after the prologue');
  await page.click('[data-level="1-1"]');
  check(await page.evaluate(() => window.__onebutton.screen) === 'lesson', 'first request opens the Learn tour first');
  for (let i = 0; i < 12 && await page.evaluate(() => window.__onebutton.screen) === 'lesson'; i++) await page.click('[data-lesson-next]');
  check(await page.evaluate(() => window.__onebutton.screen) === 'level', 'tour leads into 1-1');
  check(await page.locator('.yaml-wrap.open').count() === 0, 'the file stays face down until asked for');
  check(await page.locator('.logbook').count() === 1, 'the logbook is on screen');
  check(await page.evaluate(() => window.__onebutton.music().mood) === 'work', 'a request plays the work music');
  await page.click('.coach .btn.primary');
  await page.click('.labels [data-host="web1"]');
  check((await page.evaluate(() => window.__onebutton.level().written)).includes('web1'), 'clicking web1 writes it in the logbook');
  await page.click('[data-cell="web2:book"]');
  await page.click('[data-cell="db1:book"]');
  check(await page.evaluate(() => window.__onebutton.level().coach?.target) === 'aim', 'Beam moves on to aiming once all are written');
  await page.click('.coach .btn.primary');
  await page.click('[data-aim="all"]');
  await page.click('.flip');
  check((await page.textContent('.yaml-box')).includes('web1'), 'turning the card over shows the inventory file');
  check((await page.textContent('.yaml-wrap .explain')).includes('inventory'), 'and says what that file is');
  await page.keyboard.press('r');
  await page.waitForFunction(() => document.querySelector('.veil.app .win') || document.querySelector('.quiz.one'), null, { timeout: 15000 });
  check(true, '1-1 is won with clicks and the keyboard');
  check((await page.textContent('.console')).includes('answered the light'), 'the report is in plain words');
  // World 2: bets, and the plain report of a failure.
  await page.evaluate(() => { localStorage.setItem('onebutton.toured', JSON.stringify(['1', '2'])); window.__onebutton.open('2-1'); });
  check(await page.locator('.bet').count() > 0, 'world 2 shows bets on the lanterns');
  await page.click('.bet >> nth=0');
  check(Object.keys(await page.evaluate(() => window.__onebutton.level().bets)).length === 1, 'a bet can be placed');
  await page.evaluate(() => window.__onebutton.solve());
  await page.click('.one-button');
  await page.waitForFunction(() => document.querySelector('.veil.app .win') || document.querySelector('.quiz.one'), null, { timeout: 15000 });
  check(true, '2-1 is won');
  check(!(await page.textContent('.console')).includes('PLAY RECAP'), 'no raw Ansible output before the keeper\'s log');
  // 3-5 unlocks the keeper's log.
  await page.evaluate(() => { document.querySelector('.veil.app')?.remove(); localStorage.setItem('onebutton.toured', JSON.stringify(['1', '2', '3'])); window.__onebutton.open('3-5'); });
  check(await page.evaluate(() => window.__onebutton.level().log) === true, '3-5 opens the keeper\'s log');
  await browser.close();
  done();
})();
