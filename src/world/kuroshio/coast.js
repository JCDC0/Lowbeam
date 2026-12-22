/**
 * Coastline geometry for Kuroshio Coast: the mainland shore running SW to NE, Hoshi Island off
 * the south-east coast, and the signed-distance grid bounds for the 8 km map.
 * Pure, and imports nothing from layout.js so layout.js can re-export `COAST` without a cycle.
 */

/** @param {number} cx @param {number} cz @param {number} r @param {number} n */
function circlePoly(cx, cz, r, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * r), Math.round(cz + Math.sin(a) * r)];
  });
}

export const COAST = [
  [-3750, 3350],
  [-3750, -3600],
  [3400, -3600],
  [3380, -3080],
  [3110, -2580],
  [2790, -1880],
  [2330, -1040],
  [1710, -330],
  [1360, 370],
  [900, 1060],
  [190, 1620],
  [-560, 1920],
  [-1360, 2400],
  [-2190, 2820],
  [-2820, 3140],
  [-3320, 3380],
];

/** Hoshi Island, round, about 450 m in radius, centered near [1650, 1450]. */
export const HOSHI_ISLAND = circlePoly(1650, 1450, 450, 24);

/** Extra landmasses besides the mainland polygon. */
export const ISLANDS = [HOSHI_ISLAND];

export const COAST_HALF = 4000;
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

/** Signed distance to the mainland and islands: positive on land, negative at sea. @param {number} x @param {number} z */
export function polygonDistance(x, z) {
  let best = -Infinity;
  for (const poly of LAND) best = Math.max(best, signedPolyDistance(poly, x, z));
  return best;
}
