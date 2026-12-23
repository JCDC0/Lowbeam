/**
 * Detached car parts: wheels that roll, lean, curve, bounce, wobble and settle flat
 * like a coin, and body panels that tumble, bounce twice, slide with friction 0.6
 * and lie still. Pure, no three.js or DOM.
 */

export const DEBRIS = {
  max: 60,
  life: 25,
  fade: 1,
  gravity: 9.81,
  friction: 0.6,
  wheelBounceY: 0.55,
  wheelBounceXZ: 0.8,
  partBounceY: 0.42,
  partBounceXZ: 0.72,
  wallBounceWheel: 0.65,
  wallBouncePart: 0.45,
};

/** @typedef {'wheel' | 'bumper' | 'hood' | 'door' | 'mirror' | 'scrap'} DebrisKind */
/** @typedef {{ x: number, y: number, z: number } | number[]} Vec3Like */
/** @typedef {{ nx: number, nz: number, depth: number }} WallHit */
/**
 * @typedef {{
 *   kind: DebrisKind,
 *   x: number, y: number, z: number,
 *   qx: number, qy: number, qz: number, qw: number,
 *   r: number, w: number, age: number, fade: number,
 *   color: number,
 *   _vx: number, _vy: number, _vz: number,
 *   _wx: number, _wy: number, _wz: number,
 *   _hx: number, _hy: number, _hz: number,
 *   _bounces: number, _onGround: boolean, _settled: boolean,
 *   _heading: number, _speed: number, _lean: number, _leanRate: number,
 *   _roll: number, _rollTime: number, _wobblePhase: number, _flat: boolean,
 *   _flatSign: number, _seed: number
 * }} DebrisItem
 */

/** Half-extents (hx, hy, hz), wall radius r, and which local axis lies vertical when flat. */
const PART_SHAPE = {
  bumper: { hx: 0.85, hy: 0.14, hz: 0.2, r: 0.55, flatAxis: 1 },
  hood: { hx: 0.72, hy: 0.05, hz: 0.58, r: 0.65, flatAxis: 1 },
  door: { hx: 0.06, hy: 0.44, hz: 0.56, r: 0.58, flatAxis: 0 },
  mirror: { hx: 0.12, hy: 0.08, hz: 0.09, r: 0.12, flatAxis: 1 },
  scrap: { hx: 0.28, hy: 0.04, hz: 0.22, r: 0.25, flatAxis: 1 },
};

const HALF_PI = Math.PI * 0.5;

/** @param {Vec3Like | undefined} v @returns {[number, number, number]} */
function readVec(v) {
  if (!v) return [0, 0, 0];
  if (Array.isArray(v)) return [v[0] || 0, v[1] || 0, v[2] || 0];
  return [v.x || 0, v.y || 0, v.z || 0];
}

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Sets `item`'s quaternion from YXZ-like wheel angles: heading around +Y, lean around local +Z,
 * rolling spin around local +X.
 * @param {DebrisItem} item
 */
function setWheelQuat(item) {
  const hy = item._heading * 0.5;
  const hz = item._lean * 0.5;
  const hx = item._roll * 0.5;
  const cy = Math.cos(hy), sy = Math.sin(hy);
  const cz = Math.cos(hz), sz = Math.sin(hz);
  const cx = Math.cos(hx), sx = Math.sin(hx);

  const yzx = sy * sz;
  const yzy = sy * cz;
  const yzz = cy * sz;
  const yzw = cy * cz;

  item.qx = yzw * sx + yzx * cx;
  item.qy = yzy * cx + yzz * sx;
  item.qz = yzz * cx - yzy * sx;
  item.qw = yzw * cx - yzx * sx;
}

/**
 * Vertical distance from the center of a cylinder (radius r, width w, axle along local +X)
 * to its lowest point at lean angle `lean`.
 * @param {number} r @param {number} w @param {number} lean
 */
export function wheelSupportY(r, w, lean) {
  return r * Math.abs(Math.cos(lean)) + (w * 0.5) * Math.abs(Math.sin(lean));
}

/**
 * Vertical distance from the center of an oriented box to its lowest corner.
 * @param {DebrisItem} item
 */
