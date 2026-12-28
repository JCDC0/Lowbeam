/**
 * Oil slicks spilled on the road. Pure, no three.js or DOM.
 *
 * A 6 m spatial grid accelerates `at(x, z, y)`. Splashes close enough to an
 * existing slick merge into it and grow its radius instead of piling up decals.
 * Slicks age out over `OIL.life` seconds, thinning to nothing over the last
 * `OIL.dry` seconds.
 */

/** @type {{ max: number, life: number, dry: number, merge: number }} */
export const OIL = { max: 340, life: 55, dry: 12, merge: 0.6 };

const CELL = 6;
const R_MIN = 0.3;
const R_MAX = 3.2;
const Y_REACH = 1.5;
const HOLD = 1.1;
const GRID_BIAS = 32768;
const GRID_STRIDE = 65536;

/**
 * @typedef {{
 *   x: number, y: number, z: number, r: number,
 *   amount: number, age: number, seed: number, strength: number, hold: number, by?: 'player' | 'racer'
 * }} OilSlick
 */

/** @param {number} cx @param {number} cz */
function cellKey(cx, cz) {
  return (cx + GRID_BIAS) * GRID_STRIDE + (cz + GRID_BIAS);
}

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Smooth fade from 0 at edge to 1 inside the inner 65% of the slick. @param {number} t */
function edgeFalloff(t) {
  if (t >= 0.35) return 1;
  const u = t / 0.35;
  return u * u * (3 - 2 * u);
}

/** Dry-out factor over the last `OIL.dry` seconds. @param {number} age */
export function oilDryFactor(age) {
  const left = OIL.life - age;
  if (left <= 0) return 0;
  if (left >= OIL.dry) return 1;
  return left / OIL.dry;
}

export class OilSlicks {
  constructor() {
    /** @type {OilSlick[]} */
    this._list = [];
    /** @type {Map<number, OilSlick[]>} */
    this._grid = new Map();
    this.version = 0;
    /** Seconds the tires stay oily after what `at` found last, 0 for nothing: a second for a drip from an exhaust, a little more for a spill, much more for OIL TRAIL. */
    this.held = 0;
    /** Who laid the strongest slick returned by the last `at` call. @type {'' | 'player' | 'racer'} */
    this.by = '';
    this._seed = 0x51a7b3c9;
  }

  /** @returns {OilSlick[]} */
  get list() {
    return this._list;
  }

  _rand() {
    this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  /** @param {OilSlick} s */
  _indexAdd(s) {
    const x0 = Math.floor((s.x - s.r) / CELL);
    const x1 = Math.floor((s.x + s.r) / CELL);
    const z0 = Math.floor((s.z - s.r) / CELL);
    const z1 = Math.floor((s.z + s.r) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz);
        let bucket = this._grid.get(k);
        if (!bucket) {
          bucket = [];
          this._grid.set(k, bucket);
        }
        bucket.push(s);
      }
    }
  }

  /** @param {OilSlick} s */
  _indexRemove(s) {
    const x0 = Math.floor((s.x - s.r) / CELL);
    const x1 = Math.floor((s.x + s.r) / CELL);
    const z0 = Math.floor((s.z - s.r) / CELL);
    const z1 = Math.floor((s.z + s.r) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz);
        const bucket = this._grid.get(k);
        if (!bucket) continue;
        const idx = bucket.indexOf(s);
        if (idx >= 0) {
          bucket[idx] = bucket[bucket.length - 1];
          bucket.pop();
          if (bucket.length === 0) this._grid.delete(k);
        }
      }
    }
  }

  /**
   * Adds an oil splash of radius `r` (clamped to 0.3..2.6 m). If an existing slick
   * lies within `OIL.merge` of the radius, that slick grows and refreshes instead.
   * @param {number} x @param {number} y @param {number} z @param {number} r @param {number} [amount] @param {number} [hold] seconds the tires stay oily
   * @param {'player' | 'racer'} [by]
   * @returns {OilSlick | null}
   */
  drop(x, y, z, r, amount = 1, hold = HOLD, by = 'player') {
    if (amount <= 0 || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    const rad = clamp(r, R_MIN, R_MAX);
    const amt = clamp(amount, 0, 1);

    const x0 = Math.floor((x - rad) / CELL);
    const x1 = Math.floor((x + rad) / CELL);
    const z0 = Math.floor((z - rad) / CELL);
    const z1 = Math.floor((z + rad) / CELL);

    /** @type {OilSlick | null} */
    let best = null;
    let bestD = Infinity;
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this._grid.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          if (Math.abs(s.y - y) > Y_REACH) continue;
          const d = Math.hypot(s.x - x, s.z - z);
          const reach = Math.max(s.r, rad) * OIL.merge;
          if (d <= reach && d < bestD) {
            best = s;
            bestD = d;
          }
        }
      }
    }

    if (best) {
      this._indexRemove(best);
      const hi = Math.max(best.r, rad);
      const lo = Math.min(best.r, rad);
      best.r = Math.min(R_MAX, Math.hypot(hi, lo * 0.45));
      best.amount = Math.min(1, best.amount + amt * 0.5);
      best.age = 0;
      best.hold = Math.max(best.hold, hold);
      if (by === 'player') best.by = 'player';
      best.strength = best.amount;
      this._indexAdd(best);
      this.version++;
      return best;
    }

    if (this._list.length >= OIL.max) {
      let oldestIdx = 0;
      let oldestAge = this._list[0].age;
      for (let i = 1; i < this._list.length; i++) {
        if (this._list[i].age > oldestAge) {
          oldestAge = this._list[i].age;
          oldestIdx = i;
        }
      }
      const evicted = this._list[oldestIdx];
      this._indexRemove(evicted);
      this._list[oldestIdx] = this._list[this._list.length - 1];
      this._list.pop();
    }

    /** @type {OilSlick} */
    const slick = {
      x,
      y,
      z,
      r: rad,
      amount: amt,
      age: 0,
      seed: this._rand() * 100,
      strength: amt,
      hold,
      by,
    };
    this._list.push(slick);
    this._indexAdd(slick);
    this.version++;
    return slick;
  }

  /**
   * How much oil lies under `(x, z)` at height `y` (within 1.5 m), 0 to 1.
   * @param {number} x @param {number} z @param {number} [y]
   */
  at(x, z, y = 0) {
    this.held = 0;
    this.by = '';
    const bucket = this._grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!bucket) return 0;
    let out = 0;
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i];
      if (Math.abs(s.y - y) > Y_REACH) continue;
      const d = Math.hypot(x - s.x, z - s.z);
      if (d >= s.r) continue;
      const dry = oilDryFactor(s.age);
      if (dry <= 0) continue;
      const v = s.amount * dry * edgeFalloff(1 - d / s.r);
      if (v > out) out = v;
      if (v > 0.2 && s.hold > this.held) {
        this.held = s.hold;
        this.by = s.by ?? 'player';
      }
    }
    return out > 1 ? 1 : out;
  }

  /** Ages every slick and drops those past `OIL.life`. @param {number} dt */
  step(dt) {
    if (dt <= 0) return;
    let changed = false;
    for (let i = this._list.length - 1; i >= 0; i--) {
      const s = this._list[i];
      s.age += dt;
      if (s.age >= OIL.life) {
        this._indexRemove(s);
        this._list[i] = this._list[this._list.length - 1];
        this._list.pop();
        changed = true;
      } else {
        s.strength = s.amount * oilDryFactor(s.age);
      }
    }
    if (changed) this.version++;
  }

  clear() {
    if (this._list.length === 0) return;
    this._list.length = 0;
    this._grid.clear();
    this.version++;
  }
}
