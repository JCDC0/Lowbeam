/**
 * Where the town's buildings go. Pure. Every street and avenue gets a row of buildings along each
 * side, set back to the sidewalk, and in the denser districts a second row behind it, so the
 * blocks read as built up from the street and from the expressway. What is built depends on the
 * district (`cityStyle` in layout.js): towers, offices and narrow shophouses downtown; offices,
 * shophouses, walk-up apartments, the odd machiya and coin parking in midtown; houses, narrow
 * townhouses, walk-ups, apartment blocks and a corner shop or a machiya in the residential districts;
 * warehouses, garages and sheds in the port and the industrial east, a house here and there along
 * country roads. A coin parking lot is a flat lot with places for its cars (`cars`; `traffic/parked.js` makes them).
 *
 * Two grids keep it fast with tens of thousands of lots: a 2 m mask of every road surface,
 * sidewalk and forecourt (a footprint is tested cell by cell, not by asking the road network), and
 * a hash of the buildings placed so far for the overlap test.
 */

import { makeRng } from '../core/rng.js';
import * as layout from './layout.js';
import { inPolygon } from './citygen.js';
import { HAMLETS, hamletAt } from './fields.js';
import { padDistance } from './ground.js';
import { homeBoxes, homeShape, isHome, homeLights, isHanamachiHome, isHanbitHome, isTalaHome, isTangHome } from './homes.js';
import { LOT_SIGHT, hidesLot } from './lots.js';
import { SKIRT } from './roads.js';
import { STAKEOUTS } from './stakeouts.js';

/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {import('./scatter.js').BakeLight} BakeLight */
/** @typedef {import('./scatter.js').Box} Box */

const { CITY, SEED, WATER_LEVEL, WORLD_HALF, cityStyle } = layout;
const MASK_CELL = 2;
const MASK_OFF = WORLD_HALF + 50;
const MASK_N = Math.ceil((MASK_OFF * 2) / MASK_CELL);
/** Gap kept between a building and a road's outer edge (sidewalk included), meters. */
const SETBACK = 0.8;
/** The same on a road with `tight`, from the edge of its asphalt. */
const TIGHT = 0.5;
/** Gap between neighboring buildings. */
const GAP = 1.2;
const HASH = 48;
const FILL_CELL = 13;
const FILL_JITTER = 3;
const FILL_STREET_MAX = 90;
const FILL_EMPTY = 0.12;
const FILL_CAP = 2600;
const FILL_SLOPE = 1.5;
const TOWER_CAP = 34;
const TOWER_NEAR = 35;
const STREET_GRID = 32;
const SHED_SIDE_DIST = 14;
const CORNER_SIDE_DIST = 14;
const OFFICE_SIDE_DIST = 6;
const CONTAINER_TINTS = [0x9c3a2c, 0x2f5f8f, 0x3f7355, 0xb98630, 0xc3c4bd];
const CONTAINER_LEN = 6.1;
const CONTAINER_WID = 2.44;
const CONTAINER_H = 2.6;
/** Kinds that only stand on the street front, never in the row behind it. */
const FRONT_ONLY = new Set(['konbini', 'shop', 'parking', 'machiya', 'sari']);
/** How far the ground may stand over a house's floor at one end of its front (m). */
const FRONT_DEEP = 0.95;
/** Kinds that stay flush on the ground with no plinth. */
const FLAT_KINDS = new Set(['parking', 'garden', 'yard']);
/** The floor of a paved lot that leans with its ground, at (u, v) from its middle. @param {Building} b @param {number} u @param {number} v */
export const leanAt = (b, u, v) => b.y + (b.lean ? b.lean[0] * u + b.lean[1] * v : 0);
/** Kinds whose street-facing sides receive full-length relief. */
const SHED_KINDS = new Set(['warehouse', 'garage', 'factory']);
const OFFICE_KINDS = new Set(['block', 'tower']);
const CORNER_SHOP_KINDS = new Set(['apartment', 'shop']);

/**
 * Lot rules per district style: a pick of building types with weights, and whether a second row
 * goes up behind the first.
 * @typedef {{ kind: string, w: number[], d: number[], h: number[], weight: number, roof?: string }} LotType
 * @type {Record<string, { types: LotType[], back: number, skip: number }>}
 */
const STYLES = {
  downtown: {
    back: 0.85,
    skip: 0.04,
    types: [
      { kind: 'tower', w: [18, 30], d: [18, 28], h: [45, 130], weight: 0.3 },
      { kind: 'block', w: [14, 26], d: [14, 24], h: [16, 42], weight: 0.44 },
      { kind: 'shop', w: [6, 10], d: [10, 14], h: [8, 14], weight: 0.18 },
      { kind: 'parking', w: [12, 18], d: [11, 15], h: [0.2, 0.2], weight: 0.03 },
      { kind: 'konbini', w: [16, 16], d: [12, 12], h: [4.2, 4.2], weight: 0.05 },
    ],
  },
  midtown: {
    back: 0.75,
    skip: 0.06,
    types: [
      { kind: 'tower', w: [16, 24], d: [16, 22], h: [32, 60], weight: 0.08 },
      { kind: 'block', w: [12, 24], d: [12, 20], h: [10, 30], weight: 0.34 },
      { kind: 'apartment', w: [20, 34], d: [10, 13], h: [12, 24], weight: 0.14 },
      { kind: 'shop', w: [6, 10], d: [10, 14], h: [7, 13], weight: 0.22 },
      { kind: 'walkup', w: [12, 18], d: [9, 12], h: [9, 12], weight: 0.1 },
      { kind: 'machiya', w: [6, 9], d: [10, 14], h: [6.5, 8], weight: 0.04 },
      { kind: 'parking', w: [12, 20], d: [11, 16], h: [0.2, 0.2], weight: 0.04 },
      { kind: 'konbini', w: [16, 16], d: [12, 12], h: [4.2, 4.2], weight: 0.04 },
    ],
  },
  residential: {
    back: 0.6,
    skip: 0.1,
    types: [
      { kind: 'house', w: [8, 11], d: [8, 10], h: [5.5, 7.5], weight: 0.38, roof: 'pitched' },
      { kind: 'townhouse', w: [5, 7], d: [8, 11], h: [6.5, 8], weight: 0.18, roof: 'pitched' },
      { kind: 'walkup', w: [12, 18], d: [9, 12], h: [6, 12], weight: 0.13 },
      { kind: 'apartment', w: [16, 26], d: [9, 12], h: [9, 16], weight: 0.12 },
      { kind: 'shop', w: [6, 9], d: [9, 12], h: [6, 9], weight: 0.07 },
      { kind: 'machiya', w: [6, 9], d: [10, 14], h: [6.5, 8], weight: 0.05 },
      { kind: 'parking', w: [12, 18], d: [11, 15], h: [0.2, 0.2], weight: 0.03 },
      { kind: 'block', w: [9, 14], d: [9, 12], h: [6, 10], weight: 0.02 },
      { kind: 'konbini', w: [16, 16], d: [12, 12], h: [4.2, 4.2], weight: 0.02 },
    ],
  },
  port: {
    back: 0.45,
    skip: 0.15,
    types: [
      { kind: 'warehouse', w: [30, 60], d: [22, 36], h: [9, 14], weight: 0.66, roof: 'shed' },
      { kind: 'garage', w: [14, 20], d: [12, 16], h: [5, 6.5], weight: 0.16 },
      { kind: 'block', w: [12, 18], d: [10, 14], h: [8, 16], weight: 0.18 },
    ],
  },
  industrial: {
    back: 0.5,
    skip: 0.12,
    types: [
      { kind: 'warehouse', w: [26, 56], d: [20, 40], h: [8, 13], weight: 0.5, roof: 'shed' },
      { kind: 'garage', w: [14, 22], d: [12, 16], h: [5, 6.5], weight: 0.28 },
      { kind: 'factory', w: [30, 50], d: [24, 36], h: [10, 15], weight: 0.14, roof: 'saw' },
      { kind: 'block', w: [10, 14], d: [10, 12], h: [6, 10], weight: 0.08 },
    ],
  },
  hamlet: {
    back: 0,
    skip: 0.3,
    types: [
      { kind: 'house', w: [8, 11], d: [8, 10], h: [5.5, 7.5], weight: 0.65, roof: 'pitched' },
      { kind: 'machiya', w: [6, 9], d: [10, 14], h: [6.5, 8], weight: 0.25 },
      { kind: 'shop', w: [6, 9], d: [9, 12], h: [6, 9], weight: 0.1 },
    ],
  },
  tala: {
    back: 0.85,
    skip: 0.04,
    types: [
      { kind: 'shanty', w: [4.2, 6.2], d: [5, 7.2], h: [5, 6], weight: 0.52 },
      { kind: 'blockhouse', w: [5, 6.6], d: [5.8, 7.2], h: [6, 7], weight: 0.28 },
      { kind: 'sari', w: [5, 6.4], d: [5.8, 7.2], h: [6, 7], weight: 0.2 },
    ],
  },
  ryumon: {
    back: 0.85,
    skip: 0.02,
    types: [
      { kind: 'tang', w: [6, 9], d: [8, 12], h: [6.5, 13], weight: 1 },
    ],
  },
  hanbit: {
    back: 0.8,
    skip: 0.02,
    types: [
      { kind: 'sangga', w: [8, 13], d: [9, 12], h: [12, 18], weight: 0.62 },
      { kind: 'villa', w: [9, 13], d: [9, 12], h: [8.4, 14], weight: 0.38 },
    ],
  },
  hanamachi: {
    back: 0.72,
    skip: 0.04,
    types: [
      { kind: 'ochaya', w: [6, 9], d: [9, 14], h: [6.8, 7.4], weight: 0.62 },
      { kind: 'kura', w: [6, 7], d: [6, 7], h: [7.6, 8.2], weight: 0.28 },
      { kind: 'sakagura', w: [14, 20], d: [10, 14], h: [8.8, 9.4], weight: 0.1 },
    ],
  },
  country: {
    back: 0,
    skip: 0.9,
    types: [
      { kind: 'house', w: [8, 11], d: [8, 10], h: [5.5, 7.5], weight: 0.62, roof: 'pitched' },
      { kind: 'machiya', w: [6, 9], d: [10, 14], h: [6.5, 8], weight: 0.2 },
      { kind: 'garage', w: [9, 12], d: [7, 9], h: [5, 6.5], weight: 0.1 },
      { kind: 'store', w: [4, 6], d: [3, 4], h: [2.6, 2.6], weight: 0.08, roof: 'shed' },
    ],
  },
};

