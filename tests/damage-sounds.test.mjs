import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DamageSounds, HEARD, SHAPE_BODY, fade, fireHeard, wheelsHeard, wrecksHeard } from '../src/audio/damage-sounds.js';
import {
  AFTER_DB,
  AFTER_NAMES,
  BLAST_PITCH_RANGE,
  BODY_LENGTHS,
  BODY_NAMES,
  DOUBLE_GAP,
  SLAP_RANGE,
  afterSample,
  blastPlan,
  blastSample,
  bodySample,
  crunch,
  dbToPeak,
  chuff,
  drip,
  knock,
  leak,
  pop,
} from '../src/audio/damage-samples.js';
import { makeRng } from '../src/core/rng.js';
import { CAR_SHAPES, planBlast as planShapeBlast } from '../src/traffic/blasts.js';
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

test('no body of an explosion rings at a pitch, and a tank roars on after a second', () => {
  for (const name of BODY_NAMES) {
    const a = bodySample(SR, name, 11);
    assert.ok(a.every((x) => Math.abs(x) <= 1), name);
    for (const lo of name === 'boom' ? [80, 160] : [80, 160, 320, 640, 1280]) assert.ok(ring(cut(a, 0.05, 0.55), lo) < 17, `${name} rings over ${lo} Hz`);
  }
  for (const seed of [11, 48, 85]) {
    const a = blastSample(SR, 'tank', seed);
    assert.ok(rms(cut(a, 0.9, 1.3)) > rms(cut(a, 0, 0.6)) * 0.2, 'still loud after a second');
  }
});

test('a tire bursts with a thump, and its air rushes out without a note, darker and weaker', () => {
  for (const seed of [11, 48, 85]) {
    const p = pop(SR, seed);
    assert.ok(rms(cut(p, 0, 0.03)) > rms(cut(p, 0.22, 0.34)) * 8, 'over in a blink');
    const l = leak(SR, seed);
    for (const lo of [500, 1000, 2000, 4000]) assert.ok(ring(cut(l, 0.1, 0.5), lo) < 14, `${seed}: a note over ${lo} Hz`);
    const [early, late] = [cut(l, 0.03, 0.2), cut(l, 0.8, 1.1)];
    assert.ok(tone(late) < tone(early) * 0.7, `${tone(early).toFixed(0)} to ${tone(late).toFixed(0)} Hz`);
    assert.ok(rms(late) < rms(early) * 0.45 && rms(late) > rms(early) * 0.02);
  }
});

test('knocks, drips and puffs are short, finite, low, and end in silence', () => {
  for (const [make, most, high] of /** @type {const} */ ([[knock, 0.5, 2000], [drip, 0.7, 6500], [chuff, 0.45, 900]])) {
    for (const seed of [1, 2, 3, 4]) {
      const a = make(SR, seed);
      assert.ok(a.length <= SR * most && a.every(Number.isFinite), `${make.name}`);
      assert.ok(rms(a) > 0.02 && Math.abs(a[a.length - 1]) < 0.02);
      assert.ok(tone(a) < high, `${make.name} ${tone(a).toFixed(0)} Hz`);
    }
  }
});

test('a panel crunches without the ring of a can', () => {
  for (const seed of [11, 48, 85, 122]) {
    const a = crunch(SR, seed);
    assert.ok(rms(cut(a, 0, 0.1)) > 0.2);
    for (const lo of [320, 640, 1280, 2560]) assert.ok(ring(cut(a, 0.12, 0.5), lo) < 18, `${seed} rings over ${lo} Hz`);
  }
});

/** 20 ms RMS envelope. @param {Float32Array} a */
function env20ms(a) {
  const step = Math.round(SR * 0.02);
  const out = new Float32Array(Math.ceil(a.length / step));
  for (let i = 0; i < out.length; i++) {
    const from = i * step;
    const to = Math.min(a.length, from + step);
    let sum = 0;
    for (let j = from; j < to; j++) sum += a[j] * a[j];
    out[i] = Math.sqrt(sum / Math.max(1, to - from));
  }
  return out;
}

