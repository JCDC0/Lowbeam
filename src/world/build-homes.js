/**
 * Draws the houses of the town and the plots round them (`homes.js` says what each is made of, `plots.js` what stands round it), all from one picture
 * (`home-atlas.js`). What makes a house's shape goes into the town's square with the other buildings: walls, roofs, windows, balcony rails. What one sees
 * only from near by, window frames, gutters, washing, the garden wall and all of the plot, goes into a second builder (`fine`), drawn near the camera only.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { HOME_ATLAS, stripV, STRIPS, TILES, tileUv } from '../render/home-atlas.js';
import { FLAT_FLOOR, FLOOR, GROUND, L1, TALA_WALLS, HANBIT_FLOOR_TILES, homeShape, isHanamachiHome, isHanbitHome, isTalaHome, isTangHome } from './homes.js';
import { bentTube, capsulePlate, loftRings, taperedPost } from './fittings.js';
import { WALLS } from './plots.js';

/** @typedef {import('../render/builder.js').MeshBuilder} MeshBuilder */
/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {import('./homes.js').Vol} Vol */
/** @typedef {[number, number, number]} V3 */
/** @typedef {'f' | 'k' | 'l' | 'r'} Side the street's side, the back, and the sides at x0 and x1 */
/** @typedef {ReturnType<typeof makeRng>} Rng */

const KEY = 'home';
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
    /** The strip that lies where a part asks for no picture, or none. */
    this.bare = '';
  }

  /** @param {V3} p @param {V3} col @param {number} u @param {number} v */
  vert(p, col, u, v) {
    const part = this.b.part(KEY);
    const m = this.b.matrix.elements;
    const x = p[0] * this.m;
    part.pos.push(m[0] * x + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * x + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * x + m[6] * p[1] + m[10] * p[2] + m[14]);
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
    if (tile === 'plain' && this.bare) {
      this.slope([a, b, c, d], this.bare, tint, lo, hi, flip);
      return;
    }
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
  if (isHanamachiHome(bd)) {
    addHanamachiHome(base, fine, bd);
    return;
  }
  if (isHanbitHome(bd)) {
    addHanbitHome(base, fine, bd);
    return;
  }
  if (isTangHome(bd)) {
    addTangHome(base, fine, bd);
    return;
  }
  if (isTalaHome(bd)) {
    addTalaHome(base, fine, bd);
    return;
  }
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

const TALA_TIMBER = 0x5e442c;
const TALA_DARK_IRON = 0x262a30;
const TALA_BARRELS = [0x2a6aa8, 0x2e7d5e, 0x9c462e, 0x6c7278];
const TALA_TARPS = [0x2c6db5, 0xd4682a, 0x2a8860];

/** @param {Kit} k @param {Side} side @param {number} mid @param {number} y @param {number} w @param {number} h @param {number} at @param {number} maxOut @param {boolean} [bars] */
function talaWin(k, side, mid, y, w, h, at, maxOut, bars = true) {
  const tile = k.rng.next() < k.lit ? 'talaWinWarm' : k.rng.pick(['talaWinDark0', 'talaWinDark1', 'talaWinJalousie']);
  const off = Math.min(0.035, Math.max(0.01, maxOut - 0.01));
  const pos = at + (side === 'f' || side === 'r' ? off : -off);
  k.b.tile(...k.b.rect(side, mid - w / 2, mid + w / 2, pos, y, y + h), tile, WHITE);
  const out = Math.min(0.16, Math.max(0, maxOut - 0.02));
  if (out > 0.03) {
    k.d.proud(side, mid - w / 2 - 0.05, mid + w / 2 + 0.05, y - 0.07, y, at, Math.min(0.1, out), 0x483828, 'ft');
    k.d.proud(side, mid - w / 2 - 0.08, mid + w / 2 + 0.08, y + h, y + h + 0.07, at, out, 0x5c4632, 'ftb');
    if (bars && side === 'f' && out > 0.06) {
      const bz = at + 0.055;
      for (const frac of [-0.28, 0.28]) {
        const bx = mid + w * frac;
        k.b.box(bx - 0.02, bx + 0.02, y, y + h, bz, bz + 0.025, TALA_DARK_IRON, 'flr');
      }
      k.b.box(mid - w / 2, mid + w / 2, y + h * 0.48, y + h * 0.48 + 0.035, bz, bz + 0.025, TALA_DARK_IRON, 'ftb');
    }
  }
}

/** @param {Kit} k @param {number} x @param {number} z @param {number} y0 @param {number} maxOut */
function talaDoor(k, x, z, y0, maxOut) {
  const tile = k.rng.pick(['talaDoorWood', 'talaDoorPly', 'talaDoorCurtain', 'talaDoorGrille']);
  const off = Math.min(0.035, Math.max(0.01, maxOut - 0.01));
  k.b.tile(...k.b.rect('f', x - 0.46, x + 0.46, z + off, y0 + 0.06, y0 + 1.98), tile, WHITE);
  if (maxOut > 0.1) {
    const step = Math.min(0.32, maxOut - 0.02);
    if (y0 < 0.1) k.d.box(x - 0.56, x + 0.56, 0, 0.12, z, z + step, 0x8e8a80, 'ftlr');
    k.d.box(x - 0.54, x + 0.54, y0 + 1.98, y0 + 2.08, z, z + Math.min(0.24, step), 0x4a3828, 'ftb');
  }
}

/**
 * Tilted corrugated tin roof slab held strictly inside `[x0, x1] x [z0, z1]`, returning its height at `(x, z)`.
 * @param {Kit} k @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1
 * @param {number} yBack @param {number} yFront @param {number} tilt @param {number} tint
 * @returns {(x: number, z: number) => number}
 */
function tinSheet(k, x0, x1, z0, z1, yBack, yFront, tilt, tint) {
  const mx = (x0 + x1) / 2;
  const h = (/** @type {number} */ x, /** @type {number} */ z) => {
    const t = (z - z0) / Math.max(0.1, z1 - z0);
    return yBack + (yFront - yBack) * t + (x - mx) * tilt;
  };
  const q = /** @type {V3[]} */ ([[x0, h(x0, z1), z1], [x1, h(x1, z1), z1], [x1, h(x1, z0), z0], [x0, h(x0, z0), z0]]);
  const thick = 0.08;
  k.b.slope(q.map(([x, y, z]) => /** @type {V3} */ ([x, y + thick, z])), 'tin', tint, 0.88, 1.08);
  k.d.tile(q[3], q[2], q[1], q[0], 'plain', 0x3b3530, 0.52);
  for (let i = 0; i < 4; i++) {
    const [p, r] = [q[i], q[(i + 1) % 4]];
    k.b.tile([p[0], p[1] - 0.02, p[2]], [r[0], r[1] - 0.02, r[2]], [r[0], r[1] + thick, r[2]], [p[0], p[1] + thick, p[2]], 'plain', tint, 0.62, 0.78);
  }
  return h;
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} [r] @param {number} [h] */
function roofTire(k, x, y, z, r = 0.28, h = 0.17) {
  const sides = 6;
  const [u0, v0, u1, v1] = tileOf('talaTire');
  const bot = [];
  const top = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    bot.push(/** @type {V3} */ ([x + Math.cos(a) * r, y + 0.06, z + Math.sin(a) * r]));
    top.push(/** @type {V3} */ ([x + Math.cos(a) * r, y + 0.06 + h, z + Math.sin(a) * r]));
  }
  const c = tone(WHITE, 0.9);
  const cTop = tone(WHITE, 1.05);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    k.d.face([bot[j], bot[i], top[i], top[j]], [c, c, cTop, cTop], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  const hole = tone(0x101214, 1);
  for (let i = 1; i < sides - 1; i++) {
    k.d.face([top[0], top[i + 1], top[i]], [hole, cTop, cTop], [[u0, v0], [u1, v0], [u0, v1]]);
  }
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} s */
function roofStone(k, x, y, z, s = 0.18) {
  const c = 0x8a867e;
  k.d.box(x - s, x + s, y + 0.05, y + 0.05 + s * 0.9, z - s * 0.8, z + s * 0.8, c, 'fklrt');
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} tint */
function waterBarrel(k, x, y, z, tint) {
  const sides = 8;
  const r = 0.27;
  const h = 0.84;
  const [u0, v0, u1, v1] = tileOf('talaBarrel');
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p0 = /** @type {V3} */ ([x + Math.cos(a0) * r, y, z + Math.sin(a0) * r]);
    const p1 = /** @type {V3} */ ([x + Math.cos(a1) * r, y, z + Math.sin(a1) * r]);
    const p2 = /** @type {V3} */ ([x + Math.cos(a1) * r, y + h, z + Math.sin(a1) * r]);
    const p3 = /** @type {V3} */ ([x + Math.cos(a0) * r, y + h, z + Math.sin(a0) * r]);
    const s0 = u0 + ((u1 - u0) * i) / sides;
    const s1 = u0 + ((u1 - u0) * (i + 1)) / sides;
    const lo = tone(tint, 0.78);
    const hi = tone(tint, 1.08);
    k.d.face([p1, p0, p3, p2], [lo, lo, hi, hi], [[s1, v0], [s0, v0], [s0, v1], [s1, v1]]);
  }
  const lid = tone(tint, 0.6);
  const mid = /** @type {V3} */ ([x, y + h + 0.02, z]);
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    k.d.face([[x + Math.cos(a1) * (r + 0.02), y + h, z + Math.sin(a1) * (r + 0.02)], [x + Math.cos(a0) * (r + 0.02), y + h, z + Math.sin(a0) * (r + 0.02)], mid], [lid, lid, tone(tint, 0.85)], [[u0, v0], [u1, v0], [u0, v1]]);
  }
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z */
function satelliteDish(k, x, y, z) {
  k.d.box(x - 0.03, x + 0.03, y - 0.05, y + 0.45, z - 0.03, z + 0.03, 0x70767c, 'fklr');
  const cx = x;
  const cy = y + 0.56;
  const cz = z + 0.08;
  const r = 0.3;
  const [u0, v0, u1, v1] = tileOf('talaDish');
  const center = /** @type {V3} */ ([cx, cy, cz - 0.06]);
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    const a1 = ((i + 1) / 6) * Math.PI * 2;
    const p0 = /** @type {V3} */ ([cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cz + 0.04]);
    const p1 = /** @type {V3} */ ([cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cz + 0.04]);
    k.d.face([center, p0, p1], [tone(WHITE, 0.9), tone(WHITE, 1.05), tone(WHITE, 1.0)], [[(u0 + u1) / 2, (v0 + v1) / 2], [u0, v0], [u1, v1]]);
    k.d.face([center, p1, p0], [tone(0x52585e, 0.7), tone(0x62686e, 0.8), tone(0x62686e, 0.8)], [[u0, v0], [u1, v0], [u0, v1]]);
  }
  k.d.box(cx - 0.02, cx + 0.02, cy - 0.14, cy - 0.1, cz + 0.02, cz + 0.24, 0x484e54, 'ftlr');
  k.d.box(cx - 0.04, cx + 0.04, cy - 0.1, cy - 0.02, cz + 0.2, cz + 0.28, 0xc8ccd0, 'fklrt');
}

/** @param {Kit} k @param {number} x @param {number} y0 @param {number} y1 @param {number} z @param {number} mastTop @param {number} wireToX */
function wireDrop(k, x, y0, y1, z, mastTop, wireToX) {
  k.d.box(x - 0.035, x + 0.035, y0, y1, z, z + 0.06, 0x484c52, 'flr');
  k.d.box(x - 0.09, x + 0.09, y0 + 1.35, y0 + 1.65, z, z + 0.1, WHITE, 'ftlr', 'meter');
  k.d.box(x - 0.025, x + 0.025, y1 - 0.1, mastTop, z - 0.02, z + 0.04, METAL, 'fklr');
  const wx = wireToX;
  k.d.tile([x, mastTop - 0.1, z], [wx, mastTop - 0.35, z - 0.12], [wx, mastTop - 0.32, z - 0.12], [x, mastTop - 0.07, z], 'plain', 0x1a1c20, 1);
  k.d.tile([wx, mastTop - 0.35, z - 0.12], [x, mastTop - 0.1, z], [x, mastTop - 0.07, z], [wx, mastTop - 0.32, z - 0.12], 'plain', 0x1a1c20, 1);
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z */
function bareBulb(k, x, y, z) {
  k.d.box(x - 0.015, x + 0.015, y + 0.07, y + 0.24, z - 0.015, z + 0.015, 0x202226, 'fklr');
  k.b.box(x - 0.065, x + 0.065, y - 0.06, y + 0.07, z - 0.065, z + 0.065, WHITE, 'fklrb', 'talaBulbWarm');
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} w @param {'green' | 'pink'} color */
function shopTube(k, x, y, z, w, color) {
  const tile = color === 'green' ? 'talaTubeGreen' : 'talaTubePink';
  k.b.box(x - w / 2, x + w / 2, y + 0.04, y + 0.09, z - 0.05, z + 0.05, 0x3a3e44, 'ftlr');
  k.b.box(x - w / 2 + 0.04, x + w / 2 - 0.04, y - 0.025, y + 0.04, z - 0.035, z + 0.035, WHITE, 'fklrb', tile);
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {string} signTile */
function talaSignBoard(k, x, y, z, w, h, signTile) {
  k.b.box(x - w / 2 - 0.04, x + w / 2 + 0.04, y - 0.04, y + h + 0.04, z - 0.06, z, 0x2b241e, 'fklrtb');
  const [u0, v0, u1, v1] = tileOf(signTile);
  const c = tone(WHITE, 1);
  const uv = k.b.m < 0
    ? /** @type {[number, number][]} */ ([[u1, v0], [u0, v0], [u0, v1], [u1, v1]])
    : /** @type {[number, number][]} */ ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  k.b.face([[x - w / 2, y, z + 0.01], [x + w / 2, y, z + 0.01], [x + w / 2, y + h, z + 0.01], [x - w / 2, y + h, z + 0.01]], [c, c, c, c], uv);
}

/** @param {Kit} k @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z0 @param {number} z1 */
function outsideStair(k, x0, x1, y0, y1, z0, z1) {
  const steel = 0x525860;
  const stepN = 6;
  const midX = (x0 + x1) / 2;
  const run0 = z1 - 0.1;
  const run1 = z0 + 0.7;
  k.b.tile([x0 + 0.04, y0 - 0.06, run0], [x0 + 0.04, y1 - 0.06, run1], [x0 + 0.04, y1 + 0.1, run1], [x0 + 0.04, y0 + 0.1, run0], 'plain', steel, 0.9, 1);
  k.b.tile([x1 - 0.04, y0 - 0.06, run0], [x1 - 0.04, y1 - 0.06, run1], [x1 - 0.04, y1 + 0.1, run1], [x1 - 0.04, y0 + 0.1, run0], 'plain', steel, 0.9, 1, true);
  for (let i = 0; i < stepN; i++) {
    const t = (i + 0.5) / stepN;
    const sy = y0 + (y1 - y0) * t;
    const sz = run0 + (run1 - run0) * t;
    k.b.tile([x0 + 0.06, sy, sz + 0.14], [x1 - 0.06, sy, sz + 0.14], [x1 - 0.06, sy, sz - 0.14], [x0 + 0.06, sy, sz - 0.14], 'plain', 0x7c7468, 0.95);
  }
  k.b.box(x0, x1, y1 - 0.1, y1, z0, run1, 0x8a8278, 'flrtb');
  k.d.tile([x1 - 0.03, y0 + 0.85, run0], [x1 - 0.03, y1 + 0.85, run1], [x1 - 0.03, y1 + 0.91, run1], [x1 - 0.03, y0 + 0.91, run0], 'plain', 0x3a3e44, 1);
  for (const t of [0.05, 0.5, 0.95]) {
    const sy = y0 + (y1 - y0) * t;
    const sz = run0 + (run1 - run0) * t;
    k.d.box(x1 - 0.05, x1 - 0.01, sy, sy + 0.9, sz - 0.02, sz + 0.02, 0x3a3e44, 'flr');
  }
  k.d.box(midX - 0.05, midX + 0.05, y0, y1 - 0.08, run1 - 0.05, run1 + 0.05, 0x484e54, 'fklr');
}

/** @param {Kit} k @param {number} x @param {number} zBot @param {number} zTop @param {number} yDeck */
function stiltLadder(k, x, zBot, zTop, yDeck) {
  for (const s of [-0.22, 0.22]) {
    k.b.tile([x + s - 0.03, 0, zBot], [x + s - 0.03, yDeck + 0.1, zTop], [x + s + 0.03, yDeck + 0.1, zTop], [x + s + 0.03, 0, zBot], 'plain', TALA_TIMBER, 0.85, 0.85, false);
    k.b.tile([x + s + 0.03, 0, zBot], [x + s + 0.03, yDeck + 0.1, zTop], [x + s - 0.03, yDeck + 0.1, zTop], [x + s - 0.03, 0, zBot], 'plain', TALA_TIMBER, 0.7, 0.7, true);
  }
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.6) / 5.4;
    const ry = yDeck * t;
    const rz = zBot + (zTop - zBot) * t;
    k.b.box(x - 0.22, x + 0.22, ry, ry + 0.045, rz - 0.035, rz + 0.035, 0x8a6a48, 'fkt');
  }
}

/** @param {Kit} k @param {number} x @param {number} z @param {number} hullLen @param {number} tint */
function bangkaBoat(k, x, z, hullLen, tint) {
  const hl = hullLen / 2;
  const hw = 0.28;
  const y0 = 0.04;
  const y1 = 0.34;
  k.b.box(x - hl * 0.72, x + hl * 0.72, y0, y1, z - hw, z + hw, tint, 'fklrt');
  k.b.face([[x + hl * 0.72, y0, z + hw], [x + hl, y1 + 0.1, z], [x + hl * 0.72, y1, z + hw]], [tone(tint, 0.85), tone(tint, 1.05), tone(tint, 1)], [[0, 0], [1, 0], [0, 1]]);
  k.b.face([[x + hl * 0.72, y1, z - hw], [x + hl, y1 + 0.1, z], [x + hl * 0.72, y0, z - hw]], [tone(tint, 0.9), tone(tint, 1.05), tone(tint, 0.8)], [[0, 0], [1, 0], [0, 1]]);
  k.b.face([[x + hl * 0.72, y1, z + hw], [x + hl, y1 + 0.1, z], [x + hl * 0.72, y1, z - hw]], [tone(tint, 1.05), tone(tint, 1.1), tone(tint, 1.05)], [[0, 0], [1, 0], [0, 1]]);
  k.b.face([[x - hl * 0.72, y0, z - hw], [x - hl, y1 + 0.08, z], [x - hl * 0.72, y1, z - hw]], [tone(tint, 0.85), tone(tint, 1.0), tone(tint, 0.95)], [[0, 0], [1, 0], [0, 1]]);
  k.b.face([[x - hl * 0.72, y1, z + hw], [x - hl, y1 + 0.08, z], [x - hl * 0.72, y0, z + hw]], [tone(tint, 0.9), tone(tint, 1.0), tone(tint, 0.8)], [[0, 0], [1, 0], [0, 1]]);
  k.b.face([[x - hl * 0.72, y1, z - hw], [x - hl, y1 + 0.08, z], [x - hl * 0.72, y1, z + hw]], [tone(tint, 1.05), tone(tint, 1.1), tone(tint, 1.05)], [[0, 0], [1, 0], [0, 1]]);
  for (const bx of [-hl * 0.32, hl * 0.32]) k.d.box(x + bx - 0.03, x + bx + 0.03, y1, y1 + 0.04, z - 0.85, z + 0.85, 0xa88c5c, 'lrt');
  for (const s of [-0.82, 0.82]) k.d.box(x - hl * 0.65, x + hl * 0.65, 0.06, 0.12, z + s - 0.04, z + s + 0.04, 0xc0a068, 'fklrt');
}

/** @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} w */
function woodBench(k, x, y, z, w = 1.25) {
  k.b.box(x - w / 2, x + w / 2, y + 0.38, y + 0.44, z - 0.18, z + 0.18, 0x8a643e, 'fklrt');
  for (const s of [-w * 0.38, w * 0.38]) {
    k.b.box(x + s - 0.05, x + s + 0.05, y, y + 0.38, z - 0.14, z + 0.14, TALA_TIMBER, 'fklr');
  }
}

/** @param {Kit} k @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z */
function sachetRow(k, x0, x1, y0, y1, z) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.34));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n + 0.03;
    const b = x0 + ((x1 - x0) * (i + 1)) / n - 0.03;
    const len = y0 + (i % 2) * 0.18;
    k.b.sheet(a, b, len, y1, z, i % 2 ? 'sachets1' : 'sachets0', WHITE);
  }
}

/** @param {Kit} k @param {Vol} v @param {number} maxX @param {number} maxZ @param {boolean} [rearWin] */
function dressTalaWalls(k, v, maxX, maxZ, rearWin = true) {
  const { b, d } = k;
  const cx = [v.x0 + 0.06, v.x1 - 0.06];
  for (const x of cx) d.box(x - 0.05, x + 0.05, v.y0, v.y1, v.z1 - 0.05, v.z1 + 0.02, TALA_TIMBER, 'flr');
  const mid = (v.x0 + v.x1) / 2;
  if (v.z1 - v.z0 > 3) {
    if (v.x0 > -maxX + 0.06) talaWin(k, 'l', (v.z0 + v.z1) / 2, v.y0 + 0.9, Math.min(1.2, (v.z1 - v.z0) * 0.34), 0.92, v.x0, Math.min(0.1, v.x0 - (-maxX)), false);
    if (v.x1 < maxX - 0.06) talaWin(k, 'r', (v.z0 + v.z1) / 2, v.y0 + 0.9, Math.min(1.2, (v.z1 - v.z0) * 0.34), 0.92, v.x1, Math.min(0.1, maxX - v.x1), false);
  }
  if (rearWin && v.x1 - v.x0 > 2.4 && v.z0 > -maxZ + 0.06) {
    talaWin(k, 'k', mid, v.y0 + 0.95, 1.15, 0.9, v.z0, Math.min(0.08, v.z0 - (-maxZ)), false);
  }
  b.box(v.x0, v.x1, v.y0, v.y0 + 0.14, v.z0, v.z1, 0x76726a, 'fklr');
}

/** @param {Kit} k @param {Vol} u @param {number} underZ @param {number} hd */
function overhangBraces(k, u, underZ, hd) {
  const { b } = k;
  const frontWall = Math.min(u.z1 - 0.14, hd + 0.44);
  b.soffit(u.x0, u.x1, Math.min(underZ, hd), frontWall, u.y0);
  const count = Math.max(3, Math.round((u.x1 - u.x0) / 1.8));
  for (let i = 0; i < count; i++) {
    const bx = u.x0 + 0.35 + ((u.x1 - u.x0 - 0.7) * i) / Math.max(1, count - 1);
    b.box(bx - 0.06, bx + 0.06, u.y0 - 0.14, u.y0 + 0.04, Math.min(underZ, hd), frontWall, TALA_TIMBER, 'flrb');
    if (underZ <= hd) {
      b.tile([bx - 0.04, u.y0 - 0.56, underZ - 0.02], [bx - 0.04, u.y0 - 0.14, Math.min(hd, underZ + 0.36)], [bx + 0.04, u.y0 - 0.14, Math.min(hd, underZ + 0.36)], [bx + 0.04, u.y0 - 0.56, underZ - 0.02], 'plain', TALA_TIMBER, 0.85, 0.85, false);
      b.tile([bx + 0.04, u.y0 - 0.56, underZ - 0.02], [bx + 0.04, u.y0 - 0.14, Math.min(hd, underZ + 0.36)], [bx - 0.04, u.y0 - 0.14, Math.min(hd, underZ + 0.36)], [bx - 0.04, u.y0 - 0.56, underZ - 0.02], 'plain', TALA_TIMBER, 0.75, 0.75, true);
    }
  }
}

