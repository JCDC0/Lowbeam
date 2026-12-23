import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim, racerPace } = await import('../src/traffic/sim.js');
const { KIND_BY_ID, RIVALS } = await import('../src/traffic/kinds.js');
const {
  BLACKLIST,
  BOSS_CRUISE_SCALE,
  awardBossWin,
  blacklistBadge,
  cleanBlacklist,
  lacks,
  nextRival,
  ready,
  totalsOf,
} = await import('../src/race/blacklist.js');
const {
  BOSS_OFF_ROUTE,
  bossBoost,
  COUNTDOWN,
  DRAIN_MAX,
  Duel,
  canChallenge,
  distanceToRoute,
} = await import('../src/race/duel.js');
const { StreetRaces, buildRaceRoute, progressOn } = await import('../src/race/street-race.js');
const { WorldChases } = await import('../src/race/world-chase.js');
const { blacklistRows } = await import('../src/ui/blacklist.js');
const { makeRng } = await import('../src/core/rng.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);

/** Advances a duel by `seconds` at 30 Hz with fixed world snapshot. */
function runDuel(duel, seconds, world) {
  const events = [];
  for (let t = 0; t < seconds; t += 1 / 30) {
    events.push(...duel.update(1 / 30, world));
  }
  return events;
}

test('the blacklist table is sound: ranks 8 to 1, rising stats, valid Kuroshio roads and kinds', () => {
  assert.equal(BLACKLIST.length, 8);
  assert.deepEqual(BLACKLIST.map((r) => r.rank), [8, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(BLACKLIST.map((r) => r.wins), [0, 1, 2, 4, 6, 8, 11, 15]);
  assert.deepEqual(BLACKLIST.map((r) => r.bounty), [0, 20000, 60000, 120000, 200000, 320000, 480000, 700000]);
  assert.deepEqual(BLACKLIST.map((r) => r.prize), [25000, 40000, 60000, 80000, 110000, 140000, 200000, 500000]);
  assert.deepEqual(BLACKLIST.map((r) => r.pace), [0.96, 0.99, 1.02, 1.05, 1.08, 1.11, 1.14, 1.18]);

  const paints = new Set();
  for (let i = 0; i < BLACKLIST.length; i++) {
    const r = BLACKLIST[i];
    if (i > 0) {
      const prev = BLACKLIST[i - 1];
      assert.ok(r.wins > prev.wins, `wins must rise at rank ${r.rank}`);
      assert.ok(r.bounty > prev.bounty, `bounty must rise at rank ${r.rank}`);
      assert.ok(r.prize > prev.prize, `prize must rise at rank ${r.rank}`);
      assert.ok(r.pace > prev.pace, `pace must rise at rank ${r.rank}`);
    }
    assert.ok(ground.roads.byId.has(r.road), `missing Kuroshio road ${r.road} for rank ${r.rank}`);
    const kind = KIND_BY_ID.get(r.kind);
    assert.ok(kind && RIVALS.includes(kind), `missing rival kind ${r.kind} for rank ${r.rank}`);
    assert.ok(kind.paint.includes(r.paint), `paint ${r.paint.toString(16)} not in ${r.kind} palette`);
    paints.add(r.paint);
    const lane = net.lane(r.road, 1, 0);
    assert.ok(lane, `missing lane for ${r.road}`);
    const route = buildRaceRoute(net, lane, Math.min(200, lane.length * 0.2), 3500, makeRng(10 + r.rank).next, null, r.rank);
    assert.ok(route && route.length >= 1500, `failed to build route on ${r.road}`);
  }
  assert.equal(paints.size, 8, 'all eight bosses should have distinct paints');
});

test('needs, totals and missing words', () => {
  assert.deepEqual(totalsOf({ 'rv-kei': 2, 'bl-8': 1, bad: -3, nope: 'x' }, 3, { bounty: 45000 }), {
    wins: 6,
    bounty: 45000,
  });
  assert.deepEqual(totalsOf(null, 'bad', []), { wins: 0, bounty: 0 });

  const r5 = BLACKLIST.find((r) => r.rank === 5);
  assert.equal(ready(r5, { wins: 4, bounty: 120000 }), true);
  assert.equal(ready(r5, { wins: 3, bounty: 120000 }), false);
  assert.equal(ready(r5, { wins: 4, bounty: 119999 }), false);
  assert.equal(lacks(r5, { wins: 4, bounty: 120000 }), '');
  assert.equal(lacks(r5, { wins: 3, bounty: 120000 }), '1 MORE WIN');
  assert.equal(lacks(r5, { wins: 2, bounty: 120000 }), '2 MORE WINS');
  assert.equal(lacks(r5, { wins: 4, bounty: 80000 }), '¥40,000 MORE BOUNTY');
  assert.equal(lacks(r5, { wins: 2, bounty: 80000 }), '2 MORE WINS, ¥40,000 MORE BOUNTY');
});

test('broken saved data is cleaned cleanly', () => {
  for (const raw of [null, undefined, 'bad', 42, [], { beaten: 'bl-8' }, { beaten: {} }]) {
    assert.deepEqual(cleanBlacklist(raw), { beaten: [] });
  }
  assert.deepEqual(cleanBlacklist({ beaten: ['bl-6', 'fake', 99, null, 'bl-8', 'bl-6', 'bl-7'] }), {
    beaten: ['bl-8', 'bl-7', 'bl-6'],
  });
});

test('nextRival, page rows and map badge advance as bosses are beaten', () => {
  let state = cleanBlacklist({ beaten: [] });
  assert.equal(nextRival(state)?.rank, 8);

  const badge8 = blacklistBadge(state, { wins: 0, bounty: 0 }, ground.roads.byId);
  assert.ok(badge8);
  assert.equal(badge8.kind, 'blacklist');
  assert.equal(badge8.rank, 8);
  const hama = ground.roads.byId.get('hama');
  const mid = hama.path.sample(hama.path.length * 0.5);
  assert.ok(Math.hypot(badge8.x - mid.x, badge8.z - mid.z) < 0.01);

  const firstWin = awardBossWin(state, BLACKLIST[0]);
  state = firstWin.state;
  assert.equal(nextRival(state)?.rank, 7);
  assert.equal(blacklistBadge(state, { wins: 1, bounty: 0 }, ground.roads.byId), null);
  assert.equal(blacklistBadge(state, { wins: 1, bounty: 20000 }, ground.roads.byId)?.rank, 7);

  const rows = blacklistRows(state, { wins: 1, bounty: 0 });
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(rows[7].status, 'BEATEN');
  assert.equal(rows[7].beaten, true);
  assert.equal(rows[6].next, true);
  assert.equal(rows[6].status, '¥20,000 MORE BOUNTY');
  assert.equal(rows[5].name, '? ? ?');
  assert.equal(rows[5].status, '');

  const rowsReady = blacklistRows(state, { wins: 1, bounty: 20000 });
  assert.equal(rowsReady[6].status, 'WAITING ON TANI VALLEY ROAD');

  const allBeaten = cleanBlacklist({ beaten: BLACKLIST.map((r) => r.id) });
  assert.equal(nextRival(allBeaten), null);
  assert.equal(blacklistBadge(allBeaten, { wins: 99, bounty: 9999999 }, ground.roads.byId), null);
});

test('boss spawns on its road out of sight and is excluded from racer count, races, chases and patrols', () => {
  const rival = BLACKLIST.find((r) => r.rank === 8);
  const road = ground.roads.byId.get(rival.road);
  const at = 1200;
  const p = road.path.sample(at);
  const player = { x: p.x, y: road.heightAt(at), z: p.z, yaw: Math.atan2(p.tx, p.tz), speed: 0, vx: 0, vz: 0 };

  const sim = new TrafficSim(net, { seed: 21, target: 0, rivals: 0, patrols: 0 });
  assert.equal(sim.spawnBoss(rival, player, { min: 200, max: 400, seen: () => true }), null);

  let seenChecks = 0;
  const boss = sim.spawnBoss(rival, player, {
    min: 200,
    max: 400,
    seen: () => {
      seenChecks++;
      return false;
    },
  });
  assert.ok(boss, 'boss should spawn out of sight ahead on hama');
  assert.ok(seenChecks > 0);
  assert.equal(boss.boss, 8);
  assert.equal(boss.bossPace, rival.pace);
  assert.equal(boss.paint, rival.paint);
  assert.equal(boss.lane.road.id, rival.road);
  const dist = Math.hypot(boss.x - player.x, boss.z - player.z);
  assert.ok(dist >= 200 && dist <= 400, `spawn distance ${dist.toFixed(1)} outside [200, 400]`);
  const ahead = (boss.x - player.x) * Math.sin(player.yaw) + (boss.z - player.z) * Math.cos(player.yaw);
  assert.ok(ahead > 0, 'boss should spawn ahead of the player');
  assert.ok(boss.vx * p.tx + boss.vz * p.tz > 0, 'boss should drive the player way');

  const cruise = racerPace(boss, boss.lane);
  assert.ok(Math.abs(cruise - 60 * rival.pace * BOSS_CRUISE_SCALE) < 1e-6);
  boss.duel = true;
  assert.ok(Math.abs(racerPace(boss, boss.lane) - 60 * rival.pace) < 1e-6);
  boss.duel = false;

  assert.equal(sim.countRivals(), 0, 'boss must not count among the five racers');
  assert.equal(sim.countCivilians(), 0, 'boss must not count as civilian');

  const patrol = sim.spawnUnitOn('police', { lane: boss.lane, s: Math.max(0, boss.s - 30), speed: boss.speed });
  assert.ok(patrol);
  for (let t = 0; t < 4; t += 1 / 15) {
    sim.update(1 / 15, { ...player, x: boss.x, z: boss.z });
    assert.equal(patrol.quarry ?? null, null, 'patrol must never chase a boss');
  }
  sim.update(1 / 15, { ...player, x: boss.x + 250, z: boss.z });
  assert.ok(sim.agents.includes(boss), 'boss must not despawn past LEAVE_RANGE on an arterial road');

  const races = new StreetRaces(net, makeRng(5).next);
  const race = races.start(sim, { player, pursuit: false, duel: false, rally: false, seen: () => false });
  if (race) assert.ok(!race.cars.includes(boss), 'street race must not pick the boss');

  const chases = new WorldChases(net, makeRng(7).next);
  const chase = chases.start(sim, { player, pursuit: false, duel: false, rally: false, joined: false, seen: () => false }, 2);
  if (chase) assert.ok(!chase.racers.includes(boss), 'world chase must not pick the boss');

  assert.ok(canChallenge({ distance: 55, ahead: false, road: 'kuro', boss: 5 }));
  assert.ok(canChallenge({ distance: 60, ahead: true, road: 'hama', boss: 8 }));
  assert.ok(!canChallenge({ distance: 61, ahead: true, road: 'hama', boss: 8 }));
});

test('a boss duel along a route is won by lead at the end, by gauge, and lost off the route', () => {
  const rival = BLACKLIST.find((r) => r.rank === 5);
  const lane = net.lane(rival.road, 1, 0);
  const route = buildRaceRoute(net, lane, 200, 3500, makeRng(15).next, null, 1001);
  assert.ok(route);

  const duelInfo = { id: rival.id, name: `#${rival.rank} ${rival.name}`, speedFactor: rival.pace, prize: rival.prize, boss: rival.rank };

  const endWin = new Duel(duelInfo, { route, prize: rival.prize });
  runDuel(endWin, COUNTDOWN + 0.1, { playerLeft: 100, rivalLeft: 120 });
  endWin.update(1 / 30, { playerLeft: 0, rivalLeft: 25 });
  assert.equal(endWin.state, 'won');
  assert.equal(endWin.result().prize, rival.prize);

  const endLoss = new Duel(duelInfo, { route, prize: rival.prize });
  runDuel(endLoss, COUNTDOWN + 0.1, { playerLeft: 120, rivalLeft: 100 });
  endLoss.update(1 / 30, { playerLeft: 20, rivalLeft: 0 });
  assert.equal(endLoss.state, 'lost');
  assert.equal(endLoss.result().prize, 0);

  const gaugeWin = new Duel(duelInfo, { route, prize: rival.prize });
  runDuel(gaugeWin, COUNTDOWN + 0.1, { playerLeft: 500, rivalLeft: 500 });
  let t = 0;
  while (gaugeWin.state === 'running' && t < 30) {
    gaugeWin.update(1 / 30, { playerLeft: 1000, rivalLeft: 1200 });
    t += 1 / 30;
  }
  assert.equal(gaugeWin.state, 'won');
  assert.equal(gaugeWin.result().reason, 'drained');

  const offLoss = new Duel(duelInfo, { route, prize: rival.prize });
  runDuel(offLoss, COUNTDOWN + 0.1, { playerLeft: 1000, rivalLeft: 1000 });
  const before = offLoss.gauge.player;
  offLoss.update(1, { playerLeft: 950, rivalLeft: 1000, playerOff: true });
  assert.ok(Math.abs(before - offLoss.gauge.player - DRAIN_MAX) < 1e-6, 'off-route driver loses at worst rate even when ahead');
  for (let k = 0; k < 10 && offLoss.state === 'running'; k++) {
    offLoss.update(0.5, { playerLeft: 950, rivalLeft: 1000, playerOff: true });
  }
  assert.equal(offLoss.state, 'lost');

  const pt = route.points[0];
  assert.ok(distanceToRoute(route, pt[0], pt[1]) < 0.01);
  assert.ok(distanceToRoute(route, pt[0] + BOSS_OFF_ROUTE + 5, pt[1]) > BOSS_OFF_ROUTE || distanceToRoute(route, pt[0], pt[1] + BOSS_OFF_ROUTE + 5) > BOSS_OFF_ROUTE);
  assert.ok(progressOn(net, route, { x: pt[0], z: pt[1], yaw: 0 }, 0) !== null);
});

test('a boss prize is paid once', () => {
  const rival = BLACKLIST.find((r) => r.rank === 6);
  const first = awardBossWin({ beaten: [] }, rival);
  assert.equal(first.first, true);
  assert.equal(first.paid, rival.prize);
  assert.deepEqual(first.state.beaten, [rival.id]);

  const second = awardBossWin(first.state, rival);
  assert.equal(second.first, false);
  assert.equal(second.paid, 0);
  assert.deepEqual(second.state.beaten, [rival.id]);
});

test('a boss eases off for a driver who falls back and gives away less the higher they stand', () => {
  for (const rank of [8, 5, 1]) {
    assert.ok(bossBoost(rank, -200) < bossBoost(rank, 0) && bossBoost(rank, 100) > bossBoost(rank, 0) && bossBoost(rank, 0) < 0.93, `#${rank}`);
  }
  assert.ok(bossBoost(1, -400) > bossBoost(8, -400) && bossBoost(1, 400) > bossBoost(8, 400));
});

test('a police car or the traffic cannot put a boss out of a duel, the player can', () => {
  const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
  const road = ground.roads.byId.get('hama');
  const q = road.path.sample(road.path.length * 0.4);
  const boss = sim.spawnBoss(BLACKLIST[0], { x: q.x, z: q.z, yaw: Math.atan2(q.tx, q.tz) });
  sim.knock(boss, 30, 1500);
  assert.notEqual(boss.mode, 'wreck');
  sim.knock(boss, 30, 1500, { fromPlayer: true });
  assert.equal(boss.mode, 'wreck');
});
