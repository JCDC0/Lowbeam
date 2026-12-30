import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARGO, JOB, JobBoard, freshness, payOf } from '../src/race/job.js';
import { makeRng } from '../src/core/rng.js';

const places = ['garage', 'station', 'apron', 'hideout', 'garage', 'hideout', 'apron', 'station'].map((kind, i) => ({ id: `p${i}`, name: `P${i}`, kind, x: i * 900, z: (i % 3) * 500, y: 0 }));
const board = (seed = 3) => new JobBoard(places, (a, b) => Math.hypot(a.x - b.x, a.z - b.z) * 1.3, makeRng(seed).next);
const at = (p, more = {}) => ({ dt: 0.1, x: p.x, z: p.z, speed: 0, dv: 0, hull: 1, chased: false, ...more });

/** A board with one kind of job taken. */
function on(cargo) {
  for (let seed = 1; seed < 60; seed++) {
    const b = board(seed);
    for (let i = 0; i < 40; i++) b.step(at({ x: 3000, z: 0 }));
    const offer = b.offers.find((o) => o.cargo === cargo);
    if (offer) {
      b.take(offer);
      b.takeNews();
      return b;
    }
  }
  throw new Error(`no offer of ${cargo}`);
}
const away = { x: -5000, z: -5000 };
const run = (b, seconds, w) => {
  for (let t = 0; t < seconds && b.job; t += 0.1) b.step(at(away, w));
};

test('offers come up near the player, not too many of a kind, and go away again', () => {
  const b = board();
  for (let i = 0; i < 60; i++) b.step(at({ x: 3000, z: 0 }));
  assert.ok(b.offers.length >= 3 && b.offers.length <= JOB.offers, `${b.offers.length} offers`);
  for (const c of Object.keys(CARGO)) assert.ok(b.offers.filter((o) => o.cargo === c).length <= 3, `${c} too often`);
  for (const o of b.offers) {
    const cargo = CARGO[o.cargo];
    assert.ok(cargo.at.includes(o.from.kind) && (!cargo.to || cargo.to.includes(o.to.kind)), `${o.cargo} from a ${o.from.kind} to a ${o.to.kind}`);
    assert.ok(o.pay > 8000 && o.par > 60 && o.par < 240, `${o.pay} yen in ${o.par} s`);
  }
  const first = b.offers[0];
  assert.equal(b.offerAt({ ...first.from, speed: 10 }), null, 'not in passing');
  assert.equal(b.offerAt({ ...first.from, speed: 0 }), first);
  b.time += JOB.lasts + 1;
  b.step(at({ x: 3000, z: 0 }));
  assert.ok(!b.offers.includes(first));
});

test('glass bears a brisk drive and no rough one', () => {
  const calm = on('glass');
  run(calm, 90, { dv: 0.7 * 9.81 * 0.1, speed: 30 });
  assert.equal(calm.job.condition, 1);
  const wild = on('glass');
  run(wild, 60, { dv: 1.35 * 9.81 * 0.1, speed: 40 });
  assert.equal(wild.job, null);
  assert.equal(wild.takeNews().at(-1).type, 'failed');
  const bumped = on('glass');
  bumped.step(at(away, { dv: 6 }));
  assert.ok(bumped.job.condition > 0.7 && bumped.job.condition < 0.9, `${bumped.job.condition}`);
});

test('fish is worth less by the minute, whatever the driving', () => {
  assert.equal(freshness(20, 100), 1);
  assert.ok(freshness(100, 100) > 0.6 && freshness(100, 100) < 0.7);
  assert.equal(freshness(200, 100), 0);
  const b = on('fish');
  run(b, b.job.par * 2);
  assert.equal(b.job, null);
});

test('a crate gets the police on the way, and is not handed over in front of them', () => {
  const b = on('crate');
  const { from, to } = b.job;
  const along = (k) => ({ x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k });
  b.step(at(along(0.1)));
  assert.equal(b.job.tipped, false);
  b.step(at(along(0.6)));
  assert.equal(b.takeNews()[0].type, 'tip');
  b.step(at(b.job.to, { chased: true }));
  assert.ok(b.job, 'handed over with the police looking on');
  b.step(at(b.job.to));
  assert.equal(b.takeNews().at(-1).type, 'done');
});

test("a customer's car pays by its state, and a wreck costs", () => {
  const b = on('car');
  const { job } = b;
  b.step(at(job.to, { hull: 0.6 }));
  const done = b.takeNews().at(-1);
  assert.equal(done.yen, payOf(job, 0.6, 0));
  assert.equal(done.clean, false);
  const c = on('car');
  c.step(at(away, { hull: 0 }));
  assert.equal(c.takeNews().at(-1).fine, JOB.wreck);
});

test('clean jobs in a row pay more, and a lost one ends that', () => {
  const b = on('glass');
  b.step(at(b.job.to));
  assert.deepEqual([b.streak, b.done], [1, 1]);
  assert.ok(payOf({ pay: 10000 }, 1, b.streak) > payOf({ pay: 10000 }, 1, 0));
  assert.deepEqual(new JobBoard(places, () => 1, Math.random, b.save()).save(), b.save());
  b.job = { ...on('fish').job };
  b.fail('X');
  assert.equal(b.streak, 0);
});

test('job pay adds JOB.base to the distance rate and uses updated rates and streak', () => {
  assert.equal(JOB.base, 4000);
  assert.deepEqual(
    Object.fromEntries(Object.entries(CARGO).map(([k, v]) => [k, v.rate])),
    { glass: 6500, fish: 6500, crate: 8500, car: 7000, hot: 11000 },
  );
  assert.deepEqual(JOB.streak, [1, 1.1, 1.2, 1.35, 1.5]);
  const b = on('hot');
  const expected = Math.round((JOB.base + (b.job.length / 1000) * 11000) / 100) * 100;
  assert.equal(b.job.pay, expected);
  assert.equal(payOf({ pay: 10000 }, 1, 1), 11000);
  assert.equal(payOf({ pay: 10000 }, 1, 2), 12000);
  assert.equal(payOf({ pay: 10000 }, 1, 3), 13500);
  assert.equal(payOf({ pay: 10000 }, 1, 4), 15000);
});
