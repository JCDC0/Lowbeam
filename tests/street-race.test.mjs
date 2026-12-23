import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { RIVALS, KIND_BY_ID, isUnit } = await import('../src/traffic/kinds.js');
const { StreetRaces, RACE, buildRaceRoute } = await import('../src/race/street-race.js');
const { makeRng } = await import('../src/core/rng.js');
const { wrapAngle } = await import('../src/core/mathx.js');

const g = new Ground();
const net = new TrafficNet(g.roads);
const MAX_TURN = (100 * Math.PI) / 180;

/** @param {import('../src/traffic/net.js').Lane} lane */
function isAllowed(lane) {
  return lane.cls !== 'street' && lane.cls !== 'ramp' && lane.cls !== 'forest' && lane.road.surface !== 'gravel';
}

/** Finds a straight, junction-free start on a one-lane-each-way road for overtaking tests. */
function findStraightTwoWay(roadId) {
  const lane = net.lane(roadId, 1, 0);
  assert.ok(lane && !lane.oneway, `expected two-way lane on ${roadId}`);
  const q0 = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const q1 = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  for (let s = 40; s < lane.length - 360; s += 20) {
    if (lane.stops.some((st) => st.s >= s - 10 && st.s <= s + 320)) continue;
    if (lane.mids.some((m) => m.at >= s - 10 && m.at <= s + 320)) continue;
    net.sample(lane, s, q0);
    let prev = Math.atan2(q0.tx, q0.tz);
    let sum = 0;
    for (let d = 15; d <= 200; d += 15) {
      net.sample(lane, s + d, q1);
      const y = Math.atan2(q1.tx, q1.tz);
      sum += Math.abs(wrapAngle(y - prev));
      prev = y;
    }
    if (sum < 0.08) return { lane, s };
  }
  assert.fail(`no straight two-way stretch found on ${roadId}`);
}

/** Spawns a minimal driving agent directly on a lane for controlled scenario tests. */
function putAgent(sim, kind, lane, s, speed, extra = {}) {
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
    side: 0,
    passingId: null,
    returning: false,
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
  sim.choose(a);
  sim.agents.push(a);
  return a;
}

test('20 random Kuroshio routes are >= 1,500 m, connected, no streets, no lane twice', () => {
  const rng = makeRng(101);
  const starts = net.lanes.filter((l) => isAllowed(l) && l.index === 0);
  const qa = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const qb = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  let built = 0;
  let attempts = 0;
  while (built < 20 && attempts < 200) {
    attempts++;
    const lane = rng.pick(starts);
    const s = rng.range(0, Math.max(0, lane.length - 100));
    const target = rng.range(RACE.length[0], RACE.length[1]);
    const route = buildRaceRoute(net, lane, s, target, rng.next, null, built + 1);
    if (!route) continue;
    built++;
    assert.ok(route.length >= 1500, `route ${built} length ${route.length.toFixed(1)} < 1500`);
    const seenLanes = new Set();
    const seenCarriage = new Set();
    for (let i = 0; i < route.legs.length; i++) {
      const leg = route.legs[i];
      assert.ok(isAllowed(leg.lane), `route ${built} used disallowed lane ${leg.lane.id} (${leg.lane.cls})`);
      assert.ok(!seenLanes.has(leg.lane.id), `route ${built} reused lane ${leg.lane.id}`);
      const ckey = `${leg.lane.road.id}:${leg.lane.dir}`;
      assert.ok(!seenCarriage.has(ckey), `route ${built} reused carriageway ${ckey}`);
      seenLanes.add(leg.lane.id);
      seenCarriage.add(ckey);
      if (i + 1 < route.legs.length) {
        const next = route.legs[i + 1];
        const link = [...leg.lane.mids, ...leg.lane.ends].find(
          (l) => l.lane === next.lane && Math.abs(l.at - leg.toS) < 1 && Math.abs(l.toS - next.fromS) < 1
        );
        assert.ok(link, `route ${built} disconnected between ${leg.lane.id}@${leg.toS.toFixed(1)} and ${next.lane.id}@${next.fromS.toFixed(1)}`);
        net.sample(leg.lane, link.at, qa);
        net.sample(next.lane, link.toS, qb);
        const turn = Math.abs(wrapAngle(Math.atan2(qb.tx, qb.tz) - Math.atan2(qa.tx, qa.tz)));
        assert.ok(turn <= MAX_TURN + 1e-6, `route ${built} turn ${(turn * 180 / Math.PI).toFixed(1)} deg > 100`);
      }
    }
  }
  assert.equal(built, 20, `expected 20 routes, built ${built}`);
});

