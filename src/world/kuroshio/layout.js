/**
 * Authored data for Kuroshio Coast: an 8 km map running SW to NE along the open Pacific coast,
 * with Hoshi Island offshore, three long parallel corridors (`kuroshio`, `tani`, `touge`),
 * connecting rungs (`ohashi`, `umi`, `yama`, `dam`, `mori`), nine gravel shortcuts and five jumps.
 * No main road is a ring. Pure data plus road generators.
 */

import { Path } from '../spline.js';
import { dualCarriageway, pathCrossing, diamond } from '../roadgen.js';
import { cityStreets } from '../citygen.js';
import { inland } from '../island.js';
import { heading, biarc } from '../merge.js';

export { COAST, ISLANDS } from './coast.js';

export const SEED = 0x51a7c0;
export const WORLD_HALF = 4000;
export const WATER_LEVEL = 0;

/** The mountain reservoir dam basin in the north-west. */
export const LAKES = [{ id: 'reservoir', name: 'KUROSHIO DAM', x: -900, z: -1500, r: 260 }];
/** Legacy sea reference for code that still reads `SEA`. */
export const SEA = { z: 3600, xMax: 4000 };

/** Port city bounds in the south-west, around [-2300, 2100]. */
export const CITY = { x0: -3150, x1: -1550, z0: 1550, z1: 2800 };

/**
 * @typedef {import('../layout.js').RoadDef & { shortcut?: boolean }} RoadDef
 * @typedef {import('../layout.js').Lot} Lot
 * @typedef {import('../layout.js').Zone} Zone
 */

/** Nearest point on a polyline path to [x, z]. @param {Path} path @param {number} x @param {number} z */
function onPath(path, x, z) {
  const q = path.sample(path.nearest(x, z).s);
  return [q.x, q.z];
}

/**
 * Point pulled back from a road centerline by `inset` meters along the approach direction, so a
 * gravel shortcut meets the asphalt edge cleanly instead of painting over the tarmac.
 * @param {Path} path @param {number} x @param {number} z @param {number[]} from @param {number} inset
 */
function edgeOf(path, x, z, from, inset) {
  const q = path.sample(path.nearest(x, z).s);
  const dx = from[0] - q.x;
  const dz = from[1] - q.z;
  const l = Math.hypot(dx, dz) || 1;
  return [q.x + (dx / l) * inset, q.z + (dz / l) * inset];
}

/**
 * Samples a polyline into [x, z, h] points interpolated linearly from `hStart` to `hEnd` (or via `hAt(s, len)`).
 * @param {Path} path @param {(s: number, len: number) => number} hAt @param {number} [step]
 * @returns {number[][]}
 */
function profileOf(path, hAt, step = 40) {
  /** @type {number[][]} */
  const out = [];
  for (let s = 0; s < path.length; s += step) {
    const q = path.sample(s);
    out.push([Math.round(q.x), Math.round(q.z), Math.round(hAt(s, path.length) * 10) / 10]);
  }
  const end = path.sample(path.length);
  out.push([Math.round(end.x), Math.round(end.z), Math.round(hAt(path.length, path.length) * 10) / 10]);
  return out;
}

/**
 * Builds a switchback climb between `a` and `b` containing `count` 180-degree hairpins of
 * circular radius `radius`, each leg swinging `amp` meters from the centerline.
 * @param {number[]} a @param {number[]} b @param {number} count @param {number} amp @param {number} radius
 * @returns {number[][]}
 */
function switchbacks(a, b, count, amp, radius) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const tx = dx / len;
  const tz = dz / len;
  const nx = -tz;
  const nz = tx;
  /** @type {number[][]} */
  const pts = [];
  const step = len / (count + 1);
  for (let i = 0; i < count; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const base = (i + 1) * step;
    const cx = a[0] + tx * base + nx * sign * amp;
    const cz = a[1] + tz * base + nz * sign * amp;
    for (let k = 0; k <= 6; k++) {
      const ang = (k / 6) * Math.PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      pts.push([
        Math.round((cx + nx * sign * radius * sa - tx * radius * ca) * 10) / 10,
        Math.round((cz + nz * sign * radius * sa - tz * radius * ca) * 10) / 10,
      ]);
    }
  }
  return pts;
}

