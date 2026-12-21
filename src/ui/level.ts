// The ticket screen: the ticket and goals on the left, the builder on the right, the island in the
// middle, and the One Button at the bottom. One class for all five kinds of ticket; each kind adds
// its own builder and its own way of running.
import type { Island, HostView } from '../render/island.ts';
import type { AdhocLevel, Card, CoachStep, DrillLevel, InventoryLevel, Level, ManualLevel, PlaybookLevel, Question, TemplateLevel, WorkflowLevel } from '../content/types.ts';
import { type HostState, type Play, type Playbook, type Status, type Task, cloneHost, fqcn, newId } from '../engine/model.ts';
import { type RunEvent, type RunResult, recapLines, runPlaybook } from '../engine/run.ts';
import { inventoryIni, inventoryYaml, resolvePattern } from '../engine/inventory.ts';
import { playbookLines, adhoc, q as yq } from '../engine/yaml.ts';
import { checkGoals, allMet, goalText, type GoalCheck } from '../engine/goals.ts';
import { startHosts, scenarioProblems, lanternOf, runLevelPlaybook } from '../engine/solve.ts';
import { launch, missingFields, runWorkflow, type JobTemplate, type LinkType, type WLink, type Workflow, type NodeResult } from '../engine/controller.ts';
import { plain } from '../engine/messages.ts';
import { TERMS } from '../content/teach.ts';
import { sfx } from '../audio/sfx.ts';
import { music } from '../audio/music.ts';
import { store } from '../store.ts';
import { $, clear, h, put } from './dom.ts';

/** The ticket kinds this view plays; the prologue and drills have views of their own. */
export type HostLevel = Exclude<Level, ManualLevel | DrillLevel>;
type Bet = 'green' | 'yellow' | 'red';
const BET_WORD: Record<Bet, string> = { green: 'already right', yellow: 'will change', red: 'will fail' };

export interface LevelEnv {
  island: Island;
  root: HTMLElement;
  expert: boolean;
  /** A checkpoint's final ticket: no coach, no hints. */
  final: boolean;
  exit(): void;
  won(stars: number, criteria: [string, boolean][]): void;
  openTerms(term?: string): void;
}

const LINK_WORDS: Record<LinkType, string> = { success: 'Run on success', failure: 'Run on fail', always: 'Always run' };
const RESULT_LABEL: Record<NodeResult, string> = { successful: 'Successful', failed: 'Failed', denied: 'Denied', notRun: 'Did not run' };
const SOCKET_HELP: Record<string, string> = {
  jobType: 'Run makes changes. Check only reports what would change.',
  inventory: 'Which hosts the job works on.',
  project: 'Where the playbooks come from: a Git repository.',
  playbook: 'Which playbook in the project to run.',
  credential: 'How the job logs in. Users of the template never see the secret.',
  ee: 'The container image the job runs in, with Ansible and its collections.',
  limit: 'Only some of the inventory\'s hosts.',
  survey: 'Questions asked at launch. Each answer becomes an extra variable.',
};
/** What each file is, in a sentence, shown above it the first time and in the file view. */
const FILE_EXPLAIN: Record<HostLevel['kind'], string> = {
  inventory: 'This is the inventory: the file Ansible reads to know your hosts and their groups. Your logbook writes it for you.',
  adhoc: 'This is the command you are about to send: one module, run once, on every host the pattern matches. Below it, the same thing written as a playbook.',
  playbook: 'This is the playbook: your recipe cards written as YAML, the text format Ansible reads. Each card is a task; the list runs top to bottom.',
  template: 'This is the playbook the job template will run. You do not edit it here: the project brings it from Git.',
  workflow: 'How the links decide what runs next.',
};
const SOCKET_NAME: Record<string, string> = { jobType: 'Job type', inventory: 'Inventory', project: 'Project', playbook: 'Playbook', credential: 'Credential', ee: 'Execution environment', limit: 'Limit', survey: 'Survey' };

const l0kind = (l: Level) => l.kind;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clonePb = (pb: Playbook): Playbook => pb.map((p) => ({ ...p, vars: p.vars ? { ...p.vars } : undefined, roles: p.roles ? [...p.roles] : undefined, tasks: p.tasks.map((t) => ({ ...t, id: newId(), args: { ...t.args }, loop: t.loop ? [...t.loop] : undefined })), handlers: p.handlers?.map((t) => ({ ...t, id: newId(), args: { ...t.args } })) }));

/** A name for a task built from a card, in the words a person would write. */
export function autoName(t: Task): string {
  const a = t.args;
  switch (t.module) {
    case 'ping': return 'Check the host answers';
    case 'dnf': return `${a.state === 'absent' ? 'Remove' : a.state === 'latest' ? 'Update' : 'Install'} ${a.name}`;
    case 'service': return `${a.state === 'stopped' ? 'Stop' : a.state === 'restarted' ? 'Restart' : 'Start'} ${a.name}`;
    case 'copy': return a.src ? `Copy ${a.src}` : `Write ${a.dest}`;
    case 'template': return `Fill in ${a.dest}`;
    case 'user': return `${a.state === 'absent' ? 'Remove' : 'Add'} user ${a.name}`;
    case 'file': return `${a.state === 'absent' ? 'Remove' : 'Make'} folder ${a.path}`;
    case 'command': return `Run ${a.cmd}`;
    case 'debug': return 'Print a message';
    case 'firewalld': return `Let ${a.service} through the firewall`;
    case 'lineinfile': return `Edit ${a.path}`;
  }
}

export class LevelView {
  readonly l: HostLevel;
  private env: LevelEnv;
  private el: HTMLElement;
  private hosts: HostState[] = [];
  private busy = false;
  private skip = false;
  private runs = 0;
  private failedRuns = 0;
  private hintsUsed = 0;
  private hintAt = 0;
  private coachAt = 0;
  private coach: CoachStep[];
  private consoleEl!: HTMLElement;
  private goalsEl!: HTMLElement;
  private builder!: HTMLElement;
  private yamlEl!: HTMLElement;
  private labels!: HTMLElement;
  private boardEl: HTMLElement | null = null;
  private selectedHost: string | null = null;
  private lastChecks: GoalCheck[] = [];
  private done = false;
  // festival state
  private aimAt = '';
  /** The very first logbook has no groups: hosts are written in one by one, and only those are reached. */
  private written: Set<string> | null = null;
  private bets: Record<string, Bet> = {};
  private takings = 0;
  private coinEl: HTMLElement | null = null;
  // playbook state
  private pb: Playbook = [];
  private cardOf = new Map<string, Card>();
  private activePlay = 0;
  private gv: Record<string, Record<string, string>> = {};
  private check = false;
  private runningTask: string | null = null;
  private history: string[] = [];
  // ad hoc state
  private pattern = '';
  private adhocCard = 0;
  private adhocTask: Task | null = null;
  // template state
  private jt!: JobTemplate;
  private jobNo = 0;
  // workflow state
  private links: WLink[] = [];
  private conv: Record<string, 'any' | 'all'> = {};
  private pos: Record<string, { x: number; y: number }> = {};
  private linkFrom: string | null = null;
  private scenarioState: Record<string, string[] | null> = {};
  private nodeState: Record<string, NodeResult | 'running' | null> = {};

  constructor(l: HostLevel, env: LevelEnv) {
    this.l = l;
    this.env = env;
    this.coach = env.expert || env.final ? [] : (l.coach ?? []);
    this.el = h('div', { class: `play kind-${l.kind}` });
    env.root.append(this.el);
    this.setup();
    this.render();
    this.frame();
  }

  // ------------------------------------------------------------------ setup per kind
  private setup() {
    const l = this.l;
    this.hosts = startHosts(l);
    if (l.kind === 'playbook') {
      if (l.start) this.pb = clonePb(l.start);
      else this.pb = l.plays.map((c) => ({ name: `Set up ${c.hosts[0]}`, hosts: c.hosts[0], become: c.become, gatherFacts: c.gatherFacts, vars: c.vars ? Object.fromEntries(Object.entries(c.vars).map(([k, v]) => [k, v[0]])) : undefined, roles: c.roles ? [] : undefined, tasks: [], handlers: [] }));
      const all = [...l.cards, ...(l.handlerCards ?? [])];
      for (const p of this.pb) for (const t of [...p.tasks, ...(p.handlers ?? [])]) this.cardOf.set(t.id, all.find((c) => c.module === t.module && Object.keys(t.args).every((k) => k in c.args)) ?? this.fixedCard(t));
      if (l.groupVarChoices) this.gv = Object.fromEntries(Object.entries(l.groupVarChoices).map(([g, vs]) => [g, Object.fromEntries(Object.entries(vs).map(([k, c]) => [k, c[0]]))]));
      this.save();
    } else if (l.kind === 'adhoc') {
      this.pattern = this.coach.length ? '' : l.patterns[0];
      this.makeAdhocTask();
    } else if (l.kind === 'template') {
      this.jt = JSON.parse(JSON.stringify(l.start)) as JobTemplate;
    } else if (l.kind === 'workflow') {
      this.links = l.start.map((x) => ({ ...x }));
      for (const n of l.nodes) this.conv[n.id] = n.convergence ?? 'any';
      const cols = Math.min(l.nodes.length, 3);
      l.nodes.forEach((n, i) => { this.pos[n.id] = { x: 20 + (i % cols) * 240, y: 30 + Math.floor(i / cols) * 150 }; });
      for (const s of l.scenarios) this.scenarioState[s.name] = null;
    }
    const isl = this.env.island;
    isl.dragHosts = false;
    isl.onDrop = null;
    isl.onPick = (p) => {
      if (p.kind !== 'host') return;
      if (l.kind === 'inventory' && this.written) { this.write(p.name); return; }
      if (l.kind === 'inventory') { this.selectedHost = this.selectedHost === p.name ? null : p.name; sfx.tick(); this.renderLabels(); this.renderBuilder(); (this.builder.querySelector(`[data-row="${p.name}"] button`) as HTMLElement | null)?.focus(); }
      else this.inspect(p.name);
    };
    isl.setHosts(this.views(), []);
    isl.drift = false;
    isl.setView('island');
    // Visitors walk up to the servers; a working one earns a coin, a broken one sends them away.
    const f = isl.fest;
    f.clearVisitors();
    f.serves = (name) => { const x = this.hosts.find((y) => y.name === name); return !!x && !x.down && (l.kind === 'inventory' || [...x.services].some(([s, v]) => s !== 'sshd' && v.running)); };
    f.onCoin = (_n, ok) => { if (ok) { this.takings++; store.addCoins(1); this.paintCoins(); } };
    f.crowd = l.kind === 'workflow' ? 0 : this.env.final ? 0.4 : 0.7;
    f.setPedestal(l.kind === 'template' || l.kind === 'workflow');
    if (l.kind === 'inventory' && !l.aim) this.aimAt = l.ping;
    if (l.kind === 'inventory' && !l.groups.length) this.written = new Set();
  }

  private fixedCard(t: Task): Card {
    return { module: t.module, label: autoName(t), args: Object.fromEntries(Object.entries(t.args).map(([k, v]) => [k, [v]])), notify: t.notify ? [t.notify] : undefined, name: t.name ? [t.name] : undefined };
  }

  private paintCoins() { if (this.coinEl) this.coinEl.textContent = `● ${store.coins}`; }
  /** World 3 from ticket 3-5 on (and every harbour master) reads the real output: the keeper's log. */
  private logOpen(): boolean { const l = this.l; const n = Number(l.id.split('-')[1]); return this.env.expert || l.id === 'F' || l.world > 3 || (l.world === 3 && n >= 5); }
  /** Bets on each host's lantern start in world 2. */
  private betsOn(): boolean { return this.l.world >= 2 && this.l.kind !== 'workflow' && this.l.kind !== 'inventory'; }

  private views(): HostView[] { return this.hosts.map((x) => ({ name: x.name, groups: [...x.groups], down: x.down })); }

