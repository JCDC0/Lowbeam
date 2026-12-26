/**
 * The short tunes that end something: a pursuit escaped, a bust, a race won (Jc, 0.68.0: "the escaped tune needs to be revamped"; before, a few
 * sawtooths that rose or fell). A small band written sample by sample: two distorted guitars, a bass, drums and a lead, in a room. Strings are
 * plucked ones (Karplus and Strong): a burst of noise that runs round a loop as long as its note. Pure: Node tests and renders it.
 */

import { clamp, lerp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

/** Samples between two stops, so that a tune can be made between frames. */
export const PIECE = 4096;
const hz = (/** @type {number} */ midi) => 440 * 2 ** ((midi - 69) / 12);
const pole = (/** @type {number} */ f, /** @type {number} */ sr) => 1 - Math.exp((-2 * Math.PI * f) / sr);

/**
 * A chord of the guitars: beat it falls on, lowest note, how long in beats, and whether the hand mutes it. A lead note: beat, note, beats, and where it is bent up from.
 * @typedef {[number, number, number, boolean?]} Chord
 * @typedef {[number, number, number, number?]} Note
 * @typedef {{ bpm: number, pickup: number, tail: number, chords: Chord[], leads: Note[][], kick: number[], snare: number[], hats: [number, number] | null, crash: number[], stop?: number, slam?: number }} Tune
 */

/**
 * `pickup` seconds of cymbal running backwards into the first beat. D minor throughout; the escape's lead ends on the F sharp that makes it major.
 * `leads` are takes of the same tune, one is drawn each time. `stop`: the beat from which the tape runs down, `slam` the beat a cell door falls shut.
 * @type {Record<'escaped' | 'busted' | 'won', Tune>}
 */
export const TUNES = {
  escaped: {
    bpm: 138, pickup: 0.42, tail: 2.6,
    chords: [[0, 38, 1.4], [1.5, 38, 0.4, true], [2, 41, 0.9], [3, 43, 0.9], [4, 38, 0.4, true], [4.5, 38, 0.4, true], [5, 46, 0.9], [6, 48, 1.4], [7.5, 48, 0.4, true], [8, 50, 1.5]],
    leads: [
      [[2, 74, 0.5], [2.5, 77, 0.5], [3, 79, 1, 77], [5, 77, 0.5], [5.5, 79, 0.5], [6, 81, 1], [7, 84, 1, 81], [8, 78, 4.5, 76]],
      [[1, 69, 0.5], [1.5, 74, 1.4], [3, 72, 0.5], [3.5, 74, 1.2], [5, 77, 1], [6, 76, 0.5], [6.5, 72, 0.5], [7, 76, 1, 74], [8, 78, 4.5, 74]],
      [[2, 81, 0.5], [2.5, 79, 0.5], [3, 77, 0.5], [3.5, 74, 1], [5, 74, 0.33], [5.33, 77, 0.33], [5.67, 79, 0.33], [6, 84, 1.8, 81], [8, 86, 1.5, 84], [9.5, 81, 0.5], [10, 78, 2.5, 76]],
    ],
    kick: [0, 1.5, 2.5, 4, 5.5, 6.5, 7.5, 8], snare: [1, 3, 5, 7, 7.5, 7.75], hats: [0, 8], crash: [0, 8],
  },
  won: {
    bpm: 144, pickup: 0.2, tail: 2,
    chords: [[0, 46, 0.9], [1, 48, 0.9], [2, 50, 1.4]],
    leads: [[[0, 77, 0.5], [0.5, 79, 0.5], [1, 81, 1], [2, 78, 3, 76]], [[0, 74, 0.33], [0.33, 77, 0.33], [0.67, 79, 0.33], [1, 84, 1, 81], [2, 86, 3, 84]]],
    kick: [0, 0.5, 1, 2], snare: [0.75, 1.5, 1.75], hats: [0, 2], crash: [2],
  },
  busted: {
    bpm: 104, pickup: 0, tail: 2,
    chords: [[0, 41, 0.9], [1, 38, 0.9], [2, 36, 0.9], [3, 33, 2]],
    leads: [[[0, 69, 1], [1, 65, 1], [2, 64, 1], [3, 57, 2.6]], [[0, 65, 0.5], [0.5, 64, 0.5], [1, 62, 1], [2, 58, 1], [3, 57, 2.6, 58]]],
    kick: [0, 1, 2, 3], snare: [1.5, 2.5, 2.75], hats: null, crash: [0], stop: 3.3, slam: 5.2,
  },
};

/** Seconds a tune lasts. @param {keyof typeof TUNES} kind */
export function tuneLength(kind) {
  const t = TUNES[kind];
  const [at, , beats] = t.chords[t.chords.length - 1];
  return t.pickup + ((at + beats) * 60) / t.bpm + t.tail;
}

/**
 * One plucked string, added to `out`.
 * @param {Float32Array} out @param {number} sr @param {() => number} rand
 * @param {{ at: number, f: number, seconds: number, gain: number, damp: number, bright: number, from?: number, shake?: number }} o
 *   `damp` seconds until it has died to a third, `bright` 0 to 1, `from` the pitch it is bent up from, `shake` how far a held note trembles
 */
function* pluck(out, sr, rand, { at, f, seconds, gain, damp, bright, from = f, shake = 0 }) {
  const start = Math.round(at * sr);
  const n = Math.min(out.length - start, Math.round((seconds + 0.05) * sr));
  const size = Math.ceil(sr / Math.min(f, from)) + 4;
  const line = new Float32Array(size);
  let lp = 0;
  for (let i = 0; i < size; i++) {
    lp += (rand() * 2 - 1 - lp) * lerp(0.25, 0.9, bright);
    line[i] = lp;
  }
  const keep = Math.exp(-1 / (damp * f));
  const soft = lerp(0.42, 0.12, bright);
  const off = seconds * sr;
  const kOff = Math.exp(-1 / (0.012 * sr));
  let [w, was, hand] = [0, 0, 1];
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const bend = from + (f - from) * clamp((t - 0.05) / 0.09, 0, 1);
    const pitch = bend * (1 + shake * clamp((t - 0.35) / 0.5, 0, 1) * Math.sin(2 * Math.PI * 5.6 * t));
    // The averaging takes half a sample and a little more.
    let r = w - sr / pitch + soft;
    if (r < 0) r += size;
    const a = Math.floor(r);
    const v = lerp(line[a % size], line[(a + 1) % size], r - a);
    const y = (v * (1 - soft) + was * soft) * keep;
    was = v;
    line[w] = y;
    w = (w + 1) % size;
    if (i > off) hand *= kOff;
    out[start + i] += y * gain * hand;
  }
}

