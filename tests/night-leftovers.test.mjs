import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const { Ground, padDistance } = await import('../src/world/ground.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { scatterWorld, laybyPostPos, WARM_LED } = await import('../src/world/scatter.js');
const { placeDeadEndBoards } = await import('../src/world/highway.js');
const { placeSignals } = await import('../src/world/signals.js');
const { LANDMARK_MODELS, LOTS, WORLD_HALF } = await import('../src/world/layout.js');
const { POOL_CELL, POOL_PER_CELL, poolGrid } = await import('../src/render/pool-grid.js');
const { LightGrid } = await import('../src/render/bake.js');
const { jobPlaces } = await import('../src/race/job.js');

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const modelNames = [...new Set([...LOTS.map((l) => l.model), ...LANDMARK_MODELS.map((l) => l.model)])];
const models = Object.fromEntries(modelNames.map((name) => [
  name,
  JSON.parse(readFileSync(new URL(`../assets/models/${name}.json`, import.meta.url), 'utf8')),
]));
const signals = placeSignals(net, ground);
const t0 = performance.now();
const world = scatterWorld(ground, { models, signals });
const scatterMs = performance.now() - t0;

const LCELL = 40;
const lightCells = new Map();
for (const l of world.lights) {
  const k = `${Math.floor(l.x / LCELL)},${Math.floor(l.z / LCELL)}`;
  let list = lightCells.get(k);
  if (!list) lightCells.set(k, (list = []));
  list.push(l);
}
function inAnyLight(x, y, z, maxR = 60) {
  const reach = Math.ceil(maxR / LCELL);
  const cx = Math.floor(x / LCELL);
  const cz = Math.floor(z / LCELL);
  let best = Infinity;
  let inRange = false;
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      for (const l of lightCells.get(`${cx + dx},${cz + dz}`) || []) {
        const d = Math.hypot(l.x - x, l.z - z);
        if (d < l.range && Math.abs(l.y - y) < l.range) inRange = true;
        if (d < best) best = d;
      }
    }
  }
  return { inRange, d: best };
}

/** Parses #rgb/#rrggbb and rgb()/rgba() strings to [r, g, b, a] in 0..255. */
function parseColor(style) {
  if (typeof style !== 'string') return [0, 0, 0, 255];
  if (style.startsWith('#')) {
    const h = style.slice(1);
    const n = parseInt(h, 16);
    if (h.length === 3) return [((n >> 8) & 15) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  }
  const m = style.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 255 : Math.round(Number(m[4]) * 255)];
  return [0, 0, 0, 255];
}

