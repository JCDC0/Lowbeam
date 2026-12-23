/**
 * The high country: where snow lies, where bare meadow and rock take over from the wood, and how the trees give out
 * below them. A map asks for it with `SNOW` in its layout; without it nothing here changes the ground. Pure.
 */

import * as layout from './layout.js';
import { fbm } from '../core/rng.js';
import { smoothstep } from '../core/mathx.js';

/** @type {{ line: number, soft: number, wood: [number, number], pistes: number[][][] } | null} `pistes` are ski runs as chains of [x, z, half width], white all the way down */
const SNOW = /** @type {any} */ (layout).SNOW || null;
export const ALPINE = SNOW !== null;

/** Snow slides off ground steeper than this (rise over run): it starts to thin at the first and is gone at the second. */
const HOLDS = [0.8, 1.08];

/** How far (x, z) lies inside a ski run, 0 outside to 1. @param {number} x @param {number} z */
export function pisteAt(x, z) {
  let best = 0;
  for (const run of SNOW?.pistes || []) {
    for (let i = 0; i + 1 < run.length; i++) {
      const [ax, az, aw] = run[i];
      const [sx, sz] = [run[i + 1][0] - ax, run[i + 1][1] - az];
      const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)));
      const d = Math.hypot(x - ax - sx * t, z - az - sz * t) - aw - (run[i + 1][2] - aw) * t;
      best = Math.max(best, 1 - smoothstep(-6, 5, d));
    }
  }
  return best;
}

/**
 * How much of the ground is under snow, 0 to 1: everything over the line but the steep faces, its lower edge patchy.
 * @param {number} x @param {number} z @param {number} h @param {number} slope rise over run
 */
export function snowAt(x, z, h, slope) {
  if (!SNOW) return 0;
  const run = h > 100 ? pisteAt(x, z) : 0;
  if (h < SNOW.line - SNOW.soft * 2) return run;
  const edge = h - SNOW.line - SNOW.soft * 2 * (fbm(x * 0.014, z * 0.014, 303, 3) - 0.5) * 2;
  return Math.max(run, smoothstep(-6, 10, edge) * (1 - smoothstep(HOLDS[0], HOLDS[1], slope)));
}

/** How far the wood has given way to open mountain, 0 below the tree line to 1 where nothing grows. @param {number} x @param {number} z @param {number} h */
export function bareAt(x, z, h) {
  if (!SNOW || h < SNOW.wood[0] - 25) return 0;
  return smoothstep(SNOW.wood[0], SNOW.wood[1], h + 50 * (fbm(x * 0.008, z * 0.008, 311, 2) - 0.5));
}
