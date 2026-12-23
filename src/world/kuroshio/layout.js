/**
 * Authored layout for Kuroshio Coast, built strictly from `design.mjs` without altering any
 * coordinate, size, height or name. Pure data plus deterministic road generators.
 */

import * as D from './design.mjs';
import { Path } from '../spline.js';
import { diamond, dualCarriageway } from '../roadgen.js';
import { cityStreets, inPolygon } from '../citygen.js';
import { slipMeta } from '../merge.js';
import { inland } from '../island.js';

export { COAST, ISLANDS } from './coast.js';
export { LANDMARK_MODELS } from './landmarks.js';
export { placeHarbors } from './harbors.js';

export const SEED = D.MAP.seed;
export const WORLD_HALF = D.MAP.half;
export const WATER_LEVEL = D.MAP.waterLevel;

/** Water basins at sea level. */
export const LAKES = D.LAKES;
export const LAKE = LAKES[0];
/** Legacy sea bounds reference for modules that still read `SEA`. */
export const SEA = { z: 3600, xMax: 4000 };

export const CITY = D.CITY;
export const TOWN = CITY;
export const PLAZA_ISLAND = 1.3;
export const LOT_MARGIN = 14;
export const HAMLETS = D.HAMLETS;
export const CITY_HULL = D.CITY_HULL;
export const LANDMARKS = D.LANDMARKS;
export const STATIONS = D.STATIONS;
export const LOTS = D.LOTS;
export const APRONS = D.APRONS;
/** Fences keep the cars on the roads and the tracks (`fences.js`). */
export const FENCED = true;
/** City ground is paved this far from a street, meters; behind that it is open ground. */
export const TOWN_REACH = 46;
export const ZONES = D.ZONES;
/** The words on the expressway's gantries; an exit is named after its interchange. */
export const EXPRESSWAY_SIGNS = {
  line: D.EXPRESSWAY.jp,
  ways: { 'c1-f': { jp: '黒潮岬 方面', en: 'FOR KUROSHIO CAPE' }, 'c1-r': { jp: '湊市 方面', en: 'FOR MINATO CITY' } },
  areas: Object.fromEntries(D.INTERCHANGES.map((ic) => [ic.id, { jp: ic.jp, en: ic.name }])),
};

/**
 * @typedef {import('../layout.js').RoadDef & { shortcut?: boolean, jp?: string, elev?: number[][], why?: string, from?: string, to?: string }} RoadDef
 * @typedef {import('../layout.js').Lot} Lot
 * @typedef {import('../layout.js').Zone} Zone
 */

const START_STUB = 24;
const RAMP_HW = 3.7;
const RAMP_BASE = /** @type {const} */ ({
  surface: 'asphalt',
  hw: RAMP_HW,
  priority: 2.9,
  smooth: 75,
  maxGrade: 0.075,
  cls: 'ramp',
  lanes: 1,
  limit: 55,
  lines: 'none',
  name: 'KUROSHIO RAMP',
});
const SHORTCUT_BASE = /** @type {const} */ ({
  cls: 'forest',
  shortcut: true,
  priority: 2.35,
  smooth: 20,
  maxGrade: 0.14,
  lanes: 2,
  limit: 70,
  lines: 'none',
});
const STREET_BASE = /** @type {const} */ ({
  surface: 'asphalt',
  hw: 4,
  walk: 1.5,
  priority: 2.5,
  smooth: 24,
  cls: 'street',
  lanes: 2,
  limit: 40,
  lines: 'none',
  maxGrade: 0.098,
});

/** @param {number[][]} points */
const pathOf = (points) => new Path(points, { step: 2 });

/**
 * Resamples a carriageway at 36 m spacing with `startCut` and `endCut` trimmed from its ends
 * so each end meets the edge of its crossing road.
 * @param {RoadDef} def @param {number} startCut @param {number} endCut
 */
function trimEndings(def, startCut, endCut) {
  const path = pathOf(def.points);
  const span = path.length - startCut - endCut;
  const n = Math.max(2, Math.round(span / 36));
  /** @type {number[][]} */
  const out = [];
  for (let i = 0; i <= n; i++) {
    const q = path.sample(startCut + (span * i) / n);
    out.push([q.x, q.z]);
  }
  def.points = out;
}

