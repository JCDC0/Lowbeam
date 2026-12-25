/** Draws the boxes of `boxes.js`: a crate a kind in its own colors, turning, and a thin light over it that is seen from down the road. */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { fade } from './job-view.js';
import { BOX } from './boxes.js';

/** Body, bands, latch and light. @type {Record<string, [string, string, string, number]>} */
export const BOX_COLORS = {
  parts: ['#8a6238', '#3b2a1a', '#e8d8b0', 0xffe2a8],
  tool: ['#b8231c', '#2a2c30', '#d8dade', 0xff6a4a],
  locker: ['#e8eaee', '#14161c', '#2f6cff', 0x6aa2ff],
  black: ['#15161a', '#ffb43c', '#ffe2a0', 0xffb43c],
  weapon: ['#3d4a34', '#c9b45a', '#ff5a3c', 0xff5a3c],
};
const BEAM = { r: 0.22, h: 7, caseH: 26 };
const FAR = 900;

/** @param {string} kind */
function crate(kind) {
  const [body, band, latch] = BOX_COLORS[kind];
  const [w, h, d] = kind === 'weapon' ? [1.7, 0.62, 0.62] : [1.15, 0.86, 0.86];
  const b = new MeshBuilder();
  const box = (/** @type {string} */ c, ...at) => b.setColor(c).box('box', .../** @type {[number, number, number, number, number, number]} */ (at), { bottom: true });
  box(body, 0, 0, 0, w, h, d);
  box(body, 0, h * 0.36, 0, w + 0.07, h * 0.22, d + 0.07);
  for (const x of [-1, 1]) {
    box(band, x * w * 0.32, 0, 0, 0.12, h + 0.09, d + 0.1);
    for (const z of [-1, 1]) for (const y of [-1, 1]) box(band, x * (w / 2 - 0.03), y * (h / 2 - 0.05), z * (d / 2 - 0.03), 0.17, 0.17, 0.17);
    box(band, x * (w / 2 + 0.05), 0.02, 0, 0.06, 0.08, d * 0.4);
  }
  for (const z of [-1, 1]) box(latch, 0, h * 0.2, z * (d / 2 + 0.05), 0.2, 0.24, 0.07);
  const { pos, col, uv } = b.part('box');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

export class BoxView {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    // A little light of its own, or a black case would not be there at night.
    const mat = psxLambert({ vertexColors: true, emissive: 0x2c2c30 });
    const beam = new THREE.CylinderGeometry(BEAM.r, BEAM.r, 1, 6, 1, true).translate(0, 0.5, 0);
    this.kinds = Object.fromEntries(Object.entries(BOX_COLORS).map(([kind, c]) => [kind, {
      geo: crate(kind), light: psxBasic({ map: fade(), color: c[3], transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }),
    }]));
    this.group = new THREE.Group();
    this.group.name = 'boxes';
    this.pool = Array.from({ length: BOX.max + BOX.cases }, () => {
      const body = new THREE.Mesh(this.kinds.parts.geo, mat);
      const ray = new THREE.Mesh(beam, this.kinds.parts.light);
      body.castShadow = true;
      body.frustumCulled = ray.frustumCulled = false;
      this.group.add(body, ray);
      return { body, ray };
    });
    parent.add(this.group);
  }

  /** @param {import('./boxes.js').Boxes} boxes @param {{ x: number, z: number }} player */
  update({ list }, player) {
    this.pool.forEach(({ body, ray }, i) => {
      const b = list[i];
      const show = !!b && Math.hypot(b.x - player.x, b.z - player.z) < FAR;
      body.visible = ray.visible = show;
      if (!show) return;
      const { geo, light } = this.kinds[b.kind];
      body.geometry = geo;
      ray.material = light;
      const left = b.place ? 1 : Math.min(1, BOX.life - b.age);
      body.position.set(b.x, b.y + 0.08 * Math.sin(b.age * 2.4), b.z);
      body.rotation.set(b.tip, b.yaw, 0, 'YXZ');
      body.scale.setScalar(Math.max(0.01, left));
      ray.position.set(b.x, b.y, b.z);
      ray.scale.set(1, (b.place ? BEAM.caseH : BEAM.h) * Math.max(0.01, left), 1);
    });
  }
}
