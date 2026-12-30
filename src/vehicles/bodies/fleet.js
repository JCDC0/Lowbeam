/**
 * The bodies of the everyday cars and the patrol cars, drawn from a line of numbers each (`FLEET`): one
 * smooth shell with cut wheel arches, a cabin with pillars and windows, lamps that follow the corners,
 * a grille, bumpers, door lines and spoked wheels. The kei truck and the tanker are built piece by piece (`TRUCKS`). Pure: `fleetBody(id)` returns the same data as a
 * model file (`assets/models/*.json`), which `modelGeometry` in `traffic/bodies.js` draws.
 *
 * Frame: +z the front, +x the car's left, y up, the origin on the ground at the middle of the car.
 * Only the left half is written down; every face goes in with its mirror image.
 *
 * The shell is a ring of columns round half the car, from the middle of the nose along the side to the
 * middle of the tail. A column stands on the car's plan (`plan`), and its rows step in from there by
 * the profile of the nose, the side or the tail (`OFFSET`), blended round the corners.
 */

import { HEAVY } from './heavy.js';
import { POLICE_BODIES } from './police.js';
import { TALA_BODIES } from './tala.js';

/**
 * @typedef {{
 *   L: number, W: number, H: number, axles: [number, number], r: number, sill?: number,
 *   nose: number, hood: number, deck: number, tail: number, cabin: [number, number, number, number],
 *   roofW: number, corner?: [number, number], pillars: number[], doors: number[], tire?: number,
 *   lamps: 'slim' | 'round' | 'square' | 'tall' | 'popup', tails: 'block' | 'wide' | 'tall' | 'round',
 *   grille: [number, number], skirt?: boolean, spokes?: number, extra?: string[], bed?: [number, number], rim?: number
 * }} FleetSpec
 * `axles` are the front and rear axle's z; `nose`, `hood`, `deck` and `tail` the height of the body's top
 * line at the nose, the windshield's foot, the rear screen's foot and the tail; `cabin` the z of the rear
 * screen's foot, the roof's back and front, and the windshield's foot; `corner` how round the plan's front
 * and rear corners are; `pillars` where the pillars between the side windows stand (0 rear to 1 front) and
 * `doors` the z of the door lines; `grille` its half width and height; `extra` the fittings (each `has` below).
 */

const SEDAN = { sill: 0.2, corner: /** @type {[number, number]} */ ([0.34, 0.3]), skirt: true, spokes: 5 };

/** @type {Record<string, FleetSpec>} */
export const FLEET = {
  sedan: { ...SEDAN, L: 4.55, W: 1.78, H: 1.42, axles: [1.38, -1.3], r: 0.315, nose: 0.68, hood: 0.92, deck: 1.0, tail: 0.96, cabin: [-1.62, -0.86, 0.3, 1.08], roofW: 0.57, pillars: [0.2, 0.53], doors: [0.86, -0.1, -0.98], lamps: 'slim', tails: 'block', grille: [0.34, 0.11] },
  exec: { ...SEDAN, L: 4.95, W: 1.83, H: 1.45, axles: [1.55, -1.38], r: 0.335, nose: 0.74, hood: 0.96, deck: 1.03, tail: 0.98, cabin: [-1.72, -0.95, 0.34, 1.12], roofW: 0.59, pillars: [0.2, 0.53], doors: [0.92, -0.08, -1.06], lamps: 'slim', tails: 'wide', grille: [0.4, 0.2], spokes: 10, extra: ['chrome'] },
  taxi: { ...SEDAN, L: 4.6, W: 1.76, H: 1.44, axles: [1.42, -1.3], r: 0.31, nose: 0.78, hood: 0.94, deck: 1.0, tail: 0.98, cabin: [-1.52, -1.0, 0.42, 1.02], roofW: 0.6, corner: [0.2, 0.18], pillars: [0.18, 0.52], doors: [0.86, -0.12, -1.02], lamps: 'square', tails: 'block', grille: [0.42, 0.13], extra: ['chrome', 'taxi'] },
  coupe: { ...SEDAN, L: 4.5, W: 1.8, H: 1.32, axles: [1.36, -1.24], r: 0.33, nose: 0.62, hood: 0.86, deck: 0.97, tail: 0.95, cabin: [-1.6, -0.62, 0.12, 1.0], roofW: 0.54, pillars: [0.3], doors: [0.78, -0.56], lamps: 'slim', tails: 'round', grille: [0.3, 0.09], extra: ['lip', 'pipes'] },
  hatch: { ...SEDAN, L: 3.95, W: 1.7, H: 1.45, axles: [1.24, -1.26], r: 0.305, nose: 0.68, hood: 0.94, deck: 1.0, tail: 0.94, cabin: [-1.76, -1.42, 0.26, 1.02], roofW: 0.57, corner: [0.34, 0.16], pillars: [0.2, 0.55], doors: [0.76, -0.16, -0.98], lamps: 'tall', tails: 'tall', grille: [0.3, 0.08], extra: ['spoiler'] },
  wagon: { ...SEDAN, L: 4.7, W: 1.78, H: 1.5, axles: [1.42, -1.33], r: 0.315, nose: 0.69, hood: 0.94, deck: 1.0, tail: 0.95, cabin: [-2.12, -1.72, 0.3, 1.08], roofW: 0.58, corner: [0.34, 0.16], pillars: [0.33, 0.62], doors: [0.86, -0.1, -1.0], lamps: 'slim', tails: 'tall', grille: [0.34, 0.11], extra: ['rails'] },
  kei: { ...SEDAN, L: 3.4, W: 1.48, H: 1.62, axles: [1.2, -1.2], r: 0.275, nose: 0.76, hood: 0.98, deck: 1.0, tail: 0.95, cabin: [-1.53, -1.36, 0.5, 1.04], roofW: 0.56, corner: [0.24, 0.13], pillars: [0.24, 0.57], doors: [0.76, -0.12, -0.92], tire: 0.155, lamps: 'tall', tails: 'tall', grille: [0.24, 0.07] },
  keivan: { ...SEDAN, L: 3.4, W: 1.48, H: 1.9, axles: [1.12, -1.18], r: 0.275, sill: 0.24, nose: 0.92, hood: 1.04, deck: 1.05, tail: 1.0, cabin: [-1.55, -1.46, 0.92, 1.3], roofW: 0.6, corner: [0.2, 0.11], pillars: [0.36, 0.66], doors: [0.72, -0.2, -1.1], tire: 0.155, lamps: 'tall', tails: 'tall', grille: [0.26, 0.06] },
  minivan: { ...SEDAN, L: 4.8, W: 1.8, H: 1.78, axles: [1.5, -1.35], r: 0.32, sill: 0.22, nose: 0.76, hood: 1.02, deck: 1.05, tail: 1.0, cabin: [-2.2, -2.0, 0.66, 1.5], roofW: 0.64, corner: [0.36, 0.15], pillars: [0.3, 0.6], doors: [1.0, 0.0, -1.06], lamps: 'tall', tails: 'tall', grille: [0.38, 0.14], extra: ['chrome'] },
  van: { ...SEDAN, L: 4.9, W: 1.85, H: 2.0, axles: [1.55, -1.45], r: 0.33, sill: 0.25, nose: 0.88, hood: 1.1, deck: 1.12, tail: 1.05, cabin: [-2.26, -2.2, 1.0, 1.72], roofW: 0.76, corner: [0.28, 0.12], pillars: [0.68], doors: [1.2, 0.2, -1.05], lamps: 'tall', tails: 'tall', grille: [0.4, 0.1], extra: ['panel'] },
  suv: { ...SEDAN, L: 4.7, W: 1.9, H: 1.75, axles: [1.42, -1.34], r: 0.375, sill: 0.34, nose: 0.94, hood: 1.12, deck: 1.16, tail: 1.1, cabin: [-2.08, -1.78, 0.36, 0.98], roofW: 0.64, corner: [0.26, 0.15], pillars: [0.27, 0.58], doors: [0.82, -0.1, -0.98], tire: 0.24, lamps: 'square', tails: 'tall', grille: [0.42, 0.17], extra: ['rails', 'cladding', 'chrome'] },
  offroad: { ...SEDAN, L: 4.4, W: 1.84, H: 1.8, axles: [1.38, -1.28], r: 0.4, sill: 0.42, nose: 1.0, hood: 1.12, deck: 1.16, tail: 1.13, cabin: [-1.98, -1.88, 0.3, 0.72], roofW: 0.7, corner: [0.14, 0.12], pillars: [0.3, 0.6], doors: [0.72, -0.16, -0.94], tire: 0.26, lamps: 'round', tails: 'block', grille: [0.4, 0.14], extra: ['cladding', 'spare'] },
  pickup: { ...SEDAN, L: 5.2, W: 1.9, H: 1.8, axles: [1.68, -1.5], r: 0.4, sill: 0.4, nose: 0.98, hood: 1.14, deck: 1.16, tail: 1.13, cabin: [-0.72, -0.56, 0.62, 1.16], roofW: 0.64, corner: [0.22, 0.12], pillars: [0.4], doors: [0.96, 0.02, -0.76], tire: 0.26, lamps: 'square', tails: 'tall', grille: [0.44, 0.18], extra: ['cladding', 'chrome'], bed: [-2.42, -0.86] },
  limo: { ...SEDAN, L: 6.2, W: 1.86, H: 1.45, axles: [2.16, -2.0], r: 0.335, nose: 0.76, hood: 0.97, deck: 1.03, tail: 0.98, cabin: [-2.34, -1.6, 0.98, 1.74], roofW: 0.6, pillars: [0.14, 0.4, 0.7], doors: [1.54, 0.6, -0.8, -1.7], lamps: 'square', tails: 'wide', grille: [0.36, 0.2], spokes: 10, extra: ['chrome'] },
  police: { ...SEDAN, L: 4.7, W: 1.82, H: 1.44, axles: [1.45, -1.36], r: 0.33, nose: 0.74, hood: 0.95, deck: 1.02, tail: 0.98, cabin: [-1.62, -0.96, 0.36, 1.08], roofW: 0.59, corner: [0.26, 0.24], pillars: [0.19, 0.53], doors: [0.88, -0.1, -1.02], lamps: 'square', tails: 'block', grille: [0.4, 0.13], extra: ['livery', 'bar', 'pushbar'] },
  'police-heavy': { ...SEDAN, L: 4.9, W: 2.0, H: 1.82, axles: [1.52, -1.42], r: 0.4, sill: 0.38, nose: 1.02, hood: 1.18, deck: 1.22, tail: 1.17, cabin: [-2.16, -1.9, 0.42, 0.98], roofW: 0.68, corner: [0.2, 0.14], pillars: [0.27, 0.58], doors: [0.84, -0.12, -1.02], tire: 0.28, lamps: 'square', tails: 'tall', grille: [0.46, 0.2], extra: ['livery', 'bar', 'pushbar', 'cladding'] },
};

