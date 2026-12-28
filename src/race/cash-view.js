/** Draws the coins of `cash.js`: one instanced mesh, one draw call. */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { CASH } from './cash.js';

const _o = new THREE.Object3D();

/** Half a meter across: a true coin would not be a single square of the picture. */
const RADIUS = 0.27;

/** A face that reads as gold at a glance in big pixels: a bright rim, a darker field, the yen sign. */
function coinTexture() {
  const c = makeCanvas(64, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#ffd24a';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#e09a1c';
  g.beginPath();
  g.arc(32, 32, 24, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#fff1a8';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath();
  for (const [x0, y0, x1, y1] of [[20, 17, 32, 32], [44, 17, 32, 32], [32, 32, 32, 49], [22, 35, 42, 35], [22, 43, 42, 43]]) {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  }
  g.stroke();
  return canvasTexture(c);
}

export class CashView {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    const geo = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.07, 16);
    // The edge takes its color from the picture's corner, which is plain gold.
    const uv = geo.attributes.uv;
    for (let i = geo.groups[0].start; i < geo.groups[0].start + geo.groups[0].count; i++) uv.setXY(/** @type {THREE.BufferAttribute} */ (geo.index).getX(i), 0.03, 0.03);
    // This face would stand on its head, the other does not.
    for (const i of new Set(Array.from({ length: geo.groups[1].count }, (_, k) => /** @type {THREE.BufferAttribute} */ (geo.index).getX(geo.groups[1].start + k)))) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
    geo.clearGroups();
    geo.rotateY(-Math.PI / 2);
    geo.rotateX(Math.PI / 2);
    const map = coinTexture();
    // Its own light, or nobody would find a coin on a dark road.
    this.mesh = new THREE.InstancedMesh(geo, psxLambert({ map, emissiveMap: map, emissive: 0x857860 }), CASH.max);
    this.mesh.name = 'cash';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  /** @param {import('./cash.js').Cash} cash */
  update({ coins }) {
    this.mesh.count = coins.length;
    if (!coins.length) return;
    coins.forEach((b, i) => {
      _o.position.set(b.x, b.y, b.z);
      _o.rotation.set(b.tip, b.yaw, 0, 'YXZ');
      _o.scale.setScalar(b.to ? 1.15 : Math.max(0.01, Math.min(1, CASH.life - b.age)));
      _o.updateMatrix();
      this.mesh.setMatrixAt(i, _o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