/** Meters between two houses of a row, where it is not `GAP`. */
const ROW_GAP = /** @type {Record<string, number>} */ ({ tala: 0.25, ryumon: 0.06, hanbit: 0.45, hanamachi: 0.25 });
/** Quarters on the streets of others: their houses stand inside and nowhere else. */
const INSIDE = new Set(['ryumon', 'hanbit', 'hanamachi']);

const STILT = /** @type {LotType} */ ({ kind: 'stilt', w: [4.6, 6.2], d: [6, 7.4], h: [5, 7], weight: 1 });
/** Ground below this, in TALA, is shore. */
const SHORE = 3.45;

/** @type {Record<string, LotType[]>} */
const FILL_STYLES = {
  tala: [
    { kind: 'shanty', w: [4.2, 6], d: [5, 7], h: [5, 6], weight: 0.7 },
    { kind: 'blockhouse', w: [5, 6.4], d: [5.8, 7], h: [6, 7], weight: 0.3 },
  ],
  ryumon: [
    { kind: 'tang', w: [6, 8.8], d: [8, 11], h: [6.5, 11], weight: 1 },
  ],
  hanbit: [
    { kind: 'villa', w: [9, 12], d: [9, 12], h: [8.4, 14], weight: 0.78 },
    { kind: 'sangga', w: [8, 12], d: [9, 12], h: [12, 18], weight: 0.22 },
  ],
  hanamachi: [
    { kind: 'kura', w: [6, 7], d: [6, 7], h: [7.6, 8.2], weight: 0.56 },
    { kind: 'garden', w: [8, 12], d: [8, 12], h: [0.2, 0.2], weight: 0.36 },
    { kind: 'ochaya', w: [6, 9], d: [9, 12], h: [6.8, 7.4], weight: 0.08 },
  ],
  downtown: [
    { kind: 'parking', w: [12, 18], d: [11, 15], h: [0.2, 0.2], weight: 0.35 },
    { kind: 'block', w: [10, 14], d: [9, 12], h: [8, 18], weight: 0.25 },
    { kind: 'garden', w: [8, 13], d: [8, 13], h: [0.2, 0.2], weight: 0.25 },
    { kind: 'store', w: [4, 6], d: [3, 4], h: [2.6, 2.6], weight: 0.15, roof: 'shed' },
  ],
  midtown: [
    { kind: 'parking', w: [12, 20], d: [11, 16], h: [0.2, 0.2], weight: 0.35 },
    { kind: 'block', w: [10, 14], d: [9, 12], h: [8, 18], weight: 0.25 },
    { kind: 'garden', w: [8, 13], d: [8, 13], h: [0.2, 0.2], weight: 0.25 },
    { kind: 'store', w: [4, 6], d: [3, 4], h: [2.6, 2.6], weight: 0.15, roof: 'shed' },
  ],
  residential: [
    { kind: 'house', w: [8, 11], d: [8, 10], h: [5.5, 7.5], weight: 0.3, roof: 'pitched' },
    { kind: 'garden', w: [8, 13], d: [8, 13], h: [0.2, 0.2], weight: 0.35 },
    { kind: 'parking', w: [12, 18], d: [11, 15], h: [0.2, 0.2], weight: 0.15 },
    { kind: 'store', w: [4, 6], d: [3, 4], h: [2.6, 2.6], weight: 0.2, roof: 'shed' },
  ],
  port: [
    { kind: 'yard', w: [12, 18], d: [10, 14], h: [0.2, 0.2], weight: 0.5 },
    { kind: 'garage', w: [14, 20], d: [12, 16], h: [5, 6.5], weight: 0.2 },
    { kind: 'store', w: [4, 6], d: [3, 4], h: [2.6, 2.6], weight: 0.15, roof: 'shed' },
    { kind: 'parking', w: [12, 18], d: [11, 15], h: [0.2, 0.2], weight: 0.15 },
  ],
  industrial: [
    { kind: 'yard', w: [12, 18], d: [10, 14], h: [0.2, 0.2], weight: 0.5 },
    { kind: 'garage', w: [14, 22], d: [12, 16], h: [5, 6.5], weight: 0.2 },
    { kind: 'store', w: [4, 6], d: [3, 4], h: [2.6, 2.6], weight: 0.15, roof: 'shed' },
    { kind: 'parking', w: [12, 18], d: [11, 15], h: [0.2, 0.2], weight: 0.15 },
  ],
};

/** Every road surface, sidewalk and skirt, and every forecourt, as a 2 m grid. */
export class RoadMask {
  /** @param {import('./ground.js').Ground} ground @param {number} margin extra meters marked past each edge */
  constructor(ground, margin = SETBACK) {
    this.m = new Uint8Array(MASK_N * MASK_N);
    for (const road of ground.roads.roads) {
      const p = road.path;
      const rim = road.def.tight ? TIGHT : SKIRT + margin;
      for (let i = 0; i < p.n; i++) {
        if (road.bores.length && road.boreAt(i * p.step)) continue;
        const r = road.hwAt(i * p.step) + road.walk + rim;
        this.disc(p.x[i], p.z[i], r);
      }
    }
    for (const pt of ground.portals || []) this.disc(pt.x, pt.z, 22);
    for (const q of /** @type {any} */ (layout).QUARTERS || []) for (const [x, z, r] of q.keep) this.disc(x, z, r);
    for (const pad of ground.flats) {
      const r = Math.hypot(pad.hw, pad.hd) + 4;
      for (let z = pad.cz - r; z <= pad.cz + r; z += MASK_CELL) {
        for (let x = pad.cx - r; x <= pad.cx + r; x += MASK_CELL) if (padDistance(pad, x, z) < 4) this.set(x, z);
      }
    }
    // No house between a garage or a hideout and the drivers who look for it.
    for (const pad of ground.lots) {
      const r = LOT_SIGHT + 10;
      if (pad.lot.kind !== 'garage' && pad.lot.kind !== 'hideout') continue;
      for (let z = pad.cz - r; z <= pad.cz + r; z += MASK_CELL) {
        for (let x = pad.cx - r; x <= pad.cx + r; x += MASK_CELL) if (hidesLot([pad], x, z)) this.set(x, z);
      }
    }
    if (!/** @type {any} */ (layout).FENCED) {
      for (const sp of STAKEOUTS) this.disc(sp.x, sp.z, 5);
    }
  }

