import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { WATER_LEVEL } = await import('../src/world/layout.js');
const { inland } = await import('../src/world/island.js');
const { Ground, checkBoreCover } = await import('../src/world/ground.js');
const { Colliders } = await import('../src/world/collision.js');
const { borePoolCandidates } = await import('../src/world/bores.js');
const { coverAt } = await import('../src/world/rain-cover.js');
const { baseHeight } = await import('../src/world/kuroshio/terrain-shape.js');
const { createVehicleState, placeVehicle, stepVehicle } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { auditProps } = await import('../tools/propaudit.mjs');
const {
  ARCH_SPEC,
  CAVE_HW,
  CAVE_ID,
  CAVE_LEN,
  LANDFORM_BUDGET,
  LIGHTHOUSE_POS,
  POOL_COUNT,
  POOL_RIM_HEIGHT,
  POOL_STEPS,
  POOL_STEP_RISE,
  SLIDE_HW,
  SLIDE_LIP_HEIGHT,
  SLIDE_RAMP_ID,
  STACK_HEIGHTS,
  buildCaveGeometryData,
  buildLandslideGeometryData,
  buildPoolsGeometryData,
  buildStacksGeometryData,
  emitRockCourse,
  hasLineOfSight,
  makeTriBuf,
  placeLandforms,
  triNormal,
} = await import('../src/world/kuroshio/landforms.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const landforms = placeLandforms(ground);

test('convex rock course frustums have strictly outward CCW winding', () => {
  const buf = makeTriBuf();
  const n = 8;
  const bot = [];
  const top = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    bot.push([Math.cos(a) * 4, 0, Math.sin(a) * 4]);
    top.push([Math.cos(a) * 3, 5, Math.sin(a) * 3]);
  }
  emitRockCourse(buf, bot, top, 0, 0, 5, 0.5, 1, true, true);
  const center = [0, 2.5, 0];
  let checked = 0;
  for (let i = 0; i < buf.pos.length; i += 9) {
    const a = [buf.pos[i], buf.pos[i + 1], buf.pos[i + 2]];
    const b = [buf.pos[i + 3], buf.pos[i + 4], buf.pos[i + 5]];
    const c = [buf.pos[i + 6], buf.pos[i + 7], buf.pos[i + 8]];
    const nrm = triNormal(a, b, c);
    const mid = [(a[0] + b[0] + c[0]) / 3 - center[0], (a[1] + b[1] + c[1]) / 3 - center[1], (a[2] + b[2] + c[2]) / 3 - center[2]];
    const dot = nrm[0] * mid[0] + nrm[1] * mid[1] + nrm[2] * mid[2];
    assert.ok(dot > 0, `inward triangle at index ${i / 9}: dot=${dot.toFixed(4)}`);
    checked++;
  }
  assert.ok(checked >= n * 4);
});