/** Pearson correlation between two envelopes padded with zeros to the longer length. @param {Float32Array} a @param {Float32Array} b */
function envCorr(a, b) {
  const n = Math.max(a.length, b.length);
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i] ?? 0;
    mb += b[i] ?? 0;
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = (a[i] ?? 0) - ma;
    const xb = (b[i] ?? 0) - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  return num / Math.max(1e-12, Math.sqrt(da * db));
}

/** Normalized octave-band spectrum in dB relative to total RMS over the first 0.7 s. @param {Float32Array} a */
function octaveDb(a) {
  const seg = a.subarray(0, Math.min(a.length, Math.round(SR * 0.7)));
  const total = Math.max(1e-9, rms(seg));
  const bands = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
  return bands.map((fc) => {
    let e = 0;
    for (let k = -3; k <= 3; k++) {
      const f = fc * 2 ** (k / 12);
      const w = (2 * Math.PI * f) / SR;
      const c = 2 * Math.cos(w);
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < seg.length; i++) {
        const s0 = seg[i] + c * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      e += Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2);
    }
    return 10 * Math.log10(Math.max(1e-12, e) / (seg.length * seg.length * total * total));
  });
}

test('the six blast bodies and five after-effects are clean, distinct and hit their spectra', () => {
  const spectra = [];
  for (const name of BODY_NAMES) {
    const a = bodySample(SR, name, 17);
    const sec = a.length / SR;
    assert.ok(sec >= BODY_LENGTHS[name] * 0.89 && sec <= BODY_LENGTHS[name] * 1.11, `${name}: ${sec.toFixed(2)} s`);
    assert.ok(a.every((x) => Number.isFinite(x) && Math.abs(x) <= 1), `${name}: clean`);
    const peakDb = 20 * Math.log10(a.reduce((m, x) => Math.max(m, Math.abs(x)), 0) / dbToPeak(-1));
    assert.ok(Math.abs(peakDb) < 0.1, `${name}: peak offset ${peakDb.toFixed(2)} dB`);
    spectra.push(octaveDb(a));
  }
  let distinctCount = 0;
  for (let i = 0; i < spectra.length; i++) {
    let differsFromAllOthers = 0;
    for (let j = 0; j < spectra.length; j++) {
      if (i === j) continue;
      if (spectra[i].some((v, b) => Math.abs(v - spectra[j][b]) >= 6)) differsFromAllOthers++;
    }
    if (differsFromAllOthers >= 3) distinctCount++;
  }
  assert.ok(distinctCount >= 4, `only ${distinctCount} of 6 spectra differ by >= 6 dB`);

  const glass = afterSample(SR, 'glass', 23);
  const dirt = afterSample(SR, 'dirt', 23);
  assert.ok(tone(glass) > tone(dirt) * 2.5, `glass ${Math.round(tone(glass))} vs dirt ${Math.round(tone(dirt))}`);
  for (const name of AFTER_NAMES) {
    const a = afterSample(SR, name, 31);
    assert.ok(a.every((x) => Number.isFinite(x) && Math.abs(x) <= 1), `after ${name}: clean`);
  }
  assert.ok(rms(cut(bodySample(SR, 'snap', 11), 0.45, 0.65)) < 0.002, 'snap ends dead');
  const wh = bodySample(SR, 'whoomp', 11);
  assert.ok(rms(cut(wh, 0, 0.02)) < rms(cut(wh, 0.06, 0.2)), 'whoomp opens without a crack');
  const dbl = bodySample(SR, 'double', 11);
  assert.ok(rms(cut(dbl, 0.06, 0.34)) < 0.002, 'double waits before the second hit');
  assert.ok(rms(cut(dbl, DOUBLE_GAP, DOUBLE_GAP + 0.27)) > rms(cut(dbl, 0, 0.05)) * 1.4, 'double second hit is louder');
});

