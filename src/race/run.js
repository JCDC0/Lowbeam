/**
 * Pure roguelike run bonuses, rarity rolling, dry-spell pity and save state.
 * No three.js, no DOM, no Math.random.
 */

import { makeRng } from '../core/rng.js';

/** Maximum drafts held in the waiting queue at once. */
const MAX_WAITING = 2;
/** Yen granted when skipping an open draft offer. */
export const SKIP_YEN = 5000;
/** Luck added when skipping, overflowing the queue, or finding no bonuses left. */
const LUCK_STEP = 0.1;
/** Upper cap for effective luck G during rarity weighting. */
const MAX_G = 2.5;
/** Effective luck added per heat level above 1. */
const HEAT_G = 0.06;
/** Offer size before falling back when fewer bonuses remain. */
const OFFER_SIZE = 3;

/**
 * Rarity tiers in ascending order, with base weights and luck slopes.
 * @typedef {{ id: string, name: string, jp: string, color: string, weight: number, slope: number }} Rarity
 */

/** @type {Rarity[]} */
export const RARITIES = [
  { id: 'street', name: 'STREET', jp: '一般', color: '#c8d0dc', weight: 54, slope: 0 },
  { id: 'tuned', name: 'TUNED', jp: '調整', color: '#44d97b', weight: 26, slope: 0.35 },
  { id: 'works', name: 'WORKS', jp: 'ワークス', color: '#38b6ff', weight: 12.5, slope: 0.75 },
  { id: 'prototype', name: 'PROTOTYPE', jp: '試作', color: '#c85cff', weight: 5.5, slope: 1.25 },
  { id: 'blackline', name: 'BLACKLINE', jp: '黒線', color: '#ffb43c', weight: 2, slope: 1.8 },
];

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   rarity: number,
 *   max: number,
 *   from?: number,
 *   text: (n: number) => string,
 * }} BonusDef
 */

/**
 * @typedef {{
 *   n2oHeat: number,
 *   charge: number,
 *   bounty: number,
 *   turboTime: number,
 *   slip: number,
 *   hide: number,
 *   heal: number,
 *   mend: number,
 *   empBack: number,
 *   empDamage: number,
 *   deflect: number,
 *   bars: number,
 *   overflow: boolean,
 *   burner: boolean,
 *   phoenix: boolean,
 * }} RunMods
 */

/** @typedef {{ id: string, rarity: number, n: number }} OfferCard */
/** @typedef {{ cards: OfferCard[], min: number }} DraftOffer */
/** @typedef {{ works: number, prototype: number, blackline: number }} DryCounters */

/** @param {number} n */
const empBackFor = (n) => (n > 0 ? 0.25 + 0.25 * n : 0);

/** All run bonuses in rarity order. @type {BonusDef[]} */
export const BONUSES = [
  {
    id: 'coldBottle',
    name: 'COLD BOTTLE',
    rarity: 0,
    max: 3,
    text: (n) => `-${Math.round(10 * n)}% nitrous used and engine heat`,
  },
  {
    id: 'capacitor',
    name: 'QUICK CAPACITOR',
    rarity: 0,
    max: 4,
    text: (n) => `+${Math.round(15 * n)}% skill charge earned`,
  },
  {
    id: 'streetCut',
    name: 'STREET CUT',
    rarity: 0,
    max: 4,
    text: (n) => `+${Math.round(15 * n)}% pursuit bounty`,
  },
  {
    id: 'longBurn',
    name: 'LONG BURN',
    rarity: 1,
    max: 3,
    text: (n) => `+${(0.6 * n).toFixed(1)}s turbo duration`,
  },
  {
    id: 'slickTires',
    name: 'SLICK TIRES',
    rarity: 1,
    max: 3,
    text: (n) => `-${Math.round((1 - 1 / (1 + 0.45 * n)) * 100)}% wet and oil grip loss`,
  },
  {
    id: 'darkBay',
    name: 'DARK BAY',
    rarity: 1,
    max: 2,
    text: (n) => `+${Math.round(35 * n)}% hiding cooldown speed`,
  },
  {
    id: 'scavenger',
    name: 'WRECK SCAVENGER',
    rarity: 2,
    max: 3,
    text: (n) => {
      const m = Math.min(2, n);
      return `Takedown: +${Math.round(12 * n)}% hull, ${m} ${m === 1 ? 'tire' : 'tires'}, less bust`;
    },
  },
  {
    id: 'empCharge',
    name: 'EMP OVERCHARGE',
    rarity: 2,
    max: 2,
    text: (n) => `EMP hit: +${empBackFor(n)} bar, +${25 * n} dmg`,
  },
  {
    id: 'deflector',
    name: 'SPIKE DEFLECTOR',
    rarity: 2,
    max: 1,
    from: 3,
    text: () => 'Spike strips do nothing',
  },
  {
    id: 'kinetic',
    name: 'KINETIC CAPACITOR',
    rarity: 3,
    max: 2,
    text: (n) => `+${n} max ${n === 1 ? 'bar' : 'bars'}; full N2O fills charge`,
  },
  {
    id: 'afterburner',
    name: 'AFTERBURNER',
    rarity: 3,
    max: 1,
    text: () => 'Turbo burns free nitrous, twice as strong',
  },
  {
    id: 'phoenix',
    name: 'PHOENIX CHASSIS',
    rarity: 4,
    max: 1,
    text: () => 'Once a run: a wreck or a bust drives on',
  },
];

const BONUS_BY_ID = new Map(BONUSES.map((b) => [b.id, b]));

/**
 * Neutral modifier object matching unmodified game behavior.
 * @returns {RunMods}
 */
export function noMods() {
  return {
    n2oHeat: 1,
    charge: 1,
    bounty: 1,
    turboTime: 0,
    slip: 1,
    hide: 1,
    heal: 0,
    mend: 0,
    empBack: 0,
    empDamage: 0,
    deflect: 0,
    bars: 0,
    overflow: false,
    burner: false,
    phoenix: false,
  };
}

/**
 * Recomputes `mods` in place from owned bonus `stacks`.
 * @param {RunMods} mods
 * @param {Record<string, number>} stacks
 */
function applyMods(mods, stacks) {
  Object.assign(mods, noMods());
  const cold = stacks.coldBottle || 0;
  const cap = stacks.capacitor || 0;
  const cut = stacks.streetCut || 0;
  const burn = stacks.longBurn || 0;
  const slick = stacks.slickTires || 0;
  const bay = stacks.darkBay || 0;
  const scav = stacks.scavenger || 0;
  const emp = stacks.empCharge || 0;
  const def = stacks.deflector || 0;
  const kin = stacks.kinetic || 0;
  const aft = stacks.afterburner || 0;
  const phx = stacks.phoenix || 0;

  if (cold > 0) mods.n2oHeat = 1 - 0.1 * cold;
  if (cap > 0) mods.charge = 1 + 0.15 * cap;
  if (cut > 0) mods.bounty = 1 + 0.15 * cut;
  if (burn > 0) mods.turboTime = 0.6 * burn;
  if (slick > 0) mods.slip = 1 / (1 + 0.45 * slick);
  if (bay > 0) mods.hide = 1 + 0.35 * bay;
  if (scav > 0) {
    mods.heal = 0.12 * scav;
    mods.mend = Math.min(2, scav);
  }
  if (emp > 0) {
    mods.empBack = 0.25 + 0.25 * emp;
    mods.empDamage = 25 * emp;
  }
  if (def > 0) mods.deflect = def;
  if (kin > 0) {
    mods.bars = kin;
    mods.overflow = true;
  }
  if (aft > 0) mods.burner = true;
  if (phx > 0) mods.phoenix = true;
}

/**
 * Deterministic 32-bit seed derived from run seed, draft number and reroll count.
 * @param {number} seed @param {number} draft @param {number} reroll
 */
function rollSeed(seed, draft, reroll) {
  let h = (seed | 0) ^ Math.imul(draft | 0, 0x9e3779b1) ^ Math.imul(reroll | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** @param {unknown} v @param {number} fallback */
function cleanNonNegInt(v, fallback) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : fallback;
}

/** @param {unknown} v */
function cleanMinRarity(v) {
  if (typeof v !== 'number' || !Number.isInteger(v)) return null;
  if (v < 0 || v >= RARITIES.length) return null;
  return v;
}

/** Spike strips lie on the road from heat 4 on: a bonus with `from` is only offered from that heat. @param {Record<string, number>} stacks @param {Set<string>} used @param {number} heat */
function buildPool(stacks, used, heat) {
  /** @type {BonusDef[][]} */
  const byRarity = RARITIES.map(() => []);
  for (const b of BONUSES) {
    if (used.has(b.id) || heat < (b.from ?? 0)) continue;
    if ((stacks[b.id] || 0) >= b.max) continue;
    byRarity[b.rarity].push(b);
  }
  return byRarity;
}

/** @param {number} want @param {BonusDef[][]} byRarity */
function resolveRarity(want, byRarity) {
  if (byRarity[want]?.length > 0) return want;
  for (let r = want - 1; r >= 0; r--) {
    if (byRarity[r].length > 0) return r;
  }
  for (let r = want + 1; r < RARITIES.length; r++) {
    if (byRarity[r].length > 0) return r;
  }
  return -1;
}

/** @param {ReturnType<typeof makeRng>} rng @param {number[]} weights @param {number[]} indices */
function pickWeightedIndex(rng, weights, indices) {
  let sum = 0;
  for (const i of indices) sum += weights[i];
  if (sum <= 0) return indices[0];
  let r = rng.next() * sum;
  for (const i of indices) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return indices[indices.length - 1];
}

const ALL_RARITY_INDICES = RARITIES.map((_, i) => i);

/**
 * Tracks one player run's bonuses, draft queue, open offer, luck and cross-run dry spells.
 */
export class Run {
  /**
   * @param {any} [saved]
   * @param {number} [seed]
   */
  constructor(saved = null, seed = 1) {
    const safeSaved = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
    const baseSeed = typeof seed === 'number' && Number.isFinite(seed) ? Math.trunc(seed) : 1;
    /** @type {number} */
    this.seed = typeof safeSaved?.seed === 'number' && Number.isFinite(safeSaved.seed) ? Math.trunc(safeSaved.seed) : baseSeed;
    /** @type {RunMods} */
    this.mods = noMods();
    /** @type {Record<string, number>} */
    this.stacks = {};
    if (safeSaved?.stacks && typeof safeSaved.stacks === 'object' && !Array.isArray(safeSaved.stacks)) {
      for (const id of Object.keys(safeSaved.stacks)) {
        const bonus = BONUS_BY_ID.get(id);
        const val = safeSaved.stacks[id];
        if (!bonus || typeof val !== 'number' || !Number.isInteger(val) || val < 1) continue;
        // A maximum may have come down since the run was saved.
        this.stacks[id] = Math.min(val, bonus.max);
      }
    }
    /** @type {number} */
    this.count = 0;
    this._syncStacks();
    /** @type {number} */
    this.luck = typeof safeSaved?.luck === 'number' && Number.isFinite(safeSaved.luck) && safeSaved.luck >= 0 ? safeSaved.luck : 0;
    /** @type {number} */
    this.rerolls = cleanNonNegInt(safeSaved?.rerolls, 1);
    /** @type {number[]} */
    this.queue = [];
    if (Array.isArray(safeSaved?.queue)) {
      for (const item of safeSaved.queue) {
        if (this.queue.length >= MAX_WAITING) break;
        const min = cleanMinRarity(item);
        if (min !== null) this.queue.push(min);
      }
    }
    /** @type {number} */
    this.draft = cleanNonNegInt(safeSaved?.draft, 0);
    /** @type {number} */
    this.rerollCount = cleanNonNegInt(safeSaved?.rerollCount, 0);
    const savedDry = safeSaved?.dry && typeof safeSaved.dry === 'object' && !Array.isArray(safeSaved.dry) ? safeSaved.dry : null;
    /** @type {DryCounters} */
    this.dry = {
      works: cleanNonNegInt(savedDry?.works, 0),
      prototype: cleanNonNegInt(savedDry?.prototype, 0),
      blackline: cleanNonNegInt(savedDry?.blackline, 0),
    };
    /** The highest heat of this run, the police cars taken down in it, and whether PHOENIX CHASSIS has been used up. */
    this.top = Math.max(1, cleanNonNegInt(safeSaved?.top, 1));
    this.kills = cleanNonNegInt(safeSaved?.kills, 0);
    this.rose = safeSaved?.rose === true;
    /** @type {DraftOffer | null} */
    this.offer = null;
    if (safeSaved?.offer && typeof safeSaved.offer === 'object' && Array.isArray(safeSaved.offer.cards)) {
      const min = cleanMinRarity(safeSaved.offer.min) ?? 0;
      /** @type {OfferCard[]} */
      const cards = [];
      const seen = new Set();
      for (const raw of safeSaved.offer.cards) {
        if (cards.length >= OFFER_SIZE) break;
        if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') continue;
        const bonus = BONUS_BY_ID.get(raw.id);
        if (!bonus || seen.has(bonus.id)) continue;
        const cur = this.stacks[bonus.id] || 0;
        if (cur >= bonus.max) continue;
        if (raw.rarity !== undefined && raw.rarity !== bonus.rarity) continue;
        if (raw.n !== undefined && (!Number.isInteger(raw.n) || raw.n !== cur + 1 || raw.n > bonus.max)) continue;
        seen.add(bonus.id);
        cards.push({ id: bonus.id, rarity: bonus.rarity, n: cur + 1 });
      }
      if (cards.length > 0) this.offer = { cards, min };
    }
  }

  /** Number of queued drafts waiting to be opened. */
  get waiting() {
    return this.queue.length;
  }

  /** Recomputes `count` and updates `mods` in place. */
  _syncStacks() {
    let total = 0;
    for (const id of Object.keys(this.stacks)) total += this.stacks[id];
    this.count = total;
    applyMods(this.mods, this.stacks);
  }

  /**
   * Unboosted rarity shares for one rolled card at the given heat.
   * @param {number} [heat]
   * @returns {number[]}
   */
  odds(heat = 1) {
    const h = Number.isFinite(heat) ? heat : 1;
    const g = Math.min(MAX_G, this.luck + HEAT_G * Math.max(0, h - 1));
    const weights = RARITIES.map((r) => r.weight * (1 + r.slope * g));
    const sum = weights.reduce((a, b) => a + b, 0);
    return weights.map((w) => w / sum);
  }

  /**
   * Queues a draft with an optional minimum guaranteed rarity.
   * When 2 drafts are already waiting, adds 0.1 luck and returns false.
   * @param {number} [min]
   * @returns {boolean}
   */
  earn(min = 0) {
    const clampedMin = cleanMinRarity(min) ?? Math.max(0, Math.min(RARITIES.length - 1, Number.isFinite(min) ? Math.floor(min) : 0));
    if (this.queue.length >= MAX_WAITING) {
      this.luck += LUCK_STEP;
      // What it guaranteed is not lost with it.
      const last = this.queue.length - 1;
      this.queue[last] = Math.max(this.queue[last], clampedMin);
      return false;
    }
    this.queue.push(clampedMin);
    return true;
  }

  /**
   * Opens the oldest waiting draft or returns the already open offer.
   * Returns null if nothing is waiting, or if no bonuses remain (granting 0.1 luck and clearing waiting drafts).
   * @param {number} [heat]
   * @returns {DraftOffer | null}
   */
  open(heat = 1) {
    if (this.offer) return this.offer;
    if (this.queue.length === 0) return null;
    const min = this.queue.shift();
    if (buildPool(this.stacks, new Set(), heat).every((list) => list.length === 0)) {
      this.queue.length = 0;
      this.luck += LUCK_STEP;
      return null;
    }
    this.draft++;
    this.rerollCount = 0;
    const cards = this._rollOffer(min, this.rerollCount, heat);
    if (cards.length === 0) {
      this.queue.length = 0;
      this.luck += LUCK_STEP;
      return null;
    }
    this.offer = { cards, min };
    return this.offer;
  }

  /**
   * Rolls an offer deterministically from `(seed, draft, rerollCount)` and active dry-spell counters.
   * @param {number} min @param {number} rerollCount @param {number} heat
   * @returns {OfferCard[]}
   */
  _rollOffer(min, rerollCount, heat) {
    const rng = makeRng(rollSeed(this.seed, this.draft, rerollCount));
    const h = Number.isFinite(heat) ? heat : 1;
    const g = Math.min(MAX_G, this.luck + HEAT_G * Math.max(0, h - 1));
    const weights = RARITIES.map((r) => r.weight * (1 + r.slope * g));
    // Soft pity begins on the 13th draft without a BLACKLINE (12 prior misses).
    if (this.dry.blackline >= 12) weights[4] += 1.5 * (this.dry.blackline - 11);

    /** @type {Set<string>} */
    const used = new Set();
    const byRarity = buildPool(this.stacks, used, h);
    /** @type {OfferCard[]} */
    const cards = [];
    for (let i = 0; i < OFFER_SIZE; i++) {
      const rolled = pickWeightedIndex(rng, weights, ALL_RARITY_INDICES);
      const resolved = resolveRarity(rolled, byRarity);
      if (resolved < 0) break;
      const list = byRarity[resolved];
      const idx = rng.int(0, list.length - 1);
      const bonus = list.splice(idx, 1)[0];
      used.add(bonus.id);
      cards.push({ id: bonus.id, rarity: bonus.rarity, n: (this.stacks[bonus.id] || 0) + 1 });
    }

    let need = min;
    if (this.dry.blackline >= 19) need = Math.max(need, 4);
    else if (this.dry.prototype >= 9) need = Math.max(need, 3);
    else if (this.dry.works >= 4) need = Math.max(need, 2);

    if (need > 0 && cards.length > 0 && !cards.some((c) => c.rarity >= need)) {
      const slot = rng.int(0, cards.length - 1);
      const usedOther = new Set(cards.map((c) => c.id));
      usedOther.delete(cards[slot].id);
      const poolOther = buildPool(this.stacks, usedOther, h);
      const eligible = [];
      for (let r = need; r < RARITIES.length; r++) {
        if (poolOther[r].length > 0) eligible.push(r);
      }
      let chosenRarity = -1;
      if (eligible.length > 0) {
        chosenRarity = pickWeightedIndex(rng, weights, eligible);
      } else {
        const fallback = resolveRarity(need, poolOther);
        const curMax = cards.reduce((m, c) => Math.max(m, c.rarity), -1);
        if (fallback >= 0 && fallback > curMax) chosenRarity = fallback;
      }
      if (chosenRarity >= 0) {
        const bonus = rng.pick(poolOther[chosenRarity]);
        cards[slot] = { id: bonus.id, rarity: bonus.rarity, n: (this.stacks[bonus.id] || 0) + 1 };
      }
    }

    return cards;
  }

  /**
   * Updates dry-spell counters once when the draft closes, based on what was offered.
   * @param {OfferCard[]} cards
   */
  _recordDry(cards) {
    let best = -1;
    for (const c of cards) {
      if (c.rarity > best) best = c.rarity;
    }
    this.dry.works = best >= 2 ? 0 : this.dry.works + 1;
    this.dry.prototype = best >= 3 ? 0 : this.dry.prototype + 1;
    this.dry.blackline = best >= 4 ? 0 : this.dry.blackline + 1;
  }

  /**
   * Picks card `i` from the open offer, adds its stack, updates `mods` in place and closes the offer.
   * @param {number} i
   * @returns {BonusDef | null}
   */
  pick(i) {
    if (!this.offer || !Number.isInteger(i) || i < 0 || i >= this.offer.cards.length) return null;
    const card = this.offer.cards[i];
    const bonus = BONUS_BY_ID.get(card.id) ?? null;
    this._recordDry(this.offer.cards);
    this.offer = null;
    if (!bonus) return null;
    this.stacks[bonus.id] = Math.min(bonus.max, (this.stacks[bonus.id] || 0) + 1);
    this._syncStacks();
    return bonus;
  }

  /**
   * Closes the open offer, adds 0.1 luck and returns 5000 yen.
   * @returns {number}
   */
  skip() {
    if (!this.offer) return 0;
    this._recordDry(this.offer.cards);
    this.offer = null;
    this.luck += LUCK_STEP;
    return SKIP_YEN;
  }

  /**
   * Replaces the open offer with a new roll using one reroll, without double-counting dry spells.
   * @param {number} [heat]
   * @returns {DraftOffer | null}
   */
  reroll(heat = 1) {
    if (!this.offer || this.rerolls <= 0) return null;
    this.rerolls--;
    this.rerollCount++;
    const min = this.offer.min;
    const cards = this._rollOffer(min, this.rerollCount, heat);
    if (cards.length === 0) {
      this.offer = null;
      return null;
    }
    this.offer = { cards, min };
    return this.offer;
  }

  /** Hideout bank multiplier from total stacks owned. */
  payout() {
    return 1 + Math.min(0.5, 0.05 * this.count);
  }

  /** Starts a new run while keeping dry-spell counters and `mods` identity. */
  reset() {
    this.stacks = {};
    this.count = 0;
    applyMods(this.mods, this.stacks);
    this.luck = 0;
    this.rerolls = 1;
    this.queue = [];
    this.offer = null;
    this.rerollCount = 0;
    this.top = 1;
    this.kills = 0;
    this.rose = false;
  }

  /** Plain serializable snapshot including any open offer. */
  save() {
    return {
      seed: this.seed,
      stacks: { ...this.stacks },
      luck: this.luck,
      rerolls: this.rerolls,
      queue: [...this.queue],
      draft: this.draft,
      rerollCount: this.rerollCount,
      dry: { ...this.dry },
      top: this.top,
      kills: this.kills,
      rose: this.rose,
      offer: this.offer
        ? {
            min: this.offer.min,
            cards: this.offer.cards.map((c) => ({ id: c.id, rarity: c.rarity, n: c.n })),
          }
        : null,
    };
  }
}
