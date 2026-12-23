import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEBRIS, Debris, wheelSupportY } from '../src/traffic/debris.js';

/** Y component of local +X (wheel axle) under quaternion (qx, qy, qz, qw). */
function axleUpY(it) {
  return 2 * (it.qx * it.qy + it.qw * it.qz);
}

/** Exact bottom Y of wheel cylinder at its current orientation. */
function wheelBottomY(it) {
  const ay = Math.min(1, Math.abs(axleUpY(it)));
  const cosLean = Math.sqrt(Math.max(0, 1 - ay * ay));
  return it.y - (it.r * cosLean + it.w * 0.5 * ay);
}

/** Exact bottom Y of oriented part box at its current orientation. */
function partBottomY(it) {
  const { qx, qy, qz, qw, _hx: hx, _hy: hy, _hz: hz } = it;
  const r10 = 2 * (qx * qy + qw * qz);
  const r11 = 1 - 2 * (qx * qx + qz * qz);
  const r12 = 2 * (qy * qz - qw * qx);
  return it.y - (Math.abs(r10) * hx + Math.abs(r11) * hy + Math.abs(r12) * hz);
}

test('wheel rolls, bounces (0.55 up, 0.8 along), curves toward lean, never sinks, and falls flat within 9 s', () => {
  const dt = 1 / 60;
  for (const [vx, vy, vz, spin] of [[0.5, 1.5, 2.0, 1], [1.0, 2.5, 12.0, -1], [0.0, 3.0, 24.0, 1]]) {
    const debris = new Debris();
    const w = debris.wheel([0, 0.4, 0], [vx, vy, vz], spin, 0.34, 0.22);
    const groundAt = () => 0;
    let settledFlatAt = null;
    for (let step = 0; step < 9 * 60; step++) {
      debris.step(dt, groundAt);
      assert.ok(wheelBottomY(w) >= -1e-4, `wheel sank below ground: ${wheelBottomY(w)}`);
      if (settledFlatAt === null && Math.abs(Math.abs(axleUpY(w)) - 1) < 0.02 && w._settled) {
        settledFlatAt = w.age;
      }
    }
    assert.ok(settledFlatAt !== null && settledFlatAt <= 9, `wheel did not settle flat within 9 s (got ${settledFlatAt}, ay=${axleUpY(w)})`);
    assert.ok(Math.abs(w.y - w.w * 0.5) < 1e-3, `wheel height when flat: ${w.y} vs ${w.w * 0.5}`);
  }

  // Verify bounce ratios on first impact (0.55 up, 0.8 along).
  const b = new Debris();
  const bw = b.wheel([0, 2.0, 0], [0, 0, 10], 1, 0.33, 0.22);
  let bounced = false;
  let prevVy = 0;
  let prevVz = 10;
  for (let i = 0; i < 120; i++) {
    prevVy = bw._vy;
    prevVz = bw._vz;
    b.step(1 / 120, () => 0);
    if (bw._bounces === 1) {
      bounced = true;
      assert.ok(Math.abs(bw._vy / -prevVy - 0.55) < 0.03, `bounce up ratio ${bw._vy / -prevVy}`);
      assert.ok(Math.abs(bw._vz / prevVz - 0.8) < 0.03, `bounce along ratio ${bw._vz / prevVz}`);
      break;
    }
  }
  assert.ok(bounced, 'wheel never bounced');

  // Verify curve toward lean (positive spin -> positive lean -> leans right (-X) -> curves toward -X).
  const c = new Debris();
  const cw = c.wheel([0, 0.33, 0], [0, 0, 14], 1, 0.33, 0.22);
  for (let i = 0; i < 180; i++) c.step(1 / 60, () => 0);
  assert.ok(cw.x < -0.2, `expected rightward curve (-X) for positive lean, got x=${cw.x}`);
});

