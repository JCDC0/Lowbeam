// @ts-check
/**
 * Draws what stands at the water (`kuroshio/waterside.js`): the horseshoe weir with its red walkway and lantern tower, the beach's jetty, boats
 * and ramp, the drowned village, the red footbridge over SUGI's gorge and INAHO's sluice gate. One worn material for all that is solid, from a
 * strip of textures drawn here, one mesh a place; what glows, the falling water and the wires are one mesh each for all of them.
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { FONT } from '../render/fonts.js';
import { psxBasic, psxLambert, psxLine } from '../render/psx.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { BOATS, DRIFT, FOOTBRIDGE, GATE, JETTY, LANTERNS, POLES, RAMP, ROOFS, SHED, TORII, WATCH, WEIR, deckAt, onArc, walkAt } from './kuroshio/waterside.js';

/** @typedef {import('./kuroshio/waterside.js').WatersideData} WatersideData */
/** @typedef {[number, number, number]} V3 */

const RED = 0xb02318;
const RED_DARK = 0x6e1712;
const BLACK = 0x26262b;
const IRON = 0x3f4349;
const IRON_LIGHT = 0x6d7278;
const STONE = 0x8d8b84;
const STONE_DARK = 0x5d5d5a;
const CONCRETE = 0x9a988f;
const CONCRETE_DARK = 0x66655f;
const WOOD = 0x7d6a52;
const WOOD_DARK = 0x4a3d30;
const COPPER = 0x47705f;
const COPPER_DARK = 0x2c4f45;
const THATCH = 0x8b7850;
const MOSS = 0x5f7038;
const PAPER = 0xffb45a;
const LAMP = 0xffd9a0;
const FOAM = 0xdde8ea;
const SHEET = 0x8fb0b4;
const CALM = 0x1c3a44;

/** The strips of the texture, two meters high and eight long each. */
const TEX = { stone: 0, concrete: 1, metal: 2, paint: 3, wood: 4, thatch: 5, seam: 6, name: 7, rope: 8, paper: 9 };
/** What has a grain runs along a beam and not round it. */
const GRAINED = new Set([TEX.wood, TEX.paint, TEX.rope]);
const STRIPS = 10;
const LONG = 8;
const HIGH = 2;

/** @param {CanvasRenderingContext2D} g @param {ReturnType<typeof makeRng>} rng @param {number} y @param {number} w @param {number} h @param {number} n @param {number} dark blots of dirt */
function blots(g, rng, y, w, h, n, dark) {
  for (let i = 0; i < n; i++) {
    const s = rng.range(3, 26);
    g.fillStyle = rng.chance(dark) ? `rgba(20,18,16,${rng.range(0.05, 0.2)})` : `rgba(255,250,235,${rng.range(0.04, 0.14)})`;
    g.fillRect(rng.range(0, w - s), y + rng.range(0, h - s * 0.6), s, s * 0.6);
  }
}

/** Ten strips, each running on to either side: ashlar, cast concrete, riveted plate, chipped paint, boards, thatch, standing seams, the gate's name, rope and ribbed paper. */
function wornTexture() {
  const [w, h] = [1024, 256];
  const c = makeCanvas(w, h * STRIPS);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(7705);
  const base = ['#c9c5bb', '#cfcbc2', '#bdbdbd', '#d8d2cc', '#c8bfb0', '#cfc6b0', '#c4c8c4', '#cfcbc2', '#c6bda8', '#f4e8d2'];
  base.forEach((b, i) => {
    g.fillStyle = b;
    g.fillRect(0, i * h, w, h);
  });
  let y = TEX.stone * h;
  for (let row = 0; row < 4; row++) {
    for (let x = row % 2 ? -64 : 0; x < w; x += 128) {
      g.fillStyle = `rgba(${rng.chance(0.5) ? '30,28,26' : '255,250,240'},${rng.range(0.02, 0.2)})`;
      g.fillRect(x + 4, y + row * 64 + 4, 120, 56);
      g.fillStyle = 'rgba(255,250,240,0.3)';
      g.fillRect(x + 4, y + row * 64 + 4, 120, 5);
      g.fillStyle = 'rgba(15,14,14,0.6)';
      g.fillRect(x, y + row * 64, 4, 64);
      if (x < 0) g.fillRect(x + w, y + row * 64, 4, 64);
    }
    g.fillRect(0, y + row * 64, w, 4);
  }
  blots(g, rng, y, w, h, 260, 0.6);
  for (const strip of [TEX.concrete, TEX.name]) {
    y = strip * h;
    blots(g, rng, y, w, h, 300, 0.6);
    g.fillStyle = 'rgba(20,20,20,0.35)';
    for (let x = 0; x < w; x += 256) g.fillRect(x, y, 4, h);
    g.fillRect(0, y + 126, w, 4);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = `rgba(${rng.chance(0.3) ? '70,34,14' : '18,18,18'},${rng.range(0.08, 0.26)})`;
      g.fillRect(rng.range(0, w), y, rng.range(3, 14), rng.range(50, h));
    }
    if (strip === TEX.name) continue;
    g.fillStyle = 'rgba(15,15,15,0.55)';
    for (let x = 60; x < w; x += 128) for (const v of [52, 188]) g.fillRect(x, y + v, 8, 8);
  }
  y = TEX.metal * h;
  blots(g, rng, y, w, h, 240, 0.7);
  for (let x = 0; x < w; x += 128) {
    g.fillStyle = 'rgba(10,10,12,0.6)';
    g.fillRect(x, y, 5, h);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(x + 5, y, 4, h);
    for (let v = 10; v < h; v += 32) {
      g.fillStyle = 'rgba(12,12,14,0.6)';
      g.fillRect(x + 14, y + v, 10, 10);
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(x + 14, y + v, 6, 5);
    }
  }
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(110,52,18,${rng.range(0.15, 0.5)})`;
    g.fillRect(rng.range(0, w), y + rng.range(0, h * 0.6), rng.range(4, 10), rng.range(18, 100));
  }
  y = TEX.paint * h;
  blots(g, rng, y, w, h, 200, 0.7);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(${rng.chance(0.5) ? '40,22,18' : '255,236,220'},${rng.range(0.06, 0.2)})`;
    g.fillRect(rng.range(-60, w), y + Math.floor(rng.range(0, h / 4)) * 4, rng.range(60, 300), 4);
  }
  for (let i = 0; i < 260; i++) {
    const [x, v, s] = [Math.floor(rng.range(0, w / 4 - 10)) * 4, y + 4 + Math.floor(rng.range(0, h / 4 - 4)) * 4, rng.chance(0.12) ? 12 : 4];
    g.fillStyle = `rgba(60,38,30,${rng.range(0.25, 0.6)})`;
    g.fillRect(x, v, s * 3, 4);
    if (s > 4) g.fillRect(x + 4, v + 4, s * 1.7, 4);
    g.fillStyle = 'rgba(255,240,225,0.28)';
    g.fillRect(x, v - 4, s * 3, 4);
  }
  y = TEX.wood * h;
  for (let v = 0; v < h; v += 32) {
    g.fillStyle = `rgba(${rng.chance(0.5) ? '30,22,14' : '255,240,214'},${rng.range(0.05, 0.26)})`;
    g.fillRect(0, y + v, w, 32);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(32,22,14,${rng.range(0.1, 0.36)})`;
      g.fillRect(rng.range(-40, w), y + v + 4 + Math.floor(rng.range(0, 6)) * 4, rng.range(50, 260), 4);
    }
    g.fillStyle = 'rgba(12,9,7,0.75)';
    g.fillRect(0, y + v, w, 4);
  }
  y = TEX.thatch * h;
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rng.chance(0.55) ? `rgba(40,30,14,${rng.range(0.15, 0.5)})` : `rgba(255,240,200,${rng.range(0.1, 0.4)})`;
    g.fillRect(Math.floor(rng.range(0, w / 4)) * 4, y + rng.range(0, h - 44), 4, rng.range(14, 44));
  }
  g.fillStyle = 'rgba(22,15,8,0.4)';
  for (let v = 60; v < h; v += 64) g.fillRect(0, y + v, w, 8);
  y = TEX.seam * h;
  blots(g, rng, y, w, h, 260, 0.6);
  for (let x = 0; x < w; x += 64) {
    g.fillStyle = 'rgba(8,14,12,0.6)';
    g.fillRect(x, y, 8, h);
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.fillRect(x + 8, y, 6, h);
  }
  y = TEX.name * h;
  g.fillStyle = '#7e150f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 208px ${FONT.jp}`;
  [...'稲穂水門'].forEach((ch, i) => g.fillText(ch, i * 256 + 128, y + h / 2 + 8));
  y = TEX.rope * h;
  for (let x = -h; x < w; x += 32) {
    for (let v = 0; v < h; v += 4) {
      g.fillStyle = v % 32 < 4 ? 'rgba(20,16,12,0.25)' : 'rgba(30,24,16,0.3)';
      g.fillRect(x + v / 2, y + v, 8, 4);
      g.fillStyle = 'rgba(255,250,235,0.3)';
      g.fillRect(x + v / 2 + 12, y + v, 8, 4);
    }
  }
  y = TEX.paper * h;
  blots(g, rng, y, w, h, 220, 0.5);
  for (let v = 0; v < h; v += 32) {
    g.fillStyle = 'rgba(70,26,10,0.5)';
    g.fillRect(0, y + v, w, 4);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, y + v + 12, w, 8);
  }
  for (let x = 0; x < w; x += 128) {
    g.fillStyle = 'rgba(60,24,10,0.4)';
    g.fillRect(x, y, 6, h);
  }
  return canvasTexture(c, { repeat: true, smooth: true });
}

/** Foam that breaks up on its way: where in the sheet's texture each of its three strips is, the last with the most holes. */
const FOAM_AT = [0.66, 0.78, 0.9];
const FOAM_WIDE = 0.09;