const RACER = { sill: 0.15, corner: /** @type {[number, number]} */ ([0.36, 0.28]), skirt: true, tire: 0.25 };

/** The street racers, on the lengths and widths of `racers.js`: low, wide at the arches, winged. @type {Record<string, FleetSpec>} */
const RACERS = {
  'rv-kei': { ...RACER, L: 3.3, W: 1.475, H: 1.2, axles: [1.06, -1.18], r: 0.27, nose: 0.6, hood: 0.8, deck: 0.88, tail: 0.86, cabin: [-1.24, -0.72, 0.1, 0.72], roofW: 0.5, corner: [0.26, 0.2], tire: 0.185, pillars: [0.3], doors: [0.56, -0.5], lamps: 'round', tails: 'round', grille: [0.2, 0.07], extra: ['lip'], rim: 0xe8e8e6 },
  'rv-rotary': { ...RACER, L: 4.28, W: 1.76, H: 1.23, axles: [1.27, -1.16], r: 0.32, nose: 0.52, hood: 0.8, deck: 0.92, tail: 0.88, cabin: [-1.62, -0.6, 0.04, 0.92], roofW: 0.5, pillars: [0.36], doors: [0.7, -0.52], lamps: 'popup', tails: 'round', grille: [0.36, 0.12], extra: ['wing', 'flares', 'pipes'], rim: 0xc9a227 },
  'rv-hothatch': { ...RACER, L: 4, W: 1.7, H: 1.37, axles: [1.28, -1.3], r: 0.315, nose: 0.66, hood: 0.88, deck: 0.96, tail: 0.92, cabin: [-1.78, -1.36, 0.2, 0.98], roofW: 0.55, corner: [0.32, 0.17], pillars: [0.32], doors: [0.74, -0.42], lamps: 'square', tails: 'tall', grille: [0.36, 0.13], extra: ['spoiler', 'flares', 'pipes'], rim: 0xf0f0ee },
  'rv-boxer': { ...RACER, L: 4.5, W: 1.77, H: 1.42, axles: [1.34, -1.29], r: 0.325, nose: 0.68, hood: 0.9, deck: 0.99, tail: 0.96, cabin: [-1.56, -0.84, 0.3, 1.04], roofW: 0.56, pillars: [0.2, 0.53], doors: [0.84, -0.1, -0.96], lamps: 'slim', tails: 'block', grille: [0.36, 0.14], extra: ['wing', 'scoop', 'flares', 'pipes'], rim: 0xc9a227, spokes: 6 },
  'rv-v8drift': { ...RACER, L: 4.78, W: 1.92, H: 1.36, axles: [1.44, -1.3], r: 0.35, nose: 0.74, hood: 0.92, deck: 1.0, tail: 0.98, cabin: [-1.72, -0.72, 0.08, 0.86], roofW: 0.56, corner: [0.22, 0.2], pillars: [0.32], doors: [0.64, -0.62], lamps: 'round', tails: 'wide', grille: [0.46, 0.13], extra: ['scoop', 'lip', 'flares', 'pipes', 'stripes'], rim: 0x2a2a2e },
  'rv-wedge': { ...RACER, L: 4.4, W: 1.86, H: 1.16, axles: [1.32, -1.23], r: 0.325, nose: 0.54, hood: 0.8, deck: 0.94, tail: 0.88, cabin: [-1.5, -0.3, 0.12, 1.12], roofW: 0.5, corner: [0.24, 0.16], pillars: [0.42], doors: [0.76, -0.36], lamps: 'popup', tails: 'wide', grille: [0.3, 0.06], extra: ['wing', 'flares', 'pipes'], rim: 0x9a9ea6 },
  'rv-hardtop': { ...RACER, L: 4.4, W: 1.66, H: 1.36, axles: [1.32, -1.25], r: 0.31, nose: 0.76, hood: 0.88, deck: 0.93, tail: 0.92, cabin: [-1.6, -0.74, 0.14, 0.82], roofW: 0.54, corner: [0.16, 0.16], tire: 0.22, pillars: [0.36], doors: [0.62, -0.56], lamps: 'round', tails: 'round', grille: [0.42, 0.12], extra: ['chrome', 'flares', 'lip'], rim: 0x4a4c52 },
  'rv-roadster': { ...RACER, L: 3.4, W: 1.4, H: 1.12, axles: [1.14, -1.14], r: 0.27, nose: 0.56, hood: 0.76, deck: 0.84, tail: 0.82, cabin: [-1.0, -0.5, 0.06, 0.66], roofW: 0.46, corner: [0.26, 0.2], tire: 0.18, pillars: [0.2], doors: [0.52, -0.46], lamps: 'round', tails: 'round', grille: [0.16, 0.06], extra: ['lip'], rim: 0xe8e8e6 },
  'rv-wide': { ...RACER, L: 4.6, W: 1.95, H: 1.33, axles: [1.38, -1.29], r: 0.34, nose: 0.66, hood: 0.87, deck: 0.98, tail: 0.96, cabin: [-1.62, -0.7, 0.18, 1.0], roofW: 0.55, tire: 0.29, pillars: [0.3], doors: [0.78, -0.56], lamps: 'slim', tails: 'round', grille: [0.4, 0.16], extra: ['wing', 'flares', 'pipes', 'scoop'], rim: 0x2a2a2e, spokes: 6 },
  'rv-hyper': { ...RACER, L: 4.65, W: 2.04, H: 1.13, axles: [1.42, -1.28], r: 0.345, nose: 0.48, hood: 0.74, deck: 0.9, tail: 0.86, cabin: [-1.62, -0.28, 0.24, 1.3], roofW: 0.5, tire: 0.3, corner: [0.42, 0.3], pillars: [0.44], doors: [0.94, -0.22], lamps: 'slim', tails: 'wide', grille: [0.24, 0.05], extra: ['wing', 'flares', 'pipes'], rim: 0x2a2a2e, spokes: 10 },
  'rv-sakura': { ...RACER, L: 4.45, W: 1.7, H: 1.28, axles: [1.32, -1.21], r: 0.32, nose: 0.62, hood: 0.84, deck: 0.93, tail: 0.91, cabin: [-1.56, -0.66, 0.1, 0.94], roofW: 0.52, pillars: [0.32], doors: [0.72, -0.54], lamps: 'slim', tails: 'block', grille: [0.32, 0.09], extra: ['wing', 'flares', 'pipes'], rim: 0xe8e8e6 },
  'rv-vip': { ...RACER, L: 4.95, W: 1.82, H: 1.38, axles: [1.52, -1.4], r: 0.35, sill: 0.13, nose: 0.7, hood: 0.92, deck: 0.99, tail: 0.95, cabin: [-1.74, -0.96, 0.34, 1.14], roofW: 0.57, pillars: [0.2, 0.53], doors: [0.92, -0.08, -1.08], lamps: 'slim', tails: 'wide', grille: [0.42, 0.2], extra: ['chrome', 'lip', 'pipes'], rim: 0xc8ccd2, spokes: 12 },
};
Object.assign(FLEET, RACERS);

/** What chases from heat 7 on: RAIJIN, KAGE and SHOGUN (P38-1, Part E). @type {Record<string, FleetSpec>} */
const PURSUERS = {
  'police-gt': { ...RACER, L: 4.8, W: 2.02, H: 1.24, axles: [1.46, -1.34], r: 0.35, nose: 0.58, hood: 0.8, deck: 0.93, tail: 0.92, cabin: [-1.7, -0.5, 0.2, 1.16], roofW: 0.52, tire: 0.31, corner: [0.3, 0.2], pillars: [0.38], doors: [0.86, -0.42], lamps: 'slim', tails: 'wide', grille: [0.44, 0.12], extra: ['livery', 'bars', 'wing', 'flares', 'pipes', 'scoop', 'pushbar'], rim: 0xc8ccd2, spokes: 6 },
  'police-stealth': { ...RACER, L: 4.6, W: 2.0, H: 1.07, axles: [1.4, -1.28], r: 0.345, sill: 0.13, nose: 0.42, hood: 0.7, deck: 0.92, tail: 0.88, cabin: [-1.56, -0.2, 0.18, 1.34], roofW: 0.44, tire: 0.32, corner: [0.14, 0.1], pillars: [0.46], doors: [0.92, -0.24], lamps: 'popup', tails: 'wide', grille: [0.2, 0.04], extra: ['flares', 'pipes', 'lip', 'undercover'], rim: 0x17181b, spokes: 12 },
  'police-shogun': { ...RACER, L: 4.9, W: 2.06, H: 1.26, axles: [1.5, -1.36], r: 0.365, nose: 0.62, hood: 0.84, deck: 0.98, tail: 0.95, cabin: [-1.66, -0.56, 0.16, 1.1], roofW: 0.52, tire: 0.33, corner: [0.2, 0.16], pillars: [0.36], doors: [0.84, -0.5], lamps: 'slim', tails: 'wide', grille: [0.5, 0.18], extra: ['livery', 'bar', 'wing', 'flares', 'pipes', 'scoop', 'pushbar', 'chrome', 'stripes'], rim: 0xc9a227, spokes: 5 },
};
Object.assign(FLEET, PURSUERS);

