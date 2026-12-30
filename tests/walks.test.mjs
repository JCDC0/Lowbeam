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
const { UNIT_BY_ID, canTakeWalk, mayTake } = await import('../src/police/units.js');
const { KIND_BY_ID, RIVALS } = await import('../src/traffic/kinds.js');
const { routeTo } = await import('../src/ui/route.js');
const { StreetRaces, progressOn, walkShortcut } = await import('../src/race/street-race.js');
const { createVehicleState, placeVehicle, stepVehicle, DT } = await import('../src/vehicles/physics.js');
const { SURFACES, STEP_TREAD, stepKnocks } = await import('../src/vehicles/surfaces.js');
const { BUMPS } = await import('../src/vehicles/ride.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { Clutter, CLUTTER } = await import('../src/world/clutter.js');
const { walkGaps } = await import('../src/world/junctions.js');
const { placeMarkings } = await import('../src/world/markings.js');
const {
  WALK_BUDGET, WALK_CLEAR, WALK_STYLE_LIST,
  buildWalkMeshData, makeSampleWalk, placeWalks, sampleWalk, walkCellLod,
} = await import('../src/world/walks.js');
const { wrapAngle, clamp } = await import('../src/core/mathx.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const allModels = Object.fromEntries(LANDMARK_MODELS.map(({ model }) => [
  model, JSON.parse(readFileSync(new URL(`../assets/models/${model}.json`, import.meta.url), 'utf8')),
]));
const tBuild0 = performance.now();
const walkPlacement = placeWalks(ground);
const builtMeshes = walkPlacement.walks.map((w) => ({
  walk: w,
  near: buildWalkMeshData(w, 'near'),
  coarse: buildWalkMeshData(w, 'coarse'),
}));
const walkBuildMs = performance.now() - tBuild0;

const world = scatterWorld(ground, { models: allModels });
const col = new Colliders(world.circles, world.boxes);
const fenceCount = world.fences.stats.steps;
const fenceBoxes = world.boxes.slice(world.boxes.length - fenceCount);
const fenceCol = new Colliders([], fenceBoxes);

const walks = ground.roads.roads.filter((r) => Boolean(r.walkKind));
const passWalks = walks.filter((r) => r.def.cls === 'forest');
const townWalks = walks.filter((r) => r.def.cls === 'street');

const KEPT_GRAVEL = ['sc-kohan', 'sc-kohama', 'sc-ryoshi'];
const PAVED_LANES = ['sc-tala', 'sc-shiomi', 'sc-gyoko', 'sc-nishiura', 'sc-dike', 'sc-azemichi', 'sc-mizuho', 'sc-cha'];
const REMOVED_SHORTCUTS = [
  'sc-kaede', 'sc-kaede2', 'sc-kaede3', 'sc-sora', 'sc-sora2', 'sc-sora3',
  'sc-yama', 'sc-yama2', 'sc-kaze', 'sc-kasumi2', 'sc-kiri', 'sc-kiri2',
  'sc-toge', 'sc-toge2', 'sc-toge3', 'sc-toge4', 'sc-dam', 'sc-dam2',
  'sc-sugi', 'sc-sugi2', 'sc-kuma', 'sc-kuma2', 'sc-shira', 'sc-shira2', 'sc-shira3',
  'sc-kiri3', 'sc-kasumi', 'sc-yuki1', 'sc-yuki2', 'sc-kaze2', 'sc-dam1',
];

function nearestVehicleRoad(walkRoad, sAt) {
  const q = walkRoad.path.sample(sAt);
  let best = null;
  let bestD = Infinity;
  for (const r of ground.roads.roads) {
    if (r === walkRoad || r.walkKind) continue;
    const h = r.path.nearest(q.x, q.z);
    const d = Math.hypot(h.x - q.x, h.z - q.z);
    if (d < bestD) {
      bestD = d;
      best = { road: r, s: h.s, d, x: h.x, z: h.z, h: r.heightAt(h.s) };
    }
  }
  return best;
}

function mouthAngleDeg(walkRoad, atEnd, other, otherS) {
  const qW = walkRoad.path.sample(atEnd ? walkRoad.path.length : 0);
  const qO = other.path.sample(otherS);
  const dot = Math.abs(qW.tx * qO.tx + qW.tz * qO.tz);
  return (Math.acos(clamp(dot, 0, 1)) * 180) / Math.PI;
}

