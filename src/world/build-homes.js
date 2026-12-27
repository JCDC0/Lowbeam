/**
 * Draws the houses of the town and the plots round them (`homes.js` says what each is made of, `plots.js` what stands round it), all from one picture
 * (`home-atlas.js`). What makes a house's shape goes into the town's square with the other buildings: walls, roofs, windows, balcony rails. What one sees
 * only from near by, window frames, gutters, washing, the garden wall and all of the plot, goes into a second builder (`fine`), drawn near the camera only.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { HOME_ATLAS, stripV, STRIPS, tileUv } from '../render/home-atlas.js';
import { FLAT_FLOOR, FLOOR, GROUND, L1, homeShape } from './homes.js';
import { WALLS } from './plots.js';

/** @typedef {import('../render/builder.js').MeshBuilder} MeshBuilder */
/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {import('./homes.js').Vol} Vol */
/** @typedef {[number, number, number]} V3 */
/** @typedef {'f' | 'k' | 'l' | 'r'} Side the street's side, the back, and the sides at x0 and x1 */
/** @typedef {ReturnType<typeof makeRng>} Rng */

const KEY = 'home';
const _v = new THREE.Vector3();
const _c = new THREE.Color();
/** @type {Map<number, V3>} */
const linear = new Map();
/** @param {number} hex @param {number} k @returns {V3} */
function tone(hex, k) {
  let c = linear.get(hex);
  if (!c) {
    _c.set(hex);
    linear.set(hex, (c = [_c.r, _c.g, _c.b]));
  }
  return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
}

/** @type {Map<string, [number, number, number, number]>} */
const uvs = new Map();
/** @param {string} name */
function tileOf(name) {
  let u = uvs.get(name);
  if (!u) uvs.set(name, (u = tileUv(name)));
  return u;
}

const WHITE = 0xffffff;
const PLASTERS = [0xf0ebdf, 0xe0cda6, 0xbfc2c0, 0xb7c6a8, 0xece0c4, 0xd9b99a];
const SIDINGS = [0xe8e4d8, 0xb4bcc0, 0xd8c8a4, 0x93a3aa, 0xc2cdb6];
const STONES = [0xa8957c, 0x8c8c88, 0xb8ac98, 0x94806e];
const WOODS = [0x8a7a66, 0x6a5a4a, 0x9c9082];
const BLACK = 0x3c4046;
const KAWARA = [0x66717c, 0x565e68, 0x8a5c48, 0x41686e, 0x7c8084];
const SEAMS = [0x5a626a, 0x7c5048, 0x46586c, 0x8a8e90];
const TRIM = 0xdedcd4;
const METAL = 0x9aa0a2;
const DARK = 0x33363a;
const CLOTHES = [0xf2f0ea, 0xf2f0ea, 0xd8e2ec, 0xd8e2ec, 0xb07468, 0x5a7298, 0xe0d8b8, 0x8a9a8a, 0x4a4e58, 0xe0c0bc];

/** Draws in a house's frame, mirrored with it. */
class Pen {
  /** @param {MeshBuilder} b @param {number} m */
  constructor(b, m) {
    this.b = b;
    this.m = m;
    /** Who draws what is seen from below only: from afar nobody looks up under an eave. @type {Pen} */
    this.under = this;
  }

  /** @param {V3} p @param {V3} col @param {number} u @param {number} v */
  vert(p, col, u, v) {
    const part = this.b.part(KEY);
    _v.set(p[0] * this.m, p[1], p[2]).applyMatrix4(this.b.matrix);
    part.pos.push(_v.x, _v.y, _v.z);
    part.col.push(col[0], col[1], col[2]);
    part.uv.push(u, v);
  }

  /** A convex face, its corners counterclockwise from the front, each with its color and its place in the picture. @param {V3[]} p @param {V3[]} col @param {[number, number][]} uv @param {boolean} [flip] */
  face(p, col, uv, flip = false) {
    const back = flip !== this.m < 0;
    for (let i = 1; i < p.length - 1; i++) {
      for (const k of back ? [0, i + 1, i] : [0, i, i + 1]) this.vert(p[k], col[k], uv[k][0], uv[k][1]);
    }
  }

