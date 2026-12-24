/** The HUD's squares (`src/ui/pixel-hud.js`). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hudBacking, hudCell, pixelFilter } from '../src/ui/pixel-hud.js';
import { pixelScale } from '../src/render/resolution.js';

test("the HUD's squares are finer than the world's and never vanish", () => {
  for (const lines of [720, 900, 1080, 1350, 1440, 2160]) {
    const cell = hudCell(lines);
    assert.ok(cell >= 2 && (cell < pixelScale(lines) || pixelScale(lines) === 2), `${cell} of ${pixelScale(lines)} at ${lines} lines`);
  }
  assert.equal(hudBacking(300, 1.25), 375, 'off, a canvas is as sharp as the screen');
});

test('the filter fills every pixel of a square once', () => {
  for (const [cell, dpr] of [[2, 1], [2, 1.25], [3, 2]]) {
    const svg = pixelFilter(cell, dpr);
    const moved = [...svg.matchAll(/<feOffset in="dots" dx="([-\d.]+)" dy="([-\d.]+)"/g)].map(([, x, y]) => `${Math.round(Number(x) * dpr)},${Math.round(Number(y) * dpr)}`);
    const all = new Set([...moved, '0,0']);
    assert.equal(all.size, cell * cell);
    assert.equal(moved.length, cell * cell - 1, 'none twice');
    assert.equal(svg.match(/<feMergeNode/g)?.length, cell * cell);
  }
});
