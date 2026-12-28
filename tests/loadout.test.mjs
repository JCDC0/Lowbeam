import test from 'node:test';
import assert from 'node:assert/strict';
import { Run, SLOTS } from '../src/race/run.js';
import { ITEM_BY_ID, POWER, applyItems, noMods } from '../src/race/items.js';
import { TOP_LEVEL, WEAPON_IDS } from '../src/weapons/levels.js';
import {
  LOADOUT_CAM,
  LOADOUT_GLIDE,
  PRICES,
  SELL_SHARE,
  SHOP_COUNT,
  SHOP_MAX_RARITY,
  blendFlightPose,
  buyOffer,
  glideEase,
  glowPartOf,
  isOfferBought,
  itemSellPrice,
  loadoutCameraPose,
  lookAtQuat,
  priceForRarity,
  priceForWeaponLevel,
  rarityForPower,
  sellItem,
  sellWeapon,
  shopStock,
  weaponBuyPlan,
  weaponLiveText,
  weaponNumbers,
  weaponSellPrice,
} from '../src/race/loadout.js';

const near = (a, b, tol = 1e-6, msg = '') => {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
};

test('prices and selling match the rarity table and power thresholds', () => {
  assert.equal(PRICES.length, 5);
  assert.equal(PRICES[0], 12000);
  assert.equal(PRICES[1], 25000);
  assert.equal(PRICES[2], 55000);
  assert.equal(PRICES[3], 120000);
  assert.equal(PRICES[4], 260000);
  assert.equal(SELL_SHARE, 0.25);

  for (let r = 0; r < 5; r++) {
    assert.equal(priceForRarity(r), PRICES[r]);
    assert.equal(priceForWeaponLevel(r + 1), PRICES[r]);
    assert.equal(weaponSellPrice(r + 1), PRICES[r] / 4);
  }
  assert.equal(priceForRarity(-2), 12000);
  assert.equal(priceForRarity(99), 260000);
  assert.equal(weaponSellPrice(0), 0);

  assert.equal(rarityForPower(0), -1);
  assert.equal(itemSellPrice(0), 0);
  assert.equal(itemSellPrice(-3), 0);
  assert.equal(rarityForPower(0.5), 0);
  assert.equal(itemSellPrice(0.5), 3000);
  for (let r = 0; r < POWER.length; r++) {
    assert.equal(rarityForPower(POWER[r]), r);
    assert.equal(itemSellPrice(POWER[r]), PRICES[r] / 4);
    if (r + 1 < POWER.length) {
      const belowNext = POWER[r + 1] - 0.1;
      assert.equal(rarityForPower(belowNext), r);
      assert.ok(itemSellPrice(belowNext) > PRICES[r] / 4 && itemSellPrice(belowNext) <= PRICES[r + 1] / 4);
    }
  }
  assert.equal(rarityForPower(40), 4);
  assert.equal(itemSellPrice(40), 65000);
});

test('selling removes weapons or all powerup power and refuses to sell twice', () => {
  const run = new Run({
    v: 3,
    seed: 11,
    slots: [{ id: 'emp', level: 3 }, null, null, null, null],
    stacks: { supercharger: 7.5, phoenix: 6 },
    found: { supercharger: 3, phoenix: 1 },
    rose: true,
  });

  const w1 = sellWeapon(run, 0, 1000);
  assert.equal(w1.ok, true);
  assert.equal(w1.price, 13750);
  assert.equal(w1.money, 14750);
  assert.equal(run.slots[0], null);

  const w2 = sellWeapon(run, 0, w1.money);
  assert.equal(w2.ok, false);
  assert.equal(w2.reason, 'empty');
  assert.equal(w2.money, 14750);

  const badSlot = sellWeapon(run, 9, w1.money);
  assert.equal(badSlot.ok, false);

  const i1 = sellItem(run, 'supercharger', w1.money);
  assert.equal(i1.ok, true);
  assert.equal(i1.price, 43125);
  assert.equal(i1.money, 57875);
  assert.equal(run.stacks.supercharger, undefined);
  assert.equal(run.found.supercharger, undefined);
  assert.equal(run.mods.power, 1);
  assert.equal(run.count, 1);

  const i2 = sellItem(run, 'supercharger', i1.money);
  assert.equal(i2.ok, false);
  assert.equal(i2.reason, 'missing');
  assert.equal(i2.money, 57875);

  const ph = sellItem(run, 'phoenix', i1.money);
  assert.equal(ph.ok, true);
  assert.equal(ph.price, 30000);
  assert.equal(run.rose, false);
  assert.equal(run.count, 0);
});

