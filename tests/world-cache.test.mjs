/** The saved map (`src/world/world-cache.js`): what comes back from the browser's storage is the map that went in. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../tools/kuroshio-hook.mjs';

const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { hashOf, packMap, unpackMap } = await import('../src/world/world-cache.js');

test('a saved map comes back whole: heights, roads, lanes, trees, and what its parts share', () => {
  const ground = new Ground();
  const scatter = scatterWorld(ground);
  const back = unpackMap(structuredClone(packMap(ground, scatter)));
  for (let i = 0; i < 4000; i++) {
    const x = ((i * 7919) % 7600) - 3800;
    const z = ((i * 104729) % 7600) - 3800;
    const { h, surface } = ground.at(x, z);
    const b = back.ground.at(x, z);
    assert.ok(b.h === h && b.surface === surface, `${x}, ${z}`);
  }
  const road = back.ground.roads.byId.get('tani');
  assert.equal(road, back.ground.roads.roads[road.index]);
  assert.equal(road.heightAt(900), ground.roads.byId.get('tani').heightAt(900));
  assert.equal(new TrafficNet(back.ground.roads).lanes.length, new TrafficNet(ground.roads).lanes.length);
  assert.equal(back.scatter.trees.length, scatter.trees.length);
  const [a, b] = [scatter.trees[5000], back.scatter.trees[5000]];
  for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 1e-3, k);
  assert.equal(back.scatter.boxes.length, scatter.boxes.length);
  const lit = back.scatter.breakers.find((q) => q.light);
  assert.ok(back.scatter.lights.includes(lit.light), 'a light in two lists is still one light');
  assert.deepEqual(Object.keys(back.scatter), Object.keys(scatter));
  assert.equal(scatter.fences.steps.length > 0, true, 'packing leaves the map alone');
});

test('the key changes with the code', () => {
  assert.equal(hashOf('a map'), hashOf('a map'));
  assert.notEqual(hashOf('a map'), hashOf('a mao'));
});