/** Falling and running water: streaks along the flow, a strip with hardly any, and foam with ever more holes. */
function sheetTexture() {
  const [w, h] = [256, 256];
  const c = makeCanvas(w, h);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(518);
  g.fillStyle = '#b9c9cc';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const calm = i % 9 === 0;
    const x = Math.floor(rng.range(calm ? 34 : 0, calm ? 40 : 32)) * 4;
    const [y, l] = [rng.range(0, h), rng.range(16, 90)];
    g.fillStyle = rng.chance(0.55) ? `rgba(255,255,255,${rng.range(0.35, 0.95)})` : `rgba(70,104,112,${rng.range(0.2, 0.55)})`;
    for (const o of [-h, 0]) g.fillRect(x, y + o, rng.chance(0.3) ? 8 : 4, l);
  }
  FOAM_AT.forEach((at, k) => {
    const [x0, cols] = [Math.floor((at * w) / 4) - 1, Math.ceil((FOAM_WIDE * w) / 4) + 2];
    g.clearRect(x0 * 4, 0, cols * 4, h);
    for (let i = 0; i < [420, 170, 60][k]; i++) {
      const [x, y, l] = [x0 + Math.floor(rng.range(0, cols)), Math.floor(rng.range(0, h / 4)) * 4, 4 * Math.ceil(rng.range(0, 6 - k))];
      g.fillStyle = rng.chance(0.7) ? '#ffffff' : '#c3d6da';
      for (const o of [-h, 0]) g.fillRect(x * 4, y + o, 4, l);
    }
  });
  return canvasTexture(c, { repeat: true, smooth: true });
}

const _p = new THREE.Vector3();

/** Gathers triangles with a tint, a light and a dark end and a strip of the texture each; `at` sets the frame they are given in. */
class Forge {
  constructor() {
    /** @type {number[]} */
    this.pos = [];
    /** @type {number[]} */
    this.col = [];
    /** @type {number[]} */
    this.uv = [];
    this.frame = new THREE.Matrix4();
    this.tint = new THREE.Color();
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} [yaw] @param {number} [pitch] @param {number} [roll] */
  at(x, y, z, yaw = 0, pitch = 0, roll = 0) {
    this.frame.makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z);
    return this;
  }

  /** @param {V3} p @param {number} k @param {number} u @param {number} v */
  vert(p, k, u, v) {
    _p.set(p[0], p[1], p[2]).applyMatrix4(this.frame);
    this.pos.push(_p.x, _p.y, _p.z);
    this.col.push(this.tint.r * k, this.tint.g * k, this.tint.b * k);
    this.uv.push(u, v);
  }

  /** Two triangles, their texture given as they are. @param {V3[]} p a, b below, c, d above @param {number[][]} uv @param {number} hex @param {number} lo @param {number} hi */
  face(p, uv, hex, lo, hi) {
    this.tint.set(hex);
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(p[i], i < 2 ? lo : hi, uv[i][0], uv[i][1]);
  }

  /**
   * A wall from the edge a, b up to d, c, in the strip `tex` at its true size: as many rows as it is high.
   * @param {V3} a @param {V3} b @param {V3} c @param {V3} d @param {number} tex @param {number} hex @param {number} [lo] @param {number} [hi] @param {number} [u0]
   */
  quad(a, b, c, d, tex, hex, lo = 1, hi = lo, u0 = 0) {
    const wide = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]));
    const tall = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const [top, bottom] = [1 - (tex + 0.02) / STRIPS, 1 - (tex + 0.98) / STRIPS];
    if (GRAINED.has(tex)) {
      const v1 = bottom + (top - bottom) * Math.min(1, wide / HIGH);
      const [ua, ub] = [u0 / LONG, (u0 + tall) / LONG];
      this.face([a, b, c, d], [[ua, bottom], [ua, v1], [ub, v1], [ub, bottom]], hex, lo, hi);
      return;
    }
    const rows = Math.max(1, Math.ceil(tall / HIGH - 0.15));
    const mix = (/** @type {V3} */ p, /** @type {V3} */ q, /** @type {number} */ t) => /** @type {V3} */ ([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
    const v1 = bottom + (top - bottom) * Math.min(1, tall / rows / HIGH);
    for (let i = 0; i < rows; i++) {
      const [s, t] = [i / rows, (i + 1) / rows];
      const [ua, ub] = [u0 / LONG, (u0 + wide) / LONG];
      this.face([mix(a, d, s), mix(b, c, s), mix(b, c, t), mix(a, d, t)], [[ua, bottom], [ub, bottom], [ub, v1], [ua, v1]], hex, lo + (hi - lo) * s, lo + (hi - lo) * t);
    }
  }

  /** @param {V3} a @param {V3} b @param {V3} c @param {number} tex @param {number} hex @param {number} [k] */
  tri(a, b, c, tex, hex, k = 1) {
    const v = 1 - (tex + 0.9) / STRIPS;
    const span = 0.8 / STRIPS / HIGH;
    this.tint.set(hex);
    const w = Math.hypot(b[0] - a[0], b[2] - a[2], b[1] - a[1]);
    this.vert(a, k, 0, v);
    this.vert(b, k, w / LONG, v);
    this.vert(c, k, w / 2 / LONG, v + span * Math.min(HIGH, Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])));
  }

  /** Walls between rings of as many points each, one above the other. @param {V3[][]} rings @param {number} tex @param {number} hex @param {{ lo?: number, hi?: number, cap?: boolean, foot?: boolean, closed?: boolean }} [opts] */
  loft(rings, tex, hex, { lo = 0.8, hi = 1, cap = true, foot = false, closed = true } = {}) {
    const n = rings[0].length;
    let run = 0;
    for (let k = 0; k + 1 < rings.length; k++) {
      const [r, s] = [rings[k], rings[k + 1]];
      const [ka, kb] = [lo + ((hi - lo) * k) / (rings.length - 1), lo + ((hi - lo) * (k + 1)) / (rings.length - 1)];
      let u = 0;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n;
        this.quad(r[i], r[j], s[j], s[i], tex, hex, ka, kb, GRAINED.has(tex) ? run : u);
        u += Math.hypot(r[j][0] - r[i][0], r[j][1] - r[i][1], r[j][2] - r[i][2]);
      }
      run += Math.hypot(s[0][0] - r[0][0], s[0][1] - r[0][1], s[0][2] - r[0][2]);
    }
    if (cap) this.lid(rings[rings.length - 1], tex, hex, hi * 1.05);
    if (foot) this.lid(rings[0], tex, hex, lo * 0.7);
  }

  /** The end of a shape; a level one is laid in courses two meters deep, at the texture's true size. @param {V3[]} ring @param {number} tex @param {number} hex @param {number} k */
  lid(ring, tex, hex, k) {
    if (ring.every((p) => Math.abs(p[1] - ring[0][1]) < 1e-6) && Math.max(...ring.map((p) => p[2])) - Math.min(...ring.map((p) => p[2])) > 0.6) {
      const z1 = Math.max(...ring.map((p) => p[2]));
      const [bottom, span] = [1 - (tex + 0.98) / STRIPS, 0.96 / STRIPS / HIGH];
      this.tint.set(hex);
      for (let z = Math.min(...ring.map((p) => p[2])); z < z1; z += HIGH) {
        const piece = cutAt(cutAt(ring, z, 1), z + HIGH, -1);
        for (let i = 1; i + 1 < piece.length; i++) for (const p of [piece[0], piece[i], piece[i + 1]]) this.vert(p, k, p[0] / LONG, bottom + (p[2] - z) * span);
      }
      return;
    }
    for (let i = 1; i + 1 < ring.length; i++) this.tri(ring[0], ring[i], ring[i + 1], tex, hex, k);
  }

  /** A shape on the ground drawn up, tapering toward its middle by `taper`. @param {number[][]} loop @param {number[][]} levels [y, scale] @param {number} tex @param {number} hex @param {Parameters<Forge['loft']>[3]} [opts] */
  rise(loop, levels, tex, hex, opts) {
    const cx = loop.reduce((s, p) => s + p[0], 0) / loop.length;
    const cz = loop.reduce((s, p) => s + p[1], 0) / loop.length;
    this.loft(levels.map(([y, k]) => loop.map(([x, z]) => /** @type {V3} */ ([cx + (x - cx) * k, y, cz + (z - cz) * k]))), tex, hex, opts);
  }

  /** Round and tapered about an upright axis. @param {number} x @param {number} z @param {number[][]} prof [radius, y] @param {number} sides @param {number} tex @param {number} hex @param {Parameters<Forge['loft']>[3]} [opts] */
  turned(x, z, prof, sides, tex, hex, opts) {
    this.loft(prof.map(([r, y]) => Array.from({ length: sides }, (_, i) => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      return /** @type {V3} */ ([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
    })), tex, hex, opts);
  }

  /**
   * A beam along a line of points, `w` wide and `h` high, its edges chamfered; `sides` 3 to 6 make it a rod or a rope.
   * @param {V3[]} line @param {number} w @param {number} h @param {number} tex @param {number} hex @param {{ sides?: number, end?: number, lo?: number, hi?: number, cap?: boolean }} [opts] `end` scales its last ring
   */
  beam(line, w, h, tex, hex, { sides = 8, end = 1, lo = 0.9, hi = 1, cap = true } = {}) {
    const cut = 0.3;
    const shape = sides === 8
      ? [[1, -1 + cut], [1, 1 - cut], [1 - cut, 1], [-1 + cut, 1], [-1, 1 - cut], [-1, -1 + cut], [-1 + cut, -1], [1 - cut, -1]]
      : Array.from({ length: sides }, (_, i) => [Math.cos(((i + 0.5) / sides) * Math.PI * 2), Math.sin(((i + 0.5) / sides) * Math.PI * 2)]);
    const rings = line.map((p, k) => {
      const [a, b] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]];
      const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const side = Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(t.z, 0, -t.x).normalize();
      const up = new THREE.Vector3().crossVectors(t, side);
      const s = 1 + ((end - 1) * k) / (line.length - 1);
      return shape.map(([u, v]) => /** @type {V3} */ ([
        p[0] + (side.x * u * w + up.x * v * h) * 0.5 * s, p[1] + (side.y * u * w + up.y * v * h) * 0.5 * s, p[2] + (side.z * u * w + up.z * v * h) * 0.5 * s,
      ]));
    });
    this.loft(rings, tex, hex, { lo, hi, cap, foot: cap });
  }

  /** @returns {THREE.BufferGeometry} */
  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeVertexNormals();
    return geo;
  }
}

/** What of a level shape lies on the far side (`way` 1) or the near side (-1) of `z`. @param {V3[]} ring @param {number} z @param {number} way @returns {V3[]} */
function cutAt(ring, z, way) {
  /** @type {V3[]} */
  const out = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const [da, db] = [(a[2] - z) * way, (b[2] - z) * way];
    if (da >= 0) out.push(a);
    if (da * db < 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1], z]);
    }
  });
  return out;
}

/** One-pixel lines between points in the frame of a forge. */
class Wires {
  constructor() {
    /** @type {number[]} */
    this.pos = [];
  }

