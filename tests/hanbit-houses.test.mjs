import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, QUARTERS, cityStyle } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { inPolygon } = await import('../src/world/citygen.js');
const {
  HANBIT_DESIGNS,
  HANBIT_FLOOR_TILES,
  HANBIT_SHOP_TILES,
  homeBoxes,
  homeLights,
  homeShape,
  isHanbitHome,
  isHome,
  isTalaHome,
  isTangHome,
} = await import('../src/world/homes.js');
const { addHome } = await import('../src/world/build-homes.js');
const {
  HANBIT_SIGN_TEXTS,
  HOME_ATLAS,
  STRIPS,
  TILES,
  tileUv,
} = await import('../src/render/home-atlas.js');
const { HANBIT_TEXT } = await import('../src/world/kuroshio/hanbit-signs.js');
const { MeshBuilder } = await import('../src/render/builder.js');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const ground = new Ground();
const world = scatterWorld(ground, { models });

const MAX_TRIS = 2600;
const AVG_TRIS = 1900;
const OVERHANG_LOW = 0.6;
const OVERHANG_HIGH = 1.0;

/** @param {any} bd */
function buildHanbit(bd) {
  const base = new MeshBuilder();
  const fine = new MeshBuilder();
  addHome(base, fine, bd);
  const bp = base.parts.get('home');
  const fp = fine.parts.get('home');
  const pos = [...(bp?.pos ?? []), ...(fp?.pos ?? [])];
  const uv = [...(bp?.uv ?? []), ...(fp?.uv ?? [])];
  const col = [...(bp?.col ?? []), ...(fp?.col ?? [])];
  return { tris: pos.length / 9, pos, uv, col };
}

/** @param {string} kind @param {string} design @param {1 | -1} mirror */
function findSeed(kind, design, mirror) {
  for (let s = 10; s < 500; s++) {
    const bd = { kind, w: 11, d: 10.5, h: kind === 'sangga' ? 15 : 11.2, x: 0, y: 0, z: 0, yaw: 0, seed: s, sign: -1, roof: 'flat' };
    const sh = homeShape(bd);
    if (sh.design === design && sh.m === mirror) return s;
  }
  throw new Error(`No seed for ${kind}/${design}/m=${mirror}`);
}

/** Checks that triangles have non-degenerate outward CCW winding and roofs face upward. @param {number[]} pos @param {number} topY @param {string} label */
function checkOutwardWinding(pos, topY, label) {
  let signedVol = 0;
  let badDegenerate = 0;
  const triCount = pos.length / 9;
  for (let t = 0; t < triCount; t++) {
    const i = t * 9;
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
    const bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5];
    const cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const area2 = Math.hypot(nx, ny, nz);
    if (area2 < 1e-7) { badDegenerate++; continue; }
    signedVol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    if (Math.abs(ny / area2) > 0.99 && Math.abs(ay - topY) < 0.01 && Math.abs(by - topY) < 0.01 && Math.abs(cy - topY) < 0.01 && area2 > 2.0) {
      assert.ok(ny > 0, `${label}: roof slab tri at y=${ay.toFixed(2)} faces downward`);
    }
  }
  assert.ok(signedVol > 0, `${label}: net signed volume ${signedVol.toFixed(2)} should be positive (outward CCW)`);
  assert.equal(badDegenerate, 0, `${label}: ${badDegenerate} degenerate triangles`);
}

/** @param {any} box @param {number} x @param {number} y @param {number} z */
function pointInBox(box, x, y, z, pad = 0) {
  return x >= box.x - box.hx - pad && x <= box.x + box.hx + pad
    && z >= box.z - box.hz - pad && z <= box.z + box.hz + pad
    && y >= box.y0 - pad && y <= box.y1 + pad;
}

test('HANBIT atlas has no overlaps, preserves JP/TALA/RYUMON rows, and uses only HANBIT_TEXT Hangul', () => {
  const taken = new Map();
  const rects = [
    ...Object.entries(STRIPS).map(([n, [y, h]]) => [n, 0, y, HOME_ATLAS.w, h]),
    ...Object.entries(TILES).map(([n, r]) => [n, r[0], r[1], r[2], r[3]]),
  ];
  for (const [name, x, y, width, height] of rects) {
    assert.ok(x >= 0 && y >= 0 && x + width <= HOME_ATLAS.w && y + height <= HOME_ATLAS.h, `${name} outside atlas`);
    for (let j = y; j < y + height; j++) {
      for (let i = x; i < x + width; i++) {
        const k = j * HOME_ATLAS.w + i;
        assert.ok(!taken.has(k), `${name} overlaps ${taken.get(k)}`);
        taken.set(k, name);
      }
    }
  }
  for (const t of [...HANBIT_SHOP_TILES, ...HANBIT_FLOOR_TILES]) assert.ok(t in TILES, `${t} missing from TILES`);
  for (const [name, [y]] of Object.entries(STRIPS)) {
    if (name.startsWith('hanbit')) assert.ok(y >= 1088, `${name} intrudes on earlier atlas region`);
    else if (!name.startsWith('hm')) assert.ok(y < 1088, `${name} moved into HANBIT region`);
  }
  const allowed = new Set([...HANBIT_TEXT]);
  for (const [name, text] of Object.entries(HANBIT_SIGN_TEXTS)) {
    for (const ch of text) {
      if (/[\u1100-\u11ff\uac00-\ud7a3]/.test(ch)) {
        assert.ok(allowed.has(ch), `Hangul "${ch}" in ${name} ("${text}") is not in HANBIT_TEXT`);
      }
    }
  }
});

