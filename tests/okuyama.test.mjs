import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { FIELDS, LANDMARK_MODELS, LOTS, SNOW, STATIONS } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { bareAt, pisteAt, snowAt } = await import('../src/world/alpine.js');
const { TREE } = await import('../src/world/forest.js');
const { STATE } = await import('../src/world/fields.js');

const models = Object.fromEntries(LANDMARK_MODELS.map(({ model }) => [model, JSON.parse(readFileSync(new URL(`../assets/models/${model}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const s = scatterWorld(g, { models });
const o = s.okuyama;
const byId = (id) => g.roads.byId.get(id);

test('OKUYAMA has three roads of 11 to 15 km, joined to the old ones, and what a chase needs', () => {
  const roads = ['unkai', 'oku', 'shiramine'].map(byId);
  const km = roads.reduce((a, r) => a + r.path.length, 0) / 1000;
  assert.ok(km > 11 && km < 15, `${km.toFixed(1)} km`);
  for (const list of [LOTS.filter((l) => l.kind === 'police'), LOTS.filter((l) => l.kind === 'garage'), LOTS.filter((l) => l.kind === 'hideout'), STATIONS]) {
    assert.ok(list.some((l) => ['unkai', 'oku', 'shiramine'].includes(l.road)));
  }
});

test('the pass has ten hairpins of 22 m or more', () => {
  const p = byId('shiramine').path;
  let pins = 0;
  let turned = 0;
  for (let k = 8; k < p.length - 8; k += 2) {
    const a = { ...p.sample(k - 6) };
    const b = p.sample(k + 6);
    const turn = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
    assert.ok(12 / Math.max(turn, 1e-6) > 22, `radius ${(12 / turn).toFixed(1)} m at ${k}`);
    if (turn > 12 / 40) turned += turn / 6;
    else {
      if (turned > 1.9) pins++;
      turned = 0;
    }
  }
  assert.ok(pins >= 10, `${pins} hairpins`);
});

test('four peaks over 420 m, snow on them and not on the faces, no tree where the wood has ended', () => {
  let tops = 0;
  for (const [x, z, r] of [[-2960, -3090, 160], [-2070, -3180, 160], [-1270, -3060, 160], [-2370, -2205, 140], [-2890, -950, 140]]) {
    let top = 0;
    for (let a = -r; a <= r; a += 8) for (let b = -r; b <= r; b += 8) top = Math.max(top, g.hf.at(x + a, z + b));
    if (top > 420) tops++;
    assert.ok(top < 540, `${top.toFixed(0)} m at ${x}, ${z}`);
  }
  assert.ok(tops >= 4, `${tops} peaks`);
  assert.equal(snowAt(-2000, -3100, SNOW.line + 90, 0.2), 1);
  assert.equal(snowAt(-2000, -3100, SNOW.line + 90, 1.4), 0);
  assert.ok(snowAt(-2130, -2830, 246, 0.4) > 0.9, 'the ski run is white');
  for (const t of s.trees) {
    if (t.kind === TREE.shrub) continue;
    assert.ok(bareAt(t.x, t.z, t.y) < 1 && pisteAt(t.x, t.z) === 0, `a tree at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`);
  }
});

test('the river lies in its bed from the weir to the sea, and both bridges stand clear of it', () => {
  for (const w of o.waters) {
    for (const p of w.points) assert.ok(g.hf.at(p.x, p.z) < p.y - 0.3, `dry at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
  }
  const river = o.waters[0].points;
  assert.ok(river[river.length - 1].y < 0);
  for (const id of ['oku', 'shiramine']) {
    const road = byId(id);
    const over = river.filter((p) => {
      const h = road.path.nearest(p.x, p.z);
      return Math.hypot(h.x - p.x, h.z - p.z) < 4 && road.heightAt(h.s) - p.y > 5;
    });
    assert.ok(over.length, `${id} crosses it`);
  }
  assert.equal(s.trees.filter((t) => o.covers(t.x, t.z)).length, 0);
});

test('ropes hang clear of the ground, boards stand off the road', () => {
  for (const [line, below] of [[o.rope, 5.2], [o.lift, 2.9]]) {
    for (const { a, b } of line.spans) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (let t = 0; t <= 1; t += 0.05) {
        const y = a[1] + (b[1] - a[1]) * t - 4 * line.sag * len * t * (1 - t);
        assert.ok(y - below > g.hf.at(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) - 0.3);
      }
    }
  }
  assert.ok(o.boards.length > 40 && o.poles.length > 100);
  for (const p of [...o.boards, ...o.poles]) assert.ok(!g.roads.carriageway(p.x, p.z, 1.5, p.y));
});

test('the farmland: every field is planted, rice in all four states, canals, greenhouses with a lamp', () => {
  const { fields } = s;
  for (const f of FIELDS) {
    const list = { greenhouses: fields.houses, orchard: fields.orchard, tea: fields.tea }[f.crop] || fields.cells;
    assert.ok(list.some((c) => Math.hypot(c.x - f.at[0], c.z - f.at[1]) < Math.max(...f.size) / 2), f.id);
  }
  for (const state of [STATE.flooded, STATE.young, STATE.ripe, STATE.cut]) assert.ok(fields.cells.filter((c) => c.state === state).length > 400);
  assert.ok(fields.canals.length > 100 && fields.props.racks.length > 10 && fields.props.scarecrows.length > 5 && fields.props.sheds.length > 10);
  for (const h of fields.houses) assert.ok(s.lights.some((l) => Math.hypot(l.x - h.x, l.z - h.z) < 20));
});
