/**
 * Where the trees go. All open ground is wood: a dense belt along every road, thinner behind it, thinnest where only
 * the far hills show. What grows is told by the place: black pine along the shore, birch round the lake, bamboo
 * by the hamlets, cedar plantations in rows on the hillsides with patches of autumn wood between them, and mixed autumn wood on
 * the plains. Shrubs, ferns and saplings close the wood's edge. Pure: no three.js.
 */

import * as layout from './layout.js';
import { VISTAS as KUROSHIO_VISTAS } from './kuroshio/design.mjs';
import { inland } from './island.js';
import { HAMLETS } from './fields.js';
import { zoneAt } from './zones.js';
import { STAKEOUTS } from './stakeouts.js';
import { nearPortal, padDistance } from './ground.js';
import { ALPINE, bareAt, pisteAt } from './alpine.js';
import { makeRng, fbm, valueNoise } from '../core/rng.js';

const { LAKES, WATER_LEVEL, WORLD_HALF, SEED } = layout;

/** @typedef {{ x: number, y: number, z: number, s: number, kind: number, tint: number, hue: number }} Tree */
/** @typedef {import('./ground.js').Ground} Ground */

/** Species, in the order the mesh builder indexes them. */
export const TREE = { spruce: 0, broadleaf: 1, sugi: 2, birch: 3, maple: 4, pine: 5, bamboo: 6, shrub: 7, snag: 8 };
export const TREE_COUNT = 9;
/** Height in meters of a tree of size 1 by species, then the street zelkova and ginkgo. */
export const TREE_TALL = [17, 12.5, 20, 13, 12, 11.5, 11.5, 2, 13, 12, 12.6];
/** Trunk collider radius in meters per species. 0 means the car drives through (shrubs). */
export const TREE_RADIUS = [0.35, 0.4, 0.42, 0.25, 0.35, 0.4, 0.9, 0, 0.35];
/** Half the crown's width in meters at size 1, by species. */
export const TREE_REACH = [4.2, 5.2, 3.6, 3.2, 5.2, 5.2, 3.8, 1.9, 3];

/** Size range per species. */
const SIZE = [[0.82, 1.17], [0.82, 1.2], [0.8, 1.2], [0.86, 1.15], [0.84, 1.2], [0.8, 1.2], [0.85, 1.15], [0.75, 1.35], [0.7, 1.05]];
/** One tree in eight is young, this much of its full size. */
const YOUNG = [0.35, 0.6];

/** Weights per species: spruce, broadleaf, sugi, birch, maple, pine, bamboo, shrub, snag. */
const HABITAT = {
  plain: [0.05, 0.36, 0.08, 0.12, 0.24, 0.05, 0.03, 0.06, 0.01],
  patch: [0.1, 0.42, 0.04, 0.12, 0.26, 0.03, 0, 0.03, 0],
  cedars: [0.02, 0.03, 0.92, 0, 0, 0, 0, 0, 0.03],
  high: [0.52, 0.04, 0.1, 0.16, 0.02, 0.06, 0, 0.02, 0.08],
  alpine: [0.8, 0, 0, 0.08, 0, 0.09, 0, 0, 0.03],
  shore: [0, 0.1, 0, 0.02, 0.02, 0.72, 0.02, 0.12, 0],
  lake: [0.04, 0.12, 0, 0.54, 0.14, 0, 0.04, 0.12, 0],
  hamlet: [0, 0.1, 0.04, 0, 0.1, 0, 0.72, 0.04, 0],
};
/** The kinds of a sapling at the wood's edge. */
const SAPLINGS = [TREE.broadleaf, TREE.maple, TREE.birch, TREE.sugi];

/** Within this many meters of the shore the trees are coastal: mostly black pine. */
const SHORE = 130;
/** Edge of the dense belt and of the thinner wood behind it, meters from the nearest road's edge. */
const BELT = 40;
const BEHIND = 300;
/** Meters between trees in the belt, behind it, and beyond. */
const STEP = [5.3, 9, 14];
/** Meters from a road's edge to the nearest trunk: a fence stands at 3 m (5 m by a gravel track) and the trees 2.5 m behind it. */
const OFF_ROAD = 5.5;
const OFF_TRACK = 7.5;
/** Meters between a fence line and the nearest trunk, and between a dirt yard's edge and the wood. */
const OFF_FENCE = 1.2;
const YARD_EDGE = 3;
/** Cells of the fence index, meters. */
const FCELL = 8;
/** Past this many meters from every road, yard and lot nothing drives on a map with fences, so a trunk needs no collider. */
const SOLID = 12;
/** The sea stays open from a vista this far; only trees under the eye stand in it. */
const VISTA_CLEAR = 400;

