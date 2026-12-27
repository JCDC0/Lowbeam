import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { MeshBuilder } = await import('../src/render/builder.js');
const { FONT } = await import('../src/render/fonts.js');
const { HOME_ATLAS, STRIPS, TILES, paintHomes } = await import('../src/render/home-atlas.js');
const { TALA_DESIGNS, TALA_KINDS, TALA_OVERHANG, TALA_SIGNS, TALA_BULB_Y, homeBoxes, homeLights, homeShape, isHome, isTalaHome } = await import('../src/world/homes.js');
const { addHome } = await import('../src/world/build-homes.js');

/** @param {string} kind @param {number} seed @param {number} [w] @param {number} [d] @param {number} [h] */
const lot = (kind, seed, w = 5.4, d = 6.6, h = 6) => ({ kind, w, d, h, x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat' });

/** @param {string} kind @param {string} design @param {number} start */
function seedFor(kind, design, start = 1) {
  for (let s = start; s < start + 128; s++) {
    if (homeShape(lot(kind, s)).design === design) return s;
  }
  throw new Error(`no seed for ${kind}/${design}`);
}

/** @param {ReturnType<typeof lot>} b */
function buildHouse(b) {
  const base = new MeshBuilder();
  const fine = new MeshBuilder();
  addHome(base, fine, b);
  const all = new MeshBuilder();
  addHome(all, all, b);
  const bPos = base.parts.get('home')?.pos ?? [];
  const fPos = fine.parts.get('home')?.pos ?? [];
  const aUv = all.parts.get('home')?.uv ?? [];
  return {
    keys: [...base.parts.keys(), ...fine.parts.keys()],
    allKeys: [...all.parts.keys()],
    tris: (bPos.length + fPos.length) / 9,
    allTris: (all.parts.get('home')?.pos.length ?? 0) / 9,
    pos: [...bPos, ...fPos],
    uv: aUv,
  };
}

function makeMockCtx() {
  /** @type {string[]} */
  const texts = [];
  /** @type {string[]} */
  const fonts = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    globalAlpha: 1,
    textAlign: 'start',
    textBaseline: 'alphabetic',
    font: '',
    save() {},
    restore() {},
    fillRect() {},
    strokeRect() {},
    strokeText() {},
    fillText(/** @type {string} */ text) {
      texts.push(text);
      fonts.push(this.font);
    },
  };
  return { ctx, texts, fonts };
}

test('all four TALA kinds have six designs each, valid sizes, overhang clearance and invariant shapes', () => {
  assert.equal(TALA_KINDS.length, 4);
  for (const kind of TALA_KINDS) {
    assert.equal(TALA_DESIGNS[kind].length, 6);
    const seen = new Set();
    let sawOverhang = false;
    for (let seed = 0; seed < 120; seed++) {
      const b = lot(kind, seed, 4 + (seed % 4) * 0.9, 5.5 + (seed % 3) * 1.1);
      assert.ok(isHome(b) && isTalaHome(b));
      const s = homeShape(b);
      seen.add(`${s.design}:${s.m}`);
      assert.ok(s.floors === 1 || s.floors === 2);
      assert.ok(b.w >= 4 && b.w <= 7);
      assert.ok(s.top > 3.0 && s.top < 9.0);
      assert.ok(s.roofTilt !== 0);
      assert.equal(Math.abs(s.door.x) < b.w / 2, true);
      if (s.overhang) {
        sawOverhang = true;
        assert.equal(s.overhang, TALA_OVERHANG);
      }
      const boxes = homeBoxes(b);
      assert.equal(boxes.length, Object.keys(s.vols).length);
      for (const bx of boxes) {
        if (bx.z + bx.hz > b.d / 2 + 1e-6) {
          assert.ok(bx.z + bx.hz <= b.d / 2 + TALA_OVERHANG + 1e-6, `${kind}/${s.design} exceeds overhang`);
          assert.ok(bx.y0 >= 2.8, `${kind}/${s.design} overhanging box blocks car height (${bx.y0})`);
        }
        if (kind === 'stilt') {
          assert.ok(bx.y0 >= 1.55, `stilt box starts below water clearance (${bx.y0})`);
        }
      }
      const again = homeShape({ ...b, h: s.top });
      assert.equal(again.design, s.design);
      assert.equal(again.top, s.top);
      assert.equal(again.overhang, s.overhang);
    }
    assert.equal(seen.size, 12, `${kind} should reach all 6 designs on both mirrors`);
    assert.ok(sawOverhang, `${kind} should have overhanging upper-floor designs`);
  }
});

test('no two roofs of one street share the same height', () => {
  /** @type {number[]} */
  const mixed = [];
  let slot = 0;
  for (const kind of TALA_KINDS) {
    for (const design of TALA_DESIGNS[kind]) {
      const seed = seedFor(kind, design, 100 + slot * 13);
      mixed.push(homeShape(lot(kind, seed, 4.6 + (slot % 5) * 0.5, 6.2)).top);
      slot++;
    }
  }
  mixed.sort((a, b) => a - b);
  for (let i = 1; i < mixed.length; i++) {
    assert.ok(mixed[i] - mixed[i - 1] > 0.005, `two roofs too close: ${mixed[i - 1]} and ${mixed[i]}`);
  }
  for (const kind of TALA_KINDS) {
    const tops = [];
    for (let s = 10; s < 34; s++) tops.push(homeShape(lot(kind, s)).top);
    tops.sort((a, b) => a - b);
    for (let i = 1; i < tops.length; i++) {
      assert.ok(tops[i] - tops[i - 1] > 0.005, `${kind} consecutive seeds collided: ${tops[i - 1]} and ${tops[i]}`);
    }
  }
});

test('every TALA design fits inside 900 triangles, one material, plot bounds and emits lights', (t) => {
  /** @type {string[]} */
  const summary = [];
  for (const kind of TALA_KINDS) {
    let minT = Infinity;
    let maxT = 0;
    let sumT = 0;
    let countT = 0;
    for (const design of TALA_DESIGNS[kind]) {
      for (const mirror of [0, 1]) {
        const seed = seedFor(kind, design, mirror ? 21 : 40);
        const b = lot(kind, seed, 4.8 + (mirror ? 1.4 : 0), 6.0 + (mirror ? 1.0 : 0));
        const s = homeShape(b);
        b.h = s.top;
        const built = buildHouse(b);
        assert.ok(built.keys.every((k) => k === 'home'), `${kind}/${design} uses extra material: ${built.keys}`);
        assert.equal(built.allKeys.length, 1);
        assert.equal(built.allKeys[0], 'home');
        assert.ok(built.tris > 80 && built.tris <= 900, `${kind}/${design} tris=${built.tris}`);
        assert.equal(built.tris, built.allTris);
        minT = Math.min(minT, built.tris);
        maxT = Math.max(maxT, built.tris);
        sumT += built.tris;
        countT++;

        const hw = b.w / 2;
        const hd = b.d / 2;
        const maxZ = hd + (s.overhang ? TALA_OVERHANG + (s.sign ? 0.04 : 0) : 0);
        for (let i = 0; i < built.pos.length; i += 3) {
          const x = built.pos[i];
          const y = built.pos[i + 1];
          const z = built.pos[i + 2];
          assert.ok(x >= -hw - 1e-4 && x <= hw + 1e-4, `${kind}/${design} x=${x} outside +- ${hw}`);
          assert.ok(z >= -hd - 1e-4, `${kind}/${design} z=${z} behind -${hd}`);
          assert.ok(z <= maxZ + 1e-4, `${kind}/${design} z=${z} beyond ${maxZ}`);
          if (y < 2.4) assert.ok(z <= hd + 1e-4, `${kind}/${design} low vertex (${y.toFixed(2)}, ${z.toFixed(2)}) outside plot`);
        }

        const lights = homeLights(b);
        assert.equal(lights.length, 1, `${kind}/${design} should emit one under-roof light`);
        const l = lights[0];
        assert.ok(Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.z));
        assert.equal(l.c.length, 3);
        assert.ok(l.range > 0 && l.spot === 0);
        if (kind !== 'stilt') assert.equal(l.y, TALA_BULB_Y);
      }
    }
    summary.push(`${kind}: ${minT}..${maxT} (avg ${Math.round(sumT / countT)})`);
  }
  t.diagnostic(`TALA triangles: ${summary.join(', ')}`);
  assert.equal(summary.length, 4);
});

