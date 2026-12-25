/**
 * How the traffic's cars show their hits: dents, lost wheels, and what a wreck throws off. Pure. The sim calls `batter` for
 * every hit and `breakUp` when a car is done for; the renderer draws `Agent.dent` and `Agent.wheels`, the Drive throws the parts.
 */

import { health, isUnit } from '../police/units.js';
import { noDent } from '../vehicles/crush.js';
import { dentBy, spikeTires, wheelCode, wheelIn } from '../vehicles/damage.js';

/** @typedef {import('./sim.js').Agent} Agent */
/** @typedef {{ a: Agent, wheels: number[], panels: ('bumper' | 'hood' | 'door' | 'mirror' | 'scrap')[], blast: boolean }} BreakUp */

/** A civilian hit harder than this (m/s) is totaled and burns, not only stranded. */
export const TOTAL_HIT = 25;

/** Hits (m/s) that add up to a car damaged all over, where no hit points say how bad it is. */
const WORN = 45;

/**
 * Pushes in the part of a car that was hit. `along` and `side` are the change of its speed forward and to its left; a long vehicle gives less.
 * @param {Agent} a @param {number} along @param {number} side @param {number[] | null} [at] where on its body (`spotOn`)
 */
export function batter(a, along, side, at = null) {
  if (a.barrier) return;
  a.worn = Math.min(1, (a.worn ?? 0) + Math.hypot(along, side) / WORN);
  dentBy((a.dent ??= noDent()), along, side, a.kind.mass > 5000 ? 60 : 22, at, isUnit(a.kind) ? 1 - health(a) : a.worn);
}

/** What a car lies on gives way: its roof, or a side. @param {Agent} a @param {number} roll */
export function flattenUnder(a, roll) {
  const d = (a.dent ??= noDent());
  const i = Math.cos(roll) < -0.5 ? 6 : Math.sin(roll) > 0 ? 5 : 4;
  d[i] = Math.max(d[i], i === 6 ? 0.55 : 0.3);
}

/** The tires of a car that a spike strip takes: the side of it that ran over. @param {Agent} a @param {{ x: number, z: number, nx: number, nz: number, len: number }} strip */
export function flatten(a, strip) {
  const car = /** @type {any} */ ({ x: a.x, z: a.z, yaw: a.yaw, tires: ['ok', 'ok', 'ok', 'ok'], parts: [] });
  spikeTires(car, /** @type {any} */ ({ track: a.kind.width * 0.85 }), strip);
  a.wheels = wheelCode(car.tires);
}

/** How fast a car still goes on its bad wheels, m/s. @param {number} code */
export function flatTop(code) {
  const bad = [0, 1, 2, 3].filter((i) => wheelIn(code, i)).length;
  return bad ? 20 - 2 * bad : Infinity;
}

/**
 * The end of a car: crushed all round, one to three wheels off, burning.
 * @param {Agent} a @param {() => number} rand @param {boolean} blast whether it goes up in a fireball
 * @returns {BreakUp}
 */
export function breakUp(a, rand, blast) {
  const d = (a.dent ??= noDent());
  const heavy = a.kind.mass > 5000 ? 0.5 : 1;
  const least = (/** @type {number} */ i, /** @type {number} */ from, /** @type {number} */ more) => (d[i] = Math.max(d[i], (from + more * rand()) * heavy));
  for (const i of [0, 1]) least(i, 0.45, 0.5);
  for (const i of [2, 3]) least(i, 0.25, 0.5);
  const worse = Math.abs(d[4] - d[5]) > 0.05 ? (d[4] > d[5] ? 4 : 5) : rand() < 0.5 ? 4 : 5;
  least(worse, 0.35, 0.45);
  least(9 - worse, 0.1, 0.2);
  least(6, 0.55, 0.45);
  const first = Math.floor(rand() * 4);
  const n = 1 + Math.floor(rand() * 3);
  /** @type {number[]} */
  const wheels = [];
  /** @type {import('../vehicles/damage.js').TireState[]} */
  const tires = [0, 1, 2, 3].map((i) => (wheelIn(a.wheels ?? 0, i) === 2 ? 'gone' : 'flat'));
  for (let k = 0; k < n; k++) {
    const i = (first + k * (n === 2 ? 3 : 1)) % 4;
    if (tires[i] === 'gone') continue;
    tires[i] = 'gone';
    wheels.push(i);
  }
  a.wheels = wheelCode(tires);
  a.totaled = true;
  return { a, wheels, panels: ['hood', 'bumper', 'door', 'scrap', 'scrap'], blast };
}
