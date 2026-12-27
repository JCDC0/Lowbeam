/**
 * Pure low-poly vehicle body builders for TALA's jeepney and tricycle.
 * Frame: +z forward, +x left (curb side on keep-left roads), y up, origin on the ground.
 * Dispatched from `fleetBody` in `fleet.js` without changing `FLEET`, `TRUCKS` or `HEAVY`.
 */

import { toModel } from './fleet.js';

/** @typedef {[number, number, number]} P3 */

export const JEEPNEY_NAMES = ['TALA', 'PALENGKE', 'SIMBAHAN'];
export const JEEPNEY_SLOGANS = [
  'BYAHE NA',
  'MABUHAY',
  'HARING DAAN',
  'BIDA SA KALYE',
  'LAKBAY TALA',
  'SULONG',
  'KALSADA',
  'KAPIT LANG',
];

const OWN_COLORS = {
  stripeA: 0xf4c424,
  stripeB: 0xf0ece0,
  stripeC: 0xcf2e24,
  wood: 0x6b4a2e,
  seat: 0x3b2a22,
  step: 0x454a52,
  board: 0xf2ebd8,
  skin: 0x9c6e4e,
  jacket: 0x26486b,
  pants: 0x282d38,
  helmet: 0xdedad0,
  visor: 0x161b24,
  sideSeat: 0x5c2020,
  engine: 0x3b4048,
};

