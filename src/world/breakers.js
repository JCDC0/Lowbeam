/**
 * Pursuit breakers: tall roadside structures the player can ram at speed to drop across the road
 * on pursuing police. Pure: no three.js, no DOM.
 */

import * as layout from './layout.js';
import { isUnit } from '../police/units.js';
import { ROLL_HIT, launch } from '../traffic/tumble.js';

/** Footprint (w along road, d away from road) and height h in meters. */
export const BREAKER_KINDS = {
  scaffold: { w: 9, h: 10, d: 2.4 },
  sign: { w: 7, h: 12, d: 1.8 },
  tank: { w: 5, h: 11, d: 5 },
  logs: { w: 9, h: 4.5, d: 3.6 },
};

/** Phase timings in seconds after the player hits a breaker. */
export const FALL = { lag: 0.3, land: 1.15, hot: 3.2, gone: 25, back: 240 };

/** Minimum player speed (m/s) required to break a standing structure. */
export const TRIGGER_SPEED = 12;
/** Fraction of player speed preserved after breaking a structure. */
export const SPEED_KEEP = 0.88;
/** Hit speed (m/s) fed to jolt and camera bump on trigger. */
export const TRIGGER_JOLT = 5;
/** Extra depth (m) added to the road-side face of the trigger footprint. */
export const TRIGGER_GENEROSITY = 0.5;
/** Setback (m) from the lot's road-side edge to the standing body's street face. */
export const EDGE_SETBACK = 0.6;
/** Maximum reach (m) from the street face across the carriageway. */
export const MAX_REACH = 16;
/** Extra half-width (m) added to the fallen hit zone along the road. */
export const ZONE_MARGIN_X = 1;
/** Maximum vertical separation (m) for same-level trigger and fall hits. */
const SAME_LEVEL_Y = 4;
/** Vertical tolerances matching Colliders. */
const BELOW = 1.2;
const ABOVE = 0.3;
/** Distance (m) within which a patrol notices a non-pursuit breaker fall. */
export const PATROL_WATCH_RANGE = 60;
/** Minimum distance (m) the player must be from a fallen breaker before it stands again. */
export const RESET_RANGE = 300;
/** Speed (m/s) at which a fallen breaker hits a civilian or racer. */
export const CIVIL_HIT_SPEED = 9;
/** Fraction of hit points removed from an interceptor or Rhino hit by a fall. */
export const HEAVY_HP_FRAC = 0.7;
/** Maximum speed (m/s) police use when passing a fallen breaker zone. */
export const BLOCK_PASS_SPEED = 8;
/** Wall impulse constants matching collision.js for slow player hits. */
const RESTITUTION = 0.22;
const FRICTION = 0.35;
/** Equivalent mass (kg) of falling breaker debris for knock/tumble calculations. */
const DEBRIS_MASS = 3000;
/** Bounty (yen) earned for triggering a breaker during a pursuit. */
export const BREAKER_BOUNTY = 4000;

/** @type {Map<string, any>} */
const APRON_BY_ID = new Map((/** @type {any[]} */ (/** @type {any} */ (layout).APRONS || [])).map((a) => [a.id, a]));

/** @typedef {keyof typeof BREAKER_KINDS} BreakerKind */
/** @typedef {{ id: string, kind: BreakerKind, road: string, s: number, side: 1 | -1, x: number, y: number, z: number, yaw: number, reach: number, t: number | null,
 *   light?: import('./scatter.js').BakeLight }} Breaker `light` is a neon tower's glow on the road, out while it is down */
/** @typedef {{ inPursuit: boolean, seenByPatrol: boolean, landed: boolean, hitAgents: Set<any>, brakedCivils: Set<any> }} FallState */
/**
 * @typedef {{
 *   player?: any,
 *   spec?: { width?: number, length?: number, cgToFront?: number, wheelbase?: number, mass?: number, yawInertia?: number },
 *   sim?: any,
 *   pursuit?: boolean,
 *   clear?: ((a: { x: number, y: number, z: number }, b: { x: number, y: number, z: number }) => boolean) | null,
 *   time?: number,
 *   playerHandled?: boolean,
 *   sooner?: boolean,
 * }} BreakerScene
 */
