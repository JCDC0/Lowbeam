import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bountyShare, HUNT, Hunters, huntersFor } from '../src/race/hunters.js';

const here = { x: 0, z: 0 };
const racer = (extra = {}) => ({ id: 1, x: 50, z: 0, mode: 'drive', ...extra });

test('nobody comes for a small price, up to three for a high one, more often the higher it is', () => {
  assert.deepEqual([0, 19999, 20000, 99999, 100000, 250000, 1e6].map(huntersFor), [0, 0, 1, 1, 2, 3, 3]);
  const count = (wanted) => {
    const h = new Hunters();
    let n = 0;
    for (let t = 0; t < 600; t++) if (h.due(1, wanted, false)) n++;
    return n;
  };
  assert.equal(count(10000), 0);
  assert.ok(count(20000) >= 7 && count(100000) > count(20000) && count(300000) > count(100000));
  const busy = new Hunters();
  for (let t = 0; t < 300; t++) assert.equal(busy.due(1, 300000, true), false);
});

test('never more at a time than the price is worth', () => {
  const h = new Hunters();
  h.add(racer());
  for (let t = 0; t < 300; t++) assert.equal(h.due(1, 50000, false), false);
});

test('a hunter the player wrecked pays, one the police took out does not, and one left behind gives up', () => {
  const h = new Hunters();
  const [mine, theirs, far] = [racer({ mode: 'wreck', touchedAt: 98 }), racer({ mode: 'wreck' }), racer({ x: HUNT.far + 50 })];
  for (const a of [mine, theirs, far]) h.add(a);
  const agents = [mine, theirs, far];
  assert.deepEqual(h.step(0.1, here, agents, 100).wrecked, [mine]);
  assert.equal(h.list.length, 1);
  let gone = [];
  for (let t = 0; t < HUNT.lost + 1 && !gone.length; t += 0.5) gone = h.step(0.5, here, agents, 101 + t).gone;
  assert.deepEqual(gone, [far]);
  assert.equal(h.list.length, 0);
});

test('a share is a quarter in whole coins and has a most', () => {
  assert.equal(bountyShare(21500), 5000);
  assert.equal(bountyShare(3000), 0);
  assert.equal(bountyShare(5e6), HUNT.most);
});

test('the value goes to who touched the player last, else to who stands by', () => {
  const h = new Hunters();
  const [near, rammed] = [racer({ x: 20 }), racer({ x: 200, touchedAt: 99 })];
  h.add(near);
  assert.equal(h.claimant(here, 100), near);
  h.add(rammed);
  assert.equal(h.claimant(here, 100), rammed);
  assert.equal(new Hunters().claimant(here, 100), null);
});

test('a hunter lost to an accident as it came is made good at once, one lost later is not', () => {
  const at = { x: 0, z: 0 };
  for (const [age, soon] of /** @type {[number, boolean][]} */ ([[0.5, true], [30, false]])) {
    const h = new Hunters();
    h.timer = 0;
    assert.ok(h.due(0.1, 100000, false));
    const a = { id: 1, x: 10, z: 0, mode: 'drive' };
    h.add(a);
    h.step(age, at, [a], 0);
    a.mode = 'wreck';
    h.step(0.1, at, [a], 100);
    assert.equal(h.list.length, 0);
    assert.equal(h.timer <= 1, soon);
  }
});

test('a hunter that is a wreck itself claims nothing', () => {
  const h = new Hunters();
  const a = { id: 1, x: 2, z: 0, mode: 'drive', touchedAt: 10 };
  h.add(a);
  assert.equal(h.claimant({ x: 0, z: 0 }, 10), a);
  a.mode = 'wreck';
  assert.equal(h.claimant({ x: 0, z: 0 }, 10), null);
});
