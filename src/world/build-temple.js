// @ts-check
/**
 * Builds the curved RYUMON temple geometry with no boxes: rounded stone terrace with curved steps,
 * 13x9 m hall with 8 red columns, double gold-tiled roof with 1.2 m upturned corners, two lofted
 * waving 5 m dragons facing a round pearl, curved incense burner, two sculpted stone lions,
 * red ellipsoid lamps between columns, and a curved perimeter low wall with a round moon gate.
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { TEMPLE_HALL, TEMPLE_MOON_R, TEMPLE_WALL_R } from './kuroshio/temple.js';

/** @typedef {import('./kuroshio/temple.js').TempleData} TempleData */
/** @typedef {import('../render/bake.js').LightGrid} LightGrid */
/** @typedef {[number, number, number]} V3 */

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();

const GOLD_TILE = 0xdcae2e;
const GOLD_DARK = 0xa87818;
const GOLD_BRIGHT = 0xf4cf58;
const RED = 0x9c1b18;
const RED_DARK = 0x6e1412;
const WALL_RED = 0x8e2420;
const CREAM = 0xe8dcc2;
const STONE = 0xb4ada0;
const STONE_DARK = 0x827c72;
const BRONZE = 0x5c462c;
const BRONZE_HI = 0x886a3a;
const JADE_GOLD = 0xe4b838;
const EMBER = 0xc84c18;

/** Gathers triangles with a color a corner. */
export class GeoAcc {
  constructor() {
    /** @type {number[]} */
    this.pos = [];
    /** @type {number[]} */
    this.nrm = [];
    /** @type {number[]} */
    this.col = [];
  }

  /** @param {number} hex @param {number} k @returns {V3} */
  tone(hex, k = 1) {
    _c.set(hex);
    return [Math.min(1, _c.r * k), Math.min(1, _c.g * k), Math.min(1, _c.b * k)];
  }

  /** @param {V3} p0 @param {V3} p1 @param {V3} p2 @param {number} hex @param {number} [k0] @param {number} [k1] @param {number} [k2] */
  tri(p0, p1, p2, hex, k0 = 1, k1 = k0, k2 = k0) {
    _a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    _b.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
    _n.crossVectors(_a, _b).normalize();
    const c0 = this.tone(hex, k0);
    const c1 = this.tone(hex, k1);
    const c2 = this.tone(hex, k2);
    this.pos.push(...p0, ...p1, ...p2);
    this.nrm.push(_n.x, _n.y, _n.z, _n.x, _n.y, _n.z, _n.x, _n.y, _n.z);
    this.col.push(...c0, ...c1, ...c2);
  }

  /** @param {V3} a @param {V3} b @param {V3} c @param {V3} d @param {number} hex @param {number} [lo] @param {number} [hi] @param {boolean} [flip] */
  quad(a, b, c, d, hex, lo = 1, hi = lo, flip = false) {
    if (flip) {
      this.tri(a, c, b, hex, lo, hi, lo);
      this.tri(a, d, c, hex, lo, hi, hi);
    } else {
      this.tri(a, b, c, hex, lo, lo, hi);
      this.tri(a, c, d, hex, lo, hi, hi);
    }
  }

