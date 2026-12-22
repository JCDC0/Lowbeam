import test from 'node:test';
import assert from 'node:assert/strict';
import { EARN, NitrousEarn } from '../src/vehicles/nitrous-earn.js';

const EPS = 1e-12;
const kmh = (v) => v / 3.6;

/** @param {Partial<import('../src/vehicles/nitrous-earn.js').Scene>} over */
function scene(over = {}) {
  return {
    fill: 0,
    burning: false,
    speed: 0,
    oncoming: false,
    nearMisses: 0,
    draft: null,
    hits: [],
    takedowns: 0,
    ...over,
  };
}

function approx(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) <= EPS, `${message ?? ''}: expected ${expected}, got ${actual}`);
}

test('EARN exposes the contract thresholds and rates', () => {
  approx(EARN.speedLow, kmh(180), 'speedLow');
  approx(EARN.speedHigh, kmh(250), 'speedHigh');
  approx(EARN.speedLowRate, 0.02, 'speedLowRate');
  approx(EARN.speedHighRate, 0.04, 'speedHighRate');
  approx(EARN.oncomingMinSpeed, kmh(80), 'oncomingMinSpeed');
  approx(EARN.oncomingRate, 0.05, 'oncomingRate');
  approx(EARN.nearMissAmount, 0.08, 'nearMissAmount');
  approx(EARN.draftGap, 15, 'draftGap');
  approx(EARN.draftOffset, 1.5, 'draftOffset');
  approx(EARN.draftLeadMinSpeed, 5, 'draftLeadMinSpeed');
  approx(EARN.draftMinSpeed, kmh(100), 'draftMinSpeed');
  approx(EARN.draftDelay, 1, 'draftDelay');
  approx(EARN.draftRate, 0.04, 'draftRate');
  approx(EARN.hitBase, 0.04, 'hitBase');
  approx(EARN.hitPerMps, 0.01, 'hitPerMps');
  approx(EARN.hitRefSpeed, 8, 'hitRefSpeed');
  approx(EARN.hitCap, 0.15, 'hitCap');
  approx(EARN.takedownAmount, 0.3, 'takedownAmount');
});

test('speed earns only above 180 km/h and replaces the rate at or above 250 km/h', () => {
  const earn = new NitrousEarn();

  assert.deepEqual(earn.step(1, scene({ speed: kmh(150) })), { amount: 0, charge: 0, reasons: [] });
  assert.deepEqual(earn.step(1, scene({ speed: kmh(180) })), { amount: 0, charge: 0, reasons: [] });

  const mid = earn.step(0.5, scene({ speed: kmh(200) }));
  approx(mid.amount, 0.01, 'mid amount');
  approx(mid.charge, 0.01, 'mid charge');
  assert.equal(mid.reasons.length, 1);
  assert.equal(mid.reasons[0].kind, 'speed');
  approx(mid.reasons[0].amount, 0.01, 'mid reason');

  const atHigh = earn.step(0.5, scene({ speed: kmh(250) }));
  approx(atHigh.amount, 0.02, 'at 250 amount');
  approx(atHigh.charge, 0.02, 'at 250 charge');
  assert.deepEqual(atHigh.reasons.map((r) => r.kind), ['speed']);
  approx(atHigh.reasons[0].amount, 0.02, 'at 250 reason');

  const overHigh = earn.step(1, scene({ speed: kmh(300) }));
  approx(overHigh.amount, 0.04, 'over 250 amount');
  approx(overHigh.charge, 0.04, 'over 250 charge');
});

test('oncoming lane requires oncoming and speed above 80 km/h; near misses always pay under oncoming', () => {
  const earn = new NitrousEarn();

  assert.deepEqual(earn.step(1, scene({ oncoming: false, speed: kmh(120) })), { amount: 0, charge: 0, reasons: [] });
  assert.deepEqual(earn.step(1, scene({ oncoming: true, speed: kmh(60) })), { amount: 0, charge: 0, reasons: [] });
  assert.deepEqual(earn.step(1, scene({ oncoming: true, speed: kmh(80) })), { amount: 0, charge: 0, reasons: [] });

  const laneOnly = earn.step(0.4, scene({ oncoming: true, speed: kmh(90) }));
  approx(laneOnly.amount, 0.02, 'lane only amount');
  approx(laneOnly.charge, 0.02, 'lane only charge');
  assert.equal(laneOnly.reasons.length, 1);
  assert.equal(laneOnly.reasons[0].kind, 'oncoming');

  const nearOnly = earn.step(0.5, scene({ oncoming: false, speed: 0, nearMisses: 2 }));
  approx(nearOnly.amount, 0.16, 'near miss only amount');
  approx(nearOnly.charge, 0.16, 'near miss only charge');
  assert.equal(nearOnly.reasons.length, 1);
  assert.equal(nearOnly.reasons[0].kind, 'oncoming');

  const both = earn.step(0.5, scene({ oncoming: true, speed: kmh(100), nearMisses: 1 }));
  approx(both.amount, 0.025 + 0.08, 'combined oncoming amount');
  approx(both.charge, 0.025 + 0.08, 'combined oncoming charge');
  assert.equal(both.reasons.length, 1);
  assert.equal(both.reasons[0].kind, 'oncoming');
  approx(both.reasons[0].amount, 0.105, 'combined oncoming reason');
});

