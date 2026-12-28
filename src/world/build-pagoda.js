// @ts-check
/** Draws HANAMACHI's pagoda and its yard (`kuroshio/pagoda.js`): curved roofs with ribs of tiles, brackets, bells, a mast of nine rings. Two draw calls. */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { GeoAcc, roundedLoop } from './build-temple.js';
import { MAST_TOP, STOREYS, YARD } from './kuroshio/pagoda.js';

/** @typedef {[number, number, number]} V3 */

const TILE = 0x46525f;
const TIMBER = 0x7a3b26;
const TIMBER_DARK = 0x4a2a1e;
const PLASTER = 0xe9dfca;
const STONE = 0x9c968a;
const BRONZE = 0x6f7f5c;
const GRAVEL = 0xbdb7a6;
const PAPER = 0xffc271;
/** Ribs of tiles on a side of a roof, and rows from its top to its eave. */
const RIBS = 26;
const ROWS = 5;

/** A point that lies `t` along and `out` from the middle of side `k`. @param {number} k @param {number} t @param {number} y @param {number} out @returns {V3} */
function on(k, t, y, out) {
  if (k === 0) return [t, y, out];
  if (k === 1) return [out, y, -t];
  if (k === 2) return [-t, y, -out];
  return [-out, y, t];
}

/** One roof: steep at its top, flat at its eave, its corners turned up. @param {GeoAcc} g @param {GeoAcc} glow @param {typeof STOREYS[0]} f @param {number} top half of what stands on it */
function roof(g, glow, f, top) {
  const height = f.yTop - f.yEave;
  /** @param {number} k @param {number} i @param {number} j @param {number} drop */
  const at = (k, i, j, drop = 0) => {
    const [t, u] = [(i / RIBS) * 2 - 1, j / ROWS];
    const w = top + (f.eave - top) * u;
    const rib = i % 2 && i !== RIBS ? 0.07 : 0;
    const lift = 0.95 * Math.abs(t) ** 4 * u * u;
    return on(k, t * (w + 0.35 * Math.abs(t) ** 6 * u), f.yEave + height * (1 - u) ** 1.55 + lift + rib - drop, w);
  };
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < RIBS; i++) {
      for (let j = 0; j < ROWS; j++) g.quad(at(k, i, j + 1), at(k, i + 1, j + 1), at(k, i + 1, j), at(k, i, j), TILE, i % 2 ? 0.78 : 1.12, i % 2 ? 0.7 : 1);
      // The eave's edge, and the rafters under it.
      g.quad(at(k, i, ROWS, 0.26), at(k, i + 1, ROWS, 0.26), at(k, i + 1, ROWS), at(k, i, ROWS), TIMBER_DARK, 1.2);
      const [a, b] = [at(k, i, ROWS, 0.26), at(k, i + 1, ROWS, 0.26)];
      const [t0, t1] = [(i / RIBS) * 2 - 1, ((i + 1) / RIBS) * 2 - 1];
      g.quad(on(k, t0 * f.body, f.yEave - 0.35, f.body), on(k, t1 * f.body, f.yEave - 0.35, f.body), b, a, i % 2 ? TIMBER : 0xb5865c, i % 2 ? 0.85 : 0.6);
    }
    // The ridge down to the corner, its end turned up, and the bell under it.
    /** @type {V3[]} */
    const ridge = [];
    for (let j = 0; j <= ROWS; j++) {
      const p = at(k, RIBS, j);
      ridge.push([p[0], p[1] + 0.12, p[2]]);
    }
    const [e, d] = [ridge[ROWS], ridge[ROWS - 1]];
    ridge.push([e[0] + (e[0] - d[0]) * 0.22, e[1] + 0.42, e[2] + (e[2] - d[2]) * 0.22]);
    g.loft(ridge, ridge.map((_, j) => (j < ROWS ? 0.17 : 0.13)), 6, TILE, true);
    const c = at(k, RIBS, ROWS, 0.3);
    g.lathe(c[0] * 0.97, c[1] - 0.62, c[2] * 0.97, [[0.17, 0], [0.13, 0.2], [0.1, 0.38], [0.02, 0.46], [0.02, 0.62]], 8, BRONZE);
  }
  // Three steps of brackets carry the eave.
  for (let n = 0; n < 3; n++) {
    const r = f.body + 0.2 + n * 0.42;
    const y = f.yEave - 1.02 + n * 0.24;
    g.extrudeLoop(roundedLoop(-r, r, -r, r, 0.2, 2), y, y + 0.13, TIMBER, true, true);
    for (let k = 0; k < 4; k++) for (const t of [-0.94, -0.47, 0, 0.47, 0.94]) {
      g.loft([on(k, t * f.body, y - 0.12, f.body), on(k, t * f.body, y + 0.1, r + 0.16)], [0.1, 0.13], 5, n % 2 ? TIMBER_DARK : TIMBER, true);
    }
  }
}

