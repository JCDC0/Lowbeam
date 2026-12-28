import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet, lightState } = await import('../src/traffic/net.js');
const { TrafficSim, PLAYER_CREDIT_MIN_HIT } = await import('../src/traffic/sim.js');
const { KIND_BY_ID } = await import('../src/traffic/kinds.js');
const { createVehicleState } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');

const g = new Ground();
const net = new TrafficNet(g.roads);

function placeOn(sim, lane, s, speed, kind, extra = {}) {
  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const a = {
    id: sim.nextId++,
    kind,
    paint: kind.paint[0],
    lane,
    s,
    speed,
    factor: 1,
    x: q.x,
    y: q.y,
    z: q.z,
    yaw: Math.atan2(q.tx, q.tz),
    vx: q.tx * speed,
    vz: q.tz * speed,
    yawRate: 0,
    ex: 0,
    ez: 0,
    cap: Infinity,
    capUntil: 0,
    plan: null,
    end: null,
    changeDuration: 0,
    changeTimer: 0,
    mode: 'drive',
    age: 0,
    wreckAge: 0,
    laneHold: 0,
    duel: false,
    signal: 0,
    signalTimer: 0,
    signalTarget: null,
    nextChange: 0,
    inertia: (kind.mass * (kind.length ** 2 + kind.width ** 2)) / 12,
    brake: 0,
    fade: 1,
    ...extra,
  };
  sim.agents.push(a);
  return a;
}

test('a sedan before the line of chuo:r0 at s 1501 clears it within 34 s on an empty road', () => {
  const lane = net.lane('chuo', -1, 0);
  assert.ok(lane, 'missing chuo:r0');
  const stop = lane.stops.find((st) => Math.abs(st.s - 1501) < 5);
  assert.ok(stop, 'no stop near s 1501 on chuo:r0');
  const sim = new TrafficSim(net, { seed: 1, target: 0, rivals: 0, patrols: 0 });
  const q = net.sample(lane, stop.s - 10, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + q.tz * 25, z: q.z - q.tx * 25, y: q.y, speed: 0, yaw: 0 };
  const a = placeOn(sim, lane, stop.s - 10, 0, KIND_BY_ID.get('sedan'), { nextChange: 1e9 });
  const clearAt = stop.s + (stop.box ?? 0);
  let throughAt = Infinity;
  for (let t = 0; t < 34; t += 1 / 30) {
    sim.update(1 / 30, player);
    if (sim.agents.includes(a) && (a.lane !== lane || a.s > clearAt)) {
      throughAt = t;
      break;
    }
  }
  console.log(`chuo:r0 s=${stop.s.toFixed(1)} box=${stop.box ?? 0}: cleared in ${throughAt.toFixed(2)} s`);
  assert.ok(throughAt <= 34, `sedan stuck before chuo:r0 s=${stop.s.toFixed(1)}: final s=${a.s.toFixed(1)}, lane=${a.lane.id}, speed=${a.speed.toFixed(2)}`);
});

test('at the end of ohashi for 120 s no car exceeds still 80, two rounds of its lights', () => {
  const ohashi = g.roads.byId.get('ohashi');
  assert.ok(ohashi, 'missing ohashi');
  const at = ohashi.path.length;
  const p = ohashi.path.sample(at);
  // Beside the crossing: on the road itself the traffic waits for whoever stands there.
  const player = { x: p.x + p.tz * 25 + p.tx * 24, z: p.z - p.tx * 25 + p.tz * 24, y: ohashi.heightAt(at), speed: 0, yaw: 0 };
  const sim = new TrafficSim(net);
  let maxStill = 0;
  let worstInfo = '';
  for (let t = 0; t < 120; t += 1 / 15) {
    sim.update(1 / 15, player);
    for (const a of sim.agents) {
      if ((a.still || 0) > maxStill) {
        maxStill = a.still;
        worstInfo = `${a.id} ${a.kind.id} on ${a.lane.id}@${a.s.toFixed(1)} t=${t.toFixed(1)}`;
      }
    }
  }
  console.log(`ohashi end max still: ${maxStill.toFixed(1)} s (${worstInfo})`);
  assert.ok(maxStill <= 80, `car still ${maxStill.toFixed(1)} s > 80 (${worstInfo})`);
});

