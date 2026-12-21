// Worlds 6 to 8: buttons for everyone (automation controller), the rail yard (workflows), and
// Festival Night.
import { H, T, dbs, webs } from './kit.ts';
import type { Org } from '../engine/controller.ts';
import type { Level } from './types.ts';

const BUILTIN = ['ping', 'dnf', 'service', 'copy', 'template', 'user', 'file', 'debug', 'command', 'lineinfile'].map((m) => `ansible.builtin.${m}`);

const WEB = [{ name: 'Set up the food stalls', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'nginx', state: 'present' }, { name: 'Install nginx' }), T('service', { name: 'nginx', state: 'started', enabled: 'true' }, { name: 'Start nginx' })] }];
const FIREWALL = [{ name: 'Open the stalls to visitors', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'firewalld', state: 'present' }, { name: 'Install firewalld' }), T('service', { name: 'firewalld', state: 'started', enabled: 'true' }, { name: 'Start firewalld' }), T('firewalld', { service: 'http', permanent: 'true', immediate: 'true', state: 'enabled' }, { name: 'Let web traffic in' })] }];
const TOOLS = [{ name: 'Keeper tools', hosts: 'webservers', become: true, tasks: [T('dnf', { name: 'git', state: 'present' }, { name: 'Install git' })] }];
const PACKAGE = [{ name: 'Install what the islanders ask for', hosts: 'all', become: true, tasks: [T('dnf', { name: '{{ pkg }}', state: 'present' }, { name: 'Install {{ pkg }}' })] }];

/** The lighthouse's automation controller: the same objects in every World 6 level. */
export const ORG: Org = {
  projects: [
    { name: 'Festival recipes', repo: 'git.example.com/lantern-isles/festival-automation.git', playbooks: { 'webserver.yml': WEB, 'firewall.yml': FIREWALL, 'install.yml': PACKAGE, 'tools.yml': TOOLS } },
    { name: 'Old keeper\'s scripts', repo: 'git.example.com/lantern-isles/old-scripts.git', playbooks: { 'cleanup.yml': [] } },
  ],
  inventories: [
    { name: 'Production', hosts: ['web1', 'web2', 'web3', 'db1'] },
    { name: 'Test', hosts: ['test-web1', 'test-db1'] },
  ],
  credentials: [
    { name: 'Lighthouse SSH key', kind: 'Machine', opens: ['Production', 'Test'] },
    { name: 'Git token', kind: 'Source Control', opens: [] },
  ],
  ees: [
    { name: 'Minimal execution environment', modules: BUILTIN },
    { name: 'Supported execution environment', modules: [...BUILTIN, 'ansible.posix.firewalld'] },
  ],
  templates: [],
};

const FLEET = [...webs(3).map((h) => ({ ...h, role: 'stall · web' })), ...dbs(1).map((h) => ({ ...h, role: 'tickets · database' })), H('test-web1', ['webservers'], 'stall · test'), H('test-db1', ['dbservers'], 'tickets · test')];
const fields = ['inventory', 'project', 'playbook', 'credential', 'ee'] as const;
const SETUP = { name: 'Open the stalls', jobType: 'Run' as const, inventory: 'Production', project: 'Festival recipes', playbook: 'webserver.yml', credential: 'Lighthouse SSH key', ee: 'Minimal execution environment' };

