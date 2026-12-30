/**
 * The two armored police vehicles of the highest heats (P38-1, Part E), built piece by piece as the trucks are: ONI, a truck with a plow and a horn on its
 * roof that throws a wave of air, and KABUTO, a six-wheeled carrier with a turret of two flame throwers. The three cars that come with them (RAIJIN, KAGE,
 * SHOGUN) are lines of numbers in `FLEET`. Pure; the frame is `fleet.js`'s.
 */

import { cabOver, Faces, lightBar, mudguard, rod, spokedWheel, toModel, wheelArch } from './fleet.js';

/** @typedef {[number, number, number]} P3 */

/** A turned shape about an axis along z, for turrets, horns and barrels: rings of [z, radius] round (x, y). @param {Faces} f @param {string | ((i: number) => string)} key @param {number} x @param {number} y @param {[number, number][]} rings @param {number} [n] */
function turned(f, key, x, y, rings, n = 14) {
  const at = (/** @type {[number, number]} */ [z, r], /** @type {number} */ i) => /** @type {P3} */ ([x + Math.sin((i / n) * Math.PI * 2) * r, y + Math.cos((i / n) * Math.PI * 2) * r, z]);
  for (let k = 1; k < rings.length; k++) {
    const [a, b] = [rings[k - 1], rings[k]];
    for (let i = 0; i < n; i++) {
      const m = at([0, 1], i + 0.5);
      const inward = b[1] < a[1] && b[0] < a[0] ? -1 : 1;
      f.quad(typeof key === 'string' ? key : key(k), at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), [(m[0] - x) * inward, (m[1] - y) * inward, Math.sign(a[0] - b[0]) * (a[1] - b[1]) * 4 || 0]);
    }
  }
}

/** The same about an axis that stands up, over the middle of the car: half of it, for its other half is the mirror image. @param {Faces} f @param {string} key @param {number} z @param {[number, number][]} rings [y, radius] @param {number} [n] */
function drum(f, key, z, rings, n = 9) {
  const at = (/** @type {[number, number]} */ [y, r], /** @type {number} */ i) => /** @type {P3} */ ([Math.sin((i / n) * Math.PI) * r, y, z + Math.cos((i / n) * Math.PI) * r]);
  for (let k = 1; k < rings.length; k++) {
    const [a, b] = [rings[k - 1], rings[k]];
    for (let i = 0; i < n; i++) {
      const m = at([0, 1], i + 0.5);
      f.quad(key, at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), [m[0], (a[1] - b[1]) * Math.sign(b[0] - a[0]) * 3, m[2] - z]);
    }
  }
}

/** A plate of armor that stands on a side wall, its corners cut off. @param {Faces} f @param {string} key @param {number} x @param {[number, number]} y @param {[number, number]} z @param {number} [thick] */
function plate(f, key, x, [y0, y1], [z0, z1], thick = 0.05) {
  const c = Math.min(y1 - y0, z1 - z0) * 0.22;
  const ring = (/** @type {number} */ dx, /** @type {number} */ e) => /** @type {P3[]} */ ([[z0 + c, y0 + e], [z1 - c, y0 + e], [z1 - e, y0 + c], [z1 - e, y1 - c], [z1 - c, y1 - e], [z0 + c, y1 - e], [z0 + e, y1 - c], [z0 + e, y0 + c]].map(([z, y]) => [x + dx, y, z]));
  const [lo, hi] = [ring(0, 0), ring(thick, 0.03)];
  const mid = /** @type {P3} */ ([x + thick, (y0 + y1) / 2, (z0 + z1) / 2]);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    f.quad(key, lo[i], lo[j], hi[j], hi[i], [0.4, (lo[i][1] + lo[j][1]) / 2 - mid[1], (lo[i][2] + lo[j][2]) / 2 - mid[2]]);
    f.tri(key, mid, hi[i], hi[j], [1, 0, 0]);
  }
}

