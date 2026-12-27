import assert from 'node:assert/strict';
import test from 'node:test';
import { BORE, RoadNetwork } from '../src/world/roads.js';
import { Ground, PORTAL, buildHoles, buildPortals, checkBoreCover, nearPortal } from '../src/world/ground.js';
import { Colliders } from '../src/world/collision.js';
import { footOverBores, placeBoreColliders, placeLamps } from '../src/world/scatter.js';
import { coverAt } from '../src/world/rain-cover.js';
import { clearLine } from '../src/police/sight.js';
import { planRoadblock } from '../src/police/roadblock.js';
import { TrafficNet } from '../src/traffic/net.js';
import { kerbSlots } from '../src/traffic/parked.js';
import { laybySpots } from '../src/police/undercover.js';
import { jobPlaces } from '../src/race/job.js';
import { StreetRaces } from '../src/race/street-race.js';
import { WorldChases } from '../src/race/world-chase.js';
import { createVehicleState, placeVehicle, stepVehicle } from '../src/vehicles/physics.js';
import { CARS } from '../src/vehicles/specs.js';
import { packMap, unpackMap } from '../src/world/world-cache.js';

const HW = 6.4;
const SPEED_200 = 200 / 3.6;
const DT = 1 / 60;

/** Builds a synthetic ground containing a straight tunnel road under a 40 m ridge. */
function makeStraightBore() {
  const def = {
    id: 'tbore',
    name: 'TEST BORE',
    surface: 'asphalt',
    hw: HW,
    priority: 2,
    smooth: 20,
    cls: /** @type {const} */ ('mountain'),
    lanes: 4,
    limit: 80,
    lines: /** @type {const} */ ('lanes'),
    points: [[-400, 0], [-200, 0], [0, 0], [200, 0], [400, 0]],
    bores: [{ from: 200, to: 600 }],
    lamps: [{ all: true, every: 30 }],
  };
  const roads = new RoadNetwork([def]);
  const road = roads.roads[0];
  const baseH = road.heightAt(400);
  const ridge = (x, z) => {
    const inside = Math.max(0, 1 - Math.abs(x) / 230);
    const bump = inside > 0 ? 40 * (inside > 0.13 ? 1 : inside / 0.13) : 0;
    return baseH + bump * Math.max(0, 1 - Math.abs(z) / 140);
  };
  const ground = new Ground({ roads, stations: [], lots: [], aprons: [], baseHeight: ridge, cityStyle: () => null });
  return { roads, road, ground, ridge, baseH };
}

/** Builds a synthetic curved tunnel road bending 25 m sideways under a ridge. */
function makeCurvedBore() {
  const def = {
    id: 'cbore',
    name: 'CURVED BORE',
    surface: 'asphalt',
    hw: HW,
    priority: 2,
    smooth: 20,
    cls: /** @type {const} */ ('mountain'),
    lanes: 4,
    limit: 80,
    lines: /** @type {const} */ ('lanes'),
    points: [[-400, 0], [-200, 0], [-50, 18], [0, 25], [50, 18], [200, 0], [400, 0]],
    bores: [{ from: 200, to: 600 }],
  };
  const roads = new RoadNetwork([def]);
  const road = roads.roads[0];
  const baseH = road.heightAt(400);
  const ridge = (x, z) => {
    const inside = Math.max(0, 1 - Math.abs(x) / 240);
    const bump = inside > 0 ? 40 * (inside > 0.13 ? 1 : inside / 0.13) : 0;
    return baseH + bump * Math.max(0, 1 - Math.abs(z - 12) / 140);
  };
  const ground = new Ground({ roads, stations: [], lots: [], aprons: [], baseHeight: ridge, cityStyle: () => null });
  return { roads, road, ground, ridge, baseH };
}

