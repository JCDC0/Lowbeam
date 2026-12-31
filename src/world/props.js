/**
 * Street lamps and the town. Lamps are one mesh; the buildings are merged per 320 m cell (a
 * draw call per material each) so the far ones can be hidden. Only the road face and the first
 * 6 m of each side get relief detail; the back stays flat. Every building stays within its
 * footprint plus 0.6 m below 4.5 m and 1.4 m above it.
 */

import * as THREE from 'three';
import { MeshBuilder, packNormals } from '../render/builder.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { homeAtlas } from '../render/home-atlas.js';
import { playAt } from './buildings.js';
import { addHome } from './build-homes.js';
import { isHome } from './homes.js';
import { SHOP_SIGN_ATLAS, awningTexture, metalTexture, parkingTexture, shopSignAtlas, shopfrontAtlas, shutterTexture, signAtlas, windowTextures } from '../render/textures.js';
import { edgeNormal, insetArc, insetRing, makePlan, planCenter, ringMiters, scalePlan } from './building-plans.js';
import { makeRng } from '../core/rng.js';
import { LAMP_HEIGHT, LAMP_REACH, SIGN_COLORS } from './scatter.js';
import * as layout from './layout.js';
import { bentTube, boltRing, loftRings, taperedPost } from './fittings.js';
import {
  BASE_HEIGHT,
  FRONT_SPECS,
  LEDGE_HEIGHT,
  LEDGE_OUT,
  MAX_FRONT_OUT,
  PLINTH_HEIGHT,
  PLINTH_OUT,
  SLAB_SHADE,
  extendedShopfrontUv,
  planBaseProps,
  selectGroundFront,
} from './ground-floors.js';

const { cityStyle } = layout;
const KUROSHIO = Boolean(/** @type {any} */ (layout).FENCED);

/** @typedef {import('./scatter.js').Lamp} Lamp */
/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {[number, number, number]} V3 */
/** @typedef {[number, number]} V2 */

/** Meters per facade texture tile (8 bays of 3 m). */
const FACADE = 24;
/** Side-wall relief depth from the road face, meters. */
const SIDE_DETAIL = 6;
/** Height of a town building's ground floor, meters. */
const GROUND_FLOOR = 4.2;
/** Weights of a shop front, a shutter, a garage door and a lobby. */
const GROUND_DOWNTOWN = [35, 25, 10, 30];
const GROUND_ELSEWHERE = [45, 30, 15, 10];
/** Maximum triangle counts from the P6-3 brief; for what people live in (P33-1) with everything that is only drawn near by. */
export const BUILDING_TRIS = {
  tower: 2600,
  block: 2280,
  apartment: 4200,
  shop: 350,
  walkup: 1500,
  house: 500,
  townhouse: 500,
  machiya: 550,
  warehouse: 300,
  garage: 700,
  factory: 300,
  konbini: 200,
  rooftop: 200,
  garden: 900,
  store: 400,
  yard: 1400,
};

const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _v = new THREE.Vector3();

const SHOP_TILES = [0, 1, 2, 3, 0, 2];
/** @param {number} seed @param {number} u0 @param {number} u1 */
function shopfrontUv(seed, u0, u1) {
  const k = SHOP_TILES[((seed | 0) >>> 0) % 6];
  return KUROSHIO ? extendedShopfrontUv(k, u0, u1) : [u0, (3 - k) / 4 + 0.002, u1, (4 - k) / 4 - 0.002];
}

/** @param {number} i @param {number} [span] */
function signUv(i, span = 1) {
  const du = 0.5 / 512;
  const dv = 0.5 / 256;
  return [i / 8 + du, dv, (i + span) / 8 - du, 1 - dv];
}

/** @param {number} row */
function shopSignUv(row) {
  const { w, h, pad, tileW, tileH, slot } = SHOP_SIGN_ATLAS;
  const y0 = row * slot + pad;
  return [(pad + 0.5) / w, 1 - (y0 + tileH - 0.5) / h, (pad + tileW - 0.5) / w, 1 - (y0 + 0.5) / h];
}

/**
 * Scales a linear RGB color while clamping channels to `[0, 1]`.
 * @param {number | THREE.Color} base @param {number} k
 * @returns {[number, number, number]}
 */
function shadeRgb(base, k) {
  _c.set(base);
  return [
    Math.min(1, Math.max(0, _c.r * k)),
    Math.min(1, Math.max(0, _c.g * k)),
    Math.min(1, Math.max(0, _c.b * k)),
  ];
}

/**
 * Pushes a quad directly with explicit per-vertex linear RGB colors.
 * @param {MeshBuilder} b @param {string} key
 * @param {V3} a @param {V3} bb @param {V3} c @param {V3} d
 * @param {[number, number, number]} ca @param {[number, number, number]} cb
 * @param {[number, number, number]} cc @param {[number, number, number]} cd
 * @param {number[]} [uv]
 */
function vquad(b, key, a, bb, c, d, ca, cb, cc, cd, uv) {
  const u = uv || [0, 0, 1, 1];
  const part = b.part(key);
  const m = b.matrix.elements;
  /** @param {V3} p @param {[number, number, number]} col @param {number} pu @param {number} pv */
  const vert = (p, col, pu, pv) => {
    part.pos.push(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]);
    part.col.push(col[0], col[1], col[2]);
    part.uv.push(pu, pv);
  };
  vert(a, ca, u[0], u[1]);
  vert(bb, cb, u[2], u[1]);
  vert(c, cc, u[2], u[3]);
  vert(a, ca, u[0], u[1]);
  vert(c, cc, u[2], u[3]);
  vert(d, cd, u[0], u[3]);
}

/**
 * Draws a vertical wall segment from `(x0, z0)` to `(x1, z1)`, `y0..y1`, with baked ambient shade:
 * 25 % darker across the lowest 1.5 m, 25 % darker directly under an overhang, or 15 % lighter
 * along top edges.
 * @param {MeshBuilder} b @param {string} key
 * @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1
 * @param {number} y0 @param {number} y1
 * @param {number[]} uv
 * @param {number | THREE.Color} base
 * @param {{ groundShade?: boolean, underShade?: boolean, topLight?: boolean }} [opts]
 */
function shadedWall(b, key, x0, z0, x1, z1, y0, y1, uv, base, opts = {}) {
  const { groundShade = y0 < 0.2, underShade = false, topLight = false } = opts;
  const h = y1 - y0;
  if (h <= 0.01) return;
  const mid = shadeRgb(base, 1);
  const dark = shadeRgb(base, 0.75);
  const hi = shadeRgb(base, 1.15);
  const u0 = uv[0];
  const v0 = uv[1];
  const u1 = uv[2];
  const v1 = uv[3];
  const vAt = (/** @type {number} */ y) => v0 + ((y - y0) / h) * (v1 - v0);

  /** @type {number[]} */
  const stops = [y0];
  if (groundShade && y0 < 1.5 && y1 > 1.5 + 0.15) stops.push(1.5);
  const topBand = topLight || underShade ? Math.min(1.2, h * 0.35) : 0;
  if (topBand > 0.15 && y1 - topBand > stops[stops.length - 1] + 0.15) stops.push(y1 - topBand);
  stops.push(y1);

  /** @param {number} y */
  const colorAt = (y) => {
    if (y === y0 && groundShade && y0 < 1.5) return dark;
    if (y === y1 && underShade) return dark;
    if (y === y1 && topLight) return hi;
    return mid;
  };

  for (let i = 0; i < stops.length - 1; i++) {
    const ya = stops[i];
    const yb = stops[i + 1];
    const ca = colorAt(ya);
    const cb = colorAt(yb);
    vquad(b, key, [x0, ya, z0], [x1, ya, z1], [x1, yb, z1], [x0, yb, z0], ca, ca, cb, cb, [u0, vAt(ya), u1, vAt(yb)]);
  }
}

/**
 * Emits only the requested faces of an axis-aligned box, with darkened underside by default.
 * @param {MeshBuilder} b @param {string} key
 * @param {number} x @param {number} y @param {number} z
 * @param {number} sx @param {number} sy @param {number} sz
 * @param {{ front?: boolean, back?: boolean, left?: boolean, right?: boolean, top?: boolean, bottom?: boolean, base?: number | THREE.Color, topK?: number, bottomK?: number, sideK?: number }} [opts]
 */
function boxFaces(b, key, x, y, z, sx, sy, sz, opts = {}) {
  const {
    front = true, back = true, left = true, right = true, top = true, bottom = true,
    base = b.color, topK = 1.08, bottomK = 0.72, sideK = 1.0,
  } = opts;
  const x0 = x - sx / 2;
  const x1 = x + sx / 2;
  const y0 = y - sy / 2;
  const y1 = y + sy / 2;
  const z0 = z - sz / 2;
  const z1 = z + sz / 2;
  const cs = shadeRgb(base, sideK);
  const ct = shadeRgb(base, topK);
  const cb = shadeRgb(base, bottomK);
  if (front) vquad(b, key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cs, cs, cs, cs);
  if (back) vquad(b, key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], cs, cs, cs, cs);
  if (right) vquad(b, key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], cs, cs, cs, cs);
  if (left) vquad(b, key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], cs, cs, cs, cs);
  if (top) vquad(b, key, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], ct, ct, ct, ct);
  if (bottom) vquad(b, key, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], cb, cb, cb, cb);
}

/**
 * Adds a horizontal projecting ledge band on a wall with darkened underside.
 * @param {MeshBuilder} b @param {string} key @param {number} x0 @param {number} x1
 * @param {number} y @param {number} thick @param {number} zWall @param {number} depth @param {number} base
 */
function frontLedge(b, key, x0, x1, y, thick, zWall, depth, base) {
  const y0 = y - thick / 2;
  const y1 = y + thick / 2;
  const z1 = zWall + depth;
  const cs = shadeRgb(base, 1.0);
  const ct = shadeRgb(base, 1.12);
  const cb = shadeRgb(base, 0.7);
  vquad(b, key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cs, cs, cs, cs);
  vquad(b, key, [x0, y1, z1], [x1, y1, z1], [x1, y1, zWall], [x0, y1, zWall], ct, ct, ct, ct);
  vquad(b, key, [x0, y0, zWall], [x1, y0, zWall], [x1, y0, z1], [x0, y0, z1], cb, cb, cb, cb);
}

/**
 * Adds a horizontal projecting ledge along a side wall (`side = 1` for +X, `-1` for -X).
 * @param {MeshBuilder} b @param {string} key @param {number} xWall @param {number} side
 * @param {number} z0 @param {number} z1 @param {number} y @param {number} thick @param {number} depth @param {number} base
 * @param {boolean} [includeTop]
 */
function sideLedge(b, key, xWall, side, z0, z1, y, thick, depth, base, includeTop = false) {
  const y0 = y - thick / 2;
  const y1 = y + thick / 2;
  const xo = xWall + side * depth;
  const cs = shadeRgb(base, 1.0);
  const ct = shadeRgb(base, 1.12);
  const cb = shadeRgb(base, 0.7);
  if (side > 0) {
    vquad(b, key, [xo, y0, z1], [xo, y0, z0], [xo, y1, z0], [xo, y1, z1], cs, cs, cs, cs);
    vquad(b, key, [xWall, y0, z1], [xo, y0, z1], [xo, y0, z0], [xWall, y0, z0], cb, cb, cb, cb);
    if (includeTop) vquad(b, key, [xo, y1, z1], [xWall, y1, z1], [xWall, y1, z0], [xo, y1, z0], ct, ct, ct, ct);
  } else {
    vquad(b, key, [xo, y0, z0], [xo, y0, z1], [xo, y1, z1], [xo, y1, z0], cs, cs, cs, cs);
    vquad(b, key, [xo, y0, z1], [xWall, y0, z1], [xWall, y0, z0], [xo, y0, z0], cb, cb, cb, cb);
    if (includeTop) vquad(b, key, [xWall, y1, z1], [xo, y1, z1], [xo, y1, z0], [xWall, y1, z0], ct, ct, ct, ct);
  }
}

/**
 * Adds a vertical pier or rib on a front or side wall (3 visible faces = 6 tris).
 * @param {MeshBuilder} b @param {string} key @param {number} cx @param {number} zWall @param {number} w @param {number} depth @param {number} y0 @param {number} y1 @param {number} base
 */
function frontPier(b, key, cx, zWall, w, depth, y0, y1, base) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z1 = zWall + depth;
  const lo = shadeRgb(base, y0 < 0.2 ? 0.75 : 1.0);
  const mid = shadeRgb(base, 1.0);
  const hi = shadeRgb(base, 1.12);
  vquad(b, key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], lo, lo, hi, hi);
  vquad(b, key, [x1, y0, z1], [x1, y0, zWall], [x1, y1, zWall], [x1, y1, z1], lo, lo, mid, mid);
  vquad(b, key, [x0, y0, zWall], [x0, y0, z1], [x0, y1, z1], [x0, y1, zWall], lo, lo, mid, mid);
}

/**
 * Adds a vertical pier or rib on a side wall (`side = 1` for +X, `-1` for -X).
 * @param {MeshBuilder} b @param {string} key @param {number} xWall @param {number} side @param {number} cz @param {number} w @param {number} depth @param {number} y0 @param {number} y1 @param {number} base
 */
function sidePier(b, key, xWall, side, cz, w, depth, y0, y1, base) {
  const z0 = cz - w / 2;
  const z1 = cz + w / 2;
  const xo = xWall + side * depth;
  const lo = shadeRgb(base, y0 < 0.2 ? 0.75 : 1.0);
  const mid = shadeRgb(base, 1.0);
  const hi = shadeRgb(base, 1.12);
  if (side > 0) {
    vquad(b, key, [xo, y0, z1], [xo, y0, z0], [xo, y1, z0], [xo, y1, z1], lo, lo, hi, hi);
    vquad(b, key, [xWall, y0, z1], [xo, y0, z1], [xo, y1, z1], [xWall, y1, z1], lo, lo, mid, mid);
    vquad(b, key, [xo, y0, z0], [xWall, y0, z0], [xWall, y1, z0], [xo, y1, z0], lo, lo, mid, mid);
  } else {
    vquad(b, key, [xo, y0, z0], [xo, y0, z1], [xo, y1, z1], [xo, y1, z0], lo, lo, hi, hi);
    vquad(b, key, [xo, y0, z1], [xWall, y0, z1], [xWall, y1, z1], [xo, y1, z1], lo, lo, mid, mid);
    vquad(b, key, [xWall, y0, z0], [xo, y0, z0], [xo, y1, z0], [xWall, y1, z0], lo, lo, mid, mid);
  }
}

/**
 * Street lamps.
 * @param {Lamp[]} lamps
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildLamps(lamps, grid) {
  const b = new MeshBuilder();
  const STEEL = 0x6c7076;
  const DARK = 0x454a50;
  const DOWNTOWN_STEEL = 0x808790;
  const BELL = 0x363e3a;
  /** @param {number} reach @param {number} h @param {number} k */
  const bendPts = (reach, h, k) => {
    const y0 = h - 0.92;
    const y1 = h - 0.095 * k;
    const z1 = Math.max(0.2, reach - 0.24 * k);
    /** @type {V3[]} */
    const pts = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const s = 1 - t;
      pts.push([0, s * s * y0 + 2 * s * t * y1 + t * t * y1, 2 * s * t * (z1 * 0.06) + t * t * z1]);
    }
    return pts;
  };
  /** @param {number} reach @param {number} h @param {number} k @param {number | THREE.Color} tint @param {boolean} withRibs */
  const dropHead = (reach, h, k, tint, withRibs) => {
    const yRim = h - 0.205 * k;
    const yLens = h - 0.195 * k;
    const ySo = h - 0.185 * k;
    /** @param {number} z @param {number} hw @param {number} hh @returns {V3[]} */
    const sec = (z, hw, hh) => [
      [hw * 0.56, ySo + hh, z],
      [-hw * 0.56, ySo + hh, z],
      [-hw, ySo + hh * 0.28, z],
      [-hw * 0.72, yRim, z],
      [hw * 0.72, yRim, z],
      [hw, ySo + hh * 0.28, z],
    ];
    const rings = [
      sec(reach - 0.43 * k, 0.095 * k, 0.085 * k),
      sec(reach - 0.06 * k, 0.17 * k, 0.12 * k),
      sec(reach + 0.43 * k, 0.068 * k, 0.052 * k),
    ];
    loftRings(b, 'pole', rings, { capStart: true, capEnd: true });
    if (withRibs) {
      b.setColor(DARK);
      for (const rx of [-0.045 * k, 0.045 * k]) {
        const y0 = ySo + 0.115 * k;
        b.tri('pole', [rx, y0, reach - 0.28 * k], [rx, y0 + 0.032 * k, reach - 0.06 * k], [rx, y0 - 0.04 * k, reach + 0.22 * k]);
      }
      const rx = 0;
      b.tri('pole', [rx, ySo + 0.12 * k, reach - 0.26 * k], [rx, ySo + 0.042 * k, reach - 0.05 * k], [rx, ySo - 0.035 * k, reach + 0.24 * k]);
    }
    const w = 0.125 * k;
    const l = 0.34 * k;
    b.setColor(tint);
    b.quad('lens', [-w, yLens, reach - l], [w, yLens, reach - l], [w, yLens, reach + l], [-w, yLens, reach + l]);
  };
  /** @param {number} reach @param {number} h @param {number} k @param {number | THREE.Color} tint @param {'plain' | 'downtown' | 'old' | 'port'} style */
  const drawArm = (reach, h, k, tint, style) => {
    if (style === 'downtown') {
      b.setColor(DOWNTOWN_STEEL);
      const pts = bendPts(reach, h, k);
      for (const sx of [-0.052 * k, 0.052 * k]) {
        const shifted = /** @type {V3[]} */ (pts.map((p) => [p[0] + sx, p[1], p[2]]));
        bentTube(b, 'pole', shifted, [0.032, 0.03, 0.028, 0.026, 0.024, 0.022], 3);
      }
      dropHead(reach, h, k, tint, false);
      return;
    }
    if (style === 'old') {
      b.setColor(DARK);
      const topY = h + 0.22 * k;
      const pts = /** @type {V3[]} */ ([
        [0, h - 0.55, 0],
        [0, h - 0.18, reach * 0.12],
        [0, topY, reach * 0.34],
        [0, topY + 0.03, reach * 0.62],
        [0, topY, reach * 0.85],
        [0, topY - 0.06, reach],
      ]);
      bentTube(b, 'pole', pts, [0.044, 0.04, 0.036, 0.034, 0.032, 0.028], 4);
      bentTube(b, 'pole', [[0, h - 0.72, 0], [0, h - 0.25, reach * 0.38], [0, topY - 0.03, reach * 0.66]], 0.02, 3);
      bentTube(b, 'pole', [[0, topY - 0.06, reach], [0, h + 0.07 * k, reach]], 0.016, 3);
      b.setColor(BELL);
      const rim = (y, r) => /** @type {V3[]} */ (Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return [Math.cos(a) * r, y, reach + Math.sin(a) * r];
      }));
      loftRings(b, 'pole', [rim(h + 0.07 * k, 0.055 * k), rim(h - 0.05 * k, 0.175 * k), rim(h - 0.205 * k, 0.25 * k)], { capStart: true });
      const lr = 0.23 * k;
      const ly = h - 0.195 * k;
      const lpts = /** @type {V3[]} */ (Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return [Math.cos(a) * lr, ly, reach + Math.sin(a) * lr];
      }));
      b.setColor(tint);
      for (let i = 1; i < 5; i++) b.tri('lens', lpts[0], lpts[i], lpts[i + 1]);
      return;
    }
    if (style === 'port') {
      b.setColor(STEEL);
      bentTube(b, 'pole', bendPts(reach, h, k), [0.078, 0.072, 0.065, 0.06, 0.054, 0.048], 4);
      taperedPost(b, 'pole', 0, h - 0.35, 0, h + 0.55, 0.06, 0, 4);
      dropHead(reach, h, k, tint, false);
      b.setColor(DARK);
      const cw = 0.23 * k;
      const cl = 0.48 * k;
      const cy = h - 0.14 * k;
      const z0 = reach - cl;
      const z1 = reach + cl;
      bentTube(b, 'pole', [[-cw, cy, z0], [cw, cy, z0], [cw, cy, z1], [-cw, cy, z1], [-cw, cy, z0]], 0.014, 3);
      return;
    }
    b.setColor(STEEL);
    bentTube(b, 'pole', bendPts(reach, h, k), [0.075, 0.068, 0.062, 0.056, 0.05, 0.044], 6);
    dropHead(reach, h, k, tint, true);
  };
  const lensTint = (c) => {
    if (!c || c[0] > c[1] * 1.6) return 0xffb24c;
    const m = Math.max(c[0], c[1], c[2], 1e-4);
    return _c.setRGB(c[0] / m, c[1] / m, c[2] / m);
  };
  for (const l of lamps) {
    const H = l.h ?? LAMP_HEIGHT;
    const reach = Math.hypot(l.hx - l.x, l.hz - l.z) || LAMP_REACH;
    const tint = l.dark ? 0x23231f : lensTint(l.c);
    const cs = cityStyle(l.x, l.z);
    const style = cs === 'downtown' || cs === 'hanbit' ? 'downtown' : cs === 'ryumon' ? 'old' : cs === 'port' ? 'port' : 'plain';
    const postTop = style === 'old' ? H - 0.52 : H - 0.9;
    b.push(l.x, l.y, l.z, l.yaw);
    b.setColor(DARK);
    taperedPost(b, 'pole', 0, 0, 0, 0.045, 0.22, 0.21, 6, { capTop: true });
    boltRing(b, 'pole', 0, 0.045, 0, 0.165, 4, 0.022, 0.024, 6, { cap: true });
    b.setColor(style === 'downtown' ? DOWNTOWN_STEEL : STEEL);
    taperedPost(b, 'pole', 0, 0.045, 0, postTop, 0.13, 0.075, 8);
    b.setColor(DARK);
    b.box('pole', 0, 0.9, 0.118, 0.095, 0.24, 0.02, { top: true, bottom: true });
    if (style === 'downtown') {
      b.setColor(tint);
      b.quad('lens', [-0.022, 1.8, 0.112], [0.022, 1.8, 0.112], [0.022, postTop - 0.25, 0.088], [-0.022, postTop - 0.25, 0.088]);
    }
    drawArm(reach, H, 1, tint, style);
    b.pop();
    if (l.back) {
      b.push(l.x, l.y, l.z, l.yaw + Math.PI);
      const backH = l.back.hy - l.y;
      drawArm(l.back.reach, backH, l.back.reach < LAMP_REACH ? 0.7 : 1, tint, style);
      b.pop();
    }
  }
  const mesh = b.mesh({
    pole: psxLambert({ color: 0xffffff, vertexColors: true, baked: true, skin: 'metal' }),
    lens: psxBasic({ color: 0xffffff, vertexColors: true, lit: true }),
  });
  bakeGeometry(mesh.geometry, grid);
  mesh.name = 'lamps';
  return mesh;
}

const WALL_TINTS = [0xd8d2c4, 0xc9cdd2, 0xbfb4a2, 0xd6cbb8, 0xa9b0b6, 0xe2ddd2, 0xb8a990];
const METAL_TINTS = [0xc4cacd, 0xa9b4b8, 0x8fa3a8, 0xb8b0a0, 0x9ca88f, 0x7f97b0];
const AWNING_TINTS = [0xc0281e, 0x1f7a3e, 0x1d4fa6, 0xd8781e, 0x6a3a22, 0x2a2c30];
const SHOP_TINTS = [0xfff4e0, 0xe6f2ff, 0xffe8d8, 0xf4ffe8];
const TILE_LO = new THREE.Color(0xb5a48e);
const TILE_HI = new THREE.Color(0x8d9a94);
const _tile = new THREE.Color();
const TOWN_CELL = 320;
/** What is only seen from near by, window frames, gutters, washing and the plots, lies in squares of its own and is drawn up to here (from a square's middle), meters. */
const FINE_CELL = 160;
const FINE_FAR = 280;
export const GF_FAR = 190;

/** @param {ReturnType<typeof makeRng>} rng */
const tileTint = (rng) => _tile.lerpColors(TILE_LO, TILE_HI, rng.next()).getHex();

/**
 * Builds the town merged per 320 m cell, and the fine things of its houses per 160 m.
 * @param {Building[]} buildings
 * @param {import('../render/bake.js').LightGrid} grid
 * @returns {THREE.Group} its `userData`: `plots`, the group of the fine things, and `chunks`, the squares of both
 */
export function buildTown(buildings, grid) {
  /** @type {Map<string, { b: MeshBuilder, x: number, z: number, n: number }>} */
  const cells = new Map();
  /** @type {typeof cells} */
  const fine = new Map();
  /** @type {typeof cells} */
  const gfFine = new Map();
  /** @param {typeof cells} map @param {number} size @param {Building} bd */
  const cellOf = (map, size, bd) => {
    const key = `${Math.floor(bd.x / size)},${Math.floor(bd.z / size)}`;
    let cell = map.get(key);
    if (!cell) map.set(key, (cell = { b: new MeshBuilder(), x: 0, z: 0, n: 0 }));
    cell.x += bd.x;
    cell.z += bd.z;
    cell.n++;
    return cell.b;
  };
  for (const bd of buildings) {
    const b = cellOf(cells, TOWN_CELL, bd);
    const hasFine = isHome(bd) || bd.kind === 'tower' || bd.kind === 'block' || bd.kind === 'apartment';
    const hasGf = KUROSHIO && (bd.kind === 'tower' || bd.kind === 'block' || bd.kind === 'apartment' || bd.kind === 'shop');
    addBuilding(b, bd, hasFine ? cellOf(fine, FINE_CELL, bd) : b, hasGf ? cellOf(gfFine, FINE_CELL, bd) : b);
  }
  const front = (/** @type {import('../render/textures.js').Front} */ kind) => {
    const t = windowTextures(kind);
    return psxLambert({ map: t.map, emissiveMap: t.emissive, emissive: 0xffffff, vertexColors: true, baked: true });
  };
  const signTex = signAtlas(SIGN_COLORS);
  const shopSignTex = shopSignAtlas();
  const homes = homeAtlas();
  const mats = {
    wall: front('wall'),
    wallBand: front('wallBand'),
    wallTile: front('wallTile'),
    wallFlat: front('wallFlat'),
    home: psxLambert({ map: homes.map, emissiveMap: homes.emissive, emissive: 0xffffff, vertexColors: true, baked: true }),
    roof: psxLambert({ vertexColors: true, baked: true }),
    metal: psxLambert({ map: metalTexture(), vertexColors: true, baked: true }),
    shutter: psxLambert({ map: shutterTexture(), vertexColors: true, baked: true }),
    shop: psxBasic({ color: 0xe8f4ff, lit: true }),
    band: psxBasic({ vertexColors: true }),
    sign: psxLambert({ map: signTex, emissiveMap: signTex, emissive: 0xb0b0b0, baked: true }),
    shopfront: psxBasic({ map: shopfrontAtlas(KUROSHIO), vertexColors: true }),
    shopsign: psxLambert({ map: shopSignTex, emissiveMap: shopSignTex, emissive: 0xb0b0b0, baked: true }),
    awning: psxLambert({ map: awningTexture(), vertexColors: true, baked: true, side: THREE.DoubleSide }),
    lot: psxLambert({ map: parkingTexture(), baked: true }),
  };
  const group = new THREE.Group();
  group.name = 'town';
  const plots = new THREE.Group();
  plots.name = 'plots';
  group.userData.plots = plots;
  /** @type {{ mesh: THREE.Mesh, x: number, z: number, far?: number }[]} */
  const chunks = [];
  group.userData.chunks = chunks;
  /** @type {[typeof cells, THREE.Group, number | undefined, string][]} */
  const passes = [[cells, group, undefined, 'town'], [fine, plots, FINE_FAR, 'plots']];
  if (gfFine.size) passes.push([gfFine, plots, GF_FAR, 'plots-gf']);
  for (const [list, to, far, prefix] of passes) {
    for (const [key, cell] of list) {
      const mesh = cell.b.mesh(mats);
      bakeGeometry(mesh.geometry, grid);
      packNormals(mesh.geometry);
      mesh.name = `${prefix}-${key}`;
      to.add(mesh);
      chunks.push({ mesh, x: cell.x / cell.n, z: cell.z / cell.n, ...(far ? { far } : {}) });
    }
  }
  return group;
}