const COLORS = {
  paint: 0xf5f5f5, accent: 0x14161c, glass: 0x1a2430, trim: 0x1f1f24, under: 0x0d0d0f, chrome: 0xb4b8be, lamp: 0xfff9d6,
  tail: 0xd0141a, signal: 0xe08a28, plate: 0xccd0d6, tire: 0x141416, rim: 0x9a9ea6, sign: 0xffe9a0, 'lens-l': 0xd01818, 'lens-r': 0x1840e0,
};

/** Where the rows stand between the sill (0) and the top line (1), and how far in from the plan, meters. */
const ROWS = [0, 0.13, 0.36, 0.58, 0.76, 0.92, 1];
const OFFSET = {
  nose: [0.1, 0.02, 0, 0.012, 0.05, 0.075, 0.13],
  side: [0.06, 0.022, 0, 0, 0.014, 0.036, 0.075],
  tail: [0.09, 0.02, 0, 0.008, 0.03, 0.04, 0.08],
};
const ARCH_GAP = 0.055;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * A smooth curve through knots that never overshoots them (Fritsch and Carlson).
 * @param {[number, number][]} pts by rising first value
 */
function curve(pts) {
  const n = pts.length;
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (/** @type {number} */ x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0];
    const t = (x - pts[i][0]) / h;
    return (1 + 2 * t) * (1 - t) ** 2 * pts[i][1] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * pts[i + 1][1] + t * t * (t - 1) * h * m[i + 1];
  };
}

/** @typedef {[number, number, number]} P3 */

/** Collects faces by part, each with its mirror image. */
class Faces {
  /** @param {number} half half the car's length @param {number} height */
  constructor(half, height) {
    this.half = half;
    this.mid = height * 0.4;
    /** @type {Record<string, number[]>} */
    this.parts = {};
  }

  /** @param {string} key @param {P3} a @param {P3} b @param {P3} c @param {P3} [out] away from the middle of the car by default */
  tri(key, a, b, c, out) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-12) return;
    const o = out || [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3 - this.mid, (a[2] + b[2] + c[2]) / 3 - clamp((a[2] + b[2] + c[2]) / 3, -this.half + 0.9, this.half - 0.9)];
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) [b, c] = [c, b];
    const list = (this.parts[key] ??= []);
    list.push(...a, ...b, ...c, -a[0], a[1], a[2], -c[0], c[1], c[2], -b[0], b[1], b[2]);
  }

  /** @param {string} key @param {P3} a @param {P3} b @param {P3} c @param {P3} d @param {P3} [out] */
  quad(key, a, b, c, d, out) {
    this.tri(key, a, b, c, out);
    this.tri(key, a, c, d, out);
  }

  /** A box, its edges taken off at `bevel`. @param {string} key @param {P3} lo @param {P3} hi @param {number} [bevel] */
  box(key, lo, hi, bevel = 0.012) {
    // A box that begins at the middle of the car runs past it, or its edge and its mirror image's leave a groove.
    if (lo[0] < 0) lo = [-bevel - 0.001, lo[1], lo[2]];
    const c = lo.map((v, i) => (v + hi[i]) / 2);
    const h = lo.map((v, i) => (hi[i] - v) / 2);
    const put = (pts) => {
      const q = pts.map((p) => /** @type {P3} */ (p.map((s, i) => c[i] + s)));
      const o = /** @type {P3} */ ([0, 1, 2].map((i) => q.reduce((s, p) => s + p[i], 0) / q.length - c[i]));
      this.tri(key, q[0], q[1], q[2], o);
      if (q[3]) this.tri(key, q[0], q[2], q[3], o);
    };
    const e = Math.min(bevel, ...h.map((v) => v * 0.9));
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const k = (i + 2) % 3;
      const at = (vi, vj, vk) => { const p = [0, 0, 0]; p[i] = vi; p[j] = vj; p[k] = vk; return p; };
      for (const s of [1, -1]) {
        put([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(s * h[i], a * (h[j] - e), b * (h[k] - e))));
        for (const t of [1, -1]) {
          put([at(s * h[i], t * (h[j] - e), -(h[k] - e)), at(s * h[i], t * (h[j] - e), h[k] - e), at(s * (h[i] - e), t * h[j], h[k] - e), at(s * (h[i] - e), t * h[j], -(h[k] - e))]);
        }
      }
    }
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
      put([[sx * h[0], sy * (h[1] - e), sz * (h[2] - e)], [sx * (h[0] - e), sy * h[1], sz * (h[2] - e)], [sx * (h[0] - e), sy * (h[1] - e), sz * h[2]]]);
    }
  }
}

/**
 * A road wheel on the car's left, its spokes standing in a dark dish.
 * @param {Faces} f @param {number} x its middle @param {number} z @param {number} r @param {number} width @param {number} spokes
 */
export function spokedWheel(f, x, z, r, width, spokes) {
  const n = 22;
  const h = width / 2;
  const ring = (dx, rad) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return /** @type {P3} */ ([x + dx, r + Math.sin(a) * rad, z + Math.cos(a) * rad]);
  });
  const rim = r * 0.69;
  const rings = [['tire', ring(-h, r * 0.9)], ['tire', ring(-h + 0.03, r)], ['tire', ring(h - 0.03, r)], ['tire', ring(h, r * 0.92)], ['tire', ring(h - 0.004, rim)], ['rim', ring(h - 0.012, rim * 0.93)], ['under', ring(h - 0.075, rim * 0.9)]];
  for (let k = 1; k < rings.length; k++) {
    const a = /** @type {P3[]} */ (rings[k - 1][1]);
    const b = /** @type {P3[]} */ (rings[k][1]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const m = [b[i][1] - r, b[i][2] - z];
      f.quad(/** @type {string} */ (rings[k][0]), a[i], b[i], b[j], a[j], k >= 6 ? [0.3, -m[0], -m[1]] : k >= 3 ? [1, m[0] * 0.5, m[1] * 0.5] : [k === 1 ? -0.4 : 0, m[0], m[1]]);
    }
  }
  const dish = /** @type {P3[]} */ (rings[6][1]);
  for (let i = 0; i < n; i++) f.tri('under', [x + h - 0.075, r, z], dish[i], dish[(i + 1) % n], [1, 0, 0]);
  const at = (rad, a, dx) => /** @type {P3} */ ([x + dx, r + Math.sin(a) * rad, z + Math.cos(a) * rad]);
  const w = spokes > 7 ? 0.09 : 0.17;
  for (let i = 0; i < spokes; i++) {
    const a = ((i + 0.25) / spokes) * Math.PI * 2;
    const [p, q] = [at(rim * 0.2, a - w * 1.6, h - 0.022), at(rim * 0.2, a + w * 1.6, h - 0.022)];
    const [s, t] = [at(rim * 0.95, a + w * 0.75, h - 0.016), at(rim * 0.95, a - w * 0.75, h - 0.016)];
    f.quad('rim', p, q, s, t, [1, 0, 0]);
    const back = (/** @type {P3} */ v) => /** @type {P3} */ ([x + h - 0.07, v[1], v[2]]);
    const side = [Math.cos(a), -Math.sin(a)];
    f.quad('rim', q, s, back(s), back(q), [0, side[0], side[1]]);
    f.quad('rim', p, t, back(t), back(p), [0, -side[0], -side[1]]);
  }
  for (let i = 0; i < 10; i++) f.tri('chrome', [x + h - 0.012, r, z], at(rim * 0.24, (i / 10) * Math.PI * 2, h - 0.02), at(rim * 0.24, ((i + 1) / 10) * Math.PI * 2, h - 0.02), [1, 0, 0]);
}

/**
 * The body of a kind, as a model.
 * @param {string} id @returns {{ name: string, size: number[], materials: { name: string, color: number, tex: string, emissive: boolean }[], groups: { material: number, start: number, count: number }[], position: number[], normal: number[], uv: number[], colliders: any[], lights: any[] } | null}
 */