  // ------------------------------------------------------------------ layout
  private render() {
    const l = this.l, env = this.env;
    clear(this.el);
    const stars = store.stars(l.id);
    const top = h('header', { class: 'hud' },
      h('button', { class: 'btn ghost', onclick: () => env.exit(), 'aria-label': 'Back to the map', title: 'Back to the map (Esc)' }, '← Map'),
      h('div', { class: 'hud-title' }, h('span', { class: 'tag' }, env.final ? 'Checkpoint' : l.id === 'F' ? 'Final' : `${l.world}-${l.id.split('-')[1] ?? ''}`), h('strong', {}, l.title), h('span', { class: 'dim small' }, ` · from ${l.team}`)),
      h('div', { class: 'spacer' }),
      this.coinEl = h('span', { class: 'coins', title: 'Festival takings: coins from visitors served and bets won', 'aria-label': 'Coins' }, `● ${store.coins}`),
      stars ? h('span', { class: 'stars small', 'aria-label': `${stars} of 3 stars so far` }, '★'.repeat(stars) + '☆'.repeat(3 - stars)) : null,
      env.final ? null : h('button', { class: 'btn ghost', onclick: () => this.hint(), title: 'Hint (H)' }, 'Hint'),
      h('button', { class: 'btn ghost', onclick: () => env.openTerms(), title: 'Terms book (T)' }, 'Terms'),
    );
    const left = h('aside', { class: 'panel left' },
      h('section', { class: 'ticket' },
        h('div', { class: 'ticket-head' }, h('span', { class: 'kicker' }, `Request from ${l.team}`)),
        h('p', { class: 'ticket-text' }, this.withTerms(l.ticket)),
        this.goalsEl = h('ul', { class: 'goals', 'aria-label': 'Goals' }),
        h('div', { class: 'hintbox', 'aria-live': 'polite' }),
      ),
      h('section', { class: 'console-wrap' },
        h('div', { class: 'console-head' }, h('span', { class: 'kicker', title: this.logOpen() ? 'What Ansible prints: one line per host for every task' : 'What happened, in plain words' }, l.kind === 'workflow' ? 'Workflow report' : this.logOpen() ? 'Keeper\'s log' : 'Report'), h('span', { class: 'spacer' }), h('button', { class: 'btn tiny ghost', onclick: () => this.skipRun(), title: 'Skip to the end (Esc)' }, 'Skip')),
        this.consoleEl = h('pre', { class: 'console', 'aria-live': 'polite', tabindex: '0' }, h('span', { class: 'dim' }, l.kind === 'workflow' ? 'Press the button to run the workflow in every scenario.' : this.logOpen() ? 'Press the button. Ansible prints a line for every host, for every task: green ok means it was already right, yellow changed means Ansible fixed it, red means it failed.' : 'Press the button. What happened on each host shows up here in plain words.')),
      ),
    );
    const right = h('aside', { class: 'panel right' },
      this.builder = h('section', { class: 'builder' }),
      h('section', { class: `yaml-wrap${env.expert || l.kind === 'workflow' ? ' open' : ''}` },
        h('div', { class: 'console-head' }, h('span', { class: 'kicker' }, this.yamlTitle()), h('span', { class: 'spacer' }),
          l.kind === 'workflow' ? null : h('button', { class: 'btn tiny ghost flip', 'data-target': 'flip', 'aria-expanded': String(env.expert), title: 'Turn the card over to see the file Ansible reads (F)', onclick: () => this.flip() }, env.expert ? 'Hide the file' : 'Show the file')),
        h('p', { class: 'small dim explain' }, FILE_EXPLAIN[l.kind]),
        this.yamlEl = h('div', { class: 'yaml-box' })),
    );
    const bottom = h('div', { class: 'bottom' }, this.buttonRow());
    this.labels = h('div', { class: 'labels', 'aria-label': l.kind === 'inventory' ? 'Hosts and groups' : 'Hosts' });
    this.el.append(this.labels, top, left, right, bottom);
    if (l.kind === 'workflow') { this.boardEl = h('div', { class: 'board', 'data-target': 'board' }); this.el.append(this.boardEl); }
    this.renderBuilder();
    this.renderGoals();
    this.renderLabels();
    this.renderCoach();
    this.env.island.setOverlay(this.labels, true);
    // measure the new panels now (layout is ready: the view is in the page), so the labels show on the next frame
    // in the right place; measure again after the browser has painted, in case fonts or images moved them
    if (this.el.isConnected) this.insets();
    requestAnimationFrame(() => this.insets());
  }

  private flip() {
    const w = $('.yaml-wrap', this.el); if (!w) return;
    const open = w.classList.toggle('open');
    const b = $('.flip', this.el); if (b) { b.textContent = open ? 'Hide the file' : 'Show the file'; b.setAttribute('aria-expanded', String(open)); }
    sfx.tick(); this.coachEvent('set'); requestAnimationFrame(() => this.insets());
  }

  private yamlTitle() {
    switch (this.l.kind) {
      case 'inventory': return 'The file: inventory.yml';
      case 'adhoc': return 'The file: one command';
      case 'playbook': return 'The file: site.yml';
      case 'template': return 'The file: the project\'s playbook';
      case 'workflow': return 'What each link means';
    }
  }

  private buttonRow(): HTMLElement {
    const l = this.l;
    const row = h('div', { class: 'button-row' });
    if (l.kind === 'playbook' && l.checkMode) row.append(h('label', { class: 'switch', 'data-target': 'check', title: 'Check mode: a dry run that changes nothing' }, h('input', { type: 'checkbox', checked: this.check, onchange: (e: Event) => { this.check = (e.target as HTMLInputElement).checked; this.renderYaml(); this.coachEvent('set'); } }), h('span', {}, 'Check (dry run)')));
    else {
      if (this.betsOn()) row.append(h('span', { class: 'bet-hint small' }, 'Bet first: click the ? under each host'));
      row.append(h('span', { class: 'side' }));
    }
    const label = l.kind === 'inventory' ? 'Ping' : l.kind === 'template' ? 'Launch' : l.kind === 'workflow' ? 'Run all' : 'Run';
    row.append(h('button', { class: 'one-button', 'data-target': 'button', 'aria-label': `${label} (Space)`, title: `${label} (Space or R)`, onclick: () => void this.go() }, h('span', { class: 'ob-ring' }), h('span', { class: 'ob-label' }, label)));
    const tools = h('div', { class: 'side tools' });
    if (l.kind === 'playbook') tools.append(h('button', { class: 'btn ghost', onclick: () => this.undo(), title: 'Undo (Z)' }, 'Undo'));
    if (l.kind !== 'workflow') tools.append(h('button', { class: 'btn ghost', onclick: () => this.resetHosts(), title: 'Put every host back the way it started' }, 'Reset hosts'));
    row.append(tools);
    return row;
  }

  /** Tells the island how much of the screen the panels cover, so the hosts sit in the free space. */
  insets() {
    const r = (sel: string) => $(sel, this.el)?.getBoundingClientRect();
    const narrow = innerWidth < 900;
    const top = r('.hud')?.bottom ?? 56;
    const bottom = narrow ? 0 : innerHeight - (r('.bottom')?.top ?? innerHeight);
    const left = narrow ? 0 : r('.panel.left')?.right ?? 0;
    const right = narrow ? 0 : innerWidth - (r('.panel.right')?.left ?? innerWidth);
    // On a narrow screen the labels layer is the top 45% (style.css) and the panels start below it.
    this.env.island.setInsets(top, right, narrow ? innerHeight * 0.55 : bottom, left);
  }

  private frame() {
    // Keep the coach's spotlight on its target as things move.
    if (!this.el.isConnected) return;
    this.placeCoach();
    requestAnimationFrame(() => this.frame());
  }

