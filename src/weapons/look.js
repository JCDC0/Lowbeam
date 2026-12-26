/**
 * Pure constants, timing curves, blink patterns and HUD rules for weapon visuals.
 * No three.js, no DOM, no clock; identical inputs always produce identical outputs.
 */

import { clamp, lerp } from '../core/mathx.js';

/** Visual dimensions, colors and timings for weapon world effects. */
export const FX = {
  pools: {
    waves: 8,
    mines: 32,
    arcs: 8,
  },
  emp: {
    segments: 9,
    width: 0.18,
    coreWidthFrac: 0.4,
    jitter: 0.7,
    rethrow: 0.04,
    life: 0.28,
    color: 0x7fe4ff,
    racerColor: 0xb060ff,
    coreColor: 0xffffff,
    /** TESLA COIL's bolt against an EMP's: thinner, two strands in a bow of so many meters, and it hardly moves the air. */
    teslaWidth: 0.6,
    teslaBow: 1.7,
    teslaWarp: 0.45,
    playerStallTime: 3.5,
    policeStallTime: 1.6,
    racerStallTime: 1.4,
  },
  arc: {
    count: 3,
    segments: 4,
    width: 0.06,
    minLen: 0.5,
    maxLen: 0.9,
    jitter: 0.12,
    rethrow: 0.07,
    color: 0x7fe4ff,
    racerColor: 0xb060ff,
  },
  /** Shockwaves are air: a warp of the picture (`render/warp.js`) and the road's dust, lifted behind the front. `bare` is the dust with WARP switched off, when it is all there is. */
  shockwave: {
    radius: 22,
    policeRadius: 12,
    life: 0.95,
    haze: { puffs: 64, alpha: 0.12 },
    bare: { puffs: 72, alpha: 0.6 },
    cameraBump: 6,
  },
  /** Air that a police car or a racer sucks in before its shockwave breaks. */
  charge: {
    radius: 7,
    life: 0.7,
    racerLife: 0.6,
    haze: { puffs: 34, alpha: 0.5 },
    bare: { puffs: 44, alpha: 0.6 },
  },
  mine: {
    playerColor: 0x40e0ff,
    policeColor: 0xff3020,
    racerColor: 0xb060ff,
    flareSize: 1.6,
    triggerRadius: 2.6,
    splash: 6,
    /** Blinks a second with nobody near and with a car on it, and from how far off it gets faster (m). */
    blink: { slow: 1.6, fast: 14, from: 40 },
    lampOn: 0.42,
    lampOff: 0.22,
  },
  jammer: {
    color: 0x59e08a,
    radius: 24,
    life: 0.65,
    staticHz: 24,
    flickerAlpha: 0.24,
    duration: 9,
  },
};

/** Visual timings and dimensions for the weapons HUD. */
export const HUD = {
  lockBlinkHz: 8,
  fireFlashTime: 0.12,
  fireJumpPx: 3,
  barPulseTime: 0.2,
  reasonTime: 0.9,
  reticleStartPx: 90,
  reticleEndPx: 34,
  reticleLockedTime: 0.2,
  threatTopFrac: 0.26,
  threatBottomFrac: 0.74,
  threatInsetPx: 40,
  threatBlinkMinHz: 4,
  threatBlinkMaxHz: 10,
  stallFlickerHz: 18,
  readyColor: '#5fe0ff',
  chargeColor: '#ffb347',
  threatColor: '#ff4a3a',
  racerColor: '#b060ff',
  policeTagColor: '#3b8cff',
  tagSizePx: 26,
  tagRange: 70,
  tagFadeStart: 50,
  tagMaxCount: 5,
  tagBlinkTail: 0.4,
  tagBlinkHz: 10,
};

/** Fixed repeating 18 Hz opacity sequence for the stalled HUD flicker. */
export const STALL_PATTERN = [1, 0.3, 0.85, 0.25, 1, 0.45, 0.9, 0.25, 0.6, 0.35, 1, 0.25];

/** Earn reason priority order from strongest to weakest; drift is intentionally omitted. */
export const EARN_PRIORITY = /** @type {const} */ (['takedown', 'hit', 'draft', 'oncoming', 'speed']);

/** Uppercase HUD label per allowed earn reason. @type {Record<string, 'SPEED' | 'ONCOMING' | 'DRAFT' | 'HIT' | 'TAKEDOWN'>} */
export const EARN_LABELS = {
  speed: 'SPEED',
  oncoming: 'ONCOMING',
  draft: 'DRAFT',
  hit: 'HIT',
  takedown: 'TAKEDOWN',
};

const EPS = 1e-9;

/**
 * Deterministic signed hash in [-1, 1) from an integer seed.
 * @param {number} seed
 * @returns {number}
 */
export function hashSigned(seed) {
  let h = (seed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 0x80000000) - 1;
}

/**
 * Square-wave blink state at `hz` with fractional duty cycle.
 * @param {number} time seconds
 * @param {number} hz cycles per second
 * @param {number} [duty]
 * @returns {boolean}
 */
export function blinkOn(time, hz, duty = 0.5) {
  if (time < 0 || hz <= 0) return false;
  return ((time * hz + EPS) % 1) < duty;
}

/**
 * Faint pulsing green flicker opacity around the car while the jammer runs.
 * @param {number} time seconds
 * @returns {number}
 */
