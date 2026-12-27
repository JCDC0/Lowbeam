import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drive, ground, run, toasts } from './drive-rig.mjs';

const { FALLS, RIVERS } = await import('../src/world/layout.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Waters, buildWaters, ribbonChecksum } = await import('../src/world/waters.js');
const { WatersView } = await import('../src/world/build-waters.js');
const { LightGrid } = await import('../src/render/bake.js');
const { TREE_REACH, TREE_TALL } = await import('../src/world/forest.js');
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

function rayHitsOrientedBox(ox, oy, oz, dx, dy, dz, b) {
  const cos = Math.cos(b.yaw);
  const sin = Math.sin(b.yaw);
  const rx = ox - b.x;
  const rz = oz - b.z;
  const loX = rx * cos - rz * sin;
  const loZ = rx * sin + rz * cos;
  const ldX = dx * cos - dz * sin;
  const ldZ = dx * sin + dz * cos;
  const hx = b.hx ?? b.w * 0.5;
  const hz = b.hz ?? b.d * 0.5;
  const y0 = b.y0 ?? (b.y - (b.plinth || 0));
  const y1 = b.y1 ?? (b.y + b.h);
  let tMin = 0;
  let tMax = 1;
  const slab = (p0, pd, mn, mx) => {
    if (Math.abs(pd) < 1e-8) return p0 >= mn && p0 <= mx;
    let a = (mn - p0) / pd;
    let c = (mx - p0) / pd;
    if (a > c) {
      const tmp = a;
      a = c;
      c = tmp;
    }
    tMin = Math.max(tMin, a);
    tMax = Math.min(tMax, c);
    return tMin <= tMax;
  };
  if (!slab(loX, ldX, -hx, hx)) return false;
  if (!slab(oy, dy, y0, y1)) return false;
  if (!slab(loZ, ldZ, -hz, hz)) return false;
  return tMax > 0.02 && tMin < 0.98;
}

function rayHitsTree(ox, oy, oz, dx, dy, dz, tr) {
  const tall = TREE_TALL[tr.kind] * tr.s;
  const reach = TREE_REACH[tr.kind] * tr.s;
  const cx = tr.x - ox;
  const cz = tr.z - oz;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-8) return false;
  const t = Math.max(0.02, Math.min(0.98, (cx * dx + cz * dz) / len2));
  const px = ox + dx * t;
  const py = oy + dy * t;
  const pz = oz + dz * t;
  if (py < tr.y || py > tr.y + tall) return false;
  const hFrac = (py - tr.y) / tall;
  const rAt = hFrac < 0.25 ? Math.max(0.45, reach * 0.35) : reach * (1 - 0.35 * (hFrac - 0.25));
  return Math.hypot(px - tr.x, pz - tr.z) < rAt;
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
  const stream = waters.rivers.find((r) => r.id === 'taki-stream');
  const taki = waters.rivers.find((r) => r.id === 'taki-river');
  const tarn = waters.lakes.find((l) => l.id === 'taki-tarn');
  assert.ok(stream, 'taki-stream missing');
  assert.ok(taki, 'taki-river missing');
  assert.ok(tarn, 'taki-tarn missing');
  assert.ok(Math.hypot(taki.points[0].x + 2421, taki.points[0].z + 381) > 100, 'old taki-river still at -2421');
  t.diagnostic(`taki-stream: ${stream.points.length} pts, start=(${stream.points[0].x.toFixed(1)}, ${stream.points[0].z.toFixed(1)}, y=${stream.points[0].y.toFixed(1)})`);
  t.diagnostic(`taki-river: ${taki.points.length} pts, start=(${taki.points[0].x.toFixed(1)}, ${taki.points[0].z.toFixed(1)}, y=${taki.points[0].y.toFixed(1)}), end=(${taki.points.at(-1).x.toFixed(1)}, ${taki.points.at(-1).z.toFixed(1)}, y=${taki.points.at(-1).y.toFixed(1)})`);
  t.diagnostic(`taki-tarn: level=${tarn.level}, center=(${tarn.x}, ${tarn.z}), verts=${tarn.polygon?.length ?? 0}`);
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

test('TAKI FALLS: its columns stand in the ground and off the road, its pool, arches and parapets', (t) => {
  const fall = waters.falls.find((f) => f.id === 'taki-falls');
  assert.ok(fall && FALLS.length > 0, 'taki-falls missing');
  assert.ok(Math.hypot(fall.x + 2422, fall.z + 381) > 100, 'old taki-falls still at -2422');

  const drop = fall.top - fall.foot;
  assert.ok(drop > 38, `lip ${fall.top} minus pool ${fall.foot} = ${drop.toFixed(2)} <= 38`);

  const sora0 = ground.roads.byId.get('sora');
  assert.ok(fall.columns.length > 200, `${fall.columns.length} columns`);
  for (const k of fall.columns) {
    const h = sora0.path.nearest(k.x, k.z);
    assert.ok(Math.hypot(h.x - k.x, h.z - k.z) > sora0.hw + 6, `a column by the road at ${k.x.toFixed(0)}, ${k.z.toFixed(0)}`);
    assert.ok(k.y0 < ground.hf.at(k.x, k.z), `a column hangs in the air at ${k.x.toFixed(0)}, ${k.z.toFixed(0)}`);
  }
  const poolH = ground.hf.at(fall.poolX, fall.poolZ);
  assert.ok(poolH < fall.foot - 0.3, `pool bed ${poolH.toFixed(2)} not below foot ${fall.foot}`);
  assert.equal(fall.boulders.length, 14, 'expected 14 pool boulders');
  for (const k of [...fall.columns, ...fall.boulders]) assert.ok(scatter.circles.some((q) => q.x === k.x && q.z === k.z), 'rock one drives through');
  for (const b of fall.boulders) assert.ok(b.sx >= 0.6 && b.sx <= 2.4, `boulder size ${b.sx}`);

  assert.equal(fall.arches.length, 2, 'expected 2 culvert arches');
  for (const arch of fall.arches) {
    assert.equal(arch.width, 4);
    assert.equal(arch.height, 2.6);
  }

  const sora = ground.roads.byId.get('sora');
  assert.equal(fall.parapets.length, 2, 'expected 2 parapets');
  for (const p of fall.parapets) {
    const near = sora.path.nearest(p.x, p.z);
    const dx = p.x - near.x;
    const dz = p.z - near.z;
    const dist = Math.hypot(dx, dz);
    const hw = sora.hwAt(near.s);
    assert.ok(dist - p.hx > hw, `parapet encroaches carriageway: dist=${dist.toFixed(2)}, hx=${p.hx}, hw=${hw.toFixed(2)}`);
    assert.ok(Math.abs(p.hz * 2 - 12) < 0.05, `parapet length ${p.hz * 2}`);
    assert.ok(Math.abs(p.y1 - sora.heightAt(near.s) - 0.9) < 0.25, `parapet height ${(p.y1 - sora.heightAt(near.s)).toFixed(2)}`);
    const solidMatch = scatter.boxes.find((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.1 && Math.abs(b.hz - p.hz) < 0.05);
    assert.ok(solidMatch, 'parapet box missing from scatter.boxes');
  }

  const pit = ground.lots.find((pad) => pad.id === 'pit-sora-5');
  assert.ok(pit, 'pit-sora-5 missing from ground.lots');
  let minPitDist = Infinity;
  const checkPit = (x, z) => {
    const dx = x - pit.cx;
    const dz = z - pit.cz;
    const u = Math.max(0, Math.abs(dx * pit.ux + dz * pit.uz) - pit.hw);
    const v = Math.max(0, Math.abs(dx * pit.vx + dz * pit.vz) - pit.hd);
    const d = Math.hypot(u, v);
    if (d < minPitDist) minPitDist = d;
  };
  for (const [x, z] of fall.poolPolygon) checkPit(x, z);
  for (const arch of fall.arches) checkPit(arch.x, arch.z);
  for (const k of fall.columns) checkPit(k.x, k.z);
  assert.ok(minPitDist >= 25, `pit-sora-5 clearance ${minPitDist.toFixed(2)} < 25`);

  const floods = scatter.lights.filter((l) => fall.floodLights.some((fl) => Math.hypot(fl.x - l.x, fl.z - l.z) < 0.01 && Math.abs(fl.y - l.y) < 0.01));
  assert.equal(floods.length, 2, 'expected 2 flood lamps in scatter.lights');
  const warm = floods.some((l) => l.c[0] > l.c[2]);
  const cold = floods.some((l) => l.c[2] > l.c[0]);
  assert.ok(warm && cold, 'expected one warm and one cold white flood lamp');

  t.diagnostic(`taki-falls drop=${drop.toFixed(2)} m, poolBed=${poolH.toFixed(2)}, pit-sora-5 clear=${minPitDist.toFixed(1)} m`);
});

test('driver sightline from sora at s 2200, 2260, and 2500 sees at least 70% of both steps, and wedge stays clear', (t) => {
  const fall = waters.falls.find((f) => f.id === 'taki-falls');
  const sora = ground.roads.byId.get('sora');
  const targets = [];
  for (const st of fall.steps) {
    for (let iu = 0; iu < 5; iu++) {
      const u = -st.width * 0.42 + (st.width * 0.84 * iu) / 4;
      for (let iy = 0; iy < 3; iy++) {
        const f = 0.15 + (0.7 * iy) / 2;
        const y = st.yLip - (st.yLip - st.yFoot) * f;
        const d = st.dLip - (st.dLip - st.dFoot) * f;
        targets.push({
          step: st.id,
          x: fall.roadX + fall.tx * u + fall.lx * d,
          y,
          z: fall.roadZ + fall.tz * u + fall.lz * d,
        });
      }
    }
  }

  const nearTrees = scatter.trees.filter((tr) => Math.hypot(tr.x - fall.roadX, tr.z - fall.roadZ) < 280);
  const nearBldgs = scatter.buildings.filter((b) => b.kind !== 'parking' && b.kind !== 'garden' && Math.hypot(b.x - fall.roadX, b.z - fall.roadZ) < 280);

  for (const tr of nearTrees) {
    assert.ok(!waters.inSightWedge(tr.x, tr.z), `tree inside sight wedge at (${tr.x.toFixed(1)}, ${tr.z.toFixed(1)})`);
  }
  for (const st of scatter.fences.steps) {
    const mx = (st.ax + st.bx) * 0.5;
    const mz = (st.az + st.bz) * 0.5;
    assert.ok(!waters.inSightWedge(mx, mz), `fence step inside sight wedge at (${mx.toFixed(1)}, ${mz.toFixed(1)})`);
  }
  for (const gd of scatter.guides) {
    assert.ok(!waters.inSightWedge(gd.px, gd.pz), `guide sign inside sight wedge at (${gd.px.toFixed(1)}, ${gd.pz.toFixed(1)})`);
  }
  for (const bd of scatter.okuyama?.boards || []) {
    assert.ok(!waters.inSightWedge(bd.x, bd.z), `okuyama board inside sight wedge at (${bd.x.toFixed(1)}, ${bd.z.toFixed(1)})`);
  }

  for (const s of [2200, 2260, 2500]) {
    const q = sora.path.sample(s);
    const ox = q.x;
    const oz = q.z;
    const oy = sora.heightAt(s) + 1.2;
    let seen = 0;
    let blockTerrain = 0;
    let blockTree = 0;
    let blockBldg = 0;
    const notes = [];
    for (const tg of targets) {
      const dx = tg.x - ox;
      const dy = tg.y - oy;
      const dz = tg.z - oz;
      const dist = Math.hypot(dx, dz);
      let hit = '';
      const steps = Math.max(20, Math.ceil(dist / 3));
      for (let i = 2; i < steps - 2; i++) {
        const u = i / steps;
        const px = ox + dx * u;
        const py = oy + dy * u;
        const pz = oz + dz * u;
        const gh = ground.hf.at(px, pz);
        if (gh > py + 0.15) {
          hit = 'terrain';
          if (notes.length < 4) notes.push(`terrain(${px.toFixed(0)},${pz.toFixed(0)} h=${gh.toFixed(1)}>${py.toFixed(1)})`);
          break;
        }
      }
      if (!hit) {
        for (const tr of nearTrees) {
          if (rayHitsTree(ox, oy, oz, dx, dy, dz, tr)) {
            hit = 'tree';
            if (notes.length < 4) notes.push(`tree(${tr.x.toFixed(0)},${tr.z.toFixed(0)} h=${(tr.y + TREE_TALL[tr.kind] * tr.s).toFixed(1)})`);
            break;
          }
        }
      }
      if (!hit) {
        for (const b of nearBldgs) {
          if (rayHitsOrientedBox(ox, oy, oz, dx, dy, dz, b)) {
            hit = 'building';
            if (notes.length < 4) notes.push(`bldg(${b.kind} ${b.x.toFixed(0)},${b.z.toFixed(0)})`);
            break;
          }
        }
      }
      if (!hit) seen++;
      else if (hit === 'terrain') blockTerrain++;
      else if (hit === 'tree') blockTree++;
      else blockBldg++;
    }
    const pct = (seen / targets.length) * 100;
    t.diagnostic(`sora s=${s}: ${seen}/${targets.length} seen (${pct.toFixed(1)}%), blocked terrain=${blockTerrain} tree=${blockTree} bldg=${blockBldg}`);
    assert.ok(pct >= 70, `sora s=${s} only sees ${pct.toFixed(1)}% (terrain=${blockTerrain}, tree=${blockTree}, bldg=${blockBldg}; ${notes.join(', ')})`);
  }
});

test('WatersView budget, road mist cap, river stones, and reeds meet limits', (t) => {
  const fall = waters.falls.find((f) => f.id === 'taki-falls');
  const view = new WatersView(waters, new LightGrid(scatter.lights));
  t.diagnostic(`fallTriangles=${view.stats.fallTriangles}, fallDrawCalls=${view.stats.fallDrawCalls}, riverStones=${waters.riverStones.length}, riverReeds=${waters.riverReeds.length}`);
  assert.ok(view.stats.fallTriangles < 14000, `fallTriangles ${view.stats.fallTriangles} >= 14000`);
  assert.ok(view.stats.fallDrawCalls <= 8, `fallDrawCalls ${view.stats.fallDrawCalls} > 8`);

  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  cam.position.set(fall.roadX, fall.roadY + 2, fall.roadZ);
  const look = { lightDir: new THREE.Vector3(0, 1, 0), keyColor: new THREE.Color(1, 1, 1) };
  for (let i = 0; i < 120; i++) {
    view.step(0.1);
    view.update(cam, look);
    assert.ok(view.roadMistCount <= 6, `roadMistCount ${view.roadMistCount} > 6 at step ${i}`);
  }

  assert.ok(waters.riverStones.length > 0, 'expected river bank stones');
  for (const st of waters.riverStones) {
    assert.ok(st.sx >= 0.3 && st.sx <= 1.1, `river stone size ${st.sx}`);
  }
  assert.ok(waters.riverReeds.length > 0, 'expected river bank reeds');
  for (const rd of waters.riverReeds) {
    assert.ok(rd.y < 250.8, `reed above 250 m at y=${rd.y.toFixed(1)}`);
    assert.ok(rd.kind === 'pampas' || rd.kind === 'tuft', `unexpected reed kind ${rd.kind}`);
  }
  const inGreenery = scatter.greenery.filter((g) => g.kind === 'pampas' || g.kind === 'tuft').length;
  assert.ok(inGreenery >= waters.riverReeds.length, 'river reeds missing from scatter.greenery');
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
      if (ground.roads.query(p.x, p.z, hit, 0, -Infinity, Infinity) && !hit.road.def.ford) {
        const bed = ground.hf.at(p.x, p.z);
        assert.ok(bed < p.y - 0.3, `${w.id} bed ${bed.toFixed(2)} not below water ${p.y.toFixed(2)} under deck ${hit.road.id}`);
      }
    }
  }
  for (const c of ground.riverBridges) {
    for (const sp of c.spans) {
      const road = ground.roads.byId.get(sp.roadId);
      const q = road.path.sample(sp.sMid);
      const bed = ground.hf.at(q.x, q.z);
      assert.ok(bed < sp.level - 0.25, `${c.id} bed ${bed.toFixed(2)} raised above water ${sp.level.toFixed(2)} under ${sp.roadId}`);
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
  assert.equal(scatter.vending.filter((vm) => waters.covers(vm.x, vm.z)).length, 0, 'vending in water');
  assert.equal(scatter.clutter.filter((cl) => waters.covers(cl.x, cl.z)).length, 0, 'clutter in water');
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
  assert.equal(mayTake(UNIT_BY_ID.get('police'), { ford: true }), false);
  assert.equal(mayTake(UNIT_BY_ID.get('police-heavy'), { ford: true }), true);
  assert.equal(mayTake(UNIT_BY_ID.get('police-muscle'), { ford: true }), true);
  assert.equal(mayTake(UNIT_BY_ID.get('police-int'), { ford: true }), true);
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
