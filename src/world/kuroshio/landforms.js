// @ts-check
/**
 * Pure geometry and placement data for Kuroshio Coast landforms (P34-6):
 * sea stacks and bent arch off Lighthouse Cape (point 1), with points 2-4
 * layered below in the same module. No three.js and no DOM.
 */

import { MAP } from './design.mjs';
import { inland } from '../island.js';
import { makeRng, valueNoise } from '../../core/rng.js';
import { lerp, wrapAngle } from '../../core/mathx.js';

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
 *   baseY: number, seed: number, sides: number,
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
/** @typedef {{ p00: V3, p10: V3, p01: V3, p11: V3, my: number }} CapQuad */
/**
 * @typedef {{
 *   roadId: string, hw: number,
 *   holes: { x: number, y: number, z: number, tx: number, tz: number, s: number }[][],
 *   floors: { x: number, y: number, z: number, tx: number, tz: number, s: number }[][],
 *   lanterns: { x: number, y: number, z: number, side: number, s: number, tx: number, tz: number }[],
 *   pools: { hole: number, s0: number, s1: number, side: number, width: number }[],
 *   capQuads: CapQuad[],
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
 *   rampPts: { x: number, y: number, z: number, tx: number, tz: number, s: number, hw: number, base: number }[],
 *   lip: { x: number, y: number, z: number, tx: number, tz: number, height: number, slope: number },
 *   landS: number,
 *   under: number[][],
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
 *   circles: Circle[],
 *   boxes: Box[],
 *   lights: BakeLight[],
 *   keep: number[][],
 * }} LandformsData
 */

export const STACK_HEIGHTS = /** @type {const} */ ([12, 16, 19, 23, 28]);
export const ARCH_SPEC = /** @type {const} */ ({ clearGap: 9, height: 17, thick: 5, footR: 4.1, bend: 2.6 });
/** How far they are drawn. The rock also closes the ground cut open at the cave's mouths: it goes as far as the land does. */
export const LANDFORM_DRAW = /** @type {const} */ ({ stacks: 1600, rock: 1800, near: 500 });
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

/** Directions of a ball cut into 80 or 320 triangles, as triples of unit vectors. @param {number} detail @returns {V3[][]} */
function ballFaces(detail) {
  const g = (1 + Math.sqrt(5)) / 2;
  const v = /** @type {V3[]} */ ([[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]]).map(unit);
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map((f) => f.map((i) => v[i]));
  const half = (/** @type {V3} */ a, /** @type {V3} */ b) => unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  for (let k = 0; k < detail; k++) {
    faces = faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [half(a, b), half(b, c), half(c, a)];
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    });
  }
  return faces;
}

