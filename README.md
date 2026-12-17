# One Button

A browser game that teaches **Red Hat Ansible Automation Platform** from zero. You look after the
servers of a small outdoor shop on an island: sort hosts into an inventory, run your first task,
write playbooks, use variables, handlers and roles, then build job templates and finally a release
workflow. Every ticket ends the same way: press the One Button and watch every server do the work.

- **New to Ansible** (default): every word is taught in a short Learn tour before it is used, the
  first ticket of each world has a guide, and each world ends with a checkpoint (questions, then a
  ticket with no hints).
- **I know Ansible**: every world is open, no tours or guides, YAML shown first, and a 12-question
  Expert exam on the corners (patterns, variable precedence, handlers, workflow logic).

Eight worlds, 42 tickets and 7 checkpoint tickets. The simulated runs print real
`ansible-playbook` output (PLAY RECAP included) and real error messages, each followed by a
plain-English explanation.

## Play

Open `onebutton.html` in a browser. It is one self-contained file: no network, no install.
Mouse, touch and keyboard all work (Space or R presses the button; H hint; T Terms book; Esc skips
a run or goes back).

## Build

```bash
npm ci
npm run build
```

`npm run build` checks every ticket's answer against the simulator (`tools/validate.ts`),
type-checks, bundles to a single file and adds a hash-based Content Security Policy.

## Test

```bash
CHROME_PATH=/usr/bin/google-chrome node tests/run-all.cjs
```

Plays every ticket through the real screen in headless Chrome.

See [`docs/design.md`](docs/design.md) for the design and curriculum, and
[`docs/facts.md`](docs/facts.md) for the sources behind every Ansible fact.
