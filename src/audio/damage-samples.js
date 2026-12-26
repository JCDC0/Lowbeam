/**
 * The one-off sounds of a breaking car, written sample by sample. Pure: Node tests and renders them, damage-sounds.js puts
 * them in buffers. All of it is noise shaped by time and tone. No sine waves: a falling one is a drum, a few steady ones
 * are a tin can.
 */

import { clamp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

/** Reference peak of the turbo burst (`PEAK` in turbo-samples.js). */
export const TURBO_PEAK = 0.96;

/** Target sample peak for a level in dB against the peak of the turbo's burst. @param {number} db */
export const dbToPeak = (db) => TURBO_PEAK * 10 ** (db / 20);

/** Nominal lengths (s) and levels (dB vs turbo burst peak) for the six explosions. */
export const BLAST_SPECS = /** @type {const} */ ({
  car: [
    { length: 3.4, db: -1 },
    { length: 3.0, db: -1 },
    { length: 4.0, db: -1 },
  ],
  tank: [{ length: 4.6, db: 0 }],
  small: [{ length: 0.9, db: -6 }],
  heavy: [{ length: 5.2, db: 0 }],
});

/** @typedef {'car' | 'tank' | 'small' | 'heavy'} BlastKind */

/** Control-rate step for pitch wander and filter updates. */
const STEP = 32;

/** One pole low-pass coefficient. @param {number} f Hz @param {number} sr */
export const pole = (f, sr) => 1 - Math.exp((-2 * Math.PI * Math.min(Math.max(f, 1), sr * 0.44)) / sr);

/** Per-sample multiplier for exponential decay to 1/e in `s` seconds. @param {number} s @param {number} sr */
export const decay = (s, sr) => Math.exp(-1 / Math.max(1, s * sr));

/**
 * Zero-delay-feedback state-variable filter (LP, BP with 0 dB peak, HP). Stays stable while swept
 * at high Q, which keeps sliding resonances clean.
 */
export class SvFilter {
  constructor() {
    this.ic1eq = 0;
    this.ic2eq = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.a3 = 0;
    this.k = 1;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
  }

  /** @param {number} f Hz @param {number} q @param {number} sr */
  tune(f, q, sr) {
    const fc = clamp(f, 15, sr * 0.44);
    const g = Math.tan((Math.PI * fc) / sr);
    const k = 1 / Math.max(0.25, q);
    this.k = k;
    this.a1 = 1 / (1 + g * (g + k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  /** @param {number} v0 input sample */
  step(v0) {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    this.lp = v2;
    this.bp = v1 * this.k;
    this.hp = v0 - this.k * v1 - v2;
    return this.bp;
  }
}

/**
 * Smooth random pitch drift returning values in [-1, 1], aimed at `rate` Hz (7 to 13 Hz).
 * @param {() => number} rand @param {number} rate @param {number} sr @param {number} [step]
 */
export function wanderer(rand, rate, sr, step = STEP) {
  let v = 0;
  let aim = 0;
  const k = 1 - Math.exp((-4 * rate * step) / sr);
  return () => {
    if (rand() < (rate * step) / sr) aim = rand() * 2 - 1;
    return (v += (aim - v) * k);
  };
}

/**
 * Removes DC, tapers the tail and scales to a peak.
 * @param {Float32Array} a @param {number} sr @param {number} peak @param {number} [fadeSec]
 */
export function finish(a, sr, peak, fadeSec = 0.08) {
  const kHold = pole(24, sr);
  let hold = 0;
  const n = a.length;
  const fadeN = Math.max(1, Math.min(Math.round(sr * fadeSec), Math.floor(n * 0.25)));
  let m = 1e-9;
  for (let i = 0; i < n; i++) {
    hold += (a[i] - hold) * kHold;
    let y = a[i] - hold;
    if (i > n - fadeN) y *= (n - i) / fadeN;
    a[i] = y;
    const ay = Math.abs(y);
    if (ay > m) m = ay;
  }
  const s = peak / m;
  for (let i = 0; i < n; i++) a[i] *= s;
  return a;
}

/** Scales to a peak without altering existing tail shape. @param {Float32Array} a @param {number} [peak] */
function level(a, peak = 0.95) {
  let m = 1e-9;
  for (const x of a) m = Math.max(m, Math.abs(x));
  for (let i = 0; i < a.length; i++) a[i] *= peak / m;
  return a;
}

/** Samples of a blast between two stops: under a millisecond of work, so that it can be made between frames. */
const PIECE = 2048;

/** Seed spread factors: length in [0.9, 1.1], pitch in [0.95, 1.05]. @param {() => number} rand */
const spread = (rand) => ({ kLen: 0.9 + 0.2 * rand(), kPitch: 0.95 + 0.1 * rand() });

/**
 * Car blast 1: crack (HP 1800, A 0.3 D 14 ms), body (LP 4200 > 300, D 190 ms), boiling roll
 * (LP 700, swells 40 to 120 ms, D 900 ms) and dirt falling from 0.45 s.
 * @param {number} sr @param {number} seed @param {number} [seconds] @param {number} [pitchScale]
 * @param {number} [db]
 */
export function* carBlast1Steps(sr, seed, seconds, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchScale;
  const len = seconds ?? 3.4 * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const crackF = new SvFilter();
  const bodyF = new SvFilter();
  const rollF = new SvFilter();
  const rollF2 = new SvFilter();
  const dirtF = new SvFilter();
  const dirtF2 = new SvFilter();
  crackF.tune(1800 * p, 0.707, sr);
  rollF.tune(700 * p, 0.72, sr);
  rollF2.tune(700 * p, 0.72, sr);
  dirtF.tune(750 * p, 0.72, sr);
  dirtF2.tune(750 * p, 0.72, sr);
  const dCrack = 0.014 * kLen;
  const aCrack = 0.0003;
  const dBody = 0.19 * kLen;
  const dRoll = 0.9 * kLen;
  const dirtAt = 0.45 * kLen;
  let swell = 0.7;
  let aim = 0.7;
  let nextSwell = 0;
  let grain = 0;
  const gFall = decay(0.011 * kLen, sr);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (i >= nextSwell) {
      aim = 0.35 + 0.65 * rand();
      nextSwell = i + sr * (0.04 + 0.08 * rand()) * kLen;
    }
    swell += (aim - swell) * 0.0014;
    if (i % STEP === 0) {
      const fBody = (300 + (4200 - 300) * Math.exp(-t / dBody)) * p;
      bodyF.tune(fBody, 0.72, sr);
    }
    crackF.step(w);
    bodyF.step(w);
    rollF.step(rand() * 2 - 1);
    rollF2.step(rollF.lp);
    const crack = crackF.hp * 1.4 * (1 - Math.exp(-t / aCrack)) * Math.exp(-t / dCrack);
    const body = bodyF.lp * 1.45 * (1 - Math.exp(-t / 0.004)) * Math.exp(-t / dBody);
    const roll = rollF2.lp * (4.4 * swell + 1.6) * Math.min(1, t / 0.05) * Math.exp(-t / dRoll);
    if (t > dirtAt && rand() < (55 * Math.exp(-(t - dirtAt) / (0.8 * kLen))) / sr) grain = 0.25 + 0.55 * rand();
    grain *= gFall;
    dirtF.step(w * grain);
    dirtF2.step(dirtF.lp);
    out[i] = Math.tanh((body + roll) * 1.35) + crack + dirtF2.lp * 0.24;
  }
  return finish(out, sr, dbToPeak(db), Math.min(0.4, len * 0.12));
}

/**
 * Car blast 2: two cracks 38 ms apart, darker body (LP 2600 > 220, D 260 ms), and glass grains
 * (HP 5200, 90 a second) falling for 0.9 s.
 * @param {number} sr @param {number} seed
 */
export function* carBlast2Steps(sr, seed) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const len = 3.0 * kLen;
  const n = Math.round(sr * len);
  const out = new Float32Array(n);
  const crackF = new SvFilter();
  const bodyF = new SvFilter();
  const rollF = new SvFilter();
  const glassF = new SvFilter();
  crackF.tune(1950 * kPitch, 0.72, sr);
  rollF.tune(520 * kPitch, 0.75, sr);
  glassF.tune(5200 * kPitch, 0.85, sr);
  const gap = 0.038 * kLen;
  const dCrack = 0.014 * kLen;
  const dBody = 0.26 * kLen;
  const dRoll = 0.78 * kLen;
  const glassEnd = 0.9 * kLen;
  let swell = 0.65;
  let aim = 0.65;
  let nextSwell = 0;
  let shard = 0;
  const shardFall = decay(0.0022 * kLen, sr);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (i >= nextSwell) {
      aim = 0.35 + 0.65 * rand();
      nextSwell = i + sr * (0.045 + 0.075 * rand()) * kLen;
    }
    swell += (aim - swell) * 0.0014;
    if (i % STEP === 0) {
      bodyF.tune((220 + (2600 - 220) * Math.exp(-t / dBody)) * kPitch, 0.74, sr);
    }
    crackF.step(w);
    bodyF.step(w);
    rollF.step(rand() * 2 - 1);
    const c1 = (1 - Math.exp(-t / 0.0003)) * Math.exp(-t / dCrack);
    const dt2 = t - gap;
    const c2 = dt2 > 0 ? 0.9 * (1 - Math.exp(-dt2 / 0.0003)) * Math.exp(-dt2 / dCrack) : 0;
    const crack = crackF.hp * 1.35 * (c1 + c2);
    const body = bodyF.lp * 1.65 * (1 - Math.exp(-t / 0.004)) * Math.exp(-t / dBody);
    const roll = rollF.lp * (2.4 * swell + 0.8) * Math.min(1, t / 0.04) * Math.exp(-t / dRoll);
    if (t > 0.05 && t < glassEnd && rand() < 90 / sr) shard = (0.3 + 0.7 * rand()) * (1 - 0.5 * (t / glassEnd));
    shard *= shardFall;
    glassF.step(w * shard);
    out[i] = Math.tanh((body + roll) * 1.4) + crack + glassF.hp * 0.55;
  }
  return finish(out, sr, dbToPeak(-1), 0.36);
}

/**
 * Car blast 3: body first (A 9 ms), crack 25 ms later, long low roll (LP 480, D 1300 ms), and
 * metal resonances N(610, 9), N(940, 8), N(1510, 10) at -16 dB.
 * @param {number} sr @param {number} seed
 */
export function* carBlast3Steps(sr, seed) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const len = 4.0 * kLen;
  const n = Math.round(sr * len);
  const out = new Float32Array(n);
  const bodyF = new SvFilter();
  const crackF = new SvFilter();
  const rollF = new SvFilter();
  const metalF = [
    { f: 610 * kPitch, q: 9, sv: new SvFilter(), w: wanderer(rand, 8.5, sr), amp: 1 },
    { f: 940 * kPitch, q: 8, sv: new SvFilter(), w: wanderer(rand, 10.7, sr), amp: 0.85 },
    { f: 1510 * kPitch, q: 10, sv: new SvFilter(), w: wanderer(rand, 12.1, sr), amp: 0.7 },
  ];
  crackF.tune(1850 * kPitch, 0.72, sr);
  rollF.tune(480 * kPitch, 0.72, sr);
  const aBody = 0.009 * kLen;
  const dBody = 0.28 * kLen;
  const crackAt = 0.025 * kLen;
  const dCrack = 0.014 * kLen;
  const dRoll = 1.3 * kLen;
  const dMetal = 0.42 * kLen;
  const metalGain = 10 ** (-15 / 20);
  let swell = 0.7;
  let aim = 0.7;
  let nextSwell = 0;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    if (i >= nextSwell) {
      aim = 0.35 + 0.65 * rand();
      nextSwell = i + sr * (0.04 + 0.08 * rand()) * kLen;
    }
    swell += (aim - swell) * 0.0011;
    if (i % STEP === 0) {
      bodyF.tune((200 + (3000 - 200) * Math.exp(-t / dBody)) * kPitch, 0.72, sr);
      for (const m of metalF) m.sv.tune(m.f * (1 + 0.016 * m.w()), m.q, sr);
    }
    bodyF.step(w);
    crackF.step(w);
    rollF.step(v);
    const body = bodyF.lp * 1.9 * (1 - Math.exp(-t / aBody)) * Math.exp(-t / dBody);
    const tc = t - crackAt;
    const crack = tc > 0 ? crackF.hp * 1.35 * (1 - Math.exp(-tc / 0.0003)) * Math.exp(-tc / dCrack) : 0;
    const roll = rollF.lp * (3.0 * swell + 1.0) * Math.min(1, t / 0.06) * Math.exp(-t / dRoll);
    const excite = v * (tc > 0 ? 1.2 * Math.exp(-tc / dMetal) : 0.35 * Math.exp(-t / dMetal));
    let metal = 0;
    for (const m of metalF) metal += m.sv.step(excite) * m.amp;
    out[i] = Math.tanh((body + roll) * 1.35) + crack + metal * metalGain * 0.9;
  }
  return finish(out, sr, dbToPeak(-1), 0.4);
}

