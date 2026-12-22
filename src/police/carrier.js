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
  every: /** @type {Record<number, number>} */ ({ 3: 60, 4: 45, 5: 30 }),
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

/**
 * @typedef {{ length: number, closed?: boolean }} CarrierLane
 * @typedef {{ x: number, y: number, z: number, tx: number, tz: number }} LaneSample
 * @typedef {{ x: number, y: number, z: number, yaw: number, lane: any, s: number, dist: number, tx: number, tz: number }} DropSpot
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
 * }} PlanDropContext
 * @typedef {'gone' | 'inbound' | 'lowering' | 'outbound'} CarrierState
 * @typedef {{ x: number, y: number, z: number, yaw: number, pitch: number, attached: boolean }} SlungCar
 * @typedef {{ type: 'dropped', kind: any, x: number, y: number, z: number, yaw: number }
 *   | { type: 'aborted', kind: any }} CarrierEvent
 * @typedef {{
 *   player: { x: number, z: number, speed?: number },
 *   fogFar: number,
 *   skyline: SkylineLike,
 *   onRoute?: (spot: DropSpot) => boolean,
 *   replan?: () => DropSpot | null,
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
function walkForward(lane, s, dist, next) {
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
  }

  /**
   * Starts an inbound delivery run from beyond the fog ahead of `spot`.
   * @param {DropSpot} spot
   * @param {{ x: number, z: number }} _player
   * @param {number} fogFar
   * @param {any} kindId
   */
  order(spot, _player, fogFar, kindId) {
    const tLen = Math.hypot(spot.tx, spot.tz) || 1;
    const tx = spot.tx / tLen;
    const tz = spot.tz / tLen;
    const startDist = Math.max(SPAWN_MIN_DIST, fogFar + SPAWN_FOG_MARGIN - spot.dist);
    this.spot = { ...spot, tx, tz };
    this.kind = kindId;
    this.x = spot.x + tx * startDist;
    this.z = spot.z + tz * startDist;
    this.y = spot.y + CARRIER.hover + INITIAL_HEIGHT_EXTRA;
    this.dirX = -tx;
    this.dirZ = -tz;
    this.yaw = Math.atan2(this.dirX, this.dirZ);
    this.speed = INITIAL_SPEED;
    this.pitch = 0;
    this.roll = 0;
    this.rotorAngle = 0;
    this.rope = CARRIER.hang;
    this.state = 'inbound';
    this.holdTimer = 0;
    this.replanned = false;
    this.lowerTimer = 0;
    this.outTimer = 0;
    this.swingAngle = 0;
    this.swingVel = 0;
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
    if (this.state === 'inbound' && this.spot && onRoute && !onRoute(this.spot)) {
      let nextSpot = null;
      if (!this.replanned) {
        this.replanned = true;
        nextSpot = replan ? replan() : null;
      }
      if (nextSpot) {
        const tLen = Math.hypot(nextSpot.tx, nextSpot.tz) || 1;
        this.spot = { ...nextSpot, tx: nextSpot.tx / tLen, tz: nextSpot.tz / tLen };
      } else {
        events.push({ type: 'aborted', kind: this.kind });
        this.enterOutbound(skyline);
        holdOutbound = true;
      }
    }

    const n = Math.max(1, Math.ceil(dt * SUBSTEP_HZ - BOUNDARY_EPS));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      if (this.stepSub(h, player, fogFar, skyline, events, holdOutbound)) break;
    }
    return events;
  }

  /**
   * Executes one fixed-size flight integration substep. Returns true once the carrier is gone.
   * @param {number} dt
   * @param {{ x: number, z: number, speed?: number }} player
   * @param {number} fogFar
   * @param {SkylineLike | undefined} skyline
   * @param {CarrierEvent[]} events
   * @param {boolean} holdOutbound
   * @returns {boolean}
   */
  stepSub(dt, player, fogFar, skyline, events, holdOutbound) {
    let alongAccel = 0;
    if (holdOutbound) {
      this.stepSwing(dt, 0);
      this.pitch = 0;
      this.roll = 0;
      this.rotorAngle = (this.rotorAngle + dt * TAU * ROTOR_TURNS_PER_SEC) % TAU;
      return false;
    }

    if (this.state === 'inbound' && this.spot) {
      const spot = this.spot;
      const dx = spot.x - this.x;
      const dz = spot.z - this.z;
      const rem = Math.hypot(dx, dz);
      if (rem > 1e-6) {
        this.dirX = dx / rem;
        this.dirZ = dz / rem;
        this.yaw = Math.atan2(this.dirX, this.dirZ);
      }

      const prevSpeed = this.speed;
      const wantSpeed = Math.min(CARRIER.maxSpeed, Math.sqrt(2 * CARRIER.accel * rem));
      this.speed = approach(prevSpeed, wantSpeed, CARRIER.accel * dt);
      alongAccel = (this.speed - prevSpeed) / dt;
      const stepDist = Math.min(rem, (prevSpeed + this.speed) * 0.5 * dt);
      this.x += this.dirX * stepDist;
      this.z += this.dirZ * stepDist;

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

      if (newRem < ARRIVE_DIST && this.speed < ARRIVE_SPEED) {
        this.x = spot.x;
        this.z = spot.z;
        this.speed = 0;
        this.holdTimer += dt;
        if (Math.hypot(player.x - spot.x, player.z - spot.z) <= lowerRange(player.speed)) {
          this.state = 'lowering';
          this.lowerTimer = 0;
        } else if (this.holdTimer >= CARRIER.holdFor) {
          events.push({ type: 'aborted', kind: this.kind });
          this.enterOutbound(skyline);
        }
      }
    } else if (this.state === 'lowering' && this.spot) {
      const spot = this.spot;
      this.x = spot.x;
      this.z = spot.z;
      this.speed = 0;
      const easedY = damp(this.y, spot.y + CARRIER.hover, VERTICAL_DAMP_RATE, dt);
      this.y = approach(this.y, easedY, VERTICAL_MAX_SPEED * dt);
      this.lowerTimer += dt;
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
        });
        this.enterOutbound(skyline);
      }
    } else if (this.state === 'outbound') {
      this.outTimer += dt;
      const prevSpeed = this.speed;
      this.speed = approach(prevSpeed, CARRIER.maxSpeed, CARRIER.accel * dt);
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
