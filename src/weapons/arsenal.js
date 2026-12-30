/**
 * Gadget weapons for player pursuits, police countermeasures and street racers,
 * after Need for Speed Rivals.
 * Pure rules: no three.js, no DOM, no clock; identical steps with identical `rand` match.
 */

import { clamp, lerp, wrapAngle } from '../core/mathx.js';
import { levelOf } from './levels.js';

const DEG = Math.PI / 180;
const EPS = 1e-9;

/** Maximum charge bars the player can hold. */
export const MAX_BARS = 3;
/** Charge bars the player starts a drive with. */
export const START_BARS = 1;

/** The first five weapons, on slots 1 to 5: what an `Arsenal` has until `equip` says what the run has found. */
export const PLAYER_SLOTS = /** @type {readonly WeaponId[]} */ (['emp', 'shockwave', 'mine', 'turbo', 'jammer']);
const PLAYER_SLOT_COUNT = PLAYER_SLOTS.length;

/** Player weapon definitions and tuning numbers. */
export const WEAPONS = {
  emp: {
    id: /** @type {'emp'} */ ('emp'),
    name: 'EMP',
    cost: 1,
    range: 90,
    heliRange: 120,
    heliMinHeat: 3,
    coneDeg: 18,
    lockTime: 0.9,
    grace: 0.35,
    rest: 0,
    failRest: 0.6,
    stallTime: 3.5,
    steerScale: 0.5,
    damage: 30,
    back: 0,
    heliBlindTime: 6,
  },
  shockwave: {
    id: /** @type {'shockwave'} */ ('shockwave'),
    name: 'SHOCKWAVE',
    cost: 1,
    radius: 22,
    pushNear: 14,
    pushFar: 4,
    massRef: 1500,
    massMin: 0.5,
    massMax: 1.4,
    spinMax: 2.5,
    damageNear: 45,
    damageFar: 10,
    civilianScale: 0.4,
    rest: 1.5,
  },
  mine: {
    id: /** @type {'mine'} */ ('mine'),
    name: 'LAND MINE',
    cost: 0.5,
    dropBehind: 4,
    armTime: 0.6,
    life: 25,
    count: 1,
    maxCount: 4,
    triggerRadius: 2.6,
    splashRadius: 6,
    push: 3,
    splashPush: 7,
    spin: 1.5,
    damage: 52,
    splashDamage: 25,
    rest: 0.4,
  },
  turbo: {
    id: /** @type {'turbo'} */ ('turbo'),
    name: 'TURBO LONG',
    cost: 1,
    charge: 2.4,
    duration: 4,
    gain: 16,
    floor: 60,
    weak: 0.5,
    tired: 8,
    leak: 0.45,
    sick: 1,
    push: 14,
    easeIn: 0.12,
  },
  sprint: {
    id: /** @type {'sprint'} */ ('sprint'),
    name: 'TURBO SHOT',
    cost: 1,
    charge: 1.7,
    duration: 1.3,
    gain: 24,
    floor: 66,
    weak: 0.4,
    tired: 5,
    leak: 0.35,
    sick: 1,
    push: 27,
    easeIn: 0.05,
  },
  oil: {
    id: /** @type {'oil'} */ ('oil'),
    name: 'OIL TRAIL',
    cost: 1,
    duration: 1.6,
    width: 1.9,
    hold: 4,
    rest: 2,
  },
  dump: {
    id: /** @type {'dump'} */ ('dump'),
    name: 'HEAT DUMP',
    cost: 0.5,
    from: 88,
    cool: 82,
    full: 112,
    duration: 2.4,
    push: 17,
    leak: 0.5,
    rest: 3,
  },
  chain: {
    id: /** @type {'chain'} */ ('chain'),
    name: 'CHAIN ARC',
    cost: 1,
    range: 70,
    heliRange: 0,
    lockTime: 0.9,
    cars: 3,
    jump: 16,
    damage: 25,
    stallTime: 1.5,
    rest: 1,
  },
  radio: {
    id: /** @type {'radio'} */ ('radio'),
    name: 'RADIO BURST',
    cost: 1.5,
    radius: 11,
    wider: 2,
    widest: 36,
    damage: 22,
    perHeat: 7,
    stallTime: 1.5,
    rest: 2,
  },
  ghost: {
    id: /** @type {'ghost'} */ ('ghost'),
    name: 'STEALTH',
    cost: 1,
    duration: 6,
    near: 18,
    bonus: 1.5,
    decoy: 0,
    rest: 6,
  },
  pulse: {
    id: /** @type {'pulse'} */ ('pulse'),
    name: 'PULSE WAVE',
    cost: 1,
    range: 30,
    coneDeg: 26,
    damage: 32,
    push: 15,
    lift: 26,
    civilianScale: 0.5,
    rest: 1.5,
  },
  flame: {
    id: /** @type {'flame'} */ ('flame'),
    name: 'FLAMETHROWER',
    cost: 1,
    duration: 2.4,
    reach: 15,
    coneDeg: 17,
    dps: 46,
    after: 2.5,
    afterDps: 12,
    rest: 2,
  },
  jammer: {
    id: /** @type {'jammer'} */ ('jammer'),
    name: 'JAMMER',
    cost: 1,
    duration: 9,
    rest: 4,
    heliRange: 260,
    blind: 0.6,
  },
};

/** Police weapon definitions and heat gates. */
export const POLICE_WEAPONS = {
  startDelay: 10,
  hitPeace: 5,
  emp: {
    minHeat: 3,
    kind: 'police-fast',
    lockTime: 1.8,
    range: 60,
    coneDeg: 14,
    grace: 0.3,
    cooldown: 14,
    stallTime: 3.4,
  },
  mine: {
    minHeat: 4,
    slot: 'front',
    cooldown: 9,
    maxCount: 2,
    dropBehind: 4,
    minAhead: 45,
    minAheadTime: 1.2,
    armTime: 0.6,
    life: 25,
    triggerRadius: 2.6,
    hull: 0.03,
  },
  shockwave: {
    minHeat: 5,
    kind: 'police-heavy',
    cooldown: 16,
    triggerRadius: 13,
    chargeTime: 0.45,
    least: 0.18,
    radius: 18,
    push: 8,
  },
};

/** Helicopter-dropped police mine timings, cap and hit immunity window. */
export const HELI_MINE = {
  fallTime: 0.55,
  armTime: 0.35,
  life: 11,
  maxCount: 24,
  safeTime: 2.5,
  hull: 0.018,
};

/** Street racer weapon definitions and rules. */
export const RACER_WEAPONS = {
  list: /** @type {readonly AiWeaponId[]} */ (['emp', 'shockwave', 'mine', 'turbo', 'oil', 'jammer', 'chain', 'pulse']),
  hostileTime: 25,
  duelGrace: 3,
  ramSpeed: 4,
  hitPeace: 5,
  emp: {
    minRange: 8,
    maxRange: 55,
    coneDeg: 14,
    lockTime: 1.6,
    grace: 0.3,
    cooldown: 14,
    stallTime: 3.4,
    unitStallTime: 2.5,
  },
  shockwave: {
    triggerRadius: 13,
    chargeTime: 0.45,
    least: 0.18,
    radius: 18,
    push: 8,
    unitPush: 8,
    cooldown: 16,
  },
  mine: {
    minBehind: 30,
    maxBehind: 120,
    dropBehind: 4,
    armTime: 0.6,
    life: 20,
    maxCount: 2,
    triggerRadius: 2.6,
    hull: 0.03,
    unitPush: 3,
    unitSpin: 1.5,
    cooldown: 10,
  },
  turbo: {
    minBehind: 40,
    straightDist: 200,
    minBendRadius: 150,
    chargeTime: 1.2,
    burstTime: 3,
    burstFactor: 1.35,
    tiredTime: 5,
    tiredFactor: 0.9,
    cooldown: 18,
  },
  oil: {
    minBehind: 8,
    maxBehind: 35,
    maxSide: 4,
    duration: 1.6,
    width: 1.9,
    hold: 3,
    cooldown: 16,
  },
  jammer: {
    duration: 6,
    hudRange: 80,
    cooldown: 22,
  },
  chain: {
    range: 45,
    lockTime: 1.4,
    grace: 0.3,
    stallTime: 1.2,
    jumpRange: 14,
    cooldown: 18,
  },
  pulse: {
    minRange: 6,
    maxRange: 26,
    coneDeg: 22,
    chargeTime: 0.45,
    hull: 0.04,
    push: 9,
    unitPush: 9,
    unitSpin: 1,
    cooldown: 16,
  },
  unmarkedVsRacer: {
    stallTime: 2,
  },
};

/**
 * Whether a car that is gathering its shockwave lets it go now: when it is ready, or sooner when the player is about to get out of its reach. It used to stand
 * where it was and hit nobody (Jc): at speed they had left the circle long before it was charged.
 * @param {{ time: number, dist?: number }} charge @param {number} dist to the player @param {{ chargeTime: number, least: number, radius: number }} cfg
 */
function letsGo(charge, dist, cfg) {
  const leaves = dist > cfg.radius * 0.6 && dist > (charge.dist ?? dist);
  charge.dist = dist;
  return charge.time + EPS >= cfg.chargeTime || (leaves && charge.time + EPS >= cfg.least);
}

/** Whether a wave that starts now would still catch the player when it can first go off. @param {{ x: number, z: number, vx: number, vz: number }} c @param {{ x: number, z: number, vx: number, vz: number }} player @param {{ triggerRadius: number, least: number, radius: number }} cfg */
const catches = (c, player, cfg) => Math.hypot(c.x - player.x, c.z - player.z) <= cfg.triggerRadius + EPS
  && Math.hypot(c.x - player.x + (c.vx - player.vx) * cfg.least * 1.2, c.z - player.z + (c.vz - player.vz) * cfg.least * 1.2) < cfg.radius;

/** The most heat that counts for a weapon that grows with it. */
const HEAT_COUNTS = 8;
const PULSE_COS = Math.cos(WEAPONS.pulse.coneDeg * DEG);
const FLAME_COS = Math.cos(WEAPONS.flame.coneDeg * DEG);
/** CHAIN ARC locks on to whoever is near, behind too: that is where the police are. */
const ALL_ROUND = -1;
const EMP_COS = Math.cos(WEAPONS.emp.coneDeg * DEG);
const POLICE_EMP_COS = Math.cos(POLICE_WEAPONS.emp.coneDeg * DEG);
const RACER_EMP_COS = Math.cos(RACER_WEAPONS.emp.coneDeg * DEG);
const RACER_PULSE_COS = Math.cos(RACER_WEAPONS.pulse.coneDeg * DEG);

/** When a broken turbo coughs, in shares of its wind-up. */
export const COUGHS = [[0.16, 0.26], [0.4, 0.5], [0.62, 0.72]];
/** What its engine revs up to at each cough and sinks to between them, as shares of the redline, and how fast (s). It catches at `caught` of the wind-up. */
const REVS = { peaks: [0.7, 0.8, 0.9], low: 0.25, up: 0.1, down: 0.07, caught: 0.75 };
/** The gaps in the burst of a broken turbo: when, in shares of the burst, at level 1 and at level 2, and how long (s). */
const GAPS = { worst: [0.3, 0.62], bad: [0.45], long: 0.12 };

/** The revs of an engine that a broken turbo winds up, as a share of the redline. @param {number} gone share of the wind-up @param {number} seconds it lasts */
export function coughRevs(gone, seconds) {
  let revs = REVS.low;
  COUGHS.forEach(([at], i) => {
    const t = (gone - at) * seconds;
    if (t < 0) return;
    const rise = REVS.peaks[i] - REVS.low;
    revs = Math.max(revs, REVS.low + rise * (t < REVS.up ? t / REVS.up : Math.exp((REVS.up - t) / REVS.down)));
  });
  return revs;
}

/** @typedef {'emp' | 'shockwave' | 'mine' | 'turbo' | 'sprint' | 'jammer' | 'oil' | 'dump' | 'chain' | 'radio' | 'ghost' | 'pulse' | 'flame'} WeaponId */
/** @typedef {'emp' | 'shockwave' | 'mine' | 'turbo' | 'oil' | 'jammer' | 'chain' | 'pulse'} AiWeaponId */
/** @typedef {'player' | 'police' | 'racer'} ActorSide */
/** @typedef {'bumper' | 'door' | 'front' | 'row' | null} SwarmSlot */
/** `temp` is the engine's, C; `n2oOn` whether nitrous flows. @typedef {{ x: number, y?: number, z: number, yaw: number, vx: number, vz: number, speed: number, temp?: number, n2oOn?: boolean }} PlayerState */
/**
 * What the engine weapons do to the player's car this step: the push in m/s2, the share of its torque the engine has and the strain a second (strain.js).
 * `phase` is a turbo's, `seconds` how much longer it lasts, `sick` how broken that turbo is, `short` whether it is TURBO SHOT, `coughs` how often it has coughed.
 * `revs` is what the engine turns at, as a share of the redline, while the clutch slips by `slip` (0 to 1); `gap` a hole in the burst of a broken one.
 * @typedef {{ revs: number, slip: number, gap: boolean, push: number, torque: number, leak: number, phase: '' | 'charge' | 'burst' | 'tired', seconds: number, sick: number, short: boolean, coughs: number, hot: boolean, oil: { width: number, hold: number } | null }} EngineOrder
 */
/**
 * @typedef {{
 *   id: number | string,
 *   x: number,
 *   z: number,
 *   vx: number,
 *   vz: number,
 *   yaw: number,
 *   mass: number,
 *   unit: boolean,
 *   racer: boolean,
 *   kind: string,
 *   slot: SwarmSlot,
 *   clear: boolean,
 *   hostile?: number,
 *   hunts?: boolean,
 *   raceId?: number | null,
 *   raceGap?: number,
 *   straight?: boolean,
 *   quarry?: number | string | null,
 *   chasedBy?: number | string | null,
 *   fooled?: boolean,
 *   hp?: number,
 * }} CarEntry
 */
/** @typedef {{ id: number | string, x: number, z: number, clear: boolean }} HeliEntry */
/**
 * @typedef {{
 *   player: PlayerState,
 *   fire: readonly boolean[],
 *   cars: CarEntry[],
 *   helis: HeliEntry[],
 *   heat: number,
 *   chase: string | boolean | null,
 *   chaseTime: number,
 *   rally: boolean,
 *   duel?: number | string | null,
 *   duelTime?: number,
 *   clearPair?: ((aId: number | string, bId: number | string) => boolean) | null,
 * }} ArsenalScene
 */
/**
 * @typedef {(
 *   | { type: 'stall', id: number | string, time: number, by?: ActorSide }
 *   | { type: 'push', id: number | string, dvx: number, dvz: number, spin: number, damage: number, lift?: number, by?: ActorSide }
 *   | { type: 'slow', id: number | string, keep: number, spin: number, damage: number, by?: ActorSide }
 *   | { type: 'damage', id: number | string, damage: number, by?: ActorSide }
 *   | { type: 'heliBlind', id: number | string, time: number, by?: ActorSide }
 *   | { type: 'playerStall', time: number, by?: ActorSide }
 *   | { type: 'playerPush', dvx: number, dvz: number, by?: ActorSide }
 *   | { type: 'playerBlast', x: number, z: number, hull: number, by: ActorSide }
 *   | { type: 'playerPulse', x: number, z: number, hull: number, dvx: number, dvz: number, by: ActorSide }
 *   | { type: 'turbo', id: number | string, phase: '' | 'charge' | 'burst' | 'tired', factor: number, time: number, by: 'racer' }
 *   | { type: 'oil', id: number | string, x: number, z: number, yaw: number, speed: number, width: number, hold: number, by: 'racer' }
 *   | { type: 'fx', kind: string, x: number, z: number, by: ActorSide, from?: number | string, to?: number | string | null, heli?: boolean, load?: number, chain?: boolean }
 * )} ArsenalEffect
 */
/** @typedef {{ id: number | string, progress: number }} LockView */
/** @typedef {{ id: WeaponId | null, level: number, ready: boolean, rest: number, lock: LockView | null, work: number, warm: number }} SlotView */
/** @typedef {{ kind: 'emp' | 'shockwave' | 'chain' | 'pulse' | 'missile', progress: number, from: number | string, by: 'police' | 'racer', timeLeft: number }} ThreatView */
/** @typedef {{ id: number | string, kind: 'emp' | 'shockwave' | 'chain' | 'pulse' | 'turbo' | 'oil', progress: number, timeLeft: number, by: 'police' | 'racer' }} ChargeView */
/** @typedef {{ x: number, z: number, armed: boolean, by: ActorSide, heli?: boolean, falling?: boolean, fallFrac?: number, dropY?: number, dropX?: number, dropZ?: number, floor?: number }} MineView */
/**
 * @typedef {{
 *   bars: number,
 *   maxBars: number,
 *   slots: SlotView[],
 *   threat: ThreatView | null,
 *   charges: ChargeView[],
 *   mines: MineView[],
 *   stalled: boolean,
 *   jamming: number,
 *   racerJam: number,
 *   playerBoost: number,
 *   jam: number,
 * }} ArsenalView
 */
