/** How the ghost car of STEALTH is drawn over time: it peels off the player's, leans in bends, flickers, and breaks up at the end. No three.js, no DOM. */

import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/mathx.js';
import { hashSigned } from '../weapons/look.js';

export const GHOST = {
  /** It lies over the player's car until `peel[0]` and is on its own way from `peel[1]` on (s). */
  peel: [0.35, 1.2],
  /** How far behind it its copies hang (m), and how strong they are. */
  copies: [1.5, 3],
  weak: [0.4, 0.2],
  /** Seconds it takes to break up, and into how many slices. */
  gone: 0.6,
  /** The color of the picture that breaks as it goes. */
  tint: [0.35, 0.85, 1.7],
  slices: 9,
  /** A police car this near to its middle has driven into it (m), which ends it once it has had this share of its time. */
  touch: 2.3,
  holds: 0.7,
  /** How much faster than the player's car it was it gets (m/s), so that it pulls away. */
  pull: 7,
  /** How far to the right of the player's lane it drives where there is no other lane beside it (m). */
  side: 2.8,
};

/** Its light flickers, and now and then drops for a moment. @param {number} t */
export function flickerAt(t) {
  const beat = Math.floor(t * 24);
  const h = hashSigned(beat * 37 + 11);
  return h > 0.86 ? 0.35 : 0.88 + 0.12 * h;
}

/** How far it has slipped sideways, like a bad signal (m): nothing most of the time, then for one beat. @param {number} t */
export function slipAt(t) {
  const beat = Math.floor(t * 16);
  return hashSigned(beat * 53 + 3) > 0.8 ? 0.45 * hashSigned(beat * 71 + 5) : 0;
}

/** Whether a car at (x, z) is in it. @param {{ x: number, z: number }} g @param {number} x @param {number} z */
export const drivenInto = (g, x, z) => Math.hypot(g.x - x, g.z - z) < GHOST.touch;

export class GhostPose {
  constructor() {
    this.on = false;
    this.age = 0;
    /** Seconds since it began to break up, 0 while it is whole. */
    this.gone = 0;
    this.x = 0; this.y = 0; this.z = 0;
    this.yaw = 0; this.roll = 0; this.pitch = 0;
    this.speed = 0;
  }

  /**
   * @param {number} dt @param {{ x: number, y: number, z: number, yaw: number, speed: number } | null} ghost where it drives, null once it does not
   * @param {{ x: number, y: number, z: number, yaw: number }} car the player's
   */
  step(dt, ghost, car) {
    if (ghost && (!this.on || this.gone > 0)) {
      this.on = true;
      this.age = this.gone = this.roll = this.pitch = 0;
      this.yaw = car.yaw;
      this.x = car.x; this.y = car.y; this.z = car.z;
    }
    if (!this.on) return;
    this.age += dt;
    if (!ghost) {
      this.gone += dt;
      if (this.gone >= GHOST.gone) this.on = false;
      // What is left of it drifts on.
      const d = this.speed * dt * (1 - this.gone / GHOST.gone);
      this.x += Math.sin(this.yaw) * d;
      this.z += Math.cos(this.yaw) * d;
      this.y += Math.tan(this.pitch) * d;
      return;
    }
    const k = smoothstep(GHOST.peel[0], GHOST.peel[1], this.age);
    const [y0, yaw0] = [this.y, this.yaw];
    const [px, pz] = [this.x, this.z];
    // It stays beside the player only across the road: along it, it is ahead from the start.
    this.x = lerp(car.x, ghost.x, k);
    this.z = lerp(car.z, ghost.z, k);
    this.y = lerp(car.y, damp(this.y, ghost.y, 14, dt), k);
    this.yaw += wrapAngle(car.yaw + wrapAngle(ghost.yaw - car.yaw) * k - this.yaw) * (1 - Math.exp(-9 * dt));
    this.speed = ghost.speed;
    if (dt <= 0) return;
    const rate = wrapAngle(this.yaw - yaw0) / dt;
    this.roll = damp(this.roll, clamp(rate * ghost.speed * 0.006, -0.11, 0.11), 5, dt);
    const went = Math.hypot(this.x - px, this.z - pz);
    if (went > 0.05) this.pitch = damp(this.pitch, clamp(Math.atan2(this.y - y0, went), -0.25, 0.25), 8, dt);
  }
}
