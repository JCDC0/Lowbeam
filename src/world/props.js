/**
 * Street lamps and the town. Lamps are one mesh; the buildings are merged per 320 m cell (a
 * draw call per material each) so the far ones can be hidden. Only the road face and the first
 * 6 m of each side get relief detail; the back stays flat. Every building stays within its
 * footprint plus 0.6 m below 4.5 m and 1.4 m above it.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { homeAtlas } from '../render/home-atlas.js';
import { playAt } from './buildings.js';
import { addHome } from './build-homes.js';
import { isHome } from './homes.js';
import { SHOP_SIGN_ATLAS, awningTexture, metalTexture, parkingTexture, shopSignAtlas, shopfrontAtlas, shutterTexture, signAtlas, windowTextures } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { LAMP_HEIGHT, LAMP_REACH, SIGN_COLORS } from './scatter.js';
import { cityStyle } from './layout.js';
import { bentTube, boltRing, loftRings, taperedPost } from './fittings.js';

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
  tower: 900,
  block: 500,
  apartment: 2600,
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
  return [u0, (3 - k) / 4 + 0.002, u1, (4 - k) / 4 - 0.002];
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
  /** @param {V3} p @param {[number, number, number]} col @param {number} pu @param {number} pv */
  const vert = (p, col, pu, pv) => {
    _v.set(p[0], p[1], p[2]).applyMatrix4(b.matrix);
    part.pos.push(_v.x, _v.y, _v.z);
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
    const style = cs === 'downtown' ? 'downtown' : cs === 'ryumon' ? 'old' : cs === 'port' ? 'port' : 'plain';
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
    addBuilding(b, bd, isHome(bd) ? cellOf(fine, FINE_CELL, bd) : b);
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
    shopfront: psxBasic({ map: shopfrontAtlas(), vertexColors: true }),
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
  for (const [list, to, far] of /** @type {[typeof cells, THREE.Group, number | undefined][]} */ ([[cells, group, undefined], [fine, plots, FINE_FAR]])) {
    for (const [key, cell] of list) {
      const mesh = cell.b.mesh(mats);
      bakeGeometry(mesh.geometry, grid);
      mesh.name = `${to.name}-${key}`;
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
 */
export function buildBuilding(bd) {
  const b = new MeshBuilder();
  const local = { ...bd, x: 0, y: 0, z: 0, yaw: 0 };
  addBuilding(b, local);
  const { geometry, keys } = b.geometry();
  return { geometry, keys, tris: geometry.attributes.position.count / 3 };
}

/**
 * Four shaded walls of a box footprint with one material.
 * @param {MeshBuilder} b @param {string} key @param {number} hw @param {number} hd @param {number} h
 * @param {(len: number, h: number) => number[]} uv @param {number} base
 * @param {{ front0?: number, underShade?: boolean, topLight?: boolean }} [opts]
 */
function walls(b, key, hw, hd, h, uv, base, opts = {}) {
  const { front0 = 0, underShade = false, topLight = false } = opts;
  const f = uv(hw * 2, h);
  f[1] += front0 / FACADE;
  shadedWall(b, key, -hw, hd, hw, hd, front0, h, f, base, { groundShade: front0 < 0.2, underShade, topLight });
  shadedWall(b, key, hw, -hd, -hw, -hd, 0, h, uv(hw * 2, h), base, { groundShade: true, underShade, topLight });
  shadedWall(b, key, hw, hd, hw, -hd, 0, h, uv(hd * 2, h), base, { groundShade: true, underShade, topLight });
  shadedWall(b, key, -hw, -hd, -hw, hd, 0, h, uv(hd * 2, h), base, { groundShade: true, underShade, topLight });
}

const _lean = new THREE.Matrix4();

/** @param {MeshBuilder} b @param {Building} bd @param {MeshBuilder} [fine] where a house's fine things go */
function addBuilding(b, bd, fine = b) {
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
  b.push(bd.x, bd.y, bd.z, bd.yaw);
  if (bd.lean) b.pushMatrix(_lean.makeShear(bd.lean[0], 0, 0, 0, 0, bd.lean[1]));
  if (bd.plinth && bd.plinth > 0.05 && bd.kind !== 'parking' && bd.kind !== 'garden' && bd.kind !== 'yard') {
    boxFaces(b, 'roof', 0, -bd.plinth / 2, 0, bd.w + 0.2, bd.plinth, bd.d + 0.2, { bottom: false, base: 0x828078, topK: 1.05, sideK: 0.88 });
  }
  const kind = bd.kind;
  if (kind === 'warehouse' || kind === 'garage' || kind === 'factory') shed(b, rng, bd, hw, hd);
  else if (kind === 'konbini') konbiniBox(b, bd, hw, hd);
  else if (kind === 'shop') shophouse(b, rng, bd, hw, hd);
  else if (kind === 'parking') parking(b, rng, bd, hw, hd);
  else if (kind === 'garden') garden(b, rng, bd, hw, hd);
  else if (kind === 'store') store(b, rng, bd, hw, hd);
  else if (kind === 'yard') yard(b, rng, bd);
  else office(b, rng, bd, hw, hd);
  if (bd.lean) b.pop();
  b.pop();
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

/**
 * Builds a flat rooftop within 200 triangles: 0.3 m thick parapet with coping, plus a 12-sided
 * round water tank, lift house with sloped cap, air units or billboard; optionally a plant room and mast.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {number} hw @param {number} hd @param {number} y
 * @param {{ plantRoom?: boolean, mast?: boolean }} [opts]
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
 * Generates a chamfered or 5-step rounded footprint ring in counter-clockwise XZ order.
 * @param {number} hw @param {number} hd @param {number} r @param {number} steps 1 for chamfer, 5 for rounded
 * @returns {V2[]}
 */
function cornerRing(hw, hd, r, steps) {
  const c = Math.min(r, hw * 0.25, hd * 0.25);
  /** @type {V2[]} */
  const pts = [];
  /** @type {[number, number, number][]} */
  const corners = [
    [hw - c, hd - c, 0],
    [hw - c, -hd + c, Math.PI * 0.5],
    [-hw + c, -hd + c, Math.PI],
    [-hw + c, hd - c, Math.PI * 1.5],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (Math.PI * 0.5);
      pts.push([cx + Math.sin(a) * c, cz + Math.cos(a) * c]);
    }
  }
  return pts;
}

/**
 * Extrudes a CCW XZ ring from `y0` to `y1`, skipping the front segment below `front0` if given.
 * @param {MeshBuilder} b @param {string} key @param {V2[]} ring @param {number} y0 @param {number} y1
 * @param {number} u0 @param {number} v0 @param {number} base @param {number} [front0]
 * @param {boolean} [capTop]
 */
function extrudeRing(b, key, ring, y0, y1, u0, v0, base, front0 = 0, capTop = true) {
  let acc = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const c = ring[(i + 1) % ring.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const isFront = Math.abs(a[1] - c[1]) < 0.01 && a[1] > 0 && c[0] > a[0];
    const sy0 = isFront ? front0 : y0;
    const uv = [u0 + acc / FACADE, v0 + sy0 / FACADE, u0 + (acc + len) / FACADE, v0 + y1 / FACADE];
    shadedWall(b, key, a[0], a[1], c[0], c[1], sy0, y1, uv, base, { groundShade: sy0 < 0.2, topLight: true });
    acc += len;
  }
  if (capTop) {
    const capCol = shadeRgb(0x4a4c50, 1);
    const part = b.part('roof');
    for (let i = 1; i < ring.length - 1; i++) {
      for (const p of [ring[0], ring[i], ring[i + 1]]) {
        _v.set(p[0], y1, p[1]).applyMatrix4(b.matrix);
        part.pos.push(_v.x, _v.y, _v.z);
        part.col.push(capCol[0], capCol[1], capCol[2]);
        part.uv.push(0, 0);
      }
    }
  }
}

/**
 * Adds a tower crown in one of three designs (`seed % 3`): vertical fins, stepped lantern, or
 * sloped finned parapet frame.
 * @param {MeshBuilder} b @param {number} design @param {number} hw @param {number} hd @param {number} y @param {number} base
 * @param {[boolean, boolean]} [sides]
 */
function towerCrown(b, design, hw, hd, y, base, sides) {
  const zMinFor = (/** @type {number} */ side) => ((side > 0 ? sides?.[1] : sides?.[0]) ? -hd + 0.8 : Math.max(-hd + 0.8, hd - SIDE_DETAIL));
  if (design === 0) {
    const n = Math.max(3, Math.min(6, Math.round((hw * 2) / 3.4)));
    for (let i = 0; i < n; i++) {
      const x = -hw + 1.0 + (i / Math.max(1, n - 1)) * (hw * 2 - 2.0);
      frontPier(b, 'roof', x, hd - 0.15, 0.34, 0.28, y - 0.2, y + 2.4, base);
    }
    for (const side of [-1, 1]) {
      const full = !!(side > 0 ? sides?.[1] : sides?.[0]);
      const zMin = zMinFor(side);
      if (full) {
        const ns = Math.max(2, Math.min(5, Math.round((hd * 2) / 3.8)));
        for (let i = 0; i < ns; i++) {
          const z = zMin + (i / Math.max(1, ns - 1)) * (hd - 0.8 - zMin);
          sidePier(b, 'roof', side * (hw - 0.15), side, z, 0.34, 0.28, y - 0.2, y + 2.1, base);
        }
      } else {
        sidePier(b, 'roof', side * (hw - 0.15), side, (zMin + hd) * 0.5, 0.34, 0.28, y - 0.2, y + 2.1, base);
      }
    }
  } else if (design === 1) {
    boxFaces(b, 'roof', 0, y + 0.9, 0, hw * 1.48, 1.8, hd * 1.48, { bottom: false, base });
    boxFaces(b, 'band', 0, y + 1.95, 0, hw * 1.36, 0.35, hd * 1.36, { bottom: false, top: false, base: 0xffe8b8 });
    boxFaces(b, 'roof', 0, y + 2.65, 0, hw * 1.16, 1.05, hd * 1.16, { bottom: false, base: 0x585c64 });
  } else {
    frontLedge(b, 'roof', -hw, hw, y + 0.25, 0.5, hd, 0.28, base);
    sideLedge(b, 'roof', hw, 1, sides?.[1] ? -hd : Math.max(-hd, hd - SIDE_DETAIL), hd, y + 0.25, 0.5, 0.28, base, true);
    sideLedge(b, 'roof', -hw, -1, sides?.[0] ? -hd : Math.max(-hd, hd - SIDE_DETAIL), hd, y + 0.25, 0.5, 0.28, base, true);
    for (const sx of [-hw * 0.65, -hw * 0.22, hw * 0.22, hw * 0.65]) {
      vquad(b, 'roof', [sx - 0.22, y + 0.5, hd + 0.22], [sx + 0.22, y + 0.5, hd + 0.22], [sx + 0.14, y + 2.6, hd - 0.45], [sx - 0.14, y + 2.6, hd - 0.45], shadeRgb(base, 0.95), shadeRgb(base, 0.95), shadeRgb(base, 1.15), shadeRgb(base, 1.15));
    }
  }
}

/**
 * Offices, apartment blocks and towers with piers, ledges, cornices, balconies, fire stairs and crowns.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function office(b, rng, bd, hw, hd) {
  const h = Math.max(2, Math.round(bd.h / 3)) * 3 + 0.4;
  const style = cityStyle(bd.x, bd.z);
  const tower = bd.kind === 'tower';
  const apt = bd.kind === 'apartment';
  const half = bd.seed % 2 === 0;
  const front = tower ? 'wallBand' : apt ? 'wallFlat'
    : half && style === 'downtown' ? 'wallBand' : half && style === 'midtown' ? 'wallTile' : 'wall';
  const tint = () => (front === 'wallTile' ? tileTint(rng) : rng.pick(WALL_TINTS));
  const wallBase = tint();
  const trimBase = 0xbcb8ae;
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  /** @param {number} len @param {number} hh */
  const uv = (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE];

  const base = tower ? Math.round((h * 0.8) / 3) * 3 + 0.4 : h;
  const inTown = style !== null || (bd.x === 0 && bd.z === 0 && bd.y === 0);
  const floor0 = inTown ? Math.min(GROUND_FLOOR, base) : 0;

  if (tower) {
    const rounded = bd.seed % 3 === 0;
    const ch = Math.min(1.2, hw * 0.25, hd * 0.25);
    const ring = cornerRing(hw, hd, ch, rounded ? 5 : 1);
    extrudeRing(b, front, ring, 0, base, u0, v0, wallBase, floor0, true);
    if (floor0) recessedGroundFloor(b, rng, -hw + ch, hw - ch, hd, 0.55, floor0, style === 'downtown', wallBase, 0.45, bd.seed);

    const spanF = (hw - ch) * 2;
    const np = Math.max(2, Math.floor(spanF / 6) + 1);
    for (let i = 0; i < np; i++) {
      const px = -hw + ch + (i / (np - 1)) * spanF;
      frontPier(b, 'roof', px, hd, 0.42, 0.35, 0, base, trimBase);
    }
    for (const side of [-1, 1]) {
      const full = !!(side > 0 ? bd.sides?.[1] : bd.sides?.[0]);
      const zMin = full ? -hd + ch : Math.max(-hd + ch, hd - SIDE_DETAIL);
      if (full) {
        const spanS = (hd - ch) * 2;
        const nps = Math.max(2, Math.floor(spanS / 6) + 1);
        for (let i = 0; i < nps; i++) {
          const pz = -hd + ch + (i / (nps - 1)) * spanS;
          sidePier(b, 'roof', side * hw, side, pz, 0.42, 0.35, 0, base, trimBase);
        }
      } else {
        sidePier(b, 'roof', side * hw, side, Math.max(zMin + 0.4, hd - ch - 0.5), 0.42, 0.35, 0, base, trimBase);
        if (hd - ch - zMin > 3.5) sidePier(b, 'roof', side * hw, side, zMin + 0.4, 0.42, 0.35, 0, base, trimBase);
      }
    }
    for (let y = 6; y < base - 0.5; y += 3) {
      frontLedge(b, 'roof', -hw + ch, hw - ch, y, 0.24, hd, 0.15, trimBase);
      for (const side of [-1, 1]) {
        if (side > 0 ? bd.sides?.[1] : bd.sides?.[0]) sideLedge(b, 'roof', side * hw, side, -hd + ch, hd - ch, y, 0.24, 0.15, trimBase, false);
      }
    }

    const k = 0.72;
    const top = Math.max(3.4, h - base);
    const uw = hw * k;
    const ud = hd * k;
    const uch = Math.min(1.2, uw * 0.25, ud * 0.25);
    const uRing = cornerRing(uw, ud, uch, rounded ? 5 : 1);
    b.push(0, base, 0);
    extrudeRing(b, front, uRing, 0, top, u0, v0, tint(), 0, true);
    const uSpan = (uw - uch) * 2;
    const up = Math.max(2, Math.min(4, Math.floor(uSpan / 6) + 1));
    for (let i = 0; i < up; i++) {
      const px = -uw + uch + (i / (up - 1)) * uSpan;
      frontPier(b, 'roof', px, ud, 0.38, 0.35, 0, top, trimBase);
    }
    for (const side of [-1, 1]) {
      if (!(side > 0 ? bd.sides?.[1] : bd.sides?.[0])) continue;
      const usSpan = (ud - uch) * 2;
      const ups = Math.max(2, Math.min(4, Math.floor(usSpan / 6) + 1));
      for (let i = 0; i < ups; i++) {
        const pz = -ud + uch + (i / (ups - 1)) * usSpan;
        sidePier(b, 'roof', side * uw, side, pz, 0.38, 0.35, 0, top, trimBase);
      }
    }
    for (let y = 3; y < top - 0.5; y += 3) {
      frontLedge(b, 'roof', -uw + uch, uw - uch, y, 0.22, ud, 0.15, trimBase);
      for (const side of [-1, 1]) {
        if (side > 0 ? bd.sides?.[1] : bd.sides?.[0]) sideLedge(b, 'roof', side * uw, side, -ud + uch, ud - uch, y, 0.22, 0.15, trimBase, false);
      }
    }
    towerCrown(b, bd.seed % 3, uw, ud, top, trimBase, bd.sides);
    rooftop(b, rng, uw - uch * 0.5, ud - uch * 0.5, top, { plantRoom: true, mast: true });
    b.pop();
    if (bd.sign >= 0) sign(b, rng, bd, hw, hd, base);
    return;
  }

  walls(b, front, hw, hd, base, uv, wallBase, { front0: floor0, underShade: true });
  if (floor0) recessedGroundFloor(b, rng, -hw, hw, hd, 0.55, floor0, style === 'downtown', wallBase, 0.45, bd.seed);
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, base, -hd], [-hw, base, -hd], [-hw, base, hd], [hw, base, hd]);

  if (apt) {
    const sw = Math.min(3.4, hw * 0.65);
    const sx = (bd.seed % 3 - 1) * Math.min(hw - sw * 0.5 - 1.5, 2.2);
    const x0 = sx - sw / 2;
    const x1 = sx + sw / 2;
    boxFaces(b, 'roof', sx, Math.min(4.5, h) / 2, hd + 0.29, sw, Math.min(4.5, h), 0.58, { back: false, bottom: false, base: wallBase });
    if (h > 4.5) {
      const uh = h - 4.5;
      shadedWall(b, 'wallFlat', x0, hd + 0.8, x1, hd + 0.8, 4.5, h + 1.1, [3 / 8, 0, 4 / 8, (uh + 1.1) / FACADE], wallBase, { groundShade: false, topLight: true });
      vquad(b, 'roof', [x1, 4.5, hd + 0.8], [x1, 4.5, hd], [x1, h + 1.1, hd], [x1, h + 1.1, hd + 0.8], shadeRgb(wallBase, 0.9), shadeRgb(wallBase, 0.9), shadeRgb(wallBase, 1.05), shadeRgb(wallBase, 1.05));
      vquad(b, 'roof', [x0, 4.5, hd], [x0, 4.5, hd + 0.8], [x0, h + 1.1, hd + 0.8], [x0, h + 1.1, hd], shadeRgb(wallBase, 0.9), shadeRgb(wallBase, 0.9), shadeRgb(wallBase, 1.05), shadeRgb(wallBase, 1.05));
      vquad(b, 'roof', [x0, h + 1.1, hd + 0.8], [x1, h + 1.1, hd + 0.8], [x1, h + 1.1, hd], [x0, h + 1.1, hd], shadeRgb(0x6e7074, 1.05), shadeRgb(0x6e7074, 1.05), shadeRgb(0x6e7074, 1.05), shadeRgb(0x6e7074, 1.05));
      vquad(b, 'roof', [x0, 4.5, hd + 0.58], [x1, 4.5, hd + 0.58], [x1, 4.5, hd + 0.8], [x0, 4.5, hd + 0.8], shadeRgb(wallBase, 0.72), shadeRgb(wallBase, 0.72), shadeRgb(wallBase, 0.72), shadeRgb(wallBase, 0.72));
    }
    const solidRail = bd.seed % 2 === 0;
    /** @type {[number, number][]} */
    const wings = [];
    if (x0 - -hw > 1.2) wings.push([-hw + 0.3, x0 - 0.1]);
    if (hw - x1 > 1.2) wings.push([x1 + 0.1, hw - 0.3]);
    for (let y = 6; y < h - 1; y += 3) {
      for (const [wx0, wx1] of wings) {
        const ww = wx1 - wx0;
        const wc = (wx0 + wx1) / 2;
        boxFaces(b, 'roof', wc, y - 0.1, hd + 0.55, ww, 0.2, 1.1, { back: false, base: 0xcfcac0, bottomK: 0.68 });
        if (solidRail) {
          vquad(b, 'roof', [wx0, y, hd + 1.1], [wx1, y, hd + 1.1], [wx1, y + 1.0, hd + 1.1], [wx0, y + 1.0, hd + 1.1], shadeRgb(0xc6c1b6, 0.92), shadeRgb(0xc6c1b6, 0.92), shadeRgb(0xd8d3c8, 1.08), shadeRgb(0xd8d3c8, 1.08));
          vquad(b, 'roof', [wx0, y + 1.0, hd + 1.1], [wx1, y + 1.0, hd + 1.1], [wx1, y + 1.0, hd + 0.98], [wx0, y + 1.0, hd + 0.98], shadeRgb(0xdcd7cc, 1.12), shadeRgb(0xdcd7cc, 1.12), shadeRgb(0xdcd7cc, 1.12), shadeRgb(0xdcd7cc, 1.12));
          vquad(b, 'roof', [wx1, y, hd + 0.98], [wx0, y, hd + 0.98], [wx0, y + 1.0, hd + 0.98], [wx1, y + 1.0, hd + 0.98], shadeRgb(0x9a968c, 0.78), shadeRgb(0x9a968c, 0.78), shadeRgb(0x9a968c, 0.88), shadeRgb(0x9a968c, 0.88));
        } else {
          vquad(b, 'roof', [wx0, y + 0.92, hd + 1.1], [wx1, y + 0.92, hd + 1.1], [wx1, y + 1.0, hd + 1.1], [wx0, y + 1.0, hd + 1.1], shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1.1), shadeRgb(0x3a3e44, 1.1));
          vquad(b, 'roof', [wx0, y + 0.45, hd + 1.1], [wx1, y + 0.45, hd + 1.1], [wx1, y + 0.51, hd + 1.1], [wx0, y + 0.51, hd + 1.1], shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1));
          vquad(b, 'roof', [wx0, y + 0.12, hd + 1.1], [wx1, y + 0.12, hd + 1.1], [wx1, y + 0.18, hd + 1.1], [wx0, y + 0.18, hd + 1.1], shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1));
          vquad(b, 'roof', [wx0, y, hd + 1.1], [wx0 + 0.08, y, hd + 1.1], [wx0 + 0.08, y + 1.0, hd + 1.1], [wx0, y + 1.0, hd + 1.1], shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1));
          vquad(b, 'roof', [wx1 - 0.08, y, hd + 1.1], [wx1, y, hd + 1.1], [wx1, y + 1.0, hd + 1.1], [wx1 - 0.08, y + 1.0, hd + 1.1], shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1), shadeRgb(0x3a3e44, 1));
          vquad(b, 'roof', [wx0, y + 1.0, hd + 1.1], [wx1, y + 1.0, hd + 1.1], [wx1, y + 1.0, hd + 1.0], [wx0, y + 1.0, hd + 1.0], shadeRgb(0x52565c, 1.1), shadeRgb(0x52565c, 1.1), shadeRgb(0x52565c, 1.1), shadeRgb(0x52565c, 1.1));
        }
        const flats = Math.floor(ww / 6);
        for (let f = 1; f < flats; f++) {
          const px = wx0 + (f / flats) * ww;
          vquad(b, 'roof', [px, y, hd], [px, y, hd + 1.08], [px, y + 2.5, hd + 1.08], [px, y + 2.5, hd], shadeRgb(0xcac4b8, 0.8), shadeRgb(0xcac4b8, 0.9), shadeRgb(0xcac4b8, 0.85), shadeRgb(0xcac4b8, 0.78));
          vquad(b, 'roof', [px, y, hd + 1.08], [px, y, hd], [px, y + 2.5, hd], [px, y + 2.5, hd + 1.08], shadeRgb(0xcac4b8, 0.8), shadeRgb(0xcac4b8, 0.9), shadeRgb(0xcac4b8, 0.85), shadeRgb(0xcac4b8, 0.78));
        }
      }
    }
    if (h > 9) rooftop(b, rng, hw, hd, h);
    if (bd.sign >= 0) sign(b, rng, bd, hw, hd, h);
    return;
  }

  const zMinL = bd.sides?.[0] ? -hd : Math.max(-hd, hd - SIDE_DETAIL);
  const zMinR = bd.sides?.[1] ? -hd : Math.max(-hd, hd - SIDE_DETAIL);
  const np = Math.max(2, Math.floor((hw * 2) / 6) + 1);
  for (let i = 0; i < np; i++) {
    const px = -hw + 0.22 + (i / (np - 1)) * (hw * 2 - 0.44);
    frontPier(b, 'roof', px, hd, 0.4, 0.25, 0, base, trimBase);
  }
  for (const side of [-1, 1]) {
    const full = !!(side > 0 ? bd.sides?.[1] : bd.sides?.[0]);
    const zMin = side > 0 ? zMinR : zMinL;
    if (full) {
      const nps = Math.max(2, Math.floor((hd * 2) / 6) + 1);
      for (let i = 0; i < nps; i++) {
        const pz = -hd + 0.35 + (i / (nps - 1)) * (hd * 2 - 0.7);
        sidePier(b, 'roof', side * hw, side, pz, 0.4, 0.25, 0, base, trimBase);
      }
    } else {
      sidePier(b, 'roof', side * hw, side, Math.max(zMin + 0.3, hd - 0.35), 0.4, 0.25, 0, base, trimBase);
    }
  }
  for (let y = 6; y < base - 0.6; y += 6) {
    frontLedge(b, 'roof', -hw, hw, y, 0.26, hd, 0.18, trimBase);
    sideLedge(b, 'roof', hw, 1, zMinR, hd, y, 0.26, 0.18, trimBase, false);
    sideLedge(b, 'roof', -hw, -1, zMinL, hd, y, 0.26, 0.18, trimBase, false);
  }
  frontLedge(b, 'roof', -hw, hw, base - 0.22, 0.44, hd, 0.4, trimBase);
  sideLedge(b, 'roof', hw, 1, zMinR, hd, base - 0.22, 0.44, 0.4, trimBase, true);
  sideLedge(b, 'roof', -hw, -1, zMinL, hd, base - 0.22, 0.44, 0.4, trimBase, true);

  const hasStair = bd.seed % 4 === 0 && base >= 9 && hd >= 4;
  if (hasStair) {
    const side = bd.seed % 8 === 0 ? 1 : -1;
    const xs = side * hw;
    const xo = side * (hw + 0.55);
    const sz0 = Math.max(-hd + 0.4, hd - 5.2);
    const sz1 = hd - 0.8;
    const steel = shadeRgb(0x4a4e54, 0.95);
    const rail = shadeRgb(0x686d74, 1.05);
    for (let y = 3; y < base - 0.5; y += 3) {
      if (side > 0) {
        vquad(b, 'roof', [xs, y, sz1], [xo, y, sz1], [xo, y, sz0], [xs, y, sz0], steel, steel, steel, steel);
        vquad(b, 'roof', [xo, y, sz1], [xo, y, sz0], [xo, y + 0.9, sz0], [xo, y + 0.9, sz1], rail, rail, rail, rail);
        vquad(b, 'roof', [xo, y - 3, sz0], [xo, y - 3, sz0 + 0.6], [xo, y, sz1 - 0.6], [xo, y, sz1], steel, steel, steel, steel);
      } else {
        vquad(b, 'roof', [xo, y, sz1], [xs, y, sz1], [xs, y, sz0], [xo, y, sz0], steel, steel, steel, steel);
        vquad(b, 'roof', [xo, y, sz0], [xo, y, sz1], [xo, y + 0.9, sz1], [xo, y + 0.9, sz0], rail, rail, rail, rail);
        vquad(b, 'roof', [xo, y - 3, sz0 + 0.6], [xo, y - 3, sz0], [xo, y, sz1], [xo, y, sz1 - 0.6], steel, steel, steel, steel);
      }
    }
  }

  const maxAc = hasStair ? 8 : 12;
  let ac = 0;
  const bays = Math.max(1, Math.floor((hw * 2 - 1.2) / 3));
  for (let y = 4.9; y < base - 1.2 && ac < maxAc; y += 3) {
    for (let i = 0; i < bays && ac < maxAc; i++) {
      if ((i + Math.round(y) + bd.seed) % 6 !== 0) continue;
      const ax = -hw + 1.5 + i * 3;
      if (Math.abs(ax) > hw - 0.8) continue;
      boxFaces(b, 'roof', ax, y, hd + 0.17, 0.72, 0.48, 0.34, { back: false, base: 0xd4d4cc });
      ac++;
    }
  }

  if (h > 9) rooftop(b, rng, hw, hd, h);
  if (bd.sign >= 0) sign(b, rng, bd, hw, hd, h);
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
 * A vertical neon sign kept inside 0.6 m below 4.5 m and 1.4 m above it.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd
 * @param {number} hw @param {number} hd @param {number} h
 */
