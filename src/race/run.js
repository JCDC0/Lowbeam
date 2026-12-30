/**
 * One roguelike run (0.61.0, Jc; reworked in P32-1): the rarity is rolled first, then a weapon or powerup eligible at that rarity.
 * Everything rolled comes from a saved seed, so a reload shows the same prize. Pure: no three.js, no DOM, no Math.random.
 */

import { makeRng } from '../core/rng.js';
import { TOP_LEVEL, WEAPON_IDS } from '../weapons/levels.js';
import { ITEMS, ITEM_BY_ID, POWER, RARITIES, applyItems, noMods } from './items.js';

/** The kinds of boxes: the rarity they begin at, and the items they favour (twice as likely). @type {Record<string, { name: string, floor: number, tags?: string[] }>} */
export const BOXES = {
  parts: { name: 'PARTS BOX', floor: 0 },
  tool: { name: 'TOOLBOX', floor: 0, tags: ['speed'] },
  locker: { name: 'POLICE LOCKER', floor: 1, tags: ['armor', 'weapon'] },
  black: { name: 'BLACK CASE', floor: 3 },
  weapon: { name: 'WEAPON CASE', floor: 1 },
};

/** Slots for weapons, boxes that may wait, the cards of the row a case runs through, and the first of the five it may stop on. */
export const SLOTS = 5;
const WAITING = 4;
export const FACES = 42;
const STOP = 34;
/** Luck for a rejected or a surplus box, the most luck that counts, and what a police heat level above 1 is worth. */
const LUCK_STEP = 0.1;
const MAX_G = 2.5;
const HEAT_G = 0.06;
/** Opened boxes after which one of at least this rarity is sure, and from when on a BLACKLINE grows more likely, by how much a box. */
const SURE = { works: 8, prototype: 20, blackline: 60 };
const SOFT = { from: 40, step: 0.5 };
/** How often a weapon case brings a weapon the player has not got while a slot is empty, and with none empty. */
const NEW_WEAPON = { empty: 0.7, full: 0.25 };
/**
 * How often any other box holds a weapon while a slot is empty and with none empty, and how many items in a row a player with an empty slot is given at most
 * (Jc, 0.65.0: a run had everything but a weapon). Whoever has none gets one.
 */
const ARMED = { empty: 0.4, full: 0.16, items: 2 };
/** Levels an owned weapon gains by rarity. */
const LEVELS_FOR = [1, 1, 2, 2, 3];

/** @typedef {{ id: import('../weapons/arsenal.js').WeaponId, level: number }} Slot */
/** @typedef {{ type: 'item' | 'weapon', id: string, rarity: number }} Face */
/** `n` is how often a powerup is found or the level the weapon will have; `was` the prior count or level; `power` and `before` are the powerup power after and before; `slot` where a weapon goes, `out` the weapon that has to leave for it; `at` the card it stops on and `off` how far from that card's middle, in cards. @typedef {Face & { box: string, heat: number, luck: number, n: number, was: number, power: number, before: number, slot: number, out: Slot | null, faces: Face[], at: number, off: number }} Prize */

const int = (/** @type {any} */ v, /** @type {number} */ or = 0, /** @type {number} */ least = 0) => (Number.isInteger(v) && v >= least ? v : or);

