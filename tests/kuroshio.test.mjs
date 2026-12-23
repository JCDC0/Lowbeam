import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { ROADS, STATIONS, TOLLS, LOTS, ZONES, WATER_LEVEL, LANDMARK_MODELS } = await import('../src/world/layout.js');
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