/**
 * @typedef {
 *   | { type: 'trigger', breaker: Breaker, inPursuit: boolean, seenByPatrol: boolean }
 *   | { type: 'land', breaker: Breaker, inPursuit: boolean, takenOut: number, hit: number }
 *   | { type: 'hit', breaker: Breaker, agent: any, destroyed: boolean, isUnit: boolean }
 *   | { type: 'reset', breaker: Breaker }
 * } BreakerEvent
 */

/**
 * Places pursuit breakers on every apron lot that carries a `breaker` kind.
 * Falls back to `layout.APRONS` by id because `Ground` clears `pad.station` on aprons.
 * @param {import('./ground.js').Ground | any} ground
 * @returns {Breaker[]}
 */
export function placeBreakers(ground) {
  /** @type {Breaker[]} */
  const out = [];
  for (const pad of ground?.aprons || []) {
    const kind = /** @type {BreakerKind | undefined} */ (pad.station?.breaker ?? APRON_BY_ID.get(pad.id)?.breaker);
    if (!kind || !(kind in BREAKER_KINDS)) continue;
    const spec = BREAKER_KINDS[kind];
    const road = pad.road;
    const p = road.path.sample(pad.s);
    const side = /** @type {1 | -1} */ ((pad.vx * p.tz - pad.vz * p.tx) >= 0 ? 1 : -1);
    const vCenter = -pad.hd + EDGE_SETBACK + spec.d / 2;
    const x = pad.cx + pad.vx * vCenter;
    const z = pad.cz + pad.vz * vCenter;
    const yaw = Math.atan2(-pad.vx, -pad.vz);
    const faceDist = (pad.cx - p.x) * pad.vx + (pad.cz - p.z) * pad.vz - pad.hd + EDGE_SETBACK;
    const roadHw = typeof road.hwAt === 'function' ? road.hwAt(pad.s) : road.hw;
    const reach = Math.min(MAX_REACH, Math.max(0, faceDist + roadHw));
    out.push({
      id: pad.id,
      kind,
      road: road.id,
      s: pad.s,
      side,
      x,
      y: pad.h,
      z,
      yaw,
      reach,
      t: null,
    });
  }
  return out;
}

/** How far before and behind its lot a breaker is kept in view, meters along the road. */
const SIGHT = 75;

/**
 * Whether a tree at (x, z) would hide a breaker from a driver on its road: a wedge from the lot's middle that narrows to the road's edge.
 * @param {import('./ground.js').Ground | any} ground @param {number} x @param {number} z
 */
export function hidesBreaker(ground, x, z) {
  return (ground.aprons || []).some((/** @type {any} */ pad) => {
    if (!APRON_BY_ID.get(pad.id)?.breaker) return false;
    const dx = x - pad.cx;
    const dz = z - pad.cz;
    const u = Math.abs(dx * pad.ux + dz * pad.uz);
    const v = dx * pad.vx + dz * pad.vz;
    return u < SIGHT && v > -pad.hd - 6 && v < pad.hd * (1 - u / SIGHT) + 2;
  });
}

/**
 * Returns world `(x, z)` transformed into breaker `b`'s local frame (`lx` along road, `lz` toward road).
 * @param {Breaker} b @param {number} x @param {number} z
 */
