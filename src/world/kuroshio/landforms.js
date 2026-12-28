// @ts-check
/**
 * Pure geometry and placement data for Kuroshio Coast landforms (P34-6):
 * sea stacks and bent arch off Lighthouse Cape (point 1), with points 2-4
 * layered below in the same module. No three.js and no DOM.
 */

import { MAP } from './design.mjs';
import { Path } from '../spline.js';
import { baseHeight } from './terrain-shape.js';
import { inland } from '../island.js';
import { makeRng } from '../../core/rng.js';
import { lerp, smoothstep } from '../../core/mathx.js';

const WATER_LEVEL = MAP.waterLevel;
const BORE = { roof: 5.8, wall: 0.9, cover: 9, rock: 3 };

/** @typedef {import('../ground.js').Ground} Ground */
/** @typedef {import('../scatter.js').Circle} Circle */
/** @typedef {import('../scatter.js').Box} Box */
/** @typedef {import('../scatter.js').BakeLight} BakeLight */
/** @typedef {[number, number, number]} V3 */
/** @typedef {[number, number]} V2 */

/** @typedef {{ pos: number[], col: number[], uv: number[] }} TriBuf */

/**
 * @typedef {{
 *   x: number, z: number, height: number, footR: number, waistR: number, topR: number,
 *   baseY: number, seed: number, sides: number, courses: number,
 *   outermost?: boolean, tallest?: boolean,
 * }} StackSpec
 */
/**
 * @typedef {{
 *   x: number, z: number, yaw: number, clearGap: number, span: number, height: number,
 *   thick: number, bend: number, baseY: number, footR: number, seed: number,
 *   feet: [{ x: number, z: number }, { x: number, z: number }],
 * }} ArchSpec
 */
/** @typedef {{ x: number, z: number, y: number, scale: number, leanYaw: number, lean: number, seed: number }} PineSpec */
/** @typedef {{ x: number, z: number, r: number, y: number, seed: number }} FoamRing */
/** @typedef {{ x: number, y: number, z: number, color: number, blinkHz: number, phase: number, size: number }} GlowPoint */
/** @typedef {{ corners: [V3, V3, V3, V3], color: number }} WindowQuad */
/** @typedef {{ p00: V3, p10: V3, p01: V3, p11: V3, my: number }} CapQuad */
/**
 * @typedef {{
 *   roadId: string, parentId: string, from: number, to: number, hw: number, seaSide: number,
 *   windows: [number, number][],
 *   lanterns: { x: number, y: number, z: number, side: number, s: number }[],
 *   pools: { s0: number, s1: number, side: number, width: number }[],
 *   capQuads: CapQuad[],
 *   roadPts: { x: number, y: number, z: number, tx: number, tz: number, s: number }[],
 * }} SeaCaveData
 */
/** @typedef {{ x: number, y: number, z: number, r: number, h: number, yaw: number, seed: number }} BoulderSpec */
/** @typedef {{ x: number, y: number, z: number, yaw: number, len: number }} BarrierSpec */
/**
 * @typedef {{
 *   roadId: string, parentId: string, side: number,
 *   scar: { x: number, z: number, tx: number, tz: number, ux: number, uz: number, hw: number, width: number, upLen: number, baseY: number },
 *   boulders: BoulderSpec[],
 *   barriers: BarrierSpec[],
 *   rampPts: { x: number, y: number, z: number, tx: number, tz: number, s: number, hw: number }[],
 *   lip: { x: number, y: number, z: number, tx: number, tz: number, height: number, slope: number },
 *   landS: number,
 * }} LandslideData
 */
/** @typedef {{ x: number, y: number, z: number, step: number, rx: number, rz: number, rimH: number, waterY: number, baseY: number, seed: number }} HotPoolSpec */
/**
 * @typedef {{
 *   x: number, z: number, yaw: number, baseY: number,
 *   pools: HotPoolSpec[],
 *   walk: { x: number, y: number, z: number, yaw: number, len: number, wide: number, h0: number, h1: number },
 *   lanterns: { x: number, y: number, z: number, yaw: number }[],
 *   steam: [number, number, number, number][],
 * }} TerracedPoolsData
 */
/**
 * @typedef {{
 *   stacks: StackSpec[],
 *   arch: ArchSpec,
 *   pines: PineSpec[],
 *   foam: FoamRing[],
 *   buoy: { x: number, y: number, z: number, postH: number },
 *   cave: SeaCaveData | null,
 *   slide: LandslideData | null,
 *   pools: TerracedPoolsData | null,
 *   glows: GlowPoint[],
 *   windows: WindowQuad[],
 *   circles: Circle[],
 *   boxes: Box[],
 *   lights: BakeLight[],
 *   keep: number[][],
 * }} LandformsData
 */

export const STACK_HEIGHTS = /** @type {const} */ ([12, 16, 19, 23, 28]);
export const ARCH_SPEC = /** @type {const} */ ({ clearGap: 9, height: 17, thick: 5, footR: 4.1, bend: 2.6 });
export const LIGHTHOUSE_POS = /** @type {const} */ ([3600, -3190]);
export const LANDFORM_DRAW = /** @type {const} */ ({ stacks: 1200, near: 500 });
export const LANDFORM_BUDGET = /** @type {const} */ ({ tris: 45000, drawCalls: 8 });

/** @returns {TriBuf} */
export function makeTriBuf() {
  return { pos: [], col: [], uv: [] };
}

/** @param {string} hex @returns {V3} */
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const WET_ROCK = hexRgb('#2c3337');
const DARK_ROCK = hexRgb('#4c5255');
const MID_ROCK = hexRgb('#686d6b');
const LIGHT_ROCK = hexRgb('#80837e');
const MOSS_ROCK = hexRgb('#4f6441');
const MOSS_TOP = hexRgb('#5f754a');

/** @param {V3} a @param {V3} b @param {number} t @returns {V3} */
const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/**
 * Appends one CCW triangle with flat per-face color brightness jitter derived from its normal.
 * @param {TriBuf} buf @param {V3} a @param {V3} b @param {V3} c
 * @param {V2} ua @param {V2} ub @param {V2} uc @param {V3} rgb
 */
export function pushTri(buf, a, b, c, ua, ub, uc, rgb) {
  buf.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  buf.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  buf.col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
}

/**
 * Appends a quad (a, b, c, d) wound CCW from the front.
 * @param {TriBuf} buf @param {V3} a @param {V3} b @param {V3} c @param {V3} d
 * @param {V2} ua @param {V2} ub @param {V2} uc @param {V2} ud @param {V3} rgb
 */
export function pushQuad(buf, a, b, c, d, ua, ub, uc, ud, rgb) {
  pushTri(buf, a, b, c, ua, ub, uc, rgb);
  pushTri(buf, a, c, d, ua, uc, ud, rgb);
}

/**
 * Evaluates a rock vertex color: darker and wet up to 1.5 m above `wetY`, dry stone above, mossy
 * on upper surfaces and upward ledges.
 * @param {number} y @param {number} wetY @param {number} ny @param {number} heightFrac @param {number} shade @returns {V3}
 */
export function rockColor(y, wetY, ny, heightFrac, shade) {
  let c;
  if (y <= wetY + 1.5) {
    const t = Math.max(0, Math.min(1, (y - (wetY - 0.3)) / 1.8));
    c = mixRgb(WET_ROCK, DARK_ROCK, t * t);
  } else {
    c = mixRgb(MID_ROCK, LIGHT_ROCK, Math.max(0, Math.min(1, heightFrac)));
    if (ny > 0.35) {
      const m = Math.max(0, Math.min(1, (ny - 0.35) * 1.9)) * Math.max(0.2, heightFrac);
      c = mixRgb(c, ny > 0.72 ? MOSS_TOP : MOSS_ROCK, Math.min(0.85, m));
    }
  }
  return [Math.min(1, c[0] * shade), Math.min(1, c[1] * shade), Math.min(1, c[2] * shade)];
}

/**
 * Computes average face normal of a triangle.
 * @param {V3} a @param {V3} b @param {V3} c @returns {V3}
 */
export function triNormal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/**
 * Emits a closed convex 7-to-9-sided rock course frustum with outward CCW winding, usable for
 * winding tests on individual convex parts.
 * @param {TriBuf} buf @param {V3[]} bot @param {V3[]} top
 * @param {number} wetY @param {number} h0 @param {number} h1 @param {number} frac @param {number} shade
 * @param {boolean} [capBot] @param {boolean} [capTop]
 */
export function emitRockCourse(buf, bot, top, wetY, h0, h1, frac, shade, capBot = true, capTop = true) {
  const n = bot.length;
  const uvScale = 1 / 6;
  /** @type {V3} */
  let cb = [0, 0, 0];
  /** @type {V3} */
  let ct = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    cb[0] += bot[i][0]; cb[1] += bot[i][1]; cb[2] += bot[i][2];
    ct[0] += top[i][0]; ct[1] += top[i][1]; ct[2] += top[i][2];
  }
  cb = [cb[0] / n, cb[1] / n, cb[2] / n];
  ct = [ct[0] / n, ct[1] / n, ct[2] / n];
  let perim = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = bot[i], b = top[i], c = top[j], d = bot[j];
    const seg = Math.hypot(d[0] - a[0], d[2] - a[2]);
    const nrm = triNormal(a, b, c);
    const col = rockColor((h0 + h1) * 0.5, wetY, nrm[1], frac, shade * (0.93 + 0.14 * ((i * 7 + 3) % 5) / 4));
    const u0 = perim * uvScale;
    const u1 = (perim + seg) * uvScale;
    perim += seg;
    pushQuad(buf, a, b, c, d, [u0, h0 * uvScale], [u0, h1 * uvScale], [u1, h1 * uvScale], [u1, h0 * uvScale], col);
    if (capTop) {
      const tc = rockColor(ct[1], wetY, 1, frac, shade * 1.04);
      pushTri(buf, ct, c, b, [0.5, 0.5], [c[0] * uvScale, c[2] * uvScale], [b[0] * uvScale, b[2] * uvScale], tc);
    }
    if (capBot) {
      const bc = rockColor(cb[1], wetY, -1, frac * 0.5, shade * 0.8);
      pushTri(buf, cb, a, d, [0.5, 0.5], [a[0] * uvScale, a[2] * uvScale], [d[0] * uvScale, d[2] * uvScale], bc);
    }
  }
}

/**
 * Generates one stacked basalt sea-stack mesh (5-9 courses, 7-9 sides, twist ~0.2 rad, shift up
 * to 0.12*r, waist at h/3 = 0.7*footR, ledges between courses).
 * @param {TriBuf} buf @param {StackSpec} spec @param {number} [wetY]
 */
