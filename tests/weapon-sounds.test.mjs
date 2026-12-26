/** Explosions (`damage-samples.js`), weapons, cases and items (`weapon-samples.js`), measured against the turbo burst peak. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audio } from '../src/audio/audio.js';
import { BLAST_SPECS, blastSample, carBlast1, carBlast2, carBlast3, heavyBlast, smallBlast, tankBlast } from '../src/audio/damage-samples.js';
import { blastKindOf } from '../src/audio/damage-sounds.js';
import { heardAt } from '../src/audio/hearing.js';
import { blank as turboBlank, burst as turboBurst } from '../src/audio/turbo-samples.js';
import {
  STOP_DB,
  WEAPON_SPECS,
  caseCard,
  caseLeave,
  caseLid,
  caseStop,
  caseTake,
  chainJump,
  empDischarge,
  empLock,
  empTarget,
  ghostSignal,
  heatDump,
  itemDeflector,
  itemPhoenix,
  itemShield,
  itemTireCrew,
  itemWelder,
  jammer,
  mineArm,
  mineClunk,
  oilTrail,
  radioBurst,
  renderWeapon,
  scrapStorm,
  shockwave,
  stopLength,
} from '../src/audio/weapon-samples.js';

const SR = 44100;

/** Reference peak measured directly from the turbo burst generator. */
const turboRefPeak = (() => {
  const out = turboBlank(SR, 1.5);
  for (const _ of turboBurst(out, SR, 11, 1.5, false)) {
    // Drain slices.
  }
  let m = 0;
  for (const ear of out) for (const x of ear) m = Math.max(m, Math.abs(x));
  return m;
})();

const peakOf = (/** @type {Float32Array[]} */ chs) => {
  let m = 0;
  for (const c of chs) for (const x of c) m = Math.max(m, Math.abs(x));
  return m;
};
const dbVsTurbo = (/** @type {Float32Array[]} */ chs) => 20 * Math.log10(peakOf(chs) / turboRefPeak + 1e-12);
const meanOf = (/** @type {Float32Array} */ a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const rms = (/** @type {Float32Array} */ a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length));
const cut = (/** @type {Float32Array} */ a, /** @type {number} */ from, /** @type {number} */ to) => a.subarray(Math.max(0, Math.round(from * SR)), Math.min(a.length, Math.round(to * SR)));

/** Mean frequency via zero-crossing derivative estimate, Hz. @param {Float32Array} a */
function tone(a) {
  let d = 0;
  let e = 0;
  for (let i = 1; i < a.length; i++) {
    d += (a[i] - a[i - 1]) ** 2;
    e += a[i] ** 2;
  }
  return (Math.sqrt(d / Math.max(1e-12, e)) * SR) / (2 * Math.PI);
}

/** @param {Float32Array[]} chs @param {number} nomSec @param {number} targetDb @param {string} label */
function checkBasic(chs, nomSec, targetDb, label) {
  const sec = chs[0].length / SR;
  assert.ok(sec >= nomSec * 0.89 && sec <= nomSec * 1.11, `${label}: length ${sec.toFixed(3)} s vs ${nomSec} s`);
  for (let c = 0; c < chs.length; c++) {
    const ear = chs[c];
    assert.ok(ear.every((x) => Number.isFinite(x) && Math.abs(x) <= 1.0), `${label} ch${c}: NaN or clip`);
    assert.ok(Math.abs(meanOf(ear)) < 0.005, `${label} ch${c}: DC ${meanOf(ear).toFixed(5)}`);
  }
  const db = dbVsTurbo(chs);
  assert.ok(Math.abs(db - targetDb) <= 1.0, `${label}: peak ${db.toFixed(2)} dB vs target ${targetDb} dB`);
}

