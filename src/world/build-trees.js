/**
 * Tree meshes: nine forest species plus street zelkova and ginkgo, at their true size. A tree is a trunk and
 * limbs in bark, a dark heart of leaves without holes, and round it large cutout leaf cards whose normals
 * point out of the crown and whose vertex colors darken toward its middle and foot. Wood and leaves share one
 * geometry and one material, and all the trees near the camera are one draw call (`Stand`), which leaves out every
 * tree a camera does not see, the shadow maps' cameras too. Past about 100 m a chunk is one draw call: a cross of
 * two cards a tree, each showing that very shape (`farTreeAtlas`).
 */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { FAR_SIZE, FOLIAGE_TILES, farTreeAtlas, foliageAtlas, foliageUv } from '../render/foliage.js';
import { makeRng } from '../core/rng.js';
import { TREE, TREE_COUNT, TREE_TALL } from './forest.js';

/** @typedef {import('./forest.js').Tree} Tree */
/** @typedef {import('../render/foliage.js').FoliageTile} FoliageTile */
/** @typedef {[number, number, number]} V3 */
/** @typedef {{ minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, halfW: number }} TreeBounds */
/** @typedef {{ c: V3, r: number, lo: number, hi: number }} Crown the middle of a crown, its reach, its foot and top */
/** @typedef {{ geo: THREE.BufferGeometry, leafStart: number, bounds: TreeBounds, crown: Crown | null }} SpeciesParts `leafStart` is the first vertex that is not wood */

/** Side of a square tree chunk, meters. */
export const TREE_CHUNK = 125;
/** How much farther the real trees stand for a camera that looks down, meters. */
const DOWN_REACH = 150;
/** Up to this far off a tree has its real crown, meters; over the last `BLEND` of them the crossed cards take over pixel by pixel. */
export const REAL_TO = 125;
export const BLEND = 35;
/** No tree is drawn beyond this, meters; the haze ends sooner (`World.update`). */
export const TREE_DRAW = 1800;
/** From the first distance to the second the woods thin out to the last share of their trees: they stay as dark, since the trees stand one behind the other. */
const THIN = [450, 1100, 0.34];
/** A tree that goes shrinks away while the share falls by this much. */
const SHRINK = 0.08;

/** The share of its trees a far wood shows at a distance, `SHRINK` of it on the way out. @param {number} d meters */
export const thinned = (d) => 1 - (1 - THIN[2]) * Math.min(1, Math.max(0, (d - THIN[0]) / (THIN[1] - THIN[0])));

/** Up to where the real crowns stand, for the shaders: farther out for a camera that looks down. */
export const uRealTo = { value: REAL_TO };
/** For the map screen, whose trees are all real ones. */
const ALL_REAL = 1e6;
/** Which of the picture's pixels a half shown tree has: an even scatter of thresholds, 0 to 1. */
const SIEVE = 'float sieve() { return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); }\n';
/** Number of seeded shapes per species. */
export const TREE_VARIANTS = 4;
/** Species indices of the street trees placed by greenery.js, after the forest's. */
export const STREET_SPECIES = { zelkova: 9, ginkgo: 10 };
const SPECIES_COUNT = 11;

const TILE_INDEX = Object.fromEntries(FOLIAGE_TILES.map((t, i) => [t, i]));
const _col = new THREE.Color();
const _eul = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _frustum = new THREE.Frustum();

/** Collects triangles in one layout for wood and leaves: position, normal, color, place in the leaf atlas. */
export class CardBuilder {
  constructor() {
    /** @type {number[]} */
    this.pos = [];
    /** @type {number[]} */
    this.nrm = [];
    /** @type {number[]} */
    this.col = [];
    /** @type {number[]} */
    this.uv = [];
  }

