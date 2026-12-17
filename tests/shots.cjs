// Screenshots of the main screens, for a look by eye. Not part of run-all.
const { launch, open, waitFrames, check, done, shot } = require('./lib.cjs');
(async () => {
  const browser = await launch();
  const page = await open(browser, { width: 1440, height: 900 }, { motion: true, sound: false, mode: 'new', toured: ['1', '2', '3', '4', '5', '6', '7'] });
  await waitFrames(page);
  const hook = (f, a) => page.evaluate(f, a);
  await shot(page, 'title');
  await hook(() => { localStorage.setItem('onebutton.stars', JSON.stringify({ 'P-1': 3, 'P-2': 3, 'P-3': 3, '1-1': 3, '1-2': 2, '1-3': 3, '1-4': 3, '1-5': 3 })); localStorage.setItem('onebutton.quiz', JSON.stringify(['1'])); window.__onebutton.map(); });
  await page.waitForTimeout(1500); await shot(page, 'map');
  await hook(() => window.__onebutton.open('P-3')); await page.waitForTimeout(4000); await shot(page, 'prologue-rush');
  await hook(() => window.__onebutton.open('1-2')); await page.click('.coach .btn.primary').catch(() => {}); await page.waitForTimeout(800); await shot(page, 'logbook');
  await hook(() => window.__onebutton.open('1-5')); await page.waitForTimeout(800); await page.hover('[data-option="0"]').catch(() => {}); await page.waitForTimeout(600); await shot(page, 'drill');
  await hook(() => window.__onebutton.solve()); await hook(() => window.__onebutton.run());
  check(await hook(() => window.__onebutton.level().done), '1-5 drill can be finished');
  await hook(() => { document.querySelector('.veil.app')?.remove(); window.__onebutton.open('2-2'); }); await page.waitForTimeout(600);
  await page.click('.bet >> nth=0'); await page.click('.bet >> nth=1'); await page.click('.bet >> nth=1');
  await hook(() => window.__onebutton.setMode('expert')); await hook(() => window.__onebutton.open('2-2'));
  // A first run with enabled left false must be undone by the flicker.
  await page.locator('[data-target="pattern"] button').first().click().catch(() => {});
  await hook(() => window.__onebutton.solve());
  await page.click('.one-button'); await page.waitForTimeout(6000);
  await shot(page, 'flicker');
  await hook(() => { document.querySelector('.veil.app')?.remove(); window.__onebutton.setMode('new'); window.__onebutton.open('3-5'); }); await page.waitForTimeout(500);
  await hook(() => window.__onebutton.solve()); await page.click('.one-button'); await page.waitForTimeout(7000); await shot(page, 'keepers-log');
  await hook(() => { document.querySelector('.veil.app')?.remove(); window.__onebutton.open('6-1'); }); await page.waitForTimeout(1200); await shot(page, 'pedestal');
  await hook(() => { document.querySelector('.veil.app')?.remove(); window.__onebutton.open('7-2'); }); await page.waitForTimeout(800); await shot(page, 'workflow');
  await hook(() => { document.querySelector('.veil.app')?.remove(); window.__onebutton.open('F'); }); await page.click('[data-finale-start]');
  await hook(() => window.__onebutton.solve()); await page.click('.one-button');
  await page.waitForSelector('[data-ending]', { timeout: 90000 }); await page.waitForTimeout(3500);
  check(true, 'Festival Night reaches the light show'); await shot(page, 'light-show');
  await hook(() => { localStorage.setItem('onebutton.quiz', '[]'); }); await page.keyboard.press('Escape');
  await hook(() => window.__onebutton.map(1)); await page.click('[data-checkpoint="1"]'); await page.waitForTimeout(2500); await shot(page, 'storm');
  await page.setViewportSize({ width: 390, height: 844 }); await hook(() => window.__onebutton.open('1-2')); await page.waitForTimeout(800); await shot(page, 'mobile');
  await browser.close();
  done();
})();
