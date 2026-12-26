/**
 * What comes out of the boxes (0.61.0, Jc; reworked in P32-1): five rarities, the power scale, the 21 powerups and what a power of each changes.
 * Every module reads its own number from `mods` and is as before without it. No powerup has to do with the engine's temperature. Pure: no three.js, no DOM.
 */

/** @typedef {{ id: string, name: string, jp: string, color: string, weight: number, slope: number }} Rarity */

/** Ascending, with the weight of each and how much luck adds to it. @type {Rarity[]} */
export const RARITIES = [
  { id: 'street', name: 'STREET', jp: '一般', color: '#c8d0dc', weight: 54, slope: 0 },
  { id: 'tuned', name: 'TUNED', jp: '調整', color: '#44d97b', weight: 26, slope: 0.35 },
  { id: 'works', name: 'WORKS', jp: 'ワークス', color: '#38b6ff', weight: 13, slope: 0.75 },
  { id: 'prototype', name: 'PROTOTYPE', jp: '試作', color: '#c85cff', weight: 5.8, slope: 1.25 },
  { id: 'blackline', name: 'BLACKLINE', jp: '黒線', color: '#ffb43c', weight: 1.2, slope: 1.8 },
];

/** How much power a powerup of each rarity gives. */
export const POWER = [1, 2, 3.5, 6, 10];

/** Diminishing return curve approaching `max`, reaching half of it at `half`. @param {number} max @param {number} half @param {number} p */
export const sat = (max, half, p) => (max * p) / (p + half);

/**
 * Neutral numbers, and what each means: factors are 1, additions 0.
 * @typedef {ReturnType<typeof noMods>} RunMods
 */
export const noMods = () => ({
  power: 1,
  n2oTime: 1, n2oPush: 0, n2oClean: 0, scoop: 1,
  grip: 1, slip: 1,
  rush: 0, needle: 0, rushBottle: 0,
  flame: /** @type {{ reach: number, width: number, dps: number, half: boolean } | null} */ (null),
  armor: 1, heavy: 1,
  shield: 0, shieldWave: false,
  weld: 0,
  crew: /** @type {{ flat: number, gone: number } | null} */ (null), recover: 1, deflect: 0,
  heal: 0, mend: 0, breaker: false,
  phoenix: false, phoenixHull: 0.5,
  ram: 1, nose: false,
  tesla: /** @type {{ cd: number, range: number, damage: number, stall: number, chains: number, jump: number } | null} */ (null),
  shrapnel: /** @type {{ range: number, damage: number, push: number, delay: number } | null} */ (null),
  damage: 1, range: 1, enemy: 0,
  charge: 1, bars: 0, overflow: false,
  time: 1, spark: 0,
  mirror: 0,
  reach: 0, bounty: 1,
  luck: 0, twice: false,
  hide: 1, bust: 0,
});

const pct = (/** @type {number} */ v) => `${Math.round(v * 100)} %`;
const sec = (/** @type {number} */ v) => (v >= 10 ? Math.round(v) : Number(v.toFixed(1)));
/** What is left of a loss after power `p` of something that takes `k` off per unit. @param {number} k @param {number} p */
const less = (k, p) => 1 / (1 + k * p);

/**
 * `tag` is what a box may favour, `least` the lowest rarity it drops at, `from` the heat it is of use from,
 * `needs` the weapons one of which it takes to be of any use, `stat` the headline, `more` what else it does, `set` what power `p` does.
 * @typedef {{ id: string, name: string, tag?: 'speed' | 'armor' | 'weapon', least?: number, from?: number, needs?: readonly import('../weapons/arsenal.js').WeaponId[], stat: (p: number) => string, more: (p: number) => string, set: (m: RunMods, p: number) => void }} ItemDef
 */

/** Weapons by what an item does to them: any, and those that last or hit. @type {Record<string, import('../weapons/arsenal.js').WeaponId[]>} */
const ARMS = {
  any: ['emp', 'shockwave', 'mine', 'turbo', 'sprint', 'jammer', 'oil', 'dump', 'chain', 'radio', 'ghost', 'scrap'],
  lastOrHit: ['emp', 'shockwave', 'mine', 'turbo', 'sprint', 'jammer', 'oil', 'dump', 'chain', 'radio', 'ghost', 'scrap'],
};

