/**
 * What weapons look like: bolts and arcs, mines, and the air that shockwaves and blasts bend (`render/warp.js`) with the dust it lifts.
 * Fixed pools, at most 5 draw calls; every material comes from psx.js; update() performs zero allocations per frame.
 */

import * as THREE from 'three';
import { TAU, lerp } from '../core/mathx.js';
import { psxBasic, psxFlare, psxLambert } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';
import { Warps, frontAt, gulpAt } from '../render/warp.js';
import { FX, empBoltActive, empBoltEpoch, hashSigned, jammerFlickerAlpha, mineBlinkHz, stallArcEpoch, stallArcVisible } from './look.js';

/**
 * @typedef {{ x: number, y?: number, z: number }} VecLike
 * @typedef {{ x: number, y?: number, z: number, vx?: number, vz?: number }} Mover
 * `near` is how far off the nearest car is, `gx` and `gz` how the road climbs there, `phase` where its lamp is (kept by `update`).
 * @typedef {{ x: number, y?: number, z: number, groundY?: number, armed: boolean, by: 'player' | 'police' | 'racer', heli?: boolean, falling?: boolean, near?: number, gx?: number, gz?: number, phase?: number }} MineInput
 * @typedef {{
 *   by?: 'player' | 'police' | 'racer',
 *   to?: VecLike,
 *   target?: VecLike,
 *   follow?: Mover,
 *   stallTime?: number,
 *   time?: number,
 *   size?: number,
 *   warpScale?: number,
 * }} FxOptions
 * @typedef {{ active: boolean, inward: boolean, x: number, y: number, z: number, age: number, life: number, size: number, scale: number, follow: Mover | null, done: number }} WaveSlot
 * @typedef {{
 *   active: boolean,
 *   mode: 'emp' | 'tesla' | 'stall' | 'jam',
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

const WAVE_POOL = FX.pools.waves;
const MINE_POOL = FX.pools.mines;
const ARC_POOL = FX.pools.arcs;

const FX_MAX_VERTS = ARC_POOL * Math.max(FX.emp.segments * 4, FX.arc.count * FX.arc.segments) * 6;

const BOLT_PTS_X = new Float32Array(FX.emp.segments + 1);
const BOLT_PTS_Y = new Float32Array(FX.emp.segments + 1);
const BOLT_PTS_Z = new Float32Array(FX.emp.segments + 1);

const ARC_PTS_X = new Float32Array(FX.arc.segments + 1);
const ARC_PTS_Y = new Float32Array(FX.arc.segments + 1);
const ARC_PTS_Z = new Float32Array(FX.arc.segments + 1);

const C_EMP = new THREE.Color(FX.emp.color);
const C_EMP_RACER = new THREE.Color(FX.emp.racerColor);
const C_CORE = new THREE.Color(FX.emp.coreColor);
const C_JAMMER = new THREE.Color(FX.jammer.color);
const C_MINE = {
  player: new THREE.Color(FX.mine.playerColor),
  police: new THREE.Color(FX.mine.policeColor),
  racer: new THREE.Color(FX.mine.racerColor),
};
/** The road's dust in the air a front stirs up. */
const HAZE = [0.62, 0.6, 0.57];
const HAZE_THIN = [0.44, 0.43, 0.42];

const _color = new THREE.Color();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
/** One puff of dust, filled anew for each: nothing is made in `update`. */
const _puff = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: 1, s1: 1, alpha: 0, c0: HAZE, c1: HAZE_THIN, groundY: 0, drag: 1.4 };

/** White light on the road, even up to the rim, where it ends. */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, v] of [[0, 1], [0.35, 0.5], [0.8, 0.34], [0.9, 0.42], [1, 0]]) light.addColorStop(at, `rgb(${v * 255}, ${v * 255}, ${v * 255})`);
  g.fillStyle = light;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * A mine: a squat iron body bolted to the road by six claws, and over it a dome; `slit` is the glowing gap between its two halves alone.
 * @returns {{ body: THREE.BufferGeometry, slit: THREE.BufferGeometry }}
 */
