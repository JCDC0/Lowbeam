import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/core/rng.js';
import { VOICES, VOICE_OF } from '../src/audio/traffic-voices.js';
import { KINDS, KIND_BY_ID } from '../src/traffic/kinds.js';
import { buildKindGeometry, kindModel } from '../src/traffic/bodies.js';
import { JEEPNEY_NAMES } from '../src/vehicles/bodies/tala.js';
import { collideCars } from '../src/vehicles/contact.js';
import { RoadNetwork } from '../src/world/roads.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim } from '../src/traffic/sim.js';
import {
  BANDERITAS_COLORS,
  CHURCH_CROSS_RANGE,
  banderitas,
  boatyard,
  church,
  court,
  laundry,
  market,
} from '../src/world/street-life.js';

/**
 * @param {import('../src/world/layout.js').RoadDef[]} defs
 */
function makeTrafficNet(defs) {
  const net = new RoadNetwork(defs);
  for (const r of net.roads) r.h.fill(0);
  return new TrafficNet(net);
}

/** @param {string} id @param {number[][]} points @param {Partial<import('../src/world/layout.js').RoadDef>} [extra] */
function streetDef(id, points, extra = {}) {
  return {
    id,
    name: id,
    surface: 'asphalt',
    hw: 6,
    priority: 1,
    smooth: 0,
    cls: 'street',
    limit: 60,
    points,
    ...extra,
  };
}

/** @param {import('../src/world/build-lots.js').ModelData} model @param {string} name */
function hasMaterial(model, name) {
  return model.materials.some((m) => m.name === name);
}

test('jeepney and tricycle meet triangle budgets, anatomy, hubs, colors, voices and specs', (t) => {
  const jeep = KIND_BY_ID.get('jeepney');
  const tri = KIND_BY_ID.get('tricycle');
  assert.ok(jeep && tri);
  assert.equal(jeep.mass, 2600);
  assert.equal(jeep.top, 80);
  assert.equal(jeep.paint.length, 8);
  assert.equal(tri.mass, 260);
  assert.equal(tri.top, 45);

  for (const name of ['TALA', 'PALENGKE', 'SIMBAHAN']) {
    assert.ok(JEEPNEY_NAMES.includes(name));
  }
  assert.ok(VOICES[VOICE_OF.jeepney]);
  assert.ok(VOICES[VOICE_OF.tricycle]);

  const jModel = kindModel(jeep);
  const tModel = kindModel(tri);
  assert.ok(jModel && tModel);
  for (const part of ['paint', 'lamp', 'tail', 'tire', 'rim', 'chrome', 'glass', 'board']) {
    assert.ok(hasMaterial(jModel, part), `jeepney missing material ${part}`);
  }
  for (const part of ['paint', 'lamp', 'tail', 'tire', 'rim', 'helmet', 'visor']) {
    assert.ok(hasMaterial(tModel, part), `tricycle missing material ${part}`);
  }

  const jGeo = buildKindGeometry(jeep);
  const tGeo = buildKindGeometry(tri);
  const jTris = jGeo.attributes.position.count / 3;
  const tTris = tGeo.attributes.position.count / 3;
  t.diagnostic(`jeepney=${jTris} tris (cap 1400), tricycle=${tTris} tris (cap 900)`);
  assert.ok(jTris > 200 && jTris <= 1400, `jeepney tris=${jTris}`);
  assert.ok(tTris > 150 && tTris <= 900, `tricycle tris=${tTris}`);

  for (const [kind, geo] of /** @type {[import('../src/traffic/kinds.js').Kind, import('three').BufferGeometry][]} */ ([[jeep, jGeo], [tri, tGeo]])) {
    const pos = geo.attributes.position;
    const lamp = geo.attributes.lamp;
    const hub = geo.attributes.aHub;
    let minY = Infinity;
    let hasHead = false;
    let hasTail = false;
    let steers = 0;
    let rolls = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
      if (y < minY) minY = y;
      const lr = lamp.getX(i);
      const lg = lamp.getY(i);
      const lb = lamp.getZ(i);
      if (lr + lg + lb > 0.3) {
        if (lr - lg - lb > 0.2 && z <= -kind.length * 0.25) hasTail = true;
        if (lr - lg - lb <= 0.2 && z >= kind.length * 0.25) hasHead = true;
      }
      const hw = hub.getW(i);
      if (hw === 1) {
        steers++;
        assert.ok(hub.getZ(i) > 0, `${kind.id} steering wheel must be ahead of z=0`);
      } else if (hw === 2) {
        rolls++;
      }
    }
    assert.ok(Math.abs(minY) < 0.05, `${kind.id} minY=${minY}`);
    assert.ok(hasHead && hasTail, `${kind.id} lamps missing head=${hasHead} tail=${hasTail}`);
    assert.ok(steers > 0 && rolls > 0, `${kind.id} hubs missing steers=${steers} rolls=${rolls}`);
  }
});

