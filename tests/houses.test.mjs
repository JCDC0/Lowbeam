import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground, padDistance } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { WATER_LEVEL, WORLD_HALF, cityStyle } = await import('../src/world/layout.js');
const { SKIRT } = await import('../src/world/roads.js');
const { FENCE_HEIGHT } = await import('../src/world/fences.js');
const { BUILDING_TRIS, buildBuilding, buildBuildingSplit } = await import('../src/world/props.js');
const { isHome } = await import('../src/world/homes.js');
const { BLOCK_PLANS, TOWER_PLANS, buildingPlanKind, edgeNormal, inKernel, makePlan, planCenter, ringArea } = await import('../src/world/building-plans.js');

const t0 = performance.now();
const ground = new Ground();
const tG = performance.now();
const world = scatterWorld(ground);
const tS = performance.now();
console.log(`houses build: ground ${((tG - t0) / 1000).toFixed(2)}s, scatter ${((tS - tG) / 1000).toFixed(2)}s, buildings=${world.buildings.length}, boxes=${world.boxes.length}`);

const NO_DOOR = new Set(['parking', 'garden', 'yard']);
const NEW_KINDS = new Set(['garden', 'store', 'yard']);
const FLAT_KINDS = new Set(['parking', 'garden', 'yard']);
const BCELL = 48;

const bldgGrid = new Map();
for (const b of world.buildings) {
  const k = `${Math.floor(b.x / BCELL)},${Math.floor(b.z / BCELL)}`;
  let list = bldgGrid.get(k);
  if (!list) bldgGrid.set(k, (list = []));
  list.push(b);
}

/** @param {any} a @param {any} b */
function overlaps(a, b) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2) return false;
  for (const box of [a, b]) {
    const bc = Math.cos(box.yaw);
    const bs = Math.sin(box.yaw);
    for (const [ux, uz] of [[bc, -bs], [bs, bc]]) {
      const ca = Math.cos(a.yaw);
      const sa = Math.sin(a.yaw);
      const cb = Math.cos(b.yaw);
      const sb = Math.sin(b.yaw);
      const pA = a.x * ux + a.z * uz;
      const rA = Math.abs((a.w / 2) * (ca * ux - sa * uz)) + Math.abs((a.d / 2) * (sa * ux + ca * uz));
      const pB = b.x * ux + b.z * uz;
      const rB = Math.abs((b.w / 2) * (cb * ux - sb * uz)) + Math.abs((b.d / 2) * (sb * ux + cb * uz));
      if (pA + rA <= pB - rB + 0.05 || pB + rB <= pA - rA + 0.05) return false;
    }
  }
  return true;
}

test('no door sits behind a solid fence kind, and gates keep drawn sight height', () => {
  const steps = world.fences.steps;
  const fenceBoxStart = world.boxes.length - steps.length;
  const FCELL = 16;
  const grid = new Map();
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const k = `${Math.floor((st.ax + st.bx) * 0.5 / FCELL)},${Math.floor((st.az + st.bz) * 0.5 / FCELL)}`;
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(i);
  }
  const blocked = [];
  let gates = 0;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    if (st.kind !== 'gate') continue;
    gates++;
    const yMid = (st.ay + st.by) * 0.5;
    assert.ok(Math.abs(world.boxes[fenceBoxStart + i].sight - (yMid + FENCE_HEIGHT.gate)) < 1e-4, 'gate sight matches drawn height');
  }
  for (const b of world.buildings) {
    if (NO_DOOR.has(b.kind)) continue;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const fx = s;
    const fz = c;
    const rx = c;
    const rz = -s;
    const ffx = b.x + fx * (b.d * 0.5);
    const ffz = b.z + fz * (b.d * 0.5);
    const halfW = b.kind === 'shop' || b.kind === 'konbini' ? b.w * 0.5 : 1.6;
    const reach = Math.hypot(halfW, 14) + 2;
    for (let cz = Math.floor((ffz + fz * 7 - reach) / FCELL); cz <= Math.floor((ffz + fz * 7 + reach) / FCELL); cz++) {
      for (let cx = Math.floor((ffx + fx * 7 - reach) / FCELL); cx <= Math.floor((ffx + fx * 7 + reach) / FCELL); cx++) {
        for (const idx of grid.get(`${cx},${cz}`) || []) {
          const st = steps[idx];
          const mx = (st.ax + st.bx) * 0.5;
          const mz = (st.az + st.bz) * 0.5;
          const yMid = (st.ay + st.by) * 0.5;
          if (Math.abs(yMid - (b.y + 0.3)) > 5) continue;
          if (st.inx * fx + st.inz * fz <= 0.1) continue;
          const along = (mx - ffx) * fx + (mz - ffz) * fz;
          if (along < -0.5 || along > 14) continue;
          const ua = (st.ax - ffx) * rx + (st.az - ffz) * rz;
          const ub = (st.bx - ffx) * rx + (st.bz - ffz) * rz;
          if (Math.min(ua, ub) > halfW || Math.max(ua, ub) < -halfW) continue;
          if (st.kind !== 'gate') blocked.push(`${b.kind} blocked by ${st.kind} at (${mx.toFixed(1)}, ${mz.toFixed(1)})`);
        }
      }
    }
  }
  console.log(`gates=${gates}, blockedDoors=${blocked.length}`);
  assert.ok(gates > 200, `expected hundreds of gates, got ${gates}`);
  assert.deepEqual(blocked, []);
});