/** @param {V3} a @returns {V3} */
function unit(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * A closed skin over rings of points, each quad turned to look away from its ring's middle, both ends closed.
 * @param {TriBuf} buf @param {{ at: V3, pts: V3[] }[]} rings
 * @param {(mid: V3, ny: number, k: number, i: number) => V3} paint
 */
export function skinRings(buf, rings, paint) {
  const n = rings[0].pts.length;
  const tri = (/** @type {V3} */ a, /** @type {V3} */ b, /** @type {V3} */ c, /** @type {V3} */ from, /** @type {number} */ k, /** @type {number} */ i) => {
    const mid = /** @type {V3} */ ([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
    let nrm = triNormal(a, b, c);
    if (nrm[0] * (mid[0] - from[0]) + nrm[1] * (mid[1] - from[1]) + nrm[2] * (mid[2] - from[2]) < 0) {
      [b, c] = [c, b];
      nrm = [-nrm[0], -nrm[1], -nrm[2]];
    }
    const flat = Math.abs(nrm[1]) > 0.75;
    const uv = (/** @type {V3} */ p) => /** @type {V2} */ (flat ? [p[0] / 5, p[2] / 5] : [(Math.abs(nrm[0]) > Math.abs(nrm[2]) ? p[2] : p[0]) / 5, p[1] / 5]);
    pushTri(buf, a, b, c, uv(a), uv(b), uv(c), paint(mid, nrm[1], k, i));
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const p = rings[k];
    const q = rings[k + 1];
    const from = /** @type {V3} */ ([(p.at[0] + q.at[0]) / 2, (p.at[1] + q.at[1]) / 2, (p.at[2] + q.at[2]) / 2]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(p.pts[i], q.pts[i], q.pts[j], from, k, i);
      tri(p.pts[i], q.pts[j], p.pts[j], from, k, i);
    }
  }
  for (const [end, near] of [[0, 1], [rings.length - 1, rings.length - 2]]) {
    const { at, pts } = rings[end];
    for (let i = 0; i < n; i++) tri(at, pts[i], pts[(i + 1) % n], rings[near].at, end, i);
  }
}

/** Noise round a body: the angle goes in as a circle, so that it closes. @param {number} a @param {number} y @param {number} fine @param {number} seed */
const roundNoise = (a, y, fine, seed) => valueNoise(Math.cos(a) * fine + y * 0.61 + 40, Math.sin(a) * fine - y * 0.37 + 40, seed) * 2 - 1;

/** How far out a rock of `m` split faces reaches at angle `a`, 1 at its corners. @param {number} a @param {number} m */
const splitFace = (a, m) => {
  const w = (Math.PI * 2) / m;
  const t = ((a % w) + w) % w - w / 2;
  return Math.cos(w / 2) / Math.cos(t);
};

/** Layers of a rock from foot to top: each stands a little farther out or in than the one below. @param {number} seed @param {number} tall @returns {{ y: number, out: number }[]} */
function strata(seed, tall) {
  const rng = makeRng(seed);
  const out = [];
  for (let y = 0; y < tall;) {
    out.push({ y, out: rng.range(0.92, 1.09) });
    y += rng.range(1.1, 2.7);
  }
  return out;
}

const STACK_SIDES = 22;

/**
 * A sea stack: layers of stone with ledges between them on a worn waist, split into faces, with cracks from top to bottom, grass on top.
 * @param {TriBuf} buf @param {StackSpec} spec @param {number} [wetY]
 */
export function appendSeaStack(buf, spec, wetY = WATER_LEVEL) {
  const rng = makeRng(spec.seed);
  const foot = spec.baseY - 0.8;
  const top = WATER_LEVEL + spec.height;
  const layers = strata(spec.seed + 1, top - foot);
  const cracks = Array.from({ length: 4 }, () => ({ a: rng.range(0, Math.PI * 2), deep: rng.range(0.1, 0.2) }));
  const turn = rng.range(0, 6);
  const lean = rng.range(0, Math.PI * 2);
  const faces = spec.sides - 2;
  const wide = (/** @type {number} */ y) => {
    const t = Math.max(0, (y - WATER_LEVEL) / spec.height);
    if (t < 1 / 3) return lerp(spec.footR * 1.06, spec.waistR, Math.sin(t * 1.5 * Math.PI));
    const u = (t - 1 / 3) * 1.5;
    return lerp(spec.waistR, spec.topR, u * u) + Math.sin(u * Math.PI) * 0.2 * spec.footR;
  };
  const ring = (/** @type {number} */ y, /** @type {number} */ out) => {
    const r = wide(y) * out;
    const t = (y - foot) / (top - foot);
    const at = /** @type {V3} */ ([spec.x + Math.cos(lean) * t * t * spec.topR * 0.45, y, spec.z + Math.sin(lean) * t * t * spec.topR * 0.45]);
    const pts = Array.from({ length: STACK_SIDES }, (_, i) => {
      const a = turn + (i / STACK_SIDES) * Math.PI * 2;
      let k = splitFace(a + t * 0.5, faces) * (1 + 0.1 * roundNoise(a, y * 0.35, 1.7, spec.seed) + 0.05 * roundNoise(a, y, 4, spec.seed + 5));
      for (const c of cracks) k -= c.deep * Math.max(0, 1 - Math.abs(wrapAngle(a - c.a - t * 0.4)) * 3.4);
      return /** @type {V3} */ ([at[0] + Math.cos(a) * r * k, y + 0.16 * roundNoise(a, y, 2, spec.seed + 9), at[2] + Math.sin(a) * r * k]);
    });
    return { at, pts };
  };
  const rings = [];
  layers.forEach((l, k) => {
    const y0 = foot + l.y;
    const y1 = foot + (layers[k + 1]?.y ?? top - foot);
    rings.push(ring(y0 + 0.06, l.out));
    if (y1 - y0 > 1.7) rings.push(ring((y0 + y1) / 2, l.out * rng.range(0.96, 1.02)));
    rings.push(ring(y1 - 0.06, l.out * 0.97));
  });
  const cap = rings[rings.length - 1];
  cap.at = [cap.at[0], cap.at[1] + 0.7, cap.at[2]];
  rings[rings.length - 1] = { at: cap.at, pts: cap.pts.map((p) => /** @type {V3} */ ([lerp(cap.at[0], p[0], 0.86), p[1] + 0.25, lerp(cap.at[2], p[2], 0.86)])) };
  skinRings(buf, rings, (m, ny, k, i) => rockColor(m[1], wetY, ny, (m[1] - WATER_LEVEL) / spec.height, shadeOf(k, i, spec.seed)));
}

/** A little lighter or darker by layer and by face. @param {number} k @param {number} i @param {number} seed */
const shadeOf = (k, i, seed) => 0.8 + 0.2 * valueNoise(k * 1.7 + 3, seed * 0.01, seed) + 0.16 * valueNoise(i * 0.9 + 7, k * 0.8 + 5, seed + 3);

/**
 * The arch: one body from foot over the top to foot, thick and split like the stacks, `arch.clearGap` free between its feet.
 * @param {TriBuf} buf @param {ArchSpec} arch @param {number} [wetY]
 */
export function appendSeaArch(buf, arch, wetY = WATER_LEVEL) {
  const n = 18;
  const steps = 40;
  const half = arch.span / 2;
  const foot = arch.baseY - 0.8;
  const spring = WATER_LEVEL + arch.height * 0.42;
  const rise = WATER_LEVEL + arch.height - arch.thick / 2 - spring;
  const up = spring - foot;
  const long = up * 2 + Math.PI * Math.sqrt((half * half + rise * rise) / 2);
  const cy = Math.cos(arch.yaw);
  const sy = Math.sin(arch.yaw);
  const place = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => /** @type {V3} */ ([arch.x + cy * x + sy * z, y, arch.z - sy * x + cy * z]);
  const layers = strata(arch.seed, long);
  const rings = [];
  for (let k = 0; k <= steps; k++) {
    const s = (long * k) / steps;
    let x = -half;
    let y = foot + s;
    let nx = 1;
    let ny = 0;
    if (s > long - up) [x, y, nx] = [half, foot + long - s, -1];
    else if (s > up) {
      const a = Math.PI * (1 - (s - up) / (long - up * 2));
      [x, y] = [half * Math.cos(a), spring + rise * Math.sin(a)];
      [nx, ny] = [-Math.cos(a), -Math.sin(a)];
    }
    const over = Math.max(0, Math.min(1, (y - foot) / (spring + rise - foot)));
    const r = lerp(arch.footR * 1.12, arch.thick / 2, Math.pow(over, 0.8));
    const deep = r * lerp(1, 1.25, over);
    const bend = arch.bend * Math.sin((Math.PI * s) / long);
    const out = layers.reduce((o, l) => (l.y <= s ? l.out : o), 1);
    const pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const q = out * splitFace(a + s * 0.05, 7) * (1 + 0.11 * roundNoise(a, s * 0.4, 1.8, arch.seed) + 0.05 * roundNoise(a, s, 4, arch.seed + 2));
      const inn = Math.cos(a) * r * q;
      let px = x + nx * inn;
      if (y < spring) px = x < 0 ? Math.min(px, -arch.clearGap / 2) : Math.max(px, arch.clearGap / 2);
      return place(px, y + ny * inn, bend + Math.sin(a) * deep * q);
    });
    rings.push({ at: place(x, y, bend), pts });
  }
  skinRings(buf, rings, (m, ny, k, i) => rockColor(m[1], wetY, ny, (m[1] - WATER_LEVEL) / arch.height, shadeOf(k * 0.5, i, arch.seed)));
}

/** Where the stacks stand and the arch, whose gap is what one sees of the sea from inside the cave's first hole: x, z, foot over height. */
const STACKS = [[3676, -2838, 0.28], [3706, -2688, 0.24], [3592, -2652, 0.25], [3672, -2778, 0.26], [3608, -2768, 0.27]];
const ARCH_AT = { x: 3646, z: -2713, yaw: -1.38 };

/**
 * The landforms: the sea stacks and the arch before the ledge of the sea cave, the cave, the landslide on DAM ROAD, the hot pools of OKUYU.
 * @param {Ground} ground @returns {LandformsData | null}
 */
export function placeLandforms(ground) {
  if (!ground.roads.byId.has(CAVE_ID)) return null;
  const rng = makeRng(34061);
  const tallest = STACKS.length - 1;
  /** @type {StackSpec[]} */
  const stacks = STACKS.map(([x, z, share], i) => {
    const footR = STACK_HEIGHTS[i] * share;
    return { x, z, height: STACK_HEIGHTS[i], footR, waistR: footR * 0.7, topR: footR * (i === tallest ? 0.56 : 0.42), baseY: ground.hf.at(x, z), seed: 9101 + i * 313, sides: 7 + (i % 3), outermost: i === 1, tallest: i === tallest };
  });
  const outIdx = 1;
  const { x, z, yaw } = ARCH_AT;
  const span = ARCH_SPEC.clearGap + ARCH_SPEC.footR * 2;
  const feet = /** @type {ArchSpec['feet']} */ ([-0.5, 0.5].map((k) => ({ x: x + Math.cos(yaw) * span * k, z: z - Math.sin(yaw) * span * k })));
  /** @type {ArchSpec} */
  const arch = { x, z, yaw, ...ARCH_SPEC, span, baseY: Math.min(...feet.map((f) => ground.hf.at(f.x, f.z))), seed: 9803, feet };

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
  lights.push({ x: buoy.x, y: ly, z: buoy.z, c: [1.5, 0.16, 0.12], range: 13, spot: 0 });

  const cave = placeSeaCave(ground, lights, glows, keep);
  const slide = placeLandslide(ground, circles, boxes, lights, glows, keep);
  const pools = placeTerracedPools(ground, circles, boxes, lights, glows, keep);

  return { stacks, arch, pines, foam, buoy, cave, slide, pools, glows, circles, boxes, lights, keep };
}

export const CAVE_ID = 'sea-cave';
export const CAVE_HW = 3.4;

/**
 * A track from LIGHTHOUSE ROAD down through the rock, out onto a ledge over the sea and up again through a second hole. It stands in no list that
 * shapes the mountain, and its heights are taken as they are (`cave` in `roads.js`): 5 m over the sea on the ledge, 11 % at most.
 */
const SEA_CAVE = {
  id: CAVE_ID, name: 'SEA CAVE TRACK', jp: '海蝕洞道', cls: 'forest', surface: 'gravel', hw: CAVE_HW, lanes: 2, limit: 45, lines: 'none', priority: 2.36,
  smooth: 10, maxGrade: 0.12, cave: true, spur: true,
  points: [
    [3293.1, -2607.7], [3307.9, -2610.3], [3328.2, -2619], [3349.4, -2635.3], [3371.8, -2653.4], [3393.9, -2664.1], [3420.6, -2671.3], [3447.6, -2676.1], [3470.7, -2684.5],
    [3490.8, -2700.8], [3507.2, -2722.8], [3515.2, -2745.8], [3514.7, -2769.4], [3511.2, -2794.6], [3510.1, -2820.3], [3514.7, -2846.8], [3521.5, -2871], [3525.5, -2889],
    [3525.6, -2905], [3522.5, -2917.7],
  ],
  elev: [
    [0, 14.8], [10, 14.6], [20, 13.9], [94, 6.4], [104, 5.6], [120, 5.05], [140, 4.9], [300, 4.9], [308, 5.05], [316, 5.4], [337, 7.25], [349, 8.6], [426, 17], [438, 17.4], [452, 17.5],
  ],
  bores: [{ from: 102, to: 144 }, { from: 308, to: 336 }],
};

/** The jump of the landslide on DAM ROAD: along its outer edge downhill, then 2.6 m up over the slide's foot and back onto the road in the air. */
const SLIDE_RAMP = {
  id: 'slide-ramp', name: 'LANDSLIDE RAMP', jp: '土砂ランプ', cls: 'forest', surface: 'gravel', hw: 3.2, lanes: 1, oneway: true, limit: 90, lines: 'none', priority: 2.34,
  smooth: 6, maxGrade: 0.24, noBridge: true, noCarve: true, chute: true, spur: true, slideParent: 'dam', slideSide: 1, slideMidS: 1822, slideLipS: 1812,
  points: [[-1008, -1800.6], [-993.8, -1800.6], [-979.4, -1800.5], [-964.7, -1799.4], [-950.4, -1796.7], [-937.1, -1792.7], [-926.2, -1788.8], [-913.4, -1784]],
  rampLift: [[0, 100.79], [69.05, 94.92], [73.05, 94.57], [77.05, 94.31], [81.05, 94.17], [85.05, 94.13], [89.05, 94.2], [93.05, 94.39], [97.05, 94.69]],
};

/** The tracks that belong to the landforms. */
export const LANDFORM_ROADS = [SEA_CAVE, SLIDE_RAMP];

/**
 * What the cave's view needs: the two holes point by point, lanterns, pools, and the ground over the mouths.
 * @param {Ground} ground @param {BakeLight[]} lights @param {GlowPoint[]} glows @param {number[][]} keep
 * @returns {SeaCaveData | null}
 */
function placeSeaCave(ground, lights, glows, keep) {
  const road = ground.roads.byId.get(CAVE_ID);
  if (!road || !road.bores.length) return null;
  const { hw } = road;
  const at = (/** @type {number} */ s) => {
    const q = road.path.sample(s);
    return { x: q.x, y: road.heightAt(s), z: q.z, tx: q.tx, tz: q.tz, s };
  };
  /** @type {SeaCaveData['holes']} */
  const holes = [];
  /** @type {SeaCaveData['floors']} */
  const floors = [];
  /** @type {SeaCaveData['lanterns']} */
  const lanterns = [];
  /** @type {SeaCaveData['pools']} */
  const pools = [];
  road.bores.forEach((b, k) => {
    const steps = Math.ceil((b.to - b.from) / 1.6);
    holes.push(Array.from({ length: steps + 1 }, (_, i) => at(b.from + ((b.to - b.from) * i) / steps)));
    floors.push(Array.from({ length: 2 * Math.ceil((b.to - b.from) / 4) + 11 }, (_, i, a = b.from - 10) => at(a + 2 * i)));
    const n = k ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? -1 : 1;
      const p = at(b.from + ((b.to - b.from) * (i + 0.5)) / n);
      const d = (hw + 0.2) * side;
      const l = { x: p.x + p.tz * d, y: p.y + 2.9, z: p.z - p.tx * d, side, s: p.s, tx: p.tx, tz: p.tz };
      lanterns.push(l);
      glows.push({ x: l.x, y: l.y, z: l.z, color: 0xffa852, blinkHz: 0, phase: 0, size: 0.17 });
      lights.push({ x: l.x - p.tz * side * 0.6, y: l.y - 0.1, z: l.z + p.tx * side * 0.6, c: [3.4, 2, 0.9], range: 17, spot: 0 });
    }
    pools.push({ hole: k, s0: b.from + 6, s1: b.from + 20, side: k ? -1 : 1, width: 0.9 });
    if (!k) pools.push({ hole: k, s0: b.from + 22, s1: b.to - 3, side: -1, width: 0.8 });
  });
  for (let s = 90; s < road.path.length - 90; s += 30) keep.push([at(s).x, at(s).z, 11]);

  /** @type {CapQuad[]} */
  const capQuads = [];
  const { hf } = ground;
  const step = hf.cell / 6;
  const portals = (ground.portals || []).filter((p) => p.road === road);
  for (const key of ground.holes || []) {
    const x0 = hf.vx(key % hf.n);
    const z0 = hf.vz(Math.floor(key / hf.n));
    const near = (/** @type {any} */ p) => Math.hypot(p.x - x0 - hf.cell / 2, p.z - z0 - hf.cell / 2);
    const pt = portals.reduce((/** @type {any} */ a, p) => (near(p) < 28 && (!a || near(p) < near(a)) ? p : a), null);
    if (!pt) continue;
    const fx = Math.sin(pt.yaw);
    const fz = Math.cos(pt.yaw);
    const wide = pt.hw + BORE.wall + 0.3;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        const x = x0 + i * step;
        const z = z0 + j * step;
        const my = hf.at(x + step / 2, z + step / 2) - 0.04;
        const dx = x + step / 2 - pt.x;
        const dz = z + step / 2 - pt.z;
        if (Math.abs(dx * fz - dz * fx) < wide && (dx * fx + dz * fz > -0.5 || my < pt.h + BORE.roof + 1)) continue;
        const p = (/** @type {number} */ px, /** @type {number} */ pz) => /** @type {V3} */ ([px, hf.at(px, pz) - 0.04, pz]);
        capQuads.push({ p00: p(x, z), p10: p(x + step, z), p01: p(x, z + step), p11: p(x + step, z + step), my });
      }
    }
  }
  return { roadId: road.id, hw, holes, floors, lanterns, pools, capQuads };
}