/** Rasterizing mock 2D context sufficient to verify painted canvas pixels and wrapping seams. */
function makeRasterDocument() {
  const canvases = [];
  const createCanvas = () => {
    /** @type {Uint8ClampedArray | null} */
    let buf = null;
    let cw = 0;
    let ch = 0;
    /** @type {{ x: number, y: number, w: number, h: number } | null} */
    let clip = null;
    /** @type {{ x: number, y: number, w: number, h: number }[]} */
    const clipStack = [];
    /** @type {{ x: number, y: number }[]} */
    let pathPts = [];
    const ensure = () => {
      if (!buf) buf = new Uint8ClampedArray(cw * ch * 4);
    };
    const sampleStyle = (style, y) => {
      if (style && typeof style === 'object' && style.stops) {
        const t = Math.max(0, Math.min(1, (y - style.coords[1]) / Math.max(1e-6, style.coords[3] - style.coords[1])));
        const stops = [...style.stops].sort((a, b) => a[0] - b[0]);
        let a = stops[0];
        let b = stops[stops.length - 1];
        for (let i = 0; i < stops.length - 1; i++) {
          if (t >= stops[i][0] && t <= stops[i + 1][0]) {
            a = stops[i];
            b = stops[i + 1];
            break;
          }
        }
        const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
        const ca = parseColor(a[1]);
        const cb = parseColor(b[1]);
        return [
          ca[0] + (cb[0] - ca[0]) * f,
          ca[1] + (cb[1] - ca[1]) * f,
          ca[2] + (cb[2] - ca[2]) * f,
          ca[3] + (cb[3] - ca[3]) * f,
        ];
      }
      return parseColor(style);
    };
    const blend = (x, y, col) => {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      if (ix < 0 || iy < 0 || ix >= cw || iy >= ch) return;
      if (clip && (ix < clip.x || iy < clip.y || ix >= clip.x + clip.w || iy >= clip.y + clip.h)) return;
      const a = Math.max(0, Math.min(1, col[3] / 255));
      const o = (iy * cw + ix) * 4;
      buf[o] = Math.round(col[0] * a + buf[o] * (1 - a));
      buf[o + 1] = Math.round(col[1] * a + buf[o + 1] * (1 - a));
      buf[o + 2] = Math.round(col[2] * a + buf[o + 2] * (1 - a));
      buf[o + 3] = Math.round(Math.min(255, buf[o + 3] + col[3] * (1 - buf[o + 3] / 255)));
    };
    const canvas = {
      get width() { return cw; },
      set width(v) { cw = v; buf = null; },
      get height() { return ch; },
      set height(v) { ch = v; buf = null; },
      get pixels() { ensure(); return buf; },
      getContext() { return ctx; },
    };
    const ctx = {
      canvas,
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      font: '',
      save() { clipStack.push(clip ? { ...clip } : null); },
      restore() { clip = clipStack.pop() ?? null; },
      scale() {},
      translate() {},
      beginPath() { pathPts = []; },
      closePath() {},
      rect(x, y, w, h) { pathPts = [{ x, y }, { x: x + w, y: y + h }]; },
      clip() {
        if (pathPts.length === 2) {
          clip = {
            x: Math.floor(pathPts[0].x),
            y: Math.floor(pathPts[0].y),
            w: Math.ceil(pathPts[1].x - pathPts[0].x),
            h: Math.ceil(pathPts[1].y - pathPts[0].y),
          };
        }
      },
      arc() {},
      quadraticCurveTo(cpx, cpy, x, y) { pathPts.push({ x, y }); },
      moveTo(x, y) { pathPts = [{ x, y }]; },
      lineTo(x, y) { pathPts.push({ x, y }); },
      fill() {},
      stroke() {
        ensure();
        const col = sampleStyle(this.strokeStyle, 0);
        const r = Math.max(0.5, this.lineWidth / 2);
        for (let i = 0; i + 1 < pathPts.length; i++) {
          const a = pathPts[i];
          const b = pathPts[i + 1];
          const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
          for (let s = 0; s <= steps; s++) {
            const px = a.x + ((b.x - a.x) * s) / steps;
            const py = a.y + ((b.y - a.y) * s) / steps;
            for (let dy = -Math.floor(r); dy <= Math.floor(r); dy++) {
              for (let dx = -Math.floor(r); dx <= Math.floor(r); dx++) {
                blend(px + dx, py + dy, col);
              }
            }
          }
        }
      },
      fillRect(x, y, w, h) {
        ensure();
        const x0 = Math.floor(x);
        const x1 = Math.ceil(x + w);
        const y0 = Math.floor(y);
        const y1 = Math.ceil(y + h);
        for (let py = y0; py < y1; py++) {
          const col = sampleStyle(this.fillStyle, py);
          for (let px = x0; px < x1; px++) blend(px, py, col);
        }
      },
      strokeRect() {},
      fillText() {},
      measureText: (text) => ({ width: String(text).length * 10 }),
      drawImage() {},
      createLinearGradient: (x0, y0, x1, y1) => {
        const stops = [];
        return { stops, coords: [x0, y0, x1, y1], addColorStop: (o, c) => stops.push([o, c]) };
      },
      createRadialGradient: (x0, y0, r0, x1, y1, r1) => {
        const stops = [];
        return { stops, coords: [x0, y0, r0, x1, y1, r1], addColorStop: (o, c) => stops.push([o, c]) };
      },
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData(img, x, y) {
        ensure();
        for (let py = 0; py < img.height; py++) {
          for (let px = 0; px < img.width; px++) {
            const dx = x + px;
            const dy = y + py;
            if (dx < 0 || dy < 0 || dx >= cw || dy >= ch) continue;
            const so = (py * img.width + px) * 4;
            const d0 = (dy * cw + dx) * 4;
            buf[d0] = img.data[so];
            buf[d0 + 1] = img.data[so + 1];
            buf[d0 + 2] = img.data[so + 2];
            buf[d0 + 3] = img.data[so + 3];
          }
        }
      },
    };
    canvases.push(canvas);
    return canvas;
  };
  return { canvases, document: { createElement: () => createCanvas() } };
}