test('no front is buried over 1.2 m on average or 1 m at one end, and no building floats above its plinth', () => {
  const buried = [];
  const floated = [];
  let withPlinth = 0;
  for (const b of world.buildings) {
    if (FLAT_KINDS.has(b.kind)) continue;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const fl = ground.hf.at(b.x - (b.w / 2) * c + (b.d / 2) * s, b.z + (b.w / 2) * s + (b.d / 2) * c);
    const fm = ground.hf.at(b.x + (b.d / 2) * s, b.z + (b.d / 2) * c);
    const fr = ground.hf.at(b.x + (b.w / 2) * c + (b.d / 2) * s, b.z - (b.w / 2) * s + (b.d / 2) * c);
    const bl = ground.hf.at(b.x - (b.w / 2) * c - (b.d / 2) * s, b.z + (b.w / 2) * s - (b.d / 2) * c);
    const br = ground.hf.at(b.x + (b.w / 2) * c - (b.d / 2) * s, b.z - (b.w / 2) * s - (b.d / 2) * c);
    const avg = (fl + fm + fr) / 3;
    if (Math.max(fl, fm, fr) - b.y > 1.05) buried.push(`${b.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) one end ${(Math.max(fl, fm, fr) - b.y).toFixed(2)}`);
    if (avg - b.y > 1.2 + 1e-4) buried.push(`${b.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) avgSink=${(avg - b.y).toFixed(2)}`);
    const lo = Math.min(fl, fr, bl, br);
    const base = b.y - (b.plinth || 0);
    if (base > lo + 0.05) floated.push(`${b.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) gap=${(base - lo).toFixed(2)}`);
    if (b.plinth && b.plinth > 0.05) withPlinth++;
  }
  console.log(`plinths=${withPlinth}, buriedFronts=${buried.length}, floated=${floated.length}`);
  assert.deepEqual(buried, []);
  assert.deepEqual(floated, []);
});

test('no new kind sits on a road, sidewalk, pad, water, or inside another building', () => {
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const bad = [];
  const counts = {};
  for (const b of world.buildings) {
    counts[b.kind] = (counts[b.kind] || 0) + 1;
    if (!NEW_KINDS.has(b.kind)) continue;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const pts = [
      [-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [b.w / 2, b.d / 2], [-b.w / 2, b.d / 2],
      [0, -b.d / 2], [0, b.d / 2], [-b.w / 2, 0], [b.w / 2, 0], [0, 0],
    ];
    for (const [u, v] of pts) {
      const px = b.x + u * c + v * s;
      const pz = b.z - u * s + v * c;
      if (ground.hf.at(px, pz) < WATER_LEVEL + 0.3) bad.push(`${b.kind} water (${px.toFixed(1)}, ${pz.toFixed(1)})`);
      if (ground.roads.carriageway(px, pz, 0, b.y + 1)) bad.push(`${b.kind} road (${px.toFixed(1)}, ${pz.toFixed(1)})`);
      if (ground.roads.query(px, pz, hit, -SKIRT, -Infinity, b.y + 1) && hit.edge < -0.05) bad.push(`${b.kind} walk ${hit.road.id} (${px.toFixed(1)}, ${pz.toFixed(1)})`);
      if (ground.flats.some((p) => padDistance(p, px, pz) < 0)) bad.push(`${b.kind} pad (${px.toFixed(1)}, ${pz.toFixed(1)})`);
    }
    const cx = Math.floor(b.x / BCELL);
    const cz = Math.floor(b.z / BCELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const o of bldgGrid.get(`${cx + dx},${cz + dz}`) || []) {
          if (o !== b && overlaps(b, o)) bad.push(`${b.kind} overlaps ${o.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)})`);
        }
      }
    }
  }
  console.log('building counts by kind:', counts);
  assert.ok((counts.garden || 0) > 0 && (counts.store || 0) > 0 && (counts.yard || 0) > 0, 'all three new kinds placed');
  assert.deepEqual(bad.slice(0, 15), []);
});

