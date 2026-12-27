/**
 * Lofted, instanced fishing boats with vertex-shader swell rocking synced to `ocean.js`.
 * One draw call per boat kind across the whole map (`bangka`, `skiff`, `trawler`, `wreck`).
 */

import * as THREE from 'three';
import { psxUniforms } from '../render/psx.js';
import { SWELL, SWELL_STORM_ADD, swellDir } from './ocean.js';

const _col = new THREE.Color();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scl = new THREE.Vector3();
const _tintCol = new THREE.Color();

/** @typedef {{ pos: number[], nrm: number[], col: number[], glow: number[], tintMix: number[] }} BoatBuf */
/** @typedef {[number, number][]} Ring */

/** @returns {BoatBuf} */
function makeBuf() {
  return { pos: [], nrm: [], col: [], glow: [], tintMix: [] };
}

/** @param {BoatBuf} b @param {THREE.Vector3} p @param {THREE.Vector3} n @param {THREE.Color} c @param {number} glow @param {number} tm */
function pushV(b, p, n, c, glow, tm) {
  b.pos.push(p.x, p.y, p.z);
  b.nrm.push(n.x, n.y, n.z);
  b.col.push(c.r, c.g, c.b);
  b.glow.push(glow);
  b.tintMix.push(tm);
}

/** @param {BoatBuf} b @param {number[]} a @param {number[]} c @param {number[]} d @param {number} hex @param {number} [glow] @param {number} [tm] */
function tri(b, a, c, d, hex, glow = 0, tm = 0) {
  _v0.set(a[0], a[1], a[2]);
  _v1.set(c[0], c[1], c[2]);
  _v2.set(d[0], d[1], d[2]);
  _e1.subVectors(_v1, _v0);
  _e2.subVectors(_v2, _v0);
  _n.crossVectors(_e1, _e2);
  if (_n.lengthSq() < 1e-12) return;
  _n.normalize();
  _col.setHex(hex);
  pushV(b, _v0, _n, _col, glow, tm);
  pushV(b, _v1, _n, _col, glow, tm);
  pushV(b, _v2, _n, _col, glow, tm);
}

/** @param {BoatBuf} b @param {number[]} a @param {number[]} c @param {number[]} d @param {number[]} e @param {number} hex @param {number} [glow] @param {number} [tm] */
function quad(b, a, c, d, e, hex, glow = 0, tm = 0) {
  tri(b, a, c, d, hex, glow, tm);
  tri(b, a, d, e, hex, glow, tm);
}

/** @param {BoatBuf} b @param {number} x @param {number} y @param {number} z @param {number} sx @param {number} sy @param {number} sz @param {number} hex @param {{ rx?: number, ry?: number, rz?: number, glow?: number, tm?: number }} [o] */
function box(b, x, y, z, sx, sy, sz, hex, o = {}) {
  const glow = o.glow ?? 0;
  const tm = o.tm ?? 0;
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  _euler.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  _quat.setFromEuler(_euler);
  const tr = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ pz) => {
    _v3.set(px * hx, py * hy, pz * hz).applyQuaternion(_quat);
    return [x + _v3.x, y + _v3.y, z + _v3.z];
  };
  const p = [
    tr(-1, -1, -1), tr(1, -1, -1), tr(1, 1, -1), tr(-1, 1, -1),
    tr(-1, -1, 1), tr(1, -1, 1), tr(1, 1, 1), tr(-1, 1, 1),
  ];
  quad(b, p[4], p[5], p[6], p[7], hex, glow, tm);
  quad(b, p[1], p[0], p[3], p[2], hex, glow, tm);
  quad(b, p[5], p[1], p[2], p[6], hex, glow, tm);
  quad(b, p[0], p[4], p[7], p[3], hex, glow, tm);
  quad(b, p[7], p[6], p[2], p[3], hex, glow, tm);
  quad(b, p[0], p[1], p[5], p[4], hex, glow, tm);
}

