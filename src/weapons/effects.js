/**
 * PS1-style weapon effects rendered with fixed pools and at most 5 draw calls.
 * Every material comes from psx.js; update() performs zero allocations per frame.
 */

import * as THREE from 'three';
import { TAU, lerp } from '../core/mathx.js';
import { psxBasic, psxFlare, psxLambert, psxLine } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';
import { Warps } from '../render/warp.js';
import {
  FX,
  chargeState,
  empBoltActive,
  empBoltEpoch,
  hashSigned,
  jammerFlickerAlpha,
  jammerWaveState,
  mineDomeState,
  mineLampOn,
  shockwaveState,
  stallArcEpoch,
  stallArcVisible,
} from './look.js';

/**
 * @typedef {{ x: number, y?: number, z: number }} VecLike
 * @typedef {{ x: number, y?: number, z: number, groundY?: number, armed: boolean, by: 'player' | 'police' | 'racer', heli?: boolean, falling?: boolean }} MineInput
 * @typedef {{
 *   by?: 'player' | 'police' | 'racer',
 *   to?: VecLike,
 *   target?: VecLike,
 *   follow?: VecLike,
 *   stallTime?: number,
 *   time?: number,
 *   size?: number,
 *   warpScale?: number,
 *   implode?: boolean,
 * }} FxOptions
 * @typedef {{
 *   active: boolean,
 *   kind: 'shockwave' | 'charge' | 'dome' | 'jammer',
 *   by: 'player' | 'police' | 'racer',
 *   x: number, y: number, z: number,
 *   age: number,
 *   follow: VecLike | null,
 * }} RingSlot
 * @typedef {{
 *   active: boolean,
 *   x: number, y: number, z: number,
 *   vx: number, vy: number, vz: number,
 *   groundY: number,
 *   age: number, life: number,
 *   r: number, g: number, b: number,
 * }} SparkSlot
 * @typedef {{
 *   active: boolean,
 *   mode: 'emp' | 'stall' | 'jam',
 *   by: 'player' | 'police' | 'racer',
 *   x: number, y: number, z: number,
 *   tx: number, ty: number, tz: number,
 *   cx: number, cy: number, cz: number,
 *   follow: VecLike | null,
 *   toRef: VecLike | null,
 *   age: number,
 *   stallTime: number,
 *   seed: number,
 * }} ArcSlot
 */

const RING_POOL = FX.pools.rings;
const SPARK_POOL = FX.pools.sparks;
const MINE_POOL = Math.max(FX.pools.mines, 32);
const ARC_POOL = FX.pools.arcs;

const FX_MAX_VERTS =
  RING_POOL * FX.shockwave.segments * 6 +
  RING_POOL * FX.shockwave.wallQuads * 6 +
  RING_POOL * FX.charge.segments * 6 +
  ARC_POOL * FX.emp.segments * 2 * 6 +
  ARC_POOL * FX.arc.count * FX.arc.segments * 6 +
  SPARK_POOL * 6;

const WIRE_MAX_VERTS =
  RING_POOL * (FX.dome.rings * FX.dome.sides + FX.dome.rings * FX.dome.sides) * 2 +
  MINE_POOL * FX.mine.warnSegments * 2;

const RING_COS = new Float32Array(FX.shockwave.segments + 1);
const RING_SIN = new Float32Array(FX.shockwave.segments + 1);
for (let i = 0; i <= FX.shockwave.segments; i++) {
  const a = (i / FX.shockwave.segments) * TAU;
  RING_COS[i] = Math.cos(a);
  RING_SIN[i] = Math.sin(a);
}

const WALL_COS = new Float32Array(FX.shockwave.wallQuads + 1);
const WALL_SIN = new Float32Array(FX.shockwave.wallQuads + 1);
for (let i = 0; i <= FX.shockwave.wallQuads; i++) {
  const a = (i / FX.shockwave.wallQuads) * TAU;
  WALL_COS[i] = Math.cos(a);
  WALL_SIN[i] = Math.sin(a);
}

const DOME_COS = new Float32Array(FX.dome.sides + 1);
const DOME_SIN = new Float32Array(FX.dome.sides + 1);
for (let i = 0; i <= FX.dome.sides; i++) {
  const a = (i / FX.dome.sides) * TAU;
  DOME_COS[i] = Math.cos(a);
  DOME_SIN[i] = Math.sin(a);
}

const DOME_RING_R = new Float32Array(FX.dome.rings);
const DOME_RING_Y = new Float32Array(FX.dome.rings);
for (let r = 0; r < FX.dome.rings; r++) {
  const elev = (r / FX.dome.rings) * (Math.PI * 0.5);
  DOME_RING_R[r] = Math.cos(elev);
  DOME_RING_Y[r] = Math.sin(elev);
}

const WARN_COS = new Float32Array(FX.mine.warnSegments + 1);
const WARN_SIN = new Float32Array(FX.mine.warnSegments + 1);
for (let i = 0; i <= FX.mine.warnSegments; i++) {
  const a = (i / FX.mine.warnSegments) * TAU;
  WARN_COS[i] = Math.cos(a);
  WARN_SIN[i] = Math.sin(a);
}

const BOLT_PTS_X = new Float32Array(FX.emp.segments + 1);
const BOLT_PTS_Y = new Float32Array(FX.emp.segments + 1);
const BOLT_PTS_Z = new Float32Array(FX.emp.segments + 1);

const ARC_PTS_X = new Float32Array(FX.arc.segments + 1);
const ARC_PTS_Y = new Float32Array(FX.arc.segments + 1);
const ARC_PTS_Z = new Float32Array(FX.arc.segments + 1);

