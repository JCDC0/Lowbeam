/**
 * Pure rules for the loadout screen and the hideout's shop (P36 B3):
 * prices, selling, daily deterministic stock per hideout, buying with full slots,
 * weapon stat previews with current run mods, part glow assignment, and the camera glide.
 * Pure: no three.js, no DOM, no Math.random.
 */

import { clamp, lerp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { WEAPONS } from '../weapons/arsenal.js';
import { TOP_LEVEL, WEAPON_IDS, WEAPON_INFO, levelOf } from '../weapons/levels.js';
import { ITEMS, ITEM_BY_ID, POWER, RARITIES } from './items.js';
import { SLOTS } from './run.js';

/** Buy prices (yen) indexed by rarity (0..4) or weapon level minus one. */
export const PRICES = Object.freeze([12000, 25000, 55000, 120000, 260000]);
/** Fraction of value returned when selling a weapon or powerup. */
export const SELL_SHARE = 0.25;
/** Number of items offered for sale in each hideout on a given day. */
export const SHOP_COUNT = 4;
/** Highest rarity a hideout shop can offer (3 = PROTOTYPE, never BLACKLINE). */
export const SHOP_MAX_RARITY = 3;
/** Seconds the camera takes to glide to and from the loadout front-quarter pose. */
export const LOADOUT_GLIDE = 0.7;
/** Target camera distance (m), height above ground (m), quarter angle (rad), FOV (deg), and car screen position (fraction of width from left). */
export const LOADOUT_CAM = Object.freeze({
  dist: 5.5,
  height: 1.15,
  lookY: 0.72,
  angle: (28 * Math.PI) / 180,
  fov: 52,
  carX: 1 / 3,
});
/** Levels added when buying an already owned weapon, matching `run.js`. */
const LEVELS_FOR = [1, 1, 2, 2, 3];
/** Shop offer rarity weights for STREET..PROTOTYPE (capped at SHOP_MAX_RARITY). */
const SHOP_WEIGHTS = RARITIES.slice(0, SHOP_MAX_RARITY + 1).map((r) => r.weight);

/** @typedef {'nose' | 'pipe' | 'doors'} GlowPart */
/** @typedef {{ type: 'weapon' | 'item', id: string, rarity: number, price: number, level: number, power: number }} ShopOffer */
/** @typedef {{ mode: 'empty' | 'upgrade' | 'replace' | 'max', slot: number, from: number, to: number }} WeaponBuyPlan */
/** @typedef {{ pos: [number, number, number], target: [number, number, number], fov: number }} CamPose */
/** @typedef {{ pos: [number, number, number], quat: [number, number, number, number], fov: number }} FlightPose */

/**
 * Buy price for a rarity index 0..4.
 * @param {number} rarity
 */
export function priceForRarity(rarity) {
  const r = Math.min(PRICES.length - 1, Math.max(0, Math.trunc(Number.isFinite(rarity) ? rarity : 0)));
  return PRICES[r];
}

/**
 * Buy price for a weapon of level 1..5.
 * @param {number} level
 */
export function priceForWeaponLevel(level) {
  const l = Math.min(TOP_LEVEL, Math.max(1, Math.trunc(Number.isFinite(level) ? level : 1)));
  return PRICES[l - 1];
}

/**
 * Rarity whose power threshold is next below (or equal to) `power`, or -1 when `power <= 0`.
 * @param {number} power
 */
export function rarityForPower(power) {
  if (!Number.isFinite(power) || power <= 0) return -1;
  let at = 0;
  for (let i = 0; i < POWER.length; i++) {
    if (power >= POWER[i]) at = i;
  }
  return at;
}

/**
 * Yen returned when selling a weapon of `level`.
 * @param {number} level
 */
export function weaponSellPrice(level) {
  if (!Number.isFinite(level) || level < 1) return 0;
  return Math.round(priceForWeaponLevel(level) * SELL_SHARE);
}

/**
 * Yen returned when selling a powerup with total owned `power`. It rises evenly between the rarities: by steps, a cheap one bought at the
 * right moment lifted the price by more than it cost.
 * @param {number} power
 */
export function itemSellPrice(power) {
  const r = rarityForPower(power);
  if (r < 0) return 0;
  const next = Math.min(r + 1, POWER.length - 1);
  const over = next > r ? clamp((power - POWER[r]) / (POWER[next] - POWER[r]), 0, 1) : 0;
  return Math.round(lerp(PRICES[r], PRICES[next], over) * SELL_SHARE);
}

/**
 * What an offer costs this player: a weapon they have already costs the levels it gains, or buying one cheaply and selling it made money.
 * @param {import('./run.js').Run} run @param {ShopOffer} offer
 */
export function offerPrice(run, offer) {
  if (offer.type !== 'weapon') return offer.price;
  const { mode, from, to } = weaponBuyPlan(run, offer);
  return mode === 'upgrade' ? Math.max(offer.price, PRICES[to - 1] - PRICES[from - 1]) : offer.price;
}

/**
 * Maps a weapon or powerup to the area on the car that glows when its card is focused.
 * @param {'weapon' | 'item' | 'empty'} type
 * @param {string} id
 * @returns {GlowPart | null}
 */
export function glowPartOf(type, id) {
  if (type === 'empty' || !id) return null;
  if (type === 'weapon') return 'nose';
  const def = ITEM_BY_ID.get(id);
  if (!def) return null;
  if (def.tag === 'weapon' || id === 'magnet') return 'nose';
  if (def.tag === 'speed') return 'pipe';
  return 'doors';
}

/**
 * Computes a weapon's live numbers with the player's current `mods` and `heat`,
 * mirroring `Arsenal.num` without needing a live Arsenal instance.
 * @param {import('../weapons/levels.js').WeaponId} id
 * @param {number} level
 * @param {import('./items.js').RunMods | null | undefined} mods
 * @param {number} [heat]
 */
export function weaponNumbers(id, level, mods, heat = 0) {
  /** @type {any} */
  const w = { ...WEAPONS[id], ...levelOf(id, level) };
  const { range = 1, time = 1, damage = 1, enemy = 0 } = mods ?? {};
  for (const k of ['range', 'heliRange', 'radius', 'splashRadius', 'triggerRadius', 'jump']) {
    if (w[k]) w[k] = Number((w[k] * range).toFixed(1));
  }
  if (w.radius) w.radius = Math.min(WEAPONS.radio.widest, w.radius);
  for (const k of ['stallTime', 'heliBlindTime', 'duration']) {
    if (w[k]) w[k] = Number((w[k] * time).toFixed(1));
  }
  for (const k of ['damage', 'damageNear', 'damageFar', 'splashDamage', 'perHeat', 'perWreck']) {
    if (w[k]) w[k] = Math.round(w[k] * damage * (1 + enemy * heat));
  }
  return w;
}

/**
 * Display line describing a weapon at `level` with the current run mods applied.
 * @param {import('../weapons/levels.js').WeaponId} id
 * @param {number} level
 * @param {import('./items.js').RunMods | null | undefined} mods
 * @param {number} [heat]
 */
export function weaponLiveText(id, level, mods, heat = 0) {
  return WEAPON_INFO[id].text(weaponNumbers(id, level, mods, heat));
}

/** Deterministic 32-bit FNV-1a hash of hideout key and day. @param {string} key @param {number} day */
function shopSeed(key, day) {
  let h = 2166136261 >>> 0;
  const s = `${String(key || 'hideout')}#${Math.trunc(Number.isFinite(day) ? day : 0)}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/** @param {ReturnType<typeof makeRng>} rng */
function pickShopRarity(rng) {
  const total = SHOP_WEIGHTS.reduce((a, b) => a + b, 0);
  let r = rng.next() * total;
  for (let i = 0; i < SHOP_WEIGHTS.length; i++) {
    r -= SHOP_WEIGHTS[i];
    if (r < 0) return i;
  }
  return SHOP_WEIGHTS.length - 1;
}

/**
 * Deterministic daily stock for one hideout: four offers, capped at PROTOTYPE (rarity 3),
 * never two of the same id, and at least one weapon.
 * @param {string} hideoutKey
 * @param {number} day
 * @returns {ShopOffer[]}
 */
export function shopStock(hideoutKey, day) {
  const rng = makeRng(shopSeed(hideoutKey, day));
  /** @type {Set<string>} */
  const used = new Set();
  /** @type {ShopOffer[]} */
  const offers = [];
  const wants = [true, rng.chance(0.35), rng.chance(0.35), rng.chance(0.35)];
  for (const wantWeapon of wants) {
    const rarity = Math.min(SHOP_MAX_RARITY, pickShopRarity(rng));
    if (wantWeapon) {
      const pool = WEAPON_IDS.filter((id) => !used.has(id));
      const id = rng.pick(pool);
      used.add(id);
      offers.push({ type: 'weapon', id, rarity, price: PRICES[rarity], level: rarity + 1, power: 0 });
    } else {
      // The day's goods are the same for every run, so OIL BURNER, which wants an engine that had oil poison, is never among them.
      let pool = ITEMS.filter((i) => !i.oily && rarity >= (i.least ?? 0) && !used.has(i.id));
      if (!pool.length) pool = ITEMS.filter((i) => !i.oily && !used.has(i.id));
      const item = rng.pick(pool);
      used.add(item.id);
      offers.push({ type: 'item', id: item.id, rarity, price: PRICES[rarity], level: 0, power: POWER[rarity] });
    }
  }
  for (let i = offers.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = offers[i];
    offers[i] = offers[j];
    offers[j] = tmp;
  }
  return offers;
}

/**
 * True when shop slot `index` at `hideoutKey` has already been purchased on `run.day`.
 * @param {import('./run.js').Run} run
 * @param {string} hideoutKey
 * @param {number} index
 */
export function isOfferBought(run, hideoutKey, index) {
  if (!run.shop || run.shopDay !== run.day) return false;
  const list = run.shop[hideoutKey];
  return Array.isArray(list) && list.includes(index);
}

/** Records shop slot `index` as purchased at `hideoutKey` for `run.day`. @param {import('./run.js').Run} run @param {string} hideoutKey @param {number} index */
function markOfferBought(run, hideoutKey, index) {
  if (!run.shop || run.shopDay !== run.day) {
    run.shop = {};
    run.shopDay = run.day;
  }
  const list = (run.shop[hideoutKey] ??= []);
  if (!list.includes(index)) list.push(index);
}

/**
 * Describes what buying `offer` will do to `run.slots` before payment.
 * @param {import('./run.js').Run} run
 * @param {ShopOffer} offer
 * @returns {WeaponBuyPlan}
 */
export function weaponBuyPlan(run, offer) {
  const have = run.slots.findIndex((s) => s?.id === offer.id);
  if (have >= 0) {
    const cur = /** @type {import('./run.js').Slot} */ (run.slots[have]).level;
    if (cur >= TOP_LEVEL) return { mode: 'max', slot: have, from: TOP_LEVEL, to: TOP_LEVEL };
    const to = Math.min(TOP_LEVEL, Math.max(offer.level, cur + LEVELS_FOR[offer.rarity]));
    return { mode: 'upgrade', slot: have, from: cur, to };
  }
  const empty = run.slots.indexOf(null);
  if (empty >= 0) return { mode: 'empty', slot: empty, from: 0, to: offer.level };
  return { mode: 'replace', slot: -1, from: 0, to: offer.level };
}

/**
 * Sells the weapon in `slotIndex`, clearing it and paying a quarter of its level's price.
 * Refuses empty or out-of-range slots so nothing can be sold twice.
 * @param {import('./run.js').Run} run
 * @param {number} slotIndex
 * @param {number} money
 */
export function sellWeapon(run, slotIndex, money) {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= SLOTS) {
    return { ok: false, reason: 'invalid', money, price: 0, removed: null };
  }
  const slot = run.slots[slotIndex];
  if (!slot) {
    return { ok: false, reason: 'empty', money, price: 0, removed: null };
  }
  const price = weaponSellPrice(slot.level);
  run.slots[slotIndex] = null;
  return { ok: true, reason: '', money: money + price, price, removed: slot };
}

/**
 * Sells a powerup along with all of its accumulated power.
 * Refuses unowned ids so nothing can be sold twice.
 * @param {import('./run.js').Run} run
 * @param {string} itemId
 * @param {number} money
 */
export function sellItem(run, itemId, money) {
  const power = run.stacks[itemId] ?? 0;
  if (!(power > 0) || !ITEM_BY_ID.has(itemId)) {
    return { ok: false, reason: 'missing', money, price: 0, power: 0 };
  }
  const price = itemSellPrice(power);
  delete run.stacks[itemId];
  delete run.found[itemId];
  if (itemId === 'phoenix') run.rose = false;
  run.sync();
  return { ok: true, reason: '', money: money + price, price, power };
}

/**
 * Buys shop slot `index` from `offers` at `hideoutKey`.
 * When `offer` is a new weapon and all five slots are full, `replaceSlot` (0..4) must be supplied;
 * otherwise returns `{ ok: false, reason: 'chooseSlot', plan }` without spending money.
 * @param {import('./run.js').Run} run
 * @param {string} hideoutKey
 * @param {ShopOffer[]} offers
 * @param {number} index
 * @param {number} money
 * @param {number} [replaceSlot]
 */
export function buyOffer(run, hideoutKey, offers, index, money, replaceSlot = -1) {
  if (!Number.isInteger(index) || index < 0 || index >= offers.length) {
    return { ok: false, reason: 'invalid', money, price: 0, offer: null, plan: null, replaced: null };
  }
  if (isOfferBought(run, hideoutKey, index)) {
    return { ok: false, reason: 'sold', money, price: 0, offer: offers[index], plan: null, replaced: null };
  }
  const offer = offers[index];
  const price = offerPrice(run, offer);
  /** @type {WeaponBuyPlan | null} */
  let plan = null;
  if (offer.type === 'weapon') {
    plan = weaponBuyPlan(run, offer);
    if (plan.mode === 'max') {
      return { ok: false, reason: 'max', money, price, offer, plan, replaced: null };
    }
  }
  if (money < price) {
    return { ok: false, reason: 'funds', money, price, offer, plan, replaced: null };
  }
  /** @type {import('./run.js').Slot | null} */
  let replaced = null;
  if (offer.type === 'weapon' && plan) {
    if (plan.mode === 'replace') {
      if (!Number.isInteger(replaceSlot) || replaceSlot < 0 || replaceSlot >= SLOTS) {
        return { ok: false, reason: 'chooseSlot', money, price, offer, plan, replaced: null };
      }
      replaced = run.slots[replaceSlot];
      run.slots[replaceSlot] = { id: /** @type {import('../weapons/levels.js').WeaponId} */ (offer.id), level: offer.level };
    } else {
      run.slots[plan.slot] = { id: /** @type {import('../weapons/levels.js').WeaponId} */ (offer.id), level: plan.to };
    }
  } else {
    run.stacks[offer.id] = (run.stacks[offer.id] ?? 0) + offer.power;
    run.found[offer.id] = (run.found[offer.id] ?? 0) + 1;
    if (offer.id === 'phoenix') run.rose = false;
    run.sync();
  }
  markOfferBought(run, hideoutKey, index);
  return { ok: true, reason: '', money: money - price, price, offer, plan, replaced };
}

/**
 * Smooth S-curve easing for the 0.7 s camera glide.
 * @param {number} u normalized progress in [0, 1]
 */
export function glideEase(u) {
  const t = clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes the loadout camera position and look-at target for a car so it sits low,
 * 5.5 m off the front quarter, framed in the left third of the viewport.
 * `side` -1 places the camera on the car's front-right quarter, +1 on front-left.
 * @param {{ x: number, y: number, z: number, yaw: number }} car
 * @param {number} aspect viewport width / height
 * @param {number} [side]
 * @param {number} [dist]
 * @returns {CamPose}
 */
export function loadoutCameraPose(car, aspect, side = -1, dist = LOADOUT_CAM.dist) {
  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  const lx = Math.cos(car.yaw);
  const lz = -Math.sin(car.yaw);
  const ca = Math.cos(LOADOUT_CAM.angle);
  const sa = Math.sin(LOADOUT_CAM.angle) * (side >= 0 ? 1 : -1);
  const dx = fx * ca + lx * sa;
  const dz = fz * ca + lz * sa;
  const px = car.x + dx * dist;
  const py = car.y + LOADOUT_CAM.height;
  const pz = car.z + dz * dist;
  // Right vector of the camera looking back from `pos` toward the car.
  const rx = dz;
  const rz = -dx;
  const halfW = dist * Math.tan((LOADOUT_CAM.fov * Math.PI) / 360) * Math.max(0.5, aspect);
  // Shift look target right so the car projects to x = `LOADOUT_CAM.carX` (1/3 from left edge).
  const shift = (1 - 2 * LOADOUT_CAM.carX) * halfW;
  return {
    pos: [px, py, pz],
    target: [car.x + rx * shift, car.y + LOADOUT_CAM.lookY, car.z + rz * shift],
    fov: LOADOUT_CAM.fov,
  };
}

/**
 * Picks a camera quaternion `[x, y, z, w]` looking from `pos` to `target` with +Y up.
 * @param {readonly [number, number, number]} pos
 * @param {readonly [number, number, number]} target
 * @returns {[number, number, number, number]}
 */
export function lookAtQuat(pos, target) {
  let zx = pos[0] - target[0];
  let zy = pos[1] - target[1];
  let zz = pos[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = zz;
  let xy = 0;
  let xz = -zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  const trace = xx + yy + zz;
  let qx, qy, qz, qw;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    qw = 0.25 / s;
    qx = (yz - zy) * s;
    qy = (zx - xz) * s;
    qz = (xy - yx) * s;
  } else if (xx > yy && xx > zz) {
    const s = 2 * Math.sqrt(1 + xx - yy - zz);
    qw = (yz - zy) / s;
    qx = 0.25 * s;
    qy = (yx + xy) / s;
    qz = (zx + xz) / s;
  } else if (yy > zz) {
    const s = 2 * Math.sqrt(1 + yy - xx - zz);
    qw = (zx - xz) / s;
    qx = (yx + xy) / s;
    qy = 0.25 * s;
    qz = (zy + yz) / s;
  } else {
    const s = 2 * Math.sqrt(1 + zz - xx - yy);
    qw = (xy - yx) / s;
    qx = (zx + xz) / s;
    qy = (zy + yz) / s;
    qz = 0.25 * s;
  }
  return [qx, qy, qz, qw];
}

/**
 * Interpolates position, shortest-path quaternion slerp, and FOV between two flight poses.
 * Writes into `out` when provided to avoid per-frame allocations.
 * @param {FlightPose} a
 * @param {FlightPose} b
 * @param {number} u
 * @param {FlightPose} [out]
 * @returns {FlightPose}
 */
export function blendFlightPose(a, b, u, out) {
  const k = glideEase(u);
  const res = out ?? { pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: a.fov };
  res.pos[0] = lerp(a.pos[0], b.pos[0], k);
  res.pos[1] = lerp(a.pos[1], b.pos[1], k);
  res.pos[2] = lerp(a.pos[2], b.pos[2], k);
  res.fov = lerp(a.fov, b.fov, k);
  const [ax, ay, az, aw] = a.quat;
  let [bx, by, bz, bw] = b.quat;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  let s0, s1;
  if (dot > 0.9995) {
    s0 = 1 - k;
    s1 = k;
  } else {
    const theta = Math.acos(clamp(dot, -1, 1));
    const inv = 1 / Math.sin(theta);
    s0 = Math.sin((1 - k) * theta) * inv;
    s1 = Math.sin(k * theta) * inv;
  }
  let qx = ax * s0 + bx * s1;
  let qy = ay * s0 + by * s1;
  let qz = az * s0 + bz * s1;
  let qw = aw * s0 + bw * s1;
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  res.quat[0] = qx / n;
  res.quat[1] = qy / n;
  res.quat[2] = qz / n;
  res.quat[3] = qw / n;
  return res;
}

/**
 * Formats yen amounts matching the rest of the UI (`¥ 12,000`).
 * @param {number} yen
 */
export function formatYen(yen) {
  return `¥ ${Math.round(yen).toLocaleString('en-US')}`;
}