test('draft pays only after 1 s and prorates the step that crosses 1 s', () => {
  const earn = new NitrousEarn();
  const drafting = scene({ speed: kmh(120), draft: { gap: 15, offset: -1.49, speed: 5.01 } });

  const s1 = earn.step(0.6, drafting);
  assert.deepEqual(s1, { amount: 0, charge: 0, reasons: [] });

  const s2 = earn.step(0.7, drafting);
  approx(s2.amount, 0.3 * 0.04, 'crossing 1 s amount');
  approx(s2.charge, 0.3 * 0.04, 'crossing 1 s charge');
  assert.equal(s2.reasons.length, 1);
  assert.equal(s2.reasons[0].kind, 'draft');
  approx(s2.reasons[0].amount, 0.012, 'crossing 1 s reason');

  const s3 = earn.step(0.5, drafting);
  approx(s3.amount, 0.5 * 0.04, 'full draft step amount');
  approx(s3.charge, 0.5 * 0.04, 'full draft step charge');

  earn.reset();
  assert.deepEqual(earn.step(1, drafting), { amount: 0, charge: 0, reasons: [] });
  const afterExact = earn.step(0.25, drafting);
  approx(afterExact.amount, 0.25 * 0.04, 'after exact 1 s amount');
});

test('draft requires car ahead moving within 15 m and in line, and resets on any break', () => {
  const good = scene({ speed: kmh(120), draft: { gap: 10, offset: 0, speed: 20 } });
  const badCases = [
    scene({ speed: kmh(120), draft: null }),
    scene({ speed: kmh(120), draft: { gap: 15.01, offset: 0, speed: 20 } }),
    scene({ speed: kmh(120), draft: { gap: 10, offset: 1.5, speed: 20 } }),
    scene({ speed: kmh(120), draft: { gap: 10, offset: -1.5, speed: 20 } }),
    scene({ speed: kmh(120), draft: { gap: 10, offset: 0, speed: 5 } }),
    scene({ speed: kmh(100), draft: { gap: 10, offset: 0, speed: 20 } }),
  ];

  for (const bad of badCases) {
    const earn = new NitrousEarn();
    earn.step(0.8, good);
    assert.deepEqual(earn.step(0.5, bad), { amount: 0, charge: 0, reasons: [] });
    assert.deepEqual(earn.step(0.8, good), { amount: 0, charge: 0, reasons: [] });
  }

  const earn = new NitrousEarn();
  earn.step(1.2, good);
  earn.reset();
  assert.deepEqual(earn.step(0.9, good), { amount: 0, charge: 0, reasons: [] });
  const paid = earn.step(0.2, good);
  approx(paid.amount, 0.1 * 0.04, 'after reset amount');
});

test('hits scale from 4 % up to 15 % and combine into one hit reason', () => {
  const earn = new NitrousEarn();
  const cases = [
    [5, 0.04],
    [8, 0.04],
    [12, 0.08],
    [30, 0.15],
  ];

  for (const [closing, expected] of cases) {
    const res = earn.step(0.1, scene({ hits: [closing] }));
    approx(res.amount, expected, `hit ${closing} amount`);
    approx(res.charge, expected, `hit ${closing} charge`);
    assert.equal(res.reasons.length, 1);
    assert.equal(res.reasons[0].kind, 'hit');
    approx(res.reasons[0].amount, expected, `hit ${closing} reason`);
  }

  const multi = earn.step(0.1, scene({ hits: [5, 8, 12, 30] }));
  approx(multi.amount, 0.31, 'multi hit amount');
  approx(multi.charge, 0.31, 'multi hit charge');
  assert.equal(multi.reasons.length, 1);
  assert.equal(multi.reasons[0].kind, 'hit');
  approx(multi.reasons[0].amount, 0.31, 'multi hit reason');
});

test('takedowns earn 0.30 each', () => {
  const earn = new NitrousEarn();
  const single = earn.step(0.1, scene({ takedowns: 1 }));
  approx(single.amount, 0.3, 'single takedown');
  approx(single.charge, 0.3, 'single takedown charge');
  assert.deepEqual(single.reasons.map((r) => r.kind), ['takedown']);

  const double = earn.step(0.1, scene({ takedowns: 2 }));
  approx(double.amount, 0.6, 'double takedown');
  approx(double.charge, 0.6, 'double takedown charge');
});

