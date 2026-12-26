/**
 * What the player's paint shows of two powers, drawn over it with the dents it has: MIRROR PAINT's chrome while it is ready, and the shimmer of
 * GHOST SIGNAL, by which one sees that the police look right through the car.
 */

import * as THREE from 'three';
import { damp } from '../core/mathx.js';
import { CRUSH } from '../vehicles/crush.js';
import { psxUniforms } from './psx.js';

const VERT = /* glsl */ `
uniform vec4 uDent;
uniform vec3 uHalf;
varying vec3 vN;
varying vec3 vSee;
varying vec3 vAt;
${CRUSH}
void main() {
  vec4 world = modelMatrix * vec4(crush(position, uHalf, uDent), 1.0);
  vN = mat3(modelMatrix) * crushN(normal, position, uHalf, uDent);
  vSee = cameraPosition - world.xyz;
  vAt = position;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uChrome;
uniform float uShimmer;
uniform float uLamp;
uniform vec3 uEnvSky;
uniform vec3 uEnvHorizon;
varying vec3 vN;
varying vec3 vSee;
varying vec3 vAt;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vSee);
  if (dot(n, v) < 0.0) n = -n;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.0);
  // Liquid metal: its skin is never quite still, so what it mirrors runs over it.
  float flow = uTime * 1.7;
  vec3 wave = vec3(sin(vAt.z * 3.1 + vAt.y * 5.0 + flow), sin(vAt.z * 2.2 - vAt.x * 4.1 + flow * 0.8), sin(vAt.x * 4.6 + vAt.y * 5.5 - flow));
  vec3 r = reflect(-v, normalize(n + wave * 0.17));
  // Chrome as it is painted: white at the horizon, black right under it, and lighter again toward the ground.
  vec3 ground = mix(vec3(0.003, 0.004, 0.007), vec3(0.13, 0.15, 0.19), smoothstep(-0.12, -0.8, r.y));
  vec3 sky = mix(vec3(0.62, 0.70, 0.85) + uEnvHorizon * 0.2, vec3(0.008, 0.02, 0.06), smoothstep(0.03, 0.55, r.y));
  float glint = pow(0.5 + 0.5 * sin(vAt.z * 1.2 + vAt.y * 1.6 - uTime * 2.6), 40.0);
  // The lamps and the lines of the road rush by in it.
  float lamps = pow(0.5 + 0.5 * sin((vAt.z + 1.4 * r.x + 0.8 * r.y) * 3.3 + uTime * 8.0), 9.0) * (0.35 + 0.65 * smoothstep(-0.7, 0.1, r.y));
  vec3 chrome = mix(ground, sky, smoothstep(-0.03, 0.03, r.y)) + vec3(0.75, 0.88, 1.1) * (glint * 0.9 + lamps * 0.3 + rim * 0.12);
  // The shimmer: thin lines that climb the paint, brightest at its edges.
  float lines = step(0.5, fract(vAt.y * 9.0 - uTime * 0.9 + 0.3 * sin(vAt.z * 3.0 + uTime * 2.0)));
  float ghost = uShimmer * (0.05 + 0.5 * rim + 0.10 * lines) * (0.8 + 0.2 * sin(uTime * 31.0));
  float cover = uChrome;
  float day = mix(2.2, 1.0, uLamp);
  gl_FragColor = vec4(chrome * cover * mix(1.0, 0.55, uLamp) + vec3(0.62, 0.78, 1.0) * ghost * day, cover);
}`;

export class PaintSheen {
  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uChrome: { value: 0 }, uShimmer: { value: 0 }, uLamp: psxUniforms.uLamp, uEnvSky: psxUniforms.uEnvSky, uEnvHorizon: psxUniforms.uEnvHorizon,
        uDent: { value: new THREE.Vector4() }, uHalf: { value: new THREE.Vector3(1, 1.3, 2.2) },
      },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), /** @type {THREE.Material[]} */ ([]));
    this.mesh.name = 'paint-sheen';
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.warm = 3;
  }

  /** Puts it over a car: over its paint alone, with the car's own dents. @param {import('../vehicles/models.js').CarModel} model */
  wear(model) {
    const from = model.body.geometry;
    const mats = /** @type {THREE.Material[]} */ (model.body.material);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', from.attributes.position);
    geo.setAttribute('normal', from.attributes.normal);
    for (const g of from.groups) if (mats[g.materialIndex ?? 0] === model.mats.paint) geo.addGroup(g.start, g.count, 0);
    // Not disposed of: its arrays are the car's.
    this.mesh.geometry = geo;
    this.mesh.material = [this.material];
    this.material.uniforms.uDent = model.crush.uDent;
    this.material.uniforms.uHalf = model.crush.uHalf;
    model.bodyRoot.add(this.mesh);
  }

  /** @param {number} dt @param {boolean} chrome @param {boolean} shimmer */
  update(dt, chrome, shimmer) {
    const u = this.material.uniforms;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    u.uChrome.value = damp(u.uChrome.value, chrome ? 1 : 0, 6, dt);
    u.uShimmer.value = damp(u.uShimmer.value, shimmer ? 1 : 0, 5, dt);
    this.mesh.visible = u.uChrome.value + u.uShimmer.value > 0.01 || this.warm > 0;
    if (this.warm > 0) this.warm--;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.material.dispose();
  }
}
