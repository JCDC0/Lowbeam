/**
 * Ongoing police chases of street racers (up to heat 5 and 30 units). Pure: no three.js, no DOM.
 * Reuses `buildRaceRoute` from `street-race.js`, `roster` from `police/units.js`, and
 * `canSpawnAt`/`SPAWN_MIN` from `police/dispatch.js`.
 */

import { clamp, wrapAngle } from '../core/mathx.js';
import { RIVALS } from '../traffic/kinds.js';
import { UNIT_BY_ID, roster } from '../police/units.js';
import { CLOSING_FAR, closingSpeed } from '../police/director.js';
import { SPAWN_MIN, canSpawnAt } from '../police/dispatch.js';
import { CHASE_FREE } from '../traffic/sim.js';
import { buildRaceRoute } from './street-race.js';

/** @typedef {import('../traffic/net.js').Lane} Lane */
/** @typedef {import('../traffic/net.js').Link} Link */
/** @typedef {import('../traffic/sim.js').Agent} Agent */
/** @typedef {import('./street-race.js').RaceRoute} RaceRoute */
/**
 * @typedef {{
 *   player: { x: number, y?: number, z: number, speed?: number, yaw?: number },
 *   pursuit?: boolean,
 *   duel?: boolean,
 *   rally?: boolean,
 *   joined?: boolean,
 *   limit?: number,
 *   road?: string,
 *   fogFar?: number,
 *   viewYaw?: number,
 *   seen?: (x: number, y: number, z: number) => boolean,
 * }} ChaseScene
 * @typedef {{
 *   id: number, heat: number, roadName: string, route: RaceRoute,
 *   racers: Agent[], units: Agent[], targetUnits: number, quota: number, spawned: number,
 *   spawnBudget: number, climbTimer: number, time: number, last: number,
 *   announced: boolean, distance: number, wholeRace: boolean,
 *   packTimer: number, provoked: boolean,
 * }} ActiveChase
 * @typedef {
 *   | { type: 'spotted', heat: number, units: number, roadName: string }
 *   | { type: 'ended', reason: 'busted' | 'escaped' | 'wrecked' | 'lost', dist: number, heat: number }
 *   | { type: 'racerStopped', prize: number, heat: number }
 *   | { type: 'provoked', units: number }
 * } ChaseNews
 */

export const CHASE = {
  first: 40,
  every: [70, 140],
  min: 260,
  max: 520,
  lose: 900,
  units: [3, 6, 11, 19, 30],
  weights: [0.28, 0.24, 0.2, 0.15, 0.13],
  /** While the police are after the player too: so many units at each heat, and the next chase this soon. */
  beside: [3, 5, 7, 9, 12],
  soon: [12, 35],
  /** It begins on the player's road in front of them: behind lies what the pursuit has wrecked. Its racers keep about `ahead` m in front, by up to these factors of their pace, and are given up `behind` m behind. */
  ahead: 140,
  stay: [0.35, 1.5],
  behind: 320,
  climb: 45,
  last: [70, 150],
};

const QUIET_AFTER = 25;
const SPAWN_WINDOW = 10;
const BUST_SPEED = 3;
const BUST_TIME = 3;
const BUST_RANGE = 14;
const BUST_UNITS = 3;
const BOX_HOLD = 5;
const ESCAPE_STAGGER = 0.35;
const ANNOUNCE_RANGE = 450;
const PROVOKE_HIT = 6;
const PROVOKE_RANGE = 30;
const PROVOKE_TIME = 6;
/** How far behind every racer a unit is given up and another sent (m); one that crawls (m/s, s) while they race on sooner, or it stands in everybody's way. */
const STRAGGLER = 330;
const CRAWL = { speed: 8, after: 2, far: 55 };
/** The player's pursuit takes over half of a pack, so many at least and at most, from this near (m); while it runs one more turns every so many seconds from this near. */
const TURN = { min: 3, max: 6, near: 200, every: 3, pass: 45 };
/** The cars this near ahead of a stuck racer clear the junction (m). */
const PUSH_RANGE = 28;
const RACER_STOPPED_PAY = 4000;
const ROUTE_PASS_LIMIT = 900;
const ROUTE_EXTEND_REMAINING = 750;
const ROUTE_TARGET_LEN = 2600;
const GRID_SPACING = 14;
const PIECE = 40;
const PIECE_CELL = 160;
const TRIES_PER_SEC = 12;
const MAX_CANDIDATES = 12;
const MAX_TURN = (100 * Math.PI) / 180;
const CLASS_RANK = { expressway: 3, arterial: 2, mountain: 1 };

/** @param {Lane} lane @param {string | null} rallyRoad */
function allowedLane(lane, rallyRoad) {
  if (!lane || !lane.road) return false;
  if (lane.cls === 'street' || lane.cls === 'ramp' || lane.cls === 'forest') return false;
  if (lane.road.surface === 'gravel') return false;
  if (rallyRoad && lane.road.id === rallyRoad) return false;
  return true;
}

/** @param {number} cx @param {number} cz */
function cellKey(cx, cz) {
  return cx * 7919 + cz;
}

/** Minimum distance from the first `maxDist` m of `route.points` to `(px, pz)`. @param {RaceRoute} route @param {number} px @param {number} pz @param {number} maxDist */
function nearestInFirst(route, px, pz, maxDist) {
  const pts = route.points;
  if (!pts.length) return Infinity;
  let distAlong = 0;
  let best = Math.hypot(pts[0][0] - px, pts[0][1] - pz);
  for (let i = 1; i < pts.length; i++) {
    const step = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    distAlong += step;
    if (distAlong > maxDist) break;
    const d = Math.hypot(pts[i][0] - px, pts[i][1] - pz);
    if (d < best) best = d;
  }
  return best;
}

