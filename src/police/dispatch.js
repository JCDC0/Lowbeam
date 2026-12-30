/**
 * Dispatches police units for the Drive and the chase bench: holds pending calls, routes nearby
 * calls and resupply batches through `StationBoard`, otherwise joins cars on lanes around the
 * player in turn (behind, side road or ramp ahead, oncoming) out of sight and at speed. Keeps calls
 * whose spawn failed instead of losing them or their station stock. Pure, no three.js, no DOM.
 */

import { CALL_WAIT } from './stations.js';
import { CARRIER, bendRadiusAt, walkForward } from './carrier.js';
import { VIEW_HALF, CLOSING_FAR, CLOSING_CAP, closingSpeed, stopFor } from './director.js';
import { UNIT_BY_ID, canTakeAlley, canTakeChute, canTakeWalk, mayTake, roster } from './units.js';
import { weatherLook } from '../render/weather.js';
import { wrapAngle } from '../core/mathx.js';
import { TOLLS } from '../world/layout.js';
import { junctionPatch, patchHeight } from '../world/junctions.js';

/** A station answers a regular call when its road to the player is this short, meters. */
export const STATION_RANGE = 350;
/** Minimum straight-line distance from the player for any police spawn, meters. */
export const SPAWN_MIN = 120;
/** Straight-line distances for near-player lane joins, meters. */
export const BEHIND_MIN = 80;
export const BEHIND_MAX = 200;
export const BEHIND_FAST_MAX = 110;
export const FAST_EXPRESSWAY_SPEED = 40;
export const SIDE_MIN = 150;
export const SIDE_MAX = 350;
export const ONCOMING_MIN = 150;
export const ONCOMING_MAX = 450;
export const AHEAD_MIN = 120;
export const AHEAD_MAX = 450;
/** Grid cell size matching `TrafficSim.pieces`. */
const PIECE_CELL = 160;
/** Turn order for near-player joins. @type {readonly ('behind' | 'side' | 'oncoming')[]} */
export const SPAWN_MODES = ['behind', 'side', 'oncoming'];

/**
 * @typedef {{ kind: string, mode: 'chase' | 'search', ref: string }} PoliceCall
 * @typedef {{
 *   lane: import('../traffic/net.js').Lane,
 *   s: number,
 *   speed: number,
 *   cap?: number,
 *   mode: 'behind' | 'side' | 'oncoming' | 'ahead',
 * }} NearSpot
 * @typedef {{
 *   putAway?: { ref: string }[],
 *   recycled?: number,
 *   viewYaw?: number,
 *   weather?: number,
 * }} DispatchOpts
 */

/**
 * Whether a unit may spawn at `spot`: never closer than `minDist`, and either outside the view
 * angle (`VIEW_HALF`), occluded (`clear` returns false), or beyond the fog (`fogFar`).
 * @param {{ x: number, y?: number, z: number }} spot
 * @param {{ x: number, y?: number, z: number, yaw?: number }} player
 * @param {{ fogFar?: number, clear?: ((a: any, b: any) => boolean) | null, minDist?: number, viewYaw?: number }} [opts]
 */
export function canSpawnAt(spot, player, { fogFar, clear, minDist = SPAWN_MIN, viewYaw } = {}) {
  const d = Math.hypot(spot.x - player.x, spot.z - player.z);
  if (d < minDist) return false;
  if (fogFar !== undefined && d >= fogFar) return true;
  const yaw = viewYaw ?? player.yaw;
  if (yaw !== undefined) {
    const off = wrapAngle(Math.atan2(spot.x - player.x, spot.z - player.z) - yaw);
    if (Math.abs(off) > VIEW_HALF) return true;
  }
  if (clear && !clear(spot, player)) return true;
  return false;
}

/** What a route may use for a kind; one not known yet may use all of it. @param {string} [kindId] */
const routeOf = (kindId) => {
  const kind = /** @type {any} */ (kindId && UNIT_BY_ID.get(kindId));
  return { chutes: !kind || canTakeChute(kind), alleys: !kind || canTakeAlley(kind), fords: !kind || canTakeChute(kind), walks: !kind || canTakeWalk(kind) };
};

export class Dispatcher {
  /**
   * @param {{
   *   police: import('./director.js').PoliceDirector,
   *   stations: import('./stations.js').StationBoard,
   *   traffic: import('../traffic/sim.js').TrafficSim,
   *   clear?: ((a: any, b: any) => boolean) | null,
   *   rand?: () => number,
   * }} deps
   */
  constructor({ police, stations, traffic, clear = null, rand = null }) {
    this.police = police;
    this.stations = stations;
    this.traffic = traffic;
    this.clear = clear;
    this.rand = rand || (() => traffic.rng.next());
    /** Calls waiting for a free bay or a spawnable lane. @type {PoliceCall[]} */
    this.calls = [];
    this.callWait = 0;
    /** Index into `SPAWN_MODES` for the next near-player join. */
    this.turn = 0;
    /** Last successful spawn mode (`'station'`, `'behind'`, `'side'`, `'oncoming'`, `'ahead'`). @type {string | null} */
    this.lastMode = null;
    this._q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  }

