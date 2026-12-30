/**
 * The pursuit breakers' bodies (`breakers.js` has the rules): a scaffold, a neon sign, a water tank and a stack of logs, each on
 * its lot, and how each comes down across the road. A body is one geometry of up to `MAX_PIECES` rigid pieces; the shader
 * moves them by a matrix each, so a standing one and a falling one are both a single draw call. Where a piece is
 * depends on `breaker.t` alone (`piecePose`), and so do the dust, the sparks and the water.
 *
 * A body's frame: +z across the road, x along it, the origin on the ground at the middle of its foot.
 */

import * as THREE from 'three';
import { BREAKER_KINDS, FALL } from './breakers.js';
import { makeRng } from '../core/rng.js';
import { FONT } from '../render/fonts.js';
import { psxFlare, psxLambert, psxUniforms } from '../render/psx.js';
import { canvasTexture, flareTexture, makeCanvas } from '../render/textures.js';

/** @typedef {import('./breakers.js').Breaker} Breaker */
/** @typedef {keyof typeof BREAKER_KINDS} Kind */
/** @typedef {[number, number, number]} V3 */
/**
 * A rigid piece: `c` its middle as it stands; it comes to lie at `to` (x in meters, z as a share of the way across the road) turned by `yaw`, after
 * `lay` turned it about its own height so that its flat side is down, gone over by `tip` (a quarter turn, or half a turn for what is flat
 * already) and beaten down to `crush` of its height. A piece that stays is what holds the logs.
 * @typedef {{ how: 'topple' | 'roll' | 'stay', c: V3, to: [number, number], yaw: number, lay: number, tip: number, crush: number, delay: number, hop: number, r: number }} Piece
 */
/** @typedef {{ x: number, y: number, z: number, color: number, size: number, rate: number, phase: number }} Lamp in the body's frame; a rate of 0 burns steadily */
/** @typedef {{ geo: THREE.BufferGeometry, pieces: Piece[], lamps: Lamp[] }} Body */

/** The most pieces a body may have: matrices in the shader. */
export const MAX_PIECES = 24;
/** Bodies and lots farther than this are hidden, meters. */
const FAR = 350;
/** Seconds the rubble takes to sink after `FALL.gone`. */
const SINK = 2;
/** The lot: along the road, away from it, and how far its road-side edge stands before the body. */
const LOT = { w: 14, d: 8, front: 0.6 };
/** From the lot's edge to the road's. */
const GAP = 0.4;
/** Blinks a second of the warning lamps. */
const BLINK = 1.1;

/* ---------------------------------------------------------------- the picture sheet */

const SHEET = { w: 1024, h: 1280, tile: 256 };
/** Column, row and size in tiles. */
const TILES = {
  plain: [0, 0, 1, 1], rust: [1, 0, 1, 1], plank: [2, 0, 1, 1], net: [3, 0, 1, 1],
  safety: [0, 1, 2, 1], safetyTall: [2, 1, 1, 2], hazard: [3, 1, 1, 1], gravel: [3, 2, 1, 1],
  town: [0, 2, 2, 1],
  pa: [0, 3, 1, 1], chi: [1, 3, 1, 1], n: [2, 3, 1, 1], ko: [3, 3, 1, 1],
  parlor: [0, 4, 2, 1], cut: [2, 4, 1, 1], bark: [3, 4, 1, 1],
};
/** @typedef {keyof typeof TILES} Tile */

/** @param {Tile} name @returns {[number, number, number, number]} u0, v0, u1, v1 */
function tileUv(name) {
  const [c, r, w, h] = TILES[name];
  const e = 3;
  return [(c * SHEET.tile + e) / SHEET.w, 1 - ((r + h) * SHEET.tile - e) / SHEET.h, ((c + w) * SHEET.tile - e) / SHEET.w, 1 - (r * SHEET.tile + e) / SHEET.h];
}

