/**
 * Spontaneous street races that break out near the player on expressways, arterials and
 * mountain roads. Pure: no three.js, no DOM.
 */

import { clamp, wrapAngle } from '../core/mathx.js';
import { RIVALS } from '../traffic/kinds.js';
import { GRID, gridPace, gridPrize, gridTable } from './grid.js';

/** @typedef {import('../traffic/net.js').Lane} Lane */
/** @typedef {import('../traffic/net.js').Link} Link */
/** @typedef {import('../traffic/sim.js').Agent} Agent */
/**
 * @typedef {{
 *   lane: Lane, fromS: number, toS: number, len: number, after: number, link: Link | null,
 * }} RouteLeg
 * @typedef {{
 *   id: number, lanes: Lane[], legs: RouteLeg[], length: number,
 *   points: [number, number][], finish: { x: number, z: number, yaw: number },
 *   roadName: string, startLane: Lane, startS: number, alley?: boolean,
 * }} RaceRoute
 * @typedef {{
 *   player: { x: number, y?: number, z: number, speed?: number, yaw?: number },
 *   pursuit?: boolean,
 *   duel?: boolean,
 *   rally?: boolean,
 *   near?: boolean,
 *   seen?: (x: number, y: number, z: number) => boolean,
 * }} RaceScene
 * @typedef {{
 *   id: number, roadName: string, route: RaceRoute, cars: Agent[], count: number,
 *   time: number, distance: number, finishOrder: Agent[], placeTimer: number, patrolAsked: boolean,
 *   player: RacePlayer | null, waiting: number, away: number, won?: boolean, stood?: number, togo?: number,
 *   grid?: { start: import('./grid.js').GridStart, event: import('./grid.js').GridEvent, hold: number, lamps: number, home: { name: string, time: number }[], held?: number, called?: boolean },
 * }} ActiveRace
 * @typedef {{ at: number, left: number, off: number, place: number, gap: number }} RacePlayer
 * The player in a race: the leg they are on, the meters left, the seconds off the route, the place, and the meters to the car
 * ahead (or, in first place, to the one behind).
 * @typedef {{ type: 'finish', place: number, total: number, prize: number, grid?: ActiveRace['grid'], time?: number, table?: ReturnType<typeof gridTable> } | { type: 'out', reason: string } | { type: 'lamp', count: number } | { type: 'go' }} RaceNews
 */

/**
 * Up to `most` races run at once (`beside` while the police are after the player): one `min` to `max` m from the player, the others `far` m away round the map. The next starts `every` s after the
 * last one did. A race `lose` m away ends unseen, a car that is home goes past `gone` m.
 * `alley` is the second class, a lap of TALA in light cars (`mass` kg at most): it starts only with the player within `near` m of the quarter, can
 * be joined with `left` m to go, ends when none of its cars has come nearer to the finish for `stood` s, and pays more a kilometer, since it is short.
 */
export const RACE = {
  most: 4,
  beside: 2,
  every: [12, 30],
  first: 8,
  racers: [3, 4],
  length: [2000, 4000],
  grid: 14,
  min: 220,
  max: 430,
  far: [600, 1600],
  near: 600,
  lose: 2600,
  gone: 700,
  time: 150,
  police: 0.6,
  alley: { near: 300, min: 80, max: 450, racers: [2, 3], length: [1000, 1600], mass: 1300, time: 240, stood: 20, off: 30, every: [60, 120], left: 400, prizes: [18000, 8000, 3000] },
};

/**
 * The player in a race: joins within `range` m of a racing car with `left` m or more to go, is out after `off` s away from the
 * route or `late` s after the last racer is home, and is paid for a place by the kilometer. `boost` is how far the others ease off and push on to stay
 * near: their pace changes by `pull` for each meter between them and the place `aim` m ahead of the player that each of them goes for. One that
 * traffic has held up drives harder still, up to `chase` more at `far` m behind: it comes back by road or not at all, and never jumps.
 */
export const JOIN = { range: 90, left: 800, off: 8, late: 40, time: 360, prizes: [9000, 4000, 1500], boost: [0.68, 1.22], pull: 0.009, aim: [90, 60, 30, 5], chase: 0.3, far: 400 };

/** Free-drive range (m) and wait (s) before forcing a nearby race, and seconds a racer may stay off route. */
export const EMPTY_RANGE = 500;
export const EMPTY_TIME = 35;
export const RACER_OFF = 15;

const MIN_ROUTE = 1500;
const MAX_TURN = (100 * Math.PI) / 180;
const TRIES_PER_SEC = 12;
const NEAR_PLAYER = 150;
const PATROL_RANGE = 400;
const PATROL_AFTER = 15;
const PATROL_MIN = 200;
const PATROL_MAX = 420;
const PLACE_INTERVAL = 0.25;
const PIECE = 40;
const PIECE_CELL = 160;
const MAX_LEGS = 32;
const CROSS_CLUSTER = 18;
const MIN_ENTRY_ROOM = 15;
/** The shortest piece of road between two turns of a race in the alleys (m), the sharpest turn, and how many ways its search tries. */
const ALLEY_LEG = 30;
const ALLEY_TURN = (105 * Math.PI) / 180;
const ALLEY_TRIES = 500;
const CLASS_RANK = { expressway: 3, arterial: 2, mountain: 1 };

/** @param {Lane} lane @param {string | null} rallyRoad */
function allowedLane(lane, rallyRoad) {
  if (!lane || !lane.road) return false;
  if (lane.road.walkKind || lane.road.surface === 'stone') return false;
  if (lane.cls === 'street' || lane.cls === 'ramp' || lane.cls === 'forest') return false;
  if (lane.road.surface === 'gravel' || lane.road.surface === 'riverbed' || lane.road.surface === 'ford' || lane.road.def.ford || lane.road.def.tight) return false;
  if (rallyRoad && lane.road.id === rallyRoad) return false;
  return true;
}

/** @param {Lane} lane */
function roadKey(lane) {
  return `${lane.road.id}:${lane.dir}`;
}

/** @param {Lane} lane */
function roadRank(lane) {
  return CLASS_RANK[lane.cls] ?? 0;
}

/**
 * Compares two candidate links by road class rank, half-width, then smallest turn angle.
 * Positive means `a` is better than `b`.
 * @param {{ rank: number, hw: number, turn: number }} a
 * @param {{ rank: number, hw: number, turn: number }} b
 */
function compareCand(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (Math.abs(a.hw - b.hw) > 1e-4) return a.hw - b.hw;
  return b.turn - a.turn;
}

