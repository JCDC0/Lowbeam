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

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const w = scatterWorld(g, { models });
const homes = w.buildings.filter(isTalaHome);
const roads = g.roads.roads.filter((r) => r.def.tight);
const alleys = roads.filter((r) => r.def.alley);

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
  const solid = new Colliders(w.circles, [...w.boxes, ...homes.flatMap(homeBoxes)]);
  for (const r of roads) {
    for (let s = 14; s < r.path.length - 14; s += 3) {
      const q = r.path.sample(s);
      for (const d of [-r.hw + 1, 0, r.hw - 1]) for (const up of [0.2, 2]) assert.equal(solid.probe(q.x + q.tz * d, q.z - q.tx * d, 0.9, r.heightAt(s) + up), null, `${r.id} at ${s}, ${d} m aside, ${up} m up`);
    }
  }
});

test('jeepneys and tricycles drive there and nowhere else, and no truck comes in', () => {
  const net = new TrafficNet(g.roads);
  const sim = new TrafficSim(net, { seed: 5 });
  const q = g.roads.byId.get('tala-ave').path.sample(300);
  const player = { x: q.x, z: q.z, y: 9, speed: 0 };
  sim.populate(player);
  const seen = new Map();
  for (let t = 0; t < 90; t += 1 / 15) {
    sim.update(1 / 15, player);
    for (const a of sim.agents) {
      if (a.kind.id === 'tricycle' && a.mode === 'drive') assert.ok(a.lane.road.def.traffic, `a tricycle on ${a.lane.road.id}`);
      if (a.lane.road.def.tight) seen.set(a.id, a.kind);
    }
  }
  const kinds = [...seen.values()].map((k) => k.id);
  assert.ok(kinds.filter((k) => k === 'jeepney').length >= 3 && kinds.filter((k) => k === 'tricycle').length >= 5, kinds.join(' '));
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
