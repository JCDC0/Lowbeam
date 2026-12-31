/**
 * What too much does to an engine (0.86.0, Jc; oil poison before). Nitrous near the redline, a weak turbo and HEAT DUMP strain it. A short burst is
 * forgiven; one that goes on wears the engine for good. And a battered car smokes and loses oil, by how battered it is. Pure, no three.js.
 */

import { MAJOR } from './thermal.js';

/**
 * `fade` is how much strain is gone a second while nothing adds to it, `free` what the engine bears, `wear` the damage a second at full strain and `worst`
 * where it stops. `bottle` is the strain of a whole bottle of nitrous at low and at high revs, `revs` the shares of the redline between which it climbs,
 * and `clean` what is left of that by the levels of the garage's bottle and the nitrous items together.
 */
export const STRAIN = { fade: 0.1, free: 0.55, wear: 0.075, worst: 0.9, bottle: [0.06, 1.2], revs: [0.82, 0.95], clean: [1, 0.7, 0.45, 0.2, 0] };

/** Below this much of its hull a car smokes and leaks (Jc). */
export const LEAKS = 0.75;

/** How badly it smokes and leaks, 0 to 1. @param {{ hull: number }} s */
export const leaking = (s) => Math.min(1, Math.max(0, (LEAKS - s.hull) / LEAKS));

/**
 * How badly hurt a car is, 0 to 1: nothing until its engine or its hull is half gone, then plain to see at once. It steams over the engine and the exhaust
 * coughs oil (0.96.8, Jc).
 * @param {{ damage: number, hull: number }} s
 */
export function ailing(s) {
  const worst = Math.max(s.damage, 1 - s.hull);
  return worst < MAJOR ? 0 : Math.min(1, 0.35 + (0.65 * (worst - MAJOR)) / (1 - MAJOR));
}

/** OIL BURNER (Jc): the engine burns that oil for power. `wear` is what a wreck's worth of it costs the engine a second, `worst` where it stops. */
export const BURNER = { wear: 0.022, worst: 0.75 };

/** @param {any} s vehicle state @param {number} load */
export function addStrain(s, load) {
  if (load > 0 && !s.totaled) s.strain = Math.min(1, (s.strain ?? 0) + load);
}

/**
 * One step: what strains the engine, what fades, what it costs.
 * @param {any} s vehicle state @param {number} dt @param {number} [leak] strain a second from the weapons @param {number} [revs] the engine's, as a share of its redline
 * @returns {number} how hard a weak turbo spits oil from the exhaust now, 0 to 1
 */
export function stepStrain(s, dt, leak = 0, revs = 1) {
  const { run } = s;
  const bottle = s.tune?.bottle ?? 8;
  // The garage's three levels last 9.5, 11 and 13 s instead of 8; n2oClean may be fractional.
  const lv = Math.min(4, Math.max(0, Math.round((bottle - 8) / 1.6) + (run?.n2oClean ?? 0)));
  const lo = Math.floor(lv);
  const clean = STRAIN.clean[lo] + (STRAIN.clean[Math.min(4, lo + 1)] - STRAIN.clean[lo]) * (lv - lo);
  const [low, high] = STRAIN.bottle;
  const hot = Math.min(1, Math.max(0, (revs - STRAIN.revs[0]) / (STRAIN.revs[1] - STRAIN.revs[0])));
  const half = run?.flame?.half && s.blast ? 0.5 : 1;
  const more = (s.n2oOn ? ((low + (high - low) * hot) / (bottle * (run?.n2oTime ?? 1))) * half * clean : 0) + leak;
  if (more > 0) addStrain(s, more * dt);
  else s.strain = Math.max(0, (s.strain ?? 0) - STRAIN.fade * dt);
  const wear = (/** @type {number} */ by, /** @type {number} */ worst) => {
    if (s.damage < worst) s.damage = Math.min(worst, s.damage + by * dt);
  };
  const over = Math.max(0, s.strain - STRAIN.free) / (1 - STRAIN.free);
  if (over > 0 && more > 0 && !s.totaled) wear(STRAIN.wear * over, STRAIN.worst);
  const oil = leaking(s);
  s.smoke = run?.burn && oil > 0 && !s.totaled && (s.throttle ?? 1) > 0.3 ? run.burn * oil : 0;
  if (s.smoke > 0) wear(BURNER.wear * oil, BURNER.worst);
  return Math.min(1, leak / 0.05);
}
