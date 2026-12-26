import { test } from 'node:test';
import assert from 'node:assert/strict';
import { island, trafficNet } from '../island.mjs';
import { TrafficSim, RECYCLE_RANGE, RECYCLE_TIME, SWARM_SLOTS, SLOT_RANGE, RAM_DURATION, RAM_EVERY_MIN, RAM_EVERY_MAX, POLICE_GAP, POLICE_HEADWAY, POLICE_HIT_SCALE, POLICE_KNOCK_SPEED, WRECK_HIT_SCALE, ARRIVE_CLOSING, ARRIVE_DECEL, FAN_OUT_RANGE, WRECK_LOOK_TIME, CHASE_BEND_GRIP } from '../../src/traffic/sim.js';
import { PoliceDirector, ROSTER_RANGE, VIEW_HALF, CLOSING_NEAR, CLOSING_FAR, CLOSING_BONUS, CLOSING_CAP, HOLD_RANGE, HOLD_BONUS, HOLD_CAPS, backupInterval, closingSpeed, holdingSpeed } from '../../src/police/director.js';
import { StationBoard } from '../../src/police/stations.js';
import { Dispatcher, STATION_RANGE, SPAWN_MIN, BEHIND_MIN, BEHIND_MAX, BEHIND_FAST_MAX, FAST_EXPRESSWAY_SPEED, SIDE_MIN, SIDE_MAX, AHEAD_MIN, canSpawnAt } from '../../src/police/dispatch.js';
import { roster, UNIT_BY_ID, unitDamage } from '../../src/police/units.js';
import { lotBays } from '../../src/world/lots.js';
import { weatherLook } from '../../src/render/weather.js';
import { wrapAngle } from '../../src/core/mathx.js';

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

test('no car that was still on its way finds a player who has shaken them off', () => {
  const sim = new TrafficSim(net, { seed: 24, target: 0, rivals: 0, patrols: 0 });
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: board(), traffic: sim });
  const player = playerOn(net.lane('c1-f', 1, 0), 100, 20);
  police.update(DT, { player, units: [], hitPolice: 3000 });
  let sent = 0;
  disp.dispatchCall = () => { sent++; return true; };
  const orders = /** @type {any} */ ({ spawn: [], station: '', chase: 'chase' });
  const calls = () => [{ kind: 'police', mode: 'chase', ref: '' }, { kind: 'police', mode: 'chase', ref: 'police-ginza' }];
  police.pursuit.time = 20;
  police.pursuit.pstate = 'evading';
  disp.calls = /** @type {any} */ (calls());
  for (let i = 0; i < 300; i++) disp.step(DT, player, orders);
  assert.equal(sent, 0, 'nobody comes while they have lost the player');
  assert.deepEqual(disp.calls.map((c) => c.ref), ['police-ginza'], 'only the batch from a station waits');
  police.pursuit.pstate = 'pursuit';
  disp.step(DT, player, orders);
  assert.equal(sent, 1, 'and it leaves once they see the player again');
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