test('dead-end boards and lay-by P signs have lights, and scatter holds one deadEnds pass', () => {
  const boards = placeDeadEndBoards(ground);
  assert.equal(world.deadEnds.length, boards.length);
  assert.equal(boards.length, 52);
  console.log(`scatter=${(scatterMs / 1000).toFixed(2)}s lamps=${world.lamps.length} lights=${world.lights.length} deadEnds=${boards.length}`);
  for (const db of boards) {
    const lx = db.x - Math.sin(db.yaw);
    const lz = db.z - Math.cos(db.yaw);
    const ly = db.y + 1.6;
    const hit = world.lights.find((l) =>
      Math.hypot(l.x - lx, l.z - lz) < 1e-4 && Math.abs(l.y - ly) < 1e-4
      && l.range === 9 && !l.spot && l.c[0] === 1.5 && l.c[1] === 0.85 && l.c[2] === 0.2
    );
    assert.ok(hit, `dead-end board at (${db.x.toFixed(1)}, ${db.z.toFixed(1)}) missing its amber light`);
  }
  const laybys = ground.aprons.filter((p) => p.layby);
  assert.equal(laybys.length, 18);
  for (const pad of laybys) {
    const post = laybyPostPos(pad);
    const hit = world.lights.find((l) =>
      Math.hypot(l.x - post.x, l.z - post.z) < 1e-4 && Math.abs(l.y - (post.y + 2.2)) < 1e-4
      && l.range === 8 && l.c[0] === 1.0 && l.c[1] === 0.9 && l.c[2] === 0.7
    );
    assert.ok(hit, `lay-by ${pad.id} missing P sign light`);
  }
});

test('every ap-* apron and pier entrance has a clear 6.5 m warm LED lamp or reports why not', () => {
  const targets = ground.aprons.filter((p) => p.id === 'pier' || p.id.startsWith('ap-'));
  const jobs = jobPlaces({ ground }, (x, z, y) => !ground.roads.carriageway(x, z, 0.9, y)).filter((j) => j.kind === 'apron');
  for (const pad of targets) {
    const lamp = world.lamps.find((l) => {
      if (l.h !== 6.5 || !l.c || l.c[0] !== WARM_LED[0] || l.c[1] !== WARM_LED[1] || l.c[2] !== WARM_LED[2]) return false;
      return padDistance(pad, l.x, l.z) <= 0.1;
    });
    const job = jobs.find((j) => j.id === pad.id);
    const jobLit = job ? inAnyLight(job.x, job.y + 1, job.z, 60) : null;
    if (lamp) {
      assert.equal(lamp.back, null);
      assert.ok(world.lights.some((l) => l.spot === 1 && l.range === 22 && Math.hypot(l.x - lamp.hx, l.z - lamp.hz) < 1e-4));
      const inRoad = ground.roads.carriageway(lamp.x, lamp.z, 0.22 + 0.15, lamp.y);
      assert.equal(inRoad, false, `apron lamp on ${pad.id} sits in a carriageway`);
      console.log(`  apron ${pad.id}: lamp at (${lamp.x.toFixed(1)}, ${lamp.z.toFixed(1)}) job=${jobLit ? `d=${jobLit.d.toFixed(1)}m inRange=${jobLit.inRange}` : 'none'}`);
    } else {
      console.log(`  apron ${pad.id}: NO CLEAR CORNER (job=${jobLit ? `d=${jobLit.d.toFixed(1)}m inRange=${jobLit.inRange}` : 'none'})`);
      assert.ok(padDistance(pad, pad.cx, pad.cz) < 0, `${pad.id} has no clear corner`);
    }
  }
});

