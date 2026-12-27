import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drive, ground, run, toasts } from './drive-rig.mjs';

const { FALLS, RIVERS } = await import('../src/world/layout.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Waters, buildWaters, fallArc, fallWallProfile, ribbonChecksum } = await import('../src/world/waters.js');
const { packMap, unpackMap } = await import('../src/world/world-cache.js');
const { createVehicleState, placeVehicle, stepVehicle, DT } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { SURFACES } = await import('../src/vehicles/surfaces.js');
const { KINDS } = await import('../src/traffic/kinds.js');
const { UNIT_BY_ID, mayTake } = await import('../src/police/units.js');
const { fallHeard, waterfallLoop } = await import('../src/audio/water-samples.js');

const scatter = scatterWorld(ground);
const waters = ground.waters;

/** Exact pre-refactor okuyama.js ribbon algorithm for regression checking. */
function legacyRibbon(hf, river) {
  const PIECE = 7;
  const BANK = 20;
  const points = [];
  const pts = river.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah, aw] = pts[i];
    const [bx, bz, bh, bw] = pts[i + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / PIECE);
    const fall = (ah - bh) / Math.hypot(bx - ax, bz - az);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n;
      points.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, y: ah + (bh - ah) * t, nx: 0, nz: 0, half: [aw + (bw - aw) * t, 0], fall });
    }
  }
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 2)];
    const b = points[Math.min(points.length - 1, i + 2)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.nx = (b.z - a.z) / l;
    p.nz = -(b.x - a.x) / l;
    const bed = p.half[0];
    p.half = [-1, 1].map((side) => {
      let d = bed;
      while (d < bed + BANK && hf.at(p.x + p.nx * d * side, p.z + p.nz * d * side) < p.y + 0.15) d++;
      return d;
    });
  });
  return { points };
}

test('OKU RIVER and its pond keep the exact same point count and checksum', (t) => {
  for (const id of ['okugawa', 'oku-pond']) {
    const def = RIVERS.find((r) => r.id === id);
    const expected = legacyRibbon(ground.hf, def);
    const actual = waters.rivers.find((r) => r.id === id);
    assert.ok(actual, `${id} missing`);
    assert.equal(actual.points.length, expected.points.length, `${id} point count`);
    assert.equal(ribbonChecksum(actual), ribbonChecksum(expected), `${id} checksum`);
    t.diagnostic(`${id}: ${actual.points.length} pts, checksum ${ribbonChecksum(actual)}`);
  }
  const taki = waters.rivers.find((r) => r.id === 'taki-river');
  assert.ok(taki, 'taki-river missing');
  t.diagnostic(`taki-river: ${taki.points.length} pts, checksum ${ribbonChecksum(taki)}`);
});

test('every river never rises along its course', () => {
  for (const w of waters.rivers) {
    for (let i = 1; i < w.points.length; i++) {
      assert.ok(
        w.points[i].y <= w.points[i - 1].y + 1e-6,
        `${w.id} rises at ${i}: ${w.points[i - 1].y} -> ${w.points[i].y}`,
      );
    }
  }
});

test('TAKI FALLS top and foot lie on the land, and strands clear the undercut wall', (t) => {
  const fall = waters.falls.find((f) => f.id === 'taki-falls');
  assert.ok(fall && FALLS.length > 0, 'taki-falls missing');
  const lipBehindX = fall.x - fall.fx * 8;
  const lipBehindZ = fall.z - fall.fz * 8;
  const lipH = ground.hf.at(lipBehindX, lipBehindZ);
  const poolH = ground.hf.at(fall.poolX, fall.poolZ);
  const riverTris = waters.rivers.reduce((sum, w) => sum + (w.points.length - 1) * 4, 0);
  const fallTris = waters.falls.reduce((sum, f) => sum + 224 + f.strands * 14 * 4 + 72 + 32, 0);
  t.diagnostic(`taki-falls lip=${lipH.toFixed(2)} (top=${fall.top}), pool=${poolH.toFixed(2)} (foot=${fall.foot}), pool=(${fall.poolX.toFixed(1)}, ${fall.poolZ.toFixed(1)})`);
  t.diagnostic(`water mesh tris: rivers=${riverTris}, falls=${fallTris}, total=${riverTris + fallTris}`);
  assert.ok(Math.abs(lipH - fall.top) < 3.5, `lip height ${lipH} vs top ${fall.top}`);
  assert.ok(poolH < fall.foot - 0.3, `pool bed ${poolH} not below foot ${fall.foot}`);
  assert.ok(fall.strands >= 3 && fall.strands <= 7, `strands ${fall.strands}`);
  const profile = fallWallProfile(fall);
  for (let s = 0; s < fall.strands; s++) {
    const arc = fallArc(fall, s, 12);
    assert.ok(Math.abs(arc[0].y - fall.top) < 0.01);
    assert.ok(arc[arc.length - 1].y <= fall.foot);
    for (let i = 1; i < arc.length; i++) {
      assert.ok(arc[i].y <= arc[i - 1].y, `strand ${s} rises`);
    }
    const mid = arc[Math.floor(arc.length / 2)];
    const fwd = (mid.x - fall.x) * fall.fx + (mid.z - fall.z) * fall.fz;
    assert.ok(fwd > profile.steps[2].z + 2, `strand ${s} clears undercut`);
  }
});

