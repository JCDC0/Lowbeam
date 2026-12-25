/**
 * The ground the car drives on: carved heightfield + roads + flat pads (gas station
 * forecourts, the service park). One function, `ground(x, z)`, answers height and
 * surface for physics, props and the camera. Pure, no three.js.
 */

import { findJunctions, junctionSpans } from './junctions.js';
import { Heightfield, baseHeight } from './heightfield.js';
import { ELEVATED, RoadNetwork, SINK } from './roads.js';
import * as layout from './layout.js';
import { lerp, smoothstep } from '../core/mathx.js';
import { valueNoise } from '../core/rng.js';

const { LOTS, ROADS, STATIONS, WATER_LEVEL, cityStyle } = layout;
/** Kuroshio's own: paved ground beside a road that is no lot, and how far from a street its city is paved. */
const APRONS = /** @type {any} */ (layout).APRONS || [];
const TOWN_REACH = /** @type {any} */ (layout).TOWN_REACH || 0;

/** Terrain within this distance of a road edge is flattened to the road. Must exceed CELL * sqrt(2). */
export const FLAT = 9.5;
/** Then it blends back to nature over this distance. */
export const BLEND = 26;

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

/** Signed distance from (x, z) to the pad rectangle; negative inside. @param {Pad} pad */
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
  constructor() {
    this.roads = new RoadNetwork(ROADS);
    /** @type {Pad[]} */
    this.pads = STATIONS.map((st) => makePad(this.roads, st));
    /** Landmark lots (police headquarters, garages, hideouts): pads with a `lot` instead of a station. */
    this.lots = LOTS.map((lot) => Object.assign(makePad(this.roads, lot), { station: null, lot }));
    /** Everything the ground is flattened and paved for: forecourts and lots. */
    this.aprons = APRONS.map((a) => Object.assign(makePad(this.roads, a), { station: null, breaker: a.breaker, layby: !!a.layby }));
    this.flats = [...this.pads, ...this.lots, ...this.aprons];
    this.flatCells = padCells(this.flats);
    /** Where surface roads cross or meet at a T (junctions.js), and the stretches of road inside them. */
    this.junctions = findJunctions(this.roads.roads);
    this.junctionSpans = junctionSpans(this.junctions);
    this.hf = new Heightfield();
    this.surface = new Uint8Array(this.hf.n * this.hf.n);
    /** Where the city's ground is old asphalt, per height cell. */
    this.town = new Uint8Array(this.hf.n * this.hf.n);
    this.carve();
    for (const j of this.junctions) j.hf = this.hf;
    this._hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    /** Shared result object. Read it before the next call. */
    this.out = { h: 0, surface: 'grass', road: null, pad: null, s: 0, d: 0 };
  }

  carve() {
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
    for (let j = 0; j < n; j++) {
      const z = hf.vz(j);
      // A lot far from this row shapes none of it: a million vertices need not ask every lot.
      const flats = this.flats.filter((pad) => Math.abs(z - pad.cz) <= pad.hw + pad.hd + FLAT + BLEND);
      for (let i = 0; i < n; i++) {
        const x = hf.vx(i);
        let h = baseHeight(x, z);
        let w = 0;
        let target = h;
        let surf = TERRAIN.grass;
        if (near[j * n + i] && this.roads.influence(x, z, FLAT + BLEND, inf, h, FLAT)) {
          w = 1 - smoothstep(FLAT, FLAT + BLEND, inf.edge);
          // A lifted road stops shaping the ground once it is clear of it: that is the viaduct.
          if ((inf.lift || 0) > 0.5) w *= 1 - smoothstep(ELEVATED, ELEVATED + 1.6, inf.h - h);
          target = Math.min(inf.h, inf.low ?? Infinity) - SINK;
          if (inf.road.surface === 'gravel' && inf.edge < FLAT + 3) surf = TERRAIN.dirt;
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
            if (pad.station?.servicePark && e < FLAT + 4) surf = TERRAIN.dirt;
          }
        }
        h = lerp(h, target, w);
        // Town ground is paved: all of it in the dense districts, the front yards in the residential ones.
        const zone = cityStyle(x, z);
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
    if (!onRoad || this._hit.edge > 0) {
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
    o.h = this.hf.at(x, z);
    o.surface = o.h < WATER_LEVEL - 0.35 ? 'water' : this.terrainSurface(x, z);
    return o;
  }

  /** Bound `at` for code that wants a plain function. */
  get fn() {
    return (x, z, y) => this.at(x, z, y);
  }
}