test('all six explosions hold length, level, cleanliness and distinctness', () => {
  /** @type {[string, () => Float32Array, number, number][]} */
  const defs = [
    ['car1', () => carBlast1(SR, 11), BLAST_SPECS.car[0].length, BLAST_SPECS.car[0].db],
    ['car2', () => carBlast2(SR, 11), BLAST_SPECS.car[1].length, BLAST_SPECS.car[1].db],
    ['car3', () => carBlast3(SR, 11), BLAST_SPECS.car[2].length, BLAST_SPECS.car[2].db],
    ['tank', () => tankBlast(SR, 11), BLAST_SPECS.tank[0].length, BLAST_SPECS.tank[0].db],
    ['small', () => smallBlast(SR, 11), BLAST_SPECS.small[0].length, BLAST_SPECS.small[0].db],
    ['heavy', () => heavyBlast(SR, 11), BLAST_SPECS.heavy[0].length, BLAST_SPECS.heavy[0].db],
  ];
  const samples = [];
  for (const [name, make, len, db] of defs) {
    const a = make();
    const b = make();
    checkBasic([a], len, db, name);
    assert.deepEqual(a, b, `${name}: deterministic`);
    samples.push(a);
  }
  assert.notDeepEqual(samples[0], samples[1], 'car 1 vs car 2');
  assert.notDeepEqual(samples[1], samples[2], 'car 2 vs car 3');
  assert.notDeepEqual(samples[0], samples[2], 'car 1 vs car 3');
  for (const kind of /** @type {const} */ (['car', 'tank', 'small', 'heavy'])) {
    assert.notDeepEqual(blastSample(SR, kind, 11, 0), blastSample(SR, kind, 48, 0), `${kind}: different seeds differ`);
  }
  assert.ok(tone(samples[4]) > tone(samples[5]), 'small is brighter than heavy');
  assert.ok(samples[5].length > samples[4].length * 4, 'heavy lasts much longer than small');
  assert.equal(blastKindOf('tanker'), 'tank');
  assert.equal(blastKindOf('semi'), 'heavy');
  assert.equal(blastKindOf('sedan'), 'car');
  assert.ok(heardAt(100, true, 1).tone < heardAt(10, true, 1).tone);
  assert.ok(heardAt(300, true, 1).tone < 1200, '300 m is a dull thud');
});

test('every weapon, case and item sound holds length, level, no DC and no NaN', () => {
  /** @type {[string, number, number, (out: Float32Array[]) => Generator<number>][]} */
  const list = [
    ['empLock', WEAPON_SPECS.empLock.length, WEAPON_SPECS.empLock.db, (o) => empLock(o, SR, 101)],
    ['empDischarge', WEAPON_SPECS.empDischarge.length, WEAPON_SPECS.empDischarge.db, (o) => empDischarge(o, SR, 103)],
    ['empTarget', WEAPON_SPECS.empTarget.length, WEAPON_SPECS.empTarget.db, (o) => empTarget(o, SR, 107)],
    ['shockwave', WEAPON_SPECS.shockwave.length, WEAPON_SPECS.shockwave.db, (o) => shockwave(o, SR, 109)],
    ['mineClunk', WEAPON_SPECS.mineClunk.length, WEAPON_SPECS.mineClunk.db, (o) => mineClunk(o, SR, 113)],
    ['mineArm', WEAPON_SPECS.mineArm.length, WEAPON_SPECS.mineArm.db, (o) => mineArm(o, SR, 127)],
    ['chainJump0', WEAPON_SPECS.chainJump.length, WEAPON_SPECS.chainJump.db, (o) => chainJump(o, SR, 131, 0)],
    ['chainJump1', WEAPON_SPECS.chainJump.length, WEAPON_SPECS.chainJump.db - 2, (o) => chainJump(o, SR, 131, 1)],
    ['chainJump2', WEAPON_SPECS.chainJump.length, WEAPON_SPECS.chainJump.db - 4, (o) => chainJump(o, SR, 131, 2)],
    ['radioBurst', WEAPON_SPECS.radioBurst.length, WEAPON_SPECS.radioBurst.db, (o) => radioBurst(o, SR, 149)],
    ['ghostSignal', WEAPON_SPECS.ghostSignal.length, WEAPON_SPECS.ghostSignal.db, (o) => ghostSignal(o, SR, 151)],
    ['scrapStorm', WEAPON_SPECS.scrapStorm.length, WEAPON_SPECS.scrapStorm.db, (o) => scrapStorm(o, SR, 157)],
    ['oilTrail', WEAPON_SPECS.oilTrail.length, WEAPON_SPECS.oilTrail.db, (o) => oilTrail(o, SR, 163)],
    ['heatDump', WEAPON_SPECS.heatDump.length, WEAPON_SPECS.heatDump.db, (o) => heatDump(o, SR, 167)],
    ['jammer', WEAPON_SPECS.jammer.length, WEAPON_SPECS.jammer.db, (o) => jammer(o, SR, 173)],
    ['caseLid', WEAPON_SPECS.caseLid.length, WEAPON_SPECS.caseLid.db, (o) => caseLid(o, SR, 179)],
    ['caseTake', WEAPON_SPECS.caseTake.length, WEAPON_SPECS.caseTake.db, (o) => caseTake(o, SR, 211)],
    ['caseLeave', WEAPON_SPECS.caseLeave.length, WEAPON_SPECS.caseLeave.db, (o) => caseLeave(o, SR, 223)],
    ['itemShield', WEAPON_SPECS.itemShield.length, WEAPON_SPECS.itemShield.db, (o) => itemShield(o, SR, 227)],
    ['itemPhoenix', WEAPON_SPECS.itemPhoenix.length, WEAPON_SPECS.itemPhoenix.db, (o) => itemPhoenix(o, SR, 229)],
    ['itemTireCrew', WEAPON_SPECS.itemTireCrew.length, WEAPON_SPECS.itemTireCrew.db, (o) => itemTireCrew(o, SR, 233)],
    ['itemDeflector', WEAPON_SPECS.itemDeflector.length, WEAPON_SPECS.itemDeflector.db, (o) => itemDeflector(o, SR, 239)],
    ['itemWelder', WEAPON_SPECS.itemWelder.length, WEAPON_SPECS.itemWelder.db, (o) => itemWelder(o, SR, 241)],
  ];
  for (let r = 0; r < 5; r++) {
    list.push([`caseCard:${r}`, WEAPON_SPECS.caseCard.length, WEAPON_SPECS.caseCard.db, (o) => caseCard(o, SR, 181 + r * 11, r)]);
    list.push([`caseStop:${r}`, stopLength(r), STOP_DB[r], (o) => caseStop(o, SR, 193 + r * 13, r)]);
  }
  for (const [name, len, db, make] of list) {
    const a = renderWeapon(SR, len, make);
    const b = renderWeapon(SR, len, make);
    checkBasic(a, len, db, name);
    assert.deepEqual(a, b, `${name}: deterministic`);
  }
});

