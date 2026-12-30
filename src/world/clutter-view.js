/**
 * Procedural meshes and renderer for roadside clutter (`clutter.js`). Each kind is assembled from
 * its individual merged part geometries so standing objects and their flying debris match. Static
 * items batch into at most two draw calls per chunk (solid + glow), and flying parts share at most
 * two dynamic draw calls with Bayer-dithered fade-out.
 */

import * as THREE from 'three';
import { MeshBuilder, smoothNormals } from '../render/builder.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { addFadeDither } from '../traffic/debris-view.js';
import { CLUTTER_RULES } from './clutter.js';
import { bentTube, chamferBox, taperedPost } from './fittings.js';

/**
 * @typedef {{ pos: Float32Array, nrm: Float32Array, col: Float32Array, uv: Float32Array, count: number }} PartLayer
 * @typedef {{ cx: number, cy: number, cz: number, solid: PartLayer, glow: PartLayer | null }} PartTemplate
 */

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _tmpC = new THREE.Color();

/** Adds a rounded-edge box built from a tapered shaft or chamfered frame member, never a bare block.
 * @param {MeshBuilder} b @param {string} k @param {number} cx @param {number} cy @param {number} cz
 * @param {number} sx @param {number} sy @param {number} sz @param {number} rx @param {number} rz
 */
function tiltedBox(b, k, cx, cy, cz, sx, sy, sz, rx = 0, rz = 0, ry = 0) {
  const m = new THREE.Matrix4().makeTranslation(cx, cy, cz);
  if (ry) m.multiply(new THREE.Matrix4().makeRotationY(ry));
  if (rx) m.multiply(new THREE.Matrix4().makeRotationX(rx));
  if (rz) m.multiply(new THREE.Matrix4().makeRotationZ(rz));
  b.pushMatrix(m);
  b.box(k, 0, 0, 0, sx, sy, sz, { bottom: true, top: true });
  b.pop();
}

/**
 * Emits a double-sided parametric grid surface with per-cell vertex color callback.
 * @param {MeshBuilder} b @param {string} key @param {number} nx @param {number} ny
 * @param {(u: number, v: number) => [number, number, number]} sample
 * @param {(u: number, v: number) => number} colorAt
 */
function gridSheet(b, key, nx, ny, sample, colorAt) {
  /** @type {[number, number, number][][]} */
  const pts = [];
  for (let i = 0; i <= nx; i++) {
    const row = [];
    for (let j = 0; j <= ny; j++) row.push(sample(i / nx, j / ny));
    pts.push(row);
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      b.setColor(colorAt((i + 0.5) / nx, (j + 0.5) / ny));
      b.quad(key, pts[i][j], pts[i + 1][j], pts[i + 1][j + 1], pts[i][j + 1], [i / nx, j / ny, (i + 1) / nx, (j + 1) / ny]);
    }
  }
}

/** Adds an angled 6-sided strut between `p0` and `p1`.
 * @param {MeshBuilder} b @param {string} k @param {[number, number, number]} p0 @param {[number, number, number]} p1
 * @param {number} r0 @param {number} [r1] @param {number} [sides]
 */
function strut(b, k, p0, p1, r0, r1 = r0, sides = 6) {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz) || 1e-4;
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, dir);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  b.pushMatrix(m);
  b.cylinder(k, 0, 0, 0, r0, len, sides, 'y', { r2: r1, caps: true });
  b.pop();
}

/** Adds a faceted low-poly fruit ellipsoid (6 sides, 2 bands) centered at `(x, y, z)`.
 * @param {MeshBuilder} b @param {string} k @param {number} x @param {number} y @param {number} z
 * @param {number} rx @param {number} ry @param {number} rz @param {number} color
 */
function fruit(b, k, x, y, z, rx, ry, rz, color) {
  const sides = 6;
  b.setColor(color);
  /** @type {[number, number, number]} */
  const top = [x, y + ry, z];
  /** @type {[number, number, number]} */
  const bot = [x, y - ry, z];
  /** @type {[number, number, number][]} */
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ring.push([x + Math.cos(a) * rx, y, z + Math.sin(a) * rz]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    b.tri(k, ring[i], ring[j], top);
    b.tri(k, ring[j], ring[i], bot);
  }
}

/**
 * Adds a slatted wooden crate: 4 corner posts, 3 spaced horizontal side slats per face, and 3
 * bottom slats so gaps show between boards.
 * @param {MeshBuilder} b @param {string} k @param {number} cx @param {number} cy @param {number} cz
 * @param {number} w @param {number} h @param {number} d @param {number} yaw @param {number} wood @param {number} dark
 */
function slattedCrate(b, k, cx, cy, cz, w, h, d, yaw, wood, dark) {
  b.push(cx, cy, cz, yaw);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const post = 0.045;
  const slatT = 0.022;
  const slatH = h * 0.23;

  b.setColor(dark);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(k, sx * (hw - post * 0.5), h * 0.5, sz * (hd - post * 0.5), post, h, post, { bottom: true });
    }
  }
  b.setColor(wood);
  for (const row of [0.16, 0.5, 0.84]) {
    const ry = h * row;
    b.box(k, 0, ry, hd - slatT * 0.5, w, slatH, slatT, { bottom: true });
    b.box(k, 0, ry, -hd + slatT * 0.5, w, slatH, slatT, { bottom: true });
    b.box(k, hw - slatT * 0.5, ry, 0, slatT, slatH, d, { bottom: true });
    b.box(k, -hw + slatT * 0.5, ry, 0, slatT, slatH, d, { bottom: true });
  }
  for (const off of [-0.32, 0, 0.32]) {
    b.box(k, 0, slatT * 0.5, off * d, w - post * 0.5, slatT, d * 0.24, { bottom: true });
  }
  b.pop();
}

/** Builds a corrugated bent metal sheet. @param {MeshBuilder} b @param {number} w @param {number} h @param {number} waves @param {number} amp @param {number} bend @param {number} c0 @param {number} c1 */
function corrugatedSheet(b, w, h, waves, amp, bend, c0, c1) {
  const col0 = new THREE.Color(c0);
  const col1 = new THREE.Color(c1);
  gridSheet(b, 's', 12, 4, (u, v) => {
    const x = (u - 0.5) * w;
    const y = v * h;
    const rib = Math.sin(u * waves * Math.PI * 2) * amp;
    const curve = bend * Math.sin(v * Math.PI) + (u - 0.5) * (v - 0.5) * bend * 1.4;
    const crease = Math.exp(-((v - 0.55) ** 2) * 18) * bend * 0.6;
    return [x, y, rib + curve + crease];
  }, (u, v) => {
    const rust = v < 0.28 ? 0.85 : Math.abs(Math.sin(u * 11 + v * 5)) > 0.72 ? 0.6 : 0.08;
    const ribShade = 0.82 + 0.18 * Math.cos(u * waves * Math.PI * 2);
    _tmpC.copy(col0).lerp(col1, rust).multiplyScalar(ribShade);
    return _tmpC.getHex();
  });
}

/** Builds an 8-sided spoked wheel (rim, tire, hub, 6 spokes) centered at `(0, 0, 0)`, axle on X. @param {MeshBuilder} b @param {number} r @param {number} thick */
function spokedWheel(b, r, thick) {
  const sides = 8;
  const inner = r * 0.76;
  const hw = thick * 0.5;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const y0 = Math.sin(a0);
    const z0 = Math.cos(a0);
    const y1 = Math.sin(a1);
    const z1 = Math.cos(a1);
    b.setColor(0x202226);
    b.quad('s', [-hw, y0 * r, z0 * r], [hw, y0 * r, z0 * r], [hw, y1 * r, z1 * r], [-hw, y1 * r, z1 * r]);
    b.setColor(0x52483c);
    b.quad('s', [hw, y0 * inner, z0 * inner], [hw, y0 * r, z0 * r], [hw, y1 * r, z1 * r], [hw, y1 * inner, z1 * inner]);
    b.quad('s', [-hw, y0 * r, z0 * r], [-hw, y0 * inner, z0 * inner], [-hw, y1 * inner, z1 * inner], [-hw, y1 * r, z1 * r]);
  }
  b.setColor(0x70604c).cylinder('s', 0, 0, 0, r * 0.18, thick * 1.4, 6, 'x');
  b.setColor(0x8c7050);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    strut(b, 's', [0, 0, 0], [0, Math.sin(a) * inner, Math.cos(a) * inner], 0.016, 0.014, 4);
  }
}

/** Converts a `MeshBuilder` into a centered `PartLayer` array set. @param {MeshBuilder} b @param {number} cx @param {number} cy @param {number} cz @param {number} crease @returns {PartLayer | null} */
function extractLayer(b, cx, cy, cz, crease) {
  if (b.isEmpty()) return null;
  const { geometry } = b.geometry(['s', 'g']);
  if (crease > 0) smoothNormals(geometry, crease);
  const p = /** @type {Float32Array} */ (geometry.getAttribute('position').array);
  const n = /** @type {Float32Array} */ (geometry.getAttribute('normal').array);
  const c = /** @type {Float32Array} */ (geometry.getAttribute('color').array);
  const u = /** @type {Float32Array} */ (geometry.getAttribute('uv').array);
  const count = p.length / 3;
  const pos = new Float32Array(p.length);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = p[i * 3] - cx;
    pos[i * 3 + 1] = p[i * 3 + 1] - cy;
    pos[i * 3 + 2] = p[i * 3 + 2] - cz;
  }
  const layer = { pos, nrm: new Float32Array(n), col: new Float32Array(c), uv: new Float32Array(u), count };
  geometry.dispose();
  return layer;
}

/** Finalizes one clutter part from its builder(s), centering around its bounding box midpoint. @param {MeshBuilder} solidB @param {MeshBuilder | null} glowB @param {number} [crease] @returns {PartTemplate} */
function finishPart(solidB, glowB = null, crease = 0) {
  let x0 = Infinity;
  let y0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z1 = -Infinity;
  for (const b of [solidB, glowB]) {
    if (!b || b.isEmpty()) continue;
    for (const part of b.parts.values()) {
      for (let i = 0; i < part.pos.length; i += 3) {
        const px = part.pos[i];
        const py = part.pos[i + 1];
        const pz = part.pos[i + 2];
        if (px < x0) x0 = px;
        if (py < y0) y0 = py;
        if (pz < z0) z0 = pz;
        if (px > x1) x1 = px;
        if (py > y1) y1 = py;
        if (pz > z1) z1 = pz;
      }
    }
  }
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const solid = extractLayer(solidB, cx, cy, cz, crease) || {
    pos: new Float32Array(0), nrm: new Float32Array(0), col: new Float32Array(0), uv: new Float32Array(0), count: 0,
  };
  const glow = glowB ? extractLayer(glowB, cx, cy, cz, 0) : null;
  return { cx, cy, cz, solid, glow };
}

