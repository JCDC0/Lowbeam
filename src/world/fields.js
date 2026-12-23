/**
 * The valley's fields, read from the map's `rice-plain`, `rice-terraces` and `tea-terraces`
 * landmarks (a map without them has none), and the hamlet circles. Pure.
 */

import { makeRng, valueNoise } from '../core/rng.js';
import * as layout from './layout.js';

/** Only Kuroshio names these; the old island's layout has neither. */
const MAP = /** @type {any} */ (layout);
/** @type {{ id: string, at: number[], r: number, houses: number }[]} */
export const HAMLETS = MAP.HAMLETS || [];

/** The hamlet whose circle holds (x, z), if any. @param {number} x @param {number} z */
export function hamletAt(x, z) {
  return HAMLETS.find((h) => Math.hypot(x - h.at[0], z - h.at[1]) < h.r);
}

/** Plot size, meters across and along the road beside the field. */
const PLOTS = { 'rice-plain': [40, 90], 'rice-terraces': [14, 60] };
export const DIKE = { w: 0.8, h: 0.35 };
export const TEA = { gap: 2.6, piece: 6, fanEvery: 60, mast: 6 };
/** Plot states by index (flooded, young, ripe) and their weights out of 100. */
const WEIGHTS = [30, 40, 30];
const ROW = 2;
const EVERY = 1.2;
const MARK = 5;

/**
 * A square-ish piece of a plot, `w` by `d`, turned by `yaw`. `edges` marks the sides on the plot's
 * border, which carry a dike: 1 -u, 2 +u, 4 -v, 8 +v.
 * @typedef {{ x: number, z: number, yaw: number, w: number, d: number, state: number, edges: number }} Cell
 * @typedef {{ x: number, y: number, z: number, yaw: number, state: number }} Clump
 * @typedef {{ x: number, y: number, z: number, yaw: number, pitch: number, len: number }} Hedge
 */

/**
 * @param {import('./ground.js').Ground} ground
 * @param {{ x: number, z: number, w: number, d: number, yaw: number }[]} buildings
 * @param {import('./scatter.js').Circle[]} circles the fan poles are added
 * @param {(x: number, z: number, margin: number) => boolean} clear off every road and forecourt by `margin`
 */
