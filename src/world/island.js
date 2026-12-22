/**
 * The shape of Kurogane Island: the coast, and how far a point is inside it. Pure, and imports
 * nothing from layout.js (which re-exports `COAST`), so the layout can use it. The distance to
 * the polygon is precomputed on a coarse grid when the module loads and read back bilinearly,
 * because the terrain asks for it hundreds of thousands of times.
 */

import { fbm } from '../core/rng.js';
import { COAST, ISLANDS, COAST_CELL, COAST_OFF, polygonDistance } from './coast.js';

export { COAST, ISLANDS, polygonDistance };

const N = Math.ceil((COAST_OFF * 2) / COAST_CELL) + 1;

const grid = new Float32Array(N * N);
for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const x = -COAST_OFF + i * COAST_CELL;
    const z = -COAST_OFF + j * COAST_CELL;
    grid[j * N + i] = polygonDistance(x, z) + 45 * fbm(x * 0.004, z * 0.004, 91, 3);
  }
}

/**
 * Meters inland from the shore (negative out at sea), with the shore wiggled by noise.
 * @param {number} x @param {number} z
 */
export function inland(x, z) {
  let fx = (x + COAST_OFF) / COAST_CELL;
  let fz = (z + COAST_OFF) / COAST_CELL;
  fx = Math.min(Math.max(fx, 0), N - 1.001);
  fz = Math.min(Math.max(fz, 0), N - 1.001);
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const v = fz - j;
  const a = grid[j * N + i];
  const b = grid[j * N + i + 1];
  const c = grid[(j + 1) * N + i];
  const d = grid[(j + 1) * N + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
