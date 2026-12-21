// The two ticket kinds that are not built with Ansible: the prologue, where the keeper fixes every
// host by hand against the clock (and learns why that does not scale), and drills, quick rounds of
// "which one?" with the ferry clock running.
import type { DrillLevel, ManualLevel, Question } from '../content/types.ts';
import type { HostState } from '../engine/model.ts';
import { resolvePattern } from '../engine/inventory.ts';
import { checkGoals, allMet } from '../engine/goals.ts';
import { startHosts } from '../engine/solve.ts';
import { sfx } from '../audio/sfx.ts';
import { store } from '../store.ts';
import { $, clear, h, put, shuffle } from './dom.ts';
import type { LevelEnv } from './level.ts';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** What the shell (main.ts) needs from any ticket view. */
export interface GameView {
  readonly l: { id: string; world: number; kind: string };
  key(e: KeyboardEvent): boolean;
  state(): unknown;
  applySolution(): void;
  go(): Promise<void> | void;
  insets(): void;
  hint(): void;
  destroy(): void;
}

abstract class SideView<L extends ManualLevel | DrillLevel> implements GameView {
  readonly l: L;
  protected env: LevelEnv;
  protected el: HTMLElement;
  protected hosts: HostState[];
  protected labels!: HTMLElement;
  protected logEl!: HTMLElement;
  protected hintsUsed = 0;
  protected hintAt = 0;
  protected mistakes = 0;
  protected done = false;
  protected left = 0;
  protected timerEl: HTMLElement | null = null;
  protected coachAt = 0;
  private tickH = 0;

  constructor(l: L, env: LevelEnv) {
    this.l = l; this.env = env;
    this.hosts = startHosts(l);
    this.el = h('div', { class: `play kind-${l.kind}` });
    env.root.append(this.el);
    const isl = env.island;
    isl.dragHosts = false; isl.onDrop = null; isl.drift = false; isl.setView('island');
    isl.setHosts(this.hosts.map((x) => ({ name: x.name, groups: [...x.groups], down: x.down })), []);
    isl.onPick = (p) => { if (p.kind === 'host') this.pickHost(p.name); };
    const f = isl.fest;
    f.clearVisitors(); f.setPedestal(false);
    f.serves = (n) => this.serving(n);
    f.onCoin = (_n, ok) => { if (ok) { store.addCoins(1); this.paintCoins(); } };
    f.crowd = 0.9;
    this.left = (l.seconds ?? 0) * 10;
  }

  protected abstract serving(name: string): boolean;
  protected abstract pickHost(name: string): void;
  protected abstract body(): HTMLElement;
  protected abstract timeUp(): void;
  protected abstract solvedAll(): boolean;
  abstract go(): Promise<void> | void;
  abstract applySolution(): void;
  abstract hint(): void;
  abstract state(): unknown;

