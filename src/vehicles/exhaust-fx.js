/**
 * Exhaust and nitrous effects drawn from `s.fx` (`exhaust.js`) using the shared
 * `Puffs` particle system (`render/puffs.js`), camera-facing shader ribbons for
 * nitrous shock-diamond jets, bouncing velocity-aligned spark streaks, and one
 * additive flash mesh for backfire balls and road glow under the bumper.
 */

import * as THREE from 'three';
import { Puffs } from '../render/puffs.js';

/**
 * Where each car's pipes end, in body space: x (local +X is the car's left), y, z.
 * A body that carries its own `exhaust` list wins.
 * @type {Record<string, number[][]>}
 */
const TIPS = {
  hayate: [[-0.5, 0.27, -2.52]],
  rampart: [[0.62, 0.28, -2.81], [-0.62, 0.28, -2.81]],
  vespera: [[0.1, 0.39, -1.99], [-0.1, 0.39, -1.99], [0.26, 0.39, -1.99], [-0.26, 0.39, -1.99]],
  tsurugi: [[0.3, 0.34, -2.54], [-0.3, 0.34, -2.54], [0.54, 0.34, -2.54], [-0.54, 0.34, -2.54]],
  hachi: [[0.46, 0.222, -2.33]],
  senko: [[-0.44, 0.285, -2.235], [-0.585, 0.285, -2.235]],
  suzaku: [[-0.5, 0.285, -2.52]],
};

/** Where the engine lies under a lid behind the seats, and not under the hood (z). @type {Record<string, number>} */
const ENGINE_AT = { vespera: -1.25 };

const SPARKS = 64;
const SPARK_RATE = 80;
const SMOKE_HURT_RATE = 12;
const STEAM_RATE = 26;
const N2O_MIST_RATE = 26;
const BACKFIRE_DURATION = 0.1;
const N2O_BURST_TIME = 0.15;
const RIBBON_SEGS = 10;

const N2O_VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aDir;
attribute vec2 aRibbon;
attribute vec2 aStyle;
varying vec2 vUv;
varying float vLevel;
varying float vPipe;