test('at most 20 signalized crossings sit outside every light range, and remaining ones are explained', () => {
  const dark = [];
  for (const n of net.nodes) {
    const y = ground.at(n.x, n.z).h;
    const hit = inAnyLight(n.x, y, n.z, 200);
    if (!hit.inRange) {
      const roads = ground.roads.roads
        .map((r) => ({ id: r.id, cls: r.def.cls, spur: !!r.def.spur, d: Math.hypot(r.path.nearest(n.x, n.z).x - n.x, r.path.nearest(n.x, n.z).z - n.z) }))
        .filter((r) => r.d < 16);
      const nonSpur = roads.filter((r) => !r.spur);
      const hasJ = ground.junctions.some((j) => Math.hypot(j.x - n.x, j.z - n.z) < 26);
      const wildOnly = nonSpur.length > 0 && nonSpur.every((r) => r.cls === 'mountain' || r.cls === 'forest');
      const reason = !hasJ
        ? 'expressway end (not in ground.junctions)'
        : wildOnly
          ? 'mountain/forest crossing (kept dark for town-lights.test.mjs badWild)'
          : 'no clear pole spot within 12/16/20 m';
      dark.push(`(${n.x.toFixed(1)}, ${n.z.toFixed(1)}) d=${hit.d.toFixed(1)}m roads=[${roads.map((r) => `${r.id}(${r.cls})`).join(',')}] why=${reason}`);
    }
  }
  console.log(`dark signalized nodes: ${dark.length} / ${net.nodes.length}`);
  for (const line of dark) console.log(`  ${line}`);
  assert.ok(dark.length <= 20, `${dark.length} signalized crossings remain outside every light range`);
});

