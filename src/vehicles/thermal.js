/**
 * Engine health: coolant and exhaust temperature, over-rev damage and the money shift. Pure, no three.js. `physics.js` calls `stepEngineHealth` once per tick with
 * the engine rpm it just used, and reads `thermalDerate` and `healthScale` back when it
 * works out torque.
 *
 *  - temp: coolant, 80 to 120 C. Load heats it, airflow from speed cools it, slowly.
 *    From `TEMP_RED` (110 C) the engine loses power, down to 70 % at 120 C.
 *  - exh: exhaust gas temperature, 300 to 900 C, follows load and rpm.
 *  - overrev: 0 to 1, how far the engine rpm is past the redline toward the blow limit
 *    (`engine.blowRpm`, 11,000 for every car). A small dead zone ignores limiter chatter.
 *  - damage: 0 to 1, builds while over-revving. Nothing the revs do kills an engine (0.96.8, Jc): it
 *    pulls less, and from `MAJOR` on it steams and coughs oil (`ailing` in `strain.js`).
 *  - blowCount: counts the money shifts. Rpm driven by the wheels at or above the blow limit (5th to 1st
 *    at speed, or into reverse while moving) costs `BANG` at once, and the wheels grab.
 */

import { clamp, smoothstep } from '../core/mathx.js';

/** @typedef {import('./specs.js').CarSpec} CarSpec */
/** @typedef {ReturnType<typeof import('./physics.js').createVehicleState>} VehicleState */

export const TEMP_MIN = 80;
export const TEMP_MAX = 120;
export const TEMP_RED = 110;
export const TEMP_START = 84;
export const EXH_MIN = 300;
export const EXH_MAX = 900;
export const EXH_START = 360;
/** The most a wheel-driven engine bears (rpm), for any car without its own `engine.blowRpm`. */
export const BLOW_RPM = 11000;
/** Rpm past the redline that does not count as an over-rev, so limiter chatter is harmless. */
const OVERREV_DEADZONE = 150;
/** Damage per second at full over-rev. */
const DAMAGE_RATE = 0.18;
/** What one money shift costs the engine. */
const BANG = 0.35;
/** From this damage on an engine is badly hurt. */
export const MAJOR = 0.5;
/** Seconds the wheels grab at a money shift. */
const SEIZE_TIME = 0.35;

/** @param {CarSpec} spec */
export const blowRpmOf = (spec) => spec.engine.blowRpm || BLOW_RPM;

/** Torque multiplier from heat: 1 up to 108 C, 0.7 at 120 C. @param {number} temp */
export function thermalDerate(temp) {
  return 1 - 0.3 * smoothstep(108, 120, temp);
}

/**
 * Torque multiplier from damage: down to 0.85 at three quarters, as far as OIL BURNER takes it, then to 0.55 for a wreck of an engine.
 * @param {VehicleState} s
 */
export function healthScale(s) {
  return 1 - 0.2 * s.damage - Math.max(0, s.damage - 0.75);
}

/** First-order lag toward a target with separate rise and fall time constants. */
function follow(v, target, rise, fall, dt) {
  const tau = target > v ? rise : fall;
  return v + (target - v) * (1 - Math.exp(-dt / tau));
}

/**
 * @param {VehicleState} s @param {CarSpec} spec
 * @param {number} rpm engine rpm used this tick
 * @param {number} wheelRpm rpm the driven wheels are forcing on the engine, 0 in neutral
 * @param {number} dt
 */
export function stepEngineHealth(s, spec, rpm, wheelRpm, dt) {
  const eng = spec.engine;
  const on = s.engineOn;
  const blow = blowRpmOf(spec);
  const rpmFrac = clamp(rpm / eng.redline, 0, 1);

  s.load = follow(s.load, on ? s.throttle * (0.35 + 0.65 * rpmFrac) : 0, 0.3, 0.6, dt);
  // Revs that are none of the driver's doing harm nothing until they are down again: a turbo in top gear, where no gear is left to save the engine with, and wheels
  // that catch the road after a spin or a jump in whatever gear the box was left (a police car's shove blew healthy engines). A downshift by the driver ends it.
  const st = /** @type {VehicleState & { push?: number, flung?: boolean, banged?: boolean }} */ (s);
  st.flung = s.spun || !!s.air || (s.gear >= spec.gears.length && (st.push ?? 0) > 0) || (!!st.flung && (s.shiftTimer > 0 || rpm > eng.redline));
  s.overrev = on && !st.flung ? clamp((rpm - eng.redline - OVERREV_DEADZONE) / (blow - eng.redline - OVERREV_DEADZONE), 0, 1) : 0;
  s.seize = Math.max(0, s.seize - dt);

  s.damage = Math.min(1, s.damage + DAMAGE_RATE * Math.pow(s.overrev, 1.5) * dt);
  if (on && wheelRpm >= blow && !st.flung) {
    if (!st.banged) {
      st.banged = true;
      s.damage = Math.min(1, s.damage + BANG);
      s.blowCount++;
      s.seize = SEIZE_TIME;
    }
  } else if (s.overrev < 0.5) st.banged = false;

  const airflow = clamp(s.speed / 28, 0, 1);
  const tempTarget = on ? 84 + 30 * s.load * (1.15 - 0.75 * airflow) + 7 * (1 - airflow) - 3 * airflow + 22 * s.overrev : 80;
  s.temp = clamp(follow(s.temp, tempTarget, 22, on ? 40 : 13, dt), TEMP_MIN, TEMP_MAX);
  const exhTarget = on ? 330 + 560 * Math.pow(s.load, 0.85) * (0.45 + 0.55 * rpmFrac) + 140 * s.overrev : EXH_MIN;
  s.exh = clamp(follow(s.exh, exhTarget, 1.6, 3.5, dt), EXH_MIN, EXH_MAX);
}

/**
 * A new engine: clears damage and the heat.
 * @param {VehicleState} s
 */
export function repairEngine(s) {
  s.damage = 0;
  s.overrev = 0;
  s.seize = 0;
  s.temp = TEMP_START;
  s.exh = EXH_START;
  s.load = 0;
}

/**
 * What a full repair costs in yen, scaled by how hurt the engine is.
 * @param {VehicleState} s
 */
export function repairCost(s) {
  return Math.round((s.damage * 8000) / 100) * 100;
}