/**
 * Builds one building in its local frame (centered at `(0, 0, 0)`, `+Z` toward the street)
 * for geometry inspection and tests.
 * @param {Building} bd
 * @param {{ forceFront?: import('./ground-floors.js').GroundFrontKind, forceKuroshio?: boolean, extended?: boolean, style?: string | null }} [opts]
 */
export function buildBuilding(bd, opts) {
  const b = new MeshBuilder();
  const local = { ...bd, x: 0, y: 0, z: 0, yaw: 0 };
  addBuilding(b, local, b, b, opts);
  const { geometry, keys } = b.geometry();
  return { geometry, keys, tris: geometry.attributes.position.count / 3 };
}

/**
 * Builds one building in its local frame with separate main, fine (280 m), and ground-floor fine (190 m) builders.
 * @param {Building} bd
 * @param {{ forceFront?: import('./ground-floors.js').GroundFrontKind, forceKuroshio?: boolean, extended?: boolean, style?: string | null, splitGf?: boolean }} [opts]
 */
export function buildBuildingSplit(bd, opts) {
  const main = new MeshBuilder();
  const fine = new MeshBuilder();
  const gf = opts?.splitGf ? new MeshBuilder() : fine;
  const local = { ...bd, x: 0, y: 0, z: 0, yaw: 0 };
  addBuilding(main, local, fine, gf, opts);
  const mg = main.geometry();
  const fg = fine.geometry();
  const gfg = opts?.splitGf ? gf.geometry() : new MeshBuilder().geometry();
  return {
    main: { ...mg, tris: mg.geometry.attributes.position.count / 3 },
    fine: { ...fg, tris: fg.geometry.attributes.position.count / 3 },
    gf: { ...gfg, tris: gfg.geometry.attributes.position.count / 3 },
  };
}

/**
 * Four shaded walls of a box footprint with one material.
 * @param {MeshBuilder} b @param {string} key @param {number} hw @param {number} hd @param {number} h
 * @param {(len: number, h: number) => number[]} uv @param {number} base
 * @param {{ front0?: number, all0?: number, underShade?: boolean, topLight?: boolean }} [opts]
 */
function walls(b, key, hw, hd, h, uv, base, opts = {}) {
  const { front0 = 0, all0 = 0, underShade = false, topLight = false } = opts;
  const f0 = Math.max(front0, all0);
  const f = uv(hw * 2, h);
  f[1] += f0 / FACADE;
  shadedWall(b, key, -hw, hd, hw, hd, f0, h, f, base, { groundShade: f0 < 0.2, underShade, topLight });
  const bk = uv(hw * 2, h);
  bk[1] += all0 / FACADE;
  shadedWall(b, key, hw, -hd, -hw, -hd, all0, h, bk, base, { groundShade: all0 < 0.2, underShade, topLight });
  const rt = uv(hd * 2, h);
  rt[1] += all0 / FACADE;
  shadedWall(b, key, hw, hd, hw, -hd, all0, h, rt, base, { groundShade: all0 < 0.2, underShade, topLight });
  const lt = uv(hd * 2, h);
  lt[1] += all0 / FACADE;
  shadedWall(b, key, -hw, -hd, -hw, hd, all0, h, lt, base, { groundShade: all0 < 0.2, underShade, topLight });
}

const _lean = new THREE.Matrix4();

/**
 * @param {MeshBuilder} b @param {Building} bd @param {MeshBuilder} [fine] @param {MeshBuilder} [gf]
 * @param {{ forceFront?: import('./ground-floors.js').GroundFrontKind, forceKuroshio?: boolean, extended?: boolean, style?: string | null }} [opts]
 */
function addBuilding(b, bd, fine = b, gf = fine, opts = undefined) {
  if (isHome(bd)) {
    b.push(bd.x, bd.y, bd.z, bd.yaw);
    if (fine !== b) fine.push(bd.x, bd.y, bd.z, bd.yaw);
    addHome(b, fine, bd);
    if (fine !== b) fine.pop();
    b.pop();
    return;
  }
  const rng = makeRng(bd.seed);
  const hw = bd.w / 2;
  const hd = bd.d / 2;
  const pushXform = (/** @type {MeshBuilder} */ m) => {
    m.push(bd.x, bd.y, bd.z, bd.yaw);
    if (bd.lean) m.pushMatrix(_lean.makeShear(bd.lean[0], 0, 0, 0, 0, bd.lean[1]));
  };
  const popXform = (/** @type {MeshBuilder} */ m) => {
    if (bd.lean) m.pop();
    m.pop();
  };
  pushXform(b);
  if (bd.plinth && bd.plinth > 0.05 && bd.kind !== 'parking' && bd.kind !== 'garden' && bd.kind !== 'yard') {
    boxFaces(b, 'roof', 0, -bd.plinth / 2, 0, bd.w + 0.2, bd.plinth, bd.d + 0.2, { bottom: false, base: 0x828078, topK: 1.05, sideK: 0.88 });
  }
  const kind = bd.kind;
  if (kind === 'warehouse' || kind === 'garage' || kind === 'factory') shed(b, rng, bd, hw, hd);
  else if (kind === 'konbini') konbiniBox(b, bd, hw, hd);
  else if (kind === 'shop') {
    if (gf !== b) pushXform(gf);
    shophouse(b, gf, rng, bd, hw, hd, opts);
    if (gf !== b) popXform(gf);
  } else if (kind === 'parking') parking(b, rng, bd, hw, hd);
  else if (kind === 'garden') garden(b, rng, bd, hw, hd);
  else if (kind === 'store') store(b, rng, bd, hw, hd);
  else if (kind === 'yard') yard(b, rng, bd);
  else {
    if (fine !== b) pushXform(fine);
    if (gf !== b && gf !== fine) pushXform(gf);
    office(b, fine, gf, rng, bd, hw, hd, opts);
    if (gf !== b && gf !== fine) popXform(gf);
    if (fine !== b) popXform(fine);
  }
  popXform(b);
}

/**
 * Recessed ground floor behind piers with a dark soffit, side reveals, threshold step and lintel.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng
 * @param {number} xLeft @param {number} xRight @param {number} hd
 * @param {number} setback @param {number} top @param {boolean} downtown
 * @param {number} pierBase @param {number} [pierW] @param {number} [seed]
 */
function recessedGroundFloor(b, rng, xLeft, xRight, hd, setback, top, downtown, pierBase, pierW = 0.45, seed = 0) {
  const zBack = hd - setback;
  const ix0 = xLeft + pierW;
  const ix1 = xRight - pierW;
  const lintelY0 = Math.min(3.4, top - 0.5);
  const stepH = 0.16;
  const span = ix1 - ix0;
  if (span < 0.8) {
    boxFaces(b, 'roof', (xLeft + xRight) / 2, top / 2, hd - 0.05, xRight - xLeft, top, 0.1, { back: false, bottom: false, top: false, base: pierBase });
    return;
  }
  const weights = downtown ? GROUND_DOWNTOWN : GROUND_ELSEWHERE;
  let r = rng.next() * 100;
  const pick = weights.findIndex((w) => (r -= w) < 0);

  vquad(b, 'roof', [xLeft, 0, hd], [ix0, 0, hd], [ix0, lintelY0, hd], [xLeft, lintelY0, hd], shadeRgb(pierBase, 0.75), shadeRgb(pierBase, 0.75), shadeRgb(pierBase, 1), shadeRgb(pierBase, 1));
  vquad(b, 'roof', [ix1, 0, hd], [xRight, 0, hd], [xRight, lintelY0, hd], [ix1, lintelY0, hd], shadeRgb(pierBase, 0.75), shadeRgb(pierBase, 0.75), shadeRgb(pierBase, 1), shadeRgb(pierBase, 1));
  const lDark = shadeRgb(pierBase, 0.72);
  const lTop = shadeRgb(pierBase, 1.0);
  vquad(b, 'roof', [xLeft, lintelY0, hd], [xRight, lintelY0, hd], [xRight, top, hd], [xLeft, top, hd], lDark, lDark, lTop, lTop);
  vquad(b, 'roof', [ix0, lintelY0, zBack], [ix1, lintelY0, zBack], [ix1, lintelY0, hd], [ix0, lintelY0, hd], [0.06, 0.06, 0.07], [0.06, 0.06, 0.07], [0.09, 0.09, 0.1], [0.09, 0.09, 0.1]);
  const rev = shadeRgb(pierBase, 0.65);
  vquad(b, 'roof', [ix0, stepH, hd], [ix0, stepH, zBack], [ix0, lintelY0, zBack], [ix0, lintelY0, hd], rev, rev, rev, rev);
  vquad(b, 'roof', [ix1, stepH, zBack], [ix1, stepH, hd], [ix1, lintelY0, hd], [ix1, lintelY0, zBack], rev, rev, rev, rev);
  boxFaces(b, 'roof', (ix0 + ix1) / 2, stepH / 2, (zBack + hd - 0.06) / 2, span, stepH, setback - 0.06, { back: false, bottom: false, left: false, right: false, base: 0x56544e, topK: 0.95, sideK: 0.7 });

  /** @param {string} key @param {number} ax @param {number} bx @param {number} ya @param {number} yb @param {number[]} [uv] */
  const inner = (key, ax, bx, ya, yb, uv) => vquad(b, key, [ax, ya, zBack], [bx, ya, zBack], [bx, yb, zBack], [ax, yb, zBack], shadeRgb(b.color, 0.85), shadeRgb(b.color, 0.85), shadeRgb(b.color, 0.78), shadeRgb(b.color, 0.78), uv);
  if (pick === 0) {
    b.setColor(rng.pick(SHOP_TINTS));
    inner('shopfront', ix0, ix1, stepH, lintelY0, shopfrontUv(seed, 0, span / 4));
  } else if (pick === 1) {
    b.setColor(0xb4b8bc);
    inner('shutter', ix0, ix1, stepH, lintelY0, [0, 0, Math.max(1, Math.round(span / 3)), 1]);
  } else if (pick === 2) {
    const midX = (ix0 + ix1) / 2;
    const dw = Math.min(2.4, span * 0.44);
    b.setColor(0x8a8880);
    inner('roof', ix0, midX - dw, stepH, lintelY0);
    inner('roof', midX + dw, ix1, stepH, lintelY0);
    b.setColor(0x80848a);
    inner('shutter', midX - dw, midX + dw, stepH, lintelY0, [0, 0, 1, 1]);
  } else {
    const midX = (ix0 + ix1) / 2;
    const dw = Math.min(1.2, span * 0.35);
    b.setColor(0x1c2733);
    inner('roof', ix0, midX - dw, stepH, lintelY0);
    inner('roof', midX + dw, ix1, stepH, lintelY0);
    b.setColor(0xffe6b0);
    vquad(b, 'band', [midX - dw, stepH, zBack], [midX + dw, stepH, zBack], [midX + dw, Math.min(2.9, lintelY0), zBack], [midX - dw, Math.min(2.9, lintelY0), zBack], [1, 0.9, 0.7], [1, 0.9, 0.7], [1, 0.9, 0.7], [1, 0.9, 0.7]);
    b.setColor(0x1c2733);
    if (lintelY0 > 2.9) inner('roof', midX - dw, midX + dw, 2.9, lintelY0);
  }
}

const _edgeM = new THREE.Matrix4();
const _ex = new THREE.Vector3();
const _ey = new THREE.Vector3(0, 1, 0);
const _ez = new THREE.Vector3();

/**
 * Pushes a right-handed frame anchored at `a`, with local +X toward `c`, +Y up, and +Z outward.
 * @param {MeshBuilder} m @param {V2} a @param {V2} c
 */
function pushEdge(m, a, c) {
  const dx = c[0] - a[0];
  const dz = c[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  _ex.set(tx, 0, tz);
  _ez.set(-tz, 0, tx);
  _edgeM.makeBasis(_ex, _ey, _ez).setPosition(a[0], 0, a[1]);
  m.pushMatrix(_edgeM);
  return len;
}

/**
 * Draws one non-solid ground-floor base detail part in edge-local coordinates (z = 0 wall, +z out <= 0.34 m).
 * @param {MeshBuilder} gf @param {import('./ground-floors.js').BasePropKind} kind
 * @param {number} u @param {number} w @param {number} d @param {number} baseH
 */
function drawBaseProp(gf, kind, u, w, d, baseH) {
  const z0 = 0.035;
  const zOut = Math.min(0.34, d);
  const hw = w * 0.5;
  if (kind === 'door') {
    const dh = Math.min(2.1, baseH - 1.2);
    vquad(gf, 'roof', [u - hw, PLINTH_HEIGHT, z0 + 0.01], [u + hw, PLINTH_HEIGHT, z0 + 0.01], [u + hw, PLINTH_HEIGHT + dh, z0 + 0.01], [u - hw, PLINTH_HEIGHT + dh, z0 + 0.01], shadeRgb(0x282c32, 0.85), shadeRgb(0x282c32, 0.85), shadeRgb(0x282c32, 0.9), shadeRgb(0x282c32, 0.9));
    boxFaces(gf, 'roof', u, PLINTH_HEIGHT + dh * 0.5, z0 + 0.055, w - 0.16, dh - 0.08, 0.08, { back: false, bottom: false, base: 0x5c646c });
    boxFaces(gf, 'roof', u + hw - 0.2, PLINTH_HEIGHT + 0.98, z0 + 0.12, 0.12, 0.06, 0.06, { back: false, base: 0xc2c6ca });
    boxFaces(gf, 'band', u, PLINTH_HEIGHT + dh + 0.18, z0 + 0.09, 0.34, 0.12, 0.12, { back: false, base: 0xffd896, topK: 1, sideK: 1, bottomK: 0.9 });
  } else if (kind === 'louvre') {
    const y0 = 1.65;
    const h = Math.min(1.2, baseH - y0 - 0.4);
    vquad(gf, 'roof', [u - hw, y0, z0 + 0.01], [u + hw, y0, z0 + 0.01], [u + hw, y0 + h, z0 + 0.01], [u - hw, y0 + h, z0 + 0.01], [0.06, 0.07, 0.08], [0.06, 0.07, 0.08], [0.06, 0.07, 0.08], [0.06, 0.07, 0.08]);
    for (let i = 0; i < 3; i++) {
      const sy = y0 + 0.18 + i * (h / 3.2);
      const col = shadeRgb(0x6e747c, 1.0);
      const bot = shadeRgb(0x3a3e44, 0.72);
      vquad(gf, 'roof', [u - hw + 0.06, sy + 0.08, z0 + 0.03], [u + hw - 0.06, sy + 0.08, z0 + 0.03], [u + hw - 0.06, sy, z0 + 0.14], [u - hw + 0.06, sy, z0 + 0.14], col, col, col, col);
      vquad(gf, 'roof', [u - hw + 0.06, sy, z0 + 0.14], [u + hw - 0.06, sy, z0 + 0.14], [u + hw - 0.06, sy - 0.03, z0 + 0.03], [u - hw + 0.06, sy - 0.03, z0 + 0.03], bot, bot, bot, bot);
    }
    frontLedge(gf, 'roof', u - hw - 0.04, u + hw + 0.04, y0 + h + 0.04, 0.08, z0, 0.12, 0x4c5056);
  } else if (kind === 'shutter') {
    const sh = Math.min(2.7, baseH - PLINTH_HEIGHT - 0.45);
    gf.setColor(0xa6aaae);
    vquad(gf, 'shutter', [u - hw, PLINTH_HEIGHT, z0 + 0.05], [u + hw, PLINTH_HEIGHT, z0 + 0.05], [u + hw, PLINTH_HEIGHT + sh, z0 + 0.05], [u - hw, PLINTH_HEIGHT + sh, z0 + 0.05], shadeRgb(0xa6aaae, 0.85), shadeRgb(0xa6aaae, 0.85), shadeRgb(0xa6aaae, 0.95), shadeRgb(0xa6aaae, 0.95), [0, 0, Math.max(1, Math.round(w / 3)), 1]);
    boxFaces(gf, 'roof', u, PLINTH_HEIGHT + sh + 0.11, z0 + 0.08, w + 0.14, 0.22, 0.14, { back: false, base: 0x4e5258 });
    frontPier(gf, 'roof', u - hw - 0.06, z0, 0.12, 0.11, PLINTH_HEIGHT, PLINTH_HEIGHT + sh, 0x4e5258);
    frontPier(gf, 'roof', u + hw + 0.06, z0, 0.12, 0.11, PLINTH_HEIGHT, PLINTH_HEIGHT + sh, 0x4e5258);
  } else if (kind === 'meters') {
    for (const dx of [-0.34, 0.34]) {
      boxFaces(gf, 'roof', u + dx, 1.55, z0 + 0.11, 0.46, 0.72, 0.2, { back: false, base: 0xb2b6ba });
    }
    const px = u - 0.1;
    const py1 = Math.min(3.75, baseH - 0.3);
    boxFaces(gf, 'roof', px, (PLINTH_HEIGHT + py1) * 0.5, z0 + 0.09, 0.06, py1 - PLINTH_HEIGHT, 0.06, { back: false, bottom: false, base: 0x62686e });
    boxFaces(gf, 'roof', px + 0.2, (PLINTH_HEIGHT + py1) * 0.5, z0 + 0.09, 0.06, py1 - PLINTH_HEIGHT, 0.06, { back: false, bottom: false, base: 0x72787e });
    frontLedge(gf, 'roof', u - 0.68, u + 0.68, 2.02, 0.08, z0, 0.24, 0x52565c);
  } else if (kind === 'poster') {
    const ph = Math.min(1.45, baseH - 1.7);
    boxFaces(gf, 'roof', u, 1.2 + ph * 0.5, z0 + 0.055, w, ph, 0.09, { back: false, base: 0x26282e });
    vquad(gf, 'band', [u - hw + 0.08, 1.28, z0 + 0.11], [u + hw - 0.08, 1.28, z0 + 0.11], [u + hw - 0.08, 1.2 + ph - 0.08, z0 + 0.11], [u - hw + 0.08, 1.2 + ph - 0.08, z0 + 0.11], [0.95, 0.85, 0.55], [0.95, 0.85, 0.55], [0.45, 0.85, 0.98], [0.45, 0.85, 0.98]);
  } else if (kind === 'barred') {
    const y0 = Math.min(2.45, baseH - 1.35);
    const wh = 0.85;
    vquad(gf, 'roof', [u - hw, y0, z0 + 0.015], [u + hw, y0, z0 + 0.015], [u + hw, y0 + wh, z0 + 0.015], [u - hw, y0 + wh, z0 + 0.015], [0.08, 0.11, 0.14], [0.08, 0.11, 0.14], [0.14, 0.18, 0.22], [0.14, 0.18, 0.22]);
    frontLedge(gf, 'roof', u - hw - 0.06, u + hw + 0.06, y0 - 0.03, 0.07, z0, 0.13, 0x565a60);
    frontLedge(gf, 'roof', u - hw - 0.06, u + hw + 0.06, y0 + wh + 0.03, 0.07, z0, 0.13, 0x565a60);
    for (const bx of [-hw * 0.55, 0, hw * 0.55]) {
      boxFaces(gf, 'roof', u + bx, y0 + wh * 0.5, z0 + 0.08, 0.04, wh, 0.04, { back: false, bottom: false, top: false, base: 0x383c42 });
    }
  } else if (kind === 'bikes') {
    vquad(gf, 'roof', [u - hw, PLINTH_HEIGHT, z0 + 0.015], [u + hw, PLINTH_HEIGHT, z0 + 0.015], [u + hw, PLINTH_HEIGHT + 1.05, z0 + 0.015], [u - hw, PLINTH_HEIGHT + 1.05, z0 + 0.015], [0.12, 0.13, 0.14], [0.12, 0.13, 0.14], [0.16, 0.17, 0.19], [0.16, 0.17, 0.19]);
    boxFaces(gf, 'roof', u, PLINTH_HEIGHT + 0.05, z0 + 0.19, w - 0.12, 0.08, 0.22, { back: false, bottom: false, base: 0x62666c });
    for (const rx of [-0.62, 0, 0.62]) {
      boxFaces(gf, 'roof', u + rx, PLINTH_HEIGHT + 0.42, z0 + Math.min(0.28, zOut - 0.05), 0.05, 0.66, 0.06, { back: false, base: 0x90969e });
    }
    boxFaces(gf, 'roof', u, PLINTH_HEIGHT + 0.74, z0 + Math.min(0.28, zOut - 0.05), 1.32, 0.05, 0.06, { back: false, base: 0x90969e });
  } else if (kind === 'airunit') {
    const ay = Math.min(2.3, baseH - 1.1);
    const aw = 0.82;
    const ah = 0.54;
    const ad = Math.min(0.28, zOut - z0 - 0.01);
    boxFaces(gf, 'roof', u, ay, z0 + ad * 0.5 + 0.01, aw, ah, ad, { back: false, base: 0xd0d0c8 });
    for (const bx of [-0.28, 0.28]) {
      boxFaces(gf, 'roof', u + bx, ay - ah * 0.5 - 0.04, z0 + ad * 0.5, 0.05, 0.08, ad, { back: false, base: 0x484c52 });
    }
    const fz = z0 + ad + 0.02;
    const fx = u - 0.14;
    const part = gf.part('roof');
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2;
      const a1 = ((i + 1) / 6) * Math.PI * 2;
      for (const p of [[fx, ay, fz], [fx + Math.cos(a0) * 0.19, ay + Math.sin(a0) * 0.19, fz], [fx + Math.cos(a1) * 0.19, ay + Math.sin(a1) * 0.19, fz]]) {
        _v.set(p[0], p[1], p[2]).applyMatrix4(gf.matrix);
        part.pos.push(_v.x, _v.y, _v.z);
        part.col.push(0.08, 0.09, 0.1);
        part.uv.push(0, 0);
      }
    }
  } else {
    const cd = Math.min(0.28, zOut - z0);
    boxFaces(gf, 'roof', u - 0.34, PLINTH_HEIGHT + 0.24, z0 + cd * 0.5, 0.62, 0.48, cd, { back: false, bottom: false, base: 0x9c7b50 });
    boxFaces(gf, 'roof', u + 0.32, PLINTH_HEIGHT + 0.24, z0 + cd * 0.5, 0.62, 0.48, cd, { back: false, bottom: false, base: 0x3b648c });
    boxFaces(gf, 'roof', u - 0.22, PLINTH_HEIGHT + 0.72, z0 + cd * 0.48, 0.54, 0.46, cd * 0.94, { back: false, base: 0xb28e5c });
  }
}

/**
 * Draws the 0..4.2 m Kuroshio stone plinth, darkened wall slabs, shadow ledge, and non-solid props
 * along one straight non-front edge from `a` to `c`.
 * @param {MeshBuilder} b @param {MeshBuilder} gf @param {V2} a @param {V2} c
 * @param {number} height @param {number} wallBase @param {number} seed @param {number} edgeIdx
 * @param {number} maxProps @returns {number} props emitted
 */
function drawBaseSegment(b, gf, a, c, height, wallBase, seed, edgeIdx, maxProps) {
  const len = pushEdge(b, a, c);
  if (gf !== b) pushEdge(gf, a, c);
  const plinthH = Math.min(PLINTH_HEIGHT, height * 0.3);
  const slabTop = Math.max(plinthH + 0.1, height - LEDGE_HEIGHT);
  const plinthCol = shadeRgb(0x3a3c42, 0.92);
  const plinthLo = shadeRgb(0x282a2e, 0.78);
  vquad(b, 'roof', [0, 0, PLINTH_OUT], [len, 0, PLINTH_OUT], [len, plinthH, PLINTH_OUT], [0, plinthH, PLINTH_OUT], plinthLo, plinthLo, plinthCol, plinthCol);
  vquad(b, 'roof', [0, plinthH, PLINTH_OUT], [len, plinthH, PLINTH_OUT], [len, plinthH, 0.03], [0, plinthH, 0.03], plinthCol, plinthCol, plinthCol, plinthCol);

  const panels = Math.max(1, Math.min(4, Math.round(len / 4.8)));
  const pw = len / panels;
  for (let i = 0; i < panels; i++) {
    const x0 = i * pw;
    const x1 = x0 + pw;
    const v = 0.94 + (((seed + i * 7 + edgeIdx * 3) >>> 0) % 5) * 0.025;
    const colLo = shadeRgb(wallBase, SLAB_SHADE * v * 0.94);
    const colHi = shadeRgb(wallBase, SLAB_SHADE * v * 0.72);
    vquad(b, 'roof', [x0, plinthH, 0.03], [x1, plinthH, 0.03], [x1, slabTop, 0.03], [x0, slabTop, 0.03], colLo, colLo, colHi, colHi);
  }

  const ledgeBot = shadeRgb(wallBase, SLAB_SHADE * 0.62);
  const ledgeMid = shadeRgb(0x6e6f74, 0.95);
  const ledgeTop = shadeRgb(0x8c8d92, 1.08);
  vquad(b, 'roof', [0, slabTop, LEDGE_OUT], [len, slabTop, LEDGE_OUT], [len, height, LEDGE_OUT], [0, height, LEDGE_OUT], ledgeMid, ledgeMid, ledgeTop, ledgeTop);
  vquad(b, 'roof', [0, height, LEDGE_OUT], [len, height, LEDGE_OUT], [len, height, 0], [0, height, 0], ledgeTop, ledgeTop, ledgeTop, ledgeTop);
  vquad(b, 'roof', [0, slabTop, 0.03], [len, slabTop, 0.03], [len, slabTop, LEDGE_OUT], [0, slabTop, LEDGE_OUT], ledgeBot, ledgeBot, ledgeBot, ledgeBot);

  let used = 0;
  if (height >= 3.2 && maxProps > 0) {
    const items = planBaseProps(len, seed, edgeIdx, maxProps);
    for (const item of items) {
      drawBaseProp(gf, item.kind, item.u, item.width, item.depth, height);
      used++;
    }
  }
  if (gf !== b) gf.pop();
  b.pop();
  return used;
}

/**
 * Draws one of Kuroshio's 12 recessed shopfront kinds in edge-local coordinates (`zFace = 0`, outward `+Z`).
 * Structural shell goes on `b` (always visible); interior props, canopies, awnings and blade signs go on `gf` (190 m).
 * @param {MeshBuilder} b @param {MeshBuilder} gf @param {import('./ground-floors.js').GroundFrontKind} kind
 * @param {number} len @param {number} top @param {number} wallBase @param {number} seed @param {boolean} useEx
 */
