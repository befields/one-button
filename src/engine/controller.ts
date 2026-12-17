// Automation controller, simulated: the objects a job template is made of, launching it as a job,
// and workflows that chain job templates with On success / On failure / Always links.
import type { HostState, Playbook } from './model.ts';
import { type RunResult, runPlaybook } from './run.ts';

export interface Project { name: string; repo: string; playbooks: Record<string, Playbook>; files?: Record<string, string>; templates?: Record<string, string> }
export interface Inventory { name: string; hosts: string[]; groupVars?: Record<string, Record<string, string>> }
export interface Credential { name: string; kind: 'Machine' | 'Source Control' | 'Cloud'; /** Inventories whose hosts accept this login. */ opens: string[] }
export interface ExecEnv { name: string; modules: string[] }
export interface SurveyQ { variable: string; question: string; type: 'text' | 'multiplechoice'; choices?: string[]; default?: string }

export interface JobTemplate {
  name: string;
  jobType: 'Run' | 'Check';
  inventory?: string;
  project?: string;
  playbook?: string;
  credential?: string;
  ee?: string;
  limit?: string;
  extraVars?: Record<string, string>;
  survey?: SurveyQ[];
}

export interface Org {
  projects: Project[];
  inventories: Inventory[];
  credentials: Credential[];
  ees: ExecEnv[];
  templates: JobTemplate[];
}

export type JobStatus = 'successful' | 'failed';
export interface Job { template: string; status: JobStatus; run?: RunResult; problem?: string }

/** What is still missing before the template can be saved (the controller asks for these). */
export function missingFields(jt: JobTemplate): string[] {
  const m: string[] = [];
  if (!jt.inventory) m.push('Inventory');
  if (!jt.project) m.push('Project');
  if (!jt.playbook) m.push('Playbook');
  if (!jt.ee) m.push('Execution environment');
  return m;
}

/** Launches a job template: runs its project's playbook on its inventory with its credential. */
export function launch(jt: JobTemplate, org: Org, allHosts: HostState[], answers: Record<string, string> = {}): Job {
  const missing = missingFields(jt);
  if (missing.length) return { template: jt.name, status: 'failed', problem: `Missing: ${missing.join(', ')}` };
  const proj = org.projects.find((p) => p.name === jt.project)!;
  const inv = org.inventories.find((i) => i.name === jt.inventory)!;
  const pb = proj.playbooks[jt.playbook!];
  if (!pb) return { template: jt.name, status: 'failed', problem: `${jt.playbook} is not in project ${proj.name}` };
  const cred = org.credentials.find((c) => c.name === jt.credential);
  const ee = org.ees.find((e) => e.name === jt.ee);
  const hosts = allHosts.filter((h) => inv.hosts.includes(h.name));
  const limited = jt.limit ? hosts.filter((h) => h.name === jt.limit || h.groups.includes(jt.limit!)) : hosts;
  const run = runPlaybook(pb.map((p) => ({ ...p })), limited, {
    files: proj.files, templates: proj.templates, groupVars: inv.groupVars,
    extraVars: { ...jt.extraVars, ...answers }, check: jt.jobType === 'Check',
    canLogin: !!cred && cred.kind === 'Machine' && cred.opens.includes(inv.name),
    modules: ee?.modules,
  });
  const bad = Object.values(run.recap).some((r) => r.failed || r.unreachable) || run.events.some((e) => e.kind === 'noHosts');
  return { template: jt.name, status: bad ? 'failed' : 'successful', run };
}

// ------------------------------------------------------------------ workflows
export type LinkType = 'success' | 'failure' | 'always';
export interface WNode { id: string; kind: 'job' | 'approval' | 'sync'; label: string; template?: string; convergence?: 'any' | 'all' }
export interface WLink { from: string; to: string; type: LinkType }
export interface Workflow { nodes: WNode[]; links: WLink[] }

/** What happens in one imagined run: which jobs fail and what the approver says. */
export interface Scenario { name: string; fail?: string[]; deny?: string[] }
export type NodeResult = 'successful' | 'failed' | 'denied' | 'notRun';
export interface WorkflowRun { order: string[]; /** Which step each node ran in: nodes in the same step run at the same time. */ wave: Record<string, number>; result: Record<string, NodeResult>; status: JobStatus }

const satisfies = (type: LinkType, r: NodeResult) => r !== 'notRun' && (type === 'always' || (type === 'success' ? r === 'successful' : r === 'failed' || r === 'denied'));

/**
 * Runs a workflow for one scenario. A node with no parents starts first. A node runs when one of
 * its parent links is satisfied (convergence Any), or when every parent has finished and every
 * link into it is satisfied (convergence All). A node none of whose links can be satisfied does
 * not run.
 */
export function runWorkflow(wf: Workflow, sc: Scenario): WorkflowRun {
  const result: Record<string, NodeResult> = {};
  const order: string[] = [];
  const wave: Record<string, number> = {};
  let step = 0;
  const parents = (id: string) => wf.links.filter((l) => l.to === id);
  const finished = (id: string) => id in result;
  const runNode = (n: WNode) => {
    order.push(n.id); wave[n.id] = step;
    if (n.kind === 'approval') result[n.id] = sc.deny?.includes(n.id) ? 'denied' : 'successful';
    else result[n.id] = sc.fail?.includes(n.id) ? 'failed' : 'successful';
  };
  for (let guard = 0; guard < 200; guard++) {
    const ready = wf.nodes.filter((n) => !finished(n.id)).filter((n) => {
      const ins = parents(n.id);
      if (!ins.length) return true;
      if ((n.convergence ?? 'any') === 'all') return ins.every((l) => finished(l.from)) && ins.every((l) => satisfies(l.type, result[l.from]));
      return ins.some((l) => finished(l.from) && satisfies(l.type, result[l.from]));
    });
    if (!ready.length) break;
    for (const n of ready) runNode(n);
    step++;
  }
  for (const n of wf.nodes) result[n.id] ??= 'notRun';
  // The workflow fails when a node failed (or was denied) and no link handled it: no On failure or
  // Always link left that node to a node that ran.
  const unhandled = wf.nodes.some((n) => (result[n.id] === 'failed' || result[n.id] === 'denied')
    && !wf.links.some((l) => l.from === n.id && l.type !== 'success' && result[l.to] !== 'notRun'));
  return { order, wave, result, status: unhandled ? 'failed' : 'successful' };
}
