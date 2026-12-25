/** Damage where the car was hit (0.57.0, `docs/agents/tasks/P27-1-damage-where-it-hits.md`). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CRUSH, ZONES, crushPoint, noDent, packDent } from '../src/vehicles/crush.js';
import { crash, dentBy, spotOn } from '../src/vehicles/damage.js';
import { batter, breakUp } from '../src/traffic/break-up.js';
import { createVehicleState, placeVehicle } from '../src/vehicles/physics.js';
import { collideCars, touched } from '../src/vehicles/contact.js';
import { Colliders } from '../src/world/collision.js';
import { carById } from '../src/vehicles/specs.js';
import { makeRng } from '../src/core/rng.js';

const [FL, FR, RL, RR, LEFT, RIGHT, ROOF] = [0, 1, 2, 3, 4, 5, 6];

/** The shader's `crush`, run here: its GLSL as JavaScript, vectors taken apart into their parts. */
function shaderCrush() {
  const body = CRUSH.slice(CRUSH.indexOf('vec3 crush('), CRUSH.indexOf('vec3 crushN(')).split('\n').slice(1, -2).join('\n')
    .replace('vec3 a = floor(d.xyz) / 255.0;', 'const a = { x: Math.floor(d[0]) / 255, y: Math.floor(d[1]) / 255, z: Math.floor(d[2]) / 255 };')
    .replace('vec3 b = fract(d.xyz) / 0.999;', 'const b = { x: (d[0] % 1) / 0.999, y: (d[1] % 1) / 0.999, z: (d[2] % 1) / 0.999 };')
    .replace('p += 0.035 * k * n * vec3(sign(p.x), 0.4, sign(p.z));', 'p.x += 0.035 * k * n * sign(p.x); p.y += 0.035 * k * n * 0.4; p.z += 0.035 * k * n * sign(p.z);')
    .replaceAll('d.w', 'd[3]').replaceAll('float ', 'let ');
  assert.ok(!/vec|floor\(d\.|fract/.test(body), body);
  const crease = CRUSH.match(/return (sin\(p\.x \* 5\.3.*);/)[1];
  return new Function('p', 'h', 'd', `const { sin, abs, sign, max, min } = Math; const smoothstep = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; const clamp = (x, a, b) => min(b, max(a, x)); const mix = (a, b, t) => a + (b - a) * t; const crease = (p) => ${crease};\n${body}\nreturn p;`);
}

test('what sits on the body goes where the shader puts the body', () => {
  const crush = shaderCrush();
  const rng = makeRng(5);
  const h = { x: 0.92, y: 1.3, z: 2.25 };
  let most = 0;
  for (let i = 0; i < 600; i++) {
    const dent = Array.from({ length: ZONES }, () => (rng.next() < 0.4 ? 0 : rng.next()));
    const p = { x: (rng.next() * 2 - 1) * h.x, y: rng.next() * 1.3, z: (rng.next() * 2 - 1) * h.z };
    const at = crushPoint(p.x, p.y, p.z, h.x, h.y, h.z, dent, { x: 0, y: 0, z: 0 });
    const body = crush({ ...p }, h, packDent(dent, []));
    most = Math.max(most, Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z));
    // Two zones share a number of the shader's, so one of them comes in 255 steps: under 4 mm.
    assert.ok(Math.hypot(at.x - body.x, at.y - body.y, at.z - body.z) < 0.008, `${JSON.stringify(at)} against ${JSON.stringify(body)}`);
  }
  assert.ok(most > 0.6, `nothing much was bent: ${most}`);
  const q = crushPoint(0.7, 0.7, -2.2, h.x, h.y, h.z, noDent(), { x: 0, y: 0, z: 0 });
  assert.deepEqual([q.x, q.y, q.z], [0.7, 0.7, -2.2]);
});

test('under half the damage only the part that was hit is bent, from half on the rest gives way too', () => {
  /** @type {[number, number, number[], number[], string][]} speed change forward and to the left, the place, the parts that may bend */
  const hits = [
    [-12, 0, [0, 1], [FL, FR], 'head on'],
    [-12, 0, [0.8, 1], [FL], 'the front left corner'],
    [-12, 0, [-0.8, 1], [FR], 'the front right corner'],
    [12, 0, [0, -1], [RL, RR], 'rear ended'],
    [12, 0, [0.9, -1], [RL], 'the rear left corner'],
    [0, -12, [1, 0], [LEFT], 'the left door'],
    [0, 12, [-1, 0.1], [RIGHT], 'the right door'],
    [-7, -9, [1, 0], [LEFT], 'a slide along a wall on the left'],
    [0, 12, [-1, -0.9], [RR], 'the rear right fender'],
    [-9, -9, [0.71, 0.88], [FL], 'the front left corner at a slant'],
  ];
  for (const [along, side, at, parts, what] of hits) {
    const d = noDent();
    dentBy(d, along, side, 22, at, 0.45);
    d.forEach((v, i) => assert.ok(parts.includes(i) ? v > 0.08 : v === 0, `${what}: part ${i} is at ${v.toFixed(2)}`));
    const worse = noDent();
    dentBy(worse, along, side, 22, at, 0.9);
    assert.ok(worse[ROOF] > 0, `${what}: a car this far gone gives way at the roof too`);
  }
  const often = noDent();
  for (let i = 0; i < 9; i++) dentBy(often, 14, 0, 22, [0, -1], 0.4);
  assert.ok(often[RL] > 0.6 && often[RL] < 0.7, `no tail goes in past the wheels before the car is half gone: ${often[RL]}`);
  const far = crushPoint(0.7, 0.7, 2.1, 0.92, 1.3, 2.25, [0, 0, 1, 1, 0, 0, 0], { x: 0, y: 0, z: 0 });
  assert.deepEqual([far.x, far.y, far.z], [0.7, 0.7, 2.1], 'a crushed tail leaves the nose as it was');
});

test("the player's car is bent where the wall or the other car was", () => {
  const spec = carById('tsurugi');
  const flat = () => ({ h: 0, surface: 'asphalt' });
  const box = (x, z, hx, hz) => new Colliders([], [{ x, z, hx, hz, yaw: 0, y0: -1, y1: 5 }]);
  const drive = (vx, vz, world) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    [s.vx, s.vz] = [vx, vz];
    const before = { x: s.vx, z: s.vz };
    assert.ok(world.resolve(s, spec) > 0, 'it did not touch');
    crash(s, s.vx - before.x, s.vz - before.z, world.at);
    return s.dent.map((v) => v > 0.02);
  };
  const mid = spec.cgToFront - spec.wheelbase / 2;
  const [nose, tail, door] = [mid + spec.length / 2, mid - spec.length / 2, spec.width / 2];
  assert.deepEqual(drive(0, 25, box(0, nose + 0.95, 6, 1)), [true, true, false, false, false, false, false], 'into a wall');
  const pillar = drive(0, 25, box(1.5, nose + 0.6, 1, 1));
  assert.ok(pillar[FL] && ![FR, LEFT, RL, RR, RIGHT, ROOF].some((i) => pillar[i]), `a pillar at the left headlight: ${pillar}`);
  assert.deepEqual(drive(0, -25, box(0, tail - 0.95, 6, 1)), [false, false, true, true, false, false, false], 'backwards into a wall');
  const side = drive(20, 0, box(door + 0.95, mid, 1, 0.4));
  assert.ok(side[LEFT] && !side[RIGHT] && !side[ROOF] && !side[FR] && !side[RR], `a post in the left door: ${side}`);

  const car = (x, z, vz) => ({ x, z, yaw: 0, vx: 0, vz, yawRate: 0, mass: 1400, inertia: 2000, width: 1.8, length: 4.4, offset: 0 });
  const [a, b] = [car(0, 0, 20), car(1.1, 3.8, 0)];
  assert.ok(collideCars(a, b) > 0);
  assert.ok(spotOn(a.x, a.z, 0, 1.8, 4.4, touched.x, touched.z)[0] > 0.2, 'the one behind is hit at its front left');
  assert.ok(spotOn(b.x, b.z, 0, 1.8, 4.4, touched.x, touched.z)[0] < -0.2, 'the one ahead at its rear right');
});

test('a car of the traffic that is rear ended keeps its nose; a wreck is crushed all over', () => {
  const a = /** @type {any} */ ({ id: 1, kind: { id: 'sedan', mass: 1400, width: 1.8, height: 1.45, length: 4.5 } });
  batter(a, 9, 0, [0.1, -1]);
  assert.ok(a.dent[RL] > 0.2 && a.dent[RR] > 0.2);
  for (const i of [FL, FR, LEFT, RIGHT, ROOF]) assert.equal(a.dent[i], 0);
  breakUp(a, makeRng(3).next, false);
  assert.ok(a.dent.every((v) => v >= 0.1 && v <= 1) && a.dent[ROOF] >= 0.5, a.dent.join());
});