/** @typedef {{ id: number | string, kind: 'car' | 'heli', time: number, out: number }} PlayerLock */
/** @typedef {{ rest: number, lock: PlayerLock | null }} SlotState */
/** @typedef {{ x: number, z: number, age: number, armed: boolean, by: ActorSide, heli?: boolean, dropY?: number, dropX?: number, dropZ?: number, floor?: number, from?: number | string, fallTime?: number, armTime?: number, life?: number }} MineState */
/** @typedef {{ id: number | string, time: number, out: number }} EmpLockState */
/** @typedef {{ id: number | string, targetId: number | string, time: number, out: number }} PairEmpState */
/** @typedef {{ id: number | string, time: number }} ShockChargeState */
/** @typedef {{ phase: 'charge' | 'burst' | 'tired', time: number }} RacerTurboState */

/**
 * Mixes a 32-bit integer uniformly for deterministic racer weapon selection.
 * @param {number} n
 * @returns {number}
 */
function mixId(n) {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Converts a numeric or string racer id into a stable 32-bit seed.
 * @param {number | string} id
 * @returns {number}
 */
function hashId(id) {
  if (typeof id === 'number' && Number.isFinite(id)) return Math.trunc(id) | 0;
  const s = String(id ?? '');
  let h = 2166136261 | 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

/**
 * Returns the two distinct permanent weapons carried by a street racer with the given id.
 * @param {number | string} id
 * @returns {readonly [AiWeaponId, AiWeaponId]}
 */
export function racerKit(id) {
  const list = RACER_WEAPONS.list;
  const h1 = mixId(hashId(id));
  const h2 = mixId(h1 ^ 0x9e3779b9);
  const first = h1 % list.length;
  const second = (first + 1 + (h2 % (list.length - 1))) % list.length;
  return [list[first], list[second]];
}

/**
 * True when a street racer carries `weapon` in its permanent kit.
 * @param {number | string} id
 * @param {AiWeaponId} weapon
 */
export function racerHas(id, weapon) {
  const kit = racerKit(id);
  return kit[0] === weapon || kit[1] === weapon;
}

/**
 * Returns the first permanent weapon carried by a street racer with the given id.
 * @param {number | string} id
 * @returns {AiWeaponId}
 */
export function racerWeaponOf(id) {
  return racerKit(id)[0];
}

/**
 * Returns the distance if `(tx, tz)` is within `[minRange, maxRange]` and inside the forward cone
 * of `(ox, oz, oyaw)` defined by `cosHalf`, otherwise -1.
 * @param {number} ox @param {number} oz @param {number} oyaw
 * @param {number} tx @param {number} tz @param {number} cosHalf @param {number} maxRange @param {number} [minRange]
 * @returns {number}
 */
function targetInCone(ox, oz, oyaw, tx, tz, cosHalf, maxRange, minRange = 1e-6) {
  const dx = tx - ox;
  const dz = tz - oz;
  const dist = Math.hypot(dx, dz);
  if (dist <= 1e-6 || dist < minRange - EPS || dist > maxRange + EPS) return -1;
  const dot = dx * Math.sin(oyaw) + dz * Math.cos(oyaw);
  return dot >= dist * cosHalf - EPS ? dist : -1;
}

/**
 * Returns true if `(ux, uz)` lies inside the rear cone of `(px, pz, pyaw)`.
 * @param {number} px @param {number} pz @param {number} pyaw
 * @param {number} ux @param {number} uz @param {number} cosHalf
 * @returns {boolean}
 */
function inRearCone(px, pz, pyaw, ux, uz, cosHalf) {
  const dx = ux - px;
  const dz = uz - pz;
  const dist = Math.hypot(dx, dz);
  if (dist <= 1e-6) return false;
  const dot = -(dx * Math.sin(pyaw) + dz * Math.cos(pyaw));
  return dot >= dist * cosHalf - EPS;
}

/**
 * Returns distance if an unmarked unit meets the police EMP lock geometry and clear line against `target`.
 * @param {CarEntry} car
 * @param {{ x: number, z: number, yaw: number }} target
 * @param {boolean} isClear
 * @returns {number}
 */
function policeEmpDist(car, target, isClear) {
  if (!car.unit || car.kind !== POLICE_WEAPONS.emp.kind || !isClear) return -1;
  const dist = targetInCone(car.x, car.z, car.yaw, target.x, target.z, POLICE_EMP_COS, POLICE_WEAPONS.emp.range);
  if (dist < 0) return -1;
  return inRearCone(target.x, target.z, target.yaw, car.x, car.z, POLICE_EMP_COS) ? dist : -1;
}

/**
 * Returns distance if a racer meets the racer EMP geometry and clear line against `target`.
 * @param {CarEntry} racer
 * @param {{ x: number, z: number }} target
 * @param {boolean} isClear
 * @returns {number}
 */
function racerEmpDist(racer, target, isClear) {
  if (!racer.racer || !racerHas(racer.id, 'emp') || !isClear) return -1;
  return targetInCone(
    racer.x,
    racer.z,
    racer.yaw,
    target.x,
    target.z,
    RACER_EMP_COS,
    RACER_WEAPONS.emp.maxRange,
    RACER_WEAPONS.emp.minRange,
  );
}

/**
 * Returns true if `chaser` is inside a racer's oil trigger box (8 to 35 m behind, 4 m sideways).
 * @param {CarEntry} racer
 * @param {{ x: number, z: number, yaw: number }} chaser
 * @returns {boolean}
 */
function inOilDropZone(racer, chaser) {
  const cfg = RACER_WEAPONS.oil;
  const rfx = Math.sin(racer.yaw);
  const rfz = Math.cos(racer.yaw);
  const dx = chaser.x - racer.x;
  const dz = chaser.z - racer.z;
  const behind = -(dx * rfx + dz * rfz);
  if (behind < cfg.minBehind - EPS || behind > cfg.maxBehind + EPS) return false;
  const side = Math.abs(dx * rfz - dz * rfx);
  if (side > cfg.maxSide + EPS) return false;
  return Math.cos(wrapAngle(chaser.yaw - racer.yaw)) > 0.3;
}

/**
 * Returns true if `chaser` is 30 to 120 m behind `racer` and traveling in the same direction.
 * @param {CarEntry} racer
 * @param {{ x: number, z: number, yaw: number }} chaser
 * @returns {boolean}
 */
function inMineDropZone(racer, chaser) {
  const cfg = RACER_WEAPONS.mine;
  const rfx = Math.sin(racer.yaw);
  const rfz = Math.cos(racer.yaw);
  const dx = chaser.x - racer.x;
  const dz = chaser.z - racer.z;
  const behind = -(dx * rfx + dz * rfz);
  if (behind < cfg.minBehind - EPS || behind > cfg.maxBehind + EPS) return false;
  return Math.cos(wrapAngle(chaser.yaw - racer.yaw)) > 0.5;
}

/**
 * True when `racer` is hostile to the player (active duel rival, hunter, or positive hostility timer).
 * @param {CarEntry} racer
 * @param {number | string | null} duel
 */
function isRacerHostile(racer, duel) {
  if (!racer.racer) return false;
  if (racer.hunts) return true;
  if (duel != null && racer.id === duel) return true;
  return (racer.hostile ?? 0) > EPS;
}

/**
 * True when two racers are active rivals in the same street race.
 * @param {CarEntry} a
 * @param {CarEntry} b
 */
function sameRace(a, b) {
  return a.racer && b.racer && a.id !== b.id && a.raceId != null && a.raceId === b.raceId;
}

/**
 * True when `unit` is a police car actively chasing or trailing behind `racer`.
 * @param {CarEntry} unit
 * @param {CarEntry} racer
 */
function unitChasesRacer(unit, racer) {
  return unit.unit && (unit.quarry === racer.id || racer.chasedBy === unit.id);
}

/**
 * True when `unit` is chasing `racer` or sits physically behind it heading the same way.
 * @param {CarEntry} unit
 * @param {CarEntry} racer
 */
function unitBehindRacer(unit, racer) {
  if (!unit.unit) return false;
  if (unitChasesRacer(unit, racer)) return true;
  const dx = unit.x - racer.x;
  const dz = unit.z - racer.z;
  const behind = -(dx * Math.sin(racer.yaw) + dz * Math.cos(racer.yaw));
  return behind > 0 && Math.cos(wrapAngle(unit.yaw - racer.yaw)) > 0.3;
}

/**
 * Chooses the spin direction for a car hit by the player's shockwave.
 * @param {CarEntry} car @param {PlayerState} player
 * @returns {number}
 */
function shockwaveSpinSign(car, player) {
  const relYaw = wrapAngle(car.yaw - player.yaw);
  if (Math.abs(relYaw) > 1e-6) return relYaw > 0 ? 1 : -1;
  const dx = car.x - player.x;
  const dz = car.z - player.z;
  const lat = dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw);
  return lat >= 0 ? 1 : -1;
}

/**
 * Decrements every cooldown timer in a map and deletes entries that hit zero.
 * @param {Map<number | string, number>} map
 * @param {number} dt
 */
function tickCooldowns(map, dt) {
  for (const [id, left] of map) {
    const next = left - dt;
    if (next <= EPS) map.delete(id);
    else map.set(id, next);
  }
}

/**
 * Stateful pure runner for player, police and street racer gadget weapons.
 */
export class Arsenal {
  /**
   * @param {{ rand?: () => number }} [options]
   */
  constructor({ rand = Math.random } = {}) {
    /** @type {() => number} */
    this.rand = rand;
    /** Null is an empty slot. @type {(WeaponId | null)[]} */
    this.slots = [...PLAYER_SLOTS];
    this.levels = this.slots.map(() => 1);
    /** Police heat of this step, for PUBLIC ENEMY. */
    this.heat = 0;
    /** A shockwave PHOENIX CHASSIS gives away, whatever the slots hold. */
    this.freeWave = false;
    /** What HEAT DUMP does once to the engine, for the Drive to take: the coolant's new temperature and the strain. @type {{ cool: number, load: number } | null} */
    this.dumped = null;
    /** Seconds STEALTH still hides the car. */
    this._veilLeft = 0;
    /** What STEALTH asks the Drive for, once: how long, and whether the car that is not there can be seen. @type {{ time: number, decoy: boolean } | null} */
    this.haunt = null;
    /** Seconds since each police car the player wrecked lately, for PULSE WAVE. @type {number[]} */
    /** Seconds the FLAMETHROWER still blows, and what it has set on fire, with the seconds each burns on. */
    this._flameLeft = 0;
    this._burnTick = 0;
    this._flamed = false;
    /** @type {Map<number | string, number>} */
    this._afire = new Map();
    /** Powerup ids that worked in the last step, for the HUD strip. @type {string[]} */
    this.procced = [];
    this._teslaCd = 0;
    this._flameTick = 0;
    /** @type {{ x: number, z: number, id?: number | string, delay: number }[]} */
    this._shrapnelQueue = [];
    /** @type {Map<number | string, number>} */
    this._shrapnelIds = new Map();
    this._powerClock = 0;
    /** The coolant as last seen. */
    this._temp = 0;
    /** Seconds until MIRROR PAINT throws back the next attack. */
    this._mirror = 0;
    /** @type {number} */
    this.bars = START_BARS;
    /** @type {Partial<import('../race/items.js').RunMods> | null} */
    this.run = null;
    /** @type {SlotState[]} */
    this._slotState = Array.from({ length: PLAYER_SLOT_COUNT }, () => ({ rest: 0, lock: null }));
    /** @type {number} */
    this._turboLeft = 0;
    /** @type {number} */
    this._turboElapsed = 0;
    /** The turbo at work or the last one that was. @type {'turbo' | 'sprint'} */
    this._turbo = 'turbo';
    /** Its numbers from when it was fired: its slot may go to another weapon meanwhile. @type {(typeof WEAPONS)['turbo' | 'sprint']} */
    this._blown = this.num('turbo');
    /** Seconds the turbo still charges, the speed its burst goes to, and seconds the engine is tired after it. */
    this._charge = 0;
    /** Which of its COUGHS it is in. */
    this._cough = -1;
    this._cap = 0;
    this._tired = 0;
    /** Seconds OIL TRAIL still pours, and HEAT DUMP still pushes; how hot the engine was. */
    this._oilLeft = 0;
    this._dumpLeft = 0;
    /** @type {EngineOrder} */
    this.engine = { revs: 0, slip: 0, gap: false, push: 0, torque: 1, leak: 0, phase: '', seconds: 0, sick: 0, short: false, coughs: 0, hot: false, oil: null };
    /** @type {number} */
    this._jamLeft = 0;
    /** @type {Set<number | string>} */
    this._jammedHelis = new Set();
    /** @type {MineState[]} */
    this._playerMines = [];
    /** @type {MineState[]} */
    this._policeMines = [];
    /** @type {MineState[]} */
    this._racerMines = [];
    /** @type {EmpLockState | null} */
    this._policeEmp = null;
    /** @type {number} */
    this._empCd = 0;
    /** @type {number} */
    this._mineCd = 0;
    /** @type {ShockChargeState | null} */
    this._shockCharge = null;
    /** @type {number} */
    this._shockCd = 0;
    /** @type {EmpLockState | null} */
    this._racerEmp = null;
    /** @type {ShockChargeState | null} */
    this._racerShock = null;
    /** @type {EmpLockState | null} */
    this._racerChain = null;
    /** @type {ShockChargeState | null} */
    this._racerPulse = null;
    /** @type {Map<number | string, number>} */
    this._racerEmpCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerShockCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerMineCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerTurboCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerOilCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerJamCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerChainCd = new Map();
    /** @type {Map<number | string, number>} */
    this._racerPulseCd = new Map();
    /** @type {Map<number | string, number>} */
    this._unitRacerEmpCd = new Map();
    /** @type {Map<number | string, PairEmpState>} */
    this._racerUnitEmps = new Map();
    /** @type {Map<number | string, ShockChargeState>} */
    this._racerUnitShocks = new Map();
    /** @type {Map<number | string, PairEmpState>} */
    this._racerUnitChains = new Map();
    /** @type {Map<number | string, ShockChargeState>} */
    this._racerUnitPulses = new Map();
    /** @type {Map<number | string, RacerTurboState>} */
    this._racerTurbos = new Map();
    /** @type {Map<number | string, number>} */
    this._racerOils = new Map();
    /** @type {Map<number | string, number>} */
    this._racerJams = new Map();
    /** @type {Map<number | string, PairEmpState>} */
    this._unitRacerEmps = new Map();
    /** @type {number} */
    this._racerJamNear = 0;
    /** @type {number} */
    this._peace = 0;
    /** @type {number} */
    this._heliMineSafe = 0;
    /** @type {number} */
    this._playerStall = 0;
    /** A gunship that takes aim or whose missile flies, and one that has hit: the Drive tells (police/gunship.js). @type {{ progress: number, timeLeft: number, from: number } | null} */
    this.airLock = null;
    /** @type {{ from: number, stall: number } | null} */
    this.missileHit = null;
    this.reset();
  }

  /** Resets the arsenal for a new drive: 1 charge bar, no mines, nothing resting or active. */
  reset() {
    this.bars = START_BARS;
    this._slotState = Array.from({ length: PLAYER_SLOT_COUNT }, () => ({ rest: 0, lock: null }));
    this._turboLeft = 0;
    this._turboElapsed = 0;
    this._charge = this._cap = this._tired = this._oilLeft = this._dumpLeft = this._flameLeft = this._veilLeft = 0;
    this.haunt = null;
    this._afire.clear();
    Object.assign(this.engine, { push: 0, torque: 1, leak: 0, slip: 0, gap: false, phase: '', oil: null });
    this._jamLeft = 0;
    this._jammedHelis.clear();
    this._playerMines = [];
    this._policeMines = [];
    this._racerMines = [];
    this._policeEmp = null;
    this._empCd = 0;
    this._mineCd = 0;
    this._shockCharge = null;
    this._shockCd = 0;
    this._racerEmp = null;
    this._racerShock = null;
    this._racerChain = null;
    this._racerPulse = null;
    this._racerEmpCd.clear();
    this._racerShockCd.clear();
    this._racerMineCd.clear();
    this._racerTurboCd.clear();
    this._racerOilCd.clear();
    this._racerJamCd.clear();
    this._racerChainCd.clear();
    this._racerPulseCd.clear();
    this._unitRacerEmpCd.clear();
    this._racerUnitEmps.clear();
    this._racerUnitShocks.clear();
    this._racerUnitChains.clear();
    this._racerUnitPulses.clear();
    this._racerTurbos.clear();
    this._racerOils.clear();
    this._racerJams.clear();
    this._unitRacerEmps.clear();
    this._racerJamNear = 0;
    this._peace = 0;
    this._heliMineSafe = 0;
    this._playerStall = 0;
    this.airLock = null;
    this.missileHit = null;
    this.freeWave = false;
    this._mirror = 0;
    this.procced = [];
    this._teslaCd = 0;
    this._flameTick = 0;
    this._shrapnelQueue = [];
    this._shrapnelIds.clear();
    this._powerClock = 0;
  }

  /** Takes the weapons the run has. A slot whose weapon is another one starts fresh. @param {({ id: WeaponId, level: number } | null)[]} slots */
  equip(slots) {
    slots.forEach((s, i) => {
      if (this.slots[i] !== (s?.id ?? null)) this._slotState[i] = { rest: 0, lock: null };
      this.slots[i] = s?.id ?? null;
      this.levels[i] = s?.level ?? 0;
    });
  }

  /**
   * A weapon's numbers now: its level's, and what the items of the run do to its reach, its time and its damage.
   * @template {WeaponId} T @param {T} id @returns {typeof WEAPONS[T]}
   */
  num(id) {
    /** @type {any} */
    const w = { ...WEAPONS[id], ...levelOf(id, this.levels[this.slots.indexOf(id)] || 1) };
    const { range = 1, time = 1, damage = 1, enemy = 0 } = this.run ?? {};
    for (const k of ['range', 'heliRange', 'radius', 'splashRadius', 'triggerRadius', 'jump']) if (w[k]) w[k] *= range;
    if (w.radius) w.radius = Math.min(WEAPONS.radio.widest, w.radius);
    for (const k of ['stallTime', 'heliBlindTime', 'duration']) if (w[k]) w[k] *= time;
    for (const k of ['damage', 'damageNear', 'damageFar', 'splashDamage', 'perHeat', 'perWreck']) if (w[k]) w[k] *= damage * (1 + enemy * this.heat);
    return w;
  }

  /** A weapon of the player's has hit somebody: SPARK RETURN and what an EMP gives back, half of the cost at most. @param {number} cost @param {number} [back] */
  _landed(cost, back = 0) {
    this.earn(Math.min(cost / 2, back + (this.run?.spark ?? 0)));
  }

  /** A shot that could not be: its bars and its rest are given back. @param {WeaponId} id */
  takeBack(id) {
    this.earn(WEAPONS[id].cost);
    const slot = this.slots.indexOf(id);
    if (slot >= 0) this._slotState[slot].rest = 0;
    if (id === 'ghost') this._veilLeft = 0;
  }

  /** Every police car or racer the player wrecked, for SHRAPNEL. @param {number} x @param {number} z @param {number | string} [id] */
  wreckedAt(x, z, id) {
    if (!this.run?.shrapnel) return;
    if (id !== undefined) {
      const until = this._shrapnelIds.get(id);
      if (until !== undefined && until > this._powerClock) return;
      this._shrapnelIds.set(id, this._powerClock + 2);
    }
    this._shrapnelQueue.push({ x, z, id, delay: 0 });
  }

  /** Police heat for the weapons that grow with it. */
  get wanted() {
    return Math.min(HEAT_COUNTS, Math.max(0, Math.floor(this.heat)));
  }

  /** MIRROR PAINT: whether this attack goes back to where it came from. */
  _mirrors() {
    if (!this.run?.mirror || this._mirror > EPS) return false;
    this._mirror = this.run.mirror;
    this.procced.push('mirrorPaint');
    return true;
  }

  /**
   * Adds a helicopter-dropped police stun mine without consuming the front-slot car mine cap.
   * Caps helicopter mines at `HELI_MINE.maxCount`.
   * `floor` is the height of the road it falls on, `dropX`, `dropZ` where the helicopter is.
   * @param {{ x: number, z: number, y?: number, floor?: number, dropX?: number, dropZ?: number, from?: number | string }} mine
   */
  addPoliceMine({ x, z, y = 0, floor, dropX = x, dropZ = z, from = 'heli' }) {
    let heliCount = 0;
    let firstHeli = -1;
    for (let i = 0; i < this._policeMines.length; i++) {
      if (!this._policeMines[i].heli) continue;
      if (firstHeli < 0) firstHeli = i;
      heliCount++;
    }
    if (heliCount >= HELI_MINE.maxCount && firstHeli >= 0) {
      this._policeMines.splice(firstHeli, 1);
    }
    this._policeMines.push({
      x,
      z,
      age: 0,
      armed: false,
      by: 'police',
      heli: true,
      dropY: y,
      dropX,
      dropZ,
      floor,
      from,
      fallTime: HELI_MINE.fallTime,
      armTime: HELI_MINE.armTime,
      life: HELI_MINE.life,
    });
  }

  /** Throws a shockwave for nothing at the next step, and ends the player's stall unless `unstall` is false. @param {boolean} [unstall] */
  wake(unstall = true) {
    if (unstall) this._playerStall = 0;
    this.freeWave = true;
  }

  /** Maximum charge bars allowed by the base cap plus run modifiers. */
  get maxBars() {
    return MAX_BARS + (this.run?.bars ?? 0);
  }

  /**
   * Adds weapon charge from NitrousEarn, capped at `maxBars`.
   * @param {number} charge
   * @returns {number}
   */
  earn(charge) {
    if (charge > 0) this.bars = Math.min(this.maxBars, this.bars + charge);
    return this.bars;
  }

  /** @returns {boolean} */
  _hasIncomingAttack() {
    return !!(this._policeEmp || this._shockCharge || this._racerEmp || this._racerShock || this._racerChain || this._racerPulse);
  }

  /**
   * Returns the weapon name shown on a racer's overhead tag: active/charging weapon, else first ready in kit, else first in kit.
   * @param {number | string} id
   * @returns {AiWeaponId}
   */
  tagWeapon(id) {
    if (this._racerEmp?.id === id || this._racerUnitEmps.has(id)) return 'emp';
    if (this._racerShock?.id === id || this._racerUnitShocks.has(id)) return 'shockwave';
    if (this._racerChain?.id === id || this._racerUnitChains.has(id)) return 'chain';
    if (this._racerPulse?.id === id || this._racerUnitPulses.has(id)) return 'pulse';
    if (this._racerTurbos.has(id)) return 'turbo';
    if (this._racerOils.has(id)) return 'oil';
    if (this._racerJams.has(id)) return 'jammer';
    const kit = racerKit(id);
    for (const w of kit) {
      if (this._racerWeaponReady(id, w)) return w;
    }
    return kit[0];
  }

  /** @param {number | string} id @param {AiWeaponId} w */
  _racerWeaponReady(id, w) {
    if (w === 'emp') return (this._racerEmpCd.get(id) ?? 0) <= EPS;
    if (w === 'shockwave') return (this._racerShockCd.get(id) ?? 0) <= EPS;
    if (w === 'mine') return (this._racerMineCd.get(id) ?? 0) <= EPS;
    if (w === 'turbo') return (this._racerTurboCd.get(id) ?? 0) <= EPS;
    if (w === 'oil') return (this._racerOilCd.get(id) ?? 0) <= EPS;
    if (w === 'jammer') return (this._racerJamCd.get(id) ?? 0) <= EPS;
    if (w === 'chain') return (this._racerChainCd.get(id) ?? 0) <= EPS;
    if (w === 'pulse') return (this._racerPulseCd.get(id) ?? 0) <= EPS;
    return false;
  }

  /**
   * Triggers a racer's jammer if it carries one and is ready, breaking player and police locks on it.
   * @param {CarEntry} racer
   * @param {ArsenalEffect[]} effects
   * @returns {boolean}
   */
  _triggerRacerJammer(racer, effects) {
    if (!racer.racer || !racerHas(racer.id, 'jammer')) return false;
    if (this._racerJams.has(racer.id)) return true;
    if ((this._racerJamCd.get(racer.id) ?? 0) > EPS) return false;
    this._racerJams.set(racer.id, RACER_WEAPONS.jammer.duration);
    for (const st of this._slotState) {
      if (st.lock && st.lock.kind === 'car' && st.lock.id === racer.id) {
        st.lock = null;
        st.rest = WEAPONS.emp.failRest;
      }
    }
    for (const [unitId, lock] of this._unitRacerEmps) {
      if (lock.targetId === racer.id) {
        this._unitRacerEmpCd.set(unitId, POLICE_WEAPONS.emp.cooldown);
        this._unitRacerEmps.delete(unitId);
      }
    }
    for (const [otherId, lock] of this._racerUnitChains) {
      if (lock.targetId === racer.id) {
        this._racerChainCd.set(otherId, RACER_WEAPONS.chain.cooldown);
        this._racerUnitChains.delete(otherId);
      }
    }
    effects.push({ type: 'fx', kind: 'jammer', x: racer.x, z: racer.z, by: 'racer', from: racer.id });
    return true;
  }

  /** Cancels any active player EMP locks and starts the fail rest. */
  _cancelPlayerLocks() {
    for (const st of this._slotState) {
      if (st.lock) {
        st.lock = null;
        st.rest = WEAPONS.emp.failRest;
      }
    }
  }

  /**
   * Advances all player, police and racer weapons by `dt` seconds.
   * @param {number} dt
   * @param {ArsenalScene} scene
   * @returns {{ effects: ArsenalEffect[], view: ArsenalView, playerBoost: number, jam: number }}
   */
  step(dt, scene) {
    const stepDt = Math.max(0, dt);
    const player = scene.player;
    const cars = scene.cars || [];
    const helis = scene.helis || [];
    const fire = scene.fire || [];
    const heat = scene.heat ?? 0;
    const chaseTime = scene.chaseTime ?? 0;
    const rally = !!scene.rally;
    const duel = scene.duel ?? null;
    const duelTime = scene.duelTime ?? 0;
    const inDuelGrace = duel != null && duelTime + EPS < RACER_WEAPONS.duelGrace;
    const clearPair = scene.clearPair || null;
    this.heat = heat;
    this._temp = player.temp ?? 0;
    this.procced.length = 0;
    this._powerClock += stepDt;
    for (const [id, until] of this._shrapnelIds) {
      if (until <= this._powerClock) this._shrapnelIds.delete(id);
    }
    this._mirror = Math.max(0, this._mirror - stepDt);

    /** @type {ArsenalEffect[]} */
    const effects = [];

    this._playerStall = Math.max(0, this._playerStall - stepDt);
    this._peace = Math.max(0, this._peace - stepDt);
    this._heliMineSafe = Math.max(0, this._heliMineSafe - stepDt);
    // Past heat 5 the police load faster, twice as fast at 10.
    const load = stepDt * (1 + 0.2 * clamp(heat - 5, 0, 5));
    this._empCd = Math.max(0, this._empCd - load);
    this._mineCd = Math.max(0, this._mineCd - load);
    this._shockCd = Math.max(0, this._shockCd - load);
    tickCooldowns(this._racerEmpCd, stepDt);
    tickCooldowns(this._racerShockCd, stepDt);
    tickCooldowns(this._racerMineCd, stepDt);
    tickCooldowns(this._racerTurboCd, stepDt);
    tickCooldowns(this._racerOilCd, stepDt);
    tickCooldowns(this._racerJamCd, stepDt);
    tickCooldowns(this._racerChainCd, stepDt);
    tickCooldowns(this._racerPulseCd, stepDt);
    tickCooldowns(this._unitRacerEmpCd, stepDt);
    for (let i = 0; i < PLAYER_SLOT_COUNT; i++) {
      const id = this.slots[i];
      if (this._runs(id)) continue;
      this._slotState[i].rest = Math.max(0, this._slotState[i].rest - stepDt);
    }

    const playerShockwave = this._stepPlayerSlots(stepDt, player, cars, helis, fire, heat, duel, effects);
    const playerBoost = this._stepEngine(stepDt, player);
    this._stepPowers(stepDt, player, cars, scene.chase, duel, effects);
    const jam = this._stepJammer(stepDt, player, helis, effects);

    if (playerShockwave || jam > 0) {
      if (this._policeEmp) {
        this._policeEmp = null;
        this._empCd = POLICE_WEAPONS.emp.cooldown;
      }
      if (jam > 0 && this._shockCharge) {
        this._shockCharge = null;
        this._shockCd = POLICE_WEAPONS.shockwave.cooldown;
      }
      if (this._racerEmp) {
        this._racerEmpCd.set(this._racerEmp.id, RACER_WEAPONS.emp.cooldown);
        this._racerEmp = null;
      }
      if (this._racerChain) {
        this._racerChainCd.set(this._racerChain.id, RACER_WEAPONS.chain.cooldown);
        this._racerChain = null;
      }
      if (jam > 0 && this._racerShock) {
        this._racerShockCd.set(this._racerShock.id, RACER_WEAPONS.shockwave.cooldown);
        this._racerShock = null;
      }
      if (playerShockwave && this._racerPulse) {
        this._racerPulseCd.set(this._racerPulse.id, RACER_WEAPONS.pulse.cooldown);
        this._racerPulse = null;
      }
    }

    this._stepPlayerMines(stepDt, cars, effects);
    // Who is after the ghost has no eyes for the player.
    this._takeMissile(player, effects);
    this._stepPolice(stepDt, player, cars.some((c) => c.fooled) ? cars.filter((c) => !c.fooled) : cars, heat, scene.chase, chaseTime, rally || inDuelGrace, playerShockwave, jam > 0, effects);
    this._stepRacers(stepDt, player, cars, duel, rally || inDuelGrace, playerShockwave, jam > 0, clearPair, effects);

    const view = this._buildView(playerBoost, jam);
    return { effects, view, playerBoost, jam };
  }

  /**
   * Automatic powerup effects: TESLA COIL, AFTERBURNER jet and SHRAPNEL wreck blasts.
   * Never grant charge bars and never touch civilians.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {string | boolean | null} chase @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepPowers(stepDt, player, cars, chase, duel, effects) {
    this._teslaCd = Math.max(0, this._teslaCd - stepDt);
    const tesla = this.run?.tesla;
    if (tesla && this._teslaCd <= EPS) {
      const chasing = chase === 'pursuit' || chase === 'evading' || chase === 'chase' || chase === true;
      const eligible = (/** @type {CarEntry} */ c) => (chasing && c.unit && c.quarry == null && !c.fooled) || isRacerHostile(c, duel);
      let first = null;
      let bestDist = Infinity;
      for (const c of cars) {
        if (!eligible(c) || !c.clear) continue;
        const d = Math.hypot(c.x - player.x, c.z - player.z);
        if (d <= tesla.range + EPS && d < bestDist) {
          bestDist = d;
          first = c;
        }
      }
      if (first) {
        this._teslaCd = tesla.cd;
        this.procced.push('tesla');
        const left = cars.filter((c) => eligible(c) && c.id !== first.id);
        /** @type {CarEntry | undefined} */
        let at = first;
        /** @type {number | string | undefined} */
        let from;
        for (let n = tesla.chains; n > 0 && at; n--) {
          effects.push({ type: 'stall', id: at.id, time: tesla.stall, by: 'player' });
          effects.push({ type: 'damage', id: at.id, damage: tesla.damage, by: 'player' });
          effects.push({ type: 'fx', kind: 'tesla', x: at.x, z: at.z, by: 'player', from, to: at.id });
          const here = at;
          from = here.id;
          const far = (/** @type {CarEntry} */ c) => Math.hypot(c.x - here.x, c.z - here.z);
          at = left.filter((c) => far(c) <= tesla.jump + EPS).sort((p, q) => far(p) - far(q))[0];
          if (at) left.splice(left.indexOf(at), 1);
        }
      }
    }

    const flame = this.run?.flame;
    const burning = !!(player.n2oOn || this._turboLeft > EPS);
    if (flame && burning) {
      this._flameTick += stepDt;
      const fx = Math.sin(player.yaw);
      const fz = Math.cos(player.yaw);
      const lx = Math.cos(player.yaw);
      const lz = -Math.sin(player.yaw);
      let hitAny = false;
      while (this._flameTick + EPS >= 0.1) {
        this._flameTick = Math.max(0, this._flameTick - 0.1);
        for (const c of cars) {
          if (!c.unit && !isRacerHostile(c, duel)) continue;
          const dx = c.x - player.x;
          const dz = c.z - player.z;
          const behind = -(dx * fx + dz * fz);
          const side = Math.abs(dx * lx + dz * lz);
          if (behind > 0 && behind <= flame.reach + EPS && side <= flame.width + EPS) {
            effects.push({ type: 'damage', id: c.id, damage: flame.dps * 0.1, by: 'player' });
            hitAny = true;
          }
        }
      }
      if (hitAny && !this.procced.includes('afterburner')) this.procced.push('afterburner');
    } else {
      this._flameTick = 0;
    }

    const shrapnel = this.run?.shrapnel;
    if (!shrapnel) {
      this._shrapnelQueue.length = 0;
      return;
    }
    if (!this._shrapnelQueue.length) return;
    /** @type {{ x: number, z: number, id?: number | string, delay: number }[]} */
    const ready = [];
    /** @type {{ x: number, z: number, id?: number | string, delay: number }[]} */
    const next = [];
    for (const b of this._shrapnelQueue) {
      b.delay -= stepDt;
      if (b.delay <= EPS) ready.push(b);
      else next.push(b);
    }
    if (ready.length) {
      /** @type {Map<number | string, number>} */
      const hpLeft = new Map();
      for (const c of cars) if (c.hp !== undefined) hpLeft.set(c.id, c.hp);
      if (!this.procced.includes('shrapnel')) this.procced.push('shrapnel');
      for (const b of ready) {
        effects.push({ type: 'fx', kind: 'shrapnel', x: b.x, z: b.z, by: 'player' });
        for (const c of cars) {
          if (!c.unit && !c.racer) continue;
          if (b.id !== undefined && c.id === b.id) continue;
          const dx = c.x - b.x;
          const dz = c.z - b.z;
          const d = Math.hypot(dx, dz);
          if (d > shrapnel.range + EPS) continue;
          const dmg = shrapnel.damage * (1 - 0.5 * clamp(d / shrapnel.range, 0, 1));
          const ux = d > 1e-6 ? dx / d : Math.sin(player.yaw);
          const uz = d > 1e-6 ? dz / d : Math.cos(player.yaw);
          effects.push({ type: 'push', id: c.id, dvx: ux * shrapnel.push, dvz: uz * shrapnel.push, spin: 0, damage: dmg, by: 'player' });
          const hp = hpLeft.get(c.id);
          if (hp !== undefined && hp > 0) {
            const left = hp - dmg;
            hpLeft.set(c.id, left);
            if (left <= 0 && (this._shrapnelIds.get(c.id) ?? -Infinity) <= this._powerClock) {
              this._shrapnelIds.set(c.id, this._powerClock + 2);
              next.push({ x: c.x, z: c.z, id: c.id, delay: shrapnel.delay });
            }
          }
        }
      }
    }
    this._shrapnelQueue = next;
  }

  /** Seconds the car or the engine needs to come round, less with TIRE CREW. @param {number} time */
  _recovery(time) {
    return time * (this.run?.recover ?? 1);
  }

  /** The engine is dead: whatever drove it stops, and in a wreck there is nothing left to be tired. @param {boolean} wreck */
  quench(wreck) {
    this._charge = this._turboLeft = this._dumpLeft = 0;
    if (wreck) this._tired = 0;
  }

  /** Whether a turbo winds up or bursts. */
  _blows() {
    return this._charge + this._turboLeft > EPS;
  }

  /** Whether this weapon is at work, and rests only after. @param {WeaponId | null} id */
  _runs(id) {
    return (id === this._turbo && this._blows()) || (id === 'jammer' && this._jamLeft > EPS) || (id === 'oil' && this._oilLeft > EPS) || (id === 'dump' && this._dumpLeft > EPS) || (id === 'flame' && this._flameLeft > EPS) || (id === 'ghost' && this._veilLeft > EPS);
  }

  /** How far a weapon is from being of use, 0 to 1: HEAT DUMP in a cool engine, a turbo in one that is still weak. @param {WeaponId} id */
  _warm(id) {
    if (id === 'dump') return clamp((this._temp - 80) / (WEAPONS.dump.from - 80), 0, 1);
    return (id === 'turbo' || id === 'sprint') && !this._runs(id) ? (this._blows() ? 0 : 1 - clamp(this._tired / this._blown.tired, 0, 1)) : 1;
  }

  /** For the skill bar: how much of a weapon at work is left; a turbo fills up while it charges. @param {WeaponId} id */
  _work(id) {
    if (!this._runs(id)) return 0;
    if (id === 'jammer') return clamp(this._jamLeft / this.num('jammer').duration, 0, 1);
    if (id === 'oil') return clamp(this._oilLeft / this.num('oil').duration, 0, 1);
    if (id === 'dump') return clamp(this._dumpLeft / this.num('dump').duration, 0, 1);
    if (id === 'flame') return clamp(this._flameLeft / this.num('flame').duration, 0, 1);
    if (id === 'ghost') return clamp(this._veilLeft / this.num('ghost').duration, 0, 1);
    const t = this._blown;
    return this._charge > EPS ? clamp(1 - this._charge / t.charge, 0.02, 1) : clamp(this._turboLeft / t.duration, 0, 1);
  }

  /**
   * The weapons that work on the player's own engine: the turbo charges (and leaks), bursts and leaves the engine tired; HEAT DUMP pushes; OIL TRAIL pours.
   * @param {number} dt @param {PlayerState} player @returns {number} how strong the turbo's burst is, 0 to 1
   */
  _stepEngine(dt, player) {
    const e = this.engine;
    const turbo = this._blown;
    let cough = 0;
    e.push = e.leak = e.slip = 0;
    e.gap = false;
    e.phase = '';
    let boost = 0;
    const stalled = this._playerStall > EPS;
    // An EMP that hits a turbo is the end of it, wound up or not.
    if (stalled && this._turboLeft > EPS) this._tired = this._recovery(turbo.tired);
    if (stalled) this._charge = this._turboLeft = 0;
    if (this._charge > EPS) {
      e.phase = 'charge';
      // The oil of a whole burst comes while it winds up.
      e.leak = turbo.leak / turbo.charge;
      const gone = 1 - this._charge / turbo.charge;
      this._charge -= dt;
      if (turbo.sick) {
        // Three times it nearly dies; only in the last quarter does it catch.
        const n = COUGHS.findIndex(([from, to]) => gone >= from && gone < to);
        cough = turbo.sick * (n >= 0 ? 0.85 : gone < 0.75 ? 0.4 : 0);
        if (n >= 0 && n !== this._cough) e.coughs++;
        this._cough = n;
        e.revs = coughRevs(gone, turbo.charge);
        e.slip = turbo.sick * clamp(gone / 0.08, 0, 1) * clamp((REVS.caught + 0.06 - gone) / 0.06, 0, 1);
      }
      if (this._charge <= EPS) {
        this._charge = 0;
        this._turboLeft = turbo.duration;
        this._turboElapsed = 0;
        this._cap = Math.max(turbo.floor, player.speed + turbo.gain);
      }
    } else if (this._turboLeft > EPS) {
      e.phase = 'burst';
      boost = this._stepTurbo(dt);
      const holes = turbo.sick > 0.8 ? GAPS.worst : turbo.sick ? GAPS.bad : [];
      e.gap = holes.some((at) => this._turboElapsed >= at * turbo.duration && this._turboElapsed < at * turbo.duration + GAPS.long);
      if (e.gap) boost = 0;
      e.push = turbo.push * boost * clamp((this._cap - player.speed) / 6, 0, 1);
      if (this._turboLeft <= EPS) this._tired = this._recovery(turbo.tired);
    } else if (this._tired > EPS) {
      e.phase = 'tired';
      this._tired = Math.max(0, this._tired - dt);
    }
    // It comes back by degrees, as an engine does that cools down.
    e.torque = this._tired > EPS ? 1 - (1 - turbo.weak) * clamp(this._tired / (turbo.tired * 0.5), 0, 1) : 1 - cough;
    Object.assign(e, { sick: turbo.sick, short: this._turbo === 'sprint', seconds: e.phase === 'charge' ? this._charge : e.phase === 'burst' ? this._turboLeft : this._tired });
    e.hot = this._dumpLeft > EPS;
    if (e.hot) {
      this._dumpLeft = Math.max(0, this._dumpLeft - dt);
      e.push = Math.max(e.push, this.num('dump').push * clamp(this._dumpLeft / 0.4, 0, 1));
    }
    if (stalled) e.push = 0;
    e.oil = null;
    if (this._oilLeft > EPS) {
      this._oilLeft = Math.max(0, this._oilLeft - dt);
      const { width, hold } = this.num('oil');
      e.oil = { width, hold };
    }
    return boost;
  }

  /**
   * Advances active turbo boost and returns the eased strength in [0, 1].
   * @param {number} stepDt
   * @returns {number}
   */
  _stepTurbo(stepDt) {
    if (this._turboLeft <= EPS) return 0;
    this._turboElapsed += stepDt;
    this._turboLeft = Math.max(0, this._turboLeft - stepDt);
    if (this._turboLeft <= EPS) {
      this._turboLeft = 0;
      this._turboElapsed = 0;
      return 0;
    }
    // It is there almost at once, and is cut off, not eased out (Jc).
    return clamp(this._turboElapsed / WEAPONS[this._turbo].easeIn, 0, 1);
  }

  /**
   * Advances active jammer, blinding helicopters inside 260 m once each and returning 1 while active.
   * @param {number} stepDt @param {PlayerState} player @param {HeliEntry[]} helis @param {ArsenalEffect[]} effects
   * @returns {number}
   */
  _stepJammer(stepDt, player, helis, effects) {
    if (this._jamLeft <= EPS) return 0;
    const range = this.num('jammer').heliRange;
    for (const h of helis) {
      if (this._jammedHelis.has(h.id)) continue;
      if (Math.hypot(h.x - player.x, h.z - player.z) <= range + EPS) {
        this._jammedHelis.add(h.id);
        effects.push({ type: 'heliBlind', id: h.id, time: this._jamLeft, by: 'player' });
      }
    }
    this._jamLeft = Math.max(0, this._jamLeft - stepDt);
    if (this._jamLeft <= EPS) {
      this._jamLeft = 0;
      this._jammedHelis.clear();
      return 0;
    }
    return 1;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {HeliEntry[]} helis
   * @param {readonly boolean[]} fire @param {number} heat @param {number | string | null} duel
   * @param {ArsenalEffect[]} effects
   * @returns {boolean}
   */
  _stepPlayerSlots(stepDt, player, cars, helis, fire, heat, duel, effects) {
    let firedShockwave = false;
    const stalled = this._playerStall > EPS;
    if (this.freeWave) {
      this.freeWave = false;
      this._fireShockwave(player, cars, effects);
      firedShockwave = true;
    }

    for (let i = 0; i < PLAYER_SLOT_COUNT; i++) {
      const id = this.slots[i];
      if (!id) continue;
      const w = this.num(id);
      const st = this._slotState[i];

      if (stalled) {
        if (st.lock) {
          st.lock = null;
          st.rest = WEAPONS.emp.failRest;
        }
        continue;
      }

      const active = this._runs(id);
      if (!st.lock && !active && fire[i] && st.rest <= EPS && this.bars + EPS >= w.cost && this._hotEnough(id, player)) {
        if (id === 'emp' || id === 'chain') {
          const target = this._pickEmpTarget(player, cars, id === 'emp' ? helis : [], heat, duel, id);
          if (target) {
            const jammed = target.kind === 'car' && cars.find((c) => c.id === target.id && this._triggerRacerJammer(c, effects));
            if (jammed) st.rest = WEAPONS.emp.failRest;
            else st.lock = { id: target.id, kind: target.kind, time: 0, out: 0 };
          } else {
            st.rest = WEAPONS.emp.failRest;
          }
        } else if (id === 'shockwave') {
          this.bars = Math.max(0, this.bars - WEAPONS.shockwave.cost);
          this._fireShockwave(player, cars, effects);
          st.rest = WEAPONS.shockwave.rest;
          firedShockwave = true;
        } else if (id === 'mine') {
          for (let k = 0; k < this.num('mine').count; k++) this._dropPlayerMine(player, effects, k ? 2.6 : 0);
          this.bars = Math.max(0, this.bars - WEAPONS.mine.cost);
          st.rest = WEAPONS.mine.rest;
        } else if (id === 'turbo' || id === 'sprint') {
          this.bars = Math.max(0, this.bars - WEAPONS[id].cost);
          this._turbo = id;
          this._cough = -1;
          this._blown = this.num(id);
          this._charge = this._blown.charge;
          this._tired = 0;
          // It cannot be wound up again before the engine has its breath back.
          st.rest = this.num(id).tired;
          effects.push({ type: 'fx', kind: id, x: player.x, z: player.z, by: 'player' });
        } else if (id === 'oil') {
          this.bars = Math.max(0, this.bars - WEAPONS.oil.cost);
          this._oilLeft = this.num('oil').duration;
          st.rest = WEAPONS.oil.rest;
          effects.push({ type: 'fx', kind: 'oil', x: player.x, z: player.z, by: 'player' });
        } else if (id === 'radio') {
          this.bars = Math.max(0, this.bars - WEAPONS.radio.cost);
          this._fireRadio(player, cars, effects);
          st.rest = WEAPONS.radio.rest;
        } else if (id === 'pulse') {
          this.bars = Math.max(0, this.bars - WEAPONS.pulse.cost);
          this._firePulse(player, cars, effects);
          st.rest = WEAPONS.pulse.rest;
        } else if (id === 'flame') {
          this.bars = Math.max(0, this.bars - WEAPONS.flame.cost);
          this._flameLeft = this.num('flame').duration;
          this._flamed = false;
          st.rest = WEAPONS.flame.rest;
          effects.push({ type: 'fx', kind: 'flame', x: player.x, z: player.z, by: 'player' });
        } else if (id === 'ghost') {
          const g = this.num('ghost');
          this.bars = Math.max(0, this.bars - g.cost);
          this._veilLeft = g.duration;
          this.haunt = { time: g.duration, decoy: g.decoy > 0 };
          st.rest = g.rest;
          effects.push({ type: 'fx', kind: 'ghost', x: player.x, z: player.z, by: 'player' });
        } else if (id === 'dump') {
          const d = this.num('dump');
          const hot = clamp(((player.temp ?? d.from) - d.cool) / (d.full - d.cool), 0.2, 1);
          this.bars = Math.max(0, this.bars - d.cost);
          this._dumpLeft = d.duration * hot;
          // It takes the turbo's tiredness with it: that is the point of it.
          this._tired = 0;
          this.dumped = { cool: d.cool, load: d.leak * hot };
          st.rest = d.rest;
          effects.push({ type: 'fx', kind: 'dump', x: player.x, z: player.z, by: 'player' });
        } else if (id === 'jammer') {
          this.bars = Math.max(0, this.bars - WEAPONS.jammer.cost);
          this._jamLeft = this.num('jammer').duration;
          this._jammedHelis.clear();
          st.rest = WEAPONS.jammer.rest;
          effects.push({ type: 'fx', kind: 'jammer', x: player.x, z: player.z, by: 'player' });
        }
      }

      if (st.lock) {
        this._advancePlayerLock(stepDt, st, player, cars, helis, heat, effects, /** @type {'emp' | 'chain'} */ (id));
      }
    }
    this._stepFlame(stepDt, player, cars, stalled, effects);
    this._veilLeft = Math.max(0, this._veilLeft - stepDt);

    return firedShockwave;
  }

  /** HEAT DUMP has nothing to burn in a cool engine, and no turbo is wound up while another works or the engine is still weak from one. @param {WeaponId} id @param {PlayerState} player */
  _hotEnough(id, player) {
    if (id === 'turbo' || id === 'sprint') return !this._blows() && this._tired <= EPS;
    return id !== 'dump' || (player.temp ?? 0) >= WEAPONS.dump.from;
  }

  /**
   * Picks the player EMP target: the duel rival first when in the cone, otherwise the nearest
   * police unit, street racer or helicopter (heat >= 3) with a clear line.
   * @param {PlayerState} player @param {CarEntry[]} cars @param {HeliEntry[]} helis
   * @param {number} heat @param {number | string | null} duel @param {'emp' | 'chain'} [id]
   * @returns {{ id: number | string, kind: 'car' | 'heli' } | null}
   */
  _pickEmpTarget(player, cars, helis, heat, duel, id = 'emp') {
    const { range, heliRange } = this.num(id);
    if (duel != null) {
      for (const c of cars) {
        if (c.id !== duel || !c.racer || !c.clear || this._racerJams.has(c.id)) continue;
        if (targetInCone(player.x, player.z, player.yaw, c.x, c.z, (id === 'chain' ? ALL_ROUND : EMP_COS), range) >= 0) {
          return { id: c.id, kind: 'car' };
        }
      }
    }

    let bestDist = Infinity;
    /** @type {{ id: number | string, kind: 'car' | 'heli' } | null} */
    let best = null;

    for (const c of cars) {
      if ((!c.unit && !c.racer) || !c.clear || (c.racer && this._racerJams.has(c.id))) continue;
      const d = targetInCone(player.x, player.z, player.yaw, c.x, c.z, (id === 'chain' ? ALL_ROUND : EMP_COS), range);
      if (d >= 0 && d < bestDist) {
        bestDist = d;
        best = { id: c.id, kind: 'car' };
      }
    }

    if (heat >= WEAPONS.emp.heliMinHeat) {
      for (const h of helis) {
        if (!h.clear) continue;
        const d = targetInCone(player.x, player.z, player.yaw, h.x, h.z, (id === 'chain' ? ALL_ROUND : EMP_COS), heliRange);
        if (d >= 0 && d < bestDist) {
          bestDist = d;
          best = { id: h.id, kind: 'heli' };
        }
      }
    }

    return best;
  }

  /**
   * @param {number} stepDt @param {SlotState} st @param {PlayerState} player
   * @param {CarEntry[]} cars @param {HeliEntry[]} helis @param {number} heat @param {ArsenalEffect[]} effects @param {'emp' | 'chain'} [id]
   */
  _advancePlayerLock(stepDt, st, player, cars, helis, heat, effects, id = 'emp') {
    const lock = st.lock;
    if (!lock) return;
    const w = this.num(id);

    if (lock.kind === 'car') {
      const target = cars.find((c) => c.id === lock.id && (c.unit || c.racer));
      if (!target || (target.racer && this._racerJams.has(target.id))) {
        st.lock = null;
        st.rest = WEAPONS.emp.failRest;
        return;
      }
      const inBounds = target.clear && targetInCone(player.x, player.z, player.yaw, target.x, target.z, (id === 'chain' ? ALL_ROUND : EMP_COS), w.range) >= 0;
      lock.out = inBounds ? 0 : lock.out + stepDt;
      if (lock.out > WEAPONS.emp.grace + EPS) {
        st.lock = null;
        st.rest = WEAPONS.emp.failRest;
        return;
      }
      lock.time += stepDt;
      if (lock.time + EPS >= w.lockTime) {
        if (this.bars + EPS >= WEAPONS.emp.cost) {
          this.bars = Math.max(0, this.bars - WEAPONS.emp.cost);
          if (id === 'chain') {
            this._landed(w.cost);
            this._chain(target, cars, effects);
            st.rest = w.rest;
            st.lock = null;
            return;
          }
          this._landed(w.cost, this.num('emp').back);
          effects.push({ type: 'stall', id: target.id, time: w.stallTime, by: 'player' });
          effects.push({ type: 'damage', id: target.id, damage: w.damage, by: 'player' });
          effects.push({ type: 'fx', kind: 'emp', x: target.x, z: target.z, by: 'player', to: target.id });
          st.rest = WEAPONS.emp.rest;
        } else {
          st.rest = WEAPONS.emp.failRest;
        }
        st.lock = null;
      }
      return;
    }

    const heli = heat >= WEAPONS.emp.heliMinHeat ? helis.find((h) => h.id === lock.id) : undefined;
    if (!heli) {
      st.lock = null;
      st.rest = WEAPONS.emp.failRest;
      return;
    }
    const inBounds = heli.clear && targetInCone(player.x, player.z, player.yaw, heli.x, heli.z, (id === 'chain' ? ALL_ROUND : EMP_COS), w.heliRange) >= 0;
    lock.out = inBounds ? 0 : lock.out + stepDt;
    if (lock.out > WEAPONS.emp.grace + EPS) {
      st.lock = null;
      st.rest = WEAPONS.emp.failRest;
      return;
    }
    lock.time += stepDt;
    if (lock.time + EPS >= w.lockTime) {
      if (this.bars + EPS >= WEAPONS.emp.cost) {
        this.bars = Math.max(0, this.bars - WEAPONS.emp.cost);
        this._landed(w.cost, this.num('emp').back);
        effects.push({ type: 'heliBlind', id: heli.id, time: this.num('emp').heliBlindTime, by: 'player' });
        effects.push({ type: 'fx', kind: 'emp', x: heli.x, z: heli.z, by: 'player', to: heli.id });
        st.rest = WEAPONS.emp.rest;
      } else {
        st.rest = WEAPONS.emp.failRest;
      }
      st.lock = null;
    }
  }

  /**
   * @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _fireShockwave(player, cars, effects) {
    const sw = this.num('shockwave');
    let landed = false;
    effects.push({ type: 'fx', kind: 'shockwave', x: player.x, z: player.z, by: 'player' });

    for (const c of cars) {
      const dx = c.x - player.x;
      const dz = c.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > sw.radius + EPS) continue;

      const t = clamp(dist / sw.radius, 0, 1);
      const mass = c.mass > 0 ? c.mass : sw.massRef;
      const massScale = clamp(sw.massRef / mass, sw.massMin, sw.massMax);
      const isCivilian = !c.unit && !c.racer;
      const scale = isCivilian ? sw.civilianScale : 1;
      const pushMag = lerp(sw.pushNear, sw.pushFar, t) * massScale * scale;
      const ux = dist > 1e-6 ? dx / dist : Math.sin(player.yaw);
      const uz = dist > 1e-6 ? dz / dist : Math.cos(player.yaw);
      const spin = shockwaveSpinSign(c, player) * sw.spinMax * (1 - t) * scale;
      const damage = isCivilian ? 0 : lerp(sw.damageNear, sw.damageFar, t);
      landed ||= !isCivilian;

      effects.push({
        type: 'push',
        id: c.id,
        dvx: ux * pushMag,
        dvz: uz * pushMag,
        spin,
        damage,
        by: 'player',
      });
    }
    if (landed) this._landed(sw.cost);
  }

  /** CHAIN ARC: the bolt hits the locked car and jumps on to the next one, a car a heat level. @param {CarEntry} first @param {CarEntry[]} cars @param {ArsenalEffect[]} effects */
  _chain(first, cars, effects) {
    const w = this.num('chain');
    const left = cars.filter((c) => (c.unit || c.racer) && c.id !== first.id);
    /** @type {CarEntry | undefined} */
    let at = first;
    /** @type {number | string | undefined} */
    let from;
    for (let n = Math.min(w.cars, Math.max(1, this.wanted)); n > 0 && at; n--) {
      effects.push({ type: 'stall', id: at.id, time: w.stallTime, by: 'player' });
      effects.push({ type: 'damage', id: at.id, damage: w.damage, by: 'player' });
      effects.push({ type: 'fx', kind: 'emp', x: at.x, z: at.z, by: 'player', from, to: at.id, chain: true });
      const here = at;
      from = here.id;
      const far = (/** @type {CarEntry} */ c) => Math.hypot(c.x - here.x, c.z - here.z);
      at = left.filter((c) => far(c) <= w.jump).sort((p, q) => far(p) - far(q))[0];
      if (at) left.splice(left.indexOf(at), 1);
    }
  }

  /** RADIO BURST: every police car in a circle that grows with the heat brakes and is hurt. @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects */
  _fireRadio(player, cars, effects) {
    const w = this.num('radio');
    const radius = Math.min(w.widest, w.radius + w.wider * this.wanted);
    effects.push({ type: 'fx', kind: 'radio', x: player.x, z: player.z, by: 'player' });
    const hit = cars.filter((c) => c.unit && Math.hypot(c.x - player.x, c.z - player.z) <= radius);
    for (const c of hit) {
      effects.push({ type: 'slow', id: c.id, keep: 0.45, spin: 0, damage: w.damage + w.perHeat * this.wanted, by: 'player' });
      effects.push({ type: 'stall', id: c.id, time: w.stallTime, by: 'player' });
    }
    if (hit.length) this._landed(w.cost);
  }

  /** PULSE WAVE: a wall of air leaves the front of the car and throws whatever stands in it down the road; mines in its way are gone. @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects */
  _firePulse(player, cars, effects) {
    const w = this.num('pulse');
    effects.push({ type: 'fx', kind: 'pulse', x: player.x, z: player.z, by: 'player' });
    const inFront = (/** @type {{ x: number, z: number }} */ p) => targetInCone(player.x, player.z, player.yaw, p.x, p.z, PULSE_COS, w.range);
    let landed = false;
    for (const c of cars) {
      const d = inFront(c);
      // On a deck above or behind a house nothing reaches them.
      if (d < 0 || c.clear === false) continue;
      const civilian = !c.unit && !c.racer;
      landed ||= !civilian;
      const k = w.push * (1 - 0.5 * (d / w.range)) * clamp(1500 / (c.mass > 0 ? c.mass : 1500), 0.45, 1.3) * (civilian ? w.civilianScale : 1);
      // Down the road, and a little to the side it stands on: they leave the way free.
      const side = Math.sign((c.x - player.x) * Math.cos(player.yaw) - (c.z - player.z) * Math.sin(player.yaw)) || 1;
      effects.push({ type: 'push', id: c.id, dvx: (Math.sin(player.yaw) + Math.cos(player.yaw) * side * 0.3) * k, dvz: (Math.cos(player.yaw) - Math.sin(player.yaw) * side * 0.3) * k,
        spin: shockwaveSpinSign(c, player) * 1.6, damage: civilian ? 0 : w.damage, lift: civilian ? undefined : w.lift, by: 'player' });
    }
    for (const list of [this._policeMines, this._racerMines]) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (inFront(list[i]) < 0) continue;
        effects.push({ type: 'fx', kind: 'mine', x: list[i].x, z: list[i].z, by: list[i].by, to: null });
        list.splice(i, 1);
      }
    }
    if (landed) this._landed(w.cost);
  }

  /** FLAMETHROWER: ten times a second it burns who is in front, and who caught fire burns on for a while. A racer brakes. @param {number} dt @param {PlayerState} player @param {CarEntry[]} cars @param {boolean} stalled @param {ArsenalEffect[]} effects */
  _stepFlame(dt, player, cars, stalled, effects) {
    if (stalled) this._flameLeft = 0;
    if (this._flameLeft <= EPS && !this._afire.size) {
      this._burnTick = 0;
      return;
    }
    const w = this.num('flame');
    const on = this._flameLeft > EPS;
    this._flameLeft = Math.max(0, this._flameLeft - dt);
    for (this._burnTick += dt; this._burnTick + EPS >= 0.1; this._burnTick -= 0.1) {
      for (const c of cars) {
        if (!c.unit && !c.racer) continue;
        if (on && c.clear !== false && targetInCone(player.x, player.z, player.yaw, c.x, c.z, FLAME_COS, w.reach) >= 0) {
          if (c.racer && !this._afire.has(c.id)) effects.push({ type: 'slow', id: c.id, keep: 0.75, spin: 0, damage: 0, by: 'player' });
          this._afire.set(c.id, w.after);
          effects.push({ type: 'damage', id: c.id, damage: w.dps * 0.1, by: 'player' });
          if (!this._flamed) this._landed(w.cost);
          this._flamed = true;
        } else if (this._afire.has(c.id)) effects.push({ type: 'damage', id: c.id, damage: w.afterDps * 0.1, by: 'player' });
      }
      for (const [id, left] of this._afire) {
        if (left <= 0.1) this._afire.delete(id);
        else this._afire.set(id, left - 0.1);
      }
    }
  }

  /** STEALTH at work: from how near one still sees the car (0: not at all) and what the hidden earn, in times. Null when it is not. */
  get stealth() {
    if (this._veilLeft <= EPS) return null;
    const { near, bonus } = this.num('ghost');
    return { left: this._veilLeft, near, bonus };
  }

  /** Whether the player's flames are out, and who burns by them. */
  get flaming() {
    return { on: this._flameLeft > EPS, cars: this._afire };
  }

  /**
   * @param {PlayerState} player @param {ArsenalEffect[]} effects @param {number} [side] meters to the left of the first one
   */
  _dropPlayerMine(player, effects, side = 0) {
    const cfg = this.num('mine');
    if (this._playerMines.length >= cfg.maxCount) {
      this._playerMines.shift();
    }
    const x = player.x - Math.sin(player.yaw) * cfg.dropBehind + Math.cos(player.yaw) * side;
    const z = player.z - Math.cos(player.yaw) * cfg.dropBehind - Math.sin(player.yaw) * side;
    this._playerMines.push({ x, z, age: 0, armed: false, by: 'player' });
    effects.push({ type: 'fx', kind: 'mineDrop', x, z, by: 'player' });
  }

  /**
   * @param {number} stepDt @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepPlayerMines(stepDt, cars, effects) {
    if (!this._playerMines.length) return;
    const cfg = this.num('mine');
    /** @type {MineState[]} */
    const kept = [];

    for (const m of this._playerMines) {
      m.age += stepDt;
      m.armed = m.age + EPS >= cfg.armTime;
      if (m.age + EPS >= cfg.life) continue;

      if (m.armed) {
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let hit = null;
        for (const c of cars) {
          if (!c.unit && !c.racer) continue;
          const d = Math.hypot(c.x - m.x, c.z - m.z);
          if (d <= cfg.triggerRadius + EPS && d < bestDist) {
            bestDist = d;
            hit = c;
          }
        }
        if (hit) {
          // Two mines of one press share what it may give back.
          this._landed(cfg.cost / cfg.count);
          const hdx = hit.x - m.x;
          const hdz = hit.z - m.z;
          const hdist = Math.hypot(hdx, hdz);
          const ux = hdist > 1e-6 ? hdx / hdist : Math.sin(hit.yaw);
          const uz = hdist > 1e-6 ? hdz / hdist : Math.cos(hit.yaw);
          effects.push({
            type: 'push',
            id: hit.id,
            dvx: ux * cfg.push,
            dvz: uz * cfg.push,
            spin: cfg.spin,
            damage: cfg.damage,
            lift: 11,
            by: 'player',
          });
          for (const c of cars) {
            if (c.id === hit.id || (!c.unit && !c.racer)) continue;
            const sdx = c.x - m.x;
            const sdz = c.z - m.z;
            const sdist = Math.hypot(sdx, sdz);
            if (sdist <= cfg.splashRadius + EPS) {
              const sux = sdist > 1e-6 ? sdx / sdist : Math.sin(c.yaw);
              const suz = sdist > 1e-6 ? sdz / sdist : Math.cos(c.yaw);
              effects.push({
                type: 'push',
                id: c.id,
                dvx: sux * cfg.splashPush,
                dvz: suz * cfg.splashPush,
                spin: 0,
                damage: cfg.splashDamage,
                by: 'player',
              });
            }
          }
          effects.push({ type: 'fx', kind: 'mine', x: m.x, z: m.z, by: 'player', to: hit.id });
          continue;
        }
      }

      kept.push(m);
    }

    this._playerMines = kept;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number} heat @param {string | boolean | null} chase @param {number} chaseTime
   * @param {boolean} suppressed @param {boolean} playerShockwave @param {boolean} jammed @param {ArsenalEffect[]} effects
   */
  _stepPolice(stepDt, player, cars, heat, chase, chaseTime, suppressed, playerShockwave, jammed, effects) {
    const isCooldown = chase === 'cooldown';
    const chaseActive = isCooldown || chase === 'pursuit' || chase === 'evading' || chase === 'chase' || chase === true;
    if (!chaseActive) {
      this._policeEmp = null;
      this._shockCharge = null;
      this._policeMines = [];
      this._heliMineSafe = 0;
      return;
    }

    if (isCooldown || suppressed) {
      this._policeEmp = null;
      this._shockCharge = null;
      this._ageMinesOnly(this._policeMines, POLICE_WEAPONS.mine.armTime, POLICE_WEAPONS.mine.life, stepDt);
      return;
    }

    this._stepPoliceMines(stepDt, player, effects);
    if (!jammed) {
      this._stepPoliceEmp(stepDt, player, cars, effects);
      this._stepPoliceShockwave(stepDt, player, cars, effects);
    }

    const canStart = chaseTime + EPS >= POLICE_WEAPONS.startDelay && this._peace <= EPS;
    if (!canStart) return;

    if (!jammed && heat >= POLICE_WEAPONS.emp.minHeat && !this._hasIncomingAttack() && this._empCd <= EPS && !playerShockwave) {
      let bestDist = Infinity;
      /** @type {CarEntry | null} */
      let best = null;
      for (const c of cars) {
        const d = policeEmpDist(c, player, c.clear);
        if (d >= 0 && d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        this._policeEmp = { id: best.id, time: 0, out: 0 };
        this._stepPoliceEmp(stepDt, player, cars, effects);
      }
    }

    let carMines = 0;
    for (const m of this._policeMines) if (!m.heli) carMines++;
    if (
      heat >= POLICE_WEAPONS.mine.minHeat &&
      carMines < POLICE_WEAPONS.mine.maxCount &&
      this._mineCd <= EPS &&
      this._peace <= EPS
    ) {
      const cfg = POLICE_WEAPONS.mine;
      const minAhead = Math.max(cfg.minAhead, Math.max(0, player.speed) * cfg.minAheadTime);
      const fwdX = Math.sin(player.yaw);
      const fwdZ = Math.cos(player.yaw);
      let bestDist = Infinity;
      /** @type {{ x: number, z: number, from: number | string } | null} */
      let bestSpot = null;
      for (const c of cars) {
        if (!c.unit || c.slot !== cfg.slot) continue;
        const mx = c.x - Math.sin(c.yaw) * cfg.dropBehind;
        const mz = c.z - Math.cos(c.yaw) * cfg.dropBehind;
        const ahead = (mx - player.x) * fwdX + (mz - player.z) * fwdZ;
        if (ahead + EPS < minAhead) continue;
        const d = Math.hypot(mx - player.x, mz - player.z);
        if (d < bestDist) {
          bestDist = d;
          bestSpot = { x: mx, z: mz, from: c.id };
        }
      }
      if (bestSpot) {
        const armed = stepDt + EPS >= cfg.armTime;
        this._policeMines.push({ x: bestSpot.x, z: bestSpot.z, age: stepDt, armed, by: 'police' });
        this._mineCd = cfg.cooldown;
        effects.push({ type: 'fx', kind: 'mineDrop', x: bestSpot.x, z: bestSpot.z, by: 'police', from: bestSpot.from });
      }
    }

    if (!jammed && heat >= POLICE_WEAPONS.shockwave.minHeat && !this._hasIncomingAttack() && this._shockCd <= EPS && this._peace <= EPS) {
      const cfg = POLICE_WEAPONS.shockwave;
      let bestDist = Infinity;
      /** @type {CarEntry | null} */
      let best = null;
      for (const c of cars) {
        if (!c.unit || c.kind !== cfg.kind) continue;
        const d = Math.hypot(c.x - player.x, c.z - player.z);
        if (d < bestDist && catches(c, player, cfg)) {
          bestDist = d;
          best = c;
        }
      }
      if (best) {
        this._shockCharge = { id: best.id, time: 0 };
        effects.push({ type: 'fx', kind: 'shockwaveCharge', x: best.x, z: best.z, by: 'police', from: best.id });
        this._stepPoliceShockwave(stepDt, player, cars, effects);
      }
    }
  }

  /**
   * @param {MineState[]} mines @param {number} armTime @param {number} life @param {number} stepDt
   */
  _ageMinesOnly(mines, armTime, life, stepDt) {
    let w = 0;
    for (let i = 0; i < mines.length; i++) {
      const m = mines[i];
      const fall = m.heli ? (m.fallTime ?? HELI_MINE.fallTime) : 0;
      const armAt = fall + (m.heli ? (m.armTime ?? HELI_MINE.armTime) : armTime);
      const expireAt = fall + (m.heli ? (m.life ?? HELI_MINE.life) : life);
      m.age += stepDt;
      m.armed = m.age + EPS >= armAt;
      if (m.age + EPS < expireAt) mines[w++] = m;
    }
    mines.length = w;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {ArsenalEffect[]} effects
   */
  _stepPoliceMines(stepDt, player, effects) {
    const cfg = POLICE_WEAPONS.mine;
    /** @type {MineState[]} */
    const kept = [];

    for (const m of this._policeMines) {
      const fall = m.heli ? (m.fallTime ?? HELI_MINE.fallTime) : 0;
      const armAt = fall + (m.heli ? (m.armTime ?? HELI_MINE.armTime) : cfg.armTime);
      const expireAt = fall + (m.heli ? (m.life ?? HELI_MINE.life) : cfg.life);
      m.age += stepDt;
      m.armed = m.age + EPS >= armAt;
      if (m.age + EPS >= expireAt) continue;

      const blockedBySafe = m.heli && this._heliMineSafe > EPS;
      // One on a viaduct does nothing to who drives below it.
      const level = m.floor === undefined || player.y === undefined || Math.abs(player.y - m.floor) < 3;
      if (level && m.armed && !blockedBySafe && Math.hypot(player.x - m.x, player.z - m.z) <= cfg.triggerRadius + EPS) {
        effects.push({ type: 'playerBlast', x: m.x, z: m.z, hull: m.heli ? HELI_MINE.hull : cfg.hull, by: 'police' });
        effects.push({
          type: 'fx',
          kind: 'mine',
          x: m.x,
          z: m.z,
          by: 'police',
          to: null,
          ...(m.heli ? { heli: true } : {}),
        });
        if (m.heli) this._heliMineSafe = HELI_MINE.safeTime;
        this._peace = POLICE_WEAPONS.hitPeace;
        continue;
      }

      kept.push(m);
    }

    this._policeMines = kept;
  }

  /** Whether the police leave the player in peace after a hit: no gunship takes aim meanwhile. */
  get peace() {
    return this._peace > EPS;
  }

  /** What a gunship's missile does, in the step it hits, whatever the pursuit is at. One that was on its way when another hit does nothing more. @param {PlayerState} player @param {ArsenalEffect[]} effects */
  _takeMissile(player, effects) {
    if (!this.missileHit) return;
    const { from, stall } = this.missileHit;
    this.missileHit = null;
    effects.push({ type: 'fx', kind: 'emp', x: player.x, z: player.z, by: 'police', from, to: null });
    if (this._mirrors()) effects.push({ type: 'heliBlind', id: from, time: this.num('emp').heliBlindTime, by: 'player' });
    else if (!this.peace) {
      const time = this._recovery(stall);
      effects.push({ type: 'playerStall', time, by: 'police' });
      this._playerStall = Math.max(this._playerStall, time);
      this._cancelPlayerLocks();
      this._peace = POLICE_WEAPONS.hitPeace;
    }
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepPoliceEmp(stepDt, player, cars, effects) {
    const lock = this._policeEmp;
    if (!lock) return;

    const unit = cars.find((c) => c.id === lock.id && c.unit && c.kind === POLICE_WEAPONS.emp.kind);
    if (!unit) {
      this._policeEmp = null;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      return;
    }

    const valid = policeEmpDist(unit, player, unit.clear) >= 0;
    lock.out = valid ? 0 : lock.out + stepDt;
    if (lock.out > POLICE_WEAPONS.emp.grace + EPS) {
      this._policeEmp = null;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      return;
    }

    lock.time += stepDt;
    if (lock.time + EPS >= POLICE_WEAPONS.emp.lockTime && this._mirrors()) {
      effects.push({ type: 'stall', id: unit.id, time: WEAPONS.emp.stallTime, by: 'player' });
      effects.push({ type: 'damage', id: unit.id, damage: WEAPONS.emp.damage, by: 'player' });
      effects.push({ type: 'fx', kind: 'emp', x: unit.x, z: unit.z, by: 'player', to: unit.id });
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      this._policeEmp = null;
    } else if (lock.time + EPS >= POLICE_WEAPONS.emp.lockTime) {
      const time = this._recovery(POLICE_WEAPONS.emp.stallTime);
      effects.push({ type: 'playerStall', time, by: 'police' });
      effects.push({ type: 'fx', kind: 'emp', x: player.x, z: player.z, by: 'police', from: lock.id, to: null });
      this._playerStall = Math.max(this._playerStall, time);
      this._cancelPlayerLocks();
      this._peace = POLICE_WEAPONS.hitPeace;
      this._empCd = POLICE_WEAPONS.emp.cooldown;
      this._policeEmp = null;
    }
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepPoliceShockwave(stepDt, player, cars, effects) {
    const charge = this._shockCharge;
    if (!charge) return;

    const cfg = POLICE_WEAPONS.shockwave;
    const rhino = cars.find((c) => c.id === charge.id && c.unit && c.kind === cfg.kind);
    if (!rhino) {
      this._shockCharge = null;
      this._shockCd = cfg.cooldown;
      return;
    }

    charge.time += stepDt;
    if (letsGo(charge, Math.hypot(player.x - rhino.x, player.z - rhino.z), cfg)) {
      effects.push({ type: 'fx', kind: 'shockwave', x: rhino.x, z: rhino.z, by: 'police', from: rhino.id });
      const dx = player.x - rhino.x;
      const dz = player.z - rhino.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= cfg.radius + EPS) {
        const ux = dist > 1e-6 ? dx / dist : Math.sin(rhino.yaw);
        const uz = dist > 1e-6 ? dz / dist : Math.cos(rhino.yaw);
        if (this._mirrors()) effects.push({ type: 'push', id: rhino.id, dvx: -ux * WEAPONS.shockwave.pushNear * 0.6, dvz: -uz * WEAPONS.shockwave.pushNear * 0.6, spin: 1.5, damage: WEAPONS.shockwave.damageNear, by: 'player' });
        else effects.push({ type: 'playerPush', dvx: ux * cfg.push, dvz: uz * cfg.push, by: 'police' });
        this._peace = POLICE_WEAPONS.hitPeace;
      }
      this._shockCd = cfg.cooldown;
      this._shockCharge = null;
    }
  }

  /**
   * Advances racer weapons against the player, race rivals and police units, plus unmarked units tailing racers.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {boolean} suppressed @param {boolean} playerShockwave @param {boolean} jammed
   * @param {((aId: number | string, bId: number | string) => boolean) | null} clearPair
   * @param {ArsenalEffect[]} effects
   */
  _stepRacers(stepDt, player, cars, duel, suppressed, playerShockwave, jammed, clearPair, effects) {
    this._stepRacerJammers(stepDt, player, cars);
    if (suppressed) {
      this._racerEmp = null;
      this._racerShock = null;
      this._racerChain = null;
      this._racerPulse = null;
      this._racerUnitEmps.clear();
      this._racerUnitShocks.clear();
      this._racerUnitChains.clear();
      this._racerUnitPulses.clear();
      this._unitRacerEmps.clear();
      for (const id of this._racerTurbos.keys()) {
        effects.push({ type: 'turbo', id, phase: '', factor: 1, time: 0, by: 'racer' });
      }
      this._racerTurbos.clear();
      this._racerOils.clear();
      this._ageMinesOnly(this._racerMines, RACER_WEAPONS.mine.armTime, RACER_WEAPONS.mine.life, stepDt);
      return;
    }

    this._stepRacerMines(stepDt, player, cars, effects);
    this._stepRacerTurbos(stepDt, player, cars, duel, effects);
    this._stepRacerOils(stepDt, player, cars, duel, effects);
    this._stepRacerEmp(stepDt, player, cars, duel, effects);
    this._stepRacerShockwave(stepDt, player, cars, duel, effects);
    this._stepRacerChain(stepDt, player, cars, duel, effects);
    this._stepRacerPulse(stepDt, player, cars, duel, effects);
    this._stepRacerVsPolice(stepDt, player, cars, duel, clearPair, effects);
    this._stepUnmarkedVsRacers(stepDt, cars, clearPair, effects);
    this._refreshRacerJamNear(player, cars);

    if (this._peace <= EPS && !this._hasIncomingAttack()) {
      if (!jammed && !playerShockwave) {
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let best = null;
        for (const c of cars) {
          if (c.fooled || !isRacerHostile(c, duel) || !racerHas(c.id, 'emp')) continue;
          if ((this._racerEmpCd.get(c.id) ?? 0) > EPS) continue;
          const d = racerEmpDist(c, player, c.clear);
          if (d >= 0 && d < bestDist) {
            bestDist = d;
            best = c;
          }
        }
        if (best) {
          this._racerEmp = { id: best.id, time: 0, out: 0 };
          this._stepRacerEmp(stepDt, player, cars, duel, effects);
        }
      }

      if (!jammed && !playerShockwave && !this._hasIncomingAttack()) {
        const cfg = RACER_WEAPONS.chain;
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let best = null;
        for (const c of cars) {
          if (c.fooled || !isRacerHostile(c, duel) || !racerHas(c.id, 'chain')) continue;
          if (!c.clear || (this._racerChainCd.get(c.id) ?? 0) > EPS || this._racerUnitChains.has(c.id)) continue;
          const d = Math.hypot(c.x - player.x, c.z - player.z);
          if (d <= cfg.range + EPS && d < bestDist) {
            bestDist = d;
            best = c;
          }
        }
        if (best) {
          this._racerChain = { id: best.id, time: 0, out: 0 };
          this._stepRacerChain(stepDt, player, cars, duel, effects);
        }
      }

      if (!jammed && !this._hasIncomingAttack()) {
        const cfg = RACER_WEAPONS.shockwave;
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let best = null;
        for (const c of cars) {
          if (c.fooled || !isRacerHostile(c, duel) || !racerHas(c.id, 'shockwave')) continue;
          if ((this._racerShockCd.get(c.id) ?? 0) > EPS) continue;
          const d = Math.hypot(c.x - player.x, c.z - player.z);
          if (d < bestDist && catches(c, player, cfg)) {
            bestDist = d;
            best = c;
          }
        }
        if (best) {
          this._racerShock = { id: best.id, time: 0 };
          effects.push({ type: 'fx', kind: 'shockwaveCharge', x: best.x, z: best.z, by: 'racer', from: best.id });
          this._stepRacerShockwave(stepDt, player, cars, duel, effects);
        }
      }

      if (!playerShockwave && !this._hasIncomingAttack()) {
        const cfg = RACER_WEAPONS.pulse;
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let best = null;
        for (const c of cars) {
          if (c.fooled || !isRacerHostile(c, duel) || !racerHas(c.id, 'pulse')) continue;
          if (!c.clear || (this._racerPulseCd.get(c.id) ?? 0) > EPS || this._racerUnitPulses.has(c.id)) continue;
          const d = targetInCone(c.x, c.z, c.yaw, player.x, player.z, RACER_PULSE_COS, cfg.maxRange, cfg.minRange);
          if (d >= 0 && d < bestDist) {
            bestDist = d;
            best = c;
          }
        }
        if (best) {
          this._racerPulse = { id: best.id, time: 0 };
          effects.push({ type: 'fx', kind: 'pulseCharge', x: best.x, z: best.z, by: 'racer', from: best.id });
          this._stepRacerPulse(stepDt, player, cars, duel, effects);
        }
      }
    }

    if (this._racerMines.length < RACER_WEAPONS.mine.maxCount) {
      const cfg = RACER_WEAPONS.mine;
      for (const c of cars) {
        if (this._racerMines.length >= cfg.maxCount) break;
        if (!c.racer || !racerHas(c.id, 'mine')) continue;
        if ((this._racerMineCd.get(c.id) ?? 0) > EPS) continue;

        const wantPlayer = !c.fooled && this._peace <= EPS && isRacerHostile(c, duel) && inMineDropZone(c, player);
        let wantOther = false;
        if (!wantPlayer) {
          for (const u of cars) {
            if ((unitBehindRacer(u, c) || sameRace(c, u)) && inMineDropZone(c, u)) {
              wantOther = true;
              break;
            }
          }
        }
        if (!wantPlayer && !wantOther) continue;

        const mx = c.x - Math.sin(c.yaw) * cfg.dropBehind;
        const mz = c.z - Math.cos(c.yaw) * cfg.dropBehind;
        const armed = stepDt + EPS >= cfg.armTime;
        this._racerMines.push({ x: mx, z: mz, age: stepDt, armed, by: 'racer' });
        this._racerMineCd.set(c.id, cfg.cooldown);
        effects.push({ type: 'fx', kind: 'mineDrop', x: mx, z: mz, by: 'racer', from: c.id });
      }
    }
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {ArsenalEffect[]} effects
   */
  _stepRacerMines(stepDt, player, cars, effects) {
    const cfg = RACER_WEAPONS.mine;
    /** @type {MineState[]} */
    const kept = [];

    for (const m of this._racerMines) {
      m.age += stepDt;
      m.armed = m.age + EPS >= cfg.armTime;
      if (m.age + EPS >= cfg.life) continue;

      if (m.armed) {
        if (Math.hypot(player.x - m.x, player.z - m.z) <= cfg.triggerRadius + EPS) {
          effects.push({ type: 'playerBlast', x: m.x, z: m.z, hull: cfg.hull, by: 'racer' });
          effects.push({ type: 'fx', kind: 'mine', x: m.x, z: m.z, by: 'racer', to: null });
          this._peace = RACER_WEAPONS.hitPeace;
          continue;
        }
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let hit = null;
        for (const c of cars) {
          if (!c.unit) continue;
          const d = Math.hypot(c.x - m.x, c.z - m.z);
          if (d <= cfg.triggerRadius + EPS && d < bestDist) {
            bestDist = d;
            hit = c;
          }
        }
        if (hit) {
          const hdx = hit.x - m.x;
          const hdz = hit.z - m.z;
          const hdist = Math.hypot(hdx, hdz);
          const ux = hdist > 1e-6 ? hdx / hdist : Math.sin(hit.yaw);
          const uz = hdist > 1e-6 ? hdz / hdist : Math.cos(hit.yaw);
          effects.push({
            type: 'push',
            id: hit.id,
            dvx: ux * cfg.unitPush,
            dvz: uz * cfg.unitPush,
            spin: cfg.unitSpin,
            damage: 0,
            lift: 11,
            by: 'racer',
          });
          effects.push({ type: 'fx', kind: 'mine', x: m.x, z: m.z, by: 'racer', to: hit.id });
          continue;
        }
      }

      kept.push(m);
    }

    this._racerMines = kept;
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepRacerEmp(stepDt, player, cars, duel, effects) {
    const lock = this._racerEmp;
    if (!lock) return;

    const racer = cars.find((c) => c.id === lock.id && !c.fooled && isRacerHostile(c, duel) && racerHas(c.id, 'emp'));
    if (!racer) {
      this._racerEmpCd.set(lock.id, RACER_WEAPONS.emp.cooldown);
      this._racerEmp = null;
      return;
    }

    const valid = racerEmpDist(racer, player, racer.clear) >= 0;
    lock.out = valid ? 0 : lock.out + stepDt;
    if (lock.out > RACER_WEAPONS.emp.grace + EPS) {
      this._racerEmpCd.set(lock.id, RACER_WEAPONS.emp.cooldown);
      this._racerEmp = null;
      return;
    }

    lock.time += stepDt;
    if (lock.time + EPS >= RACER_WEAPONS.emp.lockTime && this._mirrors()) {
      effects.push({ type: 'stall', id: racer.id, time: WEAPONS.emp.stallTime, by: 'player' });
      effects.push({ type: 'damage', id: racer.id, damage: WEAPONS.emp.damage, by: 'player' });
      effects.push({ type: 'fx', kind: 'emp', x: racer.x, z: racer.z, by: 'player', to: racer.id });
      this._racerEmpCd.set(lock.id, RACER_WEAPONS.emp.cooldown);
      this._racerEmp = null;
    } else if (lock.time + EPS >= RACER_WEAPONS.emp.lockTime) {
      const time = this._recovery(RACER_WEAPONS.emp.stallTime);
      effects.push({ type: 'playerStall', time, by: 'racer' });
      effects.push({ type: 'fx', kind: 'emp', x: player.x, z: player.z, by: 'racer', from: lock.id, to: null });
      this._playerStall = Math.max(this._playerStall, time);
      this._cancelPlayerLocks();
      this._peace = RACER_WEAPONS.hitPeace;
      this._racerEmpCd.set(lock.id, RACER_WEAPONS.emp.cooldown);
      this._racerEmp = null;
    }
  }

  /**
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepRacerShockwave(stepDt, player, cars, duel, effects) {
    const charge = this._racerShock;
    if (!charge) return;

    const cfg = RACER_WEAPONS.shockwave;
    const racer = cars.find((c) => c.id === charge.id && !c.fooled && isRacerHostile(c, duel) && racerHas(c.id, 'shockwave'));
    if (!racer) {
      this._racerShockCd.set(charge.id, cfg.cooldown);
      this._racerShock = null;
      return;
    }

    charge.time += stepDt;
    if (letsGo(charge, Math.hypot(player.x - racer.x, player.z - racer.z), cfg)) {
      effects.push({ type: 'fx', kind: 'shockwave', x: racer.x, z: racer.z, by: 'racer', from: racer.id });
      const dx = player.x - racer.x;
      const dz = player.z - racer.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= cfg.radius + EPS) {
        const ux = dist > 1e-6 ? dx / dist : Math.sin(racer.yaw);
        const uz = dist > 1e-6 ? dz / dist : Math.cos(racer.yaw);
        if (this._mirrors()) effects.push({ type: 'push', id: racer.id, dvx: -ux * WEAPONS.shockwave.pushNear * 0.6, dvz: -uz * WEAPONS.shockwave.pushNear * 0.6, spin: 1.5, damage: WEAPONS.shockwave.damageNear, by: 'player' });
        else effects.push({ type: 'playerPush', dvx: ux * cfg.push, dvz: uz * cfg.push, by: 'racer' });
        this._peace = RACER_WEAPONS.hitPeace;
      }
      this._racerShockCd.set(charge.id, cfg.cooldown);
      this._racerShock = null;
    }
  }

  /**
   * Updates whether any actively jammed racer sits within 80 m of the player.
   * @param {PlayerState} player @param {CarEntry[]} cars
   */
  _refreshRacerJamNear(player, cars) {
    let near = 0;
    if (this._racerJams.size) {
      for (const c of cars) {
        if (!this._racerJams.has(c.id)) continue;
        if (Math.hypot(c.x - player.x, c.z - player.z) <= RACER_WEAPONS.jammer.hudRange + EPS) {
          near = 1;
          break;
        }
      }
    }
    this._racerJamNear = near;
  }

  /**
   * Advances active racer jammer holds and updates whether any jammed racer sits within 80 m of the player.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   */
  _stepRacerJammers(stepDt, player, cars) {
    for (const [id, left] of this._racerJams) {
      const next = left - stepDt;
      if (next <= EPS) {
        this._racerJams.delete(id);
        this._racerJamCd.set(id, RACER_WEAPONS.jammer.cooldown);
      } else {
        this._racerJams.set(id, next);
      }
    }
    this._refreshRacerJamNear(player, cars);
  }

  /**
   * Advances racer turbo wind-ups, bursts and tired windows.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepRacerTurbos(stepDt, player, cars, duel, effects) {
    const cfg = RACER_WEAPONS.turbo;
    const byId = new Map();
    for (const c of cars) byId.set(c.id, c);

    for (const [id, st] of this._racerTurbos) {
      const r = byId.get(id);
      if (!r || !r.racer) {
        this._racerTurbos.delete(id);
        this._racerTurboCd.set(id, cfg.cooldown);
        effects.push({ type: 'turbo', id, phase: '', factor: 1, time: 0, by: 'racer' });
        continue;
      }
      st.time -= stepDt;
      if (st.time > EPS) continue;
      if (st.phase === 'charge') {
        st.phase = 'burst';
        st.time = cfg.burstTime;
        effects.push({ type: 'turbo', id, phase: 'burst', factor: cfg.burstFactor, time: cfg.burstTime, by: 'racer' });
      } else if (st.phase === 'burst') {
        st.phase = 'tired';
        st.time = cfg.tiredTime;
        effects.push({ type: 'turbo', id, phase: 'tired', factor: cfg.tiredFactor, time: cfg.tiredTime, by: 'racer' });
      } else {
        this._racerTurbos.delete(id);
        this._racerTurboCd.set(id, cfg.cooldown);
        effects.push({ type: 'turbo', id, phase: '', factor: 1, time: 0, by: 'racer' });
      }
    }

    for (const c of cars) {
      if (!c.racer || !racerHas(c.id, 'turbo') || c.straight === false) continue;
      if (this._racerTurbos.has(c.id) || (this._racerTurboCd.get(c.id) ?? 0) > EPS) continue;
      let behind = 0;
      if (!c.fooled && (c.hunts || (duel != null && c.id === duel))) {
        behind = (player.x - c.x) * Math.sin(c.yaw) + (player.z - c.z) * Math.cos(c.yaw);
      }
      if ((c.raceGap ?? 0) > behind) behind = c.raceGap ?? 0;
      if (behind <= cfg.minBehind + EPS) continue;
      const left = Math.max(0, cfg.chargeTime - stepDt);
      if (left <= EPS) {
        this._racerTurbos.set(c.id, { phase: 'burst', time: cfg.burstTime });
        effects.push({ type: 'turbo', id: c.id, phase: 'burst', factor: cfg.burstFactor, time: cfg.burstTime, by: 'racer' });
      } else {
        this._racerTurbos.set(c.id, { phase: 'charge', time: left });
        effects.push({ type: 'turbo', id: c.id, phase: 'charge', factor: 1, time: left, by: 'racer' });
      }
    }
  }

  /**
   * Advances racer oil trails (1.6 s pour, 3 s tire hold) triggered by player, police or race rival behind.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepRacerOils(stepDt, player, cars, duel, effects) {
    const cfg = RACER_WEAPONS.oil;
    const byId = new Map();
    for (const c of cars) byId.set(c.id, c);

    for (const [id, left] of this._racerOils) {
      const r = byId.get(id);
      if (!r || !r.racer) {
        this._racerOils.delete(id);
        this._racerOilCd.set(id, cfg.cooldown);
        continue;
      }
      effects.push({ type: 'oil', id, x: r.x, z: r.z, yaw: r.yaw, speed: Math.hypot(r.vx, r.vz), width: cfg.width, hold: cfg.hold, by: 'racer' });
      const next = left - stepDt;
      if (next <= EPS) {
        this._racerOils.delete(id);
        this._racerOilCd.set(id, cfg.cooldown);
      } else {
        this._racerOils.set(id, next);
      }
    }

    for (const c of cars) {
      if (!c.racer || !racerHas(c.id, 'oil')) continue;
      if (this._racerOils.has(c.id) || (this._racerOilCd.get(c.id) ?? 0) > EPS) continue;
      const wantPlayer = !c.fooled && this._peace <= EPS && isRacerHostile(c, duel) && inOilDropZone(c, player);
      let wantOther = false;
      if (!wantPlayer) {
        for (const u of cars) {
          if ((unitBehindRacer(u, c) || sameRace(c, u)) && inOilDropZone(c, u)) {
            wantOther = true;
            break;
          }
        }
      }
      if (!wantPlayer && !wantOther) continue;
      effects.push({ type: 'fx', kind: 'racerOil', x: c.x, z: c.z, by: 'racer', from: c.id });
      effects.push({ type: 'oil', id: c.id, x: c.x, z: c.z, yaw: c.yaw, speed: Math.hypot(c.vx, c.vz), width: cfg.width, hold: cfg.hold, by: 'racer' });
      const left = cfg.duration - stepDt;
      if (left <= EPS) this._racerOilCd.set(c.id, cfg.cooldown);
      else this._racerOils.set(c.id, left);
    }
  }

  /**
   * Fires a racer chain arc from `first` onto one more eligible car within `jumpRange` m.
   * @param {CarEntry} racer @param {CarEntry | null} first @param {boolean} hitPlayer
   * @param {PlayerState} player @param {CarEntry[]} cars @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _fireRacerChain(racer, first, hitPlayer, player, cars, duel, effects) {
    const cfg = RACER_WEAPONS.chain;
    const stallTime = this._recovery(cfg.stallTime);
    if (hitPlayer) {
      effects.push({ type: 'playerStall', time: stallTime, by: 'racer' });
      effects.push({ type: 'fx', kind: 'emp', x: player.x, z: player.z, by: 'racer', from: racer.id, to: null, chain: true });
      this._playerStall = Math.max(this._playerStall, stallTime);
      this._cancelPlayerLocks();
      this._peace = RACER_WEAPONS.hitPeace;
    } else if (first) {
      effects.push({ type: 'stall', id: first.id, time: cfg.stallTime, by: 'racer' });
      effects.push({ type: 'fx', kind: 'emp', x: first.x, z: first.z, by: 'racer', from: racer.id, to: first.id, chain: true });
    }
    const ax = hitPlayer ? player.x : first.x;
    const az = hitPlayer ? player.z : first.z;
    const fromId = hitPlayer ? undefined : first.id;
    let bestDist = Infinity;
    /** @type {CarEntry | null} */
    let jump = null;
    for (const c of cars) {
      if (c.id === racer.id || (!hitPlayer && first && c.id === first.id)) continue;
      if (!unitBehindRacer(c, racer) && !unitChasesRacer(c, racer) && !sameRace(racer, c) && !(c.unit && first?.unit)) continue;
      const d = Math.hypot(c.x - ax, c.z - az);
      if (d <= cfg.jumpRange + EPS && d < bestDist) {
        bestDist = d;
        jump = c;
      }
    }
    if (!hitPlayer && !racer.fooled && isRacerHostile(racer, duel) && this._peace <= EPS) {
      const pd = Math.hypot(player.x - ax, player.z - az);
      if (pd <= cfg.jumpRange + EPS && pd < bestDist) {
        effects.push({ type: 'playerStall', time: stallTime, by: 'racer' });
        effects.push({ type: 'fx', kind: 'emp', x: player.x, z: player.z, by: 'racer', from: fromId, to: null, chain: true });
        this._playerStall = Math.max(this._playerStall, stallTime);
        this._cancelPlayerLocks();
        this._peace = RACER_WEAPONS.hitPeace;
        return;
      }
    }
    if (jump) {
      effects.push({ type: 'stall', id: jump.id, time: cfg.stallTime, by: 'racer' });
      effects.push({ type: 'fx', kind: 'emp', x: jump.x, z: jump.z, by: 'racer', from: fromId, to: jump.id, chain: true });
    }
  }

  /**
   * Advances a racer's chain arc lock targeting the player.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepRacerChain(stepDt, player, cars, duel, effects) {
    const lock = this._racerChain;
    if (!lock) return;
    const cfg = RACER_WEAPONS.chain;
    const racer = cars.find((c) => c.id === lock.id && !c.fooled && isRacerHostile(c, duel) && racerHas(c.id, 'chain'));
    if (!racer) {
      this._racerChainCd.set(lock.id, cfg.cooldown);
      this._racerChain = null;
      return;
    }
    const valid = racer.clear && Math.hypot(player.x - racer.x, player.z - racer.z) <= cfg.range + EPS;
    lock.out = valid ? 0 : lock.out + stepDt;
    if (lock.out > cfg.grace + EPS) {
      this._racerChainCd.set(lock.id, cfg.cooldown);
      this._racerChain = null;
      return;
    }
    lock.time += stepDt;
    if (lock.time + EPS >= cfg.lockTime && this._mirrors()) {
      effects.push({ type: 'stall', id: racer.id, time: WEAPONS.chain.stallTime, by: 'player' });
      effects.push({ type: 'damage', id: racer.id, damage: WEAPONS.chain.damage, by: 'player' });
      effects.push({ type: 'fx', kind: 'emp', x: racer.x, z: racer.z, by: 'player', to: racer.id, chain: true });
      this._racerChainCd.set(lock.id, cfg.cooldown);
      this._racerChain = null;
    } else if (lock.time + EPS >= cfg.lockTime) {
      this._fireRacerChain(racer, null, true, player, cars, duel, effects);
      this._racerChainCd.set(lock.id, cfg.cooldown);
      this._racerChain = null;
    }
  }

  /**
   * Advances a racer's pulse rattle targeting the player.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars
   * @param {number | string | null} duel @param {ArsenalEffect[]} effects
   */
  _stepRacerPulse(stepDt, player, cars, duel, effects) {
    const charge = this._racerPulse;
    if (!charge) return;
    const cfg = RACER_WEAPONS.pulse;
    const racer = cars.find((c) => c.id === charge.id && !c.fooled && isRacerHostile(c, duel) && racerHas(c.id, 'pulse'));
    if (!racer) {
      this._racerPulseCd.set(charge.id, cfg.cooldown);
      this._racerPulse = null;
      return;
    }
    charge.time += stepDt;
    if (charge.time + EPS >= cfg.chargeTime) {
      effects.push({ type: 'fx', kind: 'pulse', x: racer.x, z: racer.z, by: 'racer', from: racer.id, load: 2 });
      const d = targetInCone(racer.x, racer.z, racer.yaw, player.x, player.z, RACER_PULSE_COS, cfg.maxRange, 0);
      if (d >= 0) {
        const ux = d > 1e-6 ? (player.x - racer.x) / d : Math.sin(racer.yaw);
        const uz = d > 1e-6 ? (player.z - racer.z) / d : Math.cos(racer.yaw);
        if (this._mirrors()) {
          effects.push({ type: 'push', id: racer.id, dvx: -ux * WEAPONS.pulse.push, dvz: -uz * WEAPONS.pulse.push, spin: 1, damage: WEAPONS.pulse.damage, by: 'player' });
        } else {
          effects.push({ type: 'playerPulse', x: racer.x, z: racer.z, hull: cfg.hull, dvx: ux * cfg.push, dvz: uz * cfg.push, by: 'racer' });
        }
        this._peace = RACER_WEAPONS.hitPeace;
      }
      this._racerPulseCd.set(charge.id, cfg.cooldown);
      this._racerPulse = null;
    }
  }

  /**
   * Racers use EMP, shockwave, chain arc and pulse against police chasing/behind them and rivals in their own race.
   * @param {number} stepDt @param {PlayerState} player @param {CarEntry[]} cars @param {number | string | null} duel
   * @param {((aId: number | string, bId: number | string) => boolean) | null} clearPair
   * @param {ArsenalEffect[]} effects
   */
  _stepRacerVsPolice(stepDt, player, cars, duel, clearPair, effects) {
    const empCfg = RACER_WEAPONS.emp;
    const swCfg = RACER_WEAPONS.shockwave;
    const chainCfg = RACER_WEAPONS.chain;
    const pulseCfg = RACER_WEAPONS.pulse;
    const byId = new Map();
    for (const c of cars) byId.set(c.id, c);

    for (const [racerId, lock] of this._racerUnitEmps) {
      const racer = byId.get(racerId);
      const target = byId.get(lock.targetId);
      if (!racer || !racer.racer || !target || (!unitChasesRacer(target, racer) && !sameRace(racer, target))) {
        this._racerEmpCd.set(racerId, empCfg.cooldown);
        this._racerUnitEmps.delete(racerId);
        continue;
      }
      const isClear = clearPair ? !!clearPair(racer.id, target.id) : racer.clear;
      const valid = racerEmpDist(racer, target, isClear) >= 0;
      lock.out = valid ? 0 : lock.out + stepDt;
      if (lock.out > empCfg.grace + EPS) {
        this._racerEmpCd.set(racerId, empCfg.cooldown);
        this._racerUnitEmps.delete(racerId);
        continue;
      }
      lock.time += stepDt;
      if (lock.time + EPS >= empCfg.lockTime) {
        effects.push({ type: 'stall', id: target.id, time: empCfg.unitStallTime, by: 'racer' });
        effects.push({ type: 'fx', kind: 'emp', x: target.x, z: target.z, by: 'racer', from: racer.id, to: target.id });
        this._racerEmpCd.set(racerId, empCfg.cooldown);
        this._racerUnitEmps.delete(racerId);
      }
    }

    for (const [racerId, charge] of this._racerUnitShocks) {
      const racer = byId.get(racerId);
      if (!racer || !racer.racer) {
        this._racerShockCd.set(racerId, swCfg.cooldown);
        this._racerUnitShocks.delete(racerId);
        continue;
      }
      charge.time += stepDt;
      if (charge.time + EPS >= swCfg.chargeTime) {
        effects.push({ type: 'fx', kind: 'shockwave', x: racer.x, z: racer.z, by: 'racer', from: racer.id });
        for (const u of cars) {
          if (!u.unit && !sameRace(racer, u)) continue;
          const dx = u.x - racer.x;
          const dz = u.z - racer.z;
          const dist = Math.hypot(dx, dz);
          if (dist > swCfg.radius + EPS) continue;
          const ux = dist > 1e-6 ? dx / dist : Math.sin(racer.yaw);
          const uz = dist > 1e-6 ? dz / dist : Math.cos(racer.yaw);
          effects.push({
            type: 'push',
            id: u.id,
            dvx: ux * swCfg.unitPush,
            dvz: uz * swCfg.unitPush,
            spin: 0,
            damage: 0,
            by: 'racer',
          });
        }
        this._racerShockCd.set(racerId, swCfg.cooldown);
        this._racerUnitShocks.delete(racerId);
      }
    }

    for (const [racerId, lock] of this._racerUnitChains) {
      const racer = byId.get(racerId);
      const target = byId.get(lock.targetId);
      if (!racer || !racer.racer || !target || (target.racer && this._racerJams.has(target.id)) || (!unitBehindRacer(target, racer) && !sameRace(racer, target))) {
        this._racerChainCd.set(racerId, chainCfg.cooldown);
        this._racerUnitChains.delete(racerId);
        continue;
      }
      const isClear = clearPair ? !!clearPair(racer.id, target.id) : racer.clear;
      const valid = isClear && Math.hypot(target.x - racer.x, target.z - racer.z) <= chainCfg.range + EPS;
      lock.out = valid ? 0 : lock.out + stepDt;
      if (lock.out > chainCfg.grace + EPS) {
        this._racerChainCd.set(racerId, chainCfg.cooldown);
        this._racerUnitChains.delete(racerId);
        continue;
      }
      lock.time += stepDt;
      if (lock.time + EPS >= chainCfg.lockTime) {
        this._fireRacerChain(racer, target, false, player, cars, duel, effects);
        this._racerChainCd.set(racerId, chainCfg.cooldown);
        this._racerUnitChains.delete(racerId);
      }
    }

    for (const [racerId, charge] of this._racerUnitPulses) {
      const racer = byId.get(racerId);
      if (!racer || !racer.racer) {
        this._racerPulseCd.set(racerId, pulseCfg.cooldown);
        this._racerUnitPulses.delete(racerId);
        continue;
      }
      charge.time += stepDt;
      if (charge.time + EPS >= pulseCfg.chargeTime) {
        effects.push({ type: 'fx', kind: 'pulse', x: racer.x, z: racer.z, by: 'racer', from: racer.id, load: 2 });
        for (const u of cars) {
          if (!unitChasesRacer(u, racer) && !sameRace(racer, u)) continue;
          const d = targetInCone(racer.x, racer.z, racer.yaw, u.x, u.z, RACER_PULSE_COS, pulseCfg.maxRange, 0);
          if (d < 0) continue;
          const ux = d > 1e-6 ? (u.x - racer.x) / d : Math.sin(racer.yaw);
          const uz = d > 1e-6 ? (u.z - racer.z) / d : Math.cos(racer.yaw);
          effects.push({ type: 'push', id: u.id, dvx: ux * pulseCfg.unitPush, dvz: uz * pulseCfg.unitPush, spin: pulseCfg.unitSpin, damage: 0, by: 'racer' });
        }
        this._racerPulseCd.set(racerId, pulseCfg.cooldown);
        this._racerUnitPulses.delete(racerId);
      }
    }

    for (const r of cars) {
      if (!r.racer) continue;
      if (racerHas(r.id, 'emp') && this._racerEmp?.id !== r.id && !this._racerUnitEmps.has(r.id) && (this._racerEmpCd.get(r.id) ?? 0) <= EPS) {
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let best = null;
        for (const u of cars) {
          if (!unitChasesRacer(u, r) && !sameRace(r, u)) continue;
          const isClear = clearPair ? !!clearPair(r.id, u.id) : r.clear;
          const d = racerEmpDist(r, u, isClear);
          if (d >= 0 && d < bestDist) {
            bestDist = d;
            best = u;
          }
        }
        if (best) {
          if (stepDt + EPS >= empCfg.lockTime) {
            effects.push({ type: 'stall', id: best.id, time: empCfg.unitStallTime, by: 'racer' });
            effects.push({ type: 'fx', kind: 'emp', x: best.x, z: best.z, by: 'racer', from: r.id, to: best.id });
            this._racerEmpCd.set(r.id, empCfg.cooldown);
          } else {
            this._racerUnitEmps.set(r.id, { id: r.id, targetId: best.id, time: stepDt, out: 0 });
          }
        }
      }
      if (racerHas(r.id, 'shockwave') && this._racerShock?.id !== r.id && !this._racerUnitShocks.has(r.id) && (this._racerShockCd.get(r.id) ?? 0) <= EPS) {
        let near = false;
        for (const u of cars) {
          if (!unitChasesRacer(u, r) && !sameRace(r, u)) continue;
          if (Math.hypot(u.x - r.x, u.z - r.z) <= swCfg.triggerRadius + EPS) {
            near = true;
            break;
          }
        }
        if (near) {
          this._racerUnitShocks.set(r.id, { id: r.id, time: stepDt });
          effects.push({ type: 'fx', kind: 'shockwaveCharge', x: r.x, z: r.z, by: 'racer', from: r.id });
        }
      }
      if (racerHas(r.id, 'chain') && this._racerChain?.id !== r.id && !this._racerUnitChains.has(r.id) && (this._racerChainCd.get(r.id) ?? 0) <= EPS) {
        let bestDist = Infinity;
        /** @type {CarEntry | null} */
        let best = null;
        for (const u of cars) {
          if (!unitBehindRacer(u, r) && !sameRace(r, u)) continue;
          if (u.racer && this._racerJams.has(u.id)) continue;
          const isClear = clearPair ? !!clearPair(r.id, u.id) : r.clear;
          if (!isClear) continue;
          const d = Math.hypot(u.x - r.x, u.z - r.z);
          if (d <= chainCfg.range + EPS && d < bestDist) {
            bestDist = d;
            best = u;
          }
        }
        if (best && !(best.racer && this._triggerRacerJammer(best, effects))) {
          if (stepDt + EPS >= chainCfg.lockTime) {
            this._fireRacerChain(r, best, false, player, cars, duel, effects);
            this._racerChainCd.set(r.id, chainCfg.cooldown);
          } else {
            this._racerUnitChains.set(r.id, { id: r.id, targetId: best.id, time: stepDt, out: 0 });
          }
        }
      }
      if (racerHas(r.id, 'pulse') && this._racerPulse?.id !== r.id && !this._racerUnitPulses.has(r.id) && (this._racerPulseCd.get(r.id) ?? 0) <= EPS) {
        let hit = false;
        for (const u of cars) {
          if (!unitChasesRacer(u, r) && !sameRace(r, u)) continue;
          const isClear = clearPair ? !!clearPair(r.id, u.id) : r.clear;
          if (!isClear) continue;
          if (targetInCone(r.x, r.z, r.yaw, u.x, u.z, RACER_PULSE_COS, pulseCfg.maxRange, pulseCfg.minRange) >= 0) {
            hit = true;
            break;
          }
        }
        if (hit) {
          this._racerUnitPulses.set(r.id, { id: r.id, time: stepDt });
          effects.push({ type: 'fx', kind: 'pulseCharge', x: r.x, z: r.z, by: 'racer', from: r.id });
        }
      }
    }
  }

  /**
   * Unmarked units (`police-fast`) tailing a racer lock and stall that racer using police EMP geometry.
   * @param {number} stepDt @param {CarEntry[]} cars
   * @param {((aId: number | string, bId: number | string) => boolean) | null} clearPair
   * @param {ArsenalEffect[]} effects
   */
  _stepUnmarkedVsRacers(stepDt, cars, clearPair, effects) {
    const cfg = POLICE_WEAPONS.emp;
    const stallTime = RACER_WEAPONS.unmarkedVsRacer.stallTime;
    const byId = new Map();
    for (const c of cars) byId.set(c.id, c);

    for (const [unitId, lock] of this._unitRacerEmps) {
      const unit = byId.get(unitId);
      const racer = byId.get(lock.targetId);
      if (!unit || !unit.unit || unit.kind !== cfg.kind || !racer || !racer.racer || unit.quarry !== racer.id || this._racerJams.has(racer.id)) {
        this._unitRacerEmpCd.set(unitId, cfg.cooldown);
        this._unitRacerEmps.delete(unitId);
        continue;
      }
      const isClear = clearPair ? !!clearPair(unit.id, racer.id) : unit.clear;
      const valid = policeEmpDist(unit, racer, isClear) >= 0;
      lock.out = valid ? 0 : lock.out + stepDt;
      if (lock.out > cfg.grace + EPS) {
        this._unitRacerEmpCd.set(unitId, cfg.cooldown);
        this._unitRacerEmps.delete(unitId);
        continue;
      }
      lock.time += stepDt;
      if (lock.time + EPS >= cfg.lockTime) {
        effects.push({ type: 'stall', id: racer.id, time: stallTime, by: 'police' });
        effects.push({ type: 'fx', kind: 'emp', x: racer.x, z: racer.z, by: 'police', from: unit.id, to: racer.id });
        this._unitRacerEmpCd.set(unitId, cfg.cooldown);
        this._unitRacerEmps.delete(unitId);
      }
    }

    for (const u of cars) {
      if (!u.unit || u.kind !== cfg.kind || u.quarry == null) continue;
      if (this._policeEmp?.id === u.id || this._unitRacerEmps.has(u.id) || (this._unitRacerEmpCd.get(u.id) ?? 0) > EPS) continue;
      const racer = byId.get(u.quarry);
      if (!racer || !racer.racer || this._racerJams.has(racer.id)) continue;
      const isClear = clearPair ? !!clearPair(u.id, racer.id) : u.clear;
      if (policeEmpDist(u, racer, isClear) >= 0 && !this._triggerRacerJammer(racer, effects)) {
        this._unitRacerEmps.set(u.id, { id: u.id, targetId: racer.id, time: stepDt, out: 0 });
      }
    }
  }

  /**
   * @param {number} playerBoost
   * @param {number} jam
   * @returns {ArsenalView}
   */
  _buildView(playerBoost = 0, jam = 0) {
    /** @type {SlotView[]} */
    const slots = this.slots.map((_, i) => this._slotView(i));

    /** @type {ThreatView | null} */
    let threat = null;
    if (this.airLock) threat = { kind: 'missile', by: 'police', ...this.airLock };
    else if (this._policeEmp) {
      threat = {
        kind: 'emp',
        progress: clamp(this._policeEmp.time / POLICE_WEAPONS.emp.lockTime, 0, 1),
        from: this._policeEmp.id,
        by: 'police',
        timeLeft: Math.max(0, POLICE_WEAPONS.emp.lockTime - this._policeEmp.time),
      };
    } else if (this._shockCharge) {
      threat = {
        kind: 'shockwave',
        progress: clamp(this._shockCharge.time / POLICE_WEAPONS.shockwave.chargeTime, 0, 1),
        from: this._shockCharge.id,
        by: 'police',
        timeLeft: Math.max(0, POLICE_WEAPONS.shockwave.chargeTime - this._shockCharge.time),
      };
    } else if (this._racerEmp) {
      threat = {
        kind: 'emp',
        progress: clamp(this._racerEmp.time / RACER_WEAPONS.emp.lockTime, 0, 1),
        from: this._racerEmp.id,
        by: 'racer',
        timeLeft: Math.max(0, RACER_WEAPONS.emp.lockTime - this._racerEmp.time),
      };
    } else if (this._racerShock) {
      threat = {
        kind: 'shockwave',
        progress: clamp(this._racerShock.time / RACER_WEAPONS.shockwave.chargeTime, 0, 1),
        from: this._racerShock.id,
        by: 'racer',
        timeLeft: Math.max(0, RACER_WEAPONS.shockwave.chargeTime - this._racerShock.time),
      };
    } else if (this._racerChain) {
      threat = {
        kind: 'chain',
        progress: clamp(this._racerChain.time / RACER_WEAPONS.chain.lockTime, 0, 1),
        from: this._racerChain.id,
        by: 'racer',
        timeLeft: Math.max(0, RACER_WEAPONS.chain.lockTime - this._racerChain.time),
      };
    } else if (this._racerPulse) {
      threat = {
        kind: 'pulse',
        progress: clamp(this._racerPulse.time / RACER_WEAPONS.pulse.chargeTime, 0, 1),
        from: this._racerPulse.id,
        by: 'racer',
        timeLeft: Math.max(0, RACER_WEAPONS.pulse.chargeTime - this._racerPulse.time),
      };
    }

    /** @type {ChargeView[]} */
    const charges = [];
    if (this._policeEmp) {
      charges.push({
        id: this._policeEmp.id,
        kind: 'emp',
        progress: clamp(this._policeEmp.time / POLICE_WEAPONS.emp.lockTime, 0, 1),
        timeLeft: Math.max(0, POLICE_WEAPONS.emp.lockTime - this._policeEmp.time),
        by: 'police',
      });
    }
    if (this._shockCharge) {
      charges.push({
        id: this._shockCharge.id,
        kind: 'shockwave',
        progress: clamp(this._shockCharge.time / POLICE_WEAPONS.shockwave.chargeTime, 0, 1),
        timeLeft: Math.max(0, POLICE_WEAPONS.shockwave.chargeTime - this._shockCharge.time),
        by: 'police',
      });
    }
    if (this._racerEmp) {
      charges.push({
        id: this._racerEmp.id,
        kind: 'emp',
        progress: clamp(this._racerEmp.time / RACER_WEAPONS.emp.lockTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.emp.lockTime - this._racerEmp.time),
        by: 'racer',
      });
    }
    if (this._racerShock) {
      charges.push({
        id: this._racerShock.id,
        kind: 'shockwave',
        progress: clamp(this._racerShock.time / RACER_WEAPONS.shockwave.chargeTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.shockwave.chargeTime - this._racerShock.time),
        by: 'racer',
      });
    }
    if (this._racerChain) {
      charges.push({
        id: this._racerChain.id,
        kind: 'chain',
        progress: clamp(this._racerChain.time / RACER_WEAPONS.chain.lockTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.chain.lockTime - this._racerChain.time),
        by: 'racer',
      });
    }
    if (this._racerPulse) {
      charges.push({
        id: this._racerPulse.id,
        kind: 'pulse',
        progress: clamp(this._racerPulse.time / RACER_WEAPONS.pulse.chargeTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.pulse.chargeTime - this._racerPulse.time),
        by: 'racer',
      });
    }
    for (const [id, lock] of this._racerUnitChains) {
      charges.push({
        id,
        kind: 'chain',
        progress: clamp(lock.time / RACER_WEAPONS.chain.lockTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.chain.lockTime - lock.time),
        by: 'racer',
      });
    }
    for (const [id, ch] of this._racerUnitPulses) {
      charges.push({
        id,
        kind: 'pulse',
        progress: clamp(ch.time / RACER_WEAPONS.pulse.chargeTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.pulse.chargeTime - ch.time),
        by: 'racer',
      });
    }
    for (const [id, st] of this._racerTurbos) {
      if (st.phase !== 'charge') continue;
      charges.push({
        id,
        kind: 'turbo',
        progress: clamp(1 - st.time / RACER_WEAPONS.turbo.chargeTime, 0, 1),
        timeLeft: Math.max(0, st.time),
        by: 'racer',
      });
    }
    for (const [id, left] of this._racerOils) {
      charges.push({
        id,
        kind: 'oil',
        progress: clamp(1 - left / RACER_WEAPONS.oil.duration, 0, 1),
        timeLeft: Math.max(0, left),
        by: 'racer',
      });
    }
    for (const [id, lock] of this._racerUnitEmps) {
      charges.push({
        id,
        kind: 'emp',
        progress: clamp(lock.time / RACER_WEAPONS.emp.lockTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.emp.lockTime - lock.time),
        by: 'racer',
      });
    }
    for (const [id, ch] of this._racerUnitShocks) {
      charges.push({
        id,
        kind: 'shockwave',
        progress: clamp(ch.time / RACER_WEAPONS.shockwave.chargeTime, 0, 1),
        timeLeft: Math.max(0, RACER_WEAPONS.shockwave.chargeTime - ch.time),
        by: 'racer',
      });
    }
    for (const [id, lock] of this._unitRacerEmps) {
      charges.push({
        id,
        kind: 'emp',
        progress: clamp(lock.time / POLICE_WEAPONS.emp.lockTime, 0, 1),
        timeLeft: Math.max(0, POLICE_WEAPONS.emp.lockTime - lock.time),
        by: 'police',
      });
    }

    /** @type {MineView[]} */
    const mines = [];
    for (const m of this._playerMines) mines.push({ x: m.x, z: m.z, armed: m.armed, by: m.by });
    for (const m of this._policeMines) {
      if (m.heli) {
        const fall = m.fallTime ?? HELI_MINE.fallTime;
        const fallFrac = fall > 0 ? clamp(m.age / fall, 0, 1) : 1;
        mines.push({
          x: m.x,
          z: m.z,
          armed: m.armed,
          by: m.by,
          heli: true,
          falling: m.age + EPS < fall,
          fallFrac,
          dropY: m.dropY,
          dropX: m.dropX,
          dropZ: m.dropZ,
          floor: m.floor,
        });
      } else {
        mines.push({ x: m.x, z: m.z, armed: m.armed, by: m.by });
      }
    }
    for (const m of this._racerMines) mines.push({ x: m.x, z: m.z, armed: m.armed, by: m.by });

    return {
      bars: this.bars,
      maxBars: this.maxBars,
      slots,
      threat,
      charges,
      mines,
      stalled: this._playerStall > EPS,
      jamming: this._jamLeft > EPS ? clamp(this._jamLeft / this.num('jammer').duration, 0, 1) : 0,
      racerJam: this._racerJamNear,
      playerBoost,
      jam,
    };
  }

  /**
   * @param {number} index
   * @returns {SlotView}
   */
  _slotView(index) {
    const id = this.slots[index];
    if (!id) return { id, level: 0, ready: false, rest: 0, lock: null, work: 0, warm: 1 };
    const w = this.num(id);
    const st = this._slotState[index];
    const lock = st.lock
      ? { id: st.lock.id, progress: clamp(st.lock.time / this.num(id === 'chain' ? 'chain' : 'emp').lockTime, 0, 1) }
      : null;
    const active = this._runs(id);
    const ready = this._playerStall <= EPS && !active && this._hotEnough(id, /** @type {any} */ ({ temp: this._temp })) && st.rest <= EPS && this.bars + EPS >= w.cost && !st.lock;
    return { id, level: this.levels[index], ready, rest: st.rest, lock, work: this._work(id), warm: this._warm(id) };
  }
}
