// Host labels over the island never overlap each other, and the bet hint clears the big button and its pulsing ring,
// on every island level at a desktop, a tablet and a phone size.
const { launch, open, waitFrames, check, done, shot } = require('./lib.cjs');
const SIZES = [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }];
(async () => {
  const browser = await launch();
  for (const vp of SIZES) {
    const page = await open(browser, vp, { motion: false, sound: false, mode: 'new', toured: ['1', '2', '3', '4', '5', '6', '7'] });
    await waitFrames(page);
    // A frozen page (a layout loop) fails by name instead of hanging the run.
    const ev = (f, a) => Promise.race([page.evaluate(f, a), new Promise((_, no) => setTimeout(() => no(new Error(`${vp.width}px: the page stopped answering`)), 20000))]);
    const ids = await ev(() => window.__onebutton.levels());
    const bad = [], hint = [], hidden = [], barHidden = [];
    let seen = 0;
    for (const id of ids) {
      await ev((i) => { document.querySelector('.veil.app')?.remove(); window.__onebutton.open(i); }, id);
      await page.waitForTimeout(900); // the camera eases to the new level first
      const r = await ev(() => {
        const box = (el) => el.getBoundingClientRect();
        const hit = (a, b, g = 1) => a.left < b.right - g && b.left < a.right - g && a.top < b.bottom - g && b.top < a.bottom - g;
        const labs = [...document.querySelectorAll('.labels .hlabel')].filter((el) => getComputedStyle(el).visibility !== 'hidden' && el.offsetWidth);
        const over = [];
        for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) if (hit(box(labs[i]), box(labs[j]))) over.push(`${labs[i].dataset.anchor}/${labs[j].dataset.anchor}`);
        // the button's ring pulses out past the button, so the hint must clear the ring at its widest (scale 1.25, @keyframes ring)
        const h = document.querySelector('.bet-hint'), b = document.querySelector('.one-button .ob-ring');
        let ring = b && box(b); if (ring) { const g = ring.width / 8; ring = { left: ring.left - g, right: ring.right + g, top: ring.top - g, bottom: ring.bottom + g }; }
        const panels = [...document.querySelectorAll('.panel')].filter((el) => el.offsetWidth && getComputedStyle(el).visibility !== 'hidden').map(box);
        const under = labs.filter((el) => panels.some((pb) => hit(box(el), pb))).map((el) => el.dataset.anchor);
        // on wide screens the button bar sits between the panels: none of its controls may run under one
        const bar = innerWidth >= 900 ? [...document.querySelectorAll('.button-row > *, .button-row .tools > *')].filter((el) => el.offsetWidth && !el.classList.contains('tools') && !el.classList.contains('side')) : [];
        const barUnder = bar.filter((el) => panels.some((pb) => hit(box(el), pb, 0))).map((el) => el.textContent.trim().slice(0, 20));
        return { n: labs.length, over, under, barUnder, hint: !!(h && ring && h.offsetWidth && hit(box(h), ring, 0)) };
      });
      if (r.n) seen++;
      if (r.over.length) bad.push(`${id}: ${r.over.join(', ')}`);
      if (r.hint) hint.push(id);
      if (r.under.length) hidden.push(`${id}: ${r.under.join(', ')}`);
      if (r.barUnder.length) barHidden.push(`${id}: ${r.barUnder.join(', ')}`);
      if ((r.over.length || r.hint || r.under.length || r.barUnder.length) && process.env.ONEBUTTON_SHOTS) await shot(page, `labels-${vp.width}-${id}`);
    }
    check(seen > 10, `${vp.width}×${vp.height}: host labels were measured on ${seen} levels`);
    check(!bad.length, `${vp.width}×${vp.height}: no two host labels overlap${bad.length ? ` (${bad.slice(0, 6).join('; ')})` : ''}`);
    check(!hidden.length, `${vp.width}×${vp.height}: no host label sits under a side panel${hidden.length ? ` (${hidden.slice(0, 6).join('; ')})` : ''}`);
    check(!barHidden.length, `${vp.width}×${vp.height}: no button-bar control runs under a side panel${barHidden.length ? ` (${barHidden.slice(0, 6).join('; ')})` : ''}`);
    check(!hint.length, `${vp.width}×${vp.height}: the bet hint clears the big button and its pulsing ring${hint.length ? ` (${hint.slice(0, 6).join(', ')})` : ''}`);
    await page.close();
  }
  await browser.close();
  done();
})();
