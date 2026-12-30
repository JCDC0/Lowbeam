/**
 * What bends the picture: the fronts of shockwaves, EMP static rings and blasts, the jammer's, and the air a car draws in before it fires a shockwave
 * (`suck`, rings that run inward, and `pull`, all of it that is near).
 * No three.js, no DOM, no randomness.
 */

import { clamp } from '../core/mathx.js';

/** Maximum active or queued warp entries held at once; the weakest gives way. */
export const MAX_WARPS = 8;
/** Chromatic red/blue split as a share of the push. */
export const WARP_SPLIT = 0.22;

/**
 * Each kind: how long it lasts, its ring's width in meters and what that gains a meter it has run (a thin ring far off bends next to nothing in
 * the picture), how far it pushes the picture (a share of its height; above 0 what is seen is drawn toward the middle), and how much of the
 * light it gathers: a bright rim before the ring and dark air behind it.
 */
export const WARP_SPECS = {
  shockwave: { life: 1, width: 1.7, spread: 0.13, push: -0.085, light: 1, defaultSize: 22 },
  emp: { life: 0.45, width: 1.5, spread: 0.08, push: -0.045, light: 0.4, defaultSize: 16 },
  pulse: { life: 0.5, width: 1.1, spread: 0.1, push: -0.1, light: 1.2, defaultSize: 6 },
  blast: { life: 0.42, width: 1.3, spread: 0.12, push: -0.05, light: 0.7, defaultSize: 8 },
  jam: { life: 0.5, width: 2.4, spread: 0, push: 0.04, light: 0, defaultSize: 7 },
  suck: { life: 0.7, width: 1.5, spread: 0.12, push: 0.1, light: 0.8, defaultSize: 7 },
  pull: { life: 0.7, width: 2, spread: 0, push: 0.07, light: 0.35, defaultSize: 2.8 },
};

/** A shockwave's second front: how much later, thinner and weaker it is. */
export const ECHO = { delay: 0.15, width: 0.45, push: 0.55 };
/** The least radius of a front, meters. */
const START = 2.2;
/** How many rings a car draws in while it charges, each faster and stronger than the one before. */
export const GULPS = 3;

const EPS = 1e-9;

/**
 * @typedef {keyof typeof WARP_SPECS} WarpKind
 * @typedef {{ x: number, y?: number, z: number }} FollowTarget
 * @typedef {{ size?: number, follow?: FollowTarget | null, scale?: number, life?: number, wait?: number, run?: { x: number, z: number } | null }} WarpOptions
 * @typedef {{ x: number, y: number, z: number, r: number, width: number, push: number, split: number, light: number }} WarpItem
 * @typedef {{ kind: WarpKind, size: number, follow: FollowTarget | null, scale: number, thin: number, age: number, life: number, run: { x: number, z: number } | null, item: WarpItem }} WarpSlot
 */

/** How far a shockwave's front has run at `k` (0 to 1) of its life, as a share of the whole way: out fast, then ever slower. @param {number} k */
export const frontAt = (k) => 1 - (1 - clamp(k, 0, 1)) ** 2.4;

/** The share of a charge's way in that its ring is at, and how strong the charge is by then. @param {number} k 0 to 1 @returns {{ way: number, power: number }} */
export function gulpAt(k) {
  // Each gulp is shorter than the last.
  const u = clamp(k, 0, 1) ** 1.45 * GULPS;
  const n = Math.min(GULPS - 1, Math.floor(u));
  return { way: Math.min(1, u - n), power: (n + 1) / GULPS };
}

/** @param {WarpSlot} slot */
function evaluate(slot) {
  const spec = WARP_SPECS[slot.kind];
  const k = clamp(slot.age / slot.life, 0, 1);
  const { item } = slot;
  let fade = 1 - k;
  if (slot.kind === 'suck') {
    const { way, power } = gulpAt(k);
    item.r = slot.size * (1 - way);
    fade = power * Math.sin(Math.PI * Math.min(1, way * 1.15 + 0.05));
  } else if (slot.kind === 'pull') {
    // It trembles harder the nearer it is to breaking.
    item.r = slot.size * (1 - 0.45 * k);
    fade = k * k * (0.8 + 0.2 * Math.sin(70 * slot.age));
  } else if (slot.kind === 'jam') {
    item.r = slot.size * k;
    fade *= 0.6 + 0.4 * Math.sin(90 * slot.age);
  } else if (slot.kind === 'emp') {
    item.r = slot.size > EPS ? slot.size * Math.max(frontAt(k), Math.min(1, START / slot.size)) : 0;
    fade = (1 - k) ** 0.7 * (0.55 + 0.45 * Math.sin(110 * slot.age));
  } else {
    // It starts at the car's skin: inside it, it would only scramble the car.
    item.r = slot.size * Math.max(frontAt(k), Math.min(1, START / slot.size));
    fade **= 0.7;
  }
  item.width = (spec.width + spec.spread * item.r) * slot.thin;
  item.push = spec.push * slot.scale * fade;
  item.split = item.push * WARP_SPLIT;
  item.light = spec.light * Math.min(1, slot.scale) * fade;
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
   * Starts a warp at `(x, y, z)`, `wait` s from now, that moves on at `run` m/s. A shockwave has a second, thinner front behind the first.
   * @param {WarpKind} kind
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {WarpOptions} [o]
   */
  add(kind, x, y, z, o = {}) {
    const spec = WARP_SPECS[kind];
    if (!spec) return;
    const finite = (/** @type {any} */ v, /** @type {number} */ other) => (Number.isFinite(v) ? v : other);
    const f = o.follow;
    const scale = Math.max(0, finite(o.scale, 1));
    for (const echo of kind === 'shockwave' ? [false, true] : [false]) {
      this._insert({
        kind,
        size: Math.max(0, finite(o.size, spec.defaultSize)),
        follow: f || null,
        scale: scale * (echo ? ECHO.push : 1),
        thin: echo ? ECHO.width : 1,
        age: echo ? -ECHO.delay : -Math.max(0, finite(o.wait, 0)),
        run: o.run ?? null,
        life: Math.max(0.05, finite(o.life, spec.life)),
        item: { x: finite(f?.x, finite(x, 0)), y: finite(f?.y, finite(y, 0)), z: finite(f?.z, finite(z, 0)), r: 0, width: spec.width, push: 0, split: 0, light: 0 },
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
      const { follow, item } = slot;
      if (follow) {
        if (Number.isFinite(follow.x)) item.x = follow.x;
        if (Number.isFinite(follow.y)) item.y = /** @type {number} */ (follow.y);
        if (Number.isFinite(follow.z)) item.z = follow.z;
      } else if (slot.run) {
        item.x += slot.run.x * stepDt;
        item.z += slot.run.z * stepDt;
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
    const strength = (/** @type {WarpSlot} */ s) => Math.abs(WARP_SPECS[s.kind].push) * s.scale * (1 - clamp(s.age / s.life, 0, 1));
    let weakest = 0;
    for (let i = 1; i < this._slots.length; i++) if (strength(this._slots[i]) < strength(this._slots[weakest])) weakest = i;
    if (strength(slot) >= strength(this._slots[weakest])) this._slots[weakest] = slot;
  }

  _sync() {
    let out = 0;
    for (let i = 0; i < this._slots.length; i++) {
      const slot = this._slots[i];
      if (slot.age < 0) continue;
      evaluate(slot);
      this.list[out++] = slot.item;
    }
    this.list.length = out;
  }
}
