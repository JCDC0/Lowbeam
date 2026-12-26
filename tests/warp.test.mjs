import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WARPS, WARP_SPECS, WARP_SPLIT, Warps } from '../src/render/warp.js';
import { POST_FRAG } from '../src/render/stage.js';

function near(a, b, tol = 1e-6, msg = '') {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
}

function assertFiniteWarp(w, label) {
  for (const k of ['x', 'y', 'z', 'r', 'width', 'push', 'split']) {
    assert.ok(Number.isFinite(w[k]), `${label}.${k} not finite: ${w[k]}`);
  }
}

test('shockwave curve, echo ring, width, split and life match table', () => {
  const warps = new Warps();
  warps.add('shockwave', 1, 2, 3, { size: 24 });
  assert.equal(warps.list.length, 1);
  near(warps.list[0].r, 0, 1e-6, 'start r');
  near(warps.list[0].width, 3.2, 1e-6, 'width');
  near(warps.list[0].push, 0.065, 1e-6, 'start push');
  near(warps.list[0].split, 0.065 * 0.35, 1e-6, 'start split');

  warps.step(0.12);
  assert.equal(warps.list.length, 2);
  const echo = warps.list[1];
  near(echo.r, 0, 1e-6, 'echo start r');
  near(echo.push, 0.065 * 0.5, 1e-6, 'echo start push');
  near(echo.split, 0.065 * 0.5 * 0.35, 1e-6, 'echo start split');

  warps.step(0.375 - 0.12);
  const k = 0.5;
  near(warps.list[0].r, 24 * (1 - Math.pow(1 - k, 2.2)), 1e-6, 'mid r');
  near(warps.list[0].push, 0.065 * Math.pow(1 - k, 1.3), 1e-6, 'mid push');
  near(warps.list[0].width, 3.2 + 0.25 * warps.list[0].r, 1e-6, 'the ring gets wider as it runs');

  warps.step(0.375);
  assert.equal(warps.list.length, 1, 'primary ends at 0.75 s while echo lingers');
  warps.step(0.12);
  assert.equal(warps.list.length, 0, 'echo ends 0.12 s later at 0.87 s');

  warps.add('shockwave', 0, 0, 0, { size: 16, scale: 0.6 });
  near(warps.list[0].push, 0.065 * 0.6, 1e-6, 'scaled shockwave push');
  warps.step(0.12);
  near(warps.list[1].push, 0.065 * 0.3, 1e-6, 'scaled echo push');
});

test('emp, mine and implode follow table curves, scale and lives', () => {
  const warps = new Warps();
  warps.add('emp', 0, 1, 0, { scale: 0.7 });
  assert.equal(warps.list.length, 1);
  near(warps.list[0].r, 0, 1e-6, 'emp start r');
  near(warps.list[0].width, 2.4, 1e-6, 'emp width');
  near(warps.list[0].push, 0.04 * 0.7 * 0.6, 1e-6, 'emp start push');

  warps.step(0.25);
  near(warps.list[0].r, 3.5, 1e-6, 'emp mid r');
  const empPush = 0.04 * 0.7 * 0.5 * (0.6 + 0.4 * Math.sin(90 * 0.25));
  near(warps.list[0].push, empPush, 1e-6, 'emp mid push');
  near(warps.list[0].split, empPush * WARP_SPLIT, 1e-6, 'emp mid split');
  warps.step(0.25);
  assert.equal(warps.list.length, 0, 'emp ends at 0.5 s');

  warps.add('mine', 5, 0, -5, { size: 8 });
  near(warps.list[0].r, 0, 1e-6, 'mine start r');
  near(warps.list[0].width, 2.6, 1e-6, 'mine width');
  near(warps.list[0].push, 0.05, 1e-6, 'mine start push');
  warps.step(0.3);
  near(warps.list[0].r, 4, 1e-6, 'mine mid r');
  near(warps.list[0].push, 0.05 * Math.pow(0.5, 1.5), 1e-6, 'mine mid push');
  near(warps.list[0].split, 0.05 * Math.pow(0.5, 1.5) * 0.35, 1e-6, 'mine mid split');
  warps.step(0.3);
  assert.equal(warps.list.length, 0, 'mine ends at 0.6 s');

  warps.add('implode', 0, 2, 0);
  near(warps.list[0].r, 5, 1e-6, 'implode start r');
  near(warps.list[0].width, 2, 1e-6, 'implode width');
  near(warps.list[0].push, -0.03, 1e-6, 'implode push');
  near(warps.list[0].split, -0.03 * 0.35, 1e-6, 'implode split');
  warps.step(0.11);
  near(warps.list[0].r, 2.5, 1e-6, 'implode mid r');
  near(warps.list[0].push, -0.03, 1e-6, 'implode holds push');
  warps.step(0.11);
  assert.equal(warps.list.length, 0, 'implode ends at 0.22 s');
});

