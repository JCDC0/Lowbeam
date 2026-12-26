/**
 * The cells of the force field: six-sided plates a hand's breadth over a car, in the car's own shape. Seen from above, from both sides, from
 * the front and from behind, the body is five maps of heights; each is smoothed and tiled where it faces that way.
 * No three.js, no DOM.
 */

import { clamp } from '../core/mathx.js';
import { hashSigned } from '../weapons/look.js';
import { overBody } from '../weapons/skin.js';

export const FIELD = {
  /** From the middle of a cell to its corners, how far it stands off the body, and nothing lower than that (m). */
  cell: 0.17, off: 0.11, floor: 0.24,
};
/** A map's grid (m), how far a gap may be to be closed (grid steps), and the steepest slope a map still covers. */
const GRID = 0.07;
const CLOSE = 4;
const STEEP = 1.12;
/** Which way each map looks: the axis and its sign, then the axes of the map. */
const SIDES = [[1, 1, 0, 2], [0, 1, 2, 1], [0, -1, 2, 1], [2, 1, 0, 1], [2, -1, 0, 1]];

/**
 * @typedef {{ mid: number[], out: number[], corners: number[][], outs: number[][], seed: number, order: number }} FieldCell
 * `order` is when it comes back while the field charges, 0 to 1.
 */

/** @param {Float32Array} from @param {number} w @param {number} h @param {number} r @param {boolean} up */
function widen(from, w, h, r, up) {
  const pick = up ? Math.max : Math.min;
  let a = from;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = up ? -Infinity : Infinity;
      for (let k = -r; k <= r; k++) {
        const [px, py] = [x + dx * k, y + dy * k];
        v = pick(v, px < 0 || py < 0 || px >= w || py >= h ? -Infinity : a[py * w + px]);
      }
      b[y * w + x] = v;
    }
    a = b;
  }
  return a;
}

/** @param {Float32Array} a @param {number} w @param {number} h */
function soften(a, w, h) {
  const b = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (a[i] === -Infinity) {
      b[i] = -Infinity;
      continue;
    }
    let sum = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const [px, py] = [x + dx, y + dy];
      const v = px < 0 || py < 0 || px >= w || py >= h ? -Infinity : a[py * w + px];
      // A step in the body stays one.
      if (v !== -Infinity && Math.abs(v - a[i]) < 0.35) {
        sum += v;
        n++;
      }
    }
    b[i] = sum / n;
  }
  return b;
}

/**
 * @param {ArrayLike<number>} pos the corners of the body's triangles, wheels and all, in the car's frame
 * @returns {FieldCell[]}
 */
