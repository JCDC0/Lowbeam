/**
 * Pedestrian stairs and town passages: pure placement, colliders, baked lights, breakable
 * clutter, and indexed mesh geometry for all eight regional styles. No three.js, no DOM.
 */

import { clamp } from '../core/mathx.js';
import { STEP_TREAD } from '../vehicles/surfaces.js';

/** Clear envelope every walk keeps free of solid obstacles (m). */
export const WALK_CLEAR = { width: 5.2, height: 4.4 };

/** Performance and geometry limits per walk and view. */
export const WALK_BUDGET = { tris: 25000, drawCalls: 6 };

/** Cell side (m) for batched walk meshes. */
export const WALK_CELL = 320;

/** Distance thresholds (m) for coarse LOD and culling. */
export const WALK_LOD = { coarse: 220, hide: 600, margin: 25 };

/**
 * Picks the LOD tier of a 320 m walk cell given center distance `dist` and bounding radius `rad`.
 * Capping the radius margin keeps multi-walk cells from stretching their near range past ~245 m.
 * @param {number} dist @param {number} rad
 * @returns {'near' | 'coarse' | 'hide'}
 */
export function walkCellLod(dist, rad) {
  const eff = Math.max(0, dist - Math.min(rad, WALK_LOD.margin));
  return eff <= WALK_LOD.coarse ? 'near' : eff <= WALK_LOD.hide ? 'coarse' : 'hide';
}

/** Step geometry parameters (m). */
export const WALK_STEP = {
  tread: STEP_TREAD,
  nose: 0.07,
  landingEvery: 14,
  maxSink: 0.09,
  /** Above this slope treads cant slightly so max ramp offset stays <= 0.0855 m (< 0.09 m). */
  maxFlatSlope: 0.19,
};

/** Shared cross-section dimensions (m). */
export const WALK_DIM = {
  deckHalf: 2.72,
  drainW: 0.2,
  stringW: 0.42,
  stringH: 0.38,
  stringFoot: 0.9,
  railH: 0.95,
  postEvery: 2.7,
  lampEvery: 14,
  tactileDepth: 0.6,
  dropCurb: 1.2,
};

/** Tile indices inside the 4x4 procedural 256x256 texture atlas (each tile is 64x64 px). */
export const ATLAS_TILES = {
  granite: 0,
  gravel: 1,
  basalt: 2,
  concrete: 3,
  herringbone: 4,
  timber: 5,
  bamboo: 6,
  drain: 7,
  tactile: 8,
  pedSign: 9,
  plaque: 10,
  glass: 11,
  snowPole: 12,
  metal: 13,
  fabric: 14,
  foliage: 15,
};

/**
 * Regional visual styles for walks.
 * @type {Record<string, {
 *   id: string, tile: number, stringTile: number,
 *   tread: number, nose: number, riser: number, landing: number,
 *   string: number, rail: number, lamp: [number, number, number],
 * }>}
 */
export const WALK_STYLES = {
  ishidan: {
    id: 'ishidan', tile: ATLAS_TILES.granite, stringTile: ATLAS_TILES.granite,
    tread: 0x9b9e9c, nose: 0xc8cbc6, riser: 0x7a7e7b, landing: 0x626664,
    string: 0x868a87, rail: 0x6d747a, lamp: [2.8, 2.0, 1.05],
  },
  alpine: {
    id: 'alpine', tile: ATLAS_TILES.gravel, stringTile: ATLAS_TILES.timber,
    tread: 0x9e9584, nose: 0x785636, riser: 0x66482c, landing: 0x7a7366,
    string: 0x6e4e30, rail: 0xb8b2a6, lamp: [2.6, 1.95, 1.15],
  },
  ryumon: {
    id: 'ryumon', tile: ATLAS_TILES.granite, stringTile: ATLAS_TILES.granite,
    tread: 0x6e7074, nose: 0xa49c90, riser: 0x56585d, landing: 0x4b4c52,
    string: 0x605c58, rail: 0xb8221e, lamp: [3.2, 1.15, 0.72],
  },
  hanbit: {
    id: 'hanbit', tile: ATLAS_TILES.granite, stringTile: ATLAS_TILES.concrete,
    tread: 0x6e727c, nose: 0xbac0ca, riser: 0xd83294, landing: 0x4c505a,
    string: 0x747882, rail: 0x56606e, lamp: [2.6, 1.85, 2.5],
  },
  hanamachi: {
    id: 'hanamachi', tile: ATLAS_TILES.basalt, stringTile: ATLAS_TILES.basalt,
    tread: 0x4e5056, nose: 0x7a7d84, riser: 0x3b3d42, landing: 0x34363c,
    string: 0x46484e, rail: 0x8d8254, lamp: [3.0, 1.95, 0.9],
  },
  tala: {
    id: 'tala', tile: ATLAS_TILES.concrete, stringTile: ATLAS_TILES.concrete,
    tread: 0x9c968b, nose: 0xc2bcb0, riser: 0x807a70, landing: 0x736d64,
    string: 0x8d867b, rail: 0x64686c, lamp: [2.8, 2.05, 1.1],
  },
  shiosai: {
    id: 'shiosai', tile: ATLAS_TILES.concrete, stringTile: ATLAS_TILES.concrete,
    tread: 0xe6e8e4, nose: 0xf6f8f5, riser: 0x2a6fb8, landing: 0xc4ccd4,
    string: 0xe0e4e2, rail: 0xd4c298, lamp: [2.7, 2.15, 1.3],
  },
  machi: {
    id: 'machi', tile: ATLAS_TILES.herringbone, stringTile: ATLAS_TILES.granite,
    tread: 0x9e674d, nose: 0xc9b49c, riser: 0x7c503c, landing: 0x5a4c46,
    string: 0x7d7e80, rail: 0x464c54, lamp: [2.8, 2.15, 1.3],
  },
};

export const WALK_STYLE_LIST = /** @type {const} */ ([
  'ishidan', 'alpine', 'ryumon', 'hanbit', 'hanamachi', 'tala', 'shiosai', 'machi',
]);

/**
 * @typedef {{ s: number, x: number, y: number, z: number, tx: number, tz: number }} WalkSample
 * @typedef {{
 *   s0: number, s1: number,
 *   trim0: number, trim1: number,
 *   mouth0: boolean, mouth1: boolean,
 *   apron0: number, apron1: number,
 * }} WalkSpan
 * @typedef {{
 *   id: string, style: string, kind: 'steps' | 'lane', place: string,
 *   length: number, mid: { x: number, y: number, z: number },
 *   cellKey: string, samples: WalkSample[], spans: WalkSpan[],
 *   toriiAt: number | null, toriiDir: number,
 *   canopySpan: [number, number] | null,
 *   lamps: { s: number, side: number, x: number, y: number, z: number, tx: number, tz: number }[],
 * }} WalkDesc
 * @typedef {{ pos: Float32Array, nrm: Float32Array, col: Float32Array, uv: Float32Array, idx: Uint32Array, tris: number }} PureMeshLayer
 * @typedef {{
 *   solid: PureMeshLayer, glow: PureMeshLayer,
 *   bounds: { min: [number, number, number], max: [number, number, number] },
 *   tris: number,
 * }} WalkMeshData
 */

