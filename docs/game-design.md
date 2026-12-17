# One Button: Festival Night (game design, version 2)

This replaces the first design ([design.md](design.md)). The first build showed us what was wrong:
it taught well in the first tour, then put things on screen (an inventory file, a YAML panel,
ansible-playbook output) that nobody had explained, and its main action, dragging hosts onto
pads, was filing, not playing. There was nothing to win and nothing at stake.

## 1. What the research says

Short version of what we read, and the rule each finding gives this game.

| Finding | Rule for this game |
| --- | --- |
| **Intrinsic integration.** Children learned more, and chose to play 7 times longer, when the maths *was* the attack in the game, not a quiz between fights (Habgood & Ainsworth 2011). A later study (n=210) found it works because players attend to what the game makes them use (Cutting & Iacovides 2022). | Every Ansible idea is the action you take, never a quiz bolted on. Groups are how you aim. `become` is a key you turn. A handler is a bell. A workflow is a rail track. |
| **Automation games** run one loop: do it by hand, automate it, then do a bigger thing by hand that only automation made possible, and automate that (Factorio and its followers). The joy is watching a messy manual job become one clean routine. | The whole game climbs that ladder: by hand, then one order to many hosts (ad hoc), then a written recipe (playbook), then a reusable book (role), then a button anyone can press (job template), then buttons that press each other (workflow). Each step is forced by a bigger festival. |
| **Kishōtenketsu.** Nintendo's levels introduce one idea safely, develop it, twist it, then end with a harder test of it (Hayashida, Super Mario 3D World). | Every world is four beats: safe intro (you can't fail), develop, twist, a mastery challenge. One new idea per world. |
| **World 1-1** teaches with no text: safe start, then the same idea with risk, accidents that teach, nothing on screen the player hasn't met. | **Nothing appears on screen before it has been taught.** The HUD starts almost empty and grows a piece at a time, each with a one-line callout. |
| **Predicting before feedback** helps memory beyond just being tested: the surprise of a wrong guess makes people attend to the right answer (Brod 2021; prediction-error studies 2025). | Before the big press, you can bet on each server: green, yellow or red. Right bets pay. This is how players learn to read results. |
| **Mini Metro**: a few verbs, rising pressure, transparent systems, 10 to 20 minute sessions. | Few actions, the town visibly reacts, levels last 3 to 6 minutes, and pressure rises as the festival grows. |

Sources are listed at the end.

## 2. The mission

**The Starlight Festival** is held once a year on the Lantern Isles, a little chain of islands.
Everything at the festival runs on computers: the ferry timetable, the food stalls' card readers,
the ticket gates, the giant light show. This year a storm knocked it all out eight nights before
the festival. The old keeper has retired, and you are the new **keeper of the lighthouse**, the
building that controls every computer on the isles.

**How you win:** get the festival running and keep it running through Festival Night. The last
level is the festival itself: visitors pour in, things go wrong live, and the automation you built
keeps it going. If you make it, the light show plays over the isles, built from the status lights
of every server you set up. How big and how bright it is depends on the stars you earned along the
way.

**Your guide** is **Beam**, the lighthouse's small helper robot, who talks in short lines and never
lectures. Islanders send the requests: the Ferry Master, the Baker (food stalls), the Light Crew,
the Gatekeeper (tickets), and the Mayor, who must approve anything risky (that is the approval node
in World 7). All names are made up.

**Stakes you can see:** visitors arrive by boat and walk to the stalls and gates. A server that is
set up right serves them (a coin pops). One that isn't sends them home unhappy. Break the wrong
thing and you see it: restart the ticket database during rush hour and the queue at the gate
freezes. The **festival meter** (happy visitors) is the score that matters to the story; **stars**
are the score per level.

## 3. The core loop of one level

1. **A request arrives.** An islander walks up to the lighthouse with a speech bubble: "The bakery
   stalls can't take cards!" The camera flies to the problem, and the servers involved show it on
   their faces and lanterns.
2. **Look.** Click any server to look inside it: what is installed, what is running. (In the first
   design this was hidden; now it is how you find out what is wrong.)