function sign(b, rng, bd, hw, hd, h) {
  const i = bd.sign % 8;
  const sx = (rng.chance(0.5) ? 1 : -1) * Math.max(0.4, hw - 1.2);
  const tall = h >= 9.6;
  const y0 = tall ? Math.max(4.6, Math.min(5.0, h - 4.8)) : Math.max(1.0, Math.min(3.0, h - 4.4));
  const y1 = tall ? y0 + 4.4 : Math.min(h - 0.2, y0 + 4.0);
  const z0 = hd + 0.15;
  const z1 = hd + (tall ? 1.25 : 0.58);
  const r = signUv(i);
  b.setColor(0xffffff);
  b.quad('sign', [sx + 0.03, y0, z1], [sx + 0.03, y0, z0], [sx + 0.03, y1, z0], [sx + 0.03, y1, z1], r);
  b.quad('sign', [sx - 0.03, y0, z0], [sx - 0.03, y0, z1], [sx - 0.03, y1, z1], [sx - 0.03, y1, z0], r);
}

/**
 * A narrow shophouse: ground floor set back 0.6 m under a lintel with side piers, box signboard
 * 0.3 m deep on brackets, awning with drop front and side cheeks, and a first-floor balcony on
 * one in three.
 * @param {MeshBuilder} b @param {ReturnType<typeof makeRng>} rng @param {Building} bd @param {number} hw @param {number} hd
 */
