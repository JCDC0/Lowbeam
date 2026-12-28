/**
 * Three.js builder for TALA street life descriptors from `street-life.js`.
 * Builds vertex-colored meshes, wind-swaying cloth and lines, an ISDA market sign,
 * a fog-free church neon cross with 600 m flares, and a flickering boatyard welder.
 */

import * as THREE from 'three';
import { bakeGeometry, noBake } from '../render/bake.js';
import { FONT, heavyText, signFont } from '../render/fonts.js';
import { setPoolLight } from '../render/pools.js';
import { psxBasic, psxFlare, psxLambert, psxLine } from '../render/psx.js';
import { canvasTexture, flareTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';

import { roundedRectOutline, shapeTris } from './street-life.js';

/** @typedef {import('./street-life.js').PlacedLife} PlacedLife */
/** @typedef {import('./street-life.js').LifeShape} LifeShape */
/** @typedef {import('./street-life.js').LifeGlow} LifeGlow */
/** @typedef {import('./scatter.js').BakeLight} BakeLight */
/** @typedef {import('./scatter.js').Circle} Circle */
/** @typedef {import('./scatter.js').Box} Box */

const _col = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _nrm = new THREE.Vector3();
const _itemM = new THREE.Matrix4();
const _shapeM = new THREE.Matrix4();
const _axisM = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _nm = new THREE.Matrix3();
const _swayDir = new THREE.Vector2();

const BOX_FACES = [
  { verts: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], n: [0, 0, 1] },
  { verts: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], n: [0, 0, -1] },
  { verts: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], n: [1, 0, 0] },
  { verts: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], n: [-1, 0, 0] },
  { verts: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], n: [0, 1, 0] },
  { verts: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], n: [0, -1, 0] },
];

/** @type {Map<string, THREE.Texture>} */
const signTexCache = new Map();