/** @param {MeshBuilder} base @param {MeshBuilder} fine @param {Building} bd */
function addTalaHome(base, fine, bd) {
  const s = homeShape(bd);
  const rng = makeRng(bd.seed ^ 0x7a1a);
  /** @type {Kit} */
  const k = { b: new Pen(base, s.m), d: new Pen(fine, s.m), rng, lit: rng.chance(0.84) ? 0.62 : 0.12 };
  k.b.under = k.d;
  const { b, d } = k;
  const [hw, hd] = [bd.w / 2, bd.d / 2];
  const V = s.vols;
  const rCol = s.roofColor ?? 0x9c4d32;
  const rCol2 = s.roofColor2 ?? 0x2e6496;
  const wCol = s.wallColor ?? 0x4e8ea8;
  const bCol = s.blockColor ?? 0xb6b4ac;
  const tilt = s.roofTilt ?? 0.04;
  const yDeck = s.yDeck ?? 0;
  const barrelCol = rng.pick(TALA_BARRELS);
  const tarpCol = rng.pick(TALA_TARPS);

  if (bd.plinth && bd.plinth > 0.05 && yDeck === 0) {
    b.box(-hw, hw, -bd.plinth, 0.02, -hd, hd, 0x827e76, 'fklrt');
  }

  if (s.kind === 'stilt') {
    const pileBottom = -(bd.plinth || 0.25);
    const px = [-hw + 0.28, 0, hw - 0.28];
    const pz = [-hd + 0.3, hd - 0.3];
    for (const x of px) for (const z of pz) {
      b.box(x - 0.11, x + 0.11, pileBottom, yDeck, z - 0.11, z + 0.11, 0x5c4632, 'fklr');
    }
    b.tile([px[0], 0.3, pz[1]], [px[1], yDeck - 0.15, pz[1]], [px[1], yDeck - 0.05, pz[1]], [px[0], 0.4, pz[1]], 'plain', 0x4c3a28, 0.8, 0.8, false);
    b.tile([px[2], 0.3, pz[1]], [px[1], yDeck - 0.15, pz[1]], [px[1], yDeck - 0.05, pz[1]], [px[2], 0.4, pz[1]], 'plain', 0x4c3a28, 0.8, 0.8, true);
    b.box(-hw + 0.08, hw - 0.08, yDeck - 0.16, yDeck, -hd + 0.08, hd - 0.08, 0x7c6042, 'fklrtb');
    const cab = V.cabin ?? V.g;
    b.walls(cab, 'planks', wCol);
    dressTalaWalls(k, cab, hw, hd);
    const deckFront = hd - 0.12;
    const ladX = cab.x0 + 0.65;
    stiltLadder(k, ladX, deckFront - 0.05, cab.z1 + 0.4, yDeck);
    bangkaBoat(k, 0, -0.1, Math.min(bd.w - 0.6, 4.4), rng.pick([0x2e88a8, 0xd86238, 0x46985a, 0xdcb43c]));
    for (const [rx0, rx1] of [[cab.x0, ladX - 0.32], [ladX + 0.32, cab.x1]]) {
      if (rx1 - rx0 > 0.4) b.wall('f', rx0, rx1, deckFront, yDeck, yDeck + 0.9, 'slats', 0x9c7e58, 0.95, 1);
    }
    talaDoor(k, s.door.x, cab.z1, yDeck, hd - cab.z1);
    talaWin(k, 'f', (cab.x0 + s.door.x - 0.55) / 2, yDeck + 0.85, Math.min(1.25, Math.max(0.8, s.door.x - cab.x0 - 1.1)), 0.95, cab.z1, Math.min(0.14, hd - cab.z1));
    waterBarrel(k, Math.min(hw - 0.45, cab.x1 - 0.42), yDeck, cab.z1 + 0.36, barrelCol);

    if (V.u) {
      const u = V.u;
      const uw = { ...u, z1: u.z1 - 0.14 };
      b.walls(uw, 'plywood', rng.pick([0x5c96aa, 0xc4a264, 0x529274, 0xbd6e54]));
      dressTalaWalls(k, uw, hw, hd);
      overhangBraces(k, u, cab.z1, hd);
      const uMid = (uw.x0 + uw.x1) / 2;
      talaWin(k, 'f', uMid - (uw.x1 - uw.x0) * 0.24, uw.y0 + 0.72, 1.25, 0.96, uw.z1, u.z1 - uw.z1);
      talaWin(k, 'f', uMid + (uw.x1 - uw.x0) * 0.24, uw.y0 + 0.72, 1.15, 0.96, uw.z1, u.z1 - uw.z1);
      if (s.design === 'watch') {
        outsideStair(k, cab.x1 + 0.04, hw - 0.04, yDeck, uw.y0, -0.8, hd - 0.2);
      }
      const rf = tinSheet(k, -hw + 0.04, hw - 0.04, -hd + 0.04, u.z1, uw.y1 + 0.45, uw.y1 + 0.02, tilt, rCol);
      roofTire(k, -hw * 0.35, rf(-hw * 0.35, 0), 0);
      roofStone(k, hw * 0.38, rf(hw * 0.38, 0.5), 0.5, 0.17);
      satelliteDish(k, hw - 0.55, rf(hw - 0.55, -0.4), -0.4);
      wireDrop(k, -hw + 0.14, yDeck, uw.y1, Math.min(uw.z1, hd - 0.12), uw.y1 + 0.95, hw - 0.2);
    } else {
      const rf = tinSheet(k, -hw + 0.04, hw - 0.04, -hd + 0.04, hd - 0.04, cab.y1 + 0.44, cab.y1 - 0.02, tilt, rCol);
      if (s.design === 'longleg' || s.design === 'netloft') {
        b.wall('f', cab.x0, cab.x1, hd - 0.08, cab.y1 - 0.65, cab.y1 - 0.05, 'tarp', tarpCol, 0.95, 1);
      }
      roofTire(k, 0, rf(0, -0.2), -0.2);
      roofStone(k, -hw * 0.45, rf(-hw * 0.45, 0.3), 0.3, 0.16);
      roofStone(k, hw * 0.45, rf(hw * 0.45, -0.4), -0.4, 0.16);
      satelliteDish(k, -hw + 0.58, rf(-hw + 0.58, -0.6), -0.6);
      wireDrop(k, hw - 0.14, yDeck, cab.y1, cab.z1, cab.y1 + 0.85, -hw + 0.2);
    }
    if (s.bulbAt) bareBulb(k, s.bulbAt.x, s.bulbAt.y, s.bulbAt.z);
    return;
  }

  const g = V.g ?? V.left;
  const wallStrip = s.kind === 'shanty' && (s.design === 'shed' || s.design === 'double') ? 'planks' : 'hollow';
  if (V.left && V.right) {
    b.walls(V.left, 'hollow', bCol);
    b.walls(V.right, 'planks', wCol);
    dressTalaWalls(k, V.left, hw, hd);
    dressTalaWalls(k, V.right, hw, hd);
  } else {
    b.walls(g, wallStrip, wallStrip === 'hollow' ? bCol : wCol);
    dressTalaWalls(k, g, hw, hd);
  }
  if (V.back) {
    b.walls(V.back, 'hollow', bCol, 'fkr');
    waterBarrel(k, (V.back.x0 + V.back.x1) / 2, 0, Math.min(hd - 0.31, V.back.z1 + 0.42), barrelCol);
  } else if (s.kind !== 'sari' && hd - g.z1 > 0.62) {
    waterBarrel(k, g.x0 + 0.36, 0, Math.min(hd - 0.31, g.z1 + 0.32), barrelCol);
  } else if (s.kind === 'sari') {
    waterBarrel(k, g.x0 + 0.34, 0, Math.min(hd - 0.31, g.z1 + 0.32), barrelCol);
  } else {
    waterBarrel(k, (g.x1 + hw) / 2, 0, 0, barrelCol);
  }

  if (s.kind === 'sari') {
    const gz = g.z1;
    const shopLeft = g.x0 + 0.72;
    const shopRight = Math.max(shopLeft + 1.2, s.door.x - 0.54);
    const shopMid = (shopLeft + shopRight) / 2;
    const shopW = Math.min(2.4, shopRight - shopLeft);
    b.tile(...b.rect('f', shopMid - shopW / 2, shopMid + shopW / 2, gz + 0.03, 0.88, 2.38), 'sariGrille', WHITE);
    b.box(shopMid - shopW / 2 - 0.08, shopMid + shopW / 2 + 0.08, 0.82, 0.9, gz, gz + 0.28, 0x8a643e, 'ftlr');
    sachetRow(k, shopMid - shopW / 2, shopMid + shopW / 2, 1.56, 2.34, gz + 0.32);
    talaDoor(k, s.door.x, gz, 0, hd - gz);
    woodBench(k, shopMid, 0, Math.min(hd - 0.22, gz + 0.46), Math.min(1.4, shopW));
    if (s.design === 'vulcan') {
      roofTire(k, Math.min(hw - 0.36, s.door.x + 0.05), 0.02, Math.min(hd - 0.34, gz + 0.34), 0.26, 0.2);
      roofTire(k, Math.min(hw - 0.36, s.door.x + 0.05), 0.22, Math.min(hd - 0.34, gz + 0.34), 0.25, 0.19);
    } else if (s.design === 'market') {
      b.box(Math.max(s.door.x + 0.52, hw - 0.72), hw - 0.08, 0, 0.56, gz + 0.06, Math.min(hd - 0.06, gz + 0.52), 0x266ab0, 'fklrt');
    }
    const signW = Math.min(2.8, (V.u ? V.u.x1 - V.u.x0 : g.x1 - g.x0) - 0.6);
    // On the front of the floor above: under it the joists hide half the letters.
    const signZ = V.u ? V.u.z1 + 0.02 : hd - 0.09;
    const signY = V.u ? V.u.y0 + 0.36 : Math.max(2.7, g.y1 - 0.14);
    if (s.sign) talaSignBoard(k, 0, signY, signZ, signW, 0.56, s.sign);
    if (s.bulbAt && s.tube) shopTube(k, s.bulbAt.x, s.bulbAt.y, s.bulbAt.z, Math.min(1.6, signW * 0.65), s.tube);
    if (s.design === 'bida') outsideStair(k, g.x1 + 0.04, hw - 0.04, 0, 2.8, -0.6, hd - 0.16);
  } else {
    talaDoor(k, s.door.x, g.z1, 0, hd - g.z1);
    const winX = s.door.x > 0 ? g.x0 + (s.door.x - 0.55 - g.x0) * 0.5 : (s.door.x + 0.55 + g.x1) * 0.5;
    const winMax = s.door.x > 0 ? s.door.x - 0.65 - g.x0 : g.x1 - (s.door.x + 0.65);
    if (winMax > 0.7) talaWin(k, 'f', winX, 0.96, Math.min(1.4, winMax), 1.05, g.z1, Math.min(0.14, hd - g.z1));
    if (s.design === 'patchwork' || s.design === 'staircase') {
      outsideStair(k, g.x1 + 0.04, hw - 0.04, 0, 2.8, -0.6, hd - 0.16);
    }
    if (s.sign) {
      talaSignBoard(k, -hw * 0.22, 2.28, Math.min(hd - 0.08, g.z1 + 0.36), Math.min(2.2, bd.w * 0.5), 0.46, s.sign);
    }
    if (s.bulbAt) bareBulb(k, s.bulbAt.x, s.bulbAt.y, s.bulbAt.z);
  }

  if (V.u || V.ul) {
    const upperList = V.ul && V.ur ? [V.ul, V.ur] : [V.u];
    upperList.forEach((u, idx) => {
      const uw = { ...u, z1: u.z1 - 0.14 };
      const uCol = idx === 1 ? rng.pick(TALA_WALLS) : wCol;
      b.walls(uw, idx === 1 ? 'plywood' : 'planks', uCol);
      dressTalaWalls(k, uw, hw, hd);
      overhangBraces(k, u, g.z1, hd);
      const uwW = uw.x1 - uw.x0;
      const mid = (uw.x0 + uw.x1) / 2;
      if (uwW > 3.2) {
        talaWin(k, 'f', mid - uwW * 0.24, uw.y0 + 0.76, 1.25, 0.98, uw.z1, u.z1 - uw.z1);
        talaWin(k, 'f', mid + uwW * 0.24, uw.y0 + 0.76, 1.1, 0.98, uw.z1, u.z1 - uw.z1);
      } else {
        talaWin(k, 'f', mid, uw.y0 + 0.76, Math.min(1.2, uwW - 0.8), 0.98, uw.z1, u.z1 - uw.z1);
      }
      if (s.design === 'unfinished' && idx === 0) {
        for (const rx of [uw.x0 + 0.2, uw.x1 - 0.2]) {
          d.box(rx - 0.025, rx + 0.025, uw.y1, uw.y1 + 0.42, uw.z1 - 0.08, uw.z1 - 0.02, 0x5c3c2c, 'fklr');
        }
      }
      const xA = idx === 0 ? uw.x0 + 0.03 : uw.x0 + 0.01;
      const xB = idx === 0 && upperList.length > 1 ? uw.x1 - 0.01 : uw.x1 - 0.03;
      const rf = tinSheet(k, xA, xB, -hd + 0.04, u.z1, uw.y1 + 0.46, uw.y1 + 0.02, idx ? -tilt * 1.1 : tilt, idx ? rCol2 : rCol);
      roofTire(k, (xA + xB) / 2 - 0.4 * (idx ? -1 : 1), rf((xA + xB) / 2, 0), 0);
      roofStone(k, (xA + xB) / 2 + 0.65 * (idx ? -1 : 1), rf((xA + xB) / 2, 0.4), 0.4, 0.16);
      if (idx === 0) {
        satelliteDish(k, xB - 0.55, rf(xB - 0.55, -0.5), -0.5);
        wireDrop(k, xA + 0.12, 0, uw.y1, Math.min(uw.z1, hd - 0.12), uw.y1 + 0.92, xB - 0.2);
      }
    });
    if (V.loft) {
      b.walls(V.loft, 'plywood', 0xb58656);
      talaWin(k, 'f', (V.loft.x0 + V.loft.x1) / 2, V.loft.y0 + 0.12, 0.85, 0.34, V.loft.z1, 0.08, false);
      const rf = tinSheet(k, V.loft.x0 - 0.06, V.loft.x1 + 0.06, V.loft.z0 - 0.06, V.loft.z1 + 0.12, V.loft.y1 + 0.24, V.loft.y1 + 0.02, -tilt, rCol2);
      roofStone(k, (V.loft.x0 + V.loft.x1) / 2, rf(0, 0), 0, 0.15);
    }
  } else if (V.left && V.right) {
    const rf1 = tinSheet(k, V.left.x0 + 0.03, V.left.x1, -hd + 0.04, hd - 0.02, V.left.y1 + 0.38, V.left.y1 - 0.02, tilt, rCol);
    const rf2 = tinSheet(k, V.right.x0, V.right.x1 - 0.03, -hd + 0.04, hd - 0.02, V.right.y1 + 0.34, V.right.y1 - 0.02, -tilt * 1.15, rCol2);
    roofTire(k, (V.left.x0 + V.left.x1) / 2, rf1((V.left.x0 + V.left.x1) / 2, 0), 0);
    roofStone(k, (V.right.x0 + V.right.x1) / 2, rf2((V.right.x0 + V.right.x1) / 2, 0.2), 0.2, 0.17);
    satelliteDish(k, V.left.x0 + 0.55, rf1(V.left.x0 + 0.55, -0.4), -0.4);
    wireDrop(k, V.right.x1 - 0.14, 0, V.right.y1, V.right.z1, V.right.y1 + 0.85, V.left.x0 + 0.2);
    b.slope([[V.left.x0 + 0.1, 2.52, hd - 0.04], [V.right.x1 - 0.1, 2.52, hd - 0.04], [V.right.x1 - 0.1, 2.74, V.right.z1], [V.left.x0 + 0.1, 2.74, V.right.z1]], 'tarp', tarpCol, 0.92, 1.05);
  } else {
    const awning = tinSheet(k, -hw + 0.04, hw - 0.04, g.z1 - 0.05, hd - 0.02, g.y1 - 0.04, Math.max(2.68, g.y1 - 0.24), tilt * 0.5, rCol2);
    const rf = tinSheet(k, -hw + 0.04, hw - 0.04, -hd + 0.04, g.z1 + 0.2, g.y1 + 0.44, g.y1 + 0.04, tilt, rCol);
    for (const px of [-hw + 0.18, hw - 0.18]) b.box(px - 0.06, px + 0.06, 0, Math.max(2.62, g.y1 - 0.22), hd - 0.16, hd - 0.04, TALA_TIMBER, 'fklr');
    roofTire(k, -hw * 0.32, rf(-hw * 0.32, -0.2), -0.2);
    roofStone(k, hw * 0.36, rf(hw * 0.36, 0.1), 0.1, 0.17);
    roofStone(k, 0, awning(0, hd - 0.32), hd - 0.32, 0.14);
    satelliteDish(k, hw - 0.56, rf(hw - 0.56, -0.5), -0.5);
    wireDrop(k, -hw + 0.14, 0, g.y1, g.z1, g.y1 + 0.85, hw - 0.2);
    if (s.kind === 'sari') {
      b.slope([[-hw + 0.25, 2.46, hd - 0.08], [hw - 0.25, 2.46, hd - 0.08], [hw - 0.25, 2.66, g.z1], [-hw + 0.25, 2.66, g.z1]], 'tarp', tarpCol, 0.9, 1.05);
    }
  }
}

const TANG_RED = 0x9e1c1a;
const TANG_GOLD = 0xe2b636;
const TANG_EAVE_LIGHT = 0xe8d8b0;
const TANG_STONE = 0xb4afa4;
const TANG_DARK_WOOD = 0x3b2216;
const TANG_PIPE = 0x5c6468;
const TANG_RIDGE_GREEN = 0x1e6644;
const TANG_RIDGE_GOLD = 0xc89624;
const TANG_CHAMFER = 0.15;
const TANG_WALL_IN = 0.15;
const TANG_WALL_SIGNS = ['wallSign0', 'wallSign1', 'wallSign2', 'wallSign3', 'wallSign4', 'wallSign5', 'wallSign6', 'wallSign7'];

/** @param {Vol} v @param {number} hw @param {number} hd @returns {Vol} */
function tangInsetVol(v, hw, hd) {
  return {
    x0: v.x0 <= -hw + 0.05 ? v.x0 + TANG_WALL_IN : v.x0,
    x1: v.x1 >= hw - 0.05 ? v.x1 - TANG_WALL_IN : v.x1,
    z0: v.z0 <= -hd + 0.05 ? v.z0 + TANG_WALL_IN : v.z0,
    z1: v.z1,
    y0: v.y0,
    y1: v.y1,
  };
}

