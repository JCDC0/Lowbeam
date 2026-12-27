/**
 * Pure sample-by-sample waterfall roar and distance curve, following `contact-samples.js`.
 * Built solely from filtered noise (no sine waves or oscillators) so it stays natural and seamless.
 */

import { clamp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { HEAR_NEAR, heardAt } from './hearing.js';
import { level, pole } from './contact-samples.js';

export const FALL_FULL_DIST = 30;
export const FALL_MAX_DIST = 250;
const FALL_FADE_START = 180;
const FALL_SIZE = FALL_FULL_DIST / HEAR_NEAR;

/**
 * Waterfall attenuation through `heardAt`: full strength within 30 m, audible out to 250 m, zero beyond.
 * @param {number} d meters from the fall
 * @param {boolean} [seen] whether the fall has a clear line to the listener
 */
export function fallHeard(d, seen = true) {
  const h = heardAt(d, seen, FALL_SIZE);
  const tail = clamp((FALL_MAX_DIST - d) / (FALL_MAX_DIST - FALL_FADE_START), 0, 1);
  return { ...h, gain: d >= FALL_MAX_DIST ? 0 : h.gain * tail };
}

/**
 * Generates a seamless looping waterfall roar buffer: deep plunge-pool rumble, surging mid-sheet
 * turbulence, and bright spray hiss. Uses no sine waves.
 * @param {number} sr sample rate, Hz
 * @param {number} [seed]
 * @param {number} [seconds]
 * @returns {Float32Array}
 */
export function waterfallLoop(sr, seed = 91, seconds = 4.0) {
  const rand = makeRng(seed).next;
  const over = Math.round(sr * 0.4);
  const n = Math.round(sr * seconds);
  const raw = new Float32Array(n + over);

  const kRumble = pole(115, sr);
  const kMidHi = pole(1650, sr);
  const kMidLo = pole(310, sr);
  const kHissHi = pole(6800, sr);
  const kHissLo = pole(2100, sr);

  let r1 = 0;
  let r2 = 0;
  let mHi = 0;
  let mLo = 0;
  let hHi = 0;
  let hLo = 0;
  let surge = 0.8;
  let surgeAim = 0.8;
  let nextSurge = 0;
  let splash = 0;
  let splashAim = 0.4;
  let nextSplash = 0;

  for (let i = 0; i < raw.length; i++) {
    const w1 = rand() * 2 - 1;
    const w2 = rand() * 2 - 1;
    const w3 = rand() * 2 - 1;
    if (i >= nextSurge) {
      surgeAim = 0.62 + 0.55 * rand();
      nextSurge = i + Math.round(sr * (0.14 + 0.34 * rand()));
    }
    surge += (surgeAim - surge) * 0.0005;

    if (i >= nextSplash) {
      splashAim = 0.35 + 0.9 * rand() * rand();
      nextSplash = i + Math.round(sr * (0.015 + 0.055 * rand()));
    }
    splash += (splashAim - splash) * 0.006;

    r1 += (w1 - r1) * kRumble;
    r2 += (r1 - r2) * kRumble;

    mHi += (w2 - mHi) * kMidHi;
    mLo += (mHi - mLo) * kMidLo;

    hHi += (w3 - hHi) * kHissHi;
    hLo += (hHi - hLo) * kHissLo;

    const rumble = r2 * 4.4;
    const sheet = (mHi - mLo) * 1.9 * surge;
    const spray = (hHi - hLo) * (0.55 + 0.65 * splash);
    raw[i] = Math.tanh(rumble + sheet + spray);
  }

  const out = raw.slice(0, n);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  return level(out, 0.9);
}
