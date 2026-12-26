/**
 * The car of GHOST SIGNAL as one sees it: the player's own car as a phantom, bright at its edges and dark within, with two weaker copies
 * behind it, light trails and a faint light on the road. Where it is and how it breaks up is `ghost-path.js`.
 */

import * as THREE from 'three';
import { hashSigned } from '../weapons/look.js';
import { GHOST, GhostPose, flickerAt, slipAt } from './ghost-path.js';
import { LightTrails } from './light-trails.js';
import { psxBasic, psxUniforms } from './psx.js';

const MOST = Math.max(GHOST.slices, 1 + GHOST.copies.length);

const VERT = /* glsl */ `
attribute vec3 aSlice;
varying vec3 vN;
varying vec3 vSee;
varying float vY;
varying vec3 vSlice;
void main() {
  // A little out of its skin, or it would flicker with the paint it lies on at first.
  vec4 world = modelMatrix * instanceMatrix * vec4(position + normal * 0.03, 1.0);
  vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
  vSee = cameraPosition - world.xyz;
  vY = position.y;
  vSlice = aSlice;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uLamp;
varying vec3 vN;
varying vec3 vSee;
varying float vY;
varying vec3 vSlice;
void main() {
  if (vY < vSlice.x || vY > vSlice.y) discard;
  float far = length(vSee);
  float face = abs(dot(normalize(vN), vSee / far));
  float rim = pow(1.0 - face, 1.8);
  // Lines crawl down it, and one bright one runs through now and then.
  float scan = smoothstep(0.35, 0.5, abs(fract(vY * 8.0 + uTime * 1.3) - 0.5));
  float sweep = exp(-pow((vY - (1.8 - fract(uTime * 0.45) * 2.6)) * 9.0, 2.0));
  float light = (0.07 + 1.25 * rim) * (0.55 + 0.45 * scan) + 0.5 * sweep;
  float shade = vSlice.z * (1.0 - smoothstep(180.0, 320.0, far));
  vec3 color = mix(vec3(0.30, 0.55, 1.0), vec3(0.80, 0.93, 1.0), clamp(rim * 1.3 + sweep, 0.0, 1.0));
  gl_FragColor = vec4(color * light * shade * mix(3.2, 1.25, uLamp), clamp((0.5 * (1.0 - rim) + 0.2) * shade, 0.0, 0.7));
}`;

const _m = new THREE.Matrix4();
const _at = new THREE.Matrix4();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

