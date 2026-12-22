/**
 * Draws the cargo carrier helicopter from its pure state (carrier.js): tandem rotors, body,
 * sling with the hanging police car, four steel cables as one-pixel lines, a faint landing light
 * cone and a flashing lower beacon. No beam slot is used.
 */

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/mathx.js';
import { psxBasic, psxLine } from '../render/psx.js';
import { CARRIER } from './carrier.js';
import { meshOf } from './heli-view.js';

/** The three models required for the carrier helicopter. */
export const CARRIER_MODELS = ['heli_cargo', 'heli_cargo_rotor', 'heli_sling'];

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
const SLING_EYES = /** @type {const} */ ([
  [0.95, 2.42, 2.2],
  [-0.95, 2.42, 2.2],
  [-0.95, 2.42, -2.2],
  [0.95, 2.42, -2.2],
]);

const REEL_TIME = 3;
const CONE_RADIUS = 5;
const CONE_COLOR = 0xfff2d8;
const CONE_OPACITY = 0.16;
const CABLE_COLOR = 0x1c1f24;
const BEACON_SIZE = 0.5;
const BEACON_COLOR = 0xff3020;
const BEACON_ON = 0.12;
const BEACON_PERIOD = 0.9;

const _hook = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _lamp = new THREE.Vector3();
const _d = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);

