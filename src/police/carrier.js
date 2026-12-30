/**
 * The police transport helicopter (Jc, 0.49.0). Pure, no three.js, no DOM: up to four police cars are clamped
 * right under its belly, no rope. It comes in low over the road ahead of the player, lets go of them a row at a
 * time and climbs away; the cars fall the last meters, land rolling and give chase. Here is where it may do that,
 * how it flies, what it carries by heat (`LOADS`) and when the next one comes.
 *
 * Frame matches heli.js and the cars: north is -Z, east is +X, yaw 0 faces +Z, forward is
 * (sin yaw, cos yaw), left is (cos yaw, -sin yaw). Pitch is positive nose down.
 */

import { TAU, approach, clamp, damp, lerp, smoothstep, wrapAngle } from '../core/mathx.js';
import { UNIT_BY_ID } from './units.js';

/**
 * What it carries at each heat, by turns: four light cars or two strong ones, and at 5 four strong ones too.
 * Cars go in rows of two, the rear row of four first.
 * @type {Record<number, string[][]>}
 */
export const LOADS = {
  3: [['police', 'police', 'police', 'police'], ['police-fast', 'police-fast']],
  4: [['police-int', 'police-int'], ['police', 'police', 'police', 'police'], ['police-muscle', 'police-muscle']],
  5: [['police-muscle', 'police-muscle', 'police-int', 'police-int'], ['police-heavy', 'police-heavy'], ['police-int', 'police-int', 'police-int', 'police-int']],
  6: [['police-int', 'police-int', 'police-int', 'police-int'], ['police-swat', 'police-swat'], ['police-muscle', 'police-muscle', 'police-heavy', 'police-heavy']],
  7: [['police-gt', 'police-gt', 'police-int', 'police-int'], ['police-swat', 'police-swat'], ['police-gt', 'police-gt', 'police-gt', 'police-gt']],
  8: [['police-stealth', 'police-stealth', 'police-gt', 'police-gt'], ['police-swat', 'police-swat'], ['police-gt', 'police-gt', 'police-gt', 'police-gt']],
  9: [['police-apc'], ['police-stealth', 'police-stealth', 'police-gt', 'police-gt'], ['police-swat', 'police-swat', 'police-gt', 'police-gt']],
  10: [['police-apc'], ['police-stealth', 'police-stealth', 'police-gt', 'police-gt'], ['police-swat', 'police-swat', 'police-gt', 'police-gt']],
};

/** The load for a heat and a turn, no more cars than are left. @param {number} heat @param {number} turn @param {number} [left] */
export function loadFor(heat, turn, left = 4) {
  const h = clamp(Math.floor(heat), 3, 10);
  const list = LOADS[h] ?? LOADS[6];
  return list[turn % list.length].slice(0, Math.max(0, left));
}

/** Tuned flight, planning and scheduling constants for the carrier. */
export const CARRIER = {
  maxSpeed: 70,
  accel: 14,
  /** Shot down: how fast it falls at most, how hard it is pulled, and how fast it turns (rad/s). */
  fallMax: 30, fallPull: 9, fallTurn: 3.2,
  hover: 26,
  clear: 12,
  /** The cars' wheels are this high over the road when it lets go, and their roofs this far under its belly (m). */
  drop: 5,
  under: 1.15,
  /** Seconds between two rows. */
  stagger: 0.25,
  lowerTime: 1.6,
  releaseLead: 5.5,
  seenMin: 160,
  seenMax: 480,
  holdFor: 15,
  lead: 12,
  min: 200,
  max: 850,
  step: 20,
  margin: 4.5,
  expected: 7.6,
  climb: 8,
  turnAway: 0.6,
  outFor: 12,
  first: 15,
  retry: 3,
  /** After one that found no gap and went home with all its cars, seconds from when it is gone (Jc). */
  again: 12,
  every: /** @type {Record<number, number>} */ ({ 3: 60, 4: 50, 5: 40, 6: 36, 7: 32, 8: 26, 9: 24, 10: 20 }),
  loopRadius: 45,
  loopSpeed: 24,
  approachSpeed: 12,
  runningMinSpeed: 22,
  runningOvertakeBonus: 38,
  runningMaxSpeed: 105,
  runningAheadLead: 1.8,
  runningAheadMin: 60,
  runningAheadMax: 95,
  runningLowerTime: 1.6,
  runningSpeedFactor: 0.92,
  runningHoldFor: 12,
  /** Seconds from the order after which a running drop is called off, whatever keeps it. */
  runningPatience: 24,
  runningMinRadius: 90,
  runningCarClear: 9,
  runningClearLook: 2.9,
  /** Farther than this from the place it goes for, the player has turned off: it keeps the cars it still holds (m). */
  runningLost: 25,
};

const MAX_SKYLINE_ABOVE_ROAD = 15;
const SAMPLE_HALF_SPAN = 12;
const MAX_GRADE = 0.06;
const MAX_TURN_RAD = (5 * Math.PI) / 180;
const CLEAR_EXEMPT_RANGE = 50;
const ARRIVE_DIST = 0.6;
const ARRIVE_SPEED = 1;
const INITIAL_SPEED = 60;
const INITIAL_HEIGHT_EXTRA = 30;
const SPAWN_MIN_DIST = 180;
const SPAWN_FOG_MARGIN = 40;
const OUT_FOG_MARGIN = 60;
const OUT_SKYLINE_PROBE = 150;
const VERTICAL_MAX_SPEED = 14;
const VERTICAL_DAMP_RATE = 3;
const LOOKAHEAD_TIME = 2;
const GRAVITY = 9.81;
/** How fast it turns away once it is empty, rad/s. */
const AWAY_TURN = 1.1;
const FALL_TIME = Math.sqrt((2 * CARRIER.drop) / GRAVITY);
const PITCH_PER_ACCEL = 0.02;
const PITCH_LIMIT = 0.25;
const ROTOR_TURNS_PER_SEC = 3.5;
const MAX_WALK_HOPS = 256;
const SUBSTEP_HZ = 120;
const BOUNDARY_EPS = 1e-9;

/** How far the cars still fly after they are let go before an ahead drop's spot, and where the way down to it begins (m). */
const THROW = CARRIER.approachSpeed * FALL_TIME;
const APPROACH_ENTRY_DIST = CARRIER.approachSpeed * CARRIER.lowerTime + THROW;
const APPROACH_ENTER_RADIUS = 4;
const RUNNING_SPAWN_MIN = 90;
const RUNNING_SPAWN_MAX = 180;
const RUNNING_SPAWN_SIDE = 32;
const RUNNING_SPAWN_HEIGHT_EXTRA = 12;
const RUNNING_STEER_ACCEL = 24;
const MIN_FLIGHT_SPEED = 16;