/** @param {number} hex @returns {[number, number, number]} */
function hexRgb(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/** Smoothly interpolates two hex colors in RGB. @param {number} a @param {number} b @param {number} t @returns {[number, number, number]} */
function lerpHexRgb(a, b, t) {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  const u = clamp(t, 0, 1);
  return [
    ca[0] + (cb[0] - ca[0]) * u,
    ca[1] + (cb[1] - ca[1]) * u,
    ca[2] + (cb[2] - ca[2]) * u,
  ];
}

/** Maps local UV `[0..1]` into tile `tile` of the 4x4 atlas with a 2 px safety gutter. @param {number} tile @param {number} u @param {number} v */
function atlasUv(tile, u, v) {
  const col = tile & 3;
  const row = (tile >> 2) & 3;
  const pad = 2 / 256;
  const size = 0.25 - pad * 2;
  return [
    col * 0.25 + pad + clamp(u, 0, 1) * size,
    1 - (row * 0.25 + pad + (1 - clamp(v, 0, 1)) * size),
  ];
}

/** Indexed pure-JS triangle accumulator with strict outward face normals. */
class PureBuf {
  constructor() {
    /** @type {number[]} */ this.pos = [];
    /** @type {number[]} */ this.nrm = [];
    /** @type {number[]} */ this.col = [];
    /** @type {number[]} */ this.uv = [];
    /** @type {number[]} */ this.idx = [];
  }

  /**
   * Adds one outward-wound triangle `(a, b, c)`.
   * @param {[number, number, number]} a @param {[number, number, number]} b @param {[number, number, number]} c
   * @param {[number, number, number]} rgb
   * @param {number} tile @param {[number, number]} uva @param {[number, number]} uvb @param {[number, number]} uvc
   */
  tri(a, b, c, rgb, tile, uva, uvb, uvc) {
    const e1x = b[0] - a[0];
    const e1y = b[1] - a[1];
    const e1z = b[2] - a[2];
    const e2x = c[0] - a[0];
    const e2y = c[1] - a[1];
    const e2z = c[2] - a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) return;
    nx /= len;
    ny /= len;
    nz /= len;
    const base = this.pos.length / 3;
    const ta = atlasUv(tile, uva[0], uva[1]);
    const tb = atlasUv(tile, uvb[0], uvb[1]);
    const tc = atlasUv(tile, uvc[0], uvc[1]);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
    this.uv.push(ta[0], ta[1], tb[0], tb[1], tc[0], tc[1]);
    this.idx.push(base, base + 1, base + 2);
  }

  /**
   * Adds one outward-wound quad `(a, b, c, d)` split into `(a, b, c)` and `(a, c, d)`.
   * @param {[number, number, number]} a @param {[number, number, number]} b
   * @param {[number, number, number]} c @param {[number, number, number]} d
   * @param {[number, number, number]} rgb @param {number} tile
   * @param {[number, number, number, number]} [uvRect]
   */
  quad(a, b, c, d, rgb, tile, uvRect = [0, 0, 1, 1]) {
    const e1x = b[0] - a[0];
    const e1y = b[1] - a[1];
    const e1z = b[2] - a[2];
    const e2x = c[0] - a[0];
    const e2y = c[1] - a[1];
    const e2z = c[2] - a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) return;
    nx /= len;
    ny /= len;
    nz /= len;
    const base = this.pos.length / 3;
    const [u0, v0, u1, v1] = uvRect;
    const t0 = atlasUv(tile, u0, v0);
    const t1 = atlasUv(tile, u1, v0);
    const t2 = atlasUv(tile, u1, v1);
    const t3 = atlasUv(tile, u0, v1);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    this.nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
    this.uv.push(t0[0], t0[1], t1[0], t1[1], t2[0], t2[1], t3[0], t3[1]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * Adds an outward-wound oriented box in right-handed frame `(L, U, F)` where `F x L = +U`.
   * @param {[number, number, number]} c center
   * @param {[number, number, number]} L unit left
   * @param {[number, number, number]} U unit up
   * @param {[number, number, number]} F unit forward
   * @param {number} hL @param {number} hU @param {number} hF
   * @param {[number, number, number]} rgb @param {number} tile
   * @param {{ top?: boolean, bottom?: boolean, front?: boolean, back?: boolean, left?: boolean, right?: boolean, topTile?: number, frontTile?: number }} [opts]
   */
  obox(c, L, U, F, hL, hU, hF, rgb, tile, opts = {}) {
    const pt = (/** @type {number} */ sL, /** @type {number} */ sU, /** @type {number} */ sF) => /** @type {[number, number, number]} */ ([
      c[0] + L[0] * (sL * hL) + U[0] * (sU * hU) + F[0] * (sF * hF),
      c[1] + L[1] * (sL * hL) + U[1] * (sU * hU) + F[1] * (sF * hF),
      c[2] + L[2] * (sL * hL) + U[2] * (sU * hU) + F[2] * (sF * hF),
    ]);
    const p000 = pt(-1, -1, -1);
    const p100 = pt(1, -1, -1);
    const p010 = pt(-1, 1, -1);
    const p110 = pt(1, 1, -1);
    const p001 = pt(-1, -1, 1);
    const p101 = pt(1, -1, 1);
    const p011 = pt(-1, 1, 1);
    const p111 = pt(1, 1, 1);
    if (opts.top !== false) this.quad(p010, p011, p111, p110, rgb, opts.topTile ?? tile);
    if (opts.bottom === true) this.quad(p000, p100, p101, p001, rgb, tile);
    if (opts.front !== false) this.quad(p001, p101, p111, p011, rgb, opts.frontTile ?? tile);
    if (opts.back !== false) this.quad(p100, p000, p010, p110, rgb, tile);
    if (opts.left !== false) this.quad(p101, p100, p110, p111, rgb, tile);
    if (opts.right !== false) this.quad(p000, p001, p011, p010, rgb, tile);
  }

  /**
   * Adds an outward-wound tapered cylinder from `a` to `b`.
   * @param {[number, number, number]} a @param {[number, number, number]} b
   * @param {number} rA @param {number} rB @param {number} sides
   * @param {[number, number, number]} rgb @param {number} tile @param {boolean} [caps]
   */
  tube(a, b, rA, rB, sides, rgb, tile, caps = false) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    const ax = dx / len;
    const ay = dy / len;
    const az = dz / len;
    const refX = Math.abs(ay) < 0.9 ? 0 : 1;
    const refY = Math.abs(ay) < 0.9 ? 1 : 0;
    const refZ = 0;
    let r1x = refY * az - refZ * ay;
    let r1y = refZ * ax - refX * az;
    let r1z = refX * ay - refY * ax;
    const r1l = Math.hypot(r1x, r1y, r1z) || 1;
    r1x /= r1l;
    r1y /= r1l;
    r1z /= r1l;
    const r2x = ay * r1z - az * r1y;
    const r2y = az * r1x - ax * r1z;
    const r2z = ax * r1y - ay * r1x;
    /** @type {[number, number, number][]} */ const ringA = [];
    /** @type {[number, number, number][]} */ const ringB = [];
    for (let i = 0; i < sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const ox = cs * r1x + sn * r2x;
      const oy = cs * r1y + sn * r2y;
      const oz = cs * r1z + sn * r2z;
      ringA.push([a[0] + ox * rA, a[1] + oy * rA, a[2] + oz * rA]);
      ringB.push([b[0] + ox * rB, b[1] + oy * rB, b[2] + oz * rB]);
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.quad(ringA[i], ringA[j], ringB[j], ringB[i], rgb, tile, [i / sides, 0, (i + 1) / sides, 1]);
      if (caps) {
        this.tri(b, ringB[i], ringB[j], rgb, tile, [0.5, 0.5], [0, 0], [1, 0]);
        this.tri(a, ringA[j], ringA[i], rgb, tile, [0.5, 0.5], [1, 0], [0, 0]);
      }
    }
  }

  /** @returns {PureMeshLayer} */
  finish() {
    return {
      pos: new Float32Array(this.pos),
      nrm: new Float32Array(this.nrm),
      col: new Float32Array(this.col),
      uv: new Float32Array(this.uv),
      idx: new Uint32Array(this.idx),
      tris: this.idx.length / 3,
    };
  }
}

/**
 * Samples a walk's cached polyline at arc length `s`.
 * @param {WalkSample[]} samples @param {number} s
 * @returns {WalkSample}
 */
export function sampleWalk(samples, s) {
  const n = samples.length;
  if (n === 0) return { s: 0, x: 0, y: 0, z: 0, tx: 0, tz: 1 };
  if (s <= samples[0].s) return samples[0];
  if (s >= samples[n - 1].s) return samples[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const ds = b.s - a.s;
  const t = ds > 1e-6 ? (s - a.s) / ds : 0;
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tl = Math.hypot(tx, tz) || 1;
  return {
    s,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: tx / tl,
    tz: tz / tl,
  };
}

/** World point offset laterally by `d` (+left) and vertically by `dy` from walk sample `q`. @param {WalkSample} q @param {number} d @param {number} [dy] @returns {[number, number, number]} */
function atWalk(q, d, dy = 0) {
  return [q.x + q.tz * d, q.y + dy, q.z - q.tx * d];
}

/** Cell key for `WALK_CELL` batching. @param {number} x @param {number} z */
export function walkCellKey(x, z) {
  return `${Math.floor(x / WALK_CELL)},${Math.floor(z / WALK_CELL)}`;
}

/**
 * Finds all interior crossed vehicle roads on a walk and splits `[cut0, cut1]` into clean walkable
 * spans whose stone decks fill any sidewalk gaps while strings/rails stop clear of crossed streets.
 * @param {import('./roads.js').Road} road @param {import('./ground.js').Ground} ground
 * @returns {WalkSpan[]}
 */
function computeSpans(road, ground) {
  const len = road.path.length;
  const cut0 = road.cut[0] > 0 ? road.cut[0] : 0;
  const cut1 = road.cut[1] < len ? road.cut[1] : len;
  const onto0 = road.onto[0] >= 0 ? ground.roads.roads[road.onto[0]] : null;
  const onto1 = road.onto[1] >= 0 ? ground.roads.roads[road.onto[1]] : null;
  const w0 = onto0?.walk || 0;
  const w1 = onto1?.walk || 0;

  /** @type {{ a: number, b: number, walkA: number, walkB: number }[]} */
  const gaps = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  // Use road network spatial query to find only vehicle roads actually crossed by this walk.
  /** @type {Set<import('./roads.js').Road>} */
  const crossedRoads = new Set();
  const hit = /** @type {import('./roads.js').RoadHit} */ ({ road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 });
  for (let s = cut0 + 2; s <= cut1 - 2; s += 2) {
    road.path.sample(s, q);
    if (ground.roads.query(q.x, q.z, hit, 1.0, road.priority) && hit.road !== road && !hit.road.walkKind && hit.road !== onto0 && hit.road !== onto1) {
      crossedRoads.add(hit.road);
    }
  }
  for (const other of crossedRoads) {
    let inGap = false;
    let gStart = 0;
    let gEnd = 0;
    for (let s = cut0 + 2; s <= cut1 - 2; s += 1) {
      road.path.sample(s, q);
      const h = other.path.nearest(q.x, q.z);
      const d = Math.hypot(q.x - h.x, q.z - h.z);
      const oh = other.heightAt(h.s);
      const rh = road.heightAt(s);
      if (d <= other.hwAt(h.s) + 0.35 && Math.abs(oh - rh) < 2.5) {
        if (!inGap) {
          inGap = true;
          gStart = s;
        }
        gEnd = s;
      } else if (inGap) {
        gaps.push({ a: Math.max(cut0, gStart - 0.5), b: Math.min(cut1, gEnd + 0.5), walkA: other.walk || 0, walkB: other.walk || 0 });
        inGap = false;
      }
    }
    if (inGap) gaps.push({ a: Math.max(cut0, gStart - 0.5), b: Math.min(cut1, gEnd + 0.5), walkA: other.walk || 0, walkB: other.walk || 0 });
  }
  gaps.sort((u, v) => u.a - v.a);
  /** @type {{ a: number, b: number, walkA: number, walkB: number }[]} */
  const merged = [];
  for (const g of gaps) {
    const prev = merged[merged.length - 1];
    if (prev && g.a <= prev.b + 2) {
      prev.b = Math.max(prev.b, g.b);
      prev.walkB = Math.max(prev.walkB, g.walkB);
    } else {
      merged.push(g);
    }
  }

  const sideOut = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW;
  /** True when both string outer edges at arc length `s` are clear of every higher-priority vehicle road. */
  const clearSides = (/** @type {number} */ s) => {
    road.path.sample(s, q);
    const ry = road.heightAt(s);
    for (const side of [1, -1]) {
      const sx = q.x + q.tz * side * sideOut;
      const sz = q.z - q.tx * side * sideOut;
      if (ground.roads.query(sx, sz, hit, 1.0, road.priority) && hit.road !== road && !hit.road.walkKind && Math.abs(hit.h - ry) < 2.5 && hit.edge < 0.8) {
        return false;
      }
    }
    return true;
  };
  const makeSpan = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ walkA, /** @type {number} */ walkB) => {
    const padA = walkA > 0 ? walkA + 4 : 4;
    const padB = walkB > 0 ? walkB + 4 : 4;
    const mid = (a + b) * 0.5;
    let trim0 = Math.min(mid - 0.5, a + padA);
    while (trim0 < mid - 0.5 && !clearSides(trim0)) trim0 += 0.5;
    let trim1 = Math.max(trim0 + 1, b - padB);
    while (trim1 > trim0 + 1 && !clearSides(trim1)) trim1 -= 0.5;
    return {
      s0: a, s1: b,
      trim0, trim1,
      mouth0: true, mouth1: true,
      apron0: walkA, apron1: walkB,
    };
  };

  /** @type {WalkSpan[]} */
  const spans = [];
  let cursor = cut0;
  let curWalk = w0;
  for (const g of merged) {
    if (g.a - cursor >= 6) spans.push(makeSpan(cursor, g.a, curWalk, g.walkA));
    cursor = g.b;
    curWalk = g.walkB;
  }
  if (cut1 - cursor >= 6) spans.push(makeSpan(cursor, cut1, curWalk, w1));
  if (!spans.length && cut1 - cut0 >= 2) {
    spans.push({
      s0: cut0, s1: cut1,
      trim0: cut0 + 0.4, trim1: Math.max(cut0 + 1, cut1 - 0.4),
      mouth0: true, mouth1: true,
      apron0: w0, apron1: w1,
    });
  }
  return spans;
}

