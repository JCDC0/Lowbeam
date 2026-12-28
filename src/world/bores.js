/**
 * Pure rules and geometry data for mountain road bores: cross section, fixture and lamp placement,
 * pool light budgeting, darkness and eye adaptation, visibility, lamp ticks, map splitting, and
 * triangle counts. No three.js and no DOM.
 */

import { BORE } from './roads.js';
import { WORLD_HALF } from './layout.js';
import { POOL_CELL, POOL_PER_CELL } from '../render/pool-grid.js';

/** @typedef {import('./roads.js').Road} Road */
/** @typedef {import('./roads.js').RoadNetwork} RoadNetwork */
/** @typedef {import('./roads.js').BoreSpan} BoreSpan */
/** @typedef {import('./ground.js').Ground} Ground */
/** @typedef {import('./scatter.js').BakeLight} BakeLight */
/** @typedef {[number, number]} V2 */
/** @typedef {[number, number, number]} V3 */

/** Arch and portal dimensions from P34-1 Part B. */
export const BORE_ARCH = {
  wallHeight: 2.2,
  curbWidth: 0.5,
  curbHeight: 0.25,
  pieces: 9,
  vaultPieces: 7,
  seamStep: 12,
  tileSize: 0.4,
  redLineY: 1.1,
  sootY: 1.6,
  ringThick: 0.6,
  ringOut: 0.4,
  headwallMargin: 14,
  headwallOver: 2,
  chamfer: 0.6,
  apronFront: 18,
  apronBack: 24,
  heightBarDist: 10,
  heightBarLow: 4.55,
  heightBarHigh: 4.95,
  lengthSignDist: 14,
};

/** Interior lamp, fixture, and fan spacing from P34-1 Part B. */
export const BORE_LIGHTS = {
  color: 0xffa040,
  rgb: /** @type {V3} */ ([2.8, 1.76, 0.7]),
  flareRgb: /** @type {V3} */ ([1.0, 0.627, 0.251]),
  redFlareRgb: /** @type {V3} */ ([1.0, 0.16, 0.12]),
  height: 4.9,
  every: 18,
  portalEvery: 9,
  portalLen: 40,
  range: 13,
  exitEvery: 90,
  phoneEvery: 180,
  fanEvery: 150,
  fanOffset: 2.0,
  fanY: 5.05,
  fanRadius: 0.48,
  fanLen: 2.8,
  lampGlowSize: 0.75,
  redGlowSize: 0.45,
};

/** Darkness, eye adaptation, and culling thresholds from P34-1 Part B. */
export const BORE_DARK = {
  minLight: 0.08,
  fadeDist: 40,
  drawDist: 350,
  expMax: 1.35,
  adaptIn: 1.2,
  adaptOut: 0.6,
};

/** Speed threshold (km/h) for the lamp passing tick. */
export const BORE_TICK_KMH = 100;

/**
 * Closed cross section of a bore in local `(d, y)` coordinates where `d` is left of centerline and
 * `y` is height above the road surface. The 9-piece arch stands on the two curbs at `y = 0.25`,
 * rises upright to `2.2 m`, and vaults in 7 chords to a flat crown at `BORE.roof` (`5.8 m`).
 * @param {number} hw half width of the carriageway
 */