/**
 * @typedef {{ length: number, closed?: boolean, road?: any, dir?: number, index?: number, cls?: string }} CarrierLane
 * @typedef {{ x: number, y: number, z: number, tx: number, tz: number }} LaneSample
 * @typedef {{ x: number, y: number, z: number, yaw: number, lane: any, s: number, dist: number, tx: number, tz: number, mode?: 'ahead' | 'running' }} DropSpot
 * @typedef {{ at: (x: number, z: number) => number }} SkylineLike
 * @typedef {{
 *   lane: any,
 *   s: number,
 *   speed: number,
 *   sample: (lane: any, s: number, out: any) => any,
 *   next: (lane: any) => any,
 *   covered: (x: number, z: number, y: number) => boolean,
 *   skyline: SkylineLike,
 *   bad: (x: number, z: number) => boolean,
 *   blocked: (lane: any, s: number) => boolean,
 *   locate?: (x: number, z: number, yaw: number, y?: number, reach?: number) => { lane: any, s: number } | null,
 *   siblings?: (lane: any) => any[],
 *   runningClear?: (lane: any, s: number, speed: number, lookTime?: number) => boolean,
 * }} PlanDropContext
 * @typedef {'gone' | 'inbound' | 'lowering' | 'outbound' | 'fall'} CarrierState
 * @typedef {{ kind: string, height: number, side: number, along: number, row: number, state: 'held' | 'falling' | 'down',
 *   x: number, y: number, z: number, yaw: number, pitch: number, vy: number, speed: number, t: number,
 *   lane: any, s: number, off: number, offTo: number }} LoadCar `side` (left) and `along` (ahead) are its place under the belly;
 *   once let go it keeps to `lane`, `off` meters left of its middle, or straight on without one
 * @typedef {{ type: 'dropped', kind: any, x: number, y: number, z: number, yaw: number, speed: number, lane?: any, s?: number }
 *   | { type: 'aborted' }} CarrierEvent
 * @typedef {{
 *   player: { x: number, y?: number, z: number, yaw?: number, vx?: number, vz?: number, speed?: number },
 *   fogFar: number,
 *   skyline: SkylineLike,
 *   onRoute?: (spot: DropSpot) => boolean,
 *   replan?: () => DropSpot | null,
 *   road?: {
 *     locate: (x: number, z: number, yaw: number, y?: number, reach?: number) => { lane: any, s: number } | null,
 *     sample: (lane: any, s: number, out: any) => any,
 *     next: (lane: any) => any,
 *     siblings: (lane: any) => any[],
 *   },
 *   runningClear?: (lane: any, s: number, speed: number, lookTime?: number) => boolean,
 *   floorAt?: ((x: number, z: number, y: number) => number) | null,
 * }} CarrierUpdateContext
 * @typedef {{
 *   heat: number,
 *   chasing: boolean,
 *   resupply: boolean | number | null,
 *   rally: boolean,
 *   busy: boolean,
 * }} DropScheduleContext
 */

/**
 * Walks forward along lanes by `dist` meters, wrapping on closed lanes and hopping via `next`.
 * @param {any} lane
 * @param {number} s
 * @param {number} dist
 * @param {(lane: any) => any} next
 * @returns {{ lane: any, s: number } | null}
 */
export function walkForward(lane, s, dist, next) {
  let cur = lane;
  let pos = s;
  let left = dist;
  let hops = 0;
  while (cur && hops++ < MAX_WALK_HOPS) {
    const len = cur.length;
    if (!(len > 0)) return null;
    if (cur.closed) {
      let ns = (pos + left) % len;
      if (ns < 0) ns += len;
      return { lane: cur, s: ns };
    }
    const rem = len - pos;
    if (left < rem) return { lane: cur, s: pos + left };
    left -= rem;
    const nxt = next ? next(cur) : null;
    if (!nxt) return left === 0 ? { lane: cur, s: len } : null;
    cur = nxt;
    pos = 0;
  }
  return null;
}

/**
 * Checks that `dist` leaves at least `CARRIER.margin` seconds of driving ahead at `speed`
 * after the expected order-to-drop time.
 * @param {number} dist
 * @param {number} speed
 * @returns {boolean}
 */
function hasMargin(dist, speed) {
  return (dist - speed * CARRIER.expected) / Math.max(speed, 1) >= CARRIER.margin;
}

/**
 * Evaluates a single candidate distance ahead of `(ctx.lane, ctx.s)`.
 * @param {PlanDropContext} ctx
 * @param {number} dist
 * @returns {DropSpot | null}
 */
function trySpot(ctx, dist) {
  if (!hasMargin(dist, ctx.speed)) return null;
  const before = walkForward(ctx.lane, ctx.s, dist - SAMPLE_HALF_SPAN, ctx.next);
  if (!before) return null;
  const here = walkForward(before.lane, before.s, SAMPLE_HALF_SPAN, ctx.next);
  if (!here) return null;
  const after = walkForward(here.lane, here.s, SAMPLE_HALF_SPAN, ctx.next);

  const qBuf = { x: 0, y: 0, z: 0, tx: /** @type {number | undefined} */ (undefined), tz: 0 };
  const bBuf = { x: 0, y: 0, z: 0, tx: /** @type {number | undefined} */ (undefined), tz: 0 };
  const aBuf = { x: 0, y: 0, z: 0, tx: /** @type {number | undefined} */ (undefined), tz: 0 };

  const q = ctx.sample(here.lane, here.s, qBuf) || qBuf;
  if (!q || q.tx === undefined) return null;

  if (ctx.covered && ctx.covered(q.x, q.z, q.y)) return null;
  if (ctx.skyline && ctx.skyline.at(q.x, q.z) > q.y + MAX_SKYLINE_ABOVE_ROAD) return null;

  const qb = ctx.sample(before.lane, before.s, bBuf) || bBuf;
  const qa = after
    ? ctx.sample(after.lane, after.s, aBuf) || aBuf
    : ctx.sample(here.lane, here.lane.length, aBuf) || aBuf;
  if (!qb || qb.tx === undefined || !qa || qa.tx === undefined) return null;

  const span = after ? SAMPLE_HALF_SPAN * 2 : SAMPLE_HALF_SPAN + Math.max(0, here.lane.length - here.s);
  if (Math.abs(qa.y - qb.y) >= MAX_GRADE * span - BOUNDARY_EPS) return null;

  const turn = Math.abs(wrapAngle(Math.atan2(qa.tx, qa.tz) - Math.atan2(qb.tx, qb.tz)));
  if (turn >= MAX_TURN_RAD * (span / (SAMPLE_HALF_SPAN * 2)) - BOUNDARY_EPS) return null;

  if (ctx.bad && ctx.bad(q.x, q.z)) return null;
  if (ctx.blocked && ctx.blocked(here.lane, here.s)) return null;

  const tLen = Math.hypot(q.tx, q.tz) || 1;
  const tx = q.tx / tLen;
  const tz = q.tz / tLen;
  const yaw = Math.atan2(-tx, -tz);

  return {
    x: q.x,
    y: q.y,
    z: q.z,
    yaw,
    lane: here.lane,
    s: here.s,
    dist,
    tx,
    tz,
  };
}

/**
 * Estimates the minimum horizontal curve radius around `(lane, s)` over a 24 m span.
 * @param {any} lane
 * @param {number} s
 * @param {(lane: any, s: number, out: any) => any} sample
 * @param {(lane: any) => any} next
 * @returns {number}
 */