/** @param {BoatBuf} b @param {number[]} a @param {number[]} c @param {number} r0 @param {number} r1 @param {number} sides @param {number} hex @param {number} [glow] @param {number} [tm] */
function tube(b, a, c, r0, r1, sides, hex, glow = 0, tm = 0) {
  const ax = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const len = ax.length();
  if (len < 1e-4) return;
  ax.divideScalar(len);
  const up = Math.abs(ax.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(ax, up).normalize();
  const v = new THREE.Vector3().crossVectors(ax, u).normalize();
  const ringA = [];
  const ringB = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    ringA.push([a[0] + (u.x * cs + v.x * sn) * r0, a[1] + (u.y * cs + v.y * sn) * r0, a[2] + (u.z * cs + v.z * sn) * r0]);
    ringB.push([c[0] + (u.x * cs + v.x * sn) * r1, c[1] + (u.y * cs + v.y * sn) * r1, c[2] + (u.z * cs + v.z * sn) * r1]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    quad(b, ringA[i], ringA[j], ringB[j], ringB[i], hex, glow, tm);
    tri(b, a, ringA[j], ringA[i], hex, glow, tm);
    tri(b, c, ringB[i], ringB[j], hex, glow, tm);
  }
}

/**
 * Lofts cross-section stations along local `+Z` (bow). Each station is `{ z, ring: [[x, y], ...] }`
 * ordered counter-clockwise starting from keel bottom -> starboard -> deck edge -> port -> keel.
 * @param {BoatBuf} b
 * @param {{ z: number, keel: number, beam: number, chine: number, sheer: number, flare?: number }[]} stations
 * @param {{ lower: number, upper: number, deck: number, trim?: number, lowerTm?: number, upperTm?: number, capStart?: boolean, capEnd?: boolean }} colors
 */
function loftHull(b, stations, colors) {
  /** @param {{ z: number, keel: number, beam: number, chine: number, sheer: number, flare?: number }} s */
  const ptsOf = (s) => {
    const f = s.flare ?? 1.06;
    return [
      [0, s.keel, s.z],
      [s.beam * 0.78, s.chine, s.z],
      [s.beam * f, s.sheer, s.z],
      [-s.beam * f, s.sheer, s.z],
      [-s.beam * 0.78, s.chine, s.z],
    ];
  };
  for (let i = 0; i + 1 < stations.length; i++) {
    const A = ptsOf(stations[i]);
    const B = ptsOf(stations[i + 1]);
    quad(b, A[0], A[1], B[1], B[0], colors.lower, 0, colors.lowerTm ?? 0);
    quad(b, A[1], A[2], B[2], B[1], colors.upper, 0, colors.upperTm ?? 0);
    quad(b, A[3], A[4], B[4], B[3], colors.upper, 0, colors.upperTm ?? 0);
    quad(b, A[4], A[0], B[0], B[4], colors.lower, 0, colors.lowerTm ?? 0);
    quad(b, A[2], B[2], B[3], A[3], colors.deck, 0, 0);
    if (colors.trim !== undefined) {
      const th = 0.08;
      quad(b, [A[2][0] * 1.01, A[2][1] - th, A[2][2]], [B[2][0] * 1.01, B[2][1] - th, B[2][2]], [B[2][0] * 1.01, B[2][1] + 0.02, B[2][2]], [A[2][0] * 1.01, A[2][1] + 0.02, A[2][2]], colors.trim, 0, 0);
      quad(b, [B[3][0] * 1.01, B[3][1] - th, B[3][2]], [A[3][0] * 1.01, A[3][1] - th, A[3][2]], [A[3][0] * 1.01, A[3][1] + 0.02, A[3][2]], [B[3][0] * 1.01, B[3][1] + 0.02, B[3][2]], colors.trim, 0, 0);
    }
  }
  if (colors.capStart) {
    const A = ptsOf(stations[0]);
    tri(b, A[0], A[4], A[1], colors.lower, 0, colors.lowerTm ?? 0);
    tri(b, A[1], A[4], A[3], colors.upper, 0, colors.upperTm ?? 0);
    tri(b, A[1], A[3], A[2], colors.upper, 0, colors.upperTm ?? 0);
  }
  if (colors.capEnd) {
    const B = ptsOf(stations[stations.length - 1]);
    tri(b, B[0], B[1], B[4], colors.lower, 0, colors.lowerTm ?? 0);
    tri(b, B[1], B[2], B[4], colors.upper, 0, colors.upperTm ?? 0);
    tri(b, B[2], B[3], B[4], colors.upper, 0, colors.upperTm ?? 0);
  }
}

/** @param {BoatBuf} b */
function finalizeGeo(b) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(b.glow, 1));
  geo.setAttribute('aTintMix', new THREE.Float32BufferAttribute(b.tintMix, 1));
  geo.computeBoundingSphere();
  return geo;
}

