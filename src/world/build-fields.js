/**
 * Meshes for the fields (`fields.js`): the plots and dikes draped on the terrain, merged per
 * 300 m square, and the rice, the tea rows and the wind fans instanced per 100 m square.
 */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { MeshBuilder } from '../render/builder.js';
import { DIKE, TEA } from './fields.js';

const WATER = [0x3a5560, 0x7fa64a, 0xc9a748].map((h) => new THREE.Color(h));
/** Pieces a side a cell is draped in, and meters over the ground: fewer or lower, and the terrain's facets come through. */
const DRAPE = 4;
const OVER = 0.15;
const DIKE_COLOR = new THREE.Color(0x6b5f42);
const RICE = [0x7fa64a, 0x7fa64a, 0xc9a748].map((h) => new THREE.Color(h));
/** Rice is drawn to 120 m; the chunk test is against its center, so half a diagonal more. */
const RICE_FAR = 190;
const CHUNK = 100;
const PLOT_CHUNK = 300;

/** @param {number[]} v triangle corners, three numbers each */
function solid(v) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Two crossed blades 0.5 m high. */
function blades() {
  return solid([-0.3, 0, 0, 0.3, 0, 0, 0, 0.5, 0, 0, 0, -0.3, 0, 0, 0.3, 0, 0.5, 0]);
}

/** A rounded row 1 m long along Z: five sides, the one on the ground left out, the top ones lighter. */
function hedge() {
  const ring = [[-0.8, 0], [-0.65, 0.55], [0, 0.9], [0.65, 0.55], [0.8, 0]];
  const low = new THREE.Color(0x2f5a2c);
  const high = new THREE.Color(0x5b8a3c);
  const v = [];
  const c = [];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[i + 1];
    v.push(ax, ay, -0.5, ax, ay, 0.5, bx, by, 0.5, ax, ay, -0.5, bx, by, 0.5, bx, by, -0.5);
    const col = i === 1 || i === 2 ? high : low;
    for (let k = 0; k < 6; k++) c.push(col.r, col.g, col.b);
  }
  const geo = solid(v);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return geo;
}

function fan() {
  const b = new MeshBuilder();
  b.setColor(0x8a8e94).box('t', 0, TEA.mast / 2, 0, 0.18, TEA.mast, 0.18);
  b.setColor(0xd8d8d0).box('t', 0, TEA.mast, 0.2, 1.5, 0.14, 0.04).box('t', 0, TEA.mast, 0.2, 0.14, 1.5, 0.04);
  return b.geometry().geometry;
}

/** @template {{ x: number, z: number }} T @param {T[]} items @param {number} size */
function squares(items, size) {
  /** @type {Map<string, T[]>} */
  const out = new Map();
  for (const it of items) {
    const key = `${Math.floor(it.x / size)},${Math.floor(it.z / size)}`;
    const list = out.get(key);
    if (list) list.push(it);
    else out.set(key, [it]);
  }
  return [...out.values()];
}

/**
 * @param {ReturnType<typeof import('./fields.js').placeFields>} fields
 * @param {import('./ground.js').Ground} ground
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildFields(fields, ground, grid) {
  const group = new THREE.Group();
  group.name = 'fields';
  /** @type {{ mesh: THREE.InstancedMesh, x: number, z: number, far?: number }[]} */
  const chunks = [];
  const flat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });

  for (const list of squares(fields.cells, PLOT_CHUNK)) {
    /** @type {number[]} */
    const v = [];
    /** @type {number[]} */
    const c = [];
    for (const cell of list) {
      const cos = Math.cos(cell.yaw);
      const sin = Math.sin(cell.yaw);
      /** A point of the cell's frame, `up` meters over the terrain. */
      const at = (/** @type {number} */ u, /** @type {number} */ w, /** @type {number} */ up) => {
        const x = cell.x + u * cos + w * sin;
        const z = cell.z - u * sin + w * cos;
        return [x, ground.hf.at(x, z) + up, z];
      };
      const quad = (/** @type {number[][]} */ [a, b, d, e], /** @type {THREE.Color} */ col) => {
        v.push(...a, ...b, ...d, ...a, ...d, ...e);
        for (let k = 0; k < 6; k++) c.push(col.r, col.g, col.b);
      };
      const hw = cell.w / 2;
      const hd = cell.d / 2;
      const su = cell.w / DRAPE;
      const sw = cell.d / DRAPE;
      for (let i = 0; i < DRAPE; i++) {
        for (let j = 0; j < DRAPE; j++) {
          const u0 = -hw + i * su;
          const w0 = -hd + j * sw;
          quad([at(u0, w0, OVER), at(u0, w0 + sw, OVER), at(u0 + su, w0 + sw, OVER), at(u0 + su, w0, OVER)], WATER[cell.state]);
        }
      }
      for (const [bit, u0, w0, u1, w1, ou, ow] of [[1, -hw, -hd, -hw, hd, -1, 0], [2, hw, -hd, hw, hd, 1, 0], [4, -hw, -hd, hw, -hd, 0, -1], [8, -hw, hd, hw, hd, 0, 1]]) {
        if (!(cell.edges & bit)) continue;
        const du = ou * DIKE.w;
        const dw = ow * DIKE.w;
        quad([at(u0, w0, DIKE.h), at(u1, w1, DIKE.h), at(u1 + du, w1 + dw, DIKE.h), at(u0 + du, w0 + dw, DIKE.h)], DIKE_COLOR);
        quad([at(u0, w0, 0), at(u1, w1, 0), at(u1, w1, DIKE.h), at(u0, w0, DIKE.h)], DIKE_COLOR);
        quad([at(u0 + du, w0 + dw, 0), at(u1 + du, w1 + dw, 0), at(u1 + du, w1 + dw, DIKE.h), at(u0 + du, w0 + dw, DIKE.h)], DIKE_COLOR);
      }
    }
    const geo = solid(v);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.computeBoundingSphere();
    bakeGeometry(geo, grid);
    const mesh = new THREE.Mesh(geo, flat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  /**
   * @param {{ x: number, y: number, z: number, yaw: number, pitch?: number, len?: number, state?: number }[]} items
   * @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {number} [far]
   */
  const instance = (items, geo, mat, far) => {
    for (const list of squares(items, CHUNK)) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => {
        q.setFromEuler(e.set(p.pitch || 0, p.yaw, 0));
        mesh.setMatrixAt(i, m.compose(pos.set(p.x, p.y, p.z), q, scl.set(1, 1, p.len || 1)));
        if (p.state) mesh.setColorAt(i, RICE[p.state]);
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
      chunks.push({ mesh, x: (Math.floor(list[0].x / CHUNK) + 0.5) * CHUNK, z: (Math.floor(list[0].z / CHUNK) + 0.5) * CHUNK, far });
    }
  };
  const both = psxLambert({ side: THREE.DoubleSide });
  const tinted = psxLambert({ vertexColors: true, side: THREE.DoubleSide });
  instance(fields.rice, blades(), both, RICE_FAR);
  instance(fields.tea, hedge(), tinted);
  instance(fields.fans, fan(), tinted);
  return { group, chunks };
}
