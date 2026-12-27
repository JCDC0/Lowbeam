/** Explosions as lists of what comes out when (`src/traffic/blasts.js`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SHAPES, MOST_PARTS, RECIPES, glowOf, planBlast, stepBlast } from '../src/traffic/blasts.js';
import { makeRng as rng } from '../src/core/rng.js';

/** Runs one shape at 60 frames a second and says what it threw, with when. */
function film(shape, size = 1, seed = 3) {
  const rand = rng(seed).next;
  const out = [];
  const b = { live: true, shape, x: 0, y: 0.5, z: 0, ground: 0, gx: 0, gz: 0, yaw: 0, size, vx: 0, vz: 0, age: 0, done: new Uint8Array(MOST_PARTS) };
  const note = (what) => (o) => out.push({ what, t: b.age, ...o });
  const thrown = (what) => (x, y, z, vx, vy, vz) => out.push({ what, t: b.age, x, y, z, vx, vy, vz });
  const painter = {
    rand, smoke: note('smoke'), fire: note('fire'), ember: note('ember'),
    flash: (x, y, z, r, life, white) => out.push({ what: 'flash', t: b.age, y, r, life, white }), scorch: (_, r) => out.push({ what: 'scorch', t: b.age, r }),
    streak: thrown('streak'), crumb: thrown('crumb'), drop: thrown('drop'),
  };
  let on = stepBlast(b, 0, painter);
  for (let i = 0; i < 400 && on; i++) on = stepBlast(b, 1 / 60, painter);
  assert.ok(!on, `${shape} ends`);
  return out;
}
const of = (list, what) => list.filter((o) => o.what === what);

test('no car repeats the last two shapes, and all five ways come up', () => {
  const { next } = rng(5);
  const seen = new Set();
  const last = [];
  for (let i = 0; i < 200; i++) {
    const [{ shape, size }, ...more] = planBlast('car', next, last, 4.5);
    assert.ok(!last.includes(shape) && !more.length && size >= 0.85 && size <= 1.25);
    seen.add(shape);
    last.push(shape);
    if (last.length > 2) last.shift();
  }
  assert.equal(seen.size, CAR_SHAPES.length);
});

test('a truck goes up in three places one after the other, no two alike; a tanker is twice the size and leaves burning fuel', () => {
  const { next } = rng(9);
  for (let i = 0; i < 50; i++) {
    const last = [CAR_SHAPES[i % 5], CAR_SHAPES[(i + 1) % 5]];
    const three = planBlast('heavy', next, last, 10);
    assert.equal(new Set(three.map((b) => b.shape)).size, 3);
    assert.ok(!last.includes(three[0].shape));
    assert.ok(three[0].wait < three[1].wait && three[1].wait < three[2].wait && Math.abs(three[0].along - three[2].along) > 5);
  }
  const tank = planBlast('tank', next, '', 10);
  assert.ok(Math.max(...tank.map((b) => b.size)) >= 1.7 && tank.some((b) => b.shape === 'fuel') && of(film('fuel'), 'drop').length > 15);
});

test('every shape throws all it has, all of it numbers, and stays inside the pools with five at once', () => {
  for (const shape of /** @type {(keyof typeof RECIPES)[]} */ (Object.keys(RECIPES))) {
    const { parts } = RECIPES[shape];
    assert.ok(parts.length <= MOST_PARTS, shape);
    const out = film(shape);
    assert.ok(out.length >= parts.reduce((n, p) => n + p.n, 0));
    for (const o of out) for (const v of Object.values(o)) assert.ok(typeof v !== 'number' || Number.isFinite(v), `${shape} ${o.what}`);
    if (CAR_SHAPES.includes(/** @type {any} */ (shape))) assert.ok(of(out, 'smoke').length <= 140 && of(out, 'fire').length <= 92 && of(out, 'ember').length <= 40, shape);
  }
});

test('each way is a shape of its own', () => {
  const [mushroom, jets, fountain, double, soot] = CAR_SHAPES.map((s) => film(s));
  const speed = (o) => Math.hypot(o.vx, o.vz);
  assert.ok(Math.max(...of(mushroom, 'smoke').map((o) => o.y)) > 2.5 && of(mushroom, 'smoke').length > 40, 'up into a cap');
  const flat = of(jets, 'fire').filter((o) => speed(o) > 10);
  assert.ok(flat.length > 25 && flat.every((o) => Math.abs(o.vx) > 2 * Math.abs(o.vz) && o.vy < 1 && o.y < 0.6), 'low, out of both sides');
  assert.ok(flat.some((o) => o.vx > 0) && flat.some((o) => o.vx < 0));
  assert.ok(of(fountain, 'drop').length > 30 && of(fountain, 'flash')[0].white === 1);
  const [second] = of(double, 'flash');
  assert.ok(second.t >= 0.35 && second.t < 0.4 && second.y > 2 && of(double, 'fire').some((o) => o.t < 0.1), 'slowly first, and then for real, higher up');
  assert.ok(of(soot, 'smoke').length > 40 && of(soot, 'fire').some((o) => o.t > 1.7), 'fire flickers in it to the end');
});

test('a mine is over fast: a flash of two or three frames, dirt that falls again, crumbs', () => {
  const mine = film('mine');
  assert.ok(of(mine, 'flash')[0].life <= 0.05 && of(mine, 'crumb').length > 25 && mine.every((o) => o.t < 0.3));
  const dirt = of(mine, 'smoke').filter((o) => o.fall > 0);
  const top = Math.max(...dirt.map((o) => o.y + (o.vy * o.vy) / (2 * o.fall)));
  assert.ok(dirt.length > 20 && top > 3 && top < 6, `${top} m high`);
});

test('shrapnel flies in straight lines all round', () => {
  const lines = of(film('shrapnel'), 'streak');
  const quarters = new Set(lines.map((o) => Math.floor(((Math.atan2(o.vx, o.vz) + Math.PI) / (Math.PI * 2)) * 8) % 8));
  assert.ok(lines.length > 50 && quarters.size === 8 && lines.every((o) => Math.hypot(o.vx, o.vz) > 25));
});

test('a blast lights the road for its moment', () => {
  const b = { live: true, shape: 'double', x: 0, y: 0, z: 0, ground: 0, gx: 0, gz: 0, yaw: 0, size: 1, vx: 0, vz: 0, age: 0, done: new Uint8Array(MOST_PARTS) };
  const at = (age) => glowOf(/** @type {any} */ ({ ...b, age }));
  assert.ok(at(0) > 1 && at(0.36) > 2 * at(0) && at(1.1) === 0);
});
