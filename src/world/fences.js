/**
 * Perimeter fences and dirt yards. Pure: no three.js, no DOM.
 *
 * The drivable area is one signed distance field over the world (4 m cells, negative inside):
 * every road and street (decks included for the ground strip beneath them), road-end discs,
 * lots and gas station forecourts, concrete/city-paved terrain matching `build-terrain.js`,
 * and dirt yards on long gravel tracks. Holes under 900 m2 are filled; marching squares extracts
 * closed contours, Chaikin smooths once, steps stay at most 3.6 m with at most 0.25 m corner
 * cut, and shared endpoints are kept exact. Runs only on maps whose layout exports `FENCED = true`
 * (or when `opts.enabled` is true).
 */

import * as layout from './layout.js';
import { TERRAIN, padDistance, quayDistance } from './ground.js';
import { BORE } from './roads.js';

const LAYOUT = /** @type {any} */ (layout);

export const FENCE_CELL = 4;
export const FENCE_CHUNK = 320;
export const MIN_HOLE_AREA = 900;
export const MAX_STEP = 3.6;
export const MAX_CUT = 0.25;
export const MIN_KIND_RUN = 60;
export const FENCE_THICK = 0.12;
export const FENCE_DOWN = 0.6;
export const FENCE_UP = 6.0;
export const SEA_DROP = 0.9;
/** Half thickness (0.06 m) plus the required 0.6 m clearance from lanes and turn curves, with safety margin. */
const LANE_CLEAR = 0.72;
const FIELD_FAR = 32;
const STAMP_PAD = 8;

/** @type {Record<FenceKind, number>} */
export const FENCE_HEIGHT = { net: 2.4, rail: 0.86, timber: 0.95, farm: 1.1, wall: 1.5, gate: 1.1 };
export const FENCE_MARGINS = { expressway: 2.2, ramp: 2.2, gravel: 5.0, road: 3.0, pad: 1.5, concrete: 1.0 };
export const YARD = { minLen: 700, a: 15, b: 30, maxMove: 150, moveStep: 15, maxSlope: 0.12 };

/** @typedef {'net' | 'rail' | 'timber' | 'farm' | 'wall' | 'gate'} FenceKind */
/** @typedef {'net' | 'rail' | 'timber' | 'farm' | 'wall'} BaseFenceKind */
/** @typedef {{ x: number, z: number, yaw: number, a: number, b: number }} Yard */
/**
 * One fence span between shared endpoints `a` and `b`, with inward normals pointing toward the
 * drivable area (left of directed travel `a -> b`).
 * @typedef {{
 *   ax: number, ay: number, az: number, bx: number, by: number, bz: number,
 *   inx: number, inz: number, nxA: number, nzA: number, nxB: number, nzB: number,
 *   len: number, kind: FenceKind, gateOf?: BaseFenceKind, postA: boolean, postB: boolean,
 *   thickA: boolean, thickB: boolean, leanA: number, leanB: number,
 *   reflectorA: boolean, reflectorB: boolean, chainId: number, bare?: boolean, overRiver?: boolean, footA?: number, footB?: number
 * }} FenceStep
 */
/** @typedef {{ steps: number, ms: number, holesFilled: number, droppedSea: number, droppedSolid: number, pushed: number, subdivided: number }} FenceStats */
/** @typedef {{ steps: FenceStep[], yards: Yard[], stats: FenceStats }} FenceResult */
/** @typedef {import('./scatter.js').Box} Box */
/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./roads.js').Road} Road */

/** True when the active map layout enables perimeter fencing. */
export function isFenced() {
  return Boolean(LAYOUT.FENCED);
}

/** @param {number} px @param {number} pz @param {number} ax @param {number} az @param {number} bx @param {number} bz */
function pointSegDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}

/** @param {number} x @param {number} z @param {Box} b */
function pointInBox(x, z, b) {
  const c = Math.cos(b.yaw || 0);
  const s = Math.sin(b.yaw || 0);
  const dx = x - b.x;
  const dz = z - b.z;
  return Math.abs(dx * c - dz * s) <= b.hx + 1e-4 && Math.abs(dx * s + dz * c) <= b.hz + 1e-4;
}

/** @param {number} x @param {number} z @param {{ x: number, z: number, w: number, d: number, yaw?: number }} b */
function distToBuilding(x, z, b) {
  const c = Math.cos(b.yaw || 0);
  const s = Math.sin(b.yaw || 0);
  const dx = x - b.x;
  const dz = z - b.z;
  const ox = Math.max(0, Math.abs(dx * c - dz * s) - b.w / 2);
  const oz = Math.max(0, Math.abs(dx * s + dz * c) - b.d / 2);
  return Math.hypot(ox, oz);
}

