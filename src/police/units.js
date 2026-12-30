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

/**
 * The five unit kinds. `lightBar` and `headOn` drive the renderer's flares (a light bar, a Rhino
 * that drives straight at you from ahead); `top` is the unit's top speed in km/h, which is what
 * the player has to beat to outrun it. `rams` is who runs into the player on purpose: the heavy ones; the others only chase.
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
];

/** @type {Map<string, Kind>} */
export const UNIT_BY_ID = new Map(UNIT_KINDS.map((k) => [k.id, k]));

/**
 * The unit kind ids on the road at a heat level, straight from the Most Wanted table: two or
 * three cruisers at 1, more cruisers at 2, unmarked fast units, the first Charger and the helicopter at 3, the
 * Rhinos and roadblocks at 4, and interceptors at 5; past that hardly more of them, for the frame's sake, but ever worse ones. The list is what the sim spawns.
 * @param {number} heat 1 to 10
 * @returns {string[]}
 */
export function roster(heat) {
  const h = Math.max(1, Math.min(10, Math.round(heat)));
  const of = (/** @type {number} */ cruisers, /** @type {number} */ chargers, /** @type {number} */ unmarked, /** @type {number} */ rhinos, /** @type {number} */ ints) => [
    ...Array(cruisers).fill('police'), ...Array(chargers).fill('police-muscle'), ...Array(unmarked).fill('police-fast'), ...Array(rhinos).fill('police-heavy'), ...Array(ints).fill('police-int'),
  ];
  switch (h) {
    case 1: return ['police', 'police', 'police'];
    case 2: return ['police', 'police', 'police', 'police', 'police', 'police'];
    case 3: return ['police', 'police', 'police', 'police', 'police-muscle', 'police-fast', 'police-fast', 'police-fast'];
    case 4: return ['police', 'police', 'police', 'police-muscle', 'police-muscle', 'police-fast', 'police-fast', 'police-fast', 'police-heavy', 'police-heavy', 'police-heavy'];
    case 5: return of(3, 2, 3, 3, 3);
    case 6: return of(2, 3, 3, 3, 4);
    case 7: return of(1, 4, 3, 4, 4);
    case 8: return of(0, 4, 4, 4, 5);
    case 9: return of(0, 5, 3, 5, 5);
    default: return of(0, 5, 3, 6, 6);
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

/** What is left of a unit, 0..1. @param {{ hp?: number, kind: Kind }} a */
export const health = (a) => Math.max(0, (a.hp ?? a.kind.hp ?? 100) / (a.kind.hp ?? 100));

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

/** True for police kinds allowed to follow onto a chute: rammers and the interceptor. */
export const canTakeChute = (kind) => Boolean(kind && (kind.rams || kind.id === 'police-int'));

/** False for a police truck as wide as a lane of an alley (the Rhino): it would shut the player in there. @param {Kind} kind */
export const canTakeAlley = (kind) => !(kind && isUnit(kind) && kind.width >= 2 && kind.height > 1.5);

/** True for racers and police units at most 2 m wide and 2,200 kg (excludes Rhino and civilians). @param {Kind} kind */
export const canTakeWalk = (kind) => Boolean(kind && (kind.id.startsWith('rv-') || (isUnit(kind) && kind.width <= 2 && kind.mass <= 2200)));

/** Whether a car kind may turn into a road, by what the road is. Civilians, racers and cruisers stay out of fords. @param {Kind} kind @param {{ chute?: boolean, alley?: boolean, ford?: boolean, walk?: number | string }} def */
export const mayTake = (kind, def) => (!def.chute || canTakeChute(kind)) && (!def.alley || canTakeAlley(kind)) && (!def.ford || canTakeChute(kind)) && (typeof def.walk !== 'string' || canTakeWalk(kind));