/** Builds the 9 parts of a street market stall. */
function buildStall() {
  /** @type {PartTemplate[]} */
  const parts = [];
  const corners = [
    [-1.18, 2.02, 0.62],
    [1.18, 2.02, 0.62],
    [-1.18, 2.34, -0.62],
    [1.18, 2.34, -0.62],
  ];
  for (const [x, top, z] of corners) {
    const b = new MeshBuilder();
    b.setColor(0x9a7547).cylinder('s', x, top * 0.5, z, 0.042, top, 6, 'y', { r2: 0.036 });
    b.setColor(0x52402b).cylinder('s', x, 0.05, z, 0.068, 0.1, 6, 'y', { r2: 0.055 });
    b.setColor(0x3a2e22).cylinder('s', x, top - 0.12, z, 0.05, 0.06, 6, 'y');
    parts.push(finishPart(b));
  }

  const canopy = new MeshBuilder();
  const stripe = (/** @type {number} */ u, /** @type {number} */ v) => {
    const s = Math.floor(u * 8) % 2 === 0;
    const base = s ? 0xd94330 : 0xf4ead2;
    return v < 0.12 || v > 0.88 ? new THREE.Color(base).multiplyScalar(0.86).getHex() : base;
  };
  gridSheet(canopy, 's', 8, 4, (u, v) => {
    const x = (u - 0.5) * 2.7;
    const z = (v - 0.5) * 1.62;
    const slope = 2.36 - v * 0.34;
    const sag = -Math.sin(u * Math.PI) * 0.14 * Math.sin(v * Math.PI) - Math.abs(Math.sin(u * Math.PI * 4)) * 0.025;
    return [x, slope + sag, z];
  }, stripe);
  gridSheet(canopy, 's', 8, 1, (u, v) => {
    const x = (u - 0.5) * 2.7;
    const scallop = Math.abs(Math.sin(u * Math.PI * 4)) * 0.08 * (1 - v);
    return [x, 1.84 + v * 0.18 - scallop, 0.82];
  }, (u) => (Math.floor(u * 8) % 2 === 0 ? 0xc03224 : 0xe4d7ba));
  const bulb = new MeshBuilder();
  bulb.setColor(0xffdfa0).cylinder('g', 0, 2.04, 0, 0.055, 0.12, 5, 'y', { r2: 0.03 });
  parts.push(finishPart(canopy, bulb, 45));

  const counter = new MeshBuilder();
  counter.setColor(0x9c7246);
  for (const off of [-0.42, -0.14, 0.14, 0.42]) {
    counter.box('s', 0, 0.86, off, 2.42, 0.045, 0.23, { bottom: true });
  }
  counter.setColor(0x6e4f30);
  counter.box('s', 0, 0.8, 0.45, 2.38, 0.08, 0.06, { bottom: true });
  counter.box('s', 0, 0.8, -0.45, 2.38, 0.08, 0.06, { bottom: true });
  for (const sx of [-1.05, 0, 1.05]) counter.box('s', sx, 0.78, 0, 0.06, 0.08, 0.96, { bottom: true });
  parts.push(finishPart(counter));

  const skirt = new MeshBuilder();
  skirt.setColor(0x7c5834);
  for (const sy of [0.22, 0.4, 0.58]) {
    skirt.box('s', 0, sy, 0.52, 2.36, 0.13, 0.03, { bottom: true });
  }
  skirt.setColor(0x5b3f24);
  for (const sx of [-1.02, 0, 1.02]) skirt.box('s', sx, 0.42, 0.48, 0.06, 0.72, 0.06, { bottom: true });
  skirt.setColor(0x8c653b);
  for (const off of [-0.26, 0.06, 0.34]) skirt.box('s', 0, 0.28, off, 2.2, 0.035, 0.22, { bottom: true });
  parts.push(finishPart(skirt));

  const trayL = new MeshBuilder();
  slattedCrate(trayL, 's', -0.58, 0.89, 0.02, 0.88, 0.18, 0.66, 0.05, 0xa88250, 0x70532e);
  const citrus = [0xf08c20, 0xf2b024, 0xe86c1c, 0x6ba836];
  for (let i = 0; i < 8; i++) {
    const fx = -0.86 + (i % 4) * 0.18;
    const fz = -0.11 + Math.floor(i / 4) * 0.22;
    fruit(trayL, 's', fx, 1.03 + (i % 3) * 0.03, fz, 0.095, 0.085, 0.095, citrus[i % citrus.length]);
  }
  fruit(trayL, 's', -0.62, 1.13, 0.02, 0.095, 0.09, 0.095, 0xf29e20);
  parts.push(finishPart(trayL));

  const trayR = new MeshBuilder();
  slattedCrate(trayR, 's', 0.54, 0.89, 0.02, 0.9, 0.18, 0.66, -0.06, 0x9e7748, 0x684c2c);
  const tropical = [0xd4382c, 0x4b993a, 0xecd032, 0x72b03a];
  fruit(trayR, 's', 0.34, 1.07, -0.05, 0.16, 0.13, 0.16, 0x3f7832);
  fruit(trayR, 's', 0.72, 1.04, 0.08, 0.11, 0.095, 0.14, 0xe64830);
  for (let i = 0; i < 6; i++) {
    fruit(trayR, 's', 0.28 + (i % 3) * 0.22, 1.01 + (i === 4 ? 0.08 : 0), -0.16 + Math.floor(i / 3) * 0.28, 0.088, 0.08, 0.088, tropical[i % tropical.length]);
  }
  parts.push(finishPart(trayR));

  return parts;
}

/** Builds the 4 parts of leaning corrugated bent tin sheets. */
function buildTin() {
  const p0 = new MeshBuilder();
  p0.push(-0.22, 0, -0.05, 0.08);
  p0.pushMatrix(new THREE.Matrix4().makeRotationX(-0.24));
  corrugatedSheet(p0, 1.18, 1.38, 6, 0.045, 0.1, 0x9aa6b0, 0x8a4728);
  p0.pop();
  p0.pop();

  const p1 = new MeshBuilder();
  p1.push(0.46, 0, 0.06, -0.12);
  p1.pushMatrix(new THREE.Matrix4().makeRotationX(-0.18));
  corrugatedSheet(p1, 0.96, 1.12, 5, 0.04, -0.12, 0x899299, 0x9e512c);
  p1.pop();
  p1.pop();

  const p2 = new MeshBuilder();
  p2.push(0.08, 0, 0.14, 0.22);
  p2.pushMatrix(new THREE.Matrix4().makeRotationX(-0.42));
  corrugatedSheet(p2, 0.72, 0.68, 4, 0.032, 0.09, 0x708088, 0x7d3b22);
  p2.pop();
  p2.pop();

  const p3 = new MeshBuilder();
  p3.setColor(0x6e5034);
  strut(p3, 's', [-0.65, 0, -0.24], [0.65, 0, -0.24], 0.038, 0.035, 5);
  strut(p3, 's', [-0.4, 0, -0.22], [-0.4, 0.72, -0.06], 0.032, 0.028, 5);
  strut(p3, 's', [0.38, 0, -0.2], [0.38, 0.62, -0.04], 0.032, 0.028, 5);

  return [finishPart(p0, null, 52), finishPart(p1, null, 52), finishPart(p2, null, 52), finishPart(p3)];
}

/** Builds the 6 parts of a stacked slatted wooden crate pile. */
function buildCrate() {
  /** @type {PartTemplate[]} */
  const parts = [];
  const layouts = [
    [-0.24, 0, 0.04, 0.52, 0.38, 0.44, 0.08, 0xc09458, 0x7a5730],
    [0.26, 0, -0.08, 0.5, 0.36, 0.42, -0.14, 0x3b6ca8, 0x26466d],
    [-0.12, 0.38, -0.06, 0.5, 0.36, 0.42, -0.22, 0xa87c4a, 0x6b4b28],
    [0.2, 0.36, 0.14, 0.46, 0.32, 0.4, 0.25, 0xc8a26c, 0x7c5c36],
    [0.0, 0.72, 0.02, 0.48, 0.34, 0.4, 0.42, 0x458068, 0x2b5041],
  ];
  for (const [x, y, z, w, h, d, yaw, col, dark] of layouts) {
    const b = new MeshBuilder();
    slattedCrate(b, 's', x, y, z, w, h, d, yaw, col, dark);
    parts.push(finishPart(b));
  }
  const lid = new MeshBuilder();
  lid.push(-0.24, 0.74, 0.28, -0.18);
  lid.pushMatrix(new THREE.Matrix4().makeRotationX(-0.9));
  lid.setColor(0xb8905a);
  for (const off of [-0.14, 0, 0.14]) lid.box('s', off, 0, 0, 0.11, 0.024, 0.46, { bottom: true });
  lid.setColor(0x6e5030);
  lid.box('s', 0, -0.02, -0.15, 0.42, 0.025, 0.04, { bottom: true });
  lid.box('s', 0, -0.02, 0.15, 0.42, 0.025, 0.04, { bottom: true });
  lid.pop();
  lid.pop();
  parts.push(finishPart(lid));
  return parts;
}

/** Builds the 3 parts of a molded monoblock plastic chair. */
function buildChair() {
  const plastic = 0x2f74c6;
  const plasticDark = 0x23589a;

  const seat = new MeshBuilder();
  gridSheet(seat, 's', 6, 5, (u, v) => {
    const x = (u - 0.5) * 0.48;
    const z = (v - 0.5) * 0.46;
    const dish = -0.022 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    const waterfall = v > 0.78 ? -(((v - 0.78) / 0.22) ** 2) * 0.055 : 0;
    const lip = Math.abs(u - 0.5) > 0.44 ? 0.018 : 0;
    return [x, 0.44 + dish + waterfall + lip, z];
  }, (_u, v) => (v > 0.8 ? plasticDark : plastic));
  seat.setColor(plasticDark);
  tiltedBox(seat, 's', 0, 0.415, 0.21, 0.48, 0.032, 0.03);
  tiltedBox(seat, 's', 0, 0.415, -0.21, 0.48, 0.032, 0.03);
  tiltedBox(seat, 's', -0.22, 0.415, 0, 0.03, 0.032, 0.42);
  tiltedBox(seat, 's', 0.22, 0.415, 0, 0.03, 0.032, 0.42);

  const back = new MeshBuilder();
  back.setColor(plastic);
  for (const sx of [-1, 1]) {
    strut(back, 's', [sx * 0.21, 0.44, -0.21], [sx * 0.19, 0.78, -0.26], 0.026, 0.022, 5);
    strut(back, 's', [sx * 0.22, 0.44, 0.16], [sx * 0.23, 0.61, 0.14], 0.022, 0.02, 5);
    strut(back, 's', [sx * 0.23, 0.61, 0.14], [sx * 0.2, 0.62, -0.23], 0.024, 0.022, 5);
  }
  gridSheet(back, 's', 6, 3, (u, v) => {
    const x = (u - 0.5) * 0.38;
    const arch = Math.sin(u * Math.PI) * 0.05;
    const y = 0.62 + v * 0.18 + arch * v;
    const z = -0.23 - v * 0.04 - Math.sin(u * Math.PI) * 0.035;
    return [x, y, z];
  }, (_u, v) => (v > 0.75 ? plasticDark : plastic));
  for (const sx of [-0.11, 0, 0.11]) {
    strut(back, 's', [sx, 0.45, -0.21], [sx, 0.65, -0.25], 0.018, 0.016, 4);
  }

  const legs = new MeshBuilder();
  legs.setColor(plasticDark);
  strut(legs, 's', [-0.21, 0.42, 0.18], [-0.26, 0, 0.24], 0.028, 0.017, 5);
  strut(legs, 's', [0.21, 0.42, 0.18], [0.26, 0, 0.24], 0.028, 0.017, 5);
  strut(legs, 's', [-0.2, 0.42, -0.19], [-0.25, 0, -0.26], 0.028, 0.017, 5);
  strut(legs, 's', [0.2, 0.42, -0.19], [0.25, 0, -0.26], 0.028, 0.017, 5);
  strut(legs, 's', [-0.23, 0.22, 0.21], [-0.22, 0.22, -0.22], 0.015, 0.015, 4);
  strut(legs, 's', [0.23, 0.22, 0.21], [0.22, 0.22, -0.22], 0.015, 0.015, 4);

  return [finishPart(seat, null, 45), finishPart(back, null, 45), finishPart(legs)];
}

