import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR_LINES, MIN_LINES, PIXEL_LINES, RENDER_CHOICES, farScale, pixelScale, renderLines, savedChoice } from '../src/render/resolution.js';

test('constants match the resolution rules', () => {
  assert.equal(MIN_LINES, 720);
  assert.equal(PIXEL_LINES, 360);
  assert.deepEqual(RENDER_CHOICES, ['native', 1080, 720]);
});

test('renderLines resolves native, caps, scaling and minimum height', () => {
  assert.equal(renderLines('native', 1080, 1), 1080);
  assert.equal(renderLines('native', 1440, 1), 1440);
  assert.equal(renderLines('native', 720, 1.5), 1080);
  assert.equal(renderLines('native', 600, 1), 720);
  assert.equal(renderLines(1080, 900, 1), 900);
  assert.equal(renderLines(1080, 1440, 1), 1080);
  assert.equal(renderLines(720, 1080, 1), 720);
  assert.equal(renderLines(1080, 720, 1), 720);
  assert.equal(renderLines(1080, 600, 1), 720);
});

test('savedChoice falls back to native for every old saved height and invalid value', () => {
  for (const old of [240, 360, 480, 600, 0, -1, null, undefined, '480', '1080', 'auto']) {
    assert.equal(savedChoice(old), 'native', `expected native for ${String(old)}`);
  }
  assert.equal(savedChoice('native'), 'native');
  assert.equal(savedChoice(1080), 1080);
  assert.equal(savedChoice(720), 720);
});

test('the pixel picture has whole square pixels and 300 to 450 lines on every screen from 600 lines up', () => {
  assert.equal(pixelScale(720), 2);
  assert.equal(pixelScale(1080), 3);
  assert.equal(pixelScale(1440), 4);
  assert.equal(pixelScale(2160), 6);
  for (let h = 600; h <= 2400; h++) {
    const k = pixelScale(h);
    assert.ok(Number.isInteger(k) && h / k >= 300 && h / k <= 450, `${h} lines at ${k}`);
  }
  assert.equal(pixelScale(1), 1);
});

test('the distance has smaller squares than what is near, and at least 540 lines where the canvas has them', () => {
  assert.deepEqual([720, 1080, 1440, 2160].map(farScale), [1, 2, 2, 4]);
  for (let h = 600; h <= 2400; h++) {
    const k = farScale(h);
    assert.ok(Number.isInteger(k) && k >= 1 && k < pixelScale(h), `${h} lines at ${k}`);
    assert.ok(h / k >= FAR_LINES, `${h} lines at ${k}`);
  }
  assert.equal(farScale(1), 1);
});