/** @param {Pen} p @param {Vol} v @param {string} strip @param {number} tint @param {string} [sides] @param {number} [y0] @param {number} [y1] */
function tangChamferWalls(p, v, strip, tint, sides = 'fklr', y0 = v.y0, y1 = v.y1) {
  const ch = Math.min(TANG_CHAMFER, (v.x1 - v.x0) * 0.12, (v.z1 - v.z0) * 0.12);
  const lo = y0 < 0.5 ? 0.72 : 0.94;
  const hi = 0.84;
  const hasF = sides.includes('f');
  const hasK = sides.includes('k');
  const hasL = sides.includes('l');
  const hasR = sides.includes('r');
  if (hasF) p.wall('f', v.x0 + (hasL ? ch : 0), v.x1 - (hasR ? ch : 0), v.z1, y0, y1, strip, tint, lo, hi);
  if (hasK) p.wall('k', v.x0 + (hasL ? ch : 0), v.x1 - (hasR ? ch : 0), v.z0, y0, y1, strip, tint, lo, hi);
  if (hasL) p.wall('l', v.z0 + (hasK ? ch : 0), v.z1 - (hasF ? ch : 0), v.x0, y0, y1, strip, tint, lo, hi);
  if (hasR) p.wall('r', v.z0 + (hasK ? ch : 0), v.z1 - (hasF ? ch : 0), v.x1, y0, y1, strip, tint, lo, hi);
  const va = stripV(strip, 0);
  const vb = stripV(strip, Math.min(1, (y1 - y0) / STRIPS[strip][2]));
  const cLo = tone(tint, lo * 0.94);
  const cHi = tone(tint, hi * 0.96);
  const bevel = (/** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ bx, /** @type {number} */ bz) => {
    p.face([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [cLo, cLo, cHi, cHi], [[0, va], [0.05, va], [0.05, vb], [0, vb]]);
  };
  if (hasF && hasL) bevel(v.x0, v.z1 - ch, v.x0 + ch, v.z1);
  if (hasF && hasR) bevel(v.x1 - ch, v.z1, v.x1, v.z1 - ch);
  if (hasK && hasR) bevel(v.x1, v.z0 + ch, v.x1 - ch, v.z0);
  if (hasK && hasL) bevel(v.x0 + ch, v.z0, v.x0, v.z0 + ch);
}

/** @param {Pen} p @param {number} x @param {number} z @param {number} y0 @param {number} y1 @param {number} r @param {number} tint @param {boolean} [foot] */
function octCol(p, x, z, y0, y1, r, tint, foot = false) {
  const baseY = foot ? y0 + 0.24 : y0;
  if (foot) p.box(x - r * 1.45, x + r * 1.45, y0, baseY, z - r * 1.45, z + r * 1.45, TANG_STONE, 'flrt');
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    const a1 = ((i + 1) / 6) * Math.PI * 2;
    const shade = 0.72 + 0.34 * Math.abs(Math.cos(a0 - 0.6));
    const c = tone(tint, shade);
    const [x0, z0] = [x + Math.cos(a0) * r, z + Math.sin(a0) * r];
    const [x1, z1] = [x + Math.cos(a1) * r, z + Math.sin(a1) * r];
    p.face([[x1, baseY, z1], [x0, baseY, z0], [x0, y1, z0], [x1, y1, z1]], [c, c, c, c], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

/** @param {Pen} p @param {V3} a @param {V3} b @param {number} r @param {number} tint */
function ridgeTube(p, a, b, r, tint) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const [tx, ty, tz] = [dx / len, dy / len, dz / len];
  const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let ux = ty * up[2] - tz * up[1];
  let uy = tz * up[0] - tx * up[2];
  let uz = tx * up[1] - ty * up[0];
  const ul = Math.hypot(ux, uy, uz) || 1;
  [ux, uy, uz] = [ux / ul, uy / ul, uz / ul];
  const vx = ty * uz - tz * uy;
  const vy = tz * ux - tx * uz;
  const vz = tx * uy - ty * ux;
  const ring = (/** @type {V3} */ q) => [0, 1, 2, 3].map((i) => {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ca = Math.cos(ang) * r;
    const sa = Math.sin(ang) * r;
    return /** @type {V3} */ ([q[0] + ux * ca + vx * sa, q[1] + uy * ca + vy * sa, q[2] + uz * ca + vz * sa]);
  });
  const ra = ring(a);
  const rb = ring(b);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const c = tone(tint, [1.14, 0.88, 0.62, 0.92][i]);
    p.face([ra[i], ra[j], rb[j], rb[i]], [c, c, c, c], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

/** @param {Pen} p @param {V3} a @param {V3} b @param {boolean} flip */
function eaveBandSeg(p, a, b, flip) {
  const fTop = tone(TANG_RED, 0.74);
  const fBot = tone(TANG_EAVE_LIGHT, 0.98);
  const u = [[0, 0], [1, 0], [1, 1], [0, 1]];
  p.face([[a[0], a[1] - 0.23, a[2]], [b[0], b[1] - 0.23, b[2]], b, a], [fTop, fTop, fTop, fTop], /** @type {[number, number][]} */ (u), flip);
  p.face([[a[0], a[1] - 0.35, a[2]], [b[0], b[1] - 0.35, b[2]], [b[0], b[1] - 0.23, b[2]], [a[0], a[1] - 0.23, a[2]]], [fBot, fBot, fBot, fBot], /** @type {[number, number][]} */ (u), flip);
}

/** @param {Pen} p @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} yEave @param {number} yRidge @param {string} strip @param {number} ridgeCol @param {{ double?: boolean, flare?: number, segs?: number, cols?: number, cornerL?: boolean, cornerR?: boolean }} [opts] */
function tangCurvedRoof(p, x0, x1, z0, z1, yEave, yRidge, strip, ridgeCol, opts = {}) {
  const segs = Math.max(5, opts.segs ?? 5);
  const cols = opts.cols ?? 2;
  const flare = opts.flare ?? 0.34;
  const rx0 = x0 + 0.04;
  const rx1 = x1 - 0.04;
  const rz0 = opts.double === false ? z0 : z0 + 0.04;
  const rz1 = z1 - 0.04;
  const zMid = opts.double === false ? rz0 + 0.16 : (rz0 + rz1) / 2;
  const spanX = Math.max(0.1, rx1 - rx0);
  const ptAt = (/** @type {number} */ ix, /** @type {number} */ it, /** @type {number} */ edgeZ, /** @type {number} */ cCount) => {
    const fx = ix / cCount;
    const t = it / segs;
    const x = rx0 + spanX * fx;
    const z = edgeZ + (zMid - edgeZ) * t;
    const u = Math.abs(fx * 2 - 1);
    const lift = flare * u * u * (1 - t * 0.78);
    const y = yEave + (yRidge - yEave) * (t * 0.42 + 0.58 * t * t) + lift;
    return /** @type {V3} */ ([x, y, z]);
  };
  const drawSlope = (/** @type {number} */ edgeZ, /** @type {number} */ cCount, /** @type {boolean} */ flip) => {
    for (let it = 0; it < segs; it++) {
      const va = stripV(strip, it / segs);
      const vb = stripV(strip, (it + 1) / segs);
      const ca = tone(WHITE, 0.8 + (it / segs) * 0.3);
      const cb = tone(WHITE, 0.8 + ((it + 1) / segs) * 0.3);
      for (let ix = 0; ix < cCount; ix++) {
        const a = ptAt(ix, it, edgeZ, cCount);
        const b = ptAt(ix + 1, it, edgeZ, cCount);
        const c = ptAt(ix + 1, it + 1, edgeZ, cCount);
        const d = ptAt(ix, it + 1, edgeZ, cCount);
        const ua = (ix / cCount) * (spanX / HOME_ATLAS.span);
        const ub = ((ix + 1) / cCount) * (spanX / HOME_ATLAS.span);
        p.face([a, b, c, d], [ca, ca, cb, cb], [[ua, va], [ub, va], [ub, vb], [ua, vb]], flip);
      }
    }
    for (let ix = 0; ix < cCount; ix++) eaveBandSeg(p, ptAt(ix, 0, edgeZ, cCount), ptAt(ix + 1, 0, edgeZ, cCount), flip);
  };
  drawSlope(rz1, cols, false);
  if (opts.double !== false) drawSlope(rz0, 2, true);
  const gCol = tone(0xded0b0, 0.88);
  const gUv = /** @type {[number, number][]} */ ([[0, 0], [1, 0], [1, 1]]);
  const closeGable = (/** @type {number} */ ix, /** @type {number} */ edgeZ, /** @type {number} */ cCount, /** @type {boolean} */ flip) => {
    const x = ix === 0 ? rx0 : rx1;
    const base = /** @type {V3} */ ([x, yEave, zMid]);
    for (let it = 0; it < segs; it++) {
      const a = ptAt(ix, it, edgeZ, cCount);
      const b = ptAt(ix, it + 1, edgeZ, cCount);
      p.face([base, a, b], [gCol, gCol, gCol], gUv, flip);
    }
    const e0 = ptAt(ix, 0, edgeZ, cCount);
    p.face([base, [x, yEave, edgeZ], e0], [gCol, gCol, gCol], gUv, flip);
  };
  closeGable(0, rz1, cols, false);
  closeGable(cols, rz1, cols, true);
  if (opts.double !== false) {
    closeGable(0, rz0, 2, true);
    closeGable(2, rz0, 2, false);
  }
  const rMain = opts.double === false ? 0.11 : 0.15;
  ridgeTube(p, [rx0 + 0.04, yRidge + rMain * 0.85, zMid], [rx1 - 0.04, yRidge + rMain * 0.85, zMid], rMain, ridgeCol);
  if (opts.double !== false) {
    for (const s of [0, 1]) {
      const cx = s === 0 ? 0 : cols;
      const tipPt = ptAt(cx, 0, rz1, cols);
      const topPt = ptAt(cx, segs, rz1, cols);
      ridgeTube(p, [topPt[0], topPt[1] + 0.06, topPt[2]], [tipPt[0], tipPt[1] + 0.1, tipPt[2]], 0.075, ridgeCol);
    }
  }
  if (opts.cornerL) tangCornerEave(p, rx0, rz0, rz1, yEave, flare, strip, 'l');
  if (opts.cornerR) tangCornerEave(p, rx1, rz0, rz1, yEave, flare, strip, 'r');
}

/** @param {Pen} p @param {number} edgeX @param {number} z0 @param {number} z1 @param {number} yEave @param {number} flare @param {string} strip @param {'l' | 'r'} side */
function tangCornerEave(p, edgeX, z0, z1, yEave, flare, strip, side) {
  const dir = side === 'l' ? -1 : 1;
  const xIn = edgeX - dir * 0.18;
  const xOut = edgeX + dir * 0.02;
  const midZ = (z0 + z1) / 2;
  const lenZ = Math.max(0.2, z1 - z0);
  const liftZ = (/** @type {number} */ z) => {
    const u = Math.min(1, Math.abs(z - midZ) / (lenZ * 0.5));
    return flare * u * u;
  };
  const segs = 3;
  for (let i = 0; i < segs; i++) {
    const za = z0 + (lenZ * i) / segs;
    const zb = z0 + (lenZ * (i + 1)) / segs;
    const a = /** @type {V3} */ ([xOut, yEave + liftZ(za), za]);
    const b = /** @type {V3} */ ([xOut, yEave + liftZ(zb), zb]);
    const c = /** @type {V3} */ ([xIn, yEave + 0.28 + liftZ(zb) * 0.35, zb]);
    const d = /** @type {V3} */ ([xIn, yEave + 0.28 + liftZ(za) * 0.35, za]);
    const va = stripV(strip, 0);
    const vb = stripV(strip, 0.35);
    const ca = tone(WHITE, 0.84);
    const cb = tone(WHITE, 1.0);
    p.face([a, b, c, d], [ca, ca, cb, cb], [[0, va], [0.4, va], [0.4, vb], [0, vb]], side === 'r');
    eaveBandSeg(p, a, b, side === 'r');
  }
}

/** @param {Pen} p @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} yEave @param {number} yTop @param {string} strip @param {number} ridgeCol */
function tangTowerRoof(p, x0, x1, z0, z1, yEave, yTop, strip, ridgeCol) {
  const segs = 5;
  const flare = 0.34;
  const rx0 = x0 + 0.04;
  const rx1 = x1 - 0.04;
  const rz0 = z0 + 0.04;
  const rz1 = z1 - 0.04;
  const mx = (rx0 + rx1) / 2;
  const mz = (rz0 + rz1) / 2;
  const corners = /** @type {[number, number][]} */ ([[rx0, rz1], [rx1, rz1], [rx1, rz0], [rx0, rz0]]);
  const ptAt = (/** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ it) => {
    const t = it / segs;
    const lift = flare * (1 - t * 0.85);
    const y = yEave + (yTop - yEave) * (t * 0.4 + 0.6 * t * t) + lift;
    return /** @type {V3} */ ([cx + (mx - cx) * t, y, cz + (mz - cz) * t]);
  };
  for (let side = 0; side < 4; side++) {
    const [ax, az] = corners[side];
    const [bx, bz] = corners[(side + 1) % 4];
    for (let it = 0; it < segs; it++) {
      const va = stripV(strip, it / segs);
      const vb = stripV(strip, (it + 1) / segs);
      const ca = tone(WHITE, 0.78 + (it / segs) * 0.32);
      const cb = tone(WHITE, 0.78 + ((it + 1) / segs) * 0.32);
      const a = ptAt(ax, az, it);
      const b = ptAt(bx, bz, it);
      const c = ptAt(bx, bz, it + 1);
      const d = ptAt(ax, az, it + 1);
      p.face([a, b, c, d], [ca, ca, cb, cb], [[0, va], [0.45, va], [0.45, vb], [0, vb]]);
    }
    eaveBandSeg(p, ptAt(ax, az, 0), ptAt(bx, bz, 0), false);
    const tip = ptAt(ax, az, 0);
    ridgeTube(p, [mx, yTop + 0.06, mz], [tip[0], tip[1] + 0.09, tip[2]], 0.075, ridgeCol);
  }
  ridgeTube(p, [mx - 0.12, yTop + 0.1, mz], [mx + 0.12, yTop + 0.1, mz], 0.15, ridgeCol);
}

/** @param {Pen} p @param {number} x @param {number} y @param {number} z */
function tangLantern(p, x, y, z) {
  p.box(x - 0.015, x + 0.015, y + 0.22, y + 0.42, z - 0.015, z + 0.015, TANG_DARK_WOOD, 'f');
  p.box(x - 0.08, x + 0.08, y - 0.24, y - 0.19, z - 0.08, z + 0.08, TANG_GOLD, 'flr');
  p.box(x - 0.08, x + 0.08, y + 0.19, y + 0.24, z - 0.08, z + 0.08, TANG_GOLD, 'flr');
  const r = 0.2;
  const [u0, v0, u1, v1] = tileOf('tangLantern');
  const c = tone(WHITE, 1.05);
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * Math.PI * 2;
    const a1 = ((i + 1) / 4) * Math.PI * 2;
    p.face(
      [[x + Math.cos(a1) * r, y - 0.19, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y - 0.19, z + Math.sin(a0) * r], [x + Math.cos(a0) * r, y + 0.19, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y + 0.19, z + Math.sin(a1) * r]],
      [c, c, c, c], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]],
    );
  }
}

/** @param {Pen} p @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {string} tile */
function tangSign(p, x, y, z, w, h, tile) {
  p.box(x - w / 2 - 0.05, x + w / 2 + 0.05, y - 0.04, y + h + 0.04, z - 0.07, z, TANG_GOLD, 'fklrtb');
  const [u0, v0, u1, v1] = tileOf(tile);
  const c = tone(WHITE, 1);
  const uv = p.m < 0
    ? /** @type {[number, number][]} */ ([[u1, v0], [u0, v0], [u0, v1], [u1, v1]])
    : /** @type {[number, number][]} */ ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  p.face([[x - w / 2, y, z + 0.015], [x + w / 2, y, z + 0.015], [x + w / 2, y + h, z + 0.015], [x - w / 2, y + h, z + 0.015]], [c, c, c, c], uv);
}

/** @param {Pen} p @param {Side} side @param {number} mid @param {number} y0 @param {number} w @param {number} h @param {number} at @param {boolean} lit @param {boolean} [shutter] @param {boolean} [sill] */
function tangWinAt(p, side, mid, y0, w, h, at, lit, shutter = false, sill = true) {
  const tile = shutter ? 'tangWinShut' : lit ? 'tangWinWarm' : 'tangWinDark';
  p.pane(side, mid, y0, w, h, at, tile);
  if (sill) p.proud(side, mid - w / 2 - 0.05, mid + w / 2 + 0.05, y0 - 0.06, y0, at, 0.08, TANG_RED, 'ft');
}

/** @param {Pen} p @param {number} x @param {number} y0 @param {number} w @param {number} h @param {number} z @param {boolean} lit @param {boolean} [shutter] */
function tangWin(p, x, y0, w, h, z, lit, shutter = false) {
  tangWinAt(p, 'f', x, y0, w, h, z, lit, shutter, true);
}

/** @param {Pen} p @param {Pen} d @param {Side} side @param {number} mid @param {number} y @param {number} at */
function tangAc(p, d, side, mid, y, at) {
  p.proud(side, mid - 0.34, mid + 0.34, y, y + 0.44, at, 0.14, 0xd8d6ce, 'ft', 'ac');
  const bc = tone(TANG_PIPE, 0.9);
  const uv = /** @type {[number, number][]} */ ([[0, 0], [1, 0], [1, 1]]);
  const out = side === 'f' || side === 'r' ? 0.12 : -0.12;
  for (const off of [-0.22, 0.22]) {
    if (side === 'f' || side === 'k') {
      d.face([[mid + off, y, at], [mid + off, y - 0.14, at], [mid + off, y, at + out]], [bc, bc, bc], uv, side === 'k');
    } else {
      d.face([[at, y, mid + off], [at, y - 0.14, mid + off], [at + out, y, mid + off]], [bc, bc, bc], uv, side === 'l');
    }
  }
}

/** @param {Pen} p @param {Pen} d @param {Side} side @param {number} a0 @param {number} a1 @param {number} at @param {number} y0 @param {number} y1 @param {number} gH @param {string} strip @param {boolean} corner @param {boolean} wallSign @param {number} seed @param {Rng} rng */
function dressTangFace(p, d, side, a0, a1, at, y0, y1, gH, strip, corner, wallSign, seed, rng) {
  const span = a1 - a0;
  const height = y1 - y0;
  if (span < 1.8 || height < 2.4) return;
  if (corner) {
    const shopTile = side === 'l' ? 'shopGoods0' : (seed & 1) ? 'shopDucks' : 'tangHerbShelf';
    p.pane(side, (a0 + a1) / 2, 0.65, Math.min(3.2, span - 1.2), Math.min(2.05, gH - 0.9), at, shopTile);
    p.wall(side, a0 + 0.25, a1 - 0.25, at + (side === 'r' ? 0.06 : -0.06), gH + 0.02, gH + 0.85, 'redLattice', WHITE, 0.92, 1.04);
    for (let fy = gH + 1.0; fy < y1 - 1.3; fy += 2.65) {
      const cols = Math.max(2, Math.floor((span - 0.8) / 2.2));
      for (let i = 0; i < cols; i++) {
        const mid = a0 + 0.7 + ((span - 1.4) * (i + 0.5)) / cols;
        tangWinAt(p, side, mid, fy, Math.min(1.1, (span - 1.4) / cols - 0.35), 1.25, at, rng.chance(0.68), rng.chance(0.28), true);
      }
    }
    tangCornerEave(p, at, a0, a1, gH - 0.05, 0.26, strip, /** @type {'l' | 'r'} */ (side));
    return;
  }
  for (let ly = gH; ly < y1 - 0.6; ly += 2.75) {
    p.proud(side, a0 + 0.16, a1 - 0.16, ly - 0.07, ly + 0.07, at, 0.08, 0xd8cdb4, 'ftb');
  }
  const pipePos = rng.chance(0.5) ? a0 + 0.35 : a1 - 0.35;
  d.proud(side, pipePos - 0.04, pipePos + 0.04, y0, y1 - 0.12, at, 0.08, TANG_PIPE, 'f');
  const nCols = span > 5.8 && rng.chance(0.55) ? 3 : 2;
  const colPos = [];
  for (let i = 0; i < nCols; i++) {
    const base = a0 + 0.85 + ((span - 1.7) * (i + 0.5)) / nCols;
    const jitter = rng.range(-0.32, 0.32);
    colPos.push(Math.max(a0 + 0.85, Math.min(a1 - 0.85, base + jitter)));
  }
  for (let fy = y0 + 1.05; fy < y1 - 1.15; fy += 2.7) {
    for (let i = 0; i < colPos.length; i++) {
      if (fy < gH && i === 0 && nCols === 3 && rng.chance(0.35)) continue;
      tangWinAt(p, side, colPos[i], fy, 0.92, 1.08, at, rng.chance(0.55), rng.chance(0.2), false);
    }
  }
  const nAc = span >= 10 ? rng.int(2, 5) : 2;
  for (let i = 0; i < nAc; i++) {
    const ax = a0 + 0.75 + rng.next() * Math.max(0.2, span - 1.5);
    const ay = Math.min(y1 - 0.8, y0 + 1.85 + rng.next() * Math.max(0.4, height - 2.9));
    tangAc(p, d, side, ax, ay, at);
  }
  if (wallSign && height >= 4.2 && span >= 3.6) {
    const signTile = TANG_WALL_SIGNS[(seed + (side === 'k' ? 0 : side === 'l' ? 2 : 5)) % TANG_WALL_SIGNS.length];
    const sz = Math.min(2.6, span * 0.38, height * 0.36);
    const sx = a0 + sz * 0.65 + rng.next() * Math.max(0.1, span - sz * 1.3);
    const sy = Math.min(y1 - sz - 0.4, gH + 0.5 + rng.next() * Math.max(0.2, height - gH - sz - 1.0));
    const off = side === 'f' || side === 'r' ? 0.02 : -0.02;
    p.tile(...p.rect(side, sx - sz / 2, sx + sz / 2, at + off, sy, sy + sz), signTile, WHITE);
  }
}

/** @param {MeshBuilder} base @param {MeshBuilder} fine @param {Building} bd */
function addTangHome(base, fine, bd) {
  const s = homeShape(bd);
  const rng = makeRng(bd.seed ^ 0x8a91);
  const p = new Pen(base, s.m);
  const d = new Pen(fine, s.m);
  p.under = d;
  const [hw, hd] = [bd.w / 2, bd.d / 2];
  const cornerL = !!(bd.corner && (s.m > 0 ? bd.corner[0] : bd.corner[1]));
  const cornerR = !!(bd.corner && (s.m > 0 ? bd.corner[1] : bd.corner[0]));
  const wallSign = (bd.seed >>> 0) % 3 === 0;
  const V = s.vols;
  const rStrip = s.roofStrip ?? 'greenTile';
  const rCol = rStrip === 'goldTile' ? TANG_RIDGE_GOLD : TANG_RIDGE_GREEN;
  const wStrip = s.wallStrip ?? 'redPlaster';
  const lit = () => rng.chance(0.72);
  const signTile = s.sign ?? 'signTangTea';

  if (bd.plinth && bd.plinth > 0.05) p.box(-hw, hw, -bd.plinth, 0.02, -hd, hd, TANG_STONE, 'fklrt');

  if (s.design === 'teahouse') {
    const g = tangInsetVol(V.g, hw, hd);
    const u = tangInsetVol(V.u, hw, hd);
    tangChamferWalls(p, g, wStrip, WHITE);
    tangChamferWalls(p, u, wStrip, WHITE);
    p.box(-hw + TANG_WALL_IN, hw - TANG_WALL_IN, g.y1 - 0.14, g.y1 + 0.06, -hd + TANG_WALL_IN, hd - 0.14, TANG_RED, 'flrt');
    p.wall('f', -hw + 0.15, hw - 0.15, hd - 0.14, g.y1 + 0.06, g.y1 + 1.02, 'redLattice', WHITE, 0.95, 1.05);
    for (const cx of [-hw + 0.24, -hw * 0.34, hw * 0.34, hw - 0.24]) {
      octCol(p, cx, hd - 0.24, 0, g.y1, 0.16, TANG_RED, true);
      octCol(d, cx, hd - 0.24, g.y1 + 0.06, u.y1 - 0.1, 0.11, TANG_RED);
    }
    p.pane('f', -hw * 0.22, 0.85, Math.min(3.0, bd.w * 0.44), 1.9, g.z1, 'shopGoods0');
    p.box(-hw + 0.45, Math.min(hw - 1.35, -hw * 0.22 + 1.5), 0, 0.85, g.z1, g.z1 + 0.18, WHITE, 'f', 'tangCounter');
    p.pane('f', s.door.x, 0.05, 1.25, 2.35, g.z1, 'tangDoorOpen');
    for (const fx of [-hw * 0.45, hw * 0.05, hw * 0.5]) {
      tangWin(p, fx, g.y1 + 1.05, 1.18, 1.32, u.z1, lit());
      tangWin(p, fx, g.y1 + 3.05, 1.18, 1.25, u.z1, lit());
    }
    dressTangFace(p, d, 'k', g.x0, g.x1, g.z0, 0, u.y1, g.y1, rStrip, false, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'l', g.z0, u.z1, g.x0, 0, u.y1, g.y1, rStrip, cornerL, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'r', g.z0, u.z1, g.x1, 0, u.y1, g.y1, rStrip, cornerR, wallSign, bd.seed, rng);
    tangCurvedRoof(p, -hw + 0.02, hw - 0.02, g.z1 - 0.1, hd - 0.06, g.y1 - 0.1, g.y1 + 0.38, rStrip, rCol, { double: false, flare: 0.24, cols: 2 });
    tangCurvedRoof(p, -hw + 0.02, hw - 0.02, -hd + 0.04, hd - 0.04, u.y1 - 0.05, s.top - 0.18, rStrip, rCol, { flare: 0.36, cornerL, cornerR });
    tangSign(p, 0, g.y1 + 0.14, hd - 0.08, Math.min(3.0, bd.w * 0.48), 0.72, signTile);
    tangLantern(d, -hw * 0.58, 2.6, hd - 0.2);
    tangLantern(d, hw * 0.58, 2.6, hd - 0.2);
    return;
  }

  if (s.design === 'pawnshop') {
    const g = tangInsetVol(V.g, hw, hd);
    tangChamferWalls(p, g, 'creamPlaster', WHITE);
    const steps = 4;
    for (const side of [-1, 1]) {
      const sx0 = side < 0 ? -hw + TANG_WALL_IN : g.x1;
      const sx1 = side < 0 ? g.x0 : hw - TANG_WALL_IN;
      for (let i = 0; i < steps; i++) {
        const zA = -hd + TANG_WALL_IN + ((g.z1 + hd - TANG_WALL_IN) * i) / steps;
        const zB = -hd + TANG_WALL_IN + ((g.z1 + hd - TANG_WALL_IN) * (i + 1)) / steps;
        const hStep = g.y1 + 0.45 + (steps - 1 - i) * 0.32 - (i === 0 ? 0.3 : 0);
        p.box(sx0, sx1, g.y1 - 0.15, hStep, zA, zB, 0xded0b0, 'fklr');
        p.box(sx0 - 0.02, sx1 + 0.02, hStep, hStep + 0.12, zA - 0.02, zB + 0.02, TANG_RIDGE_GREEN, 'fklrt');
      }
    }
    for (const cx of [-1.25, 1.25]) octCol(p, cx, hd - 0.26, 0, 3.0, 0.16, TANG_RED, true);
    p.pane('f', 0, 0.04, 1.5, 2.45, g.z1, 'tangDoorRed');
    for (const wy of [3.9, 6.45, 8.95]) {
      tangWin(p, -hw * 0.32, wy, 1.0, 1.15, g.z1, lit());
      tangWin(p, hw * 0.32, wy, 1.0, 1.15, g.z1, lit());
    }
    dressTangFace(p, d, 'k', g.x0, g.x1, g.z0, 0, g.y1, 3.1, rStrip, false, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'l', g.z0, g.z1, g.x0, 0, g.y1, 3.1, rStrip, cornerL, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'r', g.z0, g.z1, g.x1, 0, g.y1, 3.1, rStrip, cornerR, wallSign, bd.seed, rng);
    tangCurvedRoof(p, g.x0 + 0.02, g.x1 - 0.02, g.z1 - 0.2, hd - 0.06, 2.95, 3.45, rStrip, rCol, { double: false, flare: 0.2, cols: 2 });
    tangCurvedRoof(p, g.x0 + 0.01, g.x1 - 0.01, -hd + 0.06, hd - 0.08, g.y1 - 0.05, s.top - 0.2, rStrip, rCol, { flare: 0.28, cols: 2, cornerL, cornerR });
    tangSign(p, 0, 3.55, hd - 0.1, Math.min(2.6, (g.x1 - g.x0) * 0.52), 0.72, signTile);
    tangLantern(d, -1.65, 2.55, hd - 0.2);
    tangLantern(d, 1.65, 2.55, hd - 0.2);
    return;
  }

  if (s.design === 'restaurant') {
    const g = tangInsetVol(V.g, hw, hd);
    const u = tangInsetVol(V.u, hw, hd);
    const tw = tangInsetVol(V.tower, hw, hd);
    tangChamferWalls(p, g, 'redPlaster', WHITE);
    tangChamferWalls(p, u, 'redPlaster', WHITE);
    tangChamferWalls(p, tw, 'redPlaster', WHITE);
    p.box(u.x0, u.x1, g.y1 - 0.1, g.y1 + 0.12, -hd + TANG_WALL_IN, hd - 0.3, TANG_GOLD, 'flrt');
    p.wall('f', u.x0 + 0.1, u.x1 - 0.06, u.z1 + 0.04, g.y1 + 0.12, g.y1 + 0.96, 'redLattice', WHITE, 0.95, 1.05);
    for (const cx of [-hw + 0.24, u.x1 - 0.1, hw - 0.24]) octCol(p, cx, hd - 0.24, 0, g.y1, 0.16, TANG_RED, true);
    p.pane('f', (u.x1 + hw) / 2 - 0.1, 0.55, Math.min(2.6, tw.x1 - tw.x0 - 0.5), 2.1, g.z1, 'shopDucks');
    p.pane('f', s.door.x, 0.04, 1.35, 2.45, g.z1, 'tangDoorOpen');
    for (const wy of [g.y1 + 1.05, g.y1 + 3.15]) {
      tangWin(p, (u.x0 + u.x1) / 2, wy, 1.45, 1.3, u.z1, lit());
      tangWin(p, (tw.x0 + tw.x1) / 2, wy, 1.15, 1.3, tw.z1, lit());
    }
    tangWin(p, (tw.x0 + tw.x1) / 2, u.y1 + 0.3, 1.25, 1.15, tw.z1, true);
    dressTangFace(p, d, 'k', g.x0, g.x1, g.z0, 0, u.y1, g.y1, rStrip, false, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'l', g.z0, u.z1, g.x0, 0, u.y1, g.y1, rStrip, cornerL, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'r', g.z0, tw.z1, g.x1, 0, tw.y1, g.y1, 'goldTile', cornerR, wallSign, bd.seed, rng);
    tangCurvedRoof(p, -hw + 0.02, hw - 0.02, g.z1 - 0.1, hd - 0.06, g.y1 - 0.12, g.y1 + 0.36, rStrip, rCol, { double: false, flare: 0.24, cols: 2 });
    tangCurvedRoof(p, u.x0 + 0.02, u.x1 + 0.08, -hd + 0.04, hd - 0.08, u.y1 - 0.05, u.y1 + 1.15, rStrip, rCol, { flare: 0.3, cols: 2, cornerL });
    tangTowerRoof(p, tw.x0 - 0.08, hw - 0.02, -hd + 0.06, hd - 0.04, tw.y1 - 0.08, s.top - 0.16, 'goldTile', TANG_RIDGE_GOLD);
    tangSign(p, (u.x0 + u.x1) / 2, g.y1 + 0.16, hd - 0.22, Math.min(2.8, (u.x1 - u.x0) * 0.72), 0.74, signTile);
    tangLantern(d, -hw * 0.65, 2.55, hd - 0.22);
    tangLantern(d, tw.x0 - 0.2, 2.55, hd - 0.22);
    return;
  }

  if (s.design === 'herbalist') {
    const g = tangInsetVol(V.g, hw, hd);
    const u = tangInsetVol(V.u, hw, hd);
    tangChamferWalls(p, g, wStrip, WHITE);
    tangChamferWalls(p, u, 'creamPlaster', WHITE);
    for (const cx of [-hw + 0.28, 0, hw - 0.28]) octCol(p, cx, hd - 0.26, 0, g.y1, 0.16, TANG_RED, true);
    p.pane('f', -hw * 0.45, 0.72, Math.min(2.2, bd.w * 0.32), 1.9, g.z1, 'tangHerbShelf');
    p.pane('f', hw * 0.45, 0.72, Math.min(2.2, bd.w * 0.32), 1.9, g.z1, 'shopGoods0');
    p.pane('f', s.door.x, 0.04, 1.25, 2.38, g.z1, 'tangDoorOpen');
    for (const fx of [-hw * 0.5, 0, hw * 0.5]) tangWin(p, fx, g.y1 + 0.7, 1.15, 1.32, u.z1, false, true);
    dressTangFace(p, d, 'k', g.x0, g.x1, g.z0, 0, u.y1, g.y1, rStrip, false, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'l', g.z0, g.z1, g.x0, 0, u.y1, g.y1, rStrip, cornerL, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'r', g.z0, g.z1, g.x1, 0, u.y1, g.y1, rStrip, cornerR, wallSign, bd.seed, rng);
    tangCurvedRoof(p, -hw + 0.02, hw - 0.02, g.z1 - 0.1, hd - 0.04, g.y1 - 0.22, g.y1 + 0.42, rStrip, rCol, { double: false, flare: 0.34, cols: 2 });
    tangCurvedRoof(p, -hw + 0.02, hw - 0.02, -hd + 0.04, hd - 0.04, u.y1 - 0.06, s.top - 0.18, rStrip, rCol, { flare: 0.38, cornerL, cornerR });
    tangSign(p, 0, g.y1 + 0.12, hd - 0.2, Math.min(2.8, bd.w * 0.48), 0.7, signTile);
    tangLantern(d, -hw * 0.56, 2.48, hd - 0.24);
    tangLantern(d, hw * 0.56, 2.48, hd - 0.24);
    return;
  }

  if (s.design === 'guildhall') {
    const main = tangInsetVol(V.main, hw, hd);
    const pt = V.portico;
    tangChamferWalls(p, main, 'redPlaster', WHITE);
    tangChamferWalls(p, pt, 'redPlaster', WHITE, 'flr');
    for (const cx of [pt.x0 + 0.18, pt.x0 + (pt.x1 - pt.x0) * 0.34, pt.x1 - (pt.x1 - pt.x0) * 0.34, pt.x1 - 0.18]) {
      octCol(p, cx, hd - 0.26, 0, 3.35, 0.16, TANG_RED, true);
    }
    p.pane('f', 0, 0.04, 1.55, 2.55, pt.z1, 'tangDoorRed');
    p.pane('f', (main.x0 + pt.x0) / 2, 0.72, Math.min(1.6, pt.x0 - main.x0 - 0.35), 1.85, main.z1, 'shopGoods0');
    p.pane('f', (pt.x1 + main.x1) / 2, 0.72, Math.min(1.6, main.x1 - pt.x1 - 0.35), 1.85, main.z1, 'shopGoods0');
    p.wall('f', pt.x0 + 0.05, pt.x1 - 0.05, pt.z1 + 0.04, 3.3, 4.18, 'redLattice', WHITE, 0.95, 1.05);
    for (const wy of [4.2, 6.75]) {
      tangWin(p, 0, wy, 1.45, 1.35, pt.z1, lit());
      tangWin(p, (main.x0 + pt.x0) / 2, wy, 1.1, 1.25, main.z1, lit());
      tangWin(p, (pt.x1 + main.x1) / 2, wy, 1.1, 1.25, main.z1, lit());
    }
    dressTangFace(p, d, 'k', main.x0, main.x1, main.z0, 0, main.y1, 3.25, 'goldTile', false, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'l', main.z0, main.z1, main.x0, 0, main.y1, 3.25, 'goldTile', cornerL, wallSign, bd.seed, rng);
    dressTangFace(p, d, 'r', main.z0, main.z1, main.x1, 0, main.y1, 3.25, 'goldTile', cornerR, wallSign, bd.seed, rng);
    tangCurvedRoof(p, pt.x0 - 0.12, pt.x1 + 0.12, main.z1, hd - 0.04, pt.y1 - 0.06, pt.y1 + 0.95, 'goldTile', TANG_RIDGE_GOLD, { double: false, flare: 0.34, cols: 2 });
    tangCurvedRoof(p, -hw + 0.02, hw - 0.02, -hd + 0.04, hd - 0.12, main.y1 - 0.04, s.top - 0.18, 'goldTile', TANG_RIDGE_GOLD, { flare: 0.36, cornerL, cornerR });
    tangSign(p, 0, 3.45, pt.z1 + 0.14, Math.min(2.9, (pt.x1 - pt.x0) * 0.85), 0.76, signTile);
    tangLantern(d, pt.x0 - 0.18, 2.7, hd - 0.2);
    tangLantern(d, pt.x1 + 0.18, 2.7, hd - 0.2);
    return;
  }

  const g = tangInsetVol(V.g, hw, hd);
  const u = tangInsetVol(V.u, hw, hd);
  const rear = tangInsetVol(V.rear, hw, hd);
  tangChamferWalls(p, g, wStrip, WHITE);
  tangChamferWalls(p, u, wStrip, WHITE);
  tangChamferWalls(p, rear, 'creamPlaster', WHITE);
  p.box(-hw + TANG_WALL_IN, hw - TANG_WALL_IN, u.y1 - 0.08, u.y1 + 0.08, -hd + TANG_WALL_IN, hd - 0.04, TANG_STONE, 'fklrt');
  p.wall('f', -hw + TANG_WALL_IN, hw - TANG_WALL_IN, hd - 0.06, u.y1 + 0.08, u.y1 + 0.92, 'redLattice', WHITE, 0.95, 1.05);
  p.wall('l', rear.z1, hd - 0.06, -hw + TANG_WALL_IN, u.y1 + 0.08, u.y1 + 0.92, 'redLattice', WHITE, 0.95, 1.05);
  p.wall('r', rear.z1, hd - 0.06, hw - TANG_WALL_IN, u.y1 + 0.08, u.y1 + 0.92, 'redLattice', WHITE, 0.95, 1.05);
  for (const cx of [-hw + 0.24, hw - 0.24]) octCol(p, cx, hd - 0.24, 0, g.y1, 0.15, TANG_RED, true);
  p.pane('f', -hw * 0.22, 0.85, Math.min(2.8, bd.w * 0.42), 1.9, g.z1, 'shopGoods0');
  p.box(-hw + 0.45, hw * 0.08, 0, 0.85, g.z1, g.z1 + 0.18, WHITE, 'f', 'tangCounter');
  p.pane('f', s.door.x, 0.04, 1.25, 2.38, g.z1, 'tangDoorOpen');
  for (const fx of [-hw * 0.42, 0, hw * 0.42]) tangWin(p, fx, g.y1 + 0.72, 1.15, 1.28, u.z1, lit());
  dressTangFace(p, d, 'k', g.x0, g.x1, g.z0, 0, rear.y1, g.y1, rStrip, false, wallSign, bd.seed, rng);
  dressTangFace(p, d, 'l', g.z0, g.z1, g.x0, 0, u.y1, g.y1, rStrip, cornerL, wallSign, bd.seed, rng);
  dressTangFace(p, d, 'r', g.z0, g.z1, g.x1, 0, u.y1, g.y1, rStrip, cornerR, wallSign, bd.seed, rng);
  tangCurvedRoof(p, -hw + 0.02, hw - 0.02, g.z1 - 0.1, hd - 0.06, g.y1 - 0.1, g.y1 + 0.36, rStrip, rCol, { double: false, flare: 0.24, cols: 2 });
  tangCurvedRoof(p, rear.x0, rear.x1, rear.z0, rear.z1 + 0.1, rear.y1 - 0.04, s.top - 0.16, rStrip, rCol, { flare: 0.28, cols: 2, cornerL, cornerR });
  for (const px of [-hw + 0.35, -hw * 0.3, hw * 0.3, hw - 0.35]) octCol(p, px, hd - 0.3, u.y1 + 0.08, u.y1 + 2.15, 0.06, TANG_RED);
  p.tile([-hw + 0.16, u.y1 + 2.02, hd - 0.14], [hw - 0.16, u.y1 + 2.02, hd - 0.14], [hw - 0.16, u.y1 + 2.52, rear.z1 + 0.04], [-hw + 0.16, u.y1 + 2.52, rear.z1 + 0.04], 'tangAwning', WHITE, 0.92, 1.06);
  tangSign(p, 0, g.y1 + 0.12, hd - 0.16, Math.min(2.8, bd.w * 0.48), 0.7, signTile);
  tangLantern(d, -hw * 0.55, 2.55, hd - 0.22);
  tangLantern(d, 0, u.y1 + 1.72, hd - 0.28);
  tangLantern(d, hw * 0.55, 2.55, hd - 0.22);
}

const HB_SIGN_END_COLORS = [
  0xff3898, 0x0e8eb8, 0xf0ca28, 0xf2f4f6, 0xc82436, 0x1e8a58, 0x1e2444, 0xf06a24,
];
const HB_SHOP_END_COLORS = [
  0x1d5fb8, 0xd42c38, 0x54284e, 0xf0b828, 0x18182e, 0xf2f6f8,
];
const HB_METAL = 0x7a828a;
const HB_DARK = 0x323840;
const HB_STONE = 0xdad5c9;
/** Tarred roofs, darker than the walls. */
const HB_ROOF = 0x84827c;
const HB_CONC = 0x9aa0a4;
const HB_BANNER_TILES = ['hbBanner0', 'hbBanner1', 'hbBanner2', 'hbBanner3'];

/**
 * Wraps a `Pen` so pure `fittings.js` helpers inherit mirroring, CCW flip and textured atlas UVs.
 * @param {Pen} pen @param {string} uvKey @param {number} tint @param {number} [bright]
 */
function hbFit(pen, uvKey, tint, bright = 1) {
  let color = tint;
  const rect = uvKey in TILES ? tileOf(uvKey) : /** @type {[number, number, number, number]} */ ([0, stripV(uvKey, 0), 0.5, stripV(uvKey, 1)]);
  const [u0, v0, u1, v1] = rect;
  const mapUv = (/** @type {[number, number] | undefined} */ uv) => /** @type {[number, number]} */ ([
    u0 + (uv ? uv[0] : 0.5) * (u1 - u0),
    v0 + (uv ? uv[1] : 0.5) * (v1 - v0),
  ]);
  const shade = (/** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    const k = bright * (0.74 + Math.max(0, ny / len) * 0.22 + Math.max(0, (nz * 0.72 + nx * 0.42) / len) * 0.14);
    return tone(color, k);
  };
  return {
    setColor(/** @type {number} */ c) { color = c; return this; },
    tri(/** @type {string} */ _key, /** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c, /** @type {[number, number]} */ ua = [0.5, 0.5], /** @type {[number, number]} */ ub = [0.5, 0.5], /** @type {[number, number]} */ uc = [0.5, 0.5]) {
      const col = shade(a, b, c);
      pen.face([a, b, c], [col, col, col], [mapUv(ua), mapUv(ub), mapUv(uc)]);
      return this;
    },
    quad(/** @type {string} */ _key, /** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c, /** @type {V3} */ d, /** @type {number[] | undefined} */ uv) {
      const col = shade(a, b, c);
      const q = uv || [0, 0, 1, 1];
      pen.face([a, b, c, d], [col, col, col, col], [mapUv([q[0], q[1]]), mapUv([q[2], q[1]]), mapUv([q[2], q[3]]), mapUv([q[0], q[3]])]);
      return this;
    },
  };
}

/**
 * Draws a tile quad on `side` that stays un-mirrored and upright regardless of `pen.m`.
 * @param {Pen} pen @param {Side} side @param {number} mid @param {number} y0 @param {number} w @param {number} h @param {number} at @param {string} tile @param {number} [tint]
 */
function hbSignQuad(pen, side, mid, y0, w, h, at, tile, tint = WHITE) {
  const [u0, v0, u1, v1] = tileOf(tile);
  const c = tone(tint, 1);
  const pts = pen.rect(side, mid - w / 2, mid + w / 2, at, y0, y0 + h);
  const uv = pen.m < 0
    ? /** @type {[number, number][]} */ ([[u1, v0], [u0, v0], [u0, v1], [u1, v1]])
    : /** @type {[number, number][]} */ ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  pen.face(pts, [c, c, c, c], uv);
}

/** @param {Pen} pen @param {Vol} v @param {string} strip @param {number} tint @param {number} [ch] @param {string} [sides] */
function hbChamferShell(pen, v, strip, tint, ch = 0.22, sides = 'fklr') {
  const c = Math.min(ch, (v.x1 - v.x0) * 0.14, (v.z1 - v.z0) * 0.14);
  const lo = v.y0 < 0.5 ? 0.78 : 0.94;
  const hi = 0.96;
  const hasF = sides.includes('f'), hasK = sides.includes('k'), hasL = sides.includes('l'), hasR = sides.includes('r');
  if (hasF) pen.wall('f', v.x0 + (hasL ? c : 0), v.x1 - (hasR ? c : 0), v.z1, v.y0, v.y1, strip, tint, lo, hi);
  if (hasK) pen.wall('k', v.x0 + (hasL ? c : 0), v.x1 - (hasR ? c : 0), v.z0, v.y0, v.y1, strip, tint, lo, hi);
  if (hasL) pen.wall('l', v.z0 + (hasK ? c : 0), v.z1 - (hasF ? c : 0), v.x0, v.y0, v.y1, strip, tint, lo, hi);
  if (hasR) pen.wall('r', v.z0 + (hasK ? c : 0), v.z1 - (hasF ? c : 0), v.x1, v.y0, v.y1, strip, tint, lo, hi);
  const va = stripV(strip, 0);
  const vb = stripV(strip, Math.min(1, (v.y1 - v.y0) / STRIPS[strip][2]));
  const cLo = tone(tint, lo * 0.92);
  const cHi = tone(tint, hi * 0.96);
  const bevel = (/** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ bx, /** @type {number} */ bz) => {
    pen.face([[ax, v.y0, az], [bx, v.y0, bz], [bx, v.y1, bz], [ax, v.y1, az]], [cLo, cLo, cHi, cHi], [[0, va], [0.06, va], [0.06, vb], [0, vb]]);
  };
  if (hasF && hasL) bevel(v.x0, v.z1 - c, v.x0 + c, v.z1);
  if (hasF && hasR) bevel(v.x1 - c, v.z1, v.x1, v.z1 - c);
  if (hasK && hasR) bevel(v.x1, v.z0 + c, v.x1 - c, v.z0);
  if (hasK && hasL) bevel(v.x0 + c, v.z0, v.x0, v.z0 + c);
}

/**
 * Textured axis-aligned ledge/trim box emitting only visible faces (`fklrtb`), no flat `plain` tile.
 * @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z0 @param {number} z1
 * @param {string} strip @param {number} tint @param {string} [faces]
 */
function hbLedge(pen, x0, x1, y0, y1, z0, z1, strip, tint, faces = 'flrtb') {
  const va = stripV(strip, 0);
  const vb = stripV(strip, Math.min(1, Math.max(0.25, (y1 - y0) / STRIPS[strip][2])));
  const vc = stripV(strip, Math.min(1, Math.max(0.25, (z1 - z0) / STRIPS[strip][2])));
  const uv = (/** @type {number} */ len, /** @type {number} */ v1) => /** @type {[number, number][]} */ ([[0, va], [Math.max(0.08, len / HOME_ATLAS.span), va], [Math.max(0.08, len / HOME_ATLAS.span), v1], [0, v1]]);
  const c = (/** @type {number} */ k) => { const col = tone(tint, k); return [col, col, col, col]; };
  for (const s of faces) {
    if (s === 'f') pen.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c(0.96), uv(x1 - x0, vb));
    else if (s === 'k') pen.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], c(0.84), uv(x1 - x0, vb));
    else if (s === 'r') pen.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], c(0.9), uv(z1 - z0, vb));
    else if (s === 'l') pen.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], c(0.88), uv(z1 - z0, vb));
    else if (s === 't') pen.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], c(1.08), uv(x1 - x0, vc));
    else if (s === 'b') pen.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], c(0.68), uv(x1 - x0, vc));
  }
}

/** @param {Pen} pen @param {number} x @param {number} z @param {number} y0 @param {number} y1 @param {number} r0 @param {number} r1 @param {number} tint @param {string} [strip] */
function hbPost(pen, x, z, y0, y1, r0, r1, tint, strip = 'hanbitStone') {
  const f = hbFit(pen, strip, tint);
  taperedPost(f, 'home', x, y0 + 0.14, z, y1, r0, r1, 10, { capTop: false, capBottom: false });
  taperedPost(hbFit(pen, 'hanbitConcrete', HB_DARK), 'home', x, y0, z, y0 + 0.14, r0 * 1.22, r0 * 1.02, 10, { capTop: false, capBottom: false });
}