export function jammerFlickerAlpha(time) {
  const epoch = Math.floor((Math.max(0, time) + EPS) * FX.jammer.staticHz);
  return FX.jammer.flickerAlpha * (0.55 + 0.45 * Math.abs(hashSigned(epoch * 53 + 7)));
}

/** How often a mine's lamp blinks a second with the nearest car `d` meters away. @param {number} d */
export function mineBlinkHz(d) {
  const { slow, fast, from } = FX.mine.blink;
  const k = clamp((from - d) / (from - FX.mine.triggerRadius), 0, 1);
  return slow + (fast - slow) * k * k;
}

/** @param {number} age @returns {boolean} */
export function empBoltActive(age) {
  return age >= 0 && age + EPS < FX.emp.life;
}

/** @param {number} age @returns {number} */
export function empBoltEpoch(age) {
  return Math.floor((Math.max(0, age) + EPS) / FX.emp.rethrow);
}

/** @param {number} age @returns {number} */
export function stallArcEpoch(age) {
  return Math.floor((Math.max(0, age) + EPS) / FX.arc.rethrow);
}

/**
 * Stall arcs show on one frame in two.
 * @param {number} frame
 * @returns {boolean}
 */
export function stallArcVisible(frame) {
  return (frame & 1) === 0;
}

/**
 * Fixed non-random 18 Hz HUD opacity pattern while stalled.
 * @param {number} time seconds
 * @returns {number}
 */
export function stallOpacity(time) {
  const idx = Math.floor((Math.max(0, time) + EPS) * HUD.stallFlickerHz) % STALL_PATTERN.length;
  return STALL_PATTERN[idx];
}

/**
 * Threat bracket blink frequency from 4 Hz to 10 Hz across lock progress.
 * @param {number} progress
 * @returns {number}
 */
export function threatBlinkHz(progress) {
  return lerp(HUD.threatBlinkMinHz, HUD.threatBlinkMaxHz, clamp(progress, 0, 1));
}

/**
 * Threat bracket inward travel from 0 px to 40 px across lock progress.
 * @param {number} progress
 * @returns {number}
 */
export function threatInsetPx(progress) {
  return lerp(0, HUD.threatInsetPx, clamp(progress, 0, 1));
}

/**
 * Target reticle box size closing from 90 px to 34 px across lock progress.
 * @param {number} progress
 * @returns {number}
 */
export function reticleSize(progress) {
  return lerp(HUD.reticleStartPx, HUD.reticleEndPx, clamp(progress, 0, 1));
}

/**
 * Fraction of the tile resting veil remaining, 0 when ready to 1 at full rest.
 * @param {number} rest
 * @param {number} maxRest
 * @returns {number}
 */
export function tileCooldownFrac(rest, maxRest) {
  if (rest <= 0 || maxRest <= 0) return 0;
  return clamp(rest / maxRest, 0, 1);
}

/**
 * Splits a charge meter value in [0, max] into `max` bar fill/full entries.
 * @param {number} bars
 * @param {number} [max]
 * @returns {{ fill: number, full: boolean }[]}
 */
export function chargeBarStates(bars, max = 3) {
  const count = Math.max(1, Math.floor(Number.isFinite(max) ? max : 3));
  const b = clamp(bars || 0, 0, count);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      fill: clamp(b - i, 0, 1),
      full: b + 1e-6 >= i + 1,
    });
  }
  return out;
}

/**
 * Threat label naming the incoming attack type and attacker.
 * @param {{ kind: 'emp' | 'shockwave', by?: 'police' | 'racer' }} threat
 * @returns {'POLICE EMP' | 'RACER EMP' | 'SHOCKWAVE'}
 */
export function threatLabel(threat) {
  if (threat.kind === 'shockwave') return 'SHOCKWAVE';
  return threat.by === 'racer' ? 'RACER EMP' : 'POLICE EMP';
}

/**
 * Opacity of an overhead armed-car tag from distance: 1 inside 50 m, linear fade to 0 at 70 m.
 * @param {number} dist meters
 * @returns {number}
 */
export function armedTagAlpha(dist) {
  if (dist <= HUD.tagFadeStart) return 1;
  if (dist >= HUD.tagRange) return 0;
  return (HUD.tagRange - dist) / (HUD.tagRange - HUD.tagFadeStart);
}

/**
 * Picks the highest-priority valid HUD earn reason label, ignoring unknown kinds such as drift.
 * @param {readonly (string | { kind?: string, amount?: number })[] | null | undefined} reasons
 * @returns {'SPEED' | 'ONCOMING' | 'DRAFT' | 'HIT' | 'TAKEDOWN' | null}
 */
export function pickEarnReason(reasons) {
  if (!reasons || reasons.length === 0) return null;
  /** @type {number} */
  let bestRank = EARN_PRIORITY.length;
  /** @type {'SPEED' | 'ONCOMING' | 'DRAFT' | 'HIT' | 'TAKEDOWN' | null} */
  let best = null;
  for (const r of reasons) {
    if (!r) continue;
    let raw = '';
    if (typeof r === 'string') {
      raw = r;
    } else {
      if (typeof r.amount === 'number' && r.amount <= 0) continue;
      raw = r.kind || '';
    }
    const key = raw.toLowerCase();
    const rank = EARN_PRIORITY.indexOf(/** @type {typeof EARN_PRIORITY[number]} */ (key));
    if (rank >= 0 && rank < bestRank) {
      bestRank = rank;
      best = EARN_LABELS[key];
    }
  }
  return best;
}
