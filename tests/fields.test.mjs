import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { LANDMARKS, HAMLETS, cityStyle } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');

const ground = new Ground();
const s = scatterWorld(ground);
const field = (id) => LANDMARKS.find((l) => l.id === id);
const around = (list, at, r) => list.filter((o) => Math.hypot(o.x - at[0], o.z - at[1]) < r);

test('every field landmark is planted, off the roads, with nothing else in it', () => {
  assert.ok(around(s.fields.cells, field('rice-plain').at, 450).length > 1000);
  assert.ok(around(s.fields.cells, field('rice-terraces').at, 170).length > 50);
  assert.ok(around(s.fields.tea, field('tea-terraces').at, 230).length > 500);
  assert.ok(s.fields.fans.length > 5);
  for (const c of s.fields.cells) assert.ok(!ground.roads.carriageway(c.x, c.z, 5, ground.hf.at(c.x, c.z)));
  assert.equal(s.trees.filter((t) => s.fields.covers(t.x, t.z)).length, 0);
});

test('each hamlet has about its count of houses', () => {
  for (const h of HAMLETS) {
    const n = around(s.buildings, h.at, h.r + 20).length;
    assert.ok(Math.abs(n - h.houses) <= h.houses / 3, `${h.id}: ${n} of ${h.houses}`);
  }
});

test('the city hull is built up and the viaduct in it has parking', () => {
  assert.equal(cityStyle(-2500, 2450) === null, false);
  assert.ok(s.buildings.filter((b) => b.kind === 'parking' && b.w === 30).length > 5);
});