export function boreArchProfile(hw) {
  const w = hw + BORE.wall;
  const cw = BORE_ARCH.curbWidth;
  const ch = BORE_ARCH.curbHeight;
  const wy = BORE_ARCH.wallHeight;
  // Scale the ellipse rise so the middle chord of the 7-piece vault sits flush at BORE.roof.
  const vaultRise = (BORE.roof - wy) / Math.sin((3 * Math.PI) / BORE_ARCH.vaultPieces);
  /** @type {V2[]} */
  const arch = [[ -w, ch ]];
  for (let k = 0; k <= BORE_ARCH.vaultPieces; k++) {
    const theta = Math.PI - (k / BORE_ARCH.vaultPieces) * Math.PI;
    const d = k === 0 ? -w : k === BORE_ARCH.vaultPieces ? w : w * Math.cos(theta);
    const y = k === 0 || k === BORE_ARCH.vaultPieces ? wy : Math.min(BORE.roof, wy + vaultRise * Math.sin(theta));
    arch.push([d, y]);
  }
  arch.push([w, ch]);
  /** @type {V2[]} */
  const rightCurb = [[-w + cw, 0], [-w + cw, ch], [-w, ch]];
  /** @type {V2[]} */
  const leftCurb = [[w, ch], [w - cw, ch], [w - cw, 0]];
  /** @type {V2[]} */
  const floor = [[w - cw, 0], [-w + cw, 0]];
  /** @type {V2[]} */
  const closed = [
    rightCurb[0],
    rightCurb[1],
    ...arch,
    leftCurb[1],
    leftCurb[2],
  ];
  const ringT = BORE_ARCH.ringThick;
  /** @type {V2[]} */
  const ringOuter = arch.map(([d, y], i) => {
    if (i === 0) return [-w - ringT, ch];
    if (i === arch.length - 1) return [w + ringT, ch];
    const prev = arch[i - 1];
    const next = arch[i + 1];
    let nx0 = prev[1] - y;
    let ny0 = d - prev[0];
    const l0 = Math.hypot(nx0, ny0) || 1;
    nx0 /= l0;
    ny0 /= l0;
    let nx1 = y - next[1];
    let ny1 = next[0] - d;
    const l1 = Math.hypot(nx1, ny1) || 1;
    nx1 /= l1;
    ny1 /= l1;
    let nx = nx0 + nx1;
    let ny = ny0 + ny1;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const dot = nx * nx0 + ny * ny0;
    const scale = dot > 0.3 ? ringT / dot : ringT;
    return [d + nx * scale, y + ny * scale];
  });
  return { w, arch, rightCurb, leftCurb, floor, closed, ringOuter };
}

/**
 * Lateral distance `|d|` from centerline to the inner face of the arch at height `y`, pulled
 * slightly inward so lamp fixtures never z-fight with the concrete lining.
 * @param {number} hw
 * @param {number} [y]
 * @param {number} [inset]
 */
export function boreLampOffset(hw, y = BORE_LIGHTS.height, inset = 0.08) {
  const { arch } = boreArchProfile(hw);
  const half = Math.floor(arch.length / 2);
  for (let i = 0; i < half - 1; i++) {
    const a = arch[i];
    const b = arch[i + 1];
    if (y >= a[1] && y <= b[1]) {
      const t = (y - a[1]) / Math.max(1e-6, b[1] - a[1]);
      return Math.max(0.5, -(a[0] + (b[0] - a[0]) * t) - inset);
    }
  }
  return Math.max(0.5, hw + BORE.wall - inset);
}

/**
 * Arc-length positions for sodium lamp pairs inside `[from, to]`: every 9 m within 40 m of each
 * portal, and at most every 18 m evenly across the middle stretch.
 * @param {number} from
 * @param {number} to
 * @returns {number[]}
 */
export function boreLampStations(from, to) {
  const len = to - from;
  if (len <= 0) return [];
  const pad = Math.min(4, len * 0.25);
  const pLen = BORE_LIGHTS.portalLen;
  const pStep = BORE_LIGHTS.portalEvery;
  const mStep = BORE_LIGHTS.every;
  if (len <= pLen * 2) {
    const out = [];
    for (let s = from + pad; s <= to - pad + 1e-6; s += pStep) out.push(s);
    if (!out.length) out.push((from + to) * 0.5);
    return out;
  }
  /** @type {number[]} */
  const left = [];
  for (let s = from + pad; s <= from + pLen + 1e-6; s += pStep) left.push(s);
  /** @type {number[]} */
  const right = [];
  for (let s = to - pad; s >= to - pLen - 1e-6; s -= pStep) right.push(s);
  right.reverse();
  const a = left[left.length - 1];
  const b = right[0];
  const midSpan = b - a;
  const count = Math.ceil(midSpan / mStep);
  /** @type {number[]} */
  const mid = [];
  for (let k = 1; k < count; k++) mid.push(a + (midSpan * k) / count);
  return [...left, ...mid, ...right];
}

/**
 * Arc-length positions for emergency exit signs (every 90 m on left), emergency phone niches
 * (every 180 m alternating sides), and jet fan pairs (every 150 m under the roof).
 * @param {number} from
 * @param {number} to
 */
