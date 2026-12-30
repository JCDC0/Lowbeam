import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FX,
  HUD,
  STALL_PATTERN,
  armedTagAlpha,
  blinkOn,
  chargeBarStates,
  crawlPower,
  filamentAt,
  hashSigned,
  jammerFlickerAlpha,
  mineBlinkHz,
  pickEarnReason,
  reticleSize,
  ringReachTime,
  stallOpacity,
  staticRingAt,
  threatBlinkHz,
  threatInsetPx,
  threatLabel,
  tileCooldownFrac,
} from '../src/weapons/look.js';

function near(a, b, tol = 1e-6, msg = '') {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
}

test('a mine blinks faster the nearer a car comes, and the fixed flicker pattern', () => {
  const { slow, fast, from } = FX.mine.blink;
  assert.equal(mineBlinkHz(Infinity), slow);
  assert.equal(mineBlinkHz(from), slow);
  near(mineBlinkHz(FX.mine.triggerRadius), fast, 1e-6);
  assert.equal(mineBlinkHz(0), fast);
  for (let d = 1; d < 60; d++) assert.ok(mineBlinkHz(d) >= mineBlinkHz(d + 1));
  assert.ok(mineBlinkHz(12) > 3 * slow, 'soon enough to be seen');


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

test('an EMP runs to its target, stands there whole for a moment and is gone', () => {
  const { fly, stand, fade } = FX.emp;
  assert.equal(filamentAt(-0.1, 0), 0);
  assert.equal(filamentAt(fly / 2, 0.9), 0, 'not there yet');
  assert.ok(filamentAt(fly / 2, 0.45) > filamentAt(fly / 2, 0.1), 'brightest at its head');
  for (const t of [0, 0.5, 1]) assert.equal(filamentAt(fly + stand / 2, t), 1);
  near(filamentAt(fly + stand + fade, 0.5), 0);
});

test('every arc crawls right after the hit, then now one and now another, until the car drives again', () => {
  for (let k = 0; k < FX.crawl.arcs; k++) assert.ok(crawlPower(0.1, 2, k, 5) > 0.9);
  let on = 0;
  for (let seed = 0; seed < 400; seed++) on += crawlPower(1.5, 2, 1, seed) > 0 ? 1 : 0;
  assert.ok(on > 60 && on < 340, String(on));
  assert.equal(crawlPower(2, 2, 0, 5), 0);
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
  assert.equal(threatLabel({ kind: 'burst', by: 'police' }), 'POLICE EMP');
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

test('the EMP static ring expands to spreadRange, fades cleanly, and times reached cars', () => {
  assert.equal(FX.staticRing.warpScale, 0.6);
  const life = FX.staticRing.life;
  const radius = 19;
  assert.deepEqual(staticRingAt(-0.1, life, radius), { r: 0, power: 0 });
  assert.deepEqual(staticRingAt(life, life, radius), { r: 0, power: 0 });
  const start = staticRingAt(0, life, radius);
  assert.ok(start.r >= 2 && start.r < radius && start.power === 1);
  let prevR = start.r;
  let prevP = start.power;
  for (let i = 1; i < 20; i++) {
    const s = staticRingAt((i / 20) * life, life, radius);
    assert.ok(s.r >= prevR && s.r <= radius);
    assert.ok(s.power <= prevP && s.power > 0);
    prevR = s.r;
    prevP = s.power;
  }
  assert.ok(prevR > radius * 0.9);
  assert.equal(ringReachTime(0, radius, life), 0);
  const tHalf = ringReachTime(radius * 0.5, radius, life);
  near(staticRingAt(tHalf, life, radius).r, radius * 0.5, 1e-4);
  assert.ok(ringReachTime(radius, radius, life) > tHalf && ringReachTime(radius, radius, life) < life);
});
