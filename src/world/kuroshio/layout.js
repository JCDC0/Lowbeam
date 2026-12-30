/**
 * Authored layout for Kuroshio Coast, built strictly from `design.mjs` without altering any
 * coordinate, size, height or name. Pure data plus deterministic road generators.
 */

import * as D from './design.mjs';
import { LINKS, MOVES } from './crossings.js';
import { DELTAS } from './deltas.js';
import { Path } from '../spline.js';
import { diamond, dualCarriageway } from '../roadgen.js';
import { cityStreets, inPolygon } from '../citygen.js';
import { slipMeta } from '../merge.js';
import { inland } from '../island.js';

export { COAST, ISLANDS } from './coast.js';
export { LANDMARK_MODELS } from './landmarks.js';
export { placeHarbors } from './harbors.js';
export { placeScreen } from './screen.js';
export { placeTala } from './tala.js';
export { placeRyumon } from './ryumon.js';
export { placeHanbit } from './hanbit.js';
export { placeHanamachi } from './hanamachi.js';
export { placeWaterside } from './waterside.js';
export { placeLandforms, markLandforms } from './landforms.js';
import { LANDFORM_ROADS } from './landforms.js';
export { placeOkuyama } from './okuyama.js';
export { placeResort } from './resort.js';
import './isles-west.js';

export { onIsleZone as onLawn, placeIsles } from './isles.js';
export { placeWonders } from './wonders.js';

export const SEED = D.MAP.seed;
export const WORLD_HALF = D.MAP.half;
export const WATER_LEVEL = D.MAP.waterLevel;

/** Wherever the ocean line comes down: a works yard to hide in, on one side and then the other, and at some of them a roadside pit; and a yard beside every link road. */
function restLots() {
  const { id, hw, median, points, rests, pits } = D.LOOP;
  const line = new Path(points, { step: 2 });
  return rests.flatMap(([x, z], i) => [1, -1].flatMap((side) => {
    const way = side > 0 ? 'f' : 'r';
    const at = (/** @type {number} */ on) => {
      const q = line.sample(line.nearest(x, z).s + on * side);
      const d = (hw + median / 2) * side;
      return { road: `${id}-${way}`, near: [q.x + q.tz * d, q.z - q.tx * d], side: 'left' };
    };
    const pit = { ...at(-50), id: `pit-${id}-${way}-${i + 1}`, kind: 'garage', model: 'garage_pit', name: 'PIT IN', sign: 'PIT IN', w: 34, d: 10, slope: true };
    const yard = { ...at(70), id: `hide-${id}-${i + 1}`, kind: 'hide', model: 'hide_tarp', name: 'OCEAN LINE WORKS YARD', w: 22, d: 14 };
    const alone = !D.LOTS.some((l) => l.kind === 'hide' && Math.hypot(l.near[0] - yard.near[0], l.near[1] - yard.near[1]) < 550);
    return [...(pits.includes(`${way}${i + 1}`) ? [pit] : []), ...((i % 2 === 0) === side > 0 && alone ? [yard] : [])];
  })).concat(D.LOOP.ics.flatMap((ic) => {
    // At an interchange it stands beside the link road, after the line has crossed over it.
    const link = new Path(/** @type {any} */ (D.ROADS.find((r) => r.id === ic.road)).points, { step: 2 });
    const over = link.nearest(ic.at[0], ic.at[1]).s;
    const at = (/** @type {number} */ on) => {
      const q = link.sample(over + on);
      return { road: ic.road, near: [q.x, q.z], side: 'left' };
    };
    return [
      { ...at(112), id: `hide-${ic.id}`, kind: 'hide', model: 'hide_tarp', name: 'OCEAN LINE WORKS YARD', w: 22, d: 14 },
    ];
  }));
}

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
export const QUARTERS = D.QUARTERS;
export const CITY_HULL = D.CITY_HULL;
export const LANDMARKS = D.LANDMARKS;
export const STATIONS = D.STATIONS;
export const LOTS = [...D.LOTS, ...restLots()];
export const APRONS = D.APRONS;
/** Fences keep the cars on the roads and the tracks (`fences.js`). */
export const FENCED = true;
/** City ground is paved this far from a street, meters; behind that it is open ground. */
export const TOWN_REACH = 46;
export const ZONES = D.ZONES;
export const PORTS = D.PORTS;
/** Where snow lies in OKUYAMA and the wood gives out (`alpine.js`). */
export const SNOW = D.SNOW;
export const RIVERS = D.RIVERS;
export const FALLS = D.FALLS;
export const FIELDS = D.FIELDS;
/** The words on the expressway's gantries; an exit is named after its interchange. */
export const EXPRESSWAY_SIGNS = {
  line: D.EXPRESSWAY.jp,
  ways: {
    'c1-f': { jp: '黒潮岬 方面', en: 'FOR KUROSHIO CAPE' }, 'c1-r': { jp: '湊市 方面', en: 'FOR MINATO CITY' },
    'c2-f': { jp: '湊市 方面', en: 'FOR MINATO CITY' }, 'c2-r': { jp: '黒潮岬 方面', en: 'FOR KUROSHIO CAPE' },
  },
  areas: Object.fromEntries([...D.INTERCHANGES, ...D.LOOP.ics].map((ic) => [ic.id, { jp: ic.jp, en: ic.name }])),
};