  /** @param {Forge} f its frame is used @param {V3[]} line */
  run(f, line) {
    for (let i = 0; i + 1 < line.length; i++) {
      for (const p of [line[i], line[i + 1]]) {
        _p.set(p[0], p[1], p[2]).applyMatrix4(f.frame);
        this.pos.push(_p.x, _p.y, _p.z);
      }
    }
  }
}

/** Points on the way from a to b hanging `sag` meters down in the middle. @param {V3} a @param {V3} b @param {number} sag @param {number} n @returns {V3[]} */
const hang = (a, b, sag, n) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return /** @type {V3} */ ([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
});

/** A paper lantern between two black lids. @param {Forge} f @param {Forge} glow @param {number} x @param {number} y @param {number} z @param {number} r @param {number} [hex] */
function lantern(f, glow, x, y, z, r, hex = PAPER) {
  glow.frame.copy(f.frame);
  glow.turned(x, z, [-1.15, -0.9, -0.5, 0, 0.5, 0.9, 1.15].map((k) => [r * (1 - 0.34 * Math.abs(k) ** 2.2), y + r * k]), 14, TEX.paper, hex, { lo: 0.75, hi: 1.1, cap: false });
  f.turned(x, z, [[r * 0.5, y - r * 1.4], [r * 0.62, y - r * 1.1]], 14, TEX.metal, BLACK, { foot: true });
  f.turned(x, z, [[r * 0.62, y + r * 1.1], [r * 0.42, y + r * 1.45]], 14, TEX.metal, BLACK);
}

/** The horseshoe weir, its walls, its tower and its walkway. @param {Forge} f @param {Forge} glow @param {Forge} wet @param {WatersideData} data */
function addWeir(f, glow, wet, data) {
  const { R, spread, steps, tread, top } = WEIR;
  const { level, low } = data;
  f.at(WEIR.x, 0, WEIR.z, WEIR.yaw);
  wet.frame.copy(f.frame);
  const n = 26;
  const angle = (/** @type {number} */ i) => -spread + (i / n) * 2 * spread;
  const p3 = (/** @type {number} */ r, /** @type {number} */ a, /** @type {number} */ y) => {
    const [x, z] = onArc(r, a);
    return /** @type {V3} */ ([x, y, z]);
  };
  const drop = (level - low) / steps;
  /** What the water runs over, from the crest down: [radius, height, how white]. */
  const run = [[R, level + 0.02, 0.15]];
  for (let s = 0; s < steps; s++) {
    const y = level - drop * (s + 1) + (s === steps - 1 ? 0.03 : 0.04);
    run.push([R - tread * s - 0.45, y, 1], [R - tread * s - 1.2, y - 0.01, 0.85]);
    if (s < steps - 1) run.push([R - tread * (s + 1), y - 0.02, 0.35]);
  }
  run.push([R - tread * steps - 1.2, low + 0.02, 0.55]);
  const foam = new THREE.Color(FOAM);
  const sheet = new THREE.Color(SHEET);
  const calm = new THREE.Color(CALM);
  const white = (/** @type {number} */ k) => (k > 0.35 ? sheet.clone().lerp(foam, (k - 0.35) / 0.65) : calm.clone().lerp(sheet, k / 0.35)).getHex();
  for (let i = 0; i < n; i++) {
    const [a, b] = [angle(i), angle(i + 1)];
    let v = 0;
    for (let k = 0; k + 1 < run.length; k++) {
      const [r0, y0, w0] = run[k];
      const [r1, y1, w1] = run[k + 1];
      const v1 = v + Math.hypot(r0 - r1, y0 - y1) / 5;
      const [u0, u1] = [((i * 0.31) % 0.4) + 0.02, ((i * 0.31) % 0.4) + 0.1];
      wet.face([p3(r1, a, y1), p3(r1, b, y1), p3(r0, b, y0), p3(r0, a, y0)], [[u0, -v1], [u1, -v1], [u1, -v], [u0, -v]], white((w0 + w1) / 2), 1, 1);
      v = v1;
    }
    // Below the last step the foam breaks up.
    const end = run[run.length - 1];
    FOAM_AT.forEach((u, k) => {
      const [far, near] = [end[0] - 1.9 * (k + 1), end[0] - 1.9 * k];
      const o = v + i * 0.37 + k * 0.21;
      wet.face([p3(far, a, low + 0.02), p3(far, b, low + 0.02), p3(near, b, end[1]), p3(near, a, end[1])], [[u, -o - 0.4], [u + FOAM_WIDE, -o - 0.4], [u + FOAM_WIDE, -o], [u, -o]], FOAM, 1, 1);
    });
    // Before the crest the lake comes on to the arc from the straight line where the river's own water ends.
    const [ax, az] = onArc(R, a);
    const [bx, bz] = onArc(R, b);
    wet.face([[ax, level + 0.02, az], [bx, level + 0.02, bz], [bx, level + 0.02, -7.9], [ax, level + 0.02, -7.9]], [[0.55, 0], [0.6, 0], [0.6, 0.8], [0.55, 0.8]], CALM, 1, 1);
  }
  for (const m of [-1, 1]) wet.face([[m * 13.3, level + 0.02, 0.4], [m * 17, level + 0.02, 0.4], [m * 17, level + 0.02, -7.9], [m * 13.3, level + 0.02, -7.9]], [[0.55, 0], [0.61, 0], [0.61, 0.8], [0.55, 0.8]], CALM, 1, 1);
  for (let s = 0; s < steps; s++) {
    const r = R - tread * s;
    const y = level - drop * s;
    const teeth = 15 - s * 3;
    for (let i = 0; i < teeth; i++) {
      const a = -spread + ((i + 0.5) / teeth) * 2 * spread;
      const [x, z] = onArc(r - 0.1, a);
      const [c, q] = [Math.cos(a), Math.sin(a)];
      const w = 0.21 + 0.06 * Math.sin(i * 7.3);
      const turn = (/** @type {number} */ u, /** @type {number} */ v) => [x + u * c - v * q, z + u * q + v * c];
      f.rise([turn(-w, -0.45), turn(0, -0.75), turn(w, -0.45), turn(w, 0.42), turn(-w, 0.42)], [[y - drop - 0.4, 1.15], [y + 0.02, 1], [y + 0.12 + 0.07 * Math.sin(i * 3.1), 0.7]], TEX.stone, STONE, { lo: 0.55, hi: 0.95 });
    }
  }
  for (const m of [-1, 1]) {
    const [ex, ez] = onArc(R + 1.8, spread);
    const [fx, fz] = onArc(R - tread * steps, spread);
    const wall = [[ex, ez], [fx, fz], [8.4, 13.4], [11, 16.2], [16.4, 15.4], [18.8, 10], [18.8, -4], [15.6, -5.4]].map(([x, z]) => [x * m, z]);
    f.rise(wall, [[low - 2.4, 1.1], [top - 0.5, 1.0]], TEX.stone, STONE, { lo: 0.5, hi: 0.95, cap: false });
    f.rise(wall, [[top - 0.5, 1.03], [top - 0.1, 1.03], [top, 1.01]], TEX.stone, STONE_DARK, { lo: 0.9, hi: 1.05 });
    const rim = (/** @type {number} */ k) => wall.map(([x, z]) => [13.8 * m + (x - 13.8 * m) * k, 5.6 + (z - 5.6) * k]);
    const [outer, inner] = [rim(1), rim(0.9)];
    for (let i = 0; i < wall.length; i++) {
      // Open where the walkway comes in.
      if (i === 7) continue;
      const j = (i + 1) % wall.length;
      const ring = (/** @type {number} */ y, /** @type {number} */ g) => /** @type {V3[]} */ ([outer[i], outer[j], inner[j], inner[i]].map(([x, z]) => [x, y, z]).map((p, q) => (q < 2 ? [p[0] - (p[0] - inner[q ? j : i][0]) * g, p[1], p[2] - (p[2] - inner[q ? j : i][1]) * g] : p)));
      f.loft([ring(top, 0), ring(top + 0.62, 0.15), ring(top + 0.8, 0.45)], TEX.stone, STONE, { lo: 0.75, hi: 1.08 });
    }
  }
  addTower(f, glow, -15.6, 4.4, top);

  const deck = 22;
  for (let i = 0; i < deck; i++) {
    const [a, b] = [-spread - 0.02 + (i / deck) * 2 * (spread + 0.02), -spread - 0.02 + ((i + 1) / deck) * 2 * (spread + 0.02)];
    const [ya, yb] = [walkAt(a), walkAt(b)];
    const [r0, r1] = [R + 0.02, R + 1.48];
    f.quad(p3(r0, a, ya), p3(r1, a, ya), p3(r1, b, yb), p3(r0, b, yb), TEX.wood, WOOD, 1, 0.85);
    f.quad(p3(r0, a, ya - 0.34), p3(r0, b, yb - 0.34), p3(r0 - 0.06, b, yb + 0.04), p3(r0 - 0.06, a, ya + 0.04), TEX.metal, RED, 0.7, 1);
    f.quad(p3(r1, a, ya - 0.34), p3(r1, b, yb - 0.34), p3(r1 + 0.06, b, yb + 0.04), p3(r1 + 0.06, a, ya + 0.04), TEX.metal, RED, 0.7, 1);
    f.quad(p3(r0, a, ya - 0.34), p3(r1, a, ya - 0.34), p3(r1, b, yb - 0.34), p3(r0, b, yb - 0.34), TEX.metal, IRON, 0.5, 0.5);
    for (const r of [r0, r1]) {
      f.beam([p3(r, a, ya), p3(r, a, ya + 1.02)], 0.11, 0.11, TEX.paint, RED, { sides: 5, cap: false });
      f.beam([p3(r, a, ya + 1.02), p3(r, b, yb + 1.02)], 0.13, 0.13, TEX.paint, RED, { sides: 5, cap: false });
      f.beam([p3(r, a, ya + 0.55), p3(r, b, yb + 0.55)], 0.07, 0.07, TEX.paint, RED_DARK, { sides: 4, cap: false });
      const [x, z] = onArc(r, a);
      f.turned(x, z, [[0.09, ya + 1.02], [0.12, ya + 1.12], [0.01, ya + 1.34]], 5, TEX.metal, 0xb08a3a, { cap: false });
    }
  }
  for (const a of WEIR.piers) {
    const [x, z] = onArc(R + 0.75, a);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const turn = (/** @type {number} */ u, /** @type {number} */ v) => [x + u * c - v * s, z + u * s + v * c];
    // Sharp toward the lake, so the water parts on it.
    f.rise([turn(0, -1.7), turn(0.55, -0.7), turn(0.55, 0.7), turn(0.25, 1.05), turn(-0.25, 1.05), turn(-0.55, 0.7), turn(-0.55, -0.7)],
      [[low - 1.8, 1.25], [level + 0.5, 1.1], [walkAt(a) - 0.75, 0.78], [walkAt(a) - 0.6, 1.02], [walkAt(a) - 0.33, 1.02]], TEX.stone, STONE, { lo: 0.45, hi: 1 });
    const [lx, lz] = onArc(R - 0.12, a);
    glow.frame.copy(f.frame);
    f.turned(lx, lz, [[0.12, walkAt(a) - 0.72], [0.2, walkAt(a) - 0.46], [0.1, walkAt(a) - 0.3]], 6, TEX.metal, BLACK, { foot: false });
    glow.turned(lx, lz, [[0.02, walkAt(a) - 0.88], [0.13, walkAt(a) - 0.7]], 6, TEX.paper, LAMP, { cap: false });
  }
}