test('under 3 percent of paved town ground (4 m cells) is farther than 22 m from any building', () => {
  const NEAR = 22;
  const GRID = 24;
  const byCell = new Map();
  for (const b of world.buildings) {
    const r = Math.hypot(b.w, b.d) * 0.5 + NEAR;
    for (let cx = Math.floor((b.x - r) / GRID); cx <= Math.floor((b.x + r) / GRID); cx++) {
      for (let cz = Math.floor((b.z - r) / GRID); cz <= Math.floor((b.z + r) / GRID); cz++) {
        const k = `${cx},${cz}`;
        let list = byCell.get(k);
        if (!list) byCell.set(k, (list = []));
        list.push(b);
      }
    }
  }
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  let total = 0;
  let far = 0;
  for (let z = -WORLD_HALF; z <= WORLD_HALF; z += 4) {
    for (let x = -WORLD_HALF; x <= WORLD_HALF; x += 4) {
      if (!ground.pavedAt(x, z)) continue;
      if (!cityStyle(x, z)) continue;
      if (ground.hf.at(x, z) < WATER_LEVEL + 0.5) continue;
      if (ground.roads.query(x, z, hit, 1, -Infinity, ground.hf.at(x, z) + 1)) continue;
      if (ground.flats.some((p) => padDistance(p, x, z) < 1)) continue;
      total++;
      const list = byCell.get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`) || [];
      let near = false;
      for (const b of list) {
        const c = Math.cos(b.yaw);
        const s = Math.sin(b.yaw);
        const dx = x - b.x;
        const dz = z - b.z;
        const ox = Math.max(0, Math.abs(dx * c - dz * s) - b.w * 0.5);
        const oz = Math.max(0, Math.abs(dx * s + dz * c) - b.d * 0.5);
        if (ox * ox + oz * oz <= NEAR * NEAR) { near = true; break; }
      }
      if (!near) far++;
    }
  }
  const pct = (far / Math.max(1, total)) * 100;
  console.log(`paved town cells: ${total}, >22m from building: ${far} (${pct.toFixed(2)}%)`);
  assert.ok(pct < 3, `${pct.toFixed(2)}% of town paved ground is >22 m from any building`);
});

test('towers beside konbini or shop stay <= 34 m and the small kinds within their triangles', () => {
  for (const b of world.buildings) {
    if (b.kind !== 'tower' || b.h <= 34) continue;
    const cx = Math.floor(b.x / BCELL);
    const cz = Math.floor(b.z / BCELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const o of bldgGrid.get(`${cx + dx},${cz + dz}`) || []) {
          if ((o.kind === 'konbini' || o.kind === 'shop') && Math.hypot(o.x - b.x, o.z - b.z) <= 35) {
            assert.fail(`tower ${b.h.toFixed(1)} m next to ${o.kind} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)})`);
          }
        }
      }
    }
  }
  const maxTris = {};
  let totalTris = 0;
  let plainTotalTris = 0;
  let sideDeltaTotal = 0;
  let plinthDeltaTotal = 0;
  const byTownCell = new Map();
  const baseByCell = new Map();
  const styleOfCell = (key) => {
    const [cx, cz] = key.split(',').map(Number);
    return cityStyle((cx + 0.5) * 320, (cz + 0.5) * 320);
  };
  for (const b of world.buildings) {
    const built = buildBuilding(b);
    const plain = buildBuilding({ ...b, sides: undefined, plinth: 0 });
    const noPlinth = buildBuilding({ ...b, plinth: 0 });
    totalTris += built.tris;
    plainTotalTris += plain.tris;
    sideDeltaTotal += noPlinth.tris - plain.tris;
    plinthDeltaTotal += built.tris - noPlinth.tris;
    maxTris[b.kind] = Math.max(maxTris[b.kind] || 0, built.tris);
    const key = `${Math.floor(b.x / 320)},${Math.floor(b.z / 320)}`;
    byTownCell.set(key, (byTownCell.get(key) || 0) + built.tris);
    if (!NEW_KINDS.has(b.kind) && !(b.kind === 'block' && b.h <= 18 && b.w <= 14 && b.d <= 12 && b.sign === -1)) {
      baseByCell.set(key, (baseByCell.get(key) || 0) + plain.tris);
    }
    if (NEW_KINDS.has(b.kind)) {
      assert.ok(built.tris <= BUILDING_TRIS[b.kind], `${b.kind} used ${built.tris} tris > ${BUILDING_TRIS[b.kind]}`);
    }
    built.geometry.dispose();
    plain.geometry.dispose();
    noPlinth.geometry.dispose();
  }
  const topCells = [...byTownCell.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const dtCells = [...byTownCell.entries()]
    .filter(([k]) => styleOfCell(k) === 'downtown')
    .map(([k, tris]) => {
      const base = baseByCell.get(k) || 1;
      return { k, base, tris, pct: (((tris - base) / base) * 100).toFixed(1) + '%' };
    });
  console.log(`total town tris=${totalTris} (no sides/plinth=${plainTotalTris}, sideDelta=${sideDeltaTotal}, plinthDelta=${plinthDeltaTotal}), max tris by kind:`, maxTris);
  console.log('busiest 320m town cells:', topCells);
  console.log('downtown 320m cells (approx base vs after):', dtCells);
});

test('city blocks, apartments and towers keep caps, finite vertices, bounds, outward winding and all plans', () => {
  const checked = new Set(['tower', 'block', 'apartment']);
  const seenBlockPlans = new Set();
  const seenTowerPlans = new Set();
  let worstTower = 0;
  let worstBlock = 0;
  let worstApt = 0;
  let fineTotal = 0;
  let mainTotal = 0;

  for (const b of world.buildings) {
    if (!checked.has(b.kind) || isHome(b)) continue;
    if (b.kind === 'tower') seenTowerPlans.add(buildingPlanKind(b.seed, true));
    else seenBlockPlans.add(buildingPlanKind(b.seed, false));
    const built = buildBuilding(b);
    const split = buildBuildingSplit(b);
    mainTotal += split.main.tris;
    fineTotal += split.fine.tris;
    assert.ok(split.fine.tris > 0, `${b.kind} seed ${b.seed} emitted no fine geometry`);
    assert.equal(split.main.tris + split.fine.tris, built.tris, `${b.kind} split sum matches combined build`);
    assert.ok(built.tris <= BUILDING_TRIS[b.kind], `${b.kind} seed ${b.seed}: ${built.tris} tris > ${BUILDING_TRIS[b.kind]}`);
    if (b.kind === 'tower') worstTower = Math.max(worstTower, built.tris);
    if (b.kind === 'block') worstBlock = Math.max(worstBlock, built.tris);
    if (b.kind === 'apartment') worstApt = Math.max(worstApt, built.tris);
    const pos = built.geometry.attributes.position;
    const norm = built.geometry.attributes.normal;
    const col = built.geometry.attributes.color;
    const hw = b.w * 0.5;
    const hd = b.d * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${b.kind} non-finite pos`);
      assert.ok(Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)), `${b.kind} non-finite normal`);
      assert.ok(Number.isFinite(col.getX(i)) && Number.isFinite(col.getY(i)) && Number.isFinite(col.getZ(i)), `${b.kind} non-finite color`);
      const lim = y < 4.5 - 1e-4 ? 0.6 : 1.1;
      assert.ok(Math.abs(x) <= hw + lim + 1e-4, `${b.kind} seed ${b.seed} x=${x.toFixed(3)} hw=${hw} y=${y.toFixed(2)} lim=${lim}`);
      assert.ok(z <= hd + lim + 1e-4, `${b.kind} seed ${b.seed} z=${z.toFixed(3)} hd=${hd} y=${y.toFixed(2)} lim=${lim}`);
      assert.ok(z >= -hd - lim - 1e-4, `${b.kind} seed ${b.seed} z=${z.toFixed(3)} -hd=${-hd} y=${y.toFixed(2)} lim=${lim}`);
    }
    built.geometry.dispose();
    split.main.geometry.dispose();
    split.fine.geometry.dispose();
  }

  for (const kind of BLOCK_PLANS) assert.ok(seenBlockPlans.has(kind), `missing block/apartment plan ${kind}`);
  for (const kind of TOWER_PLANS) assert.ok(seenTowerPlans.has(kind), `missing tower plan ${kind}`);

  const synth = [
    { kind: 'tower', w: 30, d: 28, h: 130, roof: 'flat', sign: 2, x: 0, y: 0, z: 0, yaw: 0, sides: [true, true] },
    { kind: 'block', w: 26, d: 24, h: 42, roof: 'flat', sign: 1, x: 0, y: 0, z: 0, yaw: 0, sides: [true, true] },
    { kind: 'block', w: 16, d: 14, h: 6, roof: 'flat', sign: -1, x: 0, y: 0, z: 0, yaw: 0 },
  ];
  for (const base of synth) {
    for (let seed = 0; seed < 60; seed++) {
      const bd = { ...base, seed };
      const built = buildBuilding(bd);
      assert.ok(built.tris <= BUILDING_TRIS[bd.kind], `synth ${bd.kind} seed ${seed}: ${built.tris} tris > ${BUILDING_TRIS[bd.kind]}`);
      const pos = built.geometry.attributes.position;
      const hw = bd.w * 0.5;
      const hd = bd.d * 0.5;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const lim = y < 4.5 - 1e-4 ? 0.6 : 1.1;
        assert.ok(Math.abs(x) <= hw + lim + 1e-4, `synth ${bd.kind} seed ${seed} x=${x.toFixed(3)} hw=${hw} y=${y.toFixed(2)}`);
        assert.ok(z <= hd + lim + 1e-4, `synth ${bd.kind} seed ${seed} z=${z.toFixed(3)} hd=${hd} y=${y.toFixed(2)}`);
        assert.ok(z >= -hd - lim - 1e-4, `synth ${bd.kind} seed ${seed} z=${z.toFixed(3)} -hd=${-hd} y=${y.toFixed(2)}`);
      }
      built.geometry.dispose();
    }
  }

  for (const isTower of [false, true]) {
    for (let seed = 0; seed < 16; seed++) {
      const p = makePlan(10, 8, seed, { isTower, upper: true });
      assert.ok(ringArea(p.pts) > 0, `plan ${p.kind} seed ${seed} has positive CCW area`);
      const [cx, cz] = planCenter(p);
      assert.ok(inKernel(p.pts, cx, cz), `plan ${p.kind} seed ${seed} center must lie in kernel`);
      for (let i = 0; i < p.pts.length; i++) {
        const a = p.pts[i];
        const b = p.pts[(i + 1) % p.pts.length];
        const [nx, nz] = edgeNormal(a, b);
        const mx = (a[0] + b[0]) * 0.5 - cx;
        const mz = (a[1] + b[1]) * 0.5 - cz;
        assert.ok(nx * mx + nz * mz > 0, `plan ${p.kind} edge ${i} outward normal`);
      }
    }
  }

  for (const seed of [0, 1, 2, 3, 4, 8, 12]) {
    const bd = { kind: 'block', w: 18, d: 14, h: 6, roof: 'flat', sign: -1, x: 99999, y: 0, z: 99999, yaw: 0, seed };
    const split = buildBuildingSplit(bd);
    const pos = split.main.geometry.attributes.position;
    const groups = split.main.geometry.groups;
    const wallGroups = groups.filter((g) => split.main.keys[g.materialIndex] === 'wall' || split.main.keys[g.materialIndex] === 'wallBand' || split.main.keys[g.materialIndex] === 'wallTile');
    assert.ok(wallGroups.length > 0, `seed ${seed} has main wall group`);
    for (const g of wallGroups) {
      for (let i = g.start; i < g.start + g.count; i += 3) {
        const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
        const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1);
        const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2);
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const mx = (ax + bx + cx) / 3;
        const mz = (az + bz + cz) / 3;
        assert.ok(nx * mx + nz * mz > 0 || Math.abs(ny) > 1e-4, `seed ${seed} wall tri ${i / 3} wound inward`);
      }
    }
    split.main.geometry.dispose();
    split.fine.geometry.dispose();
  }

  console.log(`part A summary: worst tower=${worstTower}/${BUILDING_TRIS.tower}, block=${worstBlock}/${BUILDING_TRIS.block}, apt=${worstApt}/${BUILDING_TRIS.apartment}, mainTris=${mainTotal}, fineTris=${fineTotal}`);
});
