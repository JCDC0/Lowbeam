/**
 * The turbo weapon's three acts, written sample by sample: the wind-up, the burst and the turbine running down after it. Pure: Node tests and
 * renders them, turbo-sounds.js plays them. All of it is noise, also the whine: noise through resonances narrow enough to sing, so that no
 * partial ever stands still.
 *
 * Each is a generator that fills `out` (left and right) and stops now and then to say how many samples are done: its beginning can be heard
 * while the rest is still being made, and nothing has to be made ahead.
 */

import { COUGHS } from '../weapons/arsenal.js';
import { clamp, lerp, smoothstep } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

/** Samples between two looks at the slow things (pitch, loudness), and between two stops. */
const STEP = 32;
const SLICE = STEP * 64;
/** Seconds of held breath at the end of the wind-up. */
export const BREATH = 0.07;
export const CATCH = 0.75;
/** The loudest a sample gets. */
const PEAK = 0.96;

/** One pole low-pass coefficient. @param {number} f Hz @param {number} sr */
const pole = (f, sr) => 1 - Math.exp((-2 * Math.PI * f) / sr);

/** What is left of 1 a sample later, for something gone in `s` seconds. @param {number} s @param {number} sr */
const decay = (s, sr) => Math.exp(-1 / (s * sr));

/** The blades of a turbine: partials (times the pitch, loudness, width as a share of the pitch), in pairs that beat against each other. */
const BLADES = [[0.5, 0.35, 0.012], [1, 1, 0.004], [1.013, 0.8, 0.006], [1.49, 0.32, 0.007], [2, 0.5, 0.005], [2.03, 0.36, 0.008], [3.02, 0.24, 0.007], [4.07, 0.12, 0.009]];

/** Noise through resonances that follow a pitch. The two ears hear them a quarter turn apart, which makes it wide. */
class Whine {
  /** @param {number[][]} [partials] */
  constructor(partials = BLADES) {
    this.partials = partials;
    const n = partials.length;
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    this.cos = new Float64Array(n);
    this.sin = new Float64Array(n);
    this.push = new Float64Array(n);
    this.gain = new Float64Array(n);
    this.l = 0;
    this.r = 0;
  }

  /** @param {number} f Hz @param {number} sr @param {number} [rough] 1 for clean, more for a wider, hoarser tone */
  tune(f, sr, rough = 1) {
    this.partials.forEach(([m, g, width], i) => {
      const hz = Math.min(f * m, sr * 0.45);
      const r = Math.exp((-Math.PI * (hz * width * rough + 5)) / sr);
      const w = (2 * Math.PI * hz) / sr;
      this.cos[i] = r * Math.cos(w);
      this.sin[i] = r * Math.sin(w);
      this.push[i] = Math.sqrt(6 * (1 - r * r));
      this.gain[i] = hz < sr * 0.4 ? g : 0;
    });
  }

  /** @param {number} w white noise, -1 to 1 */
  step(w) {
    const { re, im, cos, sin, push, gain } = this;
    let l = 0;
    let r = 0;
    for (let i = 0; i < re.length; i++) {
      const a = re[i] * cos[i] - im[i] * sin[i] + w * push[i];
      const b = re[i] * sin[i] + im[i] * cos[i];
      re[i] = a;
      im[i] = b;
      l += a * gain[i];
      r += (0.62 * a + (i & 1 ? 0.78 : -0.78) * b) * gain[i];
    }
    this.l = l;
    this.r = r;
  }
}

/** A value that wanders: a new aim between 0 and 1 every so often. @param {() => number} rand @param {number} rate aims a second @param {number} sr */
function wanderer(rand, rate, sr) {
  let v = 0.5;
  let aim = 0.5;
  const k = 1 - Math.exp((-4 * rate * STEP) / sr);
  return () => {
    if (rand() < (rate * STEP) / sr) aim = rand();
    return (v += (aim - v) * k);
  };
}

/**
 * How fast the turbine turns, 0 to 1, `u` of the way through the wind-up. A broken one falls back at each cough.
 * @param {number} u 0 to 1 @param {number} sick 0 to 1
 */
