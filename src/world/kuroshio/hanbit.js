// @ts-check
/**
 * What hangs, stands and lies in HANBIT's streets (pure): arches over the two side streets that
 * start at CHUO-DORI, stacked projecting neon signs every 22 m, orange/red food tents (`tent`),
 * overhead wire bundles every 18 m over side streets only, claw machine rows before shops,
 * slanted scooter rows, grills, gas tanks, and loose props. Clear of lanes, turns, crossings,
 * `pit-chuo-1`, HANBIT SQUARE (`meet-hanbit`), and the screen building keep disc (16 m).
 */

import { makeRng } from '../../core/rng.js';
import { POOL_CELL } from '../../render/pool-grid.js';
import { inPolygon } from '../citygen.js';
import { arch, claws, hansigns, tent, wires } from '../street-life.js';
import { findQuarter, isByLot, isNearCrossing, placeQuarter, quarterRoads } from './quarter.js';

const EVERY = { signs: 22, wires: 18, tents: 14, claws: 24, clutter: 32 };
const KEEP_CLEAR = 16;
const SQUARE_PAD = 2;
const LANE_CLEAR = 0.6;
const MAX_TENTS = 7;
const MAX_CLAWS = 3;
const MAX_SCOOTER_ROWS = 2;
const MAX_HANBIT_LIGHTS = 60;
const CELL_LIGHT_CAP = 14;
const LOOSE_CLUTTER = ['chair', 'table', 'trash', 'chair', 'table', 'crate'];

/**
 * Checks whether `(x, z)` lies inside or within `pad` m of HANBIT SQUARE (`meet-hanbit`).
 * @param {import('../ground.js').Ground} ground @param {number} x @param {number} z @param {number} [pad]
 */
function onHanbitSquare(ground, x, z, pad = SQUARE_PAD) {
  return (ground.aprons || []).some((ap) => {
    if (ap.id !== 'meet-hanbit') return false;
    const dx = x - ap.cx;
    const dz = z - ap.cz;
    return Math.abs(dx * ap.ux + dz * ap.uz) < ap.hw + pad && Math.abs(dx * ap.vx + dz * ap.vz) < ap.hd + pad;
  });
}

/**
 * Checks whether `(x, z)` lies within `Math.max(16, r)` m of any keep disc in HANBIT.
 * @param {import('./quarter.js').QuarterDef} quarter @param {number} x @param {number} z @param {number} [pad]
 */
function inKeep(quarter, x, z, pad = 0) {
  return quarter.keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < Math.max(KEEP_CLEAR, kr) + pad);
}

/**
 * Checks whether `(x, z)` is within `dist` m of `pit-chuo-1`.
 * @param {import('../ground.js').Ground} ground @param {number} x @param {number} z @param {number} [dist]
 */
function nearPit(ground, x, z, dist = 18) {
  const pit = ground.lots.find((l) => l.lot.id === 'pit-chuo-1');
  return !!pit && Math.hypot(x - pit.cx, z - pit.cz) < dist;
}

/**
 * Checks whether an oriented rectangle overlaps a building footprint with margin `pad`.
 * @param {import('../scatter.js').Building[]} buildings
 * @param {number} x @param {number} z @param {number} hx @param {number} hz @param {number} yaw
 * @param {number} [pad]
 */
function hitsBuilding(buildings, x, z, hx, hz, yaw, pad = 0) {
  const c0 = Math.cos(yaw);
  const s0 = Math.sin(yaw);
  for (const b of buildings) {
    if (b.kind === 'parking' || b.kind === 'garden') continue;
    const rSum = Math.hypot(hx + pad, hz + pad) + Math.hypot(b.w * 0.5, b.d * 0.5);
    if (Math.hypot(b.x - x, b.z - z) > rSum) continue;
    const c1 = Math.cos(b.yaw);
    const s1 = Math.sin(b.yaw);
    let separated = false;
    for (const [ux, uz] of [[c0, -s0], [s0, c0], [c1, -s1], [s1, c1]]) {
      const m0 = x * ux + z * uz;
      const e0 = Math.abs((hx + pad) * (c0 * ux - s0 * uz)) + Math.abs((hz + pad) * (s0 * ux + c0 * uz));
      const m1 = b.x * ux + b.z * uz;
      const e1 = Math.abs((b.w * 0.5) * (c1 * ux - s1 * uz)) + Math.abs((b.d * 0.5) * (s1 * ux + c1 * uz));
      if (m0 + e0 <= m1 - e1 || m1 + e1 <= m0 - e0) {
        separated = true;
        break;
      }
    }
    if (!separated) return true;
  }
  return false;
}

