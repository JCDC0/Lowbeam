import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARS, carById } from '../src/vehicles/specs.js';
import { BASE_TUNE, MAX_LEVEL, UPGRADES, barsOf, buy, cleanUpgrades, saveUpgrades, savedUpgrades, tuned, MAX_RANK, allFitted, raise, rankOf, rankPrice } from '../src/vehicles/upgrades.js';
import { createVehicleState, placeVehicle, stepVehicle, DT } from '../src/vehicles/physics.js';
import { HULL, crash, stepTires } from '../src/vehicles/damage.js';
import { NITROUS, stepNitrous } from '../src/vehicles/nitrous.js';
import { store } from '../src/core/store.js';

const flat = () => ({ h: 0, surface: 'asphalt' });

/**
 * Strips the upgraded fields so every untouched field can be compared directly.
 * @param {import('../src/vehicles/specs.js').CarSpec & { tune?: any }} s
 */
function withoutUpgraded(s) {
  const { engine, tire, brake, tune, ...rest } = s;
  const { peakTorque, ...engineRest } = engine;
  const { mu, rearMu, ...tireRest } = tire;
  return { ...rest, engine: engineRest, tire: tireRest };
}

/**
 * Times 0 to 100 km/h from rest on flat asphalt.
 * @param {import('../src/vehicles/specs.js').CarSpec} spec
 */
function timeTo100(spec) {
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  let t = 0;
  while (t < 15) {
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, flat, DT);
    t += DT;
    if (s.speed * 3.6 >= 100) return t;
  }
  return Infinity;
}

test('upgrade definitions match the brief order and rising prices', () => {
  assert.deepEqual(
    UPGRADES.map((u) => u.id),
    ['engine', 'tires', 'armor', 'nitrous', 'skills'],
  );
  assert.deepEqual(UPGRADES.map((u) => u.name), ['ENGINE', 'TIRES', 'ARMOR', 'NITROUS', 'WEAPONS']);
  assert.deepEqual(UPGRADES.map((u) => [...u.prices]), [
    [15000, 40000, 90000],
    [12000, 32000, 75000],
    [12000, 35000, 80000],
    [10000, 28000, 60000],
    [14000, 36000, 80000],
  ]);
  for (const u of UPGRADES) {
    assert.equal(u.prices.length, MAX_LEVEL);
    assert.ok(u.prices[0] < u.prices[1] && u.prices[1] < u.prices[2], `${u.id} prices rise`);
  }
});

test('level 0 equals every plain car and never mutates CARS', () => {
  for (const plain of CARS) {
    assert.equal('tune' in plain, false, `${plain.id} stays plain`);
    const snapshot = structuredClone(plain);
    const copy = tuned(plain, {});
    assert.notEqual(copy, plain);
    assert.notEqual(copy.engine, plain.engine);
    assert.notEqual(copy.tire, plain.tire);
    assert.equal(copy.engine.peakTorque, plain.engine.peakTorque);
    assert.equal(copy.tire.mu, plain.tire.mu);
    assert.equal(copy.tire.rearMu, plain.tire.rearMu);
    assert.equal(copy.brake, plain.brake);
    assert.deepEqual(copy.tune, BASE_TUNE);
    assert.deepEqual(withoutUpgraded(copy), withoutUpgraded(plain));
    assert.deepEqual(plain, snapshot);
  }
});