test('no lamp sits inside a building or carriageway and poolGrid overflows at most 4 cells', () => {
  const badInRoad = [];
  const badInBldg = [];
  const BCELL = 40;
  const bldgGrid = new Map();
  for (const b of world.buildings) {
    if (b.kind === 'parking' || b.kind === 'garden') continue;
    const k = `${Math.floor(b.x / BCELL)},${Math.floor(b.z / BCELL)}`;
    let list = bldgGrid.get(k);
    if (!list) bldgGrid.set(k, (list = []));
    list.push(b);
  }
  for (const l of world.lamps) {
    const nearMedian = ground.roads.roads.some((r) => {
      if (!r.def.median) return false;
      const h = r.path.nearest(l.x, l.z);
      return Math.abs(r.heightAt(h.s) - l.y) < 1 && Math.abs(Math.hypot(h.x - l.x, h.z - l.z) - (r.hwAt(h.s) + r.def.median / 2)) < 0.8;
    });
    if (!nearMedian && ground.roads.carriageway(l.x, l.z, 0.2, l.y)) {
      badInRoad.push(`(${l.x.toFixed(1)}, ${l.y.toFixed(1)}, ${l.z.toFixed(1)})`);
    }
    const cx = Math.floor(l.x / BCELL);
    const cz = Math.floor(l.z / BCELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const b of bldgGrid.get(`${cx + dx},${cz + dz}`) || []) {
          if (Math.abs(b.y - l.y) > 6) continue;
          const c = Math.cos(b.yaw);
          const s = Math.sin(b.yaw);
          const u = (l.x - b.x) * c - (l.z - b.z) * s;
          const v = (l.x - b.x) * s + (l.z - b.z) * c;
          if (Math.abs(u) < b.w / 2 + 0.1 && Math.abs(v) < b.d / 2 + 0.1) {
            badInBldg.push(`${b.kind} at (${l.x.toFixed(1)}, ${l.z.toFixed(1)})`);
          }
        }
      }
    }
  }
  assert.deepEqual(badInRoad, []);
  assert.deepEqual(badInBldg, []);

  const half = WORLD_HALF + 100;
  const pg = poolGrid(world.lights, half);
  const x0 = -half;
  const dims = pg.dims;
  const counts = new Map();
  for (const l of world.lights) {
    const r = l.range;
    const c0 = Math.max(0, Math.floor((l.x - r - x0) / POOL_CELL));
    const c1 = Math.min(dims - 1, Math.floor((l.x + r - x0) / POOL_CELL));
    const r0 = Math.max(0, Math.floor((l.z - r - x0) / POOL_CELL));
    const r1 = Math.min(dims - 1, Math.floor((l.z + r - x0) / POOL_CELL));
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = x0 + (cx + 0.5) * POOL_CELL;
        const mz = x0 + (cz + 0.5) * POOL_CELL;
        const nx = Math.max(Math.abs(l.x - mx) - POOL_CELL / 2, 0);
        const nz = Math.max(Math.abs(l.z - mz) - POOL_CELL / 2, 0);
        if (Math.hypot(nx, nz) >= r) continue;
        const key = cz * dims + cx;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  }
  const over = [...counts.entries()].filter(([, n]) => n > POOL_PER_CELL).sort((a, b) => b[1] - a[1]);
  const dropped = over.reduce((s, [, n]) => s + n - POOL_PER_CELL, 0);
  console.log(`poolGrid: overflowCells=${over.length} droppedSlots=${dropped}`);
  assert.ok(over.length <= 4, `${over.length} poolGrid cells exceed ${POOL_PER_CELL}`);
});

