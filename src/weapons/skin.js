/**
 * The skin of a body as points to walk on: what crawls over a car goes from one to the next and never leaves the metal.
 * No three.js, no DOM.
 */

import { hashSigned } from './look.js';

/** Neighbors a point has at most. */
const NEAR = 6;

/**
 * Calls `visit` for points all over a body's triangles, no further apart than `step`.
 * @param {ArrayLike<number>} pos x, y, z of each corner @param {ArrayLike<number> | null} index
 * @param {number} step meters @param {(x: number, y: number, z: number, nx: number, ny: number, nz: number) => void} visit
 * @param {((corner: number) => boolean) | null} [skip] corners of triangles to leave out
 */
export function overBody(pos, index, step, visit, skip = null) {
  const count = index ? index.length : pos.length / 3;
  for (let t = 0; t + 2 < count; t += 3) {
    const [i, j, k] = index ? [index[t], index[t + 1], index[t + 2]] : [t, t + 1, t + 2];
    if (skip?.(i)) continue;
    const [ax, ay, az] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const [ux, uy, uz] = [pos[j * 3] - ax, pos[j * 3 + 1] - ay, pos[j * 3 + 2] - az];
    const [vx, vy, vz] = [pos[k * 3] - ax, pos[k * 3 + 1] - ay, pos[k * 3 + 2] - az];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const area = Math.hypot(nx, ny, nz);
    if (area < 1e-9) continue;
    nx /= area; ny /= area; nz /= area;
    const long = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    const n = Math.min(80, Math.max(1, Math.ceil(long / step)));
    for (let a = 0; a <= n; a++) {
      for (let b = 0; a + b <= n; b++) visit(ax + (ux * a + vx * b) / n, ay + (uy * a + vy * b) / n, az + (uz * a + vz * b) / n, nx, ny, nz);
    }
  }
}

/**
 * @typedef {{ n: number, at: Float32Array, out: Float32Array, near: Int16Array, hx: number, hy: number, hz: number }} Skin
 * `at` and `out` are the points and their normals, `near` the neighbors of each (-1 for none), and the last three half the width, the height and half the length.
 */

/**
 * @param {ArrayLike<number>} pos @param {{ index?: ArrayLike<number> | null, skip?: ((corner: number) => boolean) | null, spacing?: number, floor?: number }} [o] `floor`: nothing below that height
 * @returns {Skin}
 */
export function buildSkin(pos, { index = null, skip = null, spacing = 0.3, floor = 0.25 } = {}) {
  /** @type {Map<number, number>} */
  const cells = new Map();
  /** @type {number[]} */
  const at = [];
  /** @type {number[]} */
  const out = [];
  const key = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => (Math.round(x / spacing) + 128) * 65536 + (Math.round(y / spacing) + 128) * 256 + Math.round(z / spacing) + 128;
  let hx = 0, hy = 0, hz = 0;
  overBody(pos, index, spacing * 0.8, (x, y, z, nx, ny, nz) => {
    hx = Math.max(hx, Math.abs(x));
    hy = Math.max(hy, y);
    hz = Math.max(hz, Math.abs(z));
    if (y < floor) return;
    const c = key(x, y, z);
    if (cells.has(c)) return;
    cells.set(c, at.length / 3);
    at.push(x, y, z);
    out.push(nx, ny, nz);
  }, skip);
  const n = at.length / 3;
  const near = new Int16Array(n * NEAR).fill(-1);
  /** @type {{ j: number, d: number }[]} */
  const found = [];
  for (let i = 0; i < n; i++) {
    found.length = 0;
    const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      const j = cells.get(key(x + a * spacing, y + b * spacing, z + c * spacing));
      if (j === undefined || j === i) continue;
      const d = Math.hypot(at[j * 3] - x, at[j * 3 + 1] - y, at[j * 3 + 2] - z);
      // Not through the body to its other side.
      const facing = out[i * 3] * out[j * 3] + out[i * 3 + 1] * out[j * 3 + 1] + out[i * 3 + 2] * out[j * 3 + 2];
      if (d < spacing * 0.35 || d > spacing * 2.2 || facing < -0.35 || found.some((f) => f.j === j)) continue;
      found.push({ j, d });
    }
    found.sort((p, q) => p.d - q.d);
    for (let k = 0; k < Math.min(NEAR, found.length); k++) near[i * NEAR + k] = found[k].j;
  }
  return { n, at: Float32Array.from(at), out: Float32Array.from(out), near, hx, hy, hz };
}

/** The skin of a plain box standing on the ground, for a body with no model at hand. @param {number} w @param {number} h @param {number} l @returns {Skin} */
export function boxSkin(w, h, l) {
  const [x, z] = [w / 2, l / 2];
  const c = [[-x, 0.3, -z], [x, 0.3, -z], [x, 0.3, z], [-x, 0.3, z], [-x, h, -z], [x, h, -z], [x, h, z], [-x, h, z]];
  return buildSkin(c.flat(), { index: [4, 7, 6, 4, 6, 5, 3, 2, 6, 3, 6, 7, 1, 0, 4, 1, 4, 5, 2, 1, 5, 2, 5, 6, 0, 3, 7, 0, 7, 4] });
}

/**
 * The next point of something that crawls from `from` over `at`: mostly straight on, never back.
 * @param {Skin} skin @param {number} from @param {number} at @param {number} seed @returns {number} -1 where it can go no further
 */
export function crawl(skin, from, at, seed) {
  const p = skin.at;
  let hx = 0, hy = 0, hz = 0;
  if (from >= 0) {
    hx = p[at * 3] - p[from * 3];
    hy = p[at * 3 + 1] - p[from * 3 + 1];
    hz = p[at * 3 + 2] - p[from * 3 + 2];
    const l = Math.hypot(hx, hy, hz) || 1;
    hx /= l; hy /= l; hz /= l;
  }
  let best = -1;
  let most = -Infinity;
  for (let k = 0; k < NEAR; k++) {
    const j = skin.near[at * NEAR + k];
    if (j < 0 || j === from) continue;
    const [dx, dy, dz] = [p[j * 3] - p[at * 3], p[j * 3 + 1] - p[at * 3 + 1], p[j * 3 + 2] - p[at * 3 + 2]];
    const l = Math.hypot(dx, dy, dz) || 1;
    const score = (dx * hx + dy * hy + dz * hz) / l + 0.9 * hashSigned(seed + k * 37);
    if (score > most) {
      most = score;
      best = j;
    }
  }
  return best;
}
