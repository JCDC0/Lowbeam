import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLUTTER, CLUTTER_RULES, Clutter, impactCost } from '../src/world/clutter.js';
import { clutterSample } from '../src/audio/clutter-samples.js';
import { Cash, MONEY } from '../src/race/cash.js';

const flat = () => 0;

test('all clutter specs have valid dimensions, 3 to 9 parts, noise sound kinds and light impact cost', () => {
  const expected = ['stall', 'tin', 'crate', 'chair', 'table', 'laundry', 'bamboo', 'cart', 'neon', 'trash', 'barrel'];
  for (const k of expected) {
    const spec = CLUTTER[k];
    assert.ok(spec, `missing ${k}`);
    assert.ok(spec.mass > 0 && spec.w > 0 && spec.h > 0 && spec.d > 0);
    assert.ok(spec.parts >= 3 && spec.parts <= 9, `${k} parts=${spec.parts}`);
    assert.ok(['tin', 'wood', 'plastic'].includes(spec.sound), `${k} sound=${spec.sound}`);
    const cost = impactCost(spec, 1200);
    assert.ok(cost.loss >= 0.02 && cost.loss <= 0.06, `${k} loss=${cost.loss}`);
    assert.ok(cost.hull > 0 && cost.hull < 0.004, `${k} hull=${cost.hull}`);
  }
});

test('a car at 150 km/h through ten stalls keeps over 75% speed and 97% hull', (t) => {
  const places = Array.from({ length: 10 }, (_, i) => ({ kind: 'stall', x: 0, y: 0, z: (i + 1) * 12, yaw: Math.PI }));
  const clutter = new Clutter(places);
  const startSpeed = 150 / 3.6;
  const spec = { width: 1.8, length: 4.5, mass: 1200 };
  const car = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: startSpeed, speed: startSpeed, hull: 1 };

  for (let i = 0; i < 10 * 30; i++) {
    car.z += car.vz * (1 / 60);
    clutter.collidePlayer(car, spec);
    clutter.step(1 / 60, car, [], flat, null, { playerHandled: true, playerSpec: spec });
  }
  const evs = clutter.takeEvents();
  t.diagnostic(`10 stalls at 150 km/h: speed kept=${((car.speed / startSpeed) * 100).toFixed(2)}%, hull kept=${(car.hull * 100).toFixed(2)}%, parts=${clutter.parts.length}`);
  assert.equal(evs.length, 10, `expected 10 broken stalls, got ${evs.length}`);
  assert.ok(car.speed / startSpeed > 0.75, `speed kept=${(car.speed / startSpeed).toFixed(4)}`);
  assert.ok(car.hull > 0.97, `hull kept=${car.hull.toFixed(4)}`);
  assert.equal(evs.filter((e) => e.coin).length, 1, 'tenth stall awards one coin');
});

test('parts inherit 0.4 to 1.1 speed and up to 6 m/s upward, bounce twice, fade and vanish before 25 s', () => {
  const clutter = new Clutter([{ kind: 'stall', x: 0, y: 0, z: 5, yaw: 0 }]);
  const startSpeed = 25;
  const car = { x: 0, y: 0, z: 5, yaw: 0, vx: 0, vz: startSpeed, speed: startSpeed, hull: 1 };
  const hit = clutter.collidePlayer(car, { width: 1.8, length: 4.5, mass: 1200 });
  assert.equal(hit, 1);
  assert.equal(clutter.parts.length, CLUTTER.stall.parts);
  for (const p of clutter.parts) {
    const hspd = Math.hypot(p._vx, p._vz);
    assert.ok(hspd >= startSpeed * 0.4 - 1e-6 && hspd <= startSpeed * 1.1 + 1e-6, `hspd=${hspd}`);
    assert.ok(p._vy >= 0 && p._vy <= 6 + 1e-6, `vy=${p._vy}`);
  }
  const q0 = clutter.parts[0].qx;
  let sawFade = false;
  let rotated = false;
  for (let t = 0; t < 25; t += 1 / 60) {
    clutter.step(1 / 60, { x: 0, y: 0, z: 5 }, [], flat, null, { playerHandled: true });
    for (const p of clutter.parts) {
      assert.ok(p._bounces <= 2, `bounces=${p._bounces}`);
      assert.ok(p.y >= 0, `part sank below ground: ${p.y}`);
      if (p.fade < 0.99) sawFade = true;
      if (Math.abs(p.qx - q0) > 0.01) rotated = true;
    }
  }
  assert.ok(rotated, 'parts turned in flight');
  assert.ok(sawFade, 'parts faded before removal');
  assert.equal(clutter.parts.length, 0, 'nothing left after 25 s');
});

