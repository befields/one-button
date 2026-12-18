// One Button: the app. Title, mode choice, the map of the Lantern Isles, Learn tours, storms
// (checkpoints), the finale and Festival Night, the Harbour master exam, the Terms book and settings.
// Requests themselves live in ui/level.ts (Ansible work) and ui/side.ts (by hand, and drills).
import './ui/style.css';
// First, so its capture-phase listeners see every key and click before the game's own.
import { attract } from './ui/attract.ts';
import { Island, type HostView } from './render/island.ts';
import { LevelView, type HostLevel } from './ui/level.ts';
import { ManualView, DrillView, type GameView } from './ui/side.ts';
import { LEVELS, byId, worldLevels, checkpointOf } from './content/levels.ts';
import { CHECKPOINTS, EXPERT } from './content/checks.ts';
import { WORLDS, TERMS, LESSONS, EXPERT_INTRO } from './content/teach.ts';
import type { Level, Lesson, Question, InventoryLevel, AdhocLevel } from './content/types.ts';
import { store, type Mode } from './store.ts';
import { sfx } from './audio/sfx.ts';
import { music, type Mood } from './audio/music.ts';
import { createLogo } from './ui/logo.ts';
import { $, clear, h, put, shuffle } from './ui/dom.ts';

type Screen = 'title' | 'mode' | 'map' | 'lesson' | 'level' | 'quiz' | 'expert' | 'end';

const canvas = $('#stage') as unknown as HTMLCanvasElement;
const ui = $('#ui')!;
let island: Island | null = null;
try { island = new Island(canvas); canvas.style.display = 'block'; } catch { /* no WebGL: the game still works with a plain background */ }
const isl = island ?? stubIsland();
let screen: Screen = 'title';
let view: GameView | null = null;
let lessonKey: ((e: KeyboardEvent) => boolean) | null = null;
let openWorld = 0;
const worldOf = (n: number) => WORLDS.find((w) => w.n === n) ?? WORLDS[0];
const LAST = Math.max(...WORLDS.map((w) => w.n));

function applySettings() {
  document.documentElement.classList.toggle('light', store.theme === 'light');
  isl.setTheme(store.theme === 'dark');
  isl.motion = store.motion;
  isl.setQuality(store.quality);
  document.documentElement.classList.toggle('still', !store.motion);
}
applySettings();

const expert = () => store.mode === 'expert';
const levelOpen = (l: Level) => {
  if (expert()) return true;
  if (!worldOpen(l.world)) return false;
  const ls = worldLevels(l.world); const i = ls.indexOf(l);
  return i <= 0 || store.solved(ls[i - 1].id);
};
const worldOpen = (w: number): boolean => expert() || w === 0 || (checkpointOf(w - 1) ? checkpointDone(w - 1) : worldDone(w - 1));
const checkpointDone = (w: number) => { const c = checkpointOf(w); return !c || (store.quizPassed(w) && store.solved(c.final)); };
const worldDone = (w: number) => worldLevels(w).every((l) => store.solved(l.id));

function go(s: Screen, mood: Mood = 'harbour') {
  screen = s;
  music.set(mood);
  view?.destroy(); view = null; lessonKey = null;
  clear(ui);
  for (const x of document.querySelectorAll('.veil, .linkmenu, .toast')) x.remove();
  isl.setInsets(0, 0, 0, 0);
  isl.setOverlay(null);
  isl.setStorm(false);
  isl.setView('island');
  isl.fest.lightShow(0);
  isl.fest.setIsles(0);
}
/** Nights left before Festival Night: one per world not yet finished. */
const nightsLeft = () => WORLDS.filter((w) => w.n > 0 && !(worldDone(w.n) && checkpointDone(w.n))).length;

// ------------------------------------------------------------------ title and mode
function title() {
  go('title');
  isl.setHosts(fleet(5), []); isl.drift = true;
  const start = () => { sfx.press(); if (store.mode) map(); else modePick(); };
  ui.append(h('div', { class: 'page title' },
    h('div', { class: 'brandbar' }, createLogo(store.theme === 'light' ? 'standard' : 'reverse')),
    h('div', { class: 'title-block' },
      h('div', { class: 'kicker' }, 'A game about Ansible Automation Platform'),
      h('h1', { class: 'big' }, 'One Button'),
      h('p', { class: 'lede' }, 'The Starlight Festival comes to the Lantern Isles in eight nights. You are the new lighthouse keeper, and every stall, ferry and light runs on a server. Keep them all lit, from one button.'),
      h('button', { class: 'one-button hero', onclick: start, 'aria-label': 'Start (Enter)' }, h('span', { class: 'ob-ring' }), h('span', { class: 'ob-label' }, 'Start')),
      h('p', { class: 'small dim' }, 'Press the button or Enter. Mouse, touch and keyboard all work.'),
    ),
    h('div', { class: 'title-foot' }, h('button', { class: 'btn ghost', onclick: settings }, 'Settings'), h('span', { class: 'dim small' }, 'Runs offline. Nothing leaves this page.')),
  ));
  attract.onTitle();
}

