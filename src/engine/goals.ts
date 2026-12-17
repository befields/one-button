// Checks a ticket's goals against the hosts after a run, host by host, so the island can show
// which host is done and which is not.
import type { HostState } from './model.ts';
import { resolvePattern } from './inventory.ts';
import type { Goal } from '../content/types.ts';

export interface GoalCheck { goal: Goal; host: string; ok: boolean; text: string }

export function goalText(g: Goal): string {
  switch (g.kind) {
    case 'pkg': return g.present === false ? `${g.name} not installed` : `${g.name} installed`;
    case 'svc': return `${g.name} ${g.running === false ? 'stopped' : 'running'}${g.enabled ? ', starts at boot' : ''}`;
    case 'file': return g.contains ? `${g.path} says "${g.perHost ? g.contains.replace('{host}', '…') : g.contains}"` : `${g.path} exists`;
    case 'dir': return `folder ${g.path}`;
    case 'user': return g.group ? `user ${g.name} in ${g.group}` : `user ${g.name}`;
    case 'firewall': return `firewall lets ${g.service} in`;
    case 'pinged': return 'answered ping';
    case 'restarts': return g.max === 0 ? `${g.name} not restarted` : `${g.name} restarted at most ${g.max === 1 ? 'once' : `${g.max} times`}`;
    case 'group': return `in ${g.groups.join(' and ')}`;
  }
}

function one(g: Goal, h: HostState): boolean {
  switch (g.kind) {
    case 'pkg': return h.packages.has(g.name) === (g.present !== false);
    case 'svc': { const s = h.services.get(g.name); return !!s && s.running === (g.running !== false) && (g.enabled === undefined || s.enabled === g.enabled); }
    case 'file': { const f = h.files.get(g.path); if (!f) return false; if (!g.contains) return true; const want = g.perHost ? g.contains.replace('{host}', h.name) : g.contains; return f.content.includes(want); }
    case 'dir': return h.dirs.has(g.path);
    case 'user': { const u = h.users.get(g.name); return !!u && (!g.group || u.groups.includes(g.group)); }
    case 'firewall': return h.firewall.has(g.service);
    case 'pinged': return h.pinged;
    case 'restarts': { const n = h.restarts[g.name] ?? 0; return n <= g.max && n >= (g.min ?? 0); }
    case 'group': { const want = [...g.groups].sort().join(); return [...h.groups].sort().join() === want; }
  }
}

export function checkGoals(goals: Goal[], hosts: HostState[]): GoalCheck[] {
  const out: GoalCheck[] = [];
  for (const g of goals) {
    const targets = g.kind === 'group' ? hosts.filter((h) => h.name === g.host) : resolvePattern(g.where, hosts);
    for (const h of targets) out.push({ goal: g, host: h.name, ok: one(g, h), text: goalText(g) });
  }
  return out;
}
export const allMet = (c: GoalCheck[]) => c.length > 0 && c.every((x) => x.ok);
