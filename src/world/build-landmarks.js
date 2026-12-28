/**
 * Draws a map's landmark models (`landmarks.js`): one instanced mesh a model, a glow on their lamps
 * and the lighthouse's turning beam. A lamp is meant to be seen from far past the fog (the bridge's
 * red lights, the squid boats, the lighthouse), so at night the lamps and their glows are not fogged.
 */

import * as THREE from 'three';
import { meshOf } from '../police/heli-view.js';
import { psxBasic, psxFlare, psxLambert } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';

/** How far from the camera a landmark is drawn: inside the camera's far plane (3400 m). */
const DRAW = 3000;
/** Those with no light to be seen from afar are gone in the fog like any house. */
const NEAR = 1500;
const NEAR_ONLY = new Set(['oku_ryokan', 'oku_lodge', 'oku_shrine', 'oku_lookout', 'oku_dam', 'farm_market', 'kuro_containers', 'kuro_torii_road']);
/** Below this much lamp light (`look.lamp`) it is day: lamps are fogged, glows and the beam are off. */
const NIGHT = 0.3;

/**
 * The glows of each model, in its own frame: x, y, z, size (m, before `psxFlare` grows it with
 * distance) and color.
 * @type {Record<string, number[][]>}
 */
const GLOWS = {
  kuro_bridge_tower: [[-9.5, 57.6, 0, 1.3, 1, 0.12, 0.07], [9.5, 57.6, 0, 1.3, 1, 0.12, 0.07]],
  kuro_crane: [[0, 40.4, -3, 1.0, 1, 0.12, 0.07], [0, 28, 30, 1.6, 0.9, 0.85, 0.7], [0, 28, -9, 1.6, 0.9, 0.85, 0.7]],
  kuro_squid_boat: [[1, 5.3, 4, 1.8, 0.8, 0.95, 0.85], [-1, 5.3, 0, 1.8, 0.8, 0.95, 0.85], [1.1, 5.3, -5, 1.8, 0.8, 0.95, 0.85]],
  oku_ryokan: [[-3.6, 2.4, 9.8, 1.1, 1, 0.62, 0.28], [3.6, 2.4, 9.8, 1.1, 1, 0.62, 0.28]],
  oku_shrine: [[-4, 1.9, 11.2, 0.8, 1, 0.6, 0.28], [4, 1.9, 11.2, 0.8, 1, 0.6, 0.28], [-4, 1.9, 14.2, 0.8, 1, 0.6, 0.28], [4, 1.9, 14.2, 0.8, 1, 0.6, 0.28]],
  oku_lodge: [[0, 5, 8.6, 2.6, 0.9, 0.6, 0.3]],
  oku_station: [[0, 6, 8, 2.4, 0.9, 0.7, 0.4]],
  oku_dam: [[-13.5, 9, 1.7, 1.1, 0.9, 0.8, 0.6], [4.5, 9, 1.7, 1.1, 0.9, 0.8, 0.6], [13.5, 9, 1.7, 1.1, 0.9, 0.8, 0.6]],
  farm_elevator: [[17.4, 33.8, 3.7, 1.2, 1, 0.12, 0.07], [23.8, 33.8, -3.7, 1.2, 1, 0.12, 0.07], [-19.2, 26.9, 0, 1.0, 1, 0.12, 0.07]],
  farm_market: [[-12, 3.1, 5.4, 1.3, 1, 0.7, 0.35], [-4, 3.1, 5.4, 1.3, 1, 0.7, 0.35], [4, 3.1, 5.4, 1.3, 1, 0.7, 0.35], [12, 3.1, 5.4, 1.3, 1, 0.7, 0.35]],
  kuro_torii_road: [[-8.2, 0.4, 0, 0.9, 0.9, 0.5, 0.2], [8.2, 0.4, 0, 0.9, 0.9, 0.5, 0.2]],
};

