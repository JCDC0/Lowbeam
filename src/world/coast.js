/**
 * Coastline geometry for Kurogane Island: the land polygons and the signed-distance grid bounds.
 * Pure, and imports nothing from layout.js so the layout can re-export `COAST` without a cycle.
 */

export const COAST = [
  [-2780, -2780], [-1900, -2900], [-900, -2860], [100, -2840], [900, -2640], [1500, -2700], [2050, -2840],
  [2560, -2760], [2860, -2420], [2820, -1800], [2700, -1100], [2780, -300], [2840, 500], [2760, 1300],
  [2700, 1900], [2760, 2500], [2620, 2880], [2330, 2860], [2240, 2560], [2050, 2470], [-2050, 2470],
  [-2240, 2560], [-2330, 2860], [-2620, 2880], [-2800, 2300], [-2860, 1400], [-2790, 400], [-2880, -700],
  [-2850, -1800],
];

/** @type {number[][][]} */
export const ISLANDS = [];

export const COAST_HALF = 3000;
export const COAST_CELL = 24;
export const COAST_OFF = COAST_HALF + 200;

const LAND = [COAST, ...ISLANDS];

/** @param {number[][]} poly @param {number} x @param {number} z */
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

/** Signed distance to the coast polygons: positive inside any landmass, negative at sea. @param {number} x @param {number} z */
export function polygonDistance(x, z) {
  let best = -Infinity;
  for (const poly of LAND) best = Math.max(best, signedPolyDistance(poly, x, z));
  return best;
}