test('every upgrade level strictly improves its target stats and changes nothing else', () => {
  const plain = carById('tsurugi');
  const checks = [
    {
      id: /** @type {const} */ ('engine'),
      read: (s) => [s.engine.peakTorque],
      expect: [[1], [1.05], [1.1], [1.16]],
      dir: 1,
      base: [plain.engine.peakTorque],
      unchanged: (s) => [s.tire.mu, s.tire.rearMu, s.brake, s.tune.wear, s.tune.armor, s.tune.bottle, s.tune.charge],
    },
    {
      id: /** @type {const} */ ('tires'),
      read: (s) => [s.tire.mu, s.tire.rearMu, s.brake, s.tune.wear],
      expect: [[1, 1, 1, 17], [1.02, 1.02, 1.03, 20], [1.04, 1.04, 1.06, 23], [1.06, 1.06, 1.1, 27]],
      dir: 1,
      base: [plain.tire.mu, plain.tire.rearMu, plain.brake, 1],
      unchanged: (s) => [s.engine.peakTorque, s.tune.armor, s.tune.bottle, s.tune.charge],
    },
    {
      id: /** @type {const} */ ('armor'),
      read: (s) => [s.tune.armor],
      expect: [[1], [0.85], [0.7], [0.55]],
      dir: -1,
      base: [1],
      unchanged: (s) => [s.engine.peakTorque, s.tire.mu, s.tire.rearMu, s.brake, s.tune.wear, s.tune.bottle, s.tune.charge],
    },
    {
      id: /** @type {const} */ ('nitrous'),
      read: (s) => [s.tune.bottle],
      expect: [[8], [9.5], [11], [13]],
      dir: 1,
      base: [1],
      unchanged: (s) => [s.engine.peakTorque, s.tire.mu, s.tire.rearMu, s.brake, s.tune.wear, s.tune.armor, s.tune.charge],
    },
    {
      id: /** @type {const} */ ('skills'),
      read: (s) => [s.tune.charge],
      expect: [[1], [1.15], [1.3], [1.5]],
      dir: 1,
      base: [1],
      unchanged: (s) => [s.engine.peakTorque, s.tire.mu, s.tire.rearMu, s.brake, s.tune.wear, s.tune.armor, s.tune.bottle],
    },
  ];

  const baseSpec = tuned(plain, {});
  for (const c of checks) {
    let prev = c.read(baseSpec);
    for (let lvl = 0; lvl <= MAX_LEVEL; lvl++) {
      const s = tuned(plain, { [c.id]: lvl });
      assert.deepEqual(withoutUpgraded(s), withoutUpgraded(plain));
      assert.deepEqual(c.unchanged(s), c.unchanged(baseSpec), `${c.id} level ${lvl} leaves other stats alone`);
      const cur = c.read(s);
      for (let i = 0; i < cur.length; i++) {
        assert.ok(Math.abs(cur[i] - c.base[i] * c.expect[lvl][i]) < 1e-9, `${c.id} lvl ${lvl}[${i}]`);
        if (lvl > 0) assert.ok((cur[i] - prev[i]) * c.dir > 0, `${c.id} lvl ${lvl}[${i}] improves`);
      }
      prev = cur;
    }
  }
});

test('buy handles normal purchases, insufficient funds, level 3 and unknown ids purely', () => {
  const start = {};
  const failLow = buy(start, 'hayate', 'engine', 14999);
  assert.deepEqual(failLow, { ok: false, all: start, money: 14999, cost: 0 });

  const failUnknownCar = buy(start, 'missing', 'engine', 500000);
  assert.equal(failUnknownCar.ok, false);
  assert.equal(failUnknownCar.cost, 0);

  const failUnknownPart = buy(start, 'hayate', /** @type {any} */ ('wings'), 500000);
  assert.equal(failUnknownPart.ok, false);
  assert.equal(failUnknownPart.cost, 0);

  const r1 = buy(start, 'hayate', 'engine', 200000);
  assert.equal(r1.ok, true);
  assert.equal(r1.cost, 15000);
  assert.equal(r1.money, 185000);
  assert.equal(r1.all.hayate.engine, 1);
  assert.deepEqual(start, {});

  const r2 = buy(r1.all, 'hayate', 'engine', r1.money);
  assert.equal(r2.ok, true);
  assert.equal(r2.cost, 40000);
  assert.equal(r2.money, 145000);
  assert.equal(r2.all.hayate.engine, 2);
  assert.equal(r1.all.hayate.engine, 1);

  const r3 = buy(r2.all, 'hayate', 'engine', r2.money);
  assert.equal(r3.ok, true);
  assert.equal(r3.cost, 90000);
  assert.equal(r3.money, 55000);
  assert.equal(r3.all.hayate.engine, 3);

  const r4 = buy(r3.all, 'hayate', 'engine', 999999);
  assert.equal(r4.ok, false);
  assert.equal(r4.cost, 0);
  assert.equal(r4.money, 999999);
  assert.equal(r4.all.hayate.engine, 3);
});

