import assert from 'node:assert/strict';
import test from 'node:test';
import { BORE, RoadNetwork } from '../src/world/roads.js';
import { Ground } from '../src/world/ground.js';
import {
  BORE_ARCH,
  BORE_DARK,
  BORE_LIGHTS,
  boreArchProfile,
  boreEyeAdapt,
  boreFixtureStations,
  boreInteriorTriangles,
  boreLampOffset,
  boreLampStations,
  boreLampTicks,
  boreLightFactor,
  borePoolCandidates,
  borePortalFactor,
  boreSamples,
  boreVisible,
  selectBorePoolLights,
  splitRoadByBores,
} from '../src/world/bores.js';
import { POOL_CELL, POOL_PER_CELL, poolGrid } from '../src/render/pool-grid.js';
import { BORE_AUDIO, EnvMap } from '../src/audio/env.js';
import { boreRoom } from '../src/audio/turbo-samples.js';
import { buildRoadCells, playerMapY } from '../src/ui/map-view.js';

const HW = 6.4;

function makeBoreWorld(points = [[-200, 0], [0, 0], [200, 0]], from = 50, to = 350) {
  const def = {
    id: 'tb',
    name: 'KASUMI TUNNEL',
    surface: 'asphalt',
    hw: HW,
    priority: 2,
    smooth: 20,
    cls: /** @type {const} */ ('mountain'),
    lanes: 4,
    limit: 80,
    lines: /** @type {const} */ ('lanes'),
    points,
    bores: [{ from, to }],
  };
  const roads = new RoadNetwork([def]);
  const road = roads.roads[0];
  road.h.fill(10);
  road.bank.fill(0);
  const hill = (x, z) => {
    const along = Math.max(0, 1 - Math.abs(x) / 178);
    const across = Math.max(0, 1 - Math.abs(z) / 165);
    const hump = along <= 0 ? 0 : 38 * Math.min(1, (along / 0.14) ** 0.75);
    return 10 + hump * Math.pow(across, 0.85);
  };
  const ground = new Ground({ roads, stations: [], lots: [], aprons: [], baseHeight: hill, cityStyle: () => null });
  return { roads, road, ground, hill };
}

test('Arch cross section closes with no gap and stands on the curbs', () => {
  const prof = boreArchProfile(HW);
  assert.equal(prof.arch.length, BORE_ARCH.pieces + 1);
  assert.equal(prof.w, HW + BORE.wall);

  const rightCurbTop = prof.rightCurb[prof.rightCurb.length - 1];
  const leftCurbTop = prof.leftCurb[0];
  assert.deepEqual(prof.arch[0], rightCurbTop);
  assert.deepEqual(prof.arch[prof.arch.length - 1], leftCurbTop);
  assert.equal(rightCurbTop[1], BORE_ARCH.curbHeight);
  assert.equal(leftCurbTop[1], BORE_ARCH.curbHeight);

  assert.equal(prof.rightCurb[1][0] - prof.rightCurb[2][0], BORE_ARCH.curbWidth);
  assert.equal(prof.leftCurb[0][0] - prof.leftCurb[1][0], BORE_ARCH.curbWidth);
  assert.equal(prof.arch[1][0], prof.arch[0][0]);
  assert.equal(prof.arch[1][1], BORE_ARCH.wallHeight);
  assert.equal(prof.arch[prof.arch.length - 2][0], prof.arch[prof.arch.length - 1][0]);
  assert.equal(prof.arch[prof.arch.length - 2][1], BORE_ARCH.wallHeight);
  const maxY = Math.max(...prof.arch.map((p) => p[1]));
  assert.ok(Math.abs(maxY - BORE.roof) < 1e-9);

  assert.deepEqual(prof.rightCurb[0], prof.floor[1]);
  assert.deepEqual(prof.leftCurb[2], prof.floor[0]);

  for (let i = 0; i < prof.closed.length; i++) {
    const a = prof.closed[i];
    const b = prof.closed[(i + 1) % prof.closed.length];
    assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.1, `degenerate edge ${i}`);
  }
});