const sub = (/** @type {P3} */ a, /** @type {P3} */ b) => /** @type {P3} */ ([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
const cross = (/** @type {P3} */ a, /** @type {P3} */ b) => /** @type {P3} */ ([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
const dot = (/** @type {P3} */ a, /** @type {P3} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Collects unmirrored and optionally mirrored faces without adding hidden bevel bloat. */
class RawMesh {
  constructor() {
    /** @type {Record<string, number[]>} */
    this.parts = {};
  }

  /** @param {string} key @param {P3} a @param {P3} b @param {P3} c @param {P3} out @param {boolean} [mirror] */
  tri(key, a, b, c, out, mirror = false) {
    const n = cross(sub(b, a), sub(c, a));
    if (dot(n, n) < 1e-12) return;
    if (dot(n, out) < 0) [b, c] = [c, b];
    const list = (this.parts[key] ??= []);
    list.push(...a, ...b, ...c);
    if (mirror) list.push(-a[0], a[1], a[2], -c[0], c[1], c[2], -b[0], b[1], b[2]);
  }

  /** @param {string} key @param {P3} a @param {P3} b @param {P3} c @param {P3} d @param {P3} out @param {boolean} [mirror] */
  quad(key, a, b, c, d, out, mirror = false) {
    this.tri(key, a, b, c, out, mirror);
    this.tri(key, a, c, d, out, mirror);
  }

  /** @param {string} key @param {P3} a @param {P3} b @param {P3} c @param {P3} d @param {boolean} [mirror] */
  plate(key, a, b, c, d, mirror = false) {
    const n = cross(sub(b, a), sub(c, a));
    const list = (this.parts[key] ??= []);
    if (dot(n, n) < 1e-12) return;
    list.push(...a, ...b, ...c, ...a, ...c, ...d);
    if (mirror) list.push(-a[0], a[1], a[2], -c[0], c[1], c[2], -b[0], b[1], b[2], -a[0], a[1], a[2], -d[0], d[1], d[2], -c[0], c[1], c[2]);
  }

  /** @param {string} key @param {P3} lo @param {P3} hi @param {string} [faces] @param {boolean} [mirror] */
  box(key, lo, hi, faces = 'fklrtb', mirror = false) {
    const [x0, y0, z0] = lo;
    const [x1, y1, z1] = hi;
    for (const s of faces) {
      if (s === 'f') this.quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], mirror);
      else if (s === 'k') this.quad(key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], mirror);
      else if (s === 'l') this.quad(key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], mirror);
      else if (s === 'r') this.quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], mirror);
      else if (s === 't') this.quad(key, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], mirror);
      else if (s === 'b') this.quad(key, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], mirror);
    }
  }

  /**
   * Connects two closed or open rings of equal length with outward normals computed from `center`.
   * @param {string} key @param {P3[]} a @param {P3[]} b @param {P3} center @param {boolean} [closed] @param {boolean} [mirror]
   */
  loft(key, a, b, center, closed = false, mirror = false) {
    const n = a.length;
    const end = closed ? n : n - 1;
    for (let i = 0; i < end; i++) {
      const j = (i + 1) % n;
      const m = /** @type {P3} */ ([
        (a[i][0] + a[j][0] + b[i][0] + b[j][0]) * 0.25 - center[0],
        (a[i][1] + a[j][1] + b[i][1] + b[j][1]) * 0.25 - center[1],
        (a[i][2] + a[j][2] + b[i][2] + b[j][2]) * 0.25 - center[2],
      ]);
      this.quad(key, a[i], a[j], b[j], b[i], m, mirror);
    }
  }

  /** @param {string} key @param {P3} a @param {P3} b @param {number} r0 @param {number} r1 @param {number} [sides] @param {boolean} [caps] @param {boolean} [mirror] */
  tube(key, a, b, r0, r1 = r0, sides = 6, caps = false, mirror = false) {
    const d = sub(b, a);
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    const t = /** @type {P3} */ ([d[0] / len, d[1] / len, d[2] / len]);
    const ref = /** @type {P3} */ (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    const u0 = cross(t, ref);
    const ul = Math.hypot(u0[0], u0[1], u0[2]) || 1;
    const u = /** @type {P3} */ ([u0[0] / ul, u0[1] / ul, u0[2] / ul]);
    const v = cross(t, u);
    /** @param {P3} p @param {number} r @param {number} i */
    const pt = (p, r, i) => {
      const ang = (i / sides) * Math.PI * 2;
      const c = Math.cos(ang) * r;
      const s = Math.sin(ang) * r;
      return /** @type {P3} */ ([p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]);
    };
    const rA = Array.from({ length: sides }, (_, i) => pt(a, r0, i));
    const rB = Array.from({ length: sides }, (_, i) => pt(b, r1, i));
    const mid = /** @type {P3} */ ([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5]);
    this.loft(key, rA, rB, mid, true, mirror);
    if (caps) {
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        this.tri(key, a, rA[i], rA[j], /** @type {P3} */ ([-t[0], -t[1], -t[2]]), mirror);
        this.tri(key, b, rB[j], rB[i], t, mirror);
      }
    }
  }

  /** @param {string} key @param {P3} c @param {number} r @param {number} [sides] @param {number} [depth] @param {boolean} [mirror] */
  discZ(key, c, r, sides = 8, depth = 0.03, mirror = false) {
    const rim = Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      return /** @type {P3} */ ([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + depth]);
    });
    const tip = /** @type {P3} */ ([c[0], c[1], c[2] + depth * 1.15]);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.tri(key, tip, rim[i], rim[j], [0, 0, depth >= 0 ? 1 : -1], mirror);
    }
  }

  /** @param {string} key @param {P3} c @param {number} r @param {number} [sides] @param {number} [depth] @param {number} [rOut] @param {boolean} [mirror] */
  bezelZ(key, c, r, sides = 8, depth = 0.06, rOut = r * 1.24, mirror = false) {
    const a = Array.from({ length: sides }, (_, i) => {
      const ang = (i / sides) * Math.PI * 2;
      return /** @type {P3} */ ([c[0] + Math.cos(ang) * rOut, c[1] + Math.sin(ang) * rOut, c[2]]);
    });
    const b = Array.from({ length: sides }, (_, i) => {
      const ang = (i / sides) * Math.PI * 2;
      return /** @type {P3} */ ([c[0] + Math.cos(ang) * rOut, c[1] + Math.sin(ang) * rOut, c[2] + depth]);
    });
    this.loft(key, a, b, c, true, mirror);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const inA = /** @type {P3} */ ([c[0] + (a[i][0] - c[0]) * (r / rOut), c[1] + (a[i][1] - c[1]) * (r / rOut), c[2] + depth]);
      const inB = /** @type {P3} */ ([c[0] + (a[j][0] - c[0]) * (r / rOut), c[1] + (a[j][1] - c[1]) * (r / rOut), c[2] + depth]);
      this.quad(key, b[i], b[j], inB, inA, [0, 0, depth >= 0 ? 1 : -1], mirror);
    }
  }

  /**
   * Low-poly smooth wheel along X with `sides` faces (10 gives 36 deg, below the 38 deg smooth crease).
   * @param {number} x @param {number} z @param {number} r @param {number} width @param {number} [sides] @param {boolean} [mirror]
   */
  wheel(x, z, r, width, sides = 10, mirror = false) {
    const h = width * 0.5;
    const rim = r * 0.64;
    /** @param {number} dx @param {number} rad */
    const ring = (dx, rad) => Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      return /** @type {P3} */ ([x + dx, r + Math.sin(a) * rad, z + Math.cos(a) * rad]);
    });
    const inTire = ring(-h, r);
    const outTire = ring(h, r);
    const outRim = ring(h - 0.008, rim);
    const inRim = ring(-h + 0.008, rim);
    const outSide = x >= 0 ? 1 : -1;
    const faceOut = /** @type {P3} */ ([outSide, 0, 0]);
    const faceIn = /** @type {P3} */ ([-outSide, 0, 0]);
    const hub = /** @type {P3} */ ([x + (outSide > 0 ? h - 0.035 : -h + 0.035), r, z]);
    const back = /** @type {P3} */ ([x + (outSide > 0 ? -h + 0.035 : h - 0.035), r, z]);
    const outerA = outSide > 0 ? outTire : inTire;
    const outerB = outSide > 0 ? outRim : inRim;
    const innerA = outSide > 0 ? inTire : outTire;
    const innerB = outSide > 0 ? inRim : outRim;
    this.loft('tire', inTire, outTire, [x, r, z], true, mirror);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.quad('tire', outerA[i], outerA[j], outerB[j], outerB[i], faceOut, mirror);
      this.tri('tire', back, innerA[j], innerA[i], faceIn, mirror);
      this.tri('rim', hub, outerB[i], outerB[j], faceOut, mirror);
    }
  }
}

