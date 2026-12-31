/**
 * Coastline geometry for Kuroshio Coast: mainland polygon, offshore islands (Hoshi Island and
 * Torii Rock), and the signed-distance grid bounds derived from `design.mjs`. Pure, and imports
 * nothing from layout.js so layout.js can re-export `COAST` and `ISLANDS` without a cycle.
 */

import { COAST, ISLANDS as NATURAL, LOOP, MAP } from './design.mjs';
import { Path } from '../spline.js';

export { COAST };

/** Half the length along the ocean line and half the width of the islands made for it: under an interchange, and where it comes down to a pit. */
const IC_ISLE = [350, 345];
const REST_ISLE = [265, 128];
/** Corners of an island's outline. */
const CORNERS = 36;

const loop = new Path(LOOP.points, { step: 2 });

/** The outline of a made island: a rectangle with round corners, bent along the loop. @param {number[]} at @param {number[]} half */
function isle(at, [long, wide]) {
  const { s } = loop.nearest(at[0], at[1]);
  const round = (/** @type {number} */ v) => Math.sign(v) * Math.sqrt(Math.abs(v));
  return Array.from({ length: CORNERS }, (_, i) => {
    const a = (i / CORNERS) * Math.PI * 2;
    const q = loop.sample(s + long * round(Math.cos(a)));
    const d = wide * round(Math.sin(a));
    return [Math.round(q.x + q.tz * d), Math.round(q.z - q.tx * d)];
  });
}


export const COAST_HALF = MAP.half;
export const COAST_CELL = 24;
export const COAST_OFF = COAST_HALF + 200;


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
    const ex = x - (ax + sx * t);
    const ez = z - (az + sz * t);
    // Squares until the end: `Math.hypot` here was a third of the time the page took to start.
    best = Math.min(best, ex * ex + ez * ez);
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}

const GROWN = [COAST, ...NATURAL];
/** The ocean line's places in the sea, which get an island. */
const crossings = LOOP.ics.filter((ic) => ic.isle).map((ic) => ic.at);
const rests = LOOP.rests.filter(([x, z]) => GROWN.every((poly) => signedPolyDistance(poly, x, z) < 0));
const MADE = [...crossings, ...rests];
export const ISLANDS = [...NATURAL, ...crossings.map((at) => isle(at, IC_ISLE)), ...rests.map((at) => isle(at, REST_ISLE))];
const LAND = [COAST, ...ISLANDS];
const SQUARES = LAND.map((poly) => {
  const [xs, zs] = [poly.map((p) => p[0]), poly.map((p) => p[1])];
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
});

/**
 * Signed distance to the mainland and islands: positive on land, negative at sea.
 * @param {number} x @param {number} z
 */
export function polygonDistance(x, z) {
  let best = -Infinity;
  for (let i = 0; i < LAND.length; i++) {
    // An island whose square lies farther off than the nearest shore so far has nothing to say.
    const q = SQUARES[i];
    const dx = Math.max(q[0] - x, x - q[1], 0);
    const dz = Math.max(q[2] - z, z - q[3], 0);
    if (dx * dx + dz * dz > 0 && Math.sqrt(dx * dx + dz * dz) > 1e-6 - best) continue;
    best = Math.max(best, signedPolyDistance(LAND[i], x, z));
  }
  return best;
}

/** Whether a point on land lies on an island made for the ocean line, which is level ground whatever the coast beside it does. @param {number} x @param {number} z */
export function madeLand(x, z) {
  return MADE.some(([cx, cz]) => (cx - x) ** 2 + (cz - z) ** 2 < 700 ** 2) && GROWN.every((poly) => signedPolyDistance(poly, x, z) <= 0);
}