const C_EMP = new THREE.Color(FX.emp.color);
const C_EMP_RACER = new THREE.Color(FX.emp.racerColor);
const C_CORE = new THREE.Color(FX.emp.coreColor);
const C_SW_PLAYER = new THREE.Color(FX.shockwave.playerColor);
const C_SW_POLICE = new THREE.Color(FX.shockwave.policeColor);
const C_SW_RACER = new THREE.Color(FX.shockwave.racerColor);
const C_JAMMER = new THREE.Color(FX.jammer.color);
const C_CHARGE = new THREE.Color(FX.charge.color);
const C_CHARGE_RACER = new THREE.Color(FX.charge.racerColor);
const C_MINE_PLAYER = new THREE.Color(FX.mine.playerColor);
const C_MINE_POLICE = new THREE.Color(FX.mine.policeColor);
const C_MINE_RACER = new THREE.Color(FX.mine.racerColor);
const C_LAMP_OFF = new THREE.Color(FX.mine.lampOffColor);
const C_FLARE_PLAYER = new THREE.Color(C_MINE_PLAYER.r * 1.8, C_MINE_PLAYER.g * 1.8, C_MINE_PLAYER.b * 1.8);
const C_FLARE_POLICE = new THREE.Color(C_MINE_POLICE.r * 1.8, C_MINE_POLICE.g * 1.8, C_MINE_POLICE.b * 1.8);
const C_FLARE_RACER = new THREE.Color(C_MINE_RACER.r * 1.8, C_MINE_RACER.g * 1.8, C_MINE_RACER.b * 1.8);

const _mat4 = new THREE.Matrix4();
const _sparkGravity = 12;

