/**
 * Road network: splines, height profiles, junction blending and a spatial grid for
 * "which road am I on" queries. Pure, no three.js.
 */

import { Path } from './spline.js';
import { blurredHeight } from './heightfield.js';
import { smoothstep } from '../core/mathx.js';
import { WORLD_HALF } from './layout.js';

/** Width of the sloped edge between the road top and the carved terrain beside it. */
export const SKIRT = 1.2;
const PLANK_SKIRT = 0.25;
/** How far the carved terrain sits below the road surface. */
export const SINK = 0.25;
/** A road lifted more than this above its natural profile is on a deck, not on the ground. */
export const ELEVATED = 2.0;
/** A car at height y can use a deck whose surface is at most this far above y. */
const DECK_REACH = 1.6;
/**
 * Geometry of a mountain road bore: roof height, wall thickness past `hw`, and minimum natural cover. Up to `rock` beyond the lining, and as
 * far up as the cover is sure to reach, the floor still counts: the corner of a car pressed into the wall used to find the mountain's top.
 */
export const BORE = { roof: 5.8, wall: 0.9, cover: 9, rock: 3 };
const BORE_TOP = BORE.cover - 0.5;

const CELL = 16;
const OFF = WORLD_HALF + 100;
const W = Math.ceil((OFF * 2) / CELL);
const JUNCTION_BLEND = 50;
/** How far from a crossing a road that leans with the other one is level again (m). */
const BANK_FADE = 16;
/** How far before it comes onto the road it ends on a road takes that one's height (m). */
const REACH_ON = 5;
/** A town street's grade cap, a little under the 10 % limit so sampling stays clear of it. */
const STREET_GRADE = 0.098;
/** Max grade change over 4 m on a town street, slightly under 8 % so sampling stays clear of it. */
const STREET_CURV = 0.076;
/** A widening (`RoadDef.widen`) holds its full width this far each way and eases in over `taper` m. */
export const WIDEN = { flat: 18, taper: 60 };

/** @typedef {import('./layout.js').RoadDef} RoadDef */
/** @typedef {{ from: number, to: number }} BoreSpan */
/** @typedef {{ road: Road, s: number, d: number, h: number, edge: number, lift?: number, bore?: boolean }} RoadHit */

export class Road {
  /** @param {RoadDef} def @param {number} index */
  constructor(def, index) {
    this.def = def;
    this.index = index;
    this.id = def.id;
    this.name = def.name;
    this.surface = def.surface;
    this.hw = def.hw;
    /** Sidewalk width beside each edge; the ground counts it as road (flat at road height). */
    this.walk = typeof def.walk === 'number' ? def.walk : 0;
    /** Pedestrian stepway or passage kind, or null for vehicle roads. @type {'steps' | 'lane' | null} */
    this.walkKind = typeof def.walk === 'string' ? def.walk : null;
    /** Width of the sloped edge: planks end where one sees them end. */
    this.skirt = def.surface === 'wood' ? PLANK_SKIRT : SKIRT;
    this.priority = def.priority;
    this.path = new Path(def.points, { closed: !!def.closed, step: 2 });
    this.h = new Float32Array(this.path.n);
    /** Meters this road is lifted above its natural profile: overpasses and viaducts. */
    this.lift = new Float32Array(this.path.n);
    this.lifted = false;
    /** How much the surface climbs a meter to the left: near a crossing it leans with the road it meets (`bankRoads`), elsewhere 0. */
    this.bank = new Float32Array(this.path.n);
    /** The part that is its own: an end that lies on a road running through belongs to that one (`ownEnds`). */
    this.cut = [-Infinity, Infinity];
    /** Index in the network of the road each end lies on, or -1. */
    this.onto = [-1, -1];
    /** @type {{ s: number, by: number }[]} */
    this.widen = (def.widen || []).map((w) => ({ s: this.path.nearest(w.x, w.z).s, by: w.by }));
    /** @type {BoreSpan[]} */
    this.bores = (def.bores || []).map((b) => ({ from: b.from, to: b.to }));
    /** @type {import('./river-bridges.js').RiverSpan[] | null} */
    this.riverSpans = null;
    if (this.widen.length) this.displace();
  }

  /** The river bridge span containing arc length `s`, or null. @param {number} s */
  riverSpanAt(s) {
    if (!this.riverSpans) return null;
    const at = this.path.closed ? this.path.wrapS(s) : s;
    for (const sp of this.riverSpans) if (at >= sp.s0 && at <= sp.s1) return sp;
    return null;
  }

  /** Whether arc length `s` lies inside one of this road's bores. @param {number} s */
  boreAt(s) {
    if (!this.bores.length) return false;
    const at = this.path.closed ? this.path.wrapS(s) : s;
    for (const b of this.bores) if (at >= b.from && at <= b.to) return true;
    return false;
  }

  /** The bore span containing arc length `s`, or null. @param {number} s */
  boreSpanAt(s) {
    if (!this.bores.length) return null;
    const at = this.path.closed ? this.path.wrapS(s) : s;
    for (const b of this.bores) if (at >= b.from && at <= b.to) return b;
    return null;
  }

  /**
   * How far the road is widened on its left at arc length s: its center moves left by this and its
   * half width grows by it, so the right edge (a carriageway's median side) stays where it was.
   * @param {number} s
   */
  shiftAt(s) {
    let out = 0;
    const p = this.path;
    for (const w of this.widen) {
      let ds = Math.abs(p.wrapS(s) - w.s);
      if (p.closed) ds = Math.min(ds, p.length - ds);
      out += w.by * (1 - smoothstep(WIDEN.flat, WIDEN.flat + WIDEN.taper, ds));
    }
    return out;
  }

  /** Moves the path's samples left by half of each widening and remakes the tangents there. */
  displace() {
    const p = this.path;
    const sh = new Float64Array(p.n);
    for (let i = 0; i < p.n; i++) sh[i] = this.shiftAt(i * p.step);
    for (let i = 0; i < p.n; i++) {
      p.x[i] += p.tz[i] * sh[i];
      p.z[i] -= p.tx[i] * sh[i];
    }
    for (let i = 0; i < p.n; i++) {
      const a = p.wrapIndex(i - 1);
      const b = p.wrapIndex(i + 1);
      const dx = p.x[b] - p.x[a];
      const dz = p.z[b] - p.z[a];
      const l = Math.hypot(dx, dz) || 1;
      p.tx[i] = dx / l;
      p.tz[i] = dz / l;
    }
  }

  /** Lift at arc length s. @param {number} s */
  liftAt(s) {
    if (!this.lifted) return 0;
    const p = this.path;
    s = p.wrapS(s);
    const fi = s / p.step;
    const i = Math.min(Math.floor(fi), p.closed ? p.n - 1 : p.n - 2);
    return this.lift[i] + (this.lift[p.wrapIndex(i + 1)] - this.lift[i]) * (fi - i);
  }