export function appendSeaStack(buf, spec, wetY = WATER_LEVEL) {
  const rng = makeRng(spec.seed);
  const sides = Math.max(7, Math.min(9, spec.sides));
  const courses = Math.max(5, Math.min(9, spec.courses));
  const footY = spec.baseY - 0.8;
  const totalH = spec.height + (WATER_LEVEL - footY);
  /** @param {number} yAboveWater */
  const radiusAt = (yAboveWater) => {
    const h = spec.height;
    const t = Math.max(0, Math.min(1, yAboveWater / h));
    if (t <= 1 / 3) {
      const u = t * 3;
      return lerp(spec.footR * 1.08, spec.waistR, u);
    }
    const u = (t - 1 / 3) / (2 / 3);
    const bulge = Math.sin(u * Math.PI) * 0.16 * spec.footR;
    return lerp(spec.waistR, spec.topR, u * u * 0.8 + u * 0.2) + bulge;
  };
  /** @type {{ y: number, r: number, cx: number, cz: number, twist: number, radii: number[] }[]} */
  const rings = [];
  let cx = spec.x;
  let cz = spec.z;
  let twist = rng.range(0, Math.PI * 2);
  for (let k = 0; k <= courses; k++) {
    const frac = k / courses;
    const y = footY + totalH * frac;
    const yWater = y - WATER_LEVEL;
    const r = radiusAt(yWater);
    if (k > 0) {
      const maxShift = 0.12 * r;
      cx = spec.x + rng.range(-maxShift, maxShift);
      cz = spec.z + rng.range(-maxShift, maxShift);
      twist += rng.range(0.16, 0.24) * (rng.chance(0.5) ? 1 : -1);
    }
    const radii = Array.from({ length: sides }, () => r * rng.range(0.84, 1.16));
    rings.push({ y, r, cx, cz, twist, radii });
  }
  const makeRing = (/** @type {number} */ k, /** @type {number} */ scaleR, /** @type {number} */ yOff = 0) => {
    const rg = rings[k];
    /** @type {V3[]} */
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = rg.twist + (i / sides) * Math.PI * 2;
      const rad = rg.radii[i] * scaleR;
      pts.push([rg.cx + Math.cos(a) * rad, rg.y + yOff, rg.cz + Math.sin(a) * rad]);
    }
    return pts;
  };
  for (let k = 0; k < courses; k++) {
    const isTop = k === courses - 1;
    const isBot = k === 0;
    const ledge = k > 0 && k < courses - 1 && (k % 2 === 1) ? 1.07 : 1.0;
    const bot = makeRing(k, ledge);
    const top = makeRing(k + 1, ledge > 1 ? 0.96 : 1.0);
    emitRockCourse(buf, bot, top, wetY, rings[k].y, rings[k + 1].y, (k + 0.5) / courses, rng.range(0.86, 1.1), isBot, isTop || ledge > 1);
  }
  // Small shoulder buttress rocks around the base for an unmistakable coastal silhouette.
  const butts = 2;
  for (let b = 0; b < butts; b++) {
    const a = (b / butts) * Math.PI * 2 + rng.range(0, 2.2);
    const br = spec.footR * rng.range(0.45, 0.62);
    const bh = spec.height * rng.range(0.18, 0.34);
    const bx = spec.x + Math.cos(a) * spec.footR * 0.62;
    const bz = spec.z + Math.sin(a) * spec.footR * 0.62;
    const bs = 7;
    /** @type {V3[]} */
    const b0 = [];
    /** @type {V3[]} */
    const b1 = [];
    const tw = rng.range(0, Math.PI * 2);
    for (let i = 0; i < bs; i++) {
      const ang = tw + (i / bs) * Math.PI * 2;
      const rr = br * rng.range(0.85, 1.15);
      b0.push([bx + Math.cos(ang) * rr, footY, bz + Math.sin(ang) * rr]);
      b1.push([bx + Math.cos(ang + 0.2) * rr * 0.58, WATER_LEVEL + bh, bz + Math.sin(ang + 0.2) * rr * 0.58]);
    }
    emitRockCourse(buf, b0, b1, wetY, footY, WATER_LEVEL + bh, 0.25, rng.range(0.82, 1.04), true, true);
  }
}

/**
 * Generates the bent sea arch: two rough stepped piers spaced so clear water between them is
 * `arch.clearGap` (9 m), rising to `arch.height` (17 m) with a bent bridge `arch.thick` (5 m) thick.
 * @param {TriBuf} buf @param {ArchSpec} arch @param {number} [wetY]
 */
export function appendSeaArch(buf, arch, wetY = WATER_LEVEL) {
  const rng = makeRng(arch.seed);
  const ux = Math.cos(arch.yaw);
  const uz = -Math.sin(arch.yaw);
  const vx = Math.sin(arch.yaw);
  const vz = Math.cos(arch.yaw);
  const toWorld = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ lz) => /** @type {V3} */ ([
    arch.x + ux * lx + vx * lz,
    ly,
    arch.z + uz * lx + vz * lz,
  ]);
  const halfSpan = arch.span * 0.5;
  const footY = arch.baseY - 0.8;
  const springY = arch.height - arch.thick - 3.6;

  // Two piers built from 5 rock courses with ~0.2 rad twist and ledges.
  for (const side of [-1, 1]) {
    const px = side * halfSpan;
    const sides = 8;
    const courses = 5;
    let tw = rng.range(0, Math.PI * 2);
    /** @type {V3[][]} */
    const rings = [];
    const ys = [];
    for (let k = 0; k <= courses; k++) {
      const f = k / courses;
      const y = lerp(footY, springY + 0.4, f);
      ys.push(y);
      const r = lerp(arch.footR, arch.footR * 0.78, f * 0.75);
      const sx = px + (k > 0 ? rng.range(-0.1, 0.1) * r : 0);
      const sz = k > 0 ? rng.range(-0.1, 0.1) * r : 0;
      if (k > 0) tw += 0.2 * side;
      /** @type {V3[]} */
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const a = tw + (i / sides) * Math.PI * 2;
        const rr = r * rng.range(0.88, 1.12);
        // Clamp inner face outward so clear opening stays >= arch.clearGap.
        let lx = sx + Math.cos(a) * rr;
        const lz = sz + Math.sin(a) * rr;
        if (side < 0 && lx > -arch.clearGap * 0.5) lx = -arch.clearGap * 0.5;
        if (side > 0 && lx < arch.clearGap * 0.5) lx = arch.clearGap * 0.5;
        ring.push(toWorld(lx, y, lz));
      }
      rings.push(ring);
    }
    for (let k = 0; k < courses; k++) {
      emitRockCourse(buf, rings[k], rings[k + 1], wetY, ys[k], ys[k + 1], (k + 0.5) / courses, rng.range(0.86, 1.08), k === 0, k === courses - 1);
    }
  }

  // Bent stone bridge over the gap: 9 sections arching vertically and curving horizontally in plan.
  const segs = 9;
  const ringSides = 8;
  const halfGap = halfSpan;
  const soffitBase = springY - 0.2;
  const soffitApex = arch.height - arch.thick;
  /** @type {V3[][]} */
  const slices = [];
  const sliceMidY = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const u = t * 2 - 1;
    const lx = u * halfGap;
    const arc = 1 - u * u;
    const lz = Math.sin(t * Math.PI) * arch.bend;
    const botY = lerp(soffitBase, soffitApex, arc);
    const thick = arch.thick * lerp(0.92, 1.08, arc);
    const cy = botY + thick * 0.5;
    sliceMidY.push(cy);
    const ry = thick * 0.5;
    const rz = lerp(arch.footR * 0.85, arch.footR * 0.68, arc);
    const twist = k * 0.14;
    /** @type {V3[]} */
    const pts = [];
    for (let i = 0; i < ringSides; i++) {
      const a = twist + (i / ringSides) * Math.PI * 2;
      const jit = rng.range(0.92, 1.08);
      pts.push(toWorld(lx, cy + Math.sin(a) * ry * jit, lz + Math.cos(a) * rz * jit));
    }
    slices.push(pts);
  }
  const uvScale = 1 / 6;
  for (let k = 0; k < segs; k++) {
    const s0 = slices[k];
    const s1 = slices[k + 1];
    const shade = rng.range(0.88, 1.08);
    for (let i = 0; i < ringSides; i++) {
      const j = (i + 1) % ringSides;
      // Local tangent points +u (left pier to right pier); check CCW normal against slice center.
      const a = s0[i], b = s0[j], c = s1[j], d = s1[i];
      const nrm = triNormal(a, b, c);
      const mid = /** @type {V3} */ ([(a[0] + b[0] + c[0] + d[0]) * 0.25, (a[1] + b[1] + c[1] + d[1]) * 0.25, (a[2] + b[2] + c[2] + d[2]) * 0.25]);
      const col = rockColor(mid[1], wetY, nrm[1], 0.85, shade);
      const u0 = k * 0.45;
      const u1 = (k + 1) * 0.45;
      const v0 = (i / ringSides) * 2.2;
      const v1 = ((i + 1) / ringSides) * 2.2;
      // Compute outward radial direction from bridge axis to keep winding strictly outward.
      const ax = arch.x + ux * ((k / segs) * 2 - 1) * halfGap + vx * Math.sin((k / segs) * Math.PI) * arch.bend;
      const az = arch.z + uz * ((k / segs) * 2 - 1) * halfGap + vz * Math.sin((k / segs) * Math.PI) * arch.bend;
      const ay = (sliceMidY[k] + sliceMidY[k + 1]) * 0.5;
      const outDot = nrm[0] * (mid[0] - ax) + nrm[1] * (mid[1] - ay) + nrm[2] * (mid[2] - az);
      if (outDot >= 0) pushQuad(buf, a, b, c, d, [u0, v0], [u0, v1], [u1, v1], [u1, v0], col);
      else pushQuad(buf, a, d, c, b, [u0, v0], [u1, v0], [u1, v1], [u0, v1], col);
    }
    if (k === 0 || k === segs - 1) {
      const capRing = k === 0 ? s0 : s1;
      const cMid = capRing.reduce((acc, p) => /** @type {V3} */ ([acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]]), /** @type {V3} */ ([0, 0, 0]));
      cMid[0] /= ringSides; cMid[1] /= ringSides; cMid[2] /= ringSides;
      const outDirX = (k === 0 ? -1 : 1) * ux;
      const outDirZ = (k === 0 ? -1 : 1) * uz;
      const col = rockColor(cMid[1], wetY, 0.2, 0.75, 0.9);
      for (let i = 0; i < ringSides; i++) {
        const j = (i + 1) % ringSides;
        const nrm = triNormal(cMid, capRing[i], capRing[j]);
        if (nrm[0] * outDirX + nrm[2] * outDirZ >= 0) {
          pushTri(buf, cMid, capRing[i], capRing[j], [0.5, 0.5], [capRing[i][1] * uvScale, capRing[i][0] * uvScale], [capRing[j][1] * uvScale, capRing[j][0] * uvScale], col);
        } else {
          pushTri(buf, cMid, capRing[j], capRing[i], [0.5, 0.5], [capRing[j][1] * uvScale, capRing[j][0] * uvScale], [capRing[i][1] * uvScale, capRing[i][0] * uvScale], col);
        }
      }
    }
  }
}

/**
 * Checks whether a straight ray from `(ax, ay, az)` to `(bx, by, bz)` clears the terrain heightfield
 * above a margin.
 * @param {Ground} ground @param {number} ax @param {number} ay @param {number} az
 * @param {number} bx @param {number} by @param {number} bz @param {number} [steps]
 */
export function hasLineOfSight(ground, ax, ay, az, bx, by, bz, steps = 28) {
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = lerp(ax, bx, t);
    const y = lerp(ay, by, t);
    const z = lerp(az, bz, t);
    if (ground.hf.at(x, z) > y + 0.5) return false;
  }
  return true;
}

/**
 * Finds five sea stacks (12, 16, 19, 23, 28 m) and one bent arch off Lighthouse Cape: every foot
 * stands in water >1 m deep, 60-190 m offshore, clear of roads/quays/other islands, and visible
 * from both the last 700 m of `misaki` and the lighthouse at `[3600, -3190]`.
 * @param {Ground} ground @returns {LandformsData | null}
 */
