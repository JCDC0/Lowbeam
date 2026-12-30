/**
 * Road paint at the town's junctions, Japanese style: a zebra crossing across every arm that has a
 * sidewalk, just outside the road it crosses, and a stop line across the lanes coming in behind it.
 * The traffic stops 3.5 m past the crossed road's edge plus its gap (net.js, sim.js), so the line
 * lies about a meter ahead of the waiting cars' bumpers. Pure.
 */

import { crossClear, junctionPatch, patchHeight } from './junctions.js';

/**
 * Meters: the gap from the crossed road's edge to the zebra, the zebra's depth, its bars and
 * spaces, the gap to the stop line and the line's width.
 */
export const MARKING = { gap: 0.6, zebra: 3.2, bar: 0.45, space: 0.45, toLine: 0.4, line: 0.45 };

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number, w: number, d: number, kind: 'zebra' | 'stop', road: string, patch?: { tris: number[][][] } | null }} Marking
 * A painted rectangle centered on (x, y, z), `w` across the road and `d` along it, its local +z
 * along the road (`yaw`), pointing away from its junction.
 */

/** Meters: the widest carriageway a junction's paint can reach (expressways never meet at one). */
const MAX_HALF = 8;
/** Meters a zebra may reach into another road's carriageway outside its junction's pavement. */
const OVERLAP = 0.1;
/** Meters a zebra's corner must stay clear of another road's carriageway outside its junction's pavement. */
const CORNER_CLEAR = 0.3;
/** The grid a zebra's rectangle is checked on (m), a fifth of a paint bar. */
const SAMPLE = 0.2;
/** Meters: how far a junction's paint can lie from its center, a road's half width included. */
const REACH = 32;

/**
 * @param {import('./junctions.js').Junction[]} junctions
 * @param {import('./roads.js').Road[]} [roads]
 * @returns {Marking[]}
 */
export function placeMarkings(junctions, roads = []) {
  /** @type {Marking[]} */
  const out = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const M = MARKING;
  const near = nearRoads(junctions);
  // Where two junctions sit close, an arm's paint can fall in the other one: it is left out there.
  const inOther = (j, x, z) => junctions.some((o) => o !== j && Math.abs(o.x - x) < o.r + 3 && Math.abs(o.z - z) < o.r + 3 && Math.hypot(o.x - x, o.z - z) < o.r + 2);
  for (const j of junctions) {
    const patch = junctionPatch(j);
    const roads = near.get(j) || [];
    for (const arm of j.arms) {
      const road = arm.road;
      if (!road.walk) continue;
      let cross = 0;
      const own = road.path.sample(road.path.wrapS(arm.s));
      for (const other of j.arms) {
        if (other.road === road) continue;
        const os = other.road.path.wrapS(other.s);
        const o = other.road.path.sample(os);
        cross = Math.max(cross, crossClear(other.road.hwAt(os), road.hwAt(road.path.wrapS(arm.s)), own.tx * o.tz - own.tz * o.tx));
      }
      if (cross === 0) continue;
      // The zebra and the stop line have to fit on the arm's own part of the road: between two close
      // junctions they would lie over the other's.
      if (cross + M.gap + M.zebra + M.toLine + M.line > arm.reach + 3) continue;
      const at = (dist) => {
        const s = road.path.closed ? road.path.wrapS(arm.s + arm.dir * dist) : arm.s + arm.dir * dist;
        if (s < 0 || s > road.path.length) return null;
        road.path.sample(s, q);
        // On the patch where it reaches, else on the arm, either way just over the asphalt.
        const on = patch && patchHeight(patch, q.x, q.z);
        const y = (on ?? road.heightAt(s) + 0.012 * road.priority + 0.006) + 0.008;
        return { x: q.x, y, z: q.z, tx: q.tx * arm.dir, tz: q.tz * arm.dir, hw: road.hwAt(s) };
      };
      const z = at(cross + M.gap + M.zebra / 2);
      if (!z || inOther(j, z.x, z.z)) continue;
      // Two junctions whose arms meet halfway would paint two zebras on one spot.
      if (out.some((m) => m.kind === 'zebra' && Math.hypot(m.x - z.x, m.z - z.z) < 6)) continue;
      /** @type {Marking} */
      const zebra = { x: z.x, y: z.y, z: z.z, yaw: Math.atan2(z.tx, z.tz), w: z.hw * 2 - 0.5, d: M.zebra, kind: 'zebra', road: road.id, patch };
      // A crossing that would lie over another road outside the junction's pavement is left out:
      // two junctions close together painted theirs across each other's lanes (R-03, 0.12.55).
      if (overZebra(zebra, patch, roads)) continue;
      out.push(zebra);
      const l = at(cross + M.gap + M.zebra + M.toLine + M.line / 2);
      if (!l || inOther(j, l.x, l.z)) continue;
      // The lanes coming in are on the left of the way they come, which is back along the arm.
      const lx = -l.tz;
      const lz = l.tx;
      const w = l.hw - 0.3;
      out.push({ x: l.x + lx * (w / 2 + 0.15), y: l.y, z: l.z + lz * (w / 2 + 0.15), yaw: Math.atan2(l.tx, l.tz), w, d: M.line, kind: 'stop', road: road.id, patch });
    }
  }
  // Every road a pedestrian walk meets (except expressways) gets a zebra crossing in front of the mouth.
  for (const walk of roads) {
    if (!walk.walkKind) continue;
    const p = walk.path;
    for (const other of roads) {
      if (other === walk || other.walkKind || other.def.cls === 'expressway' || other.def.cls === 'ramp') continue;
      /** @type {{ s: number, d: number }[]} */
      const spots = [];
      for (let s = 0; s <= p.length; s += 2) {
        const atS = Math.min(p.length, s);
        const wq = p.sample(atS);
        const h = other.path.nearest(wq.x, wq.z);
        const d = Math.hypot(h.x - wq.x, h.z - wq.z);
        if (d <= other.hwAt(h.s) + 1.5) {
          const last = spots[spots.length - 1];
          if (!last || Math.abs(h.s - last.s) > 12) spots.push({ s: h.s, d });
          else if (d < last.d) { last.s = h.s; last.d = d; }
        }
      }
      for (const sp of spots) {
        const oq = other.path.sample(sp.s);
        if (out.some((m) => m.kind === 'zebra' && Math.hypot(m.x - oq.x, m.z - oq.z) < 5)) continue;
        const y = other.heightAt(sp.s) + 0.012 * other.priority + 0.014;
        const hw = other.hwAt(sp.s);
        out.push({
          x: oq.x, y, z: oq.z, yaw: Math.atan2(oq.tx, oq.tz),
          w: Math.max(2.4, hw * 2 - 0.5), d: M.zebra, kind: 'zebra', road: other.id, patch: null,
        });
      }
    }
  }
  return out;
}