test('old dirt shortcuts and chutes are removed; kept gravel and paved lanes match spec', () => {
  for (const id of REMOVED_SHORTCUTS) {
    assert.equal(ground.roads.byId.get(id), undefined, `${id} should be removed`);
  }
  for (const id of KEPT_GRAVEL) {
    const r = ground.roads.byId.get(id);
    assert.ok(r, `${id} must stay`);
    assert.equal(r.surface, 'gravel', `${id} stays gravel`);
  }
  for (const id of PAVED_LANES) {
    const r = ground.roads.byId.get(id);
    assert.ok(r, `${id} must stay`);
    assert.equal(r.surface, 'asphalt', `${id} must be paved asphalt`);
    assert.ok(!/TRACK/i.test(r.name), `${id} should not keep TRACK in name (${r.name})`);
  }
  assert.ok(ground.roads.byId.get('slide-ramp'), 'slide-ramp stays');
  assert.ok(ground.roads.byId.get('sea-cave'), 'sea-cave stays');
});

test('stone surface, step knocks, and ride shake match spec', () => {
  assert.equal(SURFACES.stone.mu, 1.2);
  assert.equal(SURFACES.stone.loose, false);
  assert.equal(SURFACES.stone.wetGrip, 0.72);
  assert.equal(SURFACES.stone.roll, 1.4);
  assert.equal(STEP_TREAD, 0.9);
  assert.equal(stepKnocks(0, 0.89), 0);
  assert.equal(stepKnocks(0, 0.91), 1);
  assert.equal(stepKnocks(0, 9.0), 10);
  assert.ok(BUMPS.steps > 0, 'BUMPS.steps should provide subtle shake');
});

test('walk counts, places, styles, lengths, slopes, mouth angles, savings, and spacing', () => {
  assert.ok(passWalks.length >= 10 && passWalks.length <= 14, `pass steps ${passWalks.length} not in 10..14`);
  assert.ok(townWalks.length >= 14 && townWalks.length <= 20, `town passages ${townWalks.length} not in 14..20`);

  const places = new Map();
  for (const r of townWalks) {
    const p = r.def.walkPlace || '';
    places.set(p, (places.get(p) || 0) + 1);
  }
  for (const area of ['chuo', 'midtown', 'harbor', 'ryumon', 'hanbit', 'hanamachi', 'tala', 'gyoko', 'resort']) {
    const n = places.get(area) || 0;
    assert.ok(n >= 2 && n <= 3, `area ${area} has ${n} town passages (expected 2..3)`);
  }

  const usedStyles = new Set(walks.map((r) => r.def.walkStyle));
  for (const st of WALK_STYLE_LIST) {
    assert.ok(usedStyles.has(st), `style ${st} must be used on the map`);
  }

  // Pass steps rules: 35..150 m, climb 0.10..0.34, ramp <= 0.36, mouths >= 50 deg, saves >= 200 m, >= 400 m apart.
  for (let i = 0; i < passWalks.length; i++) {
    const r = passWalks[i];
    assert.equal(r.surface, 'stone', `${r.id} surface`);
    assert.equal(r.hw, 2.9, `${r.id} hw`);
    assert.equal(r.def.limit, 30, `${r.id} limit`);
    assert.equal(r.def.lines, 'none', `${r.id} lines`);
    assert.ok(r.path.length >= 35 && r.path.length <= 150, `${r.id} length ${r.path.length.toFixed(1)} m`);

    const a = nearestVehicleRoad(r, 0);
    const b = nearestVehicleRoad(r, r.path.length);
    assert.ok(a && a.d < 6, `${r.id} start off road (${a?.d})`);
    assert.ok(b && b.d < 6, `${r.id} end off road (${b?.d})`);
    const climb = Math.abs(b.h - a.h) / r.path.length;
    assert.ok(climb >= 0.10 && climb <= 0.34, `${r.id} climb ${climb.toFixed(3)} not in 0.10..0.34`);
    assert.ok(mouthAngleDeg(r, false, a.road, a.s) >= 50, `${r.id} start mouth angle < 50 deg`);
    assert.ok(mouthAngleDeg(r, true, b.road, b.s) >= 50, `${r.id} end mouth angle < 50 deg`);

    // Driving savings without walks >= 200 m.
    const starts = (net.byRoad.get(a.road.id) || []).map((l) => ({ lane: l, s: net.laneS(l, a.s) }));
    const goals = (net.byRoad.get(b.road.id) || []).map((l) => ({ lane: l, s: net.laneS(l, b.s) }));
    let bestRoad = Infinity;
    for (const st of starts) {
      const rt = net.route(st.lane, st.s, goals, { maxCost: 12000, uturn: 45, walks: false });
      if (rt && rt.cost < bestRoad) bestRoad = rt.cost;
    }
    const saved = bestRoad - r.path.length;
    assert.ok(saved >= 200, `${r.id} saves ${saved.toFixed(0)} m < 200 m`);

    // >= 400 m from every other pass step.
    const mi = r.path.sample(r.path.length * 0.5);
    for (let j = i + 1; j < passWalks.length; j++) {
      const mj = passWalks[j].path.sample(passWalks[j].path.length * 0.5);
      const dist = Math.hypot(mi.x - mj.x, mi.z - mj.z);
      assert.ok(dist >= 400, `${r.id} and ${passWalks[j].id} only ${dist.toFixed(0)} m apart (< 400 m)`);
    }
  }

  // Town passages: 40..140 m, slope <= 0.36, mouths >= 50 deg.
  for (const r of townWalks) {
    assert.equal(r.surface, 'stone', `${r.id} surface`);
    assert.equal(r.hw, 2.9, `${r.id} hw`);
    assert.ok(r.path.length >= 40 && r.path.length <= 140, `${r.id} length ${r.path.length.toFixed(1)} m`);
    const a = nearestVehicleRoad(r, 0);
    const b = nearestVehicleRoad(r, r.path.length);
    assert.ok(a && a.d < 6, `${r.id} start off road (${a?.d})`);
    assert.ok(b && b.d < 6, `${r.id} end off road (${b?.d})`);
    assert.ok(mouthAngleDeg(r, false, a.road, a.s) >= 50, `${r.id} start mouth angle < 50 deg`);
    assert.ok(mouthAngleDeg(r, true, b.road, b.s) >= 50, `${r.id} end mouth angle < 50 deg`);
  }

  // Max ramp slope <= 0.36 on every walk.
  for (const r of walks) {
    let maxG = 0;
    for (let s = 0; s < r.path.length - 2; s += 2) {
      maxG = Math.max(maxG, Math.abs(r.grade(s, Math.min(r.path.length, s + 2))));
    }
    assert.ok(maxG <= 0.365, `${r.id} max ramp slope ${maxG.toFixed(3)} > 0.36`);
  }
});