  /** @param {V3[]} pts @param {number} y0 @param {number} y1 @param {number} hex @param {boolean} [capTop] @param {boolean} [capBot] */
  extrudeLoop(pts, y0, y1, hex, capTop = true, capBot = false) {
    const n = pts.length;
    let cx = 0;
    let cz = 0;
    for (const p of pts) {
      cx += p[0];
      cz += p[2];
    }
    cx /= n;
    cz /= n;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const shade = 0.78 + 0.24 * Math.abs(Math.cos((i / n) * Math.PI * 2 - 0.5));
      this.quad([a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], hex, shade * 0.85, shade * 1.05);
      if (capTop) this.tri([cx, y1, cz], [a[0], y1, a[2]], [b[0], y1, b[2]], hex, 1.08, 1.02, 1.02);
      if (capBot) this.tri([cx, y0, cz], [b[0], y0, b[2]], [a[0], y0, a[2]], hex, 0.65);
    }
  }

  /** @param {number} cx @param {number} cy @param {number} cz @param {[number, number][]} prof @param {number} segs @param {number} hex */
  lathe(cx, cy, cz, prof, segs, hex) {
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, y0] = prof[j];
      const [r1, y1] = prof[j + 1];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const sh = 0.76 + 0.28 * Math.cos(a0 - 0.7);
        const p0 = /** @type {V3} */ ([cx + Math.cos(a0) * r0, cy + y0, cz + Math.sin(a0) * r0]);
        const p1 = /** @type {V3} */ ([cx + Math.cos(a1) * r0, cy + y0, cz + Math.sin(a1) * r0]);
        const p2 = /** @type {V3} */ ([cx + Math.cos(a1) * r1, cy + y1, cz + Math.sin(a1) * r1]);
        const p3 = /** @type {V3} */ ([cx + Math.cos(a0) * r1, cy + y1, cz + Math.sin(a0) * r1]);
        if (r0 > 1e-4 && r1 > 1e-4) this.quad(p0, p3, p2, p1, hex, sh * 0.92, sh * 1.05);
        else if (r0 <= 1e-4 && r1 > 1e-4) this.tri(p0, p3, p2, hex, sh * 0.95);
        else if (r1 <= 1e-4 && r0 > 1e-4) this.tri(p0, p3, p1, hex, sh * 0.95);
      }
    }
  }

  /** @param {number} cx @param {number} cy @param {number} cz @param {number} rx @param {number} ry @param {number} rz @param {number} segU @param {number} segV @param {number} hex */
  ellipsoid(cx, cy, cz, rx, ry, rz, segU, segV, hex) {
    /** @type {[number, number][]} */
    const prof = [];
    for (let j = 0; j <= segV; j++) {
      const phi = -Math.PI / 2 + (j / segV) * Math.PI;
      prof.push([Math.cos(phi) * rx, Math.sin(phi) * ry]);
    }
    for (let j = 0; j < segV; j++) {
      const [r0, y0] = prof[j];
      const [r1, y1] = prof[j + 1];
      const zScale0 = r0 / (rx || 1);
      const zScale1 = r1 / (rx || 1);
      for (let i = 0; i < segU; i++) {
        const a0 = (i / segU) * Math.PI * 2;
        const a1 = ((i + 1) / segU) * Math.PI * 2;
        const sh = 0.72 + 0.34 * (0.5 + 0.5 * Math.sin(-Math.PI / 2 + ((j + 0.5) / segV) * Math.PI));
        const p0 = /** @type {V3} */ ([cx + Math.cos(a0) * r0, cy + y0, cz + Math.sin(a0) * rz * zScale0]);
        const p1 = /** @type {V3} */ ([cx + Math.cos(a1) * r0, cy + y0, cz + Math.sin(a1) * rz * zScale0]);
        const p2 = /** @type {V3} */ ([cx + Math.cos(a1) * r1, cy + y1, cz + Math.sin(a1) * rz * zScale1]);
        const p3 = /** @type {V3} */ ([cx + Math.cos(a0) * r1, cy + y1, cz + Math.sin(a0) * rz * zScale1]);
        if (j === 0) this.tri(p0, p3, p2, hex, sh);
        else if (j === segV - 1) this.tri(p0, p3, p1, hex, sh);
        else this.quad(p0, p3, p2, p1, hex, sh * 0.96, sh * 1.04);
      }
    }
  }

  /** @param {V3[]} spine @param {number[]} radii @param {number} sides @param {number} hex @param {boolean} [caps] */
  loft(spine, radii, sides, hex, caps = true) {
    /** @type {V3[][]} */
    const rings = [];
    for (let k = 0; k < spine.length; k++) {
      const p = spine[k];
      const prev = spine[Math.max(0, k - 1)];
      const next = spine[Math.min(spine.length - 1, k + 1)];
      let tx = next[0] - prev[0];
      let ty = next[1] - prev[1];
      let tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      [tx, ty, tz] = [tx / tl, ty / tl, tz / tl];
      const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [0, 0, 1];
      let ux = ty * up[2] - tz * up[1];
      let uy = tz * up[0] - tx * up[2];
      let uz = tx * up[1] - ty * up[0];
      const ul = Math.hypot(ux, uy, uz) || 1;
      [ux, uy, uz] = [ux / ul, uy / ul, uz / ul];
      const vx = ty * uz - tz * uy;
      const vy = tz * ux - tx * uz;
      const vz = tx * uy - ty * ux;
      const r = radii[k];
      /** @type {V3[]} */
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const ang = (i / sides) * Math.PI * 2;
        const ca = Math.cos(ang) * r;
        const sa = Math.sin(ang) * r;
        ring.push([p[0] + ux * ca + vx * sa, p[1] + uy * ca + vy * sa, p[2] + uz * ca + vz * sa]);
      }
      rings.push(ring);
    }
    for (let k = 0; k < rings.length - 1; k++) {
      const rA = rings[k];
      const rB = rings[k + 1];
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const sh = 0.72 + 0.34 * (0.5 + 0.5 * Math.sin((i / sides) * Math.PI * 2));
        this.quad(rA[i], rA[j], rB[j], rB[i], hex, sh * 0.94, sh * 1.06);
      }
    }
    if (caps) {
      for (const [endIdx, rev] of /** @type {[number, boolean][]} */ ([[0, true], [rings.length - 1, false]])) {
        const ring = rings[endIdx];
        const center = spine[endIdx];
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          if (rev) this.tri(center, ring[j], ring[i], hex, 0.92);
          else this.tri(center, ring[i], ring[j], hex, 1.04);
        }
      }
    }
  }

  /** @param {THREE.Matrix4} mat @param {boolean} [bake] */
  build(mat, bake = false) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.pos.length);
    const nrm = new Float32Array(this.nrm.length);
    const nMat = new THREE.Matrix3().getNormalMatrix(mat);
    for (let i = 0; i < this.pos.length; i += 3) {
      _v.set(this.pos[i], this.pos[i + 1], this.pos[i + 2]).applyMatrix4(mat);
      pos[i] = _v.x;
      pos[i + 1] = _v.y;
      pos[i + 2] = _v.z;
      _n.set(this.nrm[i], this.nrm[i + 1], this.nrm[i + 2]).applyMatrix3(nMat).normalize();
      nrm[i] = _n.x;
      nrm[i + 1] = _n.y;
      nrm[i + 2] = _n.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    if (bake) geo.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    return geo;
  }
}

