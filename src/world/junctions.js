/**
 * Where surface roads meet: crossings (two roads pass through each other) and T junctions (a road
 * ends on the side of another), found from the road geometry rather than from a grid. Pure. The
 * road builder paves each junction as one patch and stops skirts and sidewalks short of it; the
 * traffic network can use the same list. Lifted parts of roads (bridges, decks) never form a
 * junction with what passes under them.
 */

import { pastEnd } from './roads.js';

/** Road classes that meet at junctions. Expressways and ramps only meet through slip roads. */
const MEETS = new Set(['street', 'arterial', 'mountain', 'forest']);
const STEP = 4;
const CELL = 48;
/** Junction points closer than this are one junction. */
const MERGE = 10;
/** Lift above which a road is on a bridge, not at a junction. */
const LIFTED = 0.5;

/**
 * @typedef {import('./roads.js').Road} Road
 * @typedef {{ road: Road, s: number, dir: 1 | -1, reach: number }} Arm  a road leaving the junction: from s,
 *   in direction dir; `reach` how far along it the junction's patch runs (`armReach`)
 * @typedef {{ x: number, z: number, arms: Arm[], r: number, kind: 'cross' | 'tee', hf?: { at(x: number, z: number): number } }} Junction
 *   `r` is the radius of the paved patch: the widest crossing road's half width plus a little; `hf` the land (`Ground` gives it), which the patch
 *   lies on where no road is
 */

/**
 * @param {Road[]} roads
 * @returns {Junction[]}
 */
export function findJunctions(roads) {
  const list = roads.filter((r) => MEETS.has(r.def.cls || 'street') && r.surface === 'asphalt');
  /** @type {{ x: number, z: number, hits: { road: Road, s: number }[], tee: boolean }[]} */
  const points = [];
  /** @type {Map<number, { r: number, s0: number, x0: number, z0: number, x1: number, z1: number }[]>} */
  const cells = new Map();
  const key = (cx, cz) => cx * 92821 + cz;
  list.forEach((road, ri) => {
    const p = road.path;
    for (let s = 0; s < p.length; s += STEP) {
      const s1 = Math.min(p.length, s + STEP);
      const a = p.sample(s);
      const b = p.sample(s1);
      const seg = { r: ri, s0: s, x0: a.x, z0: a.z, x1: b.x, z1: b.z };
      const cx0 = Math.floor(Math.min(a.x, b.x) / CELL);
      const cx1 = Math.floor(Math.max(a.x, b.x) / CELL);
      const cz0 = Math.floor(Math.min(a.z, b.z) / CELL);
      const cz1 = Math.floor(Math.max(a.z, b.z) / CELL);
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const k = key(cx, cz);
          let c = cells.get(k);
          if (!c) cells.set(k, (c = []));
          c.push(seg);
        }
      }
    }
  });
  const seen = new Set();
  for (const segs of cells.values()) {
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const A = segs[i];
        const B = segs[j];
        if (A.r === B.r) continue;
        const hit = intersect(A, B);
        if (!hit) continue;
        const ra = list[A.r];
        const rb = list[B.r];
        const sa = A.s0 + hit.t * STEP;
        const sb = B.s0 + hit.u * STEP;
        const tag = `${Math.min(A.r, B.r)}:${Math.max(A.r, B.r)}:${Math.round(hit.x / 4)}:${Math.round(hit.z / 4)}`;
        if (seen.has(tag)) continue;
        seen.add(tag);
        if (ra.liftAt(sa) > LIFTED || rb.liftAt(sb) > LIFTED || Math.abs(ra.heightAt(sa) - rb.heightAt(sb)) > 3) continue;
        if ((ra.bores.length && ra.boreAt(sa)) || (rb.bores.length && rb.boreAt(sb))) continue;
        points.push({ x: hit.x, z: hit.z, hits: [{ road: ra, s: sa }, { road: rb, s: sb }], tee: false });
      }
    }
  }
  // T junctions: a road's end on the side of another road (a crossing found above may already
  // hold it when the end pokes a little past the centre line).
  for (const road of list) {
    if (road.path.closed) continue;
    for (const s of [0, road.path.length]) {
      const q = road.path.sample(s);
      if (road.liftAt(s) > LIFTED || (road.bores.length && road.boreAt(s))) continue;
      let best = null;
      for (const other of list) {
        if (other === road) continue;
        const h = other.path.nearest(q.x, q.z);
        const d = Math.abs(h.d);
        const atEnd = !other.path.closed && (h.s < 6 || h.s > other.path.length - 6);
        if (d > other.hwAt(h.s) + 3 || atEnd || other.liftAt(h.s) > LIFTED || Math.abs(road.heightAt(s) - other.heightAt(h.s)) > 3 || (other.bores.length && other.boreAt(h.s))) continue;
        if (!best || d < best.d) best = { other, s: h.s, d };
      }
      if (best) {
        const o = best.other.path.sample(best.s);
        points.push({ x: o.x, z: o.z, hits: [{ road, s }, { road: best.other, s: best.s }], tee: true });
      }
    }
  }
  return shareRoads(merge(points));
}