/** Builds the 4 parts of a molded plastic street table. */
function buildTable() {
  const topColor = 0xdce4e8;
  const rimColor = 0x9aa9b4;
  const legColor = 0xb8c6ce;

  const top = new MeshBuilder();
  top.setColor(topColor);
  const rx = 0.56;
  const rz = 0.36;
  const bevel = 0.07;
  /** @type {[number, number][]} */
  const pts = [
    [-rx + bevel, -rz], [rx - bevel, -rz],
    [rx, -rz + bevel], [rx, rz - bevel],
    [rx - bevel, rz], [-rx + bevel, rz],
    [-rx, rz - bevel], [-rx, -rz + bevel],
  ];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    top.setColor(topColor).tri('s', [0, 0.735, 0], [a[0], 0.728, a[1]], [b[0], 0.728, b[1]]);
    top.setColor(rimColor).quad('s', [a[0], 0.68, a[1]], [b[0], 0.68, b[1]], [b[0], 0.728, b[1]], [a[0], 0.728, a[1]]);
  }

  const legL = new MeshBuilder();
  legL.setColor(legColor);
  strut(legL, 's', [-0.46, 0.69, 0.27], [-0.52, 0, 0.32], 0.032, 0.02, 5);
  strut(legL, 's', [-0.46, 0.69, -0.27], [-0.52, 0, -0.32], 0.032, 0.02, 5);
  strut(legL, 's', [-0.49, 0.34, 0.29], [-0.49, 0.34, -0.29], 0.018, 0.018, 4);

  const legR = new MeshBuilder();
  legR.setColor(legColor);
  strut(legR, 's', [0.46, 0.69, 0.27], [0.52, 0, 0.32], 0.032, 0.02, 5);
  strut(legR, 's', [0.46, 0.69, -0.27], [0.52, 0, -0.32], 0.032, 0.02, 5);
  strut(legR, 's', [0.49, 0.34, 0.29], [0.49, 0.34, -0.29], 0.018, 0.018, 4);

  const items = new MeshBuilder();
  items.setColor(0xd83226).cylinder('s', -0.18, 0.81, 0.06, 0.036, 0.16, 6, 'y', { r2: 0.022 });
  items.setColor(0xecd428).cylinder('s', -0.06, 0.8, -0.02, 0.032, 0.14, 6, 'y', { r2: 0.018 });
  items.setColor(0x4aa854).cylinder('s', 0.16, 0.77, 0.08, 0.068, 0.075, 6, 'y', { r2: 0.05 });

  return [finishPart(top, null, 35), finishPart(legL), finishPart(legR), finishPart(items)];
}

/** Builds the 5 parts of a laundry line with poles, sagging rope, shirt, trousers and towel. */
function buildLaundry() {
  const poleL = new MeshBuilder();
  poleL.setColor(0x886c42).cylinder('s', -1.32, 1.12, 0, 0.04, 2.24, 6, 'y', { r2: 0.03 });
  poleL.setColor(0x706c64).cylinder('s', -1.32, 0.08, 0, 0.12, 0.16, 6, 'y', { r2: 0.08 });
  strut(poleL, 's', [-1.32, 2.15, 0], [-1.38, 2.3, 0.04], 0.02, 0.015, 4);
  strut(poleL, 's', [-1.32, 2.15, 0], [-1.26, 2.3, -0.04], 0.02, 0.015, 4);

  const poleR = new MeshBuilder();
  poleR.setColor(0x886c42).cylinder('s', 1.32, 1.12, 0, 0.04, 2.24, 6, 'y', { r2: 0.03 });
  poleR.setColor(0x706c64).cylinder('s', 1.32, 0.08, 0, 0.12, 0.16, 6, 'y', { r2: 0.08 });
  strut(poleR, 's', [1.32, 2.15, 0], [1.38, 2.3, 0.04], 0.02, 0.015, 4);
  strut(poleR, 's', [1.32, 2.15, 0], [1.26, 2.3, -0.04], 0.02, 0.015, 4);

  const sagY = (/** @type {number} */ x) => 2.18 - 0.3 * (1 - (x / 1.32) ** 2);

  const shirt = new MeshBuilder();
  shirt.setColor(0xc8c0aa);
  for (let i = 0; i < 6; i++) {
    const x0 = -1.32 + (i / 6) * 2.64;
    const x1 = -1.32 + ((i + 1) / 6) * 2.64;
    strut(shirt, 's', [x0, sagY(x0), 0], [x1, sagY(x1), 0], 0.012, 0.012, 4);
  }
  gridSheet(shirt, 's', 4, 3, (u, v) => {
    const x = -0.68 + (u - 0.5) * 0.5;
    const top = sagY(x);
    return [x, top - (1 - v) * 0.58, Math.sin((1 - v) * Math.PI) * 0.09 + Math.sin(u * 4) * 0.03];
  }, (_u, v) => (v > 0.7 ? 0xe05848 : 0xc84234));
  tiltedBox(shirt, 's', -0.96, sagY(-0.68) - 0.14, 0.03, 0.22, 0.16, 0.05, 0.05, 0.48);
  tiltedBox(shirt, 's', -0.4, sagY(-0.68) - 0.14, 0.03, 0.22, 0.16, 0.05, 0.05, -0.48);

  const trousers = new MeshBuilder();
  gridSheet(trousers, 's', 2, 3, (u, v) => {
    const x = -0.06 + (u - 0.5) * 0.18 - (1 - v) * 0.05;
    return [x, sagY(0.05) - (1 - v) * 0.74, Math.sin((1 - v) * 3.1) * 0.07];
  }, () => 0x355888);
  gridSheet(trousers, 's', 2, 3, (u, v) => {
    const x = 0.16 + (u - 0.5) * 0.18 + (1 - v) * 0.05;
    return [x, sagY(0.05) - (1 - v) * 0.74, Math.sin((1 - v) * 2.8 + 0.5) * 0.08];
  }, () => 0x2c4b74);

  const towel = new MeshBuilder();
  gridSheet(towel, 's', 4, 4, (u, v) => {
    const x = 0.76 + (u - 0.5) * 0.62;
    return [x, sagY(x) - (1 - v) * 0.88, Math.sin((1 - v) * Math.PI * 1.4) * 0.11 + Math.sin(u * Math.PI) * 0.04];
  }, (_u, v) => (Math.floor(v * 5) % 2 === 0 ? 0xf0e4c8 : 0x3ca098));

  return [finishPart(poleL), finishPart(poleR), finishPart(shirt, null, 45), finishPart(trousers, null, 45), finishPart(towel, null, 45)];
}

/** Builds the 5 parts of a tied bundle of segmented bamboo culms. */
function buildBamboo() {
  /** @type {PartTemplate[]} */
  const parts = [];
  /** @type {[[number, number, number], [number, number, number], number, number][]} */
  const specs = [
    [[-0.08, 0, 0.05], [-0.18, 2.55, 0.1], 0.052, 0x6c8842],
    [[0.09, 0, -0.04], [0.16, 2.48, -0.08], 0.048, 0x7b9648],
    [[-0.02, 0, -0.1], [-0.06, 2.38, -0.16], 0.046, 0x9aa258],
    [[0.12, 0, 0.09], [0.22, 2.28, 0.14], 0.044, 0x637e3c],
  ];
  for (const [s0, s1, r, col] of specs) {
    const b = new MeshBuilder();
    b.setColor(col);
    strut(b, 's', s0, s1, r, r * 0.62, 6);
    b.setColor(0xb8a868);
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const mx = s0[0] + (s1[0] - s0[0]) * t;
      const my = s0[1] + (s1[1] - s0[1]) * t;
      const mz = s0[2] + (s1[2] - s0[2]) * t;
      b.cylinder('s', mx, my, mz, r * 1.18 * (1 - 0.35 * t), 0.05, 6, 'y');
    }
    parts.push(finishPart(b));
  }
  const tie = new MeshBuilder();
  tie.setColor(0x8c844a);
  strut(tie, 's', [-0.14, 0, -0.06], [0.06, 1.92, 0.08], 0.042, 0.028, 6);
  tie.setColor(0x4a3826);
  tie.cylinder('s', 0.02, 0.72, 0, 0.19, 0.065, 8, 'y');
  tie.cylinder('s', 0.04, 1.48, 0, 0.21, 0.065, 8, 'y');
  parts.push(finishPart(tie));
  return parts;
}

