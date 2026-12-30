/**
 * The police units, and which ones turn up at each heat level (A17, after Most Wanted 2005).
 * Pure data, no three.js: the kinds are handed to the traffic sim to spawn agents, the renderer
 * draws them, and `unitFor` tells the sim what a given heat level fields.
 *
 * `kindModel` in `traffic/bodies.js` says what each is drawn with; `model` is the body three of them fall
 * back to if a player car's file did not come. The unit kinds are kept
 * out of the civilian `KINDS` pool so the traffic weights never pick them by accident; the sim
 * spawns them deliberately.
 */

/** @typedef {import('../traffic/kinds.js').Kind} Kind */

/** The Japanese police two-tone: white upper, black lower (the `accent`). */
const CRUISER_PAINT = [0xf4f4f2];
/** An unmarked unit: dark, so it reads as a fast car until the lights come on. */
const UNMARKED_PAINT = [0x14161c];
/** The interceptor wears the police paint in a supercar body. */
const INTERCEPTOR_PAINT = [0xf4f4f2];
/** Matte black wedge for KAGE, armored grey for KABUTO, black over gold for SHOGUN. */
const STEALTH_PAINT = [0x101216];
const APC_PAINT = [0xd8dadb];
const SHOGUN_PAINT = [0x0c0d10];

/**
 * The ten unit kinds (heats 1 to 10). `lightBar` and `headOn` drive the renderer's flares; `top` is
 * the unit's top speed in km/h, which is what the player has to beat to outrun it. `rams` is who
 * runs into the player on purpose; `waitsAhead` holds position ahead; `unique` spawns one at a time.
 * @type {Kind[]}
 */
export const UNIT_KINDS = [
  {
    id: 'police', name: 'Patrol cruiser', length: 4.7, width: 1.8, height: 1.45, mass: 1500, accel: 4.2, top: 240, hp: 100, bounty: 5000,
    speed: [1.0, 1.25], paint: CRUISER_PAINT, accent: 0x14161c, model: 'rv-hothatch', lightBar: true,
    weights: { expressway: 3, arterial: 2, street: 3, ramp: 1, mountain: 0 },
  },
  {
    id: 'police-fast', name: 'Unmarked fast unit', length: 4.5, width: 1.85, height: 1.34, mass: 1400, accel: 5.6, top: 300, hp: 80, bounty: 8000,
    speed: [1.5, 1.9], paint: UNMARKED_PAINT, accent: 0x0b0c10, model: 'rv-wide', lightBar: true, hidden: true,
    weights: { expressway: 3, arterial: 1, street: 1, ramp: 1, mountain: 0 },
  },
  {
    id: 'police-heavy', name: 'Heavy SUV (Rhino)', length: 4.9, width: 2.0, height: 1.9, mass: 2400, accel: 3.4, top: 225, hp: 260, bounty: 20000,
    speed: [1.0, 1.3], paint: CRUISER_PAINT, accent: 0x14161c, model: 'suv', lightBar: true, headOn: true, rams: true,
    weights: { expressway: 3, arterial: 3, street: 3, ramp: 1, mountain: 0 },
  },
  {
    id: 'police-muscle', name: 'Charger', length: 4.9, width: 1.9, height: 1.36, mass: 1950, accel: 5.4, top: 290, hp: 180, bounty: 14000,
    speed: [1.4, 1.8], paint: CRUISER_PAINT, accent: 0x14161c, model: 'rv-v8drift', lightBar: true, rams: true,
    weights: { expressway: 3, arterial: 2, street: 2, ramp: 1, mountain: 1 },
  },
  {
    id: 'police-int', name: 'Interceptor', length: 4.6, width: 2.0, height: 1.24, mass: 1450, accel: 6.6, top: 340, hp: 120, bounty: 12000,
    speed: [1.9, 2.4], paint: INTERCEPTOR_PAINT, accent: 0x14161c, model: 'rv-hyper', lightBar: true,
    weights: { expressway: 3, arterial: 1, street: 0.5, ramp: 1, mountain: 0 },
  },
  {
    id: 'police-swat', name: 'ONI', length: 6.3, width: 2.3, height: 2.5, mass: 4200, accel: 3.6, top: 225, hp: 420, bounty: 30000,
    speed: [1.0, 1.35], paint: CRUISER_PAINT, accent: 0x14161c, lightBar: true, headOn: true, rams: true,
    weights: { expressway: 3, arterial: 3, street: 2, ramp: 1, mountain: 0 },
  },
  {
    id: 'police-gt', name: 'RAIJIN', length: 4.8, width: 2.02, height: 1.24, mass: 1600, accel: 6.8, top: 365, hp: 200, bounty: 26000,
    speed: [2.0, 2.5], paint: CRUISER_PAINT, accent: 0x14161c, lightBar: true, dualBar: true,
    weights: { expressway: 3, arterial: 2, street: 1, ramp: 1, mountain: 1 },
  },
  {
    id: 'police-stealth', name: 'KAGE', length: 4.6, width: 2.0, height: 1.07, mass: 1450, accel: 7.2, top: 380, hp: 180, bounty: 32000,
    speed: [2.1, 2.6], paint: STEALTH_PAINT, accent: 0x101216, lightBar: true, hidden: true, stealthRange: 60,
    weights: { expressway: 3, arterial: 2, street: 1, ramp: 1, mountain: 1 },
  },
  {
    id: 'police-apc', name: 'KABUTO', length: 7.35, width: 2.5, height: 2.58, mass: 8500, accel: 2.8, top: 205, hp: 900, bounty: 50000,
    wheels: 6, speed: [0.95, 1.2], paint: APC_PAINT, accent: 0x1a1d22, lightBar: true, headOn: true, waitsAhead: true,
    weights: { expressway: 3, arterial: 3, street: 1, ramp: 0.5, mountain: 0 },
  },
  {
    id: 'police-shogun', name: 'SHOGUN', length: 4.9, width: 2.06, height: 1.26, mass: 1900, accel: 7.6, top: 390, hp: 650, bounty: 80000,
    speed: [2.2, 2.7], paint: SHOGUN_PAINT, accent: 0xb8922a, lightBar: true, rams: true, unique: true,
    weights: { expressway: 3, arterial: 2, street: 1, ramp: 1, mountain: 1 },
  },
];