test('both mouths open, clear way 5.2 m x 4.4 m free of solids, zebra crossings and dropped curbs laid', () => {
  const errs = [];
  const halfClear = WALK_CLEAR.width * 0.5;
  for (const r of walks) {
    const p = r.path;
    for (let s = 0; s <= p.length; s += 2) {
      const at = Math.min(p.length, s);
      const q = p.sample(at);
      const y = r.heightAt(at);
      for (const pt of ground.portals) {
        if (Math.hypot(q.x - pt.x, q.z - pt.z) < PORTAL.clear) {
          errs.push(`${r.id}@s=${at.toFixed(0)} within portal clearance`);
        }
      }
      if (fenceCol.probe(q.x, q.z, 2.2, y + 0.5)) {
        errs.push(`${r.id}@s=${at.toFixed(0)} blocked by perimeter fence`);
        break;
      }
      // Probe full 5.2 m width (radius 0.2 m centers from -2.4 to +2.4 -> covers [-2.6, +2.6]) at heights 0.5 m and 3.8 m.
      for (const lat of [-halfClear + 0.2, 0, halfClear - 0.2]) {
        const px = q.x + q.tz * lat;
        const pz = q.z - q.tx * lat;
        for (const hy of [0.5, WALK_CLEAR.height - 0.3]) {
          const hit = col.probe(px, pz, 0.2, y + hy);
          if (hit) {
            errs.push(`${r.id}@s=${at.toFixed(0)} lat=${lat.toFixed(1)} h=${hy.toFixed(1)} hit solid collider`);
            break;
          }
        }
      }
    }
  }
  assert.equal(errs.length, 0, errs.slice(0, 12).join('; '));

  // Zebra crossings on every non-expressway road a walk meets, and 1.2 m dropped curb where sidewalk exists.
  const markings = placeMarkings(ground.junctions, ground.roads.roads);
  const zebras = markings.filter((m) => m.kind === 'zebra');
  const gaps = walkGaps(ground.roads.roads);
  for (const r of walks) {
    for (const endS of [0, r.path.length]) {
      const m = nearestVehicleRoad(r, endS);
      assert.ok(m, `${r.id} missing mouth road`);
      if (m.road.def.cls !== 'expressway' && m.road.def.cls !== 'ramp') {
        const hasZebra = zebras.some((z) => Math.hypot(z.x - m.x, z.z - m.z) < 16);
        assert.ok(hasZebra, `${r.id} mouth on ${m.road.id} missing zebra crossing`);
      }
      if (m.road.walk > 0) {
        const list = gaps.get(m.road) || [];
        const hasDrop = list.some((g) => g.drop === 1.2 && m.s >= g.a - 4 && m.s <= g.b + 4);
        assert.ok(hasDrop, `${r.id} mouth on ${m.road.id} missing 1.2 m dropped curb`);
      }
    }
  }

  // Every walk clutter item stands within 0.6 m of the 2.9 m edge and breaks when hit.
  assert.ok(walkPlacement.clutter.length >= walks.length * 2, 'mouth bollards placed');
  const clSim = new Clutter(walkPlacement.clutter);
  for (const item of walkPlacement.clutter) {
    assert.ok(CLUTTER[item.kind], `unknown clutter kind ${item.kind}`);
    let bestD = Infinity;
    for (const r of walks) {
      const h = r.path.nearest(item.x, item.z);
      const d = Math.hypot(item.x - h.x, item.z - h.z);
      if (d < bestD) bestD = d;
    }
    assert.ok(bestD >= 2.9 - 0.6 && bestD <= 2.95, `clutter ${item.kind} at d=${bestD.toFixed(2)} m exceeds 0.6 m inside 2.9 m edge`);
  }
  const sampleItem = walkPlacement.clutter[0];
  const broken = clSim.collidePlayer({ x: sampleItem.x, y: sampleItem.y, z: sampleItem.z, vx: 0, vz: 14, speed: 14, yaw: 0 }, CARS[0]);
  assert.ok(broken >= 1 && clSim.parts.length > 0, 'hitting walk clutter should shatter it into flying parts');
});