/** @param {Pen} pen @param {number} cx @param {number} y0 @param {number} cz @param {number} w @param {number} h @param {number} d @param {string} signTile @param {number} endCol */
function hbRoundSign(pen, cx, y0, cz, w, h, d, signTile, endCol) {
  const cy = y0 + h * 0.5;
  const r = h * 0.5;
  const zMid = cz + d * 0.5;
  const fh = hbFit(pen, 'hanbitMetal', HB_METAL);
  capsulePlate(fh, 'home', cx, cy, zMid, w, h, d, 5, { front: false, back: false, sides: true });
  const glowFit = hbFit(pen, 'hbGlow', endCol, 1.08);
  const sx = Math.max(0.2, w * 0.5 - r);
  const zFace = cz + d + 0.008;
  const endR = r * 0.96;
  for (const sgn of [-1, 1]) {
    const ex = cx + sgn * sx;
    const baseA = sgn > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    for (let i = 0; i < 5; i++) {
      const a0 = baseA + (i / 5) * Math.PI;
      const a1 = baseA + ((i + 1) / 5) * Math.PI;
      glowFit.tri('home', [ex, cy, zFace], [ex + Math.cos(a0) * endR, cy + Math.sin(a0) * endR, zFace], [ex + Math.cos(a1) * endR, cy + Math.sin(a1) * endR, zFace], [0.5, 0.5], [0.8, 0.5], [0.8, 0.8]);
    }
  }
  hbSignQuad(pen, 'f', cx, y0 + h * 0.04, Math.max(0.4, sx * 2 + 0.06), h * 0.92, zFace + 0.004, signTile);
}

/** @param {Pen} pen @param {Pen} fine @param {Side} side @param {number} mid @param {number} y @param {number} at @param {boolean} hoseRight */
function hbAcUnit(pen, fine, side, mid, y, at, hoseRight) {
  const out = side === 'f' || side === 'r' ? 1 : -1;
  if (side === 'f' || side === 'k') {
    const z0 = out > 0 ? at + 0.05 : at - 0.39;
    const z1 = out > 0 ? at + 0.39 : at - 0.05;
    hbLedge(pen, mid - 0.37, mid + 0.37, y + 0.01, y + 0.53, z0, z1, 'hanbitMetal', 0xd6d8d2, 'lrtb');
  } else {
    const x0 = out > 0 ? at + 0.05 : at - 0.39;
    const x1 = out > 0 ? at + 0.39 : at - 0.05;
    hbLedge(pen, x0, x1, y + 0.01, y + 0.53, mid - 0.37, mid + 0.37, 'hanbitMetal', 0xd6d8d2, 'fktb');
  }
  pen.tile(...pen.rect(side, mid - 0.37, mid + 0.37, at + out * 0.394, y + 0.01, y + 0.53), 'hbAc', WHITE);
  const br = hbFit(fine, 'hanbitMetal', HB_DARK);
  for (const off of [-0.26, 0.26]) {
    if (side === 'f' || side === 'k') bentTube(br, 'home', [[mid + off, y - 0.2, at], [mid + off, y - 0.01, at + out * 0.34]], 0.022, 4);
    else bentTube(br, 'home', [[at, y - 0.2, mid + off], [at + out * 0.34, y - 0.01, mid + off]], 0.022, 4);
  }
  const hs = hoseRight ? 0.36 : -0.36;
  const hFit = hbFit(fine, 'hanbitConcrete', 0xc2c4be);
  if (side === 'f' || side === 'k') {
    bentTube(hFit, 'home', [[mid + hs, y + 0.14, at + out * 0.14], [mid + hs * 1.15, y - 0.06, at + out * 0.18], [mid + hs * 1.28, y - 0.44, at + out * 0.08]], 0.026, 5, { capEnd: true });
  } else {
    bentTube(hFit, 'home', [[at + out * 0.14, y + 0.14, mid + hs], [at + out * 0.18, y - 0.06, mid + hs * 1.15], [at + out * 0.08, y - 0.44, mid + hs * 1.28]], 0.026, 5, { capEnd: true });
  }
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} z @param {number} r @param {number} h @param {number} tankColor */
function hbWaterTank(pen, x, y, z, r, h, tankColor) {
  const legH = 0.85;
  const legR = r * 0.72;
  const steel = hbFit(pen, 'hanbitMetal', HB_METAL);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lx = x + Math.cos(a) * legR;
    const lz = z + Math.sin(a) * legR;
    taperedPost(steel, 'home', lx, y, lz, y + legH, 0.055, 0.042, 10);
  }
  const tank = hbFit(pen, 'hanbitTank', tankColor);
  const ty0 = y + legH;
  const ty1 = ty0 + h;
  const rings = [
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * (r * 0.9), ty0, z + Math.sin(a) * (r * 0.9)]);
    }),
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * r, ty0 + 0.14, z + Math.sin(a) * r]);
    }),
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * r, ty1 - 0.18, z + Math.sin(a) * r]);
    }),
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * (r * 0.72), ty1 + 0.14, z + Math.sin(a) * (r * 0.72)]);
    }),
  ];
  loftRings(tank, 'home', rings, { flip: true, capStart: true, capEnd: true });
  taperedPost(hbFit(pen, 'hanbitTank', tankColor, 0.9), 'home', x, ty1 + 0.14, z, ty1 + 0.34, r * 0.24, r * 0.21, 10, { capTop: true });
}

/** @param {Pen} fine @param {number} x @param {number} y @param {number} z */
function hbAntenna(fine, x, y, z) {
  const f = hbFit(fine, 'hanbitMetal', HB_METAL);
  taperedPost(f, 'home', x, y, z, y + 2.35, 0.04, 0.018, 10, { capTop: true });
  for (const [dy, span] of [[1.4, 0.65], [1.85, 0.5], [2.18, 0.34]]) {
    bentTube(f, 'home', [[x - span, y + dy, z], [x + span, y + dy, z]], 0.018, 6);
  }
}

/** @param {Pen} pen @param {number} x @param {number} z @param {number} y0 @param {number} y1 */
function hbGasPipe(pen, x, z, y0, y1) {
  const f = hbFit(pen, 'hanbitMetal', 0xc9b842);
  bentTube(f, 'home', [
    [x, y0, z + 0.06],
    [x, y0 + 1.0, z + 0.06],
    [x + 0.12, y0 + 1.25, z + 0.14],
    [x + 0.12, y0 + 2.9, z + 0.14],
    [x + 0.02, y0 + 3.2, z + 0.08],
    [x + 0.02, y1 - 0.1, z + 0.08],
  ], 0.036, 6, { capEnd: true });
  for (let cy = y0 + 2.2; cy < y1 - 0.4; cy += 4.5) {
    hbLedge(pen, x - 0.02, x + 0.11, cy - 0.03, cy + 0.03, z, z + 0.14, 'hanbitMetal', HB_DARK, 'flrt');
  }
}

/** @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} y @param {string} floorStrip @param {number} wallTint @param {number} [parapetH] */
function hbRoofParapet(pen, x0, x1, z0, z1, y, floorStrip, wallTint, parapetH = 0.72) {
  const fu = Math.max(0.5, (x1 - x0) / HOME_ATLAS.span);
  const fva = stripV(floorStrip, 0);
  const fvb = stripV(floorStrip, Math.min(1, (z1 - z0) / STRIPS[floorStrip][2]));
  const fc = tone(WHITE, 1);
  pen.face([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [fc, fc, fc, fc], [[0, fva], [fu, fva], [fu, fvb], [0, fvb]]);
  const pt = 0.18;
  const yt = y + parapetH;
  hbLedge(pen, x0, x1, y, yt, z1 - pt, z1, 'hanbitConcrete', wallTint, 'fklr');
  hbLedge(pen, x0, x1, y, yt, z0, z0 + pt, 'hanbitConcrete', wallTint, 'fklr');
  hbLedge(pen, x0, x0 + pt, y, yt, z0 + pt, z1 - pt, 'hanbitConcrete', wallTint, 'lr');
  hbLedge(pen, x1 - pt, x1, y, yt, z0 + pt, z1 - pt, 'hanbitConcrete', wallTint, 'lr');
  hbLedge(pen, x0 - 0.03, x1 + 0.03, yt, yt + 0.09, z1 - pt - 0.04, z1 + 0.04, 'hanbitStone', HB_STONE, 'fklrt');
  hbLedge(pen, x0 - 0.03, x1 + 0.03, yt, yt + 0.09, z0 - 0.04, z0 + pt + 0.04, 'hanbitStone', HB_STONE, 'fklrt');
  hbLedge(pen, x0 - 0.04, x0 + pt + 0.04, yt, yt + 0.09, z0 + pt + 0.04, z1 - pt - 0.04, 'hanbitStone', HB_STONE, 'lrt');
  hbLedge(pen, x1 - pt - 0.04, x1 + 0.04, yt, yt + 0.09, z0 + pt + 0.04, z1 - pt - 0.04, 'hanbitStone', HB_STONE, 'lrt');
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} z @param {number} yTop @param {string} bannerTile */
function hbVerticalBanner(pen, x, y, z, yTop, bannerTile) {
  const w = 0.72;
  const br = hbFit(pen, 'hanbitMetal', HB_DARK);
  for (const by of [y + 0.2, yTop - 0.2]) {
    bentTube(br, 'home', [[x - 0.08, by, z], [x + 0.08, by, z + 0.28]], 0.024, 5);
  }
  hbLedge(pen, x + 0.08 - w / 2 - 0.04, x + 0.08 + w / 2 + 0.04, y - 0.04, yTop + 0.04, z + 0.25, z + 0.35, 'hanbitMetal', 0x383e48, 'lrtb');
  hbSignQuad(pen, 'f', x + 0.08, y, w, yTop - y, z + 0.358, bannerTile);
  const uv = tileOf(bannerTile);
  const backC = tone(WHITE, 0.92);
  const bUv = pen.m < 0
    ? /** @type {[number, number][]} */ ([[uv[2], uv[1]], [uv[0], uv[1]], [uv[0], uv[3]], [uv[2], uv[3]]])
    : /** @type {[number, number][]} */ ([[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
  pen.face([[x + 0.08 + w / 2, y, z + 0.242], [x + 0.08 - w / 2, y, z + 0.242], [x + 0.08 - w / 2, yTop, z + 0.242], [x + 0.08 + w / 2, yTop, z + 0.242]], [backC, backC, backC, backC], bUv);
}

/** @param {Pen} pen @param {number} cx @param {number} cz @param {number} y0 @param {number} y1 @param {number} r @param {number} a0 @param {number} a1 @param {number} segs @param {string} strip @param {number} tint */
function hbArcWall(pen, cx, cz, y0, y1, r, a0, a1, segs, strip, tint) {
  const va = stripV(strip, 0);
  const vb = stripV(strip, Math.min(1, (y1 - y0) / STRIPS[strip][2]));
  const c0 = tone(tint, y0 < 0.5 ? 0.78 : 0.95);
  const c1 = tone(tint, 0.98);
  for (let i = 0; i < segs; i++) {
    const t0 = a0 + ((a1 - a0) * i) / segs;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / segs;
    const p0 = /** @type {V3} */ ([cx + Math.cos(t0) * r, y0, cz + Math.sin(t0) * r]);
    const p1 = /** @type {V3} */ ([cx + Math.cos(t1) * r, y0, cz + Math.sin(t1) * r]);
    const p2 = /** @type {V3} */ ([cx + Math.cos(t1) * r, y1, cz + Math.sin(t1) * r]);
    const p3 = /** @type {V3} */ ([cx + Math.cos(t0) * r, y1, cz + Math.sin(t0) * r]);
    const ua = (i / segs) * 0.45;
    const ub = ((i + 1) / segs) * 0.45;
    pen.face([p1, p0, p3, p2], [c0, c0, c1, c1], [[ub, va], [ua, va], [ua, vb], [ub, vb]]);
  }
}

/** @param {Pen} pen @param {number} cx @param {number} cz @param {number} y0 @param {number} y1 @param {number} r @param {number} a0 @param {number} a1 @param {number} segs @param {string} tile */
function hbArcTile(pen, cx, cz, y0, y1, r, a0, a1, segs, tile) {
  const [u0, v0, u1, v1] = tileOf(tile);
  const c = tone(WHITE, 1);
  for (let i = 0; i < segs; i++) {
    const t0 = a0 + ((a1 - a0) * i) / segs;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / segs;
    const p0 = /** @type {V3} */ ([cx + Math.cos(t0) * r, y0, cz + Math.sin(t0) * r]);
    const p1 = /** @type {V3} */ ([cx + Math.cos(t1) * r, y0, cz + Math.sin(t1) * r]);
    const p2 = /** @type {V3} */ ([cx + Math.cos(t1) * r, y1, cz + Math.sin(t1) * r]);
    const p3 = /** @type {V3} */ ([cx + Math.cos(t0) * r, y1, cz + Math.sin(t0) * r]);
    const ua = u0 + ((u1 - u0) * i) / segs;
    const ub = u0 + ((u1 - u0) * (i + 1)) / segs;
    pen.face([p1, p0, p3, p2], [c, c, c, c], [[ub, v0], [ua, v0], [ua, v1], [ub, v1]]);
  }
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {boolean} arched @param {string} tile */
function hbVillaWindow(pen, x, y, z, w, h, arched, tile) {
  hbLedge(pen, x - w * 0.5 - 0.12, x + w * 0.5 + 0.12, y - 0.12, y, z, z + 0.2, 'hanbitStone', HB_STONE, 'flrtb');
  hbLedge(pen, x - w * 0.5 - 0.1, x - w * 0.5, y, y + (arched ? h - w * 0.275 : h), z, z + 0.12, 'hanbitStone', HB_STONE, 'flr');
  hbLedge(pen, x + w * 0.5, x + w * 0.5 + 0.1, y, y + (arched ? h - w * 0.275 : h), z, z + 0.12, 'hanbitStone', HB_STONE, 'flr');
  if (!arched) {
    hbLedge(pen, x - w * 0.5 - 0.11, x + w * 0.5 + 0.11, y + h, y + h + 0.1, z, z + 0.17, 'hanbitStone', HB_STONE, 'flrtb');
    pen.pane('f', x, y, w, h, z, tile);
    return;
  }
  const archR = w * 0.5;
  const archH = archR * 0.55;
  const springY = y + h - archH;
  pen.pane('f', x, y, w, Math.max(0.4, springY - y), z, tile);
  const [u0, v0, u1, v1] = tileOf(tile);
  const vc = (v0 + v1) * 0.5;
  const gCol = tone(WHITE, 1);
  const segs = 8;
  const sF = tone(HB_STONE, 1.0);
  const sOut = tone(HB_STONE, 1.1);
  const sIn = tone(HB_STONE, 0.72);
  const uvS = /** @type {[number, number][]} */ ([[0, stripV('hanbitStone', 0)], [0.2, stripV('hanbitStone', 0)], [0.2, stripV('hanbitStone', 0.4)], [0, stripV('hanbitStone', 0.4)]]);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI;
    const a1 = ((i + 1) / segs) * Math.PI;
    const c0 = Math.cos(a0), sn0 = Math.sin(a0);
    const c1 = Math.cos(a1), sn1 = Math.sin(a1);
    const p0 = /** @type {V3} */ ([x + c0 * archR, springY + sn0 * archH, z + 0.035]);
    const p1 = /** @type {V3} */ ([x + c1 * archR, springY + sn1 * archH, z + 0.035]);
    pen.face([[x, springY, z + 0.035], p0, p1], [gCol, gCol, gCol], [[(u0 + u1) * 0.5, vc], [u0 + (i / segs) * (u1 - u0), v1], [u0 + ((i + 1) / segs) * (u1 - u0), v1]]);
    const rO = archR + 0.12;
    const hO = archH + 0.12;
    const i0 = /** @type {V3} */ ([x + c0 * archR, springY + sn0 * archH, z + 0.13]);
    const i1 = /** @type {V3} */ ([x + c1 * archR, springY + sn1 * archH, z + 0.13]);
    const o0 = /** @type {V3} */ ([x + c0 * rO, springY + sn0 * hO, z + 0.13]);
    const o1 = /** @type {V3} */ ([x + c1 * rO, springY + sn1 * hO, z + 0.13]);
    const ob0 = /** @type {V3} */ ([o0[0], o0[1], z]);
    const ob1 = /** @type {V3} */ ([o1[0], o1[1], z]);
    const ib0 = /** @type {V3} */ ([i0[0], i0[1], z]);
    const ib1 = /** @type {V3} */ ([i1[0], i1[1], z]);
    pen.face([i0, o0, o1, i1], [sF, sF, sF, sF], uvS);
    pen.face([ob0, ob1, o1, o0], [sOut, sOut, sOut, sOut], uvS);
    pen.face([ib1, ib0, i0, i1], [sIn, sIn, sIn, sIn], uvS);
  }
}

/** @param {Pen} pen @param {number} cx @param {number} y @param {number} zWall @param {number} halfW @param {number} proj @param {boolean} withLaundry */
function hbRoundBalcony(pen, cx, y, zWall, halfW, proj, withLaundry) {
  const segs = 6;
  const rail = hbFit(pen, 'hanbitMetal', HB_DARK);
  const pts = Array.from({ length: segs + 1 }, (_, i) => {
    const t = i / segs;
    const a = Math.PI * (1 - t);
    return /** @type {V3} */ ([cx + Math.cos(a) * halfW, y, zWall + Math.sin(a) * proj]);
  });
  const sCol = tone(HB_STONE, 0.96);
  const bCol = tone(HB_STONE, 0.65);
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[i + 1];
    pen.face([[cx, y, zWall], a, b], [sCol, sCol, sCol], [[0, 0], [0.2, 0.1], [0.4, 0.1]]);
    pen.face([[cx, y - 0.16, zWall], b, a], [bCol, bCol, bCol], [[0, 0], [0.4, 0.1], [0.2, 0.1]]);
    pen.face([[a[0], y - 0.16, a[2]], [b[0], y - 0.16, b[2]], [b[0], y, b[2]], [a[0], y, a[2]]], [sCol, sCol, sCol, sCol], [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]]);
    const rc = tone(HB_DARK, 0.94);
    pen.face([[a[0], y + 0.46, a[2]], [b[0], y + 0.46, b[2]], [b[0], y + 0.52, b[2]], [a[0], y + 0.52, a[2]]], [rc, rc, rc, rc], [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]]);
  }
  const topRail = pts.map((p) => /** @type {V3} */ ([p[0], y + 0.96, p[2]]));
  bentTube(rail, 'home', topRail, 0.032, 4, { capStart: true, capEnd: true });
  for (let i = 0; i <= segs; i += 2) {
    taperedPost(rail, 'home', pts[i][0], y, pts[i][2], y + 0.96, 0.022, 0.02, 4);
  }
  if (withLaundry) {
    const lw = Math.min(1.5, halfW * 0.95);
    const lz = zWall + proj * 0.62;
    pen.tile([cx - lw / 2, y + 0.24, lz], [cx + lw / 2, y + 0.24, lz], [cx + lw / 2, y + 0.9, lz], [cx - lw / 2, y + 0.9, lz], 'hbLaundry', WHITE);
    pen.tile([cx + lw / 2, y + 0.24, lz - 0.015], [cx - lw / 2, y + 0.24, lz - 0.015], [cx - lw / 2, y + 0.9, lz - 0.015], [cx + lw / 2, y + 0.9, lz - 0.015], 'hbLaundry', 0xd8d8d8);
  }
}

/** @param {Pen} pen @param {Pen} fine @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} y */
function hbClothesLine(pen, fine, x0, x1, z0, z1, y) {
  const f = hbFit(pen, 'hanbitMetal', HB_METAL);
  taperedPost(f, 'home', x0, y, z0, y + 1.85, 0.04, 0.028, 10, { capTop: true });
  taperedPost(f, 'home', x1, y, z1, y + 1.85, 0.04, 0.028, 10, { capTop: true });
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  bentTube(hbFit(fine, 'hanbitMetal', HB_DARK), 'home', [[x0, y + 1.72, z0], [midX, y + 1.54, midZ], [x1, y + 1.72, z1]], 0.014, 5);
  pen.tile([x0 + 0.25, y + 0.95, z0], [x1 - 0.25, y + 0.95, z1], [x1 - 0.25, y + 1.58, z1], [x0 + 0.25, y + 1.58, z0], 'hbLaundry', WHITE);
  pen.tile([x1 - 0.25, y + 0.95, z1 - 0.02], [x0 + 0.25, y + 0.95, z0 - 0.02], [x0 + 0.25, y + 1.58, z0 - 0.02], [x1 - 0.25, y + 1.58, z1 - 0.02], 'hbLaundry', 0xd8d8d8);
}

/** @param {MeshBuilder} base @param {MeshBuilder} fine @param {Building} bd */
function addHanbitHome(base, fine, bd) {
  const s = homeShape(bd);
  const rng = makeRng(bd.seed ^ 0x4b17);
  const p = new Pen(base, s.m);
  const d = new Pen(fine, s.m);
  p.under = d;
  const [hw, hd] = [bd.w / 2, bd.d / 2];

  if (bd.plinth && bd.plinth > 0.05) {
    hbChamferShell(p, { x0: -hw + 0.1, x1: hw - 0.1, z0: -hd + 0.1, z1: hd - 0.1, y0: -bd.plinth, y1: 0.02 }, 'hanbitConcrete', 0x909498, 0.12);
  }

  if (s.kind === 'sangga') addSangga(p, d, bd, s, rng);
  else addVilla(p, d, bd, s, rng);
}

/** @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} y0 @param {number} y1 @param {number} r @param {string} strip @param {number} tint */
function hbRoundedShell(pen, x0, x1, z0, z1, y0, y1, r, strip, tint) {
  const rad = Math.min(r, (x1 - x0) * 0.25, (z1 - z0) * 0.25);
  pen.wall('f', x0 + rad, x1 - rad, z1, y0, y1, strip, tint, 0.92, 0.98);
  pen.wall('k', x0 + rad, x1 - rad, z0, y0, y1, strip, tint, 0.92, 0.98);
  pen.wall('l', z0 + rad, z1 - rad, x0, y0, y1, strip, tint, 0.92, 0.98);
  pen.wall('r', z0 + rad, z1 - rad, x1, y0, y1, strip, tint, 0.92, 0.98);
  hbArcWall(pen, x1 - rad, z1 - rad, y0, y1, rad, 0, Math.PI * 0.5, 4, strip, tint);
  hbArcWall(pen, x0 + rad, z1 - rad, y0, y1, rad, Math.PI * 0.5, Math.PI, 4, strip, tint);
  hbArcWall(pen, x0 + rad, z0 + rad, y0, y1, rad, Math.PI, Math.PI * 1.5, 4, strip, tint);
  hbArcWall(pen, x1 - rad, z0 + rad, y0, y1, rad, Math.PI * 1.5, Math.PI * 2, 4, strip, tint);
}

/** @param {Pen} pen @param {Pen} fine @param {number} x0 @param {number} x1 @param {number} zBack @param {number} zFront @param {number} y @param {number} floorIdx */
function hbTerraceFurniture(pen, fine, x0, x1, zBack, zFront, y, floorIdx) {
  const rail = hbFit(pen, 'hanbitMetal', HB_DARK);
  const zRail = zFront - 0.08;
  bentTube(rail, 'home', [[x0 + 0.14, y + 0.96, zRail], [x1 - 0.14, y + 0.96, zRail]], 0.028, 5, { capStart: true, capEnd: true });
  bentTube(rail, 'home', [[x0 + 0.14, y + 0.5, zRail], [x1 - 0.14, y + 0.5, zRail]], 0.018, 4, { capStart: true, capEnd: true });
  const posts = Math.max(3, Math.round((x1 - x0) / 2.6));
  for (let i = 0; i <= posts; i++) {
    const px = x0 + 0.14 + ((x1 - x0 - 0.28) * i) / posts;
    taperedPost(rail, 'home', px, y, zRail, y + 0.96, 0.022, 0.02, 5);
  }
  const tbl = hbFit(pen, 'hanbitStone', 0xe2dfd4);
  const leg = hbFit(pen, 'hanbitMetal', HB_DARK);
  const tZ = (zBack + zFront) * 0.5;
  const xs = floorIdx <= 3 && x1 - x0 > 6.8 ? [x0 + (x1 - x0) * 0.34, x0 + (x1 - x0) * 0.68] : [(x0 + x1) * 0.5];
  for (const tx of xs) {
    taperedPost(leg, 'home', tx, y, tZ, y + 0.72, 0.055, 0.036, 6);
    taperedPost(tbl, 'home', tx, y + 0.72, tZ, y + 0.78, 0.36, 0.36, 10, { capTop: true, capBottom: false });
    for (const sgn of [-0.55, 0.55]) {
      taperedPost(leg, 'home', tx + sgn, y, tZ, y + 0.44, 0.13, 0.14, 10, { capTop: true });
    }
  }
  if (floorIdx <= 3) {
    const wireY = y + 2.55;
    const wirePts = Array.from({ length: 5 }, (_, i) => {
      const t = i / 4;
      const sag = 0.28 * Math.sin(t * Math.PI);
      return /** @type {V3} */ ([x0 + 0.2 + (x1 - x0 - 0.4) * t, wireY - sag, zRail]);
    });
    bentTube(hbFit(fine, 'hanbitMetal', HB_DARK), 'home', wirePts, 0.014, 4);
    const bulbFit = hbFit(fine, 'hbGlow', 0xffdf94, 1.15);
    for (let i = 1; i < wirePts.length - 1; i++) {
      const bp = wirePts[i];
      taperedPost(bulbFit, 'home', bp[0], bp[1] - 0.12, bp[2], bp[1] - 0.01, 0.055, 0.02, 6, { capBottom: true });
    }
  }
}

/** @param {Pen} pen @param {number} cx @param {number} cy @param {number} cz */
function hbClinicCross(pen, cx, cy, cz) {
  const br = hbFit(pen, 'hanbitMetal', HB_DARK);
  for (const dy of [-0.28, 0.28]) {
    bentTube(br, 'home', [[cx - 0.22, cy + dy, cz - 0.28], [cx, cy + dy, cz]], 0.026, 4);
  }
  hbLedge(pen, cx - 0.11, cx + 0.23, cy - 0.53, cy + 0.53, cz - 0.04, cz + 0.28, 'hanbitMetal', 0x26322e, 'fklrtb');
  hbLedge(pen, cx - 0.47, cx + 0.59, cy - 0.17, cy + 0.17, cz - 0.04, cz + 0.28, 'hanbitMetal', 0x26322e, 'fklrtb');
  const green = hbFit(pen, 'hbCross', 0xffffff, 1.15);
  const zf = cz + 0.295;
  const r = 0.065;
  bentTube(green, 'home', [[cx + 0.06, cy - 0.44, zf], [cx + 0.06, cy + 0.44, zf]], r, 10, { capStart: true, capEnd: true });
  bentTube(green, 'home', [[cx - 0.38, cy, zf], [cx + 0.5, cy, zf]], r, 10, { capStart: true, capEnd: true });
}

/**
 * A side of the house, which shows wherever the next one does not reach so far: windows, a drain, and on a house of shops its signs.
 * @param {Pen} pen @param {Side} side @param {Vol} v @param {number} F @param {{ next: () => number, chance: (p: number) => boolean }} rng @param {number} seed @param {boolean} shops @param {number} [front] how much of its front end is taken
 */
function hbSide(pen, side, v, F, rng, seed, shops, front = 0) {
  const at = side === 'r' ? v.x1 : v.x0;
  const out = side === 'r' ? 1 : -1;
  const [z0, z1] = [v.z0 + 0.5, v.z1 - 0.5 - front];
  const [first, last] = [Math.ceil((v.y0 + 0.1) / F), Math.floor((v.y1 + 0.2) / F) - 1];
  const board = shops && z1 - z0 > 4.6 && last - first >= 1;
  const strip = shops && v.y1 - v.y0 > 7;
  const room = strip ? z1 - 1.5 : z1;
  const n = room - z0 > 7.4 ? 3 : 2;
  for (let fl = first; fl <= last; fl++) {
    const y = fl * F + (shops ? 1.05 : 0.9);
    if (y + 1.3 > v.y1) break;
    if (board && fl === last) {
      const [mid, w] = [(z0 + room) / 2, Math.min(5.4, room - z0)];
      const tile = HANBIT_FLOOR_TILES[(seed * 7 + (side === 'r' ? 5 : 0)) % HANBIT_FLOOR_TILES.length];
      const [a, b] = out > 0 ? [at, at + 0.2] : [at - 0.2, at];
      hbLedge(pen, a, b, y - 0.08, y + 1.1, mid - w / 2 - 0.08, mid + w / 2 + 0.08, 'hanbitMetal', HB_DARK, 'fktb');
      hbSignQuad(pen, side, mid, y - 0.06, w + 0.12, 1.14, at + out * 0.205, tile);
      continue;
    }
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.14)) continue;
      const mid = z0 + ((room - z0) * (i + 0.5)) / n;
      pen.pane(side, mid, y, 1.35, 1.25, at, rng.chance(0.5) ? (rng.chance(0.7) ? 'hbWinWarm' : 'hbWinCold') : rng.chance(0.5) ? 'hbWinDark0' : 'hbWinDark1');
      const [a, b] = out > 0 ? [at, at + 0.13] : [at - 0.13, at];
      hbLedge(pen, a, b, y - 0.1, y, mid - 0.78, mid + 0.78, 'hanbitStone', HB_STONE, side === 'r' ? 'rt' : 'lt');
    }
  }
  if (strip) {
    const [mid, y0] = [z1 - 0.62, v.y0 + 0.9];
    const top = Math.min(v.y1 - 0.5, y0 + 6.2);
    const [a, b] = out > 0 ? [at, at + 0.17] : [at - 0.17, at];
    hbLedge(pen, a, b, y0 - 0.07, top + 0.07, mid - 0.6, mid + 0.6, 'hanbitMetal', HB_DARK, 'fktb');
    hbSignQuad(pen, side, mid, y0 - 0.05, 1.18, top - y0 + 0.1, at + out * 0.175, HB_BANNER_TILES[(seed + (side === 'r' ? 1 : 2)) % HB_BANNER_TILES.length]);
  }
  const drain = v.z0 + 0.28;
  const [a, b] = out > 0 ? [at + 0.02, at + 0.13] : [at - 0.13, at - 0.02];
  hbLedge(pen, a, b, Math.max(0, v.y0), v.y1, drain - 0.055, drain + 0.055, 'hanbitMetal', HB_METAL, side === 'r' ? 'fkr' : 'fkl');
}

