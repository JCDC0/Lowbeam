/** Draws the money of `cash.js`: coins and bills, an instanced mesh each, two draw calls. */

import * as THREE from 'three';
import { psxLambert } from '../render/psx.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';
import { CASH, MONEY } from './cash.js';

const _o = new THREE.Object3D();

/** Half a meter across: a true coin would not be a single square of the picture. */
const RADIUS = 0.27;
/** Half a bill's length and height, and how far it bends. */
const BILL = [0.42, 0.21, 0.07];

/** The yen sign round (x, y), `r` high to either side. @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} r */
function yenSign(g, x, y, r) {
  g.beginPath();
  for (const [x0, y0, x1, y1] of [[-0.75, -1, 0, -0.05], [0.75, -1, 0, -0.05], [0, 0, 0, 1], [-0.62, 0.18, 0.62, 0.18], [-0.62, 0.6, 0.62, 0.6]]) {
    g.moveTo(x + x0 * r, y + y0 * r);
    g.lineTo(x + x1 * r, y + y1 * r);
  }
  g.stroke();
}

/** A face in greys that takes any metal: a bright rim, a darker field, the yen sign. */
function coinTexture() {
  const c = makeCanvas(64, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#a8a29a';
  g.beginPath();
  g.arc(32, 32, 24, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 7;
  g.lineCap = 'round';
  yenSign(g, 32, 33, 16);
  return canvasTexture(c);
}

/** A bill in greys: a frame, fine lines, a portrait's oval, the yen sign. */
function billTexture() {
  const c = makeCanvas(128, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#c9c6bd';
  g.fillRect(6, 6, 116, 52);
  g.fillStyle = '#dedbd2';
  for (let y = 9; y < 56; y += 6) g.fillRect(8, y, 112, 2);
  g.fillStyle = '#8a857c';
  g.beginPath();
  g.ellipse(94, 32, 15, 20, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#efece4';
  g.beginPath();
  g.ellipse(94, 27, 6, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(84, 38, 20, 9);
  g.strokeStyle = '#6e695f';
  g.lineWidth = 6;
  g.lineCap = 'round';
  yenSign(g, 38, 33, 15);
  return canvasTexture(c);
}

function coinGeometry() {
  const geo = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.07, 16);
  // The edge takes its color from the picture's corner, which is plain metal.
  const { uv } = geo.attributes;
  const index = /** @type {THREE.BufferAttribute} */ (geo.index);
  for (let i = geo.groups[0].start; i < geo.groups[0].start + geo.groups[0].count; i++) uv.setXY(index.getX(i), 0.03, 0.03);
  // This face would stand on its head, the other does not.
  for (const i of new Set(Array.from({ length: geo.groups[1].count }, (_, k) => index.getX(geo.groups[1].start + k)))) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
  geo.clearGroups();
  geo.rotateY(-Math.PI / 2);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** A bill bent like a leaf in the wind. */
function billGeometry() {
  const geo = new THREE.PlaneGeometry(BILL[0] * 2, BILL[1] * 2, 6, 1);
  const { position } = geo.attributes;
  for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin((position.getX(i) / BILL[0]) * 2.6) * BILL[2]);
  geo.computeVertexNormals();
  return geo;
}

export class CashView {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    const color = new THREE.Color();
    this.colors = MONEY.map((m) => color.set(m.color).clone());
    // Their own light, or nobody would find them on a dark road.
    const make = (/** @type {THREE.BufferGeometry} */ geo, /** @type {THREE.Texture} */ map, /** @type {string} */ name) => {
      const mesh = new THREE.InstancedMesh(geo, psxLambert({ map, emissiveMap: map, emissive: 0x7a7670, side: THREE.DoubleSide }), CASH.max);
      mesh.name = name;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, this.colors[0]);
      parent.add(mesh);
      return mesh;
    };
    this.mesh = make(coinGeometry(), coinTexture(), 'cash');
    this.bills = make(billGeometry(), billTexture(), 'cash-bills');
  }

  /** @param {import('./cash.js').Cash} cash */
  update({ coins }) {
    let [n, m] = [0, 0];
    for (const b of coins) {
      const { bill } = MONEY[b.what];
      const mesh = bill ? this.bills : this.mesh;
      _o.position.set(b.x, b.y, b.z);
      _o.rotation.set(b.tip, b.yaw, 0, 'YXZ');
      _o.scale.setScalar(b.to ? 1.25 : Math.max(0.01, Math.min(1, CASH.life - b.age)));
      _o.updateMatrix();
      const i = bill ? m++ : n++;
      mesh.setMatrixAt(i, _o.matrix);
      mesh.setColorAt(i, this.colors[b.what]);
    }
    this.mesh.count = n;
    this.bills.count = m;
    for (const mesh of [this.mesh, this.bills]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      /** @type {THREE.InstancedBufferAttribute} */ (mesh.instanceColor).needsUpdate = true;
    }
  }
}
