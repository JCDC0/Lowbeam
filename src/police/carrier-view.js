/**
 * Draws the police transport helicopter from its pure state (carrier.js): body and tandem rotors in the livery of
 * its heat, the cradle under the belly, the cars in it and those that fall, a faint landing light cone and a
 * flashing lower beacon. No beam slot is used.
 */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { CARRIER } from './carrier.js';
import { meshOf } from './heli-view.js';

/** The models required for the carrier helicopter. */
export const CARRIER_MODELS = ['heli_cargo', 'heli_cargo_rotor'];

/** The body is drawn this much larger than its model, so that four cars look carried and not stuck on. */
const SCALE = 1.25;
/** White and blue at heat 3, dark blue at 4, black and red at 5. @type {Record<number, Record<string, number>>} */
const LIVERIES = {
  3: { body: 0xe8ecef, band: 0x1d4fa6 },
  4: { body: 0x23365c, band: 0xe8ecef },
  5: { body: 0x1b1d22, band: 0xb3201c },
};

const MAST_FRONT = /** @type {const} */ ([0, 4.62, 5.3]);
const MAST_REAR = /** @type {const} */ ([0, 5.86, -5.5]);
const HOOK = /** @type {const} */ ([0, 0.85, 0]);
const LAMP_LEFT = /** @type {const} */ ([0.55, 0.76, 5.9]);
const LAMP_RIGHT = /** @type {const} */ ([-0.55, 0.76, 5.9]);
const LAMP_MID = /** @type {const} */ ([
  (LAMP_LEFT[0] + LAMP_RIGHT[0]) * 0.5,
  (LAMP_LEFT[1] + LAMP_RIGHT[1]) * 0.5,
  (LAMP_LEFT[2] + LAMP_RIGHT[2]) * 0.5,
]);
const BEACON = /** @type {const} */ ([0, 0.62, -2.6]);
/** Most boxes the cradle has: two beams, an arm for each row and two clamps for each car. */
const CRADLE_BOXES = 2 + 2 + 8;
const CRADLE_COLOR = 0xd8a520;
const CONE_RADIUS = 5;
const CONE_COLOR = 0xfff2d8;
const CONE_OPACITY = 0.16;
const BEACON_SIZE = 0.5;
const BEACON_COLOR = 0xff3020;
const BEACON_ON = 0.12;
const BEACON_PERIOD = 0.9;

const _m = new THREE.Matrix4();
const _lamp = new THREE.Vector3();
const _d = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);

/**
 * View for the pure `Carrier` flight state. Exposes `group` in world space.
 */
