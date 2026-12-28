/**
 * Pure EMP driving-spasm schedules for stalled traffic cars and the player.
 * Seeded via `makeRng` with no randomness from `Math.random`. No three.js, no DOM.
 */

import { makeRng } from '../core/rng.js';

/** @typedef {'dead' | 'stuck' | 'locked' | 'twitch'} SpasmKind */
/** @typedef {{ kind: SpasmKind, from: number, to: number, steer: number }} SpasmFit */
/** @typedef {SpasmFit | { kind: 'back' }} ActiveFit */
/** @typedef {'stuck' | 'locked' | 'twitch'} PlayerFitKind */
/** @typedef {{ kind: PlayerFitKind, from: number, to: number, steer: number }} PlayerFit */

export const SPASM_BACK = 0.6;
export const SPASM_FIT_MIN = 0.35;
export const SPASM_FIT_MAX = 0.85;
export const SPASM_SINGLE_BELOW = 1.2;
export const SPASM_STEER_MIN = 0.45;
export const SPASM_FLIP_CHANCE = 0.8;

export const PLAYER_FIT_GAP_MIN = 0.45;
export const PLAYER_FIT_GAP_MAX = 0.8;
export const PLAYER_FIT_LENGTH = 0.25;
export const PLAYER_FIT_SAFE_END = 0.4;
export const PLAYER_FIT_STEER = 0.3;

const KINDS = /** @type {readonly SpasmKind[]} */ (['dead', 'stuck', 'locked', 'twitch']);
const FIRST_WEIGHTS = [0.35, 0.25, 0.25, 0.15];
// Calibrated so excluding the previous kind preserves the 35/25/25/15 stationary shares.
const NEXT_WEIGHTS = [0.429, 0.226, 0.226, 0.119];
const PLAYER_KINDS = /** @type {readonly PlayerFitKind[]} */ (['stuck', 'locked', 'twitch']);

/**
 * Picks one spasm kind from `weights`, skipping `prev` and skipping `stuck` once used twice.
 * @param {ReturnType<typeof makeRng>} rng
 * @param {SpasmKind | null} prev
 * @param {number} stuckCount
 * @returns {SpasmKind}
 */
function pickKind(rng, prev, stuckCount) {
  const weights = prev === null ? FIRST_WEIGHTS : NEXT_WEIGHTS;
  let sum = 0;
  for (let i = 0; i < KINDS.length; i++) {
    const k = KINDS[i];
    if (k === prev || (k === 'stuck' && stuckCount >= 2)) continue;
    sum += weights[i];
  }
  let roll = rng.next() * sum;
  let last = /** @type {SpasmKind} */ ('dead');
  for (let i = 0; i < KINDS.length; i++) {
    const k = KINDS[i];
    if (k === prev || (k === 'stuck' && stuckCount >= 2)) continue;
    last = k;
    roll -= weights[i];
    if (roll <= 0) return k;
  }
  return last;
}

/**
 * Builds the sequence of driving-spasm fits filling `[0, time - 0.6]` for a stalled vehicle.
 * @param {number} seed @param {number} time total stall duration in seconds
 * @returns {SpasmFit[]}
 */
export function spasmFor(seed, time) {
  if (!Number.isFinite(time) || time <= SPASM_BACK) return [];
  const end = time - SPASM_BACK;
  const rng = makeRng(seed);
  /** @type {SpasmFit[]} */
  const fits = [];
  /** @type {SpasmKind | null} */
  let prev = null;
  let prevSign = 1;
  let stuckCount = 0;
  let t = 0;
  const singleOnly = time < SPASM_SINGLE_BELOW;

  while (t < end - 1e-9) {
    const remaining = end - t;
    const dur = singleOnly || remaining <= SPASM_FIT_MAX
      ? remaining
      : rng.range(SPASM_FIT_MIN, Math.min(SPASM_FIT_MAX, remaining - SPASM_FIT_MIN));
    const kind = pickKind(rng, prev, stuckCount);
    if (kind === 'stuck') stuckCount++;
    const sign = fits.length === 0 ? (rng.chance(0.5) ? 1 : -1) : (rng.chance(SPASM_FLIP_CHANCE) ? -prevSign : prevSign);
    const steer = sign * rng.range(SPASM_STEER_MIN, 1);
    fits.push({ kind, from: t, to: t + dur, steer });
    prev = kind;
    prevSign = sign;
    t += dur;
    if (singleOnly) break;
  }

  return fits;
}