/** @param {Pen} p @param {Pen} d @param {Building} bd @param {import('./homes.js').HomeShape} s @param {Rng} rng */
function addSangga(p, d, bd, s, rng) {
  const F = s.floorH ?? 3.0;
  const V = s.vols;
  const shopIdx = Number((s.shopSign ?? 'hbShop0').replace('hbShop', '')) || 0;
  const shopTile = (bd.seed & 4) ? 'hbShopLit1' : 'hbShopLit0';
  const doorTile = s.design === 'clinic' ? 'hbDoorClinic' : s.design === 'karaoke' ? 'hbDoorKaraoke' : 'hbDoorGlass';

  if (s.design === 'twin') {
    const halves = [
      { g: V.gL, u: V.uL, strip: 'hanbitWhiteTile', tint: 0xe6e4dc, shop: 'hbShop2', shopCol: HB_SHOP_END_COLORS[2], tank: true, seedOff: 0 },
      { g: V.gR, u: V.uR, strip: 'hanbitGreyTile', tint: 0xc2ccd2, shop: 'hbShop1', shopCol: HB_SHOP_END_COLORS[1], tank: false, seedOff: 5 },
    ];
    for (const h of halves) {
      const hw_ = h.u.x1 - h.u.x0;
      const mid = (h.u.x0 + h.u.x1) * 0.5;
      hbChamferShell(p, h.g, 'hanbitStone', 0xd8d6ce, 0.1);
      p.soffit(h.u.x0, h.u.x1, h.g.z1, h.u.z1, F, 0xa2a09a);
      hbPost(p, h.u.x0 + 0.24, h.u.z1 - 0.2, 0, F, 0.16, 0.14, 0xd8d5cd);
      hbPost(p, h.u.x1 - 0.24, h.u.z1 - 0.2, 0, F, 0.16, 0.14, 0xd8d5cd);
      p.pane('f', mid - 0.3, 0.14, Math.max(1.8, hw_ - 1.5), F - 0.56, h.g.z1, h.tank ? 'hbShopLit0' : 'hbShopLit1');
      if (!h.tank) p.pane('f', s.door.x, 0.04, 1.25, 2.3, h.g.z1, 'hbDoorGlass');
      hbRoundSign(p, mid, F - 0.88, h.u.z1 + 0.04, Math.max(2.6, hw_ - 0.4), 0.78, 0.25, h.shop, h.shopCol);
      hbChamferShell(p, h.u, h.strip, h.tint, 0.18);
      const flCount = Math.round(h.u.y1 / F);
      for (let fl = 1; fl < flCount; fl++) {
        const fy = fl * F;
        p.pane('f', mid, fy + 1.1, Math.max(2.0, hw_ - 0.9), 1.32, h.u.z1, rng.chance(0.76) ? 'hbBandLit' : 'hbBandDark');
        const fIdx = (bd.seed + fl * 3 + h.seedOff) % HANBIT_FLOOR_TILES.length;
        hbRoundSign(p, mid, fy + 0.08, h.u.z1 + 0.02, Math.max(2.6, hw_ - 0.6), 0.88, 0.24, HANBIT_FLOOR_TILES[fIdx], HB_SIGN_END_COLORS[fIdx % HB_SIGN_END_COLORS.length]);
        if (fl <= 3) hbAcUnit(p, d, 'f', mid + (h.tank ? -0.9 : 0.9), fy + 2.43, h.u.z1, h.tank);
        p.pane('k', mid, fy + 1.05, Math.max(1.8, hw_ * 0.55), 1.22, h.u.z0, rng.chance(0.5) ? 'hbBandLit' : 'hbBandDark');
      }
      hbRoofParapet(p, h.u.x0, h.u.x1, h.u.z0, h.u.z1, h.u.y1, 'hanbitConcrete', HB_ROOF, 0.62);
      if (h.tank) {
        const sh = { x0: h.u.x0 + 0.3, x1: h.u.x0 + 2.3, z0: h.u.z0 + 0.4, z1: h.u.z0 + 2.6, y0: h.u.y1, y1: h.u.y1 + 2.2 };
        hbChamferShell(p, sh, 'hanbitConcrete', h.tint, 0.14);
        p.pane('f', (sh.x0 + sh.x1) / 2, sh.y0 + 0.08, 0.85, 1.85, sh.z1, 'hbDoorVilla');
        hbWaterTank(p, h.u.x1 - 1.5, h.u.y1 + 0.04, h.u.z0 + 1.9, 0.85, 1.4, s.tankColor ?? 0xe6bc2c);
      } else {
        hbAntenna(d, mid, h.u.y1 + 0.04, h.u.z1 - 1.4);
      }
    }
    hbSide(p, 'l', V.uL, F, rng, bd.seed, true);
    hbSide(p, 'r', V.uR, F, rng, bd.seed, true);
    p.wall('f', V.uL.x1 - 0.1, V.uL.x1 + 0.1, V.uR.z1 + 0.02, 0.1, V.uR.y1, 'hanbitGlassBrick', WHITE, 0.9, 1.0);
    hbGasPipe(d, V.uL.x0 + 0.06, V.uL.z1, 0, V.uL.y1);
    hbVerticalBanner(p, V.uR.x1 - 0.45, F + 0.6, V.uR.z1, Math.min(V.uR.y1 - 0.4, F + 4.4), HB_BANNER_TILES[bd.seed % HB_BANNER_TILES.length]);
    return;
  }

  if (s.design === 'terrace') {
    const g = V.g;
    const f1 = V.f1;
    const w = f1.x1 - f1.x0;
    const stairW = Math.min(1.75, Math.max(1.3, w * 0.17));
    const frontX0 = f1.x0 + stairW + 0.12;
    const frontX1 = f1.x1 - 0.12;
    const frontMid = (frontX0 + frontX1) * 0.5;
    const frontW = frontX1 - frontX0;
    const wallTint = s.wallTint ?? 0xe4e2da;
    hbChamferShell(p, g, 'hanbitStone', 0xd8d6ce, 0.12);
    p.soffit(f1.x0, f1.x1, g.z1, f1.z1, F, 0xa8a69e);
    for (const px of w > 10.2 ? [f1.x0 + 0.28, (f1.x0 + f1.x1) / 2, f1.x1 - 0.28] : [f1.x0 + 0.28, f1.x1 - 0.28]) {
      hbPost(p, px, f1.z1 - 0.22, 0, F, 0.18, 0.15, 0xd8d5cd);
    }
    const doorHalf = 0.72;
    if (s.door.x - doorHalf - frontX0 > 0.7) p.pane('f', (frontX0 + s.door.x - doorHalf) * 0.5, 0.14, s.door.x - doorHalf - frontX0 - 0.12, F - 0.52, g.z1, shopTile);
    if (frontX1 - (s.door.x + doorHalf) > 0.7) p.pane('f', (s.door.x + doorHalf + frontX1) * 0.5, 0.14, frontX1 - s.door.x - doorHalf - 0.12, F - 0.52, g.z1, shopTile);
    p.pane('f', s.door.x, 0.04, 1.35, 2.32, g.z1, doorTile);
    hbRoundSign(p, frontMid, F - 0.88, f1.z1 + 0.04, Math.min(frontW + 0.4, 5.8), 0.78, 0.25, s.shopSign ?? 'hbShop3', HB_SHOP_END_COLORS[3]);
    let prevZ = f1.z1;
    for (let fl = 1; fl < s.floors; fl++) {
      const fv = V[`f${fl}`];
      const fy = fl * F;
      hbChamferShell(p, fv, 'hanbitWhiteTile', wallTint, 0.18);
      p.wall('f', fv.x0 + 0.1, fv.x0 + stairW - 0.06, fv.z1 + 0.04, fy, fv.y1, 'hanbitGlassBrick', WHITE, 0.92, 1.0);
      p.pane('f', frontMid, fy + 1.05, Math.min(frontW - 0.3, 6.0), 1.38, fv.z1, rng.chance(0.78) ? 'hbBandLit' : 'hbBandDark');
      const fIdx = (bd.seed + fl * 3) % HANBIT_FLOOR_TILES.length;
      hbRoundSign(p, frontMid, fy + 0.08, fv.z1 + 0.02, Math.min(frontW - 0.2, 5.6), 0.88, 0.24, HANBIT_FLOOR_TILES[fIdx], HB_SIGN_END_COLORS[fIdx % HB_SIGN_END_COLORS.length]);
      if (fl <= 3) hbAcUnit(p, d, 'f', frontMid + (fl % 2 === 0 ? 1.5 : -1.5), fy + 2.43, fv.z1, fl % 2 === 0);
      p.pane('k', 0, fy + 1.05, Math.min(4.0, w * 0.46), 1.25, fv.z0, rng.chance(0.5) ? 'hbBandLit' : 'hbBandDark');
      if (fl >= 2 && prevZ - fv.z1 > 0.5) {
        const fu = Math.max(0.5, (fv.x1 - fv.x0) / HOME_ATLAS.span);
        const fc = tone(WHITE, 1);
        p.face([[fv.x0, fy, prevZ], [fv.x1, fy, prevZ], [fv.x1, fy, fv.z1], [fv.x0, fy, fv.z1]], [fc, fc, fc, fc], [[0, stripV('hanbitConcrete', 0)], [fu, stripV('hanbitConcrete', 0)], [fu, stripV('hanbitConcrete', 0.6)], [0, stripV('hanbitConcrete', 0.6)]]);
        hbTerraceFurniture(p, d, fv.x0 + 0.12, fv.x1 - 0.12, fv.z1, prevZ, fy, fl);
      }
      prevZ = fv.z1;
    }
    for (let fl = 1; fl < s.floors; fl++) {
      hbSide(p, 'l', V[`f${fl}`], F, rng, bd.seed + fl, false);
      hbSide(p, 'r', V[`f${fl}`], F, rng, bd.seed + fl, false);
    }
    const topV = V[`f${s.floors - 1}`];
    p.wall('f', f1.x0 + 0.1, f1.x0 + stairW - 0.06, f1.z1 + 0.04, 0.1, F, 'hanbitGlassBrick', WHITE, 0.92, 1.0);
    hbGasPipe(d, f1.x0 + 0.06, f1.z1, 0, F * 2);
    hbVerticalBanner(p, f1.x1 - 0.5, F + 0.4, f1.z1, F * 2 - 0.2, HB_BANNER_TILES[bd.seed % HB_BANNER_TILES.length]);
    hbRoofParapet(p, topV.x0, topV.x1, topV.z0, topV.z1, topV.y1, 'hanbitConcrete', HB_ROOF, 0.62);
    hbWaterTank(p, topV.x1 - 1.8, topV.y1 + 0.04, topV.z0 + 1.8, 0.88, 1.4, s.tankColor ?? 0xe6bc2c);
    hbAntenna(d, topV.x0 + 1.2, topV.y1 + 0.04, topV.z1 - 1.1);
    return;
  }

  const g = V.g;
  const u = V.u;
  const wallTint = s.wallTint ?? 0xe4e2da;
  const wallStrip = s.design === 'clinic' ? 'hanbitWhiteTile' : s.design === 'karaoke' ? 'hanbitSanggaDark' : s.design === 'slab' ? 'hanbitGreyTile' : (bd.seed & 2) ? 'hanbitWhiteTile' : 'hanbitGreyTile';
  const w = u.x1 - u.x0;
  const stairW = Math.min(1.85, Math.max(1.35, w * 0.18));
  const stairX0 = u.x0;
  const stairX1 = u.x0 + stairW;
  const frontX0 = stairX1 + 0.1;
  const frontX1 = u.x1 - 0.12;
  const frontMid = (frontX0 + frontX1) / 2;
  const frontW = frontX1 - frontX0;

  hbChamferShell(p, g, s.design === 'clinic' ? 'hanbitWhiteTile' : 'hanbitStone', s.design === 'clinic' ? 0xf0f4f2 : 0xd8d6ce, 0.12);
  p.soffit(u.x0, u.x1, g.z1, u.z1, F, s.design === 'karaoke' ? 0x262834 : 0xa8a69e);

  const postXs = w > 10.2 ? [u.x0 + 0.28, (u.x0 + u.x1) / 2, u.x1 - 0.28] : [u.x0 + 0.28, u.x1 - 0.28];
  for (const px of postXs) hbPost(p, px, u.z1 - 0.22, 0, F, 0.18, 0.15, s.design === 'karaoke' ? 0x424652 : 0xd8d5cd, s.design === 'karaoke' ? 'hanbitMetal' : 'hanbitStone');

  const doorHalf = 0.72;
  if (s.door.x - doorHalf - frontX0 > 0.7) {
    const sw = s.door.x - doorHalf - frontX0;
    p.pane('f', frontX0 + sw * 0.5, 0.14, sw - 0.12, F - 0.52, g.z1, s.design === 'karaoke' ? 'hbKaraokeGlass' : shopTile);
  }
  if (frontX1 - (s.door.x + doorHalf) > 0.7) {
    const sw = frontX1 - (s.door.x + doorHalf);
    p.pane('f', s.door.x + doorHalf + sw * 0.5, 0.14, sw - 0.12, F - 0.52, g.z1, s.design === 'karaoke' ? 'hbKaraokeGlass' : shopTile);
  }
  p.pane('f', s.door.x, 0.04, 1.35, 2.32, g.z1, doorTile);

  hbRoundSign(p, frontMid, F - 0.88, u.z1 + 0.04, Math.min(frontW + 0.4, 5.8), 0.78, 0.26, s.shopSign ?? 'hbShop0', HB_SHOP_END_COLORS[shopIdx % HB_SHOP_END_COLORS.length]);

  if (s.design === 'clinic') {
    hbRoundedShell(p, u.x0, u.x1, u.z0, u.z1, F, u.y1, 0.9, 'hanbitWhiteTile', wallTint);
    hbClinicCross(p, u.x1 - 0.75, F + 2.8, u.z1 + 0.02);
  } else if (s.design === 'corner') {
    hbChamferShell(p, u, wallStrip, wallTint, 0.22, 'kl');
    const rBay = Math.min(2.1, w * 0.24, (u.z1 - u.z0) * 0.24);
    const cx = u.x1 - rBay;
    const cz = u.z1 - rBay;
    p.wall('f', u.x0, cx, u.z1, F, u.y1, wallStrip, wallTint, 0.94, 0.98);
    p.wall('r', u.z0, cz, u.x1, F, u.y1, wallStrip, wallTint, 0.94, 0.98);
    hbArcWall(p, cx, cz, F, u.y1, rBay, 0, Math.PI * 0.5, 6, wallStrip, wallTint);
    for (let fl = 1; fl < s.floors; fl++) {
      const fy = fl * F;
      hbArcTile(p, cx, cz, fy + 1.0, fy + 2.42, rBay + 0.035, 0.06, Math.PI * 0.5 - 0.06, 6, rng.chance(0.75) ? 'hbBandLit' : 'hbBandDark');
      const beltPts = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 6) * Math.PI * 0.5;
        return /** @type {V3} */ ([cx + Math.cos(a) * (rBay + 0.06), fy + 0.92, cz + Math.sin(a) * (rBay + 0.06)]);
      });
      bentTube(hbFit(p, 'hanbitStone', HB_STONE), 'home', beltPts, 0.065, 6, { capStart: true, capEnd: true });
    }
    const cCap = tone(HB_CONC, 1.02);
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 0.5;
      const a1 = ((i + 1) / 6) * Math.PI * 0.5;
      p.face([[cx, u.y1, cz], [cx + Math.cos(a1) * rBay, u.y1, cz + Math.sin(a1) * rBay], [cx + Math.cos(a0) * rBay, u.y1, cz + Math.sin(a0) * rBay]], [cCap, cCap, cCap], [[0.1, 0.1], [0.2, 0.1], [0.15, 0.2]]);
    }
  } else {
    hbChamferShell(p, u, wallStrip, wallTint, 0.22);
  }

  if (s.design === 'slab') {
    for (const fx of [frontX0 - 0.04, frontX1 + 0.04]) {
      hbLedge(p, fx - 0.09, fx + 0.09, F, u.y1, u.z1, u.z1 + 0.28, 'hanbitMetal', HB_DARK, 'flrtb');
    }
  }

  if (s.design === 'karaoke') {
    const [nPink, nCyan] = s.neonColors ?? [0xff3ea8, 0x38ecff];
    const nz = u.z1 + 0.18;
    const xL = frontX0 + 0.12;
    const xR = u.x1 - 0.32;
    const yLo = F + 0.35;
    const yHi = u.y1 - 0.35;
    const rc = 0.65;
    /** @type {V3[]} */
    const neonPts = [];
    for (let i = 0; i <= 3; i++) {
      const a = Math.PI + (i / 3) * Math.PI * 0.5;
      neonPts.push([xL + rc + Math.cos(a) * rc, yLo + rc + Math.sin(a) * rc, nz]);
    }
    for (let i = 0; i <= 3; i++) {
      const a = -Math.PI * 0.5 + (i / 3) * Math.PI * 0.5;
      neonPts.push([xR - rc + Math.cos(a) * rc, yLo + rc + Math.sin(a) * rc, nz]);
    }
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 0.5;
      neonPts.push([xR - rc + Math.cos(a) * rc, yHi - rc + Math.sin(a) * rc, nz]);
    }
    for (let i = 0; i <= 3; i++) {
      const a = Math.PI * 0.5 + (i / 3) * Math.PI * 0.5;
      neonPts.push([xL + rc + Math.cos(a) * rc, yHi - rc + Math.sin(a) * rc, nz]);
    }
    neonPts.push(neonPts[0]);
    bentTube(hbFit(p, 'hbGlow', nPink, 1.15), 'home', neonPts, 0.068, 8);
    bentTube(hbFit(p, 'hbGlow', nCyan, 1.15), 'home', [
      [frontX0 + 0.2, 0.4, u.z1 + 0.14],
      [frontX0 + 0.2, F - 0.12, u.z1 + 0.14],
      [u.x1 - 0.42, F - 0.12, u.z1 + 0.14],
      [u.x1 - 0.42, 0.4, u.z1 + 0.14],
    ], 0.055, 8, { capStart: true, capEnd: true });
  }

  p.wall('f', stairX0 + 0.12, stairX1 - 0.06, u.z1 + 0.05, 0.1, u.y1, 'hanbitGlassBrick', WHITE, 0.92, 1.0);
  hbLedge(p, stairX0, stairX0 + 0.12, 0, u.y1, u.z1, u.z1 + 0.12, 'hanbitMetal', HB_METAL, 'flrt');
  hbLedge(p, stairX1 - 0.06, stairX1 + 0.06, 0, u.y1, u.z1, u.z1 + 0.12, 'hanbitMetal', HB_METAL, 'flrt');

  const signSpan = Math.min(frontW - (s.design === 'corner' || s.design === 'clinic' ? 1.8 : 0.2), s.design === 'slab' ? 6.8 : 6.2);
  const signCx = s.design === 'corner' || s.design === 'clinic' ? frontX0 + signSpan * 0.5 + 0.1 : frontMid;
  for (let fl = 1; fl < s.floors; fl++) {
    const fy = fl * F;
    const bandW = s.design === 'karaoke' ? Math.min(2.2, signSpan * 0.42) : Math.min(signSpan, frontW - 0.3);
    const bandTile = s.design === 'karaoke' ? 'hbKaraokeGlass' : rng.chance(0.76) ? 'hbBandLit' : 'hbBandDark';
    if (s.design !== 'karaoke' || fl % 2 === 1) {
      p.pane('f', signCx, fy + 1.08, bandW, 1.38, u.z1, bandTile);
      hbLedge(d, signCx - bandW * 0.5 - 0.08, signCx + bandW * 0.5 + 0.08, fy + 1.0, fy + 1.08, u.z1, u.z1 + 0.14, 'hanbitMetal', HB_DARK, 'flrtb');
      hbLedge(d, signCx - bandW * 0.5 - 0.08, signCx + bandW * 0.5 + 0.08, fy + 2.46, fy + 2.54, u.z1, u.z1 + 0.14, 'hanbitMetal', HB_DARK, 'flrtb');
    }
    const fIdx = (bd.seed + fl * 3) % HANBIT_FLOOR_TILES.length;
    hbRoundSign(p, signCx, fy + 0.08, u.z1 + 0.02, Math.max(2.6, signSpan), 0.9, 0.25, HANBIT_FLOOR_TILES[fIdx], HB_SIGN_END_COLORS[fIdx % HB_SIGN_END_COLORS.length]);
    if (fl <= 4 && s.design !== 'karaoke') hbAcUnit(p, d, 'f', signCx + (fl % 2 === 0 ? 1 : -1) * Math.min(1.6, bandW * 0.3), fy + 2.43, u.z1, fl % 2 === 0);
  }

  for (let fl = 1; fl < s.floors; fl++) {
    const fy = fl * F;
    p.pane('k', 0, fy + 1.05, Math.min(4.2, w * 0.48), 1.25, u.z0, rng.chance(0.55) ? 'hbBandLit' : 'hbBandDark');
  }

  hbSide(p, 'l', u, F, rng, bd.seed, true, s.design === 'clinic' ? 0.5 : 0);
  hbSide(p, 'r', u, F, rng, bd.seed, true, s.design === 'corner' ? 2.1 : s.design === 'clinic' ? 0.5 : 0);
  hbGasPipe(d, stairX0 + 0.06, u.z1, 0, u.y1);
  hbVerticalBanner(p, u.x1 - 0.55, F + 0.6, u.z1, Math.min(u.y1 - 0.5, F + 4.4), HB_BANNER_TILES[bd.seed % HB_BANNER_TILES.length]);

  hbRoofParapet(p, u.x0, u.x1, u.z0, u.z1, u.y1, 'hanbitConcrete', HB_ROOF, 0.68);
  const sh = { x0: stairX0 + 0.15, x1: stairX0 + 2.45, z0: u.z0 + 0.5, z1: u.z0 + 3.0, y0: u.y1, y1: u.y1 + 2.35 };
  hbChamferShell(p, sh, 'hanbitConcrete', wallTint, 0.16);
  hbLedge(p, sh.x0 - 0.1, sh.x1 + 0.1, sh.y1, sh.y1 + 0.16, sh.z0 - 0.1, sh.z1 + 0.1, 'hanbitConcrete', HB_STONE, 'fklrtb');
  p.pane('f', (sh.x0 + sh.x1) / 2, sh.y0 + 0.08, 0.9, 1.9, sh.z1, 'hbDoorVilla');
  hbWaterTank(p, u.x1 - 1.9, u.y1 + 0.04, u.z0 + 2.1, 0.95, 1.5, s.tankColor ?? 0xe6bc2c);
  hbAntenna(d, u.x1 - 1.2, u.y1 + 0.04, u.z1 - 1.6);
  void bd;
}

/** @param {Pen} p @param {Pen} d @param {Building} bd @param {import('./homes.js').HomeShape} s @param {Rng} rng */
function addVilla(p, d, bd, s, rng) {
  const F = s.floorH ?? 2.8;
  const V = s.vols;
  const core = V.core;
  const brickTint = s.brickTint ?? 0xb85642;
  const arched = s.design === 'arch';
  const winTileOf = () => (rng.next() < 0.55 ? (rng.chance(0.7) ? 'hbWinWarm' : 'hbWinCold') : rng.pick(['hbWinDark0', 'hbWinDark1']));

  const drawPiloti = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {boolean} */ skipLeft) => {
    p.soffit(x0, x1, z0, z1, F, 0xa2a09a);
    const xs = skipLeft ? [x1 - 0.36] : [x0 + 0.36, x1 - 0.36];
    for (const px of xs) {
      hbPost(p, px, z1 - 0.36, 0, F, 0.22, 0.19, 0xd4d0c4);
      hbPost(p, px, z0 + 0.36, 0, F, 0.22, 0.19, 0xd4d0c4);
    }
    if (s.design === 'court') {
      hbPost(p, x0 + 0.36, z1 - 0.36, 0, F, 0.22, 0.19, 0xd4d0c4);
      hbPost(p, x0 + 0.36, z0 + 0.36, 0, F, 0.22, 0.19, 0xd4d0c4);
    }
  };

  hbChamferShell(p, core, 'hanbitStone', 0xd6d2c6, 0.14);
  p.pane('f', s.door.x, 0.05, 1.22, 2.25, core.z1, 'hbDoorVilla');

  if (s.design === 'court') {
    const { uL, uMid, uR } = V;
    drawPiloti(uL.x0, uR.x1, uL.z0, uL.z1, true);
    hbChamferShell(p, uL, 'hanbitBrick', brickTint, 0.18);
    hbChamferShell(p, uR, 'hanbitBrick', brickTint, 0.18);
    hbChamferShell(p, uMid, 'hanbitStone', 0xdcd6c8, 0.1, 'fk');
    p.wall('f', uMid.x0 + 0.15, uMid.x1 - 0.15, uMid.z1 + 0.04, F, uMid.y1, 'hanbitGlassBrick', WHITE, 0.92, 1.0);
    for (let fl = 1; fl < s.floors; fl++) {
      const fy = fl * F;
      for (const wg of [uL, uR]) {
        const ww = wg.x1 - wg.x0;
        hbLedge(p, wg.x0 - 0.06, wg.x1 + 0.06, fy - 0.08, fy + 0.12, wg.z0 - 0.06, wg.z1 + 0.06, 'hanbitStone', HB_STONE, 'fklrtb');
        hbVillaWindow(p, (wg.x0 + wg.x1) / 2, fy + 0.85, wg.z1, Math.min(1.8, ww - 1.1), 1.32, false, winTileOf());
        p.pane('k', (wg.x0 + wg.x1) / 2, fy + 0.9, Math.min(1.5, ww - 1.2), 1.2, wg.z0, rng.chance(0.45) ? 'hbWinWarm' : 'hbWinDark0');
      }
      if (fl >= 2) hbRoundBalcony(p, (uL.x0 + uL.x1) / 2, fy + 0.12, uL.z1, Math.min(1.25, (uL.x1 - uL.x0) * 0.4), 0.56, fl === 2);
    }
    hbSide(p, 'l', uL, F, rng, bd.seed, false);
    hbSide(p, 'r', uR, F, rng, bd.seed, false);
    hbRoofParapet(p, uL.x0, uL.x1, uL.z0, uL.z1, uL.y1, 'hanbitGreenRoof', 0xdcd6c8, 0.6);
    hbRoofParapet(p, uR.x0, uR.x1, uR.z0, uR.z1, uR.y1, 'hanbitGreenRoof', 0xdcd6c8, 0.6);
    hbRoofParapet(p, uMid.x0, uMid.x1, uMid.z0, uMid.z1, uMid.y1, 'hanbitGreenRoof', 0xdcd6c8, 0.6);
    hbWaterTank(p, uR.x1 - 1.4, uR.y1 + 0.04, uR.z0 + 1.8, 0.85, 1.4, s.tankColor ?? 0xe6bc2c);
    hbClothesLine(p, d, uL.x0 + 0.7, uL.x1 - 0.7, uL.z1 - 1.6, uL.z1 - 1.6, uL.y1 + 0.04);
    return;
  }

  if (s.design === 'split') {
    const { uL, uR } = V;
    drawPiloti(uL.x0, uR.x1, uL.z0, uL.z1, false);
    const halves = [
      { v: uL, offset: 0, fls: s.floors, tank: true },
      { v: uR, offset: F * 0.5, fls: Math.max(2, s.floors - 1), tank: false },
    ];
    for (const h of halves) {
      const hv = h.v;
      const hw_ = hv.x1 - hv.x0;
      const mid = (hv.x0 + hv.x1) * 0.5;
      hbChamferShell(p, hv, 'hanbitBrick', brickTint, 0.18);
      for (let fl = 1; fl <= h.fls; fl++) {
        const fy = fl * F + h.offset;
        if (fy >= hv.y1 - 0.6) continue;
        hbLedge(p, hv.x0 - 0.06, hv.x1 + 0.06, fy - 0.08, fy + 0.12, hv.z0 - 0.06, hv.z1 + 0.06, 'hanbitStone', HB_STONE, 'fklrtb');
        if (fy + 2.2 <= hv.y1) {
          hbVillaWindow(p, mid, fy + 0.85, hv.z1, Math.min(2.1, hw_ - 1.6), 1.3, false, winTileOf());
          p.pane('k', mid, fy + 0.9, Math.min(1.6, hw_ - 1.8), 1.2, hv.z0, winTileOf());
          if (fl >= 2 && h.tank) hbRoundBalcony(p, mid, fy + 0.12, hv.z1, Math.min(1.35, hw_ * 0.36), 0.58, fl === 2);
        }
      }
      hbRoofParapet(p, hv.x0, hv.x1, hv.z0, hv.z1, hv.y1, 'hanbitGreenRoof', 0xdcd6c8, 0.6);
      if (h.tank) {
        const sh = { x0: core.x0, x1: core.x1, z0: core.z0, z1: core.z1, y0: hv.y1, y1: hv.y1 + 2.15 };
        hbChamferShell(p, sh, 'hanbitBrick', brickTint, 0.14);
        p.pane('f', (sh.x0 + sh.x1) / 2, sh.y0 + 0.06, 0.9, 1.85, sh.z1, 'hbDoorVilla');
        hbWaterTank(p, hv.x1 - 1.4, hv.y1 + 0.04, hv.z0 + 1.8, 0.85, 1.4, s.tankColor ?? 0xe6bc2c);
      } else {
        hbClothesLine(p, d, hv.x0 + 0.8, hv.x1 - 0.8, hv.z1 - 1.8, hv.z1 - 1.8, hv.y1 + 0.04);
      }
    }
    hbSide(p, 'l', uL, F, rng, bd.seed, false);
    hbSide(p, 'r', uR, F, rng, bd.seed, false);
    p.pane('f', (core.x0 + core.x1) / 2, F + 0.4, 0.9, Math.max(2.0, uL.y1 - F - 1.0), uL.z1, 'hbStairLit');
    return;
  }

  const u = V.u;
  const w = u.x1 - u.x0;
  drawPiloti(u.x0, u.x1, u.z0, u.z1, false);
  hbChamferShell(p, u, 'hanbitBrick', brickTint, 0.2);

  if (s.design === 'bay') {
    const rad = Math.min(1.8, w * 0.19);
    const rBay = Math.min(0.85, rad);
    const tx = u.x1 - rad - 0.05;
    const tz = u.z1 - 0.35;
    const bayH = u.y1 + 0.85;
    hbArcWall(p, tx, tz, F, bayH, rBay, 0, Math.PI, 10, 'hanbitBrick', brickTint);
    for (let fl = 1; fl < s.floors; fl++) {
      const fy = fl * F;
      hbArcTile(p, tx, tz, fy + 0.85, fy + 2.2, rBay + 0.035, 0.12, Math.PI - 0.12, 10, winTileOf());
      const beltPts = Array.from({ length: 11 }, (_, i) => {
        const a = (i / 10) * Math.PI;
        return /** @type {V3} */ ([tx + Math.cos(a) * (rBay + 0.06), fy + 0.78, tz + Math.sin(a) * (rBay + 0.06)]);
      });
      bentTube(hbFit(p, 'hanbitStone', HB_STONE), 'home', beltPts, 0.06, 5, { capStart: true, capEnd: true });
    }
    const rRoof = rBay + 0.08;
    const capC = tone(0x2e8258, 1.05);
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI;
      const a1 = ((i + 1) / 10) * Math.PI;
      p.face([[tx, bayH + 0.75, tz], [tx + Math.cos(a1) * rRoof, bayH, tz + Math.sin(a1) * rRoof], [tx + Math.cos(a0) * rRoof, bayH, tz + Math.sin(a0) * rRoof]], [capC, capC, capC], [[0.2, 0.2], [0.4, 0.1], [0.1, 0.1]]);
    }
  }

  for (let fl = 1; fl < s.floors; fl++) {
    const fy = fl * F;
    hbLedge(p, u.x0 - 0.07, u.x1 + 0.07, fy - 0.09, fy + 0.13, u.z0 - 0.07, u.z1 + 0.07, 'hanbitStone', HB_STONE, 'fklrtb');
    const cols = w > 10.6 ? 3 : 2;
    for (let i = 0; i < cols; i++) {
      const wx = u.x0 + ((i + 0.5) * w) / cols;
      if (s.design === 'bay' && wx > u.x1 - 2.6) continue;
      hbVillaWindow(p, wx, fy + 0.85, u.z1, 1.5, 1.35, arched, winTileOf());
      p.pane('k', wx, fy + 0.9, 1.35, 1.25, u.z0, rng.chance(0.45) ? 'hbWinWarm' : 'hbWinDark0');
    }
    if (s.design === 'balcony' && fl >= 1) {
      hbRoundBalcony(p, (u.x0 + u.x1) / 2, fy + 0.12, u.z1, Math.min(w * 0.45, 5.2), 0.56, fl === 2);
    } else if (fl >= 2 && s.design !== 'bay') {
      hbRoundBalcony(p, (u.x0 + u.x1) / 2 + (fl % 2 === 0 ? -1.4 : 1.4), fy + 0.12, u.z1, 1.45, 0.65, fl === 2);
    }
  }

  hbSide(p, 'l', u, F, rng, bd.seed, false);
  hbSide(p, 'r', u, F, rng, bd.seed, false);
  p.pane('f', (core.x0 + core.x1) / 2, F + 0.4, 0.95, Math.max(2.2, u.y1 - F - 1.1), u.z1, 'hbStairLit');
  hbRoofParapet(p, u.x0, u.x1, u.z0, u.z1, u.y1, 'hanbitGreenRoof', 0xdcd6c8, 0.62);
  const sh = { x0: core.x0, x1: core.x1, z0: core.z0, z1: core.z1, y0: u.y1, y1: u.y1 + 2.25 };
  hbChamferShell(p, sh, 'hanbitBrick', brickTint, 0.16);
  if (s.design === 'gable') {
    const gMid = (sh.x0 + sh.x1) / 2;
    const gOver = 0.35;
    const gTop = sh.y1 + 1.55;
    const rc = tone(0x3a4856, 1.04);
    p.face([[sh.x0 - gOver, sh.y1 - 0.1, sh.z1 + gOver], [gMid, gTop, sh.z1 + gOver], [gMid, gTop, sh.z0 - gOver], [sh.x0 - gOver, sh.y1 - 0.1, sh.z0 - gOver]], [rc, rc, rc, rc], [[0, stripV('hanbitMetal', 0)], [0.4, stripV('hanbitMetal', 0)], [0.4, stripV('hanbitMetal', 1)], [0, stripV('hanbitMetal', 1)]]);
    p.face([[gMid, gTop, sh.z1 + gOver], [sh.x1 + gOver, sh.y1 - 0.1, sh.z1 + gOver], [sh.x1 + gOver, sh.y1 - 0.1, sh.z0 - gOver], [gMid, gTop, sh.z0 - gOver]], [rc, rc, rc, rc], [[0, stripV('hanbitMetal', 0)], [0.4, stripV('hanbitMetal', 0)], [0.4, stripV('hanbitMetal', 1)], [0, stripV('hanbitMetal', 1)]]);
    p.face([[sh.x0, sh.y1, sh.z1], [sh.x1, sh.y1, sh.z1], [gMid, gTop, sh.z1]], [tone(brickTint, 0.96), tone(brickTint, 0.96), tone(brickTint, 1.04)], [[0, 0], [0.4, 0], [0.2, 0.4]]);
    p.face([[sh.x1, sh.y1, sh.z0], [sh.x0, sh.y1, sh.z0], [gMid, gTop, sh.z0]], [tone(brickTint, 0.9), tone(brickTint, 0.9), tone(brickTint, 1.0)], [[0, 0], [0.4, 0], [0.2, 0.4]]);
    bentTube(hbFit(p, 'hanbitMetal', HB_DARK), 'home', [[gMid, gTop + 0.05, sh.z0 - gOver], [gMid, gTop + 0.05, sh.z1 + gOver]], 0.07, 6, { capStart: true, capEnd: true });
  } else {
    hbLedge(p, sh.x0 - 0.1, sh.x1 + 0.1, sh.y1, sh.y1 + 0.16, sh.z0 - 0.1, sh.z1 + 0.1, 'hanbitConcrete', HB_STONE, 'fklrtb');
  }
  p.pane('f', (sh.x0 + sh.x1) / 2, sh.y0 + 0.06, 0.9, 1.85, sh.z1, 'hbDoorVilla');
  hbWaterTank(p, u.x1 - 1.8, u.y1 + 0.04, u.z0 + 2.0, 0.9, 1.45, s.tankColor ?? 0xe6bc2c);
  hbClothesLine(p, d, u.x0 + 1.2, u.x1 - 3.6, u.z1 - 1.8, u.z1 - 1.8, u.y1 + 0.04);
  void bd;
}