test('every two lit stops of one lane within 12 m share a green phase in 0 to 33.2 s', () => {
  const bad = [];
  let pairs = 0;
  for (const lane of net.lanes) {
    const lit = lane.stops.filter((st) => st.node);
    for (let i = 0; i < lit.length; i++) {
      for (let j = i + 1; j < lit.length; j++) {
        if (Math.abs(lit[j].s - lit[i].s) > 12) continue;
        pairs++;
        let bothGreen = false;
        for (let t = 0; t <= 33.2 + 1e-6; t += 0.2) {
          if (lightState(lit[i].node, lit[i].axis, t) === 'green' && lightState(lit[j].node, lit[j].axis, t) === 'green') {
            bothGreen = true;
            break;
          }
        }
        if (!bothGreen) bad.push(`${lane.id}: s=${lit[i].s.toFixed(1)} & ${lit[j].s.toFixed(1)}`);
      }
    }
  }
  console.log(`lit stop pairs within 12 m: ${pairs}, bad: ${bad.length}`);
  assert.deepEqual(bad, [], `close lit stops never share green: ${bad.join('; ')}`);
});

test('after a lane change on ohashi the chosen end link has positive weight', () => {
  const sim = new TrafficSim(net, { seed: 2, target: 0, rivals: 0, patrols: 0 });
  const lane0 = net.lane('ohashi', 1, 0);
  const lane1 = net.lane('ohashi', 1, 1);
  assert.ok(lane0 && lane1, 'missing ohashi forward lanes');
  const q = net.sample(lane0, 500, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + q.tz * 30, z: q.z - q.tx * 30, y: q.y, speed: 0, yaw: 0 };
  const a = placeOn(sim, lane0, 500, 20, KIND_BY_ID.get('sedan'));
  sim.choose(a);
  const endBefore = a.end;
  sim.startLaneChange(a, lane1);
  assert.ok(a.end, 'a.end is null after lane change on ohashi');
  assert.ok(a.lane.ends.includes(a.end), `a.end is not in ${a.lane.id}.ends`);
  assert.ok(a.end.weight > 0, `a.end.weight is ${a.end.weight} on ${a.lane.id} (was ${endBefore?.lane.id}:${endBefore?.weight})`);
});

