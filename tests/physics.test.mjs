import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARS, carById } from '../src/vehicles/specs.js';
import { createVehicleState, placeVehicle, stepVehicle, DT } from '../src/vehicles/physics.js';
import { healthScale, thermalDerate } from '../src/vehicles/thermal.js';

const flat = (surface) => () => ({ h: 0, surface });

function dragRun(spec) {
  const g = flat('asphalt');
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, g);
  let t = 0;
  let quarter = 0;
  let top = 0;
  while (t < 60) {
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, g, DT);
    t += DT;
    if (!quarter && s.z >= 402) quarter = t;
    top = Math.max(top, s.speed * 3.6);
  }
  return { quarter, top };
}

function cornering(spec, surface, v = 20, gear = 2) {
  const g = flat(surface);
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, g);
  s.vz = v;
  s.gear = gear;
  let t = 0;
  let sum = 0;
  let n = 0;
  while (t < 6) {
    const throttle = Math.min(1, Math.max(0, (v - s.speed) * 0.4 + 0.15));
    stepVehicle(s, spec, { throttle, brake: 0, steer: t > 0.5 ? 0.5 : 0, handbrake: 0 }, g, DT);
    t += DT;
    if (t > 2.5) {
      sum += Math.abs(s.aLat);
      n++;
    }
  }
  return sum / n;
}

/** Asserts that ranking cars by `measure` gives the same order as ranking by their bar. */
function assertOrder(bar, measure, higherIsBetter = true) {
  const byBar = [...CARS].sort((a, b) => b.bars[bar] - a.bars[bar]).map((c) => c.id);
  const scored = CARS.map((c) => ({ id: c.id, v: measure(c) }));
  const byMeasure = scored.sort((a, b) => (higherIsBetter ? b.v - a.v : a.v - b.v)).map((c) => c.id);
  assert.deepEqual(byMeasure, byBar, `${bar}: ${JSON.stringify(scored)}`);
}

test('the Top Speed bar matches simulated top speed', () => {
  assertOrder('topSpeed', (c) => dragRun(c).top);
});

test('the Acceleration bar matches the simulated quarter mile', () => {
  assertOrder('accel', (c) => dragRun(c).quarter, false);
});

test('the Handling bar matches mean cornering grip on tarmac and gravel', () => {
  assertOrder('handling', (c) => (cornering(c, 'asphalt') + cornering(c, 'gravel')) / 2);
});

test('braking from 100 km/h stops the car and it stays parked', () => {
  for (const spec of CARS) {
    const g = flat('asphalt');
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, g);
    s.vz = 100 / 3.6;
    s.speed = s.vz;
    // Let go once stopped: holding the brake at rest selects reverse, which is tested below.
    let held = true;
    for (let i = 0; i < 120 * 6; i++) {
      if (s.speed < 0.5) held = false;
      stepVehicle(s, spec, { throttle: 0, brake: held ? 1 : 0, steer: 0, handbrake: 0 }, g, DT);
    }
    assert.ok(s.speed < 0.05, `${spec.id} still moving at ${s.speed}`);
    assert.ok(s.z < 40, `${spec.id} took ${s.z.toFixed(1)} m`);
  }
});

test('holding brake at rest selects reverse and backs up', () => {
  const spec = CARS[0];
  const g = flat('asphalt');
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, g);
  for (let i = 0; i < 240; i++) stepVehicle(s, spec, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, g, DT);
  assert.equal(s.gear, -1);
  assert.ok(s.vLong < -1, `vLong ${s.vLong}`);
});

test('a sharp crest at speed launches the car and it lands again', () => {
  const spec = CARS[0];
  // A 1.6 m cosine bump 36 m long at z = 100.
  const g = (x, z) => {
    const u = (z - 100) / 18;
    return { h: Math.abs(u) < 1 ? 0.8 * (1 + Math.cos(Math.PI * u)) : 0, surface: 'gravel' };
  };
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, g);
  s.vz = 32;
  let flew = false;
  for (let i = 0; i < 120 * 6; i++) {
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, g, DT);
    if (s.air && s.y - g(s.x, s.z).h > 0.3) flew = true;
  }
  assert.ok(flew, 'never left the ground');
  assert.equal(s.air, false);
});

