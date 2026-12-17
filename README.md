# One Button

A browser game that teaches **Red Hat Ansible Automation Platform** from zero. The Starlight
Festival comes to the Lantern Isles in eight nights, and you are the new lighthouse keeper. Every
stall, ferry and light runs on a server. You start by fixing them by hand and find you cannot keep
up. Then, night by night, you learn the inventory (the keeper's logbook), patterns, ad hoc commands,
playbooks, variables, handlers and roles, job templates and workflows. Every request ends the same
way: press the One Button and watch the isles light up. The game ends with Festival Night: one
workflow runs the whole festival, then a light show as bright as your stars.

- **New keeper** (default): Beam, the lighthouse robot, teaches every word in a short Learn tour
  before it is used and guides the first request of each night. Results start as a plain report;
  the real Ansible output (the keeper's log) unlocks in world 3. Each night ends with a storm:
  three timed questions, then one request with no hints.
- **Harbour master**: every night is open, no tours or guides, the files and the keeper's log
  shown from the start, and a 12-question exam on the corners (patterns, variable precedence,
  handlers, workflow logic).

A prologue, seven nights and the finale: 47 requests, including 7 storm requests. From world 2 you
bet on each host's lantern (green, yellow or red) before you press the button. The simulated runs
print real `ansible-playbook` output and real error messages, each followed by a plain-English
explanation. The game design is in `docs/game-design.md`.

## Play

Open `onebutton.html` in a browser. It is one self-contained file: no network, no install.
`onebutton-open.html` is the general edition: the same game without the Red Hat logo.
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
