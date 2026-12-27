/**
 * The game's single particle system: lit billowing smoke, additive noise-shaped
 * fire tongues, and rising embers. One draw call per pool (`PUFF_POOL`). Smoke stretches along its velocity against the camera above 6 m/s,
 * erodes by noise as it ages, takes orange light from below near a fire for its
 * first 15%, and fades softly over the last 0.25 m above its ground height.
 */

import * as THREE from 'three';
import { psxUniforms } from './psx.js';

export const PUFF_POOL = { smoke: 700, fire: 460, embers: 200 };
/** Slow shared wind vector of exact magnitude 1.2 m/s. */
export const WIND = { x: 0.96, z: 0.72 };

const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm3(vec2 p) {
  float s = 0.0;
  float amp = 0.55;
  s += amp * vnoise(p); p = p * 2.07 + vec2(17.1, 31.7); amp *= 0.5;
  s += amp * vnoise(p); p = p * 2.03 + vec2(43.2, 12.9); amp *= 0.5;
  s += amp * vnoise(p);
  return s;
}
`;

const SMOKE_VERT = /* glsl */ `
uniform vec3 uCamVel;
uniform vec3 uLocalDir;
attribute vec3 aPos;
attribute vec3 aVel;
attribute vec3 aColor;
attribute vec4 aParams;
attribute vec2 aFloor;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vAge;
varying float vSeed;
varying float vWorldY;
varying float vGroundY;
varying float vFire;
varying vec3 vCamRight;
varying vec3 vCamUp;
varying vec3 vCamFwd;
varying vec3 vLocalDirW;
varying float vFogDepth;