  /** @param {number} x @param {number} z */
  key(x, z) {
    const i = Math.floor((x + MASK_OFF) / MASK_CELL);
    const j = Math.floor((z + MASK_OFF) / MASK_CELL);
    if (i < 0 || j < 0 || i >= MASK_N || j >= MASK_N) return -1;
    return j * MASK_N + i;
  }

  /** @param {number} x @param {number} z */
  set(x, z) {
    const k = this.key(x, z);
    if (k >= 0) this.m[k] = 1;
  }

  /** @param {number} x @param {number} z @param {number} r */
  disc(x, z, r) {
    for (let dz = -r; dz <= r; dz += MASK_CELL / 2) {
      const w = Math.sqrt(Math.max(0, r * r - dz * dz));
      for (let dx = -w; dx <= w; dx += MASK_CELL / 2) this.set(x + dx, z + dz);
    }
  }

  /** @param {number} x @param {number} z */
  at(x, z) {
    const k = this.key(x, z);
    return k < 0 || this.m[k] === 1;
  }
}

/**
 * @param {import('./ground.js').Ground} ground
 * @param {BakeLight[]} lights
 * @param {Box[]} boxes
 * @param {number[][]} signColors
 * @returns {Building[]}
 */
export function placeBuildings(ground, lights, boxes, signColors, posts = []) {
  /** @type {Map<string, { x: number, z: number }[]>} */
  const postsAt = new Map();
  for (const p of posts) {
    const k = `${Math.floor(p.x / 40)},${Math.floor(p.z / 40)}`;
    if (!postsAt.has(k)) postsAt.set(k, []);
    /** @type {any[]} */ (postsAt.get(k)).push(p);
  }
  /** Whether a traffic light stands in a house. @param {Building} b */
  const onPost = (b) => {
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const [i, k] = [Math.floor(b.x / 40), Math.floor(b.z / 40)];
    for (let di = -1; di <= 1; di++) {
      for (let dk = -1; dk <= 1; dk++) {
        for (const p of postsAt.get(`${i + di},${k + dk}`) || []) {
          const [dx, dz] = [p.x - b.x, p.z - b.z];
          if (Math.abs(dx * c - dz * s) < b.w / 2 + 0.4 && Math.abs(dx * s + dz * c) < b.d / 2 + 0.4) return true;
        }
      }
    }
    return false;
  };
  const rng = makeRng(SEED ^ 0xb11d);
  const quarters = /** @type {{ id: string, style: string, polygon: number[][], keep: number[][] }[]} */ (/** @type {any} */ (layout).QUARTERS || []);
  const quarterRowRngs = new Map(quarters.map((q) => [q.style, makeRng(SEED ^ 0xb11d ^ hashId(q.id))]));
  const mask = new RoadMask(ground);
  /** @type {Building[]} */
  const out = [];
  /** @type {Map<number, Building[]>} */
  const hash = new Map();
  const hkey = (cx, cz) => cx * 50021 + cz;
  const neighbors = (x, z, r) => {
    const res = [];
    for (let cx = Math.floor((x - r) / HASH); cx <= Math.floor((x + r) / HASH); cx++) {
      for (let cz = Math.floor((z - r) / HASH); cz <= Math.floor((z + r) / HASH); cz++) {
        const list = hash.get(hkey(cx, cz));
        if (list) res.push(...list);
      }
    }
    return res;
  };
  const heart = [(CITY.x0 + CITY.x1) / 2, 1290];
  let konbini = 0;

  /** @param {Building} b @param {number} [maxSlope] */
  const fits = (b, maxSlope = 4) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    let lo = Infinity;
    let hi = -Infinity;
    const nu = Math.ceil(b.w / MASK_CELL);
    const nv = Math.ceil(b.d / MASK_CELL);
    for (let iu = 0; iu <= nu; iu++) {
      const u = -b.w / 2 + (iu / nu) * b.w;
      for (let iv = 0; iv <= nv; iv++) {
        const v = -b.d / 2 + (iv / nv) * b.d;
        const x = b.x + u * c + v * s;
        const z = b.z - u * s + v * c;
        if (mask.at(x, z) || ground.waters?.covers(x, z)) return false;
        const h = ground.hf.at(x, z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    const slopeLimit = b.kind === 'parking' ? Math.min(0.6, maxSlope) : b.kind === 'yard' ? Math.min(1.4, maxSlope) : maxSlope;
    if (lo < WATER_LEVEL + 0.6 || hi - lo > slopeLimit) return false;
    const r = Math.hypot(b.w, b.d) / 2;
    for (const o of neighbors(b.x, b.z, r + 40)) if (overlap(o, b)) return false;
    const oldY = lo - 0.3;
    if (FLAT_KINDS.has(b.kind)) {
      // A lawn lies on the highest of its ground, its edge goes down to the lowest.
      b.y = hi - 0.3;
      if (b.kind !== 'garden') {
        // Paved ground is driven on, so it leans with the land and lies just over it; level, half of it was under the grass.
        const at = (/** @type {number} */ u, /** @type {number} */ v) => ground.hf.at(b.x + u * c + v * s, b.z - u * s + v * c);
        const [hu, hv] = [b.w / 2, b.d / 2];
        const [p, q, m, n] = [at(hu, hv), at(hu, -hv), at(-hu, hv), at(-hu, -hv)];
        const [ru, rv, mid] = [(p + q - m - n) / (2 * b.w), (p + m - q - n) / (2 * b.d), (p + q + m + n) / 4];
        let over = 0;
        let under = 0;
        for (let i = 0; i <= 6; i++) {
          for (let k = 0; k <= 6; k++) {
            const [u, v] = [-hu + (b.w * i) / 6, -hv + (b.d * k) / 6];
            const off = at(u, v) - mid - ru * u - rv * v;
            over = Math.max(over, off);
            under = Math.max(under, -off);
          }
        }
        if (over + under > 0.25) return false;
        b.lean = [ru, rv];
        b.y = mid + over - 0.3;
      }
      b.plinth = 0;
      return true;
    }
    const cLo = Math.min(
      ground.hf.at(b.x - (b.w / 2) * c + (b.d / 2) * s, b.z + (b.w / 2) * s + (b.d / 2) * c),
      ground.hf.at(b.x + (b.w / 2) * c + (b.d / 2) * s, b.z - (b.w / 2) * s + (b.d / 2) * c),
      ground.hf.at(b.x - (b.w / 2) * c - (b.d / 2) * s, b.z + (b.w / 2) * s - (b.d / 2) * c),
      ground.hf.at(b.x + (b.w / 2) * c - (b.d / 2) * s, b.z - (b.w / 2) * s - (b.d / 2) * c),
    );
    const frontMid = ground.hf.at(b.x + s * (b.d / 2 + 0.6), b.z + c * (b.d / 2 + 0.6));
    b.y = Math.max(oldY, Math.min(cLo + 3, frontMid - 0.3));
    const fl = ground.hf.at(b.x - (b.w / 2) * c + (b.d / 2) * s, b.z + (b.w / 2) * s + (b.d / 2) * c);
    const fm = ground.hf.at(b.x + (b.d / 2) * s, b.z + (b.d / 2) * c);
    const fr = ground.hf.at(b.x + (b.w / 2) * c + (b.d / 2) * s, b.z - (b.w / 2) * s + (b.d / 2) * c);
    if ((fl + fm + fr) / 3 - b.y > 1.2 || onPost(b)) return false;
    // A front that lies deeper at one end than its windows begin.
    if (HAMLETS.length && Math.max(fl, fr) - b.y > FRONT_DEEP) return false;
    const plinth = b.y - oldY;
    b.plinth = plinth > 0.05 ? plinth : 0;
    return true;
  };
  /** @param {Building} b */
  const add = (b) => {
    out.push(b);
    const k = hkey(Math.floor(b.x / HASH), Math.floor(b.z / HASH));
    if (!hash.has(k)) hash.set(k, []);
    /** @type {Building[]} */ (hash.get(k)).push(b);
  };
  /** @param {Building} b @param {number} [poleTop] */
  const addBoxes = (b, poleTop) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    if (b.kind === 'parking') {
      const pu = b.w / 2 - 0.5;
      const pv = b.d / 2 - 0.5;
      const box = /** @type {Box} */ ({ x: b.x + pu * c + pv * s, z: b.z - pu * s + pv * c, hx: 0.15, hz: 0.15, yaw: b.yaw });
      if (poleTop !== undefined) { box.y0 = b.y; box.y1 = poleTop; }
      boxes.push(box);
      return;
    }
    if (b.kind === 'garden') {
      const put = (u, v, hx, hz, y0, y1) => boxes.push({ x: b.x + u * c + v * s, z: b.z - u * s + v * c, hx, hz, yaw: b.yaw, y0, y1 });
      put(0, -b.d / 2 + 0.3, b.w / 2, 0.3, b.y, b.y + 1.22);
      put(-b.w / 2 + 0.3, 0.3, 0.3, b.d / 2 - 0.3, b.y, b.y + 1.22);
      put(b.w / 2 - 0.3, 0.3, 0.3, b.d / 2 - 0.3, b.y, b.y + 1.22);
      for (const tr of b.trees || []) put(tr.u, tr.v, 0.2, 0.2, b.y, b.y + 2.5);
      const play = playAt(b);
      if (play) put(play.u, play.v, PLAY_BOX[play.kind][0], PLAY_BOX[play.kind][1], b.y, b.y + 2);
      return;
    }
    if (b.kind === 'yard') {
      for (const ct of b.containers || []) {
        boxes.push({
          x: b.x + ct.u * c + ct.v * s,
          z: b.z - ct.u * s + ct.v * c,
          hx: (ct.alongZ ? CONTAINER_WID : CONTAINER_LEN) / 2,
          hz: (ct.alongZ ? CONTAINER_LEN : CONTAINER_WID) / 2,
          yaw: b.yaw,
          y0: leanAt(b, ct.u, ct.v) + 0.3 + ct.y,
          y1: leanAt(b, ct.u, ct.v) + 0.3 + ct.y + ct.h,
        });
      }
      return;
    }
    if (isHome(b)) {
      boxes.push(...homeBoxes(b));
      return;
    }
    boxes.push({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, yaw: b.yaw, y0: b.y - (b.plinth || 0), y1: b.y + b.h });
  };

  const quarterStyles = new Set(quarters.map((q) => q.style));
  const hidePads = ground.lots.filter((l) => l.lot.kind === 'hide');
  const nearHide = (/** @type {number} */ x, /** @type {number} */ z) => hidePads.some((p) => Math.hypot(x - p.cx, z - p.cz) < Math.hypot(p.hw, p.hd) + 12);
  const isolated = new Set(quarters.filter((q) => ground.roads.roads.some((r) => {
    if (!r.def.tight) return false;
    const mid = r.path.sample(r.path.length / 2);
    return inPolygon(q.polygon, mid.x, mid.z);
  })).map((q) => q.style));
  /** @type {Building[]} */
  const quarterOut = [];
  const placeRows = (/** @type {(style: string) => boolean} */ accept, /** @type {Building[]} */ dst) => {
    for (const road of ground.roads.roads) {
      const cls = road.def.cls || 'street';
      if (road.surface !== 'asphalt' || cls === 'expressway' || cls === 'ramp') continue;
      const p = road.path;
      const country = cls === 'mountain' || !road.walk;
      for (const side of [1, -1]) {
        let prev1 = '';
        let prev2 = '';
        for (let s = 8; s < p.length - 8;) {
          if (road.liftAt(s) > 0.5 || (road.bores.length && road.boreAt(s))) {
            s += 10;
            continue;
          }
          const q = p.sample(s);
          const lx = q.tz * side;
          const lz = -q.tx * side;
          const edge = road.hwAt(s) + road.walk + (road.def.tight ? TIGHT + 0.3 : SKIRT + SETBACK + MASK_CELL);
          const style = cityStyle(q.x + lx * (edge + 10), q.z + lz * (edge + 10)) ?? (country ? 'country' : null);
          if (!style || !accept(style) || (style === 'country' && (road.def.wild || hamletAt(q.x, q.z) || hamletAt(q.x + lx * (edge + 10), q.z + lz * (edge + 10))))) {
            s += 20;
            continue;
          }
          const rules = STYLES[style];
          const rowRng = quarterRowRngs.get(style) ?? rng;
          const gap = ROW_GAP[style] ?? GAP;
          let type = pickType(rowRng, rules.types, konbini < 14);
          if (prev1 && type.kind === prev1 && type.kind === prev2) type = pickType(rowRng, rules.types, konbini < 14);
          if (style === 'tala' && type.kind !== 'sari' && ground.hf.at(q.x + lx * (edge + 7), q.z + lz * (edge + 7)) < SHORE) type = STILT;
          const w = type.kind === 'konbini' ? 16 : rowRng.range(type.w[0], type.w[1]);
          const s0 = s;
          s += w / 2;
          if (rowRng.chance(rules.skip)) {
            s += w / 2 + gap;
            continue;
          }
          const at = p.sample(Math.min(s, p.length - 1));
          const ax = at.tz * side;
          const az = -at.tx * side;
          const d = rowRng.range(type.d[0], type.d[1]);
          const core = Math.max(0, 1 - Math.hypot(at.x - heart[0], (at.z - heart[1]) * 1.6) / 900);
          const h = heightFor(rowRng, type, core);
          const front = makeBuilding(rowRng, type, at.x + ax * (edge + d / 2), at.z + az * (edge + d / 2), Math.atan2(-ax, -az), w, d, h);
          if (style === 'hanamachi') {
            const dName = homeShape(front).design;
            if (front.kind === 'ochaya' && dName === 'long') front.w = 12;
            else if (front.kind === 'kura' && dName === 'pair') front.w = Math.max(front.w, 8.6);
            if (front.w !== w) {
              s = s0 + front.w / 2;
              const at2 = p.sample(Math.min(s, p.length - 1));
              front.x = at2.x + at2.tz * side * (edge + d / 2);
              front.z = at2.z - at2.tx * side * (edge + d / 2);
              front.yaw = Math.atan2(-at2.tz * side, at2.tx * side);
            }
          }
          if (INSIDE.has(style) && cityStyle(front.x, front.z) !== style) {
            s += front.w / 2 + gap;
            continue;
          }
          // The row along the edge of TALA belongs to the city, but not what would stand in it.
          let ok = fits(front) && (style === 'tala' || cityStyle(front.x, front.z) !== 'tala');
          for (let i = 0; road.def.tight && !ok && i < 5; i++) {
            front.x += ax * 0.6;
            front.z += az * 0.6;
            ok = fits(front);
          }
          if (ok) {
            dst.push(front);
            const hk = hkey(Math.floor(front.x / HASH), Math.floor(front.z / HASH));
            if (!hash.has(hk)) hash.set(hk, []);
            /** @type {Building[]} */ (hash.get(hk)).push(front);
            prev2 = prev1;
            prev1 = front.kind;
            if (front.kind === 'konbini') konbini++;
            light(front, ax, az, lights, signColors);
            if (rowRng.chance(rules.back)) {
              const back = pickType(rowRng, rules.types.filter((t) => !FRONT_ONLY.has(t.kind)), false);
              const d2 = rowRng.range(back.d[0], back.d[1]);
              const w2 = Math.min(w + rowRng.range(-4, 6), back.w[1]);
              const off = edge + d + (style === 'ryumon' ? 1.4 : gap) + d2 / 2 + rowRng.range(0, 3);
              const rear = makeBuilding(rowRng, back, at.x + ax * off, at.z + az * off, Math.atan2(-ax, -az), Math.max(back.w[0], w2), d2, heightFor(rowRng, back, core) * (style === 'downtown' ? 1.15 : 1));
              if (fits(rear) && (!INSIDE.has(style) || cityStyle(rear.x, rear.z) === style) && (style === 'tala' || cityStyle(rear.x, rear.z) !== 'tala')) {
                dst.push(rear);
                const rk = hkey(Math.floor(rear.x / HASH), Math.floor(rear.z / HASH));
                if (!hash.has(rk)) hash.set(rk, []);
                /** @type {Building[]} */ (hash.get(rk)).push(rear);
                if (rear.kind === 'warehouse') light(rear, ax, az, lights, signColors);
              }
            }
            s += w / 2 + gap + (country && style !== 'tala' ? rowRng.range(30, 120) : 0);
          } else {
            s = style === 'tala' && nearHide(front.x, front.z) ? s0 + 1.0 : s + w / 2 + gap + (country && style !== 'tala' ? rowRng.range(30, 120) : 0);
          }
        }
      }
    }
  };
  for (const q of quarters) if (isolated.has(q.style)) placeRows((style) => style === q.style, quarterOut);
  placeRows((style) => !isolated.has(style), out);
  out.push(...quarterOut);
  ensureHanamachiBreweries();
  placeHamlets(ground, fits, (b, ax, az) => {
    add(b);
    light(b, ax, az, lights, signColors);
  });

  // Parking under the expressway where it crosses the city, between the two rows of piers.
  const underDeck = new Set();
  const hull = /** @type {any} */ (layout).CITY_HULL;
  for (const road of hull ? ground.roads.roads : []) {
    if (!road.def.median || road.def.twin) continue;
    const p = road.path;
    for (let s = 30; s < p.length - 30; s += 60) {
      if (road.liftAt(s - 15) < 4 || road.liftAt(s + 15) < 4) continue;
      const q = p.sample(s);
      const off = road.hwAt(s) + road.def.median / 2;
      const x = q.x - q.tz * off;
      const z = q.z + q.tx * off;
      if (!inPolygon(hull, x, z)) continue;
      const yaw = Math.atan2(-q.tz, q.tx);
      let lo = Infinity;
      let hi = -Infinity;
      let open = true;
      for (let u = -15; u <= 15 && open; u += 3) {
        for (let v = -6; v <= 6 && open; v += 3) {
          const px = x + q.tx * u + q.tz * v;
          const pz = z + q.tz * u - q.tx * v;
          const h = ground.hf.at(px, pz);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
          open = !ground.roads.carriageway(px, pz, 2, h) && !ground.flats.some((pad) => padDistance(pad, px, pz) < 2);
        }
      }
      if (!open || hi - lo > 0.6 || lo < WATER_LEVEL + 0.6) continue;
      const lot = /** @type {Building} */ ({ x, z, y: lo - 0.3, yaw, w: 30, d: 12, h: 0.2, kind: 'parking', roof: 'flat', seed: 0, sign: -1, cars: [] });
      add(lot);
      underDeck.add(lot);
      light(lot, 0, 0, lights, signColors);
    }
  }

  const streets = buildStreetIndex(ground);
  fillBareBlocks(ground, mask, streets, fits, add, neighbors, lights, signColors, isolated);
  placeStilts();
  for (const b of out) {
    if (b.kind === 'tower' && b.h > TOWER_CAP) {
      const r = Math.hypot(b.w, b.d) / 2 + TOWER_NEAR + 16;
      if (neighbors(b.x, b.z, r).some((o) => (o.kind === 'konbini' || o.kind === 'shop') && Math.hypot(o.x - b.x, o.z - b.z) <= TOWER_NEAR)) {
        b.h = TOWER_CAP;
      }
    }
    if (isHome(b)) {
      b.h = homeShape(b).top;
      if (isTangHome(b) || b.kind === 'ochaya') b.corner = cornerSides(b, streets, neighbors, CORNER_SIDE_DIST);
    } else if (SHED_KINDS.has(b.kind)) b.sides = streetSides(b, streets, SHED_SIDE_DIST);
    else if (OFFICE_KINDS.has(b.kind) || (HAMLETS.length > 0 && CORNER_SHOP_KINDS.has(b.kind))) b.sides = streetSides(b, streets, OFFICE_SIDE_DIST);
    addBoxes(b, underDeck.has(b) ? b.y + 5 : undefined);
  }
  return out;

  /** Guarantees at least three sake breweries in HANAMACHI if random street rolls placed fewer. */
  function ensureHanamachiBreweries() {
    const hq = quarters.find((q) => q.style === 'hanamachi');
    if (!hq) return;
    let count = out.filter((b) => b.kind === 'sakagura').length;
    if (count >= 3) return;
    const hRng = quarterRowRngs.get('hanamachi') ?? rng;
    const skType = STYLES.hanamachi.types.find((t) => t.kind === 'sakagura');
    if (!skType) return;
    const hmHomes = out.filter((b) => isHanamachiHome(b) && b.kind !== 'sakagura');
    const used = new Set();
    for (const a of hmHomes) {
      if (count >= 3) break;
      if (used.has(a)) continue;
      const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
      const rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
      const mates = hmHomes.filter((b) => b !== a && !used.has(b) && Math.abs(Math.sin(b.yaw) * fx + Math.cos(b.yaw) * fz) > 0.96);
      const near = mates
        .map((b) => ({ b, along: (b.x - a.x) * rx + (b.z - a.z) * rz, perp: Math.abs((b.x - a.x) * fx + (b.z - a.z) * fz) }))
        .filter((o) => o.perp < 1.8 && Math.abs(o.along) > 5 && Math.abs(o.along) < 16)
        .sort((p, q) => Math.abs(p.along) - Math.abs(q.along))[0];
      if (!near) continue;
      const b = near.b;
      const cx = (a.x + b.x) * 0.5;
      const cz = (a.z + b.z) * 0.5;
      if (cityStyle(cx, cz) !== 'hanamachi') continue;
      const span = Math.abs(near.along) + (a.w + b.w) * 0.5;
      const w = Math.min(20, Math.max(14, span));
      const d = Math.min(14, Math.max(10, Math.min(a.d, b.d) + 1));
      const cand = makeBuilding(hRng, skType, cx, cz, a.yaw, w, d, hRng.range(skType.h[0], skType.h[1]));
      const hlist = (pt) => hash.get(hkey(Math.floor(pt.x / HASH), Math.floor(pt.z / HASH))) || [];
      const remA = hlist(a), remB = hlist(b);
      const iA = remA.indexOf(a), iB = remB.indexOf(b);
      if (iA >= 0) remA.splice(iA, 1);
      if (iB >= 0) remB.splice(iB, 1);
      if (fits(cand)) {
        out.splice(out.indexOf(a), 1);
        out.splice(out.indexOf(b), 1);
        for (const old of [a, b]) {
          const idx = lights.findIndex((l) => Math.abs(l.x - old.x) < old.w && Math.abs(l.z - old.z) < old.d && Math.abs(l.y - old.y) < old.h);
          if (idx >= 0) lights.splice(idx, 1);
        }
        add(cand);
        used.add(a);
        used.add(b);
        light(cand, -fx, -fz, lights, signColors);
        count++;
      } else {
        if (iA >= 0) remA.push(a);
        if (iB >= 0) remB.push(b);
      }
    }
  }

  /** Houses on piles along the plank ways, their floors at the height of the planks, wherever the sea or the beach has room for one. */
  function placeStilts() {
    const rng = makeRng(SEED ^ 0x571);
    for (const road of ground.roads.roads) {
      if (road.surface !== 'wood') continue;
      for (const side of [1, -1]) {
        for (let s = 8; s < road.path.length - 8;) {
          const w = rng.range(STILT.w[0], STILT.w[1]);
          const d = rng.range(STILT.d[0], STILT.d[1]);
          const q = road.path.sample(s + w / 2);
          const [ax, az] = [q.tz * side, -q.tx * side];
          const off = road.hw + TIGHT + 0.3 + d / 2;
          const b = makeBuilding(rng, STILT, q.x + ax * off, q.z + az * off, Math.atan2(-ax, -az), w, d, STILT.h[0]);
          // Around a bend the mask wants it a little farther out.
          let ok = false;
          for (let i = 0; !ok && i < 4; i++) {
            ok = afloat(b) || fits(b);
            if (!ok) [b.x, b.z] = [b.x + ax * 0.6, b.z + az * 0.6];
          }
          if (ok) {
            add(b);
            light(b, ax, az, lights, signColors);
          }
          s += ok ? w + rng.range(0.6, 5) : 3;
        }
      }
    }
  }

  /** Whether a house stands all over water clear of everything else; puts it at the waterline with its piles down to the bed. @param {Building} b */
  function afloat(b) {
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    let bed = Infinity;
    // Every 2 m or less, as the mask is.
    for (const u of [-0.5, -0.25, 0, 0.25, 0.5]) {
      for (const v of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const [x, z] = [b.x + u * b.w * c + v * b.d * s, b.z - u * b.w * s + v * b.d * c];
        const h = ground.hf.at(x, z);
        if (mask.at(x, z) || h > WATER_LEVEL - 0.3) return false;
        bed = Math.min(bed, h);
      }
    }
    if (neighbors(b.x, b.z, 45).some((o) => overlap(o, b))) return false;
    b.y = WATER_LEVEL + 0.05;
    b.plinth = b.y - bed + 0.4;
    return true;
  }

  /**
   * Each hamlet's count of houses on shuffled plots along the roads inside its circle.
   * @param {import('./ground.js').Ground} ground @param {(b: Building) => boolean} fits
   * @param {(b: Building, ax: number, az: number) => void} put
   */
  function placeHamlets(ground, fits, put) {
    const rng = makeRng(SEED ^ 0x4a37);
    const rules = STYLES.hamlet;
    for (const hamlet of HAMLETS) {
      const plots = [];
      for (const road of ground.roads.roads) {
        const cls = road.def.cls || 'street';
        if (cls === 'expressway' || cls === 'ramp') continue;
        for (let s = 8; s < road.path.length - 8; s += 13) {
          const q = road.path.sample(s);
          if (road.liftAt(s) > 0.5 || (road.bores.length && road.boreAt(s)) || Math.hypot(q.x - hamlet.at[0], q.z - hamlet.at[1]) >= hamlet.r) continue;
          for (const side of [1, -1]) plots.push({ road, s, x: q.x, z: q.z, ax: q.tz * side, az: -q.tx * side, key: rng.next() });
        }
      }
      plots.sort((a, b) => a.key - b.key);
      let count = 0;
      for (const at of plots) {
        if (count >= hamlet.houses) break;
        const type = pickType(rng, rules.types, false);
        const w = rng.range(type.w[0], type.w[1]);
        const d = rng.range(type.d[0], type.d[1]);
        const off = at.road.hwAt(at.s) + at.road.walk + SKIRT + SETBACK + MASK_CELL + d / 2;
        const b = makeBuilding(rng, type, at.x + at.ax * off, at.z + at.az * off, Math.atan2(-at.ax, -at.az), w, d, heightFor(rng, type, 0));
        if (!fits(b)) continue;
        put(b, at.ax, at.az);
        count++;
      }
    }
  }
}

/** @param {ReturnType<typeof makeRng>} rng @param {LotType[]} types @param {boolean} konbiniOk */
function pickType(rng, types, konbiniOk) {
  const list = konbiniOk ? types : types.filter((t) => t.kind !== 'konbini');
  const total = list.reduce((a, t) => a + t.weight, 0);
  let r = rng.next() * total;
  for (const t of list) {
    r -= t.weight;
    if (r <= 0) return t;
  }
  return list[list.length - 1];
}

/** Towers rise toward the middle of downtown. @param {ReturnType<typeof makeRng>} rng @param {LotType} t @param {number} core */
function heightFor(rng, t, core) {
  if (t.kind === 'tower') return t.h[0] + (t.h[1] - t.h[0]) * Math.min(1, rng.next() * (0.35 + 0.9 * core));
  return rng.range(t.h[0], t.h[1]);
}

/**
 * @param {ReturnType<typeof makeRng>} rng @param {LotType} t @param {number} x @param {number} z
 * @param {number} yaw @param {number} w @param {number} d @param {number} h
 * @returns {Building}
 */
function makeBuilding(rng, t, x, z, yaw, w, d, h) {
  const signs = t.kind === 'block' || t.kind === 'tower' || t.kind === 'apartment';
  /** @type {Building} */
  const b = {
    x, z, y: 0, yaw, w, d, h,
    kind: t.kind,
    roof: t.roof || 'flat',
    seed: rng.int(0, 1e6),
    sign: signs && rng.chance(t.kind === 'apartment' ? 0.15 : 0.45) ? rng.int(0, 7) : -1,
  };
  if (t.kind === 'shop') b.sign = rng.int(0, 7);
  if (t.kind === 'parking') {
    // Bays 2.5 m wide in rows 5 m deep from the back of the lot; most of them taken.
    b.cars = [];
    const bays = Math.floor((w - 1) / 2.5);
    const rows = Math.min(2, Math.floor((d - 5) / 5));
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < bays; i++) {
        if (!rng.chance(0.8)) continue;
        b.cars.push({ u: -w / 2 + 0.5 + 2.5 * (i + 0.5), v: -d / 2 + 2.6 + r * 5.5 });
      }
    }
  }
  if (t.kind === 'garden') makeGarden(rng, b);
  if (t.kind === 'yard') makeYard(rng, b);
  return b;
}

