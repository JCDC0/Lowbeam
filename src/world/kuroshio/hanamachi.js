// @ts-check
/**
 * What hangs, stands and lies in HANAMACHI's streets (pure): `kabukimon` gates at two ways in,
 * `chochin` eaves at eight places, `ishidoro` lanterns at every crossing's free corner and two at
 * each way in, a stone `ditch` along the longest street with door slabs and red railing, twelve
 * weeping `willow` trees, `andon` lamps beside every second house door, cut-stone `paving` along
 * street edges and crossings, and breakable street clutter.
 */

import { makeRng } from '../../core/rng.js';
import { POOL_CELL } from '../../render/pool-grid.js';
import { inPolygon } from '../citygen.js';
import { homeShape, isHome } from '../homes.js';
import { andon, chochin, ditch, ishidoro, kabukimon, paving, willow } from '../street-life.js';
import { placePagoda } from './pagoda.js';
import { findQuarter, isByLot, isNearCrossing, placeQuarter, quarterRoads } from './quarter.js';

const MAX_HANAMACHI_LIGHTS = 60;
const CELL_LIGHT_CAP = 14;
const MAX_CHOCHIN = 8;
const MAX_GATES = 2;
const MAX_WILLOWS = 12;
const MIN_ANDON_GAP = 3.2;
const MAX_ANDON = 26;
const DITCH_WIDTH = 1.2;
const PAVING_WIDTH = 0.6;
const MAX_CLUTTER = 15;
const CLUTTER_SIZE = /** @type {Record<string, { w: number, d: number }>} */ ({
  umbrella: { w: 1.25, d: 1.25 },
  bench: { w: 1.75, d: 0.48 },
  bucket: { w: 0.78, d: 0.68 },
  lantern: { w: 0.44, d: 0.44 },
  barrel: { w: 0.62, d: 0.62 },
});

/**
 * @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d
 * @returns {number} fraction along `ab` or `-1`
 */
function segHit(a, b, c, d) {
  const rx = b[0] - a[0];
  const rz = b[1] - a[1];
  const sx = d[0] - c[0];
  const sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-6) return -1;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}

/**
 * Checks whether `(x, z)` lies within any keep disc of HANAMACHI.
 * @param {import('./quarter.js').QuarterDef} quarter @param {number} x @param {number} z @param {number} [pad]
 */
function inKeep(quarter, x, z, pad = 0) {
  return quarter.keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + pad);
}

/**
 * Checks whether an oriented rectangle overlaps any non-flat building footprint.
 * @param {import('../scatter.js').Building[]} buildings
 * @param {number} x @param {number} z @param {number} hx @param {number} hz @param {number} yaw
 * @param {number} [pad]
 */
function hitsBuilding(buildings, x, z, hx, hz, yaw, pad = 0) {
  const c0 = Math.cos(yaw);
  const s0 = Math.sin(yaw);
  for (const b of buildings) {
    if (b.kind === 'parking' || b.kind === 'garden') continue;
    const rSum = Math.hypot(hx + pad, hz + pad) + Math.hypot(b.w * 0.5, b.d * 0.5);
    if (Math.hypot(b.x - x, b.z - z) > rSum) continue;
    const c1 = Math.cos(b.yaw);
    const s1 = Math.sin(b.yaw);
    let separated = false;
    for (const [ux, uz] of [[c0, -s0], [s0, c0], [c1, -s1], [s1, c1]]) {
      const m0 = x * ux + z * uz;
      const e0 = Math.abs((hx + pad) * (c0 * ux - s0 * uz)) + Math.abs((hz + pad) * (s0 * ux + c0 * uz));
      const m1 = b.x * ux + b.z * uz;
      const e1 = Math.abs((b.w * 0.5) * (c1 * ux - s1 * uz)) + Math.abs((b.d * 0.5) * (s1 * ux + c1 * uz));
      if (m0 + e0 <= m1 - e1 || m1 + e1 <= m0 - e0) {
        separated = true;
        break;
      }
    }
    if (!separated) return true;
  }
  return false;
}

/**
 * Tracks 24 m pool-grid cell light counts so HANAMACHI lights stay within 60 total
 * and avoid overflowing the 16-light pool cell cap.
 * @param {import('../scatter.js').BakeLight[]} existing
 */
function createLightBudget(existing) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  const mark = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    const c0 = Math.floor((x - r) / POOL_CELL);
    const c1 = Math.floor((x + r) / POOL_CELL);
    const r0 = Math.floor((z - r) / POOL_CELL);
    const r1 = Math.floor((z + r) / POOL_CELL);
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = (cx + 0.5) * POOL_CELL;
        const mz = (cz + 0.5) * POOL_CELL;
        const nx = Math.max(Math.abs(x - mx) - POOL_CELL * 0.5, 0);
        const nz = Math.max(Math.abs(z - mz) - POOL_CELL * 0.5, 0);
        if (Math.hypot(nx, nz) >= r) continue;
        const k = `${cx},${cz}`;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
  };
  for (const l of existing) mark(l.x, l.z, l.range);
  let used = 0;

  return {
    /** @param {import('../street-life.js').PlacedLife} item */
    filter(item) {
      if (!item.lights.length) return item;
      if (used + item.lights.length > MAX_HANAMACHI_LIGHTS) {
        item.lights = [];
        return item;
      }
      for (const l of item.lights) {
        const c0 = Math.floor((l.x - l.range) / POOL_CELL);
        const c1 = Math.floor((l.x + l.range) / POOL_CELL);
        const r0 = Math.floor((l.z - l.range) / POOL_CELL);
        const r1 = Math.floor((l.z + l.range) / POOL_CELL);
        for (let cz = r0; cz <= r1; cz++) {
          for (let cx = c0; cx <= c1; cx++) {
            const mx = (cx + 0.5) * POOL_CELL;
            const mz = (cz + 0.5) * POOL_CELL;
            const nx = Math.max(Math.abs(l.x - mx) - POOL_CELL * 0.5, 0);
            const nz = Math.max(Math.abs(l.z - mz) - POOL_CELL * 0.5, 0);
            if (Math.hypot(nx, nz) >= l.range) continue;
            if ((counts.get(`${cx},${cz}`) || 0) >= CELL_LIGHT_CAP) {
              item.lights = [];
              return item;
            }
          }
        }
      }
      for (const l of item.lights) {
        mark(l.x, l.z, l.range);
        used++;
      }
      return item;
    },
  };
}

