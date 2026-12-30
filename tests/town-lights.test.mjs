import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { placeSignals } = await import('../src/world/signals.js');
const { inRunIn } = await import('../src/world/lots.js');
const { LANDMARK_MODELS, LOTS, WORLD_HALF, cityStyle } = await import('../src/world/layout.js');
const { POOL_CELL, POOL_PER_CELL, poolGrid } = await import('../src/render/pool-grid.js');
const { BAND_COLORS, GLINT_COLOR } = await import('../src/world/ocean.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const modelNames = [...new Set([...LOTS.map((l) => l.model), ...LANDMARK_MODELS.map((l) => l.model)])];
const models = Object.fromEntries(modelNames.map((name) => [
  name,
  JSON.parse(readFileSync(new URL(`../assets/models/${name}.json`, import.meta.url), 'utf8')),
]));
const signals = placeSignals(net, ground);
const t0 = performance.now();
const world = scatterWorld(ground, { models, signals });
const scatterMs = performance.now() - t0;

const poleLamps = world.poles.poles.filter((p) => p.lamp);
const allLampHeads = [
  ...world.lamps.map((l) => ({ x: l.hx, y: l.hy, z: l.hz, px: l.x, pz: l.z, kind: 'lamp' })),
  ...poleLamps.map((p) => ({ x: p.lamp.hx, y: p.lamp.hy, z: p.lamp.hz, px: p.x, pz: p.z, kind: 'pole' })),
];

const LCELL = 40;
const headGrid = new Map();
for (const lh of allLampHeads) {
  const k = `${Math.floor(lh.x / LCELL)},${Math.floor(lh.z / LCELL)}`;
  let list = headGrid.get(k);
  if (!list) headGrid.set(k, (list = []));
  list.push(lh);
}

/** @param {number} x @param {number} z @param {number} [maxR] */
function nearestLampDist(x, z, maxR = 120) {
  const r = Math.ceil(maxR / LCELL);
  const cx = Math.floor(x / LCELL);
  const cz = Math.floor(z / LCELL);
  let best = Infinity;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const lh of headGrid.get(`${cx + dx},${cz + dz}`) || []) {
        const d = Math.hypot(lh.x - x, lh.z - z);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

test('town lit crossings, street coverage, and exit noses are lit', () => {
  const poleLampCount = poleLamps.length;
  console.log(`scatter=${(scatterMs / 1000).toFixed(2)}s lamps=${world.lamps.length} poleLamps=${poleLampCount} lights=${world.lights.length}`);

  const darkNodes = [];
  let worstNode = 0;
  for (const n of net.nodes) {
    if (!cityStyle(n.x, n.z)) continue;
    const d = nearestLampDist(n.x, n.z, 200);
    if (d > worstNode) worstNode = d;
    // The lamps of the wide main roads reach 7 m farther.
    const wide = ground.roads.roads.some((r) => r.hw > 8 && r.def.cls === 'arterial' && Math.abs(r.path.nearest(n.x, n.z).d) < 12 && Math.hypot(r.path.nearest(n.x, n.z).x - n.x, r.path.nearest(n.x, n.z).z - n.z) < 12);
    if (d > (wide ? 31 : 25)) {
      const roadsNear = ground.roads.roads
        .map((r) => ({ id: r.id, cls: r.def.cls, d: Math.hypot(r.path.nearest(n.x, n.z).x - n.x, r.path.nearest(n.x, n.z).z - n.z) }))
        .filter((r) => r.d < 15)
        .map((r) => `${r.id}(${r.cls})`)
        .join('+');
      darkNodes.push(`(${n.x.toFixed(1)}, ${n.z.toFixed(1)}) style=${cityStyle(n.x, n.z)} roads=${roadsNear} d=${d.toFixed(1)}m`);
    }
  }
  console.log(`worst town lit crossing lamp dist=${worstNode.toFixed(1)}m, over 25m=${darkNodes.length}`);
  for (const dn of darkNodes) console.log(`  dark: ${dn}`);

  let totalLen = 0;
  let litLen = 0;
  const darkStreets = [];
  for (const road of ground.roads.roads) {
    if (road.def.cls !== 'street' || road.def.spur || road.def.walk) continue;
    const p = road.path;
    const step = 4;
    let rLit = 0;
    let rTot = 0;
    for (let s = 0; s <= p.length; s += step) {
      const q = p.sample(Math.min(s, p.length));
      if (!cityStyle(q.x, q.z)) continue;
      rTot++;
      totalLen++;
      if (nearestLampDist(q.x, q.z, 80) <= 30) {
        rLit++;
        litLen++;
      }
    }
    if (rTot > 0 && rLit / rTot < 0.7) darkStreets.push(`${road.id}:${((100 * rLit) / rTot).toFixed(0)}%`);
  }
  const pct = (100 * litLen) / Math.max(1, totalLen);
  console.log(`town street length within 30 m of a lamp: ${pct.toFixed(2)}% (worst streets: ${darkStreets.slice(0, 8).join(', ')})`);

  const darkExits = [];
  let worstExit = 0;
  for (const road of ground.roads.roads) {
    const sl = road.def.slip;
    if (!sl || sl.kind !== 'exit') continue;
    const q = road.path.sample(sl.rampNose);
    const d = nearestLampDist(q.x, q.z, 80);
    if (d > worstExit) worstExit = d;
    if (d > 15) darkExits.push(`${road.id} d=${d.toFixed(1)}m`);
  }
  console.log(`worst exit nose lamp dist=${worstExit.toFixed(1)}m, over 15m=${darkExits.length}`);
  assert.deepEqual(darkNodes, [], `town lit crossings > 25 m from a lamp: ${darkNodes.slice(0, 10).join(', ')}`);
  // Beside the mouth of a passage its own lamps stand, which do not count here.
  assert.ok(pct >= 94.5, `only ${pct.toFixed(2)}% of town street length is within 30 m of a lamp`);
  assert.deepEqual(darkExits, [], `exit noses > 15 m from a lamp: ${darkExits.join(', ')}`);
});

test('no lamp pole sits in a carriageway, run-in, door, or unauthorized forest/mountain road', () => {
  const NO_DOOR = new Set(['parking', 'garden', 'yard']);
  const BCELL = 32;
  const bldgGrid = new Map();
  for (const b of world.buildings) {
    if (NO_DOOR.has(b.kind)) continue;
    const r = Math.hypot(b.w, b.d) * 0.5 + 4;
    for (let dz = Math.floor((b.z - r) / BCELL); dz <= Math.floor((b.z + r) / BCELL); dz++) {
      for (let dx = Math.floor((b.x - r) / BCELL); dx <= Math.floor((b.x + r) / BCELL); dx++) {
        const k = `${dx},${dz}`;
        let list = bldgGrid.get(k);
        if (!list) bldgGrid.set(k, (list = []));
        list.push(b);
      }
    }
  }
  const SCELL = 16;
  const sigGrid = new Map();
  for (const sg of signals) {
    const k = `${Math.floor(sg.px / SCELL)},${Math.floor(sg.pz / SCELL)}`;
    let list = sigGrid.get(k);
    if (!list) sigGrid.set(k, (list = []));
    list.push(sg);
  }
  const runInLots = ground.lots.filter((pad) => pad.lot.kind === 'garage' || pad.lot.kind === 'hideout' || pad.lot.kind === 'hide');
  const inRoad = [];
  const inRun = [];
  const inDoor = [];
  const nearSig = [];
  const badWild = [];

  const allowedWild = ground.roads.roads
    .filter((r) => (r.def.cls === 'mountain' || r.def.cls === 'forest') && r.def.lamps?.length)
    .flatMap((r) => r.def.lamps.map((run) => ({
      road: r,
      s0: run.all ? 0 : r.path.nearest(run.from[0], run.from[1]).s - 6,
      s1: run.all ? r.path.length : r.path.nearest(run.to[0], run.to[1]).s + 6,
    })));
  const wildRoads = ground.roads.roads.filter((r) => r.def.cls === 'mountain' || r.def.cls === 'forest');

  for (const l of world.lamps) {
    const nearMedian = ground.roads.roads.some((r) => {
      if (!r.def.median) return false;
      const h = r.path.nearest(l.x, l.z);
      return Math.abs(r.heightAt(h.s) - l.y) < 1 && Math.abs(Math.hypot(h.x - l.x, h.z - l.z) - (r.hwAt(h.s) + r.def.median / 2)) < 0.8;
    });
    if (!nearMedian && ground.roads.carriageway(l.x, l.z, 0.2, l.y)) inRoad.push(`(${l.x.toFixed(1)}, ${l.y.toFixed(1)}, ${l.z.toFixed(1)})`);
    for (const pad of runInLots) {
      if (Math.abs(l.x - pad.cx) < pad.hw + pad.hd + 24 && Math.abs(l.z - pad.cz) < pad.hw + pad.hd + 24 && inRunIn(pad, l.x, l.z)) {
        inRun.push(`${pad.lot.id} (${l.x.toFixed(1)}, ${l.z.toFixed(1)})`);
      }
    }
    for (const b of bldgGrid.get(`${Math.floor(l.x / BCELL)},${Math.floor(l.z / BCELL)}`) || []) {
      if (Math.abs(b.y - l.y) > 6) continue;
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      const dx = l.x - b.x;
      const dz = l.z - b.z;
      const u = dx * c - dz * s;
      const v = dx * s + dz * c;
      if (Math.hypot(u, v - b.d * 0.5) < 3.0) inDoor.push(`${b.kind} (${l.x.toFixed(1)}, ${l.z.toFixed(1)})`);
    }
    const scx = Math.floor(l.x / SCELL);
    const scz = Math.floor(l.z / SCELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const sg of sigGrid.get(`${scx + dx},${scz + dz}`) || []) {
          if (Math.abs(sg.py + 1 - l.y) < 6 && Math.hypot(sg.px - l.x, sg.pz - l.z) < 1.5) {
            nearSig.push(`${sg.road} d=${Math.hypot(sg.px - l.x, sg.pz - l.z).toFixed(2)}m at (${l.x.toFixed(1)}, ${l.z.toFixed(1)})`);
          }
        }
      }
    }
    for (const r of wildRoads) {
      if (r.def.ford) continue;
      const h = r.path.nearest(l.x, l.z);
      const d = Math.hypot(h.x - l.x, h.z - l.z);
      if (d > r.hwAt(h.s) + r.walk + 3.5 || Math.abs(r.heightAt(h.s) - l.y) > 3) continue;
      const ok = allowedWild.some((a) => a.road === r && h.s >= a.s0 && h.s <= a.s1);
      // Lamps placed on another lit road near a junction with a forest/mountain road belong to that road.
      const onOtherLit = ground.roads.roads.some((o) => {
        if (o === r || o.def.cls === 'forest' || o.def.cls === 'mountain') return false;
        const oh = o.path.nearest(l.x, l.z);
        return Math.hypot(oh.x - l.x, oh.z - l.z) <= o.hwAt(oh.s) + o.walk + 4 && Math.abs(o.heightAt(oh.s) - l.y) < 3;
      });
      if (!ok && !onOtherLit) badWild.push(`${r.id} s=${h.s.toFixed(0)} (${l.x.toFixed(1)}, ${l.z.toFixed(1)})`);
    }
  }
  console.log(`pole checks: inRoad=${inRoad.length} inRunIn=${inRun.length} inDoor=${inDoor.length} nearSignal=${nearSig.length} badWild=${badWild.length}`);
  assert.deepEqual(inRoad, [], `lamp poles in carriageway: ${inRoad.slice(0, 10).join(', ')}`);
  assert.deepEqual(inRun, [], `lamp poles in run-in: ${inRun.slice(0, 10).join(', ')}`);
  assert.deepEqual(inDoor, [], `lamp poles within 3 m of door: ${inDoor.slice(0, 10).join(', ')}`);
  assert.deepEqual(nearSig, [], `lamp poles within 1.5 m of signal pole: ${nearSig.slice(0, 10).join(', ')}`);
  assert.deepEqual(badWild, [], `lamps on unauthorized forest/mountain road: ${badWild.slice(0, 10).join(', ')}`);
});