/** @type {Map<string, Kind>} */
export const UNIT_BY_ID = new Map(UNIT_KINDS.map((k) => [k.id, k]));

/** The five base police unit kinds that scale in tiers from heat 6 to 10. */
export const BASE_UNIT_IDS = /** @type {readonly string[]} */ (['police', 'police-fast', 'police-heavy', 'police-muscle', 'police-int']);
const BASE_UNIT_SET = new Set(BASE_UNIT_IDS);

/**
 * Upgrade tiers for the base police units at heats 6 to 10:
 * 0 (heat 1-5): stock;
 * 1 (heat 6-7): hp x 1.25 and a push bar;
 * 2 (heat 8-9): hp x 1.5, a push bar and roof pods, no speed lost to spikes;
 * 3 (heat 10): hp x 1.8, push bar, roof pods, no speed lost to spikes, and a glowing red stripe.
 * @typedef {{ tier: 0 | 1 | 2 | 3, hp: number, pushBar: boolean, pods: boolean, spikeImmune: boolean, redStripe: boolean, color: string }} UnitTierSpec
 */
/** @type {readonly UnitTierSpec[]} */
export const UNIT_TIERS = [
  { tier: 0, hp: 1, pushBar: false, pods: false, spikeImmune: false, redStripe: false, color: '' },
  { tier: 1, hp: 1.25, pushBar: true, pods: false, spikeImmune: false, redStripe: false, color: '#ffae3c' },
  { tier: 2, hp: 1.5, pushBar: true, pods: true, spikeImmune: true, redStripe: false, color: '#ff5238' },
  { tier: 3, hp: 1.8, pushBar: true, pods: true, spikeImmune: true, redStripe: true, color: '#ff2b6a' },
];

/** True when `kindOrId` is one of the five base police units that receive high-heat tiers. @param {Kind | string | null | undefined} kindOrId */
export function isTieredUnit(kindOrId) {
  const id = typeof kindOrId === 'string' ? kindOrId : kindOrId?.id;
  return !!id && BASE_UNIT_SET.has(id);
}

