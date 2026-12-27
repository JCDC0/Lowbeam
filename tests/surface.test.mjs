import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SURFACE, surfaceTexels } from '../src/render/surface.js';

test('the surface tile has four materials that show and leave the colors of the game as they are', () => {
  const px = surfaceTexels();
  const n = SURFACE.size;
  assert.ok(n >= 32 && px.length === n * n * 4);
  for (let c = 0; c < 4; c++) {
    let sum = 0;
    let far = 0;
    for (let i = c; i < px.length; i += 4) {
      sum += px[i];
      far += (px[i] - 128) ** 2;
    }
    const mean = sum / (n * n);
    const spread = Math.sqrt(far / (n * n));
    assert.ok(Math.abs(mean - 127.5) < 3, `material ${c} changes the brightness: ${mean.toFixed(1)}`);
    assert.ok(spread > 10 && spread < 50, `material ${c} spreads by ${spread.toFixed(1)}`);
    // The tile lies side by side with itself: its edge texels differ no more than neighbors do.
    let edge = 0;
    let inner = 0;
    for (let y = 0; y < n; y++) {
      edge += Math.abs(px[(y * n) * 4 + c] - px[(y * n + n - 1) * 4 + c]);
      for (let x = 1; x < n; x += 17) inner = Math.max(inner, Math.abs(px[(y * n + x) * 4 + c] - px[(y * n + x - 1) * 4 + c]));
    }
    assert.ok(edge / n < inner, `material ${c} has a seam`);
  }
});