/** @param {number} seed @param {number} n */
function rollSeed(seed, n) {
  let h = (seed | 0) ^ Math.imul(n | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** @template T @param {ReturnType<typeof makeRng>} rng @param {T[]} list @param {(x: T) => number} weight @returns {T} */
function weighted(rng, list, weight) {
  let r = rng.next() * list.reduce((sum, x) => sum + weight(x), 0);
  for (const x of list) {
    r -= weight(x);
    if (r < 0) return x;
  }
  return list[list.length - 1];
}

/** Old v2 item ids (and pre-v2 aliases) mapped to `[newId, oldRarity]`. @type {Record<string, [string, number]>} */
const OLD_V2 = {
  nitroTank: ['nitroTank', 0],
  airScoop: ['nitroTank', 0],
  coldBottle: ['nitroTank', 0],
  potentRecipe: ['nitroTank', 1],
  metalPlate: ['armorPlate', 0],
  battery: ['battery', 0],
  capacitor: ['battery', 0],
  kinetic: ['battery', 3],
  softRubber: ['slicks', 0],
  rainTires: ['slicks', 1],
  slickTires: ['slicks', 1],
  coinHook: ['magnet', 0],
  streetCut: ['magnet', 0],
  luckyCharm: ['luckyCharm', 0],
  locksmith: ['luckyCharm', 4],
  shield: ['shield', 1],
  heavyBumper: ['ram', 1],
  batteringRam: ['ram', 4],
  darkBay: ['plates', 1],
  getaway: ['plates', 1],
  antenna: ['amplifier', 1],
  publicEnemy: ['amplifier', 4],
  longWiring: ['overclock', 2],
  sparkReturn: ['overclock', 2],
  scavenger: ['scavenger', 2],
  breakerLicense: ['scavenger', 3],
  deflector: ['tireCrew', 2],
  tireCrew: ['tireCrew', 2],
  fieldWelder: ['drone', 2],
  afterburner: ['afterburner', 3],
  needleEye: ['adrenaline', 3],
  mirrorPaint: ['mirrorPaint', 3],
  phoenix: ['phoenix', 4],
};
/** Weapons that are gone, and what a saved run has in their place. */
const OLD_WEAPONS = /** @type {Record<string, import('../weapons/arsenal.js').WeaponId>} */ ({ chain: 'emp', scrap: 'pulse' });

export class Run {
  /** @param {any} [saved] @param {number} [seed] */
  constructor(saved = null, seed = 1) {
    const from = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    this.seed = Number.isFinite(from.seed) ? Math.trunc(from.seed) : Math.trunc(Number.isFinite(seed) ? seed : 1);
    this.mods = noMods();
    /** Power owned per powerup id (may be fractional, e.g. 3.5). @type {Record<string, number>} */
    this.stacks = {};
    /** How often each powerup id was found. @type {Record<string, number>} */
    this.found = {};
    this.luck = Number.isFinite(from.luck) && from.luck >= 0 ? from.luck : 0;
    const rawStacks = from.stacks && typeof from.stacks === 'object' && !Array.isArray(from.stacks) ? from.stacks : {};
    const rawFound = from.found && typeof from.found === 'object' && !Array.isArray(from.found) ? from.found : {};
    if (from.v === 3) {
      for (const [rawId, p] of Object.entries(rawStacks)) {
        const id = rawId === 'tesla' ? 'amplifier' : rawId;
        if (!ITEM_BY_ID.has(id) || !Number.isFinite(p) || /** @type {number} */ (p) <= 0) continue;
        this.stacks[id] = (this.stacks[id] ?? 0) + /** @type {number} */ (p);
        this.found[id] = (this.found[id] ?? 0) + int(rawFound[rawId], 1, 1);
      }
    } else {
      for (const [was, n] of Object.entries(rawStacks)) {
        if (!int(n, 0, 1)) continue;
        const count = /** @type {number} */ (n);
        const mapped = Object.hasOwn(OLD_V2, was) ? OLD_V2[was] : null;
        if (mapped) {
          const [id, oldRarity] = mapped;
          this.stacks[id] = (this.stacks[id] ?? 0) + count * POWER[oldRarity];
          this.found[id] = (this.found[id] ?? 0) + count;
        } else if (was === 'longBurn' || was === 'empCharge') {
          this.luck += LUCK_STEP * count;
        }
      }
    }
    /** @type {{ index: number, id: import('../weapons/arsenal.js').WeaponId, level: number }[]} */
    const old = [];
    /** @type {(Slot | null)[]} */
    this.slots = Array.from({ length: SLOTS }, (_, i) => {
      const s = from.slots?.[i];
      if (!s || !int(s.level, 0, 1)) return null;
      const level = Math.min(TOP_LEVEL, s.level);
      if (Object.hasOwn(OLD_WEAPONS, s.id)) {
        old.push({ index: i, id: OLD_WEAPONS[s.id], level });
        return null;
      }
      return WEAPON_IDS.includes(s.id) ? { id: s.id, level } : null;
    });
    for (const { index, id, level } of old) {
      const has = this.slots.find((s) => s?.id === id);
      if (has) has.level = Math.max(has.level, level);
      else this.slots[index] = { id, level };
    }
    /** Boxes that wait. @type {string[]} */
    this.queue = (Array.isArray(from.queue) ? from.queue : []).map((/** @type {any} */ b) => (typeof b === 'number' ? 'parts' : b)).filter((/** @type {any} */ b) => b in BOXES).slice(0, WAITING);
    /** Boxes opened with this seed, and since one of each rarity and one with a weapon. */
    this.opened = int(from.opened);
    this.dry = { works: int(from.dry?.works), prototype: int(from.dry?.prototype), blackline: int(from.dry?.blackline), weapon: int(from.dry?.weapon) };
    /** Whether PHOENIX CHASSIS has been used up. */
    this.rose = from.rose === true;
    this.dropped = int(from.dropped);
    /** Hideout shop day counter (advances after each pursuit, race or job) and slots bought today. */
    this.day = int(from.day);
    this.shopDay = int(from.shopDay, this.day);
    /** @type {Record<string, number[]>} */
    this.shop = {};
    if (from.shop && typeof from.shop === 'object' && !Array.isArray(from.shop) && this.shopDay === this.day) {
      for (const [k, list] of Object.entries(from.shop)) {
        if (!Array.isArray(list)) continue;
        const clean = [...new Set(list.filter((n) => Number.isInteger(n) && n >= 0 && n < 16))];
        if (clean.length) this.shop[k] = clean;
      }
    } else {
      this.shopDay = this.day;
    }
    /** What the case has stopped on, until it is taken or rejected. @type {Prize | null} */
    this.prize = null;
    this.count = 0;
    this.sync();
    // The case that was open stopped on what the engine had been through by then.
    if (BOXES[from.prize?.box]) this.prize = this.roll(from.prize.box, int(from.prize.heat, 1), Number.isFinite(from.prize.luck) ? from.prize.luck : this.luck);
  }

  /** Items owned, and `mods` from them. */
  sync() {
    this.count = Object.values(this.found).reduce((a, b) => a + b, 0);
    applyItems(this.mods, this.stacks);
  }

  get waiting() {
    return this.queue.length + (this.prize ? 1 : 0);
  }

  /** @param {number} heat @param {number} [luck] */
  weights(heat, luck = this.luck) {
    const g = Math.min(MAX_G, luck + this.mods.luck + HEAT_G * Math.max(0, heat - 1));
    const w = RARITIES.map((r) => r.weight * (1 + r.slope * g));
    if (this.dry.blackline >= SOFT.from) w[4] += SOFT.step * (this.dry.blackline - SOFT.from + 1);
    return w;
  }

  /** The share of each rarity in a box. @param {number} [heat] @param {string} [box] */
  odds(heat = 1, box = 'parts') {
    const w = this.weights(heat).map((v, i) => (i < BOXES[box].floor ? 0 : v));
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map((v) => v / sum);
  }

  /** The player has a box: it waits its turn. One too many turns into luck. @param {string} box */
  add(box) {
    if (this.waiting < WAITING) {
      this.queue.push(box);
      return true;
    }
    this.luck += LUCK_STEP;
    const worst = this.queue.findIndex((b) => BOXES[b].floor < BOXES[box].floor);
    if (worst >= 0) this.queue[worst] = box;
    return false;
  }

  /** Opens the oldest box, or shows again what it stopped on. @param {number} [heat] @returns {Prize | null} */
  open(heat = 1) {
    if (this.prize) return this.prize;
    const box = this.queue.shift();
    if (!box) return null;
    this.prize = this.roll(box, heat);
    return this.prize;
  }

  /** Draws the rarity for a box first, honouring floor, luck, heat, dry spells and `twice`. @param {ReturnType<typeof makeRng>} rng @param {string} box @param {number} heat @param {number} luck */
  _pickRarity(rng, box, heat, luck) {
    const kind = BOXES[box];
    let floor = kind.floor;
    if (this.dry.blackline >= SURE.blackline - 1) floor = 4;
    else if (this.dry.prototype >= SURE.prototype - 1) floor = Math.max(floor, 3);
    else if (this.dry.works >= SURE.works - 1) floor = Math.max(floor, 2);
    const w = this.weights(heat, luck);
    const allowed = RARITIES.map((_, i) => i).filter((i) => i >= floor);
    let rarity = weighted(rng, allowed, (i) => w[i]);
    if (this.mods.twice) rarity = Math.max(rarity, weighted(rng, allowed, (i) => w[i]));
    return rarity;
  }

  /** @param {string} box @param {number} heat @param {number} [luck] as it was when the box was opened: a full queue adds to it while the prize waits @returns {Prize} */
  roll(box, heat, luck = this.luck) {
    const rng = makeRng(rollSeed(this.seed, this.opened));
    const rarity = this._pickRarity(rng, box, heat, luck);
    const won = this._faceOf(rng, box, heat, rarity, []);
    const at = rng.int(STOP, STOP + 4);
    const off = rng.next() * 0.76 - 0.38;
    /** @type {Face[]} */
    const row = new Array(FACES);
    row[at] = won;
    for (let i = 0; i < FACES; i++) {
      if (i === at) continue;
      const avoid = [];
      if (i > 0) avoid.push(row[i - 1].id);
      if (i === at - 1) avoid.push(won.id);
      row[i] = this._faceOf(rng, box, heat, rarity, avoid);
    }
    if (won.type === 'weapon') {
      const have = this.slots.findIndex((s) => s?.id === won.id);
      if (have >= 0) {
        const was = /** @type {Slot} */ (this.slots[have]).level;
        return { ...won, box, heat, luck, n: Math.min(TOP_LEVEL, was + LEVELS_FOR[rarity]), was, power: 0, before: 0, slot: have, out: null, faces: row, at, off };
      }
      let slot = this.slots.indexOf(null);
      let out = null;
      if (slot < 0) {
        slot = this.slots.reduce((low, s, i) => (/** @type {Slot} */ (s).level < /** @type {Slot} */ (this.slots[low]).level ? i : low), 0);
        out = this.slots[slot];
      }
      return { ...won, box, heat, luck, n: rarity + 1, was: 0, power: 0, before: 0, slot, out, faces: row, at, off };
    }
    const before = this.stacks[won.id] ?? 0;
    const was = this.found[won.id] ?? 0;
    return { ...won, box, heat, luck, n: was + 1, was, power: before + POWER[rarity], before, slot: -1, out: null, faces: row, at, off };
  }

  /** One face of the chosen rarity, excluding `avoid` ids when alternatives exist so neighbors differ. @param {ReturnType<typeof makeRng>} rng @param {string} box @param {number} heat @param {number} rarity @param {string[]} avoid @returns {Face} */
  _faceOf(rng, box, heat, rarity, avoid) {
    const kind = BOXES[box];
    const empty = this.slots.includes(null);
    const due = this.slots.every((s) => !s) || (empty && this.dry.weapon >= ARMED.items);
    if (box === 'weapon' || due || rng.next() < (empty ? ARMED.empty : ARMED.full)) {
      const own = this.slots.filter((s) => s !== null && s.level < TOP_LEVEL).map((s) => /** @type {Slot} */ (s).id);
      const fresh = WEAPON_IDS.filter((id) => !this.slots.some((s) => s?.id === id));
      const isNew = rng.next() < (empty ? NEW_WEAPON.empty : NEW_WEAPON.full);
      const pool = !empty && !own.length && box !== 'weapon' ? [] : isNew ? (fresh.length ? fresh : own) : own.length ? own : fresh;
      if (pool.length) {
        let choices = avoid.length ? pool.filter((id) => !avoid.includes(id)) : pool;
        if (!choices.length && avoid.length) choices = WEAPON_IDS.filter((id) => !avoid.includes(id));
        return { type: 'weapon', id: rng.pick(choices.length ? choices : pool), rarity };
      }
    }
    const open = ITEMS.filter((i) => rarity >= (i.least ?? 0) && heat >= (i.from ?? 0) && (!i.needs || this.slots.some((s) => s && i.needs?.includes(s.id))));
    const choices = avoid.length ? open.filter((i) => !avoid.includes(i.id)) : open;
    const item = weighted(rng, choices.length ? choices : open, (i) => (kind.tags?.includes(i.tag ?? '') ? 2 : 1));
    return { type: 'item', id: item.id, rarity };
  }

  /** This box is done with, taken or not. @param {Prize} p */
  close(p) {
    this.opened++;
    this.dry.works = p.rarity >= 2 ? 0 : this.dry.works + 1;
    this.dry.prototype = p.rarity >= 3 ? 0 : this.dry.prototype + 1;
    this.dry.blackline = p.rarity >= 4 ? 0 : this.dry.blackline + 1;
    this.dry.weapon = p.type === 'weapon' ? 0 : this.dry.weapon + 1;
    this.prize = null;
  }

  take() {
    const p = this.prize;
    if (!p) return null;
    if (p.type === 'weapon') this.slots[p.slot] = { id: /** @type {any} */ (p.id), level: p.n };
    else {
      this.stacks[p.id] = p.power;
      this.found[p.id] = p.n;
      if (p.id === 'phoenix') this.rose = false;
    }
    this.close(p);
    this.sync();
    return p;
  }

  /** Not this one: a little luck instead. */
  reject() {
    const p = this.prize;
    if (!p) return null;
    this.close(p);
    this.luck += LUCK_STEP;
    return p;
  }

  /** What a wrecked hunter pays more for the items the player carries. */
  payout() {
    return 1 + Math.min(0.5, 0.02 * this.count);
  }

  /** A new run: no items, no weapons. What was opened since a good one is kept, and `mods` stays the same object. */
  reset() {
    this.stacks = {};
    this.found = {};
    this.slots = this.slots.map(() => null);
    this.luck = 0;
    this.queue = [];
    this.prize = null;
    this.rose = false;
    this.dropped = 0;
    this.sync();
  }

  /** Advances the hideout shop day and clears today's purchased slots. */
  nextDay() {
    this.day++;
    this.shopDay = this.day;
    this.shop = {};
  }

  save() {
    const { seed, stacks, found, luck, slots, queue, opened, dry, rose, dropped, day, shopDay, shop } = this;
    /** @type {Record<string, number[]>} */
    const savedShop = {};
    for (const [k, list] of Object.entries(shop)) if (list.length) savedShop[k] = [...list];
    return { v: 3, seed, stacks: { ...stacks }, found: { ...found }, luck, slots: slots.map((s) => s && { ...s }), queue: [...queue], opened, dry: { ...dry }, rose, dropped, day, shopDay, shop: savedShop, prize: this.prize && { box: this.prize.box, heat: this.prize.heat, luck: this.prize.luck } };
  }
}