/**
 * Fuel tank blast: car blast 1 at 0.85 pitch, then at 0.18 s a whoomp (LP 240, A 60 D 420 ms)
 * and flames (LP 1100) beating at 11 Hz for 1.6 s.
 * @param {number} sr @param {number} seed
 */
export function* tankBlastSteps(sr, seed) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const len = 4.6 * kLen;
  const base = yield* carBlast1Steps(sr, seed ^ 0x2f1d, len, 0.85, -1);
  const n = base.length;
  const out = new Float32Array(n);
  const whoompF = new SvFilter();
  const flameF = new SvFilter();
  whoompF.tune(240 * kPitch, 0.72, sr);
  flameF.tune(1100 * kPitch, 0.7, sr);
  const wAt = 0.18 * kLen;
  const wA = 0.06 * kLen;
  const wD = 0.42 * kLen;
  const fEnd = 1.6 * kLen;
  const drift = wanderer(rand, 8, sr);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    whoompF.step(w);
    flameF.step(v);
    let x = base[i];
    const tw = t - wAt;
    if (tw > 0) {
      const whoompEnv = (1 - Math.exp(-tw / wA)) * Math.exp(-tw / wD);
      x += whoompF.lp * 3.8 * whoompEnv;
      phase += (11 * (1 + 0.08 * (i % STEP === 0 ? drift() : 0))) / sr;
      const beat = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(2 * Math.PI * phase));
      const fEnv = Math.min(1, tw / 0.08) * Math.exp(-tw / (fEnd * 0.55)) * (tw < fEnd ? 1 : Math.exp(-(tw - fEnd) / 0.35));
      x += flameF.lp * 1.1 * beat * fEnv;
    }
    out[i] = Math.tanh(x * 1.15);
  }
  return finish(out, sr, dbToPeak(0), 0.45);
}