/**
 * View for the pure `Carrier` flight state. Exposes `group` in world space containing the body,
 * hanging load, cables and landing light cone.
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
    /** @type {Map<any, THREE.Object3D | null>} */
    this.carMeshes = new Map();
    /** @type {THREE.Object3D | null} */
    this.carMesh = null;
    /** @type {any} */
    this.carKind = undefined;
    this.beaconTime = 0;

    /** @type {THREE.Group | null} */
    this.bodyGroup = null;
    /** @type {THREE.Mesh | null} */
    this.body = null;
    /** @type {THREE.Mesh | null} */
    this.frontRotor = null;
    /** @type {THREE.Mesh | null} */
    this.rearRotor = null;
    /** @type {THREE.Group | null} */
    this.loadGroup = null;
    /** @type {THREE.Mesh | null} */
    this.sling = null;
    /** @type {THREE.BufferAttribute | null} */
    this.cablePos = null;
    /** @type {THREE.LineSegments | null} */
    this.cables = null;
    /** @type {THREE.Mesh | null} */
    this.cone = null;
    /** @type {THREE.Mesh | null} */
    this.beacon = null;

    this.ok = Boolean(models) && CARRIER_MODELS.every((k) => Boolean(models[k]));
    if (!this.ok) return;

    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carrier-body';
    bodyGroup.rotation.order = 'YXZ';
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

    bodyGroup.add(body, frontRotor, rearRotor, beacon);

    const loadGroup = new THREE.Group();
    loadGroup.name = 'carrier-load';
    loadGroup.rotation.order = 'YXZ';
    const sling = meshOf(models.heli_sling);
    this.trackMesh(sling);
    loadGroup.add(sling);

    const cableGeo = new THREE.BufferGeometry();
    const cablePos = new THREE.BufferAttribute(new Float32Array(SLING_EYES.length * 6), 3);
    cablePos.setUsage(THREE.DynamicDrawUsage);
    cableGeo.setAttribute('position', cablePos);
    const cableMat = psxLine({ color: CABLE_COLOR });
    this.ownGeometries.push(cableGeo);
    this.ownMaterials.push(cableMat);
    const cables = new THREE.LineSegments(cableGeo, cableMat);
    cables.name = 'carrier-cables';
    cables.frustumCulled = false;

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
    this.loadGroup = loadGroup;
    this.sling = sling;
    this.cablePos = cablePos;
    this.cables = cables;
    this.cone = cone;
    this.beacon = beacon;

    this.group.add(bodyGroup, loadGroup, cables, cone);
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
   * Updates all transforms, rotor angles, cables, landing cone, beacon and car visibility.
   * @param {import('./carrier.js').Carrier} carrier
   * @param {number} dt
   */
  update(carrier, dt) {
    if (!this.ok || !this.bodyGroup || !this.frontRotor || !this.rearRotor || !this.loadGroup || !this.cables || !this.cablePos || !this.cone || !this.beacon) {
      return;
    }
    if (!carrier || carrier.state === 'gone') {
      this.group.visible = false;
      this.bodyGroup.visible = false;
      this.loadGroup.visible = false;
      this.cables.visible = false;
      this.cone.visible = false;
      this.beacon.visible = false;
      this.beaconTime = 0;
      return;
    }

    this.group.visible = true;
    this.bodyGroup.visible = true;
    this.loadGroup.visible = true;
    this.cables.visible = true;

    this.bodyGroup.position.set(carrier.x, carrier.y - HOOK[1], carrier.z);
    this.bodyGroup.rotation.set(carrier.pitch, carrier.yaw, carrier.roll);
    this.frontRotor.rotation.y = carrier.rotorAngle;
    this.rearRotor.rotation.y = -carrier.rotorAngle + Math.PI / 3;
    this.bodyGroup.updateMatrixWorld();

    _hook.set(HOOK[0], HOOK[1], HOOK[2]);
    this.bodyGroup.localToWorld(_hook);

    if (carrier.kind !== this.carKind) {
      if (this.carMesh) this.carMesh.visible = false;
      this.carKind = carrier.kind;
      let nextMesh = this.carMeshes.has(carrier.kind) ? this.carMeshes.get(carrier.kind) || null : null;
      if (!this.carMeshes.has(carrier.kind) && this.carMeshFor && carrier.kind !== null && carrier.kind !== undefined) {
        nextMesh = this.carMeshFor(carrier.kind) || null;
        this.carMeshes.set(carrier.kind, nextMesh);
        if (nextMesh) {
          nextMesh.visible = false;
          this.loadGroup.add(nextMesh);
        }
      }
      this.carMesh = nextMesh;
    }

    if (carrier.car.attached) {
      if (this.carMesh) this.carMesh.visible = true;
      this.loadGroup.position.set(carrier.car.x, carrier.car.y, carrier.car.z);
      this.loadGroup.rotation.set(carrier.car.pitch, carrier.car.yaw, 0);
    } else {
      if (this.carMesh) this.carMesh.visible = false;
      const u = clamp(carrier.outTimer / REEL_TIME, 0, 1);
      const rope = lerp(carrier.rope, CARRIER.hang, smoothstep(0, 1, u));
      const sinA = Math.sin(carrier.swingAngle);
      const cosA = Math.cos(carrier.swingAngle);
      const horiz = sinA * rope;
      this.loadGroup.position.set(
        _hook.x + Math.sin(carrier.yaw) * horiz,
        _hook.y - cosA * rope,
        _hook.z + Math.cos(carrier.yaw) * horiz,
      );
      this.loadGroup.rotation.set(carrier.swingAngle, carrier.yaw, 0);
    }
    this.loadGroup.updateMatrixWorld();

    const arr = /** @type {Float32Array} */ (this.cablePos.array);
    for (let i = 0; i < SLING_EYES.length; i++) {
      const e = SLING_EYES[i];
      _eye.set(e[0], e[1], e[2]);
      this.loadGroup.localToWorld(_eye);
      const o = i * 6;
      arr[o] = _hook.x;
      arr[o + 1] = _hook.y;
      arr[o + 2] = _hook.z;
      arr[o + 3] = _eye.x;
      arr[o + 4] = _eye.y;
      arr[o + 5] = _eye.z;
    }
    this.cablePos.needsUpdate = true;

    const showCone = carrier.state === 'inbound' || carrier.state === 'lowering';
    this.cone.visible = showCone;
    if (showCone) {
      _lamp.set(LAMP_MID[0], LAMP_MID[1], LAMP_MID[2]);
      this.bodyGroup.localToWorld(_lamp);
      const groundY = carrier.spot ? carrier.spot.y : 0;
      _d.set(carrier.car.x - _lamp.x, groundY - _lamp.y, carrier.car.z - _lamp.z);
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
    if (this.loadGroup) {
      for (const mesh of this.carMeshes.values()) {
        if (mesh) this.loadGroup.remove(mesh);
      }
    }
    this.carMeshes.clear();
    this.carMesh = null;
    this.carKind = undefined;
    this.ok = false;
  }
}
