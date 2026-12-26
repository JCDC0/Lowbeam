/**
 * Draws the boxes of `boxes.js`: the Blender model of each kind (`tools/blender/loot_cases.py`), turning, and a thin light over it that is seen
 * from down the road, and a flare on it. One that is taken leaps up over the hood and goes off in light, since the player's own car hides the box
 * it drives into. A model carries its worn edges and dark recesses as vertex colors, and the light its lamps throw on it as `spill`.
 */

import * as THREE from 'three';
import { smoothNormals } from '../render/builder.js';
import { psxBasic, psxFlare, psxPhong } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';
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
const SIZE = 1.9;
/** The light: it stands on the body and is thin close by, or it would hide what it marks; from `near` meters on it is as wide on the screen at any distance, up to `wide`. */
const BEAM = { r: 0.2, h: 18, caseH: 36, near: 16, thread: 0.5, wide: 12 };
/** The flare round a box, meters, and the leap of one that is taken: seconds, how high, how far before the car, and how large the flash at its end is. */
const FLARE = 5;
const LEAP = { time: 0.6, up: 3.1, on: 3.5, flash: 11 };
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
      geo: drum(kind), top: 0.45, light: psxBasic({ map: fade(), color, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }),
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
    const n = this.pool.length + 1;
    const quad = new THREE.PlaneGeometry(1, 1);
    this.toward = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aDir', this.toward);
    this.flares = new THREE.InstancedMesh(quad, psxFlare(flareTexture(), FAR), n);
    this.flares.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flares.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.flares.frustumCulled = false;
    this.tints = Object.fromEntries(Object.entries(BOX_LIGHTS).map(([kind, color]) => [kind, new THREE.Color(color)]));
    this.leap = { body: new THREE.Mesh(this.kinds.parts.geo, mats), kind: '', age: Infinity };
    this.leap.body.frustumCulled = false;
    this.group.add(this.flares, this.leap.body);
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

  /** The player drove through a box. @param {string} kind */
  take(kind) {
    Object.assign(this.leap, { kind, age: 0 });
  }

  /** @param {number} i @param {string} kind @param {number} x @param {number} y @param {number} z @param {number} size @param {number} power @param {{ x: number, z: number }} player */
  flare(i, kind, x, y, z, size, power, player) {
    const m = this.flares.instanceMatrix.array;
    m.fill(0, i * 16, i * 16 + 16);
    m[i * 16] = m[i * 16 + 5] = m[i * 16 + 10] = size;
    m[i * 16 + 12] = x;
    m[i * 16 + 13] = y;
    m[i * 16 + 14] = z;
    m[i * 16 + 15] = 1;
    const d = Math.hypot(player.x - x, player.z - z) || 1;
    this.toward.setXYZ(i, (player.x - x) / d, 0, (player.z - z) / d);
    const c = this.tints[kind];
    /** @type {THREE.InstancedBufferAttribute} */ (this.flares.instanceColor).setXYZ(i, c.r * power, c.g * power, c.b * power);
  }

  /** The box that was just taken, over the hood of the car. @param {number} dt @param {{ x: number, y: number, z: number, yaw: number }} s */
  stepLeap(dt, s) {
    const { leap } = this;
    leap.age += dt;
    const t = leap.age / LEAP.time;
    leap.body.visible = t < 1;
    if (t >= 1) return this.flare(this.pool.length, 'parts', 0, -500, 0, 0, 0, s);
    const up = 1 - (1 - t) ** 3;
    const [x, y, z] = [s.x + Math.sin(s.yaw) * LEAP.on * up, s.y + 0.9 + LEAP.up * up, s.z + Math.cos(s.yaw) * LEAP.on * up];
    const size = t < 0.7 ? 1 : (1 - t) / 0.3;
    leap.body.geometry = this.kinds[leap.kind].geo;
    leap.body.position.set(x, y, z);
    leap.body.rotation.set(t * 5, s.yaw + t * 9, 0, 'YXZ');
    leap.body.scale.setScalar(SIZE * 0.75 * Math.max(0.01, size));
    this.flare(this.pool.length, leap.kind, x, y, z, t < 0.6 ? FLARE : LEAP.flash * Math.sin(((t - 0.6) / 0.4) * Math.PI), 1.6, s);
  }

  /** @param {import('./boxes.js').Boxes} boxes @param {{ x: number, y: number, z: number, yaw: number }} player @param {number} dt */
  update({ list, time }, player, dt) {
    this.glow.color.setScalar(1.25 + 0.25 * Math.sin(time * 3.2));
    this.pool.forEach(({ body, ray }, i) => {
      const b = list[i];
      const far = b ? Math.hypot(b.x - player.x, b.z - player.z) : Infinity;
      const show = far < FAR;
      body.visible = ray.visible = show;
      if (!show) return this.flare(i, 'parts', 0, -500, 0, 0, 0, player);
      const { geo, top, light } = this.kinds[b.kind];
      body.geometry = geo;
      ray.material = light;
      const left = b.place ? 1 : Math.min(1, BOX.life - b.age);
      // They stand larger than life, to be made out at 150 km/h, and clear of the road.
      const y = b.y + top * SIZE - BOX.stand + 0.18;
      body.position.set(b.x, y + 0.08 * Math.sin(b.age * 2.4), b.z);
      body.rotation.set(b.tip, b.yaw, 0, 'YXZ');
      body.scale.setScalar(SIZE * Math.max(0.01, left));
      const wide = Math.max(BEAM.thread, Math.min(BEAM.wide, far / BEAM.near));
      ray.position.set(b.x, y + top * SIZE * left, b.z);
      ray.scale.set(wide, (b.place ? BEAM.caseH : BEAM.h) * Math.max(0.01, left), wide);
      this.flare(i, b.kind, b.x, y, b.z, FLARE * left, 0.75 + 0.25 * Math.sin(time * 3.2), player);
    });
    this.stepLeap(dt, player);
    this.flares.instanceMatrix.needsUpdate = this.toward.needsUpdate = true;
    /** @type {THREE.InstancedBufferAttribute} */ (this.flares.instanceColor).needsUpdate = true;
  }
}