export function placeLandforms(ground) {
  const misaki = ground.roads.byId.get('misaki');
  if (!misaki) return null;
  const rng = makeRng(34061);
  const [lx, lz] = LIGHTHOUSE_POS;
  const lightEyeY = Math.max(ground.hf.at(lx, lz), 24) + 32;
  const misakiLen = misaki.path.length;
  /** @type {{ x: number, y: number, z: number }[]} */
  const misakiEyes = [];
  for (let s = Math.max(0, misakiLen - 700); s <= misakiLen; s += 100) {
    const q = misaki.path.sample(s);
    misakiEyes.push({ x: q.x, y: misaki.heightAt(s) + 1.6, z: q.z });
  }

  /** @param {number} x @param {number} z @param {number} footR */
  const validSeaSpot = (x, z, footR) => {
    if (Math.abs(x) > ground.hf.half - 60 || Math.abs(z) > ground.hf.half - 60) return false;
    const shoreDist = -inland(x, z);
    if (shoreDist < 60 || shoreDist > 190) return false;
    const depth = WATER_LEVEL - ground.hf.at(x, z);
    if (depth <= 1.0) return false;
    const hit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 };
    if (ground.roads.query(x, z, hit, footR + 12, -Infinity, Infinity)) return false;
    return true;
  };

  /** @param {number} x @param {number} z @param {number} topY */
  const misakiViews = (x, z, topY) => {
    let seenCount = 0;
    for (const e of misakiEyes) {
      if (hasLineOfSight(ground, e.x, e.y, e.z, x, topY, z)) seenCount++;
    }
    return seenCount;
  };

  /** @param {number} x @param {number} z @param {number} topY */
  const visibleFromCape = (x, z, topY) =>
    hasLineOfSight(ground, lx, lightEyeY, lz, x, topY, z) && misakiViews(x, z, topY) >= 1;

  // Search full northern and eastern arcs off Lighthouse Cape for the anchor cluster center.
  /** @type {{ x: number, z: number, tx: number, tz: number, nx: number, nz: number, score: number } | null} */
  let anchor = null;
  for (let deg = -165; deg <= 25; deg += 5) {
    const a = (deg * Math.PI) / 180;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    for (let dist = 160; dist <= 720; dist += 16) {
      const x = 3320 + ox * dist;
      const z = -3220 + oz * dist;
      if (!validSeaSpot(x, z, 8)) continue;
      if (!hasLineOfSight(ground, lx, lightEyeY, lz, x, 12, z)) continue;
      const views = misakiViews(x, z, 12);
      if (views < 1) continue;
      const shoreDist = -inland(x, z);
      const midScore = -Math.abs(shoreDist - 125);
      const score = midScore + views * 80 - Math.hypot(x - lx, z - lz) * 0.05;
      if (!anchor || score > anchor.score) {
        const tx = -oz;
        const tz = ox;
        anchor = { x, z, tx, tz, nx: ox, nz: oz, score };
      }
    }
  }
  if (!anchor) return null;

  /** @param {number} ax @param {number} az @param {number} footR @param {number} topY @param {number} minClear @param {number} maxR @param {{ x: number, z: number, r: number }[]} placed */
  const refineSpot = (ax, az, footR, topY, minClear, maxR, placed) => {
    for (let r = 0; r <= maxR; r += 10) {
      const tries = r === 0 ? 1 : 16;
      for (let i = 0; i < tries; i++) {
        const ang = (i / tries) * Math.PI * 2;
        const x = ax + Math.cos(ang) * r;
        const z = az + Math.sin(ang) * r;
        if (!validSeaSpot(x, z, footR)) continue;
        if (!visibleFromCape(x, z, topY)) continue;
        if (placed.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + footR + minClear)) continue;
        return { x, z };
      }
    }
    return null;
  };

  // Layout along the offshore tangent: tallest inner-center, outermost stack farthest seaward,
  // arch framing the seaward channel between stacks.
  const offsets = [
    { h: STACK_HEIGHTS[4], u: -18, v: -6, rMul: 0.27, tallest: true },
    { h: STACK_HEIGHTS[3], u: 30, v: 6, rMul: 0.26 },
    { h: STACK_HEIGHTS[2], u: -52, v: 8, rMul: 0.25 },
    { h: STACK_HEIGHTS[1], u: 58, v: -14, rMul: 0.24 },
    { h: STACK_HEIGHTS[0], u: 6, v: 36, rMul: 0.28, outermost: true },
  ];

  /** @type {StackSpec[]} */
  const stacks = [];
  /** @type {{ x: number, z: number, r: number }[]} */
  const placed = [];
  for (let i = 0; i < offsets.length; i++) {
    const o = offsets[i];
    const footR = o.h * o.rMul;
    const rawX = anchor.x + anchor.tx * o.u + anchor.nx * o.v;
    const rawZ = anchor.z + anchor.tz * o.u + anchor.nz * o.v;
    const spot = refineSpot(rawX, rawZ, footR, o.h, 8, 90, placed)
      || refineSpot(anchor.x, anchor.z, footR, o.h, 3, 220, placed);
    if (!spot) continue;
    placed.push({ x: spot.x, z: spot.z, r: footR });
    stacks.push({
      x: spot.x,
      z: spot.z,
      height: o.h,
      footR,
      waistR: footR * 0.7,
      topR: o.tallest ? footR * 0.56 : footR * 0.42,
      baseY: ground.hf.at(spot.x, spot.z),
      seed: 9101 + i * 313,
      sides: 7 + (i % 3),
      courses: 6 + (i % 3),
      outermost: !!o.outermost,
      tallest: !!o.tallest,
    });
  }
  if (stacks.length < 5) return null;

  // Pick the stack farthest from shore as the buoy carrier.
  let outIdx = 0;
  let maxShore = -Infinity;
  for (let i = 0; i < stacks.length; i++) {
    const sd = -inland(stacks[i].x, stacks[i].z);
    if (sd > maxShore) {
      maxShore = sd;
      outIdx = i;
    }
    stacks[i].outermost = false;
  }
  stacks[outIdx].outermost = true;

  // Place the bent sea arch so both feet sit 60-190 m offshore in >1 m water, facing the cape.
  const archSpan = ARCH_SPEC.clearGap + ARCH_SPEC.footR * 2;
  const baseYaw = Math.atan2(anchor.nx, anchor.nz);
  /** @type {ArchSpec | null} */
  let arch = null;
  outerArch:
  for (const yawOff of [0, 0.45, -0.45, Math.PI * 0.5]) {
    const archYaw = baseYaw + yawOff;
    const ux = Math.cos(archYaw);
    const uz = -Math.sin(archYaw);
    for (let u = -140; u <= 140; u += 20) {
      for (let v = -40; v <= 40; v += 20) {
        const ax = anchor.x + anchor.tx * u + anchor.nx * v;
        const az = anchor.z + anchor.tz * u + anchor.nz * v;
        const f0 = { x: ax - ux * archSpan * 0.5, z: az - uz * archSpan * 0.5 };
        const f1 = { x: ax + ux * archSpan * 0.5, z: az + uz * archSpan * 0.5 };
        if (!validSeaSpot(f0.x, f0.z, ARCH_SPEC.footR) || !validSeaSpot(f1.x, f1.z, ARCH_SPEC.footR)) continue;
        if (placed.some((p) => Math.hypot(f0.x - p.x, f0.z - p.z) < p.r + ARCH_SPEC.footR + 3 || Math.hypot(f1.x - p.x, f1.z - p.z) < p.r + ARCH_SPEC.footR + 3)) continue;
        if (!visibleFromCape(ax, az, ARCH_SPEC.height)) continue;
        arch = {
          x: ax,
          z: az,
          yaw: archYaw,
          clearGap: ARCH_SPEC.clearGap,
          span: archSpan,
          height: ARCH_SPEC.height,
          thick: ARCH_SPEC.thick,
          bend: ARCH_SPEC.bend,
          baseY: Math.min(ground.hf.at(f0.x, f0.z), ground.hf.at(f1.x, f1.z)),
          footR: ARCH_SPEC.footR,
          seed: 9803,
          feet: [f0, f1],
        };
        break outerArch;
      }
    }
  }
  if (!arch) {
    const ux = Math.cos(baseYaw);
    const uz = -Math.sin(baseYaw);
    const ax = anchor.x + anchor.nx * 14;
    const az = anchor.z + anchor.nz * 14;
    const f0 = { x: ax - ux * archSpan * 0.5, z: az - uz * archSpan * 0.5 };
    const f1 = { x: ax + ux * archSpan * 0.5, z: az + uz * archSpan * 0.5 };
    arch = {
      x: ax,
      z: az,
      yaw: baseYaw,
      clearGap: ARCH_SPEC.clearGap,
      span: archSpan,
      height: ARCH_SPEC.height,
      thick: ARCH_SPEC.thick,
      bend: ARCH_SPEC.bend,
      baseY: Math.min(ground.hf.at(f0.x, f0.z), ground.hf.at(f1.x, f1.z)),
      footR: ARCH_SPEC.footR,
      seed: 9803,
      feet: [f0, f1],
    };
  }

  /** @type {Circle[]} */
  const circles = [];
  /** @type {Box[]} */
  const boxes = [];
  /** @type {BakeLight[]} */
  const lights = [];
  /** @type {GlowPoint[]} */
  const glows = [];
  /** @type {FoamRing[]} */
  const foam = [];
  /** @type {PineSpec[]} */
  const pines = [];
  /** @type {number[][]} */
  const keep = [];

  for (const st of stacks) {
    circles.push({ x: st.x, z: st.z, r: st.footR * 0.92, y0: st.baseY - 1, y1: WATER_LEVEL + st.height });
    foam.push({ x: st.x, z: st.z, r: st.footR * 1.18, y: WATER_LEVEL + 0.08, seed: st.seed });
    keep.push([st.x, st.z, st.footR + 4]);
  }
  for (const f of arch.feet) {
    circles.push({ x: f.x, z: f.z, r: arch.footR * 0.92, y0: arch.baseY - 1, y1: WATER_LEVEL + arch.height - arch.thick });
    foam.push({ x: f.x, z: f.z, r: arch.footR * 1.18, y: WATER_LEVEL + 0.08, seed: arch.seed + Math.round(f.x) });
  }
  boxes.push({
    x: arch.x + Math.sin(arch.yaw) * arch.bend * 0.5,
    z: arch.z + Math.cos(arch.yaw) * arch.bend * 0.5,
    hx: arch.span * 0.5,
    hz: arch.footR * 0.78,
    yaw: arch.yaw,
    y0: WATER_LEVEL + arch.height - arch.thick - 1.5,
    y1: WATER_LEVEL + arch.height,
  });

  // Three coastal pines perched on the tallest stack.
  const tall = stacks.find((s) => s.tallest) || stacks[0];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const rad = i === 0 ? 0.55 : tall.topR * 0.52;
    pines.push({
      x: tall.x + Math.cos(a) * rad,
      z: tall.z + Math.sin(a) * rad,
      y: WATER_LEVEL + tall.height - 0.55,
      scale: i === 0 ? 1.05 : i === 1 ? 0.85 : 0.72,
      leanYaw: a + rng.range(-0.4, 0.4),
      lean: i === 0 ? 0.14 : 0.28,
      seed: 9500 + i * 71,
    });
  }

  // One red buoy light on top of the outermost stack.
  const outer = stacks[outIdx];
  const buoy = { x: outer.x, y: WATER_LEVEL + outer.height - 0.2, z: outer.z, postH: 3.4 };
  const ly = buoy.y + buoy.postH;
  glows.push({ x: buoy.x, y: ly, z: buoy.z, color: 0xff2820, blinkHz: 0.45, phase: 0, size: 0.55 });
  lights.push({ x: buoy.x, y: ly, z: buoy.z, c: [4.2, 0.55, 0.4], range: 26, spot: 0 });

  /** @type {WindowQuad[]} */
  const windows = [];
  const cave = placeSeaCave(ground, lights, glows, windows, keep);
  const slide = placeLandslide(ground, circles, boxes, lights, glows, keep);
  const pools = placeTerracedPools(ground, circles, boxes, lights, glows, keep);

  return { stacks, arch, pines, foam, buoy, cave, slide, pools, glows, windows, circles, boxes, lights, keep };
}

