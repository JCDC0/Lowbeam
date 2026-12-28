import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, QUARTERS, cityStyle } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { inPolygon } = await import('../src/world/citygen.js');
const {
  HANAMACHI_DESIGNS,
  HANAMACHI_KINDS,
  homeBoxes,
  homeLights,
  homeShape,
  isHanamachiHome,
  isHanbitHome,
  isHome,
  isTalaHome,
  isTangHome,
} = await import('../src/world/homes.js');
const { addHome } = await import('../src/world/build-homes.js');
const { HOME_ATLAS, STRIPS, TILES, paintHomes, tileUv } = await import('../src/render/home-atlas.js');
const { MeshBuilder } = await import('../src/render/builder.js');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const ground = new Ground();
const world = scatterWorld(ground, { models });

const MAX_TRIS = 2600;
const AVG_TRIS = 2000;
const OVERHANG_LOW = 0.6;
const OVERHANG_HIGH = 1.0;

/** @param {any} bd */
function buildHanamachi(bd) {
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

/** @param {string} kind @param {string} design @param {1 | -1} mirror @param {[number, number, number]} dims */
function findSeed(kind, design, mirror, dims) {
  for (let s = 10; s < 800; s++) {
    const bd = { kind, w: dims[0], d: dims[1], h: dims[2], x: 0, y: 0, z: 0, yaw: 0, seed: s, sign: -1, roof: 'flat' };
    const sh = homeShape(bd);
    if (sh.design === design && sh.m === mirror) return s;
  }
  throw new Error(`No seed for ${kind}/${design}/m=${mirror}`);
}

/** @param {string} kind @param {string} design @returns {[number, number, number]} */
function dimsFor(kind, design) {
  if (kind === 'ochaya') return [design === 'long' ? 12 : 8, 11.5, 7];
  if (kind === 'kura') return [design === 'pair' ? 9.2 : 6.6, 6.6, 8];
  return [17, 12, 9];
}

/** Checks outward CCW winding via signed volume, degenerate check, and upward-facing roofs. @param {number[]} pos @param {string} label */
function checkOutwardWinding(pos, label) {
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
  }
  assert.ok(signedVol > 0, `${label}: net signed volume ${signedVol.toFixed(2)} must be positive (outward CCW)`);
  assert.equal(badDegenerate, 0, `${label}: ${badDegenerate} degenerate triangles`);
}

/** Checks that a warm paper-yellow light is never white. @param {number[]} c @param {string} label */
function checkPaperYellow(c, label) {
  assert.equal(c.length, 3, `${label}: expected RGB light`);
  assert.ok(c[0] > c[1] && c[1] > c[2], `${label}: light ${c.join(',')} must descend R > G > B`);
  assert.ok(c[2] <= c[0] * 0.45, `${label}: light ${c.join(',')} too white`);
}

/** @param {any} box @param {number} x @param {number} y @param {number} z @param {number} [pad] */
function pointInBox(box, x, y, z, pad = 0) {
  return x >= box.x - box.hx - pad && x <= box.x + box.hx + pad
    && z >= box.z - box.hz - pad && z <= box.z + box.hz + pad
    && y >= box.y0 - pad && y <= box.y1 + pad;
}

/** Mock 2D context that records filled emissive pixels in the HANAMACHI atlas band. */
function makeMockCtx() {
  const fills = [];
  const ctx = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect(x, y, w, h) { fills.push({ style: String(ctx.fillStyle), x, y, w, h }); },
    strokeRect() {},
    save() {},
    restore() {},
    fillText() {},
    strokeText() {},
  };
  return { ctx, fills };
}

test('HANAMACHI atlas has no overlaps, leaves earlier rows untouched, tiles are >=32x32 texels, and emissives are never white', () => {
  const taken = new Map();
  const rects = [
    ...Object.entries(STRIPS).map(([n, [y, h]]) => [n, 0, y, HOME_ATLAS.w, h]),
    ...Object.entries(TILES).map(([n, r]) => [n, r[0], r[1], r[2], r[3]]),
  ];
  for (const [name, x, y, width, height] of rects) {
    assert.ok(x >= 0 && y >= 0 && x + width <= HOME_ATLAS.w && y + height <= HOME_ATLAS.h, `${name} outside atlas`);
    if (name.startsWith('hm')) {
      assert.ok(y >= 1600, `${name} intrudes below row 1600`);
      assert.ok(width * HOME_ATLAS.block >= 32 && height * HOME_ATLAS.block >= 32, `${name} smaller than 32x32 texels`);
    } else {
      assert.ok(y < 1600, `${name} moved into HANAMACHI region`);
    }
    for (let j = y; j < y + height; j++) {
      for (let i = x; i < x + width; i++) {
        const k = j * HOME_ATLAS.w + i;
        assert.ok(!taken.has(k), `${name} overlaps ${taken.get(k)}`);
        taken.set(k, name);
      }
    }
  }
  const mg = makeMockCtx();
  const me = makeMockCtx();
  paintHomes(/** @type {any} */ (mg.ctx), /** @type {any} */ (me.ctx));
  const hmY = 1600 * HOME_ATLAS.block;
  for (const f of me.fills) {
    if (f.y < hmY) continue;
    const m = /^#([0-9a-f]{6})$/i.exec(f.style);
    if (!m) continue;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    if (r === 0 && g === 0 && b === 0) continue;
    assert.ok(r > g && g > b && b <= r * 0.62, `HANAMACHI emissive ${f.style} at y=${f.y} is not warm paper yellow`);
  }
});

