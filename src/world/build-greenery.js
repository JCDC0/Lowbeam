/**
 * Meshes for the planting (`greenery.js`): one low-poly geometry a kind with vertex colors, drawn
 * instanced in square chunks, one draw call a kind a chunk. Big things share the trees' 250 m
 * chunks and go with the fog; tufts and pots use smaller chunks and go past 90 m.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxLambert } from '../render/psx.js';
import { makeRng } from '../core/rng.js';
import { TREE } from './forest.js';
import { TREE_CHUNK, treeGeometries } from './build-trees.js';
import { PLANTER } from './greenery.js';

/** Chunk side and draw distance of the small things, meters. */
const SMALL_CHUNK = 100;
const SMALL_DRAW = 90;
const SMALL = new Set(['tuft', 'pot']);
const TUFT_LO = new THREE.Color(0x4d6a34);
const TUFT_HI = new THREE.Color(0x7a7a3c);

/** A trunk in a square grate under three offset blobs, 3.2 m wide and 7 m high. @param {number[]} leaf */
function streetTree(leaf) {
  const b = new MeshBuilder();
  const rng = makeRng(41);
  b.setColor(0x34322e);
  b.quad('t', [-0.6, 0.02, 0.6], [0.6, 0.02, 0.6], [0.6, 0.02, -0.6], [-0.6, 0.02, -0.6]);
  b.setColor(0x4a3a2a);
  b.cylinder('t', 0, 1.7, 0, 0.18, 3.4, 5, 'y', { caps: false, r2: 0.12 });
  for (const [x, y, z, r] of [[0, 4.4, 0, 1.6], [0.45, 5.6, 0.25, 1.15], [-0.45, 5.9, -0.3, 1.1]]) {
    const ico = new THREE.IcosahedronGeometry(r, 0);
    ico.translate(x, y, z);
    const p = ico.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      b.setColor(rng.pick(leaf));
      b.tri('t', [p.getX(i), p.getY(i), p.getZ(i)], [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)]);
    }
    ico.dispose();
  }
  return b.geometry().geometry;
}

/** Flat blades fanned about the middle, each wound both ways so it shows from either side. */
function blades(b, n, r, h, w, lean) {
  const tri = (/** @type {number[]} */ p, /** @type {number[]} */ q, /** @type {number[]} */ t) => {
    b.tri('t', p, q, t);
    b.tri('t', q, p, t);
  };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI;
    const x = Math.cos(a);
    const z = Math.sin(a);
    tri([-x * r, 0, -z * r], [x * r, 0, z * r], [z * lean * ((i % 2) * 2 - 1), h, -x * lean * ((i % 2) * 2 - 1)]);
    if (w) tri([z * w, 0, -x * w], [-z * w, 0, x * w], [x * lean, h * 0.8, z * lean]);
  }
}

/** Normals straight up, so grass is lit like the ground it stands on. @param {MeshBuilder} b */
function upward(b) {
  const geo = b.geometry().geometry;
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return geo;
}

/** @returns {Record<import('./greenery.js').Plant['kind'], THREE.BufferGeometry>} */
function geometries() {
  const planter = new MeshBuilder();
  planter.setColor(0x8c8880).box('t', 0, 0.22, 0, PLANTER.w, 0.44, PLANTER.d);
  planter.setColor(0x34522a).box('t', 0, 0.67, 0, PLANTER.w - 0.16, 0.46, PLANTER.d - 0.14);
  const hedge = new MeshBuilder();
  hedge.setColor(0x2f4c26).box('t', 0, 0.55, 0, 1, 1.1, 0.6);
  const pot = new MeshBuilder();
  pot.setColor(0x9a5a3a).cylinder('t', 0, 0.12, 0, 0.13, 0.24, 6, 'y', { r2: 0.17 });
  pot.setColor(0x3f6b2e).cone('t', 0, 0.2, 0, 0.2, 0.3, 5);
  const tuft = new MeshBuilder();
  blades(tuft, 3, 0.16, 0.5, 0, 0.12);
  const pampas = new MeshBuilder();
  pampas.setColor(0x7a7a3c);
  blades(pampas, 5, 0.35, 1.0, 0.2, 0.45);
  for (const [x, z, h] of [[0, 0, 1.6], [0.3, 0.2, 1.4], [-0.25, -0.2, 1.3]]) {
    pampas.setColor(0x8a8a4a).box('t', x * 0.6, (h - 0.35) / 2, z * 0.6, 0.03, h - 0.35, 0.03, { top: false });
    pampas.setColor(0xd8cdb0).cone('t', x * 0.6, h - 0.4, z * 0.6, 0.11, 0.4, 4);
  }
  return {
    zelkova: streetTree([0x3f6b2e, 0x46743a, 0x386028]),
    ginkgo: streetTree([0xc9a227, 0xd4ae32, 0xb99420]),
    planter: planter.geometry().geometry,
    hedge: hedge.geometry().geometry,
    pot: pot.geometry().geometry,
    tuft: upward(tuft),
    pampas: pampas.geometry().geometry,
    bamboo: treeGeometries()[TREE.bamboo],
  };
}

/**
 * @param {import('./greenery.js').Plant[]} plants
 * @returns {{ group: THREE.Group, chunks: { mesh: THREE.InstancedMesh, x: number, z: number, far?: number }[] }}
 */
export function buildGreenery(plants) {
  const geos = geometries();
  const mat = psxLambert({ vertexColors: true });
  /** @type {Map<string, import('./greenery.js').Plant[]>} */
  const buckets = new Map();
  for (const p of plants) {
    const size = SMALL.has(p.kind) ? SMALL_CHUNK : TREE_CHUNK;
    const key = `${Math.floor(p.x / size)},${Math.floor(p.z / size)},${p.kind}`;
    const list = buckets.get(key);
    if (list) list.push(p);
    else buckets.set(key, [p]);
  }
  const group = new THREE.Group();
  group.name = 'greenery';
  const chunks = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const rng = makeRng(43);
  for (const list of buckets.values()) {
    const kind = list[0].kind;
    const small = SMALL.has(kind);
    const size = small ? SMALL_CHUNK : TREE_CHUNK;
    const mesh = new THREE.InstancedMesh(geos[kind], mat, list.length);
    list.forEach((p, i) => {
      q.setFromAxisAngle(up, p.yaw);
      pos.set(p.x, p.y, p.z);
      scl.set(p.len ?? p.s, p.s, p.s);
      mesh.setMatrixAt(i, m.compose(pos, q, scl));
      // The tuft's own vertices are white: its green is the instance's.
      if (kind === 'tuft') mesh.setColorAt(i, col.lerpColors(TUFT_LO, TUFT_HI, rng.next()));
    });
    mesh.computeBoundingSphere();
    mesh.name = `greenery-${kind}`;
    group.add(mesh);
    const x = (Math.floor(list[0].x / size) + 0.5) * size;
    const z = (Math.floor(list[0].z / size) + 0.5) * size;
    // Half a small chunk's diagonal past the range, so nothing within it is missing.
    chunks.push({ mesh, x, z, far: small ? SMALL_DRAW + SMALL_CHUNK * 0.7 : undefined });
  }
  return { group, chunks };
}
