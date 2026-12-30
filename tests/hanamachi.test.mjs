import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, QUARTERS, WORLD_HALF, cityStyle, placeHanamachi, placeHanbit, placeRyumon, placeTala } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { inPolygon } = await import('../src/world/citygen.js');
const { CLUTTER, Clutter } = await import('../src/world/clutter.js');
const { clutterTemplates } = await import('../src/world/clutter-view.js');
const { POOL_CELL, POOL_PER_CELL, poolGrid } = await import('../src/render/pool-grid.js');
const {
  HANAMACHI_GATE_TEXT, andon, chochin, ditch, ishidoro, kabukimon, paving, shapeTris, willow,
} = await import('../src/world/street-life.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { driveBands } = await import('../tools/propaudit.mjs');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const net = new TrafficNet(g.roads);
const w = scatterWorld(g, { models });
const hanaQ = QUARTERS.find((q) => q.id === 'hanamachi');
const HANA_LIFE_KINDS = new Set(['andon', 'chochin', 'ishidoro', 'willow', 'ditch', 'kabukimon', 'paving']);
const HANA_CLUTTER_KINDS = ['barrel', 'umbrella', 'bench', 'bucket', 'lantern'];

/** @param {number[] | Float32Array} tris */
function signedVolume(tris) {
  let vol = 0;
  for (let i = 0; i < tris.length; i += 9) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
    const bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5];
    const cx = tris[i + 6], cy = tris[i + 7], cz = tris[i + 8];
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

/** @param {number[]} tris */
function checkUpwardNormals(tris, label) {
  assert.ok(tris.length >= 9 && tris.length % 9 === 0, `${label} bad triangle count`);
  for (let i = 0; i < tris.length; i += 9) {
    const e1x = tris[i + 3] - tris[i], e1y = tris[i + 4] - tris[i + 1], e1z = tris[i + 5] - tris[i + 2];
    const e2x = tris[i + 6] - tris[i], e2y = tris[i + 7] - tris[i + 1], e2z = tris[i + 8] - tris[i + 2];
    const ny = e1z * e2x - e1x * e2z;
    assert.ok(ny > 0, `${label} triangle ${i / 9} faces down ny=${ny}`);
    assert.ok(Number.isFinite(e1y) && Number.isFinite(e2y), `${label} NaN y`);
  }
}

/** @param {import('../src/world/street-life.js').PlacedLife} item */
function lifeItemTris(item) {
  let tris = 0;
  for (const s of item.shapes) {
    if (s.type === 'box') tris += 12;
    else if (s.type === 'cyl') tris += Math.max(4, s.sides ?? 6) * (s.caps === false ? 2 : 4);
    else if (s.type === 'sphere') tris += 8 * 2 + 8 * 2 * 2;
    else if (s.type === 'quad') tris += 2;
    else if (s.type === 'tri' || s.type === 'flag') tris += 1;
    else if (s.type === 'tube' || s.type === 'capsule' || s.type === 'chamfer' || s.type === 'mesh') {
      tris += shapeTris(s).length / 9;
    } else if (s.type === 'sign') {
      const frame = s.rounded ? shapeTris(s).length / 9 : 12;
      const faces = (s.rounded ? 4 * ((s.steps ?? 3) + 1) : 2) * (s.double ? 2 : 1);
      tris += frame + faces;
    }
  }
  return tris;
}

/** @param {import('../src/world/street-life.js').PlacedLife} item */
function checkClosedOutwardWinding(item) {
  for (const s of item.shapes) {
    if (s.type === 'tube' || s.type === 'capsule' || s.type === 'chamfer' || s.type === 'mesh' || (s.type === 'sign' && s.rounded)) {
      const tris = shapeTris(s);
      assert.ok(tris.length >= 9, `${item.kind} ${s.type} emitted no triangles`);
      for (let i = 0; i < tris.length; i++) assert.ok(Number.isFinite(tris[i]), `${item.kind} ${s.type} NaN vertex`);
      if (s.part === 'paving' || s.part === 'water') {
        checkUpwardNormals(tris, `${item.kind} ${s.part}`);
      } else if (s.part === 'willow') {
        assert.equal(s.uvs?.length, (tris.length / 3) * 2, 'willow uv length mismatch');
        assert.equal(s.swayVerts?.length, tris.length / 3, 'willow sway length mismatch');
        for (const u of s.uvs) assert.ok(u >= 0 && u <= 1, `willow uv out of range ${u}`);
        for (const sw of s.swayVerts) assert.ok(sw >= 0 && sw <= 1, `willow sway out of range ${sw}`);
      } else if (s.type !== 'tube' || s.caps !== false) {
        const vol = signedVolume(tris);
        assert.ok(vol > 0, `${item.kind} ${s.type} inward winding vol=${vol}`);
      }
    }
    if (s.type === 'cyl') {
      assert.ok((s.sides ?? 6) >= 10, `${item.kind} cyl has ${s.sides} sides`);
    }
  }
}

/** @param {import('../src/world/scatter.js').Circle | import('../src/world/scatter.js').Box} sh @param {ReturnType<typeof driveBands>} bands */
function hitsDriveBand(sh, bands) {
  const r = 'r' in sh ? sh.r : Math.hypot(sh.hx, sh.hz);
  const cx0 = Math.floor((sh.x - r - 5) / 8);
  const cx1 = Math.floor((sh.x + r + 5) / 8);
  const cz0 = Math.floor((sh.z - r - 5) / 8);
  const cz1 = Math.floor((sh.z + r + 5) / 8);
  for (let i = cx0; i <= cx1; i++) {
    for (let j = cz0; j <= cz1; j++) {
      const arr = bands.grid.get(`${i},${j}`);
      if (!arr) continue;
      for (let k = 0; k < arr.length; k += 7) {
        const [x0, z0, x1, z1, y, half] = [arr[k], arr[k + 1], arr[k + 2], arr[k + 3], arr[k + 4], arr[k + 5]];
        if (sh.y0 !== undefined && y < sh.y0 - 1.2) continue;
        if (sh.y1 !== undefined && y > sh.y1 + 0.3) continue;
        const dx = x1 - x0;
        const dz = z1 - z0;
        const l2 = dx * dx + dz * dz;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((sh.x - x0) * dx + (sh.z - z0) * dz) / l2)) : 0;
        const dist = Math.hypot(sh.x - x0 - t * dx, sh.z - z0 - t * dz);
        if ('r' in sh) {
          if (dist < sh.r + half - 0.05) return bands.labels[arr[k + 6]];
        } else {
          const c = Math.cos(sh.yaw || 0);
          const sn = Math.sin(sh.yaw || 0);
          const lx = (x0 + t * dx - sh.x) * c - (z0 + t * dz - sh.z) * sn;
          const lz = (x0 + t * dx - sh.x) * sn + (z0 + t * dz - sh.z) * c;
          const ex = Math.max(0, Math.abs(lx) - sh.hx);
          const ez = Math.max(0, Math.abs(lz) - sh.hz);
          if (Math.hypot(ex, ez) < half - 0.05) return bands.labels[arr[k + 6]];
        }
      }
    }
  }
  return null;
}