/**
 * Small blast (mine, blown engine): crack (HP 2600, D 9 ms), body (LP 5200 > 700, D 70 ms), and
 * grit (HP 3000) for 0.4 s.
 * @param {number} sr @param {number} seed
 */
export function* smallBlastSteps(sr, seed) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const len = 0.9 * kLen;
  const n = Math.round(sr * len);
  const out = new Float32Array(n);
  const crackF = new SvFilter();
  const bodyF = new SvFilter();
  const gritF = new SvFilter();
  crackF.tune(2600 * kPitch, 0.72, sr);
  gritF.tune(3000 * kPitch, 0.75, sr);
  const dCrack = 0.009 * kLen;
  const dBody = 0.07 * kLen;
  const gritEnd = 0.4 * kLen;
  let grain = 0;
  const gFall = decay(0.006 * kLen, sr);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (i % STEP === 0) {
      bodyF.tune((700 + (5200 - 700) * Math.exp(-t / dBody)) * kPitch, 0.72, sr);
    }
    crackF.step(w);
    bodyF.step(w);
    const crack = crackF.hp * 1.2 * (1 - Math.exp(-t / 0.00025)) * Math.exp(-t / dCrack);
    const body = bodyF.lp * 1.55 * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / dBody);
    if (t > 0.02 && t < gritEnd && rand() < (140 * (1 - t / gritEnd)) / sr) grain = 0.35 + 0.65 * rand();
    grain *= gFall;
    gritF.step(w * grain);
    const tail = bodyF.lp * 0.35 * Math.exp(-t / (0.28 * kLen));
    out[i] = Math.tanh((crack + body + tail) * 1.4) + gritF.hp * 0.65;
  }
  return finish(out, sr, dbToPeak(-6), 0.12);
}

