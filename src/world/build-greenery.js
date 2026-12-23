/**
 * Meshes for the planting (`greenery.js`): street zelkova, street ginkgo and bamboo share the
 * 3-shape leaf-card and far-cross LOD chunks from `build-trees.js`; hedges pair a core box
 * with 7 ragged edge cards; grass tufts and pampas use cutout grass cards; planters and pots
 * stay opaque low-poly meshes. Big things share the trees' 250 m chunks; tufts and pots drop past 90 m.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { makeRng } from '../core/rng.js';
import { TREE } from './forest.js';
import {
  CardBuilder,
  STREET_SPECIES,
  TREE_CHUNK,
  TREE_VARIANTS,
  buildChunkLOD,
  createChunkLOD,
  freeze,
  streetTreeParts,
  treeMaterials,
  treeVariant,
  treeVariantParts,
} from './build-trees.js';
import { PLANTER } from './greenery.js';

/** Chunk side and draw distance of the small things, meters. */
const SMALL_CHUNK = 100;
const SMALL_DRAW = 90;
const SMALL = new Set(['tuft', 'pot']);
const TUFT_LO = new THREE.Color(0x4d6a34);
const TUFT_HI = new THREE.Color(0x7a7a3c);

/**
 * Hedge geometry: a 1 x 1.1 x 0.6 m core box (10 tris, no bottom) plus 7 ragged leaf cards
 * along its top and side edges (14 tris, 24 tris total).
 */
export function hedgeParts() {
  const core = new MeshBuilder();
  core.setColor(0x284320).box('wood', 0, 0.55, 0, 1, 1.1, 0.6, { bottom: false });
  const cards = new CardBuilder();
  /** @type {[number, number, number]} */
  const center = [0, 0.55, 0];
  /** @type {[number, number, number, number, number, number, number, number, number][]} */
  const spec = [
    [-0.3, 1.08, 0.04, 0.52, 0.48, 0.12, 0.95, 0.1, 0x355a28],
    [0.0, 1.12, -0.04, 0.56, 0.52, -0.1, 1.08, -0.08, 0x3f6930],
    [0.32, 1.07, 0.03, 0.52, 0.48, 0.2, 0.92, -0.12, 0x315426],
    [-0.24, 0.64, 0.34, 0.52, 0.68, 0.08, -0.22, 0.08, 0x2d5024],
    [0.24, 0.66, 0.33, 0.52, 0.68, -0.12, -0.25, -0.06, 0x3a622d],
    [-0.2, 0.64, -0.34, 0.54, 0.68, Math.PI + 0.1, -0.24, 0.06, 0x2c4b22],
    [0.22, 0.66, -0.33, 0.54, 0.68, Math.PI - 0.1, -0.22, -0.08, 0x355928],
  ];
  for (const [cx, cy, cz, w, h, yaw, pitch, roll, col] of spec) {
    cards.card(cx, cy, cz, w, h, yaw, pitch, roll, 'broad', col, center, 0.95, 0, 1.45);
  }
  return { wood: core.geometry().geometry, leaf: cards.geometry() };
}

/** Grass tuft: two crossed cutout grass-tile cards with straight-up normals tinted by instance color. */
function tuftGeometry() {
  const c = new CardBuilder();
  /** @type {[number, number, number]} */
  const center = [0, 0.25, 0];
  c.card(0, 0.26, 0, 0.56, 0.52, 0, 0, 0, 'grass', 0xffffff, center, 0.5, 0, 0.55, { outward: false, darken: false, upOnly: true });
  c.card(0, 0.26, 0, 0.56, 0.52, Math.PI / 2, 0, 0, 'grass', 0xffffff, center, 0.5, 0, 0.55, { outward: false, darken: false, upOnly: true });
  return c.geometry();
}

/** Pampas grass: 3 cutout grass-tile cards at the base plus 3 stalks and creamy plumes. */
function pampasParts() {
  const blades = new CardBuilder();
  /** @type {[number, number, number]} */
  const center = [0, 0.48, 0];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + 0.2;
    blades.card(0, 0.5, 0, 1.15, 1.0, a, 0.08, 0, 'grass', 0x7b7b3e, center, 1.0, 0, 1.1, { outward: false, darken: false, upOnly: true });
  }
  const plumes = new MeshBuilder();
  for (const [x, z, h] of [[0, 0, 1.6], [0.3, 0.2, 1.4], [-0.25, -0.2, 1.3]]) {
    plumes.setColor(0x8a8a4a).box('t', x * 0.6, (h - 0.35) / 2, z * 0.6, 0.03, h - 0.35, 0.03, { top: false });
    plumes.setColor(0xd8cdb0).cone('t', x * 0.6, h - 0.4, z * 0.6, 0.11, 0.4, 4);
  }
  return { wood: plumes.geometry().geometry, leaf: blades.geometry() };
}

