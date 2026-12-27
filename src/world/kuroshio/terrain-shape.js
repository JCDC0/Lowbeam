/**
 * The natural shape of Kuroshio Coast before any road is carved: landform shapes from
 * `design.mjs`, coastal transition against `inland`, weighted road benches sampled from
 * every road and shortcut's `elev` profile, and the river beds cut through all of it. Pure.
 */

import { lerp, smoothstep } from '../../core/mathx.js';
import { fbm, valueNoise } from '../../core/rng.js';
import { inland } from '../island.js';
import { Path } from '../spline.js';
import { madeLand } from './coast.js';
import { DROPS, EXPRESSWAY, FALLS, LAKES, LOOP, RIVERS, ROADS, SHORTCUTS, TERRAIN } from './design.mjs';
import { fallSpec } from '../waters.js';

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
 * Shortest distance from (x, z) to a polyline and its interpolated third and fourth coordinates.
 * @param {number[][]} pts @param {number} x @param {number} z
 */
function chain(pts, x, z) {
  let d = Infinity;
  let v = 0;
  let w = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah = 0, aw = 0] = pts[i];
    const [bx, bz, bh = 0, bw = 0] = pts[i + 1];
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)));
    const e = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (e < d) {
      d = e;
      v = ah + (bh - ah) * t;
      w = aw + (bw - aw) * t;
    }
  }
  return { d, v, w };
}

/**
 * Spatial hash of road bench samples: flat triples [x, z, h] per 50 m cell.
 * @returns {Map<number, number[]>}
 */
function buildBenchCells() {
  const { every } = TERRAIN.bench;
  /** @type {Map<number, number[]>} */
  const map = new Map();
  for (const road of [EXPRESSWAY, ...LOOP.shores, ...ROADS, ...SHORTCUTS.filter((s) => !/** @type {any} */ (s).chute)]) {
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

/** The square round each of a list of chains or peaks that its shape can reach. @param {{ points?: number[][], polygon?: number[][], x?: number, z?: number }[]} list @param {number[]} reach */
const boundsOf = (list, reach) => list.map((s, i) => {
  const pts = s.points || s.polygon || [[s.x, s.z]];
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return [Math.min(...xs) - reach[i], Math.max(...xs) + reach[i], Math.min(...zs) - reach[i], Math.max(...zs) + reach[i]];
});
const shapeBounds = boundsOf(TERRAIN.shapes, TERRAIN.shapes.map((s) => s.core + s.fall));
const riverBounds = boundsOf(RIVERS, RIVERS.map((r) => Math.max(...r.points.map((p) => p[3])) + r.bank));
const leveledLakes = /** @type {any[]} */ (LAKES.filter((l) => /** @type {any} */ (l).level !== undefined));
const lakeBounds = boundsOf(leveledLakes, leveledLakes.map((l) => (l.r ?? 200) + (l.beach ? 90 : 30)));
const fallShapes = FALLS.map((f) => fallSpec(f));
const fallBounds = fallShapes.map((f) => {
  if (f.twoStep) {
    const reach = 90;
    return [f.roadX - reach, f.roadX + reach, f.roadZ - reach, f.roadZ + reach];
  }
  const reach = Math.max(f.poolRadius + 16, f.width * 0.5 + 24);
  return [f.x - reach, f.x + reach, f.z - reach, f.z + reach];
});

/** Signed distance to a polygon edge (negative inside). @param {number[][]} poly @param {number} x @param {number} z */
function polySignedDist(poly, x, z) {
  let inside = false;
  let minD = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz + 1e-12) + bx) inside = !inside;
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
    const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (d < minD) minD = d;
  }
  return inside ? -minD : minD;
}

/** Meters of level verge from a road's middle before its drop begins, how far out the drop reaches and how it eases in and out along the road. */
const VERGE = 11;
const DROP_REACH = 280;
/** A drop ends on a shelf over the beach, never under the sea. */
const SHELF = 5;
const DROP_EASE = 90;
const drops = DROPS.map((drop) => {
  const road = /** @type {any} */ (ROADS.find((r) => r.id === drop.road));
  const path = new Path(road.points, { step: 8 });
  const side = drop.side === 'left' ? 1 : -1;
  const samples = [];
  for (let s = drop.from; s <= drop.to; s += 8) {
    const q = path.sample(s);
    samples.push({ x: q.x, z: q.z, nx: q.tz * side, nz: -q.tx * side, h: elevAt(road.elev, s), slope: drop.slope * smoothstep(0, DROP_EASE, Math.min(s - drop.from, drop.to - s)) });
  }
  return { points: samples.map((p) => [p.x, p.z]), samples };
});
const dropBounds = boundsOf(drops, drops.map(() => DROP_REACH));

