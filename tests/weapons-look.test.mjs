import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FX,
  HUD,
  STALL_PATTERN,
  armedTagAlpha,
  blinkOn,
  chargeBarStates,
  chargeBlink,
  chargeState,
  easeOutCubic,
  empBoltActive,
  empBoltEpoch,
  hashSigned,
  jammerFlickerAlpha,
  jammerWaveState,
  mineDomeState,
  mineLampOn,
  pickEarnReason,
  reticleSize,
  shockwaveState,
  stallArcEpoch,
  stallArcVisible,
  stallOpacity,
  threatBlinkHz,
  threatInsetPx,
  threatLabel,
  tileCooldownFrac,
} from '../src/weapons/look.js';

function near(a, b, tol = 1e-6, msg = '') {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
}

test('shockwave ring grows with ease-out cubic for player and Rhino', () => {
  const p0 = shockwaveState(0, 'player');
  near(p0.radius, 1.5, 1e-6, 'player start radius');
  near(p0.wallRadius, 1.5 * 0.7, 1e-6, 'wall start radius');
  near(p0.band, 2.2, 1e-6, 'start band');
  near(p0.alpha, 0.85, 1e-6, 'start alpha');
  assert.equal(p0.done, false);

  const midT = 0.5;
  const pMid = shockwaveState(FX.shockwave.life * midT, 'player');
  near(easeOutCubic(midT), 0.875, 1e-6, 'easeOutCubic(0.5)');
  near(pMid.radius, 1.5 + (22 - 1.5) * 0.875, 1e-6, 'player mid radius');
  near(pMid.wallRadius, pMid.radius * 0.7, 1e-6, 'wall mid radius');
  near(pMid.band, 1.3, 1e-6, 'mid band');
  near(pMid.alpha, 0.425, 1e-6, 'mid alpha');

  const pEnd = shockwaveState(FX.shockwave.life, 'player');
  near(pEnd.radius, 22, 1e-6, 'player end radius');
  near(pEnd.band, 0.4, 1e-6, 'end band');
  near(pEnd.alpha, 0, 1e-6, 'end alpha');
  assert.equal(pEnd.done, true);

  const rEnd = shockwaveState(FX.shockwave.life, 'police');
  near(rEnd.radius, 12, 1e-6, 'rhino end radius');
  near(rEnd.wallRadius, 8.4, 1e-6, 'rhino wall end radius');
  assert.equal(rEnd.done, true);
});

test('charge ring shrinks from 5 to 1.5 and blinks 10 Hz then 20 Hz in last 0.25 s', () => {
  const c0 = chargeState(0);
  near(c0.radius, 5, 1e-6);
  assert.equal(c0.hz, 10);
  assert.equal(c0.on, true);
  assert.equal(chargeBlink(0.05), false);
  assert.equal(chargeBlink(0.1), true);
  assert.equal(chargeBlink(0.44), true);

  const cFast = chargeState(0.45);
  assert.equal(cFast.hz, 20);
  assert.equal(chargeBlink(0.45), false);
  assert.equal(chargeBlink(0.475), true);
  assert.equal(chargeBlink(0.5), false);

  const cEnd = chargeState(0.7);
  near(cEnd.radius, 1.5, 1e-6);
  assert.equal(cEnd.done, true);
  assert.equal(cEnd.on, false);
});

test('mine lamp, dome, emp epochs, stall frames and fixed flicker pattern', () => {
  assert.equal(mineLampOn(0.02, false), false);
  assert.equal(mineLampOn(0.0, true), true);
  assert.equal(mineLampOn(0.09, true), true);
  assert.equal(mineLampOn(0.1, true), false);
  assert.equal(mineLampOn(0.49, true), false);
  assert.equal(mineLampOn(0.5, true), true);
  assert.equal(mineLampOn(0.6, true), false);

  const d0 = mineDomeState(0);
  near(d0.radius, 0.6, 1e-6);
  near(d0.alpha, 1, 1e-6);
  const dEnd = mineDomeState(0.3);
  near(dEnd.radius, 6, 1e-6);
  near(dEnd.alpha, 0, 1e-6);
  assert.equal(dEnd.done, true);

  assert.equal(empBoltActive(0), true);
  assert.equal(empBoltActive(0.27), true);
  assert.equal(empBoltActive(0.28), false);
  assert.equal(empBoltEpoch(0.03), 0);
  assert.equal(empBoltEpoch(0.04), 1);
  assert.equal(stallArcEpoch(0.06), 0);
  assert.equal(stallArcEpoch(0.07), 1);
  assert.equal(stallArcVisible(0), true);
  assert.equal(stallArcVisible(1), false);
  assert.equal(stallArcVisible(2), true);

  for (const op of STALL_PATTERN) {
    assert.ok(op >= 0.25 && op <= 1, `stall opacity ${op} out of [0.25, 1]`);
  }
  assert.equal(stallOpacity(0), STALL_PATTERN[0]);
  assert.equal(stallOpacity(1 / HUD.stallFlickerHz), STALL_PATTERN[1]);
  assert.equal(stallOpacity(STALL_PATTERN.length / HUD.stallFlickerHz), STALL_PATTERN[0]);
  assert.equal(stallOpacity(0.123), stallOpacity(0.123));

  assert.equal(blinkOn(0, 8), true);
  assert.equal(blinkOn(1 / 16, 8), false);
  assert.ok(hashSigned(42) >= -1 && hashSigned(42) < 1);
  assert.equal(hashSigned(42), hashSigned(42));
});

