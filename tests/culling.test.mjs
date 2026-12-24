/** What the renderer leaves out: the rolling shadow map, the hills' skyline, and meshes cut into squares. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TILES, TileRing } from '../src/render/shadow-tiles.js';
import { Horizon } from '../src/world/horizon.js';
import { cutMesh, mainGroups } from '../src/world/chunks.js';

test('the rolling shadow map draws each tile once as it comes into view, never over the edge of its ring', () => {
  const ring = new TileRing();
  ring.center(1000, -400);
  assert.equal(ring.missing(), TILES.side ** 2);
  for (const rect of ring.whole()) ring.hold(rect);
  assert.equal(ring.missing(), 0, 'the whole view is up to four rectangles');
  let drawn = 0;
  let worst = 0;
  // A drive of 3 km at 90 m/s, sixty frames a second, four tiles a frame.
  for (let f = 0; f < 2000; f++) {
    ring.center(1000 + f * 1.2, -400 + f * 0.9);
    const rect = ring.next(4);
    if (rect) {
      drawn += rect.w * rect.h;
      assert.ok(rect.w * rect.h <= 4 && (rect.w === 1 || rect.h === 1));
      const [x, y, w, h] = ring.place(rect);
      assert.ok(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1, `${x}, ${y}, ${w}, ${h}`);
    }
    worst = Math.max(worst, ring.missing());
  }
  assert.ok(worst < TILES.side * 2, `${worst} tiles behind`);
  const lanes = ((2000 * 1.2 + 2000 * 0.9) / TILES.size) * TILES.side;
  assert.ok(drawn < lanes * 1.05, `${drawn} tiles for ${lanes.toFixed(0)}`);
});

test('a ridge hides what lies behind and under it, and nothing else', () => {
  const ridge = (x) => (Math.abs(x - 600) < 60 ? 120 : 0);
  const horizon = new Horizon(ridge);
  horizon.update({ x: 0, y: 10, z: 0 });
  assert.ok(horizon.hides(1200, 0, 60, 30), 'a house behind the ridge');
  assert.ok(!horizon.hides(1200, 0, 60, 400), 'a peak over it');
  assert.ok(!horizon.hides(400, 0, 60, 30), 'a house before it');
  assert.ok(!horizon.hides(-1200, 0, 60, 30), 'a house the other way');
  assert.ok(!horizon.hides(600, 0, 60, 125), 'the ridge itself');
  assert.ok(!horizon.hides(250, 0, 60, -50), 'nothing near is ever left out: its shadow may be in the picture');
  const flat = new Horizon(() => 0);
  flat.update({ x: 0, y: 3, z: 0 });
  for (let a = 0; a < 6; a += 0.5) assert.ok(!flat.hides(Math.sin(a) * 1000, Math.cos(a) * 1000, 100, 2), 'open land hides nothing');
});

test('a mesh cut into squares has all its triangles, each in the square it lies in, on the same materials', () => {
  const tri = (x, z) => [x, 0, z, x + 2, 0, z, x, 0, z + 2];
  const at = [[0, 0], [300, 10], [10, 300], [-300, -300], [20, 20]];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, z]) => tri(x, z)), 3));
  geo.addGroup(0, 9, 0);
  geo.addGroup(9, 6, 1);
  const mats = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  const pieces = cutMesh(new THREE.Mesh(geo, mats), 256);
  assert.equal(pieces.length, 4);
  assert.equal(pieces.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0), 15);
  for (const p of pieces) {
    assert.equal(p.material, mats);
    assert.equal(p.geometry.groups.reduce((n, g) => n + g.count, 0), p.geometry.getAttribute('position').count);
    assert.ok(p.geometry.boundingSphere.radius < 256);
  }
  assert.deepEqual(pieces[0].geometry.groups.map((g) => g.materialIndex), [0, 1], 'the square with a part of each');
});

test('from afar a mesh keeps the parts that make its shape', () => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 50, 0, 0, 0, 50, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geo.addGroup(0, 3, 0);
  geo.addGroup(3, 3, 1);
  const mats = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  assert.deepEqual(mainGroups(new THREE.Mesh(geo, mats))?.map((g) => g.materialIndex), [0]);
  geo.groups[1] = { start: 0, count: 3, materialIndex: 1 };
  assert.equal(mainGroups(new THREE.Mesh(geo, mats)), null, 'both count');
});
