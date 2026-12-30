/**
 * What weapons look like: the static an EMP throws and the arcs that crawl over what they hit, with the picture they break
 * (`render/torn.js`); mines; and the air that shockwaves and blasts bend (`render/warp.js`) with the dust it lifts.
 * Fixed pools, at most 5 draw calls; every material comes from psx.js; update() performs zero allocations per frame.
 */

import * as THREE from 'three';
import { TAU, lerp } from '../core/mathx.js';
import { psxBasic, psxFlare, psxLambert } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';
import { Torn } from '../render/torn.js';
import { Warps, frontAt, gulpAt } from '../render/warp.js';
import { crushPoint } from '../vehicles/crush.js';
import { FX, crawlPower, filamentAt, hashSigned, jammerFlickerAlpha, mineBlinkHz, ringReachTime, staticRingAt } from './look.js';
import { crawl } from './skin.js';

/**
 * @typedef {{ x: number, y?: number, z: number }} VecLike
 * @typedef {{ x: number, y?: number, z: number, vx?: number, vz?: number }} Mover
 * `near` is how far off the nearest car is, `gx` and `gz` how the road climbs there, `phase` where its lamp is (kept by `update`).
 * @typedef {{ x: number, y?: number, z: number, groundY?: number, armed: boolean, by: 'player' | 'police' | 'racer', heli?: boolean, falling?: boolean, near?: number, gx?: number, gz?: number, phase?: number }} MineInput
 * @typedef {{
 *   by?: 'player' | 'police' | 'racer',
 *   to?: VecLike,
 *   from?: VecLike | null,
 *   source?: Mover | null,
 *   follow?: Mover | null,
 *   stallTime?: number,
 *   spreadRange?: number,
 *   delay?: number,
 *   whole?: boolean,
 *   time?: number,
 *   size?: number,
 *   warpScale?: number,
 * }} FxOptions
 * @typedef {{ active: boolean, inward: boolean, x: number, y: number, z: number, age: number, life: number, size: number, scale: number, follow: Mover | null, done: number }} WaveSlot
 * `x`, `y`, `z` count from the car it comes from (`source`) and `tx`, `ty`, `tz` from what it hits (`follow`), or from the world.
 * @typedef {{
 *   active: boolean, by: 'player' | 'police' | 'racer',
 *   x: number, y: number, z: number, tx: number, ty: number, tz: number,
 *   source: Mover | null, follow: Mover | null,
 *   age: number, stall: number, spreadRange: number, whole: boolean, landed: boolean, scale: number, seed: number,
 *   air: import('../render/torn.js').TornItem | null,
 * }} Filament
 * @typedef {{ active: boolean, by: 'player' | 'police' | 'racer', x: number, y: number, z: number, radius: number, age: number, life: number, follow: Mover | null, seed: number }} StaticRing
 * @typedef {{ active: boolean, by: 'player' | 'police' | 'racer', x: number, y: number, z: number, follow: Mover | null, delay: number, stall: number, scale: number, whole: boolean, seed: number }} SpreadHit
 * Where a body is: its skin, its place, and the dents it has.
 * @typedef {{ skin: import('./skin.js').Skin, matrix: THREE.Matrix4, dent: ArrayLike<number> | null }} Worn
 * Arcs that crawl over a body: each a row of points of its skin that moves on by one with every beat.
 * @typedef {{ active: boolean, on: any, age: number, life: number, color: THREE.Color, jam: boolean, smoke: number, beat: number, seed: number, scale: number, paths: Int16Array }} Crawl
 * @typedef {{ on: boolean, by: 'player' | 'police' | 'racer', x: number, y: number, z: number, tx: number, ty: number, tz: number, progress: number }} Aim
 */

const WAVE_POOL = FX.pools.waves;
const MINE_POOL = FX.pools.mines;
const FILAMENTS = FX.pools.filaments;
const CRAWLS = FX.pools.crawls;
const RINGS = FX.pools.rings;
const SPREADS = FX.pools.spreads;
const { steps: STEPS, dashes: DASHES, spikes: SPIKES } = FX.emp;
const { arcs: ARCS, points: POINTS } = FX.crawl;
const { blocks: RING_BLOCKS, lines: RING_LINES } = FX.staticRing;

/** Six corners a ribbon's piece, two ribbons (the light and its core) everywhere, plus flat quads for static rings. */
const FX_MAX_VERTS = 12 * (FILAMENTS * (DASHES + SPIKES) + 2 * STEPS + CRAWLS * ARCS * (POINTS - 1) * 2)
  + 6 * RINGS * (RING_BLOCKS * 2 + RING_LINES);

