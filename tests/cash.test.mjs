import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASH, Cash, FLIGHT, MONEY, coinsFor, walletOf } from '../src/race/cash.js';

const car = (id, extra = {}) => ({ kind: { id }, x: 0, y: 0, z: 0, vx: 0, vz: 0, mode: 'drive', ...extra });
const far = { x: 500, y: 0, z: 500 };
const flat = () => 0;
const run = (cash, seconds, player, agents) => {
  let got = 0;
  for (let t = 0; t < seconds; t += 1 / 60) got += cash.step(1 / 60, flat, player, agents);
  return got;
};

test('racers drop bills, police and civilians small change, and a touch drops nothing', () => {
  const [racer, police, civilian] = ['rv-senko', 'police-heavy', 'sedan'].map((id) => coinsFor(car(id), 14));
  assert.ok(racer > police && police > 0 && civilian > 0, `${racer}, ${police}, ${civilian}`);
  const values = (id) => {
    const cash = new Cash();
    for (let i = 0; i < 30; i++) cash.burst(car(id), 14, far);
    return new Set(cash.coins.map((b) => MONEY[b.what].yen));
  };
  assert.deepEqual([...values('sedan')].sort((a, b) => a - b), [10, 50, 100, 500]);
  assert.deepEqual([...values('police')].sort((a, b) => a - b), [10, 50, 100, 500]);
  assert.deepEqual([...values('rv-senko')].sort((a, b) => a - b), [200, 500, 1000]);
  for (const id of ['rv-senko', 'police', 'sedan']) assert.equal(coinsFor(car(id), CASH.min - 0.1), 0);
});

test('a car is empty after its wallet, and a wreck loses all of it at once', () => {
  const racer = car('rv-hachi');
  const cash = new Cash();
  let n = 0;
  for (let i = 0; i < 10; i++) n += cash.burst(racer, 15, far);
  assert.equal(n, CASH.racer.wallet);
  assert.equal(cash.burst(racer, 30, far, true), 0);
  assert.equal(new Cash().burst(car('rv-hachi'), 9, far, true), CASH.racer.wallet);
});

test('the player gets what they drive through, once, and not before it could be seen', () => {
  const cash = new Cash();
  cash.burst(car('police'), 20, { x: 0, z: 1 });
  const worth = cash.coins.reduce((sum, b) => sum + MONEY[b.what].yen, 0);
  assert.equal(run(cash, 0.2, { x: 0, y: 0, z: 0 }, []), 0);
  const { x, z } = cash.coins[0];
  let got = run(cash, 3, far, []);
  assert.equal(got, 0);
  assert.ok(cash.coins.every((b) => b.down && Math.hypot(b.x - x, b.z - z) < 12), 'they lie on the road nearby');
  for (const b of [...cash.coins]) {
    const player = { x: b.x, y: 0, z: b.z };
    got += run(cash, 0.05, player, []);
    if (b.to) assert.ok(cash.coins.includes(b), 'it flies first');
    let top = 0;
    for (let t = 0; t < FLIGHT.time + 0.4; t += 1 / 60) {
      player.z += 50 / 60;
      got += cash.step(1 / 60, flat, player, []);
      if (b.to && cash.coins.includes(b)) top = Math.max(top, b.y);
    }
    assert.ok(!b.to || top > FLIGHT.up * 0.85, `it rose to ${top.toFixed(1)} m`);
  }
  assert.equal(got, worth);
  assert.equal(cash.coins.length, 0);
});

test('another car that drives over a coin keeps it, and a hit shakes it out again with its own', () => {
  const cash = new Cash();
  cash.burst(car('rv-hachi'), 15, { x: 0, z: 1 });
  run(cash, 3, far, []);
  const lying = cash.coins.length;
  const thief = car('kei', { vz: 12 });
  for (const b of [...cash.coins]) {
    Object.assign(thief, { x: b.x, z: b.z });
    run(cash, 0.02, far, [thief]);
  }
  run(cash, FLIGHT.theirs.time + 1.5, far, [thief]);
  assert.equal(cash.coins.length, 0);
  assert.equal(walletOf(thief), CASH.civilian.wallet + lying);
  assert.equal(coinsFor(thief, 10), 1 + lying, 'what it found comes out on top');
  const parked = car('sedan', { mode: 'parked' });
  cash.burst(car('police'), 20, { x: 0, z: 1 });
  Object.assign(parked, { x: cash.coins[0].x, z: cash.coins[0].z });
  run(cash, 2, far, [parked]);
  assert.equal(walletOf(parked), CASH.civilian.wallet, 'a parked car takes nothing');
});

test('a deck overhead catches no coins and a wall holds them on the road', () => {
  const cash = new Cash();
  // As the Drive and the roads ask: the highest ground up to 2.6 m over the y given. A deck stands 7 m up.
  const ground = (x, z, y) => (y + 2.6 >= 7 ? 7 : 0);
  const wall = (x) => (x > 2 ? { nx: -1, nz: 0, depth: x - 2 } : null);
  cash.burst(car('rv-hachi'), 9, far, true);
  for (let t = 0; t < 6; t += 1 / 60) cash.step(1 / 60, ground, far, [], wall);
  assert.equal(cash.coins.length, CASH.racer.wallet);
  for (const b of cash.coins) assert.ok(b.y < 0.5 && b.x <= 2.05, `${b.x.toFixed(1)}, ${b.y.toFixed(1)}`);
});

test('coins nobody takes are gone after a while, and there are never too many', () => {
  const cash = new Cash();
  for (let i = 0; i < 20; i++) cash.burst(car('rv-hachi'), 20, far, true);
  assert.equal(cash.coins.length, CASH.max);
  run(cash, CASH.life + 0.1, far, []);
  assert.equal(cash.coins.length, 0);
});

test('coins on their way go on to the car the player changes into, and are paid once', () => {
  const cash = new Cash();
  cash.drop(0, 1, 0, 0, 0, 1000);
  run(cash, 2, far, []);
  const { x, z } = cash.coins[0];
  let got = run(cash, 0.1, { x, y: 0, z }, []);
  assert.ok(cash.coins[0].to);
  got += run(cash, 2, { x: x + 40, y: 0, z }, []);
  assert.equal(got, 1000);
  assert.equal(cash.coins.length, 0);
});
