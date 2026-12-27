import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, QUARTERS, cityStyle, placeTala } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { inPolygon } = await import('../src/world/citygen.js');
const { zoneAt } = await import('../src/world/zones.js');
const { makeRng } = await import('../src/core/rng.js');
const { hidesLot } = await import('../src/world/lots.js');
const { banderitas, church, court, laundry, GATE_CLEAR, GATE_HEIGHT, RYUMON_GATE_TEXT, RYUMON_SIDE_SIGNS, gate, lanterns } = await import('../src/world/street-life.js');
const { TANG_DESIGNS, TANG_SIGNS, homeBoxes, homeLights, homeShape, isHome, isTalaHome, isTangHome } = await import('../src/world/homes.js');
const { addHome } = await import('../src/world/build-homes.js');
const { HOME_ATLAS, STRIPS, TILES, TANG_SIGN_TEXTS, WALL_SIGN_TEXTS, tileUv } = await import('../src/render/home-atlas.js');
const { MeshBuilder } = await import('../src/render/builder.js');
const { buildTemple } = await import('../src/world/build-temple.js');
const { Firecrackers, FIRECRACKER_RULES } = await import('../src/race/firecrackers.js');
const { placeBuildings } = await import('../src/world/buildings.js');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const w = scatterWorld(g, { models });

function mPlusRanges() {
  const css = readFileSync(new URL('../assets/fonts/fonts.css', import.meta.url), 'utf8');
  /** @type {[number, number][]} */
  const ranges = [];
  for (const block of css.split('}')) {
    if (!block.includes('M PLUS 1p')) continue;
    const m = block.match(/unicode-range:\s*([^;]+);/i);
    if (!m) continue;
    for (const part of m[1].split(',')) {
      const s = part.trim().replace(/^U\+/i, '');
      if (s.includes('-')) {
        const [a, b] = s.split('-');
        ranges.push([parseInt(a, 16), parseInt(b, 16)]);
      } else {
        const cp = parseInt(s, 16);
        ranges.push([cp, cp]);
      }
    }
  }
  return ranges;
}

function hasChar(ranges, ch) {
  const cp = ch.codePointAt(0);
  return ranges.some(([a, b]) => cp >= a && cp <= b);
}

function referencePlaceTala(ground, buildings) {
  const EVERY = { flags: 14, wash: 19, stall: 17, odds: 9 };
  const ODDS = ['crate', 'chair', 'trash', 'barrel', 'table', 'chair', 'crate', 'bamboo', 'tin'];
  const CROSSING = 11;
  const life = [];
  const clutter = [];
  const roads = ground.roads.roads.filter((r) => r.def.tight && r.surface !== 'wood');
  const rng = makeRng(0x7a1a);
  const homes = buildings.filter(isTalaHome);
  const homeBy = (x, z, r) => homes.some((b) => Math.hypot(b.x - x, b.z - z) < r);
  const crossing = (road, x, z) => ground.roads.roads.some((o) => {
    if (o === road) return false;
    const h = o.path.nearest(x, z);
    return Math.hypot(h.x - x, h.z - z) < o.hw + CROSSING;
  });
  const byLot = (x, z) => ground.lots.some((l) => {
    const [dx, dz] = [x - l.cx, z - l.cz];
    if (l.lot.kind === 'garage') return Math.hypot(dx, dz) < 50;
    return hidesLot([l], x, z) || (Math.abs(dx * l.ux + dz * l.uz) < l.hw + 2 && Math.abs(dx * l.vx + dz * l.vz) < l.hd + 2);
  });
  const tala = QUARTERS.find((q) => q.id === 'tala');
  const [hill, field] = [tala.keep[0], tala.keep[1]];
  const avenue = ground.roads.byId.get('tala-ave');
  const facing = (x, z) => {
    const h = avenue.path.nearest(x, z);
    return Math.atan2(h.x - x, h.z - z);
  };
  const level = (x, z, r) => Math.max(...[[0, 0], [r, r], [r, -r], [-r, r], [-r, -r]].map(([dx, dz]) => ground.hf.at(x + dx, z + dz)));
  life.push(church({ x: hill[0], y: level(hill[0], hill[1], 3), z: hill[1], yaw: facing(hill[0], hill[1]), seed: 71 }));
  life.push(court({ x: field[0], y: level(field[0], field[1], 5), z: field[1], yaw: facing(field[0], field[1]) + Math.PI / 2, seed: 72 }));
  for (const road of roads) {
    const wide = !road.def.alley;
    const p = road.path;
    for (let s = 12, i = 0; s < p.length - 12; s += wide ? EVERY.flags : EVERY.wash, i++) {
      const q = p.sample(s);
      if (crossing(road, q.x, q.z) || byLot(q.x, q.z)) continue;
      const place = { x: q.x, y: road.heightAt(s), z: q.z, yaw: Math.atan2(q.tx, q.tz), hw: road.hw, seed: 100 + i * 7 + road.index };
      if (wide) life.push(banderitas(place));
      else if (homeBy(q.x + q.tz * 7, q.z - q.tx * 7, 5) && homeBy(q.x - q.tz * 7, q.z + q.tx * 7, 5)) life.push(laundry(place));
    }
    for (const side of [1, -1]) {
      for (let s = 9 + rng.range(0, 6); s < p.length - 9; s += (wide ? EVERY.stall : EVERY.odds) * rng.range(0.8, 1.5)) {
        const q = p.sample(s);
        const d = side * (road.hw - (wide ? 0.75 : 0.35));
        const [x, z] = [q.x + q.tz * d, q.z - q.tx * d];
        if (crossing(road, x, z) || byLot(x, z)) continue;
        const kind = wide ? (rng.chance(0.55) ? 'stall' : rng.chance(0.5) ? 'cart' : 'neon') : rng.pick(ODDS);
        clutter.push({ kind, x, y: road.heightAt(s), z, yaw: Math.atan2(-q.tz * side, q.tx * side) + rng.range(-0.2, 0.2) });
      }
    }
  }
  return { life, clutter };
}