export function spool(u, sick) {
  const clean = 0.05 + 0.95 * u ** 1.25;
  if (!sick || u >= 1) return clean;
  let v = 0;
  let from = 0;
  let low = 0.05;
  for (const [i, [at, to]] of COUGHS.entries()) {
    const top = lerp(clean, 0.46 + 0.06 * i, sick);
    const foot = top * lerp(0.7, 0.3, sick);
    if (u < at) return lerp(low, top, ((u - from) / (at - from)) ** 0.7);
    v = lerp(top, foot, smoothstep(0, 0.8, (u - at) / (to - at)));
    if (u < to) return v;
    from = to;
    low = foot;
  }
  return lerp(low, 1, clamp((u - from) / (1 - from), 0, 1) ** 1.5);
}

/**
 * The wind-up: a turbine from a low flutter to a scream, and the air it draws in, swelling to the end. Broken, it coughs, misfires, rattles and
 * wheezes, and catches only in the last quarter.
 * @param {Float32Array[]} out as long as the wind-up @param {number} sr @param {number} seed @param {number} [sick] 0 to 1, how broken it is
 */
export function* windUp([left, right], sr, seed, sick = 0) {
  const rand = makeRng(seed).next;
  const n = left.length;
  const time = n / sr;
  const whine = new Whine();
  const metal = new Whine([[1, 1, 0.16], [1.31, 0.9, 0.15], [1.83, 1, 0.14], [2.4, 0.8, 0.13], [3.3, 0.6, 0.12]]);
  const wheeze = new Whine([[1, 1, 0.12], [2.7, 0.25, 0.14]]);
  const drift = wanderer(rand, 9, sr);
  const breath = wanderer(rand, 7, sr);
  const holes = wanderer(rand, 22, sr);
  let [pitch, sing, air, low, sigh, gate, tremble, turn, kAir, open] = [0, 0, 0, 0, 0, 1, 0, 0, 0.1, 0];
  let [airL, airR, airL2, airR2, thinL, thinR, sub, sub2, coal, coal2] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let [bang, puff, rattle, holdL, holdR, nextPuff, cough] = [0, 0, 0, 0, 0, 0, -1];
  const [kSub, kHold, kCoal] = [pole(95, sr), pole(28, sr), pole(620, sr)];
  const [bangFall, puffFall, rattleFall, openFall] = [decay(0.02, sr), decay(0.034, sr), decay(0.004, sr), decay(0.05, sr)];
  open = 0.8;
  for (let i = 0; i < n; i++) {
    if (i % STEP === 0) {
      const t = i / sr;
      const u = Math.min(1, t / (time - BREATH));
      const p = spool(u, sick);
      const well = sick ? lerp(1, smoothstep(CATCH - 0.03, CATCH + 0.1, u), sick) : 1;
      pitch = 150 * 2 ** (4.45 * p) * (1 + 0.03 * (1 + 2 * (1 - well)) * (drift() - 0.5));
      whine.tune(pitch, sr, 1 + (1 - well));
      // A wheel of few blades: slow, it flutters, fast, it is one tone.
      turn += ((14 + 62 * p) * STEP) / sr;
      tremble = 1 - 0.75 * (1 - p) ** 2 * (0.5 + 0.5 * Math.sin(2 * Math.PI * turn));
      const swell = smoothstep(0, 1, u) ** 1.6;
      const end = smoothstep(0, 0.02, time - BREATH - t);
      const start = Math.min(1, t / 0.015);
      sing = (0.11 + 0.075 * p) * start * end;
      air = (0.1 + 0.8 * swell * lerp(0.3, 1, well)) * start * end;
      low = (0.35 + 1.1 * swell * well) * start * end;
      kAir = pole(420 + 5200 * p ** 1.4, sr);
      const [from, to] = COUGHS.find(([a, b]) => u >= a && u < b) ?? [0, 0];
      const now = sick && to ? from : -1;
      if (now !== cough) {
        cough = now;
        if (now >= 0) {
          bang = 0.75 + 0.45 * sick;
          nextPuff = i + 0.05 * sr;
        }
      }
      if (cough >= 0 && i >= nextPuff) {
        puff = (0.6 + 0.5 * rand()) * sick;
        nextPuff = i + sr * (0.055 + 0.035 * rand());
      }
      // Misfires between the coughs.
      if (well < 0.5 && rand() < (5 * sick * STEP) / sr) bang = Math.max(bang, 0.3 + 0.4 * rand());
      if (well < 0.6 && holes() > 0.4 && rand() < (38 * sick * STEP) / sr) {
        // Something loose in there, never struck in the same place twice.
        rattle = 0.4 + 0.6 * rand();
        metal.tune(700 + 1500 * rand(), sr);
      }
      gate = 1 - sick * (1 - well) * (holes() < 0.45 ? 0.8 : 0.15);
      wheeze.tune(560 + 620 * breath() + 500 * p, sr);
      sigh = 0.13 * sick * (1 - well) * smoothstep(0.3, 0.8, breath()) * start;
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    whine.step(w);
    airL += (w - airL) * kAir;
    airR += (v - airR) * kAir;
    airL2 += (airL - airL2) * kAir;
    airR2 += (airR - airR2) * kAir;
    thinL += (airL2 - thinL) * kAir * 0.22;
    thinR += (airR2 - thinR) * kAir * 0.22;
    sub += (w - sub) * kSub;
    sub2 += (sub - sub2) * kSub;
    let both = sub2 * 5.5 * low * gate + (w - airL) * open * 0.6;
    open *= openFall;
    const g = sing * tremble * (0.4 + 0.6 * gate);
    let l = whine.l * g + (airL2 - thinL) * air * gate;
    let r = whine.r * g + (airR2 - thinR) * air * gate;
    if (sick) {
      coal += (v - coal) * kCoal;
      coal2 += (coal - coal2) * kCoal;
      metal.step(w * rattle);
      wheeze.step(v);
      both += coal2 * (bang * 6.5 + puff * 5) + (v - coal) * bang * bang * 0.55;
      l += metal.l * 0.3 + wheeze.l * sigh;
      r += metal.r * 0.3 + wheeze.r * sigh;
      bang *= bangFall;
      puff *= puffFall;
      rattle *= rattleFall;
    }
    l += both;
    r += both;
    holdL += (l - holdL) * kHold;
    holdR += (r - holdR) * kHold;
    left[i] = PEAK * Math.tanh((l - holdL) * 1.15);
    right[i] = PEAK * Math.tanh((r - holdR) * 1.15);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  yield n;
}

/**
 * The burst: air slammed out, then a jet's roar with flames crackling in it. It goes on to the end of `out`, whatever `seconds` says: the game cuts it.
 * @param {Float32Array[]} out @param {number} sr @param {number} seed @param {number} seconds how long the burst is meant to last @param {boolean} [short] the brutal one: harder, brighter, denser
 */
export function* burst([left, right], sr, seed, seconds, short = false) {
  const rand = makeRng(seed).next;
  const n = left.length;
  const whine = new Whine();
  const swell = wanderer(rand, short ? 5 : 1.6, sr);
  const lick = wanderer(rand, short ? 26 : 15, sr);
  const drive = short ? 1.9 : 1.35;
  const [deep, body, tear] = short ? [7, 3, 1.5] : [12, 3.2, 0.8];
  const [kDeep, kBody, kTear] = [pole(short ? 120 : 85, sr), pole(short ? 1000 : 620, sr), pole(short ? 3400 : 1900, sr)];
  const kFoot = pole(130, sr);
  const kHold = pole(28, sr);
  const popFall = decay(short ? 0.0022 : 0.0035, sr);
  const flapFall = decay(0.03, sr);
  const pops = short ? 95 : 48;
  let [roar, bell, blow, thump, crack, kBlow, pan, grain, flap] = [0, 0, 0, 0, 0, 0.5, 0.5, 0, 0];
  let [tearL, tearR, bodyL, bodyR, footL, footR, deepA, deepB, blowL, blowR, blowL2, blowR2, holdL, holdR] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (i % STEP === 0) {
      const t = i / sr;
      const ease = 1 - 0.22 * smoothstep(0.55, 1, t / seconds);
      roar = (0.62 + 0.38 * swell()) * (0.8 + 0.4 * lick()) * ease * smoothstep(0, 0.09, t);
      whine.tune((short ? 3250 : 2500) * (1 + 0.12 * Math.exp(-t / 0.12)) * (0.8 + 0.2 * ease), sr, 1.6);
      bell = (short ? 0.085 : 0.06) * ease * (0.8 + 0.4 * swell());
      blow = 3.1 * Math.exp(-t / (short ? 0.17 : 0.27)) * Math.min(1, t / 0.004);
      kBlow = pole(750 + 8500 * Math.exp(-t / (short ? 0.13 : 0.2)), sr);
      thump = 24 * Math.exp(-t / 0.15) * Math.min(1, t / 0.003);
      crack = 1.1 * Math.exp(-t / 0.012);
      if (rand() < (6 * STEP) / sr) flap = 0.5 + 0.7 * rand();
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    if (rand() < pops / sr) {
      grain = 0.5 + 1.1 * rand();
      pan = rand();
    }
    grain *= popFall;
    flap *= flapFall;
    whine.step(v);
    tearL += (w - tearL) * kTear;
    tearR += (v - tearR) * kTear;
    bodyL += (tearL - bodyL) * kBody;
    bodyR += (tearR - bodyR) * kBody;
    footL += (bodyL - footL) * kFoot;
    footR += (bodyR - footR) * kFoot;
    deepA += (w + v - deepA) * kDeep;
    deepB += (deepA - deepB) * kDeep;
    blowL += (v - blowL) * kBlow;
    blowR += (w - blowR) * kBlow;
    blowL2 += (blowL - blowL2) * kBlow;
    blowR2 += (blowR - blowR2) * kBlow;
    const b = body * (1 + flap);
    const both = deepB * (deep * roar + thump) + (w + v) * 0.5 * crack;
    const spark = (w - tearL) * grain * 0.9 + bodyL * grain * 2.2;
    const l = both + ((bodyL - footL) * b + (tearL - bodyL) * tear) * roar + blowL2 * blow + whine.l * bell + spark * (1 - 0.8 * pan);
    const r = both + ((bodyR - footR) * b + (tearR - bodyR) * tear) * roar + blowR2 * blow + whine.r * bell + spark * (0.2 + 0.8 * pan);
    holdL += (l - holdL) * kHold;
    holdR += (r - holdR) * kHold;
    left[i] = PEAK * Math.tanh((l - holdL) * drive);
    right[i] = PEAK * Math.tanh((r - holdR) * drive);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  yield n;
}

/**
 * After the cut: the air blows off in flutters, the turbine whines down, the engine coughs once or twice.
 * @param {Float32Array[]} out about two seconds @param {number} sr @param {number} seed
 */
export function* windDown([left, right], sr, seed) {
  const rand = makeRng(seed).next;
  const n = left.length;
  const whine = new Whine();
  const drift = wanderer(rand, 6, sr);
  const coughs = [0.62, 0.7, 0.79, 1.24, 1.33].map((at) => ({ at: at + 0.03 * rand(), g: (at > 1 ? 0.6 : 1) * (0.7 + 0.4 * rand()) }));
  const [kAir, kThin, kCoal, kHold] = [pole(5200, sr), pole(1100, sr), pole(420, sr), pole(28, sr)];
  const puffFall = decay(0.038, sr);
  let [turn, hiss, sing, puff, k] = [0, 0, 0, 0, 0];
  let [airL, airR, thinL, thinR, coal, coal2, holdL, holdR] = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (i % STEP === 0) {
      const t = i / sr;
      const end = smoothstep(0, 0.12, n / sr - t);
      // The surge of a compressor with nowhere to push its air: chopped, ever slower.
      turn += ((13 + 21 * Math.exp(-t / 0.3)) * STEP) / sr;
      const chop = (turn % 1) ** 0.6;
      hiss = 1.15 * Math.exp(-t / 0.24) * lerp(1, 0.08, chop * smoothstep(0.02, 0.1, t)) * Math.min(1, t / 0.003) * end;
      whine.tune(170 + 2500 * Math.exp(-t / 0.42) * (1 + 0.05 * (drift() - 0.5)), sr, 1.5);
      sing = 0.2 * Math.exp(-t / 0.55) * smoothstep(0, 0.05, t) * end;
      while (k < coughs.length && t >= coughs[k].at) puff = coughs[k++].g * end;
    }
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    whine.step(w);
    airL += (w - airL) * kAir;
    airR += (v - airR) * kAir;
    thinL += (airL - thinL) * kThin;
    thinR += (airR - thinR) * kThin;
    coal += (w - coal) * kCoal;
    coal2 += (coal - coal2) * kCoal;
    puff *= puffFall;
    const both = coal2 * puff * 7 + (coal - coal2) * puff * 2;
    const l = both + (airL - thinL) * hiss + whine.l * sing;
    const r = both + (airR - thinR) * hiss + whine.r * sing;
    holdL += (l - holdL) * kHold;
    holdR += (r - holdR) * kHold;
    left[i] = PEAK * Math.tanh((l - holdL) * 1.2);
    right[i] = PEAK * Math.tanh((r - holdR) * 1.2);
    if ((i + 1) % SLICE === 0) yield i + 1;
  }
  yield n;
}

/**
 * The large space all of it is heard in, as the impulse of a ConvolverNode: about two seconds of tail that darkens as it dies.
 * White noise comes out as loud as it went in.
 * @param {number} sr @param {number} seed @returns {Float32Array[]} left and right
 */
export function room(sr, seed) {
  const rand = makeRng(seed).next;
  const n = Math.round(sr * 2.2);
  const wait = Math.round(sr * 0.016);
  return [0, 1].map(() => {
    const a = new Float32Array(n);
    let [lp, hp, k, g, sum] = [0, 0, 1, 1, 0];
    const kHp = pole(170, sr);
    for (let i = wait; i < n; i++) {
      const t = (i - wait) / sr;
      if ((i - wait) % STEP === 0) {
        k = pole(900 + 7000 * Math.exp(-t / 0.45), sr);
        g = Math.exp((-6.9 * t) / 2) * Math.min(1, t / 0.025) * Math.min(1, (n - i) / (0.1 * sr));
      }
      lp += (rand() * 2 - 1 - lp) * k;
      hp += (lp - hp) * kHp;
      a[i] = (lp - hp) * g;
    }
    // The first walls: a few hard returns before the wash.
    for (let j = 0, at = wait; j < 6; j++, at += Math.round(sr * (0.009 + 0.017 * rand()))) a[at] += (rand() < 0.5 ? -1 : 1) * 1.1 * 0.8 ** j;
    for (const x of a) sum += x * x;
    const level = 1 / Math.sqrt(sum);
    for (let i = 0; i < n; i++) a[i] *= level;
    return a;
  });
}

/**
 * Impulse response for a concrete mountain bore: deeper and darker than an open space, with
 * fluttering early wall reflections and a `tail`-second decay (default 1.8 s), normalized to unit
 * energy.
 * @param {number} sr @param {number} seed @param {number} [tail] @returns {Float32Array[]}
 */
export function boreRoom(sr, seed, tail = 1.8) {
  const rand = makeRng(seed).next;
  const n = Math.max(1, Math.round(sr * tail));
  const wait = Math.round(sr * 0.01);
  return [0, 1].map(() => {
    const a = new Float32Array(n);
    let [lp, hp, k, g, sum] = [0, 0, 1, 1, 0];
    const kHp = pole(120, sr);
    for (let i = wait; i < n; i++) {
      const t = (i - wait) / sr;
      if ((i - wait) % STEP === 0) {
        k = pole(550 + 3600 * Math.exp(-t / 0.35), sr);
        g = Math.exp((-6.9 * t) / tail) * Math.min(1, t / 0.018) * Math.min(1, (n - i) / (0.08 * sr));
      }
      lp += (rand() * 2 - 1 - lp) * k;
      hp += (lp - hp) * kHp;
      a[i] = (lp - hp) * g;
    }
    for (let j = 0, at = wait; j < 10 && at < n; j++, at += Math.round(sr * (0.006 + 0.01 * rand()))) {
      a[at] += (rand() < 0.5 ? -1 : 1) * 1.25 * 0.84 ** j;
    }
    for (const x of a) sum += x * x;
    const level = sum > 0 ? 1 / Math.sqrt(sum) : 1;
    for (let i = 0; i < n; i++) a[i] *= level;
    return a;
  });
}

/** Two channels of `seconds`. @param {number} sr @param {number} seconds */
export const blank = (sr, seconds) => [0, 1].map(() => new Float32Array(Math.max(1, Math.round(sr * seconds))));
