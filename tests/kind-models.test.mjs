import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS } from '../src/traffic/kinds.js';
import { fleetBody } from '../src/vehicles/bodies/fleet.js';

test('every civilian kind is drawn, none left to a file or a box', () => {
  assert.equal(KINDS.length, 24, 'twenty-four civilian traffic kinds');
  for (const kind of KINDS) assert.ok(fleetBody(kind.id), `${kind.id} has a body`);
});

test('every civilian kind has valid mass, speed, accel and weights for all road classes', () => {
  const roadClasses = ['expressway', 'arterial', 'street', 'ramp', 'mountain'];
  for (const kind of KINDS) {
    assert.ok(kind.mass >= (kind.onlyNamed ? 200 : 500) && kind.mass <= 35000, `${kind.id} mass ${kind.mass} in range`);
    assert.ok(kind.accel >= 0.5 && kind.accel <= 5.0, `${kind.id} accel ${kind.accel} in range`);
    assert.ok(kind.speed[0] >= 0.5 && kind.speed[1] <= 1.5 && kind.speed[0] <= kind.speed[1], `${kind.id} speed in range`);
    for (const rc of roadClasses) {
      assert.ok(typeof kind.weights[rc] === 'number' && kind.weights[rc] >= 0, `${kind.id} weight for ${rc} is non-negative number`);
    }
  }
});