test('jeepney reaches 60 km/h in ~9 s and stops at the curb with hazards when clear behind', () => {
  const tnet = makeTrafficNet([
    streetDef('tala-main', [[0, 0], [400, 0], [800, 0], [1200, 0], [1400, 300], [1200, 600], [0, 600], [-200, 300]], {
      closed: true,
      limit: 120,
      traffic: ['jeepney'],
    }),
  ]);
  const sim = new TrafficSim(tnet, { seed: 42, target: 0, rivals: 0, patrols: 0 });
  const lane = tnet.lane('tala-main', 1, 0);
  assert.ok(lane);
  const jeep = /** @type {import('../src/traffic/kinds.js').Kind} */ (KIND_BY_ID.get('jeepney'));
  const sedan = /** @type {import('../src/traffic/kinds.js').Kind} */ (KIND_BY_ID.get('sedan'));
  const sampleAt = (/** @type {number} */ s) => {
    const q = tnet.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    return { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz) };
  };

  const p0 = sampleAt(100);
  const accelAgent = /** @type {import('../src/traffic/sim.js').Agent} */ ({
    id: 1, kind: jeep, paint: jeep.paint[0], lane, s: 100, speed: 0, factor: 1,
    x: p0.x, y: p0.y, z: p0.z, yaw: p0.yaw, vx: 0, vz: 0, yawRate: 0,
    ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
    changeDuration: 0, changeTimer: 0, mode: 'drive', age: 0, wreckAge: 0, laneHold: 0,
    duel: false, signal: 0, signalTimer: 0, signalTarget: null, nextChange: 999,
    inertia: 10000, brake: 0, fade: 1, stopCooldown: 999,
  });
  sim.agents.push(accelAgent);
  const dt = 0.05;
  let elapsed = 0;
  let hit60 = -1;
  while (elapsed < 20) {
    sim.update(dt, { x: 250, z: 250, speed: 0 });
    elapsed += dt;
    if (hit60 < 0 && accelAgent.speed >= 60 / 3.6) hit60 = elapsed;
  }
  assert.ok(hit60 >= 7.5 && hit60 <= 10.5, `jeepney 0-60 km/h took ${hit60.toFixed(2)} s (final=${(accelAgent.speed * 3.6).toFixed(1)} km/h)`);
  assert.ok(accelAgent.speed <= 80 / 3.6 + 0.05, `jeepney exceeded 80 km/h: ${accelAgent.speed * 3.6}`);

  const p1 = sampleAt(200);
  const clearAgent = /** @type {import('../src/traffic/sim.js').Agent} */ ({
    ...accelAgent, id: 2, s: 200, speed: 10, x: p1.x, y: p1.y, z: p1.z, yaw: p1.yaw,
    stopTimer: 0, stopCooldown: 0.05, signal: 0, signalTarget: null,
  });
  sim.agents = [clearAgent];
  let stoppedFor = 0;
  let sawHazard = false;
  let resumed = false;
  for (let i = 0; i < 320; i++) {
    sim.update(dt, { x: 250, z: 250, speed: 0 });
    if (clearAgent.signal === 2) {
      sawHazard = true;
      if (clearAgent.speed < 1.0) stoppedFor += dt;
    } else if (sawHazard && clearAgent.speed > 1.0) {
      resumed = true;
      break;
    }
  }
  assert.ok(sawHazard, 'jeepney should turn on hazards at curb');
  assert.ok(stoppedFor >= 2.8 && stoppedFor <= 6.5, `jeepney curb stop lasted ${stoppedFor.toFixed(2)} s`);
  assert.ok(resumed, 'jeepney should resume after stop');

  const p2 = sampleAt(218);
  const p3 = sampleAt(210);
  const blocked = /** @type {import('../src/traffic/sim.js').Agent} */ ({
    ...accelAgent, id: 3, s: 218, speed: 6, x: p2.x, y: p2.y, z: p2.z, yaw: p2.yaw,
    stopTimer: 0, stopCooldown: 0.05, signal: 0, signalTarget: null,
  });
  const behind = /** @type {import('../src/traffic/sim.js').Agent} */ ({
    ...accelAgent, id: 4, kind: sedan,
    s: 210, speed: 6, x: p3.x, y: p3.y, z: p3.z, yaw: p3.yaw, stopCooldown: 999,
  });
  sim.agents = [blocked, behind];
  for (let i = 0; i < 40; i++) sim.update(dt, { x: 250, z: 250, speed: 0 });
  assert.equal(blocked.signal, 0, 'jeepney must not stop when a car is within 12 m behind');
});

