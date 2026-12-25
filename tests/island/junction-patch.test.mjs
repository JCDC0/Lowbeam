import test from 'node:test';
import assert from 'node:assert/strict';
import { island, trafficNet } from '../island.mjs';
import { buildTurn } from '../../src/traffic/net.js';
import { crossClear, junctionPatch, patchHeight } from '../../src/world/junctions.js';

const g = island();
const net = trafficNet();

/**
 * How far the next junction along an arm's road, in the arm's direction, lies: an arm's patch stops
 * at half that way, so two close crossings do not pave the same stretch twice (`shareRoads`).
 * @param {import('../../src/world/junctions.js').Junction} j
 * @param {import('../../src/world/junctions.js').Arm} arm
 */
function nextJunction(j, arm) {
  let best = Infinity;
  for (const o of g.junctions) {
    if (o === j) continue;
    for (const other of o.arms) {
      if (other.road !== arm.road) continue;
      let ds = (other.s - arm.s) * arm.dir;
      if (arm.road.path.closed) ds = ((ds % arm.road.path.length) + arm.road.path.length) % arm.road.path.length;
      if (ds > 0) best = Math.min(best, ds);
    }
  }
  return best;
}

/** Whether a road other than the arm's owns the point, carriageway only, not its sidewalks. */
function onCarriageway(road, x, z) {
  const h = road.path.nearest(x, z);
  return Math.abs(h.d) < road.hwAt(h.s);
}

/** Whether `other` is the same way on past the junction: a street that ends where the next begins. */
const goesOn = (other, arm) => {
  const a = arm.road.path.sample(arm.s);
  const b = other.road.path.sample(other.s);
  const ends = Math.min(other.s, other.road.path.length - other.s) < 6;
  return ends && Math.abs(a.tx * b.tx + a.tz * b.tz) > 0.9;
};

test('an arm whose crossed road still lies under it at the old patch end runs further (armReach)', () => {
  let under = 0;
  let extended = 0;
  let shared = 0;
  const short = [];
  for (const j of g.junctions) {
    if (j.arms.length < 3) continue;
    for (const arm of j.arms) {
      const base = j.r + 2.5;
      const s = arm.road.path.wrapS(arm.s + arm.dir * base);
      const q = arm.road.path.sample(s);
      const w = arm.road.hwAt(s);
      const held = j.arms.some(
        (other) =>
          other.road !== arm.road && !goesOn(other, arm) &&
          [-1, 1].some((k) => onCarriageway(other.road, q.x + q.tz * w * k, q.z - q.tx * w * k)),
      );
      if (!held) continue;
      under++;
      if (nextJunction(j, arm) < 2 * base + 1) {
        shared++;
        continue;
      }
      if (arm.reach > base + 1e-9) extended++;
      else short.push(`${arm.road.id}:${arm.dir} at (${j.x.toFixed(0)}, ${j.z.toFixed(0)}) stops at ${arm.reach.toFixed(2)} m`);
    }
  }
  assert.deepEqual(short, [], 'arms whose patch ends on the crossed road');
  assert.ok(under > 140, `only ${under} arms have a crossed road under them`);
  assert.ok(extended > 130, `only ${extended} arms run past the old patch end`);
  assert.ok(shared < under, `every arm runs into another junction (${shared} of ${under})`);
});

test('every junction turn starts and lands on its own side of where its lane and the crossed lane meet (turnEnds)', () => {
  const a = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const b = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  let checked = 0;
  let round = 0;
  const wrong = [];
  for (const node of net.nodes) {
    for (const lane of net.lanes) {
      const stop = lane.stops.find((s) => s.node === node);
      if (!stop) continue;
      for (const m of lane.mids) {
        if (m.kind !== 'turn' || Math.abs(m.at - stop.s) >= 25) continue;
        net.sample(lane, m.at, a);
        net.sample(m.lane, m.toS, b);
        const cross = b.tx * a.tz - b.tz * a.tx;
        if (Math.abs(cross) < 0.2) continue;
        // Back almost the way it came it is a three point turn, and nearly alongside there is no corner.
        if (Math.abs(a.tx * b.tx + a.tz * b.tz) > 0.87 || a.tx * b.tx + a.tz * b.tz < -0.7) continue;
        if (m.at < stop.s) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = (dz * b.tx - dx * b.tz) / cross;
        const u = (a.tz * dx - a.tx * dz) / cross;
        if (t <= 0 && (m.at <= 0.5 || Math.abs(m.at - (stop.s + 0.5)) < 1e-6)) continue;
        if (u <= 0 && (m.toS <= 0.5 || m.toS >= m.lane.length - 1e-6)) continue;
        const land = m.lane.road.path.nearest(b.x, b.z);
        if (m.toS <= 6 && (land.s < 6 || land.s > m.lane.road.path.length - 6)) continue;
        checked++;
        if (buildTurn(a, b).minR > 4) round++;
        if (t <= 0 || u <= 0) wrong.push(`${lane.id} -> ${m.lane.id}: start ${t.toFixed(2)} m, landing ${u.toFixed(2)} m from the meeting point`);
      }
    }
  }
  assert.deepEqual(wrong, [], 'turns that start past or land before where their lanes meet');
  assert.ok(checked > 7000, `only ${checked} junction turns checked`);
  assert.ok(round > checked * 0.75, `only ${round} of ${checked} turns can be driven at a radius over 4 m`);
});

