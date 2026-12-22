import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TrafficSim, TAKEDOWN_CREDIT_WINDOW, CHAIN_CREDIT_WINDOW } from '../../src/traffic/sim.js';
import { PoliceDirector, takedownBanner, TAKEDOWN_COMBO_TIME, TAKEDOWN_FLASH_COOLDOWN, TAKEDOWN_FLASH_REPEAT } from '../../src/police/director.js';
import { UNIT_BY_ID } from '../../src/police/units.js';
import { island, trafficNet } from '../island.mjs';

const net = trafficNet();
island();
const DT = 1 / 30;
const CAR = { mass: 1300, width: 1.75, length: 4.4, cgToFront: 1.2, wheelbase: 2.5, yawInertia: 2000 };

function makeUnit(sim, kindId = 'police', x = 0, z = 0, vx = 0, vz = 0, yaw = 0) {
  const lane = net.lane('c1-f', 1, 0);
  const u = sim.spawnUnitOn(kindId, { lane, s: 500, speed: Math.hypot(vx, vz) });
  u.x = x;
  u.y = 0;
  u.z = z;
  u.vx = vx;
  u.vz = vz;
  u.yaw = yaw;
  u.pursuit = 'chase';
  u.free = true;
  return u;
}

function makePlayer(x, z, vx = 0, vz = 0, yaw = 0) {
  return { x, y: 0, z, vx, vz, speed: Math.hypot(vx, vz), yaw, yawRate: 0 };
}

function startPursuit(dir) {
  const o = dir.update(DT, {
    player: { x: 0, z: 0, speed: 20 },
    units: [{ id: 1, x: 5, z: 0, yaw: 0, d: 5, clear: true, kind: 'police' }],
    hitPolice: 3000,
    money: 1e6,
  });
  assert.ok(dir.active);
  return o;
}

test('a unit that hits a wall alone pays nothing, adds no heat or infraction, burns and returns to the pool', () => {
  const sim = new TrafficSim(net, { seed: 61, target: 0, rivals: 0, patrols: 0 });
  sim.hitWorld = () => ({ nx: 0, nz: -1, depth: 0.2, px: 0, pz: 0 });
  const u = makeUnit(sim, 'police', 0, 0, 0, 40, 0);
  u.hp = 5;
  sim.collideWorld(u, DT);
  assert.equal(u.destroyed, true, 'unit is destroyed so it burns on the road');
  assert.equal(u.mode, 'wreck');
  assert.equal(u.pursuit, false);

  const ev = sim.takeEvents();
  assert.deepEqual(ev.destroyed, [], 'not credited to the player');
  assert.deepEqual(ev.selfWrecks, ['police'], 'reported in selfWrecks');
  assert.equal(ev.lost, 1, 'still removed from live pursuit units');

  const dir = new PoliceDirector({ rand: () => 0.5 });
  startPursuit(dir);
  const assignedBefore = dir.assigned;
  const bountyBefore = dir.pursuit.bounty;
  const disabledBefore = dir.pursuit.disabled;
  const infBefore = dir.pursuit.infractions.length;
  const heatBefore = dir.heat.value;

  const orders = dir.update(DT, {
    player: { x: 0, z: 0, speed: 20 },
    units: [{ id: 1, x: 10, z: 0, yaw: 0, d: 10, clear: true, kind: 'police' }],
    destroyed: ev.destroyed,
    money: 1e6,
  });
  for (let i = 0; i < ev.selfWrecks.length; i++) dir.unitRecycled();

  assert.equal(orders.events.some((e) => e.type === 'destroyed'), false, 'no destroyed event or banner');
  assert.ok(dir.pursuit.bounty - bountyBefore < 5, 'no takedown bounty paid');
  assert.equal(dir.pursuit.disabled, disabledBefore, 'no takedown counted');
  assert.equal(dir.pursuit.infractions.length, infBefore, 'no infraction added');
  assert.ok(dir.heat.value - heatBefore < 0.01, 'no takedown heat jump');
  assert.equal(dir.assigned, assignedBefore + 1, 'slot returned to the assigned pool');
});

test('a unit rammed into a wall by the player within 4 s pays; after 4 s it is a self wreck', () => {
  const sim = new TrafficSim(net, { seed: 62, target: 0, rivals: 0, patrols: 0 });
  sim.hitWorld = () => ({ nx: 0, nz: -1, depth: 0.2, px: 0, pz: 0 });

  const u = makeUnit(sim, 'police', 0, 3.6, 0, 0, 0);
  const player = makePlayer(0, 0, 0, 6, 0);
  sim.collideWithPlayer(player, CAR);
  assert.ok(u.playerHitAt !== undefined, 'player contact recorded');
  sim.time += TAKEDOWN_CREDIT_WINDOW - 0.5;
  u.vx = 0;
  u.vz = 40;
  u.hp = 5;
  sim.collideWorld(u, DT);
  const ev = sim.takeEvents();
  assert.deepEqual(ev.destroyed, ['police'], 'credited within 4 s of player ram');
  assert.deepEqual(ev.selfWrecks, []);
  assert.equal(ev.lost, 1);

  const late = makeUnit(sim, 'police', 0, 3.6, 0, 0, 0);
  const player2 = makePlayer(0, 0, 0, 6, 0);
  sim.collideWithPlayer(player2, CAR);
  sim.time += TAKEDOWN_CREDIT_WINDOW + 0.5;
  late.vx = 0;
  late.vz = 40;
  late.hp = 5;
  sim.collideWorld(late, DT);
  const evLate = sim.takeEvents();
  assert.deepEqual(evLate.destroyed, [], 'not credited past 4 s');
  assert.deepEqual(evLate.selfWrecks, ['police'], 'becomes a self wreck past 4 s');
});

