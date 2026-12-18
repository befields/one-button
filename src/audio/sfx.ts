// Small synthesized sounds (Web Audio, no files). Off when the player turns sound off.
import { store } from '../store.ts';
import { demoState } from '../demo-state.ts';

let ctx: AudioContext | null = null;
/** The one audio context, shared with the music. Browsers start it only after a click or key. */
export function audio(): AudioContext | null {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); return ctx; } catch { return null; }
}
function ac(): AudioContext | null { return store.sound && !demoState.muted ? audio() : null; }
function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.08, delay = 0, slide = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  tick: () => tone(880, 0.04, 'triangle', 0.035),
  place: () => { tone(330, 0.09, 'triangle', 0.08); tone(495, 0.12, 'triangle', 0.06, 0.05); },
  press: () => { tone(110, 0.25, 'sine', 0.12, 0, 60); tone(220, 0.18, 'triangle', 0.05, 0.02); },
  ok: () => tone(784, 0.1, 'triangle', 0.05),
  changed: () => tone(988, 0.12, 'triangle', 0.05),
  skipped: () => tone(600, 0.06, 'sine', 0.03),
  failed: () => tone(196, 0.3, 'sawtooth', 0.045, 0, -60),
  wrong: () => tone(180, 0.22, 'square', 0.04, 0, -40),
  right: () => [659, 988].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, i * 0.07)),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.07, i * 0.09)),
};
