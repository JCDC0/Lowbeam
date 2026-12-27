import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drive, driver, ground, run, toasts } from './drive-rig.mjs';

const { CARS } = await import('../src/vehicles/specs.js');
const { SURFACES } = await import('../src/vehicles/surfaces.js');
const { createVehicleState, placeVehicle, stepVehicle, DT } = await import('../src/vehicles/physics.js');
const { KINDS } = await import('../src/traffic/kinds.js');
const { UNIT_BY_ID, mayTake } = await import('../src/police/units.js');
const { AREA_JP, RIVERS } = await import('../src/world/layout.js');
const { findJunctions } = await import('../src/world/junctions.js');
const { buildRaceRoute } = await import('../src/race/street-race.js');

const RIVER_TRACKS = [
  'sugi-sawa',
  'sugi-upper',
  'sugi-lower',
  'sugi-bank-1',
  'sugi-bank-2',
  'inaho-dote-1',
  'inaho-ford-1',
  'inaho-dote-2',
  'inaho-ford-2',
  'inaho-dote-3',
  'inaho-dote-bridge',
  'inaho-dote-4',
  'oku-ford-e',
  'oku-ford',
  'oku-ford-n',
];

const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function distToChain(pts, x, z) {
  let d = Infinity;
  let v = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah = 0] = pts[i];
    const [bx, bz, bh = 0] = pts[i + 1];
    const sx = bx - ax;
    const sz = bz - az;
    const l2 = sx * sx + sz * sz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / l2));
    const e = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (e < d) {
      d = e;
      v = ah + (bh - ah) * t;
    }
  }
  return { d, v };
}

test('every river track begins and ends on a road with grade at most 14 %', () => {
  const roads = ground.roads.roads;
  for (const id of RIVER_TRACKS) {
    const road = ground.roads.byId.get(id);
    assert.ok(road, `missing road ${id}`);
    assert.equal(road.def.ford, true, `${id} missing ford flag`);
    for (const s of [0, road.path.length]) {
      const q = road.path.sample(s);
      const y = road.heightAt(s);
      let joined = false;
      for (const o of roads) {
        if (o === road) continue;
        const h = o.path.nearest(q.x, q.z);
        const dist = Math.hypot(h.x - q.x, h.z - q.z);
        if (dist <= o.hwAt(h.s) + 3.5 && Math.abs(o.heightAt(h.s) - y) <= 1.5) {
          joined = true;
          break;
        }
      }
      assert.ok(joined, `${id} end s=${s.toFixed(1)} (${q.x.toFixed(1)}, ${q.z.toFixed(1)}, y=${y.toFixed(2)}) does not meet a road`);
    }
    let maxGrade = 0;
    let worstS = 0;
    for (let s = 0; s + 2 <= road.path.length; s += 2) {
      const g = Math.abs(road.grade(s, s + 2));
      if (g > maxGrade) {
        maxGrade = g;
        worstS = s;
      }
    }
    assert.ok(maxGrade <= 0.1401, `${id} max grade ${(maxGrade * 100).toFixed(2)} % at s=${worstS}`);
  }
  assert.equal(AREA_JP['SUGI GORGE'], '杉沢');
  assert.equal(AREA_JP['INAHO LEVEE'], '稲穂土手');
  assert.equal(AREA_JP['OKU FORD'], '奥川渡り');
});

test('SUGI GORGE tracks sugi-river within 1.5 m, at least 8 m wide, 0.2 to 0.5 m under water, no lines or lamps', () => {
  const sugi = ground.roads.byId.get('sugi-sawa');
  const river = RIVERS.find((r) => r.id === 'sugi-river');
  assert.ok(sugi && river);
  assert.equal(sugi.surface, 'riverbed');
  assert.ok(sugi.hw * 2 >= 8, `width ${sugi.hw * 2} < 8`);
  assert.equal(sugi.walk, 0);
  assert.equal(sugi.def.lines, 'none');
  assert.ok(!sugi.def.lamps?.length);
  assert.ok(sugi.path.length >= 1150 && sugi.path.length <= 1500, `length ${sugi.path.length.toFixed(1)}`);

  let maxLat = 0;
  let minDepth = Infinity;
  let maxDepth = -Infinity;
  for (let s = 0; s <= sugi.path.length; s += 4) {
    const q = sugi.path.sample(s);
    const { d, v } = distToChain(river.points, q.x, q.z);
    const y = sugi.heightAt(s);
    const depth = v - y;
    maxLat = Math.max(maxLat, d);
    minDepth = Math.min(minDepth, depth);
    maxDepth = Math.max(maxDepth, depth);
    assert.ok(d <= 1.5, `s=${s} deviates ${d.toFixed(2)} m from sugi-river`);
    assert.ok(depth >= 0.2 && depth <= 0.5, `s=${s} depth ${depth.toFixed(3)} m outside [0.2, 0.5]`);
    const hit = ground.at(q.x, q.z, y + 0.3);
    assert.equal(hit.surface, 'riverbed', `s=${s} (${q.x.toFixed(0)}, ${q.z.toFixed(0)}) surface=${hit.surface}`);
    assert.ok(Math.abs(hit.h - y) < 0.05, `s=${s} ground h=${hit.h.toFixed(2)} vs road y=${y.toFixed(2)}`);
  }
  assert.ok(maxLat <= 1.5 && minDepth >= 0.2 && maxDepth <= 0.5);
});

