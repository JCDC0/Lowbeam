import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MANEUVER, beginManeuver, maxYawRate, stepManeuver } from '../src/traffic/maneuver.js';
import { lensSpots, wheelHubs } from '../src/traffic/wheels.js';
import { fleetBody } from '../src/vehicles/bodies/fleet.js';
import { wrapAngle } from '../src/core/mathx.js';

test('a car only turns while it rolls, and no tighter than its wheels let it', () => {
  assert.equal(maxYawRate(0, 8), 0);
  assert.ok(Math.abs(maxYawRate(2, 8) - 2 / MANEUVER.radius) < 1e-9);
  assert.ok(maxYawRate(30, 8) < 0.27);
});

test('a car facing the wrong way on a road 13 m wide turns round in a few goes and never leaves it', () => {
  const a = { x: 3, z: 0, yaw: Math.PI, yawRate: 0, speed: 0, vx: 0, vz: 0, brake: 0 };
  const m = beginManeuver(0);
  const clear = (gear, room) => Math.abs(a.x + Math.sin(a.yaw) * gear * (2.3 + room)) < 6.5;
  let t = 0;
  let done = false;
  for (; t < 30 && !done; t += 1 / 30) {
    const was = a.yaw;
    done = stepManeuver(a, m, 1 / 30, 0, 3.2, clear);
    assert.ok(Math.abs(wrapAngle(a.yaw - was)) <= (Math.abs(m.v) / MANEUVER.radius) / 30 + 1e-9, 'it turned on the spot');
    assert.ok(Math.abs(a.x) < 6.5, `it left the road at ${a.x.toFixed(1)}`);
  }
  assert.ok(done && t < 16, `it took ${t.toFixed(1)} s`);
  assert.ok(m.legs >= 1, 'it never backed up');
});

test('a car backs up by the way it was told and stops for what is behind it', () => {
  const run = (wall) => {
    const a = { x: 0, z: 0, yaw: 0, yawRate: 0, speed: 0, vx: 0, vz: 0, brake: 0 };
    const m = beginManeuver(0, { gear: -1, back: 5 });
    for (let t = 0; t < 8; t += 1 / 30) if (stepManeuver(a, m, 1 / 30, 0, 3.2, (gear, room) => a.z - 2.3 - room > -wall)) break;
    return a.z;
  };
  assert.ok(Math.abs(run(50) + 5) < 0.3, `backed up to ${run(50)}`);
  assert.ok(run(6) > -3.7, `ran into the car behind: ${run(6)}`);
});

test('the wheels of a drawn car have their hubs, the front pair steers, and the tail lamps glow on the lens', () => {
  const body = fleetBody('sedan');
  const name = new Array(body.position.length / 3);
  for (const g of body.groups) name.fill(body.materials[g.material].name, g.start, g.start + g.count);
  const hubs = wheelHubs(body.position, (i) => name[i] === 'tire' || name[i] === 'rim');
  const seen = new Map();
  for (let i = 0; i < hubs.length; i += 4) if (hubs[i + 3]) seen.set([...hubs.slice(i, i + 4)].map((v) => v.toFixed(2)).join(), [...hubs.slice(i, i + 4)]);
  assert.equal(seen.size, 4, [...seen.keys()].join(' | '));
  for (const [, y, z, kind] of seen.values()) {
    assert.ok(Math.abs(y - 0.315) < 0.02, `hub at ${y}`);
    assert.equal(kind, z > 0 ? 1 : 2);
  }
  const [l, r] = lensSpots(body.position, (i) => name[i] === 'tail');
  assert.ok(l[0] > 0.3 && Math.abs(l[0] + r[0]) < 0.01, `${l} and ${r}`);
  assert.ok(l[2] < -2.05, `the glow is ${(2.275 + l[2]).toFixed(2)} m inside the tail`);
});