test('hits below 3 m/s do not break clutter, and broken items stand again after 300 m', () => {
  const clutter = new Clutter([{ kind: 'crate', x: 0, y: 0, z: 0, yaw: 0 }]);
  const slow = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 2.9, speed: 2.9, hull: 1 };
  assert.equal(clutter.collidePlayer(slow, { width: 1.8, length: 4.5, mass: 1200 }), 0);
  assert.equal(clutter.items[0].broken, false);

  const fast = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 3.1, speed: 3.1, hull: 1 };
  assert.equal(clutter.collidePlayer(fast, { width: 1.8, length: 4.5, mass: 1200 }), 1);
  assert.equal(clutter.items[0].broken, true);

  clutter.step(1 / 60, { x: 0, y: 0, z: 299 }, [], flat, null, { playerHandled: true });
  assert.equal(clutter.items[0].broken, true);
  clutter.step(1 / 60, { x: 0, y: 0, z: 300 }, [], flat, null, { playerHandled: true });
  assert.equal(clutter.items[0].broken, true, 'back at once, in the car that broke it');
  for (let i = 0; i < 11; i++) clutter.step(1, { x: 0, y: 0, z: 300 }, [], flat, null, { playerHandled: true });
  assert.equal(clutter.items[0].broken, false);
});

test('caps places at 4000 and flying parts at 160', () => {
  const many = Array.from({ length: 4200 }, (_, i) => ({ kind: 'barrel', x: (i % 100) * 6, y: 0, z: Math.floor(i / 100) * 6, yaw: 0 }));
  const clutter = new Clutter(many);
  assert.equal(clutter.items.length, CLUTTER_RULES.maxPlaces);

  const line = Array.from({ length: 30 }, (_, i) => ({ kind: 'stall', x: 0, y: 0, z: (i + 1) * 4, yaw: 0 }));
  const dense = new Clutter(line);
  const car = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 45, speed: 45, hull: 1 };
  for (let i = 0; i < 30; i++) {
    car.z = (i + 1) * 4;
    car.vx = 0;
    car.vz = 45;
    car.speed = 45;
    dense.collidePlayer(car, { width: 1.8, length: 4.5, mass: 1200 });
  }
  assert.equal(dense.parts.length, CLUTTER_RULES.maxParts);
});

test('police unit hitting three clutter items in 2 s loses 8 m/s; traffic breaks without penalty', () => {
  const places = [
    { kind: 'chair', x: 0, y: 0, z: 10, yaw: 0 },
    { kind: 'chair', x: 0, y: 0, z: 22, yaw: 0 },
    { kind: 'chair', x: 0, y: 0, z: 34, yaw: 0 },
    { kind: 'chair', x: 20, y: 0, z: 10, yaw: 0 },
    { kind: 'chair', x: 20, y: 0, z: 22, yaw: 0 },
    { kind: 'chair', x: 20, y: 0, z: 34, yaw: 0 },
  ];
  const clutter = new Clutter(places);
  const unit = { id: 1, kind: { id: 'police', width: 1.82, length: 4.7, mass: 1650 }, x: 0, y: 0, z: 10, yaw: 0, vx: 0, vz: 25, speed: 25, mode: 'drive' };
  const civil = { id: 2, kind: { id: 'sedan', width: 1.78, length: 4.55, mass: 1350 }, x: 20, y: 0, z: 10, yaw: 0, vx: 0, vz: 25, speed: 25, mode: 'drive' };

  clutter.step(0.5, { x: 500, y: 0, z: 500 }, [unit, civil], flat, null, { playerHandled: true });
  unit.z = 22;
  civil.z = 22;
  clutter.step(0.5, { x: 500, y: 0, z: 500 }, [unit, civil], flat, null, { playerHandled: true });
  unit.z = 34;
  civil.z = 34;
  clutter.step(0.5, { x: 500, y: 0, z: 500 }, [unit, civil], flat, null, { playerHandled: true });

  const evs = clutter.takeEvents();
  const unitEvs = evs.filter((e) => e.by === 'unit');
  assert.equal(unitEvs.length, 3);
  assert.equal(unitEvs[2].slowed, true);
  assert.ok(civil.speed - unit.speed >= 7.9, `expected >= 7.9 m/s slowdown vs civil (${civil.speed.toFixed(2)} vs ${unit.speed.toFixed(2)})`);

  const spaced = new Clutter([
    { kind: 'chair', x: 0, y: 0, z: 10, yaw: 0 },
    { kind: 'chair', x: 0, y: 0, z: 22, yaw: 0 },
    { kind: 'chair', x: 0, y: 0, z: 34, yaw: 0 },
  ]);
  const slowUnit = { id: 3, kind: { id: 'police', width: 1.82, length: 4.7, mass: 1650 }, x: 0, y: 0, z: 10, yaw: 0, vx: 0, vz: 25, speed: 25, mode: 'drive' };
  spaced.step(0.1, { x: 500, y: 0, z: 500 }, [slowUnit], flat, null, { playerHandled: true });
  slowUnit.z = 22;
  spaced.step(1.2, { x: 500, y: 0, z: 500 }, [slowUnit], flat, null, { playerHandled: true });
  slowUnit.z = 34;
  spaced.step(1.2, { x: 500, y: 0, z: 500 }, [slowUnit], flat, null, { playerHandled: true });
  assert.ok(spaced.takeEvents().every((e) => !e.slowed), 'spread over > 2 s must not trigger penalty');
});