// ------------------------------------------------------------------ attract mode (the demo)
// A good keeper plays three early requests through the real screens: the scripted player clicks
// the same buttons a person would (synthetic clicks, which ui/attract.ts never mistakes for input).
// Harbour master view, so there is no guide to dismiss and the file and the keeper's log are open.
function demoLevel(id: string, alive: () => boolean, onWon: () => void): LevelView {
  const l = byId(id) as HostLevel;
  go('level', 'work');
  const v = new LevelView(l, {
    island: isl, root: ui, expert: true, final: false,
    exit: () => title(), openTerms: () => {},
    // No stars are saved (store.ts skips every write while a demo plays); the win card shows as usual.
    won: (stars, crit) => { if (!alive()) return; onWon(); winCard(l, stars, crit, false); },
  });
  view = v;
  return v;
}
const demoPress = (sel: string) => { ui.querySelector<HTMLElement>(sel)?.click(); };
async function demoScript(step: (ms: number) => Promise<void>, until: (ok: () => boolean, ms: number) => Promise<void>, alive: () => boolean) {
  let won = false;
  const win = () => { won = true; };
  // 1-2: write each host under its trade in the logbook, aim at the stalls, ping.
  const inv = byId('1-2') as InventoryLevel;
  demoLevel(inv.id, alive, win); await step(1600);
  for (const [host, groups] of Object.entries(inv.solution)) for (const g of groups) { demoPress(`[data-cell="${host}:${g}"]`); await step(750); }
  demoPress(`[data-aim="${inv.ping}"]`); await step(1200);
  demoPress('.play .one-button'); await until(() => won, 20000); await step(3200);
  // 2-1: aim the order at the stalls, turn on become, run: nginx installed, no failure.
  won = false;
  const adhoc = byId('2-1') as AdhocLevel;
  demoLevel(adhoc.id, alive, win); await step(1600);
  ui.querySelectorAll<HTMLElement>('[data-target="pattern"] .chip').forEach((c) => { if (c.textContent === adhoc.solution.pattern) c.click(); });
  await step(1100);
  demoPress('[data-toggle="become"] input'); await step(1100);
  demoPress('.play .one-button'); await until(() => won, 20000); await step(3200);
  // 3-1: a playbook from two cards (install nginx, then start it at boot), run.
  won = false;
  demoLevel('3-1', alive, win); await step(1600);
  demoPress('[data-card="tasks:0"]'); await step(1200);
  demoPress('[data-card="tasks:1"]'); await step(1500);
  demoPress('.play .one-button'); await until(() => won, 25000); await step(3800);
}

function modePick() {
  go('mode');
  isl.drift = true;
  const pick = (m: Mode) => { store.mode = m; sfx.place(); map(); };
  ui.append(h('div', { class: 'page center' }, h('div', { class: 'mode' },
    h('h2', {}, 'How well do you know Ansible?'),
    h('div', { class: 'mode-cards' },
      h('button', { class: 'mode-card rec', onclick: () => pick('new'), 'data-mode': 'new' },
        h('span', { class: 'tag' }, 'Recommended'), h('strong', {}, 'New keeper'), h('span', { class: 'dim small' }, 'I am new to Ansible'),
        h('span', {}, 'Beam, the lighthouse robot, shows you every idea before you need it. Short tours, a guide on the first request of each night, and a storm to weather before you move on.')),
      h('button', { class: 'mode-card', onclick: () => pick('expert'), 'data-mode': 'expert' },
        h('strong', {}, 'Harbour master'), h('span', { class: 'dim small' }, 'I know Ansible'),
        h('span', {}, EXPERT_INTRO))),
    h('p', { class: 'small dim' }, 'You can switch at any time in Settings.'))));
}