/** @param {import('../src/world/street-life.js').PlacedLife[]} list */
function lifeSignature(list) {
  let hash = 2166136261;
  const mix = (n) => {
    hash = Math.imul(hash ^ (Math.round(n * 100) & 0xffffffff), 16777619) >>> 0;
  };
  for (const it of list) {
    for (const ch of it.kind) mix(ch.charCodeAt(0));
    mix(it.x);
    mix(it.y);
    mix(it.z);
    mix(it.yaw * 100);
    mix(it.lights.length);
  }
  return `${list.length}:${hash}`;
}

test('HANAMACHI street-life unit geometry winds outward with valid dimensions and sides', () => {
  const sAndon = andon({ x: 0, y: 0, z: 0, yaw: 0, seed: 1 });
  checkClosedOutwardWinding(sAndon);
  assert.equal(sAndon.circles.length, 1);
  assert.ok(Math.abs(sAndon.circles[0].y1 - 1.12) < 0.05);

  const sChochin = chochin({ x: 0, y: 0, z: 0, yaw: 0, seed: 2 });
  checkClosedOutwardWinding(sChochin);
  assert.equal(sChochin.glows.length, 5);

  const sIshidoro = ishidoro({ x: 0, y: 0, z: 0, yaw: 0, seed: 3 });
  checkClosedOutwardWinding(sIshidoro);
  assert.equal(sIshidoro.circles.length, 1);
  assert.ok(Math.abs(sIshidoro.circles[0].y1 - 1.9) < 0.05);

  const sWillow = willow({ x: 0, y: 0, z: 0, yaw: 0, seed: 4 });
  checkClosedOutwardWinding(sWillow);
  assert.equal(sWillow.circles.length, 1);
  assert.ok(sWillow.shapes.some((s) => s.part === 'willow'));

  const sDitch = ditch({
    x: 0, y: 0, z: 0, yaw: 0, width: 1.2, seed: 5,
    samples: [
      { x: 0, y: 0, z: 0, nx: 1, nz: 0, s: 0 },
      { x: 0, y: 0, z: 12, nx: 1, nz: 0, s: 12 },
    ],
    slabs: [{ x: 0, y: 0, z: 6, yaw: 0, nx: 1, nz: 0, s: 6 }],
  });
  checkClosedOutwardWinding(sDitch);
  assert.ok(sDitch.boxes.length >= 2, 'ditch railing boxes missing');
  assert.ok(sDitch.circles.length >= 4, 'ditch slab end posts missing');

  const sGate = kabukimon({ x: 0, y: 0, z: 0, yaw: 0, hw: 7, walk: 1.2, seed: 6 });
  checkClosedOutwardWinding(sGate);
  const beam = sGate.shapes.find((s) => s.type === 'chamfer' && s.sx > 14);
  assert.ok(beam && beam.y - beam.sy * 0.5 >= 6.0, 'kabukimon beam clear height < 6.0 m');
  const sign = sGate.shapes.find((s) => s.type === 'sign');
  assert.ok(sign, 'kabukimon sign missing');
  assert.equal(sign.text, HANAMACHI_GATE_TEXT);
  assert.equal(sign.double, true);
  assert.ok(sign.y - sign.sy * 0.5 >= 6.0, 'kabukimon sign bottom < 6.0 m');
  for (const c of sGate.circles) {
    assert.ok(Math.abs(c.x) >= 7 + 1.2, `kabukimon post inside sidewalk at x=${c.x}`);
  }

  const sPaving = paving({
    x: 0, y: 0, z: 0, yaw: 0, seed: 7,
    strips: [{
      tris: [0, 0, 0, 0, 0, 2, 0.6, 0, 2, 0, 0, 0, 0.6, 0, 2, 0.6, 0, 0],
      uvs: [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0],
    }],
  });
  checkClosedOutwardWinding(sPaving);
});

