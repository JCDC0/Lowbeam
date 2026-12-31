/**
 * Vehicle dynamics. Pure: no three.js, no DOM. Stepped at a fixed 120 Hz.
 *
 * Conventions:
 *  - yaw 0 faces +Z. forward = (sin yaw, cos yaw). left = (cos yaw, -sin yaw).
 *    A positive yaw rate turns the car to its left.
 *  - Steering angle `steer` is positive when the front wheels point left.
 *  - Input steer is positive for RIGHT (the D key), so it is negated here.
 *
 * Model: a bicycle model with load transfer and a light magic-formula tire, plus a
 * separate vertical model that lets the car leave the ground over crests.
 *
 * Drivetrain: `gear` is -1 (R), 0 (N) or 1 to the number of forward gears. The engine
 * is tied to the driven wheels through the gearbox, and the wheels may turn faster than
 * the road passes under them: `slip` (m/s) is that extra surface speed. Engine rpm comes
 * from the wheel speed, so a spinning car revs to the limiter, and a car that is yawing
 * or sliding sideways does not drag its rpm around with its heading. Heat, over-rev and
 * the money shift live in `thermal.js`.
 */

import { surface, slipFactor, wetFactor } from './surfaces.js';
import { clamp, approach, lerp } from '../core/mathx.js';
import { BURN_OUT, healthScale, stepEngineHealth, thermalDerate, TEMP_START, EXH_START } from './thermal.js';
import { createFx, stepExhaust } from './exhaust.js';
import { stepNitrous } from './nitrous.js';
import { BUMPS, createRide, rockRide, roughness, stepRide } from './ride.js';
import { freshDamage, stepTires } from './damage.js';

export const G = 9.81;
export const DT = 1 / 120;
const RPM = 60 / (2 * Math.PI);

/** Seconds the clutch is open on a manual shift. */
const CLUTCH_TIME = 0.1;
/** Extra engine rpm, as a fraction of wheel rpm, while the clutch slips in first and reverse. */
const CLUTCH_SLIP = 0.35;
/** Slip (m/s) below which the driven wheels count as gripping. */
const SPIN_EPS = 0.05;
/** How many times idle the engine must still turn in a gear for a crawl downshift to use it. */
const CRAWL_RPM_FACTOR = 1.2;
/** Kilograms of rotating wheel and driveline mass per driven axle, as inertia in kg m^2. */
const WHEEL_INERTIA = 2.2;
const DEFAULT_ENGINE_INERTIA = 0.25;

/** @typedef {import('./specs.js').CarSpec} CarSpec */
/**
 * The stability hold, as Rivals' cars have it: a car that turns more than it is steered, or slides more than `slide` (rad), is brought back at
 * `yaw` and `side` a second. The hand brake lets go of it, and it comes back over `back` s; loose ground has `soft` of it.
 */
const HOLD = { from: 5, yaw: 6.5, side: 5, slide: 0.1, back: 0.9, soft: 0.45 };

/**
 * A drift: the angle (rad) from which it is one and past which it is a spin, the angles with the wheel turned full against it and full into it, how fast the
 * car turns to the angle asked for and at most (rad/s), how firmly it is held, the angle the hand brake alone does not turn it past, the share of the speed
 * lost to sliding that the throttle keeps, and the seconds after it in which sliding costs speed.
 */
const DRIFT = { least: 0.09, lost: 1.35, shut: 0.04, open: 0.75, turn: 3.2, spin: 2, hold: 11, caught: 0.7, keep: 0.7, after: 1.4 };
/** Sideways angle (rad) from which the revs go by the pedal alone, and under which they go by the wheels again, once it turns slower than `turn` (rad/s). */
const SPUN = { in: 0.6, out: 0.3, turn: 0.9 };

/** @typedef {{ throttle: number, brake: number, steer: number, handbrake: number, shiftUp?: boolean, shiftDown?: boolean, manual?: boolean, nitrous?: boolean }} DriveInput */
/** @typedef {(x: number, z: number, y?: number) => { h: number, surface: string }} GroundFn */

