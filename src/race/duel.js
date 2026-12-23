/**
 * A one-on-one duel with a street racer, Tokyo Xtreme Racer style. Pure: no three.js,
 * no DOM and no audio. The caller feeds it the gap each step and plays the events it
 * returns, so the countdown beeps and the go tone stay in the audio layer.
 */

import { RaceEvent } from './event.js';
import { clamp } from '../core/mathx.js';

/** Seconds of countdown before the gauge starts moving. */
export const COUNTDOWN = 3;
/** Under this gap the trailing driver loses nothing. */
export const GAUGE_FREE = 10;
/** At this gap and beyond the loss rate is at its worst. */
export const GAUGE_FAST = 150;
/** Gauge a single wall or traffic hit costs the driver who caused it. */
export const HIT_DRAIN = 0.06;
/** Gauge per second lost at the worst gap. */
export const DRAIN_MAX = 0.22;
/** Gauge per second the leader gets back. */
export const RECOVER = 0.02;
/** A gap this big decides the race on the spot. */
export const WIN_GAP = 500;
/** Roads a duel may be started on. */
export const DUEL_ROADS = ['c1-f', 'c1-r', 'c2-f'];
/** How far ahead a rival may be and still be challenged. */
export const CHALLENGE_RANGE = 60;
/** Distance off a boss duel route beyond which a driver loses gauge at the worst rate. */
export const BOSS_OFF_ROUTE = 60;
/** Seconds after losing a boss duel before the rival can be challenged again. */
export const BOSS_RETRY_WAIT = 20;
/** Planned route length bounds for a boss duel, meters. */
export const BOSS_ROUTE_MIN = 3000;
export const BOSS_ROUTE_MAX = 5000;
/** The gauge over a boss duel's 3 to 5 km: nothing is lost within `free` m, and `drain` a second from `fast` m on. */
export const BOSS_GAUGE = { free: 60, fast: 300, drain: 0.1 };

/**
 * How hard a boss drives, as a share of their pace: they ease off for a driver who falls back and push on for one who leads, so a
 * duel is not over in its first bend. The higher they stand on the list, the less they give away. Side by side they drive at a
 * speed the right car can hold: 311 km/h for the first of them on the expressway, about 170 for the last on a coast road.
 * @param {number} rank @param {number} behind meters the boss is behind the player, negative ahead
 */
export function bossBoost(rank, behind) {
  const hard = clamp((8 - rank) / 7, 0, 1);
  const level = 0.82 + 0.1 * hard;
  return clamp(level + behind * 0.003, 0.68 + 0.06 * hard, level + 0.1);
}

/**
 * Minimum distance (m) from `(x, z)` to a route polyline.
 * @param {{ points?: [number, number][] } | null | undefined} route
 * @param {number} x @param {number} z
 */
export function distanceToRoute(route, x, z) {
  const pts = route?.points;
  if (!pts || !pts.length) return Infinity;
  if (pts.length === 1) return Math.hypot(x - pts[0][0], z - pts[0][1]);
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}

/**
 * What a win pays: `4000 + 6000 * speedFactor`, rounded to the nearest 500.
 * @param {number} speedFactor
 */
export function duelPrize(speedFactor) {
  return Math.round((4000 + 6000 * speedFactor) / 500) * 500;
}

/**
 * Whether a rival can be challenged: ahead, within `CHALLENGE_RANGE`, on an expressway;
 * a Blacklist boss can be challenged ahead or behind within `CHALLENGE_RANGE` on any road.
 * @param {{ distance: number, ahead: boolean, road: string, boss?: number | null } | null | undefined} target
 */
export function canChallenge(target) {
  if (!target) return false;
  if (target.boss != null) return target.distance <= CHALLENGE_RANGE;
  if (!target.ahead || target.distance > CHALLENGE_RANGE) return false;
  return DUEL_ROADS.includes(target.road);
}

/** @typedef {import('./event.js').RaceEventMsg} RaceEventOut @typedef {import('./event.js').RaceWorld} RaceWorld @typedef {import('./event.js').RaceResult} RaceResult */