/** The amplifier and its speaker: what is played is driven hard, and only its middle comes out. @param {Float32Array} a @param {number} sr @param {number} drive @param {number} top Hz */
function* amp(a, sr, drive, top) {
  const [kLow, kTop, kBox] = [pole(95, sr), pole(top, sr), pole(420, sr)];
  let [low, t1, t2, box, hold] = [0, 0, 0, 0, 0];
  const kHold = pole(70, sr);
  for (let i = 0; i < a.length; i++) {
    if (i % PIECE === 0) yield i;
    low += (a[i] - low) * kLow;
    const x = Math.tanh((a[i] - low * 0.7) * drive);
    t1 += (x - t1) * kTop;
    t2 += (t1 - t2) * kTop;
    // A closed box: a little less at 400 Hz, where distortion turns to mud.
    box += (t2 - box) * kBox;
    const y = t2 - box * 0.28;
    hold += (y - hold) * kHold;
    a[i] = y - hold;
  }
}

/** @param {Float32Array} out @param {number} sr @param {() => number} rand @param {number} at @param {number} [g] */
function kick(out, sr, rand, at, g = 1) {
  const start = Math.round(at * sr);
  const n = Math.min(out.length - start, Math.round(0.34 * sr));
  let [phase, lp] = [0, 0];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (47 + 130 * Math.exp(-t / 0.022))) / sr;
    lp += (rand() * 2 - 1 - lp) * 0.35;
    out[start + i] += g * (Math.tanh(Math.sin(phase) * 1.9) * Math.exp(-t / 0.11) + lp * 1.1 * Math.exp(-t / 0.006));
  }
}

/** @param {Float32Array} out @param {number} sr @param {() => number} rand @param {number} at @param {number} [g] */
function snare(out, sr, rand, at, g = 1) {
  const start = Math.round(at * sr);
  const n = Math.min(out.length - start, Math.round(0.4 * sr));
  let [phase, lp, hp] = [0, 0, 0];
  const [kLp, kHp] = [pole(7600, sr), pole(1300, sr)];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (182 + 90 * Math.exp(-t / 0.012))) / sr;
    lp += (rand() * 2 - 1 - lp) * kLp;
    hp += (lp - hp) * kHp;
    out[start + i] += g * Math.tanh((lp - hp) * 2.1 * Math.exp(-t / 0.085) + Math.sin(phase) * 0.8 * Math.exp(-t / 0.05));
  }
}

