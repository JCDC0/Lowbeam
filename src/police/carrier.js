/**
 * Helicopter car drop logic. Pure, no three.js, no DOM: plans a clear road spot ahead of the
 * player, flies a carrier straight in to lower a slung police car onto the spot and climb away,
 * and schedules when drops should be tried during a pursuit.
 *
 * Frame matches heli.js and the cars: north is -Z, east is +X, yaw 0 faces +Z, forward is
 * (sin yaw, cos yaw), left is (cos yaw, -sin yaw). Pitch is positive nose down.
 */

import { TAU, approach, clamp, damp, lerp, smoothstep, wrapAngle } from '../core/mathx.js';

/** Tuned flight, planning, pendulum and scheduling constants for the carrier. */
export const CARRIER = {
  maxSpeed: 70,
  accel: 14,
  hover: 26,
  clear: 12,
  hang: 8,
  touch: 0.5,
  lowerTime: 2.5,
  releaseLead: 3.5,
  seenMin: 160,
  seenMax: 420,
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
  swingMax: 0.35,
  swingDamp: 0.6,
  first: 15,
  retry: 3,
  every: /** @type {Record<number, number>} */ ({ 3: 60, 4: 45, 5: 24 }),
  loopRadius: 45,
  loopSpeed: 24,
  approachSpeed: 12,
  runningMinSpeed: 22,
  runningOvertakeBonus: 30,
  runningMaxSpeed: 105,
  runningAheadLead: 1.8,
  runningAheadMin: 60,
  runningAheadMax: 95,
  runningLowerTime: 1.6,
  runningSpeedFactor: 0.92,
  runningHoldFor: 8,
  runningMinRadius: 90,
  runningCarClear: 14,
  runningClearLook: 1.5,
};

const MAX_SKYLINE_ABOVE_ROAD = 15;
const SAMPLE_HALF_SPAN = 12;
const MAX_GRADE = 0.06;
const MAX_TURN_RAD = (5 * Math.PI) / 180;
const CLEAR_EXEMPT_RANGE = 40;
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
const SWING_LOWER_DAMP = 3;
const PITCH_PER_ACCEL = 0.02;
const PITCH_LIMIT = 0.25;
const ROTOR_TURNS_PER_SEC = 3.5;
const MAX_WALK_HOPS = 256;
const SUBSTEP_HZ = 120;
const BOUNDARY_EPS = 1e-9;

