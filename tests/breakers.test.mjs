import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREAKER_KINDS,
  Breakers,
  FALL,
  SPEED_KEEP,
  TRIGGER_SPEED,
  inBreakerZone,
  placeBreakers,
} from '../src/world/breakers.js';
import { Ground } from '../src/world/ground.js';
import { RoadNetwork } from '../src/world/roads.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim } from '../src/traffic/sim.js';
import { UNIT_BY_ID } from '../src/police/units.js';
import { EARN, NitrousEarn } from '../src/vehicles/nitrous-earn.js';
import { BREAKER_RADAR_MAX, BREAKER_RADAR_RANGE, radarBreakers } from '../src/ui/radar.js';
import { legendKinds } from '../src/ui/map-view.js';

const EPS = 1e-6;

function near(actual, expected, tol = EPS, msg = '') {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: expected ${expected}, got ${actual}`);
}

/** @param {Partial<import('../src/world/breakers.js').Breaker>} over */
function makeBreaker(over = {}) {
  return {
    id: 'bk-test',
    kind: /** @type {keyof typeof BREAKER_KINDS} */ ('scaffold'),
    road: 'r1',
    s: 100,
    side: /** @type {1 | -1} */ (1),
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    reach: 12,
    t: null,
    ...over,
  };
}

function makeSim() {
  const roads = new RoadNetwork([
    {
      id: 'r1',
      name: 'Test Road',
      cls: 'arterial',
      surface: 'asphalt',
      hw: 5,
      lanes: 2,
      priority: 2,
      limit: 80,
      smooth: 10,
      points: [[-200, 6], [200, 6]],
    },
  ]);
  const net = new TrafficNet(roads);
  return { net, sim: new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 }) };
}

function makeAgent(sim, kindId, over = {}) {
  const kind = UNIT_BY_ID.get(kindId) ?? {
    id: kindId,
    name: kindId,
    length: 4.5,
    width: 1.8,
    height: 1.4,
    mass: 1400,
    accel: 3,
    top: 180,
    speed: [1, 1],
    weights: {},
    paint: [0xffffff],
  };
  const lane = sim.net.lanes[0];
  const a = {
    id: over.id ?? sim.nextId++,
    kind,
    paint: 0xffffff,
    lane,
    s: over.s ?? 100,
    speed: over.speed ?? 15,
    factor: 1,
    x: over.x ?? 0,
    y: over.y ?? 0,
    z: over.z ?? 6,
    yaw: over.yaw ?? Math.PI / 2,
    vx: over.vx ?? (over.speed ?? 15),
    vz: over.vz ?? 0,
    yawRate: 0,
    ex: 0,
    ez: 0,
    cap: Infinity,
    capUntil: 0,
    plan: null,
    end: null,
    changeDuration: 0,
    changeTimer: 0,
    changeStartX: 0,
    changeStartZ: 0,
    changePrevEx: 0,
    changePrevEz: 0,
    mode: over.mode ?? 'drive',
    age: 0,
    wreckAge: 0,
    laneHold: 0,
    duel: false,
    signal: 0,
    signalTimer: 0,
    signalTarget: null,
    nextChange: 99,
    inertia: 2000,
    brake: 0,
    fade: 1,
    pursuit: over.pursuit ?? false,
    hp: over.hp ?? kind.hp,
    hop: null,
    hostile: 0,
  };
  sim.agents.push(a);
  return a;
}

const CAR_SPEC = { width: 1.8, length: 4.5, cgToFront: 1.3, wheelbase: 2.6, mass: 1400, yawInertia: 2400 };

test('placeBreakers returns empty list on Kurogane (no APRONS)', () => {
  const g = new Ground();
  assert.deepEqual(placeBreakers(g), []);
});

test('BREAKER_KINDS and FALL constants match the brief exactly', () => {
  assert.deepEqual(BREAKER_KINDS, {
    scaffold: { w: 9, h: 10, d: 2.4 },
    sign: { w: 7, h: 12, d: 1.8 },
    tank: { w: 5, h: 11, d: 5 },
    logs: { w: 9, h: 4.5, d: 3.6 },
  });
  assert.deepEqual(FALL, { lag: 0.3, land: 1.15, hot: 3.2, gone: 25, back: 240 });
});

test('below 12 m/s the standing breaker is a solid box and pushes the car out', () => {
  const b = makeBreaker({ kind: 'scaffold', x: 0, z: 0, yaw: 0 });
  const breakers = new Breakers([b]);
  const player = { x: 0, y: 0, z: 2.2, yaw: Math.PI, vx: 0, vz: -(TRIGGER_SPEED - 0.5), speed: TRIGGER_SPEED - 0.5, yawRate: 0 };
  const events = breakers.step(0.016, { player, spec: CAR_SPEC, pursuit: true });
  assert.equal(b.t, null);
  assert.equal(events.length, 0);
  assert.ok(player.z > 2.2, 'car must be pushed back away from the standing box');
  assert.ok(player.vz > 0, 'inward speed must bounce back outward');
});

test('at 12 m/s or more the player triggers the breaker, keeps 88% speed, and gets generosity on the road side', () => {
  const b = makeBreaker({ kind: 'sign', x: 0, z: 0, yaw: 0 });
  const breakers = new Breakers([b]);
  const zEdge = BREAKER_KINDS.sign.d / 2 + 0.5 + CAR_SPEC.length / 2 - 0.1;
  const player = { x: 0, y: 0, z: zEdge, yaw: Math.PI, vx: 0, vz: -15, speed: 15, yawRate: 0 };
  const events = breakers.step(0.05, { player, spec: CAR_SPEC, pursuit: true });
  assert.ok(b.t !== null && Math.abs(b.t - 0.05) < 1e-6);
  near(Math.hypot(player.vx, player.vz), 15 * SPEED_KEEP, 1e-6, 'kept 88% speed');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'trigger');
  assert.equal(events[0].inPursuit, true);
});

test('police and racer touching a standing breaker do nothing, and the player is never hit by the fall', () => {
  const { sim } = makeSim();
  const b = makeBreaker({ kind: 'scaffold', x: 0, z: 0, yaw: 0 });
  const breakers = new Breakers([b]);
  const cop = makeAgent(sim, 'police', { x: 0, z: 0, speed: 30, vx: 30, pursuit: 'chase' });
  const racer = makeAgent(sim, 'rv-wide', { x: 0, z: 0, speed: 40, vx: 40 });
  breakers.step(0.1, { sim, pursuit: false });
  assert.equal(b.t, null);
  assert.equal(cop.destroyed, undefined);
  assert.equal(racer.mode, 'drive');

  const player = { x: 0, y: 0, z: 5, yaw: Math.PI, vx: 0, vz: -20, speed: 20, yawRate: 0 };
  breakers.trigger(b);
  breakers.step(FALL.land, { player, spec: CAR_SPEC, sim, pursuit: true });
  assert.equal(player.speed, 20);
  assert.equal(player.vz, -20);
});

test('fall hits only inside zone from land through hot, once per agent, and respects unit kinds and credit', () => {
  const { sim } = makeSim();
  const b = makeBreaker({ kind: 'tank', x: 0, z: 0, yaw: 0, reach: 11 });
  const breakers = new Breakers([b]);
  const halfW = BREAKER_KINDS.tank.w / 2 + 1;
  const maxZ = BREAKER_KINDS.tank.d / 2 + 11;

  const cruiser = makeAgent(sim, 'police', { x: -halfW + 0.1, z: maxZ - 0.1, pursuit: 'chase' });
  const unmarked = makeAgent(sim, 'police-fast', { x: 0, z: 4, pursuit: 'chase' });
  const interceptor = makeAgent(sim, 'police-int', { x: 1, z: 6, pursuit: 'chase' });
  const rhino = makeAgent(sim, 'police-heavy', { x: -1, z: 8, pursuit: 'chase' });
  const outside = makeAgent(sim, 'police', { x: halfW + 0.5, z: 5, pursuit: 'chase' });
  const lateCop = makeAgent(sim, 'police', { x: 20, z: 5, pursuit: 'chase' });
  const tooLate = makeAgent(sim, 'police', { x: 25, z: 5, pursuit: 'chase' });

  breakers.trigger(b);
  const preLand = breakers.step(FALL.land - 0.05, { sim, pursuit: true });
  assert.equal(preLand.length, 0);
  assert.equal(cruiser.destroyed, undefined);

  const landEvs = breakers.step(0.05, { sim, pursuit: true });
  const land = landEvs.find((e) => e.type === 'land');
  assert.ok(land && land.type === 'land');
  assert.equal(land.takenOut, 2);
  assert.equal(land.hit, 4);

  assert.equal(cruiser.destroyed, true);
  assert.equal(unmarked.destroyed, true);
  near(interceptor.hp, UNIT_BY_ID.get('police-int').hp * 0.3, 1e-6, 'interceptor loses 70% hp');
  assert.equal(interceptor.mode, 'knocked');
  assert.ok(interceptor.hop !== null && interceptor.hop.vy > 0, 'interceptor tumbles');
  near(rhino.hp, UNIT_BY_ID.get('police-heavy').hp * 0.3, 1e-6, 'rhino loses 70% hp');
  assert.equal(rhino.mode, 'knocked');
  assert.ok(rhino.hop !== null && rhino.hop.vy > 0, 'rhino tumbles');
  assert.equal(outside.destroyed, undefined);
  assert.deepEqual(sim.destroyed.sort(), ['police', 'police-fast']);
  assert.equal(cruiser.playerHitAt, sim.time);
  assert.equal(interceptor.playerHitAt, sim.time);
  assert.equal(rhino.playerHitAt, sim.time);

  lateCop.x = 0;
  const hotEvs = breakers.step(0.5, { sim, pursuit: true });
  assert.equal(hotEvs.filter((e) => e.type === 'hit').length, 1);
  assert.equal(lateCop.destroyed, true);
  near(interceptor.hp, UNIT_BY_ID.get('police-int').hp * 0.3, 1e-6, 'interceptor is not hit a second time');

  breakers.step(FALL.hot - b.t + 0.1, { sim, pursuit: true });
  tooLate.x = 0;
  const coolEvs = breakers.step(0.2, { sim, pursuit: true });
  assert.equal(coolEvs.length, 0);
  assert.equal(tooLate.destroyed, undefined);
});

test('civilians inside the zone at trigger brake and take no damage when stopped; moving ones and racers get a 9 m/s knock', () => {
  const { sim } = makeSim();
  const b = makeBreaker({ kind: 'logs', x: 0, z: 0, yaw: 0, reach: 10 });
  const breakers = new Breakers([b]);
  const stoppedCiv = makeAgent(sim, 'sedan', { x: 0, z: 4, speed: 10, vx: 10 });
  const racer = makeAgent(sim, 'rv-wide', { x: 1, z: 6, speed: 20, vx: 20 });
  const movingCiv = makeAgent(sim, 'sedan', { x: 20, z: 5, speed: 15, vx: 15 });

  const player = { x: 0, y: 0, z: 1.5, yaw: Math.PI, vx: 0, vz: -16, speed: 16, yawRate: 0 };
  breakers.step(0.05, { player, spec: CAR_SPEC, sim, pursuit: false });
  assert.equal(stoppedCiv.brake, 1);
  assert.equal(stoppedCiv.cap, 0);
  stoppedCiv.speed = 0;
  stoppedCiv.vx = 0;

  breakers.step(FALL.land, { player, spec: CAR_SPEC, sim, pursuit: false });
  assert.equal(stoppedCiv.mode, 'drive', 'stopped civilian takes no damage');
  assert.equal(racer.mode, 'knocked', 'racer knocked by 9 m/s hit');
  assert.ok(racer.hop !== null && racer.hop.vy > 0, 'racer hops from 9 m/s hit');
  assert.ok(racer.hostile > 0, 'racer turns hostile');

  movingCiv.x = 0;
  breakers.step(0.3, { player, spec: CAR_SPEC, sim, pursuit: false });
  assert.equal(movingCiv.mode, 'knocked', 'moving civilian entering hot zone is knocked');
  assert.ok(movingCiv.hop !== null && movingCiv.hop.vy > 0);
});

test('outside a pursuit a patrol within 60 m with clear line flags seenByPatrol', () => {
  const { sim } = makeSim();
  const b = makeBreaker({ kind: 'scaffold', x: 0, z: 0, yaw: 0 });
  const breakers = new Breakers([b]);
  const far = makeAgent(sim, 'police', { x: 65, z: 5 });
  const player = { x: 0, y: 0, z: 1.5, yaw: Math.PI, vx: 0, vz: -16, speed: 16, yawRate: 0 };

  const evFar = breakers.step(0.05, { player, spec: CAR_SPEC, sim, pursuit: false });
  assert.equal(evFar[0].type, 'trigger');
  assert.equal(evFar[0].seenByPatrol, false);

  b.t = null;
  far.x = 50;
  const blocked = breakers.step(0.05, { player, spec: CAR_SPEC, sim, pursuit: false, clear: () => false });
  assert.equal(blocked[0].seenByPatrol, false);

  b.t = null;
  const seen = breakers.step(0.05, { player, spec: CAR_SPEC, sim, pursuit: false, clear: () => true });
  assert.equal(seen[0].seenByPatrol, true);
});

test('police approaching a fallen breaker slow to 8 m/s or less until gone', () => {
  const { net, sim } = makeSim();
  const lane = net.lanes.find((l) => l.dir === 1);
  const cop = sim.spawnUnitOn('police', { lane, s: 120, speed: 28 });
  const b = makeBreaker({ kind: 'scaffold', x: 0, y: cop.y, z: 0, yaw: 0, reach: 10 });
  const breakers = new Breakers([b]);
  sim.breakers = breakers;
  b.t = FALL.hot + 1;

  cop.pursuit = 'chase';
  cop.x = -70;
  cop.z = 3.5;
  cop.yaw = Math.PI / 2;
  cop.vx = 28;
  cop.vz = 0;

  let seenInside = 0;
  let passedAfter = false;
  const player = { x: 180, z: 6, speed: 25, vx: 25, vz: 0, yaw: Math.PI / 2 };
  for (let i = 0; i < 450; i++) {
    sim.update(1 / 30, player);
    if (inBreakerZone(b, cop.x, cop.z, cop.y)) {
      seenInside++;
      assert.ok(cop.speed <= 8.0, `cop entered zone too fast: ${cop.speed.toFixed(2)} m/s`);
    }
    if (cop.x > 10) passedAfter = true;
  }
  assert.ok(seenInside > 0, 'cop must pass through the blocked zone');
  assert.ok(passedAfter, 'cop must continue past the fallen breaker instead of stalling');

  b.t = FALL.gone;
  assert.equal(sim.breakerSpeedCap(cop, 120), Infinity);
});

test('fallen breaker stands back up only after back seconds and player over 300 m away', () => {
  const b = makeBreaker({ x: 0, z: 0, yaw: 0 });
  const breakers = new Breakers([b]);
  const player = { x: 250, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0 };
  breakers.trigger(b);
  breakers.step(FALL.back, { player });
  assert.ok(b.t !== null && b.t >= FALL.back, 'stays down while player is within 300 m');

  player.x = 301;
  const evs = breakers.step(0.1, { player });
  assert.equal(b.t, null);
  assert.equal(evs.length, 1);
  assert.equal(evs[0].type, 'reset');
});

test('radarBreakers returns at most 3 nearest standing breakers within 900 m only in a pursuit', () => {
  assert.equal(BREAKER_RADAR_RANGE, 900);
  assert.equal(BREAKER_RADAR_MAX, 3);
  const list = [
    makeBreaker({ id: 'fallen', x: 50, z: 0, t: 1 }),
    makeBreaker({ id: 'd950', x: 950, z: 0, t: null }),
    makeBreaker({ id: 'd600', x: 600, z: 0, t: null }),
    makeBreaker({ id: 'd200', x: 200, z: 0, t: null }),
    makeBreaker({ id: 'd400', x: 400, z: 0, t: null }),
    makeBreaker({ id: 'd100', x: 100, z: 0, t: null }),
  ];
  assert.deepEqual(radarBreakers(list, 0, 0, false), []);
  assert.deepEqual(radarBreakers(list, 0, 0, true).map((b) => b.id), ['d100', 'd200', 'd400']);
  assert.equal(legendKinds([{ kind: 'station' }]).some((i) => i.label === 'PURSUIT BREAKER'), false);
  assert.equal(legendKinds([{ kind: 'breaker' }]).some((i) => i.label === 'PURSUIT BREAKER'), true);
});

test('NitrousEarn air time pays on upright landing from 0.6 s at 0.06 per 0.5 s capped at 0.2', () => {
  near(EARN.airMinTime, 0.6, 1e-12, 'airMinTime');
  near(EARN.airPerHalfSec, 0.06, 1e-12, 'airPerHalfSec');
  near(EARN.airCap, 0.2, 1e-12, 'airCap');

  const base = { fill: 0, burning: false, speed: 0, oncoming: false, nearMisses: 0, draft: null, hits: [], takedowns: 0 };
  const earn = new NitrousEarn();

  earn.step(0.55, { ...base, air: true });
  assert.deepEqual(earn.step(0.05, { ...base, air: false, upright: true }), { amount: 0, charge: 0, reasons: [] });

  earn.step(0.6, { ...base, air: true });
  const minPay = earn.step(0.05, { ...base, air: false, upright: true });
  near(minPay.amount, 0.072, 1e-12, '0.6 s amount');
  near(minPay.charge, 0.072, 1e-12, '0.6 s charge');
  assert.deepEqual(minPay.reasons.map((r) => r.kind), ['air']);

  earn.step(1.0, { ...base, air: true });
  const oneSec = earn.step(0.05, { ...base, air: false, upright: true });
  near(oneSec.amount, 0.12, 1e-12, '1.0 s amount');
  near(oneSec.charge, 0.12, 1e-12, '1.0 s charge');

  earn.step(2.5, { ...base, air: true });
  const capped = earn.step(0.05, { ...base, fill: 0.9, air: false, upright: true });
  near(capped.amount, 0.1, 1e-12, 'bottle capped to room');
  near(capped.charge, 0.2, 1e-12, 'weapon charge keeps capped air amount');

  earn.step(1.0, { ...base, air: true });
  assert.deepEqual(earn.step(0.05, { ...base, air: false, upright: false }), { amount: 0, charge: 0, reasons: [] });

  earn.step(1.0, { ...base, air: true });
  assert.deepEqual(earn.step(0.05, { ...base, air: false, upright: true, burning: true }), { amount: 0, charge: 0, reasons: [] });
  assert.deepEqual(earn.step(0.05, { ...base, air: false, upright: true }), { amount: 0, charge: 0, reasons: [] });

  earn.step(1.0, { ...base, air: true });
  earn.reset();
  assert.deepEqual(earn.step(0.05, { ...base, air: false, upright: true }), { amount: 0, charge: 0, reasons: [] });
});