  /** @param {V3} a @param {V3} b @param {V3} c @param {V3} d @param {string} tile @param {number} tint @param {number} [lo] @param {number} [hi] @param {boolean} [flip] */
  tile(a, b, c, d, tile, tint, lo = 1, hi = lo, flip = false) {
    const [u0, v0, u1, v1] = tileOf(tile);
    const [p, q] = [tone(tint, lo), tone(tint, hi)];
    this.face([a, b, c, d], [p, p, q, q], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], flip);
  }

  /** The corners of an upright rectangle on a side, from a0 to a1 along it, `at` where the side stands. @param {Side} side @param {number} a0 @param {number} a1 @param {number} at @param {number} y0 @param {number} y1 @returns {[V3, V3, V3, V3]} */
  rect(side, a0, a1, at, y0, y1) {
    if (side === 'f') return [[a0, y0, at], [a1, y0, at], [a1, y1, at], [a0, y1, at]];
    if (side === 'k') return [[a1, y0, at], [a0, y0, at], [a0, y1, at], [a1, y1, at]];
    if (side === 'r') return [[at, y0, a1], [at, y0, a0], [at, y1, a0], [at, y1, a1]];
    return [[at, y0, a0], [at, y0, a1], [at, y1, a1], [at, y1, a0]];
  }

  /** A wall laid with a strip, storey over storey. @param {Side} side @param {number} a0 @param {number} a1 @param {number} at @param {number} y0 @param {number} y1 @param {string} strip @param {number} tint @param {number} [lo] shade at its foot @param {number} [hi] under its eaves */
  wall(side, a0, a1, at, y0, y1, strip, tint, lo = 0.74, hi = 0.84) {
    if (a1 - a0 < 0.02 || y1 - y0 < 0.02) return;
    const tall = STRIPS[strip][2];
    const n = Math.max(1, Math.round((y1 - y0) / tall));
    const u0 = (a0 * 0.37) % 1;
    const u1 = u0 + (a1 - a0) / HOME_ATLAS.span;
    for (let i = 0; i < n; i++) {
      const [ya, yb] = [y0 + ((y1 - y0) * i) / n, y0 + ((y1 - y0) * (i + 1)) / n];
      const [va, vb] = [stripV(strip, 0), stripV(strip, Math.min(1, (yb - ya) / tall))];
      const [p, q] = [tone(tint, i === 0 ? lo : 1), tone(tint, i === n - 1 ? hi : 1)];
      this.face(this.rect(side, a0, a1, at, ya, yb), [p, p, q, q], [[u0, va], [u1, va], [u1, vb], [u0, vb]]);
    }
  }

  /** The four walls of a volume, or those named. @param {Vol} v @param {string} strip @param {number} tint @param {string} [sides] */
  walls(v, strip, tint, sides = 'fklr', y0 = v.y0, y1 = v.y1) {
    const lo = y0 < 0.5 ? 0.72 : 0.94;
    for (const s of sides) {
      if (s === 'f') this.wall('f', v.x0, v.x1, v.z1, y0, y1, strip, tint, lo);
      else if (s === 'k') this.wall('k', v.x0, v.x1, v.z0, y0, y1, strip, tint, lo);
      else if (s === 'l') this.wall('l', v.z0, v.z1, v.x0, y0, y1, strip, tint, lo);
      else this.wall('r', v.z0, v.z1, v.x1, y0, y1, strip, tint, lo);
    }
  }

  /** Any flat face laid with a strip: `a` to `b` is its foot. @param {V3[]} p @param {string} strip @param {number} tint @param {number} [lo] @param {number} [hi] @param {boolean} [flip] */
  slope(p, strip, tint, lo = 0.86, hi = 1.1, flip = false) {
    const [a, b] = p;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len];
    const uv = p.map((q) => {
      const e = [q[0] - a[0], q[1] - a[1], q[2] - a[2]];
      const u = e[0] * d[0] + e[1] * d[1] + e[2] * d[2];
      const t = Math.sqrt(Math.max(0, e[0] ** 2 + e[1] ** 2 + e[2] ** 2 - u * u));
      return /** @type {[number, number]} */ ([u / HOME_ATLAS.span, stripV(strip, Math.min(1, t / STRIPS[strip][2]))]);
    });
    this.face(p, p.map((_, i) => tone(tint, i < 2 ? lo : hi)), uv, flip);
  }

  /** A box, or the faces named: f k l r, t its top, b its bottom. @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z0 @param {number} z1 @param {number} tint @param {string} [faces] @param {string} [tile] */
  box(x0, x1, y0, y1, z0, z1, tint, faces = 'ftlr', tile = 'plain') {
    for (const s of faces) {
      if (s === 't') this.tile([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 'plain', tint, 1.08);
      else if (s === 'b') this.under.tile([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 'plain', tint, 0.55);
      else {
        const at = s === 'f' ? z1 : s === 'k' ? z0 : s === 'l' ? x0 : x1;
        const along = s === 'f' || s === 'k';
        const r = this.rect(/** @type {Side} */ (s), along ? x0 : z0, along ? x1 : z1, at, y0, y1);
        this.tile(...r, tile, tint, along ? 0.95 : 0.86, along ? 1 : 0.9);
      }
    }
  }

  /** A box that stands out from a side by `out`: `e` its two ends, f t b as above. @param {Side} side @param {number} a0 @param {number} a1 @param {number} y0 @param {number} y1 @param {number} at @param {number} out @param {number} tint @param {string} [faces] @param {string} [tile] */
  proud(side, a0, a1, y0, y1, at, out, tint, faces = 'fteb', tile = 'plain') {
    const ends = { f: 'lr', k: 'lr', l: 'fk', r: 'fk' }[side];
    const list = [...faces].map((c) => (c === 'f' ? side : c === 'e' ? ends : c)).join('');
    if (side === 'f') this.box(a0, a1, y0, y1, at, at + out, tint, list, tile);
    else if (side === 'k') this.box(a0, a1, y0, y1, at - out, at, tint, list, tile);
    else if (side === 'r') this.box(at, at + out, y0, y1, a0, a1, tint, list, tile);
    else this.box(at - out, at, y0, y1, a0, a1, tint, list, tile);
  }

  /** A picture on a side. @param {Side} side @param {number} mid @param {number} y0 @param {number} w @param {number} h @param {number} at @param {string} tile @param {number} [tint] */
  pane(side, mid, y0, w, h, at, tile, tint = WHITE) {
    const off = side === 'f' || side === 'r' ? 0.035 : -0.035;
    this.tile(...this.rect(side, mid - w / 2, mid + w / 2, at + off, y0, y0 + h), tile, tint);
  }

  /** Something thin that hangs free, seen from both sides. @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z @param {string} tile @param {number} tint */
  sheet(x0, x1, y0, y1, z, tile, tint) {
    this.tile([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], tile, tint, 0.9, 1);
    this.tile([x1, y0, z - 0.02], [x0, y0, z - 0.02], [x0, y1, z - 0.02], [x1, y1, z - 0.02], tile, tint, 0.8, 0.9);
  }

  /** A ceiling, seen from below. @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} y @param {number} [tint] */
  soffit(x0, x1, z0, z1, y, tint = 0xb8a68c) {
    this.under.tile([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], 'plain', tint, 0.5, 0.62);
  }
}

/** The back of a house of flats, a window or a glass door with its rail for every room: it faces another street as often as not. @param {Kit} k @param {Vol} v @param {number} floors */
function rear(k, v, floors) {
  const w = v.x1 - v.x0;
  const n = Math.max(1, Math.round(w / 3.4));
  for (let f = 0; f < floors; f++) {
    const y = GROUND + f * FLAT_FLOOR;
    for (let i = 0; i < n; i++) {
      const x = v.x0 + (w * (i + 0.5)) / n;
      if ((i + (k.lit > 0.1 ? 1 : 0)) % 3 === 2) k.b.pane('k', x, y + 1.15, 0.9, 0.9, v.z0, k.rng.next() < k.lit * 0.6 ? 'bathLit' : 'bathDark');
      else {
        k.b.pane('k', x, y + 0.2, Math.min(1.9, w / n - 0.5), 1.95, v.z0, tallTile(k));
        if (f) k.b.wall('k', x - 1, x + 1, v.z0 - 0.09, y + 0.12, y + 1.05, 'slats', 0xd8d8d2, 1, 1);
      }
    }
  }
}

/** What a house is drawn with: `b` for its shape, `d` for what is seen from near by, its dice and whether somebody is at home. @typedef {{ b: Pen, d: Pen, rng: Rng, lit: number }} Kit */

/** @param {Kit} k @param {string[]} dark @param {string[]} warm @param {string} cold */
const pickPane = (k, dark, warm, cold) => (k.rng.next() < k.lit ? (k.rng.chance(0.72) ? k.rng.pick(warm) : cold) : k.rng.pick(dark));
const winTile = (/** @type {Kit} */ k) => pickPane(k, ['winDark0', 'winDark1', 'winDark2', 'winDark3'], ['winWarm0', 'winWarm1', 'winWarm2'], 'winCold');
const tallTile = (/** @type {Kit} */ k) => pickPane(k, ['tallDark0', 'tallDark1'], ['tallWarm'], 'tallCold');

/** A sliding window in its frame: a sill, jambs, a little hood, and the case its storm shutters slide into. @param {Kit} k @param {Side} side @param {number} mid @param {number} y @param {number} w @param {number} h @param {number} at @param {{ tile?: string, plain?: boolean, box?: boolean, frame?: number }} [o] */
function win(k, side, mid, y, w, h, at, { tile = winTile(k), plain = false, box = k.rng.chance(0.45), frame = TRIM } = {}) {
  k.b.pane(side, mid, y, w, h, at, tile);
  const [a, b] = [mid - w / 2, mid + w / 2];
  k.d.proud(side, a - 0.08, b + 0.08, y - 0.1, y, at, 0.14, frame, 'ft');
  if (plain) return;
  k.d.proud(side, a - 0.1, b + 0.1, y + h, y + h + 0.08, at, 0.3, frame, 'ftb');
  k.d.proud(side, a - 0.08, a, y, y + h, at, 0.1, frame, 'fe');
  k.d.proud(side, b, b + 0.08, y, y + h, at, 0.1, frame, 'fe');
  if (box) k.d.proud(side, b + 0.08, b + 0.08 + w * 0.42, y - 0.05, y + h + 0.05, at, 0.17, 0xcfcdc4, 'fet');
}

/** The windows of a flank: seldom more than two, a small frosted one low. @param {Kit} k @param {Side} side @param {Vol} v @param {number} y @param {boolean} [low] */
function flank(k, side, v, y, low = false) {
  const len = v.z1 - v.z0;
  const at = side === 'l' ? v.x0 : v.x1;
  if (len < 3) return;
  win(k, side, v.z1 - len * 0.27, y + 0.95, 1.5, 1.1, at, { plain: true, box: false });
  if (len > 5.5) win(k, side, v.z1 - len * 0.72, y + 1.15, 0.8, 0.9, at, { tile: k.rng.next() < k.lit * 0.6 ? 'bathLit' : 'bathDark', plain: true, box: false });
  if (low) ac(k, side, v.z1 - len * 0.5, GROUND + 0.12, at);
}

/** An air conditioner's outdoor unit on its feet. @param {Kit} k @param {Side} side @param {number} mid @param {number} y @param {number} at */
function ac(k, side, mid, y, at) {
  k.d.proud(side, mid - 0.4, mid + 0.4, y, y + 0.58, at + (side === 'f' || side === 'r' ? 0.08 : -0.08), 0.3, WHITE, 'f', 'ac');
  k.d.proud(side, mid - 0.4, mid + 0.4, y, y + 0.58, at + (side === 'f' || side === 'r' ? 0.08 : -0.08), 0.3, 0xd9dad3, 'te');
}

/** A door with its lamp, one step up. @param {Kit} k @param {number} x @param {number} z @param {string} tile @param {number} [w] @param {number} [h] @param {boolean} [lamp] */
function door(k, x, z, tile, w = 1, h = 2.1, lamp = true) {
  k.b.pane('f', x, GROUND + 0.12, w, h, z, tile);
  k.d.box(x - w / 2 - 0.35, x + w / 2 + 0.35, 0, GROUND + 0.12, z, z + 0.55, 0xa8a49a, 'ftlr');
  if (lamp) k.b.proud('f', x + w / 2 + 0.16, x + w / 2 + 0.36, GROUND + 1.85, GROUND + 2.15, z, 0.16, WHITE, 'feb', 'lampWarm');
}

/** A gutter pipe at a front corner. @param {Kit} k @param {number} x @param {number} z @param {number} y0 @param {number} y1 @param {number} [tint] */
const pipe = (k, x, z, y0, y1, tint = 0x8e8a80) => k.d.box(x - 0.045, x + 0.045, y0, y1, z, z + 0.09, tint, 'flr');

/** The aerial every roof has. @param {Kit} k @param {number} x @param {number} y @param {number} z */
function aerial(k, x, y, z) {
  k.d.box(x - 0.03, x + 0.03, y - 0.6, y + 1.5, z - 0.03, z + 0.03, METAL, 'fklr');
  k.d.box(x - 0.55, x + 0.55, y + 1.36, y + 1.41, z - 0.03, z + 0.03, METAL, 'fk');
  for (const e of [-0.45, 0, 0.45]) k.d.box(x + e - 0.02, x + e + 0.02, y + 1.38, y + 1.42, z - 0.35, z + 0.35, METAL, 'lr');
}

/**
 * A gabled roof with eaves, verges and a ridge. `axis` says along what the ridge runs, `at` where across it lies (the middle), so that one side may be long and low.
 * @param {Kit} k @param {Vol} v the walls under it @param {number} rise @param {{ axis?: 'x' | 'z', at?: number, over?: number, verge?: number, strip?: string, tint: number, wall: string, wtint: number, ridge?: number }} o
 */
function gable(k, v, rise, { axis = 'x', at, over = 0.5, verge = 0.38, strip = 'kawara', tint, wall, wtint, ridge = 0x3c4046 }) {
  const x = axis === 'x';
  const y = v.y1;
  const [a0, a1, c0, c1] = x ? [v.x0, v.x1, v.z0, v.z1] : [v.z0, v.z1, v.x0, v.x1];
  const mid = at ?? (c0 + c1) / 2;
  const top = y + rise;
  /** @returns {V3} */
  const p = (/** @type {number} */ a, /** @type {number} */ h, /** @type {number} */ c) => (x ? [a, h, c] : [c, h, a]);
  for (const s of [1, -1]) {
    const edge = s > 0 ? c1 : c0;
    const pitch = rise / Math.abs(edge - mid);
    const [low, out] = [y - over * pitch, edge + s * over];
    const [b0, b1] = [a0 - verge, a1 + verge];
    const flip = (s < 0) !== !x;
    k.b.slope([p(b0, low + 0.1, out), p(b1, low + 0.1, out), p(b1, top + 0.1, mid), p(b0, top + 0.1, mid)], strip, tint, 0.86, 1.1, flip);
    // The eaves' edge with its gutter, the boards under it, and the verge at both ends.
    k.b.tile(p(b0, low - 0.1, out), p(b1, low - 0.1, out), p(b1, low + 0.1, out), p(b0, low + 0.1, out), 'plain', 0x4a4640, 0.8, 1, flip);
    k.d.tile(p(b0, y - 0.05, edge), p(b1, y - 0.05, edge), p(b1, low - 0.1, out), p(b0, low - 0.1, out), 'plain', 0xb8a68c, 0.5, 0.62, flip);
    for (const e of [1, -1]) {
      const a = e > 0 ? b1 : b0;
      k.b.tile(p(a, low - 0.1, out), p(a, top - 0.12, mid), p(a, top + 0.12, mid), p(a, low + 0.12, out), 'plain', 0x5a544c, 0.9, 1, (e < 0) !== flip);
      const wallEnd = e > 0 ? a1 : a0;
      k.d.tile(p(wallEnd, low - 0.1, out), p(wallEnd, top - 0.12, mid), p(a, top - 0.12, mid), p(a, low - 0.1, out), 'plain', 0xb8a68c, 0.55, 0.6, (e < 0) !== flip);
    }
  }
  for (const e of [1, -1]) {
    const a = e > 0 ? a1 : a0;
    k.b.slope([p(a, y - 0.02, c1), p(a, y - 0.02, c0), p(a, top, mid)], wall, wtint, 1, 0.86, (e < 0) !== !x);
    if (rise > 1.3) k.d.proud(x ? (e > 0 ? 'r' : 'l') : (e > 0 ? 'f' : 'k'), mid - 0.28, mid + 0.28, y + rise * 0.42, y + rise * 0.42 + 0.34, a, 0.05, 0x6a665e, 'ft');
  }
  const [r0, r1] = [a0 - verge - 0.06, a1 + verge + 0.06];
  const b = x ? /** @type {const} */ ([r0, r1, top + 0.02, top + 0.27, mid - 0.13, mid + 0.13]) : /** @type {const} */ ([mid - 0.13, mid + 0.13, top + 0.02, top + 0.27, r0, r1]);
  k.b.box(...b, ridge, 'fklrt');
  if (strip === 'kawara') for (const r of [r0, r1]) {
    const e = x ? /** @type {const} */ ([r - 0.09, r + 0.09, top - 0.08, top + 0.46, mid - 0.22, mid + 0.22]) : /** @type {const} */ ([mid - 0.22, mid + 0.22, top - 0.08, top + 0.46, r - 0.09, r + 0.09]);
    k.d.box(...e, ridge, 'fklrt');
  }
}

/**
 * A hipped roof, its ridge along x; with `gablet` the ends stand up again halfway, as on old farmhouses and temples.
 * @param {Kit} k @param {Vol} v @param {number} rise @param {{ over?: number, tint: number, wtint?: number, gablet?: boolean, strip?: string }} o
 */
function hip(k, v, rise, { over = 0.55, tint, wtint = 0xe8e2d4, gablet = false, strip = 'kawara' }) {
  const [mx, mz] = [(v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2];
  const [hw, hd] = [(v.x1 - v.x0) / 2, (v.z1 - v.z0) / 2];
  const pitch = rise / hd;
  const [low, top] = [v.y1 - over * pitch + 0.1, v.y1 + rise];
  const cut = gablet ? 0.52 : 1;
  const inset = (hd + over) * cut;
  const [w, d] = [hw + over, hd + over];
  const yk = low + (top - low) * cut;
  const [kx, kz] = [Math.max(0.3, w - inset), d * (1 - cut)];
  for (const s of [1, -1]) {
    const f = s < 0;
    k.b.slope([[mx - w, low, mz + s * d], [mx + w, low, mz + s * d], [mx + kx, yk, mz + s * kz], [mx - kx, yk, mz + s * kz]], strip, tint, 0.86, 1.06, f);
    k.b.slope([[mx + s * w, low, mz + d], [mx + s * w, low, mz - d], [mx + s * kx, yk, mz - kz], [mx + s * kx, yk, mz + kz]], strip, tint, 0.8, 1, f);
    k.b.tile([mx - w, low - 0.2, mz + s * d], [mx + w, low - 0.2, mz + s * d], [mx + w, low, mz + s * d], [mx - w, low, mz + s * d], 'plain', 0x4a4640, 0.8, 1, f);
    k.b.tile([mx + s * w, low - 0.2, mz + d], [mx + s * w, low - 0.2, mz - d], [mx + s * w, low, mz - d], [mx + s * w, low, mz + d], 'plain', 0x4a4640, 0.75, 0.95, f);
    k.d.tile([mx - hw, v.y1 - 0.04, mz + s * hd], [mx + hw, v.y1 - 0.04, mz + s * hd], [mx + w, low - 0.2, mz + s * d], [mx - w, low - 0.2, mz + s * d], 'plain', 0xb8a68c, 0.5, 0.62, f);
    k.d.tile([mx + s * hw, v.y1 - 0.04, mz + hd], [mx + s * hw, v.y1 - 0.04, mz - hd], [mx + s * w, low - 0.2, mz - d], [mx + s * w, low - 0.2, mz + d], 'plain', 0xb8a68c, 0.5, 0.6, f);
    if (gablet) {
      const gx = kx + 0.32;
      k.b.slope([[mx - gx, yk - 0.02, mz + s * (kz + 0.02)], [mx + gx, yk - 0.02, mz + s * (kz + 0.02)], [mx + gx, top + 0.06, mz], [mx - gx, top + 0.06, mz]], strip, tint, 1.02, 1.12, f);
      k.b.slope([[mx + s * kx, yk, mz + kz], [mx + s * kx, yk, mz - kz], [mx + s * kx, top, mz]], 'plaster', wtint, 0.8, 0.9, f);
      for (const e of [1, -1]) k.b.tile([mx + s * gx, yk - 0.16, mz + e * (kz + 0.05)], [mx + s * gx, top - 0.14, mz], [mx + s * gx, top + 0.08, mz], [mx + s * gx, yk + 0.06, mz + e * (kz + 0.05)], 'plain', 0x5a544c, 1, 1, f !== e < 0);
    }
  }
  const r = (gablet ? kx + 0.36 : kx + 0.1);
  k.b.box(mx - r, mx + r, top, top + 0.3, mz - 0.15, mz + 0.15, 0x3c4046, 'fklrt');
  for (const s of [1, -1]) k.d.box(mx + s * r - 0.1, mx + s * r + 0.1, top - 0.1, top + 0.54, mz - 0.25, mz + 0.25, 0x3c4046, 'fklrt');
}

/** One leaning plane over a volume, `h` its height at (x, z): the walls go up to it, its edge stands out by `over`. @param {Kit} k @param {Vol} v @param {(x: number, z: number) => number} h @param {{ over?: number, strip?: string, tint: number, wall: string, wtint: number, along?: 'x' | 'z' }} o */
function lean(k, v, h, { over = 0.35, strip = 'seam', tint, wall, wtint, along = 'z' }) {
  const y = v.y1;
  const { x0, x1, z0, z1 } = v;
  const up = (/** @type {number} */ x, /** @type {number} */ z) => Math.max(y, h(x, z));
  k.b.slope([[x0, y, z1], [x1, y, z1], [x1, up(x1, z1), z1], [x0, up(x0, z1), z1]], wall, wtint, 1, 0.86);
  k.b.slope([[x1, y, z0], [x0, y, z0], [x0, up(x0, z0), z0], [x1, up(x1, z0), z0]], wall, wtint, 1, 0.86);
  k.b.slope([[x1, y, z1], [x1, y, z0], [x1, up(x1, z0), z0], [x1, up(x1, z1), z1]], wall, wtint, 1, 0.86);
  k.b.slope([[x0, y, z0], [x0, y, z1], [x0, up(x0, z1), z1], [x0, up(x0, z0), z0]], wall, wtint, 1, 0.86);
  const [a, b, c, d] = [x0 - over, x1 + over, z0 - over, z1 + over];
  const q = /** @type {V3[]} */ ([[a, h(a, d), d], [b, h(b, d), d], [b, h(b, c), c], [a, h(a, c), c]]);
  k.b.slope((along === 'z' ? q : [q[1], q[2], q[3], q[0]]).map(([x, yy, z]) => [x, yy + 0.14, z]), strip, tint, 0.95, 1.08);
  k.d.tile(/** @type {V3} */ (q[3]), /** @type {V3} */ (q[2]), /** @type {V3} */ (q[1]), /** @type {V3} */ (q[0]), 'plain', 0xa89880, 0.55);
  for (let i = 0; i < 4; i++) {
    const [p, r] = [q[i], q[(i + 1) % 4]];
    k.b.tile([p[0], p[1] - 0.06, p[2]], [r[0], r[1] - 0.06, r[2]], [r[0], r[1] + 0.15, r[2]], [p[0], p[1] + 0.15, p[2]], 'plain', tint, 0.62, 0.75);
  }
}

/** A lean-to roof against a front wall, from `z0` at height `hi` down to `z1` at `lo`. @param {Kit} k @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} hi @param {number} lo @param {number} tint @param {string} [strip] */
function pent(k, x0, x1, z0, z1, hi, lo, tint, strip = 'kawara') {
  k.b.slope([[x0, lo, z1], [x1, lo, z1], [x1, hi, z0], [x0, hi, z0]], strip, tint);
  k.b.tile([x0, lo - 0.16, z1], [x1, lo - 0.16, z1], [x1, lo, z1], [x0, lo, z1], 'plain', 0x4a4640, 0.8, 1);
  k.d.tile([x0, hi - 0.16, z0], [x1, hi - 0.16, z0], [x1, lo - 0.16, z1], [x0, lo - 0.16, z1], 'plain', 0xa08a6c, 0.5, 0.6);
  for (const [x, f] of /** @type {[number, boolean][]} */ ([[x1, false], [x0, true]])) k.b.tile([x, lo - 0.16, z1], [x, hi - 0.16, z0], [x, hi, z0], [x, lo, z1], 'plain', 0x5a544c, 0.85, 0.95, f);
}

/** Washing on a pole. @param {Kit} k @param {number} x0 @param {number} x1 @param {number} y @param {number} z */
function washing(k, x0, x1, y, z) {
  k.d.box(x0, x1, y, y + 0.04, z - 0.02, z + 0.02, 0xc8ccd0, 'fkt');
  for (let x = x0 + 0.15; x < x1 - 0.4;) {
    const w = k.rng.range(0.3, 0.62);
    if (k.rng.chance(0.85)) k.d.sheet(x, Math.min(x1, x + w), y - k.rng.range(0.4, 0.85), y - 0.01, z, 'plain', k.rng.pick(CLOTHES));
    x += w + k.rng.range(0.06, 0.2);
  }
}

/**
 * A balcony: slab, rail and what hangs over it.
 * @param {Kit} k @param {number} x0 @param {number} x1 @param {number} z0 the wall @param {number} z1 @param {number} y its floor @param {'solid' | 'slats' | 'frosted' | 'screen'} style @param {number} tint @param {{ things?: boolean, ends?: boolean }} [o]
 */
function balcony(k, x0, x1, z0, z1, y, style, tint, { things = true, ends = true } = {}) {
  k.b.box(x0, x1, y - 0.18, y, z0, z1, 0xc8c4ba, ends ? 'fblr' : 'fb');
  const top = y + 1.08;
  if (style === 'solid') {
    k.b.box(x0, x1, y, top, z1 - 0.12, z1, tint, 'ft');
    if (ends) { k.b.box(x0, x0 + 0.1, y, top, z0, z1, tint, 'lt'); k.b.box(x1 - 0.1, x1, y, top, z0, z1, tint, 'rt'); }
    k.d.box(x0 - 0.03, x1 + 0.03, top, top + 0.07, z1 - 0.15, z1 + 0.03, METAL, 'ftlr');
  } else {
    if (style !== 'screen') k.b.wall('f', x0, x1, z1, y, top, style === 'slats' ? 'slats' : 'glass', tint, 1, 1);
    else {
      const n = Math.max(1, Math.round((x1 - x0) / 2));
      for (let i = 0; i < n; i++) k.b.tile(...k.b.rect('f', x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, z1, y, top), style, tint);
    }
    if (ends) { const side = style === 'frosted' ? 'glass' : 'slats'; k.b.wall('l', z0, z1, x0, y, top, side, tint, 0.9, 0.9); k.b.wall('r', z0, z1, x1, y, top, side, tint, 0.9, 0.9); }
    k.d.box(x0, x1, top, top + 0.07, z1 - 0.06, z1 + 0.05, style === 'screen' ? 0x6a4a30 : METAL, 'ftb');
  }
  if (!things) return;
  const w = x1 - x0;
  if (k.rng.chance(0.42)) {
    const x = x0 + k.rng.range(0.25, Math.max(0.3, w - 1.4));
    const tile = k.rng.pick(['futon0', 'futon1', 'futon2']);
    k.d.box(x, x + 1.05, y + 0.32, top + 0.16, z1 + 0.02, z1 + 0.12, WHITE, 'f', tile);
    k.d.box(x, x + 1.05, y + 0.32, top + 0.16, z1 - 0.16, z1 + 0.12, 0xe4e0d6, 'tlr');
  }
  if (w > 1.8 && k.rng.chance(0.3)) washing(k, x0 + 0.2, x1 - 0.2, y + 1.98, z1 - 0.32);
}

/** The house's belt between its storeys, corner boards and foundation: what keeps a corner from being one edge. @param {Kit} k @param {Vol} v @param {number} tint */
function dress(k, v, tint, belt = true, foot = true) {
  if (foot) k.d.box(v.x0 - 0.05, v.x1 + 0.05, 0, GROUND + 0.32, v.z0, v.z1 + 0.05, 0x9c988e, 'flrt');
  if (belt) k.b.box(v.x0 - 0.07, v.x1 + 0.07, v.y1 - 0.24, v.y1 - 0.06, v.z0 - 0.02, v.z1 + 0.07, tint, 'flrtb');
}

/** What a house wears: its walls below and above, and its roof. @param {Kit} k @param {string} design */
function clothes(k, design) {
  const { rng } = k;
  const plain = { lower: 'plaster', ltint: rng.pick(PLASTERS), upper: 'plaster', utint: 0, tint: rng.pick(KAWARA), strip: 'kawara' };
  plain.utint = plain.ltint;
  const r = rng.next();
  const old = design === 'irimoya' || design === 'salt';
  if (old ? r < 0.5 : r < 0.16) return { ...plain, lower: 'boards', ltint: rng.pick(WOODS) };
  if (r < 0.4) return { ...plain, lower: 'stone', ltint: rng.pick(STONES), utint: rng.pick(PLASTERS) };
  if (old || r < 0.58) return plain;
  if (r < 0.82) return { ...plain, lower: 'siding', ltint: rng.pick(SIDINGS), upper: 'siding', utint: rng.pick(SIDINGS), strip: rng.chance(0.5) ? 'seam' : 'kawara', tint: rng.pick(SEAMS) };
  return { ...plain, lower: 'boards', ltint: rng.chance(0.5) ? BLACK : rng.pick(WOODS), upper: rng.chance(0.5) ? 'boards' : 'plaster', utint: rng.chance(0.5) ? BLACK : 0xeeeae0, strip: 'seam', tint: 0x4c5258 };
}

/** @param {Kit} k @param {import('./homes.js').HomeShape} s */
function house(k, s) {
  const { b, d, rng } = k;
  const V = s.vols;
  const c = clothes(k, s.design);
  const roof = { tint: c.tint, strip: c.strip, wall: c.upper, wtint: c.utint };
  const entry = rng.pick(['doorWood', 'doorSlit', 'doorSlit', 'genkan', 'genkanLit']);

  if (s.design === 'irimoya') {
    b.walls(V.g, 'plaster', c.ltint, 'klr');
    const { x0, x1, z1 } = V.g;
    hip(k, V.g, s.top - 3.1, { over: 0.58, tint: c.tint, gablet: true });
    // A front of paper and glass behind a wooden walk, as deep as the eaves.
    const p = V.porch;
    const lit = rng.next() < k.lit;
    b.wall('f', x0, x1, z1, 0, 3.1, 'boards', 0x7a5a3e, 0.7, 0.62);
    for (const [a, e] of [[x0 + 0.3, p.x0 - 0.15], [p.x1 + 0.15, x1 - 0.3]]) {
      const n = Math.round((e - a) / 1.75);
      for (let i = 0; i < n; i++) b.pane('f', a + ((e - a) * (i + 0.5)) / n, GROUND + 0.5, (e - a) / n - 0.12, 2, z1, lit && i < 2 ? 'shojiWarm' : 'shojiDark');
      if (e - a > 1) {
        b.box(a, e, GROUND + 0.28, GROUND + 0.42, z1, z1 + 0.85, 0x8a6844, 'ftlr');
        for (let x = a + 0.1; x <= e; x += Math.max(1.2, (e - a - 0.2) / 2)) d.box(x - 0.06, x + 0.06, 0, 3, z1 + 0.72, z1 + 0.84, 0x6a4e34, 'flr');
      }
    }
    b.walls(p, 'plaster', c.ltint, 'lr');
    b.wall('f', p.x0, p.x1, p.z1, 0, p.y1, 'plaster', c.ltint);
    gable(k, p, 0.75, { axis: 'z', over: 0.42, verge: 0.5, tint: c.tint, wall: 'plaster', wtint: 0xe8e2d4 });
    door(k, s.door.x, p.z1, rng.pick(['genkan', 'genkanLit']), 1.5, 2);
    for (const side of /** @type {const} */ (['l', 'r'])) flank(k, side, V.g, 0, side === 'r');
    aerial(k, x0 + 1.6, s.top - 0.4, 0);
    return;
  }

  if (s.design === 'wing') {
    b.walls(V.wing, c.lower, c.ltint, 'fklr');
    b.walls(V.g, c.lower, c.ltint, 'fkr');
    const across = { x0: V.wing.x0, x1: V.g.x1, z0: V.g.z0, z1: V.g.z1, y0: 0, y1: 3.1 };
    gable(k, across, 1.75, { ...roof, wall: c.lower, wtint: c.ltint });
    gable(k, V.wing, 1.5, { ...roof, axis: 'z', wall: c.lower, wtint: c.ltint });
    dress(k, V.wing, TRIM, false);
    dress(k, V.g, TRIM, false);
    const mid = (V.wing.x0 + V.wing.x1) / 2;
    win(k, 'f', mid, GROUND + 0.5, 2.1, 1.75, V.wing.z1, { tile: tallTile(k), box: false });
    door(k, s.door.x, V.g.z1, entry);
    pent(k, s.door.x - 0.75, s.door.x + 0.95, V.g.z1, V.g.z1 + 1.0, 2.95, 2.75, c.tint, c.strip);
    if (V.g.x1 - s.door.x > 2.6) win(k, 'f', V.g.x1 - 1.35, GROUND + 0.95, 1.5, 1.1, V.g.z1);
    flank(k, 'l', V.wing, 0, true);
    flank(k, 'r', V.g, 0);
    aerial(k, V.g.x1 - 1.4, 5, V.g.z0 + 2.6);
    return;
  }

  if (s.design === 'skirt') {
    const { g, porch, u } = V;
    b.walls(g, c.lower, c.ltint, 'fkl');
    b.walls(porch, c.lower, c.ltint, 'fkr');
    b.wall('r', porch.z1, g.z1, g.x1, 0, L1, c.lower, c.ltint);
    b.walls(u, c.upper, c.utint);
    // The tiled skirt round two sides of the upper floor, mitred at the corner.
    const [zo, xo] = [g.z1 + 0.5, porch.x1 + 0.5];
    const [hi, lo] = [L1 + 0.62, L1 - 0.12];
    b.slope([[g.x0 - 0.35, lo, zo], [xo, lo, zo], [u.x1, hi, u.z1], [g.x0 - 0.35, hi, u.z1]], 'kawara', c.tint);
    b.slope([[xo, lo, zo], [xo, lo, porch.z0], [u.x1, hi, porch.z0], [u.x1, hi, u.z1]], 'kawara', c.tint, 0.8, 1);
    b.box(g.x0 - 0.35, xo, lo - 0.17, lo, porch.z0, zo, 0x5a544c, 'flrb');
    b.slope([[g.x0 - 0.35, lo, zo - 0.02], [g.x0 - 0.35, hi, u.z1], [g.x0 - 0.35, lo, u.z1]], 'plaster', c.ltint, 0.8, 0.9, true);
    d.box(porch.x1 - 0.2, porch.x1 - 0.06, 0, lo - 0.1, g.z1 - 0.16, g.z1 - 0.02, 0x7a5a40, 'fklr');
    if (rng.chance(0.55)) hip(k, u, 1.7, { tint: c.tint, strip: c.strip, gablet: rng.chance(0.5), wtint: c.utint });
    else gable(k, u, 1.8, roof);
    dress(k, g, TRIM, false);
    const [mx, w] = [(g.x0 + g.x1) / 2, g.x1 - g.x0];
    win(k, 'f', mx - w * 0.08, GROUND + 0.22, Math.min(2.6, w * 0.5), 2, g.z1, { tile: tallTile(k), box: true });
    door(k, s.door.x, porch.z1, entry);
    const uw = u.x1 - u.x0;
    if (rng.chance(0.6)) {
      const [x0, x1] = [u.x0 + 0.5, u.x0 + uw * 0.62];
      balcony(k, x0, x1, u.z1, u.z1 + 1.1, L1 + 0.5, rng.pick(['slats', 'frosted', 'solid']), 0xe4e2da);
      win(k, 'f', (x0 + x1) / 2, L1 + 0.5, 1.9, 1.8, u.z1, { tile: tallTile(k), plain: true });
    } else win(k, 'f', u.x0 + uw * 0.28, L1 + 1, 1.75, 1.15, u.z1);
    win(k, 'f', u.x1 - 1.15, L1 + 1.05, 1.2, 1.05, u.z1, { box: false });
    flank(k, 'l', { ...g, z1: u.z1 }, 0, true);
    flank(k, 'l', u, L1);
    flank(k, 'r', { ...porch, z1: u.z1 }, 0);
    flank(k, 'r', u, L1);
    pipe(k, g.x0 + 0.1, g.z1, 0, lo - 0.1);
    aerial(k, u.x0 + 1.2, u.y1 + 1.5, (u.z0 + u.z1) / 2);
    return;
  }

  if (s.design === 'cross') {
    const { wing, g } = V;
    b.walls(wing, c.lower, c.ltint, 'fkl', 0, L1);
    b.walls(wing, c.upper, c.utint, 'fkl', L1, wing.y1);
    b.walls(g, c.lower, c.ltint, 'fkr', 0, L1);
    b.walls(g, c.upper, c.utint, 'fkr', L1, g.y1);
    b.wall('r', g.z1, wing.z1, wing.x1, 0, L1, c.lower, c.ltint);
    b.wall('r', g.z1, wing.z1, wing.x1, L1, wing.y1, c.upper, c.utint, 0.94);
    gable(k, { ...g, x0: wing.x0 }, 1.95, roof);
    gable(k, wing, 1.55, { ...roof, axis: 'z' });
    dress(k, { ...wing, y1: L1 + 0.12 }, c.lower === c.upper ? TRIM : 0x8a7a66);
    dress(k, { ...g, y1: L1 + 0.12 }, c.lower === c.upper ? TRIM : 0x8a7a66);
    const [mx, w] = [(wing.x0 + wing.x1) / 2, wing.x1 - wing.x0];
    // The bay window under the front gable.
    const bw = Math.min(2.5, w - 1);
    b.box(mx - bw / 2, mx + bw / 2, GROUND + 0.5, GROUND + 2.25, wing.z1, wing.z1 + 0.42, c.utint, 'lrb');
    pent(k, mx - bw / 2 - 0.15, mx + bw / 2 + 0.15, wing.z1, wing.z1 + 0.58, GROUND + 2.55, GROUND + 2.27, c.tint, c.strip);
    b.pane('f', mx, GROUND + 0.75, bw, 1.5, wing.z1 + 0.39, winTile(k));
    b.box(mx - bw / 2, mx + bw / 2, GROUND + 0.5, GROUND + 0.75, wing.z1, wing.z1 + 0.42, TRIM, 'f');
    win(k, 'f', mx, L1 + 0.95, 1.7, 1.2, wing.z1);
    door(k, s.door.x, g.z1, entry);
    const end = s.bay ? s.bay.x0 - 0.05 : g.x1;
    if (rng.chance(0.55)) {
      balcony(k, wing.x1, g.x1, g.z1, wing.z1 - 0.25, L1 + 0.1, rng.pick(['solid', 'slats', 'frosted']), 0xe4e2da);
      win(k, 'f', (wing.x1 + g.x1) / 2 + 0.3, L1 + 0.12, 1.9, 1.9, g.z1, { tile: tallTile(k), plain: true });
      d.box(g.x1 - 0.16, g.x1 - 0.04, 0, L1, wing.z1 - 0.4, wing.z1 - 0.28, 0x8a8478, 'fklr');
    } else {
      pent(k, wing.x1, g.x1 + 0.3, g.z1, wing.z1 - 0.1, L1 + 0.35, L1 - 0.28, c.tint, c.strip);
      win(k, 'f', (wing.x1 + g.x1) / 2, L1 + 1, 1.8, 1.15, g.z1);
    }
    if (end - s.door.x > 2.4) win(k, 'f', (s.door.x + 0.7 + end) / 2, GROUND + 1.0, 1.4, 1.05, g.z1, { box: false });
    for (const y of [0, L1]) {
      flank(k, 'l', wing, y, !y);
      flank(k, 'r', g, y);
    }
    pipe(k, wing.x0 + 0.1, wing.z1, 0, wing.y1);
    pipe(k, g.x1 - 0.1, g.z1, 0, g.y1);
    aerial(k, g.x1 - 1.3, g.y1 + 1.6, g.z0 + 2);
    return;
  }

  if (s.design === 'overhang') {
    const { g, back, u, side } = V;
    const accent = c.lower === 'boards' ? { strip: 'boards', tint: c.ltint } : rng.pick([{ strip: 'boards', tint: 0x9a6a42 }, { strip: 'boards', tint: BLACK }, { strip: 'stone', tint: 0x8c8880 }]);
    const wall = c.upper === 'boards' ? { strip: 'siding', tint: 0xe8e4d8 } : { strip: c.upper, tint: c.utint };
    b.walls(g, accent.strip, accent.tint, 'fkl');
    b.walls(back, accent.strip, accent.tint, 'fkr');
    b.wall('r', back.z1, g.z1, g.x1, 0, L1, accent.strip, accent.tint);
    b.walls(u, wall.strip, wall.tint, 'fklr');
    b.walls(side, accent.strip, accent.tint, 'fkr');
    b.soffit(u.x0, u.x1, g.z1, u.z1, u.y0);
    b.soffit(side.x0, side.x1, back.z1, u.z1, u.y0);
    lean(k, u, (_x, z) => u.y1 + 0.1 + ((z - u.z0) / (u.z1 - u.z0)) * 0.95, { tint: 0x5a626a, wall: wall.strip, wtint: wall.tint });
    lean(k, side, (_x, z) => side.y1 + 0.5 - ((z - side.z0) / (side.z1 - side.z0)) * 0.42, { tint: 0x5a626a, wall: accent.strip, wtint: accent.tint, over: 0.18 });
    balcony(k, side.x0, side.x1, side.z1, u.z1, L1, rng.pick(['solid', 'frosted', 'screen']), rng.chance(0.5) ? wall.tint : 0xe4e2da, { ends: true });
    win(k, 'f', (side.x0 + side.x1) / 2, L1 + 0.02, 1.9, 1.9, side.z1, { tile: tallTile(k), plain: true });
    b.box(side.x1 - 0.2, side.x1 - 0.02, 0, u.y0, u.z1 - 0.2, u.z1 - 0.02, wall.tint, 'fklr');
    const w = u.x1 - u.x0;
    win(k, 'f', u.x0 + w * 0.3, L1 + 0.75, 1.9, 1.35, u.z1, { box: false, frame: DARK });
    b.pane('f', u.x1 - 0.75, L1 + 0.6, 0.5, 1.9, u.z1, rng.next() < k.lit ? 'stairLit' : 'bathDark');
    d.proud('f', u.x1 - 1.04, u.x1 - 0.46, L1 + 0.5, L1 + 2.6, u.z1, 0.08, DARK, 'te');
    door(k, s.door.x, g.z1, rng.pick(['doorWood', 'doorSlit']));
    if (s.door.x - g.x0 > 2.6) win(k, 'f', g.x0 + (s.door.x - g.x0) * 0.42, GROUND + 0.85, 1.6, 1.2, g.z1, { box: false, frame: DARK });
    b.box(u.x0 - 0.04, u.x1 + 0.04, u.y0 - 0.02, u.y0 + 0.16, u.z0, u.z1 + 0.05, DARK, 'flr');
    for (const y of [0, L1]) {
      flank(k, 'l', y ? u : g, y, !y);
      flank(k, 'r', y ? side : back, y);
    }
    pipe(k, u.x0 + 0.1, u.z1, u.y0, u.y1, DARK);
    return;
  }

  // One long roof from the ridge down to the front eaves, a dormer in it.
  const { g, dormer } = V;
  const at = g.z0 + (g.z1 - g.z0) * 0.32;
  b.walls(g, c.lower, c.ltint);
  gable(k, g, s.top - g.y1 - 0.2, { ...roof, at, over: 0.58, wall: c.upper, wtint: c.utint });
  const roofAt = (/** @type {number} */ z) => g.y1 + ((g.z1 - z) / (g.z1 - at)) * (s.top - g.y1 - 0.2);
  const foot = roofAt(dormer.z1);
  b.walls({ ...dormer, y0: foot }, c.upper, c.utint, 'f');
  for (const [x, flip] of /** @type {[number, boolean][]} */ ([[dormer.x1, false], [dormer.x0, true]])) {
    const zk = g.z1 - ((dormer.y1 - g.y1) / (s.top - g.y1 - 0.2)) * (g.z1 - at);
    b.slope([[x, foot, dormer.z1], [x, dormer.y1, zk], [x, dormer.y1, dormer.z1]], c.upper, c.utint, 0.9, 0.85, flip);
  }
  pent(k, dormer.x0 - 0.35, dormer.x1 + 0.35, at + 0.5, dormer.z1 + 0.5, dormer.y1 + 0.75, dormer.y1, c.tint, c.strip);
  const dw = dormer.x1 - dormer.x0;
  for (const e of dw > 4 ? [0.27, 0.73] : [0.5]) win(k, 'f', dormer.x0 + dw * e, foot + 0.35, 1.55, dormer.y1 - foot - 0.62, dormer.z1, { box: false });
  dress(k, g, TRIM, false);
  win(k, 'f', g.x0 + (s.door.x - g.x0) * 0.4, GROUND + 0.2, 2.7, 2, g.z1, { tile: tallTile(k) });
  b.box(g.x0 + 0.5, s.door.x - 1, GROUND + 0.05, GROUND + 0.2, g.z1, g.z1 + 0.8, 0x8a6844, 'ftlr');
  door(k, s.door.x, g.z1, entry);
  for (const x of [g.x0 + 0.1, g.x1 - 0.1]) d.box(x - 0.07, x + 0.07, 0, g.y1 - 0.3, g.z1 + 0.3, g.z1 + 0.44, 0x6a4e34, 'fklr');
  flank(k, 'l', g, 0, true);
  flank(k, 'r', g, 0);
  for (const side of /** @type {const} */ (['l', 'r'])) win(k, side, at, L1 + 0.75, 1.3, 1, side === 'l' ? g.x0 : g.x1, { plain: true, box: false });
  aerial(k, g.x1 - 1.5, s.top - 0.2, at);
}

/** @param {Kit} k @param {import('./homes.js').HomeShape} s */
function townhouse(k, s) {
  const { b, d, rng } = k;
  const V = s.vols;
  const c = clothes(k, s.design);
  const accent = rng.pick([{ strip: 'stone', tint: rng.pick(STONES) }, { strip: 'boards', tint: 0x9a6a42 }, { strip: 'boards', tint: BLACK }, { strip: 'siding', tint: 0x93a3aa }]);
  if (s.design === 'black') Object.assign(c, { upper: 'boards', utint: rng.pick([0x4c5056, 0x6a5e52, 0x566470, 0x8a7a66]) });
  const roof = { tint: c.strip === 'seam' ? c.tint : 0x5a626a, wall: c.upper, wtint: c.utint };
  const high = L1 + FLOOR * (s.floors - 1);
  /** The front windows of the floors above, one row each. @param {number} x0 @param {number} x1 @param {number} z @param {number} from @param {number} to */
  const rows = (x0, x1, z, from, to) => {
    const w = x1 - x0;
    for (let y = from, i = 0; y < to - 1; y += FLOOR, i++) {
      if (w > 3.8) {
        win(k, 'f', x0 + w * 0.3, y + 0.85, Math.min(1.8, w * 0.38), 1.2, z, { box: false });
        win(k, 'f', x0 + w * 0.76, y + (i % 2 ? 0.85 : 0.5), 0.75, i % 2 ? 1.1 : 1.6, z, { box: false, plain: true });
      } else win(k, 'f', x0 + w * 0.5, y + 0.8, Math.min(1.7, w - 0.8), 1.25, z, { box: false });
    }
  };

  if (s.design === 'gable') {
    const { g, porch, u } = V;
    b.walls(g, accent.strip, accent.tint, 'fkl');
    b.walls(porch, accent.strip, accent.tint, 'fkr');
    b.wall('r', porch.z1, g.z1, g.x1, 0, L1, accent.strip, accent.tint);
    b.walls(u, c.upper, c.utint);
    gable(k, u, s.top - high, { ...roof, axis: 'z', over: 0.4, verge: 0.42, strip: c.strip, tint: c.tint });
    b.soffit(porch.x0, porch.x1, porch.z1, g.z1, L1 - 0.18);
    balcony(k, u.x0, u.x1, u.z1, g.z1 + 0.15, L1, rng.pick(['slats', 'frosted', 'solid']), 0xe4e2da);
    const mid = 0;
    win(k, 'f', mid - 0.2, L1 + 0.02, Math.min(2.4, u.x1 - u.x0 - 1.4), 1.95, u.z1, { tile: tallTile(k), plain: true });
    if (s.floors > 2) {
      balcony(k, u.x0 + 0.3, u.x1 - 0.3, u.z1, u.z1 + 0.95, L1 + FLOOR, 'slats', 0xd8d8d2);
      win(k, 'f', mid + 0.2, L1 + FLOOR + 0.02, 1.8, 1.95, u.z1, { tile: tallTile(k), plain: true });
    }
    win(k, 'f', mid, high + 0.35, 0.8, 0.7, u.z1, { box: false });
    dress(k, g, TRIM, false);
    b.pane('f', (g.x0 + g.x1) / 2 - 0.1, GROUND, Math.min(2.6, g.x1 - g.x0 - 0.5), 2.2, g.z1, 'shutter', 0xd8d8d2);
    d.proud('f', g.x0 + 0.1, g.x1 - 0.1, GROUND + 2.22, GROUND + 2.42, g.z1, 0.3, METAL, 'fteb');
    door(k, s.door.x, porch.z1, rng.pick(['doorWood', 'doorSlit']), 0.95);
    for (let y = L1; y < high - 1; y += FLOOR) { flank(k, 'l', u, y); flank(k, 'r', u, y); }
    pipe(k, u.x0 + 0.1, u.z1, L1, high);
    aerial(k, 0.4, s.top, u.z0 + 2.5);
    return;
  }

  const { g, back, u } = V;
  const x = back.x0;
  b.walls(g, accent.strip, accent.tint, 'fkl');
  b.walls(back, accent.strip, accent.tint, 'fkr');
  b.wall('r', back.z1, g.z1, g.x1, 0, L1, accent.strip, accent.tint);
  b.soffit(u.x0, u.x1, g.z1, u.z1, u.y0);
  b.soffit(x, back.x1, back.z1, u.z1, u.y0);
  door(k, s.door.x, g.z1, rng.pick(['doorWood', 'doorSlit']), 0.95);
  b.box(back.x1 - 0.18, back.x1, 0, u.y0, u.z1 - 0.2, u.z1, c.utint, 'fklr');

  if (s.design === 'split') {
    const { side } = V;
    b.walls(u, c.upper, c.utint);
    b.walls(side, accent.strip, accent.tint, 'fkr');
    lean(k, u, (xx) => u.y1 + 0.1 + ((xx - u.x0) / (u.x1 - u.x0)) * 0.55, { ...roof, along: 'x', over: 0.28 });
    // The low part's roof is a terrace.
    b.tile([side.x0, side.y1 + 0.02, side.z1], [side.x1, side.y1 + 0.02, side.z1], [side.x1, side.y1 + 0.02, side.z0], [side.x0, side.y1 + 0.02, side.z0], 'plain', 0x8e8a82, 1);
    b.wall('f', side.x0, side.x1, side.z1, side.y1, side.y1 + 1.05, 'slats', 0xd8d8d2, 1, 1);
    b.wall('r', side.z0, side.z1, side.x1, side.y1, side.y1 + 1.05, 'slats', 0xd8d8d2, 0.9, 0.9);
    d.box(side.x0, side.x1 + 0.03, side.y1 + 1.05, side.y1 + 1.12, side.z1 - 0.05, side.z1 + 0.04, METAL, 'ftb');
    washing(k, side.x0 + 0.2, side.x1 - 0.2, side.y1 + 1.95, side.z1 - 1.1);
    for (const e of [side.x0 + 0.2, side.x1 - 0.2]) d.box(e - 0.03, e + 0.03, side.y1, side.y1 + 2, side.z1 - 1.13, side.z1 - 1.07, METAL, 'fklr');
    if (side.y1 > L1 + 1) win(k, 'f', (side.x0 + side.x1) / 2, L1 + 0.8, Math.min(1.7, side.x1 - side.x0 - 0.6), 1.2, side.z1, { box: false });
    rows(u.x0, u.x1, u.z1, L1, u.y1);
    for (let y = L1; y < u.y1 - 1; y += FLOOR) flank(k, 'l', u, y);
  } else if (s.design === 'cut') {
    // The law of daylight cuts the top floor off at a slant.
    b.walls(u, c.upper, c.utint);
    const [y0, y1, zc] = [u.y1, high + 0.25, u.z1 - 2.1];
    b.slope([[u.x0 - 0.12, y0, u.z1 + 0.12], [u.x1 + 0.12, y0, u.z1 + 0.12], [u.x1 + 0.12, y1, zc], [u.x0 - 0.12, y1, zc]], 'seam', roof.tint, 0.95, 1.05);
    b.box(u.x0 - 0.12, u.x1 + 0.12, y0 - 0.16, y0, u.z0, u.z1 + 0.12, DARK, 'flrb');
    b.slope([[u.x1, y0, u.z1], [u.x1, y0, zc], [u.x1, y1, zc]], c.upper, c.utint, 1, 0.9);
    b.slope([[u.x0, y0, u.z1], [u.x0, y0, zc], [u.x0, y1, zc]], c.upper, c.utint, 1, 0.9, true);
    const rear = { ...u, y0, y1, z1: zc };
    b.walls(rear, c.upper, c.utint, 'klr');
    lean(k, rear, (_x, z) => y1 + ((zc - z) / (zc - u.z0)) * -0.35 + 0.1, { ...roof, over: 0.12 });
    // A window lies in the slant.
    const [p, q, nz] = [0.3, 0.72, 0.05];
    const on = (/** @type {number} */ t) => /** @type {[number, number]} */ ([y0 + (y1 - y0) * t + nz, u.z1 + 0.12 - (2.22) * t + nz]);
    const [[ya, za], [yb, zb]] = [on(p), on(q)];
    b.tile([u.x0 + 0.9, ya, za], [u.x0 + 2.2, ya, za], [u.x0 + 2.2, yb, zb], [u.x0 + 0.9, yb, zb], winTile(k), WHITE);
    rows(u.x0, u.x1, u.z1, L1, u.y1);
    if (s.floors > 2) balcony(k, u.x0 + 0.25, u.x0 + (u.x1 - u.x0) * 0.62, u.z1, u.z1 + 0.46, L1 + 0.05, 'slats', 0xd8d8d2);
    for (let y = L1; y < u.y1 - 1; y += FLOOR) { flank(k, 'l', u, y); flank(k, 'r', u, y); }
    d.box(u.x0 - 0.05, u.x1 + 0.05, L1 + FLOOR - 0.1, L1 + FLOOR + 0.02, u.z1, u.z1 + 0.06, DARK, 'fb');
  } else {
    b.walls(u, c.upper, c.utint);
    lean(k, u, (xx) => u.y1 + 0.9 - ((xx - u.x0) / (u.x1 - u.x0)) * 0.8, { ...roof, along: 'x', over: 0.16, tint: DARK });
    const w = u.x1 - u.x0;
    // A tall screen of wooden slats before a balcony, plain wall beside it.
    const [x0, x1] = [u.x1 - w * 0.5, u.x1 - 0.2];
    for (let y = L1; y < u.y1 - 1; y += FLOOR) {
      b.tile(...b.rect('f', x0, x1, u.z1 + 0.42, y - 0.1, y + 1.25), 'screen', WHITE);
      b.box(x0, x1, y - 0.1, y + 1.25, u.z1, u.z1 + 0.42, 0x7a5438, 'lrb');
      win(k, 'f', (x0 + x1) / 2, y + 0.1, Math.min(1.8, x1 - x0 - 0.3), 2, u.z1, { tile: tallTile(k), plain: true });
      win(k, 'f', u.x0 + w * 0.24, y + 1.05, 0.7, 1.1, u.z1, { box: false, frame: 0x1c1e20 });
      flank(k, 'l', u, y);
      flank(k, 'r', u, y);
    }
  }
  pipe(k, u.x0 + 0.1, u.z1, u.y0, u.y1);
  ac(k, 'l', g.z1 - 1.4, GROUND + 0.12, g.x0);
}

/** @param {Kit} k @param {import('./homes.js').HomeShape} s */
function machiya(k, s) {
  const { b, d, rng } = k;
  const { g, u, kura } = s.vols;
  const tint = rng.pick([0x66717c, 0x4a525c, 0x707476]);
  const plaster = rng.pick([0xe8e0cc, 0xd8c8a4, 0xf0ebdf]);
  const wood = rng.pick([0x5a3c28, 0x6a4c34, 0x4a3a30]);
  const w = g.x1 - g.x0;
  const lit = rng.next() < 0.5;
  b.walls(g, 'boards', wood, 'klr');
  b.wall('f', g.x0, g.x1, g.z1, 0, L1, 'boards', wood, 0.62, 0.55);
  // The street front: lattice bays between posts, the door set deep in its frame.
  const [a, e] = [g.x0 + 0.2, s.door.x - 0.85];
  const bays = Math.max(1, Math.round((e - a) / 2.1));
  for (let i = 0; i < bays; i++) {
    const [p, q] = [a + ((e - a) * i) / bays, a + ((e - a) * (i + 1)) / bays];
    if (lit && i === bays - 1) b.pane('f', (p + q) / 2, GROUND + 0.6, q - p - 0.2, 1.9, g.z1 + 0.02, 'shojiWarm');
    else b.wall('f', p + 0.08, q - 0.08, g.z1 + 0.2, GROUND + 0.5, GROUND + 2.35, 'lattice', 0xa8825c, 1, 0.85);
    d.box(p + 0.02, q - 0.02, GROUND + 0.38, GROUND + 0.5, g.z1, g.z1 + 0.26, wood, 'ftb');
    d.box(p + 0.02, q - 0.02, GROUND + 2.35, GROUND + 2.46, g.z1, g.z1 + 0.26, wood, 'ftb');
    for (const x of [p, q]) d.box(x - 0.07, x + 0.07, 0, L1 - 0.35, g.z1, g.z1 + 0.24, wood, 'flr');
  }
  b.pane('f', s.door.x, GROUND + 0.05, 1.5, 2.15, g.z1, rng.pick(['genkan', 'genkanLit']));
  if (rng.chance(0.6)) d.sheet(s.door.x - 0.8, s.door.x + 0.8, GROUND + 1.45, GROUND + 2.25, g.z1 + 0.28, 'noren', rng.pick([WHITE, 0xffc0a8, 0xc8ffd0]));
  const side = rng.pick(['lantern', 'paper', 'paper']);
  b.box(s.door.x - 1.12, s.door.x - 0.84, GROUND + 1.55, GROUND + 2.05, g.z1 + 0.18, g.z1 + 0.46, WHITE, 'fklr', side);
  d.box(s.door.x - 1.08, s.door.x - 0.88, GROUND + 2.05, GROUND + 2.12, g.z1 + 0.2, g.z1 + 0.44, 0x2a2420, 'fklrt');
  for (let i = 0; i < Math.round(w / 0.9); i++) {
    const x = g.x0 + 0.1 + (i / Math.max(1, Math.round(w / 0.9) - 1)) * (w - 0.2);
    d.box(x - 0.04, x + 0.04, L1 - 0.5, L1 - 0.38, g.z1, g.z1 + 0.5, wood, 'fblr');
  }
  if (rng.chance(0.4)) d.sheet(a + 0.2, a + 2, L1 - 1.9, L1 - 0.45, g.z1 + 0.46, 'sudare', WHITE);

  pent(k, g.x0 - 0.2, g.x1 + 0.2, u.z1, g.z1 + 0.58, L1 + 0.62, L1 - 0.24, tint);
  b.walls(u, 'plaster', plaster);
  dress(k, g, TRIM, false);
  const [umid, uh] = [(u.x0 + u.x1) / 2, u.y1 - L1];
  if (s.design === 'tsuma') {
    gable(k, u, s.top - u.y1, { axis: 'z', over: 0.5, verge: 0.44, tint, wall: 'plaster', wtint: plaster });
    b.wall('f', u.x0 + 0.5, u.x1 - 0.5, u.z1 + 0.16, L1 + 0.72, u.y1 - 0.15, 'lattice', 0xa8825c, 1, 0.9);
    d.box(u.x0 + 0.42, u.x1 - 0.42, L1 + 0.6, L1 + 0.72, u.z1, u.z1 + 0.24, wood, 'ftb');
    b.box(u.x0 - 0.03, u.x1 + 0.03, u.y1 - 0.1, u.y1 + 0.1, u.z1, u.z1 + 0.1, wood, 'ftb');
    d.box(-0.09, 0.09, u.y1 + 0.1, s.top - 0.4, u.z1, u.z1 + 0.1, wood, 'flr');
  } else {
    gable(k, u, 1.75, { over: 0.58, verge: s.design === 'udatsu' ? 0.02 : 0.4, tint, wall: 'plaster', wtint: plaster });
    const n = Math.max(1, Math.round(w / 3.2));
    for (let i = 0; i < n; i++) {
      const x = u.x0 + ((u.x1 - u.x0) * (i + 0.5)) / n;
      if (s.design === 'classic') b.pane('f', x, L1 + 0.6, 2, uh - 0.75, u.z1, 'mushiko', plaster);
      else win(k, 'f', x, L1 + 0.72, 1.9, uh - 0.95, u.z1, { tile: rng.next() < k.lit ? 'shojiWarm' : 'shojiDark', frame: wood, box: false });
    }
    if (s.design === 'udatsu') {
      // Fire walls with little roofs of their own stand out between the neighbors' upper floors.
      for (const x of [u.x0, u.x1]) {
        b.box(x - 0.18, x + 0.18, L1 + 0.3, u.y1 + 0.35, u.z1, g.z1 + 0.35, 0xf0ebdf, 'flrb');
        b.box(x - 0.34, x + 0.34, u.y1 + 0.35, u.y1 + 0.55, u.z1 - 0.3, g.z1 + 0.5, tint, 'flrtb');
        d.box(x - 0.1, x + 0.1, u.y1 + 0.55, u.y1 + 0.75, u.z1 - 0.3, g.z1 + 0.54, 0x3c4046, 'flrt');
      }
    } else if (rng.chance(0.5)) {
      // The raised little roof the kitchen smoke went out by.
      const top = u.y1 + 1.75;
      gable(k, { x0: umid - 0.8, x1: umid + 0.8, z0: (u.z0 + u.z1) / 2 - 0.55, z1: (u.z0 + u.z1) / 2 + 0.55, y0: top - 0.4, y1: top + 0.35 }, 0.42, { over: 0.25, verge: 0.2, tint, wall: 'boards', wtint: wood });
      b.box(umid - 0.8, umid + 0.8, top - 0.4, top + 0.35, (u.z0 + u.z1) / 2 - 0.55, (u.z0 + u.z1) / 2 + 0.55, wood, 'fklr', 'screen');
    }
  }
  if (kura) {
    // The storehouse beside it: white, thick, its foot in a net of tiles, one small shuttered window.
    const { x0, x1, z0, z1, y1 } = kura;
    b.walls(kura, 'plaster', 0xf4f1e8, 'fklr', 1.4, y1);
    const n = Math.max(1, Math.round((x1 - x0) / 2));
    for (let i = 0; i < n; i++) b.tile(...b.rect('f', x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, z1, 0, 1.4), 'namako', WHITE);
    const m = Math.round((z1 - z0) / 2.4);
    for (let i = 0; i < m; i++) b.tile(...b.rect('r', z0 + ((z1 - z0) * i) / m, z0 + ((z1 - z0) * (i + 1)) / m, x1, 0, 1.4), 'namako', WHITE, 0.9);
    b.box(x0 - 0.06, x1 + 0.06, 1.4, 1.52, z0, z1 + 0.06, 0xf4f1e8, 'flrt');
    gable(k, kura, 1.35, { axis: 'z', over: 0.42, verge: 0.45, tint, wall: 'plaster', wtint: 0xf4f1e8 });
    b.box(x0 - 0.1, x1 + 0.1, y1 - 0.35, y1 - 0.02, z0, z1 + 0.1, 0xf4f1e8, 'flrb');
    const mid = (x0 + x1) / 2;
    b.pane('f', mid, 3.2, 0.7, 0.8, z1, 'bathDark', 0x707070);
    for (const e of [-1, 1]) d.box(mid + e * 0.62 - 0.24, mid + e * 0.62 + 0.24, 3.1, 4.1, z1, z1 + 0.16, 0xe0dcd0, 'ftlrb');
    pent(k, mid - 0.9, mid + 0.9, z1, z1 + 0.6, 2.75, 2.45, tint);
    b.pane('f', mid, GROUND, 1.3, 1.95, z1 + 0.03, 'doorWood', 0x6a5a4c);
  }
  flank(k, 'l', u, L1 - 0.2);
  if (!kura) flank(k, 'r', u, L1 - 0.2);
  ac(k, 'l', g.z1 - 2.2, GROUND + 0.1, g.x0);
}

/** A flat roof behind its upstand, with what stands on it. @param {Kit} k @param {Vol} v @param {boolean} [tank] */
function flatRoof(k, v, tank = true) {
  const y = v.y1 + 0.5;
  k.b.tile([v.x0, y, v.z1], [v.x1, y, v.z1], [v.x1, y, v.z0], [v.x0, y, v.z0], 'plain', 0x85827a, 0.95);
  k.b.box(v.x0 - 0.1, v.x1 + 0.1, y, y + 0.14, v.z0, v.z1 + 0.1, 0xa8a49a, 'flrkb');
  if (!tank) return;
  const [x, z] = [v.x0 + (v.x1 - v.x0) * k.rng.range(0.3, 0.7), v.z0 + (v.z1 - v.z0) * 0.4];
  for (const e of [-0.6, 0.6]) k.d.box(x + e - 0.07, x + e + 0.07, y, y + 0.9, z - 0.6, z + 0.6, 0x55585c, 'fklr');
  k.b.box(x - 0.95, x + 0.95, y + 0.85, y + 2.1, z - 0.8, z + 0.8, 0xd4d6cc, 'fklrt');
  k.b.box(x - 0.8, x + 0.8, y + 2.1, y + 2.28, z - 0.62, z + 0.62, 0xd4d6cc, 'fklrt');
  aerial(k, x + 2, y + 0.6, z);
}

/** The band of a floor that stands out all round. @param {Kit} k @param {Vol} v @param {number} y @param {number} tint */
const belt = (k, v, y, tint) => k.b.box(v.x0 - 0.06, v.x1 + 0.06, y - 0.12, y + 0.1, v.z0 - 0.02, v.z1 + 0.06, tint, 'flrk');

/** @param {Kit} k @param {import('./homes.js').HomeShape} s @param {Building} bd */
function walkup(k, s, bd) {
  const { b, d, rng } = k;
  const V = s.vols;
  const F = FLAT_FLOOR;
  const hd = bd.d / 2;
  const old = rng.chance(0.4);
  const wall = old ? 'plaster' : rng.pick(['siding', 'stone', 'plaster']);
  const wt = wall === 'stone' ? rng.pick([0xc8bca6, 0xa89a86, 0xb4b0a8]) : rng.pick([...PLASTERS, ...SIDINGS]);
  const trim = rng.pick([0xe4e2da, 0x8a7a66, 0x7c4238, 0x46586c]);
  const h = GROUND + s.floors * F;
  const doors = rng.pick(['doorBlue', 'doorGreen', 'doorSand']);
  const rail = /** @type {'solid' | 'slats' | 'frosted'} */ (rng.pick(['slats', 'slats', 'solid', 'frosted']));

  /** Flats along an open gallery: a door, a kitchen window, a meter and a lamp each. @param {Vol} v @param {number} floors */
  const gallery = (v, floors) => {
    const w = v.x1 - v.x0;
    const n = Math.max(1, Math.round(w / 4.2));
    for (let f = 0; f < floors; f++) {
      const y = GROUND + f * F;
      if (f) balcony(k, v.x0, v.x1, v.z1, hd, y, rail, 0xdedcd2, { things: false, ends: f > 0 });
      else b.box(v.x0, v.x1, 0, GROUND + 0.12, v.z1, hd - 0.1, 0x98948a, 'ftr');
      for (let i = 0; i < n; i++) {
        const x = v.x0 + (w * i) / n;
        b.pane('f', x + 0.75, y + 0.1, 0.95, 2.1, v.z1, doors);
        b.pane('f', x + 0.75 + 1.65, y + 1.05, 1.4, 0.95, v.z1, rng.next() < k.lit ? rng.pick(['bathLit', 'winWarm1', 'winCold']) : 'bathDark');
        b.proud('f', x + 1.36, x + 1.56, y + 2.05, y + 2.25, v.z1, 0.12, WHITE, 'fb', 'lampCold');
        d.proud('f', x + 1.75, x + 3.1, y + 0.95, y + 1.05, v.z1, 0.12, TRIM, 'ft');
        d.proud('f', x + 1.36, x + 1.66, y + 1.05, y + 1.45, v.z1, 0.14, WHITE, 'fe', 'meter');
        if (rng.chance(0.35)) ac(k, 'f', x + 3.4, y + 0.1, v.z1);
      }
      if (f) for (let x = v.x0 + w / n; x < v.x1 - 1; x += w / n) d.box(x - 0.06, x + 0.06, y - F, y - 0.18, hd - 0.2, hd - 0.08, METAL, 'fklr');
    }
    // Its roof stands out as far as the gallery.
    b.box(v.x0, v.x1, v.y1 - 0.24, v.y1, v.z1, hd + 0.05, 0xc8c4ba, 'fblr');
  };
  /** Rooms with balconies. @param {Vol} v @param {number} floors */
  const sunny = (v, floors) => {
    const w = v.x1 - v.x0;
    const n = Math.max(1, Math.round(w / 3.6));
    for (let f = 0; f < floors; f++) {
      const y = GROUND + f * F;
      balcony(k, v.x0 + 0.1, v.x1 - 0.1, v.z1, hd - 0.05, y + (f ? 0 : 0.12), rail, 0xdedcd2);
      for (let i = 0; i < n; i++) {
        const x = v.x0 + (w * (i + 0.5)) / n;
        b.pane('f', x, y + 0.15, Math.min(2.3, w / n - 0.8), 2, v.z1, tallTile(k));
        ac(k, 'f', x + w / n / 2 - 0.55, y + 0.14, v.z1);
        if (i) d.box(x - w / n / 2 - 0.03, x - w / n / 2 + 0.03, y, y + 2.1, v.z1, hd - 0.2, 0xd8dcd8, 'flr');
      }
    }
    b.box(v.x0, v.x1, v.y1 - 0.2, v.y1, v.z1, hd - 0.05, 0xc8c4ba, 'fblr');
  };
  const gabled = s.floors === 2 || old;
  const roof = (/** @type {Vol} */ v) => {
    if (gabled) gable(k, { ...v, z1: hd - 0.25 }, Math.min(1.7, bd.d * 0.16), { over: 0.4, verge: 0.35, strip: 'seam', tint: rng.pick(SEAMS), wall, wtint: wt });
    else {
      b.walls({ ...v, y0: v.y1, y1: v.y1 + 0.5 }, wall, wt);
      flatRoof(k, v);
    }
  };
  /** @param {Vol} v @param {string} sides */
  const shell = (v, sides) => {
    b.walls(v, wall, wt, sides);
    for (let y = GROUND + F; y < v.y1 - 1; y += F) belt(k, v, y, trim);
  };

  if (s.design === 'core' || s.design === 'towers') {
    const core = { ...(V.core ?? V.stair) };
    if (gabled) core.y1 = h;
    if (V.core) {
      shell(V.left, 'fklr');
      shell(V.right, 'fklr');
      sunny(V.left, s.floors);
      sunny(V.right, s.floors);
      roof({ ...V.left, x1: V.right.x1 });
    } else {
      shell(V.g, 'fklr');
      sunny({ ...V.g, x1: core.x0 }, s.floors);
      sunny({ ...V.g, x0: core.x1 }, s.floors);
      roof(V.g);
    }
    const [mid, w] = [(core.x0 + core.x1) / 2, core.x1 - core.x0];
    b.walls(core, 'plaster', trim, V.core ? 'fk' : 'flr');
    b.box(core.x0 - 0.1, core.x1 + 0.1, core.y1, core.y1 + 0.16, core.z0, core.z1 + 0.12, 0xa8a49a, 'fklrtb');
    for (let f = 1; f < s.floors; f++) {
      const y = GROUND + f * F;
      if (V.core) {
        // Landings between the wings, open to the street over a parapet.
        b.box(core.x0, core.x1, y - 1.62, y - 0.55, hd - 1.4, hd - 1.28, 0xdedcd2, 'ftb');
        b.box(core.x0, core.x1, y - 1.62, y - 1.5, core.z1, hd - 1.3, 0xc8c4ba, 'tb');
        b.pane('f', mid - 0.6, y + 0.1, 0.95, 2.1, core.z1, doors);
        b.pane('f', mid + 0.6, y + 0.1, 0.95, 2.1, core.z1, doors);
      } else b.pane('f', mid, y - 0.7, w * 0.44, 1.6, core.z1, 'stairLit');
    }
    pent(k, mid - w * 0.42, mid + w * 0.42, core.z1, core.z1 + (V.core ? 1.2 : 0.9), 2.95, 2.8, 0x5a626a, 'seam');
    door(k, mid, core.z1, 'lobby', 1.3, 2.15);
  } else {
    const { stairs, g, low } = V;
    shell(stairs, 'fkl');
    shell(g, 'fkr');
    b.wall('r', stairs.z1, hd, g.x0 - 0.02, 0, 0.02, wall, wt);
    gallery(g, s.floors);
    roof({ ...g, x0: stairs.x0 });
    if (low) {
      shell(low, 'fkr');
      gallery(low, s.floors - 1);
      b.walls({ ...low, y0: low.y1, y1: low.y1 + 0.5 }, wall, wt, 'fkr');
      flatRoof(k, low, false);
      washing(k, low.x0 + 0.6, low.x1 - 0.6, low.y1 + 2.1, low.z1 - 1.2);
    }
    // The steel stair at the end, two flights a floor, open to the street.
    const [x0, x1] = [stairs.x0 + 0.15, stairs.x1 - 0.1];
    const steel = trim === 0xe4e2da ? 0x7a8086 : trim;
    for (let f = 0; f < s.floors - 1; f++) {
      const y = GROUND + f * F;
      const [half, up] = [y + F / 2, y + F];
      for (const [xa, ya, xb, yb, za, zb] of [[x1 - 0.1, y, x0 + 0.7, half, hd - 1.15, hd - 0.2], [x0 + 0.7, half, x1 - 0.1, up, hd - 2.4, hd - 1.35]]) {
        const flip = xa > xb;
        b.tile([xa, ya - 0.08, zb], [xb, yb - 0.08, zb], [xb, yb + 0.14, zb], [xa, ya + 0.14, zb], 'plain', steel, 0.9, 1, flip);
        b.tile([xa, ya + 0.05, zb], [xb, yb + 0.05, zb], [xb, yb + 0.05, za], [xa, ya + 0.05, za], 'plain', 0xa0a49f, 0.9, 1, flip);
        b.tile([xa, ya - 0.06, za], [xb, yb - 0.06, za], [xb, yb - 0.06, zb], [xa, ya - 0.06, zb], 'plain', steel, 0.5, 0.5, flip);
        const n = 5;
        for (let i = 0; i <= n; i++) {
          const [px, py] = [xa + ((xb - xa) * i) / n, ya + ((yb - ya) * i) / n];
          d.box(px - 0.025, px + 0.025, py + 0.1, py + 1, zb - 0.04, zb, steel, 'fklr');
        }
        d.tile([xa, ya + 0.95, zb], [xb, yb + 0.95, zb], [xb, yb + 1.03, zb], [xa, ya + 1.03, zb], 'plain', steel, 1, 1, flip);
      }
      b.box(x0, x0 + 0.75, half - 0.12, half, hd - 2.4, hd - 0.2, 0xb4b2aa, 'flrtb');
      b.box(x1 - 0.5, g.x0, up - 0.16, up, hd - 2.4, hd - 0.1, 0xb4b2aa, 'flrtb');
      d.box(x0, x0 + 0.05, half, half + 1, hd - 2.4, hd - 0.2, steel, 'lrt');
    }
    for (const x of [x0, x1]) b.box(x - 0.08, x + 0.08, 0, h, hd - 0.22, hd - 0.06, steel, 'fklr');
    b.box(stairs.x0 - 0.1, g.x0, h - 0.24, h, stairs.z1, hd + 0.05, 0xc8c4ba, 'fblr');
  }
  for (const v of V.core ? [V.left, V.right] : V.low ? [{ ...V.g, x0: V.stairs.x0 }, V.low] : [V.stairs ? { ...V.g, x0: V.stairs.x0 } : V.g]) rear(k, v, Math.round((v.y1 - GROUND) / F));
  for (const side of /** @type {const} */ (['l', 'r'])) {
    const v = side === 'l' ? V.stairs ?? V.left ?? V.g : V.low ?? V.right ?? V.g;
    for (let f = 0; GROUND + f * F < v.y1 - 1; f++) flank(k, side, v, GROUND + f * F - 0.1);
  }
}

/** Apartment houses of three floors and more, and the small blocks. @param {Kit} k @param {import('./homes.js').HomeShape} s @param {Building} bd */
function apartment(k, s, bd) {
  const { b, d, rng } = k;
  const { g, tower, low } = s.vols;
  const F = FLAT_FLOOR;
  const hd = bd.d / 2;
  const wall = rng.pick(['stone', 'stone', 'plaster', 'siding']);
  const wt = wall === 'stone' ? rng.pick([0xc4b49c, 0xb4b0a8, 0xa08c7c, 0xd8d0be]) : rng.pick(PLASTERS);
  const tt = rng.pick([{ strip: 'stone', tint: 0x7a685a }, { strip: 'stone', tint: 0x6a6e70 }, { strip: 'plaster', tint: 0xf0ebdf }, { strip: 'boards', tint: 0x8a6244 }]);
  const rail = /** @type {'solid' | 'slats' | 'frosted'} */ (rng.pick(['solid', 'frosted', 'slats']));
  const rt = rail === 'solid' ? rng.pick([0xe8e2d4, wt, tt.tint]) : 0xe4e4de;

  /** One wing: a floor of flats over another, its balconies between fins. @param {Vol} v @param {boolean} outer whether its right end is the house's */
  const wing = (v, outer) => {
    const floors = Math.round((v.y1 - GROUND) / F);
    b.walls(v, wall, wt, outer ? 'fkr' : 'fkl');
    b.walls({ ...v, y0: v.y1, y1: v.y1 + 0.5 }, wall, wt, 'fklr');
    flatRoof(k, v, v === g);
    /** @type {[number, number][]} */
    const runs = [];
    if (tower.x0 - v.x0 > 1.6) runs.push([v.x0, Math.min(v.x1, tower.x0)]);
    if (v.x1 - Math.max(v.x0, tower.x1) > 1.6) runs.push([Math.max(v.x0, tower.x1), v.x1]);
    for (const [x0, x1] of runs) {
      const n = Math.max(1, Math.round((x1 - x0) / 3.7));
      const w = (x1 - x0) / n;
      for (let f = 0; f < floors; f++) {
        const y = GROUND + f * F;
        for (let i = 0; i < n; i++) {
          const [a, e] = [x0 + w * i, x0 + w * (i + 1)];
          const bay = s.design === 'rhythm' && i % 2 === 1;
          if (bay) {
            // Every other room stands out to the street between the balconies.
            if (f === 0) b.walls({ x0: a, x1: e, z0: v.z1, z1: hd - 0.15, y0: 0, y1: v.y1 }, tt.strip, tt.tint, 'flr');
            win(k, 'f', (a + e) / 2, y + 0.9, Math.min(2.2, w - 0.9), 1.35, hd - 0.15, { box: false, plain: floors > 4 });
            if (f === floors - 1) b.box(a - 0.06, e + 0.06, v.y1 - 0.02, v.y1 + 0.16, v.z1, hd - 0.05, 0xa8a49a, 'flrt');
          } else if (f || s.design === 'corner') {
            b.pane('f', (a + e) / 2 - 0.15, y + 0.12, Math.min(2.4, w - 0.9), 2.05, v.z1, tallTile(k));
            if (f < 3 && rng.chance(0.6)) ac(k, 'f', e - 0.65, y + 0.1, v.z1);
          } else if (rng.chance(0.4)) b.pane('f', (a + e) / 2, y, Math.min(2.8, w - 0.5), 2.3, v.z1, 'shutter');
          else win(k, 'f', (a + e) / 2, y + 0.8, Math.min(2, w - 0.9), 1.4, v.z1, { box: false });
        }
        if (s.design === 'rhythm') {
          for (let i = 0; i < n; i += 2) if (f) balcony(k, x0 + w * i, x0 + w * (i + 1), v.z1, hd - 0.3, y, rail, rt, { ends: i === n - 1 || i === 0, things: f < 4 });
        } else if (f) {
          balcony(k, x0, x1, v.z1, hd - 0.05, y, rail, rt, { things: f < 4 });
          for (let i = 1; i < n; i++) d.box(x0 + w * i - 0.04, x0 + w * i + 0.04, y, y + 2.3, v.z1, hd - 0.18, 0xd8dcd8, 'flr');
        }
      }
      if (s.design !== 'rhythm') {
        b.box(x0, x1, v.y1 - 0.2, v.y1, v.z1, hd, 0xd0ccc2, 'fblr');
        // Fins from the ground to the roof carry the balconies' ends.
        for (const x of [x0 + 0.1, x1 - 0.1]) b.box(x - 0.1, x + 0.1, 0, v.y1, v.z1, hd - 0.02, tt.tint, 'flr');
      }
    }
    rear(k, v, floors);
    const side = outer ? 'r' : 'l';
    for (let f = 0; f < floors; f++) flank(k, side, v, GROUND + f * F - 0.1);
    const x = outer ? v.x1 : v.x0;
    for (let y = GROUND + F; y < v.y1 - 1; y += F) b.proud(side, v.z0, v.z1, y - 0.1, y + 0.08, x, 0.06, 0xd0ccc2, 'f');
  };
  wing(g, !low);
  // The walls of the house's other end.
  if (!low) {
    b.walls(g, wall, wt, 'l');
    for (let f = 0; f < s.floors; f++) flank(k, 'l', g, GROUND + f * F - 0.1);
  } else {
    wing(low, true);
    b.wall('r', g.z0, g.z1, g.x1, low.y1, g.y1, wall, wt, 1);
    washing(k, low.x0 + 0.6, low.x1 - 0.6, low.y1 + 2.2, low.z1 - 1.2);
    b.wall('f', low.x0, low.x1, low.z1 - 0.1, low.y1 + 0.6, low.y1 + 1.6, 'slats', 0xd8d8d2, 1, 1);
  }

  // The stair and lift tower, over the door and past the roof.
  const [mid, w] = [(tower.x0 + tower.x1) / 2, tower.x1 - tower.x0];
  b.walls({ ...tower, z0: g.z1 }, tt.strip, tt.tint, 'flr');
  b.walls({ ...tower, z0: g.z1 - 1.8, z1: g.z1, y0: g.y1 }, tt.strip, tt.tint, 'klr');
  b.box(tower.x0 - 0.14, tower.x1 + 0.14, tower.y1, tower.y1 + 0.2, g.z1 - 1.9, tower.z1 + 0.14, 0xa8a49a, 'fklrtb');
  for (let f = 1; f < s.floors + 1; f++) b.pane('f', mid, GROUND + f * F - 1.1, w * 0.42, 1.7, tower.z1, 'stairLit');
  for (const e of [-1, 1]) b.box(mid + e * w * 0.3 - 0.08, mid + e * w * 0.3 + 0.08, L1 + 0.3, tower.y1 - 0.5, tower.z1, tower.z1 + 0.12, 0xe8e2d4, 'flrt');
  door(k, mid, tower.z1, 'lobby', Math.min(1.8, w - 0.5), 2.2, false);
  b.box(mid - w * 0.62, mid + w * 0.62, 2.75, 2.98, tower.z1, tower.z1 + 0.6, 0xd8d4c8, 'ftlrb');
  b.box(mid - w * 0.4, mid + w * 0.4, 2.7, 2.75, tower.z1 + 0.15, tower.z1 + 0.45, WHITE, 'b', 'lampWarm');
  d.box(g.x0 - 0.05, g.x1 + 0.05, 0, GROUND + 0.4, g.z0, g.z1 + 0.05, 0x9c988e, 'flrt');
  pipe(k, g.x0 + 0.3, g.z1, 0, g.y1);
}

/** A clipped hedge: sides that lean in, round shoulders, and a top no gardener gets quite level. @param {Pen} d @param {boolean} along whether it runs along x @param {number} a0 @param {number} a1 @param {number} c where across that it stands @param {import('./plots.js').PlotWall} w @param {Rng} rng */
function hedge(d, along, a0, a1, c, w, rng) {
  const n = Math.max(1, Math.round((a1 - a0) / 1.1));
  const t = WALLS.hedge[1] / 2;
  const base = Math.min(w.y0, w.y1) - 0.15;
  const row = Array.from({ length: n + 1 }, (_, i) => ({ a: a0 + ((a1 - a0) * i) / n, y: w.y0 + ((w.y1 - w.y0) * i) / n + w.h - 0.1 + rng.range(-0.07, 0.09), t: t + rng.range(-0.03, 0.05) }));
  const p = (/** @type {number} */ a, /** @type {number} */ y, /** @type {number} */ o) => /** @type {V3} */ (along ? [a, y, c + o] : [c + o, y, a]);
  for (let i = 0; i < n; i++) {
    const [q, r] = [row[i], row[i + 1]];
    for (const s of [1, -1]) {
      const flip = (s < 0) !== !along;
      d.tile(p(q.a, base, s * (q.t + 0.04)), p(r.a, base, s * (r.t + 0.04)), p(r.a, r.y - 0.16, s * r.t), p(q.a, q.y - 0.16, s * q.t), 'leaves', WHITE, 0.6, 1.05, flip);
      d.tile(p(q.a, q.y - 0.16, s * q.t), p(r.a, r.y - 0.16, s * r.t), p(r.a, r.y, 0), p(q.a, q.y, 0), 'leaves', WHITE, 1.05, 1.4, flip);
    }
  }
  for (const [e, f] of /** @type {[typeof row[0], boolean][]} */ ([[row[0], true], [row[n], false]])) {
    d.tile(p(e.a, base, e.t), p(e.a, base, -e.t), p(e.a, e.y - 0.12, -e.t * 0.7), p(e.a, e.y - 0.12, e.t * 0.7), 'leaves', WHITE, 0.6, 1, f !== !along);
  }
}

/** A pot with something green in it. @param {Pen} d @param {number} x @param {number} y @param {number} z @param {number} n */
function pot(d, x, y, z, n) {
  const r = 0.12 + (n % 4) * 0.025;
  const clay = [0xa8623e, 0x6a7a8a, 0xc8c0b0, 0x8a4a34][n % 4];
  d.box(x - r, x + r, y, y + 0.24, z - r, z + r, clay, 'ftlr');
  const [R, h] = [r * 1.75, 0.34 + (n % 5) * 0.13];
  const top = /** @type {V3} */ ([x, y + 0.24 + h, z]);
  /** @type {V3[]} */
  const ring = Array.from({ length: 5 }, (_, i) => [x + Math.cos(i * 1.2566) * R, y + 0.2 + h * (0.42 + 0.12 * Math.sin(i * 2.1 + n)), z + Math.sin(i * 1.2566) * R]);
  const [u0, v0, u1, v1] = tileOf('leaves');
  const tint = n % 3 === 0 ? 0xffc8c8 : 0xffffff;
  for (let i = 0; i < 5; i++) {
    const [p, q] = [ring[i], ring[(i + 1) % 5]];
    const c = tone(tint, 1.1);
    d.face([q, p, top], [tone(tint, 0.8), tone(tint, 0.8), c], [[u0, v0], [u1, v0], [u0, v1]]);
    d.face([p, q, [x, y + 0.2, z]], [tone(tint, 0.8), tone(tint, 0.8), tone(tint, 0.45)], [[u0, v0], [u1, v0], [u0, v1]]);
  }
}

/** A city bicycle leaning on its stand, its length along x. @param {Pen} d @param {number} n */
function bicycle(d, n) {
  const paint = [0xc8ccd0, 0xb03a34, 0x3a5a8a, 0x3e4248, 0x5a8a6a][n % 5];
  const thin = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ w, /** @type {number} */ tint) => {
    const l = Math.hypot(x1 - x0, y1 - y0);
    const [nx, ny] = [(-(y1 - y0) / l) * w, ((x1 - x0) / l) * w];
    for (const [z, f] of /** @type {[number, boolean][]} */ ([[0.02, false], [-0.02, true]])) d.tile([x0 - nx, y0 - ny, z], [x1 - nx, y1 - ny, z], [x1 + nx, y1 + ny, z], [x0 + nx, y0 + ny, z], 'plain', tint, 1, 1, f);
  };
  for (const x of [-0.52, 0.52]) for (let i = 0; i < 6; i++) {
    const [a, b] = [i * 1.0472, (i + 1) * 1.0472];
    thin(x + Math.cos(a) * 0.31, 0.33 + Math.sin(a) * 0.31, x + Math.cos(b) * 0.31, 0.33 + Math.sin(b) * 0.31, 0.025, 0x26282a);
  }
  thin(-0.52, 0.33, -0.1, 0.3, 0.02, paint);
  thin(-0.1, 0.3, 0.38, 0.72, 0.025, paint);
  thin(-0.1, 0.3, -0.22, 0.82, 0.022, paint);
  thin(-0.52, 0.33, -0.2, 0.72, 0.016, paint);
  thin(0.52, 0.33, 0.36, 0.98, 0.022, paint);
  d.box(-0.36, -0.1, 0.82, 0.89, -0.08, 0.08, 0x2a2420, 'fklrt');
  d.box(0.28, 0.34, 0.96, 1.0, -0.26, 0.26, 0x9aa0a2, 'fklrt');
  d.box(0.42, 0.72, 0.74, 0.96, -0.15, 0.15, 0x8a7a5a, 'fklr', 'sudare');
}

/** All of a plot: its paving, drain, walls and things. Its places are not mirrored: `plots.js` has done that. @param {MeshBuilder} fine @param {Building} bd @param {Rng} rng */
function plot(fine, bd, rng) {
  const p = bd.plot;
  if (!p) return;
  const d = new Pen(fine, 1);
  const k = /** @type {Kit} */ ({ b: d, d, rng, lit: 0 });
  const LIFT = 0.05;
  for (const f of p.paving) {
    const at = (/** @type {number} */ i, /** @type {number} */ j) => /** @type {V3} */ ([f.x0 + ((f.x1 - f.x0) * i) / f.nx, f.y[j * (f.nx + 1) + i] + LIFT + (f.over ? 0.03 : 0), f.z0 + ((f.z1 - f.z0) * j) / f.nz]);
    const [strip, tint] = /** @type {[string, number]} */ ({ gravel: ['gravel', 0xc4c0b4], concrete: ['concrete', 0xc8c6bc], lawn: ['gravel', 0x6e8248], soil: ['gravel', 0x80694e] }[f.kind]);
    for (let j = 0; j < f.nz; j++) for (let i = 0; i < f.nx; i++) {
      const q = [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j)];
      const v = (/** @type {number} */ t) => stripV(strip, t);
      const [u0, u1] = [(f.x0 + ((f.x1 - f.x0) * i) / f.nx) / 8, (f.x0 + ((f.x1 - f.x0) * (i + 1)) / f.nx) / 8];
      const c = tone(tint, 1);
      d.face(q, [c, c, c, c], [[u0, v(0)], [u1, v(0)], [u1, v(1)], [u0, v(1)]]);
    }
    if (f.over || f.z1 < bd.d / 2 + p.depth - 0.01) continue;
    // The gutter along the street, under its concrete lids.
    for (let i = 0; i < f.nx; i++) {
      const [a, b] = [at(i, f.nz), at(i + 1, f.nz)];
      d.slope([[a[0], a[1] + 0.02, a[2] + 0.42], [b[0], b[1] + 0.02, b[2] + 0.42], [b[0], b[1] + 0.02, b[2] + 0.02], [a[0], a[1] + 0.02, a[2] + 0.02]], 'drain', 0xc8c4ba, 1, 1);
    }
  }
  const block = rng.pick([0xc4c0b6, 0xb0aca2, 0xccb89c]);
  const alu = rng.pick([0x8a7a68, 0xd0d2d0, 0x4a4e52]);
  for (const w of p.walls) {
    const along = Math.abs(w.v1 - w.v0) < 0.01;
    const t = WALLS[w.style][1] / 2;
    const [y0, y1] = [Math.min(w.y0, w.y1) - 0.3, Math.max(w.y0, w.y1) + w.h];
    const [x0, x1, z0, z1] = along ? [Math.min(w.u0, w.u1), Math.max(w.u0, w.u1), w.v0 - t, w.v0 + t] : [w.u0 - t, w.u0 + t, Math.min(w.v0, w.v1), Math.max(w.v0, w.v1)];
    const long = /** @type {Side[]} */ (along ? ['f', 'k'] : ['l', 'r']);
    const ends = along ? 'lr' : 'fk';
    const [a0, a1] = along ? [x0, x1] : [z0, z1];
    const face = (/** @type {Side} */ s) => (s === 'f' ? z1 : s === 'k' ? z0 : s === 'l' ? x0 : x1);
    if (w.style === 'hedge') hedge(d, along, a0, a1, along ? w.v0 : w.u0, w, rng);
    else if (w.style === 'alu') {
      const foot = y0 + 0.3 + (y1 - y0 - 0.3) * 0.42;
      for (const s of long) {
        d.wall(s, a0, a1, face(s), y0, foot, 'cblock', block, 0.8, 1);
        d.wall(s, a0, a1, face(s), foot + 0.06, y1, 'slats', alu, 1, 1);
      }
      d.box(x0, x1, y0, foot, z0, z1, block, ends + 't');
      d.box(x0, x1, y1, y1 + 0.05, z0, z1, alu, ends + (along ? 'fk' : 'lr') + 't');
    } else {
      const strip = w.style === 'plaster' ? 'plaster' : 'cblock';
      const tint = w.style === 'plaster' ? 0xe8e0cc : block;
      for (const s of long) d.wall(s, a0, a1, face(s), y0, y1, strip, tint, 0.78, 1);
      d.box(x0, x1, y0, y1, z0, z1, tint, ends);
      const o = w.style === 'plaster' ? 0.12 : 0.03;
      d.box(x0 - (along ? 0 : o), x1 + (along ? 0 : o), y1, y1 + (w.style === 'plaster' ? 0.16 : 0.07), z0 - (along ? o : 0), z1 + (along ? o : 0), w.style === 'plaster' ? 0x5a626a : block, 'fklrt');
    }
  }
  for (const t of p.things) {
    const { u, v, y } = t;
    if (t.t === 'rows') {
      // A vegetable patch: leeks and cabbages in ridges.
      const [w, l] = [(t.w ?? 2) / 2, (t.d ?? 3) / 2];
      const n = Math.max(2, Math.round(w * 2 / 0.7));
      for (let i = 0; i < n; i++) {
        const x = u - w + ((i + 0.5) * w * 2) / n;
        d.box(x - 0.17, x + 0.17, y, y + 0.22 + (i % 3) * 0.12, v - l, v + l, i % 2 ? WHITE : 0xd8ffb0, 'flrk', 'leaves');
        d.tile([x - 0.17, y + 0.22 + (i % 3) * 0.12, v + l], [x + 0.17, y + 0.22 + (i % 3) * 0.12, v + l], [x + 0.17, y + 0.22 + (i % 3) * 0.12, v - l], [x - 0.17, y + 0.22 + (i % 3) * 0.12, v - l], 'leaves', WHITE);
      }
    } else if (t.t === 'step') d.box(u - 0.32, u + 0.32, y, y + 0.09, v - 0.24, v + 0.24, 0xa09c92, 'ftlr');
    else if (t.t === 'pot') pot(d, u, y + LIFT, v, t.n ?? 0);
    else if (t.t === 'post') {
      d.box(u - 0.17, u + 0.17, y, y + 1.42, v - 0.14, v + 0.14, t.n ? 0xa09888 : block, 'fklrt');
      d.box(u - 0.13, u + 0.13, y + 0.92, y + 1.16, v + 0.14, v + 0.2, WHITE, 'ftlr', 'post');
      d.box(u - 0.1, u + 0.1, y + 1.42, y + 1.62, v - 0.1, v + 0.1, WHITE, 'fklrt', 'lampWarm');
    } else if (t.t === 'port') {
      const [w, l] = [(t.w ?? 2.6) / 2, (t.d ?? 4) / 2];
      const [ya, yb] = [y + 2.35, y + 2.12];
      d.tile([u - w, yb, v + l], [u + w, yb, v + l], [u + w, ya, v - l], [u - w, ya, v - l], 'frosted', 0xb8ccd4, 1);
      d.tile([u - w, ya - 0.05, v - l], [u + w, ya - 0.05, v - l], [u + w, yb - 0.05, v + l], [u - w, yb - 0.05, v + l], 'frosted', 0x98acb4, 0.8);
      d.box(u - w, u + w, yb - 0.1, yb + 0.05, v + l, v + l + 0.06, 0x5a5e62, 'fktlrb');
      for (const e of [-1, 1]) {
        d.box(u + e * (w - 0.06) - 0.05, u + e * (w - 0.06) + 0.05, y - 0.2, yb, v + l - 0.4, v + l - 0.3, 0x5a5e62, 'fklr');
        d.tile([u + e * w, yb - 0.1, v + l], [u + e * w, ya - 0.1, v - l], [u + e * w, ya + 0.04, v - l], [u + e * w, yb + 0.04, v + l], 'plain', 0x5a5e62, 0.9, 1, e < 0);
      }
    } else if (t.t === 'wash') {
      const w = (t.w ?? 2) / 2;
      for (const e of [-w, w]) d.box(u + e - 0.03, u + e + 0.03, y, y + 1.85, v - 0.03, v + 0.03, METAL, 'fklr');
      washing(k, u - w, u + w, y + 1.8, v);
    } else if (t.t === 'bench') {
      d.box(u - 0.7, u + 0.7, y + 0.36, y + 0.42, v - 0.05, v + 0.33, 0x8a6844, 'ftlr');
      for (const e of [-0.58, 0.58]) d.box(u + e - 0.05, u + e + 0.05, y, y + 0.36, v - 0.02, v + 0.3, 0x6a4e34, 'flr');
    } else if (t.t === 'bins') {
      d.box(u - 0.75, u + 0.75, y, y + 0.95, v - 0.35, v + 0.35, 0x7a8a7e, 'fklrt', 'shutter');
      d.box(u - 0.8, u + 0.8, y + 0.95, y + 1.03, v - 0.4, v + 0.4, 0x5a665e, 'fklrt');
    } else if (t.t === 'shelter') {
      const [w, l] = [(t.w ?? 3) / 2, (t.d ?? 1.5) / 2];
      d.box(u - w, u + w, y + 2.1, y + 2.18, v - l, v + l, 0x8a9296, 'fklrtb');
      for (const e of [-1, 1]) d.box(u + e * (w - 0.1) - 0.04, u + e * (w - 0.1) + 0.04, y, y + 2.1, v + l - 0.2, v + l - 0.12, METAL, 'fklr');
    } else if (t.t === 'bike') {
      fine.push(u, y + LIFT, v, t.turn ?? 0);
      bicycle(d, t.n ?? 0);
      fine.pop();
    }
  }
}

/**
 * One house and its plot, in the building's own frame (the builders' matrices are set by the caller).
 * @param {MeshBuilder} base what makes its shape @param {MeshBuilder} fine what is seen from near by @param {Building} bd
 */
export function addHome(base, fine, bd) {
  const s = homeShape(bd);
  const rng = makeRng(bd.seed);
  /** @type {Kit} */
  const k = { b: new Pen(base, s.m), d: new Pen(fine, s.m), rng, lit: rng.chance(0.86) ? 0.58 : 0.06 };
  k.b.under = k.d;
  if (bd.plinth && bd.plinth > 0.05) k.b.box(-bd.w / 2 - 0.1, bd.w / 2 + 0.1, -bd.plinth, 0.02, -bd.d / 2 - 0.1, bd.d / 2 + 0.1, 0x8e8a82, 'fklrt');
  if (s.kind === 'house') house(k, s);
  else if (s.kind === 'townhouse') townhouse(k, s);
  else if (s.kind === 'machiya') machiya(k, s);
  else if (s.kind === 'walkup') walkup(k, s, bd);
  else apartment(k, s, bd);
  plot(fine, bd, makeRng(bd.seed ^ 0x51));
}
