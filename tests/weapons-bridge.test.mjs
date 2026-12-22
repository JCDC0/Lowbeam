import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadNetwork } from '../src/world/roads.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim, SWARM_SLOTS } from '../src/traffic/sim.js';
import { barOn } from '../src/police/lights.js';
import { sirenVoices } from '../src/audio/siren.js';
import { Heli, Skyline } from '../src/police/heli.js';
import { Arsenal, WEAPONS } from '../src/weapons/arsenal.js';
import { NitrousEarn } from '../src/vehicles/nitrous-earn.js';
import {
  ARSENAL_RANGE,
  WEAPON_PAIRS,
  applyEarn,
  applyEffects,
  applyPlayerMotion,
  buildScene,
  earnScene,
  nextWeaponPair,
  pairLabel,
  savedSlots,
  setBars,
} from '../src/weapons/bridge.js';

function makeNet() {
  const roads = new RoadNetwork([
    {
      id: 'two-way',
      name: 'Two Way Test',
      cls: 'street',
      surface: 'asphalt',
      hw: 5,
      lanes: 2,
      oneway: false,
      priority: 1,
      limit: 60,
      points: [[0, 0], [0, 400]],
    },
    {
      id: 'one-way',
      name: 'One Way Test',
      cls: 'expressway',
      surface: 'asphalt',
      hw: 5,
      lanes: 2,
      oneway: true,
      priority: 2,
      limit: 100,
      points: [[100, 0], [100, 400]],
    },
  ]);
  return new TrafficNet(roads);
}

function makeSim(net = makeNet()) {
  return new TrafficSim(net, { seed: 9, target: 0, rivals: 0, patrols: 0 });
}

function spawnCar(sim, kindId, lane, s, opts = {}) {
  const a = sim.spawnUnitOn(kindId, { lane, s, speed: opts.speed ?? 20 });
  if (opts.x !== undefined) a.x = opts.x;
  if (opts.y !== undefined) a.y = opts.y;
  if (opts.z !== undefined) a.z = opts.z;
  if (opts.yaw !== undefined) a.yaw = opts.yaw;
  if (opts.vx !== undefined) a.vx = opts.vx;
  if (opts.vz !== undefined) a.vz = opts.vz;
  if (opts.speed !== undefined) a.speed = opts.speed;
  if (opts.pursuit !== undefined) a.pursuit = opts.pursuit;
  if (opts.free !== undefined) a.free = opts.free;
  if (opts.hp !== undefined) a.hp = opts.hp;
  return a;
}

function spawnCiv(sim, lane, s, opts = {}) {
  const q = sim.net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const a = {
    id: sim.nextId++,
    kind: { id: opts.kindId ?? 'sedan', name: 'Sedan', length: 4.5, width: 1.8, height: 1.4, mass: 1350, accel: 2.4, speed: [1, 1], weights: {}, paint: [0xffffff] },
    paint: 0xffffff,
    lane,
    s,
    speed: opts.speed ?? 20,
    factor: 1,
    x: opts.x ?? q.x,
    y: opts.y ?? q.y,
    z: opts.z ?? q.z,
    yaw: opts.yaw ?? Math.atan2(q.tx, q.tz),
    vx: opts.vx ?? 0,
    vz: opts.vz ?? (opts.speed ?? 20),
    yawRate: 0,
    ex: 0,
    ez: 0,
    cap: Infinity,
    capUntil: 0,
    plan: null,
    end: null,
    changeDuration: 0,
    changeTimer: 0,
    changeStartX: 0,
    changeStartZ: 0,
    changePrevEx: 0,
    changePrevEz: 0,
    mode: opts.mode ?? 'drive',
    age: 0,
    wreckAge: 0,
    laneHold: 0,
    duel: false,
    signal: 0,
    signalTimer: 0,
    signalTarget: null,
    nextChange: 99,
    inertia: 2000,
    brake: 0,
    fade: opts.fade ?? 1,
  };
  sim.agents.push(/** @type {any} */ (a));
  return a;
}

function makePlayer(over = {}) {
  return {
    x: 0,
    y: 0,
    z: 100,
    yaw: 0,
    vx: 0,
    vz: 30,
    yawRate: 0,
    speed: 30,
    n2o: 0.4,
    n2oOn: false,
    stallTime: 0,
    ...over,
  };
}