export function fleetBody(id) {
  const made = TRUCKS[id] ?? HEAVY[id] ?? TALA_BODIES[id] ?? POLICE_BODIES[id];
  if (made) return made();
  const s = FLEET[id];
  if (!s) return null;
  const has = (/** @type {string} */ k) => !!s.extra?.includes(k);
  const f = new Faces(s.L / 2, s.H);
  const hw = s.W / 2;
  const half = s.L / 2;
  const sill = s.sill ?? 0.2;
  const [rcF, rcR] = s.corner ?? [0.3, 0.3];
  const bow = [Math.min(0.12, rcF * 0.35), Math.min(0.06, rcR * 0.25)];
  const [zA, zB, zC, zD] = s.cabin;
  const zF = half - bow[0] - rcF;
  const zR = -half + bow[1] + rcR;
  const line = curve([[-half, s.tail], [Math.min(zR, zA) - 0.01, s.deck - 0.01], [zA, s.deck], [zD, s.hood], [lerp(zD, half, 0.62), lerp(s.nose, s.hood, 0.62)], [half, s.nose]]);
  // A low body's fenders rise over the wheels, so its line never dips onto a tire.
  const top = (/** @type {number} */ z) => Math.max(line(z), ...s.axles.map((a) => s.r * 2 + ARCH_GAP + 0.075 - 0.55 * (z - a) ** 2));
  const waist = (z) => hw * (1 - 0.045 * clamp((Math.abs(z) / half - 0.5) / 0.4, 0, 1) ** 2);

  // The plan: a point and its way out, by x across an end or by z along a side.
  const across = (/** @type {number} */ x, front) => {
    const rc = front ? rcF : rcR;
    const w = waist(front ? zF : zR);
    const dir = front ? 1 : -1;
    const a = Math.asin(clamp((x - (w - rc)) / rc, 0, 1));
    const z = dir * (half - bow[front ? 0 : 1] * Math.min(1, x / (w - rc)) ** 2 - rc * (1 - Math.cos(a)));
    return { x: Math.min(x, w), z, nx: Math.sin(a), nz: dir * Math.cos(a), k: Math.sin(a) ** 2, end: front ? OFFSET.nose : OFFSET.tail };
  };
  const along = (/** @type {number} */ z) => ({ x: waist(z), z, nx: 1, nz: 0, k: 1, end: OFFSET.side });
  const step = (/** @type {number[]} */ table, t) => {
    let i = 0;
    while (i < ROWS.length - 2 && t > ROWS[i + 1]) i++;
    return lerp(table[i], table[i + 1], clamp((t - ROWS[i]) / (ROWS[i + 1] - ROWS[i]), 0, 1));
  };
  /** A point of the shell at height y on a plan point, `lift` out of it. @returns {P3} */
  const skin = (c, y, lift = 0) => {
    const t = clamp((y - sill) / (top(c.z) - sill), 0, 1);
    const o = lerp(step(c.end, t), step(OFFSET.side, t), c.k) - lift;
    return [Math.max(0, c.x - c.nx * o), y, c.z - c.nz * o];
  };

  const R = s.r + ARCH_GAP;
  const reach = Math.sqrt(R * R - (s.r - sill) ** 2);
  const archAt = (z) => {
    const d = Math.min(...s.axles.map((a) => Math.abs(z - a)));
    // The arch's last column is rounded and must not count as inside it, or the sill jumps up there.
    return d < reach - 1e-3 ? s.r + Math.sqrt(R * R - d * d) : 0;
  };
  const archZ = s.axles.map((a) => [-1, -0.95, -0.82, -0.6, -0.32, 0, 0.32, 0.6, 0.82, 0.95, 1].map((u) => a + u * reach));
  const sides = [...new Set([zF, zR, zA, zD, ...archZ[0], ...archZ[1], ...s.doors, lerp(s.axles[0], s.axles[1], 0.5)].map((z) => +z.toFixed(4)))]
    .filter((z) => z <= zF + 1e-6 && z >= zR - 1e-6).sort((a, b) => b - a);
  const flat = (front) => { const w = waist(front ? zF : zR) - (front ? rcF : rcR); return [0, w * 0.35, w * 0.7, w]; };
  const turn = (front) => { const rc = front ? rcF : rcR; const w = waist(front ? zF : zR) - rc; return [0.18, 0.36, 0.54, 0.7, 0.85].map((u) => w + rc * Math.sin((u * Math.PI) / 2)); };
  const nose = [...flat(true), ...turn(true)].map((x) => across(x, true));
  const tail = [...flat(false), ...turn(false)].map((x) => across(x, false));
  const columns = [...nose, ...sides.map(along), ...tail.reverse()];
  const flare = has('flares') ? 0.045 : has('cladding') ? 0.018 : 0.006;
  const LIP = [0, 0.03, 0.06, 0.09, 0.12, 0.15, 0];
  const shell = columns.map((c) => ROWS.map((t, r) => {
    const y = lerp(sill, top(c.z), t);
    const arch = c.nx === 1 ? archAt(c.z) : 0;
    const p = skin(c, arch ? Math.min(top(c.z) - (6 - r) * 0.012, Math.max(y, arch + LIP[r])) : y);
    if (arch && r < (has('flares') ? 4 : 3)) p[0] = Math.max(p[0], c.x + flare);
    return p;
  }));
  const partOf = (r, c) => {
    if (r === 0 && s.skirt) return 'trim';
    if (has('cladding') && r === 1) return 'trim';
    if (has('livery') && r < 4) return 'accent';
    return 'paint';
  };
  for (let i = 1; i < shell.length; i++) {
    for (let r = 1; r < ROWS.length; r++) f.quad(partOf(r - 1, columns[i]), shell[i - 1][r - 1], shell[i][r - 1], shell[i][r], shell[i - 1][r]);
  }

  // The top: hood and deck, each line across at the same fractions as the columns of its end.
  const lid = (/** @type {typeof nose} */ end, zs, front) => {
    const first = end.map((c) => skin(c, top(c.z)));
    const edge = skin(along(front ? zF : zR), top(front ? zF : zR))[0];
    const share = [...first.map((p) => Math.min(1, p[0] / edge)), 1];
    const row = (z) => {
      const x = skin(along(z), top(z))[0];
      return share.map((u) => /** @type {P3} */ ([u * x, top(z) + 0.045 * (1 - u * u) * clamp((half - Math.abs(z)) / 0.7, 0, 1), z]));
    };
    const lines = [[...first, skin(along(front ? zF : zR), top(front ? zF : zR))], ...zs.map(row)];
    for (let i = 1; i < lines.length; i++) for (let j = 1; j < share.length; j++) f.quad('paint', lines[i - 1][j - 1], lines[i - 1][j], lines[i][j], lines[i][j - 1], [0, 1, 0]);
  };
  tail.reverse();
  lid(nose, [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => lerp(zF, zD, u)), true);
  if (s.bed) {
    // A pickup's bed: walls 8 cm thick round a dark floor.
    const [b0, b1] = s.bed;
    const inner = (z) => skin(along(clamp(z, zR, zF)), top(z))[0] - 0.05;
    const floor = 0.72;
    const lineIn = [b0, zR, lerp(b0, b1, 0.5), b1].map((z) => /** @type {P3} */ ([inner(z) - (z === b0 ? 0.06 : 0), top(z) + 0.01, z]));
    const ends = [skin(along(zR), top(zR)), skin(along(lerp(b0, b1, 0.5)), top(lerp(b0, b1, 0.5))), skin(along(b1), top(b1))];
    for (let i = 1; i < lineIn.length; i++) {
      f.quad('trim', lineIn[i - 1], lineIn[i], ends[i - 1], ends[Math.max(0, i - 2)], [0, 1, 0]);
      f.quad('under', lineIn[i - 1], lineIn[i], [lineIn[i][0], floor, lineIn[i][2]], [lineIn[i - 1][0], floor, lineIn[i - 1][2]], [-1, 0, 0]);
    }
    const back = tail.map((c) => skin(c, top(c.z)));
    for (let j = 1; j < back.length; j++) f.quad('trim', back[j - 1], back[j], [Math.min(back[j][0], lineIn[0][0]), top(b0) + 0.01, b0], [Math.min(back[j - 1][0], lineIn[0][0]), top(b0) + 0.01, b0], [0, 1, 0]);
    f.quad('trim', back[back.length - 1], ends[0], lineIn[1], lineIn[0], [0, 1, 0]);
    f.quad('under', [0, floor, b0], [lineIn[0][0], floor, b0], [lineIn[3][0], floor, b1], [0, floor, b1], [0, 1, 0]);
    f.quad('under', [0, floor, b0], [lineIn[0][0], floor, b0], lineIn[0], [0, lineIn[0][1], b0], [0, 0, 1]);
    f.quad('trim', [0, floor, b1], [lineIn[3][0], floor, b1], lineIn[3], [0, lineIn[3][1], b1], [0, 0, -1]);
    const cab = [b1, zA].map((z) => skin(along(z), top(z)));
    f.quad('paint', cab[0], cab[1], [0, cab[1][1], zA], [0, cab[0][1], b1], [0, 1, 0]);
  } else {
    lid(tail, [zR, lerp(zR, zA, 0.5), zA], false);
  }

  // The cabin: a side that leans in from the belt (v 0) to the roof's edge (v 1), rear (u 0) to front (u 1).
  const ledge = 0.02;
  const roof = curve([[0, s.H - 0.05], [0.45, s.H - 0.012], [1, s.H - 0.045]]);
  /** @returns {P3} */
  const wall = (u, v) => {
    const z0 = lerp(zA, zD, u);
    const x0 = skin(along(z0), top(z0))[0] - ledge;
    const narrow = 1 - 0.05 * (2 * u - 1) ** 2;
    const lean = v + 0.12 * v * (1 - v);
    return [lerp(x0, s.roofW * narrow, lean) + 0.058 * v * (1 - v) * 2, lerp(top(z0) + 0.008, roof(u) - 0.055, v), lerp(z0, lerp(zB, zC, u), v)];
  };
  const pillar = 0.055 / (zD - zA);
  const cuts = [0, 0.1, ...s.pillars.flatMap((p) => [p - pillar, p + pillar]), 0.925, 1];
  const us = cuts.flatMap((u, i) => (i && u - cuts[i - 1] > 0.18 ? [lerp(cuts[i - 1], u, 0.5), u] : [u]));
  const VS = [0, 0.05, 0.28, 0.52, 0.74, 0.9, 1];
  const window = (u) => {
    if (u < 0.1 || u > 0.925) return 'paint';
    if (s.pillars.some((p) => Math.abs(u - p) < pillar)) return 'trim';
    if (has('panel') && u < s.pillars[0]) return 'paint';
    return 'glass';
  };
  for (let i = 1; i < us.length; i++) {
    const key = window((us[i - 1] + us[i]) / 2);
    for (let j = 1; j < VS.length; j++) {
      const band = j === 1 ? (has('chrome') && key !== 'paint' ? 'chrome' : key === 'glass' ? 'trim' : key) : j === VS.length - 1 ? 'paint' : key;
      f.quad(band, wall(us[i - 1], VS[j - 1]), wall(us[i], VS[j - 1]), wall(us[i], VS[j]), wall(us[i - 1], VS[j]));
    }
    const z0 = lerp(zA, zD, us[i - 1]);
    const z1 = lerp(zA, zD, us[i]);
    f.quad('paint', skin(along(z0), top(z0)), skin(along(z1), top(z1)), wall(us[i], 0), wall(us[i - 1], 0), [0, 1, 0]);
  }
  // Windshield and rear screen, bowed out in the middle, with the pillars painted at their edges.
  for (const [u, bulge, dir] of [[1, 0.13, 1], [0, 0.075, -1]]) {
    const cols = [0, 0.24, 0.47, 0.68, 0.84, 0.92, 1];
    const at = (c, v) => {
      const e = wall(u, v);
      return /** @type {P3} */ ([e[0] * c, e[1] + (0.035 + 0.02 * v) * (1 - c * c) * (v > 0.02 ? 1 : 0.2), e[2] + dir * bulge * (1 - c * c) * (1 - 0.35 * v)]);
    };
    for (let i = 1; i < cols.length; i++) for (let j = 1; j < VS.length; j++) {
      const key = i === cols.length - 1 || j === VS.length - 1 ? 'paint' : j === 1 ? 'trim' : 'glass';
      f.quad(key, at(cols[i - 1], VS[j - 1]), at(cols[i], VS[j - 1]), at(cols[i], VS[j]), at(cols[i - 1], VS[j]), [0.1, 0.6, dir]);
    }
  }
  // The roof, rounded into its edges.
  const roofAt = (u, c) => {
    const e = wall(u, 1);
    const bend = (u === 1 ? 0.0845 : u === 0 ? -0.04875 : 0) * (1 - c * c);
    return /** @type {P3} */ ([e[0] * c, e[1] + 0.055 * (1 - c ** 4) + (u === 0 || u === 1 ? 0.055 * (1 - c * c) - 0.055 * (1 - c ** 4) : 0), e[2] + bend]);
  };
  const ru = [0, 0.07, 0.25, 0.5, 0.75, 0.93, 1];
  const rc = [0, 0.3, 0.55, 0.75, 0.9, 1];
  for (let i = 1; i < ru.length; i++) for (let j = 1; j < rc.length; j++) f.quad('paint', roofAt(ru[i - 1], rc[j - 1]), roofAt(ru[i], rc[j - 1]), roofAt(ru[i], rc[j]), roofAt(ru[i - 1], rc[j]), [0, 1, 0]);
  // The side's edge runs in steps of `us`; the roof's in steps of `ru`: a strip closes the hairline between them.
  for (let i = 1; i < us.length; i++) f.quad('paint', wall(us[i - 1], 1), wall(us[i], 1), [wall(us[i], 1)[0] - 0.05, wall(us[i], 1)[1] - 0.004, wall(us[i], 1)[2]], [wall(us[i - 1], 1)[0] - 0.05, wall(us[i - 1], 1)[1] - 0.004, wall(us[i - 1], 1)[2]], [0, 1, 0]);

  // Wells, floor and wheels.
  const tire = s.tire ?? 0.2;
  const wheelX = hw + flare - tire / 2 - 0.04;
  for (let a = 0; a < 2; a++) {
    const zs = archZ[a];
    const lip = zs.map((z) => { const c = along(z); return /** @type {P3} */ ([c.x + flare, z === zs[0] || z === zs[zs.length - 1] ? sill : archAt(z), z]); });
    const deep = (/** @type {P3} */ p) => /** @type {P3} */ ([wheelX - tire / 2 - 0.05, p[1], p[2]]);
    for (let i = 1; i < lip.length; i++) {
      f.quad('under', lip[i - 1], lip[i], deep(lip[i]), deep(lip[i - 1]), [0, s.r - lip[i][1], s.axles[a] - (lip[i][2] + lip[i - 1][2]) / 2]);
      f.tri('under', deep(lip[i - 1]), deep(lip[i]), [wheelX - tire / 2 - 0.05, sill, s.axles[a]], [1, 0, 0]);
    }
    spokedWheel(f, wheelX, s.axles[a], s.r, tire, s.spokes ?? 5);
  }
  const under = sill - 0.02;
  const spans = [[zF + rcF * 0.6, archZ[0][10], hw - 0.12], [archZ[0][10], archZ[0][0], wheelX - tire / 2 - 0.05], [archZ[0][0], archZ[1][10], hw - 0.08], [archZ[1][10], archZ[1][0], wheelX - tire / 2 - 0.05], [archZ[1][0], zR - rcR * 0.6, hw - 0.12]];
  for (const [z0, z1, x] of spans) f.quad('under', [0, under, z0], [x, under, z0], [x, under, z1], [0, under, z1], [0, -1, 0]);

  /** A patch on an end, from x0 to x1 and y0 to y1 (y1 may slant to `y1b` at x1), standing `lift` out. */
  const patch = (key, front, x0, x1, y0, y1, { lift = 0.008, y0b = y0, y1b = y1, nx = 4 } = {}) => {
    const w = waist(front ? zF : zR);
    const at = (u, v) => {
      const x = Math.min(lerp(x0, x1, u), w - 0.001);
      return skin(across(x, front), lerp(lerp(y0, y0b, u), lerp(y1, y1b, u), v), lift);
    };
    for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) f.quad(key, at(i / nx, j / 2), at((i + 1) / nx, j / 2), at((i + 1) / nx, (j + 1) / 2), at(i / nx, (j + 1) / 2), [x0 > 0.3 ? 0.4 : 0, 0.1, front ? 1 : -1]);
  };
  const disc = (key, front, x, y, r, lift) => {
    for (let i = 0; i < 14; i++) {
      const p = (a, q) => skin(across(x + Math.cos(a) * q, front), y + Math.sin(a) * q, lift);
      f.tri(key, p(0, 0), p((i / 14) * Math.PI * 2, r), p(((i + 1) / 14) * Math.PI * 2, r), [0, 0, front ? 1 : -1]);
    }
  };
  const nY = (t) => lerp(sill, s.nose, t);
  const tY = (t) => lerp(sill, s.tail, t);

  // The front: lamps in dark housings, the grille with its slats, the lower mouth, the plate.
  const [gw, gh] = s.grille;
  const gy = nY(0.8);
  patch('under', true, 0, gw, gy - gh / 2 - gh * 0.35, gy + gh / 2, { nx: 3 });
  for (let i = 0; i < 3; i++) patch(has('chrome') ? 'chrome' : 'trim', true, 0, gw * 0.97, gy - gh * 0.72 + (i * gh * 1.2) / 3 + 0.012, gy - gh * 0.72 + (i * gh * 1.2) / 3 + 0.026, { lift: 0.018, nx: 3 });
  if (has('chrome')) patch('chrome', true, 0, gw + 0.015, gy + gh / 2 - 0.004, gy + gh / 2 + 0.018, { lift: 0.016, nx: 3 });
  const lx0 = Math.max(gw + 0.05, hw - (s.lamps === 'slim' ? 0.42 : 0.36));
  const lx1 = hw - (rcF > 0.22 ? 0.02 : 0.05);
  if (s.lamps === 'popup') {
    // Pop-up lamps stand open on the hood; the bumper keeps its signals.
    const px = hw - 0.36;
    const pz = half - 0.44;
    const py = top(pz);
    f.box('paint', [px - 0.13, py - 0.05, pz - 0.18], [px + 0.13, py + 0.13, pz + 0.05], 0.02);
    f.box('lamp', [px - 0.11, py + 0.012, pz + 0.03], [px + 0.11, py + 0.112, pz + 0.062], 0.006);
    patch('signal', true, hw - 0.4, lx1, gy - 0.06, gy - 0.02, { nx: 5 });
  } else if (s.lamps === 'round') {
    disc('chrome', true, hw - 0.25, gy, 0.125, 0.014);
    disc('lamp', true, hw - 0.25, gy, 0.1, 0.024);
    patch('signal', true, hw - 0.3, hw - 0.18, gy - 0.23, gy - 0.18, { nx: 2 });
  } else {
    const tall = s.lamps === 'tall' ? 0.1 : s.lamps === 'square' ? 0.075 : 0.05;
    const rise = s.lamps === 'slim' ? 0.05 : s.lamps === 'tall' ? 0.07 : 0;
    patch('trim', true, lx0 - 0.02, lx1, gy - tall - 0.015, gy + tall * 0.75 + 0.012, { y0b: gy - tall + rise - 0.01, y1b: gy + tall * 0.75 + rise + 0.01, nx: 6 });
    patch('lamp', true, lx0, lx1 - 0.09, gy - tall, gy + tall * 0.75, { y0b: gy - tall + rise * 0.75, y1b: gy + tall * 0.75 + rise * 0.75, lift: 0.016, nx: 5 });
    patch('signal', true, lx1 - 0.075, lx1 - 0.015, gy - tall + rise * 0.8, gy + tall * 0.7 + rise * 0.8, { lift: 0.016, nx: 2 });
  }
  patch('under', true, 0, hw * 0.62, nY(0.12), nY(0.34), { y0b: nY(0.14), y1b: nY(0.3), nx: 4 });
  patch('under', true, hw * 0.7, hw * 0.86, nY(0.17), nY(0.3), { nx: 2 });
  disc('lamp', true, hw * 0.775, nY(0.235), 0.036, 0.02);
  patch('plate', true, 0, 0.17, nY(0.38), nY(0.38) + 0.15, { lift: 0.02, nx: 1 });

  // The back: lamps, plate in its recess, the dark lower valance, reflectors.
  const ty = tY(0.76);
  if (s.tails === 'tall') {
    patch('trim', false, hw - 0.2, hw - 0.025, tY(0.56), tY(0.985), { nx: 4 });
    patch('tail', false, hw - 0.185, hw - 0.035, tY(0.68), tY(0.97), { lift: 0.018, nx: 3 });
    patch('signal', false, hw - 0.185, hw - 0.035, tY(0.58), tY(0.66), { lift: 0.018, nx: 3 });
  } else if (s.tails === 'round') {
    patch('under', false, 0, hw - 0.06, ty - 0.1, ty + 0.1, { nx: 6 });
    for (const x of [hw - 0.22, hw - 0.44]) disc('tail', false, x, ty, 0.078, 0.02);
  } else {
    const x0 = s.tails === 'wide' ? 0.3 : hw - 0.42;
    patch('trim', false, x0 - 0.015, hw - 0.03, ty - 0.085, ty + 0.085, { nx: 6 });
    patch('tail', false, x0, hw - 0.12, ty - 0.02, ty + 0.072, { lift: 0.018, nx: 5 });
    patch('signal', false, x0, hw - 0.12, ty - 0.072, ty - 0.03, { lift: 0.018, nx: 5 });
  }
  patch('trim', false, 0, 0.24, ty - 0.1, ty + 0.075, { nx: 2, lift: s.tails === 'round' ? 0.014 : 0.008 });
  patch('plate', false, 0, 0.17, ty - 0.085, ty + 0.06, { lift: 0.022, nx: 1 });
  patch('under', false, 0, hw * 0.72, tY(0.02), tY(0.2), { nx: 4 });
  patch('tail', false, hw * 0.74, hw * 0.88, tY(0.3), tY(0.33), { nx: 2 });
  patch('under', false, 0, hw - 0.03, tY(0.46), tY(0.47), { nx: 7, lift: 0.005 });
  for (let i = 0; i < 2; i++) {
    if (i && !has('pipes')) break;
    const x = hw * (0.55 - i * 0.14);
    const y = tY(0.07);
    for (let k = 0; k < 10; k++) {
      const p = (a, z, r) => /** @type {P3} */ ([x + Math.cos(a) * r, y + Math.sin(a) * r, z]);
      const [a, b] = [(k / 10) * Math.PI * 2, ((k + 1) / 10) * Math.PI * 2];
      f.quad('chrome', p(a, -half + 0.2, 0.034), p(b, -half + 0.2, 0.034), p(b, -half + 0.01, 0.034), p(a, -half + 0.01, 0.034), [Math.cos(a), Math.sin(a), 0]);
      f.tri('under', [x, y, -half + 0.03], p(a, -half + 0.012, 0.03), p(b, -half + 0.012, 0.03), [0, 0, -1]);
    }
  }

  // The side: door lines down to the skirt, handles, a mirror.
  const onSide = (z, y, lift) => skin(along(z), y, lift);
  s.doors.forEach((z, i) => {
    const y1 = top(z) - 0.02;
    let y0 = lerp(sill, top(z), 0.14);
    const arch = archAt(z);
    if (arch) y0 = arch + 0.03;
    const n = 6;
    for (let k = 0; k < n; k++) {
      const [a, b] = [lerp(y0, y1, k / n), lerp(y0, y1, (k + 1) / n)];
      f.quad('under', onSide(z - 0.005, a, 0.004), onSide(z + 0.005, a, 0.004), onSide(z + 0.005, b, 0.004), onSide(z - 0.005, b, 0.004), [1, 0, 0]);
    }
    if (i === 0) return;
    const h = onSide(z + 0.17, lerp(sill, top(z), 0.83), 0);
    f.box(has('chrome') ? 'chrome' : 'trim', [h[0] - 0.01, h[1] - 0.012, h[2] - 0.075], [h[0] + 0.018, h[1] + 0.012, h[2] + 0.075], 0.006);
  });
  const m = wall(0.9, 0.12);
  f.box('trim', [m[0] - 0.02, m[1] - 0.012, m[2] - 0.03], [m[0] + 0.1, m[1] + 0.02, m[2] + 0.03], 0.008);
  f.box('paint', [m[0] + 0.07, m[1] - 0.03, m[2] - 0.05], [m[0] + 0.21, m[1] + 0.09, m[2] + 0.055], 0.028);
  f.quad('chrome', [m[0] + 0.09, m[1] - 0.012, m[2] - 0.053], [m[0] + 0.19, m[1] - 0.012, m[2] - 0.053], [m[0] + 0.19, m[1] + 0.072, m[2] - 0.053], [m[0] + 0.09, m[1] + 0.072, m[2] - 0.053], [0, 0, -1]);

  // Fittings.
  const roofY = s.H - 0.01;
  if (has('rails')) f.box('trim', [s.roofW - 0.06, roofY - 0.03, zB + 0.15], [s.roofW - 0.02, roofY + 0.035, zC - 0.15], 0.012);
  if (has('taxi')) f.box('sign', [-0.001, roofY, -0.16], [0.24, roofY + 0.13, 0.0], 0.02);
  if (has('spoiler')) f.box('paint', [-0.001, roofY - 0.075, zB - 0.17], [s.roofW - 0.05, roofY - 0.035, zB + 0.06], 0.014);
  if (has('lip')) f.box('paint', [-0.001, s.tail + 0.01, -half + 0.08], [hw - 0.2, s.tail + 0.05, -half + 0.2], 0.014);
  if (has('wing')) {
    const wy = Math.min(s.H + 0.02, s.tail + 0.34);
    f.box('trim', [hw * 0.5, s.tail - 0.02, -half + 0.16], [hw * 0.5 + 0.025, wy, -half + 0.3], 0.006);
    f.box('accent', [-0.001, wy - 0.008, -half + 0.03], [hw * 0.9, wy + 0.022, -half + 0.31], 0.01);
    f.box('accent', [hw * 0.9 - 0.02, wy - 0.1, -half + 0.01], [hw * 0.9 + 0.005, wy + 0.06, -half + 0.33], 0.008);
  }
  if (has('scoop')) {
    const z = lerp(zD, half, 0.34);
    f.box('paint', [-0.001, top(z), z - 0.3], [0.24, top(z) + 0.1, z + 0.12], 0.04);
    f.box('under', [-0.001, top(z) + 0.03, z + 0.1], [0.19, top(z) + 0.085, z + 0.128], 0.004);
  }
  if (has('stripes')) {
    const z0 = half - 0.35;
    for (let i = 0; i < 5; i++) {
      const at = (u, x) => { const z = lerp(z0, zD + 0.12, u); return /** @type {P3} */ ([x, top(z) + 0.045 * (1 - (x / hw) ** 2) * clamp((half - Math.abs(z)) / 0.7, 0, 1) + 0.006, z]); };
      f.quad('accent', at(i / 5, 0.3), at((i + 1) / 5, 0.3), at((i + 1) / 5, 0.48), at(i / 5, 0.48), [0, 1, 0]);
    }
  }
  if (has('spare')) {
    for (let k = 0; k < 18; k++) {
      const p = (a, z, r) => /** @type {P3} */ ([Math.cos(a) * r, 0.86 + Math.sin(a) * r, z]);
      const [a, b] = [(k / 18) * Math.PI - Math.PI / 2, ((k + 1) / 18) * Math.PI - Math.PI / 2];
      f.quad('tire', p(a, -half + 0.05, 0.33), p(b, -half + 0.05, 0.33), p(b, -half - 0.12, 0.33), p(a, -half - 0.12, 0.33), [Math.cos(a), Math.sin(a), 0]);
      f.quad('tire', p(a, -half - 0.12, 0.33), p(b, -half - 0.12, 0.33), p(b, -half - 0.14, 0.24), p(a, -half - 0.14, 0.24), [0, 0, -1]);
      f.tri('trim', [0, 0.86, -half - 0.15], p(a, -half - 0.14, 0.24), p(b, -half - 0.14, 0.24), [0, 0, -1]);
    }
  }
  if (has('pushbar')) {
    const z = half + 0.02;
    f.box('trim', [0.24, nY(0.1), z - 0.05], [0.3, nY(1.02), z + 0.05], 0.014);
    for (const t of [0.32, 0.98]) f.box('trim', [-0.001, nY(t) - 0.03, z - 0.01], [hw * 0.62, nY(t) + 0.03, z + 0.045], 0.014);
  }
  if (has('bar')) lightBar(f, s.H - 0.004, lerp(zB, zC, 0.56), 0.56);
  if (has('bars')) {
    lightBar(f, s.H - 0.004, lerp(zB, zC, 0.82), 0.54);
    lightBar(f, s.H - 0.004, lerp(zB, zC, 0.18), 0.54);
  }
  if (has('undercover')) {
    const both = f.parts;
    f.parts = {};
    f.box('lens', [0.08, nY(0.64), half - 0.09], [0.22, nY(0.84), half - 0.01], 0.008);
    const lens = f.parts.lens;
    f.parts = both;
    for (let i = 0; i < lens.length; i += 9) (f.parts[lens[i] + lens[i + 3] + lens[i + 6] > 0 ? 'lens-l' : 'lens-r'] ??= []).push(...lens.slice(i, i + 9));
  }

  return toModel(id, f.parts, s.rim === undefined ? {} : { rim: s.rim });
}

