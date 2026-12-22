import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEPTH_BANDS,
  FOAM_AMP,
  FOAM_BASE,
  FOAM_PERIOD,
  OCEAN_GRID,
  SEA_FOG_DRY,
  SEA_FOG_STORM,
  SWELL,
  SWELL_SHALLOW,
  TIME_WRAP,
  depthBand,
  foamDepth,
  oceanGrid,
  seaFog,
  swellAt,
  swellDir,
} from '../src/world/ocean.js';

test('swell has zero mean, matches crest limits and calms near the shore', () => {
  let sum = 0;
  let count = 0;
  let maxCalm = -Infinity;
  let maxStorm = -Infinity;
  for (let i = 0; i < 64; i++) {
    const x = -500 + i * 17.3;
    const z = -400 + ((i * 29) % 73) * 13.7;
    for (let k = 0; k < 25; k++) {
      const t = k * 3.1;
      const h = swellAt(x, z, t, 20, 0);
      const hs = swellAt(x, z, t, 20, 1);
      sum += h;
      count++;
      if (h > maxCalm) maxCalm = h;
      if (hs > maxStorm) maxStorm = hs;
    }
  }
  const ampSum = SWELL.reduce((a, w) => a + w.amp, 0);
  assert.ok(Math.abs(sum / count) < 0.05, `mean was ${sum / count}`);
  assert.ok(maxCalm <= ampSum + 1e-9, `calm crest ${maxCalm} exceeded ${ampSum}`);
  assert.ok(maxStorm <= ampSum * 1.8 + 1e-9 && maxStorm <= 1.3, `storm crest ${maxStorm} exceeded 1.3 m`);
  assert.ok(maxStorm > 1.0, `storm crest ${maxStorm} should approach 1.26 m`);

  let peak = 0;
  for (let t = 0; t < 120; t += 0.25) {
    const v = Math.abs(swellAt(120, -80, t, 12, 1));
    if (v > peak) peak = v;
  }
  assert.ok(peak > 0.9 && peak <= 1.26 + 1e-9);

  const deep = swellAt(150, 220, 4.2, 6, 0);
  assert.ok(Math.abs(deep) > 0.05, 'sample point should not sit on a zero crossing');
  assert.ok(Math.abs(swellAt(150, 220, 4.2, 0.5, 0) - deep * SWELL_SHALLOW) < 1e-9);
  assert.ok(Math.abs(swellAt(150, 220, 4.2, 2, 0) - deep * SWELL_SHALLOW) < 1e-9);
  assert.ok(Math.abs(swellAt(150, 220, 4.2, 12, 0) - deep) < 1e-9);
  const mid = swellAt(150, 220, 4.2, 4, 0) / deep;
  assert.ok(mid > SWELL_SHALLOW && mid < 1, `depth 4 ratio ${mid} should sit between shallow and deep`);
  assert.ok(Math.abs(swellAt(150, 220, 4.2, 10, 1) - deep * 1.8) < 1e-9);

  const [dx, dz] = swellDir(SWELL[0].yaw);
  assert.ok(Math.abs(Math.hypot(dx, dz) - 1) < 1e-9);
  assert.ok(dx < 0 && dz < 0, 'primary swell travels north-west into the shore');
});

test('depth bands hit their exact edges', () => {
  assert.equal(depthBand(-2), 0);
  assert.equal(depthBand(0), 0);
  assert.equal(depthBand(DEPTH_BANDS[0] - 0.001), 0);
  assert.equal(depthBand(DEPTH_BANDS[0]), 1);
  assert.equal(depthBand(DEPTH_BANDS[1] - 0.001), 1);
  assert.equal(depthBand(DEPTH_BANDS[1]), 2);
  assert.equal(depthBand(DEPTH_BANDS[2] - 0.001), 2);
  assert.equal(depthBand(DEPTH_BANDS[2]), 3);
  assert.equal(depthBand(25), 3);
});

