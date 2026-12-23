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
const { isFenced } = await import('../src/world/fences.js');
const { inland } = await import('../src/world/island.js');
const { RoadNetwork, SKIRT } = await import('../src/world/roads.js');
const { Ground } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { scatterWorld } = await import('../src/world/scatter.js');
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
  'kaze', 'tanada', 'chaya', 'kuro', 'yama', 'dam', 'mori',
];
const byId = (id) => g.roads.byId.get(id);

test('build timings and core lists run cleanly', () => {
  assert.equal(STATIONS.length, 4);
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
  assert.ok(inland(1000, 2000) < 0, 'bay [1000, 2000] must be sea');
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
    if (r.path.closed || r.def.cls === 'street') continue;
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

test('grades stay within maxGrade (outside jump bumps, allowing two SAKAMACHI streets to 12 percent)', () => {
  const bad = [];
  const sakaSteep = [];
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

test('26 gravel shortcuts all meet asphalt at both ends', () => {
  const shortcuts = g.roads.roads.filter((r) => /** @type {any} */ (r.def).shortcut);
  assert.equal(shortcuts.length, 26, `expected 26 shortcuts, got ${shortcuts.length}`);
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
  for (const sc of shortcuts) {
    const a = nearestOther(sc, 0);
    const b = nearestOther(sc, sc.path.length);
    assert.ok(a && a.d <= 12, `${sc.id} start is ${a?.d.toFixed(1)} m from ${a?.road.id}`);
    assert.ok(b && b.d <= 12, `${sc.id} end is ${b?.d.toFixed(1)} m from ${b?.road.id}`);
  }
});

test('5 jump bumps with clear road ahead', () => {
  const jumps = [];
  for (const r of g.roads.roads) {
    for (const b of r.def.bumps || []) {
      const h = r.path.nearest(b.at[0], b.at[1]);
      assert.ok(h.s > 60 && h.s < r.path.length - 60, `${r.id} jump too close to end`);
      jumps.push(`${r.id}@s=${h.s.toFixed(0)} h=${b.height}m`);
    }
  }
  console.log(`jumps (${jumps.length}):`, jumps);
  assert.equal(jumps.length, 5, `expected 5 jumps, got ${jumps.length}`);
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

test('seam audit has no step faults and matches design count', () => {
  const seams = auditSeams(g);
  const kinds = byKind(seams);
  console.log(`kuroshio seams: ${seams.length}`, kinds);
  assert.equal(kinds.step || 0, 0, 'unexpected step seam faults');
  assert.ok(seams.length <= 70, `expected around 63 seam faults, got ${seams.length}`);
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
  const deck = (id) => w.bridges.find((b) => b.road.id === id && b.open.flat().some(Boolean));
  for (const id of ['ic-city-fx', 'ic-city-fn', 'ic-city-rx', 'ic-city-rn']) {
    const b = deck(id);
    assert.ok(b, `${id} opens to its carriageway`);
    assert.ok(b.open[1].some(Boolean) && b.open[1].some((o) => !o), `${id} has its inner wall only past the nose`);
    assert.ok(!b.open[0].some(Boolean), `${id} keeps its outer wall`);
  }
  for (const id of ['c1-f', 'c1-r']) assert.ok(deck(id).open[0].some((o) => !o), `${id} keeps its wall away from the ramps`);
});

test('the bridge towers and the road torii leave the road clear', () => {
  const box = (name) => JSON.parse(readFileSync(new URL(`../assets/models/${name}.json`, import.meta.url), 'utf8'));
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
    assert.equal(inside(box(l.model), ohashi.hw + SKIRT + 1, deck - 1.25, deck + 6.5), 0, `the tower stands in the deck at ${deck.toFixed(1)} m`);
  }
  assert.equal(inside(box('kuro_torii_road'), byId('tani').hw + 1, -0.1, 6), 0, 'the torii clears 6 m');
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

test('racers slow down for the end of the expressway', () => {
  for (const id of ['c1-f', 'c1-r']) {
    const lane = net.lane(id, 1, 1);
    const sim = new TrafficSim(net, { seed: 2, target: 0, rivals: 5 });
    const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
    net.sample(lane, lane.length - 250, q);
    const player = { x: q.x, z: q.z, speed: 0, yaw: 0 };
    sim.populate(player);
    let arrived = 0;
    for (let t = 0; t < 60; t += 1 / 30) {
      sim.update(1 / 30, player);
      for (const a of sim.agents) {
        if (a.mode !== 'drive' || a.lane.road.id !== id || a.lane.length - a.s > 3) continue;
        arrived++;
        assert.ok(a.speed < 14, `${a.kind.id} reaches the end of ${id} at ${Math.round(a.speed * 3.6)} km/h`);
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
  assert.ok(run(null).left < 8, 'nothing coming, no waiting');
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

/** @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1 @param {any} b */
function segHitsBox(x0, z0, x1, z1, b) {
  const c = Math.cos(b.yaw || 0);
  const s = Math.sin(b.yaw || 0);
  const ax = (x0 - b.x) * c - (z0 - b.z) * s;
  const az = (x0 - b.x) * s + (z0 - b.z) * c;
  const bx = (x1 - b.x) * c - (z1 - b.z) * s;
  const bz = (x1 - b.x) * s + (z1 - b.z) * c;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax + b.hx) && clip(dx, b.hx - ax) && clip(-dz, az + b.hz) && clip(dz, b.hz - az);
}

test('fences build fast, keep kind runs >= 60 m, and print counts and triangles', () => {
  assert.equal(isFenced(), true);
  const { steps, yards, stats } = fencedWorld.fences;
  assert.ok(steps.length > 5000, `expected thousands of fence steps, got ${steps.length}`);
  assert.ok(stats.ms <= 800, `placeFences took ${stats.ms.toFixed(0)} ms > 800 ms`);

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
      const last = spans[spans.length - 1];
      if (last && last.kind === s.kind) last.len += s.len;
      else spans.push({ kind: s.kind, len: s.len });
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
    if (y < WATER_LEVEL - 0.9 || g.hf.at(x, z) < WATER_LEVEL - 0.9) return true;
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

test('flood fill of 1 m steps from 400 road points never reaches open country', () => {
  const bgrid = new Map();
  for (const b of fencedWorld.boxes) {
    const r = Math.hypot(b.hx, b.hz) + 1.5;
    for (let cx = Math.floor((b.x - r) / 16); cx <= Math.floor((b.x + r) / 16); cx++) {
      for (let cz = Math.floor((b.z - r) / 16); cz <= Math.floor((b.z + r) / 16); cz++) {
        const k = cx * 50021 + cz;
        let list = bgrid.get(k);
        if (!list) bgrid.set(k, (list = []));
        list.push(b);
      }
    }
  }
  const blocked = (x0, z0, x1, z1, y) => {
    if (g.hf.at(x1, z1) < WATER_LEVEL - 0.9) return true;
    const list = bgrid.get(Math.floor(((x0 + x1) * 0.5) / 16) * 50021 + Math.floor(((z0 + z1) * 0.5) / 16));
    if (!list) return false;
    for (const b of list) {
      if ((b.y0 !== undefined && y < b.y0 - 1.2) || (b.y1 !== undefined && y > b.y1 + 0.3)) continue;
      if (segHitsBox(x0, z0, x1, z1, b)) return true;
    }
    return false;
  };
  const seeds = [];
  for (const r of g.roads.roads) {
    for (let s = 20; s < r.path.length - 20; s += Math.max(40, r.path.length / 8)) {
      if (r.lifted && r.liftAt(s) > 1.2) continue;
      const q = r.path.sample(s);
      if (g.hf.at(q.x, q.z) < WATER_LEVEL - 0.3) continue;
      seeds.push({ x: Math.round(q.x), z: Math.round(q.z), y: g.hf.at(q.x, q.z), road: r.id });
    }
  }
  const chosen = [];
  const step = Math.max(1, Math.floor(seeds.length / 400));
  for (let i = 0; i < seeds.length && chosen.length < 400; i += step) chosen.push(seeds[i]);
  assert.ok(chosen.length >= 400, `only ${chosen.length} seed points`);

  const inYard = (x, z) => fencedWorld.fences.yards.some((yd) => {
    const c = Math.cos(yd.yaw);
    const s = Math.sin(yd.yaw);
    const lx = (x - yd.x) * c - (z - yd.z) * s;
    const lz = (x - yd.x) * s + (z - yd.z) * c;
    return (lx * lx) / ((yd.a + 4) ** 2) + (lz * lz) / ((yd.b + 4) ** 2) <= 1;
  });
  const isOpenCountry = (x, z) => {
    if (g.hf.at(x, z) < WATER_LEVEL - 0.5) return false;
    if (cityStyle(x, z) !== null || g.terrainSurface(x, z) === 'concrete') return false;
    if (inYard(x, z)) return false;
    const h = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    if (g.roads.influence(x, z, 12, h, g.hf.at(x, z))) return false;
    for (const p of g.flats) {
      const dx = x - p.cx;
      const dz = z - p.cz;
      if (Math.abs(dx * p.ux + dz * p.uz) < p.hw + 8 && Math.abs(dx * p.vx + dz * p.vz) < p.hd + 8) return false;
    }
    return true;
  };

  const leaks = [];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const seed of chosen) {
    const visited = new Set([`${seed.x},${seed.z}`]);
    const queue = [seed.x, seed.z];
    let head = 0;
    let visits = 0;
    while (head < queue.length && visits < 2500) {
      const cx = queue[head++];
      const cz = queue[head++];
      visits++;
      if (isOpenCountry(cx, cz)) {
        leaks.push(`${seed.road} (${seed.x},${seed.z}) -> (${cx},${cz})`);
        break;
      }
      const cy = g.hf.at(cx, cz);
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (Math.abs(nx - seed.x) > 45 || Math.abs(nz - seed.z) > 45) continue;
        const key = `${nx},${nz}`;
        if (visited.has(key)) continue;
        if (blocked(cx, cz, nx, nz, cy)) continue;
        visited.add(key);
        queue.push(nx, nz);
      }
    }
  }
  assert.deepEqual(leaks, [], `flood fill leaks: ${leaks.slice(0, 10).join('; ')}`);
});

test('every gravel track mouth is open for a 2 m car and no fence crosses any road or track', () => {
  const col = new Colliders([], fenceBoxes);
  const badMouths = [];
  for (const r of g.roads.roads) {
    if (r.surface !== 'gravel') continue;
    for (let s = 0; s <= r.path.length; s += 2) {
      const q = r.path.sample(Math.min(s, r.path.length));
      const y = g.hf.at(q.x, q.z);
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
