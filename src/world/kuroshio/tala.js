// @ts-check
/**
 * What hangs, stands and lies in TALA's streets (pure): flags over the avenue, washing across the alleys, the church on the hill, the
 * court, and at the edge of the road what flies when a car comes through.
 */

import { makeRng } from '../../core/rng.js';
import { isTalaHome } from '../homes.js';
import { hidesLot } from '../lots.js';
import { banderitas, church, court, laundry } from '../street-life.js';
import { QUARTERS } from './design.mjs';

/** Meters of road between two strings of flags, two lines of washing, and two things at the road's edge. */
const EVERY = { flags: 14, wash: 19, stall: 17, odds: 9 };
/** By weight what lies at the edge of an alley. */
const ODDS = ['crate', 'chair', 'trash', 'barrel', 'table', 'chair', 'crate', 'bamboo', 'tin'];
/** How near a crossing nothing hangs or stands. */
const CROSSING = 11;

/**
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {{ circles: import('../scatter.js').Circle[], boxes: import('../scatter.js').Box[], solidBoxes: import('../scatter.js').Box[], lights: import('../scatter.js').BakeLight[] }} into
 * @returns {{ life: import('../street-life.js').PlacedLife[], clutter: import('../clutter.js').ClutterPlace[] }}
 */
export function placeTala(ground, buildings, { circles, boxes, solidBoxes, lights }) {
  /** @type {import('../street-life.js').PlacedLife[]} */
  const life = [];
  /** @type {import('../clutter.js').ClutterPlace[]} */
  const clutter = [];
  const roads = ground.roads.roads.filter((r) => r.def.tight && r.surface !== 'wood');
  if (!roads.length) return { life, clutter };
  const rng = makeRng(0x7a1a);
  const homes = buildings.filter(isTalaHome);
  const homeBy = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => homes.some((b) => Math.hypot(b.x - x, b.z - z) < r);
  const crossing = (/** @type {import('../roads.js').Road} */ road, /** @type {number} */ x, /** @type {number} */ z) => ground.roads.roads.some((o) => {
    if (o === road) return false;
    const h = o.path.nearest(x, z);
    return Math.hypot(h.x - x, h.z - z) < o.hw + CROSSING;
  });
  // A car swings into a pit from 40 m away; into a yard between the houses it turns off the alley, and an empty alley would give it away.
  const byLot = (/** @type {number} */ x, /** @type {number} */ z) => ground.lots.some((l) => {
    const [dx, dz] = [x - l.cx, z - l.cz];
    if (l.lot.kind === 'garage') return Math.hypot(dx, dz) < 50;
    return hidesLot([l], x, z) || (Math.abs(dx * l.ux + dz * l.uz) < l.hw + 2 && Math.abs(dx * l.vx + dz * l.vz) < l.hd + 2);
  });
  const [hill, field] = [QUARTERS[0].keep[0], QUARTERS[0].keep[1]];
  const avenue = /** @type {import('../roads.js').Road} */ (ground.roads.byId.get('tala-ave'));
  const facing = (/** @type {number} */ x, /** @type {number} */ z) => {
    const h = avenue.path.nearest(x, z);
    return Math.atan2(h.x - x, h.z - z);
  };
  const level = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => Math.max(...[[0, 0], [r, r], [r, -r], [-r, r], [-r, -r]].map(([dx, dz]) => ground.hf.at(x + dx, z + dz)));
  life.push(church({ x: hill[0], y: level(hill[0], hill[1], 3), z: hill[1], yaw: facing(hill[0], hill[1]), seed: 71 }));
  life.push(court({ x: field[0], y: level(field[0], field[1], 5), z: field[1], yaw: facing(field[0], field[1]) + Math.PI / 2, seed: 72 }));

  for (const road of roads) {
    const wide = !road.def.alley;
    const p = road.path;
    for (let s = 12, i = 0; s < p.length - 12; s += wide ? EVERY.flags : EVERY.wash, i++) {
      const q = p.sample(s);
      if (crossing(road, q.x, q.z) || byLot(q.x, q.z)) continue;
      const place = { x: q.x, y: road.heightAt(s), z: q.z, yaw: Math.atan2(q.tx, q.tz), hw: road.hw, seed: 100 + i * 7 + road.index };
      if (wide) life.push(banderitas(place));
      else if (homeBy(q.x + q.tz * 7, q.z - q.tx * 7, 5) && homeBy(q.x - q.tz * 7, q.z + q.tx * 7, 5)) life.push(laundry(place));
    }
    for (const side of [1, -1]) {
      for (let s = 9 + rng.range(0, 6); s < p.length - 9; s += (wide ? EVERY.stall : EVERY.odds) * rng.range(0.8, 1.5)) {
        const q = p.sample(s);
        const d = side * (road.hw - (wide ? 0.75 : 0.35));
        const [x, z] = [q.x + q.tz * d, q.z - q.tx * d];
        if (crossing(road, x, z) || byLot(x, z)) continue;
        const kind = wide ? (rng.chance(0.55) ? 'stall' : rng.chance(0.5) ? 'cart' : 'neon') : rng.pick(ODDS);
        clutter.push({ kind, x, y: road.heightAt(s), z, yaw: Math.atan2(-q.tz * side, q.tx * side) + rng.range(-0.2, 0.2) });
      }
    }
  }
  for (const item of life) {
    boxes.push(...item.boxes);
    solidBoxes.push(...item.boxes);
    circles.push(...item.circles);
    lights.push(...item.lights);
  }
  return { life, clutter };
}
