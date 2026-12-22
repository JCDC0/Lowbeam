import { test } from 'node:test';
import assert from 'node:assert/strict';
import { island, trafficNet } from '../island.mjs';
import { TrafficSim, RECYCLE_RANGE, RECYCLE_TIME } from '../../src/traffic/sim.js';
import { PoliceDirector, ROSTER_RANGE, VIEW_HALF, backupInterval } from '../../src/police/director.js';
import { StationBoard } from '../../src/police/stations.js';
import { Dispatcher, STATION_RANGE, SPAWN_MIN, BEHIND_MIN, BEHIND_MAX, SIDE_MIN, SIDE_MAX, canSpawnAt } from '../../src/police/dispatch.js';
import { roster, UNIT_BY_ID } from '../../src/police/units.js';
import { lotBays } from '../../src/world/lots.js';
import { weatherLook } from '../../src/render/weather.js';
import { CARS } from '../../src/vehicles/specs.js';

const ground = island();
const net = trafficNet();
const DT = 1 / 30;

function board() {
  return new StationBoard(ground.lots.filter((p) => p.lot.kind === 'police').map((p) => ({
    ref: p.lot.id, x: p.cx, z: p.cz, name: p.lot.sign ?? p.lot.name, model: p.lot.model, bays: lotBays(p),
  })));
}

function playerOn(lane, s, speed = 25) {
  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  return {
    x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz),
    speed, vx: q.tx * speed, vz: q.tz * speed,
  };
}

function playerByLot(sim, id, along, speed = 0) {
  const pad = ground.lots.find((p) => p.lot.id === id);
  const bay = lotBays(pad)[0];
  const exit = sim.roadOut(bay.x, bay.y, bay.z, bay.yaw);
  assert.ok(exit, `${id} has a road out`);
  const s = Math.min(exit.lane.length - 5, exit.s + along);
  return { ...playerOn(exit.lane, s, speed), bay, exit };
}

test('roster sizes and backup intervals match the pressure rules', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((h) => roster(h).length), [3, 6, 8, 11, 14]);
  assert.ok(Math.abs(backupInterval(1) - 1.5) < 1e-9);
  assert.ok(Math.abs(backupInterval(5) - 0.6) < 1e-9);
  assert.ok(backupInterval(3) < backupInterval(2) && backupInterval(4) < backupInterval(3));
});

test('canSpawnAt enforces 120 m minimum, view angle, line of sight and fog', () => {
  const player = { x: 0, y: 0, z: 0, yaw: 0 };
  const fogFar = weatherLook(0).fogFar;
  assert.equal(canSpawnAt({ x: 0, z: 119 }, player, { fogFar, clear: () => true }), false, 'closer than 120 m');
  assert.equal(canSpawnAt({ x: 0, z: -119 }, player, { fogFar, clear: () => false }), false, 'closer than 120 m even behind');
  assert.equal(canSpawnAt({ x: 0, z: 200 }, player, { fogFar, clear: () => true }), false, 'ahead in view with clear line');
  assert.equal(canSpawnAt({ x: 0, z: 200 }, player, { fogFar, clear: () => false }), true, 'ahead but occluded');
  assert.equal(canSpawnAt({ x: 0, z: -150 }, player, { fogFar, clear: () => true }), true, 'behind outside VIEW_HALF');
  assert.equal(canSpawnAt({ x: 0, z: fogFar + 10 }, player, { fogFar, clear: () => true }), true, 'beyond dry fog');
  const stormFog = weatherLook(1).fogFar;
  assert.equal(canSpawnAt({ x: 0, z: stormFog + 10 }, player, { fogFar: stormFog, clear: () => true }), true, 'beyond storm fog');
  assert.equal(VIEW_HALF, (70 * Math.PI) / 180);
  assert.equal(SPAWN_MIN, 120);
});

test('a station within 350 m by road answers; farther away the unit joins near without taking stock', () => {
  const sim = new TrafficSim(net, { seed: 21, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => false;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim });

  const near = playerByLot(sim, 'police-ginza', 240, 20);
  const sight = disp.sightOpts({ weather: 0 });
  const picked = disp.findStation(near, sight);
  assert.ok(picked && picked.ref === 'police-ginza', 'station within 350 m by road answers');
  const stockBefore = stBoard.stockOf('police-ginza');
  police.update(DT, { player: near, units: [], hitPolice: 3000 });
  disp.dispatchCall({ kind: 'police', mode: 'chase', ref: '' }, near, sight);
  assert.equal(disp.lastMode, 'station');
  assert.equal(stBoard.stockOf('police-ginza'), stockBefore - 1, 'station stock fell by one');

  const far = playerByLot(sim, 'police-ginza', 480, 20);
  assert.equal(disp.findStation(far, sight), null, 'station beyond 350 m by road does not answer');
  const stockFarBefore = stBoard.stockOf('police-ginza');
  const ok = disp.dispatchCall({ kind: 'police', mode: 'chase', ref: '' }, far, sight);
  assert.ok(ok, 'far call joins near the player');
  assert.notEqual(disp.lastMode, 'station');
  assert.equal(stBoard.stockOf('police-ginza'), stockFarBefore, 'no station stock taken');
  assert.equal(STATION_RANGE, 350);
});