function countByKind(arr) {
  const out = {};
  for (const x of arr) out[x.kind] = (out[x.kind] || 0) + 1;
  return out;
}

function houseTris(b) {
  const base = new MeshBuilder();
  const fine = new MeshBuilder();
  addHome(base, fine, b);
  return {
    tris: ((base.parts.get('home')?.pos.length ?? 0) + (fine.parts.get('home')?.pos.length ?? 0)) / 9,
    keys: [...base.parts.keys(), ...fine.parts.keys()],
    pos: [...(base.parts.get('home')?.pos ?? []), ...(fine.parts.get('home')?.pos ?? [])],
    uv: [...(base.parts.get('home')?.uv ?? []), ...(fine.parts.get('home')?.uv ?? [])],
  };
}

function talaChecksum(buildings) {
  let count = 0;
  let hash = 2166136261;
  const mix = (n) => {
    const v = Math.round(n * 100);
    hash = Math.imul(hash ^ (v & 0xffffffff), 16777619) >>> 0;
  };
  for (const b of buildings) {
    if (!isTalaHome(b)) continue;
    count++;
    mix(b.x);
    mix(b.y);
    mix(b.z);
    mix(b.w);
    mix(b.d);
    mix(b.yaw * 100);
  }
  return { count, hash };
}

function footprintOverlap(a, b) {
  const proj = (bd, ux, uz) => {
    const c = Math.cos(bd.yaw);
    const s = Math.sin(bd.yaw);
    const mid = bd.x * ux + bd.z * uz;
    const r = Math.abs((bd.w / 2) * (c * ux - s * uz)) + Math.abs((bd.d / 2) * (s * ux + c * uz));
    return [mid - r, mid + r];
  };
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2) return false;
  for (const box of [a, b]) {
    const c = Math.cos(box.yaw);
    const s = Math.sin(box.yaw);
    for (const [ux, uz] of [[c, -s], [s, c]]) {
      const pa = proj(a, ux, uz);
      const pb = proj(b, ux, uz);
      if (pa[1] <= pb[0] + 0.001 || pb[1] <= pa[0] + 0.001) return false;
    }
  }
  return true;
}

test('QUARTERS lists only tala and ryumon, both found by id, with ryumon zone and keep', () => {
  const ids = QUARTERS.map((q) => q.id);
  assert.ok(ids.includes('tala') && ids.includes('ryumon'));
  assert.ok(!ids.includes('hanbit') && !ids.includes('hanamachi'));
  const ryu = QUARTERS.find((q) => q.id === 'ryumon');
  assert.ok(ryu.keep.length >= 1);
  const [kx, kz] = ryu.keep[0];
  assert.ok(inPolygon(ryu.polygon, kx, kz));
  const z = zoneAt(kx, kz);
  assert.equal(z?.id, 'ryumon');
  assert.equal(z?.name, 'RYUMON');
  assert.equal(z?.jp, '龍門街');
  assert.equal(cityStyle(kx, kz), 'ryumon');
});