/**
 * Heavy blast (truck, pursuit breaker): body (LP 1500 > 110, A 5 D 480 ms), three later thuds
 * (LP 160) at 0.3, 0.55 and 0.95 s, and steel resonances N(290, 7), N(455, 8), N(720, 9), D 700 ms.
 * @param {number} sr @param {number} seed
 */
export function* heavyBlastSteps(sr, seed) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const len = 5.2 * kLen;
  const n = Math.round(sr * len);
  const out = new Float32Array(n);
  const bodyF = new SvFilter();
  const thudF = new SvFilter();
  const rollF = new SvFilter();
  const steelF = [
    { f: 290 * kPitch, q: 7, sv: new SvFilter(), w: wanderer(rand, 7.3, sr), amp: 1 },
    { f: 455 * kPitch, q: 8, sv: new SvFilter(), w: wanderer(rand, 9.6, sr), amp: 0.85 },
    { f: 720 * kPitch, q: 9, sv: new SvFilter(), w: wanderer(rand, 11.8, sr), amp: 0.7 },
  ];
  thudF.tune(160 * kPitch, 0.72, sr);
  rollF.tune(360 * kPitch, 0.7, sr);
  const aBody = 0.005 * kLen;
  const dBody = 0.48 * kLen;
  const dSteel = 0.7 * kLen;
  const dRoll = 1.65 * kLen;
  const thuds = [
    [0.3 * kLen, 0.95],
    [0.55 * kLen, 0.78],
    [0.95 * kLen, 0.6],
  ];
  let swell = 0.7;
  let aim = 0.7;
  let nextSwell = 0;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    if (i >= nextSwell) {
      aim = 0.4 + 0.6 * rand();
      nextSwell = i + sr * (0.06 + 0.1 * rand()) * kLen;
    }
    swell += (aim - swell) * 0.0009;
    if (i % STEP === 0) {
      bodyF.tune((110 + (1500 - 110) * Math.exp(-t / dBody)) * kPitch, 0.72, sr);
      for (const m of steelF) m.sv.tune(m.f * (1 + 0.015 * m.w()), m.q, sr);
    }
    bodyF.step(w);
    thudF.step(v);
    rollF.step(rand() * 2 - 1);
    const body = bodyF.lp * 2.5 * (1 - Math.exp(-t / aBody)) * Math.exp(-t / dBody);
    let thud = 0;
    for (const [at, amp] of thuds) {
      const dt = t - at;
      if (dt > 0) thud += amp * (1 - Math.exp(-dt / 0.008)) * Math.exp(-dt / (0.14 * kLen));
    }
    const roll = rollF.lp * (2.2 * swell + 0.7) * Math.min(1, t / 0.08) * Math.exp(-t / dRoll);
    const excite = v * Math.exp(-t / dSteel);
    let steel = 0;
    for (const m of steelF) steel += m.sv.step(excite) * m.amp;
    out[i] = Math.tanh((body + thudF.lp * thud * 3.8 + roll) * 1.3) + steel * 0.45;
  }
  return finish(out, sr, dbToPeak(0), 0.5);
}