/** The intake's tower: eight sided, battered, a gallery of lit windows under a copper roof. @param {Forge} f @param {Forge} glow @param {number} x @param {number} z @param {number} y */
function addTower(f, glow, x, z, y) {
  f.turned(x, z, [[2.95, y - 0.2], [2.7, y + 0.5], [2.35, y + 0.75], [1.85, y + 5.2]], 8, TEX.stone, STONE, { lo: 0.7, hi: 1, cap: false });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const at = (/** @type {number} */ r, /** @type {number} */ h) => /** @type {V3} */ ([x + Math.cos(a) * r, y + h, z + Math.sin(a) * r]);
    f.beam([at(2.75, 0.6), at(2.05, 3), at(1.95, 5.3), at(2.5, 5.95)], 0.34, 0.42, TEX.stone, STONE_DARK, { lo: 0.7, hi: 1 });
    f.beam([at(1.78, 6.1), at(1.78, 7.8)], 0.2, 0.24, TEX.metal, COPPER_DARK, { sides: 5, cap: false });
    f.beam([at(2.35, 6.1), at(2.35, 6.85)], 0.07, 0.07, TEX.paint, RED, { sides: 4, cap: false });
  }
  f.turned(x, z, [[1.9, y + 5.2], [2.65, y + 5.85], [2.65, y + 6.1]], 8, TEX.stone, STONE, { lo: 0.75, hi: 1.05 });
  f.turned(x, z, [[2.33, y + 6.82], [2.4, y + 6.88], [2.33, y + 6.94]], 8, TEX.paint, RED, { cap: false });
  glow.frame.copy(f.frame);
  glow.turned(x, z, [[1.56, y + 6.1], [1.56, y + 7.8]], 8, TEX.paper, LAMP, { lo: 1.15, hi: 0.8, cap: false });
  f.turned(x, z, [[2.55, y + 7.62], [2.6, y + 7.78], [1.75, y + 8.35], [1.25, y + 9.1], [0.5, y + 9.75], [0.16, y + 10.2], [0.14, y + 10.6], [0.24, y + 10.8], [0.02, y + 11.7]], 8, TEX.seam, COPPER, { lo: 0.62, hi: 1.1, cap: false });
  f.quad([x - 0.55, y, z + 2.55], [x + 0.55, y, z + 2.55], [x + 0.5, y + 2.2, z + 2.24], [x - 0.5, y + 2.2, z + 2.24], TEX.wood, WOOD_DARK, 0.6, 0.8);
}

/** The jetty with its lantern, the rowing boats and the boat ramp. @param {Forge} f @param {Forge} glow @param {Wires} wires @param {WatersideData} data */
function addBeach(f, glow, wires, data) {
  const { level } = data;
  const y = level + 0.72;
  const rng = makeRng(93);
  f.at(JETTY.x, 0, JETTY.z, JETTY.yaw);
  data.jettyFeet.forEach((foot, i) => {
    const z = 2 + i * 4;
    for (const m of [-1, 1]) {
      const tall = i % 3 === 1 || i === data.jettyFeet.length - 1 ? 0.95 : -0.1;
      f.beam([[m * 1.12, foot, z], [m * 1.0, y + tall, z + rng.range(-0.08, 0.08)]], 0.3, 0.3, TEX.wood, WOOD_DARK, { sides: 6, lo: 0.4, hi: 0.95, end: 0.85 });
    }
    f.beam([[-1.35, y - 0.26, z], [1.35, y - 0.26, z]], 0.16, 0.2, TEX.wood, WOOD_DARK);
  });
  const plank = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z, /** @type {number} */ w) => {
    const t = rng.range(-0.02, 0.03);
    f.quad([x0, y + t, z + w], [x0, y + t, z], [x1, y - t, z], [x1, y - t, z + w], TEX.wood, WOOD, rng.range(0.7, 1.12));
    f.quad([x0, y - 0.12, z + w], [x1, y - 0.12, z + w], [x1, y - t, z + w], [x0, y + t, z + w], TEX.wood, WOOD_DARK, 0.7);
  };
  for (let z = 0; z < JETTY.length - 1.6; z += 0.46) if (rng.chance(0.95)) plank(-1.1 - rng.range(0, 0.14), 1.1 + rng.range(0, 0.14), z, 0.4);
  for (let x = -3.4; x < 3.3; x += 0.46) f.quad([x, y, JETTY.length + 1.6], [x + 0.4, y, JETTY.length + 1.6], [x + 0.4, y, JETTY.length - 1.6], [x, y, JETTY.length - 1.6], TEX.wood, WOOD, rng.range(0.7, 1.1));
  for (const z of [-1.6, 1.6]) f.beam([[-3.5, y - 0.16, JETTY.length + z], [3.5, y - 0.16, JETTY.length + z]], 0.14, 0.26, TEX.wood, WOOD_DARK);
  for (const x of [-3.1, 3.1]) for (const z of [-1.4, 1.4]) f.beam([[x * 1.04, level - 2, JETTY.length + z], [x, y + 0.5, JETTY.length + z]], 0.32, 0.32, TEX.wood, WOOD_DARK, { sides: 6, lo: 0.4, end: 0.8 });
  const e = JETTY.length + 1;
  f.beam([[2.9, y, e], [2.86, y + 2.4, e], [2.9, y + 3.15, e - 0.12], [2.9, y + 3.3, e - 0.8]], 0.17, 0.17, TEX.metal, IRON, { sides: 6, end: 0.7 });
  lantern(f, glow, 2.9, level + 3.5, JETTY.length + 0.35, 0.3);
  BOATS.forEach(([bx, bz, turn, afloat], i) => {
    f.at(JETTY.x, 0, JETTY.z, JETTY.yaw);
    const post = afloat ? new THREE.Vector3(Math.sign(bx) * 1.05, y + 0.4, bz + 1.6).applyMatrix4(f.frame) : null;
    const c = new THREE.Vector3(bx, 0, bz).applyMatrix4(f.frame);
    f.at(c.x, data.boatsAt[i] + (afloat ? -0.16 : 0.62), c.z, JETTY.yaw + turn, afloat ? 0 : 0.03, afloat ? 0.03 * Math.sign(bx) : Math.PI - 0.12);
    addBoat(f, afloat ? 0x94301f : i % 2 ? 0x9fb0ae : 0xa8412c);
    if (post) {
      const bow = new THREE.Vector3(0, 0.62, 2).applyMatrix4(f.frame);
      f.at(0, 0, 0);
      wires.run(f, hang([post.x, post.y, post.z], [bow.x, bow.y, bow.z], 0.25, 4));
    }
  });
  DRIFT.forEach(([x, z, turn, long, thick], i) => {
    const [a, b] = data.drift[i];
    f.at(JETTY.x, 0, JETTY.z, JETTY.yaw);
    const c = new THREE.Vector3(x, (a + b) / 2, z).applyMatrix4(f.frame);
    f.at(c.x, c.y, c.z, JETTY.yaw + turn, Math.atan2(a - b, long), i);
    f.beam([[0.1, 0.1, -long / 2], [-0.08, 0.06, -long / 5], [0.12, 0.12, long / 5], [0, 0.2, long / 2]], thick, thick, TEX.wood, 0xa39a88, { sides: 7, lo: 0.8, end: 0.45 });
    for (let k = 0; k < 6; k++) f.beam([[0.08, 0.1, -long / 2 + 0.1], [Math.cos(k * 1.05) * thick * 1.2, 0.1 + Math.sin(k * 1.05) * thick * 1.2, -long / 2 - 0.35 - (k % 3) * 0.12]], thick * 0.42, thick * 0.42, TEX.wood, 0x8a8070, { sides: 5, end: 0.3 });
    f.beam([[0, 0.12, long * 0.1], [0.3, 0.75, long * 0.22]], thick * 0.4, thick * 0.4, TEX.wood, 0xa39a88, { sides: 5, end: 0.4 });
  });
  for (const [x, z, y, r, turn] of data.stones) {
    f.at(x, y, z, turn);
    f.loft([[1, -0.3], [1.1, 0.12], [0.8, 0.5], [0.35, 0.66]].map(([k, h], j) => Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      const w = r * k * (1 + 0.16 * Math.sin(i * 2.7 + turn + j));
      return /** @type {V3} */ ([Math.cos(a) * w * 1.35, h * r, Math.sin(a) * w]);
    })), TEX.stone, STONE_DARK, { lo: 0.7 });
  }

  f.at(SHED.x, data.shedY, SHED.z, SHED.yaw);
  const { half, deep, eave } = SHED;
  for (const u of [-1, 1]) {
    for (const v of [-1, 0, 1]) {
      f.turned(u * half, v * deep, [[0.42, -1.6], [0.4, 0.12], [0.3, 0.3]], 8, TEX.stone, STONE_DARK, { lo: 0.6 });
      f.beam([[u * half, 0.2, v * deep], [u * (half - 0.05), eave, v * deep]], 0.34, 0.34, TEX.wood, WOOD, { lo: 0.7 });
      if (v < 1) f.beam([[u * half, 0.9, v * deep + 0.2], [u * half, eave - 0.2, (v + 1) * deep - 0.2]], 0.12, 0.2, TEX.wood, WOOD_DARK);
      f.beam([[u * half, eave - 1.1, v * deep], [u * (half - 1.1), eave, v * deep]], 0.16, 0.2, TEX.wood, WOOD_DARK);
    }
    f.beam([[u * half, eave, -deep - 1.2], [u * half, eave, deep + 1.2]], 0.32, 0.4, TEX.wood, WOOD);
    // Oars and a net hang along its walls.
    for (const k of [0, 1, 2]) f.beam([[u * (half - 0.25), 0.35, -deep + 0.6 + k * 0.4], [u * (half - 0.3), 2.7, -deep + 0.9 + k * 0.4]], 0.06, 0.06, TEX.wood, WOOD, { sides: 5 });
    f.beam(hang([u * (half - 0.2), 2.6, 0.4], [u * (half - 0.2), 2.6, deep - 0.4], 0.5, 6), 0.28, 0.5, TEX.rope, WOOD, { sides: 6 });
  }
  for (const v of [-1, 0, 1]) f.beam([[-half - 0.7, eave + 0.32, v * deep], [half + 0.7, eave + 0.32, v * deep]], 0.3, 0.36, TEX.wood, WOOD);
  f.at(SHED.x, data.shedY + eave + 0.25, SHED.z, SHED.yaw);
  addThatch(f, { w: 2 * half + 3.4, d: 2 * deep + 3.4, h: 3.5 }, false);
  f.quad([-half - 1.6, 0.05, -deep - 1.6], [half + 1.6, 0.05, -deep - 1.6], [half + 1.6, 0.05, deep + 1.6], [-half - 1.6, 0.05, deep + 1.6], TEX.thatch, WOOD_DARK, 0.6);
  f.at(SHED.x, data.shedY, SHED.z, SHED.yaw);
  f.beam([[0, eave + 0.1, deep], [0, eave + 0.1, deep + 1.35]], 0.12, 0.16, TEX.wood, WOOD_DARK);
  lantern(f, glow, 0, 2.7, deep + 1.1, 0.42, 0xff7a3a);

  f.at(RAMP.x, 0, RAMP.z, RAMP.yaw);
  const step = RAMP.length / (data.ramp.length - 1);
  const h = RAMP.half;
  for (let i = 0; i + 1 < data.ramp.length; i++) {
    const [p, q] = [data.ramp[i], data.ramp[i + 1]];
    const [z0, z1] = [i * step, (i + 1) * step];
    for (const k of [0, 1]) {
      const [x0, x1] = [(k - 1) * h, k * h];
      f.quad([x0, p[k] + 0.07, z0], [x1, p[k + 1] + 0.07, z0], [x1, q[k + 1] + 0.07, z1], [x0, q[k] + 0.07, z1], TEX.concrete, CONCRETE, 0.95, i > 5 ? 0.55 : 0.95);
    }
    f.beam([[-h + 0.3, (p[0] + q[0]) / 2 + 0.09, (z0 + z1) / 2], [0, (p[1] + q[1]) / 2 + 0.09, (z0 + z1) / 2], [h - 0.3, (p[2] + q[2]) / 2 + 0.09, (z0 + z1) / 2]], 0.16, 0.08, TEX.concrete, CONCRETE_DARK, { sides: 4, cap: false });
    for (const m of [0, 2]) f.beam([[(m - 1) * h, p[m] + 0.06, z0], [(m - 1) * h, q[m] + 0.06, z1]], 0.3, 0.34, TEX.stone, STONE, { cap: i === 0 || i + 2 === data.ramp.length });
  }
  for (const m of [-1, 1]) f.turned(m * (h + 0.5), 1, [[0.34, data.ramp[0][m + 1] - 0.4], [0.3, data.ramp[0][m + 1] + 0.7], [0.4, data.ramp[0][m + 1] + 0.8], [0.3, data.ramp[0][m + 1] + 1]], 8, TEX.metal, IRON, { lo: 0.6 });
}

