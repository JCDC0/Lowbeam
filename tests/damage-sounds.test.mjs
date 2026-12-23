import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEARD, fade, fireHeard, wheelsHeard, wrecksHeard } from '../src/audio/damage-sounds.js';
import { crunch, explosion, leak, pop } from '../src/audio/damage-samples.js';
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

const SR = 44100;
const rms = (/** @type {Float32Array} */ a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const cut = (/** @type {Float32Array} */ a, from, to) => a.subarray(Math.round(from * SR), Math.round(to * SR));

/** Mean frequency, by how fast the wave moves. */
function tone(a) {
  let d = 0;
  let e = 0;
  for (let i = 1; i < a.length; i++) {
    d += (a[i] - a[i - 1]) ** 2;
    e += a[i] ** 2;
  }
  return (Math.sqrt(d / e) * SR) / (2 * Math.PI);
}

/** How far the strongest line between `lo` and an octave above stands over the middle one, dB: high for a drum or a can. */
function ring(a, lo) {
  const m = Array.from({ length: 60 }, (_, k) => {
    const c = 2 * Math.cos((2 * Math.PI * lo * 2 ** (k / 60)) / SR);
    let s1 = 0;
    let s2 = 0;
    for (const x of a) [s1, s2] = [x + c * s1 - s2, s1];
    return Math.sqrt(Math.max(1e-12, s1 * s1 + s2 * s2 - c * s1 * s2));
  }).sort((x, y) => x - y);
  return 20 * Math.log10(m[59] / m[30]);
}

test('an explosion roars, darkens and lasts, and rings at no pitch', () => {
  for (const seed of [11, 48, 85]) {
    const a = explosion(SR, seed);
    assert.ok(a.every((x) => Math.abs(x) <= 1));
    assert.ok(tone(cut(a, 0, 0.05)) > 2500 && tone(cut(a, 0.8, 1.2)) < 600);
    assert.ok(rms(cut(a, 0.8, 1.2)) > rms(cut(a, 0, 0.3)) * 0.3, 'still loud after a second');
    for (const lo of [40, 80, 160, 320, 640, 1280]) assert.ok(ring(cut(a, 0.2, 0.7), lo) < 17, `rings over ${lo} Hz`);
  }
});

test('a tire pops at once and its air whistles for a while', () => {
  const p = pop(SR, 11);
  assert.ok(rms(cut(p, 0, 0.03)) > rms(cut(p, 0.06, 0.2)) * 8 && tone(p) > 2000);
  const l = leak(SR, 11);
  assert.ok(rms(cut(l, 1, 1.4)) > rms(cut(l, 0.1, 0.5)) * 0.2);
  assert.ok(ring(cut(l, 0.3, 0.6), 2200) > 18, 'a whistle is one pitch');
});

test('a panel crunches without the ring of a can', () => {
  for (const seed of [11, 48, 85, 122]) {
    const a = crunch(SR, seed);
    assert.ok(rms(cut(a, 0, 0.1)) > 0.2);
    for (const lo of [320, 640, 1280, 2560]) assert.ok(ring(cut(a, 0.12, 0.5), lo) < 18, `${seed} rings over ${lo} Hz`);
  }
});