const KUROSHIO_PTS = [
  [-3300, 3050],
  [-2900, 2900],
  [-2300, 2650],
  [-1500, 2250],
  [-700, 1750],
  [0, 1450],
  [700, 950],
  [1150, 300],
  [1500, -400],
  [2050, -1100],
  [2500, -1900],
  [2900, -2600],
  [3150, -3000],
];

const C1_HW = 5.6;
const C1_MEDIAN = 3.2;

const C1 = /** @type {RoadDef[]} */ (dualCarriageway(KUROSHIO_PTS, {
  id: 'c1',
  name: 'KUROSHIO EXPRESSWAY',
  surface: 'asphalt',
  hw: C1_HW,
  median: C1_MEDIAN,
  closed: false,
  priority: 3.2,
  smooth: 90,
  cls: 'expressway',
  lanes: 3,
  limit: 110,
  lines: 'lanes',
  maxGrade: 0.05,
}));
C1[0].lamps = [{ all: true, every: 52, side: -1, offset: C1_HW + C1_MEDIAN / 2 }];
const CITY_VIADUCT = [{ at: [-2400, 2690], height: 11, half: 880, flat: 620 }];
C1[0].lifts = CITY_VIADUCT;
C1[1].lifts = CITY_VIADUCT;

const C1F = new Path(C1[0].points, { closed: false, step: 2 });
const C1R = new Path(C1[1].points, { closed: false, step: 2 });

/**
 * Smooth U-turn bulb linking one carriageway end to the other so the expressway has no dead ends.
 * @param {string} id @param {string} name @param {Path} fromPath @param {string} fromId
 * @param {Path} toPath @param {string} toId @param {number} swing
 * @returns {RoadDef}
 */
function turnaround(id, name, fromPath, fromId, toPath, toId, swing) {
  const fEnd = fromPath.sample(fromPath.length);
  const tStart = toPath.sample(0);
  const p0 = [fEnd.x, fEnd.z];
  const d0 = [fEnd.tx, fEnd.tz];
  const p1 = [tStart.x, tStart.z];
  const d1 = [tStart.tx, tStart.tz];
  const mid = [
    (p0[0] + p1[0]) / 2 + (d0[0] - d1[0]) * 0.5 * swing,
    (p0[1] + p1[1]) / 2 + (d0[1] - d1[1]) * 0.5 * swing,
  ];
  const midDir = heading(p0, p1);
  const points = [p0, ...biarc(p0, d0, mid, midDir, 6), ...biarc(mid, midDir, p1, d1, 6)];
  return {
    id,
    name,
    surface: 'asphalt',
    hw: 4.0,
    priority: 3.0,
    smooth: 40,
    cls: 'ramp',
    lanes: 2,
    limit: 50,
    lines: 'lanes',
    oneway: true,
    maxGrade: 0.06,
    points,
    link: {
      from: { id: fromId, s: fromPath.length },
      to: { id: toId, s: 0 },
    },
  };
}

const C1_TURN_W = turnaround('c1-turn-w', 'MINATO TURNAROUND', C1R, 'c1-r', C1F, 'c1-f', 75);
const C1_TURN_E = turnaround('c1-turn-e', 'CAPE LIGHTHOUSE TURN', C1F, 'c1-f', C1R, 'c1-r', 70);
const turnWPath = new Path(C1_TURN_W.points, { step: 2 });
const turnEPath = new Path(C1_TURN_E.points, { step: 2 });
const turnWApex = turnWPath.sample(turnWPath.length / 2);
const turnEApex = turnEPath.sample(turnEPath.length / 2);

/**
 * The coastal waterfront road in the SW linking the port city turnaround apex under the elevated
 * expressway to the south end of `tani`.
 */
const MINATO_QUAY_PTS = [
  [-3050, 2650],
  [-3050, 3050],
  [-2450, 2790],
  [-1950, 2590],
  [-1410, 2370],
];

/** The fishing-town waterfront road linking `tani` east, `touge` east, and the lighthouse cape. */
const GYOKO_PTS = [
  [2190, -1045],
  [2420, -1420],
  [2720, -1870],
];

/**
 * Coastal ridge road from `touge` east past the cape headland to the lighthouse turnaround apex,
 * keeping the NE end of the expressway on a loop rather than a single stub.
 */
