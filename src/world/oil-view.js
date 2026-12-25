/**
 * Oil slick decals: one instanced mesh 2 cm above the road, oriented once per
 * slick from four ground corner samples. Noise erodes the rim so slicks are
 * irregular and blend together, while `psxUniforms` mirror the sky and nearest
 * lamps like `wet` in `psx.js` with a faint grazing-angle rainbow sheen.
 */

import * as THREE from 'three';
import { BEAMS, psxUniforms } from '../render/psx.js';
import { OIL, oilDryFactor } from './oil.js';

const LIFT = 0.055;
const MARGIN = 2.55;

const OIL_VERT = /* glsl */ `
attribute vec4 aOil;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying float vSeed;
varying float vFade;
varying float vThick;

void main() {
  vThick = aOil.w;
  vUv = uv;
  vSeed = aOil.x;
  vFade = aOil.y;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const OIL_FRAG = /* glsl */ `
uniform vec3 uEnvSky;
uniform vec3 uEnvHorizon;
uniform float uLamp;
uniform sampler2D uPoolLights;
uniform sampler2D uPoolCells;
uniform vec4 uPoolGrid;
uniform float uPoolsOn;
uniform vec4 uBeamPos[${BEAMS}];
uniform vec4 uBeamDir[${BEAMS}];
uniform vec4 uBeamCol[${BEAMS}];
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying float vSeed;
varying float vFade;
varying float vThick;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm3(vec2 p) {
  float s = 0.0;
  float amp = 0.55;
  s += amp * vnoise(p); p = p * 2.06 + vec2(19.3, 41.7); amp *= 0.5;
  s += amp * vnoise(p); p = p * 2.04 + vec2(7.9, 13.1); amp *= 0.5;
  s += amp * vnoise(p);
  return s;
}

vec3 oilReflectLamp(vec3 p, vec3 n, vec3 viewDir, vec3 lp, float range, vec3 col, float spot) {
  vec3 dv = lp - p;
  float d = length(dv);
  if (d >= range || d < 0.01) return vec3(0.0);
  vec3 l = dv / d;
  float r = d / range;
  float e;
  if (spot > 0.5) {
    float cone = smoothstep(0.32, 0.68, l.y);
    e = mix(0.18, 1.0, cone) * (1.0 - r * r) * (1.0 - r * r);
  } else {
    e = (1.0 - r) * (1.0 - r);
  }
  vec3 h = normalize(l + viewDir);
  float spec = pow(max(dot(n, h), 0.0), 42.0);
  vec2 toLamp = lp.xz - p.xz;
  vec2 hv = normalize((lp.xz - cameraPosition.xz) + vec2(1e-4, 0.0));
  float along = dot(toLamp, hv);
  float crossD = toLamp.x * hv.y - toLamp.y * hv.x;
  float streak = exp(-(crossD * crossD) / 0.55) * smoothstep(-1.5, 0.8, along) * (1.0 - smoothstep(0.0, range * 0.85, along));
  return col * (spec * 1.6 + streak * 0.95) * e * uLamp;
}

