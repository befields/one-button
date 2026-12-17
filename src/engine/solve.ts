// Plays a level's answer through the engine: used by the build check and by the in-game hint.
import { makeHost, type HostState, type Playbook } from './model.ts';
import { runPlaybook, type RunResult } from './run.ts';
import { checkGoals, allMet } from './goals.ts';
import { resolvePattern } from './inventory.ts';
import { launch, runWorkflow, type Workflow } from './controller.ts';
import type { Level, PlaybookLevel, WorkflowLevel } from '../content/types.ts';

const RESULT_WORDS: Record<string, string> = { successful: 'ran and worked', failed: 'ran and failed', denied: 'was denied', notRun: 'did not run' };
/** What is wrong with one scenario's run, in plain words (empty: it ended right). */
export function scenarioProblems(l: WorkflowLevel, wf: Workflow, sc: WorkflowLevel['scenarios'][0]): string[] {
  const r = runWorkflow(wf, sc);
  const label = (id: string) => l.nodes.find((n) => n.id === id)?.label ?? id;
  const out: string[] = [];
  for (const [id, want] of Object.entries(sc.expect)) if (r.result[id] !== want) out.push(`"${label(id)}" ${RESULT_WORDS[r.result[id]]}; it should have ${want === 'notRun' ? 'not run' : want === 'successful' ? 'run' : RESULT_WORDS[want!]}`);
  for (const [a, b] of l.order ?? []) { const ia = r.wave[a], ib = r.wave[b]; if (ia !== undefined && ib !== undefined && ib <= ia) out.push(`"${label(b)}" ran before "${label(a)}" finished; link them so it waits`); }
  if (sc.status && r.status !== sc.status) out.push(`the workflow job ended ${r.status}; it should end ${sc.status}`);
  return out;
}

export function startHosts(l: Level): HostState[] { return 'hosts' in l ? l.hosts.map(makeHost) : []; }

/** What a host's lantern ends up as after a run: red (failed or unreachable), yellow (changed), green. */
export function lanternOf(events: { kind: string; host?: string; status?: string }[], host: string): 'green' | 'yellow' | 'red' {
  const st = events.filter((e) => e.kind === 'result' && e.host === host).map((e) => e.status);
  if (st.includes('failed') || st.includes('unreachable')) return 'red';
  return st.includes('changed') ? 'yellow' : 'green';
}

export function runLevelPlaybook(l: PlaybookLevel, pb: Playbook, hosts: HostState[], check = false): RunResult {
  return runPlaybook(pb, hosts, { files: l.files, templates: l.templates, groupVars: l.groupVars, roles: l.roles, check });
}

export interface Verdict { ok: boolean; why: string[] }

