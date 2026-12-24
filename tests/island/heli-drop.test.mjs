import { test } from 'node:test';
import assert from 'node:assert/strict';
import { island, trafficNet, scattered } from '../island.mjs';
import { TrafficSim, LAND_TIME, LAND_DIP } from '../../src/traffic/sim.js';
import { PoliceDirector } from '../../src/police/director.js';
import { createDropPlanner, onDropRoute, straightNext } from '../../src/police/dispatch.js';
import { CARRIER, planDrop } from '../../src/police/carrier.js';
import { Skyline } from '../../src/police/heli.js';
import { TOLLS, WORLD_HALF } from '../../src/world/layout.js';
import { junctionPatch, patchHeight } from '../../src/world/junctions.js';

const ground = island();
const net = trafficNet();
const scatter = scattered();
const skyline = new Skyline((x, z) => ground.hf.at(x, z), scatter.buildings, WORLD_HALF);
const DT = 1 / 30;

function makePlanner(sim, police) {
  const deck = { road: null, s: 0, d: 0, h: 0, edge: 0, lift: 0 };
  return createDropPlanner({
    ground,
    net,
    traffic: sim,
    police,
    skyline,
    covered: (x, z, y) => ground.roads.query(x, z, deck, 0, -Infinity, Infinity) && (deck.lift || 0) > 2 && deck.h > y + 2.5,
  });
}

function insideAnyJunction(x, z) {
  for (const j of ground.junctions) {
    const r = Math.max(...j.arms.map((a) => a.reach), j.r) * 2.6 + 2;
    if (Math.hypot(x - j.x, z - j.z) > r) continue;
    const p = junctionPatch(j);
    if (p && patchHeight(p, x, z) !== null) return true;
  }
  return false;
}

test('200 planned drops across the island land on a lane, off junctions, decks, ramps and plazas', (tctx) => {
  const sim = new TrafficSim(net, { seed: 71, target: 0, rivals: 0, patrols: 0 });
  const police = new PoliceDirector({ rand: () => 0.4 });
  const planner = makePlanner(sim, police);
  const deck = { road: null, s: 0, d: 0, h: 0, edge: 0, lift: 0 };
  const q = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };

  const candidates = net.lanes.filter((l) => l.cls !== 'ramp' && l.length >= 250);
  const speeds = [18, 25, 35, 50];
  let checked = 0;

  for (let i = 0; checked < 200 && i < candidates.length * 40; i++) {
    const lane = candidates[(i * 7) % candidates.length];
    const frac = ((Math.floor(i / candidates.length) * 0.13 + (i % 17) * 0.055) % 0.85) + 0.05;
    const s = lane.length * frac;
    const speed = speeds[i % speeds.length];
    net.sample(lane, s, q);
    const player = { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed };
    const ctx = planner(player);
    if (!ctx) continue;
    const spot = planDrop(ctx);
    if (!spot) continue;
    checked++;

    assert.ok(spot.lane && spot.lane.cls !== 'ramp', `drop ${checked} must not land on a ramp lane`);
    assert.ok(ground.roads.query(spot.x, spot.z, deck, 0, -Infinity, Infinity), `drop ${checked} on a road`);
    assert.notEqual(deck.road.def.cls, 'ramp', `drop ${checked} road query not a ramp`);
    assert.ok((deck.lift || 0) <= 2, `drop ${checked} lift ${deck.lift?.toFixed(2)} <= 2 m`);
    assert.equal(ctx.covered(spot.x, spot.z, spot.y), false, `drop ${checked} uncovered`);
    assert.ok(skyline.at(spot.x, spot.z) <= spot.y + 15, `drop ${checked} under skyline limit`);
    assert.equal(insideAnyJunction(spot.x, spot.z), false, `drop ${checked} outside every junction patch`);
    for (const toll of TOLLS) {
      assert.ok(Math.hypot(spot.x - toll.x, spot.z - toll.z) > 60, `drop ${checked} outside 60 m of ${toll.id}`);
    }
    const loc = net.locate(spot.x, spot.z, Math.atan2(spot.tx, spot.tz), spot.y + 0.5, 0);
    assert.ok(loc, `drop ${checked} locates onto a lane`);
  }
  assert.equal(checked, 200, `checked ${checked} planned drops`);
  tctx.diagnostic(`verified ${checked} planned drops across ${candidates.length} candidate lanes`);
});

