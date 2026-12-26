/**
 * What comes out of the boxes (0.61.0, Jc; `tasks/P29-1-item-boxes-and-weapons.md`): five rarities, the items and what a stack of each changes. Every
 * module reads its own number from `mods` and is as before without it. No item has to do with the engine's temperature. Pure: no three.js, no DOM.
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

/**
 * Neutral numbers, and what each means: factors are 1, additions 0.
 * @typedef {ReturnType<typeof noMods>} RunMods
 */
export const noMods = () => ({
  n2oTime: 1, n2oPush: 0, n2oClean: 0, scoop: 1, charge: 1, bounty: 1, slip: 1, hide: 1, grip: 1,
  armor: 1, heavy: 1, ram: 1, shield: 0, weld: 0, heal: 0, mend: 0, deflect: 0, bust: 0,
  reach: 0, luck: 0, range: 1, time: 1, spark: 0, needle: 0, bars: 0, mirror: 0, enemy: 0,
  overflow: false, burner: false, phoenix: false, breaker: false, twice: false, nose: false,
  crew: /** @type {{ flat: number, gone: number } | null} */ (null), recover: 1,
});

const pct = (/** @type {number} */ v) => `${Math.round(v * 100)}%`;
/** What is left of a loss after n of something that takes `k` of it off each. @param {number} k @param {number} n */
const less = (k, n) => 1 / (1 + k * n);

/**
 * `tag` is what a box may favour, `icon` its picture on the card, `from` the heat it is of use from,
 * `needs` the weapons one of which it takes to be of any use (Jc, 0.65.0), `set` what a stack of n does.
 * @typedef {{ id: string, name: string, rarity: number, max: number, icon: string, tag?: 'speed' | 'armor' | 'weapon', from?: number, needs?: readonly import('../weapons/arsenal.js').WeaponId[], text: (n: number) => string, set: (m: RunMods, n: number) => void }} ItemDef
 */

/** Weapons by what an item does to them: any, those that reach somewhere, that last, that hit somebody, and the turbos. @type {Record<string, import('../weapons/arsenal.js').WeaponId[]>} */
const ARMS = {
  any: ['emp', 'shockwave', 'mine', 'turbo', 'sprint', 'jammer', 'oil', 'dump', 'chain', 'radio', 'ghost', 'scrap'],
  reach: ['emp', 'shockwave', 'mine', 'chain', 'radio', 'scrap'],
  last: ['emp', 'turbo', 'sprint', 'jammer', 'oil', 'dump', 'chain', 'ghost'],
  hit: ['emp', 'shockwave', 'mine', 'chain', 'radio', 'scrap'],
  turbo: ['turbo', 'sprint'],
};