const CAPE_RIDGE_PTS = [
  [2250, -2000],
  [2540, -2420],
  [2920, -2840],
  [turnEApex.x, turnEApex.z],
];

/** The mountain pass (`kuro` for compatibility with rally and drive.js) with 10 real hairpins. */
const TOUGE_PTS = [
  [-2500, 1200],
  [-2640, 920],
  ...switchbacks([-2640, 860], [-2440, 260], 6, 130, 16),
  [-2350, 150],
  [-2560, -150],
  [-2420, -350],
  ...switchbacks([-2420, -400], [-2020, -1520], 4, 125, 16),
  [-1920, -1680],
  [-1700, -1950],
  [-1300, -2350],
  [-700, -2500],
  [-100, -2300],
  [500, -2550],
  [1100, -2350],
  [1700, -2150],
  [2250, -2000],
  [2500, -1900],
  [2720, -1870],
];

const tougePath = new Path(TOUGE_PTS, { step: 2 });
const summitHit = tougePath.nearest(-1700, -1950).s;
const tougeFlatHit = tougePath.nearest(2250, -2000).s;

/** @param {number} s @param {number} len */
function tougeHeight(s, len) {
  if (s <= summitHit) return 18 + (320 - 18) * (s / Math.max(1, summitHit));
  if (s <= tougeFlatHit) return 320 + (6.0 - 320) * ((s - summitHit) / Math.max(1, tougeFlatHit - summitHit));
  return 6.0;
}
export const PASS_PROFILE = profileOf(tougePath, tougeHeight, 40);

const ARTERIAL = {
  surface: 'asphalt',
  hw: 5.0,
  priority: 2.8,
  smooth: 70,
  cls: /** @type {const} */ ('arterial'),
  lanes: 2,
  limit: 80,
  lines: /** @type {const} */ ('center'),
  maxGrade: 0.08,
};
const LIFT_OVER = { height: 7.4, half: 230, flat: 60 };

/** The valley road: rice plain on the west, shrine mid-valley, cedar forest east. */
const TANI_PTS = [
  [-1410, 2370],
  [-1500, 2250],
  [-1500, 1750],
  [-1150, 1150],
  [-650, 550],
  [-250, -150],
  [300, -800],
  [1050, -1200],
  [2050, -1100],
  [2190, -1045],
];
const taniPath = new Path(TANI_PTS, { step: 2 });

/** The great bridge to Hoshi Island, extended inland to `tani` so there is no dead end. */
const OHASHI_PTS = [
  onPath(taniPath, -50, -380),
  [220, 320],
  [460, 770],
  [700, 950],
  [1150, 1250],
  [1650, 1450],
];

/** Low causeway from Hoshi Island back to the coast and inland to `tani`. */
const UMI_PTS = [
  [1650, 1450],
  [1900, 950],
  [1850, 350],
  [1500, -400],
  [1260, -820],
  onPath(taniPath, 1050, -1200),
];

export const BRIDGE_PATH = OHASHI_PTS.slice(3);
export const CAUSEWAY_PATH = UMI_PTS.slice(0, 4);

/** Pass-to-valley rung. */
const YAMA_PTS = [
  onPath(tougePath, -2350, 150),
  [-1500, 100],
  [-900, -50],
  onPath(taniPath, -250, -150),
];
const yamaPath = new Path(YAMA_PTS, { step: 2 });
const yamaH0 = tougeHeight(tougePath.nearest(-2350, 150).s, tougePath.length);
export const YAMA_PROFILE = profileOf(yamaPath, (s, len) => yamaH0 + (12 - yamaH0) * (s / len), 40);

/**
 * Summit down past the reservoir to the valley, staying clear of `kuro` on exit and winding
 * enough across the slope to hold under 9 % grade over the 300 m drop.
 */
const DAM_PTS = [
  onPath(tougePath, -1700, -1950),
  [-1580, -1720],
  [-1420, -1840],
  [-1300, -1600],
  [-1560, -1480],
  [-1340, -1220],
  [-1680, -1160],
  [-1360, -980],
  [-1020, -1100],
  [-700, -1000],
  [-490, -580],
  onPath(taniPath, -250, -150),
];
const damPath = new Path(DAM_PTS, { step: 2 });
const damResS = damPath.nearest(-1020, -1100).s;
export const DAM_PROFILE = profileOf(damPath, (s, len) => {
  if (s <= damResS) return 320 + (14 - 320) * (s / Math.max(1, damResS));
  return 14 + (12 - 14) * ((s - damResS) / Math.max(1, len - damResS));
}, 40);

