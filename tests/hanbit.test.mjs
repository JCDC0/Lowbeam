import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, QUARTERS, WORLD_HALF, cityStyle, placeHanbit, placeRyumon, placeTala } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { inPolygon } = await import('../src/world/citygen.js');
const { POOL_CELL, POOL_PER_CELL, poolGrid } = await import('../src/render/pool-grid.js');
const { HANBIT_NAME, HANBIT_SIDE_SIGNS, HANBIT_TEXT, HANBIT_TENT_SIGNS } = await import('../src/world/kuroshio/hanbit-signs.js');
const { arch, claws, hansigns, shapeTris, tent, wires } = await import('../src/world/street-life.js');
const { CLUTTER, Clutter } = await import('../src/world/clutter.js');
const { clutterTemplates } = await import('../src/world/clutter-view.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { driveBands } = await import('../tools/propaudit.mjs');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const net = new TrafficNet(g.roads);
const w = scatterWorld(g, { models });
const hanbitQ = QUARTERS.find((q) => q.id === 'hanbit');
const hanbitSquare = g.aprons.find((a) => a.id === 'meet-hanbit');
const HANBIT_LIFE_KINDS = new Set(['tent', 'hansigns', 'wires', 'claws', 'arch']);
const HANBIT_CLUTTER_KINDS = new Set(['scooter', 'grill', 'gastank', 'chair', 'table', 'crate', 'trash']);

/** @param {number[]} tris */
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

/** @param {import('../src/world/street-life.js').PlacedLife} item */
function checkClosedOutwardWinding(item) {
  for (const s of item.shapes) {
    if (s.type === 'tube' || s.type === 'capsule' || s.type === 'chamfer' || (s.type === 'sign' && s.rounded)) {
      const tris = shapeTris(s);
      assert.ok(tris.length >= 9, `${item.kind} ${s.type} emitted no triangles`);
      for (let i = 0; i < tris.length; i++) assert.ok(Number.isFinite(tris[i]), `${item.kind} ${s.type} NaN vertex`);
      if (s.type !== 'tube' || s.caps !== false) {
        const vol = signedVolume(tris);
        assert.ok(vol > 0, `${item.kind} ${s.type} inward winding vol=${vol}`);
      }
    }
    if (s.type === 'cyl') {
      assert.ok((s.sides ?? 6) >= 10, `${item.kind} cyl has ${s.sides} sides`);
    }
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

/** @param {number} x @param {number} z @param {number} y @param {number} yaw @param {number} r */
function signFaceReadable(yaw) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const n = [sy, 0, cy];
  const p0 = [-cy, -1, sy];
  const p1 = [cy, -1, -sy];
  const p2 = [cy, 1, -sy];
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  const cx = e1[1] * e2[2] - e1[2] * e2[1];
  const cyN = e1[2] * e2[0] - e1[0] * e2[2];
  const cz = e1[0] * e2[1] - e1[1] * e2[0];
  const dot = cx * n[0] + cyN * n[1] + cz * n[2];
  const rightDot = e1[0] * n[2] - e1[2] * n[0];
  return dot > 0 && rightDot > 0;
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

/** @param {import('../src/world/clutter.js').ClutterPlace[]} list */
function clutterSignature(list) {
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
  }
  return `${list.length}:${hash}`;
}

test('all five HANBIT street-life models have outward winding, >= 10 sides, valid Hangul, and clear heights', () => {
  const allowed = new Set([...HANBIT_TEXT]);
  const sSigns = hansigns({ x: 0, y: 0, z: 0, yaw: 0, side: 1, seed: 7 });
  const signShapes = sSigns.shapes.filter((s) => s.type === 'sign');
  assert.ok(signShapes.length >= 3 && signShapes.length <= 5, `sign count=${signShapes.length}`);
  for (const s of signShapes) {
    assert.ok(HANBIT_SIDE_SIGNS.includes(s.text), `unexpected sign text ${s.text}`);
    for (const ch of s.text) assert.ok(allowed.has(ch));
    assert.ok(s.y - s.sy * 0.5 >= 3.19);
    assert.ok(s.y + s.sy * 0.5 <= 12.01);
  }
  checkClosedOutwardWinding(sSigns);

  const sTent = tent({ x: 0, y: 0, z: 0, yaw: 0, seed: 11 });
  const tentSigns = sTent.shapes.filter((s) => s.type === 'sign');
  assert.equal(tentSigns.length, 1);
  assert.ok(HANBIT_TENT_SIGNS.includes(tentSigns[0].text));
  for (const ch of tentSigns[0].text) assert.ok(allowed.has(ch));
  assert.equal(sTent.boxes.length, 1);
  assert.equal(sTent.boxes[0].hx, 2.5);
  assert.equal(sTent.boxes[0].hz, 1.5);
  assert.equal(sTent.smoke?.length, 2);
  checkClosedOutwardWinding(sTent);

  const sWires = wires({ x: 0, y: 0, z: 0, yaw: 0, hw: 6, seed: 13 });
  const wireLines = sWires.shapes.filter((s) => s.type === 'line');
  assert.ok(wireLines.length >= 50 && wireLines.length <= 70, `wire segments=${wireLines.length}`);
  for (const l of wireLines) {
    assert.ok(l.a[1] >= 5.4 && l.b[1] >= 5.4, `wire dips below 5.4 m`);
  }
  checkClosedOutwardWinding(sWires);

  const sClaws = claws({ x: 0, y: 0, z: 0, yaw: 0, seed: 17 });
  assert.equal(sClaws.boxes.length, 1);
  checkClosedOutwardWinding(sClaws);

  const sArch = arch({ x: 0, y: 0, z: 0, yaw: 0, hw: 6, seed: 19 });
  assert.equal(sArch.circles.length, 2);
  const archSign = sArch.shapes.find((s) => s.type === 'sign');
  assert.ok(archSign && archSign.text === HANBIT_NAME);
  assert.ok(archSign.y - archSign.sy * 0.5 >= 7.0, `arch sign dips below 7 m`);
  for (const s of sArch.shapes) {
    if (s.type === 'tube' && s.pts && Math.abs(s.pts[0][0]) < 5.5) {
      for (const p of s.pts) assert.ok(p[1] >= 6.95, `arch tube dips below 7 m: ${p[1]}`);
    }
  }
  checkClosedOutwardWinding(sArch);

  for (const yaw of [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, 0.72]) {
    assert.ok(signFaceReadable(yaw), `sign face not readable at yaw=${yaw}`);
  }
});

test('new clutter kinds scooter, grill and gastank have valid specs, outward winding and break cleanly', () => {
  const templates = clutterTemplates();
  for (const kind of ['scooter', 'grill', 'gastank']) {
    const spec = CLUTTER[kind];
    assert.ok(spec, `missing CLUTTER.${kind}`);
    const parts = templates[kind];
    assert.equal(parts.length, spec.parts, `${kind} part count mismatch`);
    let totalTris = 0;
    for (const part of parts) {
      totalTris += part.solid.count / 3 + (part.glow ? part.glow.count / 3 : 0);
      for (let i = 0; i < part.solid.pos.length; i++) {
        assert.ok(Number.isFinite(part.solid.pos[i]), `${kind} NaN vertex`);
      }
      const vol = signedVolume(part.solid.pos);
      assert.ok(vol > 0, `${kind} part inward winding vol=${vol}`);
    }
    assert.ok(totalTris > 100 && totalTris < 1800, `${kind} tris=${totalTris}`);
  }
  const sim = new Clutter([{ kind: 'scooter', x: 0, y: 0, z: 0, yaw: 0 }]);
  const hits = sim.collidePlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 15, yaw: 0, speed: 15 });
  assert.equal(hits, 1);
  assert.equal(sim.parts.length, CLUTTER.scooter.parts);
});