/** @type {ItemDef[]} */
export const ITEMS = [
  {
    id: 'supercharger', name: 'SUPERCHARGER', tag: 'speed',
    stat: (p) => `+${pct(sat(0.9, 8, p))} ENGINE POWER`,
    more: () => '',
    set: (m, p) => { m.power = 1 + sat(0.9, 8, p); },
  },
  {
    id: 'nitroTank', name: 'NITRO TANK', tag: 'speed',
    stat: (p) => `+${pct(sat(3, 8, p))} NITROUS TIME`,
    more: (p) => `+${pct(sat(0.5, 8, p))} push, +${pct(sat(2, 8, p))} earned, ${p >= 10 ? 'no oil leak' : 'less oil'}`,
    set: (m, p) => Object.assign(m, { n2oTime: 1 + sat(3, 8, p), n2oPush: sat(0.5, 8, p), scoop: 1 + sat(2, 8, p), n2oClean: 0.4 * p }),
  },
  {
    id: 'slicks', name: 'RACING SLICKS', tag: 'speed',
    stat: (p) => `+${pct(sat(0.5, 7, p))} GRIP`,
    more: (p) => `${pct(1 - less(0.3, p))} less loss on water and oil`,
    set: (m, p) => Object.assign(m, { grip: 1 + sat(0.5, 7, p), slip: less(0.3, p) }),
  },
  {
    id: 'adrenaline', name: 'ADRENALINE', tag: 'speed',
    stat: (p) => `+${sat(16, 6, p).toFixed(1)} M/S2 ON MISS`,
    more: (p) => `+${sat(0.6, 6, p).toFixed(2)} bar and 4 % nitrous on each near miss`,
    set: (m, p) => Object.assign(m, { rush: sat(16, 6, p), needle: sat(0.6, 6, p), rushBottle: 0.04 }),
  },
  {
    id: 'afterburner', name: 'AFTERBURNER', tag: 'speed',
    stat: (p) => `${Math.round(sat(120, 6, p))} DMG/S JET BEHIND`,
    more: (p) => `Within ${(5 + sat(16, 6, p)).toFixed(0)} m, half-cost nitrous in turbo burst`,
    set: (m, p) => { m.flame = { reach: 5 + sat(16, 6, p), width: 1.6, dps: sat(120, 6, p), half: true }; },
  },
  {
    id: 'armorPlate', name: 'ARMOR PLATE', tag: 'armor',
    stat: (p) => `-${pct(1 - less(0.14, p))} DAMAGE TAKEN`,
    more: (p) => `+${pct(Math.min(0.4, 0.02 * p))} heavier`,
    set: (m, p) => Object.assign(m, { armor: less(0.14, p), heavy: 1 + Math.min(0.4, 0.02 * p) }),
  },
  {
    id: 'shield', name: 'FORCE FIELD', tag: 'armor',
    stat: (p) => `BLOCKS 1 HIT / ${sec(45 / (1 + 0.25 * p))} S`,
    more: (p) => (p >= 6 ? 'Also throws a free shockwave' : 'At power 6: throws a free shockwave'),
    set: (m, p) => Object.assign(m, { shield: 45 / (1 + 0.25 * p), shieldWave: p >= 6 }),
  },
  {
    id: 'drone', name: 'REPAIR DRONE', tag: 'armor',
    stat: (p) => `+${(sat(0.03, 10, p) * 100).toFixed(1)} % HULL / S`,
    more: () => '4 s after last hit, mends to full',
    set: (m, p) => { m.weld = sat(0.03, 10, p); },
  },
  {
    id: 'tireCrew', name: 'TIRE CREW', tag: 'armor',
    stat: (p) => `FLATS IN ${sec(16 / (1 + 0.25 * p))} S`,
    more: (p) => `Wheels ${sec((16 / (1 + 0.25 * p)) * 2.2)} s, ${pct(sat(0.7, 8, p))} faster recovery${p >= 3.5 ? ', ignores spikes' : ''}`,
    set: (m, p) => {
      const flat = 16 / (1 + 0.25 * p);
      Object.assign(m, { crew: { flat, gone: flat * 2.2 }, recover: 1 - sat(0.7, 8, p), deflect: p >= 3.5 ? 1 : 0 });
    },
  },
  {
    id: 'scavenger', name: 'WRECK SCAVENGER', tag: 'armor',
    stat: (p) => `+${pct(sat(0.6, 6, p))} HULL ON WRECK`,
    more: (p) => `+${pct(sat(0.6, 6, p))} nitrous, ${p >= 10 ? 'all' : p >= 3.5 ? '2' : '1'} ${p >= 3.5 ? 'tires' : 'tire'}${p >= 6 ? ', better breakers' : ''}`,
    set: (m, p) => Object.assign(m, { heal: sat(0.6, 6, p), mend: p >= 10 ? 4 : p >= 3.5 ? 2 : 1, breaker: p >= 6 }),
  },
  {
    id: 'phoenix', name: 'PHOENIX CHASSIS', least: 3,
    stat: (p) => (p >= 10 ? 'RISE WITH FULL HULL' : 'RISE WITH HALF HULL'),
    more: () => 'Once a run, out of a wreck or bust',
    set: (m, p) => Object.assign(m, { phoenix: true, phoenixHull: p >= 10 ? 1 : 0.5 }),
  },
  {
    id: 'ram', name: 'BATTERING RAM', tag: 'armor',
    stat: (p) => `+${pct(sat(3, 8, p))} RAM DAMAGE`,
    more: (p) => (p >= 6 ? 'Over 200 km/h: nose takes no damage' : 'At power 6: free nose hits over 200 km/h'),
    set: (m, p) => Object.assign(m, { ram: 1 + sat(3, 8, p), nose: p >= 6 }),
  },
  {
    id: 'tesla', name: 'TESLA COIL', tag: 'weapon',
    stat: (p) => `${Math.round(18 + sat(60, 8, p))} DMG ARC / ${sec(14 / (1 + 0.2 * p))} S`,
    more: (p) => `Stalls 0.7 s within ${Math.round(14 + sat(14, 8, p))} m${p >= 10 ? ', hits 3 cars' : p >= 3.5 ? ', hits 2 cars' : ''}`,
    set: (m, p) => {
      m.tesla = {
        cd: 14 / (1 + 0.2 * p),
        range: 14 + sat(14, 8, p),
        damage: 18 + sat(60, 8, p),
        stall: 0.7,
        chains: p >= 10 ? 3 : p >= 3.5 ? 2 : 1,
        jump: 16,
      };
    },
  },
  {
    id: 'shrapnel', name: 'SHRAPNEL', tag: 'weapon',
    stat: (p) => `${Math.round(sat(150, 8, p))} DMG WRECK BLAST`,
    more: (p) => `Within ${(7 + sat(8, 8, p)).toFixed(0)} m, pushes 6 m/s, chains`,
    set: (m, p) => { m.shrapnel = { range: 7 + sat(8, 8, p), damage: sat(150, 8, p), push: 6, delay: 0.18 }; },
  },
  {
    id: 'amplifier', name: 'AMPLIFIER', tag: 'weapon', needs: ARMS.any,
    stat: (p) => `+${pct(sat(2, 8, p))} WEAPON DAMAGE`,
    more: (p) => `+${pct(sat(0.5, 8, p))} reach${p >= 6 ? ', +5 % per heat level' : ''}`,
    set: (m, p) => Object.assign(m, { damage: 1 + sat(2, 8, p), range: 1 + sat(0.5, 8, p), enemy: p >= 6 ? 0.05 : 0 }),
  },
  {
    id: 'battery', name: 'CAPACITOR', tag: 'weapon', needs: ARMS.any,
    stat: (p) => `+${pct(sat(2, 8, p))} WEAPON CHARGE`,
    more: (p) => {
      const b = p >= 10 ? 2 : p >= 3.5 ? 1 : 0;
      return [b && `+${b} ${b > 1 ? 'bars' : 'bar'}`, p >= 6 && 'spare nitrous becomes charge'].filter(Boolean).join(', ');
    },
    set: (m, p) => Object.assign(m, { charge: 1 + sat(2, 8, p), bars: p >= 10 ? 2 : p >= 3.5 ? 1 : 0, overflow: p >= 6 }),
  },
  {
    id: 'overclock', name: 'OVERCLOCK', tag: 'weapon', needs: ARMS.lastOrHit,
    stat: (p) => `+${pct(sat(1.2, 8, p))} DURATION`,
    more: (p) => `+${sat(0.5, 8, p).toFixed(2)} bar back on each weapon hit`,
    set: (m, p) => Object.assign(m, { time: 1 + sat(1.2, 8, p), spark: sat(0.5, 8, p) }),
  },
  {
    id: 'mirrorPaint', name: 'MIRROR PAINT', tag: 'armor', least: 2, from: 3,
    stat: (p) => `REFLECTS 1 HIT / ${sec(24 / (1 + 0.15 * p))} S`,
    more: () => 'Throws police EMP and shockwave back',
    set: (m, p) => { m.mirror = 24 / (1 + 0.15 * p); },
  },
  {
    id: 'magnet', name: 'COIN MAGNET',
    stat: (p) => `+${sat(22, 6, p).toFixed(1)} M PULL REACH`,
    more: (p) => `Coins and boxes, +${pct(sat(1.5, 8, p))} bounty`,
    set: (m, p) => Object.assign(m, { reach: sat(22, 6, p), bounty: 1 + sat(1.5, 8, p) }),
  },
  {
    id: 'luckyCharm', name: 'LUCKY CHARM',
    stat: (p) => `+${(0.12 * p).toFixed(2)} LUCK`,
    more: (p) => (p >= 10 ? 'Every box rolls rarity twice' : 'At power 10: rolls rarity twice'),
    set: (m, p) => Object.assign(m, { luck: 0.12 * p, twice: p >= 10 }),
  },
  {
    id: 'plates', name: 'GHOST PLATES', tag: 'armor',
    stat: (p) => `+${pct(sat(2, 8, p))} HIDING SPEED`,
    more: (p) => `+${sat(8, 8, p).toFixed(1)} s before the police bust you`,
    set: (m, p) => Object.assign(m, { hide: 1 + sat(2, 8, p), bust: sat(8, 8, p) }),
  },
];

export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

/** Works out `mods`, which stays the same object, from the owned power in `stacks`. @param {RunMods} mods @param {Record<string, number>} stacks */
export function applyItems(mods, stacks) {
  Object.assign(mods, noMods());
  for (const [id, p] of Object.entries(stacks)) if (p > 0) ITEM_BY_ID.get(id)?.set(mods, p);
}
