/**
 * Pure constants, timing curves, blink patterns and HUD rules for weapon visuals.
 * No three.js, no DOM, no clock; identical inputs always produce identical outputs.
 */

import { clamp, lerp } from '../core/mathx.js';

/** Visual dimensions, colors and timings for weapon world effects. */
export const FX = {
  warpDim: 0.35,
  pools: {
    rings: 6,
    sparks: 48,
    mines: 8,
    arcs: 6,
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
    mineLife: 0.8,
    color: 0x7fe4ff,
    racerColor: 0xb060ff,
  },
  shockwave: {
    segments: 24,
    startRadius: 1.5,
    endRadius: 22,
    rhinoEndRadius: 12,
    racerEndRadius: 12,
    life: 0.42,
    bandStart: 2.2,
    bandEnd: 0.4,
    alphaStart: 0.85,
    alphaEnd: 0,
    wallHeight: 1.6,
    wallQuads: 16,
    wallRadiusFrac: 0.7,
    wallAlphaScale: 0.65,
    playerColor: 0xffb347,
    policeColor: 0xff4a3a,
    racerColor: 0xb060ff,
    sparks: 16,
    sparkSpeedMin: 14,
    sparkSpeedMax: 22,
    sparkLifeMin: 0.36,
    sparkLifeMax: 0.56,
    cameraBump: 6,
  },
  charge: {
    segments: 24,
    startRadius: 5,
    endRadius: 1.5,
    band: 0.45,
    life: 0.7,
    racerLife: 0.6,
    color: 0xff4a3a,
    racerColor: 0xb060ff,
    blinkSlowHz: 10,
    blinkFastHz: 20,
    fastTail: 0.25,
  },
  mine: {
    sides: 8,
    radius: 0.45,
    height: 0.16,
    bodyColor: 0x24272c,
    rimColor: 0xd8a520,
    lampOffColor: 0x16191e,
    lampPeriod: 0.5,
    lampOn: 0.1,
    playerColor: 0x40e0ff,
    policeColor: 0xff3020,
    racerColor: 0xb060ff,
    flareSize: 1.4,
    warnRange: 60,
    triggerRadius: 2.6,
    warnSegments: 24,
  },
  dome: {
    rings: 5,
    sides: 10,
    startRadius: 0.6,
    endRadius: 6,
    life: 0.3,
    sparks: 14,
  },
  jammer: {
    color: 0x59e08a,
    startRadius: 1.5,
    endRadius: 24,
    life: 0.65,
    bandStart: 1.6,
    bandEnd: 0.35,
    alphaStart: 0.72,
    alphaEnd: 0,
    wallHeight: 1.4,
    wallRadiusFrac: 0.75,
    wallAlphaScale: 0.4,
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
 * Cubic ease-out curve `1 - (1 - t)^3`, clamped to [0, 1].
 * @param {number} t
 * @returns {number}
 */
export function easeOutCubic(t) {
  const u = clamp(t, 0, 1);
  const inv = 1 - u;
  return 1 - inv * inv * inv;
}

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
 * Shockwave ring geometry and opacity at `age` seconds.
 * @param {number} age
 * @param {'player' | 'police' | 'racer'} [by]
 */
export function shockwaveState(age, by = 'player') {
  const cfg = FX.shockwave;
  const t = clamp(age / cfg.life, 0, 1);
  const e = easeOutCubic(t);
  const end = by === 'police' ? cfg.rhinoEndRadius : by === 'racer' ? cfg.racerEndRadius : cfg.endRadius;
  const radius = lerp(cfg.startRadius, end, e);
  return {
    t,
    radius,
    wallRadius: radius * cfg.wallRadiusFrac,
    band: lerp(cfg.bandStart, cfg.bandEnd, t),
    alpha: lerp(cfg.alphaStart, cfg.alphaEnd, t),
    done: age + EPS >= cfg.life,
  };
}

/**
 * Jammer green static ring geometry and opacity at `age` seconds.
 * @param {number} age
 */
export function jammerWaveState(age) {
  const cfg = FX.jammer;
  const t = clamp(age / cfg.life, 0, 1);
  const e = easeOutCubic(t);
  const radius = lerp(cfg.startRadius, cfg.endRadius, e);
  const staticEpoch = Math.floor((Math.max(0, age) + EPS) * cfg.staticHz);
  const flicker = 0.7 + 0.3 * Math.abs(hashSigned(staticEpoch * 37 + 11));
  return {
    t,
    radius,
    wallRadius: radius * cfg.wallRadiusFrac,
    band: lerp(cfg.bandStart, cfg.bandEnd, t),
    alpha: lerp(cfg.alphaStart, cfg.alphaEnd, t) * flicker,
    done: age + EPS >= cfg.life,
  };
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

/**
 * Charge ring blink pattern: 10 Hz initially, switching cleanly to 20 Hz for the last 0.25 s.
 * @param {number} age
 * @param {'police' | 'racer'} [by]
 * @returns {boolean}
 */
export function chargeBlink(age, by = 'police') {
  if (age < 0) return false;
  const cfg = FX.charge;
  const life = by === 'racer' ? cfg.racerLife : cfg.life;
  const switchAt = life - cfg.fastTail;
  if (age + EPS < switchAt) {
    return Math.floor((age + EPS) * cfg.blinkSlowHz * 2) % 2 === 0;
  }
  return (Math.floor((age - switchAt + EPS) * cfg.blinkFastHz * 2) + 1) % 2 === 0;
}

/**
 * Charge ring state at `age` seconds for a police Rhino (0.7 s) or racer (0.6 s).
 * @param {number} age
 * @param {'police' | 'racer'} [by]
 */
export function chargeState(age, by = 'police') {
  const cfg = FX.charge;
  const life = by === 'racer' ? cfg.racerLife : cfg.life;
  const t = clamp(age / life, 0, 1);
  const left = Math.max(0, life - age);
  const hz = left <= cfg.fastTail + EPS ? cfg.blinkFastHz : cfg.blinkSlowHz;
  return {
    t,
    radius: lerp(cfg.startRadius, cfg.endRadius, t),
    hz,
    on: age >= 0 && age + EPS < life ? chargeBlink(age, by) : false,
    done: age + EPS >= life,
  };
}

/**
 * Mine top lamp state: dark until armed, then on 0.1 s of every 0.5 s.
 * @param {number} time seconds
 * @param {boolean} armed
 * @returns {boolean}
 */
export function mineLampOn(time, armed) {
  if (!armed || time < 0) return false;
  return ((time + EPS) % FX.mine.lampPeriod) < FX.mine.lampOn;
}

/**
 * Mine detonation wire dome radius and opacity at `age` seconds.
 * @param {number} age
 */
export function mineDomeState(age) {
  const cfg = FX.dome;
  const t = clamp(age / cfg.life, 0, 1);
  return {
    t,
    radius: lerp(cfg.startRadius, cfg.endRadius, t),
    alpha: 1 - t,
    done: age + EPS >= cfg.life,
  };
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