/**
 * Returns the fit active at elapsed stall time `t`, `{ kind: 'back' }` in the final 0.6 s, or null.
 * @param {readonly SpasmFit[] | null | undefined} list @param {number} t
 * @returns {ActiveFit | null}
 */
export function fitAt(list, t) {
  if (!list || !Number.isFinite(t) || t < 0) return null;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (t >= f.from && t < f.to) return f;
  }
  const end = list.length ? list[list.length - 1].to : 0;
  if (t >= end && t < end + SPASM_BACK) return { kind: 'back' };
  return null;
}

/** The pulse gets there this long after the shot (s), and what the lamps do from then on: they flare, stutter and die. */
const LAMPS = { hit: 0.1, flare: 0.16, stutter: 0.4 };

/**
 * How bright the lamps of a car are that an EMP has hit: 1 as always, more as they flare, 0 dead; they come back with a stutter.
 * @param {number} since seconds since the shot @param {number} left seconds until it drives again
 */
export function lampLevel(since, left) {
  if (!(left > 0) || since < LAMPS.hit) return 1;
  if (since < LAMPS.hit + LAMPS.flare) return 2.4;
  if (since < LAMPS.stutter) return Math.floor(since * 30) % 2 ? 1.3 : 0;
  return left < SPASM_BACK && Math.floor(left * 18) % 2 === 1 ? 1 : 0;
}

/** What an EMP leaves the player's engine: dead for `dead` s, then coughs, and in the last `back` s it comes back (Jc: it was over before one felt it). */
export const PLAYER_EMP = { dead: 1, back: 1.6, cough: 0.24, steer: 0.55 };

/**
 * The share of the throttle that gets through, how far the wheel still turns the car, and whether the engine coughs in this moment.
 * @param {number} t seconds since the hit @param {number} time how long it holds in all
 */
export function playerEmp(t, time) {
  if (!(time > 0) || t >= time) return { throttle: 1, steer: 1, cough: false };
  // A short one, by TIRE CREW, has the same three parts, each shorter.
  const k = Math.min(1, time / 3.4);
  const [dead, back] = [PLAYER_EMP.dead * k, PLAYER_EMP.back * k];
  if (t < dead) return { throttle: 0, steer: PLAYER_EMP.steer, cough: false };
  const beat = Math.floor((t - dead) / PLAYER_EMP.cough);
  const catches = beat % 3 === 1;
  if (t < time - back) return { throttle: catches ? 0.55 : 0.08, steer: PLAYER_EMP.steer + 0.1, cough: catches };
  const r = 1 - (time - t) / back;
  const hiccup = beat % 4 === 2 && r < 0.75;
  return { throttle: hiccup ? 0.15 : 0.25 + 0.75 * r * r, steer: PLAYER_EMP.steer + (1 - PLAYER_EMP.steer) * r, cough: hiccup };
}

/**
 * Returns the milder player EMP malfunction active at elapsed time `t` of a `time`-second stall, or null.
 * @param {number} seed @param {number} t @param {number} time
 * @returns {PlayerFit | null}
 */
export function playerFit(seed, t, time) {
  if (!Number.isFinite(t) || !Number.isFinite(time) || t < 0 || time <= PLAYER_FIT_SAFE_END) return null;
  const end = time - PLAYER_FIT_SAFE_END;
  if (t >= end) return null;
  const rng = makeRng(seed);
  let at = rng.range(PLAYER_FIT_GAP_MIN, PLAYER_FIT_GAP_MAX);
  while (at + PLAYER_FIT_LENGTH <= end + 1e-9) {
    const kind = rng.pick(/** @type {PlayerFitKind[]} */ ([...PLAYER_KINDS]));
    const steer = kind === 'twitch' ? (rng.chance(0.5) ? PLAYER_FIT_STEER : -PLAYER_FIT_STEER) : 0;
    const to = at + PLAYER_FIT_LENGTH;
    if (t >= at && t < to) return { kind, from: at, to, steer };
    if (t < at) return null;
    at += rng.range(PLAYER_FIT_GAP_MIN, PLAYER_FIT_GAP_MAX);
  }
  return null;
}
