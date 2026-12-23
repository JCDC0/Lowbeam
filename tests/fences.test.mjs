import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FENCE_THICK,
  chaikinClosed,
  enforceMinKindRun,
  fillSmallHoles,
  isFenced,
  marchingSquares,
  placeFences,
  resampleClosed,
} from '../src/world/fences.js';
import { cleanRailTrack } from '../src/world/highway.js';
import { Colliders } from '../src/world/collision.js';
import { clearLine } from '../src/police/sight.js';
import { CARS } from '../src/vehicles/specs.js';
import { DT, createVehicleState, placeVehicle, stepVehicle } from '../src/vehicles/physics.js';
import { Ground } from '../src/world/ground.js';

const flat = () => ({ h: 0, surface: 'asphalt' });
const coast = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

/** @param {number} px @param {number} pz @param {number} ax @param {number} az @param {number} bx @param {number} bz */
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}

test('old island stays unfenced', () => {
  assert.equal(isFenced(), false);
  const g = new Ground();
  const boxes = [];
  const res = placeFences(g, boxes);
  assert.equal(res.steps.length, 0);
  assert.equal(res.yards.length, 0);
  assert.equal(boxes.length, 0);
});

test('fillSmallHoles fills holes under 900 m2 and leaves larger holes and narrow necks', () => {
  const n = 40;
  const cell = 4;
  const field = new Float32Array(n * n).fill(10);
  for (let j = 4; j <= 35; j++) {
    for (let i = 4; i <= 35; i++) field[j * n + i] = -1;
  }
  for (let j = 8; j <= 11; j++) {
    for (let i = 8; i <= 11; i++) field[j * n + i] = 2;
  }
  for (let j = 18; j <= 27; j++) {
    for (let i = 18; i <= 27; i++) field[j * n + i] = 2;
  }
  for (let i = 4; i <= 35; i++) {
    if (i !== 15) field[14 * n + i] = 2;
  }
  const filled = fillSmallHoles(field, n, cell, 900);
  assert.equal(filled, 1, 'only the 4x4 hole (256 m2) should be filled');
  assert.ok(field[9 * n + 9] < 0, 'small hole filled');
  assert.ok(field[22 * n + 22] > 0, 'large 10x10 hole (1600 m2) kept');
  assert.ok(field[14 * n + 15] < 0, 'narrow neck left inside');
});

test('marchingSquares extracts closed contours with inside on the left', () => {
  const n = 25;
  const cell = 4;
  const half = 48;
  const field = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -half + i * cell;
      const z = -half + j * cell;
      field[j * n + i] = Math.hypot(x, z) - 22;
    }
  }
  const loops = marchingSquares(field, n, cell, half);
  assert.equal(loops.length, 1);
  const loop = loops[0];
  assert.ok(loop.length >= 16);
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    assert.ok(len > 0 && len <= cell * Math.SQRT2 + 1e-6);
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const inx = (b[1] - a[1]) / len;
    const inz = -(b[0] - a[0]) / len;
    assert.ok(Math.hypot(mx + inx * 2, mz + inz * 2) < Math.hypot(mx, mz), 'inward normal points into the disc');
  }
});

test('chaikinClosed and resampleClosed enforce 3.6 m max step and 0.25 m max cut', () => {
  /** @type {[number, number][]} */
  const square = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  const smoothed = chaikinClosed(square);
  assert.equal(smoothed.length, 8);
  const resampled = resampleClosed(smoothed, 3.6, 0.25);
  assert.ok(resampled.length >= 20);
  for (let i = 0; i < resampled.length; i++) {
    const a = resampled[i];
    const b = resampled[(i + 1) % resampled.length];
    assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) <= 3.601);
  }
  for (const p of smoothed) {
    let best = Infinity;
    for (let i = 0; i < resampled.length; i++) {
      const a = resampled[i];
      const b = resampled[(i + 1) % resampled.length];
      best = Math.min(best, segDist(p[0], p[1], a[0], a[1], b[0], b[1]));
    }
    assert.ok(best <= 0.251, `corner cut ${best.toFixed(3)} exceeds 0.25 m`);
  }
});

test('enforceMinKindRun merges spans under 60 m on open and closed chains', () => {
  const seg = (kind, len) => ({ kind, len });
  const open = [
    ...Array.from({ length: 6 }, () => seg('net', 3.5)),
    ...Array.from({ length: 24 }, () => seg('rail', 3.5)),
    ...Array.from({ length: 3 }, () => seg('farm', 3.5)),
    ...Array.from({ length: 20 }, () => seg('timber', 3.5)),
    ...Array.from({ length: 4 }, () => seg('wall', 3.5)),
  ];
  enforceMinKindRun(open, false, 60);
  assert.equal(open[0].kind, 'rail');
  assert.equal(open[open.length - 1].kind, 'timber');
  assert.ok(!open.some((s) => s.kind === 'farm'));

  const closed = [
    ...Array.from({ length: 10 }, () => seg('net', 3.5)),
    ...Array.from({ length: 20 }, () => seg('rail', 3.5)),
    ...Array.from({ length: 10 }, () => seg('net', 3.5)),
  ];
  enforceMinKindRun(closed, true, 60);
  assert.ok(closed[0].kind === 'net' && closed[closed.length - 1].kind === 'net');
  assert.equal(closed[15].kind, 'rail');

  const tiny = [seg('farm', 10), seg('rail', 20), seg('farm', 5)];
  enforceMinKindRun(tiny, false, 60);
  assert.ok(tiny.every((s) => s.kind === 'rail'));
});

