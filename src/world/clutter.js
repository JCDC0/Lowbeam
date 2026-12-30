/**
 * Light roadside clutter that breaks apart when cars drive through it: stalls, tin sheets, crate
 * stacks, plastic chairs and tables, laundry lines, bamboo poles, fruit carts, neon stands, trash
 * bags and barrels. Pure: no three.js, no DOM.
 */

import { clamp } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { DEBRIS } from '../traffic/debris.js';
import { isUnit } from '../police/units.js';
import { CELL, OFF, W } from './collision.js';

/** Side of one rendering chunk in meters. */
export const CLUTTER_CHUNK = 128;

/** @typedef {'tin' | 'wood' | 'plastic'} ClutterSound */
/** @typedef {{ mass: number, w: number, h: number, d: number, parts: number, sound: ClutterSound }} ClutterSpec */

/**
 * Specifications for each clutter kind: mass (kg), box dimensions (m), flying part count (3 to 9),
 * and impact sound family.
 * @type {Record<string, ClutterSpec>}
 */
export const CLUTTER = {
  stall: { mass: 24, w: 2.6, h: 2.35, d: 1.45, parts: 9, sound: 'wood' },
  tin: { mass: 14, w: 1.9, h: 1.35, d: 0.35, parts: 4, sound: 'tin' },
  crate: { mass: 20, w: 1.05, h: 1.1, d: 0.9, parts: 6, sound: 'wood' },
  chair: { mass: 4, w: 0.52, h: 0.82, d: 0.54, parts: 3, sound: 'plastic' },
  table: { mass: 9, w: 1.15, h: 0.74, d: 0.75, parts: 4, sound: 'plastic' },
  laundry: { mass: 7, w: 2.8, h: 2.3, d: 0.35, parts: 5, sound: 'wood' },
  bamboo: { mass: 10, w: 0.55, h: 2.6, d: 0.55, parts: 5, sound: 'wood' },
  cart: { mass: 32, w: 1.85, h: 1.2, d: 1.05, parts: 7, sound: 'wood' },
  neon: { mass: 18, w: 0.85, h: 1.65, d: 0.65, parts: 5, sound: 'tin' },
  trash: { mass: 6, w: 1.0, h: 0.75, d: 0.85, parts: 4, sound: 'plastic' },
  barrel: { mass: 44, w: 0.62, h: 0.92, d: 0.62, parts: 4, sound: 'tin' },
  firecrackers: { mass: 2, w: 12, h: 4.4, d: 0.6, parts: 6, sound: 'plastic' },
  scooter: { mass: 75, w: 0.72, h: 1.32, d: 1.95, parts: 7, sound: 'tin' },
  grill: { mass: 28, w: 0.78, h: 0.9, d: 0.78, parts: 5, sound: 'tin' },
  gastank: { mass: 32, w: 0.44, h: 1.18, d: 0.44, parts: 4, sound: 'tin' },
  umbrella: { mass: 6, w: 1.25, h: 1.48, d: 1.25, parts: 4, sound: 'wood' },
  bench: { mass: 22, w: 1.75, h: 0.46, d: 0.48, parts: 5, sound: 'wood' },
  bucket: { mass: 11, w: 0.78, h: 0.72, d: 0.68, parts: 6, sound: 'wood' },
  lantern: { mass: 9, w: 0.44, h: 1.08, d: 0.44, parts: 4, sound: 'wood' },
  bollard: { mass: 5, w: 0.16, h: 1.0, d: 0.16, parts: 3, sound: 'plastic' },
  planter: { mass: 28, w: 0.95, h: 0.65, d: 0.55, parts: 5, sound: 'wood' },
  aboard: { mass: 12, w: 0.62, h: 1.05, d: 0.56, parts: 4, sound: 'wood' },
};

/** @typedef {keyof typeof CLUTTER} ClutterKind */