/** @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} r @param {number} cornerSegs @returns {V3[]} */
export function roundedLoop(x0, x1, z0, z1, r, cornerSegs = 4) {
  const cr = Math.min(r, (x1 - x0) * 0.4, (z1 - z0) * 0.4);
  /** @type {[number, number, number][]} */
  const corners = [
    [x1 - cr, z1 - cr, 0],
    [x1 - cr, z0 + cr, -Math.PI / 2],
    [x0 + cr, z0 + cr, -Math.PI],
    [x0 + cr, z1 - cr, Math.PI / 2],
  ];
  /** @type {V3[]} */
  const pts = [];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= cornerSegs; i++) {
      const a = a0 + (i / cornerSegs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * cr, 0, cz + Math.sin(a) * cr]);
    }
  }
  return pts;
}

/** @param {GeoAcc} g @param {number} x0 @param {number} x1 @param {number} z0 @param {number} z1 @param {number} yEave @param {number} yTop @param {number} rxTop @param {number} rzTop @param {number} flare */
function goldRoofTier(g, x0, x1, z0, z1, yEave, yTop, rxTop, rzTop, flare) {
  const mx = (x0 + x1) / 2;
  const mz = (z0 + z1) / 2;
  const segsU = 8;
  const segsV = 6;
  /** @type {[number, number, number, number][]} */
  const sides = [
    [x0, z1, x1, z1],
    [x1, z1, x1, z0],
    [x1, z0, x0, z0],
    [x0, z0, x0, z1],
  ];
  /** @type {[number, number, number, number][]} */
  const tops = [
    [mx - rxTop, mz + rzTop, mx + rxTop, mz + rzTop],
    [mx + rxTop, mz + rzTop, mx + rxTop, mz - rzTop],
    [mx + rxTop, mz - rzTop, mx - rxTop, mz - rzTop],
    [mx - rxTop, mz - rzTop, mx - rxTop, mz + rzTop],
  ];
  for (let s = 0; s < 4; s++) {
    const [ax, az, bx, bz] = sides[s];
    const [tax, taz, tbx, tbz] = tops[s];
    const pt = (/** @type {number} */ fu, /** @type {number} */ fv) => {
      const ex = ax + (bx - ax) * fu;
      const ez = az + (bz - az) * fu;
      const tx = tax + (tbx - tax) * fu;
      const tz = taz + (tbz - taz) * fu;
      const x = ex + (tx - ex) * fv;
      const z = ez + (tz - ez) * fv;
      const edgeU = Math.abs(fu * 2 - 1);
      const lift = flare * edgeU * edgeU * (1 - fv * 0.85);
      const y = yEave + (yTop - yEave) * (fv * 0.34 + 0.66 * fv * fv) + lift;
      return /** @type {V3} */ ([x, y, z]);
    };
    for (let iv = 0; iv < segsV; iv++) {
      const fv0 = iv / segsV;
      const fv1 = (iv + 1) / segsV;
      for (let iu = 0; iu < segsU; iu++) {
        const fu0 = iu / segsU;
        const fu1 = (iu + 1) / segsU;
        const a = pt(fu0, fv0);
        const b = pt(fu1, fv0);
        const c = pt(fu1, fv1);
        const d = pt(fu0, fv1);
        const tileHex = (iu + iv) % 2 === 0 ? GOLD_TILE : (iv === 0 ? GOLD_BRIGHT : GOLD_DARK);
        const sh = 0.86 + fv1 * 0.24 + (iu % 2) * 0.08;
        g.quad(a, b, c, d, tileHex, sh * 0.9, sh * 1.05);
        g.quad([a[0], a[1] - 0.14, a[2]], [d[0], d[1] - 0.14, d[2]], [c[0], c[1] - 0.14, c[2]], [b[0], b[1] - 0.14, b[2]], RED_DARK, 0.72);
      }
    }
    for (let iu = 0; iu < segsU; iu++) {
      const a = pt(iu / segsU, 0);
      const b = pt((iu + 1) / segsU, 0);
      g.quad([a[0], a[1] - 0.23, a[2]], [b[0], b[1] - 0.23, b[2]], b, a, RED_DARK, 0.95);
      g.quad([a[0], a[1] - 0.35, a[2]], [b[0], b[1] - 0.35, b[2]], [b[0], b[1] - 0.23, b[2]], [a[0], a[1] - 0.23, a[2]], CREAM, 1.0);
    }
    const hip = [];
    const hipR = [];
    for (let iv = 0; iv <= segsV; iv++) {
      const q = pt(0, iv / segsV);
      hip.push(/** @type {V3} */ ([q[0], q[1] + 0.09, q[2]]));
      hipR.push(iv === 0 ? 0.14 : 0.11);
    }
    g.loft(hip, hipR, 6, GOLD_BRIGHT, true);
  }
}