/** @param {TriBuf} buf @param {V3} a @param {V3} b @param {V3} c @param {V3} d @param {V3} to what it looks at @param {V3} col */
function pushFacing(buf, a, b, c, d, to, col) {
  const nrm = triNormal(a, b, c);
  const flip = nrm[0] * (to[0] - a[0]) + nrm[1] * (to[1] - a[1]) + nrm[2] * (to[2] - a[2]) < 0;
  const uv = (/** @type {V3} */ p) => /** @type {V2} */ (Math.abs(nrm[1]) > 0.7 ? [p[0] / 4, p[2] / 4] : [(p[0] + p[2]) / 4, p[1] / 4]);
  if (flip) pushQuad(buf, a, d, c, b, uv(a), uv(d), uv(c), uv(b), col);
  else pushQuad(buf, a, b, c, d, uv(a), uv(b), uv(c), uv(d), col);
}

const VAULT_POINTS = 15;

/**
 * The cave's rock: rough vaults with teeth of stone, a broken collar round each mouth, and the pools at their edges.
 * @param {SeaCaveData} cave
 */
export function buildCaveGeometryData(cave) {
  const rock = makeTriBuf();
  const detail = makeTriBuf();
  const water = makeTriBuf();
  const wide = cave.hw + BORE.wall + 0.25;
  const rng = makeRng(24601);
  /** A point of the vault: `t` from 0 (left foot) over the roof to 1. @param {any} p @param {number} t @param {number} grow @param {number} k */
  const vault = (p, t, grow, k) => {
    const a = t * Math.PI;
    const rough = 0.42 * (valueNoise(t * 7 + 20, k * 0.55 + 20, 77) * 2 - 1) + 0.24 * (valueNoise(t * 17 + 9, k * 1.3 + 9, 78) * 2 - 1);
    const d = Math.cos(a) * (wide + 0.2 + rough * 0.7 + grow);
    const y = t === 0 || t === 1 ? -0.4 : Math.pow(Math.sin(a), 0.72) * (BORE.roof - 0.35 + rough + grow);
    return /** @type {V3} */ ([p.x + p.tz * d, p.y + y, p.z - p.tx * d]);
  };
  cave.holes.forEach((pts, h) => {
    const rows = pts.map((p, k) => Array.from({ length: VAULT_POINTS }, (_, i) => vault(p, i / (VAULT_POINTS - 1), 0, k + h * 90)));
    for (let k = 0; k + 1 < rows.length; k++) {
      const to = /** @type {V3} */ ([pts[k].x, pts[k].y + 2, pts[k].z]);
      for (let i = 0; i + 1 < VAULT_POINTS; i++) {
        const [a, b, c, d] = [rows[k][i], rows[k][i + 1], rows[k + 1][i + 1], rows[k + 1][i]];
        const damp = 0.16 * Math.abs((i + 0.5) / (VAULT_POINTS - 1) - 0.5) * 2;
        pushFacing(rock, a, b, c, d, to, rockColor(9, 0, 0, 0.25, 0.8 - damp + 0.36 * valueNoise(k * 0.9 + 2, i * 0.8 + 2, 5)));
      }
      if (k % 3 === 1 && k + 2 < rows.length) {
        const i = 4 + Math.floor(rng.next() * (VAULT_POINTS - 8));
        const top = rows[k][i];
        const r = rng.range(0.16, 0.34);
        const long = rng.range(0.5, 1.1);
        const ring = (/** @type {number} */ q, /** @type {number} */ y) => ({ at: /** @type {V3} */ ([top[0], y, top[2]]), pts: Array.from({ length: 6 }, (_, j) => /** @type {V3} */ ([top[0] + Math.cos(j * 1.047) * q, y, top[2] + Math.sin(j * 1.047) * q])) });
        skinRings(rock, [ring(r, top[1] + 0.25), ring(r * 0.55, top[1] - long * 0.45), ring(0.03, top[1] - long)], () => rockColor(9, 0, 0, 0.3, 0.8));
      }
    }
    for (const [k, way] of [[0, -1], [pts.length - 1, 1]]) {
      const p = pts[k];
      const to = /** @type {V3} */ ([p.x + p.tx * way * 30, p.y + 4, p.z + p.tz * way * 30]);
      const edge = (/** @type {number} */ i, /** @type {number} */ grow, /** @type {number} */ along) => {
        const v = i / (VAULT_POINTS - 1);
        const q = vault(p, v, grow, k + h * 90);
        const j = grow ? (valueNoise(i * 1.7 + grow * 5, k + 3, 91) - 0.5) * grow : 0;
        return /** @type {V3} */ ([q[0] + p.tx * way * along, Math.max(q[1] + j, p.y - 0.5), q[2] + p.tz * way * along]);
      };
      for (let i = 0; i + 1 < VAULT_POINTS; i++) {
        const shade = 0.8 + 0.3 * valueNoise(i * 1.1 + 4, k + 6, 12);
        for (const [g0, a0, g1, a1] of [[0, 0, 0.5, 0.9], [0.5, 0.9, 1.7, 0.5], [1.7, 0.5, 3.4, -1.4]]) {
          pushFacing(rock, edge(i, g0, a0), edge(i + 1, g0, a0), edge(i + 1, g1, a1), edge(i, g1, a1), to, rockColor(9, 0, 0.2, 0.55, shade));
        }
      }
    }
  });
  // The ground is cut open under a hole and a little before it: what lies between the track and the walls.
  for (const pts of cave.floors) {
    for (let k = 0; k + 1 < pts.length; k++) {
      const v = (/** @type {number} */ j, /** @type {number} */ d) => /** @type {V3} */ ([pts[j].x + pts[j].tz * d, pts[j].y - 0.09 - Math.max(0, Math.abs(d) - 3) * 0.05, pts[j].z - pts[j].tx * d]);
      for (const [a, b] of [[-6, -3], [-3, 3], [3, 6]]) pushFacing(rock, v(k, a), v(k, b), v(k + 1, b), v(k + 1, a), [pts[k].x, pts[k].y + 50, pts[k].z], mixRgb(EARTH_DARK, DARK_ROCK, valueNoise(k * 0.8 + 2, a + 9, 31)));
    }
  }
  for (const q of cave.capQuads) {
    const col = mixRgb(EARTH_DARK, DARK_ROCK, rng.range(0.1, 0.6));
    const uv = (/** @type {V3} */ p) => /** @type {V2} */ ([p[0] / 6, p[2] / 6]);
    pushTri(rock, q.p00, q.p11, q.p10, uv(q.p00), uv(q.p11), uv(q.p10), col);
    pushTri(rock, q.p00, q.p01, q.p11, uv(q.p00), uv(q.p01), uv(q.p11), col);
  }
  const iron = hexRgb('#2a2622');
  for (const l of cave.lanterns) {
    const ring = (/** @type {number} */ r, /** @type {number} */ y) => ({ at: /** @type {V3} */ ([l.x, l.y + y, l.z]), pts: Array.from({ length: 6 }, (_, j) => /** @type {V3} */ ([l.x + Math.cos(j * 1.047) * r, l.y + y, l.z + Math.sin(j * 1.047) * r])) });
    skinRings(detail, [ring(0.05, 0.5), ring(0.09, 0.4), ring(0.27, 0.22), ring(0.29, 0.17)], () => iron);
    skinRings(detail, [ring(0.2, -0.2), ring(0.24, -0.25), ring(0.12, -0.32)], () => iron);
    const rod = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ y) => ({ at: /** @type {V3} */ ([l.x + x, l.y + y, l.z + z]), pts: Array.from({ length: 4 }, (_, j) => /** @type {V3} */ ([l.x + x + Math.cos(j * 1.571) * 0.022, l.y + y, l.z + z + Math.sin(j * 1.571) * 0.022])) });
    for (let i = 0; i < 6; i++) skinRings(detail, [rod(Math.cos(i * 1.047) * 0.2, Math.sin(i * 1.047) * 0.2, -0.22), rod(Math.cos(i * 1.047) * 0.2, Math.sin(i * 1.047) * 0.2, 0.2)], () => iron);
    skinRings(detail, [rod(0, 0, 0.45), rod(0, 0, 2.6)], () => iron);
  }
  const pool = hexRgb('#16313a');
  for (const p of cave.pools) {
    const pts = cave.holes[p.hole].filter((q) => q.s >= p.s0 && q.s <= p.s1);
    for (let k = 0; k + 1 < pts.length; k++) {
      const n = pts.length - 1;
      const inn = (/** @type {number} */ j) => (cave.hw + 0.4 - p.width * (0.3 + Math.sin((Math.PI * j) / n)) * (0.85 + 0.3 * valueNoise(j * 1.3, p.s0, 4))) * p.side;
      const out = (cave.hw + 0.9) * p.side;
      const v = (/** @type {any} */ q, /** @type {number} */ d) => /** @type {V3} */ ([q.x + q.tz * d, q.y + 0.045, q.z - q.tx * d]);
      pushFacing(water, v(pts[k], inn(k)), v(pts[k], out), v(pts[k + 1], out), v(pts[k + 1], inn(k + 1)), [pts[k].x, pts[k].y + 50, pts[k].z], pool);
    }
  }
  return { rock, detail, water };
}