export const CAVE_ID = 'sea-cave';
export const CAVE_HW = 3.4;
export const CAVE_LEN = 60;
const CAVE_NOISE = 0.5;

/**
 * Finds and builds the gravel sea-cave loop road (`hw: 3.4`, grade <=12%, 60 m bore through rock,
 * returning 150-250 m along the same road). Searches west coast roads first (`unkai`, `oku`,
 * `minato`), falling back to `misaki` on the south/outer side of Lighthouse Cape.
 * @param {any[]} mainRoads
 * @param {any[]} avoidPlaces lots, stations, aprons, landmarks
 * @returns {any | null}
 */
export function buildSeaCaveRoad(mainRoads, avoidPlaces = []) {
  const byId = new Map(mainRoads.map((r) => [r.id, r]));
  const avoid = avoidPlaces.map((p) => {
    const pos = p.near || p.at;
    return pos ? { x: pos[0], z: pos[1], r: Math.max(p.w || 30, p.d || 30) * 0.6 + 24 } : null;
  }).filter(Boolean);
  const candidates = ['unkai', 'oku', 'minato', 'misaki'];

  /** @param {number} x @param {number} z @param {number} extra */
  const isClear = (x, z, extra) => {
    for (const a of avoid) {
      if (Math.hypot(x - a.x, z - a.z) < a.r + extra) return false;
    }
    if (Math.hypot(x - LIGHTHOUSE_POS[0], z - LIGHTHOUSE_POS[1]) < 65 + extra) return false;
    return true;
  };

  /**
   * @param {any} parent @param {Path} pp @param {number} s0 @param {number} span
   * @param {number} side @param {number} bulge
   */
  const tryLoop = (parent, pp, s0, span, side, bulge) => {
    const s1 = s0 + span;
    if (s0 < 120 || s1 > pp.length - 120) return null;
    const sMid = (s0 + s1) * 0.5;
    const halfBore = CAVE_LEN * 0.5;
    /** @type {number[][]} */
    const ctrl = [
      [0, 0],
      [0.14 * span, bulge * 0.28],
      [0.30 * span, bulge * 0.86],
      [sMid - s0 - halfBore, bulge],
      [sMid - s0, bulge],
      [sMid - s0 + halfBore, bulge],
      [0.70 * span, bulge * 0.86],
      [0.86 * span, bulge * 0.28],
      [span, 0],
    ];
    /** @type {number[][]} */
    const pts = ctrl.map(([ds, d]) => {
      const q = pp.sample(s0 + ds);
      return [q.x + q.tz * side * d, q.z - q.tx * side * d];
    });
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, z] = pts[i];
      if (!isClear(x, z, 12)) return null;
      if (inland(x, z) < 12) return null;
    }
    const lp = new Path(pts, { step: 2 });
    for (let s = 10; s < lp.length - 10; s += 8) {
      const q = lp.sample(s);
      if (inland(q.x, q.z) < 10) return null;
      if (s > 24 && s < lp.length - 24) {
        const hp = pp.nearest(q.x, q.z);
        if (Math.hypot(hp.x - q.x, hp.z - q.z) < parent.hw + CAVE_HW + 8) return null;
      }
      if (!isClear(q.x, q.z, 6)) return null;
    }

    const pMid = lp.sample(lp.length * 0.5);
    const bFrom = Math.round((lp.length * 0.5 - halfBore) / 2) * 2;
    const bTo = bFrom + CAVE_LEN;
    if (bFrom < 52 || lp.length - bTo < 52) return null;
    if (inland(pMid.x, pMid.z) > 220) return null;

    let minNat = Infinity;
    for (let s = bFrom; s <= bTo; s += 4) {
      const q = lp.sample(s);
      for (const d of [-CAVE_HW, 0, CAVE_HW]) {
        const h = baseHeight(q.x + q.tz * d, q.z - q.tx * d);
        if (h < minNat) minNat = h;
      }
    }
    const q0 = lp.sample(0);
    const q1 = lp.sample(lp.length);
    const h0 = baseHeight(q0.x, q0.z, true);
    const h1 = baseHeight(q1.x, q1.z, true);
    const targetMax = minNat - (BORE.cover + 0.45);
    if (targetMax < WATER_LEVEL + 1.2) return null;

    const app0 = bFrom;
    const app1 = lp.length - bTo;
    const ease = 3;
    const maxDrop0 = Math.max(0, app0 - ease) * 0.116;
    const maxDrop1 = Math.max(0, app1 - ease) * 0.116;
    const minReachable = Math.max(h0 - maxDrop0, h1 - maxDrop1, WATER_LEVEL + 1.2);
    if (minReachable > targetMax) return null;
    const caveH = Math.max(WATER_LEVEL + 1.2, Math.min(targetMax, minNat - BORE.cover - 0.8));
    const grade0 = Math.abs(h0 - caveH) / Math.max(1, app0 - ease * 0.5);
    const grade1 = Math.abs(h1 - caveH) / Math.max(1, app1 - ease * 0.5);
    if (grade0 > 0.118 || grade1 > 0.118) return null;

    // Ensure no other road crosses near the loop.
    for (const other of mainRoads) {
      if (other.id === parent.id) continue;
      if (other.points.length < 2) continue;
      for (let i = 0; i < other.points.length; i += Math.max(1, Math.floor(other.points.length / 40))) {
        const ox = other.points[i][0];
        const oz = other.points[i][1];
        if (Math.hypot(ox - pMid.x, oz - pMid.z) < 160) {
          const op = new Path(other.points, { step: 8 });
          for (let s = 0; s <= lp.length; s += 16) {
            const q = lp.sample(s);
            const h = op.nearest(q.x, q.z);
            if (Math.hypot(h.x - q.x, h.z - q.z) < (other.hw || 6) + CAVE_HW + 10) return null;
          }
          break;
        }
      }
    }

    /** @type {number[][]} */
    const elev = [];
    for (let s = 0; s <= lp.length; s += 10) {
      const at = Math.min(s, lp.length);
      let h = caveH;
      if (at < bFrom) h = lerp(h0, caveH, smoothstep(0, bFrom, at) * 0.25 + (at / bFrom) * 0.75);
      else if (at > bTo) h = lerp(caveH, h1, smoothstep(bTo, lp.length, at) * 0.25 + ((at - bTo) / (lp.length - bTo)) * 0.75);
      elev.push([at, +h.toFixed(2)]);
    }
    if (elev[elev.length - 1][0] < lp.length) elev.push([lp.length, +h1.toFixed(2)]);
    for (let i = 1; i < elev.length; i++) {
      const g = Math.abs(elev[i][1] - elev[i - 1][1]) / Math.max(1e-3, elev[i][0] - elev[i - 1][0]);
      if (g > 0.118) return null;
    }

    const score = (parent.id === 'misaki' ? 0 : 500) + (minNat - caveH) * 5 - Math.abs(span - 220) * 0.2;
    return {
      score,
      def: {
        id: CAVE_ID,
        name: 'SEA CAVE TRACK',
        jp: '海蝕洞道',
        cls: 'forest',
        surface: 'gravel',
        hw: CAVE_HW,
        lanes: 2,
        limit: 45,
        lines: 'none',
        priority: 2.36,
        smooth: 10,
        maxGrade: 0.12,
        cave: true,
        seaSide: side,
        parentId: parent.id,
        points: pts,
        elev,
        bores: [{ from: bFrom, to: bTo }],
      },
    };
  };

  /** @type {{ score: number, def: any } | null} */
  let best = null;
  for (const id of candidates) {
    const parent = byId.get(id);
    if (!parent) continue;
    const pp = new Path(parent.points, { step: 2 });
    for (let s0 = 140; s0 < pp.length - 360; s0 += 20) {
      const q = pp.sample(s0 + 115);
      const inL = inland(q.x + q.tz * 50, q.z - q.tx * 50);
      const inR = inland(q.x - q.tz * 50, q.z + q.tx * 50);
      const side = inL < inR ? 1 : -1;
      for (const span of [248, 240, 224, 200]) {
        for (const bulge of [56, 48, 40, 34, 68, 82]) {
          const hit = tryLoop(parent, pp, s0, span, side, bulge);
          if (hit && (!best || hit.score > best.score)) best = hit;
        }
      }
    }
    if (best) break;
  }
  return best ? best.def : null;
}

/**
 * Extracts runtime rendering metadata for the sea cave road from `ground`.
 * @param {Ground} ground
 * @param {BakeLight[]} lights
 * @param {GlowPoint[]} glows
 * @param {WindowQuad[]} windows
 * @param {number[][]} keep
 * @returns {SeaCaveData | null}
 */
function placeSeaCave(ground, lights, glows, windows, keep) {
  const road = ground.roads.byId.get(CAVE_ID);
  if (!road || !road.bores.length) return null;
  const bore = road.bores[0];
  const seaSide = /** @type {any} */ (road.def).seaSide || 1;
  const hw = road.hw;
  /** @type {SeaCaveData['roadPts']} */
  const roadPts = [];
  for (let s = bore.from; s <= bore.to + 0.01; s += 3) {
    const at = Math.min(s, bore.to);
    const q = road.path.sample(at);
    roadPts.push({ x: q.x, y: road.heightAt(at), z: q.z, tx: q.tx, tz: q.tz, s: at });
  }
  const midPt = roadPts[Math.floor(roadPts.length / 2)];
  keep.push([midPt.x, midPt.z, 40]);

  /** @type {[number, number][]} */
  const winSpans = [
    [bore.from + 17.5, bore.from + 22.5],
    [bore.from + 37.5, bore.from + 42.5],
  ];
  for (const [w0, w1] of winSpans) {
    const q0 = road.path.sample(w0);
    const q1 = road.path.sample(w1);
    const h0 = road.heightAt(w0);
    const h1 = road.heightAt(w1);
    const out = hw + BORE.wall + 2.1;
    const lx0 = q0.tz * seaSide * out;
    const lz0 = -q0.tx * seaSide * out;
    const lx1 = q1.tz * seaSide * out;
    const lz1 = -q1.tx * seaSide * out;
    /** @type {V3} */
    const a = [q0.x + lx0, h0 + 0.75, q0.z + lz0];
    /** @type {V3} */
    const b = [q1.x + lx1, h1 + 0.75, q1.z + lz1];
    /** @type {V3} */
    const c = [q1.x + lx1, h1 + 4.1, q1.z + lz1];
    /** @type {V3} */
    const d = [q0.x + lx0, h0 + 4.1, q0.z + lz0];
    // Orient quad to face inward toward the road centerline.
    const nrm = triNormal(a, b, c);
    const toIn = -(q0.tz * seaSide) * nrm[0] - (-q0.tx * seaSide) * nrm[2];
    windows.push({ corners: toIn >= 0 ? [a, b, c, d] : [b, a, d, c], color: 0x6ec6e2 });
  }

  // Three warm lanterns spaced along the 60 m cave.
  /** @type {SeaCaveData['lanterns']} */
  const lanterns = [];
  for (const [idx, off] of [[0, 12], [1, 30], [2, 48]]) {
    const s = bore.from + off;
    const q = road.path.sample(s);
    const h = road.heightAt(s);
    const side = idx === 1 ? -seaSide : seaSide;
    const d = (hw + 0.25) * side;
    const x = q.x + q.tz * d;
    const z = q.z - q.tx * d;
    const y = h + 3.1;
    lanterns.push({ x, y, z, side, s });
    glows.push({ x, y, z, color: 0xffa852, blinkHz: 0, phase: 0, size: 0.26 });
    lights.push({ x: x - q.tz * side * 0.6, y: y - 0.1, z: z + q.tx * side * 0.6, c: [3.2, 1.9, 0.85], range: 15, spot: 0 });
  }

  const pools = [
    { s0: bore.from + 4, s1: bore.from + 28, side: seaSide, width: 0.85 },
    { s0: bore.from + 22, s1: bore.from + 54, side: -seaSide, width: 0.9 },
    { s0: bore.from + 34, s1: bore.from + 56, side: seaSide, width: 0.8 },
  ];

  /** @type {CapQuad[]} */
  const capQuads = [];
  const capStep = 1.5;
  const portals = (ground.portals || []).filter((p) => p.road === road);
  for (const key of ground.holes || []) {
    const i = key % ground.hf.n;
    const j = Math.floor(key / ground.hf.n);
    const x0 = ground.hf.vx(i);
    const z0 = ground.hf.vz(j);
    const cx = x0 + ground.hf.cell * 0.5;
    const cz = z0 + ground.hf.cell * 0.5;
    const pt = portals.find((p) => Math.hypot(p.x - cx, p.z - cz) < 28);
    if (!pt) continue;
    const fx = Math.sin(pt.yaw);
    const fz = Math.cos(pt.yaw);
    const wide = pt.hw + BORE.wall + 0.3;
    for (let x = x0; x < x0 + ground.hf.cell - 1e-6; x += capStep) {
      for (let z = z0; z < z0 + ground.hf.cell - 1e-6; z += capStep) {
        const mx = x + capStep * 0.5;
        const mz = z + capStep * 0.5;
        const my = ground.hf.at(mx, mz) - 0.04;
        const dx = mx - pt.x;
        const dz = mz - pt.z;
        if (Math.abs(dx * fz - dz * fx) < wide && (dx * fx + dz * fz > -0.5 || my < pt.h + BORE.roof + 1.0)) continue;
        capQuads.push({
          p00: [x, ground.hf.at(x, z) - 0.04, z],
          p10: [x + capStep, ground.hf.at(x + capStep, z) - 0.04, z],
          p01: [x, ground.hf.at(x, z + capStep) - 0.04, z + capStep],
          p11: [x + capStep, ground.hf.at(x + capStep, z + capStep) - 0.04, z + capStep],
          my,
        });
      }
    }
  }

  return {
    roadId: road.id,
    parentId: /** @type {any} */ (road.def).parentId || '',
    from: bore.from,
    to: bore.to,
    hw,
    seaSide,
    windows: winSpans,
    lanterns,
    pools,
    capQuads,
    roadPts,
  };
}

