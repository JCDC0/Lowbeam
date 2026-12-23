/**
 * The weather and the time of day, saved in the store. For now the game plays in the rain, from sunset to night
 * (Jc, 2026-12-23): Settings offers `RAINS` and `EVENINGS`, the clear sky, the dawn and the day are only
 * reached through `__lowbeam`. `main.js` applies them to the world when the drive starts.
 */

import { store } from '../core/store.js';
import { HOURS } from '../render/daylight.js';

/** The weathers Settings offers, the first the default. @type {import('../render/weather.js').Weather[]} */
export const RAINS = ['rain', 'storm', 'drizzle'];
/** The times Settings offers, the first the default: `cycle` runs from sunset into the night and stays there. @type {import('../render/daylight.js').TimeSetting[]} */
export const EVENINGS = ['cycle', 'dusk', 'night'];

/** @template T @param {T[]} list @param {T} v @param {number} step */
const next = (list, v, step) => list[(Math.max(0, list.indexOf(v)) + step + list.length) % list.length];
/** @param {number} [step] 1 forward, -1 back */
export const nextWeather = (step = 1) => next(RAINS, currentWeather(), step);
/** @param {number} [step] 1 forward, -1 back */
export const nextTime = (step = 1) => next(EVENINGS, currentTime(), step);

/** The saved weather. @returns {import('../render/weather.js').Weather} */
export function currentWeather() {
  const w = store.get('weather', /** @type {any} */ (RAINS[0]));
  return RAINS.includes(w) ? w : RAINS[0];
}

/** Saves the weather. @param {import('../render/weather.js').Weather} w */
export function saveWeather(w) {
  store.set('weather', w);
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
