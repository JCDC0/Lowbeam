// @ts-check
/**
 * What hangs, stands and lies in TALA's streets (pure): flags over the avenue, washing across the alleys, the church on the hill, the
 * court, and at the edge of the road what flies when a car comes through.
 */

import { isTalaHome } from '../homes.js';
import { banderitas, church, court, laundry } from '../street-life.js';
import { findQuarter, placeQuarter } from './quarter.js';

/** Meters of road between two strings of flags, two lines of washing, and two things at the road's edge. */
const EVERY = { flags: 14, wash: 19, stall: 17, odds: 9 };
/** By weight what lies at the edge of an alley. */
const ODDS = ['crate', 'chair', 'trash', 'barrel', 'table', 'chair', 'crate', 'bamboo', 'tin'];

/**
 * @param {import('../ground.js').Ground} ground @param {import('../scatter.js').Building[]} buildings
 * @param {{ circles: import('../scatter.js').Circle[], boxes: import('../scatter.js').Box[], solidBoxes: import('../scatter.js').Box[], lights: import('../scatter.js').BakeLight[] }} into
 * @returns {{ life: import('../street-life.js').PlacedLife[], clutter: import('../clutter.js').ClutterPlace[] }}
 */
export function placeTala(ground, buildings, into) {
  const quarter = findQuarter('tala');
  const roads = ground.roads.roads.filter((r) => r.def.tight && r.surface !== 'wood');
  if (!quarter || !roads.length) return { life: [], clutter: [] };
  const homes = buildings.filter(isTalaHome);
  const homeBy = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => homes.some((b) => Math.hypot(b.x - x, b.z - z) < r);
  const [hill, field] = [quarter.keep[0], quarter.keep[1]];
  const avenue = /** @type {import('../roads.js').Road} */ (ground.roads.byId.get('tala-ave'));
  const facing = (/** @type {number} */ x, /** @type {number} */ z) => {
    const h = avenue.path.nearest(x, z);
    return Math.atan2(h.x - x, h.z - z);
  };
  const level = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => Math.max(...[[0, 0], [r, r], [r, -r], [-r, r], [-r, -r]].map(([dx, dz]) => ground.hf.at(x + dx, z + dz)));
  const extraLife = [
    church({ x: hill[0], y: level(hill[0], hill[1], 3), z: hill[1], yaw: facing(hill[0], hill[1]), seed: 71 }),
    court({ x: field[0], y: level(field[0], field[1], 5), z: field[1], yaw: facing(field[0], field[1]) + Math.PI / 2, seed: 72 }),
  ];

  return placeQuarter(ground, buildings, quarter, into, {
    seed: 0x7a1a,
    roads,
    extraLife,
    strings: {
      every: (road) => (!road.def.alley ? EVERY.flags : EVERY.wash),
      make: ({ x, y, z, yaw, hw, seed, road }) => {
        const wide = !road.def.alley;
        if (wide) return banderitas({ x, y, z, yaw, hw, seed });
        const tx = Math.sin(yaw);
        const tz = Math.cos(yaw);
        if (homeBy(x + tz * 7, z - tx * 7, 5) && homeBy(x - tz * 7, z + tx * 7, 5)) return laundry({ x, y, z, yaw, hw, seed });
        return null;
      },
    },
    clutter: {
      every: (road) => (!road.def.alley ? EVERY.stall : EVERY.odds),
      inset: (road) => (!road.def.alley ? 0.75 : 0.35),
      pick: (rng, road) => (!road.def.alley ? (rng.chance(0.55) ? 'stall' : rng.chance(0.5) ? 'cart' : 'neon') : rng.pick(ODDS)),
    },
  });
}