test('weapon pair helpers validate saved slots and step through all three pairs', () => {
  assert.equal(WEAPON_PAIRS.length, 3);
  assert.deepEqual(savedSlots(null), ['emp', 'shockwave']);
  assert.deepEqual(savedSlots(['emp', 'emp']), ['emp', 'shockwave']);
  assert.deepEqual(savedSlots(['laser', 'mine']), ['emp', 'shockwave']);
  assert.deepEqual(savedSlots(['shockwave', 'mine']), ['shockwave', 'mine']);

  assert.equal(pairLabel(['emp', 'shockwave']), 'EMP + SHOCKWAVE');
  assert.equal(pairLabel(['emp', 'mine']), 'EMP + MINE');
  assert.equal(pairLabel(['shockwave', 'mine']), 'SHOCKWAVE + MINE');

  const p1 = nextWeaponPair(['emp', 'shockwave']);
  assert.deepEqual(p1, ['emp', 'mine']);
  const p2 = nextWeaponPair(p1);
  assert.deepEqual(p2, ['shockwave', 'mine']);
  const p3 = nextWeaponPair(p2);
  assert.deepEqual(p3, ['emp', 'shockwave']);
  assert.deepEqual(nextWeaponPair(['emp', 'shockwave'], -1), ['shockwave', 'mine']);
});

test('buildScene populates every Arsenal scene field, filters to 130 m, maps swarm slot roles and checks clear lines', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const nearUnit = spawnCar(sim, 'police-fast', lane, 120, { x: 0, z: 120, vx: 1, vz: 2, yaw: 0.1, pursuit: 'chase' });
  nearUnit.slotId = SWARM_SLOTS.findIndex((s) => s.role === 'front');
  const farUnit = spawnCar(sim, 'police', lane, 260, { x: 0, z: 100 + ARSENAL_RANGE + 1, pursuit: 'chase' });
  const civ = spawnCiv(sim, lane, 115, { x: 2, z: 115, kindId: 'sedan' });
  const racer = spawnCiv(sim, lane, 118, { x: -2, z: 118, kindId: 'rv-hayate' });
  const wreck = spawnCiv(sim, lane, 112, { x: 0, z: 112, mode: 'wreck' });
  const parkedHeli = { x: 10, y: 20, z: 110, state: 'parked' };
  const flyingHeli = { x: 0, y: 30, z: 160, state: 'chase' };

  const scene = buildScene({
    player: makePlayer({ x: 0, y: 0, z: 100, yaw: 0.2, vx: 3, vz: 25, speed: Math.hypot(3, 25) }),
    agents: [nearUnit, farUnit, civ, racer, wreck],
    helis: [parkedHeli, flyingHeli],
    fire: [true, false],
    heat: 4,
    chase: 'pursuit',
    chaseTime: 18,
    rally: true,
    clear: (a) => a.x >= 0,
  });

  assert.equal(scene.player.x, 0);
  assert.equal(scene.player.z, 100);
  assert.equal(scene.player.yaw, 0.2);
  assert.equal(scene.player.vx, 3);
  assert.equal(scene.player.vz, 25);
  assert.deepEqual(scene.fire, [true, false]);
  assert.equal(scene.heat, 4);
  assert.equal(scene.chase, 'pursuit');
  assert.equal(scene.chaseTime, 18);
  assert.equal(scene.rally, true);

  assert.equal(scene.cars.length, 3);
  const u = scene.cars.find((c) => c.id === nearUnit.id);
  assert.ok(u);
  assert.equal(u.unit, true);
  assert.equal(u.racer, false);
  assert.equal(u.kind, 'police-fast');
  assert.equal(u.slot, 'front');
  assert.equal(u.mass, nearUnit.kind.mass);
  assert.equal(u.clear, true);

  const cv = scene.cars.find((c) => c.id === civ.id);
  assert.ok(cv);
  assert.equal(cv.unit, false);
  assert.equal(cv.racer, false);
  assert.equal(cv.slot, null);

  const rv = scene.cars.find((c) => c.id === racer.id);
  assert.ok(rv);
  assert.equal(rv.racer, true);
  assert.equal(rv.clear, false);

  assert.equal(scene.helis.length, 1);
  assert.equal(scene.helis[0].id, 1);
  assert.equal(scene.helis[0].clear, true);
});