export function toBreakerLocal(b, x, z) {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const dx = x - b.x;
  const dz = z - b.z;
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

/**
 * True when `(x, z, y)` lies inside breaker `b`'s fallen hit zone:
 * local `|x| <= w / 2 + 1`, local `z` from `0` to `d / 2 + reach` (`reach` starts at the street face).
 * @param {Breaker} b @param {number} x @param {number} z @param {number} [y]
 */
export function inBreakerZone(b, x, z, y) {
  if (y !== undefined && Math.abs(y - b.y) > SAME_LEVEL_Y) return false;
  const spec = BREAKER_KINDS[b.kind];
  const { lx, lz } = toBreakerLocal(b, x, z);
  return Math.abs(lx) <= spec.w / 2 + ZONE_MARGIN_X && lz >= 0 && lz <= spec.d / 2 + b.reach;
}

/**
 * Deepest contact of circle `(x, z, r)` against an oriented box `(bx, bz, hx, hz, yaw)`, or null.
 * Matches `Colliders.probeBox`.
 * @param {number} bx @param {number} bz @param {number} hx @param {number} hz @param {number} yaw
 * @param {number} x @param {number} z @param {number} r
 */
function probeOrientedBox(bx, bz, hx, hz, yaw, x, z, r) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx = x - bx;
  const dz = z - bz;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = Math.max(-hx, Math.min(hx, lx));
  const qz = Math.max(-hz, Math.min(hz, lz));
  let nlx, nlz, depth, plx, plz;
  if (qx === lx && qz === lz) {
    const ex = hx - Math.abs(lx);
    const ez = hz - Math.abs(lz);
    if (ex < ez) {
      nlx = Math.sign(lx) || 1;
      nlz = 0;
      depth = ex + r;
      plx = nlx * hx;
      plz = lz;
    } else {
      nlx = 0;
      nlz = Math.sign(lz) || 1;
      depth = ez + r;
      plx = lx;
      plz = nlz * hz;
    }
  } else {
    const ex = lx - qx;
    const ez = lz - qz;
    const d = Math.hypot(ex, ez);
    depth = r - d;
    if (depth <= 0) return null;
    nlx = ex / d;
    nlz = ez / d;
    plx = qx;
    plz = qz;
  }
  return {
    nx: nlx * c + nlz * s,
    nz: -nlx * s + nlz * c,
    depth,
    px: bx + plx * c + plz * s,
    pz: bz - plx * s + plz * c,
  };
}

/**
 * Applies a wall impulse matching `Colliders` when a car touches a standing breaker below trigger speed.
 * @param {any} s
 * @param {{ mass?: number, yawInertia?: number } | undefined} spec
 * @param {{ nx: number, nz: number, px: number, pz: number }} hit
 */
function wallImpulse(s, spec, hit) {
  const vx0 = s.vx ?? 0;
  const vz0 = s.vz ?? 0;
  if (spec?.mass && spec?.yawInertia) {
    const m = spec.mass;
    const I = spec.yawInertia;
    const rx = hit.px - s.x;
    const rz = hit.pz - s.z;
    const yr = s.yawRate ?? 0;
    const vx = vx0 + yr * rz;
    const vz = vz0 - yr * rx;
    const vn = vx * hit.nx + vz * hit.nz;
    if (vn >= 0) return 0;
    const rn = rz * hit.nx - rx * hit.nz;
    const jn = (-(1 + RESTITUTION) * vn) / (1 / m + (rn * rn) / I);
    s.vx = vx0 + (jn * hit.nx) / m;
    s.vz = vz0 + (jn * hit.nz) / m;
    s.yawRate = yr + (rn * jn) / I;
    const tx = -hit.nz;
    const tz = hit.nx;
    const vt = vx * tx + vz * tz;
    const rt = rz * tx - rx * tz;
    let jt = -vt / (1 / m + (rt * rt) / I);
    jt = Math.max(-FRICTION * jn, Math.min(FRICTION * jn, jt));
    s.vx += (jt * tx) / m;
    s.vz += (jt * tz) / m;
    s.yawRate += (rt * jt) / I;
    s.speed = Math.hypot(s.vx, s.vz);
    return -vn;
  }
  const vn = vx0 * hit.nx + vz0 * hit.nz;
  if (vn >= 0) return 0;
  const tx = -hit.nz;
  const tz = hit.nx;
  const vt = (vx0 * tx + vz0 * tz) * (1 - FRICTION * 0.5);
  const vOut = -vn * RESTITUTION;
  s.vx = tx * vt + hit.nx * vOut;
  s.vz = tz * vt + hit.nz * vOut;
  s.speed = Math.hypot(s.vx, s.vz);
  return -vn;
}

/**
 * True when agent `a` is a civilian (neither police nor street racer nor roadblock barrier).
 * @param {any} a
 */
function isCivilian(a) {
  return !!a?.kind && !isUnit(a.kind) && !a.kind.id.startsWith('rv-') && !a.barrier;
}

/**
 * Current horizontal speed of an agent (m/s).
 * @param {any} a
 */
function agentSpeed(a) {
  return Math.max(a.speed ?? 0, Math.hypot(a.vx ?? 0, a.vz ?? 0));
}

