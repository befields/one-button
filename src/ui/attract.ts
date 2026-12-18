// Attract mode: left alone on the title screen for 20 seconds, the game plays itself for about forty
// seconds (a scripted keeper in main.ts drives the real screens), then goes back to the title.
// Any key, click, tap or gamepad button stops it at once and returns to the title; that input is
// swallowed, so it never also presses Start or a menu button.
//
// URL options, for the arcade site that records and embeds the game:
//   ?demo=1     start the demo right away and loop it (two seconds of title between runs), muted.
//               After the first real input the page behaves like the normal game.
//   ?label=0    hide the "DEMO · press any key" label (with ?demo=1, for recordings).
//   ?idle=N     test only: the idle wait in seconds instead of 20.
// With reduced motion (the system setting or the game's own Motion setting) the demo never starts
// by itself; ?demo=1 still plays it. While it plays nothing is saved (demoState, store.ts).
import { demoState } from '../demo-state.ts';
import { h } from './dom.ts';

export interface AttractHooks {
  /** The title screen is showing and nothing is open over it. */
  onTitle(): boolean;
  /** Motion is on (not reduced). */
  motion(): boolean;
  /** Back to the title screen. */
  title(): void;
  /** Sound and music should follow demoState.muted again. */
  sound(): void;
  /** The scripted player. `step` waits and throws once the demo is stopped; `until` waits for a condition. */
  script(step: (ms: number) => Promise<void>, until: (ok: () => boolean, ms: number) => Promise<void>, alive: () => boolean): Promise<void>;
}

const params = new URLSearchParams(location.search);
const URL_DEMO = params.get('demo') === '1';
const LABEL = params.get('label') !== '0';
const IDLE_MS = (() => { const n = Number(params.get('idle')); return Number.isFinite(n) && n >= 1 && n <= 600 ? n * 1000 : 20000; })();
const LOOP_GAP_MS = 2000;

class Stopped extends Error {}

let hooks: AttractHooks | null = null;
let active = false;
let looping = URL_DEMO;
let interacted = false;
let token = 0;
let timer = 0;
let runs = 0;
let firstStart = 0;
let firstTitle = 0;
let label: HTMLElement | null = null;
// Input that ended a demo: its matching keyup, and the rest of its click or tap, are swallowed too.
const heldKeys = new Set<string>();
let swallowPointerUntil = 0;

function arm() {
  clearTimeout(timer); timer = 0;
  if (active || !hooks || !hooks.onTitle()) return;
  if (looping) timer = window.setTimeout(start, LOOP_GAP_MS);
  else if (hooks.motion()) timer = window.setTimeout(start, IDLE_MS);
}

async function start() {
  timer = 0;
  if (active || !hooks) return;
  if (!hooks.onTitle() || (!looping && !hooks.motion())) { arm(); return; }
  active = true; runs++;
  firstStart ||= performance.now();
  const mine = ++token;
  demoState.active = true;
  demoState.muted = looping || !interacted;
  hooks.sound();
  if (LABEL) { label = h('div', { class: 'attract-label', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'attract-dot', 'aria-hidden': 'true' }), 'Demo · press any key'); document.body.append(label); }
  const alive = () => token === mine;
  const step = (ms: number) => new Promise<void>((ok, no) => setTimeout(() => (alive() ? ok() : no(new Stopped())), ms));
  const until = async (cond: () => boolean, ms: number) => { const end = performance.now() + ms; while (!cond() && performance.now() < end) await step(100); await step(0); };
  try { await hooks.script(step, until, alive); } catch (e) { if (!(e instanceof Stopped)) console.error(e); }
  if (alive()) stop();
}

/** Ends the demo and shows the title. */
function stop() {
  if (!active) return;
  token++;
  active = false;
  label?.remove(); label = null;
  demoState.active = false;
  demoState.muted = looping || !interacted;
  hooks?.title(); // title() calls attract.onTitle(), which arms the next run
  hooks?.sound();
}

function swallow(e: Event) { e.preventDefault(); e.stopImmediatePropagation(); }

const ENDERS = new Set(['keydown', 'pointerdown', 'mousedown', 'touchstart']);
const POINTER_TAIL = new Set(['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click', 'dblclick', 'contextmenu', 'auxclick']);
function onInput(e: Event) {
  if (!e.isTrusted) return; // the scripted player clicks with synthetic events; only a person ends the demo
  const key = e instanceof KeyboardEvent ? e.code || e.key : '';
  if (active && ENDERS.has(e.type)) {
    swallow(e);
    if (key) heldKeys.add(key); else swallowPointerUntil = performance.now() + 1200;
    interacted = true; looping = false;
    stop();
    return;
  }
  // The rest of the input that ended a demo (keyup, auto-repeat, the click after the press).
  if (key && heldKeys.has(key)) { swallow(e); if (e.type === 'keyup') heldKeys.delete(key); return; }
  if (POINTER_TAIL.has(e.type) && performance.now() < swallowPointerUntil) { swallow(e); if (e.type === 'click') swallowPointerUntil = 0; return; }
  if (active) return;
  if (e.type !== 'pointermove' && e.type !== 'wheel') { interacted = true; looping = false; }
  arm(); // any input on the title restarts the idle wait
}
// Registered when this module loads, before main.ts adds its own listeners, so the capture phase sees input first.
for (const t of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend', 'pointermove', 'wheel']) {
  addEventListener(t, onInput, { capture: true, passive: false });
}

// Gamepads have no events for buttons: poll while one is connected.
let padTimer = 0, padWas = false;
function pollPads() {
  const pads = navigator.getGamepads?.() ?? [];
  if (!pads.some(Boolean)) { clearInterval(padTimer); padTimer = 0; return; }
  const down = pads.some((p) => !!p && (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.5)));
  if (down && !padWas) { interacted = true; looping = false; if (active) stop(); else arm(); }
  padWas = down;
}
addEventListener('gamepadconnected', () => { if (!padTimer) padTimer = window.setInterval(pollPads, 100); });

export const attract = {
  /** Called once by main.ts with what the demo needs from the game. */
  init(x: AttractHooks) { hooks = x; demoState.muted = looping; },
  /** Called whenever the title screen is shown. */
  onTitle() { firstTitle ||= performance.now(); arm(); },
  /** For tests. */
  state() { return { active, looping, runs, firstStart: Math.round(firstStart), titleToStart: firstStart ? Math.round(firstStart - firstTitle) : null, label: !!label, idleMs: IDLE_MS, urlDemo: URL_DEMO }; },
};