  protected render() {
    const l = this.l, env = this.env;
    clear(this.el);
    const coach = env.expert || env.final ? [] : (l.coach ?? []);
    const step = coach[this.coachAt];
    put(this.el,
      this.labels = h('div', { class: 'labels', 'aria-label': 'Hosts' }),
      h('header', { class: 'hud' },
        h('button', { class: 'btn ghost', onclick: () => env.exit(), title: 'Back to the map (Esc)' }, '← Map'),
        h('div', { class: 'hud-title' }, h('span', { class: 'tag' }, l.world === 0 ? `Prologue ${l.id.split('-')[1] ?? ''}` : `${l.world}-${l.id.split('-')[1] ?? ''}`), h('strong', {}, l.title), h('span', { class: 'dim small' }, ` · from ${l.team}`)),
        h('div', { class: 'spacer' }),
        this.timerEl = l.seconds ? h('span', { class: 'timer', role: 'timer', 'aria-label': 'Time until the ferry docks' }, this.clock()) : null,
        h('span', { class: 'coins', title: 'Festival takings' }, `● ${store.coins}`),
        env.final ? null : h('button', { class: 'btn ghost', onclick: () => this.hint(), title: 'Hint (H)' }, 'Hint'),
        h('button', { class: 'btn ghost', onclick: () => env.openTerms(), title: 'Terms book (T)' }, 'Terms')),
      h('aside', { class: 'panel left' },
        h('section', { class: 'ticket' }, h('div', { class: 'ticket-head' }, h('span', { class: 'kicker' }, `Request from ${l.team}`)), h('p', { class: 'ticket-text' }, l.ticket), h('div', { class: 'hintbox', 'aria-live': 'polite' })),
        h('section', { class: 'console-wrap' }, h('div', { class: 'console-head' }, h('span', { class: 'kicker' }, 'Report')), this.logEl = h('pre', { class: 'console', 'aria-live': 'polite', tabindex: '0' }))),
      this.body(),
      step ? h('div', { class: 'coach beam-bubble', role: 'status' },
        h('div', { class: 'coach-step' }, h('span', { class: 'beam-face', 'aria-hidden': 'true' }, '◉'), h('strong', {}, 'Beam'), h('span', { class: 'dim small' }, ` · ${this.coachAt + 1} of ${coach.length}`)),
        h('p', {}, step.text),
        step.expect === 'next' || !step.expect ? h('button', { class: 'btn primary', onclick: () => { this.coachAt++; sfx.tick(); this.render(); } }, 'Next') : null) : null,
    );
    if (step?.target) (this.el.querySelector(`[data-target="${step.target}"]`) ?? this.el.querySelector(`[data-anchor="${step.target}"]`))?.classList.add('pulse');
    this.renderLabels();
    env.island.setOverlay(this.labels, true);
    // measure the new panels now (layout is ready: the view is in the page), so the labels show on the next frame
    // in the right place; measure again after the browser has painted, in case fonts or images moved them
    if (this.el.isConnected) this.insets();
    requestAnimationFrame(() => this.insets());
  }
  protected coachEvent(kind: string) {
    const coach = this.env.expert || this.env.final ? [] : (this.l.coach ?? []);
    if (coach[this.coachAt]?.expect === kind) { this.coachAt++; this.render(); }
  }