/** @param {GeoAcc} g @param {number} dir @param {number} yRidge @param {number} zMid */
function addDragon(g, dir, yRidge, zMid) {
  const segs = 22;
  /** @type {V3[]} */
  const spine = [];
  /** @type {number[]} */
  const radii = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = dir * (5.6 - s * 4.88);
    const waveY = Math.sin(s * Math.PI * 2.5) * 0.48 + s * 0.42;
    const waveZ = Math.sin(s * Math.PI * 2.0) * 0.2;
    spine.push([x, yRidge + 0.22 + waveY, zMid + waveZ]);
    let r = 0.06 + Math.sin(s * Math.PI * 0.85) * 0.19;
    if (s > 0.86) r = 0.2 + (s - 0.86) * 0.72;
    radii.push(r);
  }
  g.loft(spine, radii, 8, JADE_GOLD, true);

  for (let i = 2; i < segs - 1; i += 2) {
    const p = spine[i];
    const fin = /** @type {V3} */ ([p[0], p[1] + radii[i] + 0.22, p[2]]);
    const next = spine[i + 1];
    g.tri([p[0], p[1] + radii[i] * 0.6, p[2]], [next[0], next[1] + radii[i + 1] * 0.5, next[2]], fin, RED, 1.08);
    g.tri([next[0], next[1] + radii[i + 1] * 0.5, next[2]], [p[0], p[1] + radii[i] * 0.6, p[2]], fin, RED, 0.92);
  }

  const head = spine[segs];
  const snoutX = head[0] - dir * 0.34;
  g.ellipsoid(snoutX, head[1] - 0.02, head[2], 0.22, 0.16, 0.18, 8, 6, GOLD_BRIGHT);
  g.ellipsoid(head[0], head[1] + 0.05, head[2], 0.28, 0.26, 0.28, 8, 6, JADE_GOLD);
  for (const zs of [-0.15, 0.15]) {
    const hornBase = /** @type {V3} */ ([head[0] + dir * 0.08, head[1] + 0.2, head[2] + zs]);
    const hornMid = /** @type {V3} */ ([head[0] + dir * 0.32, head[1] + 0.44, head[2] + zs * 1.45]);
    const hornTip = /** @type {V3} */ ([head[0] + dir * 0.56, head[1] + 0.58, head[2] + zs * 1.7]);
    g.loft([hornBase, hornMid, hornTip], [0.06, 0.04, 0.014], 5, RED, true);
  }
}

