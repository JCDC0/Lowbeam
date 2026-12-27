/**
 * Draws the island's rivers, elevated lakes, bank stones, and waterfalls (rock skin over the
 * terrain, loose blocks and pool boulders, two-layer tearing water sheets and tongues, stone
 * culvert arches and parapets, expanding foam ring, flood lamp fixtures, and spray/road mist).
 */

import * as THREE from 'three';
import { bakeGeometry } from '../render/bake.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { Puffs } from '../render/puffs.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { fallArc, fallWallProfile } from './waters.js';

/** @typedef {import('./waters.js').Waters} Waters */
/** @typedef {import('./waters.js').FallWater} FallWater */
/** @typedef {import('./waters.js').RockInstance} RockInstance */
/** @typedef {import('./waters.js').CulvertArch} CulvertArch */

const NEAR = 620;
const DEEP = new THREE.Color(0x35565a);
const LAKE_DEEP = new THREE.Color(0x28474c);
const LAKE_EDGE = new THREE.Color(0x4f7276);
const WHITE_WATER = new THREE.Color(0xe8f2f4);
const FALL_WHITE = new THREE.Color(0xe8f2f4);
const FALL_PALE = new THREE.Color(0xa9c0c8);
const ROCK_WET = new THREE.Color(0x1b2226);
const ROCK_MOSS = new THREE.Color(0x435036);
const ROCK_DRY = new THREE.Color(0x5c574d);
const STONE_CUT = new THREE.Color(0x706c62);
const STONE_DARK = new THREE.Color(0x524e47);
const ARCH_VOID = new THREE.Color(0x0b0d10);
const LAMP_BODY = new THREE.Color(0x2c3036);

/** Streaks of foam on dark water, running along v. */
function waterTexture() {
  const [w, h] = [64, 256];
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#8f9a9a';
  g.fillRect(0, 0, w, h);
  const rng = makeRng(41);
  for (let i = 0; i < 260; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const l = rng.range(8, 60);
    g.fillStyle = rng.chance(0.5) ? `rgba(240,248,250,${rng.range(0.1, 0.5)})` : `rgba(40,58,64,${rng.range(0.1, 0.4)})`;
    for (const oy of [-h, 0, h]) g.fillRect(x, y + oy, rng.range(1, 3), l);
  }
  return canvasTexture(c, { repeat: true, smooth: true });
}

/**
 * 128 x 256 cutout texture of vertical near-white and pale blue-grey water streaks with holes
 * so alpha test tears the edges organically rather than by mesh bounds.
 * @param {boolean} sparse
 * @param {number} seed
 */