/** Runs one of the generators above to its end. @param {Generator<number, Float32Array>} steps */
export function whole(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** @param {number} sr @param {number} seed @param {number} [seconds] @param {number} [pitchScale] @param {number} [db] */
export const carBlast1 = (sr, seed, seconds, pitchScale, db) => whole(carBlast1Steps(sr, seed, seconds, pitchScale, db));
/** @param {number} sr @param {number} seed */
export const carBlast2 = (sr, seed) => whole(carBlast2Steps(sr, seed));
/** @param {number} sr @param {number} seed */
export const carBlast3 = (sr, seed) => whole(carBlast3Steps(sr, seed));
/** @param {number} sr @param {number} seed */
export const tankBlast = (sr, seed) => whole(tankBlastSteps(sr, seed));
/** @param {number} sr @param {number} seed */
export const smallBlast = (sr, seed) => whole(smallBlastSteps(sr, seed));
/** @param {number} sr @param {number} seed */
export const heavyBlast = (sr, seed) => whole(heavyBlastSteps(sr, seed));

/**
 * One of the six blasts by kind and variant, a piece at a time.
 * @param {number} sr @param {BlastKind} kind @param {number} seed @param {number} [variant] 0..2 for `car`
 */
export function blastSteps(sr, kind, seed, variant = 0) {
  if (kind === 'tank') return tankBlastSteps(sr, seed);
  if (kind === 'small') return smallBlastSteps(sr, seed);
  if (kind === 'heavy') return heavyBlastSteps(sr, seed);
  return [carBlast1Steps, carBlast2Steps, carBlast3Steps][variant % 3](sr, seed);
}

/** @param {number} sr @param {BlastKind} kind @param {number} seed @param {number} [variant] */
export const blastSample = (sr, kind, seed, variant) => whole(blastSteps(sr, kind, seed, variant));

/**
 * A fuel tank going up: delegates to car blast 1 so existing callers and tests stay aligned.
 * @param {number} sr @param {number} seed @param {number} [seconds]
 */
export function explosion(sr, seed, seconds = 3.6) {
  return carBlast1(sr, seed, seconds, 1, -1);
}

/**
 * A tire bursting: one dry bang, over in a blink. The air that follows is `leak`.
 * @param {number} sr @param {number} seed
 */
export function pop(sr, seed) {
  const rand = makeRng(seed).next;
  const n = Math.round(sr * 0.22);
  const out = new Float32Array(n);
  let lo = 0;
  let body = 0;
  let base = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    lo += (w - lo) * pole(5200, sr);
    body += (w - body) * pole(1300, sr);
    base += (body - base) * pole(260, sr);
    const x = lo * 2.4 * Math.exp(-t / 0.0045) + (body - base) * 2.6 * Math.exp(-t / 0.016) + (w - lo) * 0.12 * Math.exp(-t / 0.05);
    out[i] = Math.tanh(x * 1.8) * (1 - Math.exp(-t / 0.00015));
  }
  return level(out);
}