/**
 * @typedef {import('../layout.js').RoadDef & { shortcut?: boolean, delta?: boolean, chute?: boolean, snow?: boolean, spur?: boolean, jp?: string, elev?: number[][], why?: string, from?: string, to?: string }} RoadDef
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
const WALK_BASE = /** @type {const} */ ({
  surface: 'stone',
  hw: 2.9,
  priority: 2.32,
  smooth: 10,
  maxGrade: 0.36,
  lanes: 2,
  limit: 30,
  lines: 'none',
});
const STREET_BASE = /** @type {const} */ ({
  surface: 'asphalt',
  hw: 7,
  walk: 1.5,
  priority: 2.5,
  smooth: 24,
  cls: 'street',
  lanes: 4,
  limit: 40,
  lines: 'lanes',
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
 * @param {{ road: string }} end @param {Map<string, RoadDef>} roadById @param {{ name: string, hw: number }} way
 * @returns {RoadDef}
 */
function startStub(id, carriage, carriagePath, end, roadById, way = D.EXPRESSWAY) {
  const q = carriagePath.sample(0);
  const crossDef = /** @type {RoadDef} */ (roadById.get(end.road));
  const crossPath = pathOf(crossDef.points);
  const a = [q.x - q.tx * START_STUB, q.z - q.tz * START_STUB];
  const mid = [q.x - (q.tx * START_STUB) / 2, q.z - (q.tz * START_STUB) / 2];
  return {
    id,
    name: way.name,
    surface: 'asphalt',
    cls: 'ramp',
    oneway: true,
    hw: way.hw,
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
 * lifts added for `kind === 'drop'`. `way` is the expressway it belongs to.
 * @param {{ id: string, road: string, kind: string, at: number[], reach: number, before: number }} ic
 * @param {Path} fwd @param {Path} rev @param {Map<string, RoadDef>} roadById @param {{ id: string, hw: number }} way
 * @returns {RoadDef[]}
 */
function buildInterchange(ic, fwd, rev, roadById, way = D.EXPRESSWAY) {
  const art = /** @type {RoadDef} */ (roadById.get(ic.road));
  const artPath = pathOf(art.points);
  const four = /** @type {RoadDef[]} */ (diamond({
    id: ic.id,
    arterial: artPath,
    cross: ic.at,
    fwd,
    rev,
    hw: RAMP_HW,
    carriageHw: way.hw,
    reach: ic.reach,
    before: ic.before,
    ids: { arterial: ic.road, fwd: `${way.id}-f`, rev: `${way.id}-r` },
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
        carriageHw: way.hw,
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
      if (way === D.LOOP) {
        const down = [[-1, D.LOOP.over], [hold, D.LOOP.over], [len - 24, D.LOOP.rest]];
        d.deck = exit ? down : down.map(([s, h]) => [len - s, h]).reverse();
      } else d.lifts = [{ at, height: D.EXPRESSWAY.lifts[0].height, flat: 2 * hold, half: len - 16 }];
    }
  }
  return four;
}

const X = D.EXPRESSWAY;
const mainRoads = /** @type {RoadDef[]} */ ([...D.ROADS, ...D.TUNNELS, ...D.QUARTER_ROADS].map((r) => ({ ...r, points: r.points })));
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
C1[0].open = X.open;
C1[0].lamps = [{ all: true, every: 52, side: -1, offset: X.hw + X.median / 2 }];

const fwdPath = pathOf(C1[0].points);
const revPath = pathOf(C1[1].points);
const centerPath = pathOf(X.points);

const STUBS = [
  startStub(X.ends.west.stub, C1[0], fwdPath, X.ends.west, roadById),
  startStub(X.ends.east.stub, C1[1], revPath, X.ends.east, roadById),
];

/** Meters of the ocean line either side of an island's middle that lie at its height, and the meters it takes to climb from there to the deck over the sea. */
const LEVEL = { ic: [430, 160], rest: [150, 230], crest: [30, 370] };

const loopPath = new Path(D.LOOP.points, { step: 2 });

/** The ocean line's height from end to end, as [x, z, height] knots in the order of its line. */
function loopDeck() {
  const { ics, rests, crests, over, sea, rest } = D.LOOP;
  const marks = [
    ...ics.map((ic) => ({ s: loopPath.nearest(ic.at[0], ic.at[1]).s, h: over, span: LEVEL.ic })),
    ...rests.map(([x, z]) => ({ s: loopPath.nearest(x, z).s, h: rest, span: LEVEL.rest })),
    ...crests.map(([x, z, h]) => ({ s: loopPath.nearest(x, z).s, h, span: LEVEL.crest })),
  ];
  const { start, end } = D.LOOP.ends;
  return [
    ...start.heights,
    ...marks.flatMap(({ s, h, span: [flat, climb] }) => [[s - flat - climb, sea], [s - flat, h], [s + flat, h], [s + flat + climb, sea]]),
    ...end.heights.map(([s, h]) => [loopPath.length - s, h]),
  ].map(([at, y]) => {
    const q = loopPath.sample(at);
    return [q.x, q.z, y];
  });
}

const C2 = /** @type {RoadDef[]} */ (dualCarriageway(D.LOOP.points, {
  id: D.LOOP.id,
  name: D.LOOP.name,
  surface: /** @type {'asphalt'} */ (D.LOOP.surface),
  hw: D.LOOP.hw,
  median: D.LOOP.median,
  closed: false,
  priority: D.LOOP.priority,
  smooth: D.LOOP.smooth,
  cls: /** @type {'expressway'} */ (D.LOOP.cls),
  lanes: D.LOOP.lanes,
  limit: D.LOOP.limit,
  lines: /** @type {'lanes'} */ (D.LOOP.lines),
  maxGrade: D.LOOP.maxGrade,
}));
C2[0].lamps = [{ all: true, every: 52, side: -1, offset: D.LOOP.hw + D.LOOP.median / 2 }];
const loopHw = Object.values(D.LOOP.ends).map((e) => /** @type {RoadDef} */ (roadById.get(e.road)).hw);
trimEndings(C2[0], loopHw[0] - 0.2 + START_STUB, loopHw[1] - 0.2);
trimEndings(C2[1], loopHw[1] - 0.2 + START_STUB, loopHw[0] - 0.2);
const [loopFwd, loopRev] = C2.map((c) => pathOf(c.points));
STUBS.push(
  startStub(D.LOOP.ends.start.stub, C2[0], loopFwd, D.LOOP.ends.start, roadById, D.LOOP),
  startStub(D.LOOP.ends.end.stub, C2[1], loopRev, D.LOOP.ends.end, roadById, D.LOOP),
);
C2.forEach((c, i) => {
  const path = i ? loopRev : loopFwd;
  c.deck = loopDeck().map(([x, z, h]) => [path.nearest(x, z).s, h]).sort((a, b) => a[0] - b[0]);
});

const ramps = [
  ...D.INTERCHANGES.flatMap((ic) => buildInterchange(ic, fwdPath, revPath, roadById)),
  ...D.LOOP.ics.flatMap((ic) => buildInterchange(ic, loopFwd, loopRev, roadById, D.LOOP)),
];

/** Meters a track runs on under the asphalt it meets, so that its mouth leaves no strip of ground between the two. */
const MOUTH = 2.6;

/** @param {number[]} end @param {number[]} next */
const runOn = ([x, z], [nx, nz]) => {
  const l = Math.hypot(x - nx, z - nz);
  return [x + ((x - nx) / l) * MOUTH, z + ((z - nz) / l) * MOUTH];
};

/**
 * Builds the SUGI GORGE riverbed road directly from `sugi-river` points so road and water stay aligned.
 * Heights stay 0.21 to 0.49 m below water while easing the 1.6 m drops under 14 % grade.
 * @returns {RoadDef}
 */
function buildSugiSawa() {
  const river = D.RIVERS.find((r) => r.id === 'sugi-river');
  const i0 = river.points.findIndex((p) => p[0] === 1147 && p[1] === -1943);
  const i1 = river.points.findIndex((p) => p[0] === 2311 && p[1] === -1521);
  const span = river.points.slice(i0, i1 + 1);
  const points = span.map((p) => [p[0], p[1]]);
  const levels = span.map((p) => p[2]);
  const path = pathOf(points);
  const ss = points.map(([x, z]) => path.nearest(x, z).s);
  const h = levels.map((lv) => lv - 0.35);
  const maxG = 0.135;
  for (let pass = 0; pass < 16; pass++) {
    for (let i = 0; i + 1 < h.length; i++) {
      const lim = Math.max(0.01, (ss[i + 1] - ss[i]) * maxG);
      const diff = h[i] - h[i + 1];
      if (Math.abs(diff) > lim) {
        const push = (Math.abs(diff) - lim) * 0.5 * Math.sign(diff);
        h[i] -= push;
        h[i + 1] += push;
      }
    }
    for (let i = 0; i < h.length; i++) {
      h[i] = Math.max(levels[i] - 0.49, Math.min(levels[i] - 0.21, h[i]));
    }
  }
  return {
    ...SHORTCUT_BASE,
    shortcut: false,
    id: 'sugi-sawa',
    name: 'SUGI GORGE',
    jp: '杉沢',
    from: 'sugi-upper',
    to: 'sugi-lower',
    surface: 'riverbed',
    hw: 4,
    ford: true,
    priority: 2.37,
    points,
    elev: ss.map((s, i) => [s, h[i]]),
  };
}

const shortcuts = /** @type {RoadDef[]} */ ([
  ...D.SHORTCUTS.map((s) => ({
    ...SHORTCUT_BASE,
    ...s,
    shortcut: !(/** @type {any} */ (s).ford),
    points: /** @type {any} */ (s).lowBridge ? s.points : [runOn(s.points[0], s.points[1]), ...s.points.slice(1, -1), runOn(s.points[s.points.length - 1], s.points[s.points.length - 2])],
    surface: s.surface,
  })),
  buildSugiSawa(),
]);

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

// A lot on a street or on the expressway is laid after the streets are: only those on the main roads keep streets away.
// So are the roadside pits, which stand where the streets leave room.
const lotRects = [...LOTS.filter((l) => l.model !== 'garage_pit'), ...STATIONS].filter((l) => roadById.has(l.road)).map((l) => {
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

/** A street running on this far past its last corner, meters, is cut back to it, unless this much more road brings it to another one. */
const LOOSE_END = 130;
const RUN_ON = 130;

/**
 * Cuts back the streets that run past their last corner into nothing, so that every street ends on another one.
 * @param {RoadDef[]} list @param {RoadDef[]} others the roads that count as corners besides the streets
 * @param {{ path: Path, clear: number }[]} clearOf what no street may come near
 */
function cutLooseEnds(list, others, clearOf) {
  /** The square round a path: most roads are ruled out by it, and need no search for their nearest point. @type {Map<Path, number[]>} */
  const boxes = new Map();
  const within = (/** @type {Path} */ p, /** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    let b = boxes.get(p);
    if (!b) {
      b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < p.n; i++) b = [Math.min(b[0], p.x[i]), Math.min(b[1], p.z[i]), Math.max(b[2], p.x[i]), Math.max(b[3], p.z[i])];
      boxes.set(p, b);
    }
    if (x < b[0] - r || z < b[1] - r || x > b[2] + r || z > b[3] + r) return false;
    const h = p.nearest(x, z);
    return Math.hypot(h.x - x, h.z - z) < r;
  };
  const paths = new Map([...list, ...others].map((r) => [r, pathOf(r.points)]));
  const meets = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c, /** @type {number[]} */ d) => {
    const [rx, rz, sx, sz] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-6) return -1;
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
    const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    return t >= 0 && t <= 1 && u >= -0.001 && u <= 1.001 ? t : -1;
  };
  /** How far from an end of `road` it first crosses or meets another road. */
  const corner = (/** @type {RoadDef} */ road, /** @type {boolean} */ far) => {
    const p = paths.get(road);
    const reach = Math.min(p.length * 0.6, LOOSE_END);
    for (let k = 0; k < reach; k += 4) {
      const [q0, q1] = [k, k + 4].map((v) => ({ ...p.sample(far ? p.length - v : v) }));
      let best = Infinity;
      for (const [other, o] of paths) {
        if (other === road) continue;
        const h = o.nearest(q0.x, q0.z);
        if (Math.hypot(h.x - q0.x, h.z - q0.z) > 12) continue;
        if (k === 0 && Math.hypot(h.x - q0.x, h.z - q0.z) < (other.hw ?? 4) + 1) return 0;
        for (let s = Math.max(0, h.s - 14); s < Math.min(o.length, h.s + 14); s += 2) {
          const [a, b] = [{ ...o.sample(s) }, { ...o.sample(Math.min(o.length, s + 2)) }];
          const t = meets([q0.x, q0.z], [q1.x, q1.z], [a.x, a.z], [b.x, b.z]);
          if (t >= 0) best = Math.min(best, k + t * 4);
        }
      }
      if (best < Infinity) return best;
    }
    return 0;
  };
  // First the ends that only just miss another road run on to it.
  for (const road of list) {
    for (const far of [true, false]) {
      const p = paths.get(road);
      const end = { ...p.sample(far ? p.length : 0) };
      const near = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ m) =>
        [...paths].some(([o, op]) => o !== road && within(op, x, z, (o.hw ?? 4) + m));
      if (near(end.x, end.z, 1.5)) continue;
      const [dx, dz] = far ? [end.tx, end.tz] : [-end.tx, -end.tz];
      for (let k = 4; k <= RUN_ON; k += 2) {
        const [x, z] = [end.x + dx * k, end.z + dz * k];
        if (blockedForStreet(x, z) || inland(x, z) < 25 || clearOf.some((c) => within(c.path, x, z, c.clear))) break;
        if (!near(x, z, -3.4)) continue;
        const point = [x, z];
        road.points = far ? [...road.points, point] : [point, ...road.points];
        paths.set(road, pathOf(road.points));
        break;
      }
    }
  }
  for (const road of list) {
    const cut = [corner(road, false), corner(road, true)];
    if (cut[0] < 1 && cut[1] < 1) continue;
    const p = paths.get(road);
    const span = p.length - cut[0] - cut[1];
    if (span < 24) continue;
    const n = Math.max(2, Math.round(span / 18));
    road.points = Array.from({ length: n + 1 }, (_, i) => {
      const q = p.sample(cut[0] + (span * i) / n);
      return [q.x, q.z];
    });
    paths.set(road, pathOf(road.points));
  }
  // Two streets that now end on the same spot would meet in a corner no junction is made for: one of them runs on by the
  // other's width, which makes it a T with nothing behind it.
  /** @type {[RoadDef, number, number][]} */
  const ends = list.flatMap((road) => /** @type {[RoadDef, number, number][]} */ ([[road, 0, 1], [road, road.points.length - 1, road.points.length - 2]]));
  ends.forEach(([road, i, j], k) => {
    const [x, z] = road.points[i];
    const twin = ends.slice(k + 1).find(([o, m]) => o !== road && Math.hypot(o.points[m][0] - x, o.points[m][1] - z) < 5);
    if (!twin || others.some((o) => Math.hypot(paths.get(o).nearest(x, z).x - x, paths.get(o).nearest(x, z).z - z) < (o.hw ?? 4) + 2)) return;
    const [nx, nz] = road.points[j];
    const l = Math.hypot(x - nx, z - nz);
    const by = (twin[0].hw ?? 4) + (typeof twin[0].walk === 'number' ? twin[0].walk : 0) + 0.8;
    road.points[i] = [x + ((x - nx) / l) * by, z + ((z - nz) / l) * by];
  });
  return list;
}

/** Two streets that cross this near to their ends and then both run on to the same road are a fork, meters. */
const FORK = 75;
/** Sine of the angle below which the cut street is led square onto the other, and how long that last stretch is, meters. */
const FLAT = 0.64;
const SQUARE_RUN = 26;

/**
 * Cuts one prong off every fork: of two streets that cross and then reach the same main road side by side, the one that meets
 * it at the flatter angle ends on the other, as a T. The two ran so close together that each one's curb lay on the other.
 * @param {RoadDef[]} list @param {RoadDef[]} frame
 */
function cutForks(list, frame) {
  const lines = frame.map((r) => ({ r, path: pathOf(r.points) }));
  // Every pair of streets is looked at four times: a path is laid out once for each set of points, and its ends looked at once.
  /** @type {Map<number[][], { path: Path, tips: any[] }>} */
  const known = new Map();
  const lineOf = (/** @type {RoadDef} */ road) => {
    let k = known.get(road.points);
    if (!k) {
      const path = pathOf(road.points);
      known.set(road.points, (k = { path, tips: [tip(path, false), tip(path, true)] }));
    }
    return k;
  };
  /** The end of a street nearest to `far`, the main road it stands on and how squarely it meets it. */
  const tip = (/** @type {Path} */ p, /** @type {boolean} */ far) => {
    const e = { ...p.sample(far ? p.length : 0) };
    for (const { r, path } of lines) {
      const h = path.nearest(e.x, e.z);
      if (Math.hypot(h.x - e.x, h.z - e.z) > (r.hw ?? 4) + 3) continue;
      const t = path.sample(h.s);
      return { road: r, x: e.x, z: e.z, square: Math.abs(e.tx * t.tz - e.tz * t.tx) };
    }
    return null;
  };
  for (let i = 0; i < list.length; i++) {
    for (let k = i + 1; k < list.length; k++) {
      for (const [fa, fb] of [[false, false], [false, true], [true, false], [true, true]]) {
        const pair = [[list[i], fa], [list[k], fb]].map(([road, far]) => ({ road: /** @type {RoadDef} */ (road), far: !!far, ...lineOf(/** @type {RoadDef} */ (road)) }));
        const [A, B] = pair;
        const ta = A.tips[+A.far];
        const tb = B.tips[+B.far];
        if (!ta || !tb || ta.road !== tb.road || Math.hypot(ta.x - tb.x, ta.z - tb.z) > 40) continue;
        // Where they cross, from the end of the one that is cut.
        const [cut, keep] = ta.square < tb.square ? [A, B] : [B, A];
        let at = 0;
        for (let s = 0; s < Math.min(FORK, cut.path.length - 24); s += 1) {
          const q = cut.path.sample(cut.far ? cut.path.length - s : s);
          const h = keep.path.nearest(q.x, q.z);
          const along = keep.far ? keep.path.length - h.s : h.s;
          if (along < FORK && Math.hypot(h.x - q.x, h.z - q.z) < 0.8) at = s;
        }
        if (at < 6) continue;
        // Too flat a corner: the street leaves its line where the two are far enough apart and goes straight across.
        const meet = cut.path.sample(cut.far ? cut.path.length - at : at);
        const lead = { x: meet.x, z: meet.z, tx: meet.tx, tz: meet.tz };
        const other = keep.path.sample(keep.path.nearest(lead.x, lead.z).s);
        /** @type {number[] | null} */
        let foot = null;
        if (Math.abs(lead.tx * other.tz - lead.tz * other.tx) < FLAT) {
          for (let s = at; s < Math.min(at + 90, cut.path.length - 30); s += 1) {
            const q = cut.path.sample(cut.far ? cut.path.length - s : s);
            const h = keep.path.nearest(q.x, q.z);
            if (Math.hypot(h.x - q.x, h.z - q.z) < SQUARE_RUN) continue;
            foot = [h.x, h.z];
            at = s;
            break;
          }
        }
        const span = cut.path.length - at;
        const n = Math.max(2, Math.round(span / 18));
        cut.road.points = Array.from({ length: n + 1 }, (_, v) => {
          const q = cut.path.sample((cut.far ? 0 : at) + (span * v) / n);
          return [q.x, q.z];
        });
        if (foot) cut.road.points[cut.far ? 'push' : 'unshift'](foot);
      }
    }
  }
  return list;
}

const FRAME_IDS = new Set(['minato', 'chuo', 'hama', 'tani', 'kuro', 'hoshi-oki', 'shima', 'hoshimi']);
const KEEP_CLEAR = [
  { path: centerPath, clear: 34 },
  { path: loopPath, clear: 34 },
  ...ramps.map((r) => ({ path: pathOf(r.points), clear: 16 })),
  ...shortcuts.map((s) => ({ path: pathOf(s.points), clear: 16 })),
];
const streets = cutForks(cutLooseEnds(/** @type {RoadDef[]} */ (cityStreets({
  seed: SEED,
  districts: DISTRICTS,
  blocked: blockedForStreet,
  frame: mainRoads
    .filter((r) => FRAME_IDS.has(r.id))
    .map((r) => ({ id: r.id, path: pathOf(r.points), hw: r.hw, cross: crossableSpan(r) })),
  avoid: KEEP_CLEAR,
  base: STREET_BASE,
})), mainRoads, KEEP_CLEAR), mainRoads);

/** The last meters of a street that bend over to the crossing its end moves to. */
const BEND = 62;
for (const [id, end, x, z] of MOVES) {
  const road = streets.find((r) => r.id === id);
  if (!road) continue;
  const p = pathOf(road.points);
  const from = p.length - Math.min(BEND, p.length * 0.6);
  const at = (/** @type {number} */ s) => p.sample(end ? s : p.length - s);
  const tip = at(p.length);
  const by = [x - tip.x, z - tip.z];
  const n = Math.max(3, Math.round(p.length / 12));
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const s = (p.length * i) / n;
    const q = at(s);
    const t = Math.max(0, (s - from) / (p.length - from));
    const k = t * t * (3 - 2 * t);
    return [q.x + by[0] * k, q.z + by[1] * k];
  });
  road.points = end ? points : points.reverse();
}

/** An end this short past the last crossing leads nowhere (m). */
const STUB = 10;

/** Half the width of the turning place at the end of a spur. */
const TURN_HW = 11.5;

/**
 * The roads across the T junctions (`tools/crossings.mjs`): each begins, and a link ends, opposite a road that stopped there. And the
 * curves by which one turns off a road that ends after a long straight (`tools/deltas.mjs`).
 */
const links = /** @type {RoadDef[]} */ (/** @type {{ id: string, of: string, points: number[][], spur?: boolean, delta?: boolean }[]} */ ([...LINKS, ...DELTAS.map((d) => ({ ...d, delta: true }))]).map((l) => {
  const of = /** @type {RoadDef} */ (roadById.get(l.of) || streets.find((r) => r.id === l.of));
  const town = of.cls === 'street';
  const p = pathOf(l.points);
  const long = p.length;
  const mid = p.sample(long / 2);
  const walk = l.spur && !cityStyle(mid.x, mid.z) ? 0 : of.walk;
  return { ...STREET_BASE, id: l.id, name: of.name, points: l.points, spur: !!l.spur, ...(l.delta ? { hw: 5.5, delta: true } : {}), ...(l.spur ? { lines: 'none', taper: { from: STREET_BASE.hw, to: TURN_HW, s0: long - 34, s1: long - 16 } } : {}), priority: 2.45, ...(town ? { walk } : { walk: 0, limit: 50, maxGrade: 0.15 }) };
}));

// Where one street goes on from another's last meters in the same direction, that one stuck out past the crossing, beside it.
// Not for less than 3.5 m: cut to the very middle of a road, resort-a89 no longer crossed it and lost its light.
{
  const tips = [...streets, ...links].flatMap((r) => {
    const p = pathOf(r.points);
    return [p.sample(0), p.sample(p.length)].map((q, far) => ({ r, x: q.x, z: q.z, on: far ? [-q.tx, -q.tz] : [q.tx, q.tz] }));
  });
  for (const road of streets) {
    const p = pathOf(road.points);
    const cut = [0, 0];
    for (const t of tips) {
      if (t.r === road) continue;
      const h = p.nearest(t.x, t.z);
      if (Math.hypot(h.x - t.x, h.z - t.z) > 1.5) continue;
      const q = p.sample(h.s);
      const along = q.tx * t.on[0] + q.tz * t.on[1];
      if (along < -0.9 && h.s > 3.5 && h.s < STUB) cut[0] = Math.max(cut[0], h.s);
      if (along > 0.9 && p.length - h.s > 3.5 && p.length - h.s < STUB) cut[1] = Math.max(cut[1], p.length - h.s);
    }
    if (!cut[0] && !cut[1]) continue;
    const span = p.length - cut[0] - cut[1];
    const n = Math.max(2, Math.round(span / 12));
    road.points = Array.from({ length: n + 1 }, (_, i) => {
      const q = p.sample(cut[0] + (span * i) / n);
      return [q.x, q.z];
    });
  }
}

const walks = /** @type {RoadDef[]} */ (D.WALKS.map((w) => ({
  ...WALK_BASE,
  id: w.id,
  name: w.name,
  jp: w.jp,
  cls: w.cls,
  walk: w.walk,
  walkStyle: w.style,
  walkPlace: w.place,
  from: w.from,
  to: w.to,
  points: w.points,
  ...(w.why ? { why: w.why } : {}),
})));

/** @type {RoadDef[]} */
export const ROADS = [
  ...C1,
  ...C2,
  ...STUBS,
  ...mainRoads,
  ...streets,
  ...links,
  ...ramps,
  ...shortcuts,
  ...walks,
  .../** @type {any[]} */ (LANDFORM_ROADS),
];

export const LOT_ROADS = ROADS.map((r) => r.id);

/**
 * Building style at (x, z): the first district polygon that contains the point, else midtown inside
 * the city hull, else null.
 * @param {number} x @param {number} z
 * @returns {'downtown' | 'midtown' | 'residential' | 'port' | 'industrial' | 'tala' | 'ryumon' | 'hanbit' | 'hanamachi' | null}
 */
export function cityStyle(x, z) {
  for (const q of D.QUARTERS) if (inPolygon(q.polygon, x, z)) return /** @type {'tala' | 'ryumon' | 'hanbit' | 'hanamachi'} */ (q.style);
  for (const d of D.DISTRICTS) {
    if (inPolygon(d.polygon, x, z)) {
      return /** @type {'downtown' | 'midtown' | 'residential' | 'port' | 'industrial'} */ (d.style);
    }
  }
  if (inPolygon(D.CITY_HULL, x, z) && inland(x, z) > 40) return 'midtown';
  return null;
}

/** @type {Record<string, string>} */
export const AREA_JP = {
  'SUGI GORGE': '杉沢',
  'INAHO LEVEE': '稲穂土手',
  'OKU FORD': '奥川渡り',
};
for (const group of [
  [D.MAP, D.EXPRESSWAY, D.LOOP],
  D.INTERCHANGES,
  D.LOOP.ics,
  D.ROADS,
  D.TUNNELS,
  D.QUARTER_ROADS,
  D.SHORTCUTS,
  D.WALKS,
  D.LAKES,
  D.FALLS,
  D.DISTRICTS,
  D.HAMLETS,
  D.LOTS,
  D.STATIONS,
  D.TOLLS,
  D.LANDMARKS,
  D.PORTS,
  D.ZONES,
]) {
  for (const entry of group) {
    if (entry.name && 'jp' in entry && entry.jp) AREA_JP[entry.name] = entry.jp;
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