/**
 * Distance along unit ray `(x, z) + t * (fx, fz)` from `a` to breaker `b`'s fallen zone
 * expanded laterally by `halfWidth`, returning `{ enter, exit }` or null when missed.
 * @param {Breaker} b @param {number} x @param {number} z @param {number} fx @param {number} fz @param {number} halfWidth
 */
export function rayToZone(b, x, z, fx, fz, halfWidth) {
  const spec = BREAKER_KINDS[b.kind];
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const dx = x - b.x;
  const dz = z - b.z;
  const ox = dx * c - dz * s;
  const oz = dx * s + dz * c;
  const rx = fx * c - fz * s;
  const rz = fx * s + fz * c;
  const minX = -(spec.w / 2 + ZONE_MARGIN_X + halfWidth);
  const maxX = -minX;
  const minZ = 0;
  const maxZ = spec.d / 2 + b.reach;

  let tMin = -Infinity;
  let tMax = Infinity;
  if (Math.abs(rx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    let t1 = (minX - ox) / rx;
    let t2 = (maxX - ox) / rx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
  }
  if (Math.abs(rz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    let t1 = (minZ - oz) / rz;
    let t2 = (maxZ - oz) / rz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
  }
  if (tMax < tMin) return null;
  return { enter: tMin, exit: tMax };
}

export class Breakers {
  /** @param {Breaker[]} [list] */
  constructor(list = []) {
    /** @type {Breaker[]} */
    this.list = list;
    /** @type {Map<Breaker, FallState>} */
    this._state = new Map();
    /** @type {Breaker[]} */
    this._pendingTriggers = [];
  }

  /** @param {Breaker} b @returns {FallState} */
  _ensure(b) {
    let st = this._state.get(b);
    if (!st) {
      st = { inPursuit: false, seenByPatrol: false, landed: false, hitAgents: new Set(), brakedCivils: new Set() };
      this._state.set(b, st);
    }
    return st;
  }

  /**
   * Starts breaker `b` falling if it is currently standing.
   * @param {Breaker} b
   */
  trigger(b) {
    if (!b || b.t !== null) return false;
    b.t = 0;
    this._state.set(b, { inPursuit: false, seenByPatrol: false, landed: false, hitAgents: new Set(), brakedCivils: new Set() });
    return true;
  }

  /**
   * Checks the player's three collision circles against all standing breakers.
   * Below `TRIGGER_SPEED` pushes the car out like a wall and returns the hardest contact speed.
   * At or above `TRIGGER_SPEED`, triggers the breaker, keeps `SPEED_KEEP` of the car's speed,
   * and queues the trigger for `step`.
   * @param {any} player
   * @param {{ width?: number, length?: number, cgToFront?: number, wheelbase?: number, mass?: number, yawInertia?: number }} [spec]
   * @returns {number}
   */
  collidePlayer(player, spec) {
    if (!player) return 0;
    const width = spec?.width ?? 1.8;
    const length = spec?.length ?? 4.5;
    const r = width / 2;
    const fx = Math.sin(player.yaw ?? 0);
    const fz = Math.cos(player.yaw ?? 0);
    const mid = spec?.cgToFront !== undefined && spec?.wheelbase !== undefined
      ? spec.cgToFront - spec.wheelbase / 2
      : 0;
    const reach = Math.max(0, length / 2 - r);
    const py = player.y ?? 0;
    let hardest = 0;

    for (const b of this.list) {
      if (b.t !== null) continue;
      const bs = BREAKER_KINDS[b.kind];
      if (!bs) continue;
      if (py < b.y - 0.5 - BELOW || py > b.y + bs.h + ABOVE) continue;
      const shift = TRIGGER_GENEROSITY * 0.5;
      const bx = b.x + Math.sin(b.yaw) * shift;
      const bz = b.z + Math.cos(b.yaw) * shift;
      const hx = bs.w / 2;
      const hz = bs.d / 2 + shift;

      let touched = false;
      for (const k of [1, 0, -1]) {
        const off = mid + k * reach;
        const cx = player.x + fx * off;
        const cz = player.z + fz * off;
        const hit = probeOrientedBox(bx, bz, hx, hz, b.yaw, cx, cz, r);
        if (!hit) continue;
        touched = true;
        const speed = Math.hypot(player.vx ?? 0, player.vz ?? 0) || (player.speed ?? 0);
        if (speed >= TRIGGER_SPEED) {
          this.trigger(b);
          if (player.vx !== undefined && player.vz !== undefined) {
            player.vx *= SPEED_KEEP;
            player.vz *= SPEED_KEEP;
            player.speed = Math.hypot(player.vx, player.vz);
          } else {
            player.speed = speed * SPEED_KEEP;
          }
          this._pendingTriggers.push(b);
          break;
        }
        player.x += hit.nx * hit.depth;
        player.z += hit.nz * hit.depth;
        hardest = Math.max(hardest, wallImpulse(player, spec, hit));
      }
      if (touched && b.t === 0) break;
    }
    return hardest;
  }

  /**
   * True when any standing patrol sees breaker `b` within `PATROL_WATCH_RANGE` with a clear line.
   * @param {Breaker} b @param {any} sim @param {BreakerScene['clear']} clear
   */
  _patrolSees(b, sim, clear) {
    if (!sim?.agents) return false;
    const eye = { x: b.x, y: b.y + 1.5, z: b.z };
    for (const a of sim.agents) {
      if (!a?.kind || !isUnit(a.kind) || a.mode === 'wreck' || a.destroyed) continue;
      if (Math.abs((a.y ?? b.y) - b.y) > 6) continue;
      if (Math.hypot(a.x - b.x, a.z - b.z) > PATROL_WATCH_RANGE) continue;
      if (!clear || clear({ x: a.x, y: (a.y ?? b.y) + 1.2, z: a.z }, eye)) return true;
    }
    return false;
  }

  /**
   * Brakes any civilian inside the zone when the breaker is triggered so a stopped civilian takes
   * no damage when the structure comes down.
   * @param {Breaker} b @param {FallState} st @param {any} sim @param {number} now
   */
  _brakeCivilians(b, st, sim, now) {
    if (!sim?.agents) return;
    for (const a of sim.agents) {
      if (!isCivilian(a) || a.mode === 'wreck') continue;
      if (!inBreakerZone(b, a.x, a.z, a.y)) continue;
      st.brakedCivils.add(a);
      a.brake = 1;
      a.cap = 0;
      a.capUntil = Math.max(a.capUntil ?? 0, now + FALL.hot);
    }
  }

  /**
   * Hits one agent with falling breaker `b`. Returns the hit result or null if skipped.
   * @param {Breaker} b @param {FallState} st @param {any} a @param {any} sim @param {number} now
   */
  _hitAgent(b, st, a, sim, now) {
    if (!a || st.hitAgents.has(a) || a.barrier || a.mode === 'wreck' || a.destroyed) return null;
    if ((a.fade ?? 1) <= 0) return null;
    if (!inBreakerZone(b, a.x, a.z, a.y)) return null;
    const unit = !!a.kind && isUnit(a.kind);
    if (!unit && isCivilian(a) && agentSpeed(a) < 0.5) return null;

    st.hitAgents.add(a);
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const sideDir = a.id % 2 ? 1 : -1;

    if (unit) {
      a.playerHitAt = now;
      const baseHp = a.kind.hp ?? 100;
      const kill = a.kind.id === 'police' || a.kind.id === 'police-fast';
      const dmg = kill ? Math.max(a.hp ?? baseHp, baseHp) + 1 : baseHp * HEAVY_HP_FRAC;
      const dead = typeof sim?.hurt === 'function'
        ? sim.hurt(a, dmg)
        : ((a.hp = (a.hp ?? baseHp) - dmg) <= 0);
      if (dead) {
        if (typeof sim?.destroy === 'function') {
          sim.destroy(a);
        } else {
          a.hp = 0;
          a.destroyed = true;
          a.pursuit = false;
          a.mode = 'wreck';
          a.wreckAge = 0;
          launch(a, ROLL_HIT + 5, a.kind.mass * 2, sideDir * 2, 0);
        }
        return { destroyed: true, isUnit: true };
      }
      a.mode = 'knocked';
      a.knockAge = 0;
      a.weaponKnocked = true;
      a.curve = null;
      a.changeFromLane = null;
      a.ex = 0;
      a.ez = 0;
      a.changeDuration = 0;
      a.vx = (a.vx ?? 0) * 0.5 + fx * 3;
      a.vz = (a.vz ?? 0) * 0.5 + fz * 3;
      a.speed = Math.max(0, a.vx * Math.sin(a.yaw) + a.vz * Math.cos(a.yaw));
      launch(a, ROLL_HIT + 2, a.kind.mass * 2, sideDir * 4, 0);
      return { destroyed: false, isUnit: true };
    }

    a.hitSide = sideDir * 3;
    a.hitAlong = 0;
    a.hitAt = null;
    if (typeof sim?.knock === 'function') {
      sim.knock(a, CIVIL_HIT_SPEED, DEBRIS_MASS, { fromPlayer: true });
    } else {
      a.mode = 'knocked';
      a.knockAge = 0;
      a.playerKnocked = true;
      a.curve = null;
      a.changeFromLane = null;
      a.ex = 0;
      a.ez = 0;
      a.changeDuration = 0;
      launch(a, CIVIL_HIT_SPEED, DEBRIS_MASS, a.hitSide, a.hitAlong);
    }
    return { destroyed: false, isUnit: false };
  }

  /**
   * Advances all fallen breakers, checks triggers (unless `scene.playerHandled` is true), hits
   * agents at `land` and through `hot`, and stands breakers back up after `back` seconds when
   * the player is over `RESET_RANGE` meters away.
   * @param {number} dt
   * @param {BreakerScene} [scene]
   * @returns {BreakerEvent[]}
   */
  step(dt, scene = {}) {
    const stepDt = Math.max(0, dt);
    const { player, spec, sim, pursuit = false, clear = null, playerHandled = false, sooner = false } = scene;
    const now = scene.time ?? sim?.time ?? 0;
    /** @type {BreakerEvent[]} */
    const events = [];

    if (!playerHandled && player) this.collidePlayer(player, spec);

    while (this._pendingTriggers.length) {
      const b = /** @type {Breaker} */ (this._pendingTriggers.shift());
      const st = this._ensure(b);
      st.inPursuit = !!pursuit;
      st.seenByPatrol = !st.inPursuit && this._patrolSees(b, sim, clear);
      this._brakeCivilians(b, st, sim, now);
      events.push({ type: 'trigger', breaker: b, inPursuit: st.inPursuit, seenByPatrol: st.seenByPatrol });
    }

    for (const b of this.list) {
      if (b.t === null) continue;
      const st = this._ensure(b);
      const prevT = b.t;
      b.t += stepDt;

      if (b.t < FALL.hot && sim?.agents) {
        for (const a of st.brakedCivils) {
          if (a.mode === 'wreck') continue;
          a.brake = 1;
          a.cap = 0;
          a.capUntil = Math.max(a.capUntil ?? 0, now + 0.5);
        }
      }

      if (!st.landed && b.t >= FALL.land) {
        st.landed = true;
        let takenOut = 0;
        let hit = 0;
        if (sim?.agents) {
          for (const a of sim.agents) {
            const res = this._hitAgent(b, st, a, sim, now);
            if (!res) continue;
            hit++;
            if (res.destroyed) takenOut++;
            events.push({ type: 'hit', breaker: b, agent: a, destroyed: res.destroyed, isUnit: res.isUnit });
          }
        }
        events.push({ type: 'land', breaker: b, inPursuit: st.inPursuit, takenOut, hit });
      } else if (st.landed && prevT <= FALL.hot && b.t >= FALL.land && sim?.agents) {
        for (const a of sim.agents) {
          const res = this._hitAgent(b, st, a, sim, now);
          if (!res) continue;
          events.push({ type: 'hit', breaker: b, agent: a, destroyed: res.destroyed, isUnit: res.isUnit });
        }
      }

      if (b.t >= FALL.back * (sooner ? 0.5 : 1) && player && Math.hypot(player.x - b.x, player.z - b.z) > RESET_RANGE) {
        b.t = null;
        this._state.delete(b);
        events.push({ type: 'reset', breaker: b });
      }
    }
    return events;
  }
}