/** Rearing hood horse ornament in chrome on a small pedestal, mirrored about x = 0. @param {RawMesh} m @param {number} yBase @param {number} zBase */
function hoodHorse(m, yBase, zBase) {
  m.box('chrome', [0, yBase, zBase - 0.08], [0.055, yBase + 0.045, zBase + 0.08], 'flt', true);
  const body = /** @type {P3[]} */ ([
    [0.028, yBase + 0.13, zBase - 0.085],
    [0.032, yBase + 0.18, zBase + 0.01],
    [0.024, yBase + 0.27, zBase + 0.12],
    [0.018, yBase + 0.36, zBase + 0.155],
    [0.014, yBase + 0.32, zBase + 0.22],
    [0.026, yBase + 0.23, zBase + 0.14],
    [0.032, yBase + 0.13, zBase + 0.05],
    [0.028, yBase + 0.05, zBase - 0.075],
  ]);
  for (let i = 1; i < body.length - 1; i++) {
    m.tri('chrome', body[0], body[i], body[i + 1], [1, 0, 0], true);
  }
  const cMid = /** @type {P3} */ ([0, yBase + 0.2, zBase + 0.04]);
  for (let i = 0; i < body.length; i++) {
    const j = (i + 1) % body.length;
    const p0 = body[i];
    const p1 = body[j];
    const q0 = /** @type {P3} */ ([0, p0[1], p0[2]]);
    const q1 = /** @type {P3} */ ([0, p1[1], p1[2]]);
    m.quad('chrome', p0, p1, q1, q0, [0, (p0[1] + p1[1]) * 0.5 - cMid[1], (p0[2] + p1[2]) * 0.5 - cMid[2]], true);
  }
  m.tube('chrome', [0.022, yBase + 0.15, zBase + 0.07], [0.024, yBase + 0.23, zBase + 0.175], 0.013, 0.008, 3, false, true);
  m.tri('chrome', [0, yBase + 0.15, zBase - 0.08], [0.018, yBase + 0.23, zBase - 0.18], [0.018, yBase + 0.12, zBase - 0.15], [0, 0, -1], true);
}