/** Builds the 7 parts of a wooden fruit pushcart. */
function buildCart() {
  const wheelL = new MeshBuilder();
  wheelL.push(-0.56, 0.34, 0, 0);
  spokedWheel(wheelL, 0.34, 0.08);
  wheelL.pop();

  const wheelR = new MeshBuilder();
  wheelR.push(0.56, 0.34, 0, 0);
  spokedWheel(wheelR, 0.34, 0.08);
  wheelR.pop();

  const bed = new MeshBuilder();
  bed.setColor(0x9a6d3e);
  for (const ox of [-0.36, -0.18, 0, 0.18, 0.36]) bed.box('s', ox, 0.56, 0.02, 0.15, 0.045, 1.38, { bottom: true });
  bed.setColor(0x6e4b28);
  bed.box('s', 0, 0.52, -0.46, 1.02, 0.07, 0.07, { bottom: true });
  bed.box('s', 0, 0.52, 0.5, 1.02, 0.07, 0.07, { bottom: true });
  bed.setColor(0x464a4e).cylinder('s', 0, 0.34, 0, 0.032, 1.24, 6, 'x');
  bed.setColor(0x7e5830);
  for (const sx of [-0.47, 0.47]) {
    bed.box('s', sx, 0.72, 0.02, 0.04, 0.24, 1.38, { bottom: true });
    bed.box('s', sx, 0.85, 0.02, 0.06, 0.045, 1.44, { bottom: true });
  }
  bed.box('s', 0, 0.72, -0.66, 0.98, 0.24, 0.04, { bottom: true });
  bed.box('s', 0, 0.72, 0.7, 0.98, 0.24, 0.04, { bottom: true });

  const handles = new MeshBuilder();
  handles.setColor(0x74512d);
  strut(handles, 's', [-0.44, 0.62, -0.66], [-0.42, 0.88, -1.04], 0.03, 0.024, 5);
  strut(handles, 's', [0.44, 0.62, -0.66], [0.42, 0.88, -1.04], 0.03, 0.024, 5);
  strut(handles, 's', [-0.44, 0.88, -1.04], [0.44, 0.88, -1.04], 0.026, 0.026, 5);
  strut(handles, 's', [-0.36, 0.54, 0.56], [-0.4, 0, 0.6], 0.032, 0.024, 5);
  strut(handles, 's', [0.36, 0.54, 0.56], [0.4, 0, 0.6], 0.032, 0.024, 5);

  const pileA = new MeshBuilder();
  const oranges = [0xf08c1e, 0xf2b424, 0xe8641e];
  for (let i = 0; i < 9; i++) {
    const fx = -0.26 + (i % 3) * 0.24;
    const fz = -0.44 + Math.floor(i / 3) * 0.22;
    fruit(pileA, 's', fx, 0.68 + (i === 4 ? 0.14 : (i % 2) * 0.05), fz, 0.11, 0.1, 0.11, oranges[i % oranges.length]);
  }

  const pileB = new MeshBuilder();
  fruit(pileB, 's', -0.18, 0.75, 0.26, 0.18, 0.15, 0.2, 0x3b7832);
  fruit(pileB, 's', 0.2, 0.74, 0.34, 0.16, 0.14, 0.17, 0x4b963a);
  fruit(pileB, 's', 0.02, 0.72, 0.06, 0.13, 0.11, 0.13, 0xd83c2c);
  fruit(pileB, 's', 0.28, 0.7, 0.1, 0.11, 0.1, 0.11, 0x8cc03a);

  const tray = new MeshBuilder();
  tray.setColor(0xa67e4c);
  tray.box('s', 0.62, 0.72, 0.05, 0.28, 0.04, 0.56, { bottom: true });
  tray.setColor(0x523a22);
  strut(tray, 's', [0.48, 0.56, -0.1], [0.7, 0.7, -0.1], 0.02, 0.02, 4);
  strut(tray, 's', [0.48, 0.56, 0.2], [0.7, 0.7, 0.2], 0.02, 0.02, 4);

  return [
    finishPart(wheelL),
    finishPart(wheelR),
    finishPart(bed),
    finishPart(handles),
    finishPart(pileA),
    finishPart(pileB),
    finishPart(tray),
  ];
}

/** Builds the 5 parts of a roadside neon sign on a steel A-frame stand. */
function buildNeon() {
  const base = new MeshBuilder();
  base.setColor(0x3a3e44);
  tiltedBox(base, 's', 0, 0.04, 0, 0.84, 0.06, 0.16);
  tiltedBox(base, 's', 0, 0.04, 0, 0.16, 0.06, 0.66);
  base.setColor(0x26282e);
  for (const [fx, fz] of [[-0.36, 0], [0.36, 0], [0, -0.28], [0, 0.28]]) {
    base.cylinder('s', fx, 0.03, fz, 0.055, 0.06, 6, 'y');
  }

  const frame = new MeshBuilder();
  frame.setColor(0x525860);
  strut(frame, 's', [-0.34, 0.06, 0], [-0.32, 1.38, 0], 0.03, 0.026, 6);
  strut(frame, 's', [0.34, 0.06, 0], [0.32, 1.38, 0], 0.03, 0.026, 6);
  strut(frame, 's', [-0.32, 0.62, 0], [0.32, 0.62, 0], 0.022, 0.022, 5);
  strut(frame, 's', [0, 0.08, -0.25], [0, 0.9, -0.05], 0.024, 0.02, 5);

  const housing = new MeshBuilder();
  housing.setColor(0x1f222a);
  housing.box('s', 0, 1.06, -0.02, 0.72, 0.78, 0.1, { bottom: true });
  housing.setColor(0x3a404c);
  housing.box('s', 0, 1.44, 0.04, 0.76, 0.05, 0.08, { bottom: true });
  housing.box('s', 0, 0.68, 0.04, 0.76, 0.05, 0.08, { bottom: true });
  housing.box('s', -0.35, 1.06, 0.04, 0.05, 0.76, 0.08, { bottom: true });
  housing.box('s', 0.35, 1.06, 0.04, 0.05, 0.76, 0.08, { bottom: true });

  const hood = new MeshBuilder();
  hood.setColor(0x4a505a);
  tiltedBox(hood, 's', 0, 1.5, 0.06, 0.84, 0.04, 0.24, 0.2);
  hood.setColor(0x2a2e36);
  hood.cylinder('s', -0.32, 1.48, -0.02, 0.045, 0.08, 6, 'y');
  hood.cylinder('s', 0.32, 1.48, -0.02, 0.045, 0.08, 6, 'y');

  const tubeSolid = new MeshBuilder();
  tubeSolid.setColor(0x20242c).box('s', 0, 1.06, 0.032, 0.62, 0.66, 0.015, { bottom: true });
  const tubeGlow = new MeshBuilder();
  tubeGlow.setColor(0xff428a);
  strut(tubeGlow, 'g', [-0.27, 0.78, 0.055], [0.27, 0.78, 0.055], 0.02, 0.02, 4);
  strut(tubeGlow, 'g', [-0.27, 1.34, 0.055], [0.27, 1.34, 0.055], 0.02, 0.02, 4);
  strut(tubeGlow, 'g', [-0.27, 0.78, 0.055], [-0.27, 1.34, 0.055], 0.02, 0.02, 4);
  strut(tubeGlow, 'g', [0.27, 0.78, 0.055], [0.27, 1.34, 0.055], 0.02, 0.02, 4);
  tubeGlow.setColor(0x46e0ff);
  strut(tubeGlow, 'g', [-0.18, 1.18, 0.06], [0.18, 1.18, 0.06], 0.022, 0.022, 4);
  strut(tubeGlow, 'g', [-0.16, 1.02, 0.06], [0.16, 1.02, 0.06], 0.022, 0.022, 4);
  strut(tubeGlow, 'g', [0, 1.24, 0.06], [0, 0.88, 0.06], 0.022, 0.022, 4);

  return [finishPart(base), finishPart(frame), finishPart(housing), finishPart(hood), finishPart(tubeSolid, tubeGlow)];
}

/** Builds one bulging gathered plastic trash bag with pinched neck and knotted ears. @param {number} cx @param {number} cz @param {number} r @param {number} h @param {number} col @param {number} seed */
function trashBag(cx, cz, r, h, col, seed) {
  const b = new MeshBuilder();
  const baseC = new THREE.Color(col);
  const sides = 8;
  const rings = 5;
  /** @type {[number, number, number][][]} */
  const rows = [];
  for (let ri = 0; ri <= rings; ri++) {
    const v = ri / rings;
    const prof = v < 0.72
      ? Math.sin((v / 0.72) * Math.PI * 0.82) * 0.92 + 0.22 * (1 - v)
      : v < 0.86
        ? 0.28 - (v - 0.72) * 0.6
        : 0.2 + (v - 0.86) * 1.45;
    const y = v * h;
    /** @type {[number, number, number][]} */
    const row = [];
    for (let si = 0; si < sides; si++) {
      const a = (si / sides) * Math.PI * 2;
      const pleat = 1 + 0.14 * Math.sin(a * 4 + seed + v * 5) + (v > 0.82 ? 0.25 * Math.cos(a * 2 + seed) : 0);
      row.push([cx + Math.cos(a) * r * prof * pleat, y, cz + Math.sin(a) * r * prof * pleat]);
    }
    rows.push(row);
  }
  for (let ri = 0; ri < rings; ri++) {
    const shade = 0.75 + 0.25 * (ri / rings);
    b.setColor(_tmpC.copy(baseC).multiplyScalar(shade));
    for (let si = 0; si < sides; si++) {
      const sj = (si + 1) % sides;
      b.quad('s', rows[ri][si], rows[ri][sj], rows[ri + 1][sj], rows[ri + 1][si]);
    }
  }
  b.setColor(baseC);
  const topY = h + 0.03;
  for (let si = 0; si < sides; si++) {
    const sj = (si + 1) % sides;
    b.tri('s', rows[rings][si], rows[rings][sj], [cx, topY, cz]);
  }
  return finishPart(b, null, 52);
}

/** Builds the 4 parts of a cluster of trash bags. */
function buildTrash() {
  return [
    trashBag(-0.22, -0.06, 0.26, 0.68, 0x22262e, 0.4),
    trashBag(0.24, 0.08, 0.24, 0.62, 0x2d62a4, 1.8),
    trashBag(-0.04, 0.22, 0.22, 0.56, 0xb8c0c4, 3.1),
    trashBag(0.14, -0.22, 0.21, 0.54, 0x282a30, 4.7),
  ];
}