/** Forest rung from ridge to valley. */
const MORI_PTS = [
  onPath(tougePath, 500, -2550),
  [360, -2220],
  [760, -1980],
  [650, -1720],
  [920, -1460],
  onPath(taniPath, 1050, -1200),
];
const moriPath = new Path(MORI_PTS, { step: 2 });
const moriH0 = tougeHeight(tougePath.nearest(500, -2550).s, tougePath.length);
export const MORI_PROFILE = profileOf(moriPath, (s, len) => moriH0 + (12 - moriH0) * (s / len), 40);

/** Port city frame roads linking `c1-turn-w` apex, the four districts, `touge` and `tani`. */
const PORT_AVE_PTS = [
  [turnWApex.x, turnWApex.z],
  [-3050, 2650],
  [-2600, 2200],
  [-2520, 1700],
  [-2500, 1200],
];
const portAvePath = new Path(PORT_AVE_PTS, { step: 2 });
const BAY_DORI_PTS = [
  onPath(portAvePath, -3050, 2650),
  [-2450, 2320],
  [-1900, 2020],
  onPath(taniPath, -1500, 1750),
];
const HILL_RD_PTS = [
  onPath(portAvePath, -2600, 2200),
  [-2100, 1880],
  onPath(taniPath, -1500, 1750),
];
const CITY_RING_PTS = [
  onPath(portAvePath, -2520, 1700),
  [-2860, 1620],
  [-3060, 1980],
  [-3080, 2400],
  onPath(portAvePath, -3050, 2650),
];

const c1Center = new Path(KUROSHIO_PTS, { closed: false, step: 2 });
const xTaniW = pathCrossing(c1Center, 'x', -1500);
const xOhashi = pathCrossing(c1Center, 'x', 700);
const xUmi = pathCrossing(c1Center, 'z', -400);
const xTaniE = pathCrossing(c1Center, 'x', 2050);
const xTougeE = pathCrossing(c1Center, 'x', 2500);

/** @type {RoadDef[]} */
const TANI = [{
  ...ARTERIAL,
  id: 'tani',
  name: 'TANI VALLEY ROAD',
  lifts: [
    { at: [xTaniW.x, xTaniW.z], ...LIFT_OVER },
    { at: [xTaniE.x, xTaniE.z], ...LIFT_OVER },
  ],
  bumps: [
    { at: [-900, 850], height: 1.7, half: 22 },
    { at: [680, -1000], height: 1.7, half: 22 },
  ],
  lamps: [{ from: [-1500, 2250], to: [-1150, 1150], every: 46 }],
  points: TANI_PTS,
}];

/** @type {RoadDef[]} */
const KURO = [{
  surface: 'asphalt',
  hw: 4.4,
  priority: 2.6,
  smooth: 28,
  cls: 'mountain',
  lanes: 2,
  limit: 55,
  lines: 'center',
  maxGrade: 0.088,
  id: 'kuro',
  name: 'TOUGE PASS',
  lifts: [{ at: [xTougeE.x, xTougeE.z], height: 7.4, half: 130, flat: 34 }],
  points: TOUGE_PTS,
}];

/** @type {RoadDef[]} */
const OHASHI = [{
  ...ARTERIAL,
  id: 'ohashi',
  name: 'OHASHI GREAT BRIDGE',
  limit: 90,
  maxGrade: 0.06,
  lifts: [
    { at: [xOhashi.x, xOhashi.z], ...LIFT_OVER },
    { at: [1150, 1250], height: 15.0, half: 430, flat: 160 },
  ],
  bumps: [{ at: [1080, 1200], height: 1.8, half: 24 }],
  points: OHASHI_PTS,
}];