function recessedFrontEx(b, gf, kind, len, top, wallBase, seed, useEx) {
  const spec = FRONT_SPECS[kind];
  const pierW = Math.min(0.46, len * 0.12);
  const ix0 = pierW;
  const ix1 = len - pierW;
  const span = ix1 - ix0;
  const lintelY0 = Math.min(kind === 'lobby' ? 3.72 : 3.5, top - 0.55);
  const depth = spec.depth;
  const zBack = -depth;
  const stepH = 0.14;
  if (span < 0.9) {
    drawBaseSegment(b, gf, [0, 0], [len, 0], top, wallBase, seed, 99, 0);
    return;
  }
  const midX = (ix0 + ix1) * 0.5;
  const pLo = shadeRgb(wallBase, 0.56);
  const pHi = shadeRgb(wallBase, 0.78);
  vquad(b, 'roof', [0, 0, 0.04], [ix0, 0, 0.04], [ix0, lintelY0, 0.04], [0, lintelY0, 0.04], pLo, pLo, pHi, pHi);
  vquad(b, 'roof', [ix1, 0, 0.04], [len, 0, 0.04], [len, lintelY0, 0.04], [ix1, lintelY0, 0.04], pLo, pLo, pHi, pHi);
  vquad(b, 'roof', [0, lintelY0, 0.04], [len, lintelY0, 0.04], [len, top, 0.04], [0, top, 0.04], shadeRgb(wallBase, 0.68), shadeRgb(wallBase, 0.68), shadeRgb(wallBase, 0.88), shadeRgb(wallBase, 0.88));
  vquad(b, 'roof', [ix0, lintelY0, zBack], [ix1, lintelY0, zBack], [ix1, lintelY0, 0.04], [ix0, lintelY0, 0.04], [0.06, 0.06, 0.07], [0.06, 0.06, 0.07], [0.09, 0.09, 0.1], [0.09, 0.09, 0.1]);
  const rev = shadeRgb(wallBase, 0.56);
  vquad(b, 'roof', [ix0, stepH, 0.04], [ix0, stepH, zBack], [ix0, lintelY0, zBack], [ix0, lintelY0, 0.04], rev, rev, rev, rev);
  vquad(b, 'roof', [ix1, stepH, zBack], [ix1, stepH, 0.04], [ix1, lintelY0, 0.04], [ix1, lintelY0, zBack], rev, rev, rev, rev);
  boxFaces(b, 'roof', midX, stepH * 0.5, zBack * 0.5, span, stepH, depth + 0.04, { back: false, bottom: false, left: false, right: false, base: 0x52504c, topK: 0.92, sideK: 0.7 });

  const backUv = useEx ? extendedShopfrontUv(spec.tile, 0, Math.max(1, span / 4)) : shopfrontUv(spec.tile % 4, 0, Math.max(1, span / 4));
  if (kind === 'shutter') {
    vquad(b, 'shutter', [ix0, stepH, zBack], [ix1, stepH, zBack], [ix1, lintelY0, zBack], [ix0, lintelY0, zBack], shadeRgb(0x9a9ea4, 0.8), shadeRgb(0x9a9ea4, 0.8), shadeRgb(0x9a9ea4, 0.9), shadeRgb(0x9a9ea4, 0.9), [0, 0, Math.max(1, Math.round(span / 3)), 1]);
  } else {
    const tint = kind === 'carpark' ? 0.65 : 0.95;
    vquad(b, 'shopfront', [ix0, stepH, zBack], [ix1, stepH, zBack], [ix1, lintelY0, zBack], [ix0, lintelY0, zBack], shadeRgb(0xffffff, tint), shadeRgb(0xffffff, tint), shadeRgb(0xffffff, tint * 0.92), shadeRgb(0xffffff, tint * 0.92), backUv);
  }

  const outCap = Math.min(0.54, MAX_FRONT_OUT);
  const addBlade = (/** @type {number} */ bx, /** @type {number} */ col, /** @type {number} */ row) => {
    const z1 = Math.min(0.52, outCap);
    const y0 = Math.max(2.35, lintelY0 - 0.95);
    const y1 = Math.min(top - 0.08, y0 + 1.05);
    gf.setColor(col);
    gf.quad('band', [bx + 0.03, y0, z1], [bx + 0.03, y0, 0.1], [bx + 0.03, y1, 0.1], [bx + 0.03, y1, z1]);
    gf.quad('band', [bx - 0.03, y0, 0.1], [bx - 0.03, y0, z1], [bx - 0.03, y1, z1], [bx - 0.03, y1, 0.1]);
    gf.setColor(0xffffff);
    const uv = shopSignUv(row);
    gf.quad('shopsign', [bx + 0.04, y0 + 0.1, z1 - 0.02], [bx + 0.04, y0 + 0.1, 0.12], [bx + 0.04, y1 - 0.1, 0.12], [bx + 0.04, y1 - 0.1, z1 - 0.02], uv);
  };
  const addCanopy = (/** @type {number} */ col, /** @type {number} */ proj = 0.48, /** @type {boolean} */ sloped = false) => {
    const z1 = Math.min(outCap, proj);
    const cy = lintelY0 + 0.04;
    if (sloped) {
      gf.setColor(col);
      gf.quad('awning', [ix0, cy, 0.04], [ix1, cy, 0.04], [ix1, cy - 0.34, z1], [ix0, cy - 0.34, z1], [0, 0, Math.max(1, span / 2), 1]);
      gf.quad('awning', [ix0, cy - 0.34, z1], [ix1, cy - 0.34, z1], [ix1, cy - 0.56, z1], [ix0, cy - 0.56, z1], [0, 0, Math.max(1, span / 2), 0.3]);
    } else {
      boxFaces(gf, 'roof', midX, cy, 0.04 + z1 * 0.5, span + 0.4, 0.16, z1, { back: false, base: col, bottomK: 0.65 });
    }
  };

  if (kind === 'konbini') {
    const stripes = [[0x1aa04a, 0], [0xf4f4f4, 0.14], [0x2a6ad8, 0.28]];
    for (const [col, dy] of stripes) {
      vquad(gf, 'band', [ix0, lintelY0 + 0.1 + dy, 0.5], [ix1, lintelY0 + 0.1 + dy, 0.5], [ix1, lintelY0 + 0.24 + dy, 0.5], [ix0, lintelY0 + 0.24 + dy, 0.5], shadeRgb(col, 1), shadeRgb(col, 1), shadeRgb(col, 1), shadeRgb(col, 1));
    }
    addCanopy(0xdce2e6, 0.48, false);
    const rw = Math.min(2.6, span * 0.55);
    boxFaces(gf, 'roof', midX, stepH + 0.48, zBack + 0.34, rw, 0.92, 0.32, { back: false, bottom: false, base: 0xe6eaee });
    boxFaces(gf, 'band', midX, stepH + 0.72, zBack + 0.52, rw - 0.16, 0.28, 0.04, { back: false, base: 0xe8a832 });
  } else if (kind === 'ramen') {
    addCanopy(0xc0281e, 0.52, true);
    const panels = Math.min(4, Math.max(2, Math.floor(span / 1.8)));
    const nw = Math.min(1.05, (span - 0.4) / panels - 0.12);
    for (let i = 0; i < panels; i++) {
      const nx = ix0 + ((i + 0.5) / panels) * span;
      gf.setColor(0xb8241e);
      gf.quad('awning', [nx - nw * 0.5, lintelY0 - 0.85, -0.08], [nx + nw * 0.5, lintelY0 - 0.85, -0.08], [nx + nw * 0.5, lintelY0 - 0.12, -0.08], [nx - nw * 0.5, lintelY0 - 0.12, -0.08]);
    }
    gf.setColor(0xff4228);
    gf.cylinder('band', ix0 + 0.36, 2.25, 0.26, 0.18, 0.44, 6, 'y', { caps: true });
    for (let i = 0; i < Math.min(3, Math.floor(span / 2.0)); i++) {
      const sx = ix0 + 0.9 + i * 1.1;
      gf.setColor(0x6e4424);
      gf.cylinder('roof', sx, stepH + 0.36, zBack + 0.48, 0.17, 0.08, 6, 'y', { caps: true });
      gf.cylinder('roof', sx, stepH + 0.18, zBack + 0.48, 0.04, 0.34, 4, 'y', { caps: false });
    }
    addBlade(ix1 + 0.1, spec.blade, spec.signRow);
  } else if (kind === 'arcade') {
    addCanopy(0x201a38, 0.46, false);
    vquad(gf, 'band', [ix0, lintelY0 + 0.06, 0.5], [ix1, lintelY0 + 0.06, 0.5], [ix1, lintelY0 + 0.22, 0.5], [ix0, lintelY0 + 0.22, 0.5], shadeRgb(0xff2fa6, 1), shadeRgb(0x1ce8ff, 1), shadeRgb(0x1ce8ff, 1), shadeRgb(0xff2fa6, 1));
    const cabs = Math.min(4, Math.max(2, Math.floor(span / 1.5)));
    for (let i = 0; i < cabs; i++) {
      const cx = ix0 + ((i + 0.5) / cabs) * span;
      boxFaces(gf, 'roof', cx, stepH + 0.85, zBack + 0.32, 0.62, 1.65, 0.5, { back: false, bottom: false, base: 0x222038 });
      vquad(gf, 'band', [cx - 0.23, stepH + 1.0, zBack + 0.59], [cx + 0.23, stepH + 1.0, zBack + 0.59], [cx + 0.23, stepH + 1.45, zBack + 0.59], [cx - 0.23, stepH + 1.45, zBack + 0.59], shadeRgb(i % 2 ? 0x1ce8ff : 0xff2fa6, 1), shadeRgb(i % 2 ? 0x1ce8ff : 0xff2fa6, 1), shadeRgb(0xf0f8ff, 1), shadeRgb(0xf0f8ff, 1));
    }
    addBlade(ix0 - 0.1, spec.blade, spec.signRow);
  } else if (kind === 'pachinko') {
    addCanopy(0xc89a24, 0.5, false);
    frontPier(gf, 'roof', ix0 + 0.12, 0.04, 0.24, 0.24, stepH, lintelY0 + 0.18, 0xd4a428);
    frontPier(gf, 'roof', ix1 - 0.12, 0.04, 0.24, 0.24, stepH, lintelY0 + 0.18, 0xd4a428);
    const bulbs = Math.min(6, Math.max(3, Math.floor(span / 1.4)));
    for (let i = 0; i < bulbs; i++) {
      const bx = ix0 + ((i + 0.5) / bulbs) * span;
      boxFaces(gf, 'band', bx, lintelY0 + 0.18, 0.52, 0.22, 0.18, 0.08, { back: false, base: i % 2 ? 0xfff090 : 0xff5a9e, topK: 1, sideK: 1, bottomK: 1 });
    }
    addBlade(ix1 + 0.1, spec.blade, spec.signRow);
  } else if (kind === 'bank') {
    addCanopy(0xc6c0b4, 0.46, false);
    const cols = span >= 9 ? 4 : 2;
    for (let i = 0; i < cols; i++) {
      const cx = ix0 + (i / (cols - 1)) * (span - 0.6) + 0.3;
      gf.setColor(0xd8d2c6);
      gf.cylinder('roof', cx, lintelY0 * 0.5, -0.05, 0.22, lintelY0, 6, 'y', { caps: false });
    }
    boxFaces(gf, 'roof', midX, stepH + 1.25, zBack + 0.12, Math.min(2.2, span * 0.4), 2.45, 0.18, { back: false, bottom: false, base: 0x6f5129 });
    boxFaces(gf, 'roof', midX, stepH + 1.25, zBack + 0.22, 0.06, 2.45, 0.06, { back: false, bottom: false, base: 0xa68046 });
  } else if (kind === 'lobby') {
    addCanopy(0x2e3238, 0.52, false);
    const dw = Math.min(2.8, span * 0.42);
    boxFaces(gf, 'roof', midX - span * 0.14, stepH + 0.52, zBack + 0.62, dw, 1.0, 0.56, { back: false, bottom: false, base: 0x5c422c });
    vquad(gf, 'band', [midX - span * 0.14 - dw * 0.44, stepH + 0.35, zBack + 0.92], [midX - span * 0.14 + dw * 0.44, stepH + 0.35, zBack + 0.92], [midX - span * 0.14 + dw * 0.44, stepH + 0.72, zBack + 0.92], [midX - span * 0.14 - dw * 0.44, stepH + 0.72, zBack + 0.92], shadeRgb(0xffe6b2, 1), shadeRgb(0xffe6b2, 1), shadeRgb(0xfff4d6, 1), shadeRgb(0xfff4d6, 1));
    const px = ix1 - 0.55;
    gf.setColor(0x6e5e4a);
    gf.cylinder('roof', px, stepH + 0.26, zBack + 0.56, 0.24, 0.48, 6, 'y', { caps: true });
    gf.setColor(0x3a6e38);
    gf.cone('roof', px, stepH + 0.5, zBack + 0.56, 0.36, 0.95, 6);
  } else if (kind === 'carpark') {
    addCanopy(0x32363c, 0.42, false);
    const bw = Math.max(1.2, span - 0.6);
    boxFaces(gf, 'roof', ix0 + 0.22, stepH + 0.55, -0.35, 0.22, 1.05, 0.22, { back: false, bottom: false, base: 0xd8a820 });
    boxFaces(gf, 'band', ix0 + 0.22 + bw * 0.46, stepH + 0.96, -0.35, bw * 0.92, 0.11, 0.08, { back: false, base: 0xf2c51c, topK: 1, sideK: 1, bottomK: 0.9 });
    gf.setColor(0xffffff);
    const puv = shopSignUv(8);
    gf.quad('shopsign', [ix0 - 0.04, 2.2, 0.14], [ix0 + 0.6, 2.2, 0.14], [ix0 + 0.6, 2.9, 0.14], [ix0 - 0.04, 2.9, 0.14], puv);
    gf.setColor(0xdcd8c0);
    gf.cylinder('roof', ix1 - 0.14, 2.0, 0.12, 0.26, 0.08, 8, 'z', { caps: true });
  } else if (kind === 'izakaya') {
    addCanopy(0x4a2818, 0.5, true);
    boxFaces(gf, 'roof', midX, stepH + 0.48, zBack + 0.38, Math.max(1.2, span - 0.6), 0.9, 0.42, { back: false, bottom: false, base: 0x4d2f1a });
    for (let i = 0; i < 3; i++) {
      const bx = midX - 0.6 + i * 0.6;
      boxFaces(gf, 'roof', bx, stepH + 1.05, zBack + 0.42, 0.08, 0.26, 0.08, { back: false, bottom: false, base: i === 1 ? 0x2a6e3e : 0xa05a22 });
    }
    const ln = Math.min(3, Math.max(2, Math.floor(span / 2.2)));
    for (let i = 0; i < ln; i++) {
      const lx = ix0 + ((i + 0.5) / ln) * span;
      gf.setColor(i % 2 ? 0xffaa44 : 0xff4628);
      gf.cylinder('band', lx, lintelY0 - 0.55, 0.22, 0.14, 0.38, 6, 'y', { caps: true });
    }
  } else if (kind === 'showroom') {
    addCanopy(0xdce2e8, 0.48, false);
    const rad = Math.min(0.54, Math.max(0.4, depth * 0.45));
    const cz = zBack + depth * 0.5;
    gf.setColor(0xbac2ca);
    gf.cylinder('roof', midX, stepH + 0.09, cz, rad, 0.14, 10, 'y', { caps: true });
    const cw = Math.min(3.2, span * 0.55);
    const col = [0x2f6ec4, 0xc82828, 0xd8dce0][seed % 3];
    boxFaces(gf, 'roof', midX, stepH + 0.48, cz, cw, 0.48, Math.min(0.74, rad * 1.38), { back: false, base: col });
    boxFaces(gf, 'roof', midX - 0.15, stepH + 0.88, cz, cw * 0.56, 0.34, Math.min(0.6, rad * 1.12), { back: false, base: 0x1c2834 });
    vquad(gf, 'band', [midX + cw * 0.505, stepH + 0.38, cz - 0.22], [midX + cw * 0.505, stepH + 0.38, cz + 0.22], [midX + cw * 0.505, stepH + 0.52, cz + 0.22], [midX + cw * 0.505, stepH + 0.52, cz - 0.22], [1, 0.96, 0.82], [1, 0.96, 0.82], [1, 0.96, 0.82], [1, 0.96, 0.82]);
    addBlade(ix0 - 0.1, spec.blade, spec.signRow);
  } else if (kind === 'pharmacy') {
    addCanopy(0x1d7a3a, 0.52, true);
    boxFaces(gf, 'band', ix1 - 0.08, 2.55, 0.32, 0.1, 0.56, 0.18, { back: false, base: 0x22d864, topK: 1, sideK: 1, bottomK: 1 });
    boxFaces(gf, 'band', ix1 - 0.08, 2.55, 0.32, 0.1, 0.18, 0.48, { back: false, base: 0x22d864, topK: 1, sideK: 1, bottomK: 1 });
    const bn = Math.min(2, Math.max(1, Math.floor(span / 2.6)));
    for (let i = 0; i < bn; i++) {
      const bx = ix0 + 0.9 + i * 1.45;
      boxFaces(gf, 'roof', bx, stepH + 0.26, 0.16, 0.92, 0.52, 0.36, { back: false, bottom: false, base: i ? 0x3b8a62 : 0xd8b83c });
    }
    addBlade(ix0 - 0.1, spec.blade, spec.signRow);
  } else if (kind === 'gate') {
    boxFaces(gf, 'roof', midX, lintelY0 + 0.1, 0.16, span + 0.3, 0.2, 0.26, { back: false, base: 0x42464c });
    boxFaces(gf, 'roof', ix0 + 0.15, stepH + 0.45, 0.12, 0.14, 0.9, 0.14, { back: false, bottom: false, base: 0xe6b420 });
  } else {
    boxFaces(gf, 'roof', midX, lintelY0 + 0.1, 0.12, span + 0.2, 0.2, 0.2, { back: false, base: 0x4e5256 });
  }
}

/**
 * Applies Kuroshio ground floors around every edge of a plan: recessed fronts on the road side
 * and open corner sides, plinth + darkened slabs + shadow ledge + deterministic props everywhere else.
 * @param {MeshBuilder} b @param {MeshBuilder} gf @param {import('./building-plans.js').Plan} plan
 * @param {number} top @param {number} wallBase @param {number} seed @param {string | null | undefined} style
 * @param {[boolean, boolean] | undefined} sides @param {import('./ground-floors.js').GroundFrontKind | undefined} forceFront
 * @param {boolean} useEx
 */
function buildKuroshioGround(b, gf, plan, top, wallBase, seed, style, sides, forceFront, useEx) {
  const { pts, edges, round } = plan;
  const n = pts.length;
  let propBudget = 8;
  for (let i = 0; i < n; i++) {
    if (round[i]) continue;
    const a = pts[i];
    const c = pts[(i + 1) % n];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 0.25) continue;
    const edge = edges[i];
    const isCorner = (edge === 'left' && !!sides?.[0] && len >= 4.0) || (edge === 'right' && !!sides?.[1] && len >= 4.0);
    if (edge === 'front' || isCorner) {
      const faceIdx = edge === 'front' ? 0 : edge === 'left' ? 1 : 2;
      const kind = forceFront ?? selectGroundFront(seed, style, faceIdx);
      pushEdge(b, a, c);
      if (gf !== b) pushEdge(gf, a, c);
      recessedFrontEx(b, gf, kind, len, top, wallBase, seed + faceIdx * 31, useEx);
      if (gf !== b) gf.pop();
      b.pop();
    } else {
      const maxHere = len >= 4.0 ? Math.min(propBudget, len > 18 ? 3 : 2) : 0;
      propBudget -= drawBaseSegment(b, gf, a, c, top, wallBase, seed, i, maxHere);
    }
  }
  for (const arc of plan.cornerArcs) curvedGroundCorner(b, arc, top, wallBase, seed);
}

/**
 * Builds a flat rooftop. Without `opts.detailed` it stays within 200 triangles (used by shophouses
 * and tests); with `opts.detailed` it builds on the plan ring with ribbed water tank on four legs,
 * cut-corner lift house with louvre and ladder, air units on rails with round fans, bent pipes,
 * three-element antenna and billboard truss.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {number} hw @param {number} hd @param {number} y
 * @param {{ plantRoom?: boolean, mast?: boolean, detailed?: boolean, fine?: MeshBuilder, ring?: import('./building-plans.js').Plan }} [opts]
 */