/** A fresh car on flat ground, with helpers to step it with a fixed input. */
function rig(id, surface = 'asphalt', manual = false) {
  const spec = carById(id);
  const g = flat(surface);
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, g);
  const run = (seconds, input = {}, each) => {
    for (let t = 0; t < seconds; t += DT) {
      stepVehicle(s, spec, { throttle: 0, brake: 0, steer: 0, handbrake: 0, manual, ...input }, g, DT);
      if (each) each(t);
    }
  };
  const press = (key) => stepVehicle(s, spec, { throttle: 0, brake: 0, steer: 0, handbrake: 0, manual, [key]: true }, g, DT);
  return { spec, s, g, run, press };
}

test('manual transmission: no automatic upshift and limiter holds at redline', () => {
  const { spec, s, run } = rig('hayate', 'asphalt', true);
  run(4, { throttle: 1 });
  assert.equal(s.gear, 1, 'manual mode auto-upshifted');
  assert.ok(s.rpm >= spec.engine.redline - 100, `rpm ${s.rpm} should be near the redline ${spec.engine.redline}`);
  assert.ok(s.limiter > 0 || s.rpm <= spec.engine.redline + 50, 'limiter did not engage');
});

test('the manual selector runs N, R, 1 to the top gear for every car, at any speed', () => {
  for (const spec of CARS) {
    const { s, run, press } = rig(spec.id, 'asphalt', true);
    const order = [s.gear];
    for (let i = 0; i < spec.gears.length + 2; i++) {
      press('shiftUp');
      run(0.15);
      order.push(s.gear);
    }
    assert.deepEqual(order.slice(0, 5), [1, 2, 3, 4, 5].slice(0, 5), spec.id);
    assert.equal(s.gear, spec.gears.length, `${spec.id} stops at its top gear`);
    const down = [];
    for (let i = 0; i < spec.gears.length + 3; i++) {
      press('shiftDown');
      run(0.15);
      if (down[down.length - 1] !== s.gear) down.push(s.gear);
    }
    assert.equal(down[down.length - 1], 0, `${spec.id} ends in N, walked ${JSON.stringify(down)}`);
    assert.ok(down.includes(-1), `${spec.id} passes through R on the way down`);
    assert.ok(down.includes(1), `${spec.id} passes through 1st on the way down`);
  }
  assert.deepEqual(CARS.map((c) => c.gears.length), [5, 5, 6, 7, 5, 5, 5, 6]);
});

test('the manual selector steps N, R, 1 with a single tap, in both directions', () => {
  for (const spec of CARS) {
    const { s, run, press } = rig(spec.id, 'asphalt', true);
    s.gear = 1;
    press('shiftDown');
    run(0.15);
    assert.equal(s.gear, -1, `${spec.id} down from 1 goes to R`);
    press('shiftDown');
    run(0.15);
    assert.equal(s.gear, 0, `${spec.id} down from R goes to N`);
    press('shiftDown');
    run(0.15);
    assert.equal(s.gear, 0, `${spec.id} stops at N`);
    press('shiftUp');
    run(0.15);
    assert.equal(s.gear, -1, `${spec.id} up from N goes to R`);
    press('shiftUp');
    run(0.15);
    assert.equal(s.gear, 1, `${spec.id} up from R goes to 1`);
  }
});

test('manual: W is always throttle and the gear sets the direction', () => {
  const { s, run, press } = rig('hayate', 'asphalt', true);
  press('shiftDown');
  run(0.15);
  assert.equal(s.gear, -1);
  run(3, { throttle: 1 });
  assert.ok(s.vLong < -1.5, `reversing at ${s.vLong}`);
});