test('Point 1: five sea stacks and bent arch off Lighthouse Cape stand in deep water and are visible', () => {
  assert.ok(landforms, 'placeLandforms returned null on Kuroshio');
  assert.equal(landforms.stacks.length, 5);
  const heights = landforms.stacks.map((s) => s.height).sort((a, b) => a - b);
  for (let i = 0; i < STACK_HEIGHTS.length; i++) assert.equal(heights[i], STACK_HEIGHTS[i]);

  const misaki = ground.roads.byId.get('misaki');
  const [lx, lz] = LIGHTHOUSE_POS;
  const lightEyeY = Math.max(ground.hf.at(lx, lz), 24) + 32;
  const misakiEyes = [];
  for (let s = Math.max(0, misaki.path.length - 700); s <= misaki.path.length; s += 100) {
    const q = misaki.path.sample(s);
    misakiEyes.push({ x: q.x, y: misaki.heightAt(s) + 1.6, z: q.z });
  }

  for (const st of landforms.stacks) {
    const depth = WATER_LEVEL - ground.hf.at(st.x, st.z);
    const shore = -inland(st.x, st.z);
    assert.ok(depth > 1.0, `stack h=${st.height} depth=${depth.toFixed(2)} m`);
    assert.ok(shore >= 60 && shore <= 190, `stack h=${st.height} shore=${shore.toFixed(1)} m`);
    assert.ok(st.footR >= st.height * 0.22 - 1e-4 && st.footR <= st.height * 0.30 + 1e-4, 'footR out of range');
    assert.ok(Math.abs(st.waistR - st.footR * 0.7) < 1e-4, 'waistR must be 0.7*footR');
    assert.ok(hasLineOfSight(ground, lx, lightEyeY, lz, st.x, st.height, st.z), `stack h=${st.height} hidden from lighthouse`);
    assert.ok(misakiEyes.some((e) => hasLineOfSight(ground, e.x, e.y, e.z, st.x, st.height, st.z)), `stack h=${st.height} hidden from last 700 m of misaki`);
  }

  assert.equal(landforms.pines.length, 3);
  const tallest = landforms.stacks.find((s) => s.tallest);
  assert.equal(tallest.height, 28);
  for (const p of landforms.pines) {
    assert.ok(Math.hypot(p.x - tallest.x, p.z - tallest.z) <= tallest.topR + 0.5);
  }

  assert.equal(landforms.arch.clearGap, ARCH_SPEC.clearGap);
  assert.equal(landforms.arch.height, ARCH_SPEC.height);
  assert.equal(landforms.arch.thick, ARCH_SPEC.thick);
  assert.ok(landforms.arch.bend > 0);
  for (const f of landforms.arch.feet) {
    assert.ok(WATER_LEVEL - ground.hf.at(f.x, f.z) > 1.0, 'arch foot must sit in >1 m water');
    const shore = -inland(f.x, f.z);
    assert.ok(shore >= 60 && shore <= 190, `arch foot shore=${shore.toFixed(1)} m`);
  }

  assert.equal(landforms.foam.length, 7);
  const buoyGlows = landforms.glows.filter((g) => g.color === 0xff2820);
  assert.equal(buoyGlows.length, 1);

  const rock = buildStacksGeometryData(landforms);
  const tris = rock.pos.length / 9;
  assert.ok(tris > 500 && tris < LANDFORM_BUDGET.tris, `stacks tris=${tris}`);

  const scatter = scatterWorld(ground);
  assert.ok(scatter.landforms);
  const issues = auditProps(net, { circles: landforms.circles, boxes: landforms.boxes });
  assert.equal(issues.length, 0, `landform props intrude on lanes: ${issues.map((i) => i.where).join(', ')}`);
});

test('Point 2: sea cave is a gravel bore with rough vault, windows, 3 lanterns, cover, and drive-through', () => {
  assert.ok(landforms.cave, 'sea cave missing from landforms');
  const road = ground.roads.byId.get(CAVE_ID);
  assert.ok(road, `missing road ${CAVE_ID}`);
  assert.equal(road.surface, 'gravel');
  assert.equal(road.hw, CAVE_HW);
  assert.equal(road.bores.length, 1);
  const bore = road.bores[0];
  assert.equal(bore.to - bore.from, CAVE_LEN);
  assert.ok(checkBoreCover(ground.roads, baseHeight).ok, 'sea cave bore cover check failed');

  for (let s = 0; s < road.path.length - 10; s += 8) {
    assert.ok(Math.abs(road.grade(s, s + 10)) <= 0.125, `cave grade too steep at s=${s}: ${road.grade(s, s + 10).toFixed(3)}`);
  }

  const parent = ground.roads.byId.get(landforms.cave.parentId);
  assert.ok(parent, 'cave parent road missing');
  const p0 = road.path.sample(0);
  const p1 = road.path.sample(road.path.length);
  const h0 = parent.path.nearest(p0.x, p0.z);
  const h1 = parent.path.nearest(p1.x, p1.z);
  const span = Math.abs(h1.s - h0.s);
  assert.ok(span >= 145 && span <= 255, `cave parent return span=${span.toFixed(1)} m`);

  // No sodium bore pool lights emitted for the cave.
  const sodium = borePoolCandidates(ground);
  for (const l of sodium) {
    const mid = road.path.sample((bore.from + bore.to) * 0.5);
    assert.ok(Math.hypot(l.x - mid.x, l.z - mid.z) > 20, 'sodium lamp leaked into sea cave');
  }
  assert.equal(landforms.cave.lanterns.length, 3);
  assert.equal(landforms.cave.windows.length, 2);
  assert.ok(landforms.cave.pools.length >= 2);
  assert.equal(landforms.windows.length, 2);

  // Hiding spot cover in middle of the cave.
  const mid = road.path.sample((bore.from + bore.to) * 0.5);
  const mh = road.heightAt((bore.from + bore.to) * 0.5);
  assert.ok(ground.roads.boreRoofAt(mid.x, mid.z) > mh);
  const cover = coverAt(ground, []);
  assert.ok(cover, 'cover grid missing');

  const caveGeo = buildCaveGeometryData(landforms.cave);
  assert.ok(caveGeo.rock.pos.length / 9 > 80);
  assert.ok(caveGeo.water.pos.length / 9 > 8);

  // Drive a car through the cave from road to road by script.
  const scatter = scatterWorld(ground);
  const solid = new Colliders(scatter.circles, scatter.boxes);
  const spec = CARS[0];
  const car = createVehicleState(spec);
  const start = road.path.sample(4);
  placeVehicle(car, start.x, start.z, Math.atan2(start.tx, start.tz), road.heightAt(4));
  car.vx = start.tx * 11;
  car.vz = start.tz * 11;
  let reachedEnd = false;
  let hitWall = false;
  let sawBore = false;
  for (let step = 0; step < 3600; step++) {
    const hit = road.path.nearest(car.x, car.z);
    if (hit.s >= road.path.length - 10) {
      reachedEnd = true;
      break;
    }
    if (hit.s >= bore.from + 10 && hit.s <= bore.to - 10) sawBore = true;
    const look = road.path.sample(Math.min(road.path.length, hit.s + 12));
    const dx = look.x - car.x;
    const dz = look.z - car.z;
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    const cross = fx * dz - fz * dx;
    const steer = Math.max(-1, Math.min(1, cross * 0.14));
    stepVehicle(car, spec, { throttle: car.speed < 13 ? 0.65 : 0.1, brake: 0, steer, handbrake: 0 }, 1 / 120, ground.fn);
    const col = solid.probe(car.x, car.z, 0.9, car.y);
    if (col) {
      hitWall = true;
      break;
    }
  }
  assert.ok(!hitWall, 'scripted car struck a wall inside the sea cave');
  assert.ok(sawBore, 'scripted car never entered cave bore');
  assert.ok(reachedEnd, `scripted car did not reach cave exit (pos=${car.x.toFixed(1)},${car.z.toFixed(1)})`);
});