/** The land beside the roads with a drop, brought down to it. @param {number} x @param {number} z @param {number} h */
function fallAway(x, z, h) {
  for (let i = 0; i < drops.length; i++) {
    const q = dropBounds[i];
    if (x < q[0] || x > q[1] || z < q[2] || z > q[3]) continue;
    let best = DROP_REACH * DROP_REACH;
    let near = null;
    for (const p of drops[i].samples) {
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < best) {
        best = d2;
        near = p;
      }
    }
    if (!near) continue;
    const d = Math.sqrt(best);
    // Past the ends of the stretch and on its other side the land stays as it is.
    const out = (x - near.x) * near.nx + (z - near.z) * near.nz;
    if (out < d * 0.6) continue;
    const rough = 5 * (valueNoise(x / 34, z / 34, 401) - 0.5);
    const low = near.h - Math.max(0, d - VERGE) * near.slope * smoothstep(0.6, 0.95, out / d) + rough * smoothstep(VERGE, VERGE + 40, d);
    h = Math.min(h, lerp(Math.max(SHELF, low), h, smoothstep(DROP_REACH * 0.7, DROP_REACH, d)));
  }
  return h;
}

/** Noise folded into sharp crests, 0 in the gullies to 1 on the ribs; turned off the grid's own axes. @param {number} x @param {number} z @param {number} seed */
function ribbed(x, z, seed) {
  let sum = 0;
  for (let o = 0, f = 1, a = 0.62; o < 3; o++, f *= 2.1, a *= 0.42) {
    const c = Math.cos(0.7 + o);
    const k = Math.sin(0.7 + o);
    sum += a * (1 - Math.abs(valueNoise((x * c - z * k) * f, (x * k + z * c) * f, seed + o) * 2 - 1));
  }
  return sum;
}

/**
 * A sharp range over the land `h`: each stretch of its crest raises a concave slope, the highest wins, so
 * no crease runs down from the crest's corners. Spurs and gullies run down from the crest, `spur` meters apart, and are deepest halfway.
 * @param {any} s the shape @param {number} x @param {number} z @param {number} h @param {number} seed
 */
function alp(s, x, z, h, seed) {
  let best = h;
  let along = 0;
  for (let i = 0; i + 1 < s.points.length; i++) {
    const [ax, az, ah] = s.points[i];
    const [bx, bz, bh] = s.points[i + 1];
    const sx = bx - ax;
    const sz = bz - az;
    const l2 = sx * sx + sz * sz;
    const len = Math.sqrt(l2);
    const u = ((x - ax) * sx + (z - az) * sz) / l2;
    const t = Math.max(0, Math.min(1, u));
    const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (d < s.fall) {
      const w = (1 - d / s.fall) ** s.sharp;
      // Past the ends of the range the spurs fan out.
      const run = (along + u * len) / s.spur + (d / s.fall) * 0.8 * valueNoise(x / 130, z / 130, seed + 7);
      const spur = Math.abs(valueNoise(run, 0.5, seed + 5) * 2 - 1) - 0.5;
      const rough = s.noise * (ribbed(x / 150, z / 150, seed) - 0.62) * Math.min(1, w * 3) - s.cut * spur * w * (1 - w) * 4;
      best = Math.max(best, lerp(h, ah + (bh - ah) * t, w) + rough);
    }
    along += len;
  }
  return best;
}

/** The land by itself: `TERRAIN`'s shapes in order, then the slope to the seabed. @param {number} x @param {number} z */
export function landAt(x, z) {
  let h = TERRAIN.base;
  const shore = inland(x, z);
  if (shore > 0 && !madeLand(x, z)) {
    const shapes = TERRAIN.shapes;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i];
      const q = shapeBounds[i];
      if (x < q[0] || x > q[1] || z < q[2] || z > q[3]) continue;
      if (s.kind === 'alp') {
        h = alp(s, x, z, h, 11 + i);
        continue;
      }
      const c = s.points ? chain(s.points, x, z) : { d: Math.hypot(x - s.x, z - s.z), v: s.height };
      if (c.d > s.core + s.fall) continue;
      let top = s.height ?? c.v;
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
  return h;
}

/**
 * Natural height at (x, z) before the road carve: the land, inverse-distance-weighted road benches, and last the
 * drops beside high roads and the river beds. `dry` leaves those two out: a road's profile runs on as if there were
 * none, and its bridge spans the cut.
 * @param {number} x @param {number} z @param {boolean} [dry]
 */
