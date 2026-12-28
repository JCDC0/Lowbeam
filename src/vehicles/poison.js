/**
 * Oil poison (0.62.0, Jc, after ULTRAKILL: power is paid for with a harm that builds up and fades). A weak turbo, a weak nitrous system and HEAT DUMP
 * push oil through the engine: it drips from the exhaust, burns with black smoke and eats the hull until it is gone. Pure, no three.js.
 */

/**
 * `fade` is how much of a full load is gone a second while nothing adds to it, `hurt` the hull a full load takes a second, `floor` the hull it leaves,
 * `bottle` the load of a whole bottle of nitrous at low and at high revs and `revs` the shares of the redline between which it climbs (Jc: only near the redline is it heavy), and `clean` what is left of that by the levels of the garage's bottle and the nitrous items together.
 */
export const POISON = { fade: 0.055, hurt: 0.014, floor: 0.1, bottle: [0.06, 1.2], revs: [0.82, 0.95], clean: [1, 0.7, 0.45, 0.2, 0] };

/** OIL BURNER (Jc): the engine drinks the smoke. `wear` is the engine health a full load takes a second, `worst` the damage it stops at. */
export const BURNER = { wear: 0.022, worst: 0.75 };

/** @param {any} s vehicle state @param {number} load */
export function addPoison(s, load) {
  if (load > 0 && !s.totaled) s.poison = Math.min(1, (s.poison ?? 0) + load);
}

/**
 * One step: what the nitrous adds, what fades, what it costs the hull. It never ends the car by itself.
 * @param {any} s vehicle state @param {number} dt @param {number} [leak] load a second from the weapons @param {number} [revs] the engine's, as a share of its redline
 * @returns {number} how hard oil drips from the exhaust now, 0 to 1
 */
export function stepPoison(s, dt, leak = 0, revs = 1) {
  const run = s.run;
  const half = !!(run?.flame?.half && s.blast);
  const bottle = s.tune?.bottle ?? 8;
  // The garage's three levels last 9.5, 11 and 13 s instead of 8; n2oClean may be fractional.
  const lv = Math.min(4, Math.max(0, Math.round((bottle - 8) / 1.6) + (run?.n2oClean ?? 0)));
  const lo = Math.floor(lv);
  const clean = POISON.clean[lo] + (POISON.clean[Math.min(4, lo + 1)] - POISON.clean[lo]) * (lv - lo);
  const [low, high] = POISON.bottle;
  const hot = Math.min(1, Math.max(0, (revs - POISON.revs[0]) / (POISON.revs[1] - POISON.revs[0])));
  const nitrous = s.n2oOn ? ((low + (high - low) * hot) / (bottle * (run?.n2oTime ?? 1))) * (half ? 0.5 : 1) * clean : 0;
  const more = nitrous + leak;
  if (more > 0) addPoison(s, more * dt);
  else s.poison = Math.max(0, (s.poison ?? 0) - POISON.fade * dt);
  // With OIL BURNER it is the engine that pays, and only while it pulls.
  const drinks = run?.burn && s.poison > 0.02 && !s.totaled && !s.blown;
  s.smoke = drinks && (s.throttle ?? 1) > 0.3 ? run.burn * s.poison : 0;
  if (s.smoke > 0) s.damage = Math.max(s.damage ?? 0, Math.min(BURNER.worst, (s.damage ?? 0) + BURNER.wear * s.poison * dt));
  if (!drinks && s.poison > 0 && !s.totaled && s.hull > POISON.floor) s.hull = Math.max(POISON.floor, s.hull - POISON.hurt * s.poison * dt);
  return Math.min(1, more / 0.05);
}