test('earnScene checks oncoming only on two-way roads, draft from nearest in line, hits, takedowns and bottle cap rules', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const twoFwd = net.lane('two-way', 1, 0);
  const twoRev = net.lane('two-way', -1, 0);
  const oneFwd = net.lane('one-way', 1, 0);
  const qFwd = net.sample(twoFwd, 100, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const qRev = net.sample(twoRev, 100, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const qOne = net.sample(oneFwd, 100, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });

  const oncomingRes = earnScene({
    player: makePlayer({ x: qRev.x, y: qRev.y, z: qRev.z, yaw: 0, vx: 0, vz: 30, speed: 30 }),
    net,
  });
  assert.equal(oncomingRes.oncoming, true);

  const sameWayRes = earnScene({
    player: makePlayer({ x: qFwd.x, y: qFwd.y, z: qFwd.z, yaw: 0, vx: 0, vz: 30, speed: 30 }),
    net,
  });
  assert.equal(sameWayRes.oncoming, false);

  const oneWayWrongRes = earnScene({
    player: makePlayer({ x: qOne.x, y: qOne.y, z: qOne.z, yaw: Math.PI, vx: 0, vz: -30, speed: 30 }),
    net,
  });
  assert.equal(oneWayWrongRes.oncoming, false);

  const aheadNear = spawnCiv(sim, twoFwd, 114, { x: 0.4, y: 0, z: 114, yaw: 0, speed: 22, vx: 0, vz: 22 });
  const aheadFar = spawnCiv(sim, twoFwd, 130, { x: 0, y: 0, z: 130, yaw: 0, speed: 25, vx: 0, vz: 25 });
  const offLine = spawnCiv(sim, twoFwd, 108, { x: 3.0, y: 0, z: 108, yaw: 0, speed: 20, vx: 0, vz: 20 });

  const fullScene = earnScene({
    player: makePlayer({ x: 0, y: 0, z: 100, yaw: 0, vx: 0, vz: 35, speed: 35, n2o: 0.5, n2oOn: false }),
    agents: [aheadFar, offLine, aheadNear],
    hits: [10, 12],
    takedowns: 1,
    time: 5,
  });
  assert.equal(fullScene.fill, 0.5);
  assert.equal(fullScene.burning, false);
  assert.deepEqual(fullScene.hits, [10, 12]);
  assert.equal(fullScene.takedowns, 1);
  assert.ok(fullScene.draft);
  assert.equal(fullScene.draft.speed, 22);
  assert.ok(Math.abs(fullScene.draft.gap - (14 - 4.5)) < 1e-6);

  const earn = new NitrousEarn();
  const arsenal = new Arsenal();
  const player = makePlayer({ n2o: 0.9, n2oOn: false });
  const res = earn.step(0.5, earnScene({ player, hits: [12], takedowns: 1 }));
  applyEarn(res, player, arsenal);
  assert.equal(player.n2o, 1);
  assert.ok(arsenal.bars > 1 + 0.3);

  const burningPlayer = makePlayer({ n2o: 0.5, n2oOn: true });
  const burnBars = arsenal.bars;
  const burnRes = earn.step(0.5, earnScene({ player: burningPlayer, takedowns: 2 }));
  applyEarn(burnRes, burningPlayer, arsenal);
  assert.equal(burningPlayer.n2o, 0.5);
  assert.equal(arsenal.bars, burnBars);
});

test('near misses count once per oncoming agent per 3 seconds', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const rev = net.lane('two-way', -1, 0);
  const agent = spawnCiv(sim, rev, 100, { x: 2.8, y: 0, z: 100, yaw: Math.PI, vx: 0, vz: -15, speed: 15 });
  const tooWide = spawnCiv(sim, rev, 100, { x: 4.0, y: 0, z: 100, yaw: Math.PI, vx: 0, vz: -15, speed: 15 });
  const tooSlow = spawnCiv(sim, rev, 100, { x: 2.4, y: 0, z: 100, yaw: Math.PI, vx: 0, vz: -2, speed: 2 });
  const log = new Map();
  const p = makePlayer({ x: 0, y: 0, z: 100, yaw: 0, vx: 0, vz: 25, speed: 25 });

  const s1 = earnScene({ player: p, agents: [agent, tooWide, tooSlow], time: 1.0, nearMissLog: log });
  assert.equal(s1.nearMisses, 1);

  const s2 = earnScene({ player: p, agents: [agent], time: 2.5, nearMissLog: log });
  assert.equal(s2.nearMisses, 0);

  const s3 = earnScene({ player: p, agents: [agent], time: 4.0, nearMissLog: log });
  assert.equal(s3.nearMisses, 1);
});