test('spawn rule isolates jeepney and tricycle, bans trucks over 8 m, and keeps tricycles on traffic roads', () => {
  const tnet = makeTrafficNet([
    streetDef('plain', [[0, 0], [360, 0]]),
    streetDef('tala-mix', [[0, 120], [360, 120]], { traffic: ['jeepney', 'tricycle', 'semi', 'tanker', 'bus', { id: 'sedan', weight: 2 }] }),
    streetDef('tala-heavy-only', [[0, 240], [360, 240]], { traffic: ['semi', 'bus'] }),
    streetDef('tala-a', [[0, 400], [200, 400]], { traffic: ['jeepney', 'tricycle'] }),
    streetDef('plain-b', [[200, 400], [400, 400]]),
    streetDef('tala-c', [[200, 400], [200, 600]], { traffic: ['tricycle'] }),
  ]);
  const sim = new TrafficSim(tnet, { seed: 99, target: 40, rivals: 0, patrols: 0 });

  for (let i = 0; i < 200; i++) {
    const k = sim.pickKind('street');
    assert.ok(k.id !== 'jeepney' && k.id !== 'tricycle');
  }

  let sawJeep = 0;
  let sawTri = 0;
  let sawSedan = 0;
  for (let i = 0; i < 240; i++) {
    const k = sim.pickKindForRoad('street', ['jeepney', 'tricycle', 'semi', 'tanker', 'bus', { id: 'sedan', weight: 2 }]);
    assert.ok(k.length <= 8, `heavy truck spawned on traffic road: ${k.id}`);
    assert.ok(k.id === 'jeepney' || k.id === 'tricycle' || k.id === 'sedan');
    if (k.id === 'jeepney') sawJeep++;
    if (k.id === 'tricycle') sawTri++;
    if (k.id === 'sedan') sawSedan++;
  }
  assert.ok(sawJeep > 0 && sawTri > 0 && sawSedan > 0);

  for (let i = 0; i < 120; i++) {
    const k = sim.pickKindForRoad('street', ['semi', 'bus']);
    assert.ok(k.length <= 8 && k.id !== 'jeepney' && k.id !== 'tricycle');
  }

  const plainOnly = makeTrafficNet([
    streetDef('plain', [[0, 0], [400, 0], [400, 400], [0, 400]], { closed: true }),
  ]);
  const plainSim = new TrafficSim(plainOnly, { seed: 55, target: 12, rivals: 0, patrols: 0 });
  plainSim.populate({ x: 200, z: 200 });
  assert.ok(plainSim.agents.length > 0);
  for (const a of plainSim.agents) {
    assert.ok(a.kind.id !== 'jeepney' && a.kind.id !== 'tricycle');
  }

  const talaA = tnet.lane('tala-a', 1, 0);
  assert.ok(talaA);
  const tri = /** @type {import('../src/traffic/kinds.js').Kind} */ (KIND_BY_ID.get('tricycle'));
  const triAgent = /** @type {import('../src/traffic/sim.js').Agent} */ ({
    id: 10, kind: tri, paint: tri.paint[0], lane: talaA, s: 10, speed: 6, factor: 1,
    x: 10, y: 0, z: 400, yaw: Math.PI / 2, vx: 6, vz: 0, yawRate: 0,
    ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null,
    changeDuration: 0, changeTimer: 0, mode: 'drive', age: 0, wreckAge: 0, laneHold: 0,
    duel: false, signal: 0, signalTimer: 0, signalTarget: null, nextChange: 999,
    inertia: 300, brake: 0, fade: 1,
  });
  for (let i = 0; i < 50; i++) {
    sim.choose(triAgent);
    assert.ok(triAgent.end);
    assert.equal(triAgent.end.lane.road.id, 'tala-c');
    if (triAgent.plan) assert.equal(triAgent.plan.lane.road.id, 'tala-c');
  }
});

