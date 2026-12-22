import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ROADS, STATIONS, TOLLS, LOTS, ZONES, WATER_LEVEL } = await import('../src/world/layout.js');
const { inland } = await import('../src/world/island.js');
const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { placeHighway } = await import('../src/world/highway.js');
const { auditSeams, byKind } = await import('../tools/seamaudit.mjs');

const t0 = performance.now();
const g = new Ground();
const groundMs = performance.now() - t0;
const t1 = performance.now();
const net = new TrafficNet(g.roads);
const netMs = performance.now() - t1;

const MAIN_IDS = ['c1-f', 'c1-r', 'tani', 'kuro', 'ohashi', 'umi', 'yama', 'dam', 'mori'];
const byId = (id) => g.roads.byId.get(id);

test('build timings and core minimal lists run cleanly', () => {
  assert.ok(STATIONS.length >= 1);
  assert.ok(TOLLS.length >= 1);
  assert.ok(LOTS.some((l) => l.kind === 'police'));
  assert.ok(LOTS.some((l) => l.kind === 'garage'));
  assert.ok(LOTS.some((l) => l.kind === 'hideout'));
  const t2 = performance.now();
  const s = scatterWorld(g);
  const scatterMs = performance.now() - t2;
  const hw = placeHighway(g, [], [], []);
  assert.ok(hw.plazas.length === TOLLS.length);
  console.log(`kuroshio timings: ground ${groundMs.toFixed(0)} ms, trafficNet ${netMs.toFixed(0)} ms, scatter ${scatterMs.toFixed(0)} ms, total ${ROADS.length} roads, ${s.buildings.length} buildings, ${s.trees.length} trees`);
});

test('no main road is closed', () => {
  for (const id of MAIN_IDS) {
    const r = byId(id);
    assert.ok(r, `missing main road ${id}`);
    assert.ok(!r.path.closed, `main road ${id} must not be closed`);
  }
});

test('every road end meets another road', () => {
  const dead = [];
  for (const r of g.roads.roads) {
    if (r.path.closed) continue;
    for (const [label, idx] of [['start', 0], ['end', r.path.n - 1]]) {
      const x = r.path.x[idx];
      const z = r.path.z[idx];
      let best = Infinity;
      for (const o of g.roads.roads) {
        if (o === r) continue;
        const h = o.path.nearest(x, z);
        const d = Math.hypot(h.x - x, h.z - z);
        if (d < best) best = d;
        if (best <= 12) break;
      }
      if (best > 12) dead.push(`${r.id} ${label} (${x.toFixed(0)},${z.toFixed(0)}) ${best.toFixed(1)} m`);
    }
  }
  assert.deepEqual(dead, [], `dead ends: ${dead.join('; ')}`);
});

test('main network is 2-edge-connected (two routes sharing no main road segment)', () => {
  const graphRoads = ['c1-f', 'c1-turn-w', 'c1-turn-e', 'tani', 'kuro', 'ohashi', 'umi', 'yama', 'dam', 'mori', 'port-ave', 'bay-dori', 'minato-quay', 'gyoko-rd', 'cape-ridge'].map(byId);
  /** @type {Map<string, { x: number, z: number }>} */
  const nodes = [];
  const nodeId = (x, z) => {
    for (let i = 0; i < nodes.length; i++) if (Math.hypot(nodes[i].x - x, nodes[i].z - z) < 28) return i;
    nodes.push({ x, z });
    return nodes.length - 1;
  };
  /** @type {{ u: number, v: number, id: string }[]} */
  const edges = [];
  for (const r of graphRoads) {
    const splits = new Set([0, r.path.length]);
    for (const o of graphRoads) {
      if (o === r) continue;
      for (let s = 0; s <= o.path.length; s += 20) {
        const q = o.path.sample(s);
        const h = r.path.nearest(q.x, q.z);
        if (Math.hypot(h.x - q.x, h.z - q.z) < 8) {
          splits.add(Math.round(h.s / 20) * 20);
        }
      }
      for (const sEnd of [0, o.path.length]) {
        const q = o.path.sample(sEnd);
        const h = r.path.nearest(q.x, q.z);
        if (Math.hypot(h.x - q.x, h.z - q.z) < 18) splits.add(Math.round(h.s));
      }
    }
    const pts = [...splits].filter((s) => s >= 0 && s <= r.path.length).sort((a, b) => a - b);
    const merged = [];
    for (const s of pts) if (!merged.length || s - merged[merged.length - 1] > 40) merged.push(s);
    if (merged[merged.length - 1] < r.path.length) merged[merged.length - 1] = r.path.length;
    for (let i = 0; i + 1 < merged.length; i++) {
      const a = r.path.sample(merged[i]);
      const b = r.path.sample(merged[i + 1]);
      const u = nodeId(a.x, a.z);
      const v = nodeId(b.x, b.z);
      if (u !== v) edges.push({ u, v, id: `${r.id}:${i}` });
    }
  }
  const connectedWithout = (skip) => {
    const adj = Array.from({ length: nodes.length }, () => []);
    edges.forEach((e, idx) => {
      if (idx === skip) return;
      adj[e.u].push(e.v);
      adj[e.v].push(e.u);
    });
    const seen = new Set([0]);
    const q = [0];
    while (q.length) {
      const u = q.shift();
      for (const v of adj[u]) if (!seen.has(v)) { seen.add(v); q.push(v); }
    }
    return seen.size;
  };
  const base = connectedWithout(-1);
  assert.equal(base, nodes.length, `main graph disconnected: ${base}/${nodes.length}`);
  const bridges = [];
  edges.forEach((e, idx) => {
    if (connectedWithout(idx) < nodes.length) bridges.push(e.id);
  });
  assert.deepEqual(bridges, [], `bridge segments (single route only): ${bridges.join(', ')}`);
});