void main() {
  vUv = uv;
  vLevel = aStyle.x;
  vPipe = aStyle.y;
  float halfW = aRibbon.y;
  if (vLevel <= 0.005 || halfW <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 toCam = cameraPosition - aCenter;
  float dist = length(toCam);
  vec3 viewDir = dist > 1e-4 ? toCam / dist : vec3(0.0, 0.0, 1.0);
  vec3 side = cross(aDir, viewDir);
  float sLen = length(side);
  if (sLen < 0.001) {
    side = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  } else {
    side /= sLen;
  }
  vec3 wp = aCenter + side * (aRibbon.x * halfW);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const N2O_FRAG = /* glsl */ `
uniform float uTime;
uniform float uBurst;
uniform float uHot;
varying vec2 vUv;
varying float vLevel;
varying float vPipe;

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

void main() {
  if (vLevel <= 0.005) discard;
  float u = vUv.x;
  float y = vUv.y * 2.0 - 1.0;

  float n = vnoise(vec2(u * 8.0 - uTime * 34.0 + vPipe * 2.7, y * 2.6 + vPipe));
  float ragged = (n - 0.5) * (0.28 + 0.5 * uHot) * smoothstep(0.05, 0.9, u);

  float env = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.62, 1.0, u));
  float widthShape = mix(0.62, 0.26, pow(u, 0.72)) * (1.0 + 0.42 * uBurst * (1.0 - u * 0.65));
  float ry = abs(y) / max(widthShape + ragged, 0.08);

  // Three to four shock diamonds shivering in place along the jet.
  float shiver = sin(uTime * 71.0 + vPipe) * 0.024 + sin(uTime * 119.0 + vPipe * 3.1) * 0.014;
  float wave = 0.5 + 0.5 * cos((u * 3.55 + shiver) * 6.2831853);
  float diamond = pow(wave, 4.0) * smoothstep(0.02, 0.14, u) * (1.0 - smoothstep(0.76, 0.99, u));
  float pinch = mix(0.24, 0.52, diamond);
  float knot = diamond * exp(-(ry * ry) / pinch);

  float core = exp(-(y * y) / (0.045 * (1.0 - 0.45 * u) + 0.012)) * (1.0 - smoothstep(0.0, 0.74, u));
  float sheath = exp(-(ry * ry) * 1.9) * env;
  float tip = smoothstep(0.55, 0.95, u) * (1.0 - smoothstep(0.92, 1.0, u)) * exp(-(ry * ry) * 2.6);

  vec3 cWhite = vec3(2.0, 2.05, 2.2);
  vec3 cBlue = vec3(0.14, 0.54, 1.75);
  vec3 cDiamond = vec3(0.75, 1.35, 2.2);
  vec3 cViolet = vec3(0.68, 0.18, 1.35);

  // A turbo's flame: white at the pipe, then yellow, orange and a dark red end, and more ragged.
  cBlue = mix(cBlue, mix(vec3(2.1, 0.95, 0.2), vec3(1.5, 0.28, 0.04), smoothstep(0.15, 0.85, u)), uHot);
  cDiamond = mix(cDiamond, vec3(2.4, 1.6, 0.6), uHot);
  cViolet = mix(cViolet, vec3(1.1, 0.16, 0.02), uHot);
  cWhite = mix(cWhite, vec3(2.5, 2.1, 1.4), uHot);

  vec3 col = cBlue * sheath * (0.95 + 0.35 * uBurst);
  col += cDiamond * knot * (1.45 + 0.45 * uBurst);
  col += cViolet * tip * 0.95;
  col += cWhite * core * (1.2 + 0.55 * uBurst);
  col *= vLevel;
  float lum = col.r + col.g + col.b;
  if (lum < 0.01) discard;
  gl_FragColor = vec4(col, 1.0);
}
`;

const FLASH_VERT = /* glsl */ `
attribute vec3 aCol;
attribute float aAlpha;
varying vec2 vUv;
varying vec3 vCol;
varying float vAlpha;
void main() {
  vUv = uv;
  vCol = aCol;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const FLASH_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
varying float vAlpha;
void main() {
  if (vAlpha <= 0.005) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float g = pow(1.0 - d, 2.1) * vAlpha;
  gl_FragColor = vec4(vCol * g, 1.0);
}
`;

const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _back = new THREE.Vector3();

const GREY_LIGHT = [0.52, 0.52, 0.55];
const GREY_DARK = [0.32, 0.32, 0.35];
const BLACK_COOL = [0.05, 0.05, 0.06];
const SOOT_HOT = [0.13, 0.115, 0.1];
const SOOT_COOL = [0.08, 0.078, 0.076];
const SMOG_HOT = [0.045, 0.036, 0.034];
const SMOG_COOL = [0.02, 0.02, 0.023];
const STEAM_HOT = [0.82, 0.85, 0.9];
const STEAM_COOL = [0.6, 0.63, 0.68];
const MIST_A = [0.62, 0.78, 1.0];
const MIST_B = [0.36, 0.5, 0.78];

/** The last stretch of a pipe, which says where it points (m). */
const PIPE = 0.35;

export class ExhaustFx {
  /** Where one of the pipes ends in the world now, any of them. */
  pipeAt() {
    return this._pipe(Math.floor(this.rand() * this.nPipes) % this.nPipes);
  }

  /**
   * @param {import('./models.js').CarModel} model
   * @param {Puffs | null} [puffs] optional shared Puffs pool (`DamageFx.puffs`)
   */
  constructor(model, puffs = null) {
    this.model = model;
    const own = /** @type {any} */ (model.def).exhaust;
    const tips = own || TIPS[model.spec.id] || [[0, 0.3, -model.spec.length / 2]];
    this.tips = tips.map((t) => new THREE.Vector3(t[0], t[1], t[2]));
    this.group = new THREE.Group();
    this.group.name = 'exhaust-fx';

    this.ownsPuffs = !puffs;
    this.puffs = puffs || new Puffs(this.group);

    this.nPipes = this.tips.length;

    // Camera-facing shader ribbons for nitrous jets (one draw call for every pipe).
    const vertsPerPipe = (RIBBON_SEGS + 1) * 2;
    const totalVerts = this.nPipes * vertsPerPipe;
    this.n2oCenter = new Float32Array(totalVerts * 3);
    this.n2oDir = new Float32Array(totalVerts * 3);
    this.n2oRibbon = new Float32Array(totalVerts * 2);
    this.n2oStyle = new Float32Array(totalVerts * 2);
    const n2oUv = new Float32Array(totalVerts * 2);
    const n2oIndex = [];
    for (let p = 0; p < this.nPipes; p++) {
      const base = p * vertsPerPipe;
      for (let i = 0; i <= RIBBON_SEGS; i++) {
        const u = i / RIBBON_SEGS;
        const v0 = base + i * 2;
        const v1 = v0 + 1;
        n2oUv[v0 * 2] = u;
        n2oUv[v0 * 2 + 1] = 0;
        n2oUv[v1 * 2] = u;
        n2oUv[v1 * 2 + 1] = 1;
        this.n2oRibbon[v0 * 2] = -1;
        this.n2oRibbon[v1 * 2] = 1;
        this.n2oStyle[v0 * 2 + 1] = p;
        this.n2oStyle[v1 * 2 + 1] = p;
        if (i < RIBBON_SEGS) {
          n2oIndex.push(v0, v1, v0 + 2, v0 + 2, v1, v1 + 2);
        }
      }
    }
    this.n2oGeo = new THREE.BufferGeometry();
    this.n2oGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(totalVerts * 3), 3));
    this.n2oGeo.setAttribute('uv', new THREE.BufferAttribute(n2oUv, 2));
    this.n2oCenterAttr = new THREE.BufferAttribute(this.n2oCenter, 3).setUsage(THREE.DynamicDrawUsage);
    this.n2oDirAttr = new THREE.BufferAttribute(this.n2oDir, 3).setUsage(THREE.DynamicDrawUsage);
    this.n2oRibbonAttr = new THREE.BufferAttribute(this.n2oRibbon, 2).setUsage(THREE.DynamicDrawUsage);
    this.n2oStyleAttr = new THREE.BufferAttribute(this.n2oStyle, 2).setUsage(THREE.DynamicDrawUsage);
    this.n2oGeo.setAttribute('aCenter', this.n2oCenterAttr);
    this.n2oGeo.setAttribute('aDir', this.n2oDirAttr);
    this.n2oGeo.setAttribute('aRibbon', this.n2oRibbonAttr);
    this.n2oGeo.setAttribute('aStyle', this.n2oStyleAttr);
    this.n2oGeo.setIndex(n2oIndex);
    this.n2oTimeUniform = { value: 0 };
    this.n2oBurstUniform = { value: 0 };
    this.hotUniform = { value: 0 };
    this.n2oMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.n2oTimeUniform, uBurst: this.n2oBurstUniform, uHot: this.hotUniform },
      vertexShader: N2O_VERT,
      fragmentShader: N2O_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.n2oMesh = new THREE.Mesh(this.n2oGeo, this.n2oMat);
    this.n2oMesh.frustumCulled = false;
    this.n2oMesh.renderOrder = 6;
    this.n2oMesh.visible = false;
    this.n2oMesh.name = 'exhaust-n2o';
    this.group.add(this.n2oMesh);

    // One additive flash mesh: tip white-hot balls + backfire ground flash + nitrous ground glow.
    this.flashQuads = this.nPipes + 2;
    const fVerts = this.flashQuads * 4;
    this.flashPos = new Float32Array(fVerts * 3).fill(-1000);
    this.flashCol = new Float32Array(fVerts * 3);
    this.flashAlpha = new Float32Array(fVerts);
    const fUv = new Float32Array(fVerts * 2);
    const fIdx = [];
    for (let q = 0; q < this.flashQuads; q++) {
      const b = q * 4;
      fUv.set([0, 0, 1, 0, 0, 1, 1, 1], b * 2);
      fIdx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    this.flashGeo = new THREE.BufferGeometry();
    this.flashPosAttr = new THREE.BufferAttribute(this.flashPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.flashColAttr = new THREE.BufferAttribute(this.flashCol, 3).setUsage(THREE.DynamicDrawUsage);
    this.flashAlphaAttr = new THREE.BufferAttribute(this.flashAlpha, 1).setUsage(THREE.DynamicDrawUsage);
    this.flashGeo.setAttribute('position', this.flashPosAttr);
    this.flashGeo.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));
    this.flashGeo.setAttribute('aCol', this.flashColAttr);
    this.flashGeo.setAttribute('aAlpha', this.flashAlphaAttr);
    this.flashGeo.setIndex(fIdx);
    this.flashMat = new THREE.ShaderMaterial({
      vertexShader: FLASH_VERT,
      fragmentShader: FLASH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      fog: false,
    });
    this.flashMesh = new THREE.Mesh(this.flashGeo, this.flashMat);
    this.flashMesh.frustumCulled = false;
    this.flashMesh.renderOrder = 3;
    this.flashMesh.visible = false;
    this.flashMesh.name = 'exhaust-flashes';
    this.flashMesh.onBeforeRender = (_r, _s, camera) => {
      if (this._tipFlashAlpha <= 0.005) return;
      _q.copy(camera.quaternion);
      _right.set(1, 0, 0).applyQuaternion(_q);
      _up.set(0, 1, 0).applyQuaternion(_q);
      const sz = this._tipFlashSize;
      for (let p = 0; p < this.nPipes; p++) {
        const tp = this._worldTips[p];
        this._writeQuad(p, tp.x, tp.y, tp.z, _right.x * sz, _right.y * sz, _right.z * sz, _up.x * sz, _up.y * sz, _up.z * sz, this._tipFlashCol, this._tipFlashAlpha);
      }
      this.flashPosAttr.needsUpdate = true;
      this.flashColAttr.needsUpdate = true;
      this.flashAlphaAttr.needsUpdate = true;
    };
    this.group.add(this.flashMesh);

    // Spark streaks: LineSegments along velocity that bounce once on the ground.
    this.sparkPos = new Float32Array(SPARKS * 2 * 3).fill(-1000);
    this.sparkCol = new Float32Array(SPARKS * 2 * 3);
    this.sparkAt = new Float32Array(SPARKS * 3);
    this.sparkVel = new Float32Array(SPARKS * 3);
    this.sparkLife = new Float32Array(SPARKS);
    this.sparkMax = new Float32Array(SPARKS).fill(1);
    this.sparkGround = new Float32Array(SPARKS);
    this.sparkBounced = new Uint8Array(SPARKS);
    this.sparkNext = 0;
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkPosAttr = new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sparkColAttr = new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage);
    this.sparkGeo.setAttribute('position', this.sparkPosAttr);
    this.sparkGeo.setAttribute('color', this.sparkColAttr);
    this.sparkMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.sparks = new THREE.LineSegments(this.sparkGeo, this.sparkMat);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 6;
    this.sparks.visible = false;
    this.sparks.name = 'exhaust-sparks';
    this.group.add(this.sparks);

    this._worldTips = this.tips.map(() => new THREE.Vector3());
    this._backs = this.tips.map(() => new THREE.Vector3(0, 0, -1));
    this._tipFlashAlpha = 0;
    this._tipFlashSize = 0.2;
    this._tipFlashCol = [2.0, 1.85, 1.3];

    this.lastPops = 0;
    this.lastGusts = 0;
    this.lastCoughs = 0;
    this.backfireTimer = 0;
    this.backfireStr = 0;
    this.backfireCool = 0;
    this.n2oTime = 0;
    this.n2oWasOn = false;
    this.n2oMistAcc = 0;
    this.sparkAcc = 0;
    this.smokeAcc = 0;
    this.steamAcc = 0;
    this.sickAcc = 0;
    this.clock = 0;
    this.seed = 7;
  }

  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** @param {number} q */
  _writeQuad(q, cx, cy, cz, rx, ry, rz, ux, uy, uz, col, alpha) {
    const o = q * 12;
    const pos = this.flashPos;
    pos[o] = cx - rx - ux; pos[o + 1] = cy - ry - uy; pos[o + 2] = cz - rz - uz;
    pos[o + 3] = cx + rx - ux; pos[o + 4] = cy + ry - uy; pos[o + 5] = cz + rz - uz;
    pos[o + 6] = cx - rx + ux; pos[o + 7] = cy - ry + uy; pos[o + 8] = cz - rz + uz;
    pos[o + 9] = cx + rx + ux; pos[o + 10] = cy + ry + uy; pos[o + 11] = cz + rz + uz;
    const c = this.flashCol;
    for (let k = 0; k < 4; k++) {
      c[o + k * 3] = col[0];
      c[o + k * 3 + 1] = col[1];
      c[o + k * 3 + 2] = col[2];
      this.flashAlpha[q * 4 + k] = alpha;
    }
  }

  _clearQuad(q) {
    const b = q * 4;
    for (let k = 0; k < 4; k++) this.flashAlpha[b + k] = 0;
  }

  /** Updates cached world positions of every pipe tip and the world rearward vector. */
  _syncTips() {
    this.model.group.updateMatrixWorld(true);
    const m = this.model.bodyRoot.matrixWorld;
    this.tips.forEach((t, i) => {
      const tip = this.model.bent(t.x, t.y, t.z, this._worldTips[i]);
      // A bent pipe points where its last stretch does, as far as the crushed body has not folded it up.
      this.model.bent(t.x, t.y, t.z + PIPE, _v);
      const slope = (/** @type {number} */ a, /** @type {number} */ b) => Math.max(-0.6, Math.min(0.6, (a - b) / PIPE));
      this._backs[i].set(slope(tip.x, _v.x), slope(tip.y, _v.y), -1).transformDirection(m);
      tip.applyMatrix4(m);
    });
    _dir.set(0, 0, -1).transformDirection(m);
    _back.copy(_dir);
  }

  /** The tip of pipe `p`, with `_back` the way it points. @param {number} p */
  _pipe(p) {
    _back.copy(this._backs[p]);
    return this._worldTips[p];
  }

  /**
   * Emits a 0.1 s backfire burst from every pipe: ragged orange tongue (4 to 6 sprites
   * covering 0.4 to 0.9 m), white-hot tip ball, ground flash and a grey smoke wisp.
   * @param {any} s @param {number} strength @param {number} groundY
   */
  _triggerBackfire(s, strength, groundY) {
    this.backfireTimer = BACKFIRE_DURATION;
    this.backfireStr = Math.max(0.35, Math.min(1, strength));
    this.backfireCool = 0.12;
    const svx = s.vx ?? 0;
    const svz = s.vz ?? 0;
    const len = 0.4 + 0.5 * this.backfireStr;
    const count = 4 + Math.floor(this.rand() * 3);
    for (let p = 0; p < this.nPipes; p++) {
      const tp = this._pipe(p);
      const [bx, by, bz] = [_back.x, _back.y, _back.z];
      for (let k = 0; k < count; k++) {
        const u = k / Math.max(1, count - 1);
        const d = 0.04 + u * len;
        const w = (0.28 - 0.12 * u) * (0.85 + 0.35 * this.backfireStr);
        const h = (0.34 - 0.1 * u) * (0.85 + 0.35 * this.backfireStr);
        const kick = 3.2 + 3.8 * u + 2.0 * this.rand();
        this.puffs.fire({
          x: tp.x + bx * d,
          y: tp.y + by * d - 0.06,
          z: tp.z + bz * d,
          vx: svx * 0.92 + bx * kick + (this.rand() - 0.5) * 0.7,
          vy: by * kick * 0.35 + 0.35 + 0.6 * this.rand(),
          vz: svz * 0.92 + bz * kick + (this.rand() - 0.5) * 0.7,
          life: 0.09 + 0.06 * this.rand(),
          w0: w,
          w1: w * 0.45,
          h0: h,
          h1: h * 0.55,
          alpha: (1.0 - 0.3 * u) * (0.8 + 0.25 * this.backfireStr),
          tint: u < 0.3 ? [1.25, 1.08, 0.85] : [1.05, 0.72, 0.4],
          groundY,
        });
      }
      this.puffs.smoke({
        x: tp.x + bx * (len * 0.55),
        y: tp.y + 0.04,
        z: tp.z + bz * (len * 0.55),
        vx: svx * 0.45 + bx * 1.4,
        vy: 0.65 + 0.4 * this.rand(),
        vz: svz * 0.45 + bz * 1.4,
        life: 0.65 + 0.35 * this.rand(),
        s0: 0.22,
        s1: 0.95,
        alpha: 0.24 + 0.16 * this.backfireStr,
        c0: GREY_LIGHT,
        c1: GREY_DARK,
        groundY,
        fire: 0.45,
      });
    }
  }

  /** A cough of a broken turbo: one great black cloud, wider than the car, with a flash of flame in it. @param {any} s @param {number} k how sick it is, 0 to 1 @param {number} groundY */
  _gust(s, k, groundY) {
    const [svx, svz] = [s.vx ?? 0, s.vz ?? 0];
    const [bx, bz] = [_dir.x, _dir.z];
    const mid = _mid.set(0, 0, 0);
    for (const tip of this._worldTips) mid.addScaledVector(tip, 1 / this.nPipes);
    const n = Math.round(16 + 26 * k);
    for (let i = 0; i < n; i++) {
      const side = (i / (n - 1)) * 2 - 1;
      const out = 2 + 8 * this.rand();
      const wide = side * (1.2 + 2.6 * k);
      this.puffs.smoke({
        x: mid.x + bz * side * 0.5 + bx * 0.9, y: mid.y + 0.1 + 0.3 * this.rand(), z: mid.z - bx * side * 0.5 + bz * 0.9,
        vx: svx * 0.86 + bx * out + bz * wide, vy: 0.7 + 2 * this.rand(), vz: svz * 0.86 + bz * out - bx * wide,
        life: 1.5 + 1.2 * this.rand(), s0: 1 + 0.5 * k, s1: 2.8 + 2.4 * k, alpha: 0.8 + 0.2 * k,
        c0: SMOG_HOT, c1: SMOG_COOL, spread: 0.3, groundY, fire: i % 4 ? 0 : 0.7, drag: 0.8, brake: 0.9,
      });
    }
    for (let i = 0; i < 3 + 3 * k; i++) {
      const out = 3 + 6 * this.rand();
      const size = (0.45 + 0.35 * this.rand()) * (0.6 + 0.5 * k);
      this.puffs.fire({
        x: mid.x + bx * 0.4, y: mid.y - 0.05, z: mid.z + bz * 0.4,
        vx: svx * 0.95 + bx * out, vy: 0.6 + 1.6 * this.rand(), vz: svz * 0.95 + bz * out,
        life: 0.16 + 0.14 * this.rand(), w0: size, w1: size * 1.5, h0: size, h1: size * 1.4, alpha: 1, tint: [1.2, 0.72, 0.35], spread: 1.1, groundY,
      });
    }
    this.backfireTimer = BACKFIRE_DURATION;
    this.backfireStr = 1;
  }

  /** A puff of a badly hurt engine: burnt oil and steam out of every pipe at once. @param {any} s @param {number} k how badly, 0 to 1 @param {number} groundY */
  _cough(s, k, groundY) {
    const n = Math.ceil((8 + 7 * k) / Math.sqrt(this.nPipes));
    for (let p = 0; p < this.nPipes; p++) {
      const tp = this._pipe(p);
      for (let i = 0; i < n; i++) {
        // The steam first: what comes later is drawn over it, and it rises out of the oil.
        const oil = i >= n * 0.35;
        const kick = 2 + 4 * this.rand();
        this.puffs.smoke({
          x: tp.x + _back.x * 0.12, y: tp.y + 0.04, z: tp.z + _back.z * 0.12,
          vx: (s.vx ?? 0) * 0.9 + _back.x * kick, vy: (oil ? 0.4 : 0.9) + 0.8 * this.rand(), vz: (s.vz ?? 0) * 0.9 + _back.z * kick,
          life: 0.8 + 0.8 * this.rand(), s0: 0.32, s1: 1.1 + 0.9 * k, alpha: oil ? 0.85 + 0.15 * k : 0.45,
          c0: oil ? SMOG_HOT : STEAM_HOT, c1: oil ? SMOG_COOL : STEAM_COOL, spread: 0.12, groundY, drag: 1.2,
        });
      }
    }
  }

  /** Steam out of the gaps round the hood, or round the lid where the engine lies behind the seats. @param {any} s @param {number} k 0 to 1 @param {number} dt @param {number} groundY */
  _steam(s, k, dt, groundY) {
    const { def, kit, spec, bodyRoot } = this.model;
    const front = def.glass.front[1];
    const mid = ENGINE_AT[spec.id] ?? front + (kit.zMax - front) * 0.45;
    this.steamAcc += STEAM_RATE * (0.35 + 0.65 * k) * dt;
    while (this.steamAcc >= 1) {
      this.steamAcc -= 1;
      const side = this.rand() < 0.5 ? 1 : -1;
      const z = mid + (this.rand() - 0.5) * 0.7;
      this.model.bent(side * spec.width * (0.26 + 0.08 * this.rand()), kit.topY(z) - 0.02, z, _v).applyMatrix4(bodyRoot.matrixWorld);
      this.puffs.smoke({
        x: _v.x, y: _v.y, z: _v.z,
        // It is torn off by the wind but not left behind at once, or it would only be seen at a stand.
        vx: (s.vx ?? 0) * 0.86, vy: 1.3 + 1.3 * this.rand(), vz: (s.vz ?? 0) * 0.86,
        life: 0.7 + 0.7 * this.rand(), s0: 0.16, s1: 0.8 + 0.7 * k, alpha: 0.26 + 0.24 * k,
        c0: STEAM_HOT, c1: STEAM_COOL, spread: 0.12, groundY, drag: 0.8,
      });
    }
  }

  /** @param {any} s @param {number} groundY */
  _emitSpark(s, groundY) {
    const i = this.sparkNext;
    this.sparkNext = (this.sparkNext + 1) % SPARKS;
    const tp = this._pipe(Math.floor(this.rand() * this.nPipes) % this.nPipes);
    const i3 = i * 3;
    const kick = 4 + 7 * this.rand();
    this.sparkAt[i3] = tp.x;
    this.sparkAt[i3 + 1] = tp.y;
    this.sparkAt[i3 + 2] = tp.z;
    this.sparkVel[i3] = (s.vx ?? 0) * 0.85 + _back.x * kick + (this.rand() - 0.5) * 3.2;
    this.sparkVel[i3 + 1] = 0.6 + 2.6 * this.rand();
    this.sparkVel[i3 + 2] = (s.vz ?? 0) * 0.85 + _back.z * kick + (this.rand() - 0.5) * 3.2;
    this.sparkMax[i] = this.sparkLife[i] = 0.28 + 0.38 * this.rand();
    this.sparkGround[i] = groundY;
    this.sparkBounced[i] = 0;
  }

  /**
   * @param {ReturnType<typeof import('./physics.js').createVehicleState> | any} s
   * @param {number} dt
   * @param {number} [groundY]
   */
  update(s, dt, groundY) {
    const fx = s.fx || {};
    const flame = fx.flame ?? 0;
    const sparks = fx.sparks ?? 0;
    const smoke = fx.smoke ?? 0;
    const hot = fx.turbo ?? 0;
    const sick = fx.sick ?? 0;
    // The turbo's flame is drawn by the nitrous' jets, hot and much longer; the nitrous burns in it.
    const n2o = Math.max(fx.n2o ?? 0, hot);
    const pops = fx.pops ?? 0;
    const steam = fx.steam ?? 0;
    const heat = fx.heat ?? 0;
    const gY = groundY ?? s.y ?? 0;

    this.clock += dt;
    this.backfireTimer = Math.max(0, this.backfireTimer - dt);
    this.backfireCool = Math.max(0, this.backfireCool - dt);

    const popped = pops !== this.lastPops;
    this.lastPops = pops;

    const gusted = (fx.gusts ?? 0) !== this.lastGusts;
    this.lastGusts = fx.gusts ?? 0;

    const coughed = (fx.coughs ?? 0) !== this.lastCoughs;
    this.lastCoughs = fx.coughs ?? 0;

    const wantN2o = n2o > 0.03;
    if (wantN2o && !this.n2oWasOn) this.n2oTime = 0;
    if (wantN2o) this.n2oTime += dt;
    else this.n2oTime = 0;
    this.n2oWasOn = wantN2o;

    const needTips = popped || gusted || coughed || steam > 0.02 || sick > 0.02 || flame > 0.03 || wantN2o || sparks > 0.01 || smoke > 0.02 || heat > 0.1 || this.backfireTimer > 0;
    if (needTips) this._syncTips();
    if (gusted) this._gust(s, fx.gust ?? 1, gY);
    if (coughed) this._cough(s, fx.cough ?? 1, gY);
    if (steam > 0.02) this._steam(s, steam, dt, gY);
    else this.steamAcc = 0;

    if ((popped || (flame > 0.32 && this.backfireCool <= 0)) && hot < 0.5) {
      this._triggerBackfire(s, Math.max(flame, fx.level ?? 0.7), gY);
    }

    // A broken turbo smokes all the time it works; its great clouds are `_gust`.
    if (sick > 0.02) {
      this.sickAcc += (28 + 44 * sick) * (0.55 + 0.45 * Math.sin(this.clock * 23)) * dt;
      while (this.sickAcc >= 1) {
        this.sickAcc -= 1;
        const tp = this._pipe(Math.floor(this.rand() * this.nPipes) % this.nPipes);
        const kick = 1.5 + 3.5 * this.rand();
        this.puffs.smoke({
          x: tp.x + _back.x * 0.1,
          y: tp.y + 0.05,
          z: tp.z + _back.z * 0.1,
          // It hangs on to the car, or it would be behind the camera before anybody sees it.
          vx: (s.vx ?? 0) * 0.78 + _back.x * kick,
          vy: 0.5 + 1.1 * this.rand(),
          vz: (s.vz ?? 0) * 0.78 + _back.z * kick,
          life: 1.5 + 1.1 * this.rand(),
          s0: 0.45,
          s1: 2 + 1.2 * sick,
          alpha: 0.4 + 0.28 * sick,
          c0: SOOT_HOT,
          c1: SOOT_COOL,
          spread: 0.45,
          groundY: gY,
          fire: 0.12,
        });
      }
    } else this.sickAcc = 0;

    // Thin grey smoke of a hurt engine or a hot load.
    const smokeRate = Math.max(smoke * SMOKE_HURT_RATE, heat > 0.35 ? (heat - 0.35) * 6 : 0);
    if (smokeRate > 0.05) {
      this.smokeAcc += smokeRate * dt;
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        const tp = this._pipe(Math.floor(this.rand() * this.nPipes) % this.nPipes);
        const kick = 0.7 + 1.5 * this.rand();
        this.puffs.smoke({
          x: tp.x + _back.x * 0.08,
          y: tp.y + 0.06,
          z: tp.z + _back.z * 0.08,
          vx: (s.vx ?? 0) * 0.45 + _back.x * kick,
          vy: 0.55 + 0.5 * this.rand(),
          vz: (s.vz ?? 0) * 0.45 + _back.z * kick,
          life: smoke > 0.4 ? 1.7 + 0.9 * this.rand() : 1.2 + 0.8 * this.rand(),
          s0: smoke > 0.4 ? 0.42 : 0.26,
          s1: 1.55 + 1.2 * smoke,
          alpha: 0.2 + 0.6 * Math.max(smoke, heat * 0.35),
          c0: smoke > 0.45 ? BLACK_COOL : GREY_LIGHT,
          c1: GREY_DARK,
          spread: 0.16,
          groundY: gY,
          fire: 0,
        });
      }
    } else {
      this.smokeAcc = 0;
    }

    // Nitrous ribbons (0.5 to 0.9 m, a turbo's under 2 (0.96.8, Jc: less of it), longer with speed, wider burst during first 0.15 s) + pale blue mist.
    const burst = wantN2o && this.n2oTime < N2O_BURST_TIME ? 1 - this.n2oTime / N2O_BURST_TIME : 0;
    if (wantN2o) {
      const spd = Math.hypot(s.vx ?? 0, s.vz ?? 0);
      // AFTERBURNER: whoever is behind should see what will burn them.
      const grown = s.run?.flame ? 1.8 : 1;
      const len = grown * (0.5 + 0.4 * Math.min(1, spd / 80)) * (0.45 + 0.55 * n2o) * (1 + (0.8 + 0.3 * this.rand()) * hot);
      const baseHalfW = grown * (0.09 + 0.04 * n2o) * (1 + 0.5 * burst) * (1 + 0.7 * hot);
      const vertsPerPipe = (RIBBON_SEGS + 1) * 2;
      for (let p = 0; p < this.nPipes; p++) {
        const tp = this._pipe(p);
        const base = p * vertsPerPipe;
        for (let i = 0; i <= RIBBON_SEGS; i++) {
          const u = i / RIBBON_SEGS;
          const cx = tp.x + _back.x * (u * len);
          const cy = tp.y + _back.y * (u * len);
          const cz = tp.z + _back.z * (u * len);
          const v0 = base + i * 2;
          const v1 = v0 + 1;
          const i3 = v0 * 3;
          this.n2oCenter[i3] = cx; this.n2oCenter[i3 + 1] = cy; this.n2oCenter[i3 + 2] = cz;
          this.n2oCenter[i3 + 3] = cx; this.n2oCenter[i3 + 4] = cy; this.n2oCenter[i3 + 5] = cz;
          this.n2oDir[i3] = _back.x; this.n2oDir[i3 + 1] = _back.y; this.n2oDir[i3 + 2] = _back.z;
          this.n2oDir[i3 + 3] = _back.x; this.n2oDir[i3 + 4] = _back.y; this.n2oDir[i3 + 5] = _back.z;
          this.n2oRibbon[v0 * 2 + 1] = baseHalfW;
          this.n2oRibbon[v1 * 2 + 1] = baseHalfW;
          this.n2oStyle[v0 * 2] = n2o;
          this.n2oStyle[v1 * 2] = n2o;
        }
      }
      this.n2oCenterAttr.needsUpdate = true;
      this.n2oDirAttr.needsUpdate = true;
      this.n2oRibbonAttr.needsUpdate = true;
      this.n2oStyleAttr.needsUpdate = true;
      this.n2oTimeUniform.value = this.clock;
      this.n2oBurstUniform.value = burst;
      this.hotUniform.value = hot;
      this.n2oMesh.visible = true;

      if (hot > 0.3 && this.rand() < 22 * dt) {
        const tp = this._pipe(Math.floor(this.rand() * this.nPipes) % this.nPipes);
        const kick = 5 + 5 * this.rand();
        this.puffs.fire({
          x: tp.x + _back.x * len * 0.6, y: tp.y - 0.05, z: tp.z + _back.z * len * 0.6,
          vx: (s.vx ?? 0) * 0.9 + _back.x * kick, vy: 0.5 + 0.8 * this.rand(), vz: (s.vz ?? 0) * 0.9 + _back.z * kick,
          life: 0.12 + 0.08 * this.rand(), w0: 0.3, w1: 0.5, h0: 0.32, h1: 0.5, alpha: 0.7, tint: [1.2, 0.75, 0.35], groundY: gY,
        });
      }
      this.n2oMistAcc += N2O_MIST_RATE * n2o * (1 - hot) * dt;
      while (this.n2oMistAcc >= 1) {
        this.n2oMistAcc -= 1;
        const tp = this._pipe(Math.floor(this.rand() * this.nPipes) % this.nPipes);
        this.puffs.smoke({
          x: tp.x + _back.x * (len * 0.72),
          y: tp.y + _back.y * (len * 0.72),
          z: tp.z + _back.z * (len * 0.72),
          vx: (s.vx ?? 0) * 0.4 + _back.x * (2.6 + 2.0 * this.rand()),
          vy: 0.25 + 0.35 * this.rand(),
          vz: (s.vz ?? 0) * 0.4 + _back.z * (2.6 + 2.0 * this.rand()),
          life: 0.42 + 0.08 * this.rand(),
          s0: 0.26,
          s1: 1.35,
          alpha: 0.24 * n2o,
          c0: MIST_A,
          c1: MIST_B,
          spread: 0.14,
          groundY: gY,
        });
      }
    } else {
      this.n2oMesh.visible = false;
      this.n2oMistAcc = 0;
    }

    // Flashes: white-hot tip ball + orange ground flash (backfire) + blue ground glow (nitrous).
    const bfFade = this.backfireTimer > 0 ? this.backfireTimer / BACKFIRE_DURATION : 0;
    const tipAmt = Math.max(bfFade * (0.75 + 0.25 * this.backfireStr), hot * 0.6, heat > 0.4 ? (heat - 0.4) * 0.28 : 0);
    const orangeGround = Math.max(bfFade * 0.14, hot * (0.24 + 0.08 * this.rand()));
    const blueGround = wantN2o && hot < 0.1 ? n2o * (0.13 + 0.08 * burst) : 0;
    this._tipFlashAlpha = tipAmt;
    if (tipAmt > 0.005 || orangeGround > 0.005 || blueGround > 0.005) {
      if (tipAmt <= 0.005) {
        for (let p = 0; p < this.nPipes; p++) this._clearQuad(p);
      }
      this._tipFlashSize = 0.17 + 0.07 * bfFade;
      this._tipFlashCol = bfFade > 0.1 ? [2.1, 1.9, 1.35] : [1.8, 1.0, 0.35];
      _back.copy(_dir);
      _v.set(0, 0, 0);
      for (const tip of this._worldTips) _v.addScaledVector(tip, 1 / this.nPipes);
      _v.addScaledVector(_back, 0.45);
      const qOrange = this.nPipes;
      const qBlue = this.nPipes + 1;
      const sideX = -_back.z;
      const sideZ = _back.x;
      if (orangeGround > 0.005) {
        this._writeQuad(qOrange, _v.x, gY + 0.035, _v.z, sideX * (0.85 + 0.75 * hot), 0, sideZ * (0.85 + 0.75 * hot), _back.x * (1.1 + 1.5 * hot), 0, _back.z * (1.1 + 1.5 * hot), [1.45, 0.62, 0.16], orangeGround);
      } else this._clearQuad(qOrange);
      if (blueGround > 0.005) {
        _mid.copy(_v).addScaledVector(_back, 0.45);
        this._writeQuad(qBlue, _mid.x, gY + 0.032, _mid.z, sideX * 1.0, 0, sideZ * 1.0, _back.x * 1.6, 0, _back.z * 1.6, [0.22, 0.65, 1.85], blueGround);
      } else this._clearQuad(qBlue);
      this.flashPosAttr.needsUpdate = true;
      this.flashColAttr.needsUpdate = true;
      this.flashAlphaAttr.needsUpdate = true;
      this.flashMesh.visible = true;
    } else {
      this.flashMesh.visible = false;
    }

    // Spark streaks with one ground bounce.
    if (sparks > 0.01) {
      this.sparkAcc += sparks * SPARK_RATE * dt;
      while (this.sparkAcc >= 1) {
        this.sparkAcc -= 1;
        this._emitSpark(s, gY);
      }
    } else {
      this.sparkAcc = 0;
    }
    let sparksLive = false;
    for (let i = 0; i < SPARKS; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      const i3 = i * 3;
      const i6 = i * 6;
      if (this.sparkLife[i] <= 0) {
        this.sparkPos[i6 + 1] = this.sparkPos[i6 + 4] = -1000;
        this.sparkCol[i6] = this.sparkCol[i6 + 1] = this.sparkCol[i6 + 2] = 0;
        this.sparkCol[i6 + 3] = this.sparkCol[i6 + 4] = this.sparkCol[i6 + 5] = 0;
        continue;
      }
      sparksLive = true;
      this.sparkVel[i3 + 1] -= 9.81 * dt;
      this.sparkAt[i3] += this.sparkVel[i3] * dt;
      this.sparkAt[i3 + 1] += this.sparkVel[i3 + 1] * dt;
      this.sparkAt[i3 + 2] += this.sparkVel[i3 + 2] * dt;
      const floor = this.sparkGround[i] + 0.02;
      if (this.sparkAt[i3 + 1] <= floor && this.sparkVel[i3 + 1] < 0) {
        this.sparkAt[i3 + 1] = floor;
        if (!this.sparkBounced[i]) {
          this.sparkBounced[i] = 1;
          this.sparkVel[i3 + 1] = -this.sparkVel[i3 + 1] * 0.45;
          this.sparkVel[i3] *= 0.72;
          this.sparkVel[i3 + 2] *= 0.72;
        } else {
          this.sparkVel[i3 + 1] = 0;
          this.sparkVel[i3] *= 0.85;
          this.sparkVel[i3 + 2] *= 0.85;
        }
      }
      const vx = this.sparkVel[i3];
      const vy = this.sparkVel[i3 + 1];
      const vz = this.sparkVel[i3 + 2];
      const spd = Math.hypot(vx, vy, vz) || 1;
      const streak = Math.max(0.15, Math.min(0.4, spd * 0.03));
      const x = this.sparkAt[i3];
      const y = this.sparkAt[i3 + 1];
      const z = this.sparkAt[i3 + 2];
      this.sparkPos[i6] = x;
      this.sparkPos[i6 + 1] = y;
      this.sparkPos[i6 + 2] = z;
      this.sparkPos[i6 + 3] = x - (vx / spd) * streak;
      this.sparkPos[i6 + 4] = y - (vy / spd) * streak;
      this.sparkPos[i6 + 5] = z - (vz / spd) * streak;
      const k = Math.max(0, this.sparkLife[i] / this.sparkMax[i]);
      this.sparkCol[i6] = 1.6 * k;
      this.sparkCol[i6 + 1] = (0.7 + 0.55 * k) * k;
      this.sparkCol[i6 + 2] = (0.2 + 0.45 * k * k) * k;
      this.sparkCol[i6 + 3] = 0.9 * k;
      this.sparkCol[i6 + 4] = 0.22 * k * k;
      this.sparkCol[i6 + 5] = 0.03 * k * k;
    }
    this.sparks.visible = sparksLive || sparks > 0.01;
    if (sparksLive || sparks > 0.01) {
      this.sparkPosAttr.needsUpdate = true;
      this.sparkColAttr.needsUpdate = true;
    }

    if (this.ownsPuffs) this.puffs.step(dt);
  }

  dispose() {
    this.n2oGeo.dispose();
    this.n2oMat.dispose();
    this.flashGeo.dispose();
    this.flashMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    if (this.ownsPuffs) this.puffs.dispose();
  }
}
