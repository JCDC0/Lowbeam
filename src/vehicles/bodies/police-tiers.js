/**
 * Tier upgrade accessories for the five base police units from heat 6 to 10 (P38-1, Part E):
 * - Tier 1 (heat 6-7): reinforced push bar
 * - Tier 2 (heat 8-9): push bar + twin roof pods
 * - Tier 3 (heat 10): push bar + roof pods + glowing red stripe
 * Pure: returns `ModelData` (same format as `fleet.js`), no three.js or DOM.
 * Local frame: +Z forward, +X left, Y up, origin on the ground at the center of the car.
 */

import { Faces, toModel } from './fleet.js';

/**
 * Parametric fit dimensions for each base police unit body.
 * @typedef {{
 *   halfZ: number,
 *   hw: number,
 *   noseLo: number,
 *   noseHi: number,
 *   barW: number,
 *   roofY: number,
 *   podX0: number,
 *   podX1: number,
 *   podZ0: number,
 *   podZ1: number,
 *   stripeX: number,
 *   stripeY: number,
 *   stripeZ0: number,
 *   stripeZ1: number,
 * }} TierFitSpec
 */

/** Exact body attachment measurements matching `fleet.js` and `models.js` hero meshes. @type {Record<string, TierFitSpec>} */
export const TIER_SPECS = {
  police: {
    halfZ: 2.35, hw: 0.91, noseLo: 0.24, noseHi: 0.78, barW: 0.68,
    roofY: 1.43, podX0: 0.28, podX1: 0.48, podZ0: -0.78, podZ1: -0.44,
    stripeX: 0.925, stripeY: 0.64, stripeZ0: -1.68, stripeZ1: 1.66,
  },
  'police-fast': {
    halfZ: 2.18, hw: 0.87, noseLo: 0.24, noseHi: 0.76, barW: 0.64,
    roofY: 1.41, podX0: 0.28, podX1: 0.46, podZ0: -0.66, podZ1: -0.32,
    stripeX: 0.885, stripeY: 0.62, stripeZ0: -1.56, stripeZ1: 1.54,
  },
  'police-heavy': {
    halfZ: 2.45, hw: 1.0, noseLo: 0.36, noseHi: 1.04, barW: 0.78,
    roofY: 1.81, podX0: 0.32, podX1: 0.54, podZ0: -1.42, podZ1: -0.96,
    stripeX: 1.02, stripeY: 0.86, stripeZ0: -1.86, stripeZ1: 1.84,
  },
  'police-muscle': {
    halfZ: 2.48, hw: 0.95, noseLo: 0.26, noseHi: 0.86, barW: 0.72,
    roofY: 1.32, podX0: 0.28, podX1: 0.46, podZ0: -0.74, podZ1: -0.42,
    stripeX: 0.965, stripeY: 0.65, stripeZ0: -1.82, stripeZ1: 1.8,
  },
  'police-int': {
    halfZ: 2.3, hw: 0.97, noseLo: 0.24, noseHi: 0.66, barW: 0.72,
    roofY: 1.3, podX0: 0.28, podX1: 0.46, podZ0: -0.74, podZ1: -0.42,
    stripeX: 0.985, stripeY: 0.6, stripeZ0: -1.72, stripeZ1: 1.7,
  },
};

const TIER_COLORS = {
  trim: 0x1a1c22,
  steel: 0x4b535e,
  chrome: 0xb8bec6,
  sign: 0xff2430,
};

/**
 * Builds the combined accessory model for a base police kind at `tier` (1, 2 or 3).
 * Returns null for tier 0 or non-tiered kinds.
 * @param {string} kindId
 * @param {number} tier
 * @returns {ReturnType<typeof toModel> | null}
 */
export function tierAccessoryModel(kindId, tier) {
  const s = TIER_SPECS[kindId];
  const t = Math.floor(tier);
  if (!s || t < 1) return null;
  const f = new Faces(s.halfZ + 0.16, s.roofY + 0.2);

  // Tier 1+: heavy push bar with twin uprights, dual crossbars, angled wing guards and skid plate.
  const z0 = s.halfZ + 0.02;
  const z1 = s.halfZ + 0.14;
  const yMid = s.noseLo + (s.noseHi - s.noseLo) * 0.42;
  const yTop = s.noseHi;
  f.box('trim', [0.27, s.noseLo, z0 - 0.04], [0.35, yTop + 0.03, z1], 0.014);
  f.box('steel', [-0.001, s.noseLo + 0.02, z0], [s.barW, s.noseLo + 0.11, z1 - 0.01], 0.012);
  f.box('trim', [-0.001, yMid - 0.03, z0 + 0.01], [s.barW + 0.04, yMid + 0.035, z1 + 0.01], 0.012);
  f.box('steel', [-0.001, yTop - 0.05, z0 + 0.01], [s.barW - 0.02, yTop + 0.02, z1 + 0.01], 0.012);
  f.box('trim', [s.barW - 0.05, yMid - 0.04, z0 - 0.1], [s.barW + 0.04, yTop - 0.02, z1 - 0.02], 0.014);

  // Tier 2+: twin armored roof countermeasure pods flanking the rear roof line.
  if (t >= 2) {
    const py0 = s.roofY - 0.02;
    const py1 = s.roofY + 0.11;
    const pMidZ = (s.podZ0 + s.podZ1) * 0.5;
    const pMidX = (s.podX0 + s.podX1) * 0.5;
    f.box('trim', [s.podX0, py0, s.podZ0], [s.podX1, py0 + 0.055, s.podZ1], 0.012);
    f.box('steel', [s.podX0 + 0.02, py0 + 0.045, s.podZ0 + 0.03], [s.podX1 - 0.02, py1, s.podZ1 - 0.02], 0.018);
    f.box('chrome', [pMidX - 0.025, py1 - 0.01, pMidZ - 0.025], [pMidX + 0.025, py1 + 0.055, pMidZ + 0.025], 0.008);
  }

  // Tier 3: glowing red emissive flank stripes and push-bar brow strip.
  if (t >= 3) {
    f.box('sign', [s.stripeX - 0.012, s.stripeY - 0.026, s.stripeZ0], [s.stripeX + 0.016, s.stripeY + 0.026, s.stripeZ1], 0.005);
    f.box('sign', [-0.001, yTop - 0.025, z1 - 0.005], [s.barW - 0.04, yTop + 0.015, z1 + 0.022], 0.005);
  }

  return toModel(`${kindId}-t${Math.min(3, t)}`, f.parts, TIER_COLORS);
}