function boxSupportY(item) {
  const { qx, qy, qz, qw, _hx: hx, _hy: hy, _hz: hz } = item;
  const r10 = 2 * (qx * qy + qw * qz);
  const r11 = 1 - 2 * (qx * qx + qz * qz);
  const r12 = 2 * (qy * qz - qw * qx);
  return Math.abs(r10) * hx + Math.abs(r11) * hy + Math.abs(r12) * hz;
}

/**
 * Normalizes `item`'s quaternion. @param {DebrisItem} item
 */
function normQuat(item) {
  const l = Math.hypot(item.qx, item.qy, item.qz, item.qw) || 1;
  item.qx /= l;
  item.qy /= l;
  item.qz /= l;
  item.qw /= l;
}

/**
 * Integrates `item`'s quaternion by world angular velocity `(wx, wy, wz)` over `dt`.
 * @param {DebrisItem} item @param {number} dt
 */
function integrateQuat(item, dt) {
  const { _wx: wx, _wy: wy, _wz: wz, qx, qy, qz, qw } = item;
  const half = 0.5 * dt;
  item.qx += half * (wx * qw + wy * qz - wz * qy);
  item.qy += half * (wy * qw + wz * qx - wx * qz);
  item.qz += half * (wz * qw + wx * qy - wy * qx);
  item.qw += half * (-wx * qx - wy * qy - wz * qz);
  normQuat(item);
}

/**
 * Gently pulls a sliding non-wheel part onto its nearest flat face so nothing balances on an edge.
 * @param {DebrisItem} item @param {number} dt
 */
function settleFlat(item, dt) {
  const shape = PART_SHAPE[item.kind] || PART_SHAPE.scrap;
  const { qx, qy, qz, qw } = item;
  let ax = 0, ay = 0, az = 0;
  if (shape.flatAxis === 0) {
    ax = 1 - 2 * (qy * qy + qz * qz);
    ay = 2 * (qx * qy + qw * qz);
    az = 2 * (qx * qz - qw * qy);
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
    item._wx *= 0.85;
    item._wz *= 0.85;
    return;
  }
  const k = Math.min(1, dt * 11);
  const angle = Math.atan2(err, Math.abs(ay)) * k * 0.65;
  const sa = Math.sin(angle * 0.5) / err;
  const dqx = cx * sa;
  const dqz = cz * sa;
  const dqw = Math.cos(angle * 0.5);
  const nqx = dqw * qx + dqx * qw - dqz * qy;
  const nqy = dqw * qy - dqx * qz + dqz * qx;
  const nqz = dqw * qz + dqx * qy + dqz * qw;
  const nqw = dqw * qw - dqx * qx - dqz * qz;
  item.qx = nqx;
  item.qy = nqy;
  item.qz = nqz;
  item.qw = nqw;
  normQuat(item);
}

/** @param {DebrisItem} item @param {number} dt */
function applySlideFriction(item, dt) {
  const spd = Math.hypot(item._vx, item._vz);
  if (spd <= 0) return 0;
  const drop = DEBRIS.friction * DEBRIS.gravity * dt;
  if (spd <= drop) {
    item._vx = 0;
    item._vz = 0;
    return 0;
  }
  const k = (spd - drop) / spd;
  item._vx *= k;
  item._vz *= k;
  return spd - drop;
}

export class Debris {
  constructor() {
    /** @type {DebrisItem[]} */
    this._list = [];
    this._seed = 0x2c1b3c6d;
    /** Parts that struck the road since the last `takeHits`, for the ear. @type {{ kind: DebrisKind, x: number, z: number, hit: number }[]} */
    this.hits = [];
  }

  /** @returns {DebrisItem[]} */
  get list() {
    return this._list;
  }

  takeHits() {
    const out = this.hits;
    this.hits = [];
    return out;
  }