  /** @param {V3} p @param {V3} n a direction, any length @param {number} shade over the color in `_col` @param {number} u @param {number} v */
  vert(p, n, shade, u, v) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    this.col.push(_col.r * shade, _col.g * shade, _col.b * shade);
    this.uv.push(u, v);
  }

  /**
   * A free card, as hedges and grass use it.
   * @param {number} cx @param {number} cy @param {number} cz
   * @param {number} w @param {number} h
   * @param {number} yaw @param {number} pitch @param {number} roll
   * @param {FoliageTile} tile @param {number} colorHex
   * @param {V3} crownCenter @param {number} crownRadius @param {number} crownBottom @param {number} crownTop
   * @param {{ outward?: boolean, darken?: boolean }} [opts] without `outward` the normals point straight up
   */
  card(cx, cy, cz, w, h, yaw, pitch, roll, tile, colorHex, crownCenter, crownRadius, crownBottom, crownTop, opts = {}) {
    const { outward = true, darken = true } = opts;
    const [u0, v0, u1, v1] = foliageUv(TILE_INDEX[tile]);
    _q.setFromEuler(_eul.set(pitch, yaw, roll, 'YXZ'));
    _col.set(colorHex);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      _v.set((sx * w) / 2, (sy * h) / 2, 0).applyQuaternion(_q);
      const p = /** @type {V3} */ ([cx + _v.x, cy + _v.y, cz + _v.z]);
      const out = /** @type {V3} */ ([p[0] - crownCenter[0], p[1] - crownCenter[1], p[2] - crownCenter[2]]);
      const radial = Math.min(1, Math.hypot(...out) / crownRadius);
      const height = Math.min(1, Math.max(0, (p[1] - crownBottom) / (crownTop - crownBottom)));
      this.vert(p, outward ? out : [0, 1, 0], darken ? 0.45 + 0.275 * (radial + height) : 1, sx < 0 ? u0 : u1, sy < 0 ? v0 : v1);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * A piece of trunk or limb: a tapered open tube with round normals, the whole bark tile wrapped once round it.
 * @param {CardBuilder} b @param {V3} p0 @param {V3} p1
 * @param {number} r0 @param {number} r1 @param {number} sides
 * @param {FoliageTile} tile @param {number} color @param {number} [foot] shade at the lower end
 */
function tube(b, p0, p1, r0, r1, sides, tile, color, foot = 1) {
  const [u0, v0, u1, v1] = foliageUv(TILE_INDEX[tile], 0.008);
  _t.subVectors(_b.set(...p1), _a.set(...p0)).normalize();
  _u.set(Math.abs(_t.y) < 0.9 ? 0 : 1, Math.abs(_t.y) < 0.9 ? 1 : 0, 0);
  _w.crossVectors(_t, _u).normalize();
  _u.crossVectors(_w, _t).normalize();
  _col.set(color);
  const at = (/** @type {number} */ i, /** @type {V3} */ p, /** @type {number} */ r, /** @type {number} */ v, /** @type {number} */ shade) => {
    const c = Math.cos((i / sides) * Math.PI * 2);
    const s = Math.sin((i / sides) * Math.PI * 2);
    const n = /** @type {V3} */ ([_u.x * c + _w.x * s, _u.y * c + _w.y * s, _u.z * c + _w.z * s]);
    b.vert([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, shade, u0 + (u1 - u0) * (i / sides), v);
  };
  for (let i = 0; i < sides; i++) {
    at(i, p0, r0, v0, foot);
    at(i + 1, p1, r1, v1, 1);
    at(i, p1, r1, v1, 1);
    at(i, p0, r0, v0, foot);
    at(i + 1, p0, r0, v0, foot);
    at(i + 1, p1, r1, v1, 1);
  }
}

/** @param {Crown} crown @param {V3} p */
function crownShade(crown, p) {
  const radial = Math.min(1, Math.hypot(p[0] - crown.c[0], p[1] - crown.c[1], p[2] - crown.c[2]) / crown.r);
  const height = Math.min(1, Math.max(0, (p[1] - crown.lo) / (crown.hi - crown.lo)));
  return 0.55 + 0.42 * radial + 0.55 * height;
}

/**
 * A mass of leaves with no hole in it, a squashed ball: what stops the eye behind the cards.
 * @param {CardBuilder} b @param {ReturnType<typeof makeRng>} rng @param {V3} c @param {V3} r half sizes
 * @param {number} sides @param {FoliageTile} tile @param {number} color @param {Crown} crown
 */
function heart(b, rng, c, r, sides, tile, color, crown) {
  const [u0, v0, u1, v1] = foliageUv(TILE_INDEX[tile], 0.008);
  _col.set(color);
  const turn = rng.range(0, 6);
  /** @type {V3[][]} */
  const rings = [-0.5, 0.45].map((f) => Array.from({ length: sides }, (_, i) => {
    const a = turn + ((i + (f > 0 ? 0.5 : 0)) / sides) * Math.PI * 2;
    const k = Math.sqrt(1 - f * f) * rng.range(0.9, 1.12);
    return [c[0] + Math.sin(a) * r[0] * k, c[1] + f * r[1], c[2] + Math.cos(a) * r[2] * k];
  }));
  const top = /** @type {V3} */ ([c[0], c[1] + r[1], c[2]]);
  const foot = /** @type {V3} */ ([c[0], c[1] - r[1] * 0.9, c[2]]);
  const at = (/** @type {V3} */ p, /** @type {number} */ u) => {
    const v = Math.min(1, Math.max(0, (p[1] - foot[1]) / (top[1] - foot[1])));
    b.vert(p, [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], crownShade(crown, p) * 0.5, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v);
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [a, a1] = [rings[0][i], rings[0][j]];
    const [d, d1] = [rings[1][i], rings[1][j]];
    at(foot, 0.5), at(a1, 1), at(a, 0);
    at(a, 0), at(a1, 1), at(d, 0.5);
    at(d, 0), at(a1, 0.5), at(d1, 1);
    at(d, 0), at(d1, 1), at(top, 0.5);
  }
}

/**
 * A bough: cutout cards through one middle, so it shows a full round of leaves from every side.
 * @param {CardBuilder} b @param {ReturnType<typeof makeRng>} rng @param {V3} c @param {number} r @param {number} flat height over width
 * @param {FoliageTile} tile @param {number[]} colors @param {Crown} crown @param {number} [upright] how many of the cards stand; one more lies
 */
function bough(b, rng, c, r, flat, tile, colors, crown, upright = 2) {
  const [u0, v0, u1, v1] = foliageUv(TILE_INDEX[tile]);
  const turn = rng.range(0, Math.PI);
  _col.set(rng.pick(colors));
  for (let i = 0; i <= upright; i++) {
    const lies = i === upright;
    const yaw = turn + (i / upright) * Math.PI + rng.range(-0.2, 0.2);
    _q.setFromEuler(_eul.set(lies ? -Math.PI / 2 + (rng.chance(0.5) ? 1 : -1) * rng.range(0.3, 0.6) : rng.range(-0.3, 0.3), yaw, lies ? 0 : rng.range(-0.25, 0.25), 'YXZ'));
    const flip = rng.chance(0.5);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      _v.set(sx * r * 1.12, sy * r * 1.12 * (lies ? 1 : flat), 0).applyQuaternion(_q);
      const p = /** @type {V3} */ ([c[0] + _v.x, c[1] + _v.y + (lies ? r * flat * 0.3 : 0), c[2] + _v.z]);
      const n = /** @type {V3} */ ([0, 1, 2].map((k) => ((p[k] - c[k]) / r) * 0.45 + ((p[k] - crown.c[k]) / crown.r) * 0.9 + (k === 1 ? 0.2 : 0)));
      const puff = lies ? 1 : 0.86 + 0.18 * sy;
      b.vert(p, n, crownShade(crown, p) * puff, sx < 0 === flip ? u1 : u0, sy < 0 ? v0 : v1);
    }
  }
}

/**
 * A needle tree's crown: whorls of hanging sprays round a dark cone.
 * @param {CardBuilder} b @param {ReturnType<typeof makeRng>} rng
 * @param {{ h: number, foot: number, r: number, whorls: number, sprays: number, droop: number, full: number, lean: V3, colors: number[] }} o `full` over 1 bellies the cone out
 */
function needleCrown(b, rng, o) {
  const crown = { c: /** @type {V3} */ ([o.lean[0] * 0.6, o.foot + (o.h - o.foot) * 0.42, o.lean[2] * 0.6]), r: (o.h - o.foot) * 0.5, lo: o.foot - 1, hi: o.h };
  const wide = (/** @type {number} */ f) => o.r * Math.pow(1 - f, 1 / o.full) * (0.72 + 0.28 * Math.min(1, f * 7));
  const axis = (/** @type {number} */ y) => [o.lean[0] * (y / o.h), o.lean[2] * (y / o.h)];
  const span = o.h - o.foot;
  const [m0, n0, m1, n1] = foliageUv(TILE_INDEX.needles, 0.008);
  _col.set(o.colors[0]);
  const ring = [0.02, 0.4, 0.9].map((f) => ({ f, y: o.foot + f * span, r: wide(f) * 0.6 }));
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 6; i++) {
      const pts = [[k, i], [k, i + 1], [k + 1, i + 1], [k, i], [k + 1, i + 1], [k + 1, i]];
      for (const [q, j] of pts) {
        const a = (j / 6) * Math.PI * 2;
        const [ax, az] = axis(ring[q].y);
        const p = /** @type {V3} */ ([ax + Math.sin(a) * ring[q].r, ring[q].y, az + Math.cos(a) * ring[q].r]);
        b.vert(p, [Math.sin(a), 0.3, Math.cos(a)], crownShade(crown, p) * 0.62, m0 + (m1 - m0) * (j / 6), n0 + (n1 - n0) * ring[q].f);
      }
    }
  }
  const [u0, v0, u1, v1] = foliageUv(TILE_INDEX.cedar);
  for (let w = 0; w < o.whorls; w++) {
    const f = Math.pow((w + 0.15) / o.whorls, 0.92);
    const y = o.foot + f * span;
    const r = wide(f) * rng.range(0.92, 1.1);
    const n = w > o.whorls - 3 ? 3 : o.sprays;
    const half = Math.max(0.55, r * Math.sin(Math.PI / n) * 1.45);
    const top = Math.min(o.h + 0.5, y + (span / o.whorls) * 1.5 + 0.35);
    const [ax, az] = axis(y);
    for (let i = 0; i < n; i++) {
      const a = w * 0.85 + ((i + rng.range(-0.16, 0.16)) / n) * Math.PI * 2;
      const sn = Math.sin(a);
      const cs = Math.cos(a);
      const reach = r * rng.range(0.88, 1.12);
      const low = y - r * o.droop * rng.range(0.8, 1.2);
      const twist = (i % 2 ? 1 : -1) * rng.range(0.25, 0.5) * half;
      _col.set(rng.pick(o.colors));
      for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
        const out = sy ? reach * 0.1 : reach;
        const wd = half * (sy ? 0.72 : 1) * sx;
        const p = /** @type {V3} */ ([ax + sn * out + cs * wd, (sy ? top : low) + twist * sx, az + cs * out - sn * wd]);
        b.vert(p, [p[0] - ax, 0.35 * r + (p[1] - y) * 0.5, p[2] - az], crownShade(crown, p), sx < 0 ? u0 : u1, sy ? v1 : v0);
      }
    }
  }
  return crown;
}