test('neutral bounces on the limiter without driving the car or blowing', () => {
  for (const spec of CARS) {
    const { s, run, press } = rig(spec.id, 'asphalt', true);
    press('shiftDown');
    run(0.15);
    press('shiftDown');
    run(0.15);
    assert.equal(s.gear, 0, spec.id);
    let peak = 0;
    let cuts = 0;
    let wasCut = false;
    run(4, { throttle: 1 }, () => {
      peak = Math.max(peak, s.rpm);
      const cut = s.limiter > 0;
      if (cut && !wasCut) cuts++;
      wasCut = cut;
    });
    assert.ok(peak > spec.engine.redline - 300, `${spec.id} only reached ${peak.toFixed(0)}`);
    assert.ok(peak <= spec.engine.redline + 150, `${spec.id} peaked at ${peak.toFixed(0)}, redline ${spec.engine.redline}`);
    assert.ok(cuts >= 4, `${spec.id} cut the limiter ${cuts} times`);
    assert.ok(Math.abs(s.vLong) < 0.2, `${spec.id} moved ${s.vLong}`);
    run(6);
    assert.ok(s.rpm < spec.engine.idle + 300, `${spec.id} rpm ${s.rpm} did not fall back`);
  }
});

test('a loose launch revs to the limiter instead of holding a fixed rpm', () => {
  for (const id of ['rampart', 'vespera']) {
    const { spec, s, run } = rig(id, 'gravel');
    let reached = 0;
    let spun = 0;
    let t0 = 0;
    run(2, { throttle: 1 }, (t) => {
      t0 = t;
      if (!reached && s.rpm >= spec.engine.redline - 250) reached = t0;
      spun = Math.max(spun, s.wheelspin);
    });
    assert.ok(reached > 0 && reached < 2, `${id} reached ${spec.engine.redline} rpm at ${reached}s`);
    assert.ok(spun > 0.5, `${id} spin ${spun}`);
  }
});

test('a car on full throttle and full lock does not spin by itself, and the hand brake still turns it round', () => {
  for (const spec of CARS) {
    const { s, run } = rig(spec.id, 'asphalt', false);
    s.vz = 42;
    s.gear = 4;
    let slide = 0;
    run(4, { throttle: 1, steer: 1 }, () => { slide = Math.max(slide, Math.abs(Math.atan2(s.vLat, s.vLong))); });
    assert.ok(slide < 0.2, `${spec.id} slid ${slide.toFixed(2)} rad`);
    s.vx = Math.sin(s.yaw) * 28;
    s.vz = Math.cos(s.yaw) * 28;
    run(1, { throttle: 0.5, steer: 1, handbrake: 1 }, () => { slide = Math.max(slide, Math.abs(Math.atan2(s.vLat, s.vLong))); });
    assert.ok(slide > 0.7, `${spec.id} only slid ${slide.toFixed(2)} rad on the hand brake`);
  }
});

test('the revs go by the pedal alone while the car spins: off it they fall, whatever the wheels do', () => {
  const { s, run } = rig('rampart', 'asphalt', true);
  s.gear = 2;
  s.vz = 25;
  run(0.6, { throttle: 0, steer: 1, handbrake: 1 });
  assert.ok(s.spun, 'not in a spin');
  let last = s.rpm;
  let rose = 0;
  run(0.8, { throttle: 0, steer: 1, handbrake: 1 }, () => {
    if (s.spun) rose = Math.max(rose, s.rpm - last);
    last = s.rpm;
  });
  assert.ok(rose < 5, `the revs rose ${rose.toFixed(0)} with no throttle`);
});

test('rpm follows the driven wheels, not the car heading, in a spin', () => {
  const { s, run } = rig('rampart', 'gravel', true);
  s.gear = 2;
  s.vz = 22;
  const rpms = [];
  let swept = 0;
  let last = s.yaw;
  run(5, { throttle: 1, steer: 1, handbrake: 1 }, (t) => {
    swept += Math.abs(s.yaw - last);
    last = s.yaw;
    if (t > 1.4 && s.spun) rpms.push(s.rpm);
  });
  assert.ok(swept > Math.PI, `only turned ${swept} rad`);
  const lo = Math.min(...rpms);
  const hi = Math.max(...rpms);
  assert.ok((hi - lo) / hi < 0.15, `rpm swung ${lo.toFixed(0)} to ${hi.toFixed(0)} while the car spun`);
});