/** @param {GeoAcc} g @param {number} x @param {number} z @param {number} dir */
function addStoneLion(g, x, z, dir) {
  g.lathe(x, 0, z, [[0.72, -0.1], [0.76, 0], [0.76, 0.16], [0.68, 0.2], [0.62, 0.6], [0.72, 0.68], [0.72, 0.78], [0, 0.78]], 10, STONE);
  g.ellipsoid(x, 1.08, z - 0.08, 0.36, 0.34, 0.38, 10, 6, STONE);
  g.ellipsoid(x, 1.46, z + 0.08, 0.38, 0.36, 0.34, 10, 6, STONE);
  g.ellipsoid(x, 1.88, z + 0.2, 0.3, 0.28, 0.3, 10, 6, STONE_DARK);
  g.ellipsoid(x, 1.94, z + 0.24, 0.24, 0.22, 0.26, 10, 6, STONE);
  g.ellipsoid(x, 1.86, z + 0.44, 0.16, 0.12, 0.12, 8, 5, STONE);
  for (const sx of [-0.2, 0.2]) {
    g.loft(
      [[x + sx, 1.42, z + 0.22], [x + sx * 1.05, 1.12, z + 0.32], [x + sx, 0.84, z + 0.36]],
      [0.14, 0.12, 0.14], 7, STONE, true,
    );
    g.ellipsoid(x + sx, 0.86, z + 0.44, 0.14, 0.09, 0.16, 6, 4, STONE_DARK);
  }
  g.loft(
    [[x, 1.02, z - 0.38], [x + dir * 0.18, 1.32, z - 0.5], [x + dir * 0.12, 1.66, z - 0.4]],
    [0.09, 0.07, 0.05], 6, STONE_DARK, true,
  );
}

