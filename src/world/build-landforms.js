// @ts-check
/**
 * Meshes for Kuroshio Coast landforms (`kuroshio/landforms.js`). Stays within 8 draw calls total:
 * `stacks-rock`, `stacks-foam`, `stacks-pines`, `landforms-rock`, `landforms-detail`,
 * `landforms-water`, `landforms-glow`, and `pools-steam`.
 */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { FOLIAGE_TILES, foliageAtlas, foliageUv } from '../render/foliage.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import {
  FOAM_AMP,
  FOAM_BASE,
  FOAM_COLOR,
  FOAM_PERIOD,
  TIME_WRAP,
} from './ocean.js';
import {
  LANDFORM_DRAW,
  buildCaveGeometryData,
  buildLandslideGeometryData,
  buildPoolsGeometryData,
  buildStacksGeometryData,
  makeTriBuf,
} from './kuroshio/landforms.js';

/** @typedef {import('./kuroshio/landforms.js').LandformsData} LandformsData */
/** @typedef {import('./kuroshio/landforms.js').TriBuf} TriBuf */
/** @typedef {import('../render/bake.js').LightGrid} LightGrid */

const TILE_INDEX = Object.fromEntries(FOLIAGE_TILES.map((t, i) => [t, i]));

/** Soft radial steam puff texture matching `OkuyamaView`. */
function puffTexture() {
  const c = makeCanvas(64, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const glow = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  glow.addColorStop(0, 'rgba(255,255,255,0.75)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(c, { smooth: true });
}

/** @param {number} c */
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** @param {TriBuf} buf */
function triBufToGeo(buf) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
  const lin = new Float32Array(buf.col.length);
  for (let i = 0; i < buf.col.length; i++) lin[i] = srgbToLinear(buf.col[i]);
  geo.setAttribute('color', new THREE.BufferAttribute(lin, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** @param {TriBuf} buf @param {number} cx @param {number} y0 @param {number} y1 @param {number} cz @param {number} r0 @param {number} r1 @param {number[]} rgb */
function addPost(buf, cx, y0, y1, cz, r0, r1, rgb) {
  const sides = 6;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p0 = [cx + c0 * r0, y0, cz + s0 * r0];
    const p1 = [cx + c0 * r1, y1, cz + s0 * r1];
    const p2 = [cx + c1 * r1, y1, cz + s1 * r1];
    const p3 = [cx + c1 * r0, y0, cz + s1 * r0];
    buf.pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    buf.uv.push(i / sides, 0, i / sides, 1, (i + 1) / sides, 1, i / sides, 0, (i + 1) / sides, 1, (i + 1) / sides, 0);
    for (let k = 0; k < 6; k++) buf.col.push(rgb[0], rgb[1], rgb[2]);
  }
}

/**
 * Builds one low-poly windswept Japanese black pine perched on a sea stack, sharing `foliageAtlas`.
 * @param {{ pos: number[], nrm: number[], col: number[], uv: number[] }} out
 * @param {import('./kuroshio/landforms.js').PineSpec} p
 */
function addCoastalPine(out, p) {
  const rng = makeRng(p.seed);
  const [bu0, bv0, bu1, bv1] = foliageUv(TILE_INDEX.barkPine, 0.008);
  const [pu0, pv0, pu1, pv1] = foliageUv(TILE_INDEX.pine);
  const [nu0, nv0, nu1, nv1] = foliageUv(TILE_INDEX.needles, 0.008);
  const barkCol = [0.22, 0.16, 0.12];
  const leafDark = [0.09, 0.17, 0.10];
  const leafMid = [0.15, 0.27, 0.15];
  const leafLit = [0.22, 0.34, 0.19];

  const lx = Math.cos(p.leanYaw);
  const lz = Math.sin(p.leanYaw);
  const h = 5.4 * p.scale;
  const segs = 3;
  const sides = 5;
  /** @type {[number, number, number][]} */
  const spine = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const sway = t * t * p.lean * h;
    spine.push([p.x + lx * sway, p.y + t * h, p.z + lz * sway]);
  }
  const emitVert = (/** @type {number[]} */ v, /** @type {number[]} */ n, /** @type {number[]} */ c, /** @type {number} */ u, /** @type {number} */ vt) => {
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    out.pos.push(v[0], v[1], v[2]);
    out.nrm.push(n[0] / nl, n[1] / nl, n[2] / nl);
    out.col.push(c[0], c[1], c[2]);
    out.uv.push(u, vt);
  };
  for (let k = 0; k < segs; k++) {
    const a = spine[k];
    const b = spine[k + 1];
    const r0 = (0.34 - k * 0.08) * p.scale;
    const r1 = (0.26 - k * 0.07) * p.scale;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const v0 = [a[0] + c0 * r0, a[1], a[2] + s0 * r0];
      const v1 = [b[0] + c0 * r1, b[1], b[2] + s0 * r1];
      const v2 = [b[0] + c1 * r1, b[1], b[2] + s1 * r1];
      const v3 = [a[0] + c1 * r0, a[1], a[2] + s1 * r0];
      const n0 = [c0, 0.15, s0];
      const n1 = [c1, 0.15, s1];
      const u0 = bu0 + (bu1 - bu0) * (i / sides);
      const u1 = bu0 + (bu1 - bu0) * ((i + 1) / sides);
      emitVert(v0, n0, barkCol, u0, bv0);
      emitVert(v1, n0, barkCol, u0, bv1);
      emitVert(v2, n1, barkCol, u1, bv1);
      emitVert(v0, n0, barkCol, u0, bv0);
      emitVert(v2, n1, barkCol, u1, bv1);
      emitVert(v3, n1, barkCol, u1, bv0);
    }
  }

  // Tiered horizontal pine needle pads with a small opaque needle mass at the heart.
  const pads = [
    { t: 0.56, off: 1.5, r: 1.95 },
    { t: 0.78, off: -1.1, r: 1.75 },
    { t: 1.0, off: 0.3, r: 2.15 },
  ];
  for (const pad of pads) {
    const idx = Math.min(segs - 1, Math.floor(pad.t * segs));
    const f = pad.t * segs - idx;
    const cx = spine[idx][0] + (spine[idx + 1][0] - spine[idx][0]) * f + lx * pad.off * p.scale;
    const cy = spine[idx][1] + (spine[idx + 1][1] - spine[idx][1]) * f;
    const cz = spine[idx][2] + (spine[idx + 1][2] - spine[idx][2]) * f + lz * pad.off * p.scale;
    const rad = pad.r * p.scale;

    // Small dark crown heart so silhouette reads solidly from 1,200 m.
    const hr = rad * 0.55;
    const hh = 0.55 * p.scale;
    const hs = 6;
    const top = [cx, cy + hh, cz];
    const bot = [cx, cy - hh * 0.45, cz];
    for (let i = 0; i < hs; i++) {
      const a0 = (i / hs) * Math.PI * 2;
      const a1 = ((i + 1) / hs) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * hr, cy, cz + Math.sin(a0) * hr];
      const p1 = [cx + Math.cos(a1) * hr, cy, cz + Math.sin(a1) * hr];
      emitVert(top, [0, 1, 0], leafDark, (nu0 + nu1) * 0.5, nv1);
      emitVert(p1, [Math.cos(a1), 0.3, Math.sin(a1)], leafDark, nu1, nv0);
      emitVert(p0, [Math.cos(a0), 0.3, Math.sin(a0)], leafDark, nu0, nv0);
      emitVert(bot, [0, -1, 0], leafDark, (nu0 + nu1) * 0.5, nv0);
      emitVert(p0, [Math.cos(a0), -0.4, Math.sin(a0)], leafDark, nu0, nv1);
      emitVert(p1, [Math.cos(a1), -0.4, Math.sin(a1)], leafDark, nu1, nv1);
    }

    for (let c = 0; c < 4; c++) {
      const yaw = rng.range(0, Math.PI * 2) + (c * Math.PI) / 4;
      const tilt = c < 2 ? -Math.PI * 0.42 + rng.range(-0.1, 0.1) : rng.range(-0.3, 0.3);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, rng.range(-0.15, 0.15), 'YXZ'));
      const col = c === 0 ? leafLit : c === 3 ? leafDark : leafMid;
      const hw = rad * (c < 2 ? 1.1 : 0.9);
      const hCard = rad * (c < 2 ? 1.05 : 0.58);
      /** @type {[number, number][]} */
      const triPts = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      for (const [sx, sy] of triPts) {
        const v = new THREE.Vector3(sx * hw, sy * hCard, 0).applyQuaternion(q);
        const wp = [cx + v.x, cy + v.y + (c === 0 ? 0.25 : 0), cz + v.z];
        emitVert(wp, [v.x, v.y + rad * 0.5, v.z], col, sx < 0 ? pu0 : pu1, sy < 0 ? pv0 : pv1);
      }
    }
  }
}

