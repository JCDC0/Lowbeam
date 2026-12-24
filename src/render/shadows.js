/**
 * The shadows of the player's headlights (`setBeams`), and those of the sun and the moon: two maps round the player, a sharp one near and a wide one farther out, both by the
 * world's one key light. The second is a light of its own that shines nothing (`far`), since three.js keeps a map a light;
 * psx.js reads the two as one (`sunShadow`). On the Tab map both spread over what its camera sees.
 */

import * as THREE from 'three';

/** Half the side of each map in meters while driving, and its pixels a side. */
const NEAR = { half: 38, size: 2048 };
const FAR = { half: 240, size: 4096 };
/** The headlights' map: its pixels a side, how far off a surface it looks (meters at one meter, `beamShadow`), and how much wider than one lamp's cone it is, for the two of them. */
const BEAM = { size: 1024, bias: 0.05, normalBias: 0.03, wider: 0.06 };
/** The light stands this far off the middle while driving: the tallest tower still throws its shadow in from there, and no wood beyond it is drawn. */
const OFF = 260;
/** The same on the map screen, whose maps are wide and lie over whole mountains. */
const OFF_MAP = 1100;
/** The maps turn with the light once it has moved this many radians: a tower's shadow then creeps on by a centimeter or two, not in jumps. */
const TURN = 0.0003;
/**
 * The wide map is the dear one: while driving it holds only what stands still (`movers` are left out, their shadows are the near map's) and is
 * drawn again once its middle has moved by this share of its half, or the light has turned by this many radians. On the map screen it is drawn every so many frames.
 */
const MOVED = 0.07;
const STALE = 0.004;
const EVERY = 3;

const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The middle of a map moved to whole pixels of it, in the plane across the light, so that a shadow's edge stands still while the player drives.
 * @param {THREE.Vector3} mid changed in place @param {THREE.Vector3} dir toward the light @param {number} half @param {number} size
 */
export function snapToTexels(mid, dir, half, size) {
  const texel = (half * 2) / size;
  _x.crossVectors(UP, dir).normalize();
  _y.crossVectors(dir, _x);
  const [a, b, c] = [mid.dot(_x), mid.dot(_y), mid.dot(dir)];
  return mid.set(0, 0, 0).addScaledVector(_x, Math.round(a / texel) * texel).addScaledVector(_y, Math.round(b / texel) * texel).addScaledVector(dir, c);
}

/** @param {THREE.DirectionalLight} light @param {number} size @param {number} bias meters @param {number} normalBias meters */
function setUp(light, size, bias, normalBias) {
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  light.shadow.bias = -bias / (OFF * 2);
  light.userData.bias = bias;
  light.shadow.normalBias = normalBias;
  light.shadow.autoUpdate = false;
  light.shadow.camera.near = 1;
  light.shadow.camera.far = OFF * 2;
}

/** @param {Iterable<THREE.Object3D>} roots @param {boolean} on */
function letCast(roots, on) {
  for (const r of roots) r.traverse((/** @type {any} */ o) => { if (o.userData.casts) o.castShadow = on; });
}

export class SunShadows {
  /** @param {THREE.Scene} scene @param {THREE.DirectionalLight} key the world's sun and moon */
  constructor(scene, key) {
    this.key = key;
    this.far = new THREE.DirectionalLight(0x000000, 0);
    scene.add(this.far, this.far.target);
    setUp(key, NEAR.size, 0.03, 0.04);
    setUp(this.far, FAR.size, 0.1, 0.22);
    /** Told which map is about to be drawn, true for the wide one: the world shows it other shapes of the trees. @type {(wide: boolean) => void} */
    this.onMap = () => {};
    // three.js asks for a map's matrices right before it draws it, and only then.
    for (const light of [key, this.far]) {
      const shadow = light.shadow;
      const matrices = shadow.updateMatrices.bind(shadow);
      shadow.updateMatrices = (/** @type {any} */ l) => {
        const wide = light === this.far;
        letCast(this.movers, !wide || this.reach > 0);
        this.onMap(wide);
        matrices(l);
      };
    }
    /** What moves: the traffic and the player's car. @type {Set<THREE.Object3D>} */
    this.movers = new Set();
    this.reach = 0;
    /** The headlight that keeps the map of both. @type {THREE.SpotLight | null} */
    this.lamp = null;
    this.dir = new THREE.Vector3(0, 1, 0);
    this.farDir = new THREE.Vector3(0, -1, 0);
    this.frame = 0;
    this.farMid = new THREE.Vector3(Infinity, 0, 0);
    this.farHalf = 0;
  }

