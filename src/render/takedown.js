/**
 * The takedown shot, as in Most Wanted (2005): a police car the player has just wrecked near by, seen from the roadside in slow
 * motion, then back behind the wheel with half a second to look about. Pure: when, how slow, where the camera stands.
 * `Drive.stepTakedown` runs it, the car holding its road by itself meanwhile (`Drive.coast`).
 */

import { clamp, lerp } from '../core/mathx.js';

/** `cut` seconds of the shot, `back` seconds in which the time comes up to speed again, `every` seconds between two shots, `range` m to the wreck. */
export const SHOT = { cut: 1.5, back: 0.55, every: 15, range: 90, slow: 0.2, resume: 0.35, least: 0.3 };

/** @typedef {{ x: number, y: number, z: number, vx: number, vz: number, yaw: number }} Wreck */

/**
 * Where the camera may stand for a wreck, best first: ahead of it at the side, so that it slides toward the lens, then behind it.
 * @param {Wreck} w @returns {{ x: number, z: number }[]}
 */
export function shotPlaces(w) {
  const v = Math.hypot(w.vx, w.vz);
  const [fx, fz] = v > 3 ? [w.vx / v, w.vz / v] : [Math.sin(w.yaw), Math.cos(w.yaw)];
  // It slides some 0.36 s of its speed during the shot and ends beside the lens, not in it.
  const ahead = clamp(7 + v * 0.36, 8, 26);
  return [[ahead, 5.6], [ahead, -5.6], [ahead * 0.6, 8], [ahead * 0.6, -8], [-7, 4], [-7, -4]].map(([a, b]) => ({ x: w.x + fx * a + fz * b, z: w.z + fz * a - fx * b }));
}

export class TakedownShot {
  constructor() {
    this.reset();
  }

  reset() {
    /** Seconds into the shot, below 0 when there is none. */
    this.t = -1;
    this.lastAt = -Infinity;
    /** @type {{ x: number, y: number, z: number } | null} */
    this.eye = null;
    /** @type {Wreck | null} */
    this.wreck = null;
  }

  /** Whether a shot, or the coming back from one, is on. */
  get on() {
    return this.t >= 0;
  }

  /** Whether the camera is on the wreck. */
  get cut() {
    return this.t >= 0 && this.t < SHOT.cut;
  }

  /**
   * Begins a shot of `wreck` if there is one to be had. `see(place)` gives the height of the lens there, or null where it would stand in a wall or see nothing.
   * @param {Wreck} wreck @param {number} time @param {(p: { x: number, z: number }) => number | null} see
   */
  start(wreck, time, see) {
    if (this.on || time < this.lastAt + SHOT.every) return false;
    for (const p of shotPlaces(wreck)) {
      const y = see(p);
      if (y === null) continue;
      this.eye = { x: p.x, y, z: p.z };
      this.wreck = wreck;
      this.t = 0;
      this.lastAt = time;
      return true;
    }
    return false;
  }

  /** The player wants the road back. Not in the first moment: that key was meant for the hit. */
  skip() {
    if (this.cut && this.t > SHOT.least) this.t = SHOT.cut;
  }

  end() {
    this.t = -1;
    this.wreck = null;
  }

  /** One frame of real time: how fast the world runs in it. @param {number} dt */
  step(dt) {
    if (!this.on) return 1;
    this.t += dt;
    if (this.t < SHOT.cut) return lerp(1, SHOT.slow, clamp(this.t / 0.12, 0, 1));
    const u = (this.t - SHOT.cut) / SHOT.back;
    if (u >= 1) {
      this.end();
      return 1;
    }
    return lerp(SHOT.resume, 1, u * u);
  }

  /** The lens closes in a little while the shot runs, degrees. */
  get fov() {
    return lerp(50, 41, clamp(this.t / SHOT.cut, 0, 1));
  }
}
