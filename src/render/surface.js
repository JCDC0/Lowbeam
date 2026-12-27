/**
 * What the surfaces of the game are made of, for every model that brings no picture of its own (pure): one tile of 256 by 256 texels with four
 * materials in its four channels. A value of 128 leaves a color as it is; more is lighter, less is darker.
 * Jc, 2026-12-28: no model in one flat shade.
 */

import { clamp, lerp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';

export const SURFACE = { size: 256, meters: 3.2, stone: 0, metal: 1, wood: 2, cloth: 3 };

/** Noise that comes round again at the tile's edge: `n` cells across, `m` cells up. @param {number} seed @param {number} n @param {number} [m] */
function tileNoise(seed, n, m = n) {
  const rng = makeRng(seed);
  const v = Float32Array.from({ length: n * m }, () => rng.next());
  return (/** @type {number} */ x, /** @type {number} */ y) => {
    const [a, b] = [x * n, y * m];
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const [fx, fy] = [a - i, b - j].map((f) => f * f * (3 - 2 * f));
    const at = (/** @type {number} */ p, /** @type {number} */ q) => v[(((q % m) + m) % m) * n + (((p % n) + n) % n)];
    return lerp(lerp(at(i, j), at(i + 1, j), fx), lerp(at(i, j + 1), at(i + 1, j + 1), fx), fy);
  };
}

/** The tile, four bytes a texel. @returns {Uint8Array} */
export function surfaceTexels() {
  const n = SURFACE.size;
  const px = new Float32Array(n * n * 4);
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c, /** @type {number} */ add) => {
    px[((((y % n) + n) % n) * n + (((x % n) + n) % n)) * 4 + c] += add;
  };
  const [big, mid, small, fine, speck] = [tileNoise(1, 5), tileNoise(2, 14), tileNoise(3, 41), tileNoise(4, 98), tileNoise(5, 256)];
  const [run, rust, brush] = [tileNoise(6, 34, 3), tileNoise(7, 9), tileNoise(8, 3, 128)];
  const [grain, vein] = [tileNoise(9, 128, 5), tileNoise(10, 24, 2)];
  const [weave, fold] = [tileNoise(11, 128), tileNoise(12, 11)];
  const rng = makeRng(77);
  const boards = Array.from({ length: 10 }, () => rng.range(-0.13, 0.13));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [u, v] = [x / n, y / n];
      const k = (y * n + x) * 4;
      px[k] = 0.24 * (big(u, v) - 0.5) + 0.3 * (mid(u, v) - 0.5) + 0.24 * (small(u, v) - 0.5) + 0.3 * (fine(u, v) - 0.5) + 0.16 * (speck(u, v) - 0.5) - 0.2 * Math.max(0, run(u, v) - 0.62);
      px[k + 1] = 0.22 * (big(u + 0.3, v) - 0.5) + 0.16 * (brush(u, v) - 0.5) + 0.12 * (speck(u, v) - 0.5) + 0.14 * (small(u, v) - 0.5) - 0.5 * Math.max(0, run(u + 0.5, v) - 0.6) - 0.75 * Math.max(0, rust(u, v) * 0.7 + small(u, v) * 0.3 - 0.62);
      const board = Math.floor(u * 10);
      const inside = u * 10 - board;
      const shift = board * 0.37;
      px[k + 2] = boards[board] + 0.36 * (grain(u, v + shift) - 0.5) + 0.3 * (vein(u + 0.04 * mid(u, v + shift), v + shift) - 0.5) + 0.1 * (speck(u, v) - 0.5) - (inside < 0.09 ? 0.34 : inside > 0.93 ? -0.12 : 0);
      px[k + 3] = 0.24 * (fold(u, v) - 0.5) + 0.26 * (weave(u, v) - 0.5) + ((x + y) & 1 ? 0.045 : -0.045) + 0.2 * (small(u, v) - 0.5);
    }
  }
  // Pits and cracks of the stone, lit from above: a dark texel with a light one under it.
  for (let i = 0; i < 260; i++) {
    const [x, y, r] = [rng.int(0, n - 1), rng.int(0, n - 1), rng.chance(0.2) ? 1 : 0];
    for (let a = -r; a <= r; a++) set(x + a, y, 0, -0.24), set(x + a, y - 1, 0, 0.13);
  }
  for (let i = 0; i < 9; i++) {
    let [x, y] = [rng.range(0, n), rng.range(0, n)];
    let turn = rng.range(0, 6.28);
    for (let s = 0; s < rng.range(30, 80); s++) {
      set(Math.round(x), Math.round(y), 0, -0.27);
      set(Math.round(x), Math.round(y) - 1, 0, 0.1);
      turn += rng.range(-0.5, 0.5);
      x += Math.cos(turn);
      y += Math.sin(turn);
    }
  }
  // Scratches and chips in the paint.
  for (let i = 0; i < 70; i++) {
    const [x, y, len, tilt] = [rng.range(0, n), rng.range(0, n), rng.range(4, 26), rng.range(-0.35, 0.35)];
    for (let s = 0; s < len; s++) {
      set(Math.round(x + s), Math.round(y + s * tilt), 1, 0.16);
      set(Math.round(x + s), Math.round(y + s * tilt) - 1, 1, -0.1);
    }
  }
  // Knots and nails of the boards.
  for (let i = 0; i < 16; i++) {
    const [x, y] = [Math.round((rng.int(0, 9) + rng.range(0.3, 0.75)) * (n / 10)), rng.int(0, n - 1)];
    for (let a = -2; a <= 2; a++) for (let b = -3; b <= 3; b++) if ((a * a) / 4 + (b * b) / 9 <= 1) set(x + a, y + b, 2, a * a + b * b < 3 ? -0.34 : -0.12);
  }
  // Each material as light as it is dark, or it would change the colors of the game.
  const out = new Uint8Array(n * n * 4);
  for (let c = 0; c < 4; c++) {
    let sum = 0;
    for (let i = c; i < px.length; i += 4) sum += px[i];
    const mean = sum / (n * n);
    for (let i = c; i < px.length; i += 4) out[i] = Math.round(clamp(0.5 + px[i] - mean, 0, 1) * 255);
  }
  return out;
}