test('with no road naming a kind, pickKind and seeded TrafficSim match baseline RNG sequence', () => {
  const baselineKinds = KINDS.filter((k) => !k.onlyNamed);
  const tnet = makeTrafficNet([
    streetDef('s1', [[0, 0], [400, 0]]),
    streetDef('s2', [[0, 80], [400, 80]], { cls: 'arterial', limit: 70 }),
  ]);
  const sim = new TrafficSim(tnet, { seed: 12345, target: 10, rivals: 0, patrols: 0 });
  const baseRng = makeRng(12345);
  for (const cls of ['expressway', 'arterial', 'street', 'ramp', 'mountain']) {
    for (let i = 0; i < 25; i++) {
      const w = baselineKinds.map((k) => k.weights[cls] ?? 1);
      let r = baseRng.next() * w.reduce((a, b) => a + b, 0);
      let expected = baselineKinds[0];
      for (let j = 0; j < baselineKinds.length; j++) {
        r -= w[j];
        if (r <= 0) {
          expected = baselineKinds[j];
          break;
        }
      }
      assert.equal(sim.pickKind(cls).id, expected.id);
    }
  }

  const run = () => {
    const net = makeTrafficNet([
      streetDef('r1', [[0, 0], [500, 0]]),
      streetDef('r2', [[250, -200], [250, 200]]),
    ]);
    const s = new TrafficSim(net, { seed: 2026, target: 8, rivals: 0, patrols: 0 });
    const player = { x: 250, z: 0, speed: 0 };
    s.populate(player);
    for (let step = 0; step < 60; step++) s.update(1 / 30, player);
    return s.agents.map((a) => `${a.id}:${a.kind.id}:${a.paint}:${a.x.toFixed(3)}:${a.z.toFixed(3)}`);
  };
  const first = run();
  const second = run();
  assert.ok(first.length > 0);
  assert.equal(first.length, second.length);
  for (let i = 0; i < first.length; i++) assert.equal(first[i], second[i]);
});