export function rooftop(b, rng, hw, hd, y, opts = {}) {
  const t = Math.min(0.3, hw * 0.2, hd * 0.2);
  const p = y + 0.7;
  const ch = 0.12;
  const cTop = p + ch;
  const body = shadeRgb(0x88867e, 1);
  const dark = shadeRgb(0x88867e, 0.75);
  const cope = shadeRgb(0xa4a199, 1.08);
  const copeBot = shadeRgb(0x74726b, 0.72);
  const iw = hw - t;
  const id = hd - t;

  if (opts.detailed && opts.ring) {
    const outer = opts.ring.pts;
    const inner = insetRing(outer, t);
    const n = outer.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = outer[i];
      const c = outer[j];
      const ia = inner[i];
      const ic = inner[j];
      vquad(b, 'roof', [a[0], y, a[1]], [c[0], y, c[1]], [c[0], cTop, c[1]], [a[0], cTop, a[1]], dark, dark, cope, cope);
      vquad(b, 'roof', [ic[0], y, ic[1]], [ia[0], y, ia[1]], [ia[0], cTop, ia[1]], [ic[0], cTop, ic[1]], dark, dark, body, body);
      vquad(b, 'roof', [a[0], cTop, a[1]], [c[0], cTop, c[1]], [ic[0], cTop, ic[1]], [ia[0], cTop, ia[1]], cope, cope, cope, cope);
    }
    const fine = opts.fine ?? b;
    const ctr = planCenter(opts.ring);
    const ox = ctr[0];
    const oz = ctr[1];
    const lx = ox - hw * 0.28;
    const lz = oz - hd * 0.18;
    const tank = (/** @type {number} */ tx, /** @type {number} */ tz, /** @type {number} */ r) => {
      for (const sx of [-r * 0.62, r * 0.62]) {
        for (const sz of [-r * 0.62, r * 0.62]) {
          boxFaces(fine, 'roof', tx + sx, y + 0.48, tz + sz, 0.13, 0.96, 0.13, { top: false, bottom: false, back: false, base: 0x52565c });
        }
      }
      b.setColor(0x9ea4a8);
      b.cylinder('roof', tx, y + 1.72, tz, r, 1.52, 8, 'y', { caps: false });
      b.cone('roof', tx, y + 2.48, tz, r * 1.08, 0.52, 8);
      fine.setColor(0x6c7278);
      for (const ry of [1.18, 1.72, 2.26]) {
        fine.cylinder('roof', tx, y + ry, tz, r + 0.045, 0.06, 8, 'y', { caps: false });
      }
      const fc = shadeRgb(0x5a5e64, 1.0);
      vquad(fine, 'roof', [tx - r * 0.72, y + 0.94, tz + r * 0.72], [tx + r * 0.72, y + 0.94, tz + r * 0.72], [tx + r * 0.72, y + 0.94, tz - r * 0.72], [tx - r * 0.72, y + 0.94, tz - r * 0.72], fc, fc, fc, fc);
    };
    const liftHouse = (/** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ lw, /** @type {number} */ ld, /** @type {number} */ lh) => {
      const lhw = lw * 0.5;
      const lhd = ld * 0.5;
      const lc = Math.min(0.28, lhw * 0.25, lhd * 0.25);
      /** @type {V2[]} */
      const lp = [
        [cx - lhw, cz + lhd - lc], [cx - lhw + lc, cz + lhd], [cx + lhw - lc, cz + lhd], [cx + lhw, cz + lhd - lc],
        [cx + lhw, cz - lhd + lc], [cx + lhw - lc, cz - lhd], [cx - lhw + lc, cz - lhd], [cx - lhw, cz - lhd + lc],
      ];
      const lo = shadeRgb(0xb2aea4, 0.8);
      const hi = shadeRgb(0xbab6ac, 1.02);
      for (let i = 0; i < lp.length; i++) {
        const a = lp[i];
        const c = lp[(i + 1) % lp.length];
        vquad(b, 'roof', [a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + lh, c[1]], [a[0], y + lh, a[1]], lo, lo, hi, hi);
      }
      capRing(b, 'roof', lp, y + lh, 0x6c6e72, true, [cx, cz]);
      b.setColor(0x42362c);
      b.quad('roof', [cx - 0.38, y, cz + lhd + 0.02], [cx + 0.38, y, cz + lhd + 0.02], [cx + 0.38, y + 1.9, cz + lhd + 0.02], [cx - 0.38, y + 1.9, cz + lhd + 0.02]);
      const lvCol = shadeRgb(0x363a40, 1.0);
      const lvDark = shadeRgb(0x22262a, 0.72);
      for (let k = 0; k < 3; k++) {
        const ly = y + lh - 0.9 + k * 0.22;
        vquad(fine, 'roof', [cx + lhw + 0.03, ly, cz + 0.45], [cx + lhw + 0.03, ly, cz - 0.45], [cx + lhw + 0.09, ly + 0.12, cz - 0.45], [cx + lhw + 0.09, ly + 0.12, cz + 0.45], lvCol, lvCol, lvCol, lvCol);
        vquad(fine, 'roof', [cx + lhw + 0.03, ly, cz - 0.45], [cx + lhw + 0.03, ly, cz + 0.45], [cx + lhw + 0.09, ly + 0.12, cz + 0.45], [cx + lhw + 0.09, ly + 0.12, cz - 0.45], lvDark, lvDark, lvDark, lvDark);
      }
      const lx0 = cx - lhw - 0.12;
      for (const dz of [-0.2, 0.2]) {
        vquad(fine, 'roof', [lx0, y, cz + dz - 0.02], [lx0, y, cz + dz + 0.02], [lx0, y + lh + 0.2, cz + dz + 0.02], [lx0, y + lh + 0.2, cz + dz - 0.02], lvCol, lvCol, lvCol, lvCol);
        vquad(fine, 'roof', [lx0 + 0.015, y, cz + dz + 0.02], [lx0 + 0.015, y, cz + dz - 0.02], [lx0 + 0.015, y + lh + 0.2, cz + dz - 0.02], [lx0 + 0.015, y + lh + 0.2, cz + dz + 0.02], lvDark, lvDark, lvDark, lvDark);
      }
      for (let r = 0; r < 5; r++) {
        const ry = y + 0.38 + r * ((lh - 0.5) / 5);
        vquad(fine, 'roof', [lx0, ry, cz - 0.2], [lx0, ry, cz + 0.2], [lx0, ry + 0.04, cz + 0.2], [lx0, ry + 0.04, cz - 0.2], lvCol, lvCol, lvCol, lvCol);
        vquad(fine, 'roof', [lx0 + 0.015, ry, cz + 0.2], [lx0 + 0.015, ry, cz - 0.2], [lx0 + 0.015, ry + 0.04, cz - 0.2], [lx0 + 0.015, ry + 0.04, cz + 0.2], lvDark, lvDark, lvDark, lvDark);
      }
    };
    const acRow = (/** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ count) => {
      const span = count * 1.35;
      for (const dz of [-0.32, 0.32]) {
        boxFaces(fine, 'roof', cx, y + 0.05, cz + dz, span + 0.2, 0.1, 0.08, { bottom: false, base: 0x484c52 });
      }
      for (let i = 0; i < count; i++) {
        const ux = cx - span * 0.5 + 0.675 + i * 1.35;
        boxFaces(fine, 'roof', ux, y + 0.52, cz, 1.08, 0.84, 0.88, { bottom: false, base: 0xc4c6c2 });
        const part = fine.part('roof');
        const fy = y + 0.96;
        for (let k = 0; k < 8; k++) {
          const a0 = (k / 8) * Math.PI * 2;
          const a1 = ((k + 1) / 8) * Math.PI * 2;
          for (const pt of [[ux, fy, cz], [ux + Math.cos(a1) * 0.34, fy, cz + Math.sin(a1) * 0.34], [ux + Math.cos(a0) * 0.34, fy, cz + Math.sin(a0) * 0.34]]) {
            _v.set(pt[0], pt[1], pt[2]).applyMatrix4(fine.matrix);
            part.pos.push(_v.x, _v.y, _v.z);
            part.col.push(0.08, 0.09, 0.1);
            part.uv.push(0, 0);
          }
        }
      }
    };
    const pipes = (/** @type {number} */ sx, /** @type {number} */ sz, /** @type {number} */ edgeZ) => {
      for (const dx of [-0.22, 0.22]) {
        const px = sx + dx;
        const bendZ = edgeZ - 0.35;
        tubeSeg(fine, 'roof', [px, y + 0.28, sz], [px, y + 0.28, bendZ], 0.06, 0.06, 4, 0x6e747a, { caps: false });
        tubeSeg(fine, 'roof', [px, y + 0.28, bendZ], [px, y + 0.05, edgeZ], 0.06, 0.06, 4, 0x5c6268, { caps: false });
      }
    };
    const antenna = (/** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ ah) => {
      fine.setColor(0x6e747c);
      fine.cylinder('roof', ax, y + ah * 0.5, az, 0.045, ah, 6, 'y', { caps: false, r2: 0.025 });
      const eCol = shadeRgb(0x9ca4ac, 1.0);
      for (const [dy, len] of [[0.2, 1.0], [0.55, 0.78], [0.9, 0.55]]) {
        const ey = y + ah - dy;
        vquad(fine, 'roof', [ax - len * 0.5, ey, az], [ax + len * 0.5, ey, az], [ax + len * 0.5, ey + 0.04, az], [ax - len * 0.5, ey + 0.04, az], eCol, eCol, eCol, eCol);
        vquad(fine, 'roof', [ax + len * 0.5, ey, az - 0.015], [ax - len * 0.5, ey, az - 0.015], [ax - len * 0.5, ey + 0.04, az - 0.015], [ax + len * 0.5, ey + 0.04, az - 0.015], eCol, eCol, eCol, eCol);
      }
    };

    if (opts.plantRoom) {
      const pw = Math.min(3.4, hw * 0.85);
      const pd = Math.min(2.8, hd * 0.85);
      liftHouse(ox, oz - hd * 0.12, pw, pd, 2.7);
      if (opts.mast) {
        b.setColor(0x45484e);
        b.cylinder('roof', ox, y + 6.9, oz - hd * 0.12, 0.22, 8.2, 6, 'y', { caps: false, r2: 0.09 });
        b.setColor(0xff2a1a);
        b.box('band', ox, y + 11.2, oz - hd * 0.12, 0.56, 0.46, 0.56, { bottom: false });
        antenna(ox + pw * 0.45, oz + pd * 0.15, 3.2);
      }
      if (hw > 3.6 && hd > 3.2) tank(ox + hw * 0.42, oz - hd * 0.25, 0.9);
      if (hw > 4.2 && hd > 3.6) acRow(ox - hw * 0.35, oz + hd * 0.3, 2);
      pipes(ox + 0.6, oz - hd * 0.12 + pd * 0.5, opts.ring.bounds.z1 - t - 0.12);
      return;
    }

    if (rng.chance(1 / 8)) {
      const k = Math.min(1, (hw - 0.5) / 2);
      const w = 1.8 * k;
      const bz = opts.ring.bounds.z1 - Math.max(0.55, t + 0.3);
      const n = rng.int(0, 4);
      const topY = y + 1.5 + 3.4 * k;
      for (const sx of [-w * 0.8, w * 0.8]) {
        boxFaces(b, 'roof', ox + sx, y + 0.75, bz - 0.15, 0.15, 1.5, 0.15, { top: false, bottom: false, base: 0x55585c });
        tubeSeg(fine, 'roof', [ox + sx, y + 0.1, bz - 1.05], [ox + sx, topY - 0.35, bz - 0.08], 0.035, 0.035, 4, 0x484c52, { caps: false });
      }
      tubeSeg(fine, 'roof', [ox - w * 0.8, y + 1.8, bz - 0.12], [ox + w * 0.8, y + 1.8, bz - 0.12], 0.03, 0.03, 4, 0x484c52, { caps: false });
      tubeSeg(fine, 'roof', [ox - w * 0.8, topY - 0.45, bz - 0.12], [ox + w * 0.8, topY - 0.45, bz - 0.12], 0.03, 0.03, 4, 0x484c52, { caps: false });
      tubeSeg(fine, 'roof', [ox - w * 0.8, y + 1.5, bz - 0.12], [ox + w * 0.8, topY - 0.45, bz - 0.12], 0.025, 0.025, 4, 0x565a60, { caps: false });
      tubeSeg(fine, 'roof', [ox + w * 0.8, y + 1.5, bz - 0.12], [ox - w * 0.8, topY - 0.45, bz - 0.12], 0.025, 0.025, 4, 0x565a60, { caps: false });
      b.setColor(0xffffff);
      b.quad('sign', [ox - w, y + 1.5, bz], [ox + w, y + 1.5, bz], [ox + w, topY, bz], [ox - w, topY, bz], signUv(n, 4));
      b.setColor(0x3a3d42);
      b.quad('roof', [ox + w, y + 1.5, bz - 0.05], [ox - w, y + 1.5, bz - 0.05], [ox - w, topY, bz - 0.05], [ox + w, topY, bz - 0.05]);
      return;
    }

    const kind = rng.int(0, 2);
    if (kind === 0) {
      tank(lx, lz, 0.95);
    } else if (kind === 1) {
      liftHouse(lx, lz, Math.min(2.5, hw * 0.8), Math.min(2.2, hd * 0.8), 2.5);
    } else {
      acRow(ox, oz - hd * 0.18, hw > 4.5 ? 2 : 1);
    }
    pipes(lx, lz + 0.8, opts.ring.bounds.z1 - t - 0.12);
    antenna(ox + hw * 0.35, oz - hd * 0.25, 3.0);
    return;
  }

  vquad(b, 'roof', [-hw, y, hd], [hw, y, hd], [hw, p, hd], [-hw, p, hd], dark, dark, body, body);
  vquad(b, 'roof', [hw, y, -hd], [-hw, y, -hd], [-hw, p, -hd], [hw, p, -hd], dark, dark, body, body);
  vquad(b, 'roof', [hw, y, hd], [hw, y, -hd], [hw, p, -hd], [hw, p, hd], dark, dark, body, body);
  vquad(b, 'roof', [-hw, y, -hd], [-hw, y, hd], [-hw, p, hd], [-hw, p, -hd], dark, dark, body, body);
  vquad(b, 'roof', [iw, y, id], [-iw, y, id], [-iw, p, id], [iw, p, id], dark, dark, body, body);
  vquad(b, 'roof', [-iw, y, -id], [iw, y, -id], [iw, p, -id], [-iw, p, -id], dark, dark, body, body);
  vquad(b, 'roof', [iw, y, -id], [iw, y, id], [iw, p, id], [iw, p, -id], dark, dark, body, body);
  vquad(b, 'roof', [-iw, y, id], [-iw, y, -id], [-iw, p, -id], [-iw, p, id], dark, dark, body, body);

  vquad(b, 'roof', [-hw, p, hd], [hw, p, hd], [hw, cTop, hd], [-hw, cTop, hd], copeBot, copeBot, cope, cope);
  vquad(b, 'roof', [hw, p, -hd], [-hw, p, -hd], [-hw, cTop, -hd], [hw, cTop, -hd], copeBot, copeBot, cope, cope);
  vquad(b, 'roof', [hw, p, hd], [hw, p, -hd], [hw, cTop, -hd], [hw, cTop, hd], copeBot, copeBot, cope, cope);
  vquad(b, 'roof', [-hw, p, -hd], [-hw, p, hd], [-hw, cTop, hd], [-hw, cTop, -hd], copeBot, copeBot, cope, cope);
  vquad(b, 'roof', [-hw, cTop, hd], [hw, cTop, hd], [iw, cTop, id], [-iw, cTop, id], cope, cope, cope, cope);
  vquad(b, 'roof', [hw, cTop, -hd], [-hw, cTop, -hd], [-iw, cTop, -id], [iw, cTop, -id], cope, cope, cope, cope);
  vquad(b, 'roof', [hw, cTop, hd], [hw, cTop, -hd], [iw, cTop, -id], [iw, cTop, id], cope, cope, cope, cope);
  vquad(b, 'roof', [-hw, cTop, -hd], [-hw, cTop, hd], [-iw, cTop, id], [-iw, cTop, -id], cope, cope, cope, cope);

  if (opts.plantRoom) {
    const pw = Math.min(3.4, hw * 0.9);
    const pd = Math.min(2.8, hd * 0.9);
    const ph = 2.8;
    const pz = -hd * 0.15;
    boxFaces(b, 'roof', 0, y + ph / 2, pz, pw, ph, pd, { bottom: false, top: false, base: 0xa2a096, sideK: 0.96 });
    const o = 0.16;
    vquad(b, 'roof', [-pw / 2 - o, y + ph, pz + pd / 2 + o], [pw / 2 + o, y + ph, pz + pd / 2 + o], [pw / 2 + o, y + ph + 0.45, pz - pd / 2 - o], [-pw / 2 - o, y + ph + 0.45, pz - pd / 2 - o], shadeRgb(0x6c6e72, 1.05), shadeRgb(0x6c6e72, 1.05), shadeRgb(0x6c6e72, 1.15), shadeRgb(0x6c6e72, 1.15));
    vquad(b, 'roof', [pw / 2 + o, y + ph, pz - pd / 2 - o], [-pw / 2 - o, y + ph, pz - pd / 2 - o], [-pw / 2 - o, y + ph + 0.45, pz - pd / 2 - o], [pw / 2 + o, y + ph + 0.45, pz - pd / 2 - o], shadeRgb(0x525458, 0.8), shadeRgb(0x525458, 0.8), shadeRgb(0x525458, 0.9), shadeRgb(0x525458, 0.9));
    b.setColor(0x3a3530);
    b.quad('roof', [-0.4, y, pz + pd / 2 + 0.02], [0.4, y, pz + pd / 2 + 0.02], [0.4, y + 1.9, pz + pd / 2 + 0.02], [-0.4, y + 1.9, pz + pd / 2 + 0.02]);
    if (opts.mast) {
      b.setColor(0x45484e);
      b.cylinder('roof', 0, y + ph + 4.3, pz, 0.22, 8.2, 6, 'y', { caps: false, r2: 0.09 });
      b.setColor(0xff2a1a);
      b.box('band', 0, y + ph + 8.6, pz, 0.56, 0.46, 0.56, { bottom: false });
    }
    if (hw > 4.2 && hd > 3.6) {
      b.setColor(0x55585c);
      const tx = hw * 0.42;
      const tz = -hd * 0.32;
      boxFaces(b, 'roof', tx - 0.55, y + 0.5, tz, 0.14, 1.0, 1.0, { top: false, bottom: false, base: 0x55585c });
      boxFaces(b, 'roof', tx + 0.55, y + 0.5, tz, 0.14, 1.0, 1.0, { top: false, bottom: false, base: 0x55585c });
      b.setColor(0x9ea4a8);
      b.cylinder('roof', tx, y + 1.85, tz, 0.95, 1.7, 12, 'y', { caps: true });
    }
    return;
  }

  const x = -hw * 0.36;
  const z = -hd * 0.26;
  if (rng.chance(1 / 8)) {
    const k = Math.min(1, (hw - 0.5) / 2);
    const w = 1.8 * k;
    const bz = Math.min(hd - 0.6, hd - 0.45);
    const n = rng.int(0, 4);
    for (const sx of [-w * 0.8, w * 0.8]) boxFaces(b, 'roof', sx, y + 0.75, bz - 0.15, 0.16, 1.5, 0.16, { top: false, bottom: false, base: 0x55585c });
    b.setColor(0xffffff);
    const top = y + 1.5 + 3.4 * k;
    b.quad('sign', [-w, y + 1.5, bz], [w, y + 1.5, bz], [w, top, bz], [-w, top, bz], signUv(n, 4));
    b.setColor(0x3a3d42);
    b.quad('roof', [w, y + 1.5, bz - 0.05], [-w, y + 1.5, bz - 0.05], [-w, top, bz - 0.05], [w, top, bz - 0.05]);
    return;
  }

  const kind = rng.int(0, 2);
  if (kind === 0) {
    for (const sx of [-0.62, 0.62]) boxFaces(b, 'roof', x + sx, y + 0.55, z, 0.14, 1.1, 1.25, { top: false, bottom: false, base: 0x55585c });
    b.setColor(0x9ea4a8);
    b.cylinder('roof', x, y + 1.95, z, 1.05, 1.7, 12, 'y', { caps: true });
  } else if (kind === 1) {
    const lw = Math.min(2.5, hw * 0.85);
    const ld = Math.min(2.3, hd * 0.85);
    boxFaces(b, 'roof', x, y + 1.25, z, lw, 2.5, ld, { bottom: false, top: false, base: 0xb4b0a6 });
    const o = 0.15;
    const x0 = x - lw / 2 - o;
    const x1 = x + lw / 2 + o;
    const z0 = z - ld / 2 - o;
    const z1 = z + ld / 2 + o;
    const yf = y + 2.48;
    const yb = y + 2.95;
    vquad(b, 'roof', [x0, yf, z1], [x1, yf, z1], [x1, yb, z0], [x0, yb, z0], shadeRgb(0x6c6e72, 1.0), shadeRgb(0x6c6e72, 1.0), shadeRgb(0x6c6e72, 1.15), shadeRgb(0x6c6e72, 1.15));
    vquad(b, 'roof', [x0, yf, z0], [x1, yf, z0], [x1, yf, z1], [x0, yf, z1], shadeRgb(0x525458, 0.72), shadeRgb(0x525458, 0.72), shadeRgb(0x525458, 0.72), shadeRgb(0x525458, 0.72));
    b.setColor(0x64666a);
    b.tri('roof', [x1, yf, z1], [x1, yb, z0], [x1, yf, z0]);
    b.tri('roof', [x0, yf, z0], [x0, yb, z0], [x0, yf, z1]);
    b.setColor(0x4a3a2e);
    b.quad('roof', [x - 0.42, y, z + ld / 2 + 0.02], [x + 0.42, y, z + ld / 2 + 0.02], [x + 0.42, y + 1.95, z + ld / 2 + 0.02], [x - 0.42, y + 1.95, z + ld / 2 + 0.02]);
  } else {
    for (const sx of [x, -x]) {
      boxFaces(b, 'roof', sx, y + 0.45, z, 1.35, 0.9, 1.05, { bottom: false, base: 0xc4c6c2 });
      b.setColor(0x2a2c30);
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI * 2;
        const a1 = ((k + 1) / 6) * Math.PI * 2;
        b.tri('roof', [sx, y + 0.92, z], [sx + Math.cos(a1) * 0.4, y + 0.92, z + Math.sin(a1) * 0.4], [sx + Math.cos(a0) * 0.4, y + 0.92, z + Math.sin(a0) * 0.4]);
      }
    }
  }
}

/**
 * Fans a flat horizontal cap for a star-shaped CCW-from-above XZ ring.
 * @param {MeshBuilder} b @param {string} key @param {V2[]} pts @param {number} y @param {number | THREE.Color} base
 * @param {boolean} [up] @param {V2} [center] @param {boolean} [open]
 */
function capRing(b, key, pts, y, base, up = true, center, open = false) {
  const col = shadeRgb(base, up ? 1 : 0.72);
  let cx = 0;
  let cz = 0;
  if (center) {
    cx = center[0];
    cz = center[1];
  } else {
    for (const p of pts) {
      cx += p[0];
      cz += p[1];
    }
    cx /= pts.length;
    cz /= pts.length;
  }
  const part = b.part(key);
  /** @param {V3} p */
  const vert = (p) => {
    _v.set(p[0], p[1], p[2]).applyMatrix4(b.matrix);
    part.pos.push(_v.x, _v.y, _v.z);
    part.col.push(col[0], col[1], col[2]);
    part.uv.push(0, 0);
  };
  const count = open ? pts.length - 1 : pts.length;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % pts.length];
    if (up) {
      vert([cx, y, cz]);
      vert([a[0], y, a[1]]);
      vert([c[0], y, c[1]]);
    } else {
      vert([cx, y, cz]);
      vert([c[0], y, c[1]]);
      vert([a[0], y, a[1]]);
    }
  }
}

/**
 * Extrudes a `Plan` ring from `y0` to `y1`, leaving openings for the straight ground floor
 * and optional curved corner shopfronts.
 * @param {MeshBuilder} b @param {string} key @param {import('./building-plans.js').Plan} plan
 * @param {number} y0 @param {number} y1 @param {number} u0 @param {number} v0 @param {number} base
 * @param {{ front0?: number, all0?: number, skipRoundGround?: boolean, capTop?: boolean, topColor?: number, underShade?: boolean }} [opts]
 */
function extrudePlan(b, key, plan, y0, y1, u0, v0, base, opts = {}) {
  const { front0 = 0, all0 = 0, skipRoundGround = false, capTop = true, topColor = 0x4a4c50, underShade = false } = opts;
  const pts = plan.pts;
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % pts.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len > 1e-4) {
      const edge = plan.edges[i];
      const openGround = y0 < 0.05 && (all0 > 0 || (front0 > 0 && (edge === 'front' || (skipRoundGround && plan.round[i]))));
      const sy0 = openGround ? (all0 > 0 ? all0 : front0) : y0;
      const uv = [u0 + acc / FACADE, v0 + sy0 / FACADE, u0 + (acc + len) / FACADE, v0 + y1 / FACADE];
      shadedWall(b, key, a[0], a[1], c[0], c[1], sy0, y1, uv, base, { groundShade: sy0 < 0.2, underShade, topLight: false });
    }
    acc += len;
  }
  if (capTop) capRing(b, 'roof', pts, y1, topColor, true, planCenter(plan));
}

/**
 * Curved ground-floor plinth, recessed shopfront glass band, soffit and lintel along a corner arc.
 * @param {MeshBuilder} b @param {V2[]} arc @param {number} top @param {number} wallBase @param {number} seed
 */
function curvedGroundCorner(b, arc, top, wallBase, seed) {
  const lintelY0 = Math.min(3.4, top - 0.5);
  const plinthH = Math.min(0.36, lintelY0 * 0.4);
  const inner = insetArc(arc, 0.16);
  const pLo = shadeRgb(0x303236, 0.78);
  const pHi = shadeRgb(0x3c3e44, 0.98);
  const sLo = shadeRgb(0xffffff, 0.85);
  const sHi = shadeRgb(0xffffff, 0.78);
  const lLo = shadeRgb(wallBase, 0.74);
  const lHi = shadeRgb(wallBase, 1.0);
  const sof = /** @type {V3} */ ([0.07, 0.07, 0.08]);
  const n = arc.length - 1;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = arc[i];
    const c = arc[i + 1];
    const ia = inner[i];
    const ic = inner[i + 1];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    vquad(b, 'roof', [a[0], 0, a[1]], [c[0], 0, c[1]], [c[0], plinthH, c[1]], [a[0], plinthH, a[1]], pLo, pLo, pHi, pHi);
    vquad(b, 'roof', [ia[0], plinthH, ia[1]], [a[0], plinthH, a[1]], [c[0], plinthH, c[1]], [ic[0], plinthH, ic[1]], pHi, pHi, pHi, pHi);
    vquad(b, 'shopfront', [ia[0], plinthH, ia[1]], [ic[0], plinthH, ic[1]], [ic[0], lintelY0, ic[1]], [ia[0], lintelY0, ia[1]], sLo, sLo, sHi, sHi, shopfrontUv(seed, acc / 4, (acc + len) / 4));
    vquad(b, 'roof', [ia[0], lintelY0, ia[1]], [ic[0], lintelY0, ic[1]], [c[0], lintelY0, c[1]], [a[0], lintelY0, a[1]], sof, sof, sof, sof);
    vquad(b, 'roof', [a[0], lintelY0, a[1]], [c[0], lintelY0, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], lLo, lLo, lHi, lHi);
    acc += len;
  }
  const rev = shadeRgb(wallBase, 0.65);
  vquad(b, 'roof', [inner[0][0], plinthH, inner[0][1]], [arc[0][0], plinthH, arc[0][1]], [arc[0][0], lintelY0, arc[0][1]], [inner[0][0], lintelY0, inner[0][1]], rev, rev, rev, rev);
  vquad(b, 'roof', [arc[n][0], plinthH, arc[n][1]], [inner[n][0], plinthH, inner[n][1]], [inner[n][0], lintelY0, inner[n][1]], [arc[n][0], lintelY0, arc[n][1]], rev, rev, rev, rev);
}

/**
 * Underside soffit quad under a projecting bay starting at height `y`.
 * @param {MeshBuilder} b @param {import('./building-plans.js').Plan} plan @param {number} y @param {number} base
 */
function baySoffit(b, plan, y, base) {
  if (!plan.bay) return;
  const midX = (plan.bounds.x0 + plan.bounds.x1) * 0.5;
  const z1 = plan.bounds.z1;
  const { half, dx, out } = plan.bay;
  const c = shadeRgb(base, 0.65);
  vquad(b, 'roof', [midX - half, y, z1], [midX + half, y, z1], [midX + half - dx, y, z1 + out], [midX - half + dx, y, z1 + out], c, c, c, c);
}

/**
 * Terrace floor cap where a `step` plan pulls the front third of one side inward at height `y`.
 * @param {MeshBuilder} b @param {import('./building-plans.js').Plan} plan @param {number} y @param {number} base
 */
function stepTerrace(b, plan, y, base) {
  if (!plan.step) return;
  const { x0, x1, z1 } = plan.bounds;
  const { side, zCut, inset, cut } = plan.step;
  const c = shadeRgb(base, 0.92);
  if (side > 0) {
    vquad(b, 'roof', [x1 - inset, y, z1 - cut], [x1, y, z1 - cut], [x1, y, zCut], [x1 - inset, y, zCut], c, c, c, c);
    vquad(b, 'roof', [x1 - inset - cut, y, z1], [x1 - cut, y, z1], [x1, y, z1 - cut], [x1 - inset, y, z1 - cut], c, c, c, c);
  } else {
    vquad(b, 'roof', [x0, y, z1 - cut], [x0 + inset, y, z1 - cut], [x0 + inset, y, zCut], [x0, y, zCut], c, c, c, c);
    vquad(b, 'roof', [x0 + cut, y, z1], [x0 + inset + cut, y, z1], [x0 + inset, y, z1 - cut], [x0, y, z1 - cut], c, c, c, c);
  }
}

/**
 * Mitered horizontal projecting ledge band with a sloped top along any open polyline or closed ring.
 * @param {MeshBuilder} b @param {string} key @param {V2[]} segPts @param {number} y
 * @param {number} thick @param {number} depth @param {number} base @param {boolean} [closed]
 * @param {boolean} [includeTop]
 */
function ringLedge(b, key, segPts, y, thick, depth, base, closed = false, includeTop = true) {
  const n = segPts.length;
  if (n < 2) return;
  const miters = ringMiters(segPts, closed);
  /** @type {V2[]} */
  const out = segPts.map((p, i) => [p[0] + miters[i].nx * depth * miters[i].s, p[1] + miters[i].nz * depth * miters[i].s]);
  const y0 = y - thick * 0.5;
  const y1 = y + thick * 0.5;
  const yWall = y1 + depth * 0.25;
  const cs = shadeRgb(base, 1.0);
  const ct = shadeRgb(base, 1.12);
  const cb = shadeRgb(base, 0.7);
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % n;
    const a = segPts[i];
    const c = segPts[j];
    const ao = out[i];
    const co = out[j];
    vquad(b, key, [ao[0], y0, ao[1]], [co[0], y0, co[1]], [co[0], y1, co[1]], [ao[0], y1, ao[1]], cs, cs, cs, cs);
    if (includeTop) vquad(b, key, [ao[0], y1, ao[1]], [co[0], y1, co[1]], [c[0], yWall, c[1]], [a[0], yWall, a[1]], ct, ct, ct, ct);
    vquad(b, key, [a[0], y0, a[1]], [c[0], y0, c[1]], [co[0], y0, co[1]], [ao[0], y0, ao[1]], cb, cb, cb, cb);
  }
  if (!closed) {
    vquad(b, key, [segPts[0][0], y0, segPts[0][1]], [out[0][0], y0, out[0][1]], [out[0][0], y1, out[0][1]], [segPts[0][0], includeTop ? yWall : y1, segPts[0][1]], cs, cs, ct, ct);
    const e = n - 1;
    vquad(b, key, [out[e][0], y0, out[e][1]], [segPts[e][0], y0, segPts[e][1]], [segPts[e][0], includeTop ? yWall : y1, segPts[e][1]], [out[e][0], y1, out[e][1]], cs, cs, ct, ct);
  }
}

/**
 * Extracts the contiguous polyline across a plan's front, corners (round or cut), bay and any open sides.
 * @param {import('./building-plans.js').Plan} plan @param {[boolean, boolean]} [sides]
 * @param {boolean} [includeSideDetail]
 * @returns {V2[]}
 */
function planVisiblePolyline(plan, sides, includeSideDetail = true) {
  const { pts, edges } = plan;
  const n = pts.length;
  /** @type {V2[]} */
  const out = [];
  const leftOpen = !!sides?.[0];
  const rightOpen = !!sides?.[1];
  const leftIdx = edges.indexOf('left');
  if (leftIdx >= 0) {
    const ls = pts[leftIdx];
    const le = pts[(leftIdx + 1) % n];
    if (leftOpen && !(plan.step && plan.step.side < 0)) {
      out.push(ls);
    } else if (includeSideDetail && !(plan.step && plan.step.side < 0)) {
      const zStart = Math.max(ls[1], le[1] - SIDE_DETAIL);
      if (le[1] - zStart > 0.25) out.push([ls[0], zStart]);
    }
  }
  let i = 0;
  while (i < n && (edges[i] === 'cornerF' || edges[i] === 'front' || edges[i] === 'bay')) {
    out.push(pts[i]);
    i++;
  }
  if (i < n) out.push(pts[i]);
  if (i < n && edges[i] === 'right' && !(plan.step && plan.step.side > 0)) {
    const rs = pts[i];
    const re = pts[(i + 1) % n];
    if (rightOpen) {
      out.push(re);
    } else if (includeSideDetail) {
      const zEnd = Math.max(re[1], rs[1] - SIDE_DETAIL);
      if (rs[1] - zEnd > 0.25) out.push([rs[0], zEnd]);
    }
  }
  return out;
}

/**
 * Adds a projecting sill and flanking vertical reveals to each 3 m window bay along straight front and bay edges.
 * @param {MeshBuilder} fine @param {string} frontKind @param {import('./building-plans.js').Plan} plan
 * @param {number} yStart @param {number} floors @param {number} yTop @param {number} trimBase
 * @param {{ skipSills?: boolean }} [opts]
 */