/**
 * Two junctions on the same road share it: an arm's patch runs at most half the way to the next
 * junction it leads to (and never under the junction's own radius), so two close crossings' patches,
 * sidewalk gaps and markings do not run into each other.
 * @param {Junction[]} junctions
 */
function shareRoads(junctions) {
  /** @type {Map<Road, { j: Junction, s: number }[]>} */
  const byRoad = new Map();
  for (const j of junctions) {
    for (const arm of j.arms) {
      const list = byRoad.get(arm.road) || [];
      if (!list.some((e) => e.j === j)) list.push({ j, s: arm.s });
      byRoad.set(arm.road, list);
    }
  }
  for (const j of junctions) {
    for (const arm of j.arms) {
      const p = arm.road.path;
      for (const o of byRoad.get(arm.road) || []) {
        if (o.j === j) continue;
        let ds = (o.s - arm.s) * arm.dir;
        if (p.closed) ds = ((ds % p.length) + p.length) % p.length;
        if (ds <= 0) continue;
        arm.reach = Math.min(arm.reach, Math.max(j.r + 2.5, ds / 2));
      }
    }
  }
  return junctions;
}

/** Segment intersection, with the fraction along each. */
function intersect(A, B) {
  const ax = A.x1 - A.x0;
  const az = A.z1 - A.z0;
  const bx = B.x1 - B.x0;
  const bz = B.z1 - B.z0;
  const den = ax * bz - az * bx;
  if (Math.abs(den) < 1e-9) return null;
  const cx = B.x0 - A.x0;
  const cz = B.z0 - A.z0;
  const t = (cx * bz - cz * bx) / den;
  const u = (cx * az - cz * ax) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: A.x0 + ax * t, z: A.z0 + az * t };
}

/**
 * Joins points closer than MERGE into one junction and turns each road through it into arms.
 * @param {{ x: number, z: number, hits: { road: Road, s: number }[], tee: boolean }[]} points
 * @returns {Junction[]}
 */
function merge(points) {
  /** @type {Junction[]} */
  const out = [];
  const used = new Uint8Array(points.length);
  for (let i = 0; i < points.length; i++) {
    if (used[i]) continue;
    const group = [points[i]];
    used[i] = 1;
    for (let k = 0; k < group.length; k++) {
      for (let j = 0; j < points.length; j++) {
        if (used[j]) continue;
        if (Math.hypot(points[j].x - group[k].x, points[j].z - group[k].z) < MERGE) {
          used[j] = 1;
          group.push(points[j]);
        }
      }
    }
    const x = group.reduce((a, p) => a + p.x, 0) / group.length;
    const z = group.reduce((a, p) => a + p.z, 0) / group.length;
    /** @type {Map<Road, number>} */
    const at = new Map();
    for (const p of group) for (const h of p.hits) if (!at.has(h.road)) at.set(h.road, h.s);
    /** @type {Arm[]} */
    const arms = [];
    let r = 0;
    for (const [road, s0] of at) {
      const s = road.path.nearest(x, z).s;
      const hw = road.hwAt(s);
      r = Math.max(r, hw);
      const len = road.path.length;
      if (road.path.closed || s > 6) arms.push({ road, s, dir: -1, reach: 0 });
      if (road.path.closed || s < len - 6) arms.push({ road, s, dir: 1, reach: 0 });
      void s0;
    }
    const j = { x, z, arms, r: r + 1.5, kind: /** @type {'tee' | 'cross'} */ (group.some((p) => p.tee) && arms.length < 4 ? 'tee' : 'cross') };
    for (const arm of arms) arm.reach = armReach(j, arm);
    out.push(j);
  }
  return out;
}

