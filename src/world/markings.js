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
 * @typedef {{ x: number, y: number, z: number, yaw: number, w: number, d: number, kind: 'zebra' | 'stop', road: string }} Marking
 * A painted rectangle centered on (x, y, z), `w` across the road and `d` along it, its local +z
 * along the road (`yaw`), pointing away from its junction.
 */

/**
 * @param {import('./junctions.js').Junction[]} junctions
 * @returns {Marking[]}
 */
export function placeMarkings(junctions) {
  /** @type {Marking[]} */
  const out = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const M = MARKING;
  // Where two junctions sit close, an arm's paint can fall in the other one: it is left out there.
  const inOther = (j, x, z) => junctions.some((o) => o !== j && Math.abs(o.x - x) < o.r + 3 && Math.abs(o.z - z) < o.r + 3 && Math.hypot(o.x - x, o.z - z) < o.r + 2);
  for (const j of junctions) {
    const patch = junctionPatch(j);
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
      out.push({ x: z.x, y: z.y, z: z.z, yaw: Math.atan2(z.tx, z.tz), w: z.hw * 2 - 0.5, d: M.zebra, kind: 'zebra', road: road.id });
      const l = at(cross + M.gap + M.zebra + M.toLine + M.line / 2);
      if (!l || inOther(j, l.x, l.z)) continue;
      // The lanes coming in are on the left of the way they come, which is back along the arm.
      const lx = -l.tz;
      const lz = l.tx;
      const w = l.hw - 0.3;
      out.push({ x: l.x + lx * (w / 2 + 0.15), y: l.y, z: l.z + lz * (w / 2 + 0.15), yaw: Math.atan2(l.tx, l.tz), w, d: M.line, kind: 'stop', road: road.id });
    }
  }
  return out;
}
