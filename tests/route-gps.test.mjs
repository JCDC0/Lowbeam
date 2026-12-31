import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/core/rng.js';
import { Ground } from '../src/world/ground.js';
import { TrafficNet } from '../src/traffic/net.js';
import { RouteTracker, routeTo, sampleLane, snapToLane, GPS_TURN_COST, GPS_UTURN_COST } from '../src/ui/route.js';

class OldMinHeap {
  constructor() {
    this.heap = [];
  }

  push(node) {
    this.heap.push(node);
    let i = this.heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.heap[p].f <= this.heap[i].f) break;
      const tmp = this.heap[p];
      this.heap[p] = this.heap[i];
      this.heap[i] = tmp;
      i = p;
    }
  }

  pop() {
    if (this.heap.length === 0) return null;
    const top = this.heap[0];
    const bot = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = bot;
      let i = 0;
      const len = this.heap.length;
      while (true) {
        const left = 2 * i + 1;
        const right = 2 * i + 2;
        let best = i;
        if (left < len && this.heap[left].f < this.heap[best].f) best = left;
        if (right < len && this.heap[right].f < this.heap[best].f) best = right;
        if (best === i) break;
        const tmp = this.heap[i];
        this.heap[i] = this.heap[best];
        this.heap[best] = tmp;
        i = best;
      }
    }
    return top;
  }

  get length() {
    return this.heap.length;
  }
}