/** The room of a storey: posts, plaster, a door or a window of paper on every side, and a railing. @param {GeoAcc} g @param {GeoAcc} glow @param {typeof STOREYS[0]} f @param {number} n */
function storey(g, glow, f, n) {
  const b = f.body;
  g.extrudeLoop(roundedLoop(-b, b, -b, b, 0.12, 2), f.y0, f.yEave - 0.3, PLASTER, false, false);
  const h = f.yEave - 1.15 - f.y0;
  for (let k = 0; k < 4; k++) {
    for (const t of [-1, -0.36, 0.36]) {
      const p = on(k, t * b, f.y0, b);
      g.lathe(p[0], p[1], p[2], [[0.2, 0], [0.17, 0.12], [0.16, h], [0.2, h + 0.14]], 8, TIMBER);
    }
    for (const y of [f.y0 + 0.2, f.y0 + h * 0.96]) g.loft([on(k, -b, y, b + 0.04), on(k, b, y, b + 0.04)], [0.12, 0.12], 5, TIMBER, false);
    // Paper behind bars, a door in front on the ground.
    const [w, y0, y1] = [b * 0.3, f.y0 + (n ? h * 0.3 : 0.25), f.y0 + h * 0.86];
    glow.quad(on(k, -w, y0, b + 0.06), on(k, w, y0, b + 0.06), on(k, w, y1, b + 0.06), on(k, -w, y1, b + 0.06), PAPER, 0.62, 0.9);
    for (let i = 0; i <= 6; i++) {
      const t = -w + (2 * w * i) / 6;
      g.loft([on(k, t, y0, b + 0.1), on(k, t, y1, b + 0.1)], [0.045, 0.045], 4, TIMBER_DARK, false);
    }
    for (const s of [0, 0.5, 1]) g.loft([on(k, -w, y0 + (y1 - y0) * s, b + 0.1), on(k, w, y0 + (y1 - y0) * s, b + 0.1)], [0.05, 0.05], 4, TIMBER_DARK, false);
    if (!n) continue;
    const r = b + 0.62;
    for (const [y, q] of [[0.32, 0.045], [0.62, 0.06]]) g.loft([on(k, -r - 0.25, f.y0 + y, r), on(k, r + 0.25, f.y0 + y, r)], [q, q], 5, TIMBER, true);
    for (let i = 0; i <= 6; i++) g.loft([on(k, -r + (2 * r * i) / 6, f.y0 - 0.05, r), on(k, -r + (2 * r * i) / 6, f.y0 + 0.66, r)], [0.05, 0.05], 4, TIMBER, false);
  }
  if (n) g.extrudeLoop(roundedLoop(-b - 0.75, b + 0.75, -b - 0.75, b + 0.75, 0.2, 2), f.y0 - 0.14, f.y0, TIMBER_DARK, true, true);
}

/** @param {GeoAcc} g @param {import('./kuroshio/pagoda.js').PagodaData} data */
function yard(g, data) {
  const { n, step, y } = data.floor;
  const H = YARD.half;
  // Raked in rings round the terrace: each quad of the lattice in eight strips.
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const [h00, h10, h01, h11] = [y[j * n + i], y[j * n + i + 1], y[(j + 1) * n + i], y[(j + 1) * n + i + 1]];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        const p = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {V3} */ ([-H + (i + u) * step, (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v + 0.07, -H + (j + v) * step]);
        const m = p((a + 0.5) / 3, (b + 0.5) / 3);
        const tone = 0.86 + 0.1 * Math.sin(Math.hypot(m[0], m[2]) * 3.1);
        g.quad(p(a / 3, (b + 1) / 3), p((a + 1) / 3, (b + 1) / 3), p((a + 1) / 3, b / 3), p(a / 3, b / 3), GRAVEL, tone);
      }
    }
  }
  for (const w of data.walls) {
    const [c, s] = [Math.cos(w.yaw), Math.sin(w.yaw)];
    const p = (/** @type {number} */ t, /** @type {number} */ up, /** @type {number} */ d) => /** @type {V3} */ ([w.x + t * w.len * c + d * s, w.y0 + (w.y1 - w.y0) * (t + 0.5) + up, w.z - t * w.len * s + d * c]);
    // Plaster on a foot of stone, under a little roof of tiles.
    const outline = [[-0.8, 0.3, STONE], [0.42, 0.26, STONE], [0.44, 0.19, PLASTER], [1.42, 0.17, PLASTER], [1.44, 0.52, TILE], [1.56, 0.54, TILE], [1.9, 0.07, TILE]];
    for (const e of [1, -1]) for (let k = 0; k < outline.length - 1; k++) {
      const [[u0, d0], [u1, d1, hex]] = [outline[k], outline[k + 1]];
      const parts = hex === TILE ? 8 : 1;
      for (let q = 0; q < parts; q++) {
        const [t0, t1] = [-0.5 + q / parts, -0.5 + (q + 1) / parts];
        g.quad(p(e > 0 ? t0 : t1, u0, e * d0), p(e > 0 ? t1 : t0, u0, e * d0), p(e > 0 ? t1 : t0, u1, e * d1), p(e > 0 ? t0 : t1, u1, e * d1), hex, q % 2 ? 0.78 : 1.05);
      }
    }
    g.loft([p(-0.5, 1.93, 0), p(0.5, 1.93, 0)], [0.1, 0.1], 6, TILE, true);
  }
  for (const [x, h, z] of data.posts) {
    g.lathe(x, h - 0.4, z, [[0.44, 0], [0.42, 0.7], [0.3, 0.8], [0.27, 4.6], [0.34, 4.75]], 10, TIMBER);
  }
  const [a, b] = data.posts;
  const top = Math.max(a[1], b[1]) + 4.25;
  g.loft([[a[0] - 1.1, top + 0.22, a[2]], [a[0], top, a[2]], [b[0], top, b[2]], [b[0] + 1.1, top + 0.22, b[2]]], [0.22, 0.26, 0.26, 0.22], 8, TIMBER, true);
  g.loft([[a[0] - 0.2, top - 0.7, a[2]], [b[0] + 0.2, top - 0.7, b[2]]], [0.15, 0.15], 6, TIMBER_DARK, true);
}