/**
 * Finds asphalt street and arterial ways entering the HANAMACHI polygon.
 * @param {import('../ground.js').Ground} ground @param {import('./quarter.js').QuarterDef} quarter
 */
function findWaysIn(ground, quarter) {
  const poly = quarter.polygon;
  /** @type {{ x: number, y: number, z: number, s: number, dir: number, yaw: number, hw: number, walk: number, road: import('../roads.js').Road, edge: number }[]} */
  const ways = [];

  for (const road of ground.roads.roads) {
    const cls = road.def.cls || 'street';
    if (road.surface !== 'asphalt' || (cls !== 'street' && cls !== 'arterial')) continue;
    const p = road.path;
    for (let s = 0; s < p.length - 4; s += 4) {
      const s1 = Math.min(p.length, s + 4);
      const q0 = p.sample(s);
      const q1 = p.sample(s1);
      for (let ei = 0; ei < poly.length; ei++) {
        const t = segHit([q0.x, q0.z], [q1.x, q1.z], poly[ei], poly[(ei + 1) % poly.length]);
        if (t < 0) continue;
        const sCross = s + (s1 - s) * t;
        const qIn = p.sample(Math.min(p.length, sCross + 6));
        const qOut = p.sample(Math.max(0, sCross - 6));
        const dir = inPolygon(poly, qIn.x, qIn.z) ? 1 : inPolygon(poly, qOut.x, qOut.z) ? -1 : 0;
        if (!dir) continue;
        const q = p.sample(sCross);
        if (ways.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 20)) continue;
        ways.push({
          x: q.x,
          y: road.heightAt(sCross),
          z: q.z,
          s: sCross,
          dir,
          yaw: Math.atan2(q.tx * dir, q.tz * dir),
          hw: road.hwAt(sCross),
          walk: road.walk,
          road,
          edge: ei,
        });
      }
    }
  }
  return ways;
}

/**
 * Checks whether a small prop circle is clear inside HANAMACHI.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterDef} quarter
 * @param {number} x @param {number} y @param {number} z @param {number} r @param {number} roadPad
 */
function spotClear(ground, buildings, quarter, x, y, z, r, roadPad) {
  if (!inPolygon(quarter.polygon, x, z)) return false;
  if (inKeep(quarter, x, z, r + 0.5)) return false;
  if (isByLot(ground, x, z)) return false;
  if (ground.waters?.covers(x, z)) return false;
  if (ground.roads.carriageway(x, z, r + roadPad, y)) return false;
  if (hitsBuilding(buildings, x, z, r, r, 0, 0.05)) return false;
  return true;
}

/**
 * Checks whether an oriented clutter rectangle stays off every carriageway, building, lot and keep disc.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterDef} quarter
 * @param {number} x @param {number} y @param {number} z @param {number} w @param {number} d @param {number} yaw
 */
function boxClearOfRoad(ground, buildings, quarter, x, y, z, w, d, yaw) {
  const hx = w * 0.5;
  const hz = d * 0.5;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  if (!inPolygon(quarter.polygon, x, z)) return false;
  if (inKeep(quarter, x, z, Math.hypot(hx, hz) + 0.6)) return false;
  if (isByLot(ground, x, z)) return false;
  if (ground.waters?.covers(x, z)) return false;
  for (const [lx, lz] of [[0, 0], [-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]) {
    const wx = x + lx * c + lz * s;
    const wz = z - lx * s + lz * c;
    if (!inPolygon(quarter.polygon, wx, wz)) return false;
    if (ground.roads.carriageway(wx, wz, 0.28, y)) return false;
  }
  if (hitsBuilding(buildings, x, z, hx, hz, yaw, 0.06)) return false;
  return true;
}

/**
 * Collects front-facing buildings inside HANAMACHI linked to their nearest quarter road.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterDef} quarter @param {import('../roads.js').Road[]} roads
 */
function streetFrontHouses(ground, buildings, quarter, roads) {
  /** @type {{ b: import('../scatter.js').Building, road: import('../roads.js').Road, s: number, side: number, score: number }[]} */
  const list = [];
  for (const b of buildings) {
    if (b.kind === 'parking' || b.kind === 'garden' || b.kind === 'yard' || b.kind === 'store') continue;
    if (!inPolygon(quarter.polygon, b.x, b.z)) continue;
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    let best = null;
    for (const road of roads) {
      const h = road.path.nearest(b.x, b.z);
      const dist = Math.hypot(h.x - b.x, h.z - b.z);
      const hw = road.hwAt(h.s);
      if (dist > hw + road.walk + b.d * 0.5 + 10) continue;
      if (dist < hw + 1) continue;
      const dx = (h.x - b.x) / dist;
      const dz = (h.z - b.z) / dist;
      const align = fx * dx + fz * dz;
      if (align < 0.55) continue;
      const q = road.path.sample(h.s);
      const side = (b.x - h.x) * q.tz - (b.z - h.z) * q.tx >= 0 ? 1 : -1;
      if (!best || dist < best.dist) best = { b, road, s: h.s, side, dist, score: align * 10 - dist * 0.1 + (b.kind === 'ochaya' ? 5 : 0) };
    }
    if (best) list.push({ b: best.b, road: best.road, s: best.s, side: best.side, score: best.score });
  }
  list.sort((a, b) => a.road.index - b.road.index || a.side - b.side || a.s - b.s);
  return list;
}

/**
 * Checks whether a point lies inside any ditch channel corridor.
 * @param {{ x: number, z: number, nx: number, nz: number }[][]} runs
 * @param {number} x @param {number} z @param {number} pad
 */
function hitsDitch(runs, x, z, pad = 0.4) {
  for (const pts of runs) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const ax = a.x + a.nx * (DITCH_WIDTH * 0.5);
      const az = a.z + a.nz * (DITCH_WIDTH * 0.5);
      const bx = b.x + b.nx * (DITCH_WIDTH * 0.5);
      const bz = b.z + b.nz * (DITCH_WIDTH * 0.5);
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) < DITCH_WIDTH * 0.5 + pad) return true;
    }
  }
  return false;
}

