/**
 * The one-off sounds of a breaking car, written sample by sample. Pure: Node tests and renders them, damage-sounds.js puts
 * them in buffers. All of it is noise shaped by time and tone. No sine waves: a falling one is a drum, a few steady ones
 * are a tin can.
 */

import { clamp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

/** One pole low-pass coefficient. @param {number} f Hz @param {number} sr */
const pole = (f, sr) => 1 - Math.exp((-2 * Math.PI * f) / sr);

/** Scales to a peak. @param {Float32Array} a @param {number} [peak] */
function level(a, peak = 0.95) {
  let m = 1e-9;
  for (const x of a) m = Math.max(m, Math.abs(x));
  for (let i = 0; i < a.length; i++) a[i] *= peak / m;
  return a;
}

/**
 * A fuel tank going up: a crack, a thick overdriven roar that darkens as the fireball grows, the ball rolling over itself, then
 * a rumble and dirt that falls back.
 * @param {number} sr @param {number} seed @param {number} [seconds]
 */
export function explosion(sr, seed, seconds = 3.6) {
  const rand = makeRng(seed).next;
  const n = Math.round(sr * seconds);
  const out = new Float32Array(n);
  // The roll: slow random swells, so the tail boils instead of fading like a cymbal.
  let swell = 0.7;
  let aim = 0.7;
  let next = 0;
  let a = 0;
  let b = 0;
  let deep = 0;
  let deep2 = 0;
  let hold = 0;
  let dirt = 0;
  let grain = 0;
  const kDeep = pole(75, sr);
  const kHold = pole(24, sr);
  const kDirt = pole(900, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (i >= next) {
      aim = 0.35 + 0.65 * rand();
      next = i + sr * (0.03 + 0.1 * rand());
    }
    swell += (aim - swell) * 0.0011;
    const k = pole(130 + 5200 * Math.exp(-t / 0.07) + 1100 * Math.exp(-t / 0.5), sr);
    a += (w - a) * k;
    b += (a - b) * k;
    deep += (w - deep) * kDeep;
    deep2 += (deep - deep2) * kDeep;
    const rise = 1 - Math.exp(-t / 0.004);
    const body = b * (3.2 * Math.exp(-t / 0.16) + 2.6 * swell * Math.exp(-t / 0.85)) * (1 + 3 * Math.min(1, t / 0.4));
    const boom = deep2 * 26 * (Math.exp(-t / 0.4) + 0.4 * swell * Math.exp(-t / 1.1));
    // Overdriven like a microphone too near to it.
    let x = Math.tanh((body + boom) * 1.9 * rise);
    x += w * 0.75 * Math.exp(-t / 0.011) * (1 - Math.exp(-t / 0.0004));
    if (t > 0.45 && rand() < (55 * Math.exp(-(t - 0.45) / 0.8)) / sr) grain = 0.25 + 0.5 * rand();
    grain *= 1 - 90 / sr;
    dirt += (w * grain - dirt) * kDirt;
    x += dirt * 0.5;
    hold += (x - hold) * kHold;
    out[i] = (x - hold) * Math.min(1, (n - i) / (sr * 0.4));
  }
  return level(out);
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
    // The hole comes round with the wheel.
    turn += (11 - 5 * u) / sr;
    const round = 0.62 + 0.38 * Math.sin(2 * Math.PI * turn);
    let x = (w - lp) * 0.34;
    for (const v of whistles) {
      // Noise through a very narrow resonance: a whistle with breath in it.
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
  // Sheet steel, bent and full of paint and foam: many resonances close together, each gone in a few hundredths of a second.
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