/**
 * A cab that sits over its front axle, as rounded rectangles one on the other, their corners joined up.
 * @typedef {{ y: number, w: number, front: number, back: number }} Level half its width, and the z of its front and its back
 * @param {Faces} f @param {Level[]} levels from the floor to the roof
 * @param {{ rc: number, belt: number, eaves: number, pillars: [number, number] }} o the corner's radius; the windows stand between the
 *   levels `belt` and `eaves`; `pillars` the shares of the side, from its front, where the side window begins and ends
 */
function cabOver(f, levels, { rc, belt, eaves, pillars }) {
  const outline = (/** @type {Level} */ l) => {
    const r = Math.min(rc, l.w * 0.5);
    const z = l.front - r;
    const arc = [0, 0.33, 0.67, 1].map((u) => /** @type {P3} */ ([l.w - r + Math.sin((u * Math.PI) / 2) * r, l.y, z + Math.cos((u * Math.PI) / 2) * r]));
    const bow = (/** @type {number} */ x) => /** @type {P3} */ ([x, l.y, l.front + 0.03 * (1 - (x / l.w) ** 2)]);
    const side = [...pillars, 1].map((u) => /** @type {P3} */ ([l.w, l.y, z + (l.back - z) * u]));
    return [bow(0), bow((l.w - r) * 0.55), ...arc, ...side, /** @type {P3} */ ([0, l.y, l.back])];
  };
  const rings = levels.map(outline);
  for (let i = 1; i < rings.length; i++) {
    const [lo, hi] = [rings[i - 1], rings[i]];
    for (let j = 1; j < lo.length; j++) {
      const glazed = i > belt && i <= eaves;
      const glass = glazed && (j <= 3 || j === 7);
      f.quad(glass ? 'glass' : glazed && j <= 6 && j > 3 ? 'trim' : 'paint', lo[j - 1], lo[j], hi[j], hi[j - 1], j === lo.length - 1 ? [0, 0, -1] : undefined);
    }
  }
  const top = rings[rings.length - 1];
  const { y, front, back } = levels[levels.length - 1];
  for (let j = 1; j < top.length; j++) f.tri('paint', [0, y + 0.015, (front + back) / 2], top[j - 1], top[j], [0, 1, 0]);
}