test('key acoustic signatures match the design', () => {
  const lock = renderWeapon(SR, WEAPON_SPECS.empLock.length, (o) => empLock(o, SR, 101));
  assert.ok(rms(cut(lock[0], 0.6, 0.9)) > rms(cut(lock[0], 0, 0.3)) * 2, 'empLock rises in level');

  const sw = renderWeapon(SR, WEAPON_SPECS.shockwave.length, (o) => shockwave(o, SR, 109));
  assert.ok(rms(cut(sw[0], 0.2, 0.45)) > rms(cut(sw[0], 0, 0.17)) * 2.5, 'shockwave slam over draw');

  const cards = [0, 1, 2, 3, 4].map((r) => tone(renderWeapon(SR, WEAPON_SPECS.caseCard.length, (o) => caseCard(o, SR, 181, r))[0]));
  for (let r = 1; r < 5; r++) assert.ok(cards[r] < cards[r - 1], `card pitch drops at rarity ${r}: ${cards.map(Math.round)}`);

  const stops = [0, 1, 2, 3, 4].map((r) => renderWeapon(SR, stopLength(r), (o) => caseStop(o, SR, 193, r)));
  for (let r = 1; r < 5; r++) {
    assert.ok(peakOf(stops[r]) > peakOf(stops[r - 1]), `stop louder at rarity ${r}`);
    assert.ok(stops[r][0].length > stops[r - 1][0].length, `stop longer at rarity ${r}`);
  }

  for (const [name, len, make] of /** @type {[string, number, (o: Float32Array[]) => Generator<number>][]} */ ([
    ['oilTrail', WEAPON_SPECS.oilTrail.length, (o) => oilTrail(o, SR, 163)],
    ['jammer', WEAPON_SPECS.jammer.length, (o) => jammer(o, SR, 173)],
  ])) {
    const a = renderWeapon(SR, len, make)[0];
    let maxStep = 0;
    for (let i = 1; i < a.length; i++) maxStep = Math.max(maxStep, Math.abs(a[i] - a[i - 1]));
    assert.ok(Math.abs(a[0] - a[a.length - 1]) <= maxStep * 1.1, `${name}: seamless loop`);
  }

  const phoenix = renderWeapon(SR, WEAPON_SPECS.itemPhoenix.length, (o) => itemPhoenix(o, SR, 229))[0];
  assert.ok(rms(cut(phoenix, 0.5, 1.0)) > rms(cut(phoenix, 0, 0.25)) * 1.2, 'phoenix swells into blast');
});

test('without a page new audio entry points are safe no-ops', () => {
  audio.empLock(true, 0.9);
  audio.empLock(false, 0.9);
  for (const k of /** @type {const} */ (['emp', 'shockwave', 'mineDrop', 'mine', 'dump', 'oil', 'radio', 'ghost', 'scrap', 'jammer'])) audio.weapon(k);
  for (const k of /** @type {const} */ (['open', 'tick', 'take', 'leave', 'skip', 'street', 'tuned', 'works', 'prototype', 'blackline'])) audio.draft(k, undefined, 2);
  for (const k of /** @type {const} */ (['shield', 'phoenix', 'tireCrew', 'deflector', 'welder'])) audio.item(k);
  audio.blast(50, 0, 'tank', undefined, { seen: false });
  audio.impact(10, { d: 40, seen: false });
  audio.breakerLand('sign', 60, undefined, false);
});
