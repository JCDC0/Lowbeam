/**
 * Pure inertial HUD motion model: a slow sway to the side in bends, heavy-turning tremble,
 * crash shake and scale punch, and rough-ground vibration. All linear outputs are
 * authored for 720 vertical lines and scaled to the viewport height in `Hud.motion`.
 */

import { clamp } from '../core/mathx.js';

/** The sway is to the side only, small and slow (Jc): up, down and tilting made the HUD look fixed to a windshield. */
export const LAG_HZ = 1.5;
export const LAG_DAMP = 0.85;
export const LAG_X_PER_G = -4;
export const LAG_MAX_PX = 6;

export const TURN_G0 = 0.8;
export const TURN_G1 = 1.4;
export const TURN_MAX_PX = 2.2;
export const TURN_HZ = 17;

export const HIT_MIN = 2;
export const HIT_SPAN = 14;
export const HIT_PX = 16;
export const HIT_DEG = 3;
export const HIT_HZ = 22;
export const HIT_TAU = 0.28;
export const HIT_SCALE = 0.07;

export const ROUGH_PX = 1.2;
export const ROUGH_HZ = 26;
export const ROUGH_MIN_SPEED = 5;

const LAG_W = 2 * Math.PI * LAG_HZ;
const TURN_W = 2 * Math.PI * TURN_HZ;
const HIT_W = 2 * Math.PI * HIT_HZ;
const ROUGH_W = 2 * Math.PI * ROUGH_HZ;

const PARTS = {
  cluster: { lag: 1.0, hit: 1.0, vibe: 1, hitPhase: 0.3, hitRollPhase: 0.9, turnPhase: 0.0, roughPhase: 0.4 },
  map: { lag: 0.85, hit: 1.0, vibe: 1, hitPhase: 2.4, hitRollPhase: 3.0, turnPhase: 1.9, roughPhase: 2.1 },
  skills: { lag: 0.92, hit: 1.0, vibe: 1, hitPhase: 1.3, hitRollPhase: 1.9, turnPhase: 0.9, roughPhase: 1.2 },
  // The texts (time, places, bounty, banners) go along but stay readable.
  rest: { lag: 0.6, hit: 0.35, vibe: 0.25, hitPhase: 4.2, hitRollPhase: 4.9, turnPhase: 3.1, roughPhase: 3.3 },
};

const ZERO = { x: 0, y: 0, roll: 0, scale: 1 };
const EPS = 1e-4;

/** @param {number} v */
const finite = (v) => (Number.isFinite(v) ? v : 0);

export class HudMotion {
  constructor() {
    this.lx = 0;
    this.lvx = 0;
    this.hitAmp = 0;
    this.hitClock = 0;
    this.turnAmp = 0;
    this.turnClock = 0;
    this.roughAmp = 0;
    this.roughClock = 0;
  }

  /**
   * Advances the motion state by `dt` seconds.
   * @param {number} dt
   * @param {{ lat?: number, hit?: number, rough?: number, speed?: number }} [input]
   */
  step(dt, input = {}) {
    const stepDt = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.25) : 0;
    const lat = finite(input.lat ?? 0);
    const hit = finite(input.hit ?? 0);
    const rough = clamp(finite(input.rough ?? 0), 0, 1);
    const speed = Math.max(0, finite(input.speed ?? 0));

    const tx = clamp(lat * LAG_X_PER_G, -LAG_MAX_PX, LAG_MAX_PX);

    if (hit > HIT_MIN) {
      const k = Math.min(1, (hit - HIT_MIN) / HIT_SPAN);
      if (k >= this.hitAmp) {
        this.hitAmp = k;
        this.hitClock = 0;
      }
    }

    if (stepDt > 0) {
      const n = Math.max(1, Math.ceil(stepDt * 240));
      const h = stepDt / n;
      const w2 = LAG_W * LAG_W;
      const damp = 2 * LAG_DAMP * LAG_W;
      for (let i = 0; i < n; i++) {
        this.lvx += (w2 * (tx - this.lx) - damp * this.lvx) * h;
        this.lx += this.lvx * h;
      }
      this.lx = clamp(this.lx, -LAG_MAX_PX, LAG_MAX_PX);
      if (tx === 0 && Math.abs(this.lx) < EPS && Math.abs(this.lvx) < EPS) {
        this.lx = 0;
        this.lvx = 0;
      }

      if (this.hitAmp > 0) {
        this.hitAmp *= Math.exp(-stepDt / HIT_TAU);
        this.hitClock = (this.hitClock + stepDt) % 10;
        if (this.hitAmp < EPS) {
          this.hitAmp = 0;
          this.hitClock = 0;
        }
      }
    }

    const turnK = clamp((Math.abs(lat) - TURN_G0) / (TURN_G1 - TURN_G0), 0, 1);
    this.turnAmp = turnK * TURN_MAX_PX;
    if (this.turnAmp > 0) this.turnClock = (this.turnClock + stepDt) % 10;
    else this.turnClock = 0;

    this.roughAmp = speed >= ROUGH_MIN_SPEED ? rough * ROUGH_PX : 0;
    if (this.roughAmp > 0) this.roughClock = (this.roughClock + stepDt) % 10;
    else this.roughClock = 0;
  }

  /**
   * Current displacement in 720-line pixels, degrees, and scale for one HUD part.
   * @param {'cluster' | 'map' | 'skills' | 'rest'} part
   * @returns {{ x: number, y: number, roll: number, scale: number }}
   */
  get(part) {
    const p = PARTS[part];
    if (!p) return { ...ZERO };

    let x = this.lx * p.lag;
    let y = 0;
    let roll = 0;
    let scale = 1;

    if (this.hitAmp > 0) {
      const ha = this.hitAmp * p.hit;
      const ang = HIT_W * this.hitClock + p.hitPhase;
      x += Math.cos(ang) * HIT_PX * ha;
      y += Math.sin(ang) * HIT_PX * ha;
      roll += Math.sin(HIT_W * this.hitClock + p.hitRollPhase) * HIT_DEG * ha;
      scale += HIT_SCALE * ha;
    }

    if (this.turnAmp > 0) {
      const ang = TURN_W * this.turnClock + p.turnPhase;
      x += Math.cos(ang) * this.turnAmp * p.vibe;
    }

    if (this.roughAmp > 0) {
      const ang = ROUGH_W * this.roughClock + p.roughPhase;
      x += Math.cos(ang) * this.roughAmp * p.vibe;
      y += Math.sin(ang) * this.roughAmp * p.vibe;
    }

    return {
      x: x === 0 ? 0 : x,
      y: y === 0 ? 0 : y,
      roll: roll === 0 ? 0 : roll,
      scale: scale === 1 ? 1 : scale,
    };
  }
}
