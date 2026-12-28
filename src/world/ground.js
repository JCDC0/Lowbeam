/**
 * The ground the car drives on: carved heightfield + roads + flat pads (gas station
 * forecourts, the service park). One function, `ground(x, z)`, answers height and
 * surface for physics, props and the camera. Pure, no three.js.
 */

import { findJunctions, junctionSpans } from './junctions.js';
import { Heightfield, baseHeight } from './heightfield.js';
import { BORE, ELEVATED, RoadNetwork, SINK } from './roads.js';
import * as layout from './layout.js';
import { lerp, smoothstep } from '../core/mathx.js';
import { valueNoise } from '../core/rng.js';
import { buildWaters, fallSpec } from './waters.js';
import { attachRiverBridges, riverCrossings } from './river-bridges.js';

const { LOTS, ROADS, STATIONS, WATER_LEVEL, cityStyle } = layout;
/** Kuroshio's own: paved ground beside a road that is no lot, and how far from a street its city is paved. */
const APRONS = /** @type {any} */ (layout).APRONS || [];
const PORTS = /** @type {any[]} */ (/** @type {any} */ (layout).PORTS || []);
const TOWN_REACH = /** @type {any} */ (layout).TOWN_REACH || 0;
const markLandforms = /** @type {((ground: Ground) => void) | null} */ (/** @type {any} */ (layout).markLandforms || null);
const RIVERS = /** @type {any[]} */ (/** @type {any} */ (layout).RIVERS || []);
const LAKES = /** @type {any[]} */ (/** @type {any} */ (layout).LAKES || []);
const FALLS = /** @type {any[]} */ (/** @type {any} */ (layout).FALLS || []);

/** Terrain within this distance of a road edge is flattened to the road. Must exceed CELL * sqrt(2). */
export const FLAT = 9.5;
/** Then it blends back to nature over this distance. */
export const BLEND = 26;
/** Portal cutout rectangle (meters out, in, extra past `hw`) and prop clearance radius. */
export const PORTAL = { out: 8, in: 12, side: 2, clear: 22 };

/** @typedef {{ x: number, z: number, h: number, yaw: number, hw: number, road: import('./roads.js').Road, s: number }} Portal */

/**
 * Portal openings for every bore end in `roads`, with `yaw` pointing out of the mountain.
 * @param {RoadNetwork} roads
 * @returns {Portal[]}
 */
export function buildPortals(roads) {
  if (!roads.hasBores) return [];
  /** @type {Portal[]} */
  const out = [];
  for (const road of roads.roads) {
    for (const b of road.bores) {
      const pf = road.path.sample(b.from);
      out.push({ x: pf.x, z: pf.z, h: road.heightAt(b.from), yaw: Math.atan2(-pf.tx, -pf.tz), hw: road.hwAt(b.from), road, s: b.from });
      const pt = road.path.sample(b.to);
      out.push({ x: pt.x, z: pt.z, h: road.heightAt(b.to), yaw: Math.atan2(pt.tx, pt.tz), hw: road.hwAt(b.to), road, s: b.to });
    }
  }
  return out;
}

/**
 * Heightfield cell indices (`j * hf.n + i`) touching each portal rectangle (8 m before to 12 m
 * behind the portal, `hw + 2` to each side).
 * @param {Portal[]} portals @param {Heightfield} hf
 * @returns {Set<number>}
 */
export function buildHoles(portals, hf) {
  /** @type {Set<number>} */
  const holes = new Set();
  if (!portals.length) return holes;
  const maxCell = hf.n - 2;
  const halfCell = hf.cell * 0.5;
  for (const pt of portals) {
    const fx = Math.sin(pt.yaw);
    const fz = Math.cos(pt.yaw);
    const rx = Math.cos(pt.yaw);
    const rz = -Math.sin(pt.yaw);
    const hw = pt.hw + PORTAL.side;
    const midOff = (PORTAL.out - PORTAL.in) * 0.5;
    const hLen = (PORTAL.out + PORTAL.in) * 0.5;
    const mx = pt.x + fx * midOff;
    const mz = pt.z + fz * midOff;
    const extX = Math.abs(fx) * hLen + Math.abs(rx) * hw;
    const extZ = Math.abs(fz) * hLen + Math.abs(rz) * hw;
    const i0 = Math.max(0, Math.floor((mx - extX + hf.half) / hf.cell));
    const i1 = Math.min(maxCell, Math.floor((mx + extX + hf.half) / hf.cell));
    const j0 = Math.max(0, Math.floor((mz - extZ + hf.half) / hf.cell));
    const j1 = Math.min(maxCell, Math.floor((mz + extZ + hf.half) / hf.cell));
    for (let j = j0; j <= j1; j++) {
      const cz = hf.vz(j) + halfCell;
      for (let i = i0; i <= i1; i++) {
        const cx = hf.vx(i) + halfCell;
        const dx = cx - mx;
        const dz = cz - mz;
        const rf = Math.abs(rx) * halfCell + Math.abs(rz) * halfCell;
        const ff = Math.abs(fx) * halfCell + Math.abs(fz) * halfCell;
        if (Math.abs(dx * rx + dz * rz) > hw + rf) continue;
        if (Math.abs(dx * fx + dz * fz) > hLen + ff) continue;
        holes.add(j * hf.n + i);
      }
    }
  }
  return holes;
}