test('pool grid drops lights in at most 10 cells', () => {
  const half = WORLD_HALF + 100;
  const pg = poolGrid(world.lights, half);
  const x0 = -half;
  const dims = pg.dims;
  const counts = new Map();
  for (const l of world.lights) {
    const r = l.range;
    const c0 = Math.max(0, Math.floor((l.x - r - x0) / POOL_CELL));
    const c1 = Math.min(dims - 1, Math.floor((l.x + r - x0) / POOL_CELL));
    const r0 = Math.max(0, Math.floor((l.z - r - x0) / POOL_CELL));
    const r1 = Math.min(dims - 1, Math.floor((l.z + r - x0) / POOL_CELL));
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = x0 + (cx + 0.5) * POOL_CELL;
        const mz = x0 + (cz + 0.5) * POOL_CELL;
        const nx = Math.max(Math.abs(l.x - mx) - POOL_CELL / 2, 0);
        const nz = Math.max(Math.abs(l.z - mz) - POOL_CELL / 2, 0);
        if (Math.hypot(nx, nz) >= r) continue;
        const key = cz * dims + cx;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  }
  const over = [...counts.entries()].filter(([, n]) => n > POOL_PER_CELL).sort((a, b) => b[1] - a[1]);
  const dropped = over.reduce((s, [, n]) => s + n - POOL_PER_CELL, 0);
  console.log(`poolGrid(perCell=${POOL_PER_CELL}): nonEmpty=${counts.size} overflowCells=${over.length} droppedSlots=${dropped} maxInCell=${over[0]?.[1] ?? 0}`);
  for (const [key, n] of over.slice(0, 10)) {
    const cx = key % dims;
    const cz = Math.floor(key / dims);
    console.log(`  cell (${(x0 + (cx + 0.5) * POOL_CELL).toFixed(0)}, ${(x0 + (cz + 0.5) * POOL_CELL).toFixed(0)}): ${n} lights`);
  }
  assert.ok(over.length <= 10, `${over.length} poolGrid cells exceed ${POOL_PER_CELL} lights (${dropped} slots dropped)`);
});

test('night sea colors and moon glint match brief', () => {
  assert.deepEqual([...BAND_COLORS.night], [0x111d30, 0x0c1626, 0x08101d, 0x050a14]);
  assert.equal(GLINT_COLOR.moon, 0x7f93b8);
  assert.equal(POOL_PER_CELL, 16);
});
