import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { AREA_JP, PORTS, ROADS, ZONES } = await import('../src/world/layout.js');
const { Ground, inQuay } = await import('../src/world/ground.js');
const { placeHarbors } = await import('../src/world/kuroshio/harbors.js');
const { Colliders } = await import('../src/world/collision.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { portSlots } = await import('../src/traffic/parked.js');
const { CARGO, JobBoard, jobPlaces } = await import('../src/race/job.js');
const { Boxes } = await import('../src/race/boxes.js');
const { CLUTTER } = await import('../src/world/clutter.js');
const { mapDataOf } = await import('../src/ui/map.js');
const { buildBoats } = await import('../src/world/boat-models.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
/** @type {any[]} */
const circles = [];
/** @type {any[]} */
const boxes = [];
/** @type {any[]} */
const lights = [];
const harbors = placeHarbors(ground, circles, boxes, lights);
const col = new Colliders(circles, boxes);

/** @param {number[][]} pts */
function checksum(pts) {
  let sum = 0;
  for (const row of pts) {
    for (let i = 0; i < row.length; i++) sum += Math.round(row[i] * 1000) * (i + 1.37);
  }
  return Math.round(sum);
}

function gyokoBaseline() {
  const QUAY = { x0: 2450, x1: 2485, z0: -1178, z1: -1044, top: 1.8, bollard: 11, segment: 6 };
  const BW = [[2466, -1202], [2510, -1206], [2552, -1192], [2580, -1162]];
  const wall = [];
  for (let z = QUAY.z0; z < QUAY.z1 - 1; z += QUAY.segment) {
    const half = Math.min(QUAY.segment, QUAY.z1 - z) / 2;
    let x = QUAY.x0;
    while (x < QUAY.x1 - 12 && ground.hf.at(x, z + half) > QUAY.top + 0.1) x += 0.5;
    wall.push([x, z + half, 0.3, half + 0.4, -6, QUAY.top + 0.9]);
  }
  const ends = [QUAY.z0 + 0.5, QUAY.z1 - 0.5].map((z) => [(QUAY.x0 + QUAY.x1) / 2, z, (QUAY.x1 - QUAY.x0) / 2, 0.5, -6, QUAY.top]);
  const bollards = [];
  for (let z = QUAY.z0 + 6; z < QUAY.z1; z += QUAY.bollard) bollards.push([QUAY.x1 - 0.8, QUAY.top, z]);
  const [tx, tz] = BW[BW.length - 1];
  const lts = [[tx, 4, tz], [QUAY.x1 - 14, 7, -1130]];
  return { wall, ends, bollards, BW, lts };
}

test('PORTS defines GYOKO plus TALA, SHIOMI and NISHIURA with Japanese names', () => {
  assert.equal(PORTS.length, 4);
  const ids = PORTS.map((p) => p.id);
  assert.deepEqual(ids, ['gyoko', 'tala', 'shiomi', 'nishiura']);
  for (const p of PORTS) {
    assert.ok(p.jp && p.jp.length >= 2, `${p.id} missing jp name`);
    assert.equal(AREA_JP[p.name], p.jp, `${p.id} missing AREA_JP`);
    assert.ok(Array.isArray(p.quay) && p.quay.length === 4, `${p.id} quay quad`);
  }
  const portZones = ZONES.filter((z) => z.kind === 'harbor');
  assert.ok(portZones.length >= 4);
});

test('GYOKO output matches exact pre-refactor counts and position checksum', () => {
  const base = gyokoBaseline();
  assert.equal(harbors.wall.length, base.wall.length);
  assert.equal(harbors.bollards.length, base.bollards.length);
  assert.equal(harbors.breakwater.length, base.BW.length);

  const wallPts = harbors.wall.map((w) => [w.x, w.z, w.hx, w.hz, w.y0, w.y1]);
  assert.equal(checksum(wallPts), checksum(base.wall), 'GYOKO seawall checksum changed');
  assert.equal(checksum(harbors.bollards), checksum(base.bollards), 'GYOKO bollards checksum changed');
  assert.equal(checksum(harbors.breakwater), checksum(base.BW), 'GYOKO breakwater checksum changed');

  const endBoxes = boxes
    .filter((b) => Math.abs(b.x - 2467.5) < 0.01 && (Math.abs(b.z - -1177.5) < 0.01 || Math.abs(b.z - -1044.5) < 0.01))
    .map((b) => [b.x, b.z, b.hx, b.hz, b.y0, b.y1]);
  assert.equal(endBoxes.length, 2);
  assert.equal(checksum(endBoxes), checksum(base.ends), 'GYOKO end box checksum changed');

  const gyokoLights = lights
    .filter((l) => (Math.abs(l.x - 2580) < 0.01 && Math.abs(l.z - -1162) < 0.01) || (Math.abs(l.x - 2471) < 0.01 && Math.abs(l.z - -1130) < 0.01))
    .map((l) => [l.x, l.y, l.z]);
  assert.equal(gyokoLights.length, 2);
  assert.equal(checksum(gyokoLights), checksum(base.lts), 'GYOKO light checksum changed');
});

test('each quay is 6 to 14 m deep, open to the sea, and drivable end-to-end without a step > 0.3 m', () => {
  for (const p of harbors.ports) {
    if (p.legacy) {
      const minX = Math.max(...harbors.wall.map((w) => w.x));
      const depth = 2485 - minX;
      assert.ok(depth >= 6 && depth <= 14, `gyoko drivable depth ${depth.toFixed(1)} m`);
      continue;
    }
    assert.ok(p.depth >= 6 && p.depth <= 14, `${p.id} depth ${p.depth.toFixed(2)} m`);

    let prev = null;
    for (let u = 4; u <= p.len - 4; u += 4) {
      const x = p.x0 + p.ux * u + p.vx * (p.depth - 2.0);
      const z = p.z0 + p.uz * u + p.vz * (p.depth - 2.0);
      const g = ground.at(x, z);
      assert.equal(g.surface, 'concrete', `${p.id} not concrete at u=${u}`);
      if (prev !== null) assert.ok(Math.abs(g.h - prev) <= 0.3, `${p.id} step ${Math.abs(g.h - prev).toFixed(2)} m`);
      prev = g.h;
    }
    for (const v of [-1, 0.5, 2, p.depth - 0.5]) {
      const x = p.x0 + p.ux * (p.len * 0.5) + p.vx * v;
      const z = p.z0 + p.uz * (p.len * 0.5) + p.vz * v;
      const g = ground.at(x, z);
      assert.ok(Math.abs(g.h - p.top) <= 0.3, `${p.id} road-to-quay transition step at v=${v}: ${g.h.toFixed(2)}`);
    }

    const curbX = p.x0 + p.ux * (p.len * 0.5) + p.vx * (p.depth - 0.35);
    const curbZ = p.z0 + p.uz * (p.len * 0.5) + p.vz * (p.depth - 0.35);
    assert.equal(col.probe(curbX, curbZ, 0.4, p.top + 0.15), null, `${p.id} visual curb must not hold a car`);
  }
});

test('new ports have two ways out, grades <= 9 %, T junctions >= 45 deg, and TALA leaves its quarter free', () => {
  for (const p of PORTS.filter((x) => !x.legacy)) {
    const road = ground.roads.byId.get(p.road);
    const exit = ground.roads.byId.get(p.exit);
    assert.ok(road && exit, `${p.id} missing road or exit`);
    assert.equal(road.hw, 6, `${p.road} hw`);
    assert.equal(exit.surface, 'gravel', `${p.exit} must be gravel`);
    assert.ok(net.byRoad.get(p.road)?.length > 0, `${p.road} reachable in TrafficNet`);

    for (const r of [road, exit]) {
      for (let s = 0; s < r.path.length - 12; s += 8) {
        const gr = Math.abs(r.grade(s, s + 12));
        assert.ok(gr <= 0.095, `${r.id} grade ${(gr * 100).toFixed(1)} % at s=${s}`);
      }
    }

    const checkJunction = (/** @type {any} */ r, /** @type {number} */ sAt) => {
      const q = r.path.sample(sAt);
      for (const other of ground.roads.roads) {
        if (other === r || other === road || other === exit) continue;
        const h = other.path.nearest(q.x, q.z);
        if (Math.hypot(h.x - q.x, h.z - q.z) > 10) continue;
        const oq = other.path.sample(h.s);
        const cos = Math.abs(q.tx * oq.tx + q.tz * oq.tz);
        const deg = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
        assert.ok(deg >= 45, `${r.id} meets ${other.id} at ${deg.toFixed(1)} deg (< 45)`);
        return true;
      }
      return false;
    };
    assert.ok(checkJunction(road, 0), `${p.road} start must meet a main road at >= 45 deg`);
    assert.ok(checkJunction(exit, exit.path.length), `${p.exit} end must meet a main road at >= 45 deg`);
  }

  for (const r of ROADS.filter((x) => x.id === 'port-tala' || x.id === 'sc-tala')) {
    const road = ground.roads.byId.get(r.id);
    for (let s = 0; s <= road.path.length; s += 10) {
      const q = road.path.sample(Math.min(s, road.path.length));
      const blocked = q.x > -2200 && q.x < -1760 && q.z > 2320 && q.z < 2860;
      assert.equal(blocked, false, `${r.id} enters reserved TALA quarter at (${q.x.toFixed(0)}, ${q.z.toFixed(0)})`);
    }
  }
});

test('boats sit in water >= 1 m deep, clear of quays and each other, with port-specific styles', () => {
  const tala = harbors.ports.find((p) => p.id === 'tala');
  const shiomi = harbors.ports.find((p) => p.id === 'shiomi');
  const nishiura = harbors.ports.find((p) => p.id === 'nishiura');

  assert.equal(tala.boats.filter((b) => b.kind === 'bangka').length, 26);
  assert.ok(harbors.streetLife.some((s) => s.kind === 'market'));
  assert.ok(harbors.streetLife.some((s) => s.kind === 'boatyard'));

  assert.equal(shiomi.boats.length, 4);
  assert.ok(shiomi.slip !== null);
  assert.ok(shiomi.seaweedRacks.length >= 2);

  assert.ok(nishiura.boats.filter((b) => b.kind === 'trawler').length >= 3);
  assert.equal(nishiura.boats.filter((b) => b.kind === 'wreck').length, 1);
  assert.ok(nishiura.netLoft !== null);

  for (let i = 0; i < harbors.boats.length; i++) {
    const b = harbors.boats[i];
    const h = ground.hf.at(b.x, b.z);
    assert.ok(h <= -1.0, `${b.kind} at (${b.x.toFixed(0)}, ${b.z.toFixed(0)}) depth ${h.toFixed(2)} m > -1.0`);
    for (const q of ground.quays) {
      assert.equal(inQuay(q, b.x, b.z, b.radius * 0.5), false, `${b.kind} overlaps quay ${q.id}`);
    }
    for (let j = i + 1; j < harbors.boats.length; j++) {
      const o = harbors.boats[j];
      const d = Math.hypot(b.x - o.x, b.z - o.z);
      assert.ok(d >= b.radius + o.radius, `boats ${i} and ${j} too close: ${d.toFixed(1)} m`);
    }
  }
});

test('port lights: red and green breakwaters, 2 in 5 quay lamps on 6 m poles, lit ice houses', () => {
  for (const p of harbors.ports.filter((x) => !x.legacy)) {
    const colors = p.breakwaters.map((w) => w.light.color).sort();
    assert.deepEqual(colors, ['green', 'red'], `${p.id} breakwater lights`);
    const litCount = p.lamps.filter((l) => l.lit).length;
    assert.equal(litCount * 5, p.lamps.length * 2, `${p.id} expected 2 in 5 lamps lit, got ${litCount}/${p.lamps.length}`);
    for (const l of p.lamps) assert.equal(l.h, 6, `${p.id} lamp pole must be 6 m`);
    assert.ok(p.iceHouse !== null, `${p.id} missing ice house`);
  }
});

test('each quay has 12 to 25 clutter items strictly on the quay and off the road, with stalls at TALA', () => {
  for (const p of harbors.ports) {
    assert.ok(p.clutterCount >= 12 && p.clutterCount <= 25, `${p.id} clutter count ${p.clutterCount}`);
  }
  const talaItems = harbors.clutter.filter((c) => {
    const q = ground.quays.find((x) => x.id === 'tala');
    return inQuay(q, c.x, c.z, 0);
  });
  assert.ok(talaItems.some((c) => c.kind === 'stall'), 'TALA must have stalls');

  for (const c of harbors.clutter) {
    assert.ok(CLUTTER[c.kind], `unknown clutter kind ${c.kind}`);
    const onQuay = ground.quays.some((q) => inQuay(q, c.x, c.z, 0));
    assert.ok(onQuay, `clutter ${c.kind} at (${c.x.toFixed(1)}, ${c.z.toFixed(1)}) not on any quay`);
    assert.equal(ground.roads.carriageway(c.x, c.z, 0.5, c.y), false, `clutter ${c.kind} sits on a road`);
  }
});

test('ports are map POIs, fish job endpoints, weapon case places, and hold 4 to 8 parked cars each', () => {
  const map = mapDataOf({ ground, scatter: { harbors } });
  const portPois = map.pois.filter((p) => p.kind === 'port');
  assert.equal(portPois.length, 4);
  for (const poi of portPois) assert.ok(poi.jp && poi.jp.length >= 2, `${poi.name} missing jp on map`);

  const places = jobPlaces({ ground }, (x, z, y) => !col.probe(x, z, 2.2, y + 0.6));
  const portPlaces = places.filter((p) => p.kind === 'port');
  assert.equal(portPlaces.length, 4, 'all 4 ports must be job places');
  assert.ok(CARGO.fish.at.includes('port') && CARGO.fish.to.includes('port'));

  const board = new JobBoard(portPlaces, (a, b) => Math.hypot(a.x - b.x, a.z - b.z) * 1.2, () => 0.25);
  let fishOffer = null;
  for (let i = 0; i < 12; i++) {
    board.step({ dt: 0.1, x: portPlaces[0].x + 300, z: portPlaces[0].z, speed: 0, dv: 0, hull: 1, chased: false });
    fishOffer = board.offers.find((o) => o.cargo === 'fish');
    if (fishOffer) break;
  }
  assert.ok(fishOffer, 'should offer a fish job between ports');
  assert.equal(fishOffer.from.kind, 'port');
  assert.equal(fishOffer.to.kind, 'port');

  const boxesView = new Boxes(portPlaces, 7);
  boxesView.reset({ x: portPlaces[0].x, z: portPlaces[0].z }, true);
  assert.ok(boxesView.list.length > 0 && boxesView.list.every((c) => portPlaces.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 2)));

  const parked = portSlots(harbors, ground);
  for (const q of ground.quays) {
    const on = parked.filter((s) => inQuay(q, s.x, s.z, 0.5));
    assert.ok(on.length >= 4 && on.length <= 8, `${q.id} parked cars count ${on.length}`);
  }
  const boatInfo = buildBoats(harbors.boats);
  console.log(`ports boats: ${harbors.boats.length} boats, ${boatInfo.draws} draw calls, ${boatInfo.triangles} tris`);
  for (const p of harbors.ports) {
    const qLen = p.legacy ? 134 : p.len;
    const qDep = p.legacy ? 2485 - Math.max(...harbors.wall.map((w) => w.x)) : p.depth;
    const line = [`${p.id}: quay=${qLen.toFixed(1)}x${qDep.toFixed(1)}m clutter=${p.clutterCount} boats=${p.boats.length}`];
    for (const id of [p.road, p.exit].filter(Boolean)) {
      const r = ground.roads.byId.get(id);
      let mg = 0;
      for (let s = 0; s < r.path.length - 12; s += 8) mg = Math.max(mg, Math.abs(r.grade(s, s + 12)));
      line.push(`${id}=${r.path.length.toFixed(0)}m(${(mg * 100).toFixed(1)}%)`);
    }
    console.log(line.join(' '));
  }
});
