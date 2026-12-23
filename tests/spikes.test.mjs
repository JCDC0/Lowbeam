import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatTop, flatten } from '../src/traffic/break-up.js';
import { hitSpikes } from '../src/police/roadblock.js';
import { TrafficSim } from '../src/traffic/sim.js';
import { UNIT_KINDS } from '../src/police/units.js';
import { wheelIn } from '../src/vehicles/damage.js';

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
