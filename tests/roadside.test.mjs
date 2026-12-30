/**
 * Kuroshio roadside audit fixes (`docs/agents/tasks/P21-1-roadside.md`): items 1 to 5, 7, 9 and 10,
 * plus quick checks for items 6, 8 and 12. Builds the Kuroshio ground once and keeps under 60 s.
 */
import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { Ground, padDistance } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Horizon } = await import('../src/world/horizon.js');
const { GANTRY } = await import('../src/world/gantries.js');
const { leanAt } = await import('../src/world/buildings.js');
const { placeDeadEndBoards } = await import('../src/world/highway.js');
const { placeSignals, SIGNAL } = await import('../src/world/signals.js');
const { placeGreenery } = await import('../src/world/greenery.js');
const { filterVending, placeVending, VENDING, GLOW } = await import('../src/world/vending.js');
const { placeMarkings } = await import('../src/world/markings.js');
const { junctionPatch, patchHeight } = await import('../src/world/junctions.js');
const { snowAt } = await import('../src/world/alpine.js');
const { SKIRT } = await import('../src/world/roads.js');
const { WATER_LEVEL, HAMLETS, cityStyle } = await import('../src/world/layout.js');

const g = new Ground();
const net = new TrafficNet(g.roads);
const signals = placeSignals(net, g);
const w = scatterWorld(g, { signals });

test('1: Horizon.update reports full refreshes and build-ocean gates glint on lakes', () => {
  const h = new Horizon(() => 0);
  assert.equal(h.update({ x: 0, y: 2, z: 0 }), true, 'first update refreshes all sectors');
  assert.equal(h.update({ x: 5, y: 2, z: 0 }), false, 'small move updates a quarter');
  assert.equal(h.update({ x: 40, y: 2, z: 0 }), true, 'horizontal jump refreshes all sectors');
  assert.equal(h.update({ x: 40, y: 10, z: 0 }), true, 'vertical jump refreshes all sectors');
  assert.equal(h.update({ x: 41, y: 10, z: 0 }), false, 'next small move updates a quarter');

  const oceanSrc = readFileSync(new URL('../src/world/build-ocean.js', import.meta.url), 'utf8');
  assert.match(oceanSrc, /if\s*\(\s*isLake\s*<\s*0\.5\s*&&\s*uRain\s*<\s*0\.01\s*&&\s*uKeyDir\.y\s*>\s*0\.0/, 'GLINT block must be gated by isLake < 0.5');
});

test('2: every c1 and c2 exit has both gantries, and deck posts sit on the deck edge and median', () => {
  const exits = g.roads.roads.filter((r) => r.def.slip?.kind === 'exit' && /^c[12]-/.test(r.def.slip.carriageId));
  assert.ok(exits.length >= 18, `expected c1/c2 exits, got ${exits.length}`);
  for (const r of exits) {
    const mine = w.highway.gantries.filter((gt) => gt.ramp === r.id);
    assert.equal(mine.length, 2, `${r.id} has ${mine.length} gantries`);
  }
  for (const gt of w.highway.gantries) {
    const C = g.roads.byId.get(gt.carriage);
    const onDeck = !!(C.lifted && C.liftAt(gt.s) > 1.2);
    if (!onDeck) continue;
    assert.equal(gt.outer, 0.4, `${gt.ramp} deck outer drop`);
    assert.equal(gt.inner, 0.4, `${gt.ramp} deck inner drop`);
    assert.ok(gt.post > 0 && gt.post <= SKIRT - 0.35, `${gt.ramp} deck outer post ${gt.post} off deck`);
    const lx = Math.cos(gt.yaw);
    const lz = -Math.sin(gt.yaw);
    const px = gt.x + lx * (gt.hw + gt.post);
    const pz = gt.z + lz * (gt.hw + gt.post);
    assert.ok(!g.roads.carriageway(px, pz, 0.04, gt.y), `${gt.ramp} outer post in lane`);
  }
  assert.equal(GANTRY.deckPost, 0.4);
});

test('3: no two highway rail segments sit on top of each other', () => {
  const rails = w.highway.rails;
  const cos25 = Math.cos((25 * Math.PI) / 180);
  /** @type {Map<string, typeof rails>} */
  const grid = new Map();
  const dups = [];
  for (const r of rails) {
    const cx = Math.floor(r.x / 4);
    const cz = Math.floor(r.z / 4);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const o of grid.get(`${cx + dx},${cz + dz}`) || []) {
          if (Math.hypot(r.x - o.x, r.z - o.z) < 0.6 && Math.abs(r.y - o.y) < 1 && Math.abs(Math.cos(r.yaw - o.yaw)) > cos25) {
            dups.push(`(${r.x.toFixed(1)}, ${r.y.toFixed(1)}, ${r.z.toFixed(1)})`);
          }
        }
      }
    }
    const k = `${cx},${cz}`;
    const list = grid.get(k);
    if (list) list.push(r);
    else grid.set(k, [r]);
  }
  assert.deepEqual(dups, [], `overlapping rails: ${dups.slice(0, 5).join(', ')}`);
});