test('HUD sizing, threat ramp, charge bars and cooldown helpers', () => {
  near(reticleSize(0), 90, 1e-6);
  near(reticleSize(0.5), 62, 1e-6);
  near(reticleSize(1), 34, 1e-6);

  near(threatBlinkHz(0), 4, 1e-6);
  near(threatBlinkHz(1), 10, 1e-6);
  near(threatInsetPx(0), 0, 1e-6);
  near(threatInsetPx(0.5), 20, 1e-6);
  near(threatInsetPx(1), 40, 1e-6);

  near(tileCooldownFrac(0, 1.5), 0, 1e-6);
  near(tileCooldownFrac(0.75, 1.5), 0.5, 1e-6);
  near(tileCooldownFrac(2, 1.5), 1, 1e-6);

  const bars = chargeBarStates(1.4);
  near(bars[0].fill, 1, 1e-6);
  assert.equal(bars[0].full, true);
  near(bars[1].fill, 0.4, 1e-6);
  assert.equal(bars[1].full, false);
  near(bars[2].fill, 0, 1e-6);
  assert.equal(bars[2].full, false);
});

test('pickEarnReason chooses best allowed reason and ignores drift', () => {
  assert.equal(pickEarnReason([]), null);
  assert.equal(pickEarnReason(null), null);
  assert.equal(pickEarnReason(['drift']), null);
  assert.equal(pickEarnReason([{ kind: 'drift', amount: 0.2 }]), null);
  assert.equal(pickEarnReason([{ kind: 'speed', amount: 0 }]), null);
  assert.equal(pickEarnReason([{ kind: 'speed', amount: 0.02 }]), 'SPEED');
  assert.equal(pickEarnReason([{ kind: 'speed', amount: 0.04 }, { kind: 'oncoming', amount: 0.05 }]), 'ONCOMING');
  assert.equal(pickEarnReason([{ kind: 'oncoming', amount: 0.05 }, { kind: 'draft', amount: 0.04 }]), 'DRAFT');
  assert.equal(pickEarnReason([{ kind: 'draft', amount: 0.04 }, { kind: 'hit', amount: 0.04 }]), 'HIT');
  assert.equal(pickEarnReason([{ kind: 'hit', amount: 0.15 }, { kind: 'takedown', amount: 0.3 }, { kind: 'drift', amount: 1 }]), 'TAKEDOWN');
});

test('racer visual curves, threat labels, fire timings and armed tag alpha match the brief', () => {
  near(HUD.fireFlashTime, 0.12, 1e-6);
  assert.equal(HUD.fireJumpPx, 3);
  assert.equal(FX.emp.racerColor, 0xb060ff);
  assert.equal(FX.shockwave.racerColor, 0xb060ff);
  assert.equal(FX.mine.racerColor, 0xb060ff);
  near(shockwaveState(FX.shockwave.life, 'racer').radius, 12, 1e-6);
  assert.equal(chargeState(0.6, 'racer').done, true);
  assert.equal(chargeState(0.4, 'racer').hz, 20);

  assert.equal(threatLabel({ kind: 'emp', by: 'police' }), 'POLICE EMP');
  assert.equal(threatLabel({ kind: 'emp', by: 'racer' }), 'RACER EMP');
  assert.equal(threatLabel({ kind: 'shockwave', by: 'police' }), 'SHOCKWAVE');
  assert.equal(threatLabel({ kind: 'shockwave', by: 'racer' }), 'SHOCKWAVE');

  near(armedTagAlpha(30), 1, 1e-6);
  near(armedTagAlpha(50), 1, 1e-6);
  near(armedTagAlpha(60), 0.5, 1e-6);
  near(armedTagAlpha(70), 0, 1e-6);
  near(armedTagAlpha(80), 0, 1e-6);
});

test('jammer static wave expands once and flicker stays faint green', () => {
  const j0 = jammerWaveState(0);
  near(j0.radius, FX.jammer.startRadius, 1e-6);
  assert.equal(j0.done, false);
  assert.ok(j0.alpha > 0 && j0.alpha <= FX.jammer.alphaStart);
  const jEnd = jammerWaveState(FX.jammer.life);
  near(jEnd.radius, FX.jammer.endRadius, 1e-6);
  assert.equal(jEnd.done, true);
  assert.equal(jEnd.alpha, 0);
  const fa = jammerFlickerAlpha(0.25);
  assert.ok(fa > 0 && fa <= FX.jammer.flickerAlpha);
});
