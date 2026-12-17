// Writes the playbook the player builds as real Ansible YAML, line by line. Each line remembers
// which task it belongs to, so the screen can light up the task being run.
import { type Play, type Playbook, type Task, fqcn } from './model.ts';

export interface YamlLine { text: string; task?: string; play?: number }

const needsQuotes = (v: string) => /^\{\{|^[*&!%@`]|: |#|^(yes|no|on|off|null)$/i.test(v) || v === '' || /^[\d.]+$/.test(v) && v.startsWith('0');
// In a double-quoted YAML string, backslash and the double quote are the characters to escape.
export const q = (v: string) => (needsQuotes(v) ? `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : v);

function taskLines(t: Task, indent: string, out: YamlLine[]) {
  const push = (text: string) => out.push({ text, task: t.id });
  let first = true;
  const key = (k: string, v: string) => { push(`${indent}${first ? '- ' : '  '}${k}: ${v}`); first = false; };
  if (t.name) key('name', q(t.name));
  push(`${indent}${first ? '- ' : '  '}${fqcn(t.module)}:`); first = false;
  const args = Object.entries(t.args);
  if (!args.length) out[out.length - 1].text += ' {}';
  for (const [k, v] of args) {
    const multi = v.includes('\n');
    if (multi) { push(`${indent}    ${k}: |`); for (const l of v.split('\n')) push(`${indent}      ${l}`); }
    else push(`${indent}    ${k}: ${q(v)}`);
  }
  if (t.become !== undefined) key('become', String(t.become));
  if (t.loop) { key('loop', ''); out[out.length - 1].text = out[out.length - 1].text.replace(/ $/, ''); for (const i of t.loop) push(`${indent}    - ${q(i)}`); }
  if (t.when) key('when', t.when.includes(': ') || t.when.startsWith('"') ? `'${t.when}'` : t.when);
  if (t.notify) key('notify', q(t.notify));
}

export function playLines(p: Play, i: number, out: YamlLine[]) {
  const push = (text: string) => out.push({ text, play: i });
  push(`- name: ${q(p.name)}`);
  push(`  hosts: ${p.hosts}`);
  if (p.gatherFacts === false) push('  gather_facts: false');
  if (p.become !== undefined) push(`  become: ${p.become}`);
  const vars = Object.entries(p.vars ?? {});
  if (vars.length) { push('  vars:'); for (const [k, v] of vars) push(`    ${k}: ${q(v)}`); }
  push('  tasks:');
  if (!p.tasks.length) push('    # (no tasks yet)');
  for (const t of p.tasks) taskLines(t, '    ', out);
  if (p.handlers?.length) { push(''); push('  handlers:'); for (const t of p.handlers) taskLines(t, '    ', out); }
}

export function playbookLines(pb: Playbook): YamlLine[] {
  const out: YamlLine[] = [{ text: '---' }];
  pb.forEach((p, i) => { if (i) out.push({ text: '' }); playLines(p, i, out); });
  return out;
}
export const playbookYaml = (pb: Playbook) => playbookLines(pb).map((l) => l.text).join('\n');

/** One task as the ad hoc command that does the same job. */
export function adhoc(t: Task, pattern: string): string {
  const args = Object.entries(t.args).map(([k, v]) => `${k}=${v.includes(' ') ? `'${v}'` : v}`).join(' ');
  return `ansible ${pattern} -m ${fqcn(t.module)}${args ? ` -a "${args}"` : ''}${t.become ? ' -b' : ''}`;
}