test('20 car blasts in a row never repeat the last two bodies and neighbors correlate under 0.9', () => {
  for (const town of [false, true]) {
    /** @type {import('../src/audio/damage-samples.js').BodyName[]} */
    const last = [];
    const bodies = [];
    const envs = [];
    for (let i = 0; i < 20; i++) {
      const seed = 100 + i * 73;
      const plan = blastPlan('car', makeRng(seed).next, last, town);
      const body = plan.bodies[0].name;
      assert.ok(body !== 'boom' && !last.includes(body), `town=${town} i=${i} body=${body} last=${last}`);
      assert.equal(plan.afters.length, 2);
      if (town) assert.ok(plan.slapDelay >= SLAP_RANGE[0] && plan.slapDelay <= SLAP_RANGE[1]);
      else assert.ok(plan.bodies.some((b) => b.name === 'boom' && b.db === -10));
      const a = blastSample(SR, 'car', seed, { town, last: [...last] });
      bodies.push(body);
      envs.push(env20ms(a));
      last.push(body);
      if (last.length > 2) last.shift();
    }
    for (let i = 1; i < envs.length; i++) {
      const c = envCorr(envs[i - 1], envs[i]);
      assert.ok(c < 0.9, `town=${town} pair ${i - 1}/${i} (${bodies[i - 1]}->${bodies[i]}) corr=${c.toFixed(3)}`);
    }
  }
});

test('tank, heavy, mine and small blast plans follow the spec and DamageSounds handles missing opts.town', () => {
  const tank = blastPlan('tank', makeRng(7).next, [], false);
  assert.ok(['whoomp', 'double'].includes(tank.bodies[0].name));
  assert.ok(tank.bodies.some((b) => b.name === 'boom' && b.delay === 0.09));
  assert.deepEqual(tank.afters.map((a) => a.name).sort(), ['fire', 'pops']);

  const heavy = blastPlan('heavy', makeRng(7).next, [], false);
  assert.deepEqual(heavy.bodies.map((b) => b.name).sort(), ['boom', 'crump']);
  assert.deepEqual(heavy.afters.map((a) => a.name).sort(), ['dirt', 'parts']);

  const mine = blastPlan('mine', makeRng(7).next, [], false);
  assert.ok(['snap', 'crump'].includes(mine.bodies[0].name));
  assert.equal(mine.bodies[0].pitchMul, 1.35);
  assert.deepEqual(mine.afters.map((a) => a.name), ['dirt']);

  const small = blastPlan('small', makeRng(7).next, [], false);
  assert.deepEqual(small.bodies.map((b) => b.name), ['snap']);

  /** @type {{ buf: any, tone: number, gain: number, rate: number }[]} */
  const plays = [];
  const fakeBuf = { id: 0 };
  const ds = Object.assign(Object.create(DamageSounds.prototype), {
    au: { ctx: { currentTime: 1 }, makeRoom() {} },
    lastCarBodies: [],
    lastTake: {},
    place: () => ({}),
    pickTake: () => 0,
    getBody: (/** @type {string} */ n) => ({ id: `body:${n}` }),
    getDoublePart: (/** @type {string} */ p) => ({ id: `double:${p}` }),
    getAfter: (/** @type {string} */ n) => ({ id: `after:${n}` }),
    play: (/** @type {any} */ buf, /** @type {number} */ _t, /** @type {any} */ o) => plays.push({ buf, tone: o.tone, gain: o.gain, rate: o.rate }),
  });
  void fakeBuf;
  ds.blast(10, 0, 'car', 1, {});
  assert.ok(plays.some((p) => p.buf.id === 'body:boom'), 'missing opts.town uses open-air boom');
  plays.length = 0;
  ds.blast(10, 0, 'car', 1, { town: true });
  assert.ok(plays.some((p) => p.tone === 1300 && p.gain < 2), `opts.town plays LP 1300 slap at ${AFTER_DB.slap} dB`);
  plays.length = 0;
  ds.blast(10, 0, 'mine', 1);
  assert.ok(plays.some((p) => p.rate >= 0.82 * 1.35 - 1e-6 && p.rate <= 1.2 * 1.35 + 1e-6), 'mine pitches up by 1.35');
  assert.ok(plays.some((p) => p.buf.id === 'after:dirt'), 'mine adds dirt');
});