/** @param {CarSpec} spec */
export function createVehicleState(spec) {
  return {
    x: 0, y: 0, z: 0, yaw: 0,
    vx: 0, vz: 0, vy: 0, yawRate: 0,
    steer: 0,
    gear: 1, shiftTimer: 0, revTimer: 0, manual: false,
    shiftCount: 0, shiftFrom: 1, shiftTo: 1, shiftRpm: 0,
    rpm: spec.engine.idle, throttle: 0, limiter: 0, slip: 0,
    temp: TEMP_START, exh: EXH_START, load: 0,
    overrev: 0, damage: 0, blown: false, blowCount: 0, seize: 0, burn: 0,
    idleTime: 0,
    fx: createFx(),
    air: false, contact: true, airTime: 0, landing: 0,
    pitch: 0, roll: 0,
    // The body's turning in the air, the load on the wheels (1 at rest) and the ride on the springs (ride.js).
    pitchRate: 0, rollRate: 0, press: 1, ride: createRide(),
    aLong: 0, aLat: 0,
    vLong: 0, vLat: 0, speed: 0,
    slipFront: 0, slipRear: 0, skid: 0, wheelspin: 0,
    surfFront: 'asphalt', surfRear: 'asphalt', onSteps: false,
    wheelAngle: 0,
    // The key, and the seconds the starter still turns; `engineOn` is whether the engine runs.
    fuel: spec.fuel.tank, engineOn: true, ignition: true, starting: 0,
    handbrake: false, braking: false,
    // How far the stability hold has let go (1 on the hand brake), and whether the revs run free of the wheels in a spin.
    loose: 0, slid: 0, spun: false,
    // The hull, the dents and the wheels (damage.js), what the wheels leave of the grip front and rear and of the top speed, and their pull to the left.
    ...freshDamage(), gripF: 1, gripR: 1, tireTop: 1, tirePull: 0,
    /** Over on its side or roof, for the eye (traffic/tumble.js). @type {import('../traffic/tumble.js').Hop | null} */
    hop: null,
    // Oil under the tires, 0 to 1 (world/oil.js), and the push of a turbo (m/s2).
    oil: 0, push: 0,
    // Whether a turbo bursts, and how broken the one that winds up is (drive.js; exhaust.js draws it).
    blast: false, sick: 0,
    // While that one coughs the clutch slips (0 to 1) and the engine turns at `revs` of the redline: `rpm` says so to the dials and the ear, `crank` keeps
    // what the wheels make of it, which is all that the gearbox, the wear and the pull go by.
    clutch: 0, revs: 0, crank: 0,
    // The engine's strain, 0 to 1 (strain.js), and what a turbo's burst leaves of the torque.
    strain: 0, tired: 1,
    // Road wetness 0..1 (render/weather.js, B3), and seconds of wet brakes left after leaving a ford.
    wet: 0, wetBrakes: 0, wetBrakeScale: 0.6,
    // Nitrous (nitrous.js): the bottle 0..1 and whether it flows this step.
    n2o: 1, n2oOn: false, n2oDry: false,
  };
}

/**
 * Places the car at rest on the ground, or on a deck when `y` is the deck's height.
 * @param {ReturnType<typeof createVehicleState>} s @param {CarSpec} spec
 * @param {number} x @param {number} z @param {number} yaw @param {GroundFn} ground
 * @param {number} [y] the height to look for a road at; the ground when left out
 */
export function placeVehicle(s, spec, x, z, yaw, ground, y = -Infinity) {
  s.x = x;
  s.z = z;
  s.yaw = yaw;
  s.vx = s.vz = s.vy = s.yawRate = s.speed = 0;
  s.steer = 0;
  s.gear = 1;
  s.slip = 0;
  s.crank = 0;
  s.air = false;
  s.airTime = 0;
  s.aLong = s.aLat = 0;
  s.pitchRate = s.rollRate = 0;
  s.press = 1;
  s.ride = createRide();
  // Placed on the ground unless a height is given, never on a deck above that height.
  s.y = y;
  s.y = groundAt(s, spec, ground).y;
}

/** @param {CarSpec} spec @param {number} rpm */
export function torqueAt(spec, rpm) {
  const c = spec.engine.curve;
  if (rpm <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (rpm <= c[i][0]) return lerp(c[i - 1][1], c[i][1], (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0]));
  }
  return c[c.length - 1][1];
}

/** Lateral tire force for slip angle alpha. Peaks at the surface's peak angle, then fades. */
function tireForce(alpha, load, mu, surf) {
  const C = surf.shape;
  const B = Math.tan(Math.PI / (2 * C)) / surf.peak;
  return -mu * load * Math.sin(C * Math.atan(B * alpha));
}

const _gp = { y: 0, pitch: 0, roll: 0, surfF: 'asphalt', surfR: 'asphalt', onSteps: false };

/** Samples ground under both axles and both sides to get a height and a plane. */
function groundAt(s, spec, ground) {
  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  const lx = fz;
  const lz = -fx;
  const b = spec.cgToFront;
  const c = spec.wheelbase - b;
  const ht = spec.track / 2;
  const y = s.y;
  let g = ground(s.x + fx * b, s.z + fz * b, y);
  const hF = g.h;
  _gp.surfF = g.surface;
  const stepsF = g.road?.walkKind === 'steps' || g.road?.def?.walk === 'steps';
  g = ground(s.x - fx * c, s.z - fz * c, y);
  const hR = g.h;
  _gp.surfR = g.surface;
  _gp.onSteps = stepsF || g.road?.walkKind === 'steps' || g.road?.def?.walk === 'steps';
  const hL = ground(s.x + lx * ht, s.z + lz * ht, y).h;
  const hRt = ground(s.x - lx * ht, s.z - lz * ht, y).h;
  _gp.y = (hF * c + hR * b) / spec.wheelbase;
  _gp.pitch = Math.atan2(hF - hR, spec.wheelbase);
  _gp.roll = Math.atan2(hL - hRt, spec.track);
  return _gp;
}

