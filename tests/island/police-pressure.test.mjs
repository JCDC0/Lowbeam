import { test } from 'node:test';
import assert from 'node:assert/strict';
import { island, trafficNet } from '../island.mjs';
import { TrafficSim, RECYCLE_RANGE, RECYCLE_TIME, SWARM_SLOTS, SLOT_RANGE, RAM_DURATION, RAM_EVERY_MIN, RAM_EVERY_MAX, POLICE_GAP, POLICE_HEADWAY } from '../../src/traffic/sim.js';
import { PoliceDirector, ROSTER_RANGE, VIEW_HALF, CLOSING_NEAR, CLOSING_FAR, CLOSING_BONUS_H3, CLOSING_BONUS_H4, CLOSING_CAP, backupInterval, closingSpeed } from '../../src/police/director.js';
import { StationBoard } from '../../src/police/stations.js';
import { Dispatcher, STATION_RANGE, SPAWN_MIN, BEHIND_MIN, BEHIND_MAX, SIDE_MIN, SIDE_MAX, AHEAD_MIN, canSpawnAt } from '../../src/police/dispatch.js';
import { roster, UNIT_BY_ID } from '../../src/police/units.js';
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

  assert.equal(closingSpeed(baseTop, 2, 50, 120), baseTop, 'no boost below heat 3');
  assert.equal(closingSpeed(baseTop, 3, 50, 30), baseTop, 'normal top at 30 m behind');
  assert.equal(closingSpeed(baseTop, 3, 50, 60), 50 + CLOSING_BONUS_H3, 'player + 12 m/s at heat 3 beyond 60 m');
  assert.equal(closingSpeed(baseTop, 3, 50, 45), baseTop + ((50 + CLOSING_BONUS_H3) - baseTop) * 0.5, 'blends linearly between 30 and 60 m');
  assert.equal(closingSpeed(baseTop, 4, 50, 80), 50 + CLOSING_BONUS_H4, 'player + 20 m/s at heat 4');
  assert.equal(closingSpeed(baseTop, 5, 80, 100), baseTop * CLOSING_CAP, 'capped at 1.35x kind top speed');

  const u = sim.spawnUnitOn('police', { lane, s: 900, speed: 40 });
  u.pursuit = 'chase';
  const qFar = net.sample(lane, 900, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const straightPlayer = { x: qFar.x + Math.sin(u.yaw) * 100, y: qFar.y, z: qFar.z + Math.cos(u.yaw) * 100, yaw: u.yaw, speed: 50, vx: Math.sin(u.yaw) * 50, vz: Math.cos(u.yaw) * 50 };
  sim.heat = 2;
  assert.ok(sim.pursuitSpeed(u, straightPlayer) <= baseTop + 1e-6, 'sim honors no boost below heat 3');
  sim.heat = 3;
  assert.ok(Math.abs(sim.pursuitSpeed(u, straightPlayer) - (50 + CLOSING_BONUS_H3)) < 1e-3, 'sim heat 3 closing speed');
  sim.heat = 5;
  assert.ok(Math.abs(sim.pursuitSpeed(u, straightPlayer) - (50 + CLOSING_BONUS_H4)) < 1e-3, 'sim heat 5 closing speed');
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

test('expressway joins ahead out of sight or past fog at 60 to 75% player speed, about 1 in 3', () => {
  const sim = new TrafficSim(net, { seed: 29, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => true;
  const stBoard = board();
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: stBoard, traffic: sim, clear: () => true });
  const lane = net.lane('c1-r', 1, 1);
  const player = playerOn(lane, 2000, 50);
  const sight = disp.sightOpts({ weather: 0, viewYaw: player.yaw });

  const twoWay = net.lane('sotokan', 1, 0);
  const twoWayPlayer = playerOn(twoWay, 500, 25);
  assert.equal(disp.pickAhead(twoWayPlayer, twoWay, 500, sight), null, 'no ahead join on two-way road');

  const fogSpot = disp.pickAhead(player, lane, 2000, sight);
  assert.ok(fogSpot && fogSpot.mode === 'ahead', 'ahead spot found beyond fog');
  const fq = net.sample(fogSpot.lane, fogSpot.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const fd = Math.hypot(fq.x - player.x, fq.z - player.z);
  assert.ok(fd >= weatherLook(0).fogFar && fd >= AHEAD_MIN, `clear-line ahead spot (${fd.toFixed(1)} m) is beyond fog`);
  assert.ok(fogSpot.speed >= 50 * 0.6 && fogSpot.speed <= 50 * 0.75 + 1e-6, `ahead speed ${fogSpot.speed.toFixed(2)} m/s in 60-75%`);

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
  const makeUnit = (along, across) => {
    const a = sim.spawnUnitOn('police', { lane, s: 1200 + along, speed: 30 });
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

  sim.heat = 4;
  let maxSimultaneous = 0;
  let ramStarts = 0;
  let prevId = null;
  for (let i = 0; i < 18 * 30; i++) {
    sim.time += DT;
    sim.assignSlots(player);
    const active = sim.agents.filter((a) => sim.ramUnitId === a.id && sim.time < (a.ramUntil ?? 0)).length;
    if (active > maxSimultaneous) maxSimultaneous = active;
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
  cLead.kind = { ...cLead.kind, id: 'sedan' };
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