/** A rowing boat, keel at 0, its bow toward +z. @param {Forge} f @param {number} hex */
function addBoat(f, hex) {
  const ribs = [[-2.05, 0.42, 0.24, 0.56], [-1.2, 0.66, 0.04, 0.5], [0, 0.74, 0, 0.46], [1.1, 0.6, 0.06, 0.52], [1.8, 0.26, 0.24, 0.66], [2.15, 0.04, 0.44, 0.8]];
  const rings = ribs.map(([z, w, keel, rim]) => /** @type {V3[]} */ ([[-w, rim, z], [-w * 0.8, (keel + rim) / 2, z], [-w * 0.3, keel, z], [w * 0.3, keel, z], [w * 0.8, (keel + rim) / 2, z], [w, rim, z]]));
  f.loft(rings, TEX.paint, hex, { closed: false, cap: false, lo: 0.85 });
  f.quad(rings[0][5], rings[0][0], rings[0][2], rings[0][3], TEX.wood, WOOD_DARK, 0.9, 0.6);
  f.beam(ribs.map(([z, , keel]) => /** @type {V3} */ ([0, keel - 0.05, z])), 0.12, 0.16, TEX.wood, WOOD, { sides: 4 });
  for (const m of [1, 4]) f.beam(rings.map((r) => /** @type {V3} */ ([r[m][0] * 1.03, r[m][1], r[m][2]])), 0.06, 0.1, TEX.wood, WOOD, { sides: 4, cap: false });
  for (const m of [0, 5]) f.beam(rings.map((r) => r[m]), 0.09, 0.09, TEX.wood, WOOD, { sides: 4, cap: false });
  for (let k = 0; k + 2 < ribs.length; k++) f.quad([-ribs[k][1] * 0.72, 0.25, ribs[k][0]], [ribs[k][1] * 0.72, 0.25, ribs[k][0]], [ribs[k + 1][1] * 0.72, 0.25, ribs[k + 1][0]], [-ribs[k + 1][1] * 0.72, 0.25, ribs[k + 1][0]], TEX.wood, WOOD_DARK, 0.9);
  for (const [z, w] of [[-1.3, 0.62], [0, 0.72], [1.1, 0.56]]) f.beam([[-w, 0.36, z], [w, 0.36, z]], 0.26, 0.05, TEX.wood, WOOD);
  f.beam([[-0.35, 0.44, -1.5], [-0.12, 0.47, 1.3]], 0.05, 0.05, TEX.wood, WOOD, { sides: 4 });
  f.beam([[-0.42, 0.44, -1.9], [-0.35, 0.44, -1.4]], 0.17, 0.04, TEX.wood, WOOD);
}

/** What the lake left of the village. @param {Forge} f @param {Forge} glow @param {Wires} wires @param {WatersideData} data */
function addVillage(f, glow, wires, data) {
  const { level } = data;
  const H = TORII.half;
  f.at(TORII.x, level, TORII.z, TORII.yaw, 0, 0.018);
  for (const m of [-1, 1]) {
    f.turned(m * H, 0, [[0.62, -3], [0.56, 0.2], [0.5, 2.62]], 16, TEX.paint, RED, { lo: 0.45, hi: 1 });
    f.turned(m * H, 0, [[0.66, -0.35], [0.7, -0.05], [0.6, 0.12]], 16, TEX.stone, MOSS, { lo: 0.4, hi: 0.8, cap: false });
    f.turned(m * H, 0, [[0.52, 2.4], [0.74, 2.6], [0.74, 2.78]], 16, TEX.metal, BLACK);
    f.beam([[m * (H + 0.35), 0.02, 0], [m * (H + 1.5), 0.05, 0]], 0.42, 0.52, TEX.paint, RED, { lo: 0.8 });
  }
  f.beam([[-H, 0.02, 0], [H, 0.02, 0]], 0.42, 0.52, TEX.paint, RED, { lo: 0.75, hi: 0.85 });
  const curve = (/** @type {number} */ reach, /** @type {number} */ y, /** @type {number} */ up) => Array.from({ length: 11 }, (_, i) => {
    const t = i / 5 - 1;
    return /** @type {V3} */ ([t * reach, y + up * Math.abs(t) ** 2.4, 0]);
  });
  f.beam(curve(H + 1.9, 3.0, 0.5), 0.72, 0.5, TEX.paint, RED);
  f.beam(curve(H + 2.4, 3.46, 0.72), 1.1, 0.42, TEX.metal, BLACK);
  f.beam(curve(H + 2.45, 3.72, 0.78), 0.62, 0.2, TEX.seam, COPPER_DARK);
  f.beam([[0, 2.8, 0], [0, 1.85, 0]], 0.05, 0.05, TEX.metal, BLACK, { sides: 4, cap: false });
  lantern(f, glow, 0, 1.12, 0, 0.62);
  // The holy rope, torn on one side and hanging into the water.
  f.beam(hang([-H, 2.1, 0.55], [-0.8, 1.9, 0.55], 0.55, 6), 0.22, 0.22, TEX.rope, THATCH, { sides: 6, end: 0.6 });
  f.beam([[H, 2.1, 0.55], [H - 0.25, 1.0, 0.62], [H - 0.1, -0.4, 0.6]], 0.22, 0.22, TEX.rope, THATCH, { sides: 6, end: 0.4 });

  ROOFS.forEach((r, i) => {
    f.at(r.x, level + r.y, r.z, r.yaw, i ? 0.07 : 0, r.tilt);
    addThatch(f, r, i === 0);
  });

  f.at(WATCH.x, level, WATCH.z, WATCH.yaw, WATCH.lean, 0.05);
  const top = WATCH.h - 1.9;
  const w = (/** @type {number} */ y) => 1.25 - 0.075 * (y + 2.5);
  const corner = (/** @type {number} */ i, /** @type {number} */ y) => {
    const k = ((i % 4) + 4) % 4;
    return /** @type {V3} */ ([(k === 0 || k === 3 ? 1 : -1) * w(y), y, (k < 2 ? 1 : -1) * w(y)]);
  };
  const floors = [-2.5, -0.5, 1.5, 3.4, top];
  for (let i = 0; i < 4; i++) {
    f.beam([corner(i, -2.5), corner(i, top + 1.5)], 0.17, 0.17, TEX.metal, IRON, { sides: 5, lo: 0.5 });
    for (let k = 1; k < floors.length; k++) {
      const [a, b] = [floors[k - 1], floors[k]];
      f.beam([corner(i, b), corner(i + 1, b)], 0.1, 0.1, TEX.metal, IRON, { sides: 4, cap: false });
      f.beam([corner(i, a), corner(i + 1, b)], 0.07, 0.07, TEX.metal, IRON_LIGHT, { sides: 3, cap: false, lo: 0.6 });
      f.beam([corner(i + 1, a), corner(i, b)], 0.07, 0.07, TEX.metal, IRON_LIGHT, { sides: 3, cap: false, lo: 0.6 });
    }
  }
  f.turned(0, 0, [[0.9, top - 0.1], [1.3, top], [1.3, top + 0.08]], 8, TEX.wood, WOOD_DARK, { foot: true });
  f.turned(0, 0, [[1.26, top + 0.75], [1.31, top + 0.8], [1.26, top + 0.85]], 8, TEX.paint, RED, { cap: false });
  f.turned(0, 0, [[1.55, top + 1.35], [1.6, top + 1.45], [0.85, top + 1.85], [0.3, top + 2.5], [0.05, top + 2.75], [0.02, top + 3.5]], 8, TEX.seam, RED_DARK, { lo: 0.7, cap: false });
  f.turned(0, 0, [[0.36, top + 0.42], [0.33, top + 0.55], [0.27, top + 0.95], [0.12, top + 1.15], [0.04, top + 1.4]], 8, TEX.metal, 0x7a6233, { foot: true, cap: false });

  data.poles.forEach((p) => {
    f.at(p.x, 0, p.z, Math.atan2(POLES.dx, POLES.dz), 0, p.lean);
    f.beam([[0, p.y0, 0], [0, p.y1, 0]], 0.32, 0.32, TEX.wood, WOOD_DARK, { sides: 6, lo: 0.55, end: 0.7 });
    if (p.y1 < level + 0.9) return;
    f.beam([[-1.1, p.y1 - 0.5, 0], [1.1, p.y1 - 0.44, 0]], 0.13, 0.13, TEX.wood, WOOD);
    for (const x of [-0.95, 0.95]) f.turned(x, 0, [[0.05, p.y1 - 0.42], [0.09, p.y1 - 0.32], [0.05, p.y1 - 0.2]], 5, TEX.concrete, 0xd8d4c8, {});
  });
  f.at(0, 0, 0);
  const along = Math.atan2(POLES.dx, POLES.dz);
  for (let i = 0; i + 1 < data.poles.length; i++) {
    const [p, q] = [data.poles[i], data.poles[i + 1]];
    for (const x of [-0.95, 0.95]) {
      const [sx, sz] = [x * Math.cos(along), -x * Math.sin(along)];
      // One wire of the last stretch before the water is torn.
      if (i === 3 && x > 0) continue;
      wires.run(f, hang([p.x + sx, p.y1 - 0.2, p.z + sz], [q.x + sx, Math.max(level - 0.3, q.y1 - 0.2), q.z + sz], 0.7, 7));
    }
  }
}