function shophouse(b, rng, bd, hw, hd) {
  const h = Math.max(6, Math.round(bd.h / 3) * 3) + 0.4;
  const wallCol = tileTint(rng);
  const u0 = rng.int(0, 7) / 8;
  const v0 = rng.int(0, 7) / 8;
  walls(b, 'wallTile', hw, hd, h, (len, hh) => [u0, v0, u0 + len / FACADE, v0 + hh / FACADE], wallCol, { front0: 4.2, underShade: true });
  b.setColor(0x4a4c50);
  b.quad('roof', [hw, h, -hd], [-hw, h, -hd], [-hw, h, hd], [hw, h, hd]);

  recessedGroundFloor(b, rng, -hw, hw, hd, 0.6, 4.2, false, wallCol, 0.42, bd.seed);

  const i = Math.max(0, bd.sign) % 8;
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
  if (i === 1) {
    b.setColor(0xff3a1e);
    for (const sx of [-hw + 0.65, hw - 0.65]) b.box('band', sx, 2.0, hd + 0.34, 0.36, 0.52, 0.34);
  } else if (bd.seed % 4 === 2) {
    b.setColor(0xd8402a);
    for (const sx of [-0.8, 0.8]) b.box('band', sx, 1.9, hd + 0.26, 0.3, 0.45, 0.3);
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