test('savedUpgrades cleans broken data and drops unknown cars and parts', () => {
  for (const broken of [null, undefined, 'bad', 42, []]) {
    store.set('upgrades', broken);
    assert.deepEqual(savedUpgrades(), {});
  }

  assert.deepEqual(
    cleanUpgrades({
      hayate: {
        engine: 2,
        tires: 0,
        armor: 4,
        nitrous: -1,
        skills: 1.5,
        unknown: 3,
      },
      rampart: {
        engine: '2',
        tires: NaN,
        armor: Infinity,
        nitrous: null,
        skills: 3,
      },
      vespera: 'broken',
      tsurugi: [1, 2],
      bogus: { engine: 2 },
    }),
    {
      hayate: { engine: 2 },
      rampart: { skills: 3 },
    },
  );

  saveUpgrades({ hikari: { nitrous: 1, bad: 2 }, ghost: { engine: 1 } });
  assert.deepEqual(savedUpgrades(), { hikari: { nitrous: 1 } });
  store.set('upgrades', {});
});

test('barsOf applies engine and tire bonuses capped at 10 and rounded', () => {
  const hayate = carById('hayate');
  assert.deepEqual(barsOf(hayate, {}), { topSpeed: 5, handling: 9, accel: 6 });
  assert.deepEqual(barsOf(hayate, { engine: 1 }), { topSpeed: 5, handling: 9, accel: 6 });
  assert.deepEqual(barsOf(hayate, { engine: 2 }), { topSpeed: 6, handling: 9, accel: 7 });
  assert.deepEqual(barsOf(hayate, { engine: 3, tires: 3 }), { topSpeed: 6, handling: 10, accel: 7 });

  const tsurugi = carById('tsurugi');
  assert.deepEqual(barsOf(tsurugi, { engine: 3, tires: 3 }), { topSpeed: 10, handling: 8, accel: 9 });
});

test('armor scales hull damage and tires raise the flat-wear speed threshold', () => {
  const spec = carById('tsurugi');
  const fullHit = HULL.dead;
  const plains = createVehicleState(spec);
  assert.equal(crash(plains, 0, -fullHit), true);
  assert.equal(plains.hull, 0);

  for (const [lvl, mult] of [[1, 0.85], [2, 0.7], [3, 0.55]]) {
    const s = createVehicleState(spec);
    /** @type {any} */ (s).tune = tuned(spec, { armor: lvl }).tune;
    assert.equal(crash(s, 0, -fullHit), false);
    assert.ok(Math.abs(s.hull - (1 - mult)) < 1e-9, `armor ${lvl} hull ${s.hull}`);
  }

  for (const [lvl, speed, wears] of [
    [0, 18, true],
    [1, 18, false],
    [1, 21, true],
    [2, 22, false],
    [2, 24, true],
    [3, 26, false],
    [3, 28, true],
  ]) {
    const s = createVehicleState(spec);
    s.tires[0] = 'flat';
    s.contact = true;
    s.speed = speed;
    if (lvl > 0) /** @type {any} */ (s).tune = tuned(spec, { tires: lvl }).tune;
    for (let t = 0; t < 30; t += DT) stepTires(s, DT);
    assert.equal(s.tires[0] === 'gone', wears, `tires ${lvl} at ${speed} m/s`);
  }
});

/**
 * Times rolling acceleration from `fromKmh` to `toKmh` in 3rd gear on flat asphalt.
 * @param {import('../src/vehicles/specs.js').CarSpec} spec
 * @param {number} fromKmh
 * @param {number} toKmh
 */
function timeRolling(spec, fromKmh, toKmh) {
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  const v0 = fromKmh / 3.6;
  s.vz = v0;
  s.speed = v0;
  s.gear = 3;
  let t = 0;
  while (t < 20) {
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, flat, DT);
    t += DT;
    if (s.speed * 3.6 >= toKmh) return t;
  }
  return Infinity;
}