/**
 * Emits a quad oriented so its normal points toward `target`.
 * @param {TriBuf} buf @param {V3} a @param {V3} b @param {V3} c @param {V3} d
 * @param {V3} target @param {V3} col @param {number} [us] @param {number} [vs]
 */
function pushFacingQuad(buf, a, b, c, d, target, col, us = 1, vs = 1) {
  const nrm = triNormal(a, b, c);
  const mx = (a[0] + b[0] + c[0] + d[0]) * 0.25;
  const my = (a[1] + b[1] + c[1] + d[1]) * 0.25;
  const mz = (a[2] + b[2] + c[2] + d[2]) * 0.25;
  const dot = nrm[0] * (target[0] - mx) + nrm[1] * (target[1] - my) + nrm[2] * (target[2] - mz);
  if (dot >= 0) pushQuad(buf, a, b, c, d, [0, 0], [us, 0], [us, vs], [0, vs], col);
  else pushQuad(buf, a, d, c, b, [0, 0], [0, vs], [us, vs], [us, 0], col);
}

/**
 * Builds rock vault (rings of 9 points with +-0.5 m noise, carved for two 5 m sea windows), window
 * reveals, mouth rock caps, and shining edge-pool quads for the sea cave.
 * @param {SeaCaveData} cave
 */
export function buildCaveGeometryData(cave) {
  const rng = makeRng(24601);
  const rock = makeTriBuf();
  const water = makeTriBuf();
  const pts = cave.roadPts;
  const ringN = 9;
  const wallR = cave.hw + BORE.wall;
  const vaultH = BORE.roof;
  const inWindow = (/** @type {number} */ s) => cave.windows.some(([a, b]) => s >= a && s <= b);

  /** @type {V3[][]} */
  const rings = [];
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    /** @type {V3[]} */
    const ring = [];
    for (let i = 0; i < ringN; i++) {
      const t = i / (ringN - 1);
      const theta = t * Math.PI;
      const noiseR = i === 0 || i === ringN - 1 ? 0 : rng.range(-CAVE_NOISE, CAVE_NOISE);
      const noiseY = i === 0 || i === ringN - 1 ? 0 : rng.range(-CAVE_NOISE, CAVE_NOISE);
      // Keep the clearance box over the carriageway safe.
      const baseD = Math.cos(theta) * (wallR + 0.35);
      const d = baseD + Math.sign(baseD || 1) * noiseR * 0.65;
      const safeD = Math.abs(d) < cave.hw + 0.35 ? Math.sign(baseD || 1) * (cave.hw + 0.35) : d;
      const rawY = Math.sin(theta) * vaultH + noiseY;
      const y = i === 0 || i === ringN - 1 ? -0.15 : Math.max(4.65 * Math.sin(theta), rawY);
      ring.push([p.x + p.tz * safeD, p.y + y, p.z - p.tx * safeD]);
    }
    rings.push(ring);
  }

  const uvScale = 1 / 5;
  for (let k = 0; k < pts.length - 1; k++) {
    const sMid = (pts[k].s + pts[k + 1].s) * 0.5;
    const isWin = inWindow(sMid);
    const p0 = pts[k];
    const p1 = pts[k + 1];
    const r0 = rings[k];
    const r1 = rings[k + 1];
    const cx = (p0.x + p1.x) * 0.5;
    const cy = (p0.y + p1.y) * 0.5 + 2.2;
    const cz = (p0.z + p1.z) * 0.5;
    for (let i = 0; i < ringN - 1; i++) {
      // Skip lower seaward segments across the two 5 m sea windows.
      const seaFace = cave.seaSide > 0 ? i < 2 : i >= ringN - 3;
      if (isWin && seaFace) continue;
      const a = r0[i], b = r0[i + 1], c = r1[i + 1], d = r1[i];
      const mid = /** @type {V3} */ ([(a[0] + b[0] + c[0] + d[0]) * 0.25, (a[1] + b[1] + c[1] + d[1]) * 0.25, (a[2] + b[2] + c[2] + d[2]) * 0.25]);
      const nrm = triNormal(a, d, b);
      const col = rockColor(mid[1], p0.y, nrm[1], 0.35 + 0.35 * (i / (ringN - 1)), rng.range(0.76, 1.04));
      const inDot = nrm[0] * (cx - mid[0]) + nrm[1] * (cy - mid[1]) + nrm[2] * (cz - mid[2]);
      const u0 = p0.s * uvScale;
      const u1 = p1.s * uvScale;
      const v0 = i * 0.35;
      const v1 = (i + 1) * 0.35;
      if (inDot >= 0) pushQuad(rock, a, d, c, b, [u0, v0], [u1, v0], [u1, v1], [u0, v1], col);
      else pushQuad(rock, a, b, c, d, [u0, v0], [u0, v1], [u1, v1], [u1, v0], col);
    }
  }

  // Deep rock reveals framing each 5 m sea window.
  for (const [w0, w1] of cave.windows) {
    const k0 = pts.findIndex((p) => p.s >= w0);
    const k1 = pts.findIndex((p) => p.s >= w1);
    const pA = pts[Math.max(0, k0)];
    const pB = pts[Math.min(pts.length - 1, Math.max(k0 + 1, k1))];
    const inner = wallR + 0.1;
    const outer = wallR + 2.2;
    const sgn = cave.seaSide;
    const ptAt = (/** @type {typeof pA} */ p, /** @type {number} */ d, /** @type {number} */ y) => /** @type {V3} */ ([p.x + p.tz * sgn * d, p.y + y, p.z - p.tx * sgn * d]);
    const ai = ptAt(pA, inner, 0.7), bi = ptAt(pB, inner, 0.7), ci = ptAt(pB, inner, 4.1), di = ptAt(pA, inner, 4.1);
    const ao = ptAt(pA, outer, 0.7), bo = ptAt(pB, outer, 0.7), co = ptAt(pB, outer, 4.1), do0 = ptAt(pA, outer, 4.1);
    const wc = rockColor(pA.y + 1.0, pA.y, 0.2, 0.25, 0.85);
    /** @type {V3} */
    const center = [
      (ai[0] + bi[0] + co[0] + do0[0]) * 0.25,
      pA.y + 2.4,
      (ai[2] + bi[2] + co[2] + do0[2]) * 0.25,
    ];
    pushFacingQuad(rock, ai, ao, bo, bi, center, wc, 0.5, 1);
    pushFacingQuad(rock, di, ci, co, do0, center, wc, 1, 0.5);
    pushFacingQuad(rock, ai, di, do0, ao, center, wc, 0.5, 1);
    pushFacingQuad(rock, bi, bo, co, ci, center, wc, 0.5, 1);
  }

  // Rough stone mouth caps over the heightfield holes left open at the cave portals.
  for (const q of cave.capQuads) {
    const col = rockColor(q.my, -99, 0.75, 0.6, rng.range(0.84, 1.06));
    pushTri(rock, q.p00, q.p11, q.p10, [q.p00[0] / 6, q.p00[2] / 6], [q.p11[0] / 6, q.p11[2] / 6], [q.p10[0] / 6, q.p10[2] / 6], col);
    pushTri(rock, q.p00, q.p01, q.p11, [q.p00[0] / 6, q.p00[2] / 6], [q.p01[0] / 6, q.p01[2] / 6], [q.p11[0] / 6, q.p11[2] / 6], col);
  }

  // Shining edge pools hugging the inner rock walls.
  const poolCol = hexRgb('#1f4552');
  for (const pool of cave.pools) {
    const segs = pts.filter((p) => p.s >= pool.s0 && p.s <= pool.s1);
    for (let k = 0; k < segs.length - 1; k++) {
      const p0 = segs[k];
      const p1 = segs[k + 1];
      const dIn = (cave.hw - pool.width) * pool.side;
      const dOut = (cave.hw + 0.5) * pool.side;
      const y0 = p0.y + 0.045;
      const y1 = p1.y + 0.045;
      /** @type {V3} */
      const a = [p0.x + p0.tz * dIn, y0, p0.z - p0.tx * dIn];
      /** @type {V3} */
      const b = [p0.x + p0.tz * dOut, y0, p0.z - p0.tx * dOut];
      /** @type {V3} */
      const c = [p1.x + p1.tz * dOut, y1, p1.z - p1.tx * dOut];
      /** @type {V3} */
      const d = [p1.x + p1.tz * dIn, y1, p1.z - p1.tx * dIn];
      const nrm = triNormal(a, b, c);
      if (nrm[1] >= 0) pushQuad(water, a, b, c, d, [0, 0], [1, 0], [1, 1], [0, 1], poolCol);
      else pushQuad(water, a, d, c, b, [0, 0], [0, 1], [1, 1], [1, 0], poolCol);
    }
  }

  return { rock, water };
}

export const SLIDE_RAMP_ID = 'slide-ramp';
export const SLIDE_HW = 3.2;
export const SLIDE_LIP_HEIGHT = 2.6;
export const SLIDE_SLOPE = 0.16;
export const SLIDE_SCAR_WIDTH = 40;
export const SLIDE_SCAR_UP = 70;
const SURF_DIRT = 1;
const SURF_ROCK = 2;
const EARTH_DARK = hexRgb('#5c4632');
const EARTH_MID = hexRgb('#73583c');