/** Shared clutter simulation limits and timings. */
export const CLUTTER_RULES = {
  maxPlaces: 4000,
  maxParts: 160,
  minSpeed: 3,
  lossMin: 0.02,
  lossMax: 0.06,
  hullScale: 12000,
  hullMin: 0.0005,
  hullMax: 0.0038,
  speedMinMul: 0.4,
  speedMaxMul: 1.1,
  upMin: 1.2,
  upMax: 6.0,
  maxBounces: 2,
  life: 21,
  fade: 1,
  respawnDist: 300,
  respawnAfter: 10,
  coinEvery: 10,
  unitHits: 3,
  unitWindow: 2,
  unitPenalty: 8,
};

/** Extra reach (m) when indexing items into collision grid cells. */
const GRID_MARGIN = 1.2;
/** Vertical tolerances matching `Colliders`. */
const BELOW = 1.2;
const ABOVE = 0.3;
const DEFAULT_CAR_MASS = 1200;

/** @typedef {{ kind: string, x: number, y: number, z: number, yaw: number }} ClutterPlace */
/** @typedef {{ id: number, kind: string, x: number, y: number, z: number, yaw: number, broken: boolean, brokenAt: number, chunkKey: string }} ClutterItem */
/**
 * @typedef {{
 *   kind: string, partIdx: number,
 *   x: number, y: number, z: number,
 *   qx: number, qy: number, qz: number, qw: number,
 *   age: number, fade: number, r: number,
 *   _vx: number, _vy: number, _vz: number,
 *   _wx: number, _wy: number, _wz: number,
 *   _hx: number, _hy: number, _hz: number,
 *   _flatAxis: 0 | 1 | 2, _bounces: number, _onGround: boolean, _settled: boolean
 * }} ClutterPart
 */
/**
 * @typedef {{
 *   kind: string, sound: ClutterSound, x: number, y: number, z: number,
 *   vx: number, vz: number, speed: number, loss: number, hull: number,
 *   by: 'player' | 'unit' | 'traffic', coin: boolean, slowed: boolean
 * }} ClutterEvent
 */
/** @typedef {{ nx: number, nz: number, depth: number }} WallHit */
/**
 * @typedef {{
 *   width?: number, length?: number, cgToFront?: number, wheelbase?: number, mass?: number
 * }} VehicleSpecLike
 */

/** Computes chunk key matching `CLUTTER_CHUNK`. @param {number} x @param {number} z */
export function clutterChunkKey(x, z) {
  return `${Math.floor(x / CLUTTER_CHUNK)},${Math.floor(z / CLUTTER_CHUNK)}`;
}

/**
 * Computes fractional speed loss (0.02 to 0.06) and hull scratch (under 0.004) for hitting one item.
 * @param {ClutterSpec} spec @param {number} [carMass]
 */
export function impactCost(spec, carMass = DEFAULT_CAR_MASS) {
  const m = Math.max(200, carMass || DEFAULT_CAR_MASS);
  const loss = clamp(spec.mass / (m + spec.mass), CLUTTER_RULES.lossMin, CLUTTER_RULES.lossMax);
  const hull = clamp(spec.mass / CLUTTER_RULES.hullScale, CLUTTER_RULES.hullMin, CLUTTER_RULES.hullMax);
  return { loss, hull };
}

/** @param {number} x @param {number} z @param {number} r @param {(k: number) => void} visit */
function visitCells(x, z, r, visit) {
  const reach = r + GRID_MARGIN;
  const x0 = Math.floor((x - reach + OFF) / CELL);
  const x1 = Math.floor((x + reach + OFF) / CELL);
  const z0 = Math.floor((z - reach + OFF) / CELL);
  const z1 = Math.floor((z + reach + OFF) / CELL);
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (cx < 0 || cz < 0 || cx >= W || cz >= W) continue;
      visit(cz * W + cx);
    }
  }
}

/**
 * Circle-vs-oriented-box overlap test matching `Colliders.probeBox`.
 * @param {number} bx @param {number} bz @param {number} hx @param {number} hz @param {number} yaw
 * @param {number} x @param {number} z @param {number} r
 */