  /** Clears queued calls, the retry timer and the join turn. */
  reset() {
    this.calls.length = 0;
    this.callWait = 0;
    this.turn = 0;
    this.lastMode = null;
  }

  /**
   * @param {{ viewYaw?: number, weather?: number }} [opts]
   */
  sightOpts(opts = {}) {
    return {
      fogFar: weatherLook(opts.weather ?? this.traffic.weather ?? 0).fogFar,
      clear: this.clear ?? this.traffic.clear,
      minDist: SPAWN_MIN,
      viewYaw: opts.viewYaw,
    };
  }

  /**
   * Picks a station with stock, a free bay out of view, and a lane route of at most `STATION_RANGE`
   * meters to the player.
   * @param {{ x: number, y?: number, z: number, yaw?: number }} player
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @param {string} [kindId]
   */
  findStation(player, sight, kindId) {
    const net = this.traffic.net;
    const goals = net.lanesAt(player.x, player.z, (player.y ?? -Infinity) + 0.5, 40);
    if (!goals.length) return null;
    for (const st of this.stations.near(player)) {
      if (Math.hypot(st.x - player.x, st.z - player.z) > STATION_RANGE) break;
      for (let i = 0; i < st.bays.length; i++) {
        if (st.busy[i] > 0) continue;
        const bay = st.bays[i];
        if (!canSpawnAt(bay, player, sight)) continue;
        const exit = this.traffic.roadOut(bay.x, bay.y, bay.z, bay.yaw);
        if (!exit) continue;
        const route = net.route(exit.lane, exit.s, goals, { maxCost: STATION_RANGE, uturn: 45, ...routeOf(kindId) });
        if (route && route.cost <= STATION_RANGE) return st;
      }
    }
    return null;
  }

