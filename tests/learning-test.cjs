// The first five minutes of a new player, with real clicks: title, mode, map, the first Learn tour,
// the guided first ticket, its win card, and the ad hoc ticket's planned failure.
const { launch, open, waitFrames, check, done } = require('./lib.cjs');
(async () => {
  const browser = await launch();
  const page = await open(browser, { width: 1280, height: 800 }, { motion: false, sound: false });
  await waitFrames(page);
  await page.click('.one-button.hero');
  await page.click('[data-mode="new"]');
  check(await page.evaluate(() => window.__onebutton.screen) === 'map', 'map after choosing New to Ansible');
  check(await page.locator('[data-world="2"].locked').count() === 1, 'world 2 is locked at the start');
  check(await page.locator('[data-level="1-2"]').isDisabled(), 'ticket 1-2 waits for 1-1');
  await page.click('[data-level="1-1"]');
  check(await page.evaluate(() => window.__onebutton.screen) === 'lesson', 'first ticket opens the Learn tour first');
  for (let i = 0; i < 8; i++) await page.click('[data-lesson-next]');
  check(await page.evaluate(() => window.__onebutton.screen) === 'level', 'tour leads into ticket 1-1');
  // The guide.
  await page.click('.coach .btn.primary');
  await page.click('[data-host="web1"]');
  await page.click('[data-pad="webservers"]');
  check((await page.evaluate(() => window.__onebutton.level().groups.web1)).join() === 'webservers', 'click host then pad puts web1 in webservers');
  await page.click('[data-host="web2"]'); await page.keyboard.press('1');
  await page.click('[data-host="db1"]'); await page.click('[data-pad="dbservers"]');
  check(await page.evaluate(() => window.__onebutton.level().coach?.expect) === 'run', 'guide moves to the button once every host has a group');
  check((await page.textContent('.yaml-box')).includes('webservers:'), 'inventory YAML is written live');
  await page.keyboard.press('Space');
  await page.waitForSelector('.veil.app .win', { timeout: 15000 });
  check(true, '1-1 is won with real clicks and the keyboard');
  check((await page.textContent('.console')).includes('SUCCESS'), 'ping output is shown');
  await page.click('[data-next]');
  check(await page.evaluate(() => window.__onebutton.level()?.id) === '1-2', 'Next opens 1-2');
  // The ad hoc ticket: the planned become failure, then the fix.
  await page.evaluate(() => { localStorage.setItem('onebutton.toured', JSON.stringify(['1', '2'])); window.__onebutton.open('2-1'); });
  await page.click('[data-target="pattern"] >> text=webservers');
  await page.click('.one-button');
  await page.waitForFunction(() => !window.__onebutton.level().busy);
  check((await page.textContent('.console')).includes('This command has to be run under the root user.'), '2-1 shows the real dnf root error');
  check((await page.textContent('.console')).includes('In plain words'), 'and explains it in plain words');
  await page.click('[data-toggle="become"] input');
  await page.click('.one-button');
  await page.waitForSelector('.veil.app .win', { timeout: 15000 });
  check(await page.locator('.veil.app .bigstars .on').count() === 3, '2-1 with only the planned failure earns three stars');
  await browser.close();
  done();
})();