  /** Underlines the terms in a text that the Terms book explains. */
  private withTerms(text: string): (string | HTMLElement)[] {
    const known = TERMS.map((t) => t[0]).filter((t) => t.length > 3).sort((a, b) => b.length - a.length);
    const out: (string | HTMLElement)[] = [];
    let rest = text;
    for (let guard = 0; guard < 40 && rest; guard++) {
      let best: { i: number; t: string } | null = null;
      for (const t of known) { const m = new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').exec(rest); if (m && (!best || m.index < best.i)) best = { i: m.index, t: rest.substr(m.index, t.length) }; }
      if (!best) break;
      out.push(rest.slice(0, best.i));
      const term = TERMS.find((x) => x[0].toLowerCase() === best!.t.toLowerCase())![0];
      out.push(h('button', { class: 'term', onclick: () => this.env.openTerms(term), title: TERMS.find((x) => x[0] === term)![1] }, best.t));
      rest = rest.slice(best.i + best.t.length);
    }
    out.push(rest);
    return out;
  }

  // ------------------------------------------------------------------ goals
  private renderGoals() {
    const l = this.l;
    clear(this.goalsEl);
    if (l.kind === 'workflow') {
      for (const s of l.scenarios) {
        const st = this.scenarioState[s.name];
        const exp = Object.entries(s.expect).map(([id, r]) => `${l.nodes.find((n) => n.id === id)?.label}: ${r === 'notRun' ? 'does not run' : r === 'successful' ? 'runs' : RESULT_LABEL[r!].toLowerCase()}`).join('; ');
        this.goalsEl.append(h('li', { class: st === null ? '' : st.length ? 'bad' : 'ok' },
          h('span', { class: 'mark', 'aria-hidden': 'true' }, st === null ? '○' : st.length ? '✗' : '✓'),
          h('span', {}, h('strong', {}, s.name), h('br', {}), h('span', { class: 'dim small' }, `${exp}${s.status ? `; the workflow ends ${s.status}` : ''}`), ...(st?.length ? [h('br', {}), h('span', { class: 'small bad-text' }, st.join('. '))] : []))));
      }
      return;
    }
    const goals = l.goals;
    const byGoal = new Map<number, GoalCheck[]>();
    goals.forEach((g, i) => byGoal.set(i, this.lastChecks.filter((c) => c.goal === g)));
    goals.forEach((g, i) => {
      const cs = byGoal.get(i)!;
      const where = g.kind === 'group' ? g.host : g.where;
      const ok = cs.length > 0 && cs.every((c) => c.ok);
      const tried = this.runs > 0 || (l.kind === 'inventory' && g.kind === 'group' && ok);
      const text = g.kind === 'group' ? `${g.host} is in ${g.groups.join(' and ')}` : `${this.patternWords(where)}: ${goalText(g)}`;
      const missing = cs.filter((c) => !c.ok).map((c) => c.host);
      this.goalsEl.append(h('li', { class: tried ? (ok ? 'ok' : 'bad') : '' },
        h('span', { class: 'mark', 'aria-hidden': 'true' }, !tried ? '○' : ok ? '✓' : '✗'),
        h('span', {}, text, missing.length && missing.length < cs.length && tried ? h('span', { class: 'dim small' }, ` (not yet: ${missing.join(', ')})`) : null)));
    });
    if (l.kind === 'playbook' && l.requireCheck) this.goalsEl.append(h('li', {}, h('span', { class: 'mark' }, '◇'), h('span', {}, 'Change nothing: run it in check mode')));
    if (l.kind === 'playbook' && l.requireIdempotent) this.goalsEl.append(h('li', {}, h('span', { class: 'mark' }, '◇'), h('span', {}, 'A second run must change nothing')));
  }
  private patternWords(p: string) { return p === 'all' ? 'Every host' : p.replace(/:/g, ', ').replace(/,\s*!/g, ' except '); }

  private refreshChecks() {
    if (this.l.kind === 'workflow') return;
    this.lastChecks = checkGoals(this.l.goals, this.hosts);
    this.renderGoals();
  }

  // ------------------------------------------------------------------ labels over the island
  private renderLabels() {
    clear(this.labels);
    const l = this.l;
    if (l.kind === 'workflow') return;
    const inv = l.kind === 'inventory';
    let first = true;
    for (const host of this.hosts) {
      const spec = 'hosts' in l ? l.hosts.find((x) => x.name === host.name) : undefined;
      const sel = this.selectedHost === host.name;
      const lab = h('div', { class: `hlabel${sel ? ' sel' : ''}${host.down ? ' down' : ''}`, 'data-anchor': `host:${host.name}`, 'data-target': `host:${host.name}` },
        h('button', { class: 'hname', 'data-host': host.name, 'aria-pressed': inv ? String(sel) : undefined, onclick: () => { if (inv && this.written) { this.write(host.name); return; } if (inv) { this.selectedHost = sel ? null : host.name; sfx.tick(); this.renderLabels(); this.renderBuilder(); } else this.inspect(host.name); }, title: inv ? 'Find this host in the logbook' : 'Look inside this host' }, host.name),
        spec?.role ? h('span', { class: 'role' }, spec.role) : null,
        h('span', { class: 'gchips' }, ...host.groups.map((g) => h('span', { class: `gchip ${inv ? `g${Math.max(0, l.groups.indexOf(g)) % 6}` : 'plain'}` }, g))),
        this.betsOn() ? this.betButton(host.name, first) : null,
      );
      first = false;
      this.labels.append(lab);
    }
  }

  private betButton(name: string, first: boolean): HTMLElement {
    const b = this.bets[name];
    const order: (Bet | undefined)[] = [undefined, 'green', 'yellow', 'red'];
    return h('button', { class: `bet${b ? ` ${b}` : ''}`, 'data-bet': name, 'data-target': first ? 'bets' : undefined, 'aria-label': `Your bet for ${name}: ${b ? BET_WORD[b] : 'none'}. Press to change.`, title: 'Bet on this lantern: green = already right, yellow = will change, red = will fail',
      onclick: () => { if (this.busy) return; const nx = order[(order.indexOf(b) + 1) % order.length]; if (nx) this.bets[name] = nx; else delete this.bets[name]; sfx.tick(); this.renderLabels(); this.coachEvent('bet'); } },
      b ? (b === 'green' ? '●' : b === 'yellow' ? '◐' : '✕') : '?');
  }

  private assign(host: string, group: string) {
    const x = this.hosts.find((y) => y.name === host); if (!x || this.busy) return;
    if (x.groups.includes(group)) { this.unassign(host, group); return; }
    x.groups.push(group); sfx.place();
    this.paintIsland();
    this.renderLabels();
    this.renderBuilder();
    this.refreshChecks();
    this.env.island.aimBeam(host, 900);
    (this.builder.querySelector(`[data-cell="${host}:${group}"]`) as HTMLElement | null)?.focus();
    this.coachEvent('assign');
  }
  private write(host: string) {
    if (!this.written || this.busy) return;
    if (this.written.has(host)) this.written.delete(host); else { this.written.add(host); sfx.place(); this.env.island.aimBeam(host, 900); }
    this.renderLabels(); this.renderBuilder();
    (this.builder.querySelector(`[data-cell="${host}:book"]`) as HTMLElement | null)?.focus();
    this.coachEvent('assign');
  }
  private unassign(host: string, group: string) {
    const x = this.hosts.find((y) => y.name === host); if (!x || this.busy) return;
    x.groups = x.groups.filter((g) => g !== group);
    sfx.tick();
    this.paintIsland(); this.renderLabels(); this.renderBuilder(); this.refreshChecks();
    (this.builder.querySelector(`[data-cell="${host}:${group}"]`) as HTMLElement | null)?.focus();
  }
  private paintIsland() { this.env.island.updateHosts(this.views()); }

  /** A small card listing what is on a host: the best way to see what a run really did. */
  private inspect(name: string) {
    const x = this.hosts.find((y) => y.name === name); if (!x) return;
    const svc = [...x.services].filter(([s]) => s !== 'sshd').map(([s, v]) => `${s} (${v.running ? 'running' : 'stopped'}${v.enabled ? ', at boot' : ''})`);
    const files = [...x.files.keys()].filter((f) => !f.startsWith('/etc/ssh'));
    const users = [...x.users.keys()].filter((u) => u !== 'root');
    const row = (k: string, v: string[]) => h('div', { class: 'irow' }, h('span', { class: 'dim' }, k), h('span', {}, v.length ? v.join(', ') : '—'));
    this.modal(h('div', { class: 'inspect' },
      h('h3', {}, name, x.down ? h('span', { class: 'tag bad' }, 'switched off') : null),
      row('Groups', x.groups.length ? x.groups : ['ungrouped']),
      row('System', [x.os === 'Debian' ? 'Debian (uses apt, not dnf)' : 'Red Hat Enterprise Linux']),
      row('Packages', [...x.packages]),
      row('Services', svc),
      row('Files', files),
      row('Folders', [...x.dirs].filter((d) => d.startsWith('/srv') || d.startsWith('/var/www') || d.startsWith('/opt'))),
      row('Users', users),
      row('Firewall allows', [...x.firewall]),
    ), 'Close');
  }

  // ------------------------------------------------------------------ builders
  private renderBuilder() {
    clear(this.builder);
    switch (this.l.kind) {
      case 'inventory': this.buildInventory(this.l); break;
      case 'adhoc': this.buildAdhoc(this.l); break;
      case 'playbook': this.buildPlaybook(this.l); break;
      case 'template': this.buildTemplate(this.l); break;
      case 'workflow': this.buildWorkflow(this.l); break;
    }
    this.renderYaml();
  }

  private buildInventory(l: InventoryLevel) {
    const table = h('table', { class: 'logbook', 'data-target': 'logbook' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Host'), this.written ? h('th', { scope: 'col' }, 'In the book') : null, ...l.groups.map((g, i) => h('th', { scope: 'col', class: `g${i % 6}` }, h('span', { class: 'kbd' }, String(i + 1)), ' ', g)))),
      h('tbody', {}, ...this.hosts.map((x) => {
        const spec = l.hosts.find((y) => y.name === x.name);
        return h('tr', { 'data-row': x.name, class: this.selectedHost === x.name ? 'sel' : '' },
          h('th', { scope: 'row' }, h('span', {}, x.name), spec?.role ? h('span', { class: 'role small dim' }, ` ${spec.role}`) : null),
          this.written ? h('td', {}, h('button', { class: `tick g0${this.written.has(x.name) ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(this.written.has(x.name)), 'data-cell': `${x.name}:book`, 'aria-label': `${x.name} written in the logbook`, onclick: () => this.write(x.name) }, this.written.has(x.name) ? '✓' : '')) : null,
          ...l.groups.map((g, i) => {
            const on = x.groups.includes(g);
            return h('td', {}, h('button', { class: `tick g${i % 6}${on ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(on), 'data-cell': `${x.name}:${g}`, 'aria-label': `${x.name} in ${g}`, onfocus: () => { if (this.selectedHost !== x.name) { this.selectedHost = x.name; this.renderLabels(); } }, onclick: () => this.assign(x.name, g) }, on ? '✓' : ''));
          }));
      })));
    put(this.builder,
      h('div', { class: 'kicker' }, 'Keeper\'s logbook'),
      h('p', { class: 'small' }, this.written ? 'Write each server in the book: click it on the island or tick it here. The lighthouse only knows the servers in this list, which Ansible calls the inventory.' : 'Tick the groups each host belongs to. A host can be in more than one. This list is what Ansible calls the inventory.'),
      table,
      l.aim ? h('div', { class: 'aimbox' },
        h('div', { class: 'kicker' }, 'Aim the light'),
        h('p', { class: 'small' }, 'Which hosts does the request want pinged? Pick the pattern; the lighthouse will reach only those.'),
        h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Aim pattern', 'data-target': 'aim' }, ...l.aim.map((a) => h('button', { class: `chip${this.aimAt === a ? ' on' : ''}`, role: 'radio', 'aria-checked': String(this.aimAt === a), 'data-aim': a, onclick: () => { this.aimAt = a; sfx.tick(); this.renderBuilder(); const hit = resolvePattern(a, this.hosts).map((y) => y.name); for (const y of this.hosts) this.env.island.setFace(y.name, hit.includes(y.name) ? 'wow' : 'calm'); if (hit[0]) this.env.island.aimBeam(hit[0], 1200); this.coachEvent('set'); } }, a))),
        h('p', { class: 'small dim' }, this.aimAt ? `The light reaches: ${resolvePattern(this.aimAt, this.hosts).map((y) => y.name).join(', ') || 'no hosts'}` : 'Not aimed yet.')) : null,
    );
  }

  private makeAdhocTask() {
    const l = this.l as AdhocLevel;
    const c = l.cards[this.adhocCard];
    const prev = this.adhocTask;
    const args: Record<string, string> = {};
    for (const [k, v] of Object.entries(c.args)) args[k] = prev && prev.module === c.module && prev.args[k] !== undefined ? prev.args[k] : v[0];
    this.adhocTask = { id: newId(), module: c.module, args, become: prev?.become ?? false };
  }

  private buildAdhoc(l: AdhocLevel) {
    const t = this.adhocTask!;
    const c = l.cards[this.adhocCard];
    put(this.builder,
      h('div', { class: 'kicker' }, '1 · Which hosts?'),
      h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Host pattern', 'data-target': 'pattern' }, ...l.patterns.map((p) => h('button', { class: `chip${this.pattern === p ? ' on' : ''}`, role: 'radio', 'aria-checked': String(this.pattern === p), onclick: () => { this.pattern = p; sfx.tick(); this.highlightPattern(); this.renderBuilder(); this.coachEvent('set'); } }, p))),
      h('p', { class: 'small dim' }, this.pattern ? `Matches: ${resolvePattern(this.pattern, this.hosts).map((x) => x.name).join(', ') || 'no hosts'}` : 'Pick a group.'),
      l.cards.length > 1 ? h('div', {}, h('div', { class: 'kicker' }, '2 · Which module?'), h('div', { class: 'chips' }, ...l.cards.map((cd, i) => h('button', { class: `chip${i === this.adhocCard ? ' on' : ''}`, onclick: () => { this.adhocCard = i; this.makeAdhocTask(); this.renderBuilder(); this.coachEvent('set'); } }, cd.label)))) : null,
      h('div', { class: 'kicker' }, `${l.cards.length > 1 ? 3 : 2} · The task`),
      h('div', { class: 'task single' },
        h('div', { class: 'task-head' }, h('span', { class: 'mod' }, fqcn(c.module)), h('span', { class: 'dim small' }, c.label)),
        this.argEditors(c, t, () => { this.renderYaml(); this.coachEvent('set'); }),
        this.toggle('become', 'become (use sudo)', !!t.become, (v) => { t.become = v; this.renderYaml(); this.coachEvent('set'); }, 'become'),
      ),
    );
    this.highlightPattern();
  }

  private highlightPattern() {
    const hit = new Set(this.pattern ? resolvePattern(this.pattern, this.hosts).map((x) => x.name) : []);
    for (const x of this.hosts) this.env.island.setFace(x.name, hit.has(x.name) ? 'happy' : 'calm');
  }

  private argEditors(c: Card, t: Task, changed: () => void): HTMLElement {
    const box = h('div', { class: 'args' });
    for (const [k, choices] of Object.entries(c.args)) {
      box.append(h('label', { class: 'arg' }, h('span', { class: 'k' }, `${k}:`), choices.length > 1
        ? h('select', { 'data-arg': k, onchange: (e: Event) => { t.args[k] = (e.target as HTMLSelectElement).value; this.save(); changed(); } }, ...choices.map((v) => h('option', { value: v, selected: t.args[k] === v }, v.includes('\n') ? v.split('\n')[0] + ' …' : v)))
        : h('code', { class: 'fixed' }, choices[0])));
    }
    return box;
  }

  private toggle(key: string, label: string, on: boolean, set: (v: boolean) => void, target?: string): HTMLElement {
    return h('label', { class: 'switch', 'data-target': target, 'data-toggle': key }, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => { set((e.target as HTMLInputElement).checked); this.save(); sfx.tick(); } }), h('span', {}, label));
  }

  // --- playbook
  private buildPlaybook(l: PlaybookLevel) {
    const b = this.builder;
    if (l.groupVarChoices) {
      b.append(h('div', { class: 'kicker' }, 'group_vars'), h('div', { class: 'gv' }, ...Object.entries(l.groupVarChoices).map(([g, vs]) => h('div', { class: 'gvfile' },
        h('code', { class: 'dim' }, `group_vars/${g}.yml`),
        ...Object.entries(vs).map(([k, ch]) => h('label', { class: 'arg' }, h('span', { class: 'k' }, `${k}:`), h('select', { 'data-gv': `${g}.${k}`, onchange: (e: Event) => { this.gv[g][k] = (e.target as HTMLSelectElement).value; this.save(); this.renderYaml(); this.coachEvent('set'); } }, ...ch.map((v) => h('option', { value: v, selected: this.gv[g][k] === v }, v)))))))));
    }
    this.pb.forEach((p, pi) => {
      const pc = l.plays[pi] ?? { hosts: [p.hosts] };
      const playEl = h('div', { class: `playcard${pi === this.activePlay ? ' active' : ''}`, 'data-target': `play:${pi}`, onclick: () => { if (this.activePlay !== pi) { this.activePlay = pi; this.renderBuilder(); } } },
        h('div', { class: 'play-head' }, h('span', { class: 'kicker' }, this.pb.length > 1 ? `Play ${pi + 1}` : 'Play'),
          h('label', { class: 'arg' }, h('span', { class: 'k' }, 'hosts:'), pc.hosts.length > 1
            ? h('select', { 'data-play-hosts': String(pi), onchange: (e: Event) => { p.hosts = (e.target as HTMLSelectElement).value; p.name = l.start ? p.name : `Set up ${p.hosts}`; this.save(); this.renderYaml(); this.coachEvent('set'); } }, ...pc.hosts.map((x) => h('option', { value: x, selected: p.hosts === x }, x)))
            : h('code', { class: 'fixed' }, p.hosts))),
        h('div', { class: 'play-opts' },
          pc.become !== undefined ? this.toggle(`play-become-${pi}`, 'become: true (sudo for every task)', !!p.become, (v) => { p.become = v; this.renderYaml(); this.coachEvent('set'); }, `play-become:${pi}`) : null,
          pc.gatherFacts !== undefined ? this.toggle(`facts-${pi}`, 'gather_facts', p.gatherFacts !== false, (v) => { p.gatherFacts = v; this.renderYaml(); this.coachEvent('set'); }) : null,
          ...Object.entries(pc.vars ?? {}).map(([k, ch]) => h('label', { class: 'arg' }, h('span', { class: 'k' }, `vars: ${k}:`), h('select', { 'data-var': k, onchange: (e: Event) => { p.vars![k] = (e.target as HTMLSelectElement).value; this.save(); this.renderYaml(); this.coachEvent('set'); } }, ...ch.map((v) => h('option', { value: v, selected: p.vars?.[k] === v }, v))))),
          pc.roles ? h('div', { class: 'roles' }, h('span', { class: 'k' }, 'roles:'), ...pc.roles.map((r) => h('button', { class: `chip${p.roles?.includes(r) ? ' on' : ''}`, 'aria-pressed': String(!!p.roles?.includes(r)), 'data-role': `${pi}:${r}`, title: `Tasks in this role: ${l.roles?.[r]?.tasks.map(autoName).join(', ')}`, onclick: (e: Event) => { e.stopPropagation(); p.roles = p.roles?.includes(r) ? p.roles.filter((x) => x !== r) : [...(p.roles ?? []), r]; this.save(); this.renderBuilder(); this.coachEvent('set'); } }, r))) : null,
        ),
        h('div', { class: 'k small' }, 'tasks:'),
        this.taskList(p, pi, 'tasks'),
        l.handlerCards ? h('div', {}, h('div', { class: 'k small' }, 'handlers:'), this.taskList(p, pi, 'handlers')) : null,
      );
      b.append(playEl);
    });
    // The tray: cards that can be added.
    const used = (c: Card) => this.pb.reduce((n, p) => n + [...p.tasks, ...(p.handlers ?? [])].filter((t) => this.cardOf.get(t.id) === c).length, 0);
    b.append(h('div', { class: 'kicker' }, 'Cards'), h('div', { class: 'tray', 'data-target': 'tray' },
      ...l.cards.map((c, i) => this.trayCard(c, i, 'tasks', c.max !== undefined && used(c) >= c.max)),
      ...(l.handlerCards ?? []).map((c, i) => this.trayCard(c, i, 'handlers', c.max !== undefined && used(c) >= c.max))));
  }

  private trayCard(c: Card, i: number, where: 'tasks' | 'handlers', spent: boolean): HTMLElement {
    const el = h('button', { class: `card${where === 'handlers' ? ' handler' : ''}`, draggable: 'true', disabled: spent, 'data-card': `${where}:${i}`, title: `Add to ${this.pb.length > 1 ? `play ${this.activePlay + 1}` : 'the play'} (or drag it)`, onclick: () => this.addTask(c, where, this.activePlay) },
      h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'), h('span', {}, h('strong', {}, c.label), h('br', {}), h('code', { class: 'dim' }, fqcn(c.module))));
    el.addEventListener('dragstart', (e) => { e.dataTransfer?.setData('text/plain', `${where}:${i}`); });
    return el;
  }

  private taskList(p: Play, pi: number, where: 'tasks' | 'handlers'): HTMLElement {
    const l = this.l as PlaybookLevel;
    const list = p[where] ?? [];
    const ol = h('ol', { class: `tasks${list.length ? '' : ' empty'}`, 'data-drop': `${pi}:${where}` });
    ol.addEventListener('dragover', (e) => { e.preventDefault(); ol.classList.add('over'); });
    ol.addEventListener('dragleave', () => ol.classList.remove('over'));
    ol.addEventListener('drop', (e) => {
      e.preventDefault(); ol.classList.remove('over');
      const [w, i] = (e.dataTransfer?.getData('text/plain') ?? '').split(':');
      const c = w === 'handlers' ? l.handlerCards?.[+i] : l.cards[+i];
      if (c && (w === 'handlers') === (where === 'handlers')) this.addTask(c, where, pi);
    });
    if (!list.length) ol.append(h('li', { class: 'placeholder dim small' }, where === 'tasks' ? (p.roles?.length ? 'The roles bring their own tasks.' : 'Drag a card here, or click one below.') : 'Handlers run at the end, only if notified.'));
    list.forEach((t, ti) => {
      const c = this.cardOf.get(t.id)!;
      const running = this.runningTask === t.id;
      const li = h('li', { class: `task${running ? ' running' : ''}`, 'data-task': t.id },
        h('div', { class: 'task-head' },
          h('span', { class: 'num' }, String(ti + 1)),
          c.name && c.name.length > 1 ? h('select', { 'aria-label': 'Task name', onchange: (e: Event) => { t.name = (e.target as HTMLSelectElement).value; this.save(); this.renderYaml(); } }, ...c.name.map((n) => h('option', { value: n, selected: t.name === n }, n))) : h('strong', { class: 'tname' }, t.name ?? autoName(t)),
          h('span', { class: 'spacer' }),
          h('button', { class: 'icon', title: 'Move up (Alt+Up)', 'aria-label': 'Move up', disabled: ti === 0, onclick: () => this.moveTask(p, where, ti, -1) }, '↑'),
          h('button', { class: 'icon', title: 'Move down (Alt+Down)', 'aria-label': 'Move down', disabled: ti === list.length - 1, onclick: () => this.moveTask(p, where, ti, 1) }, '↓'),
          h('button', { class: 'icon', title: 'Remove (Delete)', 'aria-label': 'Remove task', onclick: () => { p[where] = list.filter((x) => x !== t); this.save(); this.renderBuilder(); } }, '✕')),
        h('code', { class: 'mod' }, fqcn(t.module)),
        this.argEditors(c, t, () => { if (!c.name) t.name = autoName(t); this.renderBuilder(); this.coachEvent('set'); }),
        c.become !== undefined ? this.toggle(`tb-${t.id}`, 'become', !!t.become, (v) => { t.become = v; this.renderYaml(); this.coachEvent('set'); }) : null,
        c.when ? this.choice('when:', c.when, t.when ?? '', (v) => { t.when = v || undefined; }, (v) => v || '(always run)') : null,
        c.loop ? this.choice('loop:', c.loop.map((x) => x.join(', ')), (t.loop ?? []).join(', '), (v) => { t.loop = v ? v.split(', ') : undefined; }, (v) => v ? `[${v}]` : '(no loop)') : null,
        c.notify ? this.choice('notify:', c.notify, t.notify ?? '', (v) => { t.notify = v || undefined; }, (v) => v || '(nobody)') : null,
      );
      li.addEventListener('keydown', (e) => {
        if (e.target instanceof HTMLSelectElement && !e.altKey) return;
        if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); this.moveTask(p, where, ti, -1, true); }
        else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); this.moveTask(p, where, ti, 1, true); }
        else if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target instanceof HTMLSelectElement)) { e.preventDefault(); p[where] = list.filter((x) => x !== t); this.save(); this.renderBuilder(); }
      });
      li.tabIndex = 0;
      ol.append(li);
    });
    return ol;
  }

  private choice(label: string, choices: string[], cur: string, set: (v: string) => void, show: (v: string) => string): HTMLElement {
    return h('label', { class: 'arg' }, h('span', { class: 'k' }, label), h('select', { 'data-opt': label, onchange: (e: Event) => { set((e.target as HTMLSelectElement).value); this.save(); this.renderYaml(); this.coachEvent('set'); } }, ...choices.map((v) => h('option', { value: v, selected: cur === v }, show(v)))));
  }

  private addTask(c: Card, where: 'tasks' | 'handlers', pi: number) {
    if (this.busy) return;
    const p = this.pb[pi]; if (!p) return;
    const args: Record<string, string> = {};
    for (const [k, v] of Object.entries(c.args)) args[k] = v[0];
    const t: Task = { id: newId(), module: c.module, args };
    if (c.name) t.name = c.name[0]; else t.name = autoName(t);
    if (c.become !== undefined) t.become = c.become;
    if (c.when?.[0]) t.when = c.when[0];
    if (c.loop?.[0]?.length) t.loop = [...c.loop[0]];
    if (c.notify?.[0]) t.notify = c.notify[0];
    this.cardOf.set(t.id, c);
    (p[where] ??= []).push(t);
    sfx.place();
    this.save();
    this.renderBuilder();
    requestAnimationFrame(() => (this.builder.querySelector(`[data-task="${t.id}"]`) as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
    this.coachEvent('add');
  }

  private moveTask(p: Play, where: 'tasks' | 'handlers', i: number, d: number, keepFocus = false) {
    const list = p[where]!; const j = i + d; if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const id = list[j].id;
    sfx.tick(); this.save(); this.renderBuilder(); this.coachEvent('move');
    if (keepFocus) (this.builder.querySelector(`[data-task="${id}"]`) as HTMLElement | null)?.focus();
  }

  /** Undo keeps a list of earlier playbooks. */
  private save() {
    if (this.l.kind !== 'playbook') return;
    const snap = JSON.stringify({ pb: this.pb, gv: this.gv });
    if (this.history[this.history.length - 1] !== snap) this.history.push(snap);
    if (this.history.length > 60) this.history.shift();
  }
  private undo() {
    if (this.history.length < 2 || this.busy) return;
    this.history.pop();
    const s = JSON.parse(this.history[this.history.length - 1]) as { pb: Playbook; gv: Record<string, Record<string, string>> };
    // Keep the card each task came from (ids are kept in the snapshot).
    this.pb = s.pb; this.gv = s.gv;
    sfx.tick();
    this.renderBuilder();
  }

  // --- job template
  private buildTemplate(l: TemplateLevel) {
    const jt = this.jt, org = l.org;
    const editable = new Set(l.fields);
    const opts = (field: keyof JobTemplate): string[] => {
      switch (field) {
        case 'jobType': return ['Run', 'Check'];
        case 'inventory': return org.inventories.map((i) => i.name);
        case 'project': return org.projects.map((p) => p.name);
        case 'playbook': return Object.keys(org.projects.find((p) => p.name === jt.project)?.playbooks ?? {});
        case 'credential': return org.credentials.map((c) => c.name);
        case 'ee': return org.ees.map((e) => e.name);
        default: return [];
      }
    };
    const detail = (field: string, v?: string): string => {
      if (!v) return '';
      if (field === 'inventory') return org.inventories.find((i) => i.name === v)?.hosts.join(', ') ?? '';
      if (field === 'project') return org.projects.find((p) => p.name === v)?.repo ?? '';
      if (field === 'credential') return `${org.credentials.find((c) => c.name === v)?.kind ?? ''} credential`;
      if (field === 'ee') return (org.ees.find((e) => e.name === v)?.modules ?? []).some((m) => !m.startsWith('ansible.builtin')) ? 'ansible.builtin + ansible.posix' : 'ansible.builtin only';
      return '';
    };
    const sockets: (keyof JobTemplate)[] = ['jobType', 'inventory', 'project', 'playbook', 'credential', 'ee'];
    this.builder.append(h('div', { class: 'kicker' }, 'Job template'), h('div', { class: 'jt-name' }, h('span', { class: 'dim small' }, 'Name'), h('strong', {}, jt.name)));
    for (const f of sockets) {
      const v = jt[f] as string | undefined;
      const can = editable.has(f);
      this.builder.append(h('div', { class: `socket${v ? ' filled' : ''}${can ? '' : ' locked'}`, 'data-target': `field:${f}` },
        h('div', { class: 'socket-head' }, h('strong', {}, SOCKET_NAME[f]), f === 'credential' ? h('span', { class: 'dim small' }, ' (optional)') : null),
        h('div', { class: 'small dim' }, SOCKET_HELP[f]),
        can ? h('select', { 'data-field': f, onchange: (e: Event) => { const val = (e.target as HTMLSelectElement).value; (jt as unknown as Record<string, string | undefined>)[f] = val || undefined; if (f === 'project') jt.playbook = undefined; sfx.place(); this.renderBuilder(); this.coachEvent('set'); } },
          h('option', { value: '', selected: !v }, f === 'credential' ? '(none)' : '— choose —'), ...opts(f).map((o) => h('option', { value: o, selected: v === o }, o)))
          : h('code', { class: 'fixed' }, v ?? '(none)'),
        v ? h('div', { class: 'small socket-detail' }, detail(f, v)) : null));
    }
    if (editable.has('survey')) {
      const has = !!jt.survey?.length;
      const sq = jt.survey?.[0];
      this.builder.append(h('div', { class: `socket${has ? ' filled' : ''}`, 'data-target': 'field:survey' },
        h('div', { class: 'socket-head' }, h('strong', {}, 'Survey')), h('div', { class: 'small dim' }, SOCKET_HELP.survey),
        has ? h('div', { class: 'survey' },
          h('div', { class: 'small' }, 'Question: ', h('strong', {}, sq!.question)),
          h('label', { class: 'arg' }, h('span', { class: 'k' }, 'Answer variable name:'), h('select', { 'data-survey-var': '1', onchange: (e: Event) => { sq!.variable = (e.target as HTMLSelectElement).value; this.coachEvent('set'); } }, ...['package', 'pkg', 'name'].map((v) => h('option', { value: v, selected: sq!.variable === v }, v)))),
          h('div', { class: 'small dim' }, `Choices: ${sq!.choices?.join(', ')}`),
          h('button', { class: 'btn tiny ghost', onclick: () => { jt.survey = undefined; this.renderBuilder(); } }, 'Remove survey'))
          : h('button', { class: 'btn', 'data-add-survey': '1', onclick: () => { jt.survey = [{ variable: 'package', question: 'Which package?', type: 'multiplechoice', choices: ['redis', 'git', 'htop'] }]; sfx.place(); this.renderBuilder(); this.coachEvent('set'); } }, '+ Add a survey question')));
    }
    const miss = missingFields(jt);
    if (miss.length) this.builder.append(h('p', { class: 'small warn-text' }, `Still needed before it can launch: ${miss.join(', ')}.`));
  }

  // --- workflow
  private buildWorkflow(l: WorkflowLevel) {
    this.builder.append(
      h('div', { class: 'kicker' }, 'Workflow visualizer'),
      h('p', { class: 'small dim' }, 'Link nodes: drag from a node\'s ● handle to another node, or click the handle and then the node. Click a link to change its type or remove it.'),
      h('div', { class: 'legend' }, ...(l.linkTypes ?? ['success', 'failure', 'always']).map((t) => h('div', { class: `lg ${t}` }, h('span', { class: 'sw' }), LINK_WORDS[t]))),
    );
    if (l.convergible?.length) this.builder.append(h('p', { class: 'small' }, 'A node with several links into it: ', h('strong', {}, 'Any'), ' runs when the first parent\'s link fires; ', h('strong', {}, 'All'), ' waits for every parent. Click the Any/All badge to switch.'));
    this.renderBoard();
  }

  private renderBoard() {
    const l = this.l as WorkflowLevel;
    const b = this.boardEl; if (!b) return;
    clear(b);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'links');
    const W = 170, H = 76;
    const maxX = Math.max(...Object.values(this.pos).map((p) => p.x)) + W + 40, maxY = Math.max(...Object.values(this.pos).map((p) => p.y)) + H + 40;
    svg.setAttribute('viewBox', `0 0 ${maxX} ${maxY}`);
    svg.setAttribute('width', String(maxX)); svg.setAttribute('height', String(maxY));
    const inner = h('div', { class: 'board-inner', style: `width:${maxX}px;height:${maxY}px` });
    inner.append(svg);
    b.append(h('div', { class: 'board-title' }, h('span', { class: 'kicker' }, 'Workflow job template'), h('strong', {}, l.title)), inner);
    const defs = document.createElementNS(NS, 'defs');
    for (const t of ['success', 'failure', 'always'] as LinkType[]) {
      const m = document.createElementNS(NS, 'marker');
      m.setAttribute('id', `ah-${t}`); m.setAttribute('viewBox', '0 0 10 10'); m.setAttribute('refX', '9'); m.setAttribute('refY', '5'); m.setAttribute('markerWidth', '7'); m.setAttribute('markerHeight', '7'); m.setAttribute('orient', 'auto');
      const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M0,0 L10,5 L0,10 z'); p.setAttribute('class', `ah ${t}`);
      m.append(p); defs.append(m);
    }
    svg.append(defs);
    for (const k of this.links) {
      const a = this.pos[k.from], z = this.pos[k.to]; if (!a || !z) continue;
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = z.x, y2 = z.y + H / 2;
      const back = x2 < x1 + 20;
      const ymid = Math.abs(y1 - y2) < 4 ? y1 + 66 : (y1 + y2) / 2;
      const d = back ? `M${x1},${y1} C${x1 + 50},${y1} ${x1 + 50},${ymid} ${(x1 + x2) / 2},${ymid} S${x2 - 50},${y2} ${x2},${y2}` : `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d); path.setAttribute('class', `link ${k.type}`); path.setAttribute('marker-end', `url(#ah-${k.type})`); path.setAttribute('data-path', `${k.from}>${k.to}`);
      const hit = document.createElementNS(NS, 'path');
      hit.setAttribute('d', d); hit.setAttribute('class', 'link-hit');
      hit.addEventListener('click', (e) => { e.stopPropagation(); this.linkMenu(k, (e as MouseEvent).clientX, (e as MouseEvent).clientY); });
      svg.append(path, hit);
      const mx = (x1 + x2) / 2, my = back ? ymid : (y1 + y2) / 2 - (Math.abs(y1 - y2) < 4 ? 14 : 0);
      inner.append(h('button', { class: `linkchip ${k.type}`, style: `left:${mx}px;top:${my}px`, 'data-link': `${k.from}>${k.to}`, title: 'Change or remove this link', onclick: (e: Event) => { const r = (e.target as HTMLElement).getBoundingClientRect(); this.linkMenu(k, r.left + r.width / 2, r.bottom); } }, LINK_WORDS[k.type]));
    }
    for (const n of l.nodes) {
      const p = this.pos[n.id];
      const st = this.nodeState[n.id];
      const icon = n.kind === 'sync' ? '⟳' : n.kind === 'approval' ? '✋' : '▶';
      const kindWord = n.kind === 'sync' ? 'Project sync' : n.kind === 'approval' ? 'Approval' : 'Job template';
      const node = h('div', { class: `wnode ${n.kind}${st ? ` st-${st}` : ''}${this.linkFrom === n.id ? ' linking' : ''}`, style: `left:${p.x}px;top:${p.y}px;width:${W}px;height:${H}px`, 'data-node': n.id, 'data-target': `node:${n.id}` },
        h('button', { class: 'wbody', onclick: () => this.nodeClick(n.id), 'aria-label': `${kindWord}: ${n.label}${this.linkFrom ? '. Press to link to here' : ''}` },
          h('span', { class: 'wicon', 'aria-hidden': 'true' }, icon), h('span', { class: 'wtext' }, h('span', { class: 'wkind' }, kindWord), h('span', { class: 'wlabel' }, n.label))),
        st && st !== 'running' ? h('span', { class: 'wstate' }, RESULT_LABEL[st]) : null,
        l.convergible?.includes(n.id) ? h('button', { class: `conv ${this.conv[n.id]}`, 'data-conv': n.id, title: 'Convergence: Any or All', onclick: () => { this.conv[n.id] = this.conv[n.id] === 'all' ? 'any' : 'all'; sfx.tick(); this.renderBoard(); this.coachEvent('set'); } }, this.conv[n.id] === 'all' ? 'All' : 'Any') : null,
        h('button', { class: 'handle', 'data-handle': n.id, 'aria-label': `Start a link from ${n.label}`, title: 'Drag to another node, or click then click the node', onclick: (e: Event) => { e.stopPropagation(); this.linkFrom = this.linkFrom === n.id ? null : n.id; sfx.tick(); this.renderBoard(); } }),
      );
      // Drag a link from the handle, or drag the node to move it.
      const handle = node.querySelector('.handle') as HTMLElement;
      handle.addEventListener('pointerdown', (e) => this.dragLink(e, n.id, svg, inner));
      (node.querySelector('.wbody') as HTMLElement).addEventListener('pointerdown', (e) => this.dragNode(e, n.id));
      inner.append(node);
    }
  }

  private dragLink(e: PointerEvent, from: string, svg: SVGSVGElement, inner: HTMLElement) {
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY };
    const NS = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(NS, 'path'); line.setAttribute('class', 'link ghost');
    svg.append(line);
    const ir = () => inner.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const r = ir(); const a = this.pos[from];
      line.setAttribute('d', `M${a.x + 170},${a.y + 38} L${ev.clientX - r.left},${ev.clientY - r.top}`);
    };
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      line.remove();
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return; // a click: handled by onclick
      const target = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest('[data-node]') as HTMLElement | null;
      if (target && target.dataset.node !== from) this.addLink(from, target.dataset.node!);
      this.linkFrom = null; this.renderBoard();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }

  private dragNode(e: PointerEvent, id: string) {
    const start = { x: e.clientX, y: e.clientY }, p0 = { ...this.pos[id] };
    let moved = false;
    const el = this.boardEl?.querySelector(`[data-node="${id}"]`) as HTMLElement | null;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      this.pos[id] = { x: Math.max(0, p0.x + dx), y: Math.max(0, p0.y + dy) };
      if (el) { el.style.left = `${this.pos[id].x}px`; el.style.top = `${this.pos[id].y}px`; }
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (moved) { this.renderBoard(); const b = this.boardEl?.querySelector(`[data-node="${id}"] .wbody`) as HTMLElement | null; b?.addEventListener('click', (ev) => ev.stopImmediatePropagation(), { once: true, capture: true }); }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }

  private nodeClick(id: string) {
    if (this.linkFrom && this.linkFrom !== id) { this.addLink(this.linkFrom, id); this.linkFrom = null; this.renderBoard(); return; }
    if (this.linkFrom === id) { this.linkFrom = null; this.renderBoard(); return; }
    const n = (this.l as WorkflowLevel).nodes.find((x) => x.id === id)!;
    this.toast(n.kind === 'sync' ? 'A project sync node pulls the latest playbooks from Git.' : n.kind === 'approval' ? 'An approval node waits until someone approves or denies. Denied counts like a failure for the links after it.' : 'A job template node launches that job template.');
  }

  private addLink(from: string, to: string) {
    const l = this.l as WorkflowLevel;
    if (this.links.some((k) => k.from === from && k.to === to)) return;
    // No loops: a workflow is a graph that only goes forward.
    const reaches = (a: string, b: string, seen = new Set<string>()): boolean => a === b || (!seen.has(a) && (seen.add(a), this.links.some((k) => k.from === a && reaches(k.to, b, seen))));
    if (reaches(to, from)) { sfx.wrong(); this.toast('That would make a loop. A workflow only goes forward.'); return; }
    this.links.push({ from, to, type: (l.linkTypes ?? ['success'])[0] });
    sfx.place();
    this.renderBoard();
    this.coachEvent('link');
  }

  private linkMenu(k: WLink, x: number, y: number) {
    const l = this.l as WorkflowLevel;
    $('.linkmenu')?.remove();
    const close = () => { menu.remove(); removeEventListener('pointerdown', outside, true); };
    const outside = (e: Event) => { if (!menu.contains(e.target as Node)) close(); };
    const menu = h('div', { class: 'linkmenu', role: 'menu', style: `left:${Math.min(x, innerWidth - 220)}px;top:${Math.min(y + 6, innerHeight - 200)}px` },
      ...(l.linkTypes ?? ['success', 'failure', 'always']).map((t) => h('button', { class: `lm ${t}${k.type === t ? ' on' : ''}`, role: 'menuitem', 'data-type': t, onclick: () => { k.type = t; sfx.tick(); close(); this.renderBoard(); this.coachEvent('set'); } }, h('span', { class: 'sw' }), LINK_WORDS[t])),
      h('button', { class: 'lm remove', role: 'menuitem', onclick: () => { this.links = this.links.filter((x) => x !== k); close(); this.renderBoard(); } }, 'Remove link'));
    document.body.append(menu);
    (menu.querySelector('button') as HTMLElement).focus();
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    setTimeout(() => addEventListener('pointerdown', outside, true));
  }

  // ------------------------------------------------------------------ YAML panel
  private renderYaml() {
    const l = this.l, box = this.yamlEl; if (!box) return;
    clear(box);
    if (l.kind === 'inventory') {
      const tabs = h('div', { class: 'tabs' });
      const show = (fmt: 'yaml' | 'ini') => { box.dataset.fmt = fmt; this.renderYaml(); };
      const fmt = box.dataset.fmt === 'ini' ? 'ini' : 'yaml';
      tabs.append(h('button', { class: `tab${fmt === 'yaml' ? ' on' : ''}`, onclick: () => show('yaml') }, 'YAML'), h('button', { class: `tab${fmt === 'ini' ? ' on' : ''}`, onclick: () => show('ini') }, 'INI'));
      const inBook = this.written ? this.hosts.filter((x) => this.written!.has(x.name)) : this.hosts;
      box.append(tabs, this.code(fmt === 'yaml' ? inventoryYaml(inBook, l.groups) : inventoryIni(inBook, l.groups)));
      box.append(h('p', { class: 'small dim' }, 'Both say the same thing. YAML is what playbooks use too.'));
    } else if (l.kind === 'adhoc') {
      box.append(this.code(this.pattern ? adhoc(this.adhocTask!, this.pattern) : 'ansible <pattern> -m …', 'cmd'));
      box.append(h('p', { class: 'small dim' }, 'The same task in a playbook:'), this.code(playbookLines([{ name: 'One task', hosts: this.pattern || '…', tasks: [{ ...this.adhocTask!, name: autoName(this.adhocTask!) }] }]).slice(1).map((x) => x.text).join('\n')));
    } else if (l.kind === 'playbook') {
      const lines = playbookLines(this.pb);
      const pre = h('pre', { class: 'yaml' });
      for (const ln of lines) pre.append(h('span', { class: `yl${ln.task && ln.task === this.runningTask ? ' hl' : ''}` }, ...this.colour(ln.text)), '\n');
      box.append(pre);
      if (l.groupVarChoices) for (const [g, vs] of Object.entries(this.gv)) box.append(h('div', { class: 'small dim file' }, `group_vars/${g}.yml`), this.code(Object.entries(vs).map(([k, v]) => `${k}: ${yq(v)}`).join('\n')));
      else if (l.groupVars) for (const [g, vs] of Object.entries(l.groupVars)) box.append(h('div', { class: 'small dim file' }, `group_vars/${g}.yml`), this.code(Object.entries(vs).map(([k, v]) => `${k}: ${yq(v)}`).join('\n')));
      for (const [f, text] of Object.entries(l.templates ?? {})) box.append(h('div', { class: 'small dim file' }, `templates/${f}`), this.code(text));
      for (const [f, text] of Object.entries(l.files ?? {})) box.append(h('div', { class: 'small dim file' }, `files/${f}`), this.code(text));
      for (const r of Object.values(l.roles ?? {})) box.append(h('div', { class: 'small dim file' }, `roles/${r.name}/tasks/main.yml`), this.code(playbookLines([{ name: '', hosts: '', tasks: r.tasks }]).filter((x) => x.task).map((x) => x.text.slice(4)).join('\n')));
      if (this.check) box.append(h('div', { class: 'small dim file' }, 'Runs as'), this.code('ansible-playbook site.yml --check', 'cmd'));
    } else if (l.kind === 'template') {
      const proj = l.org.projects.find((p) => p.name === this.jt.project);
      const pb = proj?.playbooks[this.jt.playbook ?? ''];
      if (pb) { box.append(h('div', { class: 'small dim file' }, `${proj!.name} · ${this.jt.playbook}`), this.code(playbookLines(pb).map((x) => x.text).join('\n'))); }
      else box.append(h('p', { class: 'small dim' }, 'Pick a project and a playbook to see it here.'));
      for (const [f, text] of Object.entries(proj?.templates ?? {})) box.append(h('div', { class: 'small dim file' }, `templates/${f}`), this.code(text));
    } else {
      box.append(h('dl', { class: 'linkdefs' },
        h('dt', { class: 'success' }, 'Run on success'), h('dd', {}, 'The next node runs only if this one worked.'),
        h('dt', { class: 'failure' }, 'Run on fail'), h('dd', {}, 'The next node runs only if this one failed (or was denied).'),
        h('dt', { class: 'always' }, 'Always run'), h('dd', {}, 'The next node runs either way.')),
        h('p', { class: 'small dim' }, 'Nodes with no link into them start straight away, at the same time. A failure that a Run on fail or Always run link handles leaves the workflow Successful.'));
    }
  }

  private code(text: string, cls = ''): HTMLElement {
    const pre = h('pre', { class: `yaml ${cls}` });
    for (const ln of text.split('\n')) pre.append(h('span', { class: 'yl' }, ...(cls === 'cmd' ? [ln] : this.colour(ln))), '\n');
    return pre;
  }
  private colour(line: string): (string | HTMLElement)[] {
    const m = /^(\s*-?\s*)([\w./\[\]-]+:)?(.*)$/.exec(line);
    if (!m) return [line];
    const out: (string | HTMLElement)[] = [m[1]];
    if (m[2]) out.push(h('span', { class: 'yk' }, m[2]));
    const rest = m[3];
    if (/^\s*#/.test(rest)) out.push(h('span', { class: 'yc' }, rest));
    else if (/\{\{.*\}\}/.test(rest)) { for (const part of rest.split(/(\{\{.*?\}\})/)) out.push(part.startsWith('{{') ? h('span', { class: 'yv' }, part) : part); }
    else if (/^\s*(true|false)$/.test(rest)) out.push(h('span', { class: 'yn' }, rest));
    else if (m[2] && rest.trim()) out.push(h('span', { class: 'ys' }, rest));
    else out.push(rest);
    return out;
  }

  // ------------------------------------------------------------------ the One Button
  async go() {
    if (this.busy || this.done) return;
    const l = this.l;
    if (l.kind === 'adhoc' && !this.pattern) { sfx.wrong(); this.toast('First pick which hosts to work on.'); this.pulse('pattern'); return; }
    if (l.kind === 'inventory' && !this.aimAt) { sfx.wrong(); this.toast('First aim the light: pick which hosts to ping.'); this.pulse('aim'); return; }
    let answers: Record<string, string> = {};
    if (l.kind === 'template' && this.jt.survey?.length) { const ans = await this.surveyPrompt(); if (!ans) return; answers = ans; }
    sfx.press();
    const btn = $('.one-button', this.el); btn?.classList.add('pressed'); setTimeout(() => btn?.classList.remove('pressed'), 300);
    // From world 6 the button lives on a pedestal in town, and an islander presses it.
    if ((l.kind === 'template' || l.kind === 'workflow') && store.motion) { this.busy = true; await new Promise<void>((r) => this.env.island.fest.islanderPress(r)); this.busy = false; }
    if (l.kind === 'workflow') return this.runWorkflowAll();
    if (l.kind === 'template') return this.runTemplate(answers);
    let pb: Playbook; let ctx = {};
    if (l.kind === 'inventory') pb = [{ name: 'ping', hosts: this.aimAt, gatherFacts: false, tasks: [{ id: 'ping', module: 'ping', args: {} }] }];
    else if (l.kind === 'adhoc') pb = [{ name: 'ad hoc', hosts: this.pattern, gatherFacts: false, tasks: [{ ...this.adhocTask! }] }];
    else {
      pb = this.pb;
      const gv = l.groupVarChoices ? this.gv : l.groupVars;
      ctx = { files: l.files, templates: l.templates, groupVars: gv, roles: l.roles, check: this.check };
    }
    const before = this.hosts.map(cloneHost);
    const w = this.written;
    const r = runPlaybook(pb, w ? this.hosts.filter((x) => w.has(x.name)) : this.hosts, ctx);
    if (w) r.hosts = this.hosts.map((x) => r.hosts.find((y) => y.name === x.name) ?? x);
    if (w && !w.size) this.say('The logbook is empty, so the light has nobody to reach. Write the servers in first.');
    await this.playRun(r, l.kind === 'inventory' || l.kind === 'adhoc' ? 'adhoc' : 'playbook', l.kind === 'inventory' ? `ansible ${this.aimAt} -m ansible.builtin.ping` : l.kind === 'adhoc' ? adhoc(this.adhocTask!, this.pattern) : `ansible-playbook site.yml${this.check ? ' --check' : ''}`);
    this.hosts = r.hosts;
    this.runs++;
    this.afterRun(r, before);
  }

  private resetHosts() {
    if (this.busy) return;
    this.hosts = startHosts(this.l).map((x) => { const keep = this.hosts.find((y) => y.name === x.name); if (this.l.kind === 'inventory' && keep) x.groups = [...keep.groups]; return x; });
    this.env.island.resetStatus(this.views());
    this.paintIsland();
    this.lastChecks = [];
    this.refreshChecks();
    this.log([h('span', { class: 'dim' }, '— hosts reset to how they started —')]);
    sfx.tick();
  }

  private skipRun() { if (this.busy) { this.skip = true; this.env.island.flush(); } }

  /** Plays the run's events: packets fly from the lighthouse, hosts light up, the output prints. */
  private async playRun(r: RunResult, style: 'adhoc' | 'playbook', cmd: string) {
    this.busy = true; this.skip = !store.motion;
    music.intensity(true);
    this.el.classList.add('running');
    clear(this.consoleEl);
    const raw = this.logOpen();
    if (raw) this.log([h('span', { class: 'prompt' }, '$ '), cmd]);
    this.env.island.resetStatus(this.views());
    const ev = r.events;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.kind === 'play') { if (style === 'playbook' && raw) this.log([`\nPLAY [${e.play}] `, h('span', { class: 'dim' }, '*'.repeat(30))]); continue; }
      if (e.kind === 'noHosts') { this.log([h('span', { class: 'st-skipped' }, raw ? `[WARNING]: ${e.msg}` : 'No host matched, so nothing ran.')]); continue; }
      if (e.kind === 'recap') {
        if (!raw) { this.plainSummary(r); continue; }
        if (style === 'playbook') { this.log([`\nPLAY RECAP `, h('span', { class: 'dim' }, '*'.repeat(30))]); for (const ln of recapLines(r.recap)) this.log(this.recapLine(ln)); }
        continue;
      }
      if (e.kind === 'task') {
        const results: RunEvent[] = [];
        while (ev[i + 1]?.kind === 'result') results.push(ev[++i]);
        const t = this.findTask(e);
        this.runningTask = t; if (t && this.l.kind === 'playbook') { this.renderYaml(); this.markRunning(t); }
        const facts = e.index === -1;
        if (style === 'playbook' && raw) this.log([`\n${e.task!.startsWith('RUNNING HANDLER') ? e.task : `TASK [${e.task}]`} `, h('span', { class: 'dim' }, '*'.repeat(20))]);
        else if (!raw && !facts && style === 'playbook') this.log([h('strong', {}, `\n${e.task!.startsWith('RUNNING HANDLER') ? `Handler: ${e.task!.replace(/^RUNNING HANDLER \[(.*)\]$/, '$1')}` : e.task}`)]);
        await this.flyTo(results.map((x) => x.host!), (name) => {
          const res = results.find((x) => x.host === name)!;
          this.env.island.showStatus(name, res.status!);
          (sfx[res.status === 'unreachable' ? 'failed' : res.status!] ?? sfx.ok)();
        });
        if (raw) for (const res of results) this.log(...this.resultLines(res, style, facts));
        else if (!facts) for (const res of results) this.log(this.plainLine(res, l0kind(this.l)));
        await this.pause(160);
      }
    }
    this.runningTask = null;
    if (this.l.kind === 'playbook') { this.renderYaml(); this.markRunning(null); }
    this.el.classList.remove('running');
    music.intensity(false);
    this.busy = false;
  }

  /** One host's result in plain words (before the keeper's log is unlocked). */
  private plainLine(e: RunEvent, kind: string): (string | HTMLElement)[] {
    const s = e.status!, n = e.host!;
    const txt: Record<Status, string> = {
      ok: kind === 'inventory' || /ping/i.test(e.task ?? '') ? 'answered the light' : 'was already right, nothing to do',
      changed: 'was not right, so Ansible changed it',
      failed: `failed: ${plain(e.msg ?? '')}`,
      unreachable: `could not be reached: ${plain(e.msg ?? '')}`,
      skipped: 'skipped: the condition said no',
    };
    const icon: Record<Status, string> = { ok: '✓', changed: '✎', failed: '✗', unreachable: '✗', skipped: '–' };
    return [h('span', { class: `st-${s}` }, `  ${icon[s]} ${n} `), txt[s]];
  }
  private plainSummary(r: RunResult) {
    const v = Object.values(r.recap);
    const sum = (k: 'ok' | 'changed' | 'failed' | 'unreachable') => v.reduce((a, x) => a + (x[k] ?? 0), 0);
    const bad = sum('failed') + sum('unreachable');
    this.log([h('span', { class: bad ? 'st-failed' : sum('changed') ? 'st-changed' : 'st-ok' }, `\n${bad ? `${bad} problem${bad > 1 ? 's' : ''}` : 'No problems'}; ${sum('changed')} change${sum('changed') === 1 ? '' : 's'} made.`)]);
  }

  private findTask(e: RunEvent): string | null {
    if (this.l.kind !== 'playbook' || e.index === undefined || e.index < 0) return null;
    const play = this.pb.find((p) => (p.name || p.hosts) === e.play) ?? this.pb[0];
    const own = e.index >= 1000 ? play.handlers?.[e.index - 1000] : play.tasks[e.index - (play.roles ?? []).reduce((n, r) => n + ((this.l as PlaybookLevel).roles?.[r]?.tasks.length ?? 0), 0)];
    return own?.id ?? null;
  }
  private markRunning(id: string | null) {
    for (const li of this.builder.querySelectorAll('.task.running')) li.classList.remove('running');
    if (id) this.builder.querySelector(`[data-task="${id}"]`)?.classList.add('running');
  }

  private async flyTo(names: string[], arrive: (n: string) => void) {
    if (!names.length) return;
    if (this.skip) { for (const n of names) arrive(n); return; }
    await new Promise<void>((res) => { let left = names.length; this.env.island.send(names, 520, (n) => { arrive(n); if (--left === 0) res(); }); });
  }
  private async pause(ms: number) { if (!this.skip) await wait(ms); }

  private resultLines(e: RunEvent, style: 'adhoc' | 'playbook', facts: boolean): (string | HTMLElement)[][] {
    const s = e.status!, host = e.host!;
    const word: Record<Status, string> = { ok: 'ok', changed: 'changed', failed: 'fatal', skipped: 'skipping', unreachable: 'fatal' };
    const lines: (string | HTMLElement)[][] = [];
    if (style === 'adhoc') {
      const top: Record<Status, string> = { ok: 'SUCCESS', changed: 'CHANGED', failed: 'FAILED!', skipped: 'SKIPPED', unreachable: 'UNREACHABLE!' };
      const body = s === 'failed' || s === 'unreachable' ? `{"changed": false, "msg": "${e.msg}"${s === 'unreachable' ? ', "unreachable": true' : ''}}` : e.task === 'ping' || /ping/.test(e.task ?? '') ? '{"changed": false, "ping": "pong"}' : `{"changed": ${s === 'changed'}}`;
      lines.push([h('span', { class: `st-${s}` }, `${host} | ${top[s]} => ${body}`)]);
    } else if (e.items && !facts) {
      for (const it of e.items) lines.push([h('span', { class: `st-${it.status}` }, `${word[it.status]}: [${host}] => (item=${it.item})`)]);
      if (s === 'failed') lines.push([h('span', { class: 'st-failed' }, `fatal: [${host}]: FAILED! => {"msg": "${e.msg}"}`)]);
    } else if (s === 'failed') lines.push([h('span', { class: 'st-failed' }, `fatal: [${host}]: FAILED! => {"changed": false, "msg": "${e.msg}"}`)]);
    else if (s === 'unreachable') lines.push([h('span', { class: 'st-unreachable' }, `fatal: [${host}]: UNREACHABLE! => {"changed": false, "msg": "${e.msg}", "unreachable": true}`)]);
    else lines.push([h('span', { class: `st-${s}` }, `${word[s]}: [${host}]`)]);
    if ((s === 'failed' || s === 'unreachable') && e.msg) lines.push([h('span', { class: 'plain' }, `  ↳ In plain words: ${plain(e.msg)}`)]);
    return lines;
  }
  private recapLine(ln: string): (string | HTMLElement)[] {
    const [name, rest] = [ln.slice(0, ln.indexOf(':')), ln.slice(ln.indexOf(':'))];
    const m = /changed=(\d+).*unreachable=(\d+).*failed=(\d+)/.exec(rest)!;
    const cls = +m[3] ? 'st-failed' : +m[2] ? 'st-unreachable' : +m[1] ? 'st-changed' : 'st-ok';
    return [h('span', { class: cls }, name), rest.replace(/(\w+)=(\d+)/g, '$1=$2')];
  }

  private log(...lines: (string | HTMLElement)[][]) {
    for (const parts of lines) { this.consoleEl.append(h('span', { class: 'cl' }, ...parts), '\n'); }
    this.consoleEl.scrollTop = this.consoleEl.scrollHeight;
  }

  // --- job template run
  private async runTemplate(answers: Record<string, string>) {
    const l = this.l as TemplateLevel;
    sfx.press();
    const job = launch(this.jt, { ...l.org, templates: [] }, this.hosts, answers);
    this.jobNo++;
    const before = this.hosts.map(cloneHost);
    if (!job.run) {
      clear(this.consoleEl);
      this.log([h('span', { class: 'st-failed' }, `Job #${this.jobNo} "${this.jt.name}": ${job.problem}`)], [h('span', { class: 'plain' }, '  ↳ A job template needs an inventory, a project, a playbook and an execution environment before it can launch.')]);
      sfx.wrong(); this.runs++; this.failedRuns++;
      return;
    }
    await this.playRun(job.run, 'playbook', `Job #${this.jobNo} · ${this.jt.name} · ${this.jt.jobType === 'Check' ? 'Check' : 'Run'}${Object.keys(answers).length ? ` · extra vars: ${Object.entries(answers).map(([k, v]) => `${k}=${v}`).join(' ')}` : ''}`);
    this.log([h('span', { class: job.status === 'successful' ? 'st-ok' : 'st-failed' }, `\nJob #${this.jobNo}: ${job.status === 'successful' ? 'Successful' : 'Failed'}`)]);
    this.hosts = job.run.hosts;
    this.runs++;
    this.afterRun(job.run, before, job.status === 'successful');
  }

  private surveyPrompt(): Promise<Record<string, string> | null> {
    const sq = this.jt.survey![0];
    return new Promise((res) => {
      const box = h('div', { class: 'survey-prompt' }, h('h3', {}, 'Launch: survey'), h('p', {}, sq.question), h('div', { class: 'choices' }, ...(sq.choices ?? []).map((c) => h('button', { class: 'btn', 'data-answer': c, onclick: () => { close(); res({ [sq.variable]: c }); } }, c))), h('p', { class: 'small dim' }, `Your answer is passed to the playbook as the extra variable ${sq.variable}.`));
      const close = this.modal(box, 'Cancel', () => res(null));
    });
  }

  // --- workflow run
  private async runWorkflowAll() {
    const l = this.l as WorkflowLevel;
    const wf: Workflow = { nodes: l.nodes.map((n) => ({ ...n, convergence: this.conv[n.id] })), links: this.links };
    this.busy = true; this.skip = !store.motion;
    clear(this.consoleEl);
    let allOk = true;
    for (const sc of l.scenarios) {
      const r = runWorkflow(wf, sc);
      const problems = scenarioProblems(l, wf, sc);
      this.scenarioState[sc.name] = problems;
      if (problems.length) allOk = false;
      this.log([h('strong', {}, `\n▶ ${sc.name}`), sc.fail?.length || sc.deny?.length ? h('span', { class: 'dim' }, `  (${[...(sc.fail ?? []).map((x) => `${this.nodeLabel(x)} fails`), ...(sc.deny ?? []).map((x) => `${this.nodeLabel(x)} is denied`)].join(', ')})`) : '']);
      for (const n of l.nodes) this.nodeState[n.id] = null;
      this.renderBoard();
      const waves = Math.max(-1, ...Object.values(r.wave));
      for (let w = 0; w <= waves; w++) {
        const ids = Object.keys(r.wave).filter((id) => r.wave[id] === w);
        for (const id of ids) this.nodeState[id] = 'running';
        this.renderBoard();
        // An orb rolls along each rail that fired into this wave.
        await this.orbs(this.links.filter((k) => ids.includes(k.to) && r.result[k.from] && r.result[k.from] !== 'notRun'));
        await this.pause(380);
        for (const id of ids) { this.nodeState[id] = r.result[id]; const res = r.result[id]; (res === 'successful' ? sfx.ok : sfx.failed)(); this.log([h('span', { class: res === 'successful' ? 'st-ok' : res === 'denied' ? 'st-unreachable' : 'st-failed' }, `  ${RESULT_LABEL[res].padEnd(11)} ${this.nodeLabel(id)}`)]); }
        this.renderBoard();
      }
      for (const n of l.nodes) if (r.result[n.id] === 'notRun') { this.nodeState[n.id] = 'notRun'; this.log([h('span', { class: 'dim' }, `  Did not run ${n.label}`)]); }
      this.renderBoard();
      this.log([h('span', { class: r.status === 'successful' ? 'st-ok' : 'st-failed' }, `  Workflow job: ${r.status === 'successful' ? 'Successful' : 'Failed'}`)]);
      for (const p of problems) this.log([h('span', { class: 'plain' }, `  ✗ ${p}`)]);
      this.renderGoals();
      await this.pause(700);
    }
    this.busy = false;
    this.runs++;
    if (!allOk) { this.failedRuns++; sfx.wrong(); this.coachEvent('run'); return; }
    this.coachEvent('run');
    this.finish();
  }
  private orbs(links: WLink[]): Promise<void> {
    const svg = this.boardEl?.querySelector('svg'); if (!svg || !links.length || this.skip) return Promise.resolve();
    const NS = 'http://www.w3.org/2000/svg';
    const balls = links.map((k) => { const path = svg.querySelector(`[data-path="${k.from}>${k.to}"]`) as SVGPathElement | null; const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', '7'); c.setAttribute('class', `orb ${k.type}`); svg.append(c); return { c, path }; });
    const t0 = performance.now(), dur = 520;
    return new Promise((res) => {
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / dur);
        for (const b of balls) { if (!b.path) continue; const L = b.path.getTotalLength(); const p = b.path.getPointAtLength(L * k); b.c.setAttribute('cx', String(p.x)); b.c.setAttribute('cy', String(p.y)); }
        if (k < 1) requestAnimationFrame(step); else { for (const b of balls) b.c.remove(); res(); }
      };
      requestAnimationFrame(step);
    });
  }
  private nodeLabel(id: string) { return (this.l as WorkflowLevel).nodes.find((n) => n.id === id)?.label ?? id; }

  // ------------------------------------------------------------------ results
  private afterRun(r: RunResult, before: HostState[], jobOk = true) {
    const l = this.l as Exclude<HostLevel, WorkflowLevel>;
    this.paintIsland();
    this.settleBets(r);
    // A power flicker restarts every host: services that were not enabled at boot stay off.
    if (l.kind !== 'inventory' && l.kind !== 'template' && l.event === 'flicker' && allMet(checkGoals(l.goals.map((g) => (g.kind === 'svc' ? { ...g, enabled: undefined } : g)), this.hosts)) && !Object.values(r.recap).some((x) => x.failed)) {
      this.env.island.flicker();
      let lost = 0;
      for (const x of this.hosts) for (const [, v] of x.services) if (v.running && !v.enabled) { v.running = false; lost++; }
      this.paintIsland();
      this.log([h('span', { class: lost ? 'st-failed' : 'st-ok' }, lost ? `\n⚡ The power flickered and every host restarted. ${lost} service${lost > 1 ? 's' : ''} did not come back: they were running, but not enabled at boot.` : '\n⚡ The power flickered and every host restarted. Everything came back, because it was enabled at boot.')]);
      if (lost) this.say('The power flickered and the lanterns went dark. A service that is running but not enabled does not start again after a restart. Set enabled to true and run again.');
    }
    this.refreshChecks();
    const failed = Object.values(r.recap).some((x) => x.failed);
    const met = allMet(this.lastChecks);
    let ok = met && jobOk;
    if (l.kind === 'inventory' && ok) {
      const want = resolvePattern(l.ping, this.hosts).map((x) => x.name).sort().join();
      const got = resolvePattern(this.aimAt, this.hosts).map((x) => x.name).sort().join();
      if (want !== got) { ok = false; this.say(`The light reached ${got.split(',').join(', ') || 'no hosts'}, but the request was for ${want.split(',').join(', ')}. Aim it again.`); }
    }
    if (l.kind === 'adhoc' || l.kind === 'playbook') ok = ok && !failed;
    if (l.kind === 'playbook' && l.requireCheck && !this.check) { ok = false; if (met) this.say('The goals are met, but this request asked you not to change anything. Reset the hosts, turn on Check and run again.'); }
    // A dry run must still show what the request asks about: the hosts it reports as changed are the ones the
    // level's own answer reports in check mode (an empty play changes nothing too, but answers nothing).
    if (l.kind === 'playbook' && l.requireCheck && this.check && ok) {
      const changedOn = (rr: RunResult) => [...new Set(rr.events.filter((e) => e.kind === 'result' && e.status === 'changed').map((e) => e.host))].sort().join(', ');
      const want = changedOn(runLevelPlaybook(l, l.solution, startHosts(l), true)), got = changedOn(r);
      if (want !== got) { ok = false; this.say(`Check mode changed nothing, good, but it reported ${got ? `changes on ${got}` : 'no changes at all'}. The request wants to see what the real task would change (${want}): keep that task in the play.`); }
    }
    if (l.kind === 'playbook' && l.requireIdempotent && ok) {
      const again = runPlaybook(this.pb, this.hosts, { files: l.files, templates: l.templates, groupVars: l.groupVarChoices ? this.gv : l.groupVars, roles: l.roles });
      const ch = again.events.filter((e) => e.kind === 'result' && e.status === 'changed');
      if (ch.length) { ok = false; this.say(`It works, but run it again and "${ch[0].task}" changes things again. The request needs a playbook that is safe to run twice: pick a module that checks first.`); }
    }
    if (failed || !jobOk) this.failedRuns++;
    if (!ok && !failed && !met && this.runs > 0) {
      const miss = this.lastChecks.filter((c) => !c.ok);
      if (miss.length) this.say(`Not done yet: ${[...new Set(miss.map((c) => `${c.host}: ${c.text}`))].slice(0, 3).join('; ')}.`);
    }
    if (failed) sfx.failed();
    void before;
    this.coachEvent('run');
    if (ok) setTimeout(() => this.finish(), this.skip ? 100 : 700);
  }

  /** Compares each bet with the lantern the run lit, and pays out. */
  private settleBets(r: RunResult) {
    const names = Object.keys(this.bets);
    if (!names.length) return;
    let right = 0;
    const lines: string[] = [];
    for (const n of names) {
      const got = lanternOf(r.events, n);
      if (got === this.bets[n]) right++;
      else lines.push(`${n}: you said ${BET_WORD[this.bets[n]]}, it was ${BET_WORD[got]}`);
    }
    const coins = right * 2;
    if (coins) { store.addCoins(coins); this.paintCoins(); }
    this.log([h('span', { class: right === names.length ? 'st-ok' : 'st-changed' }, `\nBets: ${right} of ${names.length} right${coins ? ` (+${coins} coins)` : ''}.`)], ...lines.map((x) => [h('span', { class: 'dim' }, `  ${x}`)]));
    (right === names.length ? sfx.right : sfx.tick)();
    this.bets = {};
    this.renderLabels();
  }

  private async finish() {
    if (this.done) return;
    this.done = true;
    const l = this.l;
    if (l.after && !(await this.askAfter(l.after))) { this.done = false; return; }
    const crit: [string, boolean][] = [['Request done', true]];
    if (l.kind === 'playbook') {
      const tasks = this.pb.reduce((n, p) => n + p.tasks.length, 0);
      let clean = tasks <= l.par;
      if (!l.requireCheck) { const again = runPlaybook(this.pb, this.hosts, { files: l.files, templates: l.templates, groupVars: l.groupVarChoices ? this.gv : l.groupVars, roles: l.roles }); clean = clean && !again.events.some((e) => e.kind === 'result' && (e.status === 'changed' || e.status === 'failed')); }
      crit.push([l.requireCheck ? `${l.par} task${l.par > 1 ? 's' : ''} or fewer` : `Idempotent, in ${l.par} task${l.par === 1 ? '' : 's'} or fewer`, clean]);
    } else if (l.kind === 'workflow') crit.push(['Right within three runs', this.runs <= 3]);
    else { const allowed = l.kind === 'adhoc' && l.plannedFail ? 1 : 0; crit.push([allowed ? 'At most the one planned failure' : 'No failed runs', this.failedRuns <= allowed]); }
    crit.push(['No hints', this.hintsUsed === 0]);
    const stars = crit.filter((c) => c[1]).length;
    sfx.win();
    this.env.won(stars, crit);
  }

  private askAfter(qn: Question): Promise<boolean> {
    return new Promise((res) => {
      const box = h('div', { class: 'quiz one' }, h('div', { class: 'kicker' }, 'One question before you close the request'), h('h3', {}, qn.q), qn.yaml ? this.code(qn.yaml) : null);
      const fb = h('p', { class: 'feedback', 'aria-live': 'polite' });
      const choices = h('div', { class: 'choices' }, ...qn.choices.map((c, i) => h('button', { class: 'btn choice', 'data-choice': String(i), onclick: (e: Event) => {
        if (i === qn.answer) { sfx.right(); (e.target as HTMLElement).classList.add('right'); fb.textContent = `Right. ${qn.why}`; setTimeout(() => { close(); res(true); }, store.motion ? 1400 : 300); }
        else { sfx.wrong(); (e.target as HTMLElement).classList.add('wrong'); (e.target as HTMLButtonElement).disabled = true; fb.textContent = 'Not quite. Look at the output and the hosts again, then try another answer.'; }
      } }, c)));
      box.append(choices, fb);
      const close = this.modal(box, null);
    });
  }

  // ------------------------------------------------------------------ hints and coach
  hint() {
    if (this.env.final) return;
    const l = this.l;
    const own = l.hints ?? [];
    let text: string;
    if (this.hintAt < own.length) text = own[this.hintAt];
    else text = this.computedHint();
    this.hintAt++;
    this.hintsUsed++;
    this.say(`Hint: ${text}`);
  }
  private computedHint(): string {
    const l = this.l;
    switch (l.kind) {
      case 'inventory': { const wrong = this.hosts.find((x) => (l.solution[x.name] ?? []).slice().sort().join() !== [...x.groups].sort().join()); if (wrong) return `${wrong.name} belongs in ${(l.solution[wrong.name] ?? []).join(' and ') || 'no group'}.`; return l.aim ? `Aim the light at ${l.ping}, then press Ping.` : 'Every host is placed. Press Ping.'; }
      case 'adhoc': return `Work on ${l.solution.pattern}, with ${fqcn(l.solution.task.module)} ${Object.entries(l.solution.task.args).map(([k, v]) => `${k}=${v}`).join(' ')}${l.solution.task.become ? ' and become on' : ''}.`;
      case 'playbook': { const s = l.solution; return `One answer: ${s.map((p, i) => `${s.length > 1 ? `play ${i + 1} on ${p.hosts}: ` : ''}${[...(p.roles ?? []).map((r) => `role ${r}`), ...p.tasks.map((t) => `${autoName(t)}${t.when ? ' (with a when)' : ''}${t.loop ? ' (with a loop)' : ''}${t.notify ? ` (notify ${t.notify})` : ''}`)].join(', then ') || 'no tasks'}${p.handlers?.length ? `; handler: ${p.handlers.map((x) => x.name ?? autoName(x)).join(', ')}` : ''}`).join('. ')}.`; }
      case 'template': { const f = (Object.keys(l.solution) as (keyof JobTemplate)[]).find((k) => JSON.stringify(this.jt[k]) !== JSON.stringify(l.solution[k])); return f ? `Look at ${SOCKET_NAME[f] ?? f}: try ${f === 'survey' ? `the variable name ${l.solution.survey?.[0].variable}` : String(l.solution[f])}.` : 'Everything looks right. Launch it.'; }
      case 'workflow': { const miss = l.solution.find((s) => !this.links.some((k) => k.from === s.from && k.to === s.to && k.type === s.type)); if (miss) return `Link "${this.nodeLabel(miss.from)}" to "${this.nodeLabel(miss.to)}" with ${LINK_WORDS[miss.type]}.`; const extra = this.links.find((k) => !l.solution.some((s) => s.from === k.from && s.to === k.to)); if (extra) return `Remove the link from "${this.nodeLabel(extra.from)}" to "${this.nodeLabel(extra.to)}".`; const cv = Object.entries(l.solutionConvergence ?? {}).find(([id, v]) => this.conv[id] !== v); return cv ? `Set "${this.nodeLabel(cv[0])}" to ${cv[1] === 'all' ? 'All' : 'Any'}.` : 'Run it.'; }
    }
  }

  private say(text: string) {
    const box = $('.hintbox', this.el); if (!box) return;
    clear(box); box.append(h('p', {}, ...this.withTerms(text)));
  }

  private renderCoach() {
    $('.coach', this.el)?.remove();
    $('.spot', this.el)?.remove();
    for (const x of this.el.querySelectorAll('.pulse')) x.classList.remove('pulse');
    const step = this.coach[this.coachAt];
    if (!step) return;
    const box = h('div', { class: 'coach beam-bubble', role: 'status' },
      h('div', { class: 'coach-step' }, h('span', { class: 'beam-face', 'aria-hidden': 'true' }, '◉'), h('strong', {}, 'Beam'), h('span', { class: 'dim small' }, ` · ${this.coachAt + 1} of ${this.coach.length}`)),
      h('p', {}, ...this.withTerms(step.text)),
      step.expect === 'next' || !step.expect ? h('button', { class: 'btn primary', onclick: () => this.advanceCoach() }, 'Next') : h('button', { class: 'btn tiny ghost', onclick: () => { this.coach = []; this.renderCoach(); } }, 'Hide the guide'));
    this.el.append(box);
    if (step.target) this.pulse(step.target);
  }
  private pulse(target: string) {
    const t = `[data-target="${target}"]`;
    const el = this.el.querySelector(t) ?? (target.startsWith('host:') ? this.el.querySelector(`[data-anchor="${target}"]`) : null);
    el?.classList.add('pulse');
    if (target === 'tray') this.builder.querySelector('.card:not([disabled])')?.classList.add('pulse');
    if (target === 'log' || target === 'report') this.consoleEl.classList.add('pulse');
    if (target === 'flip' && !el) $('.flip', this.el)?.classList.add('pulse');
  }
  private placeCoach() { /* the pulse classes follow their elements; nothing to move */ }
  private advanceCoach() { this.coachAt++; sfx.tick(); this.renderCoach(); }
  private coachEvent(kind: CoachStep['expect']) {
    const step = this.coach[this.coachAt];
    if (!step || step.expect !== kind) return;
    if (kind === 'assign' && this.coach[this.coachAt + 1]?.expect !== 'assign' && (this.written ? this.written.size < this.hosts.length : this.hosts.some((x) => !x.groups.length))) return;
    this.advanceCoach();
  }

  // ------------------------------------------------------------------ small UI
  private toast(text: string) {
    $('.toast')?.remove();
    const t = h('div', { class: 'toast', role: 'status' }, text);
    document.body.append(t);
    setTimeout(() => t.remove(), 3200);
  }

  /** A dialog over the level. Returns a function that closes it. */
  private modal(content: HTMLElement, closeLabel: string | null, onClose?: () => void): () => void {
    const prev = document.activeElement as HTMLElement | null;
    const veil = h('div', { class: 'veil' }, h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' }, content, closeLabel ? h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { close(); onClose?.(); } }, closeLabel)) : null));
    const close = () => { veil.remove(); prev?.focus?.(); };
    veil.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeLabel) { e.stopPropagation(); close(); onClose?.(); } });
    this.el.append(veil);
    (veil.querySelector('button') as HTMLElement | null)?.focus();
    return close;
  }

  /** Keys while a ticket is open. Returns true when it used the key. */
  key(e: KeyboardEvent): boolean {
    if ($('.veil', this.el)) return false;
    const typing = e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement;
    if (e.key === 'Escape') { if (this.busy) { this.skipRun(); return true; } if (this.linkFrom) { this.linkFrom = null; this.renderBoard(); return true; } if (this.selectedHost) { this.selectedHost = null; this.renderLabels(); return true; } return false; }
    if (typing) return false;
    const btnFocused = e.target instanceof HTMLButtonElement;
    if ((e.key === ' ' && !btnFocused) || e.key === 'r' || e.key === 'R') { e.preventDefault(); void this.go(); return true; }
    if (e.key === 'h' || e.key === 'H') { this.hint(); return true; }
    if ((e.key === 'z' || e.key === 'Z') && this.l.kind === 'playbook') { this.undo(); return true; }
    if ((e.key === 'f' || e.key === 'F') && this.l.kind !== 'workflow') { this.flip(); return true; }
    if (this.l.kind === 'inventory' && /^[1-9]$/.test(e.key) && this.selectedHost) { const g = this.l.groups[+e.key - 1]; if (g) { this.assign(this.selectedHost, g); return true; } }
    if (this.l.kind === 'inventory' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { const i = this.hosts.findIndex((x) => x.name === this.selectedHost); const n = this.hosts[Math.max(0, Math.min(this.hosts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) { this.selectedHost = n.name; this.renderLabels(); this.renderBuilder(); this.env.island.aimBeam(n.name, 700); } return true; }
    return false;
  }

  /** For tests: what the level is doing right now. */
  state() {
    return { id: this.l.id, kind: this.l.kind, busy: this.busy, done: this.done, runs: this.runs, coach: this.coach[this.coachAt] ?? null, coachAt: this.coachAt,
      pb: this.pb, links: this.links, jt: this.jt, pattern: this.pattern, aim: this.aimAt, written: this.written ? [...this.written] : null, bets: { ...this.bets }, log: this.logOpen(), groups: Object.fromEntries(this.hosts.map((x) => [x.name, [...x.groups]])), goals: this.lastChecks.map((c) => ({ host: c.host, ok: c.ok })) };
  }
  /** For tests and the hint: the level's own answer, applied through the same state the UI edits. */
  applySolution() {
    const l = this.l;
    if (l.kind === 'inventory') {
      if (this.written) this.written = new Set(this.hosts.map((x) => x.name));
      for (const x of this.hosts) x.groups = [...(l.solution[x.name] ?? [])];
      const want = resolvePattern(l.ping, this.hosts).map((x) => x.name).sort().join();
      this.aimAt = l.aim ? l.aim.find((a) => resolvePattern(a, this.hosts).map((x) => x.name).sort().join() === want) ?? l.ping : l.ping;
      this.paintIsland(); this.renderLabels();
    }
    else if (l.kind === 'adhoc') { this.pattern = l.solution.pattern; this.adhocCard = Math.max(0, l.cards.findIndex((c) => c.module === l.solution.task.module)); this.adhocTask = { ...l.solution.task, args: { ...l.solution.task.args } }; }
    else if (l.kind === 'playbook') { this.pb = clonePb(l.solution); const all = [...l.cards, ...(l.handlerCards ?? [])]; for (const p of this.pb) for (const t of [...p.tasks, ...(p.handlers ?? [])]) this.cardOf.set(t.id, all.find((c) => c.module === t.module) ?? this.fixedCard(t)); if (l.groupVarChoices && l.groupVars) this.gv = JSON.parse(JSON.stringify(l.groupVars)); if (l.requireCheck) this.check = true; this.hosts = startHosts(l); }
    else if (l.kind === 'template') this.jt = JSON.parse(JSON.stringify(l.solution)) as JobTemplate;
    else { this.links = l.solution.map((x) => ({ ...x })); for (const [k, v] of Object.entries(l.solutionConvergence ?? {})) this.conv[k] = v; }
    this.coach = [];
    this.render();
  }

  destroy() {
    this.el.remove();
    $('.linkmenu')?.remove();
    this.env.island.onDrop = null; this.env.island.onPick = null; this.env.island.dragHosts = false;
    const f = this.env.island.fest; f.crowd = 0; f.serves = null; f.onCoin = null; f.clearVisitors(); f.setPedestal(false);
    this.env.island.setOverlay(null);
  }
}