function buildBangkaGeo() {
  const b = makeBuf();
  loftHull(b, [
    { z: -3.9, keel: 0.36, beam: 0.05, chine: 0.56, sheer: 0.96, flare: 1.0 },
    { z: -2.9, keel: -0.25, beam: 0.30, chine: 0.14, sheer: 0.68, flare: 1.12 },
    { z: -1.4, keel: -0.34, beam: 0.52, chine: 0.05, sheer: 0.58, flare: 1.16 },
    { z: 0.0, keel: -0.36, beam: 0.56, chine: 0.04, sheer: 0.56, flare: 1.18 },
    { z: 1.6, keel: -0.32, beam: 0.48, chine: 0.08, sheer: 0.62, flare: 1.15 },
    { z: 3.1, keel: -0.18, beam: 0.24, chine: 0.22, sheer: 0.80, flare: 1.08 },
    { z: 4.1, keel: 0.48, beam: 0.05, chine: 0.68, sheer: 1.18, flare: 1.0 },
  ], { lower: 0x3b3d42, upper: 0xffffff, deck: 0x7c5c3b, trim: 0x1e2024, upperTm: 1.0, capStart: true, capEnd: true });

  for (const side of [-1, 1]) {
    for (const cz of [-1.25, 1.35]) {
      tube(b, [0, 0.58, cz], [side * 1.45, 0.66, cz], 0.055, 0.05, 5, 0x9c824c);
      tube(b, [side * 1.45, 0.66, cz], [side * 2.42, 0.16, cz], 0.05, 0.045, 5, 0x8f7442);
    }
    tube(b, [side * 2.42, 0.04, -3.15], [side * 2.42, 0.04, -1.8], 0.03, 0.085, 5, 0xb89c62);
    tube(b, [side * 2.42, 0.04, -1.8], [side * 2.42, 0.04, 1.9], 0.085, 0.085, 5, 0xc2a66c);
    tube(b, [side * 2.42, 0.04, 1.9], [side * 2.42, 0.04, 3.25], 0.085, 0.03, 5, 0xb89c62);
  }

  for (const [px, pz] of [[-0.48, -1.2], [0.48, -1.2], [-0.48, 1.15], [0.48, 1.15]]) {
    tube(b, [px, 0.54, pz], [px, 1.56, pz], 0.035, 0.03, 4, 0x454a52);
  }
  quad(b, [-0.66, 1.48, -1.35], [0.66, 1.48, -1.35], [0.62, 1.72, -0.1], [-0.62, 1.72, -0.1], 0xffffff, 0, 1.0);
  quad(b, [-0.62, 1.72, -0.1], [0.62, 1.72, -0.1], [0.66, 1.48, 1.32], [-0.66, 1.48, 1.32], 0xffffff, 0, 1.0);
  box(b, 0, 1.38, -0.1, 0.24, 0.18, 0.24, 0xffd27a, { glow: 1.0 });
  tube(b, [0, 0.72, 2.5], [0, 2.55, 2.45], 0.04, 0.025, 4, 0x3b4046);
  box(b, 0, 2.58, 2.45, 0.18, 0.18, 0.18, 0xffe49c, { glow: 1.0 });
  return finalizeGeo(b);
}

