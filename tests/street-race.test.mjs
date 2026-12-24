import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { RIVALS, KIND_BY_ID, isUnit } = await import('../src/traffic/kinds.js');
const { StreetRaces, RACE, JOIN, RACER_OFF, buildRaceRoute } = await import('../src/race/street-race.js');
const { makeRng } = await import('../src/core/rng.js');
const { wrapAngle } = await import('../src/core/mathx.js');

const g = new Ground();
const net = new TrafficNet(g.roads);
const MAX_TURN = (100 * Math.PI) / 180;

/** @param {import('../src/traffic/net.js').Lane} lane */
function isAllowed(lane) {
  return lane.cls !== 'street' && lane.cls !== 'ramp' && lane.cls !== 'forest' && lane.road.surface !== 'gravel';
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

test('a patrol beside a race takes it up; in a pursuit two races run at most', () => {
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
  for (let t = 0; t < RACE.first + 90; t += 1 / 15) {
    sim.update(1 / 15, player);
    races.step(1 / 15, sim, pursuitScene);
    assert.ok(races.list.length <= RACE.beside, `${races.list.length} races`);
  }
  assert.ok(races.list.length > 0, 'no race runs while a pursuit is on');
});

/** A race on the expressway and a player at its start. */
function raceWithPlayer() {
  const sim = new TrafficSim(net, { seed: 4, target: 0, rivals: 0 });
  const races = new StreetRaces(net, makeRng(9).next);
  const road = g.roads.byId.get('c1-r');
  const p = road.path.sample(2500);
  const player = { x: p.x, z: p.z, y: road.heightAt(2500), yaw: Math.atan2(p.tx, p.tz), speed: 0, vx: 0, vz: 0 };
  let race = null;
  for (let k = 0; k < 40 && !race; k++) race = races.start(sim, { player });
  assert.ok(race, 'no race started');
  const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  /** Puts the player `left` m before the finish. */
  const at = (left) => {
    const leg = race.route.legs.find((l) => left >= l.after && left <= l.after + l.len);
    net.sample(leg.lane, leg.toS - (left - leg.after), q);
    Object.assign(player, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz) });
  };
  at(race.route.length - 5);
  return { sim, races, race, player, at };
}

test('the player joins beside a racing car only, and the first one home is paid by the length', () => {
  const { sim, races, race, player, at } = raceWithPlayer();
  assert.equal(!!races.joinable({ ...player, x: player.x + 3000 }), false, 'joined from 3 km away');
  assert.ok(races.join(player), 'could not join at the start');
  assert.equal(races.join(player), false, 'joined twice');
  for (let left = race.route.length - 20; left > 0; left -= 40) {
    at(left);
    races.step(0.1, sim, { player });
  }
  at(0);
  races.step(0.1, sim, { player });
  const [news] = races.takeNews();
  assert.equal(news.type, 'finish');
  assert.equal(news.place, 1);
  assert.equal(news.prize, Math.round((JOIN.prizes[0] * race.route.length) / 1000 / 500) * 500);
  assert.equal(races.joined, false, 'still in the race');
});

test('a player who finishes behind the others gets their place, and one who leaves the route is out', () => {
  const late = raceWithPlayer();
  late.races.join(late.player);
  late.race.finishOrder.push(...late.race.cars.slice(0, 2).map((a) => a.id));
  late.at(0);
  late.races.step(0.1, late.sim, { player: late.player });
  assert.equal(late.races.takeNews()[0].place, 3);

  const lost = raceWithPlayer();
  lost.races.join(lost.player);
  lost.player.x += 400;
  lost.player.z += 400;
  for (let t = 0; t < JOIN.off + 1 && lost.races.joined; t += 0.1) lost.races.step(0.1, lost.sim, { player: lost.player });
  const [news] = lost.races.takeNews();
  assert.deepEqual([news.type, news.reason], ['out', 'OFF THE ROUTE']);
});

test('the others push on when the player is ahead and ease off when they lead', () => {
  const { sim, races, race, player, at } = raceWithPlayer();
  races.join(player);
  at(race.route.length - 150);
  races.step(1, sim, { player });
  const chasing = race.cars.map((a) => a.race.boost);
  at(race.route.length);
  for (const a of race.cars) a.s += 330;
  races.step(1, sim, { player });
  race.cars.forEach((a, i) => assert.ok(a.race.boost < chasing[i], `car ${i}: ${a.race.boost} against ${chasing[i]}`));
});

test('nobody jumps: a rival left far behind comes back by road', () => {
  const { sim, races, race, player, at } = raceWithPlayer();
  races.join(player);
  at(race.route.length - 900);
  const from = race.cars.map((a) => ({ x: a.x, z: a.z, s: a.speed }));
  let hurry = 0;
  for (let t = 0; t < 12; t += 1 / 15) {
    sim.update(1 / 15, player);
    races.step(1 / 15, sim, { player, seen: () => false });
    race.cars.forEach((a, i) => {
      const moved = Math.hypot(a.x - from[i].x, a.z - from[i].z);
      assert.ok(moved < Math.max(a.speed, from[i].s) / 15 + 1.5, `car ${i} went ${moved.toFixed(0)} m in a step`);
      from[i] = { x: a.x, z: a.z, s: a.speed };
      hurry = Math.max(hurry, a.race.boost);
    });
  }
  assert.ok(hurry > JOIN.boost[1] + JOIN.chase * 0.9, 'they do not hurry');
});

