<div align="center">

<img src="docs/screenshots/title.webp" alt="One Button title screen: a game about Ansible Automation Platform, the big red Start button, the story of the Starlight Festival and the lighthouse keeper, and a 3D island with a red and white lighthouse and four smiling server cubes" width="800">

# One Button

**Keep every stall lit for the Starlight Festival. Learn Ansible and Ansible Automation Platform one press at a time.**

[![Play in your browser](https://img.shields.io/badge/play-in_your_browser-ee0000)](https://befields.github.io/arcade-remix/#play=one-button)
[![Licence: Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)
[![One HTML file](https://img.shields.io/badge/one-HTML_file-555)](onebutton.html)
[![Works offline](https://img.shields.io/badge/works-offline-2e7d32)](#run-build-test)

### [▶ Play now](https://befields.github.io/arcade-remix/#play=one-button)

</div>

## What it is

The Starlight Festival comes to the Lantern Isles in eight nights, and you're the new lighthouse keeper. Every stall, ferry and light runs on a server. Fix them by hand until you can't keep up, then automate them night by night, until one workflow runs the whole of Festival Night. Every request ends the same way: press the One Button and watch the isles light up.

## What you'll learn

- The **inventory** (the keeper's logbook), groups and patterns, and **ad hoc commands**.
- **Playbooks**, **idempotence** and **check mode**: why running it twice changes nothing.
- **Variables**, **facts** and **conditions**, **handlers**, **templates** and **roles**.
- **Ansible Automation Platform**: job templates, credentials, surveys and **workflows**.
- How to read real `ansible-playbook` output and real error messages, each with a plain-words line after it.

Every fact has its source in [`docs/facts.md`](docs/facts.md); what is taught when is in [`docs/game-design.md`](docs/game-design.md).

## How to play

| Do this | Keyboard | Mouse or touch |
| --- | --- | --- |
| Press the One Button | Space or R | Click or tap it |
| Hint | H | Hint |
| Show the file Ansible reads | F | Show the file |
| Undo (playbooks) | Z | Undo |
| Terms book | T | Terms |
| Skip a run, or back to the map | Esc | ← Map |

**The goal:** finish each islander's request, earn your stars, and survive the storm at the end of every night: three timed questions, then one request with no hints. **Modes:** *New keeper* (the default) teaches every word in a short Learn tour first; *Harbour master* opens every night, shows the files from the start and ends with a 12-question exam. Theme (Evening or Daytime) and reduced motion are in Settings.

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/gameplay.webp" alt="Night 1, By trade: the baker asks for the food stalls only; the keeper's logbook lists web1 to web3 and db1 and db2 to sort into webservers and dbservers, with five server cubes on the island and the big red Ping button"><br><sub>Sort the logbook, aim the light, press the button</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/learning.webp" alt="Request done, Reading the log: three stars and a What you learned card saying that when a task fails on one host Ansible stops that host and carries on with the others, next to the keeper's log with its PLAY RECAP"><br><sub>Every request ends with what you learned</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/results.webp" alt="Festival Night, act 3 of 3, The isles are lit: fireworks over the lighthouse and eight smiling server cubes; the workflow ran the whole night and not one lantern flickered"><br><sub>Festival Night: one workflow runs it all</sub></td>
  </tr>
</table>

## Attract mode

Leave the title screen alone for 20 seconds and the game plays itself for about 35 seconds: a scripted keeper sorts a logbook, sends an ad hoc order and builds a playbook through the real screens, then it goes back to the title. Any key, click, tap or gamepad button stops it at once, and that press does not also start a game. The demo saves nothing and stays quiet until you have touched the page. With reduced motion (your system setting or Settings → Motion) it never starts by itself.

For the arcade site: `?demo=1` starts the demo right away and loops it (two seconds of title between runs), muted; `?demo=1&label=0` hides the "Demo · press any key" label. After a real input the page behaves like the normal game (the demo can start again after 20 idle seconds). `?idle=N` (seconds) is for the tests only.

## Editions

The Red Hat edition (`onebutton.html`) shows official Red Hat logos; the general edition (`onebutton-open.html`) has none.

## Run, build, test

Open `onebutton.html` in a browser to play: no server, no network. To change it, edit `src/` and rebuild:

```bash
npm ci
npm run build:both               # prove every level's answer, type-check, build both editions
npm test                         # every request played through the real screen in headless Chrome (set CHROME_PATH)
node tests/run-all.cjs learning  # one test group (play-a, play-b, learning, labels, attract)
npm run dev                      # Vite dev server
```

To help, read [`CONTRIBUTING.md`](CONTRIBUTING.md); to report a security problem, see [`SECURITY.md`](SECURITY.md).

## Part of the Arcade Remix

One of the games in the [Red Hat Arcade Remix](https://befields.github.io/arcade-remix/): small open source games about Red Hat and open source tech that you play in the browser.

## Credits and license

Created by Benny Fields, with the help of AI tools.

Apache License 2.0 for the code and original content (see [`LICENSE`](LICENSE)). The story, levels, 3D isles, music and sound effects (synthesized in the browser) are original work made for this game; the Lantern Isles and their islanders are made up. These keep their own terms (details in [`NOTICE.md`](NOTICE.md)):

- the official Red Hat logo (a Red Hat trademark), in the Red Hat edition only;
- the Red Hat Display, Red Hat Text and Red Hat Mono fonts (SIL Open Font License 1.1, see `licenses/`);
- three.js (MIT License), bundled into the game;
- Ansible, Red Hat Ansible Automation Platform and Red Hat Enterprise Linux are trademarks of Red Hat, Inc.