void main() {
  if (vFade <= 0.005) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float dist = length(p);
  if (dist > 1.0) discard;

  vec2 np = p * 2.6 + vec2(vSeed * 1.7, vSeed * 0.9);
  float n = fbm3(np);
  float warp = fbm3(np * 0.72 + vec2(5.2, -3.1));
  float rim = dist + (0.42 - n) * 0.5 + (0.42 - warp) * 0.42;
  float dryCut = mix(0.86, 0.28, 1.0 - vFade);
  float edge = (1.0 - smoothstep(dryCut - 0.13, dryCut, rim)) * (1.0 - smoothstep(0.86, 0.99, dist));
  float inner = 1.0 - smoothstep(0.15, dryCut - 0.16, rim);
  float a = edge * mix(0.84, 0.96, inner) * clamp(vFade * 1.35, 0.0, 1.0);
  if (a < 0.015) discard;

  vec3 nrm = normalize(vWorldN);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(viewDir, nrm), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 3.2);
  float grazing = pow(1.0 - ndv, 2.0);

  vec3 base = mix(vec3(0.016, 0.012, 0.009), vec3(0.006, 0.005, 0.005), inner);
  vec3 skyRefl = mix(uEnvSky, uEnvHorizon, fres) * (0.08 + 0.6 * fres);

  vec3 lampRefl = vec3(0.0);
  if (uPoolsOn > 0.5) {
    vec2 c = floor((vWorldPos.xz - uPoolGrid.xy) / uPoolGrid.z);
    if (c.x >= 0.0 && c.y >= 0.0 && c.x < uPoolGrid.w && c.y < uPoolGrid.w) {
      for (int t = 0; t < 3; t++) {
        vec4 ids = texelFetch(uPoolCells, ivec2(int(c.x) * 3 + t, int(c.y)), 0);
        for (int k = 0; k < 4; k++) {
          float id = ids[k];
          if (id < 0.0) break;
          int i = int(id + 0.5);
          ivec2 at = ivec2((i % 1024) * 2, i / 1024);
          vec4 L0 = texelFetch(uPoolLights, at, 0);
          vec4 L1 = texelFetch(uPoolLights, at + ivec2(1, 0), 0);
          lampRefl += oilReflectLamp(vWorldPos, nrm, viewDir, L0.xyz, L0.w, L1.rgb, L1.w);
        }
      }
    }
  }
  for (int b = 0; b < ${BEAMS}; b++) {
    vec4 B = uBeamPos[b];
    if (B.w <= 0.0) break;
    vec3 dv = B.xyz - vWorldPos;
    float d = length(dv);
    if (d >= B.w || d < 0.01) continue;
    vec3 l = dv / d;
    float cone = smoothstep(uBeamDir[b].w, mix(uBeamDir[b].w, 1.0, 0.45), dot(-l, uBeamDir[b].xyz));
    vec3 h = normalize(l + viewDir);
    float r = d / B.w;
    float spec = pow(max(dot(nrm, h), 0.0), 90.0) * cone * (1.0 - r) * (1.0 - r) * 0.5;
    lampRefl += uBeamCol[b].rgb * spec * (0.4 + 0.6 * uLamp);
  }

  float lum = dot(skyRefl + lampRefl, vec3(0.2126, 0.7152, 0.0722));
  float film = fbm3(np * 1.45 + vec2(vSeed * 0.4, 2.1)) * 1.7 + ndv * 3.1 + vSeed * 0.3;
  vec3 rainbow = 0.5 + 0.5 * cos(film * 6.2831853 + vec3(0.0, 2.094, 4.189));
  float sheen = grazing * mix(0.32, 0.58, 1.0 - inner) * clamp(0.14 + lum * 1.3, 0.0, 1.0);

  vec3 col = base + skyRefl * mix(0.55, 1.0, inner) + lampRefl * 1.4 + rainbow * sheen * 0.2;
  // The oil of a weapon has to be seen to be feared, on a dark road too: black, with veins of color in its skin.
  col += vThick * rainbow * vec3(0.8, 0.75, 1.0) * smoothstep(0.52, 0.8, fbm3(np * 0.9 + 3.7)) * (0.1 + 0.32 * grazing);
  float fogDepth = length(vWorldPos - cameraPosition);
  float fogFactor = smoothstep(fogNear, fogFar, fogDepth);
  col = mix(col, fogColor, fogFactor);
  gl_FragColor = vec4(col, a);
}
`;

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class OilView {
  /**
   * @param {THREE.Object3D} parent
   * @param {(x: number, z: number, y: number) => number} [groundAt]
   */
  constructor(parent, groundAt = () => 0) {
    this.groundAt = groundAt;
    this._cache = new WeakMap();
    this._lastVersion = -1;

    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    this.oilAttr = new THREE.InstancedBufferAttribute(new Float32Array(OIL.max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aOil', this.oilAttr);

    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uEnvSky: psxUniforms.uEnvSky,
          uEnvHorizon: psxUniforms.uEnvHorizon,
          uLamp: psxUniforms.uLamp,
          uPoolLights: psxUniforms.uPoolLights,
          uPoolCells: psxUniforms.uPoolCells,
          uPoolGrid: psxUniforms.uPoolGrid,
          uPoolsOn: psxUniforms.uPoolsOn,
          uBeamPos: psxUniforms.uBeamPos,
          uBeamDir: psxUniforms.uBeamDir,
          uBeamCol: psxUniforms.uBeamCol,
        },
      ]),
      vertexShader: OIL_VERT,
      fragmentShader: OIL_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -24,
      fog: true,
    });
    this.mat.uniforms.uEnvSky = psxUniforms.uEnvSky;
    this.mat.uniforms.uEnvHorizon = psxUniforms.uEnvHorizon;
    this.mat.uniforms.uLamp = psxUniforms.uLamp;
    this.mat.uniforms.uPoolLights = psxUniforms.uPoolLights;
    this.mat.uniforms.uPoolCells = psxUniforms.uPoolCells;
    this.mat.uniforms.uPoolGrid = psxUniforms.uPoolGrid;
    this.mat.uniforms.uPoolsOn = psxUniforms.uPoolsOn;
    this.mat.uniforms.uBeamPos = psxUniforms.uBeamPos;
    this.mat.uniforms.uBeamDir = psxUniforms.uBeamDir;
    this.mat.uniforms.uBeamCol = psxUniforms.uBeamCol;

    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, OIL.max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    this.mesh.name = 'oil-slicks';
    parent.add(this.mesh);
  }

  /**
   * Computes and caches the sloped decal matrix for a slick from four ground corners.
   * @param {import('./oil.js').OilSlick} s
   */
  _matrixFor(s) {
    let entry = this._cache.get(s);
    if (entry && entry.r === s.r) return entry.mat;
    const r = s.r;
    const g = this.groundAt;
    const h00 = g(s.x - r, s.z - r, s.y);
    const h10 = g(s.x + r, s.z - r, s.y);
    const h01 = g(s.x - r, s.z + r, s.y);
    const h11 = g(s.x + r, s.z + r, s.y);
    const hMid = (h00 + h10 + h01 + h11) * 0.25 + LIFT;
    const dHx = ((h10 + h11) - (h00 + h01)) * 0.5;
    const dHz = ((h01 + h11) - (h00 + h10)) * 0.5;
    _x.set(2 * r, dHx, 0).normalize();
    _z.set(0, dHz, 2 * r).normalize();
    _y.crossVectors(_z, _x).normalize();
    _z.crossVectors(_x, _y).normalize();
    const span = r * MARGIN;
    const mat = new THREE.Matrix4().makeBasis(
      _x.multiplyScalar(span),
      _y.clone(),
      _z.multiplyScalar(span),
    );
    mat.setPosition(s.x, hMid, s.z);
    entry = { r, mat };
    this._cache.set(s, entry);
    return mat;
  }

  /** @param {import('./oil.js').OilSlicks} slicks */
  update(slicks) {
    const list = slicks.list;
    const count = Math.min(list.length, OIL.max);
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    if (count === 0) {
      this._lastVersion = slicks.version;
      return;
    }
    const rebuild = this._lastVersion !== slicks.version;
    const arr = this.oilAttr.array;
    let drying = false;
    for (let i = 0; i < count; i++) {
      const s = list[i];
      if (rebuild) {
        _m.copy(this._matrixFor(s));
        this.mesh.setMatrixAt(i, _m);
      }
      const dry = oilDryFactor(s.age);
      if (dry < 1) drying = true;
      arr[i * 4] = s.seed;
      arr[i * 4 + 1] = dry * s.amount;
      arr[i * 4 + 2] = s.r;
      arr[i * 4 + 3] = s.hold > 2 ? 1 : 0;
    }
    if (rebuild) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this._lastVersion = slicks.version;
    }
    if (rebuild || drying) this.oilAttr.needsUpdate = true;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}