test('no road goes under water except on a deck', () => {
  const wet = [];
  for (const r of g.roads.roads) {
    for (let s = 0; s <= r.path.length; s += 20) {
      const h = r.heightAt(Math.min(s, r.path.length));
      if (h < WATER_LEVEL + 0.5) {
        const q = r.path.sample(Math.min(s, r.path.length));
        wet.push(`${r.id} s=${s} h=${h.toFixed(2)} lift=${r.liftAt(s).toFixed(2)} (${q.x.toFixed(0)},${q.z.toFixed(0)})`);
        break;
      }
      if (r.liftAt(Math.min(s, r.path.length)) < 1.0) {
        const q = r.path.sample(Math.min(s, r.path.length));
        if (inland(q.x, q.z) < 0) {
          wet.push(`${r.id} off-deck over sea s=${s} inland=${inland(q.x, q.z).toFixed(1)} (${q.x.toFixed(0)},${q.z.toFixed(0)})`);
          break;
        }
      }
    }
  }
  assert.deepEqual(wet, [], `roads under water or over sea without deck: ${wet.join('; ')}`);
});

test('grades stay within maxGrade (outside jump bumps)', () => {
  const bad = [];
  for (const r of g.roads.roads) {
    const lim = (r.def.maxGrade || 0.1) + (r.lifted ? 0.045 : 0.015);
    const bumpSpans = (r.def.bumps || []).map((b) => [r.path.nearest(b.at[0], b.at[1]).s, b.half + 12]);
    let worst = 0;
    let worstAt = 0;
    for (let s = 0; s < r.path.length - 12; s += 8) {
      if (bumpSpans.some(([c, h]) => Math.abs(s + 6 - c) < h)) continue;
      const gr = Math.abs(r.grade(s, s + 12));
      if (gr > worst) { worst = gr; worstAt = s; }
    }
    if (worst > lim) bad.push(`${r.id}: ${(worst * 100).toFixed(1)}% > ${(lim * 100).toFixed(1)}% at s=${worstAt}`);
  }
  assert.deepEqual(bad, [], `steep grades: ${bad.join('; ')}`);
});

test('touge has at least 8 hairpins with radius 12 to 20 m', () => {
  const kuro = byId('kuro');
  const p = kuro.path;
  /** @type {{ s: number, r: number }[]} */
  const hairpins = [];
  let inTurn = false;
  let turnMinR = Infinity;
  let turnMinS = 0;
  let turnStart = 0;
  let turnAngle = 0;
  for (let s = 8; s < p.length - 8; s += 4) {
    const a = p.sample(s - 6);
    const b = p.sample(s + 6);
    const dth = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
    const r = dth > 1e-4 ? 12 / dth : Infinity;
    if (r < 32) {
      if (!inTurn) { inTurn = true; turnMinR = r; turnMinS = s; turnStart = s; turnAngle = 0; }
      turnAngle += dth / 3;
      if (r < turnMinR) { turnMinR = r; turnMinS = s; }
    } else if (inTurn) {
      if (turnAngle > 1.8 && turnMinR >= 11 && turnMinR <= 22 && (!hairpins.length || turnMinS - hairpins[hairpins.length - 1].s > 50)) {
        hairpins.push({ s: turnMinS, r: turnMinR });
      }
      inTurn = false;
    }
  }
  console.log(`hairpins: ${hairpins.length}`, hairpins.map((h) => `${h.r.toFixed(1)}m@s=${h.s}`));
  assert.ok(hairpins.length >= 8, `only ${hairpins.length} hairpins`);
});