test('a standing full-throttle launch is smooth', () => {
  for (const surface of ['asphalt', 'gravel']) {
    for (const spec of CARS) {
      const { s, run } = rig(spec.id, surface);
      let lowest = 0;
      let peak = 0;
      run(5, { throttle: 1 }, () => {
        assert.ok(Number.isFinite(s.rpm) && Number.isFinite(s.slip), `${spec.id} ${surface}`);
        lowest = Math.min(lowest, s.vLong);
        peak = Math.max(peak, s.rpm);
      });
      assert.ok(lowest > -0.05, `${spec.id} ${surface} rolled back ${lowest}`);
      assert.ok(peak < spec.engine.redline + 600, `${spec.id} ${surface} rpm ${peak}`);
    }
  }
});

test('the speedometer speed is the speed of travel, not its forward part', () => {
  const { s, run } = rig('hayate', 'gravel');
  s.vx = 15;
  s.vz = 0;
  s.speed = 15;
  run(0.05);
  assert.ok(Math.abs(s.vLong) < 14.5, 'moving sideways to the heading');
  assert.ok(s.speed > 13, `speed ${s.speed}`);
});

test('a downshift at crawling speed drops straight to the gear that fits', () => {
  const crawl = rig('hayate', 'asphalt', true);
  crawl.s.gear = 5;
  crawl.s.vz = 2;
  crawl.s.speed = 2;
  crawl.press('shiftDown');
  assert.equal(crawl.s.gear, 1, `5th at 2 m/s went to gear ${crawl.s.gear}`);
  crawl.run(1);
  assert.ok(crawl.s.blowCount === 0, 'a crawl downshift banged the engine');
  assert.equal(crawl.s.damage, 0);

  const rolling = rig('hayate', 'asphalt', true);
  rolling.s.gear = 5;
  rolling.s.vz = 28;
  rolling.s.speed = 28;
  rolling.press('shiftDown');
  assert.equal(rolling.s.gear, 4, `5th at 28 m/s went to gear ${rolling.s.gear}`);
  rolling.run(1);
  assert.ok(rolling.s.blowCount === 0, 'a rolling downshift banged the engine');
});

test('a crawl downshift picks the gear the engine can actually pull', () => {
  for (const spec of CARS) {
    const { s, run, press } = rig(spec.id, 'asphalt', true);
    s.gear = spec.gears.length;
    s.vz = 1;
    s.speed = 1;
    press('shiftDown');
    assert.equal(s.gear, 1, `${spec.id} at walking pace went to gear ${s.gear}`);
    let peak = 0;
    run(2, { throttle: 1 }, () => {
      peak = Math.max(peak, s.rpm);
    });
    assert.equal(s.blowCount, 0, `${spec.id} banged itself crawling`);
    assert.ok(peak < spec.engine.redline + 150, `${spec.id} revved to ${peak.toFixed(0)} crawling`);
  }
});

test('shifting down at speed is allowed, and a money shift costs the engine a third, once', () => {
  const { spec, s, run, press } = rig('hayate', 'asphalt', true);
  s.gear = 3;
  s.vz = 40;
  s.speed = 40;
  press('shiftDown');
  assert.equal(s.gear, 2, 'the downshift was refused');
  run(0.4);
  assert.equal(s.blowCount, 1, `rpm ${s.rpm.toFixed(0)}`);
  assert.ok(s.damage >= 0.35 && s.damage < 0.6, `damage ${s.damage}`);
  run(3, { throttle: 1 });
  assert.ok(s.engineOn && s.blowCount === 1);

  const safe = rig('hayate', 'asphalt', true);
  safe.s.gear = 3;
  safe.s.vz = 15;
  safe.s.speed = 15;
  safe.press('shiftDown');
  safe.run(1);
  assert.equal(safe.s.gear, 2);
  assert.ok(safe.s.damage < 0.01, 'a normal downshift hurt the engine');
  assert.equal(spec.engine.blowRpm, 11000);
});