const HM_TIMBER = 0x5c4636;
const HM_DARK_WOOD = 0x3b2d22;
const HM_PLASTER = 0xf2eee4;
const HM_DARK_PLASTER = 0x4b4e54;
const HM_TILE = 0x424852;
const HM_IRON = 0x2a2c30;
const HM_BAMBOO = 0x8f7248;
const HM_BRICK = 0xa86452;

/**
 * Wraps a `Pen` so `fittings.js` helpers emit HANAMACHI atlas UVs with mirroring and shading.
 * @param {Pen} pen @param {string} uvKey @param {number} tint @param {number} [bright]
 */
function hmFit(pen, uvKey, tint, bright = 1) {
  let color = tint;
  const rect = uvKey in TILES ? tileOf(uvKey) : /** @type {[number, number, number, number]} */ ([0, stripV(uvKey, 0), 0.5, stripV(uvKey, 1)]);
  const [u0, v0, u1, v1] = rect;
  const mapUv = (/** @type {[number, number] | undefined} */ uv) => /** @type {[number, number]} */ ([
    u0 + (uv ? uv[0] : 0.5) * (u1 - u0),
    v0 + (uv ? uv[1] : 0.5) * (v1 - v0),
  ]);
  const shade = (/** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    const k = bright * (0.72 + Math.max(0, ny / len) * 0.24 + Math.max(0, (nz * 0.65 + nx * 0.35) / len) * 0.14);
    return tone(color, k);
  };
  return {
    setColor(/** @type {number} */ c) { color = c; return this; },
    tri(/** @type {string} */ _key, /** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c, /** @type {[number, number]} */ ua = [0.5, 0.5], /** @type {[number, number]} */ ub = [0.5, 0.5], /** @type {[number, number]} */ uc = [0.5, 0.5]) {
      const col = shade(a, b, c);
      pen.face([a, b, c], [col, col, col], [mapUv(ua), mapUv(ub), mapUv(uc)]);
      return this;
    },
    quad(/** @type {string} */ _key, /** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c, /** @type {V3} */ d, /** @type {number[] | undefined} */ uv) {
      const col = shade(a, b, c);
      const q = uv || [0, 0, 1, 1];
      pen.face([a, b, c, d], [col, col, col, col], [mapUv([q[0], q[1]]), mapUv([q[2], q[1]]), mapUv([q[2], q[3]]), mapUv([q[0], q[3]])]);
      return this;
    },
  };
}

/** @param {Pen} pen @param {Side} side @param {number} mid @param {number} y0 @param {number} w @param {number} h @param {number} at @param {string} tile @param {number} [tint] */
function hmSignQuad(pen, side, mid, y0, w, h, at, tile, tint = WHITE) {
  const [u0, v0, u1, v1] = tileOf(tile);
  const c = tone(tint, 1);
  const pts = pen.rect(side, mid - w / 2, mid + w / 2, at, y0, y0 + h);
  const uv = pen.m < 0
    ? /** @type {[number, number][]} */ ([[u1, v0], [u0, v0], [u0, v1], [u1, v1]])
    : /** @type {[number, number][]} */ ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  pen.face(pts, [c, c, c, c], uv);
}

/** @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z0 @param {number} z1 @param {string} strip @param {number} tint @param {string} [faces] */
function hmBox(pen, x0, x1, y0, y1, z0, z1, strip, tint, faces = 'fklrtb') {
  const va = stripV(strip, 0);
  const vb = stripV(strip, Math.min(1, Math.max(0.22, (y1 - y0) / STRIPS[strip][2])));
  const vc = stripV(strip, Math.min(1, Math.max(0.22, (z1 - z0) / STRIPS[strip][2])));
  const uv = (/** @type {number} */ len, /** @type {number} */ v1) => /** @type {[number, number][]} */ ([[0, va], [Math.max(0.08, len / HOME_ATLAS.span), va], [Math.max(0.08, len / HOME_ATLAS.span), v1], [0, v1]]);
  const c = (/** @type {number} */ k) => { const col = tone(tint, k); return [col, col, col, col]; };
  for (const s of faces) {
    if (s === 'f') pen.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c(0.95), uv(x1 - x0, vb));
    else if (s === 'k') pen.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], c(0.84), uv(x1 - x0, vb));
    else if (s === 'r') pen.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], c(0.88), uv(z1 - z0, vb));
    else if (s === 'l') pen.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], c(0.88), uv(z1 - z0, vb));
    else if (s === 't') pen.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], c(1.06), uv(x1 - x0, vc));
    else if (s === 'b') pen.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], c(0.64), uv(x1 - x0, vc));
  }
}

/** @param {Pen} pen @param {Vol} v @param {string} strip @param {number} tint @param {number} [ch] @param {string} [sides] @param {number} [y0] @param {number} [y1] */
function hmChamferShell(pen, v, strip, tint, ch = 0.14, sides = 'fklr', y0 = v.y0, y1 = v.y1) {
  if (y1 - y0 < 0.02) return;
  const c = Math.min(ch, (v.x1 - v.x0) * 0.12, (v.z1 - v.z0) * 0.12);
  const lo = y0 < 0.5 ? 0.78 : 0.94;
  const hi = 0.98;
  const hasF = sides.includes('f'), hasK = sides.includes('k'), hasL = sides.includes('l'), hasR = sides.includes('r');
  if (hasF) pen.wall('f', v.x0 + (hasL ? c : 0), v.x1 - (hasR ? c : 0), v.z1, y0, y1, strip, tint, lo, hi);
  if (hasK) pen.wall('k', v.x0 + (hasL ? c : 0), v.x1 - (hasR ? c : 0), v.z0, y0, y1, strip, tint, lo, hi);
  if (hasL) pen.wall('l', v.z0 + (hasK ? c : 0), v.z1 - (hasF ? c : 0), v.x0, y0, y1, strip, tint, lo, hi);
  if (hasR) pen.wall('r', v.z0 + (hasK ? c : 0), v.z1 - (hasF ? c : 0), v.x1, y0, y1, strip, tint, lo, hi);
  const va = stripV(strip, 0);
  const vb = stripV(strip, Math.min(1, (y1 - y0) / STRIPS[strip][2]));
  const cLo = tone(tint, lo * 0.92);
  const cHi = tone(tint, hi * 0.95);
  const bevel = (/** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ bx, /** @type {number} */ bz) => {
    pen.face([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [cLo, cLo, cHi, cHi], [[0, va], [0.06, va], [0.06, vb], [0, vb]]);
  };
  if (hasF && hasL) bevel(v.x0, v.z1 - c, v.x0 + c, v.z1);
  if (hasF && hasR) bevel(v.x1 - c, v.z1, v.x1, v.z1 - c);
  if (hasK && hasR) bevel(v.x1, v.z0 + c, v.x1 - c, v.z0);
  if (hasK && hasL) bevel(v.x0 + c, v.z0, v.x0, v.z0 + c);
}

/** @param {Pen} pen @param {number} x @param {number} z @param {number} y0 @param {number} y1 @param {number} r0 @param {number} r1 @param {number} [tint] @param {number} [sides] */
function hmPost(pen, x, z, y0, y1, r0, r1, tint = HM_DARK_WOOD, sides = 10) {
  taperedPost(hmFit(pen, 'hmTimber', tint), 'home', x, y0, z, y1, r0, r1, sides, { capTop: false, capBottom: false });
}

/**
 * Row of 10-sided round ceramic end tiles (`nokimaru-gawara`) protruding along an eave.
 * @param {Pen} pen @param {number} a0 @param {number} a1 @param {number} y @param {number} edge @param {1 | -1} dir @param {'x' | 'z'} along @param {number} step
 */
function hmRoundTileRow(pen, a0, a1, y, edge, dir, along, step) {
  const fit = hmFit(pen, 'hmTile', 0x626a74);
  const span = a1 - a0;
  if (span < 0.6) return;
  const count = Math.max(2, Math.round(span / step));
  const r = 0.068;
  const len = 0.1;
  for (let i = 0; i <= count; i++) {
    const a = a0 + 0.22 + ((span - 0.44) * i) / count;
    if (along === 'x') {
      bentTube(fit, 'home', [[a, y, edge], [a, y - 0.015, edge + dir * len]], r, 10, { capStart: false, capEnd: true });
    } else {
      bentTube(fit, 'home', [[edge, y, a], [edge + dir * len, y - 0.015, a]], r, 10, { capStart: false, capEnd: true });
    }
  }
}

/**
 * Heavy curved ridge beam with upturned ends (`onigawara` caps) along `x` or `z`.
 * @param {Pen} pen @param {number} a0 @param {number} a1 @param {number} y @param {number} crossAt @param {'x' | 'z'} axis @param {number} [r] @param {number} [lift] @param {number} [tint]
 */
function hmUpturnedRidge(pen, a0, a1, y, crossAt, axis, r = 0.14, lift = 0.28, tint = 0x3b4048) {
  const fit = hmFit(pen, 'hmTile', tint, 0.96);
  const segs = 4;
  /** @type {V3[]} */
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const u = (t - 0.5) * 2;
    const a = a0 + (a1 - a0) * t;
    const dy = lift * Math.pow(Math.abs(u), 2.8);
    pts.push(axis === 'x' ? [a, y + dy, crossAt] : [crossAt, y + dy, a]);
  }
  bentTube(fit, 'home', pts, [r * 1.15, r * 0.96, r * 0.92, r * 0.96, r * 1.15], 10, { capStart: true, capEnd: true });
  for (const e of [0, pts.length - 1]) {
    const ep = pts[e];
    hmBox(pen, ep[0] - (axis === 'x' ? 0.08 : 0.18), ep[0] + (axis === 'x' ? 0.08 : 0.18), ep[1] - 0.12, ep[1] + 0.26, ep[2] - (axis === 'x' ? 0.18 : 0.08), ep[2] + (axis === 'x' ? 0.18 : 0.08), 'hmDarkPlaster', 0x565b64);
  }
}

/**
 * Curved tiled gable roof made of 3 slope facets per side, thick closed eave fascia, dark timber soffit,
 * gable tympanum walls, round end-tiles, and upturned ridge beam.
 * @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1
 * @param {number} yEave @param {number} yRidge @param {object} [o]
 * @param {'x' | 'z'} [o.axis]
 * @param {number} [o.eaveStep]
 * @param {number} [o.ridgeLift]
 * @param {string} [o.gableStrip]
 * @param {number} [o.gableTint]
 * @param {number} [o.tileTint]
 * @param {boolean} [o.whiteBand]
 * @param {boolean} [o.roundTiles]
 * @param {boolean} [o.bothRound]
 * @param {number} [o.curve]
 */
function hmCurvedRoof(pen, x0, x1, z0, z1, yEave, yRidge, o = {}) {
  const {
    axis = 'x',
    eaveStep = 1.05,
    ridgeLift = 0.28,
    gableStrip = 'hmDarkPlaster',
    gableTint = 0x5e5a54,
    tileTint = 0xffffff,
    whiteBand = false,
    roundTiles = true,
    bothRound = false,
    curve = 0.42,
  } = o;
  const xAlong = axis === 'x';
  const [a0, a1, c0, c1] = xAlong ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
  const cm = (c0 + c1) * 0.5;
  const halfC = (c1 - c0) * 0.5;
  const rise = yRidge - yEave;
  const P = (/** @type {number} */ a, /** @type {number} */ y, /** @type {number} */ c) => /** @type {V3} */ (xAlong ? [a, y, c] : [c, y, a]);
  const curveY = (/** @type {number} */ t) => yEave + rise * ((1 - curve) * t + curve * t * t);
  const thick = 0.14;
  const uSpan = Math.max(0.4, (a1 - a0) / HOME_ATLAS.span);

  for (const sgn of [1, -1]) {
    const cEdge = sgn > 0 ? c1 : c0;
    const flip = (sgn < 0) !== !xAlong;
    for (let k = 0; k < 3; k++) {
      const t0 = k / 3;
      const t1 = (k + 1) / 3;
      const ca = cEdge + (cm - cEdge) * t0;
      const cb = cEdge + (cm - cEdge) * t1;
      const ya = curveY(t0);
      const yb = curveY(t1);
      const colA = tone(tileTint, 0.8 + t0 * 0.22);
      const colB = tone(tileTint, 0.8 + t1 * 0.22);
      const va = stripV('hmTile', t0 * 0.9);
      const vb = stripV('hmTile', t1 * 0.9);
      pen.face([P(a0, ya, ca), P(a1, ya, ca), P(a1, yb, cb), P(a0, yb, cb)], [colA, colA, colB, colB], [[0, va], [uSpan, va], [uSpan, vb], [0, vb]], flip);
      const uCol = tone(HM_DARK_WOOD, 0.56 + t0 * 0.08);
      pen.face([P(a1, ya - thick, ca), P(a0, ya - thick, ca), P(a0, yb - thick, cb), P(a1, yb - thick, cb)], [uCol, uCol, uCol, uCol], [[uSpan, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0.4)], [uSpan, stripV('hmTimber', 0.4)]], flip);
    }
    const fCol = tone(HM_DARK_WOOD, 0.82);
    pen.face([P(a0, yEave - thick, cEdge), P(a1, yEave - thick, cEdge), P(a1, yEave, cEdge), P(a0, yEave, cEdge)], [fCol, fCol, fCol, fCol], [[0, stripV('hmTimber', 0)], [uSpan, stripV('hmTimber', 0)], [uSpan, stripV('hmTimber', 0.25)], [0, stripV('hmTimber', 0.25)]], flip);
    for (const end of [-1, 1]) {
      const a = end > 0 ? a1 : a0;
      const eFlip = (end < 0) !== flip;
      for (let k = 0; k < 3; k++) {
        const t0 = k / 3;
        const t1 = (k + 1) / 3;
        const ca = cEdge + (cm - cEdge) * t0;
        const cb = cEdge + (cm - cEdge) * t1;
        const ya = curveY(t0);
        const yb = curveY(t1);
        pen.face([P(a, ya - thick, ca), P(a, yb - thick, cb), P(a, yb, cb), P(a, ya, ca)], [fCol, fCol, fCol, fCol], [[0, stripV('hmTimber', 0)], [0.3, stripV('hmTimber', 0)], [0.3, stripV('hmTimber', 0.2)], [0, stripV('hmTimber', 0.2)]], eFlip);
      }
    }
  }

  for (const end of [-1, 1]) {
    const a = end > 0 ? a1 : a0;
    const insetA = a - end * 0.22;
    const gCol = tone(gableTint, 0.94);
    const gHi = tone(gableTint, 0.82);
    const gFlip = (end < 0) !== !xAlong;
    for (const sgn of [1, -1]) {
      const cEdge = sgn > 0 ? c1 - 0.16 : c0 + 0.16;
      const pts = /** @type {V3[]} */ ([
        P(insetA, yEave - thick, cEdge),
        P(insetA, yEave - thick, cm),
        P(insetA, curveY(0.33) - thick, cEdge + (cm - cEdge) * 0.33),
      ]);
      const p1 = /** @type {V3[]} */ ([
        P(insetA, yEave - thick, cm),
        P(insetA, curveY(0.67) - thick, cEdge + (cm - cEdge) * 0.67),
        P(insetA, curveY(0.33) - thick, cEdge + (cm - cEdge) * 0.33),
      ]);
      const p2 = /** @type {V3[]} */ ([
        P(insetA, yEave - thick, cm),
        P(insetA, yRidge - thick, cm),
        P(insetA, curveY(0.67) - thick, cEdge + (cm - cEdge) * 0.67),
      ]);
      const f = (sgn < 0) !== gFlip;
      const va = stripV(gableStrip, 0);
      const vb = stripV(gableStrip, 0.6);
      pen.face(pts, [gCol, gCol, gHi], [[0, va], [0.3, va], [0.15, vb]], f);
      pen.face(p1, [gCol, gHi, gHi], [[0, va], [0.3, vb], [0.15, vb]], f);
      pen.face(p2, [gCol, gHi, gHi], [[0, va], [0.2, vb], [0.1, vb]], f);
    }
  }

  if (whiteBand) {
    hmBox(pen, xAlong ? a0 + 0.08 : cm - 0.16, xAlong ? a1 - 0.08 : cm + 0.16, yRidge - 0.08, yRidge + 0.12, xAlong ? cm - 0.16 : a0 + 0.08, xAlong ? cm + 0.16 : a1 - 0.08, 'hmPlaster', HM_PLASTER, 'fklr');
  }
  hmUpturnedRidge(pen, a0 - 0.08, a1 + 0.08, yRidge + (whiteBand ? 0.16 : 0.08), cm, axis, 0.13, ridgeLift);
  if (roundTiles) {
    hmRoundTileRow(pen, a0, a1, yEave - 0.02, c1, 1, axis, eaveStep);
    if (bothRound || !xAlong) hmRoundTileRow(pen, a0, a1, yEave - 0.02, c0, -1, axis, eaveStep);
  }
  void halfC;
}

/**
 * Curved bamboo fender (`inuyarai`) bending smoothly out from the recessed wall foot.
 * @param {Pen} pen @param {Side} side @param {number} a0 @param {number} a1 @param {number} wallAt @param {number} out @param {number} h
 */
function hmInuyarai(pen, side, a0, a1, wallAt, out, h = 1.08) {
  if (a1 - a0 < 0.5) return;
  const dir = side === 'f' || side === 'r' ? 1 : -1;
  const segs = 4;
  const [u0, v0, u1, v1] = tileOf('hmInuyarai');
  const uRep = Math.min(u1, u0 + (u1 - u0));
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const o0 = out * (1 - t0 * t0);
    const o1 = out * (1 - t1 * t1);
    const y0 = 0.04 + h * t0;
    const y1 = 0.04 + h * t1;
    const c0 = tone(WHITE, 0.72 + t0 * 0.24);
    const c1 = tone(WHITE, 0.72 + t1 * 0.24);
    const va = v0 + (v1 - v0) * t0;
    const vb = v0 + (v1 - v0) * t1;
    if (side === 'f') pen.face([[a0, y0, wallAt + dir * o0], [a1, y0, wallAt + dir * o0], [a1, y1, wallAt + dir * o1], [a0, y1, wallAt + dir * o1]], [c0, c0, c1, c1], [[u0, va], [uRep, va], [uRep, vb], [u0, vb]]);
    else if (side === 'k') pen.face([[a1, y0, wallAt + dir * o0], [a0, y0, wallAt + dir * o0], [a0, y1, wallAt + dir * o1], [a1, y1, wallAt + dir * o1]], [c0, c0, c1, c1], [[u0, va], [uRep, va], [uRep, vb], [u0, vb]]);
    else if (side === 'r') pen.face([[wallAt + dir * o0, y0, a1], [wallAt + dir * o0, y0, a0], [wallAt + dir * o1, y1, a0], [wallAt + dir * o1, y1, a1]], [c0, c0, c1, c1], [[u0, va], [uRep, va], [uRep, vb], [u0, vb]]);
    else pen.face([[wallAt + dir * o0, y0, a0], [wallAt + dir * o0, y0, a1], [wallAt + dir * o1, y1, a1], [wallAt + dir * o1, y1, a0]], [c0, c0, c1, c1], [[u0, va], [uRep, va], [uRep, vb], [u0, vb]]);
  }
  const railFit = hmFit(pen, 'hmTimber', HM_BAMBOO);
  if (side === 'f' || side === 'k') {
    bentTube(railFit, 'home', [[a0, 0.06, wallAt + dir * out], [a1, 0.06, wallAt + dir * out]], 0.032, 10, { capStart: true, capEnd: true });
    for (const end of [a0, a1]) bentTube(railFit, 'home', [[end, 0.06, wallAt + dir * out], [end, h * 0.55 + 0.04, wallAt + dir * out * 0.72], [end, h + 0.04, wallAt]], 0.025, 10);
  } else {
    bentTube(railFit, 'home', [[wallAt + dir * out, 0.06, a0], [wallAt + dir * out, 0.06, a1]], 0.032, 10, { capStart: true, capEnd: true });
    for (const end of [a0, a1]) bentTube(railFit, 'home', [[wallAt + dir * out, 0.06, end], [wallAt + dir * out * 0.72, h * 0.55 + 0.04, end], [wallAt, h + 0.04, end]], 0.025, 10);
  }
}

/** @param {Pen} pen @param {Side} side @param {number} mid @param {number} yTop @param {number} w @param {number} h @param {number} at @param {string} norenTile */
function hmNoren(pen, side, mid, yTop, w, h, at, norenTile) {
  const rod = hmFit(pen, 'hmTimber', HM_BAMBOO);
  if (side === 'f' || side === 'k') bentTube(rod, 'home', [[mid - w * 0.58, yTop, at], [mid + w * 0.58, yTop, at]], 0.024, 10, { capStart: true, capEnd: true });
  else bentTube(rod, 'home', [[at, yTop, mid - w * 0.58], [at, yTop, mid + w * 0.58]], 0.024, 10, { capStart: true, capEnd: true });
  hmSignQuad(pen, side, mid, yTop - h, w, h, at + (side === 'f' || side === 'r' ? 0.015 : -0.015), norenTile);
  const [u0, v0, u1, v1] = tileOf(norenTile);
  const bc = tone(WHITE, 0.74);
  const bPts = pen.rect(side, mid + w / 2, mid - w / 2, at + (side === 'f' || side === 'r' ? -0.01 : 0.01), yTop - h, yTop);
  const bUv = pen.m < 0
    ? /** @type {[number, number][]} */ ([[u1, v0], [u0, v0], [u0, v1], [u1, v1]])
    : /** @type {[number, number][]} */ ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  pen.face(bPts, [bc, bc, bc, bc], bUv);
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} z @param {number} wallZ */
function hmLantern(pen, x, y, z, wallZ) {
  const hook = hmFit(pen, 'hmDarkPlaster', HM_IRON);
  bentTube(hook, 'home', [[x, y + 0.34, wallZ], [x, y + 0.34, z], [x, y + 0.24, z]], 0.016, 10);
  const body = hmFit(pen, 'hmLanternPaper', WHITE, 1.04);
  const rings = [
    Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * 0.11, y - 0.22, z + Math.sin(a) * 0.11]);
    }),
    Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * 0.18, y, z + Math.sin(a) * 0.18]);
    }),
    Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * 0.11, y + 0.22, z + Math.sin(a) * 0.11]);
    }),
  ];
  loftRings(body, 'home', rings, { flip: true, capStart: false, capEnd: false });
  taperedPost(hook, 'home', x, y + 0.22, z, y + 0.27, 0.11, 0.08, 10, { capTop: true });
  taperedPost(hook, 'home', x, y - 0.27, z, y - 0.22, 0.08, 0.11, 10, { capBottom: true });
}

/** @param {Pen} pen @param {Side} side @param {number} mid @param {number} y @param {number} w @param {number} h @param {number} at @param {boolean} lit */
function hmMushikoWindow(pen, side, mid, y, w, h, at, lit) {
  const out = side === 'f' || side === 'r' ? 1 : -1;
  pen.tile(...pen.rect(side, mid - w / 2, mid + w / 2, at + out * 0.03, y, y + h), lit ? 'hmMushikoLit' : 'hmMushiko', WHITE);
  const f = 0.06;
  if (side === 'f' || side === 'k') {
    const za = out > 0 ? at : at - 0.1;
    const zb = out > 0 ? at + 0.1 : at;
    hmBox(pen, mid - w / 2 - f, mid + w / 2 + f, y - f, y, za, zb, 'hmPlaster', HM_PLASTER, 'fklrtb');
    hmBox(pen, mid - w / 2 - f, mid + w / 2 + f, y + h, y + h + f, za, zb, 'hmPlaster', HM_PLASTER, 'fklrtb');
  } else {
    const xa = out > 0 ? at : at - 0.1;
    const xb = out > 0 ? at + 0.1 : at;
    hmBox(pen, xa, xb, y - f, y, mid - w / 2 - f, mid + w / 2 + f, 'hmPlaster', HM_PLASTER, 'fklrtb');
    hmBox(pen, xa, xb, y + h, y + h + f, mid - w / 2 - f, mid + w / 2 + f, 'hmPlaster', HM_PLASTER, 'fklrtb');
  }
}

/** @param {Pen} pen @param {Side} side @param {number} mid @param {number} yTop @param {number} w @param {number} h @param {number} at */
function hmSudareBlind(pen, side, mid, yTop, w, h, at) {
  const out = side === 'f' || side === 'r' ? 1 : -1;
  const roll = hmFit(pen, 'hmTimber', HM_BAMBOO);
  if (side === 'f' || side === 'k') bentTube(roll, 'home', [[mid - w * 0.52, yTop, at + out * 0.08], [mid + w * 0.52, yTop, at + out * 0.08]], 0.038, 10, { capStart: true, capEnd: true });
  else bentTube(roll, 'home', [[at + out * 0.08, yTop, mid - w * 0.52], [at + out * 0.08, yTop, mid + w * 0.52]], 0.038, 10, { capStart: true, capEnd: true });
  pen.tile(...pen.rect(side, mid - w / 2, mid + w / 2, at + out * 0.095, yTop - h, yTop - 0.02), 'hmSudare', WHITE);
}

/**
 * Curved 3-facet hipped tiled roof for corner tea houses, lookout floors, and wells.
 * @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1
 * @param {number} yEave @param {number} yRidge @param {object} [o]
 * @param {number} [o.eaveStep]
 * @param {number} [o.ridgeLift]
 * @param {boolean} [o.roundFront]
 * @param {boolean} [o.roundLeft]
 * @param {boolean} [o.roundRight]
 * @param {boolean} [o.finial]
 * @param {number} [o.curve]
 */
