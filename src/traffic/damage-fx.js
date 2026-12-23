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
 *  - `burst(x, y, z)` triggers a fuel explosion (<= 7 m across).
 *  - `glass(x, y, z, vx, vz, n)` scatters bright falling shards.
 *  - `scrape(x, y, z, vx, vz)` emits a sheet of bouncing spark streaks.
 */

import * as THREE from 'three';
import { Puffs } from '../render/puffs.js';
import { DAMAGE, health, isUnit } from '../police/units.js';
import { TOPPLE } from './sim.js';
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
const GLASS_POOL = 120;
const SCRAPE_POOL = 160;
const FLASH_POOL = 4;

const GREY = [0.36, 0.36, 0.39];
const GREY_DARK = [0.22, 0.22, 0.25];
const TIRE_WHITE = [0.64, 0.64, 0.66];
const TIRE_GREY = [0.42, 0.42, 0.45];
const DUST_LIGHT = [0.68, 0.64, 0.56];
const DUST_DARK = [0.38, 0.35, 0.31];
const DARK = [0.06, 0.055, 0.06];
const DARK_SOOT = [0.035, 0.035, 0.04];

/** Up to 2 nearest active fires `{ x, y, z, power }` mirrored from the active `DamageFx`. @type {{ x: number, y: number, z: number, power: number }[]} */
export const fires = [];