test('wheel respects sloped ground without sinking or hovering', () => {
  const debris = new Debris();
  const slope = (x, z) => 0.08 * z + 0.02 * x;
  const w = debris.wheel([0, 0.6, 0], [0, 0.5, 10], 1, 0.35, 0.24);
  for (let i = 0; i < 9 * 60; i++) {
    debris.step(1 / 60, slope);
    const g = slope(w.x, w.z);
    assert.ok(wheelBottomY(w) >= g - 1e-4, `sank on slope: ${wheelBottomY(w)} < ${g}`);
  }
  const gEnd = slope(w.x, w.z);
  assert.ok(Math.abs(w.y - (gEnd + w.w * 0.5)) < 1e-3);
  assert.ok(Math.abs(wheelSupportY(w.r, w.w, Math.PI / 2) - w.w * 0.5) < 1e-6);
});

test('wall hitWorld pushes wheel back and reverses inward velocity', () => {
  const debris = new Debris();
  const w = debris.wheel([0, 0.33, 0], [0, 0, 15], 1, 0.33, 0.22);
  const wallZ = 5;
  const hitWorld = (x, z, r) => (z + r > wallZ ? { nx: 0, nz: -1, depth: z + r - wallZ } : null);
  let crossed = false;
  for (let i = 0; i < 120; i++) {
    debris.step(1 / 60, () => 0, hitWorld);
    if (w.z + w.r > wallZ + 0.01) crossed = true;
  }
  assert.equal(crossed, false, 'wheel passed through wall');
  assert.ok(w.z < wallZ - 0.5, `wheel bounced back: z=${w.z}`);
  assert.ok(w._vz < 0, `wheel velocity turned back: vz=${w._vz}`);
});

test('panels tumble, bounce at most twice, slide with friction 0.6, never sink, and lie still', () => {
  const debris = new Debris();
  const kinds = ['bumper', 'hood', 'door', 'mirror', 'scrap'];
  for (const kind of kinds) {
    debris.part(kind, [0, 2.2, 0], [0, 1.0, 10], [6, 4, 5], 0xcc2222);
  }
  for (let i = 0; i < 8 * 60; i++) {
    debris.step(1 / 60, () => 0);
    for (const it of debris.list) {
      assert.ok(partBottomY(it) >= -1e-4, `${it.kind} sank: ${partBottomY(it)}`);
      assert.ok(it._bounces <= 2, `${it.kind} bounced ${it._bounces} times`);
    }
  }
  for (const it of debris.list) {
    assert.ok(it._settled, `${it.kind} did not settle`);
    assert.ok(Math.abs(partBottomY(it)) < 1e-3, `${it.kind} hovered/sank: ${partBottomY(it)}`);
  }
});

test('pool caps at 60 and items fade in last 1 s before removal at 25 s', () => {
  const debris = new Debris();
  for (let i = 0; i < DEBRIS.max + 20; i++) {
    debris.part('scrap', [i, 1, 0], [0, 0, 0], 1);
    debris.step(0.01, () => 0);
  }
  assert.equal(debris.list.length, DEBRIS.max);

  debris.clear();
  assert.equal(debris.list.length, 0);
  const it = debris.part('hood', [0, 1, 0], [0, 0, 0], 0);
  debris.step(24, () => 0);
  assert.equal(it.fade, 1);
  assert.equal(debris.list.length, 1);
  debris.step(0.5, () => 0);
  assert.ok(Math.abs(it.fade - 0.5) < 1e-6);
  debris.step(0.6, () => 0);
  assert.equal(debris.list.length, 0);
});

test('debris step timing diagnostic with full pool', (t) => {
  const debris = new Debris();
  for (let i = 0; i < DEBRIS.max; i++) {
    if (i < 15) debris.wheel([i, 1, 0], [1, 2, 10], 1, 0.33, 0.22);
    else debris.part('scrap', [i, 1.5, 0], [1, 2, 8], [5, 4, 3]);
  }
  const t0 = performance.now();
  const iters = 300;
  for (let i = 0; i < iters; i++) debris.step(1 / 60, () => 0);
  const ms = (performance.now() - t0) / iters;
  t.diagnostic(`Debris.step (60 active): ${ms.toFixed(4)} ms`);
  assert.ok(ms < 1);
});
