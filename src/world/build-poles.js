/**
 * Meshes for the utility poles (`poles.js`): tapered concrete poles with a crossarm, insulators, a
 * telephone bracket and on some a transformer drum, baked and merged in 700 m chunks culled with the
 * ground; and every wire as a sagging line of one pixel, in the same chunks.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert, psxLine } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { POLE, SAG, WIRES } from './poles.js';
import { bentTube, chamferBox, taperedPost } from './fittings.js';

const CHUNK = 700;
/** Straight pieces per wire per span. */
const PIECES = 6;
const CONCRETE = 0x8c8a84;
const STEEL = 0x767c84;
const BAND_Y = 0xe2b620;
const BAND_K = 0x202226;
const PORCELAIN = 0xd6dad8;
const DRUM = 0x5c6460;
const CABLE = 0x2f3338;
const POLE_R0 = 0.19;
const POLE_R1 = 0.11;

/**
 * @param {import('./poles.js').PoleLine} line
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildPoles(line, grid) {
  const group = new THREE.Group();
  group.name = 'poles';
  /** @type {{ mesh: THREE.Object3D, x: number, z: number }[]} */
  const chunks = [];
  group.userData.chunks = chunks;
  const { poles, spans } = line;
  if (!poles.length) return group;
  const key = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
  /** @type {Map<string, { b: MeshBuilder, wires: number[], x: number, z: number, n: number }>} */
  const cells = new Map();
  const cellAt = (x, z) => {
    const k = key(x, z);
    let e = cells.get(k);
    if (!e) cells.set(k, (e = { b: new MeshBuilder(), wires: [], x: 0, z: 0, n: 0 }));
    return e;
  };
  const deg = new Uint8Array(poles.length);
  for (const [i, j] of spans) {
    deg[i]++;
    deg[j]++;
  }
  const rAt = (y) => Math.min(0.22, POLE_R0 + ((POLE_R1 - POLE_R0) * y) / POLE.h);
  poles.forEach((pole, idx) => {
    const e = cellAt(pole.x, pole.z);
    e.x += pole.x;
    e.z += pole.z;
    e.n++;
    const b = e.b;
    b.push(pole.x, pole.y, pole.z, pole.yaw);
    const foot = (pole.foot ?? pole.y) - pole.y;
    const bands = /** @type {const} */ ([
      [foot, 0.4, CONCRETE, false],
      [0.4, 0.8, BAND_Y, false],
      [0.8, 1.2, BAND_K, false],
      [1.2, 1.6, BAND_Y, false],
      [1.6, POLE.h, CONCRETE, true],
    ]);
    for (const [y0, y1, col, capTop] of bands) {
      b.setColor(col);
      taperedPost(b, 'pole', 0, y0, 0, y1, rAt(y0), rAt(y1), 8, { capTop });
    }
    b.setColor(STEEL);
    for (let k = 0; k < 7; k++) {
      const sy = 2.0 + k * 1.2;
      const side = k & 1 ? -1 : 1;
      const r0 = rAt(sy) - 0.01;
      bentTube(b, 'pole', [[side * r0, sy, 0], [side * (r0 + 0.115), sy, 0]], 0.015, 3, { capEnd: true });
    }
    chamferBox(b, 'pole', 0, POLE.arm, 0, 1.92, 0.11, 0.11, 0.025, { top: true, bottom: true });
    for (const s of [-1, 1]) {
      bentTube(b, 'pole', [[0, POLE.arm - 0.56, 0], [s * 0.62, POLE.arm - 0.05, 0]], 0.019, 3);
    }
    b.setColor(PORCELAIN);
    for (const [wx, wy] of WIRES.slice(0, 3)) {
      for (let k = 0; k < 3; k++) {
        taperedPost(b, 'pole', wx, wy - 0.19 + k * 0.055, 0, wy - 0.125 + k * 0.055, 0.072, 0, 6);
      }
    }
    b.setColor(STEEL);
    b.box('pole', 0.14, POLE.phone, 0, 0.32, 0.075, 0.075, { bottom: true });
    if (deg[idx] === 1) {
      b.setColor(CABLE);
      bentTube(b, 'pole', [[0.28, POLE.phone - 0.28, -0.18], [0.28, POLE.phone - 0.28, 0.18]], 0.12, 6, { capStart: true, capEnd: true });
      bentTube(b, 'pole', [[0.28, POLE.phone - 0.28, 0.15], [0.28, POLE.phone - 0.28, 0.2]], 0.16, 6, { capEnd: true });
    }
    if (pole.transformer) {
      const tx = -0.42;
      const ty = POLE.arm - 1.6;
      b.setColor(STEEL);
      bentTube(b, 'pole', [[0, ty + 0.15, 0], [tx + 0.2, ty + 0.15, 0]], 0.032, 3);
      b.setColor(DRUM);
      taperedPost(b, 'pole', tx, ty - 0.4, 0, ty + 0.36, 0.25, 0.26, 8, { capBottom: true, capTop: true });
      b.setColor(STEEL);
      taperedPost(b, 'pole', tx, ty + 0.35, 0, ty + 0.46, 0.29, 0.24, 6, { capTop: true });
      b.setColor(DRUM);
      for (const a of [Math.PI * 0.65, Math.PI, Math.PI * 1.35]) {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        b.push(tx + ca * 0.26, ty - 0.02, sa * 0.26, -a);
        b.box('pole', 0, 0, 0, 0.08, 0.56, 0.025, { top: true, bottom: true });
        b.pop();
      }
      b.setColor(PORCELAIN);
      for (const bx of [-0.1, 0.1]) {
        taperedPost(b, 'pole', tx + bx, ty + 0.45, 0, ty + 0.6, 0.036, 0, 4);
      }
    }
    if (pole.lamp) {
      const { arm, dir, hy } = pole.lamp;
      const lh = hy - pole.y;
      const hx = dir * arm;
      b.setColor(STEEL);
      b.box('pole', dir * (arm / 2), lh + 0.05, 0, arm, 0.06, 0.06);
      b.box('pole', hx, lh + 0.035, 0, 0.45, 0.07, 0.16, { bottom: false });
      b.setColor(0xffffff);
      b.quad('lens', [hx - 0.21, lh - 0.002, -0.07], [hx + 0.21, lh - 0.002, -0.07], [hx + 0.21, lh - 0.002, 0.07], [hx - 0.21, lh - 0.002, 0.07]);
    }
    b.setColor(0xffffff);
    b.pop();
  });
  const local = (pole, wx, wy) => {
    const c = Math.cos(pole.yaw);
    const s = Math.sin(pole.yaw);
    return [pole.x + c * wx, pole.y + wy, pole.z - s * wx];
  };
  for (const [i, j] of spans) {
    const a = poles[i];
    const b = poles[j];
    const e = cellAt((a.x + b.x) / 2, (a.z + b.z) / 2);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (const [wx, wy] of WIRES) {
      const p0 = local(a, wx, wy);
      const p1 = local(b, wx, wy);
      for (let k = 0; k < PIECES; k++) {
        for (const t of [k / PIECES, (k + 1) / PIECES]) {
          const sag = 4 * SAG * len * t * (1 - t);
          e.wires.push(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - sag, p0[2] + (p1[2] - p0[2]) * t);
        }
      }
    }
  }
  const mat = psxLambert({ color: 0xffffff, vertexColors: true, baked: true, skin: 'stone' });
  const lensMat = psxBasic({ color: 0xd9ecff, lit: true });
  // A shade lighter than the night sky, as wires look lit by the street below; black ones vanish.
  const wireMat = psxLine({ color: 0x4a4f5a });
  for (const e of cells.values()) {
    const x = e.n ? e.x / e.n : 0;
    const z = e.n ? e.z / e.n : 0;
    if (!e.b.isEmpty()) {
      const geo = e.b.geometry(['pole', 'lens']);
      const mesh = new THREE.Mesh(bakeGeometry(geo.geometry, grid, { wrap: 0.6 }), geo.keys.map((k) => (k === 'lens' ? lensMat : mat)));
      mesh.name = 'pole-chunk';
      group.add(mesh);
      chunks.push({ mesh, x, z });
    }
    if (e.wires.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(e.wires, 3));
      const wires = new THREE.LineSegments(geo, wireMat);
      wires.name = 'wire-chunk';
      group.add(wires);
      const w = e.wires;
      chunks.push({ mesh: wires, x: e.n ? x : w[0], z: e.n ? z : w[2] });
    }
  }
  return group;
}