/**
 * Checks that every sampled point on a `2*hx` by `2*hz` oriented box stays inside HANBIT,
 * off every lane by `margin`, off crossings, off lots, off HANBIT SQUARE and off `keep`.
 * @param {import('../ground.js').Ground} ground @param {import('../roads.js').Road} road
 * @param {import('./quarter.js').QuarterDef} quarter
 * @param {number} x @param {number} y @param {number} z @param {number} yaw
 * @param {number} hx @param {number} hz @param {number} margin
 * @param {number} [crossingClear]
 */
function boxClearOfStreet(ground, road, quarter, x, y, z, yaw, hx, hz, margin, crossingClear = 11) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const pts = [
    [0, 0],
    [-hx, -hz], [0, -hz], [hx, -hz],
    [-hx, 0], [hx, 0],
    [-hx, hz], [0, hz], [hx, hz],
  ];
  for (const [lx, lz] of pts) {
    const wx = x + lx * c + lz * s;
    const wz = z - lx * s + lz * c;
    if (!inPolygon(quarter.polygon, wx, wz)) return false;
    if (ground.roads.carriageway(wx, wz, margin, y)) return false;
    if (onHanbitSquare(ground, wx, wz, SQUARE_PAD) || inKeep(quarter, wx, wz, 0.2)) return false;
    if (isByLot(ground, wx, wz) || nearPit(ground, wx, wz)) return false;
  }
  if (isNearCrossing(ground, road, x, z, crossingClear)) return false;
  return true;
}

/**
 * Tracks 24 m pool-grid cell light counts so HANBIT lights stay within 60 total and leave room
 * for later scatter lights without overflowing the 16-light cell cap.
 * @param {import('../scatter.js').BakeLight[]} existing
 */
function createLightBudget(existing) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  const mark = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    const c0 = Math.floor((x - r) / POOL_CELL);
    const c1 = Math.floor((x + r) / POOL_CELL);
    const r0 = Math.floor((z - r) / POOL_CELL);
    const r1 = Math.floor((z + r) / POOL_CELL);
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = (cx + 0.5) * POOL_CELL;
        const mz = (cz + 0.5) * POOL_CELL;
        const nx = Math.max(Math.abs(x - mx) - POOL_CELL * 0.5, 0);
        const nz = Math.max(Math.abs(z - mz) - POOL_CELL * 0.5, 0);
        if (Math.hypot(nx, nz) >= r) continue;
        const k = `${cx},${cz}`;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
  };
  for (const l of existing) mark(l.x, l.z, l.range);
  let used = 0;

  return {
    /** @param {import('../street-life.js').PlacedLife} item */
    filter(item) {
      if (!item.lights.length) return item;
      if (used + item.lights.length > MAX_HANBIT_LIGHTS) {
        item.lights = [];
        return item;
      }
      for (const l of item.lights) {
        const c0 = Math.floor((l.x - l.range) / POOL_CELL);
        const c1 = Math.floor((l.x + l.range) / POOL_CELL);
        const r0 = Math.floor((l.z - l.range) / POOL_CELL);
        const r1 = Math.floor((l.z + l.range) / POOL_CELL);
        for (let cz = r0; cz <= r1; cz++) {
          for (let cx = c0; cx <= c1; cx++) {
            const mx = (cx + 0.5) * POOL_CELL;
            const mz = (cz + 0.5) * POOL_CELL;
            const nx = Math.max(Math.abs(l.x - mx) - POOL_CELL * 0.5, 0);
            const nz = Math.max(Math.abs(l.z - mz) - POOL_CELL * 0.5, 0);
            if (Math.hypot(nx, nz) >= l.range) continue;
            if ((counts.get(`${cx},${cz}`) || 0) >= CELL_LIGHT_CAP) {
              item.lights = [];
              return item;
            }
          }
        }
      }
      for (const l of item.lights) {
        mark(l.x, l.z, l.range);
        used++;
      }
      return item;
    },
  };
}