// ------------------------------------------------------------------ the map
function map(focusWorld?: number) {
  go('map');
  isl.setHosts(fleet(6), []); isl.drift = true;
  if (focusWorld !== undefined) openWorld = focusWorld;
  else { const next = WORLDS.find((w) => worldOpen(w.n) && !(worldDone(w.n) && checkpointDone(w.n))); openWorld = next?.n ?? LAST; }
  const reached = WORLDS.filter((w) => w.n > 0 && worldOpen(w.n)).length;
  isl.fest.setIsles(reached, WORLDS.filter((w) => w.n > 0).map((w) => w.name));
  isl.setView('map');
  const total = store.totalStars(), max = (LEVELS.length) * 3;
  const nights = nightsLeft();
  const head = h('header', { class: 'hud map-hud' },
    createLogo(store.theme === 'light' ? 'standard' : 'reverse'),
    h('div', { class: 'hud-title' }, h('strong', {}, 'One Button'), h('span', { class: 'tag' }, expert() ? 'Harbour master' : 'New keeper')),
    h('div', { class: 'spacer' }),
    h('span', { class: 'nights', 'aria-label': 'Nights until Festival Night' }, nights ? `☾ ${nights} night${nights > 1 ? 's' : ''} to Festival Night` : '✦ Festival Night'),
    h('span', { class: 'coins', title: 'Festival takings' }, `● ${store.coins}`),
    h('span', { class: 'stars small', 'aria-label': `${total} of ${max} stars` }, `★ ${total} / ${max}`),
    h('button', { class: 'btn ghost', onclick: () => terms() }, 'Terms'),
    h('button', { class: 'btn ghost', onclick: settings }, 'Settings'));
  const worlds = h('nav', { class: 'worlds', 'aria-label': 'Worlds' }, ...WORLDS.map((w) => {
    const open = worldOpen(w.n), done = worldDone(w.n) && checkpointDone(w.n);
    const stars = worldLevels(w.n).reduce((n, l) => n + store.stars(l.id), 0);
    return h('button', { class: `world${open ? '' : ' locked'}${done ? ' done' : ''}${w.n === openWorld ? ' on' : ''}`, 'data-world': String(w.n), 'aria-pressed': String(w.n === openWorld), onclick: () => { openWorld = w.n; sfx.tick(); map(w.n); } },
      h('span', { class: 'wn' }, open ? (w.n === 0 ? 'P' : String(w.n)) : '🔒'), h('span', { class: 'wname' }, w.name), h('span', { class: 'small dim' }, w.night),
      h('span', { class: 'small stars' }, done ? '✓ ' : '', `★ ${stars}/${worldLevels(w.n).length * 3}`));
  }));
  ui.append(h('div', { class: 'page map' }, head, worlds, worldPanel(openWorld)));
  ($(`.world[data-world="${openWorld}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
}

function worldPanel(n: number): HTMLElement {
  const w = worldOf(n);
  const open = worldOpen(n);
  const lesson = LESSONS.find((x) => x.world === n);
  const cp = checkpointOf(n);
  const ls = worldLevels(n);
  const panel = h('section', { class: 'world-panel', 'aria-label': `World ${n}: ${w.name}` },
    h('div', { class: 'wp-head' }, h('span', { class: 'kicker' }, `${w.night} · ${w.team}`), h('h2', {}, w.name), h('p', { class: 'dim' }, w.tagline)),
  );
  if (!open) { panel.append(h('p', {}, checkpointOf(n - 1) ? `Weather the storm at the end of ${worldOf(n - 1).name} to sail here.` : `Finish ${worldOf(n - 1).name} to sail here.`)); return panel; }
  panel.append(h('div', { class: 'learn' }, h('div', { class: 'kicker' }, n === 0 ? 'Tonight you will' : 'On this night you will'), h('ul', {}, ...w.learn.map((x) => h('li', {}, x)))));
  const steps = h('ol', { class: 'steps' });
  if (lesson) steps.append(h('li', {}, h('button', { class: `step lesson${store.toured(n) ? ' done' : ''}`, 'data-lesson': String(n), onclick: () => tour(lesson) }, h('span', { class: 'si' }, '📖'), h('span', {}, h('strong', {}, `Learn: ${lesson.title}`), h('br', {}), h('span', { class: 'small dim' }, `${lesson.steps.length} short cards. ${store.toured(n) ? 'Seen: open it again any time.' : 'Start here.'}`)))));
  for (const l of ls) {
    const ok = levelOpen(l), st = store.stars(l.id);
    steps.append(h('li', {}, h('button', { class: `step${st ? ' done' : ''}`, disabled: !ok, 'data-level': l.id, onclick: () => startLevel(l) },
      h('span', { class: 'si' }, l.id === 'F' ? '★' : l.id.split('-')[1]),
      h('span', {}, h('strong', {}, l.title), h('br', {}), h('span', { class: 'small dim' }, kindWord(l))),
      h('span', { class: 'spacer' }), h('span', { class: 'stars', 'aria-label': `${st} of 3 stars` }, '★'.repeat(st) + '☆'.repeat(3 - st)))));
  }
  if (cp) {
    const ready = expert() || worldDone(n);
    const passed = store.quizPassed(n), finalDone = store.solved(cp.final);
    steps.append(h('li', {}, h('button', { class: `step check${passed && finalDone ? ' done' : ''}`, disabled: !ready, 'data-checkpoint': String(n), onclick: () => quiz(n) },
      h('span', { class: 'si' }, '⛈'), h('span', {}, h('strong', {}, 'The storm'), h('br', {}), h('span', { class: 'small dim' }, ready ? '3 quick questions against the wind, then one request with no hints.' : 'Finish every request on this night first.')))));
  }
  panel.append(steps);
  if (expert() && n === LAST) panel.append(h('button', { class: 'btn primary', 'data-expert-exam': '1', onclick: expertExam }, `Take the Harbour master exam (${EXPERT.length} questions)${store.expertBest ? ` · best ${store.expertBest}/${EXPERT.length}` : ''}`));
  else if (expert()) panel.append(h('p', { class: 'small dim' }, `The Harbour master exam is on ${worldOf(LAST).name}.`));
  return panel;
}
const kindWord = (l: Level) => ({ inventory: 'Inventory', adhoc: 'Ad hoc command', playbook: 'Playbook', template: 'Job template', workflow: 'Workflow', manual: 'By hand', drill: 'Quick drill' })[l.kind];

function fleet(n: number): HostView[] { return Array.from({ length: n }, (_, i) => ({ name: i < n - 2 ? `web${i + 1}` : `db${i - n + 3}`, groups: [i < n - 2 ? 'webservers' : 'dbservers'] })); }

// ------------------------------------------------------------------ tickets
function startLevel(l: Level, final = false, actDone = false) {
  if (!expert() && !final && !store.toured(l.world) && worldLevels(l.world)[0] === l) { const ls = LESSONS.find((x) => x.world === l.world); if (ls) return tour(ls, l); }
  if (l.id === 'F' && !actDone) return finaleIntro(l);
  go('level', final ? 'storm' : l.id === 'F' ? 'festival' : l.kind === 'manual' || l.kind === 'drill' ? 'rush' : 'work');
  if (final) isl.setStorm(true);
  const env = {
    island: isl, root: ui, expert: expert(), final,
    exit: () => map(l.world),
    openTerms: (t?: string) => terms(t),
    won: (stars: number, crit: [string, boolean][]) => { store.setStars(l.id, stars); if (l.id === 'F') festivalNight(stars); else winCard(l, stars, crit, final); },
  };
  view = l.kind === 'manual' ? new ManualView(l, env) : l.kind === 'drill' ? new DrillView(l, env) : new LevelView(l as HostLevel, env);
}

/** The finale, act one: the story so far, and what Festival Night needs. */
function finaleIntro(l: Level) {
  go('lesson', 'festival');
  isl.setHosts(fleet(8), []); isl.drift = true;
  overlay(h('div', { class: 'finale' },
    h('div', { class: 'kicker' }, 'Festival Night · Act 1 of 3'),
    h('h2', {}, 'The last evening'),
    h('p', {}, 'The ferries are full and the lanterns are hung. Tonight one workflow runs the whole festival: it pulls the latest playbooks, sets up every stall, opens the gates, and lights the show.'),
    h('p', {}, 'Act 2: build the workflow, then watch it run through every way the night could go: a stall that fails, a gate that is not approved, a storm on the ferry line. Act 3: the light show. The better your workflow, the brighter it shines.'),
    h('div', { class: 'row end' }, h('button', { class: 'btn ghost', onclick: () => map(l.world) }, 'Not yet'), h('button', { class: 'btn primary', 'data-finale-start': '1', onclick: () => startLevel(l, false, true) }, 'Begin Act 2'))));
}

/** Act three: the light show, as grand as the stars earned across the game. */
function festivalNight(stars: number) {
  go('end', 'festival');
  isl.setHosts(fleet(8), []); isl.drift = true;
  const share = LEVELS.length ? store.totalStars() / (LEVELS.length * 3) : 1;
  isl.fest.lightShow(Math.max(0.35, Math.min(1, 0.3 + share * 0.5 + stars * 0.07)));
  sfx.win();
  ui.append(h('div', { class: 'page ending' }, h('div', { class: 'dialog end glass' },
    h('div', { class: 'kicker' }, 'Festival Night · Act 3 of 3'),
    h('h2', {}, 'The isles are lit'),
    h('p', {}, `Your workflow ran the whole night. ${stars === 3 ? 'Not one lantern flickered.' : 'A few things wobbled, but the festival never stopped.'} Coins taken over the festival: ${store.coins}.`),
    h('div', { class: 'row end' }, h('button', { class: 'btn primary', 'data-ending': '1', onclick: () => ending() }, 'Continue')))));
}

function nextAfter(l: Level): (() => void) | null {
  if (l.id === 'F') return null;
  const ls = worldLevels(l.world); const i = ls.indexOf(l);
  if (i >= 0 && i < ls.length - 1) return () => startLevel(ls[i + 1]);
  const cp = checkpointOf(l.world);
  if (i === ls.length - 1 && cp && !(store.quizPassed(l.world) && store.solved(cp.final))) return () => quiz(l.world);
  return () => map(l.world + (checkpointDone(l.world) ? 1 : 0));
}

function winCard(l: Level, stars: number, crit: [string, boolean][], final: boolean) {
  const w = worldOf(l.world);
  const cpWorld = final ? CHECKPOINTS.find((c) => c.final === l.id)?.world : undefined;
  const isEnd = l.id === 'F';
  const next = final ? () => { map(Math.min(LAST, (cpWorld ?? l.world) + 1)); } : isEnd ? () => ending() : nextAfter(l);
  const lastOfWorld = final || worldLevels(l.world).at(-1) === l;
  const box = h('div', { class: 'win' },
    h('div', { class: 'kicker' }, final ? `You weathered the storm over ${worldOf(cpWorld ?? l.world).name}` : 'Request done'),
    h('h2', {}, l.title),
    h('div', { class: 'bigstars', 'aria-label': `${stars} of 3 stars` }, ...[0, 1, 2].map((i) => h('span', { class: i < stars ? 'on' : '' }, '★'))),
    h('ul', { class: 'crit' }, ...crit.map(([t, ok]) => h('li', { class: ok ? 'ok' : '' }, ok ? '★ ' : '☆ ', t))),
    h('div', { class: 'aha' }, h('div', { class: 'kicker' }, 'What you learned'), h('p', {}, l.aha)),
    final && cpWorld !== undefined ? h('div', { class: 'cannow' }, ...worldOf(cpWorld).canNow.map((x) => h('p', {}, '✓ ', x))) : lastOfWorld && !final && checkpointOf(l.world) ? h('div', { class: 'cannow' }, h('p', { class: 'small dim' }, `Last request of ${w.name}. A storm is coming in.`)) : null,
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => startLevel(l, final) }, 'Play again'),
      h('button', { class: 'btn ghost', onclick: () => map(l.world) }, 'Map'),
      next ? h('button', { class: 'btn primary', 'data-next': '1', onclick: next }, isEnd ? 'Finish' : final ? 'Next world' : 'Next') : null));
  overlay(box);
}

function ending() {
  go('end', 'festival');
  isl.setHosts(fleet(8), []); isl.drift = true;
  isl.fest.lightShow(0.5);
  ui.append(h('div', { class: 'page ending' }, h('div', { class: 'dialog end glass' },
    h('div', { class: 'kicker' }, 'The Starlight Festival'),
    h('h2', {}, 'One button. Every isle.'),
    h('p', {}, 'Eight nights ago you lit stalls one at a time, by hand, and could not keep up. Now you can write an inventory, aim at exactly the hosts you mean, build playbooks that are safe to run twice, package them in roles, turn them into job templates anyone can launch, and chain them into a workflow that plans for every way the night can go wrong.'),
    h('p', { class: 'dim' }, 'Next, try it on real machines: Red Hat has free interactive labs for Ansible Automation Platform.'),
    h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => terms() }, 'Terms book'), h('button', { class: 'btn primary', onclick: () => map(LAST) }, 'Back to the map')))));
}

// ------------------------------------------------------------------ Learn tours
function tour(ls: Lesson, then?: Level) {
  go('lesson');
  isl.drift = false;
  let i = 0;
  const base: HostView[] = ls.hosts.map((x) => ({ name: x.name, groups: x.groups ?? [] }));
  isl.setHosts(base, []);
  const labels = h('div', { class: 'labels' });
  const card = h('div', { class: 'lesson-card', role: 'dialog', 'aria-label': `Learn: ${ls.title}` });
  ui.append(h('div', { class: 'page lesson' }, labels, h('header', { class: 'hud' }, h('button', { class: 'btn ghost', onclick: () => map(ls.world) }, '← Map'), h('div', { class: 'hud-title' }, h('span', { class: 'tag' }, worldOf(ls.world).name), h('strong', {}, `Learn: ${ls.title}`)), h('div', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: () => terms() }, 'Terms')), card));
  isl.setOverlay(labels);
  const finish = () => { store.markToured(ls.world); sfx.win(); if (then) startLevel(then); else { const first = worldLevels(ls.world)[0]; if (first && levelOpen(first) && !store.solved(first.id)) startLevel(first); else map(ls.world); } };
  const show = () => {
    const s = ls.steps[i];
    if (s.term) store.learn(s.term);
    clear(labels); clear(card);
    // What the island shows for this card.
    if (s.focus === 'pads') isl.setHosts(ls.hosts.map((x) => ({ name: x.name, groups: [x.role === 'database' ? 'dbservers' : 'webservers'] })), ['webservers', 'dbservers']);
    else isl.setHosts(base, []);
    for (const x of base) labels.append(h('div', { class: 'hlabel', 'data-anchor': `host:${x.name}` }, h('span', { class: 'hname static' }, x.name)));
    if (s.focus?.startsWith('host:')) labels.append(h('div', { class: 'focus-ring', 'data-anchor': `hosttop:${s.focus.slice(5)}`, 'data-align': 'above' }, '▼'));
    if (s.focus === 'lighthouse' || s.focus === 'beam') labels.append(h('div', { class: 'focus-ring', 'data-anchor': 'lighthouse', 'data-align': 'above' }, '▼'));
    if (s.focus === 'pads') for (const g of ['webservers', 'dbservers']) labels.append(h('div', { class: 'padlabel static', 'data-anchor': `pad:${g}` }, g));
    if (s.focus === 'beam') setTimeout(() => isl.send(base.map((x) => x.name), 900, (n) => isl.showStatus(n, 'ok')), 300);
    const termDef = s.term ? TERMS.find((t) => t[0] === s.term) : undefined;
    put(card,
      h('div', { class: 'lc-top' }, h('span', { class: 'kicker' }, `${i + 1} / ${ls.steps.length}`), s.term ? h('span', { class: 'termchip' }, s.term) : null),
      h('p', { class: 'lc-text' }, s.text),
      s.yaml ? h('pre', { class: 'yaml' }, s.yaml) : null,
      s.focus === 'button' ? h('div', { class: 'mini-button', 'aria-hidden': 'true' }, h('span', { class: 'one-button tiny' }, h('span', { class: 'ob-ring' }), h('span', { class: 'ob-label' }, 'Run'))) : null,
      termDef ? h('p', { class: 'small dim' }, 'Added to your Terms book.') : null,
      h('div', { class: 'dots', 'aria-hidden': 'true' }, ...ls.steps.map((_, j) => h('span', { class: j === i ? 'on' : j < i ? 'seen' : '' }))),
      h('div', { class: 'row end' },
        i > 0 ? h('button', { class: 'btn ghost', onclick: () => { i--; sfx.tick(); show(); } }, 'Back') : null,
        h('button', { class: 'btn primary', 'data-lesson-next': '1', onclick: () => { if (i < ls.steps.length - 1) { i++; sfx.tick(); show(); } else finish(); } }, i < ls.steps.length - 1 ? 'Next' : then ? 'Start the first request' : 'Done')));
    ($('[data-lesson-next]', card) as HTMLElement).focus();
  };
  lessonKey = (e) => {
    if (e.key === 'ArrowRight') { ($('[data-lesson-next]', card) as HTMLElement).click(); return true; }
    if (e.key === 'ArrowLeft' && i > 0) { i--; show(); return true; }
    return false;
  };
  show();
}

// ------------------------------------------------------------------ checkpoint and expert quizzes
function runQuiz(qs: Question[], titleText: string, pass: number, done: (score: number, passed: boolean) => void, back: () => void, seconds = 0) {
  let i = 0, score = 0, timer = 0;
  const wrap = h('div', { class: 'page center' });
  const card = h('div', { class: 'dialog quiz' });
  wrap.append(h('header', { class: 'hud' }, h('button', { class: 'btn ghost', onclick: back }, '← Map'), h('div', { class: 'hud-title' }, h('strong', {}, titleText))), card);
  ui.append(wrap);
  const show = () => {
    clear(card);
    const qn = qs[i];
    const fb = h('div', { class: 'feedback', 'aria-live': 'polite' });
    let answered = false;
    const clock = seconds ? h('div', { class: 'gust', role: 'timer' }, h('span', { class: 'gust-bar' })) : null;
    put(card, h('div', { class: 'kicker' }, `Question ${i + 1} of ${qs.length}`), clock, h('h3', {}, qn.q), qn.yaml ? h('pre', { class: 'yaml' }, qn.yaml) : null,
      h('div', { class: 'choices' }, ...qn.choices.map((c, j) => h('button', { class: 'btn choice', 'data-choice': String(j), onclick: (e: Event) => {
        if (answered) return; answered = true; clearInterval(timer);
        const right = j === qn.answer; if (right) score++;
        (right ? sfx.right : sfx.wrong)();
        for (const b of card.querySelectorAll<HTMLButtonElement>('.choice')) { b.disabled = true; if (+b.dataset.choice! === qn.answer) b.classList.add('right'); }
        if (!right) (e.target as HTMLElement).classList.add('wrong');
        put(fb, h('p', {}, h('strong', {}, right ? 'Right. ' : 'Not quite. '), qn.why),
          qn.term ? h('button', { class: 'btn tiny ghost', onclick: () => terms(qn.term) }, `Look up ${qn.term}`) : null,
          h('div', { class: 'row end' }, h('button', { class: 'btn primary', 'data-quiz-next': '1', onclick: () => { i++; if (i < qs.length) show(); else end(); } }, i < qs.length - 1 ? 'Next question' : 'See my score')));
        ($('[data-quiz-next]', card) as HTMLElement).focus();
      } }, c))), fb);
    ($('.choice', card) as HTMLElement).focus();
    // In a storm the wind gives each question a time limit; when it runs out the answer is shown.
    if (seconds && clock) {
      let left = seconds * 10;
      const bar = clock.firstChild as HTMLElement;
      clearInterval(timer);
      timer = window.setInterval(() => {
        if (!card.isConnected) { clearInterval(timer); return; }
        left--; bar.style.width = `${Math.max(0, left / (seconds * 10)) * 100}%`;
        if (left <= 0) { clearInterval(timer); const wrong = [...card.querySelectorAll<HTMLButtonElement>('.choice')].find((b) => +b.dataset.choice! !== qn.answer); if (wrong) { answered = false; wrong.click(); } }
      }, 100);
    }
  };
  const end = () => {
    clear(card);
    const passed = score >= pass;
    (passed ? sfx.win : sfx.wrong)();
    card.append(h('div', { class: 'kicker' }, titleText), h('h2', {}, `${score} / ${qs.length}`), h('p', {}, passed ? 'Passed.' : `You need ${pass} to pass. Read the answers again, then have another go: the questions come in a new order.`),
      h('div', { class: 'row end' }, h('button', { class: 'btn ghost', onclick: back }, 'Map'), h('button', { class: `btn${passed ? '' : ' primary'}`, onclick: () => { i = 0; score = 0; qs = shuffle(qs); show(); } }, 'Try again'), passed ? h('button', { class: 'btn primary', 'data-quiz-done': '1', onclick: () => done(score, passed) }, 'Continue') : null));
    if (!passed) done(score, false);
  };
  show();
}

function quiz(world: number) {
  const cp = checkpointOf(world)!;
  go('quiz', 'storm');
  isl.drift = true;
  isl.setStorm(true);
  if (store.quizPassed(world)) return checkpointTicket(world);
  const qs = shuffle(cp.questions).slice(0, 3);
  runQuiz(qs, `Storm over ${worldOf(world).name}`, Math.min(cp.pass, qs.length), (_s, passed) => { if (passed) { store.markQuiz(world); checkpointTicket(world); } }, () => map(world), 30);
}

function checkpointTicket(world: number) {
  const cp = checkpointOf(world)!;
  const l = byId(cp.final);
  overlay(h('div', {},
    h('div', { class: 'kicker' }, `Storm over ${worldOf(world).name}`),
    h('h2', {}, 'One last request, in the rain'),
    h('p', {}, 'No Beam and no hints this time: use what you learned. You can still open the Terms book.'),
    h('div', { class: 'row end' }, h('button', { class: 'btn ghost', onclick: () => map(world) }, 'Later'), h('button', { class: 'btn primary', 'data-start-final': '1', onclick: () => startLevel(l, true) }, 'Start'))));
}

function expertExam() {
  go('expert', 'work');
  isl.drift = true;
  runQuiz(shuffle(EXPERT), 'Harbour master exam', Math.ceil(EXPERT.length * 0.75), (score) => { store.expertBest = score; map(LAST); }, () => map(LAST));
}

// ------------------------------------------------------------------ Terms book and settings
function terms(focus?: string) {
  const learned = new Set(store.learned());
  const search = h('input', { type: 'search', placeholder: 'Find a term', 'aria-label': 'Find a term' }) as HTMLInputElement;
  const list = h('div', { class: 'termlist' });
  const fill = () => {
    clear(list);
    const q = search.value.trim().toLowerCase();
    for (const w of WORLDS) {
      const items = TERMS.filter((t) => t[2] === w.n && (!q || t[0].toLowerCase().includes(q) || t[1].toLowerCase().includes(q)));
      if (!items.length) continue;
      list.append(h('h3', {}, w.name), h('dl', {}, ...items.flatMap(([t, d]) => [h('dt', { class: `${t === focus ? 'hl' : ''}${learned.has(t) ? ' learned' : ''}`, id: `term-${t.replace(/\W+/g, '-')}` }, t), h('dd', { class: t === focus ? 'hl' : '' }, d)])));
    }
    if (!list.firstChild) list.append(h('p', { class: 'dim' }, 'No term matches.'));
  };
  search.addEventListener('input', fill);
  fill();
  overlay(h('div', { class: 'terms' }, h('div', { class: 'row' }, h('h2', {}, 'Terms book'), h('span', { class: 'spacer' }), search), h('p', { class: 'small dim' }, 'Every word the game uses, in plain English.'), list), 'Close');
  if (focus) $(`#term-${focus.replace(/\W+/g, '-')}`)?.scrollIntoView({ block: 'center' });
  else search.focus();
}

function settings() {
  const row = (label: string, el: HTMLElement) => h('label', { class: 'setting' }, h('span', {}, label), el);
  const sel = (cur: string, opts: [string, string][], set: (v: string) => void) => h('select', { onchange: (e: Event) => { set((e.target as HTMLSelectElement).value); applySettings(); } }, ...opts.map(([v, t]) => h('option', { value: v, selected: v === cur }, t)));
  overlay(h('div', { class: 'settings' }, h('h2', {}, 'Settings'),
    row('Mode', sel(store.mode ?? 'new', [['new', 'New keeper (new to Ansible)'], ['expert', 'Harbour master (I know Ansible)']], (v) => { store.mode = v as Mode; if (screen === 'map') map(openWorld); })),
    row('Theme', sel(store.theme, [['dark', 'Evening'], ['light', 'Daytime']], (v) => { store.theme = v as 'dark' | 'light'; })),
    row('Motion', sel(store.motion ? 'on' : 'off', [['on', 'On'], ['off', 'Reduced: results appear at once']], (v) => { store.motion = v === 'on'; })),
    row('Sound', sel(store.sound ? 'on' : 'off', [['on', 'On'], ['off', 'Off (music too)']], (v) => { store.sound = v === 'on'; music.wake(); })),
    row('Music', sel(store.music, [['on', 'On'], ['quiet', 'Quiet'], ['off', 'Off']], (v) => { store.music = v as 'on' | 'quiet' | 'off'; music.wake(); })),
    row('Graphics', sel(store.quality, [['high', 'Best (glow and shadows)'], ['low', 'Faster']], (v) => { store.quality = v as 'high' | 'low'; })),
    h('div', { class: 'keys' }, h('h3', {}, 'Keys'), h('dl', {},
      ...[['Space or R', 'Press the One Button'], ['Esc', 'Skip a run, close, or back to the map'], ['H', 'Hint'], ['T', 'Terms book'], ['F', 'Turn the card over: show the file'], ['Z', 'Undo (playbooks)'], ['Alt + ↑ / ↓', 'Move a task'], ['Delete', 'Remove a focused task'], ['↑ / ↓', 'Pick a host in the logbook'], ['1–9', 'Tick a group, log in to a host, or pick an answer'], ['← / →', 'Learn tour cards'], ['Tab, Enter', 'Move around and press anything']].flatMap(([k, d]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, d)]))),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost danger', onclick: () => { if (confirm('Forget all progress and settings on this computer?')) { store.reset(); applySettings(); title(); $('.veil')?.remove(); } } }, 'Reset progress'))), 'Close');
}

// ------------------------------------------------------------------ dialogs and keys
function overlay(content: HTMLElement, closeLabel?: string) {
  $('.veil.app')?.remove();
  const prev = document.activeElement as HTMLElement | null;
  const veil = h('div', { class: 'veil app' }, h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' }, content, closeLabel ? h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => close() }, closeLabel)) : null));
  const close = () => { veil.remove(); prev?.focus?.(); };
  veil.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeLabel) { e.stopPropagation(); close(); } });
  document.body.append(veil);
  (veil.querySelector('.btn.primary, input, button') as HTMLElement | null)?.focus();
}

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey) return;
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
  if ($('.veil.app')) { if (e.key === 'Enter' && !typing && !(e.target instanceof HTMLButtonElement)) ($('.veil.app .btn.primary') as HTMLElement | null)?.click(); return; }
  if (view && view.key(e)) return;
  if (lessonKey && lessonKey(e)) return;
  if (typing) return;
  if ((e.key === 't' || e.key === 'T') && screen !== 'title') { terms(); return; }
  if (e.key === 'Escape' && (screen === 'level' || screen === 'lesson' || screen === 'quiz' || screen === 'expert' || screen === 'end')) { const w = view?.l.world ?? openWorld; map(w); return; }
  if (e.key === 'Enter' && screen === 'title' && !(e.target instanceof HTMLButtonElement)) { ($('.one-button.hero') as HTMLElement).click(); }
});
addEventListener('resize', () => view?.insets());
// Browsers only allow sound after the player clicks, taps or presses a key.
for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => music.wake(), { capture: true });

