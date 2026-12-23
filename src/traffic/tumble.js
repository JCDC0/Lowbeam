/**
 * What a hard hit does to a car besides pushing it along: it hops, rolls and pitches in the air, and comes
 * down on its wheels, or, wrecked, on its side or its roof. Pure. The sim keeps the motion over the ground;
 * this is only the height and the tilt on top of it (`Agent.hop`), so what the traffic does stays as it was.
 */

/** @typedef {{ h: number, vy: number, roll: number, vr: number, pitch: number, vp: number, rest: number, done: boolean }} Hop */

const G = 9.81;
/** Closing speed a car starts to leave the road at, and the fastest it is thrown up, m/s. */
export const HOP_HIT = 6;
export const HOP_MAX = 6.5;
/** The hit a wreck can go over at, m/s. */
export const ROLL_HIT = 12;
const TURN = Math.PI / 2;
/** The fastest it pitches, rad/s. */
const PITCH = 0.5;

/**
 * Throws a car up.
 * @param {{ hop?: Hop | null, kind: { mass: number, height: number }, mode: string, id: number }} a
 * @param {number} hit closing speed, m/s @param {number} other the mass that hit it
 * @param {number} side which way it goes over: the change of its speed to its left, m/s
 * @param {number} along the same forward
 * @param {boolean} [flies] whether it may leave the ground and go over; else it only rocks
 */
export function launch(a, hit, other, side, along, flies = true) {
  const share = Math.min(1.5, (2 * other) / (other + a.kind.mass));
  const power = (hit - HOP_HIT) * share;
  if (power <= 0 || !flies) return;
  const vy = Math.min(HOP_MAX, 0.9 + power * 0.26);
  const o = a.hop || { h: 0, vy: 0, roll: 0, vr: 0, pitch: 0, vp: 0, rest: 0, done: false };
  o.vy = Math.max(o.vy, vy);
  o.done = false;
  const over = a.mode === 'wreck' && hit > ROLL_HIT;
  // Hit square on, a wreck still goes over one way or the other: by its id, so a run repeats.
  const dir = Math.abs(side) > 0.8 ? -Math.sign(side) : a.id % 2 ? 1 : -1;
  const spin = Math.min(over ? 9 : 1.6, (over ? 2.4 : 0.3) + Math.abs(side) * (over ? 0.55 : 0.12));
  // A bus or a loaded truck rocks and does not go over.
  o.vr += dir * spin * Math.min(1, 1900 / a.kind.mass) ** (over ? 1.5 : 1);
  o.vr = Math.max(-9, Math.min(9, o.vr));
  o.vp = Math.max(-PITCH, Math.min(PITCH, o.vp - along * 0.05));
  a.hop = o;
}

/**
 * One step of a car in the air, or settling. Gone (`a.hop = null`) once it stands on its wheels again.
 * @param {{ hop?: Hop | null, mode: string }} a @param {number} dt
 */
export function stepHop(a, dt) {
  const o = a.hop;
  if (!o || o.done) return;
  o.vy -= G * dt;
  o.h += o.vy * dt;
  o.roll += o.vr * dt;
  o.pitch += o.vp * dt;
  if (o.h > 0) return;
  o.h = 0;
  const wreck = a.mode === 'wreck';
  if (o.vy < -1.4) {
    o.vy *= wreck ? -0.32 : -0.24;
    o.vr *= 0.62;
    o.vp *= 0.4;
  } else o.vy = 0;
  // On the ground the tilt falls to the nearest side a car can lie on; one still driving, to its wheels.
  o.rest = wreck ? Math.round(o.roll / TURN) * TURN : Math.round(o.roll / (4 * TURN)) * 4 * TURN;
  const k = 1 - Math.exp(-dt * 7);
  if (!wreck || Math.abs(o.vr) < 2.2) {
    o.vr *= Math.exp(-dt * 6);
    o.roll += (o.rest - o.roll) * k;
  } else o.vr *= Math.exp(-dt * 1.2);
  o.vp *= Math.exp(-dt * 8);
  o.pitch += (0 - o.pitch) * k;
  if (o.vy === 0 && Math.abs(o.roll - o.rest) < 0.01 && Math.abs(o.vr) < 0.1 && Math.abs(o.pitch) < 0.01) {
    o.roll = o.rest;
    o.pitch = 0;
    o.vr = o.vp = 0;
    if (Math.abs(Math.cos(o.rest) - 1) < 1e-6) a.hop = null;
    else o.done = true;
  }
}

/**
 * Bumped back onto its wheels: from the angle it lies at over to the nearest upright, with a small hop. True once it stands.
 * @param {{ hop?: Hop | null }} a @param {number} from the roll it lay at @param {number} u 0 to 1
 */
export function rightCar(a, from, u) {
  if (u >= 1 || !a.hop) {
    a.hop = null;
    return true;
  }
  const to = Math.round(from / (4 * TURN)) * 4 * TURN;
  const k = u * u * (3 - 2 * u);
  a.hop.roll = from + (to - from) * k;
  a.hop.h = 0.35 * Math.sin(Math.PI * u);
  a.hop.pitch = 0;
  a.hop.vr = a.hop.vp = a.hop.vy = 0;
  // Held: `stepHop` leaves it alone.
  a.hop.done = true;
  return false;
}

/**
 * How far a rolled car's origin (on the ground between its wheels) stands off the road and to its left, so that its
 * lowest corner touches the ground at any angle.
 * @param {number} roll @param {number} width @param {number} height @param {{ x: number, y: number }} out
 * @param {number} [pitch] @param {number} [length]
 */
export function rolledOffset(roll, width, height, out, pitch = 0, length = 0) {
  const reach = Math.abs(Math.cos(roll)) * (height / 2) + Math.abs(Math.sin(roll)) * (width / 2);
  out.x = Math.sin(roll) * (height / 2);
  out.y = reach - Math.cos(roll) * (height / 2) + Math.abs(Math.sin(pitch)) * length * 0.4;
  return out;
}