function hmCurvedHipRoof(pen, x0, x1, z0, z1, yEave, yRidge, o = {}) {
  const { eaveStep = 1.2, ridgeLift = 0.24, roundFront = true, roundLeft = false, roundRight = false, finial = false, curve = 0.44 } = o;
  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  const hw = (x1 - x0) * 0.5;
  const hd = (z1 - z0) * 0.5;
  const alongX = hw >= hd;
  const rLen = Math.max(0.18, Math.abs(hw - hd) * 0.72);
  const rx0 = alongX ? mx - rLen : mx;
  const rx1 = alongX ? mx + rLen : mx;
  const rz0 = alongX ? mz : mz - rLen;
  const rz1 = alongX ? mz : mz + rLen;
  const rise = yRidge - yEave;
  const thick = 0.14;
  const cY = (/** @type {number} */ t) => yEave + rise * ((1 - curve) * t + curve * t * t);
  const sides = [
    { a: /** @type {[number, number]} */ ([x0, z1]), b: /** @type {[number, number]} */ ([x1, z1]), ra: /** @type {[number, number]} */ ([rx1, rz1]), rb: /** @type {[number, number]} */ ([rx0, rz1]) },
    { a: /** @type {[number, number]} */ ([x1, z1]), b: /** @type {[number, number]} */ ([x1, z0]), ra: /** @type {[number, number]} */ ([rx1, rz0]), rb: /** @type {[number, number]} */ ([rx1, rz1]) },
    { a: /** @type {[number, number]} */ ([x1, z0]), b: /** @type {[number, number]} */ ([x0, z0]), ra: /** @type {[number, number]} */ ([rx0, rz0]), rb: /** @type {[number, number]} */ ([rx1, rz0]) },
    { a: /** @type {[number, number]} */ ([x0, z0]), b: /** @type {[number, number]} */ ([x0, z1]), ra: /** @type {[number, number]} */ ([rx0, rz1]), rb: /** @type {[number, number]} */ ([rx0, rz0]) },
  ];
  const fCol = tone(HM_DARK_WOOD, 0.82);
  const sof = tone(HM_DARK_WOOD, 0.56);
  for (const s of sides) {
    const uSpan = Math.max(0.35, Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / HOME_ATLAS.span);
    for (let k = 0; k < 3; k++) {
      const t0 = k / 3;
      const t1 = (k + 1) / 3;
      const y0 = cY(t0);
      const y1 = cY(t1);
      const p0 = /** @type {V3} */ ([s.a[0] + (s.rb[0] - s.a[0]) * t0, y0, s.a[1] + (s.rb[1] - s.a[1]) * t0]);
      const p1 = /** @type {V3} */ ([s.b[0] + (s.ra[0] - s.b[0]) * t0, y0, s.b[1] + (s.ra[1] - s.b[1]) * t0]);
      const p2 = /** @type {V3} */ ([s.b[0] + (s.ra[0] - s.b[0]) * t1, y1, s.b[1] + (s.ra[1] - s.b[1]) * t1]);
      const p3 = /** @type {V3} */ ([s.a[0] + (s.rb[0] - s.a[0]) * t1, y1, s.a[1] + (s.rb[1] - s.a[1]) * t1]);
      const cA = tone(WHITE, 0.82 + t0 * 0.22);
      const cB = tone(WHITE, 0.82 + t1 * 0.22);
      const va = stripV('hmTile', t0 * 0.9);
      const vb = stripV('hmTile', t1 * 0.9);
      const topPin = Math.hypot(p2[0] - p3[0], p2[2] - p3[2]) < 1e-4;
      if (topPin) {
        pen.face([p0, p1, p2], [cA, cA, cB], [[0, va], [uSpan, va], [uSpan * 0.5, vb]]);
        pen.face([[p1[0], y0 - thick, p1[2]], [p0[0], y0 - thick, p0[2]], [p2[0], y1 - thick, p2[2]]], [sof, sof, sof], [[uSpan, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0)], [uSpan * 0.5, stripV('hmTimber', 0.4)]]);
      } else {
        pen.face([p0, p1, p2, p3], [cA, cA, cB, cB], [[0, va], [uSpan, va], [uSpan, vb], [0, vb]]);
        pen.face([[p1[0], y0 - thick, p1[2]], [p0[0], y0 - thick, p0[2]], [p3[0], y1 - thick, p3[2]], [p2[0], y1 - thick, p2[2]]], [sof, sof, sof, sof], [[uSpan, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0.4)], [uSpan, stripV('hmTimber', 0.4)]]);
      }
    }
    pen.face([[s.a[0], yEave - thick, s.a[1]], [s.b[0], yEave - thick, s.b[1]], [s.b[0], yEave, s.b[1]], [s.a[0], yEave, s.a[1]]], [fCol, fCol, fCol, fCol], [[0, stripV('hmTimber', 0)], [uSpan, stripV('hmTimber', 0)], [uSpan, stripV('hmTimber', 0.2)], [0, stripV('hmTimber', 0.2)]]);
  }
  const hipFit = hmFit(pen, 'hmTile', 0x454a52);
  for (const [cx, cz, rx, rz] of [[x0, z1, rx0, rz1], [x1, z1, rx1, rz1], [x1, z0, rx1, rz0], [x0, z0, rx0, rz0]]) {
    bentTube(hipFit, 'home', [[rx, yRidge + 0.06, rz], [cx + (rx - cx) * 0.33, cY(0.33) + 0.05, cz + (rz - cz) * 0.33], [cx, yEave + 0.14, cz]], 0.075, 10, { capEnd: true });
  }
  if (alongX) hmUpturnedRidge(pen, rx0 - 0.06, rx1 + 0.06, yRidge + 0.08, mz, 'x', 0.12, ridgeLift);
  else hmUpturnedRidge(pen, rz0 - 0.06, rz1 + 0.06, yRidge + 0.08, mx, 'z', 0.12, ridgeLift);
  if (roundFront) hmRoundTileRow(pen, x0, x1, yEave - 0.02, z1, 1, 'x', eaveStep);
  if (roundRight) hmRoundTileRow(pen, z0, z1, yEave - 0.02, x1, 1, 'z', eaveStep);
  if (roundLeft) hmRoundTileRow(pen, z0, z1, yEave - 0.02, x0, -1, 'z', eaveStep);
  if (finial) {
    const brass = hmFit(pen, 'hmStraw', 0xba9548);
    taperedPost(brass, 'home', mx, yRidge + 0.12, mz, yRidge + 0.58, 0.11, 0.03, 10, { capTop: true });
    taperedPost(brass, 'home', mx, yRidge + 0.34, mz, yRidge + 0.42, 0.14, 0.14, 10, { capTop: true, capBottom: true });
  }
}

/**
 * Open timber veranda railing along a horizontal span (`x` or `z`).
 * @param {Pen} pen @param {Side} side @param {number} a0 @param {number} a1 @param {number} y0 @param {number} h @param {number} at
 */
function hmRailing(pen, side, a0, a1, y0, h, at) {
  const span = a1 - a0;
  if (span < 0.4) return;
  const wood = hmFit(pen, 'hmTimber', HM_DARK_WOOD);
  const P = (/** @type {number} */ a, /** @type {number} */ y) => /** @type {V3} */ (side === 'f' || side === 'k' ? [a, y, at] : [at, y, a]);
  bentTube(wood, 'home', [P(a0, y0 + h), P(a1, y0 + h)], 0.042, 10, { capStart: true, capEnd: true });
  bentTube(wood, 'home', [P(a0, y0 + h * 0.54), P(a1, y0 + h * 0.54)], 0.026, 10, { capStart: true, capEnd: true });
  bentTube(wood, 'home', [P(a0, y0 + 0.14), P(a1, y0 + 0.14)], 0.03, 10, { capStart: true, capEnd: true });
  const posts = Math.max(2, Math.round(span / 1.25));
  for (let i = 0; i <= posts; i++) {
    const a = a0 + (span * i) / posts;
    const pt = P(a, y0);
    hmPost(pen, pt[0], pt[2], y0, y0 + h, 0.034, 0.028, HM_DARK_WOOD, 10);
  }
}

/**
 * Sculptural Japanese courtyard pine built from a curved tapered trunk and 4 layered 12-sided needle tiers.
 * @param {Pen} pen @param {number} x @param {number} y @param {number} z @param {number} [h]
 */
function hmPineTree(pen, x, y, z, h = 2.95) {
  const bark = hmFit(pen, 'hmTimber', 0x523c2c);
  bentTube(bark, 'home', [
    [x, y, z],
    [x + 0.12, y + h * 0.28, z - 0.08],
    [x - 0.1, y + h * 0.56, z + 0.06],
    [x + 0.04, y + h * 0.82, z - 0.02],
  ], [0.14, 0.11, 0.085, 0.055], 10, { capEnd: true });
  const needles = hmFit(pen, 'hmPine', WHITE, 1.0);
  const tiers = [
    { dx: 0.42, dz: 0.1, ry: h * 0.44, rad: 0.72, thick: 0.26 },
    { dx: -0.34, dz: -0.18, ry: h * 0.62, rad: 0.68, thick: 0.25 },
    { dx: 0.2, dz: -0.14, ry: h * 0.78, rad: 0.56, thick: 0.24 },
    { dx: 0.0, dz: 0.0, ry: h * 0.94, rad: 0.48, thick: 0.24 },
  ];
  for (const t of tiers) {
    const cx = x + t.dx, cz = z + t.dz, cy = y + t.ry;
    const ring = (/** @type {number} */ yy, /** @type {number} */ rr) => Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      const w = 1 + 0.12 * Math.sin(i * 3 + t.ry * 4);
      return /** @type {V3} */ ([cx + Math.cos(a) * rr * w, yy, cz + Math.sin(a) * rr * w]);
    });
    loftRings(needles, 'home', [ring(cy, t.rad * 0.82), ring(cy + t.thick * 0.48, t.rad), ring(cy + t.thick, t.rad * 0.34)], { flip: true, capStart: true, capEnd: true });
  }
}

/** @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} zWall @param {number} zOut @param {number} yHi @param {number} yLo @param {boolean} [roundTiles] @param {number} [eaveStep] */
function hmPentRoof(pen, x0, x1, zWall, zOut, yHi, yLo, roundTiles = true, eaveStep = 1.35) {
  const uSpan = Math.max(0.4, (x1 - x0) / HOME_ATLAS.span);
  const ym = (yHi + yLo) * 0.5 - 0.08;
  const zm = (zWall + zOut) * 0.5;
  const c0 = tone(WHITE, 0.84);
  const c1 = tone(WHITE, 0.96);
  const c2 = tone(WHITE, 1.05);
  pen.face([[x0, yLo, zOut], [x1, yLo, zOut], [x1, ym, zm], [x0, ym, zm]], [c0, c0, c1, c1], [[0, stripV('hmTile', 0)], [uSpan, stripV('hmTile', 0)], [uSpan, stripV('hmTile', 0.45)], [0, stripV('hmTile', 0.45)]]);
  pen.face([[x0, ym, zm], [x1, ym, zm], [x1, yHi, zWall], [x0, yHi, zWall]], [c1, c1, c2, c2], [[0, stripV('hmTile', 0.45)], [uSpan, stripV('hmTile', 0.45)], [uSpan, stripV('hmTile', 0.9)], [0, stripV('hmTile', 0.9)]]);
  const sof = tone(HM_DARK_WOOD, 0.58);
  pen.face([[x1, yLo - 0.08, zOut], [x0, yLo - 0.08, zOut], [x0, yHi - 0.08, zWall], [x1, yHi - 0.08, zWall]], [sof, sof, sof, sof], [[uSpan, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0.4)], [uSpan, stripV('hmTimber', 0.4)]]);
  const fac = tone(HM_DARK_WOOD, 0.82);
  pen.face([[x0, yLo - 0.08, zOut], [x1, yLo - 0.08, zOut], [x1, yLo, zOut], [x0, yLo, zOut]], [fac, fac, fac, fac], [[0, stripV('hmTimber', 0)], [uSpan, stripV('hmTimber', 0)], [uSpan, stripV('hmTimber', 0.2)], [0, stripV('hmTimber', 0.2)]]);
  pen.face([[x1, yLo - 0.08, zOut], [x1, yHi - 0.08, zWall], [x1, yHi, zWall], [x1, yLo, zOut]], [fac, fac, fac, fac], [[0, stripV('hmTimber', 0)], [0.3, stripV('hmTimber', 0)], [0.3, stripV('hmTimber', 0.2)], [0, stripV('hmTimber', 0.2)]]);
  pen.face([[x0, yHi - 0.08, zWall], [x0, yLo - 0.08, zOut], [x0, yLo, zOut], [x0, yHi, zWall]], [fac, fac, fac, fac], [[0, stripV('hmTimber', 0)], [0.3, stripV('hmTimber', 0)], [0.3, stripV('hmTimber', 0.2)], [0, stripV('hmTimber', 0.2)]]);
  if (roundTiles) hmRoundTileRow(pen, x0, x1, yLo - 0.02, zOut, 1, 'x', eaveStep);
}

/**
 * 16-sided straw-wrapped sake barrel (`komodaru`) lying horizontally along `z`, crest facing `+Z`.
 * @param {Pen} pen @param {number} cx @param {number} cy @param {number} cz @param {number} r @param {number} len
 */
function hmSakeBarrel(pen, cx, cy, cz, r, len) {
  const sides = 16;
  const h = len * 0.5;
  const rEnd = r * 0.86;
  const ring = (/** @type {number} */ z, /** @type {number} */ rad) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return /** @type {V3} */ ([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, z]);
  });
  const body = hmFit(pen, 'hmStraw', WHITE, 0.96);
  loftRings(body, 'home', [ring(cz - h, rEnd), ring(cz, r), ring(cz + h, rEnd)], { capStart: false, capEnd: false });
  const frontPts = ring(cz + h, rEnd);
  const backPts = ring(cz - h, rEnd);
  const [fu0, fv0, fu1, fv1] = tileOf('hmSakeBarrel');
  const [bu0, bv0, bu1, bv1] = tileOf('hmBarrelEnd');
  const fCol = tone(WHITE, 1.0);
  const bCol = tone(WHITE, 0.8);
  const uvDisk = (/** @type {number} */ i, /** @type {number} */ a0, /** @type {number} */ b0, /** @type {number} */ a1, /** @type {number} */ b1) => {
    const ang = (i / sides) * Math.PI * 2;
    const cu = pen.m < 0 ? -Math.cos(ang) : Math.cos(ang);
    return /** @type {[number, number]} */ ([(a0 + a1) * 0.5 + cu * (a1 - a0) * 0.48, (b0 + b1) * 0.5 + Math.sin(ang) * (b1 - b0) * 0.48]);
  };
  for (let i = 1; i < sides - 1; i++) {
    pen.face([frontPts[0], frontPts[i], frontPts[i + 1]], [fCol, fCol, fCol], [uvDisk(0, fu0, fv0, fu1, fv1), uvDisk(i, fu0, fv0, fu1, fv1), uvDisk(i + 1, fu0, fv0, fu1, fv1)]);
    pen.face([backPts[0], backPts[i + 1], backPts[i]], [bCol, bCol, bCol], [uvDisk(0, bu0, bv0, bu1, bv1), uvDisk(i + 1, bu0, bv0, bu1, bv1), uvDisk(i, bu0, bv0, bu1, bv1)]);
  }
}

/**
 * Pyramid stack of sake barrels three high under a protective timber lean-to roof.
 * @param {Pen} pen @param {number} cx @param {number} y0 @param {number} wallZ @param {number} [r] @param {number} [len]
 */
function hmBarrelStack(pen, cx, y0, wallZ, r = 0.34, len = 0.64) {
  const cz = wallZ + len * 0.5 + 0.04;
  const rows = [3, 2, 1];
  const dx = r * 2.04;
  const dy = r * 1.78;
  for (let ry = 0; ry < rows.length; ry++) {
    const n = rows[ry];
    const y = y0 + r + ry * dy;
    for (let i = 0; i < n; i++) {
      const bx = cx + (i - (n - 1) * 0.5) * dx;
      hmSakeBarrel(pen, bx, y, cz, r, len);
    }
  }
  const span = dx * 3.15;
  const topY = y0 + r * 2 + dy * 2 + 0.16;
  const zOut = wallZ + len + 0.16;
  for (const s of [-1, 1]) hmPost(pen, cx + s * (span * 0.46), zOut - 0.1, y0, topY + 0.06, 0.055, 0.045, HM_DARK_WOOD, 8);
  hmPentRoof(pen, cx - span * 0.52, cx + span * 0.52, wallZ, zOut, topY + 0.38, topY, false);
}

/**
 * Shaggy 0.9 m dried cedar-leaf ball (`sugidama`) hung from a timber bracket arm projecting off `wallZ`.
 * @param {Pen} pen @param {number} x @param {number} y @param {number} z @param {number} [wallZ]
 */
function hmSugidama(pen, x, y, z, wallZ = z - 0.34) {
  const bracket = hmFit(pen, 'hmTimber', HM_DARK_WOOD);
  bentTube(bracket, 'home', [[x, y + 0.94, wallZ], [x, y + 0.94, z + 0.06]], 0.048, 8, { capEnd: true });
  bentTube(bracket, 'home', [[x, y + 0.62, wallZ], [x, y + 0.92, z - 0.04]], 0.032, 8);
  const rope = hmFit(pen, 'hmStraw', 0x6b5030);
  bentTube(rope, 'home', [[x, y + 0.42, z], [x, y + 0.94, z]], 0.032, 10);
  const r = 0.45;
  const lon = 16;
  const lat = 4;
  const fit = hmFit(pen, 'hmCedarBall', WHITE, 1.0);
  /** @type {V3[][]} */
  const rings = [];
  for (let j = 0; j <= lat; j++) {
    const phi = -Math.PI * 0.46 + (j / lat) * Math.PI * 0.92;
    const rr = Math.cos(phi) * r;
    const yy = y + Math.sin(phi) * r;
    rings.push(Array.from({ length: lon }, (_, i) => {
      const a = (i / lon) * Math.PI * 2;
      const bump = 1 + 0.07 * Math.sin(i * 5 + j * 3);
      return /** @type {V3} */ ([x + Math.cos(a) * rr * bump, yy, z + Math.sin(a) * rr * bump]);
    }));
  }
  loftRings(fit, 'home', rings, { flip: true, capStart: true, capEnd: true });
}

/**
 * 15 m tapered square brick chimney with chamfered corners and iron bands every 3 m.
 * @param {Pen} pen @param {number} x @param {number} z @param {number} baseH
 */
function hmBrickChimney(pen, x, z, baseH = 15) {
  const bHalf = 0.96;
  const tHalf = 0.62;
  const oct = (/** @type {number} */ y, /** @type {number} */ h, /** @type {number} */ ch) => /** @type {V3[]} */ ([
    [x - h + ch, y, z + h], [x + h - ch, y, z + h],
    [x + h, y, z + h - ch], [x + h, y, z - h + ch],
    [x + h - ch, y, z - h], [x - h + ch, y, z - h],
    [x - h, y, z - h + ch], [x - h, y, z + h - ch],
  ]);
  const brick = hmFit(pen, 'hmBrick', HM_BRICK, 1.0);
  loftRings(brick, 'home', [oct(0, bHalf, 0.14), oct(baseH - 0.55, tHalf, 0.1), oct(baseH, tHalf + 0.18, 0.12)], { flip: true, capStart: false, capEnd: true });
  const iron = hmFit(pen, 'hmDarkPlaster', HM_IRON, 1.0);
  for (let by = 3; by < baseH - 0.5; by += 3) {
    const t = by / (baseH - 0.55);
    const h = bHalf + (tHalf - bHalf) * t + 0.045;
    loftRings(iron, 'home', [oct(by - 0.09, h, 0.11), oct(by + 0.09, h, 0.11)], { flip: true, capStart: true, capEnd: true });
  }
}

/**
 * Raised skylight ridge monitor along a brewery crest with glowing warm paper vents.
 * @param {Pen} pen @param {number} x0 @param {number} x1 @param {number} zMid @param {number} yBase
 */
function hmSkylightRidge(pen, x0, x1, zMid, yBase) {
  const halfZ = 0.72;
  hmBox(pen, x0, x1, yBase, yBase + 0.72, zMid - halfZ, zMid + halfZ, 'hmDarkPlaster', HM_DARK_PLASTER, 'fklr');
  pen.tile([x0 + 0.25, yBase + 0.16, zMid + halfZ + 0.02], [x1 - 0.25, yBase + 0.16, zMid + halfZ + 0.02], [x1 - 0.25, yBase + 0.58, zMid + halfZ + 0.02], [x0 + 0.25, yBase + 0.58, zMid + halfZ + 0.02], 'hmShojiDim', WHITE);
  pen.tile([x1 - 0.25, yBase + 0.16, zMid - halfZ - 0.02], [x0 + 0.25, yBase + 0.16, zMid - halfZ - 0.02], [x0 + 0.25, yBase + 0.58, zMid - halfZ - 0.02], [x1 - 0.25, yBase + 0.58, zMid - halfZ - 0.02], 'hmShojiDim', WHITE);
  hmCurvedRoof(pen, x0 - 0.3, x1 + 0.3, zMid - halfZ - 0.25, zMid + halfZ + 0.25, yBase + 0.72, yBase + 1.18, { eaveStep: 1.6, ridgeLift: 0.2, roundTiles: false, curve: 0.25 });
}

/** @param {MeshBuilder} base @param {MeshBuilder} fine @param {Building} bd */
function addHanamachiHome(base, fine, bd) {
  const s = homeShape(bd);
  const p = new Pen(base, s.m);
  const d = new Pen(fine, s.m);
  p.under = d;
  p.bare = d.bare = 'hmPlaster';
  const [hw, hd] = [bd.w / 2, bd.d / 2];

  if (bd.plinth && bd.plinth > 0.05) {
    hmChamferShell(p, { x0: -hw + 0.15, x1: hw - 0.15, z0: -hd + 0.15, z1: hd - 0.15, y0: -bd.plinth, y1: 0.04 }, 'hmStone', WHITE, 0.12);
  }

  if (s.kind === 'ochaya') addOchaya(p, d, bd, s);
  else if (s.kind === 'kura') addKura(p, d, bd, s);
  else addSakagura(p, d, bd, s);
}

