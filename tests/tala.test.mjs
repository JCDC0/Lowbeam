import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, cityStyle } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { homeBoxes, isTalaHome } = await import('../src/world/homes.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { DT, createVehicleState, placeVehicle, stepVehicle } = await import('../src/vehicles/physics.js');
const { plankKnocks, surface } = await import('../src/vehicles/surfaces.js');
const { RACE, StreetRaces, buildAlleyRoute } = await import('../src/race/street-race.js');
const { planRoadblock } = await import('../src/police/roadblock.js');
const { Dispatcher } = await import('../src/police/dispatch.js');
const { makeRng } = await import('../src/core/rng.js');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const w = scatterWorld(g, { models });
const homes = w.buildings.filter(isTalaHome);
const roads = g.roads.roads.filter((r) => r.def.tight);
const alleys = roads.filter((r) => r.def.alley);
const solid = new Colliders(w.circles, [...w.boxes, ...homes.flatMap(homeBoxes)]);
const net = new TrafficNet(g.roads);
/** The traffic with the houses in its way and in its sight, as in the game. */
const simOf = (opts) => {
  const sim = new TrafficSim(net, opts);
  sim.groundAt = (x, z, y) => g.at(x, z, y + 1).h;
  sim.hitWorld = (x, z, r, y) => solid.probe(x, z, r, y);
  sim.clear = (a, b) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2);
    for (let i = 1; i < n; i++) if (solid.solidAt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, a.y + 1)) return false;
    return true;
  };
  return sim;
};

test('TALA has an avenue, over a kilometer of alleys, and both its ends on the coast road', () => {
  const avenue = g.roads.byId.get('tala-ave');
  assert.ok(avenue.path.length > 550);
  assert.ok(alleys.reduce((a, r) => a + r.path.length, 0) > 1200);
  for (const r of roads) for (let s = 6; s < r.path.length - 6; s += 4) assert.ok(Math.abs(r.heightAt(s + 5) - r.heightAt(s - 5)) / 10 < 0.12, `${r.id} at ${s}`);
});

