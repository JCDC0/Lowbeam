/**
 * Draws the boxes of `boxes.js`: the Blender model of each kind (`tools/blender/loot_cases.py`), turning, and a thin light over it that is seen
 * from down the road. A model carries its worn edges and dark recesses as vertex colors, and the light its lamps throw on it as `spill`.
 */

import * as THREE from 'three';
import { smoothNormals } from '../render/builder.js';
import { psxBasic, psxPhong } from '../render/psx.js';
import { loadModels } from '../world/build-lots.js';
import { fade } from './job-view.js';
import { BOX, BOX_LIGHTS } from './boxes.js';

/** The body and the glow of the drum that stands in for a model. @type {Record<string, [string, string]>} */
const BOX_COLORS = {
  parts: ['#b8731f', '#ffd07a'],
  tool: ['#c8281d', '#ff8a4a'],
  locker: ['#e8eaee', '#2f7dff'],
  black: ['#15161a', '#ffe2a0'],
  weapon: ['#5c6e3a', '#ff4a30'],
};
const SIZE = 1.35;
/** The light: it stands on the body and is a thread close by (`near` meters and less), or it would hide what it marks. */
const BEAM = { r: 0.22, h: 7, caseH: 26, near: 45, thread: 0.12 };
const FAR = 900;
/** Degrees between two faces up to which the edge between them is round, and how much of its own color a body gives off, or a black one would not be there at night. */
const CREASE = 32;
const OWN = 0.16;

/** @typedef {import('../world/lots.js').ModelData & { color: number[], spill: number[], glow: number[] }} CaseData */

/** Triangles with sRGB bytes a corner, the last ones glowing. @param {{ position: ArrayLike<number>, color: ArrayLike<number>, solid: number, spill?: number[], glow?: number[] }} d */
function bodyOf({ position, color, solid, spill = [], glow = [0, 0, 0] }) {
  const n = position.length / 3;
  const col = new Float32Array(n * 3);
  const lamp = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.setRGB(color[i * 3] / 255, color[i * 3 + 1] / 255, color[i * 3 + 2] / 255, THREE.SRGBColorSpace).toArray(col, i * 3);
    const s = (spill[i] ?? 0) / 255;
    for (let k = 0; k < 3; k++) lamp[i * 3 + k] = OWN * col[i * 3 + k] + s * glow[k] * (0.2 + 0.8 * col[i * 3 + k]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('lamp', new THREE.BufferAttribute(lamp, 3));
  geo.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.addGroup(0, solid, 0);
  geo.addGroup(solid, n - solid, 1);
  smoothNormals(geo, CREASE);
  return geo;
}

/** What stands in for a model that is not there: a six-sided drum with a lit cap. @param {string} kind */
function drum(kind) {
  const side = new THREE.CylinderGeometry(0.42, 0.5, 0.8, 6, 1, true).toNonIndexed().getAttribute('position').array;
  const caps = [0.42, -0.42].map((y) => new THREE.CylinderGeometry(0.3, 0.3, 0.06, 6).translate(0, y, 0).toNonIndexed().getAttribute('position').array);
  const position = [...side, ...caps[0], ...caps[1]];
  const [body, latch] = BOX_COLORS[kind].map((c) => new THREE.Color(c).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace));
  const color = position.map((_, i) => 255 * (i < side.length ? body : latch)[/** @type {'r' | 'g' | 'b'} */ ('rgb'[i % 3])]);
  return bodyOf({ position, color, solid: side.length / 3 });
}

export class BoxView {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.glow = psxBasic({ vertexColors: true });
    const mats = [psxPhong({ vertexColors: true, baked: true, lamp: true, specular: 0x4a4e58, shininess: 26 }), this.glow];
    const beam = new THREE.CylinderGeometry(BEAM.r, BEAM.r, 1, 6, 1, true).translate(0, 0.5, 0);
    this.kinds = Object.fromEntries(Object.entries(BOX_LIGHTS).map(([kind, color]) => [kind, {
      geo: drum(kind), top: 0.45, light: psxBasic({ map: fade(), color, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }),
    }]));
    this.group = new THREE.Group();
    this.group.name = 'boxes';
    this.pool = Array.from({ length: BOX.max + BOX.cases }, () => {
      const body = new THREE.Mesh(this.kinds.parts.geo, mats);
      const ray = new THREE.Mesh(beam, this.kinds.parts.light);
      body.castShadow = true;
      body.frustumCulled = ray.frustumCulled = false;
      this.group.add(body, ray);
      return { body, ray };
    });
    parent.add(this.group);
    /** Settles when the models are in; a kind whose file is missing stays a drum. */
    this.ready = this.load();
  }

  /** Fetches the models and puts them in the place of the drums. @returns {Promise<void>} */
  async load() {
    const models = /** @type {Record<string, CaseData>} */ (await loadModels(Object.keys(this.kinds).map((kind) => `case_${kind}`)));
    for (const [kind, k] of Object.entries(this.kinds)) {
      const m = models[`case_${kind}`];
      if (!m) continue;
      k.geo.dispose();
      k.geo = bodyOf({ ...m, solid: m.groups[0].count });
      k.top = m.size[1] / 2;
    }
  }

  /** @param {import('./boxes.js').Boxes} boxes @param {{ x: number, z: number }} player */
  update({ list, time }, player) {
    this.glow.color.setScalar(1.25 + 0.25 * Math.sin(time * 3.2));
    this.pool.forEach(({ body, ray }, i) => {
      const b = list[i];
      const far = b ? Math.hypot(b.x - player.x, b.z - player.z) : Infinity;
      const show = far < FAR;
      body.visible = ray.visible = show;
      if (!show) return;
      const { geo, top, light } = this.kinds[b.kind];
      body.geometry = geo;
      ray.material = light;
      const left = b.place ? 1 : Math.min(1, BOX.life - b.age);
      // They stand larger than life, to be made out at 150 km/h, and clear of the road.
      const y = b.y + top * SIZE - BOX.stand + 0.18;
      body.position.set(b.x, y + 0.08 * Math.sin(b.age * 2.4), b.z);
      body.rotation.set(b.tip, b.yaw, 0, 'YXZ');
      body.scale.setScalar(SIZE * Math.max(0.01, left));
      const wide = Math.max(BEAM.thread, Math.min(1, far / BEAM.near));
      ray.position.set(b.x, y + top * SIZE * left, b.z);
      ray.scale.set(wide, (b.place ? BEAM.caseH : BEAM.h) * Math.max(0.01, left), wide);
    });
  }
}
