/**
 * The weather and the time of day, saved in the store. The game plays from sunset to night, and it rains now and then (Jc,
 * 2026-12-23): Settings offers `SKIES` and `EVENINGS`, the dawn and the day are only reached through `__lowbeam`.
 * `main.js` applies them to the world when the drive starts.
 */

import { store } from '../core/store.js';
import { HOURS } from '../render/daylight.js';
import { LEVELS } from '../render/weather.js';

/** @typedef {'changing' | import('../render/weather.js').Weather} Sky */
/** The weathers Settings offers, the first the default: `changing` is dry with a shower now and then (`WeatherFront`). @type {Sky[]} */
export const SKIES = ['changing', 'clear', 'drizzle', 'rain', 'storm'];
/** The times Settings offers, the first the default: `cycle` runs from sunset into the night and stays there. @type {import('../render/daylight.js').TimeSetting[]} */
export const EVENINGS = ['cycle', 'dusk', 'night'];

/** What the menus call them. @type {Record<string, string>} */
export const TIME_LABELS = { cycle: 'EVENING', dusk: 'SUNSET', night: 'NIGHT' };

/** @template T @param {T[]} list @param {T} v @param {number} step */
const next = (list, v, step) => list[(Math.max(0, list.indexOf(v)) + step + list.length) % list.length];
/** @param {number} [step] 1 forward, -1 back */
export const nextWeather = (step = 1) => next(SKIES, currentWeather(), step);
/** @param {number} [step] 1 forward, -1 back */
export const nextTime = (step = 1) => next(EVENINGS, currentTime(), step);

/** The saved weather, under a new name since 0.20: a `weather` saved before was a choice of rain only. @returns {Sky} */
export function currentWeather() {
  const w = store.get('sky', /** @type {any} */ (SKIES[0]));
  return SKIES.includes(w) ? w : SKIES[0];
}

/** Saves the weather. @param {Sky} w */
export function saveWeather(w) {
  store.set('sky', w);
}

/**
 * Puts a weather setting on a world. @param {{ setWeather: (level: number) => void, changeWeather: () => void }} world @param {Sky} w
 */
export function applyWeather(world, w) {
  if (w === 'changing') world.changeWeather();
  else world.setWeather(LEVELS[w]);
}

/** The saved time of day. @returns {import('../render/daylight.js').TimeSetting} */
export function currentTime() {
  const t = store.get('time', /** @type {any} */ (EVENINGS[0]));
  return EVENINGS.includes(t) ? t : EVENINGS[0];
}

/** Saves the time of day. @param {import('../render/daylight.js').TimeSetting} t */
export function saveTime(t) {
  store.set('time', t);
}

/**
 * Puts a time setting on a world: a fixed hour, or the clock running.
 * @param {{ setTime: (h: number) => void, startCycle: () => void }} world
 * @param {import('../render/daylight.js').TimeSetting} t
 */
export function applyTime(world, t) {
  if (t === 'cycle') world.startCycle();
  else world.setTime(HOURS[t]);
}