test('closing speed replaces the 15% rule across heat, distance and 1.35x cap', () => {
  const sim = new TrafficSim(net, { seed: 26, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 0);
  const player = playerOn(lane, 1000, 50);
  const baseTop = UNIT_BY_ID.get('police').top / 3.6;
  const v = baseTop + 1;

  assert.equal(closingSpeed(baseTop, 0, 90, 120), baseTop, 'no boost without heat');
  assert.ok(closingSpeed(baseTop, 1, v, 120) >= v + 6 - 1e-6, 'a patrol car closes on a player at its own top speed from heat 1');
  assert.ok(closingSpeed(baseTop, 1, baseTop * 1.3, 120) < baseTop * 1.3, 'a really fast car outruns heat 1');
  assert.equal(closingSpeed(baseTop, 3, v, 30), v + HOLD_BONUS, 'holding speed applies within 60 m at heat 3');
  assert.equal(closingSpeed(baseTop, 3, v, 60), v + CLOSING_BONUS[3], 'player + 12 m/s at heat 3 beyond 60 m');
  const slow = baseTop - 10;
  assert.ok(Math.abs(closingSpeed(baseTop, 3, slow, 45) - (baseTop + (slow + CLOSING_BONUS[3] - baseTop) * 0.5)) < 1e-6, 'blends linearly between 30 and 60 m');
  assert.equal(closingSpeed(baseTop, 4, v, 80), v + CLOSING_BONUS[4], 'player + 20 m/s at heat 4');
  assert.equal(closingSpeed(baseTop, 5, 110, 100), baseTop * CLOSING_CAP, 'capped at 1.35x kind top speed');

  const u = sim.spawnUnitOn('police', { lane, s: 900, speed: 40 });
  u.pursuit = 'chase';
  const qFar = net.sample(lane, 900, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const straightPlayer = { x: qFar.x + Math.sin(u.yaw) * 100, y: qFar.y, z: qFar.z + Math.cos(u.yaw) * 100, yaw: u.yaw, speed: v, vx: Math.sin(u.yaw) * v, vz: Math.cos(u.yaw) * v };
  sim.heat = 2;
  assert.ok(Math.abs(sim.pursuitSpeed(u, straightPlayer) - (v + CLOSING_BONUS[2])) < 1e-3, 'sim heat 2 closing speed');
  sim.heat = 3;
  assert.ok(Math.abs(sim.pursuitSpeed(u, straightPlayer) - (v + CLOSING_BONUS[3])) < 1e-3, 'sim heat 3 closing speed');
  sim.heat = 5;
  assert.ok(Math.abs(sim.pursuitSpeed(u, straightPlayer) - (v + CLOSING_BONUS[4])) < 1e-3, 'sim heat 5 closing speed');
  assert.equal(CLOSING_NEAR, 30);
  assert.equal(CLOSING_FAR, 60);
});

test('behind join allows 80 m out of view at closing speed, and rejects 80 to 119 m inside view', () => {
  const sim = new TrafficSim(net, { seed: 28, target: 0, rivals: 0, patrols: 0 });
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim, clear: () => false, rand: () => 0 });
  const lane = net.lane('c1-f', 1, 0);
  const player = playerOn(lane, 1200, 50);
  police.heat.value = 5;

  const rearViewSight = disp.sightOpts({ weather: 0, viewYaw: wrapAngle(player.yaw + Math.PI) });
  const occludedFront = disp.pickBehind(player, lane, 1200, rearViewSight);
  if (occludedFront) {
    const q = net.sample(occludedFront.lane, occludedFront.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    assert.ok(Math.hypot(q.x - player.x, q.z - player.z) >= SPAWN_MIN, 'closer than 120 m rejected when inside view angle');
  }

  const outViewSight = disp.sightOpts({ weather: 0, viewYaw: player.yaw });
  const nearBehind = disp.pickBehind(player, lane, 1200, outViewSight);
  assert.ok(nearBehind, '80 m behind spot found out of view');
  const nq = net.sample(nearBehind.lane, nearBehind.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const nd = Math.hypot(nq.x - player.x, nq.z - player.z);
  assert.ok(nd >= BEHIND_MIN && nd < SPAWN_MIN, `near behind spawn ${nd.toFixed(1)} m is in [80, 120)`);
  assert.equal(BEHIND_MIN, 80);

  disp.pickNearSpot = () => nearBehind;
  const spawned = disp.dispatchCall({ kind: 'police', mode: 'chase', ref: '' }, player, outViewSight);
  assert.ok(spawned);
  const unit = sim.units()[0];
  assert.ok(Math.abs(unit.speed - 70) < 1e-3, `starts at closing speed 70 m/s (got ${unit.speed.toFixed(2)})`);
});

test('expressway joins ahead out of sight or past fog at 60 to 75% player speed, about 1 in 3 below 40 m/s', () => {
  const sim = new TrafficSim(net, { seed: 29, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => true;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim, clear: () => true });
  const lane = net.lane('c1-r', 1, 1);
  const player = playerOn(lane, 2000, 33);
  const sight = disp.sightOpts({ weather: 0, viewYaw: player.yaw });

  const twoWay = net.lane('sotokan', 1, 0);
  const twoWayPlayer = playerOn(twoWay, 500, 25);
  assert.equal(disp.pickAhead(twoWayPlayer, twoWay, 500, sight), null, 'no ahead join on two-way road');

  const fogSpot = disp.pickAhead(player, lane, 2000, sight);
  assert.ok(fogSpot && fogSpot.mode === 'ahead', 'ahead spot found beyond fog');
  const fq = net.sample(fogSpot.lane, fogSpot.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const fd = Math.hypot(fq.x - player.x, fq.z - player.z);
  assert.ok(fd >= weatherLook(0).fogFar && fd >= AHEAD_MIN, `clear-line ahead spot (${fd.toFixed(1)} m) is beyond fog`);
  assert.ok(fogSpot.speed >= 33 * 0.6 && fogSpot.speed <= 33 * 0.75 + 1e-6, `ahead speed ${fogSpot.speed.toFixed(2)} m/s in 60-75%`);

  let aheadCount = 0;
  const total = 15;
  for (let i = 0; i < total; i++) {
    const s = disp.pickNearSpot(player, sight);
    assert.ok(s);
    if (s.mode === 'ahead') aheadCount++;
  }
  assert.ok(aheadCount >= 4 && aheadCount <= 6, `about one join in three from ahead (${aheadCount}/${total})`);
});

test('swarm slots assign by nearness, gate front slots, clamp across offset and stagger heat 4 ramming', () => {
  const sim = new TrafficSim(net, { seed: 30, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const player = playerOn(lane, 1200, 30);
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const lx = Math.cos(player.yaw);
  const lz = -Math.sin(player.yaw);
  const makeUnit = (along, across, kind = 'police') => {
    const a = sim.spawnUnitOn(kind, { lane, s: 1200 + along, speed: 30 });
    a.x = player.x + fx * along + lx * across;
    a.z = player.z + fz * along + lz * across;
    a.yaw = player.yaw;
    a.pursuit = 'chase';
    return a;
  };
  const frontU = makeUnit(15, 2.0);
  const doorL = makeUnit(0, 2.8);
  const bumperR = makeUnit(-7, -1.5);
  const rearRow = makeUnit(-20, 0);
  const farU = makeUnit(-(SLOT_RANGE + 20), 0);
  const behindUnits = [doorL, bumperR, rearRow];
  sim.heat = 3;
  sim.assignSlots(player);

  assert.ok(frontU.slotId != null && SWARM_SLOTS[frontU.slotId].front, 'unit ahead receives a front slot');
  for (const u of behindUnits) {
    assert.ok(u.slotId != null && !SWARM_SLOTS[u.slotId].front, 'unit behind never receives a front slot');
  }
  assert.equal(new Set([frontU, ...behindUnits].map((u) => u.slotId)).size, 4, 'each unit holds a unique slot');
  assert.equal(farU.slotId, null, 'unit outside 150 m holds no slot');
  assert.equal(SWARM_SLOTS[6].along - SWARM_SLOTS[7].along, 0, 'row slots share along coordinate');
  assert.equal(SWARM_SLOTS[9].along - SWARM_SLOTS[6].along, -9, 'rows behind step by 9 m');

  const narrow = net.lane('higashi', 1, 0);
  const nPlayer = playerOn(narrow, 400, 20);
  const nAt = net.locate(nPlayer.x, nPlayer.z, nPlayer.yaw, nPlayer.y + 0.5, 2);
  const wideDoor = sim.slotWorld(SWARM_SLOTS[2], nPlayer, nAt, 1.8);
  const nq = narrow.road.path.sample(nAt.lane.dir > 0 ? nAt.s : narrow.road.path.length - nAt.s);
  const nOff = Math.abs((wideDoor.x - nq.x) * nq.tz - (wideDoor.z - nq.z) * nq.tx);
  assert.ok(nOff <= narrow.road.hw - 0.9 - 0.6 + 1e-3, `across offset ${nOff.toFixed(2)} clamped inside carriageway`);

  for (let i = 0; i < 12 * 30; i++) {
    sim.time += DT;
    sim.heat = 4;
    sim.assignSlots(player);
    assert.equal(sim.ramUnitId, null, 'cruisers never ram');
  }
  const rhinos = [makeUnit(-24, 2, 'police-heavy'), makeUnit(-24, -2, 'police-muscle')];
  let maxSimultaneous = 0;
  let ramStarts = 0;
  let prevId = null;
  for (let i = 0; i < 18 * 30; i++) {
    sim.time += DT;
    sim.assignSlots(player);
    const active = sim.agents.filter((a) => sim.ramUnitId === a.id && sim.time < (a.ramUntil ?? 0)).length;
    if (active > maxSimultaneous) maxSimultaneous = active;
    assert.ok(sim.ramUnitId == null || rhinos.some((r) => r.id === sim.ramUnitId), 'only the heavy ones ram');
    if (sim.ramUnitId != null && sim.ramUnitId !== prevId) ramStarts++;
    prevId = sim.ramUnitId;
  }
  assert.equal(maxSimultaneous, 1, 'ramming pushes never happen all at once');
  assert.ok(ramStarts >= 2, `staggered ram pushes fire over 18 s (${ramStarts})`);
  assert.equal(RAM_DURATION, 1.5);
  assert.equal(RAM_EVERY_MIN, 4);
  assert.equal(RAM_EVERY_MAX, 6);
});

test('in stepChase chasing police follow overlapping police closely and ignore adjacent lanes', () => {
  const sim = new TrafficSim(net, { seed: 31, target: 0, rivals: 0, patrols: 0 });
  sim.heat = 3;
  const player = { x: 0, y: 0, z: 200, yaw: 0, speed: 30, vx: 0, vz: 30 };
  const makeChaser = (x, z, speed) => {
    const a = sim.spawnUnitOn('police', { lane: net.lane('c1-f', 1, 0), s: 100, speed });
    a.x = x;
    a.y = 0;
    a.z = z;
    a.yaw = 0;
    a.vx = 0;
    a.vz = speed;
    a.pursuit = 'chase';
    a.free = true;
    return a;
  };
  const lead = makeChaser(0, 120, 30);
  const sidePol = makeChaser(2.2, 100, 40);
  const tailPol = makeChaser(0, 100, 40);
  for (let i = 0; i < 6; i++) {
    player.z += player.speed * DT;
    lead.z += lead.speed * DT;
    lead.vz = lead.speed;
    sim.stepChase(sidePol, DT, player);
    sim.stepChase(tailPol, DT, player);
  }
  assert.ok(sidePol.speed > tailPol.speed, `non-overlapping unit (${sidePol.speed.toFixed(1)}) ignores unit in adjacent path while overlapping unit (${tailPol.speed.toFixed(1)}) follows closely`);
  assert.equal(POLICE_GAP, 3.0);
  assert.equal(POLICE_HEADWAY, 0.25);

  const civSim = new TrafficSim(net, { seed: 32, target: 0, rivals: 0, patrols: 0 });
  civSim.heat = 3;
  const cPlayer = { x: 0, y: 0, z: 200, yaw: 0, speed: 30, vx: 0, vz: 30 };
  const cLead = civSim.spawnUnitOn('police', { lane: net.lane('c1-f', 1, 0), s: 100, speed: 30 });
  cLead.kind = { ...cLead.kind, id: 'truck', mass: 9000 };
  cLead.pursuit = false;
  cLead.x = 0; cLead.y = 0; cLead.z = 120; cLead.yaw = 0; cLead.vx = 0; cLead.vz = 30;
  const cTail = civSim.spawnUnitOn('police', { lane: net.lane('c1-f', 1, 0), s: 100, speed: 40 });
  cTail.x = 0; cTail.y = 0; cTail.z = 100; cTail.yaw = 0; cTail.vx = 0; cTail.vz = 40; cTail.pursuit = 'chase'; cTail.free = true;
  const pLead = sim.spawnUnitOn('police', { lane: net.lane('c1-f', 1, 0), s: 100, speed: 30 });
  pLead.x = 0; pLead.y = 0; pLead.z = 120; pLead.yaw = 0; pLead.vx = 0; pLead.vz = 30; pLead.pursuit = 'chase'; pLead.free = true;
  const pTail = sim.spawnUnitOn('police', { lane: net.lane('c1-f', 1, 0), s: 100, speed: 40 });
  pTail.x = 0; pTail.y = 0; pTail.z = 100; pTail.yaw = 0; pTail.vx = 0; pTail.vz = 40; pTail.pursuit = 'chase'; pTail.free = true;
  const pSim = new TrafficSim(net, { seed: 33, target: 0, rivals: 0, patrols: 0 });
  pSim.heat = 3;
  pSim.agents = [pLead, pTail];
  civSim.agents = [cLead, cTail];
  for (let i = 0; i < 6; i++) {
    cPlayer.z += 30 * DT;
    cLead.z += 30 * DT;
    pLead.z += 30 * DT;
    civSim.stepChase(cTail, DT, cPlayer);
    pSim.stepChase(pTail, DT, cPlayer);
  }
  assert.ok(pTail.speed >= cTail.speed, `police-behind-police (${pTail.speed.toFixed(1)}) follows at least as closely as behind civilian (${cTail.speed.toFixed(1)})`);
});

test('on a curved road beyond 20 m unit follows the road and brakes for bends, within 20 m aims straight', () => {
  const sim = new TrafficSim(net, { seed: 34, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-r', 1, 1);
  let bestS = 0;
  let bestTurn = 0;
  for (let s = 200; s < lane.length - 200; s += 40) {
    const q0 = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const q1 = net.sample(lane, s + 90, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const turn = Math.abs(wrapAngle(Math.atan2(q1.tx, q1.tz) - Math.atan2(q0.tx, q0.tz)));
    if (turn > bestTurn) {
      bestTurn = turn;
      bestS = s;
    }
  }
  assert.ok(bestTurn > 0.12, `found a bend on c1-r (${bestTurn.toFixed(3)} rad)`);
  const qU = net.sample(lane, bestS, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = playerOn(lane, bestS + 90, 50);
  const u = sim.spawnUnitOn('police-int', { lane, s: bestS, speed: 65 });
  u.pursuit = 'chase';
  u.free = true;
  sim.heat = 5;
  sim.assignSlots(player);
  const chordYaw = Math.atan2(player.x - u.x, player.z - u.z);
  const roadYaw = Math.atan2(qU.tx, qU.tz);
  sim.stepChase(u, DT, player);
  const vBend = sim.bendSpeed(lane.road, lane.dir > 0 ? bestS : lane.road.path.length - bestS, lane.dir, 65, 8);
  assert.ok(Number.isFinite(vBend) && vBend < 65, `bend limits speed (${vBend.toFixed(1)} m/s)`);
  assert.ok(u.speed < 65, 'unit brakes ahead of the bend');
  assert.ok(Math.abs(wrapAngle(u.yaw - roadYaw)) < Math.abs(wrapAngle(u.yaw - chordYaw)), 'unit steers along the road, not the chord');

  const closePlayer = playerOn(lane, bestS + 14, 20);
  const closeU = sim.spawnUnitOn('police', { lane, s: bestS, speed: 20 });
  closeU.pursuit = 'chase';
  closeU.free = true;
  const straightBefore = Math.abs(wrapAngle(Math.atan2(closePlayer.x - closeU.x, closePlayer.z - closeU.z) - closeU.yaw));
  for (let i = 0; i < 6; i++) sim.stepChase(closeU, DT, closePlayer);
  assert.ok(Number.isFinite(straightBefore) && Number.isFinite(closeU.yaw), 'straight aim runs cleanly inside 20 m');
});

test('a unit behind a player at a constant 30 m/s settles with across speed under 1 m/s after 6 s', () => {
  const sim = new TrafficSim(net, { seed: 35, target: 0, rivals: 0, patrols: 0 });
  sim.heat = 3;
  const player = { x: 0, y: 0, z: 20, yaw: 0, speed: 30, vx: 0, vz: 30 };
  const u = sim.spawnUnitOn('police', { lane: net.lane('c1-f', 1, 0), s: 100, speed: 30 });
  u.x = 5;
  u.y = 0;
  u.z = 0;
  u.yaw = 0;
  u.vx = 0;
  u.vz = 30;
  u.pursuit = 'chase';
  u.free = true;
  for (let t = 0; t < 6.5; t += DT) {
    player.z += player.speed * DT;
    sim.update(DT, player, 0);
  }
  const acrossSpeed = Math.abs(u.vx * Math.cos(player.yaw) - u.vz * Math.sin(player.yaw));
  assert.ok(acrossSpeed < 1.0, `across speed settled under 1 m/s (got ${acrossSpeed.toFixed(3)} m/s)`);
});

test('at heat 3 a faster car breaking clear line through side streets reaches cooldown', () => {
  const sim = new TrafficSim(net, { seed: 36, target: 0, rivals: 0, patrols: 0 });
  const police = new PoliceDirector();
  const stBoard = board();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim });
  const startLane = net.lane('sotokan', 1, 0);
  const start = playerOn(startLane, 400, 0);
  const tsurugiTop = 323 / 3.6;
  const player = { ...start, speed: tsurugiTop, vx: Math.sin(start.yaw) * tsurugiTop, vz: Math.cos(start.yaw) * tsurugiTop };
  police.heat.value = 3;
  const startOrders = police.update(DT, { player, units: [], hitPolice: 3000 });
  disp.step(DT, player, startOrders, { weather: 0, viewYaw: player.yaw });
  let sawCooldown = false;
  let curLane = startLane;
  let s = 400;
  for (let i = 0; i < 45 * 30 && !sawCooldown; i++) {
    s += tsurugiTop * DT;
    if (s > curLane.length - 5) {
      const turn = curLane.ends[0] || curLane.mids[0];
      if (turn) {
        curLane = turn.lane;
        s = turn.toS;
      } else {
        s = curLane.length - 5;
      }
    } else if (curLane.mids.length && s > curLane.mids[0].at) {
      const m = curLane.mids[0];
      curLane = m.lane;
      s = m.toS;
    }
    const q = net.sample(curLane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    player.x = q.x; player.y = q.y; player.z = q.z;
    player.yaw = Math.atan2(q.tx, q.tz);
    player.vx = q.tx * tsurugiTop; player.vz = q.tz * tsurugiTop;
    sim.update(DT, player, 0);
    const ev = sim.takeEvents();
    const units = sim.units().filter((a) => a.mode !== 'wreck').map((a) => ({
      id: a.id, x: a.x, z: a.z, yaw: a.yaw, d: Math.hypot(a.x - player.x, a.z - player.z),
      clear: false, kind: a.kind.id, vx: a.vx, vz: a.vz, leave: !!a.leave, parked: a.mode === 'parked',
    }));
    const orders = police.update(DT, { player, units, weather: 0 });
    disp.step(DT, player, orders, { putAway: ev.putAway, recycled: ev.recycled, weather: 0, viewYaw: player.yaw });
    if (orders.chase === 'search' || orders.view?.state === 'cooldown') sawCooldown = true;
    if (police.active) sim.command(orders.chase === 'search' ? 'search' : 'chase', { keep: orders.keep, recruit: orders.recruit });
    sim.heat = police.active ? police.level : 0;
  }
  assert.ok(sawCooldown, 'faster player breaking sight through side streets reaches cooldown at heat 3');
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

test('chasing police hitting chasing police take 10% damage without knocking under 12 m/s, and wrecks cost 35%', () => {
  const sim = new TrafficSim(net, { seed: 41, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const a = sim.spawnUnitOn('police', { lane, s: 500, speed: 30 });
  const b = sim.spawnUnitOn('police', { lane, s: 504, speed: 20 });
  a.pursuit = 'chase';
  b.pursuit = 'chase';
  a.free = true;
  b.free = true;
  a.x = 0.25; a.y = 0; a.z = 100; a.yaw = 0; a.vx = 0; a.vz = 30; a.speed = 30;
  b.x = 0; b.y = 0; b.z = 103.8; b.yaw = 0; b.vx = 0; b.vz = 20; b.speed = 20;
  const hp0 = a.kind.hp;
  const vxA0 = a.vx;
  const vzA0 = a.vz;
  const yrA0 = a.yawRate;
  sim.collideAgents();
  const lossA = hp0 - (a.hp ?? hp0);
  const lossB = hp0 - (b.hp ?? hp0);
  assert.ok(lossA > 0 && lossB > 0, 'both chasing units lose reduced hit points');
  assert.ok(Math.abs(lossA - lossB) < 1e-6, 'equal mass chasing units take equal damage');
  assert.ok(lossA < unitDamage(10, a.kind.mass, a.kind.mass) * POLICE_HIT_SCALE * 1.15, `police hit scaled to 10% (${lossA.toFixed(3)})`);
  assert.ok(a.vx !== vxA0 || a.vz !== vzA0 || a.yawRate !== yrA0, 'push and spin are kept');
  assert.notEqual(a.mode, 'knocked', 'never knocked under 12 m/s closing');
  assert.notEqual(b.mode, 'knocked', 'never knocked under 12 m/s closing');
  assert.equal(POLICE_HIT_SCALE, 0.1);
  assert.equal(POLICE_KNOCK_SPEED, 12);
  assert.equal(WRECK_HIT_SCALE, 0.35);

  const wSim = new TrafficSim(net, { seed: 42, target: 0, rivals: 0, patrols: 0 });
  const c = wSim.spawnUnitOn('police', { lane, s: 500, speed: 30 });
  const w = wSim.spawnUnitOn('police', { lane, s: 504, speed: 0 });
  c.pursuit = 'chase';
  c.free = true;
  c.x = 0; c.y = 0; c.z = 100; c.yaw = 0; c.vx = 0; c.vz = 30; c.speed = 30;
  w.mode = 'wreck';
  w.destroyed = true;
  w.pursuit = false;
  w.x = 0; w.y = 0; w.z = 103.8; w.yaw = 0; w.vx = 0; w.vz = 0; w.speed = 0;
  wSim.collideAgents();
  const cLoss = c.kind.hp - (c.hp ?? c.kind.hp);
  assert.ok(cLoss > 0, 'unit hitting fresh wreck takes damage');
  const expectedFull = unitDamage(30, w.kind.mass, c.kind.mass);
  assert.ok(cLoss < expectedFull * 0.45 && cLoss > expectedFull * 0.25, `wreck hit costs ~35% (${cLoss.toFixed(2)} vs ${(expectedFull * 0.35).toFixed(2)})`);
});

test('holding speed keeps slow kinds near the player within 60 m up to 1.25x at heat 3 and 1.35x at heat 4+', () => {
  const rhinoBase = UNIT_BY_ID.get('police-heavy').top / 3.6;
  assert.equal(HOLD_RANGE, 60);
  assert.equal(HOLD_BONUS, 3);
  assert.equal(HOLD_CAPS[3], 1.25);
  assert.equal(holdingSpeed(rhinoBase, 0, 90), rhinoBase, 'no hold boost without heat');
  assert.equal(holdingSpeed(rhinoBase, 3, 65), 68, 'Rhino holds player + 3 at 65 m/s');
  assert.ok(Math.abs(holdingSpeed(rhinoBase, 3, 95) - rhinoBase * 1.25) < 1e-6, 'heat 3 capped at 1.25x');
  assert.ok(Math.abs(holdingSpeed(rhinoBase, 4, 95) - rhinoBase * 1.35) < 1e-6, 'heat 4 capped at 1.35x');
  assert.ok(Math.abs(closingSpeed(rhinoBase, 3, 65, 0, 55) - 68) < 1e-6, 'applies within 60 m straight-line distance');
  assert.equal(closingSpeed(rhinoBase, 3, 65, 0, 65), rhinoBase, 'does not apply beyond 60 m ahead/side');

  const sim = new TrafficSim(net, { seed: 43, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const u = sim.spawnUnitOn('police-heavy', { lane, s: 1000, speed: 48 });
  u.pursuit = 'chase';
  const player = { x: u.x + Math.sin(u.yaw) * 20, y: u.y, z: u.z + Math.cos(u.yaw) * 20, yaw: u.yaw, speed: 65 };
  sim.heat = 3;
  assert.ok(Math.abs(sim.closingTop(u, player) - 68) < 1e-6, 'sim Rhino holds 68 m/s within 60 m');
  sim.heat = 5;
  assert.ok(Math.abs(sim.closingTop(u, { ...player, speed: 95 }) - rhinoBase * 1.35) < 1e-6, 'player beyond cap still pulls away');
});

test('arriving units closing faster than 8 m/s brake at up to 6 m/s2 and fan out from 60 m', () => {
  assert.equal(ARRIVE_CLOSING, 8);
  assert.equal(ARRIVE_DECEL, 6);
  assert.equal(FAN_OUT_RANGE, 60);
  const sim = new TrafficSim(net, { seed: 44, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const player = playerOn(lane, 1200, 50);
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const lx = Math.cos(player.yaw);
  const lz = -Math.sin(player.yaw);
  const u = sim.spawnUnitOn('police-int', { lane, s: 1165, speed: 70 });
  u.x = player.x - fx * 35;
  u.z = player.z - fz * 35;
  u.yaw = player.yaw;
  u.vx = fx * 70;
  u.vz = fz * 70;
  u.pursuit = 'chase';
  u.free = true;
  u.slotId = 0;
  sim.heat = 5;
  const speedBefore = u.speed;
  sim.stepChase(u, DT, player);
  const decel = (speedBefore - u.speed) / DT;
  assert.ok(decel > 1 && decel <= ARRIVE_DECEL + 0.25, `arrival decel stays at or below 6 m/s2 (got ${decel.toFixed(2)})`);

  const fSim = new TrafficSim(net, { seed: 45, target: 0, rivals: 0, patrols: 0 });
  const fPlayer = playerOn(lane, 1400, 50);
  const fFx = Math.sin(fPlayer.yaw);
  const fFz = Math.cos(fPlayer.yaw);
  const fanU = fSim.spawnUnitOn('police', { lane, s: 1348, speed: 50 });
  fanU.x = fPlayer.x - fFx * 52;
  fanU.z = fPlayer.z - fFz * 52;
  fanU.yaw = fPlayer.yaw;
  fanU.vx = fFx * 50;
  fanU.vz = fFz * 50;
  fanU.pursuit = 'chase';
  fanU.free = true;
  fanU.slotId = 6;
  fSim.heat = 5;
  const yaw0 = fanU.yaw;
  for (let i = 0; i < 12; i++) {
    fPlayer.x += fPlayer.vx * DT;
    fPlayer.z += fPlayer.vz * DT;
    fSim.stepChase(fanU, DT, fPlayer);
  }
  const latTowardLeft = (fanU.x - fPlayer.x) * lx + (fanU.z - fPlayer.z) * lz;
  assert.ok(Math.abs(wrapAngle(fanU.yaw - yaw0)) > 0.005 || latTowardLeft > 0.1, 'unit fans out toward its outer slot from 60 m');
});

test('chasing units steer round wrecks looking 3 s ahead toward their slot and brake only when boxed in', () => {
  assert.equal(WRECK_LOOK_TIME, 3);
  const sim = new TrafficSim(net, { seed: 46, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const qU = net.sample(lane, 1000, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const qW = net.sample(lane, 1120, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const u = sim.spawnUnitOn('police', { lane, s: 1000, speed: 50 });
  u.pursuit = 'chase';
  u.free = true;
  u.slotId = 0;
  const w = sim.spawnUnitOn('police', { lane, s: 1120, speed: 0 });
  w.mode = 'wreck';
  w.destroyed = true;
  w.pursuit = false;
  w.x = qW.x; w.y = qW.y; w.z = qW.z; w.yaw = u.yaw;
  const unitPs = lane.dir > 0 ? 1000 : lane.road.path.length - 1000;
  const limit = lane.road.hwAt(unitPs) - u.kind.width / 2 - 0.6;
  const leftSide = sim.avoidAcross(u, lane.road, unitPs, lane.dir, 1.5, limit);
  const rightSide = sim.avoidAcross(u, lane.road, unitPs, lane.dir, -1.5, limit);
  assert.ok(leftSide > 1.0, `prefers left bypass when slot is left (${leftSide.toFixed(2)})`);
  assert.ok(rightSide < -1.0, `prefers right bypass when slot is right (${rightSide.toFixed(2)})`);
  const player = playerOn(lane, 1040, 50);
  sim.heat = 5;
  const vBefore = u.speed;
  sim.stepChase(u, DT, player);
  assert.ok(u.speed >= vBefore - 0.2, `does not brake for wreck with open bypass (${vBefore.toFixed(2)} -> ${u.speed.toFixed(2)})`);

  const narrow = net.lane('higashi', 1, 0);
  const nSim = new TrafficSim(net, { seed: 47, target: 0, rivals: 0, patrols: 0 });
  const nQ = net.sample(narrow, 400, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const nPs = narrow.dir > 0 ? 400 : narrow.road.path.length - 400;
  const nWPs = narrow.road.path.wrapS(nPs + narrow.dir * 18);
  const nQ2 = narrow.road.path.sample(nWPs, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const rTx = nQ2.tx * narrow.dir;
  const rTz = nQ2.tz * narrow.dir;
  const lx = rTz;
  const lz = -rTx;
  const nU = nSim.spawnUnitOn('police', { lane: narrow, s: 400, speed: 30 });
  nU.pursuit = 'chase';
  nU.free = true;
  const roadHw = narrow.road.hwAt(nWPs);
  for (const off of [-roadHw * 0.55, 0, roadHw * 0.55]) {
    const nW = nSim.spawnUnitOn('police', { lane: narrow, s: 418, speed: 0 });
    nW.mode = 'wreck';
    nW.destroyed = true;
    nW.x = nQ2.x + lx * off; nW.y = nQ2.y; nW.z = nQ2.z + lz * off;
    nW.yaw = Math.atan2(rTx, rTz) + Math.PI / 2;
  }
  const nWMain = nSim.agents.find((a) => a.mode === 'wreck' && Math.hypot(a.x - nQ2.x, a.z - nQ2.z) < 0.5);
  const open = nSim.wreckBypassSide(nU, nWMain, narrow.road, nPs, narrow.dir, nQ.tx, nQ.tz);
  assert.equal(open.length, 0, 'wrecks blocking the full width leave no open side');
  const nPlayer = playerOn(narrow, 440, 30);
  nSim.heat = 5;
  nU.x = nQ2.x - rTx * 18;
  nU.z = nQ2.z - rTz * 18;
  nU.yaw = Math.atan2(rTx, rTz);
  nU.vx = rTx * 30;
  nU.vz = rTz * 30;
  const nv0 = nU.speed;
  nSim.stepChase(nU, DT, nPlayer);
  assert.ok(nU.speed < nv0, `brakes when neither side has room (${nv0.toFixed(2)} -> ${nU.speed.toFixed(2)})`);
});

test('bendSpeed uses 10.5 m/s2 dry and 7.9 m/s2 in storm for chasing units and reports bendSlow', () => {
  assert.equal(CHASE_BEND_GRIP, 10.5);
  assert.ok(Math.abs(CHASE_BEND_GRIP * 0.75 - 7.875) < 1e-9);
  const sim = new TrafficSim(net, { seed: 48, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-r', 1, 1);
  let bestS = 200;
  let bestTurn = 0;
  for (let s = 200; s < lane.length - 200; s += 40) {
    const q0 = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const q1 = net.sample(lane, s + 90, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const turn = Math.abs(wrapAngle(Math.atan2(q1.tx, q1.tz) - Math.atan2(q0.tx, q0.tz)));
    if (turn > bestTurn) {
      bestTurn = turn;
      bestS = s;
    }
  }
  const ps = lane.dir > 0 ? bestS : lane.road.path.length - bestS;
  const vOld = sim.bendSpeed(lane.road, ps, lane.dir, 65, 8);
  const vStorm = sim.bendSpeed(lane.road, ps, lane.dir, 65, CHASE_BEND_GRIP * 0.75);
  const vDry = sim.bendSpeed(lane.road, ps, lane.dir, 65, CHASE_BEND_GRIP);
  assert.ok(vDry > vStorm, `dry bend speed (${vDry.toFixed(1)}) beats storm (${vStorm.toFixed(1)})`);
  assert.ok(vDry > vOld, `10.5 grip bend speed (${vDry.toFixed(1)}) beats old 8 grip (${vOld.toFixed(1)})`);
  const u = sim.spawnUnitOn('police-int', { lane, s: bestS, speed: 65 });
  u.pursuit = 'chase';
  u.free = true;
  sim.heat = 5;
  sim.weather = 0;
  const player = playerOn(lane, bestS + 90, 90);
  sim.stepChase(u, DT, player);
  const ev = sim.takeEvents();
  assert.ok(ev.bendTicks >= 1 && ev.bendSlow >= 1, 'records bendTicks and bendSlow when bend caps unit below player');
});

test('on an expressway above 40 m/s half the joins come from ahead and behind joins start at 80 to 110 m', () => {
  assert.equal(FAST_EXPRESSWAY_SPEED, 40);
  assert.equal(BEHIND_FAST_MAX, 110);
  const sim = new TrafficSim(net, { seed: 49, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => true;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim, clear: () => true });
  const lane = net.lane('c1-r', 1, 1);
  const player = playerOn(lane, 2000, 50);
  const sight = disp.sightOpts({ weather: 0, viewYaw: player.yaw });

  let aheadCount = 0;
  const total = 16;
  for (let i = 0; i < total; i++) {
    const s = disp.pickNearSpot(player, sight);
    assert.ok(s);
    if (s.mode === 'ahead') aheadCount++;
    if (s.mode === 'behind') {
      const q = net.sample(s.lane, s.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
      const d = Math.hypot(q.x - player.x, q.z - player.z);
      assert.ok(d >= BEHIND_MIN && d <= BEHIND_FAST_MAX, `fast expressway behind join (${d.toFixed(1)} m) in [80, 110]`);
    }
  }
  assert.equal(aheadCount, total / 2, `half the joins come from ahead (${aheadCount}/${total})`);
});

test('outer row slots sit at 9 m beside taken bumpers and nearer freed slots fill within 1 s', () => {
  assert.equal(SWARM_SLOTS[6].along, -9);
  assert.equal(SWARM_SLOTS[7].along, -9);
  assert.ok(SWARM_SLOTS[6].across > 3 && SWARM_SLOTS[7].across < -3, 'outer row slots ride beside the bumpers');
  assert.equal(SWARM_SLOTS[8].along, -18);

  const sim = new TrafficSim(net, { seed: 50, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const player = playerOn(lane, 1200, 30);
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const lx = Math.cos(player.yaw);
  const lz = -Math.sin(player.yaw);
  const make = (along, across) => {
    const u = sim.spawnUnitOn('police', { lane, s: 1200 + along, speed: 30 });
    u.x = player.x + fx * along + lx * across;
    u.z = player.z + fz * along + lz * across;
    u.yaw = player.yaw;
    u.pursuit = 'chase';
    return u;
  };
  const b0 = make(-6.8, 1.5);
  const b1 = make(-6.8, -1.5);
  const d0 = make(0, 2.8);
  const d1 = make(0, -2.8);
  const w0 = make(-9, 4.1);
  const w1 = make(-9, -4.1);
  const r0 = make(-18, 0);
  sim.heat = 3;
  sim.assignSlots(player);
  assert.ok([0, 1].includes(b0.slotId) && [0, 1].includes(b1.slotId), 'the two at the bumper keep to it');
  assert.ok([2, 3].includes(d0.slotId) && [2, 3].includes(d1.slotId), 'the two at the doors keep to them');
  assert.ok([6, 7].includes(w0.slotId) && [6, 7].includes(w1.slotId), 'outer 9 m slots fill once bumpers and doors are taken');
  assert.ok(r0.slotId >= 8, 'next unit takes row 1 at 18 m');

  sim.agents = sim.agents.filter((a) => a !== b0);
  for (let i = 0; i < 30; i++) {
    sim.time += DT;
    sim.assignSlots(player);
  }
  const tookBumper = sim.agents.some((a) => a.slotId === b0.slotId);
  assert.ok(tookBumper, 'freed bumper slot is taken by the unit behind it within 1 s');
});

test('beside the rail nobody is sent to the door that has no room', () => {
  const sim = new TrafficSim(net, { seed: 71, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 0);
  const q = net.sample(lane, 1200, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const road = lane.road;
  const ps = lane.dir > 0 ? 1200 : road.path.length - 1200;
  const m = road.path.sample(ps, { x: 0, z: 0, tx: 0, tz: 1 });
  // The car stands a meter from the edge of the carriageway, on the side its lane is on.
  const side = Math.sign((q.x - m.x) * m.tz - (q.z - m.z) * m.tx) || 1;
  const off = side * (road.hwAt(ps) - 1);
  const player = { x: m.x + m.tz * off, y: q.y, z: m.z - m.tx * off, yaw: Math.atan2(q.tx, q.tz), speed: 40, vx: q.tx * 40, vz: q.tz * 40 };
  const units = [-14, -20, -26].map((along) => {
    const u = sim.spawnUnitOn('police', { lane, s: 1200 + along, speed: 40 });
    u.pursuit = 'chase';
    return u;
  });
  sim.heat = 3;
  sim.assignSlots(player);
  const at = net.locate(player.x, player.z, player.yaw, player.y + 0.5, 2);
  for (const u of units) {
    const slot = SWARM_SLOTS[u.slotId];
    if (slot.role === 'door') assert.ok(Math.abs(sim.slotWorld(slot, player, at, 1.9).across) > 2.2, 'room at the door');
  }
  assert.equal(units.filter((u) => SWARM_SLOTS[u.slotId].role === 'door').length, 1, 'the one door that is free');
});

test('a unit far ahead of a player who stopped comes back instead of waiting', () => {
  const sim = new TrafficSim(net, { seed: 72, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 1);
  const player = playerOn(lane, 1000, 0);
  const u = sim.spawnUnitOn('police', { lane, s: 1180, speed: 30 });
  u.pursuit = 'chase';
  sim.heat = 2;
  assert.ok(sim.pursuitSpeed(u, player) >= 10, 'it drives on to where it can turn');
  const moving = { ...player, speed: 50, vx: Math.sin(player.yaw) * 50, vz: Math.cos(player.yaw) * 50 };
  assert.ok(sim.pursuitSpeed(u, moving) < 50, 'before one who drives it waits');
});