test('atlas has no overlaps and paints all six Latin signs with FONT.display', () => {
  const taken = new Map();
  const rects = [
    ...Object.entries(STRIPS).map(([n, [y, h]]) => /** @type {[string, number, number, number, number]} */ ([n, 0, y, HOME_ATLAS.w, h])),
    ...Object.entries(TILES).map(([n, r]) => /** @type {[string, number, number, number, number]} */ ([n, r[0], r[1], r[2], r[3]])),
  ];
  for (const [name, x, y, w, h] of rects) {
    assert.ok(x >= 0 && y >= 0 && x + w <= HOME_ATLAS.w && y + h <= HOME_ATLAS.h, `${name} outside atlas`);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const k = j * HOME_ATLAS.w + i;
      assert.ok(!taken.has(k), `${name} overlaps ${taken.get(k)}`);
      taken.set(k, name);
    }
  }
  for (const sign of TALA_SIGNS) assert.ok(sign in TILES, `${sign} missing from TILES`);

  const mock = makeMockCtx();
  paintHomes(/** @type {any} */ (mock.ctx), /** @type {any} */ (makeMockCtx().ctx));
  for (const label of ['MABUHAY', 'TINDAHAN', 'ISDA', 'VULCANIZING', 'LOAD DITO', 'BIDA']) {
    const idx = mock.texts.indexOf(label);
    assert.ok(idx >= 0, `sign ${label} not painted`);
    assert.ok(mock.fonts[idx].includes(FONT.display), `sign ${label} does not use FONT.display`);
  }
});