test('cleanRailTrack closes unblocked gaps under 48 m, drops runs under 36 m, and marks free ends', () => {
  const slot = (i, want, blocked = false) => ({ x: 0, z: i * 6, y: 0, yaw: 0, len: 6, chunk: 0, want, blocked, outDir: /** @type {const} */ (1) });
  const slots = [];
  for (let i = 0; i < 6; i++) slots.push(slot(i, true));
  for (let i = 6; i < 13; i++) slots.push(slot(i, false));
  for (let i = 13; i < 19; i++) slots.push(slot(i, true));
  for (let i = 19; i < 27; i++) slots.push(slot(i, false));
  for (let i = 27; i < 32; i++) slots.push(slot(i, true));
  for (let i = 32; i < 35; i++) slots.push(slot(i, false, true));
  for (let i = 35; i < 41; i++) slots.push(slot(i, true));

  const out = cleanRailTrack(slots, { closed: false, minRun: 36, maxGap: 48 });
  const zs = new Set(out.map((s) => s.z / 6));
  for (let i = 0; i < 19; i++) assert.ok(zs.has(i), `slot ${i} kept or closed (42 m gap)`);
  for (let i = 19; i < 27; i++) assert.ok(!zs.has(i), `slot ${i} kept open (48 m gap)`);
  for (let i = 27; i < 32; i++) assert.ok(!zs.has(i), `slot ${i} removed (30 m crumb)`);
  for (let i = 32; i < 35; i++) assert.ok(!zs.has(i), `slot ${i} kept open (blocked)`);
  for (let i = 35; i < 41; i++) assert.ok(zs.has(i), `slot ${i} kept (36 m run)`);

  assert.equal(out.find((s) => s.z === 0).ends, 1);
  assert.equal(out.find((s) => s.z === 18 * 6).ends, 2);
  assert.equal(out.find((s) => s.z === 35 * 6).ends, 1);
  assert.equal(out.find((s) => s.z === 40 * 6).ends, 2);
  assert.equal(out.find((s) => s.z === 10 * 6).ends, 0);
});

test('Colliders.solidAt reads sight height while physics keeps y1', () => {
  const col = new Colliders([], [
    { x: 0, z: 10, hx: 2, hz: 2, yaw: 0, y0: -0.6, y1: 6, sight: 1.5 },
    { x: 20, z: 10, hx: FENCE_THICK / 2, hz: 1.8, yaw: 0, y0: -0.6, y1: 6, sight: 0.95 },
  ]);
  assert.equal(col.solidAt(0, 10, 1.0), true);
  assert.equal(col.solidAt(0, 10, 1.5), true);
  assert.equal(col.solidAt(0, 10, 2.0), false);
  assert.ok(col.probe(0, 10, 0.5, 5.0), 'solid physics still uses y1 = 6');
  assert.equal(clearLine({ x: 10, y: 0, z: 10 }, { x: 30, y: 0, z: 10 }, (x, z, y) => col.solidAt(x, z, y)), true);
});

test('car slides along straight and curved fences at 10, 20 and 30 deg at 40 m/s', () => {
  const spec = CARS[0];
  const straightBoxes = (len, hx, y1) => {
    const out = [];
    for (let z = -30; z < 160; z += len) out.push({ x: 3.0, z: z + len / 2, hx, hz: len / 2, yaw: 0, y0: -0.6, y1 });
    return out;
  };
  const bendBoxes = (len, hx, y1) => {
    const R = 140;
    const out = [];
    const dth = len / R;
    for (let a = -0.25; a < 1.0; a += dth) {
      const x0 = R * (1 - Math.cos(a));
      const z0 = R * Math.sin(a);
      const x1 = R * (1 - Math.cos(a + dth));
      const z1 = R * Math.sin(a + dth);
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx, hz: segLen / 2, yaw: Math.atan2(x1 - x0, z1 - z0), y0: -0.6, y1 });
    }
    return out;
  };
  const slideSpeed = (boxes, angleDeg, startX) => {
    const col = new Colliders([], boxes);
    const s = createVehicleState(spec);
    const rad = (angleDeg * Math.PI) / 180;
    placeVehicle(s, spec, startX, 0, rad, flat);
    s.vx = Math.sin(rad) * 40;
    s.vz = Math.cos(rad) * 40;
    let hits = 0;
    for (let t = 0; t < 1.2; t += DT) {
      stepVehicle(s, spec, coast, flat, DT);
      if (col.resolve(s, spec) > 0) hits++;
    }
    assert.ok(hits > 0, `expected wall contact at ${angleDeg} deg`);
    return s.speed;
  };

  for (const deg of [10, 20, 30]) {
    const railStraight = slideSpeed(straightBoxes(6, 0.16, 0.86), deg, 1.2);
    const fenceStraight = slideSpeed(straightBoxes(3.6, FENCE_THICK / 2, 6), deg, 1.2);
    assert.ok(fenceStraight >= railStraight - 0.5, `straight ${deg} deg: fence ${fenceStraight.toFixed(2)} < rail ${railStraight.toFixed(2)}`);
    assert.ok(fenceStraight > 18, `straight ${deg} deg stalled at ${fenceStraight.toFixed(2)} m/s`);

    const railBend = slideSpeed(bendBoxes(6, 0.16, 0.86), deg, -2.5);
    const fenceBend = slideSpeed(bendBoxes(3.6, FENCE_THICK / 2, 6), deg, -2.5);
    assert.ok(fenceBend >= railBend - 0.8, `bend ${deg} deg: fence ${fenceBend.toFixed(2)} < rail ${railBend.toFixed(2)}`);
    assert.ok(fenceBend > 18, `bend ${deg} deg stalled at ${fenceBend.toFixed(2)} m/s`);
  }
});