test('TALA houses, street life and clutter stay identical after placeQuarter refactor', () => {
  const talaHomes = w.buildings.filter(isTalaHome);
  assert.ok(talaHomes.length > 450);
  const ref = referencePlaceTala(g, w.buildings);
  const into = { circles: [], boxes: [], solidBoxes: [], lights: [] };
  const got = placeTala(g, w.buildings, into);
  assert.equal(got.life.length, ref.life.length);
  assert.equal(got.clutter.length, ref.clutter.length);
  assert.deepEqual(countByKind(got.life), countByKind(ref.life));
  assert.deepEqual(countByKind(got.clutter), countByKind(ref.clutter));
  for (let i = 0; i < ref.life.length; i++) {
    assert.equal(got.life[i].kind, ref.life[i].kind);
    assert.ok(Math.abs(got.life[i].x - ref.life[i].x) < 1e-6);
    assert.ok(Math.abs(got.life[i].z - ref.life[i].z) < 1e-6);
  }
  for (let i = 0; i < ref.clutter.length; i++) {
    assert.equal(got.clutter[i].kind, ref.clutter[i].kind);
    assert.ok(Math.abs(got.clutter[i].x - ref.clutter[i].x) < 1e-6);
    assert.ok(Math.abs(got.clutter[i].z - ref.clutter[i].z) < 1e-6);
  }
});

