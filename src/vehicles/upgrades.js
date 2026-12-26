/**
 * Garage upgrades: five parts per car, three levels each, bought with yen and kept in `store`, and on top of them prestige (0.65.0, Jc): ten ranks
 * a car whose parts are all full can be raised in, each a little more of everything, for good.
 * Pure except for `savedUpgrades` and `saveUpgrades`, which read and write the `upgrades` key.
 * Traffic racers and police units keep plain `CARS` specs.
 */

import { store } from '../core/store.js';
import { CARS } from './specs.js';

/** @typedef {'engine' | 'tires' | 'armor' | 'nitrous' | 'skills'} UpgradeId */
/** @typedef {{ wear: number, armor: number, bottle: number, charge: number }} Tune */
/** `prestige` is the car's rank. @typedef {Partial<Record<UpgradeId | 'prestige', number>>} CarUpgrades */
/** @typedef {Record<string, CarUpgrades>} AllUpgrades */
/** @typedef {import('./specs.js').CarSpec & { tune: Tune }} TunedCarSpec */
/**
 * @typedef {{
 *   id: UpgradeId,
 *   name: string,
 *   line: string,
 *   prices: readonly [number, number, number],
 *   torque?: readonly [number, number, number, number],
 *   grip?: readonly [number, number, number, number],
 *   brake?: readonly [number, number, number, number],
 *   wear?: readonly [number, number, number, number],
 *   armor?: readonly [number, number, number, number],
 *   bottle?: readonly [number, number, number, number],
 *   charge?: readonly [number, number, number, number],
 * }} UpgradeDef
 */

export const MAX_LEVEL = 3;

export const MAX_RANK = 10;
/** What one rank of prestige adds to what the full parts give: shares of torque, grip and braking, what is left of the damage, seconds of nitrous, weapon charge, and tire life. */
const RANK = { torque: 0.015, grip: 0.006, brake: 0.01, armor: 0.965, bottle: 0.4, charge: 0.05, wear: 1 };

/** Level-0 values read by `damage.js`, `nitrous.js` and weapon earning in `drive.js`. @type {Readonly<Tune>} */
export const BASE_TUNE = Object.freeze({ wear: 17, armor: 1, bottle: 8, charge: 1 });

/** @type {readonly UpgradeDef[]} */
export const UPGRADES = [
  {
    id: 'engine',
    name: 'ENGINE',
    line: 'MORE TORQUE',
    prices: [15000, 40000, 90000],
    torque: [1, 1.05, 1.1, 1.16],
  },
  {
    id: 'tires',
    name: 'TIRES',
    line: 'GRIP, HARDER TO SHRED',
    prices: [12000, 32000, 75000],
    grip: [1, 1.02, 1.04, 1.06],
    brake: [1, 1.03, 1.06, 1.1],
    wear: [17, 20, 23, 27],
  },
  {
    id: 'armor',
    name: 'ARMOR',
    line: 'TAKES MORE HITS',
    prices: [12000, 35000, 80000],
    armor: [1, 0.85, 0.7, 0.55],
  },
  {
    id: 'nitrous',
    name: 'NITROUS',
    line: 'A BIGGER BOTTLE',
    prices: [10000, 28000, 60000],
    bottle: [8, 9.5, 11, 13],
  },
  {
    id: 'skills',
    name: 'WEAPONS',
    line: 'CHARGE FASTER',
    prices: [14000, 36000, 80000],
    charge: [1, 1.15, 1.3, 1.5],
  },
];

const CAR_IDS = new Set(CARS.map((c) => c.id));
/** @type {Record<UpgradeId, UpgradeDef>} */
const PART_BY_ID = /** @type {Record<UpgradeId, UpgradeDef>} */ (Object.fromEntries(UPGRADES.map((u) => [u.id, u])));

/** @param {unknown} v @param {number} [most] */
function cleanLevel(v, most = MAX_LEVEL) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= most ? v : 0;
}

/** The prestige of a car. @param {CarUpgrades | null | undefined} levels */
export const rankOf = (levels) => cleanLevel(levels?.prestige, MAX_RANK);

/** Yen from this rank to the next. @param {number} rank */
export const rankPrice = (rank) => 150000 + 50000 * rank;

/** Whether every part of the car is full, which prestige asks for. @param {CarUpgrades | null | undefined} levels */
export const allFitted = (levels) => UPGRADES.every((u) => levelOf(levels, u.id) >= MAX_LEVEL);

/**
 * Cleans saved upgrade data: drops unknown cars and parts, keeps whole numbers 0..3,
 * and reads anything broken as 0 (omitted from the sparse object).
 * @param {unknown} raw
 * @returns {AllUpgrades}
 */
export function cleanUpgrades(raw) {
  /** @type {AllUpgrades} */
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [carId, parts] of Object.entries(raw)) {
    if (!CAR_IDS.has(carId) || !parts || typeof parts !== 'object' || Array.isArray(parts)) continue;
    /** @type {CarUpgrades} */
    const clean = {};
    let hasAny = false;
    for (const [partId, val] of Object.entries(parts)) {
      if (!(partId in PART_BY_ID)) continue;
      const lvl = cleanLevel(val);
      if (lvl > 0) {
        clean[/** @type {UpgradeId} */ (partId)] = lvl;
        hasAny = true;
      }
    }
    const rank = rankOf(/** @type {CarUpgrades} */ (parts));
    if (rank) clean.prestige = rank;
    if (hasAny || rank) out[carId] = clean;
  }
  return out;
}