/** Builds the 4 parts of a dented 200 L steel barrel with rolled chime rims and rolling hoops. */
function buildBarrel() {
  const r = 0.295;
  const h = 0.9;
  const sides = 10;
  const dentAt = (/** @type {number} */ a, /** @type {number} */ v) => {
    const da = Math.atan2(Math.sin(a - 0.5), Math.cos(a - 0.5));
    return -0.068 * Math.exp(-((da / 0.55) ** 2)) * Math.exp(-(((v - 0.54) / 0.22) ** 2));
  };

  const body = new MeshBuilder();
  const rings = 6;
  /** @type {[number, number, number][][]} */
  const rows = [];
  for (let ri = 0; ri <= rings; ri++) {
    const v = ri / rings;
    const y = v * h;
    /** @type {[number, number, number][]} */
    const row = [];
    for (let si = 0; si < sides; si++) {
      const a = (si / sides) * Math.PI * 2;
      const rad = r + dentAt(a, v);
      row.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
    }
    rows.push(row);
  }
  const colBlue = new THREE.Color(0x285f94);
  const colRust = new THREE.Color(0x7c4628);
  for (let ri = 0; ri < rings; ri++) {
    const v = (ri + 0.5) / rings;
    const rust = v < 0.2 ? 0.65 : v > 0.85 ? 0.35 : 0.1;
    for (let si = 0; si < sides; si++) {
      const sj = (si + 1) % sides;
      const a = ((si + 0.5) / sides) * Math.PI * 2;
      const d = dentAt(a, v) < -0.025 ? 0.68 : 1.0;
      body.setColor(_tmpC.copy(colBlue).lerp(colRust, rust).multiplyScalar(d));
      body.quad('s', rows[ri][si], rows[ri][sj], rows[ri + 1][sj], rows[ri + 1][si]);
    }
  }
  body.setColor(0x244e78);
  for (let si = 0; si < sides; si++) {
    const sj = (si + 1) % sides;
    body.tri('s', [0, h - 0.03, 0], rows[rings][sj], rows[rings][si]);
    body.tri('s', [0, 0.02, 0], rows[0][si], rows[0][sj]);
  }
  body.setColor(0x888c94);
  body.cylinder('s', 0.12, h - 0.01, 0.06, 0.032, 0.04, 6, 'y');
  body.cylinder('s', -0.14, h - 0.01, -0.04, 0.02, 0.035, 6, 'y');

  const hoop = (/** @type {number} */ y0, /** @type {number} */ hh, /** @type {number} */ bump, /** @type {number} */ col) => {
    const b = new MeshBuilder();
    const vMid = (y0 + hh * 0.5) / h;
    b.setColor(col);
    for (let si = 0; si < sides; si++) {
      const a0 = (si / sides) * Math.PI * 2;
      const a1 = ((si + 1) / sides) * Math.PI * 2;
      const r0 = r + bump + dentAt(a0, vMid) * 0.7;
      const r1 = r + bump + dentAt(a1, vMid) * 0.7;
      b.quad('s',
        [Math.cos(a0) * r0, y0, Math.sin(a0) * r0],
        [Math.cos(a1) * r1, y0, Math.sin(a1) * r1],
        [Math.cos(a1) * r1, y0 + hh, Math.sin(a1) * r1],
        [Math.cos(a0) * r0, y0 + hh, Math.sin(a0) * r0],
      );
      b.quad('s',
        [Math.cos(a0) * r0, y0 + hh, Math.sin(a0) * r0],
        [Math.cos(a1) * r1, y0 + hh, Math.sin(a1) * r1],
        [Math.cos(a1) * (r1 - bump), y0 + hh, Math.sin(a1) * (r1 - bump)],
        [Math.cos(a0) * (r0 - bump), y0 + hh, Math.sin(a0) * (r0 - bump)],
      );
    }
    return finishPart(b, null, 55);
  };

  const midHoops = new MeshBuilder();
  for (const yc of [0.3, 0.6]) {
    const vMid = yc / h;
    midHoops.setColor(0xc8d0d8);
    for (let si = 0; si < sides; si++) {
      const a0 = (si / sides) * Math.PI * 2;
      const a1 = ((si + 1) / sides) * Math.PI * 2;
      const r0 = r + 0.02 + dentAt(a0, vMid) * 0.85;
      const r1 = r + 0.02 + dentAt(a1, vMid) * 0.85;
      midHoops.quad('s',
        [Math.cos(a0) * r0, yc - 0.022, Math.sin(a0) * r0],
        [Math.cos(a1) * r1, yc - 0.022, Math.sin(a1) * r1],
        [Math.cos(a1) * r1, yc + 0.022, Math.sin(a1) * r1],
        [Math.cos(a0) * r0, yc + 0.022, Math.sin(a0) * r0],
      );
      midHoops.quad('s',
        [Math.cos(a0) * r0, yc + 0.022, Math.sin(a0) * r0],
        [Math.cos(a1) * r1, yc + 0.022, Math.sin(a1) * r1],
        [Math.cos(a1) * (r1 - 0.02), yc + 0.022, Math.sin(a1) * (r1 - 0.02)],
        [Math.cos(a0) * (r0 - 0.02), yc + 0.022, Math.sin(a0) * (r0 - 0.02)],
      );
      midHoops.quad('s',
        [Math.cos(a0) * (r0 - 0.02), yc - 0.022, Math.sin(a0) * (r0 - 0.02)],
        [Math.cos(a1) * (r1 - 0.02), yc - 0.022, Math.sin(a1) * (r1 - 0.02)],
        [Math.cos(a1) * r1, yc - 0.022, Math.sin(a1) * r1],
        [Math.cos(a0) * r0, yc - 0.022, Math.sin(a0) * r0],
      );
    }
  }

  return [
    finishPart(body, null, 48),
    hoop(h - 0.045, 0.055, 0.02, 0x9aa4ac),
    finishPart(midHoops, null, 55),
    hoop(0, 0.05, 0.022, 0x704228),
  ];
}

function buildFirecrackers() {
  /** @type {PartTemplate[]} */
  const parts = [];
  const colors = [0xd82218, 0xe83820, 0xb81a14, 0xf2c638, 0xc82018, 0xe2321e];
  for (let i = 0; i < 6; i++) {
    const b = new MeshBuilder();
    const ox = (i - 2.5) * 0.45;
    const oy = 1.6 + (i % 3) * 0.7;
    b.setColor(colors[i]);
    b.quad('s', [ox - 0.06, oy - 0.09, 0], [ox + 0.06, oy - 0.09, 0.02], [ox + 0.05, oy + 0.09, 0.01], [ox - 0.05, oy + 0.09, -0.01], [0, 0, 1, 1]);
    parts.push(finishPart(b));
  }
  return parts;
}

/** Builds one 10-sided scooter tire, rim and axle hub centered at `(0, y, z)`. @param {MeshBuilder} b @param {number} z @param {number} r @param {number} w */
function scooterWheel(b, z, r, w) {
  b.setColor(0x1f2228).cylinder('s', 0, r, z, r, w, 10, 'x', { caps: true });
  b.setColor(0xb6bec6).cylinder('s', 0, r, z, r * 0.58, w + 0.02, 10, 'x', { caps: true });
}

/** Builds the 7 parts of a Korean delivery scooter with a rear top box. */
function buildScooter() {
  const frontW = new MeshBuilder();
  scooterWheel(frontW, 0.62, 0.23, 0.11);
  frontW.setColor(0x4b525c);
  for (const sx of [-0.085, 0.085]) {
    bentTube(frontW, 's', [[sx, 0.23, 0.62], [sx, 0.62, 0.48]], 0.022, 10, { capStart: true, capEnd: true });
  }

  const rearW = new MeshBuilder();
  scooterWheel(rearW, -0.56, 0.23, 0.13);
  rearW.setColor(0x383e46);
  bentTube(rearW, 's', [[-0.095, 0.23, -0.56], [-0.095, 0.28, -0.26]], 0.024, 10, { capStart: true, capEnd: true });

  const body = new MeshBuilder();
  const bodyGlow = new MeshBuilder();
  body.setColor(0x262a32);
  chamferBox(body, 's', 0, 0.3, 0.02, 0.42, 0.09, 0.64, 0.05, { top: true, bottom: true });
  body.setColor(0xd83228);
  chamferBox(body, 's', 0, 0.58, 0.4, 0.44, 0.54, 0.22, 0.08, { top: true, bottom: true });
  chamferBox(body, 's', 0, 0.54, -0.34, 0.44, 0.36, 0.66, 0.08, { top: true, bottom: true });
  bodyGlow.setColor(0xfff0b8);
  bodyGlow.cylinder('g', 0, 0.89, 0.46, 0.095, 0.06, 10, 'z', { caps: true });
  bodyGlow.setColor(0xff2824);
  chamferBox(bodyGlow, 'g', 0, 0.6, -0.68, 0.2, 0.08, 0.04, 0.02, { top: true, bottom: true });

  const bar = new MeshBuilder();
  bar.setColor(0x2c323a);
  bentTube(bar, 's', [
    [-0.32, 0.94, 0.3],
    [0, 0.96, 0.38],
    [0.32, 0.94, 0.3],
  ], 0.022, 10, { capStart: true, capEnd: true });
  bar.setColor(0xd83228);
  chamferBox(bar, 's', 0, 0.91, 0.39, 0.28, 0.14, 0.16, 0.04, { top: true, bottom: true });
  bar.setColor(0x9ca6b0);
  for (const sx of [-1, 1]) {
    bar.cylinder('s', sx * 0.28, 1.15, 0.34, 0.056, 0.028, 10, 'z', { caps: true });
  }

  const seat = new MeshBuilder();
  seat.setColor(0x1f2226);
  chamferBox(seat, 's', 0, 0.76, -0.22, 0.34, 0.12, 0.62, 0.06, { top: true, bottom: true });

  const box = new MeshBuilder();
  box.setColor(0xf4f2ec);
  chamferBox(box, 's', 0, 0.98, -0.74, 0.52, 0.48, 0.46, 0.045, { top: true, bottom: true });
  box.setColor(0xe63628);
  chamferBox(box, 's', 0, 1.0, -0.74, 0.54, 0.1, 0.48, 0.03, { top: true, bottom: true });

  const pipe = new MeshBuilder();
  pipe.setColor(0x525860);
  bentTube(pipe, 's', [
    [0.14, 0.24, -0.05],
    [0.22, 0.32, -0.68],
  ], [0.028, 0.048], 10, { capStart: true, capEnd: true });

  return [
    finishPart(frontW, null, 45),
    finishPart(rearW, null, 45),
    finishPart(body, bodyGlow, 40),
    finishPart(bar, null, 45),
    finishPart(seat, null, 45),
    finishPart(box, null, 35),
    finishPart(pipe, null, 45),
  ];
}

/** Builds the 5 parts of a round Korean BBQ grill on a 16-sided steel drum with glowing embers. */
function buildGrill() {
  const r = 0.34;
  const h = 0.84;

  const drum = new MeshBuilder();
  drum.setColor(0x3a4048).cylinder('s', 0, h * 0.5, 0, r, h, 16, 'y', { caps: true });
  drum.setColor(0x626a74).cylinder('s', 0, 0.03, 0, r + 0.025, 0.06, 16, 'y', { caps: true });
  drum.setColor(0x525a64).cylinder('s', 0, 0.42, 0, r + 0.018, 0.04, 16, 'y', { caps: true });

  const rim = new MeshBuilder();
  rim.setColor(0x88929c).cylinder('s', 0, h + 0.015, 0, r + 0.03, 0.055, 16, 'y', { caps: true });

  const embers = new MeshBuilder();
  const embersGlow = new MeshBuilder();
  embers.setColor(0x2a2420).cylinder('s', 0, h + 0.052, 0, r - 0.04, 0.018, 16, 'y', { caps: true });
  embersGlow.setColor(0xff6a1a).cylinder('g', 0, h + 0.068, 0, r - 0.1, 0.024, 12, 'y', { caps: true });

  const grate = new MeshBuilder();
  grate.setColor(0xb8c0c8).cylinder('s', 0, h + 0.088, 0, r - 0.01, 0.014, 16, 'y', { caps: true });
  for (const off of [-0.14, 0, 0.14]) {
    const span = Math.sqrt(Math.max(0.02, (r - 0.03) ** 2 - off * off));
    bentTube(grate, 's', [[-span, h + 0.1, off], [span, h + 0.1, off]], 0.008, 10, { capStart: true, capEnd: true });
  }

  const handles = new MeshBuilder();
  handles.setColor(0x6e7680);
  for (const s of [-1, 1]) {
    bentTube(handles, 's', [
      [s * (r - 0.01), h - 0.1, -0.09],
      [s * (r + 0.08), h - 0.08, 0],
      [s * (r - 0.01), h - 0.1, 0.09],
    ], 0.016, 10, { capStart: true, capEnd: true });
  }

  return [
    finishPart(drum, null, 50),
    finishPart(rim, null, 50),
    finishPart(embers, embersGlow, 40),
    finishPart(grate, null, 45),
    finishPart(handles, null, 45),
  ];
}

