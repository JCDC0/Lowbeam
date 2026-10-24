/**
 * Every town street keeps to 10 % over any 10 m. Kurogane's town streets are 40 km/h roads
 * (`limit: 40` in `src/world/layout.js`), and Japan's Road Structure Ordinance (道路構造令,
 * Article 20) allows a 40 km/h road 7 % as standard and 10 % at most where the ground forces it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { island } from '../island.mjs';

const g = island();

function streetGrades() {
  const all = [];
  for (const road of g.roads.roads) {
    if (road.def.cls !== 'street') continue;
    for (let s = 0; s + 10 <= road.path.length; s += 2) {
      const grade = Math.abs(road.grade(s, s + 10));
      const p = road.path.sample(s);
      all.push({ road: road.id, s, grade, x: p.x, z: p.z });
    }
  }
  return all.sort((a, b) => b.grade - a.grade);
}

test('every town street stays at or below 10 % over any 10 m', () => {
  const worst = streetGrades();
  assert.ok(worst.length > 0, 'the island has no town streets');
  const top = worst.slice(0, 5).map((w) =>
    `${w.road} at s=${w.s.toFixed(0)} m (${w.x.toFixed(0)}, ${w.z.toFixed(0)}): ${(w.grade * 100).toFixed(2)} %`);
  assert.ok(worst[0].grade <= 0.10, `steepest town street is ${top.join('; ')}`);
});