const LINE_X = new Float32Array(STEPS + 1);
const LINE_Y = new Float32Array(STEPS + 1);
const LINE_Z = new Float32Array(STEPS + 1);

const TINT = { player: new THREE.Color(FX.emp.color), police: new THREE.Color(FX.emp.policeColor), racer: new THREE.Color(FX.emp.racerColor) };
/** The same for the picture it breaks, as bright as each other. */
const TORN_TINT = { player: [0.4, 0.95, 1.5], police: [1.7, 0.5, 0.42], racer: [1.05, 0.55, 1.6] };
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
const _spark = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.4, size: 0.07, color: [2, 2.2, 2.6], spread: 0.5 };
const _cough = { x: 0, y: 0, z: 0, vx: 0, vy: 1.6, vz: 0, life: 1.3, s0: 0.45, s1: 2.6, alpha: 0.6, c0: [0.2, 0.2, 0.21], c1: [0.34, 0.34, 0.36], spread: 0.5, groundY: 0, drag: 1.2 };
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

/** Pooled weapon effects: filaments, crawling arcs, mines, and the warps and dust of shockwaves. */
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
    this.torn = new Torn();
    /** Where the body of a car is that arcs crawl over; the Drive knows. @type {(on: any) => Worn | null} */
    this.worn = () => null;
    /** Whether the picture bends (WARP under SCREEN FX); without it the dust has to say it all. */
    this.warped = true;

    /** @type {WaveSlot[]} */
    this._waves = Array.from({ length: WAVE_POOL }, () => ({ active: false, inward: false, x: 0, y: 0, z: 0, age: 0, life: 1, size: 0, scale: 1, follow: null, done: 0 }));
    /** @type {Filament[]} */
    this._filaments = Array.from({ length: FILAMENTS }, () => ({
      active: false, by: 'player', x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, source: null, follow: null, age: 0, stall: 0, spreadRange: 0, whole: false, landed: false, scale: 1, seed: 0, air: null,
    }));
    /** @type {StaticRing[]} */
    this._rings = Array.from({ length: RINGS }, () => ({
      active: false, by: 'player', x: 0, y: 0, z: 0, radius: 0, age: 0, life: FX.staticRing.life, follow: null, seed: 0,
    }));
    /** @type {SpreadHit[]} */
    this._spreadHits = Array.from({ length: SPREADS }, () => ({
      active: false, by: 'player', x: 0, y: 0, z: 0, follow: null, delay: 0, stall: 0, scale: FX.staticRing.warpScale, whole: false, seed: 0,
    }));
    /** @type {Crawl[]} */
    this._crawls = Array.from({ length: CRAWLS }, () => ({ active: false, on: null, age: 0, life: 0, color: TINT.player, jam: false, smoke: 0, beat: -1, seed: 0, scale: 1, paths: new Int16Array(ARCS * POINTS).fill(-1) }));
    /** The filaments that feel for a target while a lock grows: the player's, and the one that is after the player. @type {Aim[]} */
    this._aims = Array.from({ length: 2 }, () => ({ on: false, by: 'player', x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, progress: 0 }));

    /** What the arcs light up now, for the road's light pools: the same objects every frame. @type {{ x: number, y: number, z: number, r: number, g: number, b: number }[]} */
    this.lights = [];
    this._lights = Array.from({ length: FX.light.most }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 }));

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
    /** Only what is drawn goes to the graphics card; the same object every frame. */
    this._fxRange = { start: 0, count: 0 };
    /** Drawn once with nothing to see, so that no shader is made in the middle of a chase. */
    this._warm = 3;
  }

  /**
   * Starts a pooled weapon effect and returns the requested camera bump (6 for shockwave, 0 otherwise). A mine is here only the air it moves: the
   * explosion itself is `DamageFx.burst(..., 'mine')`.
   * @param {'emp' | 'empSpread' | 'shockwave' | 'shockwaveCharge' | 'mine' | 'jammer' | 'pulse'} kind
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {FxOptions} [opts]
   * @returns {number}
   */
  fx(kind, x, y, z, opts = {}) {
    const by = opts.by === 'police' ? 'police' : opts.by === 'racer' ? 'racer' : 'player';
    if (kind === 'emp') {
      const f = this._filaments.reduce((p, q) => (!p.active ? p : !q.active || q.age > p.age ? q : p));
      const to = opts.to ?? { x, y, z: z + 25 };
      const [source, follow] = [opts.source ?? null, opts.follow ?? null];
      Object.assign(f, {
        active: true, by, source, follow, age: 0, landed: false, whole: !!opts.whole, seed: this._nextSeed(),
        x: x - (source?.x ?? 0), y: y - (source?.y ?? 0), z: z - (source?.z ?? 0),
        tx: to.x - (follow?.x ?? 0), ty: (to.y ?? y) - (follow?.y ?? 0), tz: to.z - (follow?.z ?? 0),
        scale: opts.warpScale ?? 1,
        stall: Math.max(0, opts.stallTime ?? FX.emp.stall[by]),
        spreadRange: Math.max(0, opts.spreadRange ?? 0),
        air: null,
      });
      f.air = this.torn.line(FX.emp.fly + FX.emp.stand, TORN_TINT[by], FX.emp.air * f.scale);
      return 0;
    }

    if (kind === 'empSpread') {
      const scale = opts.warpScale ?? FX.staticRing.warpScale;
      const stall = Math.max(0, opts.stallTime ?? FX.emp.stall[by]);
      const follow = opts.follow ?? null;
      const range = Math.max(0, opts.spreadRange ?? 0);
      const delay = opts.delay !== undefined
        ? Math.max(0, opts.delay)
        : opts.from && range > 0
          ? FX.emp.fly + ringReachTime(Math.hypot(x - opts.from.x, z - opts.from.z), range, FX.staticRing.life)
          : 0;
      const seed = this._nextSeed();
      if (delay <= 1e-6) {
        this._hitCar(by, x, y, z, follow, stall, scale, !!opts.whole, seed, false);
        return 0;
      }
      const h = this._spreadHits.reduce((p, q) => (!p.active ? p : !q.active || q.delay < p.delay ? q : p));
      Object.assign(h, { active: true, by, x, y, z, follow, delay, stall, scale, whole: !!opts.whole, seed });
      return 0;
    }

    if (kind === 'shockwave') {
      const size = opts.size ?? (by === 'player' ? FX.shockwave.radius : FX.shockwave.policeRadius);
      const scale = opts.warpScale ?? 1;
      this.warps.add('shockwave', x, y, z, { size, follow: opts.follow, scale });
      this._wave(x, y, z, false, FX.shockwave.life, size, scale, opts.follow);
      return FX.shockwave.cameraBump;
    }

    if (kind === 'pulse') {
      const { yaw = 0, vx = 0, vz = 0 } = /** @type {any} */ (opts.source ?? {});
      const [fx, fz, reach] = [Math.sin(yaw), Math.cos(yaw), opts.size ?? 30];
      const out = reach / 0.5;
      for (let i = 0; i < 3; i++) {
        this.warps.add('pulse', x + fx * 3.6, y + 0.7, z + fz * 3.6, { size: 5 + i * 1.1, scale: 1 - i * 0.22, wait: i * 0.07, run: { x: vx + fx * out, z: vz + fz * out } });
      }
      for (let i = 0; i < 34; i++) {
        const u = i / 33;
        const a = yaw + hashSigned(this._seed + i * 11) * 0.42;
        const v = out * (0.35 + 0.75 * u);
        Object.assign(_puff, {
          x: x + fx * 2.8 + fz * hashSigned(i * 5 + 1) * 0.9, y: y + 0.25 + 0.5 * u, z: z + fz * 2.8 - fx * hashSigned(i * 5 + 1) * 0.9,
          vx: vx + Math.sin(a) * v, vy: 0.5 + 0.9 * Math.abs(hashSigned(i * 7)), vz: vz + Math.cos(a) * v,
          life: 0.55 + 0.45 * u, s0: 0.6, s1: 3.4, alpha: 0.3, groundY: y, drag: 2.6,
        });
        this.puffs?.smoke(_puff);
      }
      this._nextSeed();
      return 5;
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
      this.warps.add('jam', x, y, z, { size: FX.jammer.radius, life: FX.jammer.life, follow: opts.follow });
      this._crawl(opts.follow ?? null, Math.max(0, opts.time ?? FX.jammer.duration), C_JAMMER, 1).jam = true;
      return 0;
    }

    return 0;
  }

  /** Ends every effect without freeing the pools. */
  clear() {
    for (const w of this._waves) w.active = false;
    for (const a of [...this._filaments, ...this._crawls, ...this._rings, ...this._spreadHits]) a.active = false;
    for (const a of this._aims) a.on = false;
    this.warps.clear();
    this.torn.clear();
    this.lights.length = 0;
  }

  /**
   * A lock that grows: a thin filament from (x, y, z) that feels its way to (tx, ty, tz), as far as the lock has come. Called each frame.
   * @param {0 | 1} i 0 for the player's, 1 for the one after the player @param {'player' | 'police' | 'racer'} by @param {number} progress 0 to 1
   * @param {number} x @param {number} y @param {number} z @param {number} tx @param {number} ty @param {number} tz
   */
  aim(i, by, progress, x, y, z, tx, ty, tz) {
    const a = this._aims[i];
    a.on = progress > 0;
    a.by = by;
    a.progress = Math.min(1, progress);
    a.x = x; a.y = y; a.z = z;
    a.tx = tx; a.ty = ty; a.tz = tz;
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
    this.warps.step(stepDt);

    const camX = camera ? camera.position.x : 0;
    const camY = camera ? camera.position.y : 5;
    const camZ = camera ? camera.position.z : -10;
    this._fxVert = 0;
    this.lights.length = 0;

    for (let i = 0; i < WAVE_POOL; i++) if (this._waves[i].active) this._stepWave(this._waves[i], stepDt);

    for (let i = 0; i < FILAMENTS; i++) if (this._filaments[i].active) this._stepFilament(this._filaments[i], stepDt, camX, camY, camZ);
    for (let i = 0; i < SPREADS; i++) {
      const h = this._spreadHits[i];
      if (!h.active) continue;
      h.delay -= stepDt;
      if (h.delay <= 0) {
        const hx = h.follow ? h.follow.x : h.x;
        const hy = h.follow ? (h.follow.y ?? h.y - 0.85) + 0.85 : h.y;
        const hz = h.follow ? h.follow.z : h.z;
        this._hitCar(h.by, hx, hy, hz, h.follow, h.stall, h.scale, h.whole, h.seed, false);
        h.active = false;
        h.follow = null;
      }
    }
    for (let i = 0; i < RINGS; i++) if (this._rings[i].active) this._stepRing(this._rings[i], stepDt);
    for (const a of this._aims) {
      if (!a.on) continue;
      a.on = false;
      this._emitAim(a, camX, camY, camZ);
    }
    for (let i = 0; i < CRAWLS; i++) if (this._crawls[i].active) this._stepCrawl(this._crawls[i], stepDt, camX, camY, camZ);
    // After the filaments, which move its places.
    this.torn.step(stepDt);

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

    if (this._warm > 0) {
      this._warm--;
      // Three corners in one place: nothing to see.
      this._fxPos.fill(0, 0, 9);
      this._fxVert = Math.max(3, this._fxVert);
    }
    this.fxMesh.geometry.setDrawRange(0, this._fxVert);
    this.fxMesh.visible = this._fxVert > 0;
    if (this._fxVert) {
      this._fxRange.count = this._fxVert * 3;
      for (const attr of [this._fxPosAttr, this._fxColAttr]) {
        attr.updateRanges[0] = this._fxRange;
        attr.needsUpdate = true;
      }
    }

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

  /**
   * Starts arcs that crawl over a body; on one that has some they start again.
   * @param {any} on @param {number} life seconds @param {THREE.Color} color @param {number} scale @returns {Crawl}
   */
  _crawl(on, life, color, scale) {
    const c = this._crawls.find((o) => o.active && o.on === on && !o.jam) ?? this._crawls.reduce((p, q) => (!p.active ? p : !q.active || q.age > p.age ? q : p));
    Object.assign(c, { active: true, on, age: 0, life, color, jam: false, smoke: 0, beat: -1, seed: this._nextSeed(), scale });
    c.paths.fill(-1);
    return c;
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

  /** Lights up what is round a point for this frame. @param {number} x @param {number} y @param {number} z @param {THREE.Color} color @param {number} power */
  _shine(x, y, z, color, power) {
    if (this.lights.length >= FX.light.most) return;
    const l = this._lights[this.lights.length];
    l.x = x; l.y = y; l.z = z;
    l.r = color.r * power; l.g = color.g * power; l.b = color.b * power;
    this.lights.push(l);
  }

  /** A line that glows: a wide weak ribbon and its white core, never thinner than a pixel or so. */
  _glow(ax, ay, az, bx, by, bz, half, camX, camY, camZ, color, power) {
    const d = Math.hypot(ax - camX, ay - camY, az - camZ);
    // Close by it stays thin, or one would see the planks it is made of.
    const wide = Math.min(half, d * 0.011);
    const core = Math.max(wide * 0.35, d * 0.0015);
    this._emitRibbonSeg(ax, ay, az, bx, by, bz, Math.max(wide, core * 2.6), camX, camY, camZ, color.r * 0.55 * power, color.g * 0.55 * power, color.b * 0.55 * power);
    const w = 2.2 * power;
    this._emitRibbonSeg(ax, ay, az, bx, by, bz, core, camX, camY, camZ, w * (0.55 + 0.45 * color.r), w * (0.55 + 0.45 * color.g), w * (0.55 + 0.45 * color.b));
  }

  /**
   * Lays a crooked line into LINE_X, LINE_Y and LINE_Z.
   * @param {number} x @param {number} y @param {number} z @param {number} tx @param {number} ty @param {number} tz @param {number} n pieces
   * @param {number} stray how far it strays, meters @param {number} bow how high it leaps @param {number} seed
   */
  _lay(x, y, z, tx, ty, tz, n, stray, bow, seed) {
    const l = Math.hypot(tx - x, tz - z) || 1;
    const [sx, sz] = [-(tz - z) / l, (tx - x) / l];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // Tied down at both ends; a slow bend with a quick jag on it.
      const free = Math.min(1, 5 * t, 5 * (1 - t)) * stray;
      const side = (0.8 * Math.sin(t * 7 + seed) + hashSigned(seed + i * 29)) * free * 0.6;
      const lift = hashSigned(seed + i * 53) * free * 0.45;
      LINE_X[i] = lerp(x, tx, t) + sx * side;
      LINE_Y[i] = lerp(y, ty, t) + lift + bow * Math.sin(Math.PI * t);
      LINE_Z[i] = lerp(z, tz, t) + sz * side;
    }
  }

  /** @param {Filament} f @param {number} dt @param {number} camX @param {number} camY @param {number} camZ */
  _stepFilament(f, dt, camX, camY, camZ) {
    f.age += dt;
    const { fly, stand, fade, width } = FX.emp;
    const { source: s, follow: o } = f;
    const [x, y, z] = [f.x + (s?.x ?? 0), f.y + (s?.y ?? 0), f.z + (s?.z ?? 0)];
    const [tx, ty, tz] = [f.tx + (o?.x ?? 0), f.ty + (o?.y ?? 0), f.tz + (o?.z ?? 0)];
    if (f.air) {
      const k = Math.min(1, f.age / fly);
      f.air.x = lerp(x, tx, Math.max(0, k - 0.6));
      f.air.y = lerp(y, ty, Math.max(0, k - 0.6));
      f.air.z = lerp(z, tz, Math.max(0, k - 0.6));
      f.air.bx = lerp(x, tx, k);
      f.air.by = lerp(y, ty, k);
      f.air.bz = lerp(z, tz, k);
    }
    if (!f.landed && f.age >= fly) this._land(f, tx, ty, tz);
    if (f.age >= fly + stand + fade) {
      f.active = false;
      f.source = f.follow = f.air = null;
      return;
    }
    const d = Math.hypot(tx - x, ty - y, tz - z);
    const half = (width / 2) * (0.5 + 0.5 * f.scale);
    // It jumps to another course as it strikes.
    const seed = f.seed + (f.landed ? 997 : 0);
    const stray = Math.min(1.5, 0.25 + d * 0.035);
    const color = TINT[f.by];
    if (f.landed) this._spikes(f, tx, ty, tz, half, camX, camY, camZ);
    else {
      const k = f.age / fly;
      this._shine(lerp(x, tx, k), lerp(y, ty, k) + 1.6, lerp(z, tz, k), color, FX.light.strike * 0.7 * f.scale);
    }
    const beat = seed + Math.floor(f.age * FX.staticRing.beatHz) * 131;
    this._lay(x, y, z, tx, ty, tz, STEPS, stray * 0.4, FX.emp.bow, seed);
    const [sx, sz] = [-(tz - z) / (d || 1), (tx - x) / (d || 1)];
    for (let i = 0; i < DASHES; i++) {
      const t = (i + 0.5 + 0.5 * hashSigned(beat + i * 7)) / DASHES;
      const power = filamentAt(f.age, t);
      if (power <= 0.02) continue;
      const at = Math.min(STEPS - 1, Math.floor(t * STEPS));
      const wide = FX.emp.wide * f.scale * (0.5 + 0.5 * t);
      const off = wide * hashSigned(beat + i * 13);
      const long = wide * (0.25 + 0.75 * Math.abs(hashSigned(beat + i * 17)));
      const px = LINE_X[at] + sx * off, py = LINE_Y[at] + 0.6 * wide * hashSigned(beat + i * 19), pz = LINE_Z[at] + sz * off;
      this._glow(px - sx * long, py, pz - sz * long, px + sx * long, py, pz + sz * long, half * (i % 5 ? 0.35 : 1.1), camX, camY, camZ, color, power);
    }
  }

  /** Where it has struck, dashes of static fly out of the car to all sides and are gone. @param {Filament} f @param {number} x @param {number} y @param {number} z @param {number} half @param {number} camX @param {number} camY @param {number} camZ */
  _spikes(f, x, y, z, half, camX, camY, camZ) {
    const k = (f.age - FX.emp.fly) / (FX.emp.stand + FX.emp.fade);
    const beat = f.seed + Math.floor(f.age * 30) * 311;
    for (let i = 0; i < SPIKES; i++) {
      const a = ((i + 0.8 * hashSigned(beat + i * 7)) / SPIKES) * TAU;
      const out = FX.emp.spike * f.scale * (0.25 + 0.75 * k) * (0.6 + 0.4 * hashSigned(beat + i * 11));
      const long = 0.25 + 0.6 * Math.abs(hashSigned(beat + i * 23));
      const [px, py, pz] = [x + Math.cos(a) * out, y + 1.6 * hashSigned(beat + i * 13), z + Math.sin(a) * out];
      this._glow(px + Math.sin(a) * long, py, pz - Math.cos(a) * long, px - Math.sin(a) * long, py, pz + Math.cos(a) * long, half * (i % 4 ? 0.5 : 1.2), camX, camY, camZ, TINT[f.by], 1 - k);
    }
  }

  /** A filament strikes: the picture breaks, sparks fly from under the hood, arcs begin to crawl and any spread burst rings out over the road. @param {Filament} f @param {number} x @param {number} y @param {number} z */
  _land(f, x, y, z) {
    f.landed = true;
    this._hitCar(f.by, x, y, z, f.follow, f.stall, f.scale, f.whole, f.seed, true);
    if (f.spreadRange > 0) {
      const ry = f.follow?.y ?? (y - 0.85);
      this._ring(f.by, x, ry, z, f.spreadRange, f.follow);
      this.warps.add('emp', x, ry + 0.3, z, { size: f.spreadRange, scale: FX.staticRing.warpScale, life: FX.staticRing.life, follow: f.follow });
    }
  }

  /**
   * Applies EMP interference, crawling arcs and hood sparks to a hit car.
   * @param {'player' | 'police' | 'racer'} by @param {number} x @param {number} y @param {number} z
   * @param {Mover | null} follow @param {number} stall @param {number} scale @param {boolean} whole
   * @param {number} seed @param {boolean} primary
   */
  _hitCar(by, x, y, z, follow, stall, scale, whole, seed, primary) {
    const tint = TORN_TINT[by];
    if (whole) this.torn.hit(tint, stall);
    else if (primary && by === 'player') this.torn.jolt(tint);
    if (!whole) this.torn.ball(follow ?? { x, y: y - 0.8, z }, { follow, stall, tint, scale: 0.4 + 0.6 * scale });
    const c = this._crawl(follow, stall, TINT[by], scale);
    c.smoke = primary ? 6 : 2;
    if (!this.puffs) return;
    const at = this._hood(follow, x, y, z);
    const [vx, vz] = [follow?.vx ?? 0, follow?.vz ?? 0];
    const sparks = primary ? 22 : 10;
    for (let i = 0; i < sparks; i++) {
      const a = hashSigned(seed + i * 41) * Math.PI;
      const out = 2.5 + 3 * Math.abs(hashSigned(seed + i * 43));
      _spark.x = at.x; _spark.y = at.y; _spark.z = at.z;
      _spark.vx = vx + Math.cos(a) * out;
      _spark.vz = vz + Math.sin(a) * out;
      _spark.vy = 2 + 4 * Math.abs(hashSigned(seed + i * 47));
      _spark.life = 0.25 + 0.35 * Math.abs(hashSigned(seed + i * 59));
      this.puffs.ember(_spark);
    }
  }

  /** @param {'player' | 'police' | 'racer'} by @param {number} x @param {number} y @param {number} z @param {number} radius @param {Mover | null} follow */
  _ring(by, x, y, z, radius, follow) {
    const ring = this._rings.reduce((p, q) => (!p.active ? p : !q.active || q.age > p.age ? q : p));
    Object.assign(ring, { active: true, by, x, y, z, radius, age: 0, life: FX.staticRing.life, follow, seed: this._nextSeed() });
  }

  /** @param {number} cx @param {number} y @param {number} cz @param {number} ux @param {number} uz @param {number} hr @param {number} ht @param {number} r @param {number} g @param {number} b */
  _pushFlatQuad(cx, y, cz, ux, uz, hr, ht, r, g, b) {
    const rx = ux * hr;
    const rz = uz * hr;
    const tx = -uz * ht;
    const tz = ux * ht;
    this._pushFxQuad(
      cx - rx - tx, y, cz - rz - tz,
      cx - rx + tx, y, cz - rz + tz,
      cx + rx + tx, y, cz + rz + tz,
      cx + rx - tx, y, cz + rz - tz,
      r, g, b,
    );
  }

  /** @param {StaticRing} ring @param {number} dt */
  _stepRing(ring, dt) {
    ring.age += dt;
    if (ring.follow) {
      ring.x = ring.follow.x;
      ring.y = ring.follow.y ?? ring.y;
      ring.z = ring.follow.z;
    }
    const { r, power } = staticRingAt(ring.age, ring.life, ring.radius);
    if (power <= 0) {
      ring.active = false;
      ring.follow = null;
      return;
    }
    const color = TINT[ring.by];
    const beat = Math.floor(ring.age * FX.staticRing.beatHz);
    const ry = ring.y + FX.staticRing.lift;
    const band = FX.staticRing.band;
    this._shine(ring.x, ring.y + 1.4, ring.z, color, FX.light.strike * 0.45 * power);

    for (let i = 0; i < RING_BLOCKS; i++) {
      const s = ring.seed + beat * 37 + i * 19;
      if (hashSigned(s) < -0.35) continue;
      const a = ((i + 0.35 * hashSigned(s + 3)) / RING_BLOCKS) * TAU;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const dist = Math.max(0.6, r + hashSigned(s + 7) * band * 0.55);
      const hr = 0.16 + 0.34 * Math.abs(hashSigned(s + 11));
      const ht = (0.35 + 0.65 * Math.abs(hashSigned(s + 13))) * (0.45 + 0.06 * r);
      const br = power * (0.55 + 0.65 * Math.abs(hashSigned(s + 17)));
      const hot = hashSigned(s + 23) > 0.55;
      const cr = hot ? (0.6 + 0.4 * color.r) * br * 1.65 : color.r * br * 1.15;
      const cg = hot ? (0.6 + 0.4 * color.g) * br * 1.65 : color.g * br * 1.15;
      const cb = hot ? (0.6 + 0.4 * color.b) * br * 1.65 : color.b * br * 1.15;
      this._pushFlatQuad(ring.x + ux * dist, ry + 0.03 * Math.abs(hashSigned(s + 29)), ring.z + uz * dist, ux, uz, hr, ht, cr, cg, cb);
    }

    for (let j = 0; j < RING_LINES; j++) {
      const s = ring.seed + beat * 53 + j * 31;
      if (hashSigned(s) < -0.25) continue;
      const a = ((j + 0.45 * hashSigned(s + 5)) / RING_LINES) * TAU;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const dist = Math.max(0.5, r * (0.68 + 0.36 * Math.abs(hashSigned(s + 9))));
      const hr = 0.06 + 0.04 * Math.abs(hashSigned(s + 13));
      const ht = 1.0 + 1.6 * Math.abs(hashSigned(s + 17));
      const br = power * (0.85 + 0.55 * Math.abs(hashSigned(s + 23)));
      this._pushFlatQuad(
        ring.x + ux * dist,
        ry + 0.02,
        ring.z + uz * dist,
        ux,
        uz,
        hr,
        ht,
        (0.5 + 0.5 * color.r) * br * 1.5,
        (0.5 + 0.5 * color.g) * br * 1.5,
        (0.5 + 0.5 * color.b) * br * 1.5,
      );
    }
  }

  /** Where a car's hood shuts, in the world. @param {any} on @param {number} x @param {number} y @param {number} z */
  _hood(on, x, y, z) {
    const worn = on && this.worn(on);
    return worn ? _x.set(0, worn.skin.hy * 0.62, worn.skin.hz * 0.62).applyMatrix4(worn.matrix) : _x.set(x, y, z);
  }

  /** @param {Aim} a @param {number} camX @param {number} camY @param {number} camZ */
  _emitAim(a, camX, camY, camZ) {
    const k = a.progress;
    // It trembles, and more the nearer it is.
    const beat = Math.floor(this._clock * 30);
    const reach = k * (0.94 + 0.06 * hashSigned(beat));
    const [tx, ty, tz] = [lerp(a.x, a.tx, reach), lerp(a.y, a.ty, reach), lerp(a.z, a.tz, reach)];
    const d = Math.hypot(tx - a.x, tz - a.z);
    this._lay(a.x, a.y, a.z, tx, ty, tz, STEPS, 0.12 + 0.012 * d, 0, beat * 61 + (a.by === 'player' ? 0 : 7));
    for (let i = 0; i < STEPS; i++) {
      const power = (0.3 + 0.5 * k) * (0.5 + 0.5 * (i / STEPS)) * (0.75 + 0.25 * hashSigned(beat + i));
      this._glow(LINE_X[i], LINE_Y[i], LINE_Z[i], LINE_X[i + 1], LINE_Y[i + 1], LINE_Z[i + 1], FX.emp.width * 0.18, camX, camY, camZ, TINT[a.by], power);
    }
  }

  /** @param {Crawl} c @param {number} dt @param {number} camX @param {number} camY @param {number} camZ */
  _stepCrawl(c, dt, camX, camY, camZ) {
    c.age += dt;
    const worn = c.on && this.worn(c.on);
    if (c.age >= c.life || !worn || !worn.skin.n) {
      c.active = false;
      c.on = null;
      return;
    }
    const { skin, matrix, dent } = worn;
    if (!c.jam) {
      const { strike, arcs, fade } = FX.light;
      const power = c.scale * (c.age < fade ? lerp(strike, arcs, c.age / fade) : arcs * (0.6 + 0.4 * hashSigned(c.seed + c.beat * 7)));
      _x.set(0, skin.hy + 1.6, 0).applyMatrix4(matrix);
      this._shine(_x.x, _x.y, _x.z, c.color, power);
    }
    if (this.puffs && c.smoke > 0 && c.age > (6 - c.smoke) * 0.09) {
      c.smoke--;
      const at = this._hood(c.on, 0, 0, 0);
      _cough.x = at.x; _cough.y = at.y; _cough.z = at.z;
      _cough.vx = (c.on.vx ?? 0) * 0.55;
      _cough.vz = (c.on.vz ?? 0) * 0.55;
      _cough.groundY = (c.on.y ?? 0) + 0.1;
      this.puffs.smoke(_cough);
    }
    const beat = Math.floor(c.age / FX.crawl.beat);
    const p = c.paths;
    if (beat !== c.beat) {
      c.beat = beat;
      for (let k = 0; k < ARCS; k++) {
        const o = k * POINTS;
        const seed = c.seed + beat * 401 + k * 79;
        const last = p[o + POINTS - 1];
        if (last < 0 || hashSigned(seed) > 0.86) {
          // Somewhere else on the body, at full length at once.
          p[o] = Math.min(skin.n - 1, Math.floor((hashSigned(seed + 1) * 0.5 + 0.5) * skin.n));
          for (let i = 1; i < POINTS; i++) p[o + i] = p[o + i - 1] < 0 ? -1 : crawl(skin, i > 1 ? p[o + i - 2] : -1, p[o + i - 1], seed + i * 7);
        } else {
          p.copyWithin(o, o + 1, o + POINTS);
          p[o + POINTS - 1] = crawl(skin, p[o + POINTS - 3], last, seed + 3);
        }
      }
    }
    const { width, off } = FX.crawl;
    for (let k = 0; k < ARCS; k++) {
      const power = (c.jam ? 3 * jammerFlickerAlpha(this._clock + k) * (k < 3 ? 1 : 0) : crawlPower(c.age, c.life, k, c.seed + beat * 13)) * (0.6 + 0.4 * c.scale);
      if (power <= 0.02) continue;
      const o = k * POINTS;
      for (let i = 0; i < POINTS; i++) {
        const at = p[o + i];
        if (at < 0) break;
        const [nx, ny, nz] = [skin.out[at * 3], skin.out[at * 3 + 1], skin.out[at * 3 + 2]];
        _y.set(skin.at[at * 3], skin.at[at * 3 + 1], skin.at[at * 3 + 2]);
        if (dent) crushPoint(_y.x, _y.y, _y.z, skin.hx, skin.hy, skin.hz, dent, _y);
        _y.set(_y.x + nx * off, _y.y + ny * off, _y.z + nz * off).applyMatrix4(matrix);
        if (i) {
          // A jag halfway, out from the metal or along it.
          const jag = 0.09 * hashSigned(c.seed + beat * 17 + k * 5 + i * 3);
          _z.set((_x.x + _y.x) / 2, (_x.y + _y.y) / 2 + Math.abs(jag), (_x.z + _y.z) / 2 + jag);
          const w = power * (0.35 + 0.65 * (i / (POINTS - 1)));
          this._glow(_x.x, _x.y, _x.z, _z.x, _z.y, _z.z, width / 2, camX, camY, camZ, c.color, w);
          this._glow(_z.x, _z.y, _z.z, _y.x, _y.y, _y.z, width / 2, camX, camY, camZ, c.color, w);
        }
        _x.copy(_y);
      }
    }
  }
}