test('Bore constants, boreAt, query visibility and untouched mountain ground', () => {
  assert.deepEqual(BORE, { roof: 5.8, wall: 0.9, cover: 9, rock: 3 });
  const { roads, road, ground, ridge } = makeStraightBore();

  assert.equal(road.boreAt(199), false);
  assert.equal(road.boreAt(200), true);
  assert.equal(road.boreAt(400), true);
  assert.equal(road.boreAt(600), true);
  assert.equal(road.boreAt(601), false);

  const mid = road.path.sample(400);
  const mh = road.heightAt(400);
  const hit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 };

  assert.equal(roads.query(mid.x, mid.z, hit), false);
  assert.equal(roads.query(mid.x, mid.z, hit, 0, -Infinity, -Infinity), false);
  assert.equal(roads.query(mid.x, mid.z, hit, 0, -Infinity, mh + BORE.cover), false);
  assert.equal(roads.query(mid.x, mid.z, hit, 0, -Infinity, mh + BORE.roof), true);
  assert.equal(hit.bore, true);
  assert.equal(hit.road, road);

  const left = mid.x + mid.tz * (HW + BORE.wall - 0.1);
  const leftZ = mid.z - mid.tx * (HW + BORE.wall - 0.1);
  assert.equal(roads.query(left, leftZ, hit, 0, -Infinity, mh + 1), true);
  assert.equal(hit.h, mh);

  const past = mid.x + mid.tz * (HW + BORE.wall + BORE.rock + 0.1);
  const pastZ = mid.z - mid.tx * (HW + BORE.wall + BORE.rock + 0.1);
  assert.equal(roads.query(past, pastZ, hit, 0, -Infinity, mh + 1), false);

  const inf = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0, low: Infinity };
  assert.equal(roads.influence(mid.x, mid.z, 40, inf, ridge(mid.x, mid.z)), false);
  assert.ok(Math.abs(ground.hf.at(mid.x, mid.z) - ridge(mid.x, mid.z)) < 0.05);

  const outside = road.path.sample(100);
  assert.equal(roads.influence(outside.x, outside.z, 40, inf, ridge(outside.x, outside.z)), true);
  assert.ok(Math.abs(ground.at(mid.x, mid.z).h - ridge(mid.x, mid.z)) < 0.05);
  assert.equal(ground.at(mid.x, mid.z, mh + 0.5).road, road);

  const cover = coverAt(ground, []);
  assert.ok(Math.abs(cover(mid.x, mid.z) - (mh + BORE.roof)) < 1e-6);

  const check = checkBoreCover(roads, ridge);
  assert.equal(check.ok, true);
  assert.ok(check.minCover >= BORE.cover);
});

test('Portals point outward and holes cover the portal rectangle', () => {
  const { roads, ground } = makeStraightBore();
  const portals = buildPortals(roads);
  assert.equal(portals.length, 2);
  assert.equal(ground.portals.length, 2);

  assert.ok(Math.sin(portals[0].yaw) < -0.99);
  assert.ok(Math.sin(portals[1].yaw) > 0.99);
  assert.equal(nearPortal(portals, portals[0].x + 21, portals[0].z), true);
  assert.equal(nearPortal(portals, portals[0].x + 23, portals[0].z), false);

  const holes = buildHoles(portals, ground.hf);
  assert.ok(holes.size > 0);
  const p0 = portals[0];
  const cellOf = (x, z) => {
    const i = Math.floor((x + ground.hf.half) / ground.hf.cell);
    const j = Math.floor((z + ground.hf.half) / ground.hf.cell);
    return j * ground.hf.n + i;
  };
  assert.equal(holes.has(cellOf(p0.x - PORTAL.out + 0.5, p0.z)), true);
  assert.equal(holes.has(cellOf(p0.x + PORTAL.in - 0.5, p0.z)), true);
  assert.equal(holes.has(cellOf(p0.x, p0.z + HW + PORTAL.side - 0.5)), true);
  assert.equal(holes.has(cellOf(p0.x, p0.z - HW - PORTAL.side + 0.5)), true);
  assert.equal(holes.has(cellOf(p0.x - PORTAL.out - 10, p0.z)), false);
});

test('Bore walls hold a car at 200 km/h and headwalls clear the opening', () => {
  const { ground, road } = makeStraightBore();
  /** @type {import('../src/world/scatter.js').Box[]} */
  const boxes = [];
  placeBoreColliders(ground, boxes);
  const colliders = new Colliders([], boxes);
  const spec = CARS[0];
  const mid = road.path.sample(400);
  const mh = road.heightAt(400);

  for (const side of [1, -1]) {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, mid.x, mid.z, Math.atan2(mid.tz * side, -mid.tx * side), ground.fn, mh + 0.5);
    s.vx = mid.tz * side * SPEED_200;
    s.vz = -mid.tx * side * SPEED_200;
    let maxD = 0;
    for (let k = 0; k < 60; k++) {
      s.x += s.vx * DT;
      s.z += s.vz * DT;
      colliders.resolve(s, spec);
      const q = road.path.nearest(s.x, s.z);
      maxD = Math.max(maxD, Math.abs(q.d));
    }
    assert.ok(maxD <= HW + BORE.wall, `side ${side} exceeded wall: ${maxD}`);
  }

  for (const pt of ground.portals) {
    assert.equal(colliders.probe(pt.x, pt.z, spec.width / 2, pt.h + 0.5), null);
    const sideX = Math.cos(pt.yaw) * (HW + BORE.wall + 2);
    const sideZ = -Math.sin(pt.yaw) * (HW + BORE.wall + 2);
    assert.ok(colliders.probe(pt.x + sideX, pt.z + sideZ, spec.width / 2, pt.h + 0.5) !== null);
  }
});

