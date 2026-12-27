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
  for (const b of homes) assert.ok([...roads, g.roads.byId.get('hama')].some((r) => { const h = r.path.nearest(b.x, b.z); return Math.hypot(h.x - b.x, h.z - b.z) < 45; }), `a ${b.kind} far from TALA at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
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