export function boreFixtureStations(from, to) {
  const len = to - from;
  /** @type {number[]} */
  const exits = [];
  if (len >= BORE_LIGHTS.exitEvery) {
    for (let s = from + 45; s <= to - 20; s += BORE_LIGHTS.exitEvery) exits.push(s);
  } else if (len >= 30) {
    exits.push((from + to) * 0.5);
  }
  /** @type {{ s: number, side: number }[]} */
  const phones = [];
  if (len >= 120) {
    let k = 0;
    for (let s = from + 90; s <= to - 30; s += BORE_LIGHTS.phoneEvery, k++) {
      phones.push({ s, side: k % 2 === 0 ? -1 : 1 });
    }
  } else if (len >= 40) {
    phones.push({ s: (from + to) * 0.5, side: -1 });
  }
  /** @type {number[]} */
  const fans = [];
  if (len >= 100) {
    for (let s = from + 75; s <= to - 35; s += BORE_LIGHTS.fanEvery) fans.push(s);
  } else if (len >= 30) {
    fans.push((from + to) * 0.5);
  }
  return { exits, phones, fans };
}

/**
 * Samples arc lengths along a bore span: 12 m steps on straight runs and 6 m steps on bends,
 * always including both portals.
 * @param {Road} road
 * @param {number} from
 * @param {number} to
 * @returns {number[]}
 */
export function boreSamples(road, from, to) {
  const len = to - from;
  if (len <= 0) return [from];
  /** @type {number[]} */
  const out = [from];
  let s = from;
  const stepMax = BORE_ARCH.seamStep;
  const stepCurve = 6;
  while (s < to - 1e-4) {
    const p0 = road.path.sample(s);
    const probe = Math.min(to, s + stepMax);
    const p1 = road.path.sample(probe);
    const dot = p0.tx * p1.tx + p0.tz * p1.tz;
    const step = dot < 0.9995 ? stepCurve : stepMax;
    s = Math.min(to, s + step);
    if (to - s < 2 && to - s > 1e-4) s = to;
    out.push(s);
  }
  return out;
}

/**
 * Candidate sodium pool lights for every bore lamp and portal nameplate lamp.
 * @param {Ground} ground
 * @returns {(BakeLight & { alt: boolean })[]}
 */
export function borePoolCandidates(ground) {
  if (!ground.roads.hasBores) return [];
  /** @type {(BakeLight & { alt: boolean })[]} */
  const out = [];
  for (const road of ground.roads.roads) {
    if (/** @type {any} */ (road.def).cave) continue;
    for (const b of road.bores) {
      const stations = boreLampStations(b.from, b.to);
      stations.forEach((s, i) => {
        const q = road.path.sample(s);
        const h = road.heightAt(s);
        const off = boreLampOffset(road.hwAt(s));
        for (const side of [-1, 1]) {
          out.push({
            x: q.x + q.tz * off * side,
            y: h + BORE_LIGHTS.height,
            z: q.z - q.tx * off * side,
            c: BORE_LIGHTS.rgb,
            range: BORE_LIGHTS.range,
            spot: 0,
            alt: (i + (side > 0 ? 1 : 0)) % 2 === 1,
          });
        }
      });
    }
  }
  for (const pt of ground.portals || []) {
    if (/** @type {any} */ (pt.road.def).cave) continue;
    const fx = Math.sin(pt.yaw);
    const fz = Math.cos(pt.yaw);
    const rx = Math.cos(pt.yaw);
    const rz = -Math.sin(pt.yaw);
    for (const [k, side] of [[0, -1], [1, 1]]) {
      out.push({
        x: pt.x + rx * side * 2.4 + fx * 0.75,
        y: pt.h + 7.95,
        z: pt.z + rz * side * 2.4 + fz * 0.75,
        c: BORE_LIGHTS.rgb,
        range: BORE_LIGHTS.range,
        spot: 0,
        alt: k === 1,
      });
    }
  }
  return out;
}

/**
 * Adds bore lights while enforcing the 16-light pool grid cell budget: where adding all bore
 * lights would overflow a cell, at most every second bore lamp becomes a real pool.
 * @param {(BakeLight & { alt?: boolean })[]} candidates
 * @param {BakeLight[]} existingLights
 * @param {number} [half]
 * @returns {BakeLight[]}
 */