/** Reads and cleans the saved upgrades from `store` key `upgrades`. @returns {AllUpgrades} */
export function savedUpgrades() {
  return cleanUpgrades(store.get('upgrades', {}));
}

/** Cleans and persists all upgrades to `store` key `upgrades`. @param {unknown} all @returns {AllUpgrades} */
export function saveUpgrades(all) {
  const clean = cleanUpgrades(all);
  store.set('upgrades', clean);
  return clean;
}

/**
 * Returns the cleaned level (0..3) of one part on a car.
 * @param {CarUpgrades | null | undefined} levels
 * @param {UpgradeId} partId
 */
export function levelOf(levels, partId) {
  return cleanLevel(levels?.[partId]);
}

/**
 * Returns a new tuned copy of `spec` without mutating the original.
 * At level 0 for every part the numbers equal the plain car's.
 * @param {import('./specs.js').CarSpec} spec
 * @param {CarUpgrades | null | undefined} levels
 * @returns {TunedCarSpec}
 */
export function tuned(spec, levels) {
  const engineLvl = levelOf(levels, 'engine');
  const tiresLvl = levelOf(levels, 'tires');
  const armorLvl = levelOf(levels, 'armor');
  const nitrousLvl = levelOf(levels, 'nitrous');
  const skillsLvl = levelOf(levels, 'skills');

  const rank = rankOf(levels);
  const torqueMul = PART_BY_ID.engine.torque[engineLvl] + RANK.torque * rank;
  const gripMul = PART_BY_ID.tires.grip[tiresLvl] + RANK.grip * rank;
  const brakeMul = PART_BY_ID.tires.brake[tiresLvl] + RANK.brake * rank;

  return {
    ...spec,
    engine: {
      ...spec.engine,
      peakTorque: spec.engine.peakTorque * torqueMul,
    },
    tire: {
      ...spec.tire,
      mu: spec.tire.mu * gripMul,
      rearMu: spec.tire.rearMu * gripMul,
    },
    brake: spec.brake * brakeMul,
    tune: {
      wear: PART_BY_ID.tires.wear[tiresLvl] + RANK.wear * rank,
      armor: PART_BY_ID.armor.armor[armorLvl] * RANK.armor ** rank,
      bottle: PART_BY_ID.nitrous.bottle[nitrousLvl] + RANK.bottle * rank,
      charge: PART_BY_ID.skills.charge[skillsLvl] + RANK.charge * rank,
    },
  };
}

/**
 * Pure purchase attempt. Returns `{ ok: false, all, money, cost: 0 }` with nothing changed
 * if the car or part is unknown, the part is already at level 3, or money is insufficient.
 * @param {AllUpgrades} all
 * @param {string} carId
 * @param {UpgradeId} partId
 * @param {number} money
 * @returns {{ ok: boolean, all: AllUpgrades, money: number, cost: number }}
 */
export function buy(all, carId, partId, money) {
  if (!CAR_IDS.has(carId) || !(partId in PART_BY_ID)) {
    return { ok: false, all, money, cost: 0 };
  }
  const part = PART_BY_ID[partId];
  const cur = cleanLevel(all?.[carId]?.[partId]);
  if (cur >= MAX_LEVEL) {
    return { ok: false, all, money, cost: 0 };
  }
  const cost = part.prices[cur];
  if (!Number.isFinite(money) || money < cost) {
    return { ok: false, all, money, cost: 0 };
  }
  const nextCar = { ...(all?.[carId] || {}), [partId]: cur + 1 };
  const nextAll = { ...(all || {}), [carId]: nextCar };
  return { ok: true, all: nextAll, money: money - cost, cost };
}

/**
 * Pure attempt to raise a car's prestige by one rank: only with all five parts full, and only yen pays for it.
 * @param {AllUpgrades} all @param {string} carId @param {number} money
 * @returns {{ ok: boolean, all: AllUpgrades, money: number, cost: number }}
 */
export function raise(all, carId, money) {
  const levels = all?.[carId];
  const rank = rankOf(levels);
  const cost = rankPrice(rank);
  if (!allFitted(levels) || rank >= MAX_RANK || !(money >= cost)) return { ok: false, all, money, cost: 0 };
  return { ok: true, all: { ...all, [carId]: { ...levels, prestige: rank + 1 } }, money: money - cost, cost };
}

/**
 * Returns the three garage bars with upgrade bonuses applied, capped at 10 and rounded.
 * @param {import('./specs.js').CarSpec} spec
 * @param {CarUpgrades | null | undefined} levels
 * @returns {{ topSpeed: number, handling: number, accel: number }}
 */
export function barsOf(spec, levels) {
  const engineLvl = levelOf(levels, 'engine');
  const tiresLvl = levelOf(levels, 'tires');
  const rank = rankOf(levels);
  const clampBar = (/** @type {number} */ v) => Math.min(10, Math.max(0, Math.round(v)));
  return {
    topSpeed: clampBar(spec.bars.topSpeed + engineLvl * 0.3 + rank * 0.15),
    handling: clampBar(spec.bars.handling + tiresLvl * 0.4 + rank * 0.12),
    accel: clampBar(spec.bars.accel + engineLvl * 0.4 + rank * 0.15),
  };
}