/** A tube along z, or up. @param {Faces} f @param {string} key @param {P3} a @param {P3} b @param {number} r @param {number} [n] */
function rod(f, key, a, b, r, n = 6) {
  const up = Math.abs(b[1] - a[1]) > Math.abs(b[2] - a[2]);
  const across = Math.abs(b[0] - a[0]) > Math.max(Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
  const at = (/** @type {P3} */ p, /** @type {number} */ i) => {
    const [c, s] = [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r];
    return /** @type {P3} */ (across ? [p[0], p[1] + c, p[2] + s] : up ? [p[0] + c, p[1], p[2] + s] : [p[0] + c, p[1] + s, p[2]]);
  };
  for (let i = 0; i < n; i++) {
    const m = at([0, 0, 0], i + 0.5);
    f.quad(key, at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), m);
  }
}

/** A mudguard over a wheel. @param {Faces} f @param {string} key @param {number} x0 @param {number} x1 @param {number} z @param {number} r @param {number} R @param {[number, number]} span of the arc, in half turns from the front */
function mudguard(f, key, x0, x1, z, r, R, span) {
  const at = (/** @type {number} */ x, /** @type {number} */ u, /** @type {number} */ q) => {
    const a = Math.PI * (span[0] + (span[1] - span[0]) * u);
    return /** @type {P3} */ ([x, r + Math.sin(a) * q, z + Math.cos(a) * q]);
  };
  const n = 9;
  for (let i = 0; i < n; i++) {
    const [u, v] = [i / n, (i + 1) / n];
    const out = at(0, (u + v) / 2, 1);
    const dir = /** @type {P3} */ ([0, out[1] - r, out[2] - z]);
    f.quad(key, at(x0, u, R), at(x1, u, R), at(x1, v, R), at(x0, v, R), dir);
    f.quad('under', at(x0, u, R - 0.025), at(x1, u, R - 0.025), at(x1, v, R - 0.025), at(x0, v, R - 0.025), [0, -dir[1], -dir[2]]);
    f.quad(key, at(x1, u, R - 0.04), at(x1, v, R - 0.04), at(x1, v, R), at(x1, u, R), [1, 0, 0]);
  }
}