test('selecting reverse while moving forward is a money shift', () => {
  const slow = rig('vespera', 'asphalt', true);
  slow.s.gear = 1;
  slow.s.vz = 10;
  slow.s.speed = 10;
  slow.press('shiftDown');
  slow.run(0.4);
  assert.equal(slow.s.gear, -1);
  assert.ok(slow.s.blowCount === 0, 'reverse at 36 km/h should only scrub speed');

  const { s, run, press } = rig('vespera', 'asphalt', true);
  s.gear = 1;
  s.vz = 40;
  s.speed = 40;
  press('shiftDown');
  run(0.4);
  assert.equal(s.gear, -1);
  assert.equal(s.blowCount, 1, 'reverse at 144 km/h did the engine no harm');
});

test('over-revving builds damage and heat without a bang', () => {
  const { s, run } = rig('hayate', 'asphalt', true);
  s.gear = 2;
  s.vz = 33;
  s.speed = 33;
  const before = s.temp;
  let peak = 0;
  run(2.5, { throttle: 0 }, () => {
    peak = Math.max(peak, s.overrev);
  });
  assert.ok(peak > 0.1, `over-rev ${peak}`);
  assert.ok(s.damage > 0.02 && s.damage < 1, `damage ${s.damage}`);
  assert.equal(s.blowCount, 0);
  assert.ok(s.temp > before, 'no extra heat');
});

test('no revs kill an engine: a ruined one pulls about half as hard, and for good', () => {
  for (const spec of CARS) {
    const speeds = [0, 1].map((damage) => {
      const { s, run } = rig(spec.id, 'asphalt');
      s.damage = damage;
      run(20, { throttle: 1, nitrous: true });
      assert.ok(s.engineOn && !s.totaled);
      return s.speed;
    });
    assert.ok(speeds[1] > 25 && speeds[1] < speeds[0] * 0.95, `${spec.id}: ${speeds.map((v) => (v * 3.6).toFixed(0))} km/h`);
  }
  assert.ok(healthScale(/** @type {any} */ ({ damage: 0.75 })) >= 0.849 && Math.abs(healthScale(/** @type {any} */ ({ damage: 1 })) - 0.55) < 1e-9);
});

test('the key stops the engine: it rolls on, cools about three times faster, and takes a moment to start', () => {
  const { s, run } = rig('hayate', 'asphalt');
  run(6, { throttle: 1 });
  s.temp = 110;
  s.ignition = false;
  run(10, {});
  assert.equal(s.engineOn, false);
  assert.ok(s.temp < 95, `still ${s.temp.toFixed(0)} C`);
  s.ignition = true;
  s.starting = 0.7;
  run(0.5, {});
  assert.equal(s.engineOn, false);
  run(0.4, {});
  assert.ok(s.engineOn);
});

test('heat past the red threshold takes power away', () => {
  assert.equal(thermalDerate(100), 1);
  assert.ok(Math.abs(thermalDerate(120) - 0.7) < 1e-9);
  assert.ok(thermalDerate(115) < thermalDerate(110));
  const cold = rig('hayate', 'asphalt', true);
  const hot = rig('hayate', 'asphalt', true);
  for (const r of [cold, hot]) {
    r.s.gear = 3;
    r.s.vz = 20;
    r.s.speed = 20;
  }
  cold.run(3, { throttle: 1 });
  hot.run(3, { throttle: 1 }, () => {
    hot.s.temp = 120;
  });
  const gained = (r) => r.s.speed - 20;
  assert.ok(gained(hot) < gained(cold) * 0.85, `hot gained ${gained(hot)} cold ${gained(cold)}`);
});