/** Does the level's own solution meet every goal (and every rule the ticket sets)? */
export function verifySolution(l: Level): Verdict {
  const why: string[] = [];
  if (l.kind === 'manual') return { ok: true, why };
  if (l.kind === 'drill') {
    for (const r of l.rounds) {
      if (r.answer < 0 || r.answer >= r.options.length) why.push(`drill answer out of range: ${r.ask}`);
      if (r.pattern) {
        // The right pattern must hit a different set of hosts than every wrong one.
        const hosts = startHosts(l);
        const key = (p: string) => resolvePattern(p, hosts).map((h) => h.name).sort().join();
        const right = key(r.options[r.answer]);
        r.options.forEach((o, i) => { if (i !== r.answer && key(o) === right) why.push(`drill "${r.ask}": "${o}" hits the same hosts as the answer`); });
      }
    }
    return { ok: !why.length, why };
  }
  if (l.kind === 'inventory') {
    const hosts = startHosts(l);
    for (const h of hosts) h.groups = [...(l.solution[h.name] ?? [])];
    const r = runPlaybook([{ name: 'ping', hosts: l.ping, gatherFacts: false, tasks: [{ id: 'p', module: 'ping', args: {} }] }], hosts);
    const c = checkGoals(l.goals, r.hosts);
    if (!allMet(c)) why.push(`goals not met: ${c.filter((x) => !x.ok).map((x) => `${x.host} ${x.text}`).join('; ')}`);
    if (l.aim && !l.aim.includes(l.ping)) why.push(`aim choices do not include the answer ${l.ping}`);
    if (l.aim) { const key = (p: string) => resolvePattern(p, hosts).map((h) => h.name).sort().join(); for (const a of l.aim) if (a !== l.ping && key(a) === key(l.ping)) why.push(`aim "${a}" hits the same hosts as ${l.ping}`); }
  } else if (l.kind === 'adhoc') {
    const r = runPlaybook([{ name: 'ad hoc', hosts: l.solution.pattern, gatherFacts: false, tasks: [l.solution.task] }], startHosts(l));
    const c = checkGoals(l.goals, r.hosts);
    if (!allMet(c)) why.push(`goals not met: ${c.filter((x) => !x.ok).map((x) => `${x.host} ${x.text}`).join('; ')}`);
    if (Object.values(r.recap).some((x) => x.failed)) why.push('the solution fails somewhere');
  } else if (l.kind === 'playbook') {
    const r = runLevelPlaybook(l, l.solution, startHosts(l), !!l.requireCheck);
    const c = checkGoals(l.goals, r.hosts);
    if (!allMet(c)) why.push(`goals not met: ${c.filter((x) => !x.ok).map((x) => `${x.host} ${x.text}`).join('; ')}`);
    if (Object.values(r.recap).some((x) => x.failed)) why.push('the solution fails somewhere');
    if (l.idempotent !== false && !l.requireCheck) {
      const r2 = runLevelPlaybook(l, l.solution, r.hosts);
      if (Object.values(r2.recap).some((x) => x.changed || x.failed)) why.push('second run is not all green');
      if (!allMet(checkGoals(l.goals, r2.hosts))) why.push('goals not met after the second run');
    }
    const n = l.solution.reduce((s, p) => s + p.tasks.length, 0);
    if (n > l.par) why.push(`solution has ${n} tasks, par is ${l.par}`);
  } else if (l.kind === 'template') {
    const job = launch(l.solution, { ...l.org, templates: [] }, startHosts(l), l.answers);
    if (job.status !== 'successful') why.push(`job ${job.status}: ${job.problem ?? ''}`);
    const c = checkGoals(l.goals, job.run?.hosts ?? []);
    if (!allMet(c)) why.push(`goals not met: ${c.filter((x) => !x.ok).map((x) => `${x.host} ${x.text}`).join('; ')}`);
  } else {
    const wf: Workflow = { nodes: l.nodes.map((n) => ({ ...n, convergence: l.solutionConvergence?.[n.id] ?? n.convergence })), links: l.solution };
    for (const sc of l.scenarios) why.push(...scenarioProblems(l, wf, sc).map((p) => `${sc.name}: ${p}`));
  }
  return { ok: !why.length, why };
}

/** The level's starting state must NOT already be solved (the ticket must ask for something). */
export function startIsUnsolved(l: Level): boolean {
  if (l.kind === 'manual' || l.kind === 'drill') return true;
  if (l.kind === 'workflow') {
    const wf: Workflow = { nodes: l.nodes, links: l.start };
    return l.scenarios.some((sc) => scenarioProblems(l, wf, sc).length > 0);
  }
  if (l.kind === 'template') {
    const job = launch(l.start, { ...l.org, templates: [] }, startHosts(l), l.answers);
    return job.status !== 'successful' || !allMet(checkGoals(l.goals, job.run?.hosts ?? []));
  }
  if (l.kind === 'playbook' && l.start) {
    const r = runLevelPlaybook(l, l.start, startHosts(l), !!l.requireCheck);
    const fails = Object.values(r.recap).some((x) => x.failed);
    if (l.requireCheck) return true; // the start must be run in check mode: the switch is the lesson
    if (l.requireIdempotent) { const r2 = runLevelPlaybook(l, l.start, r.hosts); if (Object.values(r2.recap).some((x) => x.changed)) return true; }
    return fails || !allMet(checkGoals(l.goals, r.hosts));
  }
  return !allMet(checkGoals(l.goals, startHosts(l)));
}
