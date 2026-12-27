// @ts-check
/**
 * Shared pure placer for named city quarters: strings across streets every n meters, optional
 * sidewalk street life, and props that fly at the road edge, clear of crossings and lots.
 */

import { makeRng } from '../../core/rng.js';
import { inPolygon } from '../citygen.js';
import { hidesLot } from '../lots.js';
import { QUARTERS } from './design.mjs';

export const QUARTER_CROSSING = 11;

/**
 * @typedef {{ id: string, style: string, polygon: number[][], keep: number[][] }} QuarterDef
 * @typedef {{ circles: import('../scatter.js').Circle[], boxes: import('../scatter.js').Box[], solidBoxes: import('../scatter.js').Box[], lights: import('../scatter.js').BakeLight[] }} QuarterInto
 * @typedef {{ x: number, y: number, z: number, yaw: number, hw: number, seed: number, road: import('../roads.js').Road, i: number }} StringSpot
 * @typedef {{ x: number, y: number, z: number, yaw: number, side: number, hw: number, seed: number, road: import('../roads.js').Road, i: number }} SideSpot
 * @typedef {{
 *   seed?: number,
 *   roads?: import('../roads.js').Road[],
 *   crossing?: number,
 *   clipToPolygon?: boolean,
 *   strings?: {
 *     every: number | ((road: import('../roads.js').Road) => number),
 *     start?: number,
 *     end?: number,
 *     make: (spot: StringSpot) => import('../street-life.js').PlacedLife | null | undefined,
 *   },
 *   sideLife?: {
 *     every: number | ((road: import('../roads.js').Road) => number),
 *     start?: number,
 *     end?: number,
 *     offset?: (road: import('../roads.js').Road) => number,
 *     make: (spot: SideSpot) => import('../street-life.js').PlacedLife | null | undefined,
 *   },
 *   clutter?: {
 *     every: number | ((road: import('../roads.js').Road) => number),
 *     start?: number,
 *     end?: number,
 *     jitter?: number,
 *     inset: number | ((road: import('../roads.js').Road) => number),
 *     pick: (rng: ReturnType<typeof makeRng>, road: import('../roads.js').Road) => string | null,
 *   },
 *   extraLife?: import('../street-life.js').PlacedLife[],
 * }} QuarterOptions
 */

/** @param {string} id @returns {QuarterDef | undefined} */
export function findQuarter(id) {
  return QUARTERS.find((q) => q.id === id);
}

/**
 * Selects drivable asphalt streets inside a quarter polygon when a quarter has no dedicated roads.
 * @param {import('../ground.js').Ground} ground @param {QuarterDef} quarter
 * @returns {import('../roads.js').Road[]}
 */
export function quarterRoads(ground, quarter) {
  return ground.roads.roads.filter((road) => {
    const cls = road.def.cls || 'street';
    if (road.surface !== 'asphalt' || cls === 'expressway' || cls === 'ramp') return false;
    const p = road.path;
    for (let s = 0; s <= p.length; s += 8) {
      const q = p.sample(Math.min(s, p.length));
      if (inPolygon(quarter.polygon, q.x, q.z)) return true;
    }
    return false;
  });
}

/**
 * True when `(x, z)` lies within `gap` meters of any lot that must stay clear of clutter and spans.
 * A car swings into a garage from 40 m away; into a yard it turns off the alley.
 * @param {import('../ground.js').Ground} ground @param {number} x @param {number} z
 */
export function isByLot(ground, x, z) {
  return ground.lots.some((l) => {
    const [dx, dz] = [x - l.cx, z - l.cz];
    if (l.lot.kind === 'garage') return Math.hypot(dx, dz) < 50;
    return hidesLot([l], x, z) || (Math.abs(dx * l.ux + dz * l.uz) < l.hw + 2 && Math.abs(dx * l.vx + dz * l.vz) < l.hd + 2);
  });
}

/**
 * True when `(x, z)` is within `clear` meters of any road edge other than `road`.
 * @param {import('../ground.js').Ground} ground @param {import('../roads.js').Road} road
 * @param {number} x @param {number} z @param {number} [clear]
 */
export function isNearCrossing(ground, road, x, z, clear = QUARTER_CROSSING) {
  return ground.roads.roads.some((o) => {
    if (o === road) return false;
    const h = o.path.nearest(x, z);
    return Math.hypot(h.x - x, h.z - z) < o.hw + clear;
  });
}

/**
 * Places strings across streets, optional sidewalk life, and loose clutter inside a quarter.
 * @param {import('../ground.js').Ground} ground
 * @param {import('../scatter.js').Building[]} _buildings
 * @param {string | QuarterDef} quarterOrId
 * @param {QuarterInto} into
 * @param {QuarterOptions} [opts]
 * @returns {{ life: import('../street-life.js').PlacedLife[], clutter: import('../clutter.js').ClutterPlace[] }}
 */
