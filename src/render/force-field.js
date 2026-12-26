/**
 * FORCE FIELD: a skin of six-sided cells over the player's car (`field-cells.js`). Calm while it is ready, with a wave of light that runs
 * through it; a hit runs over it as a ripple from where it fell, and then it breaks into shards; while it charges the cells come back from
 * the ground up. One mesh and one draw call: everything moves on the graphics card.
 */

import * as THREE from 'three';
import { clamp, damp } from '../core/mathx.js';
import { fieldCells } from './field-cells.js';
import { psxUniforms } from './psx.js';

/** Seconds from a hit until the last shard is out, and how fast the cells may show up when the field is new. */
const BROKEN = 1.05;
const GROW = 1.6;

const VERT = /* glsl */ `
attribute vec3 aMid;
attribute vec3 aCell;
uniform float uTime;
uniform float uCharge;
uniform float uBreak;
uniform vec3 uHit;
uniform vec3 uWind;
varying vec3 vN;
varying vec3 vSee;
varying float vRim;
varying float vGlow;
varying float vShow;
varying float vSeed;
varying vec3 vClip;
vec3 turn(vec3 v, vec3 axis, float a) {
  return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
}
void main() {
  vec3 arm = position - aMid;
  vec3 mid = aMid;
  vec3 n = normal;
  float seed = aCell.x;
  float glow = 0.0;
  float show = 1.0;
  if (uBreak >= 0.0) {
    // The ripple first, over the skin as it stands; behind it the cells let go.
    float d = distance(aMid, uHit);
    float ring = (uBreak * 19.0 - d) / 0.55;
    glow = 2.6 * exp(-ring * ring) + 1.6 * smoothstep(1.4, 0.0, d) * exp(-uBreak * 9.0);
    float t = max(0.0, uBreak - 0.1 - d * 0.05 - seed * 0.05);
    float off = 1.0 - exp(-t * 3.0);
    vec3 axis = normalize(vec3(seed - 0.5, fract(seed * 7.3) - 0.5, fract(seed * 13.7) - 0.5));
    float a = t * (5.0 + 9.0 * fract(seed * 5.1));
    arm = turn(arm, axis, a) * (1.0 - 0.35 * smoothstep(0.0, 0.7, t));
    n = turn(n, axis, a);
    vec3 away = normalize(aMid - uHit + vec3(0.0, 0.3, 0.0));
    mid += (normal * (0.7 + 1.1 * seed) + away * 0.9 + uWind) * off - vec3(0.0, 1.8 * t * t, 0.0);
    show = 1.0 - smoothstep(0.12, 0.7, t);
    glow += 1.4 * step(0.0001, t) * show;
  } else {
    float since = uCharge - aCell.y;
    show = smoothstep(0.0, 0.012, since);
    arm *= 0.4 + 0.6 * show;
    glow = uCharge < 1.0 ? 1.8 * show * exp(-since * 45.0) : 0.0;
    // The wave of light, from the nose to the tail.
    float wave = (fract(uTime * 0.27) * 3.4 - 1.2) - (aCell.z);
    glow += 0.75 * exp(-wave * wave * 30.0) * step(1.0, uCharge);
  }
  vec4 world = modelMatrix * vec4(mid + arm, 1.0);
  vN = mat3(modelMatrix) * n;
  vSee = cameraPosition - world.xyz;
  vRim = distance(position, aMid) > 0.001 ? 1.0 : 0.0;
  vGlow = glow;
  vShow = show;
  vSeed = seed;
  gl_Position = projectionMatrix * viewMatrix * world;
  vClip = gl_Position.xyw;
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uPower;
uniform float uFlash;
uniform float uBreak;
uniform float uCharge;
uniform float uInside;
uniform float uLamp;
varying vec3 vN;
varying vec3 vSee;
varying float vRim;
varying float vGlow;
varying float vShow;
varying float vSeed;
varying vec3 vClip;
void main() {
  if (vShow < 0.02) discard;
  float face = abs(dot(normalize(vN), normalize(vSee)));
  float rim = pow(1.0 - face, 2.1);
  float w = fwidth(vRim);
  float edge = smoothstep(0.90 - w * 1.5, 0.95, vRim);
  float ready = uBreak >= 0.0 ? 1.0 : mix(0.55, 1.0, step(1.0, uCharge));
  // Its cells do not all shine alike, and never quite still.
  float alive = 0.75 + 0.25 * sin(uTime * (1.0 + 2.0 * vSeed) + vSeed * 40.0);
  float line = edge * (0.045 + 0.11 * uPower + 0.85 * rim) * (0.6 + 0.6 * uPower) * alive;
  float fill = (0.006 + 0.14 * rim) * alive * (0.6 + 0.8 * uPower) + 0.025 * uPower;
  float light = (line + fill) * ready + (edge * 0.9 + 0.28) * (vGlow + uFlash * 1.6);
  // From the driver's seat only at the edges of the picture.
  if (uInside > 0.5) light *= smoothstep(0.45, 1.0, max(abs(vClip.x), abs(vClip.y)) / vClip.z) * 0.8;
  light *= vShow;
  vec3 color = mix(vec3(0.10, 0.42, 1.0), vec3(0.62, 0.9, 1.0), clamp(light * 0.55, 0.0, 1.0));
  // By day it has to stand out against a bright road, so it takes some of that away as well.
  gl_FragColor = vec4(color * light * mix(uBreak >= 0.0 ? 1.3 : 2.2, 1.0, uLamp), clamp(light * mix(0.55, 0.25, uLamp), 0.0, 0.6));
}`;