/**
 * Builds the 24 m entry stub leading from a crossing road onto the start of a one-way carriageway.
 * @param {string} id @param {RoadDef} carriage @param {Path} carriagePath
 * @param {{ road: string }} end @param {Map<string, RoadDef>} roadById
 * @returns {RoadDef}
 */
function startStub(id, carriage, carriagePath, end, roadById) {
  const q = carriagePath.sample(0);
  const crossDef = /** @type {RoadDef} */ (roadById.get(end.road));
  const crossPath = pathOf(crossDef.points);
  const a = [q.x - q.tx * START_STUB, q.z - q.tz * START_STUB];
  const mid = [q.x - (q.tx * START_STUB) / 2, q.z - (q.tz * START_STUB) / 2];
  return {
    id,
    name: D.EXPRESSWAY.name,
    surface: 'asphalt',
    cls: 'ramp',
    oneway: true,
    hw: D.EXPRESSWAY.hw,
    lanes: 3,
    limit: 60,
    lines: 'lanes',
    priority: 3.0,
    smooth: 20,
    maxGrade: 0.06,
    points: [a, mid, [q.x, q.z]],
    link: {
      from: { id: end.road, s: crossPath.nearest(a[0], a[1]).s },
      to: { id: carriage.id, s: 0 },
    },
  };
}

/**
 * Builds a predicate returning true when arc length `s` is far enough from every lift to allow
 * a generated street crossing.
 * @param {RoadDef} def
 */
function crossableSpan(def) {
  const path = pathOf(def.points);
  const spans = (def.lifts || []).map((l) => [path.nearest(l.at[0], l.at[1]).s, l.half + 20]);
  return (/** @type {number} */ s) => spans.every(([c, h]) => Math.abs(s - c) > h);
}

/**
 * Builds the four ramps of one expressway interchange, trimmed to the arterial edge, with drop
 * lifts added for `kind === 'drop'`.
 * @param {typeof D.INTERCHANGES[number]} ic
 * @param {Path} fwd @param {Path} rev @param {Map<string, RoadDef>} roadById
 * @returns {RoadDef[]}
 */
function buildInterchange(ic, fwd, rev, roadById) {
  const art = /** @type {RoadDef} */ (roadById.get(ic.road));
  const artPath = pathOf(art.points);
  const four = /** @type {RoadDef[]} */ (diamond({
    id: ic.id,
    arterial: artPath,
    cross: ic.at,
    fwd,
    rev,
    hw: RAMP_HW,
    carriageHw: D.EXPRESSWAY.hw,
    reach: ic.reach,
    before: ic.before,
    ids: { arterial: ic.road, fwd: 'c1-f', rev: 'c1-r' },
    base: RAMP_BASE,
  }));
  for (const d of four) {
    const exit = d.slip.kind === 'exit';
    const pts = d.points;
    const tip = exit ? pts.length - 1 : 0;
    const next = exit ? tip - 1 : 1;
    const q = artPath.sample(exit ? d.link.to.s : d.link.from.s);
    const side = Math.sign((pts[next][0] - q.x) * q.tz - (pts[next][1] - q.z) * q.tx) || 1;
    const cut = art.hw - 0.2;
    const crowded = Math.hypot(pts[next][0] - q.x, pts[next][1] - q.z) < cut + 6;
    pts[tip] = [q.x + q.tz * side * cut, q.z - q.tx * side * cut];
    if (crowded) pts.splice(next, 1);
    if (!exit) {
      const carriagePath = d.id.endsWith('fn') ? fwd : rev;
      const meta = slipMeta(pts, carriagePath, d.slip.carriageId, {
        kind: 'entry',
        nose: d.slip.nose,
        carriageHw: D.EXPRESSWAY.hw,
        hw: RAMP_HW,
      });
      d.taper = meta.taper;
      d.slip = meta.slip;
    }
    if (ic.kind === 'drop') {
      const len = pathOf(pts).length;
      const hold = exit
        ? d.slip.rampNose + d.slip.gore + 10
        : len - d.slip.rampNose + d.slip.gore + 10;
      const at = exit ? pts[0] : pts[pts.length - 1];
      d.lifts = [{ at, height: D.EXPRESSWAY.lifts[0].height, flat: 2 * hold, half: len - 16 }];
    }
  }
  return four;
}