/** Whether `(x, z)` lies within `dist` meters of any portal center. @param {Portal[] | undefined} portals @param {number} x @param {number} z @param {number} [dist] */
export function nearPortal(portals, x, z, dist = PORTAL.clear) {
  if (!portals || !portals.length) return false;
  const d2 = dist * dist;
  for (const p of portals) {
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < d2) return true;
  }
  return false;
}

/**
 * Checks that natural ground above a bore and across each portal has at least `BORE.cover` meters.
 * @param {RoadNetwork} roads @param {(x: number, z: number) => number} naturalH
 * @returns {{ ok: boolean, minCover: number, worst: { road: string, s: number, d: number, cover: number } | null }}
 */
export function checkBoreCover(roads, naturalH) {
  let minCover = Infinity;
  let worst = null;
  for (const road of roads.roads) {
    for (const b of road.bores) {
      const steps = Math.max(1, Math.ceil((b.to - b.from) / 4));
      for (let k = 0; k <= steps; k++) {
        const s = b.from + ((b.to - b.from) * k) / steps;
        const q = road.path.sample(s);
        const h = road.heightAt(s);
        const hw = road.hwAt(s);
        const edge = k === 0 || k === steps;
        const across = edge ? [-hw, -hw * 0.5, 0, hw * 0.5, hw] : [-hw, 0, hw];
        for (const d of across) {
          const cover = naturalH(q.x + q.tz * d, q.z - q.tx * d) - h;
          if (cover < minCover) {
            minCover = cover;
            worst = { road: road.id, s, d, cover };
          }
        }
      }
    }
  }
  return { ok: minCover >= BORE.cover, minCover, worst };
}

/** Terrain surface codes stored per heightfield vertex. */
/** Terrain surfaces. `paved` is the town's ground between the sidewalks and the buildings: lots, yards, car parks. */
export const TERRAIN = { grass: 0, dirt: 1, rock: 2, sand: 3, paved: 4 };
const TERRAIN_NAMES = ['grass', 'dirt', 'rock', 'sand', 'concrete'];

/**
 * @typedef {{
 *   id: string, name: string, cx: number, cz: number, ux: number, uz: number,
 *   vx: number, vz: number, hw: number, hd: number, h: number, rise: number, level?: number, surface: string, breaker?: string, layby?: boolean,
 *   road: import('./roads.js').Road, s: number, station: any
 * }} Pad
 */

/**
 * A forecourt beside a road, climbing with it. `u` runs along the road, `v` points away from it.
 * @param {RoadNetwork} net @param {any} st @returns {Pad}
 */
export function makePad(net, st) {
  const road = net.byId.get(st.road);
  const hit = road.path.nearest(st.near[0], st.near[1]);
  const p = road.path.sample(hit.s);
  const sign = st.side === 'left' ? 1 : -1;
  const vx = p.tz * sign;
  const vz = -p.tx * sign;
  const hd = st.d / 2;
  const off = road.hw + road.walk + 0.4 + hd;
  const [h0, h1] = [road.heightAt(hit.s - st.w / 2), road.heightAt(hit.s + st.w / 2)];
  return {
    id: st.id,
    name: st.name,
    cx: p.x + vx * off,
    cz: p.z + vz * off,
    ux: p.tx,
    uz: p.tz,
    vx,
    vz,
    hw: st.w / 2,
    hd,
    h: (h0 + h1) / 2,
    rise: (h1 - h0) / st.w,
    level: st.level,
    surface: 'concrete',
    road,
    s: hit.s,
    station: st,
  };
}

/**
 * @typedef {{
 *   id: string, name: string, jp: string, legacy?: boolean, top: number,
 *   x0: number, z0: number, ux: number, uz: number, vx: number, vz: number, len: number, depth: number,
 *   basin?: { depth: number, reach: number, pad: number, inner: number, seaZ?: number },
 * }} Quay
 */

/**
 * Local frame of a port quay polygon `[A0, B0, B1, A1]` where `A0 -> B0` is the landward edge
 * and `A0 -> A1` points seaward.
 * @param {any} p @returns {Quay}
 */
