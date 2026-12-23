import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/vehicles/specs.js';
import { DT, createVehicleState, jolt, placeVehicle, stepVehicle } from '../src/vehicles/physics.js';
import { TRAVEL, createRide, rockRide, stepRide } from '../src/vehicles/ride.js';
import { HOP_MAX, launch, rolledOffset, stepHop } from '../src/traffic/tumble.js';
import { createMotion, stepMotion } from '../src/traffic/motion.js';
import { Impact, LENS_MAX, severity } from '../src/render/impact.js';

const flat = () => ({ h: 0, surface: 'asphalt' });
const drive = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

test('the body dives, leans, stays in its travel and comes to rest', () => {
  const r = createRide();
  for (let i = 0; i < 120; i++) stepRide(r, -9, 8, 1, 0, 1 / 60);
  assert.ok(r.pitch > 0.03 && r.roll > 0.03, `${r.pitch} ${r.roll}`);
  rockRide(r, -30, 30);
  let far = 0;
  for (let i = 0; i < 300; i++) {
    stepRide(r, 0, 0, 1, 0, 1 / 60);
    far = Math.max(far, Math.abs(r.roll) / TRAVEL.roll, Math.abs(r.pitch) / TRAVEL.pitch, Math.abs(r.y) / TRAVEL.y);
  }
  assert.ok(far <= 1 + 1e-9);
  assert.ok(Math.abs(r.pitch) + Math.abs(r.roll) + Math.abs(r.y) < 0.002);
});

test('a hard hit lifts the player off the road and they land on their wheels; a tap does not', () => {
  const spec = CARS[0];
  const run = (dv) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    s.vz = 25;
    for (let i = 0; i < 30; i++) stepVehicle(s, spec, drive, flat, DT);
    s.vz -= dv;
    jolt(s, 0, -dv);
    let top = 0;
    for (let i = 0; i < 360; i++) {
      stepVehicle(s, spec, drive, flat, DT);
      top = Math.max(top, s.y);
    }
    return { top, s };
  };
  const hard = run(18);
  assert.ok(hard.top > 0.2 && hard.top < 1.2, `${hard.top}`);
  assert.equal(hard.s.air, false);
  assert.ok(Math.abs(hard.s.pitch) < 0.01 && Math.abs(hard.s.roll) < 0.01);
  assert.equal(run(4).top, 0);
});

test('the wheels go light over a crest and grip less there', () => {
  const spec = CARS[0];
  const hill = (x, z) => ({ h: 3 * Math.cos(z / 40), surface: 'asphalt' });
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, -60, 0, hill);
  s.vz = 22;
  let light = 1;
  let heavy = 1;
  for (let i = 0; i < 600; i++) {
    stepVehicle(s, spec, { ...drive, throttle: 0.4 }, hill, DT);
    light = Math.min(light, s.press);
    heavy = Math.max(heavy, s.press);
  }
  assert.ok(light < 0.95 && heavy > 1.05, `${light} ${heavy}`);
});

const car = (mode, id = 1, mass = 1400) => ({ id, mode, kind: { mass, width: 1.8, height: 1.4, length: 4.4 }, hop: /** @type {any} */ (null) });

test('a knocked car hops and stands on its wheels again', () => {
  const a = car('knocked');
  launch(a, 14, 1500, 5, -8);
  assert.ok(a.hop && a.hop.vy > 0 && a.hop.vy <= HOP_MAX);
  for (let i = 0; i < 300 && a.hop; i++) stepHop(a, 1 / 60);
  assert.equal(a.hop, null);
  const soft = car('knocked');
  launch(soft, 5, 1500, 2, 0);
  assert.equal(soft.hop, null);
});

test('a wreck hit hard goes over and lies on a side or its roof; a bus does not', () => {
  let over = 0;
  for (let id = 0; id < 20; id++) {
    const a = car('wreck', id);
    launch(a, 26, 1700, (id % 9) - 4, -10);
    for (let i = 0; i < 600; i++) stepHop(a, 1 / 60);
    if (a.hop) {
      over++;
      assert.ok(a.hop.done);
      assert.ok(Math.abs(a.hop.roll / (Math.PI / 2) - Math.round(a.hop.roll / (Math.PI / 2))) < 1e-9);
    }
    const bus = car('wreck', id, 11000);
    launch(bus, 26, 1700, (id % 9) - 4, -10);
    for (let i = 0; i < 600; i++) stepHop(bus, 1 / 60);
    assert.equal(bus.hop, null, 'the bus stands');
  }
  assert.ok(over >= 8, `${over} of 20 went over`);
});

test('a rolled car touches the ground with its lowest corner', () => {
  const out = { x: 0, y: 0 };
  for (let roll = -4; roll < 4; roll += 0.1) {
    rolledOffset(roll, 1.8, 1.4, out);
    const low = Math.min(...[[-0.9, 0], [0.9, 0], [-0.9, 1.4], [0.9, 1.4]].map(([x, y]) => out.y + x * Math.sin(roll) + y * Math.cos(roll)));
    assert.ok(Math.abs(low) < 1e-9, `${roll}: ${low}`);
  }
});

test('traffic lies on the slope, leaves a sharp crest at speed and not a gentle one', () => {
  const fly = (v, h) => {
    const ground = (x, z) => h(z);
    const a = { id: 1, x: 0, y: h(-60), z: -60, yaw: 0, vx: 0, vz: v, speed: v, mode: 'drive', kind: { mass: 1500, width: 1.8, length: 4.5 } };
    const m = createMotion();
    let gap = 0;
    for (let i = 0; i < 60 * 8; i++) {
      stepMotion(m, a, ground, 1 / 60);
      gap = Math.max(gap, m.y - a.y);
      a.z += v / 60;
      a.y = h(a.z);
      assert.ok(Number.isFinite(m.y + m.pitch + m.ride.roll));
    }
    return { gap, m };
  };
  const brow = (z) => (Math.abs(z) < 18 ? 0.8 * (1 + Math.cos((Math.PI * z) / 18)) : 0);
  assert.ok(fly(45, brow).gap > 0.3, 'flies over the brow');
  assert.ok(fly(8, brow).gap < 0.02, 'follows it slowly');
  const slope = fly(20, (z) => z * 0.06);
  assert.ok(slope.gap < 0.02);
  assert.ok(Math.abs(slope.m.pitch - Math.atan(0.06)) < 0.005);
});

test('a harder hit bulges and shakes more, and both die away', () => {
  const run = (hit) => {
    const im = new Impact();
    im.hit(hit);
    const shock = im.trauma;
    let top = 0;
    for (let i = 0; i < 90; i++) {
      im.step(1 / 60);
      top = Math.max(top, im.lens);
    }
    return { top, shock, im };
  };
  const [tap, knock, crash] = [run(3), run(8), run(20)];
  assert.ok(tap.top < knock.top && knock.top < crash.top);
  assert.ok(tap.shock < knock.shock && knock.shock < crash.shock);
  assert.ok(Math.abs(crash.top - LENS_MAX) < 0.04, `${crash.top}`);
  assert.ok(Math.abs(crash.im.lens) < 0.01 && crash.im.trauma === 0);
  assert.equal(severity(1), 0);
  assert.equal(run(1).top, 0);
});