function buildSkiffGeo() {
  const b = makeBuf();
  loftHull(b, [
    { z: -3.9, keel: -0.30, beam: 0.92, chine: 0.12, sheer: 0.88, flare: 1.06 },
    { z: -2.2, keel: -0.45, beam: 1.06, chine: 0.06, sheer: 0.90, flare: 1.12 },
    { z: 0.0, keel: -0.48, beam: 1.12, chine: 0.04, sheer: 0.96, flare: 1.14 },
    { z: 2.0, keel: -0.42, beam: 0.90, chine: 0.12, sheer: 1.16, flare: 1.18 },
    { z: 3.4, keel: -0.22, beam: 0.44, chine: 0.34, sheer: 1.46, flare: 1.16 },
    { z: 4.3, keel: 0.35, beam: 0.06, chine: 0.92, sheer: 1.82, flare: 1.0 },
  ], { lower: 0x26323e, upper: 0xd6d2c6, deck: 0x566468, trim: 0x9e3226, capStart: true, capEnd: true });

  box(b, 0, 1.56, -0.55, 1.48, 1.24, 2.05, 0xc8c4b6);
  box(b, 0, 2.22, -0.5, 1.62, 0.12, 2.22, 0x3b4856);
  box(b, 0, 1.72, 0.50, 1.18, 0.46, 0.08, 0xffd07a, { glow: 0.9 });
  box(b, 0, 1.72, -1.58, 0.92, 0.38, 0.08, 0xffbe66, { glow: 0.7 });
  box(b, 0, 1.16, -2.85, 1.16, 0.46, 1.1, 0x454e56);
  tube(b, [0, 2.25, -0.8], [0, 4.35, -0.95], 0.055, 0.032, 5, 0x363b42);
  tube(b, [-0.95, 3.65, -0.9], [0.95, 3.65, -0.9], 0.03, 0.03, 4, 0x363b42);
  box(b, 0, 4.4, -0.95, 0.22, 0.22, 0.22, 0xe8f2ff, { glow: 1.0 });
  box(b, -0.95, 3.68, -0.9, 0.16, 0.16, 0.16, 0xff3b28, { glow: 1.0 });
  box(b, 0.95, 3.68, -0.9, 0.16, 0.16, 0.16, 0x26ff68, { glow: 1.0 });
  return finalizeGeo(b);
}

/** @param {boolean} wreck */
function buildTrawlerGeo(wreck) {
  const b = makeBuf();
  const lower = wreck ? 0x3b2218 : 0x2a1f1f;
  const upper = wreck ? 0x5c3624 : 0x36444f;
  const deck = wreck ? 0x3a2b22 : 0x42484e;
  const trim = wreck ? 0x4d281a : 0x9c3224;
  const cab = wreck ? 0x4e3528 : 0xb8b2a2;
  const metal = wreck ? 0x36241b : 0x2d3238;
  const sag = wreck ? -0.45 : 0;

  loftHull(b, [
    { z: -7.2, keel: -0.9, beam: 1.75, chine: 0.25, sheer: 1.85, flare: 1.05 },
    { z: -4.2, keel: -1.15, beam: 2.02, chine: 0.12, sheer: 1.72 + sag * 0.4, flare: 1.08 },
    { z: -0.6, keel: -1.25, beam: 2.15, chine: 0.08, sheer: 1.66 + sag, flare: 1.12 },
    { z: 2.8, keel: -1.1, beam: 1.92, chine: 0.18, sheer: 1.98 + sag * 0.4, flare: 1.16 },
    { z: 5.6, keel: -0.75, beam: 1.12, chine: 0.48, sheer: 2.65, flare: 1.2 },
    { z: 7.7, keel: 0.55, beam: 0.09, chine: 1.48, sheer: 3.35, flare: 1.0 },
  ], { lower, upper, deck, trim, upperTm: wreck ? 0 : 0.45, capStart: true, capEnd: true });

  for (const side of [-1, 1]) {
    box(b, side * 2.12, 2.08 + sag * 0.5, -1.6, 0.14, 0.72, 9.6, upper, { tm: wreck ? 0 : 0.3 });
    for (let i = -5; i <= 2; i += 2.2) box(b, side * 2.16, 1.95 + sag * 0.3, i, 0.2, 0.9, 0.18, metal);
  }
  box(b, 0, 2.85 + sag * 0.3, 1.6, 2.85, 2.2, 3.6, cab);
  if (!wreck) {
    box(b, 0, 4.45, 1.95, 2.45, 1.45, 2.65, cab);
    box(b, 0, 5.26, 1.95, 2.75, 0.18, 2.95, metal);
    box(b, 0, 4.58, 3.30, 2.1, 0.58, 0.08, 0xffd27a, { glow: 1.0 });
    box(b, -1.24, 4.58, 2.1, 0.08, 0.52, 1.6, 0xffc66e, { glow: 0.85 });
    box(b, 1.24, 4.58, 2.1, 0.08, 0.52, 1.6, 0xffc66e, { glow: 0.85 });
    tube(b, [0, 5.25, 0.4], [0, 6.75, 0.1], 0.34, 0.28, 6, 0x8c2f24);
    tube(b, [0, 5.3, 2.2], [0, 9.2, 1.9], 0.1, 0.055, 5, metal);
    tube(b, [-1.5, 8.0, 2.0], [1.5, 8.0, 2.0], 0.05, 0.05, 4, metal);
    box(b, 0, 9.25, 1.9, 0.3, 0.3, 0.3, 0xe8f2ff, { glow: 1.0 });
    box(b, -1.5, 8.05, 2.0, 0.24, 0.24, 0.24, 0xff2c1a, { glow: 1.0 });
    box(b, 1.5, 8.05, 2.0, 0.24, 0.24, 0.24, 0x22ff6a, { glow: 1.0 });
    tube(b, [-1.85, 2.0, -5.8], [-1.35, 6.2, -6.5], 0.14, 0.12, 5, metal);
    tube(b, [1.85, 2.0, -5.8], [1.35, 6.2, -6.5], 0.14, 0.12, 5, metal);
    tube(b, [-1.45, 6.1, -6.5], [1.45, 6.1, -6.5], 0.14, 0.14, 5, metal);
    box(b, 0, 5.95, -6.45, 0.85, 0.28, 0.32, 0xffe4a8, { glow: 0.95 });
    box(b, 0, 2.2, -2.5, 1.95, 0.85, 1.5, 0x2d3238);
  } else {
    box(b, -0.3, 4.15, 1.85, 2.25, 1.15, 2.35, cab, { rz: 0.22 });
    tube(b, [0, 4.5, 1.4], [1.65, 7.6, 0.6], 0.11, 0.055, 5, metal);
    tube(b, [-1.85, 2.0, -5.8], [-0.4, 5.2, -6.9], 0.14, 0.11, 5, metal);
    tube(b, [1.85, 2.0, -5.8], [1.4, 3.6, -6.3], 0.14, 0.11, 5, metal);
    box(b, 0.15, 3.45, 7.3, 0.24, 0.24, 0.24, 0xff9a28, { glow: 0.85 });
  }
  return finalizeGeo(b);
}

