import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContactSounds } from '../src/audio/contact-sounds.js';
import { WeaponSounds } from '../src/audio/weapon-sounds.js';
import { HEAR_NEAR, HEAR_OUT, HIDDEN, ROOM, SOUND_SPEED, heardAt } from '../src/audio/hearing.js';

const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('gain holds to 8 m, falls as (8 / d)^0.75, and is gone at 700 m without a jump', () => {
  assert.equal(heardAt(0, true, 1).gain, 1);
  assert.equal(heardAt(HEAR_NEAR, true, 1).gain, 1);
  for (const d of [20, 60, 100, 300]) {
    assert.ok(near(heardAt(d, true, 1).gain, (8 / d) ** 0.75), `d=${d}`);
  }
  assert.ok(heardAt(699, true, 1).gain < 0.001);
  assert.equal(heardAt(HEAR_OUT, true, 1).gain, 0);
  assert.equal(heardAt(900, true, 1).gain, 0);
});

test('tone hits every knot and drops monotonically with distance', () => {
  assert.ok(near(heardAt(0, true, 1).tone, 16000, 1));
  assert.ok(near(heardAt(60, true, 1).tone, 6000, 1));
  assert.ok(near(heardAt(200, true, 1).tone, 1600, 1));
  assert.ok(near(heardAt(500, true, 1).tone, 500, 1));
  assert.ok(heardAt(30, true, 1).tone > heardAt(60, true, 1).tone);
  assert.ok(heardAt(120, true, 1).tone > heardAt(200, true, 1).tone);
  assert.ok(heardAt(350, true, 1).tone > heardAt(500, true, 1).tone);
});

test('unseen sounds lose gain, darken and use room 0.5', () => {
  for (const d of [0, 30, 120, 400]) {
    const clear = heardAt(d, true, 1);
    const blocked = heardAt(d, false, 1);
    assert.ok(near(blocked.gain, clear.gain * HIDDEN.gain));
    assert.ok(near(blocked.tone, clear.tone * HIDDEN.tone));
    assert.equal(blocked.room, HIDDEN.room);
    assert.ok(near(blocked.late, clear.late));
  }
});

test('arrival delay and room growth follow the spec', () => {
  assert.ok(near(heardAt(343, true, 1).late, 1));
  assert.ok(near(heardAt(100, true, 1).late, 100 / SOUND_SPEED));
  assert.ok(near(heardAt(0, true, 1).room, ROOM.near));
  assert.ok(near(heardAt(500, true, 1).room, ROOM.far));
  assert.ok(heardAt(200, true, 1).room > ROOM.near && heardAt(200, true, 1).room < ROOM.far);
  assert.ok(heardAt(100, true, 1.5).gain > heardAt(100, true, 1).gain);
  assert.ok(near(heardAt(100, true, 1.5).late, heardAt(100, true, 1).late), 'size does not speed sound up');
});

test('a crash far off does not swallow the player\'s own, and the lock\'s crackle is taken up again after a pause', () => {
  /** @type {any[]} */
  const played = [];
  const own = Object.assign(Object.create(ContactSounds.prototype), { last: { at: -1, speed: 0 }, crashOf: () => null, play: (/** @type {any} */ _b, /** @type {number} */ _t, /** @type {any} */ o) => played.push(o.gain) });
  own.crash(24, 0, 'car', 1, { d: 160, seen: false });
  own.crash(25, 0, 'wall', 1.05);
  assert.equal(played.length, 2);
  own.crash(20, 0, 'car', 1.1, { d: 160 });
  assert.equal(played.length, 2, 'but the player\'s own covers it');

  /** @type {number[]} */
  const starts = [];
  const param = { value: 0, cancelScheduledValues() {}, setTargetAtTime() {} };
  const node = { gain: param, connect: (/** @type {any} */ n) => n };
  const ctx = { createBufferSource: () => ({ playbackRate: { value: 1 }, connect: (/** @type {any} */ n) => n, start: (/** @type {number} */ _t, /** @type {number} */ from) => starts.push(from), stop() {} }) };
  const lock = Object.assign(Object.create(WeaponSounds.prototype), { au: { ctx }, bus: node, g: () => node, get: () => ({ duration: 0.9 }), lockVoice: null });
  lock.setLock(true, 0.9, 10, 0);
  lock.setLock(true, 0.9, 10.45, 0.5);
  assert.deepEqual(starts, [0]);
  lock.setLock(true, 0.9, 13, 0.5);
  assert.deepEqual(starts, [0, 0.45]);
  lock.setLock(false, 0.9, 13.1);
  assert.equal(lock.lockVoice, null);
});