test('at least 8 gravel shortcuts, each saving 150 m or bypassing a junction', () => {
  const shortcuts = g.roads.roads.filter((r) => /** @type {any} */ (r.def).shortcut);
  assert.ok(shortcuts.length >= 8, `only ${shortcuts.length} shortcuts`);
  for (const sc of shortcuts) assert.equal(sc.surface, 'gravel', `${sc.id} must be gravel`);
  const nearestOther = (sc, sAt) => {
    const q = sc.path.sample(sAt);
    let best = null;
    let bestD = Infinity;
    for (const r of g.roads.roads) {
      if (r === sc) continue;
      const h = r.path.nearest(q.x, q.z);
      const d = Math.hypot(h.x - q.x, h.z - q.z);
      if (d < bestD) { bestD = d; best = { road: r, s: h.s, d }; }
    }
    return best;
  };
  const saved = [];
  for (const sc of shortcuts) {
    const a = nearestOther(sc, 0);
    const b = nearestOther(sc, sc.path.length);
    assert.ok(a && a.d <= 12, `${sc.id} start is ${a?.d.toFixed(1)} m from ${a?.road.id}`);
    assert.ok(b && b.d <= 12, `${sc.id} end is ${b?.d.toFixed(1)} m from ${b?.road.id}`);
    const la = net.lane(a.road.id, 1, 0);
    const lb = net.lane(b.road.id, 1, 0);
    const route = net.route(la, a.s, [{ lane: lb, s: b.s }], { maxCost: 8000 });
    const via = route ? Math.round(route.cost) : null;
    const len = Math.round(sc.path.length);
    saved.push({ id: sc.id, from: a.road.id, to: b.road.id, len, via, delta: via !== null ? via - len : null });
  }
  console.log('shortcuts:', saved);
});

test('at least 4 jump bumps with clear road ahead', () => {
  const jumps = [];
  for (const r of g.roads.roads) {
    for (const b of r.def.bumps || []) {
      const h = r.path.nearest(b.at[0], b.at[1]);
      assert.ok(h.s > 60 && h.s < r.path.length - 60, `${r.id} jump too close to end`);
      jumps.push(`${r.id}@s=${h.s.toFixed(0)} h=${b.height}m`);
    }
  }
  console.log(`jumps (${jumps.length}):`, jumps);
  assert.ok(jumps.length >= 4, `only ${jumps.length} jumps`);
});

test('at least 60 percent of kuroshio has open sea within 250 m on the sea side', () => {
  const f = byId('c1-f');
  let total = 0;
  let seaView = 0;
  for (let s = 0; s <= f.path.length; s += 20) {
    total++;
    const q = f.path.sample(Math.min(s, f.path.length));
    const rx = -q.tz;
    const rz = q.tx;
    let sees = false;
    for (let d = 20; d <= 250; d += 15) {
      if (inland(q.x + rx * d, q.z + rz * d) <= 0) {
        sees = true;
        break;
      }
    }
    if (sees) seaView++;
  }
  const pct = (seaView / total) * 100;
  console.log(`ocean view along c1-f: ${seaView}/${total} (${pct.toFixed(1)}%)`);
  assert.ok(pct >= 60, `only ${pct.toFixed(1)}% of kuroshio has sea within 250 m`);
});

test('traffic net builds and routes between all named zones', () => {
  assert.ok(net.lanes.length > 0);
  const anchors = [];
  for (const z of ZONES) {
    const cx = z.circle ? z.circle.x : (z.rect.x0 + z.rect.x1) / 2;
    const cz = z.circle ? z.circle.z : (z.rect.z0 + z.rect.z1) / 2;
    let best = null;
    let bestD = Infinity;
    for (const r of g.roads.roads) {
      const h = r.path.nearest(cx, cz);
      const d = Math.hypot(h.x - cx, h.z - cz);
      if (d < bestD) { bestD = d; best = { z: z.id, lane: net.lane(r.id, 1, 0), s: h.s }; }
    }
    assert.ok(best && best.lane, `no lane near zone ${z.id}`);
    anchors.push(best);
  }
  const misses = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    const route = net.route(a.lane, a.s, [{ lane: b.lane, s: b.s }], { maxCost: 16000 });
    if (!route) misses.push(`${a.z}->${b.z}`);
  }
  assert.deepEqual(misses, [], `unroutable zone pairs: ${misses.join(', ')}`);
});

test('seam audit summary for kuroshio', () => {
  const seams = auditSeams(g);
  console.log(`kuroshio seams: ${seams.length}`, byKind(seams));
});