export function fieldCells(pos) {
  const half = [0, 0, 0];
  for (let i = 0; i < pos.length; i++) half[i % 3] = Math.max(half[i % 3], Math.abs(pos[i]));
  const maps = SIDES.map(([, , u, v]) => {
    const [w, h] = [2 * Math.ceil((half[u] + 0.3) / GRID) + 1, 2 * Math.ceil((half[v] + 0.3) / GRID) + 1];
    return { w, h, a: new Float32Array(w * h).fill(-Infinity) };
  });
  const p = [0, 0, 0];
  overBody(pos, null, GRID * 0.9, (x, y, z) => {
    if (y < FIELD.floor - 0.1) return;
    p[0] = x; p[1] = y; p[2] = z;
    for (let s = 0; s < SIDES.length; s++) {
      const [axis, sign, u, v] = SIDES[s];
      const m = maps[s];
      const i = (Math.round(p[v] / GRID) + (m.h >> 1)) * m.w + Math.round(p[u] / GRID) + (m.w >> 1);
      m.a[i] = Math.max(m.a[i], sign * p[axis]);
    }
  });
  /** @type {FieldCell[]} */
  const cells = [];
  const wide = Math.sqrt(3) * FIELD.cell;
  for (let s = 0; s < SIDES.length; s++) {
    const [axis, sign, u, v] = SIDES[s];
    const { w, h, a: raw } = maps[s];
    // A little further out than the body is, so that the sides meet at its corners.
    let a = widen(widen(raw, w, h, CLOSE, true), w, h, CLOSE - 1, false);
    for (let i = 0; i < 4; i++) a = soften(a, w, h);
    const height = (/** @type {number} */ pu, /** @type {number} */ pv) => {
      const [gx, gy] = [pu / GRID + (w >> 1), pv / GRID + (h >> 1)];
      const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
      if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return -Infinity;
      const [fx, fy] = [gx - x0, gy - y0];
      const i = y0 * w + x0;
      return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
    };
    /** A point of the field, or null where this map has nothing or is too steep. @param {number} pu @param {number} pv @param {number} most */
    const point = (pu, pv, most) => {
      const e = 0.1;
      const mid = height(pu, pv);
      const du = (height(pu + e, pv) - height(pu - e, pv)) / (2 * e);
      const dv = (height(pu, pv + e) - height(pu, pv - e)) / (2 * e);
      if (!Number.isFinite(mid + du + dv) || Math.hypot(du, dv) > most) return null;
      const l = Math.hypot(1, du, dv);
      const out = [0, 0, 0];
      out[axis] = sign / l;
      out[u] = -du / l;
      out[v] = -dv / l;
      const at = [0, 0, 0];
      at[axis] = sign * mid;
      at[u] = pu;
      at[v] = pv;
      return { at: at.map((q, i) => q + out[i] * FIELD.off), out };
    };
    const [nu, nv] = [Math.ceil(half[u] / wide) + 1, Math.ceil(half[v] / (1.5 * FIELD.cell)) + 1];
    for (let j = -nv; j <= nv; j++) for (let i = -nu; i <= nu; i++) {
      const [cu, cv] = [(i + (j & 1) / 2) * wide, j * 1.5 * FIELD.cell];
      const mid = point(cu, cv, STEEP);
      if (!mid || mid.at[1] < FIELD.floor) continue;
      // Where two maps meet, one of them has the place already.
      if (cells.some((c) => Math.hypot(c.mid[0] - mid.at[0], c.mid[1] - mid.at[1], c.mid[2] - mid.at[2]) < FIELD.cell * 1.25)) continue;
      const corners = [];
      const outs = [];
      for (let k = 0; k < 6; k++) {
        const t = ((k + 0.5) / 6) * Math.PI * 2;
        const [ou, ov] = [Math.cos(t) * FIELD.cell, Math.sin(t) * FIELD.cell];
        const c = point(cu + ou, cv + ov, 2.2);
        if (c && Math.hypot(c.at[0] - mid.at[0], c.at[1] - mid.at[1], c.at[2] - mid.at[2]) < FIELD.cell * 2) {
          corners.push(c.at);
          outs.push(c.out);
        } else {
          // Over the edge of the map: on in the cell's own plane.
          const flat = [0, 0, 0];
          flat[u] = ou;
          flat[v] = ov;
          flat[axis] = -(mid.out[u] * ou + mid.out[v] * ov) / mid.out[axis];
          corners.push(mid.at.map((q, n) => q + flat[n]));
          outs.push(mid.out);
        }
      }
      const seed = hashSigned(cells.length * 71 + 13) * 0.5 + 0.5;
      cells.push({ mid: mid.at, out: mid.out, corners, outs, seed, order: clamp((0.85 * (mid.at[1] - FIELD.floor)) / Math.max(0.5, half[1] - FIELD.floor), 0, 0.85) + 0.15 * seed });
    }
  }
  return cells;
}

/** How charged the field is, 0 to 1, with `left` seconds of `full` to go. @param {number} left @param {number} full */
export const chargeOf = (left, full) => (left > 0 && full > 0 ? clamp(1 - left / full, 0, 0.999) : 1);