export function bendRadiusAt(lane, s, sample, next) {
  if (!lane || !(lane.length > 0)) return 0;
  let sb = s - SAMPLE_HALF_SPAN;
  let laneB = lane;
  if (sb < 0) {
    if (lane.closed) sb = ((sb % lane.length) + lane.length) % lane.length;
    else sb = 0;
  }
  const after = walkForward(lane, s, SAMPLE_HALF_SPAN, next);
  const bBuf = { x: 0, y: 0, z: 0, tx: /** @type {number | undefined} */ (undefined), tz: 0 };
  const aBuf = { x: 0, y: 0, z: 0, tx: /** @type {number | undefined} */ (undefined), tz: 0 };
  const qb = sample(laneB, sb, bBuf) || bBuf;
  const qa = after
    ? sample(after.lane, after.s, aBuf) || aBuf
    : sample(lane, lane.length, aBuf) || aBuf;
  if (qb.tx === undefined || qa.tx === undefined) return 0;
  const span = (laneB === lane ? Math.max(0, s - sb) : SAMPLE_HALF_SPAN)
    + (after ? SAMPLE_HALF_SPAN : Math.max(0, lane.length - s));
  if (span <= 1e-3) return Infinity;
  const turn = Math.abs(wrapAngle(Math.atan2(qa.tx, qa.tz) - Math.atan2(qb.tx, qb.tz)));
  return turn > 1e-5 ? span / turn : Infinity;
}

/**
 * Picks a sibling lane beside `lane` when the carriageway has more than one lane in that direction.
 * @param {any} lane
 * @param {((lane: any) => any[]) | undefined} siblings
 * @returns {any}
 */
function besideLane(lane, siblings) {
  if (!siblings || !lane) return lane;
  const list = siblings(lane);
  if (!list || list.length < 2) return lane;
  return list.find((l) => l !== lane) || lane;
}

/**
 * Builds a running-drop spot when the player exceeds `CARRIER.runningMinSpeed` on a road whose
 * upcoming stretch has no bend tighter than `CARRIER.runningMinRadius`.
 * @param {PlanDropContext} ctx
 * @returns {DropSpot | null}
 */
export function planRunningDrop(ctx) {
  if (!ctx || !ctx.lane || !(ctx.speed > CARRIER.runningMinSpeed)) return null;
  if (ctx.lane.cls === 'ramp') return null;
  const ahead = clamp(ctx.speed * CARRIER.runningAheadLead, CARRIER.runningAheadMin, CARRIER.runningAheadMax);
  const here = walkForward(ctx.lane, ctx.s, ahead, ctx.next);
  if (!here || here.lane.cls === 'ramp') return null;
  const checkSpan = Math.max(24, ctx.speed * CARRIER.runningLowerTime);
  for (let off = 0; off <= checkSpan; off += 24) {
    const pt = walkForward(here.lane, here.s, off, ctx.next);
    if (!pt || pt.lane.cls === 'ramp') return null;
    if (bendRadiusAt(pt.lane, pt.s, ctx.sample, ctx.next) < CARRIER.runningMinRadius) return null;
  }
  const targetLane = besideLane(here.lane, ctx.siblings);
  const qBuf = { x: 0, y: 0, z: 0, tx: /** @type {number | undefined} */ (undefined), tz: 0 };
  const q = ctx.sample(targetLane, here.s, qBuf) || qBuf;
  if (!q || q.tx === undefined) return null;
  const tLen = Math.hypot(q.tx, q.tz) || 1;
  const tx = q.tx / tLen;
  const tz = q.tz / tLen;
  return {
    x: q.x,
    y: q.y,
    z: q.z,
    yaw: Math.atan2(tx, tz),
    lane: targetLane,
    s: here.s,
    dist: ahead,
    tx,
    tz,
    mode: 'running',
  };
}

/**
 * Picks a flat, straight, open, unblocked drop spot ahead of the player's lane.
 * Tries the desired lead distance first, then alternates +step/-step offsets inside [min, max].
 * @param {PlanDropContext} ctx
 * @returns {DropSpot | null}
 */
export function planDrop(ctx) {
  if (!ctx || !ctx.lane) return null;
  const want = clamp(ctx.speed * CARRIER.lead, CARRIER.min, CARRIER.max);
  const first = trySpot(ctx, want);
  if (first) return first;
  let triedMax = want === CARRIER.max;
  for (let off = CARRIER.step; want + off <= CARRIER.max || want - off >= CARRIER.min; off += CARRIER.step) {
    const plus = want + off;
    if (plus <= CARRIER.max) {
      const spot = trySpot(ctx, plus);
      if (spot) return spot;
      if (plus === CARRIER.max) triedMax = true;
    }
    const minus = want - off;
    if (minus >= CARRIER.min) {
      const spot = trySpot(ctx, minus);
      if (spot) return spot;
    }
  }
  if (!triedMax) {
    const spot = trySpot(ctx, CARRIER.max);
    if (spot) return spot;
  }
  return null;
}

/**
 * How near the player has to be before the car goes down, so that they see it happen: the lowering and
 * `CARRIER.releaseLead` seconds more at their speed, within `CARRIER.seenMin` to `CARRIER.seenMax` meters.
 * @param {number} [speed] the player's, m/s
 */
export function lowerRange(speed = 0) {
  return Math.max(CARRIER.seenMin, Math.min(CARRIER.seenMax, speed * (CARRIER.lowerTime + CARRIER.releaseLead)));
}

/**
 * Flies the transport and its cars. With a slow player it circles by the spot until they are within `lowerRange`, so the
 * drop is seen, and gives up after `CARRIER.holdFor` seconds. Its belly is at `(this.x, this.y, this.z)`.
 */