/** Half the size of what stands in a park to play on, by kind: a slide, a swing, two spring riders. */
const PLAY_BOX = [[0.45, 1.4], [1.45, 0.55], [1.0, 0.45]];

/** What to play on a park has and where, as far from its trees as there is room; null for a flower bed. @param {Building} b @returns {{ kind: number, u: number, v: number } | null} */
export function playAt(b) {
  if (b.seed % 5 > 2) return null;
  const kind = b.seed % 5;
  const [hx, hz] = PLAY_BOX[kind];
  let best = null;
  let room = 1.5;
  for (const u of [-1, 1]) for (const v of [-0.4, 0.15]) {
    const at = { kind, u: u * (b.w / 2 - 1.1 - hx), v: v * b.d };
    if (Math.abs(at.v) + hz > b.d / 2 - 0.9 || (b.bench && at.v < 0)) continue;
    const free = Math.min(...[...(b.trees ?? []), ...(b.stones ?? [])].map((o) => Math.hypot(o.u - at.u, o.v - at.v)), 9);
    if (free > room) [best, room] = [at, free];
  }
  return best;
}

/** @param {ReturnType<typeof makeRng>} rng @param {Building} b */
function makeGarden(rng, b) {
  const hw = b.w / 2;
  const hd = b.d / 2;
  const nTrees = rng.chance(0.55) ? 2 : 1;
  /** @type {{ u: number, v: number, s: number, kind: number }[]} */
  const trees = [];
  for (let i = 0; i < 16 && trees.length < nTrees; i++) {
    const u = rng.range(-hw + 1.8, hw - 1.8);
    const v = rng.range(-hd + 1.8, hd - 1.4);
    if (trees.some((tr) => Math.hypot(tr.u - u, tr.v - v) < 2.8)) continue;
    trees.push({ u, v, s: rng.range(0.85, 1.25), kind: rng.int(0, 1) });
  }
  b.trees = trees;
  if (rng.chance(0.55)) {
    b.bench = { u: rng.range(-hw * 0.35, hw * 0.35), v: hd - 1.5, alongZ: false };
  } else {
    const nStones = rng.int(2, 3);
    b.stones = [];
    for (let i = 0; i < nStones; i++) {
      b.stones.push({ u: rng.range(-hw + 1.5, hw - 1.5), v: rng.range(-hd + 1.5, hd - 1.2), s: rng.range(0.35, 0.7) });
    }
  }
}

