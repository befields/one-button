// Worlds 6 to 8: automation controller, workflows, and Release Friday.
import { H, T, dbs, webs } from './kit.ts';
import type { Org } from '../engine/controller.ts';
import type { Level } from './types.ts';

const BUILTIN = ['ping', 'dnf', 'service', 'copy', 'template', 'user', 'file', 'debug', 'command', 'lineinfile'].map((m) => `ansible.builtin.${m}`);

const WEB = [{ name: 'Set up the web servers', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'nginx', state: 'present' }, { name: 'Install nginx' }), T('service', { name: 'nginx', state: 'started', enabled: 'true' }, { name: 'Start nginx' })] }];
const FIREWALL = [{ name: 'Open the web servers to customers', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'firewalld', state: 'present' }, { name: 'Install firewalld' }), T('service', { name: 'firewalld', state: 'started', enabled: 'true' }, { name: 'Start firewalld' }), T('firewalld', { service: 'http', permanent: 'true', immediate: 'true', state: 'enabled' }, { name: 'Let web traffic in' })] }];
const TOOLS = [{ name: 'Admin tools', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'git', state: 'present' }, { name: 'Install git' })] }];
const PACKAGE = [{ name: 'Install what the team asks for', hosts: 'all', become: true, tasks: [T('dnf', { name: '{{ pkg }}', state: 'present' }, { name: 'Install {{ pkg }}' })] }];

/** The Platform team's automation controller: the same objects in every World 6 ticket. */
export const ORG: Org = {
  projects: [
    { name: 'Shop playbooks', repo: 'git.example.com/pinecone/shop-automation.git', playbooks: { 'webserver.yml': WEB, 'firewall.yml': FIREWALL, 'install.yml': PACKAGE, 'tools.yml': TOOLS } },
    { name: 'Old scripts', repo: 'git.example.com/pinecone/old-scripts.git', playbooks: { 'cleanup.yml': [] } },
  ],
  inventories: [
    { name: 'Production', hosts: ['web1', 'web2', 'web3', 'db1'] },
    { name: 'Test', hosts: ['test-web1', 'test-db1'] },
  ],
  credentials: [
    { name: 'Server SSH key', kind: 'Machine', opens: ['Production', 'Test'] },
    { name: 'Git token', kind: 'Source Control', opens: [] },
  ],
  ees: [
    { name: 'Minimal execution environment', modules: BUILTIN },
    { name: 'Supported execution environment', modules: [...BUILTIN, 'ansible.posix.firewalld'] },
  ],
  templates: [],
};

const FLEET = [...webs(3), ...dbs(1), H('test-web1', ['webservers'], 'web · test'), H('test-db1', ['dbservers'], 'database · test')];
const fields = ['inventory', 'project', 'playbook', 'credential', 'ee'] as const;