test('behind, side and oncoming joins honor ranges, visibility and starting speeds', () => {
  const sim = new TrafficSim(net, { seed: 22, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => false;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim, clear: () => false });
  const lane = net.lane('sotokan', 1, 0);
  const player = playerOn(lane, lane.length * 0.25, 25);
  const sight = disp.sightOpts({ weather: 0 });

  const behind = disp.pickNearSpot(player, sight, 'behind');
  assert.ok(behind && behind.mode === 'behind', 'behind spot found');
  const bq = net.sample(behind.lane, behind.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const bd = Math.hypot(bq.x - player.x, bq.z - player.z);
  assert.ok(bd >= BEHIND_MIN && bd <= BEHIND_MAX, `behind distance ${bd.toFixed(1)} m`);
  assert.ok(behind.speed >= player.speed + 5 && behind.speed <= player.speed + 10, `behind speed ${behind.speed.toFixed(1)}`);
  const unitBehind = sim.spawnUnitOn('police', behind);
  assert.ok(unitBehind.speed <= UNIT_BY_ID.get('police').top / 3.6 + 1e-6);

  const side = disp.pickNearSpot(player, sight, 'side');
  assert.ok(side && side.mode === 'side', 'side spot found');
  const sq = net.sample(side.lane, side.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const sd = Math.hypot(sq.x - player.x, sq.z - player.z);
  assert.ok(sd >= SIDE_MIN && sd <= SIDE_MAX, `side distance ${sd.toFixed(1)} m`);
  assert.notEqual(side.lane.road.id, lane.road.id);
  assert.ok(Math.abs(side.speed - side.lane.limit) < 1e-6, 'side starts at lane speed');

  const oncoming = disp.pickNearSpot(player, sight, 'oncoming');
  const located = net.locate(player.x, player.z, player.yaw, player.y + 0.5, 40).lane;
  assert.ok(oncoming && oncoming.mode === 'oncoming', 'oncoming spot found on two-way road');
  assert.equal(oncoming.lane.road.id, located.road.id);
  assert.equal(oncoming.lane.dir, -located.dir);
  assert.ok(Math.abs(oncoming.speed - oncoming.lane.limit) < 1e-6, 'oncoming starts at lane speed');
});

test('a chasing unit beyond 450 m for 4 s returns to the pool without counting as lost', () => {
  const sim = new TrafficSim(net, { seed: 23, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('higashi', 1, 0);
  const player = playerOn(lane, 1200, 0);
  const police = new PoliceDirector();
  police.update(DT, { player, units: [], hitPolice: 3000 });
  const poolAfterStart = police.assigned;

  const farSpot = { lane, s: 650, speed: 0 };
  const chaser = sim.spawnUnitOn('police', farSpot);
  chaser.pursuit = 'chase';
  const parkedSpot = { x: player.x, y: player.y, z: player.z + 520, yaw: 0 };
  const parked = sim.spawnParked('police', parkedSpot, lane, 1720);
  const goingHome = sim.spawnUnitOn('police', { lane, s: 600, speed: 0 });
  goingHome.leave = true;
  goingHome.home = board().homeFor(goingHome.x, goingHome.z);

  assert.ok(Math.hypot(chaser.x - player.x, chaser.z - player.z) > RECYCLE_RANGE);
  for (let t = 0; t < RECYCLE_TIME - 0.5; t += DT) sim.update(DT, player);
  assert.ok(sim.agents.includes(chaser), 'kept before 4 s');
  for (let t = 0; t < 1.0; t += DT) sim.update(DT, player);
  const ev = sim.takeEvents();
  assert.ok(!sim.agents.includes(chaser), 'chasing unit recycled after 4 s');
  assert.equal(ev.recycled, 1);
  assert.equal(ev.lost, 0, 'not counted as a loss');
  assert.ok(sim.agents.includes(parked), 'parked roadblock unit keeps its own rule');
  assert.ok(sim.agents.includes(goingHome), 'car going home keeps its own rule');

  police.unitRecycled();
  assert.equal(police.assigned, poolAfterStart + 1, 'slot returned to assigned pool');
  assert.equal(ROSTER_RANGE, 450);
});

test('a failed bay spawn keeps the call and restores station stock', () => {
  const sim = new TrafficSim(net, { seed: 24, target: 0, rivals: 0, patrols: 0 });
  sim.spawnUnitFrom = () => null;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim });
  const player = playerOn(net.lane('c1-f', 1, 0), 100, 0);
  police.update(DT, { player, units: [], hitPolice: 3000 });
  const before = stBoard.stockOf('police-ginza');
  const ok = disp.dispatchCall({ kind: 'police', mode: 'chase', ref: 'police-ginza' }, player, { fogFar: 100, clear: () => false });
  assert.equal(ok, false);
  assert.equal(stBoard.stockOf('police-ginza'), before, 'station stock restored');
  disp.step(DT, player, { spawn: ['police'], station: 'police-ginza', chase: 'chase', search: null, heli: false, helis: 0, roadblock: null, spikes: null, clearRoadblock: false, release: false, tires: { grip: 1, top: 1, left: 0, active: false }, money: 0, report: null, events: [], view: null, detect: { level: 0, watchers: [] }, keep: Infinity, recruit: true });
  assert.equal(disp.calls.length, 1, 'call stays queued instead of being lost');
});

test('a pursuit opens with two units that join on the same frame', () => {
  const sim = new TrafficSim(net, { seed: 25, target: 0, rivals: 0, patrols: 0 });
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim });
  const lane = net.lane('sotokan', 1, 0);
  const player = playerOn(lane, lane.length * 0.5, 25);
  police.heat.value = 5;
  const orders = police.update(DT, { player, units: [], hitPolice: 3000 });
  assert.equal(orders.spawn.length, 2, 'director orders two units at once');
  disp.step(DT, player, orders, { weather: 0, viewYaw: player.yaw });
  assert.equal(sim.countUnits(), 2, 'both units join on the opening frame');
  assert.equal(police.assigned, 60 - 2, 'both deducted from assigned pool');
});