test('every river point is clear of roads (unless bridged or forded), lots, houses, trees, lamps, and poles', () => {
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  for (const w of waters.rivers) {
    for (const p of w.points) {
      assert.ok(ground.hf.at(p.x, p.z) < p.y - 0.3, `${w.id} dry at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
      for (const pad of ground.flats) {
        const dx = p.x - pad.cx;
        const dz = p.z - pad.cz;
        const inPad = Math.abs(dx * pad.ux + dz * pad.uz) < pad.hw && Math.abs(dx * pad.vx + dz * pad.vz) < pad.hd;
        assert.ok(!inPad, `${w.id} enters pad ${pad.id}`);
      }
      if (ground.roads.query(p.x, p.z, hit, 0, -Infinity, p.y + 0.5)) {
        const dh = hit.h - p.y;
        const ok = hit.road.def.ford || dh > 0.5;
        assert.ok(ok, `${w.id} hits road ${hit.road.id} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} (dh=${dh.toFixed(2)})`);
      }
    }
  }
  for (const b of scatter.buildings) {
    assert.ok(!waters.covers(b.x, b.z), `building ${b.kind} in water at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
  }
  assert.equal(scatter.trees.filter((tr) => waters.covers(tr.x, tr.z)).length, 0, 'tree in water');
  assert.equal(scatter.lamps.filter((lm) => {
    const onDeck = ground.roads.query(lm.x, lm.z, hit, 1, -Infinity, lm.y + 0.5) && (hit.lift || 0) > 0.6;
    return !onDeck && waters.covers(lm.x, lm.z);
  }).length, 0, 'lamp in water');
  assert.equal(scatter.poles.poles.filter((pl) => waters.covers(pl.x, pl.z)).length, 0, 'pole in water');
});

test('lakes with their own level and world-cache prototype restore work', () => {
  const flatHf = { at: (x, z) => (x < 10 ? 41.6 : 40.5) };
  const custom = buildWaters(flatHf, {
    lakes: [
      { id: 'disc', level: 42, x: 0, z: 0, r: 30, beach: true },
      { id: 'poly', level: 55, polygon: [[100, 100], [140, 100], [140, 140], [100, 140]] },
    ],
  });
  assert.equal(custom.levelAt(0, 0), 42);
  assert.equal(custom.surfaceAt(0, 0, 41.6), 'ford');
  assert.equal(custom.surfaceAt(0, 0, 40.5), 'water');
  assert.equal(custom.levelAt(120, 120), 55);
  assert.equal(custom.levelAt(200, 200), -Infinity);

  const packed = packMap(ground, scatter);
  const unpacked = unpackMap(packed);
  assert.ok(unpacked.ground.waters instanceof Waters);
  assert.equal(unpacked.ground.waterLevelAt(-2750, -2582), 149);
});

test('waterfall audio uses shaped noise with heardAt falloff whole within 30 m and silent at 250 m', () => {
  const buf = waterfallLoop(22050, 91, 1.0);
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    assert.ok(Number.isFinite(buf[i]));
    sum += buf[i] * buf[i];
    peak = Math.max(peak, Math.abs(buf[i]));
  }
  assert.ok(Math.sqrt(sum / buf.length) > 0.05 && peak <= 0.95);
  assert.equal(fallHeard(0).gain, 1);
  assert.equal(fallHeard(30).gain, 1);
  assert.ok(fallHeard(120).gain > 0 && fallHeard(120).gain < 1);
  assert.ok(fallHeard(240).gain > 0);
  assert.equal(fallHeard(250).gain, 0);
  assert.equal(fallHeard(300).gain, 0);
});