  /** The height of the surface, `d` meters left of the middle. @param {number} s @param {number} [d] */
  heightAt(s, d = 0) {
    const p = this.path;
    s = p.wrapS(s);
    const fi = s / p.step;
    const i = Math.min(Math.floor(fi), p.closed ? p.n - 1 : p.n - 2);
    const f = fi - i;
    const j = p.wrapIndex(i + 1);
    const h = this.h[i] + (this.h[j] - this.h[i]) * f;
    const bank = this.bank[i] + (this.bank[j] - this.bank[i]) * f;
    if (!d || !bank) return h;
    const w = this.hwAt(s) + this.walk + SKIRT;
    return h + bank * Math.min(w, Math.max(-w, d));
  }

  hwAt(s) {
    if (this.widen.length) return this.hw + this.shiftAt(s);
    if (!this.def.taper) return this.hw;
    const { from, to, s0, s1 } = this.def.taper;
    if (s <= s0) return from;
    if (s >= s1) return to;
    const t = (s - s0) / (s1 - s0);
    return from + (to - from) * (3 * t * t - 2 * t * t * t);
  }

  /** Grade between two arc lengths, as rise over run. */
  grade(s0, s1) {
    return (this.heightAt(s1) - this.heightAt(s0)) / Math.max(1e-3, Math.abs(s1 - s0));
  }
}

/**
 * Whether a point beside arc length `s` lies out past an open end of a road. A road that ends opposite another across a through road
 * says nothing about the height over there, nor does one that ends on a road running through say anything about that road's surface.
 * @param {Road} r @param {number} s @param {number} x @param {number} z
 */
export function pastEnd(r, s, x, z) {
  return s < r.cut[0] || s > r.cut[1] || pastTip(r, s, x, z);
}

/** Whether (x, z) lies more than 3 m past the very end of an open road. @param {Road} r @param {number} s @param {number} x @param {number} z */
function pastTip(r, s, x, z) {
  if (r.path.closed || (s > 0.01 && s < r.path.length - 0.01)) return false;
  const q = r.path.sample(s);
  return ((x - q.x) * q.tx + (z - q.z) * q.tz) * (s > 0.01 ? 1 : -1) > 3;
}

/**
 * The height of a deck that is given outright (`RoadDef.deck`: [arc length, height] knots) and not as a lift over the land: eased from
 * knot to knot, and beyond the first and the last none. The land and the seabed may do under it what they like.
 * @param {number[][]} knots by arc length @param {number} loop the length of a closed road, 0 for an open one
 * @returns {(s: number) => number}
 */
export function deckProfile(knots, loop) {
  const list = loop ? [...knots.slice(-1).map(([s, h]) => [s - loop, h]), ...knots, ...knots.slice(0, 1).map(([s, h]) => [s + loop, h])] : knots;
  return (s) => {
    const k = list.findIndex(([at]) => at > s);
    if (k <= 0) return -Infinity;
    const [[s0, h0], [s1, h1]] = [list[k - 1], list[k]];
    return h0 + (h1 - h0) * smoothstep(0, 1, (s - s0) / Math.max(1e-6, s1 - s0));
  };
}

export class RoadNetwork {
  /** @param {RoadDef[]} defs */
  constructor(defs) {
    this.roads = defs.map((d, i) => new Road(d, i));
    /** @type {Map<string, Road>} */
    this.byId = new Map(this.roads.map((r) => [r.id, r]));
    /** @type {number[][]} */
    this.cells = Array.from({ length: W * W }, () => []);
    for (const r of this.roads) {
      for (let i = 0; i < r.path.n; i++) {
        const key = this.cellKey(r.path.x[i], r.path.z[i]);
        if (key >= 0) this.cells[key].push(r.index, i);
      }
    }
    this._best = new Float64Array(this.roads.length).fill(Infinity);
    this._bestI = new Int32Array(this.roads.length);
    /** Indices of the roads a query found near the point, so it never walks every road. */
    this._touched = new Int32Array(this.roads.length);
    this._hit = { s: 0, d: 0, x: 0, z: 0, i: 0 };
    this.hasBores = this.roads.some((r) => r.bores.length > 0);

    for (const r of this.roads) this.buildProfile(r);
    for (const r of this.roads) if (r.def.twin) this.copyTwin(r, /** @type {Road} */ (this.byId.get(r.def.twin)));
    // Lower priority roads take the height of anything they cross, so junctions are flush.
    const order = [...this.roads].sort((a, b) => b.priority - a.priority);
    for (const r of order) {
      if (r.def.chute || r.walkKind) this.shapeChute(r);
      else this.blendJunctions(r);
    }
    for (const r of this.roads) if (r.def.slip && !r.def.lifts) this.easeSlip(r);
    // Lifts come last: junctions blend the natural profiles, then an overpass climbs from there.
    for (const r of this.roads) this.applyLifts(r);
    for (const r of this.roads) this.ownEnds(r);
    // Twice, since an end may follow a road that comes later in the order.
    for (let pass = 0; pass < 2; pass++) for (const r of order) this.bankRoad(r);
  }