export function selectBorePoolLights(candidates, existingLights, half = WORLD_HALF + 100) {
  if (!candidates.length) return [];
  const x0 = -half;
  const dims = Math.ceil((half * 2) / POOL_CELL);
  /** @type {Map<number, number>} */
  const baseCounts = new Map();
  /** @type {Map<number, number>} */
  const totalCounts = new Map();
  const touchCells = (/** @type {BakeLight} */ l, /** @type {(key: number) => void} */ fn) => {
    const r = l.range;
    const c0 = Math.max(0, Math.floor((l.x - r - x0) / POOL_CELL));
    const c1 = Math.min(dims - 1, Math.floor((l.x + r - x0) / POOL_CELL));
    const r0 = Math.max(0, Math.floor((l.z - r - x0) / POOL_CELL));
    const r1 = Math.min(dims - 1, Math.floor((l.z + r - x0) / POOL_CELL));
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = x0 + (cx + 0.5) * POOL_CELL;
        const mz = x0 + (cz + 0.5) * POOL_CELL;
        const nx = Math.max(Math.abs(l.x - mx) - POOL_CELL / 2, 0);
        const nz = Math.max(Math.abs(l.z - mz) - POOL_CELL / 2, 0);
        if (Math.hypot(nx, nz) < r) fn(cz * dims + cx);
      }
    }
  };
  for (const l of existingLights) touchCells(l, (k) => baseCounts.set(k, (baseCounts.get(k) || 0) + 1));
  for (const [k, n] of baseCounts) totalCounts.set(k, n);
  for (const l of candidates) touchCells(l, (k) => totalCounts.set(k, (totalCounts.get(k) || 0) + 1));
  /** @type {Map<number, number>} */
  const used = new Map(baseCounts);
  /** @type {BakeLight[]} */
  const chosen = [];
  for (const l of candidates) {
    let crowded = false;
    let full = false;
    touchCells(l, (k) => {
      if ((totalCounts.get(k) || 0) > POOL_PER_CELL) crowded = true;
      if ((used.get(k) || 0) >= POOL_PER_CELL) full = true;
    });
    if (full || (crowded && l.alt)) continue;
    touchCells(l, (k) => used.set(k, (used.get(k) || 0) + 1));
    chosen.push({ x: l.x, y: l.y, z: l.z, c: l.c, range: l.range, spot: l.spot ?? 0 });
  }
  return chosen;
}

/**
 * Collects budgeted sodium pool lights for all bores in `ground`. Returns an empty array at once
 * when no road has bores.
 * @param {Ground} ground
 * @param {BakeLight[]} [existingLights]
 * @param {number} [half]
 * @returns {BakeLight[]}
 */
export function collectBoreLights(ground, existingLights = [], half = WORLD_HALF + 100) {
  if (!ground.roads.hasBores) return [];
  return selectBorePoolLights(borePoolCandidates(ground), existingLights, half);
}

/**
 * Ambient light, key light, and fog multiplier by arc length inside a bore: `1.0` at each portal,
 * down to `0.08` at 40 m inside and beyond.
 * @param {number} s
 * @param {number} from
 * @param {number} to
 */
export function borePortalFactor(s, from, to) {
  const dist = Math.min(s - from, to - s);
  if (dist <= 0) return 1;
  if (dist >= BORE_DARK.fadeDist) return BORE_DARK.minLight;
  return 1 - (1 - BORE_DARK.minLight) * (dist / BORE_DARK.fadeDist);
}

/**
 * Evaluates bore lighting state for a camera position `(x, z, y)`.
 * @param {RoadNetwork | null | undefined} roads
 * @param {number} x
 * @param {number} z
 * @param {number} y
 */
export function boreLightFactor(roads, x, z, y) {
  if (!roads?.hasBores) return { light: 1, depth: 0, inBore: false, hit: null };
  const hit = roads.boreAt(x, z, y);
  if (!hit) return { light: 1, depth: 0, inBore: false, hit: null };
  const depth = Math.max(0, Math.min(hit.s - hit.bore.from, hit.bore.to - hit.s));
  return { light: borePortalFactor(hit.s, hit.bore.from, hit.bore.to), depth, inBore: true, hit };
}

/**
 * Eye adaptation exposure multiplier: rises from 1.0 to 1.35 over 1.2 s inside a bore and falls
 * back over 0.6 s outside so exiting into daylight flashes brightly for a moment.
 * @param {number} current
 * @param {boolean} inBore
 * @param {number} dt
 */
export function boreEyeAdapt(current, inBore, dt) {
  const step = Math.max(0, dt);
  const span = BORE_DARK.expMax - 1;
  if (inBore) return Math.min(BORE_DARK.expMax, current + (span / BORE_DARK.adaptIn) * step);
  return Math.max(1, current - (span / BORE_DARK.adaptOut) * step);
}

/**
 * Whether a bore's mesh group should be drawn for a camera at `(x, y, z)`.
 * @param {{ road: Road, bore: BoreSpan, p0: { x: number, y: number, z: number }, p1: { x: number, y: number, z: number } }} meta
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {{ road: Road, bore: BoreSpan } | null} activeHit
 * @param {number} [drawDist]
 */