/** @param {number} cx @param {number} cz */
function cellKey(cx, cz) {
  return cx * 7919 + cz;
}

/**
 * Builds a connected route of allowed lanes from `(startLane, startS)` up to `targetLen` m.
 * Returns null if the walked route is shorter than `MIN_ROUTE`.
 * @param {import('../traffic/net.js').TrafficNet} net
 * @param {Lane} startLane
 * @param {number} startS
 * @param {number} targetLen
 * @param {() => number} rand
 * @param {string | null} [rallyRoad]
 * @param {number} [id]
 * @returns {RaceRoute | null}
 */
export function buildRaceRoute(net, startLane, startS, targetLen, rand = Math.random, rallyRoad = null, id = 0) {
  if (!allowedLane(startLane, rallyRoad)) return null;
  if (startS < 0 || startS >= startLane.length - 10) return null;

  /** @type {RouteLeg[]} */
  const legs = [];
  /** @type {Set<string>} */
  const visited = new Set();
  const qa = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const qb = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };

  let curLane = startLane;
  let curS = startS;
  let total = 0;

  for (let step = 0; step < MAX_LEGS && total < targetLen; step++) {
    visited.add(roadKey(curLane));
    const curRank = roadRank(curLane);
    const curHw = curLane.road.hw;

    const mids = curLane.mids
      .filter((m) => m.at > curS + 5 && m.at < curLane.length - 1)
      .sort((a, b) => a.at - b.at);

    /** @type {Link | null} */
    let midChoice = null;
    let i = 0;
    while (i < mids.length && !midChoice) {
      const clusterAt = mids[i].at;
      if (targetLen - total <= clusterAt - curS) break;
      /** @type {{ link: Link, rank: number, hw: number, turn: number }[]} */
      const cands = [];
      let j = i;
      while (j < mids.length && mids[j].at - clusterAt <= CROSS_CLUSTER) {
        const m = mids[j++];
        if (!allowedLane(m.lane, rallyRoad)) continue;
        if (visited.has(roadKey(m.lane))) continue;
        if (!m.lane.closed && m.lane.length - m.toS < MIN_ENTRY_ROOM) continue;
        net.sample(curLane, m.at, qa);
        net.sample(m.lane, m.toS, qb);
        const turn = Math.abs(wrapAngle(Math.atan2(qb.tx, qb.tz) - Math.atan2(qa.tx, qa.tz)));
        if (turn > MAX_TURN) continue;
        const rank = roadRank(m.lane);
        const hw = m.lane.road.hw;
        // Leave mid-lane only for a strictly larger road; equal or smaller roads continue straight.
        if (rank > curRank || (rank === curRank && hw > curHw + 1e-4)) {
          cands.push({ link: m, rank, hw, turn });
        }
      }
      if (cands.length) {
        cands.sort((a, b) => compareCand(b, a));
        const top = cands[0];
        const tied = cands.filter((c) => c.rank === top.rank && Math.abs(c.hw - top.hw) <= 1e-4 && Math.abs(c.turn - top.turn) < 0.05);
        midChoice = tied[Math.floor(rand() * tied.length)].link;
      }
      i = j;
    }

    if (midChoice) {
      const len = Math.max(0, midChoice.at - curS);
      legs.push({ lane: curLane, fromS: curS, toS: midChoice.at, len, after: 0, link: midChoice });
      total += len;
      curLane = midChoice.lane;
      curS = midChoice.toS;
      continue;
    }

    const remOnLane = curLane.length - curS;
    if (total + remOnLane >= targetLen) {
      const len = targetLen - total;
      legs.push({ lane: curLane, fromS: curS, toS: curS + len, len, after: 0, link: null });
      total += len;
      break;
    }

    if (curLane.closed) {
      legs.push({ lane: curLane, fromS: curS, toS: curLane.length, len: remOnLane, after: 0, link: null });
      total += remOnLane;
      break;
    }

    /** @type {{ link: Link, rank: number, hw: number, turn: number }[]} */
    const ends = [];
    for (const e of curLane.ends) {
      if (!allowedLane(e.lane, rallyRoad)) continue;
      if (visited.has(roadKey(e.lane))) continue;
      if (!e.lane.closed && e.lane.length - e.toS < MIN_ENTRY_ROOM) continue;
      net.sample(curLane, e.at, qa);
      net.sample(e.lane, e.toS, qb);
      const turn = Math.abs(wrapAngle(Math.atan2(qb.tx, qb.tz) - Math.atan2(qa.tx, qa.tz)));
      if (turn > MAX_TURN) continue;
      ends.push({ link: e, rank: roadRank(e.lane), hw: e.lane.road.hw, turn });
    }

    if (!ends.length) {
      legs.push({ lane: curLane, fromS: curS, toS: curLane.length, len: remOnLane, after: 0, link: null });
      total += remOnLane;
      break;
    }

    ends.sort((a, b) => compareCand(b, a));
    const top = ends[0];
    const tied = ends.filter((c) => c.rank === top.rank && Math.abs(c.hw - top.hw) <= 1e-4 && Math.abs(c.turn - top.turn) < 0.05);
    const chosen = tied[Math.floor(rand() * tied.length)].link;
    const leaves = Math.max(curS, Math.min(chosen.at, curLane.length));
    legs.push({ lane: curLane, fromS: curS, toS: leaves, len: leaves - curS, after: 0, link: chosen });
    total += remOnLane;
    curLane = chosen.lane;
    curS = chosen.toS;
  }

  if (total < MIN_ROUTE || !legs.length) return null;
  return laidOut(net, legs, total, id);
}

/**
 * A race round the quarter from `(startLane, startS)` back to it over its avenue and alleys (`tight`). Its rings are about 500 m, so it takes two or
 * three, and no piece of road is driven both ways. Null when there is none from here.
 * @param {import('../traffic/net.js').TrafficNet} net @param {Lane} startLane @param {number} startS @param {() => number} [rand] @param {number} [id]
 * @returns {RaceRoute | null}
 */