function swellGlsl() {
  const lines = SWELL.map((w) => {
    const [dx, dz] = swellDir(w.yaw);
    const k = (2 * Math.PI) / w.length;
    const omega = k * w.speed;
    return `  s += ${w.amp.toFixed(4)} * sin(${k.toFixed(8)} * (xz.x * ${dx.toFixed(8)} + xz.y * ${dz.toFixed(8)}) - ${omega.toFixed(8)} * t);`;
  });
  return /* glsl */ `
float boatSwell(vec2 xz, float t, float storm) {
  float s = 0.0;
${lines.join('\n')}
  return s * (1.0 + ${SWELL_STORM_ADD.toFixed(4)} * clamp(storm, 0.0, 1.0)) * 0.65;
}
`;
}

/**
 * Shared instanced boat material with swell rocking and per-vertex emissive lamps.
 * @param {{ uTime?: { value: number }, uStorm?: { value: number } } | null} oceanUniforms
 * @param {number} rockScale @param {number} halfLen @param {number} halfBeam
 */
function makeBoatMaterial(oceanUniforms, rockScale, halfLen, halfBeam) {
  const uTime = oceanUniforms?.uTime ?? { value: 0 };
  const uStorm = oceanUniforms?.uStorm ?? { value: 0 };
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uStorm,
      uLamp: psxUniforms.uLamp,
      uFogColor: { value: new THREE.Color(0x070a14) },
      uFogNear: { value: 300 },
      uFogFar: { value: 1600 },
    },
    vertexShader: /* glsl */ `
uniform float uTime;
uniform float uStorm;
attribute float aGlow;
attribute float aTintMix;
varying vec3 vColor;
varying vec3 vNormal;
varying float vGlow;
varying float vFogDepth;

${swellGlsl()}

void main() {
  vec3 tint = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    tint = instanceColor;
  #endif
  vColor = mix(color, color * tint, aTintMix);
  vGlow = aGlow;

  vec3 pos = position;
  vec3 nrm = normal;
  #ifdef USE_INSTANCING
    vec2 center = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
    vec2 fwd = normalize(vec2(instanceMatrix[2].x, instanceMatrix[2].z) + vec2(1e-5, 0.0));
    vec2 rgt = vec2(-fwd.y, fwd.x);
    float hb = boatSwell(center + fwd * ${halfLen.toFixed(2)}, uTime, uStorm) * ${rockScale.toFixed(3)};
    float hs = boatSwell(center - fwd * ${halfLen.toFixed(2)}, uTime, uStorm) * ${rockScale.toFixed(3)};
    float hp = boatSwell(center - rgt * ${halfBeam.toFixed(2)}, uTime, uStorm) * ${rockScale.toFixed(3)};
    float ht = boatSwell(center + rgt * ${halfBeam.toFixed(2)}, uTime, uStorm) * ${rockScale.toFixed(3)};
    float heave = (hb + hs + hp + ht) * 0.25;
    float pitch = atan(hs - hb, ${(halfLen * 2).toFixed(2)});
    float roll = atan(ht - hp, ${(halfBeam * 2).toFixed(2)});
    float cp = cos(pitch); float sp = sin(pitch);
    float cr = cos(roll); float sr = sin(roll);
    mat3 rotX = mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
    mat3 rotZ = mat3(cr, sr, 0.0, -sr, cr, 0.0, 0.0, 0.0, 1.0);
    mat3 rot = rotX * rotZ;
    pos = rot * pos;
    pos.y += heave;
    nrm = mat3(instanceMatrix) * (rot * nrm);
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
  #else
    nrm = mat3(modelMatrix) * nrm;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  #endif
  vNormal = normalize(nrm);
  vFogDepth = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`,
    fragmentShader: /* glsl */ `
uniform float uLamp;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
varying vec3 vColor;
varying vec3 vNormal;
varying float vGlow;
varying float vFogDepth;

void main() {
  vec3 sun = normalize(vec3(0.35, 0.78, 0.45));
  float ndl = max(dot(normalize(vNormal), sun), 0.0);
  float amb = mix(0.28, 0.72, 1.0 - clamp(uLamp, 0.0, 1.0));
  vec3 lit = vColor * (amb + ndl * 0.72);
  vec3 em = vColor * vGlow * mix(0.45, 1.9, clamp(uLamp, 0.0, 1.0));
  vec3 outCol = lit + em;
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth) * (1.0 - clamp(vGlow, 0.0, 1.0) * 0.75);
  gl_FragColor = vec4(mix(outCol, uFogColor, fog), 1.0);
}
`,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
}

