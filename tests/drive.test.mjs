/** The drive as a whole: what goes wrong between its parts, which each have tests of their own. */
import assert from 'node:assert/strict';
import { CRASH } from '../src/render/crash-cam.js';
import { beforeEach, test } from 'node:test';
import { KEYS } from '../src/core/input.js';
import { drive, driver, ground, input, putOn, run, setFx, toasts } from './drive-rig.mjs';

const { CARS } = await import('../src/vehicles/specs.js');
const { GRID, GRID_STARTS } = await import('../src/race/grid.js');
const { WATER_LEVEL } = await import('../src/world/layout.js');
const { CARGO } = await import('../src/race/job.js');
const { inland } = await import('../src/world/island.js');
const { duelPrize, HIT_DRAIN } = await import('../src/race/duel.js');
const { EMPTY_TIME } = await import('../src/race/street-race.js');
const { laybyExtra } = await import('../src/world/scatter.js');
const { landsAt } = await import('../src/ui/case-view.js');
const { zoneAt } = await import('../src/world/zones.js');
const awaitRivals = await import('../src/traffic/kinds.js');

beforeEach(() => {
  driver.pedals = {};
  driver.held.clear();
  drive.money = 1e6;
  drive.start(CARS[3], 0);
  // What one test earns must not open in the next.
  drive.run.reset();
  drive.reel.on = false;
  toasts.length = 0;
});