export function buildAlleyRoute(net, startLane, startS, rand = Math.random, id = 0) {
  const [least, most] = RACE.alley.length;
  /** @type {RouteLeg[]} */
  const legs = [];
  let tries = ALLEY_TRIES;
  const against = (/** @type {Lane} */ lane, /** @type {number} */ from, /** @type {number} */ to) => legs.some((l) => l.lane.road === lane.road && l.lane.dir !== lane.dir
    && Math.min(to, lane.length - l.fromS) - Math.max(from, lane.length - l.toS) > 5);
  /** @param {Lane} lane @param {number} s @param {number} total @returns {boolean} */
  const walk = (lane, s, total) => {
    if (--tries < 0) return false;
    const home = total + startS - s;
    // Where the route comes by again it goes on as it did before: a road of it that led two ways would show the player the wrong one.
    const again = legs.filter((l) => l.lane === lane && l.link && l.toS > s);
    if (lane === startLane && startS - s > ALLEY_LEG && home >= least && home <= most && !against(lane, s, startS) && !again.some((o) => o.toS < startS)) {
      legs.push({ lane, fromS: s, toS: startS, len: startS - s, after: 0, link: null });
      return true;
    }
    const ways = [...lane.mids, ...lane.ends].filter((l) => {
      if (again.some((o) => o.link !== l && l.at > o.fromS)) return false;
      if (!l.lane.road.def.tight || l.at - s < ALLEY_LEG || l.lane.length - l.toS < ALLEY_LEG || total + l.at - s > most || against(lane, s, l.at)) return false;
      const [a, b] = [net.sample(lane, l.at, { x: 0, z: 0, tx: 0, tz: 1, y: 0 }), net.sample(l.lane, l.toS, { x: 0, z: 0, tx: 0, tz: 1, y: 0 })];
      return Math.abs(wrapAngle(Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz))) <= ALLEY_TURN;
    }).map((link) => ({ link, by: rand() })).sort((a, b) => a.by - b.by);
    for (const { link } of ways) {
      legs.push({ lane, fromS: s, toS: link.at, len: link.at - s, after: 0, link });
      if (walk(link.lane, link.toS, total + link.at - s)) return true;
      legs.pop();
    }
    return false;
  };
  return walk(startLane, startS, 0) ? { .../** @type {RaceRoute} */ (laidOut(net, legs, legs.reduce((sum, l) => sum + l.len, 0), id)), alley: true } : null;
}

/**
 * The route along these legs: how far it is from each to the finish, its line on the map and where it ends. Null when that is in a tunnel.
 * @param {import('../traffic/net.js').TrafficNet} net @param {RouteLeg[]} legs @param {number} length @param {number} id
 * @returns {RaceRoute | null}
 */
function laidOut(net, legs, length, id) {
  const qa = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const { lane: startLane, fromS: startS } = legs[0];
  let after = 0;
  for (let k = legs.length - 1; k >= 0; k--) {
    legs[k].after = after;
    after += legs[k].len;
  }

  /** @type {[number, number][]} */
  const points = [];
  for (const leg of legs) {
    const step = 20;
    for (let s = leg.fromS; s < leg.toS; s += step) {
      net.sample(leg.lane, s, qa);
      points.push([qa.x, qa.z]);
    }
    net.sample(leg.lane, leg.toS, qa);
    points.push([qa.x, qa.z]);
  }
  const last = legs[legs.length - 1];
  if (last.lane.road.bores?.length) {
    const finPs = last.lane.dir > 0 ? last.toS : (last.lane.closed ? (last.lane.length - last.toS) % last.lane.length : last.lane.length - last.toS);
    if (last.lane.road.boreAt(finPs)) return null;
  }
  net.sample(last.lane, last.toS, qa);

  return {
    id,
    lanes: legs.map((l) => l.lane),
    legs,
    length,
    points,
    finish: { x: qa.x, z: qa.z, yaw: Math.atan2(qa.tx, qa.tz) },
    roadName: startLane.road.name || startLane.road.id.toUpperCase(),
    startLane,
    startS,
  };
}

/**
 * Checks whether any sampled point on `route` passes within `maxDist` m of `(x, z)`.
 * @param {RaceRoute} route @param {number} x @param {number} z @param {number} maxDist
 */
function routePassesNear(route, x, z, maxDist) {
  const maxSq = maxDist * maxDist;
  for (const pt of route.points) {
    const dx = pt[0] - x;
    const dz = pt[1] - z;
    if (dx * dx + dz * dz <= maxSq) return true;
  }
  return false;
}

/**
 * Up to which leg a car on leg `at` may be found again. A race in the alleys comes by the same place more than once, so there only the next one counts.
 * @param {RaceRoute} route @param {number} at
 */
export const legsTo = (route, at) => (route.alley ? Math.min(at + 2, route.legs.length) : route.legs.length);

/** Whether a car is still racing. @param {Agent} a */
function racing(a) {
  return !!a.race && !a.race.done && a.mode !== 'wreck' && a.fade > 0;
}

/**
 * Minimum meters a walk shortcut must save for a street racer to consider taking it.
 */
export const WALK_SAVE_MIN = 60;

/**
 * Checks whether taking `walkLink` from `route.legs[fromIdx]` rejoins `route` on a leg at or
 * after `fromIdx` while saving at least `minSave` m. Returns the exit link and distances, or null.
 * @param {RaceRoute} route @param {number} fromIdx @param {Link} walkLink @param {number} [minSave]
 */
export function walkShortcut(route, fromIdx, walkLink, minSave = WALK_SAVE_MIN) {
  const walkLane = walkLink.lane;
  if (!walkLane?.road?.walkKind) return null;
  const leg0 = route.legs[fromIdx];
  if (!leg0) return null;
  if (walkLink.at < leg0.fromS - 8 || walkLink.at > leg0.toS + 8) return null;
  const leftAtEntry = Math.max(0, leg0.toS - walkLink.at) + leg0.after;
  const to = legsTo(route, fromIdx);
  /** @type {{ exit: Link, targetAt: number, saved: number, walkDist: number, leftAtEntry: number, leftAtExit: number, entryS: number } | null} */
  let best = null;
  for (const exit of [...walkLane.ends, ...walkLane.mids]) {
    if (exit.at <= walkLink.toS + 5) continue;
    const walkDist = exit.at - walkLink.toS;
    for (let k = fromIdx; k < to; k++) {
      const leg = route.legs[k];
      if (exit.lane.road !== leg.lane.road || exit.lane.dir !== leg.lane.dir) continue;
      if (exit.toS < leg.fromS - 15 || exit.toS > leg.toS + 15) continue;
      if (k === fromIdx && exit.toS <= walkLink.at + 20) continue;
      const leftAtExit = Math.max(0, leg.toS - exit.toS) + leg.after;
      const saved = leftAtEntry - leftAtExit - walkDist;
      if (saved >= minSave && (!best || saved > best.saved)) {
        best = { exit, targetAt: k, saved, walkDist, leftAtEntry, leftAtExit, entryS: walkLink.toS };
      }
    }
  }
  return best;
}

/**
 * Remaining distance (m) for a racer along its route.
 * @param {Agent} a
 */
