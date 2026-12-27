/**
 * Line of sight for the police. Pure: the caller says what is solid at a point (buildings, the
 * hillside, a deck) and this walks the line between two eyes. The helicopter has its own test
 * (its searchlight against the skyline, heli.js).
 */

import { BORE } from '../world/roads.js';

/** Eye heights above the road: the officer in the unit, and the part of the player's car they look for. */
export const EYE = 1.3;
export const TARGET = 0.9;
/** Meters between samples along the line. */
const STEP = 4;
const BORE_STEP = 1;

/**
 * Checks whether a ray starting inside bore `start` stays inside its walls and roof until exiting
 * cleanly through a portal, and stays unblocked outside.
 * @param {{ x: number, y: number, z: number }} from
 * @param {{ x: number, y: number, z: number }} to
 * @param {{ road: import('../world/roads.js').Road, bore: import('../world/roads.js').BoreSpan, s: number }} start
 * @param {(x: number, z: number, y: number) => boolean} blocked
 */
function exitBoreClear(from, to, start, blocked) {
  const { road, bore } = start;
  const p = road.path;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / BORE_STEP));
  const tmp = { s: 0, d: 0, x: 0, z: 0, i: 0 };
  let idx = Math.round(p.wrapS(start.s) / p.step);
  let prevS = start.s;
  let prevY = from.y;
  let prevX = from.x;
  let prevZ = from.z;
  let inside = true;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    const x = from.x + dx * t;
    const y = from.y + dy * t;
    const z = from.z + dz * t;
    if (inside) {
      const h = p.refine(idx, x, z, tmp);
      idx = h.i;
      const s = p.closed ? p.wrapS(h.s) : h.s;
      if (s < bore.from || s > bore.to) {
        const portalS = s < bore.from ? bore.from : bore.to;
        const denom = s - prevS;
        const u = Math.abs(denom) > 1e-6 ? Math.max(0, Math.min(1, (portalS - prevS) / denom)) : 0;
        const px = prevX + (x - prevX) * u;
        const py = prevY + (y - prevY) * u;
        const pz = prevZ + (z - prevZ) * u;
        const pq = p.sample(portalS);
        const pd = Math.hypot(px - pq.x, pz - pq.z);
        const ph = road.heightAt(portalS);
        if (pd > road.hwAt(portalS) + BORE.wall || py > ph + BORE.roof || py < ph - 0.5) return false;
        inside = false;
        if (k < n && blocked(x, z, y)) return false;
      } else {
        const ad = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z));
        const rh = road.heightAt(s, h.d);
        if (ad > road.hwAt(s) + BORE.wall || y > rh + BORE.roof || y < rh - 0.5) return false;
        if (k < n && blocked(x, z, y)) return false;
      }
      prevS = s;
      prevX = x;
      prevY = y;
      prevZ = z;
    } else if (k < n && blocked(x, z, y)) return false;
  }
  return true;
}

/**
 * Checks line of sight when at least one endpoint lies inside a bore.
 * Two points in the same bore must stay between its walls and below its roof; one in and one out
 * must cross through a portal.
 * @param {{ x: number, y: number, z: number }} a
 * @param {{ x: number, y: number, z: number }} b
 * @param {ReturnType<import('../world/roads.js').RoadNetwork['boreAt']>} ba
 * @param {ReturnType<import('../world/roads.js').RoadNetwork['boreAt']>} bb
 * @param {(x: number, z: number, y: number) => boolean} blocked
 */
function boreClearLine(a, b, ba, bb, blocked) {
  const from = { x: a.x, y: a.y + EYE, z: a.z };
  const to = { x: b.x, y: b.y + TARGET, z: b.z };
  if (ba && bb && ba.road === bb.road && ba.bore === bb.bore) {
    const { road, bore } = ba;
    const p = road.path;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / BORE_STEP));
    const tmp = { s: 0, d: 0, x: 0, z: 0, i: 0 };
    let idx = Math.round(p.wrapS(ba.s) / p.step);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      const z = from.z + dz * t;
      const h = p.refine(idx, x, z, tmp);
      idx = h.i;
      const s = p.closed ? p.wrapS(h.s) : h.s;
      if (s < bore.from || s > bore.to) return false;
      const ad = Math.max(Math.abs(h.d), Math.hypot(x - h.x, z - h.z));
      const rh = road.heightAt(s, h.d);
      if (ad > road.hwAt(s) + BORE.wall || y > rh + BORE.roof || y < rh - 0.5) return false;
      if (blocked(x, z, y)) return false;
    }
    return true;
  }
  if (ba && !exitBoreClear(from, to, ba, blocked)) return false;
  if (bb && !exitBoreClear(to, from, bb, blocked)) return false;
  return true;
}

/**
 * Whether nothing solid stands between `a` and `b`. `blocked(x, z, y)` says whether a point is
 * inside something that hides a car. The ends themselves are not tested (a car is never inside
 * itself), only the line between them. Pass `roads` to apply bore wall and portal sight rules.
 * @param {{ x: number, y: number, z: number }} a @param {{ x: number, y: number, z: number }} b
 * @param {(x: number, z: number, y: number) => boolean} blocked
 * @param {import('../world/roads.js').RoadNetwork} [roads]
 */
export function clearLine(a, b, blocked, roads) {
  if (roads?.hasBores) {
    const ba = roads.boreAt(a.x, a.z, a.y);
    const bb = roads.boreAt(b.x, b.z, b.y);
    if (ba || bb) return boreClearLine(a, b, ba, bb, blocked);
  }
  const ax = a.x;
  const ay = a.y + EYE;
  const az = a.z;
  const dx = b.x - ax;
  const dy = b.y + TARGET - ay;
  const dz = b.z - az;
  const n = Math.ceil(Math.hypot(dx, dz) / STEP);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (blocked(ax + dx * t, az + dz * t, ay + dy * t)) return false;
  }
  return true;
}