test('sea fog and foam timing match the design values', () => {
  assert.deepEqual(seaFog(0), { near: SEA_FOG_DRY.near, far: SEA_FOG_DRY.far });
  assert.deepEqual(seaFog(1), { near: SEA_FOG_STORM.near, far: SEA_FOG_STORM.far });
  assert.deepEqual(seaFog(-1), { near: SEA_FOG_DRY.near, far: SEA_FOG_DRY.far });
  assert.deepEqual(seaFog(2), { near: SEA_FOG_STORM.near, far: SEA_FOG_STORM.far });
  const half = seaFog(0.5);
  assert.equal(half.near, (SEA_FOG_DRY.near + SEA_FOG_STORM.near) / 2);
  assert.equal(half.far, (SEA_FOG_DRY.far + SEA_FOG_STORM.far) / 2);

  assert.ok(Math.abs(foamDepth(0) - FOAM_BASE) < 1e-9);
  assert.ok(Math.abs(foamDepth(FOAM_PERIOD / 4) - (FOAM_BASE + FOAM_AMP)) < 1e-9);
  assert.ok(Math.abs(foamDepth(FOAM_PERIOD / 2) - FOAM_BASE) < 1e-9);
  assert.ok(Math.abs(foamDepth((3 * FOAM_PERIOD) / 4) - (FOAM_BASE - FOAM_AMP)) < 1e-9);
  assert.ok(Math.abs(foamDepth(FOAM_PERIOD) - FOAM_BASE) < 1e-9);
  assert.equal(TIME_WRAP % FOAM_PERIOD, 0);
  assert.ok(Math.abs((TIME_WRAP * 6) % 1) < 1e-9);
  assert.ok(Math.abs((TIME_WRAP * 4) % 1) < 1e-9);
});

test('ocean grid stays under 14,000 triangles with no cracks, duplicates or flipped faces', () => {
  const g = oceanGrid();
  assert.ok(g.triangles < 14000, `got ${g.triangles} triangles`);
  assert.equal(g.indices.length, g.triangles * 3);
  assert.equal(g.positions.length, g.vertices * 3);
  assert.equal(OCEAN_GRID.innerHalf % OCEAN_GRID.midCell, 0);
  assert.equal(OCEAN_GRID.midHalf % OCEAN_GRID.midCell, 0);
  assert.equal(OCEAN_GRID.midCell % OCEAN_GRID.innerCell, 0);

  const verts = new Set();
  for (let i = 0; i < g.vertices; i++) {
    const x = g.positions[i * 3];
    const y = g.positions[i * 3 + 1];
    const z = g.positions[i * 3 + 2];
    assert.equal(y, 0);
    const key = `${x},${z}`;
    assert.ok(!verts.has(key), `duplicate vertex at ${key}`);
    verts.add(key);
  }

  /** @type {Map<string, { count: number, a: number, b: number }>} */
  const edges = new Map();
  let areaSum = 0;
  for (let t = 0; t < g.triangles; t++) {
    const a = g.indices[t * 3];
    const b = g.indices[t * 3 + 1];
    const c = g.indices[t * 3 + 2];
    assert.ok(a < g.vertices && b < g.vertices && c < g.vertices);
    const ax = g.positions[a * 3];
    const az = g.positions[a * 3 + 2];
    const bx = g.positions[b * 3];
    const bz = g.positions[b * 3 + 2];
    const cx = g.positions[c * 3];
    const cz = g.positions[c * 3 + 2];
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    assert.ok(crossY > 0, `triangle ${t} not wound +Y up (crossY=${crossY})`);
    areaSum += crossY * 0.5;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const lo = Math.min(u, v);
      const hi = Math.max(u, v);
      const key = `${lo}:${hi}`;
      const e = edges.get(key);
      if (e) e.count++;
      else edges.set(key, { count: 1, a: lo, b: hi });
    }
  }

  const h2 = OCEAN_GRID.outerHalf;
  assert.equal(areaSum, (h2 * 2) * (h2 * 2), `area mismatch: ${areaSum}`);
  for (const e of edges.values()) {
    const ax = g.positions[e.a * 3];
    const az = g.positions[e.a * 3 + 2];
    const bx = g.positions[e.b * 3];
    const bz = g.positions[e.b * 3 + 2];
    const onOuter = (Math.abs(ax) === h2 && Math.abs(bx) === h2) || (Math.abs(az) === h2 && Math.abs(bz) === h2);
    if (onOuter) {
      assert.equal(e.count, 1, `outer edge (${ax},${az})-(${bx},${bz}) count=${e.count}`);
    } else {
      assert.equal(e.count, 2, `interior seam or crack at (${ax},${az})-(${bx},${bz}) count=${e.count}`);
    }
  }
  console.log(`ocean grid: ${g.vertices} vertices, ${g.triangles} triangles`);
});
