import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadNetwork } from '../src/world/roads.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim, SWARM_SLOTS } from '../src/traffic/sim.js';
import { barOn } from '../src/police/lights.js';
import { sirenVoices } from '../src/audio/siren.js';
import { Heli, Skyline } from '../src/police/heli.js';
import { Arsenal, RACER_WEAPONS, WEAPONS, racerHas, racerKit } from '../src/weapons/arsenal.js';
import { OilSlicks } from '../src/world/oil.js';
import { NitrousEarn } from '../src/vehicles/nitrous-earn.js';
import {
  ARSENAL_RANGE,
  applyEarn,
  applyEffects,
  applyPlayerMotion,
  armedTagInfo,
  buildScene,
  earnScene,
  setBars,
  straightRoadAhead,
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
    id: opts.id ?? sim.nextId++,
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
    hostile: opts.hostile ?? 0,
    quarry: opts.quarry ?? null,
    chasedBy: opts.chasedBy ?? null,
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

test('buildScene populates duel, hostility, quarry/chasedBy, 3 fire entries, 130 m filter and clear lines', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const nearUnit = spawnCar(sim, 'police-fast', lane, 120, { x: 0, z: 120, vx: 1, vz: 2, yaw: 0.1, pursuit: 'chase' });
  nearUnit.slotId = SWARM_SLOTS.findIndex((s) => s.role === 'front');
  const farUnit = spawnCar(sim, 'police', lane, 260, { x: 0, z: 100 + ARSENAL_RANGE + 1, pursuit: 'chase' });
  const civ = spawnCiv(sim, lane, 115, { x: 2, z: 115, kindId: 'sedan' });
  const racer = spawnCiv(sim, lane, 118, { x: -2, z: 118, kindId: 'rv-hayate', hostile: 18, chasedBy: nearUnit.id });
  nearUnit.quarry = /** @type {any} */ (racer);
  const wreck = spawnCiv(sim, lane, 112, { x: 0, z: 112, mode: 'wreck' });
  const parkedHeli = { x: 10, y: 20, z: 110, state: 'parked' };
  const flyingHeli = { x: 0, y: 30, z: 160, state: 'chase' };

  const scene = buildScene({
    player: makePlayer({ x: 0, y: 0, z: 100, yaw: 0.2, vx: 3, vz: 25, speed: Math.hypot(3, 25) }),
    agents: [nearUnit, farUnit, civ, racer, wreck],
    helis: [parkedHeli, flyingHeli],
    fire: [true, false, true],
    heat: 4,
    chase: 'pursuit',
    chaseTime: 18,
    rally: true,
    duel: racer.id,
    duelTime: 4.5,
    clear: (a) => a.x >= 0,
  });

  assert.deepEqual(scene.fire, [true, false, true, false, false]);
  assert.equal(scene.duel, racer.id);
  assert.equal(scene.duelTime, 4.5);
  assert.equal(scene.cars.length, 3);

  const u = scene.cars.find((c) => c.id === nearUnit.id);
  assert.ok(u);
  assert.equal(u.unit, true);
  assert.equal(u.slot, 'front');
  assert.equal(u.quarry, racer.id);
  assert.equal(u.clear, true);

  const rv = scene.cars.find((c) => c.id === racer.id);
  assert.ok(rv);
  assert.equal(rv.racer, true);
  assert.equal(rv.hostile, 18);
  assert.equal(rv.chasedBy, nearUnit.id);
  assert.equal(rv.clear, false);

  assert.equal(scene.helis.length, 1);
  assert.equal(scene.helis[0].id, 1);
  assert.equal(scene.helis[0].y, 30);
  assert.equal(scene.helis[0].state, 'chase');
  assert.equal(scene.helis[0].clear, true);
  assert.equal(typeof scene.clearPair, 'function');
  assert.equal(scene.clearPair(nearUnit.id, civ.id), true);
  assert.equal(scene.clearPair(racer.id, civ.id), false);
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

  assert.equal(earnScene({ player: makePlayer({ x: qRev.x, y: qRev.y, z: qRev.z, yaw: 0, vx: 0, vz: 30, speed: 30 }), net }).oncoming, true);
  assert.equal(earnScene({ player: makePlayer({ x: qFwd.x, y: qFwd.y, z: qFwd.z, yaw: 0, vx: 0, vz: 30, speed: 30 }), net }).oncoming, false);
  assert.equal(earnScene({ player: makePlayer({ x: qOne.x, y: qOne.y, z: qOne.z, yaw: Math.PI, vx: 0, vz: -30, speed: 30 }), net }).oncoming, false);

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
  assert.ok(fullScene.draft);
  assert.equal(fullScene.draft.speed, 22);
  assert.ok(Math.abs(fullScene.draft.gap - (14 - 4.5)) < 1e-6);

  const earn = new NitrousEarn();
  const arsenal = new Arsenal();
  const player = makePlayer({ n2o: 0.9, n2oOn: false });
  applyEarn(earn.step(0.5, earnScene({ player, hits: [12], takedowns: 1 })), player, arsenal);
  assert.equal(player.n2o, 1);
  assert.ok(arsenal.bars > 1 + 0.3);

  const burningPlayer = makePlayer({ n2o: 0.5, n2oOn: true });
  const burnBars = arsenal.bars;
  applyEarn(earn.step(0.5, earnScene({ player: burningPlayer, takedowns: 2 })), burningPlayer, arsenal);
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

  assert.equal(earnScene({ player: p, agents: [agent, tooWide, tooSlow], time: 1.0, nearMissLog: log }).nearMisses, 1);
  assert.equal(earnScene({ player: p, agents: [agent], time: 2.5, nearMissLog: log }).nearMisses, 0);
  assert.equal(earnScene({ player: p, agents: [agent], time: 4.0, nearMissLog: log }).nearMisses, 1);
});

