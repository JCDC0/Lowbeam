import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battered, bodyCost, crash, dentBy, loseTire, mendBody, mendTires, rise, spikeTires, stepTires, wheelCode, wheelIn, wheelSag } from '../src/vehicles/damage.js';
import { createVehicleState, placeVehicle, stepVehicle, DT } from '../src/vehicles/physics.js';
import { carById } from '../src/vehicles/specs.js';

const flat = () => ({ h: 0, surface: 'asphalt' });
const spec = carById('tsurugi');

function car() {
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  s.vz = 30;
  return s;
}

function drive(s, seconds, input = {}) {
  for (let t = 0; t < seconds; t += DT) stepVehicle(s, spec, { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...input }, flat, DT);
}

test('scrapes cost nothing, a wall at 120 km/h a tenth of the hull, and it takes many to end a car', () => {
  const s = car();
  assert.equal(crash(s, 0, -2), false);
  assert.equal(s.hull, 1);
  crash(s, 0, -40);
  assert.ok(s.hull < 0.92 && s.hull > 0.88, `hull ${s.hull}`);
  assert.ok(s.dent[0] > 0.2 && s.dent[1] > 0.2, 'pushed in at the front');
  assert.deepEqual(s.dent.slice(2), [0, 0, 0, 0, 0], 'and nowhere else');
  assert.equal(crash(s, 0, -70), false, 'one wall at 250 km/h is not the end');
  for (let i = 0; i < 20 && !s.totaled; i++) crash(s, 0, -44);
  assert.ok(s.totaled && s.hull === 0);
  assert.ok(s.tires.includes('gone') && s.parts.some((p) => p.kind === 'wheel'), 'a wheel comes off');
  s.fuel = 10;
  drive(s, 3, { throttle: 1 });
  assert.equal(s.engineOn, false, 'a totaled car drives no more');
  mendBody(s);
  assert.ok(!battered(s) && !s.totaled);
});

test('a blow from the left dents the left side and bursts a tire on it', () => {
  const s = car();
  crash(s, -32, 0);
  assert.ok(s.dent[4] > 0.3 && s.dent[5] === 0, `side ${s.dent}`);
  assert.deepEqual(s.tires, ['ok', 'ok', 'flat', 'ok']);
  const d = [0, 0, 0, 0, 0, 0, 0];
  dentBy(d, 0, 15);
  assert.ok(d[5] > 0 && d[4] === 0);
});

test('a strip bursts the wheels that cross it; a flat car is slower, grips less, pulls aside and loses the wheel if driven on', () => {
  const s = car();
  spikeTires(s, spec, { x: 0.9, z: 0, nx: 1, nz: 0, len: 1.4 });
  assert.deepEqual(s.tires, ['flat', 'ok', 'flat', 'ok']);
  assert.ok(bodyCost(s) > 1000);
  const whole = car();
  drive(s, 4, { throttle: 1 });
  drive(whole, 4, { throttle: 1 });
  assert.ok(s.speed < whole.speed - 1, `${s.speed} against ${whole.speed}`);
  assert.ok(s.gripF < 0.9 && s.gripR < 0.9);
  assert.ok(s.yaw > 0.02, `it does not pull: ${s.yaw}`);
  drive(s, 20, { throttle: 1 });
  assert.ok(s.tires.includes('gone'), 'the wheel comes off');
  assert.ok(s.parts.some((p) => p.kind === 'wheel'));
});

test('the wheel code packs four states and the car sags on the bad ones', () => {
  const code = wheelCode(['gone', 'ok', 'flat', 'ok']);
  assert.deepEqual([0, 1, 2, 3].map((i) => wheelIn(code, i)), [2, 0, 1, 0]);
  const sag = wheelSag(code, 0.33, 2.6, 1.5);
  assert.ok(sag.y < 0 && sag.roll < 0 && sag.pitch < 0, JSON.stringify(sag));
});

test('mendTires advances per-wheel clocks while not totaled, turning gone to flat then ok', () => {
  const s = car();
  s.tires = ['flat', 'ok', 'gone', 'ok'];
  s.tireRun = [200, 0, 350, 0];
  const crew = { flat: 14, gone: 30 };

  assert.deepEqual(mendTires(s, 10, null), []);
  s.totaled = true;
  assert.deepEqual(mendTires(s, 40, crew), []);
  assert.deepEqual(s.tireMend, [0, 0, 0, 0]);
  s.totaled = false;

  assert.deepEqual(mendTires(s, 10, crew), []);
  assert.equal(s.tireMend[0], 10);
  assert.equal(s.tireMend[2], 10);
  assert.deepEqual(mendTires(s, 4, crew), [{ wheel: 0, to: 'ok' }]);
  assert.equal(s.tires[0], 'ok');
  assert.equal(s.tireRun[0], 0);
  assert.equal(s.tireMend[0], 0);
  assert.equal(s.tires[2], 'gone');

  assert.deepEqual(mendTires(s, 20, crew), [{ wheel: 2, to: 'flat' }]);
  assert.equal(s.tires[2], 'flat');
  assert.equal(s.tireRun[2], 0);
  assert.equal(s.tireMend[2], 0);

  assert.deepEqual(mendTires(s, 14, crew), [{ wheel: 2, to: 'ok' }]);
  assert.deepEqual(s.tires, ['ok', 'ok', 'ok', 'ok']);

  s.tires[1] = 'flat';
  mendTires(s, 5, crew);
  loseTire(s, 1, 'gone');
  assert.equal(s.tireMend[1], 0);
  mendTires(s, 5, crew);
  rise(s, 0.5);
  assert.deepEqual(s.tireMend, [0, 0, 0, 0]);

  s.tires[0] = 'flat';
  s.speed = 60;
  s.contact = true;
  s.run = /** @type {any} */ ({ crew });
  for (let i = 0; i < 20 * 60; i++) {
    stepTires(s, 1 / 60);
    mendTires(s, 1 / 60, crew);
  }
  assert.equal(s.tires[0], 'ok', 'filled at 216 km/h too');
});
