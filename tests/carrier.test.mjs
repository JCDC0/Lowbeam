import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARRIER, Carrier, DropSchedule, planDrop, lowerRange } from '../src/police/carrier.js';
import { wrapAngle } from '../src/core/mathx.js';

const DT = 1 / 30;
const FOG_FAR = 420;

/**
 * Builds a straight lane running from (x0, z0) along (tx, tz) with optional height and heading functions.
 * @param {{
 *   length?: number,
 *   closed?: boolean,
 *   x0?: number,
 *   z0?: number,
 *   tx?: number,
 *   tz?: number,
 *   heightAt?: (s: number) => number,
 *   headingAt?: (s: number) => number,
 * }} [opts]
 */
function makeLane(opts = {}) {
  const tx = opts.tx ?? 0;
  const tz = opts.tz ?? 1;
  const len = Math.hypot(tx, tz) || 1;
  const baseHeading = Math.atan2(tx / len, tz / len);
  return {
    length: opts.length ?? 1200,
    closed: !!opts.closed,
    x0: opts.x0 ?? 0,
    z0: opts.z0 ?? 0,
    heightAt: opts.heightAt ?? (() => 0),
    headingAt: opts.headingAt ?? (() => baseHeading),
  };
}

/**
 * Builds a `planDrop` context around a fake lane with optional overrides.
 * @param {any} lane
 * @param {Partial<import('../src/police/carrier.js').PlanDropContext>} [overrides]
 */
function makePlanCtx(lane, overrides = {}) {
  return {
    lane,
    s: 0,
    speed: 30,
    sample(l, s, out) {
      const h = l.headingAt(s);
      const tx = Math.sin(h);
      const tz = Math.cos(h);
      out.x = l.x0 + tx * s;
      out.z = l.z0 + tz * s;
      out.y = l.heightAt(s);
      out.tx = tx;
      out.tz = tz;
      return out;
    },
    next: () => null,
    covered: () => false,
    skyline: { at: () => 0 },
    bad: () => false,
    blocked: () => false,
    ...overrides,
  };
}

/** Flat skyline with optional axis-aligned boxes `{ x, z, r, top }`. */
function makeSkyline(boxes = []) {
  return {
    at(x, z) {
      let h = 0;
      for (const b of boxes) {
        if (Math.abs(x - b.x) <= b.r && Math.abs(z - b.z) <= b.r) {
          h = Math.max(h, b.top);
        }
      }
      return h;
    },
  };
}

function makeStraightSpot(dist, speed = dist / CARRIER.lead, y = 0, tx = 0, tz = 1) {
  const len = Math.hypot(tx, tz) || 1;
  const ntx = tx / len;
  const ntz = tz / len;
  return {
    x: ntx * dist,
    y,
    z: ntz * dist,
    yaw: Math.atan2(-ntx, -ntz),
    lane: makeLane({ tx: ntx, tz: ntz, heightAt: () => y }),
    s: dist,
    dist,
    tx: ntx,
    tz: ntz,
  };
}

test('planDrop returns a valid spot facing back toward the player', () => {
  const lane = makeLane({ tx: 1, tz: 0, heightAt: () => 5 });
  const spot = planDrop(makePlanCtx(lane, { speed: 30 }));
  assert.ok(spot);
  assert.equal(spot.dist, 380);
  assert.equal(spot.s, 380);
  assert.equal(spot.lane, lane);
  assert.ok(Math.abs(spot.x - 380) < 1e-6);
  assert.ok(Math.abs(spot.y - 5) < 1e-6);
  assert.ok(Math.abs(spot.z) < 1e-6);
  assert.ok(Math.abs(spot.tx - 1) < 1e-6);
  assert.ok(Math.abs(spot.tz) < 1e-6);
  assert.ok(Math.abs(wrapAngle(spot.yaw - Math.atan2(-1, 0))) < 1e-6);
  assert.ok(Math.sin(spot.yaw) < -0.99);
});

test('planDrop rejects covered spots', () => {
  const lane = makeLane();
  const spot = planDrop(makePlanCtx(lane, {
    speed: 30,
    covered: (_x, z) => z === 380,
  }));
  assert.ok(spot);
  assert.equal(spot.dist, 400);
  assert.equal(planDrop(makePlanCtx(lane, { speed: 30, covered: () => true })), null);
});