/** A cymbal: noise with a cluster of steel in it. @param {Float32Array} out @param {number} sr @param {() => number} rand @param {number} at @param {number} g @param {number} fall seconds @param {boolean} [backwards] it swells instead, and ends at `at` */
function* cymbal(out, sr, rand, at, g, fall, backwards = false) {
  const n = Math.round(Math.min(fall * 3.4, backwards ? at : Infinity) * sr);
  const start = Math.round(at * sr) - (backwards ? n : 0);
  const tones = [3170, 4330, 5210, 6640, 8120, 9410].map((f) => ({ w: (2 * Math.PI * f * (0.97 + 0.06 * rand())) / sr, re: 0, im: 0, r: Math.exp((-Math.PI * f * 0.012) / sr) }));
  let hp = 0;
  const kHp = pole(4200, sr);
  for (let i = 0; i < n && start + i < out.length; i++) {
    if (i % PIECE === 0) yield i;
    const v = rand() * 2 - 1;
    hp += (v - hp) * kHp;
    let s = (v - hp) * 0.5;
    for (const o of tones) {
      const re = (o.re * Math.cos(o.w) - o.im * Math.sin(o.w)) * o.r + v * 0.06;
      o.im = (o.re * Math.sin(o.w) + o.im * Math.cos(o.w)) * o.r;
      o.re = re;
      s += re * 0.32;
    }
    const t = (backwards ? n - i : i) / sr;
    out[start + i] += g * s * Math.exp(-t / fall) * Math.min(1, t / 0.002);
  }
}

/** A cell door: a slab of steel, then its bolt. @param {Float32Array} out @param {number} sr @param {() => number} rand @param {number} at */
function* door(out, sr, rand, at) {
  for (const [late, f0, fall, g] of [[0, 1, 0.55, 1], [0.21, 2.6, 0.12, 0.6]]) {
    const start = Math.round((at + late) * sr);
    const n = Math.min(out.length - start, Math.round(fall * 4 * sr));
    const tones = [97, 163, 241, 388, 611, 957].map((f, k) => ({ f: f * f0, a: 1 / (1 + 0.35 * k), re: 0, im: 0 }));
    for (let i = 0; i < n; i++) {
      if (i % PIECE === 0) yield i;
      const t = i / sr;
      const v = (rand() * 2 - 1) * Math.exp(-t / 0.012);
      let s = v * 0.7;
      for (const o of tones) {
        const w = (2 * Math.PI * o.f * (1 + 0.004 * Math.sin(t * (31 + o.f * 0.01)))) / sr;
        const r = Math.exp(-1 / (sr * fall * (1 - 0.0004 * o.f)));
        const re = (o.re * Math.cos(w) - o.im * Math.sin(w)) * r + v * 0.11;
        o.im = (o.re * Math.sin(w) + o.im * Math.cos(w)) * r;
        o.re = re;
        s += re * o.a;
      }
      out[start + i] += Math.tanh(s * 0.8) * g;
    }
  }
}

/**
 * One tune, left and right. Runs a few milliseconds at a time; the last value is the samples.
 * @param {number} sr @param {keyof typeof TUNES} kind @param {number} seed @param {number} [take] which of its leads
 * @returns {Generator<number, Float32Array[]>}
 */