/**
 * Places every walk on the map: descriptors, solid colliders, baked warm lights, and breakable
 * clutter (`bollard`, `planter`, `bench`, `aboard`).
 * @param {import('./ground.js').Ground} ground
 */
export function placeWalks(ground) {
  /** @type {WalkDesc[]} */ const walks = [];
  /** @type {Map<string, WalkDesc[]>} */ const cells = new Map();
  /** @type {import('./scatter.js').Box[]} */ const boxes = [];
  /** @type {import('./scatter.js').BakeLight[]} */ const lights = [];
  /** @type {import('./clutter.js').ClutterPlace[]} */ const clutter = [];

  let ishidanCount = 0;
  let machiCount = 0;
  const q = { x: 0, z: 0, tx: 0, tz: 1 };

  for (const road of ground.roads.roads) {
    if (!road.walkKind) continue;
    const style = road.def.walkStyle && WALK_STYLES[road.def.walkStyle] ? road.def.walkStyle : 'ishidan';
    const pal = WALK_STYLES[style];
    const len = road.path.length;
    /** @type {WalkSample[]} */
    const samples = [];
    const step = 1.0;
    for (let s = 0; s < len; s += step) {
      road.path.sample(s, q);
      samples.push({ s, x: q.x, y: road.heightAt(s), z: q.z, tx: q.tx, tz: q.tz });
    }
    road.path.sample(len, q);
    samples.push({ s: len, x: q.x, y: road.heightAt(len), z: q.z, tx: q.tx, tz: q.tz });

    const spans = computeSpans(road, ground);
    const midQ = sampleWalk(samples, len * 0.5);
    const cellKey = walkCellKey(midQ.x, midQ.z);

    let toriiAt = null;
    let toriiDir = 1;
    if (style === 'ishidan') {
      if (ishidanCount % 2 === 0 && spans.length) {
        const yStart = sampleWalk(samples, spans[0].trim0).y;
        const lastSp = spans[spans.length - 1];
        const yEnd = sampleWalk(samples, lastSp.trim1).y;
        if (yStart >= yEnd) {
          toriiAt = Math.min(spans[0].trim1 - 1, spans[0].trim0 + 1.8);
          toriiDir = 1;
        } else {
          toriiAt = Math.max(lastSp.trim0 + 1, lastSp.trim1 - 1.8);
          toriiDir = -1;
        }
      }
      ishidanCount++;
    }

    /** @type {[number, number] | null} */
    let canopySpan = null;
    if (style === 'machi') {
      if (machiCount % 3 === 0 && spans.length) {
        const sp = spans[0];
        const c0 = sp.trim0 + 0.8;
        const c1 = Math.min(sp.trim1 - 0.8, c0 + 12);
        if (c1 - c0 >= 6) canopySpan = [c0, c1];
      }
      machiCount++;
    }

    /** @type {WalkDesc['lamps']} */
    const lamps = [];
    const stringCenter = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW * 0.5;
    const wallTop = style === 'hanamachi' ? WALK_DIM.stringH + 1.15 : WALK_DIM.stringH + WALK_DIM.railH;

    let lampIdx = 0;
    let aboardPlaced = 0;
    for (const sp of spans) {
      const spanLen = sp.trim1 - sp.trim0;
      const segs = Math.max(1, Math.ceil(spanLen / 2.5));
      const ds = spanLen / segs;
      for (let i = 0; i < segs; i++) {
        const sA = sp.trim0 + i * ds;
        const sB = sp.trim0 + (i + 1) * ds;
        const sM = (sA + sB) * 0.5;
        const pA = sampleWalk(samples, sA);
        const pB = sampleWalk(samples, sB);
        const pM = sampleWalk(samples, sM);
        const yMin = Math.min(pA.y, pB.y, pM.y);
        const yMax = Math.max(pA.y, pB.y, pM.y);
        for (const side of [1, -1]) {
          const ax = pA.x + pA.tz * side * stringCenter;
          const az = pA.z - pA.tx * side * stringCenter;
          const bx = pB.x + pB.tz * side * stringCenter;
          const bz = pB.z - pB.tx * side * stringCenter;
          const segL = Math.hypot(bx - ax, bz - az);
          if (segL < 0.2) continue;
          const mx = (ax + bx) * 0.5;
          const mz = (az + bz) * 0.5;
          if (ground.roads.carriageway(ax, az, 0.3, pA.y, road) || ground.roads.carriageway(bx, bz, 0.3, pB.y, road) || ground.roads.carriageway(mx, mz, 0.3, pM.y, road)) continue;
          boxes.push({
            x: mx,
            z: mz,
            hx: WALK_DIM.stringW * 0.5,
            hz: segL * 0.5 + 0.08,
            yaw: Math.atan2(bx - ax, bz - az),
            y0: yMin - 0.5,
            y1: yMax + wallTop,
          });
        }
      }

      // Warm lamps every 14 m on alternate sides.
      const firstLamp = sp.trim0 + Math.min(4.5, spanLen * 0.35);
      for (let s = firstLamp; s <= sp.trim1 - 2.5; s += WALK_DIM.lampEvery) {
        const side = lampIdx % 2 === 0 ? 1 : -1;
        lampIdx++;
        const lp = sampleWalk(samples, s);
        const lx = lp.x + lp.tz * side * (stringCenter + 0.04);
        const lz = lp.z - lp.tx * side * (stringCenter + 0.04);
        const lampH = style === 'ishidan' ? 2.15 : style === 'hanamachi' ? 1.15 : style === 'ryumon' || style === 'hanbit' ? 4.35 : 3.2;
        lamps.push({ s, side, x: lx, y: lp.y, z: lz, tx: lp.tx, tz: lp.tz });
        const lightX = style === 'ryumon' || style === 'hanbit' ? lp.x : lp.x + lp.tz * side * (WALK_DIM.deckHalf - 0.2);
        const lightZ = style === 'ryumon' || style === 'hanbit' ? lp.z : lp.z - lp.tx * side * (WALK_DIM.deckHalf - 0.2);
        lights.push({ x: lightX, y: lp.y + lampH, z: lightZ, c: [...pal.lamp], range: 15, spot: 0 });
      }

      // Mouth rubber bollards (1 m high, breakable clutter within 0.6 m of 2.9 m edge).
      for (const [mAt, dir] of [[sp.trim0 + 0.9, 1], [sp.trim1 - 0.9, -1]]) {
        if (mAt <= sp.trim0 + 0.2 || mAt >= sp.trim1 - 0.2) continue;
        const mq = sampleWalk(samples, mAt);
        const yaw = Math.atan2(mq.tx * dir, mq.tz * dir);
        for (const side of [1, -1]) {
          const bOff = 2.46;
          clutter.push({
            kind: 'bollard',
            x: mq.x + mq.tz * side * bOff,
            y: mq.y,
            z: mq.z - mq.tx * side * bOff,
            yaw,
          });
        }
      }

      // Machi breakable street furniture (planters, benches, two A-boards) within 0.6 m of edge.
      if (style === 'machi' && spanLen >= 10) {
        for (let s = sp.trim0 + 3.8, k = 0; s <= sp.trim1 - 3.8; s += 9.5, k++) {
          const mq = sampleWalk(samples, s);
          const side = k % 2 === 0 ? 1 : -1;
          const kind = aboardPlaced < 2 && (k === 0 || s + 9.5 > sp.trim1 - 3.8)
            ? 'aboard'
            : k % 3 === 1
              ? 'bench'
              : 'planter';
          if (kind === 'aboard') aboardPlaced++;
          const off = kind === 'bench' ? 2.54 : 2.5;
          const faceIn = Math.atan2(-mq.tz * side, mq.tx * side);
          clutter.push({
            kind,
            x: mq.x + mq.tz * side * off,
            y: mq.y,
            z: mq.z - mq.tx * side * off,
            yaw: kind === 'aboard' ? Math.atan2(mq.tx, mq.tz) : faceIn,
          });
        }
      }
    }

    if (toriiAt !== null) {
      const tq = sampleWalk(samples, toriiAt);
      const tYaw = Math.atan2(tq.tx, tq.tz);
      const colOff = 3.16;
      for (const side of [1, -1]) {
        boxes.push({
          x: tq.x + tq.tz * side * colOff,
          z: tq.z - tq.tx * side * colOff,
          hx: 0.26,
          hz: 0.26,
          yaw: tYaw,
          y0: tq.y - 0.5,
          y1: tq.y + 5.8,
        });
      }
    }

    /** @type {WalkDesc} */
    const desc = {
      id: road.id,
      style,
      kind: road.walkKind,
      place: road.def.walkPlace || 'pass',
      length: len,
      mid: { x: midQ.x, y: midQ.y, z: midQ.z },
      cellKey,
      samples,
      spans,
      toriiAt,
      toriiDir,
      canopySpan,
      lamps,
    };
    walks.push(desc);
    let list = cells.get(cellKey);
    if (!list) cells.set(cellKey, (list = []));
    list.push(desc);
  }

  return { walks, cells, boxes, lights, clutter };
}

/**
 * Computes the continuous magenta-to-cyan stripe picture color for a `hanbit` riser or mural band.
 * @param {number} uFrac 0..1 progress along flight @param {number} sideFrac 0..1 across width
 * @returns {[number, number, number]}
 */
function hanbitMuralRgb(uFrac, sideFrac) {
  const wave = Math.sin(uFrac * Math.PI * 5 + sideFrac * Math.PI * 2) * 0.14;
  const t = clamp(uFrac + wave, 0, 1);
  const c0 = t < 0.5
    ? lerpHexRgb(0xe8248e, 0x7c3ae8, t * 2)
    : lerpHexRgb(0x7c3ae8, 0x16d6f0, (t - 0.5) * 2);
  const stripe = Math.floor((uFrac * 24 + sideFrac * 3) % 2) === 0 ? 1.0 : 0.84;
  return [c0[0] * stripe, c0[1] * stripe, c0[2] * stripe];
}