test('a stalled unit has its bar and siren off, turns no tighter than its tires let it, then comes back', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const u = spawnCar(sim, 'police', lane, 100, { x: 0, z: 100, yaw: 0, vx: 0, vz: 25, speed: 25, pursuit: 'chase', free: true });
  const player = makePlayer({ x: 40, z: 120, speed: 25, vx: 0, vz: 25 });

  applyEffects([{ type: 'stall', id: u.id, time: 1.5, by: 'player' }], sim, player);
  assert.equal(barOn(u), false);
  assert.equal(sirenVoices([u], player, 1).length, 0);

  const dt = 1 / 30;
  for (let i = 0; i < 24; i++) {
    const before = u.speed;
    sim.update(dt, player);
    assert.equal(barOn(u), false);
    assert.ok(Math.abs(u.speed - before) <= 8.5 * dt + 1e-6 && Math.abs(u.yawRate) <= 8 / Math.max(1, Math.min(u.speed, before)) + 1e-6);
  }
  for (let i = 0; i < 24; i++) sim.update(dt, player);
  assert.equal(u.stallTime, 0);
  assert.equal(barOn(u), true);
  assert.equal(sirenVoices([u], player, 2).length, 1);
});

test('applyEffects marks racers hostile only on player hits and never credits racer or police combat', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const racer = spawnCiv(sim, lane, 110, { id: 3, kindId: 'rv-hayate', x: 0, z: 110, speed: 20 });
  const cop = spawnCar(sim, 'police', lane, 120, { x: 0, z: 120, speed: 20, hp: 20, pursuit: 'chase' });
  const player = makePlayer();

  applyEffects([{ type: 'stall', id: racer.id, time: 2, by: 'police' }], sim, player);
  assert.equal(racer.hostile, 0);

  applyEffects([{ type: 'stall', id: racer.id, time: 3.5, by: 'player' }], sim, player);
  assert.equal(racer.hostile, RACER_WEAPONS.hostileTime);

  applyEffects([
    { type: 'slow', id: cop.id, keep: 0.35, spin: 4, damage: 0, by: 'racer' },
    { type: 'damage', id: cop.id, damage: 50, by: 'racer' },
  ], sim, player);
  assert.equal(cop.hp, 20);
  assert.equal(cop.destroyed ?? false, false);
  assert.equal(cop.playerHitAt, undefined);
  assert.deepEqual(sim.takeEvents().destroyed, []);
});

test('pushed Rhino moves less than a pushed cruiser, and pushed units return to the chase when settled', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const cruiser = spawnCar(sim, 'police', lane, 110, { x: 0, z: 110, vx: 0, vz: 0, speed: 0, pursuit: 'chase', free: true });
  const rhino = spawnCar(sim, 'police-heavy', lane, 110, { x: 0, z: 110, vx: 0, vz: 0, speed: 0, pursuit: 'chase', free: true });
  const player = makePlayer({ x: 0, z: 100, yaw: 0, vx: 0, vz: 0, speed: 0 });

  const arsenal = new Arsenal();
  const { effects } = arsenal.step(1 / 60, buildScene({
    player,
    agents: [cruiser, rhino],
    fire: [false, true, false],
    heat: 2,
    chase: 'pursuit',
    chaseTime: 20,
  }));
  applyEffects(effects, sim, player);

  assert.equal(cruiser.mode, 'knocked');
  assert.equal(rhino.mode, 'knocked');
  assert.ok(Math.hypot(rhino.vx, rhino.vz) < Math.hypot(cruiser.vx, cruiser.vz));
});