export const SLIDE_RAMP_ID = SLIDE_RAMP.id;
export const SLIDE_HW = SLIDE_RAMP.hw;
export const SLIDE_LIP_HEIGHT = 2.6;
export const SLIDE_SCAR_WIDTH = 64;
export const SLIDE_SCAR_UP = 74;
const SURF_DIRT = 1;
const SURF_ROCK = 2;
const EARTH_DARK = hexRgb('#5c4632');
const EARTH_MID = hexRgb('#73583c');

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

/** How far from the road's middle the jump passes at `s` on the road, behind its lip. @param {number} s */
const flightAt = (s) => 10.2 - Math.max(0, s - SLIDE_RAMP.slideLipS) * 0.17;

/**
 * The landslide on DAM ROAD: boulders on the bank and at its foot, barriers with lamps between road and ramp. Nothing solid stands within 0.65 m of a lane or
 * in the way of the jump.
 * @param {Ground} ground @param {Circle[]} circles @param {Box[]} boxes @param {BakeLight[]} lights @param {GlowPoint[]} glows @param {number[][]} keep
 * @returns {LandslideData | null}
 */
function placeLandslide(ground, circles, boxes, lights, glows, keep) {
  const sc = scarOf(ground);
  if (!sc) return null;
  const rng = makeRng(34063);
  const { ramp, parent, side, sMid, ux, uz, hw, width, upLen } = sc;
  for (let v = 16; v < upLen; v += 18) for (const u of [-24, 0, 24]) keep.push([sc.x + ux * v + sc.tx * u, sc.z + uz * v + sc.tz * u, 15]);
  /** @type {LandslideData['rampPts']} */
  const rampPts = [];
  for (let s = 0; s <= ramp.path.length + 0.01; s += 2) {
    const at = Math.min(s, ramp.path.length);
    const q = ramp.path.sample(at);
    const on = parent.path.nearest(q.x, q.z);
    rampPts.push({ x: q.x, y: ramp.heightAt(at), z: q.z, tx: q.tx, tz: q.tz, s: at, hw: ramp.hwAt(at), base: parent.heightAt(on.s) });
  }
  const p = rampPts[rampPts.length - 1];
  const before = rampPts[rampPts.length - 2];
  const lip = { x: p.x, y: p.y, z: p.z, tx: p.tx, tz: p.tz, height: p.y - p.base, slope: (p.y - before.y) / Math.max(0.1, p.s - before.s) };
  // What holds the ramp up is solid from below, so nobody drives in under its lip.
  for (let back = 1.4; back < 14; back += 2.6) {
    const q = ramp.path.sample(ramp.path.length - back);
    boxes.push({ x: q.x, z: q.z, hx: ramp.hw - 0.05, hz: 1.3, yaw: Math.atan2(q.tx, q.tz), y0: p.base - 2, y1: ramp.heightAt(ramp.path.length - back) - 0.75 });
  }
  const at = (/** @type {number} */ s, /** @type {number} */ d) => {
    const q = parent.path.sample(s);
    return { x: q.x + q.tz * d * side, z: q.z - q.tx * d * side, yaw: Math.atan2(q.tx, q.tz) };
  };
  /** @type {BarrierSpec[]} */
  const barriers = [];
  for (let i = 0; i < 14; i++) {
    const s = sMid - 58 + i * 3.4;
    const b = at(s, hw + 1.05);
    const near = ramp.path.nearest(b.x, b.z);
    if (Math.hypot(near.x - b.x, near.z - b.z) < ramp.hw + 0.7) continue;
    const y = Math.max(parent.heightAt(s) - 0.1, ground.hf.at(b.x, b.z));
    const yaw = b.yaw + Math.PI / 2;
    barriers.push({ x: b.x, y, z: b.z, yaw, len: 2.2 });
    boxes.push({ x: b.x, z: b.z, hx: 1.1, hz: 0.24, yaw, y0: y - 0.3, y1: y + 1.1 });
    if (i % 2 === 0) {
      glows.push({ x: b.x, y: y + 1.24, z: b.z, color: 0xff9a1a, blinkHz: 1.35, phase: (i * 0.27) % 1, size: 0.13 });
      lights.push({ x: b.x, y: y + 1.35, z: b.z, c: [2.4, 1.3, 0.3], range: 10, spot: 0 });
    }
  }
  /** @type {BoulderSpec[]} */
  const boulders = [];
  const free = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r, /** @type {number} */ s, /** @type {number} */ d) => {
    const near = ramp.path.nearest(x, z);
    if (Math.hypot(near.x - x, near.z - z) < ramp.hw + r + 0.8) return false;
    if (s > SLIDE_RAMP.slideLipS - 4 && s < SLIDE_RAMP.slideLipS + 50 && d - r < flightAt(s) + 4.4) return false;
    return !boulders.some((b) => Math.hypot(b.x - x, b.z - z) < (b.r + r) * 0.72);
  };
  for (let i = 0, tries = 0; i < 80 && tries < 3000; tries++) {
    const big = i < 18;
    const r = (big ? rng.range(2.6, 5) : i < 46 ? rng.range(1.3, 2.6) : rng.range(0.6, 1.4)) / 2;
    const s = sMid + rng.range(-width / 2, width / 2);
    const d = hw + 0.75 + r + (big ? rng.range(0, 24) : rng.next() * rng.next() * (upLen - 10));
    const q = at(s, d);
    if (!free(q.x, q.z, r, s, d)) continue;
    const y = ground.hf.at(q.x, q.z) - r * 0.35;
    const h = r * 2 * rng.range(0.7, 0.95);
    boulders.push({ x: q.x, y, z: q.z, r, h, yaw: 0, seed: 13000 + i * 97 });
    circles.push({ x: q.x, z: q.z, r: r * 0.9, y0: y - 0.6, y1: y + h });
    i++;
  }
  const under = Array.from({ length: 8 }, (_, i) => at(SLIDE_RAMP.slideLipS + i * 8, flightAt(SLIDE_RAMP.slideLipS + i * 8) + 2)).map((q) => [q.x, q.z, 8]);
  return { under, roadId: ramp.id, parentId: parent.id, side, scar: { x: sc.x, z: sc.z, tx: sc.tx, tz: sc.tz, ux, uz, hw, width, upLen, baseY: sc.baseY }, boulders, barriers, rampPts, lip, landS: SLIDE_RAMP.slideLipS + 30 };
}

