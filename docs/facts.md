# Facts and sources

Every Ansible and Ansible Automation Platform fact the game teaches, with the official page it was
checked against. docs.ansible.com pages were read from their source (the `ansible/ansible-documentation`
repository and ansible-core's module documentation), which builds those pages.

A = `https://docs.ansible.com/ansible/latest/` · R = `https://docs.redhat.com/en/documentation/red_hat_ansible_automation_platform/2.5/html/`

| Fact in the game | Source |
| --- | --- |
| Ansible is agentless: nothing is installed on managed nodes; it connects with OpenSSH by default and most modules need Python on the managed node. The control node is where Ansible runs. | A`getting_started/basic_concepts.html`, A`installation_guide/intro_installation.html`, A`inventory_guide/connection_details.html` |
| An inventory lists managed nodes, in INI or YAML (the most common formats). `all` and `ungrouped` always exist; a host can be in several groups; groups can have `children`. Every host is in at least two groups. | A`inventory_guide/intro_inventory.html` |
| Host patterns: `all` (or `*`), a group, a host, `a:b`, `a:&b`, `a:!b`, and commas. | A`inventory_guide/intro_patterns.html` |
| A module is code Ansible copies to and runs on each managed node; a task calls one module; modules come in collections and have full names like `ansible.builtin.dnf`. | A`getting_started/basic_concepts.html` |
| ping is not ICMP ping; it checks Ansible can log in and use Python, and returns `pong`. dnf `state`: present, installed, latest, absent, removed. service `state`: started, stopped, restarted, reloaded; `enabled` is a boolean. user `append` defaults to false. file `state` includes directory, absent, touch, file. firewalld is `ansible.posix.firewalld`, not built in. | A`collections/ansible/builtin/*_module.html`, A`collections/ansible/posix/firewalld_module.html` |
| Ad hoc: `ansible [pattern] -m [module] -a "[options]"`, `--become` (short form `-b`). `ansible.builtin.copy` with `content=` sets a file's contents directly; a value with spaces is single-quoted inside the `-a` string (`content='Starlight Festival'`, checked by running it with ansible-core 2.22.1: the file holds the words without quotes). | A`command_guide/intro_adhoc.html`, A`collections/ansible/builtin/copy_module.html` |
| service `enabled: true` means the service starts on boot; `state: started` alone does not survive a restart (the game's power flicker). | A`collections/ansible/builtin/service_module.html` |
| ansible-playbook output: `PLAY [name]` and `TASK [name]` headings, `ok: [host]`, `changed: [host]`, `fatal: [host]: FAILED!` lines, Gathering Facts first, then `PLAY RECAP` (the game's keeper's log). | A`getting_started/get_started_playbook.html`, A`playbook_guide/playbooks_intro.html` |
| A playbook is an ordered list of plays; a play maps hosts to tasks; tasks run top to bottom, each finishing on every host before the next (linear strategy). Run with `ansible-playbook`. | A`playbook_guide/playbooks_intro.html`, A`playbook_guide/playbooks_strategies.html` |
| Output colours: ok green, changed yellow, failed red, skipped cyan, unreachable bright red. Recap: `web1 : ok=2 changed=2 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0`. | A`reference_appendices/config.html` (COLOR_*), A`playbook_guide/playbooks_strategies.html` |
| Most modules are idempotent; command and shell report changed every time they run unless `creates`, `removes` or `changed_when` is used. | A`playbook_guide/playbooks_intro.html`, A`collections/ansible/builtin/command_module.html` |
| A failed host stops running tasks for the rest of the playbook while others carry on; an unreachable host is dropped from the run. | A`playbook_guide/playbooks_error_handling.html` |
| `become` uses sudo to root by default. dnf without root fails: "This command has to be run under the root user." | A`playbook_guide/playbooks_privilege_escalation.html`, A`collections/ansible/builtin/dnf_module.html` |
| Variables in `vars:`, group_vars, host_vars and extra vars; extra vars always win; `{{ var }}`; a value starting with `{{` must be quoted. | A`playbook_guide/playbooks_variables.html` |
| Facts come from the setup module at the start of a play (`gather_facts: false` turns it off); `ansible_facts['os_family']`. | A`playbook_guide/playbooks_vars_facts.html` |
| `when:` is a raw Jinja2 expression with no `{{ }}`; `loop:` with `{{ item }}`. | A`playbook_guide/playbooks_conditionals.html`, A`playbook_guide/playbooks_loops.html` |
| Handlers run when notified by a task that changed, once however often notified, after the tasks section, in the order listed under `handlers:`. A looped task notifies if any item changed. | A`playbook_guide/playbooks_handlers.html` |
| Roles: standard folders (tasks, handlers, templates, files, vars, defaults, meta); role defaults have the lowest precedence. | A`playbook_guide/playbooks_reuse_roles.html` |
| Collections install with `ansible-galaxy collection install`; Red Hat Certified Content comes from automation hub. | A`collections_guide/collections_installing.html`, R`planning_your_installation/ref-aap-components` |
| AAP 2.5 components: platform gateway (single sign-in and UI), automation controller, automation hub and private automation hub, Event-Driven Ansible controller, automation mesh, execution environments (container images with ansible-core, Python and collections). | R`planning_your_installation/ref-aap-components` |
| An organization is a logical collection of users, teams and resources; a project is a logical collection of playbooks (usually from Git); credentials are stored encrypted and can be used without being shown. | R`access_management_and_authentication/gw-managing-access`, R`using_automation_execution/controller-projects`, R`using_automation_execution/controller-credentials` |
| A job template is a definition and set of parameters for running an Ansible job: name, inventory, project and playbook (credential usually, not required); job type Run or Check; launching creates a job. | R`using_automation_execution/controller-job-templates` |
| Surveys ask questions on launch and set extra variables (Text, Textarea, Password, Multiple Choice single and multiple select, Integer, Float). | R`using_automation_execution/controller-job-templates` |
| Schedules launch templates at set times; notifications on start, success, failure and approvals. | R`using_automation_execution/controller-schedules`, R`using_automation_execution/controller-notifications` |
| Workflow job templates link nodes (job or workflow templates, project sync, inventory sync, approval). Links: "Run on success", "Run on fail", "Always run". Convergence Any is the default; All waits for every parent. A denied or timed-out approval follows the fail path. A workflow job is successful unless it is canceled or hits an error, so a failure handled by a fail path leaves it Successful. | R`using_automation_execution/controller-workflow-job-templates`, R`using_automation_execution/controller-workflows` |
| Check mode (`--check`, job type Check) is a dry run that reports what would change. | A`playbook_guide/playbooks_checkmode.html` |

The game simplifies on purpose and says so where it matters: its precedence list has only the five
sources it teaches, and its hosts know a short list of packages.