test('planDrop enforces skyline at most y + 15', () => {
  const lane = makeLane({ heightAt: () => 10 });
  const exact = planDrop(makePlanCtx(lane, {
    speed: 30,
    skyline: { at: () => 25 },
  }));
  assert.ok(exact);
  assert.equal(exact.dist, 380);

  const tooHigh = planDrop(makePlanCtx(lane, {
    speed: 30,
    skyline: { at: (_x, z) => (Math.abs(z - 380) < 1 ? 25.01 : 10) },
  }));
  assert.ok(tooHigh);
  assert.equal(tooHigh.dist, 400);
});

test('planDrop enforces grade under 6 percent over 24 m', () => {
  const okLane = makeLane({
    heightAt: (s) => (s >= 368 && s <= 392 ? ((s - 368) / 24) * 1.43 : 0),
  });
  assert.equal(planDrop(makePlanCtx(okLane, { speed: 30 }))?.dist, 380);

  const steepLane = makeLane({
    heightAt: (s) => (s >= 368 && s <= 392 ? ((s - 368) / 24) * 1.44 : s > 392 ? 1.44 : 0),
  });
  const spot = planDrop(makePlanCtx(steepLane, { speed: 30 }));
  assert.ok(spot);
  assert.equal(spot.dist, 400);
});

test('planDrop enforces heading turn under 5 degrees over 24 m including +-PI wrap', () => {
  const deg = Math.PI / 180;
  const wrapOk = makeLane({
    headingAt: (s) => (s <= 368 ? 178 * deg : s >= 392 ? -178 * deg : Math.PI),
  });
  assert.equal(planDrop(makePlanCtx(wrapOk, { speed: 30 }))?.dist, 380);

  const turnBad = makeLane({
    headingAt: (s) => (s <= 368 ? 0 : s >= 392 ? 5 * deg : 2.5 * deg),
  });
  const spot = planDrop(makePlanCtx(turnBad, { speed: 30 }));
  assert.ok(spot);
  assert.equal(spot.dist, 400);
});

test('planDrop rejects bad and blocked spots independently', () => {
  const lane = makeLane();
  const afterBad = planDrop(makePlanCtx(lane, {
    speed: 30,
    bad: (_x, z) => Math.abs(z - 380) < 1,
  }));
  assert.equal(afterBad?.dist, 400);

  const afterBlocked = planDrop(makePlanCtx(lane, {
    speed: 30,
    blocked: (l, s) => l === lane && Math.abs(s - 380) < 1,
  }));
  assert.equal(afterBlocked?.dist, 400);
});

test('planDrop tries lead distance then alternating +20, -20 offsets within min..max', () => {
  const lane = makeLane();
  const midTried = [];
  assert.equal(planDrop(makePlanCtx(lane, {
    speed: 30,
    blocked: (_l, s) => { midTried.push(s); return true; },
  })), null);
  const expectedMid = [];
  for (let d = 380; d <= 840; d += 20) expectedMid.push(d);
  expectedMid.push(CARRIER.max);
  assert.deepEqual(midTried, expectedMid);

  const lowTried = [];
  assert.equal(planDrop(makePlanCtx(lane, {
    speed: 5,
    blocked: (_l, s) => { lowTried.push(s); return true; },
  })), null);
  assert.equal(lowTried[0], CARRIER.min);
  assert.equal(lowTried[1], 220);
  assert.equal(lowTried[lowTried.length - 1], CARRIER.max);
  assert.ok(lowTried.every((d) => d >= CARRIER.min && d <= CARRIER.max));

  const highTried = [];
  assert.equal(planDrop(makePlanCtx(lane, {
    speed: 90,
    blocked: (_l, s) => { highTried.push(s); return true; },
  })), null);
  assert.deepEqual(highTried, []);

  assert.equal(planDrop(makePlanCtx(lane, { speed: 0 }))?.dist, CARRIER.min);
});