/** Tier index (0..3) active for base police units at `heat`. @param {number} heat @returns {0 | 1 | 2 | 3} */
export function tierFor(heat) {
  const h = Math.floor(heat || 0);
  if (h >= 10) return 3;
  if (h >= 8) return 2;
  if (h >= 6) return 1;
  return 0;
}

/** Tier descriptor for `heat`. @param {number} heat */
export function tierInfo(heat) {
  return UNIT_TIERS[tierFor(heat)];
}

/** Counter color for tiered units at `heat`, or empty string below heat 6. @param {number} heat */
export function tierColor(heat) {
  return UNIT_TIERS[tierFor(heat)].color;
}

/** Tier index (0..3) applied to `kindOrId` at `heat` (0 for heat 6-10 special units). @param {Kind | string | null | undefined} kindOrId @param {number} heat @returns {0 | 1 | 2 | 3} */
export function unitTier(kindOrId, heat) {
  return isTieredUnit(kindOrId) ? tierFor(heat) : 0;
}

/** Maximum hit points of `kind` at `heat`, applying the tier multiplier to base police units. @param {Kind} kind @param {number} [heat] */
export function unitMaxHp(kind, heat = 0) {
  const base = kind.hp ?? 100;
  const tier = unitTier(kind, heat);
  return Math.round(base * UNIT_TIERS[tier].hp);
}

/** True when a unit loses no speed to spike strips (base units at tier 2+, heats 8 to 10). @param {Kind | string | null | undefined} kindOrId @param {number} [heat] @param {number} [tier] */
export function spikeImmune(kindOrId, heat = 0, tier = undefined) {
  const t = tier !== undefined ? tier : unitTier(kindOrId, heat);
  return UNIT_TIERS[Math.max(0, Math.min(3, t))].spikeImmune;
}

/**
 * The unit kind ids on the road at a heat level: cruisers at 1-2, unmarked and Charger at 3,
 * Rhinos at 4, interceptors at 5, ONI at 6, RAIJIN at 7, KAGE at 8, KABUTO at 9, SHOGUN at 10.
 * @param {number} heat 1 to 10
 * @returns {string[]}
 */
export function roster(heat) {
  const h = Math.max(1, Math.min(10, Math.round(heat)));
  const of = (
    /** @type {number} */ cruisers,
    /** @type {number} */ chargers,
    /** @type {number} */ unmarked,
    /** @type {number} */ rhinos,
    /** @type {number} */ ints,
    /** @type {number} */ swat = 0,
    /** @type {number} */ gt = 0,
    /** @type {number} */ stealth = 0,
    /** @type {number} */ apc = 0,
    /** @type {number} */ shogun = 0,
  ) => [
    ...Array(cruisers).fill('police'),
    ...Array(chargers).fill('police-muscle'),
    ...Array(unmarked).fill('police-fast'),
    ...Array(rhinos).fill('police-heavy'),
    ...Array(ints).fill('police-int'),
    ...Array(swat).fill('police-swat'),
    ...Array(gt).fill('police-gt'),
    ...Array(stealth).fill('police-stealth'),
    ...Array(apc).fill('police-apc'),
    ...Array(shogun).fill('police-shogun'),
  ];
  switch (h) {
    case 1: return ['police', 'police', 'police'];
    case 2: return ['police', 'police', 'police', 'police', 'police', 'police'];
    case 3: return ['police', 'police', 'police', 'police', 'police-muscle', 'police-fast', 'police-fast', 'police-fast'];
    case 4: return ['police', 'police', 'police', 'police-muscle', 'police-muscle', 'police-fast', 'police-fast', 'police-fast', 'police-heavy', 'police-heavy', 'police-heavy'];
    case 5: return of(3, 2, 3, 3, 3);
    case 6: return of(2, 3, 2, 2, 3, 2);
    case 7: return of(0, 3, 2, 2, 3, 2, 3);
    case 8: return of(0, 2, 0, 2, 3, 2, 4, 3);
    case 9: return of(0, 2, 0, 0, 3, 2, 4, 4, 2);
    default: return of(0, 0, 0, 0, 2, 3, 5, 4, 2, 1);
  }
}

