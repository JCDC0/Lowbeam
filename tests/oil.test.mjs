import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OIL, OilSlicks } from '../src/world/oil.js';

test('OIL constants match specification', () => {
  assert.deepEqual(OIL, { max: 340, life: 55, dry: 12, merge: 0.6 });
});

test('drop clamps radius and merges within merge fraction of radius', () => {
  const oil = new OilSlicks();
  const small = oil.drop(0, 0, 0, 0.05);
  assert.equal(small.r, 0.3);
  const big = oil.drop(20, 0, 0, 5.0);
  assert.equal(big.r, 3.2);

  const base = oil.drop(50, 0, 50, 1.0, 0.6);
  const v0 = oil.version;
  const merged = oil.drop(50.5, 0, 50, 1.0, 0.6);
  assert.equal(merged, base);
  assert.equal(oil.list.length, 3);
  assert.ok(base.r > 1.0 && base.r <= 2.6);
  assert.ok(oil.version > v0);

  const separate = oil.drop(52.5, 0, 50, 1.0, 1.0);
  assert.notEqual(separate, base);
  assert.equal(oil.list.length, 4);
});

test('at checks radial falloff, height tolerance (1.5 m), and 6 m grid boundaries', () => {
  const oil = new OilSlicks();
  // Place right across a 6 m grid boundary and negative coords.
  oil.drop(-6.0, 10.0, 6.0, 2.0, 1.0);
  assert.equal(oil.at(-6.0, 6.0, 10.0), 1);
  assert.ok(oil.at(-4.5, 6.0, 10.0) > 0 && oil.at(-4.5, 6.0, 10.0) < 1);
  assert.ok(oil.at(-7.5, 6.0, 10.0) > 0 && oil.at(-7.5, 6.0, 10.0) < 1);
  assert.equal(oil.at(-3.9, 6.0, 10.0), 0);
  assert.ok(oil.at(-6.0, 6.0, 11.4) > 0);
  assert.equal(oil.at(-6.0, 6.0, 11.6), 0);
  assert.equal(oil.at(-6.0, 6.0, 8.4), 0);
});

test('slicks stay full until life - dry, thin during last 12 s, and vanish at life', () => {
  const oil = new OilSlicks();
  oil.drop(0, 0, 0, 1.5, 1.0);
  oil.step(43);
  assert.equal(oil.list.length, 1);
  assert.equal(oil.at(0, 0, 0), 1);

  oil.step(6);
  assert.ok(Math.abs(oil.at(0, 0, 0) - 0.5) < 1e-6, `got ${oil.at(0, 0, 0)}`);

  oil.step(5.5);
  assert.ok(oil.at(0, 0, 0) > 0 && oil.at(0, 0, 0) < 0.1);

  oil.step(0.6);
  assert.equal(oil.list.length, 0);
  assert.equal(oil.at(0, 0, 0), 0);
});

test('pool enforces OIL.max by evicting the oldest slick', () => {
  const oil = new OilSlicks();
  for (let i = 0; i < OIL.max + 40; i++) {
    oil.drop(i * 10, 0, 0, 1.0, 1.0);
    oil.step(0.01);
  }
  assert.equal(oil.list.length, OIL.max);
  assert.equal(oil.at(0, 0, 0), 0);
  assert.equal(oil.at(390, 0, 0), 0);
  assert.ok(oil.at(400, 0, 0) > 0);
  assert.ok(oil.at((OIL.max + 39) * 10, 0, 0) > 0);

  oil.clear();
  assert.equal(oil.list.length, 0);
  assert.equal(oil.at((OIL.max + 39) * 10, 0, 0), 0);
});

test('oil step timing diagnostic with full pool', (t) => {
  const oil = new OilSlicks();
  for (let i = 0; i < OIL.max; i++) oil.drop(i * 10, 0, 0, 1.2, 1.0);
  const t0 = performance.now();
  const iters = 500;
  for (let i = 0; i < iters; i++) oil.step(1 / 60);
  const ms = (performance.now() - t0) / iters;
  t.diagnostic(`OilSlicks.step (220 slicks): ${ms.toFixed(4)} ms`);
  assert.ok(ms < 1);
});

test('the oil of a weapon holds on to the tires for longer than what drips from an exhaust', () => {
  const oil = new OilSlicks();
  oil.drop(0, 0, 0, 2, 1, 6);
  oil.drop(40, 0, 0, 0.5, 0.62, 1);
  oil.at(0, 0, 0);
  assert.equal(oil.held, 6);
  oil.at(40, 0, 0);
  assert.equal(oil.held, 1);
  oil.at(80, 0, 0);
  assert.equal(oil.held, 0);
  oil.drop(0.2, 0, 0, 0.5, 0.62, 1);
  oil.at(0, 0, 0);
  assert.equal(oil.held, 6, 'a drip on it does not thin it');
});