/**
 * Emits a carved Japanese stone lantern (`ishidoro`) at `base` on top of the stone string.
 * @param {PureBuf} solid @param {PureBuf} glow @param {[number, number, number]} base
 * @param {[number, number, number]} L @param {[number, number, number]} F
 */
function emitStoneLantern(solid, glow, base, L, F) {
  const U = /** @type {[number, number, number]} */ ([0, 1, 0]);
  const stone = hexRgb(0x90948e);
  const dark = hexRgb(0x6e726d);
  const warm = hexRgb(0xffd288);
  const up = (/** @type {number} */ y) => /** @type {[number, number, number]} */ ([base[0], base[1] + y, base[2]]);
  solid.obox(up(0.11), L, U, F, 0.24, 0.11, 0.24, dark, ATLAS_TILES.granite);
  solid.tube(up(0.22), up(1.06), 0.13, 0.11, 6, stone, ATLAS_TILES.granite, true);
  solid.obox(up(1.14), L, U, F, 0.24, 0.08, 0.24, stone, ATLAS_TILES.granite, { bottom: true });
  glow.obox(up(1.38), L, U, F, 0.14, 0.16, 0.14, warm, ATLAS_TILES.fabric, { bottom: true });
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const cx = base[0] + L[0] * sx * 0.16 + F[0] * sz * 0.16;
    const cz = base[2] + L[2] * sx * 0.16 + F[2] * sz * 0.16;
    solid.obox([cx, base[1] + 1.38, cz], L, U, F, 0.032, 0.16, 0.032, dark, ATLAS_TILES.granite);
  }
  solid.obox(up(1.62), L, U, F, 0.34, 0.08, 0.34, stone, ATLAS_TILES.granite, { bottom: true });
  solid.obox(up(1.74), L, U, F, 0.21, 0.06, 0.21, dark, ATLAS_TILES.granite);
  solid.tube(up(1.8), up(1.96), 0.075, 0.015, 6, stone, ATLAS_TILES.granite, true);
}

/**
 * Emits a vermilion Myojin torii gate: >= 5.6 m clear width, >= 5.0 m clear height.
 * @param {PureBuf} solid @param {WalkSample} q @param {number} dir @param {boolean} coarse
 */
function emitTorii(solid, q, dir, coarse) {
  const U = /** @type {[number, number, number]} */ ([0, 1, 0]);
  const F = /** @type {[number, number, number]} */ ([q.tx * dir, 0, q.tz * dir]);
  const L = /** @type {[number, number, number]} */ ([q.tz * dir, 0, -q.tx * dir]);
  const red = hexRgb(0xc82b1e);
  const brightRed = hexRgb(0xdc3424);
  const black = hexRgb(0x202226);
  const gold = hexRgb(0xc99c3c);
  const colOff = 3.16;
  const colR0 = 0.26;
  const colR1 = 0.23;
  const nukiY = 5.18;
  const kasagiY = 5.95;
  const sides = coarse ? 6 : 10;

  for (const side of [1, -1]) {
    const cx = q.x + L[0] * side * colOff;
    const cz = q.z + L[2] * side * colOff;
    solid.tube([cx, q.y - 0.5, cz], [cx, q.y + 0.55, cz], colR0 + 0.06, colR0 + 0.02, sides, black, ATLAS_TILES.granite, true);
    solid.tube([cx, q.y + 0.52, cz], [cx, q.y + kasagiY - 0.1, cz], colR0, colR1, sides, red, ATLAS_TILES.timber, true);
    if (!coarse) {
      solid.obox([cx, q.y + nukiY, cz], L, U, F, 0.34, 0.17, 0.15, black, ATLAS_TILES.metal, { bottom: true });
    }
  }
  // Nuki lower tie beam (bottom at 5.02 m >= 5.0 m clear height).
  solid.obox([q.x, q.y + nukiY, q.z], L, U, F, colOff + 0.95, 0.16, 0.12, red, ATLAS_TILES.timber, { bottom: true });
  // Shimaki (red under-lintel) + curved Kasagi (dark cap).
  solid.obox([q.x, q.y + kasagiY - 0.06, q.z], L, U, F, colOff + 1.05, 0.15, 0.2, brightRed, ATLAS_TILES.timber, { bottom: true });
  solid.obox([q.x, q.y + kasagiY + 0.15, q.z], L, U, F, colOff + 1.18, 0.11, 0.26, black, ATLAS_TILES.granite, { bottom: true });
  if (!coarse) {
    // Upturned sori eaves at both ends of the kasagi.
    for (const side of [1, -1]) {
      const tipX = q.x + L[0] * side * (colOff + 1.32);
      const tipZ = q.z + L[2] * side * (colOff + 1.32);
      const upTip = /** @type {[number, number, number]} */ ([-0.22 * L[0] * side, 0.975, -0.22 * L[2] * side]);
      const sideL = /** @type {[number, number, number]} */ ([0.975 * L[0], 0.22 * side, 0.975 * L[2]]);
      solid.obox([tipX, q.y + kasagiY + 0.06, tipZ], sideL, upTip, F, 0.42, 0.13, 0.2, brightRed, ATLAS_TILES.timber, { bottom: true });
      solid.obox([tipX, q.y + kasagiY + 0.26, tipZ], sideL, upTip, F, 0.46, 0.09, 0.26, black, ATLAS_TILES.granite, { bottom: true });
    }
    // Central strut and framed shrine plaque (gaku).
    solid.obox([q.x, q.y + (nukiY + kasagiY) * 0.5, q.z], L, U, F, 0.12, (kasagiY - nukiY) * 0.5, 0.12, red, ATLAS_TILES.timber);
    solid.obox([q.x, q.y + (nukiY + kasagiY) * 0.52, q.z], L, U, F, 0.34, 0.34, 0.16, gold, ATLAS_TILES.metal, { bottom: true, frontTile: ATLAS_TILES.plaque });
    solid.obox([q.x + F[0] * 0.02, q.y + (nukiY + kasagiY) * 0.52, q.z + F[2] * 0.02], L, U, F, 0.26, 0.28, 0.16, black, ATLAS_TILES.plaque);
  }
}

/**
 * Emits a Japanese blue pedestrian-only road sign at a mouth outside the clear way.
 * @param {PureBuf} solid @param {WalkSample} q @param {number} dir
 */
function emitPedSign(solid, q, dir) {
  const U = /** @type {[number, number, number]} */ ([0, 1, 0]);
  const F = /** @type {[number, number, number]} */ ([q.tx * dir, 0, q.tz * dir]);
  const L = /** @type {[number, number, number]} */ ([q.tz * dir, 0, -q.tx * dir]);
  const off = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW * 0.5;
  const px = q.x - L[0] * off;
  const pz = q.z - L[2] * off;
  const postCol = hexRgb(0xbec4ca);
  const backCol = hexRgb(0x6e747c);
  const faceCol = hexRgb(0x4a4a4a);
  solid.tube([px, q.y + WALK_DIM.stringH, pz], [px, q.y + 2.55, pz], 0.035, 0.032, 6, postCol, ATLAS_TILES.metal, true);
  solid.obox([px, q.y + 2.35, pz], L, U, F, 0.31, 0.31, 0.022, backCol, ATLAS_TILES.metal, { bottom: true });
  // Outward-facing blue pedestrian plate (`-F` faces the street outside the mouth).
  const fx = px - F[0] * 0.026;
  const fz = pz - F[2] * 0.026;
  const r = 0.29;
  const p0 = /** @type {[number, number, number]} */ ([fx + L[0] * r, q.y + 2.35 - r, fz + L[2] * r]);
  const p1 = /** @type {[number, number, number]} */ ([fx - L[0] * r, q.y + 2.35 - r, fz - L[2] * r]);
  const p2 = /** @type {[number, number, number]} */ ([fx - L[0] * r, q.y + 2.35 + r, fz - L[2] * r]);
  const p3 = /** @type {[number, number, number]} */ ([fx + L[0] * r, q.y + 2.35 + r, fz + L[2] * r]);
  // The lamp at the mouth stands right beside it: a full white face would drown its picture.
  solid.quad(p0, p1, p2, p3, faceCol, ATLAS_TILES.pedSign);
}

/**
 * Emits a standard warm street-walk lamp pole or style-specific fixture at `lamp`.
 * @param {PureBuf} solid @param {PureBuf} glow @param {WalkDesc['lamps'][number]} lp @param {string} style
 */
function emitWalkLamp(solid, glow, lp, style) {
  const U = /** @type {[number, number, number]} */ ([0, 1, 0]);
  const F = /** @type {[number, number, number]} */ ([lp.tx, 0, lp.tz]);
  const L = /** @type {[number, number, number]} */ ([lp.tz, 0, -lp.tx]);
  const base = /** @type {[number, number, number]} */ ([lp.x, lp.y + WALK_DIM.stringH, lp.z]);
  if (style === 'ishidan') {
    emitStoneLantern(solid, glow, base, L, F);
    return;
  }
  if (style === 'hanamachi') {
    // Low timber andon foot lantern resting on the string edge.
    const wood = hexRgb(0x3a281c);
    const paper = hexRgb(0xffd48e);
    solid.obox([base[0], base[1] + 0.08, base[2]], L, U, F, 0.2, 0.08, 0.2, wood, ATLAS_TILES.timber);
    glow.obox([base[0], base[1] + 0.42, base[2]], L, U, F, 0.14, 0.26, 0.14, paper, ATLAS_TILES.fabric);
    solid.obox([base[0], base[1] + 0.72, base[2]], L, U, F, 0.24, 0.05, 0.24, wood, ATLAS_TILES.timber, { bottom: true });
    return;
  }
  if (style === 'ryumon' || style === 'hanbit') return;
  const poleCol = hexRgb(style === 'shiosai' ? 0xe6eae8 : 0x3b4048);
  const glowCol = hexRgb(0xffe0a6);
  const topY = base[1] + 2.75;
  solid.tube(base, [base[0], topY, base[2]], 0.055, 0.038, 6, poleCol, ATLAS_TILES.metal, true);
  // Post-top pedestrian lantern stays centered on the string outside the 5.2 m clear way.
  solid.obox([base[0], topY + 0.03, base[2]], L, U, F, 0.13, 0.03, 0.13, poleCol, ATLAS_TILES.metal, { bottom: true });
  glow.obox([base[0], topY + 0.16, base[2]], L, U, F, 0.11, 0.11, 0.11, glowCol, ATLAS_TILES.fabric, { bottom: true });
  solid.obox([base[0], topY + 0.3, base[2]], L, U, F, 0.16, 0.04, 0.16, poleCol, ATLAS_TILES.metal, { bottom: true });
}

