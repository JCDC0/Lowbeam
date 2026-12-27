// @ts-check
/**
 * What hangs and stands in RYUMON's streets (pure): paifang gates where main ways enter the
 * quarter, lantern strings every 16 m, stacked projecting sidewalk signs, and loose props.
 */

import { inPolygon } from '../citygen.js';
import { firecrackers, gate, lanterns, signs } from '../street-life.js';
import { findQuarter, isByLot, isNearCrossing, placeQuarter, quarterRoads } from './quarter.js';
import { placeTemple } from './temple.js';

const EVERY = { lanterns: 16, signs: 28, clutter: 15 };
const CLUTTER_KINDS = ['crate', 'chair', 'table', 'crate', 'cart', 'stall', 'chair', 'barrel', 'trash'];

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
 * Finds 3 or 4 clean paifang gate positions where asphalt roads cross the quarter boundary,
 * keeping all four posts off every lane and clear of junctions.
 * @param {import('../ground.js').Ground} ground @param {import('./quarter.js').QuarterDef} quarter
 */
function findGateSpots(ground, quarter) {
  const poly = quarter.polygon;
  /** @type {{ x: number, y: number, z: number, yaw: number, hw: number, walk: number, road: import('../roads.js').Road, score: number, edge: number }[]} */
  const cands = [];

  for (const road of ground.roads.roads) {
    const cls = road.def.cls || 'street';
    if (road.surface !== 'asphalt' || (cls !== 'street' && cls !== 'arterial')) continue;
    const p = road.path;
    for (let s = 0; s < p.length - 4; s += 4) {
      const s1 = Math.min(p.length, s + 4);
      const q0 = p.sample(s);
      const q1 = p.sample(s1);
      for (let ei = 0; ei < poly.length; ei++) {
        const c = poly[ei];
        const d = poly[(ei + 1) % poly.length];
        const t = segHit([q0.x, q0.z], [q1.x, q1.z], c, d);
        if (t < 0) continue;
        const sCross = s + (s1 - s) * t;
        const qIn = p.sample(Math.min(p.length, sCross + 6));
        const qOut = p.sample(Math.max(0, sCross - 6));
        const dir = inPolygon(poly, qIn.x, qIn.z) ? 1 : inPolygon(poly, qOut.x, qOut.z) ? -1 : 0;
        if (!dir) continue;
        for (let off = 2; off <= 44; off += 2) {
          const at = sCross + dir * off;
          if (at < 4 || at > p.length - 4) continue;
          const q = p.sample(at);
          if (!inPolygon(poly, q.x, q.z)) continue;
          if (isNearCrossing(ground, road, q.x, q.z, 11) || isByLot(ground, q.x, q.z)) continue;
          const hw = road.hwAt(at);
          const innerX = hw + 0.62;
          const outerX = innerX + 1.55;
          let postsOk = true;
          for (const px of [-outerX, -innerX, innerX, outerX]) {
            const wx = q.x + q.tz * px;
            const wz = q.z - q.tx * px;
            const h = road.heightAt(at);
            if (ground.roads.carriageway(wx, wz, 0.35, h)) {
              postsOk = false;
              break;
            }
          }
          if (!postsOk) continue;
          cands.push({
            x: q.x, y: road.heightAt(at), z: q.z,
            yaw: Math.atan2(q.tx * dir, q.tz * dir),
            hw, walk: road.walk, road,
            score: (cls === 'arterial' ? 10 : 0) + hw - off * 0.05,
            edge: ei,
          });
          break;
        }
      }
    }
  }

  cands.sort((a, b) => b.score - a.score);
  /** @type {typeof cands} */
  const chosen = [];
  const usedEdges = new Set();
  for (const pass of [0, 1]) {
    for (const c of cands) {
      if (chosen.length >= 4) break;
      if (pass === 0 && usedEdges.has(c.edge)) continue;
      if (chosen.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 55)) continue;
      chosen.push(c);
      usedEdges.add(c.edge);
    }
  }
  return chosen;
}

/**
 * @param {import('../ground.js').Ground} ground @param {import('./quarter.js').QuarterDef} quarter
 * @param {{ x: number, z: number }[]} gateSpots
 * @param {import('./temple.js').TempleData | null} temple
 */
