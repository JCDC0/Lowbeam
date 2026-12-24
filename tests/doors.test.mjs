/** The hideouts' shutters: when they are down, that they stop a car, and that they never lock anybody in. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOORS, HideoutDoors } from '../src/world/doors.js';
import { Colliders } from '../src/world/collision.js';

const pad = (cx, cz, model = 'hideout') => ({ cx, cz, h: 5, ux: 1, uz: 0, vx: 0, vz: -1, hw: 24, hd: 20, lot: { kind: 'hideout', model } });
const far = { x: 500, z: 500 };

test('the shutters come down when the police are on the player and go up when they only search', () => {
  const doors = new HideoutDoors(/** @type {any} */ ([pad(0, 0), pad(200, 0, 'hideout_barn'), pad(0, 300, 'garage')]));
  assert.equal(doors.list.length, 4, 'two doorways each, none for a garage');
  const solid = new Colliders([], []);
  solid.addBoxes(doors.list.map((d) => d.box));
  const d = doors.list[0];
  assert.equal(solid.probe(d.x, d.z, 0.9, 5.1), null, 'open');
  for (let t = 0; t < DOORS.down + 0.1; t += 1 / 60) doors.step(1 / 60, true, far);
  assert.equal(d.open, 0);
  assert.ok(solid.probe(d.x, d.z, 0.9, 5.1), 'shut and solid');
  assert.ok(doors.shutNear({ x: d.x, z: d.z + 30 }, 45));
  for (let t = 0; t < DOORS.up + 0.1; t += 1 / 60) doors.step(1 / 60, false, far);
  assert.equal(d.open, 1);
  assert.equal(solid.probe(d.x, d.z, 0.9, 5.1), null);
});

test('a hideout with the player in it stays open, and shuts once they have left', () => {
  const doors = new HideoutDoors(/** @type {any} */ ([pad(0, 0)]));
  for (let i = 0; i < 200; i++) doors.step(1 / 60, true, { x: 3, z: 2 });
  assert.ok(doors.list.every((d) => d.open === 1));
  for (let i = 0; i < 200; i++) doors.step(1 / 60, true, { x: 60, z: 0 });
  assert.ok(doors.list.every((d) => d.open === 0));
  for (let i = 0; i < 200; i++) doors.step(1 / 60, true, { x: 15, z: 10 });
  assert.ok(doors.list.every((d) => d.open === 0), 'and does not open for whoever drives up');
});

test('a shutter still on its way down goes up again for a car that comes near', () => {
  const doors = new HideoutDoors(/** @type {any} */ ([pad(0, 0)]));
  const down = (/** @type {number} */ to) => {
    while (doors.list[0].open > to) doors.step(1 / 60, true, far);
  };
  down(0.5);
  for (let i = 0; i < 120; i++) doors.step(1 / 60, true, { x: 0, z: 20 });
  assert.ok(doors.list.every((d) => d.open === 1));
  down(0.2);
  for (let i = 0; i < 120; i++) doors.step(1 / 60, true, { x: 0, z: 20 });
  assert.ok(doors.list.every((d) => d.open === 0), 'too low to pass under, so it stays shut');
});
