/**
 * The two cameras that watch the player's own car (0.86.0, Jc): five seconds of a heavy crash with nobody at the wheel, after Rivals, and a high jump
 * from beside its landing, after Most Wanted. Pure: when they start, how fast the world runs, how the lens closes in; the Drive places it.
 */

import { clamp, lerp } from '../core/mathx.js';

/**
 * `hit` is the change of speed (m/s) in one blow that starts it and `weapon` the same for one that a weapon dealt, or `hull` of the car gone by it.
 * `time` real seconds it lasts, `slow` how the world crawls for the first `linger` s and `pace` how it runs then; `every` s at least between two.
 * A blow under `over` m/s (and under `tip` to the side) throws the car up but not over. Once it stands on its wheels, `least` s into it at the soonest, the
 * driver has it back as it is, where it is (Jc). One on its side or roof lies there for `lies` s: then it stands on its road again, rolls at `roll` m/s and nothing hurts it for `grace` s; what the crash costs is `cost` of the hull, at most down to `left`.
 */
export const CRASH = { hit: 15, weapon: 5, hull: 0.05, time: 5, least: 1.5, lies: 1.2, over: 21, tip: 8, slow: 0.2, linger: 1.5, pace: 0.7, every: 14, roll: 11, grace: 2.5, cost: 0.1, left: 0.08 };

export class CrashCam {
  constructor() {
    this.reset();
  }

  reset() {
    /** Real seconds into it, below 0 when there is none. */
    this.t = -1;
    this.lastAt = -Infinity;
    /** Whether the blow turns the car over, and how long it has lain on its side or roof. */
    this.rolls = false;
    this.lain = 0;
    /** Where round the car the lens stands (rad), which way it goes, and how near. */
    this.angle = 0;
    this.way = 1;
  }

  get on() {
    return this.t >= 0;
  }

  /** @param {number} time @param {number} yaw the car's heading @param {number} side the blow's push to the left, m/s: the lens stands on the side the car flies to @param {boolean} [rolls] */
  start(time, yaw, side, rolls = true) {
    if (this.on || time < this.lastAt + CRASH.every) return false;
    this.t = this.lain = 0;
    this.rolls = rolls;
    this.lastAt = time;
    this.way = side >= 0 ? 1 : -1;
    this.angle = yaw + this.way * 1.05;
    return true;
  }

  /** One frame of real time: how fast the world runs in it, 0 when it is over. @param {number} dt */
  step(dt) {
    this.t += dt;
    if (this.t >= CRASH.time) {
      this.t = -1;
      return 0;
    }
    this.angle += this.way * dt * 0.22;
    return this.t < CRASH.linger ? CRASH.slow : lerp(CRASH.slow, CRASH.pace, clamp((this.t - CRASH.linger) / 0.8, 0, 1));
  }

  /** The lens round the car: how far off, how high, how wide. */
  get lens() {
    const u = clamp(this.t / CRASH.time, 0, 1);
    return { far: lerp(6.2, 8.4, u), up: lerp(1, 2.5, u), fov: lerp(44, 52, u) };
  }
}

/** Only large jumps (Jc): one with `least` s of flight still to come and `high` m of air under the car is watched, at most `most` real seconds, `every` s at least apart. */
export const AIR = { least: 1.2, high: 2.8, after: 0.12, slow: 0.32, most: 3, back: 0.35, every: 15, ahead: 0.62, side: 7.5 };

/** Seconds until a car thrown like this meets the ground, 3 at most. @param {{ x: number, y: number, z: number, vx: number, vy: number, vz: number }} s @param {(x: number, z: number, y: number) => number} heightAt */
export function flightLeft(s, heightAt) {
  for (let t = 0.1; t < 3; t += 0.1) {
    if (s.y + s.vy * t - 4.905 * t * t <= heightAt(s.x + s.vx * t, s.z + s.vz * t, s.y)) return t;
  }
  return 3;
}

export class AirCam {
  constructor() {
    this.reset();
  }

  reset() {
    this.t = -1;
    this.over = -1;
    this.lastAt = -Infinity;
    /** @type {{ x: number, y: number, z: number } | null} */
    this.eye = null;
  }

  /** Whether the world runs slow for it. */
  get on() {
    return this.t >= 0;
  }

  /** Whether the lens is on the jump. */
  get cut() {
    return this.on && this.over < 0;
  }

  /**
   * Starts at a high jump if there is a place to watch it from: beside its landing, on either side.
   * @param {any} s the car @param {number} time @param {number} left seconds of flight @param {(p: { x: number, z: number }) => number | null} see the height of a lens there, or null
   */
  start(s, time, left, see) {
    if (this.on || time < this.lastAt + AIR.every || left < AIR.least) return false;
    const v = Math.hypot(s.vx, s.vz) || 1;
    const [fx, fz] = [s.vx / v, s.vz / v];
    const on = v * left * AIR.ahead;
    for (const side of [AIR.side, -AIR.side, AIR.side * 1.6, -AIR.side * 1.6]) {
      const p = { x: s.x + fx * on + fz * side, z: s.z + fz * on - fx * side };
      const y = see(p);
      if (y === null) continue;
      this.eye = { ...p, y };
      this.t = 0;
      this.over = -1;
      this.lastAt = time;
      return true;
    }
    return false;
  }

  /** One frame of real time: how fast the world runs. @param {number} dt @param {boolean} air whether the car still flies */
  step(dt, air) {
    this.t += dt;
    if (this.over < 0 && (!air || this.t > AIR.most)) this.over = 0;
    if (this.over < 0) return lerp(1, AIR.slow, clamp(this.t / 0.15, 0, 1));
    this.over += dt;
    const u = this.over / AIR.back;
    if (u >= 1) this.t = this.over = -1;
    return u >= 1 ? 1 : lerp(0.5, 1, u);
  }
}
