// Checkpoints: a short test at the end of each world (questions, then one ticket with no coach and
// no hints), and the Expert exam for people who already know Ansible.
import { C, H, T, dbs, webs } from './kit.ts';
import { ORG } from './w6-8.ts';
import type { Checkpoint, Level, Question } from './types.ts';

export const FINALS: Level[] = [
  {
    kind: 'inventory', id: 'c1', world: 1, title: 'Checkpoint: the whole fleet', team: 'Shop',
    ticket: 'Group every server by what it does. The monitoring box fits no group: leave it out of every group. Then ping everyone.',
    aha: 'A host in no group is still in all (and in ungrouped), so ping all reaches it.',
    hosts: [...webs(3, []), ...dbs(2, []), H('monitor1', [], 'monitoring')],
    groups: ['webservers', 'dbservers'], ping: 'all',
    goals: [...['web1', 'web2', 'web3'].map((h) => ({ kind: 'group' as const, host: h, groups: ['webservers'] })), ...['db1', 'db2'].map((h) => ({ kind: 'group' as const, host: h, groups: ['dbservers'] })), { kind: 'group', host: 'monitor1', groups: [] }, { kind: 'pinged', where: 'all' }],
    solution: { web1: ['webservers'], web2: ['webservers'], web3: ['webservers'], db1: ['dbservers'], db2: ['dbservers'], monitor1: [] },
  },
  {
    kind: 'adhoc', id: 'c2', world: 2, title: 'Checkpoint: keep time', team: 'Shop',
    ticket: 'Install chrony on every server so their clocks agree.',
    aha: 'One task, the right hosts, the right rights.',
    hosts: [...webs(3), ...dbs(2)],
    patterns: ['webservers', 'dbservers', 'all'],
    cards: [C.dnf(['chrony', 'chronyd'], ['absent', 'present'])],
    goals: [{ kind: 'pkg', where: 'all', name: 'chrony' }],
    solution: { pattern: 'all', task: T('dnf', { name: 'chrony', state: 'present' }, { become: true }) },
  },
  {
    kind: 'playbook', id: 'c3', world: 3, title: 'Checkpoint: the database', team: 'Data',
    ticket: 'Write a playbook for the database servers: install postgresql-server, start postgresql (and at boot), and put "Database server: authorised staff only" in /etc/motd. It must be safe to run again.',
    aha: 'Plays, tasks in order, become, idempotent: a real playbook.',
    hosts: [...webs(2), ...dbs(2)],
    plays: [{ hosts: ['all', 'webservers', 'dbservers'], become: false }],
    cards: [C.dnf(['postgresql-server', 'mariadb-server']), C.service(['postgresql', 'mariadb']), C.copy(['Database server: authorised staff only', 'Welcome'], ['/etc/motd']), C.command(['systemctl start postgresql'])],
    goals: [{ kind: 'svc', where: 'dbservers', name: 'postgresql', running: true, enabled: true }, { kind: 'file', where: 'dbservers', path: '/etc/motd', contains: 'authorised staff only' }, { kind: 'pkg', where: 'webservers', name: 'postgresql-server', present: false }],
    solution: [{ name: 'Databases', hosts: 'dbservers', become: true, tasks: [T('dnf', { name: 'postgresql-server', state: 'present' }), T('service', { name: 'postgresql', state: 'started', enabled: 'true' }), T('copy', { content: 'Database server: authorised staff only', dest: '/etc/motd' })] }],
    par: 3, requireIdempotent: true,
  },
  {
    kind: 'playbook', id: 'c4', world: 4, title: 'Checkpoint: everyone, everywhere', team: 'Data',
    ticket: 'One play on all hosts. Give sam and priya accounts everywhere, and install chrony on the Red Hat hosts only (two old ones run Ubuntu).',
    aha: 'Loops and conditions together: one play, every kind of host.',
    hosts: [...webs(2), H('old1', ['webservers'], 'web · Ubuntu', { os: 'Debian' }), ...dbs(1)],
    plays: [{ hosts: ['all'], become: true }],
    cards: [C.user(['{{ item }}', 'sam'], ['users'], { loop: [['sam'], ['sam', 'priya']] }), C.dnf(['chrony'], ['present'], { when: ['', 'ansible_facts[\'os_family\'] == "Debian"', 'ansible_facts[\'os_family\'] == "RedHat"'] })],
    goals: [{ kind: 'user', where: 'all', name: 'sam' }, { kind: 'user', where: 'all', name: 'priya' }, { kind: 'pkg', where: 'web1:web2:db1', name: 'chrony' }],
    solution: [{ name: 'Everyone', hosts: 'all', become: true, tasks: [T('user', { name: '{{ item }}', groups: 'users', state: 'present' }, { loop: ['sam', 'priya'] }), T('dnf', { name: 'chrony', state: 'present' }, { when: 'ansible_facts[\'os_family\'] == "RedHat"' })] }],
    par: 2,
  },
  {
    kind: 'playbook', id: 'c5', world: 5, title: 'Checkpoint: config day', team: 'Web',
    ticket: 'Give every web server its own /etc/motd from motd.j2, and ship nginx.conf. nginx restarts once, only if nginx.conf changed. Safe to run again.',
    aha: 'Templates and handlers: every host its own file, and no restart for nothing.',
    hosts: webs(3, ['webservers'], { packages: ['nginx'], services: { nginx: { running: true, enabled: true } }, files: { '/etc/nginx/nginx.conf': { content: '# old' } } }),
    plays: [{ hosts: ['webservers'], become: true }],
    cards: [C.template(['motd.j2'], ['/etc/motd'], { notify: ['', 'Restart nginx'] }), C.copySrc(['nginx.conf'], ['/etc/nginx/nginx.conf'], { notify: ['', 'Restart nginx'] }), C.service(['nginx'], ['restarted'])],
    handlerCards: [{ ...C.service(['nginx'], ['restarted']), label: 'Restart nginx (handler)', name: ['Restart nginx'], max: 1 }],
    files: { 'nginx.conf': '# nginx.conf\n# shop v3' }, templates: { 'motd.j2': 'This is {{ inventory_hostname }}' },
    goals: [{ kind: 'file', where: 'webservers', path: '/etc/motd', contains: 'This is {host}', perHost: true }, { kind: 'file', where: 'webservers', path: '/etc/nginx/nginx.conf', contains: 'shop v3' }, { kind: 'restarts', where: 'webservers', name: 'nginx', min: 1, max: 1 }],
    solution: [{ name: 'Config day', hosts: 'webservers', become: true, tasks: [T('template', { src: 'motd.j2', dest: '/etc/motd' }), T('copy', { src: 'nginx.conf', dest: '/etc/nginx/nginx.conf' }, { notify: 'Restart nginx' })], handlers: [T('service', { name: 'nginx', state: 'restarted' }, { name: 'Restart nginx' })] }],
    par: 2, requireIdempotent: true,
  },
  {
    kind: 'template', id: 'c6', world: 6, title: 'Checkpoint: open for customers', team: 'Platform',
    ticket: 'Build a template that opens the firewall for web traffic on the production web servers, and launch it.',
    aha: 'The right inventory, playbook, credential and execution environment, chosen by you.',
    hosts: [...webs(3), ...dbs(1), H('test-web1', ['webservers'], 'web · test'), H('test-db1', ['dbservers'], 'database · test')],
    org: ORG, fields: ['jobType', 'inventory', 'project', 'playbook', 'credential', 'ee'],
    start: { name: 'Open the firewall', jobType: 'Run' },
    goals: [{ kind: 'firewall', where: 'web1:web2:web3', service: 'http' }],
    solution: { name: 'Open the firewall', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'firewall.yml', credential: 'Server SSH key', ee: 'Supported execution environment' },
  },
  {
    kind: 'workflow', id: 'c7', world: 7, title: 'Checkpoint: the nightly backup', team: 'Payments',
    ticket: 'Back up the database, then check the backup. If either step fails, page the on-call person. If the check worked, post "backup OK" to chat.',
    aha: 'Success, fail and always links, chosen for each path.',
    nodes: [{ id: 'backup', kind: 'job', label: 'Back up the database' }, { id: 'verify', kind: 'job', label: 'Check the backup' }, { id: 'page', kind: 'job', label: 'Page on-call' }, { id: 'chat', kind: 'job', label: 'Post "backup OK"' }],
    start: [],
    scenarios: [
      { name: 'All good', expect: { verify: 'successful', page: 'notRun', chat: 'successful' } },
      { name: 'Backup fails', fail: ['backup'], expect: { verify: 'notRun', page: 'successful', chat: 'notRun' } },
      { name: 'Check fails', fail: ['verify'], expect: { page: 'successful', chat: 'notRun' } },
    ],
    solution: [{ from: 'backup', to: 'verify', type: 'success' }, { from: 'backup', to: 'page', type: 'failure' }, { from: 'verify', to: 'page', type: 'failure' }, { from: 'verify', to: 'chat', type: 'success' }],
  },
];