/** @param {Pen} p @param {Pen} d @param {Building} bd @param {import('./homes.js').HomeShape} s */
function addOchaya(p, d, bd, s) {
  const [hw, hd] = [bd.w / 2, bd.d / 2];
  const g = s.vols.g;
  const u = s.vols.u;
  const norenTile = s.shopSign ?? 'hmNoren0';

  if (s.design === 'gate') {
    const wl = s.vols.wallL;
    const wr = s.vols.wallR;
    p.face([[-hw + 0.12, 0.04, hd - 0.3], [hw - 0.12, 0.04, hd - 0.3], [hw - 0.12, 0.04, g.z1], [-hw + 0.12, 0.04, g.z1]], [tone(WHITE, 0.9), tone(WHITE, 0.9), tone(WHITE, 0.85), tone(WHITE, 0.85)], [[0, stripV('hmGravel', 0)], [1, stripV('hmGravel', 0)], [1, stripV('hmGravel', 1)], [0, stripV('hmGravel', 1)]]);
    for (const wv of [wl, wr]) {
      hmChamferShell(p, wv, 'hmStone', WHITE, 0.06, 'fklr', 0, 0.45);
      hmChamferShell(p, wv, 'hmPlaster', HM_PLASTER, 0.06, 'fklr', 0.45, wv.y1);
      hmCurvedRoof(p, wv.x0 - 0.08, wv.x1 + 0.08, wv.z0 - 0.18, wv.z1 + 0.18, wv.y1, wv.y1 + 0.34, { axis: 'x', roundTiles: false, ridgeLift: 0.08, curve: 0.25 });
    }
    const gzMid = (wl.z0 + wl.z1) * 0.5;
    for (const px of [wl.x1 + 0.08, wr.x0 - 0.08]) hmPost(p, px, gzMid, 0, 2.55, 0.13, 0.11, HM_DARK_WOOD, 10);
    hmBox(p, wl.x1 - 0.12, wr.x0 + 0.12, 2.4, 2.66, gzMid - 0.14, gzMid + 0.14, 'hmTimber', HM_DARK_WOOD, 'fklrtb');
    hmCurvedRoof(p, wl.x1 - 0.34, wr.x0 + 0.34, gzMid - 0.65, gzMid + 0.65, 2.64, 3.38, { axis: 'x', eaveStep: 0.9, ridgeLift: 0.2, curve: 0.4 });
    hmNoren(d, 'f', 0, 2.26, 1.48, 0.62, gzMid + 0.2, norenTile);
    hmLantern(d, wr.x0 - 0.24, 2.18, hd - 0.06, wl.z1);
    hmPineTree(p, Math.max(g.x0 + 1.0, -hw * 0.46), 0.04, (wl.z0 + g.z1) * 0.5, 3.05);

    hmChamferShell(p, g, 'hmStone', WHITE, 0.1, 'fklr', 0, 0.42);
    hmChamferShell(p, g, 'hmTimber', WHITE, 0.1, 'fklr', 0.42, g.y1);
    p.soffit(u.x0, u.x1, g.z1, u.z1, g.y1, 0x4c3a2c);
    p.pane('f', s.door.x, 0.12, 1.48, 2.2, g.z1, 'hmDoorSlide');
    p.tile(...p.rect('f', g.x0 + 0.35, s.door.x - 0.95, g.z1 + 0.03, 0.5, g.y1 - 0.3), 'hmSlatLit', WHITE);
    p.tile(...p.rect('f', s.door.x + 0.95, g.x1 - 0.35, g.z1 + 0.03, 0.5, g.y1 - 0.3), 'hmShojiLit', WHITE);
    hmPentRoof(p, g.x0 - 0.1, g.x1 + 0.1, g.z1, u.z1 + 0.28, g.y1 + 0.52, g.y1 + 0.06);
    hmChamferShell(p, u, 'hmPlaster', HM_PLASTER, 0.12, 'fklr');
    hmMushikoWindow(p, 'f', 0, u.y0 + 0.85, Math.min(2.6, (u.x1 - u.x0) * 0.52), 1.05, u.z1, true);
    hmCurvedRoof(p, -hw - 0.34, hw + 0.34, -hd - 0.36, u.z1 + 0.46, u.y1 - 0.04, s.top - 0.12, { axis: 'x', eaveStep: 1.2, ridgeLift: 0.28, gableStrip: 'hmTimber', gableTint: 0x625042 });
    return;
  }

  hmChamferShell(p, g, 'hmStone', WHITE, 0.1, 'fklr', 0, 0.42);
  hmChamferShell(p, g, 'hmTimber', WHITE, 0.1, 'fklr', 0.42, g.y1);
  p.soffit(u.x0, u.x1, g.z1, u.z1, g.y1, 0x4c3a2c);

  if (s.design === 'long') {
    const d1 = -hw * 0.36;
    const d2 = hw * 0.36;
    p.tile(...p.rect('f', g.x0 + 0.22, d1 - 0.88, g.z1 + 0.03, 0.46, g.y1 - 0.28), 'hmSlatLit', WHITE);
    hmInuyarai(d, 'f', g.x0 + 0.24, d1 - 0.88, g.z1, 0.34, 0.98);
    p.tile(...p.rect('f', d1 + 0.88, d2 - 0.88, g.z1 + 0.03, 0.46, g.y1 - 0.28), 'hmSlatLit', WHITE);
    hmInuyarai(d, 'f', d1 + 0.88, d2 - 0.88, g.z1, 0.36, 0.98);
    p.tile(...p.rect('f', d2 + 0.88, g.x1 - 0.22, g.z1 + 0.03, 0.46, g.y1 - 0.28), 'hmSlatLit', WHITE);
    hmInuyarai(d, 'f', d2 + 0.88, g.x1 - 0.22, g.z1, 0.34, 0.98);
    for (const px of [g.x0 + 0.18, d1 - 0.84, d1 + 0.84, d2 - 0.84, d2 + 0.84, g.x1 - 0.18]) hmPost(p, px, hd - 0.14, 0, g.y1, 0.09, 0.08, HM_DARK_WOOD, 8);
    p.pane('f', d1, 0.1, 1.48, 2.15, g.z1, 'hmDoorSlide');
    p.pane('f', d2, 0.1, 1.48, 2.15, g.z1, 'hmDoorSlide');
    hmNoren(d, 'f', d1, 2.28, 1.54, 0.64, g.z1 + 0.26, norenTile);
    hmNoren(d, 'f', d2, 2.28, 1.54, 0.64, g.z1 + 0.26, norenTile === 'hmNoren0' ? 'hmNoren2' : 'hmNoren0');
    hmLantern(d, d1 + 0.92, 2.18, hd - 0.14, g.z1);
    hmLantern(d, d2 - 0.92, 2.18, hd - 0.14, g.z1);
    hmPentRoof(p, -hw - 0.08, hw + 0.08, g.z1, hd + 0.3, g.y1 + 0.52, g.y1 + 0.06);
    hmChamferShell(p, u, 'hmDarkPlaster', WHITE, 0.12, 'fklr');
    const uw = u.x1 - u.x0;
    for (let i = 0; i < 3; i++) {
      const mx = u.x0 + 1.0 + ((uw - 2.0) * (i + 0.5)) / 3;
      const ww = Math.min(2.6, (uw - 1.8) / 3 - 0.4);
      hmMushikoWindow(p, 'f', mx, u.y0 + 0.72, ww, 0.92, u.z1, i !== 1);
      if (i === 1) hmSudareBlind(d, 'f', mx, u.y0 + 1.72, ww, 1.0, u.z1 + 0.04);
    }
    p.pane('k', 0, u.y0 + 0.7, Math.min(3.4, uw * 0.4), 0.9, u.z0, 'hmMushiko');
    hmCurvedRoof(p, -hw - 0.34, hw + 0.34, -hd - 0.36, hd + 0.46, u.y1 - 0.04, s.top - 0.12, { axis: 'x', eaveStep: 1.45, ridgeLift: 0.28, gableStrip: 'hmTimber', gableTint: 0x625042, curve: 0.4 });
    return;
  }

  const slatW = s.door.x - 0.85 - (g.x0 + 0.2);
  if (slatW > 0.9) {
    const midS = g.x0 + 0.2 + slatW * 0.5;
    p.tile(...p.rect('f', g.x0 + 0.22, s.door.x - 0.85, g.z1 + 0.03, 0.46, g.y1 - 0.28), 'hmSlatLit', WHITE);
    hmInuyarai(d, 'f', g.x0 + 0.24, s.door.x - 0.85, g.z1, 0.36, 1.04);
    for (const px of [g.x0 + 0.18, midS - slatW * 0.5, s.door.x - 0.8]) hmPost(p, px, hd - 0.14, 0, g.y1, 0.095, 0.082, HM_DARK_WOOD, 8);
  }
  const rightGap = (g.x1 - 0.2) - (s.door.x + 0.85);
  if (rightGap > 0.7) {
    p.tile(...p.rect('f', s.door.x + 0.85, g.x1 - 0.22, g.z1 + 0.03, 0.46, g.y1 - 0.28), 'hmSlatLit', WHITE);
    hmInuyarai(d, 'f', s.door.x + 0.85, g.x1 - 0.22, g.z1, 0.34, 1.04);
  }
  hmPost(p, g.x1 - 0.18, hd - 0.14, 0, g.y1, 0.095, 0.082, HM_DARK_WOOD, 8);
  p.pane('f', s.door.x, 0.12, 1.48, 2.25, g.z1, 'hmDoorSlide');
  hmNoren(d, 'f', s.door.x, 2.38, 1.56, 0.66, g.z1 + 0.26, norenTile);
  hmLantern(d, s.door.x - 0.92, 2.28, hd - 0.14, g.z1);

  if (s.design === 'gallery') {
    hmPentRoof(p, -hw - 0.08, hw + 0.08, g.z1, hd + 0.3, g.y1 + 0.56, g.y1 + 0.06);
    const backU = { ...u, z1: u.z1 - 0.48 };
    hmChamferShell(p, backU, 'hmDarkPlaster', WHITE, 0.12, 'fklr');
    p.face([[u.x0, u.y0, u.z1], [u.x1, u.y0, u.z1], [u.x1, u.y0, backU.z1], [u.x0, u.y0, backU.z1]], [tone(HM_TIMBER, 0.9), tone(HM_TIMBER, 0.9), tone(HM_TIMBER, 0.8), tone(HM_TIMBER, 0.8)], [[0, stripV('hmTimber', 0)], [1, stripV('hmTimber', 0)], [1, stripV('hmTimber', 0.4)], [0, stripV('hmTimber', 0.4)]]);
    p.pane('f', 0, u.y0 + 0.08, Math.max(2.6, (u.x1 - u.x0) - 1.2), u.y1 - u.y0 - 0.35, backU.z1, 'hmShojiLit');
    for (const px of [u.x0 + 0.16, 0, u.x1 - 0.16]) hmPost(p, px, u.z1 - 0.08, u.y0, u.y1, 0.08, 0.07, HM_DARK_WOOD, 8);
    hmRailing(p, 'f', u.x0 + 0.18, u.x1 - 0.18, u.y0, 0.92, u.z1 - 0.04);
    hmLantern(d, u.x0 + 0.85, u.y1 - 0.55, u.z1 - 0.02, backU.z1);
    p.pane('k', 0, u.y0 + 0.82, Math.min(2.2, (u.x1 - u.x0) * 0.4), 1.05, u.z0, 'hmMushiko');
    hmCurvedRoof(p, -hw - 0.34, hw + 0.34, -hd - 0.36, hd + 0.48, u.y1 - 0.04, s.top - 0.12, { axis: 'x', eaveStep: 1.05, ridgeLift: 0.3, gableStrip: 'hmTimber', gableTint: 0x625042, curve: 0.45 });
    return;
  }

  if (s.design === 'corner') {
    const cL = !!(bd.corner && (s.m > 0 ? bd.corner[0] : bd.corner[1]));
    const cR = !!(bd.corner && (s.m > 0 ? bd.corner[1] : bd.corner[0])) || !cL;
    const drawSideFront = (/** @type {'l' | 'r'} */ side) => {
      const atX = side === 'r' ? g.x1 : g.x0;
      const outX = side === 'r' ? hd : -hd;
      const zMid = (g.z0 + g.z1) * 0.5;
      p.tile(...p.rect(side, g.z0 + 0.45, g.z1 - 0.45, atX + (side === 'r' ? 0.03 : -0.03), 0.46, g.y1 - 0.28), 'hmSlatLit', WHITE);
      hmInuyarai(d, side, g.z0 + 0.65, g.z1 - 0.65, atX, 0.3, 1.0);
      hmNoren(d, side, zMid, 2.34, 1.48, 0.62, atX + (side === 'r' ? 0.24 : -0.24), norenTile === 'hmNoren0' ? 'hmNoren1' : 'hmNoren0');
      const uAt = side === 'r' ? u.x1 : u.x0;
      hmMushikoWindow(p, side, zMid, u.y0 + 0.85, Math.min(2.8, (g.z1 - g.z0) * 0.44), 1.02, uAt, true);
      hmRailing(p, side, g.z0 + 0.4, g.z1 - 0.4, u.y0 + 0.14, 0.78, uAt + (side === 'r' ? 0.18 : -0.18));
      const ex0 = side === 'r' ? u.x1 : -hw - 0.34;
      const ex1 = side === 'r' ? hw + 0.34 : u.x0;
      const uSpan = Math.max(0.4, (g.z1 - g.z0) / HOME_ATLAS.span);
      const cA = tone(WHITE, 0.85), cB = tone(WHITE, 1.02);
      const sof = tone(HM_DARK_WOOD, 0.58);
      if (side === 'r') {
        p.face([[ex1, g.y1 + 0.06, g.z1], [ex1, g.y1 + 0.06, g.z0], [ex0, g.y1 + 0.54, g.z0], [ex0, g.y1 + 0.54, g.z1]], [cA, cA, cB, cB], [[0, stripV('hmTile', 0)], [uSpan, stripV('hmTile', 0)], [uSpan, stripV('hmTile', 0.9)], [0, stripV('hmTile', 0.9)]]);
        p.face([[ex1, g.y1 - 0.02, g.z0], [ex1, g.y1 - 0.02, g.z1], [ex0, g.y1 + 0.46, g.z1], [ex0, g.y1 + 0.46, g.z0]], [sof, sof, sof, sof], [[uSpan, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0.4)], [uSpan, stripV('hmTimber', 0.4)]]);
      } else {
        p.face([[ex0, g.y1 + 0.06, g.z0], [ex0, g.y1 + 0.06, g.z1], [ex1, g.y1 + 0.54, g.z1], [ex1, g.y1 + 0.54, g.z0]], [cA, cA, cB, cB], [[0, stripV('hmTile', 0)], [uSpan, stripV('hmTile', 0)], [uSpan, stripV('hmTile', 0.9)], [0, stripV('hmTile', 0.9)]]);
        p.face([[ex0, g.y1 - 0.02, g.z1], [ex0, g.y1 - 0.02, g.z0], [ex1, g.y1 + 0.46, g.z0], [ex1, g.y1 + 0.46, g.z1]], [sof, sof, sof, sof], [[uSpan, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0)], [0, stripV('hmTimber', 0.4)], [uSpan, stripV('hmTimber', 0.4)]]);
      }
      void outX;
    };
    hmPentRoof(p, -hw - 0.08, hw + 0.08, g.z1, hd + 0.3, g.y1 + 0.56, g.y1 + 0.06);
    hmChamferShell(p, u, 'hmDarkPlaster', WHITE, 0.12, 'fklr');
    hmMushikoWindow(p, 'f', 0, u.y0 + 0.88, Math.min(2.6, (u.x1 - u.x0) * 0.55), 1.05, u.z1, true);
    if (cL) drawSideFront('l');
    if (cR) drawSideFront('r');
    hmCurvedHipRoof(p, -hw - 0.34, hw + 0.34, -hd - 0.36, hd + 0.44, u.y1 - 0.04, s.top - 0.12, { eaveStep: cL && cR ? 2.4 : 1.75, ridgeLift: 0.28, roundFront: true, roundLeft: cL, roundRight: cR, curve: 0.45 });
    return;
  }

  if (s.design === 'tower') {
    const lk = s.vols.lookout;
    hmPentRoof(p, -hw - 0.08, hw + 0.08, g.z1, hd + 0.3, g.y1 + 0.56, g.y1 + 0.06);
    hmChamferShell(p, u, 'hmDarkPlaster', WHITE, 0.12, 'fklr');
    const uw = u.x1 - u.x0;
    hmMushikoWindow(p, 'f', 0, u.y0 + 0.88, Math.min(2.8, uw * 0.58), 1.02, u.z1, true);
    p.pane('k', 0, u.y0 + 0.82, Math.min(2.2, uw * 0.4), 1.05, u.z0, 'hmMushiko');
    const mainRidge = u.y1 + 1.5;
    hmCurvedRoof(p, -hw - 0.34, hw + 0.34, -hd - 0.36, hd + 0.46, u.y1 - 0.04, mainRidge, { axis: 'x', eaveStep: 1.25, ridgeLift: 0.26, gableStrip: 'hmTimber', gableTint: 0x625042, curve: 0.44 });
    hmChamferShell(p, lk, 'hmTimber', WHITE, 0.1, 'fklr');
    const railY = u.y1 + 0.92;
    p.pane('f', 0, railY, (lk.x1 - lk.x0) - 0.5, lk.y1 - railY - 0.22, lk.z1, 'hmShojiLit');
    p.pane('k', 0, railY, (lk.x1 - lk.x0) - 0.5, lk.y1 - railY - 0.22, lk.z0, 'hmShojiDim');
    p.pane('l', (lk.z0 + lk.z1) * 0.5, railY, (lk.z1 - lk.z0) - 0.5, lk.y1 - railY - 0.22, lk.x0, 'hmShojiLit');
    p.pane('r', (lk.z0 + lk.z1) * 0.5, railY, (lk.z1 - lk.z0) - 0.5, lk.y1 - railY - 0.22, lk.x1, 'hmShojiLit');
    hmRailing(p, 'f', lk.x0 - 0.14, lk.x1 + 0.14, railY, 0.62, lk.z1 + 0.12);
    hmCurvedHipRoof(p, lk.x0 - 0.38, lk.x1 + 0.38, lk.z0 - 0.38, lk.z1 + 0.38, lk.y1 - 0.04, s.top - 0.12, { eaveStep: 1.15, ridgeLift: 0.2, roundFront: false, finial: true, curve: 0.42 });
    return;
  }

  hmPentRoof(p, -hw - 0.08, hw + 0.08, g.z1, hd + 0.3, g.y1 + 0.56, g.y1 + 0.06);
  hmChamferShell(p, u, 'hmDarkPlaster', WHITE, 0.12, 'fklr');
  const uw = u.x1 - u.x0;
  const cols = uw > 7.4 ? 2 : 1;
  for (let i = 0; i < cols; i++) {
    const mx = u.x0 + 1.05 + ((uw - 2.1) * (i + 0.5)) / cols;
    const ww = Math.min(2.6, (uw - 1.4) / cols - 0.4);
    hmMushikoWindow(p, 'f', mx, u.y0 + 0.88, ww, 1.05, u.z1, i === 0);
    if (i === 0) hmSudareBlind(d, 'f', mx, u.y0 + 2.02, ww * 0.96, 1.15, u.z1 + 0.04);
  }
  p.pane('k', 0, u.y0 + 0.82, Math.min(2.2, uw * 0.4), 1.05, u.z0, 'hmMushiko');
  hmCurvedRoof(p, -hw - 0.34, hw + 0.34, -hd - 0.36, hd + 0.48, u.y1 - 0.04, s.top - 0.12, {
    axis: 'x',
    eaveStep: 1.05,
    ridgeLift: 0.3,
    bothRound: false,
    gableStrip: 'hmTimber',
    gableTint: 0x625042,
    curve: 0.45,
  });
  void bd;
}

/** Draws a thick stepped kura doorway with open iron-studded doors and an optional high shuttered window. @param {Pen} p @param {Pen} d @param {Vol} v @param {number} cx @param {number} dW @param {boolean} wideOpen @param {boolean} shopFill @param {string} norenTile */
function hmKuraChamber(p, d, v, cx, dW, wideOpen, shopFill, norenTile) {
  const skirtTop = 2.65;
  hmChamferShell(p, v, 'hmStone', WHITE, 0.12, 'fklr', 0, 0.45);
  hmChamferShell(p, v, 'hmNamako', WHITE, 0.12, 'fklr', 0.45, skirtTop);
  hmChamferShell(p, v, 'hmPlaster', HM_PLASTER, 0.12, 'fklr', skirtTop, v.y1);
  hmBox(p, v.x0, v.x1, v.y1 - 0.02, v.y1 + 0.06, v.z0, v.z1, 'hmPlaster', HM_PLASTER, 't');

  const dH = 2.38;
  const fz = v.z1;
  for (let step = 0; step < 3; step++) {
    const pad = 0.22 + (2 - step) * 0.12;
    const dz = fz + step * 0.08;
    hmBox(p, cx - dW * 0.5 - pad, cx - dW * 0.5 - pad + 0.16, 0.08, dH + pad * 0.6, dz, dz + 0.1, 'hmPlaster', HM_PLASTER, 'flrt');
    hmBox(p, cx + dW * 0.5 + pad - 0.16, cx + dW * 0.5 + pad, 0.08, dH + pad * 0.6, dz, dz + 0.1, 'hmPlaster', HM_PLASTER, 'flrt');
    hmBox(p, cx - dW * 0.5 - pad, cx + dW * 0.5 + pad, dH + pad * 0.2, dH + pad * 0.6, dz, dz + 0.1, 'hmPlaster', HM_PLASTER, 'fklrtb');
  }
  p.pane('f', cx, 0.12, dW, dH, fz, shopFill ? 'hmShojiLit' : 'hmBrewGlow');
  const swing = wideOpen ? 0.94 : 0.68;
  for (const sgn of [-1, 1]) {
    const hx = cx + sgn * (dW * 0.5 + 0.14);
    const leafW = dW * 0.48;
    const xA = hx;
    const xB = hx + sgn * leafW * (wideOpen ? 0.34 : 0.72);
    const zB = fz + 0.1 + leafW * swing;
    const [du0, dv0, du1, dv1] = tileOf('hmDoorKura');
    p.face(
      sgn > 0 ? [[xA, 0.14, fz + 0.1], [xB, 0.14, zB], [xB, dH, zB], [xA, dH, fz + 0.1]] : [[xB, 0.14, zB], [xA, 0.14, fz + 0.1], [xA, dH, fz + 0.1], [xB, dH, zB]],
      [tone(WHITE, 0.92), tone(WHITE, 0.92), tone(WHITE, 0.92), tone(WHITE, 0.92)],
      [[du0, dv0], [du1, dv0], [du1, dv1], [du0, dv1]],
    );
    p.face(
      sgn > 0 ? [[xB, 0.14, zB], [xA, 0.14, fz + 0.1], [xA, dH, fz + 0.1], [xB, dH, zB]] : [[xA, 0.14, fz + 0.1], [xB, 0.14, zB], [xB, dH, zB], [xA, dH, fz + 0.1]],
      [tone(HM_PLASTER, 0.85), tone(HM_PLASTER, 0.85), tone(HM_PLASTER, 0.85), tone(HM_PLASTER, 0.85)],
      [[0, stripV('hmPlaster', 0)], [0.2, stripV('hmPlaster', 0)], [0.2, stripV('hmPlaster', 0.6)], [0, stripV('hmPlaster', 0.6)]],
    );
  }
  if (shopFill) {
    hmNoren(d, 'f', cx, dH - 0.08, dW * 0.94, 0.56, fz + 0.24, norenTile);
    for (const [ox, oy, oz, w, h] of [[cx - 0.45, 0.08, fz + 0.36, 0.54, 0.44], [cx - 0.38, 0.52, fz + 0.34, 0.42, 0.36], [cx + 0.42, 0.08, fz + 0.32, 0.56, 0.42]]) {
      hmBox(d, ox - w * 0.5, ox + w * 0.5, oy, oy + h, oz - 0.22, oz + 0.22, 'hmTimber', 0x9c7b52, 'fklrtb');
      d.tile(...d.rect('f', ox - w * 0.48, ox + w * 0.48, oz + 0.226, oy + 0.02, oy + h - 0.02), 'hmKuraCrate', WHITE);
    }
    hmLantern(d, cx + dW * 0.5 + 0.38, 2.25, fz + 0.26, fz);
  }
  const wy = skirtTop + 1.05;
  p.tile(...p.rect('f', cx - 0.45, cx + 0.45, fz + 0.03, wy, wy + 0.95), shopFill ? 'hmMushikoLit' : 'hmMushiko', WHITE);
  hmBox(d, cx + 0.45, cx + 0.92, wy - 0.04, wy + 1.0, fz + 0.04, fz + 0.22, 'hmPlaster', HM_PLASTER, 'fklrtb');
}

/** Roofed stone well with 10-sided curb, tapered timber posts, rope drum and hanging bucket. @param {Pen} p @param {Pen} d @param {number} cx @param {number} cz @param {number} r */
function hmWell(p, d, cx, cz, r = 0.68) {
  const stone = hmFit(p, 'hmStone', WHITE, 0.96);
  const segs = 10;
  const rIn = r * 0.72;
  const yTop = 0.86;
  const ring = (/** @type {number} */ yy, /** @type {number} */ rad) => Array.from({ length: segs }, (_, i) => {
    const a = (i / segs) * Math.PI * 2;
    return /** @type {V3} */ ([cx + Math.cos(a) * rad, yy, cz + Math.sin(a) * rad]);
  });
  loftRings(stone, 'home', [ring(0.04, r * 1.06), ring(yTop - 0.1, r), ring(yTop, r * 1.05)], { flip: true, capStart: false, capEnd: false });
  loftRings(hmFit(p, 'hmDarkPlaster', 0x20262a), 'home', [ring(0.2, rIn), ring(yTop, rIn)], { flip: false, capStart: true, capEnd: false });
  const rimO = ring(yTop, r * 1.05);
  const rimI = ring(yTop, rIn);
  const rCol = tone(0xa8a49c, 0.95);
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    p.face([rimO[j], rimO[i], rimI[i], rimI[j]], [rCol, rCol, rCol, rCol], [[0, stripV('hmStone', 0)], [0.2, stripV('hmStone', 0)], [0.2, stripV('hmStone', 0.3)], [0, stripV('hmStone', 0.3)]]);
  }
  for (const sgn of [-1, 1]) hmPost(p, cx + sgn * (r + 0.16), cz, 0.04, 2.38, 0.095, 0.078, HM_DARK_WOOD, 10);
  const beam = hmFit(d, 'hmTimber', HM_TIMBER);
  bentTube(beam, 'home', [[cx - r - 0.2, 2.02, cz], [cx + r + 0.2, 2.02, cz]], 0.068, 10, { capStart: true, capEnd: true });
  bentTube(hmFit(d, 'hmStraw', 0x8d6e42), 'home', [[cx, 2.0, cz], [cx, 1.32, cz]], 0.022, 10);
  taperedPost(hmFit(d, 'hmTimber', 0x7b5c3a), 'home', cx, 1.02, cz, 1.34, 0.14, 0.17, 10, { capBottom: true, capTop: false });
  hmCurvedHipRoof(p, cx - r - 0.36, cx + r + 0.36, cz - r - 0.36, cz + r + 0.36, 2.32, 3.05, { eaveStep: 1.0, ridgeLift: 0.16, roundFront: false, curve: 0.42 });
}

/** @param {Pen} p @param {Pen} d @param {Building} bd @param {import('./homes.js').HomeShape} s */
function addKura(p, d, bd, s) {
  const [hw, hd] = [bd.w / 2, bd.d / 2];
  const floatGap = 0.4;
  const norenTile = s.shopSign ?? 'hmNoren0';

  if (s.design === 'pair') {
    const vl = s.vols.left;
    const vr = s.vols.right;
    hmKuraChamber(p, d, vl, (vl.x0 + vl.x1) * 0.5, Math.min(1.55, (vl.x1 - vl.x0) * 0.46), false, false, norenTile);
    hmKuraChamber(p, d, vr, (vr.x0 + vr.x1) * 0.5, Math.min(1.55, (vr.x1 - vr.x0) * 0.46), false, false, norenTile);
    for (const v of [vl, vr]) {
      for (const sx of [v.x0 + 0.42, v.x1 - 0.42]) {
        for (const sz of [v.z0 + 0.42, v.z1 - 0.42]) hmPost(p, sx, sz, v.y1 - 0.04, v.y1 + floatGap + 0.1, 0.1, 0.085, HM_DARK_WOOD, 8);
      }
    }
    hmCurvedRoof(p, -hw - 0.4, hw + 0.4, -hd - 0.4, hd + 0.4, vl.y1 + floatGap, s.top - 0.12, {
      axis: 'x', eaveStep: 1.25, ridgeLift: 0.34, gableStrip: 'hmPlaster', gableTint: HM_PLASTER, whiteBand: true, bothRound: true, curve: 0.44,
    });
    return;
  }

  const v = s.vols.main;
  if (s.design === 'well') {
    const cx = (v.x0 + v.x1) * 0.5;
    hmKuraChamber(p, d, v, cx, Math.min(1.55, (v.x1 - v.x0) * 0.46), false, false, norenTile);
    for (const sx of [v.x0 + 0.4, v.x1 - 0.4]) {
      for (const sz of [v.z0 + 0.4, v.z1 - 0.4]) hmPost(p, sx, sz, v.y1 - 0.04, v.y1 + floatGap + 0.1, 0.1, 0.085, HM_DARK_WOOD, 8);
    }
    hmCurvedRoof(p, v.x0 - 0.38, v.x1 + 0.38, -hd - 0.38, hd + 0.38, v.y1 + floatGap, s.top - 0.12, {
      axis: 'z', eaveStep: 1.2, ridgeLift: 0.3, gableStrip: 'hmPlaster', gableTint: HM_PLASTER, whiteBand: true, bothRound: true, curve: 0.44,
    });
    p.face([[v.x1, 0.04, hd - 0.25], [hw - 0.12, 0.04, hd - 0.25], [hw - 0.12, 0.04, -hd + 0.25], [v.x1, 0.04, -hd + 0.25]], [tone(WHITE, 0.9), tone(WHITE, 0.9), tone(WHITE, 0.85), tone(WHITE, 0.85)], [[0, stripV('hmGravel', 0)], [0.6, stripV('hmGravel', 0)], [0.6, stripV('hmGravel', 1)], [0, stripV('hmGravel', 1)]]);
    hmWell(p, d, Math.min(hw - 1.05, (v.x1 + hw) * 0.5), 0.15, Math.min(0.64, (hw - v.x1) * 0.32));
    return;
  }

  hmKuraChamber(p, d, v, 0, 1.65, s.design === 'shop', s.design === 'shop', norenTile);
  for (const sx of [v.x0 + 0.45, 0, v.x1 - 0.45]) {
    for (const sz of [v.z0 + 0.45, v.z1 - 0.45]) hmPost(p, sx, sz, v.y1 - 0.04, v.y1 + floatGap + 0.1, 0.11, 0.09, HM_DARK_WOOD, 8);
  }
  hmCurvedRoof(p, -hw - 0.42, hw + 0.42, -hd - 0.42, hd + 0.42, v.y1 + floatGap, s.top - 0.12, {
    axis: s.design === 'side' ? 'x' : 'z',
    eaveStep: 1.1,
    ridgeLift: 0.34,
    gableStrip: 'hmPlaster',
    gableTint: HM_PLASTER,
    whiteBand: true,
    bothRound: true,
    curve: 0.44,
  });
  void bd;
}

/** @param {Pen} p @param {Pen} d @param {Building} bd @param {import('./homes.js').HomeShape} s */
function addSakagura(p, d, bd, s) {
  const [hw, hd] = [bd.w / 2, bd.d / 2];
  const skirtTop = 2.95;

  if (s.design === 'yard' && s.bay) {
    const { left, right, back, upper } = s.vols;
    const fz = left.z1;
    for (const v of [left, right]) {
      hmChamferShell(p, v, 'hmStone', WHITE, 0.14, 'fklr', 0, 0.48);
      hmChamferShell(p, v, 'hmNamako', WHITE, 0.14, 'fklr', 0.48, skirtTop);
      hmChamferShell(p, v, 'hmPlaster', HM_PLASTER, 0.14, 'fklr', skirtTop, v.y1);
    }
    hmChamferShell(p, back, 'hmTimber', WHITE, 0.08, 'fklr', 0, back.y1);
    p.pane('f', 0, 0.1, Math.min(3.4, (s.bay.x1 - s.bay.x0) * 0.72), 2.75, back.z1, 'hmBrewGlow');
    p.soffit(s.bay.x0, s.bay.x1, back.z1, fz, upper.y0, 0x3b2d22);
    p.face([[s.bay.x0, 0.04, fz], [s.bay.x1, 0.04, fz], [s.bay.x1, 0.04, back.z1], [s.bay.x0, 0.04, back.z1]], [tone(WHITE, 0.8), tone(WHITE, 0.8), tone(WHITE, 0.65), tone(WHITE, 0.65)], [[0, stripV('hmGravel', 0)], [1, stripV('hmGravel', 0)], [1, stripV('hmGravel', 1)], [0, stripV('hmGravel', 1)]]);
    hmChamferShell(p, upper, 'hmPlaster', HM_PLASTER, 0.16, 'fklr', upper.y0, upper.y1);
    hmBox(p, s.bay.x0 - 0.18, s.bay.x1 + 0.18, upper.y0 - 0.12, upper.y0 + 0.24, fz - 0.12, fz + 0.26, 'hmTimber', HM_DARK_WOOD, 'fklrtb');
    hmSugidama(d, 0, upper.y0 + 1.05, fz + 0.34, fz);
    hmLantern(d, s.bay.x0 - 0.42, 2.75, fz + 0.24, fz);
    hmLantern(d, s.bay.x1 + 0.42, 2.75, fz + 0.24, fz);
    if (left.x1 - left.x0 >= 3.2) hmBarrelStack(p, (left.x0 + left.x1) * 0.5, 0.06, fz, 0.34, 0.62);
    for (const [wx] of [[(left.x0 + left.x1) * 0.5], [(right.x0 + right.x1) * 0.5]]) {
      hmMushikoWindow(p, 'f', wx, upper.y0 + 0.72, 1.45, 0.88, fz, true);
    }
    hmCurvedRoof(p, -hw - 0.46, hw + 0.46, -hd - 0.46, hd + 0.46, upper.y1 - 0.06, s.top - 0.65, {
      axis: 'x', eaveStep: 1.45, ridgeLift: 0.36, gableStrip: 'hmPlaster', gableTint: HM_PLASTER, roundTiles: true, curve: 0.42,
    });
    hmSkylightRidge(p, -hw + 1.4, hw - 1.4, 0, s.top - 0.72);
    return;
  }

  const v = s.vols.main;
  hmChamferShell(p, v, 'hmStone', WHITE, 0.16, 'fklr', 0, 0.48);
  hmChamferShell(p, v, 'hmNamako', WHITE, 0.16, 'fklr', 0.48, skirtTop);
  hmChamferShell(p, v, 'hmPlaster', HM_PLASTER, 0.16, 'fklr', skirtTop, v.y1);

  const dx = s.door.x;
  const dW = 4.0;
  const dH = 3.35;
  p.tile(...p.rect('f', dx - dW * 0.5, dx + dW * 0.5, v.z1 + 0.03, 0.08, dH), 'hmWoodDoorWide', WHITE);
  hmPost(p, dx - dW * 0.5 - 0.14, v.z1 + 0.1, 0, dH + 0.2, 0.14, 0.12, HM_DARK_WOOD, 8);
  hmPost(p, dx + dW * 0.5 + 0.14, v.z1 + 0.1, 0, dH + 0.2, 0.14, 0.12, HM_DARK_WOOD, 8);
  hmBox(p, dx - dW * 0.5 - 0.28, dx + dW * 0.5 + 0.28, dH, dH + 0.24, v.z1, v.z1 + 0.3, 'hmTimber', HM_DARK_WOOD, 'fklrtb');
  hmSugidama(d, dx, dH + 1.05, v.z1 + 0.34, v.z1);

  if (s.design === 'store') {
    const stackOff = Math.min((v.x1 - v.x0) * 0.5 - 1.55, dW * 0.5 + 2.15);
    hmBarrelStack(p, dx - stackOff, 0.06, v.z1, 0.34, 0.62);
    hmBarrelStack(p, dx + stackOff, 0.06, v.z1, 0.34, 0.62);
    hmLantern(d, dx - dW * 0.5 - 0.36, 2.75, v.z1 + 0.28, v.z1);
    hmLantern(d, dx + dW * 0.5 + 0.36, 2.75, v.z1 + 0.28, v.z1);
    hmCurvedRoof(p, -hw - 0.46, hw + 0.46, -hd - 0.46, hd + 0.46, v.y1 - 0.06, s.top - 0.65, {
      axis: 'x', eaveStep: 1.85, ridgeLift: 0.36, gableStrip: 'hmPlaster', gableTint: HM_PLASTER, roundTiles: true, curve: 0.42,
    });
    hmSkylightRidge(p, -hw + 1.6, hw - 1.6, 0, s.top - 0.72);
    return;
  }

  hmBarrelStack(p, Math.min(v.x1 - 1.65, dx + dW * 0.5 + 2.2), 0.06, v.z1, 0.34, 0.64);
  if (s.design === 'chimney') hmBrickChimney(p, v.x1 - 1.25, v.z0 + 1.25, 15);

  for (let i = 0; i < 3; i++) {
    const mx = v.x0 + 2.2 + (i * (v.x1 - v.x0 - 4.4)) / 2;
    if (Math.abs(mx - dx) < 2.2) continue;
    hmMushikoWindow(p, 'f', mx, skirtTop + 1.15, 1.5, 0.9, v.z1, i === 1);
  }

  if (s.design === 'twin') {
    const zMid = 0;
    hmCurvedRoof(p, -hw - 0.44, hw + 0.44, -hd - 0.44, zMid + 0.14, v.y1 - 0.06, s.top - 0.65, {
      axis: 'x', eaveStep: 1.6, ridgeLift: 0.3, gableStrip: 'hmPlaster', gableTint: HM_PLASTER, roundTiles: false, curve: 0.42,
    });
    hmCurvedRoof(p, -hw - 0.44, hw + 0.44, zMid - 0.14, hd + 0.44, v.y1 - 0.06, s.top - 0.65, {
      axis: 'x', eaveStep: 1.55, ridgeLift: 0.3, gableStrip: 'hmPlaster', gableTint: HM_PLASTER, roundTiles: true, curve: 0.42,
    });
    hmSkylightRidge(p, -hw + 1.5, hw - 1.5, (-hd - 0.44 + zMid) * 0.5, s.top - 0.72);
    hmSkylightRidge(p, -hw + 1.5, hw - 1.5, (zMid + hd + 0.44) * 0.5, s.top - 0.72);
    return;
  }

  hmCurvedRoof(p, -hw - 0.48, hw + 0.48, -hd - 0.48, hd + 0.48, v.y1 - 0.06, s.top - 0.65, {
    axis: 'x',
    eaveStep: 1.35,
    ridgeLift: 0.36,
    gableStrip: 'hmPlaster',
    gableTint: HM_PLASTER,
    whiteBand: false,
    roundTiles: true,
    curve: 0.42,
  });
  hmSkylightRidge(p, -hw + 1.4, hw - 1.4, 0, s.top - 0.72);
  void bd;
}
