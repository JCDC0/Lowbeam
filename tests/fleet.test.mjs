import test from 'node:test';
import assert from 'node:assert/strict';
import { FLEET, TRUCKS, fleetBody } from '../src/vehicles/bodies/fleet.js';
import { HEAVY } from '../src/vehicles/bodies/heavy.js';
import { KIND_BY_ID, RIVALS } from '../src/traffic/kinds.js';

const kindOf = (id) => KIND_BY_ID.get(id) || RIVALS.find((k) => k.id === id);

/** Every vertex of a part, as [x, y, z]. */
function verts(model, part) {
  const g = model.groups.find((q) => model.materials[q.material].name === part);
  const out = [];
  for (let k = g.start; k < g.start + g.count; k++) out.push(model.position.slice(k * 3, k * 3 + 3));
  return out;
}

test('every drawn car is whole, lit, tinted and the size its kind collides with', () => {
  assert.ok(Object.keys(FLEET).length >= 28);
  for (const id of Object.keys(FLEET)) {
    const kind = kindOf(id);
    assert.ok(kind, `${id} is a kind`);
    const m = fleetBody(id);
    assert.ok(m.position.every(Number.isFinite), `${id} has a broken corner`);
    assert.equal(m.groups.reduce((n, g) => n + g.count, 0), m.position.length / 3);
    assert.ok(m.position.length / 9 < 6000, `${id} is ${m.position.length / 9} triangles`);
    for (const need of ['paint', 'glass', 'lamp', 'tail', 'tire', 'rim', 'plate']) assert.ok(verts(m, need).length, `${id} has a ${need} part`);
    if (kind.lightBar) for (const need of ['lens-l', 'lens-r']) assert.ok(verts(m, need).length, `${id} has its ${need}`);
    const [w, h, l] = m.size;
    assert.ok(Math.abs(l - kind.length) < 0.35, `${id} is ${l} m long, the kind ${kind.length}`);
    assert.ok(Math.abs(w - kind.width) < 0.3, `${id} is ${w} m wide, the kind ${kind.width}`);
    assert.ok(Math.abs(h - kind.height) < 0.35, `${id} is ${h} m tall, the kind ${kind.height}`);
  }
});

test('a drawn car mirrors itself, stands on the ground and has its lamps at the right ends', () => {
  for (const id of Object.keys(FLEET)) {
    const m = fleetBody(id);
    const ys = m.position.filter((_, i) => i % 3 === 1);
    assert.ok(Math.abs(Math.min(...ys)) < 0.01, `${id} stands ${Math.min(...ys).toFixed(3)} m off the ground`);
    let left = 0;
    for (let i = 0; i < m.position.length; i += 3) left += m.position[i];
    assert.ok(Math.abs(left) < 1e-6 * m.position.length, `${id} is lopsided`);
    for (const v of verts(m, 'lamp')) assert.ok(v[2] > FLEET[id].L * 0.25, `${id}'s head lamp at z ${v[2].toFixed(2)}`);
    for (const v of verts(m, 'tail')) assert.ok(v[2] < -FLEET[id].L * 0.25, `${id}'s tail lamp at z ${v[2].toFixed(2)}`);
  }
});

test('the red lens of a light bar is on the left, the blue on the right', () => {
  for (const id of ['police', 'police-heavy']) {
    const m = fleetBody(id);
    assert.ok(verts(m, 'lens-l').every((v) => v[0] > 0) && verts(m, 'lens-r').every((v) => v[0] < 0), id);
  }
});

test('the paint clears the tires', () => {
  for (const [id, s] of Object.entries(FLEET)) {
    const paint = [...verts(fleetBody(id), 'paint'), ...verts(fleetBody(id), 'trim')];
    for (const axle of s.axles) {
      const near = paint.filter((v) => Math.abs(v[0]) > s.W / 2 - 0.12 && Math.abs(v[2] - axle) < s.r * 0.6 && v[1] < s.r * 2.4);
      const gap = Math.min(...near.map((v) => Math.hypot(v[1] - s.r, v[2] - axle))) - s.r;
      assert.ok(near.length && gap > 0.015, `${id}: ${(gap * 100).toFixed(1)} cm over the tire at z ${axle}`);
    }
  }
});

test('no body panel runs across a wheel', () => {
  for (const id of ['tanker', ...Object.keys(HEAVY)]) {
    const m = fleetBody(id);
    const hubs = verts(m, 'chrome').filter((v, i, all) => all.filter((q) => q[0] === v[0] && q[1] === v[1] && q[2] === v[2]).length >= 10);
    const wheels = [...new Map(hubs.filter((v) => v[0] > 0).map((v) => [v[2].toFixed(2), v])).values()];
    assert.ok(wheels.length >= 2, `${id} has ${wheels.length} hubs`);
    for (const [x, r, z] of wheels) {
      for (const part of ['paint', 'white', 'trim']) {
        const g = m.groups.find((q) => m.materials[q.material].name === part);
        for (let k = g ? g.start : 0; g && k < g.start + g.count; k += 3) {
          const c = [0, 1, 2].map((a) => (m.position[k * 3 + a] + m.position[k * 3 + 3 + a] + m.position[k * 3 + 6 + a]) / 3);
          assert.ok(c[0] < x - 0.05 || Math.hypot(c[1] - r, c[2] - z) > r * 0.9, `${id}: ${part} at ${c.map((v) => v.toFixed(2))} before the wheel at z ${z.toFixed(2)}`);
        }
      }
    }
  }
});

test('trucks, buses and the rest have the size they collide with, lamps at both ends and wheels on the ground', () => {
  assert.deepEqual(Object.keys(TRUCKS).sort(), ['keitruck', 'tanker']);
  assert.deepEqual(Object.keys(HEAVY).sort(), ['ambulance', 'bus', 'firetruck', 'garbage', 'semi', 'truck']);
  for (const id of [...Object.keys(TRUCKS), ...Object.keys(HEAVY)]) {
    const kind = KIND_BY_ID.get(id);
    const m = fleetBody(id);
    const [w, h, l] = m.size;
    assert.ok(Math.abs(l - kind.length) < 0.1 && Math.abs(h - kind.height) < 0.1 && Math.abs(w - kind.width) < 0.4, `${id} is ${m.size}`);
    assert.ok(m.position.length / 9 < (kind.length > 8 ? 10500 : 7000), `${id} has ${m.position.length / 9} triangles`);
    assert.ok(Math.abs(Math.min(...verts(m, 'tire').map((v) => v[1]))) < 0.01, `${id}'s wheels`);
    assert.ok(verts(m, 'lamp').every((v) => v[2] > l * 0.4) && verts(m, 'tail').every((v) => v[2] < -l * 0.4), `${id}'s lamps`);
    assert.ok(verts(m, 'paint').length && verts(m, 'glass').length, `${id} is tinted and has windows`);
    assert.ok(m.materials.every((q) => q.color !== undefined), `${id} has a part without a color`);
    assert.ok(m.position.every(Number.isFinite));
  }
});