  _rand() {
    this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  /** @param {DebrisItem} item */
  _push(item) {
    if (this._list.length >= DEBRIS.max) {
      let oldestIdx = 0;
      let oldestAge = this._list[0].age;
      for (let i = 1; i < this._list.length; i++) {
        if (this._list[i].age > oldestAge) {
          oldestAge = this._list[i].age;
          oldestIdx = i;
        }
      }
      this._list[oldestIdx] = this._list[this._list.length - 1];
      this._list.pop();
    }
    this._list.push(item);
    return item;
  }

  /**
   * Launches a detached wheel that rolls, leans, curves toward its lean, bounces
   * (0.55 up, 0.8 along), wobbles as it slows and falls flat like a coin in 3 to 8 s.
   * @param {Vec3Like} p @param {Vec3Like} v @param {number | Vec3Like} [spin]
   * @param {number} [r] @param {number} [w] @param {number} [color]
   */
  wheel(p, v, spin = 0, r = 0.33, w = 0.22, color = 0x9aa0aa) {
    const [x, y, z] = readVec(p);
    const [vx, vy, vz] = readVec(v);
    const rad = Math.max(0.15, r);
    const width = Math.max(0.08, w);
    const speed = Math.hypot(vx, vz);
    const heading = speed > 0.15 ? Math.atan2(vx, vz) : this._rand() * Math.PI * 2;
    const seed = this._rand();
    const spinVal = typeof spin === 'number' ? spin : readVec(spin)[2];
    const leanSign = Math.abs(spinVal) > 0.05 ? Math.sign(spinVal) : (seed < 0.5 ? -1 : 1);
    const lean = leanSign * (0.06 + 0.1 * this._rand());
    const rollTime = clamp(3.3 + speed * 0.17 + (this._rand() - 0.5) * 0.8, 3.1, 7.6);
    /** @type {DebrisItem} */
    const item = {
      kind: 'wheel',
      x,
      y: Math.max(y, 0),
      z,
      qx: 0, qy: 0, qz: 0, qw: 1,
      r: rad,
      w: width,
      age: 0,
      fade: 1,
      color,
      _vx: vx,
      _vy: vy,
      _vz: vz,
      _wx: 0,
      _wy: 0,
      _wz: 0,
      _hx: width * 0.5,
      _hy: rad,
      _hz: rad,
      _bounces: 0,
      _onGround: false,
      _settled: false,
      _heading: heading,
      _speed: speed,
      _lean: lean,
      _leanRate: 0,
      _roll: this._rand() * Math.PI * 2,
      _rollTime: rollTime,
      _wobblePhase: this._rand() * Math.PI * 2,
      _flat: false,
      _flatSign: leanSign,
      _seed: seed,
    };
    setWheelQuat(item);
    return this._push(item);
  }

  /**
   * Launches a detached body panel or scrap piece.
   * @param {Exclude<DebrisKind, 'wheel'>} kind
   * @param {Vec3Like} p @param {Vec3Like} v @param {number | Vec3Like} [spin] @param {number} [color]
   */
  part(kind, p, v, spin = 0, color = 0xc8ccd2) {
    const shape = PART_SHAPE[kind] || PART_SHAPE.scrap;
    const [x, y, z] = readVec(p);
    const [vx, vy, vz] = readVec(v);
    const [sx, sy, sz] = typeof spin === 'number'
      ? [spin * (0.7 + 0.6 * this._rand()), spin * (0.4 + 0.8 * this._rand()) * (this._rand() < 0.5 ? 1 : -1), spin * 0.6]
      : readVec(spin);
    const useSpin = Math.hypot(sx, sy, sz) > 0.01 ? [sx, sy, sz] : [
      (this._rand() - 0.5) * 8,
      (this._rand() - 0.5) * 6,
      (this._rand() - 0.5) * 8,
    ];
    /** @type {DebrisItem} */
    const item = {
      kind: kind in PART_SHAPE ? kind : 'scrap',
      x,
      y,
      z,
      qx: 0, qy: 0, qz: 0, qw: 1,
      r: shape.r,
      w: shape.hx * 2,
      age: 0,
      fade: 1,
      color,
      _vx: vx,
      _vy: vy,
      _vz: vz,
      _wx: useSpin[0],
      _wy: useSpin[1],
      _wz: useSpin[2],
      _hx: shape.hx,
      _hy: shape.hy,
      _hz: shape.hz,
      _bounces: 0,
      _onGround: false,
      _settled: false,
      _heading: 0,
      _speed: 0,
      _lean: 0,
      _leanRate: 0,
      _roll: 0,
      _rollTime: 0,
      _wobblePhase: 0,
      _flat: false,
      _flatSign: 1,
      _seed: this._rand(),
    };
    return this._push(item);
  }

  /**
   * Steps every piece of debris by `dt` seconds.
   * @param {number} dt
   * @param {(x: number, z: number, y: number) => number} [groundAt]
   * @param {(x: number, z: number, r: number, y: number) => WallHit | null} [hitWorld]
   */
  step(dt, groundAt, hitWorld) {
    if (dt <= 0) return;
    for (let i = this._list.length - 1; i >= 0; i--) {
      const it = this._list[i];
      it.age += dt;
      if (it.age >= DEBRIS.life) {
        this._list[i] = this._list[this._list.length - 1];
        this._list.pop();
        continue;
      }
      it.fade = it.age <= DEBRIS.life - DEBRIS.fade ? 1 : clamp((DEBRIS.life - it.age) / DEBRIS.fade, 0, 1);
      if (it._settled) {
        const gy = groundAt ? groundAt(it.x, it.z, it.y) : 0;
        it.y = gy + (it.kind === 'wheel' ? wheelSupportY(it.r, it.w, it._lean) : boxSupportY(it));
        continue;
      }
      if (it.kind === 'wheel') this._stepWheel(it, dt, groundAt, hitWorld);
      else this._stepPart(it, dt, groundAt, hitWorld);
    }
  }

  /**
   * @param {DebrisItem} it @param {number} dt
   * @param {((x: number, z: number, y: number) => number) | undefined} groundAt
   * @param {((x: number, z: number, r: number, y: number) => WallHit | null) | undefined} hitWorld
   */
  _stepWheel(it, dt, groundAt, hitWorld) {
    const gy0 = groundAt ? groundAt(it.x, it.z, it.y) : 0;
    const sup0 = wheelSupportY(it.r, it.w, it._lean);

    if (it._flat) {
      const spd = applySlideFriction(it, dt);
      it.x += it._vx * dt;
      it.z += it._vz * dt;
      if (hitWorld) {
        const hit = hitWorld(it.x, it.z, it.r, it.y);
        if (hit) {
          it.x += hit.nx * hit.depth;
          it.z += hit.nz * hit.depth;
          const vn = it._vx * hit.nx + it._vz * hit.nz;
          if (vn < 0) {
            it._vx -= (1 + DEBRIS.wallBounceWheel) * vn * hit.nx;
            it._vz -= (1 + DEBRIS.wallBounceWheel) * vn * hit.nz;
          }
        }
      }
      const gy = groundAt ? groundAt(it.x, it.z, it.y) : 0;
      const targetLean = it._flatSign * HALF_PI;
      it._leanRate += (targetLean - it._lean) * 140 * dt;
      it._leanRate *= Math.exp(-8 * dt);
      it._lean += it._leanRate * dt;
      if (Math.abs(it._lean) > HALF_PI) {
        it._lean = targetLean;
        if (Math.abs(it._leanRate) > 0.35) it._leanRate = -it._leanRate * 0.32;
        else it._leanRate = 0;
      }
      it.y = gy + wheelSupportY(it.r, it.w, it._lean);
      it._speed = spd;
      setWheelQuat(it);
      if (spd < 0.03 && Math.abs(targetLean - it._lean) < 0.008 && Math.abs(it._leanRate) < 0.08) {
        it._lean = targetLean;
        it._leanRate = 0;
        it._vx = it._vz = it._vy = 0;
        it.y = gy + it.w * 0.5;
        setWheelQuat(it);
        it._settled = true;
      }
      return;
    }

    if (!it._onGround || it.y > gy0 + sup0 + 0.02 || it._vy > 0.05) {
      it._vy -= DEBRIS.gravity * dt;
      it.x += it._vx * dt;
      it.y += it._vy * dt;
      it.z += it._vz * dt;
      it._roll += (it._speed / it.r) * dt;
      it._lean += it._leanRate * dt;
      it._lean = clamp(it._lean, -HALF_PI, HALF_PI);
    } else {
      const u = clamp(it.age / it._rollTime, 0, 1);
      it._speed = Math.max(0, it._speed - (0.35 + 0.08 * it._speed) * dt);
      const leanMag = Math.abs(it._lean);
      const steerGain = clamp(it._speed / 6, 0.25, 1.35) * 1.45;
      it._heading -= it._flatSign * Math.sin(leanMag) * steerGain * dt;

      const sinH = Math.sin(it._heading);
      const cosH = Math.cos(it._heading);
      it._vx = sinH * it._speed;
      it._vz = cosH * it._speed;
      it.x += it._vx * dt;
      it.z += it._vz * dt;
      it._roll += (it._speed / it.r) * dt;

      const targetMag = u < 0.5
        ? 0.08 + (u / 0.5) * 0.34
        : 0.42 + Math.pow((u - 0.5) / 0.48, 1.65) * (HALF_PI - 0.42);
      const wobbleFreq = 6.5 + 14 * u * u;
      it._wobblePhase += wobbleFreq * dt;
      const wobbleEnv = u < 0.45 ? 0.02 : Math.sin(Math.min(1, (u - 0.45) / 0.55) * Math.PI) * 0.16;
      const desired = it._flatSign * clamp(targetMag + Math.sin(it._wobblePhase) * wobbleEnv, 0, HALF_PI);
      it._leanRate = (desired - it._lean) * 10;
      it._lean += it._leanRate * dt;
      if (Math.abs(it._lean) >= HALF_PI - 0.02 || it.age >= it._rollTime) {
        it._lean = it._flatSign * HALF_PI;
        it._leanRate = -it._flatSign * 2.4;
        it._flat = true;
      }
    }

    if (hitWorld) {
      const hit = hitWorld(it.x, it.z, it.r, it.y);
      if (hit) {
        it.x += hit.nx * hit.depth;
        it.z += hit.nz * hit.depth;
        const vn = it._vx * hit.nx + it._vz * hit.nz;
        if (vn < 0) {
          it._vx -= (1 + DEBRIS.wallBounceWheel) * vn * hit.nx;
          it._vz -= (1 + DEBRIS.wallBounceWheel) * vn * hit.nz;
          it._speed = Math.hypot(it._vx, it._vz);
          if (it._speed > 0.15) it._heading = Math.atan2(it._vx, it._vz);
          it._leanRate += it._flatSign * 0.6;
        }
      }
    }

    const gy = groundAt ? groundAt(it.x, it.z, it.y) : 0;
    const sup = wheelSupportY(it.r, it.w, it._lean);
    if (it.y <= gy + sup) {
      it.y = gy + sup;
      if (it._vy < -0.75) {
        this.hits.push({ kind: it.kind, x: it.x, z: it.z, hit: -it._vy });
        it._vy = -it._vy * DEBRIS.wheelBounceY;
        it._vx *= DEBRIS.wheelBounceXZ;
        it._vz *= DEBRIS.wheelBounceXZ;
        it._speed = Math.hypot(it._vx, it._vz);
        if (it._speed > 0.15) it._heading = Math.atan2(it._vx, it._vz);
        it._onGround = false;
        it._bounces++;
        it._leanRate += it._flatSign * 0.45;
      } else {
        it._vy = 0;
        it._onGround = true;
      }
    }
    setWheelQuat(it);
  }

  /**
   * @param {DebrisItem} it @param {number} dt
   * @param {((x: number, z: number, y: number) => number) | undefined} groundAt
   * @param {((x: number, z: number, r: number, y: number) => WallHit | null) | undefined} hitWorld
   */
  _stepPart(it, dt, groundAt, hitWorld) {
    if (!it._onGround) {
      it._vy -= DEBRIS.gravity * dt;
      it.x += it._vx * dt;
      it.y += it._vy * dt;
      it.z += it._vz * dt;
      integrateQuat(it, dt);
    } else {
      const spd = applySlideFriction(it, dt);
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

    const gy = groundAt ? groundAt(it.x, it.z, it.y) : 0;
    const sup = boxSupportY(it);
    if (it.y <= gy + sup) {
      it.y = gy + sup;
      if (!it._onGround && it._bounces < 2 && it._vy < -0.55) {
        it._bounces++;
        this.hits.push({ kind: it.kind, x: it.x, z: it.z, hit: -it._vy });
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

  clear() {
    this._list.length = 0;
  }
}