test('never exceeds MAX_WARPS and weakest gives way', () => {
  assert.equal(MAX_WARPS, 6);
  const warps = new Warps();
  for (let i = 0; i < 10; i++) warps.add('emp', i, 0, 0);
  assert.equal(warps.list.length, 6);

  warps.clear();
  for (let i = 0; i < 6; i++) warps.add('shockwave', i, 0, 0, { size: 22 });
  assert.ok(warps.list.length <= 6);
  warps.step(0.12);
  assert.ok(warps.list.length <= 6);

  warps.clear();
  warps.add('emp', 99, 0, 0);
  warps.step(0.45);
  for (let i = 0; i < 5; i++) warps.add('mine', i, 0, 0, { size: 6 });
  assert.equal(warps.list.length, 6);
  warps.add('implode', -5, 0, 0);
  assert.equal(warps.list.length, 6);
  assert.equal(warps.list.some((w) => w.x === 99), false, 'weakest expired emp evicted');
  assert.equal(warps.list.some((w) => w.x === -5 && w.push < 0), true, 'new implode kept');

  warps.clear();
  for (let i = 0; i < 6; i++) warps.add('mine', i, 0, 0, { size: 6 });
  warps.add('emp', 42, 0, 0, { scale: 0.1 });
  assert.equal(warps.list.length, 6);
  assert.equal(warps.list.some((w) => w.x === 42), false, 'weaker incoming warp yields to stronger 6');
});

test('follow keeps warp locked to target coordinates and echo tracks target too', () => {
  const warps = new Warps();
  const target = { x: 10, y: 2, z: -20 };
  warps.add('shockwave', 0, 0, 0, { size: 20, follow: target });
  near(warps.list[0].x, 10);
  near(warps.list[0].y, 2);
  near(warps.list[0].z, -20);

  target.x = 30;
  target.y = 4.5;
  target.z = 12;
  warps.step(0.12);
  assert.equal(warps.list.length, 2);
  for (const w of warps.list) {
    near(w.x, 30);
    near(w.y, 4.5);
    near(w.z, 12);
  }

  const flatTarget = { x: 7, z: 9 };
  warps.clear();
  warps.add('emp', 0, 3.5, 0, { follow: flatTarget });
  flatTarget.x = 15;
  warps.step(0.05);
  near(warps.list[0].x, 15);
  near(warps.list[0].y, 3.5);
  near(warps.list[0].z, 9);
});

test('no NaN at dt 0 or 0.2 and list empties after longest life', () => {
  const warps = new Warps();
  for (const kind of Object.keys(WARP_SPECS)) {
    warps.clear();
    warps.add(/** @type {any} */ (kind), 0, 0, 0, { size: kind === 'shockwave' ? 22 : 6 });
    warps.step(0);
    for (const w of warps.list) assertFiniteWarp(w, `${kind}@0`);
    warps.step(0.2);
    for (const w of warps.list) assertFiniteWarp(w, `${kind}@0.2`);
  }

  warps.clear();
  warps.add('shockwave', 0, 0, 0, { size: 22 });
  warps.add('emp', 1, 0, 0);
  warps.add('mine', 2, 0, 0, { size: 6 });
  warps.add('implode', 3, 0, 0);
  const longest = WARP_SPECS.shockwave.life + WARP_SPECS.shockwave.echoDelay;
  warps.step(longest + 0.01);
  assert.equal(warps.list.length, 0);
});

test('POST_FRAG declares every warp uniform and gates work behind one uWarpN check', () => {
  for (const name of ['uWarpN', 'uWarpAt', 'uWarpHow', 'uEye', 'uRay0', 'uRayX', 'uRayY']) {
    assert.ok(POST_FRAG.includes(name), `POST_FRAG missing uniform ${name}`);
  }
  assert.match(POST_FRAG, /uniform\s+int\s+uWarpN\s*;/);
  assert.match(POST_FRAG, new RegExp(`uniform\\s+vec4\\s+uWarpAt\\[${MAX_WARPS}\\]\\s*;`));
  assert.match(POST_FRAG, new RegExp(`uniform\\s+vec3\\s+uWarpHow\\[${MAX_WARPS}\\]\\s*;`));
  assert.equal((POST_FRAG.match(/if\s*\(\s*uWarpN\s*>\s*0\s*\)/g) || []).length, 1);
});
