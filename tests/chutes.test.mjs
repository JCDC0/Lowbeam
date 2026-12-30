import '../tools/kuroshio-hook.mjs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground, PORTAL } = await import('../src/world/ground.js');
const { LANDMARK_MODELS } = await import('../src/world/kuroshio/layout.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { UNIT_BY_ID, canTakeChute } = await import('../src/police/units.js');
const { buildRaceRoute } = await import('../src/race/street-race.js');
const { createVehicleState, placeVehicle, stepVehicle, DT } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { wrapAngle, clamp } = await import('../src/core/mathx.js');

const REMOVED_CHUTE_IDS = ['sc-kiri3', 'sc-kasumi', 'sc-yuki1', 'sc-yuki2', 'sc-kaze2', 'sc-dam1'];

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const allModels = Object.fromEntries(LANDMARK_MODELS.map(({ model }) => [
  model, JSON.parse(readFileSync(new URL(`../assets/models/${model}.json`, import.meta.url), 'utf8')),
]));
const world = scatterWorld(ground, { models: allModels });
const col = new Colliders(world.circles, world.boxes);
const fenceCount = world.fences.stats.steps;
const fenceBoxes = world.boxes.slice(world.boxes.length - fenceCount);
const fenceCol = new Colliders([], fenceBoxes);

const slideRamp = ground.roads.roads.find((r) => r.id === 'slide-ramp');

test('six dirt chutes are removed while slide-ramp remains intact and drivable', () => {
  for (const id of REMOVED_CHUTE_IDS) {
    assert.equal(ground.roads.byId.get(id), undefined, `${id} should be removed`);
  }
  const dirtChutes = ground.roads.roads.filter((r) => /** @type {any} */ (r.def).chute && !(/** @type {any} */ (r.def).rampLift));
  assert.equal(dirtChutes.length, 0, 'no dirt chutes should remain');

  assert.ok(slideRamp, 'slide-ramp must stay');
  assert.equal(Boolean(/** @type {any} */ (slideRamp.def).chute), true, 'slide-ramp keeps chute flag');
  assert.equal(Boolean(/** @type {any} */ (slideRamp.def).rampLift), true, 'slide-ramp keeps rampLift flag');
  assert.ok(slideRamp.path.length > 20, 'slide-ramp has positive length');

  const p = slideRamp.path;
  for (let i = 0; i < p.n; i++) {
    const x = p.x[i];
    const z = p.z[i];
    const y = slideRamp.h[i];
    assert.equal(fenceCol.probe(x, z, 1.0, y), null, `slide-ramp@s=${(i * p.step).toFixed(0)} blocked by perimeter fence`);
    for (const pt of ground.portals) {
      assert.ok(Math.hypot(x - pt.x, z - pt.z) >= PORTAL.clear, `slide-ramp too close to portal ${pt.road.id}`);
    }
  }

  // Drive up slide-ramp cleanly without wall hits.
  const spec = CARS[0];
  const st = p.sample(4);
  const s = createVehicleState(spec);
  placeVehicle(s, spec, st.x, st.z, Math.atan2(st.tx, st.tz), ground.fn, slideRamp.heightAt(4) + 0.5);
  s.vx = st.tx * 18;
  s.vz = st.tz * 18;
  s.speed = 18;
  let reached = false;
  for (let k = 0; k < 120 * 10; k++) {
    const near = p.nearest(s.x, s.z);
    if (near.s >= p.length - 4) {
      reached = true;
      break;
    }
    const tgt = p.sample(clamp(near.s + 6, 0, p.length));
    const err = wrapAngle(Math.atan2(tgt.x - s.x, tgt.z - s.z) - s.yaw);
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: clamp(-err * 2.5, -1, 1), handbrake: 0 }, ground.fn, DT);
    col.resolve(s, spec);
    if (s.totaled || s.blown) break;
  }
  assert.equal(reached, true, 'car should drive cleanly over slide-ramp');
  assert.equal(s.totaled, false);
});

test('canTakeChute policy and traffic exclusion stay intact on slide-ramp', () => {
  assert.equal(canTakeChute(UNIT_BY_ID.get('police')), false);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-fast')), false);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-heavy')), true);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-muscle')), true);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-int')), true);

  for (const lane of net.lanes) {
    for (const link of [...lane.mids, ...lane.ends]) {
      if (link.lane.road.def.chute && !lane.road.def.chute) {
        assert.equal(link.weight, 0, `link ${lane.id} -> ${link.lane.id} must have weight 0`);
      }
    }
  }

  const sim = new TrafficSim(net, { seed: 9, target: 0, rivals: 0, patrols: 0 });
  const qMid = slideRamp.path.sample(slideRamp.path.length * 0.5);
  const player = { x: qMid.x, y: slideRamp.heightAt(slideRamp.path.length * 0.5), z: qMid.z, speed: 0, yaw: 0 };
  for (let i = 0; i < 60; i++) {
    const c = sim.spawn(player, 20, 400);
    if (c) assert.equal(Boolean(c.lane.road.def.chute), false, 'civilians must not spawn on chute');
  }
  const sampleLane = net.lanes.find((l) => l.cls === 'mountain' && l.length > 2500);
  if (sampleLane) {
    const r = buildRaceRoute(net, sampleLane, 100, 2200, () => 0.1);
    if (r) assert.equal(r.legs.some((leg) => leg.lane.road.def.chute), false, 'race route must not use chute');
  }
});