/** How far a slanted crossing's patch may run along an arm (m). */
const REACH_MAX = 20;

/**
 * How far along an arm the junction's patch runs, and the arm's sidewalks stay dropped: 2.5 m past
 * the junction's radius, or past where both of the arm's edges (sidewalks included) are clear of
 * every other road of the junction, whichever is further. Where a street crosses another at a slant
 * the other's carriageway stays under the arm well past the radius, and the arm's sidewalks were
 * drawn across it (R-01, 147 at 0.10.46).
 * @param {Junction} j @param {Arm} arm
 */
function armReach(j, arm) {
  const road = arm.road;
  const p = road.path;
  const others = [...new Set(j.arms.map((a) => a.road))].filter((r) => r !== road);
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const hit = { s: 0, d: 0, x: 0, z: 0, i: 0 };
  const way = { x: 0, z: 0, tx: 0, tz: 1 };
  const covered = (x, z) => others.some((o) => {
    const at = j.arms.find((a) => a.road === o);
    const lo = Math.floor(((at ? at.s : 0) - REACH_MAX - 20) / o.path.step);
    const h = o.path.nearest(x, z, hit, lo, lo + Math.ceil((2 * REACH_MAX + 40) / o.path.step));
    if (Math.abs(h.d) >= o.hwAt(h.s) + o.walk) return false;
    // A street that begins where this one ends and goes on the same way does not lie under it past that end.
    const past = Math.hypot(x - h.x, z - h.z) > Math.abs(h.d) + 1;
    const t = o.path.sample(h.s, way);
    return !past || Math.abs(t.tx * q.tx + t.tz * q.tz) < 0.9;
  });
  let clear = 0;
  for (let t = 0; t <= REACH_MAX; t += 0.5) {
    const s = arm.s + arm.dir * t;
    if (!p.closed && (s < 0 || s > p.length)) break;
    p.sample(p.wrapS(s), q);
    const w = road.hwAt(p.wrapS(s)) + road.walk;
    if (covered(q.x + q.tz * w, q.z - q.tx * w) || covered(q.x - q.tz * w, q.z + q.tx * w)) clear = t + 0.5;
    else if (t > j.r + 2) break;
  }
  return Math.max(j.r, clear) + 2.5;
}

/**
 * The stretches of each road that lie inside a junction, for the road builder to drop skirts and
 * sidewalks there: per road, [s0, s1] pairs.
 * @param {Junction[]} junctions
 * @returns {Map<Road, number[][]>}
 */
export function junctionSpans(junctions) {
  /** @type {Map<Road, number[][]>} */
  const out = new Map();
  for (const j of junctions) {
    for (const arm of j.arms) {
      const reach = arm.reach;
      // A road that ends here may poke a little past the middle: that tip belongs to the junction too.
      const ends = !arm.road.path.closed && !j.arms.some((a) => a.road === arm.road && a.dir !== arm.dir);
      const span = arm.dir > 0 ? [ends ? 0 : arm.s - 1, arm.s + reach] : [arm.s - reach, ends ? arm.road.path.length : arm.s + 1];
      if (!out.has(arm.road)) out.set(arm.road, []);
      out.get(arm.road).push(span);
    }
  }
  return out;
}

/**
 * Where an expressway, a ramp, a gravel track or a pedestrian walk meets a road with a sidewalk,
 * the sidewalk opens for it: such an end is no junction of `junctions.js`, and the curb ran on
 * across the lanes.
 * @param {Road[]} roads
 */
export function walkGaps(roads) {
  /** @type {Map<Road, { side: 1 | -1, a: number, b: number, drop?: number }[]>} */
  const out = new Map();
  for (const road of roads) {
    if (road.path.closed) continue;
    if (road.walkKind) {
      const p = road.path;
      for (const other of roads) {
        if (other === road || !other.walk) continue;
        // Collect every contiguous contact span (ends and any crossed middle street).
        /** @type {{ s0: number, s1: number }[]} */
        const hits = [];
        for (let s = 0; s <= p.length; s += 2) {
          const atS = Math.min(p.length, s);
          const q = p.sample(atS);
          const h = other.path.nearest(q.x, q.z);
          const d = Math.hypot(h.x - q.x, h.z - q.z);
          if (d <= other.hwAt(h.s) + other.walk + 2.5) {
            const last = hits[hits.length - 1];
            if (last && atS - last.s1 <= 6) last.s1 = atS;
            else hits.push({ s0: atS, s1: atS });
          }
        }
        for (const span of hits) {
          let a = Infinity;
          let b = -Infinity;
          for (let s = span.s0; s <= span.s1; s += 1) {
            const q = p.sample(s);
            const on = other.path.nearest(q.x, q.z).s;
            const half = road.hwAt(s) + 1.2;
            a = Math.min(a, on - half);
            b = Math.max(b, on + half);
          }
          if (!Number.isFinite(a)) continue;
          const mid = p.sample((span.s0 + span.s1) * 0.5);
          const mh = other.path.nearest(mid.x, mid.z);
          const at = other.path.sample(mh.s);
          const sides = new Set();
          if (span.s0 > 2) {
            const prev = p.sample(Math.max(0, span.s0 - 6));
            sides.add((prev.x - at.x) * at.tz - (prev.z - at.z) * at.tx > 0 ? 1 : -1);
          }
          if (span.s1 < p.length - 2) {
            const next = p.sample(Math.min(p.length, span.s1 + 6));
            sides.add((next.x - at.x) * at.tz - (next.z - at.z) * at.tx > 0 ? 1 : -1);
          }
          if (!out.has(other)) out.set(other, []);
          for (const side of sides) out.get(other).push({ side, a, b, drop: 1.2 });
        }
      }
      continue;
    }
    if (road.def.cls !== 'expressway' && road.def.cls !== 'ramp' && road.surface !== 'gravel') continue;
    for (const s of [0, road.path.length]) {
      const q = { ...road.path.sample(s) };
      for (const other of roads) {
        if (!other.walk) continue;
        const h = other.path.nearest(q.x, q.z);
        const d = Math.hypot(h.x - q.x, h.z - q.z);
        if (d > other.hw + other.walk + 2) continue;
        const at = other.path.sample(h.s);
        // It may come in at a slant or on a curve: the opening is as long as all of it from the middle to the sidewalk's outer edge.
        let a = Infinity;
        let b = -Infinity;
        for (let t = 0; t <= other.hw + other.walk + 2; t += 2) {
          const p = road.path.sample(s ? s - t : t);
          const on = other.path.nearest(p.x, p.z).s;
          const half = road.hwAt(s ? s - t : t) + 1;
          a = Math.min(a, on - half);
          b = Math.max(b, on + half);
        }
        // The end itself may lie on the other road's middle: where it comes from tells the side.
        const from = road.path.sample(s ? s - other.hw - 6 : other.hw + 6);
        if (!out.has(other)) out.set(other, []);
        out.get(other).push({ side: (from.x - at.x) * at.tz - (from.z - at.z) * at.tx > 0 ? 1 : -1, a, b });
      }
    }
  }
  return out;
}

/**
 * Arc-length spans `[a, b]` on each vehicle road where a pedestrian walk meets or crosses it.
 * Used by poles, lamps, and street trees so roadside fixtures never stand in a walk mouth.
 * @param {Road[]} roads
 * @returns {Map<Road, [number, number][]>}
 */
export function walkMouthSpans(roads) {
  /** @type {Map<Road, [number, number][]>} */
  const out = new Map();
  for (const road of roads) {
    if (!road.walkKind) continue;
    const p = road.path;
    for (const other of roads) {
      if (other === road || other.walkKind) continue;
      /** @type {{ s0: number, s1: number }[]} */
      const hits = [];
      for (let s = 0; s <= p.length; s += 2) {
        const atS = Math.min(p.length, s);
        const q = p.sample(atS);
        const h = other.path.nearest(q.x, q.z);
        const d = Math.hypot(h.x - q.x, h.z - q.z);
        if (d <= other.hwAt(h.s) + other.walk + 3) {
          const last = hits[hits.length - 1];
          if (last && atS - last.s1 <= 6) last.s1 = atS;
          else hits.push({ s0: atS, s1: atS });
        }
      }
      for (const span of hits) {
        let a = Infinity;
        let b = -Infinity;
        for (let s = span.s0; s <= span.s1; s += 1) {
          const q = p.sample(s);
          const on = other.path.nearest(q.x, q.z).s;
          const half = road.hwAt(s) + 3.5;
          a = Math.min(a, on - half);
          b = Math.max(b, on + half);
        }
        if (!Number.isFinite(a)) continue;
        let list = out.get(other);
        if (!list) out.set(other, (list = []));
        list.push([a, b]);
      }
    }
  }
  return out;
}

/**
 * The paved patch of a junction: a polygon through the edges (sidewalks included) of every road
 * leaving it, 2.5 m past its radius, round the center, and the height its center is laid at (a
 * little above the highest road there, so lane paint and curbs stop at it). Where two arms leave
 * more than half a turn apart (the outside of a bend, two roads meeting end to end at an angle) a
 * chord between their ends would cut inside the bend and leave its outer corner bare (R-01's holes),
 * so the polygon runs out to where their outer edges meet. Null with fewer than three corners. The
 * road builder paves it (`junctionPatch`) and the seam audit (`tools/seamaudit.mjs`) checks it.
 * @param {Junction} j
 * @returns {{ pts: [number, number][], y: number } | null}
 */
export function junctionOutline(j) {
  /** @type {{ a: number, tx: number, tz: number, v: { a: number, p: [number, number] }[], reach: number }[]} */
  const arms = [];
  let y = -Infinity;
  for (const arm of j.arms) {
    const road = arm.road;
    const s = road.path.wrapS(arm.s + arm.dir * arm.reach);
    const q = road.path.sample(s);
    const w = road.hwAt(s) + road.walk;
    y = Math.max(y, road.heightAt(road.path.wrapS(arm.s)) + 0.012 * road.priority);
    const v = [];
    for (const k of [-1, 1]) {
      const x = q.x + q.tz * w * k;
      const z = q.z - q.tx * w * k;
      v.push({ a: Math.atan2(x - j.x, z - j.z), p: /** @type {[number, number]} */ ([x, z]) });
    }
    const a = Math.atan2(q.x - j.x, q.z - j.z);
    // Each end's two corners in turn round the center, starting from the side nearer the arm before.
    v.sort((m, n) => wrap(m.a - a) - wrap(n.a - a));
    arms.push({ a, tx: q.tx * arm.dir, tz: q.tz * arm.dir, v, reach: arm.reach });
  }
  if (arms.length * 2 < 3) return null;
  arms.sort((m, n) => m.a - n.a);
  /** @type {[number, number][]} */
  const pts = [];
  arms.forEach((arm, i) => {
    pts.push(arm.v[0].p, arm.v[1].p);
    const next = arms[(i + 1) % arms.length];
    const gap = arms.length === 1 ? Math.PI * 2 : (next.a - arm.a + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2;
    if (gap < Math.PI + 0.09) return;
    const corner = meet(arm.v[1].p, arm.tx, arm.tz, next.v[0].p, next.tx, next.tz);
    if (corner && Math.hypot(corner[0] - j.x, corner[1] - j.z) < Math.max(arm.reach, next.reach) * 2.5) pts.push(corner);
  });
  // A bend or a slant can carry a road's own edge outside the straight lines between the corners: there it runs out to the edge.
  for (const arm of j.arms) {
    const p = arm.road.path;
    for (let t = 1; t < arm.reach; t += 2) {
      const at = arm.s + arm.dir * t;
      if (!p.closed && (at < 0 || at > p.length)) break;
      const s = p.wrapS(at);
      const q = p.sample(s);
      const w = arm.road.hwAt(s) + arm.road.walk;
      for (const k of [-w, w]) growTo(pts, j, q.x + q.tz * k, q.z - q.tx * k);
    }
  }
  return { pts, y: y + 0.006 };
}

/** Takes (x, z) into the outline round `j` when it lies outside. @param {[number, number][]} pts @param {Junction} j @param {number} x @param {number} z */
function growTo(pts, j, x, z) {
  const [cx, cz] = [x - j.x, z - j.z];
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = [pts[i][0] - j.x, pts[i][1] - j.z];
    const b = pts[(i + 1) % pts.length];
    const [bx, bz] = [b[0] - j.x, b[1] - j.z];
    const den = ax * bz - az * bx;
    if (Math.abs(den) < 1e-6) continue;
    const u = (cx * bz - cz * bx) / den;
    const v = (ax * cz - az * cx) / den;
    if (u < 0 || v < 0) continue;
    if ((u + v - 1) * Math.hypot(cx, cz) > 0.15 * (u + v)) pts.splice(i + 1, 0, [x, z]);
    return;
  }
}

