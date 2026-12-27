/**
 * Impact sounds for broken roadside clutter (tin, wood and plastic), synthesized sample by sample
 * from filtered white noise and noise-excited damped resonances with no sine oscillators. Pure: no
 * three.js, no DOM.
 */

import { makeRng } from '../core/rng.js';
import { level, pole, sheet } from './contact-samples.js';

/** @typedef {'tin' | 'wood' | 'plastic'} ClutterSoundKind */

/**
 * Synthesizes one clutter break impact buffer of `tin`, `wood` or `plastic`.
 * @param {number} sr sample rate, Hz
 * @param {number} seed deterministic rng seed
 * @param {ClutterSoundKind} kind
 * @returns {Float32Array}
 */
export function clutterSample(sr, seed, kind) {
  const rand = makeRng(seed).next;
  if (kind === 'tin') {
    const n = Math.round(sr * 0.56);
    const out = new Float32Array(n);
    const panel = sheet(rand, sr, { count: 28, from: 260, to: 5400, short: 0.01, long: 0.042 });
    const kHi = pole(1800, sr);
    const kTop = pole(6800, sr);
    let blow = 0;
    let hi = 0;
    let top = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = rand() * 2 - 1;
      if (i === 0) blow = 1.4;
      else if (t < 0.36 && rand() < (180 * Math.exp(-t / 0.14)) / sr) {
        blow = Math.max(blow, 0.3 + 0.7 * rand() * Math.exp(-t / 0.22));
      }
      blow *= 1 - 1 / (0.0024 * sr);
      top += (w - top) * kTop;
      hi += (top - hi) * kHi;
      const rattle = panel(w * blow);
      const snap = (top - hi) * blow * 0.9 + w * Math.exp(-t / 0.003) * 0.55;
      const tail = Math.min(1, (n - i) / (sr * 0.06));
      out[i] = Math.tanh((rattle * 1.45 + snap) * 1.2) * tail;
    }
    return level(out);
  }

  if (kind === 'wood') {
    const n = Math.round(sr * 0.44);
    const out = new Float32Array(n);
    const body = sheet(rand, sr, { count: 20, from: 110, to: 1450, short: 0.004, long: 0.016 });
    const kLow = pole(420, sr);
    const kMid = pole(1900, sr);
    let blow = 0;
    let mid = 0;
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = rand() * 2 - 1;
      if (i === 0) blow = 1.5;
      else if (t < 0.28 && rand() < (75 * Math.exp(-t / 0.11)) / sr) {
        blow = Math.max(blow, 0.28 + 0.65 * rand() * Math.exp(-t / 0.17));
      }
      blow *= 1 - 1 / (0.0022 * sr);
      mid += (w - mid) * kMid;
      low += (mid - low) * kLow;
      const crack = (mid - low) * blow * 1.9 + low * 1.2 * Math.exp(-t / 0.032);
      const hollow = body(w * blow) * 1.25;
      const tail = Math.min(1, (n - i) / (sr * 0.05));
      out[i] = Math.tanh((hollow + crack) * 1.15) * tail;
    }
    return level(out);
  }

  const n = Math.round(sr * 0.34);
  const out = new Float32Array(n);
  const shell = sheet(rand, sr, { count: 22, from: 380, to: 3200, short: 0.002, long: 0.009 });
  const kLo = pole(750, sr);
  const kHi = pole(4200, sr);
  let blow = 0;
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rand() * 2 - 1;
    if (i === 0) blow = 1.3;
    else if (t < 0.22 && rand() < (95 * Math.exp(-t / 0.085)) / sr) {
      blow = Math.max(blow, 0.22 + 0.6 * rand() * Math.exp(-t / 0.14));
    }
    blow *= 1 - 1 / (0.0014 * sr);
    hi += (w - hi) * kHi;
    lo += (hi - lo) * kLo;
    const slap = (hi - lo) * blow * 1.7 + w * Math.exp(-t / 0.0018) * 0.65;
    const clack = shell(w * blow) * 1.1;
    const tail = Math.min(1, (n - i) / (sr * 0.04));
    out[i] = Math.tanh((clack + slap) * 1.2) * tail;
  }
  return level(out);
}
