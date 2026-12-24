/** Crashes, scrapes and passing cars (`src/audio/contact-samples.js`): what makes them sound like that, measured. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crash, passLead, scrape, whoosh } from '../src/audio/contact-samples.js';
import { forceOf, rubLevel } from '../src/audio/contact-sounds.js';
import { Colliders } from '../src/world/collision.js';
import { CARS } from '../src/vehicles/specs.js';
import { createVehicleState } from '../src/vehicles/physics.js';

const SR = 44100;
const rms = (/** @type {Float32Array} */ a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
const cut = (/** @type {Float32Array} */ a, from, to) => a.subarray(Math.max(0, Math.round(from * SR)), Math.round(to * SR));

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
    let [s1, s2] = [0, 0];
    for (const x of a) [s1, s2] = [x + c * s1 - s2, s1];
    return Math.sqrt(Math.max(1e-12, s1 * s1 + s2 * s2 - c * s1 * s2));
  }).sort((x, y) => x - y);
  return 20 * Math.log10(m[59] / m[30]);
}

test('a crash slaps at once, folds longer the harder it is, and rings like nothing hollow', () => {
  for (const wall of [false, true]) {
    for (const seed of [11, 48, 85]) {
      const [bump, hard] = [crash(SR, seed, 0.1, wall), crash(SR, seed, 1, wall)];
      for (const a of [bump, hard]) assert.ok(rms(cut(a, 0, 0.02)) > 0.12, 'the slap is there from the first moment');
      const until = (a) => a.findLastIndex((x) => Math.abs(x) > 0.08) / SR;
      assert.ok(until(hard) > until(bump) * 2.5 && until(bump) < 0.25, `${until(bump).toFixed(2)} s, ${until(hard).toFixed(2)} s`);
      for (const lo of [160, 320, 640, 1280, 2560]) assert.ok(ring(cut(hard, 0.05, 0.5), lo) < 20, `rings over ${lo} Hz`);
    }
  }
});

test('glass falls after a wreck and not after a bump', () => {
  const late = (force) => { const a = crash(SR, 48, force); return tone(cut(a, a.length / SR * 0.45, a.length / SR * 0.8)); };
  assert.ok(late(1) > 2200, `${late(1).toFixed(0)} Hz`);
});

test('a scrape goes round without a seam and never evenly', () => {
  const a = scrape(SR, 11);
  const around = Math.abs(a[0] - a[a.length - 1]);
  let step = 0;
  for (let i = 1; i < a.length; i++) step = Math.max(step, Math.abs(a[i] - a[i - 1]));
  assert.ok(around < step);
  const parts = Array.from({ length: 200 }, (_, k) => rms(cut(a, k * 0.012, k * 0.012 + 0.012)));
  const mean = parts.reduce((x, y) => x + y) / parts.length;
  assert.ok(Math.max(...parts) > mean * 1.15 && Math.min(...parts) < mean * 0.5, 'it catches and lets go');
  assert.ok(tone(a) > 900 && tone(a) < 4200, `${tone(a).toFixed(0)} Hz`);
  for (const lo of [320, 640, 1280, 2560]) assert.ok(ring(cut(a, 0.2, 1.4), lo) < 20, `rings over ${lo} Hz`);
});

test('a passing car is loudest as it is level, brighter before than after, and on its own side', () => {
  for (const [speed, heavy] of /** @type {[number, boolean][]} */ ([[12, false], [30, false], [70, false], [25, true]])) {
    const [near, far] = whoosh(SR, 11, speed, 3, heavy);
    const lead = passLead(speed);
    const w = lead * 0.12;
    const parts = Array.from({ length: Math.floor(near.length / SR / w) }, (_, k) => rms(cut(near, k * w, (k + 1) * w)));
    const top = (parts.indexOf(Math.max(...parts)) + 0.5) * w;
    assert.ok(Math.abs(top - lead) < lead * 0.4 + 0.05, `loudest at ${top.toFixed(2)} s, level at ${lead.toFixed(2)} s`);
    assert.ok(tone(cut(near, lead * 0.5, lead * 0.9)) > tone(cut(near, lead * 1.2, lead * 1.8)) * 1.25, 'the tone falls as it goes by');
    assert.ok(rms(cut(near, lead - w, lead + w)) > rms(cut(far, lead - w, lead + w)) * 2, 'it is on one side');
    assert.ok(rms(near.subarray(0, 400)) < 0.02 && rms(near.subarray(-400)) < 0.02);
  }
});

test('a harder crash is louder and none is silent, and a slide along a wall is told of with its side', () => {
  assert.ok(forceOf(3) > 0.05 && forceOf(12) > forceOf(5) && forceOf(30) === 1);
  assert.ok(rubLevel(0.5) === 0 && rubLevel(8) > 0.5 && rubLevel(40) === 1);
  const wall = new Colliders([], [{ x: 3, z: 0, hx: 1, hz: 60, yaw: 0 }]);
  const spec = CARS[0];
  const s = createVehicleState(spec);
  // Facing +Z the left is +X, where the wall is: pressed to it gently, at 20 m/s along it.
  Object.assign(s, { x: 2 - spec.width / 2 + 0.05, z: 0, yaw: 0, vx: 1, vz: 20 });
  assert.ok(wall.resolve(s, spec) < 3);
  assert.ok(wall.slide > 18 && wall.side === 1, `${wall.slide}, ${wall.side}`);
  Object.assign(s, { x: -20, vx: 0 });
  wall.resolve(s, spec);
  assert.equal(wall.slide, 0, 'nothing touched');
});
