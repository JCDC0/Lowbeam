/**
 * Cars that touch, written sample by sample like the breaking ones (damage-samples.js): a crash, a body scraping along something, and the
 * air of a car that goes past. Pure: Node tests and renders them (`tools/render-contacts.mjs`), the audio system puts them in buffers.
 * All of it is noise shaped by time and tone, without sine waves, which ring like a drum or a can.
 */

import { clamp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

/** One pole low-pass coefficient. @param {number} f Hz @param {number} sr */
export const pole = (f, sr) => 1 - Math.exp((-2 * Math.PI * Math.min(f, sr * 0.45)) / sr);

/** Scales to a peak. @param {Float32Array} a @param {number} [peak] */
export function level(a, peak = 0.95) {
  let m = 1e-9;
  for (const x of a) m = Math.max(m, Math.abs(x));
  for (let i = 0; i < a.length; i++) a[i] *= peak / m;
  return a;
}

/**
 * Sheet metal: many resonances close together, each gone in hundredths of a second, struck by whatever is fed in.
 * @param {() => number} rand @param {number} sr @param {{ count: number, from: number, to: number, short: number, long: number }} o Hz and seconds
 */
export function sheet(rand, sr, { count, from, to, short, long }) {
  const modes = Array.from({ length: count }, (_, i) => {
    const f = from * (to / from) ** ((i + 0.8 * (rand() - 0.5)) / (count - 1));
    const r = Math.exp(-1 / ((short + (long - short) * rand()) * sr));
    // Each as loud as the next, however long it lasts.
    return { a: 2 * r * Math.cos((2 * Math.PI * f) / sr), b: r * r, g: (1 - r) * Math.sqrt(f / from) * (0.5 + rand()) * 2.2, y1: 0, y2: 0 };
  });
  return (/** @type {number} */ x) => {
    let out = 0;
    for (const m of modes) {
      const y = x + m.a * m.y1 - m.b * m.y2;
      m.y2 = m.y1;
      m.y1 = y;
      out += y * m.g;
    }
    return out;
  };
}

/**
 * A car hitting something: the slap, the weight behind it, then the metal folding in many small jerks; a hard one breaks glass and
 * plastic, which rains down after it, and a wall gives grit instead of a second car's metal.
 * @param {number} sr @param {number} seed @param {number} force 0 a bump, 1 a wreck @param {boolean} [wall]
 */
export function crash(sr, seed, force, wall = false) {
  const rand = makeRng(seed).next;
  const seconds = 0.28 + 1.25 * force;
  const n = Math.round(sr * seconds);
  const out = new Float32Array(n);
  const body = sheet(rand, sr, { count: 26, from: 150, to: 3600, short: 0.004, long: 0.012 + 0.012 * force });
  const shards = sheet(rand, sr, { count: 30, from: 2900, to: 10500, short: 0.001, long: 0.004 });
  /** Folding goes on for this long, in jerks that come ever farther apart. */
  const fold = 0.035 + 0.16 * force;
  let blow = 0;
  let shard = 0;
  let boom = 0;
  let boom2 = 0;
  let mid = 0;
  let low = 0;
  let grit = 0;
  let grab = 0;
  const kBoom = pole(wall ? 105 : 135, sr);
  const kMid = pole(wall ? 1500 : 2300, sr);
  const kLow = pole(320, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (i === 0) blow = 1.5;
    else if (rand() < (260 * Math.exp(-t / fold)) / sr) blow = Math.max(blow, (0.25 + 0.75 * rand()) * Math.exp((-0.7 * t) / fold));
    blow *= 1 - 1 / (0.0028 * sr);
    if (force > 0.35 && t > 0.02 && rand() < (420 * (force - 0.3) * Math.min(1, t / 0.05) * Math.exp(-t / 0.38)) / sr) shard = 0.2 + 0.8 * rand() ** 2;
    shard *= 1 - 1 / (0.0009 * sr);
    boom += (w - boom) * kBoom;
    boom2 += (boom - boom2) * kBoom;
    mid += (w - mid) * kMid;
    low += (mid - low) * kLow;
    if (rand() < 240 / sr) grab = rand();
    grit += ((mid - low) * grab - grit) * 0.5;
    const metal = body(w * blow) * (wall ? 0.7 : 1);
    const slap = w * 1.1 * Math.exp(-t / 0.0022) + (mid - low) * 2.2 * Math.exp(-t / (0.012 + 0.03 * force));
    const weight = boom2 * (9 + 13 * force) * Math.exp(-t / (0.05 + 0.09 * force));
    const rubble = grit * (wall ? 1.7 : 0.55) * force * Math.min(1, t / 0.03) * Math.exp(-t / (0.12 + 0.22 * force));
    out[i] = Math.tanh(Math.tanh((metal * 1.5 + slap + weight) * (1 + force)) + rubble + Math.tanh(shards(w * shard) * 5) * 0.45 * force) * Math.min(1, (n - i) / (sr * 0.05));
  }
  return level(out);
}

/**
 * Bodywork dragged along steel or concrete, without a beginning or an end: it catches and lets go some ninety times a second, never evenly,
 * and each catch shakes the panel.
 * @param {number} sr @param {number} seed @param {number} [seconds]
 */
export function scrape(sr, seed, seconds = 2.6) {
  const rand = makeRng(seed).next;
  const over = Math.round(sr * 0.3);
  const n = Math.round(sr * seconds);
  const raw = new Float32Array(n + over);
  const panel = sheet(rand, sr, { count: 24, from: 260, to: 5200, short: 0.002, long: 0.009 });
  let hold = 0;
  let next = 0;
  let load = 0.6;
  let aim = 0.6;
  let mid = 0;
  let low = 0;
  const kMid = pole(3400, sr);
  const kLow = pole(620, sr);
  for (let i = 0; i < raw.length; i++) {
    const w = rand() * 2 - 1;
    if (i >= next) {
      hold = 0.35 + 0.65 * rand();
      next = i + (sr / 92) * (0.35 + 1.3 * rand());
      if (rand() < 0.13) aim = 0.25 + 0.95 * rand();
    }
    hold *= 1 - 1 / (0.0045 * sr);
    load += (aim - load) * 0.0011;
    mid += (w - mid) * kMid;
    low += (mid - low) * kLow;
    raw[i] = Math.tanh((panel(w * (0.07 + hold)) * 1.7 + (mid - low) * (0.14 + 0.9 * hold)) * load ** 2 * 1.5);
  }
  const out = raw.slice(0, n);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  return level(out);
}

/** Seconds a pass is heard before the car is level with the player, by the speed between them, m/s. @param {number} speed */
export const passLead = (speed) => clamp(0.1 + 11 / Math.max(speed, 1), 0.24, 0.9);

/**
 * The air of a car going past, for the ear on its side and the other: it comes from ahead in the middle, tears past on one side with a push of air as long as
 * the car, and leaves its wake behind, lower and unsteady. It is level with the player at `passLead(speed)`.
 * @param {number} sr @param {number} seed @param {number} speed between the two, m/s @param {number} dist meters at the closest @param {boolean} heavy
 * @returns {[Float32Array, Float32Array]}
 */
export function whoosh(sr, seed, speed, dist, heavy) {
  const rand = makeRng(seed).next;
  const lead = passLead(speed);
  const n = Math.round(sr * lead * (heavy ? 3.1 : 2.6));
  const near = new Float32Array(n);
  const far = new Float32Array(n);
  const side = Math.max(1.3, dist);
  const long = heavy ? 11 : 4.4;
  // One after the other: noise can only be darkened, never brightened, so the two layers get their own.
  let a = 0;
  let a2 = 0;
  let b = 0;
  let b2 = 0;
  let deep = 0;
  let deep2 = 0;
  let turn = 0.6;
  let aim = 0.6;
  let next = 0;
  let across = 0;
  const kDeep = pole(heavy ? 85 : 120, sr);
  const lag = Math.round(sr * 0.0005);
  let [k, kLow, kBody, kAcross] = [0, 0, 0, 0];
  const kFloor = pole(70, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr - lead;
    const along = speed * t;
    // How far the nearest part of the car is, not its middle: a truck is beside one for longer.
    const gap = Math.max(0, Math.abs(along) - long / 2);
    const r = Math.hypot(gap, side);
    const w = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    // Toward the ear the tone is up, away from it down, more than air alone would do it.
    const toward = clamp(-along / r, -1, 1);
    const shift = 2 ** (0.75 * toward);
    if (i % 32 === 0) {
      k = pole((620 + speed * 46) * shift * (side / r) ** 0.25, sr);
      kLow = pole(210 * shift, sr);
      kBody = pole((260 + speed * 9) * shift, sr);
      kAcross = pole(5200 - 3600 * (side / r), sr);
    }
    a += (w - a) * k;
    a2 += (a - a2) * kLow;
    b += (v - b) * kBody;
    b2 += (b - b2) * kFloor;
    deep += (v - deep) * kDeep;
    deep2 += (deep - deep2) * kDeep;
    if (i >= next) {
      aim = 0.25 + 0.75 * rand();
      next = i + (sr * (0.012 + 0.03 * rand()) * 30) / Math.max(12, speed);
    }
    turn += (aim - turn) * 0.004;
    const close = (side / r) ** 1.7;
    const push = Math.exp(-((gap / (long * 0.55)) ** 2));
    const wake = t > 0 ? (1 - Math.exp(-along / long)) * Math.exp(-t / (lead * (heavy ? 0.75 : 0.5))) : 0;
    const x = (a - a2) * 1.7 * close * (0.75 + 0.25 * turn) + (b - b2) * (1.5 * push + 1.9 * wake * turn) + deep2 * (heavy ? 4.6 : 1.9) * (push + 0.45 * wake * turn);
    const pan = side / r;
    const ends = Math.min(1, i / (sr * 0.05), (n - i) / (sr * 0.12));
    near[i] = x * Math.sqrt(0.5 + 0.42 * pan) * ends;
    across += (x - across) * kAcross;
    if (i + lag < n) far[i + lag] = across * Math.sqrt(0.5 - 0.42 * pan) * ends;
  }
  let m = 1e-9;
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(near[i]), Math.abs(far[i]));
  for (let i = 0; i < n; i++) {
    near[i] *= 0.95 / m;
    far[i] *= 0.95 / m;
  }
  return [near, far];
}
