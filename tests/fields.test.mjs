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
    const n = around(s.buildings, h.at, h.r).length;
    assert.ok(Math.abs(n - h.houses) <= h.houses / 3, `${h.id}: ${n} of ${h.houses}`);
  }
});

test('the city hull is built up and the viaduct in it has parking', () => {
  assert.equal(cityStyle(-2500, 2450) === null, false);
  assert.ok(s.buildings.filter((b) => b.kind === 'parking' && b.w === 30).length > 5);
});

test('the open country is wood: tall trees, thick by the roads, off them, and none in a vista', async () => {
  const { TREE, TREE_REACH, TREE_TALL } = await import('../src/world/forest.js');
  const { VISTAS } = await import('../src/world/kuroshio/design.mjs');
  const trees = s.trees.filter((t) => t.kind !== TREE.shrub);
  const tall = trees.filter((t) => t.s * TREE_TALL[t.kind] > 9.5).length;
  assert.ok(tall > trees.length * 0.75, `${tall} of ${trees.length} trees are over 9.5 m`);
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  let over = 0;
  for (const t of s.trees) {
    if (!ground.roads.query(t.x, t.z, hit, 8)) continue;
    assert.ok(hit.edge > 4.4, `a tree ${hit.edge.toFixed(1)} m from ${hit.road.def.id}`);
    if (hit.edge < TREE_REACH[t.kind] * t.s - 1) over++;
  }
  assert.ok(over < 300, `${over} crowns hang over a road`);
  for (const id of ['yama', 'kuro', 'mori', 'kaze']) {
    const p = ground.roads.byId.get(id).path;
    const at = p.sample(p.length * 0.4);
    const n = around(trees, [at.x, at.z], 60).length;
    assert.ok(n > 90, `${n} trees round ${id}`);
  }
  for (const v of VISTAS.filter((v) => v.road === 'c1')) {
    const [vx, vz] = v.at;
    const c1 = ground.roads.byId.get('c1-f');
    const eye = c1.heightAt(c1.path.nearest(vx, vz).s) + 1.3;
    const bad = around(trees, v.at, 400).filter((t) => {
      const [x, z] = [t.x - vx, t.z - vz];
      return x * Math.sin(v.yaw) + z * Math.cos(v.yaw) > Math.cos(v.half) * Math.hypot(x, z) && t.y + t.s * TREE_TALL[t.kind] > eye;
    });
    assert.equal(bad.length, 0, `${bad.length} trees in the view of ${v.id}`);
  }
  for (const y of s.fences.yards) {
    const inside = s.trees.filter((t) => {
      const [dx, dz] = [t.x - y.x, t.z - y.z];
      return Math.hypot((dx * Math.cos(y.yaw) - dz * Math.sin(y.yaw)) / y.a, (dx * Math.sin(y.yaw) + dz * Math.cos(y.yaw)) / y.b) < 1;
    });
    assert.equal(inside.length, 0, 'a tree in a yard');
  }
  assert.ok(s.fences.yards.length > 0);
  const col = new Set(s.circles.map((c) => `${c.x},${c.z}`));
  assert.ok(trees.every((t) => !ground.roads.query(t.x, t.z, hit, 10) || col.has(`${t.x},${t.z}`)), 'a trunk a car can reach is solid');
});
