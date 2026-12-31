/**
 * What the hits do to the player's car: the hull, the dents, the tires and the wheels. Pure. `physics.js` steps the tires,
 * the Drive calls `crash` for every hit and `spikeTires` for a strip, and throws the parts in `s.parts` onto the road.
 *
 *  - hull 1 to 0: every hit over 2.4 m/s of lost speed takes some, a wall at 120 km/h a tenth with the bounce off it, as in Rivals; at 0 the car is `totaled`: it
 *    burns and drives no more.
 *  - dent: how far each part of the body is pushed in, 0 to 1 (`ZONES` in crush.js): the part that was hit, and from half the damage on
 *    what is beside it and the roof too (Jc, 0.57.0).
 *  - tires: each wheel 'ok', 'flat' or 'gone', in the order front left, front right, rear left, rear right. A flat grips
 *    less, drags and pulls to its side; driven fast it comes off. They stay so until somebody mends them.
 */

import { clamp, smoothstep } from '../core/mathx.js';
import { noDent } from './crush.js';
import { MAJOR } from './thermal.js';

/** @typedef {'ok' | 'flat' | 'gone'} TireState */
/** @typedef {ReturnType<typeof import('./physics.js').createVehicleState>} VehicleState */
/** @typedef {{ kind: 'wheel' | 'bumper' | 'hood' | 'door' | 'mirror' | 'scrap', wheel?: number, side?: number }} LostPart */

/** Speed lost in a hit (m/s) that does nothing yet, and the one that kills a whole car: more than any car drives, so no single hit does. */
export const HULL = { free: 2.4, dead: 160, power: 1.6 };
/** What a flat and a missing wheel leave of its axle's grip and of the top speed, and how hard they pull to their side (rad/s2 at speed). */
export const TIRE = {
  flat: { grip: 0.6, top: 0.72, pull: 2.05 },
  gone: { grip: 0.22, top: 0.42, pull: 5.5 },
  /** Meters a flat lasts driven faster than `fast` m/s before the wheel comes off. */
  last: 420, fast: 17,
};
/** The kick the body gets every turn of a wheel that is missing, from this speed on (m/s). */
const SHUDDER = { from: 4, vy: 0.55, vr: 0.7 };
/** Hits (m/s) that burst the tire at the corner they fall on, and that take the wheel off. */
const POP = 30;
const OFF = 44;

/** @returns {{ hull: number, dent: number[], tires: [TireState, TireState, TireState, TireState], tireRun: number[], tireMend: number[], wheelTurn: number, totaled: boolean, wreckAge: number, parts: LostPart[], shed: Set<string> }} */
export function freshDamage() {
  return { hull: 1, dent: noDent(), tires: ['ok', 'ok', 'ok', 'ok'], tireRun: [0, 0, 0, 0], tireMend: [0, 0, 0, 0], wheelTurn: 0, totaled: false, wreckAge: 0, parts: [], shed: new Set() };
}

/**
 * The wheels as one number for the shaders, a base 3 digit each from the first: 0 ok, 1 flat, 2 gone.
 * @param {readonly TireState[]} tires
 */
export function wheelCode(tires) {
  let code = 0;
  for (let i = 3; i >= 0; i--) code = code * 3 + (tires[i] === 'gone' ? 2 : tires[i] === 'flat' ? 1 : 0);
  return code;
}

/** The state of wheel `i` in a `wheelCode`: 0, 1 or 2. @param {number} code @param {number} i */
export const wheelIn = (code, i) => Math.floor(code / 3 ** i) % 3;

/**
 * How a car sags on its bad wheels: how far it comes down, and its pitch (positive nose up) and roll (positive left side up).
 * @param {number} code @param {number} radius of a wheel @param {number} base the wheelbase @param {number} track
 */
export function wheelSag(code, radius, base, track) {
  if (!code) return { y: 0, pitch: 0, roll: 0 };
  const d = [0, 1, 2, 3].map((i) => [0, 0.2, 0.62][wheelIn(code, i)] * radius);
  return { y: -(d[0] + d[1] + d[2] + d[3]) / 4, pitch: (d[2] + d[3] - d[0] - d[1]) / 2 / base, roll: (d[1] + d[3] - d[0] - d[2]) / 2 / track };
}

/**
 * Where on a body a point of the world lies: from -1 to 1 across (its left 1) and along it (its front 1).
 * @param {number} x @param {number} z the body's middle @param {number} yaw @param {number} width @param {number} length @param {number} px @param {number} pz
 * @returns {number[]}
 */
