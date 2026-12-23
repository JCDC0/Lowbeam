/**
 * What the player sees and feels of a hit: the picture bulges like a fisheye lens and rings out, and the
 * camera shakes, both by how hard the hit was. Pure: `cameras.js` and `stage.js` apply the numbers.
 */

/** Change of speed (m/s) where a hit starts to show, and where it shows in full. */
export const HIT_RANGE = [1.5, 17];
/** The strongest bulge: how much nearer the middle of the picture comes. */
export const LENS_MAX = 0.42;

/** How severe a hit is, 0 to 1. @param {number} hit m/s */
export function severity(hit) {
  const t = Math.max(0, Math.min(1, (hit - HIT_RANGE[0]) / (HIT_RANGE[1] - HIT_RANGE[0])));
  return t ** 0.8;
}

const LENS = { w: 26, z: 0.24 };
/** A spring kicked with speed v peaks at about v / w times this. */
const PEAK = Math.exp((-LENS.z / Math.sqrt(1 - LENS.z * LENS.z)) * Math.acos(LENS.z));

export class Impact {
  constructor() {
    this.lens = 0;
    this.v = 0;
    /** 0 to 1; the shake goes by its square, so a tap hardly moves the camera. */
    this.trauma = 0;
    this.clock = 0;
  }

  /** @param {number} hit m/s */
  hit(hit) {
    const k = severity(hit);
    if (k <= 0) return;
    this.v = Math.max(this.v, (k * LENS_MAX * LENS.w) / PEAK);
    this.trauma = Math.min(1, Math.max(this.trauma, 0.25 + 0.75 * k));
  }

  /** @param {number} dt */
  step(dt) {
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-LENS.w * LENS.w * this.lens - 2 * LENS.z * LENS.w * this.v) * h;
      this.lens += this.v * h;
    }
    if (Math.abs(this.lens) < 1e-4 && Math.abs(this.v) < 1e-3) this.lens = this.v = 0;
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.clock += dt;
  }

  /** The camera's offset now: meters sideways and up, and radians of roll. */
  shake() {
    const k = this.trauma * this.trauma;
    const t = this.clock * 2 * Math.PI;
    return {
      x: k * 0.11 * (Math.sin(t * 13.1) + 0.6 * Math.sin(t * 21.7 + 1.3)),
      y: k * 0.13 * (Math.sin(t * 15.3 + 2.1) + 0.6 * Math.sin(t * 24.1)),
      roll: k * 0.035 * Math.sin(t * 9.7 + 0.8),
    };
  }
}