const BURST_FLASH_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec2 aParam;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  float size = aParam.x;
  vAlpha = aParam.y;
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
void main() {
  if (vAlpha <= 0.005) discard;
  float d = length(vUv * 2.0 - 1.0);
  if (d > 1.0) discard;
  float core = pow(1.0 - d, 2.4);
  vec3 col = mix(vec3(1.5, 0.55, 0.12), vec3(2.4, 2.1, 1.45), pow(1.0 - d, 3.0));
  gl_FragColor = vec4(col * core * vAlpha, 1.0);
}
`;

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
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'damage-fx';
    parent.add(this.group);

    this.puffs = new Puffs(this.group);
    this.skids = new SkidMarks(parent);
    /** Up to 2 nearest active fires `{ x, y, z, power }`. @type {{ x: number, y: number, z: number, power: number }[]} */
    this.fires = [];

    /** @type {Map<number | string, number>} emission owed per car */
    this.owed = new Map();
    /** @type {Map<number | string, number>} ember emission owed per burning car */
    this.emberOwed = new Map();
    /** Each car's yaw last frame, for its turn rate, and its tire smoke owed. @type {Map<number | string, { yaw: number, owed: number }>} */
    this.tires = new Map();
    /** Active fuel explosion timelines (`burst`). @type {{ x: number, y: number, z: number, age: number, flamesDone: number, cloudDone: number }[]} */
    this.bursts = [];
    this.playerBurnAge = 0;
    this.clock = 0;
    this._seed = 0x9e3779b9;

    // Explosion flash quads (1 draw call).
    this.fPos = new Float32Array(FLASH_POOL * 3).fill(-1000);
    this.fParam = new Float32Array(FLASH_POOL * 2);
    this.fAge = new Float32Array(FLASH_POOL).fill(99);
    this.fLife = new Float32Array(FLASH_POOL).fill(0.24);
    this.fNext = 0;
    this.flashGeo = new THREE.InstancedBufferGeometry();
    this.flashGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    this.flashGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    this.flashGeo.setIndex([0, 1, 2, 2, 1, 3]);
    this.flashGeo.instanceCount = FLASH_POOL;
    this.flashPosAttr = new THREE.InstancedBufferAttribute(this.fPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.flashParamAttr = new THREE.InstancedBufferAttribute(this.fParam, 2).setUsage(THREE.DynamicDrawUsage);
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

    // Glass shards (1 draw call).
    this.gPos = new Float32Array(GLASS_POOL * 3);
    this.gVel = new Float32Array(GLASS_POOL * 3);
    this.gRot = new Float32Array(GLASS_POOL * 3);
    this.gSpin = new Float32Array(GLASS_POOL * 3);
    this.gGround = new Float32Array(GLASS_POOL);
    this.gAge = new Float32Array(GLASS_POOL).fill(99);
    this.gLife = new Float32Array(GLASS_POOL).fill(2.4);
    this.gBounced = new Uint8Array(GLASS_POOL);
    this.gNext = 0;
    this.glassGeo = makeGlassGeometry();
    this.glassMat = new THREE.MeshBasicMaterial({
      color: 0xd8f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      fog: true,
    });
    this.glassMesh = new THREE.InstancedMesh(this.glassGeo, this.glassMat, GLASS_POOL);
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

    /** Reusable candidate buffer to avoid per-frame allocations. @type {{ x: number, y: number, z: number, power: number, d2: number }[]} */
    this._fireCands = [];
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
   * Fuel explosion when a car goes up: 14 flame sprites in 0.35 s turning into a
   * rolling black cloud, 20 embers, a ground dust ring, and a bright flash.
   * Kept within 7 m across (radius <= 3.5 m).
   * @param {number} x @param {number} y @param {number} z
   */
  burst(x, y, z) {
    this.bursts.push({ x, y, z, age: 0, flamesDone: 0, cloudDone: 0 });
    this._spawnBurstFlames(this.bursts[this.bursts.length - 1], 4);

    // 20 embers rising and spreading outward.
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + (this._rand() - 0.5) * 0.35;
      const spd = 1.6 + 3.4 * this._rand();
      this.puffs.ember({
        x: x + Math.cos(a) * 0.4,
        y: y + 0.7 + this._rand() * 0.7,
        z: z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * spd,
        vy: 3.0 + 3.2 * this._rand(),
        vz: Math.sin(a) * spd,
        life: 0.8 + 0.85 * this._rand(),
        size: 0.08 + 0.06 * this._rand(),
        spread: 0.35,
      });
    }

    // Ring of dust on the ground, damped so diameter never exceeds 7 m.
    const ringCount = 16;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2 + (this._rand() - 0.5) * 0.16;
      const r0 = 1.1;
      const spd = 2.0 + 0.7 * this._rand();
      this.puffs.smoke({
        x: x + Math.cos(a) * r0,
        y: y + 0.28,
        z: z + Math.sin(a) * r0,
        vx: Math.cos(a) * spd,
        vy: 0.45 + 0.35 * this._rand(),
        vz: Math.sin(a) * spd,
        life: 1.2 + 0.4 * this._rand(),
        s0: 0.75,
        s1: 1.85,
        alpha: 0.52,
        c0: DUST_LIGHT,
        c1: DUST_DARK,
        groundY: y,
        fire: 0.65,
        drag: 2.6,
      });
    }

    // Bright additive flash core.
    const f = this.fNext;
    this.fNext = (this.fNext + 1) % FLASH_POOL;
    this.fPos[f * 3] = x;
    this.fPos[f * 3 + 1] = y + 1.15;
    this.fPos[f * 3 + 2] = z;
    this.fAge[f] = 0;
    this.fLife[f] = 0.24;
    this.fParam[f * 2] = 6.2;
    this.fParam[f * 2 + 1] = 1.0;
    this.flashMesh.visible = true;
  }

  /** @param {{ x: number, y: number, z: number, age: number, flamesDone: number, cloudDone: number }} b @param {number} target */
  _spawnBurstFlames(b, target) {
    while (b.flamesDone < target && b.flamesDone < 14) {
      const k = b.flamesDone++;
      const a = k * 2.39996 + this._rand() * 0.4;
      const r = 0.3 + 1.15 * this._rand();
      const ox = Math.cos(a) * r;
      const oz = Math.sin(a) * r;
      this.puffs.fire({
        x: b.x + ox,
        y: b.y + 0.35 + 0.6 * this._rand(),
        z: b.z + oz,
        vx: ox * 1.1,
        vy: 2.2 + 2.0 * this._rand(),
        vz: oz * 1.1,
        life: 0.4 + 0.22 * this._rand(),
        w0: 1.55 + 0.65 * this._rand(),
        w1: 1.0 + 0.45 * this._rand(),
        h0: 2.0 + 0.9 * this._rand(),
        h1: 1.5 + 0.65 * this._rand(),
        alpha: 1.0,
        groundY: b.y,
      });
    }
  }

  /**
   * Bright little shards of broken glass that scatter and fall.
   * @param {number} x @param {number} y @param {number} z @param {number} vx @param {number} vz @param {number} [n] @param {number} [groundY]
   */
  glass(x, y, z, vx, vz, n = 14, groundY = y - 1.0) {
    const count = Math.min(n, GLASS_POOL);
    for (let k = 0; k < count; k++) {
      const i = this.gNext;
      this.gNext = (this.gNext + 1) % GLASS_POOL;
      const i3 = i * 3;
      const a = this._rand() * Math.PI * 2;
      const spd = 1.6 + 4.4 * this._rand();
      this.gPos[i3] = x + (this._rand() - 0.5) * 0.4;
      this.gPos[i3 + 1] = y + (this._rand() - 0.5) * 0.25;
      this.gPos[i3 + 2] = z + (this._rand() - 0.5) * 0.4;
      this.gVel[i3] = vx * 0.5 + Math.cos(a) * spd;
      this.gVel[i3 + 1] = 1.2 + 2.8 * this._rand();
      this.gVel[i3 + 2] = vz * 0.5 + Math.sin(a) * spd;
      this.gRot[i3] = this._rand() * Math.PI * 2;
      this.gRot[i3 + 1] = this._rand() * Math.PI * 2;
      this.gRot[i3 + 2] = this._rand() * Math.PI * 2;
      this.gSpin[i3] = (this._rand() - 0.5) * 16;
      this.gSpin[i3 + 1] = (this._rand() - 0.5) * 16;
      this.gSpin[i3 + 2] = (this._rand() - 0.5) * 16;
      this.gGround[i] = groundY;
      this.gAge[i] = 0;
      this.gLife[i] = 2.0 + 1.0 * this._rand();
      this.gBounced[i] = 0;
    }
    this.glassMesh.visible = true;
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
      const i = this.spNext;
      this.spNext = (this.spNext + 1) % SCRAPE_POOL;
      const i3 = i * 3;
      const kick = Math.max(4, spd * 0.55) + 4.5 * this._rand();
      this.spAt[i3] = x + (this._rand() - 0.5) * 0.14;
      this.spAt[i3 + 1] = y + 0.05;
      this.spAt[i3 + 2] = z + (this._rand() - 0.5) * 0.14;
      this.spVel[i3] = bx * kick + (this._rand() - 0.5) * 3.4;
      this.spVel[i3 + 1] = 0.7 + 2.4 * this._rand();
      this.spVel[i3 + 2] = bz * kick + (this._rand() - 0.5) * 3.4;
      this.spMax[i] = this.spLife[i] = 0.24 + 0.3 * this._rand();
      this.spGround[i] = y;
      this.spBounced[i] = 0;
    }
    this.scrapeLines.visible = true;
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
    const rate = engineOnly ? 10 : peak ? 22 : 12;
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
          w0: 0.42,
          w1: 0.18,
          h0: 0.72,
          h1: 0.35,
          alpha: 0.85,
          spread: 0.45,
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
          life: 0.38 + 0.22 * this._rand(),
          w0: fromWindow ? 0.58 : 0.78,
          w1: 0.26,
          h0: fromWindow ? 1.15 : 1.45,
          h1: 0.58,
          alpha: 0.96,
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
            w0: 0.36 + 0.22 * k,
            w1: 0.18,
            h0: 0.62 + 0.36 * k,
            h1: 0.28,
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
    const seen = new Set();
    const cands = this._fireCands;
    cands.length = 0;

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
        cands.push({ x: a.x, y: a.y + 1.25, z: a.z, power: this._flicker(a.id, 1.0 * fade), d2: dx * dx + dz * dz });
        continue;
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
        cands.push({ x: focus.x, y: py + 1.15, z: focus.z, power: this._flicker(999, fade), d2: 0 });
      }
    } else {
      this.playerBurnAge = 0;
    }

    for (const id of this.owed.keys()) if (!seen.has(id)) this.owed.delete(id);
    for (const id of this.emberOwed.keys()) if (!seen.has(id)) this.emberOwed.delete(id);

    // Step active fuel explosions (14 flame sprites across 0.35 s -> rolling black cloud <= 7 m).
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const fTarget = Math.min(14, 4 + Math.floor((b.age / 0.35) * 10));
      this._spawnBurstFlames(b, fTarget);
      if (b.age >= 0.14) {
        const cTarget = Math.min(12, Math.floor(((b.age - 0.14) / 0.5) * 12));
        while (b.cloudDone < cTarget) {
          const k = b.cloudDone++;
          const a = k * 2.39996 + this._rand() * 0.5;
          const r = 0.25 + 1.0 * this._rand();
          this.puffs.smoke({
            x: b.x + Math.cos(a) * r,
            y: b.y + 1.0 + 0.9 * this._rand(),
            z: b.z + Math.sin(a) * r,
            vx: Math.cos(a) * 1.1,
            vy: 1.9 + 1.1 * this._rand(),
            vz: Math.sin(a) * 1.1,
            life: 2.8 + 1.0 * this._rand(),
            s0: 1.6,
            s1: 3.4,
            alpha: 0.9,
            c0: DARK,
            c1: DARK_SOOT,
            spread: 0.65,
            groundY: b.y,
            fire: 0.9,
            drag: 1.6,
          });
        }
      }
      if (b.age < 0.45) {
        const dx = b.x - focus.x;
        const dz = b.z - focus.z;
        const pwr = 2.6 * (1 - b.age / 0.45);
        cands.push({ x: b.x, y: b.y + 1.6, z: b.z, power: pwr, d2: dx * dx + dz * dz });
      }
      if (b.age >= 0.7) {
        this.bursts[i] = this.bursts[this.bursts.length - 1];
        this.bursts.pop();
      }
    }

    // Export the 2 nearest flickering orange lights.
    cands.sort((a, b) => a.d2 - b.d2);
    this.fires.length = 0;
    fires.length = 0;
    const take = Math.min(2, cands.length);
    for (let i = 0; i < take; i++) {
      const f = { x: cands[i].x, y: cands[i].y, z: cands[i].z, power: cands[i].power };
      this.fires.push(f);
      fires.push(f);
    }

    // Step explosion flashes.
    let fLive = false;
    for (let i = 0; i < FLASH_POOL; i++) {
      if (this.fAge[i] >= this.fLife[i]) continue;
      this.fAge[i] += dt;
      const u = this.fAge[i] / this.fLife[i];
      if (u >= 1) {
        this.fParam[i * 2 + 1] = 0;
        this.fPos[i * 3 + 1] = -1000;
        continue;
      }
      fLive = true;
      this.fParam[i * 2] = 4.2 + 2.6 * Math.sqrt(u);
      this.fParam[i * 2 + 1] = (1 - u) * (1 - u) * 1.4;
    }
    this.flashMesh.visible = fLive;
    this.flashPosAttr.needsUpdate = true;
    this.flashParamAttr.needsUpdate = true;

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
      const sc = u < 0.75 ? 1 : (1 - u) / 0.25;
      _p.set(this.gPos[i3], this.gPos[i3 + 1], this.gPos[i3 + 2]);
      _e.set(this.gRot[i3], this.gRot[i3 + 1], this.gRot[i3 + 2]);
      _q.setFromEuler(_e);
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      this.glassMesh.setMatrixAt(gCount++, _m);
    }
    this.glassMesh.count = gCount;
    this.glassMesh.visible = gCount > 0;
    if (gCount > 0) this.glassMesh.instanceMatrix.needsUpdate = true;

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
      const streak = Math.max(0.15, Math.min(0.4, spd * 0.03));
      const x = this.spAt[i3];
      const y = this.spAt[i3 + 1];
      const z = this.spAt[i3 + 2];
      this.spPos[i6] = x;
      this.spPos[i6 + 1] = y;
      this.spPos[i6 + 2] = z;
      this.spPos[i6 + 3] = x - (vx / spd) * streak;
      this.spPos[i6 + 4] = y - (vy / spd) * streak;
      this.spPos[i6 + 5] = z - (vz / spd) * streak;
      const k = Math.max(0, this.spLife[i] / this.spMax[i]);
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
    const live = new Set();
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
    this.glassGeo.dispose();
    this.glassMat.dispose();
    this.scrapeGeo.dispose();
    this.scrapeMat.dispose();
    this.fires.length = 0;
    fires.length = 0;
  }
}