test('tarmac grip is high for the sports cars and gravel grip is untouched', () => {
  const asphalt = Object.fromEntries(CARS.map((c) => [c.id, cornering(c, 'asphalt') / 9.81]));
  assert.ok(asphalt.hayate > 1.35 && asphalt.hayate < 1.6, JSON.stringify(asphalt));
  assert.ok(asphalt.vespera > 1.4 && asphalt.vespera < 1.7, JSON.stringify(asphalt));
  assert.ok(asphalt.rampart > 1.1 && asphalt.rampart < asphalt.hayate, JSON.stringify(asphalt));
  const gravel = Object.fromEntries(CARS.map((c) => [c.id, cornering(c, 'gravel') / 9.81]));
  const was = { hayate: 0.8, rampart: 0.61, vespera: 0.62 };
  for (const id of Object.keys(was)) assert.ok(Math.abs(gravel[id] - was[id]) / was[id] < 0.03, `${id} gravel ${gravel[id]}`);
});

test('downforce adds grip with speed on tarmac and none on gravel', () => {
  const vespera = carById('vespera');
  const slow = cornering(vespera, 'asphalt', 22, 3) / 9.81;
  const fast = cornering(vespera, 'asphalt', 50, 5) / 9.81;
  assert.ok(fast > slow * 1.12, `slow ${slow.toFixed(2)} g, fast ${fast.toFixed(2)} g`);
  const rampart = carById('rampart');
  const rSlow = cornering(rampart, 'asphalt', 22, 3) / 9.81;
  const rFast = cornering(rampart, 'asphalt', 50, 5) / 9.81;
  assert.ok(fast / slow > rFast / rSlow, 'the exotic should gain more from downforce than the muscle car');
  const bare = { ...vespera, aero: { front: 0, rear: 0 } };
  const withWing = cornering(vespera, 'gravel', 30, 3);
  const without = cornering(bare, 'gravel', 30, 3);
  assert.ok(Math.abs(withWing - without) / without < 0.005, `gravel ${without} with downforce ${withWing}`);
  assert.ok(cornering(vespera, 'asphalt', 50, 5) > cornering(bare, 'asphalt', 50, 5) * 1.1, 'no gain on tarmac');
});

test('tarmac grip falls in wet weather while gravel and dirt do not change', () => {
  const hayate = carById('hayate');
  const gDry = flat('asphalt');
  const gWet = flat('asphalt');

  const sDry = createVehicleState(hayate);
  sDry.wet = 0;
  placeVehicle(sDry, hayate, 0, 0, 0, gDry);
  sDry.vz = 100 / 3.6;
  sDry.speed = 100 / 3.6;
  sDry.gear = 3;
  let t = 0;
  while (sDry.speed > 0.3 && t < 15) {
    stepVehicle(sDry, hayate, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, gDry, DT);
    t += DT;
  }

  const sWet = createVehicleState(hayate);
  sWet.wet = 1;
  placeVehicle(sWet, hayate, 0, 0, 0, gWet);
  sWet.vz = 100 / 3.6;
  sWet.speed = 100 / 3.6;
  sWet.gear = 3;
  t = 0;
  while (sWet.speed > 0.3 && t < 15) {
    stepVehicle(sWet, hayate, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, gWet, DT);
    t += DT;
  }

  const ratio = sWet.z / sDry.z;
  assert.ok(ratio > 1.08 && ratio < 1.22, `wet braking distance should be ~1.15x dry, got ${ratio.toFixed(2)} (${sDry.z.toFixed(1)} m vs ${sWet.z.toFixed(1)} m)`);

  for (const surf of ['gravel', 'dirt', 'grass']) {
    const sGravelDry = createVehicleState(hayate);
    sGravelDry.wet = 0;
    const gSurf = flat(surf);
    placeVehicle(sGravelDry, hayate, 0, 0, 0, gSurf);
    sGravelDry.vz = 100 / 3.6;
    sGravelDry.speed = 100 / 3.6;
    sGravelDry.gear = 3;
    t = 0;
    while (sGravelDry.speed > 0.3 && t < 15) {
      stepVehicle(sGravelDry, hayate, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, gSurf, DT);
      t += DT;
    }

    const sGravelWet = createVehicleState(hayate);
    sGravelWet.wet = 1;
    placeVehicle(sGravelWet, hayate, 0, 0, 0, gSurf);
    sGravelWet.vz = 100 / 3.6;
    sGravelWet.speed = 100 / 3.6;
    sGravelWet.gear = 3;
    t = 0;
    while (sGravelWet.speed > 0.3 && t < 15) {
      stepVehicle(sGravelWet, hayate, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, gSurf, DT);
      t += DT;
    }

    assert.equal(sGravelDry.z.toFixed(2), sGravelWet.z.toFixed(2), `${surf} braking distance must not change with wetness`);
  }
});