/** Deterministic unit hash in [0, 1) from coordinates and salt. @param {number} x @param {number} z @param {number} salt */
function coordHash(x, z, salt = 0) {
  let h = (Math.round(x * 10) * 374761393 + Math.round(z * 10) * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Signed distance estimate to an axis-aligned ellipse of semi-axes `a` (local X) and `b` (local Z).
 * Negative inside, zero on the boundary, positive outside.
 * @param {number} lx @param {number} lz @param {number} a @param {number} b
 */
function ellipseDist(lx, lz, a, b) {
  const k0 = Math.hypot(lx / a, lz / b);
  if (k0 < 1e-9) return -Math.min(a, b);
  const k1 = Math.hypot(lx / (a * a), lz / (b * b));
  return (k0 * (k0 - 1)) / k1;
}

/**
 * Places one elliptical dirt yard (30 m across by 60 m along) at the middle of every gravel track
 * longer than 700 m, shifting up to 150 m along the track until ground slope stays within 12 %
 * with no building or other road near.
 * @param {Ground} ground
 * @param {Building[]} [buildings]
 * @returns {Yard[]}
 */
export function placeYards(ground, buildings = []) {
  /** @type {Yard[]} */
  const yards = [];
  const hf = ground.hf;
  const BCELL = 64;
  /** @type {Map<number, Building[]>} */
  const bgrid = new Map();
  const bkey = (cx, cz) => cx * 50021 + cz;
  for (const b of buildings) {
    if (b.kind === 'parking') continue;
    const k = bkey(Math.floor(b.x / BCELL), Math.floor(b.z / BCELL));
    let list = bgrid.get(k);
    if (!list) bgrid.set(k, (list = []));
    list.push(b);
  }
  const nearBuilding = (x, z, pad) => {
    const cx = Math.floor(x / BCELL);
    const cz = Math.floor(z / BCELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = bgrid.get(bkey(cx + dx, cz + dz));
        if (!list) continue;
        for (const b of list) if (distToBuilding(x, z, b) < pad) return true;
      }
    }
    return false;
  };
  const offsets = [0];
  for (let d = YARD.moveStep; d <= YARD.maxMove; d += YARD.moveStep) offsets.push(d, -d);
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const water = layout.WATER_LEVEL ?? 0;

  for (const road of ground.roads.roads) {
    if (road.surface !== 'gravel' || road.path.length <= YARD.minLen) continue;
    const midS = road.path.length / 2;
    /** @type {Yard | null} */
    let best = null;
    let bestScore = Infinity;
    for (const off of offsets) {
      const s = midS + off;
      if (s < YARD.b + 16 || s > road.path.length - YARD.b - 16) continue;
      road.path.sample(s, q);
      const yaw = Math.atan2(q.tx, q.tz);
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      let ok = true;
      let maxSlope = 0;
      let badClear = false;
      for (let lz = -YARD.b; lz <= YARD.b; lz += 6) {
        for (let lx = -YARD.a; lx <= YARD.a; lx += 5) {
          if ((lx * lx) / (YARD.a * YARD.a) + (lz * lz) / (YARD.b * YARD.b) > 1.01) continue;
          const px = q.x + lx * c + lz * sn;
          const pz = q.z - lx * sn + lz * c;
          const h = hf.at(px, pz);
          const gx = (hf.at(px + 2, pz) - hf.at(px - 2, pz)) / 4;
          const gz = (hf.at(px, pz + 2) - hf.at(px, pz - 2)) / 4;
          const slope = Math.hypot(gx, gz);
          if (slope > maxSlope) maxSlope = slope;
          if (slope > YARD.maxSlope) ok = false;
          if (h < water + 0.5 || ground.waters?.covers(px, pz) || nearBuilding(px, pz, 4) || ground.roads.carriageway(px, pz, 4, h, road)) {
            ok = false;
            badClear = true;
          }
        }
      }
      if (ok) {
        best = { x: q.x, z: q.z, yaw, a: YARD.a, b: YARD.b };
        break;
      }
      const score = (badClear ? 10 : 0) + maxSlope;
      if (score < bestScore) {
        bestScore = score;
        best = { x: q.x, z: q.z, yaw, a: YARD.a, b: YARD.b };
      }
    }
    if (best) yards.push(best);
  }
  return yards;
}

/**
 * Fills every enclosed hole (outside corners `field >= 0` not connected to the grid border by
 * 4-connectivity) whose area `count * cell * cell` is strictly less than `minArea`.
 * @param {Float32Array} field @param {number} n @param {number} cell @param {number} [minArea]
 * @returns {number} number of holes filled
 */
export function fillSmallHoles(field, n, cell, minArea = MIN_HOLE_AREA) {
  let minI = n;
  let maxI = -1;
  let minJ = n;
  let maxJ = -1;
  for (let j = 0; j < n; j++) {
    const row = j * n;
    for (let i = 0; i < n; i++) {
      if (field[row + i] < 0) {
        if (i < minI) minI = i;
        if (i > maxI) maxI = i;
        if (j < minJ) minJ = j;
        if (j > maxJ) maxJ = j;
      }
    }
  }
  if (maxI < minI) return 0;
  minI = Math.max(0, minI - 1);
  maxI = Math.min(n - 1, maxI + 1);
  minJ = Math.max(0, minJ - 1);
  maxJ = Math.min(n - 1, maxJ + 1);
  const bw = maxI - minI + 1;
  const bh = maxJ - minJ + 1;
  const total = bw * bh;
  const state = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let lj = 0; lj < bh; lj++) {
    const row = (minJ + lj) * n + minI;
    const lrow = lj * bw;
    for (let li = 0; li < bw; li++) {
      if (field[row + li] < 0) state[lrow + li] = 2;
    }
  }
  const seed = (idx) => {
    if (state[idx] === 0) {
      state[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let li = 0; li < bw; li++) {
    seed(li);
    seed((bh - 1) * bw + li);
  }
  for (let lj = 1; lj < bh - 1; lj++) {
    seed(lj * bw);
    seed(lj * bw + bw - 1);
  }
  while (head < tail) {
    const cur = queue[head++];
    const li = cur % bw;
    const lj = (cur - li) / bw;
    if (li > 0 && state[cur - 1] === 0) { state[cur - 1] = 1; queue[tail++] = cur - 1; }
    if (li + 1 < bw && state[cur + 1] === 0) { state[cur + 1] = 1; queue[tail++] = cur + 1; }
    if (lj > 0 && state[cur - bw] === 0) { state[cur - bw] = 1; queue[tail++] = cur - bw; }
    if (lj + 1 < bh && state[cur + bw] === 0) { state[cur + bw] = 1; queue[tail++] = cur + bw; }
  }

  const maxCells = minArea / (cell * cell);
  let filled = 0;
  for (let cur = 0; cur < total; cur++) {
    if (state[cur] !== 0) continue;
    head = 0;
    tail = 0;
    state[cur] = 3;
    queue[tail++] = cur;
    while (head < tail) {
      const k = queue[head++];
      const li = k % bw;
      const lj = (k - li) / bw;
      if (li > 0 && state[k - 1] === 0) { state[k - 1] = 3; queue[tail++] = k - 1; }
      if (li + 1 < bw && state[k + 1] === 0) { state[k + 1] = 3; queue[tail++] = k + 1; }
      if (lj > 0 && state[k - bw] === 0) { state[k - bw] = 3; queue[tail++] = k - bw; }
      if (lj + 1 < bh && state[k + bw] === 0) { state[k + bw] = 3; queue[tail++] = k + bw; }
    }
    if (tail < maxCells) {
      filled++;
      for (let m = 0; m < tail; m++) {
        const k = queue[m];
        const li = k % bw;
        const lj = (k - li) / bw;
        field[(minJ + lj) * n + (minI + li)] = -0.5;
      }
    }
  }
  return filled;
}

/**
 * Marching squares with linear interpolation and exact canonical edge IDs. Every contour is
 * closed and directed so the inside (`field < 0`) lies on its left `(tz, -tx)`.
 * @param {Float32Array} field @param {number} n @param {number} cell @param {number} half
 * @returns {[number, number][][]}
 */
export function marchingSquares(field, n, cell, half) {
  /** @type {Map<number, number>} */
  const nextEdge = new Map();
  /** @type {Map<number, [number, number]>} */
  const edgePt = new Map();

  const interp = (v0, v1) => {
    const den = v0 - v1;
    const t = Math.abs(den) > 1e-12 ? v0 / den : 0.5;
    return t < 0.001 ? 0.001 : t > 0.999 ? 0.999 : t;
  };
  const hEdge = (i, j) => {
    const id = (j * n + i) * 2;
    if (!edgePt.has(id)) {
      const k = j * n + i;
      edgePt.set(id, [-half + (i + interp(field[k], field[k + 1])) * cell, -half + j * cell]);
    }
    return id;
  };
  const vEdge = (i, j) => {
    const id = (j * n + i) * 2 + 1;
    if (!edgePt.has(id)) {
      const k = j * n + i;
      edgePt.set(id, [-half + i * cell, -half + (j + interp(field[k], field[k + n])) * cell]);
    }
    return id;
  };

  for (let j = 0; j < n - 1; j++) {
    const row0 = j * n;
    const row1 = row0 + n;
    for (let i = 0; i < n - 1; i++) {
      const a = field[row0 + i];
      const b = field[row0 + i + 1];
      const c = field[row1 + i + 1];
      const d = field[row1 + i];
      const mask = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (mask === 0 || mask === 15) continue;
      const N = (a < 0) !== (b < 0) ? hEdge(i, j) : 0;
      const E = (b < 0) !== (c < 0) ? vEdge(i + 1, j) : 0;
      const S = (c < 0) !== (d < 0) ? hEdge(i, j + 1) : 0;
      const W = (a < 0) !== (d < 0) ? vEdge(i, j) : 0;
      switch (mask) {
        case 1: nextEdge.set(W, N); break;
        case 2: nextEdge.set(N, E); break;
        case 3: nextEdge.set(W, E); break;
        case 4: nextEdge.set(E, S); break;
        case 5:
          if ((a + b + c + d) * 0.25 < 0) {
            nextEdge.set(W, S);
            nextEdge.set(E, N);
          } else {
            nextEdge.set(W, N);
            nextEdge.set(E, S);
          }
          break;
        case 6: nextEdge.set(N, S); break;
        case 7: nextEdge.set(W, S); break;
        case 8: nextEdge.set(S, W); break;
        case 9: nextEdge.set(S, N); break;
        case 10:
          if ((a + b + c + d) * 0.25 < 0) {
            nextEdge.set(N, W);
            nextEdge.set(S, E);
          } else {
            nextEdge.set(N, E);
            nextEdge.set(S, W);
          }
          break;
        case 11: nextEdge.set(S, E); break;
        case 12: nextEdge.set(E, W); break;
        case 13: nextEdge.set(E, N); break;
        case 14: nextEdge.set(N, W); break;
      }
    }
  }

  /** @type {[number, number][][]} */
  const loops = [];
  /** @type {Set<number>} */
  const seen = new Set();
  for (const start of nextEdge.keys()) {
    if (seen.has(start)) continue;
    /** @type {[number, number][]} */
    const pts = [];
    let cur = start;
    while (!seen.has(cur)) {
      seen.add(cur);
      const pt = edgePt.get(cur);
      if (pt) pts.push([pt[0], pt[1]]);
      const nxt = nextEdge.get(cur);
      if (nxt === undefined) break;
      cur = nxt;
      if (cur === start) break;
    }
    if (pts.length >= 3) loops.push(pts);
  }
  return loops;
}

/**
 * One pass of closed Chaikin smoothing.
 * @param {[number, number][]} loop
 * @returns {[number, number][]}
 */
export function chaikinClosed(loop) {
  const m = loop.length;
  if (m < 3) return loop;
  /** @type {[number, number][]} */
  const out = new Array(m * 2);
  for (let i = 0; i < m; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % m];
    out[i * 2] = [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25];
    out[i * 2 + 1] = [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75];
  }
  return out;
}

/**
 * Walks a closed polyline in steps of at most `maxStep` meters while never cutting any
 * intermediate vertex off the chord by more than `maxCut` meters. Returns vertices sharing
 * exact endpoints around the closed loop (closing edge connects last back to first).
 * @param {[number, number][]} loop @param {number} [maxStep] @param {number} [maxCut]
 * @returns {[number, number][]}
 */
export function resampleClosed(loop, maxStep = MAX_STEP, maxCut = MAX_CUT) {
  const m = loop.length;
  if (m < 3) return [];
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const total = cum[m];
  if (total < 1) return [];
  /** @param {number} s @returns {[number, number]} */
  const sampleAt = (s) => {
    if (s >= total) return [loop[0][0], loop[0][1]];
    let lo = 0;
    let hi = m;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const segLen = cum[lo + 1] - cum[lo];
    const t = segLen > 1e-9 ? (s - cum[lo]) / segLen : 0;
    const a = loop[lo];
    const b = loop[(lo + 1) % m];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  let nextIdx = 1;
  /** @param {number} s0 @param {number} s1 @param {[number, number]} p0 @param {[number, number]} p1 */
  const maxDev = (s0, s1, p0, p1) => {
    let worst = 0;
    for (let i = nextIdx; i < m; i++) {
      if (cum[i] <= s0) continue;
      if (cum[i] >= s1) break;
      const d = pointSegDist(loop[i][0], loop[i][1], p0[0], p0[1], p1[0], p1[1]);
      if (d > worst) worst = d;
    }
    return worst;
  };
  /** @type {[number, number][]} */
  const out = [[loop[0][0], loop[0][1]]];
  let s = 0;
  while (s < total - 1e-6) {
    const cur = out[out.length - 1];
    const hiS = Math.min(total, s + maxStep);
    const pHi = sampleAt(hiS);
    if (maxDev(s, hiS, cur, pHi) <= maxCut) {
      if (hiS >= total - 1e-6) break;
      out.push(pHi);
      s = hiS;
    } else {
      let bestS = cum[nextIdx] > s + 1e-6 && cum[nextIdx] <= hiS ? cum[nextIdx] : Math.min(hiS, s + 0.25);
      let bestP = cum[nextIdx] > s + 1e-6 && cum[nextIdx] <= hiS ? /** @type {[number, number]} */ ([loop[nextIdx][0], loop[nextIdx][1]]) : sampleAt(bestS);
      for (let i = nextIdx + 1; i < m && cum[i] <= hiS; i++) {
        const pi = loop[i];
        if (maxDev(s, cum[i], cur, pi) <= maxCut) {
          bestS = cum[i];
          bestP = [pi[0], pi[1]];
        } else {
          break;
        }
      }
      if (bestS >= total - 1e-6) break;
      out.push(bestP);
      s = bestS;
    }
    while (nextIdx < m && cum[nextIdx] <= s + 1e-6) nextIdx++;
  }
  return out.length >= 3 ? out : [];
}

/**
 * Ensures every fence kind on a contiguous chain runs at least `minLen` meters before changing.
 * Shorter spans merge into the longer neighboring span (or the whole chain's dominant kind if
 * the chain itself is shorter than `minLen`).
 * @param {{ kind: FenceKind, len: number }[]} chain
 * @param {boolean} closed
 * @param {number} [minLen]
 */
export function enforceMinKindRun(chain, closed, minLen = MIN_KIND_RUN) {
  const n = chain.length;
  if (n <= 1) return;
  let totalLen = 0;
  /** @type {Record<string, number>} */
  const totals = {};
  for (const s of chain) {
    totalLen += s.len;
    totals[s.kind] = (totals[s.kind] || 0) + s.len;
  }
  if (totalLen < minLen) {
    let best = chain[0].kind;
    let bestLen = -1;
    for (const [k, l] of Object.entries(totals)) {
      if (l > bestLen) { bestLen = l; best = /** @type {FenceKind} */ (k); }
    }
    for (const s of chain) s.kind = best;
    return;
  }
  /** @returns {{ kind: FenceKind, start: number, count: number, len: number }[]} */
  const buildSpans = () => {
    /** @type {{ kind: FenceKind, start: number, count: number, len: number }[]} */
    const spans = [];
    for (let i = 0; i < n; i++) {
      const s = chain[i];
      const last = spans[spans.length - 1];
      if (last && last.kind === s.kind) {
        last.count++;
        last.len += s.len;
      } else {
        spans.push({ kind: s.kind, start: i, count: 1, len: s.len });
      }
    }
    if (closed && spans.length > 1 && spans[0].kind === spans[spans.length - 1].kind) {
      const tail = spans.pop();
      spans[0].len += tail.len;
      spans[0].count += tail.count;
      spans[0].start = tail.start;
    }
    return spans;
  };
  const paint = (span, kind) => {
    for (let k = 0; k < span.count; k++) chain[(span.start + k) % n].kind = kind;
  };
  for (let guard = 0; guard < n; guard++) {
    const spans = buildSpans();
    if (spans.length <= 1) break;
    let worst = -1;
    let worstLen = minLen;
    for (let i = 0; i < spans.length; i++) {
      if (spans[i].len < worstLen) {
        worstLen = spans[i].len;
        worst = i;
      }
    }
    if (worst < 0) break;
    const sp = spans[worst];
    const hasL = closed || worst > 0;
    const hasR = closed || worst < spans.length - 1;
    const L = hasL ? spans[(worst - 1 + spans.length) % spans.length] : null;
    const R = hasR ? spans[(worst + 1) % spans.length] : null;
    const target = L && R ? (L.kind === R.kind ? L.kind : (L.len >= R.len ? L.kind : R.kind)) : (L ? L.kind : R.kind);
    paint(sp, target);
  }
}

/**
 * Spatial index of every road's samples for fast clearance checks and nearest-road classification.
 * @param {Road[]} roads
 */
function buildRoadIndex(roads) {
  const CELL = 24;
  /** @type {Map<number, number[]>} */
  const cells = new Map();
  const key = (cx, cz) => cx * 50021 + cz;
  roads.forEach((road, ri) => {
    const p = road.path;
    for (let i = 0; i < p.n; i += 2) {
      const k = key(Math.floor(p.x[i] / CELL), Math.floor(p.z[i] / CELL));
      let list = cells.get(k);
      if (!list) cells.set(k, (list = []));
      list.push(ri, i);
    }
    if ((p.n - 1) % 2 !== 0) {
      const i = p.n - 1;
      const k = key(Math.floor(p.x[i] / CELL), Math.floor(p.z[i] / CELL));
      let list = cells.get(k);
      if (!list) cells.set(k, (list = []));
      list.push(ri, i);
    }
  });
  const best = new Float64Array(roads.length).fill(Infinity);
  const bestI = new Int32Array(roads.length);
  const touched = new Int32Array(roads.length);
  const tmp = { s: 0, d: 0, x: 0, z: 0, i: 0 };

  /**
   * Collects every road within `reach` of `(x, z)` with its exact nearest centerline hit.
   * @param {number} x @param {number} z @param {number} reach
   */
  const near = (x, z, reach) => {
    const rc = Math.ceil(reach / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let nt = 0;
    for (let dz = -rc; dz <= rc; dz++) {
      for (let dx = -rc; dx <= rc; dx++) {
        const list = cells.get(key(cx + dx, cz + dz));
        if (!list) continue;
        for (let m = 0; m < list.length; m += 2) {
          const ri = list[m];
          const si = list[m + 1];
          const p = roads[ri].path;
          const ex = p.x[si] - x;
          const ez = p.z[si] - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < best[ri]) {
            if (best[ri] === Infinity) touched[nt++] = ri;
            best[ri] = d2;
            bestI[ri] = si;
          }
        }
      }
    }
    /** @type {{ road: Road, dist: number, s: number, px: number, pz: number, edge: number }[]} */
    const out = [];
    for (let t = 0; t < nt; t++) {
      const ri = touched[t];
      const bi = bestI[ri];
      best[ri] = Infinity;
      const road = roads[ri];
      const h = road.path.refine(bi, x, z, tmp);
      if (road.bores.length && road.boreAt(h.s)) continue;
      const dist = Math.hypot(x - h.x, z - h.z);
      const edge = dist - road.hwAt(h.s);
      if (dist <= reach + road.hw + road.walk + 6) {
        out.push({ road, dist, s: h.s, px: h.x, pz: h.z, edge });
      }
    }
    return out;
  };
  return { near };
}

/** Meters past each end of a breaker's lot or a lay-by over which the fence comes back to the road: a car leaves the lot at speed, not at a corner. */
const LOT_TAPER = 40;

/** Whether a lot narrows to the road at both ends: a breaker's, a lay-by, a roadside pit, and any landmark lot on the expressway. @param {import('./ground.js').Pad & { lot?: import('./layout.js').Lot }} pad */
const tapers = (pad) => !!pad.breaker || !!pad.layby || (!!pad.station?.serviceArea && pad.road.def.cls === 'expressway') || (!!pad.lot && (!!pad.lot.slope || pad.road.def.cls === 'expressway'));

/** Signed distance to a lot, taper included. @param {import('./ground.js').Pad} pad @param {number} x @param {number} z */
function lotDistance(pad, x, z) {
  if (!tapers(pad)) return padDistance(pad, x, z);
  const dx = x - pad.cx;
  const dz = z - pad.cz;
  const u = Math.abs(dx * pad.ux + dz * pad.uz);
  const v = dx * pad.vx + dz * pad.vz;
  const depth = pad.hd * 2 * Math.min(1, 1 - (u - pad.hw) / LOT_TAPER);
  return Math.min(padDistance(pad, x, z), Math.max(u - pad.hw - LOT_TAPER, -pad.hd - v, v + pad.hd - depth));
}

/** A strip of land between two roads narrower than this is not worth a fence on both sides (m). */
const NARROW = 2.4;

/**
 * Cuts the pointed ends off the fenced strips of land between two roads: the fence ran to the very tip and back beside itself.
 * @param {[number, number][]} loop @returns {[number, number][]}
 */
function cutTips(loop) {
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < loop.length && loop.length > 8; i++) {
      const p = loop[i];
      for (let k = Math.min(40, Math.floor(loop.length / 2)); k > 2; k--) {
        const q = loop[(i + k) % loop.length];
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) > NARROW) continue;
        const gone = new Set(Array.from({ length: k - 1 }, (_, n) => (i + 1 + n) % loop.length));
        loop = loop.filter((_, n) => !gone.has(n));
        again = true;
        break;
      }
      if (again) break;
    }
  }
  return loop;
}