function mineGeometry() {
  const build = () => ({ pos: /** @type {number[]} */ ([]), nor: /** @type {number[]} */ ([]), col: /** @type {number[]} */ ([]) });
  const tri = (/** @type {ReturnType<typeof build>} */ g, /** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c, /** @type {THREE.Color} */ color) => {
    _x.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _y.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _z.crossVectors(_x, _y).normalize();
    g.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      g.nor.push(_z.x, _z.y, _z.z);
      g.col.push(color.r, color.g, color.b);
    }
  };
  /** Turns an outline of [radius, height] round the middle. */
  const lathe = (/** @type {ReturnType<typeof build>} */ g, /** @type {number[][]} */ line, /** @type {number} */ sides, /** @type {THREE.Color[]} */ colors) => {
    const at = (/** @type {number[]} */ p, /** @type {number} */ i) => [Math.cos((i / sides) * TAU) * p[0], p[1], Math.sin((i / sides) * TAU) * p[0]];
    for (let k = 0; k + 1 < line.length; k++) {
      for (let i = 0; i < sides; i++) {
        const [a, b, c, d] = [at(line[k], i), at(line[k + 1], i), at(line[k + 1], i + 1), at(line[k], i + 1)];
        if (line[k][0] > 0) tri(g, a, b, d, colors[k]);
        if (line[k + 1][0] > 0) tri(g, b, c, d, colors[k]);
        else if (line[k][0] > 0) tri(g, a, b, d, colors[k]);
      }
    }
  };
  const [iron, worn, rust, steel] = [0x141519, 0x222327, 0x2a1810, 0x3c3a38].map((c) => new THREE.Color(c));
  const body = build();
  lathe(body, [[0.5, 0], [0.56, 0.07], [0.52, 0.17], [0.36, 0.25], [0.32, 0.25], [0.31, 0.29]], 12, [iron, rust, worn, steel, iron]);
  lathe(body, [[0.33, 0.35], [0.31, 0.42], [0.2, 0.5], [0.07, 0.53], [0.07, 0.57], [0, 0.57]], 12, [steel, worn, iron, steel, steel]);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    // Along a claw: how far out, how high, half its width, its thickness.
    const joints = [[0.4, 0.2, 0.09, 0.11], [0.66, 0.27, 0.075, 0.1], [0.84, 0.15, 0.05, 0.07], [0.93, -0.04, 0.012, 0.02]];
    const ring = joints.map(([out, up, w, h]) => [[-w, h / 2], [w, h / 2], [w, -h / 2], [-w, -h / 2]].map(([side, lift]) => [c * out - s * side, up + lift, s * out + c * side]));
    for (let k = 0; k + 1 < ring.length; k++) {
      for (let e = 0; e < 4; e++) {
        const [p, q, r, t] = [ring[k][e], ring[k][(e + 1) % 4], ring[k + 1][(e + 1) % 4], ring[k + 1][e]];
        tri(body, p, q, t, e ? iron : steel);
        tri(body, q, r, t, e ? iron : steel);
      }
    }
  }
  const slit = build();
  lathe(slit, [[0.3, 0.28], [0.31, 0.36]], 12, [new THREE.Color(1, 1, 1)]);
  const done = (/** @type {ReturnType<typeof build>} */ g) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
    geo.setAttribute('bake', new THREE.Float32BufferAttribute(new Float32Array(g.pos.length), 3));
    return geo;
  };
  return { body: done(body), slit: done(slit) };
}