test('RYUMON has at least 90 tang houses along its streets, none on roads or overlapping, every design used', () => {
  const ryu = QUARTERS.find((q) => q.id === 'ryumon');
  const tang = w.buildings.filter(isTangHome);
  assert.ok(tang.length >= 90, `only ${tang.length} tang houses`);
  const designs = new Set();
  for (const b of tang) {
    assert.ok(isHome(b) && !isTalaHome(b));
    assert.ok(b.w >= 6 && b.w <= 9.01, `width ${b.w}`);
    assert.ok(inPolygon(ryu.polygon, b.x, b.z) || cityStyle(b.x, b.z) === 'ryumon');
    const s = homeShape(b);
    designs.add(s.design);
    assert.equal(homeBoxes(b).length, Object.keys(s.vols).length);
    assert.ok(homeBoxes(b).some((q) => (q.x - b.x) * Math.sin(b.yaw) + (q.z - b.z) * Math.cos(b.yaw) + q.hz > b.d / 2 - 0.1), 'its pillars are not solid');
    assert.equal(homeLights(b).length, 1);
    const c = Math.cos(b.yaw);
    const sn = Math.sin(b.yaw);
    for (const [u, v] of [[0, 0], [-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [-b.w / 2, b.d / 2], [b.w / 2, b.d / 2]]) {
      const wx = b.x + u * c + v * sn;
      const wz = b.z - u * sn + v * c;
      assert.equal(g.roads.carriageway(wx, wz, 0.05, b.y), false, `tang at ${b.x.toFixed(1)},${b.z.toFixed(1)} sits on road`);
    }
  }
  for (const d of TANG_DESIGNS.tang) assert.ok(designs.has(d), `missing design ${d}`);
  for (let i = 0; i < tang.length; i++) {
    for (let j = i + 1; j < tang.length; j++) {
      assert.equal(footprintOverlap(tang[i], tang[j]), false, `tang ${i} overlaps tang ${j}`);
    }
  }
});

test('RYUMON gates stand at 3 or 4 entries, 9 m tall, >= 5.5 m clear, posts off every lane', () => {
  const ryu = QUARTERS.find((q) => q.id === 'ryumon');
  const gates = w.harbors.streetLife.filter((l) => l.kind === 'gate');
  assert.ok(gates.length >= 3 && gates.length <= 4, `gate count=${gates.length}`);
  assert.ok(GATE_HEIGHT >= 8.8 && GATE_HEIGHT <= 9.2);
  assert.ok(GATE_CLEAR >= 5.5);
  for (const gt of gates) {
    assert.ok(inPolygon(ryu.polygon, gt.x, gt.z));
    assert.equal(gt.circles.length, 4, 'paifang needs 4 solid post circles');
    for (const c of gt.circles) {
      assert.equal(g.roads.carriageway(c.x, c.z, 0.2, gt.y), false, `gate post at ${c.x.toFixed(1)},${c.z.toFixed(1)} blocks a lane`);
    }
    let maxY = 0;
    for (const sh of gt.shapes) {
      if (sh.type === 'box' && sh.y !== undefined && sh.sy !== undefined) {
        maxY = Math.max(maxY, sh.y + sh.sy / 2);
      }
      if (sh.type === 'quad' && sh.a && sh.b && sh.c && sh.d) {
        for (const v of [sh.a, sh.b, sh.c, sh.d]) maxY = Math.max(maxY, v[1]);
      }
    }
    assert.ok(maxY >= 8.5 && maxY <= 9.9, `gate height=${maxY.toFixed(2)}`);
  }
  const refGate = gate({ x: 0, y: 0, z: 0, yaw: 0, hw: 6, seed: 1 });
  assert.equal(refGate.circles.length, 4);
  for (const sh of refGate.shapes) {
    if (sh.type === 'box' && Math.abs(sh.x ?? 0) < 5.9 && sh.y !== undefined && sh.sy !== undefined) {
      assert.ok(sh.y - sh.sy / 2 >= 5.5, `gate beam dips below 5.5 m: ${(sh.y - sh.sy / 2).toFixed(2)}`);
    }
  }
});

test('RYUMON lantern strings emit one pool light every third lantern, plus stacked sidewalk signs', () => {
  const strings = w.harbors.streetLife.filter((l) => l.kind === 'lanterns');
  const signPosts = w.harbors.streetLife.filter((l) => l.kind === 'signs');
  assert.ok(strings.length >= 10, `only ${strings.length} lantern strings`);
  assert.ok(signPosts.length >= 6, `only ${signPosts.length} sign posts`);
  for (const st of strings) {
    const lanternCount = st.shapes.filter((s) => s.type === 'sphere').length;
    assert.ok(lanternCount >= 6);
    assert.equal(st.lights.length, Math.floor((lanternCount + 1) / 3), `lanterns=${lanternCount}, lights=${st.lights.length}`);
  }
  const sample = lanterns({ x: 0, y: 0, z: 0, hw: 6, seed: 5 });
  const n = sample.shapes.filter((s) => s.type === 'sphere').length;
  assert.equal(sample.lights.length, Math.floor((n + 1) / 3));
});

test('every tang design stays inside 2x a TALA house triangle average and lot bounds', () => {
  const talaHomes = w.buildings.filter(isTalaHome);
  let talaSum = 0;
  for (const b of talaHomes) talaSum += houseTris(b).tris;
  const talaAvg = talaSum / talaHomes.length;
  const limit = talaAvg * 2.0;

  for (const design of TANG_DESIGNS.tang) {
    for (const mirror of [0, 1]) {
      let seed = 10 + mirror;
      while (homeShape({ kind: 'tang', w: 7.4, d: 9.6, h: 9, x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat' }).design !== design) seed += 2;
      const b = { kind: 'tang', w: 7.4, d: 9.6, h: 9, x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat', corner: /** @type {[boolean, boolean]} */ ([false, false]) };
      b.h = homeShape(b).top;
      const built = houseTris(b);
      assert.ok(built.keys.every((k) => k === 'home'));
      assert.ok(built.tris > 120 && built.tris <= limit, `${design} tris=${built.tris} > 2x talaAvg (${limit.toFixed(1)})`);
      for (let i = 0; i < built.pos.length; i += 3) {
        assert.ok(Math.abs(built.pos[i]) <= b.w / 2 + 1e-3, `${design} x=${built.pos[i]}`);
        assert.ok(Math.abs(built.pos[i + 2]) <= b.d / 2 + 1e-3, `${design} z=${built.pos[i + 2]}`);
      }
    }
  }
});

test('TALA houses stay identical when RYUMON is removed from QUARTERS', () => {
  const withRyu = talaChecksum(placeBuildings(g, [], [], [[1, 1, 1]]));
  const idx = QUARTERS.findIndex((q) => q.id === 'ryumon');
  assert.ok(idx >= 0);
  const [removed] = QUARTERS.splice(idx, 1);
  let withoutRyu;
  try {
    withoutRyu = talaChecksum(placeBuildings(g, [], [], [[1, 1, 1]]));
  } finally {
    QUARTERS.splice(idx, 0, removed);
  }
  assert.equal(withRyu.count, withoutRyu.count);
  assert.equal(withRyu.hash, withoutRyu.hash);
});

test('every tang side and back has windows and corner houses are detected in RYUMON', () => {
  const winRanges = ['tangWinDark', 'tangWinWarm', 'tangWinShut'].map((k) => tileUv(k));
  const isWinUv = (u, v) => winRanges.some(([u0, v0, u1, v1]) => u >= u0 - 1e-4 && u <= u1 + 1e-4 && v >= v0 - 1e-4 && v <= v1 + 1e-4);
  for (const design of TANG_DESIGNS.tang) {
    let seed = 10;
    while (homeShape({ kind: 'tang', w: 7.4, d: 9.6, h: 9, x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat' }).design !== design) seed += 1;
    for (const corner of /** @type {[boolean, boolean][]} */ ([[false, false], [true, false], [false, true]])) {
      const b = { kind: 'tang', w: 7.4, d: 9.6, h: 9, x: 0, y: 0, z: 0, yaw: 0, seed, sign: -1, roof: 'flat', corner };
      b.h = homeShape(b).top;
      const built = houseTris(b);
      let left = false;
      let right = false;
      let back = false;
      for (let i = 0; i < built.pos.length; i += 9) {
        const u = (built.uv[(i / 3) * 2] + built.uv[(i / 3 + 1) * 2] + built.uv[(i / 3 + 2) * 2]) / 3;
        const v = (built.uv[(i / 3) * 2 + 1] + built.uv[(i / 3 + 1) * 2 + 1] + built.uv[(i / 3 + 2) * 2 + 1]) / 3;
        if (!isWinUv(u, v)) continue;
        const x0 = built.pos[i];
        const x1 = built.pos[i + 3];
        const x2 = built.pos[i + 6];
        const z0 = built.pos[i + 2];
        const z1 = built.pos[i + 5];
        const z2 = built.pos[i + 8];
        if (Math.abs(x0 - x1) < 0.01 && Math.abs(x1 - x2) < 0.01) {
          if (x0 < -b.w * 0.35) left = true;
          if (x0 > b.w * 0.35) right = true;
        }
        if (Math.abs(z0 - z1) < 0.01 && Math.abs(z1 - z2) < 0.01 && z0 < -b.d * 0.35) back = true;
      }
      assert.ok(left && right && back, `${design} corner=${corner} missing window face (L=${left} R=${right} B=${back})`);
    }
  }
  const tang = w.buildings.filter(isTangHome);
  assert.ok(tang.some((b) => b.corner?.[0] || b.corner?.[1]), 'no corner tang houses found');
});

test('RYUMON western edge sits at -2742 and oldtown-b19 has tang houses on both sides', () => {
  const ryu = QUARTERS.find((q) => q.id === 'ryumon');
  const minX = Math.min(...ryu.polygon.map((p) => p[0]));
  assert.equal(minX, -2742);
  assert.equal(zoneAt(-2720, 2480)?.id, 'ryumon');
  const road = g.roads.byId.get('oldtown-b19');
  assert.ok(road, 'oldtown-b19 missing');
  let posSide = 0;
  let negSide = 0;
  for (const b of w.buildings.filter(isTangHome)) {
    const h = road.path.nearest(b.x, b.z);
    if (Math.hypot(h.x - b.x, h.z - b.z) > road.hw + 22) continue;
    const q = road.path.sample(h.s);
    const side = (b.x - q.x) * q.tz - (b.z - q.z) * q.tx;
    if (side > 0) posSide++;
    else negSide++;
  }
  assert.ok(posSide > 0 && negSide > 0, `oldtown-b19 sides pos=${posSide} neg=${negSide}`);
});

test('RYUMON temple fits inside keep disc (-2618, 2481) r 18, clear of roads, solid, <= 14000 tris', () => {
  const temple = w.harbors.temple;
  assert.ok(temple, 'temple missing');
  assert.equal(temple.x, -2618);
  assert.equal(temple.z, 2481);
  assert.ok(temple.radius <= 18);
  assert.ok(temple.boxes.length >= 1 && temple.circles.length >= 30);
  assert.ok(temple.boxes.some((b) => b.hx >= 8.3 && b.hz >= 6), 'its terrace is not solid');
  const built = buildTemple(temple, null);
  assert.ok(built.triangles > 1000 && built.triangles <= 14000, `temple triangles=${built.triangles}`);
  for (const child of built.group.children) {
    const pos = /** @type {any} */ (child).geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      const d = Math.hypot(pos[i] - temple.x, pos[i + 2] - temple.z);
      assert.ok(d <= 18.01, `temple vertex outside disc r=${d.toFixed(2)}`);
      assert.equal(g.roads.carriageway(pos[i], pos[i + 2], 0.05, temple.y), false, `temple vertex on road at ${pos[i].toFixed(1)},${pos[i + 2].toFixed(1)}`);
    }
  }
});

test('firecrackers pure rule: set off once, sight blocked 7 s in 14 m disc, back after 300 m', () => {
  const fc = new Firecrackers([{ id: 0, x: 10, y: 2, z: 20, yaw: 0, hw: 5 }]);
  assert.equal(fc.stateOf(0), 'hung');
  assert.equal(fc.blocksAt(10, 20, 3), false);
  assert.equal(fc.trigger(0), true);
  assert.equal(fc.trigger(0), false);
  assert.equal(fc.stateOf(0), 'burning');
  assert.equal(fc.blocksAt(10 + FIRECRACKER_RULES.smokeRadius - 0.5, 20, 3), true);
  assert.equal(fc.blocksAt(10 + FIRECRACKER_RULES.smokeRadius + 0.5, 20, 3), false);
  assert.equal(fc.blocksLine({ x: -10, y: 3, z: 20 }, { x: 30, y: 3, z: 20 }), true);
  fc.step(3.1, { x: 10, z: 20 });
  assert.equal(fc.stateOf(0), 'smoking');
  assert.equal(fc.blocksAt(10, 20, 3), true);
  fc.step(4.0, { x: 10, z: 20 });
  assert.equal(fc.stateOf(0), 'spent');
  assert.equal(fc.blocksAt(10, 20, 3), false);
  fc.step(0.1, { x: 200, z: 20 });
  assert.equal(fc.stateOf(0), 'spent');
  fc.step(0.1, { x: 320, z: 20 });
  assert.equal(fc.stateOf(0), 'hung');
  assert.equal(fc.trigger(0), true);
  fc.step(0.1, { x: 320, z: 20 });
  assert.equal(fc.trigger(0), false, 'hung up again under the car that set it off');
});

test('RYUMON places 4 firecracker strings with 1 matching clutter shape each, away from crossings and gates', () => {
  const ryu = QUARTERS.find((q) => q.id === 'ryumon');
  const fcData = w.harbors.firecrackers;
  const fcLife = w.harbors.streetLife.filter((l) => l.kind === 'firecrackers');
  const fcClutter = w.harbors.clutter.filter((c) => c.kind === 'firecrackers');
  const gates = w.harbors.streetLife.filter((l) => l.kind === 'gate');
  assert.equal(fcData.length, 4);
  assert.equal(fcLife.length, 4);
  assert.equal(fcClutter.length, 4);
  for (const fc of fcData) {
    assert.ok(inPolygon(ryu.polygon, fc.x, fc.z));
    for (const gt of gates) assert.ok(Math.hypot(gt.x - fc.x, gt.z - fc.z) >= 22, 'firecracker too close to gate');
    assert.ok(fcClutter.some((c) => Math.hypot(c.x - fc.x, c.z - fc.z) < 0.1), 'missing matching clutter shape');
  }
});

test('every RYUMON sign text uses only characters covered by M PLUS 1p in assets/fonts/fonts.css', () => {
  const ranges = mPlusRanges();
  assert.ok(ranges.length > 0);
  const allTexts = [
    RYUMON_GATE_TEXT,
    ...Object.values(TANG_SIGN_TEXTS),
    ...Object.values(WALL_SIGN_TEXTS),
    ...RYUMON_SIDE_SIGNS,
  ];
  for (const text of allTexts) {
    for (const ch of text) {
      assert.ok(hasChar(ranges, ch), `character ${ch} (U+${ch.codePointAt(0).toString(16)}) in "${text}" missing from M PLUS 1p`);
    }
  }
});

test('home atlas has no overlaps and keeps JP and TALA regions in place', () => {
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
  for (const sign of TANG_SIGNS) assert.ok(sign in TILES, `${sign} missing from TILES`);
  assert.ok(STRIPS.greenTile[0] >= 768);
  assert.ok(STRIPS.goldTile[0] >= 768);
  assert.ok(STRIPS.redLattice[0] >= 768);
  assert.ok(STRIPS.redPlaster[0] >= 768);
});