test('engine level 3 reaches 100 km/h sooner than plain, but no more than 0.6 s sooner', (t) => {
  const hayatePlain = carById('hayate');
  const h0 = timeTo100(hayatePlain);
  const h3 = timeTo100(tuned(hayatePlain, { engine: 3 }));
  const hGain = h0 - h3;
  assert.ok(hGain > 0, `hayate: plain ${h0.toFixed(3)}s vs engine3 ${h3.toFixed(3)}s`);
  assert.ok(hGain <= 0.6, `hayate: gained ${hGain.toFixed(3)}s (> 0.6s)`);

  for (const plain of CARS) {
    const upgraded = tuned(plain, { engine: 3 });
    const t0 = timeTo100(plain);
    const t3 = timeTo100(upgraded);
    const r0 = timeRolling(plain, 100, 180);
    const r3 = timeRolling(upgraded, 100, 180);
    t.diagnostic(`${plain.id}: 0-100 ${t0.toFixed(3)}s -> ${t3.toFixed(3)}s (gain ${(t0 - t3).toFixed(3)}s); 100-180 ${r0.toFixed(3)}s -> ${r3.toFixed(3)}s (gain ${(r0 - r3).toFixed(3)}s)`);
    assert.ok(r3 < r0, `${plain.id}: rolling 100-180 plain ${r0.toFixed(3)}s vs engine3 ${r3.toFixed(3)}s`);
  }
});

test('nitrous bottle lasts 8, 9.5, 11 and 13 s across levels via state.tune or spec.tune', () => {
  const plain = carById('rampart');
  const expected = [
    [0, NITROUS.duration],
    [1, 9.5],
    [2, 11],
    [3, 13],
  ];
  for (const [lvl, want] of expected) {
    const spec = tuned(plain, { nitrous: lvl });
    const viaSpec = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0 };
    let tSpec = 0;
    while (stepNitrous(viaSpec, spec, true, 1, 3000, DT) > 0) tSpec += DT;
    assert.ok(Math.abs(tSpec - want) < 0.05, `lvl ${lvl} via spec lasted ${tSpec.toFixed(2)}s`);

    const viaState = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0, tune: spec.tune };
    let tState = 0;
    while (stepNitrous(viaState, plain, true, 1, 3000, DT) > 0) tState += DT;
    assert.ok(Math.abs(tState - want) < 0.05, `lvl ${lvl} via state lasted ${tState.toFixed(2)}s`);
  }
});

test('prestige asks for five full parts, costs more each rank, betters everything and resets nothing', () => {
  const full = Object.fromEntries(UPGRADES.map((u) => [u.id, MAX_LEVEL]));
  assert.equal(raise({ hayate: { ...full, armor: 2 } }, 'hayate', 1e9).ok, false);
  assert.equal(raise({}, 'hayate', 1e9).ok, false);
  let all = { hayate: full, rampart: { engine: 1 } };
  let money = 1e9;
  for (let rank = 0; rank < MAX_RANK; rank++) {
    assert.equal(raise(all, 'hayate', rankPrice(rank) - 1).ok, false, 'one yen short');
    const spec = CARS.find((c) => c.id === 'hayate');
    const [before, was] = [tuned(spec, all.hayate), barsOf(spec, all.hayate)];
    const r = raise(all, 'hayate', money);
    assert.ok(r.ok && money - r.money === rankPrice(rank) && (rank === 0 || rankPrice(rank) > rankPrice(rank - 1)));
    ({ all, money } = r);
    const now = tuned(spec, all.hayate);
    assert.ok(now.engine.peakTorque > before.engine.peakTorque && now.tire.mu > before.tire.mu && now.brake > before.brake);
    assert.ok(now.tune.armor < before.tune.armor && now.tune.bottle > before.tune.bottle && now.tune.charge > before.tune.charge && now.tune.wear > before.tune.wear);
    assert.ok(Object.entries(barsOf(spec, all.hayate)).every(([k, v]) => v >= was[k]));
    assert.ok(allFitted(all.hayate) && rankOf(all.hayate) === rank + 1);
  }
  assert.equal(raise(all, 'hayate', 1e9).ok, false, 'ten is the top');
  assert.deepEqual(all.rampart, { engine: 1 }, 'a car at a time');
  assert.deepEqual(cleanUpgrades(JSON.parse(JSON.stringify(all))), all);
  assert.equal(rankOf(cleanUpgrades({ hayate: { prestige: 99, engine: 1 } }).hayate), 0);
});