/** @param {ReturnType<typeof makeRng>} rng @param {Building} b */
function makeYard(rng, b) {
  const slotsX = Math.floor((b.w - 0.5) / 6.4) * Math.floor((b.d - 0.5) / 2.8);
  const slotsZ = Math.floor((b.w - 0.5) / 2.8) * Math.floor((b.d - 0.5) / 6.4);
  const alongZ = slotsZ > slotsX || (slotsZ === slotsX && rng.chance(0.5));
  const sw = alongZ ? CONTAINER_WID : CONTAINER_LEN;
  const sd = alongZ ? CONTAINER_LEN : CONTAINER_WID;
  const gapU = alongZ ? 0.36 : 0.3;
  const gapV = alongZ ? 0.3 : 0.36;
  const cols = Math.max(1, Math.floor((b.w - 0.4 + gapU) / (sw + gapU)));
  const rows = Math.max(1, Math.floor((b.d - 0.4 + gapV) / (sd + gapV)));
  /** @type {{ u: number, v: number }[]} */
  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        u: -(cols * sw + (cols - 1) * gapU) / 2 + sw / 2 + c * (sw + gapU),
        v: -(rows * sd + (rows - 1) * gapV) / 2 + sd / 2 + r * (sd + gapV),
      });
    }
  }
  for (let i = slots.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = slots[i];
    slots[i] = slots[j];
    slots[j] = tmp;
  }
  const total = rng.int(2, 5);
  const minGround = Math.ceil(total / 2);
  const maxGround = Math.min(slots.length, total);
  const groundCount = rng.int(Math.min(minGround, maxGround), maxGround);
  /** @type {NonNullable<Building['containers']>} */
  const containers = [];
  for (let i = 0; i < groundCount; i++) {
    containers.push({ u: slots[i].u, v: slots[i].v, y: 0, h: CONTAINER_H, alongZ, color: CONTAINER_TINTS[rng.int(0, CONTAINER_TINTS.length - 1)] });
  }
  const stackCount = total - groundCount;
  for (let i = 0; i < stackCount; i++) {
    const base = containers[i % groundCount];
    containers.push({ u: base.u, v: base.v, y: CONTAINER_H, h: CONTAINER_H, alongZ, color: CONTAINER_TINTS[rng.int(0, CONTAINER_TINTS.length - 1)] });
  }
  b.containers = containers;
  /** @type {NonNullable<Building['yardProps']>} */
  const yardProps = [];
  const free = slots.slice(groundCount);
  if (free.length) {
    yardProps.push({ u: free[0].u, v: free[0].v, kind: 'pallet' });
    if (free.length > 1) yardProps.push({ u: free[1].u, v: free[1].v, kind: 'pallet' });
    const dPos = free.length > 2 ? free[2] : free[0];
    yardProps.push({ u: dPos.u + (free.length > 2 ? -0.4 : 1.0), v: dPos.v + 0.3, kind: 'drum', color: rng.chance(0.5) ? 0x365878 : 0x8c3426 });
    if (rng.chance(0.6)) yardProps.push({ u: dPos.u + (free.length > 2 ? 0.4 : 1.65), v: dPos.v + 0.1, kind: 'drum', color: 0x365878 });
  } else {
    const hw = b.w / 2;
    const hd = b.d / 2;
    yardProps.push({ u: -hw + 0.9, v: hd - 0.8, kind: 'drum', color: 0x365878 });
  }
  b.yardProps = yardProps;
}