/**
 * Emits overhead span decorations (ryumon red lanterns, hanbit string lights, tala bunting)
 * strictly >= 4.4 m clear above the walk ramp.
 * @param {PureBuf} solid @param {PureBuf} glow @param {WalkSample} q @param {string} style
 */
function emitOverheadSpan(solid, glow, q, style) {
  const U = /** @type {[number, number, number]} */ ([0, 1, 0]);
  const F = /** @type {[number, number, number]} */ ([q.tx, 0, q.tz]);
  const L = /** @type {[number, number, number]} */ ([q.tz, 0, -q.tx]);
  const postOff = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW * 0.5;
  const hCable = style === 'ryumon' ? 5.14 : style === 'tala' ? 5.06 : 4.98;
  const postCol = hexRgb(style === 'ryumon' ? 0xa01e1a : style === 'tala' ? 0x585c60 : 0x3b404c);
  const wireCol = hexRgb(0x282c32);

  for (const side of [1, -1]) {
    const px = q.x + L[0] * side * postOff;
    const pz = q.z + L[2] * side * postOff;
    solid.tube([px, q.y + WALK_DIM.stringH, pz], [px, q.y + hCable + 0.15, pz], 0.045, 0.035, 6, postCol, ATLAS_TILES.metal, true);
  }

  const segs = 6;
  const sagMax = 0.16;
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs;
    const u1 = (i + 1) / segs;
    const d0 = (u0 * 2 - 1) * postOff;
    const d1 = (u1 * 2 - 1) * postOff;
    const y0 = q.y + hCable - Math.sin(u0 * Math.PI) * sagMax;
    const y1 = q.y + hCable - Math.sin(u1 * Math.PI) * sagMax;
    solid.tube([q.x + L[0] * d0, y0, q.z + L[2] * d0], [q.x + L[0] * d1, y1, q.z + L[2] * d1], 0.012, 0.012, 4, wireCol, ATLAS_TILES.metal, false);
  }

  if (style === 'ryumon') {
    const capCol = hexRgb(0x1c1816);
    const lanternCol = hexRgb(0xf22e22);
    const count = 7;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const d = (u * 2 - 1) * (postOff - 0.35);
      const yTop = q.y + hCable - Math.sin(u * Math.PI) * sagMax;
      const lx = q.x + L[0] * d;
      const lz = q.z + L[2] * d;
      solid.obox([lx, yTop - 0.02, lz], L, U, F, 0.07, 0.02, 0.07, capCol, ATLAS_TILES.metal);
      glow.tube([lx, yTop - 0.32, lz], [lx, yTop - 0.04, lz], 0.11, 0.11, 6, lanternCol, ATLAS_TILES.fabric, true);
      solid.obox([lx, yTop - 0.34, lz], L, U, F, 0.065, 0.02, 0.065, capCol, ATLAS_TILES.metal, { bottom: true });
    }
  } else if (style === 'hanbit') {
    const count = 9;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const d = (u * 2 - 1) * (postOff - 0.3);
      const yTop = q.y + hCable - Math.sin(u * Math.PI) * sagMax;
      const bulb = lerpHexRgb(0xff42a4, 0x30e4ff, u);
      const lx = q.x + L[0] * d;
      const lz = q.z + L[2] * d;
      glow.obox([lx, yTop - 0.11, lz], L, U, F, 0.055, 0.07, 0.055, bulb, ATLAS_TILES.fabric, { bottom: true });
    }
  } else if (style === 'tala') {
    const colors = [0xd83228, 0xf0b828, 0x2aa898, 0xf2e4c8, 0xe86430];
    const count = 9;
    for (let i = 0; i < count; i++) {
      const u0 = (i + 0.1) / count;
      const u1 = (i + 0.9) / count;
      const um = (u0 + u1) * 0.5;
      const d0 = (u0 * 2 - 1) * (postOff - 0.2);
      const d1 = (u1 * 2 - 1) * (postOff - 0.2);
      const dm = (d0 + d1) * 0.5;
      const y0 = q.y + hCable - Math.sin(u0 * Math.PI) * sagMax;
      const y1 = q.y + hCable - Math.sin(u1 * Math.PI) * sagMax;
      const ym = q.y + hCable - Math.sin(um * Math.PI) * sagMax - 0.26;
      const p0 = /** @type {[number, number, number]} */ ([q.x + L[0] * d0, y0, q.z + L[2] * d0]);
      const p1 = /** @type {[number, number, number]} */ ([q.x + L[0] * d1, y1, q.z + L[2] * d1]);
      const tip = /** @type {[number, number, number]} */ ([q.x + L[0] * dm, ym, q.z + L[2] * dm]);
      const rgb = hexRgb(colors[i % colors.length]);
      solid.tri(p0, p1, tip, rgb, ATLAS_TILES.fabric, [0, 1], [1, 1], [0.5, 0]);
      solid.tri(p1, p0, tip, rgb, ATLAS_TILES.fabric, [1, 1], [0, 1], [0.5, 0]);
    }
  }
}

/**
 * Emits a terracotta potted plant sitting on top of the stone string (tala style).
 * @param {PureBuf} solid @param {WalkSample} q @param {number} side
 */
function emitStringPot(solid, q, side) {
  const off = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW * 0.5;
  const cx = q.x + q.tz * side * off;
  const cz = q.z - q.tx * side * off;
  const y0 = q.y + WALK_DIM.stringH;
  const clay = hexRgb(0xb85a34);
  const rim = hexRgb(0x9e4826);
  const leaf = hexRgb(0x3a6e32);
  const leafHi = hexRgb(0x4c883e);
  solid.tube([cx, y0, cz], [cx, y0 + 0.26, cz], 0.11, 0.15, 6, clay, ATLAS_TILES.concrete, true);
  solid.tube([cx, y0 + 0.24, cz], [cx, y0 + 0.3, cz], 0.16, 0.16, 6, rim, ATLAS_TILES.concrete, true);
  solid.tube([cx, y0 + 0.3, cz], [cx, y0 + 0.58, cz], 0.17, 0.08, 6, leaf, ATLAS_TILES.foliage, true);
  solid.tube([cx + q.tx * 0.06, y0 + 0.38, cz + q.tz * 0.06], [cx + q.tx * 0.09, y0 + 0.64, cz + q.tz * 0.09], 0.11, 0.03, 5, leafHi, ATLAS_TILES.foliage, true);
}

/**
 * Emits a wall-side bicycle hoop rack mounted along the outer string edge (machi style).
 * @param {PureBuf} solid @param {WalkSample} q @param {number} side
 */
function emitBikeRack(solid, q, side) {
  const off = WALK_DIM.deckHalf + WALK_DIM.drainW + 0.06;
  const metal = hexRgb(0x525a64);
  const cx = q.x + q.tz * side * off;
  const cz = q.z - q.tx * side * off;
  const y0 = q.y + WALK_DIM.stringH;
  for (const along of [-0.55, 0, 0.55]) {
    const px = cx + q.tx * along;
    const pz = cz + q.tz * along;
    const outX = px + q.tz * side * 0.26;
    const outZ = pz - q.tx * side * 0.26;
    solid.tube([px, y0, pz], [px, y0 + 0.58, pz], 0.022, 0.022, 5, metal, ATLAS_TILES.metal, false);
    solid.tube([outX, y0, outZ], [outX, y0 + 0.58, outZ], 0.022, 0.022, 5, metal, ATLAS_TILES.metal, false);
    solid.tube([px, y0 + 0.58, pz], [outX, y0 + 0.58, outZ], 0.022, 0.022, 5, metal, ATLAS_TILES.metal, false);
  }
}

/**
 * Emits a steel-and-glass entrance canopy (>= 4.5 m clear height) over `canopySpan` (machi style).
 * @param {PureBuf} solid @param {WalkSample[]} samples @param {[number, number]} span @param {boolean} coarse
 */
function emitGlassCanopy(solid, samples, span, coarse) {
  const [c0, c1] = span;
  const clearH = 4.65;
  const archRise = 0.55;
  const postOff = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW * 0.5;
  const steel = hexRgb(0x3a424c);
  const glass = hexRgb(0xa8d4e0);
  const bays = coarse ? 2 : Math.max(2, Math.round((c1 - c0) / 3.0));
  const ds = (c1 - c0) / bays;
  const U = /** @type {[number, number, number]} */ ([0, 1, 0]);

  for (let i = 0; i <= bays; i++) {
    const s = c0 + i * ds;
    const q = sampleWalk(samples, s);
    const L = /** @type {[number, number, number]} */ ([q.tz, 0, -q.tx]);
    const F = /** @type {[number, number, number]} */ ([q.tx, 0, q.tz]);
    for (const side of [1, -1]) {
      const px = q.x + L[0] * side * postOff;
      const pz = q.z + L[2] * side * postOff;
      solid.tube([px, q.y + WALK_DIM.stringH, pz], [px, q.y + clearH, pz], 0.065, 0.055, coarse ? 4 : 6, steel, ATLAS_TILES.metal, true);
    }
    // Arched steel rib across the canopy.
    const ribPts = 4;
    for (let k = 0; k < ribPts; k++) {
      const u0 = k / ribPts;
      const u1 = (k + 1) / ribPts;
      const d0 = (u0 * 2 - 1) * postOff;
      const d1 = (u1 * 2 - 1) * postOff;
      const y0 = q.y + clearH + Math.sin(u0 * Math.PI) * archRise;
      const y1 = q.y + clearH + Math.sin(u1 * Math.PI) * archRise;
      solid.tube([q.x + L[0] * d0, y0, q.z + L[2] * d0], [q.x + L[0] * d1, y1, q.z + L[2] * d1], 0.05, 0.05, 4, steel, ATLAS_TILES.metal, false);
    }
    if (i < bays) {
      const qNext = sampleWalk(samples, s + ds);
      const LN = /** @type {[number, number, number]} */ ([qNext.tz, 0, -qNext.tx]);
      for (const side of [1, -1]) {
        solid.tube(
          [q.x + L[0] * side * postOff, q.y + clearH, q.z + L[2] * side * postOff],
          [qNext.x + LN[0] * side * postOff, qNext.y + clearH, qNext.z + LN[2] * side * postOff],
          0.05, 0.05, 4, steel, ATLAS_TILES.metal, false,
        );
      }
      // Glass roof panels (top and underside visible).
      const panels = coarse ? 2 : 4;
      for (let k = 0; k < panels; k++) {
        const u0 = k / panels;
        const u1 = (k + 1) / panels;
        const d0 = (u0 * 2 - 1) * postOff;
        const d1 = (u1 * 2 - 1) * postOff;
        const r0 = Math.sin(u0 * Math.PI) * archRise + 0.04;
        const r1 = Math.sin(u1 * Math.PI) * archRise + 0.04;
        const a0 = /** @type {[number, number, number]} */ ([q.x + L[0] * d0, q.y + clearH + r0, q.z + L[2] * d0]);
        const a1 = /** @type {[number, number, number]} */ ([q.x + L[0] * d1, q.y + clearH + r1, q.z + L[2] * d1]);
        const b0 = /** @type {[number, number, number]} */ ([qNext.x + LN[0] * d0, qNext.y + clearH + r0, qNext.z + LN[2] * d0]);
        const b1 = /** @type {[number, number, number]} */ ([qNext.x + LN[0] * d1, qNext.y + clearH + r1, qNext.z + LN[2] * d1]);
        solid.quad(a0, b0, b1, a1, glass, ATLAS_TILES.glass);
        solid.quad(a0, a1, b1, b0, glass, ATLAS_TILES.glass);
      }
    }
    void F;
    void U;
  }
}

