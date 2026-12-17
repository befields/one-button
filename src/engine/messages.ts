// The messages Ansible prints, as close to the real ones as the game can show them. Each one has
// a plain-English line the game shows under it (see explain.ts). Sources: docs/facts.md.
export const MSG = {
  dnfRoot: 'This command has to be run under the root user.',
  dnfMissing: 'Could not import the dnf python module using /usr/bin/python3.',
  noPackage: (n: string) => `Failed to install some of the specified packages: No package ${n} available.`,
  noService: (n: string) => `Could not find the requested service ${n}: host`,
  serviceRoot: (n: string) => `Unable to start service ${n}: Failed to start ${n}.service: Access denied`,
  noTemplate: (n: string) => `Could not find or access '${n}'`,
  noSrc: (n: string) => `Could not find or access '${n}'`,
  noDestDir: (d: string) => `Destination directory ${d} does not exist`,
  notWritable: (d: string) => `Destination ${d} not writable`,
  noLineFile: (p: string) => `Destination ${p} does not exist !`,
  fileRoot: (p: string) => `There was an issue creating ${p} as requested: [Errno 13] Permission denied: '${p}'`,
  touchNoDir: (p: string) => `Error, could not touch target: [Errno 2] No such file or directory: b'${p}'`,
  fileMissing: (p: string) => `file (${p}) is absent, cannot continue`,
  userRoot: 'useradd: Permission denied.',
  noFirewalld: 'firewalld is not running, or cannot be reached.',
  firewalldRoot: 'Authorization failed: make sure polkit agent is running or run the application as superuser.',
  unreachable: (h: string) => `Failed to connect to the host via ssh: ssh: connect to host ${h} port 22: No route to host`,
  denied: (h: string) => `Failed to connect to the host via ssh: ansible@${h}: Permission denied (publickey,gssapi-keyex,gssapi-with-mic,password).`,
  undefinedVar: (v: string) => `The task includes an option with an undefined variable. The error was: '${v}' is undefined`,
  noModule: (m: string) => `couldn't resolve module/action '${m}'. This often indicates a misspelling, missing collection, or incorrect module path.`,
  noHosts: (p: string) => `Could not match supplied host pattern, ignoring: ${p}`,
};

/** Plain English under each message, for someone new. */
export function plain(msg: string): string {
  if (msg.includes('run under the root user')) return 'Installing software needs administrator (root) rights. Turn on become so Ansible uses sudo.';
  if (msg.includes('dnf python module')) return 'This host has no dnf: it is not a Red Hat system. Skip it with when.';
  if (msg.includes('No package')) return 'There is no package with that name. Check the spelling.';
  if (msg.includes('Could not find the requested service')) return 'That service does not exist on this host yet. Install the package that brings it first.';
  if (msg.includes('Access denied')) return 'Starting a service needs administrator rights. Turn on become.';
  if (msg.includes('Could not find or access')) return 'Ansible could not find that file in the project.';
  if (msg.includes('Destination directory')) return 'The folder you are copying into does not exist yet. Create it first with the file module.';
  if (msg.includes('not writable') || msg.includes('Permission denied:')) return 'Only an administrator may write there. Turn on become.';
  if (msg.includes('does not exist !')) return 'lineinfile edits a file that is already there; this one is not.';
  if (msg.includes('useradd')) return 'Adding a user needs administrator rights. Turn on become.';
  if (msg.includes('No route to host')) return 'Ansible could not reach this host at all: it is switched off or off the network.';
  if (msg.includes('Permission denied (publickey')) return 'Ansible reached the host but could not log in: it has no key or password that works (a credential).';
  if (msg.includes('undefined variable')) return 'The task uses a variable that has no value for this host.';
  if (msg.includes("couldn't resolve module")) return 'This module is not in the execution environment, so Ansible cannot run it.';
  if (msg.includes('Could not match supplied host pattern')) return 'No host matches that hosts: line, so the play has nothing to do.';
  return '';
}