test('4: every lit crossing has heads, no pole sits in a lot, and every foot reaches the ground below', () => {
  const byNode = new Map();
  for (const s of signals) {
    byNode.set(s.node, (byNode.get(s.node) || 0) + 1);
  }
  const missing = [];
  for (let i = 0; i < net.nodes.length; i++) {
    const n = net.nodes[i];
    if (!byNode.has(n)) missing.push(`node ${i} (${n.x.toFixed(0)}, ${n.z.toFixed(0)})`);
  }
  assert.deepEqual(missing, [], `lit crossings with 0 heads: ${missing.join(', ')}`);

  const inLots = [];
  const shortFeet = [];
  for (const s of signals) {
    for (const pad of g.lots) {
      if (padDistance(pad, s.px, s.pz) < 1) inLots.push(`${s.road} in ${pad.id}`);
    }
    const roadY = s.y - SIGNAL.height;
    const targetFoot = Math.min(roadY, g.hf.at(s.px, s.pz)) - 0.4;
    if (s.py > targetFoot + 0.01) shortFeet.push(`${s.road} py=${s.py.toFixed(2)} > ${targetFoot.toFixed(2)}`);
    if (s.poleSide === -1) assert.ok(s.arm > 0, `${s.road} right-side pole arm`);
  }
  assert.deepEqual(inLots, [], `signal poles in lots: ${inLots.join(', ')}`);
  assert.deepEqual(shortFeet, [], `short signal poles: ${shortFeet.slice(0, 5).join(', ')}`);
});