test('Point 3: landslide scar, 60-90 boulders, blinking barriers, and jump ramp lands at 25 m/s', () => {
  assert.ok(landforms.slide, 'landslide missing from landforms');
  const sl = landforms.slide;
  assert.ok(sl.boulders.length >= 60 && sl.boulders.length <= 90, `boulders=${sl.boulders.length}`);
  for (const b of sl.boulders) {
    assert.ok(b.r * 2 >= 0.59 && b.r * 2 <= 5.05, `boulder diam=${(b.r * 2).toFixed(2)}`);
  }
  assert.ok(sl.barriers.length >= 8, `barriers=${sl.barriers.length}`);
  const blinkGlows = landforms.glows.filter((g) => g.color === 0xff9a1a && g.blinkHz > 0);
  assert.ok(blinkGlows.length >= 4, `blinkGlows=${blinkGlows.length}`);

  const ramp = ground.roads.byId.get(SLIDE_RAMP_ID);
  assert.ok(ramp, `missing ${SLIDE_RAMP_ID}`);
  assert.equal(ramp.surface, 'gravel');
  assert.equal(ramp.hw, SLIDE_HW);
  assert.ok(!ramp.def.ford, 'ramp must not set ford');
  assert.ok(!/** @type {any} */ (ramp.def).shortcut, 'ramp must not set shortcut');
  assert.ok(Math.abs(sl.lip.height - SLIDE_LIP_HEIGHT) < 0.25, `lip height=${sl.lip.height.toFixed(2)}`);

  // Bare earth scar cells marked as dirt or rock.
  const sc = sl.scar;
  const sx = sc.x + sc.ux * 30;
  const sz = sc.z + sc.uz * 30;
  const surf = ground.terrainSurface(sx, sz);
  assert.ok(surf === 'dirt' || surf === 'rock', `scar surface=${surf}`);

  // Simulate jump at 25 m/s (90 km/h) launching from lip and landing back on the road.
  const parent = ground.roads.byId.get(sl.parentId);
  const spec = CARS[0];
  const car = createVehicleState(spec);
  const p0 = ramp.path.sample(2);
  placeVehicle(car, p0.x, p0.z, Math.atan2(p0.tx, p0.tz), ramp.heightAt(2));
  car.vx = p0.tx * 25;
  car.vz = p0.tz * 25;
  let launched = false;
  let maxAir = 0;
  let landDist = 0;
  let landRoad = null;
  let lipPos = null;
  for (let step = 0; step < 600; step++) {
    const rHit = ramp.path.nearest(car.x, car.z);
    const look = rHit.s < ramp.path.length - 2
      ? ramp.path.sample(Math.min(ramp.path.length, rHit.s + 10))
      : parent.path.sample(Math.min(parent.path.length, parent.path.nearest(car.x, car.z).s + 14));
    const dx = look.x - car.x;
    const dz = look.z - car.z;
    const steer = Math.max(-1, Math.min(1, (Math.sin(car.yaw) * dz - Math.cos(car.yaw) * dx) * 0.08));
    stepVehicle(car, spec, { throttle: 0.45, brake: 0, steer, handbrake: 0 }, 1 / 120, ground.fn);
    if (car.air && !launched) {
      launched = true;
      lipPos = { x: car.x, z: car.z };
    }
    if (launched && car.air) maxAir = Math.max(maxAir, car.airTime);
    if (launched && !car.air && maxAir > 0.25) {
      landDist = Math.hypot(car.x - lipPos.x, car.z - lipPos.z);
      landRoad = ground.at(car.x, car.z, car.y).road;
      break;
    }
  }
  assert.ok(launched && maxAir >= 0.45, `jump did not launch cleanly (launched=${launched}, maxAir=${maxAir.toFixed(2)})`);
  assert.ok(landDist >= 10 && landDist <= 42, `jump landing dist=${landDist.toFixed(1)} m`);
  assert.ok(landRoad === parent, `jump landed off parent road (${landRoad?.id})`);

  const slGeo = buildLandslideGeometryData(sl);
  assert.ok(slGeo.rock.pos.length / 9 > 500);
  assert.ok(slGeo.detail.pos.length / 9 > 40);
});