/** Steeper than this (rad) the ground under the wheels is an edge, a quay's or a plank way's, and no slope. */
const EDGE = 0.6;
/** How fast the ground rises under a car, m/s. It falls off an edge, but one does not throw it up: half on the planks it flew 300 m high. @param {number} v @param {number} slope rad */
const climb = (v, slope) => (Math.abs(slope) > EDGE ? Math.min(0, v * Math.tan(slope)) : v * Math.tan(slope));

/** Change of speed (m/s) a hit lifts the player's car off the road at. */
export const LIFT_HIT = 7;

/**
 * What a hit does to the car besides changing its speed: it rocks on its springs, and a hard one lifts it off its wheels
 * and tips it. `dvx` and `dvz` are the change of its velocity in the hit.
 * @param {ReturnType<typeof createVehicleState>} s @param {number} dvx @param {number} dvz
 */
export function jolt(s, dvx, dvz) {
  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  const dF = dvx * fx + dvz * fz;
  const dL = dvx * fz - dvz * fx;
  const hit = Math.hypot(dF, dL);
  if (hit < 0.8) return;
  rockRide(s.ride, dF, dL);
  if (hit < LIFT_HIT) return;
  s.air = true;
  s.vy = Math.max(s.vy, 0) + Math.min(3.6, 0.9 + (hit - LIFT_HIT) * 0.2);
  s.pitchRate = clamp(dF * 0.05, -1.3, 1.3);
  s.rollRate = clamp(-dL * 0.075, -1.5, 1.5);
}

/**
 * Moves the gear selector and starts the clutch time.
 * @param {ReturnType<typeof createVehicleState>} s @param {number} to @param {number} time
 */
function shiftTo(s, to, time) {
  s.shiftCount++;
  s.shiftFrom = s.gear;
  s.shiftTo = to;
  s.shiftRpm = s.rpm;
  s.gear = to;
  s.shiftTimer = time;
}

/**
 * Moves the manual selector one rung along N, R, 1 ... n and returns the gear to shift
 * to, or the current gear when that end of the box is already reached.
 * @param {number} gear @param {number} dir @param {number} nG
 */
function stepGear(gear, dir, nG) {
  const order = [0, -1];
  for (let g = 1; g <= nG; g++) order.push(g);
  const i = order.indexOf(gear);
  if (i < 0) return gear;
  return order[clamp(i + dir, 0, order.length - 1)];
}

/**
 * Engine rpm a given forward gear would turn at road speed `v`. Zero for a ratio of zero.
 * @param {CarSpec} spec @param {number} gear @param {number} v
 */
function gearRpm(spec, gear, v) {
  const ratio = spec.gears[gear - 1];
  return ratio ? (Math.abs(v) / spec.wheelRadius) * ratio * spec.finalDrive * RPM : 0;
}

/**
 * The gear a manual downshift should land in: the highest gear below the current one whose
 * road speed would still turn the engine at least `CRAWL_RPM_FACTOR` times idle, so a car
 * crawling after a crash drops straight into a gear it can pull instead of lugging down
 * through the box one tap at a time. It never picks a gear that would over-rev, so the
 * money shift above it stays possible.
 * @param {ReturnType<typeof createVehicleState>} s @param {CarSpec} spec @param {number} v
 */
function downGear(s, spec, v) {
  const want = spec.engine.idle * CRAWL_RPM_FACTOR;
  for (let g = s.gear - 1; g >= 1; g--) {
    if (gearRpm(spec, g, v) >= want) return g;
  }
  return 1;
}

/**
 * SUPERCHARGER as a push, m/s2: more torque alone is nothing to a car whose tires or gears are its limit, and most are. It goes with the pedal and ends at a top speed
 * so much over the one its gears allow, and a burning, hot or tired engine gives as little of it as of its torque.
 * @param {{ lift: number, over: number }} run @param {CarSpec} spec @param {ReturnType<typeof createVehicleState>} s
 */
export function chargerPush({ lift, over }, spec, s) {
  if (!lift || s.gear < 1) return 0;
  const top = (spec.engine.redline / RPM / (spec.gears[spec.gears.length - 1] * spec.finalDrive)) * spec.wheelRadius;
  return lift * s.throttle * clamp((top * (1 + over) - s.vLong) / 8, 0, 1) * thermalDerate(s.temp) * healthScale(s) * s.tired;
}

/**
 * Engine rpm with the gearbox in neutral or the clutch out: the engine spins freely, so
 * it climbs at a rate set by its inertia and falls back to idle on its own friction.
 * A running limiter cut takes the throttle away here too, so free revving bounces off
 * the redline the same way it does in gear instead of climbing past it to the blow rpm.
 * @param {ReturnType<typeof createVehicleState>} s @param {CarSpec} spec @param {number} accel @param {number} dt
 */