test('from heat 3 a chasing unit past 80 m boosts top speed by 15% until within 40 m', () => {
  const sim = new TrafficSim(net, { seed: 26, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 0);
  const player = playerOn(lane, 1000, 60);
  const u = sim.spawnUnitOn('police', { lane, s: 880, speed: 40 });
  u.pursuit = 'chase';
  const baseTop = UNIT_BY_ID.get('police').top / 3.6;

  sim.heat = 2;
  assert.ok(sim.pursuitSpeed(u, player) <= baseTop + 1e-6, 'no boost below heat 3');

  sim.heat = 3;
  assert.ok(Math.abs(sim.pursuitSpeed(u, player) - baseTop * 1.15) < 1e-6, '15% boost beyond 80 m');
  u.s = 940;
  const q60 = net.sample(lane, u.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  u.x = q60.x;
  u.z = q60.z;
  assert.ok(u.catchup, 'hysteresis keeps boost at 60 m');
  u.s = 970;
  const q30 = net.sample(lane, u.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  u.x = q30.x;
  u.z = q30.z;
  assert.ok(sim.pursuitSpeed(u, player) <= baseTop + 1e-6, 'back to normal within 40 m');

  const tsurugi = CARS.find((c) => c.id === 'tsurugi');
  assert.ok(tsurugi, 'tsurugi spec exists');
  assert.ok(baseTop * 1.15 < 323 / 3.6, 'boosted cruiser still far slower than Tsurugi top speed');
});

test('at heat 3 a player who breaks every clear line and stops in a hideout escapes while far units recycle', () => {
  const sim = new TrafficSim(net, { seed: 27, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => false;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim, clear: () => false });
  const hideout = ground.lots.find((p) => p.lot.kind === 'hideout');
  const player = { x: hideout.cx, y: hideout.h, z: hideout.cz, yaw: 0, speed: 0, vx: 0, vz: 0 };

  police.heat.value = 3;
  let escaped = false;
  let recycled = 0;
  const startOrders = police.update(DT, { player, units: [], hitPolice: 3000, hiding: true });
  disp.step(DT, player, startOrders, { weather: 0, viewYaw: 0 });
  const farLane = net.lane('higashi', 1, 0);
  const farUnit = sim.spawnUnitOn('police', { lane: farLane, s: 1400, speed: 0 });
  farUnit.pursuit = 'search';
  assert.ok(Math.hypot(farUnit.x - player.x, farUnit.z - player.z) > RECYCLE_RANGE, 'seeded unit starts beyond recycle range');
  for (let i = 0; i < 60 * 30 && !escaped; i++) {
    sim.update(DT, player, 0);
    const ev = sim.takeEvents();
    recycled += ev.recycled;
    const units = sim.units().filter((a) => a.mode !== 'wreck').map((a) => ({
      id: a.id, x: a.x, z: a.z, yaw: a.yaw, d: Math.hypot(a.x - player.x, a.z - player.z),
      clear: false, kind: a.kind.id, vx: a.vx, vz: a.vz, leave: !!a.leave, parked: a.mode === 'parked',
    }));
    const orders = police.update(DT, { player, units, hiding: true, weather: 0 });
    disp.step(DT, player, orders, { putAway: ev.putAway, recycled: ev.recycled, weather: 0, viewYaw: 0 });
    if (orders.release) sim.command(false, { keep: sim.patrolTarget, unpark: true });
    if (police.active) sim.command(orders.chase === 'search' ? 'search' : 'chase', { keep: orders.keep, recruit: orders.recruit });
    if (orders.events.some((e) => e.type === 'escaped')) escaped = true;
  }
  assert.ok(escaped, 'player escapes at heat 3 while hidden');
  assert.ok(recycled >= 1, `far units recycled during search (${recycled})`);
});