test('tricycle is thrown much farther than a sedan under the same collision', () => {
  const tri = /** @type {import('../src/traffic/kinds.js').Kind} */ (KIND_BY_ID.get('tricycle'));
  const sedan = /** @type {import('../src/traffic/kinds.js').Kind} */ (KIND_BY_ID.get('sedan'));

  /** @param {import('../src/traffic/kinds.js').Kind} kind */
  function hitAndSlide(kind) {
    const player = { x: 0, z: -2.0, yaw: 0, vx: 0, vz: 22, yawRate: 0, mass: 1400, inertia: 1400 * 3, width: 1.8, length: 4.5, offset: 0 };
    const target = { x: 0, z: 1.0, yaw: 0, vx: 0, vz: 0, yawRate: 0, mass: kind.mass, inertia: (kind.mass * (kind.length ** 2 + kind.width ** 2)) / 12, width: kind.width, length: kind.length, offset: 0 };
    collideCars(player, target);
    const launchSpeed = Math.hypot(target.vx, target.vz);
    const drag = 6.5;
    const dist = (launchSpeed * launchSpeed) / (2 * drag);
    return { launchSpeed, dist };
  }

  const rTri = hitAndSlide(tri);
  const rSedan = hitAndSlide(sedan);
  assert.ok(rTri.launchSpeed > rSedan.launchSpeed * 1.6, `tri=${rTri.launchSpeed.toFixed(2)} sedan=${rSedan.launchSpeed.toFixed(2)}`);
  assert.ok(rTri.dist > rSedan.dist * 2.5, `triDist=${rTri.dist.toFixed(2)} sedanDist=${rSedan.dist.toFixed(2)}`);
});

test('banderitas and laundry keep colliders off the street and use 5 flag colors', () => {
  const b = banderitas({ x: 0, y: 0, z: 0, yaw: 0, seed: 1, hw: 6 });
  assert.ok(b.circles.length >= 2);
  for (const c of b.circles) assert.ok(Math.abs(c.x) - c.r > 6, `pole inside street: x=${c.x} r=${c.r}`);
  for (const bx of b.boxes) assert.ok(Math.abs(bx.x) - bx.hx > 6);
  const flagColors = new Set();
  for (const s of b.shapes) {
    if (s.type === 'flag' || s.type === 'line') {
      assert.ok((s.a?.[1] ?? 9) > 4.5 && (s.b?.[1] ?? 9) > 4.5 && (s.c ? s.c[1] > 4.5 : true));
    }
    if (s.type === 'flag') flagColors.add(s.color);
  }
  assert.equal(flagColors.size, BANDERITAS_COLORS.length);

  const yaw = Math.PI / 3;
  const br = banderitas({ x: 20, y: 2, z: -15, yaw, seed: 3, hw: 6 });
  for (const c of br.circles) {
    const dx = c.x - 20;
    const dz = c.z + 15;
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    assert.ok(Math.abs(lx) - c.r > 6, `rotated pole inside street: lx=${lx}`);
  }

  const l = laundry({ x: 0, y: 0, z: 0, yaw: 0, seed: 2, hw: 3.4 });
  assert.ok(l.circles.length >= 2);
  for (const c of l.circles) assert.ok(Math.abs(c.x) - c.r > 3.4);
});

test('street-life structures expose expected lights, 600 m blue cross, 6 market tables and welder flicker', () => {
  const c = court({ x: 0, y: 0, z: 0, yaw: 0, seed: 4 });
  assert.equal(c.lights.length, 1);
  assert.ok(c.lights[0].range > 0);
  assert.ok(c.glows.length >= 1);

  const ch = church({ x: 0, y: 0, z: 0, yaw: 0, seed: 5 });
  assert.ok((ch.crossFar ?? 0) >= CHURCH_CROSS_RANGE && CHURCH_CROSS_RANGE >= 600);
  assert.ok(ch.lights.some((l) => l.c[2] > l.c[0] && l.c[2] > l.c[1]));
  assert.ok(ch.glows.some((g) => g.far >= 600 && g.color[2] > g.color[0]));
  assert.ok(ch.shapes.some((s) => s.part === 'cross'));

  const m = market({ x: 0, y: 0, z: 0, yaw: 0, seed: 6 });
  assert.equal(m.boxes.length, 10);
  assert.ok(m.lights.length >= 4);
  assert.ok(m.glows.length >= 6);
  assert.ok(m.shapes.some((s) => s.type === 'sign' && s.text === 'ISDA'));

  const by = boatyard({ x: 0, y: 0, z: 0, yaw: 0, seed: 7 });
  assert.ok(by.welders.length >= 1);
  assert.equal(by.lights[by.welders[0].lightIndex].flicker, true);
  assert.ok(by.glows.some((g) => g.welder === true));
});
