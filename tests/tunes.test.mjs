import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PIECE, TUNES, tuneLength, tuneSteps } from '../src/audio/tune-samples.js';
import { Tunes, LEVEL } from '../src/audio/tunes.js';
import { TurboSounds } from '../src/audio/turbo-sounds.js';
import { AudioSystem } from '../src/audio/audio.js';

const SR = 48000;

/** @param {keyof typeof TUNES} kind @param {number} take @param {number} [seed] */
function whole(kind, take, seed = 3) {
  const steps = tuneSteps(SR, kind, seed, take);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

/** The loudest of the notes given in a stretch of a second or less. */
function loudest(a, from, seconds, notes) {
  const n = Math.round(seconds * SR);
  const at = Math.round(from * SR);
  const power = notes.map((m) => {
    const w = (2 * Math.PI * 440 * 2 ** ((m - 69) / 12)) / SR;
    let [re, im] = [0, 0];
    for (let i = 0; i < n; i++) {
      const v = a[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      re += v * Math.cos(w * i);
      im += v * Math.sin(w * i);
    }
    return Math.hypot(re, im);
  });
  return notes[power.indexOf(Math.max(...power))];
}

test('every tune is as long as it says, clean, and dies away', () => {
  for (const kind of Object.keys(TUNES)) {
    for (let take = 0; take < TUNES[kind].leads.length; take++) {
      const [l, r] = whole(kind, take);
      assert.equal(l.length, Math.round(tuneLength(kind) * SR));
      let [top, sum] = [0, 0];
      for (const x of l) {
        assert.ok(Number.isFinite(x));
        top = Math.max(top, Math.abs(x));
        sum += x;
      }
      assert.ok(top > 0.5 && top <= 0.9001, `${kind} ${top}`);
      assert.ok(Math.abs(sum / l.length) < 0.005);
      const end = l.subarray(Math.round(l.length * 0.98));
      assert.ok(Math.max(...end.map(Math.abs)) < 0.05, `${kind} is cut off`);
      assert.notDeepEqual(l.slice(30000, 30100), r.slice(30000, 30100), 'wide');
    }
  }
  assert.ok(tuneLength('escaped') <= 1.8 && tuneLength('won') <= 1.8 && tuneLength('busted') <= 1.8, 'each jingle fits in 1.8 s');
});

test('the escape ends in major, the lead is in tune, and no two takes are the same', () => {
  const { pickup, bpm, leads } = TUNES.escaped;
  const at = (/** @type {number} */ b) => pickup + (b * 60) / bpm;
  const scale = Array.from({ length: 14 }, (_, i) => 72 + i);
  const [a] = whole('escaped', 0);
  assert.equal(loudest(a, at(3.6), 0.25, scale), 78, 'F sharp over D');
  const [beat, note] = leads[0][4];
  assert.equal(loudest(a, at(beat) + 0.02, 0.12, scale), note);
  const [b] = whole('escaped', 1);
  assert.notDeepEqual(a.slice(24000, 24100), b.slice(24000, 24100));
});

test('without a page no tune sounds and nothing breaks', () => {
  const au = new AudioSystem();
  for (const kind of /** @type {const} */ (['escaped', 'busted', 'won'])) assert.equal(au.stinger(kind), undefined);
});

function stubParam(initial = 1) {
  /** @type {{ op: string, v: number, t: number, tau?: number }[]} */
  const log = [];
  let value = initial;
  return {
    log,
    get value() { return value; },
    set value(v) { value = v; },
    cancelScheduledValues: (/** @type {number} */ t) => log.push({ op: 'cancel', v: value, t }),
    setTargetAtTime: (/** @type {number} */ v, /** @type {number} */ t, /** @type {number} */ tau) => {
      value = v;
      log.push({ op: 'target', v, t, tau });
    },
    setValueAtTime: (/** @type {number} */ v, /** @type {number} */ t) => {
      value = v;
      log.push({ op: 'set', v, t });
    },
  };
}

function stubNode(initial = 1) {
  return { gain: stubParam(initial), connect(next) { return next; } };
}

function makeRig() {
  const bus = {
    bed: stubNode(0.67),
    loops: stubNode(0.67),
    engineIn: stubNode(1),
    engineTune: stubNode(1),
    modeEngine: stubNode(1),
    musicDuck: stubNode(1),
    musicTune: stubNode(1),
    musicMode: stubNode(1),
    modeFx: stubNode(1),
    modeAmb: stubNode(1),
    modeRain: stubNode(1),
    view: stubNode(1),
  };
  /** @type {any[]} */
  const sources = [];
  const ctx = {
    sampleRate: 44100,
    currentTime: 0,
    startRendering: () => Promise.resolve(null),
    createBuffer: (ch, len) => ({
      duration: len / 44100,
      getChannelData: () => new Float32Array(len),
    }),
    createBufferSource: () => {
      const s = { buffer: null, connect(n) { return n; }, start() {}, stop(/** @type {number} */ t) { s.stoppedAt = t; }, stoppedAt: -1 };
      sources.push(s);
      return s;
    },
    createConvolver: () => ({ normalize: false, buffer: null, connect(n) { return n; } }),
  };
  const g = (v = 0) => stubNode(v);
  const au = new AudioSystem();
  au.ctx = /** @type {any} */ (ctx);
  au.bus = /** @type {any} */ (bus);
  au.built = true;
  const tunes = new Tunes(au, { g: /** @type {any} */ (g) });
  tunes.ready.escaped = /** @type {any} */ ({ duration: tuneLength('escaped') });
  tunes.ready.won = /** @type {any} */ ({ duration: tuneLength('won') });
  au.tunes = tunes;
  const turbo = new TurboSounds(au, { g: /** @type {any} */ (g) });
  return { au, bus, tunes, turbo, sources };
}

test('a tune and the turbo use separate ducking gains so turbo ending leaves the tune ducked', () => {
  const { bus, tunes, turbo } = makeRig();
  tunes.play('escaped', 10);
  const musicAfterTune = bus.musicTune.gain.log.slice();
  const engineAfterTune = bus.engineTune.gain.log.slice();
  turbo.play('', {}, 11);
  assert.deepEqual(bus.musicTune.gain.log, musicAfterTune);
  assert.deepEqual(bus.engineTune.gain.log, engineAfterTune);
  assert.equal(bus.musicTune.gain.log[1].v, 0.12);
  assert.equal(bus.engineTune.gain.log[1].v, 0.6);
  assert.equal(bus.musicDuck.gain.log.slice(-1)[0].v, 1);
  assert.equal(bus.engineIn.gain.log.slice(-1)[0].v, 1);
  const expectedCut = 10 ** (-7 / 20);
  assert.ok(Math.abs(LEVEL.escaped - 0.95 * expectedCut) < 1e-6);
  assert.ok(Math.abs(LEVEL.won - 0.85 * expectedCut) < 1e-6);
  assert.ok(Math.abs(LEVEL.busted - 0.95 * expectedCut) < 1e-6);
  const len = tuneLength('escaped');
  const restore = bus.musicTune.gain.log[2];
  assert.equal(restore.v, 1);
  assert.ok(restore.t >= 10 && restore.t + restore.tau * 3 <= 10 + len, 'duck ends with the jingle');
});

test('setMode with fx 0 stops an active tune, restores its gains and ends its room, and ignores ended tunes', () => {
  const { au, bus, tunes, sources } = makeRig();
  tunes.play('escaped', 10);
  const voice = /** @type {any} */ (tunes.now);
  au.setMode('map', 10.5);
  assert.equal(tunes.now, voice, 'mode with fx > 0 keeps the tune playing');
  au.setMode('pause', 11);
  assert.equal(tunes.now, null);
  assert.deepEqual(voice.gain.log.slice(-1), [{ op: 'target', v: 0, t: 11, tau: 0.05 }]);
  assert.ok(sources[0].stoppedAt >= 11);
  assert.deepEqual(bus.musicTune.gain.log.slice(-1), [{ op: 'target', v: 1, t: 11, tau: 0.1 }]);
  assert.deepEqual(bus.engineTune.gain.log.slice(-1), [{ op: 'target', v: 1, t: 11, tau: 0.1 }]);
  const bedLast = bus.bed.gain.log.slice(-1)[0];
  assert.ok(bedLast.t === 11 && Math.abs(bedLast.v - 0.67) < 1e-6 && bedLast.tau === 0.12);
  const logLen = bus.musicTune.gain.log.length;
  tunes.stop(12);
  assert.equal(bus.musicTune.gain.log.length, logLen);

  tunes.play('won', 20);
  const wonEnd = 20 + tuneLength('won');
  const wonLog = bus.musicTune.gain.log.length;
  const bedLog = bus.bed.gain.log.length;
  tunes.stop(wonEnd + 0.1);
  assert.equal(bus.musicTune.gain.log.length, wonLog);
  assert.equal(bus.bed.gain.log.length, bedLog);
});

test('tuneSteps yields at least every PIECE samples across all final loops', () => {
  for (const kind of /** @type {(keyof typeof TUNES)[]} */ (['escaped', 'won', 'busted'])) {
    const gen = tuneSteps(SR, kind, 3, 0);
    let step = gen.next();
    let prev = -1;
    let yields = 0;
    while (!step.done) {
      const v = step.value;
      if (v > prev && prev >= 0) assert.ok(v - prev <= PIECE, `${kind}: gap ${v - prev} > ${PIECE}`);
      prev = v;
      yields++;
      step = gen.next();
    }
    const n = Math.round(tuneLength(kind) * SR);
    const tailMin = 4 * Math.ceil(n / PIECE);
    const extra = kind === 'busted' ? 2 * Math.ceil(n / PIECE) + 2 * Math.ceil((n - Math.round((TUNES.busted.pickup + (TUNES.busted.stop ?? 0) * 60 / TUNES.busted.bpm) * SR)) / PIECE) : 0;
    assert.ok(yields >= tailMin + extra + Math.ceil(n / PIECE), `${kind}: only ${yields} yields`);
  }
});