/** ONI: a truck for one thing, to push. */
function oni() {
  const f = new Faces(2.95, 2.7);
  cabOver(f, [{ y: 0.62, w: 1.02, front: 2.66, back: 1.3 }, { y: 0.86, w: 1.08, front: 2.76, back: 1.3 }, { y: 1.26, w: 1.06, front: 2.74, back: 1.3 }, { y: 1.42, w: 1.0, front: 2.62, back: 1.3 }, { y: 1.52, w: 0.86, front: 2.38, back: 1.3 }], { rc: 0.24, belt: 99, eaves: 99, pillars: [0.4, 0.7] });
  cabOver(f, [
    { y: 0.6, w: 1.08, front: 1.62, back: -2.8 }, { y: 0.82, w: 1.14, front: 1.66, back: -2.86 }, { y: 1.44, w: 1.15, front: 1.62, back: -2.86 }, { y: 1.56, w: 1.14, front: 1.56, back: -2.86 },
    { y: 2.16, w: 1.05, front: 1.12, back: -2.8 }, { y: 2.36, w: 1.0, front: 0.94, back: -2.76 }, { y: 2.47, w: 0.86, front: 0.76, back: -2.62 },
  ], { rc: 0.2, belt: 3, eaves: 4, pillars: [0.06, 0.27] });
  for (const z of [[0.98, 0.2], [0.1, -0.86], [-0.98, -1.18], [-1.24, -2.68]]) plate(f, 'accent', 1.135, [0.74, 1.4], [z[1], z[0]]);
  plate(f, 'trim', 1.1, [1.6, 2.1], [-2.5, -0.3], 0.03);
  for (const z of [-0.75, -1.4, -2.05]) f.box('glass', [1.12, 1.76, z - 0.2], [1.148, 1.94, z + 0.2], 0.02);
  // Bars over the windshield and the side window.
  for (const x of [0.16, 0.44, 0.72]) f.quad('trim', [x, 1.54, 1.63], [x + 0.03, 1.54, 1.63], [x + 0.02, 2.2, 1.16], [x - 0.01, 2.2, 1.16], [0, 0.5, 1]);
  f.box('trim', [-0.001, 1.5, 1.56], [1.04, 1.56, 1.68], 0.02);
  // The plow: two wings that meet in an edge, ribbed, a row of teeth under them.
  const wing = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {P3} */ ([u * 1.22, 0.24 + v * 0.86, 3.24 - u * 0.42 + Math.sin(v * Math.PI) * -0.13 + (v > 0.86 ? 0.07 : 0)]);
  for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) f.quad(k === 5 ? 'hazard' : 'steel', wing(i / 6, k / 6), wing((i + 1) / 6, k / 6), wing((i + 1) / 6, (k + 1) / 6), wing(i / 6, (k + 1) / 6), [0.35, 0.1, 1]);
  for (let i = 0; i < 6; i++) f.quad('under', wing(i / 6, 0), wing((i + 1) / 6, 0), wing((i + 1) / 6, 1), wing(i / 6, 1), [-0.35, 0, -1]);
  for (const u of [0.02, 0.36, 0.7, 0.96]) for (let k = 0; k < 5; k++) {
    const [a, b] = [wing(u, k / 6), wing(u, (k + 1) / 6)];
    f.quad('trim', [a[0], a[1], a[2] + 0.045], [a[0] + 0.05, a[1], a[2] + 0.03], [b[0] + 0.05, b[1], b[2] + 0.03], [b[0], b[1], b[2] + 0.045], [0.2, 0, 1]);
  }
  for (let i = 0; i < 6; i++) {
    const [a, b] = [wing((i + 0.12) / 6, 0), wing((i + 0.88) / 6, 0)];
    f.tri('steel', a, b, [(a[0] + b[0]) / 2, 0.1, (a[2] + b[2]) / 2 + 0.1], [0.2, 0.2, 1]);
  }
  for (const y of [0.5, 0.86]) rod(f, 'trim', [0.6, y, 2.5], [0.6, y, 3.02], 0.05, 8);
  // Its face: lamps deep in steel, a grille of slats, tow hooks.
  f.box('trim', [0.6, 0.98, 2.62], [0.98, 1.26, 2.785], 0.03);
  f.box('lamp', [0.64, 1.03, 2.74], [0.8, 1.21, 2.8], 0.03);
  f.box('lamp', [0.83, 1.06, 2.7], [0.95, 1.18, 2.765], 0.03);
  for (let k = 0; k < 4; k++) f.box('chrome', [-0.001, 0.97 + k * 0.08, 2.74], [0.55, 1.0 + k * 0.08, 2.8], 0.01);
  f.box('signal', [1.0, 1.28, 2.46], [1.075, 1.36, 2.6], 0.02);
  // The horn on the roof: a throat that glows and a bell that opens to the front.
  drum(f, 'trim', -0.1, [[2.44, 0.42], [2.56, 0.4], [2.6, 0.3], [2.62, 0.001]]);
  f.box('steel', [0.2, 2.56, -0.26], [0.27, 2.86, 0.06], 0.02);
  turned(f, (k) => (k < 4 ? 'steel' : k < 6 ? 'chrome' : 'sign'), 0, 2.86, [[-0.62, 0.001], [-0.6, 0.14], [-0.3, 0.17], [0.02, 0.18], [0.3, 0.27], [0.46, 0.38], [0.44, 0.33], [0.2, 0.15], [0.18, 0.001]], 16);
  for (const z of [-0.5, -0.36, -0.22]) turned(f, 'chrome', 0, 2.86, [[z - 0.04, 0.15], [z - 0.03, 0.22], [z + 0.03, 0.22], [z + 0.04, 0.15]], 14);
  lightBar(f, 2.38, 0.62, 0.72);
  // The sides and the tail: steps, handles, a spare wheel, doors, lamps, a ladder.
  f.box('trim', [1.0, 0.46, -0.9], [1.26, 0.53, 0.98], 0.02);
  for (const z of [0.72, -0.42]) f.box('chrome', [1.18, 1.44, z - 0.12], [1.21, 1.48, z + 0.12], 0.01);
  f.box('trim', [1.12, 1.5, 1.24], [1.42, 1.86, 1.34], 0.04);
  f.box('under', [0.0, 0.72, -2.9], [0.02, 2.2, -2.868], 0.004);
  for (const y of [1.0, 1.9]) f.box('chrome', [0.72, y, -2.92], [0.96, y + 0.06, -2.86], 0.012);
  f.box('glass', [0.2, 1.7, -2.876], [0.7, 2.0, -2.83], 0.02);
  f.box('trim', [-0.001, 0.4, -3.0], [1.12, 0.6, -2.8], 0.04);
  f.box('tail', [0.88, 0.74, -2.9], [1.06, 1.1, -2.85], 0.02);
  f.box('signal', [0.88, 1.14, -2.9], [1.06, 1.26, -2.85], 0.02);
  f.box('plate', [0.2, 0.66, -2.905], [0.46, 0.82, -2.86], 0.005);
  for (const z of [1.84, -1.72]) {
    wheelArch(f, 1.14, z, 0.5, 0.6);
    spokedWheel(f, 1.02, z, 0.5, 0.34, 8);
    mudguard(f, 'trim', 1.05, 1.26, z, 0.5, 0.62, [0.04, 0.96]);
  }
  rod(f, 'trim', [0.9, 2.4, -2.5], [0.9, 3.3, -2.62], 0.012, 5);
  return toModel('police-swat', f.parts, { steel: 0x5a626c, hazard: 0xe0a818, sign: 0x6fd6ff, rim: 0x2a2c30 });
}

