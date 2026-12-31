/** What makes a load quick must not change the map: each shortcut against the plain way of finding the same. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../tools/kuroshio-hook.mjs';

const THREE = await import('three');
const { Path } = await import('../src/world/spline.js');
const { COAST, ISLANDS, polygonDistance } = await import('../src/world/kuroshio/coast.js');
const { MeshBuilder } = await import('../src/render/builder.js');
const { bakeGeometry, LightGrid } = await import('../src/render/bake.js');
const { cutMesh } = await import('../src/world/chunks.js');
const { psxUniforms } = await import('../src/render/psx.js');
const { makeRng } = await import('../src/core/rng.js');

test('the nearest point of a path is the one a look at every sample finds, in a window and on a ring too', () => {
  const rng = makeRng(5);
  const points = Array.from({ length: 14 }, (_, i) => [Math.cos(i * 0.45) * (300 + 40 * (i % 3)), Math.sin(i * 0.45) * 260]);
  for (const closed of [false, true]) {
    const p = new Path(points, { step: 2, closed });
    for (let k = 0; k < 600; k++) {
      const [x, z] = [rng.range(-700, 700), rng.range(-700, 700)];
      const from = k % 3 ? 0 : Math.floor(rng.range(-60, p.n - 1));
      const to = k % 3 ? p.n - 1 : from + Math.floor(rng.range(0, 160));
      let [best, at] = [Infinity, 0];
      for (let j = from; j <= to; j++) {
        const i = p.wrapIndex(j);
        const d = (p.x[i] - x) ** 2 + (p.z[i] - z) ** 2;
        if (d < best) [best, at] = [d, i];
      }
      const want = p.refine(at, x, z, { s: 0, d: 0, x: 0, z: 0, i: 0 });
      assert.deepEqual(p.nearest(x, z, undefined, from, to), want, `${x}, ${z} from ${from} to ${to}, closed ${closed}`);
    }
  }
});

test('the distance to the shore leaves out only islands that are farther off', () => {
  const rng = makeRng(9);
  const one = (poly, x, z) => {
    let [best, inside] = [Infinity, false];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [[ax, az], [bx, bz]] = [poly[j], poly[i]];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
    }
    return inside ? best : -best;
  };
  for (let k = 0; k < 1500; k++) {
    const [x, z] = [rng.range(-4700, 4700), rng.range(-4700, 4700)];
    const want = Math.max(...[COAST, ...ISLANDS].map((poly) => one(poly, x, z)));
    assert.ok(Math.abs(polygonDistance(x, z) - want) < 1e-6, `${x}, ${z}`);
  }
});

test('normals, box and sphere of a built mesh are those three.js works out', () => {
  const b = new MeshBuilder();
  b.push(40, 3, -20, 0.7);
  b.box('a', 1, 2, 3, 4, 5, 6);
  b.cylinder('b', 0, 4, 0, 2, 5, 9, 'x');
  b.pop();
  const { geometry } = b.geometry();
  const plain = new THREE.BufferGeometry().setAttribute('position', geometry.attributes.position.clone());
  plain.computeVertexNormals();
  plain.computeBoundingBox();
  plain.computeBoundingSphere();
  const [n, m] = [geometry.attributes.normal.array, plain.attributes.normal.array];
  for (let i = 0; i < n.length; i++) assert.ok(Math.abs(n[i] - m[i]) < 1e-5, `normal ${i}`);
  assert.ok(geometry.boundingBox.equals(plain.boundingBox));
  assert.ok(Math.abs(geometry.boundingSphere.radius - plain.boundingSphere.radius) < 1e-4);
  const pieces = cutMesh(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()), 5);
  assert.equal(pieces.reduce((sum, p) => sum + p.geometry.attributes.position.count, 0), geometry.attributes.position.count);
});

test('with the light pools on a geometry carries no baked light', () => {
  const geo = () => new THREE.BoxGeometry(1, 1, 1);
  assert.ok(bakeGeometry(geo(), new LightGrid([])).attributes.bake);
  psxUniforms.uPoolsOn.value = 1;
  try {
    assert.equal(bakeGeometry(geo(), new LightGrid([])).attributes.bake, undefined);
  } finally {
    psxUniforms.uPoolsOn.value = 0;
  }
});
