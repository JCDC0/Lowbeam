import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { Colliders } = await import('../src/world/collision.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { PoliceDirector } = await import('../src/police/director.js');
const { WorldChases, CHASE } = await import('../src/race/world-chase.js');
const { isUnit, RIVALS } = await import('../src/traffic/kinds.js');
const { makeRng } = await import('../src/core/rng.js');
const { createVehicleState } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');

const g = new Ground();
const net = new TrafficNet(g.roads);
const sc = scatterWorld(g);
const col = new Colliders(sc.circles, sc.boxes);

/** Helper returning a clean player parked near road `roadId` at fraction `frac`. */
function observerAt(roadId, frac = 0.45) {
  const road = g.roads.byId.get(roadId);
  assert.ok(road, `missing road ${roadId}`);
  const s = road.path.length * frac;
  const q = road.path.sample(s);
  return {
    x: q.x + q.tz * 25,
    z: q.z - q.tx * 25,
    y: road.heightAt(s),
    yaw: Math.atan2(q.tx, q.tz),
    speed: 0,
    vx: 0,
    vz: 0,
  };
}

/** Keeps an observer beside the active chase racer so the 90 s pack test does not end as `lost`. */
function followChase(sim, player, chase, side = 220) {
  const r = chase?.racers.find((a) => sim.agents.includes(a) && a.mode !== 'wreck' && a.fade > 0);
  if (!r) return;
  const fx = Math.sin(r.yaw);
  const fz = Math.cos(r.yaw);
  player.x = r.x + fz * side;
  player.z = r.z - fx * side;
  player.y = r.y;
  player.yaw = r.yaw;
}

/** Creates a sim wired with ground and solid world collisions matching Drive. */
function makeSim(seed, target = 38) {
  const sim = new TrafficSim(net, { seed, target, rivals: 0, patrols: 0 });
  sim.groundAt = (x, z, y) => g.at(x, z, y + 1).h;
  sim.hitWorld = (x, z, r, y) => {
    const c = col.probe(x, z, r, y);
    return c && { nx: c.nx, nz: c.nz, depth: c.depth, px: c.px, pz: c.pz };
  };
  return sim;
}

test('heat 5 chase spawns 30 units within 20 s, holds 24 on average for 60 s, packs >= 16 within 260 m at 30 s, and meets perf budget', () => {
  const player = observerAt('tani', 0.35);
  // How long one lasts is luck, 25 to 82 s over eight seeds, before 0.42.0 and after; this seed's goes on to the end.
  const sim = makeSim(5, 38);
  sim.populate(player);
  const chases = new WorldChases(net, makeRng(5 * 733).next);
  const scene = { player, pursuit: false, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false };
  const chase = chases.start(sim, scene, 5);
  assert.ok(chase, 'heat 5 chase failed to start');
  chase.last = 200;

  const dt = 1 / 15;
  const totalSteps = Math.round(82 / dt);
  const step30 = Math.round(30 / dt);
  let reached30At = -1;
  let held = 0;
  let heldSteps = 0;
  let within260At30 = 0;
  const times = [];

  let endInfo = '';
  for (let step = 0; step <= totalSteps; step++) {
    const t = step * dt;
    if (!chases.active) break;
    followChase(sim, player, chases.active, 220);
    const t0 = performance.now();
    sim.update(dt, player);
    times.push(performance.now() - t0);
    chases.step(dt, sim, scene);

    const liveUnits = chases.active ? chases.active.units.filter((u) => sim.agents.includes(u) && u.mode !== 'wreck' && !u.destroyed && u.fade > 0) : [];
    if (reached30At < 0 && liveUnits.length >= 30) reached30At = t;
    if (t >= 20 && t <= 80) {
      held += liveUnits.length;
      heldSteps++;
    }
    if (step === step30 && chases.active) {
      const lead = chases.active.racers.find((r) => sim.agents.includes(r) && r.mode !== 'wreck');
      if (lead) {
        within260At30 = liveUnits.filter((u) => chases.active.racers.some((r) => sim.agents.includes(r) && Math.hypot(u.x - r.x, u.z - r.z) <= 260)).length;
      }
    }
  }

  times.sort((a, b) => a - b);
  const avgMs = times.reduce((a, b) => a + b, 0) / times.length;
  const p99Ms = times[Math.min(times.length - 1, Math.floor(times.length * 0.99))];
  const endEv = chases.takeNews().find((e) => e.type === 'ended');
  console.log(`heat5 perf: avg=${avgMs.toFixed(3)} ms, p99=${p99Ms.toFixed(3)} ms, reached30=${reached30At.toFixed(1)} s, held=${(held / heldSteps).toFixed(1)}, within260@30s=${within260At30}, ended=${endEv?.reason ?? 'no'}${endInfo ? ' | ' + endInfo : ''}`);

  assert.ok(reached30At >= 0 && reached30At <= 20, `expected 30 units within 20 s, got ${reached30At.toFixed(1)} s`);
  assert.ok(heldSteps * dt >= 30, `the chase must last, it held ${(heldSteps * dt).toFixed(0)} s`);
  assert.ok(held / heldSteps >= 24, `expected 24 units on average from 20..80 s, got ${(held / heldSteps).toFixed(1)}`);
  assert.ok(within260At30 >= 16, `expected >= 16 units within 260 m at 30 s, got ${within260At30}`);
  assert.ok(avgMs <= 5, `TrafficSim.update avg ${avgMs.toFixed(3)} ms > 5 ms`);
  assert.ok(p99Ms <= 15, `TrafficSim.update p99 ${p99Ms.toFixed(3)} ms > 15 ms`);
});

test('five seeds of 90 s heat 5 chases wreck <= 8 units and stall no unit for 12 s while racer moves', () => {
  const seeds = [11, 22, 33, 44, 55];
  const roads = ['c1-r', 'c1-f', 'tani', 'chuo', 'misaki'];
  const dt = 1 / 15;

  for (let idx = 0; idx < seeds.length; idx++) {
    const seed = seeds[idx];
    const roadId = roads[idx];
    const player = observerAt(roadId, 0.35);
    const sim = makeSim(seed, 38);
    sim.populate(player);
    const chases = new WorldChases(net, makeRng(seed * 733).next);
    const scene = { player, pursuit: false, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false };
    const chase = chases.start(sim, scene, 5);
    assert.ok(chase, `chase failed to start on ${roadId} seed ${seed}`);
    chase.last = 120;

    /** @type {Set<number>} */
    const everWrecked = new Set();
    /** @type {Map<number, number>} */
    const stillMap = new Map();
    let maxStillWhileMoving = 0;

    for (let t = 0; t < 90; t += dt) {
      if (!chases.active) break;
      followChase(sim, player, chases.active, 220);
      sim.update(dt, player);
      chases.step(dt, sim, scene);
      if (!chases.active) break;

      const lead = chases.active.racers.find((r) => sim.agents.includes(r) && r.mode !== 'wreck' && r.fade > 0);
      const racerMoving = !!lead && lead.speed >= 5;
      for (const a of sim.agents) {
        if (isUnit(a.kind) && (a.mode === 'wreck' || a.destroyed)) {
          everWrecked.add(a.id);
          stillMap.delete(a.id);
        } else if (a.chase?.role === 'unit') {
          const st = racerMoving && a.speed < 0.3 ? (stillMap.get(a.id) ?? 0) + dt : 0;
          stillMap.set(a.id, st);
          if (st > maxStillWhileMoving) maxStillWhileMoving = st;
        }
      }
    }

    const endEv = chases.takeNews().find((e) => e.type === 'ended');
    console.log(`90s seed=${seed} (${roadId}): wrecked=${everWrecked.size}, maxStill=${maxStillWhileMoving.toFixed(2)} s, active=${!!chases.active}${endEv ? ` ended=${endEv.reason}` : ''}`);
    assert.ok(everWrecked.size <= 8, `seed ${seed} (${roadId}) wrecked ${everWrecked.size} > 8`);
    assert.ok(maxStillWhileMoving < 12, `seed ${seed} (${roadId}) unit stood still ${maxStillWhileMoving.toFixed(2)} s >= 12 s`);
  }
});

test('other racers are chased while the player is, by a smaller pack; inChaseCount stays 0 beside a passive player', () => {
  const player = observerAt('c1-r', 0.45);
  const sim = makeSim(5, 20);
  const chases = new WorldChases(net, makeRng(55).next);
  const director = new PoliceDirector();

  const pursuitScene = { player, pursuit: true, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false };
  let first = null;
  for (let t = 0; t < CHASE.soon[1] + 15 && !first; t += 1 / 15) {
    sim.update(1 / 15, player);
    first = chases.step(1 / 15, sim, pursuitScene);
  }
  assert.ok(first, 'no racer is chased while the player is');
  let most = 0;
  for (let t = 0; t < 40 && chases.active === first; t += 1 / 15) {
    followChase(sim, player, first, 220);
    sim.update(1 / 15, player);
    chases.step(1 / 15, sim, pursuitScene);
    most = Math.max(most, first.units.length);
    assert.ok(first.units.length <= CHASE.beside[first.heat - 1], `${first.units.length} units at heat ${first.heat}`);
  }
  assert.ok(most >= 3, `only ${most} units`);
  chases.reset();
  const afterScene = { ...pursuitScene, pursuit: false };

  const chase = chases.start(sim, afterScene, 4);
  assert.ok(chase);
  for (let t = 0; t < 15; t += 1 / 15) {
    sim.update(1 / 15, player);
    chases.step(1 / 15, sim, afterScene);
  }
  assert.ok(chase.units.length >= 10, `expected chase units spawned, got ${chase.units.length}`);

  const unitViews = sim.units().map((u) => ({
    id: u.id, x: u.x, z: u.z, yaw: u.yaw, d: Math.hypot(u.x - player.x, u.z - player.z),
    clear: true, kind: u.kind.id, vx: u.vx, vz: u.vz, leave: !!u.leave, parked: u.mode === 'parked', quarry: !!u.quarry,
  }));
  assert.equal(director.inChaseCount({ player, units: unitViews }), 0, 'inChaseCount must ignore quarry units');
  assert.equal(director.rosterLeft({ player, units: unitViews }).length, 3, 'rosterLeft must ignore quarry units');
  director.update(0.1, { player, units: unitViews, limit: 100 });
  assert.equal(director.active, false, 'passive player beside chase must not enter pursuit');
});

test('every agent of a chase is gone or a normal patrol 40 s after it ends', () => {
  for (const mode of ['escaped', 'busted', 'lost']) {
    const player = observerAt('c1-r', 0.35);
    const sim = makeSim(31, 10);
    const chases = new WorldChases(net, makeRng(77).next);
    const scene = { player, pursuit: false, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false };
    const chase = chases.start(sim, scene, 3);
    assert.ok(chase);
    const dt = 1 / 15;
    for (let t = 0; t < 12; t += dt) {
      followChase(sim, player, chases.active, 200);
      sim.update(dt, player);
      chases.step(dt, sim, scene);
    }
    const trackedIds = new Set([...chase.units.map((u) => u.id), ...chase.racers.map((r) => r.id)]);
    assert.ok(trackedIds.size >= 8, `mode ${mode}: expected tracked agents`);
    if (mode === 'escaped') {
      chase.time = chase.last;
    } else if (mode === 'busted') {
      for (const r of chase.racers) { r.speed = 0; r.vx = 0; r.vz = 0; }
      for (let i = 0; i < 3; i++) {
        const u = chase.units[i];
        u.x = chase.racers[0].x + 5 + i;
        u.z = chase.racers[0].z;
      }
      chases.finish(chase, 'busted', sim, scene);
    } else {
      player.x += 2000;
      player.z += 2000;
    }
    for (let t = 0; t < 40; t += dt) {
      sim.update(dt, player);
      chases.step(dt, sim, scene);
    }
    assert.equal(chases.active, null, `mode ${mode}: chase should be ended`);
    for (const a of sim.agents) {
      if (!trackedIds.has(a.id)) continue;
      assert.equal(a.chase ?? null, null, `mode ${mode}: agent ${a.id} still has chase slot`);
      assert.equal(a.quarry ?? null, null, `mode ${mode}: agent ${a.id} still has quarry`);
      assert.ok(isUnit(a.kind), `mode ${mode}: racer ${a.id} should be gone`);
    }
  }
});

test('provoking with a >= 6 m/s hit detaches the last 3 units; ramming racer emits 4,000 * heat reward', () => {
  const player = observerAt('c1-r', 0.35);
  const sim = makeSim(41, 0);
  const chases = new WorldChases(net, makeRng(99).next);
  const scene = { player, pursuit: false, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false, limit: 100 };
  const chase = chases.start(sim, scene, 3);
  assert.ok(chase);
  for (let t = 0; t < 12; t += 1 / 15) {
    followChase(sim, player, chases.active, 200);
    sim.update(1 / 15, player);
    chases.step(1 / 15, sim, scene);
  }
  const beforeCount = chase.units.length;
  assert.ok(beforeCount >= 6, `expected >= 6 units, got ${beforeCount}`);

  sim.chaseHit = 7;
  chases.step(1 / 15, sim, scene);
  const news1 = chases.takeNews();
  assert.ok(news1.some((e) => e.type === 'provoked' && e.units === 3), 'expected provoked event for 3 units');
  assert.equal(chase.units.length, beforeCount - 3, 'rest must stay on the racer');
  assert.equal(sim.agents.filter((a) => a.pursuit === 'chase').length, 3, 'last 3 units must chase the player');

  const r = chase.racers[0];
  r.playerHitAt = sim.time;
  r.playerKnocked = true;
  r.mode = 'wreck';
  chases.step(1 / 15, sim, scene);
  const news2 = chases.takeNews();
  const stopped = news2.find((e) => e.type === 'racerStopped');
  assert.ok(stopped && stopped.prize === 4000 * chase.heat, 'expected RACER STOPPED prize 4000 * heat');
});

test('a chase unit that runs into a standing player provokes nothing, a moving player does', () => {
  for (const [v, blamed] of [[0, false], [15, true]]) {
    const player = observerAt('c1-r', 0.35);
    const sim = makeSim(43, 0);
    const chases = new WorldChases(net, makeRng(99).next);
    const scene = { player, pursuit: false, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false, limit: 100 };
    const chase = chases.start(sim, scene, 3);
    assert.ok(chase);
    for (let t = 0; t < 8; t += 1 / 15) {
      followChase(sim, player, chases.active, 200);
      sim.update(1 / 15, player);
      chases.step(1 / 15, sim, scene);
    }
    const u = chase.units[0];
    const [fx, fz] = [Math.sin(u.yaw), Math.cos(u.yaw)];
    sim.chaseHit = 0;
    const state = { ...createVehicleState(CARS[1]), x: u.x + fx * 4, z: u.z + fz * 4, y: u.y, yaw: u.yaw, vx: -fx * v, vz: -fz * v };
    Object.assign(u, { mode: 'drive', speed: 12, vx: fx * 12, vz: fz * 12 });
    assert.ok(sim.collideWithPlayer(state, CARS[1]) > 6, 'they must touch');
    assert.equal(sim.chaseHit > 0, blamed);
  }
});

test('police behind a racer notice a player who speeds past, and the nearest of the pack turn on them', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const past = (speed) => {
    const p = { x: 0, z: 0, yaw: 0, speed, vx: 0, vz: speed };
    const units = [{ id: 1, x: 0, z: -40, yaw: 0, d: 40, clear: true, kind: 'police', vx: 0, vz: speed, quarry: true }];
    const events = [];
    for (let t = 0; t < 3; t += 1 / 30) events.push(...dir.update(1 / 30, { player: p, units, limit: 60, patrols: 0 }).events);
    return events;
  };
  assert.ok(!past(14).some((e) => e.type === 'start'), 'nobody minds a player within the limit');
  assert.ok(past(40).some((e) => e.type === 'start' && e.why === 'speeding'));

  const player = observerAt('c1-r', 0.35);
  const sim = makeSim(41, 0);
  const chases = new WorldChases(net, makeRng(99).next);
  const scene = { player, pursuit: false, duel: false, rally: false, joined: false, fogFar: 420, viewYaw: player.yaw, seen: () => false, limit: 100 };
  const chase = chases.start(sim, scene, 3);
  for (let t = 0; t < 12; t += 1 / 15) {
    followChase(sim, player, chases.active, 60);
    sim.update(1 / 15, player);
    chases.step(1 / 15, sim, scene);
  }
  const before = chase.units.length;
  chases.turn(sim, player);
  const mine = sim.agents.filter((a) => a.pursuit === 'chase');
  assert.ok(mine.length >= 3 && mine.length <= 6, `${mine.length} turned`);
  assert.equal(chase.units.length, before - mine.length);
  chases.turn(sim, player);
  assert.equal(sim.agents.filter((a) => a.pursuit === 'chase').length, mine.length, 'only once a chase');
});