/**
 * Builds the foam-ring geometry synced to `ocean.js` foam constants and swell period.
 * @param {import('./kuroshio/landforms.js').FoamRing[]} rings
 */
function buildFoamMesh(rings) {
  const pos = [];
  const uv = [];
  const center = [];
  const phase = [];
  const segs = 12;
  for (const ring of rings) {
    const ph = (ring.seed % 97) * 0.13;
    const inner = ring.r * 0.72;
    const outer = ring.r * 1.42;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      // Wound CCW viewed from +Y.
      const i0 = [ring.x + c0 * inner, ring.y, ring.z + s0 * inner];
      const o0 = [ring.x + c0 * outer, ring.y, ring.z + s0 * outer];
      const o1 = [ring.x + c1 * outer, ring.y, ring.z + s1 * outer];
      const i1 = [ring.x + c1 * inner, ring.y, ring.z + s1 * inner];
      pos.push(...i0, ...o1, ...o0, ...i0, ...i1, ...o1);
      uv.push(i / segs, 0, (i + 1) / segs, 1, i / segs, 1, i / segs, 0, (i + 1) / segs, 0, (i + 1) / segs, 1);
      for (let k = 0; k < 6; k++) {
        center.push(ring.x, ring.z, ring.r);
        phase.push(ph);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute('aRing', new THREE.BufferAttribute(new Float32Array(center), 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(phase), 1));
  geo.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    uLamp: { value: 0 },
    uFoamDay: { value: new THREE.Color(FOAM_COLOR.day) },
    uFoamNight: { value: new THREE.Color(FOAM_COLOR.night) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aRing;
      attribute float aPhase;
      varying vec2 vUv;
      varying float vPulse;
      void main() {
        float w = sin((6.2831853 * uTime) / ${FOAM_PERIOD.toFixed(2)} + aPhase * 0.35);
        float swell = (${FOAM_BASE.toFixed(2)} + ${FOAM_AMP.toFixed(2)} * w) / ${FOAM_BASE.toFixed(2)};
        vec2 rel = position.xz - aRing.xy;
        float push = mix(0.95, 1.0 + (swell - 1.0) * 0.32, uv.y);
        vec3 p = vec3(aRing.x + rel.x * push, position.y + 0.09 * w, aRing.y + rel.y * push);
        vUv = uv;
        vPulse = 0.65 + 0.35 * swell;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLamp;
      uniform vec3 uFoamDay;
      uniform vec3 uFoamNight;
      varying vec2 vUv;
      varying float vPulse;
      void main() {
        float jag = 0.5 + 0.5 * sin(vUv.x * 37.6991 + vPulse * 2.1) * cos(vUv.x * 18.8495 - 0.8);
        float band = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.32, 0.92, vUv.y));
        float alpha = band * (0.48 + 0.38 * jag) * vPulse;
        if (alpha < 0.08) discard;
        vec3 col = mix(uFoamDay, uFoamNight, uLamp);
        gl_FragColor = vec4(col, min(0.92, alpha));
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'stacks-foam';
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

/**
 * Builds one merged glow mesh for buoy beacon, cave lanterns, slide blinking lamps, pool lanterns,
 * and sea cave daylight windows.
 * @param {import('./kuroshio/landforms.js').GlowPoint[]} glows
 * @param {import('./kuroshio/landforms.js').WindowQuad[]} windows
 */
function buildGlowMesh(glows, windows) {
  if (!glows.length && !windows.length) return null;
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const col = [];
  /** @type {number[]} */
  const blink = [];
  /** @type {number[]} */
  const kind = [];
  /** @type {number[]} */
  const uv = [];
  const c = new THREE.Color();
  const oct = new THREE.OctahedronGeometry(1, 0).toNonIndexed();
  const op = oct.attributes.position.array;
  for (const g of glows) {
    c.setHex(g.color);
    for (let i = 0; i < op.length; i += 3) {
      pos.push(g.x + op[i] * g.size, g.y + op[i + 1] * g.size, g.z + op[i + 2] * g.size);
      col.push(c.r, c.g, c.b);
      blink.push(g.blinkHz, g.phase);
      kind.push(0);
      uv.push(0.5, 0.5);
    }
  }
  oct.dispose();
  for (const w of windows) {
    c.setHex(w.color);
    const [a, b, cPt, d] = w.corners;
    for (const v of [a, b, cPt, a, cPt, d]) {
      pos.push(v[0], v[1], v[2]);
      col.push(c.r, c.g, c.b);
      blink.push(0, 0);
      kind.push(1);
      uv.push(0.5, 0.5);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute('aBlink', new THREE.BufferAttribute(new Float32Array(blink), 2));
  geo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kind), 1));
  geo.computeBoundingSphere();

  const uTime = { value: 0 };
  const mat = psxBasic({ vertexColors: true, side: THREE.DoubleSide });
  const origPatch = mat.onBeforeCompile;
  const origKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    origPatch.call(mat, shader, renderer);
    shader.uniforms.uLandformTime = uTime;
    shader.vertexShader = `attribute vec2 aBlink;\nattribute float aKind;\nvarying vec2 vBlink;\nvarying float vKind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBlink = aBlink;\nvKind = aKind;',
    );
    shader.fragmentShader = `uniform float uLandformTime;\nvarying vec2 vBlink;\nvarying float vKind;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      if (vKind > 0.5) {
        diffuseColor.rgb *= mix(1.0, 0.16, uLamp);
      } else {
        diffuseColor.rgb *= mix(0.28, 1.0, uLamp);
        if (vBlink.x > 0.0) {
          float pulse = step(0.45, fract(uLandformTime * vBlink.x + vBlink.y));
          diffuseColor.rgb *= mix(0.18, 1.45, pulse);
        }
      }`,
    );
  };
  mat.customProgramCacheKey = () => `${origKey.call(mat)}-landform-glow`;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'landforms-glow';
  return { mesh, uTime };
}

/**
 * Owns all landform meshes (capped at 8 draw calls total) and updates distance culling and
 * pulsing uniforms each frame.
 */
export class LandformsView {
  /** @param {LandformsData} data @param {LightGrid} grid */
  constructor(data, grid) {
    this.data = data;
    this.group = new THREE.Group();
    this.group.name = 'landforms';
    this.time = 0;
    /** @type {{ mesh: THREE.Object3D, anchors: [number, number][], far: number }[]} */
    this.parts = [];

    const stackCenter = { x: data.arch.x, z: data.arch.z };

    const rockBuf = buildStacksGeometryData(data);
    addPost(rockBuf, data.buoy.x, data.buoy.y, data.buoy.y + data.buoy.postH, data.buoy.z, 0.24, 0.14, [0.46, 0.15, 0.13]);
    const rockGeo = bakeGeometry(triBufToGeo(rockBuf), grid, { wrap: 0.65 });
    const rockMat = psxLambert({ vertexColors: true, baked: true, skin: 'stone' });
    const rockMesh = new THREE.Mesh(rockGeo, rockMat);
    rockMesh.name = 'stacks-rock';
    this.addPart(rockMesh, [[stackCenter.x, stackCenter.z]], LANDFORM_DRAW.stacks);

    const foam = buildFoamMesh(data.foam);
    this.foamUniforms = foam.uniforms;
    this.addPart(foam.mesh, [[stackCenter.x, stackCenter.z]], LANDFORM_DRAW.stacks);

    if (data.pines.length) {
      const pBuf = { pos: [], nrm: [], col: [], uv: [] };
      for (const p of data.pines) addCoastalPine(pBuf, p);
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pBuf.pos), 3));
      pGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pBuf.nrm), 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pBuf.col), 3));
      pGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pBuf.uv), 2));
      pGeo.computeBoundingSphere();
      bakeGeometry(pGeo, grid, { wrap: 0.8 });
      const pineMat = psxLambert({
        map: foliageAtlas(),
        vertexColors: true,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        leaf: true,
        baked: true,
      });
      const pineMesh = new THREE.Mesh(pGeo, pineMat);
      pineMesh.name = 'stacks-pines';
      this.addPart(pineMesh, [[data.pines[0].x, data.pines[0].z]], LANDFORM_DRAW.stacks);
    }

    const nearRock = makeTriBuf();
    const nearDetail = makeTriBuf();
    const nearWater = makeTriBuf();
    /** @type {[number, number][]} */
    const nearAnchors = [];
    if (data.cave) {
      const cv = buildCaveGeometryData(data.cave);
      nearRock.pos.push(...cv.rock.pos);
      nearRock.col.push(...cv.rock.col);
      nearRock.uv.push(...cv.rock.uv);
      nearWater.pos.push(...cv.water.pos);
      nearWater.col.push(...cv.water.col);
      nearWater.uv.push(...cv.water.uv);
      const mid = data.cave.roadPts[Math.floor(data.cave.roadPts.length / 2)];
      if (mid) nearAnchors.push([mid.x, mid.z]);
    }
    if (data.slide) {
      const sl = buildLandslideGeometryData(data.slide);
      nearRock.pos.push(...sl.rock.pos);
      nearRock.col.push(...sl.rock.col);
      nearRock.uv.push(...sl.rock.uv);
      nearDetail.pos.push(...sl.detail.pos);
      nearDetail.col.push(...sl.detail.col);
      nearDetail.uv.push(...sl.detail.uv);
      nearAnchors.push([data.slide.scar.x, data.slide.scar.z]);
    }
    if (data.pools) {
      const pl = buildPoolsGeometryData(data.pools);
      nearRock.pos.push(...pl.rock.pos);
      nearRock.col.push(...pl.rock.col);
      nearRock.uv.push(...pl.rock.uv);
      nearDetail.pos.push(...pl.detail.pos);
      nearDetail.col.push(...pl.detail.col);
      nearDetail.uv.push(...pl.detail.uv);
      nearWater.pos.push(...pl.water.pos);
      nearWater.col.push(...pl.water.col);
      nearWater.uv.push(...pl.water.uv);
      nearAnchors.push([data.pools.x, data.pools.z]);
    }
    if (nearRock.pos.length) {
      const geo = bakeGeometry(triBufToGeo(nearRock), grid, { wrap: 0.65 });
      const mat = psxLambert({ vertexColors: true, baked: true, skin: 'stone' });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'landforms-rock';
      this.addPart(mesh, nearAnchors, LANDFORM_DRAW.near);
    }
    if (nearDetail.pos.length) {
      const geo = bakeGeometry(triBufToGeo(nearDetail), grid, { wrap: 0.7 });
      const mat = psxLambert({ vertexColors: true, baked: true, skin: 'auto' });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'landforms-detail';
      this.addPart(mesh, nearAnchors, LANDFORM_DRAW.near);
    }
    if (nearWater.pos.length) {
      const geo = bakeGeometry(triBufToGeo(nearWater), grid, { wrap: 0.7 });
      const mat = psxLambert({ vertexColors: true, baked: true, wet: true, mirror: true, skin: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'landforms-water';
      this.addPart(mesh, nearAnchors, LANDFORM_DRAW.near);
    }

    const glow = buildGlowMesh(data.glows, data.windows);
    this.glowTime = glow?.uTime || null;
    if (glow) {
      /** @type {[number, number][]} */
      const glowAnchors = [[stackCenter.x, stackCenter.z], ...nearAnchors];
      this.addPart(glow.mesh, glowAnchors, LANDFORM_DRAW.stacks);
    }

    /** @type {THREE.InstancedMesh | null} */
    this.puffs = null;
    /** @type {THREE.InstancedBufferAttribute | null} */
    this.fade = null;
    this.steamList = data.pools?.steam || [];
    if (this.steamList.length) {
      const n = this.steamList.length * STEAM_PUFFS;
      const geo = new THREE.PlaneGeometry(1, 1);
      this.fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      geo.setAttribute('aFade', this.fade);
      const mat = psxBasic({ map: puffTexture(), transparent: true, opacity: 0.5, depthWrite: false });
      const patch = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        patch.call(mat, shader, renderer);
        shader.vertexShader = `attribute float aFade;\nvarying float vFade;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
        shader.fragmentShader = `varying float vFade;\n${shader.fragmentShader}`.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
      };
      mat.customProgramCacheKey = () => 'psx-landform-steam';
      this.puffs = new THREE.InstancedMesh(geo, mat, n);
      this.puffs.frustumCulled = false;
      this.puffs.renderOrder = 3;
      this.puffs.name = 'pools-steam';
      this.addPart(this.puffs, [[data.pools.x, data.pools.z]], LANDFORM_DRAW.near);
    }
  }

  /** @param {THREE.Object3D} mesh @param {[number, number][]} anchors @param {number} far */
  addPart(mesh, anchors, far) {
    this.group.add(mesh);
    this.parts.push({ mesh, anchors, far });
  }

  /** @param {number} dt */
  step(dt) {
    this.time = (this.time + dt) % TIME_WRAP;
    if (this.foamUniforms) this.foamUniforms.uTime.value = this.time;
    if (this.glowTime) this.glowTime.value = this.time;
  }

  /** @param {THREE.Camera} camera @param {ReturnType<typeof import('../render/daylight.js').skyLook>} look */
  update(camera, look) {
    const p = camera.position;
    if (this.foamUniforms && look) this.foamUniforms.uLamp.value = look.lamp;
    for (const part of this.parts) {
      let show = false;
      for (const [ax, az] of part.anchors) {
        if (Math.hypot(ax - p.x, az - p.z) < part.far) {
          show = true;
          break;
        }
      }
      part.mesh.visible = show;
    }
    if (this.puffs && this.puffs.visible && this.fade && look) {
      /** @type {THREE.MeshBasicMaterial} */ (this.puffs.material).color.setRGB(look.mid[0] * 0.5 + 0.34, look.mid[1] * 0.5 + 0.34, look.mid[2] * 0.5 + 0.36, THREE.SRGBColorSpace);
      this.steamList.forEach(([x, y, z, size], k) => {
        for (let i = 0; i < STEAM_PUFFS; i++) {
          const life = (this.time * 0.16 + i / STEAM_PUFFS + k * 0.37) % 1;
          const wide = size * (0.8 + life * 2.5);
          const drift = life * life;
          _sm.compose(_sp.set(x + drift * 4.5 + Math.sin(k * 2 + i) * 0.45, y + life * size * 3.8, z + drift * 1.8 + Math.cos(k + i * 2) * 0.45), camera.quaternion, _ss.set(wide, wide, 1));
          this.puffs.setMatrixAt(k * STEAM_PUFFS + i, _sm);
          this.fade.setX(k * STEAM_PUFFS + i, Math.min(1, life * 6) * (1 - life));
        }
      });
      this.puffs.instanceMatrix.needsUpdate = true;
      this.fade.needsUpdate = true;
    }
  }
}

const STEAM_PUFFS = 7;
const _sm = new THREE.Matrix4();
const _sp = new THREE.Vector3();
const _ss = new THREE.Vector3();