/** KABUTO: a hull of slanted steel on six wheels, under a turret. */
function kabuto() {
  const f = new Faces(3.45, 2.7);
  // Stations from nose to tail: the keel, the edge where the sides are widest, the roof's edge, and their heights.
  const S = [[3.45, 0.3, 0.62, 0.5, 1.02, 1.12, 1.16], [3.1, 0.66, 1.1, 0.9, 0.72, 1.14, 1.34], [2.2, 0.78, 1.24, 0.98, 0.62, 1.2, 1.72], [1.5, 0.8, 1.28, 0.92, 0.6, 1.22, 2.02], [-0.4, 0.8, 1.3, 0.9, 0.6, 1.22, 2.08], [-2.7, 0.8, 1.28, 0.9, 0.6, 1.22, 2.04], [-3.2, 0.74, 1.2, 0.86, 0.66, 1.2, 1.96], [-3.42, 0.6, 1.06, 0.78, 0.8, 1.2, 1.8]];
  const ring = S.map(([z, a, b, c, y0, y1, y2]) => /** @type {P3[]} */ ([[0, y0, z], [a, y0, z], [b, y1, z], [b - 0.015, y1 + 0.07, z], [c, y2 - 0.05, z], [c - 0.1, y2, z], [0, y2 + 0.03, z]]));
  for (let i = 1; i < ring.length; i++) for (let k = 1; k < 7; k++) {
    f.quad(k === 1 ? 'under' : k === 2 ? 'accent' : 'paint', ring[i - 1][k - 1], ring[i - 1][k], ring[i][k], ring[i][k - 1], k === 1 ? [0, -1, 0] : k === 6 ? [0, 1, 0.1] : [1, k < 3 ? -0.3 : 0.4, 0]);
  }
  for (const [r, out] of /** @type {const} */ ([[ring[0], 1], [ring[ring.length - 1], -1]])) for (let k = 1; k < 7; k++) f.tri(k < 4 ? 'accent' : 'paint', [0, (r[0][1] + r[6][1]) / 2, r[0][2]], r[k - 1], r[k], [0, 0, out]);
  // Slits to see through, in frames; plates bolted on the flanks; the visor of a helmet over the driver.
  f.quad('glass', [0.1, 1.56, 2.6], [0.56, 1.53, 2.56], [0.52, 1.7, 2.24], [0.1, 1.73, 2.26], [0, 1, 0.8]);
  f.box('trim', [-0.001, 1.74, 2.06], [0.8, 1.82, 2.42], 0.03);
  for (const z of [1.0, 0.2, -0.6, -1.4, -2.2]) {
    f.quad('trim', [1.14, 1.54, z - 0.3], [1.14, 1.54, z + 0.3], [1.03, 1.86, z + 0.27], [1.03, 1.86, z - 0.27], [1, 0.4, 0]);
    f.quad('glass', [1.155, 1.62, z - 0.16], [1.155, 1.62, z + 0.16], [1.105, 1.74, z + 0.15], [1.105, 1.74, z - 0.15], [1, 0.4, 0]);
  }
  // Two horns, as on the helmet it is named after, and a ram of three teeth.
  for (const [a, b, r] of /** @type {[P3, P3, number][]} */ ([[[0.24, 1.86, 2.16], [0.52, 2.16, 2.34], 0.07], [[0.52, 2.16, 2.34], [0.66, 2.62, 2.3], 0.045]])) {
    for (let i = 0; i < 7; i++) {
      const at = (/** @type {P3} */ p, /** @type {number} */ q, /** @type {number} */ j) => /** @type {P3} */ ([p[0] + Math.cos((j / 7) * Math.PI * 2) * q, p[1] + Math.sin((j / 7) * Math.PI * 2) * q * 0.4, p[2] + Math.sin((j / 7) * Math.PI * 2) * q]);
      const o = at([0, 0, 0], 1, i + 0.5);
      f.quad('gold', at(a, r, i), at(a, r, i + 1), at(b, r === 0.07 ? 0.05 : 0.004, i + 1), at(b, r === 0.07 ? 0.05 : 0.004, i), [o[0], 0, o[2]]);
    }
  }
  f.box('steel', [-0.001, 0.62, 3.3], [0.98, 0.94, 3.52], 0.05);
  for (const x of [0.001, 0.4, 0.8]) {
    const tip = /** @type {P3} */ ([x + 0.09, 0.74, 3.9]);
    const base = /** @type {P3[]} */ ([[x, 0.66, 3.5], [x + 0.18, 0.66, 3.5], [x + 0.18, 0.9, 3.5], [x, 0.9, 3.5]]);
    for (let i = 0; i < 4; i++) f.tri('steel', base[i], base[(i + 1) % 4], tip, [i === 1 ? 1 : i === 3 ? -1 : 0, i === 2 ? 1 : i === 0 ? -1 : 0, 0.3]);
  }
  f.box('trim', [0.62, 1.04, 3.1], [0.98, 1.26, 3.3], 0.04);
  f.box('lamp', [0.66, 1.08, 3.26], [0.94, 1.22, 3.32], 0.03);
  // The turret: a low drum, a mantlet, two nozzles with a pilot flame, tanks behind.
  drum(f, 'trim', -0.5, [[2.06, 0.78], [2.14, 0.78], [2.16, 0.72]], 12);
  drum(f, 'paint', -0.5, [[2.14, 0.74], [2.3, 0.72], [2.5, 0.52], [2.56, 0.4], [2.58, 0.001]], 12);
  f.box('steel', [-0.001, 2.2, 0.06], [0.42, 2.46, 0.36], 0.06);
  turned(f, 'trim', 0.24, 2.33, [[0.3, 0.12], [0.56, 0.12], [0.6, 0.08], [1.3, 0.075], [1.32, 0.12], [1.52, 0.13], [1.54, 0.1], [1.44, 0.07]], 12);
  turned(f, 'sign', 0.24, 2.33, [[1.49, 0.075], [1.5, 0.001]], 10);
  turned(f, 'tank', 0.36, 2.34, [[-1.02, 0.001], [-1.06, 0.1], [-1.16, 0.16], [-1.62, 0.16], [-1.72, 0.1], [-1.76, 0.001]], 12);
  f.box('trim', [-0.001, 2.12, -1.6], [0.56, 2.2, -1.14], 0.02);
  drum(f, 'steel', -0.72, [[2.56, 0.2], [2.61, 0.2], [2.63, 0.15], [2.63, 0.001]], 8);
  lightBar(f, 2.05, 1.36, 0.7);
  // Exhausts, boxes, a rail to hold on to, the doors and lamps of the tail.
  for (const z of [-2.0, -2.32]) rod(f, 'steel', [0.98, 1.98, z], [0.98, 2.34, z], 0.07, 8);
  f.box('trim', [0.98, 1.36, 1.6], [1.3, 1.62, 2.1], 0.04);
  for (const y of [1.98]) rod(f, 'chrome', [1.02, y, 1.1], [1.02, y, -1.8], 0.018, 5);
  f.box('under', [-0.001, 0.96, -3.46], [0.02, 1.76, -3.4], 0.004);
  f.box('trim', [0.1, 1.02, -3.45], [0.66, 1.7, -3.4], 0.03);
  f.box('tail', [0.72, 1.28, -3.42], [0.94, 1.42, -3.3], 0.02);
  f.box('signal', [0.72, 1.12, -3.42], [0.94, 1.24, -3.3], 0.02);
  f.box('plate', [0.26, 0.82, -3.46], [0.52, 0.96, -3.4], 0.005);
  for (const z of [2.24, -0.1, -2.1]) {
    spokedWheel(f, 1.1, z, 0.54, 0.36, 6);
    mudguard(f, 'steel', 0.86, 1.32, z, 0.54, 0.66, [0.1, 0.9]);
  }
  rod(f, 'trim', [0.7, 2.0, -2.9], [0.7, 3.2, -3.0], 0.012, 5);
  return toModel('police-apc', f.parts, { steel: 0x4a525c, gold: 0xc9a227, tank: 0xa8201c, sign: 0xff8a2a, rim: 0x24262a });
}

/** @type {Record<string, () => ReturnType<typeof toModel>>} */
export const POLICE_BODIES = { 'police-swat': oni, 'police-apc': kabuto };
