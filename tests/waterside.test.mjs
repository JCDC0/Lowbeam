import '../tools/kuroshio-hook.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { baseHeight } = await import('../src/world/terrain-shape.js');
const { LAKES, RIVERS, ROADS, SHORTCUTS } = await import('../src/world/kuroshio/design.mjs');
const { buildWaters, inPoly } = await import('../src/world/waters.js');
const { Path } = await import('../src/world/spline.js');
const { FOOTBRIDGE, GATE, SHED, TORII, WEIR, deckAt, placeWaterside, spot } = await import('../src/world/kuroshio/waterside.js');

const hf = { at: (x, z) => baseHeight(x, z) };
const waters = buildWaters(hf, { rivers: RIVERS.filter((r) => /inaho|kuro|sugi/.test(r.id)), lakes: LAKES });
const data = placeWaterside({ waters, hf });
const lake = waters.lakes.find((l) => l.id === 'reservoir');
const river = (id) => waters.rivers.find((r) => r.id === id);
const near = (id, x, z) => river(id).points.reduce((a, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(a.x - x, a.z - z) ? p : a));

test('the lake lies in its crater: no land under its level outside of it but the river', () => {
  assert.equal(lake.level, 8);
  const low = [];
  for (let x = -1060; x < -480; x += 5) {
    for (let z = -1600; z < -1080; z += 5) {
      if (inPoly(lake.polygon, x, z) || Math.hypot(x - near('kurogawa', x, z).x, z - near('kurogawa', x, z).z) < 22) continue;
      if (hf.at(x, z) < lake.level - 0.9) low.push(`${x},${z}`);
    }
  }
  assert.ok(low.length === 0, `${low.length} dry places under the water level: ${low.slice(0, 4)}`);
  for (const [x, z] of lake.polygon) assert.ok(hf.at(x, z) > lake.level - 1.4, `the sheet ends in open water at ${x}, ${z}: ${hf.at(x, z).toFixed(1)}`);
});

test('the beach is no steeper than 12 percent and its water can be driven in at the edge', () => {
  const b = lake.beach;
  for (let along = -30; along <= 30; along += 6) {
    const [px, pz] = [b.x + 0.75 * along, b.z - 0.66 * along];
    for (let d = -15; d < 3; d += 3) {
      const at = (k) => hf.at(px - 0.66 * k, pz - 0.75 * k);
      const grade = Math.abs(at(d + 3) - at(d)) / 3;
      assert.ok(grade <= 0.125, `${(grade * 100).toFixed(0)} % at ${px.toFixed(0)}, ${pz.toFixed(0)}, ${d} m`);
    }
  }
});

test('KUROGAWA falls at the weir and never climbs', () => {
  assert.equal(waters.levelAt(...spot(WEIR, 0, -10)), 8);
  assert.ok(waters.levelAt(...spot(WEIR, 0, 8)) <= 7.1);
  for (const r of waters.rivers) for (let i = 1; i < r.points.length; i++) assert.ok(r.points[i].y <= r.points[i - 1].y + 1e-9, `${r.id} climbs at ${i}`);
});

test('a car passes under the footbridge, over its bed nothing stands', () => {
  const bed = hf.at(FOOTBRIDGE.x, FOOTBRIDGE.z);
  assert.ok(deckAt(data.bridge.deck, 0) - bed >= 12, 'less than 12 m under the planks');
  const bank = river('sugi-river').points.filter((p) => Math.hypot(p.x - FOOTBRIDGE.x, p.z - FOOTBRIDGE.z) < 60);
  for (const s of [...data.circles, ...data.boxes]) {
    for (const p of bank) assert.ok(Math.hypot(s.x - p.x, s.z - p.z) > 8, `something stands in the gorge at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}`);
  }
});

test('the gate stands at the fall, 6 m clear of hama and off the beach track nothing is solid', () => {
  assert.equal(waters.levelAt(...spot(GATE, 0, -6)), GATE.above);
  assert.equal(waters.levelAt(...spot(GATE, 0, 5)), GATE.below);
  const clear = (id, list, hw, want) => {
    const def = list.find((r) => r.id === id);
    const path = new Path(def.points, { step: 2 });
    for (const s of [...data.circles, ...data.boxes]) {
      const n = path.nearest(s.x, s.z);
      const [dx, dz] = [n.x - s.x, n.z - s.z];
      const c = Math.cos(s.yaw ?? 0);
      const q = Math.sin(s.yaw ?? 0);
      const out = s.r === undefined ? Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - s.hx), Math.max(0, Math.abs(dx * q + dz * c) - s.hz)) : Math.hypot(dx, dz) - s.r;
      assert.ok(out > hw + want, `${(out - hw).toFixed(1)} m from ${id} at ${s.x.toFixed(0)}, ${s.z.toFixed(0)}`);
    }
  };
  clear('hama', ROADS, 6.4, 6);
  clear('dam', ROADS, 6.4, 6);
  clear('sc-kohama', SHORTCUTS, 3.2, 5);
  clear('sc-kohan', SHORTCUTS, 3.2, 5);
});

test('a car fits through the boathouse, and one lantern burns on the torii', () => {
  const posts = data.circles.filter((c) => Math.hypot(c.x - SHED.x, c.z - SHED.z) < 7);
  assert.equal(posts.length, 6);
  assert.ok(2 * (SHED.half - posts[0].r) > 6);
  assert.equal(data.lights.filter((l) => Math.hypot(l.x - TORII.x, l.z - TORII.z) < 6).length, 1);
  assert.equal(placeWaterside({ waters: { lakes: [] }, hf }), null);
});
