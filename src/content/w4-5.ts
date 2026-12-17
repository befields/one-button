// Worlds 4 and 5: every island is different (variables, facts, conditions, loops); bells and books
// (handlers, templates, roles).
import { C, H, T, dbs, webs } from './kit.ts';
import type { Level } from './types.ts';

const NGINX_CONF = '# nginx.conf for the Starlight Festival\nworker_processes auto;\n# festival v2';
const FESTIVAL_CONF = 'server { listen 80; root /var/www/festival; }';

const stalls = (n: number, groups = ['webservers'], extra = {}) => webs(n, groups, extra).map((h) => ({ ...h, role: 'stall · web' }));
const gates = (n: number, groups = ['dbservers'], extra = {}) => dbs(n, groups, extra).map((h) => ({ ...h, role: 'tickets · database' }));
const hut = (name: string) => H(name, ['webservers'], 'stall · Debian hut', { os: 'Debian' });
const BELL = { ...C.service(['nginx'], ['restarted']), label: 'Restart nginx (bell)', name: ['Restart nginx'], max: 1 };
const RUNNING = { packages: ['nginx'], services: { nginx: { running: true, enabled: true } }, files: { '/etc/nginx/nginx.conf': { content: '# old config' } } };

export const W4_5: Level[] = [
  // ------------------------------------------------------------------ World 4: Every Island Is Different
  {
    kind: 'playbook', id: '4-1', world: 4, title: 'Say it once', team: 'Baker',
    ticket: 'We might switch stall programs next year. Name the package once, in a variable called web_package, and use it in both tasks.',
    aha: 'A variable is set once under vars: and used as {{ name }}. A name with no value fails the task.',
    terms: ['variable'],
    hosts: stalls(3),
    plays: [{ hosts: ['webservers'], become: true, vars: { web_package: ['nginx', 'httpd'] } }],
    cards: [C.dnf(['{{ web_package }}', '{{ web_pkg }}', 'nginx']), C.service(['{{ web_package }}', '{{ web_pkg }}', 'nginx'])],
    goals: [{ kind: 'pkg', where: 'webservers', name: 'nginx' }, { kind: 'svc', where: 'webservers', name: 'nginx', running: true }],
    solution: [{ name: 'Food stalls', hosts: 'webservers', become: true, vars: { web_package: 'nginx' }, tasks: [T('dnf', { name: '{{ web_package }}', state: 'present' }), T('service', { name: '{{ web_package }}', state: 'started', enabled: 'true' })] }],
    par: 2,
    coach: [
      { text: 'This play has a variable: web_package. Set it to nginx.', target: 'play:0', expect: 'set' },
      { text: 'Add both cards, and set each name to {{ web_package }}.', target: 'tray', expect: 'add' },
      { text: 'Press the button. Ansible fills in nginx wherever it sees {{ web_package }}.', target: 'button', expect: 'run' },
    ],
    hints: ['The variable is called web_package. {{ web_pkg }} is a different name, with no value.'],
  },
  {
    kind: 'playbook', id: '4-2', world: 4, title: 'Each island its own', team: 'Gatekeeper',
    ticket: 'One play, every server: stalls need nginx, ticket servers mariadb-server. Set app_package and app_service for each group, and let two tasks do the rest.',
    aha: 'group_vars gives each group its own values, so one task can do the right thing everywhere.',
    terms: ['group_vars'],
    hosts: [...stalls(2), ...gates(2)],
    plays: [{ hosts: ['all'], become: true }],
    groupVarChoices: { webservers: { app_package: ['nginx', 'mariadb-server'], app_service: ['nginx', 'mariadb'] }, dbservers: { app_package: ['nginx', 'mariadb-server'], app_service: ['nginx', 'mariadb'] } },
    cards: [C.dnf(['{{ app_package }}', 'nginx']), C.service(['{{ app_service }}', '{{ app_package }}'])],
    goals: [{ kind: 'svc', where: 'webservers', name: 'nginx' }, { kind: 'svc', where: 'dbservers', name: 'mariadb' }, { kind: 'pkg', where: 'dbservers', name: 'nginx', present: false }],
    groupVars: { webservers: { app_package: 'nginx', app_service: 'nginx' }, dbservers: { app_package: 'mariadb-server', app_service: 'mariadb' } },
    solution: [{ name: 'Every server', hosts: 'all', become: true, tasks: [T('dnf', { name: '{{ app_package }}', state: 'present' }), T('service', { name: '{{ app_service }}', state: 'started', enabled: 'true' })] }],
    par: 2,
  },
  {
    kind: 'playbook', id: '4-3', world: 4, title: 'Mixed fleet', team: 'Ferry Master',
    ticket: 'Two Debian huts on the new island run stalls too. Install chrony (keeps clocks right) with dnf, but only on the Red Hat towers: dnf does not work on Debian.',
    aha: 'Facts tell you about each host. when: skips a task where its condition is false, and the lantern shows cyan.',
    terms: ['facts', 'when', 'skipped'],
    hosts: [...stalls(2), hut('hut1'), hut('hut2')],
    plays: [{ hosts: ['webservers'], become: true }],
    cards: [C.dnf(['chrony'], ['present'], { when: ['', 'ansible_facts[\'os_family\'] == "RedHat"', 'ansible_facts[\'os_family\'] == "Debian"'] })],
    goals: [{ kind: 'pkg', where: 'web1:web2', name: 'chrony' }],
    solution: [{ name: 'Clocks', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'chrony', state: 'present' }, { when: 'ansible_facts[\'os_family\'] == "RedHat"' })] }],
    par: 1,
    hints: ['Set when on the task. os_family is "RedHat" on the Red Hat towers.'],
  },
  {
    kind: 'playbook', id: '4-4', world: 4, title: 'Everyone gets a badge', team: 'Mayor',
    ticket: 'The baker, the gatekeeper and the ferry crew each need an account on every server: baker, gatekeeper and ferry. One task, please.',
    aha: 'loop: runs one task once per item; {{ item }} is the current one.',
    terms: ['loop'],
    hosts: [...stalls(2), ...gates(2)],
    plays: [{ hosts: ['all'], become: true }],
    cards: [C.user(['{{ item }}', 'baker'], ['users', 'wheel'], { loop: [['baker', 'gatekeeper', 'ferry'], ['baker']] })],
    goals: ['baker', 'gatekeeper', 'ferry'].map((n) => ({ kind: 'user' as const, where: 'all', name: n })),
    solution: [{ name: 'Badges', hosts: 'all', become: true, tasks: [T('user', { name: '{{ item }}', groups: 'users', state: 'present' }, { loop: ['baker', 'gatekeeper', 'ferry'] })] }],
    par: 1,
  },
  {
    kind: 'playbook', id: '4-5', world: 4, title: 'Right place', team: 'Gatekeeper',
    ticket: 'One play on every server: nginx only where the server is in webservers, and mariadb-server only where it is in dbservers.',
    aha: 'group_names is the list of groups a host is in; when: "\'webservers\' in group_names" keeps a task to that group.',
    hosts: [...stalls(3), ...gates(2)],
    plays: [{ hosts: ['all'], become: true }],
    cards: [C.dnf(['nginx', 'mariadb-server'], ['present'], { when: ['', '\'webservers\' in group_names', '\'dbservers\' in group_names'] })],
    goals: [{ kind: 'pkg', where: 'webservers', name: 'nginx' }, { kind: 'pkg', where: 'dbservers', name: 'mariadb-server' }, { kind: 'pkg', where: 'dbservers', name: 'nginx', present: false }, { kind: 'pkg', where: 'webservers', name: 'mariadb-server', present: false }],
    solution: [{ name: 'Every server', hosts: 'all', become: true, tasks: [T('dnf', { name: 'nginx', state: 'present' }, { when: '\'webservers\' in group_names' }), T('dnf', { name: 'mariadb-server', state: 'present' }, { when: '\'dbservers\' in group_names' })] }],
    par: 2,
  },

  // ------------------------------------------------------------------ World 5: Bells and Books
  {
    kind: 'playbook', id: '5-1', world: 5, title: 'Only when it changed', team: 'Baker',
    ticket: 'Ship the new nginx.conf to the stalls. nginx must restart to read it, but only if the file really changed: every restart sends a queue home.',
    aha: 'A handler is a bell: it rings only when a task that changed something notifies it, so the second run restarts nothing.',
    terms: ['handler', 'notify'],
    hosts: stalls(3, ['webservers'], RUNNING),
    plays: [{ hosts: ['webservers'], become: true }],
    cards: [C.copySrc(['nginx.conf'], ['/etc/nginx/nginx.conf'], { notify: ['', 'Restart nginx'] }), C.service(['nginx'], ['restarted', 'started'])],
    handlerCards: [BELL],
    files: { 'nginx.conf': NGINX_CONF },
    goals: [{ kind: 'file', where: 'webservers', path: '/etc/nginx/nginx.conf', contains: 'festival v2' }, { kind: 'restarts', where: 'webservers', name: 'nginx', min: 1, max: 1 }],
    solution: [{ name: 'Stall config', hosts: 'webservers', become: true, tasks: [T('copy', { src: 'nginx.conf', dest: '/etc/nginx/nginx.conf' }, { notify: 'Restart nginx' })], handlers: [T('service', { name: 'nginx', state: 'restarted' }, { name: 'Restart nginx' })] }],
    par: 1, requireIdempotent: true,
    coach: [
      { text: 'Add the copy card and set notify to "Restart nginx".', target: 'tray', expect: 'add' },
      { text: 'Hang the bell: put "Restart nginx" under handlers.', target: 'tray', expect: 'add' },
      { text: 'Press twice. The bell rings the first time only, when the file changed.', target: 'button', expect: 'run' },
    ],
    hints: ['A plain restart task restarts every run. Put the restart under handlers and notify it from the copy task.'],
  },
  {
    kind: 'playbook', id: '5-2', world: 5, title: 'A personal touch', team: 'Light Crew',
    ticket: 'Each server should greet the crew with its own name: "Welcome to web1", "Welcome to web2" and so on, in /etc/motd.',
    aha: 'A template is filled in for each host: {{ inventory_hostname }} becomes that host\'s name.',
    terms: ['template', 'Jinja2'],
    hosts: [...stalls(3), ...gates(1)],
    plays: [{ hosts: ['all'], become: true }],
    cards: [C.copySrc(['motd.txt'], ['/etc/motd']), C.template(['motd.j2'], ['/etc/motd'])],
    files: { 'motd.txt': 'Welcome to {{ inventory_hostname }}' },
    templates: { 'motd.j2': 'Welcome to {{ inventory_hostname }}' },
    goals: [{ kind: 'file', where: 'all', path: '/etc/motd', contains: 'Welcome to {host}', perHost: true }],
    solution: [{ name: 'Greetings', hosts: 'all', become: true, tasks: [T('template', { src: 'motd.j2', dest: '/etc/motd' })] }],
    par: 1,
    hints: ['copy writes the file exactly as it is, braces and all. template fills in the blanks.'],
  },
  {
    kind: 'playbook', id: '5-3', world: 5, title: 'Two files, one bell', team: 'Baker',
    ticket: 'Ship nginx.conf and the new festival.conf (it goes in /etc/nginx/conf.d). Both need nginx to restart, but restarting twice would empty the queue twice.',
    aha: 'A handler rings once at the end, however many tasks notified it.',
    hosts: stalls(3, ['webservers'], RUNNING),
    plays: [{ hosts: ['webservers'], become: true }],
    cards: [C.copySrc(['nginx.conf', 'festival.conf'], ['/etc/nginx/nginx.conf', '/etc/nginx/conf.d/festival.conf'], { notify: ['', 'Restart nginx'] }), C.service(['nginx'], ['restarted'])],
    handlerCards: [BELL],
    files: { 'nginx.conf': NGINX_CONF, 'festival.conf': FESTIVAL_CONF },
    goals: [{ kind: 'file', where: 'webservers', path: '/etc/nginx/nginx.conf', contains: 'festival v2' }, { kind: 'file', where: 'webservers', path: '/etc/nginx/conf.d/festival.conf', contains: 'listen 80' }, { kind: 'restarts', where: 'webservers', name: 'nginx', min: 1, max: 1 }],
    solution: [{ name: 'Stall config', hosts: 'webservers', become: true, tasks: [T('copy', { src: 'nginx.conf', dest: '/etc/nginx/nginx.conf' }, { notify: 'Restart nginx' }), T('copy', { src: 'festival.conf', dest: '/etc/nginx/conf.d/festival.conf' }, { notify: 'Restart nginx' })], handlers: [T('service', { name: 'nginx', state: 'restarted' }, { name: 'Restart nginx' })] }],
    par: 2, requireIdempotent: true,
  },
  {
    kind: 'playbook', id: '5-4', world: 5, title: 'The recipe book', team: 'Mayor',
    ticket: 'The old keeper left two recipe books: webserver and database. Use them instead of writing the tasks again: each group gets its book.',
    aha: 'A role is a recipe book: a packaged set of tasks and handlers. roles: in a play runs it, before the play\'s own tasks.',
    terms: ['role'],
    hosts: [...stalls(2), ...gates(2)],
    plays: [{ hosts: ['webservers', 'dbservers'], become: true, roles: ['webserver', 'database'] }, { hosts: ['dbservers', 'webservers'], become: true, roles: ['database', 'webserver'] }],
    cards: [],
    roles: {
      webserver: { name: 'webserver', tasks: [T('dnf', { name: 'nginx', state: 'present' }, { name: 'webserver : Install nginx' }), T('service', { name: 'nginx', state: 'started', enabled: 'true' }, { name: 'webserver : Start nginx' })] },
      database: { name: 'database', tasks: [T('dnf', { name: 'mariadb-server', state: 'present' }, { name: 'database : Install mariadb-server' }), T('service', { name: 'mariadb', state: 'started', enabled: 'true' }, { name: 'database : Start mariadb' })] },
    },
    goals: [{ kind: 'svc', where: 'webservers', name: 'nginx' }, { kind: 'svc', where: 'dbservers', name: 'mariadb' }, { kind: 'pkg', where: 'webservers', name: 'mariadb-server', present: false }],
    solution: [{ name: 'Food stalls', hosts: 'webservers', become: true, roles: ['webserver'], tasks: [] }, { name: 'Ticket servers', hosts: 'dbservers', become: true, roles: ['database'], tasks: [] }],
    par: 0,
  },
];
