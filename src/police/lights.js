/**
 * The police light bar's flash pattern, pure so it can be tested and shared by the renderer and
 * anything else that flashes. Most Wanted's quad flash: the red half (the car's left) gives two
 * quick pulses, then the blue half (the right) gives two, then again. Each car runs its own phase so
 * a roadblock does not flash in unison.
 */

import { SPASM_BACK } from '../traffic/spasm.js';

/** Seconds for one full cycle: red, red, blue, blue. */
export const FLASH_CYCLE = 0.8;
/** The pulses in a cycle, as [start, end] fractions, for the red half and the blue half. */
const RED = [[0, 0.12], [0.18, 0.3]];
const BLUE = [[0.5, 0.62], [0.68, 0.8]];

/** @param {number[][]} pulses @param {number} u */
const lit = (pulses, u) => pulses.some(([a, b]) => u >= a && u < b);

/**
 * Which halves of the bar are lit at time t for car `id`.
 * @param {number} t seconds @param {number} id the car's id, for its own phase
 * @returns {{ red: boolean, blue: boolean }}
 */
export function barFlash(t, id) {
  const u = (((t + id * 0.137) % FLASH_CYCLE) + FLASH_CYCLE) % FLASH_CYCLE / FLASH_CYCLE;
  return { red: lit(RED, u), blue: lit(BLUE, u) };
}

/**
 * Whether a unit's bar is running: chasing, searching, parked in a roadblock, or after a racer. An EMP puts it out; as the car comes back it flickers, 9 times a second.
 * @param {{ pursuit?: any, mode?: string, quarry?: any, stallTime?: number, spasm?: any }} a
 */
export const barOn = (a) => (!(a.stallTime > 0) || (!!a.spasm && a.stallTime < SPASM_BACK && Math.floor(a.stallTime * 18) % 2 === 1)) && (!!a.pursuit || a.mode === 'parked' || !!a.quarry);

/**
 * Places of the rear window strobe flares on a hidden police unit, red (left) then blue (right).
 * @param {{ hidden?: boolean, length: number, height: number }} kind
 * @returns {[number, number, number][]}
 */
export function rearStrobes(kind) {
  if (!kind.hidden) return [];
  const y = kind.height - 0.16;
  const z = -kind.length * 0.27;
  return [[0.28, y, z], [-0.28, y, z]];
}

/**
 * True when a stealth unit is outside its `stealthRange` (60 m) and runs completely dark.
 * @param {{ kind?: { stealthRange?: number }, x: number, z: number }} a
 * @param {{ x: number, z: number } | null | undefined} focus
 */
export function stealthDark(a, focus) {
  const range = a?.kind?.stealthRange ?? 0;
  return range > 0 && !!focus && Math.hypot(a.x - focus.x, a.z - focus.z) > range;
}