/** Signed distance from `(x, z)` to a polygon edge, negative inside. @param {number[][]} poly @param {number} x @param {number} z */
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

/**
 * Builds the `field` signed distance grid around roads, ends, lots/pads, paved/concrete ground,
 * and yards.
 * @param {Ground} ground @param {Yard[]} yards @param {import('./scatter.js').Building[]} [lots] open lots: one that the line would cut in two is taken in whole
 */
function buildAreaField(ground, yards, lots = []) {
  const half = layout.WORLD_HALF;
  const cell = FENCE_CELL;
  const n = Math.round((half * 2) / cell) + 1;
  const field = new Float32Array(n * n);
  field.fill(FIELD_FAR);

  const stampCircle = (cx, cz, reach) => {
    const outer = reach + STAMP_PAD;
    const outer2 = outer * outer;
    const i0 = Math.max(0, Math.floor((cx - outer + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((cx + outer + half) / cell));
    const j0 = Math.max(0, Math.floor((cz - outer + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((cz + outer + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const dz = -half + j * cell - cz;
      const dz2 = dz * dz;
      if (dz2 > outer2) continue;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const dx = -half + i * cell - cx;
        const d2 = dx * dx + dz2;
        if (d2 > outer2) continue;
        const idx = row + i;
        const lim = field[idx] + reach;
        if (lim > 0 && d2 < lim * lim) field[idx] = Math.sqrt(d2) - reach;
      }
    }
  };

  for (const road of ground.roads.roads) {
    const cls = road.def.cls;
    const margin = (cls === 'expressway' || cls === 'ramp')
      ? FENCE_MARGINS.expressway
      : road.surface === 'gravel'
        ? FENCE_MARGINS.gravel
        : FENCE_MARGINS.road;
    const p = road.path;
    const step = p.step <= 2.1 ? 1 : 0;
    if (step) {
      for (let i = 0; i < p.n; i++) {
        if (road.bores.length && road.boreAt(i * p.step)) continue;
        stampCircle(p.x[i], p.z[i], road.hwAt(i * p.step) + road.walk + margin);
      }
    } else {
      for (let s = 0; s <= p.length; s += 2) {
        const at = Math.min(s, p.length);
        if (road.bores.length && road.boreAt(at)) continue;
        const q = p.sample(at);
        stampCircle(q.x, q.z, road.hwAt(at) + road.walk + margin);
      }
    }
  }

  for (const pad of ground.flats) {
    const r = Math.hypot(pad.hw + (tapers(pad) ? LOT_TAPER : 0), pad.hd) + FENCE_MARGINS.pad + STAMP_PAD;
    const i0 = Math.max(0, Math.floor((pad.cx - r + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((pad.cx + r + half) / cell));
    const j0 = Math.max(0, Math.floor((pad.cz - r + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((pad.cz + r + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const wz = -half + j * cell;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const wx = -half + i * cell;
        const d = lotDistance(pad, wx, wz) - FENCE_MARGINS.pad;
        if (d < field[row + i]) field[row + i] = d;
      }
    }
  }

  for (const q of ground.quays || []) {
    const r = Math.hypot(q.len, q.depth) / 2 + FENCE_MARGINS.pad + STAMP_PAD;
    const cx = q.x0 + q.ux * (q.len / 2) + q.vx * (q.depth / 2);
    const cz = q.z0 + q.uz * (q.len / 2) + q.vz * (q.depth / 2);
    const i0 = Math.max(0, Math.floor((cx - r + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((cx + r + half) / cell));
    const j0 = Math.max(0, Math.floor((cz - r + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((cz + r + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const wz = -half + j * cell;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const wx = -half + i * cell;
        const d = quayDistance(q, wx, wz) - FENCE_MARGINS.pad;
        if (d < field[row + i]) field[row + i] = d;
      }
    }
  }

  for (const y of yards) {
    const r = Math.max(y.a, y.b) + STAMP_PAD;
    const c = Math.cos(y.yaw);
    const s = Math.sin(y.yaw);
    const i0 = Math.max(0, Math.floor((y.x - r + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((y.x + r + half) / cell));
    const j0 = Math.max(0, Math.floor((y.z - r + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((y.z + r + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const dz = -half + j * cell - y.z;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const dx = -half + i * cell - y.x;
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        const d = ellipseDist(lx, lz, y.a, y.b);
        if (d < field[row + i]) field[row + i] = d;
      }
    }
  }

  // A lake's beach is open to drive on; the fence round it goes down into the water at both ends.
  for (const lake of LAYOUT.LAKES || []) for (const [x, z, r] of lake.beach?.open || []) stampCircle(x, z, r);

  const hf = ground.hf;
  const hfHalf = hf.cell * 0.5;
  const marginC = FENCE_MARGINS.concrete;
  const reachC = hfHalf + marginC + STAMP_PAD;
  const stampSquare = (vx, vz) => {
    const i0 = Math.max(0, Math.floor((vx - reachC + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((vx + reachC + half) / cell));
    const j0 = Math.max(0, Math.floor((vz - reachC + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((vz + reachC + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const dz = Math.max(0, Math.abs(-half + j * cell - vz) - hfHalf);
      const dz2 = dz * dz;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const dx = Math.max(0, Math.abs(-half + i * cell - vx) - hfHalf);
        const d2 = dx * dx + dz2;
        const idx = row + i;
        const lim = field[idx] + marginC;
        if (lim > 0 && d2 < lim * lim) field[idx] = Math.sqrt(d2) - marginC;
      }
    }
  };
  for (let gj = 0; gj < hf.n; gj++) {
    for (let gi = 0; gi < hf.n; gi++) {
      const k = gj * hf.n + gi;
      if (ground.surface[k] === TERRAIN.paved || ground.town[k]) stampSquare(hf.vx(gi), hf.vz(gj));
    }
  }

  for (const fall of ground.waters?.falls || []) {
    if (!fall.sightWedge?.length) continue;
    const xs = fall.sightWedge.map((p) => p[0]);
    const zs = fall.sightWedge.map((p) => p[1]);
    const pad = 6;
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - pad + half) / cell));
    const i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + pad + half) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - pad + half) / cell));
    const j1 = Math.min(n - 1, Math.ceil((Math.max(...zs) + pad + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const wz = -half + j * cell;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const wx = -half + i * cell;
        const d = polySignedDist(fall.sightWedge, wx, wz) - 2.0;
        if (d < field[row + i]) field[row + i] = d;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    if (field[i] < 0.5) field[i] = 0.5;
    const bot = (n - 1) * n + i;
    if (field[bot] < 0.5) field[bot] = 0.5;
    const left = i * n;
    if (field[left] < 0.5) field[left] = 0.5;
    const right = left + n - 1;
    if (field[right] < 0.5) field[right] = 0.5;
  }

  for (const b of lots) {
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const r = Math.hypot(b.w, b.d) / 2 + 1 + STAMP_PAD;
    /** @type {[number, number][]} */
    const cells = [];
    let [inside, outside] = [0, 0];
    for (let k = 0; k < 25; k++) {
      const [u, v] = [(b.w / 2 - 0.8) * ((k % 5) / 2 - 1), (b.d / 2 - 0.8) * (Math.floor(k / 5) / 2 - 1)];
      const [fx, fz] = [(b.x + u * c + v * s + half) / cell, (b.z - u * s + v * c + half) / cell];
      const [i, j] = [Math.floor(fx), Math.floor(fz)];
      if (i < 0 || j < 0 || i > n - 2 || j > n - 2) continue;
      const row = (/** @type {number} */ at) => field[at] + (field[at + 1] - field[at]) * (fx - i);
      if (row(j * n + i) + (row((j + 1) * n + i) - row(j * n + i)) * (fz - j) < 0) inside++;
      else outside++;
    }
    for (let j = Math.max(0, Math.floor((b.z - r + half) / cell)); j <= Math.min(n - 1, Math.ceil((b.z + r + half) / cell)); j++) {
      for (let i = Math.max(0, Math.floor((b.x - r + half) / cell)); i <= Math.min(n - 1, Math.ceil((b.x + r + half) / cell)); i++) {
        const [dx, dz] = [-half + i * cell - b.x, -half + j * cell - b.z];
        const [du, dv] = [Math.abs(dx * c - dz * s) - b.w / 2, Math.abs(dx * s + dz * c) - b.d / 2];
        const d = Math.max(du, dv);
        cells.push([j * n + i, (d > 0 ? Math.hypot(Math.max(0, du), Math.max(0, dv)) : d) - 1]);
      }
    }
    if (inside && outside) for (const [at, d] of cells) field[at] = Math.min(field[at], d);
  }

  return { field, n, cell, half };
}

/**
 * Spatial grid of solid boxes (buildings and lot walls) used to omit steps that lie wholly inside
 * a solid box at fence height.
 * @param {Box[]} solidBoxes
 */
function buildSolidIndex(solidBoxes) {
  const CELL = 32;
  /** @type {Map<number, Box[]>} */
  const cells = new Map();
  const key = (cx, cz) => cx * 50021 + cz;
  for (const b of solidBoxes) {
    const r = Math.hypot(b.hx, b.hz) + 1;
    const x0 = Math.floor((b.x - r) / CELL);
    const x1 = Math.floor((b.x + r) / CELL);
    const z0 = Math.floor((b.z - r) / CELL);
    const z1 = Math.floor((b.z + r) / CELL);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = key(cx, cz);
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(b);
      }
    }
  }
  return (ax, az, bx, bz, yMid) => {
    const list = cells.get(key(Math.floor((ax + bx) * 0.5 / CELL), Math.floor((az + bz) * 0.5 / CELL)));
    if (!list) return false;
    for (const b of list) {
      if (b.y0 !== undefined && yMid < b.y0 - 0.1) continue;
      if (b.y1 !== undefined && yMid > b.y1 - 0.5) continue;
      if (pointInBox(ax, az, b) && pointInBox(bx, bz, b)) return true;
    }
    return false;
  };
}

/**
 * Precomputes bounding boxes of agricultural fields (`rice-plain`, `rice-terraces`, `tea-terraces`, `FIELDS`)
 * and hamlet circles so step classification stays fast.
 */
function makeClassifier(roadIndex) {
  const cityStyle = typeof LAYOUT.cityStyle === 'function' ? LAYOUT.cityStyle : () => null;
  const hamlets = /** @type {{ at: number[], r: number }[]} */ (LAYOUT.HAMLETS || []);
  const fieldBoxes = /** @type {{ id: string, at: number[], size: number[] }[]} */ (LAYOUT.LANDMARKS || [])
    .filter((l) => l.id === 'rice-plain' || l.id === 'rice-terraces' || l.id === 'tea-terraces')
    .concat(LAYOUT.FIELDS || [])
    .map((l) => ({ x0: l.at[0] - l.size[0] / 2 - 35, x1: l.at[0] + l.size[0] / 2 + 35, z0: l.at[1] - l.size[1] / 2 - 35, z1: l.at[1] + l.size[1] / 2 + 35 }));
  const zones = /** @type {import('./layout.js').Zone[]} */ (LAYOUT.ZONES || []);

  const nearCity = (x, z) => {
    if (cityStyle(x, z) !== null) return true;
    for (const [dx, dz] of [[14, 0], [-14, 0], [0, 14], [0, -14]]) {
      if (cityStyle(x + dx, z + dz) !== null) return true;
    }
    return false;
  };
  const inHamlet = (x, z) => hamlets.some((h) => Math.hypot(x - h.at[0], z - h.at[1]) < h.r + 15);
  const inField = (x, z) => fieldBoxes.some((f) => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1);
  const inZoneKind = (x, z, kind) => {
    for (const zone of zones) {
      if (zone.kind !== kind) continue;
      if (zone.rect && x >= zone.rect.x0 && x <= zone.rect.x1 && z >= zone.rect.z0 && z <= zone.rect.z1) return true;
      if (zone.circle && Math.hypot(x - zone.circle.x, z - zone.circle.z) <= zone.circle.r) return true;
    }
    return false;
  };

  /** @param {number} mx @param {number} mz @returns {FenceKind} */
  return (mx, mz) => {
    const list = roadIndex.near(mx, mz, 24);
    let nearest = null;
    let bestEdge = Infinity;
    for (const e of list) {
      const ed = e.dist - e.road.hwAt(e.s) - e.road.walk;
      if (ed < bestEdge) {
        bestEdge = ed;
        nearest = e;
      }
    }
    const r = nearest ? nearest.road : null;
    const cls = r ? r.def.cls : '';
    const own = r?.def.fence;
    if (r && (cls === 'expressway' || cls === 'ramp') && bestEdge < 20) return 'net';
    if ((r && cls === 'street' && bestEdge < 18) || inHamlet(mx, mz) || nearCity(mx, mz)) return 'wall';
    if ((r && r.surface === 'gravel' && bestEdge < 18) || inField(mx, mz)) return 'farm';
    if (own && bestEdge < 22) return own;
    if ((r && (cls === 'mountain' || cls === 'forest') && bestEdge < 22) || inZoneKind(mx, mz, 'forest') || inZoneKind(mx, mz, 'mountain')) return 'timber';
    return 'rail';
  };
}

/**
 * Pushes fence loop vertices outward until no vertex or step midpoint lies closer than
 * `LANE_CLEAR` to any road carriageway edge. Subdivides any step that grew past `MAX_STEP`.
 * @param {[number, number][][]} loops @param {ReturnType<typeof buildRoadIndex>} roadIndex
 */
function enforceLaneClearance(loops, roadIndex) {
  let pushed = 0;
  const pushPoint = (pt) => {
    let moved = false;
    const hits = roadIndex.near(pt[0], pt[1], LANE_CLEAR + 4);
    for (const h of hits) {
      if (h.edge >= LANE_CLEAR) continue;
      const need = LANE_CLEAR - h.edge + 0.02;
      const dx = pt[0] - h.px;
      const dz = pt[1] - h.pz;
      const d = Math.hypot(dx, dz);
      let nx, nz;
      if (d > 1e-4) {
        nx = dx / d;
        nz = dz / d;
      } else {
        const q = h.road.path.sample(h.s);
        nx = q.tz;
        nz = -q.tx;
      }
      pt[0] += nx * need;
      pt[1] += nz * need;
      moved = true;
    }
    return moved;
  };
  for (const loop of loops) {
    for (let pass = 0; pass < 4; pass++) {
      let any = false;
      for (let i = 0; i < loop.length; i++) {
        if (pushPoint(loop[i])) {
          any = true;
          pushed++;
        }
      }
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
        const hits = roadIndex.near(mid[0], mid[1], LANE_CLEAR + 4);
        for (const h of hits) {
          if (h.edge >= LANE_CLEAR) continue;
          const need = LANE_CLEAR - h.edge + 0.05;
          const dx = mid[0] - h.px;
          const dz = mid[1] - h.pz;
          const d = Math.hypot(dx, dz);
          const nx = d > 1e-4 ? dx / d : 0;
          const nz = d > 1e-4 ? dz / d : 1;
          a[0] += nx * need;
          a[1] += nz * need;
          b[0] += nx * need;
          b[1] += nz * need;
          any = true;
          pushed++;
        }
      }
      if (!any) break;
    }
  }
  let subdivided = 0;
  for (let li = 0; li < loops.length; li++) {
    const loop = loops[li];
    /** @type {[number, number][]} */
    const next = [];
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      next.push(a);
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > MAX_STEP) {
        const parts = Math.ceil(d / MAX_STEP);
        for (let k = 1; k < parts; k++) {
          const t = k / parts;
          next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          subdivided++;
        }
      }
    }
    loops[li] = next;
  }
  return { pushed, subdivided };
}

/** Whether a step of fence would stand across a tunnel's mouth. All others stay, up to the headwall, or one drives round it and off into the country. On the mountain over it the fence runs on. @param {import('./ground.js').Portal[]} portals @param {number} x @param {number} z @param {number} y */
const inMouth = (portals, x, z, y) => portals.some((p) => {
  const [dx, dz, fx, fz] = [x - p.x, z - p.z, Math.sin(p.yaw), Math.cos(p.yaw)];
  return y < p.h + BORE.roof && Math.abs(dx * fx + dz * fz) < 14 && Math.abs(dx * fz - dz * fx) < p.hw + BORE.wall + 0.5;
});

/**
 * Expands every `net` span crossing a river outward along `chain` until it reaches at least
 * `minLen` meters so `enforceMinKindRun` keeps river nets intact without leaving short runs.
 * @param {FenceStep[]} chain @param {boolean} closed @param {number} minLen
 */
function padRiverNet(chain, closed, minLen) {
  const n = chain.length;
  if (!n || !chain.some((s) => s.overRiver)) return;
  let total = 0;
  for (const s of chain) total += s.len;
  if (total < minLen) {
    for (const s of chain) s.kind = 'net';
    return;
  }
  const visited = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!chain[i].overRiver || visited[i]) continue;
    let start = i;
    let end = i;
    let len = chain[i].len;
    let count = 1;
    visited[i] = 1;
    while (count < n) {
      const prev = (start - 1 + n) % n;
      if ((!closed && start === 0) || !chain[prev].overRiver || visited[prev]) break;
      start = prev;
      visited[prev] = 1;
      len += chain[prev].len;
      count++;
    }
    while (count < n) {
      const next = (end + 1) % n;
      if ((!closed && end === n - 1) || !chain[next].overRiver || visited[next]) break;
      end = next;
      visited[next] = 1;
      len += chain[next].len;
      count++;
    }
    let flip = false;
    while (len < minLen && count < n) {
      const canL = closed || start > 0;
      const canR = closed || end < n - 1;
      if (!canL && !canR) break;
      const takeL = canL && (!canR || flip);
      flip = !flip;
      if (takeL) {
        start = (start - 1 + n) % n;
        chain[start].kind = 'net';
        len += chain[start].len;
      } else {
        end = (end + 1) % n;
        chain[end].kind = 'net';
        len += chain[end].len;
      }
      count++;
    }
  }
}

/**
 * Generates perimeter fences, solid fence boxes and dirt yards for the world.
 * Returns empty lists when the active map is not fenced unless `opts.enabled` is true.
 * @param {Ground} ground
 * @param {Box[]} boxes
 * @param {{ enabled?: boolean, solidBoxes?: Box[], buildings?: Building[] }} [opts]
 * @returns {FenceResult}
 */
export function placeFences(ground, boxes, opts = {}) {
  const enabled = opts.enabled ?? isFenced();
  if (!enabled) {
    return {
      steps: [],
      yards: [],
      stats: { steps: 0, ms: 0, holesFilled: 0, droppedSea: 0, droppedSolid: 0, pushed: 0, subdivided: 0 },
    };
  }
  const t0 = performance.now();
  const yards = placeYards(ground, opts.buildings || []);
  const { field, n, cell, half } = buildAreaField(ground, yards, (opts.buildings || []).filter((/** @type {{ kind: string }} */ b) => NO_DOOR.has(b.kind)));
  const holesFilled = fillSmallHoles(field, n, cell, MIN_HOLE_AREA);
  const rawLoops = marchingSquares(field, n, cell, half);
  const loops = rawLoops
    .map((l) => cutTips(resampleClosed(chaikinClosed(l), MAX_STEP, MAX_CUT)))
    .filter((l) => l.length >= 6);

  const roadIndex = buildRoadIndex(ground.roads.roads);
  const { pushed, subdivided } = enforceLaneClearance(loops, roadIndex);
  const solidTest = buildSolidIndex(
    opts.solidBoxes ?? boxes.filter((b) => b.hx >= 0.4 && b.hz >= 0.4),
  );
  const classify = makeClassifier(roadIndex);
  const water = layout.WATER_LEVEL ?? 0;
  const hf = ground.hf;

  const fenceBoxStart = boxes.length;
  /** @type {FenceStep[]} */
  const steps = [];
  let droppedSea = 0;
  let droppedSolid = 0;
  let chainId = 0;

  for (const loop of loops) {
    const m = loop.length;
    const ys = new Float32Array(m);
    const nx = new Float32Array(m);
    const nz = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      ys[i] = hf.at(loop[i][0], loop[i][1]);
      const p = loop[(i - 1 + m) % m];
      const c = loop[i];
      const q = loop[(i + 1) % m];
      const t0x = c[0] - p[0];
      const t0z = c[1] - p[1];
      const l0 = Math.hypot(t0x, t0z) || 1;
      const t1x = q[0] - c[0];
      const t1z = q[1] - c[1];
      const l1 = Math.hypot(t1x, t1z) || 1;
      const ax = t0z / l0 + t1z / l1;
      const az = -t0x / l0 - t1x / l1;
      const al = Math.hypot(ax, az) || 1;
      nx[i] = ax / al;
      nz[i] = az / al;
    }

    /** @type {(FenceStep | null)[]} */
    const raw = new Array(m);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const [ax, az] = loop[i];
      const [bx, bz] = loop[j];
      const ay = ys[i];
      const by = ys[j];
      const yMid = (ay + by) * 0.5;
      const midX = (ax + bx) * 0.5;
      const midZ = (az + bz) * 0.5;
      const wMid = ground.waters ? ground.waters.levelAt(midX, midZ) : -Infinity;
      const wA = ground.waters ? ground.waters.levelAt(ax, az) : -Infinity;
      const wB = ground.waters ? ground.waters.levelAt(bx, bz) : -Infinity;
      const overRiver = wMid > -Infinity && (wMid > Math.min(ay, by) - 0.1 || wA > ay - 0.1 || wB > by - 0.1);
      const inLake = !!ground.waters?.deepInLake(ax, az, ay) && ground.waters.deepInLake(bx, bz, by);
      if (inLake || (!overRiver && ay < water - SEA_DROP && by < water - SEA_DROP)) {
        droppedSea++;
        raw[i] = null;
        continue;
      }
      if (inMouth(ground.portals, midX, midZ, yMid) || solidTest(ax, az, bx, bz, yMid)) {
        droppedSolid++;
        raw[i] = null;
        continue;
      }
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) {
        raw[i] = null;
        continue;
      }
      const stepAy = overRiver ? Math.max(ay, wA > -Infinity ? wA : wMid) : ay;
      const stepBy = overRiver ? Math.max(by, wB > -Infinity ? wB : wMid) : by;
      const footA = overRiver && stepAy > ay ? ay : undefined;
      const footB = overRiver && stepBy > by ? by : undefined;
      raw[i] = {
        ax, ay: stepAy, az, bx, by: stepBy, bz,
        inx: dz / len, inz: -dx / len,
        nxA: nx[i], nzA: nz[i], nxB: nx[j], nzB: nz[j],
        len,
        kind: overRiver ? 'net' : classify(midX, midZ),
        postA: true, postB: false,
        thickA: false, thickB: false,
        leanA: 0, leanB: 0,
        reflectorA: false, reflectorB: false,
        chainId: 0,
        ...(overRiver ? { overRiver: true } : {}),
        ...(footA !== undefined ? { footA } : {}),
        ...(footB !== undefined ? { footB } : {}),
      };
    }

    const firstNull = raw.indexOf(null);
    /** @type {{ chain: FenceStep[], closed: boolean }[]} */
    const chains = [];
    if (firstNull < 0) {
      const chain = /** @type {FenceStep[]} */ (raw.filter(Boolean));
      if (chain.length) chains.push({ chain, closed: true });
    } else {
      /** @type {FenceStep[]} */
      let cur = [];
      for (let k = 1; k <= m; k++) {
        const s = raw[(firstNull + k) % m];
        if (s) cur.push(s);
        else if (cur.length) {
          chains.push({ chain: cur, closed: false });
          cur = [];
        }
      }
      if (cur.length) chains.push({ chain: cur, closed: false });
    }

    for (const { chain, closed } of chains) {
      padRiverNet(chain, closed, MIN_KIND_RUN);
      enforceMinKindRun(chain, closed, MIN_KIND_RUN);
      const id = chainId++;
      for (let k = 0; k < chain.length; k++) {
        const st = chain[k];
        st.chainId = id;
        const prev = k > 0 ? chain[k - 1] : (closed ? chain[chain.length - 1] : null);
        st.thickA = !!prev && prev.kind !== st.kind;
        st.postB = !closed && k === chain.length - 1;
        st.reflectorA = st.kind === 'rail' && k % 4 === 0;
        st.reflectorB = st.kind === 'rail' && st.postB && (k + 1) % 4 === 0;
        if (st.kind === 'farm' && k % 8 === 0) {
          st.leanA = (coordHash(st.ax, st.az, 1) < 0.5 ? -1 : 1) * (0.06 + 0.08 * coordHash(st.ax, st.az, 2));
        }
        if (st.kind === 'farm' && st.postB && (k + 1) % 8 === 0) {
          st.leanB = (coordHash(st.bx, st.bz, 1) < 0.5 ? -1 : 1) * (0.06 + 0.08 * coordHash(st.bx, st.bz, 2));
        }
        const mx = (st.ax + st.bx) * 0.5;
        const mz = (st.az + st.bz) * 0.5;
        const dx = st.bx - st.ax;
        const dz = st.bz - st.az;
        const yLo = Math.min(st.ay, st.by, st.footA ?? st.ay, st.footB ?? st.by);
        const yHi = Math.max(st.ay, st.by);
        const yMid = (st.ay + st.by) * 0.5;
        boxes.push({
          x: mx,
          z: mz,
          hx: FENCE_THICK * 0.5,
          hz: st.len * 0.5,
          yaw: Math.atan2(dx, dz),
          y0: yLo - FENCE_DOWN,
          y1: yHi + FENCE_UP,
          sight: yMid + FENCE_HEIGHT[st.kind],
        });
        steps.push(st);
      }
    }
  }

  markGates(steps, boxes, fenceBoxStart, opts.buildings || []);
  // In a gorge the rock is what one sees: the boxes stay, the fence is not drawn.
  /** @type {Map<string, { x: number, z: number, y1: number }[]>} */
  const rock = new Map();
  for (const k of ground.waters?.gorge ?? []) {
    const key = `${Math.floor(k.x / 6)},${Math.floor(k.z / 6)}`;
    const cell = rock.get(key);
    if (cell) cell.push(k);
    else rock.set(key, [k]);
  }
  if (rock.size) {
    for (const st of steps) {
      if (st.overRiver) continue;
      const [x, z] = [(st.ax + st.bx) / 2, (st.az + st.bz) / 2];
      const [i, j] = [Math.floor(x / 6), Math.floor(z / 6)];
      for (let q = 0; q < 9 && !st.bare; q++) {
        st.bare = rock.get(`${i - 1 + (q % 3)},${j - 1 + Math.floor(q / 3)}`)?.some((k) => Math.hypot(k.x - x, k.z - z) < 2.4 && k.y1 > Math.max(st.ay, st.by) + 1);
      }
    }
  }

  return {
    steps,
    yards,
    stats: {
      steps: steps.length,
      ms: performance.now() - t0,
      holesFilled,
      droppedSea,
      droppedSolid,
      pushed,
      subdivided,
    },
  };
}

const NO_DOOR = new Set(['parking', 'garden', 'yard']);

/**
 * Marks every fence step in front of a building's door as `gate` (saving its neighbor look in
 * `gateOf` and lowering `sight` to the drawn height). Geometry and solid bounds stay unchanged.
 * @param {FenceStep[]} steps @param {Box[]} boxes @param {number} boxStart @param {Building[]} buildings
 */
function markGates(steps, boxes, boxStart, buildings) {
  if (!steps.length || !buildings.length) return;
  const CELL = 16;
  /** @type {Map<number, number[]>} */
  const grid = new Map();
  const key = (cx, cz) => cx * 50021 + cz;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const k = key(Math.floor((st.ax + st.bx) * 0.5 / CELL), Math.floor((st.az + st.bz) * 0.5 / CELL));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(i);
  }
  for (const b of buildings) {
    if (NO_DOOR.has(b.kind)) continue;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const fx = s;
    const fz = c;
    const rx = c;
    const rz = -s;
    const ffx = b.x + fx * (b.d * 0.5);
    const ffz = b.z + fz * (b.d * 0.5);
    const halfW = (b.kind === 'shop' || b.kind === 'konbini') ? b.w * 0.5 : 1.6;
    const reach = Math.hypot(halfW, 14) + 2;
    const cx0 = Math.floor((ffx + fx * 7 - reach) / CELL);
    const cx1 = Math.floor((ffx + fx * 7 + reach) / CELL);
    const cz0 = Math.floor((ffz + fz * 7 - reach) / CELL);
    const cz1 = Math.floor((ffz + fz * 7 + reach) / CELL);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = grid.get(key(cx, cz));
        if (!list) continue;
        for (const idx of list) {
          const st = steps[idx];
          if (st.kind === 'gate') continue;
          const mx = (st.ax + st.bx) * 0.5;
          const mz = (st.az + st.bz) * 0.5;
          const yMid = (st.ay + st.by) * 0.5;
          if (Math.abs(yMid - (b.y + 0.3)) > 5) continue;
          if (st.inx * fx + st.inz * fz <= 0.1) continue;
          const vx = mx - ffx;
          const vz = mz - ffz;
          const along = vx * fx + vz * fz;
          if (along < -0.5 || along > 14) continue;
          const ua = (st.ax - ffx) * rx + (st.az - ffz) * rz;
          const ub = (st.bx - ffx) * rx + (st.bz - ffz) * rz;
          if (Math.min(ua, ub) > halfW || Math.max(ua, ub) < -halfW) continue;
          st.gateOf = /** @type {BaseFenceKind} */ (st.kind);
          st.kind = 'gate';
          boxes[boxStart + idx].sight = yMid + FENCE_HEIGHT.gate;
        }
      }
    }
  }
}