/** Builds the 4 parts of a 16-sided Korean street LPG propane cylinder. */
function buildGastank() {
  const r = 0.2;

  const belly = new MeshBuilder();
  belly.setColor(0x6a7682);
  taperedPost(belly, 's', 0, 0.08, 0, 0.16, r * 0.72, r, 16, { capBottom: true, capTop: false });
  belly.cylinder('s', 0, 0.5, 0, r, 0.68, 16, 'y', { caps: false });
  taperedPost(belly, 's', 0, 0.84, 0, 0.99, r, r * 0.26, 16, { capBottom: false, capTop: true });
  belly.setColor(0xc8d2da).cylinder('s', 0, 0.62, 0, r + 0.006, 0.08, 16, 'y', { caps: true });

  const foot = new MeshBuilder();
  foot.setColor(0x404a54).cylinder('s', 0, 0.045, 0, r * 0.9, 0.09, 16, 'y', { caps: true });

  const collar = new MeshBuilder();
  collar.setColor(0x525e6a);
  const cPts = /** @type {[number, number, number][]} */ ([]);
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI * 1.65 + 0.35;
    cPts.push([Math.cos(a) * (r * 0.58), 1.12, Math.sin(a) * (r * 0.58)]);
  }
  bentTube(collar, 's', cPts, 0.02, 10, { capStart: true, capEnd: true });

  const valve = new MeshBuilder();
  valve.setColor(0xd2a438).cylinder('s', 0, 1.03, 0, 0.026, 0.1, 10, 'y', { caps: true });
  valve.setColor(0x2e363e).cylinder('s', 0, 1.09, 0, 0.06, 0.022, 10, 'y', { caps: true });

  return [
    finishPart(belly, null, 52),
    finishPart(foot, null, 45),
    finishPart(collar, null, 45),
    finishPart(valve, null, 45),
  ];
}

/** Builds a closed outward-wound surface of revolution around the Y axis.
 * @param {MeshBuilder} b @param {string} k @param {[number, number][]} prof
 * @param {number} sides @param {(seg: number, side: number) => number} colorAt
 * @param {number} [cx] @param {number} [cy] @param {number} [cz]
 */
function lathePart(b, k, prof, sides, colorAt, cx = 0, cy = 0, cz = 0) {
  for (let s = 0; s < prof.length - 1; s++) {
    const [r0, y0] = prof[s];
    const [r1, y1] = prof[s + 1];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      b.setColor(colorAt(s, i));
      if (r0 === 0 && r1 > 0) {
        b.tri(k, [cx, cy + y0, cz], [cx + c0 * r1, cy + y1, cz + s0 * r1], [cx + c1 * r1, cy + y1, cz + s1 * r1]);
      } else if (r1 === 0 && r0 > 0) {
        b.tri(k, [cx + c0 * r0, cy + y0, cz + s0 * r0], [cx, cy + y1, cz], [cx + c1 * r0, cy + y0, cz + s1 * r0]);
      } else if (r0 > 0 || r1 > 0) {
        b.quad(
          k,
          [cx + c0 * r0, cy + y0, cz + s0 * r0],
          [cx + c0 * r1, cy + y1, cz + s0 * r1],
          [cx + c1 * r1, cy + y1, cz + s1 * r1],
          [cx + c1 * r0, cy + y0, cz + s1 * r0],
        );
      }
    }
  }
}

/** Builds a closed 4-sided rectangular strip between two points.
 * @param {MeshBuilder} b @param {string} k @param {[number, number, number]} p0
 * @param {[number, number, number]} p1 @param {number} hw @param {number} ht
 */
function rectBar(b, k, p0, p1, hw, ht) {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz) || 1e-4;
  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, dir);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  b.pushMatrix(m);
  b.box(k, 0, 0, 0, hw * 2, len, ht * 2, { bottom: true, top: true });
  b.pop();
}

/** Builds the 4 parts of an open paper wagasa umbrella in a turned cedar stand. */
function buildUmbrella() {
  const stand = new MeshBuilder();
  lathePart(stand, 's', [
    [0, 0], [0.22, 0], [0.2, 0.055], [0.14, 0.08], [0.095, 0.14], [0.075, 0.2], [0, 0.2],
  ], 12, (seg) => (seg < 2 ? 0x2c2017 : 0x3b2a1e));

  const shaft = new MeshBuilder();
  lathePart(shaft, 's', [
    [0, 0.14], [0.022, 0.14], [0.018, 1.4], [0.036, 1.41], [0.034, 1.455], [0.018, 1.48], [0, 1.48],
  ], 10, (seg) => (seg >= 2 ? 0x221712 : 0xa6834c));

  const ribs = new MeshBuilder();
  lathePart(ribs, 's', [
    [0, 0.92], [0.044, 0.92], [0.044, 0.98], [0, 0.98],
  ], 10, () => 0x422d1e);
  ribs.setColor(0xb89658);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    rectBar(ribs, 's', [Math.cos(a) * 0.038, 0.95, Math.sin(a) * 0.038], [Math.cos(a) * 0.56, 1.11, Math.sin(a) * 0.56], 0.009, 0.006);
  }

  const canopy = new MeshBuilder();
  lathePart(canopy, 's', [
    [0, 1.402], [0.34, 1.272], [0.618, 1.064],
    [0.62, 1.084], [0.34, 1.292], [0, 1.422],
  ], 16, (seg, side) => {
    if (seg === 2) return 0x2a1b14;
    const base = side % 2 === 0 ? 0xc83224 : 0xf2e4c8;
    return seg < 2 ? new THREE.Color(base).multiplyScalar(0.84).getHex() : base;
  });

  return [
    finishPart(stand, null, 45),
    finishPart(shaft, null, 45),
    finishPart(ribs, null, 35),
    finishPart(canopy, null, 28),
  ];
}

/** Builds the 5 parts of a cedar tea-house bench draped with a crimson mosen runner. */
function buildBench() {
  const plankF = new MeshBuilder();
  plankF.setColor(0x6e4b2c);
  chamferBox(plankF, 's', 0, 0.425, 0.115, 1.74, 0.055, 0.21, 0.015, { top: true, bottom: true });

  const plankB = new MeshBuilder();
  plankB.setColor(0x624226);
  chamferBox(plankB, 's', 0, 0.425, -0.115, 1.74, 0.055, 0.21, 0.015, { top: true, bottom: true });

  const mosen = new MeshBuilder();
  mosen.setColor(0xb5241c);
  chamferBox(mosen, 's', 0, 0.456, 0, 1.32, 0.018, 0.455, 0.008, { top: true, bottom: true });
  for (const sz of [-1, 1]) {
    chamferBox(mosen, 's', 0, 0.39, sz * 0.232, 1.32, 0.14, 0.016, 0.006, { top: true, bottom: true });
  }

  const makeTrestle = (/** @type {number} */ x, /** @type {boolean} */ withStretcher) => {
    const b = new MeshBuilder();
    b.setColor(0x3a281a);
    chamferBox(b, 's', x, 0.37, 0, 0.08, 0.06, 0.4, 0.012, { top: true, bottom: true });
    rectBar(b, 's', [x - 0.02, 0.36, -0.14], [x - 0.05, 0.02, -0.19], 0.032, 0.032);
    rectBar(b, 's', [x - 0.02, 0.36, 0.14], [x - 0.05, 0.02, 0.19], 0.032, 0.032);
    chamferBox(b, 's', x - 0.04, 0.03, 0, 0.07, 0.06, 0.42, 0.01, { top: true, bottom: true });
    if (withStretcher) {
      chamferBox(b, 's', 0, 0.16, 0, 1.3, 0.05, 0.06, 0.01, { top: true, bottom: true });
    }
    return finishPart(b, null, 35);
  };

  return [
    finishPart(plankF, null, 35),
    finishPart(plankB, null, 35),
    finishPart(mosen, null, 35),
    makeTrestle(-0.66, false),
    makeTrestle(0.66, true),
  ];
}

/** Builds the 6 parts of a pyramid of wooden oke buckets. */
function buildBucket() {
  /** @type {PartTemplate[]} */
  const parts = [];
  const wood = 0xa87c4a;
  const woodIn = 0x70502e;
  const hoop = 0x3b2c20;
  /** @type {[number, number, number][]} */
  const spots = [
    [-0.25, 0, -0.02],
    [0.0, 0, 0.16],
    [0.25, 0, -0.02],
    [-0.13, 0.24, 0.04],
    [0.13, 0.24, 0.04],
    [0.0, 0.48, 0.04],
  ];
  for (const [bx, by, bz] of spots) {
    const b = new MeshBuilder();
    lathePart(b, 's', [
      [0, 0], [0.115, 0],
      [0.125, 0.06], [0.134, 0.06], [0.134, 0.088], [0.127, 0.088],
      [0.138, 0.19], [0.146, 0.19], [0.146, 0.22],
      [0.142, 0.242], [0.124, 0.242],
      [0.102, 0.04], [0, 0.04],
    ], 10, (seg) => {
      if (seg === 2 || seg === 3 || seg === 4 || seg === 6 || seg === 7) return hoop;
      return seg >= 9 ? woodIn : wood;
    }, bx, by, bz);
    parts.push(finishPart(b, null, 45));
  }
  return parts;
}

/** Builds the 4 parts of a standing wooden paper lantern on a foot. */
function buildLantern() {
  const base = new MeshBuilder();
  base.setColor(0x2e2118);
  chamferBox(base, 's', 0, 0.04, 0, 0.42, 0.08, 0.42, 0.025, { top: true, bottom: true });
  lathePart(base, 's', [
    [0, 0.08], [0.13, 0.08], [0.1, 0.14], [0.085, 0.2], [0, 0.2],
  ], 12, () => 0x3b2a1e);

  const frame = new MeshBuilder();
  frame.setColor(0x2c2017);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      rectBar(frame, 's', [sx * 0.145, 0.08, sz * 0.145], [sx * 0.13, 0.88, sz * 0.13], 0.016, 0.016);
    }
  }
  chamferBox(frame, 's', 0, 0.29, 0, 0.31, 0.045, 0.31, 0.012, { top: true, bottom: true });

  const drumSolid = new MeshBuilder();
  lathePart(drumSolid, 's', [
    [0, 0.32], [0.125, 0.32], [0.125, 0.355], [0, 0.355],
  ], 12, () => 0x1e1612);
  lathePart(drumSolid, 's', [
    [0, 0.79], [0.125, 0.79], [0.125, 0.825], [0, 0.825],
  ], 12, () => 0x1e1612);
  const drumGlow = new MeshBuilder();
  lathePart(drumGlow, 'g', [
    [0, 0.355], [0.118, 0.355], [0.128, 0.57], [0.118, 0.79], [0, 0.79],
  ], 12, () => 0xffcf8a);

  const cap = new MeshBuilder();
  cap.setColor(0x261b14);
  chamferBox(cap, 's', 0, 0.9, 0, 0.4, 0.08, 0.4, 0.03, { top: true, bottom: true });
  lathePart(cap, 's', [
    [0, 0.94], [0.075, 0.94], [0.06, 1.0], [0.035, 1.045], [0, 1.08],
  ], 10, (seg) => (seg >= 1 ? 0xc09242 : 0x261b14));

  return [
    finishPart(base, null, 40),
    finishPart(frame, null, 35),
    finishPart(drumSolid, drumGlow, 45),
    finishPart(cap, null, 40),
  ];
}

