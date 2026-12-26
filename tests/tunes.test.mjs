import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNES, tuneLength, tuneSteps } from '../src/audio/tune-samples.js';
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
  assert.ok(tuneLength('escaped') < 8 && tuneLength('won') < 4);
});

test('the escape ends in major, the lead is in tune, and no two takes are the same', () => {
  const { pickup, bpm, leads } = TUNES.escaped;
  const at = (/** @type {number} */ b) => pickup + (b * 60) / bpm;
  const scale = Array.from({ length: 14 }, (_, i) => 72 + i);
  const [a] = whole('escaped', 0);
  assert.equal(loudest(a, at(8.6), 0.4, scale), 78, 'F sharp over D');
  const [beat, note] = leads[0][5];
  assert.equal(loudest(a, at(beat) + 0.1, 0.3, scale), note);
  const [b] = whole('escaped', 1);
  assert.notDeepEqual(a.slice(120000, 120100), b.slice(120000, 120100));
});

test('without a page no tune sounds and nothing breaks', () => {
  const au = new AudioSystem();
  for (const kind of /** @type {const} */ (['escaped', 'busted', 'won'])) assert.equal(au.stinger(kind), undefined);
});