export class ForceField {
  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uCharge: { value: 0 }, uBreak: { value: -1 }, uHit: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() },
        uPower: { value: 0 }, uFlash: { value: 0 }, uInside: { value: 0 }, uLamp: psxUniforms.uLamp,
      },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.name = 'force-field';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.age = Infinity;
    /** What is shown of the charge: it never jumps up. */
    this.shown = 0;
    this.warm = 3;
  }

  /** Puts it over a car. @param {import('../vehicles/models.js').CarModel} model @param {Float32Array} shape the car's triangles (`carShape`) */
  wear(model, shape) {
    const cells = fieldCells(shape);
    const n = cells.length * 7;
    const [pos, nor, mid, own] = [0, 0, 0, 0].map(() => new Float32Array(n * 3));
    const index = [];
    const half = Math.max(1, ...cells.map((c) => Math.abs(c.mid[2])));
    cells.forEach((c, i) => {
      for (let k = 0; k < 7; k++) {
        const v = i * 7 + k;
        pos.set(k ? c.corners[k - 1] : c.mid, v * 3);
        nor.set(k ? c.outs[k - 1] : c.out, v * 3);
        mid.set(c.mid, v * 3);
        own.set([c.seed, c.order, 0.5 - c.mid[2] / (2 * half)], v * 3);
        if (k) index.push(i * 7, v, i * 7 + 1 + (k % 6));
      }
    });
    this.mesh.geometry.dispose();
    const geo = (this.mesh.geometry = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aMid', new THREE.BufferAttribute(mid, 3));
    geo.setAttribute('aCell', new THREE.BufferAttribute(own, 3));
    geo.setIndex(index);
    this.cells = cells.length;
    model.bodyRoot.add(this.mesh);
    this.shown = 0;
    this.age = Infinity;
  }

  /**
   * A hit it takes. @param {number} x @param {number} y @param {number} z where, in the car's frame
   * @param {number} [speed] the car's, m/s: what flies off is left behind
   */
  shatter(x, y, z, speed = 0) {
    this.age = 0;
    this.shown = 0;
    const u = this.material.uniforms;
    u.uHit.value.set(x, y, z);
    u.uWind.value.set(0, 0, -Math.min(5, speed * 0.12));
  }

  /**
   * @param {number} dt @param {boolean} on whether the player has one @param {number} charge 0 to 1, 1 when it is ready @param {number} power the item's, from 1 on
   * @param {boolean} inside seen from the car itself
   */
  update(dt, on, charge, power, inside) {
    const u = this.material.uniforms;
    this.age += dt;
    const breaking = this.age < BROKEN;
    const was = this.shown;
    if (!on) this.shown = 0;
    else if (!breaking) this.shown = Math.min(charge, this.shown + dt * GROW);
    u.uFlash.value = this.shown >= 1 && was < 1 ? 1 : damp(u.uFlash.value, 0, 5, dt);
    this.mesh.visible = breaking || (on && this.shown > 0) || this.warm > 0;
    if (!this.mesh.visible) return;
    this.warm--;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    u.uBreak.value = breaking ? this.age : -1;
    u.uCharge.value = this.shown;
    u.uPower.value = clamp((power - 1) / 7, 0, 1);
    u.uInside.value = inside ? 1 : 0;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
