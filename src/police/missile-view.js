/** The EMP missiles in the air: a white dart with red fins, banded, and its flame. Their smoke is the Drive's. */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { cachedTexture, canvasTexture, flareTexture, makeCanvas } from '../render/textures.js';

const skin = () => cachedTexture('emp-missile', () => {
  const c = makeCanvas(64, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  for (let y = 0; y < 64; y++) {
    const band = y < 9 ? [40, 120, 230] : y < 13 ? [24, 26, 32] : y > 44 && y < 50 ? [196, 24, 32] : [222, 226, 230];
    for (let x = 0; x < 64; x++) {
      const k = 1 - ((x * 37 + y * 91) % 13) / 90 - (y % 16 === 0 ? 0.25 : 0);
      g.fillStyle = `rgb(${band.map((v) => Math.round(v * k)).join(',')})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return canvasTexture(c, { smooth: true });
});
const _to = new THREE.Vector3();

export class MissileView {
  constructor() {
    this.group = new THREE.Group();
    const body = new THREE.LatheGeometry([[0.001, 1.05], [0.05, 0.98], [0.1, 0.8], [0.13, 0.55], [0.13, -0.8], [0.09, -0.9], [0.001, -0.9]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 12);
    body.rotateX(Math.PI / 2);
    const fin = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const [c, s] = [Math.cos((i * Math.PI) / 2 + 0.78), Math.sin((i * Math.PI) / 2 + 0.78)];
      for (const [r, z] of [[0.1, -0.35], [0.42, -0.72], [0.42, -0.92], [0.1, -0.35], [0.42, -0.92], [0.1, -0.88]]) pts.push(c * r, s * r, z);
    }
    fin.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    fin.computeVertexNormals();
    const mats = [psxLambert({ map: skin(), local: true }), psxLambert({ color: 0xb01822, local: true, side: THREE.DoubleSide })];
    const flame = new THREE.SpriteMaterial({ map: flareTexture(), color: 0x9fd0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.pool = Array.from({ length: 6 }, () => {
      const g = new THREE.Group();
      const glow = new THREE.Sprite(flame);
      glow.position.z = -1.15;
      g.add(new THREE.Mesh(body, mats[0]), new THREE.Mesh(fin, mats[1]), glow);
      g.visible = false;
      this.group.add(g);
      return { g, glow };
    });
  }

  /** @param {import('./gunship.js').Missile[]} list */
  update(list) {
    this.pool.forEach(({ g, glow }, i) => {
      const m = list[i];
      g.visible = !!m;
      if (!m) return;
      g.position.set(m.x, m.y, m.z);
      g.lookAt(_to.set(m.x + m.vx, m.y + m.vy, m.z + m.vz));
      glow.scale.setScalar(1.7 + 0.6 * Math.sin(m.age * 90));
    });
  }
}