function freeRev(s, spec, accel, dt) {
  const e = spec.engine;
  const throttle = s.limiter > 0 ? 0 : accel;
  const torque = torqueAt(spec, s.rpm) * e.peakTorque * throttle;
  const friction = e.peakTorque * (0.06 + 0.22 * (s.rpm / e.redline) ** 2);
  const idleHold = e.peakTorque * 0.3 * clamp((e.idle - s.rpm) / 150, 0, 1);
  const alpha = (torque - friction + idleHold) / (e.inertia || DEFAULT_ENGINE_INERTIA);
  return Math.max(e.idle * 0.85, s.rpm + alpha * RPM * dt);
}

/**
 * Advances the car by dt seconds.
 * @param {ReturnType<typeof createVehicleState>} s
 * @param {CarSpec} spec
 * @param {DriveInput} input
 * @param {GroundFn} ground
 * @param {number} dt
 */
export function stepVehicle(s, spec, input, ground, dt = DT) {
  if (s.crank > 0) {
    s.rpm = s.crank;
    s.crank = 0;
  }
  const m = spec.mass;
  const L = spec.wheelbase;
  const b = spec.cgToFront;
  const c = L - b;
  const r = spec.wheelRadius;
  const W = m * G;
  const eng = spec.engine;

  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  const lx = fz;
  const lz = -fx;
  let vF = s.vx * fx + s.vz * fz;
  let vL = s.vx * lx + s.vz * lz;
  const vF0 = vF;
  const speed = Math.hypot(s.vx, s.vz);

  s.starting = s.ignition ? Math.max(0, s.starting - dt) : 0;
  s.engineOn = s.ignition && s.starting <= 0 && s.fuel > 0 && !s.totaled && !(s.blown && s.burn >= BURN_OUT);
  stepTires(s, dt);

  // ── Ground and vertical motion ────────────────────────────────────────────
  const gp = groundAt(s, spec, ground);
  s.surfFront = gp.surfF;
  s.surfRear = gp.surfR;
  s.onSteps = gp.onSteps;
  const inFord = s.surfFront === 'ford' || s.surfRear === 'ford';
  const inRiverbed = !inFord && (s.surfFront === 'riverbed' || s.surfRear === 'riverbed');
  const follow = climb(vF, gp.pitch) + climb(vL, gp.roll);
  s.landing = 0;
  if (!s.air) {
    const need = (follow - s.vy) / dt;
    if (need < -G * 1.15 && speed > 6) {
      s.air = true;
      s.vy -= G * dt;
      s.y += s.vy * dt;
    } else {
      s.vy = follow;
      s.y = gp.y;
      // Over a crest the wheels go light, in a dip they are pressed down: filtered, since the road is made of flat pieces.
      s.press += (clamp(1 + need / G, 0.15, 1.8) - s.press) * (1 - Math.exp(-dt / 0.07));
    }
  } else {
    s.vy -= G * dt;
    s.y += s.vy * dt;
    if (s.y <= gp.y) {
      s.landing = Math.max(0, follow - s.vy);
      s.y = gp.y;
      s.ride.vy -= Math.min(1.6, s.landing * 0.35);
      // A hard landing throws the car up again, a little; a soft one stays down.
      const bounce = s.landing > 2.4 ? s.landing * 0.2 : 0;
      s.vy = follow + bounce;
      s.air = bounce > 0;
      s.press = 1;
    }
  }
  // Short hops keep the tires working: the suspension has some droop.
  s.contact = !s.air || s.y - gp.y < 0.12;
  if (s.contact && (inFord || inRiverbed)) {
    s.wetBrakes = 3;
    s.wetBrakeScale = inRiverbed ? 0.5 : 0.6;
  } else {
    s.wetBrakes = Math.max(0, s.wetBrakes - dt);
  }
  s.airTime = s.air ? s.airTime + dt : 0;
  if (s.air) s.press = 0;
  if (s.contact) {
    // On the road the body follows it within a few hundredths of a second, and keeps that turning when it takes off.
    const k = 1 - Math.exp(-dt / 0.045);
    const dp = (gp.pitch - s.pitch) * k;
    const dr = (gp.roll - s.roll) * k;
    s.pitch += dp;
    s.roll += dr;
    if (!s.air) {
      s.pitchRate = clamp(dp / dt, -0.7, 0.7);
      s.rollRate = clamp(dr / dt, -0.5, 0.5);
    }
  } else {
    // In the air it keeps turning, nose first by the engine in front.
    s.pitchRate -= 0.22 * dt;
    s.pitch = clamp(s.pitch + s.pitchRate * dt, -0.6, 0.6);
    s.roll = clamp(s.roll + s.rollRate * dt, -0.7, 0.7);
  }

  // ── Gear selection ────────────────────────────────────────────────────────
  const manual = !!input.manual;
  const nG = spec.gears.length;
  s.manual = manual;
  s.shiftTimer = Math.max(0, s.shiftTimer - dt);

  if (manual) {
    // N, R, 1 ... n in order, at any speed. Nothing is refused: shift down too far and the
    // engine pays for it (see thermal.js).
    if (s.shiftTimer <= 0) {
      if (input.shiftUp) {
        const to = stepGear(s.gear, 1, nG);
        if (to !== s.gear) shiftTo(s, to, CLUTCH_TIME);
      } else if (input.shiftDown) {
        // A downshift in a forward gear above 1st drops to the highest gear the engine can
        // still pull at this road speed, so a car crawling in a tall gear does not have to
        // tap down through gears that only lug. 1st and the R and N rungs are fixed.
        const to = s.gear > 1 ? Math.min(stepGear(s.gear, -1, nG), downGear(s, spec, vF)) : stepGear(s.gear, -1, nG);
        if (to !== s.gear) {
          shiftTo(s, to, CLUTCH_TIME);
          /** @type {any} */ (s).flung = false;
        }
      }
    }
  } else {
    if (s.gear === 0) s.gear = 1;
    if (s.gear > 0) {
      if (input.brake > 0.5 && input.throttle < 0.1 && Math.abs(vF) < 0.6) {
        s.revTimer += dt;
        if (s.revTimer > 0.3) {
          s.gear = -1;
          s.revTimer = 0;
        }
      } else s.revTimer = 0;
    } else if (input.throttle > 0.5 && input.brake < 0.1 && vF > -0.6) {
      s.revTimer += dt;
      if (s.revTimer > 0.12) {
        s.gear = 1;
        s.revTimer = 0;
      }
    } else s.revTimer = 0;
  }

  const dir = s.gear > 0 ? 1 : s.gear < 0 ? -1 : 0;
  const accel = manual ? input.throttle : s.gear > 0 ? input.throttle : input.brake;
  const brakeIn = manual ? input.brake : s.gear > 0 ? input.brake : input.throttle;
  s.throttle = s.engineOn ? accel : 0;
  s.braking = brakeIn > 0.05 && Math.abs(vF) > 0.3;
  s.handbrake = input.handbrake > 0.5;

  const ratio = s.gear > 0 ? spec.gears[s.gear - 1] : s.gear < 0 ? spec.reverse : 0;
  const total = ratio * spec.finalDrive;
  const wheelSpeed = vF + dir * s.slip;
  const wheelRpm = dir === 0 ? 0 : (Math.abs(wheelSpeed) / r) * total * RPM;

  // In a spin the wheels roll forward, stand and roll back in turn: the clutch is out until the car points where it goes again.
  const askew = speed > 4 ? Math.abs(Math.atan2(vL, vF)) : 0;
  const rolling = askew > Math.PI - SPUN.out;
  s.spun = (askew > (s.spun ? SPUN.out : SPUN.in) && !rolling) || (s.spun && speed > 4 && Math.abs(s.yawRate) > SPUN.turn);

  if (!manual && dir > 0 && !s.spun) {
    // The automatic shifts on road speed, so a spinning wheel does not make it hunt.
    const roadRpm = (Math.abs(vF) / r) * total * RPM;
    if (s.shiftTimer <= 0 && s.contact) {
      if (roadRpm > eng.shiftUp && s.gear < nG) shiftTo(s, s.gear + 1, 0.22);
      else if (s.gear > 1) {
        const lower = (Math.abs(vF) / r) * spec.gears[s.gear - 2] * spec.finalDrive * RPM;
        if (roadRpm < eng.shiftDown && lower < eng.shiftUp * 0.9) shiftTo(s, s.gear - 1, 0.15);
      }
    }
  }

  // ── Engine ────────────────────────────────────────────────────────────────
  let rpm;
  if (dir === 0 || s.spun) rpm = freeRev(s, spec, accel, dt);
  else {
    rpm = wheelRpm;
    // The clutch slips in the launch gears: the engine runs above the wheels, by an amount that
    // fades as the car picks up speed, so the needle climbs instead of sitting on one number.
    if (Math.abs(s.gear) === 1) {
      rpm = Math.max(rpm, lerp(eng.idle, eng.launch, accel) + CLUTCH_SLIP * rpm);
    }
    if (s.shiftTimer > 0) rpm = lerp(s.rpm, rpm, 0.2);
    rpm = Math.max(rpm, eng.idle);
  }
  let torque = 0;
  if (!s.engineOn) {
    rpm = 0;
  } else if (s.shiftTimer <= 0 || dir === 0) {
    if (rpm < eng.redline) torque = torqueAt(spec, rpm) * eng.peakTorque * accel;
    else s.limiter = 0.08;
  }
  s.limiter = Math.max(0, s.limiter - dt);
  if (s.limiter > 0) torque = 0;
  // Nitrous comes in after the limiter's cut on purpose: held through a gear it drives the revs past
  // the redline into over-rev, and on to the blow limit.
  if (s.shiftTimer <= 0 || dir === 0) torque += stepNitrous(s, spec, !!input.nitrous, accel, rpm, dt);
  else s.n2oOn = false;
  torque *= thermalDerate(s.temp) * healthScale(s) * s.tired * (/** @type {{ run?: { power?: number } }} */ (s).run?.power ?? 1) * (1 + (/** @type {any} */ (s).smoke ?? 0));
  const wheelForce = (torque * total * spec.efficiency) / r;
  let drive = wheelForce * dir;
  if (dir !== 0 && s.engineOn) {
    if (accel < 0.05 && Math.abs(vF) > 0.5) drive -= Math.sign(vF) * eng.braking * clamp(rpm / eng.redline, 0.2, 1);
    // Wheels forcing the engine past its limit drag the car back, harder the further it goes.
    if (s.overrev > 0) drive -= Math.sign(wheelSpeed) * eng.braking * 2.5 * s.overrev;
  }
  if (s.seize > 0) drive -= Math.sign(vF) * 0.5 * W;

  // ── Loads and grip ────────────────────────────────────────────────────────
  const transfer = (spec.cgHeight / L) * m * s.aLong;
  const Nf = clamp((W * c) / L - transfer, 0.15 * W, 0.85 * W);
  const Nr = W - Nf;
  const sfF = surface(s.surfFront, s.wet);
  const sfR = surface(s.surfRear, s.wet);
  // Downforce adds grip on hard surfaces only; on loose ground the tires sink in and it does little.
  const v2 = speed * speed;
  const downF = sfF.loose ? 0 : spec.aero.front * v2;
  const downR = sfR.loose ? 0 : spec.aero.rear * v2;
  const run = /** @type {{ run?: { slip?: number, grip?: number } }} */ (s).run;
  const oil = s.oil * (run?.slip ?? 1);
  const slick = (1 - 0.72 * oil) * (run?.grip ?? 1);
  const muF = spec.tire.mu * sfF.mu * (sfF.loose ? spec.tire.looseGrip : 1) * s.gripF * slick;
  const hb = s.handbrake ? 0.5 : 1;
  const muR = spec.tire.mu * spec.tire.rearMu * sfR.mu * (sfR.loose ? spec.tire.looseGrip : 1) * s.gripR * slick;
  const press = s.contact ? Math.max(0.15, s.air ? 0.4 : s.press) : 0;
  const capF = muF * (Nf * press + downF);
  const capR = muR * (Nr * press + downR);

  let FxF = 0;
  let FxR = 0;
  if (spec.drive === 'AWD') {
    FxF = drive * spec.frontShare;
    FxR = drive * (1 - spec.frontShare);
  } else if (spec.drive === 'FWD') FxF = drive;
  else FxR = drive;
  // Traction control: the driven axles never use all their grip for drive, so some is
  // always left for cornering. tc closer to 1 means a looser, more lurid car. The
  // friction circle for cornering uses these clamped values; what actually reaches the
  // road is lower once the wheels are spinning (slipFactor).
  const tc = spec.tire.tc;
  const kappa = s.slip / Math.max(Math.abs(vF), 2);
  const spinning = dir !== 0 && s.slip > SPIN_EPS;
  const demandF = FxF;
  const demandR = FxR;
  if (spinning) {
    // A spinning axle slides: it passes its sliding limit whatever the engine is doing,
    // which keeps pushing the car while the wheels spin down.
    FxF = spec.drive !== 'RWD' ? dir * capF * tc : 0;
    FxR = spec.drive !== 'FWD' ? dir * capR * tc : 0;
  } else {
    if (Math.abs(FxF) > capF * tc) FxF = Math.sign(FxF) * capF * tc;
    if (Math.abs(FxR) > capR * tc) FxR = Math.sign(FxR) * capR * tc;
  }
  const circleF = FxF;
  const circleR = FxR;
  FxF *= slipFactor(kappa, sfF);
  FxR *= slipFactor(kappa, sfR);
  const sent = FxF + FxR;
  const pushed = demandF + demandR;
  let brakeF = 0;
  let brakeR = 0;
  if (s.braking) {
    const fb = spec.brake * brakeIn * Math.sign(vF) * wetFactor(sfF, s.wet) * (s.wetBrakes > 0 ? (s.wetBrakeScale ?? 0.6) : 1);
    brakeF = -fb * 0.62;
    brakeR = -fb * 0.38;
  }
  if (s.handbrake && Math.abs(vF) > 0.3) brakeR -= Math.sign(vF) * spec.handbrake;
  const limit = (v, cap) => (Math.abs(v) > cap ? Math.sign(v) * cap : v);
  const lateralUseF = limit(circleF + brakeF, capF);
  const lateralUseR = limit(circleR + brakeR, capR);
  FxF = limit(FxF + brakeF, capF);
  FxR = limit(FxR + brakeR, capR);

  // ── Steering ──────────────────────────────────────────────────────────────
  const lock = spec.steer.max / (1 + Math.abs(vF) / spec.steer.falloff);
  let target = -input.steer * lock;
  if (vF > 3 && s.contact) {
    // Point the wheels a little toward where the car is actually going: built-in countersteer.
    const beta = Math.atan2(vL, Math.abs(vF));
    target += beta * spec.steer.assist;
  }
  target = clamp(target, -spec.steer.max, spec.steer.max);
  s.steer = approach(s.steer, target, spec.steer.speed * dt);
  const cs = Math.cos(s.steer);
  const sn = Math.sin(s.steer);

  // ── Tire forces ───────────────────────────────────────────────────────────
  let FyF = 0;
  let FyR = 0;
  if (s.contact) {
    const vLf = vL + s.yawRate * b;
    const vFw = vF * cs + vLf * sn;
    const vLw = -vF * sn + vLf * cs;
    const alphaF = Math.atan2(vLw, Math.max(Math.abs(vFw), 1.5));
    const vLr = vL - s.yawRate * c;
    const alphaR = Math.atan2(vLr, Math.max(Math.abs(vF), 1.5));
    const latCapF = Math.sqrt(Math.max(0, capF * capF - lateralUseF * lateralUseF));
    const latCapR = Math.sqrt(Math.max(0, capR * hb * (capR * hb) - lateralUseR * lateralUseR));
    FyF = clamp(tireForce(alphaF, Nf * press + downF, muF, sfF), -latCapF, latCapF);
    FyR = clamp(tireForce(alphaR, Nr * press + downR, muR * hb, sfR), -latCapR, latCapR);
    s.slipFront = Math.abs(vLw);
    s.slipRear = Math.abs(vLr);
  } else {
    FxF = FxR = 0;
    s.slipFront = s.slipRear = 0;
  }
  s.skid = s.contact ? Math.max(s.slipFront, s.slipRear, s.wheelspin * 8, s.braking && brakeIn > 0.9 ? Math.abs(vF) * 0.3 : 0) : 0;

  // ── Sum forces in the body frame ─────────────────────────────────────────
  let Ff = FxF * cs - FyF * sn + FxR;
  let Fl = FxF * sn + FyF * cs + FyR;
  const yawTorque = s.contact ? b * (FxF * sn + FyF * cs) - c * FyR : 0;
  if (s.contact) Ff += s.push * m;
  // Flat tires drag: the top speed falls by tireTop, so the drag grows by its inverse square.
  Ff -= (spec.drag / (s.tireTop * s.tireTop)) * vF * Math.abs(vF);
  Fl -= spec.drag * 2 * vL * Math.abs(vL);
  if (s.contact) {
    const roll = ((sfF.roll + sfR.roll) / 2) * spec.rolling * W;
    Ff -= roll * clamp(vF / 0.5, -1, 1);
    if (inFord && Math.abs(vF) > 20) Ff -= Math.sign(vF) * m * (Math.abs(vF) - 20) * 2.4;
    else if (inRiverbed && Math.abs(vF) > 27.5) Ff -= Math.sign(vF) * m * (Math.abs(vF) - 27.5) * 0.8;
    Ff -= W * Math.sin(s.pitch);
    Fl -= W * Math.sin(s.roll);
  }

  const aF = Ff / m;
  const aL = Fl / m;
  s.vx += (aF * fx + aL * lx) * dt;
  s.vz += (aF * fz + aL * lz) * dt;
  s.yawRate += (yawTorque / spec.yawInertia) * dt;
  if (!s.contact) s.yawRate *= 1 - 0.4 * dt;
  else if (s.tirePull) s.yawRate += s.tirePull * clamp(vF / 14, -1, 1) * dt;

  // ── Stability hold ────────────────────────────────────────────────────────
  // A drift the handbrake began lasts as long as the throttle holds the car across its way; then the tires take hold again bit by bit.
  const across = speed > HOLD.from && vF > 0 ? Math.atan2(vL, vF) : 0;
  const drifts = s.contact && s.loose > 0.35 && Math.abs(across) > DRIFT.least && Math.abs(across) < DRIFT.lost && accel > 0.2 && !s.braking && !sfR.loose;
  s.loose = s.handbrake || drifts ? 1 : Math.max(0, s.loose - dt / HOLD.back);
  s.slid = s.loose > 0.35 ? 1 : Math.max(0, s.slid - dt / DRIFT.after);
  if (drifts && (!s.handbrake || Math.abs(across) > DRIFT.caught)) {
    // The wheel sets the angle: into the bend the tail goes out, straight or against it the car comes round. Its way bends by what the tires hold.
    const out = -Math.sign(across);
    const into = clamp(-input.steer * out, -1, 1);
    const want = -out * (into > 0 ? lerp(DRIFT.shut, DRIFT.open, into) : DRIFT.shut);
    const bend = (vF * aL - vL * aF) / Math.max(25, speed * speed);
    const asked = clamp(bend + (across - want) * DRIFT.turn, -DRIFT.spin, DRIFT.spin);
    s.yawRate += (asked - s.yawRate) * (1 - Math.exp(-DRIFT.hold * dt));
    // On the throttle a drift keeps most of its way.
    const lost = -(vF * aF + vL * aL) / speed;
    if (lost > 0) {
      const back = (lost * DRIFT.keep * accel * dt) / speed;
      s.vx += s.vx * back;
      s.vz += s.vz * back;
    }
  }
  if (s.contact && speed > HOLD.from && s.loose < 1) {
    const hold = (1 - s.loose) * (1 - 0.85 * oil) * (sfR.loose ? HOLD.soft : 1) * clamp((speed - HOLD.from) / 5, 0, 1);
    const most = (capF + capR) / m / speed;
    const asked = clamp((vF * Math.tan(-input.steer * lock)) / L, -most, most);
    const over = s.yawRate - asked;
    // Only what turns the car further than asked: a car that turns less is left to its front tires.
    if (over * s.yawRate > 0) s.yawRate -= over * (1 - Math.exp(-HOLD.yaw * hold * dt));
    const f = s.vx * fx + s.vz * fz;
    const l = s.vx * lx + s.vz * lz;
    const v = Math.hypot(f, l);
    if (f > 0 && Math.abs(l) > v * HOLD.slide) {
      const l1 = Math.sign(l) * Math.max(v * HOLD.slide, Math.abs(l) * Math.exp(-HOLD.side * hold * dt));
      // What went sideways in a drift the tires have scrubbed off: it does not come back as speed (Jc).
      const f1 = lerp(Math.sqrt(v * v - l1 * l1), f, s.slid);
      s.vx = f1 * fx + l1 * lx;
      s.vz = f1 * fz + l1 * lz;
    }
  }

  // ── Low speed: blend toward rolling without slip, and park when idle ─────
  vF = s.vx * fx + s.vz * fz;
  vL = s.vx * lx + s.vz * lz;
  const sp = Math.hypot(s.vx, s.vz);
  if (s.contact && sp < 4) {
    const k = 1 - sp / 4;
    const kin = (vF * Math.tan(s.steer)) / L;
    const blend = 1 - Math.exp(-14 * k * dt);
    s.yawRate = lerp(s.yawRate, kin, blend);
    vL = lerp(vL, 0, blend);
    s.vx = vF * fx + vL * lx;
    s.vz = vF * fz + vL * lz;
    if (sp < 0.4 && accel < 0.05) {
      s.vx = s.vz = 0;
      s.yawRate = 0;
    }
  }

  s.yaw += s.yawRate * dt;
  s.x += s.vx * dt;
  s.z += s.vz * dt;

  // ── Driven wheels: what the engine pushes that the tires cannot pass on spins them ─
  if (dir === 0 || s.seize > 0) s.slip = 0;
  else {
    const excess = s.contact ? dir * (pushed - sent) : dir * pushed;
    const driven = s.shiftTimer > 0 ? 0 : (eng.inertia || DEFAULT_ENGINE_INERTIA) * total * total;
    const inertia = ((spec.drive === 'AWD' ? 2 : 1) * WHEEL_INERTIA + driven) / (r * r);
    // Gripping wheels turn with the road, so only a wheel already spinning, or one the
    // engine is pushing past what the tires can pass on, changes its slip.
    if (!spinning && excess <= 0) s.slip = 0;
    else s.slip = clamp(s.slip + (excess / inertia) * dt - dir * (vF - vF0), 0, 90);
    if (s.slip < SPIN_EPS && excess <= 0) s.slip = 0;
  }
  const kappaNow = s.slip / Math.max(Math.abs(vF), 2);
  s.wheelspin = s.contact && dir !== 0 && accel > 0.1 ? clamp((kappaNow - 0.1) / 0.4, 0, 1) : 0;

  // Filtered accelerations feed load transfer and body roll.
  s.aLong = lerp(s.aLong, s.contact ? aF + G * Math.sin(s.pitch) : 0, 0.15);
  s.aLat = lerp(s.aLat, s.contact ? aL : 0, 0.15);
  const rough = sfF.loose || sfR.loose ? BUMPS.loose : s.onSteps ? BUMPS.steps : s.surfRear === 'wood' ? BUMPS.planks : BUMPS.smooth;
  stepRide(s.ride, s.aLong, s.aLat, s.contact ? s.press : 0, s.contact ? roughness(s.x, s.z) * rough * clamp(sp / 18, 0, 1.4) : 0, dt);
  s.vLong = vF;
  s.vLat = vL;
  s.speed = sp;
  s.rpm = dir === 0 || s.spun ? rpm : lerp(s.rpm, rpm, 0.25);
  s.wheelAngle += ((vF + dir * s.slip * (spec.drive === 'AWD' ? 1 : 0.6)) / r) * dt;

  stepEngineHealth(s, spec, rpm, dir === 0 || s.spun || s.shiftTimer > 0 ? 0 : wheelRpm, dt);
  stepExhaust(s, spec, dt);

  if (s.engineOn) {
    s.fuel -= (0.0012 + spec.fuel.burn * accel * clamp(rpm / eng.redline, 0.2, 1)) * dt;
    if (s.fuel <= 0) s.fuel = 0;
  }
  if (s.clutch > 0 && s.engineOn) {
    s.crank = s.rpm;
    s.rpm = lerp(s.rpm, s.revs * eng.redline, s.clutch);
  }
  return s;
}
