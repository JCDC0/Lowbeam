import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { homeShape, isHome } = await import('../src/world/homes.js');
const { PLOT, placePlots } = await import('../src/world/plots.js');
const { STRIPS, TILES, HOME_ATLAS } = await import('../src/render/home-atlas.js');

const SIZES = /** @type {Record<string, number[]>} */ ({ house: [9.6, 9, 7], townhouse: [6, 9.5, 7.5], machiya: [7.6, 12, 7], walkup: [15.5, 10.5, 9], apartment: [24, 11, 15], block: [12, 11, 12] });
/** @param {string} kind @param {number} seed @param {any} [more] */
const lot = (kind, seed, more = {}) => ({ kind, w: SIZES[kind][0], d: SIZES[kind][1], h: SIZES[kind][2], x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat', ...more });

/** Flat ground 0.3 m over the floors, a sidewalk's outer edge at z = `walk`. @param {number} walk @returns {any} */
const flatGround = (walk) => ({
  hf: { at: () => 0.3 }, at: () => ({ h: 0.3 }), flats: [], lots: [],
  roads: {
    roads: [],
    influence: (/** @type {number} */ _x, /** @type {number} */ z, /** @type {number} */ reach, /** @type {any} */ out) => (out.edge = walk - z) < reach,
    carriageway: (/** @type {number} */ _x, /** @type {number} */ z, /** @type {number} */ margin) => z > walk + 2 - margin,
  },
});

test('every kind has at least four designs, both ways round, inside its lot, and keeps its design once its height is set', () => {
  for (const kind of Object.keys(SIZES)) {
    const seen = new Set();
    for (let seed = 0; seed < 400; seed++) {
      const b = lot(kind, seed);
      assert.ok(isHome(b));
      const s = homeShape(b);
      seen.add(`${s.design} ${s.m}`);
      for (const [name, v] of Object.entries(s.vols)) {
        const at = `${kind} ${s.design} ${name}`;
        assert.ok(v.x1 - v.x0 > 0.3 && v.z1 - v.z0 > 0.3 && v.y1 > v.y0, `${at} is nothing`);
        assert.ok(v.x0 >= -b.w / 2 - 1e-6 && v.x1 <= b.w / 2 + 1e-6 && v.z0 >= -b.d / 2 - 1e-6 && v.z1 <= b.d / 2 + 1e-6, `${at} leaves its lot`);
      }
      assert.ok(Math.abs(s.door.x) < b.w / 2, `${kind} ${s.design}: no wall for the door`);
      if (s.bay) assert.ok(!Object.values(s.vols).some((v) => v.y0 < 1 && v.z1 > s.bay.z + 0.01 && v.x0 < s.bay.x1 - 0.2 && v.x1 > s.bay.x0 + 0.2), `${kind} ${s.design}: a wall where the car stands`);
      const again = homeShape({ ...b, h: s.top });
      assert.ok(isHome({ ...b, h: s.top }));
      assert.deepEqual(again, s, `${kind} ${s.design} changes with its height`);
    }
    assert.ok(seen.size >= 8, `${kind}: ${[...seen]}`);
  }
  assert.ok(!isHome(lot('block', 1, { w: 20 })) && !isHome(lot('block', 1, { h: 30 })) && !isHome(/** @type {any} */ ({ kind: 'shop' })));
});

test('a plot reaches to the sidewalk and not onto it, leaves the door and the car\'s way open, and keeps off its neighbors', () => {
  let walls = 0;
  let cars = 0;
  for (const kind of Object.keys(SIZES)) for (let seed = 0; seed < 120; seed++) {
    const walk = SIZES[kind][1] / 2 + (seed % 3 === 0 ? 12 : 4);
    const [b, next] = [lot(kind, seed), lot(kind, seed + 7, { x: SIZES[kind][0] + 5 })];
    const boxes = [b, next].map((o) => ({ x: o.x, z: 0, hx: o.w / 2, hz: o.d / 2, yaw: 0, y0: 0, y1: 6 }));
    const post = { x: 1, z: walk - 0.8, r: 0.15 };
    placePlots(flatGround(walk), /** @type {any} */ ([b, next]), { circles: [post], boxes });
    const plot = /** @type {any} */ (b).plot;
    const s = homeShape(b);
    assert.ok(plot && Math.abs(b.d / 2 + plot.depth - walk) < 1.3, `${kind} ${seed}: ${plot?.depth} of ${walk - b.d / 2} m`);
    cars += plot.cars.length;
    for (const o of boxes.slice(2)) {
      walls++;
      assert.ok(o.z + o.hz <= walk - PLOT.walk + 0.3, `${kind} ${seed}: something on the sidewalk at ${o.z + o.hz}`);
      const door = s.m * s.door.x;
      if (Math.abs(o.x - door) < o.hx + 0.35 && o.z - o.hz > s.door.z && b.x === 0) assert.fail(`${kind} ${s.design} ${seed}: its door is walled up`);
      for (const h of boxes.slice(0, 2)) assert.ok(Math.abs(o.x - h.x) >= h.hx - 0.05 || Math.abs(o.z) >= h.hz - 0.8, `${kind} ${seed}: a wall in a house`);
      assert.ok(Math.hypot(Math.max(0, Math.abs(o.x - post.x) - o.hx), Math.max(0, Math.abs(o.z - post.z) - o.hz)) > post.r, `${kind} ${seed}: a wall round the street's post`);
    }
  }
  assert.ok(walls > 1000 && cars > 40, `${walls} walls, ${cars} cars`);
});

test('nothing in the houses\' picture lies over anything else', () => {
  const taken = new Map();
  const rects = [...Object.entries(STRIPS).map(([n, [y, h]]) => [n, 0, y, HOME_ATLAS.w, h]), ...Object.entries(TILES).map(([n, r]) => [n, ...r])];
  for (const [name, x, y, w, h] of /** @type {[string, number, number, number, number][]} */ (rects)) {
    assert.ok(x >= 0 && y >= 0 && x + w <= HOME_ATLAS.w && y + h <= HOME_ATLAS.h, `${name} leaves the picture`);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const k = j * HOME_ATLAS.w + i;
      assert.ok(!taken.has(k), `${name} lies over ${taken.get(k)}`);
      taken.set(k, name);
    }
  }
});