test('up to four races run at once, one near the player and the others round the map', () => {
  const road = g.roads.byId.get('chuo');
  const s = road.path.length * 0.4;
  const p = road.path.sample(s);
  const player = { x: p.x, z: p.z, y: road.heightAt(s), yaw: Math.atan2(p.tx, p.tz), speed: 0, vx: 0, vz: 0 };
  const sim = new TrafficSim(net, { seed: 6, target: 10, rivals: 0, patrols: 0 });
  const races = new StreetRaces(net, makeRng(21).next);
  let most = 0;
  let sum = 0;
  let far = 0;
  const steps = 15 * 150;
  for (let k = 0; k < steps; k++) {
    sim.update(1 / 15, player);
    races.step(1 / 15, sim, { player });
    most = Math.max(most, races.list.length);
    sum += races.list.length;
    if (races.list.some((r) => r.away > RACE.near)) far++;
    assert.ok(races.list.every((r, i) => !i || r.away >= races.list[i - 1].away), 'the nearest first');
  }
  assert.equal(most, RACE.most);
  assert.ok(sum / steps > 2.2, `${(sum / steps).toFixed(1)} races on average`);
  assert.ok(far / steps > 0.6, `a race far away ${((far / steps) * 100).toFixed(0)} % of the time`);
});

test('a police car after a racer gets past a line of slow traffic without braking for it', () => {
  const sim = new TrafficSim(net, { seed: 8, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lanes.filter((l) => l.cls === 'arterial' && l.index === 0 && l.length > 1800).sort((a, b) => b.length - a.length)[0];
  const s = 300;
  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x + 200, z: q.z + 200, y: q.y, yaw: 0, speed: 0, vx: 0, vz: 0 };
  const civs = [60, 75, 90, 140, 155, 230].map((d) => putAgent(sim, KIND_BY_ID.get('sedan'), lane, s + d, 8, { factor: 0.5 }));
  const racer = putAgent(sim, RIVALS[0], lane, s + 260, 35);
  const unit = sim.spawnUnitOn('police', { lane, s, speed: 30 });
  unit.quarry = racer;
  unit.chase = { id: 1, role: 'unit', heat: 3, slot: 12 };
  racer.chase = { id: 1, role: 'racer', heat: 3, slot: 0 };
  let least = Infinity;
  let went = 0;
  for (let t = 0; t < 14; t += 1 / 30) {
    sim.update(1 / 30, player);
    least = Math.min(least, unit.speed);
    went += unit.speed / 30;
  }
  assert.ok(least > 20, `it never went under ${(least * 3.6).toFixed(0)} km/h`);
  assert.ok(went > 400, `${Math.round(went)} m in 14 s`);
  assert.ok(civs.every((c) => c.mode !== 'wreck'), 'and none is a wreck');
});

test('when near is set on an empty road, a race starts at once near the player even at the race cap', () => {
  const road = g.roads.byId.get('tani');
  assert.ok(road, 'missing road tani');
  const s = road.path.length * 0.5;
  const p = road.path.sample(s);
  const player = { x: p.x, z: p.z, y: road.heightAt(s), yaw: Math.atan2(p.tx, p.tz), speed: 0, vx: 0, vz: 0 };
  const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
  const races = new StreetRaces(net, makeRng(14).next);
  // Fill all 4 slots with live far races (> 500 m, one < RACE.near).
  const farLane = net.lane('c1-r', 1, 0);
  const farRaces = [550, 900, 1200, 1500].map((d, i) => {
    const route = { id: 900 + i, lanes: [farLane], legs: [{ lane: farLane, fromS: 0, toS: farLane.length, len: farLane.length, after: 0, link: null }], length: farLane.length, points: [], finish: { x: 0, z: 0, yaw: 0 }, roadName: 'FAR', startLane: farLane, startS: 0 };
    const car = putAgent(sim, RIVALS[i % RIVALS.length], farLane, 10 + i * 20, 0, {
      x: player.x + d,
      z: player.z,
      race: { id: 900 + i, route, at: 0, place: 1, done: false, count: 1 },
    });
    return {
      id: 900 + i, roadName: 'FAR', route,
      cars: [car], count: 1, time: 0, distance: d, finishOrder: [], placeTimer: 10, patrolAsked: true, player: null, waiting: 0, away: d,
    };
  });
  races.list = [...farRaces];
  races.timer = 999;
  const started = races.step(1, sim, { player, near: true, seen: () => false });
  assert.ok(started, 'a near race started immediately despite timer and cap');
  assert.ok(started.distance >= RACE.min && started.distance <= RACE.max, `distance ${started.distance.toFixed(0)} not in [${RACE.min}, ${RACE.max}]`);
  assert.equal(races.list.length, RACE.most, 'keeps total races at RACE.most by retiring the farthest');
  assert.ok(!races.list.includes(farRaces[3]), 'farthest race was retired');
});

test('a racer off its route for 15 s leaves the race and drives on as an ordinary racer', () => {
  const { sim, races, race, player } = raceWithPlayer();
  const straggler = race.cars[0];
  const offLane = net.lanes.find((l) => !race.route.legs.some((leg) => leg.lane.road === l.road && leg.lane.dir === l.dir));
  assert.ok(offLane, 'found a lane off the route');
  straggler.lane = offLane;
  straggler.s = 10;
  const rivalsBefore = sim.countRivals();
  races.step(RACER_OFF - 0.5, sim, { player });
  assert.ok(straggler.race, 'still in the race before 15 s');
  races.step(0.6, sim, { player });
  assert.equal(straggler.race, null, 'dropped out of the race at 15 s');
  assert.ok(!races.leaving.includes(straggler), 'not scheduled to fade out');
  assert.ok(!race.finishOrder.includes(straggler), 'not counted as finished');
  assert.equal(sim.countRivals(), rivalsBefore + 1, 'counted as an ordinary racer again');
});
