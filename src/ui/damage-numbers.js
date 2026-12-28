/**
 * Floating hit-point numbers and TOTALED callouts over police cars and racers the player hurts.
 * Pure rules: no three.js, no DOM, zero per-frame allocations once constructed.
 */

import { clamp } from '../core/mathx.js';

/** Maximum callouts alive at once. */
export const MAX_NUMBERS = 12;
/** Seconds within which repeated hits on the same car add up in one number. */
export const MERGE_WINDOW = 0.4;
/** Lifetime of a numeric damage readout (s). */
export const NUMBER_LIFE = 0.95;
/** Lifetime of a TOTALED callout (s). */
export const TOTALED_LIFE = 1.45;
/** Vertical separation above the car roof when TOTALED joins the killing hit number (m). */
const TOTALED_LIFT = 0.65;

/**
 * @typedef {{ id: number, x: number, y: number, z: number, amount: number, totaled?: boolean }} DamageEvent
 * @typedef {{
 *   active: boolean,
 *   id: number,
 *   totaled: boolean,
 *   amount: number,
 *   x: number,
 *   y: number,
 *   z: number,
 *   age: number,
 *   lastHit: number,
 *   life: number,
 *   rise: number,
 *   size: number,
 *   color: string,
 *   rim: string,
 *   shadow: string,
 *   text: string,
 *   tier: number,
 *   pop: number,
 *   offsetX: number,
 * }} DamageSlot
 * @typedef {{
 *   x: number,
 *   y: number,
 *   size: number,
 *   scale: number,
 *   alpha: number,
 *   color: string,
 *   rim: string,
 *   shadow: string,
 *   text: string,
 *   totaled: boolean,
 *   tier: number,
 * }} DrawnDamage
 */

/**
 * Visual tier for a hit-point amount (720-line pixel size, colors, rise height in meters, lifetime).
 * @param {number} amount
 * @param {boolean} [totaled]
 */
export function damageStyle(amount, totaled = false) {
  if (totaled) {
    return { size: 30, color: '#ff3b2f', rim: '#ffe07a', shadow: '#160404', rise: 2.35, life: TOTALED_LIFE, text: 'TOTALED', tier: 4 };
  }
  const n = Math.max(1, Math.round(amount));
  if (n >= 100) return { size: 28, color: '#ff4230', rim: '#ffd36b', shadow: '#180504', rise: 1.9, life: NUMBER_LIFE, text: String(n), tier: 3 };
  if (n >= 55) return { size: 23, color: '#ff962e', rim: '#fff0b3', shadow: '#180c04', rise: 1.65, life: NUMBER_LIFE, text: String(n), tier: 2 };
  if (n >= 25) return { size: 19, color: '#ffd34d', rim: '#ffffff', shadow: '#181104', rise: 1.45, life: NUMBER_LIFE, text: String(n), tier: 1 };
  return { size: 15, color: '#eef2f7', rim: '#c7d2e0', shadow: '#0b0e14', rise: 1.25, life: NUMBER_LIFE, text: String(n), tier: 0 };
}

/** @returns {DamageSlot} */
function emptySlot() {
  return {
    active: false, id: 0, totaled: false, amount: 0,
    x: 0, y: 0, z: 0, age: 0, lastHit: -Infinity,
    life: NUMBER_LIFE, rise: 1.25, size: 15,
    color: '#eef2f7', rim: '#c7d2e0', shadow: '#0b0e14', text: '', tier: 0,
    pop: 0, offsetX: 0,
  };
}

/** @returns {DrawnDamage} */
function emptyDraw() {
  return { x: 0, y: 0, size: 15, scale: 1, alpha: 1, color: '#eef2f7', rim: '#c7d2e0', shadow: '#0b0e14', text: '', totaled: false, tier: 0 };
}

/**
 * Fixed-pool state machine for floating damage numbers and TOTALED callouts.
 */
export class DamageNumbers {
  constructor() {
    /** @type {DamageSlot[]} */
    this.slots = Array.from({ length: MAX_NUMBERS }, emptySlot);
    /** @type {DrawnDamage[]} */
    this.drawn = Array.from({ length: MAX_NUMBERS }, emptyDraw);
    this.clock = 0;
    this.activeCount = 0;
  }

  /** Clears all active numbers and resets the clock. */
  reset() {
    for (let i = 0; i < MAX_NUMBERS; i++) this.slots[i].active = false;
    this.clock = 0;
    this.activeCount = 0;
  }

  /**
   * Adds one player-caused damage event. Hits on the same car within `MERGE_WINDOW` sum into one number.
   * @param {DamageEvent} ev
   */
  add(ev) {
    const totaled = !!ev.totaled;
    const amount = Number.isFinite(ev.amount) && ev.amount > 0 ? ev.amount : 0;
    if (amount > 0) this._addNumber(ev.id, ev.x, ev.y, ev.z, amount);
    if (totaled) this._addTotaled(ev.id, ev.x, ev.y + TOTALED_LIFT, ev.z);
  }