test('the slanted kogyo crossing near (2423, -1293) is one patch holding both roads (armReach, crossClear)', () => {
  const roadA = g.roads.byId.get('kogyo-a275');
  const roadB = g.roads.byId.get('kogyo-b270');
  let cross = null;
  for (let s = 0; s < roadA.path.length && !cross; s += 0.5) {
    const q = roadA.path.sample(s);
    const h = roadB.path.nearest(q.x, q.z);
    if (Math.abs(h.d) < 1) cross = { x: q.x, z: q.z };
  }
  assert.ok(cross, 'the two kogyo roads cross');
  assert.ok(Math.hypot(cross.x - 2423, cross.z + 1293) < 25, `their crossing is at (${cross.x.toFixed(0)}, ${cross.z.toFixed(0)})`);
  const j = g.junctions.reduce((best, o) => (Math.hypot(o.x - cross.x, o.z - cross.z) < Math.hypot(best.x - cross.x, best.z - cross.z) ? o : best));
  assert.ok(Math.hypot(j.x - cross.x, j.z - cross.z) < 10, 'the crossing is one junction');
  const ids = new Set(j.arms.map((arm) => arm.road.id));
  assert.ok(ids.has('kogyo-a275') && ids.has('kogyo-b270'), `the patch holds ${[...ids].join(', ')}`);
  const split = g.junctions.filter((o) => o !== j && Math.hypot(o.x - cross.x, o.z - cross.z) < 25);
  assert.equal(split.length, 0, `${split.length} other patches within 25 m of the crossing`);
  const patch = junctionPatch(j);
  assert.ok(patch, 'the crossing is paved');
  for (const [road, other] of [[roadA, roadB], [roadB, roadA]]) {
    const arm = j.arms.find((x) => x.road === road);
    const oarm = j.arms.find((x) => x.road === other);
    const qa = road.path.sample(arm.s);
    const qb = other.path.sample(oarm.s);
    const sin = Math.abs(qa.tx * qb.tz - qa.tz * qb.tx);
    const clear = crossClear(other.hwAt(oarm.s), road.hwAt(arm.s), sin);
    assert.ok(arm.reach >= clear, `${road.id} runs ${arm.reach.toFixed(2)} m past the crossing, ${clear.toFixed(2)} m needed`);
    for (let t = -clear; t <= clear + 0.25; t += 0.5) {
      const s = road.path.wrapS(arm.s + t);
      const q = road.path.sample(s);
      for (const d of [0, road.hwAt(s) - 0.3, -(road.hwAt(s) - 0.3)]) {
        const y = patchHeight(patch, q.x + q.tz * d, q.z - q.tx * d);
        assert.notEqual(y, null, `${road.id} at ${s.toFixed(1)} m, ${d.toFixed(1)} m off center, is off the patch`);
        assert.ok(y >= road.heightAt(s, d) - 0.011, `${road.id} at ${s.toFixed(1)} m shows through the patch`);
      }
    }
  }
});

test('every triangle of a patch faces up, or nobody sees the crossing', () => {
  for (const j of g.junctions) {
    for (const [a, b, c] of junctionPatch(j)?.tris ?? []) {
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      assert.ok(up >= 0, `the patch at ${j.x.toFixed(0)}, ${j.z.toFixed(0)} lies face down`);
    }
  }
});