test('HANAMACHI breakable clutter templates are closed outward and break on car impact', () => {
  const templates = clutterTemplates();
  for (const kind of ['umbrella', 'bench', 'bucket', 'lantern']) {
    const spec = CLUTTER[kind];
    assert.ok(spec, `missing CLUTTER.${kind}`);
    const parts = templates[kind];
    assert.equal(parts.length, spec.parts, `${kind} part count mismatch`);
    let tris = 0;
    for (let pi = 0; pi < parts.length; pi++) {
      const p = parts[pi];
      for (const layer of [p.solid, p.glow]) {
        if (!layer || !layer.count) continue;
        for (let i = 0; i < layer.pos.length; i++) assert.ok(Number.isFinite(layer.pos[i]), `${kind}[${pi}] NaN`);
        const vol = signedVolume(layer.pos);
        assert.ok(vol > 0, `${kind}[${pi}] inward winding vol=${vol}`);
        tris += layer.count / 3;
      }
    }
    assert.ok(tris > 40, `${kind} unexpectedly sparse (${tris} tris)`);

    const sim = new Clutter([{ kind, x: 0, y: 0, z: 0, yaw: 0 }]);
    const hit = sim.collidePlayer({ x: 0, y: 0, z: -2, vx: 0, vz: 10, yaw: 0, speed: 10 }, { width: 1.8, length: 4.5, mass: 1200 });
    const hit2 = hit || sim.collidePlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 10, yaw: 0, speed: 10 }, { width: 1.8, length: 4.5, mass: 1200 });
    assert.ok(hit2 > 0, `${kind} did not break on impact`);
    assert.equal(sim.parts.length, spec.parts);
  }
});