/** @param {GeoAcc} g @param {number} z */
function addIncenseBurner(g, z) {
  g.lathe(0, 0, z, [[1.1, -0.15], [1.06, 0.08], [0.96, 0.18], [0, 0.18]], 14, STONE_DARK);
  g.lathe(0, 0.18, z, [[0, 0.52], [0.46, 0.56], [0.68, 0.72], [0.74, 0.96], [0.64, 1.16], [0.7, 1.24], [0.58, 1.28], [0.52, 1.12], [0, 1.12]], 14, BRONZE);
  g.ellipsoid(0, 1.3, z, 0.48, 0.06, 0.48, 12, 4, EMBER);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    g.loft(
      [[ca * 0.52, 0.78, z + sa * 0.52], [ca * 0.68, 0.48, z + sa * 0.68], [ca * 0.58, 0.18, z + sa * 0.58]],
      [0.12, 0.1, 0.11], 6, BRONZE_HI, true,
    );
  }
  for (const s of [-1, 1]) {
    g.loft(
      [[s * 0.66, 0.98, z], [s * 0.96, 1.14, z], [s * 0.98, 1.38, z], [s * 0.72, 1.44, z], [s * 0.62, 1.22, z]],
      [0.08, 0.07, 0.07, 0.07, 0.07], 6, BRONZE_HI, true,
    );
  }
}

/** @param {GeoAcc} g */
function addWallAndMoonGate(g) {
  const moonHalfAng = Math.asin((TEMPLE_MOON_R + 0.9) / TEMPLE_WALL_R);
  const segs = 30;
  const rIn = TEMPLE_WALL_R - 0.24;
  const rOut = TEMPLE_WALL_R + 0.24;
  const startA = moonHalfAng;
  const endA = Math.PI * 2 - moonHalfAng;
  for (let i = 0; i < segs; i++) {
    const a0 = startA + ((endA - startA) * i) / segs;
    const a1 = startA + ((endA - startA) * (i + 1)) / segs;
    const p = (/** @type {number} */ r, /** @type {number} */ y, /** @type {number} */ a) => /** @type {V3} */ ([Math.sin(a) * r, y, Math.cos(a) * r]);
    g.quad(p(rOut, -0.6, a0), p(rOut, -0.6, a1), p(rOut, 0.32, a1), p(rOut, 0.32, a0), STONE, 0.85, 0.95);
    g.quad(p(rIn, -0.6, a1), p(rIn, -0.6, a0), p(rIn, 0.32, a0), p(rIn, 0.32, a1), STONE, 0.8, 0.92);
    g.quad(p(rOut, 0.32, a0), p(rOut, 0.32, a1), p(rOut, 1.42, a1), p(rOut, 1.42, a0), WALL_RED, 0.88, 1.0);
    g.quad(p(rIn, 0.32, a1), p(rIn, 0.32, a0), p(rIn, 1.42, a0), p(rIn, 1.42, a1), WALL_RED, 0.82, 0.96);
    g.quad(p(rOut + 0.08, 1.42, a0), p(rOut + 0.08, 1.42, a1), p(TEMPLE_WALL_R, 1.66, a1), p(TEMPLE_WALL_R, 1.66, a0), STONE, 0.95, 1.08);
    g.quad(p(rIn - 0.08, 1.42, a1), p(rIn - 0.08, 1.42, a0), p(TEMPLE_WALL_R, 1.66, a0), p(TEMPLE_WALL_R, 1.66, a1), STONE, 0.9, 1.04);
  }

  const zF = TEMPLE_WALL_R + 0.36;
  const zB = TEMPLE_WALL_R - 0.36;
  const cy = 1.5;
  const rHole = TEMPLE_MOON_R;
  const rRim = rHole + 0.22;
  const seg = 24;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const xH0 = Math.sin(a0) * rHole;
    const yH0 = Math.max(-0.4, cy + Math.cos(a0) * rHole);
    const xH1 = Math.sin(a1) * rHole;
    const yH1 = Math.max(-0.4, cy + Math.cos(a1) * rHole);
    const outerR = (/** @type {number} */ a) => {
      const ca = Math.cos(a);
      return 2.65 - 0.45 * (1 - ca) * 0.5;
    };
    const r0 = outerR(a0);
    const r1 = outerR(a1);
    const xO0 = Math.sin(a0) * r0;
    const yO0 = Math.max(-0.4, cy + Math.cos(a0) * (r0 * 0.85));
    const xO1 = Math.sin(a1) * r1;
    const yO1 = Math.max(-0.4, cy + Math.cos(a1) * (r1 * 0.85));
    const xM0 = Math.sin(a0) * rRim;
    const yM0 = Math.max(-0.4, cy + Math.cos(a0) * rRim);
    const xM1 = Math.sin(a1) * rRim;
    const yM1 = Math.max(-0.4, cy + Math.cos(a1) * rRim);
    g.quad([xM0, yM0, zF], [xM1, yM1, zF], [xO1, yO1, zF], [xO0, yO0, zF], CREAM, 0.92, 1.02);
    g.quad([xM1, yM1, zB], [xM0, yM0, zB], [xO0, yO0, zB], [xO1, yO1, zB], CREAM, 0.86, 0.98);
    g.quad([xO0, yO0, zF], [xO1, yO1, zF], [xO1, yO1, zB], [xO0, yO0, zB], GOLD_DARK, 0.9, 1.04);
    g.quad([xH0, yH0, zF + 0.04], [xH1, yH1, zF + 0.04], [xM1, yM1, zF + 0.04], [xM0, yM0, zF + 0.04], STONE, 0.96, 1.08);
    g.quad([xH1, yH1, zB - 0.04], [xH0, yH0, zB - 0.04], [xM0, yM0, zB - 0.04], [xM1, yM1, zB - 0.04], STONE, 0.9, 1.0);
    g.quad([xH0, yH0, zB], [xH1, yH1, zB], [xH1, yH1, zF], [xH0, yH0, zF], STONE_DARK, 0.84, 0.96);
  }
}

