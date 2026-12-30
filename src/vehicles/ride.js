/**
 * How a car's body rides on its wheels: heave, pitch and roll as three sprung, underdamped motions, pushed
 * by the acceleration, the road and hits. Pure: the player's car (`physics.js`) and the traffic
 * (`traffic/render.js`) both use it, so nothing slides along as if glued to the road.
 */

/** @typedef {{ y: number, vy: number, pitch: number, vp: number, roll: number, vr: number }} Ride */

/** Undamped frequency (rad/s) and damping ratio of the body on its springs. */
const HEAVE = { w: 11, z: 0.3 };
const TILT = { w: 10, z: 0.32 };
/** How far the springs let the body go, meters and radians. */
export const TRAVEL = { y: 0.11, pitch: 0.1, roll: 0.13 };
/** Radians the body tilts per m/s^2, nose down under braking and out of a bend. */
const LEAN = { pitch: 0.0085, roll: 0.0105 };
/** Meters the body sinks per g of extra load. */
const SINK = 0.055;

/** @returns {Ride} */
export const createRide = () => ({ y: 0, vy: 0, pitch: 0, vp: 0, roll: 0, vr: 0 });

/** The road's own roughness under a wheel: a few waves over the ground, about -1 to 1. @param {number} x @param {number} z */
export function roughness(x, z) {
  return (Math.sin(x * 1.31 + z * 0.77) + Math.sin(x * 0.43 - z * 1.93 + 1.7) + Math.sin(x * 2.9 + z * 2.3 + 0.6) * 0.6) / 2.6;
}

/** Height of the bumps a tire feels on each kind of surface, meters. */
export const BUMPS = { smooth: 0.0035, planks: 0.009, steps: 0.011, loose: 0.016 };

const bound = (r, key, v, max) => {
  if (Math.abs(r[key]) > max) {
    r[key] = Math.sign(r[key]) * max;
    if (r[v] * r[key] > 0) r[v] *= -0.25;
  }
};

/**
 * Advances the springs.
 * @param {Ride} r @param {number} aLong @param {number} aLat m/s^2, positive forward and to the left
 * @param {number} press the load on the wheels, 1 at rest, 0 in the air
 * @param {number} bump the road under the car, meters @param {number} dt
 */
export function stepRide(r, aLong, aLat, press, bump, dt) {
  // Short steps keep the springs steady at a low frame rate.
  const n = Math.max(1, Math.ceil(dt * 120));
  const h = dt / n;
  const ty = SINK * (1 - press) + bump;
  const tp = Math.max(-0.07, Math.min(0.07, -aLong * LEAN.pitch));
  const tr = Math.max(-0.1, Math.min(0.1, aLat * LEAN.roll));
  for (let i = 0; i < n; i++) {
    r.vy += (HEAVE.w * HEAVE.w * (ty - r.y) - 2 * HEAVE.z * HEAVE.w * r.vy) * h;
    r.y += r.vy * h;
    r.vp += (TILT.w * TILT.w * (tp - r.pitch) - 2 * TILT.z * TILT.w * r.vp) * h;
    r.pitch += r.vp * h;
    r.vr += (TILT.w * TILT.w * (tr - r.roll) - 2 * TILT.z * TILT.w * r.vr) * h;
    r.roll += r.vr * h;
    bound(r, 'y', 'vy', TRAVEL.y);
    bound(r, 'pitch', 'vp', TRAVEL.pitch);
    bound(r, 'roll', 'vr', TRAVEL.roll);
  }
}

/**
 * A hit rocks the body on its springs: `dF` and `dL` are the change in speed forward and to the left, m/s.
 * @param {Ride} r @param {number} dF @param {number} dL
 */
export function rockRide(r, dF, dL) {
  r.vp += Math.max(-1.6, Math.min(1.6, -dF * 0.14));
  r.vr += Math.max(-2, Math.min(2, dL * 0.18));
  r.vy += Math.min(1.1, Math.hypot(dF, dL) * 0.07);
}
