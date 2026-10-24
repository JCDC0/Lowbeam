/**
 * R-03: a zebra crossing belongs to one road, lies square across it just outside its junction, and
 * stays off every other road's lanes. Under the Kurogane Line the junctions of Kurogane-dori with
 * ginza-b8 and ginza-a19 stand 12 m apart; a zebra of each reached over the other's carriageway
 * where both leave their junction's pavement, and the two crossings crossed each other at about
 * 30 degrees (Jc's screenshot, 2026-10-10). The rule is a property of every zebra on the island,
 * not of those spots: checked on its own junction's pavement, no zebra's rectangle reaches another
 * road's carriageway by more than GRACE.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { island } from '../island.mjs';
import { placeMarkings } from '../../src/world/markings.js';
import { junctionPatch, patchHeight } from '../../src/world/junctions.js';

/** How far into another road's carriageway a zebra may reach outside its junction, meters. */
const GRACE = 0.1;
/** The grid a zebra's rectangle is checked on, meters. */
const STEP = 0.25;

const g = island();
const zebras = placeMarkings(g.junctions).filter((m) => m.kind === 'zebra');
const roads = g.roads.roads;

/** Every road's path bounding box, to skip the ones far from a point. */
const boxes = roads.map((road) => {
  const p = road.path;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.n; i++) {
    x0 = Math.min(x0, p.x[i]);
    x1 = Math.max(x1, p.x[i]);
    z0 = Math.min(z0, p.z[i]);
    z1 = Math.max(z1, p.z[i]);
  }
  return { road, x0, x1, z0, z1 };
});

/** The junction a zebra was painted at: the nearest one behind it, its road an arm of it. */
function junctionOf(m) {
  const fx = Math.sin(m.yaw);
  const fz = Math.cos(m.yaw);
  let best = null;
  let bd = Infinity;
  for (const j of g.junctions) {
    if (!j.arms.some((a) => a.road.id === m.road)) continue;
    const dx = j.x - m.x;
    const dz = j.z - m.z;
    // A marking's local +z points away from its junction.
    if (dx * fx + dz * fz > 0) continue;
    const d = Math.hypot(dx, dz);
    if (d < bd) {
      bd = d;
      best = j;
    }
  }
  return best;
}

const patches = new Map();
function patchOf(j) {
  if (!patches.has(j)) patches.set(j, junctionPatch(j));
  return patches.get(j);
}

test('every zebra lies square across its own road', () => {
  const skewed = [];
  for (const m of zebras) {
    const road = g.roads.byId.get(m.road);
    assert.ok(road, `zebra on ${m.road}, which is not a road`);
    const h = road.path.nearest(m.x, m.z);
    const q = road.path.sample(h.s);
    let d = m.yaw - Math.atan2(q.tx, q.tz);
    d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    if (d > Math.PI / 2) d = Math.PI - d;
    if (d > (5 * Math.PI) / 180) skewed.push(`${m.road} at ${m.x.toFixed(0)}, ${m.z.toFixed(0)}: ${((d * 180) / Math.PI).toFixed(1)} degrees`);
  }
  assert.deepEqual(skewed, []);
});

test('no zebra reaches over another road outside its own junction', () => {
  const over = [];
  for (const m of zebras) {
    const j = junctionOf(m);
    const patch = j && patchOf(j);
    const c = Math.cos(m.yaw);
    const s = Math.sin(m.yaw);
    const nw = Math.max(1, Math.ceil(m.w / STEP));
    const nd = Math.max(1, Math.ceil(m.d / STEP));
    let worst = 0;
    let other = null;
    for (let i = 0; i <= nw && !other; i++) {
      for (let k = 0; k <= nd && !other; k++) {
        const u = -m.w / 2 + (m.w * i) / nw;
        const v = -m.d / 2 + (m.d * k) / nd;
        const x = m.x + c * u + s * v;
        const z = m.z - s * u + c * v;
        if (patch && patchHeight(patch, x, z) !== null) continue;
        for (const b of boxes) {
          const r = b.road;
          if (r.id === m.road || r.def.twin === m.road) continue;
          if (x < b.x0 - 12 || x > b.x1 + 12 || z < b.z0 - 12 || z > b.z1 + 12) continue;
          const h = r.path.nearest(x, z);
          const depth = r.hwAt(h.s) - Math.max(Math.abs(h.d), Math.hypot(h.x - x, h.z - z));
          if (depth <= GRACE) continue;
          if (r.lifted && Math.abs(r.heightAt(h.s) - m.y) > 2) continue;
          other = r.id;
          worst = depth;
          break;
        }
      }
    }
    if (other) over.push(`${m.road} at ${m.x.toFixed(1)}, ${m.z.toFixed(1)} is ${worst.toFixed(1)} m into ${other}`);
  }
  assert.deepEqual(over, []);
});
