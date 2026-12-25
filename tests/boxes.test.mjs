import test from 'node:test';
import assert from 'node:assert/strict';
import { BOX, Boxes } from '../src/race/boxes.js';

const PLACES = Array.from({ length: 40 }, (_, i) => ({ x: (i % 8) * 700, y: 2, z: Math.floor(i / 8) * 700 }));
const car = (id, over = {}) => ({ id: 1, kind: { id }, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 30, ...over });
const player = (over = {}) => ({ x: 0, y: 0, z: -20, vx: 0, vz: 0, ...over });
const flat = { groundAt: () => 0 };
const loose = (b) => b.list.filter((x) => !x.place);

test('weapon cases lie about the map, one near the player, and a taken one comes back elsewhere', () => {
  const b = new Boxes(PLACES, 3);
  const me = player({ x: 1500, z: 1500 });
  b.reset(me);
  assert.equal(b.cases, BOX.cases);
  const far = b.list.map((c) => Math.hypot(c.x - me.x, c.z - me.z)).sort((x, y) => x - y);
  assert.ok(far[0] > BOX.near && far[0] < 900 && far[1] > BOX.far, `${far.slice(0, 3)}`);
  assert.ok(b.marks().every((m) => m.kind === 'weapon'));
  const c = b.list[0];
  const got = b.step(1 / 60, player({ x: c.x, y: c.y, z: c.z }), flat);
  assert.deepEqual(got, [], 'not in the first moment');
  assert.equal(b.step(1, player({ x: c.x, y: c.y, z: c.z }), flat)[0], c);
  assert.equal(b.cases, BOX.cases - 1);
  for (let i = 0; i < BOX.again + 1; i++) b.step(1, me, flat);
  assert.equal(b.cases, BOX.cases);
});

test('the first wreck of a run always loses a box, then they come by chance and never two at once', () => {
  const b = new Boxes([], 5);
  assert.ok(b.wrecked(car('police')));
  assert.equal(b.wrecked(car('police-heavy')), null, 'too soon');
  let n = 0;
  for (let i = 0; i < 1000; i++) {
    b.since = Infinity;
    if (b.wrecked(car('police'))) n++;
  }
  assert.ok(n > 150 && n < 250, `${n} of 1000`);
  b.since = Infinity;
  assert.equal(b.wrecked(car('police-heavy')).kind, 'locker');
  b.since = Infinity;
  assert.equal(b.wrecked(car('sedan')), null, 'a civilian has none');
  assert.ok(loose(b).length <= BOX.max);
});

test('a box flies on ahead of the wreck, lies on the road and is gone after a while', () => {
  const b = new Boxes([], 5);
  const box = b.wrecked(car('police'));
  for (let i = 0; i < 60 * 6; i++) b.step(1 / 60, player(), flat);
  assert.ok(box.down && box.z > 25 && box.z < 140 && Math.abs(box.x) < 12 && Math.abs(box.y - 0.55) < 1e-9, JSON.stringify(box));
  for (let i = 0; i < 21; i++) b.step(1, player(), flat);
  assert.equal(b.list.length, 0);
});

test('nobody drives through a box between two frames', () => {
  for (const dt of [1 / 144, 1 / 30, 1 / 8]) {
    const b = new Boxes([], 1);
    b.put('parts', { x: 2, y: 0.5, z: 100 }).age = 1;
    let got = 0;
    for (let z = -50; z < 250; z += 95 * dt) got += b.step(dt, player({ z, vz: 95 }), flat).length;
    assert.equal(got, 1, `${dt}`);
  }
});

test('the road owes a hunted player a box, sooner at more heat, and nobody else', () => {
  const wait = (heat) => {
    const b = new Boxes([], 1);
    for (let t = 0; t < 200; t++) {
      b.step(1, player(), { ...flat, heat, ahead: () => ({ x: 0, y: 0, z: 200 }) });
      if (b.list.length) return t;
    }
    return Infinity;
  };
  assert.equal(wait(0), Infinity);
  assert.ok(wait(5) < wait(3) && wait(3) < wait(1) && wait(1) <= 91, `${wait(1)} ${wait(3)} ${wait(5)}`);
});

test('a run that goes on finds no new case at its door', () => {
  const b = new Boxes(PLACES, 3);
  const me = player({ x: 1500, z: 1500 });
  b.reset(me, false);
  assert.equal(b.cases, BOX.cases);
  assert.ok(b.list.every((c) => Math.hypot(c.x - me.x, c.z - me.z) > BOX.far));
  assert.equal(b.first, false);
  b.toss('parts', car('police'));
  const before = b.list.filter((c) => c.place);
  b.clear();
  assert.deepEqual(b.list, before, 'a new drive leaves the cases where they are');
});