/** A duel against one street racer or Blacklist boss. */
export class Duel extends RaceEvent {
  /**
   * @param {{ id: string, name: string, speedFactor: number, prize?: number, boss?: number | null }} rival
   * @param {{ route?: import('./street-race.js').RaceRoute | null, prize?: number }} [opts]
   */
  constructor(rival, opts = {}) {
    super(`duel-${rival.id}`, 'duel', ['you', rival.id]);
    this.rival = rival;
    /** Planned route for a Blacklist boss duel, null for ordinary expressway duels. */
    this.route = opts.route ?? null;
    /** Explicit boss rank when racing a Blacklist rival. */
    this.boss = rival.boss ?? null;
    /** Optional fixed prize overriding `duelPrize(speedFactor)`. */
    this.prize = opts.prize ?? rival.prize ?? null;
    /** Each driver's gauge, 1 at the start, 0 loses. */
    this.gauge = { player: 1, rival: 1 };
    this.gap = 0;
    /** The countdown step last announced, so each one beeps once. */
    this.lastCount = COUNTDOWN + 1;
    /** @type {RaceResult | null} */
    this.outcome = null;
  }

  /**
   * @param {number} dt @param {RaceWorld & { playerLeft?: number, rivalLeft?: number, playerOff?: boolean, rivalOff?: boolean }} world
   * @returns {import('./event.js').RaceEventMsg[]}
   */
  update(dt, world) {
    this.time += dt;
    if (this.state === 'won' || this.state === 'lost' || this.state === 'aborted') return [];

    if (this.state === 'countdown') {
      const step = Math.min(Math.ceil(COUNTDOWN - this.time), COUNTDOWN);
      if (this.time >= COUNTDOWN) {
        this.state = 'running';
        return [{ type: 'go' }];
      }
      if (step < this.lastCount) {
        this.lastCount = step;
        return [{ type: 'count', n: step }];
      }
      return [];
    }

    const hasLeft = Number.isFinite(world.playerLeft) && Number.isFinite(world.rivalLeft);
    this.gap = this.route && hasLeft
      ? /** @type {number} */ (world.playerLeft) - /** @type {number} */ (world.rivalLeft)
      : (world.gap || 0);
    const trailing = this.gap > 0 ? 'player' : 'rival';
    const leader = this.gap > 0 ? 'rival' : 'player';
    const gap = Math.abs(this.gap);

    if (this.route && hasLeft && (/** @type {number} */ (world.playerLeft) <= 0 || /** @type {number} */ (world.rivalLeft) <= 0)) {
      return this.end(/** @type {number} */ (world.playerLeft) <= /** @type {number} */ (world.rivalLeft), 'finish');
    }

    if (gap > WIN_GAP) return this.end(leader === 'player', 'blown');

    // The drain curve: nothing close in, worst far out or more than 60 m off a route.
    const rule = this.route ? BOSS_GAUGE : { free: GAUGE_FREE, fast: GAUGE_FAST, drain: DRAIN_MAX };
    const t = clamp((gap - rule.free) / (rule.fast - rule.free), 0, 1);
    const drain = { player: 0, rival: 0 };
    const recover = { player: 0, rival: 0 };
    drain[trailing] = rule.drain * t;
    recover[leader] = RECOVER;
    if (world.playerOff) {
      drain.player = DRAIN_MAX;
      recover.player = 0;
    }
    if (world.rivalOff) {
      drain.rival = DRAIN_MAX;
      recover.rival = 0;
    }
    this.gauge.player = clamp(this.gauge.player + (recover.player - drain.player) * dt, 0, 1);
    this.gauge.rival = clamp(this.gauge.rival + (recover.rival - drain.rival) * dt, 0, 1);

    const hits = world.hits;
    if (hits) {
      if (hits.player) this.gauge.player = Math.max(0, this.gauge.player - HIT_DRAIN * hits.player);
      if (hits.rival) this.gauge.rival = Math.max(0, this.gauge.rival - HIT_DRAIN * hits.rival);
    }

    if (this.gauge.player <= 0) return this.end(false, 'drained');
    if (this.gauge.rival <= 0) return this.end(true, 'drained');
    return [];
  }

  /**
   * @param {boolean} won @param {string} reason
   * @returns {import('./event.js').RaceEventMsg[]}
   */
  end(won, reason) {
    this.state = won ? 'won' : 'lost';
    this.outcome = {
      won,
      prize: won ? (this.prize ?? duelPrize(this.rival.speedFactor)) : 0,
      rival: this.rival.id,
      reason,
    };
    return [{ type: 'end', won, prize: this.outcome.prize }];
  }

  /** @returns {RaceResult | null} */
  result() {
    return this.outcome;
  }
}