test('Japanese house shapes, lights, materials and atlas region stay unchanged', () => {
  const jpCases = [
    { b: lot('house', 1, 9.6, 9, 7), design: 'irimoya', m: 1, floors: 1, top: 5.34, door: { x: 2.16, z: 4.2 } },
    { b: lot('townhouse', 4, 6, 9.5, 7.5), design: 'gable', m: -1, floors: 2, top: 7.51, door: { x: 2.0, z: 3.85 } },
    { b: lot('machiya', 0, 7.6, 12, 7), design: 'classic', m: -1, floors: 2, top: 6.9, door: { x: 2.8, z: 5.75 } },
    { b: lot('walkup', 3, 15.5, 10.5, 9), design: 'core', m: 1, floors: 3, top: 9.8, door: { x: 0, z: 3.05 } },
    { b: lot('apartment', 2, 24, 11, 15), design: 'step', m: -1, floors: 5, top: 15.8, door: { x: -2.88, z: 5.4 } },
    { b: lot('block', 5, 12, 11, 12), design: 'rhythm', m: 1, floors: 4, top: 12.8, door: { x: -2.52, z: 5.4 } },
  ];
  const minJpV = 1 - 512 / HOME_ATLAS.h - 1e-6;
  for (const tc of jpCases) {
    assert.equal(isTalaHome(tc.b), false);
    assert.equal(homeLights(tc.b).length, 0);
    const s = homeShape(tc.b);
    assert.equal(s.design, tc.design);
    assert.equal(s.m, tc.m);
    assert.equal(s.floors, tc.floors);
    assert.ok(Math.abs(s.top - tc.top) < 1e-6, `${tc.b.kind} top=${s.top} vs ${tc.top}`);
    assert.ok(Math.abs(s.door.x - tc.door.x) < 1e-6, `${tc.b.kind} door.x=${s.door.x} vs ${tc.door.x}`);
    assert.ok(Math.abs(s.door.z - tc.door.z) < 1e-6, `${tc.b.kind} door.z=${s.door.z} vs ${tc.door.z}`);

    const first = buildHouse(tc.b);
    const second = buildHouse(tc.b);
    assert.equal(first.allKeys.length, 1);
    assert.equal(first.allKeys[0], 'home');
    assert.equal(first.tris, second.tris);
    assert.equal(first.pos.length, second.pos.length);
    for (let i = 0; i < Math.min(24, first.pos.length); i++) assert.equal(first.pos[i], second.pos[i]);
    for (let i = 1; i < first.uv.length; i += 2) {
      assert.ok(first.uv[i] >= minJpV, `${tc.b.kind} sampled TALA atlas region v=${first.uv[i]}`);
    }
  }
});
