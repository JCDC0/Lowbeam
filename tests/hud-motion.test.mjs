import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HudMotion,
  LAG_MAX_PX,
  LAG_MAX_DEG,
  TURN_MAX_PX,
  HIT_PX,
  HIT_DEG,
  HIT_SCALE,
  ROUGH_PX,
} from '../src/ui/hud-motion.js';

const PARTS = /** @type {const} */ (['cluster', 'map', 'rest']);

test('at rest everything is exactly zero and scale is 1', () => {
  const m = new HudMotion();
  for (let i = 0; i < 60; i++) {
    m.step(1 / 60, { lat: 0, long: 0, hit: 0, rough: 0, speed: 0 });
  }
  for (const part of PARTS) {
    assert.deepEqual(m.get(part), { x: 0, y: 0, roll: 0, scale: 1 });
  }
});

test('a steady 1 g acceleration settles at the target per part', () => {
  const mHalf = new HudMotion();
  for (let i = 0; i < 240; i++) {
    mHalf.step(1 / 60, { lat: 0.5, long: 0, hit: 0, rough: 0, speed: 20 });
  }
  const cHalf = mHalf.get('cluster');
  const mapHalf = mHalf.get('map');
  const rHalf = mHalf.get('rest');
  assert.ok(Math.abs(cHalf.x - -4.5) < 0.05, `cluster x=${cHalf.x}`);
  assert.ok(Math.abs(cHalf.y) < 0.05, `cluster y=${cHalf.y}`);
  assert.ok(Math.abs(cHalf.roll - -0.55) < 0.02, `cluster roll=${cHalf.roll}`);
  assert.equal(cHalf.scale, 1);
  assert.ok(Math.abs(mapHalf.x - -4.5 * 0.85) < 0.05, `map x=${mapHalf.x}`);
  assert.ok(Math.abs(rHalf.x - -4.5 * 0.35) < 0.05, `rest x=${rHalf.x}`);

  const mLat = new HudMotion();
  for (let i = 0; i < 240; i++) {
    mLat.step(1 / 60, { lat: 1, long: 0, hit: 0, rough: 0, speed: 20 });
  }
  const cLat = mLat.get('cluster');
  const mapLat = mLat.get('map');
  const rLat = mLat.get('rest');
  const trembleAt1g = TURN_MAX_PX * ((1 - 0.8) / (1.4 - 0.8));
  assert.ok(Math.abs(cLat.x - -9) <= trembleAt1g + 0.05, `cluster x=${cLat.x}`);
  assert.ok(Math.abs(cLat.y) <= trembleAt1g + 0.05, `cluster y=${cLat.y}`);
  assert.ok(Math.abs(cLat.roll - -1.1) < 0.02, `cluster roll=${cLat.roll}`);
  assert.equal(cLat.scale, 1);
  assert.ok(Math.abs(mapLat.x - -9 * 0.85) <= trembleAt1g + 0.05, `map x=${mapLat.x}`);
  assert.ok(Math.abs(rLat.x - -9 * 0.35) < 0.05, `rest x=${rLat.x}`);

  const mLong = new HudMotion();
  for (let i = 0; i < 240; i++) {
    mLong.step(1 / 60, { lat: 0, long: 1, hit: 0, rough: 0, speed: 20 });
  }
  const cLong = mLong.get('cluster');
  assert.ok(Math.abs(cLong.x) < 0.05, `cluster x=${cLong.x}`);
  assert.ok(Math.abs(cLong.y - 6) < 0.05, `cluster y=${cLong.y}`);
  assert.ok(Math.abs(cLong.roll) < 0.02, `cluster roll=${cLong.roll}`);
});

test('a hit of 10 m/s moves the cluster over 6 px and settles under 0.3 px after 1.2 s', () => {
  const m = new HudMotion();
  m.step(1 / 60, { lat: 0, long: 0, hit: 10, rough: 0, speed: 20 });
  const c0 = m.get('cluster');
  const map0 = m.get('map');
  const r0 = m.get('rest');
  const d0 = Math.hypot(c0.x, c0.y);
  assert.ok(d0 > 6, `initial hit cluster offset ${d0}`);
  assert.ok(Math.abs(Math.hypot(map0.x, map0.y) - d0) < 1e-6, 'map takes full hit amplitude');
  assert.ok(Math.abs(Math.hypot(r0.x, r0.y) - d0 * 0.4) < 1e-6, 'rest takes 0.4 hit amplitude');
  assert.ok(c0.scale > 1.03 && c0.scale < 1.05, `scale punch ${c0.scale}`);
  assert.ok(Math.hypot(c0.x - map0.x, c0.y - map0.y) > 1, 'cluster and map have distinct phases');

  for (let i = 0; i < 72; i++) {
    m.step(1 / 60, { lat: 0, long: 0, hit: 0, rough: 0, speed: 20 });
  }
  const cEnd = m.get('cluster');
  const dEnd = Math.hypot(cEnd.x, cEnd.y);
  assert.ok(dEnd < 0.3, `settled offset after 1.2 s is ${dEnd}`);
});