test('5: narrow-sidewalk poles step behind the walk, reach terrain, and greenery keeps clear of signals', () => {
  const badPoles = [];
  for (const p of w.poles.poles) {
    const expectedFoot = Math.min(p.y, g.hf.at(p.x, p.z));
    if ((p.foot ?? p.y) > expectedFoot + 0.01) badPoles.push(`foot above terrain at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
    const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    if (g.roads.query(p.x, p.z, hit, 1.5, -Infinity, p.y) && hit.road.walk > 0 && hit.road.walk < 1.2) {
      const off = Math.abs(hit.d) - hit.road.hwAt(hit.s);
      if (Math.abs(off - (hit.road.walk + 0.35)) < 0.05) {
        if (g.hf.at(p.x, p.z) < WATER_LEVEL) badPoles.push(`behind-walk pole in water at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
        if (g.lots.some((pad) => padDistance(pad, p.x, p.z) < 0)) badPoles.push(`behind-walk pole in lot at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
        if (g.roads.carriageway(p.x, p.z, 0.18 + 0.3, p.y)) badPoles.push(`behind-walk pole near carriageway at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`);
      }
    }
  }
  assert.deepEqual(badPoles, [], badPoles.slice(0, 5).join('; '));

  const bambooNearCrossing = w.greenery.filter((pl) => pl.kind === 'bamboo' && g.junctions.some((j) => Math.hypot(pl.x - j.x, pl.z - j.z) < 25));
  assert.equal(bambooNearCrossing.length, 0, `${bambooNearCrossing.length} bamboo within 25 m of a crossing`);

  const sigPlants = placeGreenery(g, { circles: [], boxes: [], buildings: [], signals });
  const closeToPole = [];
  for (const pl of sigPlants) {
    if (pl.kind !== 'tuft' && pl.kind !== 'bamboo') continue;
    for (const s of signals) {
      if (Math.abs(pl.y - s.py) > 4) continue;
      if (Math.hypot(pl.x - s.px, pl.z - s.pz) < 2.5) {
        closeToPole.push(`${pl.kind} at (${pl.x.toFixed(1)}, ${pl.z.toFixed(1)})`);
        break;
      }
    }
  }
  assert.deepEqual(closeToPole, [], `tufts/bamboo within 2.5 m of signal pole: ${closeToPole.slice(0, 5).join(', ')}`);
});

test('no traffic light stands in a house or against a vending machine', () => {
  const hits = [];
  for (const p of signals) {
    for (const b of w.buildings) {
      if (['parking', 'garden', 'yard'].includes(b.kind) || Math.hypot(b.x - p.px, b.z - p.pz) > 60) continue;
      const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
      const [dx, dz] = [p.px - b.x, p.pz - b.z];
      if (Math.max(Math.abs(dx * c - dz * s) - b.w / 2, Math.abs(dx * s + dz * c) - b.d / 2) < 0.1) hits.push(`${b.kind} at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
    }
    for (const v of w.vending) if (Math.hypot(v.x - p.px, v.z - p.pz) < 0.6) hits.push(`machine at ${v.x.toFixed(0)}, ${v.z.toFixed(0)}`);
  }
  assert.deepEqual(hits, []);
});

test('6, 8, 12: turning bulbs, dead-end boards, snow/tuft clearance, and paddock markings', () => {
  const treesClose = [];
  for (const t of w.trees) {
    if (g.roads.carriageway(t.x, t.z, 2.0, t.y)) treesClose.push(`(${t.x.toFixed(1)}, ${t.z.toFixed(1)})`);
  }
  assert.deepEqual(treesClose, [], `trees within 2 m of road/bulb: ${treesClose.slice(0, 5).join(', ')}`);

  for (const r of g.roads.roads) {
    if (!r.def.spur || !r.def.taper) continue;
    const mid = r.path.sample(r.path.length / 2);
    if (!cityStyle(mid.x, mid.z)) assert.equal(r.walk, 0, `out-of-town spur ${r.id} has walk=${r.walk}`);
  }
  const boards = placeDeadEndBoards(g);
  const spurs = g.roads.roads.filter((r) => r.def.spur && r.def.taper && !r.path.closed);
  // And one at each of the three streets that just stop: port-b36, hotels-a103 and the island road at Shirahama.
  assert.equal(boards.length, spurs.length + 3, `expected ${spurs.length + 3} dead-end boards, got ${boards.length}`);
  for (const db of boards.slice(0, spurs.length)) {
    assert.equal(db.w, 4);
    const spur = spurs.reduce((a, b) => {
      const qa = a.path.sample(a.path.length);
      const qb = b.path.sample(b.path.length);
      return Math.hypot(qa.x - db.x, qa.z - db.z) < Math.hypot(qb.x - db.x, qb.z - db.z) ? a : b;
    });
    const qe = spur.path.sample(spur.path.length);
    const past = (db.x - qe.x) * qe.tx + (db.z - qe.z) * qe.tz;
    assert.ok(past >= 1.14, `board only ${(past - 0.14).toFixed(2)} m past ${spur.id} end`);
    const lx = Math.cos(db.yaw);
    const lz = -Math.sin(db.yaw);
    for (const u of [-2, 0, 2]) {
      assert.ok(!g.roads.carriageway(db.x + lx * u, db.z + lz * u, 1.0, db.y, spur), `board too close to another road at (${db.x.toFixed(1)}, ${db.z.toFixed(1)})`);
    }
  }

  const badTufts = [];
  for (const pl of w.greenery) {
    if (pl.kind !== 'tuft') continue;
    if (g.roads.carriageway(pl.x, pl.z, 1.0, pl.y)) badTufts.push(`edge (${pl.x.toFixed(1)}, ${pl.z.toFixed(1)})`);
    const e = 4;
    const slope = Math.hypot(g.hf.at(pl.x + e, pl.z) - g.hf.at(pl.x - e, pl.z), g.hf.at(pl.x, pl.z + e) - g.hf.at(pl.x, pl.z - e)) / (2 * e);
    if (snowAt(pl.x, pl.z, pl.y, slope) > 0.01) badTufts.push(`snow (${pl.x.toFixed(1)}, ${pl.y.toFixed(1)}, ${pl.z.toFixed(1)})`);
  }
  assert.deepEqual(badTufts, [], `bad tufts: ${badTufts.slice(0, 5).join(', ')}`);

  assert.equal(g.roads.byId.get('paddock').def.lines, 'none');
});

test('7: filterVending keeps only clusters backed by a non-parking building, pad/lot, or hamlet', () => {
  const boxes = [];
  const lights = [];
  const all = placeVending(g, signals.map((s) => ({ x: s.px, z: s.pz, r: 0.1 })), boxes, lights);
  const before = [boxes.length, lights.length];
  const kept = filterVending(all, w.buildings, g, boxes, lights);
  assert.ok(kept.length > 0 && kept.length < all.length, `kept ${kept.length} / ${all.length}`);
  assert.ok(boxes.length < before[0], 'dropped clusters lose their boxes');
  assert.ok(lights.length < before[1], 'dropped clusters lose their glow lights');
  assert.equal(w.vending.length, kept.length, `the world has the filtered ones: ${w.vending.length} of ${kept.length}`);

  const hasBldgBehind = (m) => {
    const fx = Math.sin(m.yaw);
    const fz = Math.cos(m.yaw);
    return w.buildings.some((b) => {
      if (b.kind === 'parking') return false;
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      const u = (m.x - b.x) * c - (m.z - b.z) * s;
      const v = (m.x - b.x) * s + (m.z - b.z) * c;
      const cu = Math.max(-b.w / 2, Math.min(b.w / 2, u));
      const cv = Math.max(-b.d / 2, Math.min(b.d / 2, v));
      const px = b.x + cu * c + cv * s;
      const pz = b.z - cu * s + cv * c;
      const dx = px - m.x;
      const dz = pz - m.z;
      const dist = Math.hypot(dx, dz);
      return dist <= 9 && (dist < 0.1 || dx * -fx + dz * -fz >= 0);
    });
  };
  const nearFlat = (m) => g.flats.some((pad) => padDistance(pad, m.x, m.z) < 14);
  const hamletCount = w.vending.filter((m) => m.hamlet).length;
  assert.equal(kept.filter((m) => m.hamlet).length, hamletCount, 'all hamlet machines kept');
  assert.equal(hamletCount, HAMLETS.length, 'one machine per hamlet');

  for (const m of kept) {
    if (m.hamlet) continue;
    const mates = kept.filter((o) => Math.hypot(o.x - m.x, o.z - m.z) < VENDING.w * 3 && Math.abs(Math.cos(o.yaw - m.yaw)) > 0.99);
    assert.ok(mates.some((o) => hasBldgBehind(o) || nearFlat(o)), `cluster at (${m.x.toFixed(1)}, ${m.z.toFixed(1)}) has no backing`);
  }
  const keptGlows = lights.filter((l) => l.range === GLOW.range && l.c[0] === GLOW.c[0] && l.c[2] === GLOW.c[2]);
  assert.ok(keptGlows.length >= kept.length / 3);
});

test('9: no zebra corner outside its junction patch comes within 0.3 m of another carriageway', () => {
  const marks = placeMarkings(g.junctions);
  const zebras = marks.filter((m) => m.kind === 'zebra');
  assert.ok(zebras.length > 0);
  const bad = [];
  for (const m of zebras) {
    const own = g.roads.byId.get(m.road);
    const j = g.junctions.reduce((a, b) => (Math.hypot(b.x - m.x, b.z - m.z) < Math.hypot(a.x - m.x, a.z - m.z) ? b : a));
    const patch = junctionPatch(j);
    const c = Math.cos(m.yaw);
    const s = Math.sin(m.yaw);
    for (const [u, v] of [[-m.w / 2, -m.d / 2], [m.w / 2, -m.d / 2], [-m.w / 2, m.d / 2], [m.w / 2, m.d / 2]]) {
      const px = m.x + c * u + s * v;
      const pz = m.z - s * u + c * v;
      if (patch && patchHeight(patch, px, pz) !== null) continue;
      if (g.roads.carriageway(px, pz, 0.299, m.y, own, 2.0)) {
        bad.push(`${m.road} corner (${px.toFixed(1)}, ${pz.toFixed(1)})`);
      }
    }
  }
  assert.deepEqual(bad, [], `zebra corners within 0.3 m of another road: ${bad.slice(0, 10).join(', ')}`);
});

// 8 % is the aim; four spots in the hillside town, between crossings too close for it, reach 9.7 so that no street climbs over 10 %.
test('10: town streets change grade by at most 10 % over 4 m', () => {
  const bad = [];
  let maxG = 0;
  let maxGAt = '';
  for (const r of g.roads.roads) {
    if (r.def.cls !== 'street' || r.def.walk) continue;
    for (let s = 0; s + 12 <= r.path.length; s += 2) {
      const gr = Math.abs(r.grade(s, s + 12));
      if (gr > maxG) { maxG = gr; maxGAt = `${r.id} s=${s}`; }
    }
    for (let s = 4; s + 4 <= r.path.length; s += 2) {
      const g0 = r.grade(s - 4, s);
      const g1 = r.grade(s, s + 4);
      const dg = Math.abs(g1 - g0);
      if (dg > 0.1) {
        const i = Math.round(s / r.path.step);
        const hs = [-2, -1, 0, 1, 2].map((d) => r.h[i + d]?.toFixed(2)).join(',');
        bad.push(`${r.id} s=${s} dg=${(dg * 100).toFixed(2)}% (n=${r.path.n}, h=[${hs}])`);
      }
    }
  }
  console.log(`worst town street 12m grade: ${(maxG * 100).toFixed(2)}% at ${maxGAt}`);
  assert.deepEqual(bad, [], `sharp town street vertical breaks: ${bad.slice(0, 10).join(', ')}`);
});

test('barriers and rails climb with the road, and none is a staircase', () => {
  const steps = [];
  for (const list of [w.highway.barrier, w.highway.rails]) {
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]];
      if (a.chunk === 9000 || b.chunk === 9000 || Math.hypot(a.x - b.x, a.z - b.z) > 6.6) continue;
      const ends = (s) => [s.y - ((s.rise ?? 0) * s.len) / 2, s.y + ((s.rise ?? 0) * s.len) / 2];
      const [p, q] = [ends(a), ends(b)];
      const gap = Math.min(Math.abs(p[1] - q[0]), Math.abs(p[0] - q[1]));
      if (gap > 0.15) steps.push(`(${b.x.toFixed(0)}, ${b.z.toFixed(0)}) ${gap.toFixed(2)}`);
    }
  }
  assert.deepEqual(steps, []);
});

