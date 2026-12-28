/**
 * The house with the screen on HANBIT's corner and HANBIT SQUARE beside it, where racers meet (pure): where they stand, what is solid, what shines.
 * `src/world/build-screen.js` draws them, `StreetRaces.startMeet` starts the race.
 */

import { QUARTERS } from './design.mjs';

/** The drum: its radius, how high its floors, its roof and its mast go (m). `panel` is the bent screen, `arc` half of its angle. */
export const TOWER = { r: 9.3, lobby: 4.6, body: 19.4, top: 25.4, mast: 33, panel: { r: 9.45, y0: 7.4, y1: 15.4, arc: 0.755 } };
/** Where the five cars of the crew stand on the square: meters along the road and away from it, and how far each is turned. */
const BAYS = [[-10.6, 1.4, 0.3], [-5.4, 2.4, 0.16], [0, 2.8, 0], [5.4, 2.4, -0.16], [10.6, 1.4, -0.3]];
export const BAY = { w: 2.5, l: 5.2 };
/** The crew's cars, all of them bodies of their own. */
export const CREW = ['rv-rotary', 'rv-boxer', 'rv-wide', 'rv-v8drift', 'rv-roadster'];
const PINK = [2.5, 0.5, 1.7];
const CYAN = [0.4, 1.9, 2.5];

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number }} Spot
 * @typedef {{
 *   x: number, y: number, z: number, yaw: number,
 *   square: { x: number, y: number, z: number, yaw: number, hw: number, hd: number, rise: number },
 *   bays: Spot[], crew: string[], masts: { x: number, y: number, z: number, yaw: number, h: number }[],
 *   circles: import('../scatter.js').Circle[], lights: import('../scatter.js').BakeLight[],
 * }} ScreenPlace
 */

/** @param {import('../ground.js').Ground} ground @returns {ScreenPlace | null} */
export function placeScreen(ground) {
  const quarter = QUARTERS.find((q) => q.id === 'hanbit');
  const pad = ground.aprons.find((a) => a.id === 'meet-hanbit');
  if (!quarter || !pad) return null;
  const [x, z] = quarter.keep[0];
  // It looks at the crossing before it, up CHUO-DORI and down the street beside it.
  const road = pad.road.path;
  const cross = road.sample(road.nearest(-1737, 1684).s);
  const yaw = Math.atan2(cross.x - x, cross.z - z);
  let y = -Infinity;
  for (let k = 0; k < 12; k++) y = Math.max(y, ground.at(x + Math.sin((k / 6) * Math.PI) * TOWER.r, z + Math.cos((k / 6) * Math.PI) * TOWER.r).h);

  const at = (/** @type {number} */ u, /** @type {number} */ v) => {
    const [px, pz] = [pad.cx + pad.ux * u + pad.vx * v, pad.cz + pad.uz * u + pad.vz * v];
    return { x: px, y: ground.at(px, pz).h, z: pz };
  };
  const out = Math.atan2(-pad.vx, -pad.vz);
  const bays = BAYS.map(([u, v, turn]) => ({ ...at(u, v), yaw: out + turn }));
  const masts = [-1, 1].map((side) => ({ ...at(side * (pad.hw - 1.6), pad.hd - 1.6), yaw: out, h: 9.5 }));
  const ahead = (/** @type {number} */ r, /** @type {number} */ turn) => ({ x: x + Math.sin(yaw + turn) * r, z: z + Math.cos(yaw + turn) * r });
  return {
    x, y, z, yaw,
    square: { x: pad.cx, y: pad.h, z: pad.cz, yaw: out, hw: pad.hw, hd: pad.hd, rise: pad.rise },
    bays, masts, crew: CREW,
    circles: [
      { x, z, r: TOWER.r, y0: y - 3, y1: y + TOWER.top },
      ...masts.map((m) => ({ x: m.x, z: m.z, r: 0.35, y0: m.y - 1, y1: m.y + m.h })),
    ],
    lights: [
      { ...ahead(17, 0), y: y + 9, c: [1.9, 1.5, 2.6], range: 30, spot: 0 },
      { ...ahead(12, 1.15), y: y + 5, c: PINK, range: 17, spot: 0 },
      { ...ahead(12, -1.15), y: y + 5, c: CYAN, range: 17, spot: 0 },
      ...masts.map((m) => ({ x: m.x - pad.vx * 3.4, y: m.y + m.h - 0.6, z: m.z - pad.vz * 3.4, c: [5.2, 5.0, 5.4], range: 27, spot: 0 })),
      ...bays.map((b, k) => ({ x: b.x, y: b.y + 0.35, z: b.z, c: k % 2 ? CYAN : PINK, range: 4.6, spot: 0 })),
    ],
  };
}