const APPROACH_ENTRY_DIST = CARRIER.approachSpeed * CARRIER.lowerTime;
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
 * @typedef {'gone' | 'inbound' | 'lowering' | 'outbound'} CarrierState
 * @typedef {{ x: number, y: number, z: number, yaw: number, pitch: number, attached: boolean }} SlungCar
 * @typedef {{ type: 'dropped', kind: any, x: number, y: number, z: number, yaw: number, speed: number, lane?: any, s?: number }
 *   | { type: 'aborted', kind: any }} CarrierEvent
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
 * Pure flight state machine for a heavy carrier helicopter delivering a slung police car. It hovers over
 * the spot with the car hanging until the player is within `lowerRange`, so the drop is seen, and gives up
 * after `CARRIER.holdFor` seconds. The hook sits at `(this.x, this.y, this.z)`.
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
    /** @type {CarrierState} */
    this.state = 'gone';
    this.rope = CARRIER.hang;
    /** @type {SlungCar} */
    this.car = { x: 0, y: -CARRIER.hang, z: 0, yaw: 0, pitch: 0, attached: false };
    /** @type {DropSpot | null} */
    this.spot = null;
    /** @type {any} */
    this.kind = null;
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
    this.swingAngle = 0;
    this.swingVel = 0;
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

  /**
   * Starts a delivery run: an ahead drop enters from beyond the fog and orbits beside the spot
   * until the player is within `lowerRange`; a running drop sweeps in from behind and beside the
   * player to release a moving car onto the adjacent lane ahead.
   * @param {DropSpot} spot
   * @param {{ x: number, y?: number, z: number, yaw?: number, vx?: number, vz?: number, speed?: number }} player
   * @param {number} fogFar
   * @param {any} kindId
   * @param {{ mode?: 'ahead' | 'running', skyline?: SkylineLike }} [opts]
   */
  order(spot, player, fogFar, kindId, opts = {}) {
    const tLen = Math.hypot(spot.tx, spot.tz) || 1;
    const tx = spot.tx / tLen;
    const tz = spot.tz / tLen;
    const mode = opts.mode === 'running' || spot.mode === 'running' ? 'running' : 'ahead';
    const sky = opts.skyline;
    this.mode = mode;
    this.spot = { ...spot, tx, tz, mode };
    this.kind = kindId;
    this.holding = false;
    this.approaching = false;
    this.replanned = false;
    this.lowerTimer = 0;
    this.holdTimer = 0;
    this.outTimer = 0;
    this.swingAngle = 0;
    this.swingVel = 0;
    this.pitch = 0;
    this.roll = 0;
    this.rotorAngle = 0;
    this.rope = CARRIER.hang;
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

    this.car = {
      x: this.x,
      y: this.y - this.rope,
      z: this.z,
      yaw: this.yaw,
      pitch: 0,
      attached: true,
    };
  }

  /**
   * Switches into outbound climb, turning toward whichever side has lower skyline 150 m out.
   * @param {SkylineLike | undefined} skyline
   */
  enterOutbound(skyline) {
    const spot = this.spot;
    const tx = spot ? spot.tx : -this.dirX;
    const tz = spot ? spot.tz : -this.dirZ;
    const baseYaw = Math.atan2(tx, tz);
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
    this.dirX = this.outDirX;
    this.dirZ = this.outDirZ;
    this.yaw = Math.atan2(this.dirX, this.dirZ);
    this.outTimer = 0;
    this.state = 'outbound';
  }

  /**
   * Integrates pendulum swing along the flight direction and updates the attached car pose.
   * @param {number} dt
   * @param {number} alongAccel
   */
  stepSwing(dt, alongAccel) {
    const rope = Math.max(0.1, this.rope);
    const angAcc = -(GRAVITY / rope) * this.swingAngle - alongAccel / rope - CARRIER.swingDamp * this.swingVel;
    this.swingVel += angAcc * dt;
    this.swingAngle += this.swingVel * dt;
    if (this.swingAngle > CARRIER.swingMax) {
      this.swingAngle = CARRIER.swingMax;
      if (this.swingVel > 0) this.swingVel = 0;
    } else if (this.swingAngle < -CARRIER.swingMax) {
      this.swingAngle = -CARRIER.swingMax;
      if (this.swingVel < 0) this.swingVel = 0;
    }
    if (this.state === 'lowering') {
      const k = Math.exp(-SWING_LOWER_DAMP * dt);
      this.swingAngle *= k;
      this.swingVel *= k;
    }
    if (this.car.attached) {
      const horiz = Math.sin(this.swingAngle) * this.rope;
      this.car.x = this.x + this.dirX * horiz;
      this.car.z = this.z + this.dirZ * horiz;
      this.car.y = this.y - Math.cos(this.swingAngle) * this.rope;
      this.car.yaw = this.yaw;
      this.car.pitch = this.swingAngle;
    }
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
        events.push({ type: 'aborted', kind: this.kind });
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
    if (skyline && this.state === 'inbound') {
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
      const settled = Math.abs(alongErr) <= 14
        && Math.abs(this.speed - pSpd) <= 10
        && alongFromPlayer >= CARRIER.runningAheadMin - 15;
      if (settled) {
        const free = ctx.runningClear
          ? (!road || hasRoad) && ctx.runningClear(targetLane, targetS, pSpd, CARRIER.runningClearLook)
          : (!skyline || skyline.at(tq.x, tq.z) <= tq.y + MAX_SKYLINE_ABOVE_ROAD) && (!road || hasRoad);
        if (free) {
          this.state = 'lowering';
          this.lowerTimer = 0;
          this.holdTimer = 0;
        } else {
          this.holdTimer += dt;
          if (this.holdTimer >= CARRIER.runningHoldFor) {
            events.push({ type: 'aborted', kind: this.kind });
            this.enterOutbound(skyline);
          }
        }
      }
    } else if (this.state === 'lowering') {
      this.lowerTimer += dt;
      const u = smoothstep(0, CARRIER.runningLowerTime, this.lowerTimer);
      this.rope = lerp(CARRIER.hang, CARRIER.hover - CARRIER.touch, u);
      if (this.lowerTimer >= CARRIER.runningLowerTime) {
        const dropY = tq.y + CARRIER.touch;
        const dropYaw = Math.atan2(tx, tz);
        const dropSpeed = Math.max(0, pSpd * CARRIER.runningSpeedFactor);
        this.car.attached = false;
        this.car.x = this.x;
        this.car.y = dropY;
        this.car.z = this.z;
        this.car.yaw = dropYaw;
        this.car.pitch = 0;
        events.push({
          type: 'dropped',
          kind: this.kind,
          x: this.x,
          y: dropY,
          z: this.z,
          yaw: dropYaw,
          speed: dropSpeed,
          lane: targetLane,
          s: targetS,
        });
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
    if (holdOutbound) {
      this.stepSwing(dt, 0);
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
          events.push({ type: 'aborted', kind: this.kind });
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
      const easedY = damp(this.y, spot.y + CARRIER.hover, VERTICAL_DAMP_RATE, dt);
      this.y = approach(this.y, easedY, VERTICAL_MAX_SPEED * dt);
      this.lowerTimer += dt;
      const uPos = clamp(this.lowerTimer / CARRIER.lowerTime, 0, 1);
      const nx = lerp(this.lowerStartX, spot.x, uPos);
      const nz = lerp(this.lowerStartZ, spot.z, uPos);
      this.vx = (nx - this.x) / Math.max(dt, 1e-6);
      this.vz = (nz - this.z) / Math.max(dt, 1e-6);
      this.x = nx;
      this.z = nz;
      const sp = Math.hypot(this.vx, this.vz);
      this.speed = Math.max(CARRIER.approachSpeed, sp);
      this.dirX = -spot.tx;
      this.dirZ = -spot.tz;
      this.yaw = Math.atan2(this.dirX, this.dirZ);
      const u = smoothstep(0, CARRIER.lowerTime, this.lowerTimer);
      this.rope = lerp(CARRIER.hang, CARRIER.hover - CARRIER.touch, u);
      if (this.lowerTimer >= CARRIER.lowerTime) {
        const dropY = spot.y + CARRIER.touch;
        this.car.attached = false;
        this.car.x = spot.x;
        this.car.y = dropY;
        this.car.z = spot.z;
        this.car.yaw = spot.yaw;
        this.car.pitch = 0;
        events.push({
          type: 'dropped',
          kind: this.kind,
          x: spot.x,
          y: dropY,
          z: spot.z,
          yaw: spot.yaw,
          speed: 0,
        });
        this.enterOutbound(skyline);
      }
    } else if (this.state === 'outbound') {
      this.outTimer += dt;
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

    this.stepSwing(dt, alongAccel);
    this.pitch = clamp(alongAccel * PITCH_PER_ACCEL, -PITCH_LIMIT, PITCH_LIMIT);
    this.roll = 0;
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
      this.wait = null;
      return false;
    }
    if (!ctx.chasing || ctx.heat < 3 || ctx.resupply || ctx.rally) return false;
    if (dt > 0) this.timer += dt;
    const h = Math.min(5, Math.floor(ctx.heat));
    const need = this.wait !== null ? this.wait : CARRIER.every[h];
    if (this.timer >= need) {
      this.timer = 0;
      this.wait = null;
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
    this.timer = 0;
    this.wait = CARRIER.first;
  }
}