/**
 * Finds two side streets that begin at (or cross) CHUO-DORI inside HANBIT and picks clean arch
 * spans with both anchor pylons clear of every carriageway, crossing, square, keep disc and pit.
 * @param {import('../ground.js').Ground} ground
 * @param {import('./quarter.js').QuarterDef} quarter
 * @param {import('../roads.js').Road[]} roads
 */
function findArchSpots(ground, quarter, roads) {
  const chuo = ground.roads.byId.get('chuo');
  if (!chuo) return [];
  /** @type {{ x: number, y: number, z: number, yaw: number, hw: number, road: import('../roads.js').Road, score: number }[]} */
  const cands = [];

  for (const road of roads) {
    if (road.id === 'chuo') continue;
    const p = road.path;
    /** @type {{ s: number, dir: number, score: number }[]} */
    const entries = [];
    for (const [sEnd, dir] of [[0, 1], [p.length, -1]]) {
      const q = p.sample(sEnd);
      const h = chuo.path.nearest(q.x, q.z);
      if (Math.hypot(h.x - q.x, h.z - q.z) < chuo.hw + 12) {
        entries.push({ s: sEnd, dir, score: 20 });
      }
    }
    if (!entries.length) {
      for (let s = 8; s < p.length - 8; s += 8) {
        const q = p.sample(s);
        if (!inPolygon(quarter.polygon, q.x, q.z)) continue;
        const h = chuo.path.nearest(q.x, q.z);
        if (Math.hypot(h.x - q.x, h.z - q.z) < chuo.hw + 2) {
          entries.push({ s, dir: 1, score: 5 }, { s, dir: -1, score: 5 });
          break;
        }
      }
    }
    for (const en of entries) {
      for (let off = 18; off <= 64; off += 2) {
        const at = en.s + en.dir * off;
        if (at < 4 || at > p.length - 4) continue;
        const q = p.sample(at);
        if (!inPolygon(quarter.polygon, q.x, q.z)) continue;
        if (isNearCrossing(ground, road, q.x, q.z, 11) || isByLot(ground, q.x, q.z) || nearPit(ground, q.x, q.z)) continue;
        if (onHanbitSquare(ground, q.x, q.z, SQUARE_PAD) || inKeep(quarter, q.x, q.z, 0.5)) continue;
        const hw = road.hwAt(at);
        const y = road.heightAt(at);
        const postX = hw + 0.72;
        let ok = true;
        for (const side of [-1, 1]) {
          const wx = q.x + q.tz * side * postX;
          const wz = q.z - q.tx * side * postX;
          if (!inPolygon(quarter.polygon, wx, wz) || ground.roads.carriageway(wx, wz, 0.35, y) || onHanbitSquare(ground, wx, wz, SQUARE_PAD) || inKeep(quarter, wx, wz, 0.2)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        cands.push({
          x: q.x, y, z: q.z,
          yaw: Math.atan2(q.tx * en.dir, q.tz * en.dir),
          hw, road,
          score: en.score - off * 0.1,
        });
        break;
      }
    }
  }

  cands.sort((a, b) => b.score - a.score);
  /** @type {typeof cands} */
  const chosen = [];
  const used = new Set();
  for (const pass of [0, 1]) {
    for (const c of cands) {
      if (chosen.length >= 2) break;
      if (pass === 0 && used.has(c.road.id)) continue;
      if (chosen.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 20)) continue;
      chosen.push(c);
      used.add(c.road.id);
    }
  }
  return chosen;
}

/**
 * Finds 6 to 10 clear sidewalk spots for 5 x 3 m pojangmacha tents along HANBIT streets.
 * Prioritizes spots completely clear of buildings, falling back only to shallow setback tucking
 * if fewer than 6 strictly clear bays exist.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterDef} quarter @param {import('../roads.js').Road[]} roads
 * @param {{ x: number, z: number }[]} archSpots
 */
function findTentSpots(ground, buildings, quarter, roads, archSpots) {
  /** @type {{ x: number, y: number, z: number, yaw: number, seed: number, score: number }[]} */
  const strict = [];
  /** @type {{ x: number, y: number, z: number, yaw: number, seed: number, score: number }[]} */
  const tucked = [];
  const hx = 2.5;
  const hz = 1.5;

  for (const road of roads) {
    const p = road.path;
    const isChuo = road.id === 'chuo';
    for (const side of [1, -1]) {
      for (let s = 14, i = 0; s < p.length - 14; s += EVERY.tents, i++) {
        const q = p.sample(s);
        const hw = road.hwAt(s);
        const y = road.heightAt(s);
        const yaw = Math.atan2(-side * q.tz, side * q.tx);
        const d = side * (hw + LANE_CLEAR + hz + 0.12);
        const x = q.x + q.tz * d;
        const z = q.z - q.tx * d;
        if (archSpots.some((a) => Math.hypot(a.x - x, a.z - z) < 10)) continue;
        if (!boxClearOfStreet(ground, road, quarter, x, y, z, yaw, hx, hz, LANE_CLEAR)) continue;
        const seed = 1400 + road.index * 31 + i * 13 + (side > 0 ? 1 : 2);
        const score = (isChuo ? 20 : 10) - Math.abs(x + 1700) * 0.01 - Math.abs(z - 1780) * 0.01;
        if (!hitsBuilding(buildings, x, z, hx, hz, yaw, 0.05)) {
          strict.push({ x, y, z, yaw, seed, score });
        } else if (!hitsBuilding(buildings, x, z, hx, hz - 0.5, yaw, 0)) {
          tucked.push({ x, y, z, yaw, seed, score: score - 15 });
        }
      }
    }
  }

  /** @type {typeof strict} */
  const chosen = [];
  for (const pool of [strict, tucked]) {
    pool.sort((a, b) => b.score - a.score);
    for (const c of pool) {
      if (chosen.length >= MAX_TENTS) break;
      if (chosen.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 12)) continue;
      chosen.push(c);
    }
  }
  return chosen;
}