test('a unit hit by a car the player knocked or a player-touched unit within 3 s pays', () => {
  const sim = new TrafficSim(net, { seed: 63, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane('c1-f', 1, 0);
  const civ = sim.spawn({ x: 0, z: 0 }, 0, 20000);
  assert.ok(civ);
  civ.x = 0;
  civ.y = 0;
  civ.z = 3.6;
  civ.vx = 0;
  civ.vz = 0;
  civ.yaw = 0;
  civ.mode = 'drive';
  const player = makePlayer(0, 0, 0, 12, 0);
  sim.collideWithPlayer(player, CAR);
  assert.equal(civ.playerKnocked, true, 'civilian marked as knocked by player');
  assert.ok(civ.mode === 'knocked' || civ.mode === 'wreck');

  const victim = makeUnit(sim, 'police', 0, civ.z + 3.6, 0, 0, Math.PI);
  victim.hp = 5;
  civ.vx = 0;
  civ.vz = 20;
  civ.lane = lane;
  sim.collideAgents();
  const evCiv = sim.takeEvents();
  assert.deepEqual(evCiv.destroyed, ['police'], 'knocked civilian credits the player');
  assert.deepEqual(evCiv.selfWrecks, []);

  const chainSim = new TrafficSim(net, { seed: 64, target: 0, rivals: 0, patrols: 0 });
  const buddy = makeUnit(chainSim, 'police', 0, 3.6, 0, 0, 0);
  chainSim.collideWithPlayer(makePlayer(0, 0, 0, 6, 0), CAR);
  chainSim.time += CHAIN_CREDIT_WINDOW - 0.5;
  const victim2 = makeUnit(chainSim, 'police', 0, buddy.z + 3.6, 0, 0, Math.PI);
  victim2.hp = 1;
  buddy.vx = 0;
  buddy.vz = 30;
  chainSim.collideAgents();
  const evChain = chainSim.takeEvents();
  assert.deepEqual(evChain.destroyed, ['police'], 'unit touched by player within 3 s passes credit');

  const oldSim = new TrafficSim(net, { seed: 65, target: 0, rivals: 0, patrols: 0 });
  const oldBuddy = makeUnit(oldSim, 'police', 0, 3.6, 0, 0, 0);
  oldSim.collideWithPlayer(makePlayer(0, 0, 0, 6, 0), CAR);
  oldSim.time += CHAIN_CREDIT_WINDOW + 0.5;
  const victim3 = makeUnit(oldSim, 'police', 0, oldBuddy.z + 3.6, 0, 0, Math.PI);
  victim3.hp = 1;
  oldBuddy.vx = 0;
  oldBuddy.vz = 30;
  oldSim.collideAgents();
  const evOld = oldSim.takeEvents();
  assert.deepEqual(evOld.destroyed, [], 'credit does not pass after 3 s');
  assert.deepEqual(evOld.selfWrecks, ['police']);
});

test('takedownBanner combines banners within 2.5 s, sums bounty and throttles flashes at 60 % after the first', () => {
  assert.equal(TAKEDOWN_COMBO_TIME, 2.5);
  assert.equal(TAKEDOWN_FLASH_COOLDOWN, 1.2);
  assert.equal(TAKEDOWN_FLASH_REPEAT, 0.6);

  const bCruiser = UNIT_BY_ID.get('police').bounty;
  const bInt = UNIT_BY_ID.get('police-int').bounty;
  const bRhino = UNIT_BY_ID.get('police-heavy').bounty;
  let state = { count: 0, bounty: 0, lastAt: -Infinity, flashAt: -Infinity };

  const r1 = takedownBanner(state, bCruiser, 'Patrol cruiser', 10);
  assert.equal(r1.head, 'COP TAKEN OUT');
  assert.equal(r1.sub, '+¥5,000   PATROL CRUISER');
  assert.equal(r1.bounty, 5000);
  assert.equal(r1.flash, true);
  assert.equal(r1.strength, 1);
  state = r1.state;

  const r2 = takedownBanner(state, bInt, 'Interceptor', 10.6);
  assert.equal(r2.head, 'DOUBLE TAKEDOWN');
  assert.equal(r2.sub, '+¥17,000');
  assert.equal(r2.bounty, 17000);
  assert.equal(r2.flash, false, 'no second flash inside 1.2 s');
  assert.equal(r2.strength, 0);
  state = r2.state;

  const r3 = takedownBanner(state, bRhino, 'Heavy SUV (Rhino)', 11.4);
  assert.equal(r3.head, 'TRIPLE TAKEDOWN');
  assert.equal(r3.sub, '+¥37,000');
  assert.equal(r3.bounty, 37000);
  assert.equal(r3.flash, true, 'flashes again once 1.2 s has passed');
  assert.equal(r3.strength, 0.6, 'repeat flash is 60 % strength');
  state = r3.state;

  const r4 = takedownBanner(state, bCruiser, 'Patrol cruiser', 12.0);
  assert.equal(r4.head, 'COPS TAKEN OUT x4');
  assert.equal(r4.sub, '+¥42,000');
  assert.equal(r4.bounty, 42000);
  assert.equal(r4.flash, false, 'throttled inside 1.2 s of previous flash');
  state = r4.state;

  const r5 = takedownBanner(state, bCruiser, 'Patrol cruiser', 15.0);
  assert.equal(r5.head, 'COP TAKEN OUT');
  assert.equal(r5.sub, '+¥5,000   PATROL CRUISER');
  assert.equal(r5.bounty, 5000);
  assert.equal(r5.flash, true);
  assert.equal(r5.strength, 1);
});