test('Lining, curb, and floor normals face inward on straight and curved bores', () => {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const cases = [
    makeBoreWorld([[-200, 0], [0, 0], [200, 0]], 50, 350),
    makeBoreWorld([[-200, 0], [-60, 18], [0, 25], [60, 18], [200, 0]], 50, 350),
  ];
  for (const { road } of cases) {
    const samples = boreSamples(road, 50, 350);
    const prof = boreArchProfile(HW);
    const at = (s, d, y) => {
      const q = road.path.sample(s);
      return [q.x + q.tz * d, road.heightAt(s) + y, q.z - q.tx * d];
    };
    const loop = [...prof.closed, prof.closed[0]];
    for (let i = 0; i < samples.length - 1; i++) {
      const s0 = samples[i];
      const s1 = samples[i + 1];
      const sMid = (s0 + s1) * 0.5;
      const center = at(sMid, 0, 1.5);
      for (let k = 0; k < loop.length - 1; k++) {
        const a = at(s0, loop[k][0], loop[k][1]);
        const b1 = at(s1, loop[k][0], loop[k][1]);
        const c = at(s1, loop[k + 1][0], loop[k + 1][1]);
        const d = at(s0, loop[k + 1][0], loop[k + 1][1]);
        const n = cross(sub(d, a), sub(c, a));
        const mid = [(a[0] + b1[0] + c[0] + d[0]) / 4, (a[1] + b1[1] + c[1] + d[1]) / 4, (a[2] + b1[2] + c[2] + d[2]) / 4];
        const toCenter = sub(center, mid);
        assert.ok(dot(n, toCenter) > 0, `outward normal at s=${sMid} edge=${k}`);
      }
    }
  }
});

test('Lamp, fixture, and pool grid 16-per-cell spacing rules hold', () => {
  const stations = boreLampStations(50, 350);
  assert.ok(stations.length > 0);
  assert.ok(stations[0] > 50 && stations[0] < 55);
  assert.ok(stations[stations.length - 1] < 350 && stations[stations.length - 1] > 345);
  for (let i = 1; i < stations.length; i++) {
    const gap = stations[i] - stations[i - 1];
    const inStart = stations[i - 1] - 50 < BORE_LIGHTS.portalLen && stations[i] - 50 <= BORE_LIGHTS.portalLen + 1e-6;
    const inEnd = 350 - stations[i] < BORE_LIGHTS.portalLen && 350 - stations[i - 1] <= BORE_LIGHTS.portalLen + 1e-6;
    if (inStart || inEnd) assert.ok(Math.abs(gap - BORE_LIGHTS.portalEvery) < 1e-6, `portal gap=${gap}`);
    else assert.ok(gap > 0 && gap <= BORE_LIGHTS.every + 1e-6, `middle gap=${gap}`);
  }
  const off = boreLampOffset(HW);
  assert.ok(off > 3 && off < HW + BORE.wall);

  const fx = boreFixtureStations(50, 350);
  assert.equal(fx.exits.length, 3);
  assert.equal(fx.exits[1] - fx.exits[0], 90);
  assert.equal(fx.phones.length, 2);
  assert.equal(fx.phones[1].s - fx.phones[0].s, 180);
  assert.equal(fx.phones[0].side, -fx.phones[1].side);
  assert.equal(fx.fans.length, 2);
  assert.equal(fx.fans[1] - fx.fans[0], 150);

  const { ground } = makeBoreWorld();
  const cands = borePoolCandidates(ground);
  assert.ok(cands.every((l) => l.range === BORE_LIGHTS.range));
  const crowdedExisting = Array.from({ length: 12 }, (_, i) => ({
    x: cands[0].x + (i % 3) * 0.2,
    y: cands[0].y,
    z: cands[0].z,
    c: [1, 1, 1],
    range: 10,
  }));
  const chosen = selectBorePoolLights(cands, crowdedExisting, 400);
  const grid = poolGrid([...crowdedExisting, ...chosen], 400);
  const cellKey = (x, z) => Math.floor((z + 400) / POOL_CELL) * grid.dims + Math.floor((x + 400) / POOL_CELL);
  const nearFirst = cands.filter((c) => cellKey(c.x, c.z) === cellKey(cands[0].x, cands[0].z));
  const chosenFirst = chosen.filter((c) => cellKey(c.x, c.z) === cellKey(cands[0].x, cands[0].z));
  assert.ok(chosenFirst.length <= Math.ceil(nearFirst.length / 2));
  assert.ok(chosenFirst.length + 12 <= POOL_PER_CELL);
});

test('Darkness, eye adaptation, and visibility rules by distance to a portal', () => {
  assert.equal(borePortalFactor(50, 50, 350), 1);
  assert.ok(Math.abs(borePortalFactor(70, 50, 350) - 0.54) < 1e-9);
  assert.equal(borePortalFactor(90, 50, 350), BORE_DARK.minLight);
  assert.equal(borePortalFactor(200, 50, 350), BORE_DARK.minLight);
  assert.equal(borePortalFactor(310, 50, 350), BORE_DARK.minLight);
  assert.ok(Math.abs(borePortalFactor(330, 50, 350) - 0.54) < 1e-9);
  assert.equal(borePortalFactor(350, 50, 350), 1);

  const { roads, road } = makeBoreWorld();
  const mid = road.path.sample(200);
  assert.equal(boreLightFactor(roads, mid.x, mid.z, 11).light, BORE_DARK.minLight);
  assert.equal(boreLightFactor(roads, mid.x, mid.z, 30).inBore, false);

  let exp = boreEyeAdapt(1, true, 0.6);
  assert.ok(Math.abs(exp - 1.175) < 1e-9);
  exp = boreEyeAdapt(exp, true, 0.6);
  assert.ok(Math.abs(exp - BORE_DARK.expMax) < 1e-9);
  exp = boreEyeAdapt(exp, false, 0.3);
  assert.ok(Math.abs(exp - 1.175) < 1e-9);
  exp = boreEyeAdapt(exp, false, 0.3);
  assert.equal(exp, 1);

  const meta = { road, bore: road.bores[0], p0: { x: -150, y: 10, z: 0 }, p1: { x: 150, y: 10, z: 0 } };
  assert.equal(boreVisible(meta, -500, 10, 0, null), true);
  assert.equal(boreVisible(meta, -501, 10, 0, null), false);
  assert.equal(boreVisible(meta, 0, 10, 900, { road, bore: road.bores[0] }), true);
});