/** The lighthouse's lamp: its height, the beam's reach and end radius, its pitch down, and the time of one turn. */
const BEAM = { model: 'kuro_lighthouse', y: 29.9, reach: 320, radius: 17, pitch: 0.035, turn: 8, glow: 3.4, color: [1, 0.94, 0.74] };

const _up = new THREE.Vector3(0, 1, 0);

/**
 * A model as two draw calls instead of one a material: its flat colors go into the vertices, the lamps last.
 * @param {import('./lots.js').ModelData} model
 */
export function plainMeshOf(model) {
  const { geometry, material } = meshOf(model);
  const mats = /** @type {(THREE.MeshLambertMaterial | THREE.MeshBasicMaterial)[]} */ (material);
  const lit = (/** @type {{ materialIndex?: number }} */ g) => Number(mats[g.materialIndex || 0] instanceof THREE.MeshBasicMaterial);
  const groups = [...geometry.groups].sort((a, b) => lit(a) - lit(b));
  const order = groups.flatMap((g) => Array.from({ length: g.count }, (_, i) => g.start + i));
  const geo = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const out = new Float32Array(order.length * a.itemSize);
    order.forEach((from, i) => {
      for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.array[from * a.itemSize + k];
    });
    geo.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(groups.flatMap((g) => Array.from({ length: g.count }, () => mats[g.materialIndex || 0].color.toArray()).flat()), 3));
  const solid = groups.reduce((n, g) => n + (lit(g) ? 0 : g.count), 0);
  if (solid) geo.addGroup(0, solid, 0);
  if (solid < order.length) geo.addGroup(solid, order.length - solid, 1);
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, [psxLambert({ vertexColors: true, baked: true, side: THREE.DoubleSide }), psxBasic({ vertexColors: true })]);
}

export class LandmarkView {
  /** @param {import('./landmarks.js').Landmark[]} list @param {Record<string, import('./lots.js').ModelData>} models */
  constructor(list, models) {
    this.group = new THREE.Group();
    this.group.name = 'landmarks';
    /** @type {{ mesh: THREE.InstancedMesh, at: import('./landmarks.js').Landmark[] }[]} */
    this.kinds = [];
    /** Lamp materials, fogged by day only. @type {THREE.MeshBasicMaterial[]} */
    this.lamps = [];
    this.night = true;
    this.angle = 0;
    const drawn = list.filter((l) => models[l.model]);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    /** @type {{ p: THREE.Vector3, size: number, c: number[], turns: boolean }[]} */
    const glows = [];
    for (const name of new Set(drawn.map((l) => l.model))) {
      const at = drawn.filter((l) => l.model === name);
      const src = plainMeshOf(models[name]);
      const mesh = new THREE.InstancedMesh(src.geometry, src.material, at.length);
      mesh.name = `landmark-${name}`;
      at.forEach((l, i) => {
        m.compose(new THREE.Vector3(l.x, l.y, l.z), q.setFromAxisAngle(_up, l.yaw), l.wide ? new THREE.Vector3(l.wide, 1, 1) : one);
        if (l.rise) m.multiply(new THREE.Matrix4().makeShear(l.rise, 0, 0, 0, 0, 0));
        mesh.setMatrixAt(i, m);
        for (const g of GLOWS[name] || []) glows.push({ p: new THREE.Vector3(g[0], g[1], g[2]).applyMatrix4(m), size: g[3], c: g.slice(4), turns: false });
        if (name === BEAM.model) glows.push({ p: new THREE.Vector3(l.x, l.y + BEAM.y, l.z), size: BEAM.glow, c: BEAM.color, turns: true });
      });
      mesh.computeBoundingSphere();
      for (const mat of /** @type {THREE.Material[]} */ (src.material)) {
        if (mat instanceof THREE.MeshBasicMaterial) {
          mat.fog = false;
          this.lamps.push(mat);
        }
      }
      this.kinds.push({ mesh, at });
      this.group.add(mesh);
    }
    this.glowSpots = glows;
    this.flares = this.makeFlares(glows);
    if (this.flares) this.group.add(this.flares);
    const house = drawn.find((l) => l.model === BEAM.model);
    /** @type {THREE.Mesh | null} */
    this.beam = null;
    if (house) {
      this.beam = makeBeam();
      this.beam.position.set(house.x, house.y + BEAM.y, house.z);
      this.group.add(this.beam);
    }
  }