/** Only Kuroshio has hamlets, vistas and fences; the old island, kept for the tests, has none and is open to cars everywhere. */
const FENCED = HAMLETS.length > 0;
/** Coast roads of Kuroshio whose seaward wood opens wherever the sea is within `reach`: `long` of every `each` meters, long enough that one sees it ahead and not only beside the car. */
export const SEA_ROADS = ['umi', 'misaki', 'shima', 'ohashi'];
export const SEA_VIEW = { reach: 150, each: 700, long: 540 };
const VISTAS = FENCED ? KUROSHIO_VISTAS : [];
/** Where a police car waits beside the road, on the old island only. */
const WAITING = FENCED ? [] : STAKEOUTS;

/** @param {number[]} w @param {number} u in [0, 1) */
function pickWeighted(w, u) {
  let sum = 0;
  for (const v of w) sum += v;
  let t = u * sum;
  for (let i = 0; i < w.length; i++) {
    t -= w[i];
    if (t < 0) return i;
  }
  return w.length - 1;
}

/** @param {number} x @param {number} z @param {number} h @param {number} slope */
function habitat(x, z, h, slope) {
  for (const lake of LAKES) if (Math.hypot(x - lake.x, z - lake.z) < lake.r + 110) return HABITAT.lake;
  for (const v of HAMLETS) if (Math.hypot(x - v.at[0], z - v.at[1]) < v.r + 80 && valueNoise(x * 0.02, z * 0.02, 21) > 0.52) return HABITAT.hamlet;
  if (inland(x, z) < SHORE) return HABITAT.shore;
  if (h > 230) return ALPINE && h > 262 ? HABITAT.alpine : HABITAT.high;
  const cedarForest = zoneAt(x, z)?.id === 'forest';
  if (!cedarForest && slope < 0.13 && h < 45) return HABITAT.plain;
  return valueNoise(x * 0.0065, z * 0.0065, 63) < (cedarForest ? 0.78 : 0.6) ? HABITAT.cedars : HABITAT.patch;
}

/** Cells of the road distance grid, meters. */
const DCELL = 8;

/**
 * Meters from every cell of a coarse grid to the edge of the nearest road, right to about 5 m: which belt a spot is in,
 * without asking the roads at half a million spots.
 * @param {Ground} ground
 * @returns {(x: number, z: number) => number}
 */
function roadDistance(ground) {
  const n = Math.ceil((WORLD_HALF * 2) / DCELL) + 1;
  const d = new Float32Array(n * n).fill(1e6);
  const put = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ v) => {
    const i = Math.round((x + WORLD_HALF) / DCELL);
    const j = Math.round((z + WORLD_HALF) / DCELL);
    if (i >= 0 && j >= 0 && i < n && j < n && v < d[j * n + i]) d[j * n + i] = v;
  };
  for (const r of ground.roads.roads) for (let k = 0; k < r.path.n; k += 2) {
    if (r.bores.length && r.boreAt(k * r.path.step)) continue;
    put(r.path.x[k], r.path.z[k], -r.hwAt(k * r.path.step) - r.walk);
  }
  for (const p of ground.flats) {
    for (let a = -p.hw; a <= p.hw; a += DCELL) for (let b = -p.hd; b <= p.hd; b += DCELL) put(p.cx + p.ux * a + p.vx * b, p.cz + p.uz * a + p.vz * b, 0);
  }
  const side = DCELL;
  const diag = DCELL * Math.SQRT2;
  for (const dir of [1, -1]) {
    for (let jj = 0; jj < n; jj++) {
      const j = dir > 0 ? jj : n - 1 - jj;
      for (let ii = 0; ii < n; ii++) {
        const i = dir > 0 ? ii : n - 1 - ii;
        const k = j * n + i;
        const back = i - dir >= 0 && i - dir < n;
        const ahead = i + dir >= 0 && i + dir < n;
        let v = d[k];
        if (back) v = Math.min(v, d[k - dir] + side);
        if (j - dir >= 0 && j - dir < n) {
          v = Math.min(v, d[k - dir * n] + side);
          if (back) v = Math.min(v, d[k - dir * n - dir] + diag);
          if (ahead) v = Math.min(v, d[k - dir * n + dir] + diag);
        }
        d[k] = v;
      }
    }
  }
  return (x, z) => d[Math.round((z + WORLD_HALF) / DCELL) * n + Math.round((x + WORLD_HALF) / DCELL)];
}