test('Sight rules inside, across a curved wall, through a portal and over the mountain', () => {
  const straight = makeStraightBore();
  const sBoxes = [];
  placeBoreColliders(straight.ground, sBoxes);
  const sColl = new Colliders([], sBoxes);
  const sSolid = (x, z, y) => sColl.solidAt(x, z, y) || (straight.ground.hf.at(x, z) > y + 0.5 && !straight.roads.boreAt(x, z, y) && !straight.ground.inHole(x, z));

  const pIn1 = straight.road.path.sample(240);
  const pIn2 = straight.road.path.sample(560);
  const pOut = straight.road.path.sample(150);
  const pSide = { x: pOut.x, z: pOut.z + 25 };
  const h1 = straight.road.heightAt(240);
  const h2 = straight.road.heightAt(560);
  const ho = straight.road.heightAt(150);

  assert.equal(clearLine({ x: pIn1.x, y: h1, z: pIn1.z }, { x: pIn2.x, y: h2, z: pIn2.z }, sSolid, straight.roads), true);
  assert.equal(clearLine({ x: pIn1.x, y: h1, z: pIn1.z }, { x: pOut.x, y: ho, z: pOut.z }, sSolid, straight.roads), true);
  assert.equal(clearLine({ x: pIn1.x, y: h1, z: pIn1.z }, { x: pSide.x, y: ho, z: pSide.z }, sSolid, straight.roads), false);
  assert.equal(clearLine({ x: pIn1.x, y: h1, z: pIn1.z }, { x: pIn1.x, y: straight.ground.hf.at(pIn1.x, pIn1.z) + 2, z: pIn1.z }, sSolid, straight.roads), false);

  const curved = makeCurvedBore();
  const cBoxes = [];
  placeBoreColliders(curved.ground, cBoxes);
  const cColl = new Colliders([], cBoxes);
  const cSolid = (x, z, y) => cColl.solidAt(x, z, y) || (curved.ground.hf.at(x, z) > y + 0.5 && !curved.roads.boreAt(x, z, y) && !curved.ground.inHole(x, z));
  const cA = curved.road.path.sample(230);
  const cB = curved.road.path.sample(570);
  assert.equal(clearLine({ x: cA.x, y: curved.road.heightAt(230), z: cA.z }, { x: cB.x, y: curved.road.heightAt(570), z: cB.z }, cSolid, curved.roads), false);
});

test('stepVehicle drives cleanly through a bore and exits at the right height', () => {
  const { ground, road } = makeStraightBore();
  const boxes = [];
  placeBoreColliders(ground, boxes);
  const colliders = new Colliders([], boxes);
  const spec = CARS[0];
  const s = createVehicleState(spec);
  const start = road.path.sample(150);
  const sh = road.heightAt(150);
  placeVehicle(s, spec, start.x, start.z, Math.atan2(start.tx, start.tz), ground.fn, sh + 0.5);
  s.vx = start.tx * 35;
  s.vz = start.tz * 35;

  for (let k = 0; k < 1200; k++) {
    stepVehicle(s, spec, { throttle: 0.7, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false }, ground.fn, DT);
    colliders.resolve(s, spec);
    const q = road.path.nearest(s.x, s.z);
    if (q.s >= 650) {
      assert.ok(Math.abs(s.y - road.heightAt(q.s)) < 0.35);
      return;
    }
  }
  assert.fail('car did not exit the bore');
});

