/**
 * What the hills hide. A frustum leaves out what is beside the camera; behind a ridge everything is still drawn and then painted over. So once
 * round the eye the land's skyline is kept, by how far off it is: how steeply one must look up to see over all the land up to there. Whatever
 * has its top under that line is out of sight. Pure.
 */

/** Sectors round the eye, the first distance looked at and how many there are, each `GROWTH` times the last: 40 m to 1,570 m. */
const SECTORS = 180;
const FIRST = 40;
const STEPS = 28;
const GROWTH = 1.1456;
/** The land counts as this much lower than it is, meters, for what lies between two looks. */
const SLACK = 3;
/** A quarter of the sectors is looked at a frame, all of them after a jump of this many meters. */
const SHARE = 4;
const JUMP = 25;
/** Nothing nearer than this is ever taken for hidden, meters: it may still throw its shadow into the picture. */
const NEAREST = 330;

const DISTANCES = Array.from({ length: STEPS }, (_, k) => FIRST * GROWTH ** k);

export class Horizon {
  /** @param {(x: number, z: number) => number} land the height of the ground */
  constructor(land) {
    this.land = land;
    /** For each sector, by step: the steepest rise from the eye to any land up to there. */
    this.rise = new Float32Array(SECTORS * STEPS).fill(-Infinity);
    this.eye = { x: Infinity, y: 0, z: 0 };
    this.at = { x: Infinity, z: 0 };
    this.turn = 0;
  }

  /** @param {{ x: number, y: number, z: number }} eye @returns {boolean} whether all sectors were refreshed */
  update(eye) {
    const all = Math.hypot(eye.x - this.at.x, eye.z - this.at.z) > JUMP || Math.abs(eye.y - this.eye.y) > 4;
    this.at = { x: eye.x, z: eye.z };
    this.eye = { x: eye.x, y: eye.y, z: eye.z };
    this.turn = (this.turn + 1) % SHARE;
    for (let s = all ? 0 : this.turn; s < SECTORS; s += all ? 1 : SHARE) {
      const a = (s / SECTORS) * Math.PI * 2;
      const [dx, dz] = [Math.sin(a), Math.cos(a)];
      let top = -Infinity;
      for (let k = 0; k < STEPS; k++) {
        const d = DISTANCES[k];
        top = Math.max(top, (this.land(eye.x + dx * d, eye.z + dz * d) - SLACK - eye.y) / d);
        this.rise[s * STEPS + k] = top;
      }
    }
    return all;
  }

  /**
   * Whether the land hides everything within `radius` of (x, z) up to the height `top`.
   * @param {number} x @param {number} z @param {number} radius @param {number} top
   */
  hides(x, z, radius, top) {
    const dx = x - this.eye.x;
    const dz = z - this.eye.z;
    const d = Math.hypot(dx, dz);
    const near = d - radius;
    if (near < NEAREST) return false;
    // The land a step short of it: what stands on a slope is not hidden by the slope.
    const k = Math.floor(Math.log(near / FIRST) / Math.log(GROWTH)) - 1;
    const step = Math.min(STEPS - 1, k);
    const up = top - this.eye.y;
    const rise = up / (up > 0 ? near : d + radius);
    const mid = (Math.atan2(dx, dz) / (Math.PI * 2)) * SECTORS;
    const half = (Math.asin(Math.min(1, radius / d)) / (Math.PI * 2)) * SECTORS;
    for (let s = Math.floor(mid - half); s <= Math.ceil(mid + half); s++) {
      if (rise >= this.rise[(((s % SECTORS) + SECTORS) % SECTORS) * STEPS + step]) return false;
    }
    return true;
  }
}