test('HANAMACHI placement meets counts, clearances, forbidden rules, light and triangle caps', () => {
  assert.ok(hanaQ, 'hanamachi quarter missing');
  assert.equal(cityStyle(hanaQ.keep[0][0], hanaQ.keep[0][1]), 'hanamachi');

  const templates = clutterTemplates();
  const life = w.harbors.streetLife.filter((l) => HANA_LIFE_KINDS.has(l.kind));
  const counts = {};
  const trisByKind = {};
  let lights = 0;
  let lifeTris = 0;
  for (const it of life) {
    counts[it.kind] = (counts[it.kind] || 0) + 1;
    lights += it.lights.length;
    const t = Math.round(lifeItemTris(it));
    trisByKind[it.kind] = (trisByKind[it.kind] || 0) + t;
    lifeTris += t;
  }

  const hanaClutter = w.harbors.clutter.filter((c) => inPolygon(hanaQ.polygon, c.x, c.z));
  const clutterCounts = {};
  let clutterTris = 0;
  for (const c of hanaClutter) {
    clutterCounts[c.kind] = (clutterCounts[c.kind] || 0) + 1;
    const parts = templates[c.kind] || [];
    for (const p of parts) clutterTris += p.solid.count / 3 + (p.glow?.count ?? 0) / 3;
    const spec = CLUTTER[c.kind];
    // What stands on a passage of the town flies when it is hit (walks.js).
    const hit = /** @type {any} */ ({ road: null });
    if (g.roads.query(c.x, c.z, hit) && hit.road.def.walk) continue;
    assert.ok(!g.roads.carriageway(c.x, c.z, Math.min(spec.w, spec.d) * 0.5 + 0.1, c.y), `clutter ${c.kind} on road at ${c.x},${c.z}`);
  }
  clutterTris = Math.round(clutterTris);
  const totalTris = lifeTris + clutterTris;
  const summary = `counts=${JSON.stringify(counts)} trisByKind=${JSON.stringify(trisByKind)} clutterCounts=${JSON.stringify(clutterCounts)} clutterTris=${clutterTris} lights=${lights} totalTris=${totalTris}`;
  console.log(`HANAMACHI: ${summary}`);

  assert.equal(counts.kabukimon || 0, 2, `kabukimon=${counts.kabukimon} ${summary}`);
  assert.equal(counts.chochin || 0, 8, `chochin=${counts.chochin} ${summary}`);
  assert.equal(counts.willow || 0, 12, `willow=${counts.willow} ${summary}`);
  assert.ok((counts.andon || 0) >= 8, `andon=${counts.andon} ${summary}`);
  assert.ok((counts.ishidoro || 0) >= 8, `ishidoro=${counts.ishidoro} ${summary}`);
  assert.ok((counts.ditch || 0) >= 1, `ditch=${counts.ditch} ${summary}`);
  assert.ok((counts.paving || 0) >= 1, `paving=${counts.paving} ${summary}`);
  for (const k of HANA_CLUTTER_KINDS) {
    assert.ok((clutterCounts[k] || 0) >= 1, `missing clutter kind ${k} (${summary})`);
  }
  assert.ok(lights <= 60, `HANAMACHI lights=${lights} > 60 (${summary})`);
  assert.ok(totalTris <= 78000, `HANAMACHI totalTris=${totalTris} > 78000 (${summary})`);

  const bands = driveBands(net);
  const [kx, kz] = hanaQ.keep[0];
  for (const item of life) {
    assert.ok(inPolygon(hanaQ.polygon, item.x, item.z), `${item.kind} outside hanamachi polygon`);
    assert.ok(Math.hypot(item.x - kx, item.z - kz) >= 28 || item.kind === 'paving', `${item.kind} inside keep disc`);
    for (const c of item.circles) {
      assert.equal(hitsDriveBand(c, bands), null, `${item.kind} circle hits lane/turn`);
    }
    for (const b of item.boxes) {
      assert.equal(hitsDriveBand(b, bands), null, `${item.kind} box hits lane/turn`);
    }
  }

  for (const p of w.poles.poles) {
    assert.ok(!inPolygon(hanaQ.polygon, p.x, p.z), `utility pole placed inside hanamachi at ${p.x},${p.z}`);
  }
  for (const v of w.vending) {
    assert.ok(!inPolygon(hanaQ.polygon, v.x, v.z), `vending machine placed inside hanamachi at ${v.x},${v.z}`);
  }

  const half = WORLD_HALF + 100;
  const pg = poolGrid(w.lights, half);
  const countsMap = new Map();
  for (const l of w.lights) {
    const r = l.range;
    const c0 = Math.max(0, Math.floor((l.x - r + half) / POOL_CELL));
    const c1 = Math.min(pg.dims - 1, Math.floor((l.x + r + half) / POOL_CELL));
    const r0 = Math.max(0, Math.floor((l.z - r + half) / POOL_CELL));
    const r1 = Math.min(pg.dims - 1, Math.floor((l.z + r + half) / POOL_CELL));
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = -half + (cx + 0.5) * POOL_CELL;
        const mz = -half + (cz + 0.5) * POOL_CELL;
        const nx = Math.max(Math.abs(l.x - mx) - POOL_CELL * 0.5, 0);
        const nz = Math.max(Math.abs(l.z - mz) - POOL_CELL * 0.5, 0);
        if (Math.hypot(nx, nz) >= r) continue;
        const key = cz * pg.dims + cx;
        countsMap.set(key, (countsMap.get(key) || 0) + 1);
      }
    }
  }
  const over = [...countsMap.values()].filter((n) => n > POOL_PER_CELL).length;
  console.log(`HANAMACHI poolGrid overflowCells=${over}`);
  assert.ok(over <= 4, `${over} poolGrid cells exceed ${POOL_PER_CELL}`);
});