  /** Whether there are any: a scene without costs nothing. @param {boolean} on */
  set on(on) {
    this.key.castShadow = this.far.castShadow = on;
    if (this.lamp) this.lamp.castShadow = on;
  }

  get on() {
    return this.key.castShadow;
  }

  /**
   * The player's headlights throw shadows: one map for the pair, seen from between them (`beamShadow` in psx.js), so that a post throws one clean shadow and not two pale ones.
   * @param {THREE.SpotLight[] | null} lights @param {THREE.Object3D} [own] the car they sit in, which would stand in their way
   */
  setBeams(lights, own) {
    this.lamp = lights?.[0] ?? null;
    if (!this.lamp || !lights || !own) return;
    const lamp = this.lamp;
    const { shadow } = lamp;
    lamp.castShadow = this.on;
    shadow.mapSize.set(BEAM.size, BEAM.size);
    shadow.normalBias = BEAM.normalBias;
    shadow.autoUpdate = false;
    const near = shadow.camera.near;
    const far = lamp.distance;
    shadow.bias = (-BEAM.bias * near * far) / (far - near);
    const eye = Object.assign(new THREE.Object3D(), { angle: lamp.angle + BEAM.wider, distance: far, target: new THREE.Object3D() });
    for (const l of lights) {
      eye.position.addScaledVector(l.position, 1 / lights.length);
      eye.target.position.addScaledVector(l.target.position, 1 / lights.length);
    }
    own.add(eye, eye.target);
    const matrices = shadow.updateMatrices.bind(shadow);
    shadow.updateMatrices = () => {
      letCast(this.movers, true);
      letCast([own], false);
      this.onMap(false);
      matrices(/** @type {any} */ (eye));
    };
  }

  /** @param {THREE.DirectionalLight} light @param {THREE.Vector3} mid @param {number} half @param {number} size */
  place(light, mid, half, size) {
    snapToTexels(mid, this.dir, half, size);
    light.target.position.copy(mid);
    const off = this.reach ? OFF_MAP : OFF;
    light.position.copy(mid).addScaledVector(this.dir, off);
    light.target.updateMatrixWorld();
    light.updateMatrixWorld();
    const cam = light.shadow.camera;
    if (cam.right !== half || cam.far !== off * 2) {
      cam.far = off * 2;
      light.shadow.bias = -light.userData.bias / cam.far;
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.updateProjectionMatrix();
    }
    light.shadow.needsUpdate = true;
  }

  /**
   * Per frame, before the world is drawn.
   * @param {THREE.Camera} camera @param {readonly number[]} toLight unit vector @param {number} y the ground's height there
   * @param {number} reach meters the map screen's camera sees round its middle, 0 for any other camera
   */
  update(camera, toLight, y, reach) {
    this.reach = reach;
    if (this.lamp) this.lamp.shadow.needsUpdate = this.lamp.intensity > 0;
    _dir.set(toLight[0], toLight[1], toLight[2]);
    if (_dir.angleTo(this.dir) > TURN) this.dir.copy(_dir);
    this.frame++;
    const p = camera.position;
    camera.getWorldDirection(_dir).setY(0);
    if (_dir.lengthSq() > 1e-6) _dir.normalize();
    const nearHalf = reach ? reach * 0.5 : NEAR.half;
    const farHalf = reach || FAR.half;
    _mid.set(p.x, y, p.z);
    if (!reach) _mid.addScaledVector(_dir, nearHalf * 0.55);
    this.place(this.key, _mid, nearHalf, NEAR.size);
    _mid.set(p.x, y, p.z);
    if (!reach) _mid.addScaledVector(_dir, farHalf * 0.55);
    const keep = reach ? this.frame % EVERY : this.dir.angleTo(this.farDir) < STALE;
    if (keep && farHalf === this.farHalf && _mid.distanceTo(this.farMid) < farHalf * MOVED) return;
    this.farMid.copy(_mid);
    this.farDir.copy(this.dir);
    this.farHalf = farHalf;
    this.place(this.far, _mid, farHalf, FAR.size);
  }
}

/** Marks everything under `obj` as throwing and taking shadows; what glows or is see-through throws none. @param {THREE.Object3D} obj @param {boolean} [cast] */
export function shade(obj, cast = true) {
  obj.traverse((/** @type {any} */ o) => {
    if (!o.isMesh) return;
    const mats = [o.material].flat();
    o.receiveShadow = true;
    o.castShadow = o.userData.casts = cast && mats.some((m) => m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !mats.every((m) => m.transparent);
  });
}