  /**
   * Overpasses. Each lift raises the road by `height` around the point `at`: full height
   * for `flat` meters, then a cosine ease down to `floor` (nothing by default) at `half` meters
   * from it. A floor keeps a whole elevated road off the ground to its ends, where it meets ramps
   * lifted to the same height.
   * @param {Road} r
   */
  applyLifts(r) {
    // A jump of earth beside a road: its heights as they stand. The first two knots run along the ground, the rest is over it.
    const ramp = /** @type {number[][] | undefined} */ (/** @type {any} */ (r.def).rampLift);
    if (ramp) {
      const fall = (ramp[1][1] - ramp[0][1]) / (ramp[1][0] - ramp[0][0]);
      let k = 0;
      for (let i = 0; i < r.path.n; i++) {
        const s = i * r.path.step;
        while (k + 2 < ramp.length && s > ramp[k + 1][0]) k++;
        const [[s0, h0], [s1, h1]] = [ramp[k], ramp[k + 1]];
        r.h[i] = h0 + ((h1 - h0) * Math.min(1, (s - s0) / (s1 - s0)));
        r.lift[i] = Math.max(0, r.h[i] - ramp[0][1] - fall * s);
      }
      r.lifted = true;
      return;
    }
    if (r.def.deck) {
      const at = deckProfile(r.def.deck, r.path.closed ? r.path.length : 0);
      for (let i = 0; i < r.path.n; i++) {
        r.lift[i] = Math.max(0, at(i * r.path.step) - r.h[i]);
        r.h[i] += r.lift[i];
      }
      r.lifted = true;
      return;
    }
    const lifts = r.def.lifts;
    if (!lifts || !lifts.length) return;
    const p = r.path;
    for (const L of lifts) {
      const hit = p.nearest(L.at[0], L.at[1]);
      const flat = (L.flat || 0) / 2;
      for (let i = 0; i < p.n; i++) {
        let u = Math.abs(i * p.step - hit.s);
        if (p.closed) u = Math.min(u, p.length - u);
        const t = Math.min(1, Math.max(0, (u - flat) / Math.max(1, L.half - flat)));
        const e = 0.5 * (1 + Math.cos(Math.PI * t));
        const floor = L.floor || 0;
        r.lift[i] = Math.max(r.lift[i], floor + (L.height - floor) * e);
      }
    }
    for (let i = 0; i < p.n; i++) r.h[i] += r.lift[i];
    r.lifted = true;
    // An overpass eased onto ground that climbs on its own (Route 18 over the ridge north of the
    // loop) stacks the two into a short steep ramp. Raise the lifted stretch, never lower it so the
    // clearance holds, until no step is steeper than the road's limit plus 2 %. Where the lift is
    // gone (the interchange ramps meet the avenue there) nothing moves.
    const step = ((r.def.maxGrade || 0.08) + 0.02) * p.step;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = p.n - 2; i >= 0; i--) if (r.lift[i] > 0.5) this.raise(r, i, r.h[i + 1] - step);
      for (let i = 1; i < p.n; i++) if (r.lift[i] > 0.5) this.raise(r, i, r.h[i - 1] - step);
    }
  }

  /**
   * Where a slip road's own climb meets the stretch held at the carriageway's height, the two can
   * meet in a short kink steeper than the climb (the Route 18 ramps, 17 m up to the avenue). Even it
   * out by averaging any point steeper than the limit on either side, outside the held stretch and
   * clear of both ends, so the ramp still meets the carriageway and the road at its far end exactly.
   * @param {Road} r
   */
  easeSlip(r) {
    const p = r.path;
    const n = p.n;
    const slip = r.def.slip;
    const [a, b] = slip.kind === 'exit' ? [0, slip.rampNose + slip.gore] : [slip.rampNose - slip.gore, p.length];
    const lim = ((r.def.maxGrade || 0.06) + 0.005) * p.step;
    for (let it = 0; it < 800; it++) {
      let moved = false;
      for (let i = 4; i < n - 4; i++) {
        const s = i * p.step;
        if (s >= a && s <= b) continue;
        if (Math.abs(r.h[i] - r.h[i - 1]) > lim || Math.abs(r.h[i + 1] - r.h[i]) > lim) {
          r.h[i] = (r.h[i - 1] + r.h[i + 1]) / 2;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  /**
   * Raises a road point to `h` if it is lower. The lift stays the authored one (where the overpass
   * peaks over what it crosses); the raise is at most about a meter.
   * @param {Road} r @param {number} i @param {number} h
   */
  raise(r, i, h) {
    if (h > r.h[i]) r.h[i] = h;
  }

  cellKey(x, z) {
    const cx = Math.floor((x + OFF) / CELL);
    const cz = Math.floor((z + OFF) / CELL);
    if (cx < 0 || cz < 0 || cx >= W || cz >= W) return -1;
    return cz * W + cx;
  }

  /**
   * A divided road's second carriageway takes the height of the first at the same cross
   * section, so the level across the median is always the same.
   * @param {Road} r @param {Road} twin
   */
  copyTwin(r, twin) {
    const p = r.path;
    const t = twin.path;
    const hit = { s: 0, d: 0, x: 0, z: 0, i: 0 };
    let prev = -1;
    for (let i = 0; i < p.n; i++) {
      if (prev < 0) t.nearest(p.x[i], p.z[i], hit);
      else t.nearest(p.x[i], p.z[i], hit, prev - 90, prev + 90);
      prev = t.wrapIndex(Math.round(hit.s / t.step));
      r.h[i] = twin.heightAt(hit.s);
    }
  }

  /** @param {Road} r */
  buildProfile(r) {
    const p = r.path;
    const n = p.n;
    const elev = /** @type {number[][] | undefined} */ (/** @type {any} */ (r.def).elev);
    if ((r.surface === 'riverbed' || r.surface === 'ford' || r.def.lowBridge || /** @type {any} */ (r.def).cave) && elev?.length) {
      let k = 0;
      for (let i = 0; i < n; i++) {
        const s = i * p.step;
        while (k + 2 < elev.length && s > elev[k + 1][0]) k++;
        const [a, b] = [elev[k], elev[k + 1]];
        const t = Math.max(0, Math.min(1, (s - a[0]) / Math.max(1e-6, b[0] - a[0])));
        r.h[i] = a[1] + (b[1] - a[1]) * t;
      }
      return;
    }
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = blurredHeight(p.x[i], p.z[i]);
    const k = Math.max(1, Math.round((r.def.smooth || 20) / p.step));
    for (let i = 0; i < n; i++) {
      // Open roads shrink the window near their ends so the endpoints stay on the terrain.
      const kk = p.closed ? k : Math.min(k, i, n - 1 - i);
      let sum = 0;
      for (let j = -kk; j <= kk; j++) sum += raw[p.wrapIndex(i + j)];
      r.h[i] = sum / (2 * kk + 1);
    }
    // Where the hillside is steeper than a road can be, cut and fill instead of following it.
    // After the backward pass every neighbor pair is within the limit.
    const g = r.def.maxGrade;
    if (g) {
      const dh = g * p.step;
      // A closed road is clamped round and round so the seam obeys the limit too.
      const laps = p.closed ? 3 : 1;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < n * laps; i++) {
          const a = i % n;
          const b = (i - 1) % n;
          r.h[a] = Math.min(Math.max(r.h[a], r.h[b] - dh), r.h[b] + dh);
        }
        for (let i = n * laps - 2; i >= 0; i--) {
          const a = i % n;
          const b = (i + 1) % n;
          r.h[a] = Math.min(Math.max(r.h[a], r.h[b] - dh), r.h[b] + dh);
        }
      }
    }
    if (!r.def.chute) {
      for (const b of r.def.bumps || []) {
        const hit = p.nearest(b.at[0], b.at[1]);
        for (let i = 0; i < n; i++) {
          const u = (i * p.step - hit.s) / b.half;
          if (Math.abs(u) < 1) r.h[i] += b.height * 0.5 * (1 + Math.cos(Math.PI * u));
        }
      }
    }
  }

  /**
   * Builds a chute's vertical profile: meets every higher-priority road leg it crosses at that
   * road's height, holds a 12 m flat beyond each edge of every intermediate crossing, linearly
   * ramps between crossings, eases the outer 8 m corners when grade headroom allows, then adds bumps.
   * @param {Road} r
   */
  shapeChute(r) {
    const p = r.path;
    const n = p.n;
    const step = p.step;
    const hit = /** @type {RoadHit} */ ({ road: null, s: 0, d: 0, h: 0, edge: 0 });
    /** @type {{ road: Road, i0: number, i1: number, sMid: number, h: number, h0: number, h1: number, end: boolean }[]} */
    const groups = [];
    const exactH = r.walkKind ? new Float32Array(n).fill(NaN) : null;
    let cur = null;
    const flushGroup = () => {
      if (!cur) return;
      groups.push({
        road: cur.road, i0: cur.i0, i1: cur.i1, sMid: ((cur.i0 + cur.i1) * 0.5) * step,
        h: cur.hs.reduce((a, b) => a + b, 0) / cur.hs.length,
        h0: cur.hs[0], h1: cur.hs[cur.hs.length - 1], end: false,
      });
      cur = null;
    };
    for (let i = 0; i < n; i++) {
      const on = this.query(p.x[i], p.z[i], hit, 0, r.priority)
        && hit.road !== r
        && hit.road.def.cls !== 'ramp'
        && !pastEnd(hit.road, hit.s, p.x[i], p.z[i])
        && hit.edge <= 0;
      if (on) {
        const rh = hit.road.heightAt(hit.s);
        if (exactH) exactH[i] = rh;
        if (cur && cur.road === hit.road && i - cur.i1 <= Math.ceil(16 / step)) {
          cur.i1 = i;
          cur.hs.push(rh);
        } else {
          flushGroup();
          cur = { road: hit.road, i0: i, i1: i, hs: [rh] };
        }
      } else if (cur && i - cur.i1 > Math.ceil(16 / step)) {
        flushGroup();
      }
    }
    flushGroup();
    if (!groups.length) return;
    for (const g of groups) {
      if (g.i0 <= Math.ceil(10 / step) || g.i1 >= n - 1 - Math.ceil(10 / step)) g.end = true;
    }
    const fixed = new Uint8Array(n);
    const flatPad = r.walkKind ? Math.ceil(2 / step) : Math.ceil(12 / step);
    /** @type {{ i0: number, i1: number, h: number, h0: number, h1: number }[]} */
    const spans = [];
    for (const g of groups) {
      const a = g.end ? Math.max(0, g.i0) : Math.max(0, g.i0 - flatPad);
      const b = g.end ? Math.min(n - 1, g.i1) : Math.min(n - 1, g.i1 + flatPad);
      if (spans.length && a <= spans[spans.length - 1].i1) {
        const prev = spans[spans.length - 1];
        prev.i1 = Math.max(prev.i1, b);
        prev.h1 = g.h1;
      } else {
        spans.push({ i0: a, i1: b, h: g.h, h0: g.h0, h1: g.h1 });
      }
    }
    for (const sp of spans) {
      for (let i = sp.i0; i <= sp.i1; i++) {
        if (exactH) {
          r.h[i] = Number.isFinite(exactH[i]) ? exactH[i] : (i * 2 < sp.i0 + sp.i1 ? sp.h0 : sp.h1);
        } else {
          r.h[i] = sp.h;
        }
        fixed[i] = 1;
      }
    }
    if (spans[0].i0 > 0) {
      for (let i = 0; i < spans[0].i0; i++) r.h[i] = exactH ? spans[0].h0 : spans[0].h;
    }
    const lastSp = spans[spans.length - 1];
    if (lastSp.i1 < n - 1) {
      for (let i = lastSp.i1 + 1; i < n; i++) r.h[i] = exactH ? lastSp.h1 : lastSp.h;
    }
    for (let k = 0; k + 1 < spans.length; k++) {
      const a = spans[k].i1;
      const b = spans[k + 1].i0;
      const len = b - a;
      if (len <= 1) continue;
      const h0 = exactH ? r.h[a] : spans[k].h;
      const h1 = exactH ? r.h[b] : spans[k + 1].h;
      const dh = h1 - h0;
      const dist = len * step;
      const maxG = r.def.maxGrade || 0.24;
      if (r.walkKind) {
        // Put vertical-curve headroom into the convex upper crest first so a fast car does not launch.
        const room = Math.max(0, dist - Math.abs(dh) / Math.max(0.01, maxG - 0.002));
        const budget = Math.min(dist * 0.96, room * 2);
        const eBot = Math.max(0, Math.min(2.0, budget - 30));
        const eTop = Math.min(40, dist * 0.90, Math.max(0, budget - eBot));
        const eA = dh < 0 ? eTop : eBot;
        const eB = dh < 0 ? eBot : eTop;
        const totalArea = dist - 0.5 * (eA + eB);
        if (eA + eB >= 2 && totalArea > 1 && Math.abs(dh) / totalArea <= maxG - 0.0005) {
          for (let i = a + 1; i < b; i++) {
            const d = (i - a) * step;
            let frac;
            if (eA > 0 && d < eA) {
              frac = (0.5 * d * d / eA) / totalArea;
            } else if (eB > 0 && d > dist - eB) {
              const rem = dist - d;
              frac = 1 - (0.5 * rem * rem / eB) / totalArea;
            } else {
              frac = (d - 0.5 * eA) / totalArea;
            }
            r.h[i] = h0 + dh * frac;
          }
        } else {
          for (let i = a + 1; i < b; i++) r.h[i] = h0 + dh * ((i - a) / len);
        }
        continue;
      }
      const easeLen = Math.min(10, dist * 0.18);
      const canEase = easeLen >= 4 && Math.abs(dh) / Math.max(1, dist - easeLen) <= maxG - 0.004;
      for (let i = a + 1; i < b; i++) {
        const u = (i - a) / len;
        if (canEase) {
          const d = (i - a) * step;
          const e = easeLen;
          const totalArea = dist - e;
          let frac;
          if (d < e) frac = (0.5 * d * d / e) / totalArea;
          else if (d > dist - e) {
            const rem = dist - d;
            frac = 1 - (0.5 * rem * rem / e) / totalArea;
          } else frac = (d - 0.5 * e) / totalArea;
          r.h[i] = h0 + dh * frac;
        } else {
          r.h[i] = h0 + dh * u;
        }
      }
    }
    for (const b of r.def.bumps || []) {
      const bh = p.nearest(b.at[0], b.at[1]);
      for (let i = 0; i < n; i++) {
        if (fixed[i]) continue;
        const u = (i * step - bh.s) / b.half;
        if (Math.abs(u) < 1) r.h[i] += b.height * 0.5 * (1 + Math.cos(Math.PI * u));
      }
    }
  }

  /** @param {Road} r */
  blendJunctions(r) {
    const p = r.path;
    const n = p.n;
    const delta = new Float32Array(n);
    const fixed = new Uint8Array(n);
    /** Samples on another road's carriageway: a street may not move these, only its edges. */
    const hard = new Uint8Array(n);
    const hit = /** @type {RoadHit} */ ({ road: null, s: 0, d: 0, h: 0, edge: 0 });
    let any = false;
    for (let i = 0; i < n; i++) {
      // Underground stretches never snap to surface roads crossing the mountain above them.
      if (r.bores.length && r.boreAt(i * p.step)) continue;
      if (this.query(p.x[i], p.z[i], hit, 1.5, r.priority) && hit.road !== r) {
        const bedSnap = hit.road.surface === 'riverbed' && !r.def.ford && Math.abs(hit.road.heightAt(hit.s) - r.h[i]) > 3;
        const bedAvoid = r.surface === 'riverbed' && Math.abs(hit.road.heightAt(hit.s) - r.h[i]) > 3;
        if (hit.road.def.cls === 'ramp' || pastEnd(hit.road, hit.s, p.x[i], p.z[i]) || bedSnap || bedAvoid) continue;
        delta[i] = hit.road.heightAt(hit.s) - r.h[i];
        fixed[i] = 1;
        if (hit.edge <= -hit.road.walk) hard[i] = 1;
        any = true;
      }
    }
    if (r.def.link) {
      for (const end of [r.def.link.from, r.def.link.to]) {
        const target = this.byId.get(end.id);
        if (!target) continue;
        const targetH = target.heightAt(end.s);
        const pt = target.path.sample(end.s);
        for (let i = 0; i < n; i++) {
          if (Math.hypot(p.x[i] - pt.x, p.z[i] - pt.z) < 14) {
            delta[i] = targetH - r.h[i];
            fixed[i] = 1;
            hard[i] = 1;
            any = true;
          }
        }
      }
    }
    // A slip road shares an edge with its carriageway, so it takes the carriageway's height
    // all along that stretch and through the painted gore, where the two still look like one road.
    const slip = r.def.slip;
    const carriage = slip && this.byId.get(slip.carriageId);
    if (slip && carriage) {
      const [a, b] = slip.kind === 'exit' ? [0, slip.rampNose + slip.gore] : [slip.rampNose - slip.gore, p.length];
      for (let i = 0; i < n; i++) {
        const s = i * p.step;
        if (s < a || s > b) continue;
        const hitC = carriage.path.nearest(p.x[i], p.z[i]);
        delta[i] = carriage.heightAt(hitC.s) - r.h[i];
        fixed[i] = 1;
        hard[i] = 1;
        any = true;
      }
    }
    if (!any) return;
    // Spread the correction over enough road to stay climbable: about 5 % per meter of delta.
    let worst = 0;
    for (let i = 0; i < n; i++) if (fixed[i]) worst = Math.max(worst, Math.abs(delta[i]));
    const reach = Math.ceil(Math.min(450, Math.max(JUNCTION_BLEND, worst / 0.05)) / p.step);
    // The nearest fixed sample on each side, so two junctions close together blend into each other.
    const laps = p.closed ? 2 : 1;
    const far = 1e9;
    const dl = new Int32Array(n).fill(far);
    const dr = new Int32Array(n).fill(far);
    const il = new Int32Array(n).fill(-1);
    const ir = new Int32Array(n).fill(-1);
    let seen = -far;
    let seenAt = -1;
    for (let k = 0; k < n * laps; k++) {
      const i = k % n;
      if (fixed[i]) {
        seen = k;
        seenAt = i;
      }
      if (k >= (laps - 1) * n && seenAt >= 0) {
        dl[i] = k - seen;
        il[i] = seenAt;
      }
    }
    seen = far;
    seenAt = -1;
    for (let k = n * laps - 1; k >= 0; k--) {
      const i = k % n;
      if (fixed[i]) {
        seen = k;
        seenAt = i;
      }
      if (k < n && seenAt >= 0) {
        dr[i] = seen - k;
        ir[i] = seenAt;
      }
    }
    const weight = (d) => (d >= reach ? 0 : 1 - smoothstep(0, 1, d / reach));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (fixed[i]) {
        out[i] = delta[i];
        continue;
      }
      const wl = il[i] >= 0 ? weight(dl[i]) : 0;
      const wr = ir[i] >= 0 ? weight(dr[i]) : 0;
      // Between two junctions, run from one correction to the other (so each junction is met
      // exactly), fading out where both are far away.
      if (wl > 0 && wr > 0) {
        const t = dl[i] / (dl[i] + dr[i]);
        out[i] = (delta[il[i]] * (1 - t) + delta[ir[i]] * t) * Math.max(wl, wr);
      } else out[i] = wl > 0 ? wl * delta[il[i]] : wr > 0 ? wr * delta[ir[i]] : 0;
    }
    for (let i = 0; i < n; i++) r.h[i] += out[i];
    if (r.def.cls === 'street' && !r.walkKind) this.capStreetGrade(r, hard);
  }

  /** Finds the roads that `r` ends on and where it comes onto them. @param {Road} r */
  ownEnds(r) {
    if (r.path.closed || r.def.cls === 'ramp') return;
    const len = r.path.length;
    [0, 1].forEach((end) => {
      const s = end * len;
      const q = r.path.sample(s);
      const [x, z] = [q.x, q.z];
      let least = Infinity;
      for (const o of this.roads) {
        if (o === r || o.def.cls === 'ramp') continue;
        const h = o.path.nearest(x, z);
        const d = Math.hypot(h.x - x, h.z - z);
        if (d >= least || d > o.hwAt(h.s) || (!o.path.closed && (h.s < 8 || h.s > o.path.length - 8)) || Math.abs(o.heightAt(h.s) - r.heightAt(s)) > 1.2) continue;
        let back = 0;
        for (; back < 24; back += 0.5) {
          const p = r.path.sample(end ? len - back : back);
          const on = o.path.nearest(p.x, p.z);
          if (Math.hypot(on.x - p.x, on.z - p.z) > o.hwAt(on.s)) break;
        }
        // One that lies along the other ends beside it, not on it.
        if (back >= 24 || back > len / 2) continue;
        least = d;
        r.onto[end] = o.index;
        r.cut[end] = end ? len - back : back;
      }
    });
  }

  /**
   * Where a road meets one that climbs, a surface level from side to side stood up to 0.5 m over the other's at one edge and as far
   * under it at the other. It leans with the other road there, and comes level again over BANK_FADE. Its middle follows too, where the
   * other road leans itself or `applyLifts` raised it a little after the heights were matched.
   * @param {Road} r in the order of priority, so that what it meets is done
   */
  bankRoad(r) {
    const p = r.path;
    const n = p.n;
    const hit = /** @type {RoadHit} */ ({ road: null, s: 0, d: 0, h: 0, edge: 0 });
    const lean = new Float32Array(n);
    const rise = new Float32Array(n);
    const fixed = new Uint8Array(n);
    const hard = new Uint8Array(n);
    const core = new Uint8Array(n);
    const lane = new Uint8Array(n);
    let any = false;
    if (r.def.cls === 'ramp') return;
    for (let i = 0; i < n; i++) {
      if (r.lift[i] > 0.01 || (r.bores.length && r.boreAt(i * p.step))) continue;
      const s = i * p.step;
      const hw = r.hwAt(s);
      const end = r.onto[0] >= 0 && s < r.cut[0] + REACH_ON ? 0 : r.onto[1] >= 0 && s > r.cut[1] - REACH_ON ? 1 : -1;
      if (end >= 0) {
        const o = this.roads[r.onto[end]];
        const at = o.path.nearest(p.x[i], p.z[i]);
        hit.road = o;
        hit.s = at.s;
        hit.d = at.d;
        hit.edge = Math.hypot(at.x - p.x[i], at.z - p.z[i]) - o.hwAt(at.s) - o.walk;
      } else if (!this.query(p.x[i], p.z[i], hit, 1.5 + hw, r.priority) || hit.road === r) continue;
      const o = hit.road;
      if (o.def.cls === 'ramp' || pastEnd(o, hit.s, p.x[i], p.z[i])) continue;
      // A road that ends on this one follows it, not the other way round.
      if ((o.onto[0] === r.index && hit.s < 40) || (o.onto[1] === r.index && hit.s > o.path.length - 40)) continue;
      // At a slant one edge comes onto the other road before the middle does.
      const across = o.path.sample(hit.s);
      const cos = Math.abs(across.tx * p.tx[i] + across.tz * p.tz[i]);
      const edge = hit.edge - (cos < 0.8 ? cos * hw : 0);
      if (edge > 1.5) continue;
      const off = o.heightAt(hit.s, hit.d) - r.h[i];
      if (Math.abs(off) > ELEVATED) continue;
      const a = o.path.closed ? hit.s - 5 : Math.max(0, hit.s - 5);
      const b = o.path.closed ? hit.s + 5 : Math.min(o.path.length, hit.s + 5);
      const climb = (o.heightAt(b) - o.heightAt(a)) / (b - a);
      const t = o.path.sample(hit.s);
      const lx = p.tz[i];
      const lz = -p.tx[i];
      lean[i] = climb * (t.tx * lx + t.tz * lz) + o.bank[Math.min(o.path.n - 1, Math.round(o.path.wrapS(hit.s) / o.path.step) % o.path.n)] * (t.tz * lx - t.tx * lz);
      rise[i] = off;
      if (edge <= 0) hard[i] = 1;
      if (hit.edge <= p.step - o.walk) core[i] = 1;
      if (hit.edge <= -o.walk) lane[i] = 1;
      fixed[i] = 1;
      any = true;
    }
    if (!any) return;
    const near = (/** @type {Float32Array} */ from, /** @type {number} */ reach, /** @type {Float32Array} */ to) => {
      const steps = Math.ceil(reach / p.step);
      for (let i = 0; i < n; i++) {
        if (fixed[i]) {
          to[i] += from[i];
          continue;
        }
        // The nearest crossing on each side, weighed by how near it is.
        let sum = 0;
        let weight = 0;
        let most = 0;
        for (const way of [-1, 1]) {
          for (let k = 1; k < steps; k++) {
            const j = p.closed ? p.wrapIndex(i + way * k) : i + way * k;
            if (j < 0 || j >= n) break;
            if (!fixed[j]) continue;
            const w = 1 - smoothstep(0, steps, k);
            sum += from[j] * w;
            weight += w;
            most = Math.max(most, w);
            break;
          }
        }
        if (weight) to[i] += (sum / weight) * most;
      }
    };
    r.bank.fill(0);
    near(lean, BANK_FADE, r.bank);
    if (!r.def.chute && !r.walkKind) near(rise, JUNCTION_BLEND, r.h);
    // Between two crossings too close for that, only their carriageways hold their height, with a sample beside them if it can be.
    if (r.def.cls === 'street' && !r.walkKind && this.capStreetGrade(r, hard) > 0.1 && this.capStreetGrade(r, core) > 0.1) this.capStreetGrade(r, lane);
  }

  /**
   * Keeps a town street at or below 10 % between its carriageway anchors (W-01), with a little
   * margin under the cap for sampling. Anchors on another road's carriageway stay exact;
   * samples on its sidewalk or skirt may move, so two junctions close together share the climb
   * instead of stepping between their heights.
   * @param {Road} r @param {Uint8Array} hard
   */
  capStreetGrade(r, hard) {
    const p = r.path;
    const n = p.n;
    const dh = STREET_GRADE * p.step;
    const d2 = 2 * p.step;
    const maxCurv = STREET_CURV * d2;
    const clampGrade = () => {
      let moved = false;
      for (let i = 1; i < n; i++) {
        const d = r.h[i] - r.h[i - 1];
        if (d > dh) {
          if (!hard[i]) { r.h[i] = r.h[i - 1] + dh; moved = true; }
          else if (!hard[i - 1]) { r.h[i - 1] = r.h[i] - dh; moved = true; }
        } else if (d < -dh) {
          if (!hard[i]) { r.h[i] = r.h[i - 1] - dh; moved = true; }
          else if (!hard[i - 1]) { r.h[i - 1] = r.h[i] + dh; moved = true; }
        }
      }
      for (let i = n - 2; i >= 0; i--) {
        const d = r.h[i] - r.h[i + 1];
        if (d > dh) {
          if (!hard[i]) { r.h[i] = r.h[i + 1] + dh; moved = true; }
          else if (!hard[i + 1]) { r.h[i + 1] = r.h[i] - dh; moved = true; }
        } else if (d < -dh) {
          if (!hard[i]) { r.h[i] = r.h[i + 1] - dh; moved = true; }
          else if (!hard[i + 1]) { r.h[i + 1] = r.h[i] + dh; moved = true; }
        }
      }
      return moved;
    };
    for (let pass = 0; pass < 8; pass++) if (!clampGrade()) break;
    // Spread any sharp vertical break along the street without moving hard crossing anchors.
    if (n < 5) return 0;
    const relax = (/** @type {number} */ stride, /** @type {number} */ limit) => {
      let moved = false;
      const count = p.closed ? n : n - 2 * stride;
      for (let k = 0; k < count; k++) {
        const i = p.closed ? k : k + stride;
        const a = p.wrapIndex(i - stride);
        const c = p.wrapIndex(i + stride);
        const curv = r.h[c] - 2 * r.h[i] + r.h[a];
        if (Math.abs(curv) <= limit) continue;
        const wa = hard[a] ? 0 : 1;
        const wb = hard[i] ? 0 : -2;
        const wc = hard[c] ? 0 : 1;
        const denom = wa * wa + wb * wb + wc * wc;
        if (!denom) continue;
        const err = curv - Math.sign(curv) * limit;
        const step = -err / denom;
        if (wa) r.h[a] += wa * step;
        if (wb) r.h[i] += wb * step;
        if (wc) r.h[c] += wc * step;
        moved = true;
      }
      return moved;
    };
    for (let pass = 0; pass < 400; pass++) {
      const mg = clampGrade();
      const m2 = relax(2, maxCurv);
      if (!mg && !m2) break;
    }
    // Between two crossings too close for both, the steepness counts for more than the break.
    let steep = 0;
    for (let i = 1; i < n; i++) steep = Math.max(steep, Math.abs(r.h[i] - r.h[i - 1]));
    for (let pass = 0; steep > 0.1 * p.step && pass < 8; pass++) if (!clampGrade()) break;
    let sharpest = 0;
    for (let i = 2; i < n - 2; i++) sharpest = Math.max(sharpest, Math.abs(r.h[i + 2] - 2 * r.h[i] + r.h[i - 2]) / d2);
    return sharpest;
  }

  /**
   * The road under (x, z), if any. Includes the sloped skirt beyond the edge. A road on a
   * deck is only found by something at or above its surface: pass the height `y` of the
   * thing asking. Without it, only roads on the ground are found, so props, trees and the
   * terrain carve ignore overpasses.
   * @param {number} x @param {number} z @param {RoadHit} out
   * @param {number} [extra] extra reach past the skirt
   * @param {number} [minPriority] ignore roads at or below this priority
   * @param {number} [y] height of the asker; roads on a deck above y + 1.6 are skipped
   */
  query(x, z, out, extra = 0, minPriority = -Infinity, y = -Infinity) {
    const best = this._best;
    const bestI = this._bestI;
    const touched = this._touched;
    let nt = 0;
    const cx = Math.floor((x + OFF) / CELL);
    const cz = Math.floor((z + OFF) / CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= W || iz >= W) continue;
        const list = this.cells[iz * W + ix];
        for (let k = 0; k < list.length; k += 2) {
          const r = this.roads[list[k]];
          if (r.priority <= minPriority) continue;
          const i = list[k + 1];
          const ex = r.path.x[i] - x;
          const ez = r.path.z[i] - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < best[r.index]) {
            if (best[r.index] === Infinity) touched[nt++] = r.index;
            best[r.index] = d2;
            bestI[r.index] = i;
          }
        }
      }
    }
    let found = null;
    let foundD = 0;
    let foundS = 0;
    let foundDeck = false;
    let foundBore = false;
    let foundPast = false;
    let foundAd = 0;
    for (let t = 0; t < nt; t++) {
      const r = this.roads[touched[t]];
      const bi = bestI[r.index];
      best[r.index] = Infinity;
      const h = r.path.refine(bi, x, z, this._hit);
      // Past the end of an open road only the true distance counts, not its sideways part.
      const ad = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z));
      const hw = r.hwAt(h.s) + r.walk;
      // A jump of earth is there where one stands on it, and ends at its lip in the air.
      if (/** @type {any} */ (r.def).rampLift && (ad > hw || h.s > r.path.length - 0.05)) continue;
      const bore = r.bores.length > 0 && r.boreAt(h.s);
      if (bore) {
        if (y === -Infinity || y > r.heightAt(h.s) + BORE_TOP || ad > r.hwAt(h.s) + BORE.wall + BORE.rock) continue;
      } else if (ad > hw + r.skirt + extra) continue;
      const riverSpan = r.riverSpans ? r.riverSpanAt(h.s) : null;
      const deck = !bore && ((r.lifted && r.liftAt(h.s) > (/** @type {any} */ (r.def).rampLift ? 0.02 : ELEVATED)) || riverSpan !== null);
      if (deck && r.heightAt(h.s) > y + (riverSpan ? 1.5 : DECK_REACH)) continue;
      // Cut where it comes onto another road, it still has its own edge that lies beside that one.
      const end = h.s < r.cut[0] ? 0 : h.s > r.cut[1] ? 1 : -1;
      const past = pastTip(r, h.s, x, z) || (end >= 0 && this.reaches(r.onto[end], x, z));
      const onR = bore ? ad <= r.hwAt(h.s) + BORE.wall : ad <= hw;
      const onFound = found ? (foundBore ? foundAd <= found.hwAt(foundS) + BORE.wall : foundAd <= found.hwAt(foundS) + found.walk) : false;
      let better;
      if (!found) better = true;
      else if (bore !== foundBore) {
        // Keep an underground bore from losing to a surface road passing over the mountain above it.
        const rH = r.heightAt(h.s);
        const fH = found.heightAt(foundS);
        if (bore && fH > y + BORE.roof) better = true;
        else if (foundBore && rH > y + BORE.roof) better = false;
        else better = onR !== onFound ? onR : past !== foundPast ? foundPast : (r.priority > found.priority || (r.priority === found.priority && ad < foundAd));
      } else {
        better = (deck && !foundDeck) || (deck === foundDeck && (onR !== onFound ? onR : past !== foundPast ? foundPast : (r.priority > found.priority || (r.priority === found.priority && ad < foundAd))));
      }
      if (better) {
        found = r;
        foundD = h.d;
        foundS = h.s;
        foundDeck = deck;
        foundBore = bore;
        foundPast = past;
        foundAd = ad;
      }
    }
    if (!found) return false;
    const edge = foundAd - found.hwAt(foundS) - found.walk;
    out.road = found;
    out.s = foundS;
    out.d = foundD;
    out.edge = edge;
    out.lift = found.liftAt(foundS);
    out.h = found.heightAt(foundS, foundD) - (!foundBore && edge > 0 ? Math.min(1, edge / found.skirt) * SINK : 0);
    if (this.hasBores) out.bore = foundBore;
    return true;
  }

  /**
   * The bore containing `(x, z, y)` (below its roof, within its walls, and not far below its floor),
   * or null. Returns null immediately when no road on the map has bores.
   * @param {number} x @param {number} z @param {number} y
   * @returns {{ road: Road, bore: BoreSpan, s: number, d: number, h: number, hw: number } | null}
   */
  boreAt(x, z, y) {
    if (!this.hasBores || y === -Infinity) return null;
    const best = this._best;
    const bestI = this._bestI;
    const touched = this._touched;
    let nt = 0;
    const cx = Math.floor((x + OFF) / CELL);
    const cz = Math.floor((z + OFF) / CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= W || iz >= W) continue;
        const list = this.cells[iz * W + ix];
        for (let k = 0; k < list.length; k += 2) {
          const r = this.roads[list[k]];
          if (!r.bores.length) continue;
          const i = list[k + 1];
          const ex = r.path.x[i] - x;
          const ez = r.path.z[i] - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < best[r.index]) {
            if (best[r.index] === Infinity) touched[nt++] = r.index;
            best[r.index] = d2;
            bestI[r.index] = i;
          }
        }
      }
    }
    let found = null;
    let bestAd = Infinity;
    for (let t = 0; t < nt; t++) {
      const r = this.roads[touched[t]];
      const bi = bestI[r.index];
      best[r.index] = Infinity;
      const h = r.path.refine(bi, x, z, this._hit);
      const bore = r.boreSpanAt(h.s);
      if (!bore) continue;
      const ad = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z));
      const hw = r.hwAt(h.s);
      if (ad > hw + BORE.wall + BORE.rock) continue;
      const rh = r.heightAt(h.s, h.d);
      if (y > rh + BORE_TOP || y < rh - 1) continue;
      if (ad < bestAd) {
        bestAd = ad;
        found = { road: r, bore, s: h.s, d: h.d, h: rh, hw };
      }
    }
    return found;
  }

  /**
   * Highest bore roof over `(x, z)` regardless of caller height, or `-Infinity` if none.
   * @param {number} x @param {number} z
   */
  boreRoofAt(x, z) {
    if (!this.hasBores) return -Infinity;
    const best = this._best;
    const bestI = this._bestI;
    const touched = this._touched;
    let nt = 0;
    const cx = Math.floor((x + OFF) / CELL);
    const cz = Math.floor((z + OFF) / CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= W || iz >= W) continue;
        const list = this.cells[iz * W + ix];
        for (let k = 0; k < list.length; k += 2) {
          const r = this.roads[list[k]];
          if (!r.bores.length) continue;
          const i = list[k + 1];
          const ex = r.path.x[i] - x;
          const ez = r.path.z[i] - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < best[r.index]) {
            if (best[r.index] === Infinity) touched[nt++] = r.index;
            best[r.index] = d2;
            bestI[r.index] = i;
          }
        }
      }
    }
    let top = -Infinity;
    for (let t = 0; t < nt; t++) {
      const r = this.roads[touched[t]];
      const bi = bestI[r.index];
      best[r.index] = Infinity;
      const h = r.path.refine(bi, x, z, this._hit);
      if (!r.boreAt(h.s)) continue;
      const ad = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z));
      if (ad > r.hwAt(h.s) + BORE.wall) continue;
      const roof = r.heightAt(h.s) + BORE.roof;
      if (roof > top) top = roof;
    }
    return top;
  }

  /** Whether (x, z) lies on road number `i`, its sidewalks included. @param {number} i @param {number} x @param {number} z */
  reaches(i, x, z) {
    const r = this.roads[i];
    const h = r.path.nearest(x, z);
    return Math.hypot(x - h.x, z - h.z) <= r.hwAt(h.s) + r.walk;
  }

  /**
   * Whether (x, z) is within `margin` of the carriageway of any road at the asker's level, not
   * only of the road `query` picks: a prop on one road's sidewalk can stand in another road that
   * crosses it at a slant (the placement audit, `tools/propaudit.mjs`). A road on a deck counts
   * only within 4 m of height `y`; a road on the ground always counts.
   * @param {number} x @param {number} z @param {number} margin @param {number} [y]
   * @param {Road} [skip] a road not to count (a deck asking about the ground under it)
   * @param {number} [level] count only roads whose surface is within this of `y`, on the ground or not
   */
  carriageway(x, z, margin, y = -Infinity, skip, level = Infinity) {
    const best = this._best;
    const bestI = this._bestI;
    const touched = this._touched;
    let nt = 0;
    const cx = Math.floor((x + OFF) / CELL);
    const cz = Math.floor((z + OFF) / CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= W || iz >= W) continue;
        const list = this.cells[iz * W + ix];
        for (let k = 0; k < list.length; k += 2) {
          const r = this.roads[list[k]];
          const i = list[k + 1];
          const ex = r.path.x[i] - x;
          const ez = r.path.z[i] - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < best[r.index]) {
            if (best[r.index] === Infinity) touched[nt++] = r.index;
            best[r.index] = d2;
            bestI[r.index] = i;
          }
        }
      }
    }
    let on = false;
    for (let t = 0; t < nt; t++) {
      const r = this.roads[touched[t]];
      const bi = bestI[r.index];
      best[r.index] = Infinity;
      if (on || r === skip || (skip && r.def.twin === skip.id)) continue;
      const h = r.path.refine(bi, x, z, this._hit);
      const ad = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z));
      if (r.bores.length > 0 && r.boreAt(h.s)) {
        if (y === -Infinity || y > r.heightAt(h.s) + BORE.roof || ad > r.hwAt(h.s) + BORE.wall) continue;
      } else if (ad > r.hwAt(h.s) + margin) continue;
      if (((r.lifted && r.liftAt(h.s) > ELEVATED) || (r.riverSpans && r.riverSpanAt(h.s))) && Math.abs(r.heightAt(h.s) - y) > 4) continue;
      if (level < Infinity && Math.abs(r.heightAt(h.s) - y) > level) continue;
      on = true;
    }
    return on;
  }

  /**
   * Nearest road edge within `reach` meters, for carving terrain and placing props.
   * A road on a deck is ignored unless it is cut into the ground: pass the natural ground
   * height `groundH` here and a lifted road only counts when it is within 2 m of it.
   * `out.low` is the lowest surface of any road whose edge is within `flat` meters, so terrain
   * shaped to the nearest road never rises through another one close by on a hillside.
   * @param {number} x @param {number} z @param {number} reach @param {RoadHit & { low?: number }} out
   * @param {number} [groundH] @param {number} [flat]
   */
  influence(x, z, reach, out, groundH = -Infinity, flat = 0) {
    const rc = Math.ceil(reach / CELL);
    const cx = Math.floor((x + OFF) / CELL);
    const cz = Math.floor((z + OFF) / CELL);
    const best = this._best;
    const bestI = this._bestI;
    const touched = this._touched;
    let nt = 0;
    for (let dz = -rc; dz <= rc; dz++) {
      for (let dx = -rc; dx <= rc; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= W || iz >= W) continue;
        const list = this.cells[iz * W + ix];
        for (let k = 0; k < list.length; k += 2) {
          const r = this.roads[list[k]];
          const i = list[k + 1];
          const ex = r.path.x[i] - x;
          const ez = r.path.z[i] - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < best[r.index]) {
            if (best[r.index] === Infinity) touched[nt++] = r.index;
            best[r.index] = d2;
            bestI[r.index] = i;
          }
        }
      }
    }
    let found = false;
    let bestEdge = Infinity;
    out.low = Infinity;
    for (let t = 0; t < nt; t++) {
      const r = this.roads[touched[t]];
      const bi = bestI[r.index];
      best[r.index] = Infinity;
      const h = r.path.refine(bi, x, z, this._hit);
      if (r.bores.length > 0 && r.boreAt(h.s)) continue;
      if (r.def.lowBridge || r.surface === 'ford' || r.surface === 'riverbed') continue;
      // Past the end of an open road `d` is only the sideways part of the distance, which would
      // carve a trench at the end road's height straight on into the land beyond it.
      const edge = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z)) - r.hwAt(h.s) - r.walk;
      if (edge > reach) continue;
      // Terrain is not shaped to a road that has left the ground; the road below is.
      const lift = r.liftAt(h.s);
      if (lift > ELEVATED + 0.4 && r.heightAt(h.s) - groundH > ELEVATED) continue;
      if (edge < flat) out.low = Math.min(out.low, r.heightAt(h.s, h.d));
      if (edge >= bestEdge) continue;
      bestEdge = edge;
      found = true;
      out.road = r;
      out.s = h.s;
      out.d = h.d;
      out.edge = edge;
      out.lift = lift;
      out.h = r.heightAt(h.s, h.d);
    }
    return found;
  }
}