test('a car that comes out of a spin in too low a gear keeps its engine', () => {
  const road = () => ({ h: 0, surface: 'asphalt' });
  for (const spec of CARS) {
    for (const [kmh, gear, slip] of [[130, 1, 0], [30, 2, 80], [90, -1, 0]]) {
      const s = createVehicleState(spec);
      placeVehicle(s, spec, 0, 0, 0, road);
      Object.assign(s, { ignition: true, engineOn: true, gear, slip, vz: kmh / 3.6, speed: kmh / 3.6 });
      // Sideways and turning at first, then a hit straightens it.
      Object.assign(s, { yaw: 1, yawRate: 2 });
      stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, road, 1 / 120);
      assert.ok(s.spun);
      Object.assign(s, { yaw: 0, yawRate: 0, gear, slip, vx: 0, vz: kmh / 3.6 });
      for (let i = 0; i < 240; i++) stepVehicle(s, spec, { throttle: gear < 0 ? 0 : 1, brake: 0, steer: 0, handbrake: 0 }, road, 1 / 120);
      assert.ok(s.blowCount === 0 && s.damage < 0.1, `${spec.id} at ${kmh} km/h in ${gear}: ${s.damage.toFixed(2)}`);
    }
  }
});

test('the edge of a quay does not throw a car up that comes down half on it', () => {
  const spec = CARS[0];
  const quay = (/** @type {number} */ x) => ({ h: x > 0 ? 2 : -6, surface: 'concrete' });
  for (const v of [8, 20]) {
    for (const yaw of [0, 0.7, Math.PI / 2]) {
      const s = createVehicleState(spec);
      placeVehicle(s, spec, -4, 0, yaw, quay);
      Object.assign(s, { y: 1.5, air: true, vx: v });
      let top = -Infinity;
      for (let i = 0; i < 240; i++) {
        stepVehicle(s, spec, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, quay);
        top = Math.max(top, s.y);
      }
      assert.ok(top < 4, `at ${v} m/s and ${yaw} rad it flew ${top.toFixed(0)} m high`);
    }
  }
});

test('a drift lasts on the throttle, closes with the wheel straight, and gives no speed back', () => {
  for (const spec of CARS.slice(0, 5)) {
    const s = createVehicleState(spec);
    Object.assign(s, { vz: 33, speed: 33, gear: 3, engineOn: true, ignition: true });
    const drive = (seconds, more) => {
      for (let i = 0; i < seconds * 120; i++) stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0, ...more }, () => ({ h: 0, surface: 'asphalt' }), 1 / 120);
      const f = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
      const l = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
      return { v: Math.hypot(f, l), across: Math.abs(Math.atan2(l, f)) };
    };
    drive(0.5, { steer: 0.8 });
    const began = drive(0.6, { steer: 1, handbrake: 1, throttle: 0.6 });
    const held = drive(2, { steer: 0.5 });
    assert.ok(held.across > 0.25 && held.across < 0.6, `${spec.id} slides at ${held.across.toFixed(2)} rad after 2 s`);
    assert.ok(held.v > began.v * 0.8, `${spec.id} keeps its way: ${began.v.toFixed(0)} to ${held.v.toFixed(0)} m/s`);
    const quarter = drive(0.4, {});
    assert.ok(quarter.v < held.v + 2.5, `${spec.id} shoots off: ${held.v.toFixed(1)} to ${quarter.v.toFixed(1)} m/s`);
    assert.ok(drive(1.2, {}).across < 0.06, `${spec.id} comes straight`);
  }
});