/** Spatial index of street and arterial road samples for yaw lookup and wall relief checks. @param {import('./ground.js').Ground} ground */
function buildStreetIndex(ground) {
  /** @type {Map<number, number[]>} */
  const cells = new Map();
  const key = (cx, cz) => cx * 50021 + cz;
  for (const road of ground.roads.roads) {
    const cls = road.def.cls || 'street';
    if (road.surface !== 'asphalt' || (cls !== 'street' && cls !== 'arterial')) continue;
    const p = road.path;
    for (let s = 0; s <= p.length; s += 4) {
      const at = Math.min(s, p.length);
      if (road.liftAt(at) > 0.5) continue;
      const q = p.sample(at);
      const k = key(Math.floor(q.x / STREET_GRID), Math.floor(q.z / STREET_GRID));
      let list = cells.get(k);
      if (!list) cells.set(k, (list = []));
      list.push(q.x, q.z, road.hwAt(at));
    }
  }
  /**
   * Nearest street point within `maxDist` of `(x, z)` (by centerline for `yaw`, or by edge when `byEdge`).
   * @param {number} x @param {number} z @param {number} maxDist @param {boolean} [byEdge]
   */
  const nearest = (x, z, maxDist, byEdge = false, nx = 0, nz = 0, minDot = -2) => {
    const cx = Math.floor(x / STREET_GRID);
    const cz = Math.floor(z / STREET_GRID);
    const maxR = Math.ceil((maxDist + (byEdge ? 10 : 0)) / STREET_GRID);
    let best = maxDist;
    let bx = 0;
    let bz = 0;
    let found = false;
    for (let r = 0; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const list = cells.get(key(cx + dx, cz + dz));
          if (!list) continue;
          for (let i = 0; i < list.length; i += 3) {
            const ddx = list[i] - x;
            const ddz = list[i + 1] - z;
            const raw = Math.hypot(ddx, ddz);
            if (minDot > -1 && raw > 1e-4 && (ddx * nx + ddz * nz) / raw <= minDot) continue;
            const d = raw - (byEdge ? list[i + 2] : 0);
            if (d < best) {
              best = d;
              bx = list[i];
              bz = list[i + 1];
              found = true;
            }
          }
        }
      }
      if (found && r * STREET_GRID > best + STREET_GRID) break;
    }
    return found ? { x: bx, z: bz, dist: best } : null;
  };
  return { nearest };
}

