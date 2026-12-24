/** Draws the yen bills of `cash.js`: one instanced mesh, one draw call. */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { CASH } from './cash.js';

const _o = new THREE.Object3D();

/** A bill that reads as money at a glance in big pixels: pale paper, a frame, a face in an oval, a seal. */
function billTexture() {
  const c = makeCanvas(64, 32);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#d9d6b8';
  g.fillRect(0, 0, 64, 32);
  g.strokeStyle = '#4f7f86';
  g.lineWidth = 2;
  g.strokeRect(2, 2, 60, 28);
  g.fillStyle = '#9fbdb4';
  g.fillRect(6, 7, 30, 18);
  g.fillStyle = '#3f6a74';
  g.beginPath();
  g.ellipse(48, 16, 8, 10, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#e8dcc0';
  g.beginPath();
  g.ellipse(48, 15, 4, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c0402c';
  g.fillRect(28, 19, 5, 5);
  g.fillStyle = '#2f5a64';
  for (let i = 0; i < 4; i++) g.fillRect(8 + i * 5, 10, 3, 6);
  return canvasTexture(c);
}

export class CashView {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    // Over twice a real bill's size: a true one is a single square of the picture.
    const geo = new THREE.PlaneGeometry(0.8, 0.4, 2, 1);
    geo.rotateX(-Math.PI / 2);
    const at = geo.attributes.position;
    for (let i = 0; i < at.count; i++) if (Math.abs(at.getX(i)) > 0.1) at.setY(i, 0.09);
    const map = billTexture();
    // Its own faint light, or nobody would find a bill on a dark road.
    this.mesh = new THREE.InstancedMesh(geo, psxLambert({ map, emissiveMap: map, emissive: 0xa0a0a0, side: THREE.DoubleSide }), CASH.max);
    this.mesh.name = 'cash';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  /** @param {import('./cash.js').Cash} cash */
  update({ bills }) {
    this.mesh.count = bills.length;
    if (!bills.length) return;
    bills.forEach((b, i) => {
      _o.position.set(b.x, b.y, b.z);
      _o.rotation.set(b.tip, b.yaw, b.down ? 0 : b.tip * 0.6, 'YXZ');
      _o.scale.setScalar(Math.max(0.01, Math.min(1, CASH.life - b.age)));
      _o.updateMatrix();
      this.mesh.setMatrixAt(i, _o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