export function boreVisible(meta, x, y, z, activeHit, drawDist = BORE_DARK.drawDist) {
  if (activeHit && activeHit.road === meta.road && activeHit.bore === meta.bore) return true;
  if (Math.hypot(x - meta.p0.x, y - meta.p0.y, z - meta.p0.z) <= drawDist) return true;
  if (Math.hypot(x - meta.p1.x, y - meta.p1.y, z - meta.p1.z) <= drawDist) return true;
  return false;
}

/**
 * Counts how many sodium lamp stations were crossed between `prevS` and `currS` at `speedKmh`.
 * Silent below 100 km/h.
 * @param {number} prevS
 * @param {number} currS
 * @param {number} from
 * @param {number} to
 * @param {number} speedKmh
 */
export function boreLampTicks(prevS, currS, from, to, speedKmh) {
  if (speedKmh < BORE_TICK_KMH || prevS === currS) return 0;
  const lo = Math.min(prevS, currS);
  const hi = Math.max(prevS, currS);
  let count = 0;
  for (const s of boreLampStations(from, to)) {
    if (s > lo && s <= hi) count++;
  }
  return count;
}

/**
 * Splits a road's centerline into solid open-air runs and dashed bore runs `[x, z, h]`.
 * @param {Road} road
 * @returns {{ open: number[][][], bores: number[][][] }}
 */
export function splitRoadByBores(road) {
  const p = road.path;
  const len = p.length;
  const sampleAt = (/** @type {number} */ s) => {
    const q = p.sample(s);
    return [q.x, q.z, road.heightAt(s)];
  };
  if (!road.bores.length) {
    const run = [];
    for (let i = 0; i < p.n; i++) run.push([p.x[i], p.z[i], road.h[i]]);
    if (p.closed) run.push([p.x[0], p.z[0], road.h[0]]);
    return { open: run.length >= 2 ? [run] : [], bores: [] };
  }
  const spans = [...road.bores]
    .map((b) => ({ from: Math.max(0, b.from), to: Math.min(len, b.to) }))
    .filter((b) => b.to > b.from)
    .sort((a, b) => a.from - b.from);
  /** @type {number[][][]} */
  const open = [];
  /** @type {number[][][]} */
  const bores = [];
  const collect = (/** @type {number} */ a, /** @type {number} */ b) => {
    if (b - a < 0.5) return null;
    const step = 6;
    const run = [sampleAt(a)];
    for (let s = a + step; s < b - 0.5; s += step) run.push(sampleAt(s));
    run.push(sampleAt(b));
    return run;
  };
  let cursor = 0;
  for (const b of spans) {
    if (b.from > cursor) {
      const r = collect(cursor, b.from);
      if (r) open.push(r);
    }
    const br = collect(b.from, b.to);
    if (br) bores.push(br);
    cursor = Math.max(cursor, b.to);
  }
  if (cursor < len) {
    const r = collect(cursor, len);
    if (r) open.push(r);
  }
  return { open, bores };
}

/**
 * Exact interior triangle count generated by `build-bores.js` for a bore span (excluding portal
 * headwalls and approach signs), used to verify the 6,000 triangles per 100 m budget.
 * @param {Road} road
 * @param {number} from
 * @param {number} to
 */
export function boreInteriorTriangles(road, from, to) {
  const stations = boreSamples(road, from, to);
  const segs = Math.max(0, stations.length - 1);
  // Per segment: 9 arch quads + 4 curb quads + 1 floor quad = 14 quads = 28 tris.
  const shellTris = segs * 28;
  const lampCount = boreLampStations(from, to).length * 2;
  // Each lamp: 5-face housing box (10 tris) + lens quad (2 tris).
  const lampTris = lampCount * 12;
  const fixtures = boreFixtureStations(from, to);
  // Each exit sign: backing box (10 tris) + lit face quad (2 tris).
  const exitTris = fixtures.exits.length * 12;
  // Each phone niche: outer frame (4 boxes = 40) + back panel (10) + phone box (10) + red lamp (12).
  const phoneTris = fixtures.phones.length * 72;
  // Each jet fan: 8-sided cylinder with caps (32) + 2 collar rings (32) + 2 hanger boxes (20).
  const fanTris = fixtures.fans.length * 2 * 84;
  return shellTris + lampTris + exitTris + phoneTris + fanTris;
}