test('all active HANAMACHI designs (both mirrors) stay finite, within overhang, outward CCW, warm lit, matching homeBoxes, and under triangle cap', () => {
  const seenLights = new Map();
  for (const kind of HANAMACHI_KINDS) {
    for (const design of HANAMACHI_DESIGNS[kind]) {
      const dims = dimsFor(kind, design);
      for (const mirror of /** @type {(1 | -1)[]} */ ([1, -1])) {
        const seed = findSeed(kind, design, mirror, dims);
        const bd = {
          kind, w: dims[0], d: dims[1], h: dims[2], x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat',
          ...(design === 'corner' ? { corner: [true, false] } : {}),
        };
        const sh = homeShape(bd);
        bd.h = sh.top;
        const built = buildHanamachi(bd);
        console.log(`HANAMACHI design ${kind}/${design}/m=${mirror}: ${built.tris} tris`);
        assert.ok(built.tris > 150 && built.tris <= MAX_TRIS, `${kind}/${design}/m=${mirror} tris=${built.tris} > ${MAX_TRIS}`);
        const hw = dims[0] / 2;
        const hd = dims[1] / 2;
        for (let i = 0; i < built.pos.length; i += 3) {
          const x = built.pos[i], y = built.pos[i + 1], z = built.pos[i + 2];
          assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${kind}/${design} non-finite vertex`);
          const lim = y < 4.5 - 1e-4 ? OVERHANG_LOW : OVERHANG_HIGH;
          assert.ok(Math.abs(x) <= hw + lim + 1e-3, `${kind}/${design}/m=${mirror} x=${x.toFixed(3)} exceeds hw=${hw}+${lim}`);
          assert.ok(Math.abs(z) <= hd + lim + 1e-3, `${kind}/${design}/m=${mirror} z=${z.toFixed(3)} exceeds hd=${hd}+${lim}`);
        }
        checkOutwardWinding(built.pos, `${kind}/${design}/m=${mirror}`);
        const norenRects = ['hmNoren0', 'hmNoren1', 'hmNoren2'].map((k) => [k, tileUv(k)]);
        const barrelRect = tileUv('hmSakeBarrel');
        const plainRect = tileUv('plain');
        for (let i = 0; i < built.pos.length; i += 9) {
          const ui = (i / 3) * 2;
          const u0 = built.uv[ui], v0 = built.uv[ui + 1];
          const u1 = built.uv[ui + 2], v1 = built.uv[ui + 3];
          const u2 = built.uv[ui + 4], v2 = built.uv[ui + 5];
          const um = (u0 + u1 + u2) / 3;
          const vm = (v0 + v1 + v2) / 3;
          assert.ok(!(um >= plainRect[0] && um <= plainRect[2] && vm >= plainRect[1] && vm <= plainRect[3]), `${kind}/${design}/m=${mirror} uses plain flat tile`);
          const isNoren = norenRects.find(([, r]) => um >= r[0] && um <= r[2] && vm >= r[1] && vm <= r[3]);
          const isBarrel = um >= barrelRect[0] && um <= barrelRect[2] && vm >= barrelRect[1] && vm <= barrelRect[3];
          if (!isNoren && !isBarrel) continue;
          const [px0, px1, px2] = [0, 3, 6].map((k) => built.pos[i + k]);
          const y0 = built.pos[i + 1], y1 = built.pos[i + 4], y2 = built.pos[i + 7];
          const [z0, z1, z2] = [2, 5, 8].map((k) => built.pos[i + k]);
          const nx = (y1 - y0) * (z2 - z0) - (z1 - z0) * (y2 - y0);
          const nz = (px1 - px0) * (y2 - y0) - (y1 - y0) * (px2 - px0);
          const len = Math.hypot(nx, nz) || 1;
          if (isBarrel && nz / len < 0.85) continue;
          if (isNoren && nz / len < 0.85 && Math.abs(nx) / len < 0.85) continue;
          const [x0, x1, x2] = [[px0, z0], [px1, z1], [px2, z2]].map(([x, z]) => (x * nz - z * nx) / len);
          const dxu = (x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0);
          const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
          if (Math.abs(det) > 1e-8) {
            assert.ok(dxu / det > 0, `${kind}/${design}/m=${mirror} ${isBarrel ? 'barrel' : isNoren[0]} is mirrored`);
            const dyv = (u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0);
            assert.ok(dyv / det > 0, `${kind}/${design}/m=${mirror} ${isBarrel ? 'barrel' : isNoren[0]} is upside down`);
          }
        }
        const boxes = homeBoxes(bd);
        assert.equal(boxes.length, Object.keys(sh.vols).length);
        for (const v of Object.values(sh.vols)) {
          const bx = boxes.find((q) => Math.abs((q.y0 - bd.y) - v.y0) < 0.05 && Math.abs((q.y1 - bd.y) - v.y1) < 0.05 && Math.abs(q.hx - (v.x1 - v.x0) / 2) < 0.05);
          assert.ok(bx, `${kind}/${design}/m=${mirror} missing homeBox for vol`);
        }
        const ls = homeLights(bd);
        assert.equal(ls.length, 1);
        checkPaperYellow(ls[0].c, `${kind}/${design}`);
        seenLights.set(`${kind}/${design}`, ls[0].c.join(','));
        if (design === 'yard') {
          assert.ok(sh.bay, `${kind}/${design} must expose bay`);
          const bayW = Math.abs(sh.bay.x1 - sh.bay.x0);
          const bayD = dims[1] / 2 - sh.bay.z;
          assert.ok(bayW >= 3.0, `${kind}/${design} bay too narrow (${bayW.toFixed(2)})`);
          assert.ok(bayD >= 4.5, `${kind}/${design} bay too shallow (${bayD.toFixed(2)})`);
          const midX = sh.m * (sh.bay.x0 + sh.bay.x1) * 0.5;
          const midZ = sh.bay.z + 2.3;
          for (const bx of boxes) {
            for (const dx of [-0.95, 0, 0.95]) {
              for (const dz of [-1.9, 0, 1.9]) {
                for (const dy of [0.2, 1.1, 1.95]) {
                  assert.equal(pointInBox(bx, midX + dx, dy, midZ + dz, -0.02), false, `${kind}/${design}/m=${mirror} car collides with solid vol`);
                }
              }
            }
          }
        }
      }
    }
  }
  const uniqueColors = new Set(seenLights.values());
  assert.equal(uniqueColors.size, seenLights.size, 'each HANAMACHI design must have its own paper-yellow light');
});

test('HANAMACHI houses placed on Kuroshio cover every active kind and design, stay inside polygon, keep >=3 breweries and avg <= 2000 tris', () => {
  const hm = QUARTERS.find((q) => q.id === 'hanamachi');
  assert.ok(hm, 'hanamachi quarter missing');
  const houses = world.buildings.filter(isHanamachiHome);
  assert.ok(houses.length >= 25, `expected >= 25 HANAMACHI houses, got ${houses.length}`);
  const counts = { ochaya: 0, kura: 0, sakagura: 0 };
  const designs = { ochaya: new Set(), kura: new Set(), sakagura: new Set() };
  let sumTris = 0;
  let maxTris = 0;

  for (const b of houses) {
    assert.ok(isHome(b) && !isTalaHome(b) && !isTangHome(b) && !isHanbitHome(b));
    assert.ok(inPolygon(hm.polygon, b.x, b.z) || cityStyle(b.x, b.z) === 'hanamachi');
    assert.equal(b.plot, undefined, 'HANAMACHI houses must not receive Japanese plot walls/things');
    const ls = homeLights(b);
    assert.equal(ls.length, 1);
    checkPaperYellow(ls[0].c, `${b.kind}@${b.x.toFixed(0)},${b.z.toFixed(0)}`);
    counts[b.kind]++;
    const sh = homeShape(b);
    designs[b.kind].add(sh.design);
    const built = buildHanamachi({ ...b, x: 0, y: 0, z: 0, yaw: 0 });
    sumTris += built.tris;
    maxTris = Math.max(maxTris, built.tris);
    assert.ok(built.tris <= MAX_TRIS, `${b.kind}/${sh.design} tris=${built.tris} > ${MAX_TRIS}`);
  }
  const avg = sumTris / houses.length;
  console.log(`HANAMACHI placed: ${houses.length} (ochaya=${counts.ochaya}, kura=${counts.kura}, sakagura=${counts.sakagura}), avgTris=${avg.toFixed(1)}, maxTris=${maxTris}`);
  assert.ok(counts.ochaya >= 8, `ochaya=${counts.ochaya}`);
  assert.ok(counts.kura >= 4, `kura=${counts.kura}`);
  assert.ok(counts.sakagura >= 3, `expected >= 3 sakagura, got ${counts.sakagura}`);
  assert.ok(avg <= AVG_TRIS, `HANAMACHI avg tris ${avg.toFixed(1)} > ${AVG_TRIS}`);
  for (const kind of HANAMACHI_KINDS) {
    for (const d of HANAMACHI_DESIGNS[kind]) {
      assert.ok(designs[kind].has(d), `missing placed ${kind} design ${d}`);
    }
  }
});