/** Pooled weapon effects: bolts, arcs, mines, and the warps and dust of shockwaves. */
export class WeaponEffects {
  /** @param {THREE.Object3D | null} [parent] @param {import('../render/puffs.js').Puffs | null} [puffs] the game's smoke, for the dust */
  constructor(parent = null, puffs = null) {
    this.group = new THREE.Group();
    this.group.name = 'weapon-effects';
    if (parent) parent.add(this.group);
    this.puffs = puffs;

    this._clock = 0;
    this._frame = 0;
    this._seed = 1;
    this.warps = new Warps();
    /** Whether the picture bends (WARP under SCREEN FX); without it the dust has to say it all. */
    this.warped = true;

    /** @type {WaveSlot[]} */
    this._waves = Array.from({ length: WAVE_POOL }, () => ({ active: false, inward: false, x: 0, y: 0, z: 0, age: 0, life: 1, size: 0, scale: 1, follow: null, done: 0 }));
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

    const { body, slit } = mineGeometry();
    const lying = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const facing = new THREE.PlaneGeometry(1, 1);
    this._mineFlareDir = new THREE.InstancedBufferAttribute(new Float32Array(MINE_POOL * 3), 3);
    facing.setAttribute('aDir', this._mineFlareDir);
    const pool = (/** @type {string} */ name, /** @type {THREE.BufferGeometry} */ geo, /** @type {THREE.Material} */ mat, /** @type {number} */ order) => {
      const mesh = new THREE.InstancedMesh(geo, mat, MINE_POOL);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MINE_POOL * 3).fill(1), 3);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.count = 0;
      mesh.visible = false;
      return mesh;
    };
    this.mineBodyMesh = pool('weapon-mines', body, psxLambert({ vertexColors: true, baked: true }), 0);
    this.mineLampMesh = pool('weapon-mine-lamps', slit, psxBasic({ color: 0xffffff, side: THREE.DoubleSide }), 0);
    this.mineFlareMesh = pool('weapon-mine-flares', facing, psxFlare(flareTexture(), 160), 5);
    // The light it throws on the road ends where it goes off.
    this.mineGlowMesh = pool('weapon-mine-glow', lying, psxBasic({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }), 3);
    this._mineMeshes = [this.mineBodyMesh, this.mineLampMesh, this.mineFlareMesh, this.mineGlowMesh];

    this.group.add(this.fxMesh, ...this._mineMeshes);
    this._fxVert = 0;
  }

  /**
   * Starts a pooled weapon effect and returns the requested camera bump (6 for shockwave, 0 otherwise). A mine is here only the air it moves: the
   * explosion itself is `DamageFx.burst(..., 'mine')`.
   * @param {'emp' | 'tesla' | 'shockwave' | 'shockwaveCharge' | 'mine' | 'stall' | 'jammer'} kind
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {FxOptions} [opts]
   * @returns {number}
   */
  fx(kind, x, y, z, opts = {}) {
    const by = opts.by === 'police' ? 'police' : opts.by === 'racer' ? 'racer' : 'player';
    if (kind === 'emp' || kind === 'tesla') {
      const slot = this._takeArc();
      const to = opts.to;
      const target = opts.target || to;
      const stallDefault = by === 'police' ? FX.emp.policeStallTime : by === 'racer' ? FX.emp.racerStallTime : FX.emp.playerStallTime;
      slot.active = true;
      slot.mode = kind;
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
      this.warps.add('emp', wx, wy, wz, { follow: slot.follow, scale: opts.warpScale ?? (kind === 'tesla' ? FX.emp.teslaWarp : 1) });
      return 0;
    }

    if (kind === 'shockwave') {
      const size = opts.size ?? (by === 'player' ? FX.shockwave.radius : FX.shockwave.policeRadius);
      const scale = opts.warpScale ?? 1;
      this.warps.add('shockwave', x, y, z, { size, follow: opts.follow, scale });
      this._wave(x, y, z, false, FX.shockwave.life, size, scale, opts.follow);
      return FX.shockwave.cameraBump;
    }

    if (kind === 'shockwaveCharge') {
      const life = by === 'racer' ? FX.charge.racerLife : FX.charge.life;
      this.warps.add('suck', x, y, z, { size: FX.charge.radius, life, follow: opts.follow });
      this.warps.add('pull', x, y, z, { life, follow: opts.follow });
      this._wave(x, y, z, true, life, FX.charge.radius, 1, opts.follow);
      return 0;
    }

    if (kind === 'mine') {
      this.warps.add('blast', x, y, z, { size: (opts.size ?? FX.mine.splash) * 1.3, scale: opts.warpScale ?? 1 });
      return 0;
    }

    if (kind === 'jammer') {
      this.warps.add('emp', x, y, z, { size: FX.jammer.radius, life: FX.jammer.life, follow: opts.follow });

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

  /** Ends every effect without freeing the pools. */
  clear() {
    for (const w of this._waves) w.active = false;
    for (const a of this._arcs) a.active = false;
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

    const camX = camera ? camera.position.x : 0;
    const camY = camera ? camera.position.y : 5;
    const camZ = camera ? camera.position.z : -10;
    const arcsVisible = stallArcVisible(this._frame);

    this._fxVert = 0;

    for (let i = 0; i < WAVE_POOL; i++) if (this._waves[i].active) this._stepWave(this._waves[i], stepDt);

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
      if ((a.mode === 'emp' || a.mode === 'tesla') && empBoltActive(a.age)) {
        this._emitEmpBolt(a, camX, camY, camZ);
        if (a.mode === 'tesla') this._emitEmpBolt(a, camX, camY, camZ, 4099);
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
        const stallAge = a.mode === 'stall' ? a.age : a.age - FX.emp.life;
        if (stallAge >= a.stallTime) {
          a.active = false;
          continue;
        }
        if (arcsVisible) {
          const col = a.by === 'racer' ? C_EMP_RACER : (a.mode === 'stall' && a.by === 'police' ? C_MINE.police : C_EMP);
          this._emitStallArcs(a.cx, a.cy, a.cz, a.seed, stallArcEpoch(stallAge), col.r, col.g, col.b, camX, camY, camZ);
        }
      }
    }

    let count = 0;
    let lit = 0;
    if (mines) {
      const n = Math.min(MINE_POOL, mines.length);
      for (let i = 0; i < n; i++) {
        const m = mines[i];
        const my = m.y ?? 0;
        const color = C_MINE[m.by] ?? C_MINE.player;
        const live = m.armed || !!m.heli;
        m.phase = (m.phase ?? i * 0.37) + (live ? stepDt * mineBlinkHz(m.near ?? Infinity) : 0);
        const on = live && m.phase % 1 < FX.mine.lampOn;

        // Flat on the road, whichever way that climbs.
        _x.set(1, m.gx ?? 0, 0).normalize();
        _z.set(0, m.gz ?? 0, 1).normalize();
        _y.crossVectors(_z, _x).normalize();
        _mat4.makeBasis(_x, _y, _z).setPosition(m.x, my, m.z);
        this.mineBodyMesh.setMatrixAt(count, _mat4);
        this.mineLampMesh.setMatrixAt(count, _mat4);
        this.mineLampMesh.setColorAt(count, _color.copy(color).multiplyScalar(on ? 2.4 : live ? FX.mine.lampOff : 0.05));
        if (!m.falling) {
          const wide = FX.mine.triggerRadius * 2;
          _mat4.makeBasis(_x.multiplyScalar(wide), _y, _z.multiplyScalar(wide)).setPosition(m.x, (m.groundY ?? my) + 0.04, m.z);
          this.mineGlowMesh.setMatrixAt(lit, _mat4);
          this.mineGlowMesh.setColorAt(lit++, _color.copy(color).multiplyScalar(on ? 2 : live ? 0.8 : 0.2));
        }
        const fy = my + 0.34;
        const size = on ? FX.mine.flareSize : 0.001;
        _mat4.makeScale(size, size, size).setPosition(m.x, fy, m.z);
        this.mineFlareMesh.setMatrixAt(count, _mat4);
        this.mineFlareMesh.setColorAt(count, _color.copy(color).multiplyScalar(1.8));
        const [dx, dy, dz] = [camX - m.x, camY - fy, camZ - m.z];
        const dl = Math.hypot(dx, dy, dz) || 1;
        this._mineFlareDir.setXYZ(count, dx / dl, dy / dl, dz / dl);
        count++;
      }
    }

    this.fxMesh.geometry.setDrawRange(0, this._fxVert);
    this.fxMesh.visible = this._fxVert > 0;
    if (this._fxVert) this._fxPosAttr.needsUpdate = this._fxColAttr.needsUpdate = true;

    for (const mesh of this._mineMeshes) {
      mesh.count = mesh === this.mineGlowMesh ? lit : count;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this._mineFlareDir.needsUpdate = count > 0;
  }

  /** @param {number} x @param {number} y @param {number} z @param {boolean} inward @param {number} life @param {number} size @param {number} scale @param {Mover} [follow] */
  _wave(x, y, z, inward, life, size, scale, follow) {
    let w = this._waves[0];
    for (const other of this._waves) {
      if (!other.active) {
        w = other;
        break;
      }
      if (other.age > w.age) w = other;
    }
    Object.assign(w, { active: true, inward, x, y, z, age: 0, life, size, scale, follow: follow ?? null, done: 0 });
    this._nextSeed();
  }

  /** The dust along a front: it lifts behind one that runs out, and is drawn in with one that a car sucks in. @param {WaveSlot} w @param {number} dt */
  _stepWave(w, dt) {
    w.age += dt;
    if (w.follow) {
      w.x = w.follow.x;
      w.y = w.follow.y ?? w.y;
      w.z = w.follow.z;
    }
    const k = Math.min(1, w.age / w.life);
    const how = w.inward ? FX.charge : FX.shockwave;
    const { puffs: most, alpha } = this.warped ? how.haze : how.bare;
    const [vx, vz] = [w.follow?.vx ?? 0, w.follow?.vz ?? 0];
    // Where the front is wide it takes more dust to follow it.
    const due = this.puffs ? Math.floor(most * (w.inward ? k : frontAt(k) ** 1.5)) : 0;
    const p = _puff;
    for (; w.done < due; w.done++) {
      const a = w.done * 2.39996 + hashSigned(this._seed + w.done * 7) * 0.4;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const { way, power } = gulpAt(k);
      const r = w.inward ? w.size * (1 - 0.6 * way) : w.size * frontAt(k) * (0.9 + 0.08 * hashSigned(this._seed + w.done * 13));
      const out = w.inward ? -r / 0.32 : 2 + 9 * (1 - k);
      p.x = w.x + c * r;
      p.y = w.y + (w.inward ? 0.5 + 0.4 * hashSigned(w.done * 31) : 0.6);
      p.z = w.z + s * r;
      p.vx = vx * (w.inward ? 1 : 0.55) + c * out;
      p.vz = vz * (w.inward ? 1 : 0.55) + s * out;
      p.vy = w.inward ? 0.1 : 0.9 + 0.7 * Math.abs(hashSigned(w.done * 17));
      p.life = w.inward ? 0.34 : this.warped ? 0.8 : 1.2;
      p.s0 = w.inward ? 1.5 : 2;
      p.s1 = w.inward ? 0.6 : 5;
      p.alpha = alpha * (w.inward ? 0.5 + 0.5 * power : w.scale * (1 - 0.45 * k));
      p.groundY = w.y;
      p.drag = w.inward ? 0.2 : 1.6;
      this.puffs?.smoke(p);
    }
    if (k >= 1) w.active = false;
  }

  /** How many draw calls this group takes now, 5 at most. */
  drawCalls() {
    return this._mineMeshes.filter((m) => m.visible).length + (this.fxMesh.visible ? 1 : 0);
  }

  /** Removes the group from the scene and disposes geometries and materials. */
  dispose() {
    this.group.parent?.remove(this.group);
    for (const mesh of [this.fxMesh, ...this._mineMeshes]) {
      mesh.geometry.dispose();
      /** @type {THREE.Material} */ (mesh.material).dispose();
    }
  }

  _nextSeed() {
    this._seed = (this._seed + 101) | 0;
    return this._seed;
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
  _emitEmpBolt(a, camX, camY, camZ, strand = 0) {
    const segs = FX.emp.segments;
    const epoch = empBoltEpoch(a.age);
    const seed = a.seed + epoch * 997 + strand;
    // A tesla's leaps over the roof in a bow, or the car it comes from would hide it.
    const bow = a.mode === 'tesla' ? FX.emp.teslaBow * (strand ? 0.55 : 1) : 0;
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
      BOLT_PTS_Y[i] = lerp(a.y, a.ty, t) + oy + bow * Math.sin(Math.PI * t);
      BOLT_PTS_Z[i] = lerp(a.z, a.tz, t) + oz;
    }

    const hwOuter = FX.emp.width * 0.5 * (a.mode === 'tesla' ? FX.emp.teslaWidth : 1);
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
}
