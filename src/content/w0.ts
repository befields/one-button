// The prologue (world 0): the storm has knocked every server out, and the new keeper restarts
// them by hand, one at a time, until there are too many.
import { H } from './kit.ts';
import type { Goal, Level } from './types.ts';

const stalls = (n: number) => Array.from({ length: n }, (_, i) => H(`web${i + 1}`, [], 'stall · web', { packages: ['nginx'] }));
const FIX = { label: 'Start the stall server', svc: 'nginx' };
const ALL_UP: Goal[] = [{ kind: 'svc', where: 'all', name: 'nginx', running: true }];

export const W0: Level[] = [
  {
    kind: 'manual', id: 'P-1', world: 0, title: 'Lights out', team: 'Baker',
    ticket: 'The storm knocked out every food stall. Please get my three stall servers going again!',
    aha: 'A host is a computer that does a job. To give it orders, you log in to it over SSH.',
    terms: ['host', 'SSH'],
    hosts: stalls(3),
    fix: FIX, decoys: ['Shut it down', 'Delete the logs'],
    goals: ALL_UP,
    coach: [
      { text: 'Hi, keeper! I\'m Beam. Each little tower is a host: a computer that does one job. web1 runs a food stall.', target: 'host:web1', expect: 'next' },
      { text: 'Click web1 to log in. Keepers log in over SSH, a safe way to reach a computer across the water.', target: 'host:web1', expect: 'next' },
      { text: 'Now pick "Start the stall server" from its menu.', target: 'host:web1', expect: 'fix' },
      { text: 'Lovely, it\'s awake! Do the same for web2 and web3.', target: 'host:web2', expect: 'fix' },
    ],
  },
  {
    kind: 'manual', id: 'P-2', world: 0, title: 'More boats', team: 'Ferry Master',
    ticket: 'A boat of visitors is on its way. Six stalls must be open before it docks.',
    aha: 'Doing it by hand works, but every host is one more login and one more chance to click the wrong thing.',
    terms: ['host'],
    hosts: stalls(6),
    fix: FIX, decoys: ['Shut it down', 'Delete the logs', 'Restart the whole island'],
    goals: ALL_UP,
    seconds: 45,
    hints: ['Log in to each stall and choose "Start the stall server". Watch out for the other buttons.'],
  },
  {
    kind: 'manual', id: 'P-3', world: 0, title: 'Too many', team: 'Ferry Master',
    ticket: 'The big ferry is here with hundreds of visitors. Every stall on the isles has to open now!',
    aha: 'Keepers don\'t do this one by one. The lighthouse can send one order to every host at once: that is what Ansible is for.',
    terms: ['host', 'SSH'],
    hosts: stalls(24),
    fix: FIX, decoys: ['Shut it down', 'Delete the logs'],
    goals: ALL_UP,
    seconds: 20, overwhelm: true,
  },
];
