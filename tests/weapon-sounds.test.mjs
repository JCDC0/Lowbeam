/** Explosions (`damage-samples.js`), weapons, cases and items (`weapon-samples.js`), measured against the turbo burst peak. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioSystem, audio } from '../src/audio/audio.js';
import { blastSample } from '../src/audio/damage-samples.js';
import { blastKindOf } from '../src/audio/damage-sounds.js';
import { heardAt } from '../src/audio/hearing.js';
import { MIX } from '../src/audio/weapon-sounds.js';
import { blank as turboBlank, burst as turboBurst } from '../src/audio/turbo-samples.js';
import {
  LOCK_DB,
  RUNG_DB,
  STOP_DB,
  WEAPON_SPECS,
  beepCount,
  beepGo,
  breakerSteel,
  breakerWood,
  caseCard,
  caseLeave,
  caseLid,
  caseLock,
  caseRung,
  caseStop,
  caseTake,
  cash,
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
  lockLength,
  mineArm,
  mineClunk,
  n2oClose,
  n2oOpen,
  oilTrail,
  radioBurst,
  renderWeapon,
  flameJet,
  pulseWave,
  shockwave,
  stopLength,
  threatTick,
  uiBack,
  uiError,
  uiMove,
  uiSelect,
} from '../src/audio/weapon-samples.js';
import { WeaponSounds } from '../src/audio/weapon-sounds.js';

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

test('blasts of every kind are put together clean, and no two seeds alike', () => {
  for (const kind of /** @type {const} */ (['car', 'tank', 'small', 'heavy', 'mine'])) {
    const a = blastSample(SR, kind, 11, 0);
    assert.ok(a.every((x) => Number.isFinite(x) && Math.abs(x) <= 1), kind);
    assert.deepEqual(a, blastSample(SR, kind, 11, 0), `${kind}: the same seed, the same blast`);
    assert.notDeepEqual(a, blastSample(SR, kind, 48, 0), `${kind}: different seeds differ`);
  }
  assert.equal(blastKindOf('tanker'), 'tank');
  assert.equal(blastKindOf('semi'), 'heavy');
  assert.equal(blastKindOf('sedan'), 'car');
  assert.ok(heardAt(100, true, 1).tone < heardAt(10, true, 1).tone);
  assert.ok(heardAt(300, true, 1).tone < 1200, '300 m is a dull thud');
});

test('everything that has a place in the mix has a sample, and what goes on steps back for the most that is asked for', () => {
  const au = new AudioSystem();
  const kinds = new Set(Object.keys(WEAPON_SPECS));
  for (const name of ['caseLock', 'caseStop']) kinds.add(name);
  for (const name of Object.keys(MIX)) assert.ok(kinds.has(name), name);
  /** @type {[string, number, number][]} */
  const log = [];
  const gain = { cancelScheduledValues: () => log.push(['cancel', 0, 0]), setTargetAtTime: (v, t) => log.push(['to', v, t]) };
  au.bus = /** @type {any} */ ({ bed: { gain }, loops: { gain: { cancelScheduledValues() {}, setTargetAtTime() {} } } });
  au.makeRoom(6, 1, 10);
  const [bed] = log.filter(([k]) => k === 'to').slice(-1);
  assert.deepEqual([bed[2], log.filter(([k]) => k === 'to').length], [11, 2], 'back when it is over');
  log.length = 0;
  au.makeRoom(12, 0.2, 10.5);
  const steps = log.filter(([k]) => k === 'to').map(([, v, t]) => [Math.round((20 * Math.log10(v / bed[1]))), Math.round(t * 10) / 10]);
  assert.deepEqual(steps, [[-12, 10.5], [-6, 10.7], [0, 11]], 'the deeper one, then the first again, then none');
});