export class Carrier {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.rotorAngle = 0;
    /** Whether an EMP has hit it, and whether one has brought it to the ground. */
    this.struck = false;
    this.downed = false;
    /** How fast it falls (m/s), once it does. */
    this.vy = 0;
    /** @type {CarrierState} */
    this.state = 'gone';
    /** @type {LoadCar[]} */
    this.cars = [];
    /** The heat it comes at, 3 to 5: its livery. */
    this.level = 3;
    /** Seconds a running drop is on its way. */
    this.age = 0;
    /** Its height over the road when it began to go down, and when it lets go. */
    this.lowerFrom = CARRIER.hover;
    /** How far the roofs hang under the belly, for the load it has. */
    this.under = CARRIER.under;
    this.low = CARRIER.drop;
    /** The lanes its two columns of cars go to. @type {any[]} */
    this.pair = [];
    /** @type {DropSpot | null} */
    this.spot = null;
    this.speed = 0;
    this.dirX = 0;
    this.dirZ = 1;
    this.outDirX = 0;
    this.outDirZ = 1;
    this.replanned = false;
    this.lowerTimer = 0;
    /** Seconds it has hovered over the spot, waiting for the player to come within sight. */
    this.holdTimer = 0;
    this.outTimer = 0;
    /** @type {'ahead' | 'running'} */
    this.mode = 'ahead';
    this.holding = false;
    this.approaching = false;
    this.loopCx = 0;
    this.loopCz = 0;
    this.loopDir = 1;
    this.sideSign = 1;
    this.lowerStartX = 0;
    this.lowerStartZ = 0;
    /** @type {any} */
    this.dropLane = null;
    this.dropS = 0;
    this.vx = 0;
    this.vz = 0;
    /** @type {LaneSample} */
    this._q = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
    /** @type {LaneSample} */
    this._pq = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
  }

  /** Whether a car still hangs under it. */
  get loaded() {
    return this.cars.some((c) => c.state === 'held');
  }

  /** An EMP hits it: it turns away with its cars. A second one, or one strong enough to `kill`, brings it down with them (`downed` once it has hit the ground). True when it does. @param {number} _time @param {boolean} [kill] */
  hit(_time, kill = false) {
    if (this.state === 'gone' || this.state === 'fall') return false;
    if (kill || this.struck) {
      this.vy = 0;
      this.state = 'fall';
      return true;
    }
    this.struck = true;
    if (this.state !== 'outbound') this.enterOutbound(undefined);
    return false;
  }

  /** Gone at once, with all it carries. */
  clear() {
    this.downed = this.struck = false;
    this.state = 'gone';
    this.cars = [];
  }

  /** Clamps the cars under the belly, two abreast. @param {string[]} load */
  hang(load) {
    const kinds = load.map((id) => UNIT_BY_ID.get(id) ?? /** @type {any} */ (UNIT_BY_ID.get('police')));
    const rows = Math.ceil(kinds.length / 2);
    const pitch = Math.max(0, ...kinds.map((k) => k.length)) + 0.5;
    this.cars = kinds.map((k, i) => {
      const row = Math.floor(i / 2);
      const alone = i % 2 === 0 && i === kinds.length - 1;
      return {
        kind: load[i], height: k.height, row, side: alone ? 0 : (i % 2 ? -1 : 1) * (k.width / 2 + 0.15), along: (row - (rows - 1) / 2) * pitch,
        state: 'held', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vy: 0, speed: 0, t: 0, lane: null, s: 0, off: 0, offTo: 0,
      };
    });
    // When it noses down, the back row of long trucks swings up to the belly: they hang a little lower.
    this.under = CARRIER.under + (rows > 1 ? Math.max(0, pitch - 5.4) * 0.45 : 0);
    this.low = CARRIER.drop + this.under + Math.max(0, ...kinds.map((k) => k.height));
    this.placeHeld();
  }

  /** The held cars where the belly is. */
  placeHeld() {
    const [fx, fz, cp, sp] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch)];
    for (const c of this.cars) {
      if (c.state !== 'held') continue;
      const down = this.under + c.height;
      const ahead = c.along * cp - down * sp;
      c.x = this.x + fx * ahead + fz * c.side;
      c.z = this.z + fz * ahead - fx * c.side;
      c.y = this.y - down * cp - c.along * sp;
      c.yaw = this.yaw;
      c.pitch = this.pitch;
    }
  }

  /**
   * Lets the rows go one after the other, the rear one first. True once it is empty.
   * @param {number} late seconds since the first may go @param {number} speed the cars', m/s @param {CarrierUpdateContext['road']} [road] whose lanes they keep to
   */
  release(late, speed, road) {
    for (const c of this.cars) {
      if (c.state !== 'held' || late < c.row * CARRIER.stagger) continue;
      c.state = 'falling';
      c.vy = 0;
      c.t = 0;
      c.pitch = 0;
      // The front row lands a little faster, so that nobody lands in somebody's trunk.
      c.speed = speed * (1 + Math.sign(c.along) * 0.06);
      c.lane = null;
      if (!road || !this.pair.length) continue;
      const lefts = this.pair.map((lane) => {
        const q = road.sample(lane, this.dropS, this._pq) || this._pq;
        return { lane, left: (q.x - c.x) * q.tz - (q.z - c.z) * q.tx, s: this.dropS + (c.x - q.x) * q.tx + (c.z - q.z) * q.tz };
      }).sort((a, b) => b.left - a.left);
      const to = c.side < 0 ? lefts[lefts.length - 1] : lefts[0];
      c.lane = to.lane;
      c.s = to.s;
      c.off = -to.left;
      c.offTo = this.pair.length > 1 ? 0 : c.side;
    }
    return !this.loaded;
  }

  /** The cars in the air: down, and on along their lanes. @param {number} dt @param {CarrierEvent[]} events @param {CarrierUpdateContext['road']} [road] */
  stepFalling(dt, events, road) {
    for (const c of this.cars) {
      if (c.state !== 'falling') continue;
      c.t += dt;
      c.vy -= GRAVITY * dt;
      c.y += c.vy * dt;
      let floor = this.spot ? this.spot.y : 0;
      const at = c.lane && road ? walkForward(c.lane, c.s, c.speed * dt, road.next) : null;
      if (at && road) {
        c.lane = at.lane;
        c.s = at.s;
        const q = road.sample(at.lane, at.s, this._pq) || this._pq;
        const off = lerp(c.off, c.offTo, smoothstep(0, FALL_TIME, c.t));
        c.x = q.x + q.tz * off;
        c.z = q.z - q.tx * off;
        c.yaw = Math.atan2(q.tx, q.tz);
        floor = q.y;
      } else {
        c.x += Math.sin(c.yaw) * c.speed * dt;
        c.z += Math.cos(c.yaw) * c.speed * dt;
      }
      if (c.y > floor) continue;
      c.y = floor;
      c.state = 'down';
      const spot = this.spot;
      // An ahead drop faces the player, against its lane.
      const s = c.lane ? c.s : spot ? clamp(spot.s + (c.x - spot.x) * spot.tx + (c.z - spot.z) * spot.tz, 0, spot.lane?.length ?? Infinity) : undefined;
      events.push({ type: 'dropped', kind: c.kind, x: c.x, y: c.y + 0.3, z: c.z, yaw: c.yaw, speed: c.speed, lane: c.lane ?? spot?.lane, s });
    }
  }

  /**
   * Starts a delivery run: an ahead drop enters from beyond the fog and orbits beside the spot
   * until the player is within `lowerRange`; a running drop sweeps in from behind and beside the
   * player and lets the cars go over the lanes ahead, at the player's speed.
   * @param {DropSpot} spot
   * @param {{ x: number, y?: number, z: number, yaw?: number, vx?: number, vz?: number, speed?: number }} player
   * @param {number} fogFar
   * @param {string[]} load kinds of police cars, four at most
   * @param {{ mode?: 'ahead' | 'running', skyline?: SkylineLike, level?: number }} [opts]
   */
  order(spot, player, fogFar, load, opts = {}) {
    const tLen = Math.hypot(spot.tx, spot.tz) || 1;
    const tx = spot.tx / tLen;
    const tz = spot.tz / tLen;
    const mode = opts.mode === 'running' || spot.mode === 'running' ? 'running' : 'ahead';
    const sky = opts.skyline;
    this.mode = mode;
    this.spot = { ...spot, tx, tz, mode };
    this.level = clamp(Math.floor(opts.level ?? 3), 3, 5);
    this.age = 0;
    this.pair = [];
    this.holding = false;
    this.approaching = false;
    this.replanned = false;
    this.lowerTimer = 0;
    this.holdTimer = 0;
    this.outTimer = 0;
    this.pitch = 0;
    this.roll = 0;
    this.rotorAngle = 0;
    this.dropLane = spot.lane ?? null;
    this.dropS = spot.s ?? 0;
    this.state = 'inbound';

    if (mode === 'running') {
      const px = player?.x ?? spot.x - tx * spot.dist;
      const pz = player?.z ?? spot.z - tz * spot.dist;
      const py = player?.y ?? spot.y;
      const leftSky = sky ? sky.at(px + tz * RUNNING_SPAWN_SIDE, pz - tx * RUNNING_SPAWN_SIDE) : 0;
      const rightSky = sky ? sky.at(px - tz * RUNNING_SPAWN_SIDE, pz + tx * RUNNING_SPAWN_SIDE) : 0;
      this.sideSign = rightSky < leftSky ? -1 : 1;
      const backDist = clamp(fogFar * 0.4, RUNNING_SPAWN_MIN, RUNNING_SPAWN_MAX);
      this.x = px - tx * backDist + tz * RUNNING_SPAWN_SIDE * this.sideSign;
      this.z = pz - tz * backDist - tx * RUNNING_SPAWN_SIDE * this.sideSign;
      this.y = py + CARRIER.hover + RUNNING_SPAWN_HEIGHT_EXTRA;
      this.dirX = tx;
      this.dirZ = tz;
      this.yaw = Math.atan2(tx, tz);
      const pSpd = player?.speed ?? Math.hypot(player?.vx ?? 0, player?.vz ?? 0);
      this.speed = Math.min(CARRIER.runningMaxSpeed, Math.max(CARRIER.runningMinSpeed, pSpd + CARRIER.runningOvertakeBonus));
      this.vx = this.dirX * this.speed;
      this.vz = this.dirZ * this.speed;
    } else {
      const startDist = Math.max(SPAWN_MIN_DIST, fogFar + SPAWN_FOG_MARGIN - spot.dist);
      this.x = spot.x + tx * startDist;
      this.z = spot.z + tz * startDist;
      this.y = spot.y + CARRIER.hover + INITIAL_HEIGHT_EXTRA;
      this.dirX = -tx;
      this.dirZ = -tz;
      this.yaw = Math.atan2(this.dirX, this.dirZ);
      this.speed = INITIAL_SPEED;
      this.vx = this.dirX * this.speed;
      this.vz = this.dirZ * this.speed;
      const lx = tz;
      const lz = -tx;
      const leftSky = sky ? sky.at(spot.x + lx * CARRIER.loopRadius, spot.z + lz * CARRIER.loopRadius) : 0;
      const rightSky = sky ? sky.at(spot.x - lx * CARRIER.loopRadius, spot.z - lz * CARRIER.loopRadius) : 0;
      this.sideSign = rightSky < leftSky ? -1 : 1;
      this.loopCx = spot.x + lx * CARRIER.loopRadius * this.sideSign;
      this.loopCz = spot.z + lz * CARRIER.loopRadius * this.sideSign;
      this.loopDir = this.sideSign;
    }

    this.hang(load);
  }

  /**
   * Climbs away, straight on and then to whichever side has the lower skyline 150 m out.
   * @param {SkylineLike | undefined} skyline
   */
  enterOutbound(skyline) {
    const baseYaw = this.yaw;
    const lx = Math.sin(baseYaw + CARRIER.turnAway);
    const lz = Math.cos(baseYaw + CARRIER.turnAway);
    const rx = Math.sin(baseYaw - CARRIER.turnAway);
    const rz = Math.cos(baseYaw - CARRIER.turnAway);
    const leftSky = skyline ? skyline.at(this.x + lx * OUT_SKYLINE_PROBE, this.z + lz * OUT_SKYLINE_PROBE) : 0;
    const rightSky = skyline ? skyline.at(this.x + rx * OUT_SKYLINE_PROBE, this.z + rz * OUT_SKYLINE_PROBE) : 0;
    if (rightSky < leftSky) {
      this.outDirX = rx;
      this.outDirZ = rz;
    } else {
      this.outDirX = lx;
      this.outDirZ = lz;
    }
    this.outTimer = 0;
    this.state = 'outbound';
  }

  /**
   * Advances the carrier by `dt` seconds and returns any events raised on this step.
   * Substeps at up to 120 Hz so results stay consistent across frame rates.
   * @param {number} dt
   * @param {CarrierUpdateContext} ctx
   * @returns {CarrierEvent[]}
   */
  update(dt, ctx) {
    /** @type {CarrierEvent[]} */
    const events = [];
    if (this.state === 'gone' || !(dt > 0)) return events;

    const { player, fogFar, skyline, onRoute, replan } = ctx;
    let holdOutbound = false;
    if (this.mode === 'ahead' && this.state === 'inbound' && this.spot && onRoute && !onRoute(this.spot)) {
      let nextSpot = null;
      if (!this.replanned) {
        this.replanned = true;
        nextSpot = replan ? replan() : null;
      }
      if (nextSpot) {
        const tLen = Math.hypot(nextSpot.tx, nextSpot.tz) || 1;
        this.spot = { ...nextSpot, tx: nextSpot.tx / tLen, tz: nextSpot.tz / tLen };
        const lx = this.spot.tz;
        const lz = -this.spot.tx;
        this.loopCx = this.spot.x + lx * CARRIER.loopRadius * this.sideSign;
        this.loopCz = this.spot.z + lz * CARRIER.loopRadius * this.sideSign;
        this.holding = false;
        this.approaching = false;
      } else {
        events.push({ type: 'aborted' });
        this.enterOutbound(skyline);
        holdOutbound = true;
      }
    }

    const n = Math.max(1, Math.ceil(dt * SUBSTEP_HZ - BOUNDARY_EPS));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      if (this.stepSub(h, player, fogFar, skyline, events, holdOutbound, ctx)) break;
    }
    return events;
  }

  /**
   * Advances a running-drop carrier alongside and ahead of the player while following road bends.
   * @param {number} dt
   * @param {{ x: number, y?: number, z: number, yaw?: number, vx?: number, vz?: number, speed?: number }} player
   * @param {SkylineLike | undefined} skyline
   * @param {CarrierEvent[]} events
   * @param {CarrierUpdateContext} ctx
   * @returns {number} longitudinal acceleration for swing and pitch
   */
  stepRunning(dt, player, skyline, events, ctx) {
    const pSpd = player.speed ?? Math.hypot(player.vx ?? 0, player.vz ?? 0);
    const aheadWant = clamp(pSpd * CARRIER.runningAheadLead, CARRIER.runningAheadMin, CARRIER.runningAheadMax);
    const road = ctx.road;
    let tq = this._q;
    let targetLane = this.dropLane;
    let targetS = this.dropS;
    let hasRoad = false;

    if (road) {
      const pyaw = player.yaw ?? (pSpd > 1 ? Math.atan2(player.vx ?? 0, player.vz ?? 1) : this.yaw);
      const at = road.locate(player.x, player.z, pyaw, (player.y ?? 0) + 0.5, 12);
      if (at) {
        hasRoad = true;
        const ahead = walkForward(at.lane, at.s, aheadWant, road.next);
        if (ahead) {
          if (this.state === 'lowering' && this.dropLane) {
            const sibs = road.siblings(ahead.lane);
            targetLane = sibs.includes(this.dropLane) ? this.dropLane : besideLane(ahead.lane, road.siblings);
          } else {
            targetLane = besideLane(ahead.lane, road.siblings);
          }
          targetS = ahead.s;
          tq = road.sample(targetLane, targetS, this._q) || this._q;
          this.pair = targetLane === ahead.lane ? [targetLane] : [ahead.lane, targetLane];
          if (this.pair.length > 1) {
            // Two abreast: it flies over the line between the two lanes.
            const o = road.sample(ahead.lane, targetS, this._pq) || this._pq;
            tq.x = (tq.x + o.x) / 2;
            tq.z = (tq.z + o.z) / 2;
          }
        } else {
          hasRoad = false;
        }
      }
    }
    if (!hasRoad) {
      const pyaw = player.yaw ?? (pSpd > 1 ? Math.atan2(player.vx ?? 0, player.vz ?? 1) : Math.atan2(this.spot?.tx ?? 0, this.spot?.tz ?? 1));
      const ptx = Math.sin(pyaw);
      const ptz = Math.cos(pyaw);
      tq.tx = ptx;
      tq.tz = ptz;
      tq.x = player.x + ptx * aheadWant;
      tq.z = player.z + ptz * aheadWant;
      tq.y = player.y ?? (this.spot?.y ?? 0);
    }

    const tLen = Math.hypot(tq.tx, tq.tz) || 1;
    const tx = tq.tx / tLen;
    const tz = tq.tz / tLen;
    const lx = tz;
    const lz = -tx;
    const dx = tq.x - this.x;
    const dz = tq.z - this.z;
    const alongErr = dx * tx + dz * tz;
    const alongFromPlayer = (this.x - player.x) * tx + (this.z - player.z) * tz;
    const sideBlend = this.state === 'lowering' ? 1 : smoothstep(5, 35, alongFromPlayer);
    const targetLeft = this.sideSign * 18 * (1 - sideBlend);
    const curLeft = -dx * lx - dz * lz;
    const vLat = clamp((targetLeft - curLeft) * 1.6, -24, 24);
    const overtakeTop = Math.min(CARRIER.runningMaxSpeed, Math.max(CARRIER.runningMinSpeed, pSpd + CARRIER.runningOvertakeBonus));
    let baseSpeed;
    if (this.state === 'lowering') {
      baseSpeed = Math.max(MIN_FLIGHT_SPEED, pSpd + clamp(alongErr * 1.1, -12, 12));
    } else if (alongErr > 0) {
      baseSpeed = Math.min(overtakeTop, Math.sqrt(Math.max(pSpd, MIN_FLIGHT_SPEED) ** 2 + 2 * CARRIER.accel * alongErr));
    } else {
      baseSpeed = Math.max(MIN_FLIGHT_SPEED, pSpd + clamp(alongErr * 0.8, -18, 0));
    }

    let wvx = tx * baseSpeed + lx * vLat;
    let wvz = tz * baseSpeed + lz * vLat;
    const ws = Math.hypot(wvx, wvz);
    if (ws > CARRIER.runningMaxSpeed) {
      wvx *= CARRIER.runningMaxSpeed / ws;
      wvz *= CARRIER.runningMaxSpeed / ws;
    } else if (ws < MIN_FLIGHT_SPEED) {
      const s = MIN_FLIGHT_SPEED / Math.max(ws, 1e-4);
      wvx = ws > 1e-4 ? wvx * s : tx * MIN_FLIGHT_SPEED;
      wvz = ws > 1e-4 ? wvz * s : tz * MIN_FLIGHT_SPEED;
    }

    const prevSpeed = this.speed;
    let dvx = wvx - this.vx;
    let dvz = wvz - this.vz;
    const dv = Math.hypot(dvx, dvz);
    const maxDv = RUNNING_STEER_ACCEL * dt;
    if (dv > maxDv) {
      dvx *= maxDv / dv;
      dvz *= maxDv / dv;
    }
    this.vx += dvx;
    this.vz += dvz;
    let sp = Math.hypot(this.vx, this.vz);
    if (sp < MIN_FLIGHT_SPEED) {
      const k = MIN_FLIGHT_SPEED / Math.max(sp, 1e-4);
      this.vx = sp > 1e-4 ? this.vx * k : tx * MIN_FLIGHT_SPEED;
      this.vz = sp > 1e-4 ? this.vz * k : tz * MIN_FLIGHT_SPEED;
      sp = MIN_FLIGHT_SPEED;
    }
    this.speed = sp;
    this.dirX = this.vx / sp;
    this.dirZ = this.vz / sp;
    this.yaw = Math.atan2(this.dirX, this.dirZ);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const alongAccel = clamp((this.speed - prevSpeed) / dt, -CARRIER.accel, CARRIER.accel);

    const hoverY = tq.y + CARRIER.hover;
    if (this.state === 'lowering') {
      this.y = tq.y + lerp(this.lowerFrom, this.low, smoothstep(0, CARRIER.runningLowerTime, this.lowerTimer));
    } else if (skyline && this.state === 'inbound') {
      const aheadX = this.x + this.dirX * this.speed * LOOKAHEAD_TIME;
      const aheadZ = this.z + this.dirZ * this.speed * LOOKAHEAD_TIME;
      const floor = Math.max(skyline.at(this.x, this.z), skyline.at(aheadX, aheadZ)) + CARRIER.clear;
      const wantY = Math.max(hoverY, floor);
      const easedY = damp(this.y, wantY, VERTICAL_DAMP_RATE, dt);
      this.y = approach(this.y, easedY, VERTICAL_MAX_SPEED * dt);
      if (this.y < floor && alongErr > 25) this.y = floor;
    } else {
      const easedY = damp(this.y, hoverY, VERTICAL_DAMP_RATE, dt);
      this.y = approach(this.y, easedY, VERTICAL_MAX_SPEED * dt);
    }

    this.dropLane = targetLane;
    this.dropS = targetS;
    this.spot = {
      x: tq.x,
      y: tq.y,
      z: tq.z,
      yaw: Math.atan2(tx, tz),
      lane: targetLane,
      s: targetS,
      dist: aheadWant,
      tx,
      tz,
      mode: 'running',
    };

    if (this.state === 'inbound') {
      this.age += dt;
      const settled = Math.abs(alongErr) <= 14
        && Math.abs(this.speed - pSpd) <= 10
        && alongFromPlayer >= CARRIER.runningAheadMin - 15;
      if (settled) {
        const free = ctx.runningClear
          ? (!road || hasRoad) && this.pair.every((l) => ctx.runningClear?.(l, targetS, pSpd, CARRIER.runningClearLook))
          : (!skyline || skyline.at(tq.x, tq.z) <= tq.y + MAX_SKYLINE_ABOVE_ROAD) && (!road || hasRoad);
        if (free) {
          this.state = 'lowering';
          this.lowerTimer = 0;
          this.lowerFrom = this.y - tq.y;
          this.holdTimer = 0;
        } else {
          this.holdTimer += dt;
        }
      }
      if (this.state === 'inbound' && (this.holdTimer >= CARRIER.runningHoldFor || this.age >= CARRIER.runningPatience)) {
        events.push({ type: 'aborted' });
        this.enterOutbound(skyline);
      }
    } else if (this.state === 'lowering') {
      this.lowerTimer += dt;
      if (Math.hypot(this.x - tq.x, this.z - tq.z) > CARRIER.runningLost) {
        events.push({ type: 'aborted' });
        this.enterOutbound(skyline);
      } else if (this.lowerTimer >= CARRIER.runningLowerTime
        && this.release(this.lowerTimer - CARRIER.runningLowerTime, Math.max(0, pSpd * CARRIER.runningSpeedFactor), hasRoad ? road : undefined)) {
        this.enterOutbound(skyline);
      }
    }
    return alongAccel;
  }

  /**
   * Executes one fixed-size flight integration substep. Returns true once the carrier is gone.
   * @param {number} dt
   * @param {{ x: number, y?: number, z: number, yaw?: number, vx?: number, vz?: number, speed?: number }} player
   * @param {number} fogFar
   * @param {SkylineLike | undefined} skyline
   * @param {CarrierEvent[]} events
   * @param {boolean} holdOutbound
   * @param {CarrierUpdateContext} ctx
   * @returns {boolean}
   */
  stepSub(dt, player, fogFar, skyline, events, holdOutbound, ctx) {
    let alongAccel = 0;
    if (this.state === 'fall') {
      this.vy = Math.max(-CARRIER.fallMax, this.vy - CARRIER.fallPull * dt);
      this.vx *= Math.exp(-dt * 0.4);
      this.vz *= Math.exp(-dt * 0.4);
      this.yaw = wrapAngle(this.yaw + CARRIER.fallTurn * dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      const lean = Math.min(1, dt * 1.6);
      this.pitch += (0.4 - this.pitch) * lean;
      this.roll += (0.35 - this.roll) * lean;
      this.placeHeld();
      this.stepFalling(dt, events, ctx.road);
      this.rotorAngle = (this.rotorAngle + dt * TAU * ROTOR_TURNS_PER_SEC * 0.6) % TAU;
      const floor = ctx.floorAt?.(this.x, this.z, this.y) ?? 0;
      if (this.y <= floor + 2) {
        this.y = floor + 1;
        this.downed = true;
      }
      return this.downed;
    }
    if (holdOutbound) {
      this.placeHeld();
      this.pitch = 0;
      this.roll = 0;
      this.rotorAngle = (this.rotorAngle + dt * TAU * ROTOR_TURNS_PER_SEC) % TAU;
      return false;
    }

    if (this.mode === 'running' && (this.state === 'inbound' || this.state === 'lowering')) {
      alongAccel = this.stepRunning(dt, player, skyline, events, ctx);
    } else if (this.state === 'inbound' && this.spot) {
      const spot = this.spot;
      const entryX = spot.x + spot.tx * APPROACH_ENTRY_DIST;
      const entryZ = spot.z + spot.tz * APPROACH_ENTRY_DIST;
      const nearPlayer = Math.hypot(player.x - spot.x, player.z - spot.z) <= lowerRange(player.speed);

      if (!this.holding && !this.approaching) {
        const dx = (nearPlayer ? entryX : spot.x) - this.x;
        const dz = (nearPlayer ? entryZ : spot.z) - this.z;
        const rem = Math.hypot(dx, dz);
        if (rem > 1e-6) {
          this.dirX = dx / rem;
          this.dirZ = dz / rem;
          this.yaw = Math.atan2(this.dirX, this.dirZ);
        }
        const floorSpd = nearPlayer ? CARRIER.approachSpeed : CARRIER.loopSpeed;
        const targetDist = nearPlayer ? rem : Math.max(0, rem - CARRIER.loopRadius);
        const prevSpeed = this.speed;
        const wantSpeed = Math.max(floorSpd, Math.min(CARRIER.maxSpeed, Math.sqrt(floorSpd * floorSpd + 2 * CARRIER.accel * targetDist)));
        this.speed = approach(prevSpeed, wantSpeed, CARRIER.accel * dt);
        alongAccel = (this.speed - prevSpeed) / dt;
        this.vx = this.dirX * this.speed;
        this.vz = this.dirZ * this.speed;
        const stepDist = Math.min(rem, (prevSpeed + this.speed) * 0.5 * dt);
        this.x += this.dirX * stepDist;
        this.z += this.dirZ * stepDist;

        const newRem = Math.hypot((nearPlayer ? entryX : spot.x) - this.x, (nearPlayer ? entryZ : spot.z) - this.z);
        if (nearPlayer && newRem <= APPROACH_ENTER_RADIUS) {
          this.state = 'lowering';
          this.lowerTimer = 0;
          this.lowerFrom = this.y - spot.y;
          this.lowerStartX = this.x;
          this.lowerStartZ = this.z;
          this.speed = CARRIER.approachSpeed;
          this.dirX = -spot.tx;
          this.dirZ = -spot.tz;
          this.yaw = Math.atan2(this.dirX, this.dirZ);
          this.vx = this.dirX * this.speed;
          this.vz = this.dirZ * this.speed;
        } else if (!nearPlayer && Math.hypot(spot.x - this.x, spot.z - this.z) <= CARRIER.loopRadius + 2) {
          this.holding = true;
          this.holdTimer = 0;
        }
      } else if (this.holding) {
        this.holdTimer += dt;
        const rx = this.x - this.loopCx;
        const rz = this.z - this.loopCz;
        const r = Math.hypot(rx, rz) || 1;
        const ux = rx / r;
        const uz = rz / r;
        const tx = -uz * this.loopDir;
        const tz = ux * this.loopDir;
        const vr = clamp((CARRIER.loopRadius - r) * 1.2, -12, 12);
        let wvx = tx * CARRIER.loopSpeed + ux * vr;
        let wvz = tz * CARRIER.loopSpeed + uz * vr;
        const ws = Math.hypot(wvx, wvz) || 1;
        wvx *= CARRIER.loopSpeed / ws;
        wvz *= CARRIER.loopSpeed / ws;
        const prevSpeed = this.speed;
        let dvx = wvx - this.vx;
        let dvz = wvz - this.vz;
        const dv = Math.hypot(dvx, dvz);
        const maxDv = CARRIER.accel * dt;
        if (dv > maxDv) {
          dvx *= maxDv / dv;
          dvz *= maxDv / dv;
        }
        this.vx += dvx;
        this.vz += dvz;
        const sp = Math.hypot(this.vx, this.vz);
        if (sp < CARRIER.approachSpeed) {
          const k = CARRIER.approachSpeed / Math.max(sp, 1e-4);
          this.vx *= k;
          this.vz *= k;
        }
        this.speed = Math.hypot(this.vx, this.vz);
        this.dirX = this.vx / Math.max(this.speed, 1e-4);
        this.dirZ = this.vz / Math.max(this.speed, 1e-4);
        this.yaw = Math.atan2(this.dirX, this.dirZ);
        this.x += this.vx * dt;
        this.z += this.vz * dt;
        alongAccel = (this.speed - prevSpeed) / dt;

        if (nearPlayer) {
          this.holding = false;
          this.approaching = true;
        } else if (this.holdTimer >= CARRIER.holdFor) {
          events.push({ type: 'aborted' });
          this.enterOutbound(skyline);
        }
      } else if (this.approaching) {
        const dx = entryX - this.x;
        const dz = entryZ - this.z;
        const rem = Math.hypot(dx, dz);
        if (rem > 1e-6) {
          this.dirX = dx / rem;
          this.dirZ = dz / rem;
          this.yaw = Math.atan2(this.dirX, this.dirZ);
        }
        const prevSpeed = this.speed;
        const wantSpeed = Math.max(CARRIER.approachSpeed, Math.min(CARRIER.loopSpeed, Math.sqrt(CARRIER.approachSpeed ** 2 + 2 * CARRIER.accel * rem)));
        this.speed = approach(prevSpeed, wantSpeed, CARRIER.accel * dt);
        this.vx = this.dirX * this.speed;
        this.vz = this.dirZ * this.speed;
        const stepDist = Math.min(rem, (prevSpeed + this.speed) * 0.5 * dt);
        this.x += this.dirX * stepDist;
        this.z += this.dirZ * stepDist;
        alongAccel = (this.speed - prevSpeed) / dt;
        if (Math.hypot(entryX - this.x, entryZ - this.z) <= APPROACH_ENTER_RADIUS) {
          this.approaching = false;
          this.state = 'lowering';
          this.lowerTimer = 0;
          this.lowerFrom = this.y - spot.y;
          this.lowerStartX = this.x;
          this.lowerStartZ = this.z;
          this.speed = CARRIER.approachSpeed;
          this.dirX = -spot.tx;
          this.dirZ = -spot.tz;
          this.yaw = Math.atan2(this.dirX, this.dirZ);
          this.vx = this.dirX * this.speed;
          this.vz = this.dirZ * this.speed;
        }
      }

      const newRem = Math.hypot(spot.x - this.x, spot.z - this.z);
      const hoverY = spot.y + CARRIER.hover;
      if (newRem > CLEAR_EXEMPT_RANGE && skyline) {
        const aheadX = this.x + this.dirX * this.speed * LOOKAHEAD_TIME;
        const aheadZ = this.z + this.dirZ * this.speed * LOOKAHEAD_TIME;
        const floor = Math.max(skyline.at(this.x, this.z), skyline.at(aheadX, aheadZ)) + CARRIER.clear;
        const wantY = Math.max(hoverY, floor);
        const easedY = damp(this.y, wantY, VERTICAL_DAMP_RATE, dt);
        this.y = approach(this.y, easedY, VERTICAL_MAX_SPEED * dt);
        if (this.y < floor) this.y = floor;
      } else {
        const easedY = damp(this.y, hoverY, VERTICAL_DAMP_RATE, dt);
        this.y = approach(this.y, easedY, VERTICAL_MAX_SPEED * dt);
      }
    } else if (this.state === 'lowering' && this.spot) {
      const spot = this.spot;
      this.lowerTimer += dt;
      // On past the point where it lets go, at the same pace.
      const uPos = this.lowerTimer / CARRIER.lowerTime;
      this.y = spot.y + lerp(this.lowerFrom, this.low, smoothstep(0, CARRIER.lowerTime, this.lowerTimer));
      const nx = lerp(this.lowerStartX, spot.x + spot.tx * THROW, uPos);
      const nz = lerp(this.lowerStartZ, spot.z + spot.tz * THROW, uPos);
      this.vx = (nx - this.x) / Math.max(dt, 1e-6);
      this.vz = (nz - this.z) / Math.max(dt, 1e-6);
      this.x = nx;
      this.z = nz;
      const sp = Math.hypot(this.vx, this.vz);
      this.speed = Math.max(CARRIER.approachSpeed, sp);
      this.dirX = -spot.tx;
      this.dirZ = -spot.tz;
      this.yaw = Math.atan2(this.dirX, this.dirZ);
      if (this.lowerTimer >= CARRIER.lowerTime && this.release(this.lowerTimer - CARRIER.lowerTime, CARRIER.approachSpeed)) this.enterOutbound(skyline);
    } else if (this.state === 'outbound') {
      this.outTimer += dt;
      const turn = wrapAngle(Math.atan2(this.outDirX, this.outDirZ) - this.yaw);
      this.yaw = wrapAngle(this.yaw + clamp(turn, -AWAY_TURN * dt, AWAY_TURN * dt));
      this.dirX = Math.sin(this.yaw);
      this.dirZ = Math.cos(this.yaw);
      const prevSpeed = this.speed;
      this.speed = approach(prevSpeed, CARRIER.maxSpeed, CARRIER.accel * dt);
      this.vx = this.dirX * this.speed;
      this.vz = this.dirZ * this.speed;
      alongAccel = (this.speed - prevSpeed) / dt;
      const stepDist = (prevSpeed + this.speed) * 0.5 * dt;
      this.x += this.dirX * stepDist;
      this.z += this.dirZ * stepDist;
      this.y += CARRIER.climb * dt;
      const far = player ? Math.hypot(this.x - player.x, this.z - player.z) : 0;
      if (far > fogFar + OUT_FOG_MARGIN || this.outTimer >= CARRIER.outFor) {
        this.state = 'gone';
      }
    }

    this.stepFalling(dt, events, ctx.road);
    this.pitch = clamp(alongAccel * PITCH_PER_ACCEL, -PITCH_LIMIT, PITCH_LIMIT);
    this.roll = 0;
    this.placeHeld();
    this.rotorAngle = (this.rotorAngle + dt * TAU * ROTOR_TURNS_PER_SEC) % TAU;
    return this.state === 'gone';
  }
}