/** An angle wrapped into (-PI, PI]. @param {number} a */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Where the line through `p` along (tx, tz) meets the line through `q` along (ux, uz); null when
 * they are near parallel. @param {[number, number]} p @param {[number, number]} q
 */
function meet(p, tx, tz, q, ux, uz) {
  const den = tx * uz - tz * ux;
  if (Math.abs(den) < 0.05) return null;
  const k = ((q[0] - p[0]) * uz - (q[1] - p[1]) * ux) / den;
  return /** @type {[number, number]} */ ([p[0] + tx * k, p[1] + tz * k]);
}

/** How far a patch is laid above the highest road under it (m), so lane paint and curbs stop at it. */
const PATCH_LIFT = 0.006;
/**
 * A patch is cut finer until no road under it shows through by more than PATCH_UNDER, nor does it
 * stand more than PATCH_OVER over a road (m): where two roads cross on a slope the highest surface
 * has a crease no coarse grid follows, and a patch a few centimeters proud there is not seen.
 */
const PATCH_UNDER = 0.01;
const PATCH_OVER = 0.08;
const PATCH_MAX_CUTS = 4;

/**
 * The height of the road surface under (x, z) inside a junction: the highest of its roads whose
 * carriageway or sidewalk reaches there (with their small priority lift), or -Infinity off all of them.
 * With `walks` false only the carriageways count. Out past a road's end that road counts only where no other one is.
 * @param {Junction} j @param {number} x @param {number} z @param {boolean} [walks]
 */
export function junctionSurface(j, x, z, walks = true) {
  let best = -Infinity;
  let ended = -Infinity;
  for (const arm of j.arms) {
    const r = arm.road;
    const p = r.path;
    const reach = j.r + 14;
    const h = p.nearest(x, z, undefined, Math.floor((arm.s - reach) / p.step), Math.ceil((arm.s + reach) / p.step));
    if (Math.abs(h.d) > r.hwAt(h.s) + (walks ? r.walk + 0.5 : 0)) continue;
    const y = r.heightAt(h.s, h.d) + 0.012 * r.priority;
    if (pastEnd(r, h.s, x, z)) ended = Math.max(ended, y);
    else best = Math.max(best, y);
  }
  return best === -Infinity ? ended : best;
}

/**
 * The paved patch of a junction as triangles that follow its roads: the outline (`junctionOutline`)
 * fanned from the center, each fan triangle cut into a grid of `cuts` per side, every point laid
 * `PATCH_LIFT` over the highest road under it. A junction on level ground stays one fan; on a
 * slope the fan is cut finer until it fits its roads (`PATCH_UNDER`, `PATCH_OVER`), so it neither stands over
 * an arm where it meets it nor lets a crossing road show through it (a flat patch at the highest
 * road's height did both: 393 steps at 0.10.46).
 * @param {Junction} j
 * @returns {{ tris: number[][][], y: number, cuts: number } | null} each triangle three [x, y, z]
 */
export function junctionPatch(j) {
  if (!patchMemo.has(j)) patchMemo.set(j, makePatch(j));
  return /** @type {ReturnType<typeof makePatch>} */ (patchMemo.get(j));
}

/** Patches made so far: the road builder, the markings and the seam audit all ask. @type {WeakMap<Junction, any>} */
const patchMemo = new WeakMap();

/**
 * A triangle whose drawn side is its upper one. From 0.12.51 to 0.54.0 the patches lay face down, so nobody saw them and every crossing
 * showed the bare ground. @param {number[]} a @param {number[]} b @param {number[]} c
 */
const faceUp = (a, b, c) => ((b[2] - a[2]) * (c[0] - a[0]) > (b[0] - a[0]) * (c[2] - a[2]) ? [a, b, c] : [a, c, b]);