/**
 * Ensures triangle `(a, b, c)` faces `+Y` upward.
 * @param {number[]} tris @param {number[]} uvs
 * @param {[number, number, number]} a @param {[number, number, number]} b @param {[number, number, number]} c
 * @param {[number, number]} ua @param {[number, number]} ub @param {[number, number]} uc
 */
function pushUpTri(tris, uvs, a, b, c, ua, ub, uc) {
  const up = (b[2] - a[2]) * (c[0] - a[0]) > (b[0] - a[0]) * (c[2] - a[2]);
  if (up) {
    tris.push(...a, ...b, ...c);
    uvs.push(...ua, ...ub, ...uc);
  } else {
    tris.push(...a, ...c, ...b);
    uvs.push(...ua, ...uc, ...ub);
  }
}

const wrapAng = (/** @type {number} */ a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Finds where two lines meet, or null when near parallel.
 * @param {[number, number]} p @param {number} tx @param {number} tz
 * @param {[number, number]} q @param {number} ux @param {number} uz
 */
function lineMeet(p, tx, tz, q, ux, uz) {
  const den = tx * uz - tz * ux;
  if (Math.abs(den) < 0.05) return null;
  const k = ((q[0] - p[0]) * uz - (q[1] - p[1]) * ux) / den;
  return /** @type {[number, number]} */ ([p[0] + tx * k, p[1] + tz * k]);
}

/**
 * Computes a junction perimeter outline and height sampler without importing `junctions.js`
 * (which imports `roads.js`, causing a `WORLD_HALF` cycle when loaded from `kuroshio/layout.js`).
 * @param {import('../junctions.js').Junction} j @param {import('../ground.js').Ground} ground
 */
function junctionCollarOutline(j, ground) {
  /** @type {{ a: number, tx: number, tz: number, v: { a: number, p: [number, number] }[], reach: number }[]} */
  const arms = [];
  let yCenter = -Infinity;
  for (const arm of j.arms) {
    const road = arm.road;
    const s = road.path.wrapS(arm.s + arm.dir * arm.reach);
    const q = road.path.sample(s);
    const w = road.hwAt(s) + road.walk;
    yCenter = Math.max(yCenter, road.heightAt(road.path.wrapS(arm.s)) + 0.012 * road.priority);
    const v = [];
    for (const k of [-1, 1]) {
      const x = q.x + q.tz * w * k;
      const z = q.z - q.tx * w * k;
      v.push({ a: Math.atan2(x - j.x, z - j.z), p: /** @type {[number, number]} */ ([x, z]) });
    }
    const a = Math.atan2(q.x - j.x, q.z - j.z);
    v.sort((m, n) => wrapAng(m.a - a) - wrapAng(n.a - a));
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
    const corner = lineMeet(arm.v[1].p, arm.tx, arm.tz, next.v[0].p, next.tx, next.tz);
    if (corner && Math.hypot(corner[0] - j.x, corner[1] - j.z) < Math.max(arm.reach, next.reach) * 2.5) pts.push(corner);
  });
  const yAt = (/** @type {number} */ x, /** @type {number} */ z) => {
    let best = -Infinity;
    for (const arm of j.arms) {
      const r = arm.road;
      const p = r.path;
      const reach = j.r + 14;
      const h = p.nearest(x, z, undefined, Math.floor((arm.s - reach) / p.step), Math.ceil((arm.s + reach) / p.step));
      if (Math.abs(h.d) > r.hwAt(h.s) + r.walk + 0.5) continue;
      best = Math.max(best, r.heightAt(h.s, h.d) + 0.012 * r.priority);
    }
    if (best === -Infinity) best = ground.at(x, z, yCenter + 1).h + 0.02;
    return best + 0.024;
  };
  return { pts, yAt };
}

/**
 * Builds cut-stone paving strips along both edges of every quarter street outside junctions,
 * plus 0.6 m corner collars around junctions inside HANAMACHI.
 * @param {import('../ground.js').Ground} ground @param {import('./quarter.js').QuarterDef} quarter
 * @param {import('../roads.js').Road[]} roads
 */