/** @type {ItemDef[]} */
export const ITEMS = [
  { id: 'nitroTank', name: 'NITRO TANK', rarity: 0, max: 4, icon: 'bottle', tag: 'speed', text: (n) => `+${pct(0.2 * n)} nitrous time, and it leaks less oil`, set: (m, n) => Object.assign(m, { n2oTime: 1 + 0.2 * n, n2oClean: m.n2oClean + n }) },
  { id: 'metalPlate', name: 'METAL PLATE', rarity: 0, max: 8, icon: 'plate', tag: 'armor', text: (n) => `${pct(1 - less(0.1, n))} less damage, ${3 * n}% heavier`, set: (m, n) => Object.assign(m, { armor: less(0.1, n), heavy: 1 + 0.03 * n }) },
  { id: 'battery', name: 'SPARE BATTERY', rarity: 0, max: 6, icon: 'battery', tag: 'weapon', needs: ARMS.any, text: (n) => `+${pct(0.12 * n)} weapon charge`, set: (m, n) => (m.charge = 1 + 0.12 * n) },
  { id: 'softRubber', name: 'SOFT RUBBER', rarity: 0, max: 5, icon: 'tire', tag: 'speed', text: (n) => `+${2 * n}% grip`, set: (m, n) => (m.grip = 1 + 0.02 * n) },
  { id: 'airScoop', name: 'AIR SCOOP', rarity: 0, max: 4, icon: 'scoop', tag: 'speed', text: (n) => `+${pct(0.15 * n)} nitrous earned by driving`, set: (m, n) => (m.scoop = 1 + 0.15 * n) },
  { id: 'coinHook', name: 'COIN HOOK', rarity: 0, max: 4, icon: 'magnet', text: (n) => `Coins and boxes from ${n} m farther`, set: (m, n) => (m.reach = n) },
  { id: 'luckyCharm', name: 'LUCKY CHARM', rarity: 0, max: 6, icon: 'star', text: (n) => `+${(0.1 * n).toFixed(1)} luck`, set: (m, n) => (m.luck = 0.1 * n) },
  { id: 'streetCut', name: 'STREET CUT', rarity: 0, max: 4, icon: 'coin', text: (n) => `+${pct(0.15 * n)} bounty`, set: (m, n) => (m.bounty = 1 + 0.15 * n) },

  { id: 'potentRecipe', name: 'POTENT RECIPE', rarity: 1, max: 4, icon: 'flask', tag: 'speed', text: (n) => `Nitrous pushes ${8 * n} points harder and leaks less oil`, set: (m, n) => Object.assign(m, { n2oPush: 0.08 * n, n2oClean: m.n2oClean + n }) },
  { id: 'shield', name: 'SHIELD', rarity: 1, max: 4, icon: 'shield', tag: 'armor', text: (n) => `A hard hit does nothing, every ${53 - 8 * n} s`, set: (m, n) => (m.shield = 53 - 8 * n) },
  { id: 'heavyBumper', name: 'HEAVY BUMPER', rarity: 1, max: 5, icon: 'ram', tag: 'armor', text: (n) => `Your rams hurt ${12 * n}% more`, set: (m, n) => (m.ram = 1 + 0.12 * n) },
  { id: 'rainTires', name: 'RAIN TIRES', rarity: 1, max: 3, icon: 'tire', tag: 'speed', text: (n) => `${pct(1 - less(0.45, n))} less grip lost on water and oil`, set: (m, n) => (m.slip = less(0.45, n)) },
  { id: 'darkBay', name: 'DARK BAY', rarity: 1, max: 2, icon: 'moon', text: (n) => `Hiding works ${35 * n}% faster`, set: (m, n) => (m.hide = 1 + 0.35 * n) },
  { id: 'getaway', name: 'QUICK GETAWAY', rarity: 1, max: 4, icon: 'cuffs', tag: 'armor', text: (n) => `The police need ${n} s longer to bust you`, set: (m, n) => (m.bust = n) },
  { id: 'antenna', name: 'WIDE ANTENNA', rarity: 1, max: 4, icon: 'antenna', tag: 'weapon', needs: ARMS.reach, text: (n) => `Weapons reach ${6 * n}% farther`, set: (m, n) => (m.range = 1 + 0.06 * n) },

  { id: 'longWiring', name: 'LONG WIRING', rarity: 2, max: 3, icon: 'coil', tag: 'weapon', needs: ARMS.last, text: (n) => `Weapon effects last ${10 * n}% longer`, set: (m, n) => (m.time = 1 + 0.1 * n) },
  { id: 'scavenger', name: 'WRECK SCAVENGER', rarity: 2, max: 3, icon: 'wrench', tag: 'armor', text: (n) => `A wrecked police car mends ${12 * n}% and ${Math.min(2, n) === 1 ? 'a tire' : '2 tires'}`, set: (m, n) => Object.assign(m, { heal: 0.12 * n, mend: Math.min(2, n) }) },
  { id: 'deflector', name: 'SPIKE DEFLECTOR', rarity: 2, max: 1, icon: 'spikes', tag: 'armor', from: 3, text: () => 'Spike strips do nothing', set: (m) => (m.deflect = 1) },
  { id: 'sparkReturn', name: 'SPARK RETURN', rarity: 2, max: 2, icon: 'spark', tag: 'weapon', needs: ARMS.hit, text: (n) => `A weapon that hits gives ${(0.2 * n).toFixed(1)} bar back`, set: (m, n) => (m.spark = 0.2 * n) },
  { id: 'fieldWelder', name: 'FIELD WELDER', rarity: 2, max: 3, icon: 'wrench', tag: 'armor', text: (n) => `Not hit for 10 s: mends ${(0.4 * n).toFixed(1)}% a second, up to 60%`, set: (m, n) => (m.weld = 0.004 * n) },
  { id: 'tireCrew', name: 'TIRE CREW', rarity: 2, max: 3, icon: 'tire', tag: 'armor', text: (n) => `Flats fill in ${[14, 9, 5][n - 1]} s, wheels back in ${[30, 20, 12][n - 1]} s, recovers ${12 * n}% faster`, set: (m, n) => Object.assign(m, { crew: { flat: [14, 9, 5][n - 1], gone: [30, 20, 12][n - 1] }, recover: 1 - 0.12 * n }) },

  { id: 'kinetic', name: 'KINETIC CAPACITOR', rarity: 3, max: 2, icon: 'battery', tag: 'weapon', needs: ARMS.any, text: (n) => `+${n} weapon ${n === 1 ? 'bar' : 'bars'}, spare nitrous becomes charge`, set: (m, n) => Object.assign(m, { bars: n, overflow: true }) },
  { id: 'afterburner', name: 'AFTERBURNER', rarity: 3, max: 1, icon: 'flame', tag: 'speed', needs: ARMS.turbo, text: () => 'A turbo burst burns free nitrous', set: (m) => (m.burner = true) },
  { id: 'needleEye', name: "NEEDLE'S EYE", rarity: 3, max: 2, icon: 'eye', tag: 'weapon', needs: ARMS.any, text: (n) => `A near miss with oncoming cars gives ${(0.2 * n).toFixed(1)} bar`, set: (m, n) => (m.needle = 0.2 * n) },
  { id: 'breakerLicense', name: 'BREAKER LICENSE', rarity: 3, max: 1, icon: 'crane', text: () => 'Breakers drop a police locker and stand again sooner', set: (m) => (m.breaker = true) },
  { id: 'mirrorPaint', name: 'MIRROR PAINT', rarity: 3, max: 2, icon: 'mirror', tag: 'armor', from: 3, text: (n) => `A police EMP or shockwave hits its sender, every ${n > 1 ? 12 : 20} s`, set: (m, n) => (m.mirror = n > 1 ? 12 : 20) },

  { id: 'phoenix', name: 'PHOENIX CHASSIS', rarity: 4, max: 1, icon: 'flame', text: () => 'Once a run, a wreck or a bust drives on', set: (m) => (m.phoenix = true) },
  { id: 'locksmith', name: 'LOCKSMITH', rarity: 4, max: 1, icon: 'key', text: () => 'Every case is drawn twice and keeps the better', set: (m) => (m.twice = true) },
  { id: 'publicEnemy', name: 'PUBLIC ENEMY', rarity: 4, max: 1, icon: 'siren', tag: 'weapon', needs: ARMS.hit, text: () => 'Weapons do 8% more damage a heat level', set: (m) => (m.enemy = 0.08) },
  { id: 'batteringRam', name: 'BATTERING RAM', rarity: 4, max: 1, icon: 'ram', tag: 'armor', text: () => 'Over 200 km/h your nose hits for free and 50% harder', set: (m) => (m.nose = true) },
];

export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

/** Works out `mods`, which stays the same object, from the stacks. @param {RunMods} mods @param {Record<string, number>} stacks */
export function applyItems(mods, stacks) {
  Object.assign(mods, noMods());
  for (const [id, n] of Object.entries(stacks)) if (n > 0) ITEM_BY_ID.get(id)?.set(mods, n);
}