function windowDepth(fine, frontKind, plan, yStart, floors, yTop, trimBase, opts = {}) {
  const specs = {
    wallBand: { dy0: 1.03, dy1: 2.53, w: 2.74 },
    wallTile: { dy0: 0.85, dy1: 2.7, w: 2.38 },
    wallFlat: { dy0: 0.45, dy1: 2.55, w: 2.38 },
    wall: { dy0: 1.03, dy1: 2.53, w: 1.92 },
  };
  const sp = specs[frontKind] || specs.wall;
  const sTop = shadeRgb(trimBase, 1.12);
  const sMid = shadeRgb(trimBase, 0.96);
  const sBot = shadeRgb(trimBase, 0.68);
  const rMid = shadeRgb(trimBase, 0.94);
  const rIn = shadeRgb(trimBase, 0.78);
  const pts = plan.pts;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const edge = plan.edges[i];
    if (edge !== 'front' && edge !== 'bay') continue;
    const a = pts[i];
    const c = pts[(i + 1) % n];
    const dx = c[0] - a[0];
    const dz = c[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.2) continue;
    const [nx, nz] = edgeNormal(a, c);
    const tx = dx / len;
    const tz = dz / len;
    const bays = Math.max(1, Math.floor((len - 0.2) / 3));
    const start = (len - (bays - 1) * 3) * 0.5;
    const halfW = Math.min(sp.w * 0.5, (len / bays) * 0.42);
    const revW = 0.07;
    const revD = 0.1;
    const sillD = 0.14;
    const sillH = 0.1;
    /** @param {number} u @param {number} d @param {number} y @returns {V3} */
    const P = (u, d, y) => [a[0] + tx * u + nx * d, y, a[1] + tz * u + nz * d];
    for (let f = 0; f < floors; f++) {
      const yf = yStart + f * 3;
      const wy0 = yf + sp.dy0;
      const wy1 = yf + sp.dy1;
      if (wy1 > yTop - 0.15) break;
      for (let k = 0; k < bays; k++) {
        const u = start + k * 3;
        const u0 = u - halfW;
        const u1 = u + halfW;
        if (!opts.skipSills) {
          const su0 = u0 - 0.08;
          const su1 = u1 + 0.08;
          vquad(fine, 'roof', P(su0, sillD, wy0 - sillH), P(su1, sillD, wy0 - sillH), P(su1, sillD, wy0), P(su0, sillD, wy0), sMid, sMid, sTop, sTop);
          if (wy0 < 3.5) vquad(fine, 'roof', P(su0, sillD, wy0), P(su1, sillD, wy0), P(su1, 0, wy0), P(su0, 0, wy0), sTop, sTop, sTop, sTop);
          vquad(fine, 'roof', P(su0, 0, wy0 - sillH), P(su1, 0, wy0 - sillH), P(su1, sillD, wy0 - sillH), P(su0, sillD, wy0 - sillH), sBot, sBot, sBot, sBot);
        }
        vquad(fine, 'roof', P(u0 - revW, revD, wy0), P(u0, revD, wy0), P(u0, revD, wy1), P(u0 - revW, revD, wy1), rMid, rMid, rMid, rMid);
        vquad(fine, 'roof', P(u0, revD, wy0), P(u0, 0, wy0), P(u0, 0, wy1), P(u0, revD, wy1), rIn, rIn, rIn, rIn);
        vquad(fine, 'roof', P(u1, revD, wy0), P(u1 + revW, revD, wy0), P(u1 + revW, revD, wy1), P(u1, revD, wy1), rMid, rMid, rMid, rMid);
        vquad(fine, 'roof', P(u1, 0, wy0), P(u1, revD, wy0), P(u1, revD, wy1), P(u1, 0, wy1), rIn, rIn, rIn, rIn);
      }
    }
  }
}

/**
 * Adds terrace railing (three thin bars + posts every 1.5 m), one or two planters and a lit terrace door.
 * @param {MeshBuilder} fine @param {import('./building-plans.js').Plan} lowerPlan
 * @param {import('./building-plans.js').Plan} upperPlan @param {number} y
 * @param {number} seed @param {[boolean, boolean]} [sides]
 */
function terraceDetails(fine, lowerPlan, upperPlan, y, seed, sides) {
  const raw = planVisiblePolyline(lowerPlan, sides, false);
  const ml = lowerPlan.cLeft > 1 ? 0.3 : 0.5;
  const mr = lowerPlan.cRight > 1 ? 0.3 : 0.5;
  const poly = raw.length > 8
    ? /** @type {V2[]} */ ([
      raw[0],
      [lowerPlan.bounds.x0, lowerPlan.frontZ - lowerPlan.cLeft],
      [lowerPlan.bounds.x0 + lowerPlan.cLeft * ml, lowerPlan.frontZ - lowerPlan.cLeft * ml],
      [lowerPlan.frontStraight[0], lowerPlan.frontZ],
      [lowerPlan.frontStraight[1], lowerPlan.frontZ],
      [lowerPlan.bounds.x1 - lowerPlan.cRight * mr, lowerPlan.frontZ - lowerPlan.cRight * mr],
      [lowerPlan.bounds.x1, lowerPlan.frontZ - lowerPlan.cRight],
      raw[raw.length - 1],
    ]).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.05)
    : raw;
  const insetPts = insetArc(poly, 0.14);
  const barCol = shadeRgb(0x3a3e44, 1.0);
  const barDark = shadeRgb(0x282c32, 0.85);
  const postCol = shadeRgb(0x464a50, 1.0);
  for (let i = 0; i < insetPts.length - 1; i++) {
    const a = insetPts[i];
    const c = insetPts[i + 1];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 0.2) continue;
    const [nx, nz] = edgeNormal(a, c);
    for (const h of [0.3, 0.62, 0.94]) {
      const y0 = y + h;
      const y1 = y0 + 0.045;
      vquad(fine, 'roof', [a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], barCol, barCol, barCol, barCol);
      vquad(fine, 'roof', [c[0], y0, c[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [c[0], y1, c[1]], barDark, barDark, barDark, barDark);
    }
    const posts = Math.max(2, Math.floor(len / 1.5) + 1);
    for (let k = 0; k < posts; k++) {
      if (i > 0 && k === 0) continue;
      const t = k / (posts - 1);
      const px = a[0] + (c[0] - a[0]) * t;
      const pz = a[1] + (c[1] - a[1]) * t;
      const pw = 0.025;
      const tx = (c[0] - a[0]) / len;
      const tz = (c[1] - a[1]) / len;
      const ox = nx * pw;
      const oz = nz * pw;
      const rx = tx * pw;
      const rz = tz * pw;
      vquad(fine, 'roof', [px - rx + ox, y, pz - rz + oz], [px + rx + ox, y, pz + rz + oz], [px + rx + ox, y + 0.99, pz + rz + oz], [px - rx + ox, y + 0.99, pz - rz + oz], postCol, postCol, postCol, postCol);
      vquad(fine, 'roof', [px + rx - ox, y, pz + rz - oz], [px - rx - ox, y, pz - rz - oz], [px - rx - ox, y + 0.99, pz - rz - oz], [px + rx - ox, y + 0.99, pz + rz - oz], barDark, barDark, barDark, barDark);
    }
  }

  const [dx0, dx1] = upperPlan.frontStraight;
  const doorX = (dx0 + dx1) * 0.5;
  const doorZ = upperPlan.frontZ + 0.03;
  if (dx1 - dx0 > 1.8) {
    vquad(fine, 'roof', [doorX - 0.64, y, doorZ - 0.01], [doorX + 0.64, y, doorZ - 0.01], [doorX + 0.64, y + 2.24, doorZ - 0.01], [doorX - 0.64, y + 2.24, doorZ - 0.01], barCol, barCol, barCol, barCol);
    const lit = shadeRgb(0xffe6b0, 1.0);
    vquad(fine, 'band', [doorX - 0.54, y + 0.08, doorZ + 0.02], [doorX + 0.54, y + 0.08, doorZ + 0.02], [doorX + 0.54, y + 2.14, doorZ + 0.02], [doorX - 0.54, y + 2.14, doorZ + 0.02], lit, lit, lit, lit);
  }

  const [fx0, fx1] = lowerPlan.frontStraight;
  const span = fx1 - fx0;
  const pCount = ((seed >>> 4) & 1) === 0 && span > 4.5 ? 2 : span > 2.2 ? 1 : 0;
  const pz = lowerPlan.frontZ - 0.62;
  for (let i = 0; i < pCount; i++) {
    const px = pCount === 1 ? Math.min(fx1 - 0.7, doorX + 1.5) : i === 0 ? fx0 + 0.95 : fx1 - 0.95;
    boxFaces(fine, 'roof', px, y + 0.21, pz, 0.92, 0.42, 0.48, { bottom: false, base: 0x8e8a80, topK: 0.9 });
    fine.setColor(0x3e6234);
    fine.cone('roof', px, y + 0.42, pz, 0.34, 0.55, 6);
  }
}

/**
 * Adds a 6-sided tube segment between two 3D points with outward winding.
 * @param {MeshBuilder} b @param {string} key @param {V3} a @param {V3} c
 * @param {number} r0 @param {number} r1 @param {number} sides @param {number} base
 * @param {{ caps?: boolean }} [opts]
 */
function tubeSeg(b, key, a, c, r0, r1, sides, base, opts = {}) {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const dz = c[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const fx = dx / len;
  const fy = dy / len;
  const fz = dz / len;
  const ref = Math.abs(fy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let ux = fy * ref[2] - fz * ref[1];
  let uy = fz * ref[0] - fx * ref[2];
  let uz = fx * ref[1] - fy * ref[0];
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = fy * uz - fz * uy;
  const vy = fz * ux - fx * uz;
  const vz = fx * uy - fy * ux;
  const cs = shadeRgb(base, 1.0);
  const cd = shadeRgb(base, 0.78);
  /** @param {V3} o @param {number} r @param {number} ang @returns {V3} */
  const pt = (o, r, ang) => {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    return [o[0] + (ux * ca + vx * sa) * r, o[1] + (uy * ca + vy * sa) * r, o[2] + (uz * ca + vz * sa) * r];
  };
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p00 = pt(a, r0, a0);
    const p01 = pt(a, r0, a1);
    const p10 = pt(c, r1, a0);
    const p11 = pt(c, r1, a1);
    const shade = (Math.sin(a0) > 0 ? cs : cd);
    vquad(b, key, p00, p01, p11, p10, shade, shade, shade, shade);
    if (opts.caps) {
      b.setColor(_c.setRGB(...cs));
      b.tri(key, c, p10, p11);
      b.setColor(_c.setRGB(...cd));
      b.tri(key, a, p01, p00);
    }
  }
}

/**
 * Rounded 6-step apartment stair tower front with a lit vertical glass strip and roof cap.
 * @param {MeshBuilder} b @param {MeshBuilder} fine @param {number} sx @param {number} sw
 * @param {number} zWall @param {number} y0 @param {number} y1 @param {number} out @param {number} wallBase
 * @param {boolean} [cap] @param {string} [wallKey]
 */
function roundStairTower(b, fine, sx, sw, zWall, y0, y1, out, wallBase, cap = false, wallKey = 'wallFlat') {
  const steps = 6;
  const hw = sw * 0.5;
  /** @type {V2[]} */
  const arc = [];
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI * 0.5 + (i / steps) * Math.PI;
    arc.push([sx + Math.sin(a) * hw, zWall + Math.cos(a) * out]);
  }
  let acc = 0;
  for (let i = 0; i < steps; i++) {
    const a = arc[i];
    const c = arc[i + 1];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const uv = [3 / 8 + acc / FACADE, y0 / FACADE, 3 / 8 + (acc + len) / FACADE, y1 / FACADE];
    shadedWall(b, wallKey, a[0], a[1], c[0], c[1], y0, y1, uv, wallBase, { groundShade: y0 < 0.2, topLight: true });
    acc += len;
  }
  const lit = shadeRgb(0xffe8b4, 1.0);
  const frame = shadeRgb(0x363a40, 1.0);
  const mid = Math.floor(steps / 2);
  for (const idx of [mid - 1, mid]) {
    const a = arc[idx];
    const c = arc[idx + 1];
    const [nx, nz] = edgeNormal(a, c);
    const o = 0.025;
    const g0 = Math.max(y0 + 0.5, 4.6);
    const g1 = y1 - (cap ? 0.55 : 0.25);
    if (g1 > g0 + 0.6) {
      vquad(fine, 'band', [a[0] + nx * o, g0, a[1] + nz * o], [c[0] + nx * o, g0, c[1] + nz * o], [c[0] + nx * o, g1, c[1] + nz * o], [a[0] + nx * o, g1, a[1] + nz * o], lit, lit, lit, lit);
      if (idx === mid - 1) {
        const fo = 0.032;
        vquad(fine, 'roof', [a[0] + nx * fo, g0, a[1] + nz * fo], [a[0] + nx * fo + (c[0] - a[0]) * 0.14, g0, a[1] + nz * fo + (c[1] - a[1]) * 0.14], [a[0] + nx * fo + (c[0] - a[0]) * 0.14, g1, a[1] + nz * fo + (c[1] - a[1]) * 0.14], [a[0] + nx * fo, g1, a[1] + nz * fo], frame, frame, frame, frame);
      } else {
        const fo = 0.032;
        vquad(fine, 'roof', [c[0] + nx * fo - (c[0] - a[0]) * 0.14, g0, c[1] + nz * fo - (c[1] - a[1]) * 0.14], [c[0] + nx * fo, g0, c[1] + nz * fo], [c[0] + nx * fo, g1, c[1] + nz * fo], [c[0] + nx * fo - (c[0] - a[0]) * 0.14, g1, c[1] + nz * fo - (c[1] - a[1]) * 0.14], frame, frame, frame, frame);
      }
    }
  }
  if (cap) {
    const capCol = shadeRgb(0x5c6066, 1.06);
    const botCol = shadeRgb(0x404246, 0.72);
    const ov = y1 <= 4.5 ? 0.06 : 0.1;
    /** @type {V2[]} */
    const capArc = [];
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI * 0.5 + (i / steps) * Math.PI;
      capArc.push([sx + Math.sin(a) * (hw + ov), zWall + Math.cos(a) * (out + ov)]);
    }
    const ch = 0.2;
    const ctr = /** @type {V2} */ ([sx, zWall]);
    const capPoly = /** @type {V2[]} */ ([...capArc, [sx + hw + ov, zWall - 0.1], [sx - hw - ov, zWall - 0.1]]);
    capRing(b, 'roof', capPoly, y1 + ch, 0x5c6066, true, ctr);
    capRing(b, 'roof', capPoly, y1, 0x404246, false, ctr);
    for (let i = 0; i < steps; i++) {
      const a = capArc[i];
      const c = capArc[i + 1];
      vquad(b, 'roof', [a[0], y1, a[1]], [c[0], y1, c[1]], [c[0], y1 + ch, c[1]], [a[0], y1 + ch, a[1]], capCol, capCol, capCol, capCol);
    }
    vquad(b, 'roof', [capArc[steps][0], y1, capArc[steps][1]], [sx + hw + ov, y1, zWall - 0.1], [sx + hw + ov, y1 + ch, zWall - 0.1], [capArc[steps][0], y1 + ch, capArc[steps][1]], botCol, botCol, capCol, capCol);
    vquad(b, 'roof', [sx - hw - ov, y1, zWall - 0.1], [capArc[0][0], y1, capArc[0][1]], [capArc[0][0], y1 + ch, capArc[0][1]], [sx - hw - ov, y1 + ch, zWall - 0.1], botCol, botCol, capCol, capCol);
  }
}

/**
 * Generates an apartment balcony wing front polyline (either 0.35 m chamfered ends or a shallow curve).
 * @param {number} wx0 @param {number} wx1 @param {number} zWall @param {number} depth @param {boolean} curved
 * @returns {V2[]}
 */
function balconyPolyline(wx0, wx1, zWall, depth, curved) {
  const w = wx1 - wx0;
  if (curved && w > 2.2) {
    const bow = Math.min(0.14, depth * 0.16);
    const zEnd = zWall + depth - bow;
    return [
      [wx0, zWall],
      [wx0, zEnd],
      [wx0 + w / 3, zWall + depth],
      [wx1 - w / 3, zWall + depth],
      [wx1, zEnd],
      [wx1, zWall],
    ];
  }
  const ch = Math.min(0.35, w * 0.2, depth * 0.45);
  return [
    [wx0, zWall],
    [wx0, zWall + depth - ch],
    [wx0 + ch, zWall + depth],
    [wx1 - ch, zWall + depth],
    [wx1, zWall + depth - ch],
    [wx1, zWall],
  ];
}

/**
 * Small chamfered air conditioner unit with an 8-sided round fan, placed on a balcony.
 * @param {MeshBuilder} fine @param {number} cx @param {number} y @param {number} cz
 */
function chamferedAcUnit(fine, cx, y, cz) {
  const hw = 0.36;
  const hd = 0.16;
  const c = 0.05;
  const h = 0.48;
  /** @type {V2[]} */
  const pts = [
    [cx - hw, cz + hd - c], [cx - hw + c, cz + hd], [cx + hw - c, cz + hd], [cx + hw, cz + hd - c],
    [cx + hw, cz - hd + c], [cx + hw - c, cz - hd], [cx - hw + c, cz - hd], [cx - hw, cz - hd + c],
  ];
  const lo = shadeRgb(0xd4d4cc, 0.85);
  const hi = shadeRgb(0xdcdcd4, 1.04);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const p = pts[(i + 1) % pts.length];
    vquad(fine, 'roof', [a[0], y, a[1]], [p[0], y, p[1]], [p[0], y + h, p[1]], [a[0], y + h, a[1]], lo, lo, hi, hi);
  }
  capRing(fine, 'roof', pts, y + h, 0xd8d8d0, true, [cx, cz]);
  const fx = cx - 0.12;
  const fy = y + h * 0.5;
  const fz = cz + hd + 0.015;
  const r = 0.17;
  const fanCol = shadeRgb(0x24282e, 1.0);
  const part = fine.part('roof');
  /** @param {V3} p */
  const vert = (p) => {
    _v.set(p[0], p[1], p[2]).applyMatrix4(fine.matrix);
    part.pos.push(_v.x, _v.y, _v.z);
    part.col.push(fanCol[0], fanCol[1], fanCol[2]);
    part.uv.push(0, 0);
  };
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    vert([fx, fy, fz]);
    vert([fx + Math.cos(a0) * r, fy + Math.sin(a0) * r, fz]);
    vert([fx + Math.cos(a1) * r, fy + Math.sin(a1) * r, fz]);
  }
}

/**
 * Adds an apartment balcony prop (AC unit, washing on a pole, or two pots).
 * @param {MeshBuilder} fine @param {number} kind @param {number} wx0 @param {number} wx1
 * @param {number} zWall @param {number} depth @param {number} y @param {number} seed
 */
function balconyProp(fine, kind, wx0, wx1, zWall, depth, y, seed) {
  const ww = wx1 - wx0;
  const cx = (wx0 + wx1) * 0.5;
  if (kind === 0) {
    chamferedAcUnit(fine, wx0 + Math.min(0.9, ww * 0.35), y, zWall + 0.36);
  } else if (kind === 1 && ww > 1.8) {
    const pLen = Math.min(2.1, ww - 0.8);
    const px0 = cx - pLen * 0.5;
    const px1 = cx + pLen * 0.5;
    const pz = zWall + Math.min(0.55, depth - 0.35);
    const py = y + 1.82;
    tubeSeg(fine, 'roof', [px0, py, pz], [px1, py, pz], 0.02, 0.02, 4, 0xc2c6cc, { caps: false });
    const tints = [0xf0eee8, 0x8aa4be, 0xc88078, 0xe4d4a8];
    const n = 3;
    const cw = pLen / (n + 0.6);
    for (let i = 0; i < n; i++) {
      const lx0 = px0 + 0.15 + i * (cw + 0.14);
      const lx1 = Math.min(px1 - 0.1, lx0 + cw);
      const ly0 = py - (0.5 + ((seed + i) % 3) * 0.14);
      const col = shadeRgb(tints[(seed + i) % tints.length], 1.0);
      const colB = shadeRgb(tints[(seed + i) % tints.length], 0.85);
      vquad(fine, 'roof', [lx0, ly0, pz], [lx1, ly0, pz], [lx1, py - 0.02, pz], [lx0, py - 0.02, pz], col, col, col, col);
      vquad(fine, 'roof', [lx1, ly0, pz - 0.015], [lx0, ly0, pz - 0.015], [lx0, py - 0.02, pz - 0.015], [lx1, py - 0.02, pz - 0.015], colB, colB, colB, colB);
    }
  } else {
    for (const dx of [-0.26, 0.26]) {
      const px = Math.min(wx1 - 0.4, Math.max(wx0 + 0.4, cx + dx));
      const pz = zWall + Math.min(0.42, depth - 0.32);
      fine.setColor(dx < 0 ? 0x945c40 : 0x7a7670);
      fine.cylinder('roof', px, y + 0.14, pz, 0.13, 0.28, 6, 'y', { caps: true, r2: 0.18 });
      fine.setColor(dx < 0 ? 0x3e6634 : 0x4b7038);
      fine.cone('roof', px, y + 0.28, pz, 0.2, 0.34, 6);
    }
  }
}

/**
 * Tapered vertical or sloped fin anchored at `(ax, y0, az)` pointing along `(nx, nz)`.
 * Top width and depth taper to 60 % of the base.
 * @param {MeshBuilder} b @param {string} key @param {number} ax @param {number} az
 * @param {number} nx @param {number} nz @param {number} y0 @param {number} y1
 * @param {number} w @param {number} depth @param {number} lean @param {number} base
 */
function taperedFin(b, key, ax, az, nx, nz, y0, y1, w, depth, lean, base) {
  const tx = -nz;
  const tz = nx;
  const hw0 = w * 0.5;
  const hw1 = hw0 * 0.6;
  const d1 = depth * 0.6;
  /** @param {number} hw @param {number} d @param {number} y @param {number} shift @returns {V3[]} */
  const quad = (hw, d, y, shift) => [
    [ax - tx * hw + nx * shift, y, az - tz * hw + nz * shift],
    [ax + tx * hw + nx * shift, y, az + tz * hw + nz * shift],
    [ax + tx * hw + nx * (shift + d), y, az + tz * hw + nz * (shift + d)],
    [ax - tx * hw + nx * (shift + d), y, az - tz * hw + nz * (shift + d)],
  ];
  const bot = quad(hw0, depth, y0, 0);
  const top = quad(hw1, d1, y1, lean);
  const lo = shadeRgb(base, 0.92);
  const hi = shadeRgb(base, 1.14);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    vquad(b, key, bot[i], bot[j], top[j], top[i], lo, lo, hi, hi);
  }
  vquad(b, key, top[0], top[1], top[2], top[3], hi, hi, hi, hi);
}

/**
 * Adds a 6-sided vertical downpipe with wall brackets every 3 m.
 * @param {MeshBuilder} fine @param {number} x @param {number} z @param {number} y0 @param {number} y1
 */
function downpipe(fine, x, z, y0, y1) {
  if (y1 - y0 < 1.2) return;
  fine.setColor(0x464a50);
  fine.cylinder('roof', x, (y0 + y1) * 0.5, z, 0.055, y1 - y0, 6, 'y', { caps: false });
  const br = shadeRgb(0x30343a, 0.95);
  const r = 0.075;
  const bh = 0.07;
  for (let y = y0 + 1.5; y < y1 - 0.3; y += 3) {
    vquad(fine, 'roof', [x - r, y, z + r], [x + r, y, z + r], [x + r, y + bh, z + r], [x - r, y + bh, z + r], br, br, br, br);
    vquad(fine, 'roof', [x + r, y, z + r], [x + r, y, z - 0.1], [x + r, y + bh, z - 0.1], [x + r, y + bh, z + r], br, br, br, br);
    vquad(fine, 'roof', [x - r, y, z - 0.1], [x - r, y, z + r], [x - r, y + bh, z + r], [x - r, y + bh, z - 0.1], br, br, br, br);
  }
}

/**
 * Adds a tower crown on the top tier's plan ring in one of three designs (`seed % 3`):
 * tapered vertical fins, a lit ring between two cut slabs, or a ring ledge with sloped tapered fins.
 * @param {MeshBuilder} b @param {number} design @param {import('./building-plans.js').Plan} plan
 * @param {number} y @param {number} base @param {[boolean, boolean]} [sides]
 */
function towerCrown(b, design, plan, y, base, sides) {
  const [fx0, fx1] = plan.frontStraight;
  if (design === 0) {
    const n = Math.max(3, Math.min(6, Math.round((fx1 - fx0) / 3.4)));
    for (let i = 0; i < n; i++) {
      const px = fx0 + 0.5 + (i / Math.max(1, n - 1)) * Math.max(0, fx1 - fx0 - 1.0);
      taperedFin(b, 'roof', px, plan.frontZ - 0.12, 0, 1, y - 0.2, y + 2.6, 0.36, 0.32, 0, base);
    }
    const { x0, x1, z0, z1 } = plan.bounds;
    for (const side of [-1, 1]) {
      const full = !!(side > 0 ? sides?.[1] : sides?.[0]);
      const cutF = side > 0 ? plan.cRight : plan.cLeft;
      const zMin = full ? z0 + plan.cBack + 0.5 : Math.max(z0 + plan.cBack + 0.5, z1 - SIDE_DETAIL);
      const zMax = z1 - cutF - 0.5;
      if (zMax <= zMin) continue;
      const ns = full ? Math.max(2, Math.min(4, Math.round((zMax - zMin) / 4.2))) : 1;
      for (let i = 0; i < ns; i++) {
        const pz = ns === 1 ? (zMin + zMax) * 0.5 : zMin + (i / (ns - 1)) * (zMax - zMin);
        taperedFin(b, 'roof', (side > 0 ? x1 : x0) - side * 0.12, pz, side, 0, y - 0.2, y + 2.3, 0.36, 0.32, 0, base);
      }
    }
  } else if (design === 1) {
    const lo = scalePlan(plan, 0.8);
    const mid = scalePlan(plan, 0.74);
    const hi = scalePlan(plan, 0.62);
    const extrudeSlab = (/** @type {string} */ key, /** @type {import('./building-plans.js').Plan} */ pl, /** @type {number} */ ya, /** @type {number} */ yb, /** @type {number} */ col) => {
      const pts = pl.pts;
      const c0 = shadeRgb(col, 0.92);
      const c1 = shadeRgb(col, 1.08);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const c = pts[(i + 1) % pts.length];
        vquad(b, key, [a[0], ya, a[1]], [c[0], ya, c[1]], [c[0], yb, c[1]], [a[0], yb, a[1]], c0, c0, c1, c1);
      }
      capRing(b, key, pts, yb, col, true, planCenter(pl));
    };
    extrudeSlab('roof', lo, y, y + 1.35, base);
    extrudeSlab('band', mid, y + 1.35, y + 1.9, 0xffe8b8);
    extrudeSlab('roof', hi, y + 1.9, y + 2.75, 0x585c64);
  } else {
    ringLedge(b, 'roof', plan.pts, y + 0.25, 0.5, 0.26, base, true);
    const span = fx1 - fx0;
    const n = Math.max(3, Math.min(5, Math.round(span / 4)));
    for (let i = 0; i < n; i++) {
      const px = fx0 + 0.6 + (i / Math.max(1, n - 1)) * Math.max(0, span - 1.2);
      taperedFin(b, 'roof', px, plan.frontZ - 0.14, 0, 1, y + 0.5, y + 2.6, 0.42, 0.36, -0.42, base);
    }
  }
}

