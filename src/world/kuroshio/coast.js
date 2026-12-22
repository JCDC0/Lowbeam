/**
 * Coastline geometry for Kuroshio Coast: mainland polygon, offshore islands (Hoshi Island and
 * Torii Rock), and the signed-distance grid bounds derived from `design.mjs`. Pure, and imports
 * nothing from layout.js so layout.js can re-export `COAST` and `ISLANDS` without a cycle.
 */

import { COAST, ISLANDS, MAP } from './design.mjs';

export { COAST, ISLANDS };

export const COAST_HALF = MAP.half;
export const COAST_CELL = 24;
export const COAST_OFF = COAST_HALF + 200;

const LAND = [COAST, ...ISLANDS];

/**
 * Signed distance from (x, z) to one closed polygon, positive inside.
 * @param {number[][]} poly @param {number} x @param {number} z
 */
function signedPolyDistance(poly, x, z) {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)));
    best = Math.min(best, Math.hypot(x - (ax + sx * t), z - (az + sz * t)));
  }
  return inside ? best : -best;
}

/**
 * Signed distance to the mainland and islands: positive on land, negative at sea.
 * @param {number} x @param {number} z
 */
export function polygonDistance(x, z) {
  let best = -Infinity;
  for (const poly of LAND) best = Math.max(best, signedPolyDistance(poly, x, z));
  return best;
}