test('Cash.drop spawns a collectible coin from broken clutter', () => {
  const cash = new Cash();
  cash.drop(0, 0.8, 0, 0, 10);
  assert.equal(cash.coins.length, 1);
  let got = 0;
  for (let t = 0; t < 2; t += 1 / 60) {
    got += cash.step(1 / 60, flat, { x: 500, y: 0, z: 500 }, []);
  }
  assert.equal(got, 0);
  const c = cash.coins[0];
  const player = { x: c.x, y: 0, z: c.z };
  for (let t = 0; t < 1.2; t += 1 / 60) got += cash.step(1 / 60, flat, player, []);
  assert.ok(MONEY.some((m) => !m.bill && m.yen === got), `${got} yen`);
  assert.equal(cash.coins.length, 0);
});

test('clutter sound samples for tin, wood and plastic are normalized noise with no sine waves', (t) => {
  const src = readFileSync(new URL('../src/audio/clutter-samples.js', import.meta.url), 'utf8');
  assert.equal(/Math\.sin\s*\(|createOscillator|OscillatorNode/i.test(src), false, 'must contain no sine oscillators');
  const sr = 44100;
  const energies = {};
  for (const kind of ['tin', 'wood', 'plastic']) {
    const buf = clutterSample(sr, 42, /** @type {'tin' | 'wood' | 'plastic'} */ (kind));
    assert.ok(buf.length > sr * 0.2);
    let peak = 0;
    let sumSq = 0;
    for (const v of buf) {
      assert.ok(Number.isFinite(v), `${kind} non-finite sample`);
      peak = Math.max(peak, Math.abs(v));
      sumSq += v * v;
    }
    assert.ok(peak > 0.9 && peak <= 1.0, `${kind} peak=${peak}`);
    energies[kind] = sumSq / buf.length;
    t.diagnostic(`clutter sound ${kind}: len=${(buf.length / sr).toFixed(2)}s peak=${peak.toFixed(3)} rms=${Math.sqrt(energies[kind]).toFixed(4)}`);
  }
  assert.notEqual(energies.tin.toFixed(4), energies.wood.toFixed(4));
  assert.notEqual(energies.wood.toFixed(4), energies.plastic.toFixed(4));
});

test('reset restores broken clutter, clears flying parts and resets coin counter', () => {
  const clutter = new Clutter([{ kind: 'barrel', x: 0, y: 0, z: 0, yaw: 0 }]);
  clutter.collidePlayer({ x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 10, speed: 10, hull: 1 }, { width: 1.8, length: 4.5, mass: 1200 });
  assert.equal(clutter.items[0].broken, true);
  assert.ok(clutter.parts.length > 0);
  assert.equal(clutter.hitCount, 1);

  clutter.reset();
  assert.equal(clutter.items[0].broken, false);
  assert.equal(clutter.parts.length, 0);
  assert.equal(clutter.hitCount, 0);
  assert.equal(clutter.dirtyChunks.size, 1);
});