test('stalled unit coasts with bar and siren off and half turn rate, then comes back', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const u = spawnCar(sim, 'police', lane, 100, { x: 0, z: 100, yaw: 0, vx: 0, vz: 25, speed: 25, pursuit: 'chase', free: true });
  const player = makePlayer({ x: 40, z: 120, speed: 25, vx: 0, vz: 25 });

  applyEffects([{ type: 'stall', id: u.id, time: 0.5 }], sim, player);
  assert.equal(barOn(u), false);
  assert.equal(sirenVoices([u], player, 1).length, 0);

  const v0 = u.speed;
  const dt = 1 / 30;
  for (let i = 0; i < 6; i++) {
    sim.update(dt, player);
    assert.equal(u.brake, 0);
  }
  assert.ok(u.speed < v0 && u.speed > v0 - 1.5);
  assert.ok(u.yawRate > 0 && u.yawRate <= (0.5 * 8) / Math.max(1, u.speed) + 1e-6);

  for (let i = 0; i < 20; i++) sim.update(dt, player);
  assert.equal(u.stallTime, 0);
  assert.equal(barOn(u), true);
  assert.equal(sirenVoices([u], player, 2).length, 1);
});

test('pushed Rhino moves less than a pushed cruiser, and pushed units return to the chase when settled', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const cruiser = spawnCar(sim, 'police', lane, 110, { x: 0, z: 110, vx: 0, vz: 0, speed: 0, pursuit: 'chase', free: true });
  const rhino = spawnCar(sim, 'police-heavy', lane, 110, { x: 0, z: 110, vx: 0, vz: 0, speed: 0, pursuit: 'chase', free: true });
  const player = makePlayer({ x: 0, z: 100, yaw: 0, vx: 0, vz: 0, speed: 0 });

  const arsenal = new Arsenal({ slots: ['shockwave', 'mine'] });
  const scene = buildScene({
    player,
    agents: [cruiser, rhino],
    fire: [true, false],
    heat: 2,
    chase: 'pursuit',
    chaseTime: 20,
  });
  const { effects } = arsenal.step(1 / 60, scene);
  applyEffects(effects, sim, player);

  assert.equal(cruiser.mode, 'knocked');
  assert.equal(rhino.mode, 'knocked');
  assert.ok(Math.hypot(rhino.vx, rhino.vz) < Math.hypot(cruiser.vx, cruiser.vz));

  const cStartZ = cruiser.z;
  const rStartZ = rhino.z;
  sim.update(1 / 30, player);
  assert.ok(rhino.z - rStartZ < cruiser.z - cStartZ);

  cruiser.yawRate = 0;
  cruiser.vx = 0;
  cruiser.vz = 0;
  cruiser.speed = 0;
  for (let i = 0; i < 40; i++) sim.update(1 / 30, player);
  assert.equal(cruiser.mode, 'drive');
  assert.equal(cruiser.pursuit, 'chase');
});

test('slow and damage effects hit real TrafficSim agents and a unit killed by a mine pays the player', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const slowed = spawnCar(sim, 'police', lane, 120, { x: 0, z: 120, vx: 0, vz: 30, speed: 30, pursuit: 'chase' });
  const player = makePlayer({ x: 0, z: 100, yaw: 0, vx: 0, vz: 30, speed: 30 });

  applyEffects([{ type: 'slow', id: slowed.id, keep: 0.35, spin: 4, damage: 10 }], sim, player);
  assert.equal(slowed.mode, 'knocked');
  assert.ok(Math.abs(slowed.speed - 10.5) < 1e-6);
  assert.equal(slowed.yawRate, 4);
  assert.equal(slowed.hp, 90);
  assert.equal(slowed.playerHitAt, sim.time);

  const doomed = spawnCar(sim, 'police', lane, 100, { x: 0, z: 96, vx: 0, vz: 20, speed: 20, pursuit: 'chase', hp: 20 });
  const arsenal = new Arsenal({ slots: ['mine', 'emp'] });
  const drop = arsenal.step(1 / 60, buildScene({ player, agents: [], fire: [true, false] }));
  applyEffects(drop.effects, sim, player);
  assert.equal(drop.view.mines.length, 1);

  let detEffects = [];
  for (let i = 0; i < 50; i++) {
    const r = arsenal.step(1 / 60, buildScene({ player: { ...player, z: 140 }, agents: [doomed] }));
    if (r.effects.length) {
      detEffects = r.effects;
      break;
    }
  }
  assert.ok(detEffects.some((e) => e.type === 'slow' && e.id === doomed.id));
  applyEffects(detEffects, sim, player);
  assert.equal(doomed.destroyed, true);
  assert.equal(doomed.mode, 'wreck');

  const ev = sim.takeEvents();
  assert.deepEqual(ev.destroyed, ['police']);
  assert.deepEqual(ev.selfWrecks, []);

  const earn = new NitrousEarn();
  const res = earn.step(1 / 60, earnScene({ player, takedowns: ev.destroyed.length }));
  assert.equal(res.reasons[0]?.kind, 'takedown');
  assert.equal(res.charge, 0.3);
});