/** Faithful copy of the pre-A9 `routeTo` algorithm for comparison on Kuroshio. */
function oldRouteTo(net, from, to, { turnCost = GPS_TURN_COST, most = Infinity } = {}) {
  if (!net || !net.lanes || net.lanes.length === 0) return null;
  const fromYaw = Array.isArray(from) ? undefined : from.yaw;
  const start = snapToLane(net, from, fromYaw);
  const target = snapToLane(net, to);
  if (!start || !target) return null;

  const sampleBuf = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  sampleLane(net, target.lane, target.s, sampleBuf);
  const targetX = sampleBuf.x;
  const targetZ = sampleBuf.z;
  const laneMap = net.order;
  const nodeKey = (lane, s) => (laneMap.get(lane) ?? 0) * 100000 + (Math.round(s) | 0);
  const open = new OldMinHeap();
  const bestCost = new Map();

  sampleLane(net, start.lane, start.s, sampleBuf);
  const startH = Math.hypot(sampleBuf.x - targetX, sampleBuf.z - targetZ);
  open.push({ lane: start.lane, s: start.s, g: 0, f: startH, prev: null, exitS: start.s, turns: 0 });
  bestCost.set(nodeKey(start.lane, start.s), 0);

  if (start.lane.index > 0 && net.byRoad) {
    const l0 = net.lane(start.lane.road.id, start.lane.dir, 0);
    if (l0 && l0 !== start.lane) {
      open.push({ lane: l0, s: start.s, g: 0, f: startH, prev: null, exitS: start.s, turns: 0 });
      bestCost.set(nodeKey(l0, start.s), 0);
    }
  }

  let foundGoal = null;
  const entered = new Map();

  while (open.length > 0) {
    const curr = open.pop();
    const currK = nodeKey(curr.lane, curr.s);
    if (curr.g > (bestCost.get(currK) ?? Infinity)) continue;
    if (!curr.lane.closed) {
      let seen = entered.get(curr.lane);
      if (!seen) entered.set(curr.lane, (seen = []));
      let behind = false;
      for (let i = 0; i < seen.length && !behind; i += 2) {
        behind = seen[i] <= curr.s && seen[i + 1] + curr.s - seen[i] <= curr.g;
      }
      if (behind) continue;
      seen.push(curr.s, curr.g);
    }

    const sameTarget = curr.lane === target.lane ||
      (curr.lane.road && target.lane.road && curr.lane.road === target.lane.road && curr.lane.dir === target.lane.dir);
    if (sameTarget) {
      let canReach = false;
      let distAlong = 0;
      if (curr.lane.closed) {
        canReach = true;
        distAlong = (target.s - curr.s + curr.lane.length) % curr.lane.length;
      } else if (target.s >= curr.s) {
        canReach = true;
        distAlong = target.s - curr.s;
      }
      if (canReach) {
        foundGoal = {
          lane: curr.lane,
          s: curr.s,
          exitS: target.s,
          g: curr.g + distAlong,
          prev: curr.prev,
          turns: curr.turns,
        };
        break;
      }
    }

    const links = curr.lane.links || (curr.lane._allLinks || (curr.lane._allLinks = [...(curr.lane.ends || []), ...(curr.lane.mids || [])]));
    for (let i = 0; i < links.length; i++) {
      const lk = links[i];
      let canTake = false;
      let distAlong = 0;
      if (curr.lane.closed) {
        canTake = true;
        distAlong = (lk.at - curr.s + curr.lane.length) % curr.lane.length;
      } else if (lk.at >= curr.s) {
        canTake = true;
        distAlong = lk.at - curr.s;
      }
      if (!canTake) continue;
      const isTurn = lk.kind === 'turn' || lk.kind === 'exit';
      const nextG = curr.g + distAlong + (isTurn ? turnCost : 0);
      const nextLane = lk.lane;
      const nextS = lk.toS;
      const k = nodeKey(nextLane, nextS);
      if (nextG < (bestCost.get(k) ?? Infinity)) {
        bestCost.set(k, nextG);
        if (lk._wx === undefined) {
          sampleLane(net, nextLane, nextS, sampleBuf);
          lk._wx = sampleBuf.x;
          lk._wz = sampleBuf.z;
        }
        const h = Math.hypot(lk._wx - targetX, lk._wz - targetZ);
        if (nextG + h > most) continue;
        open.push({
          lane: nextLane,
          s: nextS,
          g: nextG,
          f: nextG + h,
          prev: { lane: curr.lane, s: curr.s, exitS: lk.at, prev: curr.prev },
          turns: curr.turns + (isTurn ? 1 : 0),
        });
      }
    }

    if (curr.lane.index > 0 && net.byRoad) {
      const l0 = net.lane(curr.lane.road.id, curr.lane.dir, 0);
      if (l0 && l0 !== curr.lane) {
        const k = nodeKey(l0, curr.s);
        if (curr.g < (bestCost.get(k) ?? Infinity)) {
          bestCost.set(k, curr.g);
          sampleLane(net, l0, curr.s, sampleBuf);
          const h = Math.hypot(sampleBuf.x - targetX, sampleBuf.z - targetZ);
          open.push({
            lane: l0,
            s: curr.s,
            g: curr.g,
            f: curr.g + h,
            prev: { lane: curr.lane, s: curr.s, exitS: curr.s, prev: curr.prev },
            turns: curr.turns,
          });
        }
      }
    }
  }

  if (!foundGoal) return null;
  const segments = [];
  for (let walk = foundGoal; walk; walk = walk.prev) segments.push(walk);
  segments.reverse();
  const points = [];
  const STEP = 10;
  let totalLength = 0;
  const addPoint = (x, z) => {
    if (points.length) {
      const last = points[points.length - 1];
      const d = Math.hypot(x - last[0], z - last[1]);
      if (d < 0.2) return;
      totalLength += d;
    }
    points.push([x, z]);
  };
  for (const seg of segments) {
    const lane = seg.lane;
    if (lane.closed && seg.exitS < seg.s) {
      for (let s = seg.s; s < lane.length; s += STEP) {
        sampleLane(net, lane, s, sampleBuf);
        addPoint(sampleBuf.x, sampleBuf.z);
      }
      for (let s = 0; s < seg.exitS; s += STEP) {
        sampleLane(net, lane, s, sampleBuf);
        addPoint(sampleBuf.x, sampleBuf.z);
      }
    } else {
      const span = seg.exitS - seg.s;
      if (span > 0.01) {
        const count = Math.max(1, Math.ceil(span / STEP));
        for (let k = 0; k <= count; k++) {
          sampleLane(net, lane, seg.s + (k / count) * span, sampleBuf);
          addPoint(sampleBuf.x, sampleBuf.z);
        }
      }
    }
  }
  sampleLane(net, target.lane, target.s, sampleBuf);
  addPoint(sampleBuf.x, sampleBuf.z);
  return { length: totalLength, segments };
}

/**
 * Returns the maximum overlap (m) between any two segments on the same undirected road.
 * @param {{ lane: any, fromS: number, toS: number }[]} segs
 */
function maxRoadOverlap(segs) {
  /** @type {Map<string, [number, number][]>} */
  const seen = new Map();
  let worst = 0;
  let worstRoad = '';
  for (const seg of segs) {
    const lane = seg.lane;
    const len = lane.road?.path ? lane.road.path.length : lane.length;
    const id = lane.road?.id ?? lane.id;
    const rev = (lane.dir ?? 1) < 0;
    /** @type {[number, number][]} */
    const spans = [];
    const add = (a, b) => {
      if (b - a <= 1e-4) return;
      spans.push(rev ? [len - b, len - a] : [a, b]);
    };
    if (lane.closed && seg.toS < seg.fromS) {
      add(seg.fromS, len);
      add(0, seg.toS);
    } else {
      add(seg.fromS, seg.toS);
    }
    let list = seen.get(id);
    if (!list) seen.set(id, (list = []));
    for (const [a0, a1] of spans) {
      for (const [b0, b1] of list) {
        const ov = Math.min(a1, b1) - Math.max(a0, b0);
        if (ov > worst) {
          worst = ov;
          worstRoad = id;
        }
      }
      list.push([a0, a1]);
    }
  }
  return { worst, worstRoad };
}

