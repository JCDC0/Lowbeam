/**
 * Keeps the player's car on its road while the map is open and the world goes on slowly under it: pure pursuit of a point
 * ahead on the road, at the speed the car had, slower for a bend or for a car in front. Pure: no three.js, no DOM.
 */

import { clamp, wrapAngle } from '../core/mathx.js';

/** Side grip a bend is taken with and the braking counted on before it (m/s2). */
const BEND_GRIP = 5.5;
const BRAKING = 5;
/** How near the edge of the road the car may stay, meters. */
const EDGE = 1.6;

/** Meters between the looks ahead along the road. */
const STRIDE = 10;

/** @typedef {{ road: any, s: number }} RoadSpot */

/**
 * @param {{ x: number, z: number, yaw: number, vx: number, vz: number, speed: number }} s
 * @param {import('./specs.js').CarSpec} spec
 * @param {RoadSpot | null} spot the road under the car
 * @param {{ speed: number, left: number | null }} keep the speed to hold (m/s) and how far left of the road's middle, taken from the car on the first call
 * @param {{ x: number, z: number, vx: number, vz: number }[]} [others]
 * @returns {import('./physics.js').DriveInput}
 */
export function holdRoad(s, spec, spot, keep, others = []) {
  const out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false, nitrous: false };
  const fx = Math.sin(s.yaw);
  const fz = Math.cos(s.yaw);
  const v = s.vx * fx + s.vz * fz;
  if (v < 2 && keep.speed < 2) return out;
  if (!spot) {
    out.brake = v > 3 ? 0.5 : 0;
    return out;
  }
  const { path } = spot.road;
  const at = (/** @type {number} */ q) => path.sample(path.closed ? path.wrapS(q) : clamp(q, 0, path.length));
  const here = { ...at(spot.s) };
  const dir = here.tx * fx + here.tz * fz >= 0 ? 1 : -1;
  const hw = spot.road.hwAt(spot.s);
  const room = Math.max(0, hw - EDGE);
  if (keep.left === null) keep.left = ((s.x - here.x) * here.tz - (s.z - here.z) * here.tx) * dir;
  const d = clamp(keep.left, -room, room) * dir;

  const look = 4 + 0.36 * v;
  const p = at(spot.s + dir * look);
  const ax = p.x + p.tz * d - s.x;
  const az = p.z - p.tx * d - s.z;
  const off = wrapAngle(Math.atan2(ax, az) - s.yaw);
  const angle = Math.atan((2 * spec.wheelbase * Math.sin(off)) / Math.max(3, Math.hypot(ax, az)));
  const lock = spec.steer.max / (1 + v / spec.steer.falloff);
  out.steer = clamp(-angle / lock, -1, 1);

  let want = keep.speed;
  const reach = (v * v) / (2 * BRAKING) + 20;
  let before = Math.atan2(here.tx, here.tz);
  for (let q = 0; q <= reach; q += STRIDE) {
    const t = at(spot.s + dir * q);
    const yaw = Math.atan2(t.tx, t.tz);
    const bend = Math.abs(wrapAngle(yaw - before)) / STRIDE;
    before = yaw;
    if (bend > 1e-4) want = Math.min(want, Math.sqrt(BEND_GRIP / bend + 2 * BRAKING * Math.max(0, q - STRIDE)));
    // Who is in the way is asked along the road, round its bends, not along the car's nose.
    for (const o of others) {
      const ox = o.x - t.x;
      const oz = o.z - t.z;
      const along = (ox * t.tx + oz * t.tz) * dir;
      if (Math.abs(along) > STRIDE / 2 || q + along < 3 || Math.abs(ox * t.tz - oz * t.tx - d) > 2.3) continue;
      const theirs = (o.vx * t.tx + o.vz * t.tz) * dir;
      if (theirs < -2) continue;
      want = Math.min(want, Math.max(0, theirs) + Math.sqrt(2 * BRAKING * Math.max(0, q + along - 11)));
    }
  }
  const left = path.closed ? Infinity : (dir > 0 ? path.length - spot.s : spot.s);
  want = Math.min(want, Math.sqrt(2 * BRAKING * Math.max(0, left - 15)));
  if (v > want + 1) out.brake = clamp((v - want) * 0.35, 0.15, 1);
  else if (v < want) out.throttle = clamp((want - v) * 0.4 + 0.25, 0, 1);
  // The foot brake at rest selects reverse, so the last of it is the hand brake's.
  if (v < 3) {
    out.brake = 0;
    out.handbrake = want < 1 ? 1 : 0;
  }
  return out;
}
