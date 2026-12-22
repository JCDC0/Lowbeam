/**
 * The natural shape of Kuroshio Coast before any road is cut. Pure.
 */

import { fbm } from '../../core/rng.js';
import { smoothstep, lerp } from '../../core/mathx.js';
import { CITY, LAKES, PASS_PROFILE, DAM_PROFILE, YAMA_PROFILE, MORI_PROFILE, CAUSEWAY_PATH, BRIDGE_PATH } from './layout.js';
import { inland } from '../island.js';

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

/** @param {number[][]} pts @param {number} pad */
function makeBox(pts, pad) {
  return pts.reduce(
    (b, p) => ({ x0: Math.min(b.x0, p[0] - pad), x1: Math.max(b.x1, p[0] + pad), z0: Math.min(b.z0, p[1] - pad), z1: Math.max(b.z1, p[1] + pad) }),
    { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
  );
}

/**
 * Minimum distance from (x, z) to a polyline of [x, z, h] samples and interpolated height.
 * @param {number[][]} pts @param {{ x0: number, x1: number, z0: number, z1: number }} box
 * @param {number} x @param {number} z @param {{ h: number, d: number }} out
 */
function polylineLedge(pts, box, x, z, out) {
  if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) {
    out.d = Infinity;
    return out;
  }
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const sx = b[0] - a[0];
    const sz = b[1] - a[1];
    const l2 = sx * sx + sz * sz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * sx + (z - a[1]) * sz) / l2));
    const d = Math.hypot(x - (a[0] + sx * t), z - (a[1] + sz * t));
    if (d < best) {
      best = d;
      out.h = a[2] + (b[2] - a[2]) * t;
    }
  }
  out.d = best;
  return out;
}

/** @param {number[][]} pts @param {number} x @param {number} z */
function polylineDist2d(pts, x, z) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const sx = b[0] - a[0];
    const sz = b[1] - a[1];
    const l2 = sx * sx + sz * sz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * sx + (z - a[1]) * sz) / l2));
    best = Math.min(best, Math.hypot(x - (a[0] + sx * t), z - (a[1] + sz * t)));
  }
  return best;
}

const PASS_BOX = makeBox(PASS_PROFILE, 260);
const DAM_BOX = makeBox(DAM_PROFILE, 240);
const YAMA_BOX = makeBox(YAMA_PROFILE, 240);
const MORI_BOX = makeBox(MORI_PROFILE, 240);
const ledge = { h: 0, d: 0 };

/**
 * Signed distance inland (NW) from the NE-SW coastal axis.
 */
function inlandFromAxis(x, z) {
  return -((x - 100) * 0.69 + (z - 1200) * 0.72);
}

/**
 * Kuroshio Coast: low coastal strip along the SE shore, flat port city in the SW, valley floor
 * through the rice plain and cedar forest, mountain massif behind the pass rising past 320 m,
 * reservoir basin at [-900, -1500] draining into the valley, and Hoshi Island offshore.
 * @param {number} x @param {number} z
 */
export function baseHeight(x, z) {
  const axis = inlandFromAxis(x, z);
  const wx = x + 90 * fbm(x * 0.001, z * 0.001, 17, 2);
  const wz = z + 90 * fbm(x * 0.001 + 4.1, z * 0.001, 19, 2);

  let h = 6 + 4.5 * fbm(x * 0.0022, z * 0.0022, 31, 3);

  const valley = 1 - smoothstep(420, 1200, Math.abs(inlandFromAxis(wx, wz) - 1050));
  h += (1 - valley) * smoothstep(700, 2300, axis) * (60 + 210 * (0.5 + 0.5 * fbm(x * 0.0015, z * 0.0015, 23, 4)));

  const ridgeMask = smoothstep(1850, 3200, axis);
  const ridges = 0.5 + 0.5 * fbm(x * 0.0014, z * 0.0014, 29, 4);
  h += Math.pow(ridgeMask, 1.35) * (80 + 240 * ridges) + ridgeMask * 12 * fbm(x * 0.015, z * 0.015, 43, 2);

  const summitDist = Math.hypot(x - -1700, z - -1950);
  h = lerp(h, 320, (1 - smoothstep(180, 900, summitDist)) * 0.85);

  const dForest = outside(wx, wz, 1100, -1350, 900, 620, 320);
  const forest = 1 - smoothstep(0, 300, dForest);
  h = lerp(h, 12 + 10 * fbm(x * 0.003, z * 0.003, 37, 3), forest * 0.78);

  const dRice = outside(wx, wz, -650, 450, 780, 780, 300);
  const rice = 1 - smoothstep(0, 260, dRice);
  h = lerp(h, 10 + 3 * fbm(x * 0.004, z * 0.004, 41, 2), rice * 0.88);

  const dFish = Math.hypot(x - 1900, z - -950);
  h = lerp(h, 6.0, 1 - smoothstep(220, 540, dFish));

  const cd = outside(x, z, (CITY.x0 + CITY.x1) / 2, (CITY.z0 + CITY.z1) / 2, (CITY.x1 - CITY.x0) / 2, (CITY.z1 - CITY.z0) / 2, 120);
  h = lerp(h, 7.0, 1 - smoothstep(0, 280, cd));

  const dl = polylineLedge(DAM_PROFILE, DAM_BOX, x, z, ledge);
  if (dl.d < 340) h = lerp(dl.h, h, smoothstep(32, 340, dl.d));

  const yl = polylineLedge(YAMA_PROFILE, YAMA_BOX, x, z, ledge);
  if (yl.d < 340) h = lerp(yl.h, h, smoothstep(32, 340, yl.d));

  const ml = polylineLedge(MORI_PROFILE, MORI_BOX, x, z, ledge);
  if (ml.d < 340) h = lerp(ml.h, h, smoothstep(32, 340, ml.d));

  const pl = polylineLedge(PASS_PROFILE, PASS_BOX, x, z, ledge);
  if (pl.d < 300) h = lerp(pl.h, h, smoothstep(26, 300, pl.d));

  const hoshiD = Math.hypot(x - 1650, z - 1450);
  if (hoshiD < 600) {
    const islandH = 3.8 + 14 * (1 - smoothstep(60, 420, hoshiD));
    h = lerp(h, islandH, 1 - smoothstep(380, 560, hoshiD));
  }

  const shore = inland(x, z);
  const shelf = lerp(180, 340, smoothstep(-1600, -2400, x));
  if (shore < shelf) {
    const low = shore > 0 ? 2.8 + shore * 0.022 : lerp(2.8, -14, smoothstep(0, 140, -shore));
    h = lerp(low, h, smoothstep(0, shelf, shore));
  }

  if (shore < 20) {
    const dc = polylineDist2d(CAUSEWAY_PATH, x, z);
    if (dc < 90) h = lerp(-1.4, h, smoothstep(18, 90, dc));
    const db = polylineDist2d(BRIDGE_PATH, x, z);
    if (db < 110) h = lerp(-4.5, h, smoothstep(24, 110, db));
  }

  for (const lake of LAKES) {
    const ld = Math.hypot(x - lake.x, z - lake.z);
    if (ld < lake.r + 360) {
      const basin = ld < lake.r
        ? -4.5 + 3.2 * smoothstep(0, lake.r, ld)
        : 6.5 + 8.0 * smoothstep(lake.r, lake.r + 360, ld);
      h = lerp(basin, h, smoothstep(lake.r + 120, lake.r + 360, ld));
    }
  }

  return h;
}