/**
 * Cuts the opening over a wheel into what is drawn of a side wall at `x`, and puts a dark well behind it: call it after the wall and before the wheel.
 * @param {Faces} f @param {number} x @param {number} z @param {number} r of the wheel @param {number} y0 the wall's lower edge
 * @param {string} [lip] the part its rim is made of; none under a mudguard @param {number} [deep] how far in the well goes
 */
function wheelArch(f, x, z, r, y0, lip = '', deep = 0.34) {
  const n = 12;
  const R = r + 0.075;
  const low = Math.asin(Math.max(-1, Math.min(1, (y0 - r) / R)));
  const step = (Math.PI - 2 * low) / n;
  const flat = R * Math.cos(step / 2);
  for (const [key, list] of Object.entries(f.parts)) {
    /** @type {number[]} */
    const kept = [];
    for (let i = 0; i < list.length; i += 9) {
      const tri = [0, 3, 6].map((k) => list.slice(i + k, i + k + 3));
      let rest = tri.every((p) => Math.abs(p[0]) > x - 0.12) ? tri : [];
      /** @type {number[][][]} */
      const out = [];
      // The opening has flat edges: what lies beyond one stays, the rest goes on to the next.
      for (let e = 0; e < n && rest.length; e++) {
        const a = low + (e + 0.5) * step;
        const over = rest.map((p) => (p[2] - z) * Math.cos(a) + (p[1] - r) * Math.sin(a) - flat);
        /** @type {number[][][]} */
        const [within, beyond] = [[], []];
        rest.forEach((p, j) => {
          const k = (j + 1) % rest.length;
          (over[j] > 0 ? beyond : within).push(p);
          if (over[j] > 0 === over[k] > 0) return;
          const m = p.map((v, c) => v + ((rest[k][c] - v) * over[j]) / (over[j] - over[k]));
          within.push(m);
          beyond.push(m);
        });
        if (beyond.length > 2) out.push(beyond);
        rest = within;
      }
      if (rest.length < 3) kept.push(...list.slice(i, i + 9));
      else for (const p of out) for (let j = 2; j < p.length; j++) kept.push(...p[0], ...p[j - 1], ...p[j]);
    }
    f.parts[key] = kept;
  }
  const at = (/** @type {number} */ i, /** @type {number} */ q, /** @type {number} */ out) => /** @type {P3} */ ([x + out, r + Math.sin(low + step * i) * q, z + Math.cos(low + step * i) * q]);
  for (let i = 0; i < n; i++) {
    const m = at(i + 0.5, 1, 0);
    f.tri('under', [x - deep, Math.max(y0, r), z], at(i, R, -deep), at(i + 1, R, -deep), [1, 0, 0]);
    f.quad('under', at(i, R, 0), at(i + 1, R, 0), at(i + 1, R, -deep), at(i, R, -deep), [0, r - m[1], z - m[2]]);
    // Its ends would hang below the skirt, which is set in.
    if (!lip || i === 0 || i === n - 1) continue;
    f.quad(lip, at(i, R, 0), at(i + 1, R, 0), at(i + 1, R + 0.02, 0.02), at(i, R + 0.02, 0.02), [1, 0, 0]);
    f.quad(lip, at(i, R + 0.02, 0.02), at(i + 1, R + 0.02, 0.02), at(i + 1, R + 0.05, 0.003), at(i, R + 0.05, 0.003), [1, 0, 0]);
  }
}

/** A farmer's kei truck: a flat-faced cab, a bed with drop sides, a guard frame behind the cab, crates and a tarp. */
function keiTruck() {
  const f = new Faces(1.7, 1.8);
  cabOver(f, [
    { y: 0.56, w: 0.7, front: 1.63, back: 0.4 }, { y: 0.64, w: 0.725, front: 1.665, back: 0.4 }, { y: 0.94, w: 0.725, front: 1.655, back: 0.4 },
    { y: 1.03, w: 0.715, front: 1.62, back: 0.4 }, { y: 1.62, w: 0.635, front: 1.31, back: 0.44 }, { y: 1.73, w: 0.6, front: 1.2, back: 0.46 }, { y: 1.785, w: 0.5, front: 1.06, back: 0.56 },
  ], { rc: 0.13, belt: 3, eaves: 4, pillars: [0.1, 0.86] });
  f.box('trim', [-0.001, 0.29, 1.5], [0.7, 0.56, 1.695], 0.035);
  f.box('under', [-0.001, 0.34, 0.5], [0.52, 0.6, 1.5]);
  f.box('lamp', [0.43, 0.68, 1.58], [0.63, 0.83, 1.692], 0.03);
  f.box('signal', [0.46, 0.4, 1.66], [0.62, 0.47, 1.704], 0.01);
  f.box('trim', [-0.001, 0.72, 1.6], [0.4, 0.79, 1.694], 0.01);
  f.box('chrome', [-0.001, 0.735, 1.66], [0.05, 0.775, 1.701], 0.006);
  f.box('plate', [-0.001, 0.37, 1.67], [0.17, 0.51, 1.704], 0.004);
  // Wipers, door lines, handle, mirror.
  f.quad('under', [0.06, 1.05, 1.647], [0.09, 1.05, 1.647], [0.47, 1.16, 1.602], [0.455, 1.185, 1.59], [0, 0.4, 1]);
  for (const z of [1.48, 0.52]) f.box('under', [0.715, 0.62, z - 0.005], [0.7275, 1.0, z + 0.005], 0.001);
  f.box('trim', [0.72, 0.9, 0.6], [0.742, 0.925, 0.74], 0.006);
  f.box('trim', [0.68, 1.1, 1.46], [0.8, 1.13, 1.49], 0.006);
  f.box('trim', [0.74, 1.06, 1.45], [0.85, 1.28, 1.5], 0.02);
  // The bed: floor, sides with their ribs and catches, tailgate, the frame behind the cab.
  f.box('trim', [-0.001, 0.6, -1.66], [0.7, 0.67, 0.34], 0.01);
  f.box('paint', [0.69, 0.62, -1.66], [0.73, 0.95, 0.34], 0.01);
  f.box('paint', [-0.001, 0.62, -1.695], [0.73, 0.95, -1.655], 0.01);
  for (const z of [-1.5, -1.05, -0.6, -0.15, 0.25]) f.box('paint', [0.725, 0.66, z - 0.025], [0.738, 0.91, z + 0.025], 0.004);
  for (const z of [-1.62, 0.3]) f.box('trim', [0.728, 0.78, z - 0.03], [0.742, 0.86, z + 0.03], 0.004);
  rod(f, 'trim', [0.66, 0.66, 0.3], [0.66, 1.5, 0.3], 0.022);
  for (const y of [1.02, 1.26, 1.5]) rod(f, 'trim', [0, y, 0.3], [0.68, y, 0.3], 0.02);
  f.box('crate', [0.06, 0.67, -0.52], [0.6, 0.94, 0.16], 0.02);
  f.box('tarp', [-0.001, 0.67, -1.5], [0.58, 1.06, -0.62], 0.12);
  // Below: rails, tank, tail lamps, plate, mudflaps.
  f.box('under', [0.22, 0.36, -1.6], [0.34, 0.6, 0.6], 0.01);
  f.box('under', [-0.001, 0.3, -1.34], [0.5, 0.42, -0.96], 0.02);
  f.box('trim', [0.4, 0.4, -0.55], [0.66, 0.58, 0.0], 0.03);
  f.box('trim', [-0.001, 0.44, -1.69], [0.7, 0.5, -1.62], 0.012);
  f.box('tail', [0.42, 0.5, -1.7], [0.62, 0.595, -1.64], 0.01);
  f.box('signal', [0.63, 0.5, -1.7], [0.7, 0.595, -1.64], 0.01);
  f.box('plate', [-0.001, 0.46, -1.7], [0.17, 0.6, -1.655], 0.004);
  f.box('under', [0.5, 0.2, -1.47], [0.7, 0.56, -1.455], 0.003);
  for (const z of [1.13, -1.13]) {
    spokedWheel(f, 0.62, z, 0.26, 0.145, 6);
    mudguard(f, z > 0 ? 'trim' : 'under', 0.5, z > 0 ? 0.73 : 0.7, z, 0.26, 0.325, [0.02, 0.98]);
  }
  return toModel('keitruck', f.parts, { rim: 0xc8ccd0, crate: 0xb8862a, tarp: 0x2a5a9c });
}

