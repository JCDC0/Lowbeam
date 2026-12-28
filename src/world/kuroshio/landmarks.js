/**
 * Where Kuroshio Coast's landmark models stand (`tools/blender/kuroshio_landmarks.py` makes them): the
 * places of `LANDMARKS` in `design.mjs`, with a model and a heading for each. Pure data;
 * `src/world/landmarks.js` finds the heights.
 */

import { LANDMARKS } from './design.mjs';

/** @param {string} id @returns {[number, number]} */
const at = (id) => /** @type {[number, number]} */ (/** @type {{ at: number[] }} */ (LANDMARKS.find((l) => l.id === id)).at);

const [lightX, lightZ] = at('lighthouse');
const [rockX, rockZ] = at('torii-rock');
const [westX, westZ] = at('bridge-tower-w');
const [eastX, eastZ] = at('bridge-tower-e');
const [weirX, weirZ] = at('intake');
const [lowX, lowZ] = at('ropeway');
const [highX, highZ] = /** @type {any} */ (LANDMARKS.find((l) => l.id === 'ropeway')).to;
const toSummit = Math.atan2(highX - lowX, highZ - lowZ);

/** The bridge towers were made for two lanes each way: this much farther apart their legs stand clear of three. */
export const TOWER_WIDE = 1.13;

/** @type {import('../landmarks.js').LandmarkDef[]} */
export const LANDMARK_MODELS = [
  // Its gate faces the end of the cape road, 40 m west.
  { model: 'kuro_lighthouse', x: lightX, z: lightZ, yaw: -1.35, y: 'ground', clear: 24 },
  { model: 'kuro_bridge_tower', x: westX, z: westZ, yaw: 'road', road: 'ohashi', y: 'water', wide: TOWER_WIDE, clear: 14 },
  { model: 'kuro_bridge_tower', x: eastX, z: eastZ, yaw: 'road', road: 'ohashi', y: 'water', wide: TOWER_WIDE, clear: 14 },
  // Square to the line from HAMA beach and the expressway.
  { model: 'kuro_torii_sea', x: rockX, z: rockZ, yaw: -2.72, y: 'ground', clear: 60 },
  { model: 'kuro_torii_road', x: 430, z: -775, yaw: 'road', road: 'tani', y: 'road', wide: 1.35, clear: 12 },
  // Three cranes along the pier's seaward edge, the stacks on the flat behind them.
  ...[-3000, -2930, -2860].map((x) => ({ model: 'kuro_crane', x, z: 3442, yaw: 0, y: /** @type {const} */ ('ground'), clear: 40 })),
  ...[-3000, -2976, -2952, -2928, -2904].flatMap((x, i) => [3285, 3312].map((z, k) => ({
    model: 'kuro_containers', x, z, yaw: (i + k) % 2 ? Math.PI : 0, y: /** @type {const} */ ('ground'), clear: 20,
  }))),
  // Moored off the beach at GYOKO, bows along the shore.
  { model: 'kuro_squid_boat', x: 2492, z: -1152, yaw: 0.12, y: 'water', clear: 12 },
  { model: 'kuro_squid_boat', x: 2498, z: -1106, yaw: -0.06, y: 'water', clear: 12 },
  { model: 'kuro_squid_boat', x: 2489, z: -1073, yaw: 3.0, y: 'water', clear: 12 },
  // OKUYAMA. On a yard x runs along the road and z away from it, both from its middle.
  { model: 'oku_ryokan', pad: 'ap-onsen', x: 0, z: 10, clear: 30 },
  { model: 'oku_lodge', pad: 'ap-lodge', x: 8, z: 12, clear: 18 },
  { model: 'oku_station', pad: 'ap-ropeway', x: 0, z: 12, yaw: toSummit, clear: 16 },
  { model: 'oku_station', x: highX, z: highZ, yaw: toSummit + Math.PI, y: 'ground', clear: 18 },
  { model: 'oku_shrine', pad: 'ap-shrine', x: 0, z: 12, clear: 20 },
  { model: 'oku_lookout', pad: 'ap-unkai', x: -12, z: 3.5, clear: 12 },
  { model: 'oku_dam', x: weirX, z: weirZ, yaw: -1.62, y: 239, clear: 10 },
  // The farmland.
  { model: 'farm_elevator', pad: 'ap-elevator', x: 0, z: 8, clear: 28 },
  { model: 'farm_market', pad: 'ap-market', x: 0, z: 9, clear: 22 },
];