/** @param {CardBuilder} wood @param {CardBuilder} leaf @param {Crown | null} crown @returns {SpeciesParts} */
function finish(wood, leaf, crown) {
  const leafStart = wood.pos.length / 3;
  for (const k of /** @type {const} */ (['pos', 'nrm', 'col', 'uv'])) for (const v of leaf[k]) wood[k].push(v);
  const geo = wood.geometry();
  geo.computeBoundingBox();
  const { min, max } = /** @type {THREE.Box3} */ (geo.boundingBox);
  return {
    geo, leafStart, crown,
    bounds: { minX: min.x, maxX: max.x, minY: min.y, maxY: max.y, minZ: min.z, maxZ: max.z, halfW: Math.max(-min.x, max.x, 0.25) },
  };
}

/**
 * A crown of boughs: `lobes` are their middles and sizes, each on a limb from `fork`.
 * @param {CardBuilder} w @param {CardBuilder} l @param {ReturnType<typeof makeRng>} rng
 * @param {{ fork: V3[], lobes: [number, number, number, number][], flat: number, tile: FoliageTile, colors: number[], bark: FoliageTile, wood: number, limb: number, heart: number, limbs: number }} o
 */
function leafCrown(w, l, rng, o) {
  const xs = o.lobes.map((q) => q[0]);
  const zs = o.lobes.map((q) => q[2]);
  const mean = (/** @type {number[]} */ v) => v.reduce((a, b) => a + b, 0) / v.length;
  const lo = Math.min(...o.lobes.map((q) => q[1] - q[3] * o.flat));
  const hi = Math.max(...o.lobes.map((q) => q[1] + q[3] * o.flat));
  const c = /** @type {V3} */ ([mean(xs), lo + (hi - lo) * 0.42, mean(zs)]);
  const wide = Math.max(...o.lobes.map((q) => Math.hypot(q[0] - c[0], q[2] - c[2]) + q[3]));
  const crown = { c, r: Math.max(wide, (hi - lo) * 0.58), lo, hi };
  if (o.heart) heart(l, rng, [c[0], lo + (hi - lo) * 0.5, c[2]], [wide * o.heart, (hi - lo) * 0.5 * o.heart, wide * o.heart], 6, 'mass', o.colors[0], crown);
  o.lobes.forEach(([x, y, z, r], i) => {
    if (i < o.limbs) tube(w, o.fork[i % o.fork.length], [x * 0.92, y, z * 0.92], o.limb, o.limb * 0.35, 4, o.bark, o.wood);
    bough(l, rng, [x, y, z], r, o.flat, o.tile, o.colors, crown);
  });
  return crown;
}

/** @param {ReturnType<typeof makeRng>} rng @param {number} n @param {number} y @param {number} out @param {number} r @param {number} turn @returns {[number, number, number, number][]} */
const ringOf = (rng, n, y, out, r, turn) => Array.from({ length: n }, (_, i) => {
  const a = turn + ((i + rng.range(-0.18, 0.18)) / n) * Math.PI * 2;
  const d = out * rng.range(0.82, 1.14);
  return [Math.sin(a) * d, y + rng.range(-0.55, 0.55), Math.cos(a) * d, r * rng.range(0.88, 1.12)];
});

const CEDARS = [0x7f9a5c, 0x90a866, 0x708c54];
const SPRUCES = [0x6b9072, 0x7a9c7c, 0x5d8268];

/**
 * Builds one shape of a species at its true size.
 * @param {number} kind 0 to 8 as in TREE, then STREET_SPECIES
 * @param {number} variant 0 to TREE_VARIANTS - 1
 * @returns {SpeciesParts}
 */