const X = D.EXPRESSWAY;
const mainRoads = /** @type {RoadDef[]} */ (D.ROADS.map((r) => ({ ...r, points: r.points })));
const roadById = new Map(mainRoads.map((r) => [r.id, r]));

const C1 = /** @type {RoadDef[]} */ (dualCarriageway(X.points, {
  id: X.id,
  name: X.name,
  surface: X.surface,
  hw: X.hw,
  median: X.median,
  closed: false,
  priority: X.priority,
  smooth: X.smooth,
  cls: /** @type {'expressway'} */ (X.cls),
  lanes: X.lanes,
  limit: X.limit,
  lines: /** @type {'lanes'} */ (X.lines),
  maxGrade: X.maxGrade,
}));

const westHw = /** @type {RoadDef} */ (roadById.get(X.ends.west.road)).hw;
const eastHw = /** @type {RoadDef} */ (roadById.get(X.ends.east.road)).hw;
trimEndings(C1[0], westHw - 0.2 + START_STUB, eastHw - 0.2);
trimEndings(C1[1], eastHw - 0.2 + START_STUB, westHw - 0.2);
for (const c of C1) c.lifts = X.lifts;
C1[0].lamps = [{ all: true, every: 52, side: -1, offset: X.hw + X.median / 2 }];

const fwdPath = pathOf(C1[0].points);
const revPath = pathOf(C1[1].points);
const centerPath = pathOf(X.points);

const STUBS = [
  startStub(X.ends.west.stub, C1[0], fwdPath, X.ends.west, roadById),
  startStub(X.ends.east.stub, C1[1], revPath, X.ends.east, roadById),
];

const ramps = D.INTERCHANGES.flatMap((ic) => buildInterchange(ic, fwdPath, revPath, roadById));

/** Meters a track runs on under the asphalt it meets, so that its mouth leaves no strip of ground between the two. */
const MOUTH = 2.6;

/** @param {number[]} end @param {number[]} next */
const runOn = ([x, z], [nx, nz]) => {
  const l = Math.hypot(x - nx, z - nz);
  return [x + ((x - nx) / l) * MOUTH, z + ((z - nz) / l) * MOUTH];
};

const shortcuts = /** @type {RoadDef[]} */ (D.SHORTCUTS.map((s) => ({
  ...s,
  points: [runOn(s.points[0], s.points[1]), ...s.points.slice(1, -1), runOn(s.points[s.points.length - 1], s.points[s.points.length - 2])],
  surface: /** @type {'gravel'} */ (s.surface),
  ...SHORTCUT_BASE,
})));

export const TOLLS = D.TOLLS.map((t) => {
  const q = centerPath.sample(t.s);
  return {
    id: t.id,
    name: t.name,
    road: 'c1',
    s: t.s,
    x: q.x,
    z: q.z,
    yaw: Math.atan2(q.tx, q.tz),
    fee: t.fee,
  };
});

for (const t of TOLLS) {
  for (const c of C1) {
    const lanes = c.lanes || 3;
    (c.widen ||= []).push({ x: t.x, z: t.z, by: (lanes * (PLAZA_ISLAND + 0.35)) / 2 });
  }
}

const lotRects = [...LOTS, ...STATIONS].map((l) => {
  const road = /** @type {RoadDef} */ (roadById.get(l.road));
  const path = pathOf(road.points);
  const q = path.sample(path.nearest(l.near[0], l.near[1]).s);
  const sign = l.side === 'left' ? 1 : -1;
  const vx = q.tz * sign;
  const vz = -q.tx * sign;
  const off = road.hw + 0.4 + l.d / 2;
  return {
    cx: q.x + vx * off,
    cz: q.z + vz * off,
    ux: q.tx,
    uz: q.tz,
    vx,
    vz,
    hw: l.w / 2,
    hd: l.d / 2,
  };
});

