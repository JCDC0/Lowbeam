import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatTop, flatten } from '../../src/traffic/break-up.js';
import { hitSpikes } from '../../src/police/roadblock.js';
import { TrafficSim } from '../../src/traffic/sim.js';
import { UNIT_KINDS } from '../../src/police/units.js';
import { wheelIn } from '../../src/vehicles/damage.js';

import { island, trafficNet } from '../island.mjs';

const strip = { x: 0, z: 0, y: 0, nx: 1, nz: 0, len: 4 };
const flats = (code) => [0, 1, 2, 3].filter((i) => wheelIn(code, i) === 1).length;

test('a strip takes the wheels of a car that run over it, whoever drives', () => {
  const kind = Object.values(UNIT_KINDS).find((k) => k.id === 'police');
  const over = /** @type {any} */ ({ kind, x: 0, z: 0, yaw: 0 });
  flatten(over, strip);
  assert.equal(flats(over.wheels), 4);
  const half = /** @type {any} */ ({ kind, x: 2.2, z: 0, yaw: 0 });
  flatten(half, strip);
  assert.equal(flats(half.wheels), 2);
  assert.ok(flatTop(0) === Infinity && flatTop(over.wheels) < flatTop(half.wheels) && flatTop(over.wheels) > 5);
  assert.ok(hitSpikes(strip, over) && !hitSpikes(strip, { x: 0, z: 5 }));
});

test('a spiked car spins and is hit only once; barriers, wrecks and parked cars are left alone', () => {
  const kind = Object.values(UNIT_KINDS).find((k) => k.id === 'police');
  const sim = Object.create(TrafficSim.prototype);
  Object.assign(sim, { time: 50, breakRng: { next: () => 0.7 } });
  const car = (o) => /** @type {any} */ ({ kind, x: 0, z: 0, yaw: 0, speed: 30, vx: 0, vz: 30, yawRate: 0, mode: 'drive', ...o });
  const a = car({});
  assert.ok(sim.spike(a, strip));
  assert.ok(a.mode === 'knocked' && Math.abs(a.yawRate) > 0.5 && flats(a.wheels) === 4);
  a.mode = 'drive';
  assert.equal(sim.spike(a, strip), false);
  for (const o of [{ mode: 'parked' }, { mode: 'wreck' }, { barrier: true }, { speed: 1 }]) assert.equal(sim.spike(car(o), strip), false);
});

test('a police car that stood off the road when the chase ended drives back to its lane, it does not jump there', () => {
  const sim = new TrafficSim(trafficNet(), { seed: 5, target: 0, rivals: 0, patrols: 0 });
  const road = island().roads.roads.find((r) => r.def.cls === 'arterial');
  const q = { ...road.path.sample(road.path.length * 0.4) };
  const at = trafficNet().locate(q.x + q.tz * 2, q.z - q.tx * 2, Math.atan2(q.tx, q.tz), road.heightAt(road.path.length * 0.4) + 0.5, 10);
  const u = sim.spawnUnitOn('police', { lane: at.lane, s: at.s, speed: 0 });
  for (const off of [14, 40]) {
    Object.assign(u, { x: q.x + q.tz * off, z: q.z - q.tx * off, yaw: Math.atan2(-q.tz, q.tx), speed: 3, free: true, pursuit: 'chase', curve: null, man: null });
    sim.command(false);
    let far = 0;
    let last = [u.x, u.z];
    for (let t = 0; t < 12; t += 1 / 30) {
      sim.update(1 / 30, { x: q.x + 60, z: q.z, speed: 0, yaw: 0 }, 0);
      far = Math.max(far, Math.hypot(u.x - last[0], u.z - last[1]));
      last = [u.x, u.z];
    }
    assert.ok(far < 1.2, `${off} m off: ${far.toFixed(1)} m in one step`);
    if (off > 30) assert.ok(!sim.agents.includes(u), 'too far from any lane it goes out of the picture');
    else assert.ok(!u.free && u.speed > 5, 'and it is on its way');
  }
});
