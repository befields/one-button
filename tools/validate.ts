// Build check: every level's solution works, no level starts already solved, every coach and
// checkpoint points at something real, and every checkpoint question has a valid answer.
import { ALL, byId } from '../src/content/levels.ts';
import { CHECKPOINTS, EXPERT } from '../src/content/checks.ts';
import { TERMS, LESSONS } from '../src/content/teach.ts';
import { verifySolution, startIsUnsolved } from '../src/engine/solve.ts';

let bad = 0;
const fail = (m: string) => { console.error(`FAIL ${m}`); bad++; };
const ids = new Set<string>();
for (const l of ALL) {
  if (ids.has(l.id)) fail(`${l.id}: duplicate id`); ids.add(l.id);
  const v = verifySolution(l);
  if (!v.ok) fail(`${l.id}: ${v.why.join(' | ')}`);
  if (!startIsUnsolved(l)) fail(`${l.id}: already solved at the start`);
  for (const t of l.terms ?? []) if (!TERMS.some(([k]) => k === t)) fail(`${l.id}: term "${t}" is not in the Terms book`);
  for (const t of l.terms ?? []) { const w = TERMS.find(([k]) => k === t)?.[2] ?? 99; if (w > l.world) fail(`${l.id}: uses "${t}" before world ${w} teaches it`); }
  if (l.after && (l.after.answer < 0 || l.after.answer >= l.after.choices.length)) fail(`${l.id}: after-question answer out of range`);
}
for (const c of CHECKPOINTS) {
  if (!byId(c.final)) fail(`checkpoint ${c.world}: final ${c.final} missing`);
  if (c.pass > c.questions.length) fail(`checkpoint ${c.world}: pass mark above question count`);
  for (const q of c.questions) if (q.answer < 0 || q.answer >= q.choices.length) fail(`checkpoint ${c.world}: answer out of range in "${q.q}"`);
}
for (const q of EXPERT) if (q.answer < 0 || q.answer >= q.choices.length) fail(`expert: answer out of range in "${q.q}"`);
for (const ls of LESSONS) for (const s of ls.steps) if (s.term && !TERMS.some(([k]) => k === s.term)) fail(`lesson ${ls.world}: term "${s.term}" missing`);
console.log(bad ? `${bad} problem(s)` : `${ALL.length} levels, ${CHECKPOINTS.length} checkpoints, ${EXPERT.length} expert questions: all valid`);
if (bad) process.exit(1);