test('open lots lie on their ground, and no fence runs across one', () => {
  const bad = [];
  for (const b of w.buildings) {
    if (!['parking', 'yard', 'garden'].includes(b.kind)) continue;
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    if (b.lean) {
      let under = 0;
      for (let i = 0; i < 25; i++) {
        const [u, v] = [b.w * ((i % 5) / 4 - 0.5), b.d * (Math.floor(i / 5) / 4 - 0.5)];
        if (g.hf.at(b.x + u * c + v * s, b.z - u * s + v * c) > leanAt(b, u, v) + 0.4) under++;
      }
      if (under > 6) bad.push(`${b.kind} (${b.x.toFixed(0)}, ${b.z.toFixed(0)}) is under the ground`);
    }
    const cut = w.fences.steps.some((f) => {
      const [dx, dz] = [(f.ax + f.bx) / 2 - b.x, (f.az + f.bz) / 2 - b.z];
      return Math.abs(dx * c - dz * s) < b.w / 2 - 0.8 && Math.abs(dx * s + dz * c) < b.d / 2 - 0.8;
    });
    if (cut) bad.push(`a fence crosses the ${b.kind} at (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`);
  }
  assert.deepEqual(bad, []);
});

test('no sign gantry stands in a lot', () => {
  for (const t of w.highway.gantries) {
    const [x, z] = [t.x + Math.cos(t.yaw) * (t.hw + t.post), t.z - Math.sin(t.yaw) * (t.hw + t.post)];
    for (const pad of g.flats) assert.ok(padDistance(pad, x, z) > 0, `the gantry at (${x.toFixed(0)}, ${z.toFixed(0)}) stands in ${pad.id}`);
  }
});