function hitsBox(bx, bz, hx, hz, yaw, x, z, r) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx = x - bx;
  const dz = z - bz;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = clamp(lx, -hx, hx);
  const qz = clamp(lz, -hz, hz);
  const ex = lx - qx;
  const ez = lz - qz;
  return ex * ex + ez * ez < r * r;
}

/** @param {ClutterPart} it */
function boxSupportY(it) {
  const { qx, qy, qz, qw, _hx: hx, _hy: hy, _hz: hz } = it;
  const r10 = 2 * (qx * qy + qw * qz);
  const r11 = 1 - 2 * (qx * qx + qz * qz);
  const r12 = 2 * (qy * qz - qw * qx);
  return Math.abs(r10) * hx + Math.abs(r11) * hy + Math.abs(r12) * hz;
}

/** @param {ClutterPart} it */
function normQuat(it) {
  const l = Math.hypot(it.qx, it.qy, it.qz, it.qw) || 1;
  it.qx /= l;
  it.qy /= l;
  it.qz /= l;
  it.qw /= l;
}

/** @param {ClutterPart} it @param {number} dt */
function integrateQuat(it, dt) {
  const { _wx: wx, _wy: wy, _wz: wz, qx, qy, qz, qw } = it;
  const half = 0.5 * dt;
  it.qx += half * (wx * qw + wy * qz - wz * qy);
  it.qy += half * (wy * qw + wz * qx - wx * qz);
  it.qz += half * (wz * qw + wx * qy - wy * qx);
  it.qw += half * (-wx * qx - wy * qy - wz * qz);
  normQuat(it);
}

/** Gently rolls a sliding part onto its flattest face so pieces do not balance on an edge. @param {ClutterPart} it @param {number} dt */
function settleFlat(it, dt) {
  const { qx, qy, qz, qw } = it;
  let ax = 0;
  let ay = 0;
  let az = 0;
  if (it._flatAxis === 0) {
    ax = 1 - 2 * (qy * qy + qz * qz);
    ay = 2 * (qx * qy + qw * qz);
    az = 2 * (qx * qz - qw * qy);
  } else if (it._flatAxis === 2) {
    ax = 2 * (qx * qz + qw * qy);
    ay = 2 * (qy * qz - qw * qx);
    az = 1 - 2 * (qx * qx + qy * qy);
  } else {
    ax = 2 * (qx * qy - qw * qz);
    ay = 1 - 2 * (qx * qx + qz * qz);
    az = 2 * (qy * qz + qw * qx);
  }
  const s = ay >= 0 ? 1 : -1;
  const cx = -az * s;
  const cz = ax * s;
  const err = Math.hypot(cx, cz);
  if (err < 1e-4) {
    it._wx *= 0.85;
    it._wz *= 0.85;
    return;
  }
  const angle = Math.atan2(err, Math.abs(ay)) * Math.min(1, dt * 11) * 0.65;
  const sa = Math.sin(angle * 0.5) / err;
  const dqx = cx * sa;
  const dqz = cz * sa;
  const dqw = Math.cos(angle * 0.5);
  const nqx = dqw * qx + dqx * qw - dqz * qy;
  const nqy = dqw * qy - dqx * qz + dqz * qx;
  const nqz = dqw * qz + dqx * qy + dqz * qw;
  const nqw = dqw * qw - dqx * qx - dqz * qz;
  it.qx = nqx;
  it.qy = nqy;
  it.qz = nqz;
  it.qw = nqw;
  normQuat(it);
}

/** @param {ClutterPart} it @param {number} dt */
function applyFriction(it, dt) {
  const spd = Math.hypot(it._vx, it._vz);
  if (spd <= 0) return 0;
  const drop = DEBRIS.friction * DEBRIS.gravity * dt;
  if (spd <= drop) {
    it._vx = 0;
    it._vz = 0;
    return 0;
  }
  const k = (spd - drop) / spd;
  it._vx *= k;
  it._vz *= k;
  return spd - drop;
}