test('riverbed surface gives 0.62 grip, third of ford roll drag, 34 m/s cap, and half-strength wet brakes', () => {
  assert.equal(SURFACES.riverbed.mu, 0.62);
  assert.equal(SURFACES.riverbed.roll, SURFACES.ford.roll / 3);

  const spec = CARS[0];
  const flat = (_x, z) => ({ h: 0, surface: z >= 10 && z <= 150 ? 'riverbed' : 'asphalt' });
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  s.vz = 40;
  s.speed = 40;
  let maxRiverSpeed = 0;
  let sawRiver = false;
  for (let i = 0; i < 600; i++) {
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, flat, DT);
    if (s.surfFront === 'riverbed' && s.z > 40 && s.z < 140) {
      sawRiver = true;
      maxRiverSpeed = Math.max(maxRiverSpeed, s.speed);
    }
  }
  assert.ok(sawRiver);
  assert.ok(maxRiverSpeed <= 34.05, `riverbed speed ${maxRiverSpeed.toFixed(2)} m/s`);
  assert.ok(s.wetBrakes > 2.4 && s.wetBrakes <= 3, `wetBrakes=${s.wetBrakes}`);

  const dry = createVehicleState(spec);
  const wet = createVehicleState(spec);
  const dryFlat = () => ({ h: 0, surface: 'asphalt' });
  placeVehicle(dry, spec, 0, 0, 0, dryFlat);
  placeVehicle(wet, spec, 0, 0, 0, dryFlat);
  dry.vz = wet.vz = 20;
  dry.speed = wet.speed = 20;
  wet.wetBrakes = 3;
  wet.wetBrakeScale = 0.5;
  stepVehicle(dry, spec, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, dryFlat, DT);
  stepVehicle(wet, spec, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, dryFlat, DT);
  assert.ok(Math.abs(wet.aLong / dry.aLong - 0.5) < 0.08, `brake ratio ${(wet.aLong / dry.aLong).toFixed(3)}`);
});

test('a scripted car drives INAHO LEVEE through both fords and over the low bridge onto tani', () => {
  const chain = ['inaho-dote-1', 'inaho-ford-1', 'inaho-dote-2', 'inaho-ford-2', 'inaho-dote-3', 'inaho-dote-bridge', 'inaho-dote-4'];
  drive.start(CARS[0], 0);
  toasts.length = 0;
  const startRoad = ground.roads.byId.get(chain[0]);
  const q0 = startRoad.path.sample(6);
  const s = drive.car.state;
  drive.car.place(q0.x, q0.z, Math.atan2(q0.tx, q0.tz), drive.ground, startRoad.heightAt(6) + 0.3);
  Object.assign(s, { vx: q0.tx * 8, vz: q0.tz * 8, speed: 8 });

  const visited = new Set();
  let sawFordSurf = false;
  let stage = 0;
  let exitedToTani = false;
  const targetRoads = [...chain.map((id) => ground.roads.byId.get(id)), ground.roads.byId.get('tani')];
  for (let tick = 0; tick < 60 * 120; tick++) {
    drive.traffic.agents.length = 0;
    const hitRoad = ground.at(s.x, s.z, s.y + 0.6).road;
    if (hitRoad) visited.add(hitRoad.id);
    if (s.surfFront === 'ford' || s.surfRear === 'ford') sawFordSurf = true;
    if (stage === chain.length && hitRoad?.id === 'tani') {
      exitedToTani = true;
      break;
    }
    const cur = targetRoads[Math.min(stage, targetRoads.length - 1)];
    const near = cur.path.nearest(s.x, s.z);
    if (stage < chain.length && near.s >= cur.path.length - 7) stage++;
    const steerRoad = targetRoads[Math.min(stage, targetRoads.length - 1)];
    const sn = steerRoad.path.nearest(s.x, s.z);
    const lookS = Math.min(steerRoad.path.length, sn.s + 12);
    const aim = steerRoad.path.sample(lookS);
    const err = wrapAngle(Math.atan2(aim.x - s.x, aim.z - s.z) - s.yaw);
    const want = Math.abs(err) > 0.35 ? 6.5 : 10.5;
    driver.pedals = {
      throttle: s.speed < want ? 0.75 : 0,
      brake: s.speed > want + 2.5 ? 0.35 : 0,
      steer: Math.max(-1, Math.min(1, -err * 2.2)),
      handbrake: 0,
    };
    run(1 / 60);
  }
  driver.pedals = {};
  for (const id of chain) assert.ok(visited.has(id), `never reached ${id}; visited=${[...visited].join(',')}`);
  assert.ok(sawFordSurf, 'never touched ford surface');
  assert.ok(exitedToTani, `did not exit onto tani; stage=${stage}, pos=(${s.x.toFixed(1)}, ${s.z.toFixed(1)})`);
  assert.ok(!toasts.some((m) => m.includes('PULLED OUT OF THE WATER')), `rescued from water: ${toasts.join(', ')}`);
});