test('slow and damage effects hit real TrafficSim agents and a unit killed by a player mine pays the player', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const doomed = spawnCar(sim, 'police', lane, 100, { x: 0, z: 96, vx: 0, vz: 20, speed: 20, pursuit: 'chase', hp: 20 });
  const player = makePlayer({ x: 0, z: 100, yaw: 0, vx: 0, vz: 30, speed: 30 });
  const arsenal = new Arsenal();
  const drop = arsenal.step(1 / 60, buildScene({ player, agents: [], fire: [false, false, true] }));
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
  applyEffects(detEffects, sim, player);
  assert.equal(doomed.destroyed, true);
  assert.equal(doomed.mode, 'wreck');
  const ev = sim.takeEvents();
  assert.deepEqual(ev.destroyed, ['police']);
  assert.deepEqual(ev.selfWrecks, []);
});

test('armedTagInfo gates police by heat and slot and racers by hostility or duel', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const fast = spawnCar(sim, 'police-fast', lane, 100, { pursuit: 'chase' });
  const rhino = spawnCar(sim, 'police-heavy', lane, 105, { pursuit: 'chase' });
  rhino.slotId = SWARM_SLOTS.findIndex((s) => s.role === 'door');
  const front = spawnCar(sim, 'police', lane, 110, { pursuit: 'chase' });
  front.slotId = SWARM_SLOTS.findIndex((s) => s.role === 'front');
  const racer = spawnCiv(sim, lane, 115, { id: 5, kindId: 'rv-hayate', hostile: 0 });
  const kit = racerKit(5);

  assert.equal(armedTagInfo(fast, 2, null, null), null);
  assert.equal(armedTagInfo(fast, 3, null, null)?.weapon, 'emp');
  assert.equal(armedTagInfo(fast, 3, null, null)?.side, 'police');
  assert.equal(armedTagInfo(front, 3, null, null), null);
  assert.equal(armedTagInfo(front, 4, null, null)?.weapon, 'mine');
  assert.equal(armedTagInfo(rhino, 4, null, null), null);
  assert.equal(armedTagInfo(rhino, 5, null, null)?.weapon, 'shockwave');

  assert.equal(armedTagInfo(racer, 5, null, null), null);
  assert.equal(armedTagInfo(racer, 0, 5, null)?.weapon, kit[0]);
  assert.equal(armedTagInfo(racer, 0, 5, null, kit[1])?.weapon, kit[1]);
  assert.equal(armedTagInfo(racer, 0, 5, null)?.side, 'racer');
  racer.hostile = 10;
  const tag = armedTagInfo(racer, 0, null, { id: 5, kind: 'shockwave', progress: 0.5, timeLeft: 0.3, by: 'racer' });
  assert.equal(tag?.weapon, 'shockwave');
  assert.equal(tag?.progress, 0.5);
  assert.equal(tag?.timeLeft, 0.3);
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
    { type: 'heliBlind', id: 0, time: 6, by: 'player' },
    { type: 'playerStall', time: 1.6, by: 'police' },
    { type: 'playerPush', dvx: 5, dvz: -2, by: 'police' },
  ], sim, player, [heli]);

  heli.update(1 / 60, heliWorld);
  assert.equal(heli.spot.sees, false);
  assert.equal(player.stallTime, 1.6);

  applyPlayerMotion(player, { type: 'playerPush', dvx: NaN, dvz: Infinity });
  assert.ok(Number.isFinite(player.vx) && Number.isFinite(player.vz) && Number.isFinite(player.speed));

  const arsenal = new Arsenal();
  assert.equal(setBars(arsenal, 9), 3);
  assert.equal(setBars(arsenal, -2), 0);
  assert.equal(setBars(arsenal, NaN), 0);
  assert.equal(WEAPONS.emp.cost, 1);

  const calls = [];
  const targetHeli = { hit: (t, k) => calls.push([t, k]), blindTime: 0 };
  const plainHeli = { blindTime: 0 };
  applyEffects([
    { type: 'heliHit', id: 0, time: 3.6, kill: false, by: 'player' },
    { type: 'heliHit', id: 0, time: 4.2, kill: true, by: 'player' },
    { type: 'heliHit', id: 1, time: 2.5, kill: false, by: 'player' },
  ], sim, player, [targetHeli, plainHeli]);
  assert.deepEqual(calls, [[3.6, false], [4.2, true]]);
  assert.equal(targetHeli.blindTime, 0);
  assert.equal(plainHeli.blindTime, 0);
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