function driveWalk(walkRoad, spec, down, targetSpeedKmh = 60) {
  const p = walkRoad.path;
  const h0 = walkRoad.heightAt(0);
  const h1 = walkRoad.heightAt(p.length);
  const forward = down ? h1 <= h0 : h1 >= h0;
  const dir = forward ? 1 : -1;
  const sStart = forward ? 2 : p.length - 2;
  const sGoal = forward ? p.length - 3 : 3;
  const st = p.sample(sStart);
  const yaw = Math.atan2(st.tx * dir, st.tz * dir);
  const targetV = targetSpeedKmh / 3.6;
  const s = createVehicleState(spec);
  placeVehicle(s, spec, st.x, st.z, yaw, ground.fn, walkRoad.heightAt(sStart) + 0.4);
  s.vx = st.tx * dir * (down ? targetV : 8);
  s.vz = st.tz * dir * (down ? targetV : 8);
  s.speed = down ? targetV : 8;

  let reached = false;
  let hits = 0;
  let maxAir = 0;
  let curAir = 0;
  let sawSteps = false;
  const maxSteps = 120 * 35;
  for (let k = 0; k < maxSteps; k++) {
    const near = p.nearest(s.x, s.z);
    if (forward ? near.s >= sGoal : near.s <= sGoal) {
      reached = true;
      break;
    }
    const look = clamp(s.speed * 0.32, 4.5, 9);
    const tgt = p.sample(clamp(near.s + dir * look, 0, p.length));
    const err = wrapAngle(Math.atan2(tgt.x - s.x, tgt.z - s.z) - s.yaw);
    const steer = clamp(-err * 2.8, -1, 1);
    const brake = s.speed > targetV + 1.2 ? clamp((s.speed - targetV) * 0.35, 0.15, 0.8) : 0;
    const throttle = s.speed < targetV - 0.5 && brake === 0 ? 1 : 0;
    stepVehicle(s, spec, { throttle, brake, steer, handbrake: 0 }, ground.fn, DT);
    if (s.onSteps) sawSteps = true;
    const impact = col.resolve(s, spec);
    if (impact > 0.2) hits++;
    if (!s.contact) {
      curAir += DT;
      if (curAir > maxAir) maxAir = curAir;
    } else {
      curAir = 0;
    }
    if (s.totaled || s.blown) break;
  }
  return { reached, hits, maxAir, sawSteps, totaled: s.totaled };
}