function buildPaving(ground, quarter, roads) {
  /** @type {{ tris: number[], uvs: number[] }[]} */
  const strips = [];
  const step = 4;

  for (const road of roads) {
    const p = road.path;
    const lift = 0.012 * road.priority + 0.016;
    for (const side of [1, -1]) {
      /** @type {number[]} */
      let tris = [];
      /** @type {number[]} */
      let uvs = [];
      /** @type {{ pIn: [number, number, number], pOut: [number, number, number], v: number } | null} */
      let prev = null;
      const flush = () => {
        if (tris.length) {
          strips.push({ tris, uvs });
          tris = [];
          uvs = [];
        }
        prev = null;
      };
      for (let s = 0; s <= p.length; s += step) {
        const at = Math.min(s, p.length);
        const q = p.sample(at);
        const hw = road.hwAt(at);
        const dOut = side * (hw - 0.02);
        const dIn = side * (hw - PAVING_WIDTH - 0.02);
        const ox = q.x + q.tz * dOut;
        const oz = q.z - q.tx * dOut;
        const ix = q.x + q.tz * dIn;
        const iz = q.z - q.tx * dIn;
        const mx = (ox + ix) * 0.5;
        const mz = (oz + iz) * 0.5;
        const inside = inPolygon(quarter.polygon, ox, oz) && inPolygon(quarter.polygon, ix, iz) && !inKeep(quarter, mx, mz, 0.2);
        const onJunction = inside && ground.junctions.some((j) => Math.hypot(j.x - mx, j.z - mz) < j.r + 3.2);
        const otherRoad = inside && !onJunction && ground.roads.roads.some((o) => {
          if (o === road) return false;
          const h = o.path.nearest(mx, mz);
          return Math.hypot(h.x - mx, h.z - mz) < o.hwAt(h.s) + 0.6;
        });
        if (!inside || onJunction || otherRoad) {
          flush();
          continue;
        }
        const cur = {
          pIn: /** @type {[number, number, number]} */ ([ix, road.heightAt(at, dIn) + lift, iz]),
          pOut: /** @type {[number, number, number]} */ ([ox, road.heightAt(at, dOut) + lift, oz]),
          v: at / 2.4,
        };
        if (prev) {
          pushUpTri(tris, uvs, prev.pIn, cur.pIn, cur.pOut, [0, prev.v], [0, cur.v], [1, cur.v]);
          pushUpTri(tris, uvs, prev.pIn, cur.pOut, prev.pOut, [0, prev.v], [1, cur.v], [1, prev.v]);
        }
        prev = cur;
        if (s === p.length) break;
      }
      flush();
    }
  }

  for (const j of ground.junctions) {
    if (!inPolygon(quarter.polygon, j.x, j.z)) continue;
    const outline = junctionCollarOutline(j, ground);
    if (!outline) continue;
    const pts = outline.pts;
    /** @type {number[]} */
    const tris = [];
    /** @type {number[]} */
    const uvs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.8) continue;
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      if (!inPolygon(quarter.polygon, mx, mz) || inKeep(quarter, mx, mz, 0.2)) continue;
      const onMouth = j.arms.some((arm) => {
        const q = arm.road.path.sample(arm.road.path.wrapS(arm.s + arm.dir * arm.reach));
        const hw = arm.road.hwAt(arm.road.path.wrapS(arm.s + arm.dir * arm.reach));
        return Math.hypot(q.x - mx, q.z - mz) < hw + arm.road.walk + 0.9;
      });
      if (onMouth) continue;
      const tx = (b[0] - a[0]) / len;
      const tz = (b[1] - a[1]) / len;
      let nx = -tz;
      let nz = tx;
      if ((j.x - mx) * nx + (j.z - mz) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const ax0 = a[0];
      const az0 = a[1];
      const bx0 = b[0];
      const bz0 = b[1];
      const ax1 = a[0] + nx * PAVING_WIDTH;
      const az1 = a[1] + nz * PAVING_WIDTH;
      const bx1 = b[0] + nx * PAVING_WIDTH;
      const bz1 = b[1] + nz * PAVING_WIDTH;
      const yAt = outline.yAt;
      const p00 = /** @type {[number, number, number]} */ ([ax0, yAt(ax0, az0), az0]);
      const p01 = /** @type {[number, number, number]} */ ([ax1, yAt(ax1, az1), az1]);
      const p10 = /** @type {[number, number, number]} */ ([bx0, yAt(bx0, bz0), bz0]);
      const p11 = /** @type {[number, number, number]} */ ([bx1, yAt(bx1, bz1), bz1]);
      const vLen = len / 2.4;
      pushUpTri(tris, uvs, p00, p10, p11, [0, 0], [0, vLen], [1, vLen]);
      pushUpTri(tris, uvs, p00, p11, p01, [0, 0], [1, vLen], [1, 0]);
    }
    if (tris.length) strips.push({ tris, uvs });
  }

  return strips;
}

/**
 * Places HANAMACHI's street life and breakable clutter without altering any other quarter.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterInto} into
 * @returns {{
 *   life: import('../street-life.js').PlacedLife[],
 *   clutter: import('../clutter.js').ClutterPlace[],
 *   pagoda: import('./pagoda.js').PagodaData | null,
 * }}
 */