const ground = new Ground();
const net = new TrafficNet(ground.roads);

test('on Kuroshio, 200 seeded pairs avoid needless loops, never reuse a road piece, and keep one-way roads one-way', (t) => {
  const rng = makeRng(20261228);
  const sampleBuf = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const roadLanes = net.lanes.filter((l) => l.length > 40 && l.road && !l.road.def.rampLift);
  const twoWayLanes = roadLanes.filter((l) => !l.oneway && !l.road.def.oneway);

  let compared = 0;
  let oldLoops = 0;
  let muchShorter = 0;
  let maxDelta = -Infinity;
  let bestSaving = 0;
  let totalOld = 0;
  let totalNew = 0;

  const pairs = [];
  for (let i = 0; i < 200; i++) {
    const startPool = i < 80 ? twoWayLanes : roadLanes;
    const la = startPool[Math.floor(rng.next() * startPool.length)];
    const sa = rng.range(10, la.length - 10);
    sampleLane(net, la, sa, sampleBuf);
    const laneYaw = Math.atan2(sampleBuf.tx, sampleBuf.tz);
    const yawMode = i % 3;
    const yaw = yawMode === 0 ? laneYaw + Math.PI : yawMode === 1 ? laneYaw : rng.range(-Math.PI, Math.PI);
    const from = { x: sampleBuf.x, z: sampleBuf.z, y: sampleBuf.y, yaw };

    let lb;
    let sb;
    let to;
    if (i < 40 && !la.oneway) {
      lb = la;
      sb = Math.max(5, Math.min(la.length - 5, sa + (sa > la.length * 0.5 ? -rng.range(40, Math.min(300, sa - 5)) : rng.range(40, Math.min(300, la.length - sa - 5)))));
      sampleLane(net, lb, sb, sampleBuf);
      to = { x: sampleBuf.x, z: sampleBuf.z };
    } else {
      lb = roadLanes[Math.floor(rng.next() * roadLanes.length)];
      sb = rng.range(5, lb.length - 5);
      sampleLane(net, lb, sb, sampleBuf);
      to = { x: sampleBuf.x, z: sampleBuf.z };
    }
    pairs.push({ from, to, startRoad: la.road.id, goalRoad: lb.road.id, yawMode });
  }

  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    const oldR = oldRouteTo(net, p.from, p.to);
    const newR = routeTo(net, p.from, p.to);
    if (oldR) {
      assert.ok(newR, `pair ${i} (${p.startRoad} -> ${p.goalRoad}): old found route (${oldR.length.toFixed(1)} m) but new returned null`);
    }
    if (!newR) continue;

    for (const seg of newR.segs) {
      if (seg.lane.oneway || seg.lane.road?.def?.oneway) {
        assert.equal(seg.lane.dir, 1, `pair ${i}: one-way road ${seg.roadId} reversed dir`);
        if (!seg.lane.closed) {
          assert.ok(seg.toS >= seg.fromS - 1e-4, `pair ${i}: one-way road ${seg.roadId} traveled backward (${seg.fromS} -> ${seg.toS})`);
        }
      }
    }

    const { worst, worstRoad } = maxRoadOverlap(newR.segs);
    assert.ok(worst <= 1.01, `pair ${i} (${p.startRoad} -> ${p.goalRoad}): reused ${worstRoad} by ${worst.toFixed(1)} m`);

    if (oldR) {
      compared++;
      totalOld += oldR.length;
      totalNew += newR.length;
      const delta = newR.length - oldR.length;
      if (delta > maxDelta) maxDelta = delta;
      const saving = oldR.length - newR.length;
      if (saving > bestSaving) bestSaving = saving;
      const oldOv = maxRoadOverlap(oldR.segments.map((s) => ({ lane: s.lane, fromS: s.s, toS: s.exitS }))).worst;
      if (oldOv > 5) oldLoops++;
      if (saving > 100) muchShorter++;
      assert.ok(
        newR.length <= oldR.length + GPS_UTURN_COST + 1e-2,
        `pair ${i} (${p.startRoad} -> ${p.goalRoad}): new ${newR.length.toFixed(1)} m > old ${oldR.length.toFixed(1)} m + ${GPS_UTURN_COST}`,
      );
    }
  }

  t.diagnostic(`compared=${compared} oldLoops=${oldLoops} muchShorter(>100m)=${muchShorter} maxDelta=${maxDelta.toFixed(1)}m bestSaving=${bestSaving.toFixed(1)}m avgOld=${(totalOld / Math.max(1, compared)).toFixed(0)}m avgNew=${(totalNew / Math.max(1, compared)).toFixed(0)}m`);
  assert.ok(compared >= 150, `expected >= 150 compared pairs, got ${compared}`);
  assert.ok(muchShorter >= 10, `expected >= 10 pairs much shorter than old loop, got ${muchShorter}`);
});