/** @param {LifeShape} s */
function signTexture(s) {
  const text = s.text ?? '';
  const vertical = !!s.vertical;
  const rounded = !!s.rounded;
  const key = `${text}|${s.bg ?? ''}|${s.border ?? ''}|${s.ink ?? ''}|${vertical ? 'v' : 'h'}|${rounded ? 'r' : ''}`;
  const hit = signTexCache.get(key);
  if (hit) return hit;
  const c = vertical ? makeCanvas(128, 256) : makeCanvas(512, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = s.bg ?? '#144c7c';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = s.border ?? '#f2c844';
  g.lineWidth = rounded ? 12 : 10;
  if (rounded && typeof g.roundRect === 'function') {
    g.beginPath();
    g.roundRect(10, 10, c.width - 20, c.height - 20, vertical ? 20 : 22);
    g.stroke();
  } else {
    g.strokeRect(8, 8, c.width - 16, c.height - 16);
  }
  g.fillStyle = s.ink ?? '#fff6dc';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (s.bg) {
    if (vertical) {
      const chars = [...text];
      const step = (c.height - 44) / Math.max(1, chars.length);
      const px = Math.min(82, Math.floor(step * 0.88));
      g.font = signFont(text, px);
      chars.forEach((ch, i) => g.fillText(ch, c.width / 2, 22 + step * (i + 0.5)));
    } else {
      const px = Math.min(82, Math.floor((c.width - 64) / Math.max(1, [...text].length)));
      g.font = signFont(text, px);
      g.fillText(text, c.width / 2, c.height / 2 + 2, c.width - 48);
    }
  } else {
    g.font = `72px ${FONT.display}`;
    heavyText(g, text, c.width / 2, c.height / 2 + 2, 72, c.width - 56);
  }
  const tex = canvasTexture(c, { smooth: true });
  signTexCache.set(key, tex);
  return tex;
}

/** @type {THREE.Texture | null} */
let _cutStoneTex = null;
/** @type {THREE.Texture | null} */
let _darkWaterTex = null;
/** @type {THREE.Texture | null} */
let _willowTex = null;

function cutStoneTexture() {
  if (_cutStoneTex) return _cutStoneTex;
  const c = makeCanvas(128, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(8411);
  g.fillStyle = '#24262a';
  g.fillRect(0, 0, 128, 128);
  const rows = 4;
  const rowH = 128 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = 128 / cols;
    const off = (r % 2) * (colW * 0.5);
    for (let k = -1; k <= cols; k++) {
      const x = k * colW + off;
      const y = r * rowH;
      const v = rng.int(64, 96);
      const warm = rng.int(-6, 6);
      g.fillStyle = `rgb(${v + warm},${v + Math.round(warm * 0.5)},${v - warm})`;
      g.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      g.fillStyle = `rgba(255,255,255,0.06)`;
      g.fillRect(x + 2, y + 2, colW - 4, 2);
      g.fillStyle = `rgba(0,0,0,0.16)`;
      g.fillRect(x + 2, y + rowH - 4, colW - 4, 2);
      for (let s = 0; s < 14; s++) {
        const sp = rng.int(0, 1) ? 'rgba(220,220,214,0.16)' : 'rgba(18,20,24,0.24)';
        g.fillStyle = sp;
        g.fillRect(x + 3 + rng.int(0, colW - 8), y + 3 + rng.int(0, rowH - 8), 2, 2);
      }
    }
  }
  return (_cutStoneTex = canvasTexture(c, { repeat: true, smooth: true }));
}

function darkWaterTexture() {
  if (_darkWaterTex) return _darkWaterTex;
  const c = makeCanvas(128, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(8412);
  g.fillStyle = '#0e1718';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 42; i++) {
    const x = rng.range(0, 128);
    const y = rng.range(0, 128);
    const w = rng.range(16, 46);
    g.fillStyle = i % 3 === 0 ? 'rgba(54,82,78,0.22)' : 'rgba(24,42,46,0.28)';
    g.fillRect(x, y, w, rng.range(1, 3));
    if (x + w > 128) g.fillRect(x - 128, y, w, 2);
  }
  for (let i = 0; i < 18; i++) {
    g.fillStyle = 'rgba(218,174,104,0.08)';
    g.fillRect(rng.range(8, 100), rng.range(0, 128), rng.range(8, 22), 2);
  }
  return (_darkWaterTex = canvasTexture(c, { repeat: true, smooth: true }));
}

function willowLeafTexture() {
  if (_willowTex) return _willowTex;
  const c = makeCanvas(64, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const rng = makeRng(8413);
  g.clearRect(0, 0, 64, 128);
  const stems = [16, 32, 48];
  for (const sx of stems) {
    g.strokeStyle = '#334224';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(sx, 0);
    g.quadraticCurveTo(sx + rng.range(-5, 5), 64, sx + rng.range(-4, 4), 124);
    g.stroke();
    for (let y = 6; y < 120; y += 7) {
      for (const side of [-1, 1]) {
        const len = rng.range(10, 18) * (1 - y / 220);
        const shade = rng.int(0, 2);
        g.fillStyle = shade === 0 ? '#3f5a2c' : shade === 1 ? '#527038' : '#2f4521';
        g.beginPath();
        g.moveTo(sx, y);
        g.quadraticCurveTo(sx + side * len * 0.55, y + 4, sx + side * len * 0.45, y + 11);
        g.quadraticCurveTo(sx + side * 2, y + 6, sx, y + 1);
        g.fill();
      }
    }
  }
  return (_willowTex = canvasTexture(c, { smooth: true }));
}

/** @returns {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} */
function bucket() {
  return { pos: [], nrm: [], col: [], uv: [], sway: [] };
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {THREE.Vector3} p @param {THREE.Vector3} n @param {number} r @param {number} g @param {number} bl @param {number} phase @param {number} amp @param {number} dx @param {number} dz @param {number} [u] @param {number} [v] */
function pushVert(b, p, n, r, g, bl, phase, amp, dx, dz, u = 0, v = 0) {
  b.pos.push(p.x, p.y, p.z);
  b.nrm.push(n.x, n.y, n.z);
  b.col.push(r, g, bl);
  b.uv.push(u, v);
  b.sway.push(phase, amp, dx, dz);
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {THREE.Vector3} p0 @param {THREE.Vector3} p1 @param {THREE.Vector3} p2 @param {number} color @param {number} [phase] @param {number[]} [sw] @param {number[][]} [uvs] */
function pushTri(b, p0, p1, p2, color, phase = 0, sw = [0, 0, 0], uvs = [[0, 0], [0, 0], [0, 0]]) {
  _col.setHex(color);
  _e1.subVectors(p1, p0);
  _e2.subVectors(p2, p0);
  _nrm.crossVectors(_e1, _e2);
  if (_nrm.lengthSq() < 1e-12) return;
  _nrm.normalize();
  pushVert(b, p0, _nrm, _col.r, _col.g, _col.b, phase, sw[0] ?? 0, _swayDir.x, _swayDir.y, uvs[0][0], uvs[0][1]);
  pushVert(b, p1, _nrm, _col.r, _col.g, _col.b, phase, sw[1] ?? 0, _swayDir.x, _swayDir.y, uvs[1][0], uvs[1][1]);
  pushVert(b, p2, _nrm, _col.r, _col.g, _col.b, phase, sw[2] ?? 0, _swayDir.x, _swayDir.y, uvs[2][0], uvs[2][1]);
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {THREE.Vector3} p0 @param {THREE.Vector3} p1 @param {THREE.Vector3} p2 @param {THREE.Vector3} p3 @param {number} color @param {number} [phase] @param {number[]} [sw] */
function pushQuad(b, p0, p1, p2, p3, color, phase = 0, sw = [0, 0, 0, 0]) {
  pushTri(b, p0, p1, p2, color, phase, [sw[0] ?? 0, sw[1] ?? 0, sw[2] ?? 0]);
  pushTri(b, p0, p2, p3, color, phase, [sw[0] ?? 0, sw[2] ?? 0, sw[3] ?? 0]);
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {LifeShape} s @param {THREE.Matrix4} itemM @param {number[]} tris @param {number} [colorOverride] */
function addTris(b, s, itemM, tris, colorOverride) {
  const m = shapeMatrix(s, itemM);
  const color = colorOverride ?? s.color;
  const uvs = s.uvs;
  const sw = s.swayVerts;
  const ph = s.phase ?? 0;
  let count = 0;
  for (let i = 0; i < tris.length; i += 9) {
    const v0 = i / 3;
    const u0 = v0 * 2;
    _vA.set(tris[i], tris[i + 1], tris[i + 2]).applyMatrix4(m);
    _vB.set(tris[i + 3], tris[i + 4], tris[i + 5]).applyMatrix4(m);
    _vC.set(tris[i + 6], tris[i + 7], tris[i + 8]).applyMatrix4(m);
    pushTri(
      b, _vA, _vB, _vC, color, ph,
      sw ? [sw[v0] ?? 0, sw[v0 + 1] ?? 0, sw[v0 + 2] ?? 0] : [0, 0, 0],
      uvs ? [[uvs[u0] ?? 0, uvs[u0 + 1] ?? 0], [uvs[u0 + 2] ?? 0, uvs[u0 + 3] ?? 0], [uvs[u0 + 4] ?? 0, uvs[u0 + 5] ?? 0]] : undefined,
    );
    count++;
  }
  return count;
}

/** @param {LifeShape} s @param {THREE.Matrix4} itemM */
function shapeMatrix(s, itemM) {
  _e.set(s.rotX ?? 0, s.rotY ?? 0, s.rotZ ?? 0);
  _q.setFromEuler(_e);
  _pos.set(s.x ?? 0, s.y ?? 0, s.z ?? 0);
  _shapeM.compose(_pos, _q, _scale);
  if (s.type === 'cyl') {
    _axisM.identity();
    if (s.axis === 'z') _axisM.makeRotationX(Math.PI / 2);
    else if (s.axis === 'x') _axisM.makeRotationZ(-Math.PI / 2);
    _shapeM.multiply(_axisM);
  }
  _shapeM.premultiply(itemM);
  _nm.getNormalMatrix(_shapeM);
  return _shapeM;
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {LifeShape} s @param {THREE.Matrix4} itemM */
function addBox(b, s, itemM) {
  const m = shapeMatrix(s, itemM);
  const hx = (s.sx ?? 1) * 0.5;
  const hy = (s.sy ?? 1) * 0.5;
  const hz = (s.sz ?? 1) * 0.5;
  _col.setHex(s.color);
  for (const f of BOX_FACES) {
    _nrm.set(f.n[0], f.n[1], f.n[2]).applyMatrix3(_nm).normalize();
    _vA.set(f.verts[0][0] * hx, f.verts[0][1] * hy, f.verts[0][2] * hz).applyMatrix4(m);
    _vB.set(f.verts[1][0] * hx, f.verts[1][1] * hy, f.verts[1][2] * hz).applyMatrix4(m);
    _vC.set(f.verts[2][0] * hx, f.verts[2][1] * hy, f.verts[2][2] * hz).applyMatrix4(m);
    _vD.set(f.verts[3][0] * hx, f.verts[3][1] * hy, f.verts[3][2] * hz).applyMatrix4(m);
    pushVert(b, _vA, _nrm, _col.r, _col.g, _col.b, 0, 0, 0, 0);
    pushVert(b, _vB, _nrm, _col.r, _col.g, _col.b, 0, 0, 0, 0);
    pushVert(b, _vC, _nrm, _col.r, _col.g, _col.b, 0, 0, 0, 0);
    pushVert(b, _vA, _nrm, _col.r, _col.g, _col.b, 0, 0, 0, 0);
    pushVert(b, _vC, _nrm, _col.r, _col.g, _col.b, 0, 0, 0, 0);
    pushVert(b, _vD, _nrm, _col.r, _col.g, _col.b, 0, 0, 0, 0);
  }
  return 12;
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {LifeShape} s @param {THREE.Matrix4} itemM */
function addCyl(b, s, itemM) {
  const m = shapeMatrix(s, itemM);
  const rBot = s.r ?? 0.2;
  const rTop = s.r2 ?? rBot;
  const hy = (s.len ?? 1) * 0.5;
  const sides = Math.max(4, s.sides ?? 6);
  let tris = 0;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    _vA.set(c0 * rBot, -hy, s0 * rBot).applyMatrix4(m);
    _vB.set(c1 * rBot, -hy, s1 * rBot).applyMatrix4(m);
    _vC.set(c1 * rTop, hy, s1 * rTop).applyMatrix4(m);
    _vD.set(c0 * rTop, hy, s0 * rTop).applyMatrix4(m);
    pushQuad(b, _vA, _vD, _vC, _vB, s.color);
    if (s.caps !== false) {
      _vA.set(0, hy, 0).applyMatrix4(m);
      _vB.set(c0 * rTop, hy, s0 * rTop).applyMatrix4(m);
      _vC.set(c1 * rTop, hy, s1 * rTop).applyMatrix4(m);
      pushTri(b, _vA, _vC, _vB, s.color);
      _vA.set(0, -hy, 0).applyMatrix4(m);
      _vB.set(c0 * rBot, -hy, s0 * rBot).applyMatrix4(m);
      _vC.set(c1 * rBot, -hy, s1 * rBot).applyMatrix4(m);
      pushTri(b, _vA, _vB, _vC, s.color);
      tris += 4;
    } else {
      tris += 2;
    }
  }
  return tris;
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {LifeShape} s @param {THREE.Matrix4} itemM */
function addSphere(b, s, itemM) {
  const m = shapeMatrix(s, itemM);
  const rx = s.sx ?? s.r ?? 0.22;
  const ry = s.sy ?? s.r ?? 0.26;
  const rz = s.sz ?? s.r ?? 0.22;
  const segs = 8;
  const rings = 4;
  let tris = 0;
  const pt = (/** @type {number} */ i, /** @type {number} */ j) => {
    const phi = (j / rings) * Math.PI - Math.PI / 2;
    const th = (i / segs) * Math.PI * 2;
    const cp = Math.cos(phi);
    return new THREE.Vector3(cp * Math.cos(th) * rx, Math.sin(phi) * ry, cp * Math.sin(th) * rz).applyMatrix4(m);
  };
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = pt(i, j);
      const b1 = pt(i + 1, j);
      const c = pt(i + 1, j + 1);
      const d = pt(i, j + 1);
      if (j > 0) {
        pushTri(b, a, c, b1, s.color);
        tris++;
      }
      if (j < rings - 1) {
        pushTri(b, a, d, c, s.color);
        tris++;
      }
    }
  }
  return tris;
}

/** @param {{ pos: number[], nrm: number[], col: number[], uv: number[], sway: number[] }} b @param {boolean} withSway @param {boolean} [withUv] */
function makeGeometry(b, withSway, withUv = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  if (withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  if (withSway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(b.sway, 4));
  g.computeBoundingSphere();
  return g;
}

/**
 * Patches a PSX material with vertex-shader wind sway perpendicular to each string.
 * @param {THREE.Material} mat @param {{ value: number }} windTime @param {string} key
 */
function patchWind(mat, windTime, key) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uWindTime = windTime;
    shader.vertexShader = `uniform float uWindTime;\nattribute vec4 aSway;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float sw = sin(uWindTime * 2.1 + aSway.x + transformed.x * 0.45 + transformed.z * 0.45) * aSway.y * 0.22;
      float sw2 = sin(uWindTime * 3.7 + aSway.x * 1.3 + transformed.x * 0.7) * aSway.y * 0.08;
      transformed.x += aSway.z * sw;
      transformed.z += aSway.w * sw;
      transformed.y += abs(sw) * 0.14 + sw2;`,
    );
  };
  mat.customProgramCacheKey = () => key;
}

/** @param {LifeGlow[]} glows @param {number} far @param {string} name */
function makeFlareMesh(glows, far, name) {
  if (!glows.length) return null;
  const quad = new THREE.PlaneGeometry(1, 1);
  const mat = psxFlare(flareTexture(), far);
  mat.vertexShader = mat.vertexShader
    .replace('attribute vec3 aDir;\n', '')
    .replace(/float facing = [^;]+;/, 'float facing = 1.0;');
  const mesh = new THREE.InstancedMesh(quad, mat, glows.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  glows.forEach((g, i) => {
    m.makeScale(g.size, g.size, g.size).setPosition(g.x, g.y, g.z);
    mesh.setMatrixAt(i, m);
    c.setRGB(g.color[0], g.color[1], g.color[2]);
    mesh.setColorAt(i, c);
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.name = name;
  return mesh;
}

/**
 * Builds Three.js meshes, wind animations, omnidirectional flares and flickering welder lights
 * for a list of placed street-life descriptors.
 * @param {PlacedLife[]} items @param {import('../render/bake.js').LightGrid | null} [grid]
 */
export function buildStreetLife(items, grid = null) {
  const group = new THREE.Group();
  group.name = 'street-life';
  const windTime = { value: 0 };
  const solidB = bucket();
  const clothB = bucket();
  const willowB = bucket();
  const pavingB = bucket();
  const waterB = bucket();
  const glowB = bucket();
  const crossB = bucket();
  const lineB = bucket();
  /** @type {Record<string, number>} */
  const trisByKind = {};
  /** @type {BakeLight[]} */
  const lights = [];
  /** @type {Circle[]} */
  const circles = [];
  /** @type {Box[]} */
  const boxes = [];
  /** @type {LifeGlow[]} */
  const normalGlows = [];
  /** @type {LifeGlow[]} */
  const crossGlows = [];
  /** @type {{ mesh: THREE.Mesh, light: BakeLight | null, flare: THREE.InstancedMesh | null }[]} */
  const welders = [];
  /** @type {Map<number, THREE.Group>} */
  const firecrackerGroups = new Map();
  /** @type {THREE.Material[]} */
  const disposablesMat = [];
  /** @type {THREE.BufferGeometry[]} */
  const disposablesGeo = [];

  /** @type {Map<THREE.Texture, { pos: number[], nrm: number[], uv: number[] }>} */
  const signFaces = new Map();

  const weldMat = psxBasic({ color: 0xe4f4ff });
  disposablesMat.push(weldMat);

  for (const item of items) {
    _e.set(0, item.yaw, 0);
    _q.setFromEuler(_e);
    _pos.set(item.x, item.y, item.z);
    _itemM.compose(_pos, _q, _scale);
    _swayDir.set(-Math.sin(item.yaw), Math.cos(item.yaw));

    let kindTris = 0;
    const itemLights = item.lights;
    lights.push(...itemLights);
    circles.push(...item.circles);
    boxes.push(...item.boxes);
    for (const g of item.glows) {
      if (g.welder) continue;
      if (g.far >= 600) crossGlows.push(g);
      else normalGlows.push(g);
    }

    const itemSolidHung = item.kind === 'firecrackers' ? bucket() : null;
    const itemLineHung = item.kind === 'firecrackers' ? bucket() : null;

    for (const s of item.shapes) {
      if (s.hung && itemSolidHung && itemLineHung) {
        if (s.type === 'cyl') kindTris += addCyl(itemSolidHung, s, _itemM);
        else if (s.type === 'box') kindTris += addBox(itemSolidHung, s, _itemM);
        else if (s.type === 'line' && s.a && s.b) {
          _col.setHex(s.color);
          _vA.set(s.a[0], s.a[1], s.a[2]).applyMatrix4(_itemM);
          _vB.set(s.b[0], s.b[1], s.b[2]).applyMatrix4(_itemM);
          pushVert(itemLineHung, _vA, _nrm.set(0, 1, 0), _col.r, _col.g, _col.b, 0, 0, _swayDir.x, _swayDir.y);
          pushVert(itemLineHung, _vB, _nrm.set(0, 1, 0), _col.r, _col.g, _col.b, 0, 0, _swayDir.x, _swayDir.y);
        }
        continue;
      }
      if (s.type === 'sign' && s.text) {
        if (s.rounded) {
          const frameTarget = s.framePart === 'glow' ? glowB : solidB;
          kindTris += addTris(frameTarget, s, _itemM, shapeTris(s), s.frameColor ?? (s.bg ? 0x581412 : 0x262c34));
        } else {
          const frame = { ...s, type: /** @type {const} */ ('box'), color: s.frameColor ?? (s.bg ? 0x581412 : 0x262c34) };
          kindTris += addBox(s.framePart === 'glow' ? glowB : solidB, frame, _itemM);
        }
        const map = signTexture(s);
        let faces = signFaces.get(map);
        if (!faces) signFaces.set(map, (faces = { pos: [], nrm: [], uv: [] }));
        const szOff = (s.sz ?? 0.1) * 0.56;
        const srY = s.rotY ?? 0;
        const snX = Math.sin(srY);
        const snZ = Math.cos(srY);
        const w = s.sx ?? 2.8;
        const h = s.sy ?? 0.65;
        const outline = s.rounded ? roundedRectOutline(w * 0.96, h * 0.96, s.rounded * 0.92, s.steps ?? 3) : null;
        for (const side of s.double ? [1, -1] : [1]) {
          _vA.set((s.x ?? 0) + snX * szOff * side, s.y ?? 0, (s.z ?? 0) + snZ * szOff * side).applyMatrix4(_itemM);
          const yaw = item.yaw + srY + (side < 0 ? Math.PI : 0);
          const cy = Math.cos(yaw);
          const sy = Math.sin(yaw);
          if (outline) {
            for (let i = 0; i < outline.length; i++) {
              const p0 = outline[i];
              const p1 = outline[(i + 1) % outline.length];
              faces.pos.push(_vA.x, _vA.y, _vA.z);
              faces.nrm.push(sy, 0, cy);
              faces.uv.push(0.5, 0.5);
              faces.pos.push(_vA.x + p0[0] * cy, _vA.y + p0[1], _vA.z - p0[0] * sy);
              faces.nrm.push(sy, 0, cy);
              faces.uv.push(p0[0] / w + 0.5, p0[1] / h + 0.5);
              faces.pos.push(_vA.x + p1[0] * cy, _vA.y + p1[1], _vA.z - p1[0] * sy);
              faces.nrm.push(sy, 0, cy);
              faces.uv.push(p1[0] / w + 0.5, p1[1] / h + 0.5);
              kindTris++;
            }
          } else {
            const [hw, hh] = [w / 2, h / 2];
            for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
              const x = (u * 2 - 1) * hw;
              faces.pos.push(_vA.x + x * cy, _vA.y + (v * 2 - 1) * hh, _vA.z - x * sy);
              faces.nrm.push(sy, 0, cy);
              faces.uv.push(u, v);
            }
            kindTris += 2;
          }
        }
        continue;
      }
      if (s.type === 'weld') {
        const geo = new THREE.OctahedronGeometry((s.sx ?? 0.22) * 0.65, 0);
        const mesh = new THREE.Mesh(geo, weldMat);
        mesh.position.set(s.x ?? 0, s.y ?? 0, s.z ?? 0).applyMatrix4(_itemM);
        group.add(mesh);
        disposablesGeo.push(geo);
        const spot = item.welders[0];
        const light = spot ? (itemLights[spot.lightIndex] ?? null) : null;
        const wGlow = item.glows.find((g) => g.welder);
        const flare = wGlow ? makeFlareMesh([wGlow], wGlow.far, 'welder-flare') : null;
        if (flare) {
          group.add(flare);
          disposablesGeo.push(flare.geometry);
          disposablesMat.push(/** @type {THREE.Material} */ (flare.material));
        }
        welders.push({ mesh, light, flare });
        kindTris += 8;
        continue;
      }
      const target = s.part === 'cloth'
        ? clothB
        : s.part === 'willow'
          ? willowB
          : s.part === 'paving'
            ? pavingB
            : s.part === 'water'
              ? waterB
              : s.part === 'cross'
                ? crossB
                : s.part === 'glow'
                  ? glowB
                  : s.part === 'line'
                    ? lineB
                    : solidB;

      if (s.type === 'box') kindTris += addBox(target, s, _itemM);
      else if (s.type === 'cyl') kindTris += addCyl(target, s, _itemM);
      else if (s.type === 'sphere') kindTris += addSphere(target, s, _itemM);
      else if (s.type === 'tube' || s.type === 'capsule' || s.type === 'chamfer' || s.type === 'mesh') {
        kindTris += addTris(target, s, _itemM, shapeTris(s));
      }
      else if (s.type === 'line' && s.a && s.b) {
        _col.setHex(s.color);
        _vA.set(s.a[0], s.a[1], s.a[2]).applyMatrix4(_itemM);
        _vB.set(s.b[0], s.b[1], s.b[2]).applyMatrix4(_itemM);
        const sw = s.sway ?? [0, 0];
        const ph = s.phase ?? 0;
        pushVert(lineB, _vA, _nrm.set(0, 1, 0), _col.r, _col.g, _col.b, ph, sw[0] ?? 0, _swayDir.x, _swayDir.y);
        pushVert(lineB, _vB, _nrm.set(0, 1, 0), _col.r, _col.g, _col.b, ph, sw[1] ?? 0, _swayDir.x, _swayDir.y);
      } else if ((s.type === 'tri' || s.type === 'flag') && s.a && s.b && s.c) {
        _vA.set(s.a[0], s.a[1], s.a[2]).applyMatrix4(_itemM);
        _vB.set(s.b[0], s.b[1], s.b[2]).applyMatrix4(_itemM);
        _vC.set(s.c[0], s.c[1], s.c[2]).applyMatrix4(_itemM);
        pushTri(target, _vA, _vB, _vC, s.color, s.phase ?? 0, s.sway);
        kindTris += 1;
      } else if (s.type === 'quad' && s.a && s.b && s.c && s.d) {
        _vA.set(s.a[0], s.a[1], s.a[2]).applyMatrix4(_itemM);
        _vB.set(s.b[0], s.b[1], s.b[2]).applyMatrix4(_itemM);
        _vC.set(s.c[0], s.c[1], s.c[2]).applyMatrix4(_itemM);
        _vD.set(s.d[0], s.d[1], s.d[2]).applyMatrix4(_itemM);
        pushQuad(target, _vA, _vB, _vC, _vD, s.color, s.phase ?? 0, s.sway);
        kindTris += 2;
      }
    }
    if (itemSolidHung && itemLineHung && (itemSolidHung.pos.length || itemLineHung.pos.length)) {
      const hg = new THREE.Group();
      hg.name = `firecrackers-${item.firecrackerId ?? item.seed}`;
      if (itemSolidHung.pos.length) {
        const geo = grid ? bakeGeometry(makeGeometry(itemSolidHung, false), grid) : noBake(makeGeometry(itemSolidHung, false));
        const mat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
        hg.add(new THREE.Mesh(geo, mat));
        disposablesGeo.push(geo);
        disposablesMat.push(mat);
      }
      if (itemLineHung.pos.length) {
        const geo = makeGeometry(itemLineHung, false);
        const mat = psxLine({ vertexColors: true });
        hg.add(new THREE.LineSegments(geo, mat));
        disposablesGeo.push(geo);
        disposablesMat.push(mat);
      }
      group.add(hg);
      firecrackerGroups.set(item.firecrackerId ?? item.seed, hg);
    }
    trisByKind[item.kind] = (trisByKind[item.kind] ?? 0) + kindTris;
  }

  // One mesh a picture: the boards of a quarter are some 400 faces with 18 pictures.
  for (const [map, f] of signFaces) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(f.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(f.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(f.uv, 2));
    const mat = psxBasic({ map, lit: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-signs';
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }

  /** @param {THREE.BufferGeometry} geo */
  const bake = (geo) => (grid ? bakeGeometry(geo, grid) : noBake(geo));

  if (solidB.pos.length) {
    const geo = bake(makeGeometry(solidB, false));
    const mat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-solid';
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (clothB.pos.length) {
    const geo = bake(makeGeometry(clothB, true));
    const mat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
    patchWind(mat, windTime, 'psx-life-cloth');
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-cloth';
    mesh.frustumCulled = false;
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (willowB.pos.length) {
    const geo = bake(makeGeometry(willowB, true, true));
    const mat = psxLambert({ map: willowLeafTexture(), alphaTest: 0.42, vertexColors: true, baked: true, side: THREE.DoubleSide });
    patchWind(mat, windTime, 'psx-life-willow');
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-willow';
    mesh.frustumCulled = false;
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (pavingB.pos.length) {
    const geo = bake(makeGeometry(pavingB, false, true));
    const mat = psxLambert({ map: cutStoneTexture(), vertexColors: true, baked: true, wet: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-paving';
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (waterB.pos.length) {
    const geo = bake(makeGeometry(waterB, false, true));
    const mat = psxLambert({ map: darkWaterTexture(), vertexColors: true, baked: true, wet: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-water';
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (glowB.pos.length) {
    const geo = makeGeometry(glowB, false);
    const mat = psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-glow';
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (crossB.pos.length) {
    const geo = makeGeometry(crossB, false);
    const mat = psxBasic({ vertexColors: true, fog: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'street-life-cross';
    group.add(mesh);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }
  if (lineB.pos.length) {
    const geo = makeGeometry(lineB, true);
    const mat = psxLine({ vertexColors: true });
    patchWind(mat, windTime, 'psx-life-line');
    const lines = new THREE.LineSegments(geo, mat);
    lines.name = 'street-life-lines';
    lines.frustumCulled = false;
    group.add(lines);
    disposablesGeo.push(geo);
    disposablesMat.push(mat);
  }

  const normalFlares = makeFlareMesh(normalGlows, 420, 'street-life-flares');
  if (normalFlares) {
    group.add(normalFlares);
    disposablesGeo.push(normalFlares.geometry);
    disposablesMat.push(/** @type {THREE.Material} */ (normalFlares.material));
  }
  const crossFlares = makeFlareMesh(crossGlows, 1400, 'street-life-cross-flares');
  if (crossFlares) {
    group.add(crossFlares);
    disposablesGeo.push(crossFlares.geometry);
    disposablesMat.push(/** @type {THREE.Material} */ (crossFlares.material));
  }

  /** @param {number} dt */
  function update(dt) {
    windTime.value += dt;
    const t = windTime.value;
    const on = Math.sin(t * 1.3) > -0.2 && Math.sin(t * 47) + Math.sin(t * 31) > -0.7;
    for (const w of welders) {
      w.mesh.visible = on;
      if (w.flare) w.flare.visible = on;
      if (w.light) setPoolLight(w.light, on);
    }
  }

  /** @param {number} id @param {boolean} hung */
  function setFirecrackerHung(id, hung) {
    const hg = firecrackerGroups.get(id);
    if (hg) hg.visible = hung;
  }

  function dispose() {
    group.parent?.remove(group);
    for (const g of disposablesGeo) g.dispose();
    for (const m of disposablesMat) m.dispose();
  }

  return { group, update, setFirecrackerHung, trisByKind, lights, boxes, circles, dispose };
}
