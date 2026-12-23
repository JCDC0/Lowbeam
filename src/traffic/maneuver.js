/**
 * Turning a car round as a driver does: it only turns while it rolls, no tighter than its wheels let it, and where there
 * is no room it backs up and goes again (a three point turn). Pure: the sim says where the nose should go and whether
 * there is room ahead or behind.
 */

import { clamp, wrapAngle } from '../core/mathx.js';

/**
 * `radius` is the tightest turn (m), `forward` and `back` the speeds (m/s), `accel` and `brake` in m/s2, `done` how near
 * the nose must come (rad), `leg` the longest a car goes one way (s), `room` what it looks for before it rolls (m), `think` how long it stands before it tries the other way (s).
 */
export const MANEUVER = { radius: 5.2, forward: 5.5, back: 3.8, accel: 4, brake: 7, done: 0.3, leg: 3.2, room: 1.1, think: 0.6 };

/** @typedef {{ gear: 1 | -1, v: number, t: number, age: number, legs: number, went: number, back?: number, lane?: any }} Maneuver */

/**
 * The fastest a car's heading can change (rad/s): by its lock when slow, by its grip (m/s2) when fast.
 * @param {number} speed @param {number} grip
 */
export function maxYawRate(speed, grip) {
  const v = Math.abs(speed);
  return Math.min(v / MANEUVER.radius, grip / Math.max(1, v));
}

/**
 * @param {number} speed its speed now, forward
 * @param {{ gear?: 1 | -1, back?: number, lane?: any }} [opts] `back`: only back up this many meters, straight; `lane`: the lane it turns onto
 * @returns {Maneuver}
 */
export function beginManeuver(speed, { gear = 1, back, lane } = {}) {
  return { gear, v: speed, t: 0, age: 0, legs: 0, went: 0, back, lane };
}

/**
 * One step. Returns true once the nose points at `aimYaw` and the car rolls forward (or has backed up far enough).
 * @param {{ x: number, z: number, yaw: number, yawRate: number, speed: number, vx: number, vz: number, brake: number }} a
 * @param {Maneuver} m @param {number} dt @param {number} aimYaw @param {number} grip
 * @param {(gear: 1 | -1, room: number) => boolean} clear
 */
export function stepManeuver(a, m, dt, aimYaw, grip, clear) {
  const diff = wrapAngle(aimYaw - a.yaw);
  m.t += dt;
  m.age += dt;
  const straight = m.back !== undefined;
  const open = clear(m.gear, MANEUVER.room + Math.abs(m.v) * 0.35);
  // Rolling the wrong way for this gear, it has to stop first.
  const wrong = m.v * m.gear < -0.05;
  const want = open && !wrong ? (m.gear > 0 ? MANEUVER.forward : -MANEUVER.back) : 0;
  const rate = Math.abs(want) < Math.abs(m.v) || wrong ? MANEUVER.brake : MANEUVER.accel;
  m.v += clamp(want - m.v, -rate * dt, rate * dt);
  const turn = straight ? clamp(diff, -0.25, 0.25) : diff;
  const most = maxYawRate(m.v, grip) * dt;
  const step = clamp(turn, -most, most);
  a.yaw = wrapAngle(a.yaw + step);
  a.yawRate = dt > 0 ? step / dt : 0;
  a.vx = Math.sin(a.yaw) * m.v;
  a.vz = Math.cos(a.yaw) * m.v;
  a.x += a.vx * dt;
  a.z += a.vz * dt;
  a.speed = Math.max(0, m.v);
  a.brake = want === 0 ? 1 : 0;
  m.went += Math.abs(m.v) * dt;
  if (straight) return m.went >= /** @type {number} */ (m.back) || (!open && Math.abs(m.v) < 0.05) || m.t > MANEUVER.leg * 1.5;
  if (Math.abs(wrapAngle(aimYaw - a.yaw)) < MANEUVER.done && m.v >= -0.05 && (m.gear > 0 ? open : clear(1, 4))) return true;
  if (Math.abs(m.v) < 0.05 && (open ? m.t > MANEUVER.leg : m.t > MANEUVER.think)) change(m);
  else if (m.t > MANEUVER.leg && m.gear < 0) change(m);
  return false;
}

/** @param {Maneuver} m */
function change(m) {
  m.gear = m.gear > 0 ? -1 : 1;
  m.t = 0;
  m.legs++;
}