test('whole races at c1-r, tani, chuo and misaki across 3 seeds meet targets', () => {
  const roads = ['c1-r', 'tani', 'chuo', 'misaki'];
  const seeds = [1, 2, 3];
  const dt = 1 / 15;
  const steps = Math.round(120 / dt);

  let totalCars = 0;
  let totalDoneOrRacing = 0;
  let totalWrecked = 0;
  let speedRatioSum = 0;
  let speedRatioSamples = 0;
  let totalCivKnocked = 0;
  let totalCivAll = 0;
  const raceMeanRatios = [];

  for (const roadId of roads) {
    const road = g.roads.byId.get(roadId);
    assert.ok(road, `missing road ${roadId}`);
    const at = road.path.length * 0.45;
    const q = road.path.sample(at);
    const player = {
      x: q.x + q.tz * 25,
      z: q.z - q.tx * 25,
      y: road.heightAt(at),
      yaw: Math.atan2(q.tx, q.tz),
      speed: 0,
      vx: 0,
      vz: 0,
    };

    for (const seed of seeds) {
      const sim = new TrafficSim(net, { seed });
      sim.populate(player);
      const races = new StreetRaces(net, makeRng(seed * 997 + roadId.charCodeAt(0) * 13).next);
      const scene = { player, pursuit: false, duel: false, rally: false, seen: () => false };
      const started = races.start(sim, scene);
      assert.ok(started, `failed to start race at ${roadId} seed ${seed}`);

      const cars = started.cars;
      const kinds = new Set(cars.map((c) => c.kind.id));
      assert.equal(kinds.size, cars.length, 'race cars must have distinct kinds');

      /** @type {Map<number, string>} */
      const prevMode = new Map();
      let civKnocked = 0;
      let civKnockedByRace = 0;
      let raceSpeedSum = 0;
      let raceSpeedN = 0;

      for (let k = 0; k < steps; k++) {
        sim.update(dt, player);
        races.step(dt, sim, scene);
        for (const a of sim.agents) {
          if (!sim.isRival(a) && !isUnit(a.kind) && !a.barrier) {
            const before = prevMode.get(a.id);
            if (before === 'drive' && a.mode !== 'drive') {
              civKnocked++;
              if (cars.some((c) => sim.agents.includes(c) && Math.hypot(c.x - a.x, c.z - a.z) < 16)) {
                civKnockedByRace++;
              }
            }
            prevMode.set(a.id, a.mode);
          }
          if (a.race && a.race.id === started.id && !a.race.done && a.mode === 'drive') {
            raceSpeedSum += a.speed / Math.max(0.1, a.lane.limit);
            raceSpeedN++;
          }
        }
      }

      let ok = 0;
      let wrecked = 0;
      for (const c of cars) {
        if (c.mode === 'wreck') wrecked++;
        else if (c.race?.done || (sim.agents.includes(c) && c.fade > 0)) ok++;
      }
      totalCars += cars.length;
      totalDoneOrRacing += ok;
      totalWrecked += wrecked;
      speedRatioSum += raceSpeedSum;
      speedRatioSamples += raceSpeedN;
      totalCivKnocked += civKnockedByRace;
      totalCivAll += civKnocked;

      const meanRatio = raceSpeedN ? raceSpeedSum / raceSpeedN : 0;
      raceMeanRatios.push(meanRatio);
      console.log(`race ${roadId} seed=${seed} (${started.roadName}, ${started.route.length.toFixed(0)} m): ok=${ok}/${cars.length}, wrecked=${wrecked}, speed/limit=${meanRatio.toFixed(2)}, civByRace=${civKnockedByRace}, civAll=${civKnocked}`);
    }
  }

  const okPct = totalDoneOrRacing / totalCars;
  const wreckPct = totalWrecked / totalCars;
  const meanSpeedRatio = speedRatioSum / Math.max(1, speedRatioSamples);
  const perRaceSpeedRatio = raceMeanRatios.reduce((a, b) => a + b, 0) / Math.max(1, raceMeanRatios.length);
  const avgCivKnocked = totalCivKnocked / (roads.length * seeds.length);
  const avgCivAll = totalCivAll / (roads.length * seeds.length);
  console.log(`TOTAL 12 races: ok=${totalDoneOrRacing}/${totalCars} (${(okPct * 100).toFixed(1)}%), wrecked=${totalWrecked}/${totalCars} (${(wreckPct * 100).toFixed(1)}%), speed/limit=${perRaceSpeedRatio.toFixed(2)} (pooled=${meanSpeedRatio.toFixed(2)}), civByRace/race=${avgCivKnocked.toFixed(2)}, civAll/race=${avgCivAll.toFixed(2)}`);

  assert.ok(okPct >= 0.8, `only ${(okPct * 100).toFixed(1)}% finished or racing (< 80%)`);
  assert.ok(wreckPct <= 0.15, `${(wreckPct * 100).toFixed(1)}% wrecked (> 15%)`);
  assert.ok(perRaceSpeedRatio > 1.1, `mean speed/limit ${perRaceSpeedRatio.toFixed(2)} <= 1.1`);
  assert.ok(avgCivKnocked < 2, `civilians knocked ${avgCivKnocked.toFixed(2)}/race >= 2`);
});

