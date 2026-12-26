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

/** Nominal lengths (s) and levels (dB vs turbo burst peak) for the explosions. */
export const BLAST_SPECS = /** @type {const} */ ({
  car: [
    { length: 3.4, db: -1 },
    { length: 3.0, db: -1 },
    { length: 4.0, db: -1 },
  ],
  tank: [{ length: 4.6, db: 0 }],
  small: [{ length: 0.9, db: -6 }],
  heavy: [{ length: 5.2, db: 0 }],
  mine: [{ length: 1.6, db: -3 }],
});

/** @typedef {'car' | 'tank' | 'small' | 'heavy' | 'mine'} BlastKind */
/** @typedef {'snap' | 'whoomp' | 'double' | 'crump' | 'tear' | 'boom'} BodyName */
/** @typedef {'glass' | 'parts' | 'pops' | 'fire' | 'dirt' | 'slap'} AfterName */
/** @typedef {{ name: BodyName, delay: number, db: number, pitchMul: number }} PlannedBody */
/** @typedef {{ name: Exclude<AfterName, 'slap'>, delay: number, db: number }} PlannedAfter */
/** @typedef {{ kind: BlastKind, db: number, pitch: number, bodies: PlannedBody[], afters: PlannedAfter[], slapDelay: number }} BlastPlan */

export const BODY_NAMES = /** @type {const} */ (['snap', 'whoomp', 'double', 'crump', 'tear', 'boom']);
export const CAR_BODIES = /** @type {const} */ (['snap', 'whoomp', 'double', 'crump', 'tear']);
export const AFTER_NAMES = /** @type {const} */ (['glass', 'parts', 'pops', 'fire', 'dirt']);
export const BODY_LENGTHS = /** @type {Record<BodyName, number>} */ ({
  snap: 0.7,
  whoomp: 2.6,
  double: 2.4,
  crump: 2.2,
  tear: 1.6,
  boom: 4.5,
});
export const AFTER_DB = /** @type {Record<AfterName, number>} */ ({
  glass: -9,
  parts: -8,
  pops: -7,
  fire: -13,
  dirt: -12,
  slap: -9,
});
export const AFTER_LENGTHS = /** @type {Record<Exclude<AfterName, 'slap'>, number>} */ ({
  glass: 1.5,
  parts: 2.2,
  pops: 1.8,
  fire: 3.0,
  dirt: 1.7,
});
export const AFTER_STARTS = /** @type {Record<Exclude<AfterName, 'slap'>, readonly [number, number]>} */ ({
  glass: [0.05, 0.25],
  parts: [0.35, 0.9],
  pops: [0.15, 1.4],
  fire: [0.2, 0.2],
  dirt: [0.4, 0.7],
});
export const SLAP_RANGE = /** @type {const} */ ([0.17, 0.42]);
export const BLAST_PITCH_RANGE = /** @type {const} */ ([0.82, 1.2]);
export const BLAST_KIND_DB = /** @type {Record<BlastKind, number>} */ ({
  car: -1,
  tank: 0,
  heavy: 0,
  mine: -3,
  small: -6,
});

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