/**
 * Finds a straightish stretch on `kuro` or `unkai` with an uphill bank >= 25 degrees and builds
 * the gravel jump ramp track over the slide's foot (`hw: 3.2`, 16% grade up to +2.6 m lip).
 * @param {any[]} mainRoads
 * @param {any[]} avoidPlaces
 * @returns {any | null}
 */
export function buildLandslideRampRoad(mainRoads, avoidPlaces = []) {
  const byId = new Map(mainRoads.map((r) => [r.id, r]));
  const avoid = avoidPlaces.map((p) => {
    const pos = p.near || p.at;
    return pos ? { x: pos[0], z: pos[1], r: Math.max(p.w || 30, p.d || 30) * 0.6 + 34 } : null;
  }).filter(Boolean);
  const tan25 = Math.tan((25 * Math.PI) / 180);

  /** @type {{ score: number, def: any } | null} */
  let best = null;
  for (const id of ['kuro', 'unkai']) {
    const parent = byId.get(id);
    if (!parent) continue;
    const pp = new Path(parent.points, { step: 2 });
    const elev = parent.elev || [];
    const elevAt = (/** @type {number} */ s) => {
      if (!elev.length) {
        const q = pp.sample(s);
        return baseHeight(q.x, q.z, true);
      }
      let k = 0;
      while (k + 2 < elev.length && s > elev[k + 1][0]) k++;
      const [a, b] = [elev[k], elev[k + 1]];
      return lerp(a[1], b[1], Math.max(0, Math.min(1, (s - a[0]) / Math.max(1e-6, b[0] - a[0]))));
    };

    for (let sMid = 180; sMid < pp.length - 180; sMid += 20) {
      const q0 = pp.sample(sMid - 36);
      const qM = pp.sample(sMid);
      const q1 = pp.sample(sMid + 36);
      const turn = Math.abs(Math.atan2(q0.tx * q1.tz - q0.tz * q1.tx, q0.tx * q1.tx + q0.tz * q1.tz));
      if (turn > 0.34) continue;
      if (avoid.some((a) => Math.hypot(qM.x - a.x, qM.z - a.z) < a.r + 45)) continue;
      const hM = elevAt(sMid);
      const hAhead = elevAt(sMid + 24);
      const roadGrade = (hAhead - hM) / 24;
      if (roadGrade < -0.05 || roadGrade > 0.095) continue;

      let crossRoad = false;
      for (const other of mainRoads) {
        if (other.id === id) continue;
        if (other.points.length < 2) continue;
        if (other.points.some((pt) => Math.hypot(pt[0] - qM.x, pt[1] - qM.z) < 95)) {
          const op = new Path(other.points, { step: 8 });
          const oh = op.nearest(qM.x, qM.z);
          if (Math.hypot(oh.x - qM.x, oh.z - qM.z) < 55) {
            crossRoad = true;
            break;
          }
        }
      }
      if (crossRoad) continue;

      // Measure uphill bank angle on left (+1) and right (-1).
      for (const side of [1, -1]) {
        const ux = qM.tz * side;
        const uz = -qM.tx * side;
        if (inland(qM.x + ux * 70, qM.z + uz * 70) < 40) continue;
        const h12 = baseHeight(qM.x + ux * 12, qM.z + uz * 12);
        const h55 = baseHeight(qM.x + ux * 55, qM.z + uz * 55);
        const h70 = baseHeight(qM.x + ux * 70, qM.z + uz * 70);
        const slopeFull = (h70 - hM) / 70;
        const slopeBank = (h55 - h12) / 43;
        const slopeOuter = (h70 - h12) / 58;
        const bank = Math.max(slopeFull, slopeBank, slopeOuter);
        if (bank < tan25) continue;
        const score = bank * 40 - turn * 80 - Math.abs(roadGrade - 0.04) * 50 + (id === 'kuro' ? 4 : 0);
        if (!best || score > best.score) {
          const sStart = sMid - 34;
          const sClimb = sMid - 18.25;
          const sLip = sMid - 2;
          const dOff = side * 3.1;
          const samplePt = (/** @type {number} */ s, /** @type {number} */ d) => {
            const q = pp.sample(s);
            return [q.x + q.tz * d, q.z - q.tx * d];
          };
          const pts = [
            samplePt(sStart, side * 2.2),
            samplePt(sClimb, dOff),
            samplePt(sLip - 8, dOff),
            samplePt(sLip, dOff),
          ];
          const lp = new Path(pts, { step: 2 });
          const len = lp.length;
          const run = SLIDE_LIP_HEIGHT / SLIDE_SLOPE;
          const climbS = Math.max(4, len - run);
          const h0 = elevAt(sStart);
          const hBase = elevAt(sStart + climbS);
          const hLip = elevAt(sLip) + SLIDE_LIP_HEIGHT;
          best = {
            score,
            def: {
              id: SLIDE_RAMP_ID,
              name: 'LANDSLIDE RAMP',
              jp: '土砂ランプ',
              cls: 'forest',
              surface: 'gravel',
              hw: SLIDE_HW,
              lanes: 1,
              oneway: true,
              limit: 90,
              lines: 'none',
              priority: 2.34,
              smooth: 6,
              maxGrade: 0.24,
              noBridge: true,
              noCarve: true,
              slideParent: id,
              slideSide: side,
              slideMidS: sMid,
              slideLipS: sLip,
              points: pts,
              rampLift: [[0, h0], [climbS, hBase], [len, hLip]],
            },
          };
        }
      }
    }
  }
  return best ? best.def : null;
}

/**
 * Computes the bare-earth scar polygon parameters from the placed landslide ramp road.
 * @param {Ground} ground
 */
function scarOf(ground) {
  const ramp = ground.roads.byId.get(SLIDE_RAMP_ID);
  if (!ramp) return null;
  const parentId = /** @type {any} */ (ramp.def).slideParent;
  const parent = ground.roads.byId.get(parentId);
  if (!parent) return null;
  const side = /** @type {any} */ (ramp.def).slideSide || 1;
  const sMid = /** @type {any} */ (ramp.def).slideMidS || 0;
  const q = parent.path.sample(sMid);
  return {
    ramp,
    parent,
    side,
    sMid,
    x: q.x,
    z: q.z,
    tx: q.tx,
    tz: q.tz,
    ux: q.tz * side,
    uz: -q.tx * side,
    hw: parent.hw,
    width: SLIDE_SCAR_WIDTH,
    upLen: SLIDE_SCAR_UP,
    baseY: parent.heightAt(sMid),
  };
}

/**
 * Marks heightfield surface cells inside the 40 m x 70 m landslide scar as bare dirt/rock.
 * Called at the end of `Ground.carve`.
 * @param {Ground} ground
 */
export function markLandforms(ground) {
  const sc = scarOf(ground);
  if (!sc) return;
  const { hf } = ground;
  const n = hf.n;
  const reach = Math.hypot(sc.width * 0.5, sc.hw + sc.upLen) + hf.cell;
  const i0 = Math.max(0, Math.floor((sc.x - reach + hf.half) / hf.cell));
  const i1 = Math.min(n - 1, Math.ceil((sc.x + reach + hf.half) / hf.cell));
  const j0 = Math.max(0, Math.floor((sc.z - reach + hf.half) / hf.cell));
  const j1 = Math.min(n - 1, Math.ceil((sc.z + reach + hf.half) / hf.cell));
  const halfW = sc.width * 0.5;
  for (let j = j0; j <= j1; j++) {
    const z = hf.vz(j);
    for (let i = i0; i <= i1; i++) {
      const x = hf.vx(i);
      const dx = x - sc.x;
      const dz = z - sc.z;
      const u = dx * sc.tx + dz * sc.tz;
      const v = dx * sc.ux + dz * sc.uz;
      if (Math.abs(u) > halfW || v < sc.hw + 0.5 || v > sc.hw + sc.upLen) continue;
      const hash = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      ground.surface[j * n + i] = hash > 0.42 ? SURF_DIRT : SURF_ROCK;
    }
  }
}

/**
 * Places 76 boulders (0.6-5 m), 45 m of hazard barriers with blinking amber lamps, and the jump
 * ramp metadata. All solid colliders stay >= 0.65 m clear of civilian traffic lanes (`propaudit`).
 * @param {Ground} ground
 * @param {Circle[]} circles
 * @param {Box[]} boxes
 * @param {BakeLight[]} lights
 * @param {GlowPoint[]} glows
 * @param {number[][]} keep
 * @returns {LandslideData | null}
 */
function placeLandslide(ground, circles, boxes, lights, glows, keep) {
  const sc = scarOf(ground);
  if (!sc) return null;
  const rng = makeRng(34063);
  const { ramp, parent, side, sMid, ux, uz, hw, width, upLen } = sc;
  keep.push([sc.x + ux * 28, sc.z + uz * 28, 38]);

  /** @type {LandslideData['rampPts']} */
  const rampPts = [];
  for (let s = 0; s <= ramp.path.length + 0.01; s += 2) {
    const at = Math.min(s, ramp.path.length);
    const q = ramp.path.sample(at);
    rampPts.push({ x: q.x, y: ramp.heightAt(at), z: q.z, tx: q.tx, tz: q.tz, s: at, hw: ramp.hwAt(at) });
  }
  const lipP = rampPts[rampPts.length - 1];
  const prevP = rampPts[Math.max(0, rampPts.length - 2)];
  const lipSlope = (lipP.y - prevP.y) / Math.max(0.1, lipP.s - prevP.s);
  const lipRoadH = parent.heightAt(parent.path.nearest(lipP.x, lipP.z).s);
  const lip = {
    x: lipP.x,
    y: lipP.y,
    z: lipP.z,
    tx: lipP.tx,
    tz: lipP.tz,
    height: lipP.y - lipRoadH,
    slope: lipSlope,
  };

  // 45 m of hazard barriers along the inner shoulder, staying >= 0.68 m outside the traffic lane.
  /** @type {BarrierSpec[]} */
  const barriers = [];
  const barSpan = 45;
  const barCount = 13;
  for (let i = 0; i < barCount; i++) {
    const u = -barSpan * 0.5 + (barSpan * i) / (barCount - 1);
    const s = sMid + u;
    const q = parent.path.sample(s);
    const bSideD = (hw + 1.05) * side;
    const bx = q.x + q.tz * bSideD;
    const bz = q.z - q.tx * bSideD;
    // Skip barriers that would cross into the ramp track mouth.
    const rp = ramp.path.nearest(bx, bz);
    if (Math.hypot(rp.x - bx, rp.z - bz) < ramp.hw + 1.1) continue;
    const by = Math.max(parent.heightAt(s), ground.hf.at(bx, bz));
    const yaw = Math.atan2(q.tx, q.tz) + Math.PI * 0.5;
    barriers.push({ x: bx, y: by, z: bz, yaw, len: 2.2 });
    boxes.push({ x: bx, z: bz, hx: 1.1, hz: 0.24, yaw, y0: by - 0.3, y1: by + 1.1 });
    if (i % 2 === 0) {
      glows.push({ x: bx, y: by + 1.18, z: bz, color: 0xff9a1a, blinkHz: 1.35, phase: (i * 0.27) % 1, size: 0.16 });
      lights.push({ x: bx, y: by + 1.25, z: bz, c: [2.8, 1.5, 0.35], range: 11, spot: 0 });
    }
  }

  // 76 boulders from 0.6 to 5.0 m diameter, largest along the foot behind the barriers.
  /** @type {BoulderSpec[]} */
  const boulders = [];
  const totalBoulders = 76;
  for (let i = 0; i < totalBoulders; i++) {
    const isLarge = i < 16;
    const diam = isLarge ? rng.range(3.0, 5.0) : i < 42 ? rng.range(1.4, 3.0) : rng.range(0.6, 1.5);
    const r = diam * 0.5;
    const h = diam * rng.range(0.62, 0.92);
    const u = isLarge ? rng.range(-19, 19) : rng.range(-width * 0.48, width * 0.48);
    const vMin = hw + 0.72 + r + (isLarge ? 0.9 : 2.0);
    const vMax = isLarge ? hw + 17 : hw + upLen - r - 2;
    const v = rng.range(vMin, Math.max(vMin + 1, vMax));
    const s = sMid + u;
    const q = parent.path.sample(s);
    const x = q.x + q.tz * side * v;
    const z = q.z - q.tx * side * v;
    const rp = ramp.path.nearest(x, z);
    if (Math.hypot(rp.x - x, rp.z - z) < ramp.hw + r + 1.2) continue;
    const y = ground.hf.at(x, z) - r * 0.28;
    boulders.push({ x, y, z, r, h, yaw: rng.range(0, Math.PI * 2), seed: 13000 + i * 97 });
    circles.push({ x, z, r: r * 0.9, y0: y - 0.6, y1: y + h });
  }

  return {
    roadId: ramp.id,
    parentId: parent.id,
    side,
    scar: { x: sc.x, z: sc.z, tx: sc.tx, tz: sc.tz, ux, uz, hw, width, upLen, baseY: sc.baseY },
    boulders,
    barriers,
    rampPts,
    lip,
    landS: sMid + 20,
  };
}

