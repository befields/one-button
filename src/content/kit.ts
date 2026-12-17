// Small helpers for writing levels.
import { type HostSpec, type ModuleName, type Task, newId } from '../engine/model.ts';
import type { Card } from './types.ts';

export const H = (name: string, groups: string[] = [], role = '', extra: Partial<HostSpec> = {}): HostSpec => ({ name, groups, role, ...extra });
export const T = (module: ModuleName, args: Record<string, string>, opts: Partial<Task> = {}): Task => ({ id: newId(), module, args, ...opts });

export const webs = (n: number, groups = ['webservers'], extra: Partial<HostSpec> = {}) => Array.from({ length: n }, (_, i) => H(`web${i + 1}`, groups, 'web', extra));
export const dbs = (n: number, groups = ['dbservers'], extra: Partial<HostSpec> = {}) => Array.from({ length: n }, (_, i) => H(`db${i + 1}`, groups, 'database', extra));

export const C = {
  ping: (): Card => ({ module: 'ping', label: 'Check I can reach it', args: {} }),
  dnf: (names: string[], states = ['present', 'absent', 'latest'], extra: Partial<Card> = {}): Card => ({ module: 'dnf', label: 'Install a package', args: { name: names, state: states }, ...extra }),
  service: (names: string[], states = ['started', 'stopped', 'restarted'], extra: Partial<Card> = {}): Card => ({ module: 'service', label: 'Start or stop a service', args: { name: names, state: states, enabled: ['true', 'false'] }, ...extra }),
  copy: (contents: string[], dests: string[], extra: Partial<Card> = {}): Card => ({ module: 'copy', label: 'Write a file', args: { content: contents, dest: dests }, ...extra }),
  copySrc: (srcs: string[], dests: string[], extra: Partial<Card> = {}): Card => ({ module: 'copy', label: 'Copy a file from the project', args: { src: srcs, dest: dests }, ...extra }),
  template: (srcs: string[], dests: string[], extra: Partial<Card> = {}): Card => ({ module: 'template', label: 'Fill in a template', args: { src: srcs, dest: dests }, ...extra }),
  user: (names: string[], groups = ['wheel', 'users'], extra: Partial<Card> = {}): Card => ({ module: 'user', label: 'Add a user', args: { name: names, groups, state: ['present', 'absent'] }, ...extra }),
  dir: (paths: string[], extra: Partial<Card> = {}): Card => ({ module: 'file', label: 'Make a folder', args: { path: paths, state: ['directory', 'absent'] }, ...extra }),
  command: (cmds: string[], extra: Partial<Card> = {}): Card => ({ module: 'command', label: 'Run a command', args: { cmd: cmds }, ...extra }),
  debug: (msgs: string[]): Card => ({ module: 'debug', label: 'Print a message', args: { msg: msgs } }),
  firewall: (svcs: string[]): Card => ({ module: 'firewalld', label: 'Open the firewall', args: { service: svcs, permanent: ['true'], immediate: ['true'], state: ['enabled', 'disabled'] } }),
};