export class GhostView {
  /** @param {THREE.Object3D} parent @param {THREE.Texture} glow light on the road */
  constructor(parent, glow) {
    this.pose = new GhostPose();
    this.group = new THREE.Group();
    this.group.name = 'ghost-signal';
    parent.add(this.group);
    const shared = { uTime: { value: 0 }, uLamp: psxUniforms.uLamp };
    this.uniforms = shared;
    this.material = new THREE.ShaderMaterial({
      uniforms: shared, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    // First only how far off it is, so that one looks through its skin and not through its seats and floor too.
    this.depth = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VERT, fragmentShader: FRAG, transparent: true, colorWrite: false });
    this.slice = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const empty = new THREE.BufferGeometry();
    this.meshes = [this.depth, this.material].map((mat, i) => {
      const mesh = new THREE.InstancedMesh(empty, mat, MOST);
      mesh.name = i ? 'ghost' : 'ghost-depth';
      mesh.renderOrder = 7 + i;
      mesh.frustumCulled = false;
      return mesh;
    });
    this.meshes[1].instanceMatrix = this.meshes[0].instanceMatrix;
    this.trails = new LightTrails(4, 420, new THREE.Color(0.5, 0.75, 1.25));
    this.trails.mesh.name = 'ghost-trails';
    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      psxBasic({ map: glow, color: 0x20304a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }),
    );
    this.glow.name = 'ghost-glow';
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 3;
    this.body = new THREE.Group();
    this.body.add(...this.meshes, this.glow);
    this.group.add(this.body, this.trails.mesh);
    this.body.visible = false;
    /** @type {import('../traffic/lens-shapes.js').LampShape[]} */
    this.lamps = [];
    this.size = [1.9, 4.5];
    this.top = 1.3;
    this.clock = 0;
    this.warm = 3;
  }

  /** It looks like this car from now on. @param {import('../vehicles/models.js').CarModel} model @param {{ position: Float32Array, normal: Float32Array }} shape */
  wear(model, { position, normal }) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geo.setAttribute('aSlice', this.slice);
    this.meshes[0].geometry.dispose();
    for (const m of this.meshes) m.geometry = geo;
    this.lamps = model.tailShapes.slice(0, 4);
    this.size = [model.spec.width, model.spec.length];
    this.top = 0;
    for (let i = 1; i < position.length; i += 3) this.top = Math.max(this.top, position[i]);
  }

  /**
   * @param {number} dt @param {{ x: number, y: number, z: number, yaw: number, speed: number } | null} ghost `traffic.ghost`
   * @param {{ x: number, y: number, z: number, yaw: number }} car the player's
   */
  update(dt, ghost, car) {
    const { pose } = this;
    this.clock += dt;
    pose.step(dt, ghost, car);
    this.uniforms.uTime.value = this.clock % 1000;
    this.body.visible = pose.on || this.warm > 0;
    if (!this.body.visible) {
      if (this.trails.trails.size) this.trails.update(this.clock);
      return;
    }
    if (!pose.on) {
      // Far under the map for the first frames, so that its shaders are made before the first chase.
      this.warm--;
      _m.makeTranslation(car.x, car.y - 900, car.z);
      this.meshes[0].setMatrixAt(0, _m);
      this.slice.setXYZ(0, -1, 9, 1);
      this.show(1, 1);
      return;
    }
    const slip = pose.gone ? 0 : slipAt(this.clock);
    const light = flickerAt(this.clock) * Math.min(1, 0.25 + pose.age * 3);
    const [s, c] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
    _q.setFromEuler(_e.set(-pose.pitch, pose.yaw, pose.roll));
    _at.compose(_p.set(pose.x + c * slip, pose.y, pose.z - s * slip), _q, ONE);
    if (pose.gone) {
      const k = pose.gone / GHOST.gone;
      const high = this.top / GHOST.slices;
      for (let i = 0; i < GHOST.slices; i++) {
        const way = hashSigned(i * 131 + 7);
        _m.makeTranslation(way * 3.2 * k ** 0.7, (i / GHOST.slices - 0.3) * 0.7 * k, hashSigned(i * 71) * 1.6 * k).premultiply(_at);
        this.meshes[0].setMatrixAt(i, _m);
        // Each gets thinner and goes out, not all at once.
        const thin = high * 0.5 * Math.min(1, 1.4 * k);
        this.slice.setXYZ(i, i * high + thin * 0.5, (i + 1) * high - thin * 0.5, light * Math.max(0, 1 - k * (1 + 0.5 * Math.abs(way))) * 1.3);
      }
      this.show(GHOST.slices, GHOST.slices);
    } else {
      this.meshes[0].setMatrixAt(0, _at);
      this.slice.setXYZ(0, -1, 9, light);
      const out = Math.min(1, pose.age / 0.8);
      GHOST.copies.forEach((back, i) => {
        // They lag behind in a slip, too.
        _m.makeTranslation(-slip * (i + 1) * 0.8, 0, -back * out).premultiply(_at);
        this.meshes[0].setMatrixAt(i + 1, _m);
        this.slice.setXYZ(i + 1, -1, 9, light * GHOST.weak[i] * out);
      });
      this.show(1, 1 + GHOST.copies.length);
      this.lamps.forEach((q, i) => {
        _p.set(q.x, q.y, q.z).applyMatrix4(_at);
        this.trails.feed(i, q, _p.x, _p.y, _p.z, 0.8 * light * out, this.clock);
      });
    }
    const strong = light * (pose.gone ? 1 - pose.gone / GHOST.gone : 1);
    this.glow.visible = true;
    this.glow.position.set(pose.x, pose.y + 0.06, pose.z);
    this.glow.quaternion.setFromEuler(_e.set(-pose.pitch, pose.yaw, 0));
    this.glow.scale.set(this.size[0] * 3.4, 1, this.size[1] * 2);
    /** @type {THREE.MeshBasicMaterial} */ (this.glow.material).color.setRGB(0.1 * strong, 0.17 * strong, 0.3 * strong);
    this.trails.update(this.clock);
  }

  /** @param {number} solid how many of them hide what is behind them @param {number} all */
  show(solid, all) {
    this.meshes[0].count = solid;
    this.meshes[1].count = all;
    this.meshes[0].instanceMatrix.needsUpdate = true;
    this.slice.needsUpdate = true;
  }

  clear() {
    this.pose.on = false;
    this.trails.trails.clear();
    this.trails.update(this.clock);
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.meshes[0].geometry.dispose();
    this.material.dispose();
    this.depth.dispose();
    this.glow.geometry.dispose();
    /** @type {THREE.Material} */ (this.glow.material).dispose();
    this.trails.dispose();
  }
}
