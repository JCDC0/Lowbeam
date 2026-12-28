/**
 * Spike strips that a helicopter lets fall across the road ahead (0.81.0, Jc). Pure: when they lie, whom they catch. `pursuit-view.js` draws them.
 */

import { hitSpikes } from './roadblock.js';

/** Seconds from the helicopter to the road, seconds it lies there, how many at once, and how far over or under one a car still drives past it (m). */
export const AIR_STRIP = { fall: 0.6, life: 16, most: 3, level: 2.5, lane: 3.3 };

/** @typedef {{ x: number, y: number, z: number, nx: number, nz: number, len: number, yaw: number, fromX: number, fromY: number, fromZ: number, age: number, cars: number, hit: boolean }} AirStrip */

/**
 * The strip across all lanes of one direction but the free one, or null where there is only one lane: nobody could get past.
 * @param {any[]} siblings the lanes of this direction @param {number} s @param {number} freeIndex @param {(lane: any, s: number, out: any) => any} sample
 * @returns {{ x: number, y: number, z: number, nx: number, nz: number, len: number, yaw: number } | null}
 */
export function planAirStrip(siblings, s, freeIndex, sample) {
  const lanes = siblings.filter((l) => (l.index ?? 0) !== freeIndex);
  if (siblings.length < 2 || !lanes.length) return null;
  // The free lane is an outer one, or the strip would lie across it.
  const at = lanes.map((l) => ({ ...sample(l, s, {}) }));
  const [a, b] = [at[0], at[at.length - 1]];
  const t = Math.hypot(a.tx, a.tz) || 1;
  const [tx, tz] = [a.tx / t, a.tz / t];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, nx: -tz, nz: tx, len: Math.hypot(a.x - b.x, a.z - b.z) + AIR_STRIP.lane - 0.5, yaw: Math.atan2(tx, tz) };
}

export class AirStrips {
  constructor() {
    /** @type {AirStrip[]} */
    this.list = [];
  }

  reset() {
    this.list.length = 0;
  }

  /** One leaves the helicopter. @param {{ x: number, y: number, z: number, nx: number, nz: number, len: number, yaw: number }} strip @param {{ x: number, y: number, z: number }} heli */
  drop(strip, heli) {
    if (this.list.length >= AIR_STRIP.most) this.list.shift();
    this.list.push({ ...strip, fromX: heli.x, fromY: heli.y, fromZ: heli.z, age: 0, cars: 0, hit: false });
  }

  /** @param {number} dt @param {{ x: number, y: number, z: number }} player @returns {AirStrip | null} the one the player runs over now */
  step(dt, player) {
    let over = null;
    for (const s of this.list) {
      s.age += dt;
      if (s.hit || s.age < AIR_STRIP.fall || !hitSpikes(s, player) || Math.abs(player.y - s.y) > AIR_STRIP.level) continue;
      s.hit = true;
      over = s;
    }
    this.list = this.list.filter((s) => s.age < AIR_STRIP.fall + AIR_STRIP.life);
    return over;
  }

  /** Where one is drawn: it turns level and falls faster and faster. @param {AirStrip} s @param {{ x: number, y: number, z: number }} out */
  static at(s, out) {
    const f = Math.min(1, s.age / AIR_STRIP.fall);
    out.x = s.fromX + (s.x - s.fromX) * f;
    out.y = s.fromY + (s.y - s.fromY) * f * f;
    out.z = s.fromZ + (s.z - s.fromZ) * f;
    return out;
  }
}