test('hideout shop stock is deterministic by key and run.day, capped at PROTOTYPE, unique, and has a weapon', () => {
  const keys = ['hideout-futo', 'hideout-kita', 'hideout-dam', 'hideout-cha'];
  for (const key of keys) {
    for (let day = 0; day < 40; day++) {
      const a = shopStock(key, day);
      const b = shopStock(key, day);
      assert.equal(a.length, SHOP_COUNT);
      const ids = new Set();
      let weapons = 0;
      for (let i = 0; i < a.length; i++) {
        assert.equal(a[i].type, b[i].type);
        assert.equal(a[i].id, b[i].id);
        assert.equal(a[i].rarity, b[i].rarity);
        assert.equal(a[i].price, b[i].price);
        assert.ok(a[i].rarity >= 0 && a[i].rarity <= SHOP_MAX_RARITY, `${key}@${day} rarity ${a[i].rarity}`);
        assert.equal(a[i].price, PRICES[a[i].rarity]);
        assert.equal(ids.has(a[i].id), false, `duplicate ${a[i].id}`);
        ids.add(a[i].id);
        if (a[i].type === 'weapon') {
          weapons++;
          assert.ok(WEAPON_IDS.includes(/** @type {any} */ (a[i].id)));
          assert.equal(a[i].level, a[i].rarity + 1);
        } else {
          const def = ITEM_BY_ID.get(a[i].id);
          assert.ok(def && !def.oily);
          assert.ok(a[i].rarity >= (def.least ?? 0));
          assert.equal(a[i].power, POWER[a[i].rarity]);
        }
      }
      assert.ok(weapons >= 1, `${key}@${day} needs at least one weapon`);
    }
  }
  const day0 = shopStock('hideout-dam', 0).map((o) => `${o.id}:${o.rarity}`).join(',');
  const day1 = shopStock('hideout-dam', 1).map((o) => `${o.id}:${o.rarity}`).join(',');
  const other = shopStock('hideout-cha', 0).map((o) => `${o.id}:${o.rarity}`).join(',');
  assert.notEqual(day0, day1);
  assert.notEqual(day0, other);
});