/** @type {RoadDef[]} */
const UMI = [{
  ...ARTERIAL,
  id: 'umi',
  name: 'UMI CAUSEWAY',
  hw: 4.6,
  limit: 90,
  maxGrade: 0.06,
  lifts: [
    { at: [xUmi.x, xUmi.z], ...LIFT_OVER },
    { at: [1870, 560], height: 5.2, half: 960, flat: 1320 },
  ],
  bumps: [{ at: [1875, 620], height: 1.6, half: 22 }],
  points: UMI_PTS,
}];

/** @type {RoadDef[]} */
const YAMA = [{
  surface: 'asphalt',
  hw: 4.2,
  priority: 2.7,
  smooth: 45,
  cls: 'mountain',
  lanes: 2,
  limit: 65,
  lines: 'center',
  maxGrade: 0.085,
  id: 'yama',
  name: 'YAMA RIDGE ROAD',
  bumps: [{ at: [-1200, 25], height: 1.6, half: 22 }],
  points: YAMA_PTS,
}];

/** @type {RoadDef[]} */
const DAM = [{
  surface: 'asphalt',
  hw: 4.2,
  priority: 2.7,
  smooth: 40,
  cls: 'mountain',
  lanes: 2,
  limit: 60,
  lines: 'center',
  maxGrade: 0.095,
  id: 'dam',
  name: 'DAM ROAD',
  points: DAM_PTS,
}];

/** @type {RoadDef[]} */
const MORI = [{
  surface: 'asphalt',
  hw: 4.0,
  priority: 2.7,
  smooth: 40,
  cls: 'mountain',
  lanes: 2,
  limit: 65,
  lines: 'center',
  maxGrade: 0.092,
  id: 'mori',
  name: 'MORI FOREST ROAD',
  points: MORI_PTS,
}];

const CITY_ARTERIAL = { ...ARTERIAL, hw: 5.8, lanes: 4, limit: 60, walk: 0, priority: 2.75 };
/** @type {RoadDef[]} */
const CITY_FRAME = [
  { ...CITY_ARTERIAL, id: 'port-ave', name: 'PORT AVE', points: PORT_AVE_PTS, lamps: [{ all: true, every: 46 }] },
  { ...CITY_ARTERIAL, id: 'bay-dori', name: 'BAY-DORI', points: BAY_DORI_PTS, lamps: [{ all: true, every: 46 }] },
  { ...CITY_ARTERIAL, id: 'hill-rd', name: 'HILL ROAD', hw: 5.0, lanes: 2, points: HILL_RD_PTS, lamps: [{ all: true, every: 46 }] },
  { ...ARTERIAL, id: 'city-ring', name: 'WEST LOOP', hw: 4.6, priority: 2.7, points: CITY_RING_PTS },
  { ...ARTERIAL, id: 'minato-quay', name: 'MINATO QUAY', hw: 4.4, priority: 2.7, points: MINATO_QUAY_PTS },
  { ...ARTERIAL, id: 'gyoko-rd', name: 'GYOKO HARBOR ROAD', hw: 4.2, priority: 2.7, points: GYOKO_PTS },
  { ...ARTERIAL, id: 'cape-ridge', name: 'CAPE RIDGE ROAD', hw: 4.0, priority: 2.7, maxGrade: 0.09, points: CAPE_RIDGE_PTS },
];

const OVERPASSES = [
  { road: TANI[0], cross: xTaniW, reach: 145, before: 215 },
  { road: OHASHI[0], cross: xOhashi, reach: 160, before: 225 },
  { road: UMI[0], cross: xUmi, reach: 160, before: 225 },
  { road: TANI[0], cross: xTaniE, reach: 145, before: 215 },
  { road: KURO[0], cross: xTougeE, reach: 155, before: 210 },
];

const interchanges = /** @type {RoadDef[]} */ (OVERPASSES.flatMap(({ road, cross, reach, before }, idx) =>
  diamond({
    id: `${road.id}${idx > 0 && road.id === 'tani' ? 'e' : ''}-ramp`,
    arterial: new Path(road.points, { step: 2 }),
    cross: [cross.x, cross.z],
    fwd: C1F,
    rev: C1R,
    hw: 3.7,
    carriageHw: C1_HW,
    reach,
    before,
    ids: { arterial: road.id, fwd: 'c1-f', rev: 'c1-r' },
    base: {
      surface: 'asphalt',
      hw: 3.7,
      priority: 2.9,
      smooth: 75,
      maxGrade: 0.075,
      cls: 'ramp',
      lanes: 1,
      limit: 55,
      lines: 'none',
      name: 'KUROSHIO RAMP',
    },
  })
));

