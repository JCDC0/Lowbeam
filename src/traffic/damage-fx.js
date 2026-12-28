/**
 * Fire, smoke, explosions, glass shards, rim scrape sparks and tire marks for
 * damaged cars (traffic, police, racers, and the player). Built on the shared
 * `Puffs` particle system (`render/puffs.js`):
 *  - Any agent with `destroyed` or `totaled` burns for 25 s by `wreckAge`
 *    (flames from engine + windows for the first 12 s, then low flames + thick
 *    black smoke leaning with the wind).
 *  - Player `totaled` burns the same way; `dead` smokes with small hood flames.
 *  - The two nearest fires export `{ x, y, z, power }` in `fires` so the
 *    orchestrator can feed them into the light pools.
 *  - `burst(x, y, z, kind, size)` blows something up; how is in `blasts.js`, what it throws (drops of burning
 *    fuel, crumbs of asphalt, marks on the road, flashes) is kept here.
 *  - `glass(x, y, z, vx, vz, n)` scatters bright falling shards.
 *  - `scrape(x, y, z, vx, vz)` emits a sheet of bouncing spark streaks.
 */

import * as THREE from 'three';
import { Puffs } from '../render/puffs.js';
import { DAMAGE, health, isUnit } from '../police/units.js';
import { TOPPLE } from './sim.js';
import { MOST_PARTS, glowOf, planBlast, stepBlast } from './blasts.js';
import { SkidMarks } from '../render/skids.js';
import { playerSlide, agentSlide } from '../render/skid-rules.js';

/** Only cars this close lay marks and smoke, meters. */
const SKID_RANGE = 220;
/** A slide harder than this smokes; the smoke's puffs per second at a full slide. */
const SMOKE_FROM = 0.45;
const SMOKE_RATE = 26;
/** The player's rear wheels: meters behind the center and half the track. */
const PLAYER_REAR = 1.3;
const PLAYER_HALF_TRACK = 0.76;
/** Cars farther than this from the camera make no smoke or fire, meters. */
const RANGE = 170;
const BURN_PEAK = 12;
const BURN_END = 25;
const GLASS_POOL = 240;
const SCRAPE_POOL = 280;
const FLASH_POOL = 16;
const BLAST_POOL = 24;
const DROP_POOL = 96;
const SCORCH_POOL = 24;
/** Seconds a scorch mark stays on the road. */
const SCORCH_FADE = 45;
/** A drop of burning fuel falls at this rate (m/s2), and lights a lick of flame as often as this in the air and on the road (s). */
const DROP_FALL = 14;
const DROP_LICKS = [0.045, 0.15];
/** A streak is as long as it flies in so many seconds. */
const STREAK_TIME = 0.075;

const GREY = [0.36, 0.36, 0.39];
const GREY_DARK = [0.22, 0.22, 0.25];
const TIRE_WHITE = [0.64, 0.64, 0.66];
const TIRE_GREY = [0.42, 0.42, 0.45];
const DUST_LIGHT = [0.68, 0.64, 0.56];
const DUST_DARK = [0.38, 0.35, 0.31];
const DARK = [0.06, 0.055, 0.06];
const DARK_SOOT = [0.035, 0.035, 0.04];
const TURBO_CORE = [2.5, 2.1, 1.4];
const TURBO_ORANGE = [2.1, 0.95, 0.2];
const TURBO_RED = [1.5, 0.28, 0.04];
const _tSmoke = { x: 0, y: 0, z: 0, vx: 0, vy: 0.4, vz: 0, life: 0.7, s0: 0.22, s1: 0.95, alpha: 0.62, c0: DARK, c1: GREY, spread: 0.14, groundY: 0, drag: 2 };
const _tFire = { x: 0, y: 0, z: 0, vx: 0, vy: 0.15, vz: 0, life: 0.14, w0: 0.24, w1: 0.1, h0: 0.34, h1: 0.14, alpha: 0.95, tint: TURBO_ORANGE, spread: 0.08, groundY: 0 };
const _tEmber = { x: 0, y: 0, z: 0, vx: 0, vy: 0.6, vz: 0, life: 0.26, size: 0.07, color: TURBO_RED, spread: 0.14 };

/** Up to 2 nearest active fires `{ x, y, z, power }` mirrored from the active `DamageFx`. @type {{ x: number, y: number, z: number, power: number }[]} */
export const fires = [];

const BURST_FLASH_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aParam;
varying vec2 vUv;
varying float vAlpha;
varying float vWhite;
varying float vSeed;
void main() {
  vUv = uv;
  float size = aParam.x;
  vAlpha = aParam.y;
  vWhite = aParam.z;
  vSeed = fract(aPos.x * 7.31 + aPos.z * 3.77) * 6.2831853;
  if (vAlpha <= 0.005 || size <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = aPos + (camRight * position.x + camUp * position.y) * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const BURST_FLASH_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
varying float vWhite;
varying float vSeed;
void main() {
  if (vAlpha <= 0.005) discard;
  float d = length(vUv * 2.0 - 1.0);
  if (d > 1.0) discard;
  // Ragged: tongues of light of all lengths, never a ball.
  float turn = atan(vUv.y - 0.5, vUv.x - 0.5);
  float ray = 0.52 + 0.2 * sin(turn * 5.0 + vSeed) + 0.16 * sin(turn * 11.0 - vSeed * 2.3) + 0.12 * sin(turn * 23.0 + vSeed * 5.1);
  d = min(1.0, d / max(0.28, ray + 0.12));
  float core = pow(1.0 - d, 1.7);
  vec3 col = mix(vec3(1.5, 0.55, 0.12), vec3(2.4, 2.1, 1.45), pow(1.0 - d, 3.0));
  vec3 white = vec3(3.0, 2.9, 2.6) * smoothstep(0.75, 0.3, d) + vec3(1.7, 1.3, 0.8) * core;
  gl_FragColor = vec4(mix(col * core, white, vWhite) * vAlpha, 1.0);
}
`;

const SCORCH_VERT = /* glsl */ `
attribute vec4 aAt;
attribute vec4 aHow;
varying vec2 vAt;
varying float vAge;
varying float vSeed;
void main() {
  vAt = position.xz;
  vAge = aHow.z;
  vSeed = aHow.w;
  vec2 off = position.xz * aAt.w;
  vec3 wp = aAt.xyz + vec3(off.x, off.x * aHow.x + off.y * aHow.y + 0.035, off.y);
  gl_Position = vAge >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const SCORCH_FRAG = /* glsl */ `
varying vec2 vAt;
varying float vAge;
varying float vSeed;
float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float d = length(vAt);
  if (d > 1.0) discard;
  float turn = atan(vAt.y, vAt.x);
  // Rays of soot, thrown out from the middle.
  float ray = vnoise(vec2(turn * 5.0 + vSeed, d * 1.6)) * 0.6 + vnoise(vAt * 5.0 + vSeed) * 0.4;
  float soot = smoothstep(0.0, 0.5, 1.0 - d - ray * 0.62 + 0.18) * (1.0 - smoothstep(0.85, 1.0, d));
  float gone = 1.0 - smoothstep(0.55, 1.0, vAge);
  // Its cracks glow for the first seconds.
  float crack = abs(vnoise(vAt * 7.0 + vSeed * 2.0) - 0.5) + 0.5 * abs(vnoise(vAt * 17.0 - vSeed) - 0.5);
  float hot = exp(-vAge * ${(SCORCH_FADE / 1.2).toFixed(1)}) * (1.0 - smoothstep(0.03, 0.09, crack)) * (1.0 - smoothstep(0.25, 0.7, d));
  float a = clamp(soot * 0.92 * gone + hot, 0.0, 1.0);
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(vec3(0.012, 0.011, 0.011), vec3(1.6, 0.42, 0.06), hot), a);
}
`;

/** A lick of flame on burning fuel, filled anew for each. */
const LICK = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.3, w0: 0.5, w1: 0.3, h0: 0.7, h1: 0.4, alpha: 1, tint: [1.05, 0.8, 0.55], groundY: 0 };
const GLASS = new THREE.Color(0xd8f0ff);
const CRUMB = new THREE.Color(0x1b1916);

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

function makeGlassGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.045, 0, -0.03,
    0.055, 0, -0.01,
    0.0, 0, 0.05,
  ], 3));
  g.computeVertexNormals();
  return g;
}

