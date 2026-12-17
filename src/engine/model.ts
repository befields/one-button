// The simulated world: hosts with packages, services, files and users, and the playbook shape.
// Pure data and logic, no DOM, so it runs in Node for the level checks.

export type Status = 'ok' | 'changed' | 'failed' | 'skipped' | 'unreachable';

export interface Service { running: boolean; enabled: boolean }
export interface FileEntry { content: string; mode?: string; owner?: string }
export interface UserEntry { groups: string[] }

/** What one host is like at the start of a level. */
export interface HostSpec {
  name: string;
  /** Inventory groups it is in when the level starts (inventory-building levels start empty). */
  groups?: string[];
  /** It is switched off or off the network: every connection fails. */
  down?: boolean;
  os?: 'RedHat' | 'Debian';
  packages?: string[];
  services?: Record<string, Partial<Service>>;
  files?: Record<string, FileEntry>;
  dirs?: string[];
  users?: Record<string, UserEntry>;
  /** Variables set on this host in the inventory (host_vars). */
  vars?: Record<string, string>;
  /** Shown on its tag, e.g. "web" or "database": what the host is for, in plain words. */
  role?: string;
}

export interface HostState {
  name: string;
  groups: string[];
  down: boolean;
  os: 'RedHat' | 'Debian';
  packages: Set<string>;
  services: Map<string, Service>;
  files: Map<string, FileEntry>;
  dirs: Set<string>;
  users: Map<string, UserEntry>;
  vars: Record<string, string>;
  role?: string;
  /** Times a handler or restart actually restarted each service (for handler lessons). */
  restarts: Record<string, number>;
  pinged: boolean;
  /** Services the firewall lets in (firewalld). */
  firewall: Set<string>;
}

/** Folders every host has. Files can only be written into a folder that exists. */
const BASE_DIRS = ['/', '/etc', '/var', '/var/www', '/home', '/opt', '/tmp', '/usr', '/usr/share', '/etc/nginx', '/etc/httpd', '/etc/httpd/conf', '/etc/httpd/conf.d', '/etc/nginx/conf.d', '/etc/motd.d'];

export function makeHost(s: HostSpec): HostState {
  const services = new Map<string, Service>();
  for (const [k, v] of Object.entries(s.services ?? {})) services.set(k, { running: !!v.running, enabled: !!v.enabled });
  if (!services.has('sshd')) services.set('sshd', { running: true, enabled: true });
  return {
    name: s.name, groups: [...(s.groups ?? [])], down: !!s.down, os: s.os ?? 'RedHat',
    packages: new Set(['openssh-server', 'python3', ...(s.packages ?? [])]),
    services,
    files: new Map(Object.entries(s.files ?? {}).map(([k, v]) => [k, { ...v }])),
    dirs: new Set([...BASE_DIRS, ...(s.dirs ?? [])]),
    users: new Map(Object.entries({ root: { groups: ['root'] }, ...(s.users ?? {}) }).map(([k, v]) => [k, { groups: [...v.groups] }])),
    vars: { ...(s.vars ?? {}) }, role: s.role, restarts: {}, pinged: false, firewall: new Set(['ssh']),
  };
}

export function cloneHost(h: HostState): HostState {
  return {
    ...h, groups: [...h.groups], packages: new Set(h.packages),
    services: new Map([...h.services].map(([k, v]) => [k, { ...v }])),
    files: new Map([...h.files].map(([k, v]) => [k, { ...v }])),
    dirs: new Set(h.dirs), users: new Map([...h.users].map(([k, v]) => [k, { groups: [...v.groups] }])),
    vars: { ...h.vars }, restarts: { ...h.restarts }, firewall: new Set(h.firewall),
  };
}

/** Which service a package brings with it. Only these services exist once installed. */
export const PACKAGE_SERVICE: Record<string, string> = {
  nginx: 'nginx', httpd: 'httpd', 'mariadb-server': 'mariadb', 'postgresql-server': 'postgresql', chrony: 'chronyd', firewalld: 'firewalld', redis: 'redis', haproxy: 'haproxy',
};
export const serviceExists = (h: HostState, svc: string) => svc === 'sshd' || Object.entries(PACKAGE_SERVICE).some(([p, s]) => s === svc && h.packages.has(p));

// ------------------------------------------------------------------ playbooks
export type ModuleName = 'ping' | 'dnf' | 'service' | 'copy' | 'template' | 'user' | 'file' | 'debug' | 'command' | 'lineinfile' | 'firewalld';

export interface Task {
  id: string;
  module: ModuleName;
  args: Record<string, string>;
  name?: string;
  become?: boolean;
  /** A condition in Ansible's own syntax, e.g. `ansible_facts['os_family'] == "RedHat"`. */
  when?: string;
  /** Loop items; `{{ item }}` in an argument is replaced by each. */
  loop?: string[];
  notify?: string;
}

export interface Play {
  name: string;
  hosts: string;
  become?: boolean;
  vars?: Record<string, string>;
  tasks: Task[];
  handlers?: Task[];
  gatherFacts?: boolean;
  /** Roles to apply; their tasks run before the play's own tasks. */
  roles?: string[];
}

/** A role: a packaged, reusable set of tasks and handlers. */
export interface Role { name: string; tasks: Task[]; handlers?: Task[] }
export type Playbook = Play[];

/** The full name Ansible uses, e.g. ansible.builtin.dnf. */
export const fqcn = (m: ModuleName) => (m === 'firewalld' ? 'ansible.posix.firewalld' : `ansible.builtin.${m}`);

let nextId = 1;
export const newId = () => `t${nextId++}`;