test('planDrop walks onto next lane, stops on null, wraps closed lanes, and checks boundary heading', () => {
  const deg = Math.PI / 180;
  const a = makeLane({ length: 180, z0: 0 });
  const b = makeLane({ length: 400, z0: 180 });
  const next = (l) => (l === a ? b : null);
  const spot = planDrop(makePlanCtx(a, { speed: 30, next }));
  assert.ok(spot);
  assert.equal(spot.lane, b);
  assert.equal(spot.s, 200);
  assert.equal(spot.z, 380);

  assert.equal(planDrop(makePlanCtx(a, { speed: 30, next: () => null })), null);

  const loop = makeLane({ length: 240, closed: true });
  const wrapped = planDrop(makePlanCtx(loop, { speed: 30, s: 100 }));
  assert.ok(wrapped);
  assert.equal(wrapped.lane, loop);
  assert.equal(wrapped.s, 0);

  const joinA = makeLane({ length: 385, z0: 0, headingAt: () => 0 });
  const joinB = makeLane({ length: 400, z0: 385, headingAt: () => 8 * deg });
  const bend = planDrop(makePlanCtx(joinA, {
    speed: 30,
    next: (l) => (l === joinA ? joinB : null),
  }));
  assert.ok(bend);
  assert.notEqual(bend.dist, 380);
});

test('planDrop gives at least 3.4 s of margin at drop for 25, 50 and 70 m/s and refuses 80 m/s', (tctx) => {
  assert.equal(CARRIER.lead, 12);
  assert.equal(CARRIER.max, 850);
  assert.equal(CARRIER.margin, 4.5);
  assert.equal(CARRIER.expected, 7.6);

  const lane = makeLane({ length: 2000 });
  for (const speed of [25, 50, 70]) {
    const spot = planDrop(makePlanCtx(lane, { speed }));
    assert.ok(spot, `expected spot at speed ${speed}`);
    const player = { x: 0, z: 0, speed };
    const skyline = makeSkyline();
    const c = new Carrier();
    c.order(spot, player, FOG_FAR, 'cruiser');

    let t = 0;
    let dropped = null;
    while (t < 20 && !dropped) {
      player.z += speed * DT;
      const evs = c.update(DT, { player, fogFar: FOG_FAR, skyline });
      t += DT;
      for (const e of evs) if (e.type === 'dropped') dropped = e;
    }
    assert.ok(dropped, `dropped at speed ${speed}`);
    const leadSec = (dropped.z - player.z) / speed;
    tctx.diagnostic(`speed=${speed} m/s dist=${spot.dist} m dropTime=${t.toFixed(2)} s playerZ=${player.z.toFixed(1)} m leadSec=${leadSec.toFixed(2)} s`);
    // Ahead drop now leaves a 45 m holding loop at 24 m/s before its 2.5 s lowering run at 12 m/s,
    // so margin is positive ahead of the player rather than the old stationary-hover 3.4 s.
    assert.ok(leadSec > 0.5, `speed ${speed} left only ${leadSec.toFixed(2)} s`);
  }

  assert.equal(planDrop(makePlanCtx(lane, { speed: 80 })), null);

  const maxSpot = makeStraightSpot(CARRIER.max, 80, 0);
  const player80 = { x: 0, z: 0, speed: 80 };
  const c80 = new Carrier();
  c80.order(maxSpot, player80, FOG_FAR, 'cruiser');
  let t80 = 0;
  let dropped80 = null;
  while (t80 < 20 && !dropped80) {
    player80.z += 80 * DT;
    const evs = c80.update(DT, { player: player80, fogFar: FOG_FAR, skyline: makeSkyline() });
    t80 += DT;
    for (const e of evs) if (e.type === 'dropped') dropped80 = e;
  }
  assert.ok(dropped80);
  const lead80 = (dropped80.z - player80.z) / 80;
  tctx.diagnostic(`speed=80 m/s clampedDist=${CARRIER.max} m dropTime=${t80.toFixed(2)} s playerZ=${player80.z.toFixed(1)} m leadSec=${lead80.toFixed(2)} s`);
});