function findFirecrackerSpots(ground, quarter, gateSpots, temple) {
  const roads = quarterRoads(ground, quarter);
  /** @type {{ id: number, x: number, y: number, z: number, yaw: number, hw: number, roadIndex: number }[]} */
  const cands = [];
  for (const road of roads) {
    const p = road.path;
    let best = null;
    let bestScore = -Infinity;
    for (let s = 18; s < p.length - 18; s += 6) {
      const q = p.sample(s);
      if (!inPolygon(quarter.polygon, q.x, q.z)) continue;
      if (isNearCrossing(ground, road, q.x, q.z, 18) || isByLot(ground, q.x, q.z)) continue;
      if (gateSpots.some((g) => Math.hypot(g.x - q.x, g.z - q.z) < 22)) continue;
      if (temple && Math.hypot(temple.x - q.x, temple.z - q.z) < temple.radius + 8) continue;
      const hw = road.hwAt(s);
      const h = road.heightAt(s);
      if (ground.roads.carriageway(q.x + q.tz * (hw + 0.65), q.z - q.tx * (hw + 0.65), 0.25, h)) continue;
      if (ground.roads.carriageway(q.x - q.tz * (hw + 0.65), q.z + q.tx * (hw + 0.65), 0.25, h)) continue;
      const score = -Math.hypot(q.x - (temple?.x ?? -2600), q.z - (temple?.z ?? 2450)) - Math.abs(s - p.length * 0.5) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = { x: q.x, y: h, z: q.z, yaw: Math.atan2(q.tx, q.tz), hw, roadIndex: road.index };
      }
    }
    if (best) cands.push({ id: 0, ...best });
  }
  cands.sort((a, b) => a.roadIndex - b.roadIndex);
  /** @type {typeof cands} */
  const chosen = [];
  for (const pass of [0, 1]) {
    for (const c of cands) {
      if (chosen.length >= 4) break;
      if (pass === 0 && chosen.some((o) => o.roadIndex === c.roadIndex)) continue;
      if (chosen.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 35)) continue;
      chosen.push({ ...c, id: chosen.length });
    }
  }
  return chosen;
}

/**
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterInto} into
 * @returns {{
 *   life: import('../street-life.js').PlacedLife[],
 *   clutter: import('../clutter.js').ClutterPlace[],
 *   temple: import('./temple.js').TempleData | null,
 *   firecrackers: { id: number, x: number, y: number, z: number, yaw: number, hw: number }[],
 * }}
 */
export function placeRyumon(ground, buildings, into) {
  const quarter = findQuarter('ryumon');
  if (!quarter) return { life: [], clutter: [], temple: null, firecrackers: [] };
  const gateSpots = findGateSpots(ground, quarter);
  const gates = gateSpots.map((sp, i) => gate({ x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, hw: sp.hw, walk: sp.walk, seed: 900 + i * 17 }));
  const temple = placeTemple(ground, quarter);
  if (temple) {
    into.circles.push(...temple.circles);
    into.boxes.push(...temple.boxes);
    into.solidBoxes.push(...temple.boxes);
    into.lights.push(...temple.lights);
  }
  const fcSpots = findFirecrackerSpots(ground, quarter, gateSpots, temple);
  const fcLife = fcSpots.map((sp, i) => firecrackers({ x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, hw: sp.hw, seed: 980 + i * 29, firecrackerId: sp.id }));
  const fcClutter = fcSpots.map((sp) => ({ kind: 'firecrackers', x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw }));

  const placed = placeQuarter(ground, buildings, quarter, into, {
    seed: 0x97a0,
    clipToPolygon: true,
    extraLife: [...gates, ...fcLife],
    strings: {
      every: EVERY.lanterns,
      make: ({ x, y, z, yaw, hw, seed }) => (
        fcSpots.some((f) => Math.hypot(f.x - x, f.z - z) < 10)
          ? null
          : lanterns({ x, y, z, yaw, hw, seed })
      ),
    },
    sideLife: {
      every: EVERY.signs,
      offset: (road) => road.hw + 0.72,
      make: ({ x, y, z, yaw, side, hw, seed }) => signs({ x, y, z, yaw, side, hw, seed }),
    },
    clutter: {
      every: EVERY.clutter,
      inset: 0.7,
      pick: (rng) => rng.pick(CLUTTER_KINDS),
    },
  });
  return {
    life: placed.life,
    clutter: [...placed.clutter, ...fcClutter],
    temple,
    firecrackers: fcSpots.map(({ id, x, y, z, yaw, hw }) => ({ id, x, y, z, yaw, hw })),
  };
}
