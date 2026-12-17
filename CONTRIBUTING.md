# Contributing to One Button

Thanks for helping. Small pull requests are easiest to review: one idea per pull request.

## Good ways to help

- New requests (levels) for a night, or better hints and "aha" lines
- Clearer words in the Learn tours and the Terms book
- Checking a fact in `docs/facts.md` against the official documentation

## Build and test

`npm ci && npm run build:both` proves every level's answer in the simulator, type-checks and builds
`onebutton.html` and the general edition `onebutton-open.html` (no Red Hat logo); `npm test` runs the
browser checks. See the README.

## Adding a level

Levels live in `src/content/w0.ts`, `w1-3.ts`, `w4-5.ts` and `w6-8.ts`; storms in `checks.ts`.
Each level needs:

- an answer (`solution`) that wins in the simulator (`node tools/validate.ts` checks every level);
- a request in plain words from one of the islanders, and an "aha" line saying what it taught;
- only terms that were taught before it (the Learn tour of its night, or an earlier night).

## House rules

- One offline file. No network calls, no tracking, no external scripts.
- Every fact is checked against the official Ansible or Red Hat documentation and listed in
  `docs/facts.md`. Add the page you checked to the pull request.
- Error messages and output are the real ones, word for word, with a plain-words line after them.
- Original story, levels, art, music and ideas only. Nothing taken from other games or other
  teaching material. No real people's names.
- Mouse, keyboard, touch, light and dark modes and reduced motion must keep working. Text stays at
  least 17 px, code at least 15 px.
- Official logos and fonts are used unaltered.

## Licence

By sending a pull request you agree that your contribution is licensed under the Apache License 2.0,
the same as the rest of this repository (see `LICENSE`).