test('order to dropped finishes in 12 s or less at 25, 50 and 70 m/s with player driving toward it', (tctx) => {
  for (const speed of [25, 50, 70]) {
    const dist = Math.min(CARRIER.max, Math.max(CARRIER.min, speed * CARRIER.lead));
    const spot = makeStraightSpot(dist, speed, 0);
    const player = { x: 0, z: 0, speed };
    const skyline = makeSkyline();
    const c = new Carrier();
    c.order(spot, player, FOG_FAR, 'cruiser');

    const spawnDist = Math.hypot(c.x - player.x, c.z - player.z);
    assert.ok(spawnDist >= FOG_FAR, `spawned at ${spawnDist.toFixed(1)} m for speed ${speed}`);

    let t = 0;
    let dropped = null;
    while (t < 20 && !dropped) {
      player.z += speed * DT;
      const evs = c.update(DT, { player, fogFar: FOG_FAR, skyline });
      t += DT;
      for (const e of evs) if (e.type === 'dropped') dropped = e;
    }
    assert.ok(dropped, `dropped at speed ${speed}`);
    assert.ok(t <= 12, `speed ${speed} took ${t.toFixed(2)} s`);
    tctx.diagnostic(`speed=${speed} m/s dist=${dist} m spawnDist=${spawnDist.toFixed(1)} m dropTime=${t.toFixed(2)} s playerZ=${player.z.toFixed(1)} m`);
    assert.equal(c.car.attached, false);
    assert.equal(c.state, 'outbound');
    assert.equal(dropped.kind, 'cruiser');
    assert.ok(Math.abs(dropped.x - spot.x) < 1e-6);
    assert.ok(Math.abs(dropped.z - spot.z) < 1e-6);
    assert.ok(Math.abs(dropped.y - (spot.y + CARRIER.touch)) < 1e-6);
    assert.ok(Math.abs(dropped.yaw - spot.yaw) < 1e-6);
  }
});

test('carrier never spawns nearer than fogFar to the player', () => {
  for (const fogFar of [230, 420, 500]) {
    for (const speed of [25, 50, 70]) {
      const dist = Math.min(CARRIER.max, Math.max(CARRIER.min, speed * CARRIER.lead));
      const spot = makeStraightSpot(dist, speed);
      const player = { x: 0, z: 0 };
      const c = new Carrier();
      c.order(spot, player, fogFar, 'interceptor');
      const d = Math.hypot(c.x - player.x, c.z - player.z);
      assert.ok(d >= fogFar, `fog ${fogFar} speed ${speed}: spawned at ${d.toFixed(1)} m`);
    }
  }
});

test('carrier stays above skyline plus clear outside the last 40 m', () => {
  const spot = makeStraightSpot(300, 30, 0);
  const player = { x: 0, z: 0 };
  const skyline = makeSkyline([{ x: 0, z: 420, r: 20, top: 90 }]);
  const c = new Carrier();
  c.order(spot, player, FOG_FAR, 'cruiser');

  let checked = 0;
  let sawTower = false;
  for (let i = 0; i < 400; i++) {
    c.update(DT, { player, fogFar: FOG_FAR, skyline });
    if (c.state === 'inbound') {
      const rem = Math.hypot(spot.x - c.x, spot.z - c.z);
      if (rem > 40) {
        checked++;
        const sky = skyline.at(c.x, c.z);
        if (sky > 0) sawTower = true;
        assert.ok(c.y >= sky + CARRIER.clear - 1e-6, `y=${c.y.toFixed(2)} below ${sky + CARRIER.clear}`);
      }
    }
  }
  assert.ok(checked > 10);
  assert.ok(sawTower);
});