export function* tuneSteps(sr, kind, seed, take = 0) {
  const { bpm, pickup, chords, leads, kick: kicks, snare: snares, hats, crash, stop, slam } = TUNES[kind];
  const rand = makeRng(seed).next;
  const beat = 60 / bpm;
  const at = (/** @type {number} */ b) => pickup + b * beat;
  const n = Math.round(tuneLength(kind) * sr);
  const track = () => new Float32Array(n);
  // What is struck last rings to the end.
  const last = chords[chords.length - 1][0];
  const held = (/** @type {number} */ b, /** @type {number} */ beats) => (b >= last || b + beats > last + 1 ? n / sr - at(b) : beats * beat);

  // Two guitars that never play quite together, one on each side.
  const guitars = [track(), track()];
  for (const [side, g] of guitars.entries()) {
    for (const [b, low, beats, muted] of chords) {
      const late = side ? 0.006 + 0.008 * rand() : 0.004 * rand();
      const seconds = held(b, beats);
      for (const [k, step] of [0, 7, 12].entries()) {
        const f = hz(low + step) * (1 + (side ? 0.0022 : -0.0016) + 0.0008 * (rand() - 0.5));
        yield* pluck(g, sr, rand, { at: at(b) + late + k * 0.004, f, seconds, gain: muted ? 0.75 : 1, damp: muted ? 0.09 : 2.4, bright: muted ? 0.35 : 0.8 });
      }
    }
    yield* amp(g, sr, 5.5, 4300);
  }

  const bass = track();
  for (const [b, low, beats, muted] of chords) yield* pluck(bass, sr, rand, { at: at(b), f: hz(low - 12), seconds: held(b, beats), gain: 1, damp: muted ? 0.16 : 2, bright: 0.45 });
  yield* amp(bass, sr, 2.6, 1500);
  // The speaker cut the lowest away: a second string clean under it.
  const under = track();
  for (const [b, low, beats, muted] of chords) yield* pluck(under, sr, rand, { at: at(b), f: hz(low - 12), seconds: held(b, beats), gain: 1, damp: muted ? 0.14 : 1.6, bright: 0.05 });

  const lead = track();
  for (const [b, note, beats, from] of leads[take % leads.length]) {
    yield* pluck(lead, sr, rand, { at: at(b), f: hz(note), seconds: held(b, beats), gain: 1, damp: 3.2, bright: 0.75, from: hz(from ?? note), shake: 0.008 });
  }
  yield* amp(lead, sr, 7, 3600);

  const drums = track();
  for (const b of kicks) {
    kick(drums, sr, rand, at(b));
    yield 0;
  }
  for (const b of snares) {
    snare(drums, sr, rand, at(b), b % 1 ? 0.6 : 1);
    yield 0;
  }
  const brass = track();
  for (const b of crash) yield* cymbal(brass, sr, rand, at(b), 0.9, 0.75);
  if (hats) for (let b = hats[0]; b < hats[1]; b += 0.5) yield* cymbal(brass, sr, rand, at(b), b % 1 ? 0.5 : 0.32, 0.035);
  if (pickup) yield* cymbal(brass, sr, rand, pickup, 0.8, 0.13, true);
  yield 0;

  const out = [track(), track()];
  const echo = Math.round(beat * 0.75 * sr);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const mid = drums[i] * 0.62 + bass[i] * 0.5 + under[i] * 0.55 + lead[i] * 0.95;
    const tail = i >= echo ? lead[i - echo] * 0.26 : 0;
    const tail2 = i >= 2 * echo ? lead[i - 2 * echo] * 0.15 : 0;
    out[0][i] = mid + guitars[0][i] * 0.4 + guitars[1][i] * 0.1 + brass[i] * 0.34 + tail;
    out[1][i] = mid + guitars[1][i] * 0.4 + guitars[0][i] * 0.1 + brass[Math.max(0, i - 11)] * 0.34 + tail2;
  }

  if (stop !== undefined) {
    // The tape runs down: read ever slower, to nothing.
    const from = Math.round(at(stop) * sr);
    const over = 1.15 * sr;
    for (const side of out) {
      const whole = side.slice(from);
      for (let i = 0, r = 0; i < whole.length; i++) {
        if (i % PIECE === 0) yield i;
        const k = Math.max(0, 1 - i / over);
        const j = Math.floor(r);
        side[from + i] = k > 0.02 ? lerp(whole[j] ?? 0, whole[j + 1] ?? 0, r - j) * Math.min(1, k * 4) : 0;
        r += k ** 1.3;
      }
    }
  }

  if (slam !== undefined) {
    // After the band has died: nothing but the door.
    const steel = track();
    yield* door(steel, sr, rand, at(slam));
    for (const side of out) {
      for (let i = 0; i < n; i++) {
        if (i % PIECE === 0) yield i;
        side[i] += steel[i] * 0.8;
      }
    }
  }

  // It fades with the last chord, and is as loud as the loudest of the other effects.
  const fade = TUNES[kind].tail * sr;
  let top = 1e-9;
  for (const side of out) {
    for (let i = 0; i < n; i++) {
      if (i % PIECE === 0) yield i;
      side[i] = Math.tanh(side[i] * 1.3) * Math.min(1, (n - i) / fade) ** 1.5;
      top = Math.max(top, Math.abs(side[i]));
    }
  }
  for (const side of out) {
    for (let i = 0; i < n; i++) {
      if (i % PIECE === 0) yield i;
      side[i] *= 0.9 / top;
    }
  }
  return out;
}
