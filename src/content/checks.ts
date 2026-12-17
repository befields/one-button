// Storms: the end of each world. The UI asks a few of each storm's questions against the clock,
// then plays its final level with no coach and no hints. Also the Lighthouse trials (Harbour
// master mode) for people who already know Ansible.
import { C, H, T, dbs, webs } from './kit.ts';
import { ORG } from './w6-8.ts';
import type { Checkpoint, Level, Question } from './types.ts';

const stalls = (n: number, groups = ['webservers'], extra = {}) => webs(n, groups, extra).map((h) => ({ ...h, role: 'stall · web' }));
const gates = (n: number, groups = ['dbservers'], extra = {}) => dbs(n, groups, extra).map((h) => ({ ...h, role: 'tickets · database' }));

export const FINALS: Level[] = [
  {
    kind: 'inventory', id: 'c1', world: 1, title: 'Storm 1: Washed ashore', team: 'Ferry Master',
    ticket: 'Three new servers washed in during the power flicker, and the ferry docks soon. Log every server under its heading, then ping them all.',
    aha: 'Every server in the logbook, each under the right heading, all answering: the lighthouse can reach the whole isle.',
    hosts: [...stalls(3, []), ...gates(2, []), H('lights1', [], 'light show')],
    groups: ['webservers', 'dbservers', 'lights'], ping: 'all', aim: ['all', 'webservers', 'lights'],
    goals: [...['web1', 'web2', 'web3'].map((h) => ({ kind: 'group' as const, host: h, groups: ['webservers'] })), ...['db1', 'db2'].map((h) => ({ kind: 'group' as const, host: h, groups: ['dbservers'] })), { kind: 'group', host: 'lights1', groups: ['lights'] }, { kind: 'pinged', where: 'all' }],
    solution: { web1: ['webservers'], web2: ['webservers'], web3: ['webservers'], db1: ['dbservers'], db2: ['dbservers'], lights1: ['lights'] },
  },
  {
    kind: 'adhoc', id: 'c2', world: 2, title: 'Storm 2: Clocks adrift', team: 'Gatekeeper',
    ticket: 'The storm knocked every clock out of step, and the gates are rejecting good tickets. Install chrony on every server.',
    aha: 'One order, the right servers, the keeper\'s key turned.',
    hosts: [...stalls(3), ...gates(2)],
    patterns: ['webservers', 'dbservers', 'all'],
    cards: [C.dnf(['chrony', 'chronyd'], ['absent', 'present'])],
    goals: [{ kind: 'pkg', where: 'all', name: 'chrony' }],
    solution: { pattern: 'all', task: T('dnf', { name: 'chrony', state: 'present' }, { become: true }) },
  },
  {
    kind: 'playbook', id: 'c3', world: 3, title: 'Storm 3: The ticket office', team: 'Gatekeeper',
    ticket: 'The ticket servers need postgresql-server, postgresql running (and after a restart), and "Ticket office: crew only" in /etc/motd. The recipe must be safe to run again.',
    aha: 'Plays, tasks in order, become, idempotent: a real playbook.',
    hosts: [...stalls(2), ...gates(2)],
    plays: [{ hosts: ['all', 'webservers', 'dbservers'], become: false }],
    cards: [C.dnf(['postgresql-server', 'mariadb-server']), C.service(['postgresql', 'mariadb']), C.copy(['Ticket office: crew only', 'Welcome'], ['/etc/motd']), C.command(['systemctl start postgresql'])],
    goals: [{ kind: 'svc', where: 'dbservers', name: 'postgresql', running: true, enabled: true }, { kind: 'file', where: 'dbservers', path: '/etc/motd', contains: 'crew only' }, { kind: 'pkg', where: 'webservers', name: 'postgresql-server', present: false }],
    solution: [{ name: 'Ticket servers', hosts: 'dbservers', become: true, tasks: [T('dnf', { name: 'postgresql-server', state: 'present' }), T('service', { name: 'postgresql', state: 'started', enabled: 'true' }), T('copy', { content: 'Ticket office: crew only', dest: '/etc/motd' })] }],
    par: 3, requireIdempotent: true,
  },
  {
    kind: 'playbook', id: 'c4', world: 4, title: 'Storm 4: Every island', team: 'Mayor',
    ticket: 'One play on every server: accounts for baker and ferry everywhere, and chrony on the Red Hat towers only. hut1 is a Debian hut.',
    aha: 'Loops and conditions together: one play, every kind of server.',
    hosts: [...stalls(2), H('hut1', ['webservers'], 'stall · Debian hut', { os: 'Debian' }), ...gates(1)],
    plays: [{ hosts: ['all'], become: true }],
    cards: [C.user(['{{ item }}', 'baker'], ['users'], { loop: [['baker'], ['baker', 'ferry']] }), C.dnf(['chrony'], ['present'], { when: ['', 'ansible_facts[\'os_family\'] == "Debian"', 'ansible_facts[\'os_family\'] == "RedHat"'] })],
    goals: [{ kind: 'user', where: 'all', name: 'baker' }, { kind: 'user', where: 'all', name: 'ferry' }, { kind: 'pkg', where: 'web1:web2:db1', name: 'chrony' }],
    solution: [{ name: 'Every island', hosts: 'all', become: true, tasks: [T('user', { name: '{{ item }}', groups: 'users', state: 'present' }, { loop: ['baker', 'ferry'] }), T('dnf', { name: 'chrony', state: 'present' }, { when: 'ansible_facts[\'os_family\'] == "RedHat"' })] }],
    par: 2,
  },
  {
    kind: 'playbook', id: 'c5', world: 5, title: 'Storm 5: Signs and bells', team: 'Baker',
    ticket: 'Give every stall its own /etc/motd from motd.j2, and ship nginx.conf. nginx restarts once, only if nginx.conf changed, and the recipe is safe to run again.',
    aha: 'Templates and handlers: every server its own file, and no restart for nothing.',
    hosts: stalls(3, ['webservers'], { packages: ['nginx'], services: { nginx: { running: true, enabled: true } }, files: { '/etc/nginx/nginx.conf': { content: '# old' } } }),
    plays: [{ hosts: ['webservers'], become: true }],
    cards: [C.template(['motd.j2'], ['/etc/motd'], { notify: ['', 'Restart nginx'] }), C.copySrc(['nginx.conf'], ['/etc/nginx/nginx.conf'], { notify: ['', 'Restart nginx'] }), C.service(['nginx'], ['restarted'])],
    handlerCards: [{ ...C.service(['nginx'], ['restarted']), label: 'Restart nginx (bell)', name: ['Restart nginx'], max: 1 }],
    files: { 'nginx.conf': '# nginx.conf\n# festival v3' }, templates: { 'motd.j2': 'This is {{ inventory_hostname }}' },
    goals: [{ kind: 'file', where: 'webservers', path: '/etc/motd', contains: 'This is {host}', perHost: true }, { kind: 'file', where: 'webservers', path: '/etc/nginx/nginx.conf', contains: 'festival v3' }, { kind: 'restarts', where: 'webservers', name: 'nginx', min: 1, max: 1 }],
    solution: [{ name: 'Signs and bells', hosts: 'webservers', become: true, tasks: [T('template', { src: 'motd.j2', dest: '/etc/motd' }), T('copy', { src: 'nginx.conf', dest: '/etc/nginx/nginx.conf' }, { notify: 'Restart nginx' })], handlers: [T('service', { name: 'nginx', state: 'restarted' }, { name: 'Restart nginx' })] }],
    par: 2, requireIdempotent: true,
  },
  {
    kind: 'template', id: 'c6', world: 6, title: 'Storm 6: Open the gates', team: 'Gatekeeper',
    ticket: 'Visitors are stuck outside the firewall. Build a button that opens it for web traffic on the live stalls, and press it.',
    aha: 'The right inventory, playbook, credential and execution environment, chosen by you.',
    hosts: [...stalls(3), ...gates(1), H('test-web1', ['webservers'], 'stall · test'), H('test-db1', ['dbservers'], 'tickets · test')],
    org: ORG, fields: ['jobType', 'inventory', 'project', 'playbook', 'credential', 'ee'],
    start: { name: 'Open the firewall', jobType: 'Run' },
    goals: [{ kind: 'firewall', where: 'web1:web2:web3', service: 'http' }],
    solution: { name: 'Open the firewall', jobType: 'Run', inventory: 'Production', project: 'Festival recipes', playbook: 'firewall.yml', credential: 'Lighthouse SSH key', ee: 'Supported execution environment' },
  },
  {
    kind: 'workflow', id: 'c7', world: 7, title: 'Storm 7: The dress rehearsal', team: 'Gatekeeper',
    ticket: 'Back up the ticket database, then check the backup. If either step fails, wake the keeper; if the check worked, tell the town "tickets are safe".',
    aha: 'Success, fail and always rails, chosen for each path.',
    nodes: [{ id: 'backup', kind: 'job', label: 'Back up the tickets' }, { id: 'verify', kind: 'job', label: 'Check the backup' }, { id: 'page', kind: 'job', label: 'Wake the keeper' }, { id: 'chat', kind: 'job', label: 'Tell the town "tickets are safe"' }],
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
  { world: 1, pass: 3, final: 'c1', questions: [
    Q('What is the inventory (the keeper\'s logbook)?', ['A list of the hosts Ansible manages, in groups', 'A list of software to install', 'The machine Ansible runs on', 'A log of past runs'], 0, 'The inventory lists your hosts and sorts them into groups.'),
    Q('Which machine does Ansible run on?', ['Every host', 'The control node: the lighthouse', 'The ticket database', 'Any group'], 1, 'Ansible runs on the control node and reaches the hosts over SSH.'),
    Q('What must be installed on a stall server before Ansible can manage it?', ['An Ansible agent', 'Nothing extra: SSH and Python are enough', 'A web server', 'A copy of the inventory'], 1, 'Ansible is agentless: it logs in over SSH and needs Python on the host for most modules.'),
    Q('Which hosts does the group all contain?', ['Only hosts with no group', 'Every host in the inventory', 'Only the stalls', 'The control node'], 1, 'all always holds every host. ungrouped holds the ones in no other group.'),
    Q('A ping comes back UNREACHABLE for db2. What does that mean?', ['db2 has no database', 'Ansible could not connect to db2 at all', 'db2 is in the wrong group', 'The ping module is missing'], 1, 'Unreachable: no connection, so nothing ran on that host.'),
  ] },
  { world: 2, pass: 3, final: 'c2', questions: [
    Q('What is a task?', ['A host', 'One step: a module and its options', 'A group of hosts', 'A playbook file'], 1, 'A task calls one module with the options you give it.'),
    Q('A stall\'s lantern shows green, "ok". What happened?', ['It failed', 'It changed the host', 'The host was already right, nothing changed', 'It was skipped'], 2, 'ok means already the way you asked.'),
    Q('Installing a package fails with "This command has to be run under the root user." What is the fix?', ['Use a different package name', 'Turn on become', 'Ping the host first', 'Add the host to a group'], 1, 'become runs the task with administrator (root) rights through sudo.'),
    Q('What is ansible.builtin.dnf?', ['A host name', 'The full name of a module: collection, then module', 'A group', 'A variable'], 1, 'That is the module\'s fully qualified collection name (FQCN).'),
    Q('After a power flicker, nginx stayed off on web2. Which option would have brought it back?', ['state: restarted', 'enabled: true', 'become: false', 'state: absent'], 1, 'enabled: true makes a service start again whenever the server starts.'),
  ] },
  { world: 3, pass: 3, final: 'c3', questions: [
    Q('What does the back of this recipe card describe?', ['One play with one task', 'Two plays', 'An inventory', 'A variable'], 0, 'A play (name, hosts, tasks) with one task under tasks:.', '- name: Food stalls\n  hosts: webservers\n  tasks:\n    - name: Install nginx\n      ansible.builtin.dnf:\n        name: nginx'),
    Q('In what order do tasks run?', ['All at once', 'Top to bottom, each finishing on every host first', 'Bottom to top', 'In random order'], 1, 'Each task runs on every host before the next task starts.'),
    Q('You press the button twice. The second PLAY RECAP shows changed=0 on every host. What does that tell you?', ['It failed', 'The playbook is idempotent: everything was already right', 'Nothing ran', 'The hosts are unreachable'], 1, 'Idempotent: a second run changes nothing.'),
    Q('web1 : ok=3 changed=1 unreachable=0 failed=0 skipped=0 … How many tasks changed web1?', ['3', '1', '0', '4'], 1, 'changed=1: one task changed something on web1.'),
    Q('A task fails on web3 only. What happens to web1 and web2?', ['They stop too', 'They carry on with the next tasks', 'They are rolled back', 'They become unreachable'], 1, 'Ansible stops the failed host and carries on with the others.'),
  ] },
  { world: 4, pass: 3, final: 'c4', questions: [
    Q('How do you use a variable called app in a task?', ['$app', '{{ app }}', '<app>', '(app)'], 1, 'Ansible uses Jinja2: {{ app }}. Quote it if the value starts with {{.'),
    Q('Which line is a correct when condition?', ['when: "{{ ansible_facts[\'os_family\'] }}" == "RedHat"', 'when: ansible_facts[\'os_family\'] == "RedHat"', 'when: os_family = RedHat', 'if: RedHat'], 1, 'when takes a raw Jinja2 expression, without {{ }}.'),
    Q('A task with a when condition did not run on a Debian hut. What colour is its lantern?', ['Green, ok', 'Yellow, changed', 'Cyan, skipped', 'Red, failed'], 2, 'Skipped tasks are cyan.'),
    Q('Where do variables for every host in the webservers group belong?', ['group_vars/webservers', 'host_vars/webservers', 'roles/webservers', 'templates/webservers'], 0, 'group_vars/<group> holds variables for every host in that group.'),
    Q('In a loop, what is {{ item }}?', ['The host name', 'The current item of the list', 'The first item only', 'A fact'], 1, 'item is the current element of loop:.'),
  ] },
  { world: 5, pass: 3, final: 'c5', questions: [
    Q('When does a handler (a bell) ring?', ['Every run', 'When a task that changed something notifies it', 'Before every task', 'Only when a task fails'], 1, 'Only when notified by a task that reported changed.'),
    Q('Three tasks notify "Restart nginx" and all three changed. How many times does nginx restart?', ['Three', 'Once, at the end', 'Never', 'Once per task, straight away'], 1, 'A handler runs once, after the tasks, however many times it was notified.'),
    Q('What does a template do?', ['Copies a file exactly', 'Fills in {{ }} blanks for each host, then writes the file', 'Installs a package', 'Restarts a service'], 1, 'Templates are Jinja2 files filled in per host.'),
    Q('What is a role?', ['A user account', 'A packaged, reusable set of tasks, handlers, files and templates', 'A group of hosts', 'A credential'], 1, 'Roles package work in a standard layout to reuse it.'),
    Q('In a play with roles: and tasks:, which run first?', ['tasks', 'roles', 'They run together', 'Whichever is written first'], 1, 'Roles run before the play\'s own tasks.'),
  ] },
  { world: 6, pass: 3, final: 'c6', questions: [
    Q('In automation controller, what is a project?', ['A group of hosts', 'A collection of playbooks, usually from Git', 'A saved login', 'A container image'], 1, 'A project is where the controller gets playbooks.'),
    Q('Why keep the SSH key in a credential?', ['It runs faster', 'Islanders can use it to run jobs without seeing it', 'It is required by YAML', 'So it can be printed in logs'], 1, 'Credentials are stored encrypted and used without being shown.'),
    Q('A job fails with "couldn\'t resolve module/action \'ansible.posix.firewalld\'". What do you change?', ['The inventory', 'The execution environment, to one that has that collection', 'The credential', 'The survey'], 1, 'Jobs run in an execution environment; it must contain the collections the playbook uses.'),
    Q('What happens when the Baker launches a job template?', ['It is deleted', 'A job runs and its output is saved', 'The inventory syncs', 'Nothing until midnight'], 1, 'Each launch creates a job.'),
    Q('A survey answer is saved to the variable pkg. How does the playbook use it?', ['{{ pkg }}', 'survey.pkg', '$pkg', 'It cannot'], 0, 'Survey answers become extra variables, used like any variable.'),
  ] },
  { world: 7, pass: 3, final: 'c7', questions: [
    Q('A rail is Run on fail. When does the next node run?', ['Always', 'Only if this node failed (or was denied)', 'Only if it worked', 'Never'], 1, 'Run on fail follows a failure or a denied approval.'),
    Q('Which rail runs the next node whatever happened?', ['Run on success', 'Run on fail', 'Always run', 'None'], 2, 'Always run.'),
    Q('The Mayor\'s approval times out. Which rail does the workflow take?', ['Run on success', 'Run on fail', 'It waits forever', 'It restarts'], 1, 'A timed-out approval is denied, and follows the fail path.'),
    Q('A node has two parents and convergence All. When does it run?', ['When either parent finishes', 'When both parents finished and both links are satisfied', 'Straight away', 'Never'], 1, 'All waits for every parent.'),
    Q('Go live failed, and its Run on fail rail started Roll back, which worked. How does the workflow job end?', ['Failed', 'Successful', 'Canceled', 'Pending'], 1, 'The failure was handled by a fail path, so the workflow job is successful.'),
  ] },
];

/** The Lighthouse trials (Harbour master mode): corners that trip up people who already use Ansible. */
export const EXPERT: Question[] = [
  Q('Hosts: web1, web2, web3 in webservers; web1, web2, db1 in production. Which hosts does webservers:&production:!web2 match?', ['web1', 'web1, web2', 'web1, web3', 'web1, db1'], 0, 'webservers AND production = web1, web2; then NOT web2 leaves web1.'),
  Q('app is "a" in group_vars/all, "b" in group_vars/webservers, "c" in the play\'s vars, and "d" with -e. What does web1 (in webservers) use?', ['a', 'b', 'c', 'd'], 3, 'Extra variables always win.'),
  Q('Same, without -e. What does web1 use?', ['a', 'b', 'c', 'Error'], 2, 'Play vars are above inventory group_vars.'),
  Q('Handlers A and B are listed A, B. A task notifies B, then a later task notifies A. Both changed. In what order do they run?', ['B then A', 'A then B', 'Only the last one', 'In parallel'], 1, 'Handlers run in the order listed under handlers:, not the order notified.'),
  Q('A looped task changes item 2 of 3 and notifies a handler. Does the handler run?', ['No: the task must change every item', 'Yes: one changed item is enough', 'Only for item 2', 'Three times'], 1, 'A looped task notifies if any item changed.'),
  Q('Which keeps the command module idempotent when it creates /opt/festival/ready?', ['become: true', 'creates: /opt/festival/ready', 'loop:', 'notify:'], 1, 'creates skips the command when the file already exists.'),
  Q('A task fails on web3 in play 1 of 2. Does web3 run play 2?', ['Yes', 'No: a failed host is dropped for the rest of the playbook', 'Only its handlers', 'Only if play 2 targets all'], 1, 'Failed hosts are removed for the rest of the playbook by default.'),
  Q('file with state: touch runs twice. The second run reports…', ['ok', 'changed', 'skipped', 'failed'], 1, 'touch updates the time stamp every time, so it always reports changed.'),
  Q('Workflow: A →(Run on success) C and B →(Run on success) C, C convergence Any. A fails, B works. Does C run?', ['No', 'Yes, because B\'s link is satisfied', 'Only if A is retried', 'It waits for approval'], 1, 'With Any, one satisfied parent link is enough.'),
  Q('A job template prompts for an inventory on launch and has no default. Can it be added to a workflow?', ['Yes', 'No', 'Only as a root node', 'Only with an approval'], 1, 'Templates that prompt for a credential or inventory without a default cannot be added to a workflow.'),
  Q('What does ansible.builtin.ping check?', ['ICMP reachability', 'That Ansible can log in and use Python on the host', 'Open ports', 'DNS'], 1, 'ping is not ICMP; it logs in and checks for usable Python.'),
  Q('Your play has gather_facts: false. A task uses ansible_facts[\'os_family\']. What happens?', ['It works as normal', 'The fact is undefined and the task fails', 'Facts are gathered anyway', 'It is skipped'], 1, 'Without fact gathering (or a setup task), ansible_facts is empty.'),
];
