// Music made in code while you play (Web Audio, no files). Each mood is a short original piece:
// a chord loop, a bass line, a melody written by a seeded random walk over the chords, and drums.
// The scheduler looks a little ahead of the audio clock, so timing stays tight while the page works.
import { store } from '../store.ts';
import { demoState } from '../demo-state.ts';
import { audio } from './sfx.ts';

export type Mood = 'harbour' | 'work' | 'rush' | 'storm' | 'festival';

interface Piece {
  bpm: number;
  /** Chords, one per bar, as MIDI note numbers (root first). */
  chords: number[][];
  /** The scale the melody walks on. */
  scale: number[];
  /** Chance of a melody note on each eighth. */
  density: number;
  drums: 'none' | 'soft' | 'groove' | 'drive' | 'storm';
  lead: 'pluck' | 'bell' | 'marimba';
  pad: number;
  arp: boolean;
  seed: number;
}

const D = 62, F = 65, G = 67, A = 69;
const maj = (r: number) => [r, r + 4, r + 7];
const min = (r: number) => [r, r + 3, r + 7];
const scaleOf = (root: number, steps: number[]) => { const out: number[] = []; for (let o = -12; o <= 24; o += 12) for (const s of steps) out.push(root + o + s); return out; };
const PENTA = [0, 2, 4, 7, 9], MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];

const PIECES: Record<Mood, Piece> = {
  // The harbour at dusk: map, title and tours.
  harbour: { bpm: 84, chords: [maj(D), min(59), maj(G - 12), maj(A - 12), maj(D), maj(G - 12), min(54), maj(A - 12)], scale: scaleOf(D, PENTA), density: 0.45, drums: 'soft', lead: 'pluck', pad: 0.05, arp: false, seed: 7 },
  // Working a request: light, curious, steady.
  work: { bpm: 100, chords: [maj(F), min(D), maj(F - 7), maj(F + 7 - 12), maj(F), min(A - 12), maj(F - 7), maj(F + 7 - 12)], scale: scaleOf(F, MAJOR), density: 0.3, drums: 'groove', lead: 'marimba', pad: 0.035, arp: true, seed: 21 },
  // The ferry clock: prologue and drills.
  rush: { bpm: 128, chords: [min(A - 12), maj(F - 12), maj(F - 5), maj(G - 12)], scale: scaleOf(A - 12, MINOR), density: 0.55, drums: 'drive', lead: 'pluck', pad: 0.03, arp: true, seed: 5 },
  // Storms: low, minor, wind in the rigging.
  storm: { bpm: 76, chords: [min(D - 12), maj(D - 16), min(G - 12), maj(A - 12)], scale: scaleOf(D - 12, MINOR), density: 0.25, drums: 'storm', lead: 'bell', pad: 0.06, arp: false, seed: 13 },
  // Festival Night: bright and full.
  festival: { bpm: 116, chords: [maj(G - 12), min(52), maj(G - 7), maj(G - 5), maj(G - 12), maj(G - 5), maj(G - 7), maj(G - 5)], scale: scaleOf(G - 12, MAJOR), density: 0.6, drums: 'drive', lead: 'bell', pad: 0.045, arp: true, seed: 33 },
};

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A melody for the piece: 16 bars of eighths (or rests), written once and looped. */
function compose(p: Piece): (number | null)[] {
  const r = rng(p.seed);
  const scale = p.scale.filter((n) => n >= 60 && n <= 86);
  let at = scale.indexOf(scale.reduce((b, n) => (Math.abs(n - 72) < Math.abs(b - 72) ? n : b), scale[0]));
  const phrase: (number | null)[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const chord = p.chords[bar % p.chords.length].map((n) => ((n % 12) + 12) % 12);
    for (let e = 0; e < 8; e++) {
      const strong = e % 4 === 0;
      if (r() > (strong ? p.density + 0.3 : p.density)) { phrase.push(null); continue; }
      // Step up or down, now and then a leap; land on a chord tone on strong beats.
      at = Math.max(0, Math.min(scale.length - 1, at + (r() < 0.75 ? (r() < 0.5 ? 1 : -1) : (r() < 0.5 ? 2 : -2))));
      if (strong) for (let k = 0; k < 3 && !chord.includes(scale[at] % 12); k++) at = Math.max(0, Math.min(scale.length - 1, at + (r() < 0.5 ? 1 : -1)));
      phrase.push(scale[at]);
    }
  }
  // AABA': the B half moves the tune up a step; the last bar rests on the root.
  const a = phrase.slice(0, 32), b = phrase.slice(32).map((n) => (n === null ? null : n + 2));
  const end = [...a.slice(0, 28), p.chords[0][0] + 12, null, null, null];
  return [...a, ...a, ...b, ...end];
}

