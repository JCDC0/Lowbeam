/**
 * Pure state machine for the case item reveal that follows the reel spin (P36 A7).
 * No three.js, no DOM: Drive steps it in real time and applies `scale` to world `dt`,
 * the same way `TakedownShot` slows the world.
 */

import { clamp, lerp } from '../core/mathx.js';

/** Real-time durations (s) and world speed during reveal. */
export const REVEAL = {
  slow: 0.15,
  enter: 0.16,
  resume: 0.35,
  hold: 7,
  rest: 0.28,
};

/**
 * What happens when the 7 s reveal timer runs out without a key press:
 * powerups, weapons for an empty slot, and weapon upgrades are taken;
 * a weapon that would push out another owned weapon is left.
 * @param {{ type?: string, out?: unknown } | null | undefined} prize
 * @returns {'take' | 'leave'}
 */
export function defaultAction(prize) {
  if (!prize) return 'leave';
  return prize.type === 'weapon' && prize.out ? 'leave' : 'take';
}

/**
 * Tracks reveal phases across one or more queued boxes so the world slows to 15 %
 * once the reel stops and stays slowed between consecutive waiting boxes.
 */
export class CaseReveal {
  constructor() {
    this.phase = /** @type {'idle' | 'spin' | 'reveal' | 'between' | 'resume'} */ ('idle');
    this.scale = 1;
    this.chained = false;
    this.enterFrom = 1;
    this.revealT = 0;
    this.restT = 0;
    this.resumeT = 0;
    this.resumeFrom = REVEAL.slow;
  }

  /** Resets to normal speed and idle phase. */
  reset() {
    this.phase = 'idle';
    this.scale = 1;
    this.chained = false;
    this.enterFrom = 1;
    this.revealT = 0;
    this.restT = 0;
    this.resumeT = 0;
    this.resumeFrom = REVEAL.slow;
  }

  /** True whenever the reveal holds the world below full speed. */
  get slowing() {
    return this.phase === 'reveal' || this.phase === 'between' || this.phase === 'resume' || (this.phase === 'spin' && this.chained);
  }

  /** True while the prize is shown large in the middle waiting for take/leave. */
  get showing() {
    return this.phase === 'reveal';
  }

  /** Real seconds left before the automatic action fires during `reveal`. */
  get left() {
    return this.phase === 'reveal' ? Math.max(0, REVEAL.hold - this.revealT) : 0;
  }

  /** Normalized elapsed fraction (0..1) of the 7 s reveal window. */
  get progress() {
    return this.phase === 'reveal' ? clamp(this.revealT / REVEAL.hold, 0, 1) : 0;
  }

  /** Begins a case's spin. When `chained` is true the world remains at `REVEAL.slow`. @param {boolean} [chained] */
  startSpin(chained = false) {
    this.phase = 'spin';
    this.chained = chained;
    this.revealT = 0;
    this.restT = 0;
    this.resumeT = 0;
    this.scale = chained ? REVEAL.slow : 1;
  }

  /** Called when the reel stops on its card: enters the slowed center reveal. */
  land() {
    this.enterFrom = this.chained ? REVEAL.slow : this.scale;
    this.phase = 'reveal';
    this.revealT = 0;
    if (this.chained) this.scale = REVEAL.slow;
  }

  /**
   * Ends the current reveal after a take or leave.
   * When another box waits behind it, holds the world at `REVEAL.slow` during `between`.
   * @param {boolean} hasMore
   */
  answer(hasMore) {
    if (hasMore) {
      this.phase = 'between';
      this.restT = 0;
      this.chained = true;
      this.scale = REVEAL.slow;
      return;
    }
    this.resumeFrom = this.scale;
    this.phase = 'resume';
    this.resumeT = 0;
    this.chained = false;
  }

  /**
   * Advances the reveal by real-time `dt` seconds and returns the current world speed scale
   * plus any transition event (`action` when 7 s expires, or `openNext` after `between`).
   * @param {number} dt
   * @param {{ type?: string, out?: unknown } | null} [prize]
   * @returns {{ scale: number, action: 'take' | 'leave' | null, openNext: boolean }}
   */
  step(dt, prize = null) {
    const stepDt = dt > 0 && Number.isFinite(dt) ? dt : 0;
    if (this.phase === 'idle') {
      this.scale = 1;
      return { scale: 1, action: null, openNext: false };
    }
    if (this.phase === 'spin') {
      this.scale = this.chained ? REVEAL.slow : 1;
      return { scale: this.scale, action: null, openNext: false };
    }
    if (this.phase === 'reveal') {
      this.revealT += stepDt;
      this.scale = this.chained
        ? REVEAL.slow
        : lerp(this.enterFrom, REVEAL.slow, clamp(this.revealT / REVEAL.enter, 0, 1));
      const action = this.revealT >= REVEAL.hold ? defaultAction(prize) : null;
      return { scale: this.scale, action, openNext: false };
    }
    if (this.phase === 'between') {
      this.restT += stepDt;
      this.scale = REVEAL.slow;
      return { scale: this.scale, action: null, openNext: this.restT >= REVEAL.rest };
    }
    this.resumeT += stepDt;
    const u = clamp(this.resumeT / REVEAL.resume, 0, 1);
    this.scale = lerp(this.resumeFrom, 1, u * u);
    if (u >= 1) {
      this.phase = 'idle';
      this.scale = 1;
    }
    return { scale: this.scale, action: null, openNext: false };
  }
}
