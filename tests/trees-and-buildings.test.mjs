import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

/** Creates a mock 2D canvas and context that tracks polygon points, styles and calls. */
function makeMockDocument() {
  /** @type {{ width: number, height: number, ctx: any }[]} */
  const canvases = [];
  const createCanvas = () => {
    /** @type {{ fn: string, args: any[], style?: any, lineWidth?: number }[]} */
    const calls = [];
    /** @type {Set<string>} */
    const fillStyles = new Set();
    /** @type {{ x: number, y: number }[]} */
    const points = [];
    const canvas = {
      width: 0,
      height: 0,
      getContext(type) {
        assert.equal(type, '2d');
        return ctx;
      },
    };
    const ctx = {
      calls,
      fillStyles,
      points,
      canvas,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      clearRect(x, y, w, h) {
        calls.push({ fn: 'clearRect', args: [x, y, w, h] });
      },
      beginPath() {
        calls.push({ fn: 'beginPath', args: [] });
      },
      closePath() {
        calls.push({ fn: 'closePath', args: [] });
      },
      moveTo(x, y) {
        points.push({ x, y });
        calls.push({ fn: 'moveTo', args: [x, y] });
      },
      lineTo(x, y) {
        points.push({ x, y });
        calls.push({ fn: 'lineTo', args: [x, y] });
      },
      fill() {
        fillStyles.add(this.fillStyle);
        calls.push({ fn: 'fill', args: [], style: this.fillStyle });
      },
      stroke() {
        calls.push({ fn: 'stroke', args: [], style: this.strokeStyle, lineWidth: this.lineWidth });
      },
      fillRect(x, y, w, h) {
        calls.push({ fn: 'fillRect', args: [x, y, w, h], style: this.fillStyle });
      },
    };
    canvases.push({ get width() { return canvas.width; }, get height() { return canvas.height; }, ctx });
    return canvas;
  };
  return {
    canvases,
    document: {
      createElement(tag) {
        assert.equal(tag, 'canvas');
        return createCanvas();
      },
    },
  };
}

/** @param {THREE.BufferGeometry | null} g */
const trisOf = (g) => (g ? g.attributes.position.count / 3 : 0);

/** @param {number} w @param {number} h */
const mipBytes = (w, h) => Math.round(w * h * 4 * (4 / 3));

