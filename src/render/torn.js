/**
 * Where an EMP breaks the picture (`POST_FRAG` in stage.js draws it): balls of interference round the cars it hit, the air a filament runs
 * through, and the whole picture when it is the player's own car.
 * No three.js, no DOM, no randomness.
 */

import { clamp, smoothstep } from '../core/mathx.js';
import { hashSigned } from '../weapons/look.js';

/** At most this many places at once; the weakest gives way. */
export const MAX_TORN = 8;
export const TORN = {
  /** A ball: its radius (m), how long it takes to open and how long it is at its strongest (s). */
  radius: 4, opens: 0.09, strong: 0.5,
  /** What is left while the car stalls: how strong at most, and how often it changes a second. */
  after: 0.42, hz: 13,
  /** The whole picture: torn for so long, a few lines until then (s). */
  whole: 0.25, lines: 1.3,
  /** The whole picture as the player's own EMP strikes: how much of it at most, and for how long (s). */
  jolt: 0.34, jolted: 0.16,
  /** The pattern jumps so often a second. */
  step: 20,
};

/** From -1 to 1, another one for each beat of `hz`. @param {number} age @param {number} hz @param {number} seed */
const beat = (age, hz, seed) => hashSigned(Math.floor(age * hz) * 131 + seed);

/** How strong the interference round a car is, `age` seconds after the hit, on a car that stalls for `stall`. @param {number} age @param {number} stall @param {number} [seed] */
export function tornAt(age, stall, seed = 0) {
  if (age < 0 || age >= Math.max(stall, TORN.strong)) return 0;
  if (age < TORN.strong) return 1 - 0.4 * (age / TORN.strong) ** 2;
  const b = beat(age, TORN.hz, seed);
  return b < -0.1 ? 0 : TORN.after * (0.55 + 0.45 * b);
}

/** How far the ball has opened, 0 to 1. @param {number} age */
export const openAt = (age) => 0.3 + 0.7 * smoothstep(0, TORN.opens, age);

/** How broken the whole picture is after a hit on the player. @param {number} age @param {number} stall */
export function wholeAt(age, stall) {
  if (age < 0 || age >= Math.max(TORN.whole, Math.min(stall, TORN.lines))) return 0;
  if (age < TORN.whole) return 1 - 0.5 * (age / TORN.whole);
  return beat(age, 11, 5) > 0.1 ? 0.13 : 0;
}

/**
 * @typedef {{ x: number, y?: number, z: number }} Place
 * @typedef {{ x: number, y: number, z: number, r: number, bx: number, by: number, bz: number, power: number, tint: readonly number[] }} TornItem
 * @typedef {{ item: TornItem, on: boolean, line: boolean, follow: Place | null, lift: number, r: number, age: number, life: number, scale: number, seed: number }} TornSlot
 */

const WHITE = [1, 1, 1];

export class Torn {
  constructor() {
    /** @type {TornSlot[]} */
    this._slots = Array.from({ length: MAX_TORN }, (_, i) => ({
      item: { x: 0, y: 0, z: 0, r: 1, bx: 0, by: 0, bz: 0, power: 0, tint: WHITE },
      on: false, line: false, follow: null, lift: 0, r: 1, age: 0, life: 0, scale: 1, seed: i * 977,
    }));
    /** What the picture has to show now. @type {TornItem[]} */
    this.list = [];
    /** How broken all of it is, 0 to 1, and in what color. */
    this.whole = 0;
    /** @type {readonly number[]} */
    this.tint = WHITE;
    /** Changes with each jump of the pattern. */
    this.beat = 0;
    this._clock = 0;
    this._hitAge = Infinity;
    this._hitStall = 0;
    this._joltAge = Infinity;
  }

  /** @returns {TornSlot} */
  _take() {
    let weakest = this._slots[0];
    for (const s of this._slots) {
      if (!s.on) return s;
      if (s.item.power < weakest.item.power) weakest = s;
    }
    return weakest;
  }

  /**
   * Interference round a car that was hit. A second hit on the same car starts it again.
   * @param {Place} at @param {{ follow?: Place | null, stall?: number, tint?: readonly number[], scale?: number, lift?: number }} [o] `lift` from its foot to its middle
   */
  ball(at, { follow = null, stall = 1, tint = WHITE, scale = 1, lift = 0.7 } = {}) {
    const s = this._slots.find((o) => o.on && !o.line && follow && o.follow === follow) ?? this._take();
    Object.assign(s, { on: true, line: false, follow, lift, r: TORN.radius * scale, age: 0, life: Math.max(stall, TORN.strong), scale });
    Object.assign(s.item, { x: at.x, y: (at.y ?? 0) + lift, z: at.z, tint });
    this._show(s);
  }

  /** The torn air along a filament. The caller moves its ends (`item`). @param {number} life @param {readonly number[]} tint @param {number} [r] @returns {TornItem} */
  line(life, tint, r = 0.7) {
    const s = this._take();
    Object.assign(s, { on: true, line: true, follow: null, r, age: 0, life, scale: 1 });
    s.item.tint = tint;
    s.item.power = 0;
    return s.item;
  }

  /** The player's own car is hit. @param {readonly number[]} tint @param {number} stall */
  hit(tint, stall) {
    this.tint = tint;
    this._hitAge = 0;
    this._hitStall = stall;
  }

  /** One of the player's own strikes: the picture jumps with it. @param {readonly number[]} tint */
  jolt(tint) {
    this._joltAge = 0;
    if (this._hitAge > this._hitStall) this.tint = tint;
  }

  /** @param {TornSlot} s */
  _show(s) {
    const { item } = s;
    if (s.line) {
      item.r = s.r;
      item.power = 0.8 * (1 - 0.6 * (s.age / s.life));
      return;
    }
    if (s.follow) {
      item.x = s.follow.x;
      item.y = (s.follow.y ?? item.y - s.lift) + s.lift;
      item.z = s.follow.z;
    }
    item.bx = item.x;
    item.by = item.y;
    item.bz = item.z;
    item.r = s.r * openAt(s.age) * (s.age < TORN.strong ? 1 : 0.8);
    item.power = tornAt(s.age, s.life, s.seed);
  }

  /** @param {number} dt seconds */
  step(dt) {
    const d = dt > 0 ? dt : 0;
    this._clock += d;
    this.beat = Math.floor(this._clock * TORN.step) % 997;
    this._hitAge += d;
    this._joltAge += d;
    this.whole = clamp(Math.max(wholeAt(this._hitAge, this._hitStall), TORN.jolt * (1 - this._joltAge / TORN.jolted)), 0, 1);
    this.list.length = 0;
    for (const s of this._slots) {
      if (!s.on) continue;
      s.age += d;
      if (s.age >= s.life) {
        s.on = false;
        s.follow = null;
        s.item.power = 0;
        continue;
      }
      this._show(s);
      if (s.item.power > 0) this.list.push(s.item);
    }
  }

  clear() {
    for (const s of this._slots) {
      s.on = false;
      s.follow = null;
      s.item.power = 0;
    }
    this.list.length = 0;
    this._hitAge = this._joltAge = Infinity;
    this.whole = 0;
  }
}