/**
 * Every road's path bounding box against the paint of each junction: only the roads whose paths
 * come within REACH of a junction can have their carriageway over its paint.
 * @param {import('./junctions.js').Junction[]} junctions
 * @returns {Map<import('./junctions.js').Junction, import('./roads.js').Road[]>}
 */
function nearRoads(junctions) {
  /** @type {Map<import('./roads.js').Road, { x0: number, x1: number, z0: number, z1: number }>} */
  const boxes = new Map();
  for (const j of junctions) {
    for (const arm of j.arms) {
      const road = arm.road;
      if (boxes.has(road)) continue;
      const p = road.path;
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (let i = 0; i < p.n; i++) {
        if (p.x[i] < x0) x0 = p.x[i];
        if (p.x[i] > x1) x1 = p.x[i];
        if (p.z[i] < z0) z0 = p.z[i];
        if (p.z[i] > z1) z1 = p.z[i];
      }
      boxes.set(road, { x0, x1, z0, z1 });
    }
  }
  const roads = [...boxes.keys()];
  /** @type {Map<import('./junctions.js').Junction, import('./roads.js').Road[]>} */
  const out = new Map();
  for (const j of junctions) {
    /** @type {import('./roads.js').Road[]} */
    const list = [];
    for (const road of roads) {
      const b = /** @type {{ x0: number, x1: number, z0: number, z1: number }} */ (boxes.get(road));
      if (j.x > b.x0 - REACH && j.x < b.x1 + REACH && j.z > b.z0 - REACH && j.z < b.z1 + REACH) list.push(road);
    }
    out.set(j, list);
  }
  return out;
}

/**
 * Whether a zebra would lie over another road's carriageway where it leaves its junction's
 * pavement by more than OVERLAP meters. Only the roads whose paths come near are checked, and a
 * road is tested point by point only where its carriageway reaches the paint.
 * @param {Marking} m @param {{ tris: number[][][] } | null} patch @param {import('./roads.js').Road[]} roads
 */
function overZebra(m, patch, roads) {
  for (const road of roads) {
    if (road.id === m.road || road.def.twin === m.road) continue;
    if (!overRoad(m, road)) continue;
    if (overOtherRoad(m, patch, road)) return true;
  }
  return false;
}

/**
 * Whether the carriageway of a road reaches the rectangle of a marking by more than OVERLAP
 * meters: the distance from each segment of the road's center line to the rectangle, against the
 * road's half width along it.
 * @param {Marking} m @param {import('./roads.js').Road} road
 */