void main() {
  vUv = uv;
  float size = aParams.x;
  float alpha = aParams.y;
  if (alpha <= 0.002 || size <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }
  vColor = aColor;
  vAlpha = alpha;
  vAge = aParams.z;
  vSeed = aParams.w;
  vGroundY = aFloor.x;
  vFire = aFloor.y;

  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camFwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vCamRight = camRight;
  vCamUp = camUp;
  vCamFwd = camFwd;

  vec3 d = uLocalDir;
  vLocalDirW = normalize(vec3(
    viewMatrix[0][0] * d.x + viewMatrix[0][1] * d.y + viewMatrix[0][2] * d.z,
    viewMatrix[1][0] * d.x + viewMatrix[1][1] * d.y + viewMatrix[1][2] * d.z,
    viewMatrix[2][0] * d.x + viewMatrix[2][1] * d.y + viewMatrix[2][2] * d.z
  ) + vec3(0.0, 1e-5, 0.0));

  vec3 rel = aVel - uCamVel;
  float speed = length(rel);
  vec2 vp = vec2(dot(rel, camRight), dot(rel, camUp));
  float vpLen = length(vp);
  vec2 off = position.xy * size;
  if (speed > 6.0 && vpLen > 0.5) {
    float stretch = min(2.8, 1.0 + (speed - 6.0) * 0.08 * (vpLen / max(speed, 0.001)));
    vec2 ax = vp / vpLen;
    vec2 ay = vec2(-ax.y, ax.x);
    off = ax * (position.x * size * stretch) + ay * (position.y * size);
  }
  vec3 wp = aPos + camRight * off.x + camUp * off.y;
  vWorldY = wp.y;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  // Nothing blooms right before the lens.
  vAlpha *= smoothstep(1.5, 6.0, -mv.z);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const SMOKE_FRAG = /* glsl */ `
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uEnvSky;
uniform vec3 uEnvHorizon;
uniform vec3 uEnvRoad;
uniform vec3 uLocalColor;
uniform float uLamp;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;
varying float vAge;
varying float vSeed;
varying float vWorldY;
varying float vGroundY;
varying float vFire;
varying vec3 vCamRight;
varying vec3 vCamUp;
varying vec3 vCamFwd;
varying vec3 vLocalDirW;
varying float vFogDepth;

${NOISE_GLSL}

void main() {
  if (vAlpha <= 0.002) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.25) discard;
  float dist = sqrt(r2);

  float cs = cos(vSeed);
  float sn = sin(vSeed);
  vec2 rot = mat2(cs, -sn, sn, cs) * p;
  vec2 np = rot * 2.25 + vec2(vAge * 0.45 + vSeed * 1.3, -vAge * 0.72 + vSeed * 0.9);
  float n = fbm3(np);
  float nFine = vnoise(np * 2.9 - vec2(0.0, vAge * 1.3));

  float edge = 1.0 - smoothstep(0.18, 1.02, dist + (0.48 - n) * 0.68);
  float erode = mix(0.02, 0.66, smoothstep(0.16, 1.0, vAge));
  float shape = smoothstep(erode, erode + 0.34, edge * mix(0.65, 1.18, n));
  float groundFade = smoothstep(0.0, 0.25, vWorldY - vGroundY);
  float a = shape * vAlpha * groundFade * (1.0 - smoothstep(0.74, 0.99, max(abs(p.x), abs(p.y))));
  if (a < 0.01) discard;

  float nz = sqrt(max(0.0, 1.0 - min(r2, 1.0)));
  vec3 nLocal = normalize(vec3(p.x * 0.85 + (n - 0.5) * 0.5, p.y * 0.85 + (nFine - 0.5) * 0.5, nz));
  vec3 nWorld = normalize(vCamRight * nLocal.x + vCamUp * nLocal.y + vCamFwd * nLocal.z);

  float keyDot = clamp(dot(nWorld, normalize(uKeyDir)) * 0.5 + 0.5, 0.0, 1.0);
  float skyDot = clamp(nWorld.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 skyFill = mix(uEnvRoad, mix(uEnvHorizon, uEnvSky, skyDot), skyDot);
  vec3 baseAmb = mix(vec3(0.55, 0.55, 0.58), vec3(0.14, 0.16, 0.24), uLamp);
  vec3 keyLight = uKeyColor * (0.25 + 0.75 * keyDot * keyDot) * mix(1.0, 0.45, uLamp);
  vec3 localLamp = uLocalColor * (0.25 + 0.75 * max(dot(nWorld, vLocalDirW), 0.0));
  vec3 col = vColor * (baseAmb + skyFill * 1.1 + keyLight + localLamp * 0.85);

  float fireAmt = vFire * (1.0 - smoothstep(0.0, 0.15, vAge));
  float under = smoothstep(0.4, -0.85, nLocal.y) * mix(0.55, 1.0, 1.0 - min(dist, 1.0));
  col += vec3(1.6, 0.48, 0.08) * fireAmt * under;

  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  col = mix(col, fogColor, fogFactor);
  gl_FragColor = vec4(col, a);
}
`;

const FIRE_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aTint;
attribute vec4 aSize;
attribute vec4 aParams;
varying vec2 vUv;
varying vec3 vTint;
varying float vAlpha;
varying float vAge;
varying float vSeed;
varying float vWorldY;
varying float vGroundY;

void main() {
  vUv = uv;
  float alpha = aParams.x;
  float w = aSize.x;
  float h = aSize.y;
  if (alpha <= 0.002 || w <= 0.002 || h <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAlpha = 0.0;
    return;
  }
  vTint = aTint;
  vAlpha = alpha;
  vAge = aParams.y;
  vSeed = aParams.z;
  vGroundY = aParams.w;

  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  // Lean slightly along the flame's horizontal drift angle (aSize.z = lean in screen-x).
  float lean = aSize.z;
  vec3 wp = aPos + camRight * (position.x * w + uv.y * lean) + camUp * ((position.y + 0.35) * h);
  vWorldY = wp.y;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vAlpha *= smoothstep(2.0, 6.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;

const FIRE_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vTint;
varying float vAlpha;
varying float vAge;
varying float vSeed;
varying float vWorldY;
varying float vGroundY;

${NOISE_GLSL}

void main() {
  if (vAlpha <= 0.002) discard;
  float x = vUv.x * 2.0 - 1.0;
  float y = vUv.y;

  // A rolling lick of flame: broad and round low down, torn by noise toward its top, burning away from the edge in.
  vec2 np = vec2(x * 1.25, y * 1.55 - vAge * 2.4) + vec2(vSeed * 3.1, vSeed * 1.9);
  float n1 = fbm3(np);
  float n2 = vnoise(np * 3.3 - vec2(0.0, vAge * 4.5));
  float wide = mix(0.98, 0.42, y);
  float sway = (n1 - 0.42) * 0.95 * y;
  float d = length(vec2((x + sway) / wide, (y - 0.36) / (y > 0.36 ? 0.64 : 0.36)));
  float body = 1.0 - smoothstep(0.1, 1.0, d + (n1 - 0.45) * 0.95 + (n2 - 0.5) * 0.42);
  float rim = (1.0 - smoothstep(0.7, 0.98, abs(x))) * smoothstep(0.02, 0.2, y) * (1.0 - smoothstep(0.78, 0.99, y));
  float burnt = 0.02 + 0.7 * vAge * vAge;
  float shape = smoothstep(burnt, burnt + 0.42, body) * rim;

  float life = smoothstep(0.0, 0.08, vAge) * (1.0 - smoothstep(0.7, 1.0, vAge));
  float groundFade = smoothstep(0.0, 0.25, vWorldY - vGroundY);
  float a = shape * vAlpha * life * groundFade;
  if (a < 0.01) discard;

  float heat = clamp(shape * 1.05 - y * 0.42 + (n2 - 0.5) * 0.35 - vAge * 0.4 + 0.12, 0.0, 1.0);
  vec3 cDarkRed = vec3(0.55, 0.05, 0.01);
  // Kept low: several licks overlap and add up.
  vec3 cOrange = vec3(0.72, 0.19, 0.012);
  vec3 cYellow = vec3(0.95, 0.44, 0.07);
  vec3 cWhite = vec3(1.1, 0.8, 0.34);
  vec3 col = mix(cDarkRed, cOrange, smoothstep(0.0, 0.36, heat));
  col = mix(col, cYellow, smoothstep(0.42, 0.85, heat));
  col = mix(col, cWhite, smoothstep(0.8, 1.05, heat));
  gl_FragColor = vec4(col * vTint * a, 1.0);
}
`;

const EMBER_VERT = /* glsl */ `
uniform float uLines;
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  if (aAlpha <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = aSize * projectionMatrix[1][1] * uLines * 0.5 / max(-mv.z, 0.1);
  gl_PointSize = clamp(px, 1.5, 12.0 * uLines / 480.0);
}
`;

const EMBER_FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  if (vAlpha <= 0.002) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.15, 1.0, d)) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a, 1.0);
}
`;

const DEFAULT_WHITE = [1, 1, 1];
const DEFAULT_SMOKE = [0.35, 0.35, 0.37];
const _camPrev = new THREE.Vector3();
const _camVel = new THREE.Vector3();

/** @param {THREE.InstancedBufferGeometry} geo */
function setUnitQuad(geo) {
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, -0.5, 0,
    0.5, -0.5, 0,
    -0.5, 0.5, 0,
    0.5, 0.5, 0,
  ], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0,
    1, 0,
    0, 1,
    1, 1,
  ], 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
}

/**
 * Shared particle system holding the smoke, fire, and ember pools.
 */
export class Puffs {
  /**
   * @param {THREE.Object3D | null} [parent]
   * @param {{ smoke?: number, fire?: number, embers?: number }} [pools]
   */
  constructor(parent = null, pools = {}) {
    const nSmoke = pools.smoke ?? PUFF_POOL.smoke;
    const nFire = pools.fire ?? PUFF_POOL.fire;
    const nEmber = pools.embers ?? PUFF_POOL.embers;
    this.nSmoke = nSmoke;
    this.nFire = nFire;
    this.nEmber = nEmber;

    this.group = new THREE.Group();
    this.group.name = 'puffs';
    if (parent) parent.add(this.group);

    this.keyDir = new THREE.Vector3(0.35, 0.82, 0.45).normalize();
    this.keyColor = new THREE.Color(0.85, 0.9, 1.0);
    this.uCamVel = { value: new THREE.Vector3() };
    this._hasCam = false;
    this._dtLast = 1 / 60;
    this._seed = 1337;
    this.lastStepMs = 0;

    // Smoke pool
    this.sPos = new Float32Array(nSmoke * 3).fill(-1000);
    this.sVel = new Float32Array(nSmoke * 3);
    this.sCol = new Float32Array(nSmoke * 3);
    this.sParams = new Float32Array(nSmoke * 4);
    this.sFloor = new Float32Array(nSmoke * 2);
    this.sAge = new Float32Array(nSmoke).fill(99);
    this.sLife = new Float32Array(nSmoke).fill(1);
    this.sBase = new Float32Array(nSmoke);
    this.sGrow = new Float32Array(nSmoke * 2);
    this.sTint = new Float32Array(nSmoke * 6);
    this.sDrag = new Float32Array(nSmoke);
    this.sBrake = new Float32Array(nSmoke);
    this.sFall = new Float32Array(nSmoke);
    this.sNext = 0;

    this.smokeGeo = new THREE.InstancedBufferGeometry();
    setUnitQuad(this.smokeGeo);
    this.smokeGeo.instanceCount = nSmoke;
    this.smokePosAttr = new THREE.InstancedBufferAttribute(this.sPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.smokeVelAttr = new THREE.InstancedBufferAttribute(this.sVel, 3).setUsage(THREE.DynamicDrawUsage);
    this.smokeColAttr = new THREE.InstancedBufferAttribute(this.sCol, 3).setUsage(THREE.DynamicDrawUsage);
    this.smokeParamsAttr = new THREE.InstancedBufferAttribute(this.sParams, 4).setUsage(THREE.DynamicDrawUsage);
    this.smokeFloorAttr = new THREE.InstancedBufferAttribute(this.sFloor, 2).setUsage(THREE.DynamicDrawUsage);
    this.smokeGeo.setAttribute('aPos', this.smokePosAttr);
    this.smokeGeo.setAttribute('aVel', this.smokeVelAttr);
    this.smokeGeo.setAttribute('aColor', this.smokeColAttr);
    this.smokeGeo.setAttribute('aParams', this.smokeParamsAttr);
    this.smokeGeo.setAttribute('aFloor', this.smokeFloorAttr);

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uCamVel: this.uCamVel,
          uLocalDir: psxUniforms.uLocalDir,
          uLocalColor: psxUniforms.uLocalColor,
          uEnvSky: psxUniforms.uEnvSky,
          uEnvHorizon: psxUniforms.uEnvHorizon,
          uEnvRoad: psxUniforms.uEnvRoad,
          uLamp: psxUniforms.uLamp,
          uKeyDir: { value: this.keyDir },
          uKeyColor: { value: this.keyColor },
        },
      ]),
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    // Rebind shared uniform objects directly because UniformsUtils.merge clones Color/Vector3 instances.
    this.smokeMat.uniforms.uLocalDir = psxUniforms.uLocalDir;
    this.smokeMat.uniforms.uLocalColor = psxUniforms.uLocalColor;
    this.smokeMat.uniforms.uEnvSky = psxUniforms.uEnvSky;
    this.smokeMat.uniforms.uEnvHorizon = psxUniforms.uEnvHorizon;
    this.smokeMat.uniforms.uEnvRoad = psxUniforms.uEnvRoad;
    this.smokeMat.uniforms.uLamp = psxUniforms.uLamp;
    this.smokeMat.uniforms.uKeyDir.value = this.keyDir;
    this.smokeMat.uniforms.uKeyColor.value = this.keyColor;
    this.smokeMat.uniforms.uCamVel = this.uCamVel;

    this.smokeMesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 4;
    this.smokeMesh.visible = false;
    this.smokeMesh.name = 'puffs-smoke';
    this.smokeMesh.onBeforeRender = (_r, _s, camera) => {
      if (this._explicitCamVel || this._dtLast <= 0) return;
      if (this._hasCam) {
        _camVel.copy(camera.position).sub(_camPrev).divideScalar(this._dtLast);
        if (_camVel.lengthSq() < 160 * 160) this.uCamVel.value.copy(_camVel);
        else this.uCamVel.value.set(0, 0, 0);
      }
      _camPrev.copy(camera.position);
      this._hasCam = true;
    };
    this.group.add(this.smokeMesh);

    // Fire pool
    this.fPos = new Float32Array(nFire * 3).fill(-1000);
    this.fVel = new Float32Array(nFire * 3);
    this.fTint = new Float32Array(nFire * 3);
    this.fSize = new Float32Array(nFire * 4);
    this.fParams = new Float32Array(nFire * 4);
    this.fAge = new Float32Array(nFire).fill(99);
    this.fLife = new Float32Array(nFire).fill(1);
    this.fBase = new Float32Array(nFire);
    this.fGrow = new Float32Array(nFire * 4);
    this.fNext = 0;

    this.fireGeo = new THREE.InstancedBufferGeometry();
    setUnitQuad(this.fireGeo);
    this.fireGeo.instanceCount = nFire;
    this.firePosAttr = new THREE.InstancedBufferAttribute(this.fPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.fireTintAttr = new THREE.InstancedBufferAttribute(this.fTint, 3).setUsage(THREE.DynamicDrawUsage);
    this.fireSizeAttr = new THREE.InstancedBufferAttribute(this.fSize, 4).setUsage(THREE.DynamicDrawUsage);
    this.fireParamsAttr = new THREE.InstancedBufferAttribute(this.fParams, 4).setUsage(THREE.DynamicDrawUsage);
    this.fireGeo.setAttribute('aPos', this.firePosAttr);
    this.fireGeo.setAttribute('aTint', this.fireTintAttr);
    this.fireGeo.setAttribute('aSize', this.fireSizeAttr);
    this.fireGeo.setAttribute('aParams', this.fireParamsAttr);

    this.fireMat = new THREE.ShaderMaterial({
      vertexShader: FIRE_VERT,
      fragmentShader: FIRE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.fireMesh = new THREE.Mesh(this.fireGeo, this.fireMat);
    this.fireMesh.frustumCulled = false;
    this.fireMesh.renderOrder = 5;
    this.fireMesh.visible = false;
    this.fireMesh.name = 'puffs-fire';
    this.group.add(this.fireMesh);

    // Ember pool
    this.ePos = new Float32Array(nEmber * 3).fill(-1000);
    this.eVel = new Float32Array(nEmber * 3);
    this.eCol = new Float32Array(nEmber * 3);
    this.eSize = new Float32Array(nEmber);
    this.eAlpha = new Float32Array(nEmber);
    this.eAge = new Float32Array(nEmber).fill(99);
    this.eLife = new Float32Array(nEmber).fill(1);
    this.eBase = new Float32Array(nEmber);
    this.eSeed = new Float32Array(nEmber);
    this.eNext = 0;

    this.emberGeo = new THREE.BufferGeometry();
    this.emberPosAttr = new THREE.BufferAttribute(this.ePos, 3).setUsage(THREE.DynamicDrawUsage);
    this.emberColAttr = new THREE.BufferAttribute(this.eCol, 3).setUsage(THREE.DynamicDrawUsage);
    this.emberSizeAttr = new THREE.BufferAttribute(this.eSize, 1).setUsage(THREE.DynamicDrawUsage);
    this.emberAlphaAttr = new THREE.BufferAttribute(this.eAlpha, 1).setUsage(THREE.DynamicDrawUsage);
    this.emberGeo.setAttribute('position', this.emberPosAttr);
    this.emberGeo.setAttribute('aColor', this.emberColAttr);
    this.emberGeo.setAttribute('aSize', this.emberSizeAttr);
    this.emberGeo.setAttribute('aAlpha', this.emberAlphaAttr);

    this.emberMat = new THREE.ShaderMaterial({
      uniforms: { uLines: psxUniforms.uLines },
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.emberPoints = new THREE.Points(this.emberGeo, this.emberMat);
    this.emberPoints.frustumCulled = false;
    this.emberPoints.renderOrder = 6;
    this.emberPoints.visible = false;
    this.emberPoints.name = 'puffs-embers';
    this.group.add(this.emberPoints);

    this._explicitCamVel = false;
    this._counts = { smoke: 0, fire: 0, embers: 0 };
    this._smokeDirty = false;
    this._fireDirty = false;
    this._emberDirty = false;
  }

  get counts() {
    return this._counts;
  }

  _rand() {
    this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  /**
   * Sets the world-space directional light used to shade smoke billows.
   * @param {THREE.Vector3 | number[]} dir @param {THREE.Color | number[]} [color]
   */
  setKey(dir, color) {
    if (Array.isArray(dir)) this.keyDir.set(dir[0], dir[1], dir[2]).normalize();
    else this.keyDir.copy(dir).normalize();
    if (color) {
      if (Array.isArray(color)) this.keyColor.setRGB(color[0], color[1], color[2]);
      else this.keyColor.copy(color);
    }
  }

  /**
   * Emits one lit smoke puff.
   * @param {{
   *   x: number, y: number, z: number,
   *   vx?: number, vy?: number, vz?: number,
   *   life?: number, s0?: number, s1?: number, alpha?: number,
   *   c0?: number[], c1?: number[], spread?: number,
   *   groundY?: number, fire?: number, drag?: number, brake?: number, fall?: number
   * }} o `brake` slows its climb (a share a second), `fall` pulls it down (m/s2)
   */
  smoke(o) {
    const i = this.sNext;
    this.sNext = (this.sNext + 1) % this.nSmoke;
    const i3 = i * 3;
    const i4 = i * 4;
    const i2 = i * 2;
    const i6 = i * 6;
    const spread = o.spread ?? 0;
    this.sPos[i3] = o.x + (this._rand() - 0.5) * spread;
    this.sPos[i3 + 1] = o.y;
    this.sPos[i3 + 2] = o.z + (this._rand() - 0.5) * spread;
    this.sVel[i3] = (o.vx ?? 0) + (this._rand() - 0.5) * 0.6;
    this.sVel[i3 + 1] = (o.vy ?? 1.2) * (0.8 + 0.4 * this._rand());
    this.sVel[i3 + 2] = (o.vz ?? 0) + (this._rand() - 0.5) * 0.6;
    const life = o.life ?? 1.8;
    this.sAge[i] = 0;
    this.sLife[i] = life * (0.85 + 0.3 * this._rand());
    this.sBase[i] = o.alpha ?? 0.6;
    const s0 = o.s0 ?? 0.5;
    const s1 = o.s1 ?? 2.4;
    this.sGrow[i2] = s0;
    this.sGrow[i2 + 1] = s1;
    const c0 = o.c0 ?? DEFAULT_SMOKE;
    const c1 = o.c1 ?? c0;
    this.sTint[i6] = c0[0];
    this.sTint[i6 + 1] = c0[1];
    this.sTint[i6 + 2] = c0[2];
    this.sTint[i6 + 3] = c1[0];
    this.sTint[i6 + 4] = c1[1];
    this.sTint[i6 + 5] = c1[2];
    this.sCol[i3] = c0[0];
    this.sCol[i3 + 1] = c0[1];
    this.sCol[i3 + 2] = c0[2];
    this.sParams[i4] = s0;
    this.sParams[i4 + 1] = 0;
    this.sParams[i4 + 2] = 0;
    this.sParams[i4 + 3] = this._rand() * 6.2831853;
    this.sFloor[i2] = o.groundY ?? (o.y - 10);
    this.sFloor[i2 + 1] = o.fire ?? 0;
    this.sDrag[i] = o.drag ?? 1.05;
    this.sBrake[i] = o.brake ?? 0;
    this.sFall[i] = o.fall ?? 0;
    this._smokeDirty = true;
    return i;
  }

  /** @param {number} i */
  killSmoke(i) {
    if (i < 0 || i >= this.nSmoke) return;
    this.sAge[i] = this.sLife[i];
    this.sParams[i * 4 + 1] = 0;
    this.sPos[i * 3 + 1] = -1000;
    this._smokeDirty = true;
  }

  /**
   * Emits one additive noise-shaped flame sprite (taller than wide by default).
   * @param {{
   *   x: number, y: number, z: number,
   *   vx?: number, vy?: number, vz?: number,
   *   life?: number, w0?: number, w1?: number, h0?: number, h1?: number,
   *   alpha?: number, tint?: number[], spread?: number, groundY?: number, lean?: number
   * }} o
   */
  fire(o) {
    const i = this.fNext;
    this.fNext = (this.fNext + 1) % this.nFire;
    const i3 = i * 3;
    const i4 = i * 4;
    const spread = o.spread ?? 0;
    this.fPos[i3] = o.x + (this._rand() - 0.5) * spread;
    this.fPos[i3 + 1] = o.y;
    this.fPos[i3 + 2] = o.z + (this._rand() - 0.5) * spread;
    this.fVel[i3] = (o.vx ?? 0) + (this._rand() - 0.5) * 0.45;
    this.fVel[i3 + 1] = (o.vy ?? 1.8) * (0.8 + 0.4 * this._rand());
    this.fVel[i3 + 2] = (o.vz ?? 0) + (this._rand() - 0.5) * 0.45;
    const life = o.life ?? (0.35 + 0.25 * this._rand());
    this.fAge[i] = 0;
    this.fLife[i] = life;
    this.fBase[i] = o.alpha ?? 0.95;
    const w0 = o.w0 ?? 0.7;
    const w1 = o.w1 ?? 0.35;
    const h0 = o.h0 ?? w0 * 1.75;
    const h1 = o.h1 ?? w1 * 1.9;
    this.fGrow[i4] = w0;
    this.fGrow[i4 + 1] = w1;
    this.fGrow[i4 + 2] = h0;
    this.fGrow[i4 + 3] = h1;
    const tint = o.tint ?? DEFAULT_WHITE;
    this.fTint[i3] = tint[0];
    this.fTint[i3 + 1] = tint[1];
    this.fTint[i3 + 2] = tint[2];
    this.fSize[i4] = w0;
    this.fSize[i4 + 1] = h0;
    this.fSize[i4 + 2] = o.lean ?? 0;
    this.fSize[i4 + 3] = 0;
    this.fParams[i4] = 0;
    this.fParams[i4 + 1] = 0;
    this.fParams[i4 + 2] = this._rand() * 10;
    this.fParams[i4 + 3] = o.groundY ?? (o.y - 10);
    this._fireDirty = true;
  }

  /**
   * Emits one rising ember point.
   * @param {{
   *   x: number, y: number, z: number,
   *   vx?: number, vy?: number, vz?: number,
   *   life?: number, size?: number, alpha?: number, color?: number[], spread?: number
   * }} o
   */
  ember(o) {
    const i = this.eNext;
    this.eNext = (this.eNext + 1) % this.nEmber;
    const i3 = i * 3;
    const spread = o.spread ?? 0.4;
    this.ePos[i3] = o.x + (this._rand() - 0.5) * spread;
    this.ePos[i3 + 1] = o.y;
    this.ePos[i3 + 2] = o.z + (this._rand() - 0.5) * spread;
    this.eVel[i3] = (o.vx ?? 0) + (this._rand() - 0.5) * 1.4;
    this.eVel[i3 + 1] = (o.vy ?? 2.6) * (0.75 + 0.55 * this._rand());
    this.eVel[i3 + 2] = (o.vz ?? 0) + (this._rand() - 0.5) * 1.4;
    this.eAge[i] = 0;
    this.eLife[i] = o.life ?? (0.75 + 0.85 * this._rand());
    this.eSize[i] = o.size ?? (0.06 + 0.06 * this._rand());
    this.eBase[i] = o.alpha ?? 1.0;
    this.eSeed[i] = this._rand() * 6.2831853;
    const c = o.color ?? [1.8, 0.9, 0.25];
    this.eCol[i3] = c[0];
    this.eCol[i3 + 1] = c[1];
    this.eCol[i3 + 2] = c[2];
    this.eAlpha[i] = 0;
    this._emberDirty = true;
  }

  /**
   * Advances all three pools by `dt` seconds.
   * @param {number} dt
   * @param {{ x?: number, y?: number, z?: number, vx?: number, vz?: number } | null} [camVel]
   */
  step(dt, camVel = null) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    this._dtLast = dt;
    if (camVel) {
      this._explicitCamVel = true;
      this.uCamVel.value.set(camVel.vx ?? camVel.x ?? 0, camVel.y ?? 0, camVel.vz ?? camVel.z ?? 0);
    } else {
      this._explicitCamVel = false;
    }

    const sLen = this.nSmoke;
    let sLive = 0;
    const sPos = this.sPos;
    const sVel = this.sVel;
    const sCol = this.sCol;
    const sParams = this.sParams;
    const sAge = this.sAge;
    const sLife = this.sLife;
    const sBase = this.sBase;
    const sGrow = this.sGrow;
    const sTint = this.sTint;
    const sDrag = this.sDrag;
    const sBrake = this.sBrake;
    const sFall = this.sFall;
    const sFloor = this.sFloor;
    const wx = WIND.x;
    const wz = WIND.z;
    let sChanged = this._smokeDirty;
    for (let i = 0; i < sLen; i++) {
      if (sAge[i] >= sLife[i]) continue;
      sAge[i] += dt;
      const u = sAge[i] / sLife[i];
      const i3 = i * 3;
      const i4 = i * 4;
      sChanged = true;
      if (u >= 1) {
        sParams[i4 + 1] = 0;
        sPos[i3 + 1] = -1000;
        continue;
      }
      sLive++;
      const k = Math.min(1, sDrag[i] * dt);
      sVel[i3] += (wx - sVel[i3]) * k;
      sVel[i3 + 2] += (wz - sVel[i3 + 2]) * k;
      if (sBrake[i] || sFall[i]) sVel[i3 + 1] += -sVel[i3 + 1] * Math.min(1, sBrake[i] * dt) - sFall[i] * dt;
      sPos[i3] += sVel[i3] * dt;
      sPos[i3 + 1] += sVel[i3 + 1] * dt;
      sPos[i3 + 2] += sVel[i3 + 2] * dt;
      const gY = sFloor[i * 2];
      if (sPos[i3 + 1] < gY) sPos[i3 + 1] = gY;
      const i2 = i * 2;
      const su = Math.sqrt(u);
      sParams[i4] = sGrow[i2] + (sGrow[i2 + 1] - sGrow[i2]) * su;
      // There within a tenth of a second, however long it hangs in the air after.
      const fadeIn = Math.min(1, Math.max(u / 0.12, sAge[i] / 0.1));
      sParams[i4 + 1] = sBase[i] * fadeIn * (1 - u * u * 0.88);
      sParams[i4 + 2] = u;
      const i6 = i * 6;
      sCol[i3] = sTint[i6] + (sTint[i6 + 3] - sTint[i6]) * u;
      sCol[i3 + 1] = sTint[i6 + 1] + (sTint[i6 + 4] - sTint[i6 + 1]) * u;
      sCol[i3 + 2] = sTint[i6 + 2] + (sTint[i6 + 5] - sTint[i6 + 2]) * u;
    }
    this._counts.smoke = sLive;
    this.smokeMesh.visible = sLive > 0;
    if (sChanged) {
      this.smokePosAttr.needsUpdate = true;
      this.smokeVelAttr.needsUpdate = true;
      this.smokeColAttr.needsUpdate = true;
      this.smokeParamsAttr.needsUpdate = true;
      this.smokeFloorAttr.needsUpdate = true;
      this._smokeDirty = false;
    }

    const fLen = this.nFire;
    let fLive = 0;
    const fPos = this.fPos;
    const fVel = this.fVel;
    const fSize = this.fSize;
    const fParams = this.fParams;
    const fAge = this.fAge;
    const fLife = this.fLife;
    const fBase = this.fBase;
    const fGrow = this.fGrow;
    const fk = Math.min(1, 1.4 * dt);
    let fChanged = this._fireDirty;
    for (let i = 0; i < fLen; i++) {
      if (fAge[i] >= fLife[i]) continue;
      fAge[i] += dt;
      const u = fAge[i] / fLife[i];
      const i3 = i * 3;
      const i4 = i * 4;
      fChanged = true;
      if (u >= 1) {
        fParams[i4] = 0;
        fPos[i3 + 1] = -1000;
        continue;
      }
      fLive++;
      fVel[i3] += (wx - fVel[i3]) * fk;
      fVel[i3 + 2] += (wz - fVel[i3 + 2]) * fk;
      fPos[i3] += fVel[i3] * dt;
      fPos[i3 + 1] += fVel[i3 + 1] * dt;
      fPos[i3 + 2] += fVel[i3 + 2] * dt;
      fSize[i4] = fGrow[i4] + (fGrow[i4 + 1] - fGrow[i4]) * u;
      fSize[i4 + 1] = fGrow[i4 + 2] + (fGrow[i4 + 3] - fGrow[i4 + 2]) * u;
      fParams[i4] = fBase[i];
      fParams[i4 + 1] = u;
    }
    this._counts.fire = fLive;
    this.fireMesh.visible = fLive > 0;
    if (fChanged) {
      this.firePosAttr.needsUpdate = true;
      this.fireTintAttr.needsUpdate = true;
      this.fireSizeAttr.needsUpdate = true;
      this.fireParamsAttr.needsUpdate = true;
      this._fireDirty = false;
    }

    const eLen = this.nEmber;
    let eLive = 0;
    const ePos = this.ePos;
    const eVel = this.eVel;
    const eAlpha = this.eAlpha;
    const eAge = this.eAge;
    const eLife = this.eLife;
    const eBase = this.eBase;
    const eSeed = this.eSeed;
    const ek = Math.min(1, 1.8 * dt);
    let eChanged = this._emberDirty;
    for (let i = 0; i < eLen; i++) {
      if (eAge[i] >= eLife[i]) continue;
      eAge[i] += dt;
      const u = eAge[i] / eLife[i];
      const i3 = i * 3;
      eChanged = true;
      if (u >= 1) {
        eAlpha[i] = 0;
        ePos[i3 + 1] = -1000;
        continue;
      }
      eLive++;
      const ph = eSeed[i] + eAge[i] * 7.5;
      eVel[i3] += (wx + Math.sin(ph) * 0.9 - eVel[i3]) * ek;
      eVel[i3 + 2] += (wz + Math.cos(ph * 1.13) * 0.9 - eVel[i3 + 2]) * ek;
      eVel[i3 + 1] -= 1.2 * dt;
      ePos[i3] += eVel[i3] * dt;
      ePos[i3 + 1] += eVel[i3 + 1] * dt;
      ePos[i3 + 2] += eVel[i3 + 2] * dt;
      eAlpha[i] = eBase[i] * (1 - u * u) * (0.72 + 0.28 * Math.sin(ph * 2.7));
    }
    this._counts.embers = eLive;
    this.emberPoints.visible = eLive > 0;
    if (eChanged) {
      this.emberPosAttr.needsUpdate = true;
      this.emberColAttr.needsUpdate = true;
      this.emberSizeAttr.needsUpdate = true;
      this.emberAlphaAttr.needsUpdate = true;
      this._emberDirty = false;
    }

    if (typeof performance !== 'undefined') this.lastStepMs = performance.now() - t0;
  }

  clear() {
    this.sAge.fill(99);
    this.fAge.fill(99);
    this.eAge.fill(99);
    this.sParams.fill(0);
    this.fParams.fill(0);
    this.eAlpha.fill(0);
    this.sPos.fill(-1000);
    this.fPos.fill(-1000);
    this.ePos.fill(-1000);
    this._smokeDirty = this._fireDirty = this._emberDirty = true;
    this._counts.smoke = this._counts.fire = this._counts.embers = 0;
    this.smokeMesh.visible = this.fireMesh.visible = this.emberPoints.visible = false;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.fireGeo.dispose();
    this.fireMat.dispose();
    this.emberGeo.dispose();
    this.emberMat.dispose();
  }
}
