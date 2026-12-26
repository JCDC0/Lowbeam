/** The tail lamps' shapes the light trails are drawn in (`src/traffic/lens-shapes.js`). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lensShapes, streaks } from '../src/traffic/lens-shapes.js';
import { FLEET, fleetBody } from '../src/vehicles/bodies/fleet.js';

/** @param {any} m */
const lamps = (m) => {
  const own = m.groups.filter((g) => m.materials[g.material].name === 'tail');
  return lensShapes(m.position, (i) => own.some((g) => i >= g.start && i < g.start + g.count));
};
const hero = (name) => lamps(JSON.parse(readFileSync(new URL(`../assets/models/${name}_smooth.json`, import.meta.url), 'utf8')));

test('a car of the fleet leaves trails in the shape of its lamps, the same on both sides', () => {
  for (const [id, car] of Object.entries(FLEET)) {
    const found = lamps(fleetBody(id));
    assert.equal(found.length, car.tails === 'round' ? 4 : 2, id);
    assert.ok(found.every((q) => q.round === (car.tails === 'round')), id);
    found.forEach((q, i) => assert.ok(Math.abs(q.x + found[found.length - 1 - i].x) < 0.02 && q.z < -car.L * 0.4, id));
  }
});

test('the player cars: blocks, wide bars, four rounds, one strip from end to end, six rounds and eight', () => {
  assert.deepEqual(['hayate_rs4', 'rampart_440', 'vespera_gt', 'tsurugi_gtx', 'hikari_300zr'].map((n) => hero(n).length), [2, 2, 4, 4, 1]);
  assert.ok(hero('vespera_gt').every((q) => q.round) && hero('tsurugi_gtx').every((q) => q.round));
  assert.ok(hero('rampart_440').every((q) => q.hw > 2 * q.hh && !q.round));
  assert.ok(hero('hikari_300zr')[0].hw > 0.7);
  assert.deepEqual(['hachi_1600', 'senko_rs', 'suzaku_rz'].map((n) => hero(n).length), [2, 6, 8]);
  assert.ok(hero('hachi_1600').every((q) => q.hw > 2 * q.hh) && hero('senko_rs').every((q) => q.round) && hero('suzaku_rz').every((q) => q.round));
});

test('a strip from end to end leaves a band at each end and the road between them free; every other lamp keeps its shape', () => {
  const [strip] = hero('hikari_300zr');
  const [left, right] = streaks([strip]);
  assert.ok(Math.abs(left.x + left.hw - (strip.x + strip.hw)) < 1e-9 && Math.abs(right.x - right.hw - (strip.x - strip.hw)) < 1e-9);
  assert.ok(left.x - left.hw - (right.x + right.hw) > 0.7);
  const four = hero('tsurugi_gtx');
  assert.deepEqual(streaks(four), four);
});