test('heavy turning and rough ground affect only cluster and map', () => {
  const mTurn = new HudMotion();
  for (let i = 0; i < 180; i++) {
    mTurn.step(1 / 60, { lat: 1.4, long: 0, hit: 0, rough: 0, speed: 30 });
  }
  const cBase = -Math.min(LAG_MAX_PX, 1.4 * 9);
  const cDev = Math.hypot(mTurn.get('cluster').x - cBase, mTurn.get('cluster').y);
  const rDev = Math.hypot(mTurn.get('rest').x - cBase * 0.35, mTurn.get('rest').y);
  assert.ok(cDev > 1.8 && cDev <= TURN_MAX_PX + 0.05, `turn tremble ${cDev}`);
  assert.ok(rDev < 0.05, `rest should not tremble, got ${rDev}`);

  const mSlow = new HudMotion();
  mSlow.step(1 / 60, { rough: 1, speed: 4.9 });
  assert.equal(mSlow.get('cluster').x, 0, 'no rough shake below 5 m/s');

  const mRough = new HudMotion();
  mRough.step(1 / 60, { rough: 1, speed: 12 });
  const rd = Math.hypot(mRough.get('cluster').x, mRough.get('cluster').y);
  assert.ok(Math.abs(rd - ROUGH_PX) < 1e-6, `rough shake ${rd}`);
  assert.equal(mRough.get('rest').x, 0);
  assert.equal(mRough.get('rest').y, 0);
});

test('bounds hold for extreme and invalid inputs', () => {
  const cases = [
    { lat: 1000, long: 1000, hit: 1000, rough: 5, speed: 200 },
    { lat: -1000, long: -1000, hit: 500, rough: -3, speed: -20 },
    { lat: NaN, long: Infinity, hit: -Infinity, rough: NaN, speed: NaN },
  ];
  const maxPx = LAG_MAX_PX + TURN_MAX_PX + HIT_PX + ROUGH_PX;
  const maxDeg = LAG_MAX_DEG + HIT_DEG;
  const maxScale = 1 + HIT_SCALE;
  for (const inp of cases) {
    const m = new HudMotion();
    for (let i = 0; i < 60; i++) {
      m.step(1 / 60, inp);
      for (const part of PARTS) {
        const p = m.get(part);
        assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.roll) && Number.isFinite(p.scale));
        assert.ok(Math.hypot(p.x, p.y) <= maxPx + 1e-6, `${part} dist ${Math.hypot(p.x, p.y)} > ${maxPx}`);
        assert.ok(Math.abs(p.roll) <= maxDeg + 1e-6, `${part} roll ${p.roll}`);
        assert.ok(p.scale >= 1 && p.scale <= maxScale + 1e-6, `${part} scale ${p.scale}`);
      }
    }
  }
});

test('30 Hz and 144 Hz frame rates agree within 10 percent', () => {
  const run = (hz, seconds, inpFn) => {
    const m = new HudMotion();
    const dt = 1 / hz;
    const steps = Math.round(seconds * hz);
    for (let i = 0; i < steps; i++) m.step(dt, inpFn(i));
    return m.get('cluster');
  };

  const lag30 = run(30, 0.2, () => ({ lat: 1, long: 0.5, hit: 0, rough: 0, speed: 20 }));
  const lag144 = run(144, 0.2, () => ({ lat: 1, long: 0.5, hit: 0, rough: 0, speed: 20 }));
  const relDiff = (a, b) => Math.abs(a - b) / Math.max(1e-6, Math.abs(b));
  assert.ok(relDiff(lag30.x, lag144.x) < 0.1, `lag x 30=${lag30.x} 144=${lag144.x}`);
  assert.ok(relDiff(lag30.y, lag144.y) < 0.1, `lag y 30=${lag30.y} 144=${lag144.y}`);
  assert.ok(relDiff(lag30.roll, lag144.roll) < 0.1, `lag roll 30=${lag30.roll} 144=${lag144.roll}`);

  const hit30 = run(30, 0.4, (i) => ({ hit: i === 0 ? 12 : 0 }));
  const hit144 = run(144, 0.4, (i) => ({ hit: i === 0 ? 12 : 0 }));
  const d30 = Math.hypot(hit30.x, hit30.y);
  const d144 = Math.hypot(hit144.x, hit144.y);
  assert.ok(relDiff(d30, d144) < 0.1, `hit mag 30=${d30} 144=${d144}`);
  assert.ok(relDiff(hit30.scale - 1, hit144.scale - 1) < 0.1, `hit scale 30=${hit30.scale} 144=${hit144.scale}`);
});