function buildSpecies(kind, variant) {
  const rng = makeRng(1100 + kind * 313 + variant * 1009);
  const w = new CardBuilder();
  const l = new CardBuilder();
  const h = TREE_TALL[kind] * [1, 0.93, 1.06, 0.97][variant];
  const lean = /** @type {V3} */ ([rng.range(-0.02, 0.02) * h, h, rng.range(-0.02, 0.02) * h]);
  const turn = rng.range(0, 6);

  if (kind === TREE.sugi || kind === TREE.spruce) {
    const sugi = kind === TREE.sugi;
    const bare = sugi ? [0.3, 0.38, 0.2, 0.12][variant] : [0.07, 0.1, 0.05, 0.14][variant];
    const r = sugi ? 0.36 : 0.27;
    const mid = /** @type {V3} */ ([lean[0] * 0.45, h * 0.45, lean[2] * 0.45]);
    tube(w, [0, 0, 0], mid, r, r * 0.66, 6, sugi ? 'barkSugi' : 'bark', sugi ? 0xb08468 : 0x8d7c6a, 0.7);
    tube(w, mid, lean, r * 0.66, 0.05, 4, sugi ? 'barkSugi' : 'bark', sugi ? 0xa07860 : 0x857565);
    const crown = needleCrown(l, rng, sugi
      ? { h, foot: h * bare, r: [2.7, 2.4, 3, 3.1][variant], whorls: 9, sprays: 5, droop: 0.75, full: 1.9, lean, colors: CEDARS }
      : { h, foot: h * bare, r: [3.4, 3, 3.7, 3.2][variant], whorls: 9, sprays: 5, droop: 0.5, full: 1.15, lean, colors: SPRUCES });
    return finish(w, l, crown);
  }

  if (kind === TREE.snag) {
    const m = /** @type {V3} */ ([lean[0], h * 0.5, lean[2]]);
    const top = /** @type {V3} */ ([lean[0] * 2.5, h, lean[2] * 2.5]);
    tube(w, [0, 0, 0], m, 0.33, 0.22, 6, 'bark', 0xa39a8c, 0.7);
    tube(w, m, top, 0.22, 0.06, 5, 'bark', 0xb0a798);
    for (let i = 0; i < 7; i++) {
      const f = 0.36 + i * 0.085;
      const a = turn + i * 2.4;
      const len = (1.1 - f) * rng.range(2.4, 3.6);
      const base = /** @type {V3} */ ([lean[0] * f * 2, h * f, lean[2] * f * 2]);
      const elbow = /** @type {V3} */ ([base[0] + Math.sin(a) * len, base[1] + len * 0.3, base[2] + Math.cos(a) * len]);
      tube(w, base, elbow, 0.09, 0.05, 3, 'bark', 0xa39a8c);
      tube(w, elbow, [elbow[0] + Math.sin(a + 0.6) * len * 0.5, elbow[1] + len * 0.55, elbow[2] + Math.cos(a + 0.6) * len * 0.5], 0.05, 0.015, 3, 'bark', 0xa39a8c);
    }
    return finish(w, l, null);
  }

  if (kind === TREE.shrub) {
    const crown = /** @type {Crown} */ ({ c: [0, h * 0.35, 0], r: 1.7, lo: -0.4, hi: h });
    if (variant < 2) {
      heart(l, rng, [0, h * 0.4, 0], [1.05, h * 0.45, 1.05], 4, 'mass', 0x8c9850, crown);
      for (const [x, y, z, r] of ringOf(rng, 3, h * 0.42, 0.7, 1.05, turn)) bough(l, rng, [x, Math.max(h * 0.4, y * 0.6 + h * 0.2), z], r, 0.8, 'broad', [0x8a944a, 0x7c8a48, 0x9a944c], crown, 1);
      return finish(w, l, crown);
    }
    const [u0, v0, u1, v1] = foliageUv(TILE_INDEX.fern);
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * Math.PI * 2;
      const [sn, cs] = [Math.sin(a), Math.cos(a)];
      _col.set(rng.pick([0x9aa850, 0x8a9a4a, 0xa89a4c]));
      const tip = h * rng.range(0.5, 0.75);
      for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
        const p = /** @type {V3} */ ([sn * sy * 1.15 + cs * sx * 0.95, sy ? tip : -0.05, cs * sy * 1.15 - sn * sx * 0.95]);
        l.vert(p, [p[0], 1.2, p[2]], sy ? 1 : 0.4, sx < 0 ? u0 : u1, sy ? v1 : v0);
      }
    }
    return finish(w, l, crown);
  }

  if (kind === TREE.bamboo) {
    const crown = /** @type {Crown} */ ({ c: [0, h * 0.62, 0], r: h * 0.42, lo: h * 0.12, hi: h });
    for (let i = 0; i < 11; i++) {
      const a = turn + i * 2.4;
      const d = 0.3 + 1.5 * Math.sqrt(i / 11);
      const [sn, cs] = [Math.sin(a), Math.cos(a)];
      const top = h * rng.range(0.78, 1) - 0.8;
      const bow = rng.range(0.7, 1.7);
      const mid = /** @type {V3} */ ([sn * (d + bow * 0.2), top * 0.62, cs * (d + bow * 0.2)]);
      const tip = /** @type {V3} */ ([sn * (d + bow), top, cs * (d + bow)]);
      const green = rng.pick([0xa9bd5c, 0x9cb256, 0xb9bd62]);
      tube(w, [sn * d, 0, cs * d], mid, 0.065, 0.05, 3, 'culm', green, 0.55);
      tube(w, mid, tip, 0.05, 0.012, 3, 'culm', green);
      if (i % 3 !== 1) bough(l, rng, [mid[0] * 1.25, top * rng.range(0.42, 0.66), mid[2] * 1.25], 1.45, 0.95, 'bamboo', [0x9cb04e, 0x8aa248], crown, 1);
      bough(l, rng, [sn * (d + bow * 0.72), top * 0.88, cs * (d + bow * 0.72)], 1.55, 0.95, 'bamboo', [0xa8ba56, 0x96ac4c, 0xb8b858], crown, 1);
    }
    return finish(w, l, crown);
  }

  if (kind === TREE.pine) {
    const side = turn;
    const at = (/** @type {number} */ y, /** @type {number} */ d) => /** @type {V3} */ ([Math.sin(side) * d, h * y, Math.cos(side) * d]);
    const bend = [0.9, 1.5, 0.5, -1.2][variant];
    const p1 = at(0.3, bend);
    const p2 = at(0.62, bend * 0.2);
    const p3 = at(0.9, bend * 0.9);
    tube(w, [0, 0, 0], p1, 0.34, 0.27, 6, 'barkPine', 0x9a8476, 0.7);
    tube(w, p1, p2, 0.27, 0.19, 5, 'barkPine', 0xa58c78);
    tube(w, p2, p3, 0.19, 0.08, 5, 'barkPine', 0xb09078);
    /** @type {[number, number, number, number][]} */
    const lobes = [];
    /** @type {V3[]} */
    const fork = [];
    /** @type {[number, number, V3][]} */
    const pads = [[0.47, 2.6, p1], [0.56, 2.7, p1], [0.67, 2.5, p2], [0.74, 2.3, p2], [0.82, 1.9, p2], [0.9, 1.5, p3], [0.95, 0.2, p3]];
    pads.forEach(([y, d, from], i) => {
      const a = side + 1 + i * 2.4;
      const c = /** @type {V3} */ ([from[0] + Math.sin(a) * d, h * y, from[2] + Math.cos(a) * d]);
      if (i < 5) tube(w, from, c, 0.13, 0.05, 4, 'barkPine', 0x9a8070);
      for (const [x, py, z, r] of ringOf(rng, 3, c[1] + 0.2, 1.15, 1.35, a)) {
        lobes.push([c[0] + x, py, c[2] + z, r]);
        fork.push(from);
      }
    });
    const crown = leafCrown(w, l, rng, { fork, lobes, flat: 0.62, tile: 'pine', colors: [0x7f9c58, 0x8faa62, 0x718c50], bark: 'barkPine', wood: 0x9a8070, limb: 0.1, heart: 0, limbs: 0 });
    return finish(w, l, crown);
  }

  if (kind === TREE.birch) {
    const knee = /** @type {V3} */ ([lean[0] * 1.5, h * 0.42, lean[2] * 1.5]);
    const top = /** @type {V3} */ ([lean[0], h * 0.9, lean[2]]);
    tube(w, [0, 0, 0], knee, 0.19, 0.13, 6, 'barkBirch', 0xe4ded0, 0.75);
    tube(w, knee, top, 0.13, 0.04, 5, 'barkBirch', 0xece6da);
    const lobes = [...ringOf(rng, 3, h * 0.42, 1.5, 1.35, turn), ...ringOf(rng, 3, h * 0.6, 1.45, 1.45, turn + 1), ...ringOf(rng, 2, h * 0.77, 0.85, 1.35, turn + 2), /** @type {[number, number, number, number]} */ ([lean[0], h * 0.91, lean[2], 1.1])];
    const crown = leafCrown(w, l, rng, { fork: [[knee[0], h * 0.34, knee[2]], [knee[0], h * 0.44, knee[2]]], lobes, flat: 1, tile: 'broad', colors: [0xc8b050, 0xb8a848, 0xd0b858], bark: 'barkBirch', wood: 0xd8d2c4, limb: 0.055, heart: 0.5, limbs: 5 });
    return finish(w, l, crown);
  }

  if (kind === STREET_SPECIES.zelkova || kind === STREET_SPECIES.ginkgo) {
    const zelkova = kind === STREET_SPECIES.zelkova;
    w.card(0, 0.03, 0, 1.2, 1.2, 0, -Math.PI / 2, 0, 'bark', 0x4a4640, [0, -1, 0], 1, 0, 1, { outward: false, darken: false });
    if (zelkova) {
      const fork = /** @type {V3} */ ([0, 3.4, 0]);
      tube(w, [0, 0, 0], fork, 0.25, 0.2, 7, 'bark', 0x9a8c7c, 0.75);
      const lobes = [...ringOf(rng, 5, h * 0.59, 1.5, 1.15, turn), ...ringOf(rng, 6, h * 0.7, 2.25, 1.3, turn + 0.4), ...ringOf(rng, 5, h * 0.82, 1.7, 1.35, turn), /** @type {[number, number, number, number]} */ ([0, h * 0.93, 0, 1.25])];
      const crown = leafCrown(w, l, rng, { fork: [fork], lobes, flat: 0.95, tile: 'zelkova', colors: [0xa0903f, 0x8f8c44, 0xb0883c], bark: 'bark', wood: 0x8f8070, limb: 0.12, heart: 0.6, limbs: 5 });
      return finish(w, l, crown);
    }
    tube(w, [0, 0, 0], [0, h * 0.5, 0], 0.23, 0.15, 6, 'bark', 0x9a8f80, 0.75);
    tube(w, [0, h * 0.5, 0], [0, h * 0.93, 0], 0.15, 0.04, 4, 'bark', 0xa0958a);
    const lobes = [...ringOf(rng, 4, h * 0.56, 1.35, 1.2, turn), ...ringOf(rng, 3, h * 0.66, 1.2, 1.3, turn + 0.7), ...ringOf(rng, 3, h * 0.8, 0.7, 1.1, turn), /** @type {[number, number, number, number]} */ ([0, h * 0.92, 0, 0.95])];
    const crown = leafCrown(w, l, rng, { fork: [[0, h * 0.38, 0], [0, h * 0.42, 0]], lobes, flat: 1, tile: 'ginkgo', colors: [0xf0c030, 0xe4b028, 0xd8a424], bark: 'bark', wood: 0x8f8476, limb: 0.07, heart: 0.58, limbs: 4 });
    return finish(w, l, crown);
  }

  const maple = kind === TREE.maple;
  const fork = /** @type {V3} */ ([lean[0] * 2, h * (maple ? 0.22 : 0.28), lean[2] * 2]);
  tube(w, [0, 0, 0], fork, maple ? 0.27 : 0.32, maple ? 0.2 : 0.24, 7, 'bark', maple ? 0x84766a : 0x948472, 0.7);
  const s = h / 12.5;
  /** @type {[number, number, number, number][]} */
  let lobes;
  if (maple) lobes = [...ringOf(rng, 7, h * 0.4, 3.1 * s, 1.5 * s, turn), ...ringOf(rng, 5, h * 0.58, 2.5 * s, 1.55 * s, turn + 0.5), ...ringOf(rng, 4, h * 0.74, 1.6 * s, 1.5 * s, turn + 1), ...ringOf(rng, 1, h * 0.88, 0.4 * s, 1.4 * s, turn)];
  else if (variant === 1) lobes = [...ringOf(rng, 5, h * 0.38, 2 * s, 1.45 * s, turn), ...ringOf(rng, 5, h * 0.55, 2.3 * s, 1.5 * s, turn + 0.8), ...ringOf(rng, 4, h * 0.71, 1.7 * s, 1.5 * s, turn), ...ringOf(rng, 2, h * 0.87, 0.8 * s, 1.4 * s, turn)];
  else lobes = [...ringOf(rng, 6, h * 0.44, 2.9 * s, 1.5 * s, turn), ...ringOf(rng, 6, h * 0.6, 3 * s, 1.55 * s, turn + 0.5), ...ringOf(rng, 4, h * 0.76, 1.9 * s, 1.6 * s, turn), ...ringOf(rng, 2, h * 0.88, 0.8 * s, 1.45 * s, turn)];
  const crown = leafCrown(w, l, rng, {
    fork: [fork], lobes, flat: maple ? 0.72 : 0.9, tile: maple ? 'maple' : 'broad',
    colors: maple ? [0xd8693a, 0xc85a34, 0xe07c40] : [0xb0a452, 0xa09a4e, 0xbca04e],
    bark: 'bark', wood: maple ? 0x7a6c60 : 0x8a7a68, limb: 0.13, heart: 0.62, limbs: 5,
  });
  return finish(w, l, crown);
}