export class DamageFx {
  /** @param {THREE.Object3D} parent @param {(x: number, z: number, y: number) => number} [groundAt] the road's height, for what falls and lies on it */
  constructor(parent, groundAt) {
    this.groundAt = groundAt;
    this.group = new THREE.Group();
    this.group.name = 'damage-fx';
    parent.add(this.group);

    this.puffs = new Puffs(this.group);
    this.skids = new SkidMarks(parent);
    /** Up to 2 nearest active fires `{ x, y, z, power }`. @type {{ x: number, y: number, z: number, power: number }[]} */
    this.fires = [];
    this._nearest = [0, 1].map(() => ({ x: 0, y: 0, z: 0, power: 0, d2: 0 }));
    this._nFires = 0;
    this._seen = new Set();
    this._live = new Set();

    /** @type {Map<number | string, number>} emission owed per car */
    this.owed = new Map();
    /** @type {Map<number | string, number>} ember emission owed per burning car */
    this.emberOwed = new Map();
    /** Each car's yaw last frame, for its turn rate, and its tire smoke owed. @type {Map<number | string, { yaw: number, owed: number }>} */
    this.tires = new Map();
    /** Explosions (`burst`); a slot is free when it is not `live`. @type {import('./blasts.js').Blast[]} */
    this.bursts = Array.from({ length: BLAST_POOL }, () => ({ live: false, shape: 'mushroom', x: 0, y: 0, z: 0, ground: 0, gx: 0, gz: 0, yaw: 0, size: 1, vx: 0, vz: 0, age: 0, done: new Uint8Array(MOST_PARTS) }));
    /** How the last two cars went up. @type {string[]} */
    this.lastShape = [];
    /** @type {import('./blasts.js').Painter} */
    this.painter = {
      rand: () => this._rand(),
      smoke: (o) => this.puffs.smoke(o),
      fire: (o) => this.puffs.fire(o),
      ember: (o) => this.puffs.ember(o),
      flash: (x, y, z, size, life, white) => this._flash(x, y, z, size, life, white),
      scorch: (b, r) => this._scorch(b, r),
      streak: (x, y, z, vx, vy, vz, life, b) => this._streak(x, y, z, vx, vy, vz, life, b.ground, STREAK_TIME),
      crumb: (x, y, z, vx, vy, vz, b) => this._shard(x, y, z, vx, vy, vz, b.ground, 0.8 + 1.2 * this._rand(), CRUMB),
      drop: (x, y, z, vx, vy, vz, burn, b) => this._drop(x, y, z, vx, vy, vz, burn, b),
    };
    this.playerBurnAge = 0;
    this.clock = 0;
    this._seed = 0x9e3779b9;

    // Explosion flash quads (1 draw call).
    this.fPos = new Float32Array(FLASH_POOL * 3).fill(-1000);
    this.fParam = new Float32Array(FLASH_POOL * 3);
    this.fSize = new Float32Array(FLASH_POOL);
    this.fAge = new Float32Array(FLASH_POOL).fill(99);
    this.fLife = new Float32Array(FLASH_POOL).fill(0.24);
    this.fNext = 0;
    this.flashGeo = new THREE.InstancedBufferGeometry();
    this.flashGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    this.flashGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    this.flashGeo.setIndex([0, 1, 2, 2, 1, 3]);
    this.flashGeo.instanceCount = FLASH_POOL;
    this.flashPosAttr = new THREE.InstancedBufferAttribute(this.fPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.flashParamAttr = new THREE.InstancedBufferAttribute(this.fParam, 3).setUsage(THREE.DynamicDrawUsage);
    this.flashGeo.setAttribute('aPos', this.flashPosAttr);
    this.flashGeo.setAttribute('aParam', this.flashParamAttr);
    this.flashMat = new THREE.ShaderMaterial({
      vertexShader: BURST_FLASH_VERT,
      fragmentShader: BURST_FLASH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.flashMesh = new THREE.Mesh(this.flashGeo, this.flashMat);
    this.flashMesh.frustumCulled = false;
    this.flashMesh.renderOrder = 7;
    this.flashMesh.visible = false;
    this.flashMesh.name = 'damage-flash';
    this.group.add(this.flashMesh);

    // Burning fuel: where each drop is, how it flies, the slope it lands on, and how long it burns there.
    this.dAt = new Float32Array(DROP_POOL * 3);
    this.dVel = new Float32Array(DROP_POOL * 3);
    this.dBurn = new Float32Array(DROP_POOL);
    this.dNext = new Float32Array(DROP_POOL);
    this.dDown = new Uint8Array(DROP_POOL);
    this.dSize = new Float32Array(DROP_POOL);
    this.dFloor = new Float32Array(DROP_POOL * 3);
    this.dropNext = 0;

    // Scorch marks (1 draw call).
    this.oAt = new Float32Array(SCORCH_POOL * 4);
    this.oHow = new Float32Array(SCORCH_POOL * 4).fill(1);
    this.scorchNext = 0;
    this.scorchGeo = new THREE.InstancedBufferGeometry();
    this.scorchGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1], 3));
    this.scorchGeo.setIndex([0, 1, 2, 2, 1, 3]);
    this.scorchGeo.instanceCount = SCORCH_POOL;
    this.scorchAtAttr = new THREE.InstancedBufferAttribute(this.oAt, 4).setUsage(THREE.DynamicDrawUsage);
    this.scorchHowAttr = new THREE.InstancedBufferAttribute(this.oHow, 4).setUsage(THREE.DynamicDrawUsage);
    this.scorchGeo.setAttribute('aAt', this.scorchAtAttr);
    this.scorchGeo.setAttribute('aHow', this.scorchHowAttr);
    this.scorchMat = new THREE.ShaderMaterial({ vertexShader: SCORCH_VERT, fragmentShader: SCORCH_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    this.scorchMesh = new THREE.Mesh(this.scorchGeo, this.scorchMat);
    this.scorchMesh.frustumCulled = false;
    this.scorchMesh.renderOrder = 1;
    this.scorchMesh.visible = false;
    this.scorchMesh.name = 'damage-scorch';
    this.group.add(this.scorchMesh);

    // Glass shards and crumbs of asphalt (1 draw call).
    this.gPos = new Float32Array(GLASS_POOL * 3);
    this.gVel = new Float32Array(GLASS_POOL * 3);
    this.gRot = new Float32Array(GLASS_POOL * 3);
    this.gSpin = new Float32Array(GLASS_POOL * 3);
    this.gGround = new Float32Array(GLASS_POOL);
    this.gAge = new Float32Array(GLASS_POOL).fill(99);
    this.gLife = new Float32Array(GLASS_POOL).fill(2.4);
    this.gBounced = new Uint8Array(GLASS_POOL);
    this.gScale = new Float32Array(GLASS_POOL).fill(1);
    /** @type {THREE.Color[]} */
    this.gColor = Array(GLASS_POOL).fill(GLASS);
    this.gNext = 0;
    this.glassGeo = makeGlassGeometry();
    this.glassMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      fog: true,
    });
    this.glassMesh = new THREE.InstancedMesh(this.glassGeo, this.glassMat, GLASS_POOL);
    this.glassMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GLASS_POOL * 3), 3);
    this.glassMesh.frustumCulled = false;
    this.glassMesh.count = 0;
    this.glassMesh.visible = false;
    this.glassMesh.name = 'damage-glass';
    this.group.add(this.glassMesh);

    // Scrape spark streaks (1 draw call).
    this.spPos = new Float32Array(SCRAPE_POOL * 2 * 3).fill(-1000);
    this.spCol = new Float32Array(SCRAPE_POOL * 2 * 3);
    this.spAt = new Float32Array(SCRAPE_POOL * 3);
    this.spVel = new Float32Array(SCRAPE_POOL * 3);
    this.spLife = new Float32Array(SCRAPE_POOL);
    this.spMax = new Float32Array(SCRAPE_POOL).fill(1);
    this.spGround = new Float32Array(SCRAPE_POOL);
    this.spBounced = new Uint8Array(SCRAPE_POOL);
    /** Seconds of its own flight a streak is long; 0 for the sparks of a scrape. */
    this.spLong = new Float32Array(SCRAPE_POOL);
    this.spNext = 0;
    this.scrapeGeo = new THREE.BufferGeometry();
    this.scrapePosAttr = new THREE.BufferAttribute(this.spPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.scrapeColAttr = new THREE.BufferAttribute(this.spCol, 3).setUsage(THREE.DynamicDrawUsage);
    this.scrapeGeo.setAttribute('position', this.scrapePosAttr);
    this.scrapeGeo.setAttribute('color', this.scrapeColAttr);
    this.scrapeMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.scrapeLines = new THREE.LineSegments(this.scrapeGeo, this.scrapeMat);
    this.scrapeLines.frustumCulled = false;
    this.scrapeLines.renderOrder = 6;
    this.scrapeLines.visible = false;
    this.scrapeLines.name = 'damage-scrape';
    this.group.add(this.scrapeLines);
  }

  _rand() {
    this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  /**
   * Emits a burst of ground dust puffs around `(x, y, z)`.
   * @param {number} x @param {number} y @param {number} z @param {number} [n]
   */
  dust(x, y, z, n = 14) {
    for (let i = 0; i < n; i++) {
      const a = this._rand() * Math.PI * 2;
      const spd = 0.6 + 1.8 * this._rand();
      this.puffs.smoke({
        x,
        y: y + 0.35,
        z,
        vx: Math.cos(a) * spd,
        vy: 0.7 + 0.7 * this._rand(),
        vz: Math.sin(a) * spd,
        life: 1.4,
        s0: 0.9,
        s1: 3.4,
        alpha: 0.42,
        c0: DUST_LIGHT,
        c1: DUST_DARK,
        spread: 2.6,
        groundY: y,
      });
    }
  }

  /**
   * Blows something up. A car goes up in one of five ways (`CAR_SHAPES`), never the same as the one before it.
   * @param {number} x @param {number} y the middle of it @param {number} z
   * @param {import('./blasts.js').BlastKind} [kind] @param {number} [size]
   * @param {{ yaw?: number, vx?: number, vz?: number, length?: number }} [of] the vehicle it was: which way it points, how fast it goes and how long it is
   */
  burst(x, y, z, kind = 'car', size = 1, { yaw = this._rand() * Math.PI * 2, vx = 0, vz = 0, length = 4.5 } = {}) {
    const at = (/** @type {number} */ px, /** @type {number} */ pz, /** @type {number} */ other) => {
      const h = this.groundAt?.(px, pz, y) ?? other;
      // Beside a deck the ground is somewhere else altogether.
      return Math.abs(h - other) < 1.5 ? h : other;
    };
    const ground = this.groundAt ? this.groundAt(x, z, y) : y - 0.5;
    const [gx, gz] = [(at(x + 2, z, ground) - at(x - 2, z, ground)) / 4, (at(x, z + 2, ground) - at(x, z - 2, ground)) / 4];
    const plan = planBlast(kind, () => this._rand(), this.lastShape, length);
    if (kind === 'car' || kind === 'heavy') {
      this.lastShape.push(plan[plan.length - 1].shape);
      if (this.lastShape.length > 2) this.lastShape.shift();
    }
    for (const { shape, along, wait, size: k } of plan) {
      let b = this.bursts[0];
      for (const other of this.bursts) {
        if (!other.live) {
          b = other;
          break;
        }
        if (other.age > b.age) b = other;
      }
      const [dx, dz] = [Math.sin(yaw) * along, Math.cos(yaw) * along];
      const climb = gx * dx + gz * dz;
      Object.assign(b, { live: true, shape, x: x + dx, y: Math.max(y, ground + 0.15) + climb, z: z + dz, ground: ground + climb, gx, gz, yaw, size: k * size, vx: vx * 0.7, vz: vz * 0.7, age: -wait });
      b.done.fill(0);
      if (!wait) stepBlast(b, 0, this.painter);
    }
    return plan[0].shape;
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} size meters across @param {number} life seconds @param {number} white 0 to 1 */
  _flash(x, y, z, size, life, white) {
    const f = this.fNext;
    this.fNext = (this.fNext + 1) % FLASH_POOL;
    this.fPos[f * 3] = x;
    this.fPos[f * 3 + 1] = y;
    this.fPos[f * 3 + 2] = z;
    this.fAge[f] = 0;
    this.fLife[f] = life;
    this.fSize[f] = size;
    this.fParam[f * 3] = size * 0.7;
    this.fParam[f * 3 + 1] = 1.2;
    this.fParam[f * 3 + 2] = white;
    this.flashMesh.visible = true;
  }

  /** @param {import('./blasts.js').Blast} b @param {number} r meters */
  _scorch(b, r) {
    const i = this.scorchNext * 4;
    this.scorchNext = (this.scorchNext + 1) % SCORCH_POOL;
    this.oAt[i] = b.x;
    this.oAt[i + 1] = b.ground;
    this.oAt[i + 2] = b.z;
    this.oAt[i + 3] = r;
    this.oHow[i] = b.gx;
    this.oHow[i + 1] = b.gz;
    this.oHow[i + 2] = 0;
    this.oHow[i + 3] = this._rand() * 40;
    this.scorchMesh.visible = true;
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vy @param {number} vz @param {number} burn seconds on the road @param {import('./blasts.js').Blast} b */
  _drop(x, y, z, vx, vy, vz, burn, b) {
    const i = this.dropNext;
    this.dropNext = (i + 1) % DROP_POOL;
    const i3 = i * 3;
    this.dAt[i3] = x;
    this.dAt[i3 + 1] = y;
    this.dAt[i3 + 2] = z;
    this.dVel[i3] = vx;
    this.dVel[i3 + 1] = vy;
    this.dVel[i3 + 2] = vz;
    this.dBurn[i] = burn;
    this.dNext[i] = 0;
    this.dDown[i] = 0;
    this.dSize[i] = b.size * (0.7 + 0.8 * this._rand());
    // The plane of the road under the blast, as height, slopes and place.
    this.dFloor[i * 3] = b.ground - b.gx * b.x - b.gz * b.z;
    this.dFloor[i * 3 + 1] = b.gx;
    this.dFloor[i * 3 + 2] = b.gz;
  }

  /** Fuel in the air trails fire, falls, and burns down where it lies. @param {number} dt */
  _stepDrops(dt) {
    for (let i = 0; i < DROP_POOL; i++) {
      if (this.dBurn[i] <= 0) continue;
      const i3 = i * 3;
      const down = this.dDown[i];
      if (down) this.dBurn[i] -= dt;
      else {
        this.dVel[i3 + 1] -= DROP_FALL * dt;
        for (let k = 0; k < 3; k++) this.dAt[i3 + k] += this.dVel[i3 + k] * dt;
        const floor = this.dFloor[i * 3] + this.dFloor[i * 3 + 1] * this.dAt[i3] + this.dFloor[i * 3 + 2] * this.dAt[i3 + 2];
        if (this.dAt[i3 + 1] <= floor + 0.03) {
          this.dAt[i3 + 1] = floor + 0.03;
          this.dDown[i] = 1;
        }
      }
      this.dNext[i] -= dt;
      if (this.dNext[i] > 0) continue;
      this.dNext[i] = DROP_LICKS[down] * (0.8 + 0.4 * this._rand());
      const k = this.dSize[i] * (down ? 0.5 + 0.5 * Math.min(1, this.dBurn[i]) : 1);
      const l = LICK;
      l.x = this.dAt[i3];
      l.y = this.dAt[i3 + 1];
      l.z = this.dAt[i3 + 2];
      l.vx = down ? 0 : this.dVel[i3] * 0.25;
      l.vy = down ? 0.7 : this.dVel[i3 + 1] * 0.25;
      l.vz = down ? 0 : this.dVel[i3 + 2] * 0.25;
      l.life = down ? 0.34 : 0.2;
      l.w0 = (down ? 1.05 : 0.75) * k;
      l.w1 = (down ? 0.6 : 0.3) * k;
      l.h0 = (down ? 1.15 : 0.9) * k;
      l.h1 = (down ? 1.1 : 0.4) * k;
      l.groundY = l.y - 0.3;
      this.puffs.fire(l);
    }
  }

  /** A light for the road, if it is among the two nearest. @param {number} x @param {number} y @param {number} z @param {number} power @param {number} d2 */
  _light(x, y, z, power, d2) {
    const [a, b] = this._nearest;
    let slot = b;
    if (this._nFires === 0) slot = a;
    else if (d2 < a.d2) {
      Object.assign(b, a);
      slot = a;
    } else if (this._nFires > 1 && d2 >= b.d2) return;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.power = power;
    slot.d2 = d2;
    this._nFires = Math.min(2, this._nFires + 1);
  }

  /**
   * Bright little shards of broken glass that scatter and fall.
   * @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vz @param {number} [n] @param {number} [groundY]
   */
  glass(x, y, z, vx, vz, n = 14, groundY = y - 1.0) {
    const count = Math.min(n, GLASS_POOL);
    for (let k = 0; k < count; k++) {
      const a = this._rand() * Math.PI * 2;
      const spd = 1.6 + 4.4 * this._rand();
      const px = x + (this._rand() - 0.5) * 0.4;
      const py = y + (this._rand() - 0.5) * 0.25;
      const pz = z + (this._rand() - 0.5) * 0.4;
      this._shard(px, py, pz, vx * 0.5 + Math.cos(a) * spd, 1.2 + 2.8 * this._rand(), vz * 0.5 + Math.sin(a) * spd, groundY, 1, GLASS);
    }
  }

  /** One bit that tumbles down. @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vy @param {number} vz @param {number} groundY @param {number} scale @param {THREE.Color} color */
  _shard(x, y, z, vx, vy, vz, groundY, scale, color) {
    const i = this.gNext;
    this.gNext = (this.gNext + 1) % GLASS_POOL;
    const i3 = i * 3;
    this.gPos[i3] = x;
    this.gPos[i3 + 1] = y;
    this.gPos[i3 + 2] = z;
    this.gVel[i3] = vx;
    this.gVel[i3 + 1] = vy;
    this.gVel[i3 + 2] = vz;
    for (let k = 0; k < 3; k++) {
      this.gRot[i3 + k] = this._rand() * Math.PI * 2;
      this.gSpin[i3 + k] = (this._rand() - 0.5) * 16;
    }
    this.gGround[i] = groundY;
    this.gAge[i] = 0;
    this.gLife[i] = 2.0 + 1.0 * this._rand();
    this.gBounced[i] = 0;
    this.gScale[i] = scale;
    this.gColor[i] = color;
    this.glassMesh.visible = true;
  }

  /** One spark or streak. @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vy @param {number} vz @param {number} life @param {number} groundY @param {number} long */
  _streak(x, y, z, vx, vy, vz, life, groundY, long) {
    const i = this.spNext;
    this.spNext = (this.spNext + 1) % SCRAPE_POOL;
    const i3 = i * 3;
    this.spAt[i3] = x;
    this.spAt[i3 + 1] = y;
    this.spAt[i3 + 2] = z;
    this.spVel[i3] = vx;
    this.spVel[i3 + 1] = vy;
    this.spVel[i3 + 2] = vz;
    this.spMax[i] = this.spLife[i] = life;
    this.spGround[i] = groundY;
    this.spBounced[i] = 0;
    this.spLong[i] = long;
    this.scrapeLines.visible = true;
  }

  /**
   * Sheet of spark streaks for a metal rim scraping along the road.
   * @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vz
   */
  scrape(x, y, z, vx, vz) {
    const spd = Math.hypot(vx, vz);
    const bx = spd > 0.2 ? -vx / spd : 0;
    const bz = spd > 0.2 ? -vz / spd : -1;
    const count = 8;
    for (let k = 0; k < count; k++) {
      const kick = Math.max(4, spd * 0.55) + 4.5 * this._rand();
      this._streak(
        x + (this._rand() - 0.5) * 0.14, y + 0.05, z + (this._rand() - 0.5) * 0.14,
        bx * kick + (this._rand() - 0.5) * 3.4, 0.7 + 2.4 * this._rand(), bz * kick + (this._rand() - 0.5) * 3.4,
        0.24 + 0.3 * this._rand(), y, 0,
      );
    }
  }

  /**
   * One car's rear tires this frame: marks while it slides, smoke in a hard slide.
   * @param {number | string} id @param {number} x @param {number} y @param {number} z @param {number} yaw
   * @param {number} back meters from the center to the rear axle @param {number} half half the track
   * @param {number} amount how hard it slides, 0 to 1 @param {number} speed m/s @param {number} dt
   */
  tiresOf(id, x, y, z, yaw, back, half, amount, speed, dt) {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = x - fx * back;
    const rz = z - fz * back;
    const lx = fz * half;
    const lz = -fx * half;
    this.skids.tire(`${id}:l`, rx + lx, y, rz + lz, amount);
    this.skids.tire(`${id}:r`, rx - lx, y, rz - lz, amount);
    const t = this.tires.get(id);
    if (!t || amount < SMOKE_FROM || speed < 5) {
      if (t) t.owed = 0;
      return;
    }
    t.owed += SMOKE_RATE * ((amount - SMOKE_FROM) / (1 - SMOKE_FROM)) * dt;
    while (t.owed >= 1) {
      t.owed -= 1;
      const side = this._rand() < 0.5 ? 1 : -1;
      this.puffs.smoke({
        x: rx + lx * side,
        y: y + 0.32,
        z: rz + lz * side,
        vy: 0.55 + 0.35 * this._rand(),
        life: 1.45,
        s0: 0.5,
        s1: 2.5,
        alpha: 0.18 + 0.22 * amount,
        c0: TIRE_WHITE,
        c1: TIRE_GREY,
        spread: 0.45,
        groundY: y,
      });
    }
  }

  /**
   * Emits flames, black smoke and embers for a car burning at age `age` (0..25 s).
   * @param {number | string} id @param {number} x @param {number} y @param {number} z @param {number} yaw
   * @param {number} length @param {number} width @param {number} height @param {number} age @param {number} dt
   * @param {boolean} engineOnly
   */
  _emitBurn(id, x, y, z, yaw, length, width, height, age, dt, engineOnly) {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = fz;
    const lz = -fx;
    const hood = length * 0.3;
    const hx = x + fx * hood;
    const hz = z + fz * hood;

    const peak = age < BURN_PEAK;
    const rate = engineOnly ? 16 : peak ? 34 : 16;
    let owed = (this.owed.get(id) || 0) + rate * dt;
    while (owed >= 1) {
      owed -= 1;
      if (engineOnly) {
        this.puffs.fire({
          x: hx,
          y: y + height * 0.55,
          z: hz,
          vy: 1.3 + 0.7 * this._rand(),
          life: 0.35 + 0.18 * this._rand(),
          w0: 0.75,
          w1: 0.5,
          h0: 1.0,
          h1: 0.8,
          alpha: 0.8,
          spread: 0.55,
          groundY: y,
        });
        if (this._rand() < 0.75) {
          this.puffs.smoke({
            x: hx,
            y: y + height * 0.78,
            z: hz,
            vy: 1.8 + 0.8 * this._rand(),
            life: 2.0,
            s0: 0.5,
            s1: 2.8,
            alpha: 0.65,
            c0: DARK,
            c1: GREY_DARK,
            spread: 0.55,
            groundY: y,
            fire: 0.65,
          });
        }
      } else if (peak) {
        // First 12 s: flames from both the engine bay and out of the cabin windows.
        const fromWindow = this._rand() < 0.55;
        let px = hx;
        let py = y + height * 0.55;
        let pz = hz;
        if (fromWindow) {
          const side = this._rand() < 0.5 ? 1 : -1;
          px = x + lx * side * (width * 0.46) + fx * ((this._rand() - 0.5) * length * 0.28);
          py = y + height * 0.62;
          pz = z + lz * side * (width * 0.46) + fz * ((this._rand() - 0.5) * length * 0.28);
        }
        this.puffs.fire({
          x: px,
          y: py,
          z: pz,
          vy: 2.1 + 1.2 * this._rand(),
          life: 0.5 + 0.3 * this._rand(),
          w0: fromWindow ? 1.0 : 1.35,
          w1: 0.8,
          h0: fromWindow ? 1.5 : 2.0,
          h1: 1.3,
          alpha: 0.8,
          spread: fromWindow ? 0.25 : width * 0.5,
          groundY: y,
        });
        if (this._rand() < 0.55) {
          this.puffs.smoke({
            x: x + fx * (this._rand() - 0.3) * length * 0.4,
            y: y + height * 0.95,
            z: z + fz * (this._rand() - 0.3) * length * 0.4,
            vy: 2.4 + 1.1 * this._rand(),
            life: 2.8 + 0.9 * this._rand(),
            s0: 0.9,
            s1: 4.1,
            alpha: 0.82,
            c0: DARK,
            c1: DARK_SOOT,
            spread: 0.85,
            groundY: y,
            fire: 0.95,
          });
        }
      } else {
        // 12 to 25 s: low flames and thick black smoke leaning with the wind.
        const k = 1 - Math.max(0, (age - BURN_PEAK) / (BURN_END - BURN_PEAK));
        if (this._rand() < 0.55 + 0.3 * k) {
          this.puffs.fire({
            x: hx + (this._rand() - 0.5) * width * 0.55,
            y: y + height * 0.45,
            z: hz + (this._rand() - 0.5) * width * 0.55,
            vy: 1.1 + 0.6 * this._rand(),
            life: 0.34 + 0.16 * this._rand(),
            w0: 0.6 + 0.4 * k,
            w1: 0.4,
            h0: 0.8 + 0.6 * k,
            h1: 0.6,
            alpha: 0.72 + 0.18 * k,
            groundY: y,
          });
        }
        this.puffs.smoke({
          x: x + fx * hood * 0.45,
          y: y + height * 0.78,
          z: z + fz * hood * 0.45,
          vy: 2.3 + 0.9 * this._rand(),
          life: 3.1 + 1.0 * this._rand(),
          s0: 0.95,
          s1: 4.2,
          alpha: 0.86 * (0.55 + 0.45 * k),
          c0: DARK,
          c1: DARK_SOOT,
          spread: 0.85,
          groundY: y,
          fire: 0.35 * k,
          drag: 1.5,
        });
      }
    }
    this.owed.set(id, owed);

    const eRate = engineOnly ? 2 : peak ? 10 : 3;
    let eOwed = (this.emberOwed.get(id) || 0) + eRate * dt;
    while (eOwed >= 1) {
      eOwed -= 1;
      this.puffs.ember({
        x: hx,
        y: y + height * 0.75,
        z: hz,
        vy: 2.4 + 2.4 * this._rand(),
        spread: engineOnly ? 0.35 : width * 0.65,
      });
    }
    this.emberOwed.set(id, eOwed);
  }

  /** @param {number} idKey @param {number} base */
  _flicker(idKey, base) {
    const a = 0.5 + 0.5 * Math.sin(this.clock * 17.3 + idKey * 3.17);
    const b = 0.5 + 0.5 * Math.sin(this.clock * 31.1 + idKey * 7.41);
    return base * (0.76 + 0.24 * a * (0.65 + 0.35 * b));
  }

  /**
   * @param {number} dt
   * @param {import('./sim.js').Agent[]} agents
   * @param {{ x: number, z: number, y?: number, yaw?: number, speed?: number, totaled?: boolean, dead?: boolean, wreckAge?: number }} focus
   */
  update(dt, agents, focus) {
    this.clock += dt;
    const seen = this._seen;
    seen.clear();
    this._nFires = 0;

    for (const a of agents) {
      const anyA = /** @type {any} */ (a);
      const burning = !!a.destroyed || !!anyA.totaled;
      const age = a.wreckAge ?? 0;
      const dx = a.x - focus.x;
      const dz = a.z - focus.z;
      if (Math.abs(dx) > RANGE || Math.abs(dz) > RANGE) continue;

      if (burning) {
        if (age >= BURN_END) continue;
        seen.add(a.id);
        this._emitBurn(a.id, a.x, a.y, a.z, a.yaw, a.kind.length, a.kind.width, a.kind.height, age, dt, false);
        const fade = age < BURN_PEAK ? 1 : 1 - 0.6 * ((age - BURN_PEAK) / (BURN_END - BURN_PEAK));
        this._light(a.x, a.y + 1.25, a.z, this._flicker(a.id, fade), dx * dx + dz * dz);
        continue;
      }

      if (a.turbo && a.mode === 'drive') {
        const fx = Math.sin(a.yaw);
        const fz = Math.cos(a.yaw);
        const lx = fz;
        const lz = -fx;
        const px = a.x - fx * (a.kind.length * 0.52) - lx * (a.kind.width * 0.26);
        const pz = a.z - fz * (a.kind.length * 0.52) - lz * (a.kind.width * 0.26);
        const py = a.y + 0.32;
        if (a.turbo.phase === 'charge') {
          seen.add(a.id);
          let owed = (this.owed.get(a.id) || 0) + 18 * dt;
          while (owed >= 1) {
            owed -= 1;
            _tSmoke.x = px; _tSmoke.y = py; _tSmoke.z = pz;
            _tSmoke.vx = a.vx * 0.35 - fx * 3;
            _tSmoke.vz = a.vz * 0.35 - fz * 3;
            _tSmoke.groundY = a.y;
            this.puffs.smoke(_tSmoke);
          }
          this.owed.set(a.id, owed);
        } else if (a.turbo.phase === 'burst') {
          seen.add(a.id);
          let owed = (this.owed.get(a.id) || 0) + 46 * dt;
          while (owed >= 1) {
            owed -= 1;
            const hot = owed < 0.5;
            _tFire.x = px - fx * (hot ? 0.08 : 0.38);
            _tFire.y = py;
            _tFire.z = pz - fz * (hot ? 0.08 : 0.38);
            _tFire.vx = a.vx * 0.65 - fx * 9;
            _tFire.vz = a.vz * 0.65 - fz * 9;
            _tFire.tint = hot ? TURBO_CORE : TURBO_ORANGE;
            _tFire.groundY = a.y;
            this.puffs.fire(_tFire);
            if (hot) {
              _tEmber.x = px - fx * 0.28;
              _tEmber.y = py;
              _tEmber.z = pz - fz * 0.28;
              _tEmber.vx = a.vx * 0.5 - fx * 11;
              _tEmber.vz = a.vz * 0.5 - fz * 11;
              this.puffs.ember(_tEmber);
            }
          }
          this.owed.set(a.id, owed);
        }
      }

      if (!isUnit(a.kind)) continue;
      const left = health(a);
      const hot = a.toppled ? a.toppled.t / TOPPLE.burn : 0;
      if (left > DAMAGE.smoke && hot < 0.35) continue;
      seen.add(a.id);
      const fx = Math.sin(a.yaw);
      const fz = Math.cos(a.yaw);
      const hood = a.kind.length * 0.3;
      const hx = a.x + fx * hood;
      const hz = a.z + fz * hood;
      const top = a.y + a.kind.height * 0.7;
      const rate = left < DAMAGE.limp || hot > 0.6 ? 12 : 6;
      let owed = (this.owed.get(a.id) || 0) + rate * dt;
      while (owed >= 1) {
        owed -= 1;
        const dark = left < DAMAGE.limp || hot > 0.6;
        if (hot > 0.75) {
          this.puffs.fire({
            x: hx,
            y: a.y + 0.6,
            z: hz,
            vy: 1.5,
            life: 0.4,
            w0: 0.45,
            w1: 0.2,
            h0: 0.85,
            h1: 0.35,
            alpha: 0.82,
            spread: 0.5,
            groundY: a.y,
          });
        }
        this.puffs.smoke({
          x: hx,
          y: top,
          z: hz,
          vy: 1.3,
          life: 1.6,
          s0: 0.45,
          s1: dark ? 2.6 : 1.9,
          alpha: dark ? 0.75 : 0.48,
          c0: dark ? DARK : GREY,
          c1: GREY,
          spread: 0.55,
          groundY: a.y,
          fire: hot > 0.75 ? 0.7 : 0,
        });
      }
      this.owed.set(a.id, owed);
    }

    // Player burning (`totaled`) or dead engine (`dead`).
    if (focus.totaled || focus.dead) {
      const pAge = focus.wreckAge ?? this.playerBurnAge;
      this.playerBurnAge = pAge + dt;
      if (pAge < BURN_END || focus.dead) {
        seen.add('player-burn');
        const py = focus.y ?? 0;
        const pyaw = focus.yaw ?? 0;
        const engineOnly = !focus.totaled;
        const effAge = engineOnly ? 0 : pAge;
        this._emitBurn('player-burn', focus.x, py, focus.z, pyaw, 4.4, 1.8, 1.35, effAge, dt, engineOnly);
        const fade = engineOnly ? 0.48 : effAge < BURN_PEAK ? 1 : 1 - 0.6 * ((effAge - BURN_PEAK) / (BURN_END - BURN_PEAK));
        this._light(focus.x, py + 1.15, focus.z, this._flicker(999, fade), 0);
      }
    } else {
      this.playerBurnAge = 0;
    }

    for (const id of this.owed.keys()) if (!seen.has(id)) this.owed.delete(id);
    for (const id of this.emberOwed.keys()) if (!seen.has(id)) this.emberOwed.delete(id);

    for (const b of this.bursts) {
      if (!b.live) continue;
      b.live = stepBlast(b, dt, this.painter);
      const glow = b.age < 0 ? 0 : glowOf(b);
      const dx = b.x - focus.x;
      const dz = b.z - focus.z;
      // For its moment an explosion outshines whatever burns nearer by.
      if (glow > 0.05) this._light(b.x, b.y + 1.4, b.z, glow, (dx * dx + dz * dz) * 0.05);
    }
    this._stepDrops(dt);

    this.fires.length = fires.length = this._nFires;
    for (let i = 0; i < this._nFires; i++) this.fires[i] = fires[i] = this._nearest[i];

    let marks = false;
    for (let i = 2; i < this.oHow.length; i += 4) {
      if (this.oHow[i] >= 1) continue;
      this.oHow[i] += dt / SCORCH_FADE;
      marks = true;
    }
    this.scorchMesh.visible = marks;
    if (marks) this.scorchAtAttr.needsUpdate = this.scorchHowAttr.needsUpdate = true;

    // Step explosion flashes.
    let fLive = false;
    for (let i = 0; i < FLASH_POOL; i++) {
      if (this.fAge[i] >= this.fLife[i]) continue;
      this.fAge[i] += dt;
      const u = this.fAge[i] / this.fLife[i];
      if (u >= 1) {
        this.fParam[i * 3 + 1] = 0;
        this.fPos[i * 3 + 1] = -1000;
        continue;
      }
      fLive = true;
      this.fParam[i * 3] = this.fSize[i] * (0.7 + 0.45 * Math.sqrt(u));
      this.fParam[i * 3 + 1] = (1 - u) * (1 - u) * 1.4;
    }
    this.flashMesh.visible = fLive;
    if (fLive) this.flashPosAttr.needsUpdate = this.flashParamAttr.needsUpdate = true;

    // Step glass shards.
    let gCount = 0;
    for (let i = 0; i < GLASS_POOL; i++) {
      if (this.gAge[i] >= this.gLife[i]) continue;
      this.gAge[i] += dt;
      if (this.gAge[i] >= this.gLife[i]) continue;
      const i3 = i * 3;
      this.gVel[i3 + 1] -= 9.81 * dt;
      this.gPos[i3] += this.gVel[i3] * dt;
      this.gPos[i3 + 1] += this.gVel[i3 + 1] * dt;
      this.gPos[i3 + 2] += this.gVel[i3 + 2] * dt;
      this.gRot[i3] += this.gSpin[i3] * dt;
      this.gRot[i3 + 1] += this.gSpin[i3 + 1] * dt;
      this.gRot[i3 + 2] += this.gSpin[i3 + 2] * dt;
      const floor = this.gGround[i] + 0.015;
      if (this.gPos[i3 + 1] <= floor) {
        this.gPos[i3 + 1] = floor;
        if (!this.gBounced[i] && this.gVel[i3 + 1] < -0.5) {
          this.gBounced[i] = 1;
          this.gVel[i3 + 1] = -this.gVel[i3 + 1] * 0.3;
          this.gVel[i3] *= 0.5;
          this.gVel[i3 + 2] *= 0.5;
          this.gSpin[i3] *= 0.4; this.gSpin[i3 + 1] *= 0.4; this.gSpin[i3 + 2] *= 0.4;
        } else {
          this.gVel[i3 + 1] = 0;
          this.gVel[i3] *= 0.7;
          this.gVel[i3 + 2] *= 0.7;
          this.gSpin[i3] *= 0.5; this.gSpin[i3 + 1] *= 0.5; this.gSpin[i3 + 2] *= 0.5;
        }
      }
      const u = this.gAge[i] / this.gLife[i];
      const sc = this.gScale[i] * (u < 0.75 ? 1 : (1 - u) / 0.25);
      _p.set(this.gPos[i3], this.gPos[i3 + 1], this.gPos[i3 + 2]);
      _e.set(this.gRot[i3], this.gRot[i3 + 1], this.gRot[i3 + 2]);
      _q.setFromEuler(_e);
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      this.glassMesh.setMatrixAt(gCount, _m);
      this.glassMesh.setColorAt(gCount++, this.gColor[i]);
    }
    this.glassMesh.count = gCount;
    this.glassMesh.visible = gCount > 0;
    if (gCount > 0) {
      this.glassMesh.instanceMatrix.needsUpdate = true;
      if (this.glassMesh.instanceColor) this.glassMesh.instanceColor.needsUpdate = true;
    }

    // Step scrape spark streaks.
    let spLive = false;
    for (let i = 0; i < SCRAPE_POOL; i++) {
      if (this.spLife[i] <= 0) continue;
      this.spLife[i] -= dt;
      const i3 = i * 3;
      const i6 = i * 6;
      if (this.spLife[i] <= 0) {
        this.spPos[i6 + 1] = this.spPos[i6 + 4] = -1000;
        this.spCol[i6] = this.spCol[i6 + 1] = this.spCol[i6 + 2] = 0;
        this.spCol[i6 + 3] = this.spCol[i6 + 4] = this.spCol[i6 + 5] = 0;
        continue;
      }
      spLive = true;
      this.spVel[i3 + 1] -= 9.81 * dt;
      this.spAt[i3] += this.spVel[i3] * dt;
      this.spAt[i3 + 1] += this.spVel[i3 + 1] * dt;
      this.spAt[i3 + 2] += this.spVel[i3 + 2] * dt;
      const floor = this.spGround[i] + 0.02;
      if (this.spAt[i3 + 1] <= floor && this.spVel[i3 + 1] < 0) {
        this.spAt[i3 + 1] = floor;
        if (!this.spBounced[i]) {
          this.spBounced[i] = 1;
          this.spVel[i3 + 1] = -this.spVel[i3 + 1] * 0.45;
          this.spVel[i3] *= 0.72;
          this.spVel[i3 + 2] *= 0.72;
        } else {
          this.spVel[i3 + 1] = 0;
          this.spVel[i3] *= 0.85;
          this.spVel[i3 + 2] *= 0.85;
        }
      }
      const vx = this.spVel[i3];
      const vy = this.spVel[i3 + 1];
      const vz = this.spVel[i3 + 2];
      const spd = Math.hypot(vx, vy, vz) || 1;
      const streak = this.spLong[i] ? spd * this.spLong[i] : Math.max(0.15, Math.min(0.4, spd * 0.03));
      const x = this.spAt[i3];
      const y = this.spAt[i3 + 1];
      const z = this.spAt[i3 + 2];
      this.spPos[i6] = x;
      this.spPos[i6 + 1] = y;
      this.spPos[i6 + 2] = z;
      this.spPos[i6 + 3] = x - (vx / spd) * streak;
      this.spPos[i6 + 4] = y - (vy / spd) * streak;
      this.spPos[i6 + 5] = z - (vz / spd) * streak;
      const k = Math.max(0, this.spLife[i] / this.spMax[i]) * (this.spLong[i] ? 2.4 : 1);
      this.spCol[i6] = 1.65 * k;
      this.spCol[i6 + 1] = (0.72 + 0.55 * k) * k;
      this.spCol[i6 + 2] = (0.2 + 0.45 * k * k) * k;
      this.spCol[i6 + 3] = 0.9 * k;
      this.spCol[i6 + 4] = 0.24 * k * k;
      this.spCol[i6 + 5] = 0.03 * k * k;
    }
    this.scrapeLines.visible = spLive;
    if (spLive) {
      this.scrapePosAttr.needsUpdate = true;
      this.scrapeColAttr.needsUpdate = true;
    }

    // Tire marks and smoke.
    const live = this._live;
    live.clear();
    const player = /** @type {any} */ (focus);
    if (dt > 0 && player.yaw !== undefined) {
      live.add('player');
      if (!this.tires.has('player')) this.tires.set('player', { yaw: player.yaw, owed: 0 });
      this.tiresOf('player', player.x, player.y ?? 0, player.z, player.yaw, PLAYER_REAR, PLAYER_HALF_TRACK, playerSlide(player), player.speed ?? 0, dt);
    }
    for (const a of agents) {
      if (Math.abs(a.x - focus.x) > SKID_RANGE || Math.abs(a.z - focus.z) > SKID_RANGE || dt <= 0) continue;
      live.add(a.id);
      let t = this.tires.get(a.id);
      if (!t) this.tires.set(a.id, (t = { yaw: a.yaw, owed: 0 }));
      let turn = Math.atan2(Math.sin(a.yaw - t.yaw), Math.cos(a.yaw - t.yaw)) / dt;
      if (Math.abs(turn) > 20) turn = 0;
      t.yaw = a.yaw;
      this.tiresOf(a.id, a.x, a.y, a.z, a.yaw, a.kind.length * 0.32, a.kind.width * 0.42, a.hop ? 0 : agentSlide(a, turn), Math.hypot(a.vx, a.vz), dt);
    }
    for (const id of this.tires.keys()) {
      if (live.has(id)) continue;
      this.tires.delete(id);
      this.skids.tire(`${id}:l`, 0, 0, 0, 0);
      this.skids.tire(`${id}:r`, 0, 0, 0, 0);
    }
    this.puffs.step(dt);
    this.skids.step(dt);
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.puffs.dispose();
    this.skids.dispose();
    this.flashGeo.dispose();
    this.flashMat.dispose();
    this.scorchGeo.dispose();
    this.scorchMat.dispose();
    this.glassGeo.dispose();
    this.glassMat.dispose();
    this.scrapeGeo.dispose();
    this.scrapeMat.dispose();
    this.fires.length = 0;
    fires.length = 0;
  }
}