/** A farmhouse's hipped roof of thatch, its ridge along x, a hole with bare rafters in the one that stands highest. @param {Forge} f @param {{ w: number, d: number, h: number }} r @param {boolean} torn */
function addThatch(f, r, torn) {
  const [hw, hd] = [r.w / 2, r.d / 2];
  const cols = 22;
  const rows = 11;
  /** Where the hip ends and the gable stands up. */
  const hip = 0.62;
  const rng = makeRng(torn ? 311 : 77);
  const ridge = 0.56;
  const sag = 0.45;
  const point = (/** @type {number} */ t, /** @type {number} */ v, /** @type {number} */ m, sink = 0) => {
    const x = t * hw * (1 - ((1 - ridge) * Math.min(v, hip)) / hip);
    const lump = 0.13 * Math.sin(t * 9.1 + v * 5 + m) * Math.sin(v * 11 + t * 4.3) * (1 - v);
    // The slope is hollow at the eaves and steep at the ridge.
    return /** @type {V3} */ ([x, r.h * v ** 1.12 - sag * (1 - t * t) * v - sink + lump, m * (hd * (1 - v) + 0.28 * v) * (1 - sink * 0.05)]);
  };
  const bare = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ m) => torn && m > 0 && j >= 2 && j <= 8 && Math.abs(i - 13 - 0.35 * Math.sin(j * 2.3)) < 3.3 - 0.8 * Math.abs(Math.sin(j * 1.9));
  const [straw, moss] = [new THREE.Color(THATCH), new THREE.Color(MOSS)];
  /** Moss grows in patches, most of it toward the ridge. */
  const green = (/** @type {number} */ x, /** @type {number} */ v) => straw.clone().lerp(moss, Math.max(0, Math.min(1, 0.15 + v * 0.55 + 0.55 * Math.sin(x * 0.9 + v * 3) * Math.sin(v * 6 + x * 0.37)))).getHex();
  for (const m of [-1, 1]) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (bare(i, j, m)) continue;
        const [t0, t1, v0, v1] = [(i / cols) * 2 - 1, ((i + 1) / cols) * 2 - 1, j / rows, (j + 1) / rows];
        f.quad(point(t0, v0, m), point(t1, v0, m), point(t1, v1, m), point(t0, v1, m), TEX.thatch, green(t0 * hw + m * 3, v0), 0.66 + v0 * 0.4 + rng.range(-0.05, 0.05), 0.72 + v1 * 0.4, i * 0.6);
      }
    }
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < rows; j++) {
      const [v0, v1] = [j / rows, (j + 1) / rows];
      if (v0 < hip) {
        const across = (/** @type {number} */ v, /** @type {number} */ q) => {
          const [a, b] = [point(s, v, -1), point(s, v, 1)];
          return /** @type {V3} */ ([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q]);
        };
        for (let i = 0; i < 8; i++) f.quad(across(v0, i / 8), across(v0, (i + 1) / 8), across(v1, (i + 1) / 8), across(v1, i / 8), TEX.thatch, green(i * 0.9 + s * 5, v0), 0.6 + v0 * 0.35, 0.66 + v1 * 0.35, i);
      } else {
        const back = (/** @type {V3} */ p) => /** @type {V3} */ ([p[0] - s * 0.55, p[1], p[2]]);
        f.quad(back(point(s, v0, -1)), back(point(s, v0, 1)), back(point(s, v1, 1)), back(point(s, v1, -1)), TEX.wood, WOOD_DARK, 0.7);
      }
    }
  }
  const line = Array.from({ length: 9 }, (_, i) => {
    const t = i / 4 - 1;
    return /** @type {V3} */ ([t * (hw * ridge + 0.35), r.h - sag * (1 - t * t) + 0.12, 0]);
  });
  f.beam(line, 1.15, 0.62, TEX.thatch, WOOD_DARK, { lo: 1, hi: 1 });
  for (let i = 1; i < 8; i++) {
    if (torn && i === 5) continue;
    const [x, y] = line[i];
    for (const m of [-1, 1]) f.beam([[x, y - 0.42, m * 0.95], [x + 0.1, y + 0.62, -m * 0.3]], 0.2, 0.2, TEX.wood, WOOD, { sides: 5, end: 0.75 });
  }
  if (!torn) return;
  f.quad(point(-0.3, 0.1, 1, 1.0), point(0.75, 0.1, 1, 1.0), point(0.75, 0.9, 1, 1.0), point(-0.3, 0.9, 1, 1.0), TEX.wood, 0x14110f, 0.6);
  for (let i = 0; i <= 5; i++) {
    const t = -0.12 + i * 0.13;
    f.beam([point(t, 0.12, 1, 0.22), point(t, 0.9, 1, 0.22)], 0.17, 0.17, TEX.wood, WOOD, { sides: 5 });
  }
  for (const v of [0.34, 0.55, 0.76]) f.beam([point(-0.16, v, 1, 0.12), point(0.6, v + 0.02, 1, 0.12)], 0.1, 0.1, TEX.wood, WOOD_DARK, { sides: 4 });
}