export function placeQuarter(ground, _buildings, quarterOrId, into, opts = {}) {
  const quarter = typeof quarterOrId === 'string' ? findQuarter(quarterOrId) : quarterOrId;
  /** @type {import('../street-life.js').PlacedLife[]} */
  const life = opts.extraLife ? [...opts.extraLife] : [];
  /** @type {import('../clutter.js').ClutterPlace[]} */
  const clutter = [];
  if (!quarter) return { life, clutter };

  const roads = opts.roads ?? quarterRoads(ground, quarter);
  if (!roads.length) {
    pushInto(life, into);
    return { life, clutter };
  }

  const rng = makeRng(opts.seed ?? 0x51a7);
  const clear = opts.crossing ?? QUARTER_CROSSING;
  const clip = !!opts.clipToPolygon;
  const inside = (/** @type {number} */ x, /** @type {number} */ z) => !clip || inPolygon(quarter.polygon, x, z);
  const crossing = (/** @type {import('../roads.js').Road} */ road, /** @type {number} */ x, /** @type {number} */ z) => isNearCrossing(ground, road, x, z, clear);
  const byLot = (/** @type {number} */ x, /** @type {number} */ z) => isByLot(ground, x, z);

  for (const road of roads) {
    const p = road.path;
    if (opts.strings) {
      const start = opts.strings.start ?? 12;
      const end = opts.strings.end ?? 12;
      const step = typeof opts.strings.every === 'function' ? opts.strings.every(road) : opts.strings.every;
      for (let s = start, i = 0; s < p.length - end; s += step, i++) {
        const q = p.sample(s);
        if (!inside(q.x, q.z) || crossing(road, q.x, q.z) || byLot(q.x, q.z)) continue;
        const item = opts.strings.make({ x: q.x, y: road.heightAt(s), z: q.z, yaw: Math.atan2(q.tx, q.tz), hw: road.hw, seed: 100 + i * 7 + road.index, road, i });
        if (item) life.push(item);
      }
    }
    if (opts.sideLife) {
      const start = opts.sideLife.start ?? 14;
      const end = opts.sideLife.end ?? 14;
      const step = typeof opts.sideLife.every === 'function' ? opts.sideLife.every(road) : opts.sideLife.every;
      const off = opts.sideLife.offset ? opts.sideLife.offset(road) : road.hw + 0.8;
      for (const side of [1, -1]) {
        for (let s = start, i = 0; s < p.length - end; s += step, i++) {
          const q = p.sample(s);
          const d = side * off;
          const [x, z] = [q.x + q.tz * d, q.z - q.tx * d];
          if (!inside(x, z) || ground.waters?.covers(x, z) || crossing(road, x, z) || byLot(x, z)) continue;
          const item = opts.sideLife.make({ x, y: road.heightAt(s), z, yaw: Math.atan2(q.tx, q.tz), side, hw: road.hw, seed: 500 + i * 11 + road.index * 3 + (side > 0 ? 1 : 0), road, i });
          if (item) life.push(item);
        }
      }
    }
    if (opts.clutter) {
      const start = opts.clutter.start ?? 9;
      const end = opts.clutter.end ?? 9;
      const jitter = opts.clutter.jitter ?? 6;
      const step = typeof opts.clutter.every === 'function' ? opts.clutter.every(road) : opts.clutter.every;
      const inset = typeof opts.clutter.inset === 'function' ? opts.clutter.inset(road) : opts.clutter.inset;
      for (const side of [1, -1]) {
        for (let s = start + rng.range(0, jitter); s < p.length - end; s += step * rng.range(0.8, 1.5)) {
          const q = p.sample(s);
          const d = side * (road.hw - inset);
          const [x, z] = [q.x + q.tz * d, q.z - q.tx * d];
          if (!inside(x, z) || ground.waters?.covers(x, z) || crossing(road, x, z) || byLot(x, z)) continue;
          const kind = opts.clutter.pick(rng, road);
          if (kind) clutter.push({ kind, x, y: road.heightAt(s), z, yaw: Math.atan2(-q.tz * side, q.tx * side) + rng.range(-0.2, 0.2) });
        }
      }
    }
  }

  pushInto(life, into);
  return { life, clutter };
}

/** @param {import('../street-life.js').PlacedLife[]} life @param {QuarterInto} into */
function pushInto(life, into) {
  for (const item of life) {
    into.boxes.push(...item.boxes);
    into.solidBoxes.push(...item.boxes);
    into.circles.push(...item.circles);
    into.lights.push(...item.lights);
  }
}
