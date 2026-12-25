/** Draws the empty cars of `parked.js` that are too far to be bodies of the traffic: a coarse body a kind, one draw call each, their lamps out. */

import * as THREE from 'three';
import { smoothNormals } from '../render/builder.js';
import { buildKindGeometry } from './bodies.js';

/** How far they are drawn, m, and the size of the lattice a body's corners are pulled onto. */
const VIEW = 460;
const LATTICE = 0.27;

const _o = new THREE.Object3D();
const _c = new THREE.Color();

/** The body with its corners pulled together on a lattice, what became too small left out. @param {THREE.BufferGeometry} full */
export function coarse(full) {
  const pos = full.getAttribute('position');
  /** @type {Map<string, [number, number, number, number]>} */
  const cells = new Map();
  const keys = [];
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const key = p.map((v) => Math.round(v / LATTICE)).join();
    keys.push(key);
    const c = cells.get(key) ?? [0, 0, 0, 0];
    p.forEach((v, k) => (c[k] += v));
    c[3]++;
    cells.set(key, c);
  }
  const kept = [];
  const seen = new Set();
  for (let i = 0; i < pos.count; i += 3) {
    const tri = keys.slice(i, i + 3);
    const id = [...tri].sort().join('|');
    if (new Set(tri).size < 3 || seen.has(id)) continue;
    seen.add(id);
    kept.push(i, i + 1, i + 2);
  }
  const geo = new THREE.BufferGeometry();
  const at = new Float32Array(kept.length * 3);
  kept.forEach((i, n) => {
    const c = /** @type {[number, number, number, number]} */ (cells.get(keys[i]));
    for (let k = 0; k < 3; k++) at[n * 3 + k] = c[k] / c[3];
  });
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
  for (const name of ['color', 'lamp', 'aPaint', 'aGloss']) {
    const from = full.getAttribute(name);
    const to = new Float32Array(kept.length * from.itemSize);
    kept.forEach((i, n) => { for (let k = 0; k < from.itemSize; k++) to[n * from.itemSize + k] = from.array[i * from.itemSize + k]; });
    geo.setAttribute(name, new THREE.BufferAttribute(to, from.itemSize));
  }
  geo.setAttribute('aHub', new THREE.BufferAttribute(new Float32Array(kept.length * 4).fill(1).map((v, i) => (i % 4 === 3 ? 0 : v)), 4));
  smoothNormals(geo, 50);
  return geo;
}

export class ParkedView {
  /** @param {THREE.Object3D} parent @param {import('./parked.js').Slot[]} slots @param {THREE.Material} material the traffic's */
  constructor(parent, slots, material) {
    this.slots = slots;
    /** @type {Map<string, THREE.InstancedMesh>} */
    this.meshes = new Map();
    for (const { kind } of slots) {
      if (this.meshes.has(kind.id)) continue;
      const max = slots.filter((s) => s.kind === kind).length;
      const geo = coarse(buildKindGeometry(kind));
      geo.setAttribute('aBrake', new THREE.InstancedBufferAttribute(new Float32Array(max).fill(-1), 1));
      geo.setAttribute('aRoll', new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3));
      geo.setAttribute('aDent', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
      const mesh = new THREE.InstancedMesh(geo, material, max);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      mesh.frustumCulled = false;
      mesh.name = `parked ${kind.id}`;
      parent.add(mesh);
      this.meshes.set(kind.id, mesh);
    }
  }

  /** @param {{ x: number, z: number }} from the camera */
  update(from) {
    for (const mesh of this.meshes.values()) mesh.count = 0;
    for (const s of this.slots) {
      if (s.state !== 'far' || Math.hypot(s.x - from.x, s.z - from.z) > VIEW) continue;
      const mesh = /** @type {THREE.InstancedMesh} */ (this.meshes.get(s.kind.id));
      _o.position.set(s.x, s.y, s.z);
      _o.rotation.set(-s.pitch, s.yaw, s.roll, 'YXZ');
      _o.updateMatrix();
      mesh.setMatrixAt(mesh.count, _o.matrix);
      mesh.setColorAt(mesh.count++, _c.set(s.paint));
    }
    for (const mesh of this.meshes.values()) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