const SHORTCUT = {
  surface: 'gravel',
  hw: 3.4,
  priority: 2.35,
  smooth: 25,
  cls: /** @type {const} */ ('forest'),
  lanes: 2,
  limit: 70,
  lines: /** @type {const} */ ('none'),
  maxGrade: 0.14,
  shortcut: true,
};
const bayPath = new Path(BAY_DORI_PTS, { step: 2 });
const hillPath = new Path(HILL_RD_PTS, { step: 2 });

/** @type {RoadDef[]} */
const SHORTCUTS = [
  { ...SHORTCUT, id: 'sc-harbor', name: 'OLD DOCK TRACK', points: [edgeOf(portAvePath, -2550, 1950, [-2100, 1750], 11.2), [-2100, 1750], edgeOf(taniPath, -1350, 1450, [-2100, 1750], 10.6)] },
  { ...SHORTCUT, id: 'sc-rice', name: 'RICE DIKE SHORTCUT', points: [edgeOf(taniPath, -1150, 1150, [-1250, 620], 10.4), [-1250, 620], edgeOf(yamaPath, -1200, 30, [-1250, 620], 9.2)] },
  { ...SHORTCUT, id: 'sc-shrine', name: 'SHRINE LANE', points: [edgeOf(taniPath, -650, 550, [-780, 140], 10.2), [-780, 140], edgeOf(yamaPath, -820, -60, [-780, 140], 9.2)] },
  { ...SHORTCUT, id: 'sc-dam-ridge', name: 'SPILLWAY TRAIL', points: [edgeOf(yamaPath, -900, -50, [-840, -560], 9.2), [-840, -560], edgeOf(damPath, -700, -1000, [-840, -560], 9.2)] },
  { ...SHORTCUT, id: 'sc-cedar', name: 'CEDAR LOGGING TRACK', points: [edgeOf(damPath, -540, -690, [-180, -960], 9.2), [-180, -960], edgeOf(taniPath, 300, -800, [-180, -960], 10.2)] },
  { ...SHORTCUT, id: 'sc-mori-west', name: 'TIMBER CUT', points: [edgeOf(taniPath, 420, -860, [520, -1250], 10.8), [520, -1250], edgeOf(moriPath, 760, -1580, [520, -1250], 9.2)] },
  { ...SHORTCUT, id: 'sc-mori-east', name: 'RIDGE FIRE TRACK', points: [edgeOf(moriPath, 760, -1980, [1100, -2100], 9.2), [1100, -2100], edgeOf(tougePath, 1500, -2220, [1100, -2100], 10.6)] },
  { ...SHORTCUT, id: 'sc-fishing', name: 'FISHERMAN TRACK', points: [edgeOf(tougePath, 1700, -2150, [1820, -1620], 9.6), [1820, -1620], edgeOf(taniPath, 1680, -1140, [1820, -1620], 10.2)] },
  { ...SHORTCUT, id: 'sc-port-back', name: 'BACKYARD CUT', points: [edgeOf(bayPath, -2450, 2320, [-2280, 2060], 11.4), [-2280, 2060], edgeOf(hillPath, -2100, 1880, [-2280, 2060], 11.0)] },
];

const C1_TOLL_AT = pathCrossing(c1Center, 'x', -350);
/** @type {{ id: string, name: string, x: number, z: number, s: number, yaw: number, fee: number, road: string }[]} */
export const TOLLS = [
  {
    id: 'toll-bay',
    name: 'KUROSHIO TOLL',
    x: C1_TOLL_AT.x,
    z: C1_TOLL_AT.z,
    s: C1_TOLL_AT.s,
    yaw: Math.atan2(C1_TOLL_AT.tx, C1_TOLL_AT.tz),
    fee: 600,
    road: 'c1',
  },
];

export const PLAZA_ISLAND = 1.3;
for (const t of TOLLS) {
  for (const def of C1) {
    const lanes = def.lanes || 3;
    (def.widen ||= []).push({ x: t.x, z: t.z, by: (lanes * (PLAZA_ISLAND + 0.35)) / 2 });
  }
}