test('Point 4: nine terraced hot pools at Okuyu, budgets, and solid edges', () => {
  assert.ok(landforms.pools, 'terraced hot pools missing from landforms');
  const pl = landforms.pools;
  assert.equal(pl.pools.length, POOL_COUNT);
  const steps = new Set(pl.pools.map((p) => p.step));
  assert.equal(steps.size, POOL_STEPS);
  for (const p of pl.pools) {
    assert.equal(p.rimH, POOL_RIM_HEIGHT);
    const expectedY = pl.baseY + 0.55 + p.step * POOL_STEP_RISE;
    assert.ok(Math.abs(p.waterY - expectedY) < 1e-4, `pool waterY mismatch step=${p.step}`);
  }
  assert.equal(pl.lanterns.length, 2);
  assert.equal(pl.steam.length, POOL_COUNT);
  assert.ok(pl.walk.len > 10);

  // Confirm terrace center is solid and non-drivable.
  const solid = new Colliders(landforms.circles, landforms.boxes);
  assert.ok(solid.probe(pl.x, pl.z, 0.9, pl.baseY + 1.0), 'terraced pools edge/interior must be solid');
  assert.equal(ground.at(pl.x, pl.z).road, null, 'terraced pools must not sit on a road');

  // Verify combined triangle budget stays well under 45,000.
  const stGeo = buildStacksGeometryData(landforms);
  const cvGeo = buildCaveGeometryData(landforms.cave);
  const slGeo = buildLandslideGeometryData(landforms.slide);
  const plGeo = buildPoolsGeometryData(pl);
  const pineEstimate = 3 * 3 * (2 * 5 * 3 + 2 * 6 * 2 + 4 * 2);
  const foamTris = landforms.foam.length * 12 * 2;
  const glowTris = landforms.glows.length * 8 + landforms.windows.length * 2;
  const totalTris =
    stGeo.pos.length / 9 +
    cvGeo.rock.pos.length / 9 +
    cvGeo.water.pos.length / 9 +
    slGeo.rock.pos.length / 9 +
    slGeo.detail.pos.length / 9 +
    plGeo.rock.pos.length / 9 +
    plGeo.detail.pos.length / 9 +
    plGeo.water.pos.length / 9 +
    pineEstimate +
    foamTris +
    glowTris;
  console.log(`landforms triangles: stacks=${stGeo.pos.length / 9} cave=${(cvGeo.rock.pos.length + cvGeo.water.pos.length) / 9} slide=${(slGeo.rock.pos.length + slGeo.detail.pos.length) / 9} pools=${(plGeo.rock.pos.length + plGeo.detail.pos.length + plGeo.water.pos.length) / 9} total=${totalTris}`);
  assert.ok(totalTris <= LANDFORM_BUDGET.tris, `total tris ${totalTris} exceeds ${LANDFORM_BUDGET.tris}`);
});