test('racer turbo applies pace factor, playerPulse respects force field, straightRoadAhead detects bends and racer oil slips police without credit', () => {
  const net = makeNet();
  const sim = makeSim(net);
  const lane = net.lane('two-way', 1, 0);
  const racer = spawnCiv(sim, lane, 20, { id: 42, kindId: 'rv-hayate', hunts: true });
  assert.equal(straightRoadAhead(racer, net, 200, 150), true);

  const bendRoads = new RoadNetwork([{
    id: 'bendy',
    name: 'Bend Test',
    cls: 'mountain',
    surface: 'asphalt',
    hw: 5,
    lanes: 2,
    oneway: false,
    priority: 1,
    limit: 60,
    points: [[0, 0], [0, 80], [80, 120], [160, 120]],
  }]);
  const bendNet = new TrafficNet(bendRoads);
  const bendLane = bendNet.lane('bendy', 1, 0);
  const bentRacer = spawnCiv(makeSim(bendNet), bendLane, 20, { id: 43, kindId: 'rv-hayate' });
  assert.equal(straightRoadAhead(bentRacer, bendNet, 200, 150), false);

  const shielded = { ...makePlayer({ x: 0, z: 0, vx: 0, vz: 0, speed: 0 }), hull: 1, grace: 0, shieldIn: 0, run: { shield: 10, armor: 1 } };
  applyEffects([{ type: 'playerPulse', x: 0, z: -12, hull: 0.05, dvx: 0, dvz: 6, by: 'racer' }], sim, shielded);
  assert.equal(shielded.hull, 1);
  assert.ok(shielded.shielded > 0);
  assert.equal(shielded.vz, 6);

  const unshielded = { ...makePlayer({ x: 0, z: 0, vx: 0, vz: 0, speed: 0 }), hull: 1, grace: 0, shieldIn: 5, run: { shield: 10, armor: 1 } };
  applyEffects([{ type: 'playerPulse', x: 0, z: -12, hull: 0.05, dvx: 0, dvz: 6, by: 'racer' }], sim, unshielded);
  assert.ok(Math.abs(unshielded.hull - 0.95) < 1e-6);

  applyEffects([{ type: 'turbo', id: 42, phase: 'burst', factor: 1.35, time: 3, by: 'racer' }], sim, unshielded);
  assert.equal(racer.turbo?.phase, 'burst');
  assert.equal(racer.turbo?.factor, 1.35);

  const oil = new OilSlicks();
  oil.drop(0, 0, 100, 1.9, 1, 3, 'racer');
  const k = oil.at(0, 100, 0);
  assert.ok(k > 0.25 && oil.held === 3 && oil.by === 'racer');
  const cop = spawnCar(sim, 'police', lane, 100, { x: 0, z: 100, speed: 25, pursuit: 'chase' });
  assert.equal(sim.slip(cop, k), true);
  assert.equal(cop.mode, 'knocked');
  assert.equal(cop.playerHitAt, undefined);
  assert.ok(racerHas(42, racerKit(42)[0]));
});

test('nobody in a race shoots in its first 80 m, and everybody may after', () => {
  const lane = { length: 1000, id: 'a', road: {}, dir: 1 };
  const route = { length: 1000, legs: [{ lane, toS: 1000, len: 1000, after: 0 }] };
  const at = (/** @type {number} */ s) => {
    const a = { id: 4, kind: { id: 'rv-boxer', width: 1.8, length: 4.5 }, mode: 'drive', x: 0, z: 20, y: 0, yaw: 0, vx: 0, vz: 0, speed: 0, fade: 1, lane, s, race: { id: 1, route, at: 0, done: false } };
    return buildScene(/** @type {any} */ ({ agents: [a], playerState: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0 }, player: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0 } })).cars.find((c) => c.id === 4)?.racer;
  };
  assert.equal(at(20), false);
  assert.equal(at(200), true);
});

test('no EMP on a helicopter through the deck over the player', () => {
  const helis = [{ x: 0, y: 40, z: 20, state: 'chase' }];
  const player = { x: 0, y: 0, z: 0, yaw: 0 };
  assert.equal(buildScene({ player, helis, clear: () => true }).helis[0].clear, true);
  assert.equal(buildScene({ player, helis, clear: () => true, roofed: true }).helis[0].clear, false);
});