class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private wind: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private timer = 0;
  private next = 0;
  private step = 0;
  private piece: Piece = PIECES.harbour;
  private tune: (number | null)[] = compose(PIECES.harbour);
  private busy = 0;
  mood: Mood = 'harbour';

  private level() { return !store.sound || demoState.muted || store.music === 'off' ? 0 : store.music === 'quiet' ? 0.22 : 0.45; }

  /** Starts (or wakes) the music after a click or key; safe to call often. */
  wake() {
    if (!this.level()) { this.stop(); return; }
    const ctx = audio(); if (!ctx) return;
    if (!this.ctx) {
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0;
      this.master.connect(ctx.destination);
      // A soft echo gives the isles some air.
      this.bus = ctx.createGain();
      const delay = ctx.createDelay(1); delay.delayTime.value = 0.36;
      const fb = ctx.createGain(); fb.gain.value = 0.28;
      const wet = ctx.createGain(); wet.gain.value = 0.22;
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2600;
      this.bus.connect(this.master);
      this.bus.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(wet); wet.connect(this.master);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (!this.timer) {
      this.next = this.ctx.currentTime + 0.1; this.step = 0;
      this.timer = window.setInterval(() => this.schedule(), 25);
      this.startWind();
    }
    this.master!.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master!.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.4);
  }

  stop() {
    clearInterval(this.timer); this.timer = 0;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    this.stopWind();
  }

  /** Changes the piece, with a short fade. */
  set(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    const swap = () => { this.piece = PIECES[m]; this.tune = compose(this.piece); this.step = 0; this.stopWind(); if (this.timer) this.startWind(); };
    if (!this.ctx || !this.timer || !this.master) { swap(); return; }
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.15);
    setTimeout(() => { swap(); if (this.ctx && this.master) { this.next = this.ctx.currentTime + 0.05; this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.5); } }, 450);
  }

  /** While a run plays the drums come in fuller. */
  intensity(on: boolean) { this.busy = on ? 1 : 0; }

  state() { return { mood: this.mood, playing: !!this.timer, level: this.level() }; }

  // ---------------------------------------------------------------- scheduling
  private schedule() {
    const ctx = this.ctx; if (!ctx) return;
    if (ctx.state !== 'running') return;
    const sixteenth = 60 / this.piece.bpm / 4;
    while (this.next < ctx.currentTime + 0.15) {
      this.play(this.step, this.next, sixteenth);
      this.next += sixteenth;
      this.step++;
    }
  }

  private play(step: number, t: number, s: number) {
    const p = this.piece;
    const barLen = 16;
    const bar = Math.floor(step / barLen) % p.chords.length;
    const pos = step % barLen;
    const chord = p.chords[bar];
    if (pos === 0) this.pad(chord, t, s * barLen, p.pad);
    // Bass: root on 1, fifth on 3, with pickups in busier pieces.
    if (pos === 0) this.bass(chord[0] - 12, t, s * 6);
    if (pos === 8) this.bass(chord[0] - 12 + (p.drums === 'drive' ? 0 : 7), t, s * 6);
    if (p.drums === 'drive' && (pos === 6 || pos === 14)) this.bass(chord[0] - 12, t, s * 2);
    // Arpeggio on the off-sixteenths.
    if (p.arp && pos % 2 === 0) this.pluck(chord[(pos / 2) % 3] + 12, t, s * 2, 0.035, 2200);
    // Melody: one note per eighth from the composed tune.
    if (pos % 2 === 0) {
      const n = this.tune[(Math.floor(step / 2)) % this.tune.length];
      if (n !== null && n !== undefined) {
        if (p.lead === 'bell') this.bell(n, t, s * 6);
        else if (p.lead === 'marimba') this.pluck(n, t, s * 3, 0.07, 3200);
        else this.pluck(n, t, s * 4, 0.08, 2600);
      }
    }
    this.drums(p.drums, pos, t);
  }

  private drums(kind: Piece['drums'], pos: number, t: number) {
    const full = this.busy > 0;
    switch (kind) {
      case 'none': return;
      case 'soft': if (pos % 4 === 2) this.hat(t, 0.012); if (full && pos % 8 === 0) this.kick(t, 0.25); return;
      case 'groove': if (pos === 0 || pos === 10) this.kick(t, 0.32); if (pos % 4 === 2) this.hat(t, 0.02); if (full && (pos === 4 || pos === 12)) this.snare(t, 0.12); if (full && pos % 2 === 1) this.hat(t, 0.01); return;
      case 'drive': if (pos % 4 === 0) this.kick(t, 0.36); if (pos === 4 || pos === 12) this.snare(t, 0.14); if (pos % 2 === 0) this.hat(t, pos % 4 === 2 ? 0.028 : 0.014); return;
      case 'storm': if (pos === 0) this.kick(t, 0.4, 70); if (pos === 10) this.kick(t, 0.22, 70); return;
    }
  }

  // ---------------------------------------------------------------- instruments
  private env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private pluck(m: number, t: number, dur: number, vol: number, bright: number) {
    const c = this.ctx!, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = hz(m);
    o2.type = 'sine'; o2.frequency.value = hz(m + 12);
    f.type = 'lowpass'; f.frequency.setValueAtTime(bright, t); f.frequency.exponentialRampToValueAtTime(500, t + dur);
    this.env(g, t, vol, 0.005, dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.bus!);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  private bell(m: number, t: number, dur: number) {
    const c = this.ctx!, g = c.createGain();
    this.env(g, t, 0.06, 0.004, dur);
    g.connect(this.bus!);
    for (const [ratio, v] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
      const o = c.createOscillator(), og = c.createGain(); o.type = 'sine'; o.frequency.value = hz(m) * ratio; og.gain.value = v;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  private pad(chord: number[], t: number, dur: number, vol: number) {
    if (!vol) return;
    const c = this.ctx!, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = this.mood === 'storm' ? 600 : 1100;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.8, dur / 3)); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4);
    f.connect(g); g.connect(this.bus!);
    for (const n of chord) for (const cents of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = cents;
      const og = c.createGain(); og.gain.value = 0.33; o.connect(og); og.connect(f); o.start(t); o.stop(t + dur + 0.5);
    }
  }
  private bass(m: number, t: number, dur: number) {
    const c = this.ctx!, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = hz(m);
    f.type = 'lowpass'; f.frequency.value = 420;
    this.env(g, t, 0.16, 0.01, dur);
    o.connect(f); f.connect(g); g.connect(this.bus!); o.start(t); o.stop(t + dur + 0.05);
  }
  private kick(t: number, vol: number, low = 45) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(low, t + 0.14);
    this.env(g, t, vol, 0.004, 0.24);
    o.connect(g); g.connect(this.master!); o.start(t); o.stop(t + 0.3);
  }
  private noiseHit(t: number, vol: number, type: BiquadFilterType, freq: number, dur: number) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq;
    this.env(g, t, vol, 0.002, dur);
    s.connect(f); f.connect(g); g.connect(this.master!); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  private hat(t: number, vol: number) { this.noiseHit(t, vol, 'highpass', 7500, 0.045); }
  private snare(t: number, vol: number) { this.noiseHit(t, vol, 'bandpass', 1800, 0.16); }

  /** Storms carry wind: filtered noise that swells and falls. */
  private startWind() {
    if (this.mood !== 'storm' || !this.ctx || this.wind) return;
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    src.buffer = this.noise; src.loop = true;
    f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.8;
    lfo.frequency.value = 0.09; lg.gain.value = 320; lfo.connect(lg); lg.connect(f.frequency);
    g.gain.value = 0.05;
    src.connect(f); f.connect(g); g.connect(this.master!);
    src.start(); lfo.start();
    this.wind = { src, gain: g };
  }
  private stopWind() { if (this.wind) { try { this.wind.src.stop(); } catch { /* already stopped */ } this.wind = null; } }
}

export const music = new Music();