/**
 * Builds pure indexed mesh geometry (`solid` and `glow`), bounds, and exact triangle count for one
 * walk at `'near'` or `'coarse'` detail. All triangles are wound outward.
 * @param {WalkDesc} walk @param {'near' | 'coarse'} [detail]
 * @returns {WalkMeshData}
 */
export function buildWalkMeshData(walk, detail = 'near') {
  const solid = new PureBuf();
  const glow = new PureBuf();
  const pal = WALK_STYLES[walk.style] || WALK_STYLES.ishidan;
  const coarse = detail === 'coarse';

  const deckH = WALK_DIM.deckHalf;
  const drainOut = deckH + WALK_DIM.drainW;
  const stringOut = drainOut + WALK_DIM.stringW;
  const stringMid = (drainOut + stringOut) * 0.5;
  const strH = WALK_DIM.stringH;
  const strFoot = WALK_DIM.stringFoot;

  const treadRgb = hexRgb(pal.tread);
  const noseRgb = hexRgb(pal.nose);
  const riserRgb = hexRgb(pal.riser);
  const landingRgb = hexRgb(pal.landing);
  const stringRgb = hexRgb(pal.string);
  const railRgb = hexRgb(pal.rail);
  const drainRgb = hexRgb(0x4b5056);
  const tactileRgb = hexRgb(0xf0c41e);
  const snowWhite = hexRgb(0xeeeef0);
  const snowRed = hexRgb(0xd82820);

  /** Emits a smooth stone/paver strip between `s0` and `s1` across `[-w, +w]`. */
  const emitRibbon = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ w, /** @type {number} */ segStep, /** @type {[number, number, number]} */ rgb, /** @type {number} */ tile, /** @type {number} */ yOff = 0.02) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / segStep));
    const ds = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const q0 = sampleWalk(walk.samples, s0 + i * ds);
      const q1 = sampleWalk(walk.samples, s0 + (i + 1) * ds);
      const p00 = atWalk(q0, -w, yOff);
      const p10 = atWalk(q1, -w, yOff);
      const p11 = atWalk(q1, w, yOff);
      const p01 = atWalk(q0, w, yOff);
      solid.quad(p00, p10, p11, p01, rgb, tile);
    }
  };

  /** Total length across all trim spans for continuous hanbit mural progress. */
  const totalTrimLen = Math.max(1, walk.spans.reduce((acc, sp) => acc + Math.max(0, sp.trim1 - sp.trim0), 0));
  let trimSoFar = 0;

  for (const sp of walk.spans) {
    // Dropped-curb aprons through meeting road sidewalks (`[s0..trim0]` and `[trim1..s1]`).
    if (sp.trim0 - sp.s0 > 0.05) emitRibbon(sp.s0, sp.trim0, drainOut, 1.5, treadRgb, pal.tile, 0.02);
    if (sp.s1 - sp.trim1 > 0.05) emitRibbon(sp.trim1, sp.s1, drainOut, 1.5, treadRgb, pal.tile, 0.02);

    // Tactile yellow strips at both ends of the span (0.6 m deep over full deck width).
    const tacD = Math.min(WALK_DIM.tactileDepth, (sp.trim1 - sp.trim0) * 0.2);
    if (!coarse && tacD > 0.1) {
      emitRibbon(sp.trim0, sp.trim0 + tacD, deckH, tacD, tactileRgb, ATLAS_TILES.tactile, 0.032);
      emitRibbon(sp.trim1 - tacD, sp.trim1, deckH, tacD, tactileRgb, ATLAS_TILES.tactile, 0.032);
    }

    const core0 = sp.trim0 + tacD;
    const core1 = sp.trim1 - tacD;
    if (core1 <= core0 + 0.1) continue;

    // Deck surface: steps or paved lane.
    if (coarse || walk.kind !== 'steps') {
      if (!coarse && walk.style === 'hanbit') {
        const bands = Math.max(1, Math.round((core1 - core0) / WALK_STEP.tread));
        const ds = (core1 - core0) / bands;
        for (let i = 0; i < bands; i++) {
          const sa = core0 + i * ds;
          const sb = core0 + (i + 1) * ds;
          const uFrac = clamp((trimSoFar + (sa - sp.trim0)) / totalTrimLen, 0, 1);
          const q0 = sampleWalk(walk.samples, sa);
          const q1 = sampleWalk(walk.samples, sb);
          for (let col = 0; col < 2; col++) {
            const dA = -deckH + col * deckH;
            const dB = dA + deckH;
            const rgb = i % 2 === 0 ? hanbitMuralRgb(uFrac, (col + 0.5) * 0.5) : treadRgb;
            solid.quad(atWalk(q0, dA, 0.02), atWalk(q1, dA, 0.02), atWalk(q1, dB, 0.02), atWalk(q0, dB, 0.02), rgb, pal.tile);
          }
        }
      } else if (!coarse && walk.style === 'shiosai') {
        // White paving with coastal blue border bands.
        emitRibbon(core0, core1, deckH - 0.28, 2.0, treadRgb, pal.tile, 0.02);
        const segs = Math.max(1, Math.ceil((core1 - core0) / 2.0));
        const ds = (core1 - core0) / segs;
        for (let i = 0; i < segs; i++) {
          const q0 = sampleWalk(walk.samples, core0 + i * ds);
          const q1 = sampleWalk(walk.samples, core0 + (i + 1) * ds);
          solid.quad(atWalk(q0, deckH - 0.28, 0.025), atWalk(q1, deckH - 0.28, 0.025), atWalk(q1, deckH, 0.025), atWalk(q0, deckH, 0.025), riserRgb, pal.tile);
          solid.quad(atWalk(q0, -deckH, 0.025), atWalk(q1, -deckH, 0.025), atWalk(q1, -(deckH - 0.28), 0.025), atWalk(q0, -(deckH - 0.28), 0.025), riserRgb, pal.tile);
        }
      } else {
        emitRibbon(core0, core1, deckH, coarse ? 6.0 : 2.0, treadRgb, pal.tile, 0.02);
      }
    } else {
      // Exact 0.9 m treads centered on the smooth ramp (max ramp delta <= 0.0855 m < 0.09 m).
      const count = Math.max(1, Math.round((core1 - core0) / WALK_STEP.tread));
      const ds = (core1 - core0) / count;
      const noseW = Math.min(WALK_STEP.nose, ds * 0.2);
      for (let k = 0; k < count; k++) {
        const sA = core0 + k * ds;
        const sB = core0 + (k + 1) * ds;
        const sM = (sA + sB) * 0.5;
        const qA = sampleWalk(walk.samples, sA);
        const qB = sampleWalk(walk.samples, sB);
        const qM = sampleWalk(walk.samples, sM);
        const dh = qB.y - qA.y;
        const slope = Math.abs(dh) / Math.max(0.05, ds);
        const isLanding = k % WALK_STEP.landingEvery === WALK_STEP.landingEvery - 1;
        const baseRgb = isLanding ? landingRgb : treadRgb;
        if (slope < 0.015) {
          solid.quad(atWalk(qA, -deckH, 0.02), atWalk(qB, -deckH, 0.02), atWalk(qB, deckH, 0.02), atWalk(qA, deckH, 0.02), baseRgb, pal.tile);
          continue;
        }
        // Keep tread midpoint on ramp h(sM), cant lightly above maxFlatSlope so |y_tread - h_ramp| <= 0.085 m.
        const cant = Math.sign(dh) * Math.max(0, slope - WALK_STEP.maxFlatSlope);
        const halfDy = cant * ds * 0.5;
        const yA = clamp(qM.y - halfDy, qA.y - 0.085, qA.y + 0.085);
        const yB = clamp(qM.y + halfDy, qB.y - 0.085, qB.y + 0.085);
        const yUnderA = Math.min(qA.y, yA) - 0.14;
        const yUnderB = Math.min(qB.y, yB) - 0.14;
        const downhillAtA = dh > 0;
        const uFrac = clamp((trimSoFar + (sM - sp.trim0)) / totalTrimLen, 0, 1);

        if (downhillAtA) {
          // Step rises from A -> B; riser drop sits at A, nose strip sits along [sA, sA + noseW].
          const qN = sampleWalk(walk.samples, sA + noseW);
          const yN = yA + cant * noseW;
          const noseTile = walk.style === 'alpine' ? ATLAS_TILES.timber : pal.tile;
          solid.quad([qA.x - qA.tz * deckH, yA, qA.z + qA.tx * deckH], [qN.x - qN.tz * deckH, yN, qN.z + qN.tx * deckH], [qN.x + qN.tz * deckH, yN, qN.z - qN.tx * deckH], [qA.x + qA.tz * deckH, yA, qA.z - qA.tx * deckH], noseRgb, noseTile);
          solid.quad([qN.x - qN.tz * deckH, yN, qN.z + qN.tx * deckH], [qB.x - qB.tz * deckH, yB, qB.z + qB.tx * deckH], [qB.x + qB.tz * deckH, yB, qB.z - qB.tx * deckH], [qN.x + qN.tz * deckH, yN, qN.z - qN.tx * deckH], baseRgb, pal.tile);
          // Outward-facing riser at sA facing -F (from +L to -L across bottom -> top).
          if (walk.style === 'hanbit') {
            for (let c = 0; c < 3; c++) {
              const d0 = -deckH + (c / 3) * deckH * 2;
              const d1 = -deckH + ((c + 1) / 3) * deckH * 2;
              const rgb = hanbitMuralRgb(uFrac, (c + 0.5) / 3);
              solid.quad([qA.x + qA.tz * d1, yUnderA, qA.z - qA.tx * d1], [qA.x + qA.tz * d0, yUnderA, qA.z - qA.tx * d0], [qA.x + qA.tz * d0, yA, qA.z - qA.tx * d0], [qA.x + qA.tz * d1, yA, qA.z - qA.tx * d1], rgb, ATLAS_TILES.concrete);
            }
          } else {
            const rTile = walk.style === 'alpine' ? ATLAS_TILES.timber : pal.tile;
            solid.quad([qA.x + qA.tz * deckH, yUnderA, qA.z - qA.tx * deckH], [qA.x - qA.tz * deckH, yUnderA, qA.z + qA.tx * deckH], [qA.x - qA.tz * deckH, yA, qA.z + qA.tx * deckH], [qA.x + qA.tz * deckH, yA, qA.z - qA.tx * deckH], riserRgb, rTile);
          }
        } else {
          // Step descends from A -> B; riser drop sits at B, nose strip sits along [sB - noseW, sB].
          const qN = sampleWalk(walk.samples, sB - noseW);
          const yN = yB - cant * noseW;
          const noseTile = walk.style === 'alpine' ? ATLAS_TILES.timber : pal.tile;
          solid.quad([qA.x - qA.tz * deckH, yA, qA.z + qA.tx * deckH], [qN.x - qN.tz * deckH, yN, qN.z + qN.tx * deckH], [qN.x + qN.tz * deckH, yN, qN.z - qN.tx * deckH], [qA.x + qA.tz * deckH, yA, qA.z - qA.tx * deckH], baseRgb, pal.tile);
          solid.quad([qN.x - qN.tz * deckH, yN, qN.z + qN.tx * deckH], [qB.x - qB.tz * deckH, yB, qB.z + qB.tx * deckH], [qB.x + qB.tz * deckH, yB, qB.z - qB.tx * deckH], [qN.x + qN.tz * deckH, yN, qN.z - qN.tx * deckH], noseRgb, noseTile);
          // Outward-facing riser at sB facing +F (from -L to +L across bottom -> top).
          if (walk.style === 'hanbit') {
            for (let c = 0; c < 3; c++) {
              const d0 = -deckH + (c / 3) * deckH * 2;
              const d1 = -deckH + ((c + 1) / 3) * deckH * 2;
              const rgb = hanbitMuralRgb(uFrac, (c + 0.5) / 3);
              solid.quad([qB.x + qB.tz * d0, yUnderB, qB.z - qB.tx * d0], [qB.x + qB.tz * d1, yUnderB, qB.z - qB.tx * d1], [qB.x + qB.tz * d1, yB, qB.z - qB.tx * d1], [qB.x + qB.tz * d0, yB, qB.z - qB.tx * d0], rgb, ATLAS_TILES.concrete);
            }
          } else {
            const rTile = walk.style === 'alpine' ? ATLAS_TILES.timber : pal.tile;
            solid.quad([qB.x - qB.tz * deckH, yUnderB, qB.z + qB.tx * deckH], [qB.x + qB.tz * deckH, yUnderB, qB.z - qB.tx * deckH], [qB.x + qB.tz * deckH, yB, qB.z - qB.tx * deckH], [qB.x - qB.tz * deckH, yB, qB.z + qB.tx * deckH], riserRgb, rTile);
          }
        }
      }
    }

    // Drain channels (0.2 m wide) + stone/log strings (0.42 m wide, 0.38 m high) along both sides.
    const segStep = coarse ? 6.0 : WALK_DIM.postEvery;
    const segCount = Math.max(1, Math.round((sp.trim1 - sp.trim0) / segStep));
    const segDs = (sp.trim1 - sp.trim0) / segCount;

    for (let i = 0; i < segCount; i++) {
      const s0 = sp.trim0 + i * segDs;
      const s1 = sp.trim0 + (i + 1) * segDs;
      const q0 = sampleWalk(walk.samples, s0);
      const q1 = sampleWalk(walk.samples, s1);

      for (const side of [1, -1]) {
        const dIn = side > 0 ? deckH : -drainOut;
        const dOut = side > 0 ? drainOut : -deckH;
        // Flush recessed 0.2 m drain gutter.
        solid.quad(atWalk(q0, dIn, -0.015), atWalk(q1, dIn, -0.015), atWalk(q1, dOut, -0.015), atWalk(q0, dOut, -0.015), drainRgb, ATLAS_TILES.drain);

        const sIn = side > 0 ? drainOut : -stringOut;
        const sOut = side > 0 ? stringOut : -drainOut;
        // Top of string.
        solid.quad(atWalk(q0, sIn, strH), atWalk(q1, sIn, strH), atWalk(q1, sOut, strH), atWalk(q0, sOut, strH), stringRgb, pal.stringTile);
        // Inner vertical face (facing centerline).
        const innerD = side * drainOut;
        const outerD = side * stringOut;
        if (side > 0) {
          // +L side inner face faces -L: (+F) x (+U) = -L.
          solid.quad(atWalk(q0, innerD, -0.15), atWalk(q1, innerD, -0.15), atWalk(q1, innerD, strH), atWalk(q0, innerD, strH), stringRgb, pal.stringTile);
          // +L side outer face faces +L: (-F) x (+U) = +L.
          solid.quad(atWalk(q1, outerD, -strFoot), atWalk(q0, outerD, -strFoot), atWalk(q0, outerD, strH), atWalk(q1, outerD, strH), stringRgb, pal.stringTile);
        } else {
          // -L side inner face faces +L: (-F) x (+U) = +L.
          solid.quad(atWalk(q1, innerD, -0.15), atWalk(q0, innerD, -0.15), atWalk(q0, innerD, strH), atWalk(q1, innerD, strH), stringRgb, pal.stringTile);
          // -L side outer face faces -L: (+F) x (+U) = -L.
          solid.quad(atWalk(q0, outerD, -strFoot), atWalk(q1, outerD, -strFoot), atWalk(q1, outerD, strH), atWalk(q0, outerD, strH), stringRgb, pal.stringTile);
        }
        // End caps of string at span start and end.
        if (i === 0) {
          solid.quad(atWalk(q0, sOut, -strFoot), atWalk(q0, sIn, -strFoot), atWalk(q0, sIn, strH), atWalk(q0, sOut, strH), stringRgb, pal.stringTile);
        }
        if (i === segCount - 1) {
          solid.quad(atWalk(q1, sIn, -strFoot), atWalk(q1, sOut, -strFoot), atWalk(q1, sOut, strH), atWalk(q1, sIn, strH), stringRgb, pal.stringTile);
        }

        if (coarse) continue;

        // Style-specific side rails / fences / snow poles along string centerline.
        const rOff = side * stringMid;
        const p0 = atWalk(q0, rOff, strH);
        const p1 = atWalk(q1, rOff, strH);

        if (walk.style === 'alpine') {
          // Red-and-white snow poles every 2 segments (~5.4 m) + timber log runner.
          if (i % 2 === 0 || i === segCount - 1) {
            const poleQ = i === segCount - 1 ? q1 : q0;
            const pb = atWalk(poleQ, rOff, strH);
            const pm = atWalk(poleQ, rOff, strH + 1.05);
            const pt = atWalk(poleQ, rOff, strH + 2.1);
            solid.tube(pb, pm, 0.042, 0.04, 6, snowWhite, ATLAS_TILES.snowPole, false);
            solid.tube(pm, pt, 0.04, 0.036, 6, snowRed, ATLAS_TILES.snowPole, true);
          }
          solid.tube([p0[0], p0[1] + 0.14, p0[2]], [p1[0], p1[1] + 0.14, p1[2]], 0.075, 0.075, 5, stringRgb, ATLAS_TILES.timber, false);
        } else if (walk.style === 'hanamachi') {
          // 1.1 m high bamboo fence (takegaki) with vertical panels and horizontal cedar rails.
          const bamRgb = hexRgb(0x9a8f5c);
          const darkBam = hexRgb(0x4a3b28);
          const fTop = strH + 1.1;
          solid.tube(p0, [p0[0], p0[1] + 1.14, p0[2]], 0.042, 0.04, 5, darkBam, ATLAS_TILES.timber, true);
          if (i === segCount - 1) solid.tube(p1, [p1[0], p1[1] + 1.14, p1[2]], 0.042, 0.04, 5, darkBam, ATLAS_TILES.timber, true);
          // Thin double-sided bamboo screen sheet + two horizontal bamboo tie rails.
          const dIn = side * (stringMid - 0.025);
          const dOut = side * (stringMid + 0.025);
          if (side > 0) {
            solid.quad(atWalk(q0, dIn, strH), atWalk(q1, dIn, strH), atWalk(q1, dIn, fTop), atWalk(q0, dIn, fTop), bamRgb, ATLAS_TILES.bamboo);
            solid.quad(atWalk(q1, dOut, strH), atWalk(q0, dOut, strH), atWalk(q0, dOut, fTop), atWalk(q1, dOut, fTop), bamRgb, ATLAS_TILES.bamboo);
          } else {
            solid.quad(atWalk(q1, dIn, strH), atWalk(q0, dIn, strH), atWalk(q0, dIn, fTop), atWalk(q1, dIn, fTop), bamRgb, ATLAS_TILES.bamboo);
            solid.quad(atWalk(q0, dOut, strH), atWalk(q1, dOut, strH), atWalk(q1, dOut, fTop), atWalk(q0, dOut, fTop), bamRgb, ATLAS_TILES.bamboo);
          }
          solid.quad(atWalk(q0, Math.min(dIn, dOut), fTop), atWalk(q1, Math.min(dIn, dOut), fTop), atWalk(q1, Math.max(dIn, dOut), fTop), atWalk(q0, Math.max(dIn, dOut), fTop), darkBam, ATLAS_TILES.timber);
          for (const ry of [0.32, 0.84]) {
            solid.tube([p0[0], p0[1] + ry, p0[2]], [p1[0], p1[1] + ry, p1[2]], 0.032, 0.032, 4, darkBam, ATLAS_TILES.timber, false);
          }
        } else if (walk.style === 'shiosai') {
          // White marine posts + sagged thick hemp rope rail.
          const postCol = hexRgb(0xf0f2f0);
          const capCol = hexRgb(0xc6a048);
          solid.tube(p0, [p0[0], p0[1] + WALK_DIM.railH, p0[2]], 0.055, 0.05, 6, postCol, ATLAS_TILES.concrete, true);
          solid.tube([p0[0], p0[1] + WALK_DIM.railH, p0[2]], [p0[0], p0[1] + WALK_DIM.railH + 0.05, p0[2]], 0.058, 0.04, 6, capCol, ATLAS_TILES.metal, true);
          if (i === segCount - 1) {
            solid.tube(p1, [p1[0], p1[1] + WALK_DIM.railH, p1[2]], 0.055, 0.05, 6, postCol, ATLAS_TILES.concrete, true);
          }
          const qM = sampleWalk(walk.samples, (s0 + s1) * 0.5);
          const pMid = atWalk(qM, rOff, strH + WALK_DIM.railH - 0.16);
          solid.tube([p0[0], p0[1] + WALK_DIM.railH - 0.08, p0[2]], pMid, 0.036, 0.036, 5, railRgb, ATLAS_TILES.fabric, false);
          solid.tube(pMid, [p1[0], p1[1] + WALK_DIM.railH - 0.08, p1[2]], 0.036, 0.036, 5, railRgb, ATLAS_TILES.fabric, false);
        } else {
          // Standard steel tube handrail 0.95 m over string, posts every 2.7 m.
          solid.tube(p0, [p0[0], p0[1] + WALK_DIM.railH, p0[2]], 0.032, 0.028, 6, railRgb, ATLAS_TILES.metal, true);
          if (i === segCount - 1) {
            solid.tube(p1, [p1[0], p1[1] + WALK_DIM.railH, p1[2]], 0.032, 0.028, 6, railRgb, ATLAS_TILES.metal, true);
          }
          solid.tube([p0[0], p0[1] + WALK_DIM.railH, p0[2]], [p1[0], p1[1] + WALK_DIM.railH, p1[2]], 0.032, 0.032, 6, railRgb, ATLAS_TILES.metal, false);
          solid.tube([p0[0], p0[1] + WALK_DIM.railH * 0.52, p0[2]], [p1[0], p1[1] + WALK_DIM.railH * 0.52, p1[2]], 0.02, 0.02, 5, railRgb, ATLAS_TILES.metal, false);
        }
      }
    }

    if (!coarse) {
      // Mouth blue pedestrian signs (outside clear way).
      if (sp.mouth0) emitPedSign(solid, sampleWalk(walk.samples, sp.trim0 + 0.35), 1);
      if (sp.mouth1) emitPedSign(solid, sampleWalk(walk.samples, sp.trim1 - 0.35), -1);

      // Overhead crossings every 9 m for ryumon, hanbit, tala.
      if (walk.style === 'ryumon' || walk.style === 'hanbit' || walk.style === 'tala') {
        const firstOver = sp.trim0 + Math.min(3.5, (sp.trim1 - sp.trim0) * 0.3);
        for (let s = firstOver; s <= sp.trim1 - 2.0; s += 9.0) {
          emitOverheadSpan(solid, glow, sampleWalk(walk.samples, s), walk.style);
        }
      }

      // Potted plants on the stone string for tala.
      if (walk.style === 'tala') {
        for (let s = sp.trim0 + 3.0, pIdx = 0; s <= sp.trim1 - 2.5; s += 6.5, pIdx++) {
          emitStringPot(solid, sampleWalk(walk.samples, s), pIdx % 2 === 0 ? 1 : -1);
        }
      }

      // Bicycle racks along the wall for machi.
      if (walk.style === 'machi') {
        for (let s = sp.trim0 + 5.5, rIdx = 0; s <= sp.trim1 - 5.5; s += 13.0, rIdx++) {
          emitBikeRack(solid, sampleWalk(walk.samples, s), rIdx % 2 === 0 ? -1 : 1);
        }
      }
    }

    trimSoFar += Math.max(0, sp.trim1 - sp.trim0);
  }

  // Lamps along the walk.
  if (!coarse) {
    for (const lp of walk.lamps) emitWalkLamp(solid, glow, lp, walk.style);
  }

  // Vermilion torii on every 2nd ishidan (kept in coarse too as a landmark silhouette).
  if (walk.toriiAt !== null) {
    emitTorii(solid, sampleWalk(walk.samples, walk.toriiAt), walk.toriiDir, coarse);
  }

  // Steel-and-glass canopy on 1 in 3 machi (kept in coarse too).
  if (walk.canopySpan) {
    emitGlassCanopy(solid, walk.samples, walk.canopySpan, coarse);
  }

  const solidMesh = solid.finish();
  const glowMesh = glow.finish();
  const min = /** @type {[number, number, number]} */ ([Infinity, Infinity, Infinity]);
  const max = /** @type {[number, number, number]} */ ([-Infinity, -Infinity, -Infinity]);
  for (const layer of [solidMesh, glowMesh]) {
    const p = layer.pos;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < min[0]) min[0] = p[i];
      if (p[i] > max[0]) max[0] = p[i];
      if (p[i + 1] < min[1]) min[1] = p[i + 1];
      if (p[i + 1] > max[1]) max[1] = p[i + 1];
      if (p[i + 2] < min[2]) min[2] = p[i + 2];
      if (p[i + 2] > max[2]) max[2] = p[i + 2];
    }
  }
  return {
    solid: solidMesh,
    glow: glowMesh,
    bounds: { min, max },
    tris: solidMesh.tris + glowMesh.tris,
  };
}

