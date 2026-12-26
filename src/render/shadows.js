/**
 * The shadows of the player's headlights (`setBeams`), and those of the sun and the moon: two maps round the player, a sharp one near and a wide one farther out, both by the
 * world's one key light. The second is a light of its own that shines nothing (`far`), since three.js keeps a map a light;
 * psx.js reads the two as one (`sunShadow`). On the Tab map both spread over what its camera sees.
 *
 * The wide map rolls (`shadow-tiles.js`). Drawn whole, three times a second at speed, it is a jolt in the woods: up to 25 ms on an idle RTX 4060, up to 180 on a busy one.
 */

import * as THREE from 'three';
import { TILES, TileRing } from './shadow-tiles.js';
import { psxUniforms } from './psx.js';

/** Half the side of each map in meters while driving, and its pixels a side. */
const NEAR = { half: 38, size: 2048 };
const FAR = { half: 224, size: 4096 };
/** The headlights' map: its pixels a side, how far off a surface it looks (meters at one meter, `beamShadow`), how much wider than one lamp's cone it is, for the two of them, and how far under the light it looks from. */
const BEAM = { low: 1.35, size: 1024, bias: 0.05, normalBias: 0.03, wider: 0.06 };
/** The light stands this far off the middle while driving: the tallest tower still throws its shadow in from there, and no wood beyond it is drawn. */
const OFF = 260;
/** The same on the map screen, whose maps are wide and lie over whole mountains. */
const OFF_MAP = 1100;
/** The maps turn with the light once it has moved this many radians: a tower's shadow then creeps on by a centimeter or two, not in jumps. */
const TURN = 0.0003;
/**
 * The wide map holds only what stands still while driving (`movers` are left out, their shadows are the near map's), so a tile once drawn is good
 * until the light has turned by `STALE` radians. Then a second sheet is drawn in the background, `ROLL.turn` tiles a frame, and takes the first one's
 * place when it is whole. `ROLL.move` tiles a frame follow the car; with `ROLL.jump` missing it is somewhere else, and all are drawn at once.
 * The light stands `ROLL.off` meters off the middle of the world, so that depth means the same in every tile.
 */
const STALE = 0.008;
const ROLL = { move: 4, turn: 3, jump: 96, off: 7500 };
/** When the moon takes over from the sun the light comes from the other side at once: its shadows go and come back within this many frames, and the new sheet is drawn meanwhile. */
const FLIP = { angle: 0.3, fade: 30 };
/** On the map screen it is drawn whole, every so many frames, or once its middle has moved by this share of its half. */
const EVERY = 3;
const MOVED = 0.07;

const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** One sheet of the wide map: its target, the light it was drawn by, the plane across that light, and which tiles of it are drawn. */
class Sheet {
  constructor() {
    const depth = new THREE.DepthTexture(FAR.size, FAR.size, THREE.UnsignedIntType);
    depth.format = THREE.DepthFormat;
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    depth.wrapS = depth.wrapT = THREE.RepeatWrapping;
    // The color is never read, and one channel of it is the least there is.
    this.map = new THREE.WebGLRenderTarget(FAR.size, FAR.size, { format: THREE.RedFormat, depthTexture: depth, generateMipmaps: false });
    this.dir = new THREE.Vector3();
    this.x = new THREE.Vector3();
    this.y = new THREE.Vector3();
    this.ring = new TileRing();
  }

