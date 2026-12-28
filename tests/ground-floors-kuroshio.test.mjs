import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { GF_FAR, buildBuildingSplit } = await import('../src/world/props.js');
const { cityStyle } = await import('../src/world/layout.js');
const { BASE_HEIGHT, NEW_FRONT_KINDS, selectGroundFront } = await import('../src/world/ground-floors.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { isHome } = await import('../src/world/homes.js');
const { auditProps } = await import('../tools/propaudit.mjs');

const g = new Ground();
const net = new TrafficNet(g.roads);
const w = scatterWorld(g);
const WINDOW_KEYS = new Set(['wall', 'wallBand', 'wallTile', 'wallFlat']);

test('Kuroshio ground floors: all fronts appear, no low windows, 190 m split, propaudit 0', () => {
  assert.equal(GF_FAR, 190, 'ground-floor fine chunks cull at 190 m');
  const seen = new Set();
  const cityOffice = w.buildings.filter((b) => (b.kind === 'tower' || b.kind === 'block') && !isHome(b));
  assert.ok(cityOffice.length > 50, 'enough city buildings');

  for (const b of cityOffice) {
    const st = cityStyle(b.x, b.z);
    seen.add(selectGroundFront(b.seed, st, 0));
  }
  for (const k of NEW_FRONT_KINDS) assert.ok(seen.has(k), `front kind ${k} present in Kuroshio town`);

  const t0 = performance.now();
  let checked = 0;
  let corners = 0;
  let gfTris = 0;
  for (const b of cityOffice.slice(0, 80)) {
    if (cityStyle(b.x, b.z) === null) continue;
    const sp = buildBuildingSplit(b, { splitGf: true });
    gfTris += sp.gf.tris;
    assert.ok(sp.gf.tris > 0, `${b.kind} seed ${b.seed} emits ground-floor fine mesh`);
    for (const part of [sp.main, sp.fine, sp.gf]) {
      if (!part.tris) continue;
      const pos = part.geometry.attributes.position.array;
      for (const grp of part.geometry.groups) {
        if (!WINDOW_KEYS.has(part.keys[grp.materialIndex])) continue;
        for (let i = grp.start; i < grp.start + grp.count; i += 3) {
          assert.ok(Math.min(pos[i * 3 + 1], pos[(i + 1) * 3 + 1], pos[(i + 2) * 3 + 1]) >= BASE_HEIGHT - 0.05, `${b.kind} seed ${b.seed} window below 4.2 m`);
        }
      }
    }
    if (b.sides?.[0] || b.sides?.[1]) corners++;
    checked++;
  }
  const buildMs = performance.now() - t0;
  console.log(`kuroshio ground-floors: checked ${checked} buildings (${corners} corners) in ${buildMs.toFixed(0)} ms, avg gf tris ${(gfTris / Math.max(1, checked)).toFixed(1)}`);
  assert.ok(checked > 10, 'checked in-town buildings');
  assert.ok(corners > 0, 'found corner buildings');

  const sample = cityOffice.find((b) => cityStyle(b.x, b.z) !== null);
  const run1 = buildBuildingSplit(sample, { splitGf: true });
  const run2 = buildBuildingSplit(sample, { splitGf: true });
  assert.deepEqual(
    Array.from(run1.gf.geometry.attributes.position.array),
    Array.from(run2.gf.geometry.attributes.position.array),
    'two runs produce identical ground-floor vertices',
  );
  assert.deepEqual(auditProps(g, net, w).map((f) => `${f.kind} ${f.shape} in ${f.where}`), []);
});
