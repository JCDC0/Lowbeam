/** The drive as a whole: what goes wrong between its parts, which each have tests of their own. */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { drive, driver, ground, input, putOn, run, toasts } from './drive-rig.mjs';

const { CARS } = await import('../src/vehicles/specs.js');
const { WATER_LEVEL } = await import('../src/world/layout.js');
const { CARGO } = await import('../src/race/job.js');
const { inland } = await import('../src/world/island.js');

beforeEach(() => {
  driver.pedals = {};
  driver.held.clear();
  drive.money = 1e6;
  drive.start(CARS[3], 0);
  toasts.length = 0;
});

/** A racer `ahead` m up the road from the player on the expressway. */
function meetRacer(ahead) {
  const s = putOn('c1-f', 3000);
  const a = drive.traffic.agents.find((o) => drive.traffic.isRival(o)) ?? drive.traffic.spawnRival(s, 100, 460);
  assert.ok(a, 'no racer');
  const lane = drive.trafficNet.lane('c1-f', 1, 1);
  const q = drive.trafficNet.sample(lane, 3000 + ahead, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  Object.assign(a, { lane, s: 3000 + ahead, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 40, mode: 'drive', curve: null, plan: null });
  drive.traffic.agents = [a];
  return a;
}

const provoke = () => {
  putOn('c1-f', 3000, 30);
  drive.chaseProvoke = true;
  run(0.5);
  assert.ok(drive.police.active, 'no pursuit');
};

test('the dispatcher and the director are of one mind, in every drive', () => {
  const heat = drive.police.heat;
  drive.start(CARS[1], 0);
  assert.equal(drive.dispatcher.police, drive.police);
  assert.equal(drive.police.heat, heat, 'the heat outlives the drive');
  assert.equal(drive.police.active, false);
  provoke();
  assert.equal(drive.dispatcher.police.active, true);
});

test('a broken car can leave the pump, and is mended there while F is held', () => {
  const s = drive.car.state;
  const at = { x: s.x, z: s.z };
  s.tires[0] = 'flat';
  driver.held.add('interact');
  driver.pedals = { throttle: 1 };
  run(1);
  assert.ok(Math.hypot(s.x - at.x, s.z - at.z) < 0.5, 'it drove off with the mechanic under it');
  run(4);
  assert.equal(s.tires[0], 'ok');
  s.tires[0] = 'flat';
  driver.held.clear();
  drive.money = 0;
  run(4);
  assert.ok(Math.hypot(s.x - at.x, s.z - at.z) > 5, 'it is stuck at the pump');
});

test('no shift is lost at 240 frames a second', () => {
  putOn('c1-f', 3000);
  const s = drive.car.state;
  run(0.2);
  s.gear = 1;
  for (let k = 0; k < 4; k++) {
    driver.pedals = { manual: true, shiftUp: true };
    drive.update(1 / 240);
    driver.pedals = { manual: true };
    for (let i = 0; i < 160; i++) drive.update(1 / 240);
    assert.equal(s.gear, 2 + k);
  }
});

test('nobody wins a duel by turning round, and none outlives its drive', () => {
  const a = meetRacer(40);
  drive.startDuel(a);
  drive.car.state.yaw += Math.PI;
  drive.duel.time = 3;
  run(6);
  assert.ok(!/WIN/.test(drive.duelEnd), drive.duelEnd);
  const b = meetRacer(40);
  drive.startDuel(b);
  drive.start(CARS[3], 0);
  assert.equal(drive.duel, null);
  assert.equal(drive.duelPanel(), null);
});

test('a time attack ends with its drive', () => {
  drive.startRally();
  run(1);
  drive.start(CARS[3], 0);
  assert.equal(drive.rally, null);
  assert.equal(drive.traffic.rallyRoad, null);
  assert.equal(drive.rallyPanel(), null);
});

test('from the sea beside a bridge a reset leads back up to it', () => {
  const road = ground.roads.byId.get('c2-f');
  let tried = 0;
  for (let s = 2600; s < 15000; s += 900) {
    const q = { ...road.path.sample(s) };
    const [x, z] = [q.x + q.tz * 40, q.z - q.tx * 40];
    if (inland(x, z) > -60 || inland(q.x, q.z) > -60) continue;
    tried++;
    drive.car.place(x, z, 0, drive.ground, WATER_LEVEL);
    drive.resetToRoad();
    assert.ok(drive.car.state.y > WATER_LEVEL + 5 && Math.hypot(drive.car.state.x - q.x, drive.car.state.z - q.z) < 80, `at ${s} it is put back at ${drive.car.state.y.toFixed(1)} m`);
  }
  assert.ok(tried >= 4, `${tried} places over the sea`);
});

test('no tow truck comes in a pursuit, and who leaves one through the menu pays for it', () => {
  provoke();
  const s = drive.car.state;
  s.blown = true;
  const { x, z } = s;
  const before = drive.money;
  run(1 / 60, ['reset']);
  assert.ok(Math.hypot(s.x - x, s.z - z) < 20 && drive.money === before && s.blown);
  drive.bank.carried = 5000;
  drive.start(CARS[3], 0);
  assert.equal(before - drive.money, 10000, `${before - drive.money} yen`);
  assert.equal(drive.bank.carried, 0);
  assert.equal(drive.police.active, false);
});

test('settle charges the flat heat fine even when bounty is huge', () => {
  const prevHeat = drive.police.heat.value;
  try {
    provoke();
    drive.police.heat.value = 5;
    drive.police.pursuit.setHeat(5);
    drive.police.pursuit.bounty = 200000;
    drive.bank.carried = 15000;
    const before = drive.money;
    drive.settle();
    assert.equal(before - drive.money, 50000);
    assert.equal(drive.bank.carried, 0);
  } finally {
    drive.police.heat.value = prevHeat;
  }
});

test('police contact damage pays 100 yen per hit', () => {
  provoke();
  const baseCost = drive.police.pursuit.cost;
  const orig = drive.traffic.takeEvents;
  let called = false;
  drive.traffic.takeEvents = function () {
    const ev = orig.call(this);
    if (!called) {
      called = true;
      return { ...ev, policeHit: 2 };
    }
    return ev;
  };
  try {
    drive.stepPolice(1 / 60, drive.car.state);
  } finally {
    drive.traffic.takeEvents = orig;
  }
  assert.equal(drive.police.pursuit.cost - baseCost, 200);
});

test('evading banner waits for heat 2, throttles to 20 s, and resets on start', () => {
  const prevHeat = drive.police.heat.value;
  const banners = [];
  const orig = drive.banner;
  drive.banner = (text, opts) => banners.push({ text, opts });
  try {
    provoke();
    banners.length = 0;
    drive.time = 10;
    drive.police.heat.value = 1;
    drive.policeEvent({ type: 'evading' });
    assert.equal(banners.length, 0, 'no banner below heat 2');
    drive.police.heat.value = 2;
    drive.policeEvent({ type: 'evading' });
    assert.equal(banners.length, 1);
    assert.equal(banners[0].text, 'OUT OF SIGHT');
    assert.equal(banners[0].opts.sub, `HIDE NOW, ENGINE OFF (${drive.keyOf('engine')})`);
    assert.equal(banners[0].opts.tone, 'cool');
    drive.time = 25;
    drive.policeEvent({ type: 'evading' });
    assert.equal(banners.length, 1, 'throttled inside 20 s');
    drive.time = 30;
    drive.policeEvent({ type: 'evading' });
    assert.equal(banners.length, 2, 'shown again after 20 s');
    drive.start(CARS[3], 0);
    drive.police.heat.value = 2;
    drive.time = 35;
    drive.policeEvent({ type: 'evading' });
    assert.equal(banners.length, 3, 'start resets the evade banner clock');
  } finally {
    drive.banner = orig;
    drive.police.heat.value = prevHeat;
  }
});

test('stepHiding toasts once when baySeen turns true', () => {
  const lot = drive.world.ground.lots.find((p) => p.lot.kind === 'hide' || p.lot.kind === 'hideout');
  assert.ok(lot, 'map has a lot with a bay');
  provoke();
  drive.bay = null;
  drive.baySeen = false;
  drive.police.pursuit.pstate = 'pursuit';
  const s = drive.car.state;
  s.x = lot.cx;
  s.z = lot.cz;
  s.y = lot.h;
  drive.stepHiding(s);
  assert.equal(drive.baySeen, true);
  assert.deepEqual(toasts.filter((t) => t === 'THEY SAW YOU GO IN'), ['THEY SAW YOU GO IN']);
  drive.stepHiding(s);
  assert.deepEqual(toasts.filter((t) => t === 'THEY SAW YOU GO IN'), ['THEY SAW YOU GO IN']);
});

test('two race starts within 60 s give one banner, none past 250 m, and start resets the clock', () => {
  const banners = [];
  const orig = drive.banner;
  drive.banner = (text, opts) => banners.push({ text, opts });
  try {
    drive.time = 10;
    drive.announceRace({ distance: 260, count: 4, roadName: 'MINATO' });
    assert.equal(banners.length, 0, 'ignored past 250 m');
    drive.announceRace({ distance: 250, count: 4, roadName: 'MINATO' });
    assert.equal(banners.length, 1);
    drive.time = 40;
    drive.announceRace({ distance: 100, count: 4, roadName: 'MINATO' });
    assert.equal(banners.length, 1, 'second banner inside 60 s suppressed');
    drive.time = 70;
    drive.announceRace({ distance: 100, count: 4, roadName: 'MINATO' });
    assert.equal(banners.length, 2, 'shown again after 60 s');
    drive.start(CARS[3], 0);
    drive.time = 75;
    drive.announceRace({ distance: 100, count: 4, roadName: 'MINATO' });
    assert.equal(banners.length, 3, 'start resets the race banner clock');
  } finally {
    drive.banner = orig;
  }
});

/** Takes a job of one kind where it waits. @param {string} cargo */
function takeJob(cargo) {
  const { jobs } = drive;
  const [from, to] = [jobs.places.find((p) => CARGO[cargo].at.includes(p.kind)), jobs.places.find((p) => (CARGO[cargo].to ?? [p.kind]).includes(p.kind) && !CARGO[cargo].at.includes(p.kind)) ?? jobs.places.at(-1)];
  jobs.offers = [{ id: 1, cargo, from, to, length: 3000, pay: 20000, par: 100, car: 2, ends: Infinity }];
  drive.car.place(from.x, from.z, 0, drive.ground, from.y + 0.3);
  drive.traffic.agents.length = 0;
  run(0.5);
  assert.match(drive.jobPanel()?.pay ?? '', /20,000/);
  run(1 / 60, ['interact']);
  assert.equal(jobs.job?.cargo, cargo, `no ${cargo} taken at ${from.name}`);
  return { from, to };
}
const arrive = (to) => {
  drive.traffic.agents.length = 0;
  drive.car.place(to.x, to.z, 0, drive.ground, to.y + 0.3);
  run(0.6);
};

test('a job is taken with F where it waits, and paid where it goes', () => {
  assert.ok(drive.jobs.places.length >= 34, `${drive.jobs.places.length} places`);
  const before = drive.money;
  const { to } = takeJob('glass');
  arrive(to);
  assert.equal(drive.jobs.job, null);
  assert.equal(drive.money - before, 20000);
  assert.equal(drive.jobs.streak, 1);
});

test("a customer's car is driven for the way, and the player's own comes back as it was", () => {
  const own = drive.car;
  const before = drive.money;
  drive.jobs.streak = 0;
  const { to } = takeJob('car');
  own.state.fuel = 21;
  own.state.hull = 0.7;
  assert.notEqual(drive.car, own);
  assert.equal(drive.car.state.hull, 1);
  drive.car.state.hull = 0.5;
  arrive(to);
  assert.equal(drive.money - before, 10000);
  assert.equal(drive.car, own);
  assert.ok(Math.abs(own.state.fuel - 21) < 0.1 && own.state.hull === 0.7 && Math.hypot(own.state.x - to.x, own.state.z - to.z) < 3);
  takeJob('car');
  drive.start(CARS[1], 0);
  assert.equal(drive.own, null);
  assert.equal(drive.jobs.job, null);
  assert.equal(drive.car.spec.id, CARS[1].id);
});

test('a hot car has the police after it, and goes to nobody before they are gone', () => {
  const own = drive.car;
  const { to } = takeJob('hot');
  run(0.5);
  assert.ok(drive.police.active, 'no pursuit');
  assert.ok(drive.police.level >= 3);
  arrive(to);
  assert.ok(drive.jobs.job, 'delivered with the police behind');
  drive.endPursuit({ result: 'busted', bounty: 0, time: 1, disabled: 0 });
  assert.equal(drive.jobs.job, null);
  assert.equal(drive.car, own);
});

test('a wreck of a customer costs, and its tow brings the own car', () => {
  const own = drive.car;
  const { from } = takeJob('car');
  const before = drive.money;
  drive.car.state.hull = 0;
  drive.car.state.totaled = true;
  run(1);
  assert.equal(before - drive.money, 15000);
  assert.notEqual(drive.car, own);
  drive.car.state.wreckAge = 60;
  run(0.2);
  assert.equal(drive.car, own, from.name);
  assert.ok(!own.state.totaled);
});

test('the prompts name the keys as they are bound', () => {
  assert.equal(drive.keyOf('interact'), 'F');
  const old = input.bindings;
  input.bindings = { ...old, interact: ['KeyJ', ''] };
  assert.equal(drive.keyOf('interact'), 'J');
  input.bindings = old;
  assert.ok(!Object.values(old).flat().some((k) => /^Control/.test(k)), 'Ctrl and W close the tab');
});