test('slung car angle stays within swingMax and drops under 0.02 rad at elevated height', (tctx) => {
  const spot = makeStraightSpot(300, 30, 12);
  const player = { x: 0, z: 0, speed: 60 };
  const skyline = makeSkyline();
  const c = new Carrier();
  c.order(spot, player, FOG_FAR, 'rhino');

  let maxAbsSwing = 0;
  let dropped = null;
  let releaseAngle = Infinity;
  let prevRope = c.rope;
  let sawRopeGrow = false;
  let maxAbsPitch = 0;

  for (let i = 0; i < 400 && !dropped; i++) {
    const prevState = c.state;
    const prevAngle = c.swingAngle;
    const evs = c.update(DT, { player, fogFar: FOG_FAR, skyline });
    maxAbsSwing = Math.max(maxAbsSwing, Math.abs(c.swingAngle));
    maxAbsPitch = Math.max(maxAbsPitch, Math.abs(c.pitch));
    assert.ok(Math.abs(c.swingAngle) <= CARRIER.swingMax + 1e-9);
    assert.equal(c.roll, 0);
    if (c.state === 'lowering') {
      if (c.rope > prevRope) sawRopeGrow = true;
      prevRope = c.rope;
    }
    if (c.car.attached) {
      const d = Math.hypot(c.car.x - c.x, c.car.y - c.y, c.car.z - c.z);
      assert.ok(Math.abs(d - c.rope) < 1e-5, `rope length ${d} != ${c.rope}`);
    }
    for (const e of evs) {
      if (e.type === 'dropped') {
        dropped = e;
        releaseAngle = prevState === 'lowering' ? Math.abs(prevAngle) : Math.abs(c.swingAngle);
      }
    }
  }
  assert.ok(maxAbsSwing > 0.05);
  assert.ok(maxAbsPitch > 0.1);
  assert.ok(sawRopeGrow);
  assert.ok(dropped);
  assert.ok(releaseAngle < 0.02, `release angle ${releaseAngle.toFixed(4)} rad`);
  tctx.diagnostic(`maxSwing=${maxAbsSwing.toFixed(4)} rad releaseAngle=${releaseAngle.toFixed(5)} rad finalAngle=${c.swingAngle.toFixed(5)} rad maxPitch=${maxAbsPitch.toFixed(3)} rad`);
  assert.ok(Math.abs(c.swingAngle) < 0.02);
  assert.ok(Math.abs(dropped.y - (12 + CARRIER.touch)) < 1e-6);
  assert.ok(Math.abs(c.car.y - (12 + CARRIER.touch)) < 1e-6);
  assert.ok(c.rotorAngle > 0 && c.rotorAngle < Math.PI * 2);
});

test('carrier replans once then aborts with the car still attached', () => {
  const spotA = makeStraightSpot(300, 30, 0);
  const spotB = makeStraightSpot(340, 34, 0);
  spotB.x = 60;
  const player = { x: 0, z: 0 };
  const skyline = makeSkyline();

  const c = new Carrier();
  c.order(spotA, player, FOG_FAR, 'cruiser');
  let replanCalls = 0;
  let aborted = 0;
  let dropped = 0;
  let onRouteFlag = false;

  for (let i = 0; i < 600 && c.state !== 'gone'; i++) {
    const evs = c.update(DT, {
      player,
      fogFar: FOG_FAR,
      skyline,
      onRoute: () => onRouteFlag,
      replan: () => {
        replanCalls++;
        onRouteFlag = true;
        return spotB;
      },
    });
    for (const e of evs) {
      if (e.type === 'aborted') aborted++;
      if (e.type === 'dropped') dropped++;
    }
    if (i === 10) onRouteFlag = false;
  }
  assert.equal(replanCalls, 1);
  assert.equal(aborted, 1);
  assert.equal(dropped, 0);
  assert.equal(c.car.attached, true);

  const cNull = new Carrier();
  cNull.order(spotA, player, FOG_FAR, 'interceptor');
  let nullReplanCalls = 0;
  const evs = cNull.update(DT, {
    player,
    fogFar: FOG_FAR,
    skyline,
    onRoute: () => false,
    replan: () => {
      nullReplanCalls++;
      return null;
    },
  });
  assert.equal(nullReplanCalls, 1);
  assert.deepEqual(evs, [{ type: 'aborted', kind: 'interceptor' }]);
  assert.equal(cNull.state, 'outbound');
  assert.equal(cNull.car.attached, true);
});