/**
 * Manages breakable roadside clutter, its collision-grid cell index, flying debris pool, coin
 * counter, respawns and police unit slowdown rule.
 */
export class Clutter {
  /** @param {ClutterPlace[]} [places] @param {number} [seed] */
  constructor(places = [], seed = 0x51a7b3) {
    /** @type {ClutterItem[]} */
    this.items = [];
    /** @type {Map<number, number[]>} */
    this.cells = new Map();
    /** @type {Map<string, ClutterItem[]>} */
    this.chunks = new Map();
    /** @type {Set<string>} */
    this.dirtyChunks = new Set();
    /** @type {ClutterItem[]} */
    this.broken = [];
    /** @type {ClutterPart[]} */
    this.parts = [];
    /** @type {ClutterEvent[]} */
    this.events = [];
    /** @type {Map<number, number[]>} */
    this._unitHits = new Map();
    this._stamp = 0;
    /** @type {Int32Array} */
    this._seen = new Int32Array(CLUTTER_RULES.maxPlaces);
    this.hitCount = 0;
    this.time = 0;
    this.rng = makeRng(seed);
    this.add(places);
  }

  /**
   * Appends clutter places up to `CLUTTER_RULES.maxPlaces`, indexing each into collision grid cells
   * and rendering chunks.
   * @param {ClutterPlace[]} places
   * @returns {ClutterItem[]} items actually added
   */
  add(places) {
    /** @type {ClutterItem[]} */
    const added = [];
    for (const p of places) {
      if (this.items.length >= CLUTTER_RULES.maxPlaces) break;
      const spec = CLUTTER[p.kind];
      if (!spec) continue;
      const id = this.items.length;
      const chunkKey = clutterChunkKey(p.x, p.z);
      const item = { id, kind: p.kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw || 0, broken: false, brokenAt: 0, chunkKey };
      this.items.push(item);
      visitCells(item.x, item.z, Math.hypot(spec.w, spec.d) * 0.5, (k) => {
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(id);
      });
      let chunk = this.chunks.get(chunkKey);
      if (!chunk) this.chunks.set(chunkKey, (chunk = []));
      chunk.push(item);
      this.dirtyChunks.add(chunkKey);
      added.push(item);
    }
    return added;
  }

  /** Drains break events since the last call. @returns {ClutterEvent[]} */
  takeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Marks all chunks dirty and restores every broken item, clearing flying parts and counters. */
  reset() {
    for (const it of this.broken) {
      it.broken = false;
      this.dirtyChunks.add(it.chunkKey);
    }
    this.broken.length = 0;
    this.parts.length = 0;
    this.events.length = 0;
    this._unitHits.clear();
    this.hitCount = 0;
    this.time = 0;
  }

  /** Returns standing clutter items whose cells overlap `(x, z, r)`. @param {number} x @param {number} z @param {number} r */
  query(x, z, r) {
    if (!this.items.length) return [];
    const stamp = ++this._stamp;
    /** @type {ClutterItem[]} */
    const out = [];
    visitCells(x, z, r, (k) => {
      const list = this.cells.get(k);
      if (!list) return;
      for (const id of list) {
        if (this._seen[id] === stamp) continue;
        this._seen[id] = stamp;
        const it = this.items[id];
        if (!it.broken) out.push(it);
      }
    });
    return out;
  }

  /** @param {ClutterPart} part */
  _pushPart(part) {
    if (this.parts.length >= CLUTTER_RULES.maxParts) {
      let oldestIdx = 0;
      let oldestAge = this.parts[0].age;
      for (let i = 1; i < this.parts.length; i++) {
        if (this.parts[i].age > oldestAge) {
          oldestAge = this.parts[i].age;
          oldestIdx = i;
        }
      }
      this.parts[oldestIdx] = this.parts[this.parts.length - 1];
      this.parts.pop();
    }
    this.parts.push(part);
  }

