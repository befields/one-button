// Inventory: hosts and groups, the two built-in groups, and host patterns (`hosts:` lines).
import type { HostState } from './model.ts';

/** Every group a host is in, including the built-in `all` and, if it has no other group, `ungrouped`. */
export function groupNames(h: HostState): string[] {
  return h.groups.length ? [...h.groups] : ['ungrouped'];
}
export function allGroups(hosts: HostState[]): string[] {
  const g = new Set<string>(['all']);
  for (const h of hosts) for (const n of groupNames(h)) g.add(n);
  return [...g];
}

function matchOne(term: string, hosts: HostState[]): HostState[] {
  if (term === 'all' || term === '*') return hosts;
  const byGroup = hosts.filter((h) => groupNames(h).includes(term));
  if (byGroup.length) return byGroup;
  return hosts.filter((h) => h.name === term);
}

/**
 * Resolves a host pattern the way Ansible does for the forms the game teaches:
 * `all`, a group, a host, `a:b` (either), `a:&b` (both), `a:!b` (a but not b).
 * Hosts keep inventory order.
 */
export function resolvePattern(pattern: string, hosts: HostState[]): HostState[] {
  const parts = pattern.split(/[:,]/).map((s) => s.trim()).filter(Boolean);
  let set = new Set<HostState>();
  const plain = parts.filter((p) => !p.startsWith('&') && !p.startsWith('!'));
  for (const p of plain) for (const h of matchOne(p, hosts)) set.add(h);
  for (const p of parts.filter((x) => x.startsWith('&'))) { const keep = new Set(matchOne(p.slice(1), hosts)); set = new Set([...set].filter((h) => keep.has(h))); }
  for (const p of parts.filter((x) => x.startsWith('!'))) { const drop = new Set(matchOne(p.slice(1), hosts)); set = new Set([...set].filter((h) => !drop.has(h))); }
  return hosts.filter((h) => set.has(h));
}

/** The inventory as YAML, the way a beginner would write it. */
export function inventoryYaml(hosts: HostState[], groupOrder?: string[]): string {
  const groups = groupOrder ?? [...new Set(hosts.flatMap((h) => h.groups))];
  const lines = ['all:'];
  const ungrouped = hosts.filter((h) => !h.groups.length);
  if (ungrouped.length) { lines.push('  hosts:'); for (const h of ungrouped) lines.push(`    ${h.name}:`); }
  const used = groups.filter((g) => hosts.some((h) => h.groups.includes(g)));
  if (used.length) {
    lines.push('  children:');
    for (const g of used) {
      lines.push(`    ${g}:`, '      hosts:');
      for (const h of hosts.filter((x) => x.groups.includes(g))) lines.push(`        ${h.name}:`);
    }
  }
  return lines.join('\n');
}

/** The same inventory in INI form. */
export function inventoryIni(hosts: HostState[], groupOrder?: string[]): string {
  const groups = groupOrder ?? [...new Set(hosts.flatMap((h) => h.groups))];
  const out: string[] = [];
  for (const h of hosts.filter((x) => !x.groups.length)) out.push(h.name);
  for (const g of groups) {
    const members = hosts.filter((h) => h.groups.includes(g));
    if (!members.length) continue;
    if (out.length) out.push('');
    out.push(`[${g}]`, ...members.map((h) => h.name));
  }
  return out.join('\n');
}
