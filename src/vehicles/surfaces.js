import { smoothstep } from '../core/mathx.js';

/**
 * Surface properties for the tire model.
 * mu: grip multiplier. peak: slip angle (rad) of peak lateral force. shape: how much
 * grip falls away past the peak (higher slides more). roll: rolling resistance factor.
 * loose: true when the car's `looseGrip` applies (gravel tires vs slicks).
 * slipPeak, slipEnd, slide: the drive wheels' slip ratio (spin speed over road speed)
 * up to which they keep full traction, the ratio at which they are fully spinning, and
 * the fraction of traction left once they are.
 */
export const SURFACES = {
  asphalt: { mu: 1.38, peak: 0.1, shape: 1.3, roll: 1.0, loose: false, slipPeak: 0.12, slipEnd: 0.45, slide: 0.92, wetGrip: 0.85 },
  concrete: { mu: 1.34, peak: 0.1, shape: 1.3, roll: 1.0, loose: false, slipPeak: 0.12, slipEnd: 0.45, slide: 0.92, wetGrip: 0.85 },
  wood: { mu: 1.18, peak: 0.11, shape: 1.35, roll: 1.2, loose: false, slipPeak: 0.13, slipEnd: 0.5, slide: 0.9, wetGrip: 0.68 },
  stone: { mu: 1.2, peak: 0.11, shape: 1.35, roll: 1.4, loose: false, slipPeak: 0.13, slipEnd: 0.5, slide: 0.9, wetGrip: 0.72 },
  gravel: { mu: 0.7, peak: 0.17, shape: 1.45, roll: 1.8, loose: true, slipPeak: 0.22, slipEnd: 0.7, slide: 0.9, wetGrip: 1.0 },
  dirt: { mu: 0.64, peak: 0.18, shape: 1.45, roll: 2.4, loose: true, slipPeak: 0.22, slipEnd: 0.7, slide: 0.9, wetGrip: 1.0 },
  grass: { mu: 0.55, peak: 0.16, shape: 1.5, roll: 3.5, loose: true, slipPeak: 0.25, slipEnd: 0.7, slide: 0.88, wetGrip: 1.0 },
  sand: { mu: 0.5, peak: 0.2, shape: 1.5, roll: 6, loose: true, slipPeak: 0.3, slipEnd: 0.8, slide: 0.88, wetGrip: 1.0 },
  rock: { mu: 0.75, peak: 0.12, shape: 1.4, roll: 2.0, loose: true, slipPeak: 0.2, slipEnd: 0.6, slide: 0.88, wetGrip: 1.0 },
  ford: { mu: 0.55, peak: 0.2, shape: 1.55, roll: 9, loose: true, slipPeak: 0.28, slipEnd: 0.78, slide: 0.85, wetGrip: 1.0 },
  riverbed: { mu: 0.62, peak: 0.2, shape: 1.55, roll: 3, loose: true, slipPeak: 0.28, slipEnd: 0.78, slide: 0.85, wetGrip: 1.0 },
  water: { mu: 0.35, peak: 0.2, shape: 1.6, roll: 14, loose: true, slipPeak: 0.3, slipEnd: 0.8, slide: 0.8, wetGrip: 1.0 },
};

/** Meters of planks between two knocks of the wheels. */
const PLANKS = 1.6;
/** Depth of one stone stair tread, meters. */
export const STEP_TREAD = 0.9;

/** How many knocks a car hears on planks on its way from `from` to `to`, meters driven. @param {number} from @param {number} to */
export const plankKnocks = (from, to) => Math.floor(to / PLANKS) - Math.floor(from / PLANKS);

/** How many knocks a car hears on stone steps on its way from `from` to `to`, meters driven. @param {number} from @param {number} to */
export const stepKnocks = (from, to) => Math.floor(to / STEP_TREAD) - Math.floor(from / STEP_TREAD);

/**
 * Surface properties for the tire model, scaled by wetness on tarmac.
 * @param {string} name
 * @param {number} [wet] 0 dry to 1 a storm
 */
export function surface(name, wet = 0) {
  const base = SURFACES[name] || SURFACES.grass;
  if (!wet || !base.wetGrip || base.wetGrip === 1) return base;
  const factor = 1 - (1 - base.wetGrip) * wet;
  return { ...base, mu: base.mu * factor };
}

/**
 * Grip multiplier for a surface at a given road wetness (0 dry to 1 a storm).
 * @param {typeof SURFACES.asphalt} surf
 * @param {number} [wet]
 */
export function wetFactor(surf, wet = 0) {
  return 1 - (1 - (surf.wetGrip ?? 1)) * wet;
}

/**
 * Fraction of the drive traction that survives a slip ratio: 1 up to `slipPeak`, then
 * easing down to `slide`.
 * @param {number} kappa @param {typeof SURFACES.asphalt} surf
 */
export function slipFactor(kappa, surf) {
  return 1 - (1 - surf.slide) * smoothstep(surf.slipPeak, surf.slipEnd, kappa);
}