  /**
   * Breaks `item` into its `spec.parts` flying pieces inheriting `0.4..1.1` of the hitting car's
   * velocity and up to `6` m/s upward.
   * @param {ClutterItem} item @param {number} cvx @param {number} cvz @param {number} speed
   */
  _spawnParts(item, cvx, cvz, speed) {
    const spec = CLUTTER[item.kind];
    const dir = Math.atan2(cvx, cvz);
    const cosY = Math.cos(item.yaw);
    const sinY = Math.sin(item.yaw);
    const halfYaw = item.yaw * 0.5;
    const qy = Math.sin(halfYaw);
    const qw = Math.cos(halfYaw);
    const count = spec.parts;
    const hx = clamp(spec.w / Math.max(2, Math.sqrt(count)), 0.14, 0.55);
    const hy = clamp(spec.h / Math.max(2, Math.sqrt(count)), 0.1, 0.45);
    const hz = clamp(spec.d / Math.max(2, Math.sqrt(count)), 0.1, 0.45);
    const flatAxis = /** @type {0 | 1 | 2} */ (hy <= hx && hy <= hz ? 1 : hx <= hz ? 0 : 2);
    const r = Math.hypot(hx, hz) * 0.7;

    for (let i = 0; i < count; i++) {
      const mul = CLUTTER_RULES.speedMinMul + (CLUTTER_RULES.speedMaxMul - CLUTTER_RULES.speedMinMul) * this.rng.next();
      const spread = (this.rng.next() - 0.5) * 0.7;
      const launchSpd = speed * mul;
      const lx = (this.rng.next() - 0.5) * spec.w * 0.7;
      const lz = (this.rng.next() - 0.5) * spec.d * 0.7;
      const ly = spec.h * (0.2 + 0.65 * (i + 0.5) / count);
      this._pushPart({
        kind: item.kind,
        partIdx: i,
        x: item.x + lx * cosY + lz * sinY,
        y: item.y + ly,
        z: item.z - lx * sinY + lz * cosY,
        qx: 0, qy, qz: 0, qw,
        age: 0,
        fade: 1,
        r,
        _vx: Math.sin(dir + spread) * launchSpd,
        _vy: CLUTTER_RULES.upMin + (CLUTTER_RULES.upMax - CLUTTER_RULES.upMin) * this.rng.next(),
        _vz: Math.cos(dir + spread) * launchSpd,
        _wx: (this.rng.next() - 0.5) * 14,
        _wy: (this.rng.next() - 0.5) * 10,
        _wz: (this.rng.next() - 0.5) * 14,
        _hx: hx,
        _hy: hy,
        _hz: hz,
        _flatAxis: flatAxis,
        _bounces: 0,
        _onGround: false,
        _settled: false,
      });
    }
  }