/**
 * Emits a closed convex faceted boulder (7-8 sides, 2 stacked rock courses) with outward CCW winding.
 * @param {TriBuf} buf @param {BoulderSpec} b
 */
export function appendBoulder(buf, b) {
  const rng = makeRng(b.seed);
  const sides = rng.chance(0.5) ? 7 : 8;
  const r0 = b.r;
  const rMid = b.r * rng.range(0.92, 1.08);
  const rTop = b.r * rng.range(0.45, 0.72);
  const y0 = b.y - 0.2;
  const yMid = b.y + b.h * 0.52;
  const yTop = b.y + b.h;
  /** @type {V3[]} */
  const bot = [];
  /** @type {V3[]} */
  const mid = [];
  /** @type {V3[]} */
  const top = [];
  for (let i = 0; i < sides; i++) {
    const a = b.yaw + (i / sides) * Math.PI * 2;
    const j0 = rng.range(0.84, 1.12);
    const j1 = rng.range(0.84, 1.12);
    const j2 = rng.range(0.8, 1.1);
    bot.push([b.x + Math.cos(a) * r0 * j0, y0, b.z + Math.sin(a) * r0 * j0]);
    mid.push([b.x + Math.cos(a + 0.16) * rMid * j1, yMid, b.z + Math.sin(a + 0.16) * rMid * j1]);
    top.push([b.x + Math.cos(a + 0.32) * rTop * j2, yTop, b.z + Math.sin(a + 0.32) * rTop * j2]);
  }
  const shade = rng.range(0.82, 1.12);
  emitRockCourse(buf, bot, mid, -99, y0, yMid, 0.35, shade, true, false);
  emitRockCourse(buf, mid, top, -99, yMid, yTop, 0.78, shade * 1.03, false, true);
}

/**
 * Builds rock/earth geometry for the landslide boulders + earthen jump ramp wedge, and yellow/steel
 * hazard barrier geometry for `landforms-detail`.
 * @param {LandslideData} slide
 */