test('no stub leads nowhere, and a road that ends after a long straight has curves to turn off by', async () => {
  const { DELTAS } = await import('../src/world/kuroshio/deltas.js');
  assert.equal(g.roads.roads.filter((r) => r.def.spur && r.def.taper).length, 0);
  assert.ok(DELTAS.length >= 25, `${DELTAS.length} curves`);
  for (const d of DELTAS) {
    const met = g.junctions.filter((j) => j.arms.some((a) => a.road.id === d.id));
    assert.equal(met.length, 2, `${d.id} meets ${met.length} crossings`);
    assert.ok(met.some((j) => j.arms.some((a) => a.road.id === d.of)), `${d.id} does not leave ${d.of}`);
    for (const j of met) assert.ok(j.arms.some((a) => !a.road.def.delta) && !(net.nodes.some((n) => Math.hypot(n.x - j.x, n.z - j.z) < 12)), `${d.id} has a traffic light`);
    for (const l of net.lanes.filter((q) => q.road.id === d.id)) assert.ok(l.ends.length, `${l.id} leads nowhere`);
    const r = g.roads.byId.get(d.id);
    for (let s = 4; s < r.path.length - 4; s += 4) assert.ok(Math.abs(r.heightAt(s + 4) - r.heightAt(s)) / 4 < 0.17, `${d.id} is steep at ${s}`);
  }
});
