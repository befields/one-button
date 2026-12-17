// Runs a playbook against the simulated hosts the way ansible-playbook does for what the game
// teaches: the linear strategy (each task on every host before the next task), facts first,
// failed and unreachable hosts dropped from the rest of the play, handlers at the end of the
// play, once per host, in the order they are listed. Results carry the real messages.
import { type HostState, type Play, type Playbook, type Role, type Status, type Task, cloneHost, fqcn, PACKAGE_SERVICE, serviceExists } from './model.ts';
import { groupNames, resolvePattern } from './inventory.ts';
import { MSG } from './messages.ts';

export interface RunEvent {
  kind: 'play' | 'task' | 'result' | 'recap' | 'noHosts';
  play?: string;
  task?: string;
  /** Index of the task in its play, or -1 for Gathering Facts; handlers are 1000+. */
  index?: number;
  host?: string;
  status?: Status;
  msg?: string;
  items?: { item: string; status: Status }[];
}
export interface Recap { ok: number; changed: number; unreachable: number; failed: number; skipped: number; rescued: number; ignored: number }
export interface RunResult {
  events: RunEvent[];
  recap: Record<string, Recap>;
  hosts: HostState[];
  /** A problem with the playbook itself, before any host was touched (like an undefined group). */
  error?: string;
}

export interface RunContext {
  /** Text of files in the project's files/ folder, for copy with src. */
  files?: Record<string, string>;
  /** Text of templates (Jinja2) in templates/, for the template module. */
  templates?: Record<string, string>;
  /** group_vars: variables for every host in a group. `all` applies to every host. */
  groupVars?: Record<string, Record<string, string>>;
  /** Extra variables (-e, or a survey): the highest precedence of all. */
  extraVars?: Record<string, string>;
  /** Check mode (--check): report what would change, change nothing. */
  check?: boolean;
  /** The SSH login works (false: the controller has no machine credential for these hosts). */
  canLogin?: boolean;
  /** Modules this execution environment can find; anything else fails to resolve. */
  modules?: string[];
  /** Roles the project has (roles/<name>/tasks/main.yml and handlers/main.yml). */
  roles?: Record<string, Role>;
}

const REMOTE_USER = 'ansible';
const writable = (path: string) => path.startsWith(`/home/${REMOTE_USER}`) || path.startsWith('/tmp');
const dirOf = (p: string) => { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };

// ------------------------------------------------------------------ variables and templating
export function hostVars(h: HostState, play: Play | null, ctx: RunContext, item?: string): Record<string, string> {
  const v: Record<string, string> = {};
  // Lowest to highest, for the sources the game uses: group_vars/all, group_vars/<group>,
  // host_vars, play vars, extra vars. (Ansible's full list has more steps in between.)
  Object.assign(v, ctx.groupVars?.all ?? {});
  for (const g of groupNames(h)) Object.assign(v, ctx.groupVars?.[g] ?? {});
  Object.assign(v, h.vars);
  Object.assign(v, play?.vars ?? {});
  Object.assign(v, ctx.extraVars ?? {});
  v.inventory_hostname = h.name;
  if (item !== undefined) v.item = item;
  return v;
}
const FACTS = (h: HostState): Record<string, string> => ({ os_family: h.os, distribution: h.os === 'RedHat' ? 'RedHat' : 'Ubuntu', hostname: h.name });

class Undefined extends Error { varName: string; constructor(v: string) { super(v); this.varName = v; } }

function lookup(expr: string, vars: Record<string, string>, h: HostState): string {
  const e = expr.trim();
  const fact = /^ansible_facts\[['"](\w+)['"]\]$/.exec(e) ?? /^ansible_facts\.(\w+)$/.exec(e);
  if (fact) { const f = FACTS(h)[fact[1]]; if (f === undefined) throw new Undefined(`ansible_facts['${fact[1]}']`); return f; }
  if (!(e in vars)) throw new Undefined(e);
  return vars[e];
}
export function template(text: string, vars: Record<string, string>, h: HostState): string {
  return text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, e: string) => lookup(e, vars, h));
}

