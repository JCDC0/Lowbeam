import test from 'node:test';
import assert from 'node:assert/strict';
import { chargeOf, fieldCells, FIELD } from '../src/render/field-cells.js';
import { GHOST, GhostPose, drivenInto, flickerAt, slipAt } from '../src/render/ghost-path.js';
import { POST_FRAG } from '../src/render/stage.js';
import { MAX_TORN, TORN, Torn, tornAt, wholeAt } from '../src/render/torn.js';
import { WARP_SPECS, Warps } from '../src/render/warp.js';
import { SPASM_BACK, lampLevel } from '../src/traffic/spasm.js';
import { boxSkin, crawl } from '../src/weapons/skin.js';

/** The triangles of a box 1.8 m wide, 1.3 high and 4.4 long. */
function boxTriangles() {
  const [x, z, h] = [0.9, 2.2, 1.3];
  const c = [[-x, 0.2, -z], [x, 0.2, -z], [x, 0.2, z], [-x, 0.2, z], [-x, h, -z], [x, h, -z], [x, h, z], [-x, h, z]];
  return [4, 7, 6, 4, 6, 5, 3, 2, 6, 3, 6, 7, 1, 0, 4, 1, 4, 5, 2, 1, 5, 2, 5, 6, 0, 3, 7, 0, 7, 4].flatMap((i) => c[i]);
}

test('the picture round a hit car breaks at once, flickers on while it stalls and is whole again after', () => {
  assert.equal(tornAt(0, 3), 1);
  assert.equal(tornAt(-0.1, 3), 0);
  assert.equal(tornAt(3, 3), 0);
  const later = Array.from({ length: 60 }, (_, i) => tornAt(TORN.strong + i / 30, 3));
  assert.ok(later.some((v) => v === 0) && later.some((v) => v > 0.15) && later.every((v) => v <= TORN.after));
  assert.equal(wholeAt(0, 3), 1);
  assert.ok(wholeAt(TORN.whole + 0.05, 3) < 0.2);
  assert.equal(wholeAt(TORN.lines, 9), 0);
});

test('the picture jumps for a moment with an EMP of the player\'s own', () => {
  const torn = new Torn();
  torn.jolt([1, 2, 3]);
  torn.step(0.01);
  assert.ok(torn.whole > 0.2 && torn.whole <= TORN.jolt);
  assert.deepEqual(torn.tint, [1, 2, 3]);
  torn.step(TORN.jolted);
  assert.equal(torn.whole, 0);
});

test('interference goes along with its car, starts again on a second hit and gives way to a stronger one', () => {
  const torn = new Torn();
  const car = { x: 5, y: 1, z: 9 };
  torn.ball(car, { follow: car, stall: 2 });
  car.x = 25;
  torn.step(0.05);
  assert.equal(torn.list.length, 1);
  assert.equal(torn.list[0].x, 25);
  torn.ball(car, { follow: car, stall: 2 });
  torn.step(0.01);
  assert.equal(torn.list.length, 1);
  for (let i = 0; i < MAX_TORN + 3; i++) torn.ball({ x: i, z: 0 });
  torn.step(0.01);
  assert.equal(torn.list.length, MAX_TORN);
  torn.step(9);
  assert.equal(torn.list.length, 0);
  assert.match(POST_FRAG, new RegExp(`uTornAt\\[${MAX_TORN}\\]`));
});

test('the lamps of a car an EMP has hit flare, die and come back with a stutter', () => {
  assert.equal(lampLevel(5, 0), 1);
  assert.ok(lampLevel(0.15, 3) > 2);
  assert.equal(lampLevel(1, 2), 0);
  const back = Array.from({ length: 40 }, (_, i) => lampLevel(4, (SPASM_BACK * (i + 0.5)) / 40));
  assert.ok(back.includes(0) && back.includes(1));
});

