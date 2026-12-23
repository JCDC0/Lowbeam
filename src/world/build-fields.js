/**
 * Meshes for the fields (`fields.js`): the plots, dikes and canals draped on the terrain, merged per
 * 300 m square; the tea rows, wind fans, greenhouses, racks, scarecrows and sheds instanced per square; and the
 * plants of a 100 m square, which are made the first time the square is near: most never are.
 */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { MeshBuilder } from '../render/builder.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { makeRng } from '../core/rng.js';
import { DIKE, HOUSE, STATE, TEA } from './fields.js';

/** The ground of a plot by its state (`STATE`). */
const PLOT = [0x2c4148, 0x7fa64a, 0xc9a748, 0x8d7850, 0x4d3d2a, 0x55442e, 0x5a4730].map((h) => new THREE.Color(h));
const CANAL_COLOR = new THREE.Color(0x35494c);
const CONCRETE = new THREE.Color(0x8b8b84);
/** Pieces a side a cell is draped in, and meters over the ground: fewer or lower, and the terrain's facets come through. */
const DRAPE = 4;
const OVER = 0.15;
const DIKE_COLOR = new THREE.Color(0x6b5f42);
/** The plants by state: their shape, color, meters between rows and along one. @type {Record<number, { shape: 'rice' | 'stubble' | 'cabbage' | 'leek', color: number, row: number, every: number }>} */
const PLANTS = {
  [STATE.young]: { shape: 'rice', color: 0x86b04c, row: 1.7, every: 1.5 },
  [STATE.ripe]: { shape: 'rice', color: 0xd6b04a, row: 1.7, every: 1.5 },
  [STATE.cut]: { shape: 'stubble', color: 0xb99c5c, row: 2, every: 1.4 },
  [STATE.cabbage]: { shape: 'cabbage', color: 0x7fa866, row: 1.5, every: 1.05 },
  [STATE.leek]: { shape: 'leek', color: 0x5f8f58, row: 1.4, every: 1 },
};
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

/** The plants, each a few triangles: they are seen by the thousand. */
const SHAPES = {
  /** Two crossed tufts, wider at the top, the ears hanging over. */
  rice: () => solid([-0.28, 0, 0, 0.28, 0, 0, 0.55, 0.62, 0.1, -0.28, 0, 0, 0.55, 0.62, 0.1, -0.55, 0.62, -0.1, 0, 0, -0.28, 0, 0, 0.28, -0.1, 0.58, 0.55, 0, 0, -0.28, -0.1, 0.58, 0.55, 0.1, 0.58, -0.55]),
  stubble: () => solid([-0.35, 0, 0, 0.35, 0, 0, 0, 0.2, 0, 0, 0, -0.35, 0, 0, 0.35, 0, 0.2, 0]),
  leek: () => solid([-0.1, 0, 0, 0.1, 0, 0, 0.25, 0.7, 0, 0.1, 0, 0, -0.1, 0, 0, -0.25, 0.7, 0.05, 0, 0, -0.1, 0, 0, 0.1, 0, 0.75, 0.22]),
  cabbage: () => {
    const v = [];
    for (let i = 0; i < 5; i++) {
      const [a, b] = [i, i + 1].map((k) => (k / 5) * Math.PI * 2);
      v.push(Math.cos(b) * 0.42, 0.02, Math.sin(b) * 0.42, Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42, 0, 0.36, 0);
    }
    return solid(v);
  },
};

/** A rack of drying rice, 14 m long: sheaves over a pole on crossed legs. */
function rack() {
  const b = new MeshBuilder();
  b.setColor(0x6a5136);
  for (const z of [-6.6, -2.2, 2.2, 6.6]) for (const s of [1, -1]) b.quad('t', [-0.7 * s, 0, z], [-0.6 * s, 0, z + 0.1], [0.12 * s, 1.9, z + 0.1], [0.02 * s, 1.9, z]);
  b.box('t', 0, 1.75, 0, 0.1, 0.1, 14);
  const rng = makeRng(5);
  for (let i = 0; i < 20; i++) {
    const z = -6.6 + i * 0.695;
    const low = rng.range(0.55, 0.75);
    b.setColor(new THREE.Color(0xcaa650).multiplyScalar(rng.range(0.8, 1.1)));
    for (const s of [1, -1]) b.quad('t', [s * 0.46, low, z - s * 0.32], [s * 0.46, low, z + s * 0.32], [0, 1.92, z + s * 0.24], [0, 1.92, z - s * 0.24]);
  }
  return b.geometry().geometry;
}