/** @param {string} s */
function hashId(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** @param {Building} b @param {number} x @param {number} z */
function containsPoint(b, x, z) {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const dx = x - b.x;
  const dz = z - b.z;
  return Math.abs(dx * c - dz * s) <= b.w / 2 + 0.05 && Math.abs(dx * s + dz * c) <= b.d / 2 + 0.05;
}

/** @param {Building} b @param {ReturnType<typeof buildStreetIndex>} streets @param {(x: number, z: number, r: number) => Building[]} neighbors @param {number} maxDist @returns {[boolean, boolean]} */
function cornerSides(b, streets, neighbors, maxDist) {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  /** @param {number} side */
  const check = (side) => {
    const u = side * (b.w / 2);
    const nx = side * c;
    const nz = -side * s;
    for (const frac of [-0.25, 0, 0.25]) {
      const v = frac * b.d;
      const sx = b.x + u * c + v * s;
      const sz = b.z - u * s + v * c;
      const near = streets.nearest(sx, sz, maxDist, true, nx, nz, 0.65);
      if (!near) continue;
      const dx = near.x - sx;
      const dz = near.z - sz;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) return true;
      const ux = dx / len;
      const uz = dz / len;
      const reach = Math.max(0.5, near.dist);
      const nearBuildings = neighbors(sx + ux * reach * 0.5, sz + uz * reach * 0.5, maxDist + 20);
      let blocked = false;
      for (let t = 0.6; t < reach; t += 0.8) {
        const px = sx + ux * t;
        const pz = sz + uz * t;
        if (nearBuildings.some((o) => o !== b && !FLAT_KINDS.has(o.kind) && containsPoint(o, px, pz))) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return true;
    }
    return false;
  };
  return [check(-1), check(1)];
}

/** @param {Building} b @param {ReturnType<typeof buildStreetIndex>} streets @param {number} maxDist @returns {[boolean, boolean]} */
function streetSides(b, streets, maxDist) {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const n = Math.max(2, Math.ceil(b.d / 6));
  /** @param {number} side */
  const check = (side) => {
    const u = side * (b.w / 2);
    for (let i = 0; i <= n; i++) {
      const v = -b.d / 2 + (i / n) * b.d;
      if (streets.nearest(b.x + u * c + v * s, b.z - u * s + v * c, maxDist, true)) return true;
    }
    return false;
  };
  return [check(-1), check(1)];
}

/**
 * Fills bare paved ground behind the street rows on a 13 m lattice, evenly capped at `FILL_CAP`.
 * @param {import('./ground.js').Ground} ground @param {RoadMask} mask
 * @param {ReturnType<typeof buildStreetIndex>} streets
 * @param {(b: Building, maxSlope?: number) => boolean} fits
 * @param {(b: Building) => void} add @param {(x: number, z: number, r: number) => Building[]} neighbors
 * @param {BakeLight[]} lights @param {number[][]} signColors @param {Set<string>} isolated
 */
function fillBareBlocks(ground, mask, streets, fits, add, neighbors, lights, signColors, isolated) {
  const quarters = /** @type {{ id: string, style: string, polygon: number[][], keep: number[][] }[]} */ (/** @type {any} */ (layout).QUARTERS || []);
  const quarterStyles = new Set(quarters.map((q) => q.style));
  const runFill = (rng, x0, x1, z0, z1, accept) => {
    /** @type {{ x: number, z: number, style: string, yaw: number }[]} */
    const cands = [];
    for (let z = z0; z <= z1; z += FILL_CELL) {
      for (let x = x0; x <= x1; x += FILL_CELL) {
        if (!ground.pavedAt(x, z)) continue;
        const pre = cityStyle(x, z);
        if (pre && !accept(pre)) continue;
        const px = x + rng.range(-FILL_JITTER, FILL_JITTER);
        const pz = z + rng.range(-FILL_JITTER, FILL_JITTER);
        if (!ground.pavedAt(px, pz) || mask.at(px, pz)) continue;
        const style = cityStyle(px, pz);
        if (!style || !accept(style)) continue;
        if (rng.chance(FILL_EMPTY)) continue;
        const near = streets.nearest(px, pz, FILL_STREET_MAX);
        if (!near) continue;
        cands.push({ x: px, z: pz, style, yaw: Math.atan2(near.x - px, near.z - pz) });
      }
    }
    for (let i = cands.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = cands[i];
      cands[i] = cands[j];
      cands[j] = tmp;
    }
    let added = 0;
    for (const cand of cands) {
      if (added >= FILL_CAP) break;
      const pool = [...(FILL_STYLES[cand.style] || FILL_STYLES.residential)];
      for (let attempt = 0; attempt < 3 && pool.length; attempt++) {
        const pick = pickType(rng, pool, false);
        pool.splice(pool.indexOf(pick), 1);
        const w = rng.range(pick.w[0], pick.w[1]);
        const d = pick.kind === 'garden' ? w : rng.range(pick.d[0], pick.d[1]);
        const h = rng.range(pick.h[0], pick.h[1]);
        const b = makeBuilding(rng, pick, cand.x, cand.z, cand.yaw, w, d, h);
        b.sign = -1;
        if (pick.kind === 'store') {
          const owner = neighbors(b.x, b.z, 30).find((o) => o.kind !== 'store' && !FLAT_KINDS.has(o.kind) && Math.hypot(o.x - b.x, o.z - b.z) < Math.max(o.w, o.d) / 2 + 6);
          if (!owner) continue;
          b.yaw = owner.yaw;
        }
        if (!fits(b, pick.kind === 'garden' ? 0.45 : pick.kind === 'house' ? 3 : FILL_SLOPE)) continue;
        add(b);
        if (b.kind === 'yard' || b.kind === 'garden') light(b, -Math.sin(b.yaw), -Math.cos(b.yaw), lights, signColors);
        added++;
        break;
      }
    }
  };
  const fillQuarter = (/** @type {{ id: string, style: string, polygon: number[][], keep: number[][] }} */ q) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of q.polygon) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const snap = (v, floor) => -WORLD_HALF + (floor ? Math.floor((v + WORLD_HALF) / FILL_CELL) : Math.ceil((v + WORLD_HALF) / FILL_CELL)) * FILL_CELL;
    runFill(
      makeRng(SEED ^ 0xf111 ^ hashId(q.id)),
      snap(minX - FILL_JITTER - FILL_CELL, true),
      snap(maxX + FILL_JITTER + FILL_CELL, false),
      snap(minZ - FILL_JITTER - FILL_CELL, true),
      snap(maxZ + FILL_JITTER + FILL_CELL, false),
      (style) => style === q.style,
    );
  };
  for (const q of quarters) if (isolated.has(q.style)) fillQuarter(q);
  runFill(makeRng(SEED ^ 0xf111), -WORLD_HALF, WORLD_HALF, -WORLD_HALF, WORLD_HALF, (style) => !quarterStyles.has(style));
  for (const q of quarters) if (!isolated.has(q.style)) fillQuarter(q);
}