export function spotOn(x, z, yaw, width, length, px, pz) {
  const [dx, dz, s, c] = [px - x, pz - z, Math.sin(yaw), Math.cos(yaw)];
  return [clamp((dx * c - dz * s) / (width / 2), -1, 1), clamp((dx * s + dz * c) / (length / 2), -1, 1)];
}

/** A car done for is crushed all over: the least each part has. */
const WRECKED = [0.55, 0.4, 0.4, 0.5, 0.25, 0.3, 0.5];

/**
 * Pushes in the part of the body a hit falls on: a corner, both corners of an end, a side. Only from half the damage on (`whole`) does it take what is beside it along, and the roof.
 * `along` and `side` are the change of the car's speed forward and to its left.
 * @param {number[]} dent @param {number} along @param {number} side @param {number} [scale] m/s that crush a part all the way
 * @param {number[] | null} [at] the place of the hit, from -1 to 1 across (its left 1) and along the car (its front 1); without it the push says which side it came from
 * @param {number} [whole] how much of the car is gone already, 0 to 1
 */
export function dentBy(dent, along, side, scale = 24, at = null, whole = 0) {
  const hit = Math.hypot(along, side);
  if (hit < 2) return;
  const add = (/** @type {number} */ v) => Math.max(0, Math.abs(v) - 1.5) / scale;
  const worse = clamp((whole - 0.5) * 2, 0, 1);
  // No part goes in all the way, past the wheels, before the car is far gone.
  const most = 0.65 + 0.35 * worse;
  const push = (/** @type {number} */ i, /** @type {number} */ v) => (dent[i] = Math.max(dent[i], Math.min(most, dent[i] + v)));
  const u = at ? at[0] : -Math.sign(side) * Math.min(1, Math.abs(side) / Math.max(1, Math.abs(along)));
  const v = at ? at[1] : -Math.sign(along) * Math.min(1, Math.abs(along) / Math.max(1, Math.abs(side)));
  const end = along < 0 ? 0 : 2;
  // What drags along the doors does not bend the nose.
  const nose = add(along) * (at ? smoothstep(0.3, 0.75, along < 0 ? v : -v) : 1);
  const left = clamp(1 + 1.9 * u, 0, 1);
  const right = clamp(1 - 1.9 * u, 0, 1);
  push(end, nose * Math.max(left, worse * 0.6));
  push(end + 1, nose * Math.max(right, worse * 0.6));
  const near = side > 0 ? 1 : 0;
  // At an end it is the corner that takes it, and no door.
  const corner = smoothstep(0.6, 0.85, Math.abs(v)) * (1 - 0.6 * worse);
  push(4 + near, add(side) * (1 - corner));
  push((v < 0 ? 2 : 0) + near, add(side) * corner);
  if (!worse) return;
  push(4 + (u < 0 ? 1 : 0), nose * 0.35 * worse);
  push(6, (Math.max(0, hit - 10) / (scale * 2.2)) * worse);
}

/** @param {VehicleState} s @param {LostPart['kind']} kind @param {number} [side] */
function shed(s, kind, side = 0) {
  const key = kind + side;
  if (s.shed.has(key)) return;
  s.shed.add(key);
  s.parts.push({ kind, side });
}

/** Lets the air out of wheel `i`, or takes it off. @param {VehicleState} s @param {number} i @param {TireState} to */
export function loseTire(s, i, to) {
  if (s.tires[i] === 'gone' || s.tires[i] === to) return;
  s.tires[i] = to;
  if (s.tireMend) s.tireMend[i] = 0;
  if (to === 'gone') s.parts.push({ kind: 'wheel', wheel: i });
}

/** From this change of speed (m/s) on the item SHIELD is spent on a hit. */
const SHIELD_FROM = 6;

/**
 * A hit on the player's car. True when it is the one that kills it.
 * @param {VehicleState} s @param {number} dvx @param {number} dvz the change of its velocity @param {number[] | null} [at] where on the body, as in `dentBy`
 */