test('car drives down every walk at 60 km/h and up it without hits; steepest at 100 km/h stays <= 0.4 s airborne', () => {
  const spec = CARS[0];
  const errs = [];
  for (const r of walks) {
    const down = driveWalk(r, spec, true, 60);
    if (!down.reached || down.hits > 0 || down.totaled) {
      errs.push(`${r.id} down 60 km/h failed (reached=${down.reached}, hits=${down.hits}, totaled=${down.totaled})`);
    }
    if (r.walkKind === 'steps' && !down.sawSteps) errs.push(`${r.id} did not set s.onSteps`);
    const up = driveWalk(r, spec, false, 55);
    if (!up.reached || up.hits > 0 || up.totaled) {
      errs.push(`${r.id} up failed (reached=${up.reached}, hits=${up.hits}, totaled=${up.totaled})`);
    }
  }
  assert.equal(errs.length, 0, errs.join('; '));

  // Every pass step (including the steepest) at 100 km/h: airborne <= 0.4 s.
  const airErrs = [];
  const airSummary = [];
  for (const r of passWalks) {
    let g = 0;
    for (let s = 0; s < r.path.length - 2; s += 2) g = Math.max(g, Math.abs(r.grade(s, Math.min(r.path.length, s + 2))));
    const res100 = driveWalk(r, spec, true, 100);
    airSummary.push(`${r.id}:g=${g.toFixed(3)},air=${res100.maxAir.toFixed(3)}s`);
    if (!res100.reached || res100.maxAir > 0.4) {
      airErrs.push(`${r.id} at 100 km/h: reached=${res100.reached}, air=${res100.maxAir.toFixed(3)} s`);
    }
  }
  console.log('pass 100 km/h:', airSummary.join('  '));
  assert.equal(airErrs.length, 0, airErrs.join('; '));
});