function fallSheetTexture(sparse, seed) {
  const [w, h] = [128, 256];
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  const rng = makeRng(seed);
  const count = sparse ? 165 : 290;
  for (let i = 0; i < count; i++) {
    const cx = rng.range(6, w - 6);
    const edgeFade = 1 - Math.pow(Math.abs((cx / w) * 2 - 1), 1.9);
    if (rng.next() > 0.25 + edgeFade * 0.9) continue;
    const sw = rng.range(sparse ? 1.5 : 2.5, sparse ? 6.0 : 10.5);
    const sl = rng.range(sparse ? 28 : 34, sparse ? 110 : 138);
    const sy = rng.range(0, h);
    const bright = rng.chance(sparse ? 0.72 : 0.58);
    const alpha = bright ? rng.range(sparse ? 0.52 : 0.68, 0.98) : rng.range(sparse ? 0.42 : 0.56, 0.88);
    g.fillStyle = bright ? `rgba(232,242,244,${alpha.toFixed(2)})` : `rgba(169,192,200,${alpha.toFixed(2)})`;
    for (const oy of [-h, 0, h]) g.fillRect(cx - sw * 0.5, sy + oy, sw, sl);
  }
  g.globalCompositeOperation = 'destination-out';
  const holes = sparse ? 95 : 58;
  for (let i = 0; i < holes; i++) {
    const hx = rng.range(0, w);
    const hy = rng.range(0, h);
    const rx = rng.range(sparse ? 4 : 3, sparse ? 12 : 9);
    const ry = rng.range(14, 46);
    g.fillStyle = 'rgba(0,0,0,1)';
    for (const oy of [-h, 0, h]) {
      g.beginPath();
      g.ellipse(hx, hy + oy, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (let y = 0; y < h; y += 8) {
    const bite = rng.range(3, sparse ? 20 : 14);
    g.fillRect(0, y, bite, 10);
    g.fillRect(w - bite, y, bite, 10);
  }
  g.globalCompositeOperation = 'source-over';
  return canvasTexture(c, { repeat: true, smooth: true });
}

/** 128 x 128 cutout foam ring texture with holes for outward-spreading pool ripples. */
function foamRingTexture() {
  const [w, h] = [128, 128];
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  const rng = makeRng(157);
  for (let band = 0; band < 4; band++) {
    const by = (band + 0.5) * (h / 4);
    for (let i = 0; i < 42; i++) {
      const bx = rng.range(0, w);
      const bw = rng.range(5, 22);
      const bh = rng.range(3, 12);
      const yy = by + rng.range(-10, 10);
      const bright = rng.chance(0.65);
      g.fillStyle = bright ? `rgba(232,242,244,${rng.range(0.55, 0.96).toFixed(2)})` : `rgba(169,192,200,${rng.range(0.45, 0.82).toFixed(2)})`;
      for (const ox of [-w, 0, w]) {
        for (const oy of [-h, 0, h]) {
          g.beginPath();
          g.ellipse(bx + ox, yy + oy, bw * 0.5, bh * 0.5, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 55; i++) {
    const hx = rng.range(0, w);
    const hy = rng.range(0, h);
    const rx = rng.range(3, 10);
    const ry = rng.range(3, 9);
    g.fillStyle = 'rgba(0,0,0,1)';
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        g.beginPath();
        g.ellipse(hx + ox, hy + oy, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.globalCompositeOperation = 'source-over';
  return canvasTexture(c, { repeat: true, smooth: true });
}

/** Deterministic coordinate hash in [-0.5, 0.5]. @param {number} a @param {number} b @param {number} seed */
function jitter(a, b, seed) {
  const s = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453;
  return (s - Math.floor(s)) - 0.5;
}

/** Triangle count for a mesh geometry. @param {THREE.BufferGeometry} geo */
const triCount = (geo) => (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;

/**
 * Irregular 9-sided faceted rock geometry (non-indexed, flat normals, unit diameter 1 m).
 * 36 triangles per instance; no boxes.
 */
function facetedRockGeometry() {
  const sides = 9;
  const rng = makeRng(313);
  const top = [0, 0.48, 0];
  const bot = [0, -0.44, 0];
  /** @type {number[][]} */
  const hi = [];
  /** @type {number[][]} */
  const lo = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 0.5) / sides) * Math.PI * 2;
    const r0 = 0.42 + rng.range(-0.08, 0.11);
    const r1 = 0.48 + rng.range(-0.08, 0.11);
    hi.push([Math.cos(a0) * r0, 0.18 + rng.range(-0.06, 0.08), Math.sin(a0) * r0]);
    lo.push([Math.cos(a1) * r1, -0.14 + rng.range(-0.06, 0.08), Math.sin(a1) * r1]);
  }
  const pos = [];
  const pushTri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    pushTri(top, hi[j], hi[i]);
    pushTri(hi[i], hi[j], lo[i]);
    pushTri(hi[j], lo[j], lo[i]);
    pushTri(bot, lo[i], lo[j]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** @param {THREE.Texture} map @param {{ value: number }} uScroll @param {number} speed @param {number} opacity @param {string} cacheKey */
function makeFallWaterMaterial(map, uScroll, speed, opacity, cacheKey) {
  const mat = psxLambert({
    map,
    vertexColors: true,
    baked: true,
    emissive: 0x10171a,
    alphaTest: 0.4,
    opacity,
    side: THREE.DoubleSide,
  });
  const basePatch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    basePatch.call(mat, shader, renderer);
    shader.uniforms.uScroll = uScroll;
    shader.uniforms.uLayerSpeed = { value: speed };
    shader.vertexShader = `attribute float aFallT;\nvarying float vFallT;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFallT = aFallT;');
    shader.fragmentShader = `uniform float uScroll;\nuniform float uLayerSpeed;\nvarying float vFallT;\n${shader.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>',
      )
      .replace(
        'blocky(map, vMapUv)',
        'blocky(map, vec2(vMapUv.x, vMapUv.y - uScroll * uLayerSpeed * (0.068 + 0.046 * vFallT)))',
      )
      .replace(
        'texture2D( map, vMapUv )',
        'texture2D( map, vec2(vMapUv.x, vMapUv.y - uScroll * uLayerSpeed * (0.068 + 0.046 * vFallT)) )',
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
  return mat;
}

/** @param {THREE.Texture} map @param {{ value: number }} uFoam */
function makeFoamRingMaterial(map, uFoam) {
  const mat = psxLambert({
    map,
    vertexColors: true,
    baked: true,
    emissive: 0x141e22,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });
  const basePatch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    basePatch.call(mat, shader, renderer);
    shader.uniforms.uFoam = uFoam;
    shader.vertexShader = `varying float vFoamR;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoamR = uv.y;');
    shader.fragmentShader = `uniform float uFoam;\nvarying float vFoamR;\n${shader.fragmentShader}`
      .replace(
        'blocky(map, vMapUv)',
        'blocky(map, vec2(vMapUv.x, vMapUv.y - uFoam))',
      )
      .replace(
        'texture2D( map, vMapUv )',
        'texture2D( map, vec2(vMapUv.x, vMapUv.y - uFoam) )',
      )
      .replace(
        '#include <alphatest_fragment>',
        'diffuseColor.a *= smoothstep(0.02, 0.16, vFoamR) * (1.0 - smoothstep(0.72, 1.0, vFoamR));\n#include <alphatest_fragment>',
      );
  };
  mat.customProgramCacheKey = () => 'psx-fall-foam-ring';
  return mat;
}

/** @param {number[]} pos @param {number[]} clr @param {number[]} a @param {number[]} b @param {number[]} c @param {THREE.Color} col */
function pushColorTri(pos, clr, a, b, c, col) {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  clr.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
}

/** @param {number[]} pos @param {number[]} clr @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d @param {THREE.Color} col */
function pushColorQuad(pos, clr, a, b, c, d, col) {
  pushColorTri(pos, clr, a, b, c, col);
  pushColorTri(pos, clr, a, c, d, col);
}

/** Axis-aligned box in local frame transformed into world arrays. @param {number[]} pos @param {number[]} clr @param {(lx:number,ly:number,lz:number)=>number[]} toW @param {number} cx @param {number} cy @param {number} cz @param {number} sx @param {number} sy @param {number} sz @param {THREE.Color} col */
function pushLocalBox(pos, clr, toW, cx, cy, cz, sx, sy, sz, col) {
  const x0 = cx - sx * 0.5;
  const x1 = cx + sx * 0.5;
  const y0 = cy - sy * 0.5;
  const y1 = cy + sy * 0.5;
  const z0 = cz - sz * 0.5;
  const z1 = cz + sz * 0.5;
  const p = (x, y, z) => toW(x, y, z);
  pushColorQuad(pos, clr, p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), col);
  pushColorQuad(pos, clr, p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), col);
  pushColorQuad(pos, clr, p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), col);
  pushColorQuad(pos, clr, p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), col);
  pushColorQuad(pos, clr, p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), col);
  pushColorQuad(pos, clr, p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), col);
}

/** @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {RockInstance[]} list @param {string} name */
function buildRockInstances(geo, mat, list, name) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    q.setFromEuler(e.set(r.pitch, r.yaw, r.roll));
    m.compose(p.set(r.x, r.y, r.z), q, s.set(r.sx, r.sy, r.sz));
    mesh.setMatrixAt(i, m);
    c.copy(ROCK_DRY).lerp(ROCK_WET, r.wet).multiplyScalar(r.tint);
    mesh.setColorAt(i, c);
  }
  mesh.computeBoundingSphere();
  mesh.name = name;
  return mesh;
}

export class WatersView {
  /**
   * @param {Waters} waters
   * @param {import('../render/bake.js').LightGrid} grid
   */
  constructor(waters, grid) {
    this.waters = waters;
    this.group = new THREE.Group();
    this.group.name = 'waters';
    /** @type {{ mesh: THREE.Object3D, x: number, z: number, reach: number }[]} */
    this.parts = [];
    this.stats = { rivers: 0, lakes: 0, falls: 0, triangles: 0, fallTriangles: 0, fallDrawCalls: 0 };
    this.waterMap = waterTexture();
    this.fallDenseMap = fallSheetTexture(false, 73);
    this.fallThinMap = fallSheetTexture(true, 139);
    this.foamMap = foamRingTexture();
    this.rockGeo = facetedRockGeometry();
    this.uScroll = { value: 0 };
    this.uFoam = { value: 0 };
    this.mist = waters.falls.length ? new Puffs(this.group, { smoke: 60, fire: 0, embers: 0 }) : null;
    this._mistDebt = 0;
    this._ledgeDebt = 0;
    this._roadDebt = 0;
    /** @type {number[]} */
    this._roadMistUntil = [];
    this._dtPending = 0;
    this._time = 0;
    /** @type {THREE.Mesh[]} */
    this._crowns = [];
    this.addRivers(grid);
    this.addRiverStones();
    this.addLakes(grid);
    this.addFalls(grid);
  }

  /** Number of currently active road mist puffs (capped at 6). */
  get roadMistCount() {
    this._roadMistUntil = this._roadMistUntil.filter((t) => t > this._time);
    return this._roadMistUntil.length;
  }

  /** @param {THREE.Object3D} mesh @param {number[][]} spots */
  put(mesh, spots) {
    const xs = spots.map((p) => p[0]);
    const zs = spots.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.parts.push({ mesh, x: (x0 + x1) / 2, z: (z0 + z1) / 2, reach: Math.hypot(x1 - x0, z1 - z0) / 2 });
    this.group.add(mesh);
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addRivers(grid) {
    const mat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    for (const w of this.waters.rivers) {
      const pos = [];
      const clr = [];
      const uv = [];
      const idx = [];
      let v = 0;
      const col = new THREE.Color();
      w.points.forEach((p, i) => {
        if (i) v += Math.hypot(p.x - w.points[i - 1].x, p.y - w.points[i - 1].y, p.z - w.points[i - 1].z) / 22;
        col.copy(DEEP).lerp(WHITE_WATER, Math.min(1, Math.max(0, (p.fall - 0.05) * 3.2)));
        for (const out of [-p.half[0], 0, p.half[1]]) {
          pos.push(p.x + p.nx * out, p.y, p.z + p.nz * out);
          clr.push(col.r, col.g, col.b);
          uv.push(out / 9, v);
        }
        if (i) for (const k of [0, 1]) idx.push(i * 3 + k - 3, i * 3 + k, i * 3 + k + 1, i * 3 + k - 3, i * 3 + k + 1, i * 3 + k - 2);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const n = geo.getAttribute('normal');
      for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
      const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
      mesh.name = `river-${w.id || 'stream'}`;
      this.stats.rivers++;
      this.stats.triangles += triCount(geo);
      this.put(mesh, w.points.map((p) => [p.x, p.z]));
    }
  }

  addRiverStones() {
    const list = this.waters.riverStones || [];
    if (!list.length) return;
    const mat = psxLambert({ vertexColors: true });
    const mesh = buildRockInstances(this.rockGeo, mat, list, 'river-bank-stones');
    this.stats.triangles += triCount(this.rockGeo) * list.length;
    this.group.add(mesh);
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addLakes(grid) {
    const mat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    for (const lake of this.waters.lakes) {
      const pos = [lake.x, lake.level, lake.z];
      const clr = [LAKE_DEEP.r, LAKE_DEEP.g, LAKE_DEEP.b];
      const uv = [0, 0];
      const idx = [];
      const ring = lake.polygon?.length
        ? lake.polygon
        : Array.from({ length: 28 }, (_, i) => {
            const a = (i / 28) * Math.PI * 2;
            return [lake.x + Math.cos(a) * lake.r, lake.z + Math.sin(a) * lake.r];
          });
      ring.forEach(([x, z], i) => {
        pos.push(x, lake.level, z);
        clr.push(LAKE_EDGE.r, LAKE_EDGE.g, LAKE_EDGE.b);
        uv.push((x - lake.x) / 24, (z - lake.z) / 24);
        idx.push(0, i + 1, ((i + 1) % ring.length) + 1);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const n = geo.getAttribute('normal');
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
      const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
      mesh.name = `lake-${lake.id || 'basin'}`;
      this.stats.lakes++;
      this.stats.triangles += triCount(geo);
      this.put(mesh, ring);
    }
  }

  /** @param {import('../render/bake.js').LightGrid} grid */
  addFalls(grid) {
    const rockMat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
    const instRockMat = psxLambert({ vertexColors: true });
    const denseMat = makeFallWaterMaterial(this.fallDenseMap, this.uScroll, 1.0, 1.0, 'psx-fall-water-dense');
    const thinMat = makeFallWaterMaterial(this.fallThinMap, this.uScroll, 1.4, 0.92, 'psx-fall-water-thin');
    const poolMat = psxLambert({ map: this.waterMap, vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });
    const foamMat = makeFoamRingMaterial(this.foamMap, this.uFoam);
    const lensMat = psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide });

    for (const fall of this.waters.falls) {
      if (fall.twoStep) {
        this.addTwoStepFall(fall, { rockMat, instRockMat, denseMat, thinMat, poolMat, foamMat, lensMat }, grid);
      } else {
        const legacyStrand = psxLambert({ map: this.fallDenseMap, vertexColors: true, emissive: 0x10171a, alphaTest: 0.4, side: THREE.DoubleSide });
        this.addFallWall(fall, rockMat, grid);
        this.addFallStrands(fall, legacyStrand);
        this.addFallPool(fall, poolMat, foamMat, grid);
      }
      this.stats.falls++;
    }
    if (this.mist && this.waters.falls.some((f) => f.twoStep)) {
      this.stats.fallDrawCalls += 1;
      this.stats.fallTriangles += this.mist.nSmoke * 2;
    }
  }

  /**
   * Adds a complete road-anchored two-step fall within 8 draw calls and under 9,000 triangles.
   * @param {FallWater} fall
   * @param {{ rockMat: THREE.Material, instRockMat: THREE.Material, denseMat: THREE.Material, thinMat: THREE.Material, poolMat: THREE.Material, foamMat: THREE.Material, lensMat: THREE.Material }} mats
   * @param {import('../render/bake.js').LightGrid} grid
   */
  addTwoStepFall(fall, mats, grid) {
    const spots = [
      [fall.roadX - 30, fall.roadZ - 30],
      [fall.roadX + 30, fall.roadZ + 30],
      [fall.x - 30, fall.z - 30],
      [fall.x + 30, fall.z + 30],
    ];
    const addMesh = (mesh, tris) => {
      this.stats.triangles += tris;
      this.stats.fallTriangles += tris;
      this.stats.fallDrawCalls += 1;
      this.put(mesh, spots);
    };

    const solidMesh = this.buildFallSolid(fall, mats.rockMat, grid);
    addMesh(solidMesh, triCount(solidMesh.geometry));

    const rocks = [...(fall.looseBlocks || []), ...(fall.boulders || [])];
    if (rocks.length) {
      const rockInst = buildRockInstances(this.rockGeo, mats.instRockMat, rocks, `fall-rocks-${fall.id}`);
      addMesh(rockInst, triCount(this.rockGeo) * rocks.length);
    }

    const denseMesh = this.buildFallWaterMesh(fall, 0, mats.denseMat, grid, `fall-water-dense-${fall.id}`);
    addMesh(denseMesh, triCount(denseMesh.geometry));

    const thinMesh = this.buildFallWaterMesh(fall, 0.5, mats.thinMat, grid, `fall-water-thin-${fall.id}`);
    addMesh(thinMesh, triCount(thinMesh.geometry));

    const poolMesh = this.buildUnevenPoolMesh(fall, mats.poolMat, grid);
    addMesh(poolMesh, triCount(poolMesh.geometry));

    const foamMesh = this.buildFoamRingMesh(fall, mats.foamMat, grid);
    addMesh(foamMesh, triCount(foamMesh.geometry));

    const lensMesh = this.buildFloodLensesMesh(fall, mats.lensMat);
    if (lensMesh) addMesh(lensMesh, triCount(lensMesh.geometry));
  }

  /**
   * Draw call 1: rock skin with flat normals + ledge rim + stone culvert arches & rims + stone parapets + flood lamp housings.
   * @param {FallWater} fall @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid
   */
  buildFallSolid(fall, mat, grid) {
    const pos = [];
    const clr = [];
    const rg = fall.rockGrid;
    const stride = rg.cols + 1;
    const col = new THREE.Color();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const nrm = new THREE.Vector3();

    const addRockTri = (i0, i1, i2, seed) => {
      a.set(rg.x[i0], rg.y[i0], rg.z[i0]);
      b.set(rg.x[i1], rg.y[i1], rg.z[i1]);
      c.set(rg.x[i2], rg.y[i2], rg.z[i2]);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      nrm.crossVectors(ab, ac).normalize();
      if (nrm.y < 0 && Math.abs(nrm.y) > 0.7) nrm.negate();
      const mu = (rg.uVals[i0] + rg.uVals[i1] + rg.uVals[i2]) / 3;
      const md = (rg.dVals[i0] + rg.dVals[i1] + rg.dVals[i2]) / 3;
      const upperWet = Math.abs(mu) < 6.4 && md >= 47 && md <= 68;
      const lowerWet = Math.abs(mu) < 8.4 && md >= 30 && md <= 49;
      const poolWet = md <= 36 && Math.abs(mu) < 14;
      const wet = upperWet ? 0.92 : lowerWet ? 0.88 : poolWet ? 0.7 : 0;
      const moss = Math.max(0, Math.min(1, (nrm.y - 0.58) * 2.4)) * (1 - wet * 0.65);
      col.copy(ROCK_DRY).lerp(ROCK_MOSS, moss).lerp(ROCK_WET, wet);
      const shade = 0.84 + (jitter(mu, md, seed) + 0.5) * 0.3;
      col.multiplyScalar(shade);
      pushColorTri(pos, clr, [a.x, a.y, a.z], [b.x, b.y, b.z], [c.x, c.y, c.z], col);
    };

    for (let r = 0; r < rg.rows; r++) {
      for (let c0 = 0; c0 < rg.cols; c0++) {
        const i00 = r * stride + c0;
        const i10 = i00 + 1;
        const i01 = i00 + stride;
        const i11 = i01 + 1;
        addRockTri(i00, i10, i11, 17);
        addRockTri(i00, i11, i01, 29);
      }
    }

    const toRoadW = (u, y, d) => [fall.roadX + fall.tx * u + fall.lx * d, y, fall.roadZ + fall.tz * u + fall.lz * d];

    if (fall.ledge) {
      const l = fall.ledge;
      const hw = l.width * 0.5;
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        const u0 = -hw + (l.width * i) / segs;
        const u1 = -hw + (l.width * (i + 1)) / segs;
        const bump = (jitter(i, 3, 41) + 0.5) * 0.5;
        const topY = l.yRim + bump * 0.35;
        const fD = l.dFront + (jitter(i, 5, 43) * 0.7);
        col.copy(ROCK_WET).lerp(ROCK_MOSS, 0.25 + jitter(i, 7, 47) * 0.2);
        pushColorQuad(pos, clr, toRoadW(u0, l.yBed - 1.2, fD - 0.8), toRoadW(u1, l.yBed - 1.2, fD - 0.8), toRoadW(u1, topY, fD), toRoadW(u0, topY, fD), col);
        pushColorQuad(pos, clr, toRoadW(u0, topY, fD), toRoadW(u1, topY, fD), toRoadW(u1, topY, fD + 1.2), toRoadW(u0, topY, fD + 1.2), col);
        pushColorQuad(pos, clr, toRoadW(u0, l.yBed, l.dBack), toRoadW(u1, l.yBed, l.dBack), toRoadW(u1, l.yBed, fD + 0.8), toRoadW(u0, l.yBed, fD + 0.8), ROCK_WET);
      }
    }

    for (const arch of fall.arches || []) this.appendStoneArch(pos, clr, fall, arch);
    for (const p of fall.parapets || []) this.appendStoneParapet(pos, clr, p);

    for (const fl of fall.floodLights || []) {
      const yaw = Math.atan2(fl.tx, fl.tz);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const toW = (lx, ly, lz) => [fl.x + rx * lx + fx * lz, fl.y - 0.2 + ly, fl.z + rz * lx + fz * lz];
      pushLocalBox(pos, clr, toW, 0, -0.1, 0, 0.42, 0.55, 0.42, STONE_DARK);
      pushLocalBox(pos, clr, toW, 0, 0.22, 0.04, 0.62, 0.44, 0.52, LAMP_BODY);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
    mesh.name = `fall-solid-${fall.id}`;
    return mesh;
  }

  /**
   * Adds one dark stone culvert arch with cut-stone voussoir rim, headwall, and flanking wing walls.
   * @param {number[]} pos @param {number[]} clr @param {FallWater} fall @param {CulvertArch} arch
   */
  appendStoneArch(pos, clr, fall, arch) {
    const hw = arch.width * 0.5;
    const h = arch.height;
    const springY = arch.yFloor + h - hw * 0.72;
    const archRise = arch.yFloor + h - springY;
    const fx = arch.outX;
    const fz = arch.outZ;
    const rx = fz;
    const rz = -fx;
    const toW = (lx, ly, lz) => [arch.x + rx * lx + fx * lz, ly, arch.z + rz * lx + fz * lz];
    const segs = 8;
    /** @type {number[][]} */
    const inner = [];
    /** @type {number[][]} */
    const outer = [];
    inner.push([-hw, arch.yFloor]);
    outer.push([-hw - 0.55, arch.yFloor]);
    for (let k = 0; k <= segs; k++) {
      const ang = Math.PI - (k / segs) * Math.PI;
      const ix = Math.cos(ang) * hw;
      const iy = springY + Math.sin(ang) * archRise;
      const ox = Math.cos(ang) * (hw + 0.58);
      const oy = springY + Math.sin(ang) * (archRise + 0.58);
      inner.push([ix, iy]);
      outer.push([ox, oy]);
    }
    inner.push([hw, arch.yFloor]);
    outer.push([hw + 0.55, arch.yFloor]);

    const backZ = -1.6;
    const wallZ = 0.0;
    const rimZ = 0.36;
    const headH = arch.yFloor + h + 0.55;
    const col = new THREE.Color();

    for (let k = 0; k < inner.length - 1; k++) {
      const a0 = inner[k];
      const a1 = inner[k + 1];
      pushColorQuad(pos, clr, toW(a0[0], a0[1], wallZ), toW(a1[0], a1[1], wallZ), toW(a1[0], a1[1], backZ), toW(a0[0], a0[1], backZ), ARCH_VOID);
      pushColorQuad(pos, clr, toW(a0[0], a0[1], backZ), toW(a1[0], a1[1], backZ), toW(0, arch.yFloor, backZ), toW(0, arch.yFloor, backZ), ARCH_VOID);
      const o0 = outer[k];
      const o1 = outer[k + 1];
      col.copy(k % 2 === 0 ? STONE_CUT : STONE_DARK).multiplyScalar(0.92 + (jitter(k, arch.d, 61) + 0.5) * 0.16);
      pushColorQuad(pos, clr, toW(a0[0], a0[1], rimZ), toW(a1[0], a1[1], rimZ), toW(o1[0], o1[1], rimZ), toW(o0[0], o0[1], rimZ), col);
      pushColorQuad(pos, clr, toW(a0[0], a0[1], wallZ), toW(a0[0], a0[1], rimZ), toW(a1[0], a1[1], rimZ), toW(a1[0], a1[1], wallZ), col);
      pushColorQuad(pos, clr, toW(o1[0], o1[1], wallZ), toW(o1[0], o1[1], rimZ), toW(o0[0], o0[1], rimZ), toW(o0[0], o0[1], wallZ), col);
    }

    pushColorQuad(pos, clr, toW(-hw, arch.yFloor, backZ), toW(hw, arch.yFloor, backZ), toW(hw, arch.yFloor, rimZ), toW(-hw, arch.yFloor, rimZ), ARCH_VOID);
    for (const side of [-1, 1]) {
      const x0 = side * (hw + 0.52);
      const x1 = side * (hw + 3.2);
      const loX = Math.min(x0, x1);
      const hiX = Math.max(x0, x1);
      pushColorQuad(pos, clr, toW(loX, arch.yFloor - 0.8, wallZ), toW(hiX, arch.yFloor - 0.8, wallZ), toW(hiX, headH, wallZ), toW(loX, headH, wallZ), STONE_DARK);
      pushColorQuad(pos, clr, toW(loX, headH, wallZ), toW(hiX, headH, wallZ), toW(hiX, headH, wallZ - 1.8), toW(loX, headH, wallZ - 1.8), STONE_CUT);
      pushColorQuad(pos, clr, toW(x0, arch.yFloor - 0.8, wallZ), toW(x1, arch.yFloor - 0.8, wallZ + 2.2), toW(x1, arch.yFloor + 1.1, wallZ + 2.2), toW(x0, headH, wallZ), STONE_DARK);
    }
    pushColorQuad(pos, clr, toW(-hw - 0.6, arch.yFloor + h + 0.15, wallZ), toW(hw + 0.6, arch.yFloor + h + 0.15, wallZ), toW(hw + 0.6, headH, wallZ), toW(-hw - 0.6, headH, wallZ), STONE_CUT);
    pushColorQuad(pos, clr, toW(-hw - 0.6, headH, wallZ), toW(hw + 0.6, headH, wallZ), toW(hw + 0.6, headH, wallZ - 2.2), toW(-hw - 0.6, headH, wallZ - 2.2), STONE_CUT);

    if (arch.d > 0) {
      for (const side of [-1, 1]) {
        const cx = side * (hw + 0.35);
        pushLocalBox(pos, clr, toW, cx, arch.yFloor + 0.9, 1.0, 0.7, 2.2, 2.0, ROCK_WET);
      }
    }
    void fall;
  }

  /** @param {number[]} pos @param {number[]} clr @param {import('./waters.js').ParapetBox} p */
  appendStoneParapet(pos, clr, p) {
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const toW = (lx, ly, lz) => [p.x + lx * c + lz * s, ly, p.z - lx * s + lz * c];
    const h = p.y1 - p.y0;
    const cy = p.y0 + h * 0.5;
    pushLocalBox(pos, clr, toW, 0, cy - 0.06, 0, p.hx * 2, h - 0.12, p.hz * 2, STONE_DARK);
    pushLocalBox(pos, clr, toW, 0, p.y1 - 0.06, 0, p.hx * 2 + 0.14, 0.12, p.hz * 2 + 0.16, STONE_CUT);
    for (const endZ of [-p.hz + 0.35, p.hz - 0.35]) {
      pushLocalBox(pos, clr, toW, 0, p.y1 + 0.06, endZ, p.hx * 2 + 0.18, 0.16, 0.7, STONE_CUT);
    }
  }

  /**
   * Builds either the dense inner water layer (frontOff = 0) or the thin faster front layer (frontOff = 0.5).
   * @param {FallWater} fall @param {number} frontOff @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid @param {string} name
   */
  buildFallWaterMesh(fall, frontOff, mat, grid, name) {
    const pos = [];
    const clr = [];
    const uv = [];
    const fallT = [];
    const idx = [];
    const col = new THREE.Color();
    const toW = (u, y, d) => [fall.roadX + fall.tx * u + fall.lx * (d - frontOff), y, fall.roadZ + fall.tz * u + fall.lz * (d - frontOff)];
    const stepById = new Map((fall.steps || []).map((st) => [st.id, st]));

    const pushVert = (u, y, d, vColor, uu, vv, tVal) => {
      const w = toW(u, y, d);
      pos.push(w[0], w[1], w[2]);
      clr.push(vColor.r, vColor.g, vColor.b);
      uv.push(uu, vv);
      fallT.push(tVal);
    };

    for (const sh of fall.sheets || []) {
      const rows = sh.rows;
      const base = pos.length / 3;
      const cols = rows[0].length;
      const st = stepById.get(sh.stepId);
      const drop = st ? st.yLip - st.yFoot : 20;
      for (let r = 0; r < rows.length; r++) {
        const f = r / (rows.length - 1);
        for (let c = 0; c < cols; c++) {
          const pt = rows[r][c];
          col.copy(FALL_PALE).lerp(FALL_WHITE, 0.55 + 0.35 * f);
          const uTile = c / (cols - 1);
          const vTile = ((st ? st.yLip : pt.y) - pt.y) / 11;
          pushVert(pt.u, pt.y, pt.d, col, uTile * 2.2, vTile, Math.max(0, Math.min(1, ((st ? st.yLip : pt.y) - pt.y) / drop)));
        }
      }
      for (let r = 0; r < rows.length - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = base + r * cols + c;
          const b = a + 1;
          const d = a + cols;
          const e = d + 1;
          idx.push(a, b, e, a, e, d);
        }
      }
    }

    for (const tg of fall.tongues || []) {
      const st = stepById.get(tg.stepId);
      const drop = st ? st.yLip - st.yFoot : 20;
      const isLower = tg.stepId === 'lower';
      const base = pos.length / 3;
      const uSeed = hashPhase(tg.id);
      for (let i = 0; i < tg.pts.length; i++) {
        const pt = tg.pts[i];
        const f = i / Math.max(1, tg.pts.length - 1);
        const tVal = st ? Math.max(0, Math.min(1, (st.yLip - pt.y) / drop)) : f;
        const hw = tg.width * 0.5 * (0.85 + 0.38 * f) * (frontOff > 0 ? 1.08 : 1.0);
        const bulge = isLower ? 0.14 : 0.2;
        col.copy(FALL_PALE).lerp(FALL_WHITE, Math.min(1, 0.38 + tVal * 0.58 + (frontOff > 0 ? 0.12 : 0)));
        const vTile = ((st ? st.yLip : pt.y) - pt.y) / 11;
        pushVert(pt.u - hw, pt.y, pt.d, col, uSeed, vTile, tVal);
        pushVert(pt.u, pt.y, pt.d - bulge, col, uSeed + 0.5, vTile, tVal);
        pushVert(pt.u + hw, pt.y, pt.d, col, uSeed + 1.0, vTile, tVal);
        if (i > 0) {
          const r0 = base + (i - 1) * 3;
          const r1 = base + i * 3;
          idx.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
          idx.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1);
        }
      }
    }

    if (frontOff === 0) {
      if (fall.ledge) {
        const l = fall.ledge;
        const hw = l.width * 0.5;
        const base = pos.length / 3;
        col.copy(FALL_PALE).lerp(FALL_WHITE, 0.45);
        pushVert(-hw, l.yWater, l.dFront, col, 0, 0, 0.2);
        pushVert(hw, l.yWater, l.dFront, col, 2.0, 0, 0.2);
        pushVert(hw, l.yWater, l.dBack, col, 2.0, 1.0, 0.05);
        pushVert(-hw, l.yWater, l.dBack, col, 0, 1.0, 0.05);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }

      for (const fan of fall.fans || []) {
        const base = pos.length / 3;
        const hw = fan.width * 0.5;
        col.copy(FALL_WHITE);
        pushVert(fan.u - hw * 0.25, fan.y + 0.4, fan.d, col, 0.2, 0, 0.5);
        pushVert(fan.u + hw * 0.25, fan.y + 0.4, fan.d, col, 0.8, 0, 0.5);
        pushVert(fan.u - hw, fan.y - fan.height, fan.d - fan.flare, col, 0, 0.65, 0.85);
        pushVert(fan.u, fan.y - fan.height * 0.85, fan.d - fan.flare * 1.15, col, 0.5, 0.65, 0.85);
        pushVert(fan.u + hw, fan.y - fan.height, fan.d - fan.flare, col, 1, 0.65, 0.85);
        idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 1, base + 4, base + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aFallT', new THREE.Float32BufferAttribute(fallT, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
    mesh.name = name;
    return mesh;
  }

  /** @param {FallWater} fall @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid */
  buildUnevenPoolMesh(fall, mat, grid) {
    const ring = fall.poolPolygon || [];
    const y = fall.foot + 0.04;
    const pos = [fall.poolX, y, fall.poolZ];
    const clr = [FALL_PALE.r, FALL_PALE.g, FALL_PALE.b];
    const uv = [0, 0];
    const idx = [];
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const mx = (fall.poolX + ring[i][0]) * 0.5;
      const mz = (fall.poolZ + ring[i][1]) * 0.5;
      pos.push(mx, y, mz);
      clr.push(DEEP.r, DEEP.g, DEEP.b);
      uv.push((mx - fall.poolX) / 14, (mz - fall.poolZ) / 14);
    }
    for (let i = 0; i < n; i++) {
      const [x, z] = ring[i];
      pos.push(x, y, z);
      clr.push(LAKE_EDGE.r, LAKE_EDGE.g, LAKE_EDGE.b);
      uv.push((x - fall.poolX) / 14, (z - fall.poolZ) / 14);
    }
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      idx.push(0, 1 + i, 1 + next);
      const a = 1 + i;
      const b = 1 + next;
      const c = 1 + n + i;
      const d = 1 + n + next;
      idx.push(a, c, d, a, d, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.getAttribute('normal');
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
    mesh.name = `fall-pool-${fall.id}`;
    return mesh;
  }

  /** @param {FallWater} fall @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid */
  buildFoamRingMesh(fall, mat, grid) {
    const cx = fall.strikeX ?? fall.poolX;
    const cz = fall.strikeZ ?? fall.poolZ;
    const y = fall.foot + 0.08;
    const segs = 24;
    const rings = 2;
    const innerR = 1.6;
    const outerR = 10.6;
    const pos = [];
    const clr = [];
    const uv = [];
    const idx = [];
    for (let r = 0; r <= rings; r++) {
      const f = r / rings;
      const rad = innerR + (outerR - innerR) * f;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const wob = 1 + Math.sin(a * 3 + 0.5) * 0.14 + Math.cos(a * 5 - 0.8) * 0.08;
        const rr = rad * wob;
        pos.push(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr);
        clr.push(FALL_WHITE.r, FALL_WHITE.g, FALL_WHITE.b);
        uv.push((i / segs) * 2.5, f);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let i = 0; i < segs; i++) {
        const a = r * stride + i;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        idx.push(a, d, e, a, e, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.getAttribute('normal');
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
    mesh.name = `fall-foam-ring-${fall.id}`;
    return mesh;
  }

  /** @param {FallWater} fall @param {THREE.Material} mat */
  buildFloodLensesMesh(fall, mat) {
    const lights = fall.floodLights || [];
    if (!lights.length) return null;
    const pos = [];
    const clr = [];
    const col = new THREE.Color();
    for (const fl of lights) {
      const yaw = Math.atan2(fl.tx, fl.tz);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const toW = (lx, ly, lz) => [fl.x + rx * lx + fx * lz, fl.y + ly, fl.z + rz * lx + fz * lz];
      const mx = Math.max(fl.c[0], fl.c[1], fl.c[2], 1e-4);
      col.setRGB(fl.c[0] / mx, fl.c[1] / mx, fl.c[2] / mx);
      pushColorQuad(pos, clr, toW(-0.24, -0.14, 0.31), toW(0.24, -0.14, 0.31), toW(0.24, 0.14, 0.31), toW(-0.24, 0.14, 0.31), col);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `fall-flood-lenses-${fall.id}`;
    return mesh;
  }

  /** @param {FallWater} fall @param {THREE.Material} mat @param {import('../render/bake.js').LightGrid} grid */
  addFallWall(fall, mat, grid) {
    const profile = fallWallProfile(fall);
    const cols = 12;
    const rows = profile.steps.length;
    const pos = [];
    const clr = [];
    const idx = [];
    const col = new THREE.Color();
    const toWorld = (lx, ly, lz) => [fall.x + fall.rx * lx + fall.fx * lz, fall.foot + ly, fall.z + fall.rz * lx + fall.fz * lz];
    for (let r = 0; r < rows; r++) {
      const step = profile.steps[r];
      const vNorm = r / (rows - 1);
      for (let c = 0; c <= cols; c++) {
        const uNorm = c / cols - 0.5;
        const lx = uNorm * profile.halfW * 2;
        const edge = Math.abs(uNorm) * 2;
        const wing = edge * edge * 4.4;
        const jz = jitter(c, r, fall.x) * (r === rows - 1 ? 0.6 : 1.7);
        const jy = r === 0 || r === rows - 1 ? 0 : jitter(c, r, fall.z + 7) * 0.85;
        const centerCut = Math.max(0, 1 - edge * 1.45) * (1 - Math.abs(vNorm - 0.35) * 1.6);
        const lz = step.z + wing - Math.max(0, centerCut) * 1.8 + jz;
        const [wx, wy, wz] = toWorld(lx, step.y + jy, lz);
        pos.push(wx, wy, wz);
        const wet = Math.max(0, Math.min(1, 1 - edge * 0.75)) * (1 - Math.max(0, vNorm - 0.65) * 1.4);
        col.copy(ROCK_DRY).lerp(ROCK_MOSS, Math.max(0, Math.min(1, 0.35 + edge * 0.45))).lerp(ROCK_WET, wet);
        const shade = 0.84 + (jitter(c, r, 19) + 0.5) * 0.28;
        clr.push(col.r * shade, col.g * shade, col.b * shade);
      }
    }
    const stride = cols + 1;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * stride + c;
        idx.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride);
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setIndex(idx);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(bakeGeometry(geo, grid), mat);
    mesh.name = `fall-wall-${fall.id}`;
    this.stats.triangles += triCount(geo);
    this.put(mesh, [[fall.x - profile.halfW, fall.z - 12], [fall.x + profile.halfW, fall.z + 6]]);
  }

  /** @param {FallWater} fall @param {THREE.Material} mat */
  addFallStrands(fall, mat) {
    const pos = [];
    const clr = [];
    const uv = [];
    const idx = [];
    const col = new THREE.Color();
    let base = 0;
    for (let s = 0; s < fall.strands; s++) {
      const arc = fallArc(fall, s, 14);
      for (let i = 0; i < arc.length; i++) {
        const pt = arc[i];
        col.copy(FALL_PALE).lerp(FALL_WHITE, Math.min(1, pt.t * 1.15));
        for (let k = -1; k <= 1; k++) {
          const out = k * pt.w * 0.5;
          pos.push(pt.x + fall.rx * out, pt.y, pt.z + fall.rz * out);
          clr.push(col.r, col.g, col.b);
          uv.push(s * 0.37 + (k + 1) * 0.45, pt.t * 2.8);
        }
        if (i > 0) {
          const r0 = base + (i - 1) * 3;
          const r1 = base + i * 3;
          for (const k of [0, 1]) idx.push(r0 + k, r1 + k, r1 + k + 1, r0 + k, r1 + k + 1, r0 + k + 1);
        }
      }
      base += arc.length * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `fall-strands-${fall.id}`;
    this.stats.triangles += triCount(geo);
    this.put(mesh, [[fall.x, fall.z], [fall.poolX, fall.poolZ]]);
  }

  /** @param {FallWater} fall @param {THREE.Material} poolMat @param {THREE.Material} foamMat @param {import('../render/bake.js').LightGrid} grid */
  addFallPool(fall, poolMat, foamMat, grid) {
    const segs = 24;
    const pos = [fall.poolX, fall.foot + 0.04, fall.poolZ];
    const clr = [WHITE_WATER.r, WHITE_WATER.g, WHITE_WATER.b];
    const uv = [0, 0];
    const idx = [];
    const col = new THREE.Color();
    for (let ring = 1; ring <= 2; ring++) {
      const r = fall.poolRadius * (ring === 1 ? 0.48 : 1);
      col.copy(ring === 1 ? WHITE_WATER : DEEP);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const x = fall.poolX + Math.cos(a) * r;
        const z = fall.poolZ + Math.sin(a) * r;
        pos.push(x, fall.foot + 0.04, z);
        clr.push(col.r, col.g, col.b);
        uv.push((x - fall.poolX) / 14, (z - fall.poolZ) / 14);
      }
    }
    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      idx.push(0, 1 + i, 1 + next);
      idx.push(1 + i, 1 + segs + i, 1 + segs + next, 1 + i, 1 + segs + next, 1 + next);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const n = geo.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const pool = new THREE.Mesh(bakeGeometry(geo, grid), poolMat);
    pool.name = `fall-pool-${fall.id}`;
    this.stats.triangles += triCount(geo);
    this.put(pool, [[fall.poolX - fall.poolRadius, fall.poolZ - fall.poolRadius], [fall.poolX + fall.poolRadius, fall.poolZ + fall.poolRadius]]);
    void foamMat;
  }

  /** @param {number} dt */
  step(dt) {
    this._time += dt;
    this.waterMap.offset.y = (this.waterMap.offset.y - dt * 0.16) % 1;
    this.uScroll.value += dt * 9.0;
    this.uFoam.value = (this.uFoam.value + dt * 0.36) % 1;
    this._dtPending = Math.min(0.1, this._dtPending + dt);
  }

  /** Per frame. @param {THREE.Camera} camera @param {ReturnType<typeof import('../render/daylight.js').skyLook>} look */
  update(camera, look) {
    const eye = camera.position;
    for (const p of this.parts) p.mesh.visible = Math.hypot(p.x - eye.x, p.z - eye.z) < NEAR + p.reach;
    if (!this.mist) return;
    const dt = this._dtPending;
    this._dtPending = 0;
    if (dt <= 0) return;
    let active = false;
    this.mist.setKey(look.lightDir, look.keyColor);
    this._roadMistUntil = this._roadMistUntil.filter((t) => t > this._time);

    for (const fall of this.waters.falls) {
      if (Math.hypot(fall.poolX - eye.x, fall.poolZ - eye.z) >= NEAR) continue;
      active = true;
      const sx = fall.strikeX ?? fall.x + fall.fx * Math.min(fall.poolRadius * 0.65, 6.2);
      const sz = fall.strikeZ ?? fall.z + fall.fz * Math.min(fall.poolRadius * 0.65, 6.2);
      this._mistDebt += dt * 11;
      while (this._mistDebt >= 1) {
        this._mistDebt -= 1;
        this.mist.smoke({
          x: sx + (Math.random() - 0.5) * 11,
          y: fall.foot + 0.5 + Math.random() * 0.9,
          z: sz + (Math.random() - 0.5) * 6,
          vx: fall.fx * (1.2 + Math.random() * 1.4),
          vy: 1.4 + Math.random() * 1.3,
          vz: fall.fz * (1.2 + Math.random() * 1.4),
          life: 2.2,
          s0: 1.8,
          s1: 5.6,
          alpha: 0.34,
          c0: [0.88, 0.93, 0.95],
          c1: [0.92, 0.96, 0.98],
          groundY: fall.foot,
          drag: 1.25,
        });
      }
      if (fall.twoStep && fall.ledge && fall.roadX !== undefined && fall.roadZ !== undefined) {
        this._ledgeDebt += dt * 4.5;
        while (this._ledgeDebt >= 1) {
          this._ledgeDebt -= 1;
          const lu = (Math.random() - 0.5) * 9.0;
          const ld = 49.5 + (Math.random() - 0.5) * 2.5;
          this.mist.smoke({
            x: fall.roadX + fall.tx * lu + fall.lx * ld,
            y: fall.ledge.yWater + 0.4 + Math.random() * 0.5,
            z: fall.roadZ + fall.tz * lu + fall.lz * ld,
            vx: fall.fx * (0.8 + Math.random() * 0.8),
            vy: 0.9 + Math.random() * 0.8,
            vz: fall.fz * (0.8 + Math.random() * 0.8),
            life: 1.8,
            s0: 1.4,
            s1: 4.2,
            alpha: 0.24,
            c0: [0.88, 0.93, 0.95],
            c1: [0.92, 0.96, 0.98],
            groundY: fall.ledge.yWater,
            drag: 1.4,
          });
        }
        this._roadDebt += dt * 1.6;
        while (this._roadDebt >= 1) {
          this._roadDebt -= 1;
          if (this._roadMistUntil.length >= 6) break;
          const life = 3.6;
          const ru = (Math.random() - 0.5) * 14.0;
          const rd = 2.0 + Math.random() * 10.0;
          this.mist.smoke({
            x: fall.roadX + fall.tx * ru + fall.lx * rd,
            y: (fall.roadY ?? 190.0) + 0.55 + Math.random() * 0.7,
            z: fall.roadZ + fall.tz * ru + fall.lz * rd,
            vx: fall.fx * (1.0 + Math.random() * 0.6),
            vy: 0.25 + Math.random() * 0.35,
            vz: fall.fz * (1.0 + Math.random() * 0.6),
            life,
            s0: 2.6,
            s1: 6.4,
            alpha: 0.14,
            c0: [0.88, 0.93, 0.95],
            c1: [0.92, 0.96, 0.98],
            groundY: fall.roadY ?? 190.0,
            drag: 1.5,
          });
          this._roadMistUntil.push(this._time + life * 1.15);
        }
      }
    }
    if (active || this.mist.counts.smoke > 0) this.mist.step(dt);
  }
}

/** @param {string} id */
function hashPhase(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
  return ((h >>> 0) % 1000) / 1000;
}