test('HANAMACHI is deterministic and leaves RYUMON, TALA, and HANBIT unchanged', () => {
  const mkInto = () => ({ circles: [], boxes: [], solidBoxes: [], lights: [] });
  const a = placeHanamachi(g, w.buildings, mkInto());
  const b = placeHanamachi(g, w.buildings, mkInto());
  assert.equal(lifeSignature(a.life), lifeSignature(b.life));
  assert.equal(a.clutter.length, b.clutter.length);

  const ryuRef = placeRyumon(g, w.buildings, mkInto());
  const talaRef = placeTala(g, w.buildings, mkInto());
  const hanRef = placeHanbit(g, w.buildings, mkInto());
  const ryuNow = w.harbors.streetLife.filter((l) => ['gate', 'lanterns', 'signs', 'firecrackers'].includes(l.kind));
  const talaNow = w.harbors.streetLife.filter((l) => ['banderitas', 'laundry', 'court', 'church'].includes(l.kind));
  const hanNow = w.harbors.streetLife.filter((l) => ['tent', 'hansigns', 'wires', 'claws', 'arch'].includes(l.kind));
  assert.equal(lifeSignature(ryuNow), lifeSignature(ryuRef.life));
  assert.equal(lifeSignature(talaNow), lifeSignature(talaRef.life));
  assert.equal(lifeSignature(hanNow), lifeSignature(hanRef.life));
});