test('police route over walks when shorter, Rhino and civilians do not, GPS avoids walks', () => {
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police')), true);
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-fast')), true);
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-muscle')), true);
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-int')), true);
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-heavy')), false);
  assert.equal(canTakeWalk(RIVALS[0]), true);
  const sedan = KIND_BY_ID.get('sedan');
  assert.equal(canTakeWalk(sedan), false);
  assert.equal(mayTake(sedan, passWalks[0].def), false);

  // Every incoming link to a walk has weight 0 and is excluded from GPS lane.links.
  for (const lane of net.lanes) {
    for (const link of [...lane.mids, ...lane.ends]) {
      if (link.lane.road.walkKind && !lane.road.walkKind) {
        assert.equal(link.weight, 0, `link into walk ${link.lane.road.id} must have weight 0`);
      }
    }
    for (const link of lane.links || []) {
      assert.equal(Boolean(link.lane.road.walkKind), false, `GPS lane.links on ${lane.id} must not enter walk ${link.lane.road.id}`);
    }
  }

  // Police cruiser routes over a pass step when shorter; Rhino routes around it; GPS routes around it.
  const w = passWalks[0];
  const a = nearestVehicleRoad(w, 0);
  const b = nearestVehicleRoad(w, w.path.length);
  const startLanes = (net.byRoad.get(a.road.id) || []).map((l) => ({ lane: l, s: Math.max(0, net.laneS(l, a.s) - 30) }));
  const goalLanes = (net.byRoad.get(b.road.id) || []).map((l) => ({ lane: l, s: Math.min(l.length, net.laneS(l, b.s) + 30) }));
  const pair = startLanes.find((st) => {
    const rNo = net.route(st.lane, st.s, goalLanes, { maxCost: 6000, uturn: 45, walks: false });
    const rYes = net.route(st.lane, st.s, goalLanes, { maxCost: 6000, uturn: 45, walks: true });
    return rNo && rYes && rYes.cost < rNo.cost - 100;
  }) || startLanes[0];

  const rNo = net.route(pair.lane, pair.s, goalLanes, { maxCost: 6000, uturn: 45, walks: false });
  const rYes = net.route(pair.lane, pair.s, goalLanes, { maxCost: 6000, uturn: 45, walks: true });
  assert.ok(rNo && rYes && rYes.cost < rNo.cost - 100, `police route via ${w.id} should beat road (${rYes?.cost} vs ${rNo?.cost})`);

  const sim = new TrafficSim(net, { seed: 42, target: 0, rivals: 0, patrols: 0 });
  const qStart = net.sample(pair.lane, pair.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  sim.playerHistory.push({ t: 0, x: qStart.x, y: qStart.y, z: qStart.z, vx: 0, vz: 0, speed: 0, yaw: 0 });
  const cruiser = sim.spawnUnitOn('police', { lane: pair.lane, s: pair.s, speed: 12 });
  cruiser.pursuit = 'chase';
  sim.planRoute(cruiser, goalLanes);
  assert.equal(Boolean((cruiser.plan?.lane || cruiser.end?.lane)?.road.walkKind), true, 'cruiser should plan onto walk');

  const rhino = sim.spawnUnitOn('police-heavy', { lane: pair.lane, s: pair.s, speed: 12 });
  rhino.pursuit = 'chase';
  sim.planRoute(rhino, goalLanes);
  assert.equal(Boolean((rhino.plan?.lane || rhino.end?.lane)?.road.walkKind), false, 'Rhino must not plan onto walk');

  // Civilians never spawn on walks.
  const qMid = w.path.sample(w.path.length * 0.5);
  for (let i = 0; i < 80; i++) {
    const c = sim.spawn({ x: qMid.x, z: qMid.z }, 10, 400);
    if (c) assert.equal(Boolean(c.lane.road.walkKind), false, 'civilian must never spawn on a walk');
  }

  // GPS routeTo never visits a walk road.
  const qB = b.road.path.sample(b.s);
  const gps = routeTo(net, { x: qStart.x, y: qStart.y, z: qStart.z, yaw: Math.atan2(qStart.tx, qStart.tz) }, { x: qB.x, z: qB.z });
  if (gps) {
    for (const [px, pz] of gps.points) {
      const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
      if (ground.roads.query(px, pz, hit, 0)) {
        assert.equal(Boolean(hit.road.walkKind), false, 'GPS route must never enter a walk');
      }
    }
  }
});

test('street racer takes walk shortcut (~1/3 rate, never 2 cars in 1 s) and player on walk is on route', () => {
  // Build a deterministic single-leg mountain route that passes both mouths of a pass step.
  let chosen = null;
  for (const w of passWalks) {
    const a = nearestVehicleRoad(w, 0);
    const b = nearestVehicleRoad(w, w.path.length);
    if (a.road !== b.road) continue;
    const dir = b.s > a.s ? 1 : -1;
    const lane = net.lane(a.road.id, dir, 0);
    if (!lane) continue;
    const sA = net.laneS(lane, a.s);
    const sB = net.laneS(lane, b.s);
    const lo = Math.min(sA, sB);
    const hi = Math.max(sA, sB);
    const fromS = Math.max(0, lo - 120);
    const toS = Math.min(lane.length, hi + 120);
    const leg = { lane, fromS, toS, len: toS - fromS, after: 0, link: null };
    const route = {
      id: 99,
      lanes: [lane],
      legs: [leg],
      length: leg.len,
      points: [],
      finish: { x: 0, z: 0, yaw: 0 },
      roadName: a.road.name,
      startLane: lane,
      startS: fromS,
    };
    const entryLink = lane.mids.find((m) => m.lane.road === w && walkShortcut(route, 0, m));
    if (entryLink) {
      chosen = { w, lane, route, entryLink };
      break;
    }
  }
  assert.ok(chosen, 'should find a mountain road route passing both ends of a pass step');

  // Verify 1/3 selection rate across independent trials.
  let taken = 0;
  const trials = 120;
  for (let i = 0; i < trials; i++) {
    const sim = new TrafficSim(net, { seed: 1000 + i, target: 0, rivals: 0, patrols: 0 });
    const startS = Math.max(0, chosen.entryLink.at - 60);
    const q = net.sample(chosen.lane, startS, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const racer = /** @type {any} */ ({
      id: 1, kind: RIVALS[0], paint: RIVALS[0].paint[0], lane: chosen.lane, s: startS, speed: 24, factor: 1,
      x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * 24, vz: q.tz * 24, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null, changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: 2000, brake: 0, fade: 1,
      race: { id: 99, route: chosen.route, at: 0, place: 1, done: false, count: 2 },
    });
    sim.agents.push(racer);
    sim.maybeRaceWalk(racer);
    if (racer.plan?.lane.road === chosen.w) taken++;
  }
  assert.ok(taken >= 22 && taken <= 60, `racer walk rate ${taken}/${trials} should be near 1/3`);

  // Verify never two cars in one second: two racers 0.3 s apart approaching the walk.
  const sim2 = new TrafficSim(net, { seed: 7, target: 0, rivals: 0, patrols: 0 });
  sim2.rng.next = () => 0.1; // Force both rolls to succeed.
  const mkRacer = (id, sAt) => {
    const q = net.sample(chosen.lane, sAt, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    return /** @type {any} */ ({
      id, kind: RIVALS[0], paint: RIVALS[0].paint[0], lane: chosen.lane, s: sAt, speed: 20, factor: 1,
      x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * 20, vz: q.tz * 20, yawRate: 0,
      ex: 0, ez: 0, cap: Infinity, capUntil: 0, plan: null, end: null, changeDuration: 0, changeTimer: 0,
      mode: 'drive', age: 0, wreckAge: 0, laneHold: 0, duel: false, signal: 0, signalTimer: 0, signalTarget: null,
      nextChange: 0, inertia: 2000, brake: 0, fade: 1,
      race: { id: 99, route: chosen.route, at: 0, place: id, done: false, count: 2 },
    });
  };
  const r1 = mkRacer(1, Math.max(0, chosen.entryLink.at - 40));
  const r2 = mkRacer(2, Math.max(0, chosen.entryLink.at - 46));
  sim2.agents.push(r1, r2);
  sim2.maybeRaceWalk(r1);
  sim2.maybeRaceWalk(r2);
  assert.equal(r1.plan?.lane.road === chosen.w, true, 'first racer should take walk');
  assert.equal(r2.plan?.lane.road === chosen.w, false, 'second racer within 1 s must not take walk');

  // Player driving along the middle of the walk stays on-route in stepPlayer (me.off === 0).
  const races = new StreetRaces(net);
  const wMid = chosen.w.path.sample(chosen.w.path.length * 0.5);
  const on = progressOn(net, chosen.route, { x: wMid.x, z: wMid.z, yaw: Math.atan2(wMid.tx, wMid.tz) }, 0);
  assert.ok(on !== null, 'progressOn must recognize player on a walk shortcut');
  const activeRace = /** @type {any} */ ({
    id: 99, roadName: chosen.route.roadName, route: chosen.route, cars: [], count: 1,
    time: 0, distance: 0, finishOrder: [], placeTimer: 0, patrolAsked: false,
    player: { at: 0, left: chosen.route.length, off: 2.5, place: 1, gap: 0 }, waiting: 0, away: 0,
  });
  races.stepPlayer(0.5, activeRace, { x: wMid.x, z: wMid.z, yaw: Math.atan2(wMid.tx, wMid.tz) });
  assert.ok(activeRace.player && activeRace.player.off === 0, 'stepPlayer must reset off-route timer on a walk');
});

test('all 8 styles and all map walks have finite outward geometry within tri, draw-call, and build budgets', () => {
  assert.ok(walkBuildMs <= 400, `walk build took ${walkBuildMs.toFixed(1)} ms (> 400 ms budget)`);

  const verifyMesh = (label, data, walk) => {
    assert.ok(data.tris > 0, `${label} should emit triangles`);
    assert.ok(data.tris <= WALK_BUDGET.tris, `${label} tris ${data.tris} > ${WALK_BUDGET.tris}`);
    for (let k = 0; k < 3; k++) {
      assert.ok(Number.isFinite(data.bounds.min[k]) && Number.isFinite(data.bounds.max[k]), `${label} non-finite bounds`);
      assert.ok(data.bounds.max[k] >= data.bounds.min[k], `${label} inverted bounds`);
    }
    for (const layer of [data.solid, data.glow]) {
      for (let i = 0; i < layer.pos.length; i++) assert.ok(Number.isFinite(layer.pos[i]), `${label} non-finite pos`);
      for (let i = 0; i < layer.nrm.length; i++) assert.ok(Number.isFinite(layer.nrm[i]), `${label} non-finite nrm`);
      for (let i = 0; i < layer.col.length; i++) assert.ok(Number.isFinite(layer.col[i]), `${label} non-finite col`);
      for (let i = 0; i < layer.uv.length; i++) assert.ok(Number.isFinite(layer.uv[i]), `${label} non-finite uv`);
      const vCount = layer.pos.length / 3;
      for (let i = 0; i < layer.idx.length; i += 3) {
        const a = layer.idx[i];
        const b = layer.idx[i + 1];
        const c = layer.idx[i + 2];
        assert.ok(a < vCount && b < vCount && c < vCount, `${label} index out of range`);
        const ax = layer.pos[a * 3], ay = layer.pos[a * 3 + 1], az = layer.pos[a * 3 + 2];
        const bx = layer.pos[b * 3], by = layer.pos[b * 3 + 1], bz = layer.pos[b * 3 + 2];
        const cx = layer.pos[c * 3], cy = layer.pos[c * 3 + 1], cz = layer.pos[c * 3 + 2];
        const ex = bx - ax, ey = by - ay, ez = bz - az;
        const fx = cx - ax, fy = cy - ay, fz = cz - az;
        const nx = ey * fz - ez * fy;
        const ny = ez * fx - ex * fz;
        const nz = ex * fy - ey * fx;
        const nl = Math.hypot(nx, ny, nz);
        assert.ok(nl > 1e-8, `${label} degenerate triangle`);
        const dot = (nx / nl) * layer.nrm[a * 3] + (ny / nl) * layer.nrm[a * 3 + 1] + (nz / nl) * layer.nrm[a * 3 + 2];
        assert.ok(dot > 0.99, `${label} triangle winding does not match outward normal (dot=${dot})`);
      }
    }
    // Check clear envelope height >= 4.4 m above deck for any solid vertex inside |d| < 2.6 m (above tread height + 0.12 m).
    const pos = data.solid.pos;
    for (let i = 0; i < pos.length; i += 3) {
      const vx = pos[i], vy = pos[i + 1], vz = pos[i + 2];
      let bestS = 0;
      let bestD2 = Infinity;
      for (let j = 0; j + 1 < walk.samples.length; j++) {
        const a = walk.samples[j];
        const b = walk.samples[j + 1];
        const sx = b.x - a.x;
        const sz = b.z - a.z;
        const l2 = sx * sx + sz * sz || 1;
        const t = clamp(((vx - a.x) * sx + (vz - a.z) * sz) / l2, 0, 1);
        const px = a.x + sx * t;
        const pz = a.z + sz * t;
        const d2 = (vx - px) * (vx - px) + (vz - pz) * (vz - pz);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestS = a.s + (b.s - a.s) * t;
        }
      }
      const q = sampleWalk(walk.samples, bestS);
      const lat = Math.abs((vx - q.x) * q.tz - (vz - q.z) * q.tx);
      const relY = vy - q.y;
      if (lat < WALK_CLEAR.width * 0.5 - 0.02 && relY > 0.12 && relY < WALK_CLEAR.height - 0.02) {
        assert.fail(`${label} solid geometry intrudes into clear way at lat=${lat.toFixed(2)} m, relY=${relY.toFixed(2)} m`);
      }
      // Step treads stay within 0.09 m of smooth ramp height.
      if (walk.kind === 'steps' && lat < WALK_CLEAR.width * 0.5 && relY > -0.11 && relY < 0.12) {
        assert.ok(Math.abs(relY) <= 0.092, `${label} tread offset ${relY.toFixed(3)} m exceeds 0.09 m`);
      }
    }
  };

  // Every style via synthetic showcase flight.
  for (const style of WALK_STYLE_LIST) {
    const { walk } = makeSampleWalk(style, 0, 26, 0.22);
    const near = buildWalkMeshData(walk, 'near');
    const coarse = buildWalkMeshData(walk, 'coarse');
    verifyMesh(`sample-${style}-near`, near, walk);
    verifyMesh(`sample-${style}-coarse`, coarse, walk);
    assert.ok(coarse.tris < near.tris, `sample-${style} coarse (${coarse.tris}) should be simpler than near (${near.tris})`);
  }

  // Every walk on the Kuroshio map.
  let maxTris = 0;
  for (const { walk, near, coarse } of builtMeshes) {
    verifyMesh(`${walk.id}-near`, near, walk);
    verifyMesh(`${walk.id}-coarse`, coarse, walk);
    if (near.tris > maxTris) maxTris = near.tris;
  }
  assert.ok(maxTris <= WALK_BUDGET.tris, `max near tris ${maxTris} > ${WALK_BUDGET.tris}`);

  // Draw calls in any 70 deg camera view (testing every walk midpoint looking in 8 compass directions) <= 6.
  const cellMeta = [...walkPlacement.cells.entries()].map(([key, list]) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let hasGlow = false;
    for (const w of list) {
      const m = builtMeshes.find((e) => e.walk === w);
      if (m.near.glow.tris > 0) hasGlow = true;
      minX = Math.min(minX, m.near.bounds.min[0]);
      maxX = Math.max(maxX, m.near.bounds.max[0]);
      minZ = Math.min(minZ, m.near.bounds.min[2]);
      maxZ = Math.max(maxZ, m.near.bounds.max[2]);
    }
    return { key, cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5, rad: Math.hypot(maxX - minX, maxZ - minZ) * 0.5, hasGlow };
  });
  let worstCalls = 0;
  const halfFov = (38 * Math.PI) / 180;
  for (const w of walkPlacement.walks) {
    for (let dirIdx = 0; dirIdx < 8; dirIdx++) {
      const yaw = (dirIdx * Math.PI) / 4;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      let calls = 0;
      for (const c of cellMeta) {
        const dx = c.cx - w.mid.x;
        const dz = c.cz - w.mid.z;
        const dist = Math.hypot(dx, dz);
        const lod = walkCellLod(dist, c.rad);
        if (lod === 'hide') continue;
        if (dist > c.rad) {
          const along = dx * fx + dz * fz;
          const ang = Math.atan2(Math.abs(dx * fz - dz * fx), Math.max(1e-3, along));
          const span = Math.asin(Math.min(1, c.rad / dist));
          if (along < -c.rad || ang - span > halfFov) continue;
        }
        calls += lod === 'near' ? (c.hasGlow ? 2 : 1) : 1;
      }
      if (calls > worstCalls) worstCalls = calls;
    }
  }
  assert.ok(worstCalls <= WALK_BUDGET.drawCalls, `worst view draw calls ${worstCalls} > ${WALK_BUDGET.drawCalls}`);
  console.log(`walks=${walks.length} (pass=${passWalks.length}, town=${townWalks.length}), maxTris=${maxTris}, worstViewCalls=${worstCalls}, buildMs=${walkBuildMs.toFixed(1)}`);
});