/** Paints one tile at the origin. @param {CanvasRenderingContext2D} g @param {Tile} name @param {number} w @param {number} h */
export function drawBreakerTile(g, name, w, h) {
  const rng = makeRng(8200 + Object.keys(TILES).indexOf(name) * 71);
  const fill = (/** @type {string} */ c, x = 0, y = 0, ww = w, hh = h) => {
    g.fillStyle = c;
    g.fillRect(x, y, ww, hh);
  };
  const specks = (/** @type {number} */ n, /** @type {string[]} */ colors, /** @type {number} */ s0, /** @type {number} */ s1, tall = 1) => {
    for (let i = 0; i < n; i++) {
      const s = rng.range(s0, s1);
      fill(rng.pick(colors), rng.next() * w, rng.next() * h, s, s * tall);
    }
  };
  const text = (/** @type {string} */ str, /** @type {number} */ size, /** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ color) => {
    g.font = `bold ${size}px ${FONT.jp}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(str, x, y);
  };
  const cross = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ s) => {
    fill('#0c8a3c', x - s / 6, y - s / 2, s / 3, s);
    fill('#0c8a3c', x - s / 2, y - s / 6, s, s / 3);
  };
  const neon = (/** @type {string} */ str, /** @type {number} */ size, /** @type {string} */ halo, /** @type {string} */ core) => {
    fill('#1a0a1c');
    g.save();
    g.font = `bold ${size}px ${FONT.jp}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = halo;
    g.lineWidth = size * 0.1;
    g.strokeText(str, w / 2, h / 2 + 4);
    g.fillStyle = core;
    g.fillText(str, w / 2, h / 2 + 4);
    g.restore();
  };
  if (name === 'plain') {
    fill('#f2f2f0');
    specks(160, ['rgba(120,116,108,0.22)', 'rgba(255,255,255,0.5)'], 2, 9, 3);
  } else if (name === 'rust') {
    fill('#a9b4b0');
    specks(120, ['rgba(255,255,255,0.12)', 'rgba(60,70,70,0.12)'], 4, 26, 2);
    specks(150, ['rgba(140,66,26,0.5)', 'rgba(104,44,18,0.55)', 'rgba(170,92,40,0.4)'], 2, 13, 4);
    fill('rgba(104,44,18,0.6)', 0, h - 22, w, 22);
    fill('rgba(140,66,26,0.45)', 0, 0, w, 9);
  } else if (name === 'plank') {
    for (let i = 0; i < 5; i++) {
      fill(['#c8a470', '#b8925e', '#d0ae7c', '#ae8852', '#c09a66'][i], 0, (i * h) / 5, w, h / 5 - 3);
      for (let k = 0; k < 14; k++) fill('rgba(80,52,24,0.25)', rng.next() * w, (i * h) / 5 + rng.next() * (h / 5 - 6), rng.range(20, 90), 1.5);
    }
  } else if (name === 'net') {
    if (typeof g.clearRect === 'function') g.clearRect(0, 0, w, h);
    const n = 16;
    const s = w / n;
    for (let i = 0; i < n; i++) {
      fill('#e6eee6', 0, i * s, w, s * 0.5);
      fill('#cfdccf', i * s, 0, s * 0.5, h);
    }
    for (const at of [0, 0.5]) {
      fill('#ffffff', 0, at * h, w, 8);
      fill('#ffffff', at * w, 0, 8, h);
    }
  } else if (name === 'safety') {
    fill('#f4f4ee');
    fill('#0c8a3c', 0, 0, w, 16);
    fill('#0c8a3c', 0, h - 16, w, 16);
    cross(58, h / 2, 88);
    text('安全第一', 94, w / 2 + 48, h / 2 + 6, '#17181a');
  } else if (name === 'safetyTall') {
    fill('#f4f4ee');
    fill('#0c8a3c', 0, 0, 14, h);
    fill('#0c8a3c', w - 14, 0, 14, h);
    cross(w / 2, 62, 84);
    [...'安全第一'].forEach((c, i) => text(c, 98, w / 2, 160 + i * 98, '#17181a'));
  } else if (name === 'hazard') {
    fill('#f0b400');
    g.fillStyle = '#17171a';
    for (let i = -4; i < 8; i++) {
      g.beginPath();
      g.moveTo(i * 64, h);
      g.lineTo(i * 64 + 32, h);
      g.lineTo(i * 64 + 32 + h / 2, 0);
      g.lineTo(i * 64 + h / 2, 0);
      g.closePath();
      g.fill();
    }
    if (typeof g.clearRect === 'function') specks(60, ['rgba(60,50,40,0.25)'], 2, 10);
  } else if (name === 'gravel') {
    fill('#8b8577');
    specks(1500, ['#7d776a', '#989182', '#847e70', '#a19a8a', '#746e62'], 2, 7);
    for (const x of [w * 0.28, w * 0.7]) fill('rgba(60,54,46,0.22)', x, 0, 26, h);
  } else if (name === 'town') {
    fill('#a9b4b0');
    specks(130, ['rgba(140,66,26,0.4)', 'rgba(104,44,18,0.45)'], 2, 12, 4);
    text('黒潮町', 128, w / 2, h * 0.4, '#1d3f6a');
    text('水道', 62, w / 2, h * 0.82, '#1d3f6a');
  } else if (name === 'pa') neon('パ', 218, '#ff2f7a', '#fff2f6');
  else if (name === 'chi') neon('チ', 218, '#ff2f7a', '#fff2f6');
  else if (name === 'n') neon('ン', 218, '#ff2f7a', '#fff2f6');
  else if (name === 'ko') neon('コ', 218, '#ff2f7a', '#fff2f6');
  else if (name === 'parlor') neon('ホテル黒潮', 98, '#1fb4ff', '#f2fbff');
  else if (name === 'cut') {
    fill('#5a3a22');
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i === 0 ? '#d9b07a' : i % 2 ? '#f6e2b8' : '#dcb880';
      g.beginPath();
      g.arc(w / 2, h / 2, w * (0.47 - i * 0.05), 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#b87848';
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.05, 0, Math.PI * 2);
    g.fill();
  } else {
    fill('#7a5136');
    for (let i = 0; i < 210; i++) fill(rng.pick(['#5b3a26', '#94674a', '#a9795a', '#43291a']), rng.next() * w, rng.next() * h, rng.range(40, 150), rng.range(2, 6));
  }
}

/** @type {THREE.Texture | null} */
let sheet = null;

function breakerSheet() {
  if (!sheet) {
    const c = makeCanvas(SHEET.w, SHEET.h);
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    for (const [name, [col, row, w, h]] of Object.entries(TILES)) {
      g.save();
      g.translate(col * SHEET.tile, row * SHEET.tile);
      g.beginPath();
      g.rect(0, 0, w * SHEET.tile, h * SHEET.tile);
      g.clip();
      drawBreakerTile(g, /** @type {Tile} */ (name), w * SHEET.tile, h * SHEET.tile);
      g.restore();
    }
    sheet = canvasTexture(c, { smooth: true });
  }
  return sheet;
}

/* ---------------------------------------------------------------- building the bodies */

const STEEL = 0xaab0b6;
const NET = 0x3aa866;
const DARK = 0x2c2e34;
const RED = 0xff2418;
const AMBER = 0xffa01c;
/** How strongly a lamp's lens, a neon letter and a bulb shine. */
const SHINE = { lamp: 3.2, neon: 0.8, bulb: 1.8 };

/** Collects a body's triangles, piece by piece. */
class Maker {
  constructor() {
    /** @type {number[]} */
    this.pos = [];
    /** @type {number[]} */
    this.nrm = [];
    /** @type {number[]} */
    this.col = [];
    /** @type {number[]} */
    this.uv = [];
    /** @type {number[]} */
    this.glow = [];
    /** @type {number[]} */
    this.of = [];
    /** @type {Piece[]} */
    this.pieces = [];
    /** @type {Lamp[]} */
    this.lamps = [];
    this.color = new THREE.Color();
    /** Strength, blinks a second and phase of what is laid down next. @type {V3} */
    this.shine = [0, 0, 0];
  }

  /** Begins a piece. @param {V3} c @param {[number, number]} to @param {Partial<Piece>} [o] */
  piece(c, to, o = {}) {
    this.pieces.push({ how: 'topple', c, to, yaw: 0, lay: 0, tip: Math.PI / 2, crush: 1, delay: 0, hop: 0.3, r: 0, ...o });
  }

  /** @param {V3} p @param {V3} n @param {number} u @param {number} v @param {number} [shade] */
  vert(p, n, u, v, shade = 1) {
    this.pos.push(...p);
    this.nrm.push(...n);
    this.col.push(this.color.r * shade, this.color.g * shade, this.color.b * shade);
    this.uv.push(u, v);
    this.glow.push(...this.shine);
    this.of.push(Math.max(0, this.pieces.length - 1));
  }

  /**
   * A flat face a, b, c, d, counter-clockwise from outside, showing a tile, the first corner at the tile's lower left.
   * @param {V3} a @param {V3} b @param {V3} c @param {V3} d @param {Tile} tile @param {number} color
   * @param {[number, number, number, number]} [part] the share of the tile it shows
   */
  face(a, b, c, d, tile, color, part = [0, 0, 1, 1]) {
    const [u0, v0, u1, v1] = tileUv(tile);
    const [p0, q0, p1, q1] = part;
    const [ua, ub] = [u0 + (u1 - u0) * p0, u0 + (u1 - u0) * p1];
    const [va, vb] = [v0 + (v1 - v0) * q0, v0 + (v1 - v0) * q1];
    // By its diagonals: a triangle comes as a face with two corners in one place, any two.
    const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const m = /** @type {V3} */ ([n[0] / l, n[1] / l, n[2] / l]);
    this.color.set(color);
    for (const [p, u, v] of /** @type {[V3, number, number][]} */ ([[a, ua, va], [b, ub, va], [c, ub, vb], [a, ua, va], [c, ub, vb], [d, ua, vb]])) this.vert(p, m, u, v);
  }

  /** @param {V3} c its middle @param {V3} s its size @param {Tile} tile @param {number} color @param {{ ends?: Tile, front?: Tile, endGlow?: number }} [o] other tiles for the x faces and the +z face */
  box(c, s, tile, color, o = {}) {
    const [x0, y0, z0] = [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2];
    const [x1, y1, z1] = [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2];
    this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], o.front ?? tile, color);
    this.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], tile, color);
    this.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], o.ends ?? tile, color);
    this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], o.ends ?? tile, color);
    this.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], tile, color);
    this.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], tile, color);
  }

  /** A round bar. @param {V3} p0 @param {V3} p1 @param {number} r @param {number} color @param {number} [sides] @param {Tile} [tile] @param {Tile} [cap] @param {number} [r1] */
  bar(p0, p1, r, color, sides = 5, tile = 'plain', cap, r1 = r) {
    const t = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    const u = new THREE.Vector3(Math.abs(t.y) < 0.9 ? 0 : 1, Math.abs(t.y) < 0.9 ? 1 : 0, 0);
    const w = new THREE.Vector3().crossVectors(t, u).normalize();
    u.crossVectors(w, t);
    const [u0, v0, u1, v1] = tileUv(tile);
    this.color.set(color);
    const dir = (/** @type {number} */ i) => {
      const a = (i / sides) * Math.PI * 2;
      return /** @type {V3} */ ([u.x * Math.cos(a) + w.x * Math.sin(a), u.y * Math.cos(a) + w.y * Math.sin(a), u.z * Math.cos(a) + w.z * Math.sin(a)]);
    };
    const at = (/** @type {V3} */ p, /** @type {V3} */ n, /** @type {number} */ rr) => /** @type {V3} */ ([p[0] + n[0] * rr, p[1] + n[1] * rr, p[2] + n[2] * rr]);
    for (let i = 0; i < sides; i++) {
      const [a, b] = [dir(i), dir(i + 1)];
      const [va, vb] = [v0 + ((v1 - v0) * i) / sides, v0 + ((v1 - v0) * (i + 1)) / sides];
      this.vert(at(p0, a, r), a, u0, va);
      this.vert(at(p1, b, r1), b, u1, vb);
      this.vert(at(p1, a, r1), a, u1, va);
      this.vert(at(p0, a, r), a, u0, va);
      this.vert(at(p0, b, r), b, u0, vb);
      this.vert(at(p1, b, r1), b, u1, vb);
    }
    if (!cap) return;
    const [c0, d0, c1, d1] = tileUv(cap);
    this.color.set(0xd8d0c4);
    for (const s of [1, -1]) {
      const p = s > 0 ? p1 : p0;
      const n = /** @type {V3} */ ([t.x * s, t.y * s, t.z * s]);
      const rim = (/** @type {number} */ i) => {
        const a = (i / sides) * Math.PI * 2;
        this.vert(at(p, dir(i), s > 0 ? r1 : r), n, (c0 + c1) / 2 + ((c1 - c0) / 2) * Math.cos(a), (d0 + d1) / 2 + ((d1 - d0) / 2) * Math.sin(a));
      };
      for (let i = 0; i < sides; i++) {
        this.vert(p, n, (c0 + c1) / 2, (d0 + d1) / 2);
        rim(s > 0 ? i : i + 1);
        rim(s > 0 ? i + 1 : i);
      }
    }
  }

  /** A lamp: a glowing lens and, in the view, its flare. @param {V3} p @param {number} color @param {number} size @param {number} rate @param {number} phase */
  lamp(p, color, size, rate, phase) {
    this.box([p[0], p[1] - size * 0.9, p[2]], [size * 0.9, size * 0.5, size * 0.9], 'plain', DARK);
    this.shine = [SHINE.lamp, rate, phase];
    this.box(p, [size, size * 1.3, size], 'plain', color);
    this.shine = [0, 0, 0];
    this.lamps.push({ x: p[0], y: p[1], z: p[2], color, size: size * 9, rate, phase });
  }

  /** @returns {Body} */
  body() {
    const geo = new THREE.BufferGeometry();
    const set = (/** @type {string} */ k, /** @type {number[]} */ v, /** @type {number} */ n) => geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), n));
    set('position', this.pos, 3);
    set('normal', this.nrm, 3);
    set('color', this.col, 3);
    set('uv', this.uv, 2);
    set('aGlow', this.glow, 3);
    set('aPiece', this.of, 1);
    geo.computeBoundingSphere();
    return { geo, pieces: this.pieces, lamps: this.lamps };
  }
}

/** @param {Maker} m */
function buildScaffold(m) {
  const { w, h, d } = BREAKER_KINDS.scaffold;
  const [X, Z] = [w / 2 - 0.12, d / 2 - 0.12];
  const lift = h / 4;
  const cols = [-X, -X / 2, 0, X / 2, X];
  for (let k = 0; k < 4; k++) {
    for (const side of [0, 1]) {
      const y = k * lift;
      const at = cols.slice(side * 2, side * 2 + 3);
      m.piece([(at[0] + at[2]) / 2, y + lift / 2, 0], [(side ? 1 : -1) * (2.3 + (k % 2) * 0.5), 0.12 + k * 0.255 + side * 0.05], { yaw: (side ? 1 : -1) * [0.2, -0.45, 0.6, 0.35][k] + 0.12, tip: Math.PI / 2 + [0.12, -0.3, 0.22, 0.4][k] * (side ? 1 : -0.7), crush: [0.42, 0.36, 0.45, 0.6][k], delay: 0.05 * k, hop: 0.25 + 0.1 * k });
      const top = k === 3 ? h - 0.05 : y + lift;
      at.forEach((x, i) => {
        if (side && !i) return;
        for (const z of [-Z, Z]) m.bar([x, y, z], [x, top, z], 0.055, STEEL);
        m.bar([x, y + lift - 0.12, -Z], [x, y + lift - 0.12, Z], 0.045, STEEL, 4);
      });
      for (const z of [-Z, Z]) {
        m.bar([at[0], y + lift - 0.12, z], [at[2], y + lift - 0.12, z], 0.05, STEEL, 4);
        m.bar([at[0], y + 1.0, z], [at[2], y + 1.0, z], 0.04, STEEL, 4);
      }
      m.bar([at[0], y + 0.1, -Z], [at[1], y + lift - 0.15, -Z], 0.035, STEEL, 4);
      m.bar([at[2], y + 0.1, -Z], [at[1], y + lift - 0.15, -Z], 0.035, STEEL, 4);
      m.box([(at[0] + at[2]) / 2, y + lift - 0.05, -0.05], [at[2] - at[0], 0.07, d - 0.55], 'plank', 0xb8b0a4);
      // The net hangs outside on the street face and round the end, clear of the ground by a boot board.
      const [y0, y1] = [k ? y : 0.55, y + lift - 0.04];
      // The top lift is still open: the frame shows against the sky.
      if (k < 3) m.face([at[0], y0, Z + 0.08], [at[2], y0, Z + 0.08], [at[2], y1, Z + 0.08], [at[0], y1, Z + 0.08], 'net', NET);
      const end = side ? X + 0.08 : -X - 0.08;
      const [za, zb] = side ? [Z, -Z] : [-Z, Z];
      if (k < 3) m.face([end, y0, za], [end, y0, zb], [end, y1, zb], [end, y1, za], 'net', NET);
      if (!k) {
        m.box([(at[0] + at[2]) / 2, 0.28, Z + 0.07], [at[2] - at[0], 0.52, 0.05], 'hazard', 0xffffff);
        m.box([end, 0.28, 0], [0.05, 0.52, d - 0.24], 'hazard', 0xffffff);
      }
      if (k === 3) m.lamp([side ? X : -X, h - 0.1, Z], RED, 0.24, BLINK, side * 0.5);
    }
  }
  for (const s of [-1, 1]) {
    m.piece([s * (X + 0.13), lift * 2, 0], [s * 3.6, 0.55], { yaw: -s * 0.5, lay: (s * Math.PI) / 2, delay: 0.02, hop: 0.1 });
    const [za, zb] = s > 0 ? [0.95, -0.95] : [-0.95, 0.95];
    m.face([s * (X + 0.13), lift * 1.24, za], [s * (X + 0.13), lift * 1.24, zb], [s * (X + 0.13), lift * 2.76, zb], [s * (X + 0.13), lift * 2.76, za], 'safetyTall', 0xffffff);
  }
  m.piece([0, lift * 2.55, Z + 0.13], [0.4, 0.8], { yaw: 0.3, delay: 0.06, hop: 0.1 });
  m.face([-2.6, lift * 2.55 - 1.05, Z + 0.13], [2.6, lift * 2.55 - 1.05, Z + 0.13], [2.6, lift * 2.55 + 1.05, Z + 0.13], [-2.6, lift * 2.55 + 1.05, Z + 0.13], 'safety', 0xffffff);
}

/** Bulbs along an edge, each lit in its turn. @param {Maker} m @param {V3} a @param {V3} b @param {number} n @param {number} from */
function bulbs(m, a, b, n, from) {
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    m.shine = [SHINE.bulb, 1.6, 1 - ((from + i) % 4) / 4];
    m.box([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], [0.13, 0.13, 0.13], 'plain', 0xffc860);
  }
  m.shine = [0, 0, 0];
}

/** @param {Maker} m */
function buildSign(m) {
  const { w, h, d } = BREAKER_KINDS.sign;
  const D = d / 2 - 0.1;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.6);
    m.piece([x, 1.7, 0], [s * 3.2, 0.13], { yaw: s * 0.4, crush: 0.6, hop: 0.2 });
    const g = 0.42;
    for (const dx of [-g, g]) for (const z of [-D + 0.05, D - 0.05]) m.bar([x + dx, 0, z], [x + dx, 3.4, z], 0.07, STEEL);
    for (let k = 0; k < 4; k++) {
      const [y0, y1] = [k * 0.85, (k + 1) * 0.85];
      const f = k % 2 ? 1 : -1;
      for (const z of [-D + 0.05, D - 0.05]) m.bar([x - g * f, y0, z], [x + g * f, y1, z], 0.04, STEEL, 4);
      for (const dx of [-g, g]) m.bar([x + dx, y0, -D * f], [x + dx, y1, D * f], 0.04, STEEL, 4);
    }
    m.box([x, 0.2, 0], [1.15, 0.4, d - 0.1], 'plain', 0x8a8880);
    m.piece([s * w * 0.25, 4.2, 0], [s * 2.6, 0.36], { yaw: s * 0.34, tip: Math.PI / 2 + s * 0.16, crush: 0.7, delay: 0.02, hop: 0.3 });
    m.box([s * w * 0.25, 4.2, 0], [w / 2, 1.6, d - 0.5], 'plain', DARK);
    m.shine = [SHINE.neon, 0, 0];
    for (const z of [1, -1]) {
      const [xa, xb] = s * z > 0 ? [0, (s * w) / 2] : [(s * w) / 2, 0];
      const zz = z * (d / 2 - 0.23);
      m.face([xa, 3.5, zz], [xb, 3.5, zz], [xb, 4.9, zz], [xa, 4.9, zz], 'parlor', 0xffffff, s * z > 0 ? [0.5, 0.2, 1, 0.8] : [0, 0.2, 0.5, 0.8]);
    }
    m.shine = [0, 0, 0];
    for (const y of [3.45, 4.95]) bulbs(m, [0.2 * s, y, d / 2 - 0.2], [(s * w) / 2, y, d / 2 - 0.2], 7, s > 0 ? 0 : 2);
  }
  const names = /** @type {Tile[]} */ (['ko', 'n', 'chi', 'pa']);
  names.forEach((tile, k) => {
    const y = 5.1 + 1.55 * k + 0.775;
    m.piece([0, y, 0], [[-1.4, 1.3, -0.9, 1.6][k], 0.5 + k * 0.125], { yaw: [0.35, -0.7, 0.5, -0.3][k], tip: Math.PI / 2 + [0.1, -0.35, 0.3, 0.5][k], crush: [0.8, 0.7, 0.85, 0.75][k], delay: 0.03 * (k + 1), hop: 0.4 + 0.12 * k });
    m.box([0, y, 0], [1.5, 1.52, d - 0.12], 'plain', 0x9a1c4a);
    m.shine = [SHINE.neon, 0, 0];
    const [a, e] = [0.7, d / 2 - 0.12];
    for (const s of [1, -1]) {
      m.face([s * 0.765, y - a, s * e], [s * 0.765, y - a, -s * e], [s * 0.765, y + a, -s * e], [s * 0.765, y + a, s * e], tile, 0xffffff);
      m.face([-s * a, y - a, s * (d / 2 - 0.045)], [s * a, y - a, s * (d / 2 - 0.045)], [s * a, y + a, s * (d / 2 - 0.045)], [-s * a, y + a, s * (d / 2 - 0.045)], tile, 0xffffff);
    }
    m.shine = [0, 0, 0];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bulbs(m, [sx * 0.78, y - 0.77, sz * (d / 2 - 0.06)], [sx * 0.78, y + 0.77, sz * (d / 2 - 0.06)], 4, k * 4);
  });
  m.piece([0, 11.6, 0], [0.4, 0.95], { yaw: 0.7, tip: Math.PI * 0.96, delay: 0.15, hop: 0.6 });
  m.box([0, 11.42, 0], [1.9, 0.24, d - 0.1], 'plain', 0xd8a020);
  m.lamp([0, 11.78, 0], 0xff5aa0, 0.3, 0, 0);
  m.lamps.push({ x: 0, y: 8.2, z: 0, color: 0x70143a, size: 9, rate: 0, phase: 0 });
}

/** @param {Maker} m */
function buildTank(m) {
  const { w, h } = BREAKER_KINDS.tank;
  const deck = 5.9;
  const top = 9.5;
  const R = 2.25;
  const ring = (/** @type {number} */ i, /** @type {number} */ y, /** @type {number} */ r) => /** @type {V3} */ ([Math.sin((i / 12) * Math.PI * 2) * r, y, Math.cos((i / 12) * Math.PI * 2) * r]);
  const leg = (/** @type {number} */ sx, /** @type {number} */ sz, /** @type {number} */ y) => {
    const k = 1 - 0.28 * (y / deck);
    return /** @type {V3} */ ([sx * (w / 2 - 0.25) * k, y, sz * (w / 2 - 0.25) * k]);
  };
  [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([sx, sz], i, all) => {
    m.piece([sx * 1.9, deck / 2, sz * 1.9], [sx * 2.4, [0.24, 0.3, 0.52, 0.46][i]], { yaw: [0.5, -0.4, 0.3, -0.7][i], tip: Math.PI / 2 + 0.2, crush: 0.45, delay: 0.02 * i, hop: 0.3 });
    m.box([sx * (w / 2 - 0.3), 0.15, sz * (w / 2 - 0.3)], [0.6, 0.3, 0.6], 'plain', 0x8a8880);
    m.bar(leg(sx, sz, 0), leg(sx, sz, deck), 0.15, 0x8f9a98, 6, 'rust');
    const [nx, nz] = all[(i + 1) % 4];
    for (const [y0, y1] of [[0.3, 2.9], [2.9, deck - 0.2]]) {
      m.bar(leg(sx, sz, y0), leg(nx, nz, y1), 0.05, 0x9a7a62, 4, 'rust');
      m.bar(leg(nx, nz, y0), leg(sx, sz, y1), 0.05, 0x9a7a62, 4, 'rust');
      m.bar(leg(sx, sz, y1), leg(nx, nz, y1), 0.07, 0x9a7a62, 4, 'rust');
    }
  });
  m.piece([0, deck, 0], [0.3, 0.58], { yaw: 0.2, tip: Math.PI * 0.95, hop: 0.2 });
  for (let i = 0; i < 12; i++) {
    m.face([0, deck + 0.08, 0], ring(i, deck + 0.08, R + 0.45), ring(i + 1, deck + 0.08, R + 0.45), [0, deck + 0.08, 0], 'rust', 0xb0b4b0);
    m.face(ring(i, deck - 0.1, R + 0.45), ring(i + 1, deck - 0.1, R + 0.45), ring(i + 1, deck + 0.08, R + 0.45), ring(i, deck + 0.08, R + 0.45), 'rust', 0x8a7a6a);
    m.face([0, deck - 0.1, 0], ring(i + 1, deck - 0.1, R + 0.45), ring(i, deck - 0.1, R + 0.45), [0, deck - 0.1, 0], 'rust', 0x6a625a);
  }
  for (let k = 0; k < 6; k++) {
    const a = ((k * 2 + 1) / 12) * Math.PI * 2;
    m.piece([Math.sin(a) * R * 0.9, (deck + top) / 2, Math.cos(a) * R * 0.9], [[-1.7, 2.1, 2.3, 0.2, -2.3, -2][k], [0.86, 0.9, 0.66, 0.62, 0.68, 0.4][k]], { yaw: [0.4, -0.3, 0.9, 0.2, -0.8, 0.5][k], lay: -a, delay: 0.03, hop: 0.25 + 0.08 * (k % 3) });
    for (const i of [k * 2, k * 2 + 1]) {
      // The town's name twice round, on the sides that face along the road.
      const share = ((i + 5) % 6) / 4;
      if (share < 1) m.face(ring(i, deck, R), ring(i + 1, deck, R), ring(i + 1, top, R), ring(i, top, R), 'town', 0xffffff, [share, 0, share + 0.25, 1]);
      else m.face(ring(i, deck, R), ring(i + 1, deck, R), ring(i + 1, top, R), ring(i, top, R), 'rust', 0xffffff);
      for (const y of [deck + 0.5, top - 0.35]) m.face(ring(i, y, R + 0.04), ring(i + 1, y, R + 0.04), ring(i + 1, y + 0.14, R + 0.04), ring(i, y + 0.14, R + 0.04), 'rust', 0x8a6248);
    }
  }
  for (const s of [0, 1]) {
    m.piece([(s ? 1 : -1) * 1.0, top + 0.4, 0], [(s ? 1 : -1) * 1.8, 0.94 - s * 0.06], { yaw: s ? 0.6 : -0.4, tip: Math.PI * (s ? 1.06 : 0.12), delay: 0.08, hop: 0.5 });
    for (let i = s ? 0 : 6; i < (s ? 6 : 12); i++) {
      m.face(ring(i, top, R + 0.18), ring(i + 1, top, R + 0.18), [0, h - 0.5, 0], [0, h - 0.5, 0], 'rust', 0xa0584a);
      m.face(ring(i + 1, top, R + 0.18), ring(i, top, R + 0.18), [0, top, 0], [0, top, 0], 'rust', 0x6a4238);
    }
    if (s) m.lamp([0, h - 0.22, 0], RED, 0.3, BLINK * 0.7, 0);
  }
  m.piece([0, 4.9, -R - 0.35], [-0.6, 0.12], { yaw: 0.35, hop: 0.2 });
  for (const x of [-0.24, 0.24]) m.bar([x, 0.4, -R - 0.35], [x, top, -R - 0.35], 0.035, 0x9a8a7a, 4, 'rust');
  for (let y = 0.7; y < top; y += 0.42) m.bar([-0.24, y, -R - 0.35], [0.24, y, -R - 0.35], 0.025, 0x9a8a7a, 3, 'rust');
}

/** @param {Maker} m */
function buildLogs(m) {
  const { w, h, d } = BREAKER_KINDS.logs;
  const rng = makeRng(77);
  const r = 0.44;
  const base = 0.4;
  m.piece([0, base / 2, 0], [0, 0], { how: 'stay' });
  for (const x of [-3, 0, 3]) m.box([x, base / 2, 0], [0.3, base, d], 'plank', 0x9a7a58);
  for (const x of [-3.2, 3.2]) m.bar([x, 0, -d / 2 + 0.1], [x, h - 0.3, -d / 2 + 0.1], 0.11, 0x8a6a4a, 6, 'bark');
  const rows = [4, 3, 4, 3, 4];
  let k = 0;
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * r * 2.02;
      const y = base + r + row * r * 1.75;
      const len = rng.range(7.9, 8.7);
      const off = rng.range(-0.15, 0.15);
      // The higher a log lies, the farther it rolls: together they bar the whole road.
      const far = (k + rng.next()) / 18;
      m.piece([off, y, z], [rng.range(-1, 1), 0.05 + 0.95 * far], { how: 'roll', yaw: rng.range(-0.22, 0.22), delay: 0.1 * (1 - far), hop: 0.18 + 0.2 * rng.next(), r });
      m.bar([off - len / 2, y, z], [off + len / 2, y, z], r * rng.range(0.93, 1), 0xffffff, 9, 'bark', 'cut', r * rng.range(0.82, 0.92));
      k++;
    }
  });
  for (const s of [-1, 1]) {
    const x = s * 3.2;
    const z = d / 2 - 0.02;
    m.piece([x, h * 0.45, z], [s * 3.9, 0.3], { yaw: s * 0.8, hop: 0.35 });
    m.bar([x, 0, z], [x, h - 0.2, z], 0.12, 0xf0b400, 6);
    m.bar([x, 1.0, z], [x, 1.5, z], 0.125, DARK, 6);
    m.bar([x, 2.4, z], [x, 2.9, z], 0.125, DARK, 6);
    m.bar([x, h - 0.7, z + 0.05], [x - s * 1.6, h - 1.25, z + 0.12], 0.05, 0x6a6e74, 4);
    m.bar([x - s * 1.6, h - 1.25, z + 0.12], [0, h - 1.45, z + 0.14], 0.05, 0x6a6e74, 4);
  }
  m.piece([0, 1.75, d / 2 + 0.06], [0.8, 0.5], { yaw: 0.4, hop: 0.3 });
  m.box([0, 1.75, d / 2 + 0.06], [3.2, 0.7, 0.06], 'hazard', 0xffffff);
  // Boards on the ends too: that is the side a driver comes from.
  for (const s of [-1, 1]) {
    m.piece([s * (w / 2 - 0.02), 2.1, 0], [s * 4.2, 0.36], { yaw: s * 0.3, lay: (s * Math.PI) / 2, hop: 0.4 });
    m.box([s * (w / 2 - 0.02), 2.1, 0], [0.06, 0.8, 1.9], 'hazard', 0xffffff);
    m.lamp([s * (w / 2 - 0.06), 2.72, 0], AMBER, 0.2, BLINK, 0.25);
  }
}

const BUILD = { scaffold: buildScaffold, sign: buildSign, tank: buildTank, logs: buildLogs };
/** @type {Map<Kind, Body>} */
const bodies = new Map();

/** The body of a kind, built on first use. @param {Kind} kind @returns {Body} */
export function breakerBody(kind) {
  let b = bodies.get(kind);
  if (!b) {
    const m = new Maker();
    BUILD[kind](m);
    bodies.set(kind, (b = m.body()));
  }
  return b;
}

/* ---------------------------------------------------------------- the fall */

const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/**
 * How a piece is turned: `lay` about its own height, over by `tilt`, round by `yaw`, and with the road's slope.
 * @param {number} lay @param {number} tilt @param {number} yaw @param {number} slope @param {THREE.Quaternion} out
 */
function turn(lay, tilt, yaw, slope, out) {
  return out.setFromAxisAngle(Z, slope).multiply(_r.setFromAxisAngle(Y, yaw)).multiply(_r.setFromAxisAngle(X, tilt)).multiply(_r.setFromAxisAngle(Y, lay));
}

/**
 * Where each piece of a body comes to lie: `to`, moved so that all of it is on the ground and inside the zone the rules use
 * (x within `w / 2 + 1`, z from 0 to the far edge of the road, `reach` past the body's street face).
 * @param {Kind} kind @param {number} reach @param {number} slope rise of the road along x
 * @returns {V3[]}
 */
export function landing(kind, reach, slope) {
  const { geo, pieces } = breakerBody(kind);
  const half = BREAKER_KINDS[kind].w / 2 + 1;
  const zone = reach + BREAKER_KINDS[kind].d / 2;
  const pos = geo.attributes.position;
  const of = geo.attributes.aPiece;
  const lo = pieces.map(() => [Infinity, Infinity, Infinity]);
  const hi = pieces.map(() => [-Infinity, -Infinity, -Infinity]);
  const turns = pieces.map((p) => turn(p.lay, p.how === 'topple' ? p.tip : 0, p.yaw, 0, new THREE.Quaternion()));
  for (let i = 0; i < pos.count; i++) {
    const k = of.getX(i);
    const { c } = pieces[k];
    _v.set(pos.getX(i) - c[0], pos.getY(i) - c[1], pos.getZ(i) - c[2]).applyQuaternion(turns[k]);
    for (let a = 0; a < 3; a++) {
      lo[k][a] = Math.min(lo[k][a], _v.getComponent(a));
      hi[k][a] = Math.max(hi[k][a], _v.getComponent(a));
    }
  }
  const fit = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
  return pieces.map((p, k) => {
    if (p.how === 'stay') return p.c;
    const x = fit(p.to[0], -half - lo[k][0], half - hi[k][0]);
    const z = fit(p.to[1] * zone, -lo[k][2], zone - hi[k][2]);
    return [x, (p.how === 'roll' ? p.r : -lo[k][1] * p.crush) + x * slope, z];
  });
}

/**
 * Where a piece is `t` seconds after the hit (null: it stands), as the matrix that moves it from where it stands.
 * It goes over about the road-side edge of the body's foot, slowly at first and fast at the end, is on the road at `FALL.land`, bounces
 * once, lies until `FALL.gone` and sinks.
 * @param {Piece} p @param {V3} at where it comes to lie @param {number} foot z of the body's street face @param {number} slope @param {number | null} t @param {THREE.Matrix4} out
 */
export function piecePose(p, at, foot, slope, t, out) {
  if (t === null) return out.identity();
  const [cx, cy, cz] = p.c;
  const u = Math.min(1, Math.max(0, (t - FALL.lag - p.delay) / (FALL.land - FALL.lag - p.delay)));
  const shock = 0.05 * Math.exp(-7 * t) * Math.sin(t * 38);
  const tau = Math.min(1, Math.max(0, (t - FALL.land) / 0.4));
  let hop = p.hop * 4 * tau * (1 - tau);
  if (t > FALL.gone) hop -= 2.4 * Math.pow((t - FALL.gone) / SINK, 1.4);
  if (p.how === 'stay') return out.makeTranslation(0, Math.min(0, hop) * 2, 0);
  let crush = 1;
  if (p.how === 'roll') {
    const s = u * u * (3 - 2 * u);
    const drop = Math.pow(Math.max(0, (u - 0.2) / 0.8), 2);
    _q.setFromAxisAngle(Z, slope * s).multiply(_r.setFromAxisAngle(Y, p.yaw * s)).multiply(_r.setFromAxisAngle(X, ((at[2] - cz) * s) / p.r + shock));
    _v.set(cx + (at[0] - cx) * s, cy + (at[1] - cy) * drop + hop, cz + (at[2] - cz) * s);
  } else {
    const k = u * u * u;
    const tilt = (Math.PI / 2) * Math.pow(u, 2.4) + shock;
    const back = cz - foot;
    const [s, c] = [Math.sin(tilt), Math.cos(tilt)];
    const hit = Math.max(0, (u - 0.82) / 0.18);
    crush = 1 - (1 - p.crush) * hit * hit * (3 - 2 * hit);
    turn(p.lay * k, tilt + (p.tip - Math.PI / 2) * k + (tau < 1 ? 0.07 * Math.sin(Math.PI * tau) : 0), p.yaw * k, slope * k, _q);
    _v.set(cx + (at[0] - cx) * k, cy * c - back * s + (at[1] + back) * k + hop, foot + cy * s + back * c + (at[2] - foot - cy) * k);
  }
  return out.makeScale(1, crush, 1).multiply(_n.makeRotationFromQuaternion(_q)).setPosition(_v).multiply(_m.makeTranslation(-cx, -cy, -cz));
}

/** How bright a body's own lamps burn at `t`: the sign sputters as it goes and is dark on the road. @param {Kind} kind @param {number | null} t */
export function breakerPower(kind, t) {
  if (t === null) return 1;
  if (kind === 'sign') return t > FALL.land ? 0 : Math.sin(t * 61) + Math.sin(t * 37 + 1) > -0.2 ? 1.3 : 0.1;
  return kind === 'tank' && t > FALL.land ? 0 : 1;
}

/* ---------------------------------------------------------------- the lot */

/**
 * The lot under a body, in the body's frame: packed gravel at the road's height with a striped edge, an apron down to the shoulder, and a striped
 * board with a blinking amber lamp at each back corner.
 * @param {number} depth of the body @param {(x: number) => number} shoulder the road's edge, over the lot's height, along x
 * @returns {Body}
 */
function buildLot(depth, shoulder) {
  const m = new Maker();
  m.piece([0, 0, 0], [0, 0], { how: 'stay' });
  const z1 = depth / 2 + LOT.front;
  const z0 = z1 - LOT.d;
  const x1 = LOT.w / 2;
  const [nx, nz] = [4, 2];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const [xa, xb] = [-x1 + (LOT.w * i) / nx, -x1 + (LOT.w * (i + 1)) / nx];
      const [za, zb] = [z0 + (LOT.d * j) / nz, z0 + (LOT.d * (j + 1)) / nz];
      m.face([xa, 0, zb], [xb, 0, zb], [xb, 0, za], [xa, 0, za], 'gravel', 0xffffff);
    }
  }
  const band = 0.34;
  const y = 0.012;
  const strip = (/** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c, /** @type {V3} */ d) => m.face(a, b, c, d, 'hazard', 0xffffff, [0, 0, 1, 0.24]);
  for (let i = 0; i < 7; i++) {
    const [xa, xb] = [-x1 + i * 2, -x1 + (i + 1) * 2];
    strip([xa, y, z1], [xb, y, z1], [xb, y, z1 - band], [xa, y, z1 - band]);
    strip([xb, y, z0], [xa, y, z0], [xa, y, z0 + band], [xb, y, z0 + band]);
    // Down to the road's edge, and the side of the slab under it where the road lies lower.
    m.face([xa, shoulder(xa), z1 + GAP + 0.08], [xb, shoulder(xb), z1 + GAP + 0.08], [xb, 0, z1], [xa, 0, z1], 'gravel', 0xc8c4bc, [0, 0, 0.5, 0.12]);
  }
  for (let j = 0; j < 4; j++) {
    const [za, zb] = [z0 + band + (j * (LOT.d - band * 2)) / 4, z0 + band + ((j + 1) * (LOT.d - band * 2)) / 4];
    strip([x1, y, zb], [x1, y, za], [x1 - band, y, za], [x1 - band, y, zb]);
    strip([-x1, y, za], [-x1, y, zb], [-x1 + band, y, zb], [-x1 + band, y, za]);
  }
  const skirt = -0.7;
  const wall = (/** @type {V3} */ a, /** @type {V3} */ b) => m.face([a[0], skirt, a[2]], [b[0], skirt, b[2]], b, a, 'gravel', 0x9a958a, [0, 0, 1, 0.12]);
  wall([x1, 0, z0], [-x1, 0, z0]);
  wall([x1, 0, z1], [x1, 0, z0]);
  wall([-x1, 0, z0], [-x1, 0, z1]);
  for (const s of [-1, 1]) {
    const [x, z] = [s * (x1 - 0.35), z0 + 0.45];
    m.bar([x, 0, z], [x, 1.75, z], 0.05, STEEL);
    m.box([x, 1.15, z], [0.07, 0.75, 1.1], 'hazard', 0xffffff);
    m.lamp([x, 1.97, z], AMBER, 0.28, BLINK, s > 0 ? 0 : 0.5);
  }
  return m.body();
}

/* ---------------------------------------------------------------- dust, sparks, water */

const FX_VERT = /* glsl */ `
uniform float uT;
uniform float uLines;
attribute vec3 aVel;
attribute vec4 aLife;
attribute vec4 aLook;
attribute vec4 aTint;
varying vec4 vTint;
varying float vSoft;
varying float vSeed;
void main() {
  float age = uT - aLife.x;
  float u = age / aLife.y;
  float drag = aLife.w;
  float run = drag > 0.0 ? (1.0 - exp(-drag * max(age, 0.0))) / drag : age;
  vec3 p = position + aVel * run - vec3(0.0, 0.5 * aLife.z * age * age, 0.0);
  p.y = max(p.y, 0.05);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = u < 0.0 || u > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  float size = mix(aLook.x, aLook.y, sqrt(clamp(u, 0.0, 1.0)));
  gl_PointSize = min(uLines * 0.6, size * projectionMatrix[1][1] * uLines * 0.5 / max(-mv.z, 0.1));
  vTint = vec4(aTint.rgb, aTint.a * pow(1.0 - clamp(u, 0.0, 1.0), 1.1) * min(1.0, u * 10.0) * smoothstep(0.6, 3.0, -mv.z));
  vSoft = aLook.z;
  vSeed = aLook.w;
}`;

const FX_FRAG = /* glsl */ `
uniform float uLamp;
varying vec4 vTint;
varying float vSoft;
varying float vSeed;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  vec2 q = mat2(cos(vSeed), sin(vSeed), -sin(vSeed), cos(vSeed)) * p * 7.0;
  float n = 0.5 + 0.25 * (sin(q.x * 1.7 + 1.3 * sin(q.y * 1.9 + vSeed)) + sin(q.y * 2.3 + 1.6 * sin(q.x * 1.4)));
  float puff = (1.0 - smoothstep(0.0, 1.0, d + (n - 0.5) * 0.5)) * mix(0.55, 1.0, n);
  float a = vTint.a * mix(1.0 - smoothstep(0.7, 1.0, d), puff, min(1.0, vSoft));
  if (a < 0.01) discard;
  // A spark (soft under 0) only adds light; dust and chips have none of their own.
  vec3 c = vSoft < 0.0 ? vTint.rgb : vTint.rgb * mix(1.0, 0.3, uLamp);
  gl_FragColor = vec4(c * a, vSoft < 0.0 ? 0.0 : a);
}`;

/**
 * Everything small that flies, as points whose way through the air the shader works out from \`t\`.
 * @param {Kind} kind @param {number} reach
 */
function buildFx(kind, reach) {
  const rng = makeRng(kind.length * 131 + 9);
  const { w, d } = BREAKER_KINDS[kind];
  /** @type {number[][]} */
  const [pos, vel, life, look, tint] = [[], [], [], [], []];
  const put = (/** @type {number[]} */ p, /** @type {number[]} */ v, /** @type {number[]} */ l, /** @type {number[]} */ s, /** @type {number[]} */ c) => {
    pos.push(...p);
    vel.push(...v);
    life.push(...l);
    look.push(...s, rng.range(0, 6));
    tint.push(...c);
  };
  const [dust, chip] = { scaffold: [[0.6, 0.57, 0.5], [0.7, 0.55, 0.36]], sign: [[0.5, 0.48, 0.46], [0.5, 0.3, 0.36]], tank: [[0.56, 0.57, 0.58], [0.45, 0.28, 0.18]], logs: [[0.55, 0.46, 0.36], [0.62, 0.42, 0.24]] }[kind];
  const land = FALL.land;
  const far = reach + d / 2;
  const across = () => rng.range(-w / 2 - 0.5, w / 2 + 0.5);
  for (let i = 0; i < 16; i++) put([across() * 0.8, rng.range(0.2, 1), d / 2], [rng.range(-2, 2), rng.range(0.5, 2), rng.range(0, 3)], [0, rng.range(0.7, 1.2), 0, 2], [0.7, 2.6, 1], [...dust, 0.4]);
  for (let i = 0; i < 26; i++) put([across() * 0.8, rng.range(0.3, 2), d / 2], [rng.range(-5, 5), rng.range(2, 7), rng.range(1, 8)], [rng.range(0, 0.08), rng.range(0.6, 1), 9.8, 0], [0.14, 0.1, 0], [...chip, 1]);
  for (let i = 0; i < 64; i++) {
    const [x, z] = [across(), rng.range(0.5, far)];
    const side = Math.sign(x) || 1;
    put([x, 0.3, z], [side * rng.range(1, 7), rng.range(0.4, 2.2), rng.range(-1.5, 2.5)], [land + rng.range(0, 0.12), rng.range(1.5, 2.8), 0, 2.2], [1.6, rng.range(3.8, 6), 1], [...dust, kind === 'tank' ? 0.3 : 0.6]);
  }
  for (let i = 0; i < 48; i++) put([across(), 0.3, rng.range(0.5, far)], [rng.range(-6, 6), rng.range(3, 9), rng.range(-3, 4)], [land + rng.range(0, 0.06), rng.range(0.7, 1.4), 9.8, 0], [rng.range(0.1, 0.22), 0.08, 0], [...chip, 1]);
  if (kind === 'sign') {
    for (let i = 0; i < 30; i++) put([rng.range(-3, 3), rng.range(2.5, 4), 0], [rng.range(-5, 5), rng.range(0, 5), rng.range(0, 6)], [rng.range(0, 0.4), rng.range(0.4, 0.8), 9.8, 0], [0.24, 0.1, -1], [4, 2.4, 1, 1]);
    for (let i = 0; i < 90; i++) put([across() * 0.7, 0.3, rng.range(3, far)], [rng.range(-8, 8), rng.range(2, 9), rng.range(-6, 6)], [land + rng.range(0, 0.5) * rng.next(), rng.range(0.5, 1.3), 9.8, 0], [0.26, 0.1, -1], [4, rng.range(1.8, 2.8), 0.9, 1]);
  }
  if (kind === 'tank') {
    const water = [0.62, 0.72, 0.78];
    for (let i = 0; i < 26; i++) put([rng.range(-1.5, 1.5), rng.range(5, 8), rng.range(1, 3)], [rng.range(-2, 2), rng.range(-1, 2), rng.range(2, 7)], [rng.range(0.35, 0.85), rng.range(0.5, 0.9), 9.8, 0], [0.4, 1.3, 1], [...water, 0.5]);
    for (let i = 0; i < 110; i++) {
      const a = rng.range(0, Math.PI * 2);
      const v = rng.range(3, 10);
      put([across() * 0.6, 0.4, far * rng.range(0.55, 0.95)], [Math.sin(a) * v, rng.range(2, 8.5), Math.cos(a) * v * 0.7], [land - 0.08 + rng.range(0, 0.15), rng.range(0.8, 1.7), 9.8, 0], [0.7, rng.range(1.4, 3), 1], [...water, 0.8]);
    }
  }
  const geo = new THREE.BufferGeometry();
  const set = (/** @type {string} */ k, /** @type {number[]} */ v, /** @type {number} */ n) => geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), n));
  set('position', pos, 3);
  set('aVel', vel, 3);
  set('aLife', life, 4);
  set('aLook', look, 4);
  set('aTint', tint, 4);
  return geo;
}

/** A sheet of water: thick in the middle, thinning to a ragged edge. */
function waterTexture() {
  const c = makeCanvas(256, 256);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(31);
  for (let i = 0; i < 150; i++) {
    const a = i * 2.4;
    const r = 98 * Math.sqrt(i / 150);
    const [x, y, s] = [128 + Math.cos(a) * r, 128 + Math.sin(a) * r, rng.range(9, 34) * (1.1 - r / 160)];
    const soft = g.createRadialGradient(x, y, 0, x, y, s);
    soft.addColorStop(0, 'rgba(255,255,255,0.6)');
    soft.addColorStop(0.75, 'rgba(255,255,255,0.45)');
    soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  return canvasTexture(c, { smooth: true });
}

/* ---------------------------------------------------------------- the view */

/** @param {THREE.Matrix4[]} pieces @param {{ value: number }} power @param {{ value: number }} time */
function bodyMaterial(pieces, power, time) {
  const mat = psxLambert({ map: breakerSheet(), alphaTest: 0.4, vertexColors: true, side: THREE.DoubleSide, baked: true });
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    patch.call(mat, shader, renderer);
    Object.assign(shader.uniforms, { uPieces: { value: pieces }, uPower: power, uTime: time });
    shader.vertexShader = `attribute float aPiece;\nattribute vec3 aGlow;\nuniform mat4 uPieces[${MAX_PIECES}];\nuniform float uPower;\nuniform float uTime;\nvarying float vGlow;\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 piece = uPieces[int(aPiece + 0.5)];\nobjectNormal = mat3(piece) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (piece * vec4(transformed, 1.0)).xyz;\nvGlow = aGlow.x * uPower * (aGlow.y > 0.0 ? 0.06 + 0.94 * step(fract(uTime * aGlow.y + aGlow.z), 0.5) : 1.0);');
    shader.fragmentShader = `varying float vGlow;\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  mat.customProgramCacheKey = () => 'psx-breaker';
  return mat;
}

/** @typedef {{ mats: THREE.Matrix4[], power: { value: number }, material: THREE.Material, at: V3[], fx: THREE.Points, water: THREE.Mesh | null, last: number }} Falling */
/** @typedef {{ b: Breaker, root: THREE.Group, body: THREE.Mesh, lot: THREE.Mesh, slope: number, sunk: number, falling: Falling | null }} Shown */

export class BreakerView {
  /**
   * @param {Breaker[]} list
   * @param {unknown} [grid] the world's light grid; the bodies read the light pools in their shader instead
   * @param {{ roads: import('./roads.js').RoadNetwork } | null} [ground] for how each road climbs past its lot; level without it
   */
  constructor(list, grid, ground = null) {
    void grid;
    this.group = new THREE.Group();
    this.group.name = 'breakers';
    this.roads = ground?.roads;
    this.time = { value: 0 };
    this.lit = -1;
    /** @type {THREE.Texture | null} */
    this.waterMap = null;
    /** @type {{ shown: Shown, own: boolean, x: number, y: number, z: number, color: THREE.Color, size: number, rate: number, phase: number }[]} */
    this.lamps = [];
    const still = Array.from({ length: MAX_PIECES }, () => new THREE.Matrix4());
    this.material = list.length ? bodyMaterial(still, { value: 1 }, this.time) : null;
    this.fxMaterial = new THREE.ShaderMaterial({
      uniforms: { uT: { value: -1 }, uLines: psxUniforms.uLines, uLamp: psxUniforms.uLamp },
      vertexShader: FX_VERT, fragmentShader: FX_FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    /** @type {Shown[]} */
    this.shown = list.map((b) => this.place(b));
    const quad = new THREE.PlaneGeometry(1, 1);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.lamps.length) * 3), 3);
    quad.setAttribute('aDir', this.dir);
    this.flares = new THREE.InstancedMesh(quad, psxFlare(flareTexture(), FAR), Math.max(1, this.lamps.length));
    this.flares.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.lamps.length) * 3), 3);
    this.flares.frustumCulled = false;
    this.flares.renderOrder = 2;
    this.flares.count = 0;
    this.flares.name = 'breaker-flares';
    this.group.add(this.flares);
    // Drawn far under the map for the first frames, so their shaders are compiled before the first hit.
    this.warm = list.length ? 3 : 0;
    /** @type {THREE.Object3D[]} */
    this.warming = [];
    if (this.warm) {
      const probe = new THREE.Group();
      probe.position.y = -900;
      const water = this.water();
      const fx = new THREE.Points(buildFx('logs', 10), this.fxMaterial);
      fx.frustumCulled = water.frustumCulled = false;
      probe.add(water, fx);
      this.group.add(probe);
      this.warming.push(probe);
    }
  }

  /** @param {Breaker} b @returns {Shown} */
  place(b) {
    const { d } = BREAKER_KINDS[b.kind];
    const root = new THREE.Group();
    root.position.set(b.x, b.y, b.z);
    root.rotation.y = b.yaw;
    const { s } = b;
    const road = this.roads?.byId.get(b.road);
    let slope = 0;
    /** @type {(x: number) => number} */
    let shoulder = () => -0.02;
    if (road) {
      const q = road.path.sample(s);
      const sign = Math.sign(q.tx * Math.cos(b.yaw) - q.tz * Math.sin(b.yaw)) || 1;
      slope = Math.max(-0.2, Math.min(0.2, ((road.heightAt(s + 5) - road.heightAt(s - 5)) / 10) * sign));
      shoulder = (x) => road.heightAt(s + x * sign) - b.y - 0.02;
    }
    const mat = /** @type {THREE.Material} */ (this.material);
    const kind = breakerBody(b.kind);
    const lotBody = buildLot(d, shoulder);
    const body = new THREE.Mesh(kind.geo, mat);
    const lot = new THREE.Mesh(lotBody.geo, mat);
    body.name = `breaker-${b.kind}`;
    lot.name = 'breaker-lot';
    // It stands level on a lot that climbs: as deep as its lower foot needs, until it falls.
    const sunk = (-Math.abs(slope) * BREAKER_KINDS[b.kind].w) / 2;
    body.position.y = sunk;
    root.add(body, lot);
    this.group.add(root);
    root.updateMatrixWorld(true);
    /** @type {Shown} */
    const shown = { b, root, body, lot, slope, sunk, falling: null };
    for (const [own, lamps] of /** @type {[boolean, Lamp[]][]} */ ([[true, kind.lamps], [false, lotBody.lamps]])) {
      for (const l of lamps) {
        const p = new THREE.Vector3(l.x, l.y, l.z).applyMatrix4(root.matrixWorld);
        this.lamps.push({ shown, own, x: p.x, y: p.y, z: p.z, color: new THREE.Color(l.color), size: l.size, rate: l.rate, phase: l.phase });
      }
    }
    return shown;
  }

  water() {
    this.waterMap ??= waterTexture();
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    return new THREE.Mesh(geo, psxLambert({ map: this.waterMap, color: 0xc4d4dc, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, baked: true, wet: true }));
  }

  /** @param {Shown} s */
  startFall(s) {
    const { b, root, slope } = s;
    const mats = Array.from({ length: MAX_PIECES }, () => new THREE.Matrix4());
    const power = { value: 1 };
    const material = bodyMaterial(mats, power, this.time);
    const fxMat = this.fxMaterial.clone();
    fxMat.uniforms = { uT: { value: 0 }, uLines: psxUniforms.uLines, uLamp: psxUniforms.uLamp };
    const fx = new THREE.Points(buildFx(b.kind, b.reach), fxMat);
    fx.frustumCulled = false;
    fx.renderOrder = 3;
    const water = b.kind === 'tank' ? this.water() : null;
    root.add(fx);
    if (water) {
      water.rotation.z = slope;
      root.add(water);
    }
    s.body.material = material;
    s.body.position.y = 0;
    s.body.frustumCulled = false;
    s.falling = { mats, power, material, at: landing(b.kind, b.reach, slope), fx, water, last: -1 };
  }

  /** @param {Shown} s */
  endFall(s) {
    const f = /** @type {Falling} */ (s.falling);
    s.falling = null;
    s.body.material = /** @type {THREE.Material} */ (this.material);
    s.body.position.y = s.sunk;
    s.body.frustumCulled = true;
    f.material.dispose();
    f.fx.geometry.dispose();
    /** @type {THREE.Material} */ (f.fx.material).dispose();
    s.root.remove(f.fx);
    if (f.water) {
      s.root.remove(f.water);
      f.water.geometry.dispose();
      /** @type {THREE.Material} */ (f.water.material).dispose();
    }
  }

  /** @param {Shown} s */
  stepFall(s) {
    const { b, slope } = s;
    const t = /** @type {number} */ (b.t);
    const f = /** @type {Falling} */ (s.falling);
    s.body.visible = t < FALL.gone + SINK;
    f.fx.visible = t < FALL.land + 4;
    /** @type {THREE.ShaderMaterial} */ (f.fx.material).uniforms.uT.value = t;
    f.power.value = breakerPower(b.kind, t);
    const settled = FALL.land + 0.5;
    const lying = t > settled && t < FALL.gone;
    if (s.body.visible && !(lying && f.last > settled && f.last < FALL.gone)) {
      const { d } = BREAKER_KINDS[b.kind];
      breakerBody(b.kind).pieces.forEach((p, i) => {
        // It starts from where it stood, sunk into a lot that climbs, and what falls comes to lie on the road.
        const fallen = p.how === 'stay' ? 0 : Math.min(1, Math.max(0, (t - FALL.lag) / (FALL.land - FALL.lag)));
        piecePose(p, f.at[i], d / 2, slope, t, f.mats[i]).elements[13] += s.sunk * (1 - fallen);
      });
    }
    f.last = t;
    if (f.water) {
      const run = Math.min(1, Math.max(0, (t - FALL.land + 0.1) / 1.3));
      const grown = 1 - (1 - run) ** 3;
      f.water.visible = run > 0 && t < FALL.gone;
      f.water.scale.set(5 + 17 * grown, 1, 4 + (b.reach + 3) * grown);
      f.water.position.set(0, 0.05, b.reach * (0.7 - 0.16 * grown));
      /** @type {THREE.Material} */ (f.water.material).opacity = Math.min(1, run * 4) * Math.min(1, (FALL.gone - t) / 6);
    }
  }

  /** Writes the flares of the lamps in reach, when one of them has gone on or off. @param {THREE.Vector3} eye */
  stepFlares(eye) {
    let n = 0;
    const m = this.flares;
    const color = /** @type {THREE.InstancedBufferAttribute} */ (m.instanceColor);
    for (const l of this.lamps) {
      if (!l.shown.root.visible || (l.own && l.shown.b.t !== null)) continue;
      if (l.rate && (this.time.value * l.rate + l.phase) % 1 > 0.5) continue;
      const [dx, dy, dz] = [eye.x - l.x, eye.y - l.y, eye.z - l.z];
      const r = Math.hypot(dx, dy, dz) || 1;
      m.setMatrixAt(n, _m.makeScale(l.size, l.size, l.size).setPosition(l.x, l.y, l.z));
      color.setXYZ(n, l.color.r, l.color.g, l.color.b);
      this.dir.setXYZ(n, dx / r, dy / r, dz / r);
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = color.needsUpdate = this.dir.needsUpdate = true;
  }

  /**
   * Per frame: hides the far ones, blinks the lamps and moves what falls.
   * @param {number} dt @param {THREE.Camera} camera
   */
  update(dt, camera) {
    if (!this.shown.length) return;
    this.time.value = (this.time.value + dt) % 3600;
    if (this.warm && --this.warm === 0) for (const o of this.warming) this.group.remove(o);
    const eye = camera.position;
    let state = 0;
    this.shown.forEach((s, i) => {
      const { b } = s;
      s.root.visible = Math.hypot(b.x - eye.x, b.z - eye.z) < FAR;
      if (b.t === null) {
        if (s.falling) this.endFall(s);
        s.body.visible = true;
      } else {
        // A clock that has gone back is a new hit.
        if (s.falling && b.t < s.falling.last) this.endFall(s);
        if (!s.falling) this.startFall(s);
        if (s.root.visible) this.stepFall(s);
      }
      if (s.root.visible) state = (state * 7 + i * 2 + (b.t === null ? 1 : 2)) % 1e6;
    });
    // Eight steps a blink cover every lamp's own beat.
    state += Math.floor(this.time.value * 8) * 1e6;
    if (state === this.lit) return;
    this.lit = state;
    this.stepFlares(eye);
  }
}