/** Builds a Filipino jeepney with long nose, chrome slatted grille, hood horse, open windows, roof rack and rear step. */
function jeepney() {
  const m = new RawMesh();
  const r = 0.35;
  const fz = 1.62;
  const rz = -1.35;
  const wx = 0.81;
  m.wheel(wx, fz, r, 0.23, 10, true);
  m.wheel(wx, rz, r, 0.23, 10, true);
  m.box('chrome', [wx + 0.125, r - 0.05, fz - 0.05], [wx + 0.145, r + 0.05, fz + 0.05], 'l', true);
  m.box('chrome', [wx + 0.125, r - 0.05, rz - 0.05], [wx + 0.145, r + 0.05, rz + 0.05], 'l', true);

  m.box('under', [0, 0.32, -2.55], [0.44, 0.44, 2.52], 'fbkl', true);
  m.tube('chrome', [-0.46, 0.34, -2.0], [-0.46, 0.32, -2.62], 0.032, 0.032, 4, false, false);

  m.quad('chrome', [0, 0.36, 2.75], [0.76, 0.36, 2.73], [0.76, 0.56, 2.73], [0, 0.56, 2.75], [0, 0, 1], true);
  m.quad('chrome', [0.76, 0.36, 2.73], [0.96, 0.38, 2.58], [0.96, 0.55, 2.58], [0.76, 0.56, 2.73], [0.6, 0, 0.8], true);
  m.quad('chrome', [0.96, 0.38, 2.58], [0.96, 0.38, 2.44], [0.96, 0.55, 2.44], [0.96, 0.55, 2.58], [1, 0, 0], true);
  m.quad('chrome', [0, 0.56, 2.75], [0.76, 0.56, 2.73], [0.76, 0.56, 2.54], [0, 0.56, 2.54], [0, 1, 0], true);
  m.quad('chrome', [0, 0.36, 2.54], [0.76, 0.36, 2.54], [0.76, 0.36, 2.73], [0, 0.36, 2.75], [0, -1, 0], true);
  m.box('under', [0, 0.42, 2.742], [0.18, 0.53, 2.76], 'f', true);
  m.box('plate', [0, 0.43, 2.755], [0.16, 0.52, 2.77], 'f', true);
  m.discZ('lamp', [0.46, 0.46, 2.73], 0.055, 6, 0.028, true);

  for (const bx of [0.89]) {
    m.tube('chrome', [bx, 0.55, 2.6], [bx, 1.24, 2.58], 0.02, 0.012, 3, false, true);
  }

  m.box('under', [0, 0.56, 2.54], [0.56, 1.28, 2.58], 'f', true);
  m.box('chrome', [0, 1.26, 2.52], [0.6, 1.33, 2.64], 'flt', true);
  m.box('chrome', [0, 0.54, 2.52], [0.6, 0.6, 2.64], 'flb', true);
  m.box('chrome', [0.54, 0.56, 2.52], [0.6, 1.28, 2.64], 'fl', true);
  for (let i = 0; i <= 3; i++) {
    const gx = i === 0 ? 0 : i * 0.145;
    const w = i === 0 ? 0.02 : 0.018;
    m.box('chrome', [i === 0 ? 0 : gx - w, 0.6, 2.57], [gx + w, 1.26, 2.625], i === 0 ? 'fl' : 'flr', true);
  }
  for (const gy of [0.78, 1.02]) {
    m.box('chrome', [0, gy - 0.014, 2.575], [0.55, gy + 0.014, 2.62], 'f', true);
  }

  const hBack = /** @type {P3[]} */ ([[0, 1.42, 0.96], [0.22, 1.4, 0.96], [0.56, 1.35, 0.96], [0.76, 1.18, 0.96]]);
  const hMid = /** @type {P3[]} */ ([[0, 1.38, 1.85], [0.2, 1.36, 1.85], [0.52, 1.31, 1.85], [0.66, 1.18, 1.85]]);
  const hFront = /** @type {P3[]} */ ([[0, 1.33, 2.56], [0.18, 1.31, 2.56], [0.5, 1.27, 2.56], [0.59, 1.16, 2.56]]);
  m.loft('paint', hBack, hMid, [0, 0.8, 1.4], false, true);
  m.loft('paint', hMid, hFront, [0, 0.8, 2.1], false, true);
  m.quad('stripeA', [0.06, 1.41, 1.0], [0.18, 1.4, 1.0], [0.16, 1.32, 2.52], [0.05, 1.335, 2.52], [0, 1, 0], true);
  m.quad('stripeC', [0.18, 1.4, 1.0], [0.25, 1.39, 1.0], [0.23, 1.31, 2.52], [0.16, 1.32, 2.52], [0, 1, 0], true);
  m.quad('paint', [0.56, 1.35, 0.96], [0.59, 1.16, 2.56], [0.59, 0.62, 2.56], [0.76, 0.62, 0.96], [1, 0, 0], true);
  m.quad('stripeB', [0.65, 1.06, 1.02], [0.61, 1.04, 2.5], [0.61, 0.95, 2.5], [0.65, 0.97, 1.02], [1, 0, 0], true);
  m.quad('chrome', [0.65, 0.95, 1.1], [0.62, 0.93, 2.46], [0.62, 0.9, 2.46], [0.65, 0.92, 1.1], [1, 0, 0], true);
  m.quad('under', [0.65, 0.88, 1.18], [0.63, 0.86, 2.28], [0.63, 0.72, 2.28], [0.65, 0.74, 1.18], [1, 0, 0], true);

  hoodHorse(m, 1.33, 2.18);

  const fPts = [0, 0.25, 0.55, 0.8, 1].map((u) => {
    const ang = Math.PI * (0.04 + 0.92 * u);
    const rr = r + 0.14;
    return [fz + Math.cos(ang) * rr, r + Math.sin(ang) * rr];
  });
  for (let i = 0; i < fPts.length - 1; i++) {
    const [z0, y0] = fPts[i];
    const [z1, y1] = fPts[i + 1];
    m.quad('paint', [0.58, y0, z0], [0.95, y0 - 0.04, z0], [0.95, y1 - 0.04, z1], [0.58, y1, z1], [0.2, y0 - r, z0 - fz], true);
    m.quad('chrome', [0.93, y0 - 0.04, z0], [0.958, y0 - 0.06, z0], [0.958, y1 - 0.06, z1], [0.93, y1 - 0.04, z1], [1, 0, 0], true);
    m.quad('under', [0.58, r + 0.04, fz], [0.61, y0, z0], [0.61, y1, z1], [0.58, y1, z1], [1, 0, 0], true);
  }
  m.quad('paint', [0.58, 0.58, 2.52], [0.95, 0.58, 2.48], [0.95, 0.98, 2.38], [0.58, 0.98, 2.46], [0, 0, 1], true);
  m.quad('paint', [0.95, 0.58, 2.48], [0.95, 0.58, 1.98], [0.95, 0.88, 1.98], [0.95, 0.98, 2.38], [1, 0, 0], true);
  m.quad('step', [0.6, 0.42, 0.45], [0.94, 0.42, 0.45], [0.94, 0.46, 1.15], [0.6, 0.46, 1.15], [0, 1, 0], true);

  m.bezelZ('chrome', [0.76, 0.9, 2.46], 0.11, 8, 0.08, 0.145, true);
  m.discZ('lamp', [0.76, 0.9, 2.48], 0.105, 8, 0.068, true);
  m.box('signal', [0.64, 0.65, 2.47], [0.85, 0.74, 2.53], 'fltb', true);

  m.quad('paint', [0, 1.38, 0.96], [0.88, 1.34, 0.94], [0.88, 1.4, 0.84], [0, 1.44, 0.86], [0, 0.6, 0.8], true);
  m.quad('glass', [0.03, 1.44, 0.85], [0.82, 1.4, 0.83], [0.8, 1.96, 0.54], [0.03, 2.0, 0.56], [0, 0.45, 0.9], true);
  m.quad('trim', [0, 1.44, 0.86], [0.032, 1.44, 0.855], [0.032, 2.0, 0.565], [0, 2.0, 0.57], [0, 0.45, 0.9], true);
  m.quad('chrome', [0.82, 1.4, 0.84], [0.89, 1.38, 0.84], [0.87, 1.98, 0.54], [0.8, 1.96, 0.54], [0.3, 0.4, 0.85], true);
  m.quad('paint', [0.88, 1.34, 0.94], [0.92, 1.34, 0.56], [0.9, 1.98, 0.54], [0.88, 1.4, 0.84], [1, 0, 0], true);
  m.tube('chrome', [0.9, 1.44, 0.82], [1.06, 1.48, 0.78], 0.015, 0.015, 3, false, true);
  m.box('chrome', [1.02, 1.46, 0.72], [1.09, 1.66, 0.82], 'fklrtb', true);

  m.quad('chrome', [0, 1.98, 0.55], [0.9, 1.95, 0.53], [0.9, 2.04, 0.84], [0, 2.07, 0.88], [0, 0.3, 0.95], true);
  m.quad('under', [0, 1.95, 0.53], [0.88, 1.93, 0.51], [0.88, 2.0, 0.82], [0, 2.02, 0.86], [0, -0.9, 0.3], true);
  m.box('chrome', [0, 2.03, 0.53], [0.84, 2.26, 0.65], 'flt', true);
  m.quad('board', [0, 2.06, 0.66], [0.68, 2.06, 0.66], [0.68, 2.23, 0.66], [0, 2.23, 0.66], [0, 0, 1], true);
  m.discZ('signal', [0.76, 2.15, 0.63], 0.042, 6, 0.032, true);
  m.discZ('signal', [0, 2.21, 0.62], 0.038, 6, 0.03, false);

  m.box('trim', [0, 0.44, -2.5], [0.82, 0.52, 0.92], 'tb', true);
  m.box('seat', [0.5, 0.78, -2.35], [0.88, 0.88, 0.1], 'frt', true);
  m.box('seat', [0.82, 0.88, -2.35], [0.89, 1.24, 0.1], 'fr', true);
  m.tube('chrome', [0.46, 1.88, -2.35], [0.46, 1.88, 0.38], 0.018, 0.018, 3, false, true);

  const sideStops = [0.94, -0.84, -1.86, -2.42];
  for (let i = 0; i < sideStops.length - 1; i++) {
    const z0 = sideStops[i];
    const z1 = sideStops[i + 1];
    const cutArch = i === 1;
    if (cutArch) {
      m.quad('paint', [0.92, 0.8, z0], [0.92, 0.8, z1], [0.92, 1.32, z1], [0.92, 1.32, z0], [1, 0, 0], true);
      m.quad('chrome', [0.935, 0.8, z0], [0.935, 0.8, z1], [0.935, 0.84, z1], [0.935, 0.84, z0], [1, 0, 0], true);
      m.quad('under', [0.64, r + 0.02, rz], [0.92, 0.8, z0], [0.92, 0.8, z1], [0.64, 0.8, z1], [0, -1, 0], true);
      m.quad('under', [0.64, 0.44, z0], [0.64, 0.44, z1], [0.64, 0.82, z1], [0.64, 0.82, z0], [1, 0, 0], true);
    } else {
      m.quad('paint', [0.92, 0.44, z0], [0.92, 0.44, z1], [0.92, 1.32, z1], [0.92, 1.32, z0], [1, 0, 0], true);
      m.quad('paint', [0.9, 0.44, z1], [0.9, 0.44, z0], [0.9, 1.32, z0], [0.9, 1.32, z1], [-1, 0, 0], true);
    }
    m.quad('stripeA', [0.932, 1.06, z0], [0.932, 1.06, z1], [0.932, 1.18, z1], [0.932, 1.18, z0], [1, 0, 0], true);
    m.quad('stripeB', [0.934, 0.92, z0], [0.934, 0.92, z1], [0.934, 1.04, z1], [0.934, 1.04, z0], [1, 0, 0], true);
    m.quad('stripeC', [0.934, 1.19, z0], [0.934, 1.19, z1], [0.934, 1.25, z1], [0.934, 1.25, z0], [1, 0, 0], true);
    m.quad('chrome', [0.92, 1.32, z0], [0.92, 1.32, z1], [0.89, 1.32, z1], [0.89, 1.32, z0], [0, 1, 0], true);
  }
  for (const pz of [0.1, -0.78, -1.68, -2.42]) {
    m.box('paint', [0.88, 1.31, pz - 0.045], [0.92, 1.98, pz + 0.045], 'flr', true);
    m.box('chrome', [0.916, 1.32, pz - 0.018], [0.93, 1.96, pz + 0.018], 'l', true);
  }
  m.box('paint', [0.89, 1.31, -2.5], [0.93, 1.98, -2.42], 'klr', true);

  m.quad('paint', [0.56, 0.44, -2.5], [0.93, 0.44, -2.5], [0.93, 1.32, -2.5], [0.56, 1.32, -2.5], [0, 0, -1], true);
  m.quad('paint', [0.56, 1.32, -2.5], [0.93, 1.32, -2.5], [0.93, 1.98, -2.5], [0.56, 1.98, -2.5], [0, 0, -1], true);
  m.quad('paint', [0, 1.82, -2.5], [0.56, 1.82, -2.5], [0.56, 1.98, -2.5], [0, 1.98, -2.5], [0, 0, -1], true);
  m.tube('chrome', [0.58, 0.62, -2.54], [0.58, 1.82, -2.54], 0.022, 0.022, 3, false, true);

  m.quad('step', [0, 0.34, -2.75], [0.86, 0.34, -2.75], [0.86, 0.41, -2.75], [0, 0.41, -2.75], [0, 0, -1], true);
  m.quad('step', [0, 0.41, -2.75], [0.86, 0.41, -2.75], [0.86, 0.41, -2.46], [0, 0.41, -2.46], [0, 1, 0], true);
  m.quad('under', [0, 0.34, -2.46], [0.86, 0.34, -2.46], [0.86, 0.34, -2.75], [0, 0.34, -2.75], [0, -1, 0], true);
  m.quad('step', [0.86, 0.34, -2.46], [0.86, 0.34, -2.75], [0.86, 0.41, -2.75], [0.86, 0.41, -2.46], [1, 0, 0], true);
  m.box('tail', [0.64, 0.62, -2.56], [0.88, 0.78, -2.5], 'kl', true);
  m.box('signal', [0.64, 0.5, -2.56], [0.88, 0.6, -2.5], 'kl', true);
  m.box('plate', [0.58, 0.88, -2.53], [0.84, 1.02, -2.5], 'k', true);
  m.quad('under', [0.68, 0.08, -1.9], [0.92, 0.08, -1.9], [0.92, 0.46, -1.9], [0.68, 0.46, -1.9], [0, 0, -1], true);

  const roof = /** @type {P3[]} */ ([[0, 2.13, 0.55], [0.52, 2.1, 0.55], [0.85, 2.02, 0.55], [0.93, 1.94, 0.55]]);
  const roofRear = /** @type {P3[]} */ ([[0, 2.13, -2.52], [0.52, 2.1, -2.52], [0.85, 2.02, -2.52], [0.93, 1.94, -2.52]]);
  m.loft('paint', roof, roofRear, [0, 1.6, -1.0], false, true);
  m.quad('under', [0, 1.94, -2.48], [0.9, 1.92, -2.48], [0.9, 1.92, 0.52], [0, 1.94, 0.52], [0, -1, 0], true);
  m.quad('stripeA', [0.915, 1.92, -2.52], [0.915, 1.92, 0.55], [0.915, 1.99, 0.55], [0.915, 1.99, -2.52], [1, 0, 0], true);

  const rY = 2.28;
  m.tube('chrome', [0.76, rY, -2.38], [0.76, rY, 0.42], 0.02, 0.02, 3, false, true);
  m.tube('chrome', [0.76, rY + 0.09, -2.38], [0.76, rY + 0.09, 0.42], 0.016, 0.016, 3, false, true);
  m.tube('chrome', [0, rY, 0.42], [0.76, rY, 0.42], 0.02, 0.02, 3, false, true);
  m.tube('chrome', [0, rY, -2.38], [0.76, rY, -2.38], 0.02, 0.02, 3, false, true);
  for (const pz of [0.36, -0.98, -2.32]) {
    m.tube('chrome', [0.76, 2.02, pz], [0.76, rY + 0.09, pz], 0.016, 0.016, 3, false, true);
    m.tube('chrome', [0, 2.18, pz], [0.76, 2.18, pz], 0.015, 0.015, 3, false, true);
  }
  m.quad('chrome', [0, 2.16, 0.44], [0.72, 2.16, 0.44], [0.68, 2.34, 0.34], [0, 2.34, 0.34], [0, 0.5, 0.86], true);

  return toModel('jeepney', m.parts, OWN_COLORS);
}

