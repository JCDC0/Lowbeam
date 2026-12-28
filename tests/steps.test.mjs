/** What a single step may cost, counted as work and not as time, so that a busy computer fails nothing. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drive, ground } from './drive-rig.mjs';

const { TrafficSim } = await import('../src/traffic/sim.js');
const { PoliceDirector } = await import('../src/police/director.js');
const { Dispatcher } = await import('../src/police/dispatch.js');
const { clearLine } = await import('../src/police/sight.js');
const { JOB, JobBoard } = await import('../src/race/job.js');
const { makeRng } = await import('../src/core/rng.js');
const { Clutter } = await import('../src/world/clutter.js');
const { ClutterView } = await import('../src/world/clutter-view.js');
const THREE = await import('three');

const net = drive.trafficNet;
const DT = 1 / 30;

function sampleLane(lane, s) {
  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  return { x: q.x, y: q.y, z: q.z, tx: q.tx, tz: q.tz };
}

function makeDriver(startRoad, startS, speed, seed) {
  const rng = makeRng(seed * 997 + 13);
  let lane = net.lane(startRoad, 1, 0) || net.lanes[0];
  let s = Math.min(lane.length * 0.5, startS);
  return {
    step(dt) {
      s += speed * dt;
      if (lane.mids.length && s > lane.mids[0].at && rng.next() < 0.015) {
        const m = lane.mids[Math.floor(rng.next() * lane.mids.length)];
        if (m && m.at >= s - speed * dt - 2 && m.lane && !m.lane.road.def.spur) {
          lane = m.lane;
          s = m.toS;
        }
      }
      if (s >= lane.length - 1) {
        if (lane.closed) s %= lane.length;
        else if (lane.ends.length) {
          const e = lane.ends[Math.floor(rng.next() * lane.ends.length)];
          lane = e.lane;
          s = e.toS;
        } else {
          const opp = (net.byRoad.get(lane.road.id) || []).find((l) => l.dir === -lane.dir);
          lane = opp || lane;
          s = 0;
        }
      }
      const q = sampleLane(lane, s);
      return { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed, vx: q.tx * speed, vz: q.tz * speed };
    },
    current() {
      const q = sampleLane(lane, s);
      return { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed, vx: q.tx * speed, vz: q.tz * speed };
    },
  };
}

test('JobBoard makes at most one offer and route lookup per step', () => {
  const places = ['garage', 'station', 'apron', 'hideout', 'garage', 'apron'].map((kind, i) => ({
    id: `j${i}`,
    name: `J${i}`,
    kind,
    x: i * 900,
    z: (i % 2) * 400,
    y: 0,
  }));
  let ways = 0;
  const board = new JobBoard(places, (a, b) => {
    ways++;
    return Math.hypot(a.x - b.x, a.z - b.z) * 1.2;
  }, makeRng(9).next);
  for (let i = 0; i < 400 && board.offers.length < JOB.offers; i++) {
    const before = ways;
    const countBefore = board.offers.length;
    board.step({ dt: 1 / 60, x: 2500, z: 100, speed: 0, dv: 0, hull: 1, chased: false });
    assert.ok(ways - before <= 1, `asked ${ways - before} routes in one step`);
    assert.ok(board.offers.length - countBefore <= 1, 'created more than one offer in one step');
  }
  assert.ok(board.offers.length >= 4, `${board.offers.length} offers`);
});

test('a broken stall vanishes at once in place, rest of chunk stays, and rebuilds >50% one chunk a frame', () => {
  const chunks = [...drive.clutter.chunks.entries()].filter(([, list]) => list.length >= 6).sort((a, b) => b[1].length - a[1].length);
  const [bigKey, bigItems] = chunks[0];
  const [secondKey, secondItems] = chunks[1];
  const subset = [
    ...bigItems.map((it) => ({ kind: it.kind, x: it.x, y: it.y, z: it.z, yaw: it.yaw })),
    ...secondItems.slice(0, 6).map((it) => ({ kind: it.kind, x: it.x, y: it.y, z: it.z, yaw: it.yaw })),
  ];
  const clutter = new Clutter(subset);
  const view = new ClutterView(new THREE.Group(), clutter);
  try {
    const entry = view.chunkMeshes.get(bigKey);
    assert.ok(entry && entry.solid);
    const solid0 = entry.solid;
    const glow0 = entry.glow;
    const stall = clutter.items.find((it) => it.chunkKey === bigKey && it.kind === 'stall')
      || clutter.items.find((it) => it.chunkKey === bigKey && it.kind !== 'firecrackers');
    const other = clutter.items.find((it) => it.chunkKey === bigKey && it.id !== stall.id && it.kind !== 'firecrackers');
    const otherSpan = entry.spans.get(other.id);
    const stallSpan = entry.spans.get(stall.id);
    const otherBefore = Array.from(solid0.geometry.attributes.position.array.slice(otherSpan.sOff * 3, (otherSpan.sOff + otherSpan.sCount) * 3));

    stall.broken = true;
    clutter.dirtyChunks.add(bigKey);
    view.update(clutter);

    assert.equal(view.chunkMeshes.get(bigKey).solid, solid0);
    assert.equal(view.chunkMeshes.get(bigKey).glow, glow0);
    const pos = solid0.geometry.attributes.position.array;
    for (let i = stallSpan.sOff; i < stallSpan.sOff + stallSpan.sCount; i += 3) {
      assert.equal(pos[i * 3], pos[i * 3 + 3]);
      assert.equal(pos[i * 3 + 1], pos[i * 3 + 4]);
      assert.equal(pos[i * 3 + 2], pos[i * 3 + 5]);
      assert.equal(pos[i * 3], pos[i * 3 + 6]);
      assert.equal(pos[i * 3 + 1], pos[i * 3 + 7]);
      assert.equal(pos[i * 3 + 2], pos[i * 3 + 8]);
    }
    if (stallSpan.gCount && glow0) {
      const gPos = glow0.geometry.attributes.position.array;
      for (let i = stallSpan.gOff; i < stallSpan.gOff + stallSpan.gCount; i += 3) {
        assert.equal(gPos[i * 3], gPos[i * 3 + 3]);
        assert.equal(gPos[i * 3 + 1], gPos[i * 3 + 4]);
        assert.equal(gPos[i * 3 + 2], gPos[i * 3 + 5]);
        assert.equal(gPos[i * 3], gPos[i * 3 + 6]);
        assert.equal(gPos[i * 3 + 1], gPos[i * 3 + 7]);
        assert.equal(gPos[i * 3 + 2], gPos[i * 3 + 8]);
      }
    }
    const otherAfter = Array.from(pos.slice(otherSpan.sOff * 3, (otherSpan.sOff + otherSpan.sCount) * 3));
    for (let i = 0; i < otherBefore.length; i++) assert.equal(otherAfter[i], otherBefore[i]);

    const bigList = clutter.chunks.get(bigKey).filter((it) => it.kind !== 'firecrackers');
    const secList = clutter.chunks.get(secondKey).filter((it) => it.kind !== 'firecrackers');
    const sec0 = view.chunkMeshes.get(secondKey).solid;
    for (let i = 0; i <= Math.floor(bigList.length / 2); i++) bigList[i].broken = true;
    for (let i = 0; i <= Math.floor(secList.length / 2); i++) secList[i].broken = true;
    clutter.dirtyChunks.add(bigKey);
    clutter.dirtyChunks.add(secondKey);

    view.update(clutter);
    const bigRebuilt1 = view.chunkMeshes.get(bigKey)?.solid !== solid0;
    const secRebuilt1 = view.chunkMeshes.get(secondKey)?.solid !== sec0;
    assert.equal((bigRebuilt1 ? 1 : 0) + (secRebuilt1 ? 1 : 0), 1);

    view.update(clutter);
    assert.notEqual(view.chunkMeshes.get(bigKey)?.solid, solid0);
    assert.notEqual(view.chunkMeshes.get(secondKey)?.solid, sec0);
  } finally {
    view.dispose();
  }
});

test('60 s heat 4 chase stays within per-step route and lane lookup work budgets', (t) => {
  const drv = makeDriver('c1-f', 1200, 34, 404);
  const sim = new TrafficSim(net, { seed: 4, target: 38, rivals: 5, patrols: 2 });
  sim.clear = (a, b) => clearLine(a, { x: b.x, y: b.y ?? a.y, z: b.z }, drive.sightSolid, ground.roads);
  sim.groundAt = drive.traffic.groundAt;
  sim.waterLevelAt = drive.traffic.waterLevelAt;
  sim.hitWorld = drive.traffic.hitWorld;
  sim.breakers = drive.breakers;
  const police = new PoliceDirector();
  const disp = new Dispatcher({ police, stations: drive.stations, traffic: sim, rand: makeRng(444).next });
  const p0 = drv.current();
  sim.populate(p0);
  police.heat.value = 4;
  sim.heat = 4;
  disp.step(DT, p0, police.update(DT, { player: p0, units: [], hitPolice: 3000, weather: 0 }), { weather: 0, viewYaw: p0.yaw });

  const origRoute = net.route;
  const origLanesAt = net.lanesAt;
  const origLocate = net.locate;
  let simRoutes = 0;
  let dispRoutes = 0;
  let stepLanesAt = 0;
  let stepLocate = 0;
  let inDisp = false;
  let maxSimRoutes = 0;
  let maxDispRoutes = 0;
  let maxLanesAt = 0;
  let maxLocate = 0;
  let maxTotalRoutes = 0;
  let totalRoutes = 0;
  let totalLanesAt = 0;
  const steps = 60 * 30;

  net.route = function (...args) {
    if (inDisp) dispRoutes++;
    else simRoutes++;
    return origRoute.apply(this, args);
  };
  net.lanesAt = function (...args) {
    stepLanesAt++;
    return origLanesAt.apply(this, args);
  };
  net.locate = function (...args) {
    stepLocate++;
    return origLocate.apply(this, args);
  };
  try {
    for (let i = 0; i < steps; i++) {
      const p = drv.step(DT);
      simRoutes = 0;
      dispRoutes = 0;
      stepLanesAt = 0;
      stepLocate = 0;
      inDisp = false;
      sim.update(DT, p, 0);
      const ev = sim.takeEvents();
      const units = sim.units().filter((a) => a.mode !== 'wreck' && !a.undercover && !a.quarry && !a.chase).map((a) => {
        const d = Math.hypot(a.x - p.x, a.z - p.z);
        return { id: a.id, x: a.x, z: a.z, yaw: a.yaw, d, off: 0, clear: d < 200, kind: a.kind.id, vx: a.vx, vz: a.vz, leave: !!a.leave, parked: a.mode === 'parked' };
      });
      const ord = police.update(DT, { player: p, units, weather: 0 });
      inDisp = true;
      disp.step(DT, p, ord, { putAway: ev.putAway, recycled: ev.recycled, viewYaw: p.yaw, weather: 0 });
      inDisp = false;
      if (police.active) sim.command(ord.chase === 'search' ? 'search' : 'chase', { keep: ord.keep, recruit: ord.recruit });
      sim.heat = police.active ? police.level : 0;

      const stepTotalRoutes = simRoutes + dispRoutes;
      totalRoutes += stepTotalRoutes;
      totalLanesAt += stepLanesAt;
      if (simRoutes > maxSimRoutes) maxSimRoutes = simRoutes;
      if (dispRoutes > maxDispRoutes) maxDispRoutes = dispRoutes;
      if (stepTotalRoutes > maxTotalRoutes) maxTotalRoutes = stepTotalRoutes;
      if (stepLanesAt > maxLanesAt) maxLanesAt = stepLanesAt;
      if (stepLocate > maxLocate) maxLocate = stepLocate;
    }
  } finally {
    net.route = origRoute;
    net.lanesAt = origLanesAt;
    net.locate = origLocate;
  }

  t.diagnostic(`heat4 60s work: maxSimRoutes=${maxSimRoutes} maxDispRoutes=${maxDispRoutes} maxTotalRoutes=${maxTotalRoutes} avgRoutes=${(totalRoutes / steps).toFixed(2)} maxLanesAt=${maxLanesAt} avgLanesAt=${(totalLanesAt / steps).toFixed(2)} maxLocate=${maxLocate}`);
  assert.ok(maxSimRoutes <= 2, `sim asked ${maxSimRoutes} routes in one step`);
  assert.ok(maxDispRoutes <= 24, `dispatcher asked ${maxDispRoutes} routes in one step`);
  assert.ok(maxLanesAt <= 80, `lanesAt looked up ${maxLanesAt} times in one step`);
});