  /**
   * Tests one vehicle's three circles against nearby standing clutter and breaks any hit at
   * `CLUTTER_RULES.minSpeed` or more.
   * @param {any} car @param {VehicleSpecLike | undefined} spec @param {'player' | 'unit' | 'traffic'} by
   * @returns {number} number of clutter items broken
   */
  _collideCar(car, spec, by) {
    if (!car || !this.items.length || car.barrier || car.mode === 'parked') return 0;
    const vx0 = car.vx ?? (car.speed !== undefined ? Math.sin(car.yaw ?? 0) * car.speed : 0);
    const vz0 = car.vz ?? (car.speed !== undefined ? Math.cos(car.yaw ?? 0) * car.speed : 0);
    const speed = Math.hypot(vx0, vz0) || (car.speed ?? 0);
    if (speed < CLUTTER_RULES.minSpeed) return 0;

    const width = spec?.width ?? 1.8;
    const length = spec?.length ?? 4.5;
    const r = width * 0.5;
    const yaw = car.yaw ?? 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const mid = spec?.cgToFront !== undefined && spec?.wheelbase !== undefined
      ? spec.cgToFront - spec.wheelbase * 0.5
      : 0;
    const reach = Math.max(0, length * 0.5 - r);
    const py = car.y ?? 0;

    const near = this.query(car.x, car.z, length * 0.5 + width * 0.5 + 1.5);
    if (!near.length) return 0;

    let brokenCount = 0;
    let cvx = vx0;
    let cvz = vz0;
    let curSpeed = speed;

    for (const item of near) {
      if (item.broken) continue;
      const cs = CLUTTER[item.kind];
      if (py < item.y - BELOW || py > item.y + cs.h + ABOVE) continue;
      const hx = cs.w * 0.5;
      const hz = cs.d * 0.5;
      let hit = false;
      for (const k of [1, 0, -1]) {
        const off = mid + k * reach;
        if (hitsBox(item.x, item.z, hx, hz, item.yaw, car.x + fx * off, car.z + fz * off, r)) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;

      item.broken = true;
      item.brokenAt = this.time;
      this.broken.push(item);
      this.dirtyChunks.add(item.chunkKey);
      this._spawnParts(item, cvx, cvz, curSpeed);

      const { loss, hull } = impactCost(cs, spec?.mass);
      const keep = 1 - loss;
      cvx *= keep;
      cvz *= keep;
      curSpeed *= keep;
      if (car.vx !== undefined) car.vx = cvx;
      if (car.vz !== undefined) car.vz = cvz;
      if (car.speed !== undefined) car.speed = curSpeed;
      if (by === 'player' && !car.totaled && !((car.grace ?? 0) > 0) && car.hull !== undefined) {
        car.hull = Math.max(0, car.hull - hull);
      }

      let slowed = false;
      if (by === 'unit' && car.id !== undefined) {
        let times = this._unitHits.get(car.id);
        if (!times) this._unitHits.set(car.id, (times = []));
        while (times.length && this.time - times[0] > CLUTTER_RULES.unitWindow) times.shift();
        times.push(this.time);
        if (times.length >= CLUTTER_RULES.unitHits) {
          times.length = 0;
          slowed = true;
          const next = Math.max(0, curSpeed - CLUTTER_RULES.unitPenalty);
          const scale = curSpeed > 1e-6 ? next / curSpeed : 0;
          cvx *= scale;
          cvz *= scale;
          curSpeed = next;
          if (car.vx !== undefined) car.vx = cvx;
          if (car.vz !== undefined) car.vz = cvz;
          if (car.speed !== undefined) car.speed = curSpeed;
        }
      }

      this.hitCount++;
      const coin = this.hitCount % CLUTTER_RULES.coinEvery === 0;
      this.events.push({
        kind: item.kind,
        sound: cs.sound,
        x: item.x,
        y: item.y,
        z: item.z,
        vx: cvx,
        vz: cvz,
        speed: curSpeed,
        loss,
        hull,
        by,
        coin,
        slowed,
      });
      brokenCount++;
      if (curSpeed < CLUTTER_RULES.minSpeed) break;
    }
    return brokenCount;
  }

  /**
   * Checks the player's car against nearby standing clutter at 120 Hz.
   * @param {any} player @param {VehicleSpecLike | undefined} [spec]
   */
  collidePlayer(player, spec) {
    return this._collideCar(player, spec, 'player');
  }

  /**
   * Advances flying parts, checks traffic/police (and player unless `playerHandled`), prunes unit
   * hit windows, and respawns broken items after 10 s once the player is `300` m away.
   * @param {number} dt
   * @param {{ x: number, y?: number, z: number, vx?: number, vz?: number, speed?: number, yaw?: number } | null} player
   * @param {any[]} [agents]
   * @param {((x: number, z: number, y: number) => number) | null} [groundAt]
   * @param {((x: number, z: number, r: number, y: number) => WallHit | null) | null} [hitWorld]
   * @param {{ playerHandled?: boolean, playerSpec?: VehicleSpecLike }} [opts]
   */
  step(dt, player, agents = [], groundAt = null, hitWorld = null, opts = {}) {
    if (dt <= 0) return;
    this.time += dt;

    if (player && !opts.playerHandled) this._collideCar(player, opts.playerSpec, 'player');
    if (agents.length && this.items.length) {
      for (const a of agents) {
        if (!a || a.barrier || a.mode === 'parked') continue;
        const by = a.kind && isUnit(a.kind) ? 'unit' : 'traffic';
        this._collideCar(a, a.kind, by);
      }
    }

    if (player && this.broken.length) {
      const r2 = CLUTTER_RULES.respawnDist * CLUTTER_RULES.respawnDist;
      for (let i = this.broken.length - 1; i >= 0; i--) {
        const it = this.broken[i];
        const dx = player.x - it.x;
        const dz = player.z - it.z;
        // Put back while the car that broke it still stands in it, it would break again every step.
        if (dx * dx + dz * dz >= r2 && this.time - it.brokenAt > CLUTTER_RULES.respawnAfter) {
          it.broken = false;
          this.dirtyChunks.add(it.chunkKey);
          this.broken[i] = this.broken[this.broken.length - 1];
          this.broken.pop();
        }
      }
    }

    for (const [id, times] of this._unitHits) {
      while (times.length && this.time - times[0] > CLUTTER_RULES.unitWindow) times.shift();
      if (!times.length) this._unitHits.delete(id);
    }

    for (let i = this.parts.length - 1; i >= 0; i--) {
      const it = this.parts[i];
      it.age += dt;
      if (it.age >= CLUTTER_RULES.life) {
        this.parts[i] = this.parts[this.parts.length - 1];
        this.parts.pop();
        continue;
      }
      it.fade = it.age <= CLUTTER_RULES.life - CLUTTER_RULES.fade
        ? 1
        : clamp((CLUTTER_RULES.life - it.age) / CLUTTER_RULES.fade, 0, 1);

      if (it._settled) {
        const gy = groundAt ? groundAt(it.x, it.z, it.y - 1) : 0;
        it.y = gy + boxSupportY(it);
        continue;
      }
      if (!it._onGround) {
        it._vy -= DEBRIS.gravity * dt;
        it.x += it._vx * dt;
        it.y += it._vy * dt;
        it.z += it._vz * dt;
        integrateQuat(it, dt);
      } else {
        const spd = applyFriction(it, dt);
        it.x += it._vx * dt;
        it.z += it._vz * dt;
        it._wx *= Math.exp(-7 * dt);
        it._wy *= Math.exp(-5 * dt);
        it._wz *= Math.exp(-7 * dt);
        integrateQuat(it, dt);
        settleFlat(it, dt);
        if (spd < 0.03 && Math.hypot(it._wx, it._wy, it._wz) < 0.1) {
          settleFlat(it, 0.25);
          it._vx = it._vz = it._vy = 0;
          it._wx = it._wy = it._wz = 0;
          it._settled = true;
        }
      }

      if (hitWorld) {
        const hit = hitWorld(it.x, it.z, it.r, it.y);
        if (hit) {
          it.x += hit.nx * hit.depth;
          it.z += hit.nz * hit.depth;
          const vn = it._vx * hit.nx + it._vz * hit.nz;
          if (vn < 0) {
            it._vx -= (1 + DEBRIS.wallBouncePart) * vn * hit.nx;
            it._vz -= (1 + DEBRIS.wallBouncePart) * vn * hit.nz;
            it._wy += (hit.nx * it._vz - hit.nz * it._vx) * 0.5;
          }
        }
      }

      const gy = groundAt ? groundAt(it.x, it.z, it.y - 1) : 0;
      const sup = boxSupportY(it);
      if (it.y <= gy + sup) {
        it.y = gy + sup;
        if (!it._onGround && it._bounces < CLUTTER_RULES.maxBounces && it._vy < -0.55) {
          it._bounces++;
          it._vy = -it._vy * DEBRIS.partBounceY;
          it._vx *= DEBRIS.partBounceXZ;
          it._vz *= DEBRIS.partBounceXZ;
          it._wx *= 0.65;
          it._wy *= 0.65;
          it._wz *= 0.65;
        } else {
          it._vy = 0;
          it._onGround = true;
        }
      }
    }
  }
}
