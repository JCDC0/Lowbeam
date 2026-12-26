/**
 * Pure screen-warp state for shockwaves, EMP hits, mines and implosions.
 * No three.js, no DOM, no randomness.
 */

import { clamp } from '../core/mathx.js';

/** Maximum active or queued warp entries held at once; the weakest gives way. */
export const MAX_WARPS = 6;
/** Chromatic red/blue split as a share of the radial push. */
export const WARP_SPLIT = 0.35;

/** Timing, width, size and push rules per warp kind. */
export const WARP_SPECS = {
  shockwave: { life: 0.75, width: 3.2, push: 0.065, defaultSize: 22, echoDelay: 0.12, echoScale: 0.5 },
  emp: { life: 0.5, width: 2.4, push: 0.04, defaultSize: 7 },
  mine: { life: 0.6, width: 2.6, push: 0.05, defaultSize: 6 },
  implode: { life: 0.22, width: 2, push: -0.03, defaultSize: 5 },
};

/** How much wider a shockwave's ring gets a meter it has run: a thin one far off bends next to nothing in the picture. */
export const SPREAD = 0.25;

const EPS = 1e-9;

/**
 * @typedef {'shockwave' | 'emp' | 'mine' | 'implode'} WarpKind
 * @typedef {{ x: number, y?: number, z: number }} FollowTarget
 * @typedef {{ size?: number, follow?: FollowTarget | null, scale?: number }} WarpOptions
 * @typedef {{ x: number, y: number, z: number, r: number, width: number, push: number, split: number }} WarpItem
 * @typedef {{
 *   kind: WarpKind,
 *   x: number, y: number, z: number,
 *   size: number,
 *   follow: FollowTarget | null,
 *   scale: number,
 *   age: number,
 *   life: number,
 *   width: number,
 *   basePush: number,
 * }} WarpSlot
 */

/** @param {WarpSlot} slot @returns {number} */
function slotStrength(slot) {
  const k = clamp(Math.max(0, slot.age) / slot.life, 0, 1);
  const base = Math.abs(slot.basePush * slot.scale);
  if (slot.kind === 'shockwave') return base * Math.pow(1 - k, 1.3);
  if (slot.kind === 'emp') return base * (1 - k);
  if (slot.kind === 'mine') return base * Math.pow(1 - k, 1.5);
  return base;
}

/** @param {WarpSlot} slot @returns {WarpItem} */
function evalSlot(slot) {
  const k = clamp(slot.age / slot.life, 0, 1);
  let r = 0;
  let push = 0;
  if (slot.kind === 'shockwave') {
    r = slot.size * (1 - Math.pow(1 - k, 2.2));
    push = slot.basePush * slot.scale * Math.pow(1 - k, 1.3);
  } else if (slot.kind === 'emp') {
    r = WARP_SPECS.emp.defaultSize * k;
    push = slot.basePush * slot.scale * (1 - k) * (0.6 + 0.4 * Math.sin(90 * slot.age));
  } else if (slot.kind === 'mine') {
    r = slot.size * k;
    push = slot.basePush * slot.scale * Math.pow(1 - k, 1.5);
  } else {
    r = WARP_SPECS.implode.defaultSize * (1 - k);
    push = slot.basePush * slot.scale;
  }
  return {
    x: slot.x,
    y: slot.y,
    z: slot.z,
    r,
    width: slot.width + (slot.kind === 'shockwave' ? SPREAD * r : 0),
    push,
    split: push * WARP_SPLIT,
  };
}

/** Holds at most `MAX_WARPS` screen warps and evaluates their shader list each frame. */
export class Warps {
  constructor() {
    /** @type {WarpSlot[]} */
    this._slots = [];
    /** @type {WarpItem[]} */
    this.list = [];
  }

  /**
   * Queues a warp at `(x, y, z)`. Shockwaves add a second echo ring 0.12 s behind at half push.
   * @param {WarpKind} kind
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {WarpOptions} [o]
   */
  add(kind, x, y, z, o = {}) {
    const spec = WARP_SPECS[kind];
    if (!spec) return;
    const scale = Number.isFinite(o.scale) ? Math.max(0, o.scale) : 1;
    const follow = o.follow || null;
    const wx = follow && Number.isFinite(follow.x) ? follow.x : (Number.isFinite(x) ? x : 0);
    const wy = follow && Number.isFinite(follow.y) ? follow.y : (Number.isFinite(y) ? y : 0);
    const wz = follow && Number.isFinite(follow.z) ? follow.z : (Number.isFinite(z) ? z : 0);
    const size = Number.isFinite(o.size) ? Math.max(0, o.size) : spec.defaultSize;
    this._insert({
      kind,
      x: wx,
      y: wy,
      z: wz,
      size,
      follow,
      scale,
      age: 0,
      life: spec.life,
      width: spec.width,
      basePush: spec.push,
    });
    if (kind === 'shockwave') {
      this._insert({
        kind,
        x: wx,
        y: wy,
        z: wz,
        size,
        follow,
        scale: scale * WARP_SPECS.shockwave.echoScale,
        age: -WARP_SPECS.shockwave.echoDelay,
        life: spec.life,
        width: spec.width,
        basePush: spec.push,
      });
    }
    this._sync();
  }

  /**
   * Advances all warps by `dt` seconds, follows attached objects and drops expired entries.
   * @param {number} dt
   */
  step(dt) {
    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    let write = 0;
    for (let i = 0; i < this._slots.length; i++) {
      const slot = this._slots[i];
      slot.age += stepDt;
      if (slot.age + EPS >= slot.life) continue;
      if (slot.follow) {
        if (Number.isFinite(slot.follow.x)) slot.x = slot.follow.x;
        if (Number.isFinite(slot.follow.y)) slot.y = slot.follow.y;
        if (Number.isFinite(slot.follow.z)) slot.z = slot.follow.z;
      }
      this._slots[write++] = slot;
    }
    this._slots.length = write;
    this._sync();
  }

  /** Removes every active and queued warp. */
  clear() {
    this._slots.length = 0;
    this.list.length = 0;
  }

  /** @param {WarpSlot} slot */
  _insert(slot) {
    if (this._slots.length < MAX_WARPS) {
      this._slots.push(slot);
      return;
    }
    let weakestIdx = 0;
    let weakestVal = slotStrength(this._slots[0]);
    for (let i = 1; i < this._slots.length; i++) {
      const v = slotStrength(this._slots[i]);
      if (v < weakestVal) {
        weakestVal = v;
        weakestIdx = i;
      }
    }
    if (slotStrength(slot) >= weakestVal) {
      this._slots[weakestIdx] = slot;
    }
  }

  _sync() {
    let out = 0;
    for (let i = 0; i < this._slots.length; i++) {
      const slot = this._slots[i];
      if (slot.age < 0) continue;
      this.list[out++] = evalSlot(slot);
    }
    this.list.length = out;
  }
}