export function baseHeight(x, z, dry = false) {
  let h = landAt(x, z);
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
  if (dry) return h;
  if (h > SHELF && inland(x, z) > 0) h = fallAway(x, z, h);
  for (let i = 0; i < fallShapes.length; i++) {
    const q = fallBounds[i];
    if (x < q[0] || x > q[1] || z < q[2] || z > q[3]) continue;
    const f = fallShapes[i];
    if (!f.twoStep) continue;
    const dx = x - f.roadX;
    const dz = z - f.roadZ;
    const d = dx * f.lx + dz * f.lz;
    const u = Math.abs(dx * f.tx + dz * f.tz);
    if (d >= 64 && d <= 80 && u <= 18) {
      const dW = smoothstep(64, 67, d) * (1 - smoothstep(73, 80, d));
      const uW = 1 - smoothstep(8, 18, u);
      h = lerp(h, f.top, dW * uW);
    }
  }
  for (let i = 0; i < RIVERS.length; i++) {
    const q = riverBounds[i];
    if (x < q[0] || x > q[1] || z < q[2] || z > q[3]) continue;
    const r = /** @type {any} */ (RIVERS[i]);
    const c = chain(r.points, x, z);
    let depth = r.depth;
    if (r.fords) {
      for (const f of r.fords) {
        const fw = 1 - smoothstep(f.half, f.half + (f.fade ?? 8), Math.hypot(x - f.at[0], z - f.at[1]));
        if (fw > 0) depth = lerp(depth, f.depth, fw);
      }
    }
    if (c.d < c.w + r.bank) h = Math.min(h, lerp(c.v - depth, h, smoothstep(c.w, c.w + r.bank, c.d)));
  }
  for (let i = 0; i < leveledLakes.length; i++) {
    const q = lakeBounds[i];
    if (x < q[0] || x > q[1] || z < q[2] || z > q[3]) continue;
    const l = leveledLakes[i];
    const sd = l.polygon?.length ? polySignedDist(l.polygon, x, z) : Math.hypot(x - l.x, z - l.z) - l.r;
    if (sd < 0) {
      const deep = l.depth ?? 4;
      const bed = l.level - deep * smoothstep(0, Math.min(24, (l.r ?? 40) * 0.4), -sd);
      h = Math.min(h, bed);
    } else if (l.beach && sd < 90) {
      const shore = l.level + 0.12 * sd;
      h = Math.min(h, lerp(shore, h, smoothstep(45, 90, sd)));
    }
  }
  for (let i = 0; i < fallShapes.length; i++) {
    const q = fallBounds[i];
    if (x < q[0] || x > q[1] || z < q[2] || z > q[3]) continue;
    const f = fallShapes[i];
    if (f.twoStep) {
      const dx = x - f.roadX;
      const dz = z - f.roadZ;
      const d = dx * f.lx + dz * f.lz;
      const u = Math.abs(dx * f.tx + dz * f.tz);
      if (f.poolPolygon?.length && d >= 10 && d <= 40 && u <= 22) {
        const sd = polySignedDist(f.poolPolygon, x, z);
        if (sd < 7) {
          const bed = f.foot - f.poolDepth;
          const w = 1 - smoothstep(-1.5, 7, sd);
          h = Math.min(h, lerp(bed, h, 1 - w));
        }
      }
      if (d >= 12 && d <= 20 && u <= 4.5) {
        const w = (1 - smoothstep(1.8, 4.5, u)) * smoothstep(11.5, 13.5, d) * (1 - smoothstep(17.5, 20, d));
        h = Math.min(h, lerp(f.foot - f.poolDepth, h, 1 - w));
      }
      if (d >= 32 && d <= 65 && u <= 16) {
        const uW = 1 - smoothstep(8, 16, u);
        if (d >= 46 && d <= 53) {
          const dW = smoothstep(45, 47, d) * (1 - smoothstep(51.5, 53.5, d));
          const target = f.ledge ? f.ledge.yBed : 204.8;
          h = lerp(h, Math.min(h, target), dW * uW);
        } else if (d >= 34 && d < 46) {
          const t = (d - 34) / 12;
          const slopeTarget = lerp(f.foot - 0.5, 202.0, t * t);
          h = lerp(h, Math.min(h, slopeTarget), uW);
        } else if (d > 53 && d <= 65) {
          const t = (d - 53) / 12;
          const slopeTarget = lerp(206.5, 226.5, t);
          h = lerp(h, Math.min(h, slopeTarget), uW);
        }
      }
      continue;
    }
    const pd = Math.hypot(x - f.poolX, z - f.poolZ);
    if (pd < f.poolRadius + 12) {
      h = Math.min(h, lerp(f.foot - 2.0, h, smoothstep(f.poolRadius * 0.65, f.poolRadius + 12, pd)));
    }
    const along = (x - f.x) * f.fx + (z - f.z) * f.fz;
    const across = Math.abs((x - f.x) * f.rx + (z - f.z) * f.rz);
    if (along <= 0.5 && along >= -18 && across <= f.width * 0.5 + 14) {
      const backW = smoothstep(-18, -6, along) * (1 - smoothstep(-0.5, 0.5, along));
      const sideW = 1 - smoothstep(f.width * 0.5 + 3, f.width * 0.5 + 14, across);
      const w = backW * sideW;
      if (w > 0) h = lerp(h, f.top, w);
    }
  }
  return h;
}