test('buying respects money, prevents double buys across reload, and handles full slots and max level', () => {
  const run = new Run({ v: 3, seed: 5, day: 2 });
  const key = 'hideout-futo';
  const offers = shopStock(key, run.day);
  const wIdx = offers.findIndex((o) => o.type === 'weapon');
  const wOffer = offers[wIdx];

  const broke = buyOffer(run, key, offers, wIdx, wOffer.price - 1);
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, 'funds');
  assert.equal(broke.money, wOffer.price - 1);
  assert.equal(isOfferBought(run, key, wIdx), false);

  const bought = buyOffer(run, key, offers, wIdx, wOffer.price + 5000);
  assert.equal(bought.ok, true);
  assert.equal(bought.money, 5000);
  assert.equal(run.slots[0]?.id, wOffer.id);
  assert.equal(run.slots[0]?.level, wOffer.level);
  assert.equal(isOfferBought(run, key, wIdx), true);

  const twice = buyOffer(run, key, offers, wIdx, 999999);
  assert.equal(twice.ok, false);
  assert.equal(twice.reason, 'sold');
  assert.equal(twice.money, 999999);

  const reloaded = new Run(JSON.parse(JSON.stringify(run.save())), 999);
  assert.equal(reloaded.day, 2);
  const offersAgain = shopStock(key, reloaded.day);
  assert.equal(offersAgain[wIdx].id, wOffer.id);
  assert.equal(isOfferBought(reloaded, key, wIdx), true);
  assert.equal(buyOffer(reloaded, key, offersAgain, wIdx, 999999).reason, 'sold');

  reloaded.nextDay();
  assert.equal(reloaded.day, 3);
  assert.equal(isOfferBought(reloaded, key, wIdx), false);

  const altIds = WEAPON_IDS.filter((id) => id !== wOffer.id).slice(0, SLOTS);
  const full = new Run({ v: 3, day: 2, slots: altIds.map((id) => ({ id, level: 2 })) });
  const needSlot = buyOffer(full, key, offers, wIdx, 500000);
  assert.equal(needSlot.ok, false);
  assert.equal(needSlot.reason, 'chooseSlot');
  assert.equal(needSlot.plan?.mode, 'replace');
  assert.equal(needSlot.money, 500000);
  assert.equal(isOfferBought(full, key, wIdx), false);

  const replaced = buyOffer(full, key, offers, wIdx, 500000, 3);
  assert.equal(replaced.ok, true);
  assert.equal(replaced.money, 500000 - wOffer.price);
  assert.equal(full.slots[3]?.id, wOffer.id);
  assert.equal(full.slots[3]?.level, wOffer.level);
  assert.equal(replaced.replaced?.id, altIds[3]);

  const up = new Run({ v: 3, day: 2, slots: [{ id: wOffer.id, level: 1 }, ...altIds.slice(0, 4).map((id) => ({ id, level: 1 }))] });
  const plan = weaponBuyPlan(up, wOffer);
  assert.equal(plan.mode, 'upgrade');
  assert.equal(plan.slot, 0);
  assert.ok(plan.to >= wOffer.level && plan.to > 1);
  const upgraded = buyOffer(up, key, offers, wIdx, 500000);
  assert.equal(upgraded.ok, true);
  assert.equal(up.slots[0]?.level, plan.to);

  const maxed = new Run({ v: 3, day: 2, slots: [{ id: wOffer.id, level: TOP_LEVEL }, null, null, null, null] });
  const blocked = buyOffer(maxed, key, offers, wIdx, 500000);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'max');
  assert.equal(blocked.money, 500000);
  assert.equal(isOfferBought(maxed, key, wIdx), false);

  const iOffer = { type: /** @type {const} */ ('item'), id: 'ram', rarity: 1, price: PRICES[1], level: 0, power: POWER[1] };
  const itemRun = new Run({ v: 3, day: 4, stacks: { ram: 1 }, found: { ram: 1 } });
  const ib = buyOffer(itemRun, key, [iOffer], 0, 50000);
  assert.equal(ib.ok, true);
  assert.equal(ib.money, 25000);
  assert.equal(itemRun.stacks.ram, 3);
  assert.equal(itemRun.found.ram, 2);
});

