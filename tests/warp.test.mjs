import test from 'node:test';
import assert from 'node:assert/strict';
import { ECHO, GULPS, MAX_WARPS, WARP_SPECS, WARP_SPLIT, Warps, frontAt, gulpAt } from '../src/render/warp.js';
import { POST_FRAG } from '../src/render/stage.js';

const near = (a, b, tol = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
/** Every state of a warp, `dt` apart. */
const film = (kind, o = {}, dt = 0.01) => {
  const warps = new Warps();
  warps.add(kind, 1, 2, 3, o);
  const frames = [];
  for (let i = 0; i < 300 && (warps.list.length || i === 0); i++) {
    frames.push(warps.list.map((w) => ({ ...w })));
    warps.step(dt);
  }
  return frames;
};

test('a shockwave runs out fast, slows, bends less and less, and a thinner second front follows it', () => {
  const frames = film('shockwave', { size: 24 });
  const first = frames.map((f) => f[0]);
  const lone = first.slice(0, 99);
  for (let i = 1; i < lone.length; i++) assert.ok(lone[i].r >= lone[i - 1].r && Math.abs(lone[i].push) <= Math.abs(lone[i - 1].push));
  assert.ok(lone[30].r > 0.55 * 24, `past half its way in the first third: ${lone[30].r}`);
  assert.ok(lone[30].r - lone[20].r > 3 * (lone[90].r - lone[80].r), 'and then ever slower');
  near(lone.at(-1).r, 24, 0.1);
  assert.ok(lone.every((w) => w.light > 0 && w.light <= 1), 'its edge gathers light');

  assert.equal(frames[10].length, 1);
  const [a, b] = frames[Math.round(ECHO.delay / 0.01) + 20];
  const same = frames[20][0];
  near(b.r, same.r, 0.3, 'the second front is the first one, later');
  near(b.width, same.width * ECHO.width, 0.05);
  near(b.push, same.push * ECHO.push, 0.002);
  assert.ok(b.r < a.r);
  near(frames.length * 0.01, WARP_SPECS.shockwave.life + ECHO.delay, 0.03);
});

test('a front never starts inside the car, and a scale of its own makes it weaker, not smaller', () => {
  assert.ok(film('shockwave')[0][0].r >= 2);
  const [whole, half] = [1, 0.5].map((scale) => film('shockwave', { scale })[25][0]);
  near(half.push, whole.push / 2);
  near(half.r, whole.r);
  near(whole.split, whole.push * WARP_SPLIT);
});

test('a car that charges draws rings in, each faster and stronger than the last, until it breaks', () => {
  const rings = film('suck', {}, 0.005).map((f) => f[0]);
  const starts = rings.flatMap((w, i) => (i && w.r > rings[i - 1].r ? [i] : []));
  assert.equal(starts.length, GULPS - 1, 'it begins from outside again for every gulp');
  const parts = [0, ...starts].map((at, i, all) => rings.slice(at, all[i + 1]));
  for (const p of parts) for (let i = 1; i < p.length; i++) assert.ok(p[i].r <= p[i - 1].r, 'inward');
  assert.ok(parts[0].length > parts[1].length && parts[1].length > parts[2].length);
  const most = parts.map((p) => Math.max(...p.map((w) => w.push)));
  assert.ok(most[0] > 0 && most[1] > 1.3 * most[0] && most[2] > 1.2 * most[1], most.join());
  assert.ok(WARP_SPECS.shockwave.push < 0, 'what is sucked in moves the other way than what is blown out');
  near(film('suck', { life: 0.6 }, 0.01).length * 0.01, 0.6, 0.02, 'a racer is quicker');

  const pull = film('pull', {}, 0.01).map((f) => f[0].push);
  assert.ok(pull[60] > 3 * pull[25] && pull[25] > pull[5]);
});

test('the curves stay between start and end', () => {
  assert.equal(frontAt(-1), 0);
  assert.equal(frontAt(2), 1);
  for (let k = 0; k <= 1; k += 0.01) {
    const { way, power } = gulpAt(k);
    assert.ok(way >= 0 && way <= 1 && power > 0 && power <= 1);
  }
});

test('the front of a jammer and a blast end in time', () => {
  for (const kind of ['jam', 'blast']) {
    const frames = film(kind, { size: 7 });
    near(frames.length * 0.01, WARP_SPECS[kind].life, 0.02);
    assert.ok(frames.at(-1)[0].r > 6 && Math.abs(frames.at(-1)[0].push) < 0.3 * Math.abs(WARP_SPECS[kind].push));
  }
  assert.equal(film('jam')[5][0].light, 0);
});

test('never more than MAX_WARPS, and the weakest gives way', () => {
  const warps = new Warps();
  for (let i = 0; i < 12; i++) warps.add('jam', i, 0, 0);
  assert.equal(warps.list.length, MAX_WARPS);

  warps.clear();
  warps.add('jam', 99, 0, 0);
  warps.step(0.45);
  for (let i = 0; i < MAX_WARPS - 1; i++) warps.add('blast', i, 0, 0);
  warps.add('blast', -5, 0, 0);
  assert.equal(warps.list.length, MAX_WARPS);
  assert.ok(!warps.list.some((w) => w.x === 99) && warps.list.some((w) => w.x === -5));

  warps.add('jam', 42, 0, 0, { scale: 0.1 });
  assert.ok(!warps.list.some((w) => w.x === 42), 'a weaker one does not get in');
});

test('a warp goes along with what it follows, its second front too', () => {
  const warps = new Warps();
  const car = { x: 10, y: 2, z: -20 };
  warps.add('shockwave', 0, 0, 0, { size: 20, follow: car });
  assert.deepEqual([warps.list[0].x, warps.list[0].y, warps.list[0].z], [10, 2, -20]);
  Object.assign(car, { x: 30, y: 4.5, z: 12 });
  warps.step(ECHO.delay);
  assert.equal(warps.list.length, 2);
  for (const w of warps.list) assert.deepEqual([w.x, w.y, w.z], [30, 4.5, 12]);

  warps.clear();
  warps.add('jam', 0, 3.5, 0, { follow: { x: 7, z: 9 } });
  warps.step(0.05);
  assert.deepEqual([warps.list[0].x, warps.list[0].y, warps.list[0].z], [7, 3.5, 9]);
});

test('no step makes anything but numbers, or new objects', () => {
  const warps = new Warps();
  for (const kind of Object.keys(WARP_SPECS)) {
    warps.clear();
    warps.add(/** @type {any} */ (kind), 0, 0, 0);
    const item = warps.list[0];
    for (const dt of [0, 0.02, NaN, -1]) {
      warps.step(dt);
      assert.equal(warps.list[0], item);
      for (const v of Object.values(item)) assert.ok(Number.isFinite(v), `${kind} ${JSON.stringify(item)}`);
    }
  }
  warps.step(5);
  assert.equal(warps.list.length, 0);
});

test('POST_FRAG declares every warp uniform and gates work behind one uWarpN check', () => {
  for (const name of ['uWarpN', 'uWarpAt', 'uWarpHow', 'uEye', 'uRay0', 'uRayX', 'uRayY']) {
    assert.ok(POST_FRAG.includes(name), `POST_FRAG missing uniform ${name}`);
  }
  assert.match(POST_FRAG, /uniform\s+int\s+uWarpN\s*;/);
  assert.match(POST_FRAG, new RegExp(`uniform\\s+vec4\\s+uWarpAt\\[${MAX_WARPS}\\]\\s*;`));
  assert.match(POST_FRAG, new RegExp(`uniform\\s+vec4\\s+uWarpHow\\[${MAX_WARPS}\\]\\s*;`));
  assert.equal((POST_FRAG.match(/if\s*\(\s*uWarpN\s*>\s*0\s*\)/g) || []).length, 1);
});