export const W6_8: Level[] = [
  // ------------------------------------------------------------------ World 6: Buttons for Everyone
  {
    kind: 'template', id: '6-1', world: 6, title: 'Your first button', team: 'Baker',
    ticket: 'I want a button I can press myself to open the stalls. Build it from the lighthouse\'s parts, then press it.',
    aha: 'A job template = a project\'s playbook + an inventory + a credential + an execution environment. Launching it runs a job.',
    terms: ['job template', 'project', 'credential', 'execution environment', 'job', 'launch'],
    hosts: FLEET, org: ORG, fields: [...fields],
    start: { name: 'Open the stalls', jobType: 'Run' },
    goals: [{ kind: 'svc', where: 'web1:web2:web3', name: 'nginx' }],
    solution: { ...SETUP },
    coach: [
      { text: 'Each socket on the pedestal takes one part. Start with the inventory: which servers? The live ones, Production.', target: 'field:inventory', expect: 'set' },
      { text: 'Project: where the recipes come from. Then pick webserver.yml from it.', target: 'field:project', expect: 'set' },
      { text: 'Credential: the key to log in to the servers. It stays in the vault; the Baker never sees it.', target: 'field:credential', expect: 'set' },
      { text: 'Execution environment: the toolbox the job runs in. Minimal has every ansible.builtin module. Then press Launch.', target: 'button', expect: 'run' },
    ],
  },
  {
    kind: 'template', id: '6-2', world: 6, title: 'The wrong key', team: 'Baker',
    ticket: 'I pressed my button, but every stall came back unreachable. Which part is wrong?',
    aha: 'A job needs a Machine credential to log in to the hosts. A Source Control credential only opens Git.',
    hosts: FLEET, org: ORG, fields: [...fields],
    start: { ...SETUP, credential: 'Git token' },
    goals: [{ kind: 'svc', where: 'web1:web2:web3', name: 'nginx' }],
    solution: { ...SETUP },
    hints: ['Launch it and read the message: Permission denied (publickey…) means the login failed.'],
  },
  {
    kind: 'template', id: '6-3', world: 6, title: 'Missing tools', team: 'Gatekeeper',
    ticket: 'Visitors can\'t reach the stalls through the firewall. firewall.yml fixes it, but the job fails.',
    aha: 'Jobs run inside an execution environment. If it lacks the collection a module comes from, Ansible can\'t find the module.',
    terms: ['collection'],
    hosts: FLEET, org: ORG, fields: [...fields],
    start: { name: 'Open the firewall', jobType: 'Run', inventory: 'Production', project: 'Festival recipes', playbook: 'firewall.yml', credential: 'Lighthouse SSH key', ee: 'Minimal execution environment' },
    goals: [{ kind: 'firewall', where: 'web1:web2:web3', service: 'http' }],
    solution: { name: 'Open the firewall', jobType: 'Run', inventory: 'Production', project: 'Festival recipes', playbook: 'firewall.yml', credential: 'Lighthouse SSH key', ee: 'Supported execution environment' },
    hints: ['ansible.posix.firewalld is not in ansible.builtin. Which toolbox has it?'],
  },
  {
    kind: 'template', id: '6-4', world: 6, title: 'A dry run for the Mayor', team: 'Mayor',
    ticket: 'tools.yml installs git on the live stalls. Show me what it would change, without changing anything yet.',
    aha: 'Job type Check runs the job in check mode: it reports what would change and changes nothing.',
    terms: ['check mode'],
    hosts: FLEET, org: ORG, fields: ['jobType', ...fields],
    start: { name: 'Preview keeper tools', jobType: 'Run', inventory: 'Production', project: 'Festival recipes', playbook: 'tools.yml', credential: 'Lighthouse SSH key', ee: 'Minimal execution environment' },
    goals: [{ kind: 'pkg', where: 'web1:web2:web3', name: 'git', present: false }],
    solution: { name: 'Preview keeper tools', jobType: 'Check', inventory: 'Production', project: 'Festival recipes', playbook: 'tools.yml', credential: 'Lighthouse SSH key', ee: 'Minimal execution environment' },
    after: { q: 'The Check job shows changed on web1, web2 and web3. Is git installed on them now?', choices: ['Yes, on all three', 'No: Check only reports what would change', 'Only on web1'], answer: 1, why: 'Check is a dry run. Launch it with job type Run to really install it.' },
  },
  {
    kind: 'template', id: '6-5', world: 6, title: 'The button asks a question', team: 'Light Crew',
    ticket: 'My crew needs a different package each night. Add a survey that sets {{ pkg }} for install.yml, then install redis on the test servers.',
    aha: 'A survey asks questions at launch; each answer becomes an extra variable for the playbook.',
    terms: ['survey', 'extra variables'],
    hosts: FLEET, org: ORG, fields: ['inventory', 'survey'],
    start: { name: 'Install a package', jobType: 'Run', project: 'Festival recipes', playbook: 'install.yml', credential: 'Lighthouse SSH key', ee: 'Minimal execution environment' },
    goals: [{ kind: 'pkg', where: 'test-web1:test-db1', name: 'redis' }, { kind: 'pkg', where: 'web1', name: 'redis', present: false }],
    solution: { name: 'Install a package', jobType: 'Run', inventory: 'Test', project: 'Festival recipes', playbook: 'install.yml', credential: 'Lighthouse SSH key', ee: 'Minimal execution environment', survey: [{ variable: 'pkg', question: 'Which package?', type: 'multiplechoice', choices: ['redis', 'git', 'htop'] }] },
    answers: { pkg: 'redis' },
    hints: ['The survey\'s variable name must match the playbook: {{ pkg }}.'],
  },

  // ------------------------------------------------------------------ World 7: The Rail Yard
  {
    kind: 'workflow', id: '7-1', world: 7, title: 'First things first', team: 'Gatekeeper',
    ticket: 'Before the ticket gates are set up, the lighthouse must fetch the latest recipes. Set up only after that worked.',
    aha: 'Run on success: the orb rolls on only if this node worked.',
    terms: ['workflow job template', 'node', 'Run on success'],
    nodes: [{ id: 'sync', kind: 'sync', label: 'Get the latest recipes' }, { id: 'setup', kind: 'job', label: 'Set up the ticket gates' }],
    start: [],
    scenarios: [
      { name: 'Everything works', expect: { sync: 'successful', setup: 'successful' } },
      { name: 'Git is down', fail: ['sync'], expect: { setup: 'notRun' } },
    ],
    solution: [{ from: 'sync', to: 'setup', type: 'success' }],
    linkTypes: ['success', 'failure', 'always'],
    coach: [
      { text: 'Lay a rail: drag from the right edge of "Get the latest recipes" to "Set up the ticket gates" (or click one, then the other).', target: 'node:sync', expect: 'link' },
      { text: 'Click the rail to choose its colour. Green is Run on success. Then press the button: the orb rolls once for each scenario.', target: 'button', expect: 'run' },
    ],
  },
  {
    kind: 'workflow', id: '7-2', world: 7, title: 'Plan B', team: 'Gatekeeper',
    ticket: 'If the new ticket system fails to deploy, roll back to the old one straight away. If it works, leave it alone.',
    aha: 'Run on fail: the next node runs only if this one failed. Because the failure was handled, the workflow job still ends Successful.',
    terms: ['Run on fail'],
    nodes: [{ id: 'deploy', kind: 'job', label: 'Deploy tickets v2' }, { id: 'rollback', kind: 'job', label: 'Roll back to v1' }],
    start: [{ from: 'deploy', to: 'rollback', type: 'success' }],
    scenarios: [
      { name: 'Deploy works', expect: { rollback: 'notRun' } },
      { name: 'Deploy fails', fail: ['deploy'], expect: { rollback: 'successful' }, status: 'successful' },
    ],
    solution: [{ from: 'deploy', to: 'rollback', type: 'failure' }],
  },
  {
    kind: 'workflow', id: '7-3', world: 7, title: 'Tell the town', team: 'Mayor',
    ticket: 'Whatever happens with the deploy, tell the town how it went.',
    aha: 'Always run: the next node runs whether this one worked or failed.',
    terms: ['Always run'],
    nodes: [{ id: 'deploy', kind: 'job', label: 'Deploy tickets v2' }, { id: 'chat', kind: 'job', label: 'Tell the town' }],
    start: [],
    scenarios: [
      { name: 'Deploy works', expect: { chat: 'successful' } },
      { name: 'Deploy fails', fail: ['deploy'], expect: { chat: 'successful' } },
    ],
    solution: [{ from: 'deploy', to: 'chat', type: 'always' }],
    order: [['deploy', 'chat']],
  },
  {
    kind: 'workflow', id: '7-4', world: 7, title: 'Ask the Mayor', team: 'Mayor',
    ticket: 'After the tests pass, I must approve before the live servers change. If I say no, tell the town; if the tests fail, stop there.',
    aha: 'An approval node waits for a person. A denial follows the Run on fail rail.',
    terms: ['approval node'],
    nodes: [{ id: 'test', kind: 'job', label: 'Run the tests' }, { id: 'approve', kind: 'approval', label: 'Mayor approves' }, { id: 'prod', kind: 'job', label: 'Deploy to the live servers' }, { id: 'chat', kind: 'job', label: 'Tell the town' }],
    start: [{ from: 'test', to: 'approve', type: 'success' }],
    scenarios: [
      { name: 'Approved', expect: { prod: 'successful', chat: 'notRun' } },
      { name: 'The Mayor says no', deny: ['approve'], expect: { prod: 'notRun', chat: 'successful' } },
      { name: 'Tests fail', fail: ['test'], expect: { approve: 'notRun', prod: 'notRun' } },
    ],
    solution: [{ from: 'test', to: 'approve', type: 'success' }, { from: 'approve', to: 'prod', type: 'success' }, { from: 'approve', to: 'chat', type: 'failure' }],
  },
  {
    kind: 'workflow', id: '7-5', world: 7, title: 'Wait for both', team: 'Light Crew',
    ticket: 'Set up the stalls and the ticket servers at the same time. Test the light show only once both are done and both worked.',
    aha: 'Convergence All makes a node wait for every parent. Any (the default) would start as soon as one finished.',
    terms: ['convergence'],
    nodes: [{ id: 'web', kind: 'job', label: 'Set up the stalls' }, { id: 'db', kind: 'job', label: 'Set up the ticket servers' }, { id: 'smoke', kind: 'job', label: 'Test the light show', convergence: 'any' }],
    start: [{ from: 'web', to: 'smoke', type: 'success' }, { from: 'db', to: 'smoke', type: 'success' }],
    scenarios: [
      { name: 'Both work', expect: { smoke: 'successful' } },
      { name: 'Ticket servers fail', fail: ['db'], expect: { smoke: 'notRun' } },
      { name: 'Stalls fail', fail: ['web'], expect: { smoke: 'notRun' } },
    ],
    solution: [{ from: 'web', to: 'smoke', type: 'success' }, { from: 'db', to: 'smoke', type: 'success' }],
    convergible: ['smoke'], solutionConvergence: { smoke: 'all' },
    hints: ['Click "Test the light show" to switch its convergence between Any and All.'],
  },

  // ------------------------------------------------------------------ World 8: Festival Night
  {
    kind: 'workflow', id: 'F', world: 8, title: 'Festival Night', team: 'Mayor',
    ticket: 'The boats are coming: get the latest recipes, set up, test, ask me, then go live, and roll back if it fails. Tell the town if the tests fail, if I say no, and whenever going live finishes.',
    aha: 'One button now runs the whole festival, and every way it can go wrong has a rail.',
    nodes: [
      { id: 'sync', kind: 'sync', label: 'Get the latest recipes' }, { id: 'setup', kind: 'job', label: 'Set up the isles' }, { id: 'test', kind: 'job', label: 'Run the tests' },
      { id: 'approve', kind: 'approval', label: 'Mayor approves' }, { id: 'deploy', kind: 'job', label: 'Go live' }, { id: 'rollback', kind: 'job', label: 'Roll back' }, { id: 'chat', kind: 'job', label: 'Tell the town' },
    ],
    start: [],
    scenarios: [
      { name: 'A perfect night', expect: { deploy: 'successful', rollback: 'notRun', chat: 'successful' } },
      { name: 'The tests fail', fail: ['test'], expect: { approve: 'notRun', deploy: 'notRun', chat: 'successful' } },
      { name: 'The Mayor says no', deny: ['approve'], expect: { deploy: 'notRun', chat: 'successful' } },
      { name: 'A server goes dark mid-deploy', fail: ['deploy'], expect: { rollback: 'successful', chat: 'successful' } },
    ],
    solution: [
      { from: 'sync', to: 'setup', type: 'success' }, { from: 'setup', to: 'test', type: 'success' }, { from: 'test', to: 'approve', type: 'success' },
      { from: 'approve', to: 'deploy', type: 'success' }, { from: 'deploy', to: 'rollback', type: 'failure' },
      { from: 'test', to: 'chat', type: 'failure' }, { from: 'approve', to: 'chat', type: 'failure' }, { from: 'deploy', to: 'chat', type: 'always' },
    ],
    // the ticket's order: sync, set up, test, approve, go live (and roll back only after going live)
    order: [['sync', 'setup'], ['setup', 'test'], ['test', 'approve'], ['approve', 'deploy'], ['deploy', 'rollback'], ['deploy', 'chat'], ['test', 'chat']],
  },
];
