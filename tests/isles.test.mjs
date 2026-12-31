import '../tools/kuroshio-hook.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { madeLand } = await import('../src/world/kuroshio/coast.js');
const {
  ISLE_DEFS,
  ISLE_LIMITS,
  isleToWorld,
  onIsleZone,
  placeIsles,
} = await import('../src/world/kuroshio/isles.js');
const {
  addBox,
  addCyl,
  addFlatQuad,
  addTetrapod,
  buildIsles,
  hasIsleBuilder,
} = await import('../src/world/build-isles.js');
await import('../src/world/build-isles-west.js');
const { GeoAcc } = await import('../src/world/build-temple.js');

const EAST_IDS = ['wind-farm', 'fish-market', 'sea-shrine', 'ferry-port', 'seaside-park'];
const WEST_IDS = ['marina-bay', 'umihotaru', 'shirahama-outlets', 'container-isle', 'isla-tala', 'gas-terminal'];

const ground = new Ground();
const into = { circles: [], boxes: [], solidBoxes: [], lights: [] };
const data = placeIsles(ground, into);
const built = buildIsles(data, null, null);

/** Computes signed volume of a closed triangle soup in a `GeoAcc`. */
function signedVolume(acc) {
  let vol = 0;
  for (let i = 0; i < acc.pos.length; i += 9) {
    const ax = acc.pos[i], ay = acc.pos[i + 1], az = acc.pos[i + 2];
    const bx = acc.pos[i + 3], by = acc.pos[i + 4], bz = acc.pos[i + 5];
    const cx = acc.pos[i + 6], cy = acc.pos[i + 7], cz = acc.pos[i + 8];
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

/** Verifies every value in every attribute of a mesh is finite. */
function assertMeshFinite(mesh, label) {
  const geo = mesh.geometry;
  for (const name of Object.keys(geo.attributes)) {
    const arr = geo.attributes[name].array;
    for (let i = 0; i < arr.length; i++) {
      assert.ok(Number.isFinite(arr[i]), `${label}.${name}[${i}] is not finite`);
    }
  }
}

test('ISLE_DEFS exposes all 11 islands and west metadata without touching Kurogane', () => {
  assert.equal(ISLE_DEFS.length, 11);
  assert.deepEqual(data.entries.map((e) => e.id).sort(), [...EAST_IDS, ...WEST_IDS].sort());
  assert.deepEqual(data.west.map((w) => w.id).sort(), [...WEST_IDS].sort());
  for (const id of EAST_IDS) assert.equal(hasIsleBuilder(id), true);
  for (const id of WEST_IDS) assert.equal(hasIsleBuilder(id), true);
});

test('pure kuroshio/isles.js avoids forbidden imports and three/DOM', () => {
  const src = fs.readFileSync('src/world/kuroshio/isles.js', 'utf8');
  assert.doesNotMatch(src, /from ['"](?:three|.*(?:ground|roads|clutter|junctions)\.js)['"]/);
  assert.doesNotMatch(src, /\bdocument\b|\bwindow\b/);
});

test('geometry helpers wind outward', () => {
  const box = new GeoAcc();
  addBox(box, 0, 0, 0, 4, 6, 8, 0xffffff);
  assert.ok(signedVolume(box) > 190, `expected box volume ~192, got ${signedVolume(box)}`);

  const cyl = new GeoAcc();
  addCyl(cyl, 0, 0, 0, 2, 1.5, 5, 10, 0xffffff);
  assert.ok(signedVolume(cyl) > 40, `expected cylinder volume > 40, got ${signedVolume(cyl)}`);

  const quad = new GeoAcc();
  addFlatQuad(quad, 0, 0, 6, 4, 0, 0xffffff);
  assert.ok(quad.nrm[1] > 0.99 && quad.nrm[4] > 0.99, `expected upward quad normal, got ${quad.nrm[1]}`);

  const tet = new GeoAcc();
  addTetrapod(tet, 0, 0, 0, 2, 0.4);
  assert.ok(signedVolume(tet) > 0, `expected positive tetrapod volume, got ${signedVolume(tet)}`);
});

test('placeIsles is deterministic', () => {
  const b2 = { circles: [], boxes: [], solidBoxes: [], lights: [] };
  const second = placeIsles(ground, b2);
  assert.equal(second.entries.length, data.entries.length);
  for (let i = 0; i < data.entries.length; i++) {
    const a = data.entries[i];
    const b = second.entries[i];
    assert.equal(a.id, b.id);
    assert.equal(a.seawallLength, b.seawallLength);
    assert.equal(a.buildings.length, b.buildings.length);
    assert.equal(a.trees.length, b.trees.length);
    assert.equal(a.boats.length, b.boats.length);
    assert.equal(a.lights.length, b.lights.length);
    assert.equal(a.glows.length, b.glows.length);
  }
});

test('every island meets tri, light, glow, seawall, canopy, finiteness and theme rules', () => {
  assert.equal(built.islands.length, 11);
  for (const rec of built.islands) {
    const e = rec.entry;
    assert.ok(rec.nearTris > 1000 && rec.nearTris <= ISLE_LIMITS.nearTris, `${e.id} nearTris=${rec.nearTris}`);
    assert.ok(rec.farTris > 50 && rec.farTris <= ISLE_LIMITS.farTris, `${e.id} farTris=${rec.farTris}`);
    assert.ok(e.lights.length <= ISLE_LIMITS.maxLights, `${e.id} lights=${e.lights.length}`);
    assert.ok(e.glows.length <= ISLE_LIMITS.maxGlows, `${e.id} glows=${e.glows.length}`);
    assert.ok(e.buildings.length >= 2 && e.buildings.length <= 3, `${e.id} buildings=${e.buildings.length}`);
    assert.ok(e.seawallLength / e.shoreLength >= ISLE_LIMITS.minSeawallFraction, `${e.id} seawall=${e.seawallLength}/${e.shoreLength}`);

    const canopyArea = e.trees.reduce((sum, t) => {
      const r = t.kind === 'palm' ? 3.5 * t.s : t.kind === 'shrub' ? 1.5 * t.s : 2.3 * t.s;
      return sum + Math.PI * r * r;
    }, 0);
    assert.ok(canopyArea <= e.landArea * ISLE_LIMITS.maxForestFraction, `${e.id} canopy=${canopyArea} area=${e.landArea}`);

    rec.near.traverse((obj) => { if (obj.isMesh) assertMeshFinite(obj, `${e.id}.near.${obj.name}`); });
    rec.far.traverse((obj) => { if (obj.isMesh) assertMeshFinite(obj, `${e.id}.far.${obj.name}`); });
  }

  const byId = Object.fromEntries(data.entries.map((e) => [e.id, e]));
  assert.equal(byId['wind-farm'].props.turbines.length, 6);
  assert.ok(byId['wind-farm'].props.turbines.every((t) => t.h >= 62));
  assert.equal(built.islands.find((r) => r.entry.id === 'wind-farm').movers.length, 6);
  assert.equal(byId['wind-farm'].boats.length, 1);

  assert.equal(byId['fish-market'].props.hall.len, 70);
  assert.equal(byId['fish-market'].props.hall.w, 24);
  assert.equal(byId['fish-market'].boats.length, 5);
  assert.equal(byId['fish-market'].props.gullCount, 18);

  assert.equal(byId['sea-shrine'].props.torii.h, 16);
  assert.ok(byId['sea-shrine'].props.stoneLanterns.length >= 6);
  assert.ok(byId['sea-shrine'].trees.every((t) => t.kind === 'pine'));

  assert.equal(byId['ferry-port'].props.terminal.len, 60);
  assert.equal(byId['ferry-port'].props.ferry.len, 85);
  assert.ok(byId['ferry-port'].props.waitingCars.length >= 10);
  assert.ok(byId['ferry-port'].trees.every((t) => t.kind === 'palm'));

  const wh = byId['seaside-park'].props.wheel;
  assert.equal(wh.hubY + wh.radius, 58);
  assert.ok(byId['seaside-park'].props.boardwalk.stalls.length >= 6);
  assert.ok(byId['seaside-park'].props.flags.length >= 10);
  assert.equal(built.islands.find((r) => r.entry.id === 'seaside-park').movers.length, 2);
});

test('offshore piers, sea torii and moored boats stand over open water', () => {
  const wf = data.entries.find((e) => e.id === 'wind-farm');
  const [px, pz] = isleToWorld(wf, wf.props.pier.endX - 4, wf.props.pier.lz);
  assert.ok(ground.hf.at(px, pz) < -0.5, `wind-farm pier end ground=${ground.hf.at(px, pz)}`);

  const ss = data.entries.find((e) => e.id === 'sea-shrine');
  const [tx, tz] = isleToWorld(ss, ss.props.torii.lx, ss.props.torii.lz);
  assert.ok(ground.hf.at(tx, tz) < -0.5, `sea-shrine torii ground=${ground.hf.at(tx, tz)}`);

  for (const b of data.boats) {
    assert.ok(ground.hf.at(b.x, b.z) < -0.5, `boat ${b.port} (${b.kind}) at ${b.x.toFixed(1)},${b.z.toFixed(1)} ground=${ground.hf.at(b.x, b.z)}`);
  }
});

test('all island colliders, buildings and signs stay >= 9 m clear of carriageways and clear of yards/pits', () => {
  for (const e of data.entries) {
    const nearRoads = ground.roads.roads.filter((r) => {
      const h = r.path.nearest(e.x, e.z);
      return Math.hypot(h.x - e.x, h.z - e.z) < 620;
    });
    const nearPads = ground.flats.filter((p) => Math.hypot(p.cx - e.x, p.cz - e.z) < 560 && p.lot && (p.lot.kind === 'hide' || p.lot.kind === 'garage'));

    const checkPoint = (x, z, r, label, yMax = e.y + 40) => {
      for (const road of nearRoads) {
        const h = road.path.nearest(x, z);
        if (road.heightAt(h.s) > yMax + 2) continue;
        const dist = Math.hypot(h.x - x, h.z - z) - road.hwAt(h.s) - (road.walk || 0) - r;
        assert.ok(dist >= ISLE_LIMITS.roadClearance - 0.15, `${e.id} ${label} only ${dist.toFixed(2)}m from ${road.id}`);
      }
      for (const p of nearPads) {
        const dx = x - p.cx;
        const dz = z - p.cz;
        const u = dx * p.ux + dz * p.uz;
        const v = dx * p.vx + dz * p.vz;
        const hit = Math.abs(u) < p.hw + r && v > -p.hd - r && v < p.hd + r;
        assert.equal(hit, false, `${e.id} ${label} overlaps lot ${p.lot.id}`);
      }
    };

    for (const c of e.circles) checkPoint(c.x, c.z, c.r, 'circle', c.y1 ?? e.y + 40);
    for (const b of e.boxes) {
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      for (const sx of [-1, 0, 1]) {
        for (const sz of [-1, 0, 1]) {
          checkPoint(b.x + sx * b.hx * c + sz * b.hz * s, b.z - sx * b.hx * s + sz * b.hz * c, 0, 'box', b.y1 ?? e.y + 40);
        }
      }
    }
    const [sx, sz] = isleToWorld(e, e.sign.lx, e.sign.lz);
    checkPoint(sx, sz, 0.5, 'sign');
  }
});

test('on the themed islands trees stand in groves only, off the paving', () => {
  const sc = scatterWorld(ground);
  assert.ok(sc.harbors?.isles, 'harbors.isles should be attached');
  const trees = sc.trees.filter((t) => onIsleZone(t.x, t.z));
  assert.ok(trees.length > 60 && trees.length < 5000, `${trees.length} trees`);
  assert.equal(trees.filter((t) => sc.harbors.isles.covers(t.x, t.z)).length, 0);
});

test('LOD switches at 900 m, hides past 2600 m, and animation sleeps past 1500 m', () => {
  const wfRec = built.islands.find((r) => r.entry.id === 'wind-farm');
  const cam = new THREE.PerspectiveCamera();

  cam.position.set(wfRec.center.x + 200, wfRec.center.y + 20, wfRec.center.z);
  built.update(cam, 0.5);
  assert.equal(wfRec.root.visible, true);
  assert.equal(wfRec.near.visible, true);
  assert.equal(wfRec.far.visible, false);
  assert.equal(wfRec.active, true);
  const rot1 = wfRec.movers[0].obj.rotation.z;
  built.step(1.0);
  const rot2 = wfRec.movers[0].obj.rotation.z;
  assert.notEqual(rot1, rot2, 'turbine rotor should turn when active');

  cam.position.set(wfRec.center.x + 1100, wfRec.center.y + 20, wfRec.center.z);
  built.update(cam, 0);
  assert.equal(wfRec.root.visible, true);
  assert.equal(wfRec.near.visible, false);
  assert.equal(wfRec.far.visible, true);
  assert.equal(wfRec.active, true);

  cam.position.set(wfRec.center.x + 1650, wfRec.center.y + 20, wfRec.center.z);
  built.update(cam, 0);
  assert.equal(wfRec.active, false);
  const rotSleep0 = wfRec.movers[0].obj.rotation.z;
  built.step(1.5);
  assert.equal(wfRec.movers[0].obj.rotation.z, rotSleep0, 'turbine rotor should sleep past 1.5 km');

  cam.position.set(wfRec.center.x + 2700, wfRec.center.y + 20, wfRec.center.z);
  built.update(cam, 0);
  assert.equal(wfRec.root.visible, false);
  assert.equal(wfRec.active, false);
});

test('every western island got what makes it: nothing was left out for want of room', () => {
  const p = Object.fromEntries(data.entries.map((e) => [e.id, e.props]));
  assert.ok(p['container-isle'].cranes.length === 2 && p['container-isle'].stacks.length >= 7 && p['container-isle'].ship);
  assert.ok(p['gas-terminal'].domes.length === 2 && p['gas-terminal'].balls.length >= 5 && p['gas-terminal'].flare && p['gas-terminal'].ship);
  assert.ok(p.umihotaru.liner && p.umihotaru.cutter && p.umihotaru.deck && p.umihotaru.towers.length === 2);
  assert.ok(p['shirahama-outlets'].squares.length === 2 && p['shirahama-outlets'].mall && p['shirahama-outlets'].pylon);
  assert.ok(p['isla-tala'].chapel && p['isla-tala'].court && p['isla-tala'].huts.length >= 7 && p['isla-tala'].racks.length >= 3 && p['isla-tala'].afloat.length >= 3);
  assert.ok(p['marina-bay'].basin && p['marina-bay'].hotel && p['marina-bay'].light);
  for (const [id, at] of [['container-isle', p['container-isle'].ship], ['gas-terminal', p['gas-terminal'].ship]]) {
    const e = data.entries.find((q) => q.id === id);
    for (const k of [-0.5, 0, 0.5]) {
      const [x, z] = isleToWorld(e, at.lx - at.beam / 2, at.lz + k * at.len);
      assert.ok(ground.hf.at(x, z) < -0.5, `${id}: the ship is aground, ${ground.hf.at(x, z).toFixed(1)}`);
    }
  }
});

test('the big buildings all find room, on dry and nearly level ground, off every road, and no house stands in them', async () => {
  const { WONDERS } = await import('../src/world/kuroshio/wonders.js');
  await import('../src/world/build-wonders.js');
  const w = scatterWorld(ground);
  const { wonders } = w.harbors.isles;
  assert.deepEqual(wonders.map((e) => e.id), WONDERS.map((d) => d.id));
  for (const e of wonders) {
    const { hx, hz, foot } = e.props;
    assert.ok(foot < 8.5, `${e.id} foot ${foot}`);
    for (const r of ground.roads.roads) {
      for (const [lx, lz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz], [0, 0], [hx, 0], [-hx, 0], [0, hz], [0, -hz]]) {
        const [x, z] = isleToWorld(e, lx, lz);
        const h = r.path.nearest(x, z);
        assert.ok(Math.hypot(h.x - x, h.z - z) > r.hwAt(h.s) + 2.5, `${e.id} on ${r.id}`);
      }
    }
    const inHouse = (o) => w.buildings.some((b) => Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(b.w, b.d) / 2 + 1);
    const ghosts = w.boxes.filter((o) => o.y1 - o.y0 > 6 && o.hx > 2 && o.hz > 2 && Math.hypot(o.x - e.x, o.z - e.z) < Math.hypot(hx, hz) + 30 && !e.boxes.includes(o) && !inHouse(o));
    assert.deepEqual(ghosts.map((o) => [o.x, o.z].map(Math.round)), [], `walls without a house at ${e.id}`);
    for (const list of [w.buildings, w.trees]) {
      const hit = list.filter((b) => {
        const [dx, dz] = [b.x - e.x, b.z - e.z];
        return Math.abs(dx * e.vx + dz * e.vz) < hx && Math.abs(dx * e.ux + dz * e.uz) < hz;
      });
      assert.equal(hit.length, 0, `${e.id}: ${hit.length} inside`);
    }
  }
  const b = buildIsles({ entries: [], west: [], boats: [], wonders, covers: () => false }, null, null);
  assert.ok(b.islands.length === wonders.length && b.islands.every((r) => r.nearTris > 1000 && r.nearTris < 20000 && r.farTris > 50 && r.farTris < 2000));
  b.dispose();
});
