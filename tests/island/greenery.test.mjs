import test from 'node:test';
import assert from 'node:assert/strict';
import { island, scattered } from '../island.mjs';
import { MAX_STREET, MAX_TUFTS } from '../../src/world/greenery.js';

test('planting grows in town and in the country, within its limits and off every carriageway', () => {
  const ground = island();
  const plants = scattered().greenery;
  const n = {};
  for (const p of plants) n[p.kind] = (n[p.kind] || 0) + 1;
  for (const kind of ['zelkova', 'ginkgo', 'planter', 'hedge', 'pot', 'tuft', 'pampas', 'bamboo']) assert.ok(n[kind] > 0, `no ${kind}`);
  const yards = plants.filter((p) => p.yard && p.kind !== 'tuft').length;
  const street = plants.filter((p) => !p.yard && ['zelkova', 'ginkgo', 'planter', 'hedge'].includes(p.kind)).length;
  assert.ok(street <= MAX_STREET, `${street} along the streets`);
  assert.ok(yards > 1000 && yards < 34000, `${yards} round the houses`);
  assert.ok(n.tuft <= MAX_TUFTS);
  const bad = plants.filter((p) => ground.roads.carriageway(p.x, p.z, 0.1, p.y));
  assert.equal(bad.length, 0, JSON.stringify(bad.slice(0, 5)));
});
