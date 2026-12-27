import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drive, ground, run, toasts } from './drive-rig.mjs';

const { scatterWorld } = await import('../src/world/scatter.js');
const { riverCrossings, LOW_SLAB, SLAB_DROP, CLEARANCE_MIN } = await import('../src/world/river-bridges.js');
const { Road } = await import('../src/world/roads.js');
const { packMap, unpackMap } = await import('../src/world/world-cache.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { TrafficSim } = await import('../src/traffic/sim.js');

const scatter = scatterWorld(ground);
const waters = ground.waters;

const TABLE = [
  { river: 'inaho-river', roads: ['yama'], s: 831, deckY: 106.4, level: 104.2 },
  { river: 'inaho-river', roads: ['minori'], s: 2171, deckY: 68.9, level: 67.0 },
  { river: 'inaho-river', roads: ['tani'], s: 1273, deckY: 9.9, level: 7.6 },
  { river: 'inaho-river', roads: ['c1-f', 'c1-r'], s: 2634, deckY: 10.6, level: 6.6 },
  { river: 'inaho-river', roads: ['hama'], s: 2768, deckY: 4.4, level: 2.2 },
  { river: 'inaho-river', roads: ['sc-shirahama'], s: 221, deckY: 5.4, level: 2.2 },
  { river: 'kurogawa', roads: ['dam'], s: 3354, deckY: 14.0, level: 7.1 },
  { river: 'kurogawa', roads: ['yama'], s: 1999, deckY: 17.8, level: 7.1 },
  { river: 'kurogawa', roads: ['tani'], s: 1535, deckY: 10.8, level: 7.1 },
  { river: 'sugi-river', roads: ['sc-ryoshi'], s: 915, deckY: 20.5, level: 9.2 },
  { river: 'sugi-river', roads: ['c1-f', 'c1-r', 'ic-gyoko-fn', 'ic-gyoko-rx'], s: 7411, deckY: 11.3, level: 5.4 },
  { river: 'sugi-river', roads: ['misaki'], s: 1504, deckY: 5.0, level: 2.6 },
  { river: 'sugi-river', roads: ['sc-ama'], s: 233, deckY: 5.3, level: 2.6 },
];

test('every crossing in the brief table is found once with its deck height', (t) => {
  const crossings = ground.riverBridges;
  assert.ok(crossings.length >= TABLE.length, `expected at least ${TABLE.length} crossings, got ${crossings.length}`);
  const matched = new Set();
  for (const row of TABLE) {
    const hits = crossings.filter((c) => {
      if (c.river !== row.river) return false;
      if (!row.roads.every((id) => c.roads.includes(id))) return false;
      const lead = c.spans.find((sp) => sp.roadId === row.roads[0]);
      return !!lead && Math.abs(lead.sMid - row.s) < 40;
    });
    assert.equal(hits.length, 1, `${row.river} ${row.roads.join('+')}@${row.s}: expected 1 match, got ${hits.length}`);
    const c = hits[0];
    matched.add(c.id);
    const lead = c.spans.find((sp) => sp.roadId === row.roads[0]);
    assert.ok(Math.abs(lead.deckY - row.deckY) < 1.2, `${c.id} deckY ${lead.deckY.toFixed(2)} vs ${row.deckY}`);
    assert.ok(Math.abs(lead.level - row.level) < 0.8, `${c.id} level ${lead.level.toFixed(2)} vs ${row.level}`);
    assert.equal(c.kind, 'beam', `${c.id} expected beam`);
    t.diagnostic(`${c.id}: roads=[${c.roads.join(',')}] s0=${c.s0.toFixed(0)} s1=${c.s1.toFixed(0)} deck=${c.deckY.toFixed(1)} water=${c.level.toFixed(1)} clr=${c.clearance.toFixed(1)}`);
  }
  const extra = crossings.filter((c) => !matched.has(c.id) && c.kind !== 'low' && ['inaho-river', 'kurogawa', 'sugi-river'].includes(c.river));
  assert.equal(extra.length, 0, `unexpected beam crossings: ${extra.map((c) => c.id).join(', ')}`);
});

test('river bridge decks carry across the span and reveal the bed where clearance >= 3 m', () => {
  for (const c of ground.riverBridges) {
    for (const sp of c.spans) {
      const road = ground.roads.byId.get(sp.roadId);
      assert.ok(road, `missing road ${sp.roadId}`);
      for (let s = sp.s0; s <= sp.s1; s += 2) {
        const q = road.path.sample(s);
        const h = road.heightAt(s);
        const edgeOff = Math.max(0, road.hwAt(s) - 0.15);
        for (const d of [-edgeOff, 0, edgeOff]) {
          const x = q.x + q.tz * d;
          const z = q.z - q.tx * d;
          const res = ground.at(x, z, h);
          assert.ok(res.road !== null, `${c.id} ${sp.roadId} s=${s.toFixed(1)} d=${d.toFixed(2)} lost deck`);
          assert.ok(Math.abs(res.h - h) < 0.25, `${c.id} ${sp.roadId} s=${s.toFixed(1)} h=${res.h.toFixed(2)} vs ${h.toFixed(2)}`);
        }
      }
      const qMid = road.path.sample(sp.sMid);
      const slabDrop = sp.kind === 'low' ? LOW_SLAB : SLAB_DROP;
      const minTop = Math.min(road.heightAt(sp.s0), road.heightAt(sp.sMid), road.heightAt(sp.s1));
      const underside = minTop - slabDrop;
      const hfBed = ground.hf.at(qMid.x, qMid.z);
      const clr = underside - Math.min(sp.bedY, hfBed);
      if (clr >= CLEARANCE_MIN) {
        const under = ground.at(qMid.x, qMid.z, hfBed);
        assert.equal(under.road?.surface === 'riverbed' ? null : under.road, null, `${c.id} ${sp.roadId} returned ${under.road?.id} at bed height (deck=${road.heightAt(sp.sMid).toFixed(2)}, hfBed=${hfBed.toFixed(2)}, spBed=${sp.bedY.toFixed(2)}, clr=${clr.toFixed(2)})`);
        assert.ok(Math.abs(under.h - hfBed) < 0.35, `${c.id} ${sp.roadId} bed height ${under.h.toFixed(2)} vs ${hfBed.toFixed(2)}`);
      } else {
        const blocker = scatter.boxes.find((b) =>
          b.y0 !== undefined && b.y1 !== undefined &&
          b.y0 < Math.min(sp.bedY, hfBed) &&
          b.y1 <= underside + 0.02 &&
          b.y1 >= underside - 0.02 &&
          Math.hypot(b.x - road.path.sample((sp.s0 + sp.s1) * 0.5).x, b.z - road.path.sample((sp.s0 + sp.s1) * 0.5).z) < 2,
        );
        assert.ok(blocker, `${c.id} ${sp.roadId} clr=${clr.toFixed(2)} missing low-clearance closing box`);
      }
    }
  }
});

test('parapets stay off the carriageway and piers clear roads below and SUGI middle third', () => {
  const riverBridges = scatter.bridges.filter((br) => br.river);
  assert.ok(riverBridges.length >= 13, `expected >= 13 river bridge meshes, got ${riverBridges.length}`);
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  for (const br of riverBridges) {
    const road = br.road;
    if (br.kind !== 'low') {
      for (const sp of br.riverSpans || []) {
        const p = road.path;
        for (let s = sp.s0 + 1; s < sp.s1 - 1; s += 4) {
          const q = p.sample(s);
          const h = road.heightAt(s);
          const hw = road.hwAt(s);
          for (const b of scatter.boxes) {
            if (b.hx > 0.4 || b.y0 === undefined || b.y1 === undefined) continue;
            if (b.y0 < h - 0.5 || b.y1 > h + 1.2) continue;
            if (Math.hypot(b.x - q.x, b.z - q.z) > hw + 1.5) continue;
            if (ground.roads.query(b.x, b.z, hit, 0, -Infinity, h) && hit.road === road) {
              const dist = Math.abs(hit.d);
              assert.ok(dist - b.hx > hw - 0.05, `parapet on carriageway of ${road.id} at s=${s.toFixed(1)} (dist=${dist.toFixed(2)}, hx=${b.hx}, hw=${hw.toFixed(2)})`);
            }
          }
        }
        if (sp.s1 - sp.s0 >= 16) {
          const spanPiers = br.piers.filter((pr) => {
            const nr = road.path.nearest(pr.x, pr.z);
            return nr.s >= sp.s0 && nr.s <= sp.s1;
          });
          assert.ok(spanPiers.length > 0, `expected piers on ${road.id} span ${sp.s0.toFixed(0)}-${sp.s1.toFixed(0)} (${(sp.s1 - sp.s0).toFixed(1)} m)`);
        }
      }
    }
    for (const pier of br.piers) {
      assert.equal(
        ground.roads.carriageway(pier.x, pier.z, 1.0, pier.bottom, road),
        false,
        `pier of ${road.id} stands in a lane below at (${pier.x.toFixed(1)}, ${pier.z.toFixed(1)})`,
      );
      for (const sp of br.riverSpans || []) {
        if (sp.river !== 'sugi-river') continue;
        const dx = pier.x - sp.riverCenter[0];
        const dz = pier.z - sp.riverCenter[1];
        const perp = Math.abs(dx * -sp.riverDir[1] + dz * sp.riverDir[0]);
        assert.ok(perp > sp.riverHalf / 3 + 0.9, `pier of ${road.id} stands in SUGI middle third (perp=${perp.toFixed(2)}, half=${sp.riverHalf})`);
      }
    }
  }
});

test('lowBridge gravel road produces kind low and ford road produces no bridge', () => {
  const synthRiver = { id: 'synth', name: 'SYNTH', depth: 1.3, bank: 8, points: [[0, -60, 10, 6], [0, 60, 10, 6]] };
  const mkRoad = (def) => {
    const r = new Road({ name: def.id, surface: 'gravel', hw: 3.2, priority: 2.3, smooth: 0, points: [[-40, 0], [40, 0]], ...def }, 0);
    r.h.fill(def.h);
    return r;
  };
  const lowRoad = mkRoad({ id: 'low-test', lowBridge: true, h: 10.35 });
  const fordRoad = mkRoad({ id: 'ford-test', ford: true, h: 8.7 });
  const lowCross = riverCrossings([lowRoad], [synthRiver]);
  assert.equal(lowCross.length, 1);
  assert.equal(lowCross[0].kind, 'low');
  assert.ok(Math.abs(lowCross[0].height - 0.35) < 0.01);
  assert.equal(riverCrossings([fordRoad], [synthRiver]).length, 0);
});

test('no field, house, tree, lamp, pole, vending machine, or clutter sits in water', () => {
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const f = scatter.fields;
  for (const list of [f.cells, f.canals, f.houses, f.orchard, f.tea, f.fans, f.props.racks, f.props.scarecrows, f.props.sheds]) {
    for (const item of list) {
      assert.ok(!waters.covers(item.x, item.z), `field item in water at (${item.x.toFixed(1)}, ${item.z.toFixed(1)})`);
    }
  }
  for (const b of scatter.buildings) assert.ok(!waters.covers(b.x, b.z), `building ${b.kind} in water`);
  for (const tr of scatter.trees) assert.ok(!waters.covers(tr.x, tr.z), 'tree in water');
  for (const lm of scatter.lamps) {
    const onDeck = ground.roads.query(lm.x, lm.z, hit, 1, -Infinity, lm.y + 0.5) && (hit.lift || 0) > 0.6;
    assert.ok(onDeck || !waters.covers(lm.x, lm.z), 'lamp in water');
  }
  for (const pl of scatter.poles.poles) assert.ok(!waters.covers(pl.x, pl.z), 'pole in water');
  for (const vm of scatter.vending) assert.ok(!waters.covers(vm.x, vm.z), 'vending in water');
  for (const cl of scatter.clutter) assert.ok(!waters.covers(cl.x, cl.z), 'clutter in water');
});

test('perimeter fence stays closed across rivers as a net', () => {
  const riverSteps = scatter.fences.steps.filter((st) => {
    const mx = (st.ax + st.bx) * 0.5;
    const mz = (st.az + st.bz) * 0.5;
    const lvl = waters.levelAt(mx, mz);
    return lvl > -Infinity && lvl > ground.hf.at(mx, mz);
  });
  assert.ok(riverSteps.length > 0, 'expected perimeter fence steps crossing rivers');
  for (const st of riverSteps) {
    assert.equal(st.kind, 'net', `fence over river at (${st.ax.toFixed(1)}, ${st.az.toFixed(1)}) is ${st.kind}, expected net`);
  }
  const packed = packMap(ground, scatter);
  const unpacked = unpackMap(packed);
  assert.equal(unpacked.ground.riverBridges.length, ground.riverBridges.length);
  assert.ok(unpacked.ground.riverBridgeCells.size > 0);
});

test('cars in deep water of INAHO and KUROGAWA are pulled out onto a road, and traffic inSea uses waterLevelAt', () => {
  const pickDeep = (riverId) => {
    const r = waters.rivers.find((w) => w.id === riverId);
    assert.ok(r, `missing river ${riverId}`);
    for (const p of r.points) {
      const h = ground.at(p.x, p.z);
      if (h.surface === 'water' && p.y - h.h > 0.9 && !ground.roads.query(p.x, p.z, { road: null, s: 0, d: 0, h: 0, edge: 0 }, 4, -Infinity, Infinity)) {
        return { x: p.x, z: p.z, waterTop: p.y, bed: h.h };
      }
    }
    assert.fail(`no deep open spot found in ${riverId}`);
  };
  const sim = new TrafficSim(null);
  sim.groundAt = (x, z, y) => ground.at(x, z, y).h;
  sim.waterLevelAt = (x, z) => ground.waterLevelAt(x, z);

  for (const riverId of ['inaho-river', 'kurogawa']) {
    const spot = pickDeep(riverId);
    assert.equal(sim.inSea(spot.x, spot.z, spot.waterTop), true, `${riverId} inSea should be true`);
    drive.start(CARS[0], 0);
    toasts.length = 0;
    drive.car.place(spot.x, spot.z, 0, drive.ground);
    run(0.2);
    assert.ok(toasts.some((m) => m.includes('PULLED OUT OF THE WATER')), `${riverId} toasts: ${toasts.join(', ')}`);
    assert.notEqual(drive.car.state.surfFront, 'water', `${riverId} still in water`);
    const rescued = ground.at(drive.car.state.x, drive.car.state.z, drive.car.state.y);
    assert.ok(rescued.road !== null, `${riverId} not placed on a road`);
  }
});

test('a car that is reset on a bridge stands on the bridge, and the hill is cut down to every bridge road', () => {
  for (const road of ground.roads.roads) {
    for (const sp of road.riverSpans || []) {
      if (sp.kind === 'low') continue;
      for (let s = sp.s0; s <= sp.s1; s += 3) {
        const q = road.path.sample(s);
        const h = road.heightAt(s);
        assert.ok(Math.abs(ground.at(q.x, q.z, h + 0.5).h - h) < 0.3, `${road.id} at ${s.toFixed(0)}: not on the deck`);
        assert.ok(ground.hf.at(q.x, q.z) < h + 0.1, `${road.id} at ${s.toFixed(0)}: ${(ground.hf.at(q.x, q.z) - h).toFixed(1)} m of hill on the road`);
      }
    }
  }
});