/**
 * Builds instanced boat meshes (one draw call per kind across the whole map).
 * @param {import('./kuroshio/harbors.js').Boat[]} boats
 * @param {{ uTime?: { value: number }, uStorm?: { value: number } } | null} [oceanUniforms]
 */
export function buildBoats(boats, oceanUniforms = null) {
  const group = new THREE.Group();
  group.name = 'port-boats';
  if (!boats.length) return { group, triangles: 0, draws: 0 };

  /** @type {Record<string, import('./kuroshio/harbors.js').Boat[]>} */
  const byKind = {};
  for (const boat of boats) (byKind[boat.kind] ||= []).push(boat);

  const specs = {
    bangka: { make: buildBangkaGeo, rock: 1.0, hl: 3.4, hb: 2.2 },
    skiff: { make: buildSkiffGeo, rock: 0.85, hl: 3.6, hb: 1.2 },
    trawler: { make: () => buildTrawlerGeo(false), rock: 0.55, hl: 6.4, hb: 2.1 },
    wreck: { make: () => buildTrawlerGeo(true), rock: 0.08, hl: 6.4, hb: 2.1 },
  };

  let triangles = 0;
  let draws = 0;
  for (const [kind, list] of Object.entries(byKind)) {
    const sp = specs[/** @type {keyof typeof specs} */ (kind)];
    if (!sp || !list.length) continue;
    const geo = sp.make();
    const mat = makeBoatMaterial(oceanUniforms, sp.rock, sp.hl, sp.hb);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.name = `boats-${kind}`;
    mesh.frustumCulled = false;
    list.forEach((boat, i) => {
      _euler.set(boat.pitch || 0, boat.yaw || 0, boat.roll || 0);
      _quat.setFromEuler(_euler);
      _pos.set(boat.x, boat.y || 0, boat.z);
      _scl.setScalar(boat.scale || 1);
      _mat.compose(_pos, _quat, _scl);
      mesh.setMatrixAt(i, _mat);
      _tintCol.setHex(boat.tint ?? 0xffffff);
      mesh.setColorAt(i, _tintCol);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    triangles += (geo.getAttribute('position').count / 3) * list.length;
    draws++;
  }
  return { group, triangles, draws };
}