  /**
   * @param {number} id @param {number} x @param {number} y @param {number} z @param {number} amount
   */
  _addNumber(id, x, y, z, amount) {
    let hit = null;
    for (let i = 0; i < MAX_NUMBERS; i++) {
      const s = this.slots[i];
      if (s.active && !s.totaled && s.id === id && this.clock - s.lastHit <= MERGE_WINDOW) {
        hit = s;
        break;
      }
    }
    if (hit) {
      hit.amount += amount;
      hit.x = x;
      hit.y = y;
      hit.z = z;
      hit.age = 0;
      hit.lastHit = this.clock;
      hit.pop = 1;
      const st = damageStyle(hit.amount, false);
      hit.size = st.size;
      hit.color = st.color;
      hit.rim = st.rim;
      hit.shadow = st.shadow;
      hit.rise = st.rise;
      hit.life = st.life;
      hit.text = st.text;
      hit.tier = st.tier;
      return;
    }
    const slot = this._pickSlot(false);
    const wasActive = slot.active;
    const st = damageStyle(amount, false);
    slot.active = true;
    slot.id = id;
    slot.totaled = false;
    slot.amount = amount;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.age = 0;
    slot.lastHit = this.clock;
    slot.life = st.life;
    slot.rise = st.rise;
    slot.size = st.size;
    slot.color = st.color;
    slot.rim = st.rim;
    slot.shadow = st.shadow;
    slot.text = st.text;
    slot.tier = st.tier;
    slot.pop = 1;
    slot.offsetX = ((Math.abs(id * 7) % 5) - 2) * 7;
    if (!wasActive) this.activeCount++;
  }

  /**
   * @param {number} id @param {number} x @param {number} y @param {number} z
   */
  _addTotaled(id, x, y, z) {
    for (let i = 0; i < MAX_NUMBERS; i++) {
      const s = this.slots[i];
      if (s.active && s.totaled && s.id === id) return;
    }
    const slot = this._pickSlot(true);
    const wasActive = slot.active;
    const st = damageStyle(0, true);
    slot.active = true;
    slot.id = id;
    slot.totaled = true;
    slot.amount = 0;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.age = 0;
    slot.lastHit = this.clock;
    slot.life = st.life;
    slot.rise = st.rise;
    slot.size = st.size;
    slot.color = st.color;
    slot.rim = st.rim;
    slot.shadow = st.shadow;
    slot.text = st.text;
    slot.tier = st.tier;
    slot.pop = 1;
    slot.offsetX = 0;
    if (!wasActive) this.activeCount++;
  }

  /** Prefers free slots; when full evicts the oldest non-totaled slot before touching a TOTALED callout. @param {boolean} _isTotaled */
  _pickSlot(_isTotaled) {
    let pick = null;
    let oldestFrac = -1;
    let fallback = this.slots[0];
    let fallbackFrac = -1;
    for (let i = 0; i < MAX_NUMBERS; i++) {
      const s = this.slots[i];
      if (!s.active) return s;
      const frac = s.age / Math.max(0.01, s.life);
      if (frac > fallbackFrac) {
        fallbackFrac = frac;
        fallback = s;
      }
      if (!s.totaled && frac > oldestFrac) {
        oldestFrac = frac;
        pick = s;
      }
    }
    return pick ?? fallback;
  }

  /**
   * Advances lifetimes and pop animation by `dt` seconds.
   * @param {number} dt
   */
  step(dt) {
    const stepDt = dt > 0 && Number.isFinite(dt) ? dt : 0;
    this.clock += stepDt;
    if (!this.activeCount) return;
    let alive = 0;
    for (let i = 0; i < MAX_NUMBERS; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.age += stepDt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      s.pop = Math.max(0, s.pop - stepDt * 5.5);
      alive++;
    }
    this.activeCount = alive;
  }

  /**
   * Projects active entries into the reusable `out` array, skipping any point where `project` returns null (behind camera).
   * Returns how many entries were written into `out`.
   * @param {(x: number, y: number, z: number) => { x: number, y: number } | null} project
   * @param {DrawnDamage[]} [out]
   */
  sample(project, out = this.drawn) {
    if (!this.activeCount) return 0;
    let n = 0;
    for (let i = 0; i < MAX_NUMBERS; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      const u = clamp(s.age / Math.max(0.01, s.life), 0, 1);
      const lift = s.rise * (1 - (1 - u) ** 2.6);
      const p = project(s.x, s.y + lift, s.z);
      if (!p) continue;
      const item = out[n++];
      item.x = p.x + s.offsetX;
      item.y = p.y;
      item.size = s.size;
      item.scale = 1 + (s.totaled ? 0.55 : 0.35) * (s.pop * s.pop);
      item.alpha = u < 0.7 ? 1 : clamp((1 - u) / 0.3, 0, 1);
      item.color = s.color;
      item.rim = s.rim;
      item.shadow = s.shadow;
      item.text = s.text;
      item.totaled = s.totaled;
      item.tier = s.tier;
    }
    return n;
  }
}
