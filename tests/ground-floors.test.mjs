import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_HEIGHT,
  BASE_PROP_KINDS,
  FRONT_SPECS,
  FRONT_WEIGHTS,
  GROUND_FRONT_KINDS,
  MAX_BASE_PROP_OUT,
  MAX_FRONT_OUT,
  NEW_FRONT_KINDS,
  SHOPFRONT_TILES,
  extendedShopfrontUv,
  planBaseProps,
  selectGroundFront,
} from '../src/world/ground-floors.js';
import { buildBuildingSplit } from '../src/world/props.js';

function boundsOf(geo) {
  const pos = geo.attributes.position.array;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), 'vertex must be finite');
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function lowWindowTris(split, keysToCheck) {
  let bad = 0;
  for (const part of [split.main, split.fine, split.gf]) {
    if (!part.tris) continue;
    const pos = part.geometry.attributes.position.array;
    for (const grp of part.geometry.groups) {
      const key = part.keys[grp.materialIndex];
      if (!keysToCheck.has(key)) continue;
      for (let i = grp.start; i < grp.start + grp.count; i += 3) {
        const y0 = pos[i * 3 + 1];
        const y1 = pos[(i + 1) * 3 + 1];
        const y2 = pos[(i + 2) * 3 + 1];
        if (Math.min(y0, y1, y2) < BASE_HEIGHT - 0.05) bad++;
      }
    }
  }
  return bad;
}

const WINDOW_KEYS = new Set(['wall', 'wallBand', 'wallTile', 'wallFlat']);

test('every front kind appears with district weights and 1 in 10 shut', () => {
  const seen = new Set();
  for (const [place, table] of Object.entries(FRONT_WEIGHTS)) {
    const sum = table.reduce((a, [, w]) => a + w, 0);
    assert.equal(sum, 100, `${place} weights sum to 100`);
    const shutter = table.find(([k]) => k === 'shutter');
    assert.equal(shutter?.[1], 10, `${place} shutter weight is 10`);
  }
  const counts = { downtown: new Map(), midtown: new Map(), residential: new Map() };
  for (const style of ['downtown', 'midtown', 'residential']) {
    for (let seed = 0; seed < 2000; seed++) {
      const k = selectGroundFront(seed, style, 0);
      seen.add(k);
      counts[style].set(k, (counts[style].get(k) || 0) + 1);
    }
    const shutRate = (counts[style].get('shutter') || 0) / 2000;
    assert.ok(shutRate > 0.075 && shutRate < 0.125, `${style} shut rate ${shutRate}`);
  }
  for (const k of NEW_FRONT_KINDS) assert.ok(seen.has(k), `front kind ${k} must appear`);
  for (const k of GROUND_FRONT_KINDS) {
    const sp = FRONT_SPECS[k];
    assert.ok(sp.depth >= 0.55 && sp.depth <= 1.2, `${k} depth ${sp.depth}`);
    const uv = extendedShopfrontUv(sp.tile, 0, 1);
    assert.ok(uv[1] >= 0 && uv[3] <= 1 && uv[3] > uv[1], `${k} uv valid for ${SHOPFRONT_TILES} tiles`);
  }
});

test('all 9 base prop kinds stay within 0.35 m and repeat every 4 to 6 m', () => {
  const seen = new Set();
  for (let s = 1; s < 300; s++) {
    const items = planBaseProps(26, s, 1, 6);
    for (let i = 0; i < items.length; i++) {
      seen.add(items[i].kind);
      assert.ok(items[i].depth <= MAX_BASE_PROP_OUT, `${items[i].kind} depth <= ${MAX_BASE_PROP_OUT}`);
      if (i > 0) {
        const gap = items[i].u - items[i - 1].u;
        assert.ok(gap >= 3.99 && gap <= 6.01, `spacing ${gap} between 4 and 6 m`);
      }
    }
  }
  for (const k of BASE_PROP_KINDS) assert.ok(seen.has(k), `base prop ${k} must appear`);
});

test('Kurogane default stays unchanged with empty ground-floor fine bucket', () => {
  const bd = { x: 0, y: 0, z: 0, yaw: 0, w: 18, d: 16, h: 21, kind: 'block', roof: 'flat', seed: 42, sign: 0 };
  const old = buildBuildingSplit(bd, { splitGf: true });
  assert.equal(old.gf.tris, 0, 'Kurogane emits no Kuroshio ground-floor fine mesh');
  assert.ok(old.main.tris > 0);
  const b = boundsOf(old.main.geometry);
  assert.ok(b.maxY >= 20 && b.minY >= -0.05);
});

test('forced Kuroshio buildings: no window below 4.2 m, <= 0.35 m base props, <= 380 extra tris, deterministic', () => {
  for (const kind of ['tower', 'block']) {
    const bd = {
      x: 0, y: 0, z: 0, yaw: 0,
      w: 18,
      d: 16,
      h: kind === 'tower' ? 54 : 34,
      kind, roof: 'flat', seed: 108, sign: 0, sides: /** @type {[boolean, boolean]} */ ([false, false]),
    };
    const base = buildBuildingSplit(bd, { splitGf: true });
    const k1 = buildBuildingSplit(bd, { forceKuroshio: true, extended: true, style: 'downtown', splitGf: true });
    const k2 = buildBuildingSplit(bd, { forceKuroshio: true, extended: true, style: 'downtown', splitGf: true });
    assert.equal(lowWindowTris(k1, WINDOW_KEYS), 0, `${kind} must have zero window tris below 4.2 m on any side`);
    const baseTris = base.main.tris + base.fine.tris;
    const kTris = k1.main.tris + k1.fine.tris + k1.gf.tris;
    const delta = kTris - baseTris;
    assert.ok(delta <= 380, `${kind} extra tris ${delta} <= 380`);
    assert.deepEqual(
      Array.from(k1.gf.geometry.attributes.position.array),
      Array.from(k2.gf.geometry.attributes.position.array),
      `${kind} ground floor output must be deterministic`,
    );
    const gfb = boundsOf(k1.gf.geometry);
    assert.ok(gfb.minZ >= -bd.d / 2 - 0.65 && gfb.maxZ <= bd.d / 2 + MAX_FRONT_OUT + 0.05, `${kind} z bounds`);
    assert.ok(gfb.minX >= -bd.w / 2 - 0.65 && gfb.maxX <= bd.w / 2 + 0.65, `${kind} x bounds`);
  }
});

test('every front kind builds finite bounded geometry with corner sides', () => {
  for (const front of GROUND_FRONT_KINDS) {
    const bd = {
      x: 0, y: 0, z: 0, yaw: 0, w: 20, d: 16, h: 34, kind: 'block', roof: 'flat', seed: 55, sign: 0,
      sides: /** @type {[boolean, boolean]} */ ([true, false]),
    };
    const sp = buildBuildingSplit(bd, { forceKuroshio: true, extended: true, forceFront: front, style: 'midtown', splitGf: true });
    assert.ok(sp.main.tris > 0 && sp.gf.tris > 0, `${front} emits main=${sp.main.tris} gf=${sp.gf.tris}`);
    assert.equal(lowWindowTris(sp, WINDOW_KEYS), 0, `${front} has no windows below 4.2 m`);
    const mb = boundsOf(sp.main.geometry);
    const gb = boundsOf(sp.gf.geometry);
    assert.ok(mb.maxY >= 14 && gb.maxY <= 6.5, `${front} mb.maxY=${mb.maxY} gb.maxY=${gb.maxY}`);
  }
});