const Q = (q: string, choices: string[], answer: number, why: string, yaml?: string): Question => ({ q, choices, answer, why, yaml });

export const CHECKPOINTS: Checkpoint[] = [
  { world: 1, pass: 4, final: 'c1', questions: [
    Q('What is an inventory?', ['A list of the hosts Ansible manages, in groups', 'A list of software to install', 'The machine Ansible runs on', 'A log of past runs'], 0, 'The inventory lists your hosts and sorts them into groups.'),
    Q('Which machine does Ansible run on?', ['Every host', 'The control node', 'The database server', 'Any group'], 1, 'Ansible runs on the control node and reaches the hosts over SSH.'),
    Q('What must be installed on a host before Ansible can manage it?', ['An Ansible agent', 'Nothing extra: SSH and Python are enough', 'A web server', 'A copy of the inventory'], 1, 'Ansible is agentless: it logs in over SSH and needs Python on the host for most modules.'),
    Q('Which hosts does the group all contain?', ['Only hosts with no group', 'Every host in the inventory', 'Only web servers', 'The control node'], 1, 'all always holds every host. ungrouped holds the ones in no other group.'),
    Q('A ping comes back UNREACHABLE for db2. What does that mean?', ['db2 has no database', 'Ansible could not connect to db2 at all', 'db2 is in the wrong group', 'The ping module is missing'], 1, 'Unreachable: no connection, so nothing ran on that host.'),
  ] },
  { world: 2, pass: 4, final: 'c2', questions: [
    Q('What is a task?', ['A host', 'One step: a module and its arguments', 'A group of hosts', 'A playbook file'], 1, 'A task calls one module with the options you give it.'),
    Q('A task shows green "ok" on a host. What happened?', ['It failed', 'It changed the host', 'The host was already right, nothing changed', 'It was skipped'], 2, 'ok means already in the state you asked for.'),
    Q('Installing a package fails with "This command has to be run under the root user." What is the fix?', ['Use a different package name', 'Turn on become', 'Ping the host first', 'Add the host to a group'], 1, 'become runs the task with administrator (root) rights through sudo.'),
    Q('What is ansible.builtin.dnf?', ['A host name', 'The full name of a module: collection, then module', 'A group', 'A variable'], 1, 'That is the module\'s fully qualified collection name (FQCN).'),
    Q('Starting nginx on db1 fails with "Could not find the requested service nginx". Why?', ['nginx is not installed on db1', 'db1 is unreachable', 'nginx is already running', 'become is on'], 0, 'A service only exists once the package that brings it is installed.'),
  ] },
  { world: 3, pass: 4, final: 'c3', questions: [
    Q('What does this YAML describe?', ['One play with one task', 'Two plays', 'An inventory', 'A variable'], 0, 'A play (name, hosts, tasks) with one task under tasks:.', '- name: Web\n  hosts: webservers\n  tasks:\n    - name: Install nginx\n      ansible.builtin.dnf:\n        name: nginx'),
    Q('In what order do tasks run?', ['All at once', 'Top to bottom, each finishing on every host first', 'Bottom to top', 'In random order'], 1, 'Each task runs on every host before the next task starts.'),
    Q('You run a playbook twice. The second PLAY RECAP shows changed=0 on every host. What does that tell you?', ['It failed', 'The playbook is idempotent: everything was already right', 'Nothing ran', 'The hosts are unreachable'], 1, 'Idempotent: a second run changes nothing.'),
    Q('web1 : ok=3 changed=1 unreachable=0 failed=0 skipped=0 … How many tasks changed web1?', ['3', '1', '0', '4'], 1, 'changed=1: one task changed something on web1.'),
    Q('A task fails on web3 only. What happens to web1 and web2?', ['They stop too', 'They carry on with the next tasks', 'They are rolled back', 'They become unreachable'], 1, 'Ansible stops the failed host and carries on with the others.'),
  ] },
  { world: 4, pass: 4, final: 'c4', questions: [
    Q('How do you use a variable called app in a task?', ['$app', '{{ app }}', '<app>', '(app)'], 1, 'Ansible uses Jinja2: {{ app }}. Quote it if the value starts with {{.'),
    Q('Which line is a correct when condition?', ['when: "{{ ansible_facts[\'os_family\'] }}" == "RedHat"', 'when: ansible_facts[\'os_family\'] == "RedHat"', 'when: os_family = RedHat', 'if: RedHat'], 1, 'when takes a raw Jinja2 expression, without {{ }}.'),
    Q('A task with a when condition did not run on a host. What colour shows there?', ['Green, ok', 'Yellow, changed', 'Cyan, skipped', 'Red, failed'], 2, 'Skipped tasks are cyan.'),
    Q('Where do variables for every host in the webservers group belong?', ['group_vars/webservers', 'host_vars/webservers', 'roles/webservers', 'templates/webservers'], 0, 'group_vars/<group> holds variables for every host in that group.'),
    Q('In a loop, what is {{ item }}?', ['The host name', 'The current item of the list', 'The first item only', 'A fact'], 1, 'item is the current element of loop:.'),
  ] },
  { world: 5, pass: 4, final: 'c5', questions: [
    Q('When does a handler run?', ['Every run', 'When a task that changed something notifies it', 'Before every task', 'Only when a task fails'], 1, 'Only when notified by a task that reported changed.'),
    Q('Three tasks notify "Restart nginx" and all three changed. How many times does nginx restart?', ['Three', 'Once, at the end', 'Never', 'Once per task, straight away'], 1, 'A handler runs once, after the tasks, however many times it was notified.'),
    Q('What does a template do?', ['Copies a file exactly', 'Fills in {{ }} blanks for each host, then writes the file', 'Installs a package', 'Restarts a service'], 1, 'Templates are Jinja2 files filled in per host.'),
    Q('What is a role?', ['A user account', 'A packaged, reusable set of tasks, handlers, files and templates', 'A group of hosts', 'A credential'], 1, 'Roles package work in a standard layout to reuse it.'),
    Q('In a play with roles: and tasks:, which run first?', ['tasks', 'roles', 'They run together', 'Whichever is written first'], 1, 'Roles run before the play\'s own tasks.'),
  ] },
  { world: 6, pass: 4, final: 'c6', questions: [
    Q('In automation controller, what is a project?', ['A group of hosts', 'A collection of playbooks, usually from Git', 'A saved login', 'A container image'], 1, 'A project is where the controller gets playbooks.'),
    Q('Why keep the SSH key in a credential?', ['It runs faster', 'People can use it to run jobs without seeing it', 'It is required by YAML', 'So it can be printed in logs'], 1, 'Credentials are stored encrypted and used without being shown.'),
    Q('A job fails with "couldn\'t resolve module/action \'ansible.posix.firewalld\'". What do you change?', ['The inventory', 'The execution environment, to one that has that collection', 'The credential', 'The survey'], 1, 'Jobs run in an execution environment; it must contain the collections the playbook uses.'),
    Q('What happens when you launch a job template?', ['It is deleted', 'A job runs and its output is saved', 'The inventory syncs', 'Nothing until midnight'], 1, 'Each launch creates a job.'),
    Q('A survey answer is saved to the variable pkg. How does the playbook use it?', ['{{ pkg }}', 'survey.pkg', '$pkg', 'It cannot'], 0, 'Survey answers become extra variables, used like any variable.'),
  ] },
  { world: 7, pass: 4, final: 'c7', questions: [
    Q('A link is Run on fail. When does the next node run?', ['Always', 'Only if this node failed (or was denied)', 'Only if it worked', 'Never'], 1, 'Run on fail follows a failure or a denied approval.'),
    Q('Which link runs the next node whatever happened?', ['Run on success', 'Run on fail', 'Always run', 'None'], 2, 'Always run.'),
    Q('An approval times out. Which path does the workflow take?', ['Run on success', 'Run on fail', 'It waits forever', 'It restarts'], 1, 'A timed-out approval is denied, and follows the fail path.'),
    Q('A node has two parents and convergence All. When does it run?', ['When either parent finishes', 'When both parents finished and both links are satisfied', 'Straight away', 'Never'], 1, 'All waits for every parent.'),
    Q('Deploy failed, and its Run on fail link started Roll back, which worked. How does the workflow job end?', ['Failed', 'Successful', 'Canceled', 'Pending'], 1, 'The failure was handled by a fail path, so the workflow job is successful.'),
  ] },
];

