/** The search for a way over the lanes: what it says is driven step by step, and it does not look at the whole town for it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trafficNet } from '../island.mjs';
import { makeRng } from '../../src/core/rng.js';

test('a route costs what its moves cost, and gets there', () => {
  const net = trafficNet();
  const rng = makeRng(5);
  const opts = { maxCost: 2000, uturn: 45 };
  let found = 0;
  let asked = 0;
  const lane = net.lane;
  let looks = 0;
  net.lane = function (...a) {
    looks++;
    return lane.apply(this, a);
  };
  try {
    for (let i = 0; i < 400 && found < 60; i++) {
      let at = net.lanes[Math.floor(rng.next() * net.lanes.length)];
      let s = rng.next() * at.length;
      const q = { ...net.sample(at, s, { x: 0, z: 0, tx: 0, tz: 0, y: 0 }) };
      const way = rng.next() * Math.PI * 2;
      const far = 100 + rng.next() * 900;
      const goals = net.lanesAt(q.x + Math.sin(way) * far, q.z + Math.cos(way) * far, -Infinity, 40);
      if (!goals.length) continue;
      asked++;
      let r = net.route(at, s, goals, opts);
      if (!r) continue;
      found++;
      for (let hops = 0; r.first; hops++) {
        assert.ok(hops < 60, 'the way comes to an end');
        const f = r.first;
        const spent = 'uturn' in f ? opts.uturn : (at.closed ? (f.link.at - s + at.length) % at.length : f.link.at - s) + 8;
        [at, s] = 'uturn' in f ? [f.uturn, f.s] : [f.link.lane, f.link.toS];
        const rest = net.route(at, s, goals, opts);
        assert.ok(rest, 'from the next lane there is a way too');
        assert.ok(rest.cost <= r.cost - spent + 16, `${rest.cost.toFixed(1)} m are left of ${r.cost.toFixed(1)} after ${spent.toFixed(1)}`);
        r = rest;
      }
    }
  } finally {
    delete net.lane;
  }
  assert.ok(found >= 60, `${found} of ${asked} ways found`);
  assert.ok(looks / asked < 1500, `${(looks / asked).toFixed(0)} lanes turned round on for a way`);
});