attract.init({
  onTitle: () => screen === 'title' && !document.querySelector('.veil'),
  motion: () => store.motion,
  title: () => title(),
  sound: () => music.wake(),
  script: demoScript,
});

// A stand-in when WebGL is missing, so every screen still works.
function stubIsland(): Island {
  const noop = () => {};
  const loose = <T extends object>(base: T): T => new Proxy(base, { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : noop) });
  const fest = loose({ islePositions: () => [], islanderPress: (d: () => void) => d() });
  return loose({ frames: 0, motion: true, drift: false, dragHosts: false, onPick: null, onDrop: null, fest, anchor: () => null, send: (n: string[], _ms: number, d: (x: string) => void) => n.forEach(d) }) as unknown as Island;
}

// For tests: read and drive the game without the mouse.
declare global { interface Window { __onebutton: unknown } }
window.__onebutton = {
  get screen() { return screen; },
  frames: () => isl.frames,
  webgl: !!island,
  level: () => view?.state() ?? null,
  solve: () => view?.applySolution(),
  run: () => view?.go(),
  open: (id: string, final = false) => startLevel(byId(id), final),
  map: (w?: number) => map(w),
  setMode: (m: Mode) => { store.mode = m; },
  levels: () => LEVELS.map((l) => l.id),
  answer: (id: string) => byId(id).after?.answer,
  music: () => music.state(),
  demo: () => attract.state(),
};

title();