/**
 * A boulder as rock breaks: a ball cut flat by some ten planes. The big ones have four times the triangles, so that the cuts have straight edges.
 * @param {TriBuf} buf @param {BoulderSpec} b
 */
export function appendBoulder(buf, b) {
  const rng = makeRng(b.seed);
  const planes = Array.from({ length: 11 }, () => ({ n: unit([rng.range(-1, 1), rng.range(-0.8, 1), rng.range(-1, 1)]), at: rng.range(0.66, 0.98) }));
  const reach = (/** @type {V3} */ u) => {
    let r = 1.12;
    for (const p of planes) {
      const c = u[0] * p.n[0] + u[1] * p.n[1] + u[2] * p.n[2];
      if (c > 0.05) r = Math.min(r, p.at / c);
    }
    return r;
  };
  const mid = b.y + b.h * 0.42;
  const at = (/** @type {V3} */ u) => {
    const r = reach(u);
    return /** @type {V3} */ ([b.x + u[0] * r * b.r, mid + u[1] * r * b.h * 0.62, b.z + u[2] * r * b.r]);
  };
  const shade = rng.range(0.78, 1.08);
  for (const [u, v, w] of ballFaces(b.r > 1.1 ? 2 : 1)) {
    let [p, q, r] = [at(u), at(v), at(w)];
    let n = triNormal(p, q, r);
    if (n[0] * u[0] + n[1] * u[1] + n[2] * u[2] < 0) {
      [q, r] = [r, q];
      n = triNormal(p, q, r);
    }
    const uv = (/** @type {V3} */ o) => /** @type {V2} */ (Math.abs(n[1]) > 0.7 ? [o[0] / 3, o[2] / 3] : [(Math.abs(n[0]) > Math.abs(n[2]) ? o[2] : o[0]) / 3, o[1] / 3]);
    const earth = Math.max(0, 0.75 - (p[1] - b.y) / b.h);
    pushTri(buf, p, q, r, uv(p), uv(q), uv(r), mixRgb(rockColor(20, -99, n[1] * 0.4, 0.5, shade * (0.9 + n[1] * 0.12)), EARTH_MID, earth * 0.7));
  }
}