export function makeQuay(p) {
  const [a0, b0, , a1] = p.quay;
  const dx = b0[0] - a0[0];
  const dz = b0[1] - a0[1];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const vx0 = a1[0] - a0[0];
  const vz0 = a1[1] - a0[1];
  const depth = Math.hypot(vx0, vz0) || 1;
  return {
    id: p.id, name: p.name, jp: p.jp, legacy: !!p.legacy, top: p.top,
    x0: a0[0], z0: a0[1], ux, uz, vx: vx0 / depth, vz: vz0 / depth, len, depth,
    basin: p.basin,
  };
}

/**
 * Signed distance from `(x, z)` to a quay slab rectangle; negative inside.
 * @param {Quay} q @param {number} x @param {number} z
 */
export function quayDistance(q, x, z) {
  const dx = x - q.x0;
  const dz = z - q.z0;
  const a = Math.abs(dx * q.ux + dz * q.uz - q.len / 2) - q.len / 2;
  const b = Math.abs(dx * q.vx + dz * q.vz - q.depth / 2) - q.depth / 2;
  if (a <= 0 && b <= 0) return Math.max(a, b);
  return Math.hypot(Math.max(a, 0), Math.max(b, 0));
}

/** Whether `(x, z)` lies inside a quay slab with optional margin `m`. @param {Quay} q @param {number} x @param {number} z @param {number} [m] */
export function inQuay(q, x, z, m = 0) {
  const dx = x - q.x0;
  const dz = z - q.z0;
  const u = dx * q.ux + dz * q.uz;
  const v = dx * q.vx + dz * q.vz;
  return u >= -m && u <= q.len + m && v >= -m && v <= q.depth + m;
}

/** @param {Pad} pad */
export function padDistance(pad, x, z) {
  const dx = x - pad.cx;
  const dz = z - pad.cz;
  const a = Math.abs(dx * pad.ux + dz * pad.uz) - pad.hw;
  const b = Math.abs(dx * pad.vx + dz * pad.vz) - pad.hd;
  if (a <= 0 && b <= 0) return Math.max(a, b);
  return Math.hypot(Math.max(a, 0), Math.max(b, 0));
}

/**
 * The height of a pad under (x, z): it climbs with its road. One with a `level` (its `v`, meters from the pad's middle) carries a large
 * building there and is level from that line on back.
 * @param {Pad} pad @param {number} x @param {number} z
 */
export function padHeight(pad, x, z) {
  const dx = x - pad.cx;
  const dz = z - pad.cz;
  const climb = pad.rise * (dx * pad.ux + dz * pad.uz);
  return pad.h + (pad.level === undefined ? climb : climb * (1 - smoothstep(-pad.hd, pad.level, dx * pad.vx + dz * pad.vz)));
}

/** Side of the squares `Ground.at` looks for pads in, meters. */
const PAD_CELL = 128;
/** @type {Pad[]} */
const NONE = [];
const padKey = (/** @type {number} */ i, /** @type {number} */ j) => (i + 512) * 1024 + j + 512;

/** The pads that reach into each square, so that asking for a height does not walk all of them. @param {Pad[]} pads */
function padCells(pads) {
  /** @type {Map<number, Pad[]>} */
  const cells = new Map();
  for (const p of pads) {
    const a = Math.abs(p.ux) * p.hw + Math.abs(p.vx) * p.hd;
    const b = Math.abs(p.uz) * p.hw + Math.abs(p.vz) * p.hd;
    for (let i = Math.floor((p.cx - a) / PAD_CELL); i <= Math.floor((p.cx + a) / PAD_CELL); i++) {
      for (let j = Math.floor((p.cz - b) / PAD_CELL); j <= Math.floor((p.cz + b) / PAD_CELL); j++) {
        const key = padKey(i, j);
        const list = cells.get(key);
        if (list) list.push(p);
        else cells.set(key, [p]);
      }
    }
  }
  return cells;
}