  /** Starts the sheet over for another light. @param {THREE.Vector3} dir */
  turn(dir) {
    this.dir.copy(dir);
    this.x.crossVectors(UP, dir).normalize();
    this.y.crossVectors(dir, this.x);
    this.ring.clear();
  }
}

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
    setUp(key, NEAR.size, 0.03, 0.12);
    setUp(this.far, FAR.size, 0.1, 0.22);
    /** Told which map is about to be drawn, true for the wide one: the world shows it other shapes of the trees. @type {(wide: boolean) => void} */
    this.onMap = () => {};
    // three.js asks for a map's matrices right before it draws it, and only then.
    for (const light of [key, this.far]) {
      const shadow = light.shadow;
      const matrices = shadow.updateMatrices.bind(shadow);
      if (light === this.far) this.placeWide = matrices;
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
    this.frame = 0;
    this.farMid = new THREE.Vector3(Infinity, 0, 0);
    this.farHalf = 0;
    /** The middle of the wide map while driving. */
    this.wideMid = new THREE.Vector3();
    /** The sheet in use, and the one being drawn or waiting. @type {Sheet[]} */
    this.sheets = [];
    this.turning = false;
    /** How dark the wide map's shadows are, 0 to 1. */
    this.dark = 1;
    /** Where the next stretch goes in the map, as shares of its side. */
    this.viewport = new THREE.Vector4(0, 0, 1, 1);
    this.far.shadow.getViewport = () => this.viewport;
    // three.js draws every map whole and once. The wide one is drawn here instead, right after the others.
    scene.onBeforeRender = (/** @type {any} */ renderer) => {
      scene.onBeforeRender = () => {};
      const maps = renderer.shadowMap;
      const draw = maps.render;
      maps.render = (/** @type {any[]} */ lights, /** @type {any} */ what, /** @type {any} */ camera) => {
        draw.call(maps, lights, what, camera);
        if (!lights.includes(this.far)) return;
        if (!this.reach) this.roll(() => draw.call(maps, [this.far], what, camera));
        // What the wide map hid would be missing from the next picture: three.js lists what is seen before it draws the maps.
        this.onMap(false);
      };
    };
  }

  /** Draws what the wide map lacks. @param {() => void} draw draws the far light's map as it is set up */
  roll(draw) {
    if (!this.sheets.length) this.sheets.push(new Sheet(), new Sheet());
    let [now, next] = this.sheets;
    const center = (/** @type {Sheet} */ s) => s.ring.center(this.wideMid.dot(s.x), this.wideMid.dot(s.y));
    if (now.dir.lengthSq() === 0) now.turn(this.dir);
    center(now);
    const lacks = now.ring.missing();
    if (lacks >= ROLL.jump) {
      if (now.dir.angleTo(this.dir) > 0) now.turn(this.dir);
      this.turning = false;
      center(now);
      now.ring.clear();
      for (const rect of now.ring.whole()) {
        now.ring.hold(rect);
        this.tile(now, rect, draw);
      }
    } else if (lacks) this.tile(now, /** @type {import('./shadow-tiles.js').TileRect} */ (now.ring.next(ROLL.move)), draw);
    if (!this.turning && this.dir.angleTo(now.dir) > STALE) {
      next.turn(this.dir);
      this.turning = true;
    }
    if (this.turning) {
      center(next);
      const rect = next.ring.next(ROLL.turn);
      if (rect) this.tile(next, rect, draw);
      else {
        this.sheets = [next, now];
        now = next;
        this.turning = false;
      }
    }
    // What the shader reads: the plane as a square round the car, and where in the ring its corner lies.
    const [a, b] = [this.wideMid.dot(now.x) - FAR.half, this.wideMid.dot(now.y) - FAR.half];
    const around = TILES.side * TILES.size;
    this.look(now, a, b, FAR.half * 2, FAR.half * 2);
    this.placeWide(/** @type {any} */ (this.far));
    this.far.shadow.map = now.map;
    this.dark = now.dir.angleTo(this.dir) > FLIP.angle ? 0 : Math.min(1, this.dark + 1 / FLIP.fade);
    psxUniforms.uWideMap.value.set(a / around - Math.floor(a / around), b / around - Math.floor(b / around), (FAR.half * 2) / around, this.dark);
  }

  /** Points the far light's camera at a rectangle of the plane across a sheet's light. @param {Sheet} sheet @param {number} a @param {number} b @param {number} w @param {number} h meters */
  look(sheet, a, b, w, h) {
    const { far } = this;
    far.target.position.set(0, 0, 0);
    far.position.copy(sheet.dir).multiplyScalar(ROLL.off);
    far.target.updateMatrixWorld();
    far.updateMatrixWorld();
    const cam = far.shadow.camera;
    cam.left = a;
    cam.right = a + w;
    cam.bottom = b;
    cam.top = b + h;
    cam.far = ROLL.off * 2;
    cam.updateProjectionMatrix();
    far.shadow.bias = -far.userData.bias / cam.far;
  }

  /** @param {Sheet} sheet @param {import('./shadow-tiles.js').TileRect} rect @param {() => void} draw */
  tile(sheet, rect, draw) {
    const { shadow } = this.far;
    const [x, y, w, h] = sheet.ring.place(rect);
    this.look(sheet, rect.i * TILES.size, rect.j * TILES.size, rect.w * TILES.size, rect.h * TILES.size);
    this.viewport.set(x, y, w, h);
    sheet.map.scissor.set(x * FAR.size, y * FAR.size, w * FAR.size, h * FAR.size);
    sheet.map.scissorTest = true;
    shadow.map = sheet.map;
    shadow.needsUpdate = true;
    draw();
    this.drawn = (this.drawn || 0) + rect.w * rect.h;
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
    // Asked each time: the lamps move when the nose they sit in is pushed in.
    const between = () => {
      eye.position.set(0, 0, 0);
      eye.target.position.set(0, 0, 0);
      for (const l of lights) {
        eye.position.addScaledVector(l.position, 1 / lights.length);
        eye.target.position.addScaledVector(l.target.position, 1 / lights.length);
      }
      // The light hangs over the lenses for the road's sake (`HEAD_RAISE` in car.js), at the camera's own height: from up there every shadow hides behind what throws it.
      eye.position.y -= BEAM.low;
      eye.updateMatrixWorld();
      eye.target.updateMatrixWorld();
    };
    own.add(eye, eye.target);
    const matrices = shadow.updateMatrices.bind(shadow);
    shadow.updateMatrices = () => {
      letCast(this.movers, true);
      letCast([own], false);
      this.onMap(false);
      between();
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
    // A lamp that was never lit needs its map all the same: without one the shaders fail and nothing of the world is drawn.
    if (this.lamp) this.lamp.shadow.needsUpdate = this.lamp.intensity > 0 || !this.lamp.shadow.map;
    _dir.set(toLight[0], toLight[1], toLight[2]);
    if (_dir.angleTo(this.dir) > TURN) this.dir.copy(_dir);
    this.frame++;
    const p = camera.position;
    camera.getWorldDirection(_dir).setY(0);
    if (_dir.lengthSq() > 1e-6) _dir.normalize();
    const nearHalf = reach ? reach * 0.5 : NEAR.half;
    _mid.set(p.x, y, p.z);
    if (!reach) _mid.addScaledVector(_dir, nearHalf * 0.55);
    this.place(this.key, _mid, nearHalf, NEAR.size);
    _mid.set(p.x, y, p.z);
    if (!reach) {
      this.wideMid.copy(_mid).addScaledVector(_dir, FAR.half * 0.55);
      this.farHalf = 0;
      return;
    }
    if (this.frame % EVERY && reach === this.farHalf && _mid.distanceTo(this.farMid) < reach * MOVED) return;
    this.farMid.copy(_mid);
    this.farHalf = reach;
    this.viewport.set(0, 0, 1, 1);
    for (const s of this.sheets) {
      s.ring.clear();
      s.map.scissorTest = false;
    }
    psxUniforms.uWideMap.value.set(0, 0, 1, 1);
    this.place(this.far, _mid, reach, FAR.size);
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