function scarecrow() {
  const b = new MeshBuilder();
  b.setColor(0x6a5136).box('t', 0, 0.9, 0, 0.09, 1.8, 0.09).box('t', 0, 1.35, 0, 1.7, 0.08, 0.08, { bottom: true });
  b.setColor(0x2f4a78).box('t', 0, 1.15, 0, 0.55, 0.7, 0.24, { bottom: true }).box('t', 0, 1.36, 0, 1.4, 0.2, 0.2, { bottom: true });
  b.setColor(0xe4dcc6).box('t', 0, 1.72, 0, 0.3, 0.34, 0.3);
  b.setColor(0xb8954a).cone('t', 0, 1.85, 0, 0.46, 0.3, 7);
  return b.geometry().geometry;
}

/** A tin shed for tools, one side open onto dark. */
function shed() {
  const b = new MeshBuilder();
  b.setColor(0x77756c).box('t', 0, 1.1, 0, 3.6, 2.9, 2.8, { top: false });
  b.setColor(0x1f1d1b).quad('t', [-1.1, 0.1, 1.42], [1.1, 0.1, 1.42], [1.1, 2.1, 1.42], [-1.1, 2.1, 1.42]);
  b.setColor(0x7c4a34).quad('t', [-2.1, 2.45, 1.8], [2.1, 2.45, 1.8], [2.1, 3.0, -1.7], [-2.1, 3.0, -1.7]).quad('t', [-2.1, 2.98, -1.7], [2.1, 2.98, -1.7], [2.1, 2.43, 1.8], [-2.1, 2.43, 1.8]);
  return b.geometry().geometry;
}

/** A film tunnel: seven faces round, a door at each end. Its picture is the film over hoops, beds of green behind it. */
function greenhouse() {
  const b = new MeshBuilder();
  const { w, d, h } = HOUSE;
  const ring = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 7) * Math.PI;
    return [Math.cos(a) * (w / 2), Math.sin(a) ** 0.8 * h];
  });
  ring[0][1] = ring[7][1] = -0.6;
  for (let i = 0; i < 7; i++) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[i + 1]];
    b.quad('film', [ax, ay, d / 2], [ax, ay, -d / 2], [bx, by, -d / 2], [bx, by, d / 2], [0, i / 7, 1, (i + 1) / 7]);
  }
  for (const s of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      const [p, q] = s > 0 ? [ring[i], ring[i + 1]] : [ring[i + 1], ring[i]];
      b.tri('film', [0, 0.4, (s * d) / 2], [p[0], p[1], (s * d) / 2], [q[0], q[1], (s * d) / 2], [0.02, 0.3], [0.04, 0.2], [0.06, 0.4]);
    }
    b.setColor(0x8a908c).box('film', 0, 1.0, s * (d / 2 + 0.04), 1.8, 2.2, 0.08);
    b.setColor(0xffffff);
  }
  return b.geometry(['film']).geometry;
}

/** The film by day and the lamps behind it by night, 34 m long and once over. */
function filmTextures() {
  const [w, h] = [512, 128];
  const [day, night] = [makeCanvas(w, h), makeCanvas(w, h)];
  const [g, n] = [day.getContext('2d'), night.getContext('2d')];
  const rng = makeRng(88);
  g.fillStyle = '#b9c4bd';
  g.fillRect(0, 0, w, h);
  const glow = n.createLinearGradient(0, 0, 0, h);
  for (const [at, c] of /** @type {[number, string][]} */ ([[0, '#6f7f3a'], [0.2, '#b9b867'], [0.5, '#f3e8b0'], [0.8, '#b9b867'], [1, '#6f7f3a']])) glow.addColorStop(at, c);
  n.fillStyle = glow;
  n.fillRect(0, 0, w, h);
  for (let i = 0; i < 150; i++) {
    const x = rng.range(0, w);
    const r = rng.range(4, 13);
    for (const [c, style] of /** @type {[CanvasRenderingContext2D, string][]} */ ([[g, 'rgba(74,104,66,0.35)'], [n, 'rgba(38,64,22,0.5)']])) {
      c.fillStyle = style;
      for (const y of [rng.range(0, 20), h - rng.range(0, 20)]) {
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
      }
    }
  }
  for (let x = 0; x < w; x += 24) {
    for (const [c, style] of /** @type {[CanvasRenderingContext2D, string][]} */ ([[g, '#7d8883'], [n, '#4c4a2c']])) {
      c.fillStyle = style;
      c.fillRect(x, 0, 2.5, h);
    }
  }
  return [day, night].map((c) => canvasTexture(c, { smooth: true }));
}

