import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHOT, TakedownShot, shotPlaces } from '../src/render/takedown.js';

const wreck = { x: 100, y: 5, z: 50, vx: 0, vz: 30, yaw: 0 };

test('the lens stands beside the road the wreck slides along, ahead of it first', () => {
  const [a, b, , , c] = shotPlaces(wreck);
  assert.ok(a.z > wreck.z + 5 && b.z === a.z && Math.abs(a.x + b.x - 200) < 1e-9 && Math.abs(a.x - 100) > 4);
  assert.ok(c.z < wreck.z);
  assert.ok(shotPlaces({ ...wreck, vz: 0 }).every((p) => Number.isFinite(p.x) && Math.hypot(p.x - 100, p.z - 50) > 4));
});

test('a shot is slow, short, comes back smoothly and does not repeat at once', () => {
  const s = new TakedownShot();
  assert.equal(s.step(0.016), 1);
  assert.ok(s.start(wreck, 20, () => 6) && s.cut && s.eye.y === 6);
  let real = 0;
  let world = 0;
  let cut = 0;
  let last = 0;
  while (s.on) {
    const k = s.step(1 / 60);
    if (s.cut) cut += 1 / 60;
    assert.ok(k >= SHOT.slow - 1e-9 && k <= 1);
    real += 1 / 60;
    world += k / 60;
    last = k;
  }
  assert.ok(Math.abs(real - SHOT.cut - SHOT.back) < 0.04 && cut < SHOT.cut + 0.02 && last > 0.9);
  assert.ok(world < 0.9, `${world.toFixed(2)} s of the chase went by unseen or slow`);
  assert.equal(s.start(wreck, 22, () => 6), false, 'too soon');
  assert.ok(s.start(wreck, 20 + SHOT.every, () => 6));
});

test('with a wall everywhere there is no shot, with one free place that is taken; a key ends it, but not the key of the hit', () => {
  const s = new TakedownShot();
  assert.equal(s.start(wreck, 0, () => null), false);
  assert.ok(!s.on);
  let n = 0;
  assert.ok(s.start(wreck, 0, () => (++n === 4 ? 7 : null)));
  assert.equal(s.eye.y, 7);
  s.step(0.1);
  s.skip();
  assert.ok(s.cut);
  s.step(0.3);
  s.skip();
  assert.ok(s.on && !s.cut);
});