/** @type {Map<number, SpeciesParts>} */
const partsCache = new Map();

/**
 * One shape of a species, built on first use: 0 to 8 as in TREE, then STREET_SPECIES.
 * @param {number} kind @param {number} [variant]
 * @returns {SpeciesParts}
 */
export function treeParts(kind, variant = 0) {
  const key = kind * TREE_VARIANTS + variant;
  let out = partsCache.get(key);
  if (!out) partsCache.set(key, (out = buildSpecies(kind, variant)));
  return out;
}

/** The size of a far card over the tree it shows: the picture keeps a margin in its tile. */
const FAR_WIDE = FAR_SIZE.tileW / (FAR_SIZE.tileW - FAR_SIZE.pad * 2);
const FAR_TALL = FAR_SIZE.tileH / (FAR_SIZE.tileH - FAR_SIZE.pad * 2);

/** Two crossed cards, a meter each way from the middle and a meter tall, showing the far atlas's first tile. */
export function farTreeGeometry() {
  const b = new CardBuilder();
  const u = FAR_SIZE.tileW / FAR_SIZE.w;
  const v = FAR_SIZE.tileH / FAR_SIZE.h;
  _col.setRGB(1, 1, 1);
  for (const across of [true, false]) {
    for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
      b.vert(across ? [sx, sy, 0] : [0, sy, sx], across ? [sx, sy * 1.9 - 1, 0] : [0, sy * 1.9 - 1, sx], 1, sx < 0 ? 0 : u, sy ? 0 : v);
    }
  }
  const g = b.geometry();
  g.deleteAttribute('color');
  return g;
}

