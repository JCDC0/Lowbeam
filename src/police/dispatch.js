/**
 * Dispatches police units for the Drive and the chase bench: holds pending calls, routes nearby
 * calls and resupply batches through `StationBoard`, otherwise joins cars on lanes around the
 * player in turn (behind, side road or ramp ahead, oncoming) out of sight and at speed. Keeps calls
 * whose spawn failed instead of losing them or their station stock. Pure, no three.js, no DOM.
 */

import { CALL_WAIT } from './stations.js';
import { VIEW_HALF } from './director.js';
import { weatherLook } from '../render/weather.js';
import { wrapAngle } from '../core/mathx.js';

/** A station answers a regular call when its road to the player is this short, meters. */
export const STATION_RANGE = 350;
/** Minimum straight-line distance from the player for any police spawn, meters. */
export const SPAWN_MIN = 120;
/** Straight-line distances for near-player lane joins, meters. */
export const BEHIND_MIN = 120;
export const BEHIND_MAX = 200;
export const SIDE_MIN = 150;
export const SIDE_MAX = 350;
export const ONCOMING_MIN = 150;
export const ONCOMING_MAX = 450;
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
 *   mode: 'behind' | 'side' | 'oncoming',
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
    /** Last successful spawn mode (`'station'`, `'behind'`, `'side'`, `'oncoming'`). @type {string | null} */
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
   */
  findStation(player, sight) {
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
        const route = net.route(exit.lane, exit.s, goals, { maxCost: STATION_RANGE, uturn: 45 });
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
   * Picks a lane spot behind the player (120 to 200 m back) out of sight, starting faster than the
   * player by 5 to 10 m/s.
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {import('../traffic/net.js').Lane | null} playerLane
   * @param {number} playerS
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @returns {NearSpot | null}
   */
  pickBehind(player, playerLane, playerS, sight) {
    const net = this.traffic.net;
    const yaw = player.yaw ?? 0;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const speed = (player.speed ?? 0) + 5 + this.rand() * 5;
    if (playerLane) {
      const siblings = (net.byRoad.get(playerLane.road.id) || []).filter((l) => l.dir === playerLane.dir);
      for (let t = 0; t < 12; t++) {
        const lane = siblings[Math.floor(this.rand() * siblings.length)] || playerLane;
        if (this.traffic.rallyRoad && lane.road.id === this.traffic.rallyRoad) continue;
        const back = BEHIND_MIN + this.rand() * (BEHIND_MAX - BEHIND_MIN);
        let s = playerS - back;
        if (lane.closed) s = ((s % lane.length) + lane.length) % lane.length;
        else if (s < 0) continue;
        const q = net.sample(lane, s, this._q);
        const d = Math.hypot(q.x - player.x, q.z - player.z);
        if (d < BEHIND_MIN || d > BEHIND_MAX) continue;
        if (this.traffic.crowded(lane, s, 20)) continue;
        if (!canSpawnAt(q, player, sight)) continue;
        return { lane, s, speed, mode: 'behind' };
      }
    }
    const ring = this.piecesInRing(player, BEHIND_MIN, BEHIND_MAX)
      .filter(({ p }) => (p.x - player.x) * fwdX + (p.z - player.z) * fwdZ < 0);
    for (let t = 0; t < Math.min(16, ring.length); t++) {
      const { p } = ring[Math.floor(this.rand() * ring.length)];
      if (this.traffic.rallyRoad && p.lane.road.id === this.traffic.rallyRoad) continue;
      const s = Math.min(p.lane.length, p.s0 + this.rand() * 40);
      const q = net.sample(p.lane, s, this._q);
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      if (d < BEHIND_MIN || d > BEHIND_MAX) continue;
      if (q.tx * fwdX + q.tz * fwdZ < 0.2) continue;
      if (this.traffic.crowded(p.lane, s, 20)) continue;
      if (!canSpawnAt(q, player, sight)) continue;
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
  pickSide(player, playerLane, sight) {
    const net = this.traffic.net;
    const yaw = player.yaw ?? 0;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const ownId = playerLane?.road.id ?? '';
    const twinId = playerLane?.road.def.twin ?? '';
    const goals = net.lanesAt(player.x, player.z, (player.y ?? -Infinity) + 0.5, 40);
    const all = this.piecesInRing(player, SIDE_MIN, SIDE_MAX)
      .filter(({ p }) => p.lane.road.id !== ownId && p.lane.road.id !== twinId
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
        if (goals.length && !net.route(p.lane, s, goals, { maxCost: 600, uturn: 45 })) continue;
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
   * @returns {NearSpot | null}
   */
  pickOncoming(player, playerLane, sight) {
    if (!playerLane || playerLane.oneway) return null;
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
   * Picks a near-player join spot rotating through `SPAWN_MODES` (`behind`, `side`, `oncoming`).
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   * @param {'behind' | 'side' | 'oncoming'} [forceMode]
   * @returns {NearSpot | null}
   */
  pickNearSpot(player, sight, forceMode) {
    const net = this.traffic.net;
    const py = (player.y ?? -Infinity) + 0.5;
    const at = (player.yaw !== undefined ? net.locate(player.x, player.z, player.yaw, py, 40) : null)
      || net.lanesAt(player.x, player.z, py, 40)[0]
      || null;
    const playerLane = at?.lane ?? null;
    const playerS = at?.s ?? 0;
    const modes = forceMode ? [forceMode] : [
      SPAWN_MODES[this.turn % SPAWN_MODES.length],
      SPAWN_MODES[(this.turn + 1) % SPAWN_MODES.length],
      SPAWN_MODES[(this.turn + 2) % SPAWN_MODES.length],
    ];
    for (const mode of modes) {
      let spot = null;
      if (mode === 'behind') spot = this.pickBehind(player, playerLane, playerS, sight);
      else if (mode === 'side') spot = this.pickSide(player, playerLane, sight);
      else spot = this.pickOncoming(player, playerLane, sight);
      if (spot) {
        if (!forceMode) this.turn = (SPAWN_MODES.indexOf(mode) + 1) % SPAWN_MODES.length;
        return spot;
      }
    }
    return null;
  }

  /**
   * Attempts to spawn one call: resupply batches always come from their station; regular calls
   * come from a station within `STATION_RANGE` meters by road, otherwise join near the player.
   * @param {PoliceCall} call
   * @param {{ x: number, y?: number, z: number, yaw?: number, speed?: number }} player
   * @param {ReturnType<Dispatcher['sightOpts']>} sight
   */
  dispatchCall(call, player, sight) {
    const fromStation = call.ref ? this.stations.station(call.ref) : this.findStation(player, sight);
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
    const spot = this.pickNearSpot(player, sight);
    if (!spot) return false;
    const a = this.traffic.spawnUnitOn(call.kind, spot);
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
    if (this.calls.length && this.callWait <= 0) {
      if (this.dispatchCall(this.calls[0], player, sight)) {
        this.calls.shift();
        this.callWait = 0;
      } else {
        this.callWait = CALL_WAIT;
      }
    }
    for (const kind of orders.spawn) {
      if (this.police.active) {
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
