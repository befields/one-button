# One Button: design

> The first design, kept for history. The game now follows [game-design.md](game-design.md) (Festival Night).

**For:** someone who has never heard of Ansible. **Goal:** by the last level they build an
Automation controller workflow that releases an app with one button, and they understand every
part of it. An **I know Ansible** mode lets experienced people skip the teaching and take harder
tests.

## The fantasy

You are the new (and only) automation engineer at **Pinecone Outfitters**, a small online shop
that keeps growing. Its servers live on a little island campus. Tickets arrive from teams: "the
shop needs a web server", "add Sam's account everywhere", "patch tonight". At first there are three
servers. By the end there are dozens, and only automation can keep up.

The island is the world map and the board. Every **host** is a small server tower with a screen
for a face. It smiles when it is in the state the ticket asks for and frowns when it is not. The
**control node** is the lighthouse in the middle: when you press the big button, its beam sweeps
over the hosts task by task, and each host flashes the colour of its result:

| Result | Colour | Means |
| --- | --- | --- |
| ok | green | already right, nothing changed |
| changed | yellow | Ansible changed something to make it right |
| failed | red | the task could not do its job (the real error is shown) |
| skipped | cyan | a `when:` condition said "not on this host" |
| unreachable | red, host goes dark | Ansible could not connect |

These are the colours `ansible-playbook` itself uses, so the game trains the eye for real output.

## The loop of a level (a ticket)

1. **Read the ticket.** A card says who wants what, in plain words, and every host shows a small
   checklist of what it should end up with (a package box, a running gear, a file, a person).
2. **Build.** Drag cards into the playbook (or tap a card, then tap a slot). Each card is a real
   module (install a package, start a service, copy a file…). Click a card to set its options from
   chips, never by typing. The real YAML is written beside it as you build.
3. **Press the One Button.** Watch the run. The real `PLAY RECAP` appears at the end.
4. **Stars.** One star for every host right with no failures. Two for running it **again** and
   getting all green (idempotent: nothing to change). Three for no hints and no extra tasks.

A failed run is never a dead end: the host that failed shows the real error and a plain-English
"what this means", and you fix the playbook and press again.

## Teach, test, build up

Every world has the same shape, so a beginner always knows where they are:

1. **Learn.** A short, interactive tour on the island. One new word at a time, each pointing at a
   thing on screen ("This is a *host*: a computer Ansible manages."). Words go into the **Terms**
   book, which is always one click away.
2. **Practice tickets.** Three to five levels. The first has a coach that points at what to do.
   Each later ticket adds one idea.
3. **Checkpoint.** A short test: quick questions (pick the meaning, read a YAML snippet, predict
   the recap) and one ticket with no coach and no hints. Passing opens the next world. Every miss
   is explained.

## The worlds

| # | World | New words (each one taught before it is used) | What you build |
| --- | --- | --- | --- |
| 1 | The Fleet | host, managed node, control node, SSH, inventory, group, `all`, ungrouped, ping | Sort hosts into groups; write the inventory; first button press: ping everyone (one host is off: unreachable) |
| 2 | One Job at a Time | module, task, arguments, collection, FQCN, ok/changed/failed, privilege escalation (`become`) | Single tasks on a group: install, start, copy, add a user |
| 3 | Playbooks | YAML (key: value, lists, indentation), play, playbook, `hosts:`, `tasks:`, order, idempotent, `PLAY RECAP`, check mode | Multi-task playbooks; run twice to prove nothing changes |
| 4 | Variables and Facts | variable, `vars:`, `{{ }}`, group_vars, facts, `when:`, `loop:` | One playbook that does the right thing on web and database hosts |
| 5 | Handlers and Roles | handler, `notify:`, template, Jinja2, role, collection | Restart only when the config changed; reuse a role |
| 6 | Automation Controller | Ansible Automation Platform, automation controller, organization, project, inventory (in controller), credential, execution environment, job template, job, launch, survey, schedule | A job template: plug the parts into the launcher and give other teams a button |
| 7 | Workflows | workflow job template, node, Run on success / Run on fail / Always run, approval node, convergence | Chain job templates; plan for failure |
| F | Release Friday | everything | A release workflow that must survive three different Fridays |

## The workflow board (World 7 and the finale)

The island becomes a board of stepping stones. Each stone is a node (a job template, a project
sync, an approval). Draw a path from one stone to the next and click the path to choose when it is
taken: **Run on success** (green), **Run on fail** (red) or **Always run** (blue). A level gives several
**scenarios** ("everything works", "the tests fail", "the approver says no"); the button runs your
workflow once per scenario, a token travelling along the paths, and it must end right every time.

## Modes

- **New to Ansible** (default): Learn tours, coach on the first ticket of a world, plain-English
  lines on every card, 3 hints per ticket.
- **I know Ansible**: no tours or coach, YAML-first view, hints cost a star, and the **Expert exam**
  opens: harder tickets with tight limits (fewest tasks, must use a handler, host patterns with
  `&` and `!`, variable precedence) and timed "predict the recap" rounds, graded at the end.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Add a card | drag it into the playbook, or tap it then tap a slot | Tab to it, Enter |
| Set an option | click a chip | arrows, Enter |
| Move a task | drag it | Alt+Up / Alt+Down |
| Remove a task | the × on it | Delete |
| Press the button | the big button | Space or R |
| Undo / hint | buttons | Z / H |
| Terms book | Terms | T |
| Look around the island | drag the empty sea, scroll to zoom | arrows |

Everything readable is DOM text over the 3D scene, so it works with a keyboard and screen readers,
and the game still plays without WebGL.

## Look

three.js, built into the one offline file. A stylized island at golden hour (and a night version),
soft shadows, a gentle animated sea, tone mapping and a light bloom on the lighthouse beam and host
screens. Hosts have expressive screen faces. Reduced motion turns off the sway, the beam sweep and
the particles but keeps every colour and label.

## Facts

Every Ansible and Automation Platform fact is checked against docs.ansible.com or docs.redhat.com
and listed with its page in `docs/facts.md`. Error messages shown in the game are the real ones.