/**
 * Places HANBIT's street life and loose clutter without altering any other quarter.
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {import('./quarter.js').QuarterInto} into
 * @returns {{
 *   life: import('../street-life.js').PlacedLife[],
 *   clutter: import('../clutter.js').ClutterPlace[],
 * }}
 */
export function placeHanbit(ground, buildings, into) {
  const quarter = findQuarter('hanbit');
  if (!quarter) return { life: [], clutter: [] };
  const roads = quarterRoads(ground, quarter);
  if (!roads.length) return { life: [], clutter: [] };

  const budget = createLightBudget(into.lights);
  const archSpots = findArchSpots(ground, quarter, roads);
  const archLife = archSpots.map((sp, i) => budget.filter(arch({
    x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, hw: sp.hw, seed: 1800 + i * 23,
  })));

  const tentSpots = findTentSpots(ground, buildings, quarter, roads, archSpots);
  const tentLife = tentSpots.map((sp) => budget.filter(tent({
    x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, seed: sp.seed,
  })));

  /** @type {{ x: number, z: number }[]} */
  const occupied = [
    ...archSpots.map((a) => ({ x: a.x, z: a.z })),
    ...tentSpots.map((t) => ({ x: t.x, z: t.z })),
  ];
  /** @type {import('../street-life.js').PlacedLife[]} */
  const clawLife = [];
  for (const road of roads) {
    if (clawLife.length >= MAX_CLAWS) break;
    const p = road.path;
    for (const side of [1, -1]) {
      for (let s = 22, i = 0; s < p.length - 22 && clawLife.length < MAX_CLAWS; s += EVERY.claws, i++) {
        const q = p.sample(s);
        const hw = road.hwAt(s);
        const y = road.heightAt(s);
        const yaw = Math.atan2(-side * q.tz, side * q.tx);
        const d = side * (hw + 0.92);
        const x = q.x + q.tz * d;
        const z = q.z - q.tx * d;
        if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue;
        if (!boxClearOfStreet(ground, road, quarter, x, y, z, yaw, 1.35, 0.44, 0.25)) continue;
        if (hitsBuilding(buildings, x, z, 1.3, 0.42, yaw, -0.15)) continue;
        const item = budget.filter(claws({ x, y, z, yaw, seed: 2100 + road.index * 19 + i * 7 + (side > 0 ? 1 : 0) }));
        clawLife.push(item);
        occupied.push({ x, z });
      }
    }
  }

  let signCount = 0;
  const placed = placeQuarter(ground, buildings, quarter, into, {
    seed: 0x4a4b17,
    roads,
    clipToPolygon: true,
    extraLife: [...archLife, ...tentLife, ...clawLife],
    strings: {
      every: EVERY.wires,
      start: 14,
      end: 14,
      make: ({ x, y, z, yaw, hw, seed, road }) => {
        if (road.id === 'chuo') return null;
        if (onHanbitSquare(ground, x, z, SQUARE_PAD) || inKeep(quarter, x, z, 0.5) || nearPit(ground, x, z)) return null;
        if (archSpots.some((a) => Math.hypot(a.x - x, a.z - z) < 10)) return null;
        const tx = Math.sin(yaw);
        const tz = Math.cos(yaw);
        const postX = hw + 0.72;
        for (const side of [-1, 1]) {
          const wx = x + tz * side * postX;
          const wz = z - tx * side * postX;
          if (!inPolygon(quarter.polygon, wx, wz) || ground.roads.carriageway(wx, wz, 0.25, y)) return null;
          if (onHanbitSquare(ground, wx, wz, SQUARE_PAD) || inKeep(quarter, wx, wz, 0.2)) return null;
        }
        return wires({ x, y, z, yaw, hw, seed });
      },
    },
    sideLife: {
      every: EVERY.signs,
      start: 16,
      end: 16,
      offset: (road) => road.hw + 0.72,
      make: ({ x, y, z, yaw, side, hw, seed, i }) => {
        if ((i + (side > 0 ? 0 : 1)) % 2 !== 0) return null;
        if (onHanbitSquare(ground, x, z, SQUARE_PAD) || inKeep(quarter, x, z, 0.5) || nearPit(ground, x, z)) return null;
        if (ground.roads.carriageway(x, z, 0.25, y)) return null;
        if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < 4.5)) return null;
        const lit = signCount % 2 === 0;
        signCount++;
        const item = budget.filter(hansigns({ x, y, z, yaw, side, hw, seed, lit }));
        occupied.push({ x, z });
        return item;
      },
    },
  });

  const rng = makeRng(0x4a4b17 ^ 0x5c00);
  /** @type {import('../clutter.js').ClutterPlace[]} */
  const clutter = [];
  const freeClutter = (/** @type {import('../roads.js').Road} */ road, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => (
    inPolygon(quarter.polygon, x, z) &&
    !ground.waters?.covers(x, z) &&
    !isNearCrossing(ground, road, x, z, 11) &&
    !isByLot(ground, x, z) &&
    !nearPit(ground, x, z) &&
    !onHanbitSquare(ground, x, z, SQUARE_PAD) &&
    !inKeep(quarter, x, z, 0.3) &&
    !tentSpots.some((t) => Math.hypot(t.x - x, t.z - z) < 3.6) &&
    !clawLife.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2) &&
    !archSpots.some((a) => Math.hypot(a.x - x, a.z - z) < 5.0)
  );

  // What flies stands on the sidewalk: at the edge of the road every car of the traffic would run it down.
  const posts = placed.life.flatMap((l) => l.circles);
  let scooterRows = 0;
  for (const road of roads) {
    if (scooterRows >= MAX_SCOOTER_ROWS) break;
    const p = road.path;
    for (const side of [1, -1]) {
      if (scooterRows >= MAX_SCOOTER_ROWS) break;
      for (let s = 20; s < p.length - 28 && scooterRows < MAX_SCOOTER_ROWS; s += 26) {
        const count = rng.int(4, 6);
        /** @type {import('../clutter.js').ClutterPlace[]} */
        const row = [];
        for (let k = 0; k < count; k++) {
          const sk = s + k * 1.18;
          const q = p.sample(sk);
          const d = side * (road.hwAt(sk) + 1.2);
          const x = q.x + q.tz * d;
          const z = q.z - q.tx * d;
          const y = ground.at(x, z).h;
          if (!freeClutter(road, x, y, z) || road.walk < 2 || posts.some((o) => Math.hypot(o.x - x, o.z - z) < 1.25)) break;
          row.push({ kind: 'scooter', x, y, z, yaw: Math.atan2(q.tx, q.tz) + side * 0.72 });
        }
        if (row.length === count) {
          clutter.push(...row);
          scooterRows++;
          s += 12;
        }
      }
    }
  }

  let grills = 0;
  let tanks = 0;
  for (const t of tentSpots) {
    const c = Math.cos(t.yaw);
    const s = Math.sin(t.yaw);
    const grillX = t.x + 3.25 * c + 0.65 * s;
    const grillZ = t.z - 3.25 * s + 0.65 * c;
    if (grills < 6 && inPolygon(quarter.polygon, grillX, grillZ) && !ground.roads.carriageway(grillX, grillZ, 0.25, t.y) && !onHanbitSquare(ground, grillX, grillZ, SQUARE_PAD) && !inKeep(quarter, grillX, grillZ, 0.2) && !nearPit(ground, grillX, grillZ)) {
      clutter.push({ kind: 'grill', x: grillX, y: t.y, z: grillZ, yaw: t.yaw + rng.range(-0.3, 0.3) });
      grills++;
    }
    const tankX = t.x - 3.05 * c - 0.45 * s;
    const tankZ = t.z + 3.05 * s - 0.45 * c;
    if (tanks < 6 && inPolygon(quarter.polygon, tankX, tankZ) && !ground.roads.carriageway(tankX, tankZ, 0.2, t.y) && !onHanbitSquare(ground, tankX, tankZ, SQUARE_PAD) && !inKeep(quarter, tankX, tankZ, 0.2) && !nearPit(ground, tankX, tankZ)) {
      clutter.push({ kind: 'gastank', x: tankX, y: t.y, z: tankZ, yaw: t.yaw });
      tanks++;
    }
  }

  for (const road of roads) {
    const p = road.path;
    for (const side of [1, -1]) {
      for (let s = 12 + rng.range(0, 5); s < p.length - 12; s += EVERY.clutter * rng.range(0.85, 1.45)) {
        const q = p.sample(s);
        const d = side * (road.hwAt(s) + 0.8);
        const x = q.x + q.tz * d;
        const z = q.z - q.tx * d;
        const y = ground.at(x, z).h;
        if (!freeClutter(road, x, y, z) || posts.some((o) => Math.hypot(o.x - x, o.z - z) < 0.9)) continue;
        if (clutter.some((o) => Math.hypot(o.x - x, o.z - z) < 2.1)) continue;
        const kind = rng.pick(LOOSE_CLUTTER);
        clutter.push({ kind, x, y, z, yaw: Math.atan2(-q.tz * side, q.tx * side) + rng.range(-0.25, 0.25) });
      }
    }
  }

  return { life: placed.life, clutter };
}