/** Builds a Filipino tricycle: motorbike (-x) with helmeted rider and curb-side roofed sidecar (+x). */
function tricycle() {
  const m = new RawMesh();
  const bx = -0.36;
  const wr = 0.27;
  const bfz = 0.86;
  const brz = -0.78;
  m.wheel(bx, bfz, wr, 0.11, 10, false);
  m.wheel(bx, brz, wr, 0.12, 10, false);
  m.wheel(0.62, -0.44, 0.24, 0.1, 10, false);

  for (const side of [-0.085, 0.085]) {
    m.tube('chrome', [bx + side, wr, bfz], [bx + side, 0.84, bfz - 0.26], 0.02, 0.018, 5, false, false);
  }
  m.box('paint', [bx - 0.065, wr + 0.28, bfz - 0.1], [bx + 0.065, wr + 0.33, bfz + 0.22], 'flrt', false);
  m.quad('paint', [bx - 0.065, wr + 0.28, bfz - 0.1], [bx + 0.065, wr + 0.28, bfz - 0.1], [bx + 0.065, wr + 0.06, bfz - 0.3], [bx - 0.065, wr + 0.06, bfz - 0.3], [0, 0.3, -1], false);
  m.bezelZ('chrome', [bx, 0.82, 0.72], 0.085, 8, 0.11, 0.105, false);
  m.discZ('lamp', [bx, 0.82, 0.76], 0.082, 8, 0.085, false);
  m.box('trim', [bx - 0.09, 0.91, 0.62], [bx + 0.09, 0.98, 0.72], 'fktl', false);
  m.box('plate', [bx - 0.09, 0.56, 0.76], [bx + 0.09, 0.66, 0.78], 'f', false);

  m.tube('chrome', [bx - 0.3, 1.0, 0.45], [bx + 0.3, 1.0, 0.45], 0.018, 0.018, 5, false, false);
  m.tube('trim', [bx - 0.34, 1.0, 0.42], [bx - 0.26, 1.0, 0.45], 0.025, 0.025, 5, true, false);
  m.tube('trim', [bx + 0.26, 1.0, 0.45], [bx + 0.34, 1.0, 0.42], 0.025, 0.025, 5, true, false);
  m.tube('chrome', [bx - 0.28, 1.01, 0.44], [bx - 0.34, 1.18, 0.43], 0.01, 0.01, 4, false, false);
  m.box('trim', [bx - 0.39, 1.15, 0.4], [bx - 0.29, 1.24, 0.45], 'fk', false);

  m.box('trim', [bx - 0.06, 0.35, -0.3], [bx + 0.06, 0.68, 0.48], 'flrk', false);
  m.box('engine', [bx - 0.14, 0.34, -0.18], [bx + 0.14, 0.58, 0.18], 'fklrtb', false);
  m.tube('chrome', [bx - 0.14, 0.4, 0.08], [bx - 0.19, 0.34, -0.3], 0.022, 0.026, 5, false, false);
  m.tube('chrome', [bx - 0.19, 0.34, -0.3], [bx - 0.21, 0.46, -1.02], 0.036, 0.044, 6, true, false);
  m.quad('paint', [bx - 0.14, 0.68, 0.42], [bx + 0.14, 0.68, 0.42], [bx + 0.12, 0.88, 0.2], [bx - 0.12, 0.88, 0.2], [0, 0.5, 0.86], false);
  m.quad('paint', [bx - 0.12, 0.88, 0.2], [bx + 0.12, 0.88, 0.2], [bx + 0.11, 0.84, -0.08], [bx - 0.11, 0.84, -0.08], [0, 1, 0], false);
  m.quad('paint', [bx + 0.14, 0.68, 0.42], [bx + 0.14, 0.68, -0.08], [bx + 0.11, 0.84, -0.08], [bx + 0.12, 0.88, 0.2], [1, 0, 0], false);
  m.quad('paint', [bx - 0.14, 0.68, -0.08], [bx - 0.14, 0.68, 0.42], [bx - 0.12, 0.88, 0.2], [bx - 0.11, 0.84, -0.08], [-1, 0, 0], false);
  m.box('seat', [bx - 0.12, 0.66, -0.78], [bx + 0.12, 0.78, -0.04], 'flrtk', false);
  m.tube('chrome', [bx - 0.09, 0.27, brz], [bx - 0.09, 0.66, -0.45], 0.018, 0.018, 4, false, false);
  m.tube('chrome', [bx + 0.09, 0.27, brz], [bx + 0.09, 0.66, -0.45], 0.018, 0.018, 4, false, false);
  m.box('paint', [bx - 0.085, 0.56, -1.06], [bx + 0.085, 0.66, -0.68], 'klrt', false);
  m.box('tail', [bx - 0.06, 0.59, -1.12], [bx + 0.06, 0.68, -1.04], 'klr', false);
  m.box('plate', [bx - 0.09, 0.42, -1.08], [bx + 0.09, 0.55, -1.05], 'k', false);

  const rx = bx;
  for (const side of [-0.14, 0.14]) {
    m.tube('pants', [rx + side, 0.74, -0.24], [rx + side * 1.15, 0.54, 0.06], 0.075, 0.062, 5, false, false);
    m.tube('pants', [rx + side * 1.15, 0.54, 0.06], [rx + side * 1.15, 0.28, -0.02], 0.06, 0.05, 5, true, false);
    m.tube('jacket', [rx + side * 1.1, 1.15, -0.14], [rx + side * 1.45, 1.0, 0.18], 0.056, 0.044, 5, false, false);
    m.tube('jacket', [rx + side * 1.45, 1.0, 0.18], [rx + side * 1.9, 1.0, 0.43], 0.042, 0.036, 4, true, false);
  }
  const hipRing = /** @type {P3[]} */ ([[rx - 0.15, 0.76, -0.35], [rx + 0.15, 0.76, -0.35], [rx + 0.14, 0.76, -0.12], [rx - 0.14, 0.76, -0.12]]);
  const chestRing = /** @type {P3[]} */ ([[rx - 0.19, 1.24, -0.24], [rx + 0.19, 1.24, -0.24], [rx + 0.18, 1.24, 0.02], [rx - 0.18, 1.24, 0.02]]);
  m.loft('jacket', hipRing, chestRing, [rx, 1.0, -0.16], true, false);
  m.quad('jacket', chestRing[0], chestRing[1], chestRing[2], chestRing[3], [0, 1, 0], false);
  m.tube('skin', [rx, 1.24, -0.08], [rx, 1.33, -0.04], 0.058, 0.058, 5, false, false);

  const hc = /** @type {P3} */ ([rx, 1.44, -0.02]);
  const hRings = [[0.105, -0.1], [0.135, -0.02], [0.13, 0.07], [0.085, 0.135], [0.02, 0.16]];
  const hPts = hRings.map(([rad, dy]) => Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return /** @type {P3} */ ([hc[0] + Math.cos(a) * rad, hc[1] + dy, hc[2] + Math.sin(a) * rad * 1.1]);
  }));
  for (let rIdx = 0; rIdx < hPts.length - 1; rIdx++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const mid = /** @type {P3} */ ([(hPts[rIdx][i][0] + hPts[rIdx + 1][j][0]) * 0.5 - hc[0], (hPts[rIdx][i][1] + hPts[rIdx + 1][j][1]) * 0.5 - hc[1], (hPts[rIdx][i][2] + hPts[rIdx + 1][j][2]) * 0.5 - hc[2]]);
      const isVisor = rIdx === 1 && mid[2] > 0.03;
      m.quad(isVisor ? 'visor' : 'helmet', hPts[rIdx][i], hPts[rIdx][j], hPts[rIdx + 1][j], hPts[rIdx + 1][i], mid, false);
    }
  }

  for (const sz of [0.22, -0.34, -0.78]) {
    m.tube('trim', [bx + 0.05, 0.34, sz], [0.12, 0.32, sz], 0.022, 0.022, 4, false, false);
  }
  m.tube('trim', [0.12, 0.3, -0.44], [0.62, 0.24, -0.44], 0.028, 0.028, 4, false, false);

  m.box('under', [0.02, 0.26, -0.82], [0.66, 0.34, 0.42], 'tb', false);
  m.quad('paint', [0.02, 0.28, 0.42], [0.66, 0.28, 0.42], [0.66, 0.52, 0.72], [0.02, 0.52, 0.72], [0, -0.4, 0.9], false);
  m.quad('paint', [0.02, 0.52, 0.72], [0.66, 0.52, 0.72], [0.62, 0.84, 0.56], [0.06, 0.84, 0.56], [0, 0.8, 0.6], false);
  m.quad('stripeA', [0.08, 0.84, 0.57], [0.6, 0.84, 0.57], [0.63, 0.65, 0.68], [0.05, 0.65, 0.68], [0, 0.7, 0.7], false);
  m.tri('paint', [0.02, 0.28, 0.42], [0.02, 0.84, 0.56], [0.02, 0.52, 0.72], [-1, 0, 0], false);
  m.tri('paint', [0.66, 0.28, 0.42], [0.66, 0.52, 0.72], [0.66, 0.84, 0.56], [1, 0, 0], false);
  m.tube('chrome', [0.02, 0.34, 0.78], [0.68, 0.34, 0.78], 0.022, 0.022, 5, true, false);
  m.discZ('lamp', [0.54, 0.64, 0.68], 0.06, 6, 0.05, false);
  m.box('signal', [0.08, 0.58, 0.67], [0.22, 0.65, 0.72], 'f', false);

  m.quad('paint', [0.66, 0.28, 0.42], [0.66, 0.28, -0.84], [0.66, 0.76, -0.84], [0.66, 0.76, 0.42], [1, 0, 0], false);
  m.quad('paint', [0.64, 0.28, -0.84], [0.64, 0.28, 0.42], [0.64, 0.76, 0.42], [0.64, 0.76, -0.84], [-1, 0, 0], false);
  m.quad('stripeA', [0.67, 0.52, 0.42], [0.67, 0.52, -0.84], [0.67, 0.66, -0.84], [0.67, 0.66, 0.42], [1, 0, 0], false);
  m.quad('paint', [0.02, 0.28, -0.84], [0.02, 0.28, -0.1], [0.02, 0.76, -0.1], [0.02, 0.76, -0.84], [-1, 0, 0], false);
  m.quad('paint', [0.02, 0.28, -0.84], [0.66, 0.28, -0.84], [0.66, 0.94, -0.88], [0.02, 0.94, -0.88], [0, 0, -1], false);
  m.quad('paint', [0.02, 0.28, -0.84], [0.02, 0.94, -0.88], [0.66, 0.94, -0.88], [0.66, 0.28, -0.84], [0, 0, 1], false);
  m.box('tail', [0.46, 0.62, -0.92], [0.62, 0.72, -0.85], 'klr', false);
  m.box('signal', [0.08, 0.62, -0.92], [0.22, 0.7, -0.85], 'klr', false);
  m.box('sideSeat', [0.06, 0.34, -0.78], [0.62, 0.48, -0.26], 'ftlr', false);
  m.box('sideSeat', [0.06, 0.48, -0.83], [0.62, 0.92, -0.72], 'ftlrb', false);

  m.quad('paint', [0.54, 0.56, -0.72], [0.73, 0.56, -0.72], [0.73, 0.56, -0.16], [0.54, 0.56, -0.16], [0, 1, 0], false);
  m.quad('paint', [0.73, 0.22, -0.72], [0.73, 0.22, -0.16], [0.73, 0.56, -0.16], [0.73, 0.56, -0.72], [1, 0, 0], false);

  m.quad('glass', [0.07, 0.84, 0.56], [0.61, 0.84, 0.56], [0.61, 1.54, 0.38], [0.07, 1.54, 0.38], [0, 0.25, 0.97], false);
  m.quad('chrome', [0.04, 0.84, 0.57], [0.08, 0.84, 0.57], [0.08, 1.56, 0.38], [0.04, 1.56, 0.38], [0, 0.25, 0.97], false);
  m.quad('chrome', [0.6, 0.84, 0.57], [0.64, 0.84, 0.57], [0.64, 1.56, 0.38], [0.6, 1.56, 0.38], [0, 0.25, 0.97], false);
  m.quad('chrome', [0.04, 1.52, 0.39], [0.64, 1.52, 0.39], [0.64, 1.58, 0.37], [0.04, 1.58, 0.37], [0, 0.25, 0.97], false);

  const posts = [
    [[0.04, 0.84, 0.55], [0.04, 1.58, 0.36]],
    [[0.64, 0.84, 0.55], [0.64, 1.58, 0.36]],
    [[0.04, 0.9, -0.84], [0.04, 1.56, -0.88]],
    [[0.64, 0.9, -0.84], [0.64, 1.56, -0.88]],
    [[bx - 0.14, 0.96, 0.42], [bx - 0.18, 1.62, 0.28]],
    [[bx - 0.12, 0.72, -0.88], [bx - 0.16, 1.6, -0.88]],
  ];
  for (const [p0, p1] of posts) m.tube('chrome', /** @type {P3} */ (p0), /** @type {P3} */ (p1), 0.017, 0.017, 4, false, false);

  const rF = /** @type {P3[]} */ ([[-0.7, 1.6, 0.38], [-0.28, 1.72, 0.42], [0.28, 1.72, 0.42], [0.7, 1.6, 0.38]]);
  const rR = /** @type {P3[]} */ ([[-0.7, 1.58, -0.96], [-0.28, 1.7, -0.96], [0.28, 1.7, -0.96], [0.7, 1.58, -0.96]]);
  m.loft('paint', rF, rR, [0, 1.2, -0.3], false, false);
  m.loft('under', rR, rF, [0, 2.2, -0.3], false, false);
  for (let i = 0; i < rF.length - 1; i++) {
    m.quad('stripeA', rF[i], rF[i + 1], [rF[i + 1][0], rF[i + 1][1] - 0.08, rF[i + 1][2]], [rF[i][0], rF[i][1] - 0.08, rF[i][2]], [0, 0, 1], false);
    m.quad('stripeA', rR[i + 1], rR[i], [rR[i][0], rR[i][1] - 0.08, rR[i][2]], [rR[i + 1][0], rR[i + 1][1] - 0.08, rR[i + 1][2]], [0, 0, -1], false);
  }
  m.quad('stripeA', rF[3], rR[3], [rR[3][0], rR[3][1] - 0.08, rR[3][2]], [rF[3][0], rF[3][1] - 0.08, rF[3][2]], [1, 0, 0], false);
  m.quad('stripeA', rR[0], rF[0], [rF[0][0], rF[0][1] - 0.08, rF[0][2]], [rR[0][0], rR[0][1] - 0.08, rR[0][2]], [-1, 0, 0], false);
  m.quad('paint', [0.06, 1.56, -0.9], [0.62, 1.56, -0.9], [0.62, 1.02, -0.9], [0.06, 1.02, -0.9], [0, 0, -1], false);

  return toModel('tricycle', m.parts, OWN_COLORS);
}

/** @type {Record<string, () => ReturnType<typeof toModel>>} */
export const TALA_BODIES = { jeepney, tricycle };
