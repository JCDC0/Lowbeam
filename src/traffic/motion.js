/**
 * How a traffic car's body moves on top of what the sim does with it: it follows the slope, leans, dives and rocks
 * on its springs, and leaves the road over a crest it takes too fast. Pure and only for the eye: `render.js` keeps
 * one `Motion` a car, and the sim never reads it.
 */

import { clamp, wrapAngle } from '../core/mathx.js';
import { BUMPS, createRide, rockRide, roughness, stepRide } from '../vehicles/ride.js';

const G = 9.81;
/** A change of speed faster than any tire makes it (m/s^2) is a hit. */
const HIT_ACCEL = 30;
/** A step in the road's height this big between two frames is a car that was moved, not a crest. */
const MOVED = 0.7;

/**
 * @typedef {{ y: number, road: number, vy: number, pitch: number, roll: number, vF: number, vL: number, yaw: number,
 *   aF: number, aL: number, fresh: boolean, ride: import('../vehicles/ride.js').Ride }} Motion
 * `y` the height the car is drawn at; `pitch` and `roll` of the road under it, nose up and left side up.
 */

/** @returns {Motion} */
export const createMotion = () => ({ y: 0, road: 0, vy: 0, pitch: 0, roll: 0, vF: 0, vL: 0, yaw: 0, aF: 0, aL: 0, fresh: true, ride: createRide() });

/**
 * @param {Motion} m
 * @param {{ x: number, y: number, z: number, yaw: number, vx: number, vz: number, speed: number, mode: string, kind: { width: number, length: number, mass: number } }} a
 * @param {((x: number, z: number, y: number) => number) | null} ground
 * @param {number} dt
 */
export function stepMotion(m, a, ground, dt) {
  const fx = Math.sin(a.yaw);
  const fz = Math.cos(a.yaw);
  // A car on its lane carries its speed as a number; one off it, as a velocity.
  const vF = a.mode === 'drive' ? a.speed : a.vx * fx + a.vz * fz;
  const vL = a.mode === 'drive' ? 0 : a.vx * fz - a.vz * fx;
  let pitch = 0;
  let roll = 0;
  if (ground) {
    const l = a.kind.length * 0.3;
    const w = a.kind.width * 0.42;
    pitch = Math.atan2(ground(a.x + fx * l, a.z + fz * l, a.y) - ground(a.x - fx * l, a.z - fz * l, a.y), 2 * l);
    roll = Math.atan2(ground(a.x + fz * w, a.z - fx * w, a.y) - ground(a.x - fz * w, a.z + fx * w, a.y), 2 * w);
    // The edge of a deck or a curb is not a slope.
    pitch = clamp(pitch, -0.35, 0.35);
    roll = clamp(roll, -0.2, 0.2);
  }
  if (m.fresh || Math.abs(a.y - m.road) > MOVED) {
    Object.assign(m, { y: a.y, road: a.y, vy: 0, pitch, roll, vF, vL, yaw: a.yaw, aF: 0, aL: 0, fresh: false });
    return;
  }
  if (dt <= 0) return;

  const climb = (a.y - m.road) / dt;
  m.road = a.y;
  m.vy -= G * dt;
  m.y += m.vy * dt;
  let press = 0;
  if (m.y <= a.y) {
    const land = climb - m.vy;
    if (land > 1.6) m.ride.vy -= Math.min(1.4, land * 0.3);
    press = 1;
    m.y = a.y;
    m.vy += (climb - m.vy) * (1 - Math.exp(-dt / 0.05));
    // Rounding in the road's height is no ramp: only what the slope gives at this speed throws a car up.
    m.vy = Math.min(m.vy, Math.max(0, Math.tan(m.pitch) * vF) + 0.05);
  }

  const k = 1 - Math.exp(-dt / (press ? 0.06 : 0.5));
  m.pitch += (pitch - m.pitch) * k;
  m.roll += (roll - m.roll) * k;

  const dF = vF - m.vF;
  const dL = vL - m.vL;
  const turn = wrapAngle(a.yaw - m.yaw) / dt;
  m.vF = vF;
  m.vL = vL;
  m.yaw = a.yaw;
  let aF = dF / dt;
  let aL = vF * turn;
  if (Math.hypot(dF, dL) / dt > HIT_ACCEL) {
    rockRide(m.ride, dF, dL);
    aF = 0;
    aL = 0;
  }
  const s = 1 - Math.exp(-dt / 0.08);
  m.aF += (clamp(aF, -11, 11) - m.aF) * s;
  m.aL += (clamp(aL, -10, 10) - m.aL) * s;
  // A tall, heavy car leans further.
  const soft = clamp(a.kind.mass / 1500, 0.8, 1.6);
  stepRide(m.ride, m.aF * soft, m.aL * soft, press, press ? roughness(a.x, a.z) * BUMPS.smooth * clamp(vF / 18, 0, 1.4) : 0, dt);
}