/**
 * Merges multiple `PureMeshLayer` arrays into a single batched layer (one draw call per cell).
 * @param {PureMeshLayer[]} layers
 * @returns {PureMeshLayer}
 */
export function mergeWalkLayers(layers) {
  let vertTotal = 0;
  let idxTotal = 0;
  for (const l of layers) {
    vertTotal += l.pos.length / 3;
    idxTotal += l.idx.length;
  }
  const pos = new Float32Array(vertTotal * 3);
  const nrm = new Float32Array(vertTotal * 3);
  const col = new Float32Array(vertTotal * 3);
  const uv = new Float32Array(vertTotal * 2);
  const idx = new Uint32Array(idxTotal);
  let vOff = 0;
  let iOff = 0;
  for (const l of layers) {
    pos.set(l.pos, vOff * 3);
    nrm.set(l.nrm, vOff * 3);
    col.set(l.col, vOff * 3);
    uv.set(l.uv, vOff * 2);
    for (let k = 0; k < l.idx.length; k++) idx[iOff + k] = l.idx[k] + vOff;
    vOff += l.pos.length / 3;
    iOff += l.idx.length;
  }
  return { pos, nrm, col, uv, idx, tris: idxTotal / 3 };
}

/**
 * Builds a synthetic showcase flight for one style (used by `tools/walks.html` and unit tests).
 * @param {string} style @param {number} [xOffset] @param {number} [length] @param {number} [grade]
 * @returns {{ walk: WalkDesc, clutter: import('./clutter.js').ClutterPlace[], lights: import('./scatter.js').BakeLight[] }}
 */