test('its houses stand close together at the edge of the road, and only there', () => {
  assert.ok(homes.length > 450, `${homes.length} houses`);
  for (const kind of ['shanty', 'blockhouse', 'sari', 'stilt']) assert.ok(homes.some((b) => b.kind === kind), `no ${kind}`);
  for (const b of homes) assert.ok([...roads, g.roads.byId.get('hama')].some((r) => { const h = r.path.nearest(b.x, b.z); return Math.hypot(h.x - b.x, h.z - b.z) < 75; }), `a ${b.kind} far from TALA at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
  for (const b of w.buildings) if (cityStyle(b.x, b.z) === 'tala') assert.ok(isTalaHome(b), `a ${b.kind} stands in TALA`);
  const front = alleys.flatMap((r) => homes.map((b) => {
    const h = r.path.nearest(b.x, b.z);
    return Math.hypot(h.x - b.x, h.z - b.z) - b.d / 2 - r.hw;
  }).filter((d) => d < 4)).sort((a, b) => a - b);
  assert.ok(front[0] > 0.5 && front[front.length >> 1] < 3, `${front[0]} and ${front[front.length >> 1]} m from the asphalt`);
});

test('nothing solid is in the way on the avenue or in an alley, at the height of a truck', () => {
  for (const r of roads) {
    for (let s = 14; s < r.path.length - 14; s += 3) {
      const q = r.path.sample(s);
      for (const d of [-r.hw + 1, 0, r.hw - 1]) for (const up of [0.2, 2]) assert.equal(solid.probe(q.x + q.tz * d, q.z - q.tx * d, 0.9, r.heightAt(s) + up), null, `${r.id} at ${s}, ${d} m aside, ${up} m up`);
    }
  }
});

test('jeepneys and tricycles drive there and nowhere else, and no truck comes in', () => {
  const q = g.roads.byId.get('tala-ave').path.sample(300);
  const kinds = [];
  // Over three seeds: one alone sees two to eight jeepneys.
  for (const seed of [5, 6, 7]) {
    const sim = new TrafficSim(net, { seed });
    const player = { x: q.x, z: q.z, y: 9, speed: 0 };
    sim.populate(player);
    const seen = new Map();
    for (let t = 0; t < 90; t += 1 / 15) {
      sim.update(1 / 15, player);
      for (const a of sim.agents) {
        if (a.kind.id === 'tricycle' && a.mode === 'drive') assert.ok(a.lane.road.def.traffic, `a tricycle on ${a.lane.road.id}`);
        if (a.lane.road.def.tight) seen.set(a.id, a.kind.id);
      }
    }
    kinds.push(...seen.values());
  }
  assert.ok(kinds.filter((k) => k === 'jeepney').length >= 9 && kinds.filter((k) => k === 'tricycle').length >= 15, kinds.join(' '));
});

test('a Rhino after somebody in the alleys stays out of them, keeps going round and does not turn on the spot', () => {
  const inside = (a) => alleys.some((r) => { const h = r.path.nearest(a.x, a.z); return Math.hypot(h.x - a.x, h.z - a.z) < r.hw; })
    && !g.roads.roads.some((r) => { if (r.def.alley) return false; const h = r.path.nearest(a.x, a.z); return Math.hypot(h.x - a.x, h.z - a.z) < r.hw + 3.5; });
  for (const [seed, id] of [[1, 'tala-2'], [2, 'tala-3'], [3, 'tala-9'], [4, 'tala-10']]) {
    const sim = simOf({ seed, target: 16, rivals: 0, patrols: 0 });
    sim.heat = 5;
    const player = {};
    const drive = (t) => {
      const lane = net.lane(id, 1, 0);
      const half = lane.length - 40;
      const at = (t * 11) % (2 * half);
      const q = net.sample(at < half ? lane : net.lane(id, -1, 0), 20 + (at % half), {});
      Object.assign(player, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 11, vx: q.tx * 11, vz: q.tz * 11 });
    };
    drive(0);
    sim.populate(player);
    const rhinos = [[1, 60], [-1, 90], [1, 300]].map(([dir, s]) => Object.assign(sim.spawnUnitOn('police-heavy', { lane: net.lane('tala-ave', dir, 0), s, speed: 10 }), { pursuit: 'chase' }));
    const seen = rhinos.map(() => ({ inside: 0, way: 0, still: 0, worst: 0, turned: 0 }));
    for (let t = 0; t < 45; t += 1 / 15) {
      drive(t);
      const was = rhinos.map((a) => ({ x: a.x, z: a.z, yaw: a.yaw }));
      sim.update(1 / 15, player);
      rhinos.forEach((a, i) => {
        if (a.mode !== 'drive' || !sim.agents.includes(a)) return;
        const o = seen[i];
        // It may put its nose into a mouth and back out, no more.
        if (inside(a)) o.inside += 1 / 15;
        const went = Math.hypot(a.x - was[i].x, a.z - was[i].z);
        o.way += went;
        o.still = went < 0.02 ? o.still + 1 / 15 : 0;
        o.worst = Math.max(o.worst, o.still);
        o.turned += Math.abs(Math.atan2(Math.sin(a.yaw - was[i].yaw), Math.cos(a.yaw - was[i].yaw))) / (2 * Math.PI);
      });
    }
    for (const o of seen) assert.ok(o.inside < 2 && o.way > 150 && o.worst < 15 && o.turned < 6, `seed ${seed}: ${JSON.stringify(o)}`);
  }
});

test('a Rhino that came into the mouth of an alley turns back to the avenue, a cruiser drives on', () => {
  const sim = simOf({ seed: 3, target: 0, rivals: 0, patrols: 0 });
  const into = net.lane('tala-9', 1, 0);
  const goes = (kind) => {
    const a = Object.assign(sim.spawnUnitOn(kind, { lane: into, s: 17, speed: 5 }), { pursuit: 'chase', free: true });
    assert.ok(sim.rejoin(a));
    return a.lane.road.id;
  };
  assert.equal(goes('police-heavy'), 'tala-ave');
  assert.equal(goes('police'), 'tala-9');
});

test('a Rhino is never sent into the chase from an alley, a cruiser is', () => {
  const sim = simOf({ seed: 2, target: 0, rivals: 0, patrols: 0 });
  const dispatcher = new Dispatcher({ police: { level: 5 }, stations: null, traffic: sim, clear: () => false, rand: makeRng(6).next });
  const came = { police: 0, 'police-heavy': 0 };
  for (const id of ['tala-9', 'tala-11']) {
    const q = net.sample(net.lane(id, 1, 0), 150, {});
    const player = { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 12 };
    for (const kind of Object.keys(came)) {
      for (let k = 0; k < 150; k++) {
        const spot = dispatcher.pickNearSpot(player, dispatcher.sightOpts(), ['behind', 'side', 'oncoming'][k % 3], kind);
        const unit = sim.spawnUnit(player, kind, 60, 300);
        if (spot?.lane.road.def.alley) came[kind]++;
        if (unit?.lane.road.def.alley) came[kind]++;
        sim.agents.length = 0;
      }
    }
  }
  assert.equal(came['police-heavy'], 0);
  assert.ok(came.police > 20, `only ${came.police} cruisers`);
});

test('nobody lays a roadblock across an alley, a plank way or a chute, where nobody gets by', () => {
  const plan = (id) => planRoadblock({ lane: net.lane(id, 1, 0), s: -240, sample: (l, s, o) => net.sample(l, s, o) }, 5, () => 0.3);
  assert.ok(plan('tala-ave'));
  for (const id of ['tala-9', 'tala-planks', 'sc-yuki1', 'sc-shiomi']) assert.ok(!plan(id), id);
});

test('a race goes round the alleys while the player is near, and most of its cars come home whole', () => {
  let cars = 0;
  let home = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const sim = simOf({ seed, target: 38, rivals: 0, patrols: 0 });
    const p = g.roads.byId.get(['tala-ave', 'tala-9', 'tala-10'][seed % 3]).path.sample(120);
    const player = { x: p.x + p.tz * 20, y: 9, z: p.z - p.tx * 20, speed: 0 };
    sim.populate(player);
    const races = new StreetRaces(net, makeRng(seed * 31).next);
    const scene = { player, seen: () => false };
    let race = null;
    let still = 0;
    for (let t = 0; t < 280 && (!race || races.list.includes(race)); t += 1 / 15) {
      sim.update(1 / 15, player);
      races.timer = Infinity;
      race = races.step(1 / 15, sim, scene) ?? race;
      for (const a of race?.cars ?? []) if (a.race && !a.race.done) still = Math.max(still, a.still ?? 0);
    }
    assert.ok(race, `seed ${seed}: no race`);
    assert.ok(race.route.length >= RACE.alley.length[0] && race.route.length <= RACE.alley.length[1] && race.route.legs.every((l) => l.lane.road.def.tight), `seed ${seed}: ${race.route.length} m`);
    assert.ok(race.cars.every((a) => a.kind.mass < RACE.alley.mass && a.mode !== 'wreck'), `seed ${seed}: a heavy car or a wreck`);
    assert.ok(still < 15, `seed ${seed}: one stood for ${still.toFixed(0)} s`);
    cars += race.count;
    home += race.finishOrder.length;
  }
  assert.ok(home >= cars * 0.75, `${home} of ${cars} came home`);
});

/** Guards that the line on the map never forks: a road of the route that led two ways threw two players in three out of the race. */
test('a race of the alleys goes on the same way every time it comes by', () => {
  const rng = makeRng(5);
  let routes = 0;
  for (let i = 0; i < 1500; i++) {
    const route = buildAlleyRoute(net, net.lane(['tala-1', 'tala-2', 'tala-6', 'tala-11'][i % 4], i % 8 < 4 ? 1 : -1, 0), rng.range(10, 100), rng.next, 1);
    if (!route) continue;
    routes++;
    for (const [k, a] of route.legs.entries()) {
      for (const b of route.legs.slice(k + 1)) assert.ok(a.lane !== b.lane || a.link === b.link || b.toS <= a.fromS || a.toS <= b.fromS || (!b.link && b.toS <= a.toS), `${a.lane.road.id} leads two ways`);
    }
  }
  assert.ok(routes > 30, `${routes} routes`);
});

/** Guards that a player who stops in the alley does not hold up the race for minutes. */
test('a race of the alleys that somebody blocks is called off', () => {
  const sim = simOf({ seed: 4, target: 20, rivals: 0, patrols: 0 });
  const player = { x: -2060, y: 9, z: 2620, speed: 0, yaw: 0 };
  const races = new StreetRaces(net, makeRng(124).next);
  const scene = { player, seen: () => false };
  let race = null;
  for (let t = 0; t < 60 && !race; t += 1 / 15) {
    sim.update(1 / 15, player);
    races.timer = Infinity;
    race = races.step(1 / 15, sim, scene);
  }
  assert.ok(race, 'no race');
  const leg = race.route.legs[2];
  const q = net.sample(leg.lane, (leg.fromS + leg.toS) / 2, {});
  Object.assign(player, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz) + 1.5 });
  let t = 0;
  for (; t < 200 && races.list.includes(race); t += 1 / 15) {
    sim.update(1 / 15, player);
    races.step(1 / 15, sim, scene);
  }
  assert.ok(t < 120, `it lasted ${t.toFixed(0)} s`);
});

test('no race of the alleys starts away from them, and one near takes the place of the farthest when there are enough', () => {
  const sim = simOf({ seed: 1, target: 0, rivals: 0, patrols: 0 });
  const far = { player: { x: 1500, y: 9, z: -1200, speed: 0 }, seen: () => false };
  const races = new StreetRaces(net, makeRng(4).next);
  for (let k = 0; k < 200; k++) assert.equal(races.stepAlley(1, sim, far, RACE.most), null);
  races.list = [500, 900, 1200, 1500].map((away) => ({ route: {}, cars: [], player: null, away }));
  const near = { ...far, player: { x: -2060, y: 9, z: 2620, speed: 0 } };
  let race = null;
  for (let k = 0; k < 200 && !race; k++) race = races.stepAlley(1, sim, near, RACE.most);
  assert.ok(race);
  assert.equal(races.list.length, RACE.most);
  assert.ok(!races.list.some((r) => r.away === 1500));
});

test('a player in a race of the alleys has to drive all of it, and is paid its own prize', () => {
  const rng = makeRng(8);
  let route = null;
  while (!route) route = buildAlleyRoute(net, net.lane('tala-11', 1, 0), rng.range(20, 100), rng.next, 1);
  const races = new StreetRaces(net, rng.next);
  const lane = route.startLane;
  const car = { x: 0, z: 0, fade: 1, mode: 'drive', lane, s: route.startS, race: { route, at: 0, done: false } };
  const race = { id: 1, route, cars: [car], count: 1, time: 0, finishOrder: [], placeTimer: 1e9, player: null, waiting: 0, away: 0 };
  races.list = [race];
  const player = { speed: 15 };
  const put = (l, s) => { const q = net.sample(l, s, {}); Object.assign(player, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz) }); };
  put(lane, route.startS + 5);
  Object.assign(car, { x: player.x, z: player.z });
  assert.ok(races.join(player), 'could not join at the start');
  assert.ok(race.player.left > route.length - 10, `${race.player.left} m to go at the start`);
  for (const leg of route.legs) {
    for (let s = leg.fromS; s < leg.toS; s += 4) {
      put(leg.lane, s);
      races.stepPlayer(0.25, race, player);
    }
  }
  put(route.legs.at(-1).lane, route.legs.at(-1).toS);
  races.stepPlayer(0.25, race, player);
  const [news] = races.takeNews();
  assert.deepEqual([news.type, news.place], ['finish', 1]);
  assert.equal(news.prize, Math.round((RACE.alley.prizes[0] * route.length) / 1000 / 500) * 500);
});

test('one street lamp in four works in TALA, and a dark one gives no light', () => {
  const own = w.lamps.filter((l) => roads.some((r) => { const h = r.path.nearest(l.x, l.z); return Math.abs(Math.hypot(h.x - l.x, h.z - l.z) - r.hw - 0.4) < 0.05; }) && cityStyle(l.x, l.z) === 'tala');
  const lit = own.filter((l) => !l.dark);
  assert.ok(own.length > 50 && Math.abs(lit.length / own.length - 0.25) < 0.05, `${lit.length} of ${own.length}`);
  const lights = own.map((l) => w.lights.some((q) => q.spot && q.x === l.hx && q.z === l.hz));
  own.forEach((l, i) => assert.equal(lights[i], !l.dark, `the lamp at ${l.x.toFixed(0)}, ${l.z.toFixed(0)}`));
  assert.ok(w.lamps.every((l) => !l.dark || own.includes(l)), 'a dark lamp outside TALA');
});

test('it has a church, a court, flags and washing, and things that fly at the edge of the road', () => {
  const at = (l) => cityStyle(l.x, l.z) === 'tala';
  const life = w.harbors.streetLife.filter(at).map((l) => l.kind);
  for (const [kind, least] of [['church', 1], ['court', 1], ['banderitas', 15], ['laundry', 15]]) assert.ok(life.filter((k) => k === kind).length >= least, `${kind}: ${life.filter((k) => k === kind).length}`);
  assert.ok(w.clutter.filter(at).length > 120);
});

const planks = g.roads.roads.filter((r) => r.surface === 'wood');

/** Guards the way onto the planks (no step), their place over the water, and that they stay free of walls, houses, boats and lights. */
test('plank ways lead from the port road over the sea to the coast road, a ring in the middle, with no step and nothing in the way', () => {
  const [way, ring] = [g.roads.byId.get('tala-planks'), g.roads.byId.get('tala-planks-ring')];
  const solid = new Colliders(w.circles, w.boxes);
  let wet = 0;
  for (const r of planks) {
    let last = g.at(r.path.x[0], r.path.z[0], 6).h;
    for (let s = 0; s <= r.path.length; s += 0.25) {
      const q = r.path.sample(s);
      const { h, surface: under } = g.at(q.x, q.z, 6);
      assert.ok(Math.abs(h - last) < 0.05, `a step of ${Math.abs(h - last).toFixed(2)} m at ${s} on ${r.id}`);
      last = h;
      if (g.hf.at(q.x, q.z) > 0) continue;
      wet += 0.25;
      assert.ok(under === 'wood' && Math.abs(h - 1.9) < 0.01);
      for (const d of [-1.8, 0, 1.8]) for (const up of [0.2, 1.6]) assert.equal(solid.probe(q.x + q.tz * d, q.z - q.tx * d, 0.95, h + up), null, `${r.id} at ${s}, ${d} m aside`);
    }
  }
  assert.ok(wet > 240 && wet < 340, `${wet} m over water`);
  for (const [road, s] of [['port-tala', 0], ['hama', way.path.length]]) {
    const q = way.path.sample(s);
    const h = g.roads.byId.get(road).path.nearest(q.x, q.z);
    assert.ok(Math.hypot(h.x - q.x, h.z - q.z) < g.roads.byId.get(road).hw && Math.abs(g.roads.byId.get(road).heightAt(h.s) - way.heightAt(s)) < 0.05, `not flush with ${road}`);
  }
  for (const s of [0, ring.path.length]) {
    const q = ring.path.sample(s);
    const h = way.path.nearest(q.x, q.z);
    assert.ok(Math.hypot(h.x - q.x, h.z - q.z) < way.hw, 'the ring is open');
  }
  const net = new TrafficNet(g.roads);
  for (const l of net.lanes) if (l.road.surface === 'wood') assert.ok(!l.stops.some((st) => st.node), `a traffic light on ${l.id}`);
});

/** Guards that houses stand over the water, at the height of the planks and never on the way. */
test('houses on piles stand along the planks, their floors level with them', () => {
  const afloat = homes.filter((b) => b.kind === 'stilt' && g.hf.at(b.x, b.z) < 0);
  assert.ok(afloat.length >= 25, `${afloat.length} houses over water`);
  for (const b of afloat) {
    assert.ok(b.y - b.plinth < g.hf.at(b.x, b.z), 'its piles end above the bed');
    for (const box of homeBoxes(b)) if (box.y0 < 3) assert.ok(Math.abs(box.y0 - 1.9) < 0.4, `a floor at ${box.y0.toFixed(2)}`);
  }
});

/** Guards that a car can drive the whole way over the planks, and that it falls into the sea off their side. */
test('a car drives over the planks from one road to the other, and off their edge into the sea', () => {
  const spec = CARS[0];
  const p = g.roads.byId.get('tala-planks').path;
  const s = createVehicleState(spec);
  placeVehicle(s, spec, p.x[2], p.z[2], Math.atan2(p.tx[2], p.tz[2]), g.fn);
  let at = 4;
  let worst = 0;
  for (let t = 0; t < 90 && at < p.length - 8; t += DT) {
    const h = p.nearest(s.x, s.z);
    at = h.s;
    worst = Math.max(worst, Math.hypot(h.x - s.x, h.z - s.z));
    const to = p.sample(Math.min(p.length, at + 5 + s.speed * 0.4));
    const err = Math.atan2(to.x - s.x, to.z - s.z) - s.yaw;
    stepVehicle(s, spec, { throttle: s.speed < 8 ? 0.4 : 0, brake: s.speed > 9 ? 0.4 : 0, steer: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(err), Math.cos(err)) * 3)), handbrake: 0 }, g.fn, DT);
  }
  assert.ok(at > p.length - 8 && worst < 1.6, `at ${at.toFixed(0)} of ${p.length.toFixed(0)} m, ${worst.toFixed(1)} m aside`);
  const q = { ...p.sample(p.length * 0.45) };
  placeVehicle(s, spec, q.x, q.z, Math.atan2(q.tz, -q.tx), g.fn, 2.4);
  assert.ok(Math.abs(s.y - 1.9) < 0.6, `starts at ${s.y}`);
  [s.vx, s.vz] = [q.tz * 8, -q.tx * 8];
  for (let t = 0; t < 4; t += DT) stepVehicle(s, spec, { throttle: 0.3, brake: 0, steer: 0, handbrake: 0 }, g.fn, DT);
  assert.ok(s.surfFront === 'water' && s.y < -0.5, `${s.surfFront} at ${s.y.toFixed(1)}`);
});

/** Guards the grip of planks and the beat of their rattle. */
test('planks hold a little less than concrete and much less when wet, and knock every 1.6 m', () => {
  assert.ok(surface('wood').mu < surface('concrete').mu && surface('wood').mu > surface('gravel').mu);
  assert.ok(surface('wood', 1).mu / surface('wood').mu < surface('concrete', 1).mu / surface('concrete').mu);
  assert.equal(plankKnocks(0, 16), 10);
  assert.equal(plankKnocks(3.3, 4.7), 0);
});
