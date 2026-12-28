import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../src/core/store.js';
import { speedFx, fxOn, setFx, SCREEN_FX, VIGNETTE_KMH, BLUR_KMH, NITROUS_BLUR } from '../src/ui/screen-fx.js';

test('the vignette and the blur are nothing when slow, full when fast, smooth between and boosted by nitrous', () => {
  const on = { vignette: true, blur: true };
  assert.deepEqual(VIGNETTE_KMH, [90, 230]);
  assert.deepEqual(BLUR_KMH, [120, 260]);
  assert.equal(NITROUS_BLUR, 1.5);
  assert.deepEqual(speedFx(60, on), { vignette: 0, blur: 0 });
  assert.equal(speedFx(120, on, true).blur, 0, 'no blur at or below 120 km/h even with nitrous');
  assert.equal(speedFx(VIGNETTE_KMH[1] + 10, on).vignette, 1);
  assert.equal(speedFx(BLUR_KMH[1] + 10, on).blur, 1);
  assert.equal(speedFx(BLUR_KMH[1] + 10, on, true).blur, 1.5, 'nitrous multiplies full blur by 1.5');
  assert.equal(speedFx(190, on).blur, 0.5);
  assert.equal(speedFx(190, on, true).blur, 0.75);
  let last = 0;
  let lastBlur = 0;
  for (let k = 100; k <= 320; k += 5) {
    const fx = speedFx(k, on);
    assert.ok(fx.vignette >= last && fx.vignette - last < 0.12, `the vignette climbs smoothly at ${k}`);
    assert.ok(fx.blur >= lastBlur && fx.blur - lastBlur < 0.12, `the blur climbs smoothly at ${k}`);
    assert.equal(speedFx(k, on, true).blur, fx.blur * 1.5, `nitrous scales blur at ${k}`);
    last = fx.vignette;
    lastBlur = fx.blur;
  }
  assert.deepEqual(speedFx(300, { vignette: false, blur: false }, true), { vignette: 0, blur: 0 }, 'off is off');
});

test('screen effects keep their defaults and toggle', () => {
  assert.deepEqual(SCREEN_FX, ['vignette', 'blur', 'pixels', 'glow', 'lens', 'bow', 'sway', 'motion', 'takedown', 'crash', 'air', 'shadows', 'warp']);
  assert.equal(fxOn('lens'), true);
  assert.equal(fxOn('vignette'), true);
  assert.equal(fxOn('blur'), true);
  assert.equal(fxOn('pixels'), true);
  assert.equal(fxOn('glow'), true);
  assert.equal(fxOn('bow'), true);
  assert.equal(fxOn('sway'), true);
  assert.equal(fxOn('warp'), true);
  setFx('blur', false);
  assert.equal(fxOn('blur'), false);
  setFx('blur');
  assert.equal(fxOn('blur'), true);
  store.set('fxPsx', false);
  assert.equal(fxOn('pixels'), true, 'a save from before the pixel picture gets the new default');
  setFx('pixels', false);
  assert.equal(fxOn('pixels'), false);
  setFx('pixels');
  assert.equal(fxOn('pixels'), true);
  setFx('glow', false);
  assert.equal(fxOn('glow'), false);
  setFx('glow');
  assert.equal(fxOn('glow'), true);
  setFx('bow', false);
  assert.equal(fxOn('bow'), false);
  setFx('bow');
  assert.equal(fxOn('bow'), true);
  setFx('sway', false);
  assert.equal(fxOn('sway'), false);
  setFx('sway');
  assert.equal(fxOn('sway'), true);
  setFx('warp', false);
  assert.equal(fxOn('warp'), false);
  setFx('warp');
  assert.equal(fxOn('warp'), true);
});