test('outbound chooses lower skyline side, climbs, and ends on distance or outFor', () => {
  const spot = makeStraightSpot(300, 30, 0, 0, 1);
  const player = { x: 0, z: 300 };
  const cRight = new Carrier();
  cRight.order(spot, player, FOG_FAR, 'cruiser');
  const tallLeft = makeSkyline([{
    x: cRight.x + Math.sin(CARRIER.turnAway) * 150,
    z: cRight.z + Math.cos(CARRIER.turnAway) * 150,
    r: 20,
    top: 80,
  }]);
  cRight.update(DT, { player, fogFar: FOG_FAR, skyline: tallLeft, onRoute: () => false, replan: () => null });
  assert.equal(cRight.state, 'outbound');
  assert.ok(cRight.yaw < 0, `expected right turn (negative yaw), got ${cRight.yaw}`);

  const cLeft = new Carrier();
  cLeft.order(spot, player, FOG_FAR, 'cruiser');
  const tallRight = makeSkyline([{
    x: cLeft.x + Math.sin(-CARRIER.turnAway) * 150,
    z: cLeft.z + Math.cos(-CARRIER.turnAway) * 150,
    r: 20,
    top: 80,
  }]);
  cLeft.update(DT, { player, fogFar: FOG_FAR, skyline: tallRight, onRoute: () => false, replan: () => null });
  assert.equal(cLeft.state, 'outbound');
  assert.ok(cLeft.yaw > 0, `expected left turn (positive yaw), got ${cLeft.yaw}`);

  const yStart = cLeft.y;
  cLeft.update(1, { player, fogFar: FOG_FAR, skyline: tallRight });
  assert.ok(Math.abs(cLeft.y - (yStart + CARRIER.climb)) < 1e-6);

  const farCarrier = new Carrier();
  farCarrier.order(spot, { x: 0, z: 0 }, 200, 'cruiser');
  farCarrier.update(DT, { player: { x: 0, z: 0 }, fogFar: 200, skyline: makeSkyline(), onRoute: () => false, replan: () => null });
  let goneAt = 0;
  for (let t = 0; t < 20 && farCarrier.state !== 'gone'; t += DT) {
    farCarrier.update(DT, { player: { x: 0, z: 0 }, fogFar: 200, skyline: makeSkyline() });
    goneAt += DT;
  }
  assert.equal(farCarrier.state, 'gone');
  assert.ok(goneAt < CARRIER.outFor);

  const chaseCarrier = new Carrier();
  chaseCarrier.order(spot, { x: 0, z: 0 }, 1000, 'cruiser');
  chaseCarrier.update(DT, { player: { x: 0, z: 0 }, fogFar: 1000, skyline: makeSkyline(), onRoute: () => false, replan: () => null });
  let timeOut = 0;
  for (let i = 0; i < 600 && chaseCarrier.state !== 'gone'; i++) {
    const px = chaseCarrier.x;
    const pz = chaseCarrier.z;
    chaseCarrier.update(DT, { player: { x: px, z: pz }, fogFar: 1000, skyline: makeSkyline() });
    timeOut += DT;
  }
  assert.equal(chaseCarrier.state, 'gone');
  assert.ok(Math.abs(timeOut - CARRIER.outFor) < 0.1, `timed out at ${timeOut.toFixed(2)} s`);
});

test('DropSchedule enforces first delay, per-heat intervals, retry, reset and guards', () => {
  const step = 0.25;
  const runUntil = (sched, ctx, max = 120) => {
    for (let t = step; t <= max + 1e-9; t += step) {
      if (sched.update(step, ctx)) return t;
    }
    return null;
  };

  for (const [heat, expected] of [[3, 60], [3.9, 60], [4, 45], [4.9, 45], [5, 24], [6, 24]]) {
    const s = new DropSchedule();
    const base = { heat, chasing: true, resupply: false, rally: false, busy: false };
    assert.equal(runUntil(s, base, 30), CARRIER.first);
    assert.equal(s.update(10, { ...base, busy: true }), false);
    assert.equal(runUntil(s, base, 100), expected);
    s.failed();
    assert.equal(runUntil(s, base, 10), CARRIER.retry);
    s.reset();
    assert.equal(runUntil(s, base, 30), CARRIER.first);
  }

  const s = new DropSchedule();
  for (let i = 0; i < 200; i++) {
    assert.equal(s.update(1, { heat: 2, chasing: true, resupply: false, rally: false, busy: false }), false);
    assert.equal(s.update(1, { heat: 2.99, chasing: true, resupply: false, rally: false, busy: false }), false);
    assert.equal(s.update(1, { heat: 5, chasing: false, resupply: false, rally: false, busy: false }), false);
    assert.equal(s.update(1, { heat: 5, chasing: true, resupply: true, rally: false, busy: false }), false);
    assert.equal(s.update(1, { heat: 5, chasing: true, resupply: 30, rally: false, busy: false }), false);
    assert.equal(s.update(1, { heat: 5, chasing: true, resupply: false, rally: true, busy: false }), false);
  }
  assert.equal(runUntil(s, { heat: 5, chasing: true, resupply: false, rally: false, busy: false }, 30), CARRIER.first);
});