/**
 * Body `snap`: HP 1500 crack (A 0.2 D 10 ms), dry hard mid LP 5000 > 900 (D 90 ms), `tanh` drive 4,
 * then nothing: it ends dead. 0.7 s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* snapBodySteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const kLen = 0.96 + 0.08 * rand();
  const p = (0.95 + 0.1 * rand()) * pitchScale;
  const len = BODY_LENGTHS.snap * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const crackF = new SvFilter();
  const midF = new SvFilter();
  crackF.tune(1500 * p, 0.72, sr);
  const dCrack = 0.01 * kLen;
  const dMid = 0.09 * kLen;
  const cutEnd = Math.min(len, 0.42 * kLen);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    if (t >= cutEnd) continue;
    if (i % STEP === 0) {
      const f = (900 + (5000 - 900) * Math.exp(-t / dMid)) * p;
      midF.tune(f, 0.72, sr);
    }
    const w = rand() * 2 - 1;
    crackF.step(w);
    midF.step(w);
    const crack = crackF.hp * 0.55 * (1 - Math.exp(-t / 0.0002)) * Math.exp(-t / dCrack);
    const mid = midF.lp * 0.72 * (1 - Math.exp(-t / 0.0012)) * Math.exp(-t / dMid);
    const gate = t > cutEnd - 0.05 ? (cutEnd - t) / 0.05 : 1;
    out[i] = Math.tanh((crack + mid) * 4) * gate;
  }
  return finish(out, sr, dbToPeak(db), 0.04);
}

/**
 * Body `whoomp`: no crack; LP 180 > 900 opening over 70 ms, then flame BP 300 to 1400 fluttering
 * at 7 to 13 Hz, D 900 ms. 2.6 s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* whoompBodySteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchScale;
  const len = BODY_LENGTHS.whoomp * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const openF = new SvFilter();
  const flameHp = new SvFilter();
  const flameLp = new SvFilter();
  flameHp.tune(300 * p, 0.72, sr);
  flameLp.tune(1400 * p, 0.72, sr);
  const openT = 0.07 * kLen;
  const dFlame = 0.9 * kLen;
  const flutterRate = 7 + 6 * rand();
  const rateDrift = wanderer(rand, 2.2, sr);
  let phase = rand();
  let curRate = flutterRate;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    if (i % STEP === 0) {
      const uOpen = clamp(t / openT, 0, 1);
      openF.tune((180 + (900 - 180) * uOpen) * p, 0.78, sr);
      curRate = clamp(flutterRate + 2.5 * rateDrift(), 7, 13);
    }
    phase += curRate / sr;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    openF.step(w);
    flameHp.step(v);
    flameLp.step(flameHp.hp);
    const swell = Math.min(1, t / openT) ** 1.5;
    const openEnv = swell * Math.exp(-Math.max(0, t - openT) / (0.42 * kLen));
    const flutter = 0.58 + 0.42 * Math.sin(2 * Math.PI * phase);
    const flameEnv = Math.min(1, Math.max(0, t - 0.04 * kLen) / 0.12) * Math.exp(-t / dFlame);
    out[i] = Math.tanh(openF.lp * 2.2 * openEnv + flameLp.lp * 2.8 * flutter * flameEnv);
  }
  return finish(out, sr, dbToPeak(db), 0.25);
}

/**
 * Body `double`: a small dry pop, a gap of 130 to 220 ms, then the big blast (LP 3200 > 160,
 * D 300 ms) twice as loud. 2.4 s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* doubleBodySteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchScale;
  const len = BODY_LENGTHS.double * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const popLp = new SvFilter();
  const popHp = new SvFilter();
  const bigF = new SvFilter();
  popHp.tune(1400 * p, 0.72, sr);
  const gap = (0.13 + 0.09 * rand()) * kLen;
  const popEnd = Math.min(gap, 0.048 * kLen);
  const dBig = 0.3 * kLen;
  const dTail = 0.85 * kLen;
  const bigBuf = new Float32Array(n);
  const popBuf = new Float32Array(n);
  let popPeak = 1e-9;
  let bigPeak = 1e-9;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (t < popEnd) {
      if (i % STEP === 0) popLp.tune((800 + (2800 - 800) * Math.exp(-t / 0.015)) * p, 0.72, sr);
      popLp.step(w);
      popHp.step(w);
      const pe = (1 - Math.exp(-t / 0.0004)) * Math.exp(-t / (0.014 * kLen)) * Math.min(1, (popEnd - t) / 0.008);
      const y = Math.tanh((popLp.lp * 1.9 + popHp.hp * 0.9) * pe * 2.2);
      popBuf[i] = y;
      const ay = Math.abs(y);
      if (ay > popPeak) popPeak = ay;
    }
    const tb = t - gap;
    if (tb >= 0) {
      if (i % STEP === 0) bigF.tune((160 + (3200 - 160) * Math.exp(-tb / dBig)) * p, 0.74, sr);
      bigF.step(w);
      const bEnv = (1 - Math.exp(-tb / 0.004)) * Math.exp(-tb / dBig);
      const tail = Math.exp(-tb / dTail) * 0.22 * Math.min(1, tb / 0.04);
      const y = Math.tanh(bigF.lp * (2.6 * bEnv + tail) * 1.45);
      bigBuf[i] = y;
      const ay = Math.abs(y);
      if (ay > bigPeak) bigPeak = ay;
    }
  }
  for (let i = 0; i < n; i++) out[i] = (popBuf[i] / popPeak) * 0.5 + bigBuf[i] / bigPeak;
  return finish(out, sr, dbToPeak(db), 0.22);
}

/**
 * Body `crump`: LP 420 D 260 ms driven hard (`tanh` 6) with sub LP 70 D 520 ms, pumping 35 %
 * quieter from 40 to 110 ms and back after. 2.2 s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* crumpBodySteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchScale;
  const len = BODY_LENGTHS.crump * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const bodyF = new SvFilter();
  const subF = new SvFilter();
  bodyF.tune(420 * p, 0.74, sr);
  subF.tune(70 * p, 0.76, sr);
  const dBody = 0.26 * kLen;
  const dSub = 0.52 * kLen;
  const p0 = 0.04 * kLen;
  const p1 = 0.11 * kLen;
  const edge = 0.008;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    bodyF.step(w);
    subF.step(v);
    let pump = 1;
    if (t >= p0 && t < p1) {
      const dipIn = clamp((t - p0) / edge, 0, 1);
      const dipOut = clamp((p1 - t) / edge, 0, 1);
      pump = 1 - 0.35 * Math.min(dipIn, dipOut);
    }
    const body = bodyF.lp * 0.9 * (1 - Math.exp(-t / 0.004)) * Math.exp(-t / dBody);
    const sub = subF.lp * 5.6 * (1 - Math.exp(-t / 0.012)) * Math.exp(-t / dSub);
    out[i] = Math.tanh((body + sub) * 6 * 0.25) * pump;
  }
  return finish(out, sr, dbToPeak(db), 0.22);
}

/**
 * Body `tear`: sheet metal torn (BP 900 > 2600 in 180 ms with 35 to 90 Hz roughness) over
 * LP 700 D 200 ms. 1.6 s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* tearBodySteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchScale;
  const len = BODY_LENGTHS.tear * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const tearF = new SvFilter();
  const lowF = new SvFilter();
  lowF.tune(700 * p, 0.72, sr);
  const sweepT = 0.18 * kLen;
  const dLow = 0.2 * kLen;
  const baseRough = 35 + 55 * rand();
  const roughDrift = wanderer(rand, 9.5, sr);
  let phase = rand();
  let roughHz = baseRough;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    if (i % STEP === 0) {
      const u = clamp(t / sweepT, 0, 1);
      tearF.tune((900 + (2600 - 900) * u) * p, 1.35, sr);
      roughHz = clamp(baseRough + 20 * roughDrift(), 35, 90);
    }
    phase += roughHz / sr;
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    tearF.step(w);
    lowF.step(v);
    const rough = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(2 * Math.PI * phase));
    const tearEnv = Math.min(1, t / 0.008) * (t < sweepT ? 1 : Math.exp(-(t - sweepT) / (0.14 * kLen)));
    const lowEnv = (1 - Math.exp(-t / 0.006)) * Math.exp(-t / dLow);
    out[i] = Math.tanh((tearF.bp * 3.1 * rough * tearEnv + lowF.lp * 0.65 * lowEnv) * 1.15);
  }
  return finish(out, sr, dbToPeak(db), 0.18);
}

/**
 * Body `boom`: far and large, LP 260 A 14 D 700 ms, rolling away in 3 to 5 swells of random length.
 * 4.5 s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* boomBodySteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const { kLen, kPitch } = spread(rand);
  const p = kPitch * pitchScale;
  const len = BODY_LENGTHS.boom * kLen;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const f1 = new SvFilter();
  const f2 = new SvFilter();
  f1.tune(260 * p, 0.72, sr);
  f2.tune(260 * p, 0.72, sr);
  const swellCount = 3 + Math.floor(rand() * 3);
  const swells = [];
  let cursor = (0.35 + 0.25 * rand()) * kLen;
  for (let s = 0; s < swellCount; s++) {
    const dur = (0.45 + 0.75 * rand()) * kLen;
    swells.push({ start: cursor, dur, amp: (0.45 + 0.4 * rand()) * Math.exp(-cursor / (2.0 * kLen)) });
    cursor += dur * (0.55 + 0.45 * rand());
  }
  const dBoom = 0.7 * kLen;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    f1.step(w);
    f2.step(f1.lp);
    let env = (1 - Math.exp(-t / 0.014)) * Math.exp(-t / dBoom);
    for (const sw of swells) {
      const u = (t - sw.start) / sw.dur;
      if (u > 0 && u < 1) {
        env += sw.amp * Math.sin(Math.PI * u) ** 1.6;
      }
    }
    out[i] = Math.tanh(f2.lp * 4.4 * env);
  }
  return finish(out, sr, dbToPeak(db), 0.42);
}

/**
 * After `glass`: HP 4500 grains, 160/s falling to 10/s, each 2 to 7 ms with N(3800..9000, 14).
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* glassAfterSteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const p = (0.95 + 0.1 * rand()) * pitchScale;
  const len = AFTER_LENGTHS.glass;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const hp = new SvFilter();
  hp.tune(4500 * p, 0.72, sr);
  const voices = Array.from({ length: 4 }, () => ({ sv: new SvFilter(), env: 0, fall: 0.99 }));
  let slot = 0;
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const rate = 10 + 150 * Math.exp(-t / 0.45);
    if (rand() < rate / sr) {
      const v = voices[slot++ % voices.length];
      v.sv.tune((3800 + 5200 * rand()) * p, 14, sr);
      v.env = 0.45 + 0.55 * rand();
      v.fall = decay(0.002 + 0.005 * rand(), sr);
    }
    const w = rand() * 2 - 1;
    let sum = 0;
    for (const v of voices) {
      if (v.env > 1e-4) {
        v.sv.step(w * v.env);
        sum += v.sv.bp;
        v.env *= v.fall;
      }
    }
    hp.step(sum);
    out[i] = hp.hp;
  }
  return finish(out, sr, dbToPeak(db), 0.12);
}

/**
 * After `parts`: 5 to 9 panels and bolts landing, N(300..1800, 6), D 40 to 130 ms, with gaps that
 * shorten as each bounces.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* partsAfterSteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const p = (0.95 + 0.1 * rand()) * pitchScale;
  const count = 5 + Math.floor(rand() * 5);
  let at = 0;
  let gap = 0.26 + 0.16 * rand();
  const hits = [];
  for (let k = 0; k < count; k++) {
    const f = (300 + 1500 * rand()) * p;
    const d = 0.04 + 0.09 * rand();
    hits.push({ at, f, d, amp: (0.45 + 0.55 * rand()) * 0.88 ** k, sv: new SvFilter(), w: wanderer(rand, 8 + 4 * rand(), sr), env: 0, fall: decay(d, sr), started: false });
    at += gap;
    gap = Math.max(0.045, gap * (0.68 + 0.14 * rand()));
  }
  const len = Math.max(AFTER_LENGTHS.parts, at + 0.35);
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const w = rand() * 2 - 1;
    let sum = 0;
    for (const h of hits) {
      if (!h.started && t >= h.at) {
        h.started = true;
        h.env = h.amp;
      }
      if (h.env > 1e-4) {
        if (i % STEP === 0) h.sv.tune(h.f * (1 + 0.015 * h.w()), 6, sr);
        h.sv.step(w * h.env);
        sum += h.sv.bp;
        h.env *= h.fall;
      }
    }
    out[i] = sum;
  }
  return finish(out, sr, dbToPeak(db), 0.18);
}

/**
 * After `pops`: 2 to 5 small `snap`s at 0.3 to 0.6 loudness and 0.8 to 1.6 pitch.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* popsAfterSteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const count = 2 + Math.floor(rand() * 4);
  const span = AFTER_STARTS.pops[1] - AFTER_STARTS.pops[0];
  const entries = [];
  let end = 0.8;
  for (let k = 0; k < count; k++) {
    const start = rand() * span;
    const pitch = (0.8 + 0.8 * rand()) * pitchScale;
    const amp = 0.3 + 0.3 * rand();
    entries.push({ start, pitch, amp, seed: Math.floor(rand() * 0x7fffffff) });
    end = Math.max(end, start + 0.55);
  }
  const n = Math.max(1, Math.round(sr * end));
  const out = new Float32Array(n);
  for (const e of entries) {
    const snap = yield* snapBodySteps(sr, e.seed, e.pitch, -1);
    const off = Math.round(e.start * sr);
    for (let i = 0; i < snap.length && off + i < n; i++) out[off + i] += snap[i] * e.amp;
  }
  return finish(out, sr, dbToPeak(db), 0.1);
}

/**
 * After `fire`: breathing roar BP 250 to 900 with crackle.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* fireAfterSteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const p = (0.95 + 0.1 * rand()) * pitchScale;
  const len = AFTER_LENGTHS.fire;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const hp = new SvFilter();
  const lp = new SvFilter();
  const crackF = new SvFilter();
  hp.tune(250 * p, 0.72, sr);
  lp.tune(900 * p, 0.72, sr);
  crackF.tune(2800 * p, 0.9, sr);
  const breath = wanderer(rand, 2.1, sr);
  const lick = wanderer(rand, 6.2, sr);
  let mod = 0.7;
  let grain = 0;
  const gFall = decay(0.0022, sr);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    if (i % STEP === 0) mod = clamp(0.65 + 0.25 * breath() + 0.15 * lick(), 0.25, 1.15);
    const w = rand() * 2 - 1;
    hp.step(w);
    lp.step(hp.hp);
    const env = Math.min(1, t / 0.15) * Math.exp(-t / 1.45) * (t > len - 0.55 ? (len - t) / 0.55 : 1);
    if (rand() < (42 * env) / sr) grain = 0.35 + 0.65 * rand();
    grain *= gFall;
    crackF.step((rand() * 2 - 1) * grain);
    out[i] = lp.lp * 1.4 * mod * env + crackF.hp * 0.45;
  }
  return finish(out, sr, dbToPeak(db), 0.35);
}

/**
 * After `dirt`: LP 1100 grains raining, 60/s falling to 5/s.
 * @param {number} sr @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function* dirtAfterSteps(sr, seed, pitchScale = 1, db = -1) {
  const rand = makeRng(seed).next;
  const p = (0.95 + 0.1 * rand()) * pitchScale;
  const len = AFTER_LENGTHS.dirt;
  const n = Math.max(1, Math.round(sr * len));
  const out = new Float32Array(n);
  const lp = new SvFilter();
  lp.tune(1100 * p, 0.72, sr);
  let grain = 0;
  let fall = decay(0.01, sr);
  for (let i = 0; i < n; i++) {
    if (i % PIECE === 0) yield i;
    const t = i / sr;
    const rate = 5 + 55 * Math.exp(-t / 0.55);
    if (rand() < rate / sr) {
      grain = 0.3 + 0.7 * rand();
      fall = decay(0.005 + 0.013 * rand(), sr);
    }
    grain *= fall;
    lp.step((rand() * 2 - 1) * grain);
    out[i] = lp.lp;
  }
  return finish(out, sr, dbToPeak(db), 0.18);
}

/**
 * Generator for one named blast body.
 * @param {number} sr @param {BodyName} name @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function bodySteps(sr, name, seed, pitchScale = 1, db = -1) {
  if (name === 'whoomp') return whoompBodySteps(sr, seed, pitchScale, db);
  if (name === 'double') return doubleBodySteps(sr, seed, pitchScale, db);
  if (name === 'crump') return crumpBodySteps(sr, seed, pitchScale, db);
  if (name === 'tear') return tearBodySteps(sr, seed, pitchScale, db);
  if (name === 'boom') return boomBodySteps(sr, seed, pitchScale, db);
  return snapBodySteps(sr, seed, pitchScale, db);
}

/** @param {number} sr @param {BodyName} name @param {number} seed @param {number} [pitchScale] @param {number} [db] */
export const bodySample = (sr, name, seed, pitchScale, db) => whole(bodySteps(sr, name, seed, pitchScale, db));

