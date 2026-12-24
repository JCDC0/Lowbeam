import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngineVoice, VOICES } from '../src/audio/engine-dsp.js';
import { CARS } from '../src/vehicles/specs.js';

const SR = 48000;

function render(voice, params, seconds = 1.5, skip = 0.5) {
  const v = new EngineVoice(SR, voice);
  v.set({ on: 1, ...params });
  const out = new Float32Array(Math.round(SR * seconds));
  v.process(out);
  return out.subarray(Math.round(SR * skip));
}

const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const peak = (a) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

function goertzel(a, f) {
  const w = (2 * Math.PI * f) / SR;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (const x of a) {
    const s0 = x + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return (Math.sqrt(s1 * s1 + s2 * s2 - c * s1 * s2) / a.length) * 2;
}

/** Energy on the engine-cycle harmonics against energy halfway between them. */
function lockRatio(a, rpm) {
  const fc = rpm / 120;
  let on = 0;
  let off = 0;
  for (let k = 1; k <= 24; k++) {
    on += goertzel(a, k * fc);
    off += goertzel(a, (k + 0.5) * fc);
  }
  return on / off;
}

test('every car spec has an engine voice with the right cylinder count', () => {
  for (const spec of CARS) {
    const voice = VOICES[spec.engine.voice];
    assert.ok(voice, `${spec.id} has no voice "${spec.engine.voice}"`);
    assert.equal(voice.cyl, spec.engine.cylinders, spec.id);
    assert.equal(voice.gas.fire.length, voice.cyl);
  }
});

test('the note is locked to the rpm: the spectrum sits on the cycle harmonics', () => {
  for (const [voice, rpm] of [['boxer', 3200], ['v8', 2400], ['v12', 3600], ['i6', 3000], ['i6tt', 3000]]) {
    const a = render(voice, { rpm, load: 0.8 });
    const ratio = lockRatio(a, rpm);
    assert.ok(ratio > 2.5, `${voice} at ${rpm} rpm: harmonics only ${ratio.toFixed(2)}x the gaps`);
    const wrong = lockRatio(a, rpm * 1.37);
    assert.ok(ratio > wrong * 1.4, `${voice}: no clearer at the true rpm (${ratio.toFixed(2)}) than at a wrong one (${wrong.toFixed(2)})`);
  }
});

test('the smooth V12 and straight-six fire evenly and the V8 and flat-four do not', () => {
  // The harmonics of the cycle that belong to neither the engine's firing nor to that of one bank of it, against those that do: next to
  // nothing for an even engine, a lot for a lumpy one. (The two banks of a V12 sing a note of their own each, an octave lower.)
  const lumpiness = (voice, rpm) => {
    const a = render(voice, { rpm, load: 0.9 });
    const { cyl } = VOICES[voice];
    let even = 0;
    let odd = 0;
    for (let k = 1; k <= cyl * 2; k++) {
      if (k % (cyl / 2) === 0) even += goertzel(a, (k * rpm) / 120);
      else odd += goertzel(a, (k * rpm) / 120);
    }
    return odd / even;
  };
  const v12 = lumpiness('v12', 4500);
  const v8 = lumpiness('v8', 4500);
  const boxer = lumpiness('boxer', 4500);
  const i6 = lumpiness('i6', 4500);
  assert.ok(i6 < 0.6 && boxer > i6 * 2.5, `i6 lumpiness ${i6.toFixed(3)}`);
  assert.ok(v12 < 0.2, `v12 lumpiness ${v12.toFixed(3)}`);
  assert.ok(v8 > v12 * 4, `v8 ${v8.toFixed(3)} vs v12 ${v12.toFixed(3)}`);
  assert.ok(boxer > v12 * 4, `boxer ${boxer.toFixed(3)} vs v12 ${v12.toFixed(3)}`);
});

test('the firing rate follows the cylinder count', () => {
  // At the same rpm a V12 fires 1.5 times as often as a V8: its strongest line sits higher.
  const strongest = (voice, rpm) => {
    const fire = (rpm / 120) * VOICES[voice].cyl;
    let best = 0;
    let bestF = 0;
    for (let f = fire * 0.5; f <= fire * 1.1; f += rpm / 120 / 4) {
      const m = goertzel(render(voice, { rpm, load: 1 }), f);
      if (m > best) {
        best = m;
        bestF = f;
      }
    }
    return bestF;
  };
  assert.ok(strongest('v12', 3000) > strongest('v8', 3000) * 1.05);
});

test('more throttle is louder and brighter, and the level stays in range', () => {
  for (const voice of Object.keys(VOICES)) {
    const turning = Math.min(3000, VOICES[voice].gas.redline * 0.7);
    const idle = render(voice, { rpm: turning, load: 0.05 });
    const wot = render(voice, { rpm: turning, load: 1 });
    assert.ok(rms(wot) > rms(idle) * 1.3, `${voice}: ${rms(wot).toFixed(3)} vs ${rms(idle).toFixed(3)}`);
    const bright = (a) => goertzel(a, 1400) + goertzel(a, 1900) + goertzel(a, 2600);
    // A diesel clatters at idle, whatever the throttle does.
    if (voice !== 'diesel') assert.ok(bright(wot) > bright(idle), `${voice} should be brighter on throttle`);
    for (const rpm of [VOICES[voice].gas.idle, 4000, 8600]) {
      const a = render(voice, { rpm, load: 1 });
      assert.ok(peak(a) < 0.95, `${voice} ${rpm} rpm peaks at ${peak(a)}`);
      assert.ok(rms(a) > 0.04, `${voice} ${rpm} rpm is nearly silent`);
      assert.ok(a.every(Number.isFinite), `${voice} ${rpm} rpm produced NaN`);
    }
  }
});

test('the rev limiter chops the note and ignition off goes quiet', () => {
  const free = render('v8', { rpm: 6200, load: 1 });
  const cut = render('v8', { rpm: 6200, load: 1, limiter: 1 });
  assert.ok(firingSpread(cut, 'v8', 6200) > firingSpread(free, 'v8', 6200) * 1.3, `limiter ${firingSpread(cut, 'v8', 6200).toFixed(3)} vs ${firingSpread(free, 'v8', 6200).toFixed(3)}`);
  const off = render('v8', { rpm: 3000, load: 0.5, on: 0 }, 2, 1.5);
  assert.ok(rms(off) < 0.002, `ignition off still at ${rms(off)}`);
});

test('the turbo whistle appears as a sharp tone under boost', () => {
  // A quarter second window is 4 Hz wide per line, so a 2 Hz step cannot step over the tone.
  const sharpest = (a) => {
    const w = a.subarray(0, SR / 4);
    let best = 0;
    for (let f = 3000; f <= 5600; f += 2) best = Math.max(best, goertzel(w, f));
    return best;
  };
  const boosted = sharpest(render('boxer', { rpm: 5000, load: 1, boost: 1.2 }));
  const dry = sharpest(render('boxer', { rpm: 5000, load: 1, boost: 0 }));
  assert.ok(boosted > dry * 3, `whistle peak ${boosted.toFixed(4)} vs ${dry.toFixed(4)} without boost`);
  const six = sharpest(render('i6', { rpm: 5000, load: 1, boost: 1.4 }));
  const sixDry = sharpest(render('i6', { rpm: 5000, load: 1, boost: 0 }));
  assert.ok(six > sixDry * 3, `straight-six whistle ${six.toFixed(4)} vs ${sixDry.toFixed(4)}`);
  const v8 = sharpest(render('v8', { rpm: 5000, load: 1, boost: 1.2 }));
  assert.ok(boosted > v8 * 3, `the V8 has no turbo, but its peak is ${v8.toFixed(4)}`);
});

test('the Tsurugi is deeper than the plain straight-six, no louder than its range, and centered', () => {
  // Where the middle of the sound lies, over a pull through the revs (Hz).
  const middle = (voice) => {
    let change = 0;
    let power = 0;
    for (const rpm of [2200, 3000, 4000, 5200]) {
      const a = render(voice, { rpm, load: 1 });
      const all = rms(a) ** 2 * a.length;
      for (let i = 1; i < a.length; i++) change += (a[i] - a[i - 1]) ** 2 / all;
      power += 1;
    }
    return (Math.sqrt(change / power) * SR) / (2 * Math.PI);
  };
  const [deep, plain] = [middle('i6tt'), middle('i6')];
  assert.ok(deep < plain * 0.9, `${deep.toFixed(0)} Hz against ${plain.toFixed(0)}`);
  for (const rpm of [850, 3000, 5500, 7600]) {
    const a = render('i6tt', { rpm, load: 1, boost: 1.4 });
    const mean = a.reduce((s, x) => s + x, 0) / a.length;
    assert.ok(Math.abs(mean) < 0.01, `${rpm} rpm sits off center by ${mean.toFixed(3)}`);
    assert.ok(rms(a) < rms(render('i6', { rpm, load: 1, boost: 1.4 })) * 1.6, `${rpm} rpm is far louder than the other cars`);
  }
});

test('blow-off hisses and pops crack, then both die away', () => {
  const highBand = (a) => {
    let e = 0;
    for (let f = 7000; f <= 12000; f += 500) e += goertzel(a, f);
    return e;
  };
  for (const [event, call] of [['blow-off', (v) => v.triggerBov(1)], ['pop', (v) => v.triggerPop(1)]]) {
    const v = new EngineVoice(SR, 'boxer');
    v.set({ rpm: 2500, load: 0, on: 1 });
    v.process(new Float32Array(SR));
    call(v);
    const after = new Float32Array(SR);
    v.process(after);
    const head = after.subarray(0, 2400);
    const tail = after.subarray(SR - 2400);
    assert.ok(highBand(head) > highBand(tail) * 2, `${event}: ${highBand(head).toFixed(4)} then ${highBand(tail).toFixed(4)}`);
  }
});

/** Spread of the loudness from one firing to the next: how lumpy the engine is. */
function firingSpread(a, voice, rpm) {
  const win = Math.round(SR / ((rpm / 120) * VOICES[voice].cyl));
  const levels = [];
  for (let i = 0; i + win <= a.length; i += win) levels.push(rms(a.subarray(i, i + win)));
  const mean = levels.reduce((s, x) => s + x, 0) / levels.length;
  return Math.sqrt(levels.reduce((s, x) => s + (x - mean) ** 2, 0) / levels.length) / mean;
}

test('a damaged engine misfires: the firings get uneven and it is quieter', () => {
  for (const voice of ['boxer', 'v8', 'v12', 'i6']) {
    const healthy = render(voice, { rpm: 3000, load: 0.8, damage: 0 }, 2.5, 1);
    const hurt = render(voice, { rpm: 3000, load: 0.8, damage: 1 }, 2.5, 1);
    assert.ok(firingSpread(hurt, voice, 3000) > firingSpread(healthy, voice, 3000) * 1.4, `${voice} spread ${firingSpread(hurt, voice, 3000)} vs ${firingSpread(healthy, voice, 3000)}`);
    assert.ok(Number.isFinite(rms(hurt)) && peak(hurt) < 1);
  }
});

test('every voice stays clean and bounded at 11,000 rpm while over-revving', () => {
  for (const voice of Object.keys(VOICES)) {
    const a = render(voice, { rpm: 11000, load: 1, overrev: 1, limiter: 0 }, 1.2, 0.3);
    assert.ok(a.every(Number.isFinite), `${voice} produced non-finite samples`);
    assert.ok(peak(a) < 1, `${voice} peak ${peak(a)}`);
    assert.ok(rms(a) > 0.02, `${voice} silent at 11,000 rpm: ${rms(a)}`);
  }
});

test('the blow is a loud bang and a stumble that dies away', () => {
  const v = new EngineVoice(SR, 'boxer');
  v.set({ on: 1, rpm: 3000, load: 0.8 });
  const warm = new Float32Array(SR);
  v.process(warm);
  const before = rms(warm.subarray(SR / 2));
  v.triggerBlow();
  const after = new Float32Array(SR * 2);
  v.process(after);
  assert.ok(rms(after.subarray(0, SR / 5)) > before * 1.4, `bang ${rms(after.subarray(0, SR / 5))} vs idle ${before}`);
  const tail = rms(after.subarray(SR * 1.5));
  assert.ok(tail < before * 1.3, `still loud after: ${tail}`);
});

test('at idle every firing is felt, and the revs smooth it out', () => {
  // How deep the loudness dips between two firings, over windows of a sixth of the gap.
  const ripple = (a, voice, rpm) => {
    const win = SR / ((rpm / 120) * VOICES[voice].cyl) / 6;
    const e = [];
    for (let i = 0; i + win < a.length; i += win) e.push(rms(a.subarray(Math.round(i), Math.round(i + win))));
    const mean = e.reduce((s, x) => s + x, 0) / e.length;
    return Math.sqrt(e.reduce((s, x) => s + (x - mean) ** 2, 0) / e.length) / mean;
  };
  for (const { engine } of CARS) {
    const slow = ripple(render(engine.voice, { rpm: engine.idle, load: 0.04 }), engine.voice, engine.idle);
    const fast = ripple(render(engine.voice, { rpm: 6000, load: 0.9 }), engine.voice, 6000);
    assert.ok(slow > 0.55 && slow > fast, `${engine.voice}: ${slow.toFixed(2)} at idle, ${fast.toFixed(2)} at 6000`);
  }
});
