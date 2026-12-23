/**
 * The natural shape of Kurogane before any road is cut. Pure.
 */

import { fbm } from '../core/rng.js';
import { smoothstep, lerp } from '../core/mathx.js';
import { CITY, LAKES, PASS_PROFILE } from './layout.js';
import { inland } from './island.js';

/**
 * Distance outside a rounded rectangle (0 inside it).
 * @param {number} x @param {number} z @param {number} cx @param {number} cz
 * @param {number} hx @param {number} hz @param {number} r
 */
function outside(x, z, cx, cz, hx, hz, r) {
  const qx = Math.abs(x - cx) - (hx - r);
  const qz = Math.abs(z - cz) - (hz - r);
  return Math.max(0, Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r);
}

const ledge = { h: 0, d: 0 };
const PASS_BOX = PASS_PROFILE.reduce(
  (b, p) => ({ x0: Math.min(b.x0, p[0] - 430), x1: Math.max(b.x1, p[0] + 430), z0: Math.min(b.z0, p[1] - 430), z1: Math.max(b.z1, p[1] + 430) }),
  { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
);
function passLedge(x, z) {
  if (x < PASS_BOX.x0 || x > PASS_BOX.x1 || z < PASS_BOX.z0 || z > PASS_BOX.z1) {
    ledge.d = Infinity;
    return ledge;
  }
  let best = Infinity;
  for (let i = 0; i + 1 < PASS_PROFILE.length; i++) {
    const a = PASS_PROFILE[i];
    const b = PASS_PROFILE[i + 1];
    const sx = b[0] - a[0];
    const sz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * sx + (z - a[1]) * sz) / (sx * sx + sz * sz)));
    const d = Math.hypot(x - (a[0] + sx * t), z - (a[1] + sz * t));
    if (d < best) {
      best = d;
      ledge.h = a[2] + (b[2] - a[2]) * t;
    }
  }
  ledge.d = best;
  return ledge;
}

/**
 * Valley floors, the mountains around them, the bay and the lake. Before any road is cut.
 * Two valleys: the one Route 1 runs round (it reaches the sea in the south) and the forest
 * valley to the north. Everything away from them climbs into mountains.
 * @param {number} x @param {number} z @param {boolean} [_dry] this island has no river beds to leave out
 */
export function baseHeight(x, z, _dry = false) {
  const wx = x + 80 * fbm(x * 0.0012, z * 0.0012, 11, 2);
  const wz = z + 80 * fbm(x * 0.0012 + 5.3, z * 0.0012, 12, 2);
  const dLoop = outside(wx, wz, 0, 1500, 2150, 2200, 500);
  const dForest = outside(wx, wz, 200, -1485, 1300, 865, 400);
  const dEast = outside(wx, wz, 2400, 400, 560, 2050, 320);
  const dNorth = outside(wx, wz, 1650, -2320, 1000, 330, 250);
  const d = Math.min(dLoop, dForest, dEast, dNorth);
  const m = smoothstep(80, 850, d);

  let h = 5 + 4 * fbm(x * 0.0025, z * 0.0025, 31, 3);
  h += 26 * smoothstep(1900, -400, wz);
  const forest = 1 - smoothstep(0, 260, dForest);
  h += forest * (24 + 30 * fbm(x * 0.0035, z * 0.0035, 33, 3));
  const ridges = 0.5 + 0.5 * fbm(x * 0.0016, z * 0.0016, 21, 4);
  h += Math.pow(m, 1.5) * (110 + 330 * ridges) + m * 20;
  h += m * 9 * fbm(x * 0.02, z * 0.02, 41, 2);

  const pl = passLedge(x, z);
  if (pl.d < 420) h = lerp(pl.h, h, smoothstep(60, 420, pl.d));

  const cd = outside(x, z, (CITY.x0 + CITY.x1) / 2, (CITY.z0 + CITY.z1) / 2, (CITY.x1 - CITY.x0) / 2, (CITY.z1 - CITY.z0) / 2, 40);
  h = lerp(h, 6.5, 1 - smoothstep(0, 260, cd));

  const shore = inland(x, z);
  const cliff = 1 - smoothstep(-2350, -1750, x);
  const shelf = lerp(lerp(360, 620, smoothstep(1700, 2200, x)), 110, cliff);
  if (shore < shelf) {
    const low = shore > 0 ? 1.6 + shore * 0.018 : lerp(1.6, -14, smoothstep(0, 140, -shore));
    h = lerp(low, h, smoothstep(0, shelf, shore));
  }

  for (const lake of LAKES) {
    const ld = Math.hypot(x - lake.x, z - lake.z);
    if (ld < lake.r) {
      const bed = -5 + 3 * smoothstep(0, lake.r, ld);
      h = lerp(bed, h, smoothstep(lake.r * 0.55, lake.r, ld));
    }
  }
  return h;
}