/** A fuel tanker: a tall cab over the front axle, an oval tank with its walkway, hatches, ladder and side guards on three axles. */
function tanker() {
  const f = new Faces(4.5, 3);
  cabOver(f, [
    { y: 0.62, w: 1.13, front: 4.36, back: 2.62 }, { y: 0.8, w: 1.18, front: 4.44, back: 2.62 }, { y: 1.5, w: 1.18, front: 4.43, back: 2.62 },
    { y: 1.64, w: 1.17, front: 4.38, back: 2.62 }, { y: 2.42, w: 1.1, front: 4.16, back: 2.66 }, { y: 2.6, w: 1.06, front: 4.05, back: 2.7 }, { y: 2.7, w: 0.94, front: 3.85, back: 2.85 },
  ], { rc: 0.2, belt: 3, eaves: 4, pillars: [0.1, 0.62] });
  f.box('trim', [-0.001, 0.34, 4.05], [1.16, 0.74, 4.49], 0.05);
  f.box('lamp', [0.72, 0.5, 4.4], [1.02, 0.66, 4.5], 0.02);
  f.box('signal', [1.04, 0.5, 4.38], [1.13, 0.66, 4.496], 0.02);
  f.box('under', [-0.001, 0.92, 4.4], [0.72, 1.34, 4.476], 0.02);
  for (const y of [0.99, 1.1, 1.21]) f.box('chrome', [-0.001, y, 4.44], [0.7, y + 0.03, 4.488], 0.008);
  f.box('plate', [-0.001, 0.42, 4.46], [0.22, 0.6, 4.498], 0.004);
  f.box('trim', [-0.001, 2.46, 4.08], [1.0, 2.52, 4.36], 0.02);
  for (const x of [0.2, 0.62]) f.box('sign', [x, 2.68, 3.92], [x + 0.14, 2.74, 4.0], 0.01);
  f.quad('under', [0.1, 1.68, 4.412], [0.13, 1.68, 4.412], [0.76, 1.85, 4.36], [0.745, 1.875, 4.352], [0, 0.3, 1]);
  for (const z of [4.1, 3.02]) f.box('under', [1.17, 0.86, z - 0.008], [1.184, 1.6, z + 0.008], 0.001);
  f.box('chrome', [1.175, 1.4, 3.1], [1.205, 1.44, 3.3], 0.008);
  rod(f, 'trim', [1.12, 1.6, 4.3], [1.12, 2.35, 4.3], 0.02);
  f.box('trim', [1.08, 1.75, 4.24], [1.32, 2.25, 4.32], 0.03);
  for (const y of [0.5, 0.78]) f.box('trim', [0.98, y, 3.76], [1.17, y + 0.05, 4.05], 0.01);
  // The tank, its ends dished, a band round its middle and a hoop at each bulkhead.
  const [cy, rx, ry] = [1.78, 1.17, 0.98];
  const n = 13;
  const at = (/** @type {number} */ i, /** @type {number} */ z, /** @type {number} */ k) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    const sq = 1 - 0.07 * Math.sin(2 * a) ** 2;
    return /** @type {P3} */ ([Math.cos(a) * rx * k * (2 - sq), cy + Math.sin(a) * ry * k, z]);
  };
  /** @type {[number, number][]} */
  const rings = [[2.5, 0.001], [2.47, 0.5], [2.38, 0.82], [2.22, 0.97], [2.05, 1], [-0.95, 1], [-3.98, 1], [-4.15, 0.97], [-4.3, 0.82], [-4.38, 0.5], [-4.4, 0.001]];
  for (let r = 1; r < rings.length; r++) {
    const [[za, ka], [zb, kb]] = [rings[r - 1], rings[r]];
    for (let i = 0; i < n; i++) {
      const m = at(i + 0.5, 0, 1);
      const end = r < 5 ? 1 : r > 6 ? -1 : 0;
      f.quad(r > 4 && r < 7 && (i === 6) ? 'band' : 'paint', at(i, za, ka), at(i + 1, za, ka), at(i + 1, zb, kb), at(i, zb, kb), [m[0] * (end ? 0.5 : 1), (m[1] - cy) * (end ? 0.5 : 1), end]);
    }
  }
  for (const z of [1.98, 0.5, -0.98, -2.46, -3.92]) {
    for (let i = 0; i < n; i++) {
      const m = at(i + 0.5, 0, 1);
      f.quad('chrome', at(i, z, 1.012), at(i + 1, z, 1.012), at(i + 1, z - 0.07, 1.012), at(i, z - 0.07, 1.012), [m[0], m[1] - cy, 0]);
    }
  }
  f.box('trim', [-0.001, cy + ry - 0.02, -3.9], [0.36, cy + ry + 0.05, 1.95], 0.01);
  for (const z of [1.2, -0.25, -1.7, -3.15]) {
    for (let i = 0; i < 6; i++) {
      const p = (/** @type {number} */ j, /** @type {number} */ y) => /** @type {P3} */ ([Math.sin((j / 6) * Math.PI) * 0.26, y, z + Math.cos((j / 6) * Math.PI) * 0.26]);
      const o = p(i + 0.5, 0);
      f.quad('chrome', p(i, cy + ry + 0.03), p(i + 1, cy + ry + 0.03), p(i + 1, cy + ry + 0.17), p(i, cy + ry + 0.17), [o[0], 0, o[2] - z]);
      f.tri('chrome', [0, cy + ry + 0.19, z], p(i, cy + ry + 0.17), p(i + 1, cy + ry + 0.17), [0, 1, 0]);
    }
  }
  for (const x of [0.32]) rod(f, 'chrome', [x, cy + ry + 0.2, -3.8], [x, cy + ry + 0.2, 1.8], 0.02, 5);
  rod(f, 'chrome', [0.24, 0.8, -4.46], [0.24, cy + ry + 0.1, -4.46], 0.022, 5);
  for (let y = 0.95; y < 2.7; y += 0.3) rod(f, 'chrome', [0, y, -4.46], [0.24, y, -4.46], 0.016, 4);
  // Below: rails, saddles, cabinets, side guards, tail.
  f.box('under', [0.3, 0.62, -4.3], [0.46, 0.92, 4.0], 0.01);
  for (const z of [1.6, 0, -1.4, -4.0]) f.box('trim', [-0.001, 0.86, z - 0.09], [0.86, 1.1, z + 0.09], 0.01);
  f.box('chrome', [0.72, 0.5, 1.2], [1.12, 0.92, 2.1], 0.06);
  f.box('trim', [0.72, 0.48, -0.55], [1.12, 0.94, 0.5], 0.03);
  for (const y of [0.5, 0.74]) f.box('chrome', [1.12, y, -1.28], [1.15, y + 0.07, 2.2], 0.006);
  f.box('trim', [-0.001, 0.46, -4.48], [1.14, 0.62, -4.36], 0.02);
  f.box('tail', [0.66, 0.68, -4.49], [0.98, 0.82, -4.42], 0.01);
  f.box('signal', [0.99, 0.68, -4.49], [1.12, 0.82, -4.42], 0.01);
  f.box('plate', [0.3, 0.66, -4.485], [0.56, 0.82, -4.43], 0.004);
  f.box('trim', [-0.001, 0.66, -4.47], [1.14, 0.86, -4.4], 0.012);
  f.box('sign', [0.62, 1.2, -4.41], [0.92, 1.5, -4.36], 0.008);
  wheelArch(f, 1.18, 3.3, 0.5, 0.62);
  spokedWheel(f, 1.03, 3.3, 0.5, 0.29, 8);
  mudguard(f, 'trim', 0.8, 1.185, 3.3, 0.5, 0.6, [0.08, 0.92]);
  for (const z of [-2.0, -3.2]) {
    spokedWheel(f, 0.98, z, 0.5, 0.42, 8);
    mudguard(f, 'chrome', 0.7, 1.19, z, 0.5, 0.58, [0.12, 0.88]);
  }
  return toModel('tanker', f.parts, { rim: 0xb8bcc2, band: 0xc23a2a });
}

/** The bodies that are no car. @type {Record<string, () => ReturnType<typeof toModel>>} */
export const TRUCKS = { keitruck: keiTruck, tanker };

/** A light bar across a roof: the left lens red, the right blue, on a dark foot. @param {Faces} f @param {number} y @param {number} z @param {number} w half width */
export function lightBar(f, y, z, w) {
  f.box('trim', [-0.001, y - 0.02, z - 0.1], [w, y + 0.035, z + 0.1], 0.012);
  f.box('chrome', [-0.001, y + 0.035, z - 0.09], [0.1, y + 0.115, z + 0.09], 0.01);
  const both = f.parts;
  f.parts = {};
  f.box('lens', [0.11, y + 0.035, z - 0.105], [w - 0.01, y + 0.12, z + 0.105], 0.025);
  // The box went in with its mirror image, triangle by triangle: the two halves are two colors.
  const lens = f.parts.lens;
  f.parts = both;
  for (let i = 0; i < lens.length; i += 9) (f.parts[lens[i] + lens[i + 3] + lens[i + 6] > 0 ? 'lens-l' : 'lens-r'] ??= []).push(...lens.slice(i, i + 9));
}

/**
 * Faces by part as a model.
 * @param {string} name @param {Record<string, number[]>} parts @param {Record<string, number>} [colors] for parts of its own
 */
export function toModel(name, parts, colors = {}) {
  const position = [];
  const materials = [];
  const groups = [];
  for (const [key, list] of Object.entries(parts)) {
    groups.push({ material: materials.length, start: position.length / 3, count: list.length / 3 });
    materials.push({ name: key, color: colors[key] ?? COLORS[key], tex: '', emissive: key === 'lamp' || key === 'tail' || key === 'sign' });
    for (const v of list) position.push(v);
  }
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], position[i]);
    hi[i % 3] = Math.max(hi[i % 3], position[i]);
  }
  return { name, size: [0, 1, 2].map((i) => +(hi[i] - lo[i]).toFixed(2)), materials, groups, position, normal: [], uv: [], colliders: [], lights: [] };
}

export { Faces, cabOver, mudguard, rod, wheelArch };
