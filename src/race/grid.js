/**
 * Grid races (Jc, 0.93.0): events with a start and a finish one drives to and enters. The race itself is a street race
 * (`StreetRaces`) with `grid` set: this file has where they start, what they pay, the field on its boxes and how the police
 * come. Pure: no three.js, no DOM.
 */

import { clamp, lerp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { buildRaceRoute } from './street-race.js';

/**
 * @typedef {{ id: string, name: string, cars: number, length: [number, number], prizes: number[], heat: [number, number], boxes?: string[] }} GridEvent
 * `cars` with the player, `boxes` for a win, `prizes` in yen a kilometer, `heat` at the start of the pursuit and at most.
 * @typedef {{ id: string, name: string, jp: string, road: string, dir: 1 | -1, s: number }} GridStart `s` of the line along the lane
 */

/**
 * `row` m between two rows and `back` m of route before the line, `near` m from the line one enters, `hold` s of red lamps, `gap` s from
 * row to row at GO, `peace` s without weapons and `police` s until the pursuit after it, `climb` the share of the route at which
 * the heat is at its most. `aim`: how far ahead of the player the first and the last of the field want to be; `fade` of it falls back for good.
 */
export const GRID = {
  row: 8.5, back: 80, near: 14, hold: 3.6, gap: 0.12, peace: 8, police: 9, climb: 0.8, aim: [110, -40], fade: 1 / 3, off: 10, late: 45, time: 600,
  revs: [0.35, 0.75], push: 4, traffic: 14, listed: 5,
  /** @type {GridEvent[]} */
  events: [
    { id: 'duel', name: 'DUEL', cars: 2, length: [3000, 4000], prizes: [16000], heat: [1, 3] },
    { id: 'grid4', name: 'GRID 4', cars: 4, length: [4000, 5000], prizes: [22000, 9000, 4000], heat: [2, 5] },
    { id: 'grid8', name: 'GRID 8', cars: 8, length: [5000, 6500], prizes: [34000, 15000, 7000], heat: [4, 7], boxes: ['locker', 'weapon'] },
    { id: 'grid16', name: 'GRID 16', cars: 16, length: [6500, 8000], prizes: [60000, 27000, 12000], heat: [6, 10], boxes: ['black', 'weapon'] },
  ],
};

/** Found with `tools/gridsearch.mjs`. @type {GridStart[]} */
export const GRID_STARTS = [
  { id: 'sora', name: 'SORA SUMMIT', jp: '空峠', road: 'sora', dir: 1, s: 1160 },
  { id: 'touge', name: 'TOUGE HEIGHTS', jp: '峠', road: 'kuro', dir: 1, s: 6480 },
  { id: 'kaede', name: 'KAEDE STRAIGHT', jp: '楓', road: 'kaede', dir: -1, s: 640 },
  { id: 'tani', name: 'TANI PADDIES', jp: '谷', road: 'tani', dir: 1, s: 1960 },
  { id: 'kuroshio', name: 'KUROSHIO WEST', jp: '黒潮', road: 'c1-f', dir: 1, s: 3040 },
  { id: 'hama', name: 'HAMA HARBOR', jp: '浜', road: 'hama', dir: 1, s: 600 },
  { id: 'misaki', name: 'MISAKI CAPE', jp: '岬', road: 'misaki', dir: -1, s: 2480 },
  { id: 'ocean-east', name: 'OCEAN LINE EAST', jp: '東海上', road: 'c2-r', dir: 1, s: 10960 },
  { id: 'ocean-south', name: 'OCEAN LINE SOUTH', jp: '南海上', road: 'c2-f', dir: 1, s: 11800 },
  { id: 'iso', name: 'ISO SHORE', jp: '磯', road: 'iso', dir: -1, s: 160 },
  { id: 'hoshi', name: 'HOSHI COAST', jp: '星島', road: 'shima', dir: -1, s: 5600 },
  { id: 'ohashi', name: 'GREAT BRIDGE', jp: '大橋', road: 'ohashi', dir: 1, s: 1480 },
];

/** @param {import('../traffic/net.js').TrafficNet} net @param {GridStart} start its lanes, the inmost first */
export function gridLanes(net, start) {
  return (net.byRoad.get(start.road) || []).filter((l) => l.dir === start.dir).sort((a, b) => a.index - b.index);
}

/**
 * The route of an event from here, the same every time, or null when the roads give none that long.
 * @param {import('../traffic/net.js').TrafficNet} net @param {GridStart} start @param {GridEvent} event @param {number} [id]
 */
export function gridRoute(net, start, event, id = 0) {
  const [lane] = gridLanes(net, start);
  if (!lane) return null;
  for (let seed = 1; seed <= 12; seed++) {
    const route = buildRaceRoute(net, lane, start.s - GRID.back, GRID.back + lerp(event.length[0], event.length[1], 0.6), makeRng(seed * 7919 + event.cars).next, null, id);
    if (route && route.length >= GRID.back + event.length[0]) return route;
  }
  return null;
}

/** The boxes behind the line, the first on it, in two columns. The player's is the last. @param {import('../traffic/net.js').TrafficNet} net @param {GridStart} start @param {number} count */
export function gridBoxes(net, start, count) {
  const lanes = gridLanes(net, start);
  const columns = Math.min(2, lanes.length);
  return Array.from({ length: count }, (_, i) => {
    const lane = lanes[i % columns];
    // The second column stands half a row back.
    const s = start.s - 3.5 - Math.floor(i / columns) * GRID.row - (i % columns) * (GRID.row / 2);
    const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    return { lane, s, x: q.x, y: q.y, z: q.z, tx: q.tx, tz: q.tz };
  });
}

/**
 * The result list when the player is home: who came before with the time, the player, and who still drives with the meters they lack. The first `GRID.listed`, and the player.
 * @param {{ name: string, time: number }[]} home in the order they came @param {number} time the player's @param {{ name: string, gap: number }[]} out the nearest first
 * @returns {{ place: number, name: string, text: string, me?: boolean }[]}
 */
export function gridTable(home, time, out) {
  const clock = (/** @type {number} */ t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const first = home[0]?.time ?? time;
  const late = (/** @type {number} */ t) => (t > first ? `+${(t - first).toFixed(1)} S` : clock(t));
  /** @type {{ place: number, name: string, text: string, me?: boolean }[]} */
  const all = [...home.map((h) => ({ name: h.name, text: late(h.time) })), { name: 'YOU', text: late(time), me: true }, ...out.map((o) => ({ name: o.name, text: `${Math.round(o.gap)} M TO GO` }))]
    .map((row, i) => ({ place: i + 1, ...row }));
  return all.filter((row, i) => i < GRID.listed || row.me);
}

/** What a place pays, to 500 yen. @param {GridEvent} event @param {number} place @param {number} meters */
export const gridPrize = (event, place, meters) => Math.round(((event.prizes[place - 1] ?? 0) * meters) / 1000 / 500) * 500;

/**
 * The heat of the pursuit with this share of the route behind the player: it climbs evenly, and no crime takes it over the event's most.
 * Who came with more keeps it. @param {GridEvent} event @param {number} done 0 to 1 @param {number} value the heat there is @param {number} [held] the heat at the start
 */
export function gridHeat(event, done, value, held = 0) {
  const [from, most] = event.heat;
  return clamp(value, Math.min(most, lerp(from, most, clamp(done / GRID.climb, 0, 1))), Math.max(most + 0.99, held));
}

/** The pace of number `i` in a field of `count`: where it wants to be against the player, and whether it falls back for good. @param {number} i @param {number} count */
export function gridPace(i, count) {
  const u = count > 1 ? i / (count - 1) : 0;
  return { aim: lerp(GRID.aim[0], GRID.aim[1], u), fades: count > 2 && u > 1 - GRID.fade };
}

/** The start the player stands at, or null. @param {import('../traffic/net.js').TrafficNet} net @param {{ x: number, z: number }} p */
export function startAt(net, p) {
  for (const start of GRID_STARTS) {
    const [lane] = gridLanes(net, start);
    if (!lane) continue;
    const q = net.sample(lane, start.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    if (Math.hypot(q.x - p.x, q.z - p.z) < GRID.near) return start;
  }
  return null;
}

/**
 * Puts the field on its boxes and the player's race in the list, held until the lamps are green. Gives the race and the player's box.
 * @param {import('./street-race.js').StreetRaces} races @param {import('../traffic/sim.js').TrafficSim} sim @param {import('./street-race.js').RaceScene} scene
 * @param {GridStart} start @param {GridEvent} event
 */
export function startGrid(races, sim, scene, start, event) {
  if (races.joined) return null;
  const route = gridRoute(races.net, start, event, races.nextId);
  if (!route) return null;
  races.nextId++;
  for (const race of [...races.list]) races.retire(race, sim, scene);
  const boxes = gridBoxes(races.net, start, event.cars);
  const box = /** @type {ReturnType<typeof gridBoxes>[0]} */ (boxes.pop());
  clearGrid(sim, route, 0);
  const race = races.spawnRace(sim, { route, slots: boxes, dist: 0 });
  race.cars.forEach((a, i) => Object.assign(a, { speed: 0, vx: 0, vz: 0, cap: 0, capUntil: sim.time + GRID.hold + Math.floor(i / 2) * GRID.gap, nextChange: sim.time + GRID.hold + 4 }));
  for (const a of race.cars) if (a.race) a.race.peace = true;
  race.grid = { start, event, hold: GRID.hold, lamps: 0, home: [] };
  race.player = { at: 0, left: route.length, off: 0, place: event.cars, gap: 0 };
  return { race, box };
}

/** Takes the traffic off the boxes and the first 600 m of the route. @param {import('../traffic/sim.js').TrafficSim} sim @param {import('./street-race.js').RaceRoute} route @param {number} id of the race whose cars stay */
export function clearGrid(sim, route, id) {
  const [leg] = route.legs;
  sim.agents = sim.agents.filter((a) => a.race?.id === id && id || !a.lane || a.lane.road !== leg.lane.road || a.lane.dir !== leg.lane.dir
    || a.s < leg.fromS - 60 || a.s > leg.fromS + GRID.back + 600 || a.empty || a.undercover);
}