/** @param {Junction} j @returns {{ tris: number[][][], y: number, cuts: number } | null} */
function makePatch(j) {
  const o = junctionOutline(j);
  if (!o) return null;
  const center = o.y - PATCH_LIFT;
  /** @type {Map<string, number>} */
  const memo = new Map();
  const yAt = (x, z) => {
    const k = `${x.toFixed(3)},${z.toFixed(3)}`;
    let y = memo.get(k);
    if (y === undefined) {
      y = junctionSurface(j, x, z);
      // Off the roads it lies on the land: at the middle's height it hung up to 1.4 m in the air beside a crossing on a slope.
      if (y === -Infinity) y = j.hf ? j.hf.at(x, z) + 0.02 : center;
      memo.set(k, (y += PATCH_LIFT));
    }
    return y;
  };
  const build = (cuts) => {
    const tris = [];
    const pts = o.pts;
    for (let k = 0; k < pts.length; k++) {
      const [ax, az] = pts[k];
      const [bx, bz] = pts[(k + 1) % pts.length];
      const P = [];
      for (let u = 0; u <= cuts; u++) {
        P.push([]);
        for (let v = 0; v <= cuts - u; v++) {
          const x = j.x + ((ax - j.x) * u + (bx - j.x) * v) / cuts;
          const z = j.z + ((az - j.z) * u + (bz - j.z) * v) / cuts;
          P[u].push([x, u + v === 0 ? o.y : yAt(x, z), z]);
        }
      }
      for (let u = 0; u < cuts; u++) {
        for (let v = 0; v < cuts - u; v++) {
          tris.push(faceUp(P[u][v], P[u + 1][v], P[u][v + 1]));
          if (v + 1 < cuts - u) tris.push(faceUp(P[u + 1][v], P[u + 1][v + 1], P[u][v + 1]));
        }
      }
    }
    return tris;
  };
  for (let cuts = 1; ; cuts++) {
    const tris = build(cuts);
    if (cuts >= PATCH_MAX_CUTS || fits(j, tris)) return { tris, y: o.y, cuts };
  }
}

/**
 * Whether every triangle of a patch fits the carriageways under its middle and its edges' middles (a
 * sidewalk's outer edge, where the surface ends, no straight patch edge can follow).
 */
function fits(j, tris) {
  for (const [a, b, c] of tris) {
    for (const [wa, wb] of FIT_AT) {
      const wc = 1 - wa - wb;
      const x = a[0] * wa + b[0] * wb + c[0] * wc;
      const z = a[2] * wa + b[2] * wb + c[2] * wc;
      const s = junctionSurface(j, x, z, false);
      if (s === -Infinity) continue;
      const off = a[1] * wa + b[1] * wb + c[1] * wc - s - PATCH_LIFT;
      if (off < -PATCH_UNDER || off > PATCH_OVER) return false;
    }
  }
  return true;
}

/** Where `fits` looks in a triangle, as weights of two of its corners: the middle and along each edge. */
const FIT_AT = [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.25, 0.75], [0.75, 0.25], [0.25, 0], [0.75, 0], [0, 0.25], [0, 0.75]];

/**
 * The height of a junction's patch at (x, z), or null outside it.
 * @param {{ tris: number[][][] }} patch @param {number} x @param {number} z
 */
export function patchHeight(patch, x, z) {
  for (const [a, b, c] of patch.tris) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-9) continue;
    const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    const l3 = 1 - l1 - l2;
    if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) return l1 * a[1] + l2 * b[1] + l3 * c[1];
  }
  return null;
}

/** The sine below which a crossing counts as this slanted, so a near-parallel meeting stays finite. */
const CLEAR_SIN = 0.35;
/** The most a slant adds to a crossing's clearance (m): a street meeting a ring almost along it (R-04) would wait far back. */
const CLEAR_SLANT = 8;

/**
 * How far along a road from where it crosses another its carriageway is clear of the other's: the
 * other's half width at a right angle, more at a slant (the other road stays under this one's near
 * edge further out). The traffic stops this far back plus a margin (`net.js`) and the zebra lies
 * just past it (`markings.js`), so at a slanted crossing neither stands in the other road.
 * @param {number} hwOther the crossed road's half width @param {number} hwSelf this road's
 * @param {number} sin the sine of the angle between the two roads
 */
export function crossClear(hwOther, hwSelf, sin) {
  const s = Math.max(Math.abs(sin), CLEAR_SIN);
  return Math.min((hwOther + hwSelf * Math.sqrt(1 - s * s)) / s, hwOther + CLEAR_SLANT);
}