export const W6_8: Level[] = [
  // ------------------------------------------------------------------ World 6: Automation Controller
  {
    kind: 'template', id: '6-1', world: 6, title: 'Your first job template', team: 'Platform',
    ticket: 'The Platform team wants a button anyone can press to set up the production web servers. Build a job template from the controller\'s parts, then launch it.',
    aha: 'A job template = a project\'s playbook + an inventory + a credential + an execution environment. Launching it runs a job.',
    terms: ['job template', 'project', 'credential', 'execution environment', 'job', 'launch'],
    hosts: FLEET, org: ORG, fields: [...fields],
    start: { name: 'Set up web servers', jobType: 'Run' },
    goals: [{ kind: 'svc', where: 'web1:web2:web3', name: 'nginx' }],
    solution: { name: 'Set up web servers', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'webserver.yml', credential: 'Server SSH key', ee: 'Minimal execution environment' },
    coach: [
      { text: 'Each socket takes one part. Start with the inventory: which hosts? The production ones.', target: 'field:inventory', expect: 'set' },
      { text: 'Project: where the playbooks live. Then pick webserver.yml from it.', target: 'field:project', expect: 'set' },
      { text: 'Credential: the login for the servers (an SSH key). Nobody using this button will ever see the key.', target: 'field:credential', expect: 'set' },
      { text: 'Execution environment: the container the job runs in. Minimal has every ansible.builtin module. Then press Launch.', target: 'button', expect: 'run' },
    ],
  },
  {
    kind: 'template', id: '6-2', world: 6, title: 'Wrong key', team: 'Platform',
    ticket: 'Someone built this template, but every host comes back unreachable. Find the wrong part and fix it.',
    aha: 'A job needs a Machine credential to log in to the hosts. A Source Control credential only opens Git.',
    hosts: FLEET, org: ORG, fields: [...fields],
    start: { name: 'Set up web servers', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'webserver.yml', credential: 'Git token', ee: 'Minimal execution environment' },
    goals: [{ kind: 'svc', where: 'web1:web2:web3', name: 'nginx' }],
    solution: { name: 'Set up web servers', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'webserver.yml', credential: 'Server SSH key', ee: 'Minimal execution environment' },
    hints: ['Launch it and read the message: Permission denied (publickey…) means the login failed.'],
  },
  {
    kind: 'template', id: '6-3', world: 6, title: 'Missing tools', team: 'Platform',
    ticket: 'Customers can\'t reach the web servers through the firewall. firewall.yml fixes it, but the job fails. Find out why.',
    aha: 'Jobs run inside an execution environment. If it lacks the collection a module comes from, Ansible can\'t find the module.',
    terms: ['collection'],
    hosts: FLEET, org: ORG, fields: [...fields],
    start: { name: 'Open the firewall', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'firewall.yml', credential: 'Server SSH key', ee: 'Minimal execution environment' },
    goals: [{ kind: 'firewall', where: 'web1:web2:web3', service: 'http' }],
    solution: { name: 'Open the firewall', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'firewall.yml', credential: 'Server SSH key', ee: 'Supported execution environment' },
    hints: ['ansible.posix.firewalld is not in ansible.builtin. Which execution environment has it?'],
  },
  {
    kind: 'template', id: '6-4', world: 6, title: 'Dry run on production', team: 'Platform',
    ticket: 'tools.yml installs git on the web servers. Show the team what it would change on production, without changing anything yet.',
    aha: 'Job type Check runs the job in check mode: it reports what would change and changes nothing.',
    terms: ['check mode'],
    hosts: FLEET, org: ORG, fields: ['jobType', ...fields],
    start: { name: 'Preview admin tools', jobType: 'Run', inventory: 'Production', project: 'Shop playbooks', playbook: 'tools.yml', credential: 'Server SSH key', ee: 'Minimal execution environment' },
    goals: [{ kind: 'pkg', where: 'web1:web2:web3', name: 'git', present: false }],
    solution: { name: 'Preview admin tools', jobType: 'Check', inventory: 'Production', project: 'Shop playbooks', playbook: 'tools.yml', credential: 'Server SSH key', ee: 'Minimal execution environment' },
    after: { q: 'The Check job shows changed on web1, web2 and web3. Is git installed on them now?', choices: ['Yes, on all three', 'No: Check only reports what would change', 'Only on web1'], answer: 1, why: 'Check is a dry run. Run the template with job type Run to really install it.' },
  },
  {
    kind: 'template', id: '6-5', world: 6, title: 'Ask at launch', team: 'Platform',
    ticket: 'The Data team needs different packages each week. install.yml installs whatever {{ pkg }} says. Add a survey so whoever launches it is asked which package. This week they want redis on the test servers.',
    aha: 'A survey asks questions at launch; each answer becomes an extra variable for the playbook.',
    terms: ['survey', 'extra variables'],
    hosts: FLEET, org: ORG, fields: ['inventory', 'survey'],
    start: { name: 'Install a package', jobType: 'Run', project: 'Shop playbooks', playbook: 'install.yml', credential: 'Server SSH key', ee: 'Minimal execution environment' },
    goals: [{ kind: 'pkg', where: 'test-web1:test-db1', name: 'redis' }, { kind: 'pkg', where: 'web1', name: 'redis', present: false }],
    solution: { name: 'Install a package', jobType: 'Run', inventory: 'Test', project: 'Shop playbooks', playbook: 'install.yml', credential: 'Server SSH key', ee: 'Minimal execution environment', survey: [{ variable: 'pkg', question: 'Which package?', type: 'multiplechoice', choices: ['redis', 'git', 'htop'] }] },
    answers: { pkg: 'redis' },
    hints: ['The survey\'s variable name must match the playbook: {{ pkg }}.'],
  },

  // ------------------------------------------------------------------ World 7: Workflows
  {
    kind: 'workflow', id: '7-1', world: 7, title: 'First things first', team: 'Payments',
    ticket: 'Before the payment servers are set up, the controller must pull the latest playbooks from Git. Set up only after that worked.',
    aha: 'Run on success: the next node runs only if this one worked.',
    terms: ['workflow job template', 'node', 'Run on success'],
    nodes: [{ id: 'sync', kind: 'sync', label: 'Get the latest playbooks' }, { id: 'setup', kind: 'job', label: 'Set up payment servers' }],
    start: [],
    scenarios: [
      { name: 'Everything works', expect: { sync: 'successful', setup: 'successful' } },
      { name: 'Git is down', fail: ['sync'], expect: { setup: 'notRun' } },
    ],
    solution: [{ from: 'sync', to: 'setup', type: 'success' }],
    linkTypes: ['success', 'failure', 'always'],
    coach: [
      { text: 'Drag from the right edge of "Get the latest playbooks" to "Set up payment servers" to link them (or click one, then the other).', target: 'node:sync', expect: 'link' },
      { text: 'Click the link to choose its type. Green is Run on success. Then press the button: it runs once for each scenario.', target: 'button', expect: 'run' },
    ],
  },
  {
    kind: 'workflow', id: '7-2', world: 7, title: 'Plan B', team: 'Payments',
    ticket: 'If deploying the new payment service fails, roll back to the old one straight away. If it works, leave it alone.',
    aha: 'Run on fail: the next node runs only if this one failed. Because the failure was handled, the workflow job still ends Successful.',
    terms: ['Run on fail'],
    nodes: [{ id: 'deploy', kind: 'job', label: 'Deploy payments v2' }, { id: 'rollback', kind: 'job', label: 'Roll back to v1' }],
    start: [{ from: 'deploy', to: 'rollback', type: 'success' }],
    scenarios: [
      { name: 'Deploy works', expect: { rollback: 'notRun' } },
      { name: 'Deploy fails', fail: ['deploy'], expect: { rollback: 'successful' }, status: 'successful' },
    ],
    solution: [{ from: 'deploy', to: 'rollback', type: 'failure' }],
  },
  {
    kind: 'workflow', id: '7-3', world: 7, title: 'Tell the team', team: 'Payments',
    ticket: 'Whatever happens with the deploy, post the result in the team chat.',
    aha: 'Always run: the next node runs whether this one worked or failed.',
    terms: ['Always run'],
    nodes: [{ id: 'deploy', kind: 'job', label: 'Deploy payments v2' }, { id: 'chat', kind: 'job', label: 'Post to team chat' }],
    start: [],
    scenarios: [
      { name: 'Deploy works', expect: { chat: 'successful' } },
      { name: 'Deploy fails', fail: ['deploy'], expect: { chat: 'successful' } },
    ],
    solution: [{ from: 'deploy', to: 'chat', type: 'always' }],
    order: [['deploy', 'chat']],
  },
  {
    kind: 'workflow', id: '7-4', world: 7, title: 'Ask first', team: 'Payments',
    ticket: 'After the tests pass, a manager must approve before production changes. If they say no, tell the team in chat. If the tests fail, stop there.',
    aha: 'An approval node waits for a person. A denial follows the Run on fail link.',
    terms: ['approval node'],
    nodes: [{ id: 'test', kind: 'job', label: 'Run the tests' }, { id: 'approve', kind: 'approval', label: 'Manager approves' }, { id: 'prod', kind: 'job', label: 'Deploy to production' }, { id: 'chat', kind: 'job', label: 'Post to team chat' }],
    start: [{ from: 'test', to: 'approve', type: 'success' }],
    scenarios: [
      { name: 'Approved', expect: { prod: 'successful', chat: 'notRun' } },
      { name: 'Manager says no', deny: ['approve'], expect: { prod: 'notRun', chat: 'successful' } },
      { name: 'Tests fail', fail: ['test'], expect: { approve: 'notRun', prod: 'notRun' } },
    ],
    solution: [{ from: 'test', to: 'approve', type: 'success' }, { from: 'approve', to: 'prod', type: 'success' }, { from: 'approve', to: 'chat', type: 'failure' }],
  },
  {
    kind: 'workflow', id: '7-5', world: 7, title: 'Wait for both', team: 'Payments',
    ticket: 'Set up the web and database servers at the same time. Run the smoke test only once both are done and both worked.',
    aha: 'Convergence All makes a node wait for every parent. Any (the default) would start as soon as one finished.',
    terms: ['convergence'],
    nodes: [{ id: 'web', kind: 'job', label: 'Set up web servers' }, { id: 'db', kind: 'job', label: 'Set up databases' }, { id: 'smoke', kind: 'job', label: 'Smoke test', convergence: 'any' }],
    start: [{ from: 'web', to: 'smoke', type: 'success' }, { from: 'db', to: 'smoke', type: 'success' }],
    scenarios: [
      { name: 'Both work', expect: { smoke: 'successful' } },
      { name: 'Database fails', fail: ['db'], expect: { smoke: 'notRun' } },
      { name: 'Web fails', fail: ['web'], expect: { smoke: 'notRun' } },
    ],
    solution: [{ from: 'web', to: 'smoke', type: 'success' }, { from: 'db', to: 'smoke', type: 'success' }],
    convergible: ['smoke'], solutionConvergence: { smoke: 'all' },
    hints: ['Click the Smoke test node to switch its convergence between Any and All.'],
  },

  // ------------------------------------------------------------------ World 8: Release Friday
  {
    kind: 'workflow', id: 'F', world: 8, title: 'Release Friday', team: 'Every team',
    ticket: 'The big one. Get the latest playbooks, set up the servers, test, get approval, deploy. If the deploy fails, roll back. The team must hear about it whenever the tests fail, the manager says no, or the deploy finishes, whether it worked or not.',
    aha: 'One button now releases the whole shop, and every way it can go wrong has a path.',
    nodes: [
      { id: 'sync', kind: 'sync', label: 'Get the latest playbooks' }, { id: 'setup', kind: 'job', label: 'Set up servers' }, { id: 'test', kind: 'job', label: 'Run the tests' },
      { id: 'approve', kind: 'approval', label: 'Manager approves' }, { id: 'deploy', kind: 'job', label: 'Deploy to production' }, { id: 'rollback', kind: 'job', label: 'Roll back' }, { id: 'chat', kind: 'job', label: 'Post to team chat' },
    ],
    start: [],
    scenarios: [
      { name: 'A perfect Friday', expect: { deploy: 'successful', rollback: 'notRun', chat: 'successful' } },
      { name: 'The tests fail', fail: ['test'], expect: { approve: 'notRun', deploy: 'notRun', chat: 'successful' } },
      { name: 'The manager says no', deny: ['approve'], expect: { deploy: 'notRun', chat: 'successful' } },
      { name: 'The deploy fails', fail: ['deploy'], expect: { rollback: 'successful', chat: 'successful' } },
    ],
    solution: [
      { from: 'sync', to: 'setup', type: 'success' }, { from: 'setup', to: 'test', type: 'success' }, { from: 'test', to: 'approve', type: 'success' },
      { from: 'approve', to: 'deploy', type: 'success' }, { from: 'deploy', to: 'rollback', type: 'failure' },
      { from: 'test', to: 'chat', type: 'failure' }, { from: 'approve', to: 'chat', type: 'failure' }, { from: 'deploy', to: 'chat', type: 'always' },
    ],
    order: [['deploy', 'chat'], ['test', 'chat']],
  },
];