export function makeSampleWalk(style, xOffset = 0, length = 24, grade = 0.22) {
  const pal = WALK_STYLES[style] || WALK_STYLES.ishidan;
  /** @type {WalkSample[]} */
  const samples = [];
  for (let s = 0; s <= length; s += 1) {
    const pad = s <= 2 ? 0 : s >= length - 2 ? length - 4 : s - 2;
    samples.push({ s, x: xOffset, y: pad * grade, z: s - length * 0.5, tx: 0, tz: 1 });
  }
  const trim0 = 1.0;
  const trim1 = length - 1.0;
  const lamps = [];
  /** @type {import('./scatter.js').BakeLight[]} */
  const lights = [];
  for (let s = 5, i = 0; s <= length - 4; s += WALK_DIM.lampEvery, i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const lp = sampleWalk(samples, s);
    const off = WALK_DIM.deckHalf + WALK_DIM.drainW + WALK_DIM.stringW * 0.5 + 0.04;
    lamps.push({ s, side, x: lp.x + off * side, y: lp.y, z: lp.z, tx: 0, tz: 1 });
    lights.push({ x: lp.x + side * 2.2, y: lp.y + 2.8, z: lp.z, c: [...pal.lamp], range: 14, spot: 0 });
  }
  /** @type {import('./clutter.js').ClutterPlace[]} */
  const clutter = [];
  for (const mAt of [trim0 + 0.9, trim1 - 0.9]) {
    const mq = sampleWalk(samples, mAt);
    for (const side of [1, -1]) {
      clutter.push({ kind: 'bollard', x: mq.x + side * 2.46, y: mq.y, z: mq.z, yaw: 0 });
    }
  }
  if (style === 'machi') {
    const q1 = sampleWalk(samples, 6.5);
    const q2 = sampleWalk(samples, 12.0);
    const q3 = sampleWalk(samples, 17.5);
    clutter.push({ kind: 'aboard', x: q1.x + 2.5, y: q1.y, z: q1.z, yaw: 0 });
    clutter.push({ kind: 'bench', x: q2.x - 2.54, y: q2.y, z: q2.z, yaw: Math.PI / 2 });
    clutter.push({ kind: 'planter', x: q3.x + 2.5, y: q3.y, z: q3.z, yaw: -Math.PI / 2 });
    clutter.push({ kind: 'aboard', x: q3.x - 2.5, y: q3.y, z: q3.z, yaw: Math.PI });
  }
  /** @type {WalkDesc} */
  const walk = {
    id: `sample-${style}`,
    style,
    kind: 'steps',
    place: 'viewer',
    length,
    mid: { x: xOffset, y: (length - 4) * grade * 0.5, z: 0 },
    cellKey: walkCellKey(xOffset, 0),
    samples,
    spans: [{ s0: 0, s1: length, trim0, trim1, mouth0: true, mouth1: true, apron0: 0, apron1: 0 }],
    toriiAt: style === 'ishidan' ? trim1 - 1.4 : null,
    toriiDir: -1,
    canopySpan: style === 'machi' ? [trim0 + 0.8, Math.min(trim1 - 0.8, trim0 + 12.8)] : null,
    lamps,
  };
  return { walk, clutter, lights };
}