/** Whether a racer agent is still alive in the sim. @param {import('../traffic/sim.js').TrafficSim} sim @param {Agent} a */
function aliveRacer(sim, a) {
  return sim.agents.includes(a) && a.mode !== 'wreck' && a.fade > 0;
}

/** Whether a chase unit is still live in the sim. @param {import('../traffic/sim.js').TrafficSim} sim @param {Agent} a */
function liveUnit(sim, a) {
  return sim.agents.includes(a) && a.mode !== 'wreck' && !a.destroyed && a.fade > 0 && !!a.chase && a.chase.role === 'unit';
}

/** Unit kind id for index `k` drawn from the roster at `heat`, newest/fastest kinds first. @param {number} heat @param {number} k */
function chaseUnitKind(heat, k) {
  const list = roster(heat);
  return list[list.length - 1 - (k % list.length)];
}

/** Target racer speed multiplier for a chase heat level (1.45 at heat 1 to 1.9 at heat 5). @param {number} heat */
export function chasePace(heat) {
  const h = clamp(heat, 1, 5);
  return 1.45 + 0.45 * ((h - 1) / 4);
}

export class WorldChases {
  /**
   * @param {import('../traffic/net.js').TrafficNet} net
   * @param {() => number} [rand]
   */
  constructor(net, rand = Math.random) {
    this.net = net;
    this.rand = rand;
    this.timer = CHASE.first;
    this.quietAfter = 0;
    this.tryBudget = 0;
    this.nextId = 1;
    /** @type {ActiveChase | null} */
    this._active = null;
    /** @type {ChaseNews[]} */
    this.news = [];
    /** @type {{ agent: Agent, hold: number, isRacer: boolean, mode: 'busted' | 'escaped' | 'wrecked' | 'lost' }[]} */
    this.leaving = [];
    /** @type {Map<number, { lane: Lane, s0: number, x: number, z: number }[]>} */
    this.pieces = new Map();
    /** @type {Map<Lane, { lane: Lane, at: number, toS: number }[]>} */
    this.prevByLane = new Map();
    this._q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    this._r = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };

    const q = this._q;
    for (const lane of net?.lanes ?? []) {
      for (const link of [...lane.ends, ...lane.mids]) {
        if (link.toS > 40) continue;
        let list = this.prevByLane.get(link.lane);
        if (!list) this.prevByLane.set(link.lane, (list = []));
        list.push({ lane, at: link.at, toS: link.toS });
      }
      if (!allowedLane(lane, null) || lane.index !== 0) continue;
      for (let s0 = 0; s0 < lane.length; s0 += PIECE) {
        const midS = Math.min(lane.length, s0 + PIECE / 2);
        if (lane.road.bores?.length) {
          const ps = lane.dir > 0 ? midS : (lane.closed ? (lane.length - midS) % lane.length : lane.length - midS);
          if (lane.road.boreAt(ps)) continue;
        }
        net.sample(lane, midS, q);
        const key = cellKey(Math.floor(q.x / PIECE_CELL), Math.floor(q.z / PIECE_CELL));
        let list = this.pieces.get(key);
        if (!list) this.pieces.set(key, (list = []));
        list.push({ lane, s0, x: q.x, z: q.z });
      }
    }
  }

  /** @returns {ActiveChase | null} */
  get active() {
    return this._active;
  }

  reset() {
    this._active = null;
    this.news.length = 0;
    this.leaving.length = 0;
    this.timer = CHASE.first;
    this.quietAfter = 0;
    this.tryBudget = 0;
  }

  takeNews() {
    return this.news.splice(0);
  }

  /** @param {number} lo @param {number} hi */
  range(lo, hi) {
    return lo + this.rand() * (hi - lo);
  }

  /** Draws initial heat 1..5 according to `CHASE.weights`. */
  pickHeat() {
    let t = this.rand();
    for (let i = 0; i < CHASE.weights.length; i++) {
      t -= CHASE.weights[i];
      if (t <= 0) return i + 1;
    }
    return CHASE.weights.length;
  }

  /** @param {{ x: number, z: number }} player @param {string | null} rallyRoad */
  candidatesNear(player, rallyRoad) {
    /** @type {{ lane: Lane, s0: number, x: number, z: number }[]} */
    const out = [];
    const c0 = Math.floor((player.x - CHASE.max) / PIECE_CELL);
    const c1 = Math.floor((player.x + CHASE.max) / PIECE_CELL);
    const r0 = Math.floor((player.z - CHASE.max) / PIECE_CELL);
    const r1 = Math.floor((player.z + CHASE.max) / PIECE_CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const list = this.pieces.get(cellKey(cx, cz));
        if (!list) continue;
        for (const p of list) {
          if (!allowedLane(p.lane, rallyRoad)) continue;
          const d = Math.hypot(p.x - player.x, p.z - player.z);
          if (d < CHASE.min - PIECE / 2 || d > CHASE.max + PIECE / 2) continue;
          out.push(p);
        }
      }
    }
    return out;
  }

  /** Whether a piece of road lies ahead on the way the player drives. @param {{ lane: Lane, s0: number, x: number, z: number }} p @param {ChaseScene} scene */
  ahead(p, { player, road }) {
    const [fx, fz] = [Math.sin(player.yaw), Math.cos(player.yaw)];
    if ((road && p.lane.road.id !== road) || (p.x - player.x) * fx + (p.z - player.z) * fz < CHASE.min / 2) return false;
    const q = this.net.sample(p.lane, p.s0, this._q);
    return q.tx * fx + q.tz * fz > 0.3;
  }

  /** The racers of a chase stay in the player's own: they drive so as to be a little ahead. Returns how far ahead the first of them is, meters. @param {Agent[]} racers @param {ChaseScene} scene */
  keepNear(racers, scene) {
    const { player } = scene;
    const [fx, fz] = [Math.sin(player.yaw), Math.cos(player.yaw)];
    let first = -Infinity;
    for (const r of racers) {
      const same = Math.sin(r.yaw) * fx + Math.cos(r.yaw) * fz > 0.3;
      const gap = (r.x - player.x) * fx + (r.z - player.z) * fz;
      first = Math.max(first, gap);
      if (r.race) r.race.boost = scene.pursuit && same ? clamp(1 + (CHASE.ahead - gap) * 0.004, CHASE.stay[0], CHASE.stay[1]) : undefined;
    }
    return first;
  }

  /** @param {ChaseScene} scene @param {import('../traffic/sim.js').TrafficSim} sim */
  sightOpts(scene, sim) {
    return {
      fogFar: scene.fogFar,
      clear: sim.clear,
      minDist: SPAWN_MIN,
      viewYaw: scene.viewYaw ?? scene.player.yaw,
    };
  }

  /** @param {{ x: number, y: number, z: number }} q @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene */
  hiddenFrom(q, sim, scene) {
    if (scene.seen && scene.seen(q.x, q.y, q.z)) return false;
    return canSpawnAt(q, scene.player, this.sightOpts(scene, sim));
  }

  /** @param {Lane} lane @param {number} s @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene */
  spotHidden(lane, s, sim, scene) {
    const q = this.net.sample(lane, s, this._q);
    return this.hiddenFrom(q, sim, scene);
  }

  /**
   * Evaluates one candidate start piece for a chase route and uncrowded racer grid slots.
   * @param {{ lane: Lane, s0: number }} piece
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {ChaseScene} scene
   * @param {number} count
   * @param {string | null} rallyRoad
   * @param {number} id
   */
  tryCandidate(piece, sim, scene, count, rallyRoad, id) {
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
    if (dist < CHASE.min || dist > CHASE.max) return null;
    if (!this.spotHidden(lane, s, sim, scene)) return null;

    const route = buildRaceRoute(this.net, lane, s, ROUTE_TARGET_LEN, this.rand, rallyRoad, id);
    if (!route) return null;

    const sameDir = (this.net.byRoad.get(lane.road.id) || [])
      .filter((l) => l.dir === lane.dir)
      .sort((a, b) => a.index - b.index);
    const abreast = sameDir.length >= 2 ? Math.min(2, count) : 1;
    const rows = Math.ceil(count / abreast);
    if (route.legs[0].toS - s < (rows - 1) * GRID_SPACING + 10) return null;

    /** @type {{ lane: Lane, s: number, x: number, y: number, z: number, tx: number, tz: number }[]} */
    const slots = [];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / abreast);
      const col = i % abreast;
      const spotLane = sameDir[col];
      const spotS = s + (rows - 1 - row) * GRID_SPACING;
      if (spotS < 0 || spotS > spotLane.length - 10) return null;
      if (spotLane.road.bores?.length) {
        const ps = spotLane.dir > 0 ? spotS : (spotLane.closed ? (spotLane.length - spotS) % spotLane.length : spotLane.length - spotS);
        if (spotLane.road.boreAt(ps)) return null;
      }
      if (sim.crowded(spotLane, spotS, 12, 12)) return null;
      this.net.sample(spotLane, spotS, q);
      if (scene.seen && scene.seen(q.x, q.y, q.z)) return null;
      if (!canSpawnAt(q, scene.player, this.sightOpts(scene, sim))) return null;
      slots.push({ lane: spotLane, s: spotS, x: q.x, y: q.y, z: q.z, tx: q.tx, tz: q.tz });
    }

    const nearDist = nearestInFirst(route, scene.player.x, scene.player.z, ROUTE_PASS_LIMIT);
    return { route, slots, dist, nearDist };
  }

  /**
   * Walks backward along the road network from `(lane, s)` by `backDist` meters.
   * @param {Lane} lane @param {number} s @param {number} backDist
   * @returns {{ lane: Lane, s: number } | null}
   */
  stepBack(lane, s, backDist) {
    let cur = lane;
    let pos = s;
    let rem = backDist;
    for (let hops = 0; hops < 8; hops++) {
      if (cur.closed) {
        pos = (((pos - rem) % cur.length) + cur.length) % cur.length;
        return { lane: cur, s: pos };
      }
      if (pos >= rem) return { lane: cur, s: pos - rem };
      rem -= pos;
      const prevs = this.prevByLane.get(cur);
      if (!prevs || !prevs.length) return null;
      const best = prevs.find((p) => p.lane.cls === cur.cls && p.lane.index === cur.index)
        || prevs.find((p) => p.lane.cls === cur.cls)
        || prevs[0];
      cur = best.lane;
      pos = best.at;
    }
    return null;
  }

  /**
   * Spawns the chosen chase racers and initializes the active chase object.
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {{ route: RaceRoute, slots: { lane: Lane, s: number, x: number, y: number, z: number, tx: number, tz: number }[], dist: number }} pick
   * @param {number} heat
   * @param {boolean} wholeRace
   * @returns {ActiveChase}
   */
  spawnChase(sim, pick, heat, wholeRace) {
    const id = this.nextId++;
    const count = pick.slots.length;
    const pool = [...RIVALS];
    /** @type {Agent[]} */
    const racers = [];
    const pace = chasePace(heat);
    for (let i = 0; i < count; i++) {
      const kind = pool.splice(Math.floor(this.rand() * pool.length), 1)[0];
      const sl = pick.slots[i];
      const factor = kind.speed[0] + this.rand() * (kind.speed[1] - kind.speed[0]);
      const speed = sl.lane.limit * Math.min(pace, 1.45);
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
        chase: { id, role: 'racer', heat, slot: i, bustTime: 0, paid: false },
      });
      sim.choose(a);
      sim.agents.push(a);
      racers.push(a);
    }

    const targetUnits = CHASE.units[heat - 1];
    const active = {
      id,
      heat,
      roadName: pick.route.roadName,
      route: pick.route,
      racers,
      units: [],
      targetUnits,
      quota: targetUnits,
      spawned: 0,
      spawnBudget: 1,
      climbTimer: CHASE.climb,
      time: 0,
      last: this.range(CHASE.last[0], CHASE.last[1]),
      announced: false,
      distance: pick.dist,
      wholeRace,
      packTimer: 0,
      provoked: false,
    };
    this._active = active;
    return active;
  }

  /**
   * Attempts up to `maxTries` candidate starts, keeping the valid route passing nearest the player within 900 m.
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {ChaseScene} scene
   * @param {number} maxTries
   * @param {number} [heatOverride]
   */
  trySpawn(sim, scene, maxTries, heatOverride) {
    const rallyRoad = scene.rally ? (sim.rallyRoad || 'kuro') : sim.rallyRoad;
    let pieces = this.candidatesNear(scene.player, rallyRoad);
    if (scene.pursuit) pieces = pieces.filter((p) => this.ahead(p, scene));
    if (!pieces.length) return null;
    const heat = heatOverride !== undefined
      ? clamp(Math.round(heatOverride), 1, 5)
      : this.pickHeat();
    const wholeRace = this.rand() < 1 / 3;
    const count = wholeRace ? (this.rand() < 0.5 ? 2 : 3) : 1;

    /** @type {ReturnType<WorldChases['tryCandidate']> | null} */
    let best = null;
    let found = 0;
    for (let t = 0; t < maxTries && found < MAX_CANDIDATES; t++) {
      const piece = pieces[Math.floor(this.rand() * pieces.length)];
      const pick = this.tryCandidate(piece, sim, scene, count, rallyRoad, this.nextId);
      if (!pick) continue;
      found++;
      if (!best || pick.nearDist < best.nearDist) best = pick;
    }
    if (!best) return null;
    return this.spawnChase(sim, best, heat, wholeRace);
  }

  /**
   * Forces a chase start now (refuses during pursuit, duel, rally, or joined race).
   * @param {import('../traffic/sim.js').TrafficSim} sim
   * @param {ChaseScene} scene
   * @param {number} [heat]
   * @returns {ActiveChase | null}
   */
  start(sim, scene, heat) {
    if (this._active) return this._active;
    if (scene.duel || scene.rally || scene.joined) return null;
    return this.trySpawn(sim, scene, 48, heat);
  }

  /**
   * Extends `chase.route` before its end so the racer keeps going continuously.
   * @param {ActiveChase} chase @param {Agent} lead @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene
   */
  extendRoute(chase, lead, sim, scene) {
    const legs = chase.route.legs;
    const leadAt = lead.race?.at ?? 0;
    if (leadAt < legs.length - 2) {
      const rem = (legs[leadAt]?.after ?? 0) + (legs[leadAt] ? Math.max(0, legs[leadAt].toS - lead.s) : 0);
      if (rem > ROUTE_EXTEND_REMAINING) return;
    }
    const lastLeg = legs[legs.length - 1];
    const rallyRoad = scene.rally ? (sim.rallyRoad || 'kuro') : sim.rallyRoad;
    const qa = this._q;
    const qb = this._r;
    if (lastLeg.lane.closed) {
      const extLen = ROUTE_TARGET_LEN;
      const startS = lastLeg.toS < lastLeg.lane.length ? lastLeg.toS : 0;
      const added = buildRaceRoute(this.net, lastLeg.lane, startS, extLen, this.rand, rallyRoad, chase.route.id);
      if (added) {
        this.appendLegs(chase.route, added.legs, added.points, added.finish);
        return;
      }
    }

    /** @type {{ link: Link, rank: number, hw: number, turn: number, allowed: boolean }[]} */
    const cands = [];
    for (const e of lastLeg.lane.ends) {
      this.net.sample(lastLeg.lane, e.at, qa);
      this.net.sample(e.lane, e.toS, qb);
      const turn = Math.abs(wrapAngle(Math.atan2(qb.tx, qb.tz) - Math.atan2(qa.tx, qa.tz)));
      cands.push({
        link: e,
        rank: CLASS_RANK[e.lane.cls] ?? 0,
        hw: e.lane.road.hw,
        turn,
        allowed: allowedLane(e.lane, rallyRoad) && turn <= MAX_TURN,
      });
    }
    if (!cands.length) {
      const opp = (this.net.byRoad.get(lastLeg.lane.road.id) || []).find((l) => l.dir === -lastLeg.lane.dir && l.index === 0);
      if (opp) {
        const extra = buildRaceRoute(this.net, opp, 0, ROUTE_TARGET_LEN, this.rand, rallyRoad, chase.route.id);
        if (extra) {
          this.appendLegs(chase.route, extra.legs, extra.points, extra.finish);
        }
      }
      return;
    }

    cands.sort((a, b) => {
      if (a.allowed !== b.allowed) return a.allowed ? -1 : 1;
      if (a.rank !== b.rank) return b.rank - a.rank;
      if (Math.abs(a.hw - b.hw) > 1e-4) return b.hw - a.hw;
      return a.turn - b.turn;
    });
    const next = cands[0].link;
    if (lastLeg.toS < lastLeg.lane.length) {
      lastLeg.len = Math.max(0, lastLeg.lane.length - lastLeg.fromS);
      lastLeg.toS = lastLeg.lane.length;
    }
    lastLeg.link = next;

    const ext = buildRaceRoute(this.net, next.lane, next.toS, ROUTE_TARGET_LEN, this.rand, rallyRoad, chase.route.id);
    if (ext && ext.legs.length) {
      this.appendLegs(chase.route, ext.legs, ext.points, ext.finish);
      return;
    }
    let cur = next.lane;
    let curS = next.toS;
    /** @type {import('./street-race.js').RouteLeg[]} */
    const added = [];
    /** @type {[number, number][]} */
    const pts = [];
    let walked = 0;
    for (let k = 0; k < 12 && walked < 1500; k++) {
      const len = Math.max(0, cur.length - curS);
      const endLink = cur.ends.find((e) => allowedLane(e.lane, rallyRoad)) || cur.ends[0] || null;
      added.push({ lane: cur, fromS: curS, toS: cur.length, len, after: 0, link: endLink });
      for (let s = curS; s < cur.length; s += 20) {
        this.net.sample(cur, s, qa);
        pts.push([qa.x, qa.z]);
      }
      this.net.sample(cur, cur.length, qa);
      pts.push([qa.x, qa.z]);
      walked += len;
      if (!endLink) break;
      cur = endLink.lane;
      curS = endLink.toS;
    }
    this.net.sample(cur, Math.min(cur.length, curS), qa);
    this.appendLegs(chase.route, added, pts, { x: qa.x, z: qa.z, yaw: Math.atan2(qa.tx, qa.tz) });
  }

  /**
   * Appends legs and recalculates `after` distances and total route length.
   * @param {RaceRoute} route
   * @param {import('./street-race.js').RouteLeg[]} newLegs
   * @param {[number, number][]} newPoints
   * @param {{ x: number, z: number, yaw: number }} finish
   */
  appendLegs(route, newLegs, newPoints, finish) {
    route.legs.push(...newLegs);
    for (const l of newLegs) route.lanes.push(l.lane);
    route.points.push(...newPoints);
    route.finish = finish;
    let after = 0;
    for (let k = route.legs.length - 1; k >= 0; k--) {
      route.legs[k].after = after;
      after += route.legs[k].len;
    }
    route.length = after;
  }

  /**
   * Spawns one police unit behind `lead`, out of view and at least 120 m from the player while in view.
   * @param {ActiveChase} chase @param {Agent} lead @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene
   */
  spawnUnitFor(chase, lead, sim, scene) {
    const k = chase.units.length;
    const kindId = chaseUnitKind(chase.heat, chase.spawned);
    const kind = UNIT_BY_ID.get(kindId) || UNIT_BY_ID.get('police');
    const baseTop = ((kind?.top ?? 160) / 3.6);
    const top = closingSpeed(baseTop, chase.heat, lead.speed, CLOSING_FAR);
    const sight = this.sightOpts(scene, sim);

    const sameDir = (this.net.byRoad.get(lead.lane.road.id) || [])
      .filter((l) => l.dir === lead.lane.dir)
      .sort((a, b) => a.index - b.index);
    const colCount = Math.max(1, sameDir.length);
    const preferredCol = k % colCount;
    // The first ones line up behind the racer; one that takes a lost car's place comes in as near as it can unseen.
    const baseRow = chase.time > SPAWN_WINDOW * 1.5 ? 1 : Math.floor(k / colCount);
    const rowStep = Math.max(11, Math.min(18, lead.speed * 0.35 + 4.7));
    const maxRow = Math.floor((620 - 14) / rowStep);
    /** @type {number[]} */
    const rows = [];
    for (let r = baseRow; r <= maxRow; r++) rows.push(r);
    for (let r = baseRow - 1; r >= 0; r--) rows.push(r);

    for (const row of rows) {
      const back = 14 + row * rowStep;
      const anchor = this.stepBack(lead.lane, lead.s, back);
      if (!anchor) continue;
      const anchorSame = (this.net.byRoad.get(anchor.lane.road.id) || [])
        .filter((l) => l.dir === anchor.lane.dir)
        .sort((a, b) => a.index - b.index);
      const count = anchorSame.length || 1;
      for (let cOff = 0; cOff < count; cOff++) {
        const lane = anchorSame[(preferredCol + cOff) % count] || anchor.lane;
        const s = clamp(anchor.s, 0, Math.max(0, lane.length - 4));
        if (sim.crowded(lane, s, 9, 9)) continue;
        const q = this.net.sample(lane, s, this._q);
        if (sim.hitWorld && sim.hitWorld(q.x, q.z, (kind?.width ?? 1.8) * 0.5 + 0.1, q.y)) continue;
        if (scene.seen && scene.seen(q.x, q.y, q.z)) continue;
        if (!canSpawnAt(q, scene.player, sight)) continue;
        let speed = Math.min(top, Math.max(lead.speed, lane.limit * 1.1));
        for (const o of sim.byLane.get(lane) || []) {
          let ds = o.s - s;
          if (lane.closed && ds < 0) ds += lane.length;
          if (ds > 0 && ds < 28) speed = Math.min(speed, Math.max(0, o.speed + 4));
        }
        const unit = sim.spawnUnitOn(kindId, { lane, s, speed, cap: top });
        if (!unit) continue;
        unit.quarry = lead;
        unit.pursuit = false;
        unit.chase = {
          id: chase.id,
          role: 'unit',
          heat: chase.heat,
          slot: chase.units.length,
        };
        chase.units.push(unit);
        chase.spawned++;
        return unit;
      }
    }
    return null;
  }

  /**
   * Keeps live units indexed into the `CHASE_FREE` free ones and the column behind, promoting the nearest column unit
   * when a front unit is wrecked or removed.
   * @param {ActiveChase} chase @param {Agent} lead @param {import('../traffic/sim.js').TrafficSim} sim
   */
  repack(chase, lead, sim) {
    chase.units = chase.units.filter((u) => liveUnit(sim, u));
    const frontTaken = new Set();
    /** @type {Agent[]} */
    const front = [];
    /** @type {Agent[]} */
    const col = [];
    for (const u of chase.units) {
      if (u.chase && u.chase.slot < CHASE_FREE && !frontTaken.has(u.chase.slot)) {
        frontTaken.add(u.chase.slot);
        front.push(u);
      } else {
        col.push(u);
      }
    }
    col.sort((a, b) => Math.hypot(a.x - lead.x, a.z - lead.z) - Math.hypot(b.x - lead.x, b.z - lead.z));
    for (let slot = 0; slot < CHASE_FREE && col.length; slot++) {
      if (frontTaken.has(slot)) continue;
      const promo = col.shift();
      if (promo?.chase) {
        promo.chase.slot = slot;
        frontTaken.add(slot);
        front.push(promo);
      }
    }
    for (let i = 0; i < col.length; i++) {
      if (col[i].chase) col[i].chase.slot = CHASE_FREE + i;
    }
    chase.units = [...front, ...col];
  }

  /**
   * Detaches up to the last three units of the column to pursue the player.
   * @param {ActiveChase} chase @param {import('../traffic/sim.js').TrafficSim} sim
   */
  provokeLastThree(chase, sim) {
    const live = chase.units.filter((u) => liveUnit(sim, u));
    live.sort((a, b) => (b.chase?.slot ?? 0) - (a.chase?.slot ?? 0));
    const take = live.slice(0, 3);
    if (!take.length) return;
    this.handOver(chase, take);
    chase.provoked = true;
    chase.packTimer = 0;
    this.news.push({ type: 'provoked', units: take.length });
  }

  /** A pursuit of the player begins: the nearest of the pack turn on them. @param {import('../traffic/sim.js').TrafficSim} sim @param {{ x: number, z: number }} player */
  turn(sim, player) {
    const chase = this._active;
    if (!chase || chase.provoked) return;
    const far = (/** @type {Agent} */ u) => Math.hypot(u.x - player.x, u.z - player.z);
    const near = chase.units.filter((u) => liveUnit(sim, u) && far(u) < TURN.near).sort((a, b) => far(a) - far(b));
    const take = near.slice(0, clamp(Math.ceil(chase.units.length / 2), TURN.min, TURN.max));
    this.handOver(chase, take);
    chase.provoked = take.length > 0;
    chase.packTimer = 0;
  }

  /** Units leave the racers for the player. @param {ActiveChase} chase @param {Agent[]} take */
  handOver(chase, take) {
    const set = new Set(take);
    chase.units = chase.units.filter((u) => !set.has(u));
    for (const u of take) {
      u.chase = null;
      u.quarry = null;
      u.pursuit = 'chase';
      u.routeLane = null;
    }
  }

  /**
   * Ends the active chase and schedules units and racers to box in, fall back one by one,
   * drive home, or vanish unseen past 900 m.
   * @param {ActiveChase} chase @param {'busted' | 'escaped' | 'wrecked' | 'lost'} reason
   * @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene
   */
  finish(chase, reason, sim, scene) {
    const units = chase.units.slice();
    units.sort((a, b) => (b.chase?.slot ?? 0) - (a.chase?.slot ?? 0));
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!sim.agents.includes(u)) continue;
      if (u.mode === 'wreck' || u.destroyed) {
        u.chase = null;
        u.quarry = null;
        continue;
      }
      if (reason === 'lost' && (!scene.seen || !scene.seen(u.x, u.y, u.z))) {
        u.chase = null;
        u.quarry = null;
        u.fade = 0;
        continue;
      }
      if (reason === 'busted') {
        if (u.chase) u.chase.boxed = true;
        this.leaving.push({ agent: u, hold: BOX_HOLD, isRacer: false, mode: 'busted' });
      } else if (reason === 'escaped') {
        if (u.chase && u.chase.slot < CHASE_FREE) {
          u.chase.slot = CHASE_FREE;
          if (u.free) sim.rejoin(u);
        }
        this.leaving.push({ agent: u, hold: i * ESCAPE_STAGGER, isRacer: false, mode: 'escaped' });
      } else {
        this.releaseUnit(u, sim);
        this.leaving.push({ agent: u, hold: 0, isRacer: false, mode: reason });
      }
    }
    for (const r of chase.racers) {
      if (!sim.agents.includes(r)) continue;
      if (r.race) r.race.done = true;
      if (r.mode === 'wreck') {
        r.chase = null;
        continue;
      }
      if (reason === 'lost' && (!scene.seen || !scene.seen(r.x, r.y, r.z))) {
        r.chase = null;
        r.fade = 0;
        continue;
      }
      if (reason === 'busted') {
        r.speed = 0;
        r.vx = 0;
        r.vz = 0;
        r.brake = 1;
        this.leaving.push({ agent: r, hold: BOX_HOLD, isRacer: true, mode: 'busted' });
      } else {
        r.chase = null;
        this.leaving.push({ agent: r, hold: 0, isRacer: true, mode: reason });
      }
    }
    this.news.push({ type: 'ended', reason, dist: chase.distance, heat: chase.heat });
    sim.chaseRam?.delete(chase.id);
    this._active = null;
    this.timer = this.range(CHASE.every[0], CHASE.every[1]);
    this.tryBudget = 0;
  }

  /** Releases a chase unit back into a leaving patrol. @param {Agent} u @param {import('../traffic/sim.js').TrafficSim} sim */
  releaseUnit(u, sim) {
    u.chase = null;
    u.quarry = null;
    u.pursuit = false;
    u.routeLane = null;
    if (u.free) sim.rejoin(u);
    u.leave = true;
  }

  /** Steps units and racers left behind after a chase ends so none pop out in view. @param {number} dt @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene */
  stepLeaving(dt, sim, scene) {
    if (!this.leaving.length) return;
    const next = [];
    for (const entry of this.leaving) {
      const a = entry.agent;
      if (!sim.agents.includes(a) || a.fade <= 0 || a.mode === 'wreck') {
        a.chase = null;
        a.quarry = null;
        continue;
      }
      if (entry.hold > 0) {
        entry.hold -= dt;
        if (entry.mode === 'busted' && entry.isRacer) {
          a.speed = 0;
          a.vx = 0;
          a.vz = 0;
          a.brake = 1;
        }
        if (entry.hold <= 0) {
          if (entry.isRacer) a.chase = null;
          else this.releaseUnit(a, sim);
        }
        next.push(entry);
        continue;
      }
      const far = Math.hypot(a.x - scene.player.x, a.z - scene.player.z);
      if (far > CHASE.lose) {
        a.fade = 0;
        continue;
      }
      if (!scene.seen || !scene.seen(a.x, a.y, a.z)) {
        a.fade = Math.max(0, a.fade - dt * 1.5);
        if (a.fade <= 0) continue;
      }
      next.push(entry);
    }
    this.leaving = next;
  }

  /**
   * Advances chase timers, spawns chases and their police packs, handles heat escalation,
   * provocation, route continuation, and end conditions.
   * @param {number} dt @param {import('../traffic/sim.js').TrafficSim} sim @param {ChaseScene} scene
   * @returns {ActiveChase | null}
   */
  step(dt, sim, scene) {
    const chaseHit = sim.chaseHit || 0;
    sim.chaseHit = 0;
    this.stepLeaving(dt, sim, scene);

    const busy = !!(scene.duel || scene.rally || scene.joined);
    if (busy) this.quietAfter = QUIET_AFTER;
    else this.quietAfter = Math.max(0, this.quietAfter - dt);

    const chase = this._active;
    if (!chase) {
      if (busy || this.quietAfter > 0) {
        this.tryBudget = 0;
        return null;
      }
      if (scene.pursuit && this.timer > CHASE.soon[1]) this.timer = this.range(CHASE.soon[0], CHASE.soon[1]);
      this.timer = Math.max(0, this.timer - dt);
      if (this.timer > 0) return null;
      this.tryBudget = Math.min(TRIES_PER_SEC, this.tryBudget + dt * TRIES_PER_SEC);
      const tries = Math.floor(this.tryBudget);
      if (tries < 1) return null;
      this.tryBudget -= tries;
      return this.trySpawn(sim, scene, tries);
    }

    chase.time += dt;

    for (const r of chase.racers) {
      if (r.mode === 'wreck' && r.chase && !r.chase.paid) {
        if (sim.isPlayerTakedown(r) || r.playerKnocked) {
          r.chase.paid = true;
          this.news.push({ type: 'racerStopped', prize: RACER_STOPPED_PAY * chase.heat, heat: chase.heat });
        }
      }
    }

    const alive = chase.racers.filter((r) => aliveRacer(sim, r));
    if (!alive.length) {
      this.finish(chase, 'wrecked', sim, scene);
      return null;
    }

    const first = this.keepNear(alive, scene);
    const lead = alive[0];
    let minDist = Infinity;
    for (const r of alive) {
      const d = Math.hypot(r.x - scene.player.x, r.z - scene.player.z);
      if (d < minDist) minDist = d;
    }
    chase.distance = minDist;

    if (minDist > CHASE.lose || (scene.pursuit && first < -CHASE.behind)) {
      this.finish(chase, 'lost', sim, scene);
      return null;
    }

    if (chase.heat < 5) {
      chase.climbTimer -= dt;
      if (chase.climbTimer <= 0) {
        const prevUnits = CHASE.units[chase.heat - 1];
        chase.heat++;
        chase.climbTimer = CHASE.climb;
        const nextUnits = CHASE.units[chase.heat - 1];
        chase.targetUnits = nextUnits;
        chase.quota += nextUnits - prevUnits;
        for (const r of chase.racers) if (r.chase) r.chase.heat = chase.heat;
        for (const u of chase.units) if (u.chase) u.chase.heat = chase.heat;
      }
    }

    const most = scene.pursuit ? CHASE.beside[chase.heat - 1] : Infinity;
    if (chase.quota > 0 && chase.units.length < most) {
      chase.spawnBudget = Math.min(4, chase.spawnBudget + dt * (CHASE.units[chase.heat - 1] / (chase.time > SPAWN_WINDOW * 1.5 ? SPAWN_WINDOW / 2 : SPAWN_WINDOW)));
      while (chase.spawnBudget >= 1 && chase.quota > 0 && chase.units.length < most) {
        const u = this.spawnUnitFor(chase, lead, sim, scene);
        chase.spawnBudget -= 1;
        if (!u) break;
        chase.quota--;
      }
    }

    // Who waits at a line with the whole chase stuck behind does not wait for a clear road: just for a gap.
    for (const r of alive) {
      if (r.speed > 5 || r.mode !== 'drive') continue;
      for (const o of sim.agents) {
        if (o.chase || o.kind.lightBar || o.mode !== 'drive' || o.speed > 6) continue;
        const dx = o.x - r.x;
        const dz = o.z - r.z;
        if (dx * dx + dz * dz < PUSH_RANGE ** 2 && dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw) > 0 && o.lane?.road === r.lane.road && o.lane.dir === r.lane.dir) {
          o.pushedUntil = sim.time + 2;
          o.capUntil = 0;
        }
      }
    }

    // A car that traffic held up leaves unseen, and another takes its place behind the racer.
    for (const u of chase.units) {
      if (u.fade <= 0 && u.mode === 'drive') {
        chase.quota++;
        continue;
      }
      if (!liveUnit(sim, u) || u.age < 3) continue;
      const slot = /** @type {NonNullable<Agent['chase']>} */ (u.chase);
      slot.crawl = u.speed < CRAWL.speed && lead.speed > CRAWL.speed * 2 ? (slot.crawl ?? 0) + dt : 0;
      const stuck = slot.crawl > CRAWL.after;
      if (alive.some((r) => Math.hypot(u.x - r.x, u.z - r.z) < (stuck ? CRAWL.far : STRAGGLER))) continue;
      if (this.hiddenFrom(u, sim, scene)) u.fade = 0;
      else if (stuck) {
        this.releaseUnit(u, sim);
        this.leaving.push({ agent: u, hold: 0, isRacer: false, mode: 'escaped' });
      } else continue;
      chase.quota++;
    }
    this.repack(chase, lead, sim);

    for (const u of chase.units) {
      if (liveUnit(sim, u) && (!u.quarry || !aliveRacer(sim, u.quarry))) {
        u.quarry = lead;
        u.routeLane = null;
      }
    }
    this.repack(chase, lead, sim);

    const furthest = alive.reduce((best, r) => {
      const ba = best.race?.at ?? 0;
      const ra = r.race?.at ?? 0;
      return ra > ba || (ra === ba && r.s > best.s) ? r : best;
    }, lead);
    this.extendRoute(chase, furthest, sim, scene);

    if (!chase.announced && minDist <= ANNOUNCE_RANGE) {
      const onWay = minDist <= 220
        || (scene.player.x - lead.x) * Math.sin(lead.yaw) + (scene.player.z - lead.z) * Math.cos(lead.yaw) > 0;
      if (onWay) {
        chase.announced = true;
        this.news.push({
          type: 'spotted',
          heat: chase.heat,
          units: Math.min(most, chase.targetUnits),
          roadName: chase.roadName,
        });
      }
    }

    if (scene.pursuit) {
      chase.packTimer += dt;
      const by = chase.packTimer < TURN.every ? null : chase.units.find((u) => liveUnit(sim, u) && Math.hypot(u.x - scene.player.x, u.z - scene.player.z) < TURN.pass);
      if (by) {
        this.handOver(chase, [by]);
        chase.packTimer = 0;
      }
    } else if (!chase.provoked) {
      const limitKmh = scene.limit ?? lead.lane.limit * 3.6;
      const overLimit = (scene.player.speed ?? 0) * 3.6 > limitKmh;
      let nearPack = false;
      if (overLimit) {
        if (minDist <= PROVOKE_RANGE) nearPack = true;
        else {
          for (const u of chase.units) {
            if (Math.hypot(u.x - scene.player.x, u.z - scene.player.z) <= PROVOKE_RANGE) {
              nearPack = true;
              break;
            }
          }
        }
      }
      chase.packTimer = nearPack ? chase.packTimer + dt : 0;
      if (chaseHit >= PROVOKE_HIT || chase.packTimer >= PROVOKE_TIME) {
        this.provokeLastThree(chase, sim);
      }
    }

    let bustedCount = 0;
    for (const r of alive) {
      if (!r.chase) continue;
      if (r.speed < BUST_SPEED) {
        let closeUnits = 0;
        for (const u of chase.units) {
          if (Math.hypot(u.x - r.x, u.z - r.z) <= BUST_RANGE) closeUnits++;
        }
        r.chase.bustTime = closeUnits >= BUST_UNITS ? (r.chase.bustTime || 0) + dt : 0;
      } else {
        r.chase.bustTime = 0;
      }
      if (r.chase.bustTime >= BUST_TIME) bustedCount++;
    }
    if (bustedCount === alive.length) {
      this.finish(chase, 'busted', sim, scene);
      return null;
    }

    if (chase.time >= chase.last) {
      this.finish(chase, 'escaped', sim, scene);
      return null;
    }

    return null;
  }
}