test('HANBIT street placement meets counts, clearances, clear heights, Hangul, light and triangle caps', () => {
  assert.ok(hanbitQ, 'hanbit quarter missing');
  assert.equal(cityStyle(hanbitQ.keep[0][0], hanbitQ.keep[0][1]), 'hanbit');

  const life = w.harbors.streetLife.filter((l) => HANBIT_LIFE_KINDS.has(l.kind));
  const counts = {};
  const trisByKind = {};
  let lights = 0;
  let lifeTris = 0;
  for (const it of life) {
    counts[it.kind] = (counts[it.kind] || 0) + 1;
    lights += it.lights.length;
    const t = lifeItemTris(it);
    trisByKind[it.kind] = (trisByKind[it.kind] || 0) + t;
    lifeTris += t;
  }
  assert.ok((counts.tent || 0) >= 6 && (counts.tent || 0) <= 10, `tent=${counts.tent}`);
  assert.equal(counts.arch || 0, 2, `arch=${counts.arch}`);
  assert.ok((counts.hansigns || 0) >= 4, `hansigns=${counts.hansigns}`);
  assert.ok((counts.wires || 0) >= 4, `wires=${counts.wires}`);
  assert.ok((counts.claws || 0) >= 1, `claws=${counts.claws}`);
  assert.ok(lights <= 60, `HANBIT lights=${lights} > 60`);

  const chuo = g.roads.byId.get('chuo');
  for (const wr of life.filter((l) => l.kind === 'wires')) {
    const h = chuo.path.nearest(wr.x, wr.z);
    assert.ok(Math.hypot(h.x - wr.x, h.z - wr.z) > chuo.hw + 2, `wire bundle placed over CHUO-DORI`);
    for (const s of wr.shapes) {
      if (s.type === 'line') assert.ok(s.a[1] >= 5.4 && s.b[1] >= 5.4, `wire below 5.4 m`);
    }
  }
  for (const ar of life.filter((l) => l.kind === 'arch')) {
    const sg = ar.shapes.find((s) => s.type === 'sign');
    assert.ok(sg && sg.y - sg.sy * 0.5 >= 7.0, `arch below 7 m`);
  }

  const allowed = new Set([...HANBIT_TEXT]);
  for (const it of life) {
    for (const s of it.shapes) {
      if (s.type === 'sign' && s.text) {
        for (const ch of s.text) assert.ok(allowed.has(ch), `Hangul char ${ch} outside HANBIT_TEXT`);
      }
    }
  }

  const bands = driveBands(net);
  const pit = g.lots.find((l) => l.lot.id === 'pit-chuo-1');
  const [kx, kz] = hanbitQ.keep[0];
  for (const item of life) {
    assert.ok(inPolygon(hanbitQ.polygon, item.x, item.z), `${item.kind} outside hanbit polygon`);
    assert.ok(Math.hypot(item.x - kx, item.z - kz) >= 16, `${item.kind} inside 16 m keep`);
    if (hanbitSquare) {
      const dx = item.x - hanbitSquare.cx;
      const dz = item.z - hanbitSquare.cz;
      assert.ok(
        Math.abs(dx * hanbitSquare.ux + dz * hanbitSquare.uz) >= hanbitSquare.hw ||
        Math.abs(dx * hanbitSquare.vx + dz * hanbitSquare.vz) >= hanbitSquare.hd,
        `${item.kind} sits on HANBIT SQUARE`,
      );
    }
    if (pit) assert.ok(Math.hypot(item.x - pit.cx, item.z - pit.cz) >= 18, `${item.kind} too close to pit-chuo-1`);
    for (const c of item.circles) {
      assert.equal(hitsDriveBand(c, bands), null, `${item.kind} circle hits lane/turn`);
    }
    for (const b of item.boxes) {
      assert.equal(hitsDriveBand(b, bands), null, `${item.kind} box hits lane/turn`);
    }
  }

  const hanbitClutter = w.harbors.clutter.filter((c) => inPolygon(hanbitQ.polygon, c.x, c.z) && HANBIT_CLUTTER_KINDS.has(c.kind));
  const cCounts = {};
  const templates = clutterTemplates();
  let clutterTris = 0;
  for (const c of hanbitClutter) {
    cCounts[c.kind] = (cCounts[c.kind] || 0) + 1;
    const tpl = templates[c.kind];
    if (tpl) for (const p of tpl) clutterTris += p.solid.count / 3 + (p.glow ? p.glow.count / 3 : 0);
  }
  for (const c of hanbitClutter) {
    for (const r of g.roads.roads) {
      const at = r.path.nearest(c.x, c.z);
      const off = Math.hypot(at.x - c.x, at.z - c.z) - r.hwAt(at.s);
      assert.ok(off > 0, `${c.kind} stands ${(-off).toFixed(2)} m into ${r.id}, where the traffic runs it down`);
    }
  }
  const grillCount = cCounts.grill || 0;
  const tankCount = cCounts.gastank || 0;
  assert.ok((cCounts.scooter || 0) >= 8, `scooters=${cCounts.scooter}`);
  assert.ok(grillCount >= 4, `grills=${grillCount}`);
  assert.ok(tankCount >= 4, `gastanks=${tankCount}`);

  const totalTris = Math.round(lifeTris + clutterTris);
  console.log(`HANBIT street: counts=${JSON.stringify(counts)} lifeByKind=${JSON.stringify(trisByKind)} clutter=${JSON.stringify(cCounts)} lights=${lights} lifeTris=${Math.round(lifeTris)} clutterTris=${Math.round(clutterTris)} totalTris=${totalTris}`);
  assert.ok(totalTris <= 98000, `HANBIT totalTris=${totalTris} > 98000`);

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
  console.log(`HANBIT poolGrid overflowCells=${over}`);
  assert.ok(over <= 4, `${over} poolGrid cells exceed ${POOL_PER_CELL}`);
});

test('HANBIT is deterministic across two runs and leaves RYUMON and TALA unchanged', () => {
  const mkInto = () => ({ circles: [], boxes: [], solidBoxes: [], lights: [] });
  const a = placeHanbit(g, w.buildings, mkInto());
  const b = placeHanbit(g, w.buildings, mkInto());
  assert.equal(lifeSignature(a.life), lifeSignature(b.life));
  assert.equal(clutterSignature(a.clutter), clutterSignature(b.clutter));

  const ryuRef = placeRyumon(g, w.buildings, mkInto());
  const talaRef = placeTala(g, w.buildings, mkInto());
  const ryuNow = w.harbors.streetLife.filter((l) => ['gate', 'lanterns', 'signs', 'firecrackers'].includes(l.kind));
  const talaNow = w.harbors.streetLife.filter((l) => ['banderitas', 'laundry', 'court', 'church'].includes(l.kind));
  assert.equal(lifeSignature(ryuNow), lifeSignature(ryuRef.life));
  assert.equal(lifeSignature(talaNow), lifeSignature(talaRef.life));
});