export function crash(s, dvx, dvz, at = null) {
  if ((/** @type {{ grace?: number }} */ (s).grace ?? 0) > 0) return false;
  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  const along = dvx * fx + dvz * fz;
  const side = dvx * fz - dvz * fx;
  const hit = Math.hypot(along, side);
  if (hit < HULL.free) return false;
  const run = /** @type {{ run?: { armor?: number, shield?: number } }} */ (s).run;
  const shield = /** @type {{ shieldIn?: number, shielded?: boolean, shieldAt?: number[] | null }} */ (s);
  if (run?.shield && hit > SHIELD_FROM && !s.totaled && !((shield.shieldIn ?? 0) > 0)) {
    shield.shieldIn = run.shield;
    shield.shielded = true;
    shield.shieldAt = at;
    return false;
  }
  dentBy(s.dent, along, side, 44, at, 1 - s.hull);
  if (hit > 12) shed(s, Math.abs(along) > Math.abs(side) ? 'bumper' : 'mirror', Math.abs(along) > Math.abs(side) ? Math.sign(along) : -Math.sign(side));
  if (hit > 24) shed(s, along < 0 ? 'hood' : 'scrap');
  if (hit > 20 && Math.abs(side) > 12) shed(s, 'door', -Math.sign(side));
  if (hit > POP) {
    // The corner the blow comes from: slowed, it is the front; thrown left, the right side.
    const i = (along < 0 ? 0 : 2) + (side > 0 ? 1 : 0);
    loseTire(s, i, hit > OFF ? 'gone' : 'flat');
  }
  if (s.totaled) return false;
  const armor = /** @type {{ tune?: { armor?: number } }} */ (s).tune?.armor ?? 1;
  s.hull = Math.max(0, s.hull - (((hit - HULL.free) / (HULL.dead - HULL.free)) ** HULL.power) * armor * (run?.armor ?? 1));
  if (s.hull > 0) return false;
  total(s);
  return true;
}

/**
 * Direct blast damage to the hull (e.g. a land mine), passing through grace, FORCE FIELD and armor.
 * Returns true when it is the hit that kills the car.
 * @param {VehicleState} s @param {number} amount fraction of the hull, 0 to 1 @param {boolean} [burn] by fire, which no FORCE FIELD keeps off
 */
export function blow(s, amount, burn = false) {
  if (!(amount > 0) || s.totaled) return false;
  if ((/** @type {{ grace?: number }} */ (s).grace ?? 0) > 0) return false;
  const run = /** @type {{ run?: { armor?: number, shield?: number } }} */ (s).run;
  const shield = /** @type {{ shieldIn?: number, shielded?: boolean, shieldAt?: number[] | null }} */ (s);
  if (!burn && run?.shield && !((shield.shieldIn ?? 0) > 0)) {
    shield.shieldIn = run.shield;
    shield.shielded = true;
    shield.shieldAt = null;
    return false;
  }
  const armor = /** @type {{ tune?: { armor?: number } }} */ (s).tune?.armor ?? 1;
  s.hull = Math.max(0, s.hull - amount * armor * (run?.armor ?? 1));
  if (s.hull > 0) return false;
  total(s);
  return true;
}

/** The end of the car: it burns, crushed, on what wheels are left. @param {VehicleState} s */
export function total(s) {
  s.hull = 0;
  s.totaled = true;
  s.wreckAge = 0;
  const i = Math.abs(Math.round(s.x + s.z)) % 4;
  loseTire(s, i, 'gone');
  loseTire(s, (i + 3) % 4, 'gone');
  loseTire(s, (i + 1) % 4, 'flat');
  WRECKED.forEach((v, k) => (s.dent[k] = Math.max(s.dent[k], v)));
  for (const kind of /** @type {LostPart['kind'][]} */ (['hood', 'bumper', 'door', 'scrap'])) shed(s, kind, 1);
}

/**
 * A spike strip under the car: the wheels that run over it burst.
 * @param {VehicleState} s @param {{ track: number, cgToFront: number, wheelbase: number }} spec
 * @param {{ x: number, z: number, nx: number, nz: number, len: number }} strip
 */
export function spikeTires(s, spec, strip) {
  const lx = Math.cos(s.yaw);
  const lz = -Math.sin(s.yaw);
  let best = 1;
  let near = Infinity;
  let any = false;
  for (const side of [1, -1]) {
    const x = s.x + (lx * side * spec.track) / 2;
    const z = s.z + (lz * side * spec.track) / 2;
    const off = Math.abs((x - strip.x) * strip.nx + (z - strip.z) * strip.nz) - strip.len / 2;
    if (off < near) {
      near = off;
      best = side;
    }
    if (off > 0.15) continue;
    any = true;
    for (const i of side > 0 ? [0, 2] : [1, 3]) loseTire(s, i, 'flat');
  }
  // Clipped by the edge: one wheel.
  if (!any) loseTire(s, best > 0 ? 0 : 1, 'flat');
}