  /**
   * Collects lane pieces around `player` within `[min, max]` straight-line distance.
   * @param {{ x: number, z: number }} player @param {number} min @param {number} max
   */
  piecesInRing(player, min, max) {
    const out = [];
    const c0 = Math.floor((player.x - max) / PIECE_CELL);
    const c1 = Math.floor((player.x + max) / PIECE_CELL);
    const r0 = Math.floor((player.z - max) / PIECE_CELL);
    const r1 = Math.floor((player.z + max) / PIECE_CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const list = this.traffic.pieces.get(this.traffic.pieceKey(cx, cz));
        if (!list) continue;
        for (const p of list) {
          const d = Math.hypot(p.x - player.x, p.z - player.z);
          if (d >= min - 20 && d <= max + 20) out.push({ p, d });
        }
      }
    }
    return out;
  }

  /**
   * True when spawning at `(lane, s)` travelling at `speed` leaves enough room ahead and behind
   * against all live agents (including free-chasing units whose lane index may lag) so the unit
   * does not spawn into a wreck, parked unit or slower car.
   * @param {import('../traffic/net.js').Lane} lane @param {number} s @param {number} speed
   */
  spawnClear(lane, s, speed) {
    const net = this.traffic.net;
    const q = net.sample(lane, s, this._q);
    if (this.traffic.hitWorld && this.traffic.hitWorld(q.x, q.z, 1.1, q.y)) return false;
    for (const o of this.traffic.agents) {
      if (Math.abs((o.y ?? q.y) - q.y) > 3) continue;
      const dx = o.x - q.x;
      const dz = o.z - q.z;
      const dAlong = dx * q.tx + dz * q.tz;
      if (dAlong < -45 || dAlong > 160) continue;
      const dLat = Math.abs(dx * q.tz - dz * q.tx);
      const parkedOrWreck = o.mode === 'wreck' || o.mode === 'parked' || o.barrier;
      const reach = (o.mode === 'parked' ? Math.max(o.kind.width, o.kind.length) : o.kind.width) / 2;
      if (dLat >= lane.width / 2 + reach + 0.8) continue;
      if (dAlong <= 0) {
        const oSpeed = parkedOrWreck ? 0 : Math.max(0, (o.vx ?? 0) * q.tx + (o.vz ?? 0) * q.tz);
        const closingBehind = Math.max(0, oSpeed - speed);
        const needBack = Math.max(18, (closingBehind * closingBehind) / 14 + 12);
        if (-dAlong < needBack) return false;
      } else if (parkedOrWreck) {
        const needWreck = Math.min(130, Math.max(40, (speed * speed) / 18 + 20));
        if (dAlong < needWreck) return false;
      } else {
        const oSpeed = Math.max(0, (o.vx ?? Math.sin(o.yaw) * o.speed) * q.tx + (o.vz ?? Math.cos(o.yaw) * o.speed) * q.tz);
        const closing = Math.max(0, speed - oSpeed);
        const need = Math.min(120, Math.max(20, (closing * closing) / 14 + 14));
        if (dAlong < need) return false;
      }
    }
    return true;
  }

  /**
   * Picks a lane spot behind the player (80 to 200 m back) out of sight; spots inside `SPAWN_MIN`
   * must be outside the view angle.
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {import('../traffic/net.js').Lane | null} playerLane
   * @param {number} playerS
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @returns {NearSpot | null}
   */
  pickBehind(player, playerLane, playerS, sight, kindId) {
    const net = this.traffic.net;
    const allowed = (/** @type {import('../world/layout.js').RoadDef} */ def) => !kindId || mayTake(/** @type {any} */ (UNIT_BY_ID.get(kindId)), def);
    const yaw = player.yaw ?? 0;
    const viewYaw = sight.viewYaw ?? yaw;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const speed = (player.speed ?? 0) + 5 + this.rand() * 5;
    const clearSpeed = this.police.level >= 3
      ? Math.min(75, (player.speed ?? 0) + (this.police.level >= 4 ? 20 : 12))
      : speed;
    const behindSight = { ...sight, minDist: BEHIND_MIN };
    const fastExpressway = !!playerLane && playerLane.oneway && playerLane.cls === 'expressway'
      && (player.speed ?? 0) > FAST_EXPRESSWAY_SPEED;
    const behindMax = fastExpressway ? BEHIND_FAST_MAX : BEHIND_MAX;
    /** @param {{ x: number, y?: number, z: number }} q @param {number} d */
    const behindVisible = (q, d) => {
      if (!canSpawnAt(q, player, behindSight)) return false;
      if (d < SPAWN_MIN) {
        const off = wrapAngle(Math.atan2(q.x - player.x, q.z - player.z) - viewYaw);
        if (Math.abs(off) <= VIEW_HALF) return false;
      }
      return true;
    };
    if (playerLane && allowed(playerLane.road.def)) {
      const siblings = (net.byRoad.get(playerLane.road.id) || []).filter((l) => l.dir === playerLane.dir);
      for (let t = 0; t < 18; t++) {
        const lane = siblings[Math.floor(this.rand() * siblings.length)] || playerLane;
        if (this.traffic.rallyRoad && lane.road.id === this.traffic.rallyRoad) continue;
        const back = BEHIND_MIN + this.rand() * (behindMax - BEHIND_MIN);
        let s = playerS - back;
        if (lane.closed) s = ((s % lane.length) + lane.length) % lane.length;
        else if (s < 0) continue;
        const q = net.sample(lane, s, this._q);
        const d = Math.hypot(q.x - player.x, q.z - player.z);
        if (d < BEHIND_MIN || d > behindMax) continue;
        if (this.traffic.crowded(lane, s, 20)) continue;
        if (!this.spawnClear(lane, s, clearSpeed)) continue;
        if (!behindVisible(q, d)) continue;
        return { lane, s, speed, mode: 'behind' };
      }
    }
    const ring = this.piecesInRing(player, BEHIND_MIN, behindMax)
      .filter(({ p }) => allowed(p.lane.road.def) && (p.x - player.x) * fwdX + (p.z - player.z) * fwdZ < 0);
    for (let t = 0; t < Math.min(16, ring.length); t++) {
      const { p } = ring[Math.floor(this.rand() * ring.length)];
      if (this.traffic.rallyRoad && p.lane.road.id === this.traffic.rallyRoad) continue;
      const s = Math.min(p.lane.length, p.s0 + this.rand() * 40);
      const q = net.sample(p.lane, s, this._q);
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      if (d < BEHIND_MIN || d > behindMax) continue;
      if (q.tx * fwdX + q.tz * fwdZ < 0.2) continue;
      if (this.traffic.crowded(p.lane, s, 20)) continue;
      if (!this.spawnClear(p.lane, s, clearSpeed)) continue;
      if (!behindVisible(q, d)) continue;
      return { lane: p.lane, s, speed, mode: 'behind' };
    }
    return null;
  }

  /**
   * Picks a lane spot on a side road or ramp ahead of the player (150 to 350 m on) out of sight,
   * starting at the lane's speed.
   * @param {{ x: number, y?: number, z: number, yaw?: number }} player
   * @param {import('../traffic/net.js').Lane | null} playerLane
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @returns {NearSpot | null}
   */
  pickSide(player, playerLane, sight, kindId) {
    const net = this.traffic.net;
    const allowed = (/** @type {import('../world/layout.js').RoadDef} */ def) => !kindId || mayTake(/** @type {any} */ (UNIT_BY_ID.get(kindId)), def);
    const yaw = player.yaw ?? 0;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const ownId = playerLane?.road.id ?? '';
    const twinId = playerLane?.road.def.twin ?? '';
    const goals = net.lanesAt(player.x, player.z, (player.y ?? -Infinity) + 0.5, 40);
    const all = this.piecesInRing(player, SIDE_MIN, SIDE_MAX)
      .filter(({ p }) => allowed(p.lane.road.def) && p.lane.road.id !== ownId && p.lane.road.id !== twinId
        && (p.x - player.x) * fwdX + (p.z - player.z) * fwdZ > 0);
    if (!all.length) return null;
    const ramps = all.filter(({ p }) => p.lane.cls === 'ramp');
    const pools = ramps.length ? [ramps, all] : [all];
    for (const pool of pools) {
      const tries = Math.min(16, pool.length);
      for (let t = 0; t < tries; t++) {
        const { p } = pool[Math.floor(this.rand() * pool.length)];
        if (this.traffic.rallyRoad && p.lane.road.id === this.traffic.rallyRoad) continue;
        const s = Math.min(p.lane.length, p.s0 + this.rand() * 40);
        const q = net.sample(p.lane, s, this._q);
        const d = Math.hypot(q.x - player.x, q.z - player.z);
        if (d < SIDE_MIN || d > SIDE_MAX) continue;
        if (this.traffic.crowded(p.lane, s, 20)) continue;
        if (!canSpawnAt(q, player, sight)) continue;
        if (goals.length && !net.route(p.lane, s, goals, { maxCost: 600, uturn: 45, ...routeOf(kindId) })) continue;
        return { lane: p.lane, s, speed: p.lane.limit, mode: 'side' };
      }
    }
    return null;
  }

  /**
   * Picks a lane spot on the oncoming side of the player's road (or its twin carriageway) ahead of
   * the player and out of sight, starting at the lane's speed.
   * @param {{ x: number, y?: number, z: number, yaw?: number }} player
   * @param {import('../traffic/net.js').Lane | null} playerLane
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @param {string} [kindId]
   * @returns {NearSpot | null}
   */
  pickOncoming(player, playerLane, sight, kindId) {
    if (!playerLane || playerLane.oneway) return null;
    if (kindId && !mayTake(/** @type {any} */ (UNIT_BY_ID.get(kindId)), playerLane.road.def)) return null;
    const net = this.traffic.net;
    const yaw = player.yaw ?? 0;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const isOncoming = (l) => l.road.id === playerLane.road.id && l.dir === -playerLane.dir;
    const pool = this.piecesInRing(player, ONCOMING_MIN, ONCOMING_MAX)
      .filter(({ p }) => isOncoming(p.lane) && (p.x - player.x) * fwdX + (p.z - player.z) * fwdZ > 0);
    if (!pool.length) return null;
    const tries = Math.min(20, pool.length);
    for (let t = 0; t < tries; t++) {
      const { p } = pool[Math.floor(this.rand() * pool.length)];
      if (this.traffic.rallyRoad && p.lane.road.id === this.traffic.rallyRoad) continue;
      const s = Math.min(p.lane.length, p.s0 + this.rand() * 40);
      const q = net.sample(p.lane, s, this._q);
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      if (d < ONCOMING_MIN || d > ONCOMING_MAX) continue;
      if (this.traffic.crowded(p.lane, s, 20)) continue;
      if (!canSpawnAt(q, player, sight)) continue;
      return { lane: p.lane, s, speed: p.lane.limit, mode: 'oncoming' };
    }
    return null;
  }

  /**
   * Picks a lane spot ahead on a one-way expressway carriageway (or any allowed road for a unit
   * that waits ahead, like KABUTO) where the player has no clear line or beyond the fog.
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {import('../traffic/net.js').Lane | null} playerLane
   * @param {number} playerS
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @param {string} [kindId]
   * @returns {NearSpot | null}
   */
  pickAhead(player, playerLane, playerS, sight, kindId) {
    const kind = kindId ? UNIT_BY_ID.get(kindId) : null;
    const waits = !!kind?.waitsAhead;
    if (!playerLane) return null;
    if (!waits && (!playerLane.oneway || playerLane.cls !== 'expressway')) return null;
    if (kind && !mayTake(kind, playerLane.road.def)) return null;
    const net = this.traffic.net;
    const siblings = (net.byRoad.get(playerLane.road.id) || []).filter((l) => l.dir === playerLane.dir);
    if (!siblings.length) return null;
    const fogFar = sight.fogFar ?? Infinity;
    const maxDist = Math.max(AHEAD_MAX, fogFar + 30);
    const maxArc = playerLane.closed ? Math.min(540, playerLane.length * 0.45) : Math.min(540, playerLane.length - playerS);
    /** @type {{ lane: import('../traffic/net.js').Lane, s: number, d: number, occluded: boolean }[]} */
    const occluded = [];
    /** @type {{ lane: import('../traffic/net.js').Lane, s: number, d: number, occluded: boolean }[]} */
    const beyond = [];
    const startOff = this.rand() * 20;
    const probeSpeed = waits ? 4 : (player.speed ?? 0) * 0.7;
    for (let ahead = AHEAD_MIN + startOff; ahead <= maxArc; ahead += 20) {
      const lane = siblings[Math.floor(this.rand() * siblings.length)] || playerLane;
      if (this.traffic.rallyRoad && lane.road.id === this.traffic.rallyRoad) continue;
      let s = playerS + ahead;
      if (lane.closed) s = ((s % lane.length) + lane.length) % lane.length;
      else if (s >= lane.length) continue;
      const q = net.sample(lane, s, this._q);
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      if (d < AHEAD_MIN || d > maxDist) continue;
      if (this.traffic.crowded(lane, s, 20)) continue;
      if (!this.spawnClear(lane, s, probeSpeed)) continue;
      if (!canSpawnAt(q, player, sight)) continue;
      const hit = { lane, s, d, occluded: d < fogFar };
      if (hit.occluded) occluded.push(hit);
      else if (d <= AHEAD_MAX || !beyond.length) beyond.push(hit);
    }
    const pool = occluded.length ? occluded : beyond;
    if (!pool.length) return null;
    const chosen = occluded.length
      ? pool[Math.floor(this.rand() * Math.min(pool.length, 4))]
      : pool[0];
    const speed = waits ? Math.min(6, (player.speed ?? 0) * 0.15) : (player.speed ?? 0) * (0.6 + this.rand() * 0.15);
    return { lane: chosen.lane, s: chosen.s, speed, mode: 'ahead' };
  }

  /**
   * Picks a near-player join spot rotating through `SPAWN_MODES` (`behind`, `side`, `oncoming`),
   * or on one-way expressways rotating so roughly one join in three comes from `ahead`. Units
   * that wait ahead (KABUTO) prefer `ahead`, `oncoming` and `side` before `behind`.
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @param {'behind' | 'side' | 'oncoming' | 'ahead'} [forceMode]
   * @param {string} [kindId]
   * @returns {NearSpot | null}
   */
  pickNearSpot(player, sight, forceMode, kindId) {
    const net = this.traffic.net;
    const py = (player.y ?? -Infinity) + 0.5;
    const at = (player.yaw !== undefined ? net.locate(player.x, player.z, player.yaw, py, 40) : null)
      || net.lanesAt(player.x, player.z, py, 40)[0]
      || null;
    const playerLane = at?.lane ?? null;
    const playerS = at?.s ?? 0;
    const waits = !!(kindId && UNIT_BY_ID.get(kindId)?.waitsAhead);
    const expressway = !!playerLane && playerLane.oneway && playerLane.cls === 'expressway';
    const fastExpressway = expressway && (player.speed ?? 0) > FAST_EXPRESSWAY_SPEED;
    /** @type {('behind' | 'side' | 'oncoming' | 'ahead')[]} */
    let modes;
    if (forceMode) {
      modes = [forceMode];
    } else if (waits) {
      modes = ['ahead', 'oncoming', 'side', 'behind'];
    } else if (fastExpressway) {
      modes = this.turn % 2 === 0 ? ['ahead', 'behind', 'side'] : ['behind', 'ahead', 'side'];
    } else if (expressway) {
      const slot = this.turn % 3;
      modes = slot === 0 ? ['behind', 'ahead', 'side'] : slot === 1 ? ['side', 'behind', 'ahead'] : ['ahead', 'behind', 'side'];
    } else {
      modes = [
        SPAWN_MODES[this.turn % SPAWN_MODES.length],
        SPAWN_MODES[(this.turn + 1) % SPAWN_MODES.length],
        SPAWN_MODES[(this.turn + 2) % SPAWN_MODES.length],
      ];
    }
    for (const mode of modes) {
      let spot = null;
      if (mode === 'behind') spot = this.pickBehind(player, playerLane, playerS, sight, kindId);
      else if (mode === 'side') spot = this.pickSide(player, playerLane, sight, kindId);
      else if (mode === 'ahead') spot = this.pickAhead(player, playerLane, playerS, sight, kindId);
      else spot = this.pickOncoming(player, playerLane, sight, kindId);
      if (spot) {
        if (!forceMode && !waits) {
          this.turn = fastExpressway
            ? (this.turn + 1) % 2
            : expressway
              ? (this.turn + 1) % 3
              : (SPAWN_MODES.indexOf(/** @type {'behind' | 'side' | 'oncoming'} */ (mode)) + 1) % SPAWN_MODES.length;
        }
        return spot;
      }
    }
    return null;
  }

  /**
   * True when `kind` is unique (SHOGUN) and a live or toppled instance is already on the board.
   * @param {string} kind
   */
  hasUnique(kind) {
    return !!UNIT_BY_ID.get(kind)?.unique
      && this.traffic.agents.some((a) => a.kind.id === kind && (a.mode !== 'wreck' || !!a.toppled) && !a.destroyed && a.fade > 0);
  }

  /** The strongest kind of the roster, but for the unique ones, that is short on the road. */
  missingKind() {
    /** @type {Map<string, number>} */
    const left = new Map();
    const list = roster(this.police.level).filter((id) => !UNIT_BY_ID.get(id)?.unique);
    for (const id of list) left.set(id, (left.get(id) ?? 0) + 1);
    for (const a of this.traffic.units()) if (a.mode !== 'wreck') left.set(a.kind.id, (left.get(a.kind.id) ?? 0) - 1);
    for (const c of this.calls) left.set(c.kind, (left.get(c.kind) ?? 0) - 1);
    return [...list].reverse().find((id) => (left.get(id) ?? 0) > 0) ?? list[list.length - 1];
  }

  /**
   * Attempts to spawn one call: resupply batches always come from their station; regular calls
   * come from a station within `STATION_RANGE` meters by road, otherwise join near the player.
   * Unique kinds (SHOGUN) never spawn a second live or toppled instance.
   * @param {PoliceCall} call
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   */
  dispatchCall(call, player, sight) {
    if (this.hasUnique(call.kind)) return true;
    const fromStation = call.ref ? this.stations.station(call.ref) : this.findStation(player, sight, call.kind);
    if (call.ref) {
      const target = fromStation && fromStation.stock > 0 ? fromStation : this.stations.near(player)[0];
      if (!target) return false;
      const freeIndex = target.busy.findIndex((b, i) => b <= 0 && canSpawnAt(target.bays[i], player, sight));
      if (freeIndex < 0) return false;
      const got = this.stations.dispatch({ x: player.x, z: player.z }, target.ref);
      if (!got) return false;
      const a = this.traffic.spawnUnitFrom(call.kind, got.bay);
      if (!a) {
        this.stations.stow(got.station.ref);
        return false;
      }
      a.pursuit = call.mode;
      this.police.unitSpawned();
      this.police.pursuit?.involve();
      this.lastMode = 'station';
      return true;
    }
    if (fromStation) {
      const got = this.stations.dispatch({ x: player.x, z: player.z }, fromStation.ref);
      if (got) {
        if (!canSpawnAt(got.bay, player, sight)) {
          this.stations.stow(got.station.ref);
        } else {
          const a = this.traffic.spawnUnitFrom(call.kind, got.bay);
          if (a) {
            a.pursuit = call.mode;
            this.police.unitSpawned();
            this.police.pursuit?.involve();
            this.lastMode = 'station';
            return true;
          }
          this.stations.stow(got.station.ref);
          return false;
        }
      }
    }
    const spot = this.pickNearSpot(player, sight, undefined, call.kind);
    if (!spot) return false;
    let spawnSpot = spot;
    if (spot.mode === 'behind') {
      const baseTop = (UNIT_BY_ID.get(call.kind)?.top ?? 160) / 3.6;
      spawnSpot = {
        ...spot,
        speed: Math.min(closingSpeed(baseTop, this.police.level, player.speed ?? 0, CLOSING_FAR), stopFor(player.speed ?? 0, BEHIND_MIN)),
        cap: baseTop * CLOSING_CAP,
      };
    }
    const a = this.traffic.spawnUnitOn(call.kind, spawnSpot);
    if (!a) return false;
    a.pursuit = call.mode;
    this.police.unitSpawned();
    this.police.pursuit?.involve();
    this.lastMode = spot.mode;
    return true;
  }

  /**
   * One frame of police dispatch: updates station stock and bays, stows returning cars, returns
   * recycled far units to the pool, retries pending calls, and spawns units ordered by the
   * director (opening pairs join at once on the same frame).
   * @param {number} dt
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {import('./director.js').PoliceOrders} orders
   * @param {DispatchOpts} [opts]
   */
  step(dt, player, orders, opts = {}) {
    const putAway = opts.putAway ?? [];
    const recycled = opts.recycled ?? 0;
    const sight = this.sightOpts(opts);
    this.stations.update(dt);
    for (const st of putAway) this.stations.stow(st.ref);
    for (let i = 0; i < recycled; i++) this.police.unitRecycled();
    this.callWait -= dt;
    // A player who has shaken them off is not found by a car that was still on its way: until 0.43.0 that
    // ended most escapes. The pool still has those cars; a resupply batch waits at its station.
    const chase = this.police.pursuit;
    const lost = !!(this.police.active && chase && chase.time > 15 && chase.pstate !== 'pursuit');
    if (lost && this.calls.some((c) => !c.ref)) this.calls = this.calls.filter((c) => c.ref);
    if (!lost && this.calls.length && this.callWait <= 0) {
      if (this.dispatchCall(this.calls[0], player, sight)) {
        this.calls.shift();
        this.callWait = 0;
      } else {
        this.callWait = CALL_WAIT;
      }
    }
    for (const wanted of orders.spawn) {
      let kind = wanted;
      if (this.police.active) {
        // Its one SHOGUN lies on its roof: the next in line comes instead.
        if (UNIT_BY_ID.get(kind)?.unique && (this.hasUnique(kind) || this.calls.some((c) => c.kind === wanted))) kind = this.missingKind();
        const call = {
          kind,
          mode: /** @type {'chase' | 'search'} */ (orders.chase === 'search' ? 'search' : 'chase'),
          ref: orders.station,
        };
        if (orders.station || this.calls.length) {
          this.calls.push(call);
          if (this.calls.length === 1 && this.callWait <= 0) {
            if (this.dispatchCall(this.calls[0], player, sight)) {
              this.calls.shift();
              this.callWait = 0;
            } else {
              this.callWait = CALL_WAIT;
            }
          }
        } else if (!this.dispatchCall(call, player, sight)) {
          this.calls.push(call);
          this.callWait = CALL_WAIT;
        }
      } else {
        this.traffic.spawnUnit(player, kind, 120, 380);
      }
    }
  }
}