export class Ground {
  /**
   * @param {{
   *   roads?: RoadNetwork,
   *   stations?: any[],
   *   lots?: any[],
   *   aprons?: any[],
   *   hf?: Heightfield,
   *   baseHeight?: (x: number, z: number) => number,
   *   cityStyle?: (x: number, z: number) => string | null,
   * }} [opts]
   */
  constructor(opts = {}) {
    this.roads = opts.roads || new RoadNetwork(ROADS);
    /** @type {Pad[]} */
    this.pads = (opts.stations ?? STATIONS).map((st) => makePad(this.roads, st));
    /** Landmark lots (police headquarters, garages, hideouts): pads with a `lot` instead of a station. */
    this.lots = (opts.lots ?? LOTS).map((lot) => Object.assign(makePad(this.roads, lot), { station: null, lot }));
    /** Everything the ground is flattened and paved for: forecourts and lots. */
    this.aprons = (opts.aprons ?? APRONS).map((a) => Object.assign(makePad(this.roads, a), { station: null, breaker: a.breaker, layby: !!a.layby }));
    this.flats = [...this.pads, ...this.lots, ...this.aprons];
    this.flatCells = padCells(this.flats);
    /** @type {Quay[]} */
    this.quays = PORTS.map(makeQuay);
    /** Where surface roads cross or meet at a T (junctions.js), and the stretches of road inside them. */
    this.junctions = findJunctions(this.roads.roads);
    this.junctionSpans = junctionSpans(this.junctions);
    this.hf = opts.hf || new Heightfield();
    /** @type {Portal[]} */
    this.portals = buildPortals(this.roads);
    /** Heightfield cell indices (`j * hf.n + i`) left open at bore portals. @type {Set<number>} */
    this.holes = buildHoles(this.portals, this.hf);
    /** Crossings where a road passes over a river (`river-bridges.js`). */
    this.riverBridges = riverCrossings(this.roads, RIVERS);
    /** 16 m cell set covering all river bridge decks for fast rejection away from rivers. */
    this.riverBridgeCells = attachRiverBridges(this.roads, this.riverBridges);
    this.surface = new Uint8Array(this.hf.n * this.hf.n);
    /** Where the city's ground is old asphalt, per height cell. */
    this.town = new Uint8Array(this.hf.n * this.hf.n);
    this.carve(opts.baseHeight, opts.cityStyle);
    this.dredgePortBasins();
    this.dredgeFallPools();
    this.gravelBeaches();
    /** Inland rivers, lakes with explicit level, and waterfalls. */
    this.waters = buildWaters(this.hf, { rivers: RIVERS, lakes: LAKES, falls: FALLS }, this.roads, (x, z) => /** @type {any} */ (baseHeight)(x, z, true));
    this.bareGorges();
    for (const j of this.junctions) j.hf = this.hf;
    this._hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    /** Shared result object. Read it before the next call. */
    this.out = { h: 0, surface: 'grass', road: null, pad: null, s: 0, d: 0 };
  }