export class CarrierView {
  /**
   * @param {Record<string, import('../world/lots.js').ModelData>} models
   * @param {(kindId: any) => THREE.Object3D | null} [carMeshFor]
   */
  constructor(models, carMeshFor) {
    this.group = new THREE.Group();
    this.group.name = 'police-carrier';
    this.group.visible = false;
    this.carMeshFor = carMeshFor || null;
    /** @type {THREE.BufferGeometry[]} */
    this.ownGeometries = [];
    /** @type {THREE.Material[]} */
    this.ownMaterials = [];
    /** The cars of each kind, as many as one load had. @type {Map<string, THREE.Object3D[]>} */
    this.carMeshes = new Map();
    /** @type {any} */
    this.shownCars = null;
    this.beaconTime = 0;

    /** @type {THREE.Group | null} */
    this.bodyGroup = null;
    /** @type {THREE.Mesh | null} */
    this.body = null;
    /** @type {THREE.Mesh | null} */
    this.frontRotor = null;
    /** @type {THREE.Mesh | null} */
    this.rearRotor = null;
    /** @type {THREE.InstancedMesh | null} */
    this.cradle = null;
    /** @type {THREE.Mesh | null} */
    this.cone = null;
    /** @type {THREE.Mesh | null} */
    this.beacon = null;

    this.ok = Boolean(models) && CARRIER_MODELS.every((k) => Boolean(models[k]));
    if (!this.ok) return;

    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carrier-body';
    bodyGroup.rotation.order = 'YXZ';
    // The group's origin is the belly, where the model has its hook.
    const hull = new THREE.Group();
    hull.scale.setScalar(SCALE);
    hull.position.y = -HOOK[1] * SCALE;
    bodyGroup.add(hull);
    /** @type {string[]} */
    this.bodyParts = models.heli_cargo.materials.map((m) => m.name);
    const body = meshOf(models.heli_cargo);
    this.trackMesh(body);
    const frontRotor = meshOf(models.heli_cargo_rotor);
    this.trackMesh(frontRotor);
    const rearRotor = new THREE.Mesh(frontRotor.geometry, frontRotor.material);
    frontRotor.position.set(MAST_FRONT[0], MAST_FRONT[1], MAST_FRONT[2]);
    rearRotor.position.set(MAST_REAR[0], MAST_REAR[1], MAST_REAR[2]);

    const beaconGeo = new THREE.BoxGeometry(BEACON_SIZE, BEACON_SIZE, BEACON_SIZE);
    const beaconMat = psxBasic({ color: BEACON_COLOR });
    this.ownGeometries.push(beaconGeo);
    this.ownMaterials.push(beaconMat);
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.name = 'carrier-beacon';
    beacon.position.set(BEACON[0], BEACON[1], BEACON[2]);
    beacon.visible = false;

    hull.add(body, frontRotor, rearRotor, beacon);

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const boxMat = psxLambert({ color: CRADLE_COLOR });
    this.ownGeometries.push(boxGeo);
    this.ownMaterials.push(boxMat);
    const cradle = new THREE.InstancedMesh(boxGeo, boxMat, CRADLE_BOXES);
    cradle.name = 'carrier-cradle';
    cradle.frustumCulled = false;
    bodyGroup.add(cradle);

    const coneGeo = new THREE.ConeGeometry(1, 1, 16, 4, true);
    coneGeo.translate(0, -0.5, 0);
    const pos = coneGeo.getAttribute('position');
    const shade = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = Math.max(0, 1 + pos.getY(i) * 1.25) ** 2;
      shade[i * 3] = k;
      shade[i * 3 + 1] = k;
      shade[i * 3 + 2] = k;
    }
    coneGeo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    const coneMat = psxBasic({
      color: CONE_COLOR,
      vertexColors: true,
      transparent: true,
      opacity: CONE_OPACITY,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownGeometries.push(coneGeo);
    this.ownMaterials.push(coneMat);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.name = 'carrier-light-cone';
    cone.frustumCulled = false;
    cone.visible = false;

    this.bodyGroup = bodyGroup;
    this.body = body;
    this.frontRotor = frontRotor;
    this.rearRotor = rearRotor;
    this.cradle = cradle;
    this.cone = cone;
    this.beacon = beacon;

    this.group.add(bodyGroup, cone);
  }

  /** The livery, the cradle and the car meshes for a new load. @param {import('./carrier.js').Carrier} carrier */
  dress(carrier) {
    this.shownCars = carrier.cars;
    const paint = LIVERIES[carrier.level] ?? LIVERIES[3];
    const mats = /** @type {any[]} */ (this.body?.material ?? []);
    this.bodyParts.forEach((name, i) => {
      if (name in paint) mats[i]?.color?.setHex(paint[name]);
    });
    const cradle = /** @type {THREE.InstancedMesh} */ (this.cradle);
    let n = 0;
    const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d) => {
      cradle.setMatrixAt(n++, _m.makeScale(w, h, d).setPosition(x, y, z));
    };
    const { cars } = carrier;
    const reach = Math.max(1.5, ...cars.map((c) => Math.abs(c.along) + 1.4));
    for (const x of [-0.55, 0.55]) box(x, -0.3, 0, 0.22, 0.3, reach * 2);
    for (const row of new Set(cars.map((c) => c.along))) box(0, -0.52, row, 3.6, 0.2, 0.3);
    for (const c of cars) {
      for (const dz of [-0.9, 0.9]) box(c.side, -0.62 - (CARRIER.under - 0.62) / 2, c.along + dz, 1.3, CARRIER.under - 0.62, 0.16);
    }
    cradle.count = n;
    cradle.instanceMatrix.needsUpdate = true;
  }