/** @type {{ wood: THREE.Material, leaf: THREE.Material, stand: THREE.Material, tuft: THREE.Material, far: THREE.Material, farDepth: THREE.Material, farGeo: THREE.BufferGeometry } | null} */
let matCache = null;

/**
 * The shared materials: `wood` in plain vertex colors (planters, pots, hedge cores), `leaf` for everything cut from the leaf
 * atlas, lit by the headlights and lamps too, `stand` the same for the near trees, and `far` for the crosses, whose instances carry their tile in `aTile`.
 */
export function treeMaterials() {
  if (!matCache) {
    const specs = [];
    for (let k = 0; k < SPECIES_COUNT; k++) for (let v = 0; v < TREE_VARIANTS; v++) specs.push(treeParts(k, v));
    const far = psxLambert({ map: farTreeAtlas(specs), alphaTest: 0.42, side: THREE.DoubleSide, leaf: true });
    const patch = far.onBeforeCompile;
    far.onBeforeCompile = (shader, renderer) => {
      patch.call(far, shader, renderer);
      shader.uniforms.uRealTo = uRealTo;
      // A card is lit as the round crown it stands for: its normal leans toward the eye.
      shader.vertexShader = `attribute vec3 aTile;\nuniform float uRealTo;\nvarying float vReal;\n${shader.vertexShader}`
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += aTile.xy;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float away = distance(instanceMatrix[3].xz, cameraPosition.xz);
vReal = (uRealTo - away) / ${BLEND.toFixed(1)};
float share = 1.0 - ${(1 - THIN[2]).toFixed(3)} * clamp((away - ${THIN[0].toFixed(1)}) / ${(THIN[1] - THIN[0]).toFixed(1)}, 0.0, 1.0);
transformed *= clamp((share - aTile.z) / ${SHRINK.toFixed(2)} + 1.0, 0.0, 1.0);`)
        .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalize(normalize(transformedNormal) + vec3(0.0, 0.0, 0.8));');
      shader.fragmentShader = `varying float vReal;\n${SIEVE}${shader.fragmentShader}`.replace('void main() {', 'void main() {\nif (sieve() < vReal) discard;');
    };
    far.customProgramCacheKey = () => 'psx-leaf-far';
    const farDepth = new THREE.MeshDepthMaterial({ map: /** @type {any} */ (far).map, alphaTest: 0.42, side: THREE.DoubleSide });
    farDepth.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute vec3 aTile;\n${shader.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += aTile.xy;');
    };
    // One for what is instanced and one for the stand, or three.js would change its program back and forth.
    const leafy = () => psxLambert({ map: foliageAtlas(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, leaf: true, baked: true });
    const stand = leafy();
    const leaf = stand.onBeforeCompile;
    stand.onBeforeCompile = (shader, renderer) => {
      leaf.call(stand, shader, renderer);
      shader.uniforms.uRealTo = uRealTo;
      shader.vertexShader = `uniform float uRealTo;\nvarying float vReal;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvReal = (uRealTo - distance(batchingMatrix[3].xz, cameraPosition.xz)) / ${BLEND.toFixed(1)};`);
      shader.fragmentShader = `varying float vReal;\n${SIEVE}${shader.fragmentShader}`.replace('void main() {', 'void main() {\nif (sieve() >= vReal) discard;');
    };
    stand.customProgramCacheKey = () => 'psx-leaf-stand';
    // Grass goes into the ground before its patch is left out (`SMALL_DRAW` in build-greenery.js).
    const tuft = leafy();
    const blade = tuft.onBeforeCompile;
    tuft.onBeforeCompile = (shader, renderer) => {
      blade.call(tuft, shader, renderer);
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= clamp((90.0 - distance(instanceMatrix[3].xz, cameraPosition.xz)) / 25.0, 0.0, 1.0);');
    };
    tuft.customProgramCacheKey = () => 'psx-leaf-tuft';
    matCache = {
      wood: psxLambert({ vertexColors: true }),
      leaf: leafy(),
      stand,
      tuft,
      far,
      farDepth,
      farGeo: farTreeGeometry(),
    };
  }
  return matCache;
}

/**
 * Deterministic shape index picked purely from a tree's or plant's own numbers.
 * @param {{ x: number, z: number, hue?: number, yaw?: number }} t
 */
export function treeVariant(t) {
  const s = Math.sin(t.x * 12.9898 + t.z * 78.233 + (t.hue ?? t.yaw ?? 0) * 37.719) * 43758.5453;
  return Math.floor((s - Math.floor(s)) * TREE_VARIANTS);
}

/** The autumn by species: up to which `hue` a tree wears which tint; a spruce past 1 is a larch. @type {Partial<Record<number, [number, number, number, number][]>>} */
const AUTUMN = {
  [TREE.spruce]: [[1, 1, 1, 1], [1.45, 2.05, 1.16, 0.4], [1.8, 1.8, 1.2, 0.5], [2, 1.9, 0.9, 0.36]],
  [TREE.maple]: [[0.36, 1, 1, 1], [0.6, 0.86, 0.5, 0.62], [0.82, 1.15, 1.5, 0.8], [1, 0.72, 1.5, 0.9]],
  [TREE.broadleaf]: [[0.42, 0.66, 0.92, 0.8], [0.68, 0.9, 0.98, 0.72], [0.88, 1.2, 0.9, 0.55], [1, 1.1, 0.62, 0.5]],
  [TREE.birch]: [[0.6, 1, 1, 1], [1, 0.82, 1, 0.85]],
  [TREE.shrub]: [[0.6, 0.8, 0.95, 0.85], [1, 1.15, 0.92, 0.7]],
};

/**
 * Per-instance color: brightness from `tint`, and the autumn of the species that turn.
 * @param {number} kind @param {number} tint @param {number} hue 0 to 1 @param {THREE.Color} out
 */
export function treeTint(kind, tint, hue, out) {
  const row = AUTUMN[kind]?.find((r) => hue <= r[0]);
  return (row ? out.setRGB(row[1], row[2], row[3]) : out.setRGB(1, 1, 1)).multiplyScalar(tint);
}

/**
 * @typedef {THREE.LOD & {
 *   cx: number,
 *   cz: number,
 *   isNear: boolean,
 *   nearObj: THREE.Object3D | Planted | null,
 *   farObj: THREE.Object3D,
 *   setDistance: (dist: number, farthest?: number) => void,
 *   thin: (dist: number) => void,
 *   showInShadow: (wide: boolean) => void,
 * }} ChunkLOD
 */

/**
 * Creates a THREE.LOD of a chunk's full geometry and its far stand-in. Around `REAL_TO` both are there, and the trees' shaders share the
 * picture's pixels between them, tree by tree, so nothing jumps from one shape to the other; `TREE_DRAW` hides both. A `near` given as a function is
 * built the first time it is seen: most of the map's trees never are.
 * @param {number} cx @param {number} cz
 * @param {THREE.Object3D | (() => THREE.Object3D | Planted)} near @param {THREE.Object3D} farObj
 * @returns {ChunkLOD}
 */
export function createChunkLOD(cx, cz, near, farObj) {
  const lod = /** @type {ChunkLOD} */ (new THREE.LOD());
  lod.cx = cx;
  lod.cz = cz;
  lod.isNear = false;
  lod.nearObj = typeof near === 'function' ? null : near;
  lod.farObj = farObj;
  lod.frustumCulled = false;
  if (lod.nearObj) lod.add(/** @type {THREE.Object3D} */ (lod.nearObj));
  lod.add(farObj);
  lod.setDistance = (dist, farthest = dist) => {
    // Ten meters more before they go: a car that stands at the line would plant and fell a wood every frame.
    lod.isNear = dist < uRealTo.value + (lod.isNear ? 10 : 0);
    if (lod.isNear && !lod.nearObj) {
      lod.nearObj = /** @type {() => THREE.Object3D | Planted} */ (near)();
      if (!(lod.nearObj instanceof Planted)) lod.add(lod.nearObj);
    }
    if (lod.nearObj) lod.nearObj.visible = lod.isNear;
    lod.farObj.visible = dist < TREE_DRAW && farthest > uRealTo.value - BLEND;
    lod.thin(dist);
  };
  lod.thin = (dist) => {
    const far = /** @type {any} */ (farObj);
    if (far.geometry?.hasAttribute('aTile')) far.count = Math.ceil(far.instanceMatrix.count * Math.min(1, thinned(dist) + SHRINK));
  };
  lod.showInShadow = (wide) => {
    if (lod.nearObj && !(lod.nearObj instanceof Planted)) lod.nearObj.visible = !wide;
    lod.farObj.visible = wide;
  };
  lod.update = (camera) => {
    const p = camera.position;
    const half = TREE_CHUNK / 2;
    const [ax, az] = [Math.abs(lod.cx - p.x), Math.abs(lod.cz - p.z)];
    const dist = Math.hypot(Math.max(0, ax - half), Math.max(0, az - half));
    // Upright cards show nothing from above: the map screen's camera, looking down, keeps the real crowns farther out.
    const reach = mapReach(camera);
    uRealTo.value = reach ? ALL_REAL : camera.matrixWorld.elements[9] > 0.8 ? REAL_TO + DOWN_REACH : REAL_TO;
    if (reach) lod.setDistance(dist < reach ? 0 : ALL_REAL * 2);
    else lod.setDistance(dist, Math.hypot(ax + half, az + half));
  };
  lod.setDistance(REAL_TO + 1);
  return lod;
}

/**
 * How far from its middle the live map's camera sees, straight down, in meters, with a quarter more for the low ground at the edges; 0 for any other camera.
 * @param {any} camera
 */
export function mapReach(camera) {
  if (camera.matrixWorld.elements[9] < 0.99) return 0;
  return 1.25 * camera.position.y * Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(1, camera.aspect);
}

/**
 * Places everything under `group` once and for all. Thousands of still objects are otherwise walked every frame,
 * hidden ones too, which cost more than drawing the trees.
 * @param {THREE.Group} group
 */
export function freeze(group) {
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
}

/** @typedef {{ x: number, y: number, z: number, yaw: number, s: number, tall: number, kind: number, variant: number, r: number, g: number, b: number }} Standing a tree to draw; `tall` stretches its height over its size `s` */

/**
 * An instanced mesh of trees, its bounds taken from the chunk instead of from every instance.
 * @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {Standing[]} list
 * @param {THREE.Sphere} sphere @param {(t: Standing) => [number, number, number]} size width, height and foot of the geometry's unit
 */
function treeMesh(geo, mat, list, sphere, size) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const m = mesh.instanceMatrix.array;
  const c = new Float32Array(list.length * 3);
  list.forEach((t, i) => {
    const [wide, tall, foot] = size(t);
    const o = i * 16;
    m[o + 8] = Math.sin(t.yaw) * wide;
    m[o] = m[o + 10] = Math.cos(t.yaw) * wide;
    m[o + 2] = -m[o + 8];
    m[o + 5] = tall;
    m[o + 12] = t.x;
    m[o + 13] = t.y + foot;
    m[o + 14] = t.z;
    c[i * 3] = t.r;
    c[i * 3 + 1] = t.g;
    c[i * 3 + 2] = t.b;
  });
  mesh.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
  mesh.boundingSphere = sphere;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Every tree near the camera, whatever its shape, in one draw call. */
class Stand {
  /** @param {string} name @param {THREE.Material} mat */
  constructor(name, mat) {
    const shapes = Array.from({ length: SPECIES_COUNT * TREE_VARIANTS }, (_, k) => treeParts(Math.floor(k / TREE_VARIANTS), k % TREE_VARIANTS).geo);
    this.mesh = new THREE.BatchedMesh(1024, shapes.reduce((n, g) => n + g.getAttribute('position').count, 0), 0, mat);
    this.shapes = shapes.map((g) => this.mesh.addGeometry(g));
    this.mesh.name = `${name}-near`;
    this.balls = shapes.map((g) => (g.computeBoundingSphere(), /** @type {THREE.Sphere} */ (g.boundingSphere)));
    /** Each tree's bounding sphere by its id: x, y, z, radius (under 0: no tree). */
    this.at = new Float32Array(1024 * 4).fill(-1);
    this.mesh.onBeforeRender = (_r, _s, camera) => this.pick(camera);
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.count = 0;
    /** Places of felled trees, for the next ones: `BatchedMesh.addInstance` sorts its own list of them for every tree. @type {number[]} */
    this.free = [];
  }

  /** @param {Standing[]} list @returns {number[]} */
  plant(list) {
    while (this.count + list.length > this.mesh.maxInstanceCount) {
      this.mesh.setInstanceCount(this.mesh.maxInstanceCount * 2);
      const more = new Float32Array(this.mesh.maxInstanceCount * 4).fill(-1);
      more.set(this.at);
      this.at = more;
    }
    this.count += list.length;
    return list.map((t) => {
      const shape = this.shapes[t.kind * TREE_VARIANTS + t.variant];
      const id = this.free.pop() ?? this.mesh.addInstance(shape);
      this.mesh.setGeometryIdAt(id, shape);
      _m.makeRotationY(t.yaw).scale(_v.set(t.s, t.s * t.tall, t.s)).setPosition(t.x, t.y, t.z);
      this.mesh.setMatrixAt(id, _m);
      this.mesh.setColorAt(id, _col.setRGB(t.r, t.g, t.b));
      const ball = this.balls[t.kind * TREE_VARIANTS + t.variant];
      _v.copy(ball.center).applyMatrix4(_m);
      this.at.set([_v.x, _v.y, _v.z, ball.radius * t.s * Math.max(1, t.tall)], id * 4);
      return id;
    });
  }

  /** @param {number[]} ids */
  fell(ids) {
    for (const id of ids) {
      this.at[id * 4 + 3] = -1;
      this.free.push(id);
    }
    this.count -= ids.length;
  }

  /**
   * Lists the trees a camera sees for the draw call, as `BatchedMesh.onBeforeRender` does, but by the spheres kept here: that one works each of
   * them out anew from its matrix, 0.7 ms a frame over the three cameras.
   * @param {THREE.Camera} camera
   */
  pick(camera) {
    const mesh = /** @type {any} */ (this.mesh);
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const p = _frustum.planes.flatMap((k) => [k.normal.x, k.normal.y, k.normal.z, k.constant]);
    const { at } = this;
    // Past the line a tree is all cards, in the player's view; a light's camera looks from elsewhere.
    const reach = /** @type {any} */ (camera).isPerspectiveCamera ? uRealTo.value : Infinity;
    const eye = camera.position;
    const [starts, counts, order] = [mesh._multiDrawStarts, mesh._multiDrawCounts, mesh._indirectTexture.image.data];
    let n = 0;
    for (let id = 0, end = mesh._instanceInfo.length; id < end; id++) {
      const o = id * 4;
      const r = at[o + 3];
      if (r < 0) continue;
      let k = 0;
      while (k < 24 && p[k] * at[o] + p[k + 1] * at[o + 1] + p[k + 2] * at[o + 2] + p[k + 3] >= -r) k += 4;
      if (k < 24 || Math.abs(at[o] - eye.x) > reach + r || Math.abs(at[o + 2] - eye.z) > reach + r) continue;
      const geo = mesh._geometryInfo[mesh._instanceInfo[id].geometryIndex];
      starts[n] = geo.start;
      counts[n] = geo.count;
      order[n] = id;
      n++;
    }
    mesh._indirectTexture.needsUpdate = true;
    mesh._multiDrawCount = n;
    mesh._visibilityChanged = false;
  }
}

/** One chunk's trees in the stand: there while it is `visible`. */
class Planted {
  /** @param {Stand} stand @param {Standing[]} list */
  constructor(stand, list) {
    this.stand = stand;
    this.list = list;
    /** @type {number[] | null} */
    this.ids = null;
  }

  get visible() {
    return !!this.ids;
  }

  set visible(on) {
    if (on === this.visible) return;
    if (this.ids) this.stand.fell(this.ids);
    this.ids = on ? this.stand.plant(this.list) : null;
  }
}

/**
 * Draws standing trees in chunks: near, in the one stand; far, one mesh of crosses a chunk.
 * @param {string} name
 * @param {Standing[]} trees
 * @returns {{ group: THREE.Group, chunks: { mesh: ChunkLOD, x: number, z: number }[], stand: THREE.BatchedMesh }}
 */
export function buildTreeChunks(name, trees) {
  const mats = treeMaterials();
  /** @type {Map<number, Standing[]>} */
  const buckets = new Map();
  for (const t of trees) {
    const key = Math.floor(t.x / TREE_CHUNK) * 4096 + Math.floor(t.z / TREE_CHUNK);
    const list = buckets.get(key);
    if (list) list.push(t);
    else buckets.set(key, [t]);
  }
  const group = new THREE.Group();
  group.name = name;
  const stand = new Stand(name, mats.stand);
  group.add(stand.mesh);
  /** @type {{ mesh: ChunkLOD, x: number, z: number }[]} */
  const chunks = [];
  const deal = makeRng(31);
  for (const list of buckets.values()) {
    // In no order, so that a part of them stands evenly over the chunk (`THIN`).
    for (let i = list.length - 1; i > 0; i--) {
      const k = Math.floor(deal.next() * (i + 1));
      [list[i], list[k]] = [list[k], list[i]];
    }
    const x = (Math.floor(list[0].x / TREE_CHUNK) + 0.5) * TREE_CHUNK;
    const z = (Math.floor(list[0].z / TREE_CHUNK) + 0.5) * TREE_CHUNK;
    let lo = Infinity;
    let hi = -Infinity;
    for (const t of list) {
      lo = Math.min(lo, t.y);
      hi = Math.max(hi, t.y + 26);
    }
    const sphere = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2, z), Math.hypot(TREE_CHUNK * 0.71 + 5, (hi - lo) / 2));
    const tiles = new Float32Array(list.length * 3);
    list.forEach((t, i) => {
      const k = t.kind * TREE_VARIANTS + t.variant;
      tiles[i * 3] = ((k % FAR_SIZE.cols) * FAR_SIZE.tileW) / FAR_SIZE.w;
      tiles[i * 3 + 1] = (Math.floor(k / FAR_SIZE.cols) * FAR_SIZE.tileH) / FAR_SIZE.h;
      // Its turn to go as the wood thins out.
      tiles[i * 3 + 2] = i / list.length;
    });
    const farGeo = new THREE.BufferGeometry();
    for (const a of ['position', 'normal', 'uv']) farGeo.setAttribute(a, mats.farGeo.getAttribute(a));
    farGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles, 3));
    const far = treeMesh(farGeo, mats.far, list, sphere, (t) => {
      const { halfW, minY, maxY } = treeParts(t.kind, t.variant).bounds;
      const tall = (maxY - minY) * FAR_TALL * t.s * t.tall;
      return [halfW * FAR_WIDE * t.s, tall, minY * t.s * t.tall - (tall * FAR_SIZE.pad) / FAR_SIZE.tileH];
    });
    far.customDepthMaterial = mats.farDepth;
    far.name = `${name}-far`;
    const lod = createChunkLOD(x, z, () => new Planted(stand, list), far);
    lod.name = name;
    group.add(lod);
    chunks.push({ mesh: lod, x, z });
  }
  return { group, chunks, stand: stand.mesh };
}

/**
 * The forest.
 * @param {Tree[]} trees
 */
export function buildTrees(trees) {
  const rng = makeRng(9);
  const tint = new THREE.Color();
  const built = buildTreeChunks('trees', trees.map((t) => {
    const { r, g, b } = treeTint(t.kind, t.tint, t.hue, tint);
    return { x: t.x, y: t.y, z: t.z, yaw: rng.range(0, Math.PI * 2), s: t.s, tall: rng.range(0.94, 1.08), kind: t.kind, variant: treeVariant(t), r, g, b };
  }));
  freeze(built.group);
  return built;
}

export { TREE_COUNT };