/**
 * Decides when to attempt the next air drop during an active pursuit.
 */
export class DropSchedule {
  constructor() {
    this.timer = 0;
    /** @type {number | null} */
    this.wait = CARRIER.first;
    /** The transport on its way has given up; cleared by the first car that still lands. */
    this.missed = false;
  }

  /**
   * Advances the schedule when eligible and returns true when a drop should be tried.
   * @param {number} dt
   * @param {DropScheduleContext} ctx
   * @returns {boolean}
   */
  update(dt, ctx) {
    if (ctx.busy) {
      this.timer = 0;
      this.wait = this.missed ? CARRIER.again : null;
      return false;
    }
    if (!ctx.chasing || ctx.heat < 3 || ctx.resupply || ctx.rally) return false;
    if (dt > 0) this.timer += dt;
    const h = Math.min(10, Math.floor(ctx.heat));
    const need = this.wait !== null ? this.wait : CARRIER.every[h];
    if (this.timer >= need) {
      this.timer = 0;
      this.wait = null;
      this.missed = false;
      return true;
    }
    return false;
  }

  /** Requests another attempt after the retry delay. */
  failed() {
    this.timer = 0;
    this.wait = CARRIER.retry;
  }

  /** Resets the schedule for the next pursuit. */
  reset() {
    this.missed = false;
    this.timer = 0;
    this.wait = CARRIER.first;
  }
}
