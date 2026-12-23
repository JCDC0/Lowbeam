import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEARD, fade, fireHeard, wheelsHeard, wrecksHeard } from '../src/audio/damage-sounds.js';
import { Debris } from '../src/traffic/debris.js';

const ear = { x: 0, z: 0, yaw: 0 };

test('a fire is loud beside it, heard from its side, and silent past its range', () => {
  const own = fireHeard([{ x: 0, z: 1, power: 0.5 }], ear);
  assert.ok(own.gain > 0.3 && own.pan === 0, 'the own engine fire has no side');
  const left = fireHeard([{ x: 20, z: 0, power: 1 }], ear);
  assert.ok(left.gain < fireHeard([{ x: 6, z: 0, power: 1 }], ear).gain && left.pan < -0.9);
  assert.equal(fireHeard([{ x: HEARD.fire + 1, z: 0, power: 1 }], ear).gain, 0);
  assert.deepEqual(fireHeard([], ear), { gain: 0, pan: 0 });
  assert.equal(fade(5, 5, 2), 0);
});

test('a flat slaps once a turn and only a bad wheel is heard', () => {
  const s = (/** @type {string[]} */ tires, speed, contact = true) => ({ tires, speed, contact });
  assert.deepEqual(wheelsHeard(s(['ok', 'ok', 'ok', 'ok'], 40)), { flap: 0, rate: 1, scrape: 0 });
  const slow = wheelsHeard(s(['flat', 'ok', 'ok', 'ok'], 6));
  const fast = wheelsHeard(s(['flat', 'ok', 'ok', 'ok'], 30));
  assert.ok(Math.abs(slow.rate - 6 / (2 * Math.PI * 0.33)) < 1e-9 && fast.rate > slow.rate && fast.flap > slow.flap);
  assert.equal(slow.scrape, 0, 'a slow flat does not grind');
  assert.ok(wheelsHeard(s(['gone', 'ok', 'ok', 'ok'], 15)).scrape > fast.scrape);
  assert.equal(wheelsHeard(s(['gone', 'ok', 'ok', 'ok'], 15, false)).scrape, 0, 'nothing in the air');
});

test('of several sliding wrecks the loudest is heard', () => {
  const far = { x: 60, z: 0, speed: 20 };
  const near = { x: -10, z: 0, speed: 12 };
  const h = wrecksHeard([far, near], ear);
  assert.ok(h.speed === 12 && h.pan > 0.9 && h.gain > 0);
  assert.equal(wrecksHeard([{ x: 5, z: 0, speed: 0 }], ear).gain, 0);
});

test('parts tell when they strike the road, once each', () => {
  const d = new Debris();
  d.wheel({ x: 0, y: 1.5, z: 0 }, { x: 3, y: 2, z: 0 });
  d.part('hood', { x: 2, y: 1.5, z: 0 }, { x: 1, y: 2, z: 0 });
  const heard = [];
  for (let t = 0; t < 3; t += 1 / 60) {
    d.step(1 / 60, () => 0);
    heard.push(...d.takeHits());
  }
  assert.ok(heard.some((h) => h.kind === 'wheel') && heard.some((h) => h.kind === 'hood'));
  assert.ok(heard.length < 14 && heard.every((h) => h.hit > 0.5), `${heard.length} hits`);
  assert.equal(d.takeHits().length, 0);
});