/** Builds the 3 parts of a 1 m Japanese flexible rubber pedestrian bollard with reflective rings. */
function buildBollard() {
  const base = new MeshBuilder();
  lathePart(base, 's', [
    [0, 0], [0.098, 0], [0.094, 0.032], [0.068, 0.048], [0.052, 0.08], [0, 0.08],
  ], 10, (seg) => (seg < 2 ? 0x22242a : 0x32363e));

  const lower = new MeshBuilder();
  lathePart(lower, 's', [
    [0, 0.07], [0.042, 0.07], [0.04, 0.41],
    [0.042, 0.415], [0.042, 0.515], [0.039, 0.52], [0.038, 0.58], [0, 0.58],
  ], 10, (seg) => (seg === 2 || seg === 3 ? 0xf2f4f0 : 0xdc581e));

  const upper = new MeshBuilder();
  lathePart(upper, 's', [
    [0, 0.58], [0.038, 0.58], [0.038, 0.68],
    [0.041, 0.685], [0.041, 0.8], [0.037, 0.805],
    [0.036, 0.96], [0.026, 0.992], [0, 1.0],
  ], 10, (seg) => (seg === 2 || seg === 3 ? 0xf2f4f0 : seg >= 6 ? 0xba4214 : 0xdc581e));

  return [
    finishPart(base, null, 40),
    finishPart(lower, null, 45),
    finishPart(upper, null, 45),
  ];
}

/** Builds the 5 parts of a street planter box with cedar-trimmed trough and three evergreen shrubs. */
function buildPlanter() {
  const trough = new MeshBuilder();
  trough.setColor(0x524c46);
  chamferBox(trough, 's', 0, 0.04, 0, 0.86, 0.08, 0.46, 0.014, { top: true, bottom: true });
  trough.setColor(0x8c7b68);
  chamferBox(trough, 's', 0, 0.22, 0, 0.92, 0.3, 0.52, 0.02, { top: true, bottom: true });
  trough.setColor(0x6c5e4e);
  for (const sx of [-0.465, 0.465]) {
    chamferBox(trough, 's', sx, 0.22, 0, 0.025, 0.26, 0.46, 0.006, { top: true, bottom: true });
  }

  const rim = new MeshBuilder();
  rim.setColor(0x765536);
  chamferBox(rim, 's', 0, 0.39, 0.25, 0.96, 0.055, 0.06, 0.012, { top: true, bottom: true });
  chamferBox(rim, 's', 0, 0.39, -0.25, 0.96, 0.055, 0.06, 0.012, { top: true, bottom: true });
  chamferBox(rim, 's', -0.45, 0.39, 0, 0.06, 0.055, 0.44, 0.012, { top: true, bottom: true });
  chamferBox(rim, 's', 0.45, 0.39, 0, 0.06, 0.055, 0.44, 0.012, { top: true, bottom: true });
  rim.setColor(0x3a2c20);
  chamferBox(rim, 's', 0, 0.365, 0, 0.84, 0.04, 0.44, 0.01, { top: true, bottom: true });

  const makeShrub = (/** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {number} */ c0, /** @type {number} */ c1, /** @type {number} */ bloom) => {
    const b = new MeshBuilder();
    fruit(b, 's', cx, 0.39 + ry * 0.68, cz, rx, ry, rx * 0.86, c0);
    fruit(b, 's', cx - rx * 0.42, 0.39 + ry * 0.52, cz + rx * 0.28, rx * 0.66, ry * 0.68, rx * 0.62, c1);
    fruit(b, 's', cx + rx * 0.38, 0.39 + ry * 0.56, cz - rx * 0.24, rx * 0.62, ry * 0.72, rx * 0.58, c1);
    fruit(b, 's', cx + rx * 0.14, 0.39 + ry * 1.15, cz + rx * 0.08, 0.045, 0.04, 0.045, bloom);
    return finishPart(b, null, 35);
  };

  return [
    finishPart(trough, null, 35),
    finishPart(rim, null, 35),
    makeShrub(-0.28, 0.02, 0.2, 0.16, 0x355c2e, 0x457438, 0xd85864),
    makeShrub(0.02, -0.02, 0.22, 0.19, 0x2d5028, 0x3e6a32, 0xf0e0d4),
    makeShrub(0.3, 0.02, 0.19, 0.15, 0x3c6632, 0x4d7e3e, 0xe06a78),
  ];
}

/** Builds the 4 parts of a wooden sidewalk A-frame shop sign (tate-kanban). */
function buildAboard() {
  const makeLeaf = (/** @type {number} */ side) => {
    const b = new MeshBuilder();
    const tilt = side * 0.21;
    const zMid = side * 0.135;
    b.pushMatrix(new THREE.Matrix4().makeTranslation(0, 0.52, zMid).multiply(new THREE.Matrix4().makeRotationX(tilt)));
    b.setColor(0x6e4b2b);
    chamferBox(b, 's', -0.28, 0, 0, 0.048, 1.04, 0.036, 0.008, { top: true, bottom: true });
    chamferBox(b, 's', 0.28, 0, 0, 0.048, 1.04, 0.036, 0.008, { top: true, bottom: true });
    chamferBox(b, 's', 0, 0.48, 0, 0.58, 0.052, 0.038, 0.008, { top: true, bottom: true });
    chamferBox(b, 's', 0, -0.34, 0, 0.58, 0.048, 0.036, 0.008, { top: true, bottom: true });
    b.setColor(0x1f252a);
    chamferBox(b, 's', 0, 0.08, 0, 0.52, 0.78, 0.02, 0.004, { top: true, bottom: true });
    const faceZ = side * 0.013;
    b.setColor(0xe8d4a2);
    b.box('s', 0, 0.34, faceZ, 0.4, 0.075, 0.006, { top: true, bottom: true });
    b.setColor(0xd85838);
    b.box('s', -0.04, 0.18, faceZ, 0.32, 0.04, 0.006, { top: true, bottom: true });
    b.setColor(0xeae6da);
    b.box('s', 0.02, 0.04, faceZ, 0.36, 0.032, 0.006, { top: true, bottom: true });
    b.box('s', -0.03, -0.09, faceZ, 0.3, 0.032, 0.006, { top: true, bottom: true });
    b.pop();
    return finishPart(b, null, 30);
  };

  const hinge = new MeshBuilder();
  hinge.setColor(0x52361e);
  chamferBox(hinge, 's', 0, 1.03, 0, 0.62, 0.042, 0.07, 0.01, { top: true, bottom: true });
  hinge.setColor(0xb89648);
  hinge.cylinder('s', -0.18, 1.02, 0, 0.016, 0.08, 6, 'x');
  hinge.cylinder('s', 0.18, 1.02, 0, 0.016, 0.08, 6, 'x');

  const stay = new MeshBuilder();
  stay.setColor(0x3a3e44);
  for (const sx of [-0.27, 0.27]) {
    rectBar(stay, 's', [sx, 0.34, -0.17], [sx, 0.34, 0.17], 0.018, 0.014);
  }

  return [
    makeLeaf(1),
    makeLeaf(-1),
    finishPart(hinge, null, 35),
    finishPart(stay, null, 35),
  ];
}

/** @type {Record<string, () => PartTemplate[]>} */
const BUILDERS = {
  stall: buildStall,
  tin: buildTin,
  crate: buildCrate,
  chair: buildChair,
  table: buildTable,
  laundry: buildLaundry,
  bamboo: buildBamboo,
  cart: buildCart,
  neon: buildNeon,
  trash: buildTrash,
  barrel: buildBarrel,
  firecrackers: buildFirecrackers,
  scooter: buildScooter,
  grill: buildGrill,
  gastank: buildGastank,
  umbrella: buildUmbrella,
  bench: buildBench,
  bucket: buildBucket,
  lantern: buildLantern,
  bollard: buildBollard,
  planter: buildPlanter,
  aboard: buildAboard,
};

/** Cached part templates by clutter kind. @type {Record<string, PartTemplate[]> | null} */
let _templates = null;

/** Returns the lazily built merged part templates for every clutter kind. */
export function clutterTemplates() {
  if (!_templates) {
    _templates = {};
    for (const [k, fn] of Object.entries(BUILDERS)) _templates[k] = fn();
  }
  return _templates;
}

/** Creates a dynamic merged mesh buffer for flying parts. @param {number} vertCap @param {THREE.Material} mat @param {string} name */
function makeDynamicMesh(vertCap, mat, name) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(vertCap * 3);
  const nrm = new Float32Array(vertCap * 3);
  const col = new Float32Array(vertCap * 3);
  const uv = new Float32Array(vertCap * 2);
  const fade = new Float32Array(vertCap);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aFade', new THREE.BufferAttribute(fade, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, geo, pos, nrm, col, uv, fade, cap: vertCap };
}

/**
 * Renders standing clutter into at most two draw calls per chunk (solid + glow) and active flying
 * debris parts into at most two dynamic draw calls with Bayer fade dithering.
 */
