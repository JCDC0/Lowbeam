import test from 'node:test';
import assert from 'node:assert/strict';
import { Colliders } from '../../src/world/collision.js';
import { TrafficSim } from '../../src/traffic/sim.js';
import { PARKED, ParkedCars, kerbSlots, lotSlots } from '../../src/traffic/parked.js';
import { CASH, Cash, walletOf } from '../../src/race/cash.js';
import { carById } from '../../src/vehicles/specs.js';
import { island, scattered, trafficNet } from '../island.mjs';

const { buildings, circles, boxes } = scattered();
const lots = lotSlots(buildings);

test('the lots and the streets have cars, each of them clear of the road, of walls and of one another', () => {
  const ground = island();
  const colliders = new Colliders(circles, boxes);
  const kerb = kerbSlots(ground, (x, z, r, y) => colliders.probe(x, z, r, y), lots);
  assert.ok(lots.length > 40 && kerb.length > 40, `${lots.length} in lots, ${kerb.length} along streets`);
  for (const s of kerb) {
    for (const along of [-1.8, 0, 1.8]) {
      const [x, z] = [s.x + Math.sin(s.yaw) * along, s.z + Math.cos(s.yaw) * along];
      assert.ok(!ground.roads.carriageway(x, z, 1, s.y), `a car on the road at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      assert.ok(!colliders.probe(x, z, 0.8, s.y + 0.5), `a car in something at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
  const all = [...lots, ...kerb];
  for (const s of kerb) assert.ok(!all.some((o) => o !== s && Math.hypot(o.x - s.x, o.z - s.z) < 5), 'two cars in one place');
});

test('a parked car is a body near the player, gives way to a hard hit only, loses its coins and is back later', () => {
  const sim = new TrafficSim(trafficNet());
  sim.target = sim.rivalTarget = 0;
  const parked = new ParkedCars([{ ...lots[0], state: 'far', agent: null }]);
  const [s] = parked.slots;
  const far = { x: s.x + PARKED.solid + 5, y: s.y, z: s.z };
  parked.step(sim, far);
  assert.equal(sim.agents.length, 0, 'far away it is only drawn');
  parked.step(sim, s);
  assert.equal(s.state, 'near');
  const [a] = sim.agents;
  const spec = carById('hayate');
  /** The player's car `v` m/s fast, its nose just in the parked one's side. */
  const ram = (/** @type {number} */ v) => {
    const [fx, fz] = [Math.cos(a.yaw), -Math.sin(a.yaw)];
    const state = { x: a.x - fx * (spec.length / 2 + a.kind.width / 2 - 0.2), y: a.y, z: a.z - fz * (spec.length / 2 + a.kind.width / 2 - 0.2), yaw: Math.atan2(fx, fz), vx: fx * v, vz: fz * v, yawRate: 0, speed: v };
    sim.collideWithPlayer(/** @type {any} */ (state), spec);
    return state;
  };
  ram(4);
  assert.equal(a.mode, 'parked', 'a nudge leaves it');
  assert.equal(walletOf(a), CASH.parked.wallet);
  const after = ram(14);
  assert.equal(a.mode, 'wreck', 'nobody drives it away');
  assert.ok(Math.hypot(a.vx, a.vz) > 2 && Math.hypot(after.vx, after.vz) > 3, 'it is pushed aside and the player goes on');
  const cash = new Cash();
  for (const { a: hit, hit: v } of sim.struck) cash.burst(hit, v, after, true);
  assert.equal(cash.coins.length, CASH.parked.wallet);
  parked.step(sim, s);
  for (let i = 0; i < 60; i++) sim.update(1 / 60, { x: s.x, z: s.z, y: s.y, speed: 0 }, 0);
  assert.equal(sim.agents[0], a, 'the wreck stays while the player is near');
  assert.equal(s.state, 'hit');
  parked.step(sim, { x: s.x + PARKED.again + 5, z: s.z });
  assert.equal(s.state, 'far', 'and a new one stands there later');
});