/**
 * Unified body shell for towers, blocks and apartments using `Plan` rings.
 * @param {MeshBuilder} b @param {MeshBuilder} gf @param {string} key @param {import('./building-plans.js').Plan} groundPlan
 * @param {import('./building-plans.js').Plan} upperPlan @param {number} y0 @param {number} y1
 * @param {number} u0 @param {number} v0 @param {number} wallBase @param {number} floor0
 * @param {boolean} downtown @param {ReturnType<typeof makeRng>} rng @param {number} seed
 * @param {{ useKuroshio?: boolean, extended?: boolean, style?: string | null, sides?: [boolean, boolean], forceFront?: import('./ground-floors.js').GroundFrontKind }} [gfOpts]
 */
function body(b, gf, key, groundPlan, upperPlan, y0, y1, u0, v0, wallBase, floor0, downtown, rng, seed, gfOpts) {
  const splitY = upperPlan.bay ? 4.5 : upperPlan.step ? GROUND_FLOOR : 0;
  const hasSplit = y0 < 0.05 && splitY > 0 && y1 > splitY + 0.1;
  const useGf = !!gfOpts?.useKuroshio && y0 < 0.05 && floor0 > 0;
  const all0 = useGf ? floor0 : 0;
  if (hasSplit) {
    extrudePlan(b, key, groundPlan, y0, splitY, u0, v0, wallBase, { front0: floor0, all0, skipRoundGround: floor0 > 0, capTop: false, underShade: true });
    extrudePlan(b, key, upperPlan, splitY, y1, u0, v0, wallBase, { capTop: true, underShade: true });
    if (upperPlan.bay) baySoffit(b, upperPlan, splitY, wallBase);
    if (upperPlan.step) stepTerrace(b, upperPlan, splitY, 0x585a5e);
  } else {
    extrudePlan(b, key, groundPlan, y0, y1, u0, v0, wallBase, { front0: floor0, all0, skipRoundGround: floor0 > 0, capTop: true, underShade: true });
  }
  if (y0 < 0.05 && floor0 > 0) {
    if (useGf) {
      buildKuroshioGround(b, gf, groundPlan, floor0, wallBase, seed, gfOpts?.style, gfOpts?.sides, gfOpts?.forceFront, gfOpts?.extended ?? KUROSHIO);
    } else {
      recessedGroundFloor(b, rng, groundPlan.frontStraight[0], groundPlan.frontStraight[1], groundPlan.frontZ, 0.55, floor0, downtown, wallBase, 0.45, seed);
      for (const arc of groundPlan.cornerArcs) curvedGroundCorner(b, arc, floor0, wallBase, seed);
    }
  }
}

/**
 * Offices, apartment blocks and towers with shaped plans, setbacks, relief, balconies, fire stairs and crowns.
 * @param {MeshBuilder} b @param {MeshBuilder} fine @param {MeshBuilder} gf @param {ReturnType<typeof makeRng>} rng
 * @param {Building} bd @param {number} hw @param {number} hd
 * @param {{ forceFront?: import('./ground-floors.js').GroundFrontKind, forceKuroshio?: boolean, extended?: boolean, style?: string | null }} [opts]
 */
function office(b, fine, gf, rng, bd, hw, hd, opts) {
  const h = Math.max(2, Math.round(bd.h / 3)) * 3 + 0.4;
  const style = opts?.style !== undefined ? opts.style : cityStyle(bd.x, bd.z);
  const useKuroshio = opts?.forceKuroshio ?? KUROSHIO;
  const tower = bd.kind === 'tower';
  const apt = bd.kind === 'apartment';
  const half = bd.seed % 2 === 0;
  const front = tower ? 'wallBand' : apt ? 'wallFlat'
    : half && style === 'downtown' ? 'wallBand' : half && style === 'midtown' ? 'wallTile' : 'wall';
  const tint = () => (front === 'wallTile' ? tileTint(rng) : rng.pick(WALL_TINTS));
  const wallBase = tint();
  const trimVar = 0.9 + (((bd.seed | 0) >>> 5) % 9) * 0.025;
  const trimBase = _c.setHex(0xbcb8ae).multiplyScalar(trimVar).getHex();
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  const inTown = style !== null || (bd.x === 0 && bd.z === 0 && bd.y === 0);
  const floor0 = inTown ? Math.min(useKuroshio ? BASE_HEIGHT : GROUND_FLOOR, h) : 0;
  const downtown = style === 'downtown';
  const gfOpts = { useKuroshio, extended: opts?.extended ?? KUROSHIO, style, sides: bd.sides, forceFront: opts?.forceFront };

  if (tower) {
    const plan = makePlan(hw, hd, bd.seed, { isTower: true });
    const y1 = Math.max(floor0 + 3, Math.round((h * 0.55) / 3) * 3 + 0.4);
    const y2 = Math.max(y1 + 3, Math.round((h * 0.82) / 3) * 3 + 0.4);
    const baseH = y1 < h - 3 ? y1 : h;
    body(b, gf, front, plan, plan, 0, baseH, u0, v0, wallBase, floor0, downtown, rng, bd.seed, gfOpts);

    const spanF = plan.frontStraight[1] - plan.frontStraight[0];
    const np = Math.max(2, Math.floor(spanF / 6) + 1);
    for (let i = 0; i < np; i++) {
      const px = plan.frontStraight[0] + (i / (np - 1)) * spanF;
      frontPier(b, 'roof', px, hd, 0.42, 0.35, 0, baseH, trimBase);
    }
    for (const side of [-1, 1]) {
      const full = !!(side > 0 ? bd.sides?.[1] : bd.sides?.[0]);
      const cutF = side > 0 ? plan.cRight : plan.cLeft;
      const zMin = full ? -hd + plan.cBack : Math.max(-hd + plan.cBack, hd - SIDE_DETAIL);
      const zMax = hd - cutF;
      if (full && zMax > zMin + 1) {
        const nps = Math.max(2, Math.floor((zMax - zMin) / 6) + 1);
        for (let i = 0; i < nps; i++) {
          const pz = zMin + (i / (nps - 1)) * (zMax - zMin);
          sidePier(b, 'roof', side * hw, side, pz, 0.42, 0.35, 0, baseH, trimBase);
        }
      } else if (zMax > zMin + 0.4) {
        sidePier(b, 'roof', side * hw, side, Math.max(zMin + 0.4, zMax - 0.5), 0.42, 0.35, 0, baseH, trimBase);
      }
    }
    const basePoly = planVisiblePolyline(plan, bd.sides);
    const t1Step = baseH > 60 ? 15 : baseH > 36 ? 12 : 6;
    for (let y = t1Step; y < baseH - 0.5; y += t1Step) {
      ringLedge(fine, 'roof', basePoly, y, 0.24, 0.15, trimBase, false, y <= 15);
    }
    windowDepth(fine, front, plan, floor0 > 0 ? floor0 : 0, floor0 > 0 ? 3 : 4, baseH, trimBase);
    downpipe(fine, plan.frontStraight[0] + 0.24, plan.frontZ + 0.08, 0, baseH);

    const tier2Plan = scalePlan(plan, 0.86);
    const tier3Plan = scalePlan(plan, 0.7);
    const topH = Math.max(3.4, h - y2);
    const midH = Math.max(3.4, y2 - baseH);
    const topPlan = baseH < h ? (y2 > baseH ? tier3Plan : tier2Plan) : plan;
    const topY = baseH < h ? (y2 > baseH ? y2 : baseH) : 0;
    if (baseH < h && y2 > baseH) {
      b.push(0, baseH, 0);
      fine.push(0, baseH, 0);
      body(b, gf, front, tier2Plan, tier2Plan, 0, midH, u0, v0, tint(), 0, downtown, rng, bd.seed);
      const t2Poly = planVisiblePolyline(tier2Plan, bd.sides);
      const t2Step = midH > 30 ? 12 : 9;
      for (let y = t2Step; y < midH - 0.5; y += t2Step) ringLedge(fine, 'roof', t2Poly, y, 0.22, 0.15, trimBase, false, false);
      const [t2x0, t2x1] = tier2Plan.frontStraight;
      const t2p = Math.max(2, Math.min(4, Math.floor((t2x1 - t2x0) / 6) + 1));
      for (let i = 0; i < t2p; i++) frontPier(b, 'roof', t2x0 + (i / (t2p - 1)) * (t2x1 - t2x0), tier2Plan.frontZ, 0.36, 0.32, 0, midH, trimBase);
      fine.pop();
      b.pop();
    }
    b.push(0, topY, 0);
    fine.push(0, topY, 0);
    const crownY = baseH < h ? (topY === baseH ? h - baseH : topH) : baseH;
    if (baseH < h) {
      body(b, gf, front, topPlan, topPlan, 0, crownY, u0, v0, tint(), 0, downtown, rng, bd.seed);
      const t3Poly = planVisiblePolyline(topPlan, bd.sides);
      for (let y = 12; y < crownY - 0.5; y += 12) ringLedge(fine, 'roof', t3Poly, y, 0.22, 0.15, trimBase, false, false);
    }
    const uw = (topPlan.bounds.x1 - topPlan.bounds.x0) * 0.5;
    const ud = (topPlan.bounds.z1 - topPlan.bounds.z0) * 0.5;
    towerCrown(b, bd.seed % 3, topPlan, crownY, trimBase, bd.sides);
    rooftop(b, rng, Math.max(1.5, uw), Math.max(1.5, ud), crownY, { plantRoom: true, mast: true, detailed: true, fine, ring: topPlan });
    fine.pop();
    b.pop();
    if (bd.sign >= 0) sign(b, rng, bd, hw, hd, baseH, true);
    return;
  }

  const groundPlan = makePlan(hw, hd, bd.seed, { upper: false });
  const upperPlan = makePlan(hw, hd, bd.seed, { upper: true });
  const base = h;
  const s = (bd.seed | 0) >>> 0;
  const setFloors = (s >>> 2) & 1 ? 2 : 1;
  const setH = setFloors * 3;
  const sx0 = bd.sides?.[0] ? -hw + 1.4 : -hw;
  const sx1 = bd.sides?.[1] ? hw - 1.4 : hw;
  const sz1 = hd - 1.4;
  const canSetback = h >= 15 && s % 3 === 0 && base - setH >= 6 && sx1 - sx0 >= 4 && sz1 + hd >= 4;
  const lowerH = canSetback ? base - setH : base;
  const setPlan = canSetback
    ? makePlan(hw, hd, bd.seed, {
      forceKind: upperPlan.kind === 'bay' || upperPlan.kind === 'step' ? 'cut' : upperPlan.kind,
      bounds: { x0: sx0, x1: sx1, z0: -hd, z1: sz1 },
    })
    : null;
  body(b, gf, front, groundPlan, upperPlan, 0, lowerH, u0, v0, wallBase, floor0, downtown, rng, bd.seed, gfOpts);
  if (setPlan) {
    body(b, gf, front, setPlan, setPlan, lowerH, base, u0, v0, wallBase, 0, downtown, rng, bd.seed);
    terraceDetails(fine, upperPlan, setPlan, lowerH, bd.seed, bd.sides);
  }

  if (apt) {
    const [fx0, fx1] = upperPlan.bay ? [-upperPlan.bay.half + upperPlan.bay.dx, upperPlan.bay.half - upperPlan.bay.dx] : upperPlan.frontStraight;
    const fz = upperPlan.bay ? hd + upperPlan.bay.out : hd;
    const sw = Math.min(3.4, Math.max(1.8, (fx1 - fx0) * 0.45));
    const sxMax = Math.max(0, (fx1 - fx0) * 0.5 - sw * 0.5 - 0.6);
    const sxMid = (fx0 + fx1) * 0.5;
    const sx = sxMid + (bd.seed % 3 - 1) * Math.min(sxMax, 2.0);
    const x0 = sx - sw / 2;
    const x1 = sx + sw / 2;
    const lowOut = 0.52;
    const hiOut = upperPlan.bay ? 0.28 : 0.85;
    if (useKuroshio && floor0 > 0) {
      const stairBaseTop = Math.min(floor0, lowerH);
      roundStairTower(b, fine, sx, sw, hd, 0, stairBaseTop, lowOut, _c.set(wallBase).multiplyScalar(SLAB_SHADE).getHex(), lowerH <= floor0, 'roof');
      if (lowerH > floor0) {
        roundStairTower(b, fine, sx, sw, fz, floor0, lowerH + 1.1, hiOut, wallBase, true, 'wallFlat');
      }
    } else {
      roundStairTower(b, fine, sx, sw, hd, 0, Math.min(4.5, lowerH), lowOut, wallBase, lowerH <= 4.5);
      if (lowerH > 4.5) {
        roundStairTower(b, fine, sx, sw, fz, 4.5, lowerH + 1.1, hiOut, wallBase, true);
      }
    }
    if (upperPlan.kind === 'round' || upperPlan.kind === 'corner') {
      const aPoly = planVisiblePolyline(upperPlan, bd.sides);
      for (let y = 6; y < lowerH - 1; y += 6) ringLedge(fine, 'roof', aPoly, y, 0.2, 0.14, trimBase, false);
    }
    windowDepth(fine, front, upperPlan, floor0 > 0 ? floor0 : 0, floor0 > 0 ? 3 : 4, lowerH, trimBase, { skipSills: false });
    const railStyle = s % 3;
    const curvedFront = (s & 1) === 1;
    const bDepth = 1.03;
    /** @type {[number, number][]} */
    const wings = [];
    if (upperPlan.bay) {
      if (-upperPlan.bay.half - upperPlan.frontStraight[0] > 1.3) wings.push([upperPlan.frontStraight[0] + 0.15, -upperPlan.bay.half - 0.1]);
      if (upperPlan.frontStraight[1] - upperPlan.bay.half > 1.3) wings.push([upperPlan.bay.half + 0.1, upperPlan.frontStraight[1] - 0.15]);
    } else {
      if (x0 - upperPlan.frontStraight[0] > 1.2) wings.push([upperPlan.frontStraight[0] + 0.2, x0 - 0.1]);
      if (upperPlan.frontStraight[1] - x1 > 1.2) wings.push([x1 + 0.1, upperPlan.frontStraight[1] - 0.2]);
    }
    const slabTop = shadeRgb(0xd0cbc0, 1.06);
    const slabBot = shadeRgb(0xa49f94, 0.68);
    const slabEdge = shadeRgb(0xc2bdb2, 0.94);
    const dripCol = shadeRgb(0x706c64, 0.72);
    const panelOut = shadeRgb(0xc6c1b6, 0.94);
    const panelIn = shadeRgb(0x9a968c, 0.78);
    const capCol = shadeRgb(0xdcd7cc, 1.12);
    const barCol = shadeRgb(0x3a3e44, 1.0);
    const barDark = shadeRgb(0x282c32, 0.85);
    const glassOut = shadeRgb(0x2e3f4e, 0.95);
    const glassIn = shadeRgb(0x202b36, 0.82);
    const postCol = shadeRgb(0x7c828a, 1.02);
    for (let y = 6; y < lowerH - 1; y += 3) {
      for (let wi = 0; wi < wings.length; wi++) {
        const [wx0, wx1] = wings[wi];
        const ww = wx1 - wx0;
        const poly = balconyPolyline(wx0, wx1, hd, bDepth, curvedFront);
        const outer = poly.slice(1, poly.length - 1);
        const ctr = /** @type {V2} */ ([(wx0 + wx1) * 0.5, hd]);
        capRing(b, 'roof', poly, y, 0xd0cbc0, true, ctr, true);
        capRing(b, 'roof', poly, y - 0.18, 0xa49f94, false, ctr, true);
        for (let i = 0; i < poly.length - 1; i++) {
          const a = poly[i];
          const c = poly[i + 1];
          vquad(b, 'roof', [a[0], y - 0.18, a[1]], [c[0], y - 0.18, c[1]], [c[0], y, c[1]], [a[0], y, a[1]], slabEdge, slabEdge, slabTop, slabTop);
        }
        for (let i = 0; i < outer.length - 1; i++) {
          const a = outer[i];
          const c = outer[i + 1];
          vquad(fine, 'roof', [a[0], y - 0.22, a[1]], [c[0], y - 0.22, c[1]], [c[0], y - 0.18, c[1]], [a[0], y - 0.18, a[1]], dripCol, dripCol, slabBot, slabBot);
        }
        if (railStyle === 0) {
          const rIn = insetArc(outer, 0.1);
          for (let i = 0; i < outer.length - 1; i++) {
            const a = outer[i];
            const c = outer[i + 1];
            const ia = rIn[i];
            const ic = rIn[i + 1];
            vquad(b, 'roof', [a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + 0.96, c[1]], [a[0], y + 0.96, a[1]], panelOut, panelOut, capCol, capCol);
            vquad(b, 'roof', [ic[0], y, ic[1]], [ia[0], y, ia[1]], [ia[0], y + 0.96, ia[1]], [ic[0], y + 0.96, ic[1]], panelIn, panelIn, panelIn, panelIn);
          }
          ringLedge(fine, 'roof', outer, y + 0.995, 0.07, 0.025, 0xdcd7cc, false);
          ringLedge(fine, 'roof', rIn.slice().reverse(), y + 0.995, 0.07, 0.025, 0xcac5ba, false);
          for (let i = 0; i < outer.length - 1; i++) {
            const a = outer[i];
            const c = outer[i + 1];
            const ia = rIn[i];
            const ic = rIn[i + 1];
            vquad(fine, 'roof', [ia[0], y + 1.03, ia[1]], [a[0], y + 1.03, a[1]], [c[0], y + 1.03, c[1]], [ic[0], y + 1.03, ic[1]], capCol, capCol, capCol, capCol);
          }
          for (const [endPt, inPt, flip] of /** @type {[V2, V2, boolean][]} */ ([[poly[0], poly[1], false], [poly[poly.length - 1], poly[poly.length - 2], true]])) {
            if (!flip) {
              vquad(b, 'roof', [endPt[0], y, endPt[1]], [inPt[0], y, inPt[1]], [inPt[0], y + 0.96, inPt[1]], [endPt[0], y + 0.96, endPt[1]], panelOut, panelOut, capCol, capCol);
              vquad(b, 'roof', [inPt[0], y, inPt[1]], [endPt[0], y, endPt[1]], [endPt[0], y + 0.96, endPt[1]], [inPt[0], y + 0.96, inPt[1]], panelIn, panelIn, panelIn, panelIn);
            } else {
              vquad(b, 'roof', [inPt[0], y, inPt[1]], [endPt[0], y, endPt[1]], [endPt[0], y + 0.96, endPt[1]], [inPt[0], y + 0.96, inPt[1]], panelOut, panelOut, capCol, capCol);
              vquad(b, 'roof', [endPt[0], y, endPt[1]], [inPt[0], y, inPt[1]], [inPt[0], y + 0.96, inPt[1]], [endPt[0], y + 0.96, endPt[1]], panelIn, panelIn, panelIn, panelIn);
            }
          }
        } else if (railStyle === 1) {
          for (let i = 0; i < outer.length - 1; i++) {
            const a = outer[i];
            const c = outer[i + 1];
            const dx = c[0] - a[0];
            const dz = c[1] - a[1];
            const len = Math.hypot(dx, dz);
            tubeSeg(fine, 'roof', [a[0], y + 0.98, a[1]], [c[0], y + 0.98, c[1]], 0.032, 0.032, 6, 0x464a50, { caps: false });
            vquad(fine, 'roof', [a[0], y + 0.08, a[1]], [c[0], y + 0.08, c[1]], [c[0], y + 0.13, c[1]], [a[0], y + 0.13, a[1]], barCol, barCol, barCol, barCol);
            vquad(fine, 'roof', [c[0], y + 0.08, c[1]], [a[0], y + 0.08, a[1]], [a[0], y + 0.13, a[1]], [c[0], y + 0.13, c[1]], barDark, barDark, barDark, barDark);
            const bars = Math.max(1, Math.floor(len / 0.35));
            const tx = (dx / len) * 0.015;
            const tz = (dz / len) * 0.015;
            for (let k = 0; k <= bars; k++) {
              if (i > 0 && k === 0) continue;
              const t = k / bars;
              const px = a[0] + dx * t;
              const pz = a[1] + dz * t;
              vquad(fine, 'roof', [px - tx, y + 0.1, pz - tz], [px + tx, y + 0.1, pz + tz], [px + tx, y + 0.96, pz + tz], [px - tx, y + 0.96, pz - tz], barCol, barCol, barCol, barCol);
              vquad(fine, 'roof', [px + tx, y + 0.1, pz + tz], [px - tx, y + 0.1, pz - tz], [px - tx, y + 0.96, pz - tz], [px + tx, y + 0.96, pz + tz], barDark, barDark, barDark, barDark);
            }
          }
          tubeSeg(fine, 'roof', [poly[0][0], y + 0.98, poly[0][1]], [poly[1][0], y + 0.98, poly[1][1]], 0.032, 0.032, 6, 0x464a50, { caps: false });
          tubeSeg(fine, 'roof', [poly[poly.length - 2][0], y + 0.98, poly[poly.length - 2][1]], [poly[poly.length - 1][0], y + 0.98, poly[poly.length - 1][1]], 0.032, 0.032, 6, 0x464a50, { caps: false });
        } else {
          for (let i = 0; i < outer.length - 1; i++) {
            const a = outer[i];
            const c = outer[i + 1];
            const dx = c[0] - a[0];
            const dz = c[1] - a[1];
            const len = Math.hypot(dx, dz);
            const [nx, nz] = edgeNormal(a, c);
            vquad(fine, 'roof', [a[0], y + 0.1, a[1]], [c[0], y + 0.1, c[1]], [c[0], y + 0.94, c[1]], [a[0], y + 0.94, a[1]], glassOut, glassOut, glassOut, glassOut);
            vquad(fine, 'roof', [c[0], y + 0.1, c[1]], [a[0], y + 0.1, a[1]], [a[0], y + 0.94, a[1]], [c[0], y + 0.94, c[1]], glassIn, glassIn, glassIn, glassIn);
            vquad(fine, 'roof', [a[0] + nx * 0.02, y + 0.94, a[1] + nz * 0.02], [c[0] + nx * 0.02, y + 0.94, c[1] + nz * 0.02], [c[0] + nx * 0.02, y + 1.0, c[1] + nz * 0.02], [a[0] + nx * 0.02, y + 1.0, a[1] + nz * 0.02], postCol, postCol, postCol, postCol);
            vquad(fine, 'roof', [c[0] - nx * 0.02, y + 0.94, c[1] - nz * 0.02], [a[0] - nx * 0.02, y + 0.94, a[1] - nz * 0.02], [a[0] - nx * 0.02, y + 1.0, a[1] - nz * 0.02], [c[0] - nx * 0.02, y + 1.0, c[1] - nz * 0.02], barDark, barDark, barDark, barDark);
            const posts = Math.max(2, Math.floor(len / 1.5) + 1);
            const tx = (dx / len) * 0.025;
            const tz = (dz / len) * 0.025;
            for (let k = 0; k < posts; k++) {
              if (i > 0 && k === 0) continue;
              const t = k / (posts - 1);
              const px = a[0] + dx * t + nx * 0.015;
              const pz = a[1] + dz * t + nz * 0.015;
              vquad(fine, 'roof', [px - tx, y, pz - tz], [px + tx, y, pz + tz], [px + tx, y + 0.98, pz + tz], [px - tx, y + 0.98, pz - tz], postCol, postCol, postCol, postCol);
              vquad(fine, 'roof', [px + tx, y, pz + tz], [px - tx, y, pz - tz], [px - tx, y + 0.98, pz - tz], [px + tx, y + 0.98, pz + tz], barDark, barDark, barDark, barDark);
            }
          }
          for (const [e0, e1] of /** @type {[V2, V2][]} */ ([[poly[0], poly[1]], [poly[poly.length - 2], poly[poly.length - 1]]])) {
            vquad(fine, 'roof', [e0[0], y + 0.1, e0[1]], [e1[0], y + 0.1, e1[1]], [e1[0], y + 0.94, e1[1]], [e0[0], y + 0.94, e0[1]], glassOut, glassOut, glassOut, glassOut);
            vquad(fine, 'roof', [e1[0], y + 0.1, e1[1]], [e0[0], y + 0.1, e0[1]], [e0[0], y + 0.94, e0[1]], [e1[0], y + 0.94, e1[1]], glassIn, glassIn, glassIn, glassIn);
          }
        }
        const flats = Math.floor(ww / 6);
        for (let f = 1; f < flats; f++) {
          const px = wx0 + (f / flats) * ww;
          vquad(fine, 'roof', [px, y, hd], [px, y, hd + bDepth - 0.15], [px, y + 2.5, hd + bDepth - 0.15], [px, y + 2.5, hd], shadeRgb(0xcac4b8, 0.8), shadeRgb(0xcac4b8, 0.9), shadeRgb(0xcac4b8, 0.85), shadeRgb(0xcac4b8, 0.78));
          vquad(fine, 'roof', [px, y, hd + bDepth - 0.15], [px, y, hd], [px, y + 2.5, hd], [px, y + 2.5, hd + bDepth - 0.15], shadeRgb(0xcac4b8, 0.8), shadeRgb(0xcac4b8, 0.9), shadeRgb(0xcac4b8, 0.85), shadeRgb(0xcac4b8, 0.78));
        }
        if (((s + Math.round(y) * 7 + wi * 3) >>> 0) % 4 === 0 && ww > 1.6) {
          balconyProp(fine, ((s + Math.round(y) + wi) >>> 0) % 3, wx0, wx1, hd, bDepth, y, s + wi + Math.round(y));
        }
      }
    }
    const roofPlan = setPlan ?? upperPlan;
    if (h > 9) rooftop(b, rng, (roofPlan.bounds.x1 - roofPlan.bounds.x0) * 0.5, (roofPlan.bounds.z1 - roofPlan.bounds.z0) * 0.5, h, { detailed: true, fine, ring: roofPlan });
    downpipe(fine, groundPlan.frontStraight[0] + 0.22, groundPlan.frontZ + 0.08, 0, lowerH);
    if (bd.sign >= 0) sign(b, rng, bd, hw, hd, lowerH, true);
    return;
  }

  const [fx0, fx1] = groundPlan.frontStraight;
  const np = Math.max(2, Math.floor((fx1 - fx0) / 6) + 1);
  for (let i = 0; i < np; i++) {
    const px = fx0 + 0.22 + (i / (np - 1)) * Math.max(0, fx1 - fx0 - 0.44);
    frontPier(b, 'roof', px, hd, 0.4, 0.25, 0, Math.min(lowerH, upperPlan.bay ? 4.5 : lowerH), trimBase);
  }
  for (const side of [-1, 1]) {
    const full = !!(side > 0 ? bd.sides?.[1] : bd.sides?.[0]);
    const cutF = side > 0 ? groundPlan.cRight : groundPlan.cLeft;
    const zMin = full ? -hd + groundPlan.cBack : Math.max(-hd + groundPlan.cBack, hd - SIDE_DETAIL);
    const zMax = hd - cutF;
    const stepSide = upperPlan.step && upperPlan.step.side === side ? 4.2 : lowerH;
    if (full && zMax > zMin + 1) {
      const nps = Math.max(2, Math.floor((zMax - zMin) / 6) + 1);
      for (let i = 0; i < nps; i++) {
        const pz = zMin + (i / (nps - 1)) * (zMax - zMin);
        const ph = upperPlan.step && upperPlan.step.side === side && pz > upperPlan.step.zCut ? stepSide : lowerH;
        sidePier(b, 'roof', side * hw, side, pz, 0.4, 0.25, 0, ph, trimBase);
      }
    } else if (zMax > zMin + 0.35) {
      sidePier(b, 'roof', side * hw, side, Math.max(zMin + 0.3, zMax - 0.35), 0.4, 0.25, 0, stepSide, trimBase);
    }
  }
  const hasStair = bd.seed % 4 === 0 && lowerH >= 9 && hd >= 4;
  const blockPoly = planVisiblePolyline(upperPlan, bd.sides);
  if (lowerH >= 30) {
    if (!(upperPlan.kind === 'round' && canSetback && hasStair)) {
      const midY = Math.round((lowerH * 0.5) / 3) * 3;
      ringLedge(fine, 'roof', blockPoly, midY, 0.26, 0.18, trimBase, false, false);
    }
  } else {
    for (let y = 6; y < lowerH - 0.6; y += 6) {
      ringLedge(fine, 'roof', blockPoly, y, 0.26, 0.18, trimBase, false, y <= 15);
    }
  }
  ringLedge(b, 'roof', blockPoly, lowerH - 0.22, 0.44, 0.34, trimBase, false, true);
  windowDepth(fine, front, upperPlan, floor0 > 0 ? floor0 : 0, floor0 > 0 ? 3 : 4, lowerH, trimBase);
  downpipe(fine, groundPlan.frontStraight[0] + 0.22, groundPlan.frontZ + 0.08, 0, lowerH);

  if (hasStair) {
    let side = bd.seed % 8 === 0 ? 1 : -1;
    if (upperPlan.step && upperPlan.step.side === side) side = -side;
    const cutF = side > 0 ? upperPlan.cRight : upperPlan.cLeft;
    const xs = side * hw;
    const xo = side * (hw + 0.54);
    const sz1 = hd - Math.max(0.8, cutF + 0.2);
    const sz0 = Math.max(-hd + groundPlan.cBack + 0.3, sz1 - 4.4);
    if (sz1 - sz0 > 1.8) {
      const ch = 0.16;
      const steel = shadeRgb(0x4a4e54, 0.95);
      const steelBot = shadeRgb(0x303338, 0.72);
      const rail = shadeRgb(0x686d74, 1.05);
      const railDark = shadeRgb(0x484c52, 0.85);
      const topY = Math.floor((lowerH - 0.5) / 3) * 3;
      const sLen = sz1 - sz0;
      for (let y = 3; y < lowerH - 0.5; y += 3) {
        const land = /** @type {V2[]} */ (side > 0
          ? [[xs, sz0], [xo - ch, sz0], [xo, sz0 + ch], [xo, sz1 - ch], [xo - ch, sz1], [xs, sz1]]
          : [[xs, sz1], [xo + ch, sz1], [xo, sz1 - ch], [xo, sz0 + ch], [xo + ch, sz0], [xs, sz0]]);
        const ctr = /** @type {V2} */ ([xs, (sz0 + sz1) * 0.5]);
        capRing(b, 'roof', land, y, 0x4a4e54, true, ctr, true);
        capRing(b, 'roof', land, y - 0.1, 0x303338, false, ctr, true);
        const lowFloor = y <= 12;
        if (lowFloor) {
          for (let i = 1; i < 4; i++) {
            const a = land[i];
            const c = land[i + 1];
            vquad(fine, 'roof', [a[0], y + 0.82, a[1]], [c[0], y + 0.82, c[1]], [c[0], y + 0.9, c[1]], [a[0], y + 0.9, a[1]], rail, rail, rail, rail);
            vquad(fine, 'roof', [c[0], y + 0.82, c[1]], [a[0], y + 0.82, a[1]], [a[0], y + 0.9, a[1]], [c[0], y + 0.9, c[1]], railDark, railDark, railDark, railDark);
            vquad(fine, 'roof', [a[0], y + 0.42, a[1]], [c[0], y + 0.42, c[1]], [c[0], y + 0.48, c[1]], [a[0], y + 0.48, a[1]], rail, rail, rail, rail);
            vquad(fine, 'roof', [c[0], y + 0.42, c[1]], [a[0], y + 0.42, a[1]], [a[0], y + 0.48, a[1]], [c[0], y + 0.48, c[1]], railDark, railDark, railDark, railDark);
          }
        } else {
          const a = land[2];
          const c = land[3];
          vquad(fine, 'roof', [a[0], y + 0.82, a[1]], [c[0], y + 0.82, c[1]], [c[0], y + 0.9, c[1]], [a[0], y + 0.9, a[1]], rail, rail, rail, rail);
          vquad(fine, 'roof', [c[0], y + 0.82, c[1]], [a[0], y + 0.82, a[1]], [a[0], y + 0.9, a[1]], [c[0], y + 0.9, c[1]], railDark, railDark, railDark, railDark);
        }
        const fxa = side > 0 ? xs + 0.04 : xo - 0.04;
        const fxb = side > 0 ? xo - 0.04 : xs - 0.04;
        const treads = lowFloor ? 5 : 2;
        for (let t = 1; t <= treads; t++) {
          const frac = t / (treads + 1);
          const ty = y - 3 + frac * 3;
          const tz = sz0 + frac * sLen;
          const td = 0.22;
          vquad(fine, 'roof', [fxa, ty, tz + td], [fxb, ty, tz + td], [fxb, ty, tz - td], [fxa, ty, tz - td], steel, steel, steel, steel);
          vquad(fine, 'roof', [fxa, ty - 0.04, tz - td], [fxb, ty - 0.04, tz - td], [fxb, ty - 0.04, tz + td], [fxa, ty - 0.04, tz + td], steelBot, steelBot, steelBot, steelBot);
        }
        if (side > 0) {
          vquad(fine, 'roof', [xo - 0.03, y - 3, sz0], [xo - 0.03, y - 3, sz0 + 0.22], [xo - 0.03, y, sz1], [xo - 0.03, y, sz1 - 0.22], steel, steel, steel, steel);
          vquad(fine, 'roof', [xo - 0.05, y - 3, sz0 + 0.22], [xo - 0.05, y - 3, sz0], [xo - 0.05, y, sz1 - 0.22], [xo - 0.05, y, sz1], steelBot, steelBot, steelBot, steelBot);
        } else {
          vquad(fine, 'roof', [xo + 0.03, y - 3, sz0 + 0.22], [xo + 0.03, y - 3, sz0], [xo + 0.03, y, sz1 - 0.22], [xo + 0.03, y, sz1], steel, steel, steel, steel);
          vquad(fine, 'roof', [xo + 0.05, y - 3, sz0], [xo + 0.05, y - 3, sz0 + 0.22], [xo + 0.05, y, sz1], [xo + 0.05, y, sz1 - 0.22], steelBot, steelBot, steelBot, steelBot);
        }
      }
      if (topY >= 3) {
        const cx = side * (hw + 0.56);
        for (const f of [0.15, 0.5, 0.85]) {
          const cz = sz0 + sLen * f;
          vquad(fine, 'roof', [cx, 0.2, cz - 0.025], [cx, 0.2, cz + 0.025], [cx, topY + 0.9, cz + 0.025], [cx, topY + 0.9, cz - 0.025], rail, rail, rail, rail);
          vquad(fine, 'roof', [cx, 0.2, cz + 0.025], [cx, 0.2, cz - 0.025], [cx, topY + 0.9, cz - 0.025], [cx, topY + 0.9, cz + 0.025], railDark, railDark, railDark, railDark);
        }
      }
    }
  }

  const maxAc = hasStair ? 0 : 10;
  let ac = 0;
  const acStart = upperPlan.frontStraight[0] + 0.6;
  const acEnd = upperPlan.frontStraight[1] - 0.6;
  const bays = Math.max(0, Math.floor((acEnd - acStart) / 3));
  for (let y = 4.9; y < lowerH - 1.2 && ac < maxAc; y += 3) {
    for (let i = 0; i < bays && ac < maxAc; i++) {
      if ((i + Math.round(y) + bd.seed) % 6 !== 0) continue;
      const ax = acStart + 1.5 + i * 3;
      if (ax > acEnd - 0.4) continue;
      if (upperPlan.bay && Math.abs(ax) < upperPlan.bay.half + 0.4) continue;
      boxFaces(fine, 'roof', ax, y, hd + 0.17, 0.72, 0.48, 0.34, { back: false, base: 0xd4d4cc });
      ac++;
    }
  }

  const roofPlan = setPlan ?? upperPlan;
  if (h > 9) rooftop(b, rng, (roofPlan.bounds.x1 - roofPlan.bounds.x0) * 0.5, (roofPlan.bounds.z1 - roofPlan.bounds.z0) * 0.5, h, { detailed: true, fine, ring: roofPlan });
  if (bd.sign >= 0) sign(b, rng, bd, hw, hd, lowerH, true);
}

