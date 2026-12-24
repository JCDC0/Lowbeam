/**
 * What the hits do to the player's car: the hull, the dents, the tires and the wheels. Pure. `physics.js` steps the tires,
 * the Drive calls `crash` for every hit and `spikeTires` for a strip, and throws the parts in `s.parts` onto the road.
 *
 *  - hull 1 to 0: every hit over 2.4 m/s of lost speed takes some, a wall at 120 km/h a tenth with the bounce off it, as in Rivals; at 0 the car is `totaled`: it
 *    burns and drives no more.
 *  - dent: how far the front, the rear, a side (positive the left one) and the roof are pushed in, 0 to 1 (`crush` in psx.js).
 *  - tires: each wheel 'ok', 'flat' or 'gone', in the order front left, front right, rear left, rear right. A flat grips
 *    less, drags and pulls to its side; driven fast it comes off. They stay so until somebody mends them.
 */

import { clamp } from '../core/mathx.js';

/** @typedef {'ok' | 'flat' | 'gone'} TireState */
/** @typedef {ReturnType<typeof import('./physics.js').createVehicleState>} VehicleState */
/** @typedef {{ kind: 'wheel' | 'bumper' | 'hood' | 'door' | 'mirror' | 'scrap', wheel?: number, side?: number }} LostPart */

/** Speed lost in a hit (m/s) that does nothing yet, and the one that kills a whole car: more than any car drives, so no single hit does. */
export const HULL = { free: 2.4, dead: 160, power: 1.6 };
/** What a flat and a missing wheel leave of its axle's grip and of the top speed, and how hard they pull to their side (rad/s2 at speed). */
export const TIRE = {
  flat: { grip: 0.6, top: 0.72, pull: 0.5 },
  gone: { grip: 0.22, top: 0.42, pull: 1.1 },
  /** Meters a flat lasts driven faster than `fast` m/s before the wheel comes off. */
  last: 420, fast: 17,
};
/** Hits (m/s) that burst the tire at the corner they fall on, and that take the wheel off. */
const POP = 30;
const OFF = 44;

/** @returns {{ hull: number, dent: [number, number, number, number], tires: [TireState, TireState, TireState, TireState], tireRun: number[], totaled: boolean, wreckAge: number, parts: LostPart[], shed: Set<string> }} */
export function freshDamage() {
  return { hull: 1, dent: [0, 0, 0, 0], tires: ['ok', 'ok', 'ok', 'ok'], tireRun: [0, 0, 0, 0], totaled: false, wreckAge: 0, parts: [], shed: new Set() };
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
 * Pushes in the panels a hit falls on. `along` and `side` are the change of the car's speed forward and to its left.
 * @param {number[]} dent @param {number} along @param {number} side @param {number} [scale] m/s that crush a side all the way
 */
export function dentBy(dent, along, side, scale = 24) {
  const hit = Math.hypot(along, side);
  if (hit < 2) return;
  const add = (/** @type {number} */ v) => Math.max(0, Math.abs(v) - 1.5) / scale;
  const end = along < 0 ? 0 : 1;
  dent[end] = Math.min(1, dent[end] + add(along));
  dent[2] = clamp(dent[2] - Math.sign(side) * add(side), -1, 1);
  dent[3] = Math.min(1, dent[3] + Math.max(0, hit - 14) / (scale * 2.2));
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
  if (to === 'gone') s.parts.push({ kind: 'wheel', wheel: i });
}

/**
 * A hit on the player's car. True when it is the one that kills it.
 * @param {VehicleState} s @param {number} dvx @param {number} dvz the change of its velocity
 */
export function crash(s, dvx, dvz) {
  if ((/** @type {{ grace?: number }} */ (s).grace ?? 0) > 0) return false;
  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  const along = dvx * fx + dvz * fz;
  const side = dvx * fz - dvz * fx;
  const hit = Math.hypot(along, side);
  if (hit < HULL.free) return false;
  dentBy(s.dent, along, side, 44);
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
  s.hull = Math.max(0, s.hull - (((hit - HULL.free) / (HULL.dead - HULL.free)) ** HULL.power) * armor);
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
  for (let k = 0; k < 2; k++) s.dent[k] = Math.max(s.dent[k], 0.45);
  s.dent[3] = Math.max(s.dent[3], 0.5);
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
  if (!s.tires.some((t) => t !== 'ok')) {
    s.gripF = s.gripR = s.tireTop = 1;
    s.tirePull = 0;
    return;
  }
  let top = 1;
  let pull = 0;
  const grip = [0, 0];
  const fast = /** @type {{ tune?: { wear?: number } }} */ (s).tune?.wear ?? TIRE.fast;
  for (let i = 0; i < 4; i++) {
    const t = s.tires[i];
    const k = t === 'ok' ? null : TIRE[t];
    grip[i >> 1] += (k ? k.grip : 1) / 2;
    if (!k) continue;
    top = Math.min(top, k.top);
    pull += (i % 2 ? -1 : 1) * k.pull * (i < 2 ? 1 : 0.5);
    if (t === 'flat' && s.contact && s.speed > fast) {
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

/** What new tires and straight panels cost, yen. @param {VehicleState} s */
export function bodyCost(s) {
  const wheels = s.tires.reduce((n, t) => n + (t === 'gone' ? 2500 : t === 'flat' ? 900 : 0), 0);
  return Math.round(((1 - s.hull) * 9000 + wheels) / 100) * 100;
}

/**
 * Brings a totaled or dying car back whole enough to drive on, with 3 s of crash grace.
 * @param {VehicleState} s @param {number} hull
 */
export function rise(s, hull) {
  s.hull = clamp(hull, 0, 1);
  s.totaled = false;
  s.wreckAge = 0;
  s.tires = ['ok', 'ok', 'ok', 'ok'];
  s.tireRun = [0, 0, 0, 0];
  s.gripF = s.gripR = s.tireTop = 1;
  s.tirePull = 0;
  s.blown = false;
  s.burn = 0;
  if (s.damage >= 1) s.damage = 0.5;
  s.seize = 0;
  s.overrev = 0;
  /** @type {VehicleState & { grace?: number }} */ (s).grace = 3;
}

/** A whole car again. @param {VehicleState} s */
export function mendBody(s) {
  Object.assign(s, freshDamage());
  s.hop = null;
}