const STRAIGHT_DOT = 0.85;
const DROP_ROUTE_MAX = 900;
const DROP_PLAZA_RANGE = 60;
const DROP_AGENT_RANGE = 20;
const DROP_GANTRY_RANGE = 40;
const DROP_BLOCK_RANGE = 150;
const DROP_DECK_LIFT = 2;
const DROP_LOCATE_REACH = 6;

/**
 * Returns the end link continuing straight on from `lane`, or null when none aligns or it merges
 * mid-way onto another lane.
 * @param {import('../traffic/net.js').Lane} lane
 * @param {import('../traffic/net.js').TrafficNet} net
 */
export function straightNext(lane, net) {
  if (!lane || lane.closed || !lane.ends.length) return null;
  const endQ = net.sample(lane, lane.length, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  let best = null;
  let bestDot = STRAIGHT_DOT;
  for (const e of lane.ends) {
    if (e.kind !== 'end' || (e.toS ?? 0) > 5) continue;
    const nextQ = net.sample(e.lane, e.toS ?? 0, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const dot = endQ.tx * nextQ.tx + endQ.tz * nextQ.tz;
    if (dot > bestDot) {
      bestDot = dot;
      best = e.lane;
    }
  }
  return best;
}

/**
 * True when `spot` is still ahead on the player's route within 900 m and not yet passed.
 * Matches sibling lanes on the same road and direction so lane changes keep the drop alive.
 * @param {import('./carrier.js').DropSpot} spot
 * @param {{ x: number, y?: number, z: number, yaw?: number }} player
 * @param {import('../traffic/net.js').TrafficNet} net
 */
export function onDropRoute(spot, player, net) {
  if (!spot || !spot.lane) return false;
  const py = (player.y ?? -Infinity) + 0.5;
  const at = (player.yaw !== undefined ? net.locate(player.x, player.z, player.yaw, py, DROP_LOCATE_REACH) : null)
    || net.lanesAt(player.x, player.z, py, DROP_LOCATE_REACH)[0]
    || null;
  if (!at) return false;
  let cur = at.lane;
  let pos = at.s;
  let total = 0;
  for (let hops = 0; cur && hops < 64; hops++) {
    if (cur.road.id === spot.lane.road.id && cur.dir === spot.lane.dir) {
      let ds = spot.s - pos;
      if (cur.closed && ds < 0) ds += cur.length;
      return ds >= 0 && total + ds <= DROP_ROUTE_MAX;
    }
    if (cur.closed) return false;
    total += cur.length - pos;
    if (total > DROP_ROUTE_MAX) return false;
    cur = straightNext(cur, net);
    pos = 0;
  }
  return false;
}

/**
 * Builds a reusable `planDrop` context factory for a world: rejects cover and decks (`lift > 2`),
 * junction patches, toll plazas (60 m), ramps, lane agents (20 m) and standing roadblocks (150 m).
 * @param {{
 *   ground: import('../world/ground.js').Ground,
 *   net: import('../traffic/net.js').TrafficNet,
 *   traffic: import('../traffic/sim.js').TrafficSim,
 *   police: import('./director.js').PoliceDirector,
 *   skyline: import('./carrier.js').SkylineLike,
 *   covered?: (x: number, z: number, y: number) => boolean,
 *   gantries?: { x: number, z: number }[],
 * }} deps
 */
export function createDropPlanner({ ground, net, traffic, police, skyline, covered, gantries = [] }) {
  const junctions = ground.junctions.map((j) => ({
    j,
    x: j.x,
    z: j.z,
    r: Math.max(...j.arms.map((a) => a.reach), j.r) * 2.6 + 2,
    /** @type {ReturnType<typeof junctionPatch> | undefined} */
    patch: undefined,
  }));
  /** @type {import('../world/roads.js').RoadHit} */
  const deckHit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0, lift: 0 };
  /** @type {import('../world/roads.js').RoadHit} */
  const rampHit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0, lift: 0 };
  const sampleBuf = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };

  /** @param {number} x @param {number} z @param {number} y */
  const isCovered = (x, z, y) => {
    if (covered && covered(x, z, y)) return true;
    if (ground.roads.hasBores && ground.roads.boreAt(x, z, y)) return true;
    return ground.roads.query(x, z, deckHit, 0, -Infinity, Infinity) && (deckHit.lift || 0) > DROP_DECK_LIFT;
  };

  /** @param {number} x @param {number} z */
  const bad = (x, z) => {
    for (const t of TOLLS) {
      if (Math.hypot(x - t.x, z - t.z) <= DROP_PLAZA_RANGE) return true;
    }
    if (ground.roads.query(x, z, rampHit, 0, -Infinity, Infinity) && rampHit.road.def.cls === 'ramp') {
      return true;
    }
    for (const e of junctions) {
      if (Math.hypot(x - e.x, z - e.z) > e.r) continue;
      if (e.patch === undefined) e.patch = junctionPatch(e.j);
      if (e.patch && patchHeight(e.patch, x, z) !== null) return true;
    }
    return false;
  };

  /** @param {import('../traffic/net.js').Lane} lane @param {number} s */
  const blocked = (lane, s) => {
    if (lane.cls === 'ramp' || lane.road.def.alley || lane.road.walkKind) return true;
    const q = net.sample(lane, s, sampleBuf);
    if (police.roadblock && Math.hypot(q.x - police.roadblock.x, q.z - police.roadblock.z) <= DROP_BLOCK_RANGE) {
      return true;
    }
    for (const o of traffic.agents) {
      if (o.fade <= 0) continue;
      if (o.lane === lane) {
        let ds = Math.abs(o.s - s);
        if (lane.closed) ds = Math.min(ds, lane.length - ds);
        if (ds <= DROP_AGENT_RANGE) return true;
      }
      if (Math.abs((o.y ?? q.y) - q.y) > 3) continue;
      const dx = o.x - q.x;
      const dz = o.z - q.z;
      const dAlong = Math.abs(dx * q.tx + dz * q.tz);
      if (dAlong > DROP_AGENT_RANGE) continue;
      const dLat = Math.abs(dx * q.tz - dz * q.tx);
      if (dLat <= lane.width / 2 + o.kind.width / 2 + 0.5) return true;
    }
    return false;
  };

  /**
   * Checks whether a running-drop landing spot and the next `lookTime` seconds along it stay out from
   * under decks and sign gantries and off junctions, toll plazas, ramps, roadblocks and bends under 90 m radius, with no vehicle
   * within 9 m of the landing place over that window.
   * @param {import('../traffic/net.js').Lane} lane
   * @param {number} s
   * @param {number} speed
   * @param {number} [lookTime]
   */
  const runningClear = (lane, s, speed, lookTime = CARRIER.runningClearLook) => {
    if (!lane || lane.cls === 'ramp') return false;
    const next = (l) => straightNext(l, net);
    const probes = [0, 0.5, 1, 1.5, 2, 2.5, lookTime];
    const probeBuf = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    for (const t of probes) {
      if (t > lookTime + 1e-6) continue;
      const loc = walkForward(lane, s, Math.max(0, speed) * t, next);
      if (!loc || loc.lane.cls === 'ramp' || loc.lane.road.def.alley) return false;
      const q = net.sample(loc.lane, loc.s, probeBuf);
      // It lets the cars go right over the lanes, on a viaduct too: only a deck above them is in the way.
      if (covered && covered(q.x, q.z, q.y)) return false;
      if (ground.roads.hasBores && ground.roads.boreAt(q.x, q.z, q.y)) return false;
      // The cars hang under the belly for the first 1.6 s and touch the road after 2.6: only there the road counts.
      if (t >= 2 && bad(q.x, q.z)) return false;
      // The transport comes down to where the signs over the road hang.
      if (gantries.some((g) => Math.hypot(g.x - q.x, g.z - q.z) < DROP_GANTRY_RANGE)) return false;
      if (t >= 1.5 && bendRadiusAt(loc.lane, loc.s, (l, ls, out) => net.sample(l, ls, out), next) < CARRIER.runningMinRadius) {
        return false;
      }
      if (police.roadblock && Math.hypot(q.x - police.roadblock.x, q.z - police.roadblock.z) <= DROP_BLOCK_RANGE) {
        return false;
      }
      for (const o of traffic.agents) {
        if (o.fade <= 0) continue;
        if (Math.abs((o.y ?? q.y) - q.y) > 3) continue;
        const moving = o.mode !== 'parked' && o.mode !== 'wreck' && !o.barrier;
        const ox = o.x + (moving ? (o.vx ?? 0) * t : 0);
        const oz = o.z + (moving ? (o.vz ?? 0) * t : 0);
        if (Math.hypot(ox - q.x, oz - q.z) < CARRIER.runningCarClear) return false;
      }
    }
    return true;
  };

  /**
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @returns {import('./carrier.js').PlanDropContext | null}
   */
  return (player) => {
    const py = (player.y ?? -Infinity) + 0.5;
    const at = player.yaw !== undefined
      ? net.locate(player.x, player.z, player.yaw, py)
      : (net.lanesAt(player.x, player.z, py)[0] ?? null);
    if (!at) return null;
    return {
      lane: at.lane,
      s: at.s,
      speed: player.speed ?? 0,
      sample: (l, s, out) => net.sample(l, s, out),
      next: (l) => straightNext(l, net),
      covered: isCovered,
      skyline,
      bad,
      blocked,
      locate: (x, z, yaw, y, reach) => net.locate(x, z, yaw, y, reach),
      siblings: (l) => (net.byRoad.get(l.road.id) || []).filter((sib) => sib.dir === l.dir),
      runningClear,
    };
  };
}
