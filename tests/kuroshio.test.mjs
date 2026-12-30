import '../tools/kuroshio-hook.mjs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

registerHooks({
  load(url, context, nextLoad) {
    const res = nextLoad(url, context);
    if (url.endsWith('/src/world/kuroshio/layout.js') && res.source) {
      const src = String(res.source);
      if (!src.includes('export const FENCED')) {
        return { ...res, source: `${src}\nexport const FENCED = true;\n` };
      }
    }
    return res;
  },
});

const { ROADS, STATIONS, TOLLS, LOTS, ZONES, WATER_LEVEL, LANDMARK_MODELS, cityStyle } = await import('../src/world/layout.js');
const { Colliders } = await import('../src/world/collision.js');
const { laybyPostPos } = await import('../src/world/scatter.js');
const { UNDERCOVER_KIND, laybySpots } = await import('../src/police/undercover.js');
const { UNIT_BY_ID } = await import('../src/police/units.js');
const { BREAKER_KINDS, MAX_REACH, inBreakerZone, placeBreakers } = await import('../src/world/breakers.js');
const { padDistance, padHeight } = await import('../src/world/ground.js');
const { isFenced } = await import('../src/world/fences.js');
const { inland } = await import('../src/world/island.js');
const { RoadNetwork, SKIRT } = await import('../src/world/roads.js');
const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { KIND_BY_ID, RIVALS } = await import('../src/traffic/kinds.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { SEA_ROADS, TREE } = await import('../src/world/forest.js');
const { placeHighway } = await import('../src/world/highway.js');
const { EnvMap } = await import('../src/audio/env.js');
const { auditSeams, byKind } = await import('../tools/seamaudit.mjs');
const { auditProps } = await import('../tools/propaudit.mjs');

const t0 = performance.now();
const g = new Ground();
const groundMs = performance.now() - t0;
const t1 = performance.now();
const net = new TrafficNet(g.roads);
const netMs = performance.now() - t1;

const MAIN_IDS = [
  'c1-f', 'c1-r', 'minato', 'ohashi', 'tani', 'umi', 'hama', 'iso', 'chuo', 'misaki',
  'kaze', 'tanada', 'chaya', 'kuro', 'yama', 'dam', 'mori', 'unkai', 'oku', 'shiramine', 'minori', 'shima', 'hoshi-oki', 'marina', 'hoshimi',
];
const byId = (id) => g.roads.byId.get(id);

test('build timings and core lists run cleanly', () => {
  assert.equal(STATIONS.length, 18);
  assert.equal(TOLLS.length, 1);
  assert.ok(LOTS.some((l) => l.kind === 'police'));
  assert.ok(LOTS.some((l) => l.kind === 'garage'));
  assert.ok(LOTS.some((l) => l.kind === 'hideout'));
  assert.equal(g.pads[0].id, STATIONS[0].id);
  const t2 = performance.now();
  const s = scatterWorld(g);
  const scatterMs = performance.now() - t2;
  const hw = placeHighway(g, [], [], []);
  assert.equal(hw.plazas.length, TOLLS.length);
  const env = new EnvMap(s.trees);
  const sample = env.at(g.pads[0].cx, g.pads[0].cz);
  assert.ok(sample.forest >= 0 && sample.forest <= 1);
  assert.ok(sample.town >= 0 && sample.town <= 1);
  assert.ok(sample.water >= 0 && sample.water <= 1);
  console.log(`kuroshio timings: ground ${groundMs.toFixed(0)} ms, trafficNet ${netMs.toFixed(0)} ms, scatter ${scatterMs.toFixed(0)} ms, total ${ROADS.length} roads, ${s.buildings.length} buildings, ${s.trees.length} trees`);
});

test('coastline land and sea checks match design', () => {
  assert.ok(inland(1000, 1900) < 0, 'bay [1000, 1900] must be sea');
  assert.ok(inland(-4110, -6) < 0 && inland(0, -4080) < 0, 'nothing lies off the west and the north coast');
  assert.ok(inland(3000, 2600) > 400, 'nor is Hoshi Island small');
  assert.ok(inland(1900, 1500) > 0, 'Hoshi Island [1900, 1500] must be land');
  assert.ok(inland(-2350, 2590) > 250, `inland(-2350, 2590) was ${inland(-2350, 2590).toFixed(1)}`);
});

test('no main road is closed', () => {
  for (const id of MAIN_IDS) {
    const r = byId(id);
    assert.ok(r, `missing main road ${id}`);
    assert.ok(!r.path.closed, `main road ${id} must not be closed`);
  }
});

test('every non-street road end meets another road', () => {
  const dead = [];
  for (const r of g.roads.roads) {
    // The road out to the ocean line's one interchange at sea stops on its island, past the last ramp.
    if (r.path.closed || r.def.cls === 'street' || r.id === 'shirahama-oki') continue;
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

test('main network is 2-edge-connected (no bridge segments)', () => {
  const graphRoads = MAIN_IDS.filter((id) => id !== 'c1-r').map(byId);
  const stubF = byId('c1-start-f');
  const stubOrigin = byId(stubF.def.link.from.id).path.sample(stubF.def.link.from.s);
  /** @type {{ x: number, z: number }[]} */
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
    if (r.id === stubF.def.link.from.id) splits.add(Math.round(stubF.def.link.from.s));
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
      const a = r.id === 'c1-f' && merged[i] === 0 ? stubOrigin : r.path.sample(merged[i]);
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
      // Planks lie 1.9 m high from the beach on, wherever the sea begins under them.
      if (r.surface !== 'wood' && r.liftAt(Math.min(s, r.path.length)) < 1.0) {
        const q = r.path.sample(Math.min(s, r.path.length));
        // The ledge of the sea cave is rock 5 m high outside of the drawn coast.
        if (inland(q.x, q.z) < 0 && g.hf.at(q.x, q.z) < WATER_LEVEL + 3) {
          wet.push(`${r.id} off-deck over sea s=${s} inland=${inland(q.x, q.z).toFixed(1)} (${q.x.toFixed(0)},${q.z.toFixed(0)})`);
          break;
        }
      }
    }
  }
  assert.deepEqual(wet, [], `roads under water or over sea without deck: ${wet.join('; ')}`);
});

test('grades stay within maxGrade (outside jump bumps, allowing two SAKAMACHI streets to 12 percent and kasumi to 5.5 percent in its last 40 m at unkai T)', () => {
  const bad = [];
  const sakaSteep = [];
  for (const r of g.roads.roads) {
    const lim = (r.def.maxGrade || 0.1) + (r.lifted ? 0.045 : 0.015);
    const bumpSpans = (r.def.bumps || []).map((b) => [r.path.nearest(b.at[0], b.at[1]).s, b.half + 12]);
    let worst = -Infinity;
    let worstAt = 0;
    for (let s = 0; s < r.path.length - 12; s += 8) {
      if (bumpSpans.some(([c, h]) => Math.abs(s + 6 - c) < h)) continue;
      const gr = Math.abs(r.grade(s, s + 12));
      const allowed = r.id === 'kasumi' && s >= r.path.length - 40 ? 0.055 : lim;
      if (gr > allowed && gr > worst) { worst = gr; worstAt = s; }
    }
    if (worst > lim) {
      if (r.id.startsWith('saka-') && worst <= 0.125) sakaSteep.push(`${r.id}:${(worst * 100).toFixed(1)}%`);
      else bad.push(`${r.id}: ${(worst * 100).toFixed(1)}% > ${(lim * 100).toFixed(1)}% at s=${worstAt}`);
    }
  }
  assert.ok(sakaSteep.length <= 2, `too many steep saka streets: ${sakaSteep.join(', ')}`);
  assert.deepEqual(bad, [], `steep grades: ${bad.join('; ')}`);
});

test('touge has 11 hairpins by its own count with radius 12 to 20 m', () => {
  const kuro = byId('kuro');
  const p = kuro.path;
  /** @type {{ s: number, r: number }[]} */
  const hairpins = [];
  let inTurn = false;
  let turnMinR = Infinity;
  let turnMinS = 0;
  let turnAngle = 0;
  for (let s = 8; s < p.length - 8; s += 4) {
    const a = p.sample(s - 6);
    const b = p.sample(s + 6);
    const dth = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
    const r = dth > 1e-4 ? 12 / dth : Infinity;
    if (r < 32) {
      if (!inTurn) { inTurn = true; turnMinR = r; turnMinS = s; turnAngle = 0; }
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
  assert.equal(hairpins.length, 11, `expected 11 hairpins, got ${hairpins.length}`);
});

test('11 kept shortcuts (3 gravel tracks, 8 paved lanes) all meet another road at both ends', () => {
  const shortcuts = g.roads.roads.filter((r) => /** @type {any} */ (r.def).shortcut);
  const keptGravel = new Set(['sc-kohan', 'sc-kohama', 'sc-ryoshi']);
  assert.equal(shortcuts.length, 11, `expected 11 shortcuts, got ${shortcuts.length}`);
  for (const sc of shortcuts) {
    const want = keptGravel.has(sc.id) ? 'gravel' : 'asphalt';
    assert.equal(sc.surface, want, `${sc.id} must be ${want}`);
  }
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
  for (const sc of shortcuts) {
    const a = nearestOther(sc, 0);
    const b = nearestOther(sc, sc.path.length);
    assert.ok(a && a.d <= 12, `${sc.id} start is ${a?.d.toFixed(1)} m from ${a?.road.id}`);
    assert.ok(b && b.d <= 12, `${sc.id} end is ${b?.d.toFixed(1)} m from ${b?.road.id}`);
  }
});

test('5 jumps on the roads and one in the yard of every long track, with clear road ahead', () => {
  const jumps = [];
  for (const r of g.roads.roads) {
    for (const b of r.def.bumps || []) {
      const h = r.path.nearest(b.at[0], b.at[1]);
      assert.ok(h.s > 60 && h.s < r.path.length - 60, `${r.id} jump too close to end`);
      jumps.push(`${r.id}@s=${h.s.toFixed(0)} h=${b.height}m`);
    }
  }
  console.log(`jumps (${jumps.length}):`, jumps);
  assert.equal(jumps.length, 10, `expected 10 jumps, got ${jumps.length}`);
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

test('traffic net builds and routes between all named zones without streets', () => {
  assert.ok(net.lanes.length > 0);
  const netCore = new TrafficNet(new RoadNetwork(ROADS.filter((r) => r.cls !== 'street')));
  const anchors = [];
  for (const z of ZONES) {
    const cx = z.circle ? z.circle.x : (z.rect.x0 + z.rect.x1) / 2;
    const cz = z.circle ? z.circle.z : (z.rect.z0 + z.rect.z1) / 2;
    let best = null;
    let bestD = Infinity;
    for (const r of netCore.network.roads) {
      const h = r.path.nearest(cx, cz);
      const d = Math.hypot(h.x - cx, h.z - cz);
      if (d < bestD) { bestD = d; best = { z: z.id, lane: netCore.lane(r.id, 1, 0), s: h.s }; }
    }
    assert.ok(best && best.lane, `no lane near zone ${z.id}`);
    anchors.push(best);
  }
  const misses = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    const route = netCore.route(a.lane, a.s, [{ lane: b.lane, s: b.s }], { maxCost: 16000 });
    if (!route) misses.push(`${a.z}->${b.z}`);
  }
  assert.deepEqual(misses, [], `unroutable zone pairs: ${misses.join(', ')}`);
});

test('seam audit has no high step faults and matches design count', () => {
  const seams = auditSeams(g);
  const kinds = byKind(seams);
  console.log(`kuroshio seams: ${seams.length}`, kinds);
  // Four lanes everywhere (0.23.0): three low steps where a wide street meets a slope.
  const steps = seams.filter((f) => f.kind === 'step');
  assert.ok(steps.length <= 3 && steps.every((f) => f.depth < 0.3), `steps: ${steps.map((f) => `${f.road} ${f.depth.toFixed(2)} m`).join(', ')}`);
  assert.ok(seams.length <= 10, `expected 10 seam faults, got ${seams.length}`);
  // CHUO-DORI's first two crossings lie 32 m apart: the 1.8 m of curb between them reach 0.6 m into MINATO-DORI.
  for (const f of seams.filter((s) => s.kind === 'walk')) assert.ok(f.depth < (f.road === 'chuo' && f.other === 'minato' ? 0.6 : 0.3), `a curb across ${f.other} from ${f.road}, ${f.depth.toFixed(1)} m in`);
});

test('every landmark is placed, its trees cleared and its colliders off every lane', () => {
  const models = Object.fromEntries(LANDMARK_MODELS.map(({ model }) => [
    model, JSON.parse(readFileSync(new URL(`../assets/models/${model}.json`, import.meta.url), 'utf8')),
  ]));
  const bare = scatterWorld(g);
  const full = scatterWorld(g, { models });
  assert.equal(full.landmarks.length, LANDMARK_MODELS.length);
  assert.ok(full.boxes.length > bare.boxes.length + 20, 'the landmarks bring their colliders');
  assert.ok(full.lights.length > bare.lights.length + 10, 'the landmarks bring their lights');
  for (const l of full.landmarks) {
    assert.ok(Number.isFinite(l.y) && Number.isFinite(l.yaw), `${l.model} has a height and a heading`);
    for (const t of full.trees) assert.ok(Math.hypot(t.x - l.x, t.z - l.z) > l.clear, `a tree stands in ${l.model}`);
  }
  assert.deepEqual(auditProps(g, net, full).map((f) => `${f.kind} ${f.shape} in ${f.where} at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}`), []);
});

test('a slip road and the deck it leaves have no wall between them, and keep their outer walls', () => {
  const w = scatterWorld(g);
  const deck = (id) => w.bridges.find((b) => b.road.id === id && !b.riverSpans?.length && b.open.flat().some(Boolean));
  for (const id of ['ic-city-fx', 'ic-city-fn', 'ic-city-rx', 'ic-city-rn']) {
    const b = deck(id);
    assert.ok(b, `${id} opens to its carriageway`);
    assert.ok(b.open[1].some(Boolean) && b.open[1].some((o) => !o), `${id} has its inner wall only past the nose`);
    assert.ok(!b.open[0].some(Boolean), `${id} keeps its outer wall`);
  }
  for (const id of ['c1-f', 'c1-r']) assert.ok(deck(id).open[0].some((o) => !o), `${id} keeps its wall away from the ramps`);
});

test('the bridge towers and the road torii leave the road clear', () => {
  const box = (/** @type {any} */ l) => {
    const m = JSON.parse(readFileSync(new URL(`../assets/models/${l.model}.json`, import.meta.url), 'utf8'));
    return { ...m, position: m.position.map((v, i) => (i % 3 ? v : v * (l.wide ?? 1))) };
  };
  /** Lowest point over the road's middle `half` meters, above `floor`. */
  const inside = (m, half, y0, y1) => {
    const p = m.position;
    let n = 0;
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < half && p[i + 1] > y0 && p[i + 1] < y1) n++;
    return n;
  };
  const ohashi = byId('ohashi');
  for (const l of LANDMARK_MODELS.filter((d) => d.model === 'kuro_bridge_tower')) {
    const deck = ohashi.heightAt(ohashi.path.nearest(l.x, l.z).s) - WATER_LEVEL;
    assert.equal(inside(box(l), ohashi.hw + SKIRT + 1, deck - 1.25, deck + 6.5), 0, `the tower stands in the deck at ${deck.toFixed(1)} m`);
  }
  assert.equal(inside(box(LANDMARK_MODELS.find((d) => d.model === 'kuro_torii_road')), byId('tani').hw + 1, -0.1, 6), 0, 'the torii clears 6 m');
});

test('the harbors: cables clear of the deck, the cranes on the apron, nothing growing on it', () => {
  const w = scatterWorld(g);
  const { harbors } = w;
  const ohashi = byId('ohashi');
  assert.ok(harbors.cables.length > 600 && harbors.cables.every(Number.isFinite));
  for (let i = 0; i < harbors.cables.length; i += 3) {
    const [x, y, z] = harbors.cables.slice(i, i + 3);
    const h = ohashi.path.nearest(x, z);
    assert.ok(Math.hypot(h.x - x, h.z - z) > ohashi.hw + 0.3, `a cable hangs over the road at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    assert.ok(y > ohashi.heightAt(h.s) + 0.5, `a cable dips under the deck at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
  const { apron } = harbors;
  const on = w.landmarks.filter((l) => l.model === 'kuro_crane' || l.model === 'kuro_containers');
  for (const l of on) assert.equal(l.y, apron.top, `${l.model} stands on the apron`);
  for (let x = apron.x0; x <= apron.x1; x += 15) {
    for (let z = apron.z0; z <= apron.z1; z += 10) assert.ok(g.at(x, z).h < apron.top, 'the ground stays under the apron');
  }
  assert.ok(!w.trees.some((t) => harbors.covers(t.x, t.z)), 'no tree stands on the apron or the quay');
});

test('the gantries name the exits of this map, with the distance to them', () => {
  const { gantries } = placeHighway(g, [], [], []);
  assert.ok(gantries.length >= 20, `${gantries.length} gantries`);
  for (const gt of gantries) {
    assert.ok(gt.exit.sub, `${gt.ramp} has no place on its sign`);
    if (gt.exit.distance !== null) assert.ok(gt.exit.distance >= 300 && gt.exit.distance <= 700, `${gt.ramp}: ${gt.exit.distance} m`);
  }
});

test('racers slow down for the lights at the end of the expressway', () => {
  for (const id of ['c1-f', 'c1-r']) {
    const lane = net.lane(id, 1, 1);
    const sim = new TrafficSim(net, { seed: 2, target: 0, rivals: 5 });
    const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    net.sample(lane, lane.length - 250, q);
    const player = { x: q.x, z: q.z, speed: 0, yaw: 0 };
    sim.populate(player);
    let arrived = 0;
    const on = new Set();
    for (let t = 0; t < 60; t += 1 / 30) {
      sim.update(1 / 30, player);
      for (const a of sim.agents) {
        const here = a.mode === 'drive' && a.lane.road.id === id;
        if (here && a.lane.length - a.s < 200) on.add(a.id);
        if (here || !on.delete(a.id) || a.mode !== 'drive') continue;
        arrived++;
        assert.ok(a.speed < 14, `${a.kind.id} leaves the end of ${id} at ${Math.round(a.speed * 3.6)} km/h`);
      }
    }
    assert.ok(arrived > 0, `no racer reached the end of ${id}`);
  }
});

test('a car at a give-way waits for traffic from either side and goes when there is none', () => {
  const side = net.lane('c1-r', 1, 0);
  const stop = side.stops.find((st) => st.yield);
  const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  /** Runs the junction with a car coming along `through`, or none; returns when each car was at the junction. */
  const run = (through) => {
    const sim = new TrafficSim(net, { seed: 1, target: 0, rivals: 0 });
    net.sample(side, side.length, q);
    const player = { x: q.x, z: q.z + 60, speed: 0, yaw: 0 };
    sim.target = 1;
    while (sim.countCivilians() < 1) sim.populate(player);
    const put = (a, lane, s, speed) => {
      net.sample(lane, s, q);
      Object.assign(a, { lane, s, speed, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: 0, vz: 0, mode: 'drive', curve: null, changeDuration: 0, changeFromLane: null, plan: null });
      sim.choose(a);
      a.plan = null;
      return a;
    };
    const a = put(sim.agents[0], side, stop.s - 25, 8);
    sim.agents = [a];
    const at = through ? net.laneS(through, stop.yield.at) : 0;
    const b = through ? put({ ...a, id: a.id + 1 }, through, at - 60, 15) : null;
    if (b) sim.agents.push(b);
    sim.target = 0;
    let left = Infinity;
    let passed = b ? Infinity : 0;
    for (let t = 0; t < 20; t += 1 / 30) {
      sim.update(1 / 30, player);
      if (left === Infinity && a.lane !== side) left = t;
      if (b && passed === Infinity && (b.lane !== through || b.s > at)) passed = t;
    }
    return { left, passed };
  };
  for (const dir of [1, -1]) {
    const { left, passed } = run(net.lane('minato', dir, 0));
    assert.ok(passed < 20 && left > passed, `direction ${dir}: turned in at ${left.toFixed(1)} s, the other passed at ${passed.toFixed(1)} s`);
    assert.ok(left < 20, `direction ${dir}: never went`);
  }
  // Up to 15 s of that may be the red light at the expressway's end.
  assert.ok(run(null).left < 20, 'nothing coming, no waiting');
});

test("the two expressways' city ends run on into each other over the lights, with hardly a bump", () => {
  const road = g.roads.byId.get('minato');
  const at = net.lane('c1-r', 1, 0).stops.find((s) => s.yield).yield.at;
  const p = { ...road.path.sample(at) };
  const player = { x: p.x + p.tz * 60, z: p.z - p.tx * 60, y: road.heightAt(at) + 300, speed: 0 };
  // The line stands before both carriageways, not between them.
  const near = ['c1-r', 'c2-f'].map((id) => road.path.nearest(...Object.values(net.sample(net.lane(id, 1, 0), net.lane(id, 1, 0).length, { x: 0, z: 0, tx: 0, tz: 1, y: 0 })).slice(0, 2)).s);
  for (const lane of net.byRoad.get('minato')) {
    const line = lane.stops.find((s) => s.box && Math.abs(s.s - net.laneS(lane, at)) < 45);
    for (const s of near) assert.ok(line.s < net.laneS(lane, s) - 4 && line.s + line.box > net.laneS(lane, s) + 4, `${lane.id} waits in the way`);
  }
  // A street racer runs the lights and now and then hits somebody there; the others among themselves hardly ever.
  let [hits, raced, through] = [0, 0, 0];
  for (const seed of [3, 4, 6, 7]) {
    const sim = new TrafficSim(net, { seed });
    const was = new Map();
    for (let t = 0; t < 120; t += 1 / 15) {
      sim.update(1 / 15, player);
      for (const a of sim.agents) {
        const before = was.get(a.id);
        was.set(a.id, { mode: a.mode, road: a.lane.road.id });
        if (!before || Math.hypot(a.x - p.x, a.z - p.z) > 40) continue;
        if (before.mode === 'drive' && a.mode !== 'drive') {
          if (sim.agents.some((o) => sim.isRival(o) && Math.hypot(o.x - a.x, o.z - a.z) < 12)) raced++;
          else hits++;
        }
        if (['c1-r', 'c2-f'].includes(before.road) && a.lane.road.id !== before.road) through++;
      }
    }
  }
  assert.ok(through >= 60, `only ${through} cars came off the expressways`);
  assert.ok(hits / through < 0.03 && raced / through < 0.15, `${hits} cars knocked, and ${raced} by racers, of ${through} that came through`);
});

test('a car left to hold its road while the map is open stays on it and stops behind another', async () => {
  const { holdRoad } = await import('../src/vehicles/road-hold.js');
  const { createVehicleState, stepVehicle } = await import('../src/vehicles/physics.js');
  const { CARS } = await import('../src/vehicles/specs.js');
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const run = (spec, id, at, speed, seconds, others = []) => {
    const road = g.roads.byId.get(id);
    const p = { ...road.path.sample(at) };
    const s = createVehicleState(spec);
    Object.assign(s, { x: p.x + p.tz * 2, z: p.z - p.tx * 2, y: road.heightAt(at), yaw: Math.atan2(p.tx, p.tz), vx: p.tx * speed, vz: p.tz * speed, speed, gear: 4 });
    let worst = -Infinity;
    const keep = { speed, left: null };
    for (let t = 0; t < seconds * 120; t++) {
      const on = g.roads.query(s.x, s.z, hit, 0, -Infinity, s.y + 1);
      stepVehicle(s, spec, holdRoad(s, spec, on ? hit : null, keep, others), (x, z, y) => g.at(x, z, y), 1 / 120);
      const near = road.path.nearest(s.x, s.z);
      worst = Math.max(worst, Math.hypot(s.x - near.x, s.z - near.z) - road.hwAt(near.s));
    }
    return { s, worst };
  };
  for (const spec of CARS) {
    for (const [id, at, speed] of [['c1-r', 1500, 60], ['tani', 600, 38], ['kuro', 4000, 30], ['misaki', 1200, 35]]) {
      const { worst } = run(spec, id, at, speed, 12);
      assert.ok(worst < -0.5, `${spec.id} on ${id} came to ${worst.toFixed(1)} m past the edge`);
    }
  }
  const road = g.roads.byId.get('tani');
  const p = { ...road.path.sample(800) };
  const wall = { x: p.x + p.tz * 2, z: p.z - p.tx * 2, vx: 0, vz: 0 };
  const { s } = run(CARS[0], 'tani', 650, 35, 10, [wall]);
  const gap = Math.hypot(s.x - wall.x, s.z - wall.z);
  assert.ok(gap > 5 && gap < 40 && s.speed < 2, `stopped ${gap.toFixed(1)} m short at ${s.speed.toFixed(1)} m/s`);
});

const allModels = Object.fromEntries(LANDMARK_MODELS.map(({ model }) => [
  model, JSON.parse(readFileSync(new URL(`../assets/models/${model}.json`, import.meta.url), 'utf8')),
]));
const fencedWorld = scatterWorld(g, { models: allModels });
const fenceCount = fencedWorld.fences.stats.steps;
const fenceBoxes = fencedWorld.boxes.slice(fencedWorld.boxes.length - fenceCount);
const solidWallBoxes = fencedWorld.boxes.slice(0, fencedWorld.boxes.length - fenceCount);

/** @param {number} x @param {number} z @param {any} b */
function insideBox(x, z, b, pad = 0) {
  const c = Math.cos(b.yaw || 0);
  const s = Math.sin(b.yaw || 0);
  const dx = x - b.x;
  const dz = z - b.z;
  return Math.abs(dx * c - dz * s) <= b.hx + pad && Math.abs(dx * s + dz * c) <= b.hz + pad;
}

test('fences build fast, keep kind runs >= 60 m, and print counts and triangles', () => {
  assert.equal(isFenced(), true);
  const { steps, yards, stats } = fencedWorld.fences;
  assert.ok(steps.length > 5000, `expected thousands of fence steps, got ${steps.length}`);
  // About 0.8 s alone since the mountains (0.24.0), twice that beside the other test files.
  // GitHub's machines are slower and shared (3.8 s measured), so they get three times as long.
  const limit = process.env.CI ? 7500 : 2500;
  assert.ok(stats.ms <= limit, `placeFences took ${stats.ms.toFixed(0)} ms > ${limit} ms`);

  /** @type {Record<string, number>} */
  const byKind = {};
  /** @type {Map<number, typeof steps>} */
  const chains = new Map();
  let totalTris = 0;
  for (const st of steps) {
    byKind[st.kind] = (byKind[st.kind] || 0) + 1;
    let c = chains.get(st.chainId);
    if (!c) chains.set(st.chainId, (c = []));
    c.push(st);
    assert.ok(st.len <= 3.61, `step length ${st.len.toFixed(3)} exceeds 3.6 m`);
    const postTris = st.kind === 'timber' ? 10 : (st.kind === 'wall' ? (st.thickA ? 8 : 0) : 8);
    const endTris = st.postB ? (st.kind === 'timber' ? 10 : 8) : 0;
    const spanTris = st.kind === 'net' ? 14 : st.kind === 'rail' ? (6 + (st.reflectorA ? 6 : 0)) : st.kind === 'timber' ? 20 : st.kind === 'farm' ? 6 : 10;
    totalTris += postTris + endTris + spanTris;
  }

  for (const chain of chains.values()) {
    const closed = Math.hypot(chain[chain.length - 1].bx - chain[0].ax, chain[chain.length - 1].bz - chain[0].az) < 1e-6;
    const total = chain.reduce((a, s) => a + s.len, 0);
    if (total < 60) continue;
    /** @type {{ kind: string, len: number }[]} */
    const spans = [];
    for (const s of chain) {
      const k = s.kind === 'gate' ? (s.gateOf || s.kind) : s.kind;
      const last = spans[spans.length - 1];
      if (last && last.kind === k) last.len += s.len;
      else spans.push({ kind: k, len: s.len });
    }
    if (closed && spans.length > 1 && spans[0].kind === spans[spans.length - 1].kind) {
      spans[0].len += spans.pop().len;
    }
    for (const sp of spans) assert.ok(sp.len >= 59.9, `kind ${sp.kind} ran only ${sp.len.toFixed(1)} m`);
  }

  console.log(`kuroshio fences: ${stats.steps} steps, ${totalTris} tris, ${stats.ms.toFixed(0)} ms, ${yards.length} yards, ${stats.holesFilled} holes filled, ${stats.droppedSea} sea drops, ${stats.droppedSolid} solid drops, ${stats.pushed} pushed, ${stats.subdivided} subdivided`, byKind);
});

test('every fence line is closed or ends at sea below -0.9 m or inside a solid building/lot wall', () => {
  /** @type {Map<number, typeof fencedWorld.fences.steps>} */
  const chains = new Map();
  for (const st of fencedWorld.fences.steps) {
    let c = chains.get(st.chainId);
    if (!c) chains.set(st.chainId, (c = []));
    c.push(st);
  }
  const boxesAt = new Map();
  for (const b of solidWallBoxes) {
    if (b.hx < 0.4 || b.hz < 0.4) continue;
    const r = Math.hypot(b.hx, b.hz) + 1;
    for (let cx = Math.floor((b.x - r) / 32); cx <= Math.floor((b.x + r) / 32); cx++) {
      for (let cz = Math.floor((b.z - r) / 32); cz <= Math.floor((b.z + r) / 32); cz++) {
        const k = `${cx},${cz}`;
        let list = boxesAt.get(k);
        if (!list) boxesAt.set(k, (list = []));
        list.push(b);
      }
    }
  }
  const validEnd = (x, z, y) => {
    if (y < WATER_LEVEL - 0.9 || g.hf.at(x, z) < WATER_LEVEL - 0.9 || g.waters.deepInLake(x, z, g.hf.at(x, z))) return true;
    const list = boxesAt.get(`${Math.floor(x / 32)},${Math.floor(z / 32)}`) || [];
    for (const b of list) {
      if (b.y0 !== undefined && y < b.y0 - 0.2) continue;
      if (b.y1 !== undefined && y > b.y1 - 0.3) continue;
      if (insideBox(x, z, b, 0.25)) return true;
    }
    return false;
  };
  const bad = [];
  for (const [id, chain] of chains) {
    const first = chain[0];
    const last = chain[chain.length - 1];
    if (Math.hypot(last.bx - first.ax, last.bz - first.az) < 1e-6) continue;
    if (!validEnd(first.ax, first.az, first.ay)) bad.push(`chain ${id} start (${first.ax.toFixed(1)}, ${first.az.toFixed(1)}, y=${first.ay.toFixed(2)})`);
    if (!validEnd(last.bx, last.bz, last.by)) bad.push(`chain ${id} end (${last.bx.toFixed(1)}, ${last.bz.toFixed(1)}, y=${last.by.toFixed(2)})`);
  }
  assert.deepEqual(bad, [], `open fence ends: ${bad.slice(0, 10).join('; ')}`);
});

test('a tunnel has walls in the game, all the way, and nothing else stands in it', () => {
  const solid = new Colliders(fencedWorld.circles, fencedWorld.boxes);
  for (const r of g.roads.roads) {
    for (const { from, to } of r.bores) {
      for (let s = from + 10; s < to - 10; s += 5) {
        const q = r.path.sample(s);
        const at = (d) => solid.probe(q.x + q.tz * d, q.z - q.tx * d, 0.9, r.heightAt(s));
        for (const d of [-r.hw + 0.9, 0, r.hw - 0.9]) assert.equal(at(d), null, `${r.id} at ${s}, ${d} m aside`);
        for (const d of [-r.hw - 2, r.hw + 2, -r.hw - 4, r.hw + 4]) {
          const c = at(d);
          assert.ok(c && (c.nx * q.tz - c.nz * q.tx) * d < 0, `${r.id} at ${s}: the wall ${d} m aside pushes back onto the road`);
        }
      }
    }
  }
});

test('a flood of 1 m steps from every road never reaches open country', () => {
  /** A body 1.1 m wide, far narrower than any car, against the game's own colliders. */
  const solid = new Colliders([], fencedWorld.boxes);
  // The flood walks on the ground. In a tunnel that is the mountain over it, where nobody gets from the road.
  const inTunnel = (x, z) => g.roads.boreRoofAt(x, z) > -Infinity;
  const blocked = (x, z, y) => g.hf.at(x, z) < WATER_LEVEL - 0.9 || g.waters.deepInLake(x, z, g.hf.at(x, z)) || Boolean(solid.probe(x, z, 0.55, y)) || inTunnel(x, z);
  /** What nobody drives up, meters of rise in one step of 1 m: the rock over a tunnel's mouth. */
  const CLIFF = 3;
  const seeds = [];
  for (const r of g.roads.roads) {
    for (let s = 20; s < r.path.length - 20; s += Math.max(40, r.path.length / 8)) {
      if (r.lifted && r.liftAt(s) > 1.2) continue;
      const q = r.path.sample(s);
      if (g.hf.at(q.x, q.z) < WATER_LEVEL - 0.3 || r.boreAt(s) || g.hf.at(q.x, q.z) > r.heightAt(s) + CLIFF) continue;
      seeds.push({ x: Math.round(q.x), z: Math.round(q.z), y: g.hf.at(q.x, q.z), road: r.id });
    }
  }
  const inYard = (x, z) => fencedWorld.fences.yards.some((yd) => {
    const c = Math.cos(yd.yaw);
    const s = Math.sin(yd.yaw);
    const lx = (x - yd.x) * c - (z - yd.z) * s;
    const lz = (x - yd.x) * s + (z - yd.z) * c;
    return (lx * lx) / ((yd.a + 4) ** 2) + (lz * lz) / ((yd.b + 4) ** 2) <= 1;
  });
  const isOpenCountry = (x, z) => {
    if (g.hf.at(x, z) < WATER_LEVEL - 0.5) return false;
    if (g.pavedAt(x, z) || g.terrainSurface(x, z) === 'concrete') return false;
    if (inYard(x, z)) return false;
    if (g.waters?.inSightWedge(x, z)) return false;
    if (g.waters?.lakes.some((l) => l.beach?.open.some((c) => Math.hypot(x - c[0], z - c[1]) < c[2] + 4))) return false;
    const h = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    if (g.roads.influence(x, z, 12, h, g.hf.at(x, z))) return false;
    for (const p of g.flats) {
      const dx = x - p.cx;
      const dz = z - p.cz;
      if (Math.abs(dx * p.ux + dz * p.uz) < p.hw + 8 && Math.abs(dx * p.vx + dz * p.vz) < p.hd + 8) return false;
    }
    return true;
  };

  const H = 4608;
  const N = H * 2;
  const seen = new Uint8Array(N * N);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  /** Open ground the flood reached, by cell: strips beside the fences, gaps between blocks that are filled on purpose, or a leak. */
  const open = new Set();
  const stack = [];
  for (const seed of seeds) stack.push(seed.x, seed.z);
  while (stack.length && open.size < 400000) {
    const cz = stack.pop();
    const cx = stack.pop();
    const k = (cz + H) * N + cx + H;
    if (seen[k]) continue;
    seen[k] = 1;
    if (isOpenCountry(cx, cz)) open.add(k);
    const cy = g.hf.at(cx, cz);
    for (const [dx, dz] of dirs) {
      const [nx, nz] = [cx + dx, cz + dz];
      if (Math.abs(nx) >= H || Math.abs(nz) >= H || seen[(nz + H) * N + nx + H]) continue;
      if (g.hf.at(nx, nz) < cy + CLIFF && !blocked(nx, nz, cy)) stack.push(nx, nz);
    }
  }
  /** The ground under a raised road is inside the fences too. */
  const underDeck = (x, z) => g.roads.roads.some((r) => {
    const h = r.path.nearest(x, z);
    return r.liftAt(h.s) > 1 && Math.hypot(h.x - x, h.z - z) < r.hw + 14;
  });
  // The widest gap that is filled (`MIN_HOLE_AREA`) has no point 18 m from its edge; open country has.
  const leaks = [];
  for (const k of open) {
    const [x, z] = [(k % N) - H, Math.floor(k / N) - H];
    if ([[18, 0], [-18, 0], [0, 18], [0, -18], [13, 13], [-13, 13], [13, -13], [-13, -13]].every(([dx, dz]) => open.has(k + dz * N + dx)) && !underDeck(x, z)) leaks.push(`${x}, ${z}`);
  }
  // Never deepEqual here: of two long lists Node draws a diff that took 120 GB and the computer with it.
  assert.equal(leaks.length, 0, `the fences leak at ${leaks.slice(0, 10).join('; ')}`);
});

test('every gravel track mouth is open for a 2 m car and no fence crosses any road or track', () => {
  const col = new Colliders([], fenceBoxes);
  const badMouths = [];
  for (const r of g.roads.roads) {
    if (r.surface !== 'gravel') continue;
    for (let s = 0; s <= r.path.length; s += 2) {
      const q = r.path.sample(Math.min(s, r.path.length));
      // A fence may run on the hill over a hole.
      const y = r.boreAt(s) ? r.heightAt(s) : g.hf.at(q.x, q.z);
      if (col.probe(q.x, q.z, 1.0, y)) {
        badMouths.push(`${r.id} s=${s} (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`);
        break;
      }
    }
  }
  assert.deepEqual(badMouths, [], `blocked gravel tracks: ${badMouths.join('; ')}`);

  const longTracks = g.roads.roads.filter((r) => r.surface === 'gravel' && r.path.length > 700);
  assert.equal(fencedWorld.fences.yards.length, longTracks.length);

  const crossings = [];
  for (const b of fenceBoxes) {
    const sx = Math.sin(b.yaw) * b.hz;
    const sz = Math.cos(b.yaw) * b.hz;
    const ym = ((b.y0 ?? 0) + (b.y1 ?? 0)) * 0.5;
    for (const [px, pz] of [[b.x, b.z], [b.x - sx, b.z - sz], [b.x + sx, b.z + sz]]) {
      if (g.roads.carriageway(px, pz, 0.55, g.hf.at(px, pz))) {
        crossings.push(`(${px.toFixed(1)}, ${pz.toFixed(1)}, ym=${ym.toFixed(1)})`);
        break;
      }
    }
  }
  assert.deepEqual(crossings, [], `fences crossing roads: ${crossings.slice(0, 10).join('; ')}`);
});

test('45 pursuit breakers are off every lane by 0.6 m, inside their lot, and cover the carriageway', () => {
  const breakers = placeBreakers(g);
  assert.equal(breakers.length, 45, `expected 45 breakers, got ${breakers.length}`);
  const bad = [];
  for (const b of breakers) {
    const pad = g.aprons.find((p) => p.id === b.id);
    assert.ok(pad, `missing apron pad for ${b.id}`);
    const bs = BREAKER_KINDS[b.kind];
    const rx = Math.cos(b.yaw);
    const rz = -Math.sin(b.yaw);
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = b.x + rx * sx * (bs.w / 2) + fx * sz * (bs.d / 2);
        const pz = b.z + rz * sx * (bs.w / 2) + fz * sz * (bs.d / 2);
        const pd = padDistance(pad, px, pz);
        if (pd > 0.001) bad.push(`${b.id} corner outside lot by ${pd.toFixed(2)} m`);
        for (const r of g.roads.roads) {
          const h = r.path.nearest(px, pz);
          if (Math.abs(r.heightAt(h.s) - b.y) > 4) continue;
          const dist = Math.hypot(h.x - px, h.z - pz);
          const clear = dist - r.hwAt(h.s);
          if (clear < 0.6 - 1e-3) bad.push(`${b.id} only ${clear.toFixed(2)} m from ${r.id}`);
        }
      }
    }
    const p = pad.road.path.sample(b.s);
    const hw = pad.road.hwAt(b.s);
    const faceDist = (pad.cx - p.x) * pad.vx + (pad.cz - p.z) * pad.vz - pad.hd + 0.6;
    const expectedReach = Math.min(MAX_REACH, faceDist + hw);
    assert.ok(Math.abs(b.reach - expectedReach) < 1e-3, `${b.id} reach ${b.reach.toFixed(2)} != ${expectedReach.toFixed(2)}`);
    if (faceDist + hw <= MAX_REACH + 1e-6) {
      const farX = p.x - pad.vx * (hw - 0.05);
      const farZ = p.z - pad.vz * (hw - 0.05);
      const nearX = p.x + pad.vx * (hw - 0.05);
      const nearZ = p.z + pad.vz * (hw - 0.05);
      assert.ok(inBreakerZone(b, nearX, nearZ, b.y), `${b.id} zone misses near edge`);
      assert.ok(inBreakerZone(b, farX, farZ, b.y), `${b.id} zone misses far edge`);
    } else {
      assert.equal(b.reach, MAX_REACH, `${b.id} reach must cap`);
      const lanes = net.byRoad.get(pad.road.id) || [];
      const out = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
      for (const lane of lanes) {
        const q = net.sample(lane, lane.dir > 0 ? b.s : lane.length - b.s, out);
        assert.ok(inBreakerZone(b, q.x, q.z, b.y), `${b.id} zone misses lane ${lane.dir}:${lane.index}`);
      }
    }
  }
  assert.deepEqual(bad, [], `breaker placement issues: ${bad.slice(0, 10).join('; ')}`);
});

test('a car that rams an expressway breaker leaves its lot without meeting a post or the blunt end of a rail', () => {
  const list = fencedWorld.breakers.filter((b) => b.road.startsWith('c1'));
  assert.equal(list.length, 15);
  for (const b of list) {
    const road = byId(b.road);
    /** Meters past the breaker and past the road's edge, on the breaker's side. */
    const local = (x, z) => {
      const n = road.path.nearest(x, z);
      const q = road.path.sample(n.s);
      return [n.s - b.s, ((x - q.x) * q.tz - (z - q.z) * q.tx) * b.side - road.hw];
    };
    const rails = fencedWorld.highway.rails.map((r) => local(r.x, r.z)).filter(([u, d]) => u > 0 && u < 80 && d > 0 && d < 5).sort((p, q) => p[0] - q[0]);
    assert.ok(rails[0][0] > 40 && rails[0][1] > 2.3, `${b.id}: the rail starts ${rails[0][0].toFixed(0)} m on, ${rails[0][1].toFixed(1)} m out`);
    const posts = fencedWorld.circles.map((c) => local(c.x, c.z)).filter(([u, d]) => u > 0 && u < 70 && d > -1 && d < 2.2);
    assert.deepEqual(posts, [], `${b.id}: a post stands where the car comes back`);
  }
});

test('18 lay-by spots keep cars 0.6 m off lanes and three pull out behind a 40 m/s player cleanly', () => {
  const spots = laybySpots(g);
  assert.equal(spots.length, 18, `expected 18 lay-by spots, got ${spots.length}`);
  const car = UNIT_BY_ID.get(UNDERCOVER_KIND);
  const bad = [];
  for (const sp of spots) {
    const rx = Math.cos(sp.yaw);
    const rz = -Math.sin(sp.yaw);
    const fx = Math.sin(sp.yaw);
    const fz = Math.cos(sp.yaw);
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = sp.x + rx * sx * (car.width / 2) + fx * sz * (car.length / 2);
        const pz = sp.z + rz * sx * (car.width / 2) + fz * sz * (car.length / 2);
        for (const r of g.roads.roads) {
          const h = r.path.nearest(px, pz);
          if (Math.abs(r.heightAt(h.s) - sp.y) > 4) continue;
          const clear = Math.hypot(h.x - px, h.z - pz) - r.hwAt(h.s);
          if (clear < 0.6 - 1e-3) bad.push(`${sp.id} only ${clear.toFixed(2)} m from ${r.id}`);
        }
      }
    }
  }
  assert.deepEqual(bad, [], `lay-by clearance issues: ${bad.slice(0, 10).join('; ')}`);

  const postCircles = g.aprons
    .filter((p) => p.layby)
    .map((p) => {
      const pos = laybyPostPos(p);
      return fencedWorld.circles.find((c) => Math.abs(c.r - 0.08) < 1e-4 && Math.hypot(c.x - pos.x, c.z - pos.z) < 1e-3);
    })
    .filter(Boolean);
  assert.equal(postCircles.length, 18, `expected 18 lay-by post colliders, got ${postCircles.length}`);

  const worldCol = new Colliders(postCircles, fenceBoxes);
  const dt = 1 / 60;
  const checkPullout = (sp, startOffset, checkFullRun) => {
    const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
    let maxHit = 0;
    let maxPulloutHit = 0;
    /** @type {any} */
    let agentRef = null;
    sim.groundAt = (x, z, y) => g.at(x, z, y + 1).h;
    sim.hitWorld = (x, z, r, y) => {
      const c = worldCol.probe(x, z, r, y);
      if (c && agentRef) {
        const vn = -(agentRef.vx * c.nx + agentRef.vz * c.nz);
        if (vn > maxHit) maxHit = vn;
        if (agentRef.pullout && vn > maxPulloutHit) maxPulloutHit = vn;
      }
      return c && { nx: c.nx, nz: c.nz, depth: c.depth, px: c.px, pz: c.pz };
    };
    const road = g.roads.byId.get(sp.road);
    const dir = road.def.oneway ? 1 : sp.side;
    const lane = net.lane(sp.road, dir, 0);
    const startLs = net.laneS(lane, sp.s);
    agentRef = sim.spawnUndercover(UNDERCOVER_KIND, sp, lane, startLs);
    sim.heat = 1;

    let playerLs = Math.max(0, startLs + startOffset);
    const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    net.sample(lane, playerLs, q);
    const player = { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 40, vx: q.tx * 40, vz: q.tz * 40 };
    sim.launchUndercover(agentRef, false);
    for (let t = 0; t < 8; t += dt) {
      playerLs = Math.min(lane.length - 1, playerLs + 40 * dt);
      net.sample(lane, playerLs, q);
      player.x = q.x;
      player.y = q.y;
      player.z = q.z;
      player.yaw = Math.atan2(q.tx, q.tz);
      player.vx = q.tx * 40;
      player.vz = q.tz * 40;
      sim.update(dt, player);
    }
    const dist = Math.hypot(agentRef.x - player.x, agentRef.z - player.z);
    const onRoad = Boolean(net.locate(agentRef.x, agentRef.z, agentRef.yaw, agentRef.y + 0.5, 0));
    assert.ok(maxPulloutHit <= 3, `${sp.id}: hit fence or P sign during pullout at ${maxPulloutHit.toFixed(2)} m/s`);
    if (checkFullRun) {
      console.log(`lay-by ${sp.id}: dist=${dist.toFixed(1)} m, speed=${agentRef.speed.toFixed(1)} m/s, onRoad=${onRoad}, maxFenceHit=${maxHit.toFixed(2)} m/s`);
      assert.ok(onRoad, `${sp.id}: unit not on the road after 8 s`);
      assert.ok(maxHit <= 3, `${sp.id}: hit fence or post at ${maxHit.toFixed(2)} m/s`);
      assert.ok(dist <= 60, `${sp.id}: unit ${dist.toFixed(1)} m behind player after 8 s (> 60 m)`);
    }
  };

  const chosenIds = new Set(['lb-tani-2650', 'lb-tani-4613', 'lb-hama-3750']);
  for (const sp of spots) {
    assert.ok(sp, 'missing lay-by spot');
    checkPullout(sp, -50, chosenIds.has(sp.id));
  }
});

test('most crossings have four ways, the ends of the expressway among them, and the main ones have lights', () => {
  // TALA's alleys and the 8 paved farm/port shortcut lanes end on main roads as T junctions.
  const three = g.junctions.filter((j) => j.arms.length === 3 && !j.arms.some((a) => a.road.def.alley || a.road.def.delta || /** @type {any} */ (a.road.def).shortcut));
  assert.ok(three.length / g.junctions.length < 0.18, `${three.length} of ${g.junctions.length} junctions are three-way`);
  const dark = g.junctions.filter((j) => !j.arms.some((a) => a.road.def.alley || a.road.def.delta || a.road.def.walk || /** @type {any} */ (a.road.def).shortcut) && !net.nodes.some((n) => Math.hypot(n.x - j.x, n.z - j.z) < 26));
  assert.ok(dark.length <= 40, `${dark.length} junctions without lights`);
  for (const j of dark) assert.ok(j.arms.every((a) => a.road.def.cls === 'street') || j.arms.length === 3, `no lights at ${Math.round(j.x)}, ${Math.round(j.z)}`);
  for (const id of ['c1-f', 'c1-r']) {
    const lane = net.lane(id, 1, 0);
    const from = net.sample(lane, lane.length, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const on = lane.ends.map((e) => net.sample(e.lane, e.toS, { x: 0, z: 0, tx: 0, tz: 1, y: 0 }));
    assert.ok(on.some((q) => q.tx * from.tx + q.tz * from.tz > 0.8), `${id} has no road straight on`);
  }
});

test('civilians never turn into a road that ends in a turning place', () => {
  for (const l of net.lanes) for (const e of [...l.ends, ...l.mids]) if (e.lane.road.def.spur && !l.road.def.spur) assert.equal(e.weight, 0, `${l.id} to ${e.lane.id}`);
});

test('the ocean line runs from the cape to the port, high over open sea, with no bend or climb a fast car cannot take', () => {
  for (const id of ['c2-f', 'c2-r']) {
    const r = byId(id);
    assert.ok(!r.path.closed && r.path.length > 16000, `${id} is ${r.path.length.toFixed(0)} m`);
    let [sea, low, tight, steep] = [0, Infinity, Infinity, 0];
    for (let s = 0; s < r.path.length - 40; s += 10) {
      const q = { ...r.path.sample(s) };
      const on = r.path.sample(s + 40);
      tight = Math.min(tight, 40 / Math.max(1e-6, Math.acos(Math.min(1, q.tx * on.tx + q.tz * on.tz))));
      steep = Math.max(steep, Math.abs(r.grade(s, s + 12)));
      if (inland(q.x, q.z) < 0) sea++;
      if (inland(q.x, q.z) < -60) low = Math.min(low, r.heightAt(s) - WATER_LEVEL);
    }
    assert.ok((sea * 10) / r.path.length > 0.4, `${((sea * 1000) / r.path.length).toFixed(0)} % of ${id} is over the sea`);
    assert.ok(low > 9, `${id} comes down to ${low.toFixed(1)} m over the water`);
    assert.ok(tight > 270 && steep < 0.068, `${id}: ${tight.toFixed(0)} m, ${(steep * 100).toFixed(1)} %`);
  }
});

const reaches = (from, to) => {
  const seen = new Set(net.byRoad.get(from));
  for (const lane of seen) for (const l of [...lane.mids, ...lane.ends]) seen.add(l.lane);
  return [...seen].some((l) => l.road.id === to);
};

test('the ocean line is joined at three interchanges, on and off, both ways, and goes on into the roads at its ends', () => {
  const links = ['hoshi-oki', 'marina', 'shirahama-oki'];
  for (const way of ['c2-f', 'c2-r']) {
    const off = new Set(net.byRoad.get(way).flatMap((l) => l.mids.map((m) => m.lane.ends.map((e) => e.lane.road.id)[0])));
    assert.deepEqual([...off].sort(), links, `every link road can be reached from ${way}`);
    for (const id of links) {
      const ramps = net.byRoad.get(id).flatMap((l) => l.mids.map((m) => m.lane)).filter((l) => l.road.def.cls === 'ramp');
      assert.ok(ramps.some((l) => l.ends[0].lane.road.id === way), `${id} leads onto ${way}`);
    }
    assert.ok(net.byRoad.get(way).every((l) => l.ends.length), `${way} leads on where it stops`);
    assert.ok(reaches('chuo', way) && reaches(way, 'c1-f'), 'and the rest of the map with it');
  }
  for (const lane of net.byRoad.get('shirahama-oki').filter((l) => !l.ends.length)) assert.ok(lane.mids.some((m) => m.weight === 1), `${lane.id}: all leave it before it stops`);
});

test('the circuit is a level ring that can be driven into, and the traffic keeps off it', () => {
  const r = byId('circuit');
  assert.ok(r.path.closed && r.path.length > 2500);
  let tight = Infinity;
  for (let s = 0; s < r.path.length; s += 5) {
    const q = { ...r.path.sample(s) };
    const on = r.path.sample(r.path.wrapS(s + 20));
    tight = Math.min(tight, 20 / Math.max(1e-6, Math.acos(Math.min(1, q.tx * on.tx + q.tz * on.tz))));
    assert.ok(Math.abs(r.grade(s, Math.min(r.path.length - 1, s + 12))) < 0.03);
  }
  assert.ok(tight > 25, `a bend of ${tight.toFixed(0)} m`);
  assert.ok(reaches('chuo', 'circuit') && reaches('circuit', 'chuo'));
  for (const l of net.lanes) for (const e of [...l.ends, ...l.mids]) if (e.lane.road.id === 'circuit' && l.road.id !== 'circuit') assert.ok(l.road.def.spur || e.weight === 0, `${l.id} goes there`);
});

test('the ocean line lies on the ground where it has its pits, and its high bridges have gates that clear the road', () => {
  const w = scatterWorld(g);
  assert.ok(w.harbors.gates.length === 6, `${w.harbors.gates.length} gates`);
  for (const gate of w.harbors.gates) {
    assert.ok(gate.deck > 24 && gate.top > gate.deck + 35, `a deck at ${gate.deck.toFixed(1)} m`);
    assert.ok(gate.leg - 1.3 > 14, 'the legs stand beside the deck');
  }
  for (const pad of g.lots.filter((p) => /^pit-c2/.test(p.lot.id))) assert.ok(pad.road.liftAt(pad.s) < 0.3, `${pad.lot.id} is under a deck`);
});

test('every floor beside a road climbs with it: no edge where a car drives on, and no ground through it', () => {
  for (const pad of g.flats) {
    const at = (u, v) => [pad.cx + pad.ux * u + pad.vx * v, pad.cz + pad.uz * u + pad.vz * v];
    for (let u = -pad.hw; u <= pad.hw; u += 2) {
      const [x, z] = at(u, -pad.hd);
      const edge = pad.road.heightAt(pad.road.path.nearest(x, z).s) - padHeight(pad, x, z);
      assert.ok(Math.abs(edge) < 0.35, `${pad.id} is ${edge.toFixed(2)} m off its road at ${u}`);
    }
    for (let u = -pad.hw + 1; u < pad.hw; u += 3) {
      for (let v = -pad.hd + 1; v < pad.hd; v += 3) {
        const [x, z] = at(u, v);
        const over = g.hf.at(x, z) - padHeight(pad, x, z);
        assert.ok(over < 0.02, `the ground stands ${over.toFixed(2)} m over ${pad.id}`);
      }
    }
  }
});

test('a car crosses every junction without a step: a road leans with the one it meets', () => {
  const steps = [];
  for (const j of g.junctions) {
    for (const { road, s, dir, reach } of j.arms) {
      if (road.liftAt(road.path.wrapS(s)) > 0.5) continue;
      for (const f of [-0.85, 0, 0.85]) {
        let last = null;
        for (let d = 0; d < reach + 12; d += 0.5) {
          const at = s + dir * d;
          if (!road.path.closed && (at < 0 || at > road.path.length)) break;
          const q = road.path.sample(road.path.wrapS(at));
          const off = road.hwAt(at) * f;
          const h = g.at(q.x + q.tz * off, q.z - q.tx * off, (last ?? road.heightAt(at, off)) + 0.6).h;
          if (last !== null && Math.abs(h - last) > 0.2) steps.push(`${road.id} ${at.toFixed(0)}: ${(h - last).toFixed(2)}`);
          last = h;
        }
      }
    }
  }
  assert.deepEqual(steps, [], `${steps.length}: ${steps.slice(0, 20).join(', ')}`);
});

test('no car drives to the end of a street that just stops: it takes the last crossing', () => {
  const bare = net.lanes.filter((l) => l.out !== undefined);
  assert.deepEqual([...new Set(bare.map((l) => l.road.id))].sort(), ['hotels-a103', 'port-b36', 'shirahama-oki']);
  for (const lane of bare.filter((l) => l.road.id !== 'shirahama-oki')) {
    for (const seed of [1, 2, 3]) {
      const sim = new TrafficSim(net, { seed, target: 1, rivals: 0 });
      const at = net.sample(lane, lane.out - 60, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
      const player = { x: at.x + 40, z: at.z, speed: 0, yaw: 0 };
      while (sim.countCivilians() < 1) sim.populate(player);
      const a = sim.agents[0];
      Object.assign(a, { lane, s: lane.out - 60, speed: 8, x: at.x, y: at.y, z: at.z, yaw: Math.atan2(at.tx, at.tz), vx: 0, vz: 0, mode: 'drive', curve: null, changeDuration: 0, changeFromLane: null, plan: null, end: null });
      sim.agents = [a];
      sim.target = 0;
      sim.choose(a);
      for (let t = 0; t < 60 && a.lane.road === lane.road; t += 1 / 30) sim.update(1 / 30, player);
      assert.ok(a.lane.road !== lane.road && sim.agents.includes(a), `${lane.id}, seed ${seed}: still on it at ${a.s.toFixed(0)} of ${lane.length.toFixed(0)} m`);
    }
  }
});

test('whoever is past the last way off a street that just stops turns round before its end', () => {
  for (const lane of net.lanes.filter((l) => l.out !== undefined && l.index === 0 && l.length - l.out > 12)) {
    const sim = new TrafficSim(net, { seed: 3, target: 1, rivals: 0 });
    const at = net.sample(lane, lane.out + 8, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const player = { x: at.x + 40, z: at.z, speed: 0, yaw: 0 };
    while (sim.countCivilians() < 1) sim.populate(player);
    const a = sim.agents[0];
    Object.assign(a, { lane, s: lane.out + 8, speed: 6, x: at.x, y: at.y, z: at.z, yaw: Math.atan2(at.tx, at.tz), vx: 0, vz: 0, mode: 'drive', curve: null, changeDuration: 0, changeFromLane: null, plan: null, end: null });
    sim.agents = [a];
    sim.target = 0;
    for (let t = 0; t < 40 && !(a.lane.dir !== lane.dir && !a.man); t += 1 / 30) sim.update(1 / 30, player);
    assert.ok(sim.agents.includes(a) && (a.lane.road !== lane.road || a.lane.dir !== lane.dir), `${lane.id}: still on its way to the end at ${a.s.toFixed(0)}`);
    // It drives back past those who take that way out to the right: they wait for it, onto a ramp too.
    for (const m of lane.mids) if (m.weight === 1 && net.turnsRight(lane, m.at, m.lane, m.toS)) assert.ok(m.yield?.lanes.length, `${lane.id} to ${m.lane.id} gives way to nobody`);
  }
});

test('a street cut back to where another goes on keeps its light', () => {
  const bare = [];
  for (const lane of net.lanes) {
    if (lane.closed || lane.cls !== 'street' || lane.road.def.link || lane.road.def.spur) continue;
    const q = net.sample(lane, lane.length, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    if (net.nodes.some((n) => Math.hypot(n.x - q.x, n.z - q.z) < 12) && !lane.stops.some((s) => s.s > lane.length - 30)) bare.push(lane.id);
  }
  assert.ok(!bare.some((id) => id.startsWith('resort-a89')) && bare.length <= 20, `${bare.length} run into lit crossings: ${bare.join(', ')}`);
});

test('nobody turns into the piece behind the last crossing of a street that just stops', () => {
  for (const lane of net.lanes) {
    for (const link of [...lane.mids, ...lane.ends]) {
      if (link.weight > 0 && link.toS > (link.lane.out ?? Infinity)) assert.fail(`${lane.id} leads to ${link.lane.id} at ${link.toS.toFixed(0)}, past ${link.lane.out.toFixed(0)}`);
    }
  }
});

test('the pavement of a crossing lies on the ground, also beside the roads', async () => {
  const { junctionPatch } = await import('../src/world/junctions.js');
  let area = 0;
  let worst = 0;
  for (const j of g.junctions) {
    for (const [a, b, c] of junctionPatch(j)?.tris ?? []) {
      const size = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
      const [x, y, z] = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const over = y - g.at(x, z, y + 2).h;
      worst = Math.max(worst, over);
      if (over > 0.3) area += size;
    }
  }
  assert.ok(area < 320 && worst < 0.7, `${area.toFixed(0)} m2 hang over the ground, ${worst.toFixed(2)} m at most`);
});

/** One car alone on a lane, from `from` m on (or before its end), and what `look` sees of it for some seconds. */
function alone(id, kind, from, seconds, look) {
  const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lane(id, 1, id === 'kuro' ? 1 : 0);
  const s = from < 0 ? lane.length + from : from;
  const q = net.sample(lane, s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const a = sim.spawnUnitOn('police', { lane, s, speed: 18 });
  a.kind = kind;
  if (RIVALS.includes(kind)) Object.assign(a, { factor: 1, race: { id: 1, route: { legs: [{ lane, fromS: 0, toS: lane.length }] }, at: 0, place: 1, done: false, count: 3 } });
  const player = { x: q.x + 300, y: 0, z: q.z, speed: 0, yaw: 0 };
  for (let t = 0; t < seconds; t += 1 / 60) {
    const was = { x: a.x, z: a.z, yaw: a.yaw };
    sim.update(1 / 60, player);
    look(a, was, lane, sim);
  }
}
const turned = (p, q) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)));

test('a car runs on from a ramp into the expressway, without a stop or a hook', () => {
  for (const id of ['ic-city-fn', 'ic-ohashi-fn', 'ic-umi-fn']) {
    let slowest = Infinity;
    let askew = 0;
    let joined = false;
    alone(id, KIND_BY_ID.get('sedan'), -120, 12, (a, was, lane) => {
      if (a.lane === lane && lane.length - a.s > 30) return;
      joined ||= a.lane !== lane;
      slowest = Math.min(slowest, a.speed);
      const u = net.sample(a.lane, a.s, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
      askew = Math.max(askew, turned(a.yaw, Math.atan2(u.tx, u.tz)));
    });
    assert.ok(joined, `${id}: never joined`);
    assert.ok(slowest > 9, `${id}: down to ${(slowest * 3.6).toFixed(0)} km/h`);
    assert.ok(askew < 0.25, `${id}: nose ${(askew * 57.3).toFixed(0)} degrees off`);
  }
});

test('a racer brakes for a hairpin', () => {
  let worst = 0;
  alone('kuro', RIVALS[0], 3700, 40, (a, was, lane) => {
    if (a.lane !== lane || a.curve) return;
    worst = Math.max(worst, (Math.hypot(a.x - was.x, a.z - was.z) * 60 * turned(a.yaw, was.yaw) * 60) / 9.81);
  });
  assert.ok(worst > 0.5 && worst < 4, `${worst.toFixed(1)} g`);
});

test('a car pushed in the middle of a turn stays where it is', () => {
  let pushed = 0;
  let jump = 0;
  for (const road of ['chuo', 'minato', 'umi']) {
    for (let s = 200; s < 2600 && pushed < 12; s += 160) {
      let done = false;
      alone(road, KIND_BY_ID.get('sedan'), s, 14, (a, was, lane, sim) => {
        if (done) jump = Math.max(jump, Math.hypot(a.x - was.x, a.z - was.z));
        if (done || !a.curve || a.curveProgress > a.curve.length * 0.5) return;
        done = true;
        pushed++;
        // Every other one a racer with the police behind it, hit hard enough to be shoved.
        if (pushed % 2) Object.assign(a, { kind: RIVALS[0], chase: { role: 'racer' } });
        sim.applyBody(a, { ...sim.bodyOfAgent(a), x: a.x + 0.2 });
        if (pushed % 2) sim.shove(a, 5, 1400);
      });
    }
  }
  assert.ok(pushed >= 5, `${pushed} turns`);
  assert.ok(jump < 1, `it jumped ${jump.toFixed(1)} m`);
});

test('no police car comes or goes where the player looks', () => {
  const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
  sim.clear = () => true;
  const lane = net.lane('c1-f', 1, 1);
  const q = net.sample(lane, 4000, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
  const player = { x: q.x, y: q.y, z: q.z, speed: 30, yaw: Math.atan2(q.tx, q.tz) };
  let spawned = 0;
  for (let i = 0; i < 60; i++) {
    const a = sim.spawnUnit(player, 'police', 120, 380);
    if (!a) continue;
    spawned++;
    const off = turned(Math.atan2(a.x - player.x, a.z - player.z), player.yaw);
    assert.ok(off > 0.6 || Math.hypot(a.x - player.x, a.z - player.z) >= 190, 'one appeared close ahead');
    sim.agents.length = 0;
  }
  assert.ok(spawned > 10, `${spawned} spawned`);
  // One that has lost the way to a racer far off, beside the player.
  sim.update(1 / 60, player);
  const a = sim.spawnUnitOn('police', { lane, s: 4030, speed: 20 });
  a.noRoute = 9;
  const own = Object.hasOwn(net, 'route');
  const { route } = net;
  net.route = () => null;
  sim.planRoute(a, [{ lane, s: 100 }], 2000);
  if (own) net.route = route;
  else delete net.route;
  assert.equal(a.fade, 1, 'it vanished beside the player');
});

test('the wood opens to the sea along the coast roads', () => {
  assert.deepEqual(SEA_ROADS, ['umi', 'misaki', 'shima', 'ohashi']);
  const cell = 16;
  /** @type {Map<number, { x: number, z: number }[]>} */
  const trunks = new Map();
  for (const t of fencedWorld.trees) {
    if (t.kind === TREE.shrub) continue;
    const key = Math.floor(t.x / cell) * 100003 + Math.floor(t.z / cell);
    const list = trunks.get(key);
    if (list) list.push(t);
    else trunks.set(key, [t]);
  }
  const hasTrunkNear = (ax, az, bx, bz, lim) => {
    const ux = bx - ax;
    const uz = bz - az;
    const l2 = ux * ux + uz * uz || 1;
    const i0 = Math.floor((Math.min(ax, bx) - lim) / cell);
    const i1 = Math.floor((Math.max(ax, bx) + lim) / cell);
    const j0 = Math.floor((Math.min(az, bz) - lim) / cell);
    const j1 = Math.floor((Math.max(az, bz) + lim) / cell);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = trunks.get(i * 100003 + j);
        if (!list) continue;
        for (const t of list) {
          const u = Math.min(1, Math.max(0, ((t.x - ax) * ux + (t.z - az) * uz) / l2));
          if (Math.hypot(t.x - ax - ux * u, t.z - az - uz * u) < lim) return true;
        }
      }
    }
    return false;
  };
  let total = 0;
  let clear = 0;
  let landTotal = 0;
  let landClear = 0;
  /** @type {string[]} */
  const parts = [];
  for (const id of SEA_ROADS) {
    const r = byId(id);
    let rTotal = 0;
    let rClear = 0;
    for (let s = 0; s < r.path.length; s += 8) {
      const q = r.path.sample(s);
      for (const side of [1, -1]) {
        let off = -1;
        for (let d = 6; d <= 110; d += 6) {
          if (inland(q.x + q.tz * (r.hw + d) * side, q.z - q.tx * (r.hw + d) * side) < 0) {
            off = d;
            break;
          }
        }
        if (off < 0) continue;
        rTotal++;
        const ax = q.x + q.tz * r.hw * side;
        const az = q.z - q.tx * r.hw * side;
        const bx = q.x + q.tz * (r.hw + off) * side;
        const bz = q.z - q.tx * (r.hw + off) * side;
        const ok = !hasTrunkNear(ax, az, bx, bz, 4);
        if (ok) rClear++;
        if (inland(ax, az) >= 14) {
          landTotal++;
          if (ok) landClear++;
        }
      }
    }
    total += rTotal;
    clear += rClear;
    parts.push(`${id}: ${rClear}/${rTotal} (${rTotal ? ((rClear / rTotal) * 100).toFixed(1) : '0.0'}%)`);
  }
  const pct = total ? (clear / total) * 100 : 0;
  const landPct = landTotal ? (landClear / landTotal) * 100 : 0;
  const before = 'before 948/1398 (67.8%) [umi: 367/384 (95.6%), misaki: 131/470 (27.9%), shima: 244/325 (75.1%), ohashi: 206/219 (94.1%)]';
  assert.ok(pct >= 80 && landPct >= 65, `${clear}/${total} (${pct.toFixed(1)}%) clear, where trees could stand ${landPct.toFixed(1)}% [${parts.join(', ')}]; ${before}`);
});

test('a racer at full speed stops for a player who stands behind a bend of the expressway', () => {
  const sim = new TrafficSim(net, { seed: 8, target: 0, rivals: 0, patrols: 0 });
  let tested = 0;
  for (let at = 1500; at < 8000; at += 650) {
    const lane = net.lane('c1-f', 1, 1);
    const p = net.sample(lane, at, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const player = { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, speed: 0 };
    sim.agents.length = 0;
    const a = sim.spawnUnitOn('police', { lane, s: at - 420, speed: 63 });
    // Only its kind makes it a racer.
    a.kind = RIVALS[0];
    let near = Infinity;
    for (let i = 0; i < 30 * 14; i++) {
      sim.update(1 / 30, player);
      const [dx, dz] = [a.x - p.x, a.z - p.z];
      if (Math.abs(dx * p.tx + dz * p.tz) < 5 && Math.abs(dx * p.tz - dz * p.tx) < 1.9) near = Math.min(near, a.speed);
      else if (dx * p.tx + dz * p.tz > 6) break;
    }
    tested++;
    assert.ok(near === Infinity || near < 3, `at ${at} m it comes to the player at ${near.toFixed(1)} m/s`);
  }
  assert.ok(tested > 8);
});
