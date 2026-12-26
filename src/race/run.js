/**
 * One roguelike run (0.61.0, Jc): the items and weapons the player has, the boxes they have opened, what a case stops on, luck, and the rules
 * against long dry spells. Everything rolled comes from a saved seed, so a reload shows the same prize. Pure: no three.js, no DOM, no Math.random.
 */

import { makeRng } from '../core/rng.js';
import { TOP_LEVEL, WEAPON_IDS } from '../weapons/levels.js';
import { ITEMS, ITEM_BY_ID, RARITIES, applyItems, noMods } from './items.js';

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
/** Levels a weapon case gives by rarity. */
const LEVELS_FOR = [1, 1, 1, 2, 3];

/** @typedef {{ id: import('../weapons/arsenal.js').WeaponId, level: number }} Slot */
/** @typedef {{ type: 'item' | 'weapon', id: string, rarity: number }} Face */
/** `n` is the stack it makes, or the level the weapon will have; `slot` where a weapon goes, `out` the weapon that has to leave for it; `at` the card it stops on and `off` how far from that card's middle, in cards. @typedef {Face & { box: string, heat: number, luck: number, n: number, was: number, slot: number, out: Slot | null, faces: Face[], at: number, off: number }} Prize */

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

/** The bonuses of the runs before 0.61.0, and what they are now; the two that are gone become luck. @type {Record<string, string>} */
const OLD = { coldBottle: 'nitroTank', capacitor: 'battery', slickTires: 'rainTires' };

export class Run {
  /** @param {any} [saved] @param {number} [seed] */
  constructor(saved = null, seed = 1) {
    const from = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    this.seed = Number.isFinite(from.seed) ? Math.trunc(from.seed) : Math.trunc(Number.isFinite(seed) ? seed : 1);
    this.mods = noMods();
    /** @type {Record<string, number>} */
    this.stacks = {};
    this.luck = Number.isFinite(from.luck) && from.luck >= 0 ? from.luck : 0;
    for (const [was, n] of Object.entries(from.stacks && typeof from.stacks === 'object' ? from.stacks : {})) {
      const item = ITEM_BY_ID.get(OLD[was] ?? was);
      if (!int(n)) continue;
      if (item) this.stacks[item.id] = Math.min(item.max, /** @type {number} */ (n));
      else if (was === 'longBurn' || was === 'empCharge') this.luck += LUCK_STEP * /** @type {number} */ (n);
    }
    /** @type {(Slot | null)[]} */
    this.slots = Array.from({ length: SLOTS }, (_, i) => {
      const s = from.slots?.[i];
      return s && WEAPON_IDS.includes(s.id) && int(s.level) ? { id: s.id, level: Math.min(TOP_LEVEL, s.level) } : null;
    });
    /** Boxes that wait. @type {string[]} */
    this.queue = (Array.isArray(from.queue) ? from.queue : []).map((/** @type {any} */ b) => (typeof b === 'number' ? 'parts' : b)).filter((/** @type {any} */ b) => b in BOXES).slice(0, WAITING);
    /** Boxes opened with this seed, and since one of each rarity and one with a weapon. */
    this.opened = int(from.opened);
    this.dry = { works: int(from.dry?.works), prototype: int(from.dry?.prototype), blackline: int(from.dry?.blackline), weapon: int(from.dry?.weapon) };
    /** Whether PHOENIX CHASSIS has been used up. */
    this.rose = from.rose === true;
    /** What the case has stopped on, until it is taken or rejected. @type {Prize | null} */
    this.prize = null;
    this.count = 0;
    this.sync();
    if (BOXES[from.prize?.box]) this.prize = this.roll(from.prize.box, int(from.prize.heat, 1), Number.isFinite(from.prize.luck) ? from.prize.luck : this.luck);
  }

  /** Items owned, and `mods` from them. */
  sync() {
    this.count = Object.values(this.stacks).reduce((a, b) => a + b, 0);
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
    // The best ones are not the ones to lose.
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
    if (!this.prize) {
      this.luck += LUCK_STEP;
      // Or the next one would be rolled from the same number, and be as empty.
      this.opened++;
    }
    return this.prize;
  }

  /** @param {string} box @param {number} heat @param {number} [luck] as it was when the box was opened: a full queue adds to it while the prize waits @returns {Prize | null} */
  roll(box, heat, luck = this.luck) {
    const rng = makeRng(rollSeed(this.seed, this.opened));
    const faces = [];
    for (let i = 0; i < FACES; i++) faces.push(this.face(rng, box, heat, luck));
    let won = faces[0];
    if (!won) return null;
    if (this.mods.twice && faces[1] && faces[1].rarity > won.rarity) won = faces[1];
    // The other cards are honest: each is a roll like the one that counts.
    const at = rng.int(STOP, STOP + 4);
    const off = rng.next() * 0.76 - 0.38;
    const rest = faces.slice(2);
    const row = Array.from({ length: FACES }, (_, i) => (i === at ? won : rest[i % rest.length] ?? won));
    if (won.type === 'weapon') {
      const have = this.slots.findIndex((s) => s?.id === won.id);
      const levels = LEVELS_FOR[won.rarity];
      if (have >= 0) {
        const was = /** @type {Slot} */ (this.slots[have]).level;
        return { ...won, box, heat, luck, n: Math.min(TOP_LEVEL, was + levels), was, slot: have, out: null, faces: row, at, off };
      }
      let slot = this.slots.indexOf(null);
      let out = null;
      if (slot < 0) {
        slot = this.slots.reduce((low, s, i) => (/** @type {Slot} */ (s).level < /** @type {Slot} */ (this.slots[low]).level ? i : low), 0);
        out = this.slots[slot];
      }
      return { ...won, box, heat, luck, n: Math.max(levels, (out?.level ?? 1) - 1), was: 0, slot, out, faces: row, at, off };
    }
    const was = this.stacks[won.id] ?? 0;
    return { ...won, box, heat, luck, n: was + 1, was, slot: -1, out: null, faces: row, at, off };
  }

  /** One roll. @param {ReturnType<typeof makeRng>} rng @param {string} box @param {number} heat @param {number} luck @returns {Face | null} */
  face(rng, box, heat, luck) {
    const kind = BOXES[box];
    let floor = kind.floor;
    if (this.dry.blackline >= SURE.blackline - 1) floor = 4;
    else if (this.dry.prototype >= SURE.prototype - 1) floor = Math.max(floor, 3);
    else if (this.dry.works >= SURE.works - 1) floor = Math.max(floor, 2);
    const w = this.weights(heat, luck);
    let rarity = weighted(rng, RARITIES.map((_, i) => i).filter((i) => i >= floor), (i) => w[i]);
    const empty = this.slots.includes(null);
    const due = this.slots.every((s) => !s) || (empty && this.dry.weapon >= ARMED.items);
    if (box === 'weapon' || due || rng.next() < (empty ? ARMED.empty : ARMED.full)) {
      const own = this.slots.filter((s) => s !== null && s.level < TOP_LEVEL).map((s) => /** @type {Slot} */ (s).id);
      const fresh = WEAPON_IDS.filter((id) => !this.slots.some((s) => s?.id === id));
      const isNew = rng.next() < (empty ? NEW_WEAPON.empty : NEW_WEAPON.full);
      // Five weapons at their best: only a weapon case still asks whether one should go.
      const pool = !empty && !own.length && box !== 'weapon' ? [] : isNew ? (fresh.length ? fresh : own) : own.length ? own : fresh;
      if (pool.length) return { type: 'weapon', id: rng.pick(pool), rarity };
    }
    const open = ITEMS.filter((i) => (this.stacks[i.id] ?? 0) < i.max && heat >= (i.from ?? 0) && (!i.needs || this.slots.some((s) => s && i.needs?.includes(s.id))));
    if (!open.length) return null;
    // A rarity with nothing left gives the next one down that has something, or up.
    const step = [rarity, ...[...Array(5).keys()].filter((r) => r < rarity).reverse(), ...[...Array(5).keys()].filter((r) => r > rarity)];
    rarity = /** @type {number} */ (step.find((r) => open.some((i) => i.rarity === r)));
    const item = weighted(rng, open.filter((i) => i.rarity === rarity), (i) => (kind.tags?.includes(i.tag ?? '') ? 2 : 1));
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
    else this.stacks[p.id] = p.n;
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

  /** What the bank pays more for the items the player carries. */
  payout() {
    return 1 + Math.min(0.5, 0.02 * this.count);
  }

  /** A new run: no items, no weapons. What was opened since a good one is kept, and `mods` stays the same object. */
  reset() {
    this.stacks = {};
    this.slots = this.slots.map(() => null);
    this.luck = 0;
    this.queue = [];
    this.prize = null;
    this.rose = false;
    this.sync();
  }

  save() {
    const { seed, stacks, luck, slots, queue, opened, dry, rose } = this;
    return { v: 2, seed, stacks: { ...stacks }, luck, slots: slots.map((s) => s && { ...s }), queue: [...queue], opened, dry: { ...dry }, rose, prize: this.prize && { box: this.prize.box, heat: this.prize.heat, luck: this.prize.luck } };
  }
}