/**
 * The boulders, the earth under the ramp with stones in its flanks, and the barriers: striped boards on bent legs, a lamp on every second.
 * @param {LandslideData} slide
 */
export function buildLandslideGeometryData(slide) {
  const rock = makeTriBuf();
  const detail = makeTriBuf();
  for (const b of slide.boulders) appendBoulder(rock, b);
  const rp = slide.rampPts;
  const rows = rp.map((p, k) => {
    const tall = Math.max(0, p.y - p.base);
    const v = (/** @type {number} */ d, /** @type {number} */ y) => /** @type {V3} */ ([p.x + p.tz * d * slide.side, y, p.z - p.tx * d * slide.side]);
    const rough = (/** @type {number} */ i) => (valueNoise(k * 0.8 + 3, i * 2.3 + 3, 40) - 0.5) * Math.min(1, tall);
    const w = p.hw + 0.2;
    // Toward the road it falls steeply, or it would lie in the lane.
    return [v(w + 0.7 + tall * 1.1, p.base - 0.4), v(w + 0.4 + tall * 0.5 + rough(1), p.y - tall * 0.45), v(w, p.y - 0.04 + rough(2) * 0.12), v(-w, p.y - 0.04 + rough(3) * 0.12), v(-w - 0.12 + rough(4) * 0.12, p.y - tall * 0.5), v(-w - 0.25, p.base - 0.4)];
  });
  const shade = (/** @type {number} */ k, /** @type {number} */ i) => mixRgb(EARTH_DARK, EARTH_MID, 0.2 + 0.8 * valueNoise(k * 0.9 + 1, i * 1.9 + 1, 41));
  for (let k = 0; k + 1 < rows.length; k++) {
    const c = rp[k];
    for (let i = 0; i < 5; i++) {
      const a = rows[k][i];
      const out = /** @type {V3} */ (i === 2 ? [c.x, c.y + 40, c.z] : [c.x + (a[0] - c.x) * 9, c.y + 3, c.z + (a[2] - c.z) * 9]);
      const to = i > 2 ? /** @type {V3} */ ([c.x + (rows[k][5][0] - c.x) * 9, c.y + 3, c.z + (rows[k][5][2] - c.z) * 9]) : out;
      pushFacing(rock, a, rows[k][i + 1], rows[k + 1][i + 1], rows[k + 1][i], to, shade(k, i));
    }
  }
  const last = rows[rows.length - 1];
  const p = rp[rp.length - 1];
  const ahead = /** @type {V3} */ ([p.x + p.tx * 50, p.y, p.z + p.tz * 50]);
  pushFacing(rock, last[0], last[1], last[4], last[5], ahead, EARTH_DARK);
  pushFacing(rock, last[1], last[2], last[3], last[4], ahead, EARTH_DARK);

  const yellow = hexRgb('#d9a420');
  const black = hexRgb('#1d1e20');
  const steel = hexRgb('#8a8f94');
  for (const b of slide.barriers) {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const v = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => /** @type {V3} */ ([b.x + x * c + z * s, b.y + y, b.z - x * s + z * c]);
    const pipe = (/** @type {V3[]} */ way, /** @type {number} */ r) => skinRings(detail, way.map((at, k) => {
      const q = way[Math.min(k + 1, way.length - 1)];
      const o = way[Math.max(k - 1, 0)];
      const t = unit([q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
      const e = Math.abs(t[1]) > 0.9 ? unit([c, 0, -s]) : unit([t[2], 0, -t[0]]);
      const f = /** @type {V3} */ ([t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]]);
      return { at, pts: Array.from({ length: 6 }, (_, j) => /** @type {V3} */ ([0, 1, 2].map((m) => at[m] + (e[m] * Math.cos(j * 1.047) + f[m] * Math.sin(j * 1.047)) * r))) };
    }), () => steel);
    for (const x of [-0.85, 0.85]) {
      pipe([v(x, 0, -0.34), v(x, 0.5, -0.12), v(x, 1.02, -0.05)], 0.028);
      pipe([v(x, 0, 0.34), v(x, 0.5, 0.12), v(x, 1.02, 0.05)], 0.028);
    }
    pipe([v(-1.02, 0.44, 0), v(1.02, 0.44, 0)], 0.03);
    // Slanted stripes, on both faces of a board with cut corners.
    const n = 8;
    for (const z of [-0.1, 0.1]) {
      const to = v(0, 0.8, z * 200);
      for (let i = 0; i < n; i++) {
        const x0 = -1.05 + (2.1 * i) / n;
        const x1 = x0 + 2.1 / n;
        const lean = (/** @type {number} */ x) => Math.max(-1.05, Math.min(1.05, x + 0.13));
        const cut = (/** @type {number} */ x) => (Math.abs(x) > 1.04 ? 0.05 : 0);
        pushFacing(detail, v(x0, 0.64 + cut(x0), z), v(x1, 0.64 + cut(x1), z), v(lean(x1), 1 - cut(lean(x1)), z), v(lean(x0), 1 - cut(lean(x0)), z), to, i % 2 ? black : yellow);
      }
    }
    pushFacing(detail, v(-1.05, 1, -0.1), v(1.05, 1, -0.1), v(1.05, 1, 0.1), v(-1.05, 1, 0.1), v(0, 50, 0), yellow);
    skinRings(detail, [0, 0.12, 0.17].map((y, k) => ({ at: v(0, 1 + y, 0), pts: Array.from({ length: 6 }, (_, j) => v(Math.cos(j * 1.047) * [0.1, 0.1, 0.15][k], 1 + y, Math.sin(j * 1.047) * [0.1, 0.1, 0.15][k])) })), () => black);
  }
  return { rock, detail };
}

export const POOL_COUNT = 9;
export const POOL_STEPS = 5;
export const POOL_STEP_RISE = 0.7;
export const POOL_RIM_HEIGHT = 0.3;

/** Beside the ryokan of OKUYU, where the bank climbs as the five steps do, in sight of the road. */
export const HOT_POOLS = { x: -2521, z: -2703, yaw: Math.PI / 2 };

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
  const site = HOT_POOLS;
  const cs = Math.cos(site.yaw);
  const sn = Math.sin(site.yaw);
  const toWorld = (/** @type {number} */ lx, /** @type {number} */ lz) => /** @type {[number, number]} */ ([
    site.x + lx * cs + lz * sn,
    site.z - lx * sn + lz * cs,
  ]);
  const baseY = ground.hf.at(...toWorld(0, -7)) + 0.1;
  keep.push([site.x, site.z, 20], [site.x - 5, site.z + 20, 11], [site.x - 9, site.z + 30, 9]);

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
    const poolBase = Math.min(...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([u, v]) => ground.hf.at(...toWorld(lx + u * rx, lz + v * rz)))) - 0.5;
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
    { lx: -5.9, lz: -9.4 },
    { lx: -5.6, lz: 6.6 },
  ];
  /** @type {TerracedPoolsData['lanterns']} */
  const lanterns = [];
  for (const l of lanternDefs) {
    const [wx, wz] = toWorld(l.lx, l.lz);
    const y = ground.hf.at(wx, wz);
    lanterns.push({ x: wx, y, z: wz, yaw: site.yaw });
    circles.push({ x: wx, z: wz, r: 0.48, y0: y - 1.2, y1: y + 2.2 });
    glows.push({ x: wx, y: y + 1.52, z: wz, color: 0xffb35c, blinkHz: 0, phase: 0, size: 0.17 });
    lights.push({ x: wx, y: y + 1.6, z: wz, c: [2.4, 1.5, 0.7], range: 15, spot: 0 });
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

  const segs = 26;
  for (const p of data.pools) {
    // Lime runs down the outside in flutes, the lip is round, and the crust is whitest where the water spills over it.
    const wave = (/** @type {number} */ a) => 1 + 0.1 * Math.sin(a * 2 + p.seed) + 0.06 * Math.cos(a * 3 - p.seed * 0.5) + 0.025 * Math.sin(a * 7 + p.seed);
    const row = (/** @type {number} */ out, /** @type {number} */ y, /** @type {number} */ flute) => Array.from({ length: segs }, (_, i) => {
      const a = (i / segs) * Math.PI * 2;
      const f = out + flute * (0.5 + 0.5 * Math.sin(a * 13 + p.seed)) + flute * 0.8 * (valueNoise(i * 0.7 + 3, p.seed * 0.1, 8) - 0.5);
      return /** @type {V3} */ ([p.x + Math.cos(a) * wave(a) * (p.rx + f), y, p.z + Math.sin(a) * wave(a) * (p.rz + f)]);
    });
    const top = p.waterY + p.rimH;
    const rows = [row(1.15, p.baseY, 0.35), row(0.95, lerp(p.baseY, top, 0.55), 0.3), row(0.66, top - 0.3, 0.2), row(0.52, top - 0.07, 0.06), row(0.34, top, 0.02), row(0.12, top - 0.03, 0), row(0, top - 0.14, 0), row(-0.08, p.waterY - 0.12, 0)];
    const tint = [travDark, travMid, crustRim, crustTop, crustTop, crustTop, crustRim];
    for (let k = 0; k + 1 < rows.length; k++) {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        const out = k < 3 ? 60 : k < 5 ? 0 : -1;
        const a = rows[k][i];
        const to = /** @type {V3} */ (out > 0 ? [p.x + (a[0] - p.x) * out, top + 2, p.z + (a[2] - p.z) * out] : [p.x, top + (out ? 1 : 60), p.z]);
        const s = 0.88 + 0.2 * valueNoise(i * 0.9 + 2, k * 1.7 + p.seed * 0.01, 6);
        pushFacing(rock, a, rows[k][j], rows[k + 1][j], rows[k + 1][i], to, [Math.min(1, tint[k][0] * s), Math.min(1, tint[k][1] * s), Math.min(1, tint[k][2] * s)]);
      }
    }
    const edge = row(-0.02, p.waterY, 0);
    const inner = Array.from({ length: segs }, (_, i) => /** @type {V3} */ ([lerp(p.x, edge[i][0], 0.6), p.waterY, lerp(p.z, edge[i][2], 0.6)]));
    const up = /** @type {V3} */ ([p.x, p.waterY + 50, p.z]);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      pushFacing(water, edge[i], edge[j], inner[j], inner[i], up, milkyCenter);
      pushTri(water, [p.x, p.waterY, p.z], inner[j], inner[i], [p.x / 4, p.z / 4], [inner[j][0] / 4, inner[j][2] / 4], [inner[i][0] / 4, inner[i][2] / 4], milkyBlue);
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
        addLocalBox(detail, sx, y - 0.2, lz, 0.08, 1.1, 0.08, woodDark);
      }
    }
  }
  // Sloped timber handrail on the outer side.
  const railZ0 = -hl, railZ1 = hl;
  const r0 = wp(-hw + 0.14, wk.h0 + 0.85, railZ0), r1 = wp(-hw + 0.14, wk.h1 + 0.85, railZ1);
  const r2 = wp(-hw + 0.24, wk.h1 + 0.85, railZ1), r3 = wp(-hw + 0.24, wk.h0 + 0.85, railZ0);
  pushQuad(detail, r0, r1, r2, r3, [0, 0], [4, 0], [4, 0.2], [0, 0.2], wood);

  // Garden lanterns of stone, six-sided: foot, shaft, table, a light box one sees into, a wide roof with lifted corners and its bud.
  const stone = hexRgb('#8a8880');
  for (const l of data.lanterns) {
    const ring = (/** @type {number} */ r, /** @type {number} */ y, lift = 0) => ({ at: /** @type {V3} */ ([l.x, l.y + y, l.z]), pts: Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6;
      const q = r * (i % 2 ? 0.9 : 1);
      return /** @type {V3} */ ([l.x + Math.cos(a) * q, l.y + y + (i % 2 ? 0 : lift), l.z + Math.sin(a) * q]);
    }) });
    const tint = (/** @type {V3} */ mid, /** @type {number} */ ny) => mixRgb(stone, MOSS_ROCK, Math.max(0, ny) * 0.4);
    skinRings(rock, [ring(0.46, -0.3), ring(0.46, 0.12), ring(0.34, 0.24), ring(0.17, 0.32), ring(0.15, 0.7), ring(0.18, 0.74), ring(0.15, 0.78), ring(0.16, 1.1), ring(0.36, 1.24), ring(0.38, 1.32), ring(0.24, 1.33)], tint);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const [cx, cz] = [l.x + Math.cos(a) * 0.2, l.z + Math.sin(a) * 0.2];
      const bar = (/** @type {number} */ y) => ({ at: /** @type {V3} */ ([cx, l.y + y, cz]), pts: Array.from({ length: 5 }, (_, k) => /** @type {V3} */ ([cx + Math.cos(k * 1.257) * 0.045, l.y + y, cz + Math.sin(k * 1.257) * 0.045])) });
      skinRings(rock, [bar(1.32), bar(1.68)], () => stone);
    }
    skinRings(rock, [ring(0.26, 1.66), ring(0.56, 1.7, 0.1), ring(0.5, 1.78, 0.07), ring(0.2, 1.96), ring(0.09, 2.02), ring(0.12, 2.1), ring(0.03, 2.22)], tint);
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