/**
 * @param {TempleData} data
 * @param {LightGrid | null} [grid]
 */
export function buildTemple(data, grid = null) {
  const solid = new GeoAcc();
  const glow = new GeoAcc();
  const hz = TEMPLE_HALL.zOff;

  const platLoop = roundedLoop(-8.2, 8.2, hz - 5.9, hz + 5.9, 1.6, 4);
  solid.extrudeLoop(platLoop, -0.8, 0.92, STONE, false, false);
  const rimLoop = roundedLoop(-8.4, 8.4, hz - 6.1, hz + 6.1, 1.7, 4);
  solid.extrudeLoop(rimLoop, 0.82, 1.0, CREAM, true, false);

  const stepZ0 = hz + 5.65;
  for (let i = 0; i < 5; i++) {
    const t = i / 5;
    const zFront = stepZ0 + (5 - i) * 0.44;
    const yTop = 0.2 * (i + 1);
    const loop = roundedLoop(-2.25, 2.25, stepZ0, zFront, 0.35, 3);
    solid.extrudeLoop(loop, yTop - 0.22, yTop, i % 2 === 0 ? STONE : CREAM, true, false);
    if (i === 0) solid.extrudeLoop(loop, -0.4, 0.01, STONE_DARK, false, false);
    void t;
  }
  for (const sx of [-2.42, 2.42]) {
    solid.loft(
      [[sx, 0.15, stepZ0 + 2.3], [sx, 0.58, stepZ0 + 1.35], [sx, 1.18, stepZ0 + 0.3], [sx, 1.25, stepZ0 - 0.15]],
      [0.2, 0.22, 0.22, 0.24], 8, STONE, true,
    );
  }

  const hallLoop = roundedLoop(-5.85, 5.85, hz - 3.9, hz + 3.9, 0.55, 3);
  solid.extrudeLoop(hallLoop, 1.0, 4.95, WALL_RED, true, false);
  const doorArch = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    doorArch.push(/** @type {V3} */ ([Math.cos(a) * 1.15, 2.35 + Math.sin(a) * 1.05, hz + 3.96]));
  }
  solid.loft(doorArch, doorArch.map(() => 0.12), 6, GOLD_TILE, true);
  solid.loft([[-1.15, 1.0, hz + 3.96], [-1.15, 2.35, hz + 3.96]], [0.12, 0.12], 6, GOLD_TILE, true);
  solid.loft([[1.15, 1.0, hz + 3.96], [1.15, 2.35, hz + 3.96]], [0.12, 0.12], 6, GOLD_TILE, true);
  for (let i = 0; i < 10; i++) {
    solid.tri([0, 2.35, hz + 3.95], doorArch[i], doorArch[i + 1], RED_DARK, 0.72);
  }
  solid.quad([-1.12, 1.0, hz + 3.94], [1.12, 1.0, hz + 3.94], [1.12, 2.35, hz + 3.94], [-1.12, 2.35, hz + 3.94], RED_DARK, 0.65);

  for (const cz of [hz + 4.2, hz - 4.2]) {
    for (const cx of [-6.15, -2.05, 2.05, 6.15]) {
      solid.lathe(cx, 1.0, cz, [[0.42, 0], [0.46, 0.16], [0.38, 0.3], [0.28, 0.36]], 10, STONE);
      solid.lathe(cx, 1.36, cz, [[0.29, 0], [0.27, 2.2], [0.24, 3.35], [0.38, 3.55], [0.44, 3.7]], 10, RED);
    }
  }

  for (const cz of [hz + 4.2, hz - 4.2]) {
    for (const lx of [-4.1, 0, 4.1]) {
      solid.loft([[lx, 4.75, cz], [lx, 4.18, cz]], [0.03, 0.03], 5, GOLD_DARK, true);
      solid.lathe(lx, 3.58, cz, [[0.03, -0.22], [0.12, 0], [0.12, 0.06], [0, 0.06]], 6, GOLD_TILE);
      solid.lathe(lx, 4.12, cz, [[0.14, 0], [0.14, 0.07], [0, 0.1]], 6, GOLD_TILE);
      glow.ellipsoid(lx, 3.88, cz, 0.28, 0.26, 0.28, 10, 6, 0xee2a18);
    }
  }

  goldRoofTier(solid, -8.5, 8.5, hz - 6.3, hz + 6.3, 4.95, 6.25, 5.3, 4.1, 1.2);

  const neckLoop = roundedLoop(-5.3, 5.3, hz - 4.0, hz + 4.0, 0.45, 3);
  solid.extrudeLoop(neckLoop, 5.95, 7.25, WALL_RED, false, false);
  const trimLoop = roundedLoop(-5.45, 5.45, hz - 4.15, hz + 4.15, 0.48, 3);
  solid.extrudeLoop(trimLoop, 6.85, 7.12, GOLD_TILE, true, false);

  goldRoofTier(solid, -7.1, 7.1, hz - 5.2, hz + 5.2, 7.15, 9.85, 5.6, 0.16, 1.2);

  solid.loft([[-5.7, 10.02, hz], [5.7, 10.02, hz]], [0.22, 0.22], 8, GOLD_BRIGHT, true);
  solid.lathe(0, 10.12, hz, [[0.24, 0], [0.16, 0.14], [0.28, 0.24], [0, 0.26]], 10, GOLD_TILE);
  glow.ellipsoid(0, 10.72, hz, 0.42, 0.42, 0.42, 12, 8, 0xfff0a4);
  addDragon(solid, -1, 9.95, hz);
  addDragon(solid, 1, 9.95, hz);

  addIncenseBurner(solid, 9.6);
  addStoneLion(solid, -3.1, 10.2, -1);
  addStoneLion(solid, 3.1, 10.2, 1);
  addWallAndMoonGate(solid);

  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(data.x, data.y, data.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), data.yaw),
    new THREE.Vector3(1, 1, 1),
  );
  const solidGeo = grid ? bakeGeometry(solid.build(mat, false), grid) : solid.build(mat, true);
  const glowGeo = glow.build(mat, false);
  const group = new THREE.Group();
  group.name = 'ryumon-temple';
  const solidMat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
  const glowMat = psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide });
  const solidMesh = new THREE.Mesh(solidGeo, solidMat);
  solidMesh.name = 'temple-solid';
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.name = 'temple-glow';
  group.add(solidMesh, glowMesh);

  const triangles = (solid.pos.length + glow.pos.length) / 9;

  function dispose() {
    group.parent?.remove(group);
    solidGeo.dispose();
    glowGeo.dispose();
    solidMat.dispose();
    glowMat.dispose();
  }

  return { group, triangles, burnerAt: data.burnerAt, dispose };
}