3. **Build the fix.** Pick cards, set their options, put them in order. Few cards per level (2 to 6).
4. **Bet** (optional, from World 2): tap each server's lantern to guess green, yellow or red.
5. **Press the One Button.** The lighthouse beam swings out, server by server, task by task. Lanterns
   light up. Visitors react.
6. **Result.** A short run report in plain words ("web2: nginx was already running, nothing to do"),
   stars, coins for right bets, and Beam's one-line "what you learned".

Three stars per level: **Done** (the request works), **Tidy** (a second press changes nothing, or no
failed presses, depending on the level), **Sharp** (all bets right, or no hints).

## 4. Nothing on screen before it is taught

This is the rule the first build broke. The screen grows with the player:

| When | What appears | How it is introduced |
| --- | --- | --- |
| Prologue | Servers, their faces, the click-in menu | Beam: "Click a server to log in to it." |
| World 1 | The **logbook** (the inventory), then group headings in it | Beam opens it: "The lighthouse only knows the servers written here." |
| World 1 | The One Button and the beam | The first press is a handshake (ping): every server waves back. |
| World 2 | Lantern colours, then betting | Each colour is named the first time it shows, on the server itself. |
| World 3 | The **recipe card** (the playbook), then flipping a card to see its YAML | "This is the same recipe, written in Ansible's language." The YAML lives on the back of each card, not in a permanent panel. A full-file view unlocks later. |
| World 3, level 5 | The **keeper's log** (real ansible-playbook output) | A guided read: each line is pointed at and explained once (PLAY, TASK, ok, changed, PLAY RECAP). Before this, results are only the plain run report. |
| World 6 | The **button pedestal** (job template) and its sockets | Built piece by piece as each part is taught. |
| World 7 | The **rail yard** (workflow visualizer) | |

Text rules: body text at least 17 px, code at least 15 px, one sentence per speech bubble where
possible, never more than three things asking for attention at once.

## 5. The worlds

The difficulty climbs in two ways at once: **scale** (more servers, more islanders, faster boats) and
**abstraction** (from touching one server to designing a plan that runs itself). Each world is
intro, develop, twist, mastery, and ends with a **storm**: a short live event that tests the world's
idea under pressure, replacing the old quiz checkpoints. Questions still happen, but as bets and
choices inside the storm.

### Prologue: The Storm (3 levels, about 5 minutes)

The isles are dark. You learn what a server is by doing a keeper's job by hand.

- **P-1 Lights out.** Three servers asleep. Click each one, log in, choose "start the shop" from its
  menu. Teaches: a **host** is a computer; you log in to it (over **SSH**) to give it orders.
- **P-2 More boats.** Six more servers arrive. Same job, by hand, while visitors start walking up.
  Doable, but slow, and a misclick sends a visitor home.
