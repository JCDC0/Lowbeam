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

test('a garage with cheap tires takes less for the tires and the same for the panels', () => {
  const s = car();
  s.hull = 0.5;
  const panels = bodyCost(s);
  s.tires = ['flat', 'gone', 'gone', 'flat'];
  assert.equal(bodyCost(s, 0.5) - panels, (bodyCost(s) - panels) / 2);
  assert.equal(bodyCost(s, 1), bodyCost(s));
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

test('a missing or flat wheel pulls as specified, rear lets the tail out, 60 % holds straight, and three wheels shudder without hopping', (t) => {
  const deg = (r) => (r * 180) / Math.PI;
  const runAt = (tires, speed, seconds, inputFn) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    s.tires = /** @type {any} */ ([...tires]);
    s.gear = 3;
    s.vz = speed;
    s.speed = speed;
    let peakY = 0;
    let peakRoll = 0;
    let peakSlide = 0;
    let hopped = false;
    for (let time = 0; time < seconds; time += DT) {
      const inp = typeof inputFn === 'function' ? inputFn(s, time) : inputFn;
      stepVehicle(s, spec, { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...inp }, flat, DT);
      peakY = Math.max(peakY, Math.abs(s.ride.y));
      peakRoll = Math.max(peakRoll, Math.abs(s.ride.roll));
      peakSlide = Math.max(peakSlide, Math.abs(Math.atan2(s.vLat, Math.max(1, s.vLong))));
      if (s.air || Math.abs(s.y) > 1e-4) hopped = true;
    }
    return { s, peakY, peakRoll, peakSlide, hopped };
  };
  const v60 = 60 / 3.6;
  const goneL = runAt(['gone', 'ok', 'ok', 'ok'], v60, 1.3, {});
  const goneR = runAt(['ok', 'gone', 'ok', 'ok'], v60, 1.3, {});
  const flatL = runAt(['flat', 'ok', 'ok', 'ok'], v60, 1.3, {});
  const flatR = runAt(['ok', 'flat', 'ok', 'ok'], v60, 1.3, {});
  const rearL = runAt(['ok', 'ok', 'gone', 'ok'], v60, 1.3, {});
  const rearR = runAt(['ok', 'ok', 'ok', 'gone'], v60, 1.3, {});
  const good = runAt(['ok', 'ok', 'ok', 'ok'], v60, 1.3, {});
  const rest = runAt(['gone', 'ok', 'ok', 'ok'], 0, 1.3, {});

  t.diagnostic(`goneL=${deg(goneL.s.yaw).toFixed(2)}deg goneR=${deg(goneR.s.yaw).toFixed(2)}deg flatL=${deg(flatL.s.yaw).toFixed(2)}deg flatR=${deg(flatR.s.yaw).toFixed(2)}deg rearL=${deg(rearL.s.yaw).toFixed(2)}deg rearR=${deg(rearR.s.yaw).toFixed(2)}deg rideY=${goneL.peakY.toFixed(4)}m rideRoll=${goneL.peakRoll.toFixed(4)}rad`);

  assert.ok(deg(goneL.s.yaw) >= 9 && deg(goneL.s.yaw) <= 14, `front left gone ${deg(goneL.s.yaw).toFixed(2)} deg`);
  assert.ok(deg(goneR.s.yaw) <= -9 && deg(goneR.s.yaw) >= -14, `front right gone ${deg(goneR.s.yaw).toFixed(2)} deg`);
  assert.ok(deg(flatL.s.yaw) >= 3 && deg(flatL.s.yaw) <= 5, `front left flat ${deg(flatL.s.yaw).toFixed(2)} deg`);
  assert.ok(deg(flatR.s.yaw) <= -3 && deg(flatR.s.yaw) >= -5, `front right flat ${deg(flatR.s.yaw).toFixed(2)} deg`);

  const rearRatio = Math.abs(rearL.s.yaw) / Math.abs(goneL.s.yaw);
  assert.ok(rearRatio > 0.35 && rearRatio < 0.7, `rear gone ratio ${rearRatio.toFixed(2)}`);
  assert.ok(Math.abs(rearL.s.yaw + rearR.s.yaw) < 1e-6);

  assert.equal(good.s.yaw, 0);
  assert.equal(good.s.tirePull, 0);
  assert.equal(rest.s.yaw, 0);

  const slideGood = runAt(['ok', 'ok', 'ok', 'ok'], 20, 1.5, { throttle: 1, steer: -0.35 });
  const slideRear = runAt(['ok', 'ok', 'gone', 'ok'], 20, 1.5, { throttle: 1, steer: -0.35 });
  t.diagnostic(`tailOut good=${slideGood.peakSlide.toFixed(4)}rad rearGone=${slideRear.peakSlide.toFixed(4)}rad`);
  assert.ok(slideRear.peakSlide > slideGood.peakSlide, `rear gone slide ${slideRear.peakSlide.toFixed(4)} vs ${slideGood.peakSlide.toFixed(4)}`);

  for (const [tires, side] of /** @type {const} */ ([[['gone', 'ok', 'ok', 'ok'], 1], [['ok', 'gone', 'ok', 'ok'], -1]])) {
    const held = runAt(tires, v60, 2, (s) => ({ throttle: 0.4, steer: Math.max(-0.6, Math.min(0.6, s.yaw * 4 + s.yawRate * 0.8)) }));
    assert.ok(Math.abs(deg(held.s.yaw)) < 2, `held yaw ${deg(held.s.yaw).toFixed(2)} deg`);
    const over = runAt(tires, v60, 1.3, { steer: 0.6 * side });
    assert.ok(over.s.yaw * side < 0, `60% steer overcomes pull: ${deg(over.s.yaw).toFixed(2)} deg`);
  }

  assert.equal(goneL.hopped, false);
  assert.ok(goneL.peakY > 0.005 && goneL.peakY < 0.08, `ride.y ${goneL.peakY}`);
  assert.ok(goneL.peakRoll > 0.005 && goneL.peakRoll < 0.09, `ride.roll ${goneL.peakRoll}`);

  const sOk = car();
  sOk.tires = ['ok', 'ok', 'ok', 'ok'];
  sOk.speed = 16;
  sOk.contact = true;
  stepTires(sOk, DT);
  sOk.wheelAngle += Math.PI * 6;
  stepTires(sOk, DT);
  assert.equal(sOk.ride.vy, 0);
  assert.equal(sOk.ride.vr, 0);

  const sSlow = car();
  sSlow.tires = ['gone', 'ok', 'ok', 'ok'];
  sSlow.speed = 3.9;
  sSlow.contact = true;
  stepTires(sSlow, DT);
  sSlow.wheelAngle += Math.PI * 6;
  stepTires(sSlow, DT);
  assert.equal(sSlow.ride.vy, 0);
  assert.equal(sSlow.ride.vr, 0);

  const sFast = car();
  sFast.tires = ['gone', 'ok', 'ok', 'ok'];
  sFast.speed = v60;
  sFast.contact = true;
  stepTires(sFast, DT);
  sFast.wheelAngle += Math.PI * 2 + 0.1;
  stepTires(sFast, DT);
  const vy1 = sFast.ride.vy;
  const vr1 = sFast.ride.vr;
  assert.ok(vy1 !== 0 && vr1 !== 0);
  sFast.wheelAngle += Math.PI * 2;
  stepTires(sFast, DT);
  assert.ok(sFast.ride.vy === 0 && sFast.ride.vr === 0, 'alternating kick cancels bias');
});