/** The red suspension bridge. @param {Forge} f @param {Forge} glow @param {Wires} wires @param {WatersideData} data */
function addFootbridge(f, glow, wires, data) {
  const { half, tower, back, wide } = FOOTBRIDGE;
  const { deck, feet, anchors } = data.bridge;
  f.at(FOOTBRIDGE.x, 0, FOOTBRIDGE.z, FOOTBRIDGE.yaw);
  const rng = makeRng(1381);
  const cable = (/** @type {number} */ z) => deck - FOOTBRIDGE.sag + 1.25 + (tower - 0.75 + FOOTBRIDGE.sag - 1.25) * (z / half) ** 2;
  [-1, 1].forEach((m, k) => {
    const z = m * half;
    for (const s of [-1, 1]) {
      const foot = [[-0.95, -1], [0.95, -1], [1.15, 0], [0.95, 1], [-0.95, 1], [-1.15, 0]].map(([x, q]) => [s * 1.75 + x * 0.85, z + q * 1.15]);
      f.rise(foot, [[feet[k] - 2.2, 1.3], [deck - 0.55, 1], [deck - 0.35, 1.08], [deck - 0.1, 1.08], [deck + 0.12, 0.8]], TEX.stone, STONE, { lo: 0.5 });
      f.beam([[s * 1.78, deck, z], [s * 1.52, deck + 4, z], [s * 1.28, deck + tower, z]], 0.52, 0.62, TEX.paint, RED, { lo: 0.75, end: 0.72 });
      f.beam([[s * 1.8, deck + 0.05, z + m * 1.5], [s * 1.56, deck + 3.1, z + m * 0.1]], 0.24, 0.3, TEX.paint, RED_DARK, { lo: 0.7, end: 0.8 });
      for (const y of [0.55, 3.6]) f.beam([[s * (1.75 - y * 0.065), deck + y, z], [s * (1.74 - y * 0.065), deck + y + 0.28, z]], 0.72, 0.82, TEX.metal, BLACK);
      f.turned(s * 1.28, z, [[0.3, deck + tower - 0.95], [0.34, deck + tower - 0.75], [0.3, deck + tower - 0.55]], 8, TEX.metal, IRON, { foot: true });
      const block = [[-0.7, -0.9], [0.7, -0.9], [0.9, 0], [0.7, 0.9], [-0.7, 0.9], [-0.9, 0]].map(([x, q]) => [s * 1.75 + x * 0.7, m * (half + back) + q]);
      f.rise(block, [[anchors[k] - 1.4, 1.25], [anchors[k] + 0.55, 1], [anchors[k] + 0.85, 0.6]], TEX.concrete, CONCRETE, { lo: 0.55 });
      f.beam(hang([s * 1.28, deck + tower - 0.75, z], [s * 1.75, anchors[k] + 0.6, m * (half + back)], 0.25, 4), 0.14, 0.14, TEX.rope, IRON_LIGHT, { sides: 5, cap: false });
    }
    const bow = (/** @type {number} */ reach, /** @type {number} */ y, /** @type {number} */ up) => Array.from({ length: 7 }, (_, i) => {
      const t = i / 3 - 1;
      return /** @type {V3} */ ([t * reach, y + up * t * t, z]);
    });
    f.beam(bow(2.5, deck + tower, 0.3), 0.7, 0.36, TEX.paint, RED);
    f.beam(bow(2.75, deck + tower + 0.32, 0.4), 0.95, 0.26, TEX.metal, BLACK);
    f.beam([[-1.72, deck + tower - 1.9, z], [1.72, deck + tower - 1.9, z]], 0.3, 0.36, TEX.paint, RED);
    f.beam([[0, deck + 4.5, z], [0, deck + tower - 1.9, z]], 0.05, 0.05, TEX.metal, BLACK, { sides: 4, cap: false });
    lantern(f, glow, 0, deck + 4.0, z, 0.42, 0xff7a3a);
    f.quad([-1.2, deck, z - m * 0.2], [1.2, deck, z - m * 0.2], [1.2, feet[k] + 0.4, z + m * 4], [-1.2, feet[k] + 0.4, z + m * 4], TEX.wood, WOOD, 0.95, 0.75);
  });
  for (const s of [-1, 1]) {
    const x = (/** @type {number} */ z) => s * (wide + 0.05 + 0.28 * (z / half) ** 2);
    const row = Array.from({ length: 21 }, (_, i) => (i / 10 - 1) * half);
    f.beam(row.map((z) => /** @type {V3} */ ([x(z), cable(z), z])), 0.16, 0.16, TEX.rope, 0xa8352a, { sides: 5, cap: false });
    f.beam(row.map((z) => /** @type {V3} */ ([s * wide, deckAt(deck, z) - 0.12, z])), 0.15, 0.24, TEX.paint, RED, { cap: false });
    wires.run(f, row.map((z) => /** @type {V3} */ ([s * (wide + 0.03), deckAt(deck, z) + 0.6, z])));
    for (let i = 0; i <= 24; i++) {
      const z = (i / 12 - 1) * (half - 0.6);
      wires.run(f, [[s * wide, deckAt(deck, z), z], [x(z), cable(z), z]]);
    }
  }
  for (let z = -half + 0.05; z < half - 0.2; z += 0.43) {
    if (rng.chance(0.045)) continue;
    const [y, t, w] = [deckAt(deck, z), rng.range(-0.025, 0.025), wide + rng.range(0, 0.14)];
    const k = rng.range(0.7, 1.15);
    f.quad([-w, y + t, z + 0.36], [-w, y + t, z], [w, y - t, z], [w, y - t, z + 0.36], TEX.wood, WOOD, k);
    f.quad([-w, y + t - 0.07, z + 0.36], [-w, y + t - 0.07, z], [w, y - t - 0.07, z], [w, y - t - 0.07, z + 0.36], TEX.wood, WOOD_DARK, k * 0.8);
    for (const e of [0, 0.36]) f.quad([-w, y + t - 0.07, z + e], [w, y - t - 0.07, z + e], [w, y - t, z + e], [-w, y + t, z + e], TEX.wood, WOOD, k * 0.7);
  }
  LANTERNS.forEach((z, i) => {
    const [x, y] = [(i % 2 ? 1 : -1) * 0.9, deckAt(deck, z) - 1.35];
    wires.run(f, [[x, deckAt(deck, z) - 0.2, z], [x, y, z]]);
    lantern(f, glow, x, y, z, i % 3 === 0 ? 0.5 : 0.36, i % 3 === 0 ? 0xff8a40 : 0xff5a30);
  });
}