test('heliBlind suppresses helicopter sight and player effects never produce NaN', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const pad = { x: 0, y: 10, z: 0, yaw: 0 };
  const heli = new Heli(pad, { slot: 0, sky: true });
  heli.launch();
  heli.x = 0;
  heli.y = 32;
  heli.z = 100;
  heli.spot.x = 0;
  heli.spot.y = 0;
  heli.spot.z = 100;
  const skyline = new Skyline(() => 0, [], 200);
  const player = makePlayer({ x: 0, y: 0, z: 100, vx: 0, vz: 20, yawRate: 0.2, speed: 20 });
  const heliWorld = { target: player, skyline, groundAt: () => 0 };

  heli.update(1 / 60, heliWorld);
  assert.equal(heli.spot.sees, true);

  applyEffects([
    { type: 'heliBlind', id: 0, time: 6 },
    { type: 'playerStall', time: 1.6 },
    { type: 'playerPush', dvx: 5, dvz: -2 },
    { type: 'playerSlow', keep: 0.5, spin: 0.6 },
  ], sim, player, [heli]);

  heli.update(1 / 60, heliWorld);
  assert.equal(heli.spot.sees, false);
  assert.equal(player.stallTime, 1.6);
  assert.ok(Math.abs(player.vx - 2.5) < 1e-6);
  assert.ok(Math.abs(player.vz - 9) < 1e-6);
  assert.ok(Math.abs(player.yawRate - 0.8) < 1e-6);

  applyPlayerMotion(player, { type: 'playerPush', dvx: NaN, dvz: Infinity });
  applyPlayerMotion(player, { type: 'playerSlow', keep: NaN, spin: NaN });
  assert.ok(Number.isFinite(player.vx));
  assert.ok(Number.isFinite(player.vz));
  assert.ok(Number.isFinite(player.yawRate));
  assert.ok(Number.isFinite(player.speed));

  const badPlayer = { vx: NaN, vz: NaN, yawRate: NaN, speed: NaN };
  applyPlayerMotion(badPlayer, { type: 'playerPush', dvx: 4, dvz: 3 });
  assert.equal(badPlayer.vx, 4);
  assert.equal(badPlayer.vz, 3);
  assert.equal(badPlayer.yawRate, 0);
  assert.equal(badPlayer.speed, 5);

  const arsenal = new Arsenal();
  assert.equal(setBars(arsenal, 9), 3);
  assert.equal(setBars(arsenal, -2), 0);
  assert.equal(setBars(arsenal, NaN), 0);
  assert.equal(WEAPONS.emp.cost, 1);
});

test('collideWithPlayer records playerHits for live units and ignores destroyed wrecks', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const live = spawnCar(sim, 'police', lane, 100, { x: 0, y: 0, z: 3.6, vx: 0, vz: 0, yaw: 0, speed: 0, pursuit: 'chase' });
  const spec = { mass: 1300, width: 1.8, length: 4.4, cgToFront: 1.2, wheelbase: 2.5, yawInertia: 2000 };
  const p = /** @type {any} */ ({ x: 0, y: 0, z: 0, vx: 0, vz: 10, yaw: 0, yawRate: 0, speed: 10 });
  sim.collideWithPlayer(p, /** @type {any} */ (spec));
  const ev1 = sim.takeEvents();
  assert.equal(ev1.playerHits.length, 1);
  assert.ok(ev1.playerHits[0] >= 2);
  assert.equal(sim.takeEvents().playerHits.length, 0);

  live.destroyed = true;
  live.mode = 'wreck';
  live.x = 0;
  live.y = 0;
  live.z = 3.6;
  live.vx = 0;
  live.vz = 0;
  p.x = 0;
  p.z = 0;
  p.vx = 0;
  p.vz = 10;
  sim.collideWithPlayer(p, /** @type {any} */ (spec));
  assert.equal(sim.takeEvents().playerHits.length, 0);
});