export function remaining(a) {
  const race = a.race;
  if (!race || race.done) return 0;
  const walk = /** @type {any} */ (race).walk;
  if (walk && a.lane?.road?.walkKind) {
    const span = Math.max(1, walk.exit.at - walk.entryS);
    const u = clamp((a.s - walk.entryS) / span, 0, 1);
    return walk.leftAtEntry + (walk.leftAtExit - walk.leftAtEntry) * u;
  }
  const legs = race.route.legs;
  const idx = Math.min(Math.max(0, race.at), legs.length - 1);
  const leg = legs[idx];
  if (a.lane && a.lane.road === leg.lane.road && a.lane.dir === leg.lane.dir) {
    return Math.max(0, leg.toS - a.s) + leg.after;
  }
  return leg.len + leg.after;
}

/**
 * Where the player is on a route, from leg `from` on: the leg and the meters left, or null when they are on none of its roads.
 * A player driving on a pedestrian walk that touches the route stays on route instead of timing out.
 * @param {import('../traffic/net.js').TrafficNet} net @param {RaceRoute} route
 * @param {{ x: number, z: number, yaw?: number }} p @param {number} [from]
 * @returns {{ at: number, left: number } | null}
 */
export function progressOn(net, route, p, from = 0) {
  let best = null;
  const to = legsTo(route, from);
  for (let k = from; k < to; k++) {
    const leg = route.legs[k];
    const { road } = leg.lane;
    const near = road.path.nearest(p.x, p.z);
    if (Math.hypot(p.x - near.x, p.z - near.z) > road.hwAt(near.s) + 8) continue;
    const s = net.laneS(leg.lane, near.s);
    if (s < leg.fromS - 40 || s > leg.toS + 40) continue;
    if (k > from) {
      // A later road of the route counts once the player drives along it, not where they only cross it.
      const t = road.path.sample(near.s);
      if ((t.tx * Math.sin(p.yaw ?? 0) + t.tz * Math.cos(p.yaw ?? 0)) * leg.lane.dir < 0.5) continue;
    }
    const left = Math.max(0, leg.toS - s) + leg.after;
    if (!best || left < best.left) best = { at: k, left };
  }
  if (best) return best;
  const kStart = Math.max(0, from - 1);
  for (const road of net.roads) {
    if (!road.walkKind) continue;
    const near = road.path.nearest(p.x, p.z);
    if (Math.hypot(p.x - near.x, p.z - near.z) > road.hwAt(near.s) + 5) continue;
    /** @type {{ ps: number, left: number }[]} */
    const touches = [];
    for (const lane of net.byRoad.get(road.id) || []) {
      for (const link of [...lane.ends, ...lane.mids]) {
        for (let k = kStart; k < to; k++) {
          const leg = route.legs[k];
          if (link.lane.road !== leg.lane.road || link.lane.dir !== leg.lane.dir) continue;
          if (link.toS < leg.fromS - 30 || link.toS > leg.toS + 30) continue;
          const ps = lane.dir > 0 ? link.at : road.path.length - link.at;
          const left = Math.max(0, leg.toS - link.toS) + leg.after;
          touches.push({ ps, left });
        }
      }
    }
    if (!touches.length) continue;
    touches.sort((a, b) => a.ps - b.ps);
    const first = touches[0];
    const last = touches[touches.length - 1];
    const span = last.ps - first.ps;
    const u = clamp((near.s - first.ps) / Math.max(span, 0.01), 0, 1);
    // By one mouth only it is a way off: what they have driven down it they have to come back. Nobody wins on the steps.
    const left = span > 5 ? first.left + (last.left - first.left) * u : first.left + Math.abs(near.s - first.ps);
    return { at: from, left: Math.max(left, 5) };
  }
  return null;
}

export class StreetRaces {
  /**
   * @param {import('../traffic/net.js').TrafficNet} net
   * @param {() => number} [rand]
   */
  constructor(net, rand = Math.random) {
    this.net = net;
    this.rand = rand;
    this.timer = RACE.first;
    this.tryBudget = 0;
    this.tryCount = 0;
    /** @type {boolean | null} */
    this.wantNear = null;
    /** @type {any} */
    this.pendingFallback = null;
    this.nextId = 1;
    /** What happened to the player since `takeNews`. @type {RaceNews[]} */
    this.news = [];
    /** The races that are on, the nearest first. @type {ActiveRace[]} */
    this.list = [];
    /** @type {Agent[]} */
    this.leaving = [];
    /** Where a race of the alleys may start, and the seconds to the next. @type {{ lane: Lane, s0: number, x: number, z: number }[]} */
    this.alleys = [];
    this.alleyWait = 0;
    this._q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };

    /** @type {Map<number, { lane: Lane, s0: number, x: number, z: number }[]>} */
    this.pieces = new Map();
    const q = this._q;
    for (const lane of net?.lanes ?? []) {
      const tight = !!lane.road.def.tight;
      if (!tight && !allowedLane(lane, null)) continue;
      if (lane.index !== 0) continue;
      for (let s0 = 0; s0 < lane.length; s0 += PIECE) {
        const midS = Math.min(lane.length, s0 + PIECE / 2);
        if (lane.road.bores?.length) {
          const ps = lane.dir > 0 ? midS : (lane.closed ? (lane.length - midS) % lane.length : lane.length - midS);
          if (lane.road.boreAt(ps)) continue;
        }
        net.sample(lane, midS, q);
        if (tight) {
          this.alleys.push({ lane, s0, x: q.x, z: q.z });
          continue;
        }
        const key = cellKey(Math.floor(q.x / PIECE_CELL), Math.floor(q.z / PIECE_CELL));
        let list = this.pieces.get(key);
        if (!list) this.pieces.set(key, (list = []));
        list.push({ lane, s0, x: q.x, z: q.z });
      }
    }
  }

  /** The race the player is in, or else the nearest one. @returns {ActiveRace | null} */
  get active() {
    return this.list.find((r) => r.player) ?? this.list[0] ?? null;
  }

  reset() {
    this.list = [];
    this.news.length = 0;
    this.leaving.length = 0;
    this.timer = RACE.first;
    this.tryBudget = 0;
    this.tryCount = 0;
    this.wantNear = null;
    this.pendingFallback = null;
    this.alleyWait = 0;
  }

  /** Whether the player is in the race that is on. */
  get joined() {
    return this.list.some((r) => r.player);
  }

  /** What happened to the player since the last call. */
  takeNews() {
    return this.news.splice(0);
  }

  /** The race the player may join now: beside a racing car, on the route, with enough of it left. @param {RaceScene['player']} player */
  joinable(player) {
    if (this.joined) return null;
    return this.list.find((race) => {
      // Out of a grid race is out: it was entered at its line. And nobody wins twice.
      if (race.grid || race.won) return false;
      const on = this.beside(race, player);
      return !!on && on.left > (race.route.alley ? RACE.alley.left : JOIN.left);
    }) ?? null;
  }

  /** Where the player is on the route of a race with a racing car near them, or null. @param {ActiveRace} race @param {RaceScene['player']} player */
  beside(race, player) {
    const near = race.cars.filter((a) => racing(a) && Math.hypot(a.x - player.x, a.z - player.z) < JOIN.range);
    if (!near.length) return null;
    if (!race.route.alley) return progressOn(this.net, race.route, player);
    // One who follows a racer round a corner is still on the leg before.
    const at = Math.min(...near.map((a) => a.race?.at ?? 0));
    return progressOn(this.net, race.route, player, at) ?? progressOn(this.net, race.route, player, Math.max(0, at - 1));
  }

  /** Puts the player in the race. @param {RaceScene['player']} player */
  join(player) {
    const race = this.joinable(player);
    if (!race) return false;
    const on = /** @type {{ at: number, left: number }} */ (this.beside(race, player));
    race.player = { ...on, off: 0, place: race.count + 1, gap: 0 };
    race.placeTimer = 0;
    return true;
  }

  /** Follows the player along the route, to the finish or out of the race. @param {number} dt @param {ActiveRace} race @param {RaceScene['player']} player */
  stepPlayer(dt, race, player) {
    const me = race.player;
    if (!me) return;
    const on = progressOn(this.net, race.route, player, me.at);
    if (on) {
      me.at = on.at;
      me.left = on.left;
      me.off = 0;
    } else me.off += dt;
    const { grid } = race;
    if (on && on.left < 0.05) {
      const place = race.finishOrder.length + 1;
      const prize = grid ? gridPrize(grid.event, place, race.route.length - GRID.back) : Math.round((((race.route.alley ? RACE.alley : JOIN).prizes[place - 1] ?? 0) * race.route.length) / 1000 / 500) * 500;
      this.news.push({ type: 'finish', place, total: race.count + 1, prize, grid, time: race.time,
        table: grid && gridTable(grid.home, race.time, race.cars.filter(racing).map((a) => ({ name: a.kind.name, gap: remaining(a) })).sort((a, b) => a.gap - b.gap)) });
      race.won = true;
      this.leave(race);
      return;
    }
    if (!race.cars.some(racing) && race.finishOrder.length) race.waiting += dt;
    const reason = me.off > (grid ? GRID.off : JOIN.off) ? 'OFF THE ROUTE' : race.waiting > (grid ? GRID.late : JOIN.late) || race.time > (grid ? GRID.time : JOIN.time) ? 'TOO LATE' : '';
    if (reason) {
      this.news.push({ type: 'out', reason });
      this.leave(race);
    }
  }

  /** Takes the player out of the race they are in, if any. @param {string} reason */
  drop(reason) {
    const race = this.list.find((r) => r.player);
    if (!race) return;
    this.news.push({ type: 'out', reason });
    this.leave(race);
  }

  /** The player is no longer in the race, and the others drive for themselves again. @param {ActiveRace} race */
  leave(race) {
    race.player = null;
    for (const a of race.cars) if (a.race) a.race.boost = undefined;
  }

  /** @param {number} lo @param {number} hi */
  range(lo, hi) {
    return lo + this.rand() * (hi - lo);
  }

  /**
   * Picks allowed lane pieces between `min` and `max` m of `player`.
   * @param {{ x: number, z: number }} player @param {number} min @param {number} max
   * @param {string | null} rallyRoad
   */
  candidatesNear(player, min, max, rallyRoad) {
    /** @type {{ lane: Lane, s0: number, x: number, z: number }[]} */
    const out = [];
    const c0 = Math.floor((player.x - max) / PIECE_CELL);
    const c1 = Math.floor((player.x + max) / PIECE_CELL);
    const r0 = Math.floor((player.z - max) / PIECE_CELL);
    const r1 = Math.floor((player.z + max) / PIECE_CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const list = this.pieces.get(cellKey(cx, cz));
        if (!list) continue;
        for (const p of list) {
          if (!allowedLane(p.lane, rallyRoad)) continue;
          const d = Math.hypot(p.x - player.x, p.z - player.z);
          if (d < min - PIECE / 2 || d > max + PIECE / 2) continue;
          out.push(p);
        }
      }
    }
    return out;
  }

  /**
   * Evaluates one candidate start piece and builds a route plus uncrowded grid slots if valid.
   * @param {{ lane: Lane, s0: number }} piece
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {RaceScene} scene
   * @param {number} count
   * @param {string | null} rallyRoad
   * @param {number} id
   * @param {number[]} ring meters from the player @param {boolean} [alley] a race of the alleys
   */
  tryCandidate(piece, sim, scene, count, rallyRoad, id, ring, alley = false) {
    const lane = piece.lane;
    const s = Math.min(lane.length - 12, piece.s0 + this.rand() * PIECE);
    if (s < 0) return null;
    if (lane.road.bores?.length) {
      const ps = lane.dir > 0 ? s : (lane.closed ? (lane.length - s) % lane.length : lane.length - s);
      if (lane.road.boreAt(ps)) return null;
    }
    const q = this._q;
    this.net.sample(lane, s, q);
    const dist = Math.hypot(q.x - scene.player.x, q.z - scene.player.z);
    if (dist < ring[0] || dist > ring[1]) return null;
    if (scene.seen && scene.seen(q.x, q.y, q.z)) return null;

    const route = alley ? buildAlleyRoute(this.net, lane, s, this.rand, id) : buildRaceRoute(this.net, lane, s, this.range(RACE.length[0], RACE.length[1]), this.rand, rallyRoad, id);
    if (!route) return null;

    const sameDir = (this.net.byRoad.get(lane.road.id) || [])
      .filter((l) => l.dir === lane.dir)
      .sort((a, b) => a.index - b.index);
    const abreast = sameDir.length >= 2 ? 2 : 1;
    const gridLanes = sameDir.slice(0, abreast);
    const rows = Math.ceil(count / abreast);
    const firstLegEnd = route.legs[0].toS;

    if (firstLegEnd - s < (rows - 1) * RACE.grid + 10) return null;

    /** @type {{ lane: Lane, s: number, x: number, y: number, z: number, tx: number, tz: number }[]} */
    const slots = [];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / abreast);
      const col = i % abreast;
      const spotLane = gridLanes[col];
      const spotS = s + (rows - 1 - row) * RACE.grid;
      if (spotS < 0 || spotS > spotLane.length - 10) return null;
      if (spotLane.road.bores?.length) {
        const ps = spotLane.dir > 0 ? spotS : (spotLane.closed ? (spotLane.length - spotS) % spotLane.length : spotLane.length - spotS);
        if (spotLane.road.boreAt(ps)) return null;
      }
      if (sim.crowded(spotLane, spotS, 12, 12)) return null;
      this.net.sample(spotLane, spotS, q);
      if (scene.seen && scene.seen(q.x, q.y, q.z)) return null;
      slots.push({ lane: spotLane, s: spotS, x: q.x, y: q.y, z: q.z, tx: q.tx, tz: q.tz });
    }

    return { route, slots, dist, near: routePassesNear(route, scene.player.x, scene.player.z, NEAR_PLAYER) };
  }

  /**
   * Spawns the race cars on `slots` with distinct kinds from `RIVALS`.
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {{ route: RaceRoute, slots: { lane: Lane, s: number, x: number, y: number, z: number, tx: number, tz: number }[], dist: number }} pick
   * @returns {ActiveRace}
   */
  spawnRace(sim, pick) {
    const count = pick.slots.length;
    const all = RIVALS.filter((k) => !pick.route.alley || k.mass < RACE.alley.mass);
    let pool = [...all];
    /** @type {Agent[]} */
    const cars = [];
    for (let i = 0; i < count; i++) {
      if (!pool.length) pool = [...all];
      const kIdx = Math.floor(this.rand() * pool.length);
      const kind = pool.splice(kIdx, 1)[0];
      const sl = pick.slots[i];
      const factor = kind.speed[0] + this.rand() * (kind.speed[1] - kind.speed[0]);
      const speed = sl.lane.limit * 0.5;
      const paint = kind.paint[Math.floor(this.rand() * kind.paint.length)];
      const a = /** @type {Agent} */ ({
        id: sim.nextId++,
        kind,
        paint,
        lane: sl.lane,
        s: sl.s,
        speed,
        factor,
        x: sl.x,
        y: sl.y,
        z: sl.z,
        yaw: Math.atan2(sl.tx, sl.tz),
        vx: sl.tx * speed,
        vz: sl.tz * speed,
        yawRate: 0,
        ex: 0,
        ez: 0,
        cap: Infinity,
        capUntil: 0,
        plan: null,
        end: null,
        changeDuration: 0,
        changeTimer: 0,
        mode: 'drive',
        age: 0,
        wreckAge: 0,
        laneHold: 0,
        duel: false,
        signal: 0,
        signalTimer: 0,
        signalTarget: null,
        nextChange: 0,
        inertia: (kind.mass * (kind.length ** 2 + kind.width ** 2)) / 12,
        brake: 0,
        fade: 1,
        race: { id: pick.route.id, route: pick.route, at: 0, place: i + 1, done: false, count },
      });
      sim.choose(a);
      sim.agents.push(a);
      cars.push(a);
    }

    const active = {
      id: pick.route.id,
      roadName: pick.route.roadName,
      route: pick.route,
      cars,
      count,
      time: 0,
      distance: pick.dist,
      finishOrder: [],
      placeTimer: 0,
      patrolAsked: false,
      player: null,
      waiting: 0,
      away: pick.dist,
    };
    this.list.push(active);
    this.list.sort((a, b) => a.away - b.away);
    this.timer = this.range(RACE.every[0], RACE.every[1]);
    this.tryBudget = 0;
    return active;
  }

  /**
   * Attempts up to `maxTries` candidate starts to launch a race now.
   * Prefers routes passing within 150 m of the player two times in three; with a race near the player already, it looks farther out.
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {RaceScene} scene
   * @param {number} maxTries
   * @param {boolean} [flush]
   */
  trySpawn(sim, scene, maxTries, flush = false) {
    const rallyRoad = scene.rally ? (sim.rallyRoad || 'kuro') : sim.rallyRoad;
    const out = !scene.near && this.list.some((r) => r.away < RACE.near);
    const ring = out ? RACE.far : [RACE.min, RACE.max];
    const pieces = this.candidatesNear(scene.player, ring[0], ring[1], rallyRoad);
    if (!pieces.length) return null;
    if (scene.near) {
      if (this.wantNear === false) this.wantNear = null;
    } else if (out) {
      this.wantNear = false;
    }
    if (this.wantNear === null) {
      this.wantNear = this.rand() < 2 / 3;
      this.tryCount = 0;
      this.pendingFallback = null;
    }
    const count = RACE.racers[0] + Math.floor(this.rand() * (RACE.racers[1] - RACE.racers[0] + 1));
    const id = this.nextId;
    for (let t = 0; t < maxTries; t++) {
      this.tryCount++;
      const piece = pieces[Math.floor(this.rand() * pieces.length)];
      const pick = this.tryCandidate(piece, sim, scene, count, rallyRoad, id, ring);
      if (!pick) continue;
      if (!this.wantNear || pick.near) {
        this.wantNear = null;
        this.pendingFallback = null;
        this.tryCount = 0;
        this.nextId++;
        return this.spawnRace(sim, pick);
      }
      if (!this.pendingFallback) this.pendingFallback = pick;
    }
    if ((flush || this.tryCount >= TRIES_PER_SEC) && this.pendingFallback) {
      const pick = this.pendingFallback;
      this.wantNear = null;
      this.pendingFallback = null;
      this.tryCount = 0;
      this.nextId++;
      return this.spawnRace(sim, pick);
    }
    if (flush || this.tryCount >= TRIES_PER_SEC) {
      this.wantNear = null;
      this.tryCount = 0;
      this.pendingFallback = null;
    }
    return null;
  }

  /**
   * Starts a race of the alleys when it is time for one and the player is near them. With as many races on as there may be, the farthest makes room.
   * @param {number} dt @param {import('../traffic/sim.js').TrafficSim} sim @param {RaceScene} scene @param {number} limit
   * @returns {ActiveRace | null}
   */
  stepAlley(dt, sim, scene, limit) {
    this.alleyWait -= dt;
    const { near, min, max, racers, every } = RACE.alley;
    const { player } = scene;
    if (this.alleyWait > 0 || this.list.some((r) => r.route.alley) || !this.alleys.some((p) => Math.hypot(p.x - player.x, p.z - player.z) < near)) return null;
    const full = this.list.length >= limit ? this.list[this.list.length - 1] : null;
    if (full && (scene.pursuit || full.player || full.away < RACE.near)) return null;
    this.alleyWait = 0.5;
    const count = racers[0] + Math.floor(this.rand() * (racers[1] - racers[0] + 1));
    const pick = this.tryCandidate(this.alleys[Math.floor(this.rand() * this.alleys.length)], sim, scene, count, null, this.nextId, [min, max], true);
    if (!pick) return null;
    this.nextId++;
    if (full) this.retire(full, sim, scene);
    const { timer } = this;
    const race = this.spawnRace(sim, pick);
    // The races on the other roads keep their own time.
    this.timer = timer;
    this.alleyWait = this.range(every[0], every[1]);
    return race;
  }

  /** Takes a race off the list; its cars go once nobody sees them. @param {ActiveRace} race @param {import('../traffic/sim.js').TrafficSim} sim @param {RaceScene} scene */
  retire(race, sim, scene) {
    for (const a of race.cars) {
      if (!sim.agents.includes(a) || a.mode === 'wreck' || a.fade <= 0) continue;
      if (a.race && !a.race.done) {
        a.race.done = true;
        if (!scene.seen || !scene.seen(a.x, a.y, a.z)) a.fade = 0;
        else this.leaving.push(a);
      }
    }
    const idx = this.list.indexOf(race);
    if (idx >= 0) this.list.splice(idx, 1);
  }

  /**
   * Forces a race start now for tests and debug checks; with one on it gives the nearest.
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {RaceScene} scene
   * @returns {ActiveRace | null}
   */
  start(sim, scene) {
    if (this.active) return this.active;
    if (scene.duel || scene.rally) return null;
    return this.trySpawn(sim, scene, 48, true);
  }

  /**
   * Starts a race from a square beside a road: its parked cars drive off as the racers, and the player is one of them.
   * @param {import('../traffic/sim.js').TrafficSim} sim @param {RaceScene} scene @param {Agent[]} crew @param {{ road: string, dir: 1 | -1 }} from which way they leave
   * @returns {ActiveRace | null}
   */
  startMeet(sim, scene, crew, from) {
    if (this.joined || !crew.length) return null;
    const lane = (this.net.byRoad.get(from.road) || []).find((l) => l.dir === from.dir && l.index === 0);
    if (!lane) return null;
    const at = crew.map((a) => this.net.laneS(lane, lane.road.path.nearest(a.x, a.z).s));
    const start = Math.min(...at);
    const turn = at.map((s) => at.filter((o) => o > s).length);
    let route = null;
    for (let k = 0; k < 12 && !route; k++) route = buildRaceRoute(this.net, lane, start, this.range(RACE.length[0], RACE.length[1]), this.rand, sim.rallyRoad, this.nextId);
    if (!route) return null;
    this.nextId++;
    if (this.list.length >= RACE.most) this.retire(this.list[this.list.length - 1], sim, scene);
    crew.forEach((a, i) => {
      const q = this.net.sample(lane, at[i], this._q);
      // They stand off their lane, and steer onto it as any car does that a hit has thrown off.
      Object.assign(a, { empty: false, mode: 'drive', lane, s: at[i], ex: a.x - q.x, ez: a.z - q.z, speed: 0, factor: a.kind.speed[1], brake: 0,
        // One after the other, the foremost first, and each in the lane it comes to: together they would run into each other.
        cap: 0, capUntil: sim.time + turn[i] * 0.9, nextChange: sim.time + 7, race: { id: route.id, route, at: 0, place: i + 1, done: false, count: crew.length } });
      sim.choose(a);
    });
    const race = {
      id: route.id, roadName: route.roadName, route, cars: crew, count: crew.length, time: 0, distance: 0, finishOrder: [], placeTimer: 0, patrolAsked: false,
      // From the square it takes a moment to be on the route.
      player: { at: 0, left: route.length, off: -JOIN.off, place: crew.length + 1, gap: 0 }, waiting: 0, away: 0,
    };
    this.list.unshift(race);
    return race;
  }

  /**
   * Advances timers, spawns a race when due, updates places, requests a patrol at 15 s,
   * and fades finished racers when out of sight. Returns the newly started race if one began.
   * @param {number} dt
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {RaceScene} scene
   * @returns {ActiveRace | null}
   */
  step(dt, sim, scene) {
    if (this.leaving.length) {
      const next = [];
      for (const a of this.leaving) {
        if (!sim.agents.includes(a) || a.fade <= 0) continue;
        const far = Math.hypot(a.x - scene.player.x, a.z - scene.player.z);
        if (far > RACE.gone) {
          a.fade = 0;
          continue;
        }
        if (!scene.seen || !scene.seen(a.x, a.y, a.z)) {
          a.fade = Math.max(0, a.fade - dt * 1.5);
          if (a.fade <= 0) continue;
        }
        next.push(a);
      }
      this.leaving = next;
    }

    for (const race of [...this.list]) this.stepOne(dt, race, sim, scene);
    this.list.sort((a, b) => a.away - b.away);
    const limit = scene.pursuit ? RACE.beside : RACE.most;
    if (scene.duel || scene.rally || this.list.some((r) => r.grid && r.player)) {
      this.tryBudget = 0;
      return null;
    }
    const lap = this.stepAlley(dt, sim, scene, limit);
    if (lap) return lap;
    const evict = scene.near && !scene.pursuit && this.list.length >= limit ? this.list[this.list.length - 1] : null;
    if (this.list.length >= limit && !(evict && !evict.player && evict.away > EMPTY_RANGE)) {
      this.tryBudget = 0;
      return null;
    }
    if (scene.near) this.timer = 0;
    this.timer = Math.max(0, this.timer - dt);
    if (this.timer > 0) return null;
    this.tryBudget = Math.min(TRIES_PER_SEC, this.tryBudget + dt * TRIES_PER_SEC);
    const tries = Math.floor(this.tryBudget);
    if (tries < 1) return null;
    this.tryBudget -= tries;
    const started = this.trySpawn(sim, scene, tries);
    if (started && evict) this.retire(evict, sim, scene);
    return started;
  }

  /** Before GO: a red lamp a second, and nobody moves. @param {number} dt @param {ActiveRace} race @param {RaceScene} scene */
  stepLamps(dt, race, scene) {
    const grid = /** @type {NonNullable<ActiveRace['grid']>} */ (race.grid);
    grid.hold -= dt;
    race.away = 0;
    const lamps = Math.min(3, Math.floor((GRID.hold - grid.hold) / (GRID.hold / 4)));
    if (lamps > grid.lamps) {
      grid.lamps = lamps;
      this.news.push({ type: 'lamp', count: 4 - lamps });
    }
    if (grid.hold <= 0) this.news.push({ type: 'go' });
    const on = race.player && progressOn(this.net, race.route, scene.player, 0);
    if (race.player && on) race.player.left = on.left;
  }

  /** One race: the finish, the places, the patrol, the player in it and its end. @param {number} dt @param {ActiveRace} race @param {import('../traffic/sim.js').TrafficSim} sim @param {RaceScene} scene */
  stepOne(dt, race, sim, scene) {
    if (race.grid && race.grid.hold > 0) return this.stepLamps(dt, race, scene);
    race.time += dt;
    if (race.grid && race.time >= GRID.peace) for (const a of race.cars) if (a.race) a.race.peace = false;
    const lastIdx = race.route.legs.length - 1;
    const lastLeg = race.route.legs[lastIdx];

    let alive = 0;
    let present = 0;
    let allFar = true;
    race.away = Infinity;
    for (const a of race.cars) {
      const inSim = sim.agents.includes(a);
      if (!inSim || a.fade <= 0 || a.mode === 'wreck' || !a.race) continue;
      if (!a.race.done) {
        let onRoute = false;
        const raceState = /** @type {any} */ (a.race);
        if (a.lane) {
          if (a.lane.road.walkKind && raceState.walk) {
            onRoute = true;
          } else {
            for (let k = Math.max(0, a.race.at); k < legsTo(race.route, a.race.at); k++) {
              const leg = race.route.legs[k];
              if (leg.lane.road === a.lane.road && leg.lane.dir === a.lane.dir) {
                onRoute = true;
                break;
              }
            }
          }
        }
        if (onRoute) {
          raceState.off = 0;
        } else {
          raceState.off = (raceState.off || 0) + dt;
          // Knocked across the avenue or into the wrong alley, it drives back: a lap has no other way on.
          if (race.route.alley && a.mode === 'drive' && !a.man && !a.curve && (a.routeTimer = (a.routeTimer ?? 0) - dt) <= 0) {
            const leg = race.route.legs[Math.min(a.race.at, lastIdx)];
            sim.planRoute(a, [{ lane: leg.lane, s: leg.toS - 1 }]);
          }
          if (raceState.off >= (race.route.alley ? RACE.alley.off : RACER_OFF)) {
            a.race = null;
            continue;
          }
        }
      }
      present++;
      const far = Math.hypot(a.x - scene.player.x, a.z - scene.player.z);
      race.away = Math.min(race.away, far);
      if (far <= RACE.lose) allFar = false;
      if (!a.race.done) {
        const atFinish = a.race.at >= lastIdx
          && a.lane.road === lastLeg.lane.road
          && a.lane.dir === lastLeg.lane.dir
          && a.s >= lastLeg.toS - 4;
        if (atFinish) {
          a.race.done = true;
          race.finishOrder.push(a);
          race.grid?.home.push({ name: a.kind.name, time: race.time });
          a.race.place = race.finishOrder.length;
          this.leaving.push(a);
        } else {
          alive++;
        }
      }
    }

    race.placeTimer -= dt;
    if (race.placeTimer <= 0) {
      race.placeTimer = PLACE_INTERVAL;
      const running = race.cars.filter((a) => sim.agents.includes(a) && a.mode !== 'wreck' && a.fade > 0 && a.race && !a.race.done);
      running.sort((p, q) => remaining(p) - remaining(q));
      const base = race.finishOrder.length;
      const me = race.player;
      const before = me ? running.filter((a) => remaining(a) < me.left).length : 0;
      running.forEach((a, idx) => {
        if (!a.race) return;
        a.race.place = base + idx + 1 + (me && idx >= before ? 1 : 0);
        if (!me) return;
        const behind = remaining(a) - me.left;
        const no = race.cars.indexOf(a);
        const pace = race.grid ? gridPace(no, race.count) : null;
        const high = pace?.fades && me.left < race.route.length * 0.6 ? 0.85 : Infinity;
        a.race.boost = Math.min(high, clamp(1.02 + (a.id % 4) * 0.03 + (behind + (pace?.aim ?? JOIN.aim[no] ?? 0)) * JOIN.pull, JOIN.boost[0], JOIN.boost[1] + JOIN.chase * clamp((behind - 100) / (JOIN.far - 100), 0, 1)));
      });
      if (me) {
        me.place = base + before + 1;
        const other = running[before ? before - 1 : 0];
        me.gap = other ? me.left - remaining(other) : 0;
      }
    }

    if (!race.patrolAsked && !race.route.alley && !race.grid && race.time >= PATROL_AFTER && race.away < RACE.near && !scene.pursuit) {
      race.patrolAsked = true;
      const hasPatrol = sim.units().some((u) => {
        if (u.mode === 'wreck' || u.undercover) return false;
        if (Math.hypot(u.x - scene.player.x, u.z - scene.player.z) <= PATROL_RANGE) return true;
        return race.cars.some((r) => sim.agents.includes(r) && r.mode !== 'wreck' && Math.hypot(u.x - r.x, u.z - r.z) <= PATROL_RANGE);
      });
      if (!hasPatrol) {
        for (let k = 0; k < 6; k++) {
          const u = sim.spawnUnit(scene.player, 'police', PATROL_MIN, PATROL_MAX);
          if (!u) break;
          if (!scene.seen || !scene.seen(u.x, u.y, u.z)) break;
          const idx = sim.agents.indexOf(u);
          if (idx >= 0) sim.agents.splice(idx, 1);
        }
      }
    }

    this.stepPlayer(dt, race, scene.player);
    // Somebody parked in the alley: nobody gets by however they shunt, and the next race would wait for this one.
    const togo = race.route.alley ? race.cars.filter(racing).reduce((sum, a) => sum + remaining(a), 0) : 0;
    if (!race.route.alley || race.player || togo < (race.togo ?? Infinity) - 10) {
      race.togo = togo;
      race.stood = 0;
    } else race.stood = (race.stood ?? 0) + dt;
    if (!race.player && (alive === 0 || race.stood > RACE.alley.stood || race.time >= (race.route.alley ? RACE.alley.time : RACE.time) || (present > 0 && allFar))) {
      for (const a of race.cars) {
        if (!sim.agents.includes(a) || a.mode === 'wreck' || a.fade <= 0) continue;
        if (a.race && !a.race.done) {
          a.race.done = true;
          if (allFar && (!scene.seen || !scene.seen(a.x, a.y, a.z))) a.fade = 0;
          else this.leaving.push(a);
        }
      }
      this.list.splice(this.list.indexOf(race), 1);
    }
  }
}