test('no civilian lane leads into any river track, mayTake restricts fords, and street races exclude them', () => {
  const net = drive.trafficNet;
  const riverSet = new Set(RIVER_TRACKS);
  for (const lane of net.lanes) {
    if (riverSet.has(lane.road.id)) continue;
    for (const link of [...lane.mids, ...lane.ends]) {
      if (riverSet.has(link.lane.road.id)) {
        assert.equal(link.weight, 0, `${lane.road.id} has civilian weight ${link.weight} onto ${link.lane.road.id}`);
      }
    }
  }

  const civil = KINDS.find((k) => !k.id.startsWith('rv-') && !k.id.startsWith('police'));
  const racer = KINDS.find((k) => k.id.startsWith('rv-'));
  assert.equal(mayTake(civil, { ford: true }), false);
  assert.equal(mayTake(racer, { ford: true }), false);
  assert.equal(mayTake(UNIT_BY_ID.get('police'), { ford: true }), false);
  assert.equal(mayTake(UNIT_BY_ID.get('police-fast'), { ford: true }), false);
  assert.equal(mayTake(UNIT_BY_ID.get('police-heavy'), { ford: true }), true);
  assert.equal(mayTake(UNIT_BY_ID.get('police-muscle'), { ford: true }), true);
  assert.equal(mayTake(UNIT_BY_ID.get('police-int'), { ford: true }), true);

  const sugiLane = net.byRoad.get('sugi-sawa')?.[0];
  assert.ok(sugiLane);
  assert.equal(buildRaceRoute(net, sugiLane, 100, 1000), null);
});

test('SUGI GORGE gives cover half as strong as a deck overhead, and junctions ignore > 3 m vertical gaps', () => {
  drive.start(CARS[0], 0);
  const sugi = ground.roads.byId.get('sugi-sawa');
  const q = sugi.path.sample(300);
  const s = drive.car.state;
  drive.car.place(q.x, q.z, Math.atan2(q.tx, q.tz), drive.ground, sugi.heightAt(300) + 0.3);
  s.ignition = true;
  s.speed = 12;
  drive.stepHiding(s);
  assert.ok(drive.hide > 1 && drive.hide < 2.5, `expected gorge cover in (1, 2.5), got ${drive.hide}`);
  assert.ok(Math.abs(drive.hide - 1.75) < 0.05, `expected ~1.75 gorge cover, got ${drive.hide}`);

  const junctions = findJunctions(ground.roads.roads);
  for (const j of junctions) {
    const hs = j.arms.map((a) => a.road.heightAt(a.s));
    assert.ok(Math.max(...hs) - Math.min(...hs) <= 3.01, `junction at (${j.x.toFixed(0)}, ${j.z.toFixed(0)}) spans ${(Math.max(...hs) - Math.min(...hs)).toFixed(2)} m`);
  }
});

test('the low bridge of INAHO LEVEE has its slab under it', () => {
  const road = ground.roads.byId.get('inaho-dote-bridge');
  assert.ok(road.riverSpans?.some((/** @type {any} */ s) => s.kind === 'low'), 'no slab over INAHO RIVER');
});

test('nothing stands higher than SUGI GORGE in its own way: no ground, no boulder', () => {
  const road = ground.roads.byId.get('sugi-sawa');
  let worst = 0;
  for (let s = 8; s < road.path.length - 8; s += 4) {
    const q = road.path.sample(s);
    for (const d of [-3.5, -1.8, 0, 1.8, 3.5]) worst = Math.max(worst, ground.hf.at(q.x + q.tz * d, q.z - q.tx * d) - road.heightAt(s));
  }
  assert.ok(worst < 0.12, `${worst.toFixed(2)} m of ground over the track`);
  for (const st of ground.waters.riverStones) {
    const h = road.path.nearest(st.x, st.z);
    assert.ok(Math.hypot(h.x - st.x, h.z - st.z) > road.hw + st.sx / 2 || h.s < 1 || h.s > road.path.length - 1, `a stone in the track at ${st.x.toFixed(0)}, ${st.z.toFixed(0)}`);
  }
});