/**
 * What the wheels leave of the car, kept on the state for the physics, and flats driven fast wearing through.
 * @param {VehicleState} s @param {number} dt
 */
export function stepTires(s, dt) {
  const turn = Math.floor((s.wheelAngle || 0) / (Math.PI * 2));
  const turned = turn !== s.wheelTurn;
  s.wheelTurn = turn;
  if (!s.tires.some((t) => t !== 'ok')) {
    s.gripF = s.gripR = s.tireTop = 1;
    s.tirePull = 0;
    return;
  }
  let top = 1;
  let pull = 0;
  const grip = [0, 0];
  const fast = /** @type {{ tune?: { wear?: number } }} */ (s).tune?.wear ?? TIRE.fast;
  const kick = turned && s.contact && s.speed >= SHUDDER.from && s.ride;
  const dir = turn & 1 ? 1 : -1;
  for (let i = 0; i < 4; i++) {
    const t = s.tires[i];
    const k = t === 'ok' ? null : TIRE[t];
    grip[i >> 1] += (k ? k.grip : 1) / 2;
    if (!k) continue;
    top = Math.min(top, k.top);
    pull += (i % 2 ? -1 : 1) * k.pull * (i < 2 ? 1 : 0.5);
    if (t === 'gone' && kick) {
      s.ride.vy += dir * SHUDDER.vy;
      s.ride.vr += dir * (i % 2 ? 1 : -1) * SHUDDER.vr;
    }
    // TIRE CREW keeps a flat on its rim, or it would be gone before it is filled.
    if (t === 'flat' && s.contact && s.speed > fast && !/** @type {any} */ (s).run?.crew) {
      s.tireRun[i] += s.speed * dt;
      if (s.tireRun[i] > TIRE.last * (0.8 + 0.1 * i)) loseTire(s, i, 'gone');
    }
  }
  s.gripF = grip[0];
  s.gripR = grip[1];
  s.tireTop = top;
  s.tirePull = pull;
}

/** Whether there is anything to mend besides the engine. @param {VehicleState} s */
export const battered = (s) => s.hull < 0.995 || s.tires.some((t) => t !== 'ok');

/** What new tires and straight panels cost, yen. @param {VehicleState} s @param {number} [tires] the share of the usual price that tires cost here */
export function bodyCost(s, tires = 1) {
  const wheels = s.tires.reduce((n, t) => n + (t === 'gone' ? 2500 : t === 'flat' ? 900 : 0), 0);
  return Math.round(((1 - s.hull) * 9000 + wheels * tires) / 100) * 100;
}

/**
 * Brings a totaled car back whole enough to drive on, with 3 s of crash grace.
 * @param {VehicleState} s @param {number} hull
 */
export function rise(s, hull) {
  s.hull = clamp(hull, 0, 1);
  s.totaled = false;
  s.wreckAge = 0;
  s.tires = ['ok', 'ok', 'ok', 'ok'];
  s.tireRun = [0, 0, 0, 0];
  s.tireMend = [0, 0, 0, 0];
  s.gripF = s.gripR = s.tireTop = 1;
  s.tirePull = 0;
  s.damage = Math.min(s.damage, MAJOR - 0.1);
  s.seize = 0;
  s.overrev = 0;
  /** @type {VehicleState & { grace?: number }} */ (s).grace = 3;
}

/**
 * Advances each damaged wheel's repair clock while the car is not totaled.
 * Missing wheels return as flat first, then fill to ok. Returns the wheels that changed.
 * @param {VehicleState} s @param {number} dt @param {{ flat: number, gone: number } | null | undefined} crew
 * @returns {{ wheel: number, to: TireState }[]}
 */
export function mendTires(s, dt, crew) {
  /** @type {{ wheel: number, to: TireState }[]} */
  const changed = [];
  if (!crew || s.totaled || !(dt > 0)) return changed;
  const clocks = s.tireMend ?? (s.tireMend = [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const state = s.tires[i];
    if (state === 'ok') {
      clocks[i] = 0;
      continue;
    }
    const need = state === 'gone' ? crew.gone : crew.flat;
    clocks[i] += dt;
    if (clocks[i] < need) continue;
    const to = state === 'gone' ? 'flat' : 'ok';
    s.tires[i] = to;
    s.tireRun[i] = 0;
    clocks[i] = 0;
    changed.push({ wheel: i, to });
  }
  return changed;
}

/** A whole car again. @param {VehicleState} s */
export function mendBody(s) {
  Object.assign(s, freshDamage());
  s.hop = null;
  s.strain = 0;
}