/** The Expert exam: corners that trip up people who already use Ansible. */
export const EXPERT: Question[] = [
  Q('Hosts: web1, web2, web3 in webservers; web1, web2, db1 in production. Which hosts does webservers:&production:!web2 match?', ['web1', 'web1, web2', 'web1, web3', 'web1, db1'], 0, 'webservers AND production = web1, web2; then NOT web2 leaves web1.'),
  Q('app is "a" in group_vars/all, "b" in group_vars/webservers, "c" in the play\'s vars, and "d" with -e. What does web1 (in webservers) use?', ['a', 'b', 'c', 'd'], 3, 'Extra variables always win.'),
  Q('Same, without -e. What does web1 use?', ['a', 'b', 'c', 'Error'], 2, 'Play vars are above inventory group_vars.'),
  Q('Handlers A and B are listed A, B. A task notifies B, then a later task notifies A. Both changed. In what order do they run?', ['B then A', 'A then B', 'Only the last one', 'In parallel'], 1, 'Handlers run in the order listed under handlers:, not the order notified.'),
  Q('A looped task changes item 2 of 3 and notifies a handler. Does the handler run?', ['No: the task must change every item', 'Yes: one changed item is enough', 'Only for item 2', 'Three times'], 1, 'A looped task notifies if any item changed.'),
  Q('Which keeps the command module idempotent when it creates /opt/app/ready?', ['become: true', 'creates: /opt/app/ready', 'loop:', 'notify:'], 1, 'creates skips the command when the file already exists.'),
  Q('A task fails on web3 in play 1 of 2. Does web3 run play 2?', ['Yes', 'No: a failed host is dropped for the rest of the playbook', 'Only its handlers', 'Only if play 2 targets all'], 1, 'Failed hosts are removed for the rest of the playbook by default.'),
  Q('file with state: touch runs twice. The second run reports…', ['ok', 'changed', 'skipped', 'failed'], 1, 'touch updates the time stamp every time, so it always reports changed.'),
  Q('Workflow: A →(Run on success) C and B →(Run on success) C, C convergence Any. A fails, B works. Does C run?', ['No', 'Yes, because B\'s link is satisfied', 'Only if A is retried', 'It waits for approval'], 1, 'With Any, one satisfied parent link is enough.'),
  Q('A job template prompts for an inventory on launch and has no default. Can it be added to a workflow?', ['Yes', 'No', 'Only as a root node', 'Only with an approval'], 1, 'Templates that prompt for a credential or inventory without a default cannot be added to a workflow.'),
  Q('What does ansible.builtin.ping check?', ['ICMP reachability', 'That Ansible can log in and use Python on the host', 'Open ports', 'DNS'], 1, 'ping is not ICMP; it logs in and checks for usable Python.'),
  Q('Your play has gather_facts: false. A task uses ansible_facts[\'os_family\']. What happens?', ['It works as normal', 'The fact is undefined and the task fails', 'Facts are gathered anyway', 'It is skipped'], 1, 'Without fact gathering (or a setup task), ansible_facts is empty.'),
];