- **P-3 Too many.** Twenty-four servers and a ferry full of visitors. It can't be done by hand, and
  that is the point: after 20 seconds Beam stops the clock. "Keepers don't do this one by one." The
  lighthouse lights up. (You can't lose this level.)

### World 1: The Keeper's Logbook (inventory, groups, ping, unreachable)

The **aim** mechanic: a request highlights target servers with a ring. You must reach exactly
those. Groups are what make aiming possible, so grouping has a purpose.

1. **Write them down** (intro). Click servers to write them in the logbook. Press the button: the
   beam only reaches servers in the book, and each answers "pong" with a wave. Teaches **inventory**,
   **ping**, **control node**.
2. **By trade** (develop). The Baker needs only the stall servers. Add a heading, put the stall
   servers under it, aim at the heading. Teaches **group**.
3. **Two hats** (develop). The ferry alert must reach every live server, stalls and gates alike. A
   server can be under two headings. Teaches **all**, **ungrouped**, many groups.
4. **The dark tower** (twist). One server doesn't answer. Bet which one, then find out. Teaches
   **unreachable**, and that the others carry on.
5. **Aim drill** (mastery, optional). Rapid requests, each a pattern: `stalls`, `all:!gate2`,
   `stalls:gates`. Score by speed and accuracy.
6. **Storm 1.** Three new servers wash in during a power flicker. Log them, group them, ping them
   before the ferry docks.

### World 2: One Order at a Time (modules, tasks, become, ok / changed / failed)

The beam now carries an **order**: one card (a **module** with its options, which together are a
**task**), sent to a group. The command line it equals is shown small under the card, and named.

1. **The first order** (intro). Install the card reader software on the stalls. It fails: red
   lanterns, and the real message plus a plain line. Turn the **keeper's key** (`become`) and press
   again. A planned failure that teaches.
2. **Open the stalls** (develop). Start the service. Then a power flicker: stalls without
   "start after a restart" (`enabled`) go dark. You see why the option exists.
3. **Welcome sign** (develop). Copy a file; the sign appears over the stalls.
4. **Already done** (twist). Press the same order again. Bet first. Everything is green: Ansible
   checks before it acts. Teaches **ok vs changed**, and the seed of **idempotent**.
5. **Rush hour** (mastery). A queue of islander requests, one order each, against the clock.
6. **Storm 2.**

### World 3: Recipes (playbooks, YAML, plays, order, idempotent, check mode, the keeper's log)

Orders become a **recipe card** you write once: the **playbook**. Each card flips to show its YAML.

1. **Write it once** (intro). Two cards in order. Flip them: this is YAML.
2. **First things first** (develop). A recipe fails because the folder is made after the file. Fix
   the order.
3. **Two crews** (develop). Two plays, two groups, one recipe.
4. **Safe to repeat** (twist). A recipe that uses "run a command" keeps turning lanterns yellow on
   every press. Swap in the module that checks first.
5. **Reading the log** (twist). One server fails, the others finish. The keeper's log unlocks with a
   guided read of real output and the **PLAY RECAP**.
6. **Ghost run** (mastery). Show the Mayor what *would* change without changing it: check mode,
   with see-through ghost beams.
7. **Storm 3.**

### World 4: Every Island Is Different (variables, group_vars, facts, when, loop)

New islands join with different kinds of servers (Red Hat towers and Debian huts).

Levels: say it once (variables), each island its own (group_vars), mixed fleet (facts and `when`,
skipped shows cyan), everyone gets a badge (loop), right place (group_names), Storm 4.

### World 5: Bells and Books (handlers, templates, roles)

Levels: only when it changed (a **handler** is a bell that rings once at the end, only if something
changed), a personal touch (templates: each stall's sign shows its own name), two files one bell,
the recipe book (roles: package the stall setup, use it on three islands), Storm 5.

### World 6: Buttons for Everyone (Ansible Automation Platform: automation controller)

The isles have grown too big for one keeper. Islanders want to press buttons themselves. You build
a **button pedestal** (a **job template**) on each island. Islanders walk up and press it, and you
watch it work without you.

The pedestal has sockets, each taught as it appears: the **project** (where recipes come from, a Git
repository), the **inventory**, the **credential** (a key in a vault the islanders never see), the
**execution environment** (the toolbox the job runs in).

Levels: your first button, the wrong key, missing tools, a dry run for the Mayor (job type Check),
the button asks a question (survey), Storm 6.

### World 7: The Rail Yard (workflows)

Buttons get chained on a **rail yard**: a glowing orb rolls from node to node. At each node it turns
green or red, then takes the matching rail: green for **Run on success**, red for **Run on fail**,
blue for **Always run**. The Mayor's gate is an **approval node**. A node with two rails in waits for
Any or All (**convergence**).

Levels: first things first, plan B, tell the town, ask the Mayor, wait for both, Storm 7 (the
dress rehearsal).

### Finale: Festival Night

Three acts on one night:

1. **Doors open.** Run your release workflow while the first visitors arrive.
2. **The storm returns.** Live events hit your workflow one after another: a test fails, the Mayor
   says no, a server goes dark mid-deploy. Your rails must catch every case. You can pause and
   re-route between events.
3. **The light show.** If the festival meter holds, every server you built becomes a pixel in the
   light show over the isles. Stars earned across the game add colours, fireworks and boats.

## 6. The two modes

- **New keeper** (default): the prologue, Beam's callouts, the screen growing piece by piece,
  storms at the end of each world.
- **Harbour master** (knows Ansible): starts at the lighthouse with every island open and the full
  screen (YAML and the keeper's log on from the start). Every level has a par (fewest cards) and a
  timed rush version. The **Lighthouse trials** are a hard exam on the corners: patterns, variable
  precedence, handler order, workflow logic.

## 7. Controls

- **Mouse or touch:** click a server to look inside; click a card to add it; drag to reorder; click
  a lantern to bet; press the One Button.
- **Keyboard:** Tab and Enter reach everything; Space or R presses the button; arrows move between
  servers; 1 to 3 bets green, yellow, red on the focused server; Alt+arrows reorder; H hint; Esc
  skips a run.
- Every level fits a laptop screen with nothing cut off; phones get a stacked layout.

## 8. The look

- A low-poly 3D archipelago at dusk in three.js, with real-time shadows, soft bloom on lanterns, and
  water with moving light.
- The world map *is* the archipelago: each world adds an island, joined by bridges and ferry lines,
  so you see the festival grow.
- Servers are little towers with faces and a lantern on top. The lighthouse sits on the main isle;
  its beam is the main effect of every run.
- Visitors are tiny walking figures; boats bring them in waves.
- Camera: a slow fly-in when a request arrives, then a steady view while you build.
- Reduced-motion and low-graphics settings keep it playable on any laptop.

## 9. What we keep from the first build

The simulator (hosts, modules, the ansible-playbook rules, real messages, job templates,
workflows), the level checker that proves every level can be solved, the facts table, the build
and the CSP. What changes: the story, every level's play, the screen layout, the rule that nothing
appears before it is taught, betting, and the text size.

## Sources

- Habgood & Ainsworth (2011), intrinsic integration and Zombie Division: [Journal of the Learning Sciences (PDF)](https://tca2.education.illinois.edu/docs/librariesprovider23/default-document-library/j-of-the-learning-sc-2011-habgood.pdf?sfvrsn=c838d23d_2)
- Cutting & Iacovides (2022), why intrinsic integration works: [Learning by doing (PDF)](https://eprints.whiterose.ac.uk/id/eprint/189921/1/LearningByDoingCuttingAndIacovides090822.pdf)
- Counterpoint on quizzes in games: [Frontiers in Psychology (2021)](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.678380/full)
- Nintendo's four-step level design: [The secret to Mario level design](https://www.gamedeveloper.com/design/the-secret-to-i-mario-i-level-design), [Kishōtenketsu](https://en.wikipedia.org/wiki/Kish%C5%8Dtenketsu)
- World 1-1 teaching without text: [Why World 1-1 is the perfect first level](https://mario.game/guides/world-1-1-design), [a counterpoint on the manual](https://nerdspot.events/Blog/super-mario-bros-world-1-1-level-design)
- Automation game loops: [Factorio: how automation turns technology into gameplay](https://techgameshub.com/factorio-how-automation-turns-technology-into-gameplay/), [How to make a great automation game](http://t-a-w.blogspot.com/2026/07/how-to-make-great-automation-game.html)
- Predicting as a learning strategy: [Brod (2021)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8642250/), [Predictive learning and the testing effect (2025)](https://www.nature.com/articles/s44271-025-00200-1)
- Mini Metro's minimal design: [Road to the IGF](https://www.gamedeveloper.com/audio/road-to-the-igf-dinosaur-polo-club-s-i-mini-metro-i-), [Mini Motorways and minimalism](https://www.gamedeveloper.com/audio/-i-mini-motorways-i-and-the-delicate-art-of-marrying-complexity-and-minimalism)
- Open-ended puzzle design: [GDC: Open-Ended Puzzle Design at Zachtronics](https://gdcvault.com/play/1025715/Open-Ended-Puzzle-Design-at)