/**
 * Warehouses, sheds, garages and factories: ribs every 5 m on front and first 6 m of sides,
 * door frames 0.25 m proud with canopies, downpipes, and roof vents.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function shed(b, rng, bd, hw, hd) {
  const h = bd.h;
  const tint = rng.pick(METAL_TINTS);
  walls(b, 'metal', hw, hd, h, (len, hh) => [0, 0, len / 6, hh / 6], tint, { underShade: true });

  const ribStep = Math.max(5, bd.w / 14);
  for (let x = -hw + 0.4; x <= hw - 0.3; x += ribStep) {
    frontPier(b, 'metal', x, hd, 0.22, 0.18, 0, h, tint);
  }
  const zMin = Math.max(-hd + 0.4, hd - SIDE_DETAIL);
  for (const side of [-1, 1]) {
    const full = !!(side > 0 ? bd.sides?.[1] : bd.sides?.[0]);
    if (!full) {
      sidePier(b, 'metal', side * hw, side, Math.max(zMin + 0.4, hd - 0.6), 0.22, 0.18, 0, h, tint);
      if (hd - zMin > 4.5) sidePier(b, 'metal', side * hw, side, zMin + 0.4, 0.22, 0.18, 0, h, tint);
      continue;
    }
    const sideStep = Math.max(5, bd.d / 8);
    for (let z = -hd + 0.6; z <= hd - 0.5; z += sideStep) {
      sidePier(b, 'metal', side * hw, side, z, 0.22, 0.18, 0, h, tint);
    }
    const xOut = side * (hw + 0.06);
    const dHalf = 0.6;
    const dTop = Math.min(2.2, h - 0.6);
    b.setColor(0xb4b8bc);
    if (side > 0) b.quad('shutter', [xOut, 0.05, dHalf], [xOut, 0.05, -dHalf], [xOut, dTop, -dHalf], [xOut, dTop, dHalf], [0, 0, 1, 1]);
    else b.quad('shutter', [xOut, 0.05, -dHalf], [xOut, 0.05, dHalf], [xOut, dTop, dHalf], [xOut, dTop, -dHalf], [0, 0, 1, 1]);
    sidePier(b, 'roof', side * hw, side, -dHalf - 0.08, 0.16, 0.18, 0, dTop + 0.14, 0x5c6066);
    sidePier(b, 'roof', side * hw, side, dHalf + 0.08, 0.16, 0.18, 0, dTop + 0.14, 0x5c6066);
    sideLedge(b, 'roof', side * hw, side, -dHalf - 0.16, dHalf + 0.16, dTop + 0.14, 0.16, 0.35, 0x4c5056, true);
    if (h >= 3.8) {
      const wy0 = h - 1.5;
      const wy1 = h - 0.7;
      const wx = side * (hw + 0.05);
      const gc = shadeRgb(0x22303e, 0.95);
      const gcHi = shadeRgb(0x364a5e, 1.05);
      for (let wz = -hd + 2.5; wz <= hd - 2.5; wz += 6) {
        if (side > 0) vquad(b, 'roof', [wx, wy0, wz + 1.5], [wx, wy0, wz - 1.5], [wx, wy1, wz - 1.5], [wx, wy1, wz + 1.5], gc, gc, gcHi, gcHi);
        else vquad(b, 'roof', [wx, wy0, wz - 1.5], [wx, wy0, wz + 1.5], [wx, wy1, wz + 1.5], [wx, wy1, wz - 1.5], gc, gc, gcHi, gcHi);
      }
    }
    const vy = Math.min(h - 2.2, 3.2);
    if (vy > 1.2) {
      for (let vz = -hd + 3.5; vz <= hd - 3.5; vz += 10) {
        if (Math.abs(vz) < 2.0) continue;
        boxFaces(b, 'roof', side * (hw + 0.075), vy, vz, 0.15, 0.6, 0.8, {
          left: side < 0, right: side > 0, back: true, front: true, top: true, bottom: true, base: 0x767a80,
        });
      }
    }
  }

  for (const side of [-1, 1]) {
    const px = side * (hw - 0.14);
    b.setColor(0x464a50);
    b.cylinder('roof', px, h / 2, hd + 0.12, 0.06, h, 4, 'y', { caps: false });
    boxFaces(b, 'roof', px, 0.2, hd + 0.19, 0.12, 0.2, 0.16, { back: false, bottom: false, base: 0x3a3e44 });
  }

  const garage = bd.kind === 'garage';
  const doors = garage ? Math.max(2, Math.floor(bd.w / 6)) : bd.kind === 'warehouse' ? Math.max(1, Math.min(3, Math.floor(bd.w / 18))) : 1;
  const dw = garage ? 3.6 : 5;
  const dh = garage ? 3.2 : Math.min(4.6, h - 0.8);
  const span = bd.w / doors;
  for (let i = 0; i < doors; i++) {
    const cx = -hw + span * (i + 0.5);
    b.setColor(garage ? 0xd8dadc : 0xb4b8bc);
    b.quad('shutter', [cx - dw / 2, 0.05, hd + 0.06], [cx + dw / 2, 0.05, hd + 0.06], [cx + dw / 2, dh, hd + 0.06], [cx - dw / 2, dh, hd + 0.06], [0, 0, 1, 1]);
    frontPier(b, 'roof', cx - dw / 2 - 0.12, hd, 0.24, 0.25, 0, dh + 0.18, 0x5c6066);
    frontPier(b, 'roof', cx + dw / 2 + 0.12, hd, 0.24, 0.25, 0, dh + 0.18, 0x5c6066);
    frontLedge(b, 'roof', cx - dw / 2 - 0.24, cx + dw / 2 + 0.24, dh + 0.18, 0.2, hd, 0.56, 0x4c5056);
    if (garage) {
      b.setColor(0xfff2c8);
      b.box('band', cx, dh + 0.42, hd + 0.22, 0.9, 0.12, 0.24);
    }
  }

  b.setColor(0x5b6066);
  if (bd.roof === 'saw') {
    const n = Math.max(2, Math.round(bd.d / 7));
    const step = bd.d / n;
    for (let i = 0; i < n; i++) {
      const z0 = -hd + i * step;
      const z1 = z0 + step;
      b.setColor(0x5b6066);
      b.quad('roof', [-hw, h, z0], [hw, h, z0], [hw, h + 2.2, z1], [-hw, h + 2.2, z1]);
      b.setColor(0x2c3a48);
      b.quad('roof', [hw, h, z1], [-hw, h, z1], [-hw, h + 2.2, z1], [hw, h + 2.2, z1]);
    }
    for (const vx of [-hw * 0.4, hw * 0.35]) {
      boxFaces(b, 'roof', vx, h + 1.45, 0, 0.9, 0.7, 0.9, { bottom: false, base: 0x767a80 });
    }
  } else if (garage && bd.seed % 3) {
    // A barrel roof, its sheet a little over the walls.
    const n = 10;
    const [rise, o] = [bd.d * 0.17, 0.35];
    const at = (/** @type {number} */ i) => {
      const a = (i / n) * Math.PI;
      // The back stays flat: another building may stand against it.
      return [Math.max(-hd, Math.cos(a) * (hd + o)), h + 0.04 + Math.sin(a) * rise];
    };
    for (let i = 0; i < n; i++) {
      const [[z0, y0], [z1, y1]] = [at(i), at(i + 1)];
      b.setColor(_c2.setRGB(...shadeRgb(0x656b72, 0.8 + 0.4 * Math.sin(((i + 0.5) / n) * Math.PI))));
      b.quad('metal', [-hw - o, y0, z0], [hw + o, y0, z0], [hw + o, y1, z1], [-hw - o, y1, z1], [0, i * 0.3, bd.w / 5, i * 0.3 + 0.3]);
      const c = shadeRgb(tint, 0.92);
      const e = shadeRgb(0x3c4046, 1);
      for (const s of [1, -1]) {
        const [p, q] = [Math.max(-hd, Math.min(hd, z0)), Math.max(-hd, Math.min(hd, z1))];
        vquad(b, 'roof', [s * hw, h - 0.02, p], [s * hw, h - 0.02, q], [s * hw, y1 - 0.02, q], [s * hw, y0 - 0.02, p], c, c, c, c);
        vquad(b, 'roof', [s * (hw + o), y0 - 0.16, z0], [s * (hw + o), y1 - 0.16, z1], [s * (hw + o), y1, z1], [s * (hw + o), y0, z0], e, e, e, e);
      }
    }
    for (const s of [1, -1]) {
      b.setColor(0x3c4046);
      if (s > 0) b.cylinder('roof', 0, h + 0.02, hd + o, 0.09, bd.w + 2 * o, 8, 'x');
      b.setColor(0x9aa0a4);
      b.cylinder('roof', s * hw * 0.45, h + rise + 0.25, 0, 0.32, 0.55, 12, 'y');
      ball(b, 'roof', s * hw * 0.45, h + rise + 0.55, 0, 0.4, 0xb4b9bc, { flat: 0.6 });
    }
  } else {
    const ridge = h + Math.min(2.4, bd.d * 0.08);
    b.quad('roof', [-hw, h, hd], [hw, h, hd], [hw, ridge, 0], [-hw, ridge, 0]);
    b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, ridge, 0], [hw, ridge, 0]);
    b.setColor(tint);
    b.tri('metal', [hw, h, hd], [hw, h, -hd], [hw, ridge, 0], [0, 0], [hd / 3, 0], [hd / 6, (ridge - h) / 6]);
    b.tri('metal', [-hw, h, -hd], [-hw, h, hd], [-hw, ridge, 0], [0, 0], [hd / 3, 0], [hd / 6, (ridge - h) / 6]);
    const vents = bd.kind === 'warehouse' ? 3 : 2;
    for (let i = 0; i < vents; i++) {
      const vx = -hw * 0.5 + (i / Math.max(1, vents - 1)) * hw;
      boxFaces(b, 'roof', vx, ridge + 0.35, 0, 0.9, 0.7, 0.9, { bottom: false, base: 0x767a80 });
    }
  }
  if (bd.kind === 'factory') {
    b.setColor(0x8a8c8e);
    b.cylinder('roof', hw - 3, h + 7, -hd + 3, 0.9, 14, 8, 'y', { caps: false });
  }
}

/**
 * Konbini: 0.5 m fascia box round three sides (back stays flat), 0.55 m real recess behind the
 * glass, three recycling bins and a bike rack inside the 0.6 m front limit.
 * @param {MeshBuilder} b @param {Building} bd @param {number} hw @param {number} hd
 */
function konbiniBox(b, bd, hw, hd) {
  const h = bd.h;
  const setback = 0.55;
  walls(b, 'wall', hw, hd, h, (len, hh) => [0, 0.5, len / FACADE, 0.5 + hh / FACADE], 0xf2f2ee, { front0: 2.95, underShade: true });
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, h, hd], [hw, h, hd]);

  const zBack = hd - setback;
  const pierW = 0.95;
  vquad(b, 'roof', [-hw, 0, hd], [-hw + pierW, 0, hd], [-hw + pierW, 2.95, hd], [-hw, 2.95, hd], shadeRgb(0xf0f0ec, 0.75), shadeRgb(0xf0f0ec, 0.75), shadeRgb(0xf0f0ec, 1), shadeRgb(0xf0f0ec, 1));
  vquad(b, 'roof', [hw - pierW, 0, hd], [hw, 0, hd], [hw, 2.95, hd], [hw - pierW, 2.95, hd], shadeRgb(0xf0f0ec, 0.75), shadeRgb(0xf0f0ec, 0.75), shadeRgb(0xf0f0ec, 1), shadeRgb(0xf0f0ec, 1));
  vquad(b, 'roof', [-hw + pierW, 2.95, zBack], [hw - pierW, 2.95, zBack], [hw - pierW, 2.95, hd], [-hw + pierW, 2.95, hd], [0.06, 0.06, 0.07], [0.06, 0.06, 0.07], [0.1, 0.1, 0.11], [0.1, 0.1, 0.11]);
  vquad(b, 'roof', [-hw + pierW, 0.14, hd], [-hw + pierW, 0.14, zBack], [-hw + pierW, 2.95, zBack], [-hw + pierW, 2.95, hd], shadeRgb(0xdcdcd6, 0.68), shadeRgb(0xdcdcd6, 0.68), shadeRgb(0xdcdcd6, 0.68), shadeRgb(0xdcdcd6, 0.68));
  vquad(b, 'roof', [hw - pierW, 0.14, zBack], [hw - pierW, 0.14, hd], [hw - pierW, 2.95, hd], [hw - pierW, 2.95, zBack], shadeRgb(0xdcdcd6, 0.68), shadeRgb(0xdcdcd6, 0.68), shadeRgb(0xdcdcd6, 0.68), shadeRgb(0xdcdcd6, 0.68));
  boxFaces(b, 'roof', 0, 0.07, (zBack + hd - 0.05) / 2, (hw - pierW) * 2, 0.14, setback - 0.05, { back: false, bottom: false, left: false, right: false, base: 0x62625c });
  b.setColor(0xffffff);
  b.quad('shopfront', [-hw + pierW, 0.14, zBack], [hw - pierW, 0.14, zBack], [hw - pierW, 2.95, zBack], [-hw + pierW, 2.95, zBack], shopfrontUv(0, 0, ((hw - pierW) * 2) / 4));

  const f = 0.5;
  const fy0 = 2.95;
  const fy1 = 3.92;
  /** @type {[number, number, number][]} */
  const stripes = [[0x1aa04a, fy0, 3.28], [0xf4f4f4, 3.28, 3.58], [0x2a6ad8, 3.58, fy1]];
  for (const [c, y0, y1] of stripes) {
    b.setColor(c);
    b.quad('band', [-hw - f, y0, hd + f], [hw + f, y0, hd + f], [hw + f, y1, hd + f], [-hw - f, y1, hd + f]);
    b.quad('band', [hw + f, y0, hd + f], [hw + f, y0, -hd], [hw + f, y1, -hd], [hw + f, y1, hd + f]);
    b.quad('band', [-hw - f, y0, -hd], [-hw - f, y0, hd + f], [-hw - f, y1, hd + f], [-hw - f, y1, -hd]);
  }
  const fBot = shadeRgb(0x4a4c50, 0.68);
  const fTop = shadeRgb(0x6e7074, 1.05);
  vquad(b, 'roof', [-hw - f, fy0, hd], [hw + f, fy0, hd], [hw + f, fy0, hd + f], [-hw - f, fy0, hd + f], fBot, fBot, fBot, fBot);
  vquad(b, 'roof', [hw, fy0, -hd], [hw + f, fy0, -hd], [hw + f, fy0, hd], [hw, fy0, hd], fBot, fBot, fBot, fBot);
  vquad(b, 'roof', [-hw - f, fy0, -hd], [-hw, fy0, -hd], [-hw, fy0, hd], [-hw - f, fy0, hd], fBot, fBot, fBot, fBot);
  vquad(b, 'roof', [-hw - f, fy1, hd + f], [hw + f, fy1, hd + f], [hw + f, fy1, hd], [-hw - f, fy1, hd], fTop, fTop, fTop, fTop);
  vquad(b, 'roof', [hw + f, fy1, hd], [hw + f, fy1, -hd], [hw, fy1, -hd], [hw, fy1, hd], fTop, fTop, fTop, fTop);
  vquad(b, 'roof', [-hw, fy1, hd], [-hw, fy1, -hd], [-hw - f, fy1, -hd], [-hw - f, fy1, hd], fTop, fTop, fTop, fTop);

  for (let i = 0; i < 3; i++) {
    const bx = -hw + 1.35 + i * 0.44;
    boxFaces(b, 'roof', bx, 0.41, hd + 0.25, 0.36, 0.82, 0.42, { back: false, bottom: false, base: i === 1 ? 0x2f6aa8 : 0x628050 });
  }
  const rx = hw - 2.3;
  boxFaces(b, 'roof', rx, 0.04, hd + 0.27, 2.2, 0.08, 0.44, { bottom: false, base: 0x4e5256 });
  for (let i = 0; i < 3; i++) {
    boxFaces(b, 'roof', rx - 0.7 + i * 0.7, 0.34, hd + 0.28, 0.06, 0.56, 0.36, { bottom: false, base: 0x8e949a });
  }
  boxFaces(b, 'roof', 0, h + 0.4, -hd * 0.3, 2.2, 0.8, 1.4, { bottom: false, base: 0xc2c4be });
}

/**
 * A vertical neon sign kept inside 0.6 m below 4.5 m and 1.4 m above it (1.1 m when `tight`).
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd
 * @param {number} hw @param {number} hd @param {number} h @param {boolean} [tight]
 */
function sign(b, rng, bd, hw, hd, h, tight = false) {
  const i = bd.sign % 8;
  const sx = (rng.chance(0.5) ? 1 : -1) * Math.max(0.4, hw - 1.2);
  const tall = h >= 9.6;
  const y0 = tall ? Math.max(4.6, Math.min(5.0, h - 4.8)) : Math.max(1.0, Math.min(3.0, h - 4.4));
  const y1 = tall ? y0 + 4.4 : Math.min(h - 0.2, y0 + 4.0);
  const z0 = hd + 0.15;
  const z1 = hd + (tall ? (tight ? 1.08 : 1.25) : 0.58);
  const r = signUv(i);
  b.setColor(0xffffff);
  b.quad('sign', [sx + 0.03, y0, z1], [sx + 0.03, y0, z0], [sx + 0.03, y1, z0], [sx + 0.03, y1, z1], r);
  b.quad('sign', [sx - 0.03, y0, z0], [sx - 0.03, y0, z1], [sx - 0.03, y1, z1], [sx - 0.03, y1, z0], r);
}

/**
 * A narrow shophouse: ground floor set back 0.6 m under a lintel with side piers, box signboard
 * 0.3 m deep on brackets, awning with drop front and side cheeks, and a first-floor balcony on
 * one in three. On Kuroshio, uses the extended recessed fronts and corner side fronts.
 * @param {MeshBuilder} b @param {MeshBuilder} gf @param {ReturnType<typeof makeRng>} rng @param {Building} bd
 * @param {number} hw @param {number} hd
 * @param {{ forceFront?: import('./ground-floors.js').GroundFrontKind, forceKuroshio?: boolean, extended?: boolean, style?: string | null }} [opts]
 */