test('the leaf atlas: cutout clumps inside their tiles, five lit tones, and solid tiles beside them', async () => {
  const mock = makeMockDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const F = await import('../src/render/foliage.js');
    const atlas = F.foliageAtlas();
    assert.equal(atlas.image.width, F.FOLIAGE_SIZE.w);
    assert.equal(atlas.image.height, F.FOLIAGE_SIZE.h);
    assert.equal(atlas.colorSpace, THREE.SRGBColorSpace);
    assert.equal(atlas.minFilter, THREE.LinearMipmapLinearFilter);
    assert.equal(F.FOLIAGE_TILES.length, F.FOLIAGE_SIZE.cols * F.FOLIAGE_SIZE.rows);
    for (const [idx, tile] of F.FOLIAGE_TILES.entries()) {
      const g = mock.document.createElement('canvas').getContext('2d');
      const solid = F.OPAQUE_TILES.has(tile);
      if (solid) F.drawSolidTile(g, tile, 0, 0, 256, 5100 + idx * 137);
      else {
        const res = F.drawLeafTile(g, tile, 0, 0, 256, 5100 + idx * 137);
        assert.ok(res.leaves >= 60, `${tile} leaf count ${res.leaves}`);
        assert.ok(res.twigs >= 4, `${tile} twigs ${res.twigs}`);
        for (const tone of F.FOLIAGE_TONES) assert.ok(g.fillStyles.has(tone), `${tile} lacks ${tone}`);
      }
      const edge = solid ? 0 : 4;
      for (const p of g.points) assert.ok(p.x >= edge && p.x <= 256 - edge && p.y >= edge && p.y <= 256 - edge, `${tile} leaves its tile at ${p.x}, ${p.y}`);
    }
    const mb = (mipBytes(F.FOLIAGE_SIZE.w, F.FOLIAGE_SIZE.h) + mipBytes(F.FAR_SIZE.w, F.FAR_SIZE.h)) / (1024 * 1024);
    assert.ok(mb < 14, `foliage textures ${mb.toFixed(2)} MB`);

    const w = 16;
    const h = 8;
    const buf = new Uint8ClampedArray(w * h * 4);
    buf.set([200, 210, 195, 255], (3 * w + 3) * 4);
    buf.set([80, 90, 70, 255], (4 * w + 12) * 4);
    F.bleedAlphaRgb(buf, w, h, 8, 8);
    assert.deepEqual([...buf.slice(0, 4)], [200, 210, 195, 0], 'color bled, alpha kept');
    assert.deepEqual([...buf.slice(8 * 4, 8 * 4 + 4)], [80, 90, 70, 0], 'tiles do not bleed into each other');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('trees stand at their true size, light from outside, and look the same far away', async () => {
  const mock = makeMockDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const BT = await import('../src/world/build-trees.js');
    const BG = await import('../src/world/build-greenery.js');
    const F = await import('../src/render/foliage.js');
    const { TREE, TREE_COUNT, TREE_REACH, TREE_TALL } = await import('../src/world/forest.js');
    const species = [...Object.entries(TREE), ...Object.entries(BT.STREET_SPECIES)];
    assert.equal(species.length, TREE_TALL.length);
    const { w, tileW, tileH, cols, pad } = F.FAR_SIZE;
    for (const [name, k] of species) {
      const shapes = new Set();
      for (let v = 0; v < BT.TREE_VARIANTS; v++) {
        const { geo, leafStart, bounds, crown } = BT.treeParts(k, v);
        const label = `${name}-${v}`;
        assert.ok(trisOf(geo) <= 230, `${label}: ${trisOf(geo)} triangles`);
        shapes.add(bounds.maxY.toFixed(3));
        if (k !== TREE.shrub) assert.ok(Math.abs(bounds.maxY / TREE_TALL[k] - 1) < 0.17, `${label} is ${bounds.maxY.toFixed(1)} m tall`);
        const wide = Math.max(bounds.maxX, -bounds.minX, bounds.maxZ, -bounds.minZ);
        if (k < TREE_COUNT) assert.ok(wide <= TREE_REACH[k] + 1.2, `${label} reaches ${wide.toFixed(1)} m`);
        const pos = geo.attributes.position;
        if (k >= TREE_COUNT) for (let i = leafStart; i < pos.count; i++) assert.ok(pos.getY(i) > 4.3, `${label} hangs to ${pos.getY(i).toFixed(1)} m over the lane`);
        if (crown && leafStart < pos.count) {
          const lum = [0, 0];
          const n = [0, 0];
          for (let i = leafStart; i < pos.count; i++) {
            const high = pos.getY(i) > crown.c[1] ? 1 : 0;
            lum[high] += geo.attributes.color.getY(i);
            n[high]++;
          }
          assert.ok(lum[0] / n[0] < (lum[1] / n[1]) * 0.97, `${label} is no darker below`);
        }
        const data = new Uint8ClampedArray(w * F.FAR_SIZE.h * 4);
        const tile = k * BT.TREE_VARIANTS + v;
        F.bakeFarTile(data, tile, { geo, bounds });
        let y0 = tileH;
        let y1 = 0;
        let painted = 0;
        for (let y = 0; y < tileH; y++) {
          for (let x = 0; x < tileW; x++) {
            if (!data[((Math.floor(tile / cols) * tileH + y) * w + (tile % cols) * tileW + x) * 4 + 3]) continue;
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
            painted++;
          }
        }
        assert.ok(y0 <= pad + 4 && y1 >= tileH - pad - 6, `${label} fills its far tile: ${y0} to ${y1}`);
        assert.ok(painted > 600, `${label} painted ${painted} pixels`);
      }
      assert.ok(shapes.size > 1, `${name}'s shapes differ`);
    }
    assert.equal(trisOf(BT.farTreeGeometry()), 4);
    const hp = BG.hedgeParts();
    assert.ok(trisOf(hp.wood) + trisOf(hp.leaf) <= 30);

    let made = 0;
    const lod = BT.createChunkLOD(0, 0, () => (made++, new THREE.Group()), new THREE.Group());
    assert.equal(made, 0, 'nothing near is built before it is seen');
    lod.setDistance(80);
    assert.equal(lod.nearObj?.visible, true);
    assert.equal(lod.farObj.visible, false);
    for (const [edge, corner, near, far] of /** @type {[number, number, boolean, boolean][]} */ ([
      [0, 85, true, false], [0, 95, true, true], [120, 290, true, true], [130, 300, true, true], [136, 310, false, true], [130, 300, false, true], [124, 295, true, true],
    ])) {
      lod.setDistance(edge, corner);
      assert.equal(lod.nearObj?.visible, near, `near from ${edge} to ${corner} m`);
      assert.equal(lod.farObj.visible, far, `far from ${edge} to ${corner} m`);
    }
    let last = 1;
    for (let d = 0; d < 1800; d += 5) {
      const share = BT.thinned(d);
      assert.ok(share <= last && last - share < 0.01, `the woods thin out evenly, at ${d} m`);
      last = share;
    }
    lod.setDistance(BT.TREE_DRAW);
    assert.ok(!lod.nearObj?.visible && !lod.farObj.visible);
    assert.equal(made, 1, 'and it is built once');

    const built = BT.buildTrees([0.2, 0.6, 0.9].map((hue, i) => ({ x: 10 + i * 10, y: 0, z: 10, s: 1, kind: TREE.maple, tint: 1, hue })));
    assert.equal(built.chunks.length, 1);
    const far = /** @type {THREE.InstancedMesh} */ (built.chunks[0].mesh.farObj);
    assert.equal(far.count, 3);
    const stand = /** @type {any} */ (built.stand);
    const all = new THREE.OrthographicCamera(-1e4, 1e4, 1e4, -1e4, -1e4, 1e4);
    const drawn = () => (stand.onBeforeRender(null, null, all), stand._multiDrawCount);
    built.chunks[0].mesh.setDistance(0);
    assert.equal(drawn(), 3, 'the near ones stand in the one batch');
    built.chunks[0].mesh.setDistance(300);
    assert.equal(drawn(), 0);
    built.chunks[0].mesh.setDistance(0);
    assert.deepEqual([drawn(), stand.instanceCount], [3, 3], 'in the places of those that went');
    built.chunks[0].mesh.setDistance(300);
    built.chunks[0].mesh.setDistance(1100);
    assert.equal(far.count, 2, 'far off a part of them is enough');
    built.chunks[0].mesh.setDistance(300);
    const m = new THREE.Matrix4();
    far.getMatrixAt(1, m);
    assert.ok(Math.abs(new THREE.Vector3().setFromMatrixScale(m).y - TREE_TALL[TREE.maple]) < 3, 'a far tree is as tall as the near one');

    const green = BG.buildGreenery(['zelkova', 'ginkgo', 'hedge', 'tuft', 'pampas', 'bamboo', 'planter', 'pot'].map((kind, i) => (
      { kind: /** @type {*} */ (kind), x: 5 + i * 5, y: 0, z: 5, yaw: 0, s: 1, len: kind === 'hedge' ? 5 : undefined })));
    assert.ok(green.chunks.length >= 6);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('every building kind stays within triangle caps, protrusion limits, flat-back rule, shading and seed determinism', async () => {
  const { BUILDING_TRIS, buildBuilding, rooftop } = await import('../src/world/props.js');
  const { MeshBuilder } = await import('../src/render/builder.js');
  const { makeRng } = await import('../src/core/rng.js');

  /** @type {import('../src/world/scatter.js').Building[]} */
  const samples = [
    { kind: 'tower', w: 30, d: 28, h: 130, roof: 'flat', sign: 2, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'block', w: 26, d: 24, h: 42, roof: 'flat', sign: 1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'apartment', w: 34, d: 13, h: 24, roof: 'flat', sign: 3, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'shop', w: 10, d: 14, h: 14, roof: 'flat', sign: 1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'walkup', w: 18, d: 12, h: 12, roof: 'flat', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'house', w: 11, d: 10, h: 7.5, roof: 'pitched', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'townhouse', w: 7, d: 11, h: 8, roof: 'pitched', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'machiya', w: 9, d: 14, h: 8, roof: 'flat', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'warehouse', w: 60, d: 40, h: 14, roof: 'shed', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'garage', w: 22, d: 16, h: 6.5, roof: 'flat', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'factory', w: 50, d: 36, h: 15, roof: 'saw', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
    { kind: 'konbini', w: 16, d: 12, h: 4.2, roof: 'flat', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 0 },
  ];

  const flatBack = new Set(['tower', 'block', 'apartment', 'shop', 'walkup', 'warehouse', 'garage', 'factory', 'konbini']);
  const maxByKind = {};
  for (const base of samples) {
    let worst = 0;
    const cap = BUILDING_TRIS[base.kind];
    for (let seed = 0; seed < 12; seed++) {
      const bd = { ...base, seed };
      const built = buildBuilding(bd);
      worst = Math.max(worst, built.tris);
      assert.ok(built.tris <= cap, `${bd.kind} seed ${seed}: ${built.tris} tris > ${cap}`);

      const pos = built.geometry.attributes.position;
      const hw = bd.w / 2;
      const hd = bd.d / 2;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const lim = y < 4.5 - 1e-4 ? 0.6 : 1.4;
        assert.ok(Math.abs(x) <= hw + lim + 1e-4, `${bd.kind} seed ${seed} x=${x.toFixed(3)} hw=${hw} y=${y.toFixed(2)}`);
        assert.ok(z <= hd + lim + 1e-4, `${bd.kind} seed ${seed} z=${z.toFixed(3)} hd=${hd} y=${y.toFixed(2)}`);
        assert.ok(z >= -hd - lim - 1e-4, `${bd.kind} seed ${seed} z=${z.toFixed(3)} -hd=${-hd} y=${y.toFixed(2)}`);
        if (flatBack.has(bd.kind) && y < bd.h - 0.1) {
          assert.ok(z >= -hd - (bd.kind === 'walkup' ? 0.45 : bd.kind === 'apartment' ? 0.1 : 1e-4), `${bd.kind} back not flat z=${z.toFixed(3)} -hd=${-hd}`);
        }
      }

      if (seed === 0) {
        const again = buildBuilding(bd);
        assert.deepEqual(Array.from(built.geometry.attributes.position.array), Array.from(again.geometry.attributes.position.array), `${bd.kind} deterministic pos`);
        assert.deepEqual(Array.from(built.geometry.attributes.color.array), Array.from(again.geometry.attributes.color.array), `${bd.kind} deterministic color`);
      }
    }
    maxByKind[base.kind] = `${worst}/${cap}`;
  }

  for (let seed = 0; seed < 12; seed++) {
    const rb = new MeshBuilder();
    rooftop(rb, makeRng(seed), 12, 10, 20, { plantRoom: seed % 3 === 0, mast: seed % 3 === 0 });
    const rt = rb.geometry().geometry.attributes.position.count / 3;
    assert.ok(rt <= BUILDING_TRIS.rooftop, `rooftop seed ${seed}: ${rt} tris > ${BUILDING_TRIS.rooftop}`);
  }

  const block = buildBuilding({ kind: 'block', w: 20, d: 16, h: 24, roof: 'flat', sign: -1, x: 0, y: 0, z: 0, yaw: 0, seed: 2 });
  const bp = block.geometry.attributes.position;
  const bc = block.geometry.attributes.color;
  let lowLum = 0, lowN = 0, midLum = 0, midN = 0;
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i);
    const z = bp.getZ(i);
    if (Math.abs(z + 8) < 0.01) {
      const lum = bc.getX(i) * 0.2126 + bc.getY(i) * 0.7152 + bc.getZ(i) * 0.0722;
      if (y < 0.05) {
        lowLum += lum;
        lowN++;
      } else if (y > 1.4 && y < 10) {
        midLum += lum;
        midN++;
      }
    }
  }
  assert.ok(lowN > 0 && midN > 0);
  const ratio = (lowLum / lowN) / (midLum / midN);
  assert.ok(ratio > 0.7 && ratio < 0.8, `ambient ground shade ratio ${ratio.toFixed(3)} (~0.75)`);

  console.log('building max tris:', Object.entries(maxByKind).map(([k, v]) => `${k}=${v}`).join(', '));
});