test('double blast schedules pop and big 0.35 s apart at the lowest and highest playback rate', () => {
  const { random } = Math;
  try {
    for (const [roll, wantRate] of [[0, BLAST_PITCH_RANGE[0]], [0.999999, BLAST_PITCH_RANGE[1]]]) {
      /** @type {{ id: string, t: number, gain: number, rate: number, tone: number }[]} */
      const plays = [];
      const ds = Object.assign(Object.create(DamageSounds.prototype), {
        au: { ctx: { currentTime: 2 }, makeRoom() {} },
        lastCarBodies: [],
        lastTake: {},
        place: () => ({}),
        pickTake: () => 0,
        getBody: (/** @type {string} */ n) => ({ id: `body:${n}` }),
        getDoublePart: (/** @type {string} */ p) => ({ id: `double:${p}` }),
        getAfter: (/** @type {string} */ n) => ({ id: `after:${n}` }),
        play: (/** @type {any} */ buf, /** @type {number} */ t, /** @type {any} */ o) => plays.push({ id: buf.id, t, gain: o.gain, rate: o.rate, tone: o.tone }),
      });
      Math.random = () => roll;
      ds.blast(10, 0, 'car', 2, { shape: 'double', town: true });
      const p = plays.find((x) => x.id === 'double:pop' && x.tone !== 1300);
      const b = plays.find((x) => x.id === 'double:big' && x.tone !== 1300);
      assert.ok(p && b);
      assert.ok(Math.abs((b.t - p.t) - DOUBLE_GAP) < 1e-9, `rate ${wantRate}: gap ${b.t - p.t}`);
      assert.ok(Math.abs(p.rate - wantRate) < 1e-3 && Math.abs(b.rate - wantRate) < 1e-3);
      assert.ok(Math.abs(p.gain - b.gain * 0.5) < 1e-9);
      const ps = plays.find((x) => x.id === 'double:pop' && x.tone === 1300);
      const bs = plays.find((x) => x.id === 'double:big' && x.tone === 1300);
      assert.ok(ps && bs && Math.abs((bs.t - ps.t) - DOUBLE_GAP) < 1e-9);
    }
  } finally {
    Math.random = random;
  }
});

test('40 blasts keep the last two shapes so no body repeats within three', () => {
  const mapped = CAR_SHAPES.map((s) => SHAPE_BODY[s]);
  assert.equal(new Set(mapped).size, CAR_SHAPES.length);
  const { next } = makeRng(42);
  /** @type {string[]} */
  const lastShapes = [];
  /** @type {string[]} */
  const playedBodies = [];
  /** @type {string[]} */
  let current = [];
  const ds = Object.assign(Object.create(DamageSounds.prototype), {
    au: { ctx: { currentTime: 0 }, makeRoom() {} },
    lastCarBodies: [],
    lastTake: {},
    place: () => ({}),
    pickTake: () => 0,
    getBody: (/** @type {string} */ n) => ({ id: `body:${n}` }),
    getDoublePart: (/** @type {string} */ p) => ({ id: `double:${p}` }),
    getAfter: (/** @type {string} */ n) => ({ id: `after:${n}` }),
    play: (/** @type {any} */ buf) => current.push(buf.id),
  });
  for (let i = 0; i < 40; i++) {
    const [{ shape }] = planShapeBlast('car', next, lastShapes, 4.5);
    lastShapes.push(shape);
    if (lastShapes.length > 2) lastShapes.shift();
    current = [];
    ds.blast(10, 0, 'car', i, { shape, town: true });
    const first = current[0] === 'double:pop' ? 'double' : current[0].replace('body:', '');
    assert.equal(first, SHAPE_BODY[shape]);
    if (i >= 1) assert.notEqual(first, playedBodies[i - 1], `i=${i}`);
    if (i >= 2) assert.notEqual(first, playedBodies[i - 2], `i=${i}`);
    playedBodies.push(first);
  }
});