/** A group whose content is made the first time it is shown. @param {() => THREE.Object3D[]} make */
function lazy(make) {
  const group = new THREE.Group();
  let shown = false;
  let made = false;
  Object.defineProperty(group, 'visible', {
    get: () => shown,
    set: (v) => {
      shown = v;
      if (!v || made) return;
      made = true;
      group.add(...make());
    },
  });
  return group;
}

/** A rounded row 1 m long along Z: five sides, the one on the ground left out, the top ones lighter, both ends closed. */
function hedge() {
  const ring = [[-0.8, 0], [-0.65, 0.55], [0, 0.9], [0.65, 0.55], [0.8, 0]];
  const low = new THREE.Color(0x2f5a2c);
  const high = new THREE.Color(0x5b8a3c);
  const v = [];
  const c = [];
  const uv = [];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[i + 1];
    v.push(ax, ay, -0.5, ax, ay, 0.5, bx, by, 0.5, ax, ay, -0.5, bx, by, 0.5, bx, by, -0.5);
    const col = i === 1 || i === 2 ? high : low;
    for (let k = 0; k < 6; k++) c.push(col.r, col.g, col.b);
    // A piece is stretched to 6 m: the leaves are drawn for that.
    uv.push(0, i / 4, 3, i / 4, 3, (i + 1) / 4, 0, i / 4, 3, (i + 1) / 4, 0, (i + 1) / 4);
  }
  for (const z of [-0.5, 0.5]) {
    for (let i = 1; i < 4; i++) {
      const [p, q] = z > 0 ? [ring[i + 1], ring[i]] : [ring[i], ring[i + 1]];
      v.push(ring[0][0], ring[0][1], z, p[0], p[1], z, q[0], q[1], z);
      for (let k = 0; k < 3; k++) c.push(low.r, low.g, low.b);
      uv.push(0, 0, 0.3, 0.5, 0.5, 0);
    }
  }
  const geo = solid(v);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/** Clipped tea: small leaves, light ones over dark. */