test('on a two-way road a race car passes a slow civilian, and holds when a car is coming', () => {
  const { lane, s } = findStraightTwoWay('tani');
  const oncoming = net.lane('tani', -1, 0);
  assert.ok(oncoming, 'expected oncoming lane on tani');
  const civKind = KIND_BY_ID.get('sedan');
  const rivalKind = RIVALS[0];
  const route = buildRaceRoute(net, lane, s, 2000, makeRng(5).next, null, 1);
  assert.ok(route, 'expected route on tani');

  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + q.tz * 40, z: q.z - q.tx * 40, y: q.y, yaw: 0, speed: 0, vx: 0, vz: 0 };

  {
    const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
    const civ = putAgent(sim, civKind, lane, s + 30, 6);
    const racer = putAgent(sim, rivalKind, lane, s, 24, {
      race: { id: 1, route, at: 0, place: 1, done: false, count: 3 },
    });
    let maxSide = 0;
    let listedInOncoming = false;
    for (let t = 0; t < 6; t += 1 / 30) {
      sim.update(1 / 30, player);
      if ((racer.side || 0) > maxSide) maxSide = racer.side || 0;
      if ((racer.side || 0) > 0.5 && (sim.byLane.get(oncoming) || []).includes(racer)) listedInOncoming = true;
    }
    assert.ok(maxSide > 2, `racer did not swing out (maxSide=${maxSide.toFixed(2)})`);
    assert.ok(listedInOncoming, 'racer was not listed in oncoming lane while passing');
    assert.ok(racer.s > civ.s + 6, `racer did not pass civilian (racer.s=${racer.s.toFixed(1)}, civ.s=${civ.s.toFixed(1)})`);
  }

  {
    const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
    putAgent(sim, civKind, lane, s + 30, 6);
    putAgent(sim, civKind, oncoming, oncoming.length - (s + 110), 12);
    const racer = putAgent(sim, rivalKind, lane, s, 24, {
      race: { id: 1, route, at: 0, place: 1, done: false, count: 3 },
    });
    let maxSide = 0;
    for (let t = 0; t < 2.0; t += 1 / 30) {
      sim.update(1 / 30, player);
      if ((racer.side || 0) > maxSide) maxSide = racer.side || 0;
    }
    assert.equal(maxSide, 0, `racer swung out into oncoming car (maxSide=${maxSide.toFixed(2)})`);
  }
});

test('a patrol beside a race takes it up; a pursuit blocks starting a race', () => {
  const lane = net.lane('c1-r', 1, 0);
  const s = 1500;
  const route = buildRaceRoute(net, lane, s, 2000, makeRng(9).next, null, 1);
  assert.ok(route);

  const sim = new TrafficSim(net, { seed: 11, target: 0, rivals: 0, patrols: 0 });
  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + q.tz * 40, z: q.z - q.tx * 40, y: q.y, yaw: 0, speed: 0, vx: 0, vz: 0 };
  const racer = putAgent(sim, RIVALS[0], lane, s + 95, lane.limit * 0.8, {
    race: { id: 1, route, at: 0, place: 1, done: false, count: 3 },
  });
  const patrol = sim.spawnUnitOn('police', { lane, s, speed: lane.limit * 0.8 });
  assert.ok(patrol);

  for (let t = 0; t < 8; t += 1 / 15) {
    sim.update(1 / 15, player);
    if (patrol.quarry === racer) break;
  }
  assert.equal(patrol.quarry, racer, 'patrol within 120 m should take up race car regardless of TAIL.over');

  const races = new StreetRaces(net, makeRng(7).next);
  const pursuitScene = { player, pursuit: true, duel: false, rally: false, seen: () => false };
  for (let t = 0; t < RACE.first + 10; t += 1 / 15) {
    races.step(1 / 15, sim, pursuitScene);
  }
  assert.equal(races.active, null, 'no race should start while a pursuit is on');
  assert.equal(races.start(sim, pursuitScene), null, 'forced start should also refuse during pursuit');
});