test('OKU RIVER ford surface, 25 m/s limit, wet brakes at 60 % for 3 s, and civilian exclusion', () => {
  assert.equal(SURFACES.ford.mu, 0.55);
  const fordHit = ground.at(-2750, -2582);
  assert.equal(fordHit.surface, 'ford', `expected ford, got ${fordHit.surface} at bed ${fordHit.h}`);
  assert.ok(Math.abs(ground.waterLevelAt(-2750, -2582) - 149) < 0.2);

  const spec = CARS[0];
  const flat = (_x, z) => ({ h: 0, surface: z >= 10 && z <= 70 ? 'ford' : 'asphalt' });
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  s.vz = 34;
  s.speed = 34;
  let crossedFord = false;
  let maxFordSpeed = 0;
  for (let i = 0; i < 600; i++) {
    stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, flat, DT);
    if (s.surfFront === 'ford') {
      crossedFord = true;
      if (s.z > 25 && s.z < 65) maxFordSpeed = Math.max(maxFordSpeed, s.speed);
    }
    if (crossedFord && s.z > 75 && s.surfFront === 'asphalt' && s.surfRear === 'asphalt') break;
  }
  assert.ok(crossedFord && s.z > 70, `car exited ford at z=${s.z.toFixed(1)}`);
  assert.ok(maxFordSpeed <= 25.05, `speed in ford ${maxFordSpeed.toFixed(2)} m/s`);
  assert.ok(s.wetBrakes > 2.4 && s.wetBrakes <= 3, `wetBrakes=${s.wetBrakes}`);

  const dry = createVehicleState(spec);
  const wet = createVehicleState(spec);
  const dryFlat = () => ({ h: 0, surface: 'asphalt' });
  placeVehicle(dry, spec, 0, 0, 0, dryFlat);
  placeVehicle(wet, spec, 0, 0, 0, dryFlat);
  dry.vz = wet.vz = 20;
  dry.speed = wet.speed = 20;
  wet.wetBrakes = 3;
  stepVehicle(dry, spec, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, dryFlat, DT);
  stepVehicle(wet, spec, { throttle: 0, brake: 1, steer: 0, handbrake: 0 }, dryFlat, DT);
  assert.ok(Math.abs(wet.aLong / dry.aLong - 0.6) < 0.08, `brake ratio ${(wet.aLong / dry.aLong).toFixed(3)}`);

  for (let i = 0; i < 365; i++) {
    stepVehicle(wet, spec, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }, dryFlat, DT);
  }
  assert.equal(wet.wetBrakes, 0);

  const civil = KINDS.find((k) => !k.id.startsWith('rv-') && !k.id.startsWith('police'));
  assert.equal(mayTake(civil, { ford: true }), false);
  assert.equal(mayTake(UNIT_BY_ID.get('police'), { ford: true }), true);
});

test('a car in deep water high in the mountains is put back on the road', () => {
  drive.start(CARS[0], 0);
  toasts.length = 0;
  const hit = ground.at(-2540, -2556);
  assert.equal(hit.surface, 'water', `expected deep water, got ${hit.surface}`);
  const waterTop = ground.waterLevelAt(-2540, -2556);
  assert.ok(waterTop > 150 && hit.h < waterTop - 0.9, `top=${waterTop}, bed=${hit.h}`);

  drive.car.place(-2540, -2556, 0, drive.ground);
  run(0.2);
  assert.ok(toasts.some((m) => m.includes('PULLED OUT OF THE WATER')), `toasts: ${toasts.join(', ')}`);
  assert.notEqual(drive.car.state.surfFront, 'water');
  assert.ok(drive.car.state.y > 150, `rescued y=${drive.car.state.y}`);
});
