import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_LINES, PSX_LINES, RENDER_CHOICES, psxCell, renderLines, savedChoice } from '../src/render/resolution.js';

test('constants match the resolution rules', () => {
  assert.equal(MIN_LINES, 720);
  assert.equal(PSX_LINES, 480);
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

test('psxCell scales the PS1 grid cell across common heights', () => {
  assert.equal(psxCell(720), 2);
  assert.equal(psxCell(1080), 2);
  assert.equal(psxCell(1440), 3);
  const c2160 = psxCell(2160);
  assert.ok(c2160 === 4 || c2160 === 5, `expected 4 or 5 at 2160, got ${c2160}`);
});