  /** The `n`th car of a kind, made when it is first carried. @param {string} kind @param {number} n */
  carOf(kind, n) {
    let list = this.carMeshes.get(kind);
    if (!list) this.carMeshes.set(kind, (list = []));
    while (list.length <= n) {
      const mesh = list.length ? list[0].clone() : this.carMeshFor?.(kind);
      if (!mesh) return null;
      mesh.visible = false;
      mesh.rotation.order = 'YXZ';
      list.push(mesh);
      this.group.add(mesh);
    }
    return list[n];
  }

  /**
   * Records a mesh's geometry and materials for disposal.
   * @param {THREE.Mesh} mesh
   */
  trackMesh(mesh) {
    this.ownGeometries.push(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      for (const mat of mesh.material) this.ownMaterials.push(mat);
    } else {
      this.ownMaterials.push(mesh.material);
    }
  }

  /**
   * Updates all transforms, rotor angles, landing cone, beacon and cars.
   * @param {import('./carrier.js').Carrier} carrier
   * @param {number} dt
   */
  update(carrier, dt) {
    if (!this.ok || !this.bodyGroup || !this.frontRotor || !this.rearRotor || !this.cradle || !this.cone || !this.beacon) {
      return;
    }
    if (!carrier || carrier.state === 'gone') {
      this.group.visible = false;
      this.bodyGroup.visible = false;
      this.cone.visible = false;
      this.beacon.visible = false;
      this.beaconTime = 0;
      return;
    }

    this.group.visible = true;
    this.bodyGroup.visible = true;
    if (carrier.cars !== this.shownCars) this.dress(carrier);

    this.bodyGroup.position.set(carrier.x, carrier.y, carrier.z);
    this.bodyGroup.rotation.set(carrier.pitch, carrier.yaw, carrier.roll);
    this.frontRotor.rotation.y = carrier.rotorAngle;
    this.rearRotor.rotation.y = -carrier.rotorAngle + Math.PI / 3;
    this.bodyGroup.updateMatrixWorld();

    for (const list of this.carMeshes.values()) for (const mesh of list) mesh.visible = false;
    /** @type {Record<string, number>} */
    const used = {};
    for (const c of carrier.cars) {
      const mesh = this.carOf(c.kind, used[c.kind] ?? 0);
      used[c.kind] = (used[c.kind] ?? 0) + 1;
      if (!mesh || c.state === 'down') continue;
      mesh.visible = true;
      mesh.position.set(c.x, c.y, c.z);
      mesh.rotation.set(c.pitch, c.yaw, 0);
    }

    const showCone = carrier.state === 'inbound' || carrier.state === 'lowering';
    this.cone.visible = showCone;
    if (showCone) {
      _lamp.set(LAMP_MID[0], LAMP_MID[1], LAMP_MID[2]);
      this.frontRotor.parent?.localToWorld(_lamp);
      const groundY = carrier.spot ? carrier.spot.y : 0;
      _d.set(carrier.x - _lamp.x, groundY - _lamp.y, carrier.z - _lamp.z);
      const len = _d.length();
      _d.divideScalar(Math.max(len, 1e-3));
      this.cone.position.copy(_lamp);
      this.cone.quaternion.setFromUnitVectors(_down, _d);
      this.cone.scale.set(CONE_RADIUS, len, CONE_RADIUS);
      this.cone.updateMatrixWorld();
    }

    if (dt > 0) this.beaconTime = (this.beaconTime + dt) % BEACON_PERIOD;
    this.beacon.visible = this.beaconTime < BEACON_ON;
  }

  /** Disposes every geometry and material created by this view. */
  dispose() {
    for (const geo of this.ownGeometries) geo.dispose();
    for (const mat of this.ownMaterials) mat.dispose();
    this.ownGeometries.length = 0;
    this.ownMaterials.length = 0;
    for (const list of this.carMeshes.values()) for (const mesh of list) this.group.remove(mesh);
    this.carMeshes.clear();
    this.shownCars = null;
    this.ok = false;
  }
}