/** @type {Lot[]} */
export const LOTS = [
  { id: 'police', kind: 'police', model: 'police_hq', name: 'KUROSHIO POLICE HQ', sign: 'KUROSHIO POLICE', road: 'tani', near: [-900, 860], side: 'right', w: 140, d: 110 },
  { id: 'garage-port', kind: 'garage', model: 'garage', name: 'PORT WORKS', sign: 'PORT WORKS', road: 'port-ave', near: [-2510, 1520], side: 'left', w: 34, d: 32 },
  { id: 'hideout-dam', kind: 'hideout', model: 'hideout', name: 'CEDAR SHED', road: 'tani', near: [660, -980], side: 'left', w: 48, d: 40 },
];
const lotDefs = [...TANI, ...CITY_FRAME];
export const LOT_ROADS = lotDefs.map((d) => d.id);
export const LOT_MARGIN = 14;

/** @param {Lot} lot */
function lotRect(lot) {
  const def = /** @type {RoadDef} */ (lotDefs.find((d) => d.id === lot.road));
  const path = new Path(def.points, { closed: !!def.closed, step: 2 });
  const q = path.sample(path.nearest(lot.near[0], lot.near[1]).s);
  const sign = lot.side === 'left' ? 1 : -1;
  const vx = q.tz * sign;
  const vz = -q.tx * sign;
  const off = def.hw + (def.walk || 0) + 0.4 + lot.d / 2;
  return { cx: q.x + vx * off, cz: q.z + vz * off, ux: q.tx, uz: q.tz, vx, vz, hw: lot.w / 2, hd: lot.d / 2 };
}
const lotRects = LOTS.map(lotRect);
/** @param {number} x @param {number} z */
const onLot = (x, z) => lotRects.some((r) => {
  const dx = x - r.cx;
  const dz = z - r.cz;
  return Math.abs(dx * r.ux + dz * r.uz) < r.hw + LOT_MARGIN && Math.abs(dx * r.vx + dz * r.vz) < r.hd + LOT_MARGIN;
});

/** Four port-city districts for the greybox. */
export const DISTRICTS = [
  { id: 'downtown', name: 'MINATO DOWNTOWN', center: [-2250, 2220], angle: 0.48, spacing: [160, 145], bend: 6, breaks: 0.25,
    inside: (x, z) => x > -2620 && x < -1750 && z > 1880 && z < 2520 && inland(x, z) > 80 },
  { id: 'oldtown', name: 'OLD TOWN', center: [-2750, 2320], angle: -0.25, spacing: [170, 150], bend: 12, breaks: 0.35, hw: 3.9, walk: 1.6,
    inside: (x, z) => x > -3080 && x <= -2620 && z > 1950 && z < 2680 && inland(x, z) > 80 },
  { id: 'port', name: 'KUROSHIO PORT', center: [-1980, 2500], angle: 0.42, spacing: [190, 140], bend: 5, breaks: 0.3, hw: 4.5, walk: 1.2,
    inside: (x, z) => x > -2450 && x < -1600 && z >= 2520 && z < 2760 && inland(x, z) > 55 },
  { id: 'hills', name: 'WEST HILLS', center: [-2420, 1700], angle: 0.15, spacing: [175, 150], bend: 16, breaks: 0.4, hw: 3.9, walk: 1.6,
    inside: (x, z) => x > -2880 && x < -1700 && z > 1520 && z <= 1880 },
];

/**
 * Greybox leaves generated local city streets empty so every road end meets another road and
 * road seams stay minimal; phase 3 fills the four districts cleanly inside the frame.
 * @type {RoadDef[]}
 */
const STREETS = [];

/**
 * @param {number} x @param {number} z
 * @returns {'downtown' | 'midtown' | 'residential' | 'port' | 'industrial' | null}
 */
export function cityStyle(x, z) {
  if (x > -2620 && x < -1750 && z > 1880 && z < 2520) return 'downtown';
  if (x > -3080 && x <= -2620 && z > 1950 && z < 2680) return 'midtown';
  if (x > -2450 && x < -1600 && z >= 2520 && z < 2760) return 'port';
  if (x > -2880 && x < -1700 && z > 1520 && z <= 1880) return 'residential';
  if (Math.hypot(x - 1900, z - -950) < 300) return 'residential';
  return null;
}