test('a drop in a running chase adds one chasing unit, takes one from the pool, dips and moves toward the player within 1 s', () => {
  const sim = new TrafficSim(net, { seed: 72, target: 0, rivals: 0, patrols: 0 });
  sim.groundAt = (x, z, y) => ground.at(x, z, y + 1).h;
  const police = new PoliceDirector({ rand: () => 0.4 });
  const lane = net.lane('c1-r', 1, 1);
  const q = net.sample(lane, 800, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  const player = { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 30, vx: q.tx * 30, vz: q.tz * 30 };

  police.heat.value = 3;
  police.update(DT, { player, units: [], hitPolice: 3000 });
  assert.ok(police.active);
  const assignedBefore = police.assigned;
  const unitsBefore = sim.countUnits();

  const ctx = makePlanner(sim, police)(player);
  assert.ok(ctx);
  const spot = planDrop(ctx);
  assert.ok(spot);
  const a = sim.spawnDropped('police', { x: spot.x, y: spot.y + 0.3, z: spot.z, yaw: spot.yaw, lane: spot.lane, s: spot.s });
  assert.ok(a);
  police.unitSpawned();

  assert.equal(sim.countUnits(), unitsBefore + 1, 'one unit added');
  assert.equal(police.assigned, assignedBefore - 1, 'one taken from assigned pool');
  assert.equal(a.mode, 'drive');
  assert.equal(a.free, true);
  assert.equal(a.pursuit, 'chase');
  assert.equal(a.speed, 0);
  assert.ok(Math.abs(a.y - ground.at(spot.x, spot.z, spot.y + 1).h) < 1e-3, 'y snaps to the ground');

  const startX = a.x;
  const startZ = a.z;
  const startDist = Math.hypot(a.x - player.x, a.z - player.z);
  let minDip = 0;
  for (let i = 0; i < Math.round(0.35 / DT); i++) {
    sim.update(DT, player, 0);
    minDip = Math.min(minDip, a.landY || 0);
    if (i < Math.floor(LAND_TIME / DT) - 1) {
      assert.ok(Math.hypot(a.x - startX, a.z - startZ) < 0.01, 'does not drive during landing');
    }
  }
  assert.ok(Math.abs(minDip + LAND_DIP) < 0.025, `sinks ~0.12 m during landing (got ${minDip.toFixed(3)})`);

  for (let i = 0; i < Math.round(0.65 / DT); i++) {
    sim.update(DT, player, 0);
  }
  assert.equal(a.landY || 0, 0, 'rises back to ground after landing');
  const afterDist = Math.hypot(a.x - player.x, a.z - player.z);
  assert.ok(afterDist < startDist, `moves toward the player within 1 s (${startDist.toFixed(1)} -> ${afterDist.toFixed(1)})`);
  assert.ok(a.speed > 0, 'accelerating toward the player');
});

test('no air drop below heat 3, in a resupply, in a rally, in the first 15 s, or with empty pool; takes turns with the loads', () => {
  const stepAll = (dir, seconds, extra) => {
    const hits = [];
    for (let t = 0; t < seconds; t += DT) {
      const o = dir.update(DT, {
        player: { x: 0, z: 0, speed: 30 },
        units: [{ id: 1, x: 10, z: 0, yaw: 0, d: 10, clear: true, kind: 'police' }],
        ...extra,
      });
      if (o.airDrop) hits.push({ t, kind: o.airDropLoad.join() });
    }
    return hits;
  };

  const dLow = new PoliceDirector({ rand: () => 0.5 });
  dLow.heat.value = 1;
  dLow.update(DT, { player: { x: 0, z: 0, speed: 20 }, units: [], hitPolice: 3000 });
  assert.equal(stepAll(dLow, 90, {}).length, 0, 'no drop below heat 3');
  assert.ok(dLow.level < 3, 'heat stayed below 3 during the window');

  const dResup = new PoliceDirector({ rand: () => 0.5 });
  dResup.heat.value = 4;
  dResup.update(DT, { player: { x: 0, z: 0, speed: 20 }, units: [], hitPolice: 3000 });
  dResup.assigned = 3;
  assert.equal(stepAll(dResup, 30, {}).length, 0, 'no drop during a resupply clock');

  const dRally = new PoliceDirector({ rand: () => 0.5 });
  dRally.heat.value = 5;
  dRally.update(DT, { player: { x: 0, z: 0, speed: 20 }, units: [], hitPolice: 3000 });
  assert.equal(stepAll(dRally, 40, { rally: true }).length, 0, 'no drop during a rally');

  const dEmpty = new PoliceDirector({ rand: () => 0.5 });
  dEmpty.heat.value = 5;
  dEmpty.update(DT, { player: { x: 0, z: 0, speed: 20 }, units: [], hitPolice: 3000 });
  dEmpty.assigned = 0;
  assert.equal(stepAll(dEmpty, 40, {
    units: [
      { id: 1, x: 10, z: 0, yaw: 0, d: 10, clear: true, kind: 'police' },
      { id: 2, x: 15, z: 0, yaw: 0, d: 15, clear: true, kind: 'police' },
      { id: 3, x: 20, z: 0, yaw: 0, d: 20, clear: true, kind: 'police' },
    ],
  }).length, 0, 'no drop when assigned pool is 0');

  const d3 = new PoliceDirector({ rand: () => 0.5 });
  d3.heat.value = 3;
  d3.update(DT, { player: { x: 0, z: 0, speed: 20 }, units: [], hitPolice: 3000 });
  assert.equal(stepAll(d3, CARRIER.first - 0.5, {}).length, 0, 'none in the first 15 s');
  const h3 = stepAll(d3, 2, {});
  assert.equal(h3.length, 1);
  assert.equal(h3[0].kind, 'police,police,police,police', 'four cruisers at heat 3');

  const d4 = new PoliceDirector({ rand: () => 0.5 });
  d4.heat.value = 4;
  d4.update(DT, { player: { x: 0, z: 0, speed: 20 }, units: [], hitPolice: 3000 });
  const k1 = stepAll(d4, CARRIER.first + 1, {});
  const k2 = stepAll(d4, CARRIER.every[4] + 1, {});
  const k3 = stepAll(d4, CARRIER.every[4] + 1, {});
  assert.deepEqual([k1[0]?.kind, k2[0]?.kind, k3[0]?.kind], ['police-int,police-int', 'police,police,police,police', 'police-muscle,police-muscle']);
});

test('onDropRoute tracks sibling lanes within 900 m ahead and rejects passed or turned-off spots', () => {
  const lane1 = net.lane('c1-r', 1, 1);
  const lane0 = net.lane('c1-r', 1, 0);
  const qSpot = net.sample(lane1, 1000, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  const spot = { x: qSpot.x, y: qSpot.y, z: qSpot.z, yaw: Math.atan2(-qSpot.tx, -qSpot.tz), lane: lane1, s: 1000, dist: 500, tx: qSpot.tx, tz: qSpot.tz };

  const qSib = net.sample(lane0, 500, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  assert.equal(onDropRoute(spot, { x: qSib.x, y: qSib.y, z: qSib.z, yaw: Math.atan2(qSib.tx, qSib.tz) }, net), true, 'valid across sibling lanes within 900 m');

  const qFar = net.sample(lane1, 50, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  assert.equal(onDropRoute(spot, { x: qFar.x, y: qFar.y, z: qFar.z, yaw: Math.atan2(qFar.tx, qFar.tz) }, net), false, 'rejected beyond 900 m');

  const qPast = net.sample(lane1, 1020, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  assert.equal(onDropRoute(spot, { x: qPast.x, y: qPast.y, z: qPast.z, yaw: Math.atan2(qPast.tx, qPast.tz) }, net), false, 'rejected once passed');

  const other = net.lane('sotokan', 1, 0);
  const qOff = net.sample(other, 200, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  assert.equal(onDropRoute(spot, { x: qOff.x, y: qOff.y, z: qOff.z, yaw: Math.atan2(qOff.tx, qOff.tz) }, net), false, 'rejected after turning off');
  assert.equal(straightNext(lane1, net), null, 'closed lanes do not need straightNext');
});