/** INAHO's sluice gate: two towers, the red leaf between them, the house with the winches across. @param {Forge} f @param {Forge} glow @param {Forge} wet */
function addGate(f, glow, wet) {
  const G = GATE;
  f.at(G.x, 0, G.z, G.yaw);
  glow.frame.copy(f.frame);
  wet.frame.copy(f.frame);
  const eight = (/** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ hx, /** @type {number} */ hz, cut = 0.55) => [
    [cx + hx, cz - hz + cut], [cx + hx, cz + hz - cut], [cx + hx - cut, cz + hz], [cx - hx + cut, cz + hz], [cx - hx, cz + hz - cut], [cx - hx, cz - hz + cut], [cx - hx + cut, cz - hz], [cx + hx - cut, cz - hz],
  ];
  for (const s of [-1, 1]) {
    f.rise(eight(s * G.half, 0, 2, 2.7), [[-0.6, 1.12], [G.above + 0.6, 1.04], [G.above + 1.1, 0.9], [G.floor - 1.7, 0.7], [G.floor - 0.5, 1.02], [G.floor, 1.02]], TEX.concrete, CONCRETE, { lo: 0.5, hi: 1.02, cap: false });
    for (const m of [-1, 1]) {
      f.beam([[s * G.half, 0, m * 3.3], [s * G.half, G.above + 1.6, m * 2.75], [s * G.half, G.floor - 1.5, m * 1.95], [s * G.half, G.floor - 0.3, m * 2.75]], 0.75, 0.7, TEX.concrete, CONCRETE_DARK, { lo: 0.6 });
      if (s > 0) {
        for (let i = 0; i < 4; i++) {
          const y = G.floor - 2.2 - i * 1.55;
          const z = (/** @type {number} */ h) => m * (3.3 - (h - G.above - 1.6) * 0.099);
          const [ua, ub] = [i / 4, (i + 1) / 4];
          const e = 0.74 * m;
          f.face([[s * G.half - e, y - 1.5, z(y - 1.5)], [s * G.half + e, y - 1.5, z(y - 1.5)], [s * G.half + e, y, z(y)], [s * G.half - e, y, z(y)]],
            [[ua, 1 - (TEX.name + 0.98) / STRIPS], [ub, 1 - (TEX.name + 0.98) / STRIPS], [ub, 1 - (TEX.name + 0.02) / STRIPS], [ua, 1 - (TEX.name + 0.02) / STRIPS]], 0xf2eee2, 1.05, 1.1);
        }
      }
    }
    // A ladder up its outer side and two pipes beside it.
    const wall = (/** @type {number} */ y) => s * (G.half + (y < G.above + 1 ? 2.3 : 1.95 - (y - G.above - 1) * 0.052));
    for (const z of [-0.55, -0.1]) f.beam([[wall(1), 1, z], [wall(G.above + 1.2), G.above + 1.2, z], [wall(G.floor), G.floor, z]], 0.07, 0.07, TEX.metal, IRON_LIGHT, { sides: 4, cap: false });
    for (let y = 3; y < G.floor; y += 0.4) f.beam([[wall(y), y, -0.55], [wall(y), y, -0.1]], 0.05, 0.05, TEX.metal, IRON_LIGHT, { sides: 3, cap: false });
    for (const z of [0.7, 1.1]) {
      f.beam([[wall(1) , 1, z], [wall(G.above + 1.2), G.above + 1.2, z], [wall(G.floor), G.floor - 0.4, z]], 0.2, 0.2, TEX.metal, z > 1 ? RED_DARK : IRON, { sides: 8, cap: false });
      for (const y of [3.5, 6, 9.5, 12.5]) f.beam([[wall(y), y, z], [wall(y), y + 0.14, z]], 0.32, 0.32, TEX.metal, BLACK, { sides: 8 });
    }
    // The leaf's track, a dark slot with a steel shoe.
    const inner = s * (G.half - 1.95);
    f.beam([[inner, 0, 0], [inner, G.floor - 1, 0]], 0.36, 1.2, TEX.metal, IRON, { lo: 0.55 });
    for (const [from, to, y0, y1] of [[-2.2, -G.up, G.above + 1, G.above + 0.9], [2.2, G.down, G.above - 0.4, G.below + 1.6]]) {
      const x = s * (G.half - 0.9);
      f.loft([[-1, 1.15], [y0, 0.42]].map(([, w], i) => /** @type {V3[]} */ ([[x - w, i ? y0 : -1, from], [x + w, i ? y0 : -1, from], [x + w, i ? y1 : -1, to], [x - w, i ? y1 : -1, to]])), TEX.concrete, CONCRETE, { lo: 0.5, hi: 1 });
      f.beam([[x, y0 + 0.1, from], [x, y1 + 0.1, to]], 1.15, 0.24, TEX.stone, STONE);
      for (let i = 1; i <= 3; i++) {
        const z = from + ((to - from) * i) / 3.4;
        const y = y0 + ((y1 - y0) * i) / 3.4;
        f.beam([[x + s * 1.7, 0.5, z], [x + s * 0.35, y, z]], 0.5, 0.6, TEX.concrete, CONCRETE_DARK, { lo: 0.6, end: 0.8 });
      }
    }
  }
  const w = G.half - 1.95;
  const bend = (/** @type {number} */ y) => -0.55 * Math.cos(((y - G.sill) / (G.leaf - G.sill) - 0.5) * Math.PI);
  const rows = 6;
  for (let i = 0; i < rows; i++) {
    const [y0, y1] = [G.sill + ((G.leaf - G.sill) * i) / rows, G.sill + ((G.leaf - G.sill) * (i + 1)) / rows];
    for (const off of [0, -0.28]) f.quad([-w, y0, bend(y0) + off], [w, y0, bend(y0) + off], [w, y1, bend(y1) + off], [-w, y1, bend(y1) + off], TEX.metal, 0xd02a1a, 0.62 + 0.07 * i, 0.68 + 0.07 * i);
    f.beam([[-w, y0 + 0.1, bend(y0) + 0.3], [w, y0 + 0.1, bend(y0) + 0.3]], 0.5, 0.24, TEX.paint, RED, { lo: 0.9 });
  }
  f.beam([[-w, G.leaf, 0.1], [w, G.leaf, 0.1]], 0.95, 0.34, TEX.paint, RED);
  for (let i = 0; i < 7; i++) {
    const x = -w + 1.1 + (i * (2 * w - 2.2)) / 6;
    f.beam(Array.from({ length: 5 }, (_, k) => {
      const y = G.sill + ((G.leaf - G.sill) * k) / 4;
      return /** @type {V3} */ ([x, y, bend(y) + 0.34]);
    }), 0.3, 0.62, TEX.paint, RED_DARK, { lo: 0.75 });
  }
  for (const x of [-4.4, 4.4]) {
    f.beam([[x, G.leaf, 0], [x, G.floor, 0]], 0.3, 0.3, TEX.metal, IRON_LIGHT, { sides: 6, lo: 0.9, cap: false });
    f.beam([[x, G.leaf + 0.1, 0], [x, G.leaf + 0.9, 0]], 0.95, 0.7, TEX.metal, BLACK, { end: 0.55 });
    f.turned(x, 0, [[0.85, G.floor - 0.7], [1.0, G.floor - 0.3], [1.0, G.floor]], 8, TEX.metal, IRON, { foot: true, cap: false });
  }
  const reach = G.half + 2.6;
  for (const z of [-1.9, 1.9]) f.beam([[-reach, G.floor - 0.2, z], [reach, G.floor - 0.2, z]], 0.6, 0.95, TEX.concrete, CONCRETE_DARK, { lo: 0.8 });
  const floor = eight(0, 0, reach + 0.3, 3.3, 0.9);
  f.rise(floor, [[G.floor - 0.12, 0.98], [G.floor + 0.08, 1], [G.floor + 0.25, 1]], TEX.concrete, CONCRETE, { lo: 0.75, foot: true });
  f.rise(eight(0, 0, reach - 0.6, 2.15, 0.7), [[G.floor + 0.2, 1], [G.floor + 0.55, 0.985], [G.floor + 2.5, 0.965]], TEX.concrete, CONCRETE, { lo: 0.75, hi: 1, cap: false });
  glow.frame.copy(f.frame);
  for (const m of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const x = -9.1 + i * 2.6;
      const z = m * 2.19;
      if (i === 5) f.quad([x - 0.9, G.floor + 1.05, z], [x + 0.9, G.floor + 1.05, z], [x + 0.9, G.floor + 2.1, z], [x - 0.9, G.floor + 2.1, z], TEX.metal, 0x14181c, 0.9);
      else glow.quad([x - 0.9, G.floor + 1.05, z], [x + 0.9, G.floor + 1.05, z], [x + 0.9, G.floor + 2.1, z], [x - 0.9, G.floor + 2.1, z], TEX.paper, 0xffc46a, 0.95, 0.65);
      f.beam([[x + 1.3, G.floor + 0.3, z], [x + 1.3, G.floor + 2.5, z * 0.97]], 0.26, 0.24, TEX.concrete, CONCRETE_DARK, { sides: 5, cap: false });
    }
    const rail = m * 3.05;
    for (let i = 0; i <= 14; i++) {
      const x = -reach + 0.4 + (i * (2 * reach - 0.8)) / 14;
      f.beam([[x, G.floor + 0.2, rail], [x, G.floor + 1.2, rail]], 0.07, 0.07, TEX.paint, RED, { sides: 4, cap: false });
    }
    for (const y of [0.72, 1.2]) f.beam([[-reach + 0.4, G.floor + y, rail], [reach - 0.4, G.floor + y, rail]], 0.08, 0.08, TEX.paint, RED, { sides: 4, cap: false });
    for (const x of [-4.2, 4.2]) {
      f.beam([[x, G.floor + 0.05, m * 3], [x, G.floor - 0.45, m * 2.75]], 0.6, 0.34, TEX.metal, BLACK, { end: 1.35 });
      glow.quad([x - 0.4, G.floor - 0.52, m * 2.95], [x + 0.4, G.floor - 0.52, m * 2.95], [x + 0.4, G.floor - 0.5, m * 2.5], [x - 0.4, G.floor - 0.5, m * 2.5], TEX.paper, 0xfff0d0, 1.3);
    }
  }
  /** The roof: a low vault of standing seams, its eaves far out. */
  const vault = Array.from({ length: 9 }, (_, i) => {
    const t = i / 4 - 1;
    return [t * 3.15, 2.5 + 1.0 * (1 - t * t) ** 0.8];
  });
  const slice = (/** @type {number} */ x, /** @type {number} */ k) => vault.map(([z, y]) => /** @type {V3} */ ([x, G.floor + 2.42 + (y - 2.42) * k, z * (0.9 + 0.1 * k)]));
  f.loft([slice(-reach - 0.5, 0.75), slice(-reach / 2, 1), slice(0, 1.12), slice(reach / 2, 1), slice(reach + 0.5, 0.75)], TEX.seam, 0x4f6a72, { closed: false, cap: false, lo: 0.95 });
  for (const e of [-1, 1]) f.lid(slice(e * (reach + 0.5), 0.75), TEX.metal, IRON, 0.8);
  for (const m of [-1, 1]) f.beam([[-reach - 0.55, G.floor + 2.47, m * 3.12], [reach + 0.55, G.floor + 2.47, m * 3.12]], 0.2, 0.26, TEX.metal, BLACK);
  f.beam([[-G.half, G.floor + 3, 0], [-G.half, G.top + 5, 0]], 0.24, 0.24, TEX.paint, 0xd8d2c8, { sides: 6, end: 0.5 });
  for (const y of [1.6, 3.2]) f.beam([[-G.half - 0.8, G.top + y, 0], [-G.half + 0.8, G.top + y, 0]], 0.08, 0.08, TEX.metal, IRON, { sides: 4 });
  glow.turned(-G.half, 0, [[0.1, G.top + 4.95], [0.24, G.top + 5.1], [0.1, G.top + 5.3]], 6, TEX.paper, 0xff3020, { cap: true });

  /** The water that shoots out under the leaf: thrown down, then foam that spreads and calms. [z, y, half width, whiteness] */
  const jet = [[-0.6, G.sill + 0.25, w, 0.5], [0.5, G.sill + 0.12, w, 0.8], [1.5, G.below + 0.32, w - 0.05, 1], [3.2, G.below + 0.12, w - 0.1, 1], [5.6, G.below + 0.06, w - 0.1, 0.75]];
  const [foam, sheet, calm] = [new THREE.Color(FOAM), new THREE.Color(SHEET), new THREE.Color(CALM)];
  let v = 0;
  for (let k = 0; k + 1 < jet.length; k++) {
    const [a, b] = [jet[k], jet[k + 1]];
    const v1 = v + Math.hypot(b[0] - a[0], b[1] - a[1]) / 5;
    const white = (a[3] + b[3]) / 2;
    const tint = (white > 0.35 ? sheet.clone().lerp(foam, (white - 0.35) / 0.65) : calm.clone().lerp(sheet, white / 0.35)).getHex();
    for (let i = 0; i < 12; i++) {
      const [s, t] = [i / 6 - 1, (i + 1) / 6 - 1];
      const u = ((i * 0.29) % 0.38) + 0.01;
      const wave = (/** @type {number} */ q, /** @type {number} */ c) => (k > 0 ? 0.1 * Math.sin(q * 9 + c * 2.1) * white : 0);
      wet.face([[s * b[2], b[1] + wave(s, k + 1), b[0]], [t * b[2], b[1] + wave(t, k + 1), b[0]], [t * a[2], a[1] + wave(t, k), a[0]], [s * a[2], a[1] + wave(s, k), a[0]]], [[u, -v1], [u + 0.1, -v1], [u + 0.1, -v], [u, -v]], tint, 1, 1);
    }
    v = v1;
  }
  const y = G.below + 0.05;
  for (let i = 0; i < 14; i++) {
    const [s, t] = [i / 7 - 1, (i + 1) / 7 - 1];
    FOAM_AT.forEach((u, k) => {
      const [z0, z1] = [5.6 + k * 3.2, 8.8 + k * 3.2];
      const o = v + i * 0.37 + k * 0.21;
      const [w0, w1] = [w - 0.1 + k * 0.5, w + 0.4 + k * 0.5];
      wet.face([[s * w1, y, z1], [t * w1, y, z1], [t * w0, y, z0], [s * w0, y, z0]], [[u, -o - 0.6], [u + FOAM_WIDE, -o - 0.6], [u + FOAM_WIDE, -o], [u, -o]], FOAM, 1, 1);
    });
  }
  // The held back water comes up to the leaf, where the river's own ends a little before it.
  const held = G.half - 1.4;
  wet.face([[-held, G.above + 0.02, -0.4], [held, G.above + 0.02, -0.4], [held, G.above + 0.02, -4.2], [-held, G.above + 0.02, -4.2]], [[0.55, 0], [0.61, 0], [0.61, 0.6], [0.55, 0.6]], CALM, 1, 1);
}

/** All of it as one group of six meshes. */
export class WatersideView {
  /** @param {WatersideData} data @param {import('../render/bake.js').LightGrid} grid */
  constructor(data, grid) {
    this.group = new THREE.Group();
    this.group.name = 'waterside';
    const [lake, gorge, gate, glow, wet] = Array.from({ length: 5 }, () => new Forge());
    const wires = new Wires();
    addWeir(lake, glow, wet, data);
    addBeach(lake, glow, wires, data);
    addVillage(lake, glow, wires, data);
    addFootbridge(gorge, glow, wires, data);
    addGate(gate, glow, wet);
    this.sheet = sheetTexture();
    const worn = wornTexture();
    const solid = psxLambert({ map: worn, vertexColors: true, baked: true, wet: true, side: THREE.DoubleSide });
    const water = psxLambert({ map: this.sheet, vertexColors: true, baked: true, wet: true, mirror: true, alphaTest: 0.5, side: THREE.DoubleSide });
    this.triangles = 0;
    /** The solid mesh of each place with its middle, for whoever hides what the haze has. @type {{ mesh: THREE.Mesh, x: number, z: number }[]} */
    this.places = [];
    const add = (/** @type {string} */ name, /** @type {THREE.BufferGeometry} */ geo, /** @type {THREE.Material} */ mat) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `waterside-${name}`;
      this.triangles += geo.getAttribute('position').count / 3;
      this.group.add(mesh);
      return mesh;
    };
    this.places.push({ mesh: add('lake', bakeGeometry(lake.geometry(), grid), solid), x: WEIR.x, z: (WEIR.z + TORII.z) / 2 });
    this.places.push({ mesh: add('gorge', bakeGeometry(gorge.geometry(), grid), solid), x: FOOTBRIDGE.x, z: FOOTBRIDGE.z });
    this.places.push({ mesh: add('gate', bakeGeometry(gate.geometry(), grid), solid), x: GATE.x, z: GATE.z });
    add('water', bakeGeometry(wet.geometry(), grid), water);
    add('glow', glow.geometry(), psxBasic({ map: worn, vertexColors: true, lit: true, side: THREE.DoubleSide }));
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.Float32BufferAttribute(wires.pos, 3));
    const lines = new THREE.LineSegments(line, psxLine({ color: 0x1a1a1c }));
    lines.name = 'waterside-wires';
    this.group.add(lines);
  }

  /** @param {number} dt */
  step(dt) {
    this.sheet.offset.y = (this.sheet.offset.y + dt * 0.55) % 1;
  }
}