/** Evaluates the `when:` forms the game uses: a == "x", a != "x", "g" in group_names, a, not a. */
export function evalWhen(cond: string, vars: Record<string, string>, h: HostState): boolean {
  const c = cond.trim();
  let m = /^(.+?)\s*(==|!=)\s*["'](.*)["']$/.exec(c);
  if (m) { const l = lookup(m[1], vars, h); return m[2] === '==' ? l === m[3] : l !== m[3]; }
  m = /^["'](.+)["']\s+(not in|in)\s+group_names$/.exec(c);
  if (m) { const inG = groupNames(h).includes(m[1]); return m[2] === 'in' ? inG : !inG; }
  m = /^not\s+(\w+)$/.exec(c);
  if (m) return !truthy(lookup(m[1], vars, h));
  return truthy(lookup(c, vars, h));
}
const truthy = (s: string) => !['', 'false', 'False', 'no', '0'].includes(s);

// ------------------------------------------------------------------ modules
interface ModResult { status: 'ok' | 'changed' | 'failed'; msg?: string }

function runModule(task: Task, args: Record<string, string>, h: HostState, become: boolean, ctx: RunContext): ModResult {
  const a = args;
  switch (task.module) {
    case 'ping': h.pinged = true; return { status: 'ok', msg: '"ping": "pong"' };
    case 'debug': return { status: 'ok', msg: `"msg": "${a.msg ?? 'Hello world!'}"` };
    case 'command': return { status: 'changed', msg: `"cmd": "${a.cmd}"` };
    case 'dnf': {
      if (h.os === 'Debian') return { status: 'failed', msg: MSG.dnfMissing };
      if (!become) return { status: 'failed', msg: MSG.dnfRoot };
      const names = (a.name ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const known = new Set([...Object.keys(PACKAGE_SERVICE), 'git', 'vim', 'tmux', 'python3', 'openssh-server', 'cowsay', 'htop', 'tree']);
      const missing = names.filter((n) => !known.has(n));
      if (missing.length) return { status: 'failed', msg: MSG.noPackage(missing[0]) };
      const state = a.state ?? 'present';
      let changed = false;
      for (const n of names) {
        if ((state === 'present' || state === 'installed' || state === 'latest') && !h.packages.has(n)) { h.packages.add(n); changed = true; }
        if ((state === 'absent' || state === 'removed') && h.packages.has(n)) {
          h.packages.delete(n); changed = true;
          const svc = PACKAGE_SERVICE[n]; if (svc) h.services.delete(svc);
        }
      }
      return { status: changed ? 'changed' : 'ok' };
    }
    case 'service': {
      const name = a.name ?? '';
      if (!serviceExists(h, name)) return { status: 'failed', msg: MSG.noService(name) };
      if (!become) return { status: 'failed', msg: MSG.serviceRoot(name) };
      const s = h.services.get(name) ?? { running: false, enabled: false };
      let changed = false;
      if (a.state === 'started' && !s.running) { s.running = true; changed = true; }
      if (a.state === 'stopped' && s.running) { s.running = false; changed = true; }
      if (a.state === 'restarted' || a.state === 'reloaded') { s.running = true; changed = true; h.restarts[name] = (h.restarts[name] ?? 0) + 1; }
      if (a.enabled !== undefined) { const want = truthy(a.enabled); if (s.enabled !== want) { s.enabled = want; changed = true; } }
      h.services.set(name, s);
      return { status: changed ? 'changed' : 'ok' };
    }
    case 'copy':
    case 'template': {
      const dest = a.dest ?? '';
      let content: string;
      if (task.module === 'template') {
        const src = ctx.templates?.[a.src ?? ''];
        if (src === undefined) return { status: 'failed', msg: MSG.noTemplate(a.src ?? '') };
        content = template(src, hostVars(h, null, ctx), h); // vars are re-applied by the caller's play; see runTask
      } else if (a.src !== undefined) {
        const src = ctx.files?.[a.src];
        if (src === undefined) return { status: 'failed', msg: MSG.noSrc(a.src) };
        content = src;
      } else content = a.content ?? '';
      if (!h.dirs.has(dirOf(dest))) return { status: 'failed', msg: MSG.noDestDir(dirOf(dest)) };
      if (!become && !writable(dest)) return { status: 'failed', msg: MSG.notWritable(dirOf(dest)) };
      const cur = h.files.get(dest);
      if (cur && cur.content === content && (a.mode === undefined || cur.mode === a.mode)) return { status: 'ok' };
      h.files.set(dest, { content, mode: a.mode ?? cur?.mode, owner: a.owner ?? cur?.owner });
      return { status: 'changed' };
    }
    case 'lineinfile': {
      const path = a.path ?? '';
      const cur = h.files.get(path);
      if (!cur) return { status: 'failed', msg: MSG.noLineFile(path) };
      if (!become && !writable(path)) return { status: 'failed', msg: MSG.notWritable(dirOf(path)) };
      const lines = cur.content.split('\n');
      if (lines.includes(a.line ?? '')) return { status: 'ok' };
      const rx = a.regexp ? new RegExp(a.regexp) : null;
      const i = rx ? lines.findIndex((l) => rx.test(l)) : -1;
      if (i >= 0) lines[i] = a.line ?? ''; else lines.push(a.line ?? '');
      cur.content = lines.filter((l, k) => l !== '' || k < lines.length - 1).join('\n');
      return { status: 'changed' };
    }
    case 'file': {
      const path = a.path ?? '';
      const state = a.state ?? 'file';
      if (!become && !writable(path)) return { status: 'failed', msg: MSG.fileRoot(path) };
      if (state === 'directory') {
        if (h.dirs.has(path)) return { status: 'ok' };
        // Like `mkdir -p`: parent folders are made too.
        let p = path; while (p && p !== '/') { h.dirs.add(p); p = dirOf(p); }
        return { status: 'changed' };
      }
      if (state === 'absent') {
        if (h.files.delete(path)) return { status: 'changed' };
        if (h.dirs.has(path)) { h.dirs.delete(path); for (const f of [...h.files.keys()]) if (f.startsWith(`${path}/`)) h.files.delete(f); return { status: 'changed' }; }
        return { status: 'ok' };
      }
      if (state === 'touch') {
        if (!h.dirs.has(dirOf(path))) return { status: 'failed', msg: MSG.touchNoDir(path) };
        if (!h.files.has(path)) h.files.set(path, { content: '' });
        return { status: 'changed' }; // touch updates the time stamp every run
      }
      return { status: h.files.has(path) ? 'ok' : 'failed', msg: h.files.has(path) ? undefined : MSG.fileMissing(path) };
    }
    case 'firewalld': {
      if (!h.packages.has('firewalld') || !h.services.get('firewalld')?.running) return { status: 'failed', msg: MSG.noFirewalld };
      if (!become) return { status: 'failed', msg: MSG.firewalldRoot };
      const svc = a.service ?? '';
      const want = (a.state ?? 'enabled') === 'enabled';
      if (h.firewall.has(svc) === want) return { status: 'ok' };
      if (want) h.firewall.add(svc); else h.firewall.delete(svc);
      return { status: 'changed' };
    }
    case 'user': {
      if (!become) return { status: 'failed', msg: MSG.userRoot };
      const name = a.name ?? '';
      const state = a.state ?? 'present';
      if (state === 'absent') return { status: h.users.delete(name) ? 'changed' : 'ok' };
      const want = (a.groups ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const cur = h.users.get(name);
      if (!cur) { h.users.set(name, { groups: want }); return { status: 'changed' }; }
      const next = a.append === 'true' ? [...new Set([...cur.groups, ...want])] : want.length ? want : cur.groups;
      if (next.join() === cur.groups.join()) return { status: 'ok' };
      cur.groups = next; return { status: 'changed' };
    }
  }
}

// ------------------------------------------------------------------ the run
const blank = (): Recap => ({ ok: 0, changed: 0, unreachable: 0, failed: 0, skipped: 0, rescued: 0, ignored: 0 });

export function taskLabel(t: Task): string {
  return t.name?.trim() || fqcn(t.module);
}

function runTask(t: Task, h: HostState, play: Play, ctx: RunContext): { status: Status; msg?: string; items?: { item: string; status: Status }[] } {
  if (ctx.modules && !ctx.modules.includes(fqcn(t.module))) return { status: 'failed', msg: MSG.noModule(fqcn(t.module)) };
  const items = t.loop ?? [undefined];
  const out: { item: string; status: Status }[] = [];
  let worst: Status = 'ok'; let msg: string | undefined;
  for (const it of items) {
    const vars = hostVars(h, play, ctx, it);
    try {
      if (t.when && !evalWhen(t.when, vars, h)) { out.push({ item: it ?? '', status: 'skipped' }); continue; }
      const args: Record<string, string> = {};
      for (const [k, v] of Object.entries(t.args)) args[k] = template(v, vars, h);
      const tctx: RunContext = t.module === 'template' ? { ...ctx, groupVars: { ...ctx.groupVars, all: { ...ctx.groupVars?.all, ...vars } } } : ctx;
      const r = runModule(t, args, h, !!(t.become ?? play.become), tctx);
      out.push({ item: it ?? '', status: r.status });
      if (r.msg) msg = r.msg;
      if (r.status === 'failed') { worst = 'failed'; break; }
      if (r.status === 'changed') worst = 'changed';
    } catch (e) {
      if (e instanceof Undefined) return { status: 'failed', msg: MSG.undefinedVar(e.varName) };
      throw e;
    }
  }
  if (out.length && out.every((o) => o.status === 'skipped')) worst = 'skipped';
  return { status: worst, msg, items: t.loop ? out : undefined };
}

export function runPlaybook(pb: Playbook, start: HostState[], ctx: RunContext = {}): RunResult {
  const hosts = start.map(cloneHost);
  const events: RunEvent[] = [];
  const recap: Record<string, Recap> = {};
  for (const p0 of pb) {
    // Roles first: their tasks run before the play's own tasks, their handlers join the play's.
    const rs = (p0.roles ?? []).map((n) => ctx.roles?.[n]).filter((x): x is Role => !!x);
    const play: Play = rs.length ? { ...p0, tasks: [...rs.flatMap((x) => x.tasks), ...p0.tasks], handlers: [...rs.flatMap((x) => x.handlers ?? []), ...(p0.handlers ?? [])] } : p0;
    const targets = resolvePattern(play.hosts, hosts);
    events.push({ kind: 'play', play: play.name || play.hosts });
    for (const h of targets) recap[h.name] ??= blank();
    if (!targets.length) { events.push({ kind: 'noHosts', play: play.name, msg: MSG.noHosts(play.hosts) }); continue; }
    let alive = [...targets];
    const notified = new Map<string, Set<string>>();
    const result = (index: number, task: string, h: HostState, status: Status, msg?: string, items?: { item: string; status: Status }[]) => {
      events.push({ kind: 'result', index, task, host: h.name, status, msg, items });
      recap[h.name][status === 'unreachable' ? 'unreachable' : status]++;
    };
    // The first task that reaches a host opens the connection: a host that is off, or a login that
    // fails, shows up there as unreachable and takes no further part.
    const reach = (index: number, task: string, h: HostState) => {
      if (!h.down && ctx.canLogin !== false) return true;
      result(index, task, h, 'unreachable', h.down ? MSG.unreachable(h.name) : MSG.denied(h.name));
      alive = alive.filter((x) => x !== h);
      return false;
    };
    if (play.gatherFacts !== false) {
      events.push({ kind: 'task', index: -1, task: 'Gathering Facts' });
      for (const h of [...alive]) if (reach(-1, 'Gathering Facts', h)) result(-1, 'Gathering Facts', h, 'ok');
    }
    play.tasks.forEach((t, i) => {
      const label = taskLabel(t);
      events.push({ kind: 'task', index: i, task: label });
      for (const h of [...alive]) {
        if (!reach(i, label, h)) continue;
        const sim = ctx.check ? cloneHost(h) : h;
        const r = runTask(t, sim, play, ctx);
        result(i, label, h, r.status, r.msg, r.items);
        if (r.status === 'failed') alive = alive.filter((x) => x !== h);
        if (r.status === 'changed' && t.notify) { const s = notified.get(t.notify) ?? new Set(); s.add(h.name); notified.set(t.notify, s); }
      }
    });
    // Handlers: in the order listed under handlers:, once per notified host, skipping failed hosts.
    (play.handlers ?? []).forEach((hd, j) => {
      const who = notified.get(taskLabel(hd));
      if (!who?.size) return;
      const label = taskLabel(hd);
      events.push({ kind: 'task', index: 1000 + j, task: `RUNNING HANDLER [${label}]` });
      for (const h of alive.filter((x) => who.has(x.name))) {
        const sim = ctx.check ? cloneHost(h) : h;
        const r = runTask(hd, sim, play, ctx);
        result(1000 + j, label, h, r.status, r.msg, r.items);
        if (r.status === 'failed') alive = alive.filter((x) => x !== h);
      }
    });
  }
  events.push({ kind: 'recap' });
  return { events, recap, hosts };
}

/** The PLAY RECAP lines exactly as ansible-playbook prints them. */
export function recapLines(recap: Record<string, Recap>): string[] {
  const names = Object.keys(recap);
  const w = Math.max(...names.map((n) => n.length), 0) + 1;
  return names.map((n) => {
    const r = recap[n];
    return `${n.padEnd(w)}: ok=${r.ok.toString().padEnd(4)} changed=${r.changed.toString().padEnd(4)} unreachable=${r.unreachable.toString().padEnd(4)} failed=${r.failed.toString().padEnd(4)} skipped=${r.skipped.toString().padEnd(4)} rescued=${r.rescued.toString().padEnd(4)} ignored=${r.ignored}`;
  });
}