/** Builds the flat 8-sided mine puck geometry with body and yellow rim vertex colors. */
function buildMinePuckGeometry() {
  const sides = FX.mine.sides;
  const rOuter = FX.mine.radius;
  const rInner = rOuter * 0.78;
  const h = FX.mine.height;
  const rimH = 0.06;
  const yMid = h - rimH;
  const body = new THREE.Color(FX.mine.bodyColor);
  const rim = new THREE.Color(FX.mine.rimColor);
  const pos = [];
  const nor = [];
  const col = [];

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, c) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
  };
  const pushQuad = (a, b, c, d, color) => {
    pushTri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], color);
    pushTri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], color);
  };

  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * TAU;
    const a1 = ((i + 1) / sides) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    pushQuad(
      [c0 * rOuter, 0, s0 * rOuter],
      [c0 * rOuter, yMid, s0 * rOuter],
      [c1 * rOuter, yMid, s1 * rOuter],
      [c1 * rOuter, 0, s1 * rOuter],
      body,
    );
    pushQuad(
      [c0 * rOuter, yMid, s0 * rOuter],
      [c0 * rOuter, h, s0 * rOuter],
      [c1 * rOuter, h, s1 * rOuter],
      [c1 * rOuter, yMid, s1 * rOuter],
      rim,
    );
    pushQuad(
      [c0 * rOuter, h, s0 * rOuter],
      [c0 * rInner, h, s0 * rInner],
      [c1 * rInner, h, s1 * rInner],
      [c1 * rOuter, h, s1 * rOuter],
      rim,
    );
    pushTri(0, h, 0, c1 * rInner, h, s1 * rInner, c0 * rInner, h, s0 * rInner, body);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('bake', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Pooled weapon effects renderer: shockwaves, EMP bolts, stall arcs, mines, domes and sparks.
 * Total draw calls stay at most 5 (under the 6 draw call budget).
 */
export class WeaponEffects {
  /** @param {THREE.Object3D | null} [parent] */
  constructor(parent = null) {
    this.group = new THREE.Group();
    this.group.name = 'weapon-effects';
    if (parent) parent.add(this.group);

    this._clock = 0;
    this._frame = 0;
    this._seed = 1;
    this.warps = new Warps();
    this.warped = true;

    /** @type {RingSlot[]} */
    this._rings = Array.from({ length: RING_POOL }, () => ({
      active: false,
      kind: 'shockwave',
      by: 'player',
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      follow: null,
    }));
    /** @type {SparkSlot[]} */
    this._sparks = Array.from({ length: SPARK_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      groundY: 0,
      age: 0,
      life: 0.4,
      r: 1,
      g: 1,
      b: 1,
    }));
    /** @type {ArcSlot[]} */
    this._arcs = Array.from({ length: ARC_POOL }, () => ({
      active: false,
      mode: 'emp',
      by: 'player',
      x: 0,
      y: 0,
      z: 0,
      tx: 0,
      ty: 0,
      tz: 0,
      cx: 0,
      cy: 0,
      cz: 0,
      follow: null,
      toRef: null,
      age: 0,
      stallTime: 0,
      seed: 0,
    }));

    this._fxPos = new Float32Array(FX_MAX_VERTS * 3);
    this._fxCol = new Float32Array(FX_MAX_VERTS * 3);
    this._fxPosAttr = new THREE.BufferAttribute(this._fxPos, 3);
    this._fxColAttr = new THREE.BufferAttribute(this._fxCol, 3);
    this._fxPosAttr.setUsage(THREE.DynamicDrawUsage);
    this._fxColAttr.setUsage(THREE.DynamicDrawUsage);
    const fxGeo = new THREE.BufferGeometry();
    fxGeo.setAttribute('position', this._fxPosAttr);
    fxGeo.setAttribute('color', this._fxColAttr);
    fxGeo.setDrawRange(0, 0);
    this._fxMat = psxBasic({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.fxMesh = new THREE.Mesh(fxGeo, this._fxMat);
    this.fxMesh.name = 'weapon-fx-additive';
    this.fxMesh.frustumCulled = false;
    this.fxMesh.renderOrder = 4;
    this.fxMesh.visible = false;

    this._wirePos = new Float32Array(WIRE_MAX_VERTS * 3);
    this._wireCol = new Float32Array(WIRE_MAX_VERTS * 3);
    this._wirePosAttr = new THREE.BufferAttribute(this._wirePos, 3);
    this._wireColAttr = new THREE.BufferAttribute(this._wireCol, 3);
    this._wirePosAttr.setUsage(THREE.DynamicDrawUsage);
    this._wireColAttr.setUsage(THREE.DynamicDrawUsage);
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', this._wirePosAttr);
    wireGeo.setAttribute('color', this._wireColAttr);
    wireGeo.setDrawRange(0, 0);
    this._wireMat = psxLine({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.wireMesh = new THREE.LineSegments(wireGeo, this._wireMat);
    this.wireMesh.name = 'weapon-fx-wire';
    this.wireMesh.frustumCulled = false;
    this.wireMesh.renderOrder = 4;
    this.wireMesh.visible = false;

    this._mineBodyGeo = buildMinePuckGeometry();
    this._mineBodyMat = psxLambert({ vertexColors: true, baked: true });
    this.mineBodyMesh = new THREE.InstancedMesh(this._mineBodyGeo, this._mineBodyMat, MINE_POOL);
    this.mineBodyMesh.name = 'weapon-mines';
    this.mineBodyMesh.frustumCulled = false;
    this.mineBodyMesh.count = 0;
    this.mineBodyMesh.visible = false;

    this._mineLampGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.06, FX.mine.sides);
    this._mineLampMat = psxBasic({ color: 0xffffff });
    this.mineLampMesh = new THREE.InstancedMesh(this._mineLampGeo, this._mineLampMat, MINE_POOL);
    this.mineLampMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MINE_POOL * 3), 3);
    this.mineLampMesh.name = 'weapon-mine-lamps';
    this.mineLampMesh.frustumCulled = false;
    this.mineLampMesh.count = 0;
    this.mineLampMesh.visible = false;

    this._mineFlareGeo = new THREE.PlaneGeometry(1, 1);
    this._mineFlareDir = new THREE.InstancedBufferAttribute(new Float32Array(MINE_POOL * 3), 3);
    this._mineFlareGeo.setAttribute('aDir', this._mineFlareDir);
    this._mineFlareMat = psxFlare(flareTexture(), 160);
    this.mineFlareMesh = new THREE.InstancedMesh(this._mineFlareGeo, this._mineFlareMat, MINE_POOL);
    this.mineFlareMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MINE_POOL * 3), 3);
    this.mineFlareMesh.name = 'weapon-mine-flares';
    this.mineFlareMesh.frustumCulled = false;
    this.mineFlareMesh.renderOrder = 5;
    this.mineFlareMesh.count = 0;
    this.mineFlareMesh.visible = false;

    this.group.add(this.fxMesh, this.wireMesh, this.mineBodyMesh, this.mineLampMesh, this.mineFlareMesh);
    this._fxVert = 0;
    this._wireVert = 0;
  }

  /**
   * Starts a pooled weapon effect and returns the requested camera bump (6 for shockwave, 0 otherwise).
   * @param {'emp' | 'shockwave' | 'shockwaveCharge' | 'mine' | 'stall' | 'jammer'} kind
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {FxOptions} [opts]
   * @returns {number}
   */
  fx(kind, x, y, z, opts = {}) {
    const by = opts.by === 'police' ? 'police' : opts.by === 'racer' ? 'racer' : 'player';
    if (kind === 'emp') {
      const slot = this._takeArc();
      const to = opts.to;
      const target = opts.target || to;
      const stallDefault = by === 'police' ? FX.emp.policeStallTime : by === 'racer' ? FX.emp.racerStallTime : FX.emp.playerStallTime;
      slot.active = true;
      slot.mode = 'emp';
      slot.by = by;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.tx = to ? to.x : x;
      slot.ty = to ? (to.y ?? y) : y;
      slot.tz = to ? to.z : z + 25;
      slot.cx = target ? target.x : slot.tx;
      slot.cy = target ? (target.y ?? 0) : 0;
      slot.cz = target ? target.z : slot.tz;
      slot.toRef = to || null;
      slot.follow = opts.follow || opts.target || null;
      slot.age = 0;
      slot.stallTime = opts.stallTime !== undefined ? Math.max(0, opts.stallTime) : stallDefault;
      slot.seed = this._nextSeed();
      const wx = slot.toRef ? slot.toRef.x : slot.tx;
      const wy = slot.toRef ? (slot.toRef.y ?? slot.ty) : slot.ty;
      const wz = slot.toRef ? slot.toRef.z : slot.tz;
      this.warps.add('emp', wx, wy, wz, { follow: slot.follow, scale: opts.warpScale ?? 1 });
      return 0;
    }

    if (kind === 'shockwave') {
      const slot = this._takeRing();
      slot.active = true;
      slot.kind = 'shockwave';
      slot.by = by;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.age = 0;
      slot.follow = opts.follow || null;
      const defaultSize = by === 'police' ? FX.shockwave.rhinoEndRadius : by === 'racer' ? FX.shockwave.racerEndRadius : FX.shockwave.endRadius;
      const size = opts.size !== undefined ? opts.size : defaultSize;
      if (by === 'player' && opts.implode !== false) {
        this.warps.add('implode', x, y, z, { follow: opts.follow || null });
      }
      this.warps.add('shockwave', x, y, z, { size, follow: opts.follow || null, scale: opts.warpScale ?? 1 });
      const col = by === 'police' ? C_SW_POLICE : by === 'racer' ? C_SW_RACER : C_SW_PLAYER;
      this._spawnSparks(
        FX.shockwave.sparks,
        x,
        y + 0.35,
        z,
        y + 0.05,
        FX.shockwave.sparkSpeedMin,
        FX.shockwave.sparkSpeedMax,
        3.2,
        6.8,
        col.r,
        col.g,
        col.b,
      );
      return FX.shockwave.cameraBump;
    }

    if (kind === 'shockwaveCharge') {
      const slot = this._takeRing();
      slot.active = true;
      slot.kind = 'charge';
      slot.by = by === 'racer' ? 'racer' : 'police';
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.age = 0;
      slot.follow = opts.follow || null;
      if (by === 'police') {
        this.warps.add('implode', x, y, z, { follow: opts.follow || null });
      }
      return 0;
    }

    if (kind === 'mine') {
      const slot = this._takeRing();
      slot.active = true;
      slot.kind = 'dome';
      slot.by = by;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.age = 0;
      slot.follow = null;
      const size = opts.size !== undefined ? opts.size : FX.dome.endRadius;
      this.warps.add('mine', x, y, z, { size, scale: opts.warpScale ?? 1 });
      const col = by === 'police' ? C_MINE_POLICE : by === 'racer' ? C_MINE_RACER : C_MINE_PLAYER;
      this._spawnSparks(
        FX.dome.sparks,
        x,
        y + 0.25,
        z,
        y + 0.05,
        7,
        14,
        5,
        10.5,
        col.r,
        col.g,
        col.b,
      );
      const target = opts.target || opts.to;
      const arcSlot = this._takeArc();
      arcSlot.active = true;
      arcSlot.mode = 'stall';
      arcSlot.by = by;
      arcSlot.x = x;
      arcSlot.y = y;
      arcSlot.z = z;
      arcSlot.tx = x;
      arcSlot.ty = y;
      arcSlot.tz = z;
      arcSlot.cx = target ? target.x : x;
      arcSlot.cy = target ? (target.y ?? 0) : y;
      arcSlot.cz = target ? target.z : z;
      arcSlot.toRef = null;
      arcSlot.follow = opts.follow || target || null;
      arcSlot.age = 0;
      arcSlot.stallTime = opts.stallTime !== undefined ? Math.max(0, opts.stallTime) : FX.arc.mineLife;
      arcSlot.seed = this._nextSeed();
      return 0;
    }

    if (kind === 'jammer') {
      const slot = this._takeRing();
      slot.active = true;
      slot.kind = 'jammer';
      slot.by = 'player';
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.age = 0;
      slot.follow = opts.follow || null;

      const arcSlot = this._takeArc();
      arcSlot.active = true;
      arcSlot.mode = 'jam';
      arcSlot.by = 'player';
      arcSlot.x = x;
      arcSlot.y = y;
      arcSlot.z = z;
      arcSlot.tx = x;
      arcSlot.ty = y;
      arcSlot.tz = z;
      arcSlot.cx = x;
      arcSlot.cy = y;
      arcSlot.cz = z;
      arcSlot.toRef = null;
      arcSlot.follow = opts.follow || null;
      arcSlot.age = 0;
      arcSlot.stallTime = opts.time !== undefined ? Math.max(0, opts.time) : FX.jammer.duration;
      arcSlot.seed = this._nextSeed();
      return 0;
    }

    if (kind === 'stall') {
      const slot = this._takeArc();
      slot.active = true;
      slot.mode = 'stall';
      slot.by = by;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.tx = x;
      slot.ty = y;
      slot.tz = z;
      slot.cx = x;
      slot.cy = y;
      slot.cz = z;
      slot.toRef = null;
      slot.follow = opts.follow || null;
      slot.age = 0;
      slot.stallTime = opts.time !== undefined ? Math.max(0, opts.time) : (by === 'police' ? FX.emp.policeStallTime : FX.emp.playerStallTime);
      slot.seed = this._nextSeed();
      return 0;
    }

    return 0;
  }

  /** Clears all active rings, sparks and arcs without freeing the pools. */
  clear() {
    for (let i = 0; i < RING_POOL; i++) this._rings[i].active = false;
    for (let i = 0; i < SPARK_POOL; i++) this._sparks[i].active = false;
    for (let i = 0; i < ARC_POOL; i++) this._arcs[i].active = false;
    this.warps.clear();
    this._frame = 0;
  }

  /**
   * Advances active effects and updates all pooled buffers with no per-frame allocation.
   * @param {number} dt seconds
   * @param {THREE.Camera} camera
   * @param {readonly MineInput[] | null} [mines]
   */
  update(dt, camera, mines = null) {
    const stepDt = dt > 0 ? dt : 0;
    this._clock += stepDt;
    if (stepDt > 0) this._frame = (this._frame + 1) | 0;
    this.warps.step(stepDt);
    const dim = this.warped ? FX.warpDim : 1;

    const camX = camera ? camera.position.x : 0;
    const camY = camera ? camera.position.y : 5;
    const camZ = camera ? camera.position.z : -10;
    const arcsVisible = stallArcVisible(this._frame);

    this._fxVert = 0;
    this._wireVert = 0;

    for (let i = 0; i < RING_POOL; i++) {
      const r = this._rings[i];
      if (!r.active) continue;
      r.age += stepDt;
      if (r.follow) {
        r.x = r.follow.x;
        r.y = r.follow.y ?? r.y;
        r.z = r.follow.z;
      }
      if (r.kind === 'shockwave') {
        const st = shockwaveState(r.age, r.by);
        if (st.done) {
          r.active = false;
          continue;
        }
        const col = r.by === 'police' ? C_SW_POLICE : r.by === 'racer' ? C_SW_RACER : C_SW_PLAYER;
        const inner = Math.max(0.08, st.radius - st.band);
        const sa = st.alpha * dim;
        this._emitFlatRing(r.x, r.y + 0.08, r.z, inner, st.radius, col.r * sa, col.g * sa, col.b * sa);
        const wa = sa * FX.shockwave.wallAlphaScale;
        this._emitWallRing(r.x, r.y + 0.06, r.z, st.wallRadius, FX.shockwave.wallHeight, col.r * wa, col.g * wa, col.b * wa);
      } else if (r.kind === 'charge') {
        const side = r.by === 'racer' ? 'racer' : 'police';
        const st = chargeState(r.age, side);
        if (st.done) {
          r.active = false;
          continue;
        }
        if (st.on) {
          const inner = Math.max(0.1, st.radius - FX.charge.band);
          const col = side === 'racer' ? C_CHARGE_RACER : C_CHARGE;
          const ca = side === 'police' ? dim : 1;
          this._emitFlatRing(r.x, r.y + 0.09, r.z, inner, st.radius, col.r * ca, col.g * ca, col.b * ca);
        }
      } else if (r.kind === 'jammer') {
        const st = jammerWaveState(r.age);
        if (st.done) {
          r.active = false;
          continue;
        }
        const inner = Math.max(0.08, st.radius - st.band);
        this._emitStaticRing(r.x, r.y + 0.1, r.z, inner, st.radius, C_JAMMER.r * st.alpha, C_JAMMER.g * st.alpha, C_JAMMER.b * st.alpha, st.t);
        const wa = st.alpha * FX.jammer.wallAlphaScale;
        this._emitWallRing(r.x, r.y + 0.08, r.z, st.wallRadius, FX.jammer.wallHeight, C_JAMMER.r * wa, C_JAMMER.g * wa, C_JAMMER.b * wa);
      } else {
        const st = mineDomeState(r.age);
        if (st.done) {
          r.active = false;
          continue;
        }
        const col = r.by === 'police' ? C_MINE_POLICE : r.by === 'racer' ? C_MINE_RACER : C_MINE_PLAYER;
        const da = st.alpha * dim;
        this._emitDome(r.x, r.y + 0.05, r.z, st.radius, col.r * da, col.g * da, col.b * da);
      }
    }

    for (let i = 0; i < ARC_POOL; i++) {
      const a = this._arcs[i];
      if (!a.active) continue;
      a.age += stepDt;
      if (a.toRef) {
        a.tx = a.toRef.x;
        a.ty = a.toRef.y ?? a.ty;
        a.tz = a.toRef.z;
      }
      if (a.follow) {
        a.cx = a.follow.x;
        a.cy = a.follow.y ?? a.cy;
        a.cz = a.follow.z;
      }
      if (a.mode === 'emp' && empBoltActive(a.age)) {
        this._emitEmpBolt(a, camX, camY, camZ);
      } else if (a.mode === 'jam') {
        if (a.age >= a.stallTime) {
          a.active = false;
          continue;
        }
        const alpha = jammerFlickerAlpha(this._clock);
        if (alpha > 1e-3 && arcsVisible) {
          this._emitStallArcs(a.cx, a.cy, a.cz, a.seed, stallArcEpoch(a.age), C_JAMMER.r * alpha, C_JAMMER.g * alpha, C_JAMMER.b * alpha, camX, camY, camZ);
        }
      } else {
        const stallAge = a.mode === 'emp' ? a.age - FX.emp.life : a.age;
        if (stallAge >= a.stallTime) {
          a.active = false;
          continue;
        }
        if (arcsVisible) {
          const col = a.by === 'racer' ? C_EMP_RACER : (a.mode === 'stall' && a.by === 'police' ? C_MINE_POLICE : C_EMP);
          this._emitStallArcs(a.cx, a.cy, a.cz, a.seed, stallArcEpoch(stallAge), col.r, col.g, col.b, camX, camY, camZ);
        }
      }
    }

    for (let i = 0; i < SPARK_POOL; i++) {
      const s = this._sparks[i];
      if (!s.active) continue;
      s.age += stepDt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      if (stepDt > 0) {
        s.x += s.vx * stepDt;
        s.y += s.vy * stepDt;
        s.z += s.vz * stepDt;
        s.vy -= _sparkGravity * stepDt;
        if (s.y < s.groundY) {
          s.y = s.groundY;
          s.vy = Math.abs(s.vy) * 0.25;
          s.vx *= 0.72;
          s.vz *= 0.72;
        }
      }
      const alpha = 1 - s.age / s.life;
      this._emitSpark(s, alpha, camX, camY, camZ);
    }

    let mineCount = 0;
    let flareCount = 0;
    if (mines && mines.length > 0) {
      const n = Math.min(MINE_POOL, mines.length);
      const warnR2 = FX.mine.warnRange * FX.mine.warnRange;
      for (let i = 0; i < n; i++) {
        const m = mines[i];
        const mx = m.x;
        const my = m.y ?? 0;
        const mz = m.z;
        const isPolice = m.by === 'police';
        const isRacer = m.by === 'racer';
        const mineCol = isPolice ? C_MINE_POLICE : isRacer ? C_MINE_RACER : C_MINE_PLAYER;
        const flareCol = isPolice ? C_FLARE_POLICE : isRacer ? C_FLARE_RACER : C_FLARE_PLAYER;
        const lampLit = mineLampOn(this._clock, !!m.armed || !!m.heli);

        _mat4.makeTranslation(mx, my, mz);
        this.mineBodyMesh.setMatrixAt(mineCount, _mat4);

        _mat4.makeTranslation(mx, my + FX.mine.height + 0.03, mz);
        this.mineLampMesh.setMatrixAt(mineCount, _mat4);
        this.mineLampMesh.setColorAt(
          mineCount,
          lampLit ? mineCol : C_LAMP_OFF,
        );
        mineCount++;

        if (lampLit) {
          const fy = my + FX.mine.height + 0.06;
          _mat4.makeScale(FX.mine.flareSize, FX.mine.flareSize, FX.mine.flareSize).setPosition(mx, fy, mz);
          this.mineFlareMesh.setMatrixAt(flareCount, _mat4);
          this.mineFlareMesh.setColorAt(flareCount, flareCol);
          let dx = camX - mx;
          let dy = camY - fy;
          let dz = camZ - mz;
          const dl = Math.hypot(dx, dy, dz) || 1;
          this._mineFlareDir.setXYZ(flareCount, dx / dl, dy / dl, dz / dl);
          flareCount++;
        }

        if (isPolice || isRacer) {
          const dx = mx - camX;
          const dz = mz - camZ;
          if (dx * dx + dz * dz <= warnR2) {
            const k = m.armed ? 0.95 : 0.45;
            this._emitWarnCircle(mx, (m.groundY ?? my) + 0.05, mz, FX.mine.triggerRadius, mineCol.r * k, mineCol.g * k, mineCol.b * k);
          }
        }
      }
    }

    this.fxMesh.geometry.setDrawRange(0, this._fxVert);
    this.fxMesh.visible = this._fxVert > 0;
    this._fxPosAttr.needsUpdate = true;
    this._fxColAttr.needsUpdate = true;

    this.wireMesh.geometry.setDrawRange(0, this._wireVert);
    this.wireMesh.visible = this._wireVert > 0;
    this._wirePosAttr.needsUpdate = true;
    this._wireColAttr.needsUpdate = true;

    this.mineBodyMesh.count = mineCount;
    this.mineBodyMesh.visible = mineCount > 0;
    this.mineBodyMesh.instanceMatrix.needsUpdate = true;

    this.mineLampMesh.count = mineCount;
    this.mineLampMesh.visible = mineCount > 0;
    this.mineLampMesh.instanceMatrix.needsUpdate = true;
    if (this.mineLampMesh.instanceColor) this.mineLampMesh.instanceColor.needsUpdate = true;

    this.mineFlareMesh.count = flareCount;
    this.mineFlareMesh.visible = flareCount > 0;
    this.mineFlareMesh.instanceMatrix.needsUpdate = true;
    this._mineFlareDir.needsUpdate = true;
    if (this.mineFlareMesh.instanceColor) this.mineFlareMesh.instanceColor.needsUpdate = true;
  }

  /** Returns the active draw call count of this effects group (always <= 5). */
  drawCalls() {
    let n = 0;
    if (this.fxMesh.visible) n++;
    if (this.wireMesh.visible) n++;
    if (this.mineBodyMesh.visible) n++;
    if (this.mineLampMesh.visible) n++;
    if (this.mineFlareMesh.visible) n++;
    return n;
  }

  /** Removes the group from the scene and disposes geometries and materials. */
  dispose() {
    this.group.parent?.remove(this.group);
    this.fxMesh.geometry.dispose();
    this._fxMat.dispose();
    this.wireMesh.geometry.dispose();
    this._wireMat.dispose();
    this._mineBodyGeo.dispose();
    this._mineBodyMat.dispose();
    this._mineLampGeo.dispose();
    this._mineLampMat.dispose();
    this._mineFlareGeo.dispose();
    this._mineFlareMat.dispose();
  }

  _nextSeed() {
    this._seed = (this._seed + 101) | 0;
    return this._seed;
  }

  /** @returns {RingSlot} */
  _takeRing() {
    let oldest = this._rings[0];
    for (let i = 0; i < RING_POOL; i++) {
      const r = this._rings[i];
      if (!r.active) return r;
      if (r.age > oldest.age) oldest = r;
    }
    return oldest;
  }

  /** @returns {ArcSlot} */
  _takeArc() {
    let oldest = this._arcs[0];
    for (let i = 0; i < ARC_POOL; i++) {
      const a = this._arcs[i];
      if (!a.active) return a;
      if (a.age > oldest.age) oldest = a;
    }
    return oldest;
  }

  /** @returns {SparkSlot} */
  _takeSpark() {
    let oldest = this._sparks[0];
    for (let i = 0; i < SPARK_POOL; i++) {
      const s = this._sparks[i];
      if (!s.active) return s;
      if (s.age > oldest.age) oldest = s;
    }
    return oldest;
  }

  /**
   * @param {number} count @param {number} x @param {number} y @param {number} z @param {number} groundY
   * @param {number} vMin @param {number} vMax @param {number} vyMin @param {number} vyMax
   * @param {number} r @param {number} g @param {number} b
   */
  _spawnSparks(count, x, y, z, groundY, vMin, vMax, vyMin, vyMax, r, g, b) {
    const baseSeed = this._nextSeed();
    for (let i = 0; i < count; i++) {
      const s = this._takeSpark();
      const ang = (i / count) * TAU + hashSigned(baseSeed + i * 17) * 0.22;
      const spd = lerp(vMin, vMax, hashSigned(baseSeed + i * 31) * 0.5 + 0.5);
      const vy = lerp(vyMin, vyMax, hashSigned(baseSeed + i * 47) * 0.5 + 0.5);
      s.active = true;
      s.x = x + Math.sin(ang) * 0.8;
      s.y = y;
      s.z = z + Math.cos(ang) * 0.8;
      s.vx = Math.sin(ang) * spd;
      s.vy = vy;
      s.vz = Math.cos(ang) * spd;
      s.groundY = groundY;
      s.age = 0;
      s.life = lerp(FX.shockwave.sparkLifeMin, FX.shockwave.sparkLifeMax, hashSigned(baseSeed + i * 61) * 0.5 + 0.5);
      s.r = Math.min(1, r * 0.65 + 0.45);
      s.g = Math.min(1, g * 0.65 + 0.45);
      s.b = Math.min(1, b * 0.65 + 0.45);
    }
  }

  _pushFxQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, r, g, b) {
    if (this._fxVert + 6 > FX_MAX_VERTS) return;
    let o = this._fxVert * 3;
    const p = this._fxPos;
    const col = this._fxCol;
    p[o] = ax; p[o + 1] = ay; p[o + 2] = az;
    p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz;
    p[o + 6] = cx; p[o + 7] = cy; p[o + 8] = cz;
    p[o + 9] = ax; p[o + 10] = ay; p[o + 11] = az;
    p[o + 12] = cx; p[o + 13] = cy; p[o + 14] = cz;
    p[o + 15] = dx; p[o + 16] = dy; p[o + 17] = dz;
    for (let k = 0; k < 6; k++) {
      col[o] = r; col[o + 1] = g; col[o + 2] = b;
      o += 3;
    }
    this._fxVert += 6;
  }

  _pushWireSeg(ax, ay, az, bx, by, bz, r, g, b) {
    if (this._wireVert + 2 > WIRE_MAX_VERTS) return;
    const o = this._wireVert * 3;
    const p = this._wirePos;
    const col = this._wireCol;
    p[o] = ax; p[o + 1] = ay; p[o + 2] = az;
    p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz;
    col[o] = r; col[o + 1] = g; col[o + 2] = b;
    col[o + 3] = r; col[o + 4] = g; col[o + 5] = b;
    this._wireVert += 2;
  }

  _emitStaticRing(cx, cy, cz, rIn, rOut, r, g, b, t) {
    const segs = FX.shockwave.segments;
    const epoch = Math.floor(t * FX.jammer.staticHz);
    for (let i = 0; i < segs; i++) {
      const n = 0.55 + 0.45 * Math.abs(hashSigned(epoch * 73 + i * 19));
      const c0 = RING_COS[i], s0 = RING_SIN[i];
      const c1 = RING_COS[i + 1], s1 = RING_SIN[i + 1];
      this._pushFxQuad(
        cx + c0 * rIn, cy, cz + s0 * rIn,
        cx + c0 * rOut, cy, cz + s0 * rOut,
        cx + c1 * rOut, cy, cz + s1 * rOut,
        cx + c1 * rIn, cy, cz + s1 * rIn,
        r * n, g * n, b * n,
      );
    }
  }

  _emitFlatRing(cx, cy, cz, rIn, rOut, r, g, b) {
    const segs = FX.shockwave.segments;
    for (let i = 0; i < segs; i++) {
      const c0 = RING_COS[i], s0 = RING_SIN[i];
      const c1 = RING_COS[i + 1], s1 = RING_SIN[i + 1];
      this._pushFxQuad(
        cx + c0 * rIn, cy, cz + s0 * rIn,
        cx + c0 * rOut, cy, cz + s0 * rOut,
        cx + c1 * rOut, cy, cz + s1 * rOut,
        cx + c1 * rIn, cy, cz + s1 * rIn,
        r, g, b,
      );
    }
  }

  _emitWallRing(cx, cy, cz, radius, height, r, g, b) {
    const segs = FX.shockwave.wallQuads;
    const y1 = cy + height;
    for (let i = 0; i < segs; i++) {
      const c0 = WALL_COS[i], s0 = WALL_SIN[i];
      const c1 = WALL_COS[i + 1], s1 = WALL_SIN[i + 1];
      this._pushFxQuad(
        cx + c0 * radius, cy, cz + s0 * radius,
        cx + c0 * radius, y1, cz + s0 * radius,
        cx + c1 * radius, y1, cz + s1 * radius,
        cx + c1 * radius, cy, cz + s1 * radius,
        r, g, b,
      );
    }
  }

  _emitDome(cx, cy, cz, radius, r, g, b) {
    const rings = FX.dome.rings;
    const sides = FX.dome.sides;
    for (let k = 0; k < rings; k++) {
      const rr = DOME_RING_R[k] * radius;
      const ry = cy + DOME_RING_Y[k] * radius;
      const nextR = k + 1 < rings ? DOME_RING_R[k + 1] * radius : 0;
      const nextY = k + 1 < rings ? cy + DOME_RING_Y[k + 1] * radius : cy + radius;
      for (let i = 0; i < sides; i++) {
        const c0 = DOME_COS[i], s0 = DOME_SIN[i];
        const c1 = DOME_COS[i + 1], s1 = DOME_SIN[i + 1];
        this._pushWireSeg(cx + c0 * rr, ry, cz + s0 * rr, cx + c1 * rr, ry, cz + s1 * rr, r, g, b);
        this._pushWireSeg(cx + c0 * rr, ry, cz + s0 * rr, cx + c0 * nextR, nextY, cz + s0 * nextR, r, g, b);
      }
    }
  }

  _emitWarnCircle(cx, cy, cz, radius, r, g, b) {
    const segs = FX.mine.warnSegments;
    for (let i = 0; i < segs; i++) {
      this._pushWireSeg(
        cx + WARN_COS[i] * radius, cy, cz + WARN_SIN[i] * radius,
        cx + WARN_COS[i + 1] * radius, cy, cz + WARN_SIN[i + 1] * radius,
        r, g, b,
      );
    }
  }

  _emitRibbonSeg(ax, ay, az, bx, by, bz, halfW, camX, camY, camZ, r, g, b) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
    const tx = camX - mx, ty = camY - my, tz = camZ - mz;
    let sx = dy * tz - dz * ty;
    let sy = dz * tx - dx * tz;
    let sz = dx * ty - dy * tx;
    const sl = Math.hypot(sx, sy, sz);
    if (sl > 1e-4) {
      sx = (sx / sl) * halfW;
      sy = (sy / sl) * halfW;
      sz = (sz / sl) * halfW;
    } else {
      sx = halfW;
      sy = 0;
      sz = 0;
    }
    this._pushFxQuad(
      ax - sx, ay - sy, az - sz,
      ax + sx, ay + sy, az + sz,
      bx + sx, by + sy, bz + sz,
      bx - sx, by - sy, bz - sz,
      r, g, b,
    );
  }

  /** @param {ArcSlot} a @param {number} camX @param {number} camY @param {number} camZ */
  _emitEmpBolt(a, camX, camY, camZ) {
    const segs = FX.emp.segments;
    const epoch = empBoltEpoch(a.age);
    const seed = a.seed + epoch * 997;
    const fx = a.tx - a.x, fy = a.ty - a.y, fz = a.tz - a.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const ux = fx / fl, uy = fy / fl, uz = fz / fl;

    let ax = -uz, ay = 0, az = ux;
    let al = Math.hypot(ax, ay, az);
    if (al < 1e-4) {
      ax = 1; ay = 0; az = 0;
    } else {
      ax /= al; az /= al;
    }
    const bx = uy * az - uz * ay;
    const by = uz * ax - ux * az;
    const bz = ux * ay - uy * ax;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      let ox = 0, oy = 0, oz = 0;
      if (i > 0 && i < segs) {
        const ang = (hashSigned(seed + i * 29) * 0.5 + 0.5) * TAU;
        const mag = FX.emp.jitter * (0.25 + 0.75 * Math.abs(hashSigned(seed + i * 53)));
        const ca = Math.cos(ang) * mag;
        const sa = Math.sin(ang) * mag;
        ox = ax * ca + bx * sa;
        oy = ay * ca + by * sa;
        oz = az * ca + bz * sa;
      }
      BOLT_PTS_X[i] = lerp(a.x, a.tx, t) + ox;
      BOLT_PTS_Y[i] = lerp(a.y, a.ty, t) + oy;
      BOLT_PTS_Z[i] = lerp(a.z, a.tz, t) + oz;
    }

    const hwOuter = FX.emp.width * 0.5;
    const hwCore = hwOuter * FX.emp.coreWidthFrac;
    const boltCol = a.by === 'racer' ? C_EMP_RACER : C_EMP;
    for (let i = 0; i < segs; i++) {
      const x0 = BOLT_PTS_X[i], y0 = BOLT_PTS_Y[i], z0 = BOLT_PTS_Z[i];
      const x1 = BOLT_PTS_X[i + 1], y1 = BOLT_PTS_Y[i + 1], z1 = BOLT_PTS_Z[i + 1];
      this._emitRibbonSeg(x0, y0, z0, x1, y1, z1, hwOuter, camX, camY, camZ, boltCol.r, boltCol.g, boltCol.b);
      this._emitRibbonSeg(x0, y0, z0, x1, y1, z1, hwCore, camX, camY, camZ, C_CORE.r, C_CORE.g, C_CORE.b);
    }
  }

  _emitStallArcs(cx, cy, cz, baseSeed, epoch, r, g, b, camX, camY, camZ) {
    const count = FX.arc.count;
    const segs = FX.arc.segments;
    const hw = FX.arc.width * 0.5;
    for (let k = 0; k < count; k++) {
      const seed = baseSeed + epoch * 401 + k * 79;
      const sx = cx + hashSigned(seed + 1) * 0.85;
      const sy = cy + 0.45 + (hashSigned(seed + 2) * 0.5 + 0.5) * 0.9;
      const sz = cz + hashSigned(seed + 3) * 1.5;
      const len = lerp(FX.arc.minLen, FX.arc.maxLen, hashSigned(seed + 4) * 0.5 + 0.5);
      const yaw = (hashSigned(seed + 5) * 0.5 + 0.5) * TAU;
      const pitch = hashSigned(seed + 6) * 0.6;
      const cp = Math.cos(pitch);
      const dx = Math.sin(yaw) * cp * len;
      const dy = Math.sin(pitch) * len;
      const dz = Math.cos(yaw) * cp * len;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        let jx = 0, jy = 0, jz = 0;
        if (i > 0 && i < segs) {
          jx = hashSigned(seed + 10 + i * 7) * FX.arc.jitter;
          jy = hashSigned(seed + 11 + i * 11) * FX.arc.jitter;
          jz = hashSigned(seed + 12 + i * 13) * FX.arc.jitter;
        }
        ARC_PTS_X[i] = sx + dx * t + jx;
        ARC_PTS_Y[i] = Math.max(cy + 0.15, sy + dy * t + jy);
        ARC_PTS_Z[i] = sz + dz * t + jz;
      }
      for (let i = 0; i < segs; i++) {
        this._emitRibbonSeg(
          ARC_PTS_X[i], ARC_PTS_Y[i], ARC_PTS_Z[i],
          ARC_PTS_X[i + 1], ARC_PTS_Y[i + 1], ARC_PTS_Z[i + 1],
          hw, camX, camY, camZ, r, g, b,
        );
      }
    }
  }

  /** @param {SparkSlot} s @param {number} alpha @param {number} camX @param {number} camY @param {number} camZ */
  _emitSpark(s, alpha, camX, camY, camZ) {
    const vl = Math.hypot(s.vx, s.vy, s.vz) || 1;
    const len = 0.25 + Math.min(0.65, vl * 0.032);
    const tailX = s.x - (s.vx / vl) * len;
    const tailY = s.y - (s.vy / vl) * len;
    const tailZ = s.z - (s.vz / vl) * len;
    this._emitRibbonSeg(tailX, tailY, tailZ, s.x, s.y, s.z, 0.045, camX, camY, camZ, s.r * alpha, s.g * alpha, s.b * alpha);
  }
}