  /** @param {(x: number, z: number) => number} [heightFn] @param {(x: number, z: number) => string | null} [styleFn] */
  carve(heightFn = baseHeight, styleFn = cityStyle) {
    const hf = this.hf;
    const n = hf.n;
    const inf = { road: null, s: 0, d: 0, h: 0, edge: 0, low: Infinity };
    // Cells no road comes near skip the road lookup: stamp every road's reach onto the grid first.
    const near = new Uint8Array(n * n);
    for (const road of this.roads.roads) {
      const p = road.path;
      const r = road.hw + road.walk + FLAT + BLEND + hf.cell * 1.5 + road.widen.reduce((a, w) => a + w.by, 0);
      const rc = Math.ceil(r / hf.cell);
      for (let k = 0; k < p.n; k += 4) {
        if (road.bores.length && road.boreAt(k * p.step)) continue;
        const ci = Math.round((p.x[k] + hf.half) / hf.cell);
        const cj = Math.round((p.z[k] + hf.half) / hf.cell);
        for (let dj = -rc; dj <= rc; dj++) {
          const jj = cj + dj;
          if (jj < 0 || jj >= n) continue;
          for (let di = -rc; di <= rc; di++) {
            const ii = ci + di;
            if (ii >= 0 && ii < n) near[jj * n + ii] = 1;
          }
        }
      }
    }
    const built = this.streetReach();
    /** @type {Uint8Array | null} */
    let riverBed = null;
    if (RIVERS.length) {
      riverBed = new Uint8Array(n * n);
      for (const r of RIVERS) {
        const pts = r.points;
        if (!pts || pts.length < 2) continue;
        for (let m = 0; m + 1 < pts.length; m++) {
          const [ax, az, , aw = 0] = pts[m];
          const [bx, bz, , bw = 0] = pts[m + 1];
          const reach = Math.max(aw, bw) + 3;
          const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach + hf.half) / hf.cell));
          const x1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + reach + hf.half) / hf.cell));
          const z0 = Math.max(0, Math.floor((Math.min(az, bz) - reach + hf.half) / hf.cell));
          const z1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + reach + hf.half) / hf.cell));
          const sx = bx - ax;
          const sz = bz - az;
          const len2 = sx * sx + sz * sz || 1;
          for (let j = z0; j <= z1; j++) {
            const z = hf.vz(j);
            for (let i = x0; i <= x1; i++) {
              const x = hf.vx(i);
              const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / len2));
              const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
              if (d > aw + (bw - aw) * t + 3) continue;
              if (r.fords?.some((f) => Math.hypot(x - f.at[0], z - f.at[1]) <= f.half)) continue;
              riverBed[j * n + i] = 1;
            }
          }
        }
      }
    }
    for (let j = 0; j < n; j++) {
      const z = hf.vz(j);
      // A lot far from this row shapes none of it: a million vertices need not ask every lot.
      const flats = this.flats.filter((pad) => Math.abs(z - pad.cz) <= pad.hw + pad.hd + FLAT + BLEND);
      for (let i = 0; i < n; i++) {
        const x = hf.vx(i);
        let h = heightFn(x, z);
        let w = 0;
        let target = h;
        let surf = TERRAIN.grass;
        let fordRoad = false;
        if (near[j * n + i] && this.roads.influence(x, z, FLAT + BLEND, inf, h, FLAT) && !(/** @type {any} */ (inf.road.def).noCarve)) {
          w = 1 - smoothstep(FLAT, FLAT + BLEND, inf.edge);
          // A lifted road stops shaping the ground once it is clear of it: that is the viaduct.
          if ((inf.lift || 0) > 0.5) w *= 1 - smoothstep(ELEVATED, ELEVATED + 1.6, inf.h - h);
          target = Math.min(inf.h, inf.low ?? Infinity) - SINK;
          fordRoad = !!inf.road.def.ford;
          if (heightFn === baseHeight && RIVERS.length && fordRoad && target > h && /** @type {any} */ (baseHeight)(x, z, true) - h > 0.05) w = 0;
          // Under a bridge the hill is cut down to the road like anywhere, but the river is not filled up to it.
          if (inf.road.riverSpans && inf.road.riverSpanAt(inf.s) && target > h) w = 0;
          else if (inf.road.surface === 'gravel' && inf.edge < FLAT + 3) surf = TERRAIN.dirt;
        }
        for (const pad of flats) {
          if (Math.abs(x - pad.cx) > pad.hw + pad.hd + FLAT + BLEND) continue;
          const e = padDistance(pad, x, z);
          const pw = 1 - smoothstep(FLAT, FLAT + BLEND, e);
          if (pw >= w && pw > 0) {
            // Under a pad and a road at once the ground keeps below both, or one's comes through the other.
            const floor = padHeight(pad, x, z) - SINK;
            target = pw > w ? floor : Math.min(target, floor);
            w = pw;
            fordRoad = false;
            if (pad.station?.servicePark && e < FLAT + 4) surf = TERRAIN.dirt;
          }
        }
        // Keep river beds clear of dams raised by oblique crossings or nearby approaches outside [s0, s1].
        if (riverBed && riverBed[j * n + i] && !fordRoad && target > h) {
          w = 0;
          surf = TERRAIN.grass;
        }
        h = lerp(h, target, w);
        // Town ground is paved: all of it in the dense districts, the front yards in the residential ones.
        const zone = styleFn(x, z);
        const style = built && !built[j * n + i] && zone !== 'port' ? null : zone;
        if (style) this.town[j * n + i] = 1;
        if (surf === TERRAIN.grass) {
          if (style && (style !== 'residential' || w > 0.55)) surf = TERRAIN.paved;
        }
        if (h < WATER_LEVEL + 0.6 && w < 0.5) surf = TERRAIN.sand;
        hf.h[j * n + i] = h;
        this.surface[j * n + i] = surf;
      }
    }
    this.cutFords();
    if (markLandforms) markLandforms(this);
    // Steep, untouched ground reads as rock.
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        if (this.surface[k] !== TERRAIN.grass) continue;
        const gx = (hf.h[k + 1] - hf.h[k - 1]) / (2 * hf.cell);
        const gz = (hf.h[k + n] - hf.h[k - n]) / (2 * hf.cell);
        if (gx * gx + gz * gz > 0.75) this.surface[k] = TERRAIN.rock;
      }
    }
  }

  /** A track in the water lies in the bed as its author drew it: whatever of the coarse ground stands higher than it is cut away, nothing is filled. */
  cutFords() {
    const { hf } = this;
    const [q, n] = [{ x: 0, z: 0, tx: 0, tz: 1 }, hf.n];
    for (const road of this.roads.roads) {
      if (road.surface !== 'riverbed' && road.surface !== 'ford') continue;
      const reach = road.hw + hf.cell;
      for (let s = 0; s <= road.path.length; s += hf.cell / 2) {
        road.path.sample(s, q);
        const floor = road.heightAt(s) - SINK;
        const [i0, j0] = [Math.floor((q.x - reach + hf.half) / hf.cell), Math.floor((q.z - reach + hf.half) / hf.cell)];
        for (let j = j0; j * hf.cell - hf.half <= q.z + reach + hf.cell; j++) {
          for (let i = i0; i * hf.cell - hf.half <= q.x + reach + hf.cell; i++) {
            const [dx, dz] = [hf.vx(i) - q.x, hf.vz(j) - q.z];
            if (Math.abs(dx * q.tx + dz * q.tz) > hf.cell / 2) continue;
            const d = Math.abs(dx * q.tz - dz * q.tx);
            const k = j * n + i;
            if (d > reach || hf.h[k] <= floor) continue;
            hf.h[k] = Math.min(hf.h[k], floor + 0.55 * Math.max(0, d - road.hw - hf.cell * 0.45));
            this.surface[k] = TERRAIN.dirt;
          }
        }
      }
    }
  }

  /**
   * The height cells within `TOWN_REACH` of a street or an avenue, its edge a little ragged, or null on a map that paves its whole
   * city. Without it the city ends in the straight lines it was drawn with.
   */
  streetReach() {
    if (!TOWN_REACH) return null;
    const { hf } = this;
    const { n } = hf;
    const out = new Uint8Array(n * n);
    for (const road of this.roads.roads) {
      // A coast road through the city's outskirts has no sidewalk and no paved ground beside it.
      if (road.def.cls !== 'street' && !(road.def.cls === 'arterial' && road.walk)) continue;
      const p = road.path;
      for (let k = 0; k < p.n; k += 5) {
        const reach = TOWN_REACH + 12 * (valueNoise(p.x[k] * 0.03, p.z[k] * 0.03, 41) - 0.5);
        const ci = (p.x[k] + hf.half) / hf.cell;
        const cj = (p.z[k] + hf.half) / hf.cell;
        const r = reach / hf.cell;
        for (let j = Math.max(0, Math.ceil(cj - r)); j <= Math.min(n - 1, cj + r); j++) {
          for (let i = Math.max(0, Math.ceil(ci - r)); i <= Math.min(n - 1, ci + r); i++) {
            if ((i - ci) ** 2 + (j - cj) ** 2 <= r * r) out[j * n + i] = 1;
          }
        }
      }
    }
    return out;
  }

  /** Dredges seabed basins seaward of non-legacy fishing ports without undercutting adjacent roads. */
  dredgePortBasins() {
    const hf = this.hf;
    const n = hf.n;
    const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    for (const q of this.quays) {
      if (q.legacy || !q.basin) continue;
      const { depth, reach, pad, inner } = q.basin;
      const sideBlend = 18;
      const maxU = q.len + pad + sideBlend;
      const minU = -pad - sideBlend;
      const maxV = q.depth + reach + 32;
      const xs = [q.x0 + q.ux * minU, q.x0 + q.ux * maxU, q.x0 + q.ux * minU + q.vx * maxV, q.x0 + q.ux * maxU + q.vx * maxV];
      const zs = [q.z0 + q.uz * minU, q.z0 + q.uz * maxU, q.z0 + q.uz * minU + q.vz * maxV, q.z0 + q.uz * maxU + q.vz * maxV];
      const i0 = Math.max(0, Math.floor((Math.min(...xs) + hf.half) / hf.cell));
      const i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + hf.half) / hf.cell));
      const j0 = Math.max(0, Math.floor((Math.min(...zs) + hf.half) / hf.cell));
      const j1 = Math.min(n - 1, Math.ceil((Math.max(...zs) + hf.half) / hf.cell));
      for (let j = j0; j <= j1; j++) {
        const z = hf.vz(j);
        for (let i = i0; i <= i1; i++) {
          const x = hf.vx(i);
          const dx = x - q.x0;
          const dz = z - q.z0;
          const u = dx * q.ux + dz * q.uz;
          const v = dx * q.vx + dz * q.vz;
          if (v <= inner || v >= maxV) continue;
          const edgePad = v < q.depth + 4 ? 6 : pad;
          const uOut = Math.max(0, -edgePad - u, u - (q.len + edgePad));
          if (uOut >= sideBlend) continue;
          if (this.roads.influence(x, z, 2.0, hit, -Infinity)) continue;
          const wV = smoothstep(inner, q.depth - 0.5, v) * (1 - smoothstep(q.depth + reach, maxV, v));
          const wU = 1 - smoothstep(0, sideBlend, uOut);
          const w = wV * wU;
          if (w <= 0) continue;
          const k = j * n + i;
          const target = Math.min(hf.h[k], depth);
          hf.h[k] = lerp(hf.h[k], target, w);
          if (hf.h[k] < WATER_LEVEL - 0.5) this.surface[k] = TERRAIN.sand;
        }
      }
    }
  }

  /** The foot of a gorge's columns is bare rock, not lawn. */
  bareGorges() {
    const { hf } = this;
    for (const c of this.waters.gorge) {
      const [i, j] = [Math.round((c.x + hf.half) / hf.cell), Math.round((c.z + hf.half) / hf.cell)];
      for (let q = 0; q < 9; q++) {
        const [a, b] = [i - 1 + (q % 3), j - 1 + Math.floor(q / 3)];
        const k = b * hf.n + a;
        if (a >= 0 && b >= 0 && a < hf.n && b < hf.n && this.surface[k] === TERRAIN.grass) this.surface[k] = TERRAIN.rock;
      }
    }
  }

  /** Dredges two-step waterfall pools, culvert aprons, and near-road river segments without altering roads. */
  dredgeFallPools() {
    const hf = this.hf;
    const n = hf.n;
    const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    const polyDist = (/** @type {number[][]} */ poly, /** @type {number} */ x, /** @type {number} */ z) => {
      let inside = false;
      let minD = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, az] = poly[j];
        const [bx, bz] = poly[i];
        if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz + 1e-12) + bx) inside = !inside;
        const sx = bx - ax;
        const sz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
        const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
        if (d < minD) minD = d;
      }
      return inside ? -minD : minD;
    };
    for (const def of FALLS) {
      const f = fallSpec(def, this.roads);
      if (!f.poolPolygon?.length) continue;
      const xs = f.poolPolygon.map((p) => p[0]);
      const zs = f.poolPolygon.map((p) => p[1]);
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - 8 + hf.half) / hf.cell));
      const i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + 8 + hf.half) / hf.cell));
      const j0 = Math.max(0, Math.floor((Math.min(...zs) - 8 + hf.half) / hf.cell));
      const j1 = Math.min(n - 1, Math.ceil((Math.max(...zs) + 8 + hf.half) / hf.cell));
      const poolBed = f.foot - f.poolDepth;
      for (let j = j0; j <= j1; j++) {
        const z = hf.vz(j);
        for (let i = i0; i <= i1; i++) {
          const x = hf.vx(i);
          if (this.roads.influence(x, z, 2.5, hit, -Infinity)) continue;
          const sd = polyDist(f.poolPolygon, x, z);
          if (sd >= 5.5) continue;
          const w = 1 - smoothstep(-0.5, 5.5, sd);
          const k = j * n + i;
          hf.h[k] = lerp(hf.h[k], Math.min(hf.h[k], poolBed), w);
        }
      }
      for (const arch of f.arches || []) {
        const ai0 = Math.max(0, Math.floor((arch.x - 9 + hf.half) / hf.cell));
        const ai1 = Math.min(n - 1, Math.ceil((arch.x + 9 + hf.half) / hf.cell));
        const aj0 = Math.max(0, Math.floor((arch.z - 9 + hf.half) / hf.cell));
        const aj1 = Math.min(n - 1, Math.ceil((arch.z + 9 + hf.half) / hf.cell));
        const bed = f.foot - 1.4;
        for (let j = aj0; j <= aj1; j++) {
          const z = hf.vz(j);
          for (let i = ai0; i <= ai1; i++) {
            const x = hf.vx(i);
            if (this.roads.influence(x, z, 2.5, hit, -Infinity)) continue;
            const dx = x - f.roadX;
            const dz = z - f.roadZ;
            const u = Math.abs(dx * f.tx + dz * f.tz);
            const dd = Math.abs(dx * f.lx + dz * f.lz - arch.d);
            if (u >= 6 || dd >= 6.5) continue;
            const w = (1 - smoothstep(2.6, 6, u)) * (1 - smoothstep(2.5, 6.5, dd));
            const k = j * n + i;
            hf.h[k] = lerp(hf.h[k], Math.min(hf.h[k], bed), w);
          }
        }
      }
    }
    for (const r of RIVERS) {
      if (r.id !== 'taki-stream' && r.id !== 'taki-river') continue;
      const pts = r.points;
      const pad = r.bank;
      const i0 = Math.max(0, Math.floor((Math.min(...pts.map((p) => p[0])) - pad + hf.half) / hf.cell));
      const i1 = Math.min(n - 1, Math.ceil((Math.max(...pts.map((p) => p[0])) + pad + hf.half) / hf.cell));
      const j0 = Math.max(0, Math.floor((Math.min(...pts.map((p) => p[1])) - pad + hf.half) / hf.cell));
      const j1 = Math.min(n - 1, Math.ceil((Math.max(...pts.map((p) => p[1])) + pad + hf.half) / hf.cell));
      for (let j = j0; j <= j1; j++) {
        const z = hf.vz(j);
        for (let i = i0; i <= i1; i++) {
          const x = hf.vx(i);
          if (this.roads.influence(x, z, 2.5, hit, -Infinity)) continue;
          let minD = Infinity;
          let level = 0;
          let halfW = 2.5;
          for (let m = 0; m + 1 < pts.length; m++) {
            const [ax, az, ah, aw] = pts[m];
            const [bx, bz, bh, bw] = pts[m + 1];
            const sx = bx - ax;
            const sz = bz - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
            const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
            if (d < minD) {
              minD = d;
              level = ah + (bh - ah) * t;
              halfW = aw + (bw - aw) * t;
            }
          }
          if (minD >= halfW + pad) continue;
          const w = 1 - smoothstep(halfW, halfW + pad, minD);
          const k = j * n + i;
          hf.h[k] = lerp(hf.h[k], Math.min(hf.h[k], level - r.depth), w);
        }
      }
    }
  }

  /** The flat shores of the lakes are gravel, up to three meters over the water. */
  gravelBeaches() {
    const { hf } = this;
    for (const { level, beach } of LAKES) {
      if (!beach) continue;
      const at = (/** @type {number} */ v) => Math.round((v + hf.half) / hf.cell);
      const r = beach.r + 12;
      for (let j = at(beach.z - r); j <= at(beach.z + r); j++) {
        for (let i = at(beach.x - r); i <= at(beach.x + r); i++) {
          const k = j * hf.n + i;
          if (Math.hypot(hf.vx(i) - beach.x, hf.vz(j) - beach.z) < r && hf.h[k] < level + 3.2) this.surface[k] = TERRAIN.dirt;
        }
      }
    }
  }

  /** Whether `(x, z)` lies in a heightfield cell left out at a bore portal. @param {number} x @param {number} z */
  inHole(x, z) {
    if (!this.holes || !this.holes.size) return false;
    const hf = this.hf;
    const i = Math.floor((x + hf.half) / hf.cell);
    const j = Math.floor((z + hf.half) / hf.cell);
    if (i < 0 || j < 0 || i >= hf.n - 1 || j >= hf.n - 1) return false;
    return this.holes.has(j * hf.n + i);
  }

  /** Whether the ground at (x, z) is the city's old asphalt. @param {number} x @param {number} z */
  pavedAt(x, z) {
    const { hf } = this;
    const i = Math.round((x + hf.half) / hf.cell);
    const j = Math.round((z + hf.half) / hf.cell);
    return i >= 0 && j >= 0 && i < hf.n && j < hf.n && this.town[j * hf.n + i] === 1;
  }

  /** @param {number} x @param {number} z */
  terrainSurface(x, z) {
    const hf = this.hf;
    const i = Math.round((x + hf.half) / hf.cell);
    const j = Math.round((z + hf.half) / hf.cell);
    if (i < 0 || j < 0 || i >= hf.n || j >= hf.n) return 'rock';
    return TERRAIN_NAMES[this.surface[j * hf.n + i]];
  }

  /** Water surface height at `(x, z)`: inland river, elevated lake or fall pool level, else sea level. @param {number} x @param {number} z */
  waterLevelAt(x, z) {
    const inland = this.waters ? this.waters.levelAt(x, z) : -Infinity;
    return inland > -Infinity ? inland : WATER_LEVEL;
  }

  /**
   * Height and surface under (x, z). Roads win, then pads, then terrain. `y` is the height
   * of whatever is asking: a car on an overpass passes its own height and gets the deck, a
   * car under it gets the road below. Without `y` you get the ground, never a deck.
   * @param {number} x @param {number} z @param {number} [y]
   */
  at(x, z, y = -Infinity) {
    const o = this.out;
    o.road = null;
    o.pad = null;
    const onRoad = this.roads.query(x, z, this._hit, 0, -Infinity, y);
    // A pad beats the sloped road skirt it overlaps, never the road surface itself.
    if (!onRoad || (this._hit.edge > 0 && !this._hit.bore)) {
      for (const pad of this.flatCells.get(padKey(Math.floor(x / PAD_CELL), Math.floor(z / PAD_CELL))) ?? NONE) {
        if (padDistance(pad, x, z) <= 0) {
          o.h = padHeight(pad, x, z);
          o.surface = pad.surface;
          o.pad = pad;
          return o;
        }
      }
    }
    if (onRoad) {
      o.h = this._hit.h;
      o.surface = this._hit.road.surface;
      o.road = this._hit.road;
      o.s = this._hit.s;
      o.d = this._hit.d;
      return o;
    }
    for (const q of this.quays) {
      if ((y === -Infinity || y >= q.top - 1.5) && inQuay(q, x, z, 0)) {
        o.h = q.top;
        o.surface = 'concrete';
        return o;
      }
    }
    o.h = this.hf.at(x, z);
    // Before a tunnel's mouth the mountain is cut away beside the road, so a wheel off its edge there stands level with it and not on the hillside.
    if (y > -Infinity && this.inHole(x, z) && this.roads.influence(x, z, PORTAL.out, this._hit) && y < this._hit.h + 3) o.h = Math.min(o.h, this._hit.h);
    const inland = this.waters ? this.waters.surfaceAt(x, z, o.h) : null;
    if (inland) o.surface = inland;
    else o.surface = o.h < WATER_LEVEL - 0.35 ? 'water' : this.terrainSurface(x, z);
    return o;
  }

  /** Bound `at` for code that wants a plain function. */
  get fn() {
    return (x, z, y) => this.at(x, z, y);
  }
}