const rampTips = ramps.map((r) => (r.slip.kind === 'exit' ? r.points[r.points.length - 1] : r.points[0]));

/**
 * Blocks generated streets inside any lot or station grown by `LOT_MARGIN` or within 45 m of a ramp tip.
 * @param {number} x @param {number} z
 */
function blockedForStreet(x, z) {
  for (const tip of rampTips) {
    if (Math.hypot(tip[0] - x, tip[1] - z) < 45) return true;
  }
  for (const r of lotRects) {
    const dx = x - r.cx;
    const dz = z - r.cz;
    if (Math.abs(dx * r.ux + dz * r.uz) < r.hw + LOT_MARGIN && Math.abs(dx * r.vx + dz * r.vz) < r.hd + LOT_MARGIN) {
      return true;
    }
  }
  return false;
}

export const DISTRICTS = D.DISTRICTS.map((d) => ({
  ...d,
  inside: (/** @type {number} */ x, /** @type {number} */ z) => inPolygon(d.polygon, x, z) && inland(x, z) > 45,
}));

const FRAME_IDS = new Set(['minato', 'chuo', 'hama', 'tani', 'kuro']);
const streets = /** @type {RoadDef[]} */ (cityStreets({
  seed: SEED,
  districts: DISTRICTS,
  blocked: blockedForStreet,
  frame: mainRoads
    .filter((r) => FRAME_IDS.has(r.id))
    .map((r) => ({ id: r.id, path: pathOf(r.points), hw: r.hw, cross: crossableSpan(r) })),
  avoid: [
    { path: centerPath, clear: 34 },
    ...ramps.map((r) => ({ path: pathOf(r.points), clear: 16 })),
    ...shortcuts.map((s) => ({ path: pathOf(s.points), clear: 16 })),
  ],
  base: STREET_BASE,
}));

/** @type {RoadDef[]} */
export const ROADS = [
  ...C1,
  ...STUBS,
  ...mainRoads,
  ...streets,
  ...ramps,
  ...shortcuts,
];

export const LOT_ROADS = ROADS.map((r) => r.id);

/**
 * Building style at (x, z): the first district polygon that contains the point, else midtown inside
 * the city hull, else null.
 * @param {number} x @param {number} z
 * @returns {'downtown' | 'midtown' | 'residential' | 'port' | 'industrial' | null}
 */
export function cityStyle(x, z) {
  for (const d of D.DISTRICTS) {
    if (inPolygon(d.polygon, x, z)) {
      return /** @type {'downtown' | 'midtown' | 'residential' | 'port' | 'industrial'} */ (d.style);
    }
  }
  if (inPolygon(D.CITY_HULL, x, z) && inland(x, z) > 40) return 'midtown';
  return null;
}

/** @type {Record<string, string>} */
export const AREA_JP = {};
for (const group of [
  [D.MAP, D.EXPRESSWAY],
  D.INTERCHANGES,
  D.ROADS,
  D.SHORTCUTS,
  D.LAKES,
  D.DISTRICTS,
  D.HAMLETS,
  D.LOTS,
  D.STATIONS,
  D.TOLLS,
  D.LANDMARKS,
  D.ZONES,
]) {
  for (const entry of group) {
    if (entry.name && entry.jp) AREA_JP[entry.name] = entry.jp;
  }
}

const kuroPath = pathOf(/** @type {RoadDef} */ (roadById.get(D.RALLY.road)).points);
const rallyStartS = kuroPath.nearest(D.RALLY.start[0], D.RALLY.start[1]).s;
const rallyFinishS = kuroPath.nearest(D.RALLY.finish[0], D.RALLY.finish[1]).s;

export const RALLY = {
  id: D.RALLY.id,
  name: D.RALLY.name,
  road: D.RALLY.road,
  startS: rallyStartS,
  finishEndOffset: kuroPath.length - rallyFinishS,
  checkpoints: D.RALLY.checkpoints,
  medals: { gold: 92, silver: 78, bronze: 64 },
  prize: { finish: 6000, bronze: 9000, silver: 14000, gold: 22000 },
};

export const ECONOMY = {
  startMoney: 15000,
  fuelPrice: 168,
  towCost: 5000,
  resetPenalty: 5,
};