  protected abstract renderLabels(): void;
  protected clock() { const s = Math.max(0, Math.ceil(this.left / 10)); return `⛴ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  protected paintCoins() { const c = $('.coins', this.el); if (c) c.textContent = `● ${store.coins}`; }

  /** The ferry clock: ten ticks a second. It waits while Beam is talking. */
  protected startClock() {
    if (!this.l.seconds) return;
    clearInterval(this.tickH);
    this.tickH = window.setInterval(() => {
      if (this.done || !this.el.isConnected) { clearInterval(this.tickH); return; }
      if ($('.veil', this.el) || $('.coach .btn.primary', this.el)) return;
      this.left--;
      if (this.timerEl) { this.timerEl.textContent = this.clock(); this.timerEl.classList.toggle('low', this.left < 100); }
      this.onTick();
      if (this.left <= 0) { clearInterval(this.tickH); this.timeUp(); }
    }, 100);
  }
  protected onTick() { /* per tick extras */ }
  protected stopClock() { clearInterval(this.tickH); }

  protected log(text: string, cls = '') { this.logEl.append(h('span', { class: `cl ${cls}` }, text), '\n'); this.logEl.scrollTop = this.logEl.scrollHeight; }
  protected say(text: string) { const b = $('.hintbox', this.el); if (b) { clear(b); b.append(h('p', {}, text)); } }

  insets() {
    const r = (sel: string) => $(sel, this.el)?.getBoundingClientRect();
    const narrow = innerWidth < 900;
    this.env.island.setInsets(r('.hud')?.bottom ?? 56, narrow ? 0 : innerWidth - (r('.panel.right')?.left ?? innerWidth), narrow ? innerHeight * 0.55 : 0, narrow ? 0 : r('.panel.left')?.right ?? 0);
  }

  protected modal(content: HTMLElement, closeLabel: string | null, onClose?: () => void): () => void {
    const prev = document.activeElement as HTMLElement | null;
    const veil = h('div', { class: 'veil' }, h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' }, content, closeLabel ? h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { close(); onClose?.(); } }, closeLabel)) : null));
    const close = () => { veil.remove(); prev?.focus?.(); };
    veil.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeLabel) { e.stopPropagation(); close(); onClose?.(); } });
    this.el.append(veil);
    (veil.querySelector('button') as HTMLElement | null)?.focus();
    return close;
  }

  protected askAfter(qn: Question): Promise<void> {
    return new Promise((res) => {
      const fb = h('p', { class: 'feedback', 'aria-live': 'polite' });
      const box = h('div', { class: 'quiz one' }, h('div', { class: 'kicker' }, 'One question before you close the request'), h('h3', {}, qn.q),
        h('div', { class: 'choices' }, ...qn.choices.map((c, i) => h('button', { class: 'btn choice', 'data-choice': String(i), onclick: (e: Event) => {
          const b = e.target as HTMLButtonElement;
          if (i === qn.answer) { sfx.right(); b.classList.add('right'); fb.textContent = `Right. ${qn.why}`; setTimeout(() => { close(); res(); }, store.motion ? 1400 : 300); }
          else { sfx.wrong(); b.classList.add('wrong'); b.disabled = true; fb.textContent = 'Not quite. Think about what you just saw, then try another answer.'; }
        } }, c))), fb);
      const close = this.modal(box, null);
    });
  }

  protected async win(crit: [string, boolean][]) {
    if (this.done) return;
    this.done = true;
    this.stopClock();
    if (this.l.after) await this.askAfter(this.l.after);
    sfx.win();
    this.env.won(crit.filter((c) => c[1]).length, crit);
  }

  protected lose(text: string) {
    this.stopClock();
    sfx.failed();
    this.modal(h('div', {}, h('h3', {}, 'The ferry docked'), h('p', {}, text)), 'Try again', () => this.restart());
  }
  protected abstract restart(): void;

  key(e: KeyboardEvent): boolean {
    if ($('.veil', this.el)) return false;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return false;
    if (e.key === 'h' || e.key === 'H') { this.hint(); return true; }
    return false;
  }

  destroy() {
    this.stopClock();
    this.el.remove();
    const isl = this.env.island;
    isl.onPick = null; isl.setOverlay(null);
    const f = isl.fest; f.crowd = 0; f.serves = null; f.onCoin = null; f.clearVisitors();
  }
}

// ---------------------------------------------------------------------- the prologue
export class ManualView extends SideView<ManualLevel> {
  private working: string | null = null;
  private breakIn = 40;

  constructor(l: ManualLevel, env: LevelEnv) {
    super(l, env);
    this.render();
    this.log(l.overwhelm ? 'Every stall needs its lantern lit, and more keep arriving. Click a host to log in to it.' : 'Click a host to log in to it, then pick what to do.', 'dim');
    this.startClock();
  }

  protected serving(n: string) { const x = this.hosts.find((y) => y.name === n); return !!x?.services.get(this.l.fix.svc)?.running; }
  private broken() { return this.hosts.filter((x) => !this.serving(x.name)); }
  protected solvedAll() { return allMet(checkGoals(this.l.goals, this.hosts)); }

  protected body(): HTMLElement {
    const fixed = this.hosts.length - this.broken().length;
    return h('aside', { class: 'panel right manual' },
      h('div', { class: 'kicker' }, 'By hand'),
      h('p', {}, 'No automation yet. You log in to one host at a time and do the fix yourself.'),
      h('div', { class: 'bigcount', 'aria-live': 'polite' }, h('strong', {}, `${fixed} / ${this.hosts.length}`), h('span', { class: 'dim' }, ' lanterns lit')),
      h('div', { class: 'hostlist', 'data-target': 'hosts' }, ...this.hosts.map((x) => h('button', { class: `btn hostbtn${this.serving(x.name) ? ' ok' : ''}`, 'data-host': x.name, disabled: !!this.working, onclick: () => this.pickHost(x.name) }, this.serving(x.name) ? '✓ ' : '○ ', x.name))),
    );
  }

  protected renderLabels() {
    clear(this.labels);
    // A big crowd of hosts is listed in the panel instead; labels would cover each other.
    if (this.hosts.length > 8) return;
    for (const x of this.hosts) {
      const ok = this.serving(x.name);
      this.labels.append(h('div', { class: `hlabel${ok ? ' lit' : ''}`, 'data-anchor': `host:${x.name}`, 'data-target': `host:${x.name}` },
        h('button', { class: 'hname', 'data-host': x.name, onclick: () => this.pickHost(x.name), title: 'Log in to this host' }, x.name),
        h('span', { class: `gchip plain` }, ok ? 'lit' : 'dark')));
    }
  }

  protected pickHost(name: string) {
    if (this.done || this.working) return;
    const l = this.l;
    const options = shuffle([l.fix.label, ...l.decoys]);
    sfx.tick();
    this.env.island.aimBeam(name, 1200);
    const close = this.modal(h('div', { class: 'shell' },
      h('div', { class: 'kicker' }, `Logged in to ${name}`),
      h('pre', { class: 'console small' }, `keeper@${name}:~$ _`),
      h('p', {}, 'What do you do?'),
      h('div', { class: 'choices' }, ...options.map((o, i) => h('button', { class: 'btn choice', 'data-fix': o === l.fix.label ? 'right' : 'wrong', onclick: () => { close(); void this.doFix(name, o); } }, h('span', { class: 'kbd' }, String(i + 1)), ' ', o)))), 'Log out');
    const dlg = $('.veil', this.el);
    dlg?.addEventListener('keydown', (e) => { const n = Number(e.key); if (n >= 1 && n <= options.length) { e.preventDefault(); (dlg.querySelectorAll('[data-fix]')[n - 1] as HTMLElement).click(); } });
  }

  private async doFix(name: string, choice: string) {
    const l = this.l;
    const x = this.hosts.find((y) => y.name === name)!;
    this.working = name;
    this.render();
    this.env.island.setFace(name, 'busy');
    this.log(`${name}: logging in…`, 'dim');
    // Doing it by hand takes time; that is the point.
    await wait(store.motion ? 900 : 150);
    if (this.done) return;
    if (choice === l.fix.label) {
      x.services.set(l.fix.svc, { running: true, enabled: true });
      if (!x.packages.has(l.fix.svc)) x.packages.add(l.fix.svc);
      this.env.island.showStatus(name, 'changed');
      this.env.island.setFace(name, 'happy');
      sfx.ok();
      this.log(`${name}: ${choice}. Lantern lit.`, 'st-changed');
      this.coachEvent('fix');
    } else {
      this.mistakes++;
      this.left -= 30;
      this.env.island.showStatus(name, 'failed');
      this.env.island.setFace(name, 'sad');
      sfx.wrong();
      this.log(`${name}: ${choice}. That did not light it (−3 s).`, 'st-failed');
    }
    this.working = null;
    this.render();
    if (!l.overwhelm && this.solvedAll()) void this.win(this.crit());
  }

  private crit(): [string, boolean][] { return [['Every lantern lit', true], ['No wrong fixes', this.mistakes === 0], ['No hints', this.hintsUsed === 0]]; }

  /** Overwhelm: stalls that were fixed go dark again as more visitors arrive. */
  protected onTick() {
    if (!this.l.overwhelm) return;
    if (--this.breakIn > 0) return;
    this.breakIn = 25 + Math.floor(Math.random() * 15);
    const lit = this.hosts.filter((x) => this.serving(x.name) && x.name !== this.working);
    const x = lit[Math.floor(Math.random() * lit.length)];
    if (!x) return;
    x.services.set(this.l.fix.svc, { running: false, enabled: false });
    this.env.island.showStatus(x.name, 'failed');
    this.env.island.setFace(x.name, 'sad');
    this.log(`${x.name}: a new rush of visitors and the lantern went dark again.`, 'st-failed');
    this.render();
  }

  protected timeUp() {
    if (this.l.overwhelm) {
      this.say('Nobody can keep up by hand. Every stall needs the same fix, again and again. There is a better way: tell every host at once.');
      void this.win([['Survived the rush', true], ['Saw why automation matters', true], ['No hints', this.hintsUsed === 0]]);
    } else if (this.solvedAll()) void this.win(this.crit());
    else this.lose(`${this.broken().length} stall${this.broken().length > 1 ? 's were' : ' was'} still dark when the ferry arrived. Try again, a little faster.`);
  }

  protected restart() {
    this.hosts = startHosts(this.l); this.mistakes = 0; this.left = (this.l.seconds ?? 0) * 10; this.done = false;
    this.env.island.resetStatus(this.hosts.map((x) => ({ name: x.name, groups: [...x.groups], down: x.down })));
    clear(this.logEl); this.render(); this.startClock();
  }

  hint() {
    if (this.env.final) return;
    this.hintsUsed++;
    const own = this.l.hints ?? [];
    this.say(own[this.hintAt++] ?? `On each dark host, pick "${this.l.fix.label}".`);
  }

  async go() {
    if (this.done) return;
    if (this.l.overwhelm) { this.left = 1; return; }
    if (this.solvedAll()) await this.win(this.crit());
    else { sfx.wrong(); this.say('There is no button yet. Click each dark host and fix it by hand.'); }
  }

  applySolution() {
    this.coachAt = (this.l.coach ?? []).length;
    for (const x of this.hosts) { x.services.set(this.l.fix.svc, { running: true, enabled: true }); x.packages.add(this.l.fix.svc); }
    this.render();
  }

  state() { return { id: this.l.id, kind: 'manual', done: this.done, lit: this.hosts.length - this.broken().length, total: this.hosts.length, left: this.left, mistakes: this.mistakes, coach: (this.l.coach ?? [])[this.coachAt] ?? null }; }

  key(e: KeyboardEvent): boolean {
    if (super.key(e)) return true;
    if ($('.veil', this.el)) return false;
    const n = Number(e.key);
    if (n >= 1 && n <= this.hosts.length) { this.pickHost(this.hosts[n - 1].name); return true; }
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); const b = this.broken()[0]; if (b) this.pickHost(b.name); return true; }
    return false;
  }
}

// ---------------------------------------------------------------------- drills
export class DrillView extends SideView<DrillLevel> {
  private round = 0;
  private tried = new Set<number>();
  private auto = false;

  constructor(l: DrillLevel, env: LevelEnv) {
    super(l, env);
    this.env.island.fest.crowd = 0.5;
    this.render();
    this.log('Answer each request before the ferry docks. A wrong answer costs 3 seconds.', 'dim');
    this.startClock();
  }

  protected serving(n: string) { return !this.hosts.find((x) => x.name === n)?.down; }
  protected solvedAll() { return this.round >= this.l.rounds.length; }

  protected body(): HTMLElement {
    const r = this.l.rounds[this.round];
    if (!r) return h('aside', { class: 'panel right drill' }, h('h3', {}, 'All done!'));
    return h('aside', { class: 'panel right drill' },
      h('div', { class: 'kicker' }, `Request ${this.round + 1} of ${this.l.rounds.length}`),
      h('div', { class: 'progress', 'aria-hidden': 'true' }, ...this.l.rounds.map((_, i) => h('span', { class: i < this.round ? 'done' : i === this.round ? 'now' : '' }))),
      h('h3', { class: 'ask' }, r.ask),
      h('div', { class: 'choices big', 'data-target': 'options' }, ...r.options.map((o, i) => h('button', {
        class: `btn choice${r.pattern ? ' mono' : ''}`, 'data-option': String(i), disabled: this.tried.has(i),
        onmouseenter: () => this.preview(i), onfocus: () => this.preview(i), onmouseleave: () => this.preview(-1),
        onclick: () => this.answer(i),
      }, h('span', { class: 'kbd' }, String(i + 1)), ' ', o))),
      r.pattern ? h('p', { class: 'small dim' }, 'Point at an option to see which hosts the light would reach.') : null,
    );
  }

  protected renderLabels() {
    clear(this.labels);
    for (const x of this.hosts) this.labels.append(h('div', { class: 'hlabel', 'data-anchor': `host:${x.name}` }, h('span', { class: 'hname static' }, x.name), h('span', { class: 'gchips' }, ...x.groups.map((g) => h('span', { class: 'gchip plain' }, g)))));
  }
  protected pickHost() { /* hosts are only looked at in a drill */ }

  /** For pattern rounds: light up the hosts an option would reach. */
  private preview(i: number) {
    const r = this.l.rounds[this.round];
    if (!r?.pattern) return;
    const hit = i >= 0 ? resolvePattern(r.options[i], this.hosts).map((x) => x.name) : [];
    for (const x of this.hosts) this.env.island.setFace(x.name, hit.includes(x.name) ? 'wow' : 'calm');
    if (hit[0]) this.env.island.aimBeam(hit[0], 900);
  }

  private answer(i: number) {
    if (this.done || this.solvedAll()) return;
    const r = this.l.rounds[this.round];
    if (i === r.answer) {
      sfx.right();
      store.addCoins(1); this.paintCoins();
      if (r.pattern) for (const x of resolvePattern(r.options[i], this.hosts)) this.env.island.showStatus(x.name, 'ok');
      this.log(`✓ ${r.ask}  →  ${r.options[i]}`, 'st-ok');
      this.log(`  ${r.why}`, 'dim');
      this.round++; this.tried.clear();
      this.coachEvent('set');
      if (this.solvedAll()) { void this.win([['Every request answered', true], ['No wrong answers', this.mistakes === 0], ['No hints', this.hintsUsed === 0]]); return; }
      this.render();
      ($('[data-option="0"]', this.el) as HTMLElement | null)?.focus();
    } else {
      sfx.wrong();
      this.mistakes++; this.tried.add(i); this.left -= 30;
      this.log(`✗ ${r.options[i]}: not that one (−3 s).`, 'st-failed');
      if (r.pattern) this.say(`${r.options[i]} reaches: ${resolvePattern(r.options[i], this.hosts).map((x) => x.name).join(', ') || 'no hosts'}.`);
      this.render();
    }
  }

  protected timeUp() { if (!this.solvedAll()) this.lose(`You answered ${this.round} of ${this.l.rounds.length} requests. Try again: you will be quicker now.`); }
  protected restart() { this.round = 0; this.mistakes = 0; this.tried.clear(); this.left = this.l.seconds * 10; this.done = false; clear(this.logEl); this.render(); this.startClock(); }

  hint() {
    if (this.env.final) return;
    this.hintsUsed++;
    const r = this.l.rounds[this.round]; if (!r) return;
    const own = this.l.hints ?? [];
    this.say(own[this.hintAt++] ?? (r.pattern ? 'Point at each option and watch which hosts light up. Pick the one that lights exactly the hosts asked for.' : `Think about what the request asks for: ${r.why.split('.')[0]}.`));
  }

  async go() { if (this.auto) { while (!this.solvedAll() && !this.done) this.answer(this.l.rounds[this.round].answer); } }
  applySolution() { this.auto = true; this.coachAt = (this.l.coach ?? []).length; this.render(); }
  state() { return { id: this.l.id, kind: 'drill', done: this.done, round: this.round, rounds: this.l.rounds.length, left: this.left, mistakes: this.mistakes }; }

  key(e: KeyboardEvent): boolean {
    if (super.key(e)) return true;
    if ($('.veil', this.el)) return false;
    const n = Number(e.key);
    const r = this.l.rounds[this.round];
    if (r && n >= 1 && n <= r.options.length && !this.tried.has(n - 1)) { this.answer(n - 1); return true; }
    return false;
  }
}
