import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { StreetRaces, progressOn } = await import('../src/race/street-race.js');
const { GRID, GRID_STARTS, gridBoxes, gridHeat, gridLanes, gridPrize, gridRoute, gridTable, startAt, startGrid, clearGrid } = await import('../src/race/grid.js');
const { makeRng } = await import('../src/core/rng.js');

const g = new Ground();
const net = new TrafficNet(g.roads);
const at = (lane, s) => net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });

/** Someone who drives the route at `speed` m/s, from their box on. */
function driver(route, box) {
  const p = { x: box.x, y: box.y, z: box.z, yaw: Math.atan2(box.tx, box.tz), speed: 0, vx: 0, vz: 0, width: 1.9, length: 4.5 };
  let k = 0;
  let { s } = box;
  return {
    p,
    step(dt, speed) {
      s += speed * dt;
      while (k < route.legs.length - 1 && s > route.legs[k].toS) {
        s = route.legs[k + 1].fromS + s - route.legs[k].toS;
        k++;
      }
      const q = at(route.legs[k].lane, Math.min(s, route.legs[k].toS));
      Object.assign(p, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed, vx: q.tx * speed, vz: q.tz * speed });
    },
  };
}

function setUp(start, event, seed = 5) {
  const sim = new TrafficSim(net, { seed, target: 14, rivals: 0, patrols: 0 });
  const races = new StreetRaces(net, makeRng(seed).next);
  const got = startGrid(races, sim, { player: { x: 0, z: 0 } }, start, event);
  assert.ok(got, `${start.id} ${event.id}`);
  return { sim, races, ...got, me: driver(got.race.route, got.box) };
}

test('12 starts stand apart on straight roads, with a box for 16 and a route for every event', () => {
  assert.equal(GRID_STARTS.length, 12);
  const spots = GRID_STARTS.map((start) => {
    const lanes = gridLanes(net, start);
    assert.ok(lanes.length >= 2, `${start.id} has two lanes a direction`);
    const line = at(lanes[0], start.s);
    for (const event of GRID.events) {
      const route = gridRoute(net, start, event);
      const length = (route?.length ?? 0) - GRID.back;
      assert.ok(length >= event.length[0] && length <= event.length[1] + 1, `${start.id} ${event.id}: ${length}`);
      assert.equal(route.length, gridRoute(net, start, event).length, 'the same route every time');
    }
    const boxes = gridBoxes(net, start, 16);
    for (const [i, b] of boxes.entries()) {
      assert.ok(b.s > start.s - GRID.back, `${start.id} box ${i} is on the route`);
      assert.ok(b.tx * line.tx + b.tz * line.tz > 0.97, `${start.id} box ${i} looks down the road`);
      for (const o of boxes.slice(0, i)) assert.ok(Math.hypot(o.x - b.x, o.z - b.z) > 3, `${start.id} boxes apart`);
    }
    assert.equal(startAt(net, line), start);
    return line;
  });
  for (const [i, a] of spots.entries()) for (const b of spots.slice(0, i)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 900, 'starts apart');
  assert.equal(startAt(net, { x: spots[0].x + 60, z: spots[0].z }), null);
});

test('nobody moves under the red lamps; at GO a field of 16 gets away and is still a field after 40 s', () => {
  const event = GRID.events[3];
  for (const start of [GRID_STARTS[1], GRID_STARTS[5]]) {
    const { sim, races, race, me } = setUp(start, event);
    assert.equal(race.cars.length, 15);
    const from = race.cars.map((a) => [a.x, a.z]);
    const news = [];
    const dt = 1 / 30;
    let t = 0;
    for (; t < GRID.hold + 40; t += dt) {
      const go = race.grid.hold <= 0;
      me.step(dt, go ? Math.min(38, (t - GRID.hold) * 7) : 0);
      sim.update(dt, me.p);
      races.step(dt, sim, { player: me.p });
      news.push(...races.takeNews().map((n) => n.type + (n.count ?? '')));
      if (!go) race.cars.forEach((a, i) => assert.ok(Math.hypot(a.x - from[i][0], a.z - from[i][1]) < 0.6, `${start.id} car ${i} waits`));
      if (news.at(-1) === 'go') {
        clearGrid(sim, race.route, race.id);
        news.push('gone');
      }
    }
    assert.deepEqual(news.filter((n) => n !== 'gone'), ['lamp3', 'lamp2', 'lamp1', 'go']);
    const still = race.cars.filter((a) => sim.agents.includes(a) && a.mode !== 'wreck' && a.race && !a.race.done).length;
    assert.ok(still >= 13, `${start.id}: ${still} of 15 still race`);
    const away = race.cars.map((a, i) => Math.hypot(a.x - from[i][0], a.z - from[i][1])).sort((a, b) => a - b);
    assert.ok(away[3] > 300, `${start.id}: most are far down the road, ${away.map(Math.round)}`);
    assert.ok(race.player.place > 1 && race.player.place <= 16);
    assert.equal(races.list.length, 1, 'no other race meanwhile');
  }
});

