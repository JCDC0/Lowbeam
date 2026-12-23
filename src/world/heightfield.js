/**
 * The natural shape of Kurogane and the carved heightfield the game drives on.
 * Pure: the mesh in build-terrain.js and the physics both read the same samples, and
 * both split each cell along the same diagonal, so what you see is what you hit.
 */

import { WORLD_HALF } from './layout.js';
import { baseHeight } from './terrain-shape.js';

export { baseHeight };

export const CELL = 8;
export const GRID = Math.round((WORLD_HALF * 2) / CELL) + 1;

/** A wide blur of baseHeight. Road profiles start from this so they never follow small bumps. */
export function blurredHeight(x, z) {
  const o = 22;
  let sum = 0;
  let wsum = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const w = (i === 0 ? 2 : 1) * (j === 0 ? 2 : 1);
      sum += baseHeight(x + i * o, z + j * o, true) * w;
      wsum += w;
    }
  }
  return sum / wsum;
}

export class Heightfield {
  constructor() {
    this.n = GRID;
    this.cell = CELL;
    this.half = WORLD_HALF;
    this.h = new Float32Array(GRID * GRID);
  }

  /** @param {number} i column index */
  vx(i) { return -this.half + i * this.cell; }
  /** @param {number} j row index */
  vz(j) { return -this.half + j * this.cell; }

  /** Height on the rendered triangle under (x, z). Diagonal runs from (i, j) to (i+1, j+1). */
  at(x, z) {
    const n = this.n;
    let fx = (x + this.half) / this.cell;
    let fz = (z + this.half) / this.cell;
    fx = Math.min(Math.max(fx, 0), n - 1.0001);
    fz = Math.min(Math.max(fz, 0), n - 1.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const h = this.h;
    const h00 = h[j * n + i];
    const h10 = h[j * n + i + 1];
    const h01 = h[(j + 1) * n + i];
    const h11 = h[(j + 1) * n + i + 1];
    if (u > v) return h00 + u * (h10 - h00) + v * (h11 - h10);
    return h00 + v * (h01 - h00) + u * (h11 - h01);
  }
}