export function placeFields(ground, buildings, circles, clear) {
  const rng = makeRng(layout.SEED ^ 0xf1e1);
  const hf = ground.hf;
  /** @type {Cell[]} */
  const cells = [];
  /** @type {Clump[]} */
  const rice = [];
  /** @type {Hedge[]} */
  const tea = [];
  /** @type {{ x: number, y: number, z: number, yaw: number }[]} */
  const fans = [];
  const marks = new Set();
  const key = (/** @type {number} */ x, /** @type {number} */ z) => Math.floor(x / MARK) * 100003 + Math.floor(z / MARK);
  /** True on a plot or a tea row: nothing else is planted there. */
  const covers = (/** @type {number} */ x, /** @type {number} */ z) => marks.has(key(x, z));

  const BCELL = 64;
  const near = new Map();
  for (const b of buildings) {
    const k = `${Math.floor(b.x / BCELL)},${Math.floor(b.z / BCELL)}`;
    if (!near.has(k)) near.set(k, []);
    near.get(k).push(b);
  }
  const built = (/** @type {number} */ x, /** @type {number} */ z) => {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const b of near.get(`${Math.floor(x / BCELL) + i},${Math.floor(z / BCELL) + j}`) || []) {
          const c = Math.cos(b.yaw);
          const s = Math.sin(b.yaw);
          const u = (x - b.x) * c - (z - b.z) * s;
          const v = (x - b.x) * s + (z - b.z) * c;
          if (Math.abs(u) < b.w / 2 + 4 && Math.abs(v) < b.d / 2 + 4) return true;
        }
      }
    }
    return false;
  };
  const free = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ slope) =>
    hf.at(x, z) > layout.WATER_LEVEL + 0.6 &&
    Math.hypot(hf.at(x + 3, z) - hf.at(x - 3, z), hf.at(x, z + 3) - hf.at(x, z - 3)) / 6 <= slope &&
    !built(x, z) && clear(x, z, 5);

  for (const mark of /** @type {{ id: string, at: number[], size: number[] }[]} */ (MAP.LANDMARKS || [])) {
    const plot = PLOTS[/** @type {'rice-plain'} */ (mark.id)];
    if (!plot && mark.id !== 'tea-terraces') continue;
    let best = Infinity;
    let yaw = 0;
    for (const road of ground.roads.roads) {
      const q = road.path.sample(road.path.nearest(mark.at[0], mark.at[1]).s);
      const dist = Math.hypot(q.x - mark.at[0], q.z - mark.at[1]);
      if (dist < best) {
        best = dist;
        yaw = Math.atan2(q.tx, q.tz);
      }
    }
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const [W, D] = mark.size;
    const world = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {[number, number]} */ ([mark.at[0] + u * c + v * s, mark.at[1] - u * s + v * c]);

    /** The field's outline, round at the corners and ragged, so that no field ends in the box it was drawn with. */
    const outline = (/** @type {number} */ u, /** @type {number} */ v) => {
      const [x, z] = world(u, v);
      return (u / (W / 2)) ** 4 + (v / (D / 2)) ** 4 < 1.25 - 0.85 * valueNoise(x * 0.011, z * 0.011, 57);
    };

    if (plot) {
      const [pw, pd] = plot;
      const nu = Math.ceil(pw / 10);
      const nv = Math.ceil(pd / 10);
      const cw = pw / nu;
      const cd = pd / nv;
      for (let u0 = -W / 2; u0 + pw <= W / 2; u0 += pw + DIKE.w) {
        for (let v0 = -D / 2; v0 + pd <= D / 2; v0 += pd + DIKE.w) {
          let r = rng.next() * 100;
          const state = WEIGHTS.findIndex((w) => (r -= w) < 0);
          if (!outline(u0 + pw / 2, v0 + pd / 2)) continue;
          const open = Array.from({ length: nu * nv }, (_, k) => [-0.5, 0, 0.5].every((a) => [-0.5, 0, 0.5].every((b) => {
            const [x, z] = world(u0 + ((k % nu) + 0.5 + a) * cw, v0 + (Math.floor(k / nu) + 0.5 + b) * cd);
            return free(x, z, 0.25);
          })));
          const at = (/** @type {number} */ i, /** @type {number} */ j) => i >= 0 && j >= 0 && i < nu && j < nv && open[j * nu + i];
          for (let i = 0; i < nu; i++) {
            for (let j = 0; j < nv; j++) {
              if (!at(i, j)) continue;
              const uc = u0 + (i + 0.5) * cw;
              const vc = v0 + (j + 0.5) * cd;
              const [x, z] = world(uc, vc);
              cells.push({ x, z, yaw, w: cw, d: cd, state, edges: (at(i - 1, j) ? 0 : 1) | (at(i + 1, j) ? 0 : 2) | (at(i, j - 1) ? 0 : 4) | (at(i, j + 1) ? 0 : 8) });
              for (let a = 0; a < cw + MARK / 2; a += MARK / 2) {
                for (let b = 0; b < cd + MARK / 2; b += MARK / 2) marks.add(key(...world(uc - cw / 2 + Math.min(a, cw), vc - cd / 2 + Math.min(b, cd))));
              }
              if (!state) continue;
              for (let u = ROW / 2; u < cw; u += ROW) {
                for (let v = EVERY / 2; v < cd; v += EVERY) {
                  const [px, pz] = world(uc - cw / 2 + u, vc - cd / 2 + v);
                  rice.push({ x: px, y: hf.at(px, pz) + 0.1, z: pz, yaw: yaw + rng.range(-0.3, 0.3), state });
                }
              }
            }
          }
        }
      }
      continue;
    }

    // Tea: each row is traced along the contour from a seed, 6 m at a time, keeping 2.6 m from the others.
    const taken = new Map();
    const crowded = (/** @type {number} */ x, /** @type {number} */ z) => {
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const p of taken.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`) || []) if (Math.hypot(p[0] - x, p[1] - z) < TEA.gap * 0.9) return true;
        }
      }
      return false;
    };
    const inside = (/** @type {number} */ x, /** @type {number} */ z) => {
      const dx = x - mark.at[0];
      const dz = z - mark.at[1];
      return outline(dx * c - dz * s, dx * s + dz * c);
    };
    const along = (/** @type {number} */ x, /** @type {number} */ z) => {
      const gx = hf.at(x + 8, z) - hf.at(x - 8, z);
      const gz = hf.at(x, z + 8) - hf.at(x, z - 8);
      const l = Math.hypot(gx, gz);
      return l < 0.05 ? [s, c] : [-gz / l, gx / l];
    };
    for (let u = -W / 2; u < W / 2; u += TEA.gap) {
      for (let v = -D / 2; v < D / 2; v += TEA.piece) {
        for (const dir of [1, -1]) {
          let [x, z] = world(u, v);
          const made = [];
          for (let k = 0; k < 60; k++) {
            const [tx, tz] = along(x, z);
            const nx = x + tx * TEA.piece * dir;
            const nz = z + tz * TEA.piece * dir;
            const mx = (x + nx) / 2;
            const mz = (z + nz) / 2;
            if (![[x, z], [mx, mz], [nx, nz]].every((p) => inside(p[0], p[1]) && !crowded(p[0], p[1]) && free(p[0], p[1], 0.35))) break;
            const rise = hf.at(nx, nz) - hf.at(x, z);
            tea.push({ x: mx, y: (hf.at(x, z) + hf.at(nx, nz)) / 2, z: mz, yaw: Math.atan2(nx - x, nz - z), pitch: -Math.atan2(rise, TEA.piece), len: Math.hypot(TEA.piece, rise) });
            made.push([x, z], [mx, mz]);
            x = nx;
            z = nz;
          }
          // Added after the row so it does not crowd itself.
          for (const p of made) {
            const k = `${Math.floor(p[0] / 4)},${Math.floor(p[1] / 4)}`;
            if (!taken.has(k)) taken.set(k, []);
            taken.get(k).push(p);
            for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) marks.add(key(p[0] + a, p[1] + b));
          }
        }
      }
    }
    for (let u = -W / 2 + 30; u < W / 2; u += TEA.fanEvery) {
      for (let v = -D / 2 + 30; v < D / 2; v += TEA.fanEvery) {
        const [x, z] = world(u, v);
        if (!free(x, z, 0.35)) continue;
        const y = hf.at(x, z);
        fans.push({ x, y, z, yaw: rng.range(0, Math.PI * 2) });
        circles.push({ x, z, r: 0.15, y0: y - 0.3, y1: y + TEA.mast });
      }
    }
  }
  return { cells, rice, tea, fans, covers };
}