/** The kind a single fresh unit spawns as at a heat level: the newest, fastest one in the roster. */
export function unitFor(heat) {
  const list = roster(heat);
  return UNIT_BY_ID.get(list[list.length - 1]) || UNIT_BY_ID.get('police');
}

/**
 * How a unit takes a hit: `k` hit points per (m/s)^2 of closing speed for an even share of the crash,
 * nothing under `floor` m/s, a wall counting as `wall` of an even share. Below `smoke` of its hit
 * points a unit smokes, below `limp` it limps at `limpSpeed` of its top speed, at zero it is destroyed.
 */
export const DAMAGE = { k: 0.125, floor: 2, wall: 1.2, smoke: 0.5, limp: 0.25, limpSpeed: 0.7 };

/**
 * Hit points a unit of mass `own` loses to a hit at `hit` m/s closing against something of mass
 * `other` (Infinity for a wall): the square of the closing speed times its share of the crash, so
 * a Rhino rammed by a light car takes less than a cruiser does, and a pillar is worst of all.
 * @param {number} hit @param {number} other @param {number} own
 */
export function unitDamage(hit, other, own) {
  if (hit <= DAMAGE.floor) return 0;
  const share = other === Infinity ? DAMAGE.wall : (2 * other) / (other + own);
  return DAMAGE.k * hit * hit * share;
}

/** What is left of a unit, 0..1. @param {{ hp?: number, maxHp?: number, kind: Kind }} a */
export const health = (a) => {
  const max = a.maxHp ?? a.kind.hp ?? 100;
  return Math.max(0, (a.hp ?? max) / max);
};

/**
 * Scales a unit's top speed as its hit points fall: 100% down to 50% HP, falling smoothly from
 * 100% to 85% between 50% and 25% HP, then smoothly to DAMAGE.limpSpeed below 25% with no step.
 * @param {number} h Health fraction 0..1
 */
export function unitHealthScale(h) {
  if (h >= 0.5) return 1.0;
  if (h >= 0.25) {
    const u = (h - 0.25) / 0.25;
    return 0.85 + 0.15 * u;
  }
  const u = Math.max(0, h) / 0.25;
  return DAMAGE.limpSpeed + (0.85 - DAMAGE.limpSpeed) * u;
}

const HELIS = [0, 0, 0, 1, 2, 3, 5, 8, 11, 15, 19];
/** Helicopters up at each heat level: one at 3, two at 4, three at 5, then more and more (Jc: no most of three); with a carrier twenty. @param {number} heat */
export const helisFor = (heat) => HELIS[Math.max(0, Math.min(10, Math.floor(heat)))];

/** True for any police unit kind, whatever heat level it belongs to. */
export const isUnit = (kind) => kind.id.startsWith('police');

/** True for police kinds allowed to follow onto a chute: rammers and high-speed interceptors. */
export const canTakeChute = (kind) => Boolean(kind && (kind.rams || kind.id === 'police-int' || kind.id === 'police-gt' || kind.id === 'police-stealth' || kind.id === 'police-shogun'));

/** False for a police truck as wide as a lane of an alley (Rhino, ONI, KABUTO): it would shut the player in there. @param {Kind} kind */
export const canTakeAlley = (kind) => !(kind && isUnit(kind) && kind.width >= 2 && kind.height > 1.5);

/** True for racers and police units at most 2 m wide and 2,200 kg (excludes heavy units and civilians). @param {Kind} kind */
export const canTakeWalk = (kind) => Boolean(kind && (kind.id.startsWith('rv-') || (isUnit(kind) && kind.width <= 2 && kind.mass <= 2200)));

/** Whether a car kind may turn into a road, by what the road is. Civilians, racers and cruisers stay out of fords. @param {Kind} kind @param {{ chute?: boolean, alley?: boolean, ford?: boolean, walk?: number | string }} def */
export const mayTake = (kind, def) => (!def.chute || canTakeChute(kind)) && (!def.alley || canTakeAlley(kind)) && (!def.ford || canTakeChute(kind)) && (typeof def.walk !== 'string' || canTakeWalk(kind));