test('glow parts, weapon live numbers, and camera glide framing obey B3 specs', () => {
  for (const id of WEAPON_IDS) assert.equal(glowPartOf('weapon', id), 'nose');
  assert.equal(glowPartOf('empty', ''), null);
  assert.equal(glowPartOf('item', 'supercharger'), 'pipe');
  assert.equal(glowPartOf('item', 'nitroTank'), 'pipe');
  assert.equal(glowPartOf('item', 'armorPlate'), 'doors');
  assert.equal(glowPartOf('item', 'shield'), 'doors');
  assert.equal(glowPartOf('item', 'phoenix'), 'doors');
  assert.equal(glowPartOf('item', 'amplifier'), 'nose');
  assert.equal(glowPartOf('item', 'magnet'), 'nose');

  const mods = noMods();
  applyItems(mods, { amplifier: 8, overclock: 8 });
  const baseEmp = weaponNumbers('emp', 1, noMods(), 0);
  const modEmp = weaponNumbers('emp', 1, mods, 0);
  assert.ok(modEmp.damage > baseEmp.damage * 1.9);
  assert.ok(modEmp.range > baseEmp.range * 1.2);
  assert.ok(modEmp.stallTime > baseEmp.stallTime * 1.5);
  assert.ok(weaponLiveText('emp', 1, mods, 0).includes(String(modEmp.damage)));

  const car = { x: 10, y: 2, z: -5, yaw: 0.4 };
  const pose = loadoutCameraPose(car, 16 / 9, -1);
  const dist = Math.hypot(pose.pos[0] - car.x, pose.pos[2] - car.z);
  near(dist, LOADOUT_CAM.dist, 1e-4);
  near(pose.pos[1], car.y + LOADOUT_CAM.height, 1e-4);
  const fwdDot = (pose.pos[0] - car.x) * Math.sin(car.yaw) + (pose.pos[2] - car.z) * Math.cos(car.yaw);
  assert.ok(fwdDot > 4, 'camera sits in the front quarter');

  let vx = pose.target[0] - pose.pos[0];
  let vz = pose.target[2] - pose.pos[2];
  const vlen = Math.hypot(vx, vz) || 1;
  vx /= vlen;
  vz /= vlen;
  const rx = -vz;
  const rz = vx;
  const cx = car.x - pose.pos[0];
  const cy = car.y + LOADOUT_CAM.lookY - pose.pos[1];
  const cz = car.z - pose.pos[2];
  const depth = cx * vx + cz * vz;
  const right = cx * rx + cz * rz;
  const halfW = depth * Math.tan((pose.fov * Math.PI) / 360) * (16 / 9);
  const screenX = 0.5 + 0.5 * (right / halfW);
  near(screenX, LOADOUT_CAM.carX, 0.02, 'car horizontal screen fraction');
  assert.ok(cy < 0, 'camera sits low looking slightly upward at the car center');

  assert.equal(LOADOUT_GLIDE, 0.7);
  assert.equal(glideEase(0), 0);
  assert.equal(glideEase(1), 1);
  assert.ok(glideEase(0.25) < 0.25 && glideEase(0.75) > 0.75);

  const a = { pos: /** @type {[number, number, number]} */ ([0, 2, 0]), quat: lookAtQuat([0, 2, 0], [0, 1, 5]), fov: 62 };
  const b = { pos: pose.pos, quat: lookAtQuat(pose.pos, pose.target), fov: pose.fov };
  const start = blendFlightPose(a, b, 0);
  const end = blendFlightPose(a, b, 1);
  near(start.pos[0], a.pos[0]);
  near(end.pos[0], b.pos[0]);
  near(end.fov, b.fov);
});

test('nothing bought at a hideout can be sold there for a profit', async () => {
  const { offerPrice, buyOffer, sellWeapon, sellItem, itemSellPrice, weaponSellPrice, PRICES } = await import('../src/race/loadout.js');
  for (let rarity = 0; rarity < 4; rarity++) {
    for (let level = 1; level < TOP_LEVEL; level++) {
      const run = new Run(null, 3);
      run.slots[0] = { id: 'emp', level };
      const offers = /** @type {any[]} */ ([{ type: 'weapon', id: 'emp', rarity, price: PRICES[rarity], level: rarity + 1, power: 0 }]);
      const cost = offerPrice(run, offers[0]);
      const res = buyOffer(run, 'h', offers, 0, 1e6);
      assert.equal(res.money, 1e6 - cost);
      const sold = sellWeapon(run, 0, 0).money;
      assert.ok(sold - cost < weaponSellPrice(level), `weapon ${level}, rarity ${rarity}: ${sold - cost} against ${weaponSellPrice(level)}`);
    }
    for (let power = 1; power < 12; power += 0.5) {
      const run = new Run(null, 3);
      run.stacks.slicks = power;
      run.found.slicks = 1;
      const offers = /** @type {any[]} */ ([{ type: 'item', id: 'slicks', rarity, price: PRICES[rarity], level: 0, power: POWER[rarity] }]);
      buyOffer(run, 'h', offers, 0, 1e6);
      assert.ok(sellItem(run, 'slicks', 0).money - PRICES[rarity] < itemSellPrice(power), `power ${power}, rarity ${rarity}`);
    }
  }
});