function shophouse(b, gf, rng, bd, hw, hd, opts) {
  const h = Math.max(6, Math.round(bd.h / 3) * 3) + 0.4;
  const wallCol = tileTint(rng);
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  const useKuroshio = opts?.forceKuroshio ?? KUROSHIO;
  const useEx = opts?.extended ?? KUROSHIO;
  const style = opts?.style !== undefined ? opts.style : cityStyle(bd.x, bd.z);
  walls(b, 'wallTile', hw, hd, h, (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE], wallCol, { front0: 4.2, all0: useKuroshio ? 4.2 : 0, underShade: true });
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, h, hd], [hw, h, hd]);

  if (useKuroshio) {
    const fKind = opts?.forceFront ?? selectGroundFront(bd.seed, style, 0);
    pushEdge(b, [-hw, hd], [hw, hd]);
    if (gf !== b) pushEdge(gf, [-hw, hd], [hw, hd]);
    recessedFrontEx(b, gf, fKind, bd.w, 4.2, wallCol, bd.seed, useEx);
    if (gf !== b) gf.pop();
    b.pop();
    /** @type {[V2, V2, boolean | undefined, number][]} */
    const other = [
      [[hw, hd], [hw, -hd], bd.sides?.[1], 2],
      [[hw, -hd], [-hw, -hd], false, 3],
      [[-hw, -hd], [-hw, hd], bd.sides?.[0], 1],
    ];
    for (const [ea, ec, corner, fi] of other) {
      if (corner) {
        const ck = opts?.forceFront ?? selectGroundFront(bd.seed, style, fi);
        pushEdge(b, ea, ec);
        if (gf !== b) pushEdge(gf, ea, ec);
        recessedFrontEx(b, gf, ck, Math.hypot(ec[0] - ea[0], ec[1] - ea[1]), 4.2, wallCol, bd.seed + fi * 31, useEx);
        if (gf !== b) gf.pop();
        b.pop();
      } else {
        drawBaseSegment(b, gf, ea, ec, 4.2, wallCol, bd.seed, fi, 0);
      }
    }
  } else {
    recessedGroundFloor(b, rng, -hw, hw, hd, 0.6, 4.2, false, wallCol, 0.42, bd.seed);
  }

  const i = Math.max(0, bd.sign) % 8;
  if (!useKuroshio) {
    const sw = Math.min(bd.w - 0.7, 6.2) / 2;
    for (const bx of [-sw * 0.7, sw * 0.7]) {
      boxFaces(b, 'roof', bx, 3.65, hd + 0.11, 0.1, 0.1, 0.22, { back: false, base: 0x383a3e });
    }
    boxFaces(b, 'roof', 0, 3.72, hd + 0.33, sw * 2, 0.78, 0.3, { front: false, base: 0x303236 });
    b.setColor(0xffffff);
    b.quad('shopsign', [-sw, 3.33, hd + 0.49], [sw, 3.33, hd + 0.49], [sw, 4.11, hd + 0.49], [-sw, 4.11, hd + 0.49], shopSignUv(i));

    const aw0 = -hw + 0.42;
    const aw1 = hw - 0.42;
    b.setColor(rng.pick(AWNING_TINTS));
    b.quad('awning', [aw0, 3.05, hd], [aw1, 3.05, hd], [aw1, 2.72, hd + 0.58], [aw0, 2.72, hd + 0.58], [0, 0, bd.w / 2, 1]);
    b.quad('awning', [aw0, 2.72, hd + 0.58], [aw1, 2.72, hd + 0.58], [aw1, 2.42, hd + 0.58], [aw0, 2.42, hd + 0.58], [0, 0, bd.w / 2, 0.35]);
    b.tri('awning', [aw0, 3.05, hd], [aw0, 2.72, hd + 0.58], [aw0, 2.42, hd], [0, 0], [1, 0], [0, 1]);
    b.tri('awning', [aw1, 3.05, hd], [aw1, 2.42, hd], [aw1, 2.72, hd + 0.58], [0, 0], [0, 1], [1, 0]);
  }

  if (bd.seed % 3 === 0 && h > 6) {
    const bw = Math.min(bd.w - 0.8, 5.2);
    boxFaces(b, 'roof', 0, 4.62, hd + 0.4, bw, 0.16, 0.8, { back: false, base: 0xc2bdb2, bottomK: 0.7 });
    boxFaces(b, 'roof', 0, 5.14, hd + 0.76, bw, 0.88, 0.08, { back: false, bottom: false, base: 0x42464c });
    boxFaces(b, 'roof', -bw / 2 + 0.06, 5.14, hd + 0.4, 0.08, 0.88, 0.72, { right: false, bottom: false, base: 0x42464c });
    boxFaces(b, 'roof', bw / 2 - 0.06, 5.14, hd + 0.4, 0.08, 0.88, 0.72, { left: false, bottom: false, base: 0x42464c });
  }
  if (bd.seed % 3 === 1 && h > 8) {
    const n = (bd.sign + 3) % 8;
    const sx = bd.seed % 2 ? hw - 0.45 : -hw + 0.45;
    b.setColor(0xffffff);
    b.quad('sign', [sx + 0.03, 4.55, hd + 0.75], [sx + 0.03, 4.55, hd + 0.15], [sx + 0.03, Math.min(h - 0.2, 6.95), hd + 0.15], [sx + 0.03, Math.min(h - 0.2, 6.95), hd + 0.75], signUv(n));
    b.quad('sign', [sx - 0.03, 4.55, hd + 0.15], [sx - 0.03, 4.55, hd + 0.75], [sx - 0.03, Math.min(h - 0.2, 6.95), hd + 0.75], [sx - 0.03, Math.min(h - 0.2, 6.95), hd + 0.15], signUv(n));
  }
  if (!useKuroshio) {
    if (i === 1) {
      b.setColor(0xff3a1e);
      for (const sx of [-hw + 0.65, hw - 0.65]) b.box('band', sx, 2.0, hd + 0.34, 0.36, 0.52, 0.34);
    } else if (bd.seed % 4 === 2) {
      b.setColor(0xd8402a);
      for (const sx of [-0.8, 0.8]) b.box('band', sx, 1.9, hd + 0.26, 0.3, 0.45, 0.3);
    }
  }
  let ac = 0;
  for (let y = 4.9; y < h - 1.5 && ac < 3; y += 3) {
    if (rng.chance(0.6)) {
      boxFaces(b, 'roof', rng.range(-hw + 0.9, hw - 0.9), y, hd + 0.18, 0.76, 0.5, 0.36, { back: false, base: 0xd8d8d0 });
      ac++;
    }
  }
  if (h > 9) rooftop(b, rng, hw, hd, h);
}

/**
 * Coin parking lot: marked bays, low curb and the lit P sign by the street.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function parking(b, rng, bd, hw, hd) {
  b.setColor(0xffffff);
  b.quad('lot', [-hw, 0.32, hd], [hw, 0.32, hd], [hw, 0.32, -hd], [-hw, 0.32, -hd], [0, 0, bd.w / 2.5, bd.d / 5]);
  boxFaces(b, 'roof', 0, -0.02, 0, bd.w, 0.64, bd.d, { bottom: false, base: 0x6c6a64, topK: 1.0, sideK: 0.8 });
  b.setColor(0xb8b4a8);
  b.box('roof', 0, 0.35, -hd + 0.1, bd.w, 0.18, 0.2);
  b.box('roof', -hw + 0.1, 0.35, 0, 0.2, 0.18, bd.d);
  b.box('roof', hw - 0.1, 0.35, 0, 0.2, 0.18, bd.d);
  const px = hw - 0.5;
  const pz = hd - 0.5;
  b.setColor(0x8a8e94);
  b.box('roof', px, 2.3, pz, 0.14, 4.6, 0.14);
  b.setColor(0xffffff);
  b.quad('shopsign', [px - 0.62, 3.6, pz + 0.09], [px + 0.62, 3.6, pz + 0.09], [px + 0.62, 4.6, pz + 0.09], [px - 0.62, 4.6, pz + 0.09], shopSignUv(8));
  b.quad('shopsign', [px + 0.62, 3.6, pz - 0.09], [px - 0.62, 3.6, pz - 0.09], [px - 0.62, 4.6, pz - 0.09], [px + 0.62, 4.6, pz - 0.09], shopSignUv(8));
}

/** A ball pressed flat by `flat`, its corners moved by `rough`: a boulder, a bush, a knob. @param {MeshBuilder} b @param {string} key @param {number} x @param {number} y its middle @param {number} z @param {number} r @param {number | THREE.Color} color @param {{ flat?: number, rough?: number, seed?: number, n?: number }} [o] */
function ball(b, key, x, y, z, r, color, { flat = 1, rough = 0, seed = 1, n = 8 } = {}) {
  const rows = Math.max(3, n / 2);
  const at = (/** @type {number} */ i, /** @type {number} */ j) => {
    const [lat, lon] = [(j / rows - 0.5) * Math.PI, ((i % n) / n) * Math.PI * 2];
    const k = r * (1 + rough * Math.sin(seed * 7.1 + (i % n) * 2.3 + j * 4.7) * (j > 0 && j < rows ? 1 : 0));
    return /** @type {V3} */ ([x + Math.cos(lat) * Math.cos(lon) * k, y + Math.sin(lat) * k * flat, z + Math.cos(lat) * Math.sin(lon) * k]);
  };
  const shade = (/** @type {number} */ j) => shadeRgb(color, 0.7 + 0.42 * (j / rows));
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) vquad(b, key, at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1), shade(j), shade(j), shade(j + 1), shade(j + 1));
}

/** A park bench facing +v: slats on two bent feet. @param {MeshBuilder} b @param {number} u @param {number} v @param {number} y */
function parkBench(b, u, v, y) {
  for (const [dy, dv, h, d] of [[0.44, 0.16, 0.05, 0.11], [0.45, 0.02, 0.05, 0.11], [0.45, -0.12, 0.05, 0.11], [0.64, -0.24, 0.11, 0.04], [0.8, -0.29, 0.11, 0.04]]) {
    boxFaces(b, 'roof', u, y + dy, v + dv, 1.7, h, d, { base: 0x8a5f38, topK: 1.12, sideK: 0.92 });
  }
  b.setColor(0x2c3034);
  for (const s of [-0.66, 0.66]) {
    b.cylinder('roof', u + s, y + 0.21, v + 0.14, 0.03, 0.42, 6, 'y', { caps: false });
    b.cylinder('roof', u + s, y + 0.42, v - 0.22, 0.03, 0.84, 6, 'y', { caps: false });
    b.cylinder('roof', u + s, y + 0.41, v - 0.03, 0.025, 0.4, 6, 'z', { caps: false });
  }
}

/**
 * What children find in a park: a slide, a swing or two spring riders, by the lot's seed. Its box for the collisions is `PLAY_BOX` in `buildings.js`.
 * @param {MeshBuilder} b @param {number} kind @param {number} u @param {number} v @param {number} y
 */
function playThing(b, kind, u, v, y) {
  const pipe = (/** @type {number} */ x, /** @type {number} */ py, /** @type {number} */ z, /** @type {number} */ len, /** @type {'x' | 'y' | 'z'} */ axis, r = 0.035) => b.cylinder('roof', u + x, y + py, v + z, r, len, 7, axis, { caps: false });
  if (kind === 0) {
    b.setColor(0x2f77b0);
    for (const s of [-0.32, 0.32]) {
      pipe(s, 0.75, -0.95, 1.5, 'y');
      pipe(s, 1.05, -0.4, 2.1, 'y');
      pipe(s, 2.0, -0.68, 0.6, 'z');
    }
    b.setColor(0xd8b23c);
    for (let i = 0; i < 4; i++) pipe(0, 0.3 + i * 0.32, -0.95, 0.64, 'x', 0.025);
    boxFaces(b, 'roof', u, y + 1.42, v - 0.68, 0.7, 0.06, 0.6, { base: 0xd8b23c });
    // The chute, hollow, running out level at its foot.
    const line = [[-0.38, 1.44], [0.1, 1.12], [0.6, 0.72], [1.05, 0.38], [1.4, 0.24], [1.7, 0.22]];
    for (let i = 1; i < line.length; i++) {
      const [[z0, y0], [z1, y1]] = [line[i - 1], line[i]];
      const c = shadeRgb(0xc4482f, 1.1);
      const d = shadeRgb(0xc4482f, 0.8);
      const p = (/** @type {number} */ x, /** @type {number} */ yy, /** @type {number} */ zz) => /** @type {V3} */ ([u + x, y + yy, v + zz]);
      vquad(b, 'roof', p(-0.24, y0, z0), p(-0.24, y1, z1), p(0.24, y1, z1), p(0.24, y0, z0), c, c, c, c);
      for (const s of [1, -1]) {
        vquad(b, 'roof', p(s * 0.24, y0, z0), p(s * 0.24, y1, z1), p(s * 0.32, y1 + 0.18, z1), p(s * 0.32, y0 + 0.18, z0), d, d, c, c);
        vquad(b, 'roof', p(s * 0.32, y0 + 0.18, z0), p(s * 0.32, y1 + 0.18, z1), p(s * 0.24, y1, z1), p(s * 0.24, y0, z0), d, d, d, d);
      }
    }
  } else if (kind === 1) {
    b.setColor(0x3f8a5a);
    pipe(0, 2.1, 0, 2.7, 'x', 0.045);
    for (const s of [-1.35, 1.35]) for (const w of [-0.45, 0.45]) {
      b.push(u + s, y + 1.05, v + w);
      b.pushMatrix(new THREE.Matrix4().makeRotationX(w * 0.95));
      b.cylinder('roof', 0, 0, 0, 0.04, 2.28, 7, 'y', { caps: false });
      b.pop();
      b.pop();
    }
    for (const s of [-0.6, 0.6]) {
      b.setColor(0x8a8e94);
      for (const e of [-0.2, 0.2]) pipe(s + e, 1.28, 0, 1.62, 'y', 0.012);
      boxFaces(b, 'roof', u + s, y + 0.47, v, 0.48, 0.05, 0.2, { base: 0xb0402c });
    }
  } else {
    for (const [s, color] of /** @type {[number, number][]} */ ([[-0.7, 0xd8963c], [0.7, 0x4a90c0]])) {
      b.setColor(0x44484e);
      for (let i = 0; i < 4; i++) b.cylinder('roof', u + s, y + 0.06 + i * 0.08, v, 0.13, 0.035, 9, 'y');
      ball(b, 'roof', u + s, y + 0.58, v, 0.27, color, { flat: 0.8 });
      ball(b, 'roof', u + s, y + 0.84, v + 0.25, 0.16, color, { n: 6 });
      b.setColor(0x2c3034);
      pipe(s, 0.86, 0.1, 0.46, 'x', 0.02);
    }
  }
}

/**
 * A small park of 8 to 13 m: a lawn that swells a little behind a stone curb, a trodden path, a bench or boulders, something to play or a flower bed.
 * The trees, the hedges and the grass are real plants (`greenery.js`).
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function garden(b, rng, bd, hw, hd) {
  boxFaces(b, 'roof', 0, 0, 0, bd.w, 0.64, bd.d, { bottom: false, top: false, base: 0x8b877c, sideK: 0.9 });
  const n = 8;
  const swell = (/** @type {number} */ i, /** @type {number} */ j) => 0.325 + 0.17 * Math.sin((i / n) * Math.PI) * Math.sin((j / n) * Math.PI);
  const at = (/** @type {number} */ i, /** @type {number} */ j) => /** @type {V3} */ ([-hw + (bd.w * i) / n, swell(i, j), -hd + (bd.d * j) / n]);
  const shades = Array.from({ length: (n + 1) ** 2 }, () => shadeRgb(rng.chance(0.3) ? 0x6b6a3a : 0x4f6433, rng.range(0.82, 1.12)));
  const of = (/** @type {number} */ i, /** @type {number} */ j) => shades[j * (n + 1) + i];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) vquad(b, 'roof', at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), of(i, j + 1), of(i + 1, j + 1), of(i + 1, j), of(i, j));
  const curb = 0xa19c8f;
  boxFaces(b, 'roof', 0, 0.36, hd - 0.09, bd.w, 0.12, 0.18, { bottom: false, base: curb });
  boxFaces(b, 'roof', 0, 0.36, -hd + 0.09, bd.w, 0.12, 0.18, { bottom: false, base: curb });
  for (const s of [1, -1]) boxFaces(b, 'roof', s * (hw - 0.09), 0.36, 0, 0.18, 0.12, bd.d - 0.36, { bottom: false, front: false, back: false, base: curb });

  // The path comes in by the gap in the hedge and loses itself in the lawn.
  const lift = (/** @type {number} */ u, /** @type {number} */ v) => 0.325 + 0.17 * Math.max(0, Math.sin((u / bd.w + 0.5) * Math.PI) * Math.sin((v / bd.d + 0.5) * Math.PI)) + 0.012;
  const bend = (bd.seed % 5 - 2) * 0.5;
  const track = Array.from({ length: 9 }, (_, i) => ({ u: bend * Math.sin((i / 8) * Math.PI), v: hd - 0.15 - (i / 8) * bd.d * 0.62, w: 0.62 * (1 - (i / 8) ** 3 * 0.7) }));
  for (let i = 1; i < track.length; i++) {
    const [p, q] = [track[i - 1], track[i]];
    const c = shadeRgb(0x94835f, 0.9 + (i % 3) * 0.06);
    vquad(b, 'roof', [p.u - p.w, lift(p.u - p.w, p.v), p.v], [p.u + p.w, lift(p.u + p.w, p.v), p.v], [q.u + q.w, lift(q.u + q.w, q.v), q.v], [q.u - q.w, lift(q.u - q.w, q.v), q.v], c, c, c, c);
  }

  if (bd.bench) parkBench(b, bd.bench.u - 1.9 * Math.sign(bd.bench.u || 1), -hd + 1.35, 0.34);
  (bd.stones || []).forEach((st, i) => ball(b, 'roof', st.u, 0.36 + st.s * 0.16, st.v, st.s * 0.72, 0x85827a, { flat: 0.62, rough: 0.16, seed: bd.seed + i }));
  const play = playAt(bd);
  if (play) playThing(b, play.kind, play.u, play.v, 0.36);
  else {
    // A round bed of flowers.
    const [u, v] = [bend > 0 ? -hw * 0.42 : hw * 0.42, hd * 0.3];
    ball(b, 'roof', u, 0.36, v, 0.95, 0x4a3a28, { flat: 0.28, n: 10 });
    const petals = [0xd84a5a, 0xf0b83c, 0xe8e4dc, 0xb060c0];
    for (let i = 0; i < 16; i++) {
      const [a, r] = [i * 2.4, 0.2 + 0.62 * Math.sqrt(i / 16)];
      ball(b, 'roof', u + Math.cos(a) * r, 0.66 - r * 0.18, v + Math.sin(a) * r, 0.1, petals[(i + bd.seed) % 4], { n: 4 });
    }
  }
}

/**
 * Small metal storehouse (4 to 6 by 3 to 4 m, 2.6 m high), of three makes: a barrel roof, a gable with eaves, or a lean-to on posts; a shutter, a window
 * with its light out, a gutter, crates and a gas bottle before it.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function store(b, rng, bd, hw, hd) {
  const h = bd.h;
  const tint = rng.pick(METAL_TINTS);
  walls(b, 'metal', hw, hd, h, (len, hh) => [0, 0, len / 4, hh / 4], tint, { underShade: false });
  const make = bd.seed % 3;
  const o = 0.24;
  const roof = [0x52575e, 0x6a3c34, 0x3e5a4e, 0x5c5248][bd.seed % 4];
  // The roof's line over the depth, from the front eaves to the back ones: height by v.
  /** @type {[number, number][]} */
  const line = make === 0 ? Array.from({ length: 11 }, (_, i) => [hd * Math.cos((i / 10) * Math.PI) * (1 + o / hd), h + 0.02 + Math.sin((i / 10) * Math.PI) * hd * 0.55])
    : make === 1 ? [[hd + o, h - 0.1], [0, h + hd * 0.52], [-hd - o, h - 0.1]] : [[hd + 1.1, h - 0.16], [hd, h + 0.02], [-hd - o, h + 0.34]];
  for (let i = 1; i < line.length; i++) {
    const [[v0, y0], [v1, y1]] = [line[i - 1], line[i]];
    const k = 0.82 + 0.36 * ((y0 + y1) / 2 - h + 0.2) / (hd * 0.7);
    const [c, under] = [shadeRgb(roof, k), shadeRgb(roof, 0.5)];
    b.setColor(new THREE.Color().setRGB(c[0], c[1], c[2]));
    b.quad('metal', [-hw - o, y0, v0], [hw + o, y0, v0], [hw + o, y1, v1], [-hw - o, y1, v1], [0, i * 0.3, bd.w / 3, i * 0.3 + 0.3]);
    vquad(b, 'roof', [-hw - o, y1 - 0.07, v1], [hw + o, y1 - 0.07, v1], [hw + o, y0 - 0.07, v0], [-hw - o, y0 - 0.07, v0], under, under, under, under);
    // The gable's end wall under it, and the sheet's edge.
    for (const s of [1, -1]) {
      const x = s * hw;
      const wall = shadeRgb(tint, 0.95);
      const [p, q] = [Math.max(-hd, Math.min(hd, v0)), Math.max(-hd, Math.min(hd, v1))];
      vquad(b, 'roof', [x, h - 0.02, p], [x, h - 0.02, q], [x, y1 - 0.05, q], [x, y0 - 0.05, p], wall, wall, wall, wall);
      const e = s * (hw + o);
      vquad(b, 'roof', [e, y0 - 0.07, v0], [e, y1 - 0.07, v1], [e, y1, v1], [e, y0, v0], under, under, under, under);
    }
  }
  b.setColor(0x34383d);
  b.cylinder('roof', 0, line[0][1] - 0.06, line[0][0] + 0.05, 0.055, bd.w + 2 * o, 7, 'x');
  b.cylinder('roof', hw + 0.1, h / 2 - 0.08, hd + 0.08, 0.04, h - 0.1, 6, 'y', { caps: false });
  if (make === 2) for (const s of [1, -1]) b.cylinder('roof', s * (hw - 0.1), (h - 0.2) / 2, hd + 0.98, 0.05, h - 0.2, 7, 'y', { caps: false });

  const dx = -hw * 0.3;
  b.setColor(0xb4b8bc);
  b.quad('shutter', [dx - 0.6, 0.05, hd + 0.05], [dx + 0.6, 0.05, hd + 0.05], [dx + 0.6, 2.05, hd + 0.05], [dx - 0.6, 2.05, hd + 0.05], [0, 0, 1, 1]);
  for (const s of [1, -1]) boxFaces(b, 'roof', dx + s * 0.65, 1.05, hd + 0.05, 0.1, 2.1, 0.1, { back: false, bottom: false, base: 0x4c5056 });
  frontLedge(b, 'roof', dx - 0.72, dx + 0.72, 2.13, 0.12, hd, 0.2, 0x4c5056);
  const wx = hw * 0.48;
  boxFaces(b, 'roof', wx, 1.55, hd + 0.03, 1.0, 0.8, 0.06, { back: false, base: 0xb9bcb6 });
  boxFaces(b, 'roof', wx, 1.55, hd + 0.045, 0.86, 0.66, 0.06, { back: false, base: 0x1c2630, topK: 1, sideK: 1 });
  boxFaces(b, 'roof', wx, 1.55, hd + 0.07, 0.04, 0.66, 0.03, { back: false, base: 0xb9bcb6 });
  for (const [x, y, s, turn] of [[hw - 0.55, 0.26, 0.52, 0.2], [hw - 0.62, 0.71, 0.38, -0.35]]) {
    b.push(x, y, hd + 0.36);
    b.pushMatrix(new THREE.Matrix4().makeRotationY(turn));
    boxFaces(b, 'roof', 0, 0, 0, s, s, s * 0.85, { bottom: false, base: 0x9c7f56 });
    boxFaces(b, 'roof', 0, s * 0.18, 0, s + 0.03, 0.05, s * 0.85 + 0.03, { base: 0x7e6444 });
    b.pop();
    b.pop();
  }
  b.setColor(0xc6cacd);
  b.cylinder('metal', -hw + 0.34, 0.55, hd + 0.24, 0.15, 1.1, 10, 'y', { caps: true });
  ball(b, 'roof', -hw + 0.34, 1.1, hd + 0.24, 0.15, 0xaeb4b8, { flat: 0.7 });
}

/**
 * Container storage yard (12 to 18 by 10 to 14 m): two to five 20 ft containers (some stacked),
 * pallets and drums on a concrete pad. Under 260 triangles.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} _rng @param {Building} bd
 */
function yard(b, _rng, bd) {
  boxFaces(b, 'roof', 0, 0.16, 0, bd.w, 0.32, bd.d, { bottom: false, base: 0x6c6a64, topK: 1.0, sideK: 0.8 });
  for (const ct of bd.containers || []) {
    const sx = ct.alongZ ? 2.44 : 6.1;
    const sz = ct.alongZ ? 6.1 : 2.44;
    const cy = 0.32 + ct.y + ct.h / 2;
    b.setColor(ct.color);
    b.box('metal', ct.u, cy, ct.v, sx, ct.h, sz, { bottom: false, uvScale: 1 / 3 });
    b.setColor(_c2.set(ct.color).multiplyScalar(0.72));
    const y0 = 0.32 + ct.y + 0.08;
    const y1 = 0.32 + ct.y + ct.h - 0.08;
    // The frame stands proud of the corrugated walls: posts at the corners, rails between them.
    const frame = _c2.set(ct.color).multiplyScalar(0.86).getHex();
    for (const s of [1, -1]) {
      for (const w of [1, -1]) boxFaces(b, 'roof', ct.u + s * (sx / 2 - 0.05), cy, ct.v + w * (sz / 2 - 0.05), 0.18, ct.h + 0.02, 0.18, { bottom: false, base: frame });
      for (const y of [cy - ct.h / 2 + 0.07, cy + ct.h / 2 - 0.05]) {
        boxFaces(b, 'roof', ct.u, y, ct.v + s * (sz / 2 - 0.02), sx - 0.2, 0.13, 0.12, { left: false, right: false, base: frame });
        boxFaces(b, 'roof', ct.u + s * (sx / 2 - 0.02), y, ct.v, 0.12, 0.13, sz - 0.2, { front: false, back: false, base: frame });
      }
    }
    b.setColor(0xb8bcc0);
    for (const k of [-0.62, -0.22, 0.22, 0.62]) {
      if (ct.alongZ) b.cylinder('roof', ct.u + k, cy, ct.v + sz / 2 + 0.06, 0.022, ct.h - 0.3, 5, 'y', { caps: false });
      else b.cylinder('roof', ct.u + sx / 2 + 0.06, cy, ct.v + k, 0.022, ct.h - 0.3, 5, 'y', { caps: false });
    }
    b.setColor(_c2.set(ct.color).multiplyScalar(0.72));
    if (ct.alongZ) {
      const z = ct.v + sz / 2 + 0.02;
      b.quad('shutter', [ct.u - sx / 2 + 0.12, y0, z], [ct.u + sx / 2 - 0.12, y0, z], [ct.u + sx / 2 - 0.12, y1, z], [ct.u - sx / 2 + 0.12, y1, z], [0, 0, 1, 1]);
    } else {
      const x = ct.u + sx / 2 + 0.02;
      b.quad('shutter', [x, y0, ct.v + sz / 2 - 0.12], [x, y0, ct.v - sz / 2 + 0.12], [x, y1, ct.v - sz / 2 + 0.12], [x, y1, ct.v + sz / 2 - 0.12], [0, 0, 1, 1]);
    }
  }
  for (const pr of bd.yardProps || []) {
    if (pr.kind === 'pallet') {
      for (const s of [-0.44, 0, 0.44]) boxFaces(b, 'roof', pr.u, 0.38, pr.v + s, 1.2, 0.1, 0.12, { bottom: false, base: 0x7a5e3c });
      for (let i = 0; i < 6; i++) boxFaces(b, 'roof', pr.u - 0.52 + i * 0.208, 0.445, pr.v, 0.15, 0.03, 1.0, { bottom: false, base: 0x94744c, topK: 1.02 + (i % 3) * 0.05 });
    } else {
      b.setColor(pr.color ?? 0x365878);
      b.cylinder('metal', pr.u, 0.76, pr.v, 0.29, 0.88, 12, 'y', { caps: true });
      for (const y of [0.34, 0.62, 0.9, 1.19]) b.cylinder('roof', pr.u, y, pr.v, 0.305, 0.03, 12, 'y');
    }
  }
}