export function buildLandslideGeometryData(slide) {
  const rock = makeTriBuf();
  const detail = makeTriBuf();
  for (const b of slide.boulders) appendBoulder(rock, b);

  // Earthen wedge under the gravel jump ramp, tapering into the ground on both flanks.
  const rp = slide.rampPts;
  for (let k = 0; k < rp.length - 1; k++) {
    const p0 = rp[k];
    const p1 = rp[k + 1];
    const topY0 = p0.y - 0.05;
    const topY1 = p1.y - 0.05;
    const baseY0 = Math.min(slide.scar.baseY, p0.y - 0.4);
    const baseY1 = Math.min(slide.scar.baseY, p1.y - 0.4);
    const topW0 = p0.hw + 0.25;
    const topW1 = p1.hw + 0.25;
    const botW0 = topW0 + 1.8;
    const botW1 = topW1 + 1.8;
    const pt = (/** @type {typeof p0} */ p, /** @type {number} */ d, /** @type {number} */ y) => /** @type {V3} */ ([p.x + p.tz * d, y, p.z - p.tx * d]);
    const tl0 = pt(p0, topW0, topY0), tr0 = pt(p0, -topW0, topY0);
    const tl1 = pt(p1, topW1, topY1), tr1 = pt(p1, -topW1, topY1);
    const bl0 = pt(p0, botW0, baseY0), br0 = pt(p0, -botW0, baseY0);
    const bl1 = pt(p1, botW1, baseY1), br1 = pt(p1, -botW1, baseY1);
    const midC = mixRgb(EARTH_DARK, EARTH_MID, 0.55);
    pushQuad(rock, bl0, tl0, tl1, bl1, [p0.s / 6, 0], [p0.s / 6, 1], [p1.s / 6, 1], [p1.s / 6, 0], EARTH_DARK);
    pushQuad(rock, tr0, br0, br1, tr1, [p0.s / 6, 1], [p0.s / 6, 0], [p1.s / 6, 0], [p1.s / 6, 1], EARTH_DARK);
    pushQuad(rock, tl0, tr0, tr1, tl1, [p0.s / 6, 0], [p0.s / 6, 1], [p1.s / 6, 1], [p1.s / 6, 0], midC);
    if (k === rp.length - 2) {
      pushQuad(rock, br1, bl1, tl1, tr1, [0, 0], [1, 0], [1, 1], [0, 1], EARTH_DARK);
    }
  }

  // Yellow steel hazard barriers (hits metal channel under `skin: 'auto'`).
  const yellow = hexRgb('#d9a420');
  const steel = hexRgb('#2d3136');
  const addBox = (/** @type {V3} */ c, /** @type {number} */ yaw, /** @type {number} */ hx, /** @type {number} */ hy, /** @type {number} */ hz, /** @type {V3} */ col) => {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const v = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ lz) => /** @type {V3} */ ([
      c[0] + lx * cs + lz * sn,
      c[1] + ly,
      c[2] - lx * sn + lz * cs,
    ]);
    const p000 = v(-hx, -hy, -hz), p100 = v(hx, -hy, -hz), p101 = v(hx, -hy, hz), p001 = v(-hx, -hy, hz);
    const p010 = v(-hx, hy, -hz), p110 = v(hx, hy, -hz), p111 = v(hx, hy, hz), p011 = v(-hx, hy, hz);
    pushQuad(detail, p001, p101, p111, p011, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(detail, p100, p000, p010, p110, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(detail, p101, p100, p110, p111, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(detail, p000, p001, p011, p010, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(detail, p011, p111, p110, p010, [0, 0], [1, 0], [1, 1], [0, 1], col);
  };
  for (const bar of slide.barriers) {
    addBox([bar.x, bar.y + 0.78, bar.z], bar.yaw, bar.len * 0.5, 0.24, 0.12, yellow);
    for (const s of [-0.78, 0.78]) {
      const lx = bar.x + Math.cos(bar.yaw) * s;
      const lz = bar.z - Math.sin(bar.yaw) * s;
      addBox([lx, bar.y + 0.45, lz], bar.yaw, 0.08, 0.45, 0.18, steel);
    }
  }

  return { rock, detail };
}

export const POOL_COUNT = 9;
export const POOL_STEPS = 5;
export const POOL_STEP_RISE = 0.7;
export const POOL_RIM_HEIGHT = 0.3;

/**
 * Places nine terraced hot-spring pools in five steps of 0.7 m right beside the OKUYU ryokan
 * (`ap-onsen`), clear of roads and pads, with solid outer edges, two lanterns, a wooden walk,
 * and steam emitters.
 * @param {Ground} ground
 * @param {Circle[]} circles
 * @param {Box[]} boxes
 * @param {BakeLight[]} lights
 * @param {GlowPoint[]} glows
 * @param {number[][]} keep
 * @returns {TerracedPoolsData | null}
 */
function placeTerracedPools(ground, circles, boxes, lights, glows, keep) {
  const pad = (ground.aprons || []).find((a) => a.id === 'ap-onsen')
    || (ground.aprons || []).find((a) => Math.hypot(a.cx + 2577, a.cz + 2661) < 120);
  if (!pad) return null;

  const hit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 };
  const clearOfAll = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    if (inland(x, z) < 30) return false;
    if (ground.roads.query(x, z, hit, r + 4, -Infinity, Infinity)) return false;
    for (const p of ground.flats) {
      if (p === pad) {
        const dx = x - p.cx, dz = z - p.cz;
        const a = Math.abs(dx * p.ux + dz * p.uz) - p.hw;
        const b = Math.abs(dx * p.vx + dz * p.vz) - p.hd;
        if (Math.max(a, b) < r + 2) return false;
        continue;
      }
      const reach = p.hw + p.hd + r + 5;
      if (Math.abs(x - p.cx) < reach && Math.abs(z - p.cz) < reach) {
        const dx = x - p.cx, dz = z - p.cz;
        if (Math.abs(dx * p.ux + dz * p.uz) < p.hw + r + 4 && Math.abs(dx * p.vx + dz * p.vz) < p.hd + r + 4) return false;
      }
    }
    return true;
  };

  /** @type {{ x: number, z: number, yaw: number, score: number } | null} */
  let site = null;
  /** @type {[number, number][]} */
  const candidates = [
    [-52, 6], [52, 6], [-56, 14], [56, 14],
    [0, 38], [-22, 38], [22, 38], [-48, 32], [48, 32],
    [0, 46], [-66, 4], [66, 4], [-36, 42], [36, 42],
  ];
  for (const [u, v] of candidates) {
    const cx = pad.cx + pad.ux * u + pad.vx * v;
    const cz = pad.cz + pad.uz * u + pad.vz * v;
    if (!clearOfAll(cx, cz, 10)) continue;
    let ok = true;
    for (const [du, dv] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
      const tx = cx + pad.ux * du + pad.vx * dv;
      const tz = cz + pad.uz * du + pad.vz * dv;
      if (!clearOfAll(tx, tz, 2.5)) { ok = false; break; }
    }
    if (!ok) continue;
    const hFront = ground.hf.at(cx - pad.vx * 9, cz - pad.vz * 9);
    const hBack = ground.hf.at(cx + pad.vx * 9, cz + pad.vz * 9);
    const score = (hBack - hFront) * 10 - Math.hypot(cx - pad.cx, cz - pad.cz) * 0.4;
    if (!site || score > site.score) {
      site = { x: cx, z: cz, yaw: Math.atan2(pad.vx, pad.vz), score };
    }
  }
  if (!site) return null;

  const cs = Math.cos(site.yaw);
  const sn = Math.sin(site.yaw);
  const toWorld = (/** @type {number} */ lx, /** @type {number} */ lz) => /** @type {[number, number]} */ ([
    site.x + lx * cs + lz * sn,
    site.z - lx * sn + lz * cs,
  ]);
  const baseY = Math.max(ground.hf.at(site.x, site.z) - 0.5, pad.h - 0.4);
  keep.push([site.x, site.z, 20]);

  /** @type {[number, number, number, number, number][]} */
  const layout = [
    [0, -3.4, -7.0, 2.8, 2.1],
    [0, 3.2, -6.8, 2.7, 2.0],
    [1, -4.0, -3.4, 2.9, 2.2],
    [1, 3.6, -3.2, 2.8, 2.1],
    [2, -2.5, 0.2, 3.0, 2.2],
    [2, 3.5, 0.3, 2.6, 2.0],
    [3, -3.3, 3.8, 2.8, 2.1],
    [3, 2.8, 3.9, 2.7, 2.0],
    [4, 0.0, 7.3, 4.4, 2.4],
  ];

  /** @type {HotPoolSpec[]} */
  const pools = [];
  /** @type {[number, number, number, number][]} */
  const steam = [];
  for (let i = 0; i < layout.length; i++) {
    const [step, lx, lz, rx, rz] = layout[i];
    const [wx, wz] = toWorld(lx, lz);
    const waterY = baseY + 0.55 + step * POOL_STEP_RISE;
    const poolBase = Math.min(baseY - 1.2, ground.hf.at(wx, wz) - 1.2);
    pools.push({
      x: wx,
      y: waterY,
      z: wz,
      step,
      rx,
      rz,
      rimH: POOL_RIM_HEIGHT,
      waterY,
      baseY: poolBase,
      seed: 17000 + i * 53,
    });
    steam.push([wx, waterY + 0.25, wz, Math.max(rx, rz) * 0.55]);
    circles.push({ x: wx, z: wz, r: Math.max(rx, rz) * 1.02, y0: poolBase, y1: waterY + POOL_RIM_HEIGHT + 0.4 });
  }

  // Solid outer bounding edge so cars can never enter or drive over the terrace.
  boxes.push({
    x: site.x,
    z: site.z,
    hx: 7.4,
    hz: 10.2,
    yaw: site.yaw,
    y0: baseY - 2.0,
    y1: baseY + 0.55 + 4 * POOL_STEP_RISE + POOL_RIM_HEIGHT + 0.8,
  });

  // Cedar wooden walkway climbing beside the pools.
  const [wkx, wkz] = toWorld(-7.8, 0.0);
  const walk = {
    x: wkx,
    y: baseY,
    z: wkz,
    yaw: site.yaw,
    len: 17.5,
    wide: 1.9,
    h0: baseY + 0.45,
    h1: baseY + 0.45 + 4 * POOL_STEP_RISE + 0.15,
  };
  boxes.push({ x: wkx, z: wkz, hx: walk.wide * 0.55, hz: walk.len * 0.52, yaw: site.yaw, y0: baseY - 1.5, y1: walk.h1 + 1.2 });

  // Two garden lanterns flanking the bottom entrance and top head pool.
  const lanternDefs = [
    { lx: -6.4, lz: -8.6, y: baseY + 0.55 },
    { lx: 5.8, lz: 7.2, y: baseY + 0.55 + 4 * POOL_STEP_RISE + 0.25 },
  ];
  /** @type {TerracedPoolsData['lanterns']} */
  const lanterns = [];
  for (const l of lanternDefs) {
    const [wx, wz] = toWorld(l.lx, l.lz);
    lanterns.push({ x: wx, y: l.y, z: wz, yaw: site.yaw });
    circles.push({ x: wx, z: wz, r: 0.48, y0: l.y - 1.2, y1: l.y + 2.4 });
    glows.push({ x: wx, y: l.y + 1.65, z: wz, color: 0xffb35c, blinkHz: 0, phase: 0, size: 0.22 });
    lights.push({ x: wx, y: l.y + 1.75, z: wz, c: [3.2, 2.0, 0.9], range: 15, spot: 0 });
  }

  return { x: site.x, z: site.z, yaw: site.yaw, baseY, pools, walk, lanterns, steam };
}

/**
 * Builds travertine rock basins, soft curved 0.3 m rims with white crust, milky blue water discs,
 * stone/wood lanterns, and the wooden walkway for the terraced hot pools.
 * @param {TerracedPoolsData} data
 */
export function buildPoolsGeometryData(data) {
  const rock = makeTriBuf();
  const detail = makeTriBuf();
  const water = makeTriBuf();

  const crustTop = hexRgb('#dfe4dc');
  const crustRim = hexRgb('#cfd6ce');
  const travMid = hexRgb('#b8b6a6');
  const travDark = hexRgb('#7f7a6c');
  const milkyBlue = hexRgb('#84c8da');
  const milkyCenter = hexRgb('#a2dce8');
  const wood = hexRgb('#6e4f38');
  const woodDark = hexRgb('#503826');

  const segs = 10;
  for (const p of data.pools) {
    const rng = makeRng(p.seed);
    const rimTopY = p.waterY + p.rimH;
    const outerDrop = p.baseY;
    /** @type {V3[]} */
    const outBot = [];
    /** @type {V3[]} */
    const outTop = [];
    /** @type {V3[]} */
    const inTop = [];
    /** @type {V3[]} */
    const inWat = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const wobble = 1 + 0.1 * Math.sin(a * 2 + p.seed) + 0.06 * Math.cos(a * 3 - p.seed * 0.5);
      const ca = Math.cos(a) * wobble;
      const sa = Math.sin(a) * wobble;
      outBot.push([p.x + ca * (p.rx + 0.85), outerDrop, p.z + sa * (p.rz + 0.85)]);
      outTop.push([p.x + ca * (p.rx + 0.52), rimTopY, p.z + sa * (p.rz + 0.52)]);
      inTop.push([p.x + ca * p.rx, rimTopY, p.z + sa * p.rz]);
      inWat.push([p.x + ca * (p.rx + 0.04), p.waterY, p.z + sa * (p.rz + 0.04)]);
    }
    /** @type {V3} */
    const wc = [p.x, p.waterY, p.z];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const shade = rng.range(0.92, 1.06);
      const sc = mixRgb(travDark, travMid, 0.55);
      pushQuad(rock, outBot[i], outTop[i], outTop[j], outBot[j], [i * 0.5, 0], [i * 0.5, 1], [(i + 1) * 0.5, 1], [(i + 1) * 0.5, 0], [sc[0] * shade, sc[1] * shade, sc[2] * shade]);
      pushQuad(rock, outTop[i], inTop[i], inTop[j], outTop[j], [i * 0.4, 0], [i * 0.4, 0.4], [(i + 1) * 0.4, 0.4], [(i + 1) * 0.4, 0], crustTop);
      pushQuad(rock, inTop[i], inWat[i], inWat[j], inTop[j], [i * 0.4, 0], [i * 0.4, 0.25], [(i + 1) * 0.4, 0.25], [(i + 1) * 0.4, 0], crustRim);
      const wCol = i % 2 === 0 ? milkyBlue : milkyCenter;
      pushTri(water, wc, inWat[j], inWat[i], [0.5, 0.5], [0.5 + Math.cos((j / segs) * 6.28) * 0.5, 0.5 + Math.sin((j / segs) * 6.28) * 0.5], [0.5 + Math.cos((i / segs) * 6.28) * 0.5, 0.5 + Math.sin((i / segs) * 6.28) * 0.5], wCol);
    }
  }

  // Stepped wooden boardwalk and side posts (`#6e4f38` hits wood channel under `skin: 'auto'`).
  const wk = data.walk;
  const cs = Math.cos(wk.yaw);
  const sn = Math.sin(wk.yaw);
  const wp = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ lz) => /** @type {V3} */ ([
    wk.x + lx * cs + lz * sn,
    ly,
    wk.z - lx * sn + lz * cs,
  ]);
  const hw = wk.wide * 0.5;
  const hl = wk.len * 0.5;
  const addLocalBox = (/** @type {TriBuf} */ buf, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ cz, /** @type {number} */ hx, /** @type {number} */ hy, /** @type {number} */ hz, /** @type {V3} */ col) => {
    const p000 = wp(cx - hx, cy - hy, cz - hz), p100 = wp(cx + hx, cy - hy, cz - hz), p101 = wp(cx + hx, cy - hy, cz + hz), p001 = wp(cx - hx, cy - hy, cz + hz);
    const p010 = wp(cx - hx, cy + hy, cz - hz), p110 = wp(cx + hx, cy + hy, cz - hz), p111 = wp(cx + hx, cy + hy, cz + hz), p011 = wp(cx - hx, cy + hy, cz + hz);
    pushQuad(buf, p001, p101, p111, p011, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(buf, p100, p000, p010, p110, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(buf, p101, p100, p110, p111, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(buf, p000, p001, p011, p010, [0, 0], [1, 0], [1, 1], [0, 1], col);
    pushQuad(buf, p011, p111, p110, p010, [0, 0], [1, 0], [1, 1], [0, 1], col);
  };
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const lz = lerp(-hl, hl, t);
    const y = lerp(wk.h0, wk.h1, t);
    addLocalBox(detail, 0, y, lz, hw, 0.08, wk.len / (steps * 2) + 0.08, wood);
    if (i % 2 === 0 || i === steps - 1) {
      for (const sx of [-hw + 0.14, hw - 0.14]) {
        const postBot = data.baseY - 1.2;
        addLocalBox(detail, sx, (postBot + y + 0.9) * 0.5, lz, 0.09, (y + 0.9 - postBot) * 0.5, 0.09, woodDark);
      }
    }
  }
  // Sloped timber handrail on the outer side.
  const railZ0 = -hl, railZ1 = hl;
  const r0 = wp(-hw + 0.14, wk.h0 + 0.85, railZ0), r1 = wp(-hw + 0.14, wk.h1 + 0.85, railZ1);
  const r2 = wp(-hw + 0.24, wk.h1 + 0.85, railZ1), r3 = wp(-hw + 0.24, wk.h0 + 0.85, railZ0);
  pushQuad(detail, r0, r1, r2, r3, [0, 0], [4, 0], [4, 0.2], [0, 0.2], wood);

  // Two stone-and-wood Japanese garden lanterns.
  const stoneCap = hexRgb('#8a8880');
  for (const l of data.lanterns) {
    const bot = [l.x, l.y - 0.6, l.z];
    const lp = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ lz) => /** @type {V3} */ ([l.x + lx, l.y + ly, l.z + lz]);
    // Tapered stone base + roof in `rock`, dark wooden firebox frame in `detail`.
    const addPrism = (/** @type {TriBuf} */ buf, /** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ r0, /** @type {number} */ r1, /** @type {number} */ sides, /** @type {V3} */ col) => {
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const v0 = lp(Math.cos(a0) * r0, y0, Math.sin(a0) * r0);
        const v1 = lp(Math.cos(a0) * r1, y1, Math.sin(a0) * r1);
        const v2 = lp(Math.cos(a1) * r1, y1, Math.sin(a1) * r1);
        const v3 = lp(Math.cos(a1) * r0, y0, Math.sin(a1) * r0);
        pushQuad(buf, v0, v1, v2, v3, [0, 0], [0, 1], [1, 1], [1, 0], col);
        pushTri(buf, lp(0, y1, 0), v2, v1, [0.5, 0.5], [1, 0], [0, 0], col);
      }
    };
    void bot;
    addPrism(rock, -0.6, 0.25, 0.42, 0.32, 6, stoneCap);
    addPrism(rock, 0.25, 1.32, 0.2, 0.16, 6, travMid);
    addPrism(rock, 1.92, 2.38, 0.68, 0.12, 6, stoneCap);
    addPrism(detail, 1.32, 1.4, 0.34, 0.34, 4, woodDark);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = Math.cos(a) * 0.24;
      const pz = Math.sin(a) * 0.24;
      pushQuad(detail, lp(px - 0.03, 1.4, pz), lp(px - 0.03, 1.92, pz), lp(px + 0.03, 1.92, pz), lp(px + 0.03, 1.4, pz), [0, 0], [0, 1], [1, 1], [1, 0], woodDark);
    }
  }

  return { rock, detail, water };
}

/**
 * Builds the pure triangle buffers for all lighthouse cape stacks and the arch, ready for both
 * `build-landforms.js` and winding/budget tests.
 * @param {LandformsData} data
 */
export function buildStacksGeometryData(data) {
  const rock = makeTriBuf();
  for (const st of data.stacks) appendSeaStack(rock, st, WATER_LEVEL);
  appendSeaArch(rock, data.arch, WATER_LEVEL);
  return rock;
}