export function placeHanamachi(ground, buildings, into) {
  const quarter = findQuarter('hanamachi');
  if (!quarter) return { life: [], clutter: [], pagoda: null };
  const roads = quarterRoads(ground, quarter);
  if (!roads.length) return { life: [], clutter: [], pagoda: null };

  const rng = makeRng(0x4a4a17);
  const budget = createLightBudget(into.lights);
  /** @type {import('../street-life.js').PlacedLife[]} */
  const life = [];
  /** @type {{ x: number, z: number, r: number }[]} */
  const occupied = [];

  const waysIn = findWaysIn(ground, quarter);
  /** @type {typeof waysIn} */
  const chosenGates = [];
  const gateCandidates = [...waysIn].sort((a, b) => {
    const aCls = a.road.def.cls === 'arterial' ? 1 : 0;
    const bCls = b.road.def.cls === 'arterial' ? 1 : 0;
    if (aCls !== bCls) return bCls - aCls;
    return a.edge - b.edge || a.x - b.x;
  });
  for (const way of gateCandidates) {
    if (chosenGates.length >= MAX_GATES) break;
    if (chosenGates.some((o) => o.edge === way.edge && chosenGates.length < gateCandidates.length - 1)) continue;
    const p = way.road.path;
    for (let off = 10; off <= 44; off += 2) {
      const at = way.s + way.dir * off;
      if (at < 4 || at > p.length - 4) continue;
      const q = p.sample(at);
      const hw = way.road.hwAt(at);
      const postX = hw + Math.max(way.walk, 1.2) + 0.54;
      const gy = way.road.heightAt(at);
      const yaw = Math.atan2(q.tx * way.dir, q.tz * way.dir);
      const cx = Math.cos(yaw);
      const sz = Math.sin(yaw);
      if (!inPolygon(quarter.polygon, q.x, q.z) || inKeep(quarter, q.x, q.z, 3)) continue;
      if (isNearCrossing(ground, way.road, q.x, q.z, 6)) continue;
      let ok = true;
      for (const side of [-1, 1]) {
        const px = q.x + side * postX * cx;
        const pz = q.z - side * postX * sz;
        if (!spotClear(ground, buildings, quarter, px, gy, pz, 0.48, 0.55)) { ok = false; break; }
        for (const bz of [-1.05, 1.05]) {
          const bx = px + bz * sz;
          const bzz = pz + bz * cx;
          if (!spotClear(ground, buildings, quarter, bx, gy, bzz, 0.25, 0.45)) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      const item = budget.filter(kabukimon({
        x: q.x, y: gy, z: q.z, yaw, hw, walk: way.walk, seed: 2900 + chosenGates.length * 31,
      }));
      life.push(item);
      chosenGates.push({ ...way, x: q.x, y: gy, z: q.z, s: at, yaw, hw });
      for (const side of [-1, 1]) {
        const px = q.x + side * postX * cx;
        const pz = q.z - side * postX * sz;
        occupied.push({ x: px, z: pz, r: 1.3 });
      }
      break;
    }
  }
  if (chosenGates.length < MAX_GATES) {
    for (const way of gateCandidates) {
      if (chosenGates.length >= MAX_GATES) break;
      if (chosenGates.some((o) => Math.hypot(o.x - way.x, o.z - way.z) < 28)) continue;
      const p = way.road.path;
      for (let off = 8; off <= 52; off += 2) {
        const at = way.s + way.dir * off;
        if (at < 4 || at > p.length - 4) continue;
        const q = p.sample(at);
        const hw = way.road.hwAt(at);
        const postX = hw + Math.max(way.walk, 1.2) + 0.54;
        const gy = way.road.heightAt(at);
        const yaw = Math.atan2(q.tx * way.dir, q.tz * way.dir);
        const cx = Math.cos(yaw);
        const sz = Math.sin(yaw);
        if (!inPolygon(quarter.polygon, q.x, q.z) || inKeep(quarter, q.x, q.z, 2)) continue;
        if (isNearCrossing(ground, way.road, q.x, q.z, 4)) continue;
        let ok = true;
        for (const side of [-1, 1]) {
          const px = q.x + side * postX * cx;
          const pz = q.z - side * postX * sz;
          if (!spotClear(ground, buildings, quarter, px, gy, pz, 0.48, 0.45)) { ok = false; break; }
          for (const bz of [-1.05, 1.05]) {
            const bx = px + bz * sz;
            const bzz = pz + bz * cx;
            if (!spotClear(ground, buildings, quarter, bx, gy, bzz, 0.25, 0.4)) { ok = false; break; }
          }
          if (!ok) break;
        }
        if (!ok) continue;
        const item = budget.filter(kabukimon({
          x: q.x, y: gy, z: q.z, yaw, hw, walk: way.walk, seed: 2900 + chosenGates.length * 31,
        }));
        life.push(item);
        chosenGates.push({ ...way, x: q.x, y: gy, z: q.z, s: at, yaw, hw });
        for (const side of [-1, 1]) {
          occupied.push({ x: q.x + side * postX * cx, z: q.z - side * postX * sz, r: 1.3 });
        }
        break;
      }
    }
  }

  const houses = streetFrontHouses(ground, buildings, quarter, roads);

  /** @type {typeof houses} */
  const chochinChosen = [];
  const chochinPool = [...houses].sort((a, b) => b.score - a.score || b.b.w - a.b.w || a.s - b.s);
  for (const minGap of [34, 22, 12]) {
    for (const h of chochinPool) {
      if (chochinChosen.length >= MAX_CHOCHIN) break;
      if (chochinChosen.includes(h)) continue;
      if (h.b.w < 4.2) continue;
      const fx = Math.sin(h.b.yaw);
      const fz = Math.cos(h.b.yaw);
      const cx = h.b.x + fx * (h.b.d * 0.5 + 0.36);
      const cz = h.b.z + fz * (h.b.d * 0.5 + 0.36);
      const y = ground.at(cx, cz, h.b.y + 1).h;
      if (!inPolygon(quarter.polygon, cx, cz) || inKeep(quarter, cx, cz, 2) || isByLot(ground, cx, cz)) continue;
      if (ground.roads.carriageway(cx, cz, 1.85, y)) continue;
      if (chochinChosen.some((o) => Math.hypot(o.b.x - h.b.x, o.b.z - h.b.z) < minGap)) continue;
      chochinChosen.push(h);
      const item = budget.filter(chochin({
        x: cx, y, z: cz, yaw: h.b.yaw, seed: 3100 + h.b.seed,
      }));
      life.push(item);
      occupied.push({ x: cx, z: cz, r: 1.8 });
    }
  }

  /** @type {{ x: number, z: number }[]} */
  const ishidoroPlaced = [];
  for (let wi = 0; wi < waysIn.length; wi++) {
    const way = waysIn[wi];
    const p = way.road.path;
    const gate = chosenGates.find((g) => g.road === way.road && Math.hypot(g.x - way.x, g.z - way.z) < 60);
    const startOff = gate ? Math.max(4, Math.abs(gate.s - way.s) + 3.2) : 4;
    for (const side of [1, -1]) {
      let placed = false;
      for (let off = startOff; off <= startOff + 40 && !placed; off += 2) {
        const at = way.s + way.dir * off;
        if (at < 2 || at > p.length - 2) continue;
        const q = p.sample(at);
        const hw = way.road.hwAt(at);
        const dBase = hw + Math.max(way.walk * 0.65, 0.72);
        for (const extra of [0, 0.45, 0.9, 1.4]) {
          const d = side * (dBase + extra);
          const x = q.x + q.tz * d;
          const z = q.z - q.tx * d;
          const y = ground.at(x, z, way.road.heightAt(at) + 1).h;
          if (!spotClear(ground, buildings, quarter, x, y, z, 0.36, 0.3)) continue;
          if (ishidoroPlaced.some((o) => Math.hypot(o.x - x, o.z - z) < 3.0)) continue;
          if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.55)) continue;
          const item = budget.filter(ishidoro({
            x, y, z, yaw: way.yaw, seed: 3400 + wi * 13 + (side > 0 ? 1 : 2),
          }));
          life.push(item);
          ishidoroPlaced.push({ x, z });
          occupied.push({ x, z, r: 0.48 });
          placed = true;
          break;
        }
      }
    }
  }

  for (let ji = 0; ji < ground.junctions.length; ji++) {
    const j = ground.junctions[ji];
    if (!inPolygon(quarter.polygon, j.x, j.z)) continue;
    if (j.arms.length < 2) continue;
    const dirs = j.arms.map((arm) => {
      const o = arm.road.path.sample(arm.road.path.wrapS(arm.s + arm.dir * (j.r + 4)));
      return { ang: Math.atan2(o.z - j.z, o.x - j.x), hw: arm.road.hwAt(arm.s), walk: arm.road.walk, road: arm.road };
    }).sort((a, b) => a.ang - b.ang);
    const jY = j.arms[0].road.heightAt(j.arms[0].s);
    let cornerFound = false;
    for (let k = 0; k < dirs.length && !cornerFound; k++) {
      const a = dirs[k];
      const b = dirs[(k + 1) % dirs.length];
      let gap = b.ang - a.ang;
      if (gap < 0) gap += Math.PI * 2;
      if (gap < 0.7 || gap > 3.6) continue;
      const mid = a.ang + gap * 0.5;
      const baseDist = Math.max(a.hw, b.hw) / Math.max(0.45, Math.sin(gap * 0.5)) + Math.max(a.walk, b.walk) * 0.5 + 2.2;
      for (let d = baseDist; d <= baseDist + 4.5; d += 0.6) {
        const x = j.x + Math.cos(mid) * d;
        const z = j.z + Math.sin(mid) * d;
        const y = ground.at(x, z, jY + 1).h;
        if (!spotClear(ground, buildings, quarter, x, y, z, 0.36, 0.35)) continue;
        if (ishidoroPlaced.some((o) => Math.hypot(o.x - x, o.z - z) < 3.5)) continue;
        if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.55)) continue;
        const item = budget.filter(ishidoro({
          x, y, z, yaw: mid + Math.PI * 0.5, seed: 3800 + ji * 11 + k,
        }));
        life.push(item);
        ishidoroPlaced.push({ x, z });
        occupied.push({ x, z, r: 0.48 });
        cornerFound = true;
        break;
      }
    }
  }

  let bestDitch = /** @type {{ road: import('../roads.js').Road, side: number, runs: { x: number, y: number, z: number, nx: number, nz: number, s: number }[][] } | null} */ (null);
  const roadLengths = roads.map((road) => {
    let insideLen = 0;
    const p = road.path;
    for (let s = 0; s < p.length; s += 4) {
      const q = p.sample(Math.min(s, p.length));
      if (inPolygon(quarter.polygon, q.x, q.z)) insideLen += 4;
    }
    return { road, insideLen };
  }).sort((a, b) => b.insideLen - a.insideLen);

  for (const { road } of roadLengths.slice(0, 3)) {
    const p = road.path;
    for (const side of [1, -1]) {
      /** @type {{ x: number, y: number, z: number, nx: number, nz: number, s: number }[][]} */
      const runs = [];
      /** @type {{ x: number, y: number, z: number, nx: number, nz: number, s: number }[]} */
      let cur = [];
      const flush = () => {
        if (cur.length >= 3 && cur[cur.length - 1].s - cur[0].s >= 10) runs.push(cur);
        cur = [];
      };
      for (let s = 0; s <= p.length; s += 4) {
        const at = Math.min(s, p.length);
        const q = p.sample(at);
        const hw = road.hwAt(at);
        const nx = q.tz * side;
        const nz = -q.tx * side;
        const d0 = hw + road.walk;
        const dMid = d0 + DITCH_WIDTH * 0.5;
        const d1 = d0 + DITCH_WIDTH;
        const x0 = q.x + nx * d0;
        const z0 = q.z + nz * d0;
        const xm = q.x + nx * dMid;
        const zm = q.z + nz * dMid;
        const x1 = q.x + nx * d1;
        const z1 = q.z + nz * d1;
        const yRoad = road.heightAt(at, hw);
        const yGround = ground.at(xm, zm, yRoad + 1).h;
        const y = Math.max(yRoad + 0.12, Math.min(yRoad + 0.28, yGround));
        const ok = inPolygon(quarter.polygon, x0, z0)
          && inPolygon(quarter.polygon, x1, z1)
          && !inKeep(quarter, xm, zm, 1.2)
          && !isByLot(ground, xm, zm)
          && !ground.waters?.covers(xm, zm)
          && !ground.roads.carriageway(xm, zm, 0.72, yRoad)
          && !ground.roads.carriageway(x1, z1, 0.25, yRoad)
          && !isNearCrossing(ground, road, xm, zm, 2.5)
          && !hitsBuilding(buildings, xm, zm, 0.45, 0.9, Math.atan2(-nz, nx), 0.0);
        if (ok) cur.push({ x: x0, y, z: z0, nx, nz, s: at });
        else flush();
        if (s === p.length) break;
      }
      flush();
      const total = runs.reduce((acc, r) => acc + (r[r.length - 1].s - r[0].s), 0);
      if (total > 0 && (!bestDitch || total > bestDitch.runs.reduce((acc, r) => acc + (r[r.length - 1].s - r[0].s), 0))) {
        bestDitch = { road, side, runs };
      }
    }
    if (bestDitch) break;
  }

  const ditchRuns = bestDitch ? bestDitch.runs : [];
  if (bestDitch) {
    const ditchHouses = houses.filter((h) => h.road === bestDitch.road && h.side === bestDitch.side);
    for (let ri = 0; ri < bestDitch.runs.length; ri++) {
      const samples = bestDitch.runs[ri];
      const mid = samples[Math.floor(samples.length * 0.5)];
      const sMin = samples[0].s;
      const sMax = samples[samples.length - 1].s;
      /** @type {{ x: number, y: number, z: number, yaw: number, nx: number, nz: number, s: number }[]} */
      const slabs = [];
      for (const h of ditchHouses) {
        if (h.s < sMin + 1.8 || h.s > sMax - 1.8) continue;
        if (slabs.some((sl) => Math.abs(sl.s - h.s) < 3.0)) continue;
        const q = bestDitch.road.path.sample(h.s);
        const hw = bestDitch.road.hwAt(h.s);
        const nx = q.tz * bestDitch.side;
        const nz = -q.tx * bestDitch.side;
        const d0 = hw + bestDitch.road.walk;
        const sx = q.x + nx * d0;
        const sz = q.z + nz * d0;
        const yRoad = bestDitch.road.heightAt(h.s, hw);
        const yGround = ground.at(sx + nx * DITCH_WIDTH * 0.5, sz + nz * DITCH_WIDTH * 0.5, yRoad + 1).h;
        const sy = Math.max(yRoad + 0.12, Math.min(yRoad + 0.28, yGround));
        slabs.push({ x: sx, y: sy, z: sz, yaw: Math.atan2(-nz, nx), nx, nz, s: h.s });
      }
      life.push(ditch({
        x: mid.x, y: mid.y, z: mid.z, yaw: 0,
        samples, slabs, width: DITCH_WIDTH, seed: 4700 + ri * 17,
      }));
    }
  }

  let willowCount = 0;
  const placeWillow = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ yaw) => {
    if (willowCount >= MAX_WILLOWS) return false;
    if (!spotClear(ground, buildings, quarter, x, y, z, 0.38, 0.45)) return false;
    if (hitsDitch(ditchRuns, x, z, 0.28)) return false;
    if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 2.2)) return false;
    life.push(willow({ x, y, z, yaw, seed: 5100 + willowCount * 23 }));
    occupied.push({ x, z, r: 0.72 });
    willowCount++;
    return true;
  };

  if (bestDitch) {
    for (const run of bestDitch.runs) {
      for (let i = 1; i < run.length - 1 && willowCount < 8; i += 3) {
        const p = run[i];
        for (const extra of [DITCH_WIDTH + 0.65, DITCH_WIDTH + 1.15, DITCH_WIDTH + 1.7]) {
          const x = p.x + p.nx * extra;
          const z = p.z + p.nz * extra;
          const y = ground.at(x, z, p.y + 1).h;
          const yaw = Math.atan2(-p.nx, -p.nz);
          if (placeWillow(x, y, z, yaw)) break;
        }
      }
    }
  }

  for (let ji = 0; ji < ground.junctions.length && willowCount < MAX_WILLOWS; ji++) {
    const j = ground.junctions[ji];
    if (!inPolygon(quarter.polygon, j.x, j.z) || j.arms.length < 2) continue;
    const dirs = j.arms.map((arm) => {
      const o = arm.road.path.sample(arm.road.path.wrapS(arm.s + arm.dir * (j.r + 4)));
      return { ang: Math.atan2(o.z - j.z, o.x - j.x), hw: arm.road.hwAt(arm.s), walk: arm.road.walk };
    }).sort((a, b) => a.ang - b.ang);
    const jY = j.arms[0].road.heightAt(j.arms[0].s);
    for (let k = 0; k < dirs.length && willowCount < MAX_WILLOWS; k++) {
      const a = dirs[k];
      const b = dirs[(k + 1) % dirs.length];
      let gap = b.ang - a.ang;
      if (gap < 0) gap += Math.PI * 2;
      if (gap < 0.8 || gap > 3.6) continue;
      const mid = a.ang + gap * 0.5;
      const baseDist = Math.max(a.hw, b.hw) / Math.max(0.45, Math.sin(gap * 0.5)) + Math.max(a.walk, b.walk) + 1.3;
      for (let d = baseDist; d <= baseDist + 4.5; d += 0.8) {
        const x = j.x + Math.cos(mid) * d;
        const z = j.z + Math.sin(mid) * d;
        const y = ground.at(x, z, jY + 1).h;
        if (placeWillow(x, y, z, mid + Math.PI)) break;
      }
    }
  }

  for (const road of roads) {
    if (willowCount >= MAX_WILLOWS) break;
    const p = road.path;
    for (let s = 10; s < p.length - 10 && willowCount < MAX_WILLOWS; s += 16) {
      const q = p.sample(s);
      const hw = road.hwAt(s);
      for (const side of [1, -1]) {
        if (willowCount >= MAX_WILLOWS) break;
        const nx = q.tz * side;
        const nz = -q.tx * side;
        for (const extra of [road.walk + 0.75, road.walk + 1.5, road.walk + 2.4]) {
          const x = q.x + nx * (hw + extra);
          const z = q.z + nz * (hw + extra);
          const y = ground.at(x, z, road.heightAt(s) + 1).h;
          if (placeWillow(x, y, z, Math.atan2(-nx, -nz))) break;
        }
      }
    }
  }

  let andonIdx = 0;
  for (let hi = 0; hi < houses.length; hi++) {
    // Every second house, but never more than the street can show.
    if (hi % Math.max(2, Math.ceil(houses.length / MAX_ANDON)) !== 0) continue;
    const h = houses[hi];
    const b = h.b;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const door = isHome(b) ? homeShape(b).door : { x: 0, z: b.d * 0.5 };
    const m = isHome(b) ? homeShape(b).m : 1;
    const uBase = m * door.x;
    const vBase = Math.max(door.z, b.d * 0.5) + 0.45;
    for (const sideOff of [0.85 * m, -0.85 * m, 0.55 * m]) {
      const u = Math.max(-b.w * 0.45, Math.min(b.w * 0.45, uBase + sideOff));
      const x = b.x + u * c + vBase * s;
      const z = b.z - u * s + vBase * c;
      const y = ground.at(x, z, b.y + 1).h;
      if (!inPolygon(quarter.polygon, x, z) || inKeep(quarter, x, z, 0.8) || isByLot(ground, x, z)) continue;
      if (isNearCrossing(ground, h.road, x, z, 4)) continue;
      if (ground.waters?.covers(x, z)) continue;
      if (ground.roads.carriageway(x, z, 0.42, y)) continue;
      if (hitsDitch(ditchRuns, x, z, 0.25)) continue;
      if (hitsBuilding(buildings, x, z, 0.22, 0.22, b.yaw, 0.02)) continue;
      if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(o.r + 0.45, MIN_ANDON_GAP * 0.5))) continue;
      const item = budget.filter(andon({
        x, y, z, yaw: b.yaw + rng.range(-0.08, 0.08), seed: 4200 + andonIdx * 17,
      }));
      life.push(item);
      occupied.push({ x, z, r: 0.45 });
      andonIdx++;
      break;
    }
  }

  const pavingStrips = buildPaving(ground, quarter, roads);
  if (pavingStrips.length) {
    const first = pavingStrips[0].tris;
    life.push(paving({
      x: first[0], y: first[1], z: first[2], yaw: 0,
      strips: pavingStrips, seed: 5900,
    }));
  }

  /** @type {import('../clutter.js').ClutterPlace[]} */
  const clutter = [];
  const kinds = ['umbrella', 'bench', 'bucket', 'lantern', 'barrel'];
  /** @type {Record<string, number>} */
  const kindCounts = Object.fromEntries(kinds.map((k) => [k, 0]));
  const perKindGoal = 3;

  for (const h of houses) {
    if (clutter.length >= MAX_CLUTTER) break;
    const road = h.road;
    const q = road.path.sample(h.s);
    const hw = road.hwAt(h.s);
    const nx = q.tz * h.side;
    const nz = -q.tx * h.side;
    const yaw = Math.atan2(-nx, -nz) + rng.range(-0.12, 0.12);
    const pick = kinds.find((k) => kindCounts[k] < perKindGoal) ?? kinds[Math.floor(rng.next() * kinds.length)];
    const spec = CLUTTER_SIZE[pick];
    const minOff = hw + spec.d * 0.5 + 0.3;
    for (const off of [minOff, hw + road.walk + spec.d * 0.5 + 0.3, hw + road.walk + DITCH_WIDTH + spec.d * 0.5 + 0.3]) {
      const x = q.x + nx * off;
      const z = q.z + nz * off;
      const y = ground.at(x, z, road.heightAt(h.s) + 1).h;
      if (!boxClearOfRoad(ground, buildings, quarter, x, y, z, spec.w, spec.d, yaw)) continue;
      if (isNearCrossing(ground, road, x, z, 5.5)) continue;
      if (hitsDitch(ditchRuns, x, z, Math.max(spec.w, spec.d) * 0.45)) continue;
      if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + Math.max(spec.w, spec.d) * 0.5 + 0.35)) continue;
      clutter.push({ kind: pick, x, y, z, yaw });
      occupied.push({ x, z, r: Math.max(spec.w, spec.d) * 0.5 + 0.25 });
      kindCounts[pick]++;
      break;
    }
  }

  for (const kind of kinds) {
    if (kindCounts[kind] >= perKindGoal) continue;
    const spec = CLUTTER_SIZE[kind];
    for (const road of roads) {
      if (kindCounts[kind] >= perKindGoal) break;
      const p = road.path;
      for (let s = 12; s < p.length - 12 && kindCounts[kind] < perKindGoal; s += 10) {
        const q = p.sample(s);
        const hw = road.hwAt(s);
        for (const side of [1, -1]) {
          if (kindCounts[kind] >= perKindGoal) break;
          const nx = q.tz * side;
          const nz = -q.tx * side;
          const yaw = Math.atan2(-nx, -nz);
          for (const extra of [spec.d * 0.5 + 0.35, road.walk + spec.d * 0.5 + 0.35, road.walk + DITCH_WIDTH + spec.d * 0.5 + 0.5]) {
            const x = q.x + nx * (hw + extra);
            const z = q.z + nz * (hw + extra);
            const y = ground.at(x, z, road.heightAt(s) + 1).h;
            if (!boxClearOfRoad(ground, buildings, quarter, x, y, z, spec.w, spec.d, yaw)) continue;
            if (isNearCrossing(ground, road, x, z, 5)) continue;
            if (hitsDitch(ditchRuns, x, z, Math.max(spec.w, spec.d) * 0.45)) continue;
            if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + Math.max(spec.w, spec.d) * 0.5 + 0.35)) continue;
            clutter.push({ kind, x, y, z, yaw });
            occupied.push({ x, z, r: Math.max(spec.w, spec.d) * 0.5 + 0.25 });
            kindCounts[kind]++;
            break;
          }
        }
      }
    }
  }

  const placed = placeQuarter(ground, buildings, quarter, into, {
    seed: 0x4a4a17,
    roads,
    clipToPolygon: true,
    extraLife: life,
  });

  const pagoda = placePagoda(ground, quarter);
  if (pagoda) {
    into.circles.push(...pagoda.circles);
    into.boxes.push(...pagoda.boxes);
    into.solidBoxes.push(...pagoda.boxes);
    into.lights.push(...pagoda.lights);
  }
  return { life: placed.life, clutter, pagoda };
}