  /** @param {{ p: THREE.Vector3, size: number, c: number[] }[]} glows */
  makeFlares(glows) {
    if (!glows.length) return null;
    const quad = new THREE.PlaneGeometry(1, 1);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(glows.length * 3), 3);
    quad.setAttribute('aDir', this.dir);
    const mesh = new THREE.InstancedMesh(quad, psxFlare(flareTexture(), DRAW), glows.length);
    const m = new THREE.Matrix4();
    glows.forEach((g, i) => {
      mesh.setMatrixAt(i, m.makeScale(g.size, g.size, g.size).setPosition(g.p));
      mesh.setColorAt(i, new THREE.Color(g.c[0], g.c[1], g.c[2]));
    });
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.name = 'landmark-glow';
    return mesh;
  }

  /** Turns the beam. @param {number} dt */
  step(dt) {
    this.angle = (this.angle + (dt * Math.PI * 2) / BEAM.turn) % (Math.PI * 2);
  }

  /** Per frame. @param {THREE.Vector3} eye @param {number} lamp 1 at night to 0 by day */
  update(eye, lamp) {
    for (const k of this.kinds) k.mesh.visible = k.at.some((l) => Math.hypot(l.x - eye.x, l.z - eye.z) < (NEAR_ONLY.has(l.model) ? NEAR : DRAW));
    const night = lamp > NIGHT;
    if (night !== this.night) {
      this.night = night;
      for (const mat of this.lamps) {
        mat.fog = !night;
        mat.needsUpdate = true;
      }
    }
    if (this.beam) {
      this.beam.visible = night && Math.hypot(this.beam.position.x - eye.x, this.beam.position.z - eye.z) < DRAW;
      this.beam.rotation.y = this.angle;
      /** @type {THREE.MeshBasicMaterial} */ (this.beam.material).opacity = 0.13 * lamp;
    }
    if (!this.flares) return;
    this.flares.visible = night;
    if (!night) return;
    // A plain lamp glows toward the camera; the lighthouse's flashes as its beam comes round.
    this.glowSpots.forEach((g, i) => {
      if (g.turns) this.dir.setXYZ(i, Math.sin(this.angle), 0, Math.cos(this.angle));
      else {
        const d = Math.hypot(eye.x - g.p.x, eye.y - g.p.y, eye.z - g.p.z) || 1;
        this.dir.setXYZ(i, (eye.x - g.p.x) / d, (eye.y - g.p.y) / d, (eye.z - g.p.z) / d);
      }
    });
    this.dir.needsUpdate = true;
  }
}

/** The beam: an open cone from the lamp along +z, bright at the lamp and gone at its end. */
function makeBeam() {
  const cone = new THREE.ConeGeometry(1, 1, 12, 6, true);
  cone.translate(0, -0.5, 0);
  cone.rotateX(-Math.PI / 2);
  cone.scale(BEAM.radius, BEAM.radius, BEAM.reach);
  const pos = cone.getAttribute('position');
  const shade = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.max(0, 1 - pos.getZ(i) / BEAM.reach) ** 1.6;
    shade.set([k, k, k], i * 3);
  }
  cone.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const beam = new THREE.Mesh(cone, psxBasic({
    color: 0xfff0c0, vertexColors: true, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  }));
  beam.rotation.order = 'YXZ';
  beam.rotation.x = BEAM.pitch;
  beam.name = 'lighthouse-beam';
  beam.frustumCulled = false;
  return beam;
}
