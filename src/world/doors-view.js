/** Draws the hideouts' shutters and the lamp over each: two instanced meshes, two draw calls. */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { shutterTexture } from '../render/textures.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const SHUT = new THREE.Color(0xff3a24);
const OPEN = new THREE.Color(0x3dff7a);

export class DoorsView {
  /** @param {THREE.Object3D} parent @param {import('./doors.js').HideoutDoors} doors */
  constructor(parent, doors) {
    const n = Math.max(1, doors.list.length);
    const map = shutterTexture();
    const box = new THREE.BoxGeometry(1, 1, 1);
    // It hangs from its upper edge.
    box.translate(0, -0.5, 0);
    this.leaves = new THREE.InstancedMesh(box, psxLambert({ map, color: 0xb8b2a4 }), n);
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.26, 0.2), psxBasic({ color: 0xffffff }), n);
    for (const mesh of [this.leaves, this.lamps]) {
      mesh.name = 'hideout-doors';
      mesh.count = doors.list.length;
      mesh.frustumCulled = false;
      parent.add(mesh);
    }
    this.doors = doors;
    this.shown = '';
    this.update();
  }

  /** Only when one has moved. */
  update() {
    const key = this.doors.list.map((d) => d.open.toFixed(3)).join();
    if (key === this.shown) return;
    this.shown = key;
    this.doors.list.forEach((d, i) => {
      _q.setFromAxisAngle(_up, d.yaw);
      // Rolled up, a hand's breadth of it still shows under the lintel.
      this.leaves.setMatrixAt(i, _m.compose(_p.set(d.x, d.y + d.h, d.z), _q, _s.set(d.w, Math.max(0.35, d.h * (1 - d.open)), 0.14)));
      this.lamps.setMatrixAt(i, _m.compose(_p.set(d.x + Math.sin(d.yaw) * 0.65, d.y + d.h + 0.45, d.z + Math.cos(d.yaw) * 0.65), _q, _s.set(1, 1, 1)));
      this.lamps.setColorAt(i, d.open > 0.5 ? OPEN : SHUT);
    });
    this.leaves.instanceMatrix.needsUpdate = true;
    this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }
}