test('Triangles per 100 m stay well under 6,000', () => {
  const straight = makeBoreWorld([[-200, 0], [0, 0], [200, 0]], 50, 350);
  const curved = makeBoreWorld([[-200, 0], [-60, 18], [0, 25], [60, 18], [200, 0]], 50, 350);
  for (const { road } of [straight, curved]) {
    const tris = boreInteriorTriangles(road, 50, 350);
    const per100 = tris / 3;
    assert.ok(per100 < 6000, `too many triangles per 100 m: ${per100}`);
  }
  const shortBore = makeBoreWorld([[-100, 0], [0, 0], [100, 0]], 50, 140);
  const shortPer100 = boreInteriorTriangles(shortBore.road, 50, 140) / 0.9;
  assert.ok(shortPer100 < 6000, `short bore too dense: ${shortPer100}`);
});

test('EnvMap bore kind, room tail, lamp ticks, and portal hole coverage', () => {
  const { roads, road, ground } = makeBoreWorld();
  const env = new EnvMap([], 7, roads);
  const mid = road.path.sample(200);
  const inside = env.at(mid.x, mid.z, 11);
  assert.equal(inside.bore, 1);
  assert.equal(inside.forest, 0);
  assert.equal(inside.town, 0);
  assert.equal(inside.water, 0);
  assert.equal(env.at(mid.x, mid.z).bore, 0);
  assert.equal(env.at(mid.x, mid.z, 30).bore, 0);

  const ir = boreRoom(8000, 13, BORE_AUDIO.tail);
  assert.equal(ir.length, 2);
  assert.equal(ir[0].length, Math.round(8000 * 1.8));
  let energy = 0;
  for (const x of ir[0]) energy += x * x;
  assert.ok(Math.abs(energy - 1) < 1e-3);

  assert.equal(boreLampTicks(50, 200, 50, 350, 99), 0);
  assert.ok(boreLampTicks(50, 200, 50, 350, 100) >= 10);

  for (const key of ground.holes) {
    const j = Math.floor(key / ground.hf.n);
    const i = key - j * ground.hf.n;
    const mx = (ground.hf.vx(i) + ground.hf.vx(i + 1)) * 0.5;
    const mz = (ground.hf.vz(j) + ground.hf.vz(j + 1)) * 0.5;
    const nearest = ground.portals.reduce((a, b) => (Math.hypot(mx - a.x, mz - a.z) < Math.hypot(mx - b.x, mz - b.z) ? a : b));
    const fx = Math.sin(nearest.yaw);
    const fz = Math.cos(nearest.yaw);
    const rx = Math.cos(nearest.yaw);
    const rz = -Math.sin(nearest.yaw);
    const dx = mx - nearest.x;
    const dz = mz - nearest.z;
    const along = dx * fx + dz * fz;
    const across = Math.abs(dx * rx + dz * rz);
    assert.ok(across <= nearest.hw + BORE_ARCH.headwallMargin, `hole past headwall width: ${across}`);
    assert.ok(along <= BORE_ARCH.apronFront && along >= -BORE_ARCH.apronBack, `hole past apron depth: ${along}`);
  }
});

test('Map cells separate bores into dashed buckets and keep player mark over the mountain', () => {
  const { road, ground } = makeBoreWorld();
  const split = splitRoadByBores(road);
  assert.equal(split.open.length, 2);
  assert.equal(split.bores.length, 1);

  const cells = buildRoadCells([{
    id: road.id,
    name: road.name,
    cls: 'mountain',
    points: [...split.open[0], ...split.bores[0], ...split.open[1]],
    open: split.open,
    bores: split.bores,
  }]);
  assert.ok(cells.cells.length > 0);
  assert.ok(cells.boreCells.length > 0);
  assert.equal(cells.liftedCells.length, 0);

  const mid = road.path.sample(200);
  const topY = ground.hf.at(mid.x, mid.z);
  assert.ok(topY > 30);
  assert.equal(playerMapY(ground, { x: mid.x, y: 11, z: mid.z }), topY);
  assert.equal(playerMapY(ground, { x: mid.x, y: topY + 2, z: mid.z }), topY + 2);
});