/** A racer `ahead` m up the road from the player on the expressway. */
function meetRacer(ahead) {
  const s = putOn('c1-f', 3000);
  let a = drive.traffic.agents.find((o) => drive.traffic.isRival(o));
  for (let i = 0; !a && i < 40; i++) a = drive.traffic.spawnRival(s, 100, 460);
  assert.ok(a, 'no racer');
  const lane = drive.trafficNet.lane('c1-f', 1, 1);
  const q = drive.trafficNet.sample(lane, 3000 + ahead, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  Object.assign(a, { lane, s: 3000 + ahead, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 40, mode: 'drive', curve: null, plan: null });
  drive.traffic.agents = [a];
  return a;
}

/** Runs with no other car on the road and no race near: by chance one shoves the player, a patrol ends the run, a race takes the prompt. @param {number} sec */
const alone = (sec) => {
  for (let t = 0; t < sec; t += 0.1) {
    drive.traffic.agents.length = 0;
    drive.resetRaces();
    run(0.1);
  }
};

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
  drive.toPump(drive.world.scatter.stations[0]);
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
  s.fuel = 0;
  const { x, z } = s;
  const before = drive.money;
  run(1 / 60, ['reset']);
  assert.ok(Math.hypot(s.x - x, s.z - z) < 20 && drive.money === before && s.fuel === 0);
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

test('a garage with cheap tires says so and takes the lower price, for tires only', () => {
  const s = drive.car.state;
  const banners = [];
  const { banner, bay, money } = drive;
  drive.banner = (title, opts) => banners.push(opts.sub);
  const visit = (lot, tires) => {
    s.tires = tires;
    s.hull = 0.9;
    drive.money = 50000;
    drive.garageAt = -Infinity;
    drive.bay = { kind: 'garage', lot };
    drive.stepGarage(s);
    return 50000 - drive.money;
  };
  const flats = () => ['gone', 'gone', 'ok', 'ok'];
  const full = visit({}, flats());
  assert.equal(full - visit({ tires: 0.5 }, flats()), 2500);
  visit({ tires: 0.5 }, ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(banners.map((b) => b.includes('TIRES HALF PRICE')), [false, true, false]);
  Object.assign(drive, { banner, bay, money });
});

test('a car the police saw drive into a bay is not hidden in it', () => {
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

test('no action is bound to Ctrl', () => {
  assert.ok(!Object.values(input.bindings).flat().some((k) => /^Control/.test(k)), 'Ctrl and W close the tab');
});

test('pursuit start banner names the cause and heat, and escaped report includes time and bounty', () => {
  const banners = [];
  const orig = drive.banner;
  drive.banner = (text, opts) => banners.push({ text, opts });
  const prevHeat = drive.police.heat.value;
  try {
    drive.policeEvent({ type: 'start', heat: 1, why: 'speeding', speed: 184 });
    drive.policeEvent({ type: 'start', heat: 1, why: 'camera' });
    drive.policeEvent({ type: 'start', heat: 1, why: 'racing' });
    drive.policeEvent({ type: 'start', heat: 1, why: 'ram' });
    drive.policeEvent({ type: 'start', heat: 1, why: 'nearMiss' });
    drive.policeEvent({ type: 'start', heat: 1, why: 'property' });
    drive.policeEvent({ type: 'start', heat: 2, why: 'known' });
    drive.policeEvent({ type: 'start', heat: 2, why: 'crate' });
    drive.policeEvent({ type: 'start', heat: 3, why: 'hotCar' });
    drive.policeEvent({ type: 'start', heat: 2, why: '' });
    assert.deepEqual(banners.map((b) => b.opts.sub), [
      'SPEEDING 184 KM/H',
      'SPEED CAMERA',
      'RACING',
      'YOU RAMMED THEM',
      'TOO CLOSE',
      'PROPERTY DAMAGE',
      'THEY KNEW YOU',
      'THE CRATE',
      'THE HOT CAR',
      'HEAT LEVEL 2',
    ]);

    drive.police.heat.value = 0;
    banners.length = 0;
    drive.breakerProvoke = true;
    drive.stepPolice(1 / 60, drive.car.state);
    assert.equal(banners.find((b) => b.text === 'PURSUIT')?.opts.sub, 'PROPERTY DAMAGE');

    drive.start(CARS[3], 0);
    drive.police.heat.value = 0;
    banners.length = 0;
    const { to } = takeJob('hot');
    assert.ok(to);
    run(0.5);
    assert.equal(banners.find((b) => b.text === 'PURSUIT')?.opts.sub, 'THE HOT CAR');

    drive.start(CARS[3], 0);
    drive.police.heat.value = 0;
    banners.length = 0;
    drive.chaseProvoke = true;
    drive.stepPolice(1 / 60, drive.car.state);
    assert.equal(banners.find((b) => b.text === 'PURSUIT')?.opts.sub, 'RACING');

    drive.start(CARS[3], 0);
    drive.police.heat.value = 0;
    banners.length = 0;
    drive.jobEvent({ type: 'tip', job: { cargo: 'crate', from: to, to, length: 2000, pay: 10000, par: 100, car: 0, id: 1 } });
    drive.stepPolice(1 / 60, drive.car.state);
    assert.equal(banners.find((b) => b.text === 'PURSUIT')?.opts.sub, 'THE CRATE');

    drive.start(CARS[3], 0);
    drive.police.heat.value = 0;
    banners.length = 0;
    drive.suppressStartBanner = true;
    drive.undercoverProvoke = true;
    drive.undercoverWhy = 'speeding';
    drive.stepPolice(1 / 60, drive.car.state);
    assert.equal(banners.filter((b) => b.text === 'PURSUIT').length, 0, 'undercover keeps its own banner');

    banners.length = 0;
    drive.bank.carried = 12345;
    drive.policeEvent({ type: 'escaped', report: { time: 75 } });
    assert.equal(banners[0].text, 'ESCAPED');
    assert.equal(banners[0].opts.sub, 'WANTED FOR ¥12,345');
  } finally {
    drive.banner = orig;
    drive.police.heat.value = prevHeat;
    drive.bank.carried = 0;
  }
});

test('duel ends with RIVAL WRECKED or RIVAL GONE, scales prize by recent hit, and shows DUEL OFF on drop', () => {
  const { RIVALS } = awaitRivals;
  const makeRacer = (ahead) => {
    const s = putOn('c1-f', 3000);
    const lane = drive.trafficNet.lane('c1-f', 1, 1);
    const q = drive.trafficNet.sample(lane, 3000 + ahead, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const kind = RIVALS[0];
    const a = {
      id: drive.traffic.nextId++, kind, paint: kind.paint[0], lane, s: 3000 + ahead, speed: 30, factor: 1,
      x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * 30, vz: q.tz * 30, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null, changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: (kind.mass * (kind.length ** 2 + kind.width ** 2)) / 12, brake: 0, fade: 1,
    };
    drive.traffic.agents = [a];
    return a;
  };
  const wreckedFull = makeRacer(40);
  const fullPrize = duelPrize(wreckedFull.kind.speed[1]);
  const money0 = drive.money;
  drive.startDuel(wreckedFull);
  wreckedFull.playerHitAt = drive.traffic.time - 2;
  wreckedFull.mode = 'wreck';
  drive.stepDuel(1 / 60);
  assert.match(drive.duelEnd, /^RIVAL WRECKED\b/);
  assert.equal(drive.money - money0, fullPrize);

  const wreckedHalf = makeRacer(40);
  const money1 = drive.money;
  drive.startDuel(wreckedHalf);
  wreckedHalf.playerHitAt = drive.traffic.time - 8;
  wreckedHalf.mode = 'wreck';
  drive.stepDuel(1 / 60);
  assert.match(drive.duelEnd, /^RIVAL WRECKED\b/);
  assert.equal(drive.money - money1, Math.round(fullPrize * 0.5));

  const gone = makeRacer(40);
  const money2 = drive.money;
  drive.startDuel(gone);
  drive.traffic.agents.length = 0;
  drive.stepDuel(1 / 60);
  assert.match(drive.duelEnd, /^RIVAL GONE\b/);
  assert.equal(drive.money - money2, Math.round(fullPrize * 0.5));

  // The duel that was won has earned a pick, and that slows the clock.
  drive.run.reset();
  const dropped = makeRacer(40);
  drive.startDuel(dropped);
  drive.tow();
  assert.equal(drive.duelPanel()?.end, 'DUEL OFF');
  run(3.1);
  assert.equal(drive.duelPanel(), null);

  const started = makeRacer(40);
  drive.startDuel(started);
  drive.start(CARS[3], 0);
  assert.equal(drive.duelPanel(), null, 'no DUEL OFF after start');
});

test('duel drains the attacker gauge on hits over 4 m/s and wall hits over 6 m/s at most once a second', () => {
  const { RIVALS } = awaitRivals;
  const makeRacer = (ahead) => {
    putOn('c1-f', 3000);
    const lane = drive.trafficNet.lane('c1-f', 1, 1);
    const q = drive.trafficNet.sample(lane, 3000 + ahead, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const kind = RIVALS[0];
    const a = {
      id: drive.traffic.nextId++, kind, paint: kind.paint[0], lane, s: 3000 + ahead, speed: 30, factor: 1,
      x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * 30, vz: q.tz * 30, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null, changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: (kind.mass * (kind.length ** 2 + kind.width ** 2)) / 12, brake: 0, fade: 1,
    };
    drive.traffic.agents = [a];
    return a;
  };
  const a = makeRacer(4);
  drive.startDuel(a);
  drive.duel.time = 3;
  drive.duel.state = 'running';
  const s = drive.car.state;
  s.vx = 0;
  s.vz = 40;
  a.vx = 0;
  a.vz = 30;
  drive.recordDuelHit('player');
  drive.recordDuelHit('player');
  drive.stepDuel(1 / 60);
  assert.ok(Math.abs((1 - drive.duel.gauge.player) - HIT_DRAIN) < 1e-4, 'capped at one hit per second');

  const b = makeRacer(4);
  drive.startDuel(b);
  drive.duel.state = 'running';
  drive.duel.time = 3;
  const sp = drive.car.state;
  const fx = Math.sin(b.yaw);
  const fz = Math.cos(b.yaw);
  sp.x = b.x - fx * 4.0;
  sp.z = b.z - fz * 4.0;
  sp.y = b.y;
  sp.yaw = b.yaw;
  sp.vx = fx * 42;
  sp.vz = fz * 42;
  sp.speed = 42;
  b.vx = fx * 30;
  b.vz = fz * 30;
  b.speed = 30;
  drive.acc = 0;
  drive.update(1 / 60);
  assert.ok(drive.duel.gauge.player < 1 - HIT_DRAIN * 0.9, `player hit rival drained gauge: ${drive.duel.gauge.player}`);
  assert.equal(drive.duel.gauge.rival, 1, 'victim keeps full gauge');
});

test('emptyTime counts free-drive seconds without nearby action and enables near street races at 35 s', () => {
  drive.traffic.agents.length = 0;
  drive.races.list.length = 0;
  drive.chases.reset();
  const s = drive.car.state;
  assert.equal(drive.raceScene().near, false);
  drive.stepEmptyRoad(34, s);
  assert.equal(drive.raceScene().near, false);
  drive.stepEmptyRoad(1, s);
  assert.equal(drive.raceScene().near, true);

  const far = drive.traffic.spawnUnit({ x: s.x + 600, z: s.z }, 'police', 0, 200);
  if (far) {
    far.x = s.x + 600;
    far.z = s.z;
    drive.stepEmptyRoad(1, s);
    assert.equal(drive.raceScene().near, true, 'unit past 500 m does not reset');
    far.x = s.x + 400;
    drive.stepEmptyRoad(1, s);
    assert.equal(drive.emptyTime, 0, 'unit within 500 m resets');
  } else {
    drive.stepEmptyRoad(EMPTY_TIME, s);
    assert.equal(drive.emptyTime >= EMPTY_TIME, true);
  }
});

test('boxed in with a charged skill, the prompt names the key that frees the car; without one it says to back out', () => {
  putOn('chuo', 300, 0);
  drive.police.heat.value = 2;
  drive.chaseProvoke = true;
  run(0.2);
  assert.ok(drive.police.active);
  const seen = [];
  const say = drive.hud.prompt;
  drive.hud.prompt = (text) => { seen.push(text); };
  drive.police.pursuit.bust = 0.5;
  drive.arsenal.bars = 3;
  run(0.02);
  assert.match(seen.at(-1), /BOXED IN\n\{brake\} REVERSE OUT/, 'without the weapon too');
  drive.police.pursuit.bust = 0.5;
  drive.arsenal.equip([null, null, null, { id: 'shockwave', level: 1 }, null]);
  run(0.02);
  assert.match(seen.at(-1), /BOXED IN\n\{weapon4\} SHOCKWAVE/);
  drive.police.pursuit.bust = 0.5;
  drive.arsenal.bars = 0;
  run(0.02);
  assert.match(seen.at(-1), /BOXED IN\n\{brake\} REVERSE OUT/);
  drive.hud.prompt = say;
});

test('nobody is offered a duel with a racer who comes the other way, or by one who hides the right one', () => {
  const a = meetRacer(40);
  assert.equal(drive.traffic.nearestRival(drive.car.state, 220, true)?.agent, a);
  const other = { ...a, id: a.id + 1, x: (a.x + drive.car.state.x) / 2, z: (a.z + drive.car.state.z) / 2, yaw: a.yaw + Math.PI };
  drive.traffic.agents = [a, other];
  assert.equal(drive.traffic.nearestRival(drive.car.state, 220)?.agent, other);
  assert.equal(drive.traffic.nearestRival(drive.car.state, 220, true)?.agent, a);
});

test('without a yen and without fuel a tow still gets the player going', () => {
  putOn('c1-f', 3000);
  drive.money = 3200;
  drive.car.state.fuel = 0;
  drive.tow();
  assert.equal(drive.money, 0);
  assert.ok(drive.car.state.fuel >= 5);
  assert.ok(toasts.some((t) => t.includes('TOWED TO')), toasts.join());
});

test('R in the time attack puts the car back where it left the stage, and a dead car is towed and ends the run', () => {
  drive.startRally();
  drive.rally.state = 'running';
  drive.placeOnRally(5000);
  run(0.05);
  drive.car.state.x += 9;
  run(0.05, ['reset']);
  const road = drive.rallyRoad();
  const at = road.path.nearest(drive.car.state.x, drive.car.state.z).s;
  assert.ok(Math.abs(at - 5000) < 30, `at ${at.toFixed(0)}`);
  drive.car.state.fuel = 0;
  run(0.2);
  run(0.05, ['reset']);
  assert.equal(drive.rally, null);
  assert.ok(toasts.some((t) => t.includes('TOWED TO')), toasts.join());
});

test('the GPS comes back when the player has to drive off from a delivery, and a crate never tips where it was picked up', () => {
  provoke();
  const s = putOn('c1-f', 3000);
  const calls = [];
  const guide = drive.guide;
  drive.guide = { to: (at) => calls.push(at), left: () => undefined };
  try {
    const to = { x: s.x, z: s.z, name: 'HERE' };
    drive.jobs.job = { cargo: 'crate', from: to, to, length: 5000, par: 300, time: 0, condition: 1, g: 0, tip: 0.2, tipped: false, pay: 1 };
    drive.stepJobs(1 / 60, 0);
    assert.equal(drive.jobs.job?.tipped, false, 'no way known yet, no tip');
    assert.equal(calls.filter(Boolean).length, 0);
    putOn('c1-f', 3400);
    drive.stepJobs(1 / 60, 0);
    drive.stepJobs(1 / 60, 0);
    assert.deepEqual(calls.filter(Boolean), [to], 'once');
  } finally {
    drive.guide = guide;
    drive.jobs.job = null;
  }
});

test('a race that is about to end without the player counts down', () => {
  const { active } = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(drive.races));
  Object.defineProperty(drive.races, 'active', { configurable: true, value: { count: 3, waiting: 30, time: 100, player: { place: 2, gap: 0, left: 900, off: 0 } } });
  try {
    assert.match(drive.racePanel().off, /FINISH IN {2}10/);
  } finally {
    delete drive.races.active;
    assert.ok(active);
  }
});

test('leaving through the menu names the job that is lost, and a customer\'s wreck is not billed twice', () => {
  putOn('c1-f', 3000);
  drive.jobs.job = { cargo: 'fish' };
  drive.settle();
  assert.ok(toasts.some((t) => t.includes('JOB LOST')), toasts.join());
  drive.jobs.job = null;
  drive.money = 50000;
  drive.own = drive.car;
  drive.car.state.totaled = true;
  drive.settle();
  drive.own = null;
  drive.car.state.totaled = false;
  assert.equal(drive.money, 50000);
});

test('the time attack holds the car on the line until GO', () => {
  drive.startRally();
  const { x, z } = drive.car.state;
  driver.pedals = { throttle: 1, nitrous: true };
  while (drive.rally.state === 'countdown') run(1 / 60);
  assert.ok(Math.hypot(drive.car.state.x - x, drive.car.state.z - z) < 0.5, 'rolled over the line');
  assert.ok(drive.car.state.speed < 0.5);
  run(2);
  assert.ok(drive.car.state.speed > 5, 'and lets go of it');
});

/** A run with nothing in it, and some powerups (by power) and weapons if asked. */
function freshRun(stacks = {}, weapons = []) {
  drive.run.reset();
  drive.run.dry = { works: 0, prototype: 0, blackline: 0, weapon: 0 };
  for (const [id, p] of Object.entries(stacks)) {
    drive.run.stacks[id] = p;
    drive.run.found[id] = 1;
  }
  weapons.forEach((id, i) => (drive.run.slots[i] = { id, level: 1 }));
  drive.run.sync();
  drive.newRun();
}

test('a box on the road opens while the car drives on, and the key takes the prize', () => {
  freshRun();
  drive.run.slots = ['emp', 'shockwave', 'mine', 'turbo', 'jammer'].map((id) => ({ id, level: 5 }));
  const s = putOn('c1-f', 3000, 30);
  run(0.1);
  assert.equal(drive.boxes.cases, 12, 'weapon cases on the map');
  assert.ok(drive.jobs.boxes.marks().length >= 12);
  drive.boxes.put('parts', { x: s.x, y: s.y + 0.5, z: s.z }).age = 1;
  run(0.05);
  assert.equal(drive.run.waiting, 1);
  run(0.8);
  assert.ok(drive.reel.on && !drive.reel.landed);
  const { prize } = drive.run;
  run(0.05, ['bonus']);
  assert.equal(drive.run.count, 0, 'not while the row runs');
  const { x, z } = s;
  run(1);
  assert.ok(Math.hypot(s.x - x, s.z - z) > 15, 'the world does not slow down');
  run(landsAt(prize));
  assert.ok(drive.reel.landed, JSON.stringify({ on: drive.reel.on, cut: !!drive.cut, totaled: s.totaled, speed: s.speed, waiting: drive.run.waiting, count: drive.run.count }));
  assert.equal(drive.run.count, 0, 'nobody is made to take it');
  run(0.05, ['bonus']);
  assert.equal(drive.run.found[prize.id], 1);
  assert.ok(drive.run.stacks[prize.id] > 0);
  assert.equal(drive.reel.on, false);
  assert.equal(drive.arsenal.run, drive.run.mods);
  assert.equal(drive.car.state.run, drive.run.mods);
  freshRun();
});

test('a weapon case arms an empty slot, and what is left alone gives nothing', () => {
  freshRun();
  putOn('c1-f', 3000);
  assert.deepEqual(drive.arsenal.slots, [null, null, null, null, null]);
  drive.earnBox('weapon');
  alone(6);
  run(0.05, ['bonus']);
  const id = drive.run.slots[0]?.id;
  assert.ok(id);
  assert.equal(drive.arsenal.slots[0], id);
  drive.earnBox('weapon');
  alone(6);
  run(0.05, ['reject']);
  assert.equal(drive.run.slots[1], null);
  assert.ok(drive.run.luck > 0, JSON.stringify({ reel: drive.reel, waiting: drive.run.waiting, slots: drive.run.slots, police: drive.police.active, totaled: drive.car.state.totaled }));
  freshRun();
});

test('WRECK SCAVENGER mends hull, nitrous and tires, and records a proc', () => {
  freshRun({ scavenger: 3.5 });
  const s = putOn('c1-f', 3000);
  s.hull = 0.5;
  s.n2o = 0.2;
  s.tires = ['flat', 'flat', 'flat', 'ok'];
  drive.tookDown(s);
  const heal = (0.6 * 3.5) / (3.5 + 6);
  assert.ok(Math.abs(s.hull - (0.5 + heal)) < 1e-9);
  assert.ok(Math.abs(s.n2o - (0.2 + heal)) < 1e-9);
  assert.equal(s.tires.filter((t) => t === 'flat').length, 1);
  assert.equal(drive.procs.scavenger, drive.time);
  freshRun();
});

test('PHOENIX CHASSIS brings a wrecked car back once a run with half or full hull', () => {
  freshRun({ phoenix: 6 });
  const s = putOn('c1-f', 3000, 20);
  s.hull = 0;
  drive.riseAgain(s);
  assert.ok(s.hull === 0.5 && !s.totaled && drive.run.rose);
  assert.equal(drive.procs.phoenix, drive.time);
  run(0.5);
  assert.ok(!s.totaled && s.grace > 0);
  run(3);
  assert.ok(s.grace <= 0);
  freshRun({ phoenix: 10 });
  s.hull = 0;
  drive.riseAgain(s);
  assert.equal(s.hull, 1);
  freshRun();
});

test('a bust ends the run, lying low wipes the wanted value and pays nothing, and a hideout lets the player in while they only search', () => {
  freshRun({ battery: 2, magnet: 2 }, ['emp']);
  assert.equal(drive.run.payout(), 1.04);
  drive.endRun();
  assert.equal(drive.run.count, 0);
  assert.ok(toasts.some((t) => t.includes('2 ITEMS AND 1 WEAPON LOST')), toasts.join());

  freshRun({ battery: 2 });
  const lot = drive.world.ground.lots.find((p) => p.lot.kind === 'hideout');
  provoke();
  drive.car.place(lot.cx, lot.cz, 0, drive.ground, lot.h + 0.5);
  drive.police.pursuit.pstate = 'pursuit';
  drive.slipIn();
  assert.ok(drive.police.pursuit.cooldown < 1, 'shut while they are on the player');
  drive.police.pursuit.pstate = 'cooldown';
  drive.slipIn();
  assert.equal(drive.police.pursuit.cooldown, 1);
  drive.start(CARS[3], 0);
  freshRun({ battery: 2 });
  drive.car.place(lot.cx, lot.cz, 0, drive.ground, lot.h + 0.5);
  drive.bank.escape(100000);
  const before = drive.money;
  const carried = drive.bank.carried;
  drive.jobs.offers.length = 0;
  drive.car.state.ignition = false;
  run(0.3);
  assert.equal(drive.run.count, 1, 'standing there does not end the run');
  run(0.05, ['interact']);
  assert.equal(drive.money - before, 0);
  assert.ok(carried > 0 && drive.bank.carried === 0);
  assert.equal(drive.run.count, 1, 'and the run goes on');
});

test('what the review found: hiding is as good as the item says', () => {
  freshRun({ plates: 8 });
  const s = putOn('c1-f', 3000, 0);
  drive.hide = 0;
  s.ignition = false;
  drive.stepHiding(s);
  assert.ok(Math.abs(drive.hide - 1.6 * 2) < 1e-9, `${drive.hide}`);
  s.ignition = true;
  freshRun();
});

test('CAPACITOR at power 6 turns what a full bottle cannot take into charge', () => {
  const gained = (/** @type {Record<string, number>} */ stacks) => {
    freshRun(stacks);
    drive.arsenal.bars = 0;
    for (let i = 0; i < 480; i++) {
      if (i % 60 === 0) putOn('c1-f', 3000, 60).n2o = 1;
      drive.traffic.agents.length = 0;
      drive.coasting = { speed: 60, left: null };
      drive.coast(1 / 60);
    }
    drive.coasting = null;
    return drive.arsenal.bars;
  };
  const [plain, more] = [gained({}), gained({ battery: 6 })];
  assert.ok(plain > 0 && more > plain * 1.8, `${plain} and ${more}`);
  freshRun();
});

test('PHOENIX CHASSIS answers a bust once', () => {
  freshRun({ phoenix: 1 });
  provoke();
  const s = drive.car.state;
  const { pursuit } = drive.police;
  assert.ok(pursuit && drive.police.active);
  pursuit.bust = 0.95;
  run(0.05);
  assert.ok(drive.run.rose && pursuit.bust < 0.1 && s.grace > 0);
  freshRun();
});

test('a turbo does not hurt the engine of a car that is in its top gear already', () => {
  drive.start(CARS.find((c) => c.id === 'hachi'), 0);
  freshRun({}, ['turbo']);
  const s = putOn('c1-f', 3000, 50);
  s.gear = drive.car.spec.gears.length;
  drive.arsenal.bars = 3;
  for (let i = 0; i < 420; i++) {
    drive.coasting = { speed: 60, left: null };
    drive.traffic.agents.length = 0;
    if (i === 5) drive.queuedFire[0] = true;
    drive.coast(1 / 60);
  }
  drive.coasting = null;
  assert.ok(s.blowCount === 0 && s.damage < 0.2, `damage ${s.damage.toFixed(2)}`);
  freshRun();
});

test('the bank takes any car that still stands on its wheels, and leaves weapons, items, boxes and heat alone', () => {
  const inside = () => {
    freshRun({ battery: 2 }, ['mine', 'emp']);
    drive.bank.take();
    toHideout();
    drive.bank.escape(50000);
    drive.police.heat.value = 3.4;
    return drive.car.state;
  };
  for (const state of [{ fuel: 0 }, { damage: 1 }]) {
    drive.start(CARS[3], 0);
    Object.assign(inside(), state);
    run(0.1);
    run(0.05, ['interact']);
    assert.equal(drive.bank.carried, 0, JSON.stringify(state));
  }
  drive.start(CARS[3], 0);
  inside();
  drive.run.add('black');
  const { money } = drive;
  run(0.05, ['interact']);
  assert.equal(drive.money, money, 'the wanted value is no money');
  assert.equal(drive.run.waiting, 1);
  assert.equal(drive.owned(), '1 ITEM AND 2 WEAPONS');
  assert.ok(drive.police.level === 3, 'the police do not forget');
  freshRun();
  drive.police.heat.wipe();
});

/** Puts the car into a hideout. */
function toHideout() {
  const lot = drive.world.ground.lots.find((p) => p.lot.kind === 'hideout');
  drive.jobs.offers.length = 0;
  drive.car.place(lot.cx, lot.cz, 0, drive.ground, lot.h + 0.5);
}

test('holding the key in a hideout saves and quits, the press that banked does not', async () => {
  const { store } = await import('../src/core/store.js');
  freshRun({ battery: 1 }, ['mine']);
  drive.bank.take();
  toHideout();
  drive.bank.escape(1000);
  drive.police.heat.value = 2.6;
  driver.held.add('interact');
  run(0.05, ['interact']);
  run(2);
  assert.equal(drive.leaving, false, 'still the press that banked');
  driver.held.delete('interact');
  run(0.2);
  driver.held.add('interact');
  run(1);
  driver.held.delete('interact');
  assert.ok(drive.leaving);
  drive.leaving = false;
  for (const state of [{ ignition: false }, { fuel: 0 }, { damage: 1 }]) {
    drive.start(CARS[3], 0);
    toHideout();
    Object.assign(drive.car.state, state);
    run(0.6);
    driver.held.add('interact');
    run(1);
    driver.held.delete('interact');
    assert.ok(drive.leaving, JSON.stringify(state));
    drive.leaving = false;
  }
  drive.police.heat.value = 2.6;
  drive.saveRun();
  assert.equal(store.get('run', null).slots[0].id, 'mine');
  assert.ok(Math.abs(store.get('heat', 0) - 2.5) < 0.3, `${store.get('heat', 0)}`);
  freshRun();
  drive.police.heat.wipe();
});

test('a broken turbo coughs smoke and hardly pulls, then bursts in flames; a good one is clean', () => {
  const worst = (level) => {
    freshRun({}, ['sprint']);
    drive.run.slots[0].level = level;
    drive.saveRun();
    const s = putOn('c1-f', 3000, 30);
    // The one before may still burn.
    drive.arsenal.reset();
    s.sick = s.fx.sick = s.fx.turbo = 0;
    drive.arsenal.bars = 3;
    drive.queuedFire[0] = true;
    const seen = { sick: 0, torque: 1, turbo: 0, pops: s.fx.pops, push: 0 };
    for (let i = 0; i < 60 * 3; i++) {
      drive.traffic.agents.length = 0;
      drive.update(1 / 60);
      seen.sick = Math.max(seen.sick, s.fx.sick);
      if (s.sick) seen.torque = Math.min(seen.torque, s.tired);
      seen.turbo = Math.max(seen.turbo, s.fx.turbo);
      seen.push = Math.max(seen.push, s.push);
    }
    seen.pops = s.fx.pops - seen.pops;
    return seen;
  };
  const bad = worst(1);
  assert.ok(bad.sick === 1 && bad.torque < 0.2 && bad.pops >= 4, JSON.stringify(bad));
  assert.ok(bad.turbo === 1 && bad.push > 20, JSON.stringify(bad));
  const good = worst(5);
  assert.ok(good.sick === 0 && good.turbo === 1, JSON.stringify(good));
  freshRun();
});

test('a weak turbo revs its engine up three times on every dial, and neither the gearbox nor the wear hears of it; from level 3 on it does not', () => {
  for (const id of ['turbo', 'sprint']) {
    for (const level of [1, 2, 3]) {
      freshRun({}, [id]);
      drive.run.slots[0].level = level;
      drive.saveRun();
      const s = putOn('c1-f', 3000, 30);
      const red = drive.car.spec.engine.redline;
      drive.arsenal.reset();
      s.strain = 0;
      driver.pedals = { throttle: 0.5 };
      for (let i = 0; i < 90; i++) {
        drive.traffic.agents.length = 0;
        drive.update(1 / 60);
      }
      drive.arsenal.bars = 3;
      drive.queuedFire[0] = true;
      const before = { gear: s.gear, damage: s.damage, blows: s.blowCount, gusts: s.fx.gusts };
      const dial = [];
      for (let i = 0; i < 60 * 3 && (!i || drive.arsenal.engine.phase === 'charge'); i++) {
        drive.traffic.agents.length = 0;
        drive.update(1 / 60);
        assert.equal(drive.gauges.rpm, s.rpm, 'the HUD and the cabin read the same');
        dial.push(s.rpm / red);
        assert.equal(s.gear, before.gear, `${id} ${level} shifts`);
        assert.equal(s.overrev, 0);
      }
      const peaks = dial.flatMap((r, i) => (i > 3 && i < dial.length - 1 && r > dial[i - 1] && r >= dial[i + 1] && r - Math.min(...dial.slice(Math.max(0, i - 9), i)) > 0.12 && r - Math.min(...dial.slice(i, i + 9)) > 0.06 ? [r] : []));
      assert.equal(peaks.length, level < 3 ? 3 : 0, `${id} ${level}: ${peaks.map((r) => r.toFixed(2))}`);
      if (level === 1) assert.ok(peaks[0] > 0.6 && peaks[1] > 0.7 && peaks[2] > 0.8 && peaks[2] <= 0.9 && Math.min(...dial) < 0.3, peaks.join());
      assert.ok(s.damage - before.damage < 1e-3 && s.blowCount === before.blows);
      assert.equal(s.fx.gusts - before.gusts, level < 3 ? 3 : 0, 'a great cloud with each');
      driver.pedals = {};
    }
  }
  freshRun();
});

test('the key held from taking a job does not give it up, a fresh one does', () => {
  putOn('c1-f', 3000);
  alone(0.1);
  const { x, z } = drive.car.state;
  drive.jobs.job = /** @type {any} */ ({ cargo: 'fish', to: { x: x + 900, z, name: 'THERE' }, from: { x, z }, condition: 1, time: 0, yen: 1, km: 1 });
  driver.held.add('interact');
  alone(3.5);
  const kept = !!drive.jobs.job;
  driver.held.delete('interact');
  alone(0.2);
  driver.held.add('interact');
  alone(1.5);
  driver.held.delete('interact');
  assert.ok(kept, 'held from before the prompt');
  assert.equal(drive.jobs.job, null);
});

test('PHOENIX fires a shockwave although the player has none and is stalled', () => {
  freshRun({ phoenix: 1 });
  provoke();
  drive.arsenal.bars = 2;
  drive.arsenal._playerStall = 1;
  const waves = [];
  const { fx } = drive.weaponFx;
  drive.weaponFx.fx = (kind, ...rest) => (kind === 'shockwave' && waves.push(kind), fx.call(drive.weaponFx, kind, ...rest));
  drive.police.pursuit.bust = 0.95;
  run(0.1);
  assert.ok(drive.run.rose);
  assert.ok(waves.length, 'fired');
  assert.ok(Math.abs(drive.arsenal.bars - 2) < 0.2, 'and free');
  delete drive.weaponFx.fx;
  freshRun();
});

test('a new player is told the keys and what there is to do, once', () => {
  putOn('c1-f', 3000);
  drive.told = 0;
  drive.driven = 0;
  drive.driven = 10;
  for (let i = 0; i < 20; i++) {
    drive.traffic.agents.length = 0;
    drive.coast(1 / 60);
  }
  assert.equal(drive.told, 0, 'not over the map');
  drive.coasting = null;
  drive.driven = 0;
  // No patrol by chance: the words wait for the end of a pursuit.
  for (let i = 0; i < 124; i++) {
    drive.traffic.agents.length = 0;
    run(0.25);
  }
  const said = toasts.filter((t) => /DRIVE\n|AMBER RING|RED CASES/.test(t));
  assert.equal(said.length, 3, toasts.join(' | '));
  run(6);
  assert.equal(drive.told, 3);
});

test('a page loaded again in a pursuit is a bust, and one without a pursuit costs nothing', async () => {
  const { store } = await import('../src/core/store.js');
  freshRun({ battery: 2 });
  drive.bank.take();
  drive.money = 90000;
  drive.bank.escape(40000);
  assert.equal(drive.payForLeaving(), '');
  assert.equal(drive.money, 90000);
  provoke();
  run(0.1);
  const heat = drive.police.level;
  assert.ok(drive.police.active);
  assert.equal(store.get('chased', 0), heat);
  assert.match(drive.payForLeaving(), /FINE/);
  assert.equal(drive.money, 90000 - 10000 * heat);
  assert.equal(drive.run.count, 0);
  assert.equal(store.get('run', null).stacks.battery, undefined);
  assert.equal(drive.bank.carried, 0);
  assert.equal(drive.payForLeaving(), '', 'only once');
  // Left through the menu the bounty is gone from the save too, and the pursuit with it.
  drive.start(CARS[3], 0);
  drive.bank.escape(40000);
  store.set('atRisk', drive.bank.save());
  provoke();
  run(0.1);
  drive.start(CARS[3], 0);
  assert.equal(store.get('chased', 0), 0);
  assert.deepEqual(store.get('atRisk', null), drive.bank.save());
  assert.equal(drive.bank.carried, 0);
});

test('the headlights stand at their lenses as soon as there is a car: the map of their shadows is laid out from there', async () => {
  const { CARS } = await import('../src/vehicles/specs.js');
  const { Car } = await import('../src/vehicles/car.js');
  for (const spec of CARS) {
    const car = new Car(spec, 0);
    for (const l of car.headlights) assert.ok(l.position.z > 1 && l.position.y > 1.3 && l.target.position.z > 20, `${spec.id}: ${l.position.toArray()} to ${l.target.position.toArray()}`);
    const z = car.headlights[0].position.z;
    car.state.dent = [0.6, 0.6, 0, 0, 0, 0, 0];
    car.pose(1, 1 / 60);
    assert.ok(car.headlights[0].position.z < z - 0.2, `${spec.id}: a crushed nose takes them along`);
  }
});

test('a hot car taken right after an escape has the police after it', () => {
  provoke();
  drive.police.pursuit.pstate = 'escaped';
  run(0.1);
  assert.equal(drive.police.active, false);
  assert.ok(drive.police.pursuit, 'the end card is up');
  takeJob('hot');
  run(0.3);
  assert.ok(drive.police.active, 'the end card swallowed the call');
});

test('no time attack begins in a pursuit, and a bust ends one', () => {
  drive.placeOnRally();
  run(0.2);
  drive.traffic.agents.length = 0;
  drive.chaseProvoke = true;
  run(0.3);
  assert.ok(drive.police.active && drive.atRallyStart());
  run(1 / 60, ['interact']);
  assert.equal(drive.rally, null);
  drive.start(CARS[3], 0);
  drive.placeOnRally();
  run(0.2);
  run(1 / 60, ['interact']);
  assert.ok(drive.rally, 'and without the police it does');
  drive.endPursuit({ result: 'busted', bounty: 0, time: 1, disabled: 0 });
  assert.equal(drive.rally, null);
});

test('a wreck is offered nothing and takes nothing', () => {
  const said = [];
  const say = drive.hud.prompt;
  drive.hud.prompt = (text) => said.push(text);
  try {
    meetRacer(40);
    run(1 / 60);
    assert.match(said.at(-1), /\{challenge\} DUEL/, 'whole, it is offered a duel');
    drive.car.state.hull = 0;
    drive.car.state.totaled = true;
    run(1 / 60, ['challenge']);
    assert.equal(said.at(-1), '');
    assert.equal(drive.duel, null);
    drive.placeOnRally();
    drive.car.state.totaled = true;
    run(1 / 60, ['interact']);
    assert.equal(said.at(-1), '');
    assert.equal(drive.rally, null);
    drive.jobs.offerAt = () => ({});
    assert.equal(drive.jobPanel(), null);
  } finally {
    delete drive.jobs.offerAt;
    drive.hud.prompt = say;
  }
});

test('leaving through the menu costs the heat and the streak, as a bust and a lost job do, and forgets the bay', () => {
  provoke();
  drive.police.heat.value = 5;
  drive.jobs.job = { cargo: 'fish' };
  drive.jobs.streak = 4;
  drive.baySeen = true;
  drive.start(CARS[3], 0);
  assert.equal(drive.police.heat.value, 0);
  assert.equal(drive.jobs.streak, 0);
  assert.equal(drive.baySeen, false);
});

test("in a customer's car the tow prompt names what is charged, for the player's own", () => {
  const said = [];
  const say = drive.hud.prompt;
  takeJob('car');
  drive.hud.prompt = (text) => said.push(text);
  try {
    const s = putOn('c1-f', 3000);
    Object.assign(s, { hull: 0.4, damage: 0.8, fuel: 0 });
    run(1 / 60);
    const named = Number(/TOW AND LOSE THE JOB +¥([\d,]+)/.exec(said.at(-1))?.[1].replace(',', ''));
    const before = drive.money;
    run(1 / 60, ['reset']);
    assert.equal(before - drive.money, named, said.join('|'));
  } finally {
    drive.hud.prompt = say;
  }
});

test('OIL TRAIL lies behind the car without gaps, and who drives into it slips on for seconds', () => {
  freshRun({}, ['oil']);
  drive.arsenal.bars = 3;
  const s = putOn('c1-f', 3000, 50);
  drive.oil.clear();
  for (let i = 0; i < 60; i++) {
    drive.coasting = { speed: 50, left: null };
    drive.traffic.agents.length = 0;
    if (i === 1) drive.queuedFire[0] = true;
    drive.coast(1 / 20);
  }
  drive.coasting = null;
  const trail = drive.oil.list.filter((o) => o.hold > 2).map((o) => Math.hypot(o.x - s.x, o.z - s.z)).sort((a, b) => a - b);
  assert.ok(trail.length > 20, `${trail.length}`);
  assert.ok(trail.at(-1) - trail[0] > 55, 'long');
  for (let i = 1; i < trail.length; i++) assert.ok(trail[i] - trail[i - 1] < 3.6, `gap of ${(trail[i] - trail[i - 1]).toFixed(1)} m`);

  const a = meetRacer(60);
  const o = drive.oil.drop(a.x, a.y, a.z, 2.5, 1, 6);
  assert.ok(o);
  drive.stepWreckage(1 / 60, drive.car.state);
  assert.equal(a.mode, 'knocked');
  assert.ok(a.oilUntil > drive.traffic.time + 5);
  drive.oil.clear();
  freshRun();
});

test('a drip from an exhaust makes a car slippery for a second and spins nobody', () => {
  freshRun();
  const a = meetRacer(60);
  drive.oil.clear();
  drive.oil.drop(a.x, a.y, a.z, 0.8, 0.62, 1);
  drive.stepWreckage(1 / 60, drive.car.state);
  assert.equal(a.mode, 'knocked');
  assert.ok(Math.abs(a.yawRate) < 0.6, 'it slides, it does not spin');
  assert.ok(a.oilUntil > drive.traffic.time + 0.9 && a.oilUntil < drive.traffic.time + 1.2);
  drive.oil.clear();
});

test('STEALTH sends the pursuers after a car that is not there, who is near still sees the player at a low level, and what the hidden earn counts for more', () => {
  freshRun({}, ['ghost']);
  const s = putOn('c1-f', 3000, 30);
  provoke();
  const { traffic } = drive;
  traffic.agents.length = 0;
  const lane = drive.trafficNet.locate(s.x, s.z, s.yaw, s.y + 1, 8);
  let a = null;
  for (let i = 0; i < 40 && !a; i++) a = traffic.spawnUnit(s, 'police', 190, 280);
  assert.ok(a);
  assert.ok(lane);
  drive.arsenal.haunt = { time: 5, decoy: false };
  drive.arsenal._veilLeft = 5;
  a.pursuit = 'chase';
  drive.stepGhost(s);
  assert.ok(traffic.ghost && drive.ghost && !traffic.ghost.shown);
  assert.ok(traffic.fooled(a) && drive.veiled?.hidden && drive.veiled.bonus === 1.5);
  const [ax, az] = [a.x, a.z];
  Object.assign(a, { x: s.x + 5, y: s.y, z: s.z + 5 });
  drive.stepGhost(s);
  assert.ok(!traffic.fooled(a) && drive.veiled?.hidden === false, 'one that near sees through it');
  Object.assign(a, { x: ax, z: az });
  const { x, z } = s;
  for (let i = 0; i < 120; i++) {
    traffic.time += 1 / 60;
    drive.stepGhost(s);
  }
  const far = Math.hypot(traffic.ghost.x - x, traffic.ghost.z - z);
  assert.ok(far > 45 && far < 75, `${far}`);
  traffic.time += 4;
  drive.stepGhost(s);
  assert.equal(traffic.ghost, null);
  assert.ok(!traffic.fooled(a));
  freshRun();
});

test('REPAIR DRONE starts 4 s after the last hit, mends to full and calls proc; HEAT DUMP says when ready', () => {
  freshRun({ drone: 10 }, ['dump']);
  const s = putOn('c1-f', 3000);
  s.hull = 0.7;
  drive.arsenal.bars = 3;
  for (let i = 0; i < 60 * 10; i++) {
    s.strain = 0.1;
    s.temp = 81;
    drive.traffic.agents.length = 0;
    drive.update(1 / 60);
  }
  assert.ok(s.hull > 0.76, `${s.hull}`);
  assert.ok(drive.procs.drone > 0);
  assert.equal(drive.weaponView.slots[0].ready, false, 'too cool');
  s.temp = 105;
  run(0.05);
  assert.equal(drive.weaponView.slots[0].ready, true);
  assert.equal(drive.owned(), '1 ITEM AND 1 WEAPON');
  freshRun();
  assert.equal(drive.owned(), '');
});

test('FORCE FIELD at power 6 throws a free shockwave without ending a stall and records a proc', () => {
  freshRun({ shield: 6 });
  const s = putOn('c1-f', 3000, 20);
  drive.arsenal.bars = 2;
  drive.arsenal._playerStall = 2;
  const waves = [];
  const { fx } = drive.weaponFx;
  drive.weaponFx.fx = (kind, ...rest) => (kind === 'shockwave' && waves.push(kind), fx.call(drive.weaponFx, kind, ...rest));
  s.shielded = true;
  run(0.05);
  assert.ok(waves.length >= 1, 'free shockwave fired');
  assert.ok(drive.arsenal._playerStall > 1.5, 'stall is not cleared');
  assert.ok(Math.abs(drive.arsenal.bars - 2) < 0.2, 'free wave costs no charge');
  assert.ok(drive.procs.shield > 0);
  delete drive.weaponFx.fx;
  freshRun();
});

test('ADRENALINE triggers on a same-way pass for rush, bars, bottle and proc', () => {
  freshRun({ adrenaline: 6 });
  const a = meetRacer(0);
  // Which racer comes is chance, and past the narrowest there is more room than a near miss has.
  a.kind = { ...a.kind, width: 1.8 };
  const s = putOn('c1-f', 3000, 40);
  // The racer may be one an earlier test has just passed.
  drive.nearMissLog.clear();
  s.n2o = 0.5;
  drive.arsenal.bars = 0;
  const lane = drive.trafficNet.lane('c1-f', 1, 0);
  const q = drive.trafficNet.sample(lane, 3000, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  Object.assign(a, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * 20, vz: q.tz * 20, speed: 20, cap: 20, capUntil: Infinity, ex: 0, ez: 0, mode: 'drive', lane, s: 3000 });
  drive.traffic.agents = [a];
  run(0.05);
  assert.ok(drive.rushLeft > 1.0, 'rush surge active');
  assert.ok(drive.arsenal.bars >= 0.29, `bars ${drive.arsenal.bars}`);
  assert.ok(s.n2o >= 0.539, `n2o ${s.n2o}`);
  assert.ok(drive.procs.adrenaline !== undefined, 'it is not shown over the map');
  freshRun();
});

test('a player who stands is arrested, not run over, and nobody wrecks on them for their profit', () => {
  putOn('c1-f', 3000);
  drive.traffic.agents.length = 0;
  provoke();
  // Who is after them already would find them parked right before its nose.
  drive.traffic.agents.length = 0;
  putOn('c1-f', 3000);
  const lost = [];
  // A racer that crashes into the police round the player is a story of its own.
  const { rivalTarget } = drive.traffic;
  drive.traffic.rivalTarget = 0;
  const { tookDown } = drive;
  drive.tookDown = (s) => (lost.push(1), tookDown.call(drive, s));
  let hardest = 0;
  for (let i = 0; i < 120 && drive.police.pursuit?.pstate !== 'busted'; i++) {
    run(0.25);
    hardest = Math.max(hardest, drive.car.state.speed);
  }
  delete drive.tookDown;
  drive.traffic.rivalTarget = rivalTarget;
  assert.equal(drive.police.pursuit?.pstate, 'busted');
  assert.equal(lost.length, 0);
  assert.ok(hardest < 4, `shoved to ${hardest.toFixed(1)} m/s`);
});

test('a ghost ends with the drive it was in', () => {
  putOn('c1-f', 3000, 30);
  drive.ghost = drive.traffic.ghost = /** @type {any} */ ({ x: 0, y: 0, z: 0, yaw: 0, speed: 30, until: Infinity });
  drive.resetWeapons();
  assert.equal(drive.ghost, null);
  assert.equal(drive.traffic.ghost, null);
});

test('an unarmed player gets a weapon case ahead after 25 s of driving, not with a weapon or in a race, three at most, saved across reloads', async () => {
  const { Run } = await import('../src/race/run.js');
  const { store } = await import('../src/core/store.js');
  const driveAlong = (seconds, dt = 1 / 20) => {
    for (let t = 0; t < seconds; t += dt) {
      drive.traffic.agents.length = 0;
      drive.coasting = { speed: 25, left: null };
      drive.coast(dt);
    }
    drive.coasting = null;
  };
  const weaponDrops = () => drive.run.dropped;
  const looseWeapons = () => drive.boxes.list.filter((b) => !b.place && b.kind === 'weapon');

  freshRun();
  putOn('c1-f', 1000, 25);
  driveAlong(24);
  assert.equal(weaponDrops(), 0);
  assert.equal(looseWeapons().length, 0);
  driveAlong(2);
  assert.equal(weaponDrops(), 1, 'drops between 25 and 30 s');
  assert.equal(drive.run.dropped, 1);
  assert.equal(store.get('run', null).dropped, 1);
  assert.ok(looseWeapons().length >= 1, 'weapon case laid ahead on the road');

  const saved = drive.run.save();
  assert.equal(saved.dropped, 1);
  const reloaded = new Run(JSON.parse(JSON.stringify(saved)), 999);
  assert.equal(reloaded.dropped, 1);

  for (const b of looseWeapons()) b.y += 20;
  driveAlong(40);
  assert.equal(weaponDrops(), 1, 'waits 45 s for the second drop');
  driveAlong(6);
  assert.equal(weaponDrops(), 2);
  assert.equal(drive.run.dropped, 2);
  for (const b of looseWeapons()) b.y += 20;
  driveAlong(46);
  assert.equal(weaponDrops(), 3);
  assert.equal(drive.run.dropped, 3);
  for (const b of looseWeapons()) b.y += 20;
  driveAlong(60);
  assert.equal(weaponDrops(), 3, 'three at most per run');

  toasts.length = 0;
  freshRun({}, ['emp']);
  putOn('c1-f', 1000, 25);
  driveAlong(35);
  assert.equal(weaponDrops(), 0, 'never with a weapon in a slot');
  assert.equal(drive.run.dropped, 0);

  toasts.length = 0;
  freshRun();
  drive.run.add('parts');
  putOn('c1-f', 1000, 25);
  driveAlong(35);
  assert.equal(weaponDrops(), 0, 'never with a box in the queue');
  assert.equal(drive.run.dropped, 0);

  toasts.length = 0;
  freshRun();
  putOn('c1-f', 1000, 25);
  Object.defineProperty(drive.races, 'joined', { configurable: true, get: () => true });
  try {
    driveAlong(35);
    assert.equal(weaponDrops(), 0, 'never in a race');
    assert.equal(drive.run.dropped, 0);
  } finally {
    delete drive.races.joined;
  }

  toasts.length = 0;
  freshRun();
  drive.run.dropped = 3;
  putOn('c1-f', 1000, 25);
  driveAlong(35);
  assert.equal(weaponDrops(), 3, 'reloaded run at cap drops nothing');
  freshRun();
});

/** Guards that the police come after the player on planks without a rail, and do not cut across the sea: every one of them used to end up on its bed. */
test('police follow onto the plank ways of TALA and stay out of the water', () => {
  drive.start(CARS[3], 0);
  drive.run.reset();
  const s = putOn('tala-planks', 160);
  drive.chaseProvoke = true;
  driver.pedals = {};
  let nearest = Infinity;
  let deepest = Infinity;
  for (let t = 0; t < 60 && (t < 1 || drive.police.active); t += 0.1) {
    run(0.1);
    for (const a of drive.traffic.agents.filter((o) => o.pursuit)) {
      nearest = Math.min(nearest, Math.hypot(a.x - s.x, a.z - s.z));
      deepest = Math.min(deepest, a.y);
    }
  }
  assert.ok(nearest < 12, `the nearest came to ${nearest.toFixed(0)} m`);
  assert.ok(deepest > 1, `one was at ${deepest.toFixed(1)} m`);
});

test('the police brake for the edge of a quay, and what is pushed over it is gone', () => {
  drive.start(CARS[3], 0);
  drive.run.reset();
  const s = putOn('port-nishiura', 700);
  drive.police.heat.value = 4;
  drive.chaseProvoke = true;
  driver.pedals = {};
  run(0.1);
  drive.traffic.agents.length = 0;
  const { net } = drive.traffic;
  const from = net.byRoad.get('sc-nishiura').find((l) => l.dir < 0);
  const unit = drive.traffic.spawnUnitOn('police-heavy', { lane: from, s: 480, speed: 45 });
  unit.pursuit = 'chase';
  Object.assign(s, { yaw: 0, vx: 0, vz: 20, speed: 20 });
  driver.pedals = { throttle: 0.4 };
  let deepest = Infinity;
  for (let t = 0; t < 8; t += 0.1) {
    drive.traffic.agents.splice(0, Infinity, unit);
    run(0.1);
    deepest = Math.min(deepest, unit.y);
  }
  const nose = (/** @type {number} */ yaw) => drive.traffic.shoreSpeedCap(/** @type {any} */ ({ x: -3714, y: 1.8, z: 1850, yaw, speed: 30 }));
  assert.ok(nose(-Math.PI / 2) < 22, 'straight at the water it brakes');
  assert.equal(nose(0), Infinity);
  assert.ok(deepest > 1, `it was at ${deepest.toFixed(1)} m`);
  assert.ok(unit.z > 1765, 'and it went after the player');
  Object.assign(unit, { mode: 'knocked', knockAge: 0, x: -3745, z: 1850, vx: 0, vz: 0, speed: 0 });
  run(0.1);
  assert.equal(unit.mode, 'wreck');
  run(4);
  assert.ok(!drive.traffic.agents.includes(unit), 'it is still there');
  drive.police.heat.wipe();
});

test('a unit that drives free leaves no ghost on the lane behind it', () => {
  drive.start(CARS[3], 0);
  const { traffic } = drive;
  const lane = traffic.net.byRoad.get('kuro').find((l) => l.dir > 0);
  traffic.agents.length = 0;
  const gone = traffic.spawnUnitOn('police', { lane, s: 340, speed: 0 });
  const next = traffic.spawnUnitOn('police', { lane, s: 300, speed: 0 });
  // Or a light in the way counts.
  next.pursuit = 'chase';
  traffic.sortLanes();
  assert.ok(traffic.crowded(lane, 345, 10) && traffic.leader(next, drive.car.state).gap < 40);
  Object.assign(gone, { free: true, x: gone.x + 80 });
  traffic.sortLanes();
  assert.ok(!traffic.crowded(lane, 345, 10), 'nobody can turn in');
  assert.ok(traffic.leader(next, drive.car.state).gap > 40, 'one stops behind nobody');
});

test('whoever scrapes along the mouth of a tunnel stays beside its wing wall and does not land on the mountain', () => {
  const s = drive.car.state;
  for (const p of ground.portals) {
    const [rx, rz, fx, fz] = [Math.cos(p.yaw), -Math.sin(p.yaw), Math.sin(p.yaw), Math.cos(p.yaw)];
    for (const side of [1, -1]) {
      const wing = side * (p.hw + 3.6);
      // The sea cave has no wings, and none that one cannot see.
      assert.equal(!!drive.colliders.probe(p.x + fx * 12 + rx * wing, p.z + fz * 12 + rz * wing, 0.05, p.h + 0.5), !p.road.def.cave, `the wing wall of ${p.road.id}`);
      for (const [d, v] of [[5.5, 12], [7, 30]]) {
        drive.car.place(p.x + fx * 24 + rx * d * side, p.z + fz * 24 + rz * d * side, p.yaw + Math.PI - 0.15 * side, drive.ground, p.h + 1.5);
        Object.assign(s, { vx: Math.sin(s.yaw) * v, vz: Math.cos(s.yaw) * v, speed: v, hull: 1 });
        driver.pedals = { throttle: 0.6 };
        let last = s.y;
        for (let i = 0; i < 90; i++) {
          drive.traffic.agents.length = 0;
          run(1 / 60);
          assert.ok(Math.abs(s.y - last) < 1, `${p.road.id} ${p.s.toFixed(0)}, ${d * side} m off at ${v} m/s: from ${last.toFixed(1)} to ${s.y.toFixed(1)} m`);
          last = s.y;
        }
      }
    }
  }
});

test('a car can drive from every place of a job, and of a weapon case, to a road', () => {
  const step = 1.5;
  for (const p of drive.jobs.places) {
    const seen = new Set(['0,0']);
    const next = [[0, 0]];
    let out = false;
    while (next.length && !out) {
      const [i, j] = /** @type {number[]} */ (next.shift());
      const [x, z] = [p.x + i * step, p.z + j * step];
      const { h, road, s, d } = ground.at(x, z, p.y + 2);
      out = !!road && Math.abs(d) < road.hwAt(s) - 1.2;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, nz, key] = [x + di * step, z + dj * step, `${i + di},${j + dj}`];
        if (seen.has(key) || seen.size > 5000) continue;
        const to = ground.at(nx, nz, h + 1).h;
        if (to < WATER_LEVEL - 0.3 || to - h > 1 || drive.colliders.probe(nx, nz, 0.9, to + 0.4)) continue;
        seen.add(key);
        next.push([i + di, j + dj]);
      }
    }
    assert.ok(out, `${p.name} has no way out`);
  }
});

test('a police car with a rail or a parked car between it and the player comes round by road', () => {
  const s = drive.car.state;
  drive.car.place(2346, -3438, 0.5, drive.ground, 2.2);
  const { traffic } = drive;
  traffic.heat = 1;
  const unit = traffic.spawnUnitOn('police', { lane: traffic.net.byRoad.get('sc-shiomi').find((l) => l.dir > 0), s: 0, speed: 0 });
  Object.assign(unit, { pursuit: 'chase', free: true, x: 2258.2, y: 2.9, z: -3386.4, yaw: 2.1 });
  let nearest = Infinity;
  for (let t = 0; t < 80 && nearest > 15; t += 1 / 60) {
    traffic.agents.splice(0, Infinity, unit);
    traffic.update(1 / 60, s);
    nearest = Math.min(nearest, Math.hypot(unit.x - s.x, unit.z - s.z));
  }
  assert.ok(nearest <= 15, `it came to ${nearest.toFixed(0)} m`);
});

test('a grid race: entered at its line, held until GO, with the police nine seconds later and their heat climbing', () => {
  const start = GRID_STARTS[1];
  const s = putOn(start.road, start.s, 0);
  drive.police.heat.wipe();
  drive.traffic.agents.length = 0;
  drive.gridAsk = null;
  const seen = [];
  const say = drive.hud.prompt;
  drive.hud.prompt = (text) => { seen.push(text); };
  run(0.2);
  drive.hud.prompt = say;
  assert.match(seen.at(-1), /RACE EVENTS/);
  run(0.05, ['interact']);
  assert.equal(drive.gridAsk, start);
  drive.gridAsk = null;
  assert.ok(drive.startGrid(start, GRID.events[1]));
  const { x, z } = s;
  driver.pedals = { throttle: 0.4 };
  run(1.4);
  run(0.05, ['reset']);
  assert.ok(Math.hypot(s.x - x, s.z - z) < 0.5, 'R does not take it off its box');
  assert.equal(drive.racePanel().left, 'HOLD THE REVS');
  assert.ok(s.rpm > drive.car.spec.engine.idle * 1.5, 'the engine revs');
  // Held down it runs into the limiter: it takes a foot that taps.
  while (drive.races.active.grid.hold > 0) {
    driver.pedals = { throttle: s.rpm > drive.car.spec.engine.redline * 0.55 ? 0 : 0.6 };
    run(1 / 60);
  }
  assert.ok(Math.hypot(s.x - x, s.z - z) < 1, 'nobody rolls over the line');
  assert.ok(drive.cleanStart > 0, 'the revs were right');
  assert.equal(drive.police.active, false);
  driver.pedals = { throttle: 1 };
  run(2);
  assert.ok(s.speed > 5);
  const race = drive.races.active;
  assert.equal(drive.racesOpenly, false, 'nobody calls it racing yet');
  race.time = GRID.police;
  run(0.1);
  assert.ok(drive.police.active, 'they come');
  assert.equal(Math.floor(drive.police.heat.value), 2);
  race.player.left = race.route.length * 0.1;
  drive.stepGridPolice();
  assert.equal(drive.police.heat.value, 5);
  const boxes = drive.run.waiting;
  drive.races.news.push({ type: 'finish', place: 1, total: 4, prize: 96000, grid: race.grid, time: 130 });
  const { money } = drive;
  drive.stepRace(0.01);
  assert.equal(drive.money, money + 96000);
  assert.equal(drive.run.waiting, boxes + 1);
  race.count = 15;
  race.player ??= { at: 0, left: 5000, off: 0, place: 1, gap: 0 };
  run(0.05);
  assert.equal(drive.traffic.target, drive.civilians - 9, 'a field of 16 has fewer others about');
  driver.pedals = {};
  drive.resetRaces();
  run(0.05);
  assert.equal(drive.traffic.target, drive.civilians);
  drive.start(CARS[3], 0);
});

test('the end of a race is not shown in the next drive', () => {
  drive.races.news.push({ type: 'out', reason: 'OFF THE ROUTE' });
  drive.stepRace(0.01);
  assert.ok(drive.racePanel()?.end);
  drive.start(CARS[3], 0);
  assert.equal(drive.racePanel(), null);
});

test('a police car in a yard, held up by a wall, does not vanish before a player who waits', () => {
  const s = drive.car.state;
  const y = drive.ground(-1793, 2141).h;
  drive.car.place(-1793, 2141, 0, drive.ground, y);
  const { traffic } = drive;
  traffic.heat = 1;
  const unit = traffic.spawnUnitOn('police', { lane: traffic.net.lanes.find((l) => l.length > 60), s: 20, speed: 0 });
  Object.assign(unit, { pursuit: 'chase', free: true, x: -1758, z: 2139, y: drive.ground(-1758, 2139).h, yaw: -Math.PI / 2 });
  for (let t = 0; t < 20; t += 1 / 60) {
    traffic.agents.splice(0, Infinity, unit);
    traffic.update(1 / 60, s);
    assert.ok(!(unit.fade < 0.5), `gone after ${t.toFixed(1)} s, ${Math.hypot(unit.x - s.x, unit.z - s.z).toFixed(0)} m away`);
  }
});

test('a reset on a river bridge stays on the bridge, and one in SUGI GORGE in the gorge', () => {
  const { roads } = drive.world.ground;
  for (const id of ['yama', 'c1-r', 'dam', 'sugi-sawa']) {
    const road = roads.byId.get(id);
    const spans = id === 'sugi-sawa' ? [{ s0: 60, s1: road.path.length - 60 }] : road.riverSpans;
    for (const sp of spans) {
      for (const t of [0.1, 0.4, 0.6, 0.9]) {
        const at = sp.s0 + (sp.s1 - sp.s0) * t;
        const s = putOn(id, at, 5);
        s.y = road.heightAt(at);
        drive.resetToRoad();
        assert.ok(Math.abs(s.y - road.heightAt(at)) < 1.2, `${id} at ${at.toFixed(0)}: ${(s.y - road.heightAt(at)).toFixed(1)} m off its road`);
        assert.ok(road.path.nearest(s.x, s.z).s > 1 && Math.abs(road.path.nearest(s.x, s.z).s - at) < 15, `${id} at ${at.toFixed(0)}: put somewhere else`);
      }
    }
  }
});

test('a racer comes for the wanted value, hunts, and pays when the player wrecks him; one who wrecks the player takes it all', () => {
  freshRun();
  drive.start(CARS[3], 0);
  putOn('c1-f', 2600, 40);
  drive.bank.take();
  drive.bank.escape(100000);
  drive.hunters.timer = 0;
  for (let t = 0; t < 20 && !drive.hunters.list.length; t += 0.5) run(0.5);
  const [h] = drive.hunters.list;
  assert.ok(h, 'one came');
  const a = h.agent;
  assert.ok(drive.traffic.isRival(a) && a.hunts && a.pursuit === 'chase' && a.hostile > 0);
  assert.equal(drive.police.active, false, 'the police have nothing to do with it');
  const lying = drive.cash.coins.length;
  a.mode = 'wreck';
  a.touchedAt = drive.traffic.time;
  run(1 / 60);
  assert.equal(drive.bank.carried, 75000);
  assert.equal(drive.cash.coins.length - lying, 25);
  assert.equal(drive.hunters.list.length, 0);

  drive.hunters.timer = 0;
  for (let t = 0; t < 20 && !drive.hunters.list.length; t += 0.5) run(0.5);
  drive.hunters.list[0].agent.touchedAt = drive.traffic.time;
  const before = drive.money;
  assert.match(drive.claimWanted(drive.car.state), /CLAIMS ¥75,000/);
  assert.equal(drive.bank.carried, 0);
  assert.equal(drive.money, before);
  assert.ok(!drive.traffic.agents.some((x) => x.hunts && x.mode !== 'wreck'));
});

test('a hunter comes and stays in town and in the mountains too, and nobody hunts after a bust', () => {
  freshRun();
  for (const [road, at] of /** @type {[string, number][]} */ ([['chuo', 900], ['kuro', 2500]])) {
    drive.start(CARS[3], 0);
    putOn(road, at, 0);
    drive.bank.take();
    drive.bank.escape(100000);
    const made = [];
    for (let i = 0; i < 6; i++) {
      const a = drive.traffic.spawnHunter(drive.car.state, 200, 420);
      if (a) made.push(a);
    }
    assert.ok(made.length > 2, `${road}: ${made.length} came`);
    for (const a of made) drive.hunters.add(a);
    run(2);
    const left = made.filter((a) => drive.traffic.agents.includes(a));
    assert.equal(left.length, made.length, `${road}: ${made.length - left.length} were cleared away`);
    drive.dropHunters();
    assert.ok(made.every((a) => !a.hunts) && !drive.hunters.list.length);
  }
});

test('damage numbers collect police hits, racer wear and TOTALED from the sim', () => {
  const s = putOn('c1-f', 3000, 30);
  const lane = drive.trafficNet.lane('c1-f', 1, 1);
  const q = drive.trafficNet.sample(lane, 3004, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const cop = drive.traffic.spawnUnitOn('police', { lane, s: 3004, speed: 5 });
  Object.assign(cop, { x: q.x, y: q.y, z: q.z, yaw: s.yaw, vx: q.tx * 5, vz: q.tz * 5, hp: 50 });
  drive.traffic.agents = [cop];
  drive.damageNumbers.reset();
  drive.traffic.takeDamaged();
  cop.playerHitAt = drive.traffic.time;
  assert.equal(drive.traffic.hurt(cop, 20), false);
  const h1 = drive.traffic.takeDamaged();
  assert.equal(h1.length, 1);
  assert.equal(h1[0].id, cop.id);
  assert.ok(Math.abs(h1[0].amount - 20) < 1e-6);
  assert.equal(h1[0].totaled, false);

  cop.playerHitAt = drive.traffic.time;
  assert.equal(drive.traffic.hurt(cop, 60), true);
  drive.traffic.destroy(cop);
  const h2 = drive.traffic.takeDamaged();
  assert.equal(h2.length, 2);
  assert.ok(Math.abs(h2[0].amount - 30) < 1e-6);
  assert.equal(h2[1].totaled, true);

  const rival = meetRacer(20);
  rival.worn = 0;
  rival.hitAlong = -22;
  rival.hitSide = 0;
  drive.traffic.knock(rival, 22, drive.car.spec.mass, { fromPlayer: true });
  const hr = drive.traffic.takeDamaged();
  assert.equal(hr.length, 1);
  assert.equal(hr[0].id, rival.id);
  assert.ok(hr[0].amount > 0);
  assert.equal(hr[0].totaled, true);
});

test('case reveal slows the world to 15 %, chains waiting boxes without speeding up, and auto-resolves at 7 s', () => {
  freshRun({}, ['emp', 'shockwave', 'mine', 'turbo', 'jammer']);
  drive.run.slots = ['emp', 'shockwave', 'mine', 'turbo', 'jammer'].map((id) => ({ id, level: 5 }));
  drive.saveRun();
  const s = putOn('c1-f', 3000, 30);
  drive.earnBox('parts');
  drive.earnBox('parts');
  drive.reveal.reset();
  drive.reel.rest = 0;
  run(0.05);
  assert.ok(drive.reel.on && !drive.reel.landed);
  assert.equal(drive.reveal.scale, 1, 'normal speed while first box spins');
  while (!drive.reel.landed) alone(0.05);
  run(0.2);
  assert.ok(Math.abs(drive.reveal.scale - 0.15) < 0.01, `scale ${drive.reveal.scale}`);
  const x0 = s.x;
  const z0 = s.z;
  drive.traffic.agents.length = 0;
  run(0.5);
  const moved = Math.hypot(s.x - x0, s.z - z0);
  assert.ok(moved < 6, `world did not slow: moved ${moved.toFixed(1)} m`);

  run(0.05, ['bonus']);
  assert.equal(drive.reveal.phase, 'between');
  assert.ok(Math.abs(drive.reveal.scale - 0.15) < 0.01, 'stays at 15 % between waiting boxes');
  run(0.35);
  assert.ok(drive.reel.on && !drive.reel.landed, 'second box opened');
  assert.ok(Math.abs(drive.reveal.scale - 0.15) < 0.01, 'stays at 15 % while second box spins');
  while (!drive.reel.landed) alone(0.05);
  assert.ok(Math.abs(drive.reveal.scale - 0.15) < 0.01);

  const countBefore = drive.run.count;
  drive.traffic.agents.length = 0;
  run(7.1);
  assert.equal(drive.run.count, countBefore + 1, 'powerup auto-taken after 7 s');
  run(0.5);
  assert.equal(drive.reveal.phase, 'idle');
  assert.equal(drive.reveal.scale, 1, 'resumes normal speed after last box');

  freshRun({}, ['emp', 'shockwave', 'mine', 'turbo', 'jammer']);
  drive.run.slots.forEach((sl) => { if (sl) sl.level = 1; });
  drive.run.prize = {
    type: 'weapon', id: 'radio', rarity: 2, box: 'weapon', heat: 1, luck: 0,
    n: 3, was: 0, power: 0, before: 0, slot: 0, out: { id: 'emp', level: 1 }, faces: [], at: 0, off: 0,
  };
  Object.assign(drive.reel, { on: true, t: 9, rung: 2, locked: true, card: 0, landed: true, rest: 0 });
  drive.reveal.startSpin(false);
  drive.reveal.land();
  const luckBefore = drive.run.luck;
  drive.traffic.agents.length = 0;
  run(7.2);
  assert.equal(drive.run.slots[0].id, 'emp', 'replacing weapon auto-left after 7 s');
  assert.ok(drive.run.luck > luckBefore, 'leaving granted luck');
  freshRun();
});

test('loadout opens in garage, pit, and hideout bays, shows I  LOADOUT beside existing prompts, and blocks elsewhere', async () => {
  const { BAYS, floorOf, lotFrame, toWorld } = await import('../src/world/lots.js');
  const placeInBay = (pad) => {
    const b = BAYS[pad.lot.model];
    const f = lotFrame(pad);
    const [x, z] = toWorld(f, b.x, b.z);
    drive.car.place(x, z, f.yaw + b.out, drive.ground, floorOf(f, b.x) + 0.3);
    Object.assign(drive.car.state, { vx: 0, vz: 0, speed: 0, hull: 1, totaled: false });
    drive.traffic.agents.length = 0;
  };
  const garagePad = ground.lots.find((p) => p.lot.model === 'garage');
  const pitPad = ground.lots.find((p) => p.lot.model === 'garage_pit');
  const hideoutPad = ground.lots.find((p) => p.lot.kind === 'hideout');
  const hidePad = ground.lots.find((p) => p.lot.kind === 'hide');
  assert.ok(garagePad && hideoutPad && hidePad, 'map has garage, hideout, and hide lots');

  const seen = [];
  const origPrompt = drive.hud.prompt;
  const origBindings = input.bindings;
  drive.hud.prompt = (text) => { seen.push(text); };
  try {
    for (const pad of [garagePad, pitPad].filter(Boolean)) {
      placeInBay(pad);
      run(0.05);
      assert.equal(drive.canLoadout(), true, pad.lot.model);
      assert.equal(drive.loadoutLot(), null, pad.lot.model);
      assert.match(seen.at(-1) ?? '', /\{loadout\} LOADOUT/, pad.lot.model);
      input.hit.clear();
      input.hit.add(KEYS.loadout[0]);
      assert.equal(drive.update(1 / 60), 'loadout', pad.lot.model);
      input.hit.clear();
    }


    placeInBay(hideoutPad);
    drive.idle = 1;
    drive.bank.take();
    run(0.5);
    assert.equal(drive.canLoadout(), true, 'hideout');
    assert.equal(drive.loadoutLot()?.id, hideoutPad.lot.id);
    assert.match(seen.at(-1) ?? '', /SAVE AND QUIT/);
    assert.match(seen.at(-1) ?? '', /\{loadout\} LOADOUT/);
    drive.bank.escape(5000);
    run(0.05);
    assert.match(seen.at(-1) ?? '', /LIE LOW/);
    assert.match(seen.at(-1) ?? '', /\{loadout\} LOADOUT/);
    drive.bank.take();
    input.hit.clear();
    input.hit.add(KEYS.loadout[0]);
    assert.equal(drive.update(1 / 60), 'loadout', 'hideout opens loadout');
    input.hit.clear();

    Object.assign(drive.car.state, { vx: Math.sin(drive.car.state.yaw) * 10, vz: Math.cos(drive.car.state.yaw) * 10, speed: 10 });
    input.hit.add(KEYS.loadout[0]);
    assert.notEqual(drive.update(1 / 60), 'loadout', 'blocked while moving');
    input.hit.clear();
    assert.doesNotMatch(seen.at(-1) ?? '', /LOADOUT/);

    placeInBay(hideoutPad);
    drive.car.state.totaled = true;
    run(0.05);
    assert.equal(drive.canLoadout(), false, 'blocked when totaled');

    placeInBay(hidePad);
    drive.stepHiding(drive.car.state);
    assert.equal(drive.canLoadout(), false, 'blocked in hide spot');

    provoke();
    placeInBay(hideoutPad);
    run(0.05);
    assert.equal(drive.police.active, true);
    assert.equal(drive.canLoadout(), false, 'blocked in pursuit');
    input.hit.add(KEYS.loadout[0]);
    assert.notEqual(drive.update(1 / 60), 'loadout', 'pursuit blocks loadout key');
    input.hit.clear();
    assert.doesNotMatch(seen.at(-1) ?? '', /LOADOUT/);
  } finally {
    drive.hud.prompt = origPrompt;
    input.bindings = origBindings;
    input.hit.clear();
  }
});

test('run.day advances after a pursuit, a job, and a duel', () => {
  freshRun();
  drive.bank.take();
  const d0 = drive.run.day;
  provoke();
  drive.endPursuit({ result: 'escaped', bounty: 0, time: 10, disabled: 0 });
  drive.police.pursuit = null;
  assert.equal(drive.run.day, d0 + 1, 'pursuit advances day');

  drive.bank.take();
  const { to } = takeJob('glass');
  arrive(to);
  assert.equal(drive.run.day, d0 + 2, 'completed job advances day');

  const rival = meetRacer(40);
  drive.startDuel(rival);
  rival.mode = 'wreck';
  drive.stepDuel(1 / 60);
  assert.equal(drive.run.day, d0 + 3, 'finished duel advances day');
  freshRun();
});

test('a drive begins inside a hideout, the way out ahead, and the car drives out', () => {
  drive.start(CARS[3], 0);
  const s = drive.car.state;
  assert.equal(drive.lotUnder('hideout')?.lot.kind, 'hideout');
  const from = [s.x, s.z];
  drive.traffic.agents.length = 0;
  drive.coasting = null;
  driver.pedals = { throttle: 1 };
  run(2.5);
  driver.pedals = {};
  assert.ok(Math.hypot(s.x - from[0], s.z - from[1]) > 8, 'it is not stuck on anything');
  assert.ok(s.hull > 0.98, `hull ${s.hull}`);
});

test('a crash that leaves the car on its wheels gives it back where it is, as fast as it is; without rolling it is over soon', () => {
  setFx('crash', true);
  try {
    freshRun();
    const s = putOn('c1-f', 3000, 40);
    drive.traffic.agents.length = 0;
    drive.crashCam.reset();
    s.grace = 0;
    drive.blowNow = { hit: 17, side: 3 };
    drive.checkCrash(s, false, 0);
    assert.ok(drive.crashCam.on && !drive.crashCam.rolls);
    let [frames, rolled] = [0, 0];
    for (; drive.crashCam.on && frames < 400; frames++) {
      drive.traffic.agents.length = 0;
      drive.update(1 / 60);
      rolled = Math.max(rolled, Math.abs(s.hop?.roll ?? 0));
    }
    assert.ok(rolled < 1.2 && frames / 60 >= CRASH.least && frames / 60 < 4.5, `${(frames / 60).toFixed(1)} s, rolled ${rolled.toFixed(2)}`);
    assert.ok(s.speed > 25 && s.grace > 1.5 && drive.onWheels(s), `${s.speed.toFixed(0)} m/s`);
    for (let i = 0; i < 60; i++) drive.update(1 / 60);
    assert.ok(!s.hop, 'the last sway is over');
    s.hop = { h: 0, vy: 0, roll: Math.PI, vr: 0, pitch: 0, vp: 0, rest: Math.PI, done: true };
    assert.ok(!drive.drivable(s), 'on its roof it is not');
    s.hop = null;
  } finally {
    setFx('crash', false);
    drive.crashCam.reset();
    freshRun();
  }
});

test('a heavy crash takes the wheel away for up to five seconds, costs hull once, and puts a car that lies on its side back on its road, rolling', () => {
  setFx('crash', true);
  try {
    freshRun();
    const s = putOn('c1-f', 3000, 40);
    drive.traffic.agents.length = 0;
    drive.crashCam.reset();
    s.grace = 0;
    drive.blowNow = { hit: CRASH.hit - 1, side: 0 };
    drive.checkCrash(s, false, 0);
    assert.ok(!drive.crashCam.on, 'a lighter one does not');
    drive.blowNow = { hit: 22, side: 3 };
    drive.checkCrash(s, false, 0);
    assert.ok(drive.crashCam.on);
    const hull = s.hull;
    driver.pedals = { throttle: 1, steer: 1 };
    let rolled = 0;
    let frames = 0;
    for (; drive.crashCam.on && frames < CRASH.time * 60 + 2; frames++) {
      drive.traffic.agents.length = 0;
      // However it would have fallen, here it comes to lie on its side.
      if (frames === 120) s.hop = { h: 0, vy: 0, roll: Math.PI / 2, vr: 0, pitch: 0, vp: 0, rest: Math.PI / 2, done: true };
      drive.update(1 / 60);
      rolled = Math.max(rolled, Math.abs(s.hop?.roll ?? 0));
    }
    assert.ok(frames / 60 > 2 + CRASH.lies * 0.9 && frames / 60 < CRASH.time && rolled > 1.5, `${(frames / 60).toFixed(1)} s, it went over by ${rolled.toFixed(1)} rad`);
    assert.equal(s.hull, hull, 'nothing more hurts it meanwhile');
    driver.pedals = {};
    assert.ok(!drive.crashCam.on && !s.hop && s.hull > 0);
    assert.ok(Math.abs(s.speed - CRASH.roll) < 1.5 && s.grace > 2);
    drive.blowNow = { hit: 30, side: 0 };
    drive.checkCrash(s, false, 0);
    assert.ok(!drive.crashCam.on, 'not two in a row');
  } finally {
    setFx('crash', false);
    drive.crashCam.reset();
    driver.pedals = {};
    freshRun();
  }
});

test('a high jump is watched in slow motion until the car lands, a hop is not', () => {
  setFx('air', true);
  try {
    freshRun();
    const jump = (/** @type {number} */ vy) => {
      const s = putOn('c1-f', 3000, 40);
      drive.airCam.reset();
      Object.assign(s, { vy, y: s.y + 0.4, air: true, contact: false });
      let seen = 0;
      for (let i = 0; i < 60 * 5; i++) {
        drive.traffic.agents.length = 0;
        drive.update(1 / 60);
        if (drive.airCam.cut) seen++;
      }
      assert.ok(!drive.airCam.on, 'it ends');
      return seen / 60;
    };
    assert.equal(jump(2), 0);
    assert.equal(jump(5.5), 0, 'a crest or a small ramp is no large jump');
    assert.ok(jump(8) > 0.8);
  } finally {
    setFx('air', false);
    freshRun();
  }
});

test('EMP spread draws a flat static ring and flickers reached cars with no car-to-car filament', () => {
  const s = putOn('c1-f', 3000, 20);
  const fx = drive.weaponFx;
  fx.clear();
  const primary = { x: s.x, y: s.y, z: s.z + 25, vx: 0, vz: 0 };
  const reached = { x: s.x + 8, y: s.y, z: s.z + 25, vx: 0, vz: 0 };

  fx.fx('emp', s.x, s.y + 0.65, s.z, { by: 'player', to: { x: primary.x, y: primary.y + 0.85, z: primary.z }, source: s, follow: primary, stallTime: 4.2, spreadRange: 17 });
  fx.fx('empSpread', reached.x, reached.y + 0.85, reached.z, { by: 'player', follow: reached, stallTime: 2.52, warpScale: 0.6, from: primary, spreadRange: 17 });

  assert.equal(fx._filaments.filter((f) => f.active).length, 1, 'only one filament, never car to car');
  fx.update(0.14, drive.stage.camera, null);
  assert.ok(fx._rings.some((r) => r.active && r.radius === 17), 'flat static ring started on impact');
  assert.ok(fx.warps.list.length >= 1, 'emp warp active');
  assert.ok(fx.fxMesh.visible && fx.drawCalls() <= 5);

  for (let i = 0; i < 12; i++) fx.update(0.03, drive.stage.camera, null);
  assert.ok(fx.torn.list.some((t) => Math.abs(t.x - reached.x) < 0.5 && Math.abs(t.z - reached.z) < 0.5), 'reached car flickers');
  fx.clear();
});

test('a review of the whole game: no hunter in a job, no loadout before a prize is taken, and what a frame does is counted once', () => {
  freshRun();
  const s = putOn('c1-f', 3000, 30);
  drive.traffic.agents.length = 0;
  const { due } = drive.hunters;
  let busy = null;
  drive.hunters.due = (dt, carried, b) => ((busy = b), false);
  run(0.05);
  assert.equal(busy, false);
  const { job } = drive.jobs;
  drive.jobs.job = { id: 1, cargo: 'fish', from: { x: s.x, z: s.z }, to: { x: s.x + 5000, z: s.z }, length: 5000, pay: 1, par: 500, car: 0, time: 0, condition: 1, g: 0, tip: 0.5, tipped: false };
  run(0.05);
  assert.equal(busy, true, 'a job keeps hunters off');
  drive.jobs.job = job;
  delete drive.hunters.due;
  drive.hunters.due = due;

  const seen = [];
  const { step } = drive.jobs;
  drive.jobs.step = (w) => seen.push(w.dv);
  drive.car.state.landing = 0;
  const { car } = drive;
  const own = car.step;
  let n = 0;
  car.step = function (...a) { const r = own.apply(this, a); this.state.landing = n++ === 0 ? 5 : 0; return r; };
  drive.update(1 / 60);
  assert.ok(n >= 2 && seen.at(-1) >= 5, `a landing in the first of ${n} steps counts: ${seen.at(-1)}`);
  drive.update(1e-6);
  assert.ok(seen.at(-1) < 5, 'and not again in a frame without a step');
  car.step = own;
  drive.jobs.step = step;
  delete car.step;
  delete drive.jobs.step;
});

test('a hit on another car shows as a number over it', () => {
  freshRun();
  const s = putOn('c1-f', 3000, 40);
  const a = meetRacer(12);
  drive.traffic.damaged.length = 0;
  drive.damageNumbers.clear?.();
  const { stepPolice } = drive;
  drive.stepPolice = function (...x) { this.traffic.damaged.push({ id: a.id, x: a.x, y: a.y, z: a.z, amount: 20, totaled: false }); return stepPolice.apply(this, x); };
  const { takeDamaged } = drive.traffic;
  let got = 0;
  drive.traffic.takeDamaged = function () { const out = takeDamaged.call(this); got += out.length; return out; };
  drive.update(1 / 60);
  delete drive.stepPolice;
  delete drive.traffic.takeDamaged;
  assert.ok(got > 0 && s);
});

test('with the map open the car keeps to its own road through a crossing', () => {
  freshRun();
  const roads = drive.world.ground.roads;
  const net = drive.trafficNet;
  let tried = 0;
  let kept = 0;
  const spot = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  for (const road of roads.roads) {
    if (tried >= 6) break;
    if (road.path.closed || road.path.length < 200 || !net.byRoad.has(road.id)) continue;
    let at = -1;
    for (let q = 60; q < road.path.length - 90 && at < 0; q += 4) {
      const p = road.path.sample(q);
      if (roads.query(p.x, p.z, spot, 0, -Infinity, road.heightAt(q) + 1) && spot.road !== road) at = q;
    }
    if (at < 0) continue;
    tried++;
    const s = putOn(road.id, at - 40, 18);
    drive.coasting = null;
    for (let t = 0; t < 4; t += 1 / 60) {
      drive.traffic.agents.length = 0;
      drive.coast(1 / 60);
    }
    const end = road.path.nearest(s.x, s.z);
    const p = road.path.sample(end.s);
    if (Math.hypot(p.x - s.x, p.z - s.z) < road.hwAt(end.s) + 1) kept++;
    drive.coasting = null;
  }
  assert.ok(tried >= 5 && kept === tried, `${kept} of ${tried}`);
});

test('R keeps to the road the car stands on, to the way its traffic goes, and finds a way up from an island under the ocean line', () => {
  const { roads } = ground;
  const at = (id, s) => { const r = roads.byId.get(id); const q = r.path.sample(s); return { ...q, y: r.heightAt(s), yaw: Math.atan2(q.tx, q.tz) }; };
  const back = (x, z, y, yaw) => { drive.car.place(x, z, yaw, drive.ground, y + 0.5); drive.resetToRoad(); return drive.car.state; };
  for (const [id, s] of [['c1-f', 2604], ['c1-r', 1790], ['c1-r', 8912], ['inaho-dote-3', 20]]) {
    if (!roads.byId.has(id)) continue;
    const p = at(id, s);
    const c = back(p.x, p.z, p.y, p.yaw);
    assert.ok(Math.hypot(c.x - p.x, c.z - p.z) < 2, `${id} ${s} moved ${Math.hypot(c.x - p.x, c.z - p.z).toFixed(1)} m`);
  }
  // At a crossing it does not go over to the other road.
  for (const j of ground.junctions.filter((_, i) => i % 40 === 0)) {
    const { road, s } = j.arms[0];
    const q = at(road.id, s);
    const c = back(q.x, q.z, q.y, q.yaw);
    assert.ok(Math.hypot(c.x - q.x, c.z - q.z) < 8, `${road.id} ${s.toFixed()}`);
  }
  const p = at('c1-f', 2350);
  const with0 = () => Math.sin(drive.car.state.yaw) * p.tx + Math.cos(drive.car.state.yaw) * p.tz;
  back(p.x, p.z, p.y, p.yaw + 2.2);
  assert.ok(with0() > 0.99, 'R sets it down with the traffic');
  drive.placeOnRoadNear(p.x, p.z, p.yaw + 2.2);
  assert.ok(with0() > 0.99, 'and so does a tow');
  const c = back(-3424, 3929, 4, 0);
  assert.ok(c.y > 9, `on the deck again, at ${c.y.toFixed(1)} m`);
});

test('a wreck loses its cargo and comes back with fuel; a pump sells fuel to who cannot pay for a tire; a lay-by keeps the name of its road', () => {
  drive.jobs.streak = 0;
  takeJob('crate');
  assert.ok(drive.jobs.job);
  const s = putOn('c1-f', 2350);
  Object.assign(s, { totaled: true, hull: 0, fuel: 0, wreckAge: 99 });
  drive.playerTotaled(s, 10, 0);
  assert.equal(drive.jobs.job, null);
  drive.towWreck(s);
  assert.ok(drive.car.state.fuel >= 5);

  const st = drive.world.scatter.stations[0];
  const pump = st.pumps[0];
  const c = drive.car.state;
  drive.car.place(pump.x + 1.5, pump.z, 0, drive.ground, st.pad.h + 0.5);
  Object.assign(c, { vx: 0, vz: 0, speed: 0, fuel: 2, tires: ['gone', 'ok', 'ok', 'ok'] });
  drive.money = 400;
  assert.ok(drive.nearPump());
  driver.held.add('interact');
  run(0.5);
  driver.held.delete('interact');
  assert.ok(drive.car.state.fuel > 2, `fuel ${drive.car.state.fuel}`);

  const lay = ground.aprons.find((p) => !p.name && p.road && p.road.def.cls !== 'street');
  assert.equal(drive.areaName(lay.cx, ground.at(lay.cx, lay.cz).h, lay.cz), lay.road.name);
});

test('the wall of the expressway over the gorge has no hole at the ramps', () => {
  const r = ground.roads.byId.get('c1-r');
  for (const angle of [0.2, 0.3, 0.45]) {
    for (const from of [1745, 1749, 1755]) {
      const q = r.path.sample(from);
      const yaw = Math.atan2(q.tx, q.tz) + angle;
      drive.traffic.agents.length = 0;
      drive.car.place(q.x + q.tz * 3.5, q.z - q.tx * 3.5, yaw, drive.ground, r.heightAt(from) + 0.3);
      Object.assign(drive.car.state, { vx: Math.sin(yaw) * 25, vz: Math.cos(yaw) * 25, speed: 25, hull: 1, totaled: false });
      run(1.5);
      assert.ok(drive.car.state.y > r.heightAt(from) - 3, `from ${from}, ${angle} rad: ${drive.car.state.y.toFixed(1)} m`);
    }
  }
});

test('the brake never puts an automatic into reverse at speed', () => {
  const s = putOn('c1-f', 3000);
  Object.assign(s, { vx: -Math.sin(s.yaw) * 27, vz: -Math.cos(s.yaw) * 27, speed: 27 });
  driver.pedals = { brake: 1 };
  let least = 27;
  for (let i = 0; i < 40; i++) {
    drive.traffic.agents.length = 0;
    run(0.1);
    least = Math.min(least, s.speed);
  }
  driver.pedals = {};
  assert.ok(least < 1 && s.blowCount === 0, `slowest ${least.toFixed(1)} m/s`);
});

test('a racer close behind does not hide the one ahead from a duel; Escape pauses a takedown shot from its first frame; R waits for GO', () => {
  const a = meetRacer(40);
  const s = drive.car.state;
  const behind = { ...a, id: a.id + 1, x: s.x - Math.sin(s.yaw) * 15, z: s.z - Math.cos(s.yaw) * 15 };
  drive.traffic.agents = [behind, a];
  assert.equal(drive.challengeable(s)?.agent, a);
  input.hit.add('Escape');
  assert.equal(drive.stepTakedown(1 / 60), 'pause');
  input.hit.clear();
  drive.start(CARS[3], 0);
  drive.placeOnRally();
  drive.startRally();
  assert.equal(drive.rally.state, 'countdown');
  run(1 / 60, ['reset']);
  assert.equal(drive.rally.penalty, 0);
  drive.rally.abort();
  drive.endRally();
});

test('a driver stuck behind a parked player backs off to go round, but waits behind one at a red light', () => {
  const s = putOn('tani', 1500);
  run(0.1);
  assert.equal(drive.traffic.playerParked, true);
  const { lane, s: at } = drive.traffic.playerOn;
  const a = { id: 1, s: at - 7, x: s.x - Math.sin(s.yaw) * 7, y: s.y, z: s.z - Math.cos(s.yaw) * 7, yaw: s.yaw, still: 9, lane, man: null };
  const { roomFor, openAhead } = drive.traffic;
  Object.assign(drive.traffic, { roomFor: () => true, openAhead: () => 99 });
  drive.traffic.backOff(a, lane, s);
  assert.ok(a.man);
  Object.assign(a, { man: null, backedAt: undefined });
  drive.traffic.playerParked = false;
  drive.traffic.backOff(a, lane, s);
  assert.equal(a.man, null);
  Object.assign(drive.traffic, { roomFor, openAhead });
});

test('a customer\'s car is paid by the state it comes to a garage in, not mended there first', () => {
  const to = drive.jobs.places.find((p) => p.kind === 'garage');
  const from = drive.jobs.places.find((p) => p.kind === 'station') ?? drive.jobs.places.find((p) => p.kind !== 'garage');
  drive.start(CARS[0], 0);
  drive.jobs.streak = 0;
  takeJob('car');
  assert.ok(drive.own);
  drive.jobs.job.to = to;
  drive.jobs.job.from = from;
  const pay = drive.jobs.job.pay;
  drive.car.state.hull = 0.35;
  drive.money = 100000;
  arrive(to);
  run(2);
  assert.equal(drive.jobs.job, null);
  assert.ok(Math.abs(drive.money - 100000 - pay * 0.35) < 1500, `${drive.money - 100000} of ${pay}`);
});

test('what another tab saved counts from the menu on', async () => {
  const { store } = await import('../src/core/store.js');
  const was = { money: drive.money, jobs: drive.jobs.save?.() };
  store.set('money', 912345);
  store.set('jobs', { done: 7, streak: 2 });
  drive.recall();
  assert.deepEqual([drive.money, drive.jobs.done, drive.jobs.streak, drive.arsenal.run === drive.run.mods], [912345, 7, 2, true]);
  drive.money = was.money;
  store.set('money', was.money);
  drive.jobs.streak = 0;
});

test('the sea cave\'s mouths, the lay-bys\' machines and the names of three places', () => {
  const free = (id, s) => {
    const r = ground.roads.byId.get(id);
    const q = r.path.sample(s);
    return [-1, 1].map((k) => drive.colliders.probe(q.x + q.tz * k * (r.hwAt(s) + 1.2), q.z - q.tx * k * (r.hwAt(s) + 1.2), 0.5, r.heightAt(s) + 0.6));
  };
  assert.ok(ground.portals.filter((p) => p.road.def.cave).length === 4);
  for (const p of ground.portals.filter((q) => q.road.def.cave)) {
    const at = p.road.path.nearest(p.x + Math.sin(p.yaw) * 5, p.z + Math.cos(p.yaw) * 5).s;
    assert.deepEqual(free(p.road.id, at), [null, null], `${p.road.id} at ${at.toFixed(0)}`);
  }
  const bays = ground.aprons.filter((p) => p.layby);
  for (let i = 0; i < bays.length; i += 3) {
    const e = laybyExtra(bays[i], i);
    assert.ok(drive.colliders.probe(e.x, e.z, 0.2, e.y + 0.4), `lay-by ${i}`);
  }
  const names = [[-2560, 3150], [2440, -1110], [-3180, 2450], [2148, 1370], [900, 1000]].map(([x, z]) => zoneAt(x, z)?.name);
  assert.deepEqual(names, ['TALA PORT', 'GYOKO HARBOR', 'HANAMACHI', 'HOSHI ISLAND', 'ISO']);
});

test('one hold of the key at a pump is one service, and what cannot be paid hides nothing', () => {
  const st = drive.world.scatter.stations[0];
  const at = (fuel, money, more = {}) => {
    drive.start(CARS[0], 0);
    drive.toPump(st);
    drive.money = money;
    Object.assign(drive.car.state, { fuel, vx: 0, vz: 0, speed: 0, ...more });
    run(0.3);
    return drive.car.state;
  };
  const said = [];
  const say = drive.hud.prompt;
  drive.hud.prompt = (text) => said.push(text);
  try {
    const tank = CARS[0].fuel.tank;
    let s = at(tank - 5, 100000, { n2o: 0.2, damage: 0.4 });
    driver.held.add('interact');
    run(8);
    assert.ok(s.fuel > tank - 0.1 && s.damage > 0.3 && s.n2o < 0.3, 'the tank and nothing else');
    assert.match(said.at(-1), /HOLD \{interact\} REPAIR/);
    driver.held.clear();
    run(0.1);
    driver.held.add('interact');
    run(8);
    assert.ok(s.damage < 0.02 && s.n2o < 0.3, 'the repair and nothing else');
    driver.held.clear();
    s = at(tank, 3000, { n2o: 0.8, hull: 0.5 });
    assert.match(said.at(-1), /FILL NITROUS/);
    s = at(5, 100000, { damage: 1 });
    assert.match(said.at(-1), /REFUEL/, 'a ruined engine drives, an empty tank does not');
    s = at(tank, 3000, { damage: 1 });
    assert.match(said.at(-1), /REPAIR .*\nNOT ENOUGH MONEY$/);
  } finally {
    drive.hud.prompt = say;
    driver.held.clear();
  }
});

test('a car towed with the map open stays where it was put', () => {
  const s = putOn('c1-f', 3000, 50);
  for (let i = 0; i < 30; i++) drive.coast(1 / 60);
  assert.ok(drive.coasting.speed > 40);
  drive.placeOnRoadNear(s.x + 200, s.z, s.yaw);
  for (let i = 0; i < 300; i++) {
    drive.traffic.agents.length = 0;
    drive.coast(1 / 60);
  }
  assert.ok(drive.car.state.speed < 2, `it drives off at ${drive.car.state.speed.toFixed(1)} m/s`);
  drive.coasting = null;
});

test('leaving a pursuit names what is lost, and a wreck is out of its race', () => {
  freshRun();
  drive.run.slots[0] = { id: 'emp', level: 1 };
  putOn('c1-f', 3000, 20);
  drive.chaseProvoke = true;
  run(0.2);
  assert.ok(drive.police.active);
  drive.start(CARS[0], 0);
  assert.match(toasts.at(-1), /YOU LEFT A PURSUIT[^]*1 WEAPON LOST/);
  const race = { player: { at: 0 }, cars: [] };
  drive.races.list.push(race);
  drive.races.drop('TOTALED');
  assert.equal(race.player, null);
  assert.deepEqual(drive.races.takeNews().at(-1), { type: 'out', reason: 'TOTALED' });
  drive.races.list.splice(drive.races.list.indexOf(race), 1);
  drive.races.drop('TOTALED');
  assert.deepEqual(drive.races.takeNews(), []);
  freshRun();
});

test('an engine that revs and nitrous have ruined still drives, says so once, and a garage or a pump mends it', () => {
  freshRun();
  const s = putOn('c1-f', 3000, 40);
  const said = [];
  const { banner } = drive;
  drive.banner = (/** @type {string} */ text) => said.push(text);
  s.damage = 0.49;
  run(0.05);
  assert.deepEqual(said, []);
  s.damage = 1;
  run(2);
  assert.deepEqual(said, ['ENGINE DAMAGED']);
  assert.ok(s.engineOn && !s.totaled && s.hull > 0.9);
  assert.ok(s.fx.steam > 0.9 && s.fx.coughs > 0, `steam ${s.fx.steam}, ${s.fx.coughs} coughs`);
  drive.mend(s);
  run(1.2);
  assert.ok(s.fx.steam < 0.05);
  drive.banner = banner;
});