test('all twelve HANBIT designs (both mirrors) stay finite, inside overhang, outward CCW, readable signs, and under triangle cap', () => {
  const signRects = [...HANBIT_SHOP_TILES, ...HANBIT_FLOOR_TILES].map((k) => [k, tileUv(k)]);
  for (const kind of ['sangga', 'villa']) {
    for (const design of HANBIT_DESIGNS[kind]) {
      for (const mirror of /** @type {(1 | -1)[]} */ ([1, -1])) {
        const seed = findSeed(kind, design, mirror);
        const w = kind === 'sangga' ? 11.5 : 11.5;
        const d = 10.5;
        const h = kind === 'sangga' ? 15 : 11.2;
        const bd = { kind, w, d, h, x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat' };
        const sh = homeShape(bd);
        bd.h = sh.top;
        const built = buildHanbit(bd);
        console.log(`HANBIT design ${kind}/${design}/m=${mirror}: ${built.tris} tris`);
        assert.ok(built.tris > 200 && built.tris <= MAX_TRIS, `${kind}/${design}/m=${mirror} tris=${built.tris} > ${MAX_TRIS}`);
        const hw = w / 2;
        const hd = d / 2;
        for (let i = 0; i < built.pos.length; i += 3) {
          const x = built.pos[i];
          const y = built.pos[i + 1];
          const z = built.pos[i + 2];
          assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${kind}/${design} non-finite vertex`);
          const lim = y < 4.5 - 1e-4 ? OVERHANG_LOW : OVERHANG_HIGH;
          assert.ok(Math.abs(x) <= hw + lim + 1e-3, `${kind}/${design}/m=${mirror} x=${x.toFixed(3)} exceeds hw=${hw}+${lim}`);
          assert.ok(Math.abs(z) <= hd + lim + 1e-3, `${kind}/${design}/m=${mirror} z=${z.toFixed(3)} exceeds hd=${hd}+${lim}`);
        }
        checkOutwardWinding(built.pos, sh.top, `${kind}/${design}/m=${mirror}`);
        const boxes = homeBoxes(bd);
        assert.equal(boxes.length, Object.keys(sh.vols).length);
        for (const v of Object.values(sh.vols)) {
          const bx = boxes.find((q) => Math.abs((q.y0 - bd.y) - v.y0) < 0.05 && Math.abs((q.y1 - bd.y) - v.y1) < 0.05 && Math.abs(q.hx - (v.x1 - v.x0) / 2) < 0.05);
          assert.ok(bx, `${kind}/${design}/m=${mirror} missing homeBox for vol`);
        }
        if (kind === 'sangga') {
          let sawSign = 0;
          for (let i = 0; i < built.pos.length; i += 9) {
            const ui = (i / 3) * 2;
            const u0 = built.uv[ui], v0 = built.uv[ui + 1];
            const u1 = built.uv[ui + 2], v1 = built.uv[ui + 3];
            const u2 = built.uv[ui + 4], v2 = built.uv[ui + 5];
            const um = (u0 + u1 + u2) / 3;
            const vm = (v0 + v1 + v2) / 3;
            const hit = signRects.find(([, [a, b, c, dd]]) => um >= a && um <= c && vm >= b && vm <= dd);
            if (!hit) continue;
            sawSign++;
            const [px0, px1, px2] = [0, 3, 6].map((k) => built.pos[i + k]);
            const y0 = built.pos[i + 1], y1 = built.pos[i + 4], y2 = built.pos[i + 7];
            const [z0, z1, z2] = [2, 5, 8].map((k) => built.pos[i + k]);
            const nx = (y1 - y0) * (z2 - z0) - (z1 - z0) * (y2 - y0);
            const ny = (z1 - z0) * (px2 - px0) - (px1 - px0) * (z2 - z0);
            const nz = (px1 - px0) * (y2 - y0) - (y1 - y0) * (px2 - px0);
            const len = Math.hypot(nx, ny, nz) || 1;
            // At the front or on a side, and there its left is at the left of who reads it.
            assert.ok(nz / len > 0.9 || Math.abs(nx) / len > 0.9, `${kind}/${design}/m=${mirror} sign ${hit[0]} faces neither the street nor a side`);
            const [x0, x1, x2] = [[px0, z0], [px1, z1], [px2, z2]].map(([x, z]) => (x * nz - z * nx) / len);
            const dxu = (x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0);
            const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
            if (Math.abs(det) > 1e-8) {
              assert.ok(dxu / det > 0, `${kind}/${design}/m=${mirror} sign ${hit[0]} is mirrored horizontally`);
              const dyv = (u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0);
              assert.ok(dyv / det > 0, `${kind}/${design}/m=${mirror} sign ${hit[0]} is upside down`);
            }
          }
          assert.ok(sawSign >= 2, `${kind}/${design}/m=${mirror} expected front sign quads`);
        }
        if (kind === 'villa') {
          assert.ok(sh.bay, `${kind}/${design} must expose bay`);
          const bayW = Math.abs(sh.bay.x1 - sh.bay.x0);
          const bayD = d / 2 - sh.bay.z;
          assert.ok(bayW >= 2.2, `${kind}/${design} bay too narrow (${bayW.toFixed(2)})`);
          assert.ok(bayD >= 4.0, `${kind}/${design} bay too shallow (${bayD.toFixed(2)})`);
          const midX = sh.m * (sh.bay.x0 + sh.bay.x1) / 2;
          const midZ = sh.bay.z + 2.1;
          for (const bx of boxes) {
            for (const dx of [-0.75, 0, 0.75]) {
              for (const dz of [-1.7, 0, 1.7]) {
                for (const dy of [0.2, 1.0, 1.85]) {
                  assert.equal(pointInBox(bx, midX + dx, dy, midZ + dz, -0.02), false, `${kind}/${design}/m=${mirror} car collides with solid vol`);
                }
              }
            }
          }
        }
      }
    }
  }
});

test('HANBIT houses placed on Kuroshio cover every design, stay inside polygon and triangle averages, and fill villa parked cars', () => {
  const hanbit = QUARTERS.find((q) => q.id === 'hanbit');
  assert.ok(hanbit, 'hanbit quarter missing');
  const houses = world.buildings.filter(isHanbitHome);
  assert.ok(houses.length >= 40, `expected >= 40 HANBIT houses, got ${houses.length}`);
  const sangga = houses.filter((b) => b.kind === 'sangga');
  const villa = houses.filter((b) => b.kind === 'villa');
  assert.ok(sangga.length >= 10 && villa.length >= 10, `sangga=${sangga.length} villa=${villa.length}`);

  const sDesigns = new Set();
  const vDesigns = new Set();
  let sumTris = 0;
  let maxTris = 0;
  let parkedCount = 0;

  for (const b of houses) {
    assert.ok(isHome(b) && !isTalaHome(b) && !isTangHome(b));
    assert.ok(inPolygon(hanbit.polygon, b.x, b.z) || cityStyle(b.x, b.z) === 'hanbit');
    assert.equal(homeLights(b).length, 1);
    const sh = homeShape(b);
    if (b.kind === 'sangga') sDesigns.add(sh.design);
    else vDesigns.add(sh.design);
    if (b.plot?.cars?.length) {
      parkedCount += b.plot.cars.length;
      assert.equal(b.plot.walls.length, 0, 'HANBIT must not get Japanese plot walls');
      assert.equal(b.plot.things.length, 0, 'HANBIT must not get Japanese plot things');
    }
    const built = buildHanbit({ ...b, x: 0, y: 0, z: 0, yaw: 0 });
    sumTris += built.tris;
    maxTris = Math.max(maxTris, built.tris);
    assert.ok(built.tris <= MAX_TRIS, `${b.kind}/${sh.design} tris=${built.tris} > ${MAX_TRIS}`);
  }
  const avg = sumTris / houses.length;
  console.log(`HANBIT placed: ${houses.length} (sangga=${sangga.length}, villa=${villa.length}), villa parked=${parkedCount}, avgTris=${avg.toFixed(1)}, maxTris=${maxTris}`);
  assert.ok(avg <= AVG_TRIS, `HANBIT avg tris ${avg.toFixed(1)} > ${AVG_TRIS}`);
  assert.ok(parkedCount > 0, 'expected parked cars under villas');
  for (const d of HANBIT_DESIGNS.sangga) assert.ok(sDesigns.has(d), `missing placed sangga design ${d}`);
  for (const d of HANBIT_DESIGNS.villa) assert.ok(vDesigns.has(d), `missing placed villa design ${d}`);
});

test('the posts before a house of shops are solid, and under a house on posts a car still fits', () => {
  for (const [kind, solid] of [['sangga', true], ['villa', false]]) {
    for (const design of HANBIT_DESIGNS[kind]) {
      const bd = { kind, w: 11.5, d: 10.5, h: 15, x: 0, y: 0, z: 0, yaw: 0, seed: findSeed(kind, design, 1), sign: -1, roof: 'flat' };
      const front = Math.max(...homeBoxes(bd).filter((b) => b.y0 < 1).map((b) => b.z + b.hz));
      assert.equal(front > bd.d / 2 - 0.3, solid, `${kind}/${design} is solid up to ${front.toFixed(2)} of ${bd.d / 2}`);
    }
  }
});
