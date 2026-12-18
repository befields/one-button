// Progress and settings in localStorage (prefix "onebutton."). Nothing leaves the browser.
// While the attract demo plays, nothing is written at all (demoState.active).
import { demoState } from './demo-state.ts';
const K = 'onebutton.';
function get<T>(k: string, d: T): T { try { const v = localStorage.getItem(K + k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } }
function set(k: string, v: unknown) { if (demoState.active) return; try { localStorage.setItem(K + k, JSON.stringify(v)); } catch { /* private mode */ } }
const list = (k: string) => get<string[]>(k, []);
const addTo = (k: string, v: string) => { const l = list(k); if (!l.includes(v)) { l.push(v); set(k, l); } };

export type Mode = 'new' | 'expert';

export const store = {
  stars: (id: string) => get<Record<string, number>>('stars', {})[id] ?? 0,
  setStars(id: string, n: number) { const s = get<Record<string, number>>('stars', {}); if (n > (s[id] ?? 0)) { s[id] = n; set('stars', s); } },
  solved: (id: string) => (get<Record<string, number>>('stars', {})[id] ?? 0) > 0,
  totalStars: () => Object.values(get<Record<string, number>>('stars', {})).reduce((a, b) => a + b, 0),
  get mode(): Mode | null { return get<Mode | null>('mode', null); },
  set mode(m: Mode | null) { set('mode', m); },
  get theme(): 'dark' | 'light' { return get<'dark' | 'light'>('theme', 'dark'); },
  set theme(t: 'dark' | 'light') { set('theme', t); },
  get motion(): boolean { return get<boolean>('motion', !matchMedia('(prefers-reduced-motion: reduce)').matches); },
  set motion(m: boolean) { set('motion', m); },
  get sound(): boolean { return get<boolean>('sound', true); },
  set sound(s: boolean) { set('sound', s); },
  /** Music: on, quiet or off. Sound off silences it too. */
  get music(): 'on' | 'quiet' | 'off' { return get<'on' | 'quiet' | 'off'>('music', 'on'); },
  set music(m: 'on' | 'quiet' | 'off') { set('music', m); },
  get quality(): 'high' | 'low' { return get<'high' | 'low'>('quality', 'high'); },
  set quality(q: 'high' | 'low') { set('quality', q); },
  toured: (w: number) => list('toured').includes(String(w)),
  markToured(w: number) { addTo('toured', String(w)); },
  quizPassed: (w: number) => list('quiz').includes(String(w)),
  markQuiz(w: number) { addTo('quiz', String(w)); },
  learned: () => list('terms'),
  learn(term: string) { addTo('terms', term); },
  get expertBest(): number { return get<number>('expert', 0); },
  set expertBest(n: number) { if (n > get<number>('expert', 0)) set('expert', n); },
  /** Festival takings: coins from visitors served and bets won. */
  get coins(): number { return get<number>('coins', 0); },
  addCoins(n: number) { set('coins', Math.max(0, get<number>('coins', 0) + n)); },
  /** First-time explanations already shown. */
  seen: (k: string) => list('seen').includes(k),
  markSeen(k: string) { addTo('seen', k); },
  reset() { if (demoState.active) return; for (const k of Object.keys(localStorage)) if (k.startsWith(K)) localStorage.removeItem(k); },
};