test('the winner of a duel is paid by the kilometer', () => {
  const event = GRID.events[0];
  const { sim, races, race, me } = setUp(GRID_STARTS[8], event);
  let end = null;
  for (let t = 0; t < 200 && !end; t += 1 / 20) {
    me.step(1 / 20, race.grid.hold <= 0 ? 62 : 0);
    sim.update(1 / 20, me.p);
    races.step(1 / 20, sim, { player: me.p });
    end = races.takeNews().find((n) => n.type === 'finish' || n.type === 'out') ?? null;
  }
  assert.equal(end?.type, 'finish');
  assert.equal(end.place, 1);
  assert.equal(end.prize, gridPrize(event, 1, race.route.length - GRID.back));
  assert.ok(end.prize >= 48000, `${end.prize}`);
  assert.equal(races.joined, false);
  assert.deepEqual(end.table.map((r) => [r.place, !!r.me]), [[1, true], [2, false]]);
  assert.match(end.table[1].text, /^\d+ M TO GO$/);
});

test('the result list has the first five and the player, with times behind the first', () => {
  const home = Array.from({ length: 7 }, (_, i) => ({ name: `R${i}`, time: 100 + i }));
  const rows = gridTable(home, 107.25, [{ name: 'LAST', gap: 80 }]);
  assert.deepEqual(rows.map((r) => r.place), [1, 2, 3, 4, 5, 8]);
  assert.equal(rows[0].text, '1:40.0');
  assert.equal(rows[1].text, '+1.0 S');
  assert.ok(rows[5].me && rows[5].name === 'YOU');
  assert.deepEqual(gridTable([], 90, [{ name: 'A', gap: 12 }]).map((r) => r.name), ['YOU', 'A']);
});

test('out of a grid race is out, nobody fires on the boxes, and a passage is no way to win', () => {
  const { races, race } = setUp(GRID_STARTS[1], GRID.events[1]);
  assert.ok(race.cars.every((a) => a.race.peace), 'peace on the grid');
  races.leave(race);
  const [a] = race.cars;
  assert.equal(races.joinable({ x: a.x, y: a.y, z: a.z, yaw: a.yaw, speed: 0 }), null);
  const walk = net.roads.find((r) => r.walkKind && !race.route.legs.some((l) => net.byRoad.get(r.id).some((w) => [...w.ends, ...w.mids].some((k) => k.lane.road === l.lane.road))));
  const q = walk.path.sample(walk.path.length / 2);
  assert.equal(progressOn(net, race.route, { x: q.x, z: q.z, yaw: 0 }), null, walk.id);
});

test('bigger fields pay more and bring more heat, which climbs to the most and no further', () => {
  for (const [i, e] of GRID.events.entries()) {
    const less = GRID.events[i - 1];
    if (less) assert.ok(e.cars === less.cars * 2 && e.prizes[0] > less.prizes[0] && e.heat[0] > less.heat[0] && e.heat[1] > less.heat[1]);
    const [from, most] = e.heat;
    assert.equal(gridHeat(e, 0, 0), from);
    assert.equal(gridHeat(e, 0.9, 0), most);
    assert.ok(gridHeat(e, 0.4, 0) > from && gridHeat(e, 0.4, 0) < most);
    assert.ok(Math.floor(gridHeat(e, 0.5, 10.9)) === most, 'crimes do not take it over the most');
  }
  assert.ok(gridHeat(GRID.events[0], 0.5, 5.4, 5.4) === 5.4, 'who came with more keeps it');
  assert.equal(gridPrize(GRID.events[0], 2, 4000), 0);
});