test('shopfrontAtlas has four distinct 128x128 tiles that wrap in u and clamp in v', async () => {
  const mock = makeRasterDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const { shopfrontAtlas } = await import('../src/render/textures.js');
    const tex = shopfrontAtlas();
    assert.equal(tex.image.width, 128);
    assert.equal(tex.image.height, 512);
    assert.equal(tex.wrapS, THREE.RepeatWrapping);
    assert.equal(tex.wrapT, THREE.ClampToEdgeWrapping);
    const px = tex.image.pixels;
    const W = 128;
    const tileSigs = [];
    const tileMeans = [];
    for (let k = 0; k < 4; k++) {
      let maxSeamDiff = 0;
      let lumSum = 0;
      const bytes = [];
      for (let y = 0; y < 128; y++) {
        const row = (k * 128 + y) * W * 4;
        const left = row;
        const right = row + (W - 1) * 4;
        for (let c = 0; c < 3; c++) {
          maxSeamDiff = Math.max(maxSeamDiff, Math.abs(px[left + c] - px[right + c]));
        }
        for (let x = 0; x < W; x++) {
          const o = row + x * 4;
          lumSum += 0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2];
          if (x % 8 === 0 && y % 8 === 0) bytes.push(px[o], px[o + 1], px[o + 2]);
        }
      }
      assert.equal(maxSeamDiff, 0, `tile ${k} left/right edge seam diff=${maxSeamDiff}`);
      tileSigs.push(bytes.join(','));
      tileMeans.push(lumSum / (128 * 128));
    }
    assert.equal(new Set(tileSigs).size, 4, 'all 4 shopfront tiles must differ');
    assert.ok(tileMeans[3] < tileMeans[0] * 0.5, `closed tile (${tileMeans[3].toFixed(1)}) should be much dimmer than shelves (${tileMeans[0].toFixed(1)})`);
    console.log(`shopfront tile mean luminance: ${tileMeans.map((m) => m.toFixed(1)).join(', ')}`);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('dead-end boards, signs, vending fronts, stations, lots, and props use emissive Lambert materials, and sky/rain fixes are wired', async () => {
  const mock = makeRasterDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const grid = new LightGrid([]);
    const { buildRoads } = await import('../src/world/build-roads.js');
    const { buildVending } = await import('../src/world/build-vending.js');
    const { buildHighway } = await import('../src/world/build-highway.js');
    const { buildGuideSigns } = await import('../src/world/build-guide-signs.js');
    const { buildStations } = await import('../src/world/gas-station.js');
    const { buildLots } = await import('../src/world/build-lots.js');
    const { buildTown } = await import('../src/world/props.js');

    const checkLambertEmissive = (mat, label, expectedHex, expectMap = true, expectedIntensity = 1) => {
      assert.ok(mat instanceof THREE.MeshLambertMaterial, `${label} must be MeshLambertMaterial`);
      assert.equal(mat.emissive.getHex(), expectedHex, `${label} emissive hex`);
      assert.equal(mat.emissiveIntensity, expectedIntensity, `${label} emissiveIntensity`);
      if (expectMap) assert.equal(mat.emissiveMap, mat.map, `${label} emissiveMap === map`);
    };

    const roads = buildRoads(ground, grid, world.deadEnds);
    const boardsMesh = /** @type {THREE.Mesh} */ (roads.getObjectByName('dead-end-boards'));
    const boardLampsMesh = /** @type {THREE.Mesh} */ (roads.getObjectByName('dead-end-lamps'));
    assert.ok(boardsMesh && boardLampsMesh);
    checkLambertEmissive(boardsMesh.material, 'dead-end-boards', 0x2c2c2c, true);
    assert.ok(boardLampsMesh.material instanceof THREE.MeshBasicMaterial);
    assert.equal(boardLampsMesh.material.color.getHex(), 0xffa020);
    assert.ok(boardsMesh.geometry.attributes.normal && boardsMesh.geometry.attributes.bake);

    const vendGroup = buildVending(world.vending.slice(0, 2), grid);
    const vendMesh = /** @type {THREE.Mesh} */ (vendGroup.children[0]);
    const vendFront = /** @type {THREE.MeshLambertMaterial} */ (Array.isArray(vendMesh.material) ? vendMesh.material[1] : vendMesh.material);
    checkLambertEmissive(vendFront, 'vending front', 0xc8c8c8, true);
    assert.equal(vendFront.color.getHex(), 0xb4b8bc);

    const hwGroup = buildHighway(world.highway, grid);
    const gantryMesh = /** @type {THREE.Mesh} */ (hwGroup.children.find((o) => o.name.startsWith('gantry-')));
    const gantryMat = /** @type {THREE.MeshLambertMaterial[]} */ (gantryMesh.material);
    checkLambertEmissive(gantryMat[2], 'gantry sign', 0x8c8c8c, true);
    const plazaGroup = /** @type {THREE.Group} */ (hwGroup.children.find((o) => o.name.startsWith('plaza-')));
    const plazaMesh = /** @type {THREE.Mesh} */ (plazaGroup.children[0]);
    const plazaMats = /** @type {THREE.MeshLambertMaterial[]} */ (plazaMesh.material);
    checkLambertEmissive(plazaMats[8], 'plaza sign', 0x8c8c8c, true);
    checkLambertEmissive(plazaMats[9], 'plaza glass', 0x5a626c, true);
    assert.equal(plazaMats[9].color.getHex(), 0x8a96a4);

    const guideGroup = buildGuideSigns(world.guides.slice(0, 1), grid);
    const guideMesh = /** @type {THREE.Mesh} */ (guideGroup.children[0]);
    checkLambertEmissive(guideMesh.material[2], 'guide sign', 0x6a6a6a, true);

    const stGroup = buildStations(world.stations.slice(0, 1), grid);
    const stMesh = /** @type {THREE.Mesh} */ (stGroup.children[0]);
    const stMats = /** @type {THREE.MeshLambertMaterial[]} */ (stMesh.material);
    const checkSt = (predicate, label, hex, map, intensity = 1) => {
      const m = stMats.find(predicate);
      assert.ok(m, `missing gas station material ${label}`);
      checkLambertEmissive(m, label, hex, map, intensity);
    };
    checkSt((m) => m.emissive?.getHex() === 0xa8aaac, 'station fascia', 0xa8aaac, true);
    checkSt((m) => m.emissive?.getHex() === 0xb0b0b0 && m.side === THREE.DoubleSide, 'station atlas', 0xb0b0b0, true);
    checkSt((m) => m.emissive?.getHex() === 0xb0b0b0 && m.side !== THREE.DoubleSide, 'station shop', 0xb0b0b0, true);
    checkSt((m) => m.color?.getHex() === 0xe02a20 && m.emissiveIntensity === 0.75, 'station red', 0xe02a20, false, 0.75);
    checkSt((m) => m.color?.getHex() === 0xf2c51c && m.emissiveIntensity === 0.75, 'station yel', 0xf2c51c, false, 0.75);
    checkSt((m) => m.color?.getHex() === 0x2ab04a && m.emissiveIntensity === 0.75, 'station grn', 0x2ab04a, false, 0.75);
    const brandHex = world.stations[0].pad.station.brand === 'kitsune' ? 0xe2561a : 0x1f4fb8;
    checkSt((m) => m.color?.getHex() === brandHex && m.emissiveIntensity === 0.75, 'station brandLit', brandHex, false, 0.75);

    const lotPad = ground.lots.find((p) => models[p.lot.model]?.materials.some((m) => m.tex.startsWith('sign:')));
    assert.ok(lotPad);
    const lotGroup = buildLots([lotPad], models, world.lights);
    const lotMats = /** @type {THREE.Material[]} */ (/** @type {THREE.Mesh} */ (lotGroup.children[0]).material);
    const lotSign = lotMats.find((m) => m instanceof THREE.MeshLambertMaterial && m.emissive.getHex() === 0xb0b0b0);
    assert.ok(lotSign, 'lot sign material should be Lambert with emissive 0xb0b0b0');
    assert.equal(/** @type {THREE.MeshLambertMaterial} */ (lotSign).emissiveMap, /** @type {THREE.MeshLambertMaterial} */ (lotSign).map);

    const townGroup = buildTown(world.buildings.slice(0, 80), grid);
    const townMats = townGroup.children.flatMap((m) => /** @type {THREE.Material[]} */ (Array.isArray(/** @type {THREE.Mesh} */ (m).material) ? /** @type {THREE.Mesh} */ (m).material : [/** @type {THREE.Mesh} */ (m).material]));
    // The colored strips have no texture to glow by: an emissive color would wash them white.
    assert.ok(!townMats.some((m) => m instanceof THREE.MeshLambertMaterial && m.emissive.getHex() === 0xb0b0b0 && !m.map));
    const signMats = townMats.filter((m) => m instanceof THREE.MeshLambertMaterial && m.emissive.getHex() === 0xb0b0b0 && m.map && m.emissiveMap === m.map);
    assert.ok(signMats.length >= 2, 'props sign and shopsign should both be Lambert with emissiveMap and 0xb0b0b0');

    const skySrc = readFileSync(new URL('../src/render/sky.js', import.meta.url), 'utf8');
    assert.match(skySrc, /smoothstep\(0\.8,\s*1\.0,\s*uCloud\)/);
    assert.match(skySrc, /mix\(0\.7,\s*0\.2,\s*uCloud\)\s*-\s*0\.14\s*\*\s*overcast/);
    const worldSrc = readFileSync(new URL('../src/world/world.js', import.meta.url), 'utf8');
    assert.match(worldSrc, /setWeather\(level\)\s*\{[\s\S]*?this\.rain\.update\(0,\s*level\);/);
  } finally {
    globalThis.document = prevDoc;
  }
});
