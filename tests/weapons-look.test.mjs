import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FX,
  HUD,
  STALL_PATTERN,
  armedTagAlpha,
  blinkOn,
  chargeBarStates,
  empBoltActive,
  empBoltEpoch,
  hashSigned,
  jammerFlickerAlpha,
  mineBlinkHz,
  pickEarnReason,
  reticleSize,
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

test('a mine blinks faster the nearer a car comes, EMP epochs, stall frames and the fixed flicker pattern', () => {
  const { slow, fast, from } = FX.mine.blink;
  assert.equal(mineBlinkHz(Infinity), slow);
  assert.equal(mineBlinkHz(from), slow);
  near(mineBlinkHz(FX.mine.triggerRadius), fast, 1e-6);
  assert.equal(mineBlinkHz(0), fast);
  for (let d = 1; d < 60; d++) assert.ok(mineBlinkHz(d) >= mineBlinkHz(d + 1));
  assert.ok(mineBlinkHz(12) > 3 * slow, 'soon enough to be seen');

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
  assert.equal(FX.mine.racerColor, 0xb060ff);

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

test('the jammer flickers faint green', () => {
  const fa = jammerFlickerAlpha(0.25);
  assert.ok(fa > 0 && fa <= FX.jammer.flickerAlpha);
});
