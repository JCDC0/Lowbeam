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
  LANDFORM_BUDGET,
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
  makeTriBuf,
  placeLandforms,
  skinRings,
  triNormal,
} = await import('../src/world/kuroshio/landforms.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const landforms = placeLandforms(ground);

test('a skin of rings looks outward, wall and both ends', () => {
  const buf = makeTriBuf();
  const n = 8;
  const ring = (y, r) => ({ at: [0, y, 0], pts: Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, y, Math.sin((i / n) * Math.PI * 2) * r]) });
  skinRings(buf, [ring(0, 4), ring(5, 3)], () => [1, 1, 1]);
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

test('Point 1: five sea stacks and bent arch stand in deep water before the mouth of the cave', () => {
  assert.ok(landforms, 'placeLandforms returned null on Kuroshio');
  assert.equal(landforms.stacks.length, 5);
  const heights = landforms.stacks.map((s) => s.height).sort((a, b) => a - b);
  for (let i = 0; i < STACK_HEIGHTS.length; i++) assert.equal(heights[i], STACK_HEIGHTS[i]);

  const road = ground.roads.byId.get(CAVE_ID);
  const eye = { ...road.path.sample(road.bores[0].to), y: road.heightAt(road.bores[0].to) + 1.6 };
  const seen = (x, y, z) => Array.from({ length: 27 }, (_, i) => (i + 1) / 28).every((t) => ground.hf.at(eye.x + (x - eye.x) * t, eye.z + (z - eye.z) * t) < eye.y + (y - eye.y) * t + 0.5);
  const { arch } = landforms;
  assert.ok(seen(arch.x, 6, arch.z), 'the arch is seen from the end of the first hole');
  const way = Math.hypot(arch.x - eye.x, arch.z - eye.z);
  assert.ok(((arch.x - eye.x) * eye.tx + (arch.z - eye.z) * eye.tz) / way > 0.97, 'right ahead');

  for (const st of landforms.stacks) {
    const depth = WATER_LEVEL - ground.hf.at(st.x, st.z);
    const shore = -inland(st.x, st.z);
    assert.ok(depth > 1.0, `stack h=${st.height} depth=${depth.toFixed(2)} m`);
    assert.ok(shore >= 40 && shore <= 190, `stack h=${st.height} shore=${shore.toFixed(1)} m`);
    assert.ok(st.footR >= st.height * 0.22 - 1e-4 && st.footR <= st.height * 0.30 + 1e-4, 'footR out of range');
    assert.ok(Math.abs(st.waistR - st.footR * 0.7) < 1e-4, 'waistR must be 0.7*footR');
    assert.ok(seen(st.x, st.height, st.z), `stack h=${st.height} hidden from the cave`);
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
    assert.ok(shore >= 40 && shore <= 190, `arch foot shore=${shore.toFixed(1)} m`);
  }

  assert.equal(landforms.foam.length, 7);
  const buoyGlows = landforms.glows.filter((g) => g.color === 0xff2820);
  assert.equal(buoyGlows.length, 1);

  const rock = buildStacksGeometryData(landforms);
  const tris = rock.pos.length / 9;
  assert.ok(tris > 500 && tris < LANDFORM_BUDGET.tris, `stacks tris=${tris}`);

  const scatter = scatterWorld(ground);
  assert.ok(scatter.landforms);
  const issues = auditProps(ground, net, scatter);
  assert.equal(issues.length, 0, `landform props intrude on lanes: ${issues.map((i) => i.where).join(', ')}`);
});

test('Point 2: the sea cave is two gravel bores with rock over them and a ledge over the sea between', () => {
  assert.ok(landforms.cave, 'sea cave missing from landforms');
  const road = ground.roads.byId.get(CAVE_ID);
  assert.equal(road.surface, 'gravel');
  assert.equal(road.hw, CAVE_HW);
  assert.equal(road.bores.length, 2);
  assert.ok(checkBoreCover(ground.roads, baseHeight).ok, 'sea cave bore cover check failed');
  for (let s = 0; s < road.path.length - 10; s += 8) {
    assert.ok(Math.abs(road.grade(s, s + 10)) <= 0.125, `cave grade too steep at s=${s}: ${road.grade(s, s + 10).toFixed(3)}`);
  }
  const misaki = ground.roads.byId.get('misaki');
  for (const s of [0, road.path.length]) {
    const p = road.path.sample(s);
    const h = misaki.path.nearest(p.x, p.z);
    assert.ok(Math.hypot(h.x - p.x, h.z - p.z) < 2 && Math.abs(misaki.heightAt(h.s) - road.heightAt(s)) < 0.4, 'it begins and ends on LIGHTHOUSE ROAD');
  }
  const [a, b] = road.bores;
  for (let s = a.to + 15; s < b.from - 15; s += 10) {
    const p = road.path.sample(s);
    assert.equal(ground.roads.boreRoofAt(p.x, p.z) > road.heightAt(s), false, 'the ledge is open to the sky');
    assert.ok(road.heightAt(s) - WATER_LEVEL < 6, 'and near the water');
  }
  for (const l of borePoolCandidates(ground)) {
    const h = road.path.nearest(l.x, l.z);
    assert.ok(Math.hypot(l.x - h.x, l.z - h.z) > 20, 'sodium lamp leaked into the sea cave');
  }
  assert.equal(landforms.cave.lanterns.length, 3);
  const mid = road.path.sample((a.from + a.to) / 2);
  assert.ok(ground.roads.boreRoofAt(mid.x, mid.z) > road.heightAt((a.from + a.to) / 2), 'it hides a car');
  assert.ok(coverAt(ground, []), 'cover grid missing');
  const geo = buildCaveGeometryData(landforms.cave);
  assert.ok(geo.rock.pos.length / 9 > 1500 && geo.water.pos.length / 9 > 8);
  const bore = { from: a.from, to: a.to };

  // Drive a car through the cave from road to road by script.
  const scatter = scatterWorld(ground);
  const solid = new Colliders(scatter.circles, scatter.boxes);
  const spec = CARS[0];
  const car = createVehicleState(spec);
  const start = road.path.sample(4);
  placeVehicle(car, spec, start.x, start.z, Math.atan2(start.tx, start.tz), ground.fn, road.heightAt(4));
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
    stepVehicle(car, spec, { throttle: car.speed < 13 ? 0.65 : 0.1, brake: 0, steer, handbrake: 0 }, ground.fn, 1 / 120);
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
  assert.ok(sl.barriers.length >= 6, `barriers=${sl.barriers.length}`);
  const blinkGlows = landforms.glows.filter((g) => g.color === 0xff9a1a && g.blinkHz > 0);
  assert.ok(blinkGlows.length >= 3, `blinkGlows=${blinkGlows.length}`);

  const ramp = ground.roads.byId.get(SLIDE_RAMP_ID);
  assert.ok(ramp, `missing ${SLIDE_RAMP_ID}`);
  assert.equal(ramp.surface, 'gravel');
  assert.equal(ramp.hw, SLIDE_HW);
  assert.ok(!ramp.def.ford, 'ramp must not set ford');
  assert.ok(!/** @type {any} */ (ramp.def).shortcut, 'ramp must not set shortcut');
  assert.ok(Math.abs(sl.lip.height - SLIDE_LIP_HEIGHT) < 0.25, `lip height=${sl.lip.height.toFixed(2)}`);
  assert.ok(!net.byRoad.has(SLIDE_RAMP_ID), 'no lane leads over it');
  const dam = ground.roads.byId.get('dam');
  for (let s = 4; s < ramp.path.length; s += 6) {
    const p = ramp.path.sample(s);
    assert.ok(net.lanesAt(p.x, p.z, ramp.heightAt(s) + 0.5).every((l) => l.lane.road === dam), 'who stands on it is found on DAM ROAD');
  }
  for (let s = 1780; s < 1815; s += 2) {
    for (const d of [-4.8, -1.6, 1.6, 4.8]) {
      const p = dam.path.sample(s);
      assert.equal(ground.at(p.x + p.tz * d, p.z - p.tx * d, dam.heightAt(s) + 0.5).road, dam, `the ramp does not reach into the lane at ${s}, ${d}`);
    }
  }
  const end = ramp.path.sample(ramp.path.length);
  assert.ok(ground.at(end.x + end.tx * 1.5, end.z + end.tz * 1.5, sl.lip.y + 0.5).h < sl.lip.y - 1.5, 'behind the lip is air');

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
  placeVehicle(car, spec, p0.x, p0.z, Math.atan2(p0.tx, p0.tz), ground.fn, ramp.heightAt(2));
  car.vy = 25 * ramp.grade(2, 6);
  car.vx = p0.tx * 25;
  car.vz = p0.tz * 25;
  let launched = false;
  let maxAir = 0;
  let landDist = 0;
  let landRoad = null;
  let lipPos = null;
  for (let step = 0; step < 900; step++) {
    const rHit = ramp.path.nearest(car.x, car.z);
    const look = rHit.s < ramp.path.length - 2
      ? ramp.path.sample(Math.min(ramp.path.length, rHit.s + 10))
      : parent.path.sample(Math.min(parent.path.length, parent.path.nearest(car.x, car.z).s + 14));
    const dx = look.x - car.x;
    const dz = look.z - car.z;
    const steer = Math.max(-1, Math.min(1, (Math.sin(car.yaw) * dz - Math.cos(car.yaw) * dx) * 0.08));
    stepVehicle(car, spec, { throttle: 0.45, brake: 0, steer, handbrake: 0 }, ground.fn, 1 / 120);
    if (car.air && !launched && rHit.s > ramp.path.length - 6) {
      launched = true;
      lipPos = { x: car.x, z: car.z };
    }
    if (launched && car.air) maxAir = Math.max(maxAir, car.airTime);
    if (launched && !car.air && maxAir > 0.8) {
      landDist = Math.hypot(car.x - lipPos.x, car.z - lipPos.z);
      landRoad = ground.at(car.x, car.z, car.y).road;
      break;
    }
  }
  assert.ok(launched && maxAir >= 0.9, `jump did not launch cleanly (launched=${launched}, maxAir=${maxAir.toFixed(2)})`);
  assert.ok(landDist >= 15 && landDist <= 50, `jump landing dist=${landDist.toFixed(1)} m`);
  assert.ok(landRoad === parent, `jump landed off parent road (${landRoad?.id})`);

  // Nothing is in the way of the jump across the width of the ramp, from 80 km/h on.
  const solid = (({ circles, boxes }) => new Colliders(circles, boxes))(scatterWorld(ground));
  for (const v of [22, 25, 35]) {
    for (const d of [-2, -1, 0, 1, 2]) {
      // Slow and at the outer edge it meets the fence, as high as one sees it.
      if (v < 25 && d > 1) continue;
      const vy = v * sl.lip.slope;
      for (let t = 0.05; t < 1.5; t += 0.03) {
        const x = end.x + end.tx * v * t + end.tz * d;
        const z = end.z + end.tz * v * t - end.tx * d;
        const y = sl.lip.y + vy * t - 4.9 * t * t;
        if (y < ground.at(x, z, y + 0.5).h + 0.2) break;
        assert.ok(!solid.probe(x, z, 0.9, y), `something at ${v} m/s, ${d} m beside the middle, ${t.toFixed(2)} s`);
      }
    }
  }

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
  const glowTris = landforms.glows.length * 8;
  const totalTris =
    stGeo.pos.length / 9 +
    cvGeo.rock.pos.length / 9 +
    cvGeo.water.pos.length / 9 +
    cvGeo.detail.pos.length / 9 +
    slGeo.rock.pos.length / 9 +
    slGeo.detail.pos.length / 9 +
    plGeo.rock.pos.length / 9 +
    plGeo.detail.pos.length / 9 +
    plGeo.water.pos.length / 9 +
    pineEstimate +
    foamTris +
    glowTris;
  assert.ok(totalTris <= LANDFORM_BUDGET.tris, `total tris ${totalTris} exceeds ${LANDFORM_BUDGET.tris}`);
});
