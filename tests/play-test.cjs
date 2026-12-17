// Every ticket, through the real screen: apply the level's answer to the UI state, press the One
// Button, answer the after-question, and expect the win card. Group a or b: half the tickets each.
const { launch, open, waitFrames, check, done } = require('./lib.cjs');
(async () => {
  const half = process.argv[2];
  const browser = await launch();
  const page = await open(browser, { width: 1280, height: 800 }, { motion: false, sound: false, mode: 'expert' });
  await waitFrames(page);
  check(await page.evaluate(() => window.__onebutton.webgl), 'WebGL is running');
  let ids = await page.evaluate(() => window.__onebutton.levels());
  ids = [...ids, 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];
  if (half === 'a') ids = ids.filter((_, i) => i % 2 === 0); else if (half === 'b') ids = ids.filter((_, i) => i % 2 === 1);
  for (const id of ids) {
    try {
      await page.evaluate((x) => window.__onebutton.open(x, x.startsWith('c')), id);
      if (id === 'F') await page.click('[data-finale-start]');
      await page.waitForFunction(() => window.__onebutton.screen === 'level');
      await page.evaluate(() => window.__onebutton.solve());
      // The prologue and drills have no One Button: drive them through the test hook.
      if (await page.$('.one-button')) await page.click('.one-button'); else await page.evaluate(() => window.__onebutton.run());
      if (await page.evaluate(() => !!document.querySelector('.survey-prompt'))) {
        await page.click('.survey-prompt [data-answer="redis"]');
      }
      // After-question: answer it with the right choice.
      const deadline = Date.now() + 30000;
      let won = false;
      while (Date.now() < deadline) {
        if (await page.$('.veil.app .win') || await page.$('[data-ending]')) { won = true; break; }
        const q = await page.$('.quiz.one');
        if (q) {
          const ans = await page.evaluate((lid) => window.__onebutton.answer(lid), id);
          await page.click(`.quiz.one [data-choice="${ans}"]`);
          await page.waitForSelector('.quiz.one', { state: 'detached', timeout: 10000 });
        }
        await page.waitForTimeout(150);
      }
      const st = await page.evaluate(() => window.__onebutton.level());
      check(won, `${id} wins${won ? '' : `: ${JSON.stringify({ runs: st?.runs, goals: st?.goals?.filter((g) => !g.ok) })} ${await page.evaluate(() => document.querySelector('.hintbox')?.textContent ?? '')} ${await page.evaluate(() => document.querySelector('.console')?.textContent.slice(-300) ?? '')}`}`);
      await page.evaluate(() => document.querySelector('.veil.app')?.remove());
    } catch (e) { check(false, `${id}: ${e.message.split('\n')[0]}`); }
  }
  await browser.close();
  done();
})();