export class ClutterView {
  /** @param {THREE.Object3D} parent @param {import('./clutter.js').Clutter} [clutter] */
  constructor(parent, clutter) {
    this.group = new THREE.Group();
    this.group.name = 'clutter';
    parent.add(this.group);
    this.templates = clutterTemplates();

    this.solidMat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
    this.glowMat = psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide });
    this.partSolidMat = addFadeDither(psxLambert({ vertexColors: true, local: true, side: THREE.DoubleSide }));
    this.partGlowMat = addFadeDither(psxBasic({ vertexColors: true, lit: true, side: THREE.DoubleSide }));

    let maxSolid = 64;
    let maxGlow = 16;
    for (const list of Object.values(this.templates)) {
      for (const p of list) {
        if (p.solid.count > maxSolid) maxSolid = p.solid.count;
        if (p.glow && p.glow.count > maxGlow) maxGlow = p.glow.count;
      }
    }
    this.partsSolid = makeDynamicMesh(CLUTTER_RULES.maxParts * maxSolid, this.partSolidMat, 'clutter-parts');
    this.partsGlow = makeDynamicMesh(CLUTTER_RULES.maxParts * maxGlow, this.partGlowMat, 'clutter-parts-glow');
    this.group.add(this.partsSolid.mesh, this.partsGlow.mesh);

    /** @type {Map<string, { solid: THREE.Mesh | null, glow: THREE.Mesh | null, spans: Map<number, { sOff: number, sCount: number, gOff: number, gCount: number, hidden: boolean }>, builtItems: number, hiddenCount: number }>} */
    this.chunkMeshes = new Map();
    /** @type {Set<string>} */
    this._rebuildQueue = new Set();
    if (clutter) this._syncChunks(clutter, true);
  }

  /**
   * Collapses one broken item's triangles to zero area inside its existing chunk buffers.
   * @param {{ solid: THREE.Mesh | null, glow: THREE.Mesh | null, spans: Map<number, { sOff: number, sCount: number, gOff: number, gCount: number, hidden: boolean }>, builtItems: number, hiddenCount: number }} entry
   * @param {{ sOff: number, sCount: number, gOff: number, gCount: number, hidden: boolean }} span
   * @param {import('./clutter.js').ClutterItem} item
   */
  _hideSpan(entry, span, item) {
    if (span.hidden) return;
    span.hidden = true;
    entry.hiddenCount++;
    const collapse = (/** @type {THREE.Mesh | null} */ mesh, /** @type {number} */ off, /** @type {number} */ count) => {
      if (!mesh || !count) return;
      const attr = /** @type {THREE.BufferAttribute} */ (mesh.geometry.getAttribute('position'));
      const arr = /** @type {Float32Array} */ (attr.array);
      const start = off * 3;
      const end = (off + count) * 3;
      for (let i = start; i < end; i += 3) {
        arr[i] = item.x;
        arr[i + 1] = item.y;
        arr[i + 2] = item.z;
      }
      attr.addUpdateRange(start, count * 3);
      attr.needsUpdate = true;
    };
    collapse(entry.solid, span.sOff, span.sCount);
    collapse(entry.glow, span.gOff, span.gCount);
  }

  /** @param {string} key @param {import('./clutter.js').ClutterItem[]} items */
  _rebuildChunk(key, items) {
    const old = this.chunkMeshes.get(key);
    if (old) {
      if (old.solid) {
        this.group.remove(old.solid);
        old.solid.geometry.dispose();
      }
      if (old.glow) {
        this.group.remove(old.glow);
        old.glow.geometry.dispose();
      }
    }
    let sCount = 0;
    let gCount = 0;
    for (const it of items) {
      if (it.broken || it.kind === 'firecrackers') continue;
      const list = this.templates[it.kind];
      if (!list) continue;
      for (const p of list) {
        sCount += p.solid.count;
        if (p.glow) gCount += p.glow.count;
      }
    }
    if (!sCount && !gCount) {
      this.chunkMeshes.delete(key);
      return;
    }

    const sPos = new Float32Array(sCount * 3);
    const sNrm = new Float32Array(sCount * 3);
    const sCol = new Float32Array(sCount * 3);
    const sUv = new Float32Array(sCount * 2);
    const sBake = new Float32Array(sCount * 3).fill(0.06);
    const gPos = gCount ? new Float32Array(gCount * 3) : null;
    const gNrm = gCount ? new Float32Array(gCount * 3) : null;
    const gCol = gCount ? new Float32Array(gCount * 3) : null;
    const gUv = gCount ? new Float32Array(gCount * 2) : null;

    let so = 0;
    let go = 0;
    const copyLayer = (
      /** @type {PartLayer} */ layer,
      /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ cz,
      /** @type {number} */ cosY, /** @type {number} */ sinY,
      /** @type {number} */ tx, /** @type {number} */ ty, /** @type {number} */ tz,
      /** @type {Float32Array} */ dstPos, /** @type {Float32Array} */ dstNrm,
      /** @type {Float32Array} */ dstCol, /** @type {Float32Array} */ dstUv,
      /** @type {number} */ off,
    ) => {
      for (let i = 0; i < layer.count; i++) {
        const i3 = i * 3;
        const i2 = i * 2;
        const o3 = (off + i) * 3;
        const o2 = (off + i) * 2;
        const lx = layer.pos[i3] + cx;
        const ly = layer.pos[i3 + 1] + cy;
        const lz = layer.pos[i3 + 2] + cz;
        dstPos[o3] = tx + lx * cosY + lz * sinY;
        dstPos[o3 + 1] = ty + ly;
        dstPos[o3 + 2] = tz - lx * sinY + lz * cosY;
        const nx = layer.nrm[i3];
        const nz = layer.nrm[i3 + 2];
        dstNrm[o3] = nx * cosY + nz * sinY;
        dstNrm[o3 + 1] = layer.nrm[i3 + 1];
        dstNrm[o3 + 2] = -nx * sinY + nz * cosY;
        dstCol[o3] = layer.col[i3];
        dstCol[o3 + 1] = layer.col[i3 + 1];
        dstCol[o3 + 2] = layer.col[i3 + 2];
        dstUv[o2] = layer.uv[i2];
        dstUv[o2 + 1] = layer.uv[i2 + 1];
      }
      return off + layer.count;
    };

    /** @type {Map<number, { sOff: number, sCount: number, gOff: number, gCount: number, hidden: boolean }>} */
    const spans = new Map();
    let builtItems = 0;
    for (const it of items) {
      if (it.broken || it.kind === 'firecrackers') continue;
      const list = this.templates[it.kind];
      if (!list) continue;
      const cosY = Math.cos(it.yaw);
      const sinY = Math.sin(it.yaw);
      const sStart = so;
      const gStart = go;
      for (const p of list) {
        if (p.solid.count) {
          so = copyLayer(p.solid, p.cx, p.cy, p.cz, cosY, sinY, it.x, it.y, it.z, sPos, sNrm, sCol, sUv, so);
        }
        if (p.glow && p.glow.count && gPos && gNrm && gCol && gUv) {
          go = copyLayer(p.glow, p.cx, p.cy, p.cz, cosY, sinY, it.x, it.y, it.z, gPos, gNrm, gCol, gUv, go);
        }
      }
      spans.set(it.id, { sOff: sStart, sCount: so - sStart, gOff: gStart, gCount: go - gStart, hidden: false });
      builtItems++;
    }

    /** @type {THREE.Mesh | null} */
    let solid = null;
    if (sCount) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(sNrm, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(sUv, 2));
      geo.setAttribute('bake', new THREE.BufferAttribute(sBake, 3));
      geo.computeBoundingSphere();
      solid = new THREE.Mesh(geo, this.solidMat);
      solid.name = `clutter-${key}`;
      solid.castShadow = true;
      solid.receiveShadow = true;
      this.group.add(solid);
    }

    /** @type {THREE.Mesh | null} */
    let glow = null;
    if (gCount && gPos && gNrm && gCol && gUv) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(gNrm, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(gUv, 2));
      geo.computeBoundingSphere();
      glow = new THREE.Mesh(geo, this.glowMat);
      glow.name = `clutter-glow-${key}`;
      this.group.add(glow);
    }

    this.chunkMeshes.set(key, { solid, glow, spans, builtItems, hiddenCount: 0 });
  }

  /**
   * Hides broken items in place inside their chunk buffers and queues rebuilds when items respawn
   * or over half of a chunk is gone. Builds at most one queued chunk per call unless `buildAll`.
   * @param {import('./clutter.js').Clutter} clutter @param {boolean} buildAll
   */
  _syncChunks(clutter, buildAll) {
    if (clutter.dirtyChunks.size) {
      for (const key of clutter.dirtyChunks) {
        const items = clutter.chunks.get(key);
        if (!items) continue;
        const entry = this.chunkMeshes.get(key);
        if (!entry) {
          this._rebuildQueue.add(key);
          continue;
        }
        for (const it of items) {
          if (it.kind === 'firecrackers') continue;
          const span = entry.spans.get(it.id);
          if (it.broken) {
            if (span && !span.hidden) this._hideSpan(entry, span, it);
          } else if (!span || span.hidden) {
            this._rebuildQueue.add(key);
          }
        }
        if (entry.hiddenCount > entry.builtItems * 0.5) this._rebuildQueue.add(key);
      }
      clutter.dirtyChunks.clear();
    }
    if (this._rebuildQueue.size) {
      for (const key of this._rebuildQueue) {
        this._rebuildQueue.delete(key);
        const items = clutter.chunks.get(key);
        if (items) this._rebuildChunk(key, items);
        if (!buildAll) break;
      }
    }
  }

  /**
   * Hides broken standing items in place, rebuilds at most one queued chunk, and writes all active flying parts.
   * @param {import('./clutter.js').Clutter} clutter @param {boolean} [all] builds every chunk that waits at once: for a start, where nobody sees a long frame
   */
  update(clutter, all = false) {
    this._syncChunks(clutter, all);

    let sOff = 0;
    let gOff = 0;
    const write = (
      /** @type {ReturnType<typeof makeDynamicMesh>} */ dst,
      /** @type {PartLayer} */ layer,
      /** @type {number} */ off,
      /** @type {import('./clutter.js').ClutterPart} */ it,
    ) => {
      if (off + layer.count > dst.cap) return off;
      _q.set(it.qx, it.qy, it.qz, it.qw);
      for (let i = 0; i < layer.count; i++) {
        const i3 = i * 3;
        const i2 = i * 2;
        const o3 = (off + i) * 3;
        const o2 = (off + i) * 2;
        _v.set(layer.pos[i3], layer.pos[i3 + 1], layer.pos[i3 + 2]).applyQuaternion(_q);
        dst.pos[o3] = it.x + _v.x;
        dst.pos[o3 + 1] = it.y + _v.y;
        dst.pos[o3 + 2] = it.z + _v.z;
        _n.set(layer.nrm[i3], layer.nrm[i3 + 1], layer.nrm[i3 + 2]).applyQuaternion(_q);
        dst.nrm[o3] = _n.x;
        dst.nrm[o3 + 1] = _n.y;
        dst.nrm[o3 + 2] = _n.z;
        dst.col[o3] = layer.col[i3];
        dst.col[o3 + 1] = layer.col[i3 + 1];
        dst.col[o3 + 2] = layer.col[i3 + 2];
        dst.uv[o2] = layer.uv[i2];
        dst.uv[o2 + 1] = layer.uv[i2 + 1];
        dst.fade[off + i] = it.fade;
      }
      return off + layer.count;
    };

    for (const it of clutter.parts) {
      const list = this.templates[it.kind];
      if (!list) continue;
      const tpl = list[it.partIdx % list.length];
      if (tpl.solid.count) sOff = write(this.partsSolid, tpl.solid, sOff, it);
      if (tpl.glow && tpl.glow.count) gOff = write(this.partsGlow, tpl.glow, gOff, it);
    }

    for (const [dst, count] of /** @type {const} */ ([[this.partsSolid, sOff], [this.partsGlow, gOff]])) {
      dst.mesh.visible = count > 0;
      dst.geo.setDrawRange(0, count);
      if (count > 0) {
        dst.geo.attributes.position.needsUpdate = true;
        dst.geo.attributes.normal.needsUpdate = true;
        dst.geo.attributes.color.needsUpdate = true;
        dst.geo.attributes.uv.needsUpdate = true;
        dst.geo.attributes.aFade.needsUpdate = true;
      }
    }
  }

  /** Removes meshes from the scene and disposes all owned geometries and materials. */
  dispose() {
    this.group.parent?.remove(this.group);
    for (const pair of this.chunkMeshes.values()) {
      pair.solid?.geometry.dispose();
      pair.glow?.geometry.dispose();
    }
    this.chunkMeshes.clear();
    this._rebuildQueue.clear();
    this.partsSolid.geo.dispose();
    this.partsGlow.geo.dispose();
    this.solidMat.dispose();
    this.glowMat.dispose();
    this.partSolidMat.dispose();
    this.partGlowMat.dispose();
  }
}
