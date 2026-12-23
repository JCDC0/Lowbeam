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

test('foliage atlas and far silhouette atlas satisfy sizes, filtering, leaf counts, border margins and memory cap', async () => {
  const mock = makeMockDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const F = await import('../src/render/foliage.js');
    const BT = await import('../src/world/build-trees.js');
    const { TREE_COUNT } = await import('../src/world/forest.js');

    assert.equal(F.FOLIAGE_SIZE.w, 1024);
    assert.equal(F.FOLIAGE_SIZE.h, 512);
    assert.equal(F.FOLIAGE_TILES.length, 8);
    assert.equal(F.FOLIAGE_TONES.length, 5);

    const atlas = F.foliageAtlas();
    assert.equal(atlas.image.width, 1024);
    assert.equal(atlas.image.height, 512);
    assert.equal(atlas.colorSpace, THREE.SRGBColorSpace);
    assert.equal(atlas.magFilter, THREE.LinearFilter);
    assert.equal(atlas.minFilter, THREE.LinearMipmapLinearFilter);
    assert.equal(atlas.generateMipmaps, true);
    assert.equal(atlas.wrapS, THREE.ClampToEdgeWrapping);
    assert.equal(atlas.wrapT, THREE.ClampToEdgeWrapping);

    for (const [idx, tile] of F.FOLIAGE_TILES.entries()) {
      const c = mock.document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d');
      const res = F.drawLeafTile(g, tile, 0, 0, 256, 5100 + idx * 137);
      assert.ok(res.leaves >= 60 && res.leaves <= 110, `${tile} leaf count ${res.leaves}`);
      assert.ok(res.twigs >= 4, `${tile} twigs ${res.twigs}`);
      assert.equal(g.fillStyles.size, 5, `${tile} uses all 5 tones`);
      for (const p of g.points) {
        assert.ok(p.x > 4 && p.x < 252, `${tile} x border margin ${p.x}`);
        assert.ok(p.y > 4 && p.y < 252, `${tile} y border margin ${p.y}`);
      }
    }

    const specs = [];
    for (let k = 0; k < TREE_COUNT; k++) {
      const p = BT.treeVariantParts(k, 0);
      specs.push({ index: k, tile: p.tile, wood: p.wood, leaf: p.leaf, bounds: p.bounds });
    }
    const z = BT.streetTreeParts('zelkova', 0);
    specs.push({ index: BT.STREET_SPECIES.zelkova, tile: z.tile, wood: z.wood, leaf: z.leaf, bounds: z.bounds });
    const gk = BT.streetTreeParts('ginkgo', 0);
    specs.push({ index: BT.STREET_SPECIES.ginkgo, tile: gk.tile, wood: gk.wood, leaf: gk.leaf, bounds: gk.bounds });

    const farAtlas = F.farTreeAtlas(specs);
    assert.equal(farAtlas.image.width, 1024);
    assert.equal(farAtlas.image.height, 256);
    assert.equal(farAtlas.minFilter, THREE.LinearMipmapLinearFilter);

    const totalMb = (mipBytes(1024, 512) + mipBytes(1024, 256)) / (1024 * 1024);
    assert.ok(totalMb < 8, `new foliage textures ${totalMb.toFixed(2)} MB < 8 MB`);

    const w = 16;
    const h = 8;
    const buf = new Uint8ClampedArray(w * h * 4);
    const set = (x, y, r, gg, b, a) => {
      const o = (y * w + x) * 4;
      buf[o] = r;
      buf[o + 1] = gg;
      buf[o + 2] = b;
      buf[o + 3] = a;
    };
    set(3, 3, 200, 210, 195, 255);
    set(12, 4, 80, 90, 70, 255);
    F.bleedAlphaRgb(buf, w, h, 8, 8);
    assert.equal(buf[0], 200, 'left tile RGB bled');
    assert.equal(buf[1], 210);
    assert.equal(buf[2], 195);
    assert.equal(buf[3], 0, 'transparent alpha preserved');
    const rightO = (0 * w + 8) * 4;
    assert.equal(buf[rightO], 80, 'tiles do not bleed into each other');
    assert.equal(buf[rightO + 3], 0);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('tree species stay within triangle caps, use outward crown normals, darken inward and match far silhouettes', async () => {
  const mock = makeMockDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const BT = await import('../src/world/build-trees.js');
    const BG = await import('../src/world/build-greenery.js');
    const F = await import('../src/render/foliage.js');
    const { TREE, TREE_COUNT } = await import('../src/world/forest.js');

    /** @type {Record<number, [string, number]>} */
    const limits = {
      [TREE.spruce]: ['spruce', 90],
      [TREE.broadleaf]: ['broadleaf', 90],
      [TREE.sugi]: ['sugi', 90],
      [TREE.birch]: ['birch', 70],
      [TREE.maple]: ['maple', 100],
      [TREE.pine]: ['pine', 90],
      [TREE.bamboo]: ['bamboo', 100],
      [TREE.shrub]: ['shrub', 30],
      [TREE.snag]: ['snag', 60],
    };

    const checkCrown = (label, parts, maxTris) => {
      const tris = trisOf(parts.wood) + trisOf(parts.leaf);
      assert.ok(tris > 0 && tris <= maxTris, `${label}: ${tris} tris > ${maxTris}`);
      if (parts.leaf && parts.crownCenter) {
        const pos = parts.leaf.attributes.position;
        const nrm = parts.leaf.attributes.normal;
        const col = parts.leaf.attributes.color;
        const [cx, cy, cz] = parts.crownCenter;
        let minLum = Infinity;
        let maxLum = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          const dx = pos.getX(i) - cx;
          const dy = pos.getY(i) - cy;
          const dz = pos.getZ(i) - cz;
          const dot = dx * nrm.getX(i) + dy * nrm.getY(i) + dz * nrm.getZ(i);
          assert.ok(dot > 0, `${label} vert ${i} normal points inward (${dot})`);
          const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
          minLum = Math.min(minLum, lum);
          maxLum = Math.max(maxLum, lum);
        }
        assert.ok(minLum < maxLum * 0.85, `${label} crown should darken inward/bottom (${minLum.toFixed(3)} vs ${maxLum.toFixed(3)})`);
      }
      return tris;
    };

    const summary = [];
    for (let k = 0; k < TREE_COUNT; k++) {
      const [name, cap] = limits[k];
      const counts = [];
      for (let v = 0; v < BT.TREE_VARIANTS; v++) {
        const p = BT.treeVariantParts(k, v);
        counts.push(checkCrown(`${name}-v${v}`, p, cap));
      }
      const p0 = BT.treeVariantParts(k, 0);
      const p1 = BT.treeVariantParts(k, 1);
      assert.notEqual(
        (p0.wood ?? p0.leaf).attributes.position.getX(0),
        (p1.wood ?? p1.leaf).attributes.position.getX(0),
        `${name} variants differ`,
      );
      if (k === TREE.broadleaf) {
        const w = p0.bounds.maxX - p0.bounds.minX;
        assert.ok(w >= 3.8 && w <= 5.4, `broadleaf width ${w.toFixed(2)}`);
      }
      if (k === TREE.snag) assert.equal(p0.leaf, null);
      if (k === TREE.shrub) assert.equal(p0.wood, null);
      if (k === TREE.bamboo) {
        assert.equal(trisOf(p0.leaf), 28, 'bamboo has 14 hanging cards');
      }
      summary.push(`${name}=${counts[0]}/${cap}`);

      const farGeo = BT.farTreeGeometry(k);
      assert.equal(trisOf(farGeo), 4, `${name} far card is 2 crossed quads`);
      const fp = farGeo.attributes.position;
      let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
      for (let i = 0; i < fp.count; i++) {
        fx0 = Math.min(fx0, fp.getX(i));
        fx1 = Math.max(fx1, fp.getX(i));
        fy0 = Math.min(fy0, fp.getY(i));
        fy1 = Math.max(fy1, fp.getY(i));
      }
      const tw = p0.bounds.halfW * 2;
      const th = p0.bounds.maxY - p0.bounds.minY;
      assert.ok(Math.abs((fx1 - fx0) - tw) / tw <= 0.1, `${name} far quad width within 10 %`);
      assert.ok(Math.abs((fy1 - fy0) - th) / th <= 0.1, `${name} far quad height within 10 %`);

      const c = mock.document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d');
      F.drawFarTile(g, { index: k, tile: p0.tile, wood: p0.wood, leaf: p0.leaf, bounds: p0.bounds }, 0, 0, 128, 7300 + k);
      let py0 = Infinity, py1 = -Infinity;
      for (const pt of g.points) {
        py0 = Math.min(py0, pt.y);
        py1 = Math.max(py1, pt.y);
      }
      const paintedH = ((py1 - py0) / (128 - F.FAR_SIZE.pad * 2)) * th;
      assert.ok(Math.abs(paintedH - th) / th <= 0.1, `${name} painted silhouette height ${paintedH.toFixed(2)} vs ${th.toFixed(2)}`);
    }

    for (const [name, cap] of /** @type {const} */ ([['zelkova', 110], ['ginkgo', 100]])) {
      const p0 = BT.streetTreeParts(name, 0);
      const t = checkCrown(`${name}-v0`, p0, cap);
      checkCrown(`${name}-v1`, BT.streetTreeParts(name, 1), cap);
      checkCrown(`${name}-v2`, BT.streetTreeParts(name, 2), cap);
      summary.push(`${name}=${t}/${cap}`);
      const farGeo = BT.farTreeGeometry(BT.STREET_SPECIES[name]);
      assert.equal(trisOf(farGeo), 4);
    }

    const hp = BG.hedgeParts();
    const ht = checkCrown('hedge', { ...hp, crownCenter: [0, 0.55, 0] }, 30);
    summary.push(`hedge=${ht}/30`);

    const lod = BT.createChunkLOD(0, 0, new THREE.Group(), new THREE.Group());
    lod.setDistance(100);
    assert.equal(lod.nearObj.visible, true);
    assert.equal(lod.farObj.visible, false);
    lod.setDistance(170);
    assert.equal(lod.nearObj.visible, true);
    lod.setDistance(171);
    assert.equal(lod.nearObj.visible, false);
    assert.equal(lod.farObj.visible, true);
    lod.setDistance(160);
    assert.equal(lod.farObj.visible, true, 'hysteresis holds far between 150 and 170 m');
    lod.setDistance(150);
    assert.equal(lod.farObj.visible, true);
    lod.setDistance(149);
    assert.equal(lod.nearObj.visible, true, 'switches back near below 150 m');
    lod.setDistance(600);
    assert.equal(lod.nearObj.visible, false);
    assert.equal(lod.farObj.visible, false);

    const built = BT.buildTrees([
      { x: 10, y: 0, z: 10, s: 1, kind: TREE.maple, tint: 1, hue: 0.2 },
      { x: 20, y: 0, z: 20, s: 1, kind: TREE.maple, tint: 1, hue: 0.6 },
      { x: 30, y: 0, z: 30, s: 1, kind: TREE.maple, tint: 1, hue: 0.9 },
    ]);
    assert.equal(built.chunks.length, 1);
    assert.ok(built.chunks[0].mesh instanceof THREE.InstancedMesh);
    assert.equal(built.chunks[0].mesh.count, 3);

    const green = BG.buildGreenery([
      { kind: 'zelkova', x: 5, y: 0, z: 5, yaw: 0, s: 1 },
      { kind: 'ginkgo', x: 25, y: 0, z: 5, yaw: 0, s: 1 },
      { kind: 'hedge', x: 15, y: 0, z: 15, yaw: 0, s: 1, len: 5 },
      { kind: 'tuft', x: 15, y: 0, z: 25, yaw: 0, s: 1 },
      { kind: 'pampas', x: 35, y: 0, z: 25, yaw: 0, s: 1 },
      { kind: 'bamboo', x: 45, y: 0, z: 25, yaw: 0, s: 1 },
      { kind: 'planter', x: 5, y: 0, z: 25, yaw: 0, s: 1 },
      { kind: 'pot', x: 8, y: 0, z: 25, yaw: 0, s: 1 },
    ]);
    assert.ok(green.chunks.length >= 8);
    console.log('tree tris:', summary.join(', '));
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
          assert.ok(z >= -hd - (bd.kind === 'konbini' ? 1e-4 : 1e-4), `${bd.kind} back not flat z=${z.toFixed(3)} -hd=${-hd}`);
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