/** @returns {{ planter: THREE.BufferGeometry, pot: THREE.BufferGeometry, tuft: THREE.BufferGeometry, hedge: { wood: THREE.BufferGeometry, leaf: THREE.BufferGeometry }, pampas: { wood: THREE.BufferGeometry, leaf: THREE.BufferGeometry } }} */
function propGeometries() {
  const planter = new MeshBuilder();
  planter.setColor(0x8c8880).box('t', 0, 0.22, 0, PLANTER.w, 0.44, PLANTER.d);
  planter.setColor(0x34522a).box('t', 0, 0.67, 0, PLANTER.w - 0.16, 0.46, PLANTER.d - 0.14);
  const pot = new MeshBuilder();
  pot.setColor(0x9a5a3a).cylinder('t', 0, 0.12, 0, 0.13, 0.24, 6, 'y', { r2: 0.17 });
  pot.setColor(0x3f6b2e).cone('t', 0, 0.2, 0, 0.2, 0.3, 5);
  return {
    planter: planter.geometry().geometry,
    pot: pot.geometry().geometry,
    tuft: tuftGeometry(),
    hedge: hedgeParts(),
    pampas: pampasParts(),
  };
}

/**
 * @param {import('./greenery.js').Plant[]} plants
 * @returns {{ group: THREE.Group, chunks: { mesh: THREE.Object3D, x: number, z: number, far?: number }[] }}
 */
export function buildGreenery(plants) {
  const geos = propGeometries();
  const mats = treeMaterials();
  const zelkovaVars = Array.from({ length: TREE_VARIANTS }, (_, v) => streetTreeParts('zelkova', v));
  const ginkgoVars = Array.from({ length: TREE_VARIANTS }, (_, v) => streetTreeParts('ginkgo', v));
  const bambooVars = Array.from({ length: TREE_VARIANTS }, (_, v) => treeVariantParts(TREE.bamboo, v));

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
  /** @type {{ mesh: THREE.Object3D, x: number, z: number, far?: number }[]} */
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
    const x = (Math.floor(list[0].x / size) + 0.5) * size;
    const z = (Math.floor(list[0].z / size) + 0.5) * size;

    if (kind === 'zelkova' || kind === 'ginkgo' || kind === 'bamboo') {
      const variants = kind === 'zelkova' ? zelkovaVars : kind === 'ginkgo' ? ginkgoVars : bambooVars;
      const farIndex = kind === 'zelkova' ? STREET_SPECIES.zelkova : kind === 'ginkgo' ? STREET_SPECIES.ginkgo : TREE.bamboo;
      const instances = list.map((p) => ({
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        sx: p.len ?? p.s,
        sy: p.s,
        sz: p.s,
        variant: treeVariant(p),
      }));
      const { lod } = buildChunkLOD(`greenery-${kind}`, x, z, farIndex, variants, instances);
      group.add(lod);
      chunks.push({ mesh: lod, x, z });
      continue;
    }

    if (kind === 'hedge') {
      const boxMesh = new THREE.InstancedMesh(geos.hedge.wood, mats.wood, list.length);
      const cardMesh = new THREE.InstancedMesh(geos.hedge.leaf, mats.leaf, list.length);
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.yaw);
        m.compose(pos.set(p.x, p.y, p.z), q, scl.set(p.len ?? p.s, p.s, p.s));
        boxMesh.setMatrixAt(i, m);
        cardMesh.setMatrixAt(i, m);
      });
      boxMesh.computeBoundingSphere();
      cardMesh.computeBoundingSphere();
      const near = new THREE.Group();
      near.name = 'greenery-hedge-near';
      near.add(boxMesh, cardMesh);
      const farBox = new THREE.InstancedMesh(geos.hedge.wood, mats.wood, list.length);
      farBox.instanceMatrix = boxMesh.instanceMatrix;
      farBox.computeBoundingSphere();
      farBox.name = 'greenery-hedge-far';
      const lod = createChunkLOD(x, z, near, farBox);
      lod.name = 'greenery-hedge';
      group.add(lod);
      chunks.push({ mesh: lod, x, z });
      continue;
    }

    if (kind === 'pampas') {
      const plumeMesh = new THREE.InstancedMesh(geos.pampas.wood, mats.wood, list.length);
      const bladeMesh = new THREE.InstancedMesh(geos.pampas.leaf, mats.leaf, list.length);
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.yaw);
        m.compose(pos.set(p.x, p.y, p.z), q, scl.set(p.len ?? p.s, p.s, p.s));
        plumeMesh.setMatrixAt(i, m);
        bladeMesh.setMatrixAt(i, m);
      });
      plumeMesh.computeBoundingSphere();
      bladeMesh.computeBoundingSphere();
      plumeMesh.name = 'greenery-pampas-plume';
      bladeMesh.name = 'greenery-pampas-blade';
      group.add(plumeMesh, bladeMesh);
      chunks.push({ mesh: plumeMesh, x, z });
      chunks.push({ mesh: bladeMesh, x, z });
      continue;
    }

    const geo = kind === 'tuft' ? geos.tuft : kind === 'pot' ? geos.pot : geos.planter;
    const mat = kind === 'tuft' ? mats.leaf : mats.wood;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      q.setFromAxisAngle(up, p.yaw);
      pos.set(p.x, p.y, p.z);
      scl.set(p.len ?? p.s, p.s, p.s);
      mesh.setMatrixAt(i, m.compose(pos, q, scl));
      if (kind === 'tuft') mesh.setColorAt(i, col.lerpColors(TUFT_LO, TUFT_HI, rng.next()));
    });
    mesh.computeBoundingSphere();
    mesh.name = `greenery-${kind}`;
    group.add(mesh);
    chunks.push({ mesh, x, z, far: small ? SMALL_DRAW + SMALL_CHUNK * 0.7 : undefined });
  }
  freeze(group);
  return { group, chunks };
}
