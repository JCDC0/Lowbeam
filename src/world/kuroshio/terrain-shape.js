/**
 * The natural shape of Kuroshio Coast before any road is carved: landform shapes from
 * `design.mjs`, coastal transition against `inland`, and weighted road benches sampled from
 * every road and shortcut's `elev` profile. Pure.
 */

import { lerp, smoothstep } from '../../core/mathx.js';
import { fbm } from '../../core/rng.js';
import { inland } from '../island.js';
import { Path } from '../spline.js';
import { EXPRESSWAY, ROADS, SHORTCUTS, TERRAIN } from './design.mjs';

const BENCH_CELL = 50;
const BENCH_STRIDE = 4096;

/**
 * Linearly interpolated height of `elev` knots at arc length `s`.
 * @param {number[][]} elev @param {number} s
 */
function elevAt(elev, s) {
  let i = 0;
  while (i + 2 < elev.length && s > elev[i + 1][0]) i++;
  const [a, b] = [elev[i], elev[i + 1]];
  return lerp(a[1], b[1], Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0]))));
}

/**
 * Shortest distance from (x, z) to a polyline and its interpolated third coordinate.
 * @param {number[][]} pts @param {number} x @param {number} z
 */
function chain(pts, x, z) {
  let d = Infinity;
  let v = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah = 0] = pts[i];
    const [bx, bz, bh = 0] = pts[i + 1];
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)));
    const e = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (e < d) {
      d = e;
      v = ah + (bh - ah) * t;
    }
  }
  return { d, v };
}

/**
 * Spatial hash of road bench samples: flat triples [x, z, h] per 50 m cell.
 * @returns {Map<number, number[]>}
 */
function buildBenchCells() {
  const { every } = TERRAIN.bench;
  /** @type {Map<number, number[]>} */
  const map = new Map();
  for (const road of [EXPRESSWAY, ...ROADS, ...SHORTCUTS]) {
    const path = new Path(road.points, { step: 2 });
    const n = Math.ceil(path.length / every);
    for (let i = 0; i <= n; i++) {
      const s = Math.min(path.length, (i * path.length) / n);
      const q = path.sample(s);
      const key = Math.floor(q.x / BENCH_CELL) * BENCH_STRIDE + Math.floor(q.z / BENCH_CELL);
      let list = map.get(key);
      if (!list) map.set(key, (list = []));
      list.push(q.x, q.z, elevAt(road.elev, s));
    }
  }
  return map;
}

const benchCells = buildBenchCells();
const benchReach = Math.ceil(TERRAIN.bench.radius / BENCH_CELL);
const benchRadiusSq = TERRAIN.bench.radius * TERRAIN.bench.radius;

/**
 * Natural height at (x, z) before the road carve: `TERRAIN` shapes on land, shore slope to
 * the seabed, and inverse-distance-weighted road benches.
 * @param {number} x @param {number} z
 */
export function baseHeight(x, z) {
  let h = TERRAIN.base;
  const shore = inland(x, z);
  if (shore > 0) {
    const shapes = TERRAIN.shapes;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      const c = s.points ? chain(s.points, x, z) : { d: Math.hypot(x - s.x, z - s.z), v: s.height };
      if (c.d > s.core + s.fall) continue;
      let top = s.kind === 'ridge' ? c.v : s.height;
      if (s.noise) top += s.noise[0] * fbm(x / s.noise[1], z / s.noise[1], 11 + i, 3);
      if ((s.kind === 'ridge' || s.kind === 'peak') && top < h) continue;
      h = lerp(h, top, 1 - smoothstep(s.core, s.core + s.fall, c.d));
    }
  }
  const sh = TERRAIN.shore;
  if (shore <= 0) {
    h = lerp(sh.beachHeight, sh.seabed, smoothstep(0, sh.seabedAt, -shore));
  } else {
    const cliff = Math.hypot(x - sh.capeCliff.x, z - sh.capeCliff.z) < sh.capeCliff.r;
    h = lerp(sh.beachHeight, h, smoothstep(0, cliff ? sh.capeCliff.rise : sh.rise, shore));
  }
  const bench = TERRAIN.bench;
  const cx = Math.floor(x / BENCH_CELL);
  const cz = Math.floor(z / BENCH_CELL);
  let sw = 0;
  let shSum = 0;
  let best = Infinity;
  for (let i = -benchReach; i <= benchReach; i++) {
    for (let j = -benchReach; j <= benchReach; j++) {
      const list = benchCells.get((cx + i) * BENCH_STRIDE + (cz + j));
      if (!list) continue;
      for (let k = 0; k < list.length; k += 3) {
        const dx = list[k] - x;
        const dz = list[k + 1] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 > benchRadiusSq) continue;
        const w = 1 / ((d2 + 25) * (d2 + 25));
        sw += w;
        shSum += w * list[k + 2];
        if (d2 < best) best = d2;
      }
    }
  }
  if (sw) h = lerp(shSum / sw, h, smoothstep(bench.core, bench.core + bench.fall, Math.sqrt(best)));
  return h;
}
