/** The sound of the turbo weapon (`src/audio/turbo-samples.js`): what makes the three acts what they are, measured. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audio } from '../src/audio/audio.js';
import { blank, BREATH, burst, room, spool, windDown, windUp } from '../src/audio/turbo-samples.js';
import { COUGHS } from '../src/weapons/arsenal.js';

const SR = 44100;

/** @param {number} seconds @param {(out: Float32Array[]) => Generator<number>} make */
function whole(seconds, make) {
  const out = blank(SR, seconds);
  let done = 0;
  for (const n of make(out)) done = n;
  assert.equal(done, out[0].length, 'made to the last sample');
  return out;
}

const charge = (/** @type {number} */ seconds, sick = 0, seed = 11) => whole(seconds, (o) => windUp(o, SR, seed, sick));
const fire = (/** @type {number} */ seconds, short = false, seed = 11) => whole(seconds, (o) => burst(o, SR, seed, seconds, short));
const down = (seed = 11) => whole(2, (o) => windDown(o, SR, seed));

const cut = (/** @type {Float32Array} */ a, /** @type {number} */ from, /** @type {number} */ to) => a.subarray(Math.round(from * SR), Math.round(to * SR));
const rms = (/** @type {Float32Array} */ a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
const db = (/** @type {Float32Array} */ a) => 20 * Math.log10(rms(a) + 1e-9);

/** Loudness at a frequency and a little round it. @param {Float32Array} a @param {number} f */
function at(a, f) {
  let sum = 0;
  for (const k of [0.97, 1, 1.03]) {
    const c = 2 * Math.cos((2 * Math.PI * f * k) / SR);
    let [s1, s2] = [0, 0];
    for (const x of a) [s1, s2] = [x + c * s1 - s2, s1];
    sum += s1 * s1 + s2 * s2 - c * s1 * s2;
  }
  return sum;
}

/** The middle of the spectrum on a scale of octaves, Hz. @param {Float32Array} a */
function center(a) {
  let [sum, all] = [0, 0];
  for (let o = 0; o < 16; o++) {
    const f = 60 * 2 ** (o / 2);
    const e = at(a, f) * f;
    sum += e * Math.log2(f);
    all += e;
  }
  return 2 ** (sum / all);
}

test('every act is as long as asked, clean, never clipped and the same for the same seed', () => {
  const acts = [...[0.5, 1.3, 2.4].flatMap((s) => [0, 0.6, 1].map((sick) => [s, () => charge(s, sick)])), [1.3, () => fire(1.3, true)], [4, () => fire(4)], [2, () => down()]];
  for (const [seconds, make] of /** @type {[number, () => Float32Array[]][]} */ (acts)) {
    const [a, b] = [make(), make()];
    a.forEach((ear, c) => {
      assert.equal(ear.length, Math.round(seconds * SR));
      assert.ok(ear.every((x) => Math.abs(x) < 0.97), 'no NaN, nothing over the top');
      assert.ok(Math.abs(ear.reduce((s, x) => s + x, 0) / ear.length) < 0.005, 'no DC');
      assert.deepEqual(ear, b[c]);
    });
    assert.notDeepEqual(a[0], a[1], 'two ears');
  }
  assert.notDeepEqual(charge(0.5, 0, 1)[0], charge(0.5, 0, 2)[0]);
});

test('a sound turbo winds up louder and higher to the end, then holds its breath', () => {
  for (const seconds of [0.5, 1.2, 2.4]) {
    const [a] = charge(seconds);
    const end = seconds - BREATH;
    const parts = [0.15, 0.4, 0.65, 0.9].map((u) => cut(a, (u - 0.1) * end, (u + 0.1) * end));
    assert.ok(db(parts[0]) > -24, 'heard from the first moment');
    assert.ok(db(parts[3]) > db(parts[0]) + 3, `${seconds} s: louder to the end`);
    const tones = parts.map(center);
    assert.ok(tones[1] > tones[0] && tones[2] > tones[1] && tones[3] > tones[2] && tones[3] > 3 * tones[0], `${seconds} s: ${tones.map(Math.round)} Hz`);
    assert.ok(db(cut(a, end + 0.01, seconds)) < db(parts[3]) - 25, 'silence before the bang');
  }
});

test('a broken one falls back with every cough of the car and catches only in the last quarter', () => {
  for (const sick of [0.6, 1]) {
    const falls = COUGHS.filter(([from, to]) => spool(to, sick) < 0.75 * spool(from, sick));
    assert.equal(falls.length, 3, `sick ${sick}`);
    assert.ok(spool(0.74, sick) < 0.45 && spool(1, sick) === 1);
  }
  for (let u = 0.01; u <= 1; u += 0.01) assert.ok(spool(u, 0) > spool(u - 0.01, 0));
  for (const seed of [11, 48, 85]) {
    const [a] = charge(2.4, 1, seed);
    const end = 2.4 - BREATH;
    const fell = COUGHS.filter(([from, to]) => {
      /** How far the pitch it falls from stands over the one it falls to. */
      const high = (/** @type {number} */ u) => {
        const [top, foot] = [from, to].map((v) => at(cut(a, u * end - 0.06, u * end), 150 * 2 ** (4.45 * spool(v, 1))));
        return top / foot;
      };
      return high(from) > 10 * high(to);
    });
    assert.ok(fell.length >= 2, `seed ${seed}: the whine itself is heard to fall ${fell.length} times`);
    const [stuck, caught] = [cut(a, 0.5 * end, 0.74 * end), cut(a, 0.9 * end, end)].map(center);
    assert.ok(caught > 1.5 * stuck, `${Math.round(stuck)} then ${Math.round(caught)} Hz`);
  }
});

test('the burst slams in, is louder than all before it and roars to its end', () => {
  for (const [seconds, short] of /** @type {[number, boolean][]} */ ([[1.3, true], [4, false]])) {
    const [a] = fire(seconds, short);
    const [before] = charge(1.5);
    const loudest = Math.max(...[0, 1, 2, 3, 4, 5, 6].map((k) => db(cut(before, 0.2 * k, 0.2 * k + 0.2))));
    assert.ok(db(cut(a, 0, 0.2)) > loudest + 3);
    const roar = cut(a, seconds * 0.3, seconds * 0.6);
    const last = cut(a, seconds * 0.9, seconds);
    assert.ok(db(cut(a, 0, 0.15)) > db(roar), 'the slam stands over the roar');
    assert.ok(db(last) < db(roar) && db(last) > db(roar) - 5, 'it eases off, no more');
    // The cut: what follows starts far below the roar.
    assert.ok(db(cut(down()[0], 0.05, 0.25)) < db(last) - 1);
  }
  const [short, long] = [fire(2, true)[0], fire(2)[0]];
  assert.ok(db(short) > db(long) && center(short) > 1.3 * center(long), 'short is harder and brighter');
});

test('afterwards the turbine runs down to nothing', () => {
  const [a] = down();
  assert.ok(center(cut(a, 0, 0.2)) > 2 * center(cut(a, 0.9, 1.2)));
  assert.ok(db(cut(a, 1.9, 2)) < -34);
});

test('the room rings for about two seconds and is as loud as what goes in', () => {
  for (const ear of room(SR, 7)) {
    assert.ok(Math.abs(ear.reduce((s, x) => s + x * x, 0) - 1) < 1e-3);
    const drop = db(cut(ear, 0.1, 0.2)) - db(cut(ear, 1.1, 1.2));
    assert.ok(drop > 24 && drop < 46, `${drop} dB in a second`);
  }
});

test('without a page nothing sounds and nothing breaks', () => {
  for (const phase of /** @type {const} */ (['charge', 'burst', 'tired', ''])) audio.turbo(phase, { seconds: 1, sick: 1, short: true });
  audio.turbo('');
});