test('two-way road turnaround costs 60 m and beats looping around a block; one-way stays one-way', () => {
  const twoWay = net.lanes.find((l) => !l.oneway && !l.road.def.oneway && !l.closed && l.length > 220);
  assert.ok(twoWay, 'found a two-way road on Kuroshio');
  const bufA = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const bufB = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  sampleLane(net, twoWay, 160, bufA);
  sampleLane(net, twoWay, 60, bufB);
  const r = routeTo(net, { x: bufA.x, z: bufA.z, y: bufA.y, yaw: Math.atan2(bufA.tx, bufA.tz) }, { x: bufB.x, z: bufB.z });
  assert.ok(r, 'found turnaround route');
  assert.equal(r.uturn, true, 'marked as starting with a U-turn');
  assert.ok(r.length < 130, `expected ~100 m direct turnaround, got ${r.length.toFixed(1)} m`);

  const oneWay = net.lanes.find((l) => (l.oneway || l.road.def.oneway) && !l.closed && l.road.def.cls === 'expressway' && l.length > 400);
  assert.ok(oneWay, 'found a one-way expressway on Kuroshio');
  sampleLane(net, oneWay, 260, bufA);
  sampleLane(net, oneWay, 120, bufB);
  const ro = routeTo(net, { x: bufA.x, z: bufA.z, y: bufA.y, yaw: Math.atan2(bufA.tx, bufA.tz) }, { x: bufB.x, z: bufB.z });
  if (ro) {
    for (const seg of ro.segs) {
      if (seg.lane.road === oneWay.road) {
        assert.equal(seg.lane.dir, 1, 'one-way road stayed forward');
        assert.ok(seg.toS >= seg.fromS - 1e-4, 'did not reverse on one-way road');
      }
    }
  }
});

test('who drives back along the route on the other carriageway gets a new way', () => {
  const tracker = new RouteTracker(net);
  const roads = net.network.byId;
  const [there, back] = [roads.get('c1-f'), roads.get('c1-r')];
  const goal = there.path.sample(4600);
  const from = there.path.sample(2000);
  const s0 = back.path.nearest(from.x, from.z).s;
  tracker.setDestination({ x: goal.x, z: goal.z }, { x: from.x, z: from.z, y: there.heightAt(2000), yaw: Math.atan2(from.tx, from.tz) });
  const first = tracker.route;
  tracker.update({ x: from.x, z: from.z, y: there.heightAt(2000), yaw: 0 }, 0.5);
  const ahead = there.path.sample(2300);
  tracker.update({ x: ahead.x, z: ahead.z, y: there.heightAt(2300), yaw: 0 }, 0.5);
  const s1 = back.path.nearest(ahead.x, ahead.z).s;
  const way = Math.sign(s0 - s1);
  for (let t = 0; t < 8; t += 0.5) {
    const s = s1 + way * 40 * t;
    const q = back.path.sample(s);
    tracker.update({ x: q.x, z: q.z, y: back.heightAt(s), yaw: Math.atan2(q.tx, q.tz) }, 0.5);
  }
  assert.notEqual(tracker.route, first, 'planned again');
});

test('a waypoint with a height is on that road, not on the one under it', () => {
  const level = (at) => {
    const hit = snapToLane(net, at, undefined, true);
    return hit.lane.road.heightAt(hit.lane.dir > 0 ? hit.s : hit.lane.road.path.length - hit.s);
  };
  const spots = [];
  for (const road of net.roads) {
    if (road.walkKind || road.path.closed) continue;
    for (let s = 40; s < road.path.length - 40; s += 11) {
      const q = road.path.sample(s);
      const y = road.heightAt(s);
      const under = level({ x: q.x, z: q.z });
      if (Math.abs(under - y) > 6) spots.push({ x: q.x, y, z: q.z, under });
    }
  }
  assert.ok(spots.length > 10, `${spots.length} places where the road above or below was taken`);
  const wrong = spots.filter((p) => Math.abs(level(p) - p.y) > 3);
  assert.equal(wrong.length, 0, wrong.slice(0, 3).map((p) => `${p.x.toFixed()}, ${p.z.toFixed()} ${p.y.toFixed(1)} ${level(p).toFixed(1)}`).join(' | '));
  const tracker = new RouteTracker(net, spots[0]);
  tracker.update({ x: spots[0].x + 3, z: spots[0].z, y: spots[0].under, yaw: 0 }, 0.1);
  assert.equal(tracker.arrived, false, 'who passes under it has not arrived');
  tracker.update({ x: spots[0].x + 3, z: spots[0].z, y: spots[0].y, yaw: 0 }, 0.1);
  assert.equal(tracker.arrived, true);
});