test('what crawls over a body stays on its skin and goes on', () => {
  const skin = boxSkin(1.8, 1.3, 4.4);
  assert.ok(skin.n > 100);
  let [from, at] = [-1, 40];
  const been = new Set();
  for (let i = 0; i < 60 && at >= 0; i++) {
    const next = crawl(skin, from, at, i * 31);
    if (next >= 0) {
      const d = Math.hypot(...[0, 1, 2].map((k) => skin.at[next * 3 + k] - skin.at[at * 3 + k]));
      assert.ok(d > 0 && d < 0.7, String(d));
    }
    been.add(at);
    [from, at] = [at, next];
  }
  assert.ok(been.size > 15, String(been.size));
});

test('the cells of the force field stand off the body all round, and come back from the ground up', () => {
  const cells = fieldCells(boxTriangles());
  assert.ok(cells.length > 200, String(cells.length));
  for (const c of cells) {
    const [x, y, z] = c.mid.map(Math.abs);
    assert.ok(Math.max(x - 0.9, y - 1.3, z - 2.2) > FIELD.off * 0.4, c.mid.join());
    assert.ok(x < 1.2 && y < 1.6 && z < 2.5 && c.corners.length === 6 && c.order >= 0 && c.order <= 1);
  }
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]]) assert.ok(cells.filter((c) => c.out[axis] * sign > 0.8).length > 15, `a side has none: ${axis} ${sign}`);
  const mean = (/** @type {typeof cells} */ list) => list.reduce((sum, c) => sum + c.order, 0) / list.length;
  assert.ok(mean(cells.filter((c) => c.mid[1] < 0.6)) < mean(cells.filter((c) => c.mid[1] > 1.2)) - 0.3);
  assert.equal(chargeOf(0, 20), 1);
  assert.equal(chargeOf(5, 20), 0.75);
  assert.ok(chargeOf(1e-9, 20) < 1);
});

test('the ghost lies over the car, pulls away to where it drives, and breaks up when that is over', () => {
  const pose = new GhostPose();
  const car = { x: 0, y: 0, z: 0, yaw: 0 };
  const ghost = { x: 3, y: 0, z: 20, yaw: 0.2, speed: 40 };
  pose.step(1 / 60, ghost, car);
  assert.ok(pose.on && Math.hypot(pose.x, pose.z) < 0.01);
  for (let t = 0; t < GHOST.peel[1]; t += 1 / 60) pose.step(1 / 60, ghost, car);
  assert.ok(Math.hypot(pose.x - 3, pose.z - 20) < 0.2);
  assert.ok(drivenInto(pose, 3.5, 20.5) && !drivenInto(pose, 3, 25));
  pose.step(1 / 60, null, car);
  assert.ok(pose.on && pose.gone > 0);
  for (let t = 0; t < GHOST.gone; t += 1 / 60) pose.step(1 / 60, null, car);
  assert.ok(!pose.on);
  const beats = Array.from({ length: 300 }, (_, i) => i / 24);
  assert.ok(beats.filter((t) => slipAt(t)).length < 60 && beats.some((t) => slipAt(t)));
  assert.ok(beats.every((t) => flickerAt(t) > 0.3 && flickerAt(t) <= 1));
});

test('the EMP static ring warp expands to spreadRange, flickers, follows its car and expires', () => {
  const warps = new Warps();
  const car = { x: 4, y: 1, z: 12 };
  warps.add('emp', 0, 0, 0, { size: 17, scale: 0.6, follow: car });
  assert.equal(warps.list.length, 1);
  const first = warps.list[0];
  assert.ok(first.r >= 2 && first.r < 17);
  const pushes = [];
  let maxR = first.r;
  for (let i = 0; i < 40; i++) {
    car.z += 0.3;
    warps.step(0.01);
    if (!warps.list.length) break;
    const w = warps.list[0];
    assert.equal(w.z, car.z);
    for (const v of Object.values(w)) assert.ok(Number.isFinite(v));
    maxR = Math.max(maxR, w.r);
    pushes.push(Math.abs(w.push));
  }
  assert.ok(maxR > 15 && maxR <= 17.01, String(maxR));
  let dips = 0;
  for (let i = 1; i + 1 < pushes.length; i++) if (pushes[i] < pushes[i - 1] && pushes[i] < pushes[i + 1]) dips++;
  assert.ok(dips >= 1, 'static ring warp flickers rather than staying flat');
  warps.step(WARP_SPECS.emp.life);
  assert.equal(warps.list.length, 0);
});