function overRoad(m, road) {
  const p = road.path;
  const half = Math.hypot(m.w, m.d) / 2;
  const hit = p.nearest(m.x, m.z);
  if (Math.hypot(hit.x - m.x, hit.z - m.z) > half + MAX_HALF) return false;
  const span = half + MAX_HALF + p.step;
  const n = Math.ceil((2 * span) / p.step);
  const a = { x: 0, z: 0, tx: 0, tz: 1 };
  const b = { x: 0, z: 0, tx: 0, tz: 1 };
  for (let k = 0; k <= n; k++) {
    const s = hit.s - span + k * p.step;
    if (!p.closed && (s < 0 || s + p.step > p.length)) continue;
    const hw = Math.max(road.hwAt(s), road.hwAt(s + p.step));
    p.sample(s, a);
    p.sample(s + p.step, b);
    // Skip a piece of the road whose nearest point is well off the paint.
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((m.x - a.x) * dx + (m.z - a.z) * dz) / l2));
    if (Math.hypot(m.x - a.x - dx * t, m.z - a.z - dz * t) > half + hw) continue;
    if (segmentToRect(a.x, a.z, b.x, b.z, m) < hw + CORNER_CLEAR) return true;
  }
  return false;
}

/**
 * Whether the part of a marking outside its junction's patch reaches a road's carriageway by more
 * than OVERLAP meters. Paint on the patch stands on the junction, where every road is paved; paint
 * off it is on a road, which must be the marking's own.
 * @param {Marking} m @param {{ tris: number[][][] } | null} patch @param {import('./roads.js').Road} road
 */
function overOtherRoad(m, patch, road) {
  const c = Math.cos(m.yaw);
  const s = Math.sin(m.yaw);
  const hit = { s: 0, d: 0, x: 0, z: 0, i: 0 };
  for (const [u, v] of [[-m.w / 2, -m.d / 2], [m.w / 2, -m.d / 2], [-m.w / 2, m.d / 2], [m.w / 2, m.d / 2]]) {
    const x = m.x + c * u + s * v;
    const z = m.z - s * u + c * v;
    if (patch && patchHeight(patch, x, z) !== null) continue;
    const h = road.path.nearest(x, z, hit);
    const dist = Math.max(Math.abs(h.d), Math.hypot(h.x - x, h.z - z)) - road.hwAt(h.s);
    if (dist >= CORNER_CLEAR) continue;
    if (road.lifted && Math.abs(road.heightAt(h.s) - m.y) > 2) continue;
    return true;
  }
  const nw = Math.max(1, Math.ceil(m.w / SAMPLE));
  const nd = Math.max(1, Math.ceil(m.d / SAMPLE));
  for (let i = 0; i <= nw; i++) {
    for (let k = 0; k <= nd; k++) {
      const u = -m.w / 2 + (m.w * i) / nw;
      const v = -m.d / 2 + (m.d * k) / nd;
      const x = m.x + c * u + s * v;
      const z = m.z - s * u + c * v;
      if (patch && patchHeight(patch, x, z) !== null) continue;
      const h = road.path.nearest(x, z, hit);
      const depth = road.hwAt(h.s) - Math.max(Math.abs(h.d), Math.hypot(h.x - x, h.z - z));
      if (depth <= OVERLAP) continue;
      if (road.lifted && Math.abs(road.heightAt(h.s) - m.y) > 2) continue;
      return true;
    }
  }
  return false;
}

/**
 * The distance from a segment to a marking's rectangle, its sides along `yaw`; 0 when they cross.
 * @param {number} ax @param {number} az @param {number} bx @param {number} bz @param {Marking} m
 */
function segmentToRect(ax, az, bx, bz, m) {
  const c = Math.cos(m.yaw);
  const s = Math.sin(m.yaw);
  const ua = (ax - m.x) * c - (az - m.z) * s;
  const va = (ax - m.x) * s + (az - m.z) * c;
  const ub = (bx - m.x) * c - (bz - m.z) * s;
  const vb = (bx - m.x) * s + (bz - m.z) * c;
  const hw = m.w / 2;
  const hd = m.d / 2;
  const du = ub - ua;
  const dv = vb - va;
  let t0 = 0;
  let t1 = 1;
  let crosses = true;
  for (const [p, q, h] of [[ua, du, hw], [va, dv, hd]]) {
    if (Math.abs(q) < 1e-12) {
      if (p < -h || p > h) crosses = false;
    } else {
      let l = (-h - p) / q;
      let r = (h - p) / q;
      if (l > r) [l, r] = [r, l];
      t0 = Math.max(t0, l);
      t1 = Math.min(t1, r);
      if (t0 > t1) crosses = false;
    }
  }
  if (crosses) return 0;
  const toRect = (/** @type {number} */ u, /** @type {number} */ v) => Math.hypot(Math.max(Math.abs(u) - hw, 0), Math.max(Math.abs(v) - hd, 0));
  const toLine = (/** @type {number} */ u, /** @type {number} */ v) => {
    const t = Math.min(1, Math.max(0, ((u - ua) * du + (v - va) * dv) / (du * du + dv * dv || 1)));
    return Math.hypot(u - ua - du * t, v - va - dv * t);
  };
  let best = Math.min(toRect(ua, va), toRect(ub, vb));
  for (const [u, v] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) best = Math.min(best, toLine(u, v));
  return best;
}