/** The light a building throws on the street: a konbini's front, a sign's glow, a garage's lamp. */
function light(b, ax, az, lights, signColors) {
  if (isHanamachiHome(b)) {
    lights.push(...homeLights(b));
    return;
  }
  if (isHanbitHome(b)) {
    lights.push(...homeLights(b));
    return;
  }
  if (isTalaHome(b)) {
    lights.push(...homeLights(b));
    return;
  }
  if (isTangHome(b)) {
    if ((b.seed >>> 0) % 3 === 0) lights.push(...homeLights(b));
    return;
  }
  const fx = b.x - ax * (b.d / 2 + 1.2);
  const fz = b.z - az * (b.d / 2 + 1.2);
  if (b.kind === 'konbini') lights.push({ x: fx, y: b.y + 2.5, z: fz, c: [1.8, 2.0, 2.0], range: 15 });
  else if (b.kind === 'garage') lights.push({ x: fx, y: b.y + 4.2, z: fz, c: [1.5, 1.45, 1.2], range: 11 });
  else if (b.kind === 'warehouse') lights.push({ x: fx, y: b.y + 4.2, z: fz, c: [1.3, 1.2, 0.95], range: 11 });
  else if (b.kind === 'yard') {
    if (b.seed % 3 === 0) lights.push({ x: fx, y: b.y + 5, z: fz, c: [1.0, 0.85, 0.55], range: 14 });
  } else if (b.kind === 'garden') {
    if (b.seed % 2 === 0) lights.push({ x: fx, y: b.y + 1, z: fz, c: [0.7, 0.5, 0.25], range: 7 });
  } else if (b.kind === 'shop') lights.push({ x: fx, y: b.y + 2.6, z: fz, c: [1.6, 1.4, 1.05], range: 9 });
  else if (b.kind === 'walkup') lights.push({ x: fx + ax * 0.6, y: b.y + 3.4, z: fz + az * 0.6, c: [1.1, 1.05, 0.85], range: 8 });
  else if (b.kind === 'parking') lights.push({ x: b.x, y: b.y + 5, z: b.z, c: [1.3, 1.4, 1.6], range: 12 });
  else if (b.kind === 'machiya' && b.seed % 3 === 0) lights.push({ x: fx, y: b.y + 2.2, z: fz, c: [1.0, 0.36, 0.22], range: 4.5 });
  else if (b.sign >= 0) lights.push({ x: fx, y: b.y + 4, z: fz, c: signColors[b.sign % signColors.length], range: 7 });
  else if (b.kind === 'block' || b.kind === 'tower' || b.kind === 'apartment') {
    lights.push({ x: fx, y: b.y + 3.0, z: fz, c: [0.9, 0.85, 0.7], range: 7 });
  }
}

/** Do two oriented footprints overlap (with the gap between buildings)? @param {Building} a @param {Building} b */
function overlap(a, b) {
  const pad = a.kind === 'tang' && b.kind === 'tang' ? 0.02 : GAP;
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2 + pad) return false;
  for (const box of [a, b]) {
    const c = Math.cos(box.yaw);
    const s = Math.sin(box.yaw);
    for (const [ux, uz] of [[c, -s], [s, c]]) {
      const pa = project(a, ux, uz);
      const pb = project(b, ux, uz);
      if (pa[1] + pad / 2 <= pb[0] - pad / 2 || pb[1] + pad / 2 <= pa[0] - pad / 2) return false;
    }
  }
  return true;
}

/** Interval of a footprint projected on an axis. @param {Building} b @param {number} ux @param {number} uz */
function project(b, ux, uz) {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const center = b.x * ux + b.z * uz;
  const r = Math.abs((b.w / 2) * (c * ux - s * uz)) + Math.abs((b.d / 2) * (s * ux + c * uz));
  return [center - r, center + r];
}
