import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { BOXES } from '../src/race/run.js';
import { BoxView } from '../src/race/box-view.js';
import { BOX_LIGHTS } from '../src/race/boxes.js';

/** The loot boxes' models (`tools/blender/loot_cases.py`): most triangles, longest side in meters and the share of the surface that may face along an axis. */
const MOST = { triangles: 2500, side: 1.5, weapon: 2, flat: 0.55 };
const load = (kind) => JSON.parse(readFileSync(new URL(`../assets/models/case_${kind}.json`, import.meta.url), 'utf8'));

test('every kind of box has a model and colors', () => {
  assert.deepEqual(Object.keys(BOX_LIGHTS).sort(), Object.keys(BOXES).sort());
  for (const kind of Object.keys(BOXES)) assert.equal(load(kind).name, `case_${kind}`);
});

for (const kind of Object.keys(BOXES)) {
  test(`${kind}: whole, in budget, about the origin, lit from within and not a cube`, () => {
    const m = load(kind);
    const n = m.position.length / 3;
    assert.equal(n % 3, 0);
    assert.ok(n / 3 >= 1000 && n / 3 <= MOST.triangles, `${n / 3} triangles`);
    assert.equal(m.color.length, n * 3);
    assert.equal(m.spill.length, n);
    assert.ok(m.position.every(Number.isFinite));
    assert.ok([...m.color, ...m.spill].every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
    assert.ok(m.glow.length === 3 && m.glow.every((v) => v >= 0 && v <= 1));

    const [solid, glow] = m.groups;
    assert.equal(m.groups.length, 2, 'two draw calls');
    assert.ok(m.materials[glow.material].emissive && glow.count > 0, 'a part that glows');
    assert.deepEqual([solid.start, glow.start, solid.count + glow.count], [0, solid.count, n]);

    for (let k = 0; k < 3; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = k; i < m.position.length; i += 3) { lo = Math.min(lo, m.position[i]); hi = Math.max(hi, m.position[i]); }
      assert.ok(Math.abs(lo + hi) < 0.03, `axis ${k} runs ${lo} to ${hi}`);
      assert.ok(Math.abs(hi - lo - m.size[k]) < 0.01);
    }
    assert.ok(Math.max(...m.size) <= (kind === 'weapon' ? MOST.weapon : MOST.side) && Math.max(...m.size) >= 1.2, m.size.join(' x '));

    let all = 0, along = 0;
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = [0, 1, 2].map((v) => new THREE.Vector3().fromArray(m.position, (t + v) * 3));
      const w = b.sub(a).cross(c.sub(a));
      const area = w.length();
      assert.ok(area > 0, `triangle ${t / 3} is empty`);
      all += area;
      if (Math.max(Math.abs(w.x), Math.abs(w.y), Math.abs(w.z)) / area > 0.99) along += area;
    }
    assert.ok(along / all < MOST.flat, `${Math.round((100 * along) / all)} % of it faces along an axis`);
  });
}

test('without files the boxes are drawn as drums, with them as the models', async () => {
  globalThis.document ??= /** @type {any} */ ({ createElement: () => ({ getContext: () => ({ createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) });
  const boxes = /** @type {any} */ ({ time: 1, list: Object.keys(BOXES).map((kind) => ({ kind, x: 0, y: 1, z: 0, yaw: 1, tip: 0, age: 1, place: null })) });
  const view = new BoxView(new THREE.Group());
  await view.ready;
  view.update(boxes, { x: 0, y: 0, z: 0, yaw: 0 }, 1 / 60);
  const triangles = () => view.pool.slice(0, boxes.list.length).map(({ body }) => body.geometry.getAttribute('position').count / 3);
  assert.ok(triangles().every((t) => t > 12 && t < 100), 'drums');

  const { fetch } = globalThis;
  globalThis.fetch = /** @type {any} */ (async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(`../${url}`, import.meta.url), 'utf8')) }));
  try {
    await view.load();
  } finally {
    globalThis.fetch = fetch;
  }
  view.update(boxes, { x: 0, y: 0, z: 0, yaw: 0 }, 1 / 60);
  assert.ok(triangles().every((t) => t >= 1000), 'models');
  for (const { body } of view.pool) assert.ok(body.geometry.getAttribute('normal').array.every(Number.isFinite));
  assert.ok(view.pool.every(({ body }) => body.castShadow && body.material.length === 2));
});

test('a box that is taken leaps over the hood and is gone after', () => {
  const view = new BoxView(new THREE.Group());
  const none = /** @type {any} */ ({ time: 1, list: [] });
  const player = { x: 10, y: 0, z: 20, yaw: 0 };
  view.take('locker');
  view.update(none, player, 0.2);
  assert.ok(view.leap.body.visible && view.leap.body.position.y > 1.5 && view.leap.body.position.z > 20, 'up and ahead');
  view.update(none, player, 1);
  assert.ok(!view.leap.body.visible);
});