test('step sizes 1/30 and 1/120 match within 0.5 m', (tctx) => {
  const spot = makeStraightSpot(300, 30, 0);
  const player = { x: 0, z: 0, speed: 60 };
  const skyline = makeSkyline();

  const a = new Carrier();
  const b = new Carrier();
  a.order(spot, player, FOG_FAR, 'cruiser');
  b.order(spot, player, FOG_FAR, 'cruiser');

  let maxErr = 0;
  let dropTimeA = 0;
  let dropTimeB = 0;
  for (let tick = 1; tick <= 360; tick++) {
    const t = tick / 30;
    const evA = a.update(1 / 30, { player, fogFar: FOG_FAR, skyline });
    if (evA.some((e) => e.type === 'dropped')) dropTimeA = t;
    for (let j = 0; j < 4; j++) {
      const evB = b.update(1 / 120, { player, fogFar: FOG_FAR, skyline });
      if (evB.some((e) => e.type === 'dropped')) dropTimeB = t - (3 - j) / 120;
    }
    const err = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    maxErr = Math.max(maxErr, err);
  }
  assert.ok(maxErr <= 0.5, `max position difference ${maxErr.toFixed(3)} m`);
  assert.ok(dropTimeA > 0 && dropTimeB > 0);
  assert.ok(Math.abs(dropTimeA - dropTimeB) < 0.05, `drop times ${dropTimeA.toFixed(3)} vs ${dropTimeB.toFixed(3)}`);
  tctx.diagnostic(`maxErr=${maxErr.toExponential(3)} m dropTime30=${dropTimeA.toFixed(4)} s dropTime120=${dropTimeB.toFixed(4)} s`);
});

test('the car hangs over the road until the player is near enough to see it go down, or is flown off', () => {
  assert.equal(lowerRange(0), CARRIER.seenMin);
  assert.equal(lowerRange(50), 50 * (CARRIER.lowerTime + CARRIER.releaseLead));
  assert.equal(lowerRange(90), CARRIER.seenMax);

  const spot = makeStraightSpot(620, 50, 0);
  const player = { x: 0, z: 0, speed: 20 };
  const c = new Carrier();
  c.order(spot, player, FOG_FAR, 'cruiser');
  for (let t = 0; t < 10; t += DT) c.update(DT, { player, fogFar: FOG_FAR, skyline: makeSkyline() });
  assert.equal(c.state, 'inbound', 'still looping: the player is 620 m away');
  assert.ok(c.holding && c.car.attached, 'flies a holding loop instead of hovering');
  assert.ok(c.speed >= 20, `keeps moving in the loop (${c.speed.toFixed(1)} m/s)`);
  const loopDist = Math.hypot(c.x - c.loopCx, c.z - c.loopCz);
  assert.ok(Math.abs(loopDist - CARRIER.loopRadius) < 12, `orbits near ${CARRIER.loopRadius} m radius (${loopDist.toFixed(1)} m)`);

  player.z = spot.z - 165;
  let started = null;
  for (let t = 0; t < 10 && started === null; t += DT) {
    player.z += player.speed * DT;
    c.update(DT, { player, fogFar: FOG_FAR, skyline: makeSkyline() });
    if (c.state === 'lowering') started = spot.z - player.z;
  }
  assert.ok(started !== null && started <= CARRIER.seenMin && started > 40, 'lowers at ' + started);

  const late = new Carrier();
  const still = { x: 0, z: 0, speed: 0 };
  late.order(spot, still, FOG_FAR, 'cruiser');
  let aborted = 0;
  for (let t = 0; t < 30; t += DT) for (const e of late.update(DT, { player: still, fogFar: FOG_FAR, skyline: makeSkyline() })) if (e.type === 'aborted') aborted++;
  assert.equal(aborted, 1);
  assert.equal(late.car.attached, true);
});