/** @type {RoadDef[]} */
export const ROADS = [
  ...C1,
  C1_TURN_W,
  C1_TURN_E,
  ...TANI,
  ...KURO,
  ...OHASHI,
  ...UMI,
  ...YAMA,
  ...DAM,
  ...MORI,
  ...CITY_FRAME,
  ...STREETS,
  ...interchanges,
  ...SHORTCUTS,
];

export const STATIONS = [
  { id: 'g1', name: 'KITSUNE OIL TANI', brand: 'kitsune', road: 'tani', near: [-650, 550], side: 'left', w: 54, d: 36 },
  { id: 'g2', name: 'HOSHI GAS PORT', brand: 'hoshi', road: 'port-ave', near: [-2520, 1750], side: 'left', w: 54, d: 36 },
];

/** @type {Record<string, string>} */
export const AREA_JP = {
  'KUROSHIO EXPRESSWAY': '黒潮高速',
  'KUROSHIO RAMP': '黒潮ランプ',
  'TANI VALLEY ROAD': '谷街道',
  'TOUGE PASS': '峠道',
  'OHASHI GREAT BRIDGE': '星島大橋',
  'UMI CAUSEWAY': '海道',
  'YAMA RIDGE ROAD': '山稜道路',
  'DAM ROAD': 'ダム道路',
  'MORI FOREST ROAD': '森街道',
  'MINATO TURNAROUND': '港折返し',
  'CAPE LIGHTHOUSE TURN': '岬灯台折返し',
  'CAPE RIDGE ROAD': '岬尾根道路',
  'WEST LOOP': '西環状道路',
  'PORT AVE': '港通り',
  'BAY-DORI': '湾通り',
  'HILL ROAD': '丘通り',
  'MINATO QUAY': '湊岸壁',
  'GYOKO HARBOR ROAD': '漁港道路',
  'KUROSHIO TOLL': '黒潮料金所',
  'MINATO CITY': '湊市',
  'FISHING TOWN': '漁町',
  'LIGHTHOUSE CAPE': '灯台岬',
  'HOSHI ISLAND': '星島',
  'KUROSHIO DAM': '黒潮ダム',
  'RICE PLAIN': '水田平野',
  'CEDAR FOREST': '杉林',
  'KUROSHIO COAST': '黒潮海岸',
};

/** @type {Zone[]} */
export const ZONES = [
  { id: 'city', name: 'MINATO CITY', kind: 'city', rect: CITY },
  { id: 'hoshi', name: 'HOSHI ISLAND', kind: 'coast', circle: { x: 1650, z: 1450, r: 460 } },
  { id: 'fishing', name: 'FISHING TOWN', kind: 'harbor', circle: { x: 1900, z: -950, r: 350 } },
  { id: 'cape', name: 'LIGHTHOUSE CAPE', kind: 'coast', circle: { x: 3150, z: -3000, r: 360 } },
  { id: 'reservoir', name: 'KUROSHIO DAM', kind: 'lake', circle: { x: -900, z: -1500, r: 340 } },
  { id: 'rice', name: 'RICE PLAIN', kind: 'forest', rect: { x0: -1450, x1: -200, z0: 0, z1: 1400 } },
  { id: 'forest', name: 'CEDAR FOREST', kind: 'forest', rect: { x0: 200, x1: 1650, z0: -2100, z1: -700 } },
  { id: 'pass', name: 'TOUGE PASS', kind: 'mountain', rect: { x0: -2900, x1: -1200, z0: -2650, z1: 1250 } },
];

export const RALLY = {
  id: 'kuro',
  name: 'TOUGE PASS TIME ATTACK',
  road: 'kuro',
  startS: 400,
  finishEndOffset: 250,
  checkpoints: 4,
  medals: { gold: 92, silver: 78, bronze: 64 },
  prize: { finish: 6000, bronze: 9000, silver: 14000, gold: 22000 },
};

export const ECONOMY = {
  startMoney: 15000,
  fuelPrice: 168,
  towCost: 5000,
  resetPenalty: 5,
};

export const TOWN = CITY;
export const LAKE = LAKES[0];