/**
 * Generator for one named after-effect.
 * @param {number} sr @param {Exclude<AfterName, 'slap'>} name @param {number} seed @param {number} [pitchScale] @param {number} [db]
 */
export function afterSteps(sr, name, seed, pitchScale = 1, db = -1) {
  if (name === 'glass') return glassAfterSteps(sr, seed, pitchScale, db);
  if (name === 'parts') return partsAfterSteps(sr, seed, pitchScale, db);
  if (name === 'pops') return popsAfterSteps(sr, seed, pitchScale, db);
  if (name === 'fire') return fireAfterSteps(sr, seed, pitchScale, db);
  return dirtAfterSteps(sr, seed, pitchScale, db);
}

/** @param {number} sr @param {Exclude<AfterName, 'slap'>} name @param {number} seed @param {number} [pitchScale] @param {number} [db] */
export const afterSample = (sr, name, seed, pitchScale, db) => whole(afterSteps(sr, name, seed, pitchScale, db));

/** @param {() => number} rand @param {readonly [number, number]} range */
const between = (rand, [a, b]) => a + (b - a) * rand();

/**
 * Picks the body(ies), after-effects, pitch and slap delay for one blast. Shared by offline
 * composition (`blastSteps`) and live playback (`DamageSounds.blast`).
 * @param {BlastKind} kind @param {() => number} rand @param {readonly BodyName[]} [lastCarBodies]
 * @param {boolean} [town] @returns {BlastPlan}
 */