test('a unit going home over 2000 m away by road stays in agents after 20 s with player 100 m off', () => {
  let startLane = null;
  let startS = 0;
  let home = null;
  let bestDist = 0;
  const roadIds = ['c1-f', 'c1-r', 'kuro', 'tani', 'ohashi', 'shima'];
  const stations = [];
  for (const id of roadIds) {
    const l = net.lane(id, 1, 0);
    if (!l || l.length < 100) continue;
    const s = l.length - 50;
    const q = net.sample(l, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    stations.push({ lane: l, s, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz) });
  }
  outer: for (const id of roadIds) {
    const l = net.lane(id, 1, 0);
    if (!l || l.length < 400) continue;
    const s = 100;
    for (const st of stations) {
      if (st.lane === l) continue;
      if (!net.route(l, s, [{ lane: st.lane, s: st.s }], { maxCost: 2000, uturn: 45 })) {
        startLane = l;
        startS = s;
        home = st;
        const qa = net.sample(l, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
        bestDist = Math.hypot(qa.x - st.x, qa.z - st.z);
        break outer;
      }
    }
  }
  assert.ok(startLane && home, 'could not find a pair over 2000 m apart by road');
  const sim = new TrafficSim(net, { seed: 5, target: 0, rivals: 0, patrols: 0 });
  const a = sim.spawnUnitOn('police', { lane: startLane, s: startS, speed: 12 });
  assert.ok(a, 'failed to spawn police unit');
  a.home = { x: home.x, y: home.y, z: home.z, yaw: home.yaw };
  const player = { x: a.x + 100, z: a.z, y: a.y, speed: 0, yaw: 0 };
  for (let t = 0; t < 20; t += 1 / 30) {
    player.x = a.x + 100;
    player.z = a.z;
    sim.update(1 / 30, player);
  }
  console.log(`stepHome from ${startLane.id}@${startS} to ${home.lane.id}@${home.s} (straight ${bestDist.toFixed(0)} m): in agents=${sim.agents.includes(a)}, fade=${a.fade}, noRoute=${a.noRoute}`);
  assert.ok(sim.agents.includes(a), 'unit going home was removed before 20 s');
  assert.ok(a.fade > 0, `unit fade dropped to ${a.fade}`);
});

test('a civilian on shirahama-oki whose last turn is crowded waits at m.at and stays in agents', () => {
  const lanes = net.byRoad.get('shirahama-oki') || [];
  let lane = null;
  let mid = null;
  for (const l of lanes) {
    if (l.ends.length || l.closed) continue;
    const m = l.mids.find((x) => x.kind === 'turn' && x.weight === 1);
    if (m) {
      lane = l;
      mid = m;
      break;
    }
  }
  if (!lane) {
    for (const l of lanes) {
      if (l.ends.length || l.closed) continue;
      const m = l.mids[l.mids.length - 1];
      if (m) {
        lane = l;
        mid = m;
        break;
      }
    }
  }
  assert.ok(lane && mid, 'no dead-end lane with a turn on shirahama-oki');
  const sim = new TrafficSim(net, { seed: 4, target: 0, rivals: 0, patrols: 0 });
  const startS = Math.max(0, mid.at - 35);
  const q = net.sample(lane, mid.at, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + q.tz * 25, z: q.z - q.tx * 25, y: q.y, speed: 0, yaw: 0 };
  const a = placeOn(sim, lane, startS, 14, KIND_BY_ID.get('sedan'), { plan: mid, nextChange: 1e9 });
  placeOn(sim, mid.lane, mid.toS, 0, KIND_BY_ID.get('sedan'), { mode: 'parked', nextChange: 1e9 });
  for (let t = 0; t < 10; t += 1 / 30) {
    sim.update(1 / 30, player);
  }
  console.log(`shirahama-oki ${lane.id} m.at=${mid.at.toFixed(1)}: final s=${a.s.toFixed(2)}, speed=${a.speed.toFixed(2)}, inAgents=${sim.agents.includes(a)}, hasPlan=${a.plan === mid}`);
  assert.ok(sim.agents.includes(a), 'civilian disappeared off the end of shirahama-oki');
  assert.equal(a.lane, lane, 'civilian left its lane into a crowded turn');
  assert.ok(Math.abs(a.s - mid.at) < 0.01, `expected s=${mid.at.toFixed(2)}, got ${a.s.toFixed(2)}`);
  assert.equal(a.speed, 0, `expected speed 0 while waiting, got ${a.speed}`);
  assert.equal(a.plan, mid, 'expected civilian to keep its planned turn while waiting');
});

test('pushing a destroyed unit adds nothing to policeHit while a 10 m/s hit on a live unit in a pursuit does', () => {
  const sim = new TrafficSim(net, { seed: 9, target: 0, rivals: 0, patrols: 0 });
  const spec = CARS[0];
  const lane = net.lane('c1-r', 1, 0);
  assert.ok(lane, 'missing c1-r:f0');

  const wreck = sim.spawnUnitOn('police', { lane, s: 500, speed: 0 });
  assert.ok(wreck);
  wreck.mode = 'wreck';
  wreck.destroyed = true;
  wreck.hp = 0;
  wreck.vx = 0;
  wreck.vz = 0;
  const p1 = createVehicleState(spec);
  Object.assign(p1, {
    x: wreck.x - Math.sin(wreck.yaw) * 3.0,
    y: wreck.y,
    z: wreck.z - Math.cos(wreck.yaw) * 3.0,
    yaw: wreck.yaw,
    vx: Math.sin(wreck.yaw) * 10,
    vz: Math.cos(wreck.yaw) * 10,
    speed: 10,
  });
  const wreckHit = sim.collideWithPlayer(p1, spec);
  assert.ok(wreckHit >= PLAYER_CREDIT_MIN_HIT, `expected contact with destroyed unit >= ${PLAYER_CREDIT_MIN_HIT}, got ${wreckHit}`);
  assert.equal(sim.policeHit, 0, `pushing destroyed unit added ${sim.policeHit} to policeHit`);

  sim.heat = 1;
  const live = sim.spawnUnitOn('police', { lane, s: 800, speed: 0 });
  assert.ok(live);
  live.pursuit = 'chase';
  live.vx = 0;
  live.vz = 0;
  const p2 = createVehicleState(spec);
  Object.assign(p2, {
    x: live.x - Math.sin(live.yaw) * 3.0,
    y: live.y,
    z: live.z - Math.cos(live.yaw) * 3.0,
    yaw: live.yaw,
    vx: Math.sin(live.yaw) * 10,
    vz: Math.cos(live.yaw) * 10,
    speed: 10,
  });
  const liveHit = sim.collideWithPlayer(p2, spec);
  console.log(`wreckHit=${wreckHit.toFixed(2)}, liveHit=${liveHit.toFixed(2)}, policeHit=${sim.policeHit.toFixed(2)}`);
  assert.ok(liveHit >= 6, `expected live hit near 10 m/s, got ${liveHit}`);
  assert.equal(sim.policeHit, liveHit, `expected policeHit ${liveHit}, got ${sim.policeHit}`);
});