test('sources add up in contract order with one entry per kind', () => {
  const earn = new NitrousEarn();
  const full = scene({
    fill: 0,
    speed: kmh(260),
    oncoming: true,
    nearMisses: 1,
    draft: { gap: 8, offset: 0.5, speed: 30 },
    hits: [10, 12],
    takedowns: 1,
  });

  earn.step(1, full);
  const res = earn.step(1, full);
  const expected = {
    speed: 0.04,
    oncoming: 0.05 + 0.08,
    draft: 0.04,
    hit: 0.06 + 0.08,
    takedown: 0.3,
  };
  const total = expected.speed + expected.oncoming + expected.draft + expected.hit + expected.takedown;

  assert.deepEqual(
    res.reasons.map((r) => r.kind),
    ['speed', 'oncoming', 'draft', 'hit', 'takedown'],
  );
  for (const r of res.reasons) {
    approx(r.amount, expected[r.kind], `reason ${r.kind}`);
  }
  const sum = res.reasons.reduce((acc, r) => acc + r.amount, 0);
  assert.equal(res.amount, sum);
  approx(res.amount, total, 'combined total');
  approx(res.charge, total, 'combined charge');
});

test('cap scales every reason by room / sum while charge keeps the uncapped sum', () => {
  const earn = new NitrousEarn();
  const base = scene({
    fill: 0.85,
    speed: kmh(260),
    oncoming: true,
    nearMisses: 1,
    draft: { gap: 10, offset: 0, speed: 30 },
    hits: [12],
    takedowns: 1,
  });

  earn.step(1, scene({ fill: 0, speed: kmh(120), draft: { gap: 10, offset: 0, speed: 30 } }));
  const res = earn.step(1, base);
  const raw = [0.04, 0.13, 0.04, 0.08, 0.3];
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const room = 1 - base.fill;
  const factor = room / rawSum;

  assert.deepEqual(
    res.reasons.map((r) => r.kind),
    ['speed', 'oncoming', 'draft', 'hit', 'takedown'],
  );
  for (let i = 0; i < raw.length; i++) {
    approx(res.reasons[i].amount, raw[i] * factor, `scaled ${res.reasons[i].kind}`);
  }
  const sum = res.reasons.reduce((a, r) => a + r.amount, 0);
  assert.equal(res.amount, sum);
  approx(res.amount, room, 'capped amount');
  approx(res.charge, rawSum, 'uncapped charge');

  const full = earn.step(1, { ...base, fill: 1 });
  assert.equal(full.amount, 0);
  assert.deepEqual(full.reasons, []);
  approx(full.charge, rawSum, 'charge on full bottle');

  const over = earn.step(1, { ...base, fill: 1.2 });
  assert.equal(over.amount, 0);
  assert.deepEqual(over.reasons, []);
  approx(over.charge, rawSum, 'charge above full bottle');
});

test('burning earns nothing and keeps tracking the draft timer', () => {
  const earn = new NitrousEarn();
  const active = scene({
    burning: true,
    speed: kmh(260),
    oncoming: true,
    nearMisses: 2,
    draft: { gap: 10, offset: 0, speed: 30 },
    hits: [20],
    takedowns: 1,
  });

  assert.deepEqual(earn.step(0.6, active), { amount: 0, charge: 0, reasons: [] });
  assert.deepEqual(earn.step(0.6, active), { amount: 0, charge: 0, reasons: [] });

  const after = earn.step(0.5, { ...active, burning: false, oncoming: false, nearMisses: 0, hits: [], takedowns: 0, speed: kmh(120) });
  approx(after.amount, 0.5 * 0.04, 'draft carried through burn');
  approx(after.charge, 0.5 * 0.04, 'charge carried through burn');
  assert.deepEqual(after.reasons.map((r) => r.kind), ['draft']);

  earn.step(0.5, { ...active, draft: null });
  const resetAfterBurn = earn.step(0.5, { ...active, burning: false, oncoming: false, nearMisses: 0, hits: [], takedowns: 0, speed: kmh(120) });
  assert.deepEqual(resetAfterBurn, { amount: 0, charge: 0, reasons: [] });
});

test('instances keep separate draft timers and negative dt does not subtract', () => {
  const a = new NitrousEarn();
  const b = new NitrousEarn();
  const drafting = scene({ speed: kmh(200), draft: { gap: 10, offset: 0, speed: 20 } });

  a.step(1, drafting);
  const resA = a.step(0.5, drafting);
  const resB = b.step(0.5, drafting);
  assert.deepEqual(resA.reasons.map((r) => r.kind), ['speed', 'draft']);
  assert.deepEqual(resB.reasons.map((r) => r.kind), ['speed']);

  assert.deepEqual(a.step(-1, scene({ speed: kmh(260), oncoming: true })), { amount: 0, charge: 0, reasons: [] });
});