/**
 * Air whistling out of the holes: a hiss with two thin whistles in it that sink and sputter as the pressure goes.
 * @param {number} sr @param {number} seed @param {number} [seconds]
 */
export function leak(sr, seed, seconds = 2.4) {
  const rand = makeRng(seed).next;
  const n = Math.round(sr * seconds);
  const out = new Float32Array(n);
  const whistles = [{ f: 2900 + 700 * rand(), g: 1, x1: 0, x2: 0 }, { f: 4300 + 900 * rand(), g: 0.5, x1: 0, x2: 0 }];
  let lp = 0;
  let wander = 0;
  let turn = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = t / seconds;
    const w = rand() * 2 - 1;
    lp += (w - lp) * pole(3400, sr);
    wander += ((rand() * 2 - 1) - wander) * 0.0006;
    turn += (11 - 5 * u) / sr;
    const round = 0.62 + 0.38 * Math.sin(2 * Math.PI * turn);
    let x = (w - lp) * 0.34;
    for (const v of whistles) {
      const f = v.f * (1 - 0.5 * u) * (1 + 1.2 * wander);
      const r = 1 - (Math.PI * 45) / sr;
      const y = w * 0.012 + 2 * r * Math.cos((2 * Math.PI * f) / sr) * v.x1 - r * r * v.x2;
      v.x2 = v.x1;
      v.x1 = y;
      x += y * v.g * 1.5;
    }
    out[i] = x * round * Math.min(1, t / 0.02) * (1 - u) ** 1.4;
  }
  return level(out);
}

/**
 * A panel or a lump of the car hitting the road: a heavy crunch of many small blows, dead at once, then it scrapes along.
 * @param {number} sr @param {number} seed @param {number} [seconds]
 */
export function crunch(sr, seed, seconds = 0.95) {
  const rand = makeRng(seed).next;
  const n = Math.round(sr * seconds);
  const out = new Float32Array(n);
  const modes = Array.from({ length: 22 }, (_, i) => ({ f: 130 * Math.pow(1.17, i) * (0.92 + 0.16 * rand()), d: 0.008 + 0.018 * rand(), g: 0.5 + rand(), x1: 0, x2: 0 }));
  const blows = [{ at: 0, g: 1 }];
  for (let k = 0, at = 0; k < 9; k++) {
    at += 0.008 + 0.03 * rand();
    blows.push({ at, g: (0.35 + 0.5 * rand()) * Math.exp(-at / 0.12) });
  }
  let hit = 0;
  let b = 0;
  let lo = 0;
  let thud = 0;
  let thud2 = 0;
  let mid = 0;
  let grab = 0.6;
  const kThud = pole(190, sr);
  const kLo = pole(1700, sr);
  const kMid = pole(450, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    while (b < blows.length && t >= blows[b].at) hit += blows[b++].g;
    hit *= 1 - 1 / (0.0035 * sr);
    const push = w * hit;
    let x = 0;
    for (const m of modes) {
      const r = Math.exp(-1 / (m.d * sr));
      const y = push * 0.05 + 2 * r * Math.cos((2 * Math.PI * m.f) / sr) * m.x1 - r * r * m.x2;
      m.x2 = m.x1;
      m.x1 = y;
      x += y * m.g;
    }
    thud += (w - thud) * kThud;
    thud2 += (thud - thud2) * kThud;
    lo += (w - lo) * kLo;
    mid += (lo - mid) * kMid;
    if (rand() < 70 / sr) grab = 0.15 + 0.85 * rand();
    const slide = (lo - mid) * grab * 1.6 * clamp((t - 0.05) / 0.08, 0, 1) * (1 - t / seconds) ** 1.6;
    out[i] = Math.tanh(x * 0.16 + thud2 * 11 * Math.exp(-t / 0.055) + push * 1.1) + slide;
  }
  return level(out);
}