function teaTexture() {
  const c = makeCanvas(128, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#8f9a86';
  g.fillRect(0, 0, 128, 64);
  const rng = makeRng(23);
  for (let i = 0; i < 900; i++) {
    const l = rng.range(0, 1);
    g.fillStyle = l < 0.45 ? `rgba(28,40,24,${rng.range(0.3, 0.7)})` : `rgba(240,255,214,${rng.range(0.25, 0.75)})`;
    const [x, y] = [rng.range(0, 128), rng.range(0, 64)];
    for (const ox of [-128, 0, 128]) for (const oy of [-64, 0, 64]) g.fillRect(x + ox, y + oy, rng.range(2, 5), rng.range(1.5, 3));
  }
  return canvasTexture(c, { repeat: true, smooth: true });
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
  /** @type {{ mesh: THREE.Object3D, x: number, z: number, far?: number }[]} */
  const chunks = [];
  const flat = psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide });
  const still = psxLambert({ vertexColors: true, baked: true, wet: true, mirror: true, side: THREE.DoubleSide });

  /** @typedef {import('./fields.js').Cell} Cell */
  const plots = [...fields.cells, ...fields.canals.map((k) => /** @type {Cell} */ ({ ...k, state: -1, edges: 3 }))];
  // Water in a mesh of its own: it mirrors the sky.
  const wetPlot = (/** @type {Cell} */ p) => p.state <= STATE.flooded;
  for (const [list, mat] of /** @type {[Cell[], THREE.Material][]} */ (squares(plots, PLOT_CHUNK).flatMap((l) => [[l, flat], [l.filter(wetPlot), still]]))) {
    if (!list.length) continue;
    /** @type {number[]} */
    const v = [];
    /** @type {number[]} */
    const c = [];
    for (const cell of list) {
      const water = mat === still;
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
      for (let i = 0; i < DRAPE && water === wetPlot(cell); i++) {
        for (let j = 0; j < DRAPE; j++) {
          const u0 = -hw + i * su;
          const w0 = -hd + j * sw;
          quad([at(u0, w0, OVER), at(u0, w0 + sw, OVER), at(u0 + su, w0 + sw, OVER), at(u0 + su, w0, OVER)], PLOT[cell.state] ?? CANAL_COLOR);
        }
      }
      if (water) continue;
      const bank = cell.state < 0 ? CONCRETE : DIKE_COLOR;
      for (const [bit, u0, w0, u1, w1, ou, ow] of [[1, -hw, -hd, -hw, hd, -1, 0], [2, hw, -hd, hw, hd, 1, 0], [4, -hw, -hd, hw, -hd, 0, -1], [8, -hw, hd, hw, hd, 0, 1]]) {
        if (!(cell.edges & bit)) continue;
        const du = ou * DIKE.w;
        const dw = ow * DIKE.w;
        quad([at(u0, w0, DIKE.h), at(u1, w1, DIKE.h), at(u1 + du, w1 + dw, DIKE.h), at(u0 + du, w0 + dw, DIKE.h)], bank);
        quad([at(u0, w0, 0), at(u1, w1, 0), at(u1, w1, DIKE.h), at(u0, w0, DIKE.h)], bank);
        quad([at(u0 + du, w0 + dw, 0), at(u1 + du, w1 + dw, 0), at(u1 + du, w1 + dw, DIKE.h), at(u0 + du, w0 + dw, DIKE.h)], bank);
      }
    }
    const geo = solid(v);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.computeBoundingSphere();
    bakeGeometry(geo, grid);
    // Water lies level: a draped facet would tilt the sky in it.
    if (mat === still) geo.getAttribute('normal').array.forEach((_, i, a) => (a[i] = i % 3 === 1 ? 1 : 0));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    const { center } = /** @type {THREE.Sphere} */ (geo.boundingSphere);
    chunks.push({ mesh, x: center.x, z: center.z });
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  /**
   * @param {{ x: number, y: number, z: number, yaw: number, pitch?: number, len?: number }[]} items
   * @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {number} [far] @param {number} [size] side of the squares they are drawn in
   */
  const instance = (items, geo, mat, far, size = PLOT_CHUNK) => {
    for (const list of squares(items, size)) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => {
        q.setFromEuler(e.set(p.pitch || 0, p.yaw, 0));
        mesh.setMatrixAt(i, m.compose(pos.set(p.x, p.y, p.z), q, scl.set(1, 1, p.len || 1)));
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
      chunks.push({ mesh, x: (Math.floor(list[0].x / size) + 0.5) * size, z: (Math.floor(list[0].z / size) + 0.5) * size, far });
    }
  };
  const both = psxLambert({ side: THREE.DoubleSide });
  const tinted = psxLambert({ vertexColors: true, side: THREE.DoubleSide });
  instance(fields.tea, hedge(), psxLambert({ vertexColors: true, map: teaTexture(), color: 0xf0f0f0, side: THREE.DoubleSide }), undefined, CHUNK * 1.5);
  instance(fields.fans, fan(), tinted);
  instance(fields.props.racks, rack(), tinted);
  instance(fields.props.scarecrows, scarecrow(), tinted, RICE_FAR * 2);
  instance(fields.props.sheds, shed(), tinted);
  if (fields.houses.length) {
    const [map, emissiveMap] = filmTextures();
    instance(fields.houses, greenhouse(), psxLambert({ map, emissiveMap, emissive: 0x9a9484, side: THREE.DoubleSide }));
  }

  /** @type {Record<string, THREE.BufferGeometry>} */
  const shapes = Object.fromEntries(Object.entries(SHAPES).map(([k, make]) => [k, make()]));
  const color = new THREE.Color();
  for (const list of squares(fields.cells.filter((k) => PLANTS[k.state]), CHUNK)) {
    const mesh = lazy(() => [...new Set(list.map((k) => k.state))].map((state) => {
      const plant = PLANTS[state];
      const rng = makeRng(Math.floor(list[0].x) * 31 + Math.floor(list[0].z) + state);
      /** @type {THREE.Matrix4[]} */
      const at = [];
      for (const cell of list) {
        if (cell.state !== state) continue;
        const [cos, sin] = [Math.cos(cell.yaw), Math.sin(cell.yaw)];
        for (let u = plant.row / 2 - cell.w / 2; u < cell.w / 2; u += plant.row) {
          for (let w = plant.every / 2 - cell.d / 2; w < cell.d / 2; w += plant.every) {
            const x = cell.x + u * cos + w * sin;
            const z = cell.z - u * sin + w * cos;
            const k = rng.range(0.85, 1.15);
            at.push(new THREE.Matrix4().compose(pos.set(x, ground.hf.at(x, z) + 0.1, z), q.setFromEuler(e.set(0, cell.yaw + rng.range(-0.35, 0.35), 0)), scl.set(k, k, k)));
          }
        }
      }
      const plants = new THREE.InstancedMesh(shapes[plant.shape], both, at.length);
      at.forEach((mx, i) => {
        plants.setMatrixAt(i, mx);
        plants.setColorAt(i, color.set(plant.color).multiplyScalar(rng.range(0.85, 1.12)));
      });
      plants.computeBoundingSphere();
      return plants;
    }));
    group.add(mesh);
    chunks.push({ mesh, x: (Math.floor(list[0].x / CHUNK) + 0.5) * CHUNK, z: (Math.floor(list[0].z / CHUNK) + 0.5) * CHUNK, far: RICE_FAR });
  }
  return { group, chunks };
}