export function blastPlan(kind, rand, lastCarBodies = [], town = false) {
  const pitch = between(rand, BLAST_PITCH_RANGE);
  const slapDelay = town ? between(rand, SLAP_RANGE) : -1;
  /** @param {Exclude<AfterName, 'slap'>} name @returns {PlannedAfter} */
  const pickAfter = (name) => ({ name, delay: between(rand, AFTER_STARTS[name]), db: AFTER_DB[name] });
  if (kind === 'tank') {
    const body = /** @type {BodyName} */ (rand() < 0.5 ? 'whoomp' : 'double');
    return {
      kind,
      db: BLAST_KIND_DB.tank,
      pitch,
      bodies: [
        { name: body, delay: 0, db: 0, pitchMul: 1 },
        { name: 'boom', delay: 0.09, db: -1.5, pitchMul: 1 },
      ],
      afters: [pickAfter('fire'), pickAfter('pops')],
      slapDelay,
    };
  }
  if (kind === 'heavy') {
    return {
      kind,
      db: BLAST_KIND_DB.heavy,
      pitch,
      bodies: [
        { name: 'crump', delay: 0, db: -1.8, pitchMul: 1 },
        { name: 'boom', delay: 0, db: -1.8, pitchMul: 1 },
      ],
      afters: [pickAfter('parts'), pickAfter('dirt')],
      slapDelay,
    };
  }
  if (kind === 'mine') {
    const body = /** @type {BodyName} */ (rand() < 0.5 ? 'snap' : 'crump');
    return {
      kind,
      db: BLAST_KIND_DB.mine,
      pitch,
      bodies: [{ name: body, delay: 0, db: 0, pitchMul: 1.35 }],
      afters: [pickAfter('dirt')],
      slapDelay,
    };
  }
  if (kind === 'small') {
    return {
      kind,
      db: BLAST_KIND_DB.small,
      pitch,
      bodies: [{ name: 'snap', delay: 0, db: 0, pitchMul: 1 }],
      afters: [],
      slapDelay,
    };
  }
  const pool = CAR_BODIES.filter((b) => !lastCarBodies.includes(b));
  const choices = pool.length ? pool : CAR_BODIES;
  const body = choices[Math.floor(rand() * choices.length)];
  const rest = [...AFTER_NAMES];
  const first = rest.splice(Math.floor(rand() * rest.length), 1)[0];
  const second = rest[Math.floor(rand() * rest.length)];
  /** @type {PlannedBody[]} */
  const bodies = [{ name: body, delay: 0, db: 0, pitchMul: 1 }];
  if (!town) bodies.push({ name: 'boom', delay: 0, db: -10, pitchMul: 1 });
  return {
    kind: 'car',
    db: BLAST_KIND_DB.car,
    pitch,
    bodies,
    afters: [pickAfter(first), pickAfter(second)],
    slapDelay,
  };
}