/**
 * Everything planted in the open country. Colliders are appended to `circles`.
 * @param {Ground} ground
 * @param {{ x: number, z: number, w: number, d: number }[]} buildings
 * @param {{ x: number, z: number, r: number }[]} circles
 * @param {(ground: Ground, x: number, z: number, margin: number) => boolean} clear true off every field, landmark, road skirt and pad by `margin`
 * @param {Pick<import('./fences.js').FenceResult, 'steps' | 'yards'>} fences the trees keep `OFF_FENCE` from the fences and out of the yards
 */
export function placeForest(ground, buildings, circles, clear, fences) {
  /** @type {Tree[]} */
  const out = [];
  const hf = ground.hf;
  const dist = roadDistance(ground);
  const rng = makeRng(SEED ^ 0x7ee5);

  const BCELL = 64;
  /** @type {Map<number, typeof buildings>} */
  const bgrid = new Map();
  for (const b of buildings) {
    const key = Math.floor(b.x / BCELL) * 100003 + Math.floor(b.z / BCELL);
    const list = bgrid.get(key);
    if (list) list.push(b);
    else bgrid.set(key, [b]);
  }
  const nearBuilding = (/** @type {number} */ x, /** @type {number} */ z) => {
    const cx = Math.floor(x / BCELL);
    const cz = Math.floor(z / BCELL);
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const list = bgrid.get(i * 100003 + j);
        if (list) for (const b of list) if (Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) * 0.6 + 4.5) return true;
      }
    }
    return false;
  };
  const views = VISTAS.map((v) => {
    const road = /** @type {import('./roads.js').Road} */ (ground.roads.byId.get(v.road) ?? ground.roads.byId.get(`${v.road}-f`));
    const eye = road.heightAt(road.path.nearest(v.at[0], v.at[1]).s) + 1.2;
    return { x: v.at[0], z: v.at[1], fx: Math.sin(v.yaw), fz: Math.cos(v.yaw), cos: Math.cos(v.half), reach: Math.min(v.reach, VISTA_CLEAR), eye };
  });
  /** True when a tree with its top at `top` would stand in the view of a vista. */
  const blocksView = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ top) => views.some((v) => {
    const dx = x - v.x;
    const dz = z - v.z;
    const r = Math.hypot(dx, dz);
    return r < v.reach && top > v.eye && dx * v.fx + dz * v.fz > v.cos * r;
  });
  /** @type {Map<number, import('./fences.js').FenceStep[]>} */
  const fgrid = new Map();
  for (const f of fences.steps) {
    for (let i = Math.floor((Math.min(f.ax, f.bx) - OFF_FENCE) / FCELL); i <= Math.floor((Math.max(f.ax, f.bx) + OFF_FENCE) / FCELL); i++) {
      for (let j = Math.floor((Math.min(f.az, f.bz) - OFF_FENCE) / FCELL); j <= Math.floor((Math.max(f.az, f.bz) + OFF_FENCE) / FCELL); j++) {
        const list = fgrid.get(i * 100003 + j);
        if (list) list.push(f);
        else fgrid.set(i * 100003 + j, [f]);
      }
    }
  }
  const nearFence = (/** @type {number} */ x, /** @type {number} */ z) =>
    !!fgrid.get(Math.floor(x / FCELL) * 100003 + Math.floor(z / FCELL))?.some((f) => {
      const ux = f.bx - f.ax;
      const uz = f.bz - f.az;
      const t = Math.min(1, Math.max(0, ((x - f.ax) * ux + (z - f.az) * uz) / (f.len * f.len)));
      return Math.hypot(x - f.ax - ux * t, z - f.az - uz * t) < OFF_FENCE;
    });
  const inYard = (/** @type {number} */ x, /** @type {number} */ z) => fences.yards.some((y) => {
    const [dx, dz, c, s] = [x - y.x, z - y.z, Math.cos(y.yaw), Math.sin(y.yaw)];
    return Math.hypot((dx * c - dz * s) / (y.a + YARD_EDGE), (dx * s + dz * c) / (y.b + YARD_EDGE)) < 1;
  });
  /** Cells beside a road that are kept open for its view (`open` in its layout entry). */
  const glades = new Set();
  const cellOf = (/** @type {number} */ x, /** @type {number} */ z) => Math.floor(x / FCELL) * 100003 + Math.floor(z / FCELL);
  for (const { path, hw, def } of ground.roads.roads) {
    for (const o of def.open || []) {
      const side = o.side === 'left' ? 1 : -1;
      for (let s = o.from; s < Math.min(o.to, path.length); s += FCELL / 2) {
        const q = path.sample(s);
        // Ragged at its far edge, so the wood does not end in a line.
        const reach = o.reach * (0.7 + 0.5 * valueNoise(q.x * 0.02, q.z * 0.02, 66));
        for (let off = hw; off < reach; off += FCELL / 2) glades.add(cellOf(q.x + q.tz * off * side, q.z - q.tx * off * side));
      }
    }
  }
  if (FENCED) {
    for (const { id, path, hw } of ground.roads.roads) {
      const roadIdx = SEA_ROADS.indexOf(id);
      if (roadIdx < 0) continue;
      for (let s = 0; s < path.length; s += FCELL / 2) {
        const q = path.sample(s);
        for (const side of [1, -1]) {
          let off = -1;
          for (let d = 6; d <= SEA_VIEW.reach; d += 6) {
            if (inland(q.x + q.tz * (hw + d) * side, q.z - q.tx * (hw + d) * side) < 0) {
              off = d;
              break;
            }
          }
          if (off < 0) continue;
          const w0 = Math.floor(s / SEA_VIEW.each);
          let openAt = false;
          for (let w = w0 - 1; w <= w0 + 1; w++) {
            const start = w * SEA_VIEW.each + (valueNoise(w * 1.7 + roadIdx * 13.1, side * 5.3, 131) * 2 - 1) * 25;
            const end = w * SEA_VIEW.each + SEA_VIEW.long + (valueNoise(w * 1.7 + roadIdx * 13.1, side * 5.3 + 17.7, 137) * 2 - 1) * 25;
            if (s >= start && s < end) {
              openAt = true;
              break;
            }
          }
          if (!openAt) continue;
          for (let d = 0; d <= off; d += FCELL / 2) {
            glades.add(cellOf(q.x + q.tz * (hw + d) * side, q.z - q.tx * (hw + d) * side));
          }
          glades.add(cellOf(q.x + q.tz * (hw + off) * side, q.z - q.tx * (hw + off) * side));
        }
      }
    }
  }
  const paved = (/** @type {number} */ x, /** @type {number} */ z) => ground.terrainSurface(x, z) === 'concrete' || ground.pavedAt(x, z);
  const hit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 };

  /** The height of the ground at a spot where something may grow, or null. */
  const open = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ d, /** @type {number} */ offRoad) => {
    if (d < offRoad - 7 || inland(x, z) < 14) return null;
    if (ground.waters?.inSightWedge(x, z, 3)) return null;
    if (nearPortal(ground.portals, x, z)) return null;
    const h = hf.at(x, z);
    const surface = ground.terrainSurface(x, z);
    if (h < WATER_LEVEL + 0.8 || surface === 'sand' || surface === 'dirt') return null;
    if (surface === 'rock' && rng.chance(0.7)) return null;
    if (paved(x, z) || (d < 60 && (paved(x + 4, z) || paved(x - 4, z) || paved(x, z + 4) || paved(x, z - 4)))) return null;
    // The skirt past a road's edge is counted in by `clear`.
    if (!clear(ground, x, z, offRoad - 1.2)) return null;
    // `clear` knows a road's own width, `query` also where it widens for a toll plaza.
    if (d < 24 && ground.roads.query(x, z, hit, OFF_TRACK) && hit.edge < offRoad + (hit.road.surface === 'gravel' ? OFF_TRACK - OFF_ROAD : 0)) return null;
    if (glades.has(cellOf(x, z)) && !(offRoad < OFF_ROAD && rng.chance(0.25))) return null;
    if (nearFence(x, z) || inYard(x, z) || (ALPINE && pisteAt(x, z) > 0)) return null;
    if (WAITING.some((s) => Math.hypot(s.x - x, s.z - z) < 7)) return null;
    return nearBuilding(x, z) ? null : h;
  };
  const plant = (/** @type {number} */ kind, /** @type {number} */ x, /** @type {number} */ h, /** @type {number} */ z, /** @type {number} */ d, grow = 1) => {
    const [lo, hi] = SIZE[kind];
    // Up the mountain the wood opens, shrinks and ends; what stands highest is larch, gold in autumn, and low pine.
    const bare = bareAt(x, z, h);
    if (bare && rng.next() < bare * 1.15) return;
    if (bare) grow *= 1 - 0.55 * bare;
    const larch = ALPINE && kind === TREE.spruce && h > 200 && valueNoise(x * 0.012, z * 0.012, 65) + (h - 260) * 0.004 > 0.42;
    const s = rng.range(lo, hi) * grow;
    if (blocksView(x, z, h + TREE_TALL[kind] * s)) return;
    out.push({ x, y: h - 0.2, z, s, kind, tint: rng.range(0.8, 1.15), hue: rng.next() + (larch ? 1 : 0) });
    if (TREE_RADIUS[kind] && (!FENCED || (d < SOLID + 14 && nearDriven(x, z)) || (d < 54 && unfenced(x, z)))) circles.push({ x, z, r: TREE_RADIUS[kind] * s });
  };
  const nearDriven = (/** @type {number} */ x, /** @type {number} */ z) =>
    ground.roads.query(x, z, hit, SOLID, -Infinity, Infinity) || ground.flats.some((p) => padDistance(p, x, z) < SOLID);

  /** Whether nothing keeps a car from driving there from the nearest road. */
  const unfenced = (/** @type {number} */ x, /** @type {number} */ z) => {
    if (!ground.roads.query(x, z, hit, 40, -Infinity, Infinity)) return false;
    const q = hit.road.path.sample(hit.s);
    const len = Math.hypot(q.x - x, q.z - z);
    for (let u = 0; u < len; u += 2) if (nearFence(x + ((q.x - x) * u) / len, z + ((q.z - z) * u) / len)) return false;
    return true;
  };

  const lim = WORLD_HALF - 15;
  STEP.forEach((step, belt) => {
    for (let gz = -lim; gz < lim; gz += step) {
      for (let gx = -lim; gx < lim; gx += step) {
        const d = dist(gx, gz);
        if (belt !== (d < BELT ? 0 : d < BEHIND ? 1 : 2) || inland(gx, gz) < 5) continue;
        const e = 6;
        const slope = Math.hypot(hf.at(gx + e, gz) - hf.at(gx - e, gz), hf.at(gx, gz + e) - hf.at(gx, gz - e)) / (2 * e);
        const weights = habitat(gx, gz, hf.at(gx, gz), slope);
        const jitter = weights === HABITAT.cedars ? 0.09 : 0.36;
        const x = gx + rng.range(-jitter, jitter) * step;
        const z = gz + rng.range(-jitter, jitter) * step;
        // Single clearings, and a wood that is nowhere quite even.
        if (fbm(x * 0.009, z * 0.009, 77, 2) > 0.68 || rng.chance(0.07)) continue;
        const h = open(x, z, d, OFF_ROAD);
        if (h === null) continue;
        const stand = pickWeighted(weights, Math.min(0.9999, valueNoise(x * 0.03, z * 0.03, 64)));
        let kind = rng.chance(0.45) ? stand : pickWeighted(weights, rng.next());
        if (kind === TREE.shrub && belt) kind = TREE.broadleaf;
        plant(kind, x, h, z, d, kind !== TREE.shrub && rng.chance(0.125) ? rng.range(YOUNG[0], YOUNG[1]) : 1);
      }
    }
  });

  const under = 3.6;
  for (let gz = -lim; gz < lim; gz += under) {
    for (let gx = -lim; gx < lim; gx += under) {
      const d = dist(gx, gz);
      if (d > BELT || rng.next() > (d < 15 ? 0.5 : 0.13)) continue;
      const x = gx + rng.range(-1.5, 1.5);
      const z = gz + rng.range(-1.5, 1.5);
      const h = open(x, z, d, OFF_ROAD - 0.8);
      if (h === null) continue;
      if (rng.chance(0.13) && inland(x, z) > SHORE) plant(rng.pick(SAPLINGS), x, h, z, d, rng.range(0.22, 0.4));
      else plant(TREE.shrub, x, h, z, d);
    }
  }
  return out;
}