test('Traffic, lamps, parked cars, stakeouts, jobs, races, roadblocks and cache respect bores', () => {
  const { ground, road, roads } = makeStraightBore();
  const net = new TrafficNet(roads);
  const mid = road.path.sample(400);
  const mh = road.heightAt(400);

  assert.equal(net.lanesAt(mid.x, mid.z).length, 0);
  assert.ok(net.lanesAt(mid.x, mid.z, mh + 0.5).length > 0);
  assert.equal(net.locate(mid.x, mid.z, Math.atan2(mid.tx, mid.tz)), null);
  assert.ok(net.locate(mid.x, mid.z, Math.atan2(mid.tx, mid.tz), mh + 0.5) !== null);

  const fwd = net.lane(road.id, 1, 0);
  const rev = net.lane(road.id, -1, 0);
  assert.ok(fwd && rev);
  const rt = net.route(fwd, 400, [{ lane: rev, s: 450 }], { maxCost: 500, uturn: 10 });
  assert.equal(rt, null);

  const rb = planRoadblock({ lane: fwd, s: 100, sample: (l, s, o) => net.sample(l, s, o) }, 4, () => 0.5);
  assert.ok(rb);
  assert.equal(Math.round(rb.s), 160);

  const lamps = placeLamps(ground, [], [], [], []);
  assert.equal(lamps.some((l) => {
    const h = road.path.nearest(l.x, l.z);
    return road.boreAt(h.s);
  }), false);
  assert.ok(lamps.length > 0);

  const fakePad = { id: 'bp', name: 'BORE PAD', cx: mid.x, cz: mid.z, ux: mid.tx, uz: mid.tz, vx: mid.tz, vz: -mid.tx, hw: 8, hd: 8, h: mh, rise: 0, surface: 'concrete', road, s: 400, layby: true, lot: { kind: 'hideout', model: 'hideout', name: 'BORE PAD' } };
  const fakeGround = Object.create(ground);
  fakeGround.aprons = [fakePad];
  fakeGround.lots = [fakePad];
  fakeGround.pads = [];
  assert.equal(laybySpots(fakeGround).length, 0);
  assert.equal(jobPlaces({ ground: fakeGround }, () => true).length, 0);
  assert.equal(kerbSlots(ground, () => false, []).length, 0);

  const races = new StreetRaces(net);
  for (const list of races.pieces.values()) for (const p of list) assert.equal(road.boreAt(p.s0 + 10), false);
  const chases = new WorldChases(net);
  for (const list of chases.pieces.values()) for (const p of list) assert.equal(road.boreAt(p.s0 + 10), false);

  const packed = structuredClone(packMap(ground, { trees: [], fields: null, harbors: null, okuyama: null, resort: null, fences: { steps: [], yards: [] } }));
  const unpacked = unpackMap(packed);
  assert.equal(unpacked.ground.portals.length, 2);
  assert.equal(unpacked.ground.holes.size, ground.holes.size);
  assert.equal(unpacked.ground.portals[0].road, unpacked.ground.roads.roads[0]);
});

test('a tree on the mountain is not in the way of who drives under it', () => {
  const { ground, road } = makeStraightBore();
  const mid = road.path.sample(400);
  const over = ground.hf.at(mid.x, mid.z);
  const tree = /** @type {import('../src/world/scatter.js').Circle} */ ({ x: mid.x, z: mid.z, r: 0.5 });
  const beside = { x: mid.x + mid.tz * 40, z: mid.z - mid.tx * 40, r: 0.5 };
  footOverBores(ground, [tree, beside]);
  const hit = (/** @type {number} */ y) => new Colliders([tree], []).probe(mid.x + 0.4, mid.z, 1, y);
  assert.ok(tree.y0 > road.heightAt(400) + 6, 'its foot is on the mountain');
  assert.equal(beside.y0, undefined, 'one that stands over no bore is as before');
  assert.ok(!hit(road.heightAt(400)) && hit(over));
});

test('a car pressed into a tunnel wall or knocked into the air stays in the tunnel', () => {
  const { ground, road } = makeStraightBore();
  const p = road.path.sample(400);
  const h = road.heightAt(400);
  for (const [d, up] of [[road.hw + BORE.wall + 1.5, 0.95], [-road.hw - BORE.wall - 1.5, 0], [0, 6.5]]) {
    const at = ground.at(p.x + p.tz * d, p.z - p.tx * d, h + up);
    assert.ok(Math.abs(at.h - h) < 0.5, `${d.toFixed(1)} m aside and ${up} m up the ground is ${(at.h - h).toFixed(1)} m over the road`);
  }
  assert.ok(ground.at(p.x, p.z, ground.hf.at(p.x, p.z) + 0.5).h > h + 15, 'on the mountain one stands on the mountain');
});