/** @param {import('./kuroshio/pagoda.js').PagodaData} data @param {import('../render/bake.js').LightGrid | null} [grid] */
export function buildPagoda(data, grid = null) {
  const g = new GeoAcc();
  const glow = new GeoAcc();
  g.extrudeLoop(roundedLoop(-6.2, 6.2, -6.2, 6.2, 0.5, 3), -1.5, 1.12, STONE, false, false);
  g.extrudeLoop(roundedLoop(-6.4, 6.4, -6.4, 6.4, 0.55, 3), 1.08, 1.3, PLASTER, true, true);
  for (let i = 0; i < 4; i++) g.extrudeLoop(roundedLoop(-2 - i * 0.05, 2 + i * 0.05, 6, 8.05 - i * 0.5, 0.18, 2), -0.8, 0.32 * (i + 1), STONE, true, false);
  STOREYS.forEach((f, n) => {
    storey(g, glow, f, n);
    roof(g, glow, f, n < STOREYS.length - 1 ? STOREYS[n + 1].body + 0.5 : 0.35);
  });
  // The mast: a bowl, a lotus, nine rings, a flame of bronze and its two jewels.
  const y = STOREYS[4].yTop;
  g.lathe(0, y - 0.25, 0, [[0.62, 0], [0.62, 0.42], [0.42, 0.55], [0.46, 0.8], [0.3, 1.02], [0.1, 1.12], [0.085, MAST_TOP - y - 0.4], [0.02, MAST_TOP - y]], 12, BRONZE);
  for (let i = 0; i < 9; i++) {
    const r = 0.62 - i * 0.032;
    g.lathe(0, y + 1.25 + i * 0.46, 0, [[r - 0.13, 0], [r, 0.03], [r, 0.12], [r - 0.13, 0.15], [r - 0.13, 0]], 14, BRONZE);
    for (let k = 0; k < 4; k++) g.loft([on(k, 0, y + 1.32 + i * 0.46, 0.08), on(k, 0, y + 1.32 + i * 0.46, r - 0.1)], [0.035, 0.035], 4, BRONZE, false);
  }
  for (const h of [MAST_TOP - 0.9, MAST_TOP - 0.45]) g.ellipsoid(0, h, 0, 0.2, 0.22, 0.2, 10, 6, 0xc9a24a);
  yard(g, data);
  for (const [x, h, z] of data.lamps) {
    g.lathe(x, h - 0.1, z, [[0.3, 0], [0.28, 0.16], [0.12, 0.26], [0.1, 0.62], [0.27, 0.7], [0.27, 0.76], [0.2, 0.78]], 6, STONE);
    glow.lathe(x, h + 0.68, z, [[0.17, 0], [0.2, 0.15], [0.17, 0.32]], 6, PAPER);
    g.lathe(x, h + 0.98, z, [[0.4, 0], [0.38, 0.06], [0.16, 0.2], [0.09, 0.3], [0, 0.42]], 6, STONE);
  }

  const mat = new THREE.Matrix4().makeRotationY(data.yaw).setPosition(data.x, data.y, data.z);
  const solidGeo = grid ? bakeGeometry(g.build(mat, false), grid) : g.build(mat, true);
  const group = new THREE.Group();
  group.name = 'hanamachi-pagoda';
  const solid = new THREE.Mesh(solidGeo, psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide }));
  solid.name = 'pagoda-solid';
  const shine = new THREE.Mesh(glow.build(mat, false), psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide }));
  shine.name = 'pagoda-glow';
  group.add(solid, shine);
  return { group, triangles: (g.pos.length + glow.pos.length) / 9 };
}