/**
 * Runs one of the generators above to its end. @param {Generator<number, Float32Array>} steps
 */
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
 * Composes a complete blast from body(ies), after-effects and optional town slapback.
 * @param {number} sr @param {BlastKind} kind @param {number} seed
 * @param {number | { town?: boolean, last?: readonly BodyName[], body?: BodyName }} [variantOrOpts]
 */
export function* blastSteps(sr, kind, seed, variantOrOpts = 0) {
  const rand = makeRng(seed).next;
  const opts = typeof variantOrOpts === 'object' && variantOrOpts !== null ? variantOrOpts : {};
  const plan = blastPlan(kind, rand, opts.last ?? [], !!opts.town);
  if (typeof variantOrOpts === 'number' && kind === 'car') {
    plan.bodies[0].name = CAR_BODIES[Math.abs(variantOrOpts | 0) % CAR_BODIES.length];
  } else if (opts.body) {
    plan.bodies[0].name = opts.body;
  }
  const renderedBodies = [];
  let maxLen = 1;
  for (const b of plan.bodies) {
    const data = yield* bodySteps(sr, b.name, Math.floor(rand() * 0x7fffffff), plan.pitch * b.pitchMul, -1);
    const off = Math.round(b.delay * sr);
    renderedBodies.push({ data, off, gain: 10 ** (b.db / 20) });
    maxLen = Math.max(maxLen, off + data.length);
  }
  const renderedAfters = [];
  for (const a of plan.afters) {
    const data = yield* afterSteps(sr, a.name, Math.floor(rand() * 0x7fffffff), 1, -1);
    const off = Math.round(a.delay * sr);
    renderedAfters.push({ data, off, gain: 10 ** (a.db / 20) });
    maxLen = Math.max(maxLen, off + data.length);
  }
  const slapOff = plan.slapDelay >= 0 ? Math.round(plan.slapDelay * sr) : -1;
  if (slapOff >= 0 && renderedBodies.length) {
    maxLen = Math.max(maxLen, slapOff + renderedBodies[0].data.length);
  }
  const out = new Float32Array(maxLen);
  for (const b of renderedBodies) {
    for (let i = 0; i < b.data.length; i++) out[b.off + i] += b.data[i] * b.gain;
  }
  for (const a of renderedAfters) {
    for (let i = 0; i < a.data.length; i++) out[a.off + i] += a.data[i] * a.gain;
  }
  if (slapOff >= 0 && renderedBodies.length) {
    const lp = new SvFilter();
    lp.tune(1300, 0.72, sr);
    const slapGain = 10 ** (AFTER_DB.slap / 20);
    const main = renderedBodies[0].data;
    for (let i = 0; i < main.length; i++) {
      if (i % PIECE === 0) yield i;
      lp.step(main[i]);
      out[slapOff + i] += lp.lp * slapGain;
    }
  }
  return finish(out, sr, dbToPeak(plan.db), Math.min(0.45, (maxLen / sr) * 0.1));
}

/**
 * @param {number} sr @param {BlastKind} kind @param {number} seed
 * @param {number | { town?: boolean, last?: readonly BodyName[], body?: BodyName }} [variantOrOpts]
 */
export const blastSample = (sr, kind, seed, variantOrOpts) => whole(blastSteps(sr, kind, seed, variantOrOpts));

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