test('makeRoom recovers slowly instead of snapping fast after a deeper request', () => {
  const au = new AudioSystem();
  /** @type {[string, number, number, number][]} */
  const log = [];
  const gain = { cancelScheduledValues: (t) => log.push(['cancel', 0, t, 0]), setTargetAtTime: (v, t, tau) => log.push(['to', v, t, tau]) };
  au.bus = /** @type {any} */ ({ bed: { gain }, loops: { gain: { cancelScheduledValues() {}, setTargetAtTime() {} } } });
  au.makeRoom(10, 0.55, 0);
  assert.equal(log.find(([k]) => k === 'to')?.[3], 0.012);
  log.length = 0;
  au.makeRoom(2, 0.2, 0.56);
  const first = log.find(([k]) => k === 'to');
  assert.ok(first && first[2] === 0.56 && first[3] === 0.12, `expected 0.12 at 0.56, got ${JSON.stringify(first)}`);
  log.length = 0;
  au.makeRoom(2, 0.1, 0.6);
  const same = log.find(([k]) => k === 'to');
  assert.ok(same && same[2] === 0.6 && same[3] === 0.12, `expected 0.12 when cancelling equal level, got ${JSON.stringify(same)}`);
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
    ['pulseWave', WEAPON_SPECS.pulseWave.length, WEAPON_SPECS.pulseWave.db, (o) => pulseWave(o, SR, 157)],
    ['flameJet', WEAPON_SPECS.flameJet.length, WEAPON_SPECS.flameJet.db, (o) => flameJet(o, SR, 159)],
    ['oilTrail', WEAPON_SPECS.oilTrail.length, WEAPON_SPECS.oilTrail.db, (o) => oilTrail(o, SR, 163)],
    ['heatDump', WEAPON_SPECS.heatDump.length, WEAPON_SPECS.heatDump.db, (o) => heatDump(o, SR, 167)],
    ['jammer', WEAPON_SPECS.jammer.length, WEAPON_SPECS.jammer.db, (o) => jammer(o, SR, 173)],
    ['caseLid', WEAPON_SPECS.caseLid.length, WEAPON_SPECS.caseLid.db, (o) => caseLid(o, SR, 179)],
    ['caseTake', WEAPON_SPECS.caseTake.length, WEAPON_SPECS.caseTake.db, (o) => caseTake(o, SR, 211)],
    ['caseLeave', WEAPON_SPECS.caseLeave.length, WEAPON_SPECS.caseLeave.db, (o) => caseLeave(o, SR, 223)],
    ['uiMove', WEAPON_SPECS.uiMove.length, WEAPON_SPECS.uiMove.db, (o) => uiMove(o, SR, 271)],
    ['uiSelect', WEAPON_SPECS.uiSelect.length, WEAPON_SPECS.uiSelect.db, (o) => uiSelect(o, SR, 277)],
    ['uiBack', WEAPON_SPECS.uiBack.length, WEAPON_SPECS.uiBack.db, (o) => uiBack(o, SR, 281)],
    ['uiError', WEAPON_SPECS.uiError.length, WEAPON_SPECS.uiError.db, (o) => uiError(o, SR, 283)],
    ['cash', WEAPON_SPECS.cash.length, WEAPON_SPECS.cash.db, (o) => cash(o, SR, 293)],
    ['beepCount', WEAPON_SPECS.beepCount.length, WEAPON_SPECS.beepCount.db, (o) => beepCount(o, SR, 307)],
    ['beepGo', WEAPON_SPECS.beepGo.length, WEAPON_SPECS.beepGo.db, (o) => beepGo(o, SR, 311)],
    ['threatTick:0', WEAPON_SPECS.threatTick.length, WEAPON_SPECS.threatTick.db, (o) => threatTick(o, SR, 313, false)],
    ['threatTick:1', WEAPON_SPECS.threatTick.length, WEAPON_SPECS.threatTick.db, (o) => threatTick(o, SR, 317, true)],
    ['breakerWood', WEAPON_SPECS.breakerWood.length, WEAPON_SPECS.breakerWood.db, (o) => breakerWood(o, SR, 331)],
    ['breakerSteel', WEAPON_SPECS.breakerSteel.length, WEAPON_SPECS.breakerSteel.db, (o) => breakerSteel(o, SR, 337)],
    ['n2oOpen', WEAPON_SPECS.n2oOpen.length, WEAPON_SPECS.n2oOpen.db, (o) => n2oOpen(o, SR, 347)],
    ['n2oClose', WEAPON_SPECS.n2oClose.length, WEAPON_SPECS.n2oClose.db, (o) => n2oClose(o, SR, 349)],
    ['itemShield', WEAPON_SPECS.itemShield.length, WEAPON_SPECS.itemShield.db, (o) => itemShield(o, SR, 227)],
    ['itemPhoenix', WEAPON_SPECS.itemPhoenix.length, WEAPON_SPECS.itemPhoenix.db, (o) => itemPhoenix(o, SR, 229)],
    ['itemTireCrew', WEAPON_SPECS.itemTireCrew.length, WEAPON_SPECS.itemTireCrew.db, (o) => itemTireCrew(o, SR, 233)],
    ['itemDeflector', WEAPON_SPECS.itemDeflector.length, WEAPON_SPECS.itemDeflector.db, (o) => itemDeflector(o, SR, 239)],
    ['itemWelder', WEAPON_SPECS.itemWelder.length, WEAPON_SPECS.itemWelder.db, (o) => itemWelder(o, SR, 241)],
  ];
  for (let r = 0; r < 5; r++) {
    list.push([`caseCard:${r}`, WEAPON_SPECS.caseCard.length, WEAPON_SPECS.caseCard.db, (o) => caseCard(o, SR, 181 + r * 11, r)]);
    list.push([`caseRung:${r}`, WEAPON_SPECS.caseRung.length, RUNG_DB[r], (o) => caseRung(o, SR, 251 + r * 17, r)]);
    list.push([`caseLock:${r}`, lockLength(r), LOCK_DB[r], (o) => caseLock(o, SR, 263 + r * 19, r)]);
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

test('ladder rungs, locks, legacy replacements and mine dispatch match the spec', () => {
  const rungs = [0, 1, 2, 3, 4].map((r) => renderWeapon(SR, WEAPON_SPECS.caseRung.length, (o) => caseRung(o, SR, 251, r)));
  const locks = [0, 1, 2, 3, 4].map((r) => renderWeapon(SR, lockLength(r), (o) => caseLock(o, SR, 263, r)));
  for (let r = 1; r < 5; r++) {
    assert.ok(peakOf(rungs[r]) > peakOf(rungs[r - 1]), `rung louder at ${r}`);
    assert.ok(peakOf(locks[r]) > peakOf(locks[r - 1]), `lock louder at ${r}`);
    assert.ok(locks[r][0].length > locks[r - 1][0].length, `lock longer at ${r}`);
    assert.ok(tone(cut(rungs[r][0], 0.04, 0.2)) > tone(cut(rungs[r - 1][0], 0.04, 0.2)), `rung higher at ${r}`);
  }

  const sel = renderWeapon(SR, WEAPON_SPECS.uiSelect.length, (o) => uiSelect(o, SR, 277))[0];
  const back = renderWeapon(SR, WEAPON_SPECS.uiBack.length, (o) => uiBack(o, SR, 281))[0];
  assert.ok(tone(cut(sel, 0.05, 0.1)) > tone(cut(sel, 0, 0.03)), 'uiSelect steps up');
  assert.ok(tone(cut(back, 0.05, 0.1)) < tone(cut(back, 0, 0.03)), 'uiBack steps down');

  const coin = renderWeapon(SR, WEAPON_SPECS.cash.length, (o) => cash(o, SR, 293))[0];
  assert.ok(rms(cut(coin, 0.06, 0.1)) > rms(cut(coin, 0.045, 0.058)), 'cash strikes a second time at 60 ms');
  assert.ok(tone(coin) > 2500, 'cash rings bright');

  const bCount = renderWeapon(SR, WEAPON_SPECS.beepCount.length, (o) => beepCount(o, SR, 307))[0];
  const bGo = renderWeapon(SR, WEAPON_SPECS.beepGo.length, (o) => beepGo(o, SR, 311))[0];
  const bandPower = (/** @type {Float32Array} */ seg, /** @type {number} */ hz) => {
    let sum = 0;
    for (let k = -3; k <= 3; k++) {
      const f = hz * (1 + k * 0.01);
      const c = 2 * Math.cos((2 * Math.PI * f) / SR);
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < seg.length; i++) {
        const s0 = seg[i] + c * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      sum += Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2);
    }
    return Math.sqrt(sum);
  };
  const countSeg = cut(bCount, 0.03, 0.15);
  const goSeg = cut(bGo, 0.03, 0.15);
  assert.ok(bandPower(countSeg, 520) > bandPower(countSeg, 2080) * 4 && bandPower(countSeg, 1040) > bandPower(countSeg, 2080) * 2, 'beepCount peaks near 520/1040 Hz');
  assert.ok(bandPower(goSeg, 1040) > bandPower(goSeg, 520) * 4 && bandPower(goSeg, 2080) > bandPower(goSeg, 520) * 2, 'beepGo is an octave up at 1040/2080 Hz');
  assert.ok(rms(cut(bGo, 0.3, 0.48)) > rms(cut(bGo, 0.05, 0.15)) * 0.5, 'beepGo holds 500 ms');

  const tHi = renderWeapon(SR, WEAPON_SPECS.threatTick.length, (o) => threatTick(o, SR, 313, false))[0];
  const tLo = renderWeapon(SR, WEAPON_SPECS.threatTick.length, (o) => threatTick(o, SR, 313, true))[0];
  const tHiSeg = cut(tHi, 0.005, 0.04);
  const tLoSeg = cut(tLo, 0.005, 0.04);
  assert.ok(bandPower(tHiSeg, 1900) > bandPower(tHiSeg, 1425) * 3, 'threatTick high peaks near 1900 Hz');
  assert.ok(bandPower(tLoSeg, 1425) > bandPower(tLoSeg, 1900) * 3, 'threatTick low peaks a fourth lower near 1425 Hz');

  const wood = renderWeapon(SR, WEAPON_SPECS.breakerWood.length, (o) => breakerWood(o, SR, 331))[0];
  assert.ok(rms(cut(wood, 0.14, 0.19)) > rms(cut(wood, 0.09, 0.13)) * 2, 'breakerWood second knock');
  const steel = renderWeapon(SR, WEAPON_SPECS.breakerSteel.length, (o) => breakerSteel(o, SR, 337))[0];
  assert.ok(tone(cut(steel, 0.04, 0.15)) > tone(cut(steel, 0.35, 0.48)), 'breakerSteel groans downward');

  const nOpen = renderWeapon(SR, WEAPON_SPECS.n2oOpen.length, (o) => n2oOpen(o, SR, 347))[0];
  const nClose = renderWeapon(SR, WEAPON_SPECS.n2oClose.length, (o) => n2oClose(o, SR, 349))[0];
  assert.ok(rms(cut(nOpen, 0.01, 0.08)) > rms(cut(nOpen, 0.1, 0.12)) * 2, 'n2oOpen ends near 90 ms');
  assert.ok(rms(cut(nClose, 0.05, 0.2)) > 0.02, 'n2oClose sustains flutter to 300 ms');

  // Loudness parity through play() on a stub graph, boost included.
  const playGainOf = (/** @type {string} */ name, /** @type {number} */ loud, /** @type {boolean} */ ui) => {
    /** @type {{ gain: { value: number }, connect: (n: any) => any }[]} */
    const gains = [];
    const auStub = {
      loud,
      ctx: {
        createBufferSource: () => ({ buffer: null, playbackRate: { value: 1 }, connect: (/** @type {any} */ n) => n, start() {} }),
        createGain: () => { const n = { gain: { value: 1 }, connect: (/** @type {any} */ x) => x }; gains.push(n); return n; },
        createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, Q: { value: 0 }, connect: (/** @type {any} */ n) => n }),
      },
      bus: { ui: {}, view: {} },
      room: null,
      makeRoom() {},
    };
    const wsStub = Object.assign(Object.create(WeaponSounds.prototype), {
      au: auStub,
      g: (v = 0) => { const n = { gain: { value: v }, connect: (/** @type {any} */ x) => x }; gains.push(n); return n; },
      bq: () => ({ connect: (/** @type {any} */ n) => n }),
      bus: {},
      get: () => ({ duration: 1 }),
    });
    wsStub.play(name, 0, { ui });
    return gains[0].gain.value;
  };
  assert.ok(Math.abs(playGainOf('empDischarge', 0, false) - 10 ** (MIX.empDischarge[0] / 3 / 20)) < 1e-6);
  assert.ok(Math.abs(playGainOf('empDischarge', 1, false) - 10 ** (MIX.empDischarge[0] / 20)) < 1e-6);
  assert.ok(Math.abs(playGainOf('beepCount', 1, true) - 2 * 1.7 * 10 ** (MIX.beepCount[0] / 3 / 20)) < 1e-6);
  assert.ok(Math.abs(playGainOf('beepGo', 1, true) - 2 * 1.7 * 10 ** (MIX.beepGo[0] / 3 / 20)) < 1e-6);
  assert.ok(Math.abs(playGainOf('threatTick:0', 0, true) - 2 * 1.7 * 10 ** (MIX.threatTick[0] / 3 / 20)) < 1e-6);
  assert.ok(Math.abs(playGainOf('threatTick:0', 1, true) - 2 * 1.7 * 10 ** (MIX.threatTick[0] / 20)) < 1e-6);

  const oldBlipRms = (/** @type {number} */ gain, /** @type {number} */ dur, /** @type {number} */ win, /** @type {number} */ crest) => {
    const tau = dur / Math.log(gain / 0.0001);
    const e = (gain * gain / (crest * crest)) * (0.004 / 3 + tau / 2);
    return Math.sqrt(e / win);
  };
  const checkUiRms = (/** @type {string} */ name, /** @type {Float32Array} */ a, /** @type {number} */ oldRms, /** @type {string} */ label) => {
    const r = rms(a) * playGainOf(name, 0, true);
    const diffDb = 20 * Math.log10(r / oldRms);
    assert.ok(Math.abs(diffDb) <= 3.5, `${label}: ${diffDb.toFixed(2)} dB vs old (${r.toFixed(3)} vs ${oldRms.toFixed(3)})`);
  };
  checkUiRms('uiMove', renderWeapon(SR, WEAPON_SPECS.uiMove.length, (o) => uiMove(o, SR, 271))[0], oldBlipRms(0.32, 0.045, 0.06, 1), 'uiMove');
  checkUiRms('beepCount', renderWeapon(SR, WEAPON_SPECS.beepCount.length, (o) => beepCount(o, SR, 307))[0], oldBlipRms(0.5, 0.3, 0.22, Math.SQRT2), 'beepCount');
  checkUiRms('beepGo', renderWeapon(SR, WEAPON_SPECS.beepGo.length, (o) => beepGo(o, SR, 311))[0], oldBlipRms(0.5, 0.65, 0.58, Math.SQRT2), 'beepGo');
  checkUiRms('threatTick:0', renderWeapon(SR, WEAPON_SPECS.threatTick.length, (o) => threatTick(o, SR, 313, false))[0], oldBlipRms(0.28, 0.06, 0.065, 1), 'threatTick');

  /** @type {{ name: string, room?: number, ui?: boolean }[]} */
  const calls = [];
  /** @type {string[]} */
  const blasts = [];
  const ws = Object.assign(Object.create(WeaponSounds.prototype), {
    au: { damage: { blast: (/** @type {number} */ _d, /** @type {number} */ _p, /** @type {string} */ k) => blasts.push(k) } },
    play: (/** @type {string} */ name, /** @type {number} */ _t, /** @type {any} */ opts) => calls.push({ name, room: opts.room, ui: opts.ui }),
  });
  ws.draft('rung', 0, 2);
  ws.draft('lock', 0, 2);
  ws.draft('lock', 0, 4);
  ws.weapon('mine', 0, { d: 10 });
  assert.deepEqual(calls, [
    { name: 'caseRung:2', room: 0.08, ui: true },
    { name: 'caseLock:2', room: 0.08, ui: true },
    { name: 'caseLock:4', room: 0.5, ui: true },
  ]);
  assert.deepEqual(blasts, ['mine']);
});

test('without a page new audio entry points are safe no-ops', () => {
  audio.empLock(true, 0.9);
  audio.empLock(false, 0.9);
  for (const k of /** @type {const} */ (['emp', 'shockwave', 'mineDrop', 'mine', 'dump', 'oil', 'radio', 'ghost', 'pulse', 'jammer'])) audio.weapon(k);
  for (const k of /** @type {const} */ (['open', 'rung', 'lock', 'tick', 'take', 'leave', 'skip', 'street', 'tuned', 'works', 'prototype', 'blackline'])) audio.draft(k, undefined, 2);
  for (const k of /** @type {const} */ (['shield', 'phoenix', 'tireCrew', 'deflector', 'welder'])) audio.item(k);
  audio.blast(50, 0, 'tank', undefined, { seen: false });
  audio.blast(25, 0, 'car', undefined, { seen: true, town: true });
  audio.blast(15, 0, 'mine', undefined, { seen: true });
  audio.impact(10, { d: 40, seen: false });
  audio.breakerLand('sign', 60, undefined, false);
});
