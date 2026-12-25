/**
 * The heavy vehicles, drawn (0.59.0, Jc: no blocky look on any kind of car): box truck, semi trailer, city bus, ambulance, fire engine and
 * garbage truck. All of them are rounded shells (`shell`) and small parts on the tools of `fleet.js`. Pure; same frame: +z the front, +x the
 * vehicle's left, the origin on the ground at its middle, and only the left half written down but for what `left` puts on one side.
 */

import { Faces, cabOver, mudguard, rod, spokedWheel, toModel, wheelArch } from './fleet.js';

/** @typedef {[number, number, number]} P3 */
/** @typedef {{ y: number, w: number, front: number, back: number }} Level a height, half the width there, and the z of the front and the back */

/** Colors of their own beside the shared ones. */
const OWN = { rim: 0xb8bcc2, white: 0xe9e9e4, box: 0xdfe0dc, shutter: 0xaeb4bb, beacon: 0xd2281e, reflect: 0xd8a83a, hopper: 0x2a2d31, hose: 0xc9b98a };

/**
 * Levels that round a body's upper (`up` 1) or lower (-1) edge from its wall inward. @param {Level} l the wall's end @param {number} r @param {1 | -1} [up] @returns {Level[]}
 */
const round = (l, r, up = 1) => [0.33, 0.67, 1].map((u) => {
  const a = (u * Math.PI) / 2;
  const inward = r * (1 - Math.cos(a));
  return { y: l.y + up * r * Math.sin(a), w: l.w - inward, front: l.front - inward, back: l.back + inward };
});

/**
 * A closed shell from outlines one over the other: rounded rectangles, their front bowed a little.
 * @param {Faces} f @param {Level[]} levels from the bottom to the top
 * @param {{ rf: number, rb: number, bow?: number, cuts?: number[], floor?: string, part: (i: number, at: 'front' | 'corner' | 'side' | 'rear' | 'back' | 'top', k: number) => string }} o
 *   `rf` and `rb` the radius of the front and the rear corners, `cuts` the z where a side is parted, from the front; `part` names the part
 *   of the stretch below level `i`, `k` counting the stretches of a side
 */
function shell(f, levels, { rf, rb, bow = 0.03, cuts = [], floor = 'under', part }) {
  const N = 5;
  const outline = (/** @type {Level} */ l) => {
    const long = l.front - l.back;
    const [a, b] = [Math.min(rf, l.w * 0.8, long * 0.6), Math.min(rb, l.w * 0.8, long * 0.4)];
    const arc = (/** @type {number} */ r, /** @type {number} */ z, /** @type {1 | -1} */ dir) => Array.from({ length: N + 1 }, (_, i) => {
      const t = ((dir > 0 ? i : N - i) / N) * (Math.PI / 2);
      return /** @type {P3} */ ([l.w - r + Math.sin(t) * r, l.y, z + dir * Math.cos(t) * r]);
    });
    const front = [0, 0.5].map((u) => /** @type {P3} */ ([(l.w - a) * u, l.y, l.front + bow * (1 - u * u)]));
    const [s0, s1] = [l.front - a, l.back + b];
    const side = cuts.map((z) => /** @type {P3} */ ([l.w, l.y, Math.max(s1, Math.min(s0, z))]));
    return [...front, ...arc(a, s0, 1), ...side, ...arc(b, s1, -1), /** @type {P3} */ ([0, l.y, l.back])];
  };
  const rings = levels.map(outline);
  const turn = 2 + N;
  const last = turn + cuts.length + 1;
  const where = (/** @type {number} */ j) => (j <= 2 ? 'front' : j <= turn ? 'corner' : j <= last ? 'side' : j <= last + N ? 'rear' : 'back');
  for (let i = 1; i < rings.length; i++) {
    const [lo, hi] = [rings[i - 1], rings[i]];
    for (let j = 1; j < lo.length; j++) {
      const at = where(j);
      // A ring runs from the front round the left to the back, so its order says which way is out.
      const [u, v] = [[lo[j], hi[j - 1]], [hi[j], lo[j - 1]]].map(([p, q]) => p.map((c, k) => c - q[k]));
      f.quad(part(i, at, j - turn - 1), lo[j - 1], lo[j], hi[j], hi[j - 1], [v[2] * u[1] - v[1] * u[2], v[0] * u[2] - v[2] * u[0], v[1] * u[0] - v[0] * u[1]]);
    }
  }
  for (const [ring, key, dir] of /** @type {[P3[], string, number][]} */ ([[rings[rings.length - 1], part(rings.length, 'top', 0), 1], [rings[0], floor, -1]])) {
    for (let j = 1; j < ring.length; j++) f.quad(key, ring[j - 1], ring[j], [0, ring[j][1] + dir * 0.012, ring[j][2]], [0, ring[j - 1][1] + dir * 0.012, ring[j - 1][2]], [0, dir, 0]);
  }
}

/** What `make` draws on the left side only: a bus has its doors at the curb. @param {Faces} f @param {() => void} make */
function left(f, make) {
  const both = f.parts;
  f.parts = {};
  make();
  const mine = f.parts;
  f.parts = both;
  for (const [key, list] of Object.entries(mine)) for (let i = 0; i < list.length; i += 9) if (list[i] + list[i + 3] + list[i + 6] > 0) (f.parts[key] ??= []).push(...list.slice(i, i + 9));
}

/** A round lamp or beacon. @param {Faces} f @param {string} key @param {P3} c @param {number} r @param {'up' | 'front' | 'back'} way @param {number} [deep] */
function dome(f, key, c, r, way, deep = r * 0.7) {
  const n = 12;
  const at = (/** @type {number} */ i, /** @type {number} */ q, /** @type {number} */ d) => {
    const a = (i / n) * Math.PI * 2;
    const [s, t] = [Math.cos(a) * r * q, Math.sin(a) * r * q];
    return /** @type {P3} */ (way === 'up' ? [c[0] + s, c[1] + d * deep, c[2] + t] : [c[0] + s, c[1] + t, c[2] + (way === 'front' ? 1 : -1) * d * deep]);
  };
  const rings = [[1, 0], [0.92, 0.5], [0.6, 0.86], [0.001, 1]];
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < n; i++) {
    const o = at(i + 0.5, 0.8, 0.6).map((v, j) => v - c[j]);
    f.quad(key, at(i, rings[k - 1][0], rings[k - 1][1]), at(i + 1, rings[k - 1][0], rings[k - 1][1]), at(i + 1, rings[k][0], rings[k][1]), at(i, rings[k][0], rings[k][1]), /** @type {P3} */ (o));
  }
}

/** The lamps in a bumper, the plate, the wipers, the mirrors and the door of a cab that sits over its axle. @param {Faces} f @param {{ w: number, front: number, bumper: [number, number], belt: number, glassTop: [number, number], door: [number, number], mirror: [number, number] }} o `glassTop` the height and z of the windshield's upper edge, `mirror` its z and height */
function face(f, { w, front, bumper: [b0, b1], belt, glassTop, door, mirror }) {
  shell(f, [{ y: b0, w: w - 0.05, front: front - 0.03, back: front - 0.5 }, { y: b0 + 0.05, w: w + 0.01, front: front + 0.035, back: front - 0.5 }, { y: b1 - 0.04, w: w + 0.01, front: front + 0.035, back: front - 0.5 }, { y: b1, w: w - 0.03, front: front, back: front - 0.5 }],
    { rf: 0.16, rb: 0.02, bow: 0.02, part: () => 'trim' });
  const y = (b0 + b1) / 2;
  f.box('under', [w - 0.47, y - 0.095, front - 0.02], [w - 0.1, y + 0.095, front + 0.05], 0.02);
  f.box('lamp', [w - 0.45, y - 0.075, front], [w - 0.21, y + 0.075, front + 0.062], 0.025);
  f.box('signal', [w - 0.195, y - 0.075, front - 0.03], [w - 0.115, y + 0.075, front + 0.056], 0.02);
  f.box('plate', [-0.001, y - 0.08, front + 0.02], [0.2, y + 0.08, front + 0.06], 0.004);
  const lean = (glassTop[1] - front) / (glassTop[0] - belt);
  f.quad('under', [0.1, belt + 0.03, front + 0.035], [0.13, belt + 0.03, front + 0.035], [w * 0.66, belt + 0.2, front + 0.03 + lean * 0.2], [w * 0.64, belt + 0.225, front + 0.03 + lean * 0.225], [0, 0.3, 1]);
  for (const z of door) f.box('under', [w - 0.004, b1 + 0.08, z - 0.006], [w + 0.006, belt + 0.02, z + 0.006], 0);
  f.box('chrome', [w, belt - 0.16, door[1] + 0.08], [w + 0.03, belt - 0.12, door[1] + 0.26], 0.01);
  const [mz, my] = mirror;
  for (const d of [0.02, 0.46]) rod(f, 'trim', [w - 0.08, my + d, mz], [w + 0.13, my + d, mz], 0.014);
  shell(f, [{ y: my - 0.02, w: 0.05, front: mz + 0.02, back: mz - 0.03 }, { y: my + 0.03, w: 0.09, front: mz + 0.045, back: mz - 0.045 }, { y: my + 0.45, w: 0.09, front: mz + 0.045, back: mz - 0.045 }, { y: my + 0.5, w: 0.05, front: mz + 0.02, back: mz - 0.03 }].map((l) => ({ ...l, w: l.w })), { rf: 0.03, rb: 0.03, bow: 0, part: () => 'mirror' });
  const m = f.parts.mirror;
  delete f.parts.mirror;
  // Drawn round the middle and set out to both sides.
  for (const s of [1, -1]) for (let i = 0; i < m.length; i += 3) (f.parts.trim ??= []).push(m[i] + s * (w + 0.15), m[i + 1], m[i + 2]);
}

/** The levels of a cab over its axle: bumper line, belt, eaves and a rounded roof. @param {{ w: number, y0: number, belt: number, eaves: number, top: number, front: number, back: number, rake: number }} o */
const cabLevels = ({ w, y0, belt, eaves, top, front, back, rake }) => [
  { y: y0, w: w - 0.03, front: front - 0.03, back }, { y: y0 + 0.12, w, front, back }, { y: belt - 0.1, w, front: front - 0.005, back },
  { y: belt, w: w - 0.008, front: front - 0.03, back }, { y: eaves, w: w - 0.075, front: front - rake, back: back + 0.02 },
  { y: top - 0.16, w: w - 0.1, front: front - rake - 0.06, back: back + 0.03 }, { y: top - 0.07, w: w - 0.14, front: front - rake - 0.13, back: back + 0.06 },
  { y: top - 0.02, w: w - 0.23, front: front - rake - 0.24, back: back + 0.12 }, { y: top, w: w - 0.42, front: front - rake - 0.45, back: back + 0.26 },
];

/** The tail of a lorry: a bar with its lamps and plate, a guard under it, mudflaps. @param {Faces} f @param {{ w: number, back: number, y: number }} o */
function stern(f, { w, back, y }) {
  f.box('trim', [-0.001, y - 0.07, back], [w, y + 0.07, back + 0.1], 0.02);
  f.box('tail', [w - 0.46, y - 0.055, back - 0.02], [w - 0.18, y + 0.055, back + 0.04], 0.02);
  f.box('signal', [w - 0.17, y - 0.055, back - 0.02], [w - 0.03, y + 0.055, back + 0.04], 0.02);
  f.box('plate', [-0.001, y - 0.09, back - 0.012], [0.18, y + 0.06, back + 0.03], 0.004);
  f.box('trim', [-0.001, y - 0.34, back + 0.03], [w - 0.06, y - 0.24, back + 0.11], 0.025);
  for (const x of [0.32]) f.box('trim', [x, y - 0.3, back + 0.05], [x + 0.06, y, back + 0.1], 0.008);
}

/** Rails and side guards between the axles. @param {Faces} f @param {{ x: number, w: number, y: number, front: number, back: number, guard: [number, number] }} o */
function frame(f, { x, w, y, front, back, guard }) {
  f.box('under', [x, y - 0.22, back], [x + 0.13, y, front], 0.01);
  for (const h of [y - 0.36, y - 0.14]) f.box('chrome', [w - 0.05, h - 0.035, guard[1]], [w - 0.02, h + 0.035, guard[0]], 0.01);
  for (const z of guard) f.box('trim', [w - 0.3, y - 0.42, z - 0.03], [w - 0.04, y - 0.06, z + 0.03], 0.01);
}

/** A cargo box with rounded edges, corner posts, a painted band and two doors at the back. @param {Faces} f @param {{ w: number, y0: number, y1: number, front: number, back: number, band: [number, number] }} o */
function cargo(f, { w, y0, y1, front, back, band }) {
  const wall = { w, front, back };
  shell(f, [{ y: y0, w: w - 0.03, front: front - 0.03, back: back + 0.02 }, { y: y0 + 0.05, ...wall }, { y: band[0], ...wall }, { y: band[1], ...wall }, { y: y1 - 0.09, ...wall }, ...round({ y: y1 - 0.09, ...wall }, 0.09)],
    { rf: 0.12, rb: 0.05, bow: 0, cuts: [front - 0.14, back + 0.1], part: (i, at) => (i === 1 ? 'chrome' : i === 3 && at !== 'back' ? 'paint' : 'box') });
  for (const z of [front - 0.14, back + 0.08]) f.box('chrome', [w - 0.004, y0 + 0.03, z - 0.035], [w + 0.008, y1 - 0.08, z + 0.035], 0.005);
  const top = y1 - 0.12;
  f.box('under', [-0.001, y0 + 0.06, back - 0.006], [0.008, top, back + 0.01], 0.002);
  f.box('chrome', [w - 0.07, y0 + 0.04, back - 0.012], [w - 0.01, y1 - 0.06, back + 0.02], 0.01);
  f.box('chrome', [-0.001, top, back - 0.012], [w - 0.02, top + 0.06, back + 0.02], 0.01);
  for (const x of [0.12, w - 0.3]) {
    rod(f, 'chrome', [x, y0 + 0.08, back - 0.025], [x, top, back - 0.025], 0.016);
    for (const y of [y0 + 0.14, top - 0.1]) f.box('trim', [x - 0.04, y - 0.03, back - 0.035], [x + 0.04, y + 0.03, back], 0.008);
  }
  f.box('trim', [0.1, y0 + 0.55, back - 0.05], [0.4, y0 + 0.59, back - 0.02], 0.008);
  for (let y = y0 + 0.35; y < top - 0.2; y += 0.62) f.box('trim', [w - 0.1, y, back - 0.022], [w + 0.006, y + 0.1, back + 0.03], 0.008);
}

/** A city delivery truck: a low cab with a wind deflector, a cargo box, twin tires at the back. */
function truck() {
  const f = new Faces(3.6, 3.2);
  const cab = cabLevels({ w: 1.02, y0: 0.6, belt: 1.32, eaves: 2.0, top: 2.26, front: 3.5, back: 1.92, rake: 0.36 });
  cabOver(f, cab, { rc: 0.2, belt: 3, eaves: 4, pillars: [0.08, 0.66] });
  face(f, { w: 1.03, front: 3.505, bumper: [0.34, 0.72], belt: 1.32, glassTop: [2.0, 3.14], door: [3.2, 2.12], mirror: [3.3, 1.42] });
  f.box('under', [-0.001, 0.84, 3.47], [0.62, 1.12, 3.535], 0.03);
  for (const y of [0.9, 0.98, 1.06]) f.box('chrome', [-0.001, y - 0.01, 3.5], [0.6, y + 0.015, 3.548], 0.006);
  // The deflector on the roof leads the air over the box.
  shell(f, [{ y: 2.2, w: 0.86, front: 2.98, back: 1.96 }, { y: 2.42, w: 0.88, front: 2.62, back: 1.96 }, { y: 2.68, w: 0.86, front: 2.24, back: 1.96 }, { y: 2.78, w: 0.78, front: 2.1, back: 1.98 }], { rf: 0.3, rb: 0.03, bow: 0.05, part: () => 'paint' });
  cargo(f, { w: 1.13, y0: 0.94, y1: 3.2, front: 1.78, back: -3.52, band: [1.5, 1.82] });
  frame(f, { x: 0.28, w: 1.1, y: 0.92, front: 3.2, back: -3.4, guard: [1.5, -1.3] });
  f.box('trim', [0.62, 0.46, 0.5], [1.04, 0.86, 1.4], 0.08);
  stern(f, { w: 1.1, back: -3.56, y: 0.78 });
  wheelArch(f, 1.02, 2.58, 0.42, 0.6);
  spokedWheel(f, 0.9, 2.58, 0.42, 0.24, 8);
  spokedWheel(f, 0.85, -2.1, 0.42, 0.4, 8);
  mudguard(f, 'trim', 0.72, 1.045, 2.58, 0.42, 0.52, [0.06, 0.94]);
  mudguard(f, 'under', 0.6, 1.07, -2.1, 0.42, 0.49, [0.14, 0.86]);
  return toModel('truck', f.parts, OWN);
}

/** A semi trailer behind a tall cab with a sleeper: 16 m, five axles. */
function semi() {
  const f = new Faces(8, 3.6);
  const cab = cabLevels({ w: 1.2, y0: 0.72, belt: 1.86, eaves: 2.72, top: 3.12, front: 7.9, back: 5.68, rake: 0.28 });
  cabOver(f, cab, { rc: 0.26, belt: 3, eaves: 4, pillars: [0.07, 0.48] });
  face(f, { w: 1.2, front: 7.905, bumper: [0.36, 0.86], belt: 1.86, glassTop: [2.72, 7.62], door: [7.55, 6.42], mirror: [7.66, 1.98] });
  f.box('under', [-0.001, 1.0, 7.86], [0.78, 1.56, 7.945], 0.04);
  for (let i = 0; i < 5; i++) f.box('chrome', [-0.001, 1.05 + i * 0.1, 7.9], [0.75, 1.09 + i * 0.1, 7.96], 0.01);
  shell(f, [{ y: 3.0, w: 1.02, front: 7.22, back: 5.75 }, { y: 3.26, w: 1.05, front: 6.72, back: 5.75 }, { y: 3.48, w: 1.02, front: 6.2, back: 5.75 }, { y: 3.56, w: 0.92, front: 5.98, back: 5.78 }], { rf: 0.35, rb: 0.04, bow: 0.06, part: () => 'paint' });
  for (const x of [0.28, 0.72]) f.box('sign', [x, 3.05, 7.33], [x + 0.13, 3.13, 7.44], 0.012);
  for (const y of [0.52, 0.86]) f.box('trim', [0.92, y, 6.95], [1.2, y + 0.05, 7.4], 0.015);
  // Side skirts, tank and air bottles of the tractor.
  shell(f, [{ y: 0.5, w: 0.25, front: 5.62, back: 4.62 }, { y: 0.58, w: 0.31, front: 5.68, back: 4.56 }, { y: 1.0, w: 0.31, front: 5.68, back: 4.56 }, { y: 1.08, w: 0.25, front: 5.62, back: 4.62 }], { rf: 0.1, rb: 0.1, bow: 0, part: () => 'tank' });
  const tank = f.parts.tank;
  delete f.parts.tank;
  for (const s of [1, -1]) for (let i = 0; i < tank.length; i += 3) (f.parts.chrome ??= []).push(tank[i] + s * 0.87, tank[i + 1], tank[i + 2]);
  f.box('under', [0.3, 0.66, 2.9], [0.46, 0.94, 7.2], 0.01);
  f.box('trim', [-0.001, 0.94, 3.3], [0.5, 1.08, 4.5], 0.03);
  rod(f, 'chrome', [1.06, 1.1, 5.6], [1.06, 3.2, 5.6], 0.055, 10);
  cargo(f, { w: 1.24, y0: 1.12, y1: 3.6, front: 5.3, back: -7.94, band: [1.3, 1.62] });
  f.box('under', [0.36, 0.86, -7.8], [0.5, 1.14, 3.0], 0.01);
  for (const y of [0.52, 0.76]) f.box('chrome', [1.17, y, -3.3], [1.2, y + 0.08, 2.2], 0.01);
  for (const z of [2.2, 0.4, -1.4, -3.3]) f.box('trim', [1.1, 0.5, z - 0.03], [1.18, 1.14, z + 0.03], 0.01);
  for (const y of [0.2]) {
    rod(f, 'trim', [0.72, y, 1.6], [0.72, 1.14, 1.6], 0.055, 8);
    f.box('trim', [0.6, y - 0.03, 1.48], [0.84, y + 0.02, 1.72], 0.01);
  }
  for (let z = 4.6; z > -7.6; z -= 1.2) f.box('reflect', [1.236, 1.18, z - 0.16], [1.247, 1.23, z + 0.16], 0);
  stern(f, { w: 1.2, back: -7.98, y: 0.94 });
  wheelArch(f, 1.2, 6.62, 0.5, 0.72);
  spokedWheel(f, 1.06, 6.62, 0.5, 0.3, 8);
  mudguard(f, 'trim', 0.84, 1.235, 6.62, 0.5, 0.61, [0.05, 0.95]);
  for (const z of [3.9, -4.5, -5.75]) {
    spokedWheel(f, 0.98, z, 0.5, 0.46, 8);
    mudguard(f, z > 0 ? 'trim' : 'under', 0.7, 1.21, z, 0.5, 0.57, [0.14, 0.86]);
  }
  return toModel('semi', f.parts, OWN);
}

/** A city bus with a low floor: rounded all over, its glass in one band, the line's sign lit, two doors at the curb. */
function bus() {
  const f = new Faces(5.25, 3.1);
  const [front, back, w] = [5.16, -5.2, 1.235];
  const wall = { w, front, back };
  const cuts = [4.3, 3.15, 3.05, 1.72, 1.62, 0.2, 0.1, -1.32, -1.42, -2.85, -2.95, -4.3];
  const eaves = { y: 2.72, w: w - 0.035, front: front - 0.2, back: back + 0.03 };
  shell(f, [{ y: 0.3, w: w - 0.05, front: front - 0.06, back: back + 0.06 }, { y: 0.38, ...wall }, { y: 0.98, ...wall }, { y: 1.12, ...wall, front: front - 0.005 }, { y: 1.3, ...wall, front: front - 0.02 }, { y: 2.36, w: w - 0.02, front: front - 0.13, back: back + 0.015 }, { y: 2.6, w: w - 0.028, front: front - 0.175, back: back + 0.025 }, eaves, ...round(eaves, 0.2)],
    { rf: 0.34, rb: 0.2, bow: 0.07, cuts, part: (i, at, k) => {
      if (i === 1) return 'trim';
      if (i >= 4 && i <= 5 && (at === 'front' || at === 'corner')) return 'glass';
      if (i === 5 && at === 'side') return k && k % 2 === 0 ? 'trim' : 'glass';
      if (i === 5 && at === 'back') return 'glass';
      if (i === 6 && at === 'front') return 'under';
      if (i === 3) return 'white';
      return i <= 4 ? 'paint' : 'white';
    } });
  f.box('sign', [-0.001, 2.42, 4.98], [0.62, 2.55, 5.115], 0.01);
  f.box('sign', [-0.001, 2.42, -5.195], [0.4, 2.54, -5.15], 0.01);
  // Lamps in round housings, a dark bumper, wipers, mirrors that hang before the corners.
  shell(f, [{ y: 0.3, w: w - 0.06, front: 5.17, back: 4.8 }, { y: 0.36, w: w + 0.004, front: 5.21, back: 4.8 }, { y: 0.56, w: w + 0.004, front: 5.21, back: 4.8 }, { y: 0.62, w: w - 0.04, front: 5.15, back: 4.8 }], { rf: 0.34, rb: 0.02, bow: 0.05, part: () => 'trim' });
  f.box('under', [0.52, 0.68, 5.02], [0.98, 0.92, 5.185], 0.06);
  for (const x of [0.64, 0.84]) dome(f, 'lamp', [x, 0.8, 5.175], 0.082, 'front', 0.04);
  f.box('signal', [1.0, 0.7, 4.88], [1.13, 0.9, 5.1], 0.03);
  f.box('plate', [-0.001, 0.38, 5.2], [0.2, 0.54, 5.275], 0.004);
  f.quad('under', [0.08, 1.15, 5.232], [0.12, 1.15, 5.232], [0.78, 1.42, 5.19], [0.76, 1.455, 5.19], [0, 0.2, 1]);
  rod(f, 'trim', [1.16, 2.5, 4.9], [1.16, 2.5, 5.2], 0.018);
  f.box('trim', [1.08, 2.02, 5.13], [1.25, 2.5, 5.21], 0.035);
  // The unit on the roof, vents, the tail.
  const unit = { y: 2.98, w: 0.72, front: 1.5, back: -1.7 };
  shell(f, [{ ...unit, y: 2.88 }, unit, ...round(unit, 0.12)], { rf: 0.2, rb: 0.2, bow: 0, part: () => 'white' });
  for (const z of [3.2, -3.4]) f.box('box', [-0.001, 2.9, z - 0.35], [0.34, 2.97, z + 0.35], 0.03);
  f.box('under', [-0.001, 0.62, -5.215], [0.7, 0.94, -5.16], 0.02);
  for (let i = 0; i < 4; i++) f.box('trim', [-0.001, 0.66 + i * 0.07, -5.23], [0.68, 0.69 + i * 0.07, -5.19], 0.006);
  for (const [key, y] of /** @type {[string, number][]} */ ([['tail', 0.78], ['signal', 0.98], ['tail', 1.15]])) dome(f, key, [1.0, y, -5.18], 0.075, 'back', 0.05);
  f.box('trim', [-0.001, 0.32, -5.24], [1.1, 0.5, -5.1], 0.05);
  f.box('plate', [-0.001, 1.0, -5.215], [0.18, 1.14, -5.18], 0.004);
  // The doors: two leaves of glass each, at the curb only.
  left(f, () => {
    for (const [z0, z1] of [[4.24, 3.24], [0.98, -0.22]]) {
      const mid = (z0 + z1) / 2;
      f.box('trim', [w - 0.02, 0.36, z1 - 0.03], [w + 0.006, 2.44, z0 + 0.03], 0.006);
      for (const [a, b] of [[z0, mid + 0.025], [mid - 0.025, z1]]) f.box('glass', [w - 0.01, 0.52, b + 0.04], [w + 0.012, 2.34, a - 0.04], 0.012);
      for (const z of [mid + 0.07, mid - 0.07]) rod(f, 'reflect', [w + 0.02, 1.0, z], [w + 0.02, 1.7, z], 0.012);
    }
  });
  for (const z of [2.45, -2.3]) {
    wheelArch(f, w, z, 0.48, 0.3, 'paint');
    spokedWheel(f, 1.1, z, 0.48, 0.29, 8);
  }
  return toModel('bus', f.parts, OWN);
}

/** A high-roofed ambulance on a van: a short nose, the red band round it, beacons in the roof's edge. */
function ambulance() {
  const f = new Faces(2.8, 2.5);
  const w = 0.94;
  const back = -2.74;
  const cuts = [1.62, 0.82, 0.74, -0.42, -0.5, -2.2];
  shell(f, [
    { y: 0.26, w: w - 0.07, front: 2.66, back: back + 0.06 }, { y: 0.36, w, front: 2.74, back }, { y: 0.88, w, front: 2.72, back }, { y: 1.04, w, front: 2.6, back },
    { y: 1.16, w: w - 0.004, front: 2.28, back }, { y: 1.24, w: w - 0.012, front: 2.14, back }, { y: 1.8, w: w - 0.07, front: 1.5, back: back + 0.03 }, { y: 1.92, w: w - 0.085, front: 1.36, back: back + 0.035 },
    { y: 2.22, w: w - 0.12, front: 1.06, back: back + 0.05 }, { y: 2.34, w: w - 0.18, front: 0.92, back: back + 0.09 }, { y: 2.41, w: w - 0.3, front: 0.72, back: back + 0.2 }, { y: 2.44, w: w - 0.46, front: 0.5, back: back + 0.36 },
  ], { rf: 0.3, rb: 0.12, bow: 0.05, cuts, part: (i, at, k) => {
    if (i === 1) return 'trim';
    if (i === 3) return 'paint';
    if (i === 6) {
      if (at === 'front' || at === 'corner') return 'glass';
      if (at === 'back') return 'glass';
      if (at === 'side') return k === 1 || k === 3 ? 'glass' : k === 2 ? 'trim' : 'white';
    }
    return 'white';
  } });
  // The nose: lamps drawn back round the corners, the grille, the bumper.
  f.box('under', [-0.001, 0.6, 2.7], [0.44, 0.8, 2.795], 0.03);
  for (const y of [0.65, 0.72]) f.box('chrome', [-0.001, y, 2.74], [0.42, y + 0.018, 2.805], 0.006);
  f.box('lamp', [0.5, 0.62, 2.52], [0.78, 0.83, 2.765], 0.05);
  f.box('signal', [0.79, 0.62, 2.4], [0.915, 0.81, 2.64], 0.04);
  f.box('trim', [-0.001, 0.3, 2.62], [0.84, 0.5, 2.8], 0.07);
  f.box('plate', [-0.001, 0.36, 2.76], [0.17, 0.48, 2.806], 0.004);
  f.quad('under', [0.07, 1.27, 2.165], [0.1, 1.27, 2.165], [0.6, 1.4, 1.985], [0.585, 1.43, 1.95], [0, 0.6, 1]);
  f.box('white', [0.92, 1.22, 1.78], [1.08, 1.42, 1.9], 0.04);
  // Beacons: a bar let into the roof before, one lamp on each corner behind.
  shell(f, [{ y: 2.26, w: 0.7, front: 1.0, back: 0.62 }, { y: 2.32, w: 0.76, front: 1.05, back: 0.58 }, { y: 2.44, w: 0.72, front: 0.96, back: 0.62 }, { y: 2.48, w: 0.6, front: 0.88, back: 0.68 }], { rf: 0.12, rb: 0.08, bow: 0.04, part: () => 'beacon' });
  f.box('white', [-0.001, 2.3, 0.6], [0.2, 2.495, 1.1], 0.04);
  f.box('beacon', [0.52, 2.26, -2.71], [0.74, 2.38, -2.56], 0.04);
  // Doors: the seams, the slide's rail, handles, the pair at the back with its lamps.
  for (const z of [1.66, 0.78, -0.46]) f.box('under', [w - 0.004, 0.42, z - 0.005], [w + 0.005, 1.2, z + 0.005], 0);
  f.box('under', [w - 0.004, 1.1, -2.1], [w + 0.006, 1.12, -0.46], 0);
  for (const z of [0.94, 0.56]) f.box('trim', [w, 1.08, z - 0.07], [w + 0.024, 1.115, z + 0.07], 0.008);
  f.box('under', [-0.001, 0.44, back - 0.005], [0.006, 2.1, back + 0.02], 0.002);
  f.box('trim', [0.05, 1.0, back - 0.02], [0.1, 1.2, back + 0.01], 0.008);
  f.box('tail', [0.78, 0.7, back - 0.02], [0.9, 1.18, back + 0.08], 0.03);
  f.box('signal', [0.78, 1.2, back - 0.018], [0.9, 1.36, back + 0.08], 0.03);
  f.box('trim', [-0.001, 0.28, back - 0.055], [0.86, 0.46, back + 0.12], 0.05);
  f.box('plate', [-0.001, 0.6, back - 0.012], [0.17, 0.72, back + 0.02], 0.004);
  for (const z of [1.72, -1.62]) {
    wheelArch(f, w, z, 0.34, 0.26, 'white');
    spokedWheel(f, 0.845, z, 0.34, 0.22, 6);
  }
  return toModel('ambulance', f.parts, OWN);
}

/** A pumper: a cab for the crew, roller shutters along the body, a ladder and hoses on the roof. */
function fireEngine() {
  const f = new Faces(4.5, 3.3);
  const cab = cabLevels({ w: 1.2, y0: 0.62, belt: 1.55, eaves: 2.36, top: 2.72, front: 4.38, back: 1.5, rake: 0.3 });
  cabOver(f, cab, { rc: 0.24, belt: 3, eaves: 4, pillars: [0.07, 0.4] });
  face(f, { w: 1.2, front: 4.385, bumper: [0.38, 0.8], belt: 1.55, glassTop: [2.36, 4.08], door: [4.0, 3.02], mirror: [4.14, 1.66] });
  // The crew's window and door behind the driver's.
  f.box('glass', [1.13, 1.6, 1.78], [1.196, 2.28, 2.7], 0.03);
  for (const z of [2.84, 1.68]) f.box('under', [1.196, 0.9, z - 0.006], [1.206, 1.57, z + 0.006], 0);
  f.box('chrome', [1.2, 1.38, 1.8], [1.23, 1.42, 1.98], 0.01);
  f.box('under', [-0.001, 0.98, 4.34], [0.7, 1.34, 4.41], 0.03);
  for (const y of [1.04, 1.14, 1.24]) f.box('chrome', [-0.001, y, 4.38], [0.68, y + 0.035, 4.43], 0.01);
  f.box('chrome', [-0.001, 1.4, 4.385], [0.16, 1.5, 4.42], 0.03);
  // Beacons over the windshield.
  shell(f, [{ y: 2.62, w: 0.96, front: 3.88, back: 3.44 }, { y: 2.7, w: 1.0, front: 3.93, back: 3.4 }, { y: 2.84, w: 0.96, front: 3.86, back: 3.46 }, { y: 2.89, w: 0.86, front: 3.78, back: 3.54 }], { rf: 0.14, rb: 0.1, bow: 0.02, part: () => 'beacon' });
  f.box('white', [-0.001, 2.66, 3.385], [0.3, 2.92, 3.965], 0.04);
  // The body.
  const wall = { w: 1.22, front: 1.42, back: -4.4 };
  shell(f, [{ y: 0.62, w: 1.18, front: 1.38, back: -4.36 }, { y: 0.7, ...wall }, { y: 0.94, ...wall }, { y: 1.1, ...wall }, { y: 2.56, ...wall }, ...round({ y: 2.56, ...wall }, 0.08)],
    { rf: 0.06, rb: 0.1, bow: 0, cuts: [1.3, -4.2], part: (i) => (i === 1 ? 'chrome' : i === 3 ? 'white' : 'paint') });
  for (const [z0, z1, y0] of [[1.24, 0.06, 1.16], [-0.06, -1.42, 1.16], [-3.12, -4.16, 1.16]]) {
    f.box('trim', [1.2, y0, z1], [1.232, 2.46, z0], 0.01);
    for (let y = y0 + 0.05; y < 2.38; y += 0.105) f.box('shutter', [1.21, y, z1 + 0.05], [1.244, y + 0.092, z0 - 0.05], 0);
    f.box('chrome', [1.235, y0 + 0.03, z1 + 0.12], [1.262, y0 + 0.075, z0 - 0.12], 0.01);
  }
  // Pump panel over the rear axle: dials, valves, a coiled hose.
  f.box('shutter', [1.205, 1.52, -2.98], [1.236, 2.44, -1.56], 0.01);
  for (const [z, y] of [[-1.8, 2.24], [-2.1, 2.24], [-2.4, 2.24], [-2.7, 2.24]]) {
    for (let i = 0; i < 12; i++) {
      const p = (/** @type {number} */ k, /** @type {number} */ r) => /** @type {P3} */ ([1.246, y + Math.sin((k / 12) * Math.PI * 2) * r, z + Math.cos((k / 12) * Math.PI * 2) * r]);
      f.tri('white', [1.246, y, z], p(i, 0.07), p(i + 1, 0.07), [1, 0, 0]);
      f.quad('chrome', p(i, 0.07), p(i + 1, 0.07), p(i + 1, 0.092), p(i, 0.092), [1, 0, 0]);
    }
  }
  for (const z of [-1.86, -2.27, -2.68]) rod(f, 'chrome', [1.22, 1.78, z], [1.3, 1.78, z], 0.075, 12);
  // On the roof: rails, the ladder, rolled hoses.
  for (const x of [1.1]) rod(f, 'chrome', [x, 2.78, -4.2], [x, 2.78, 1.2], 0.022);
  for (const z of [1.2, -0.6, -2.4, -4.2]) rod(f, 'chrome', [1.1, 2.62, z], [1.1, 2.78, z], 0.018);
  for (const [x, y] of [[0.34, 3.05], [0.26, 3.2]]) {
    for (const d of [0, 0.09]) rod(f, 'chrome', [x, y + d - 0.04, -4.35], [x, y + d - 0.04, 2.3], 0.02);
    for (let z = -4.2; z < 2.2; z += 0.45) rod(f, 'chrome', [0, y, z], [x, y, z], 0.014, 5);
  }
  for (const z of [0.9, -1.4, -3.8]) f.box('trim', [-0.001, 2.62, z - 0.05], [0.42, 3.0, z + 0.05], 0.02);
  for (const z of [0.2, -0.5, -2.2, -2.9]) for (let i = 0; i < 3; i++) rod(f, 'hose', [0.55, 2.71, z + i * 0.13], [0.98, 2.71, z + i * 0.13], 0.066, 6);
  // The tail: a shutter, steps, lamps.
  for (let y = 1.2; y < 2.4; y += 0.105) f.box('shutter', [-0.001, y, -4.425], [0.72, y + 0.092, -4.385], 0);
  rod(f, 'chrome', [0.98, 0.9, -4.46], [0.98, 2.7, -4.46], 0.02);
  f.box('beacon', [0.84, 2.42, -4.46], [1.12, 2.56, -4.36], 0.03);
  f.box('chrome', [-0.001, 0.56, -4.5], [1.2, 0.64, -4.1], 0.02);
  stern(f, { w: 1.18, back: -4.47, y: 0.8 });
  for (const z of [3.02, -2.27]) {
    wheelArch(f, 1.2 + (z < 0 ? 0.02 : 0), z, 0.5, 0.62, 'chrome', z < 0 ? 0.46 : 0.34);
    spokedWheel(f, z < 0 ? 1.02 : 1.08, z, 0.5, z < 0 ? 0.42 : 0.3, 8);
  }
  f.box('under', [0.3, 0.5, -4.2], [0.9, 0.64, 2.3], 0.02);
  for (const [z0, z1] of [[2.36, 1.5], [1.3, -1.6]]) f.box('trim', [0.9, 0.4, z1], [1.17, 0.64, z0], 0.05);
  return toModel('firetruck', f.parts, OWN);
}

/** A town's garbage truck: a small cab, a drum of a body, the hopper hanging behind it. */
function garbage() {
  const f = new Faces(3.25, 2.9);
  const cab = cabLevels({ w: 0.99, y0: 0.58, belt: 1.3, eaves: 1.96, top: 2.22, front: 3.14, back: 1.6, rake: 0.34 });
  cabOver(f, cab, { rc: 0.2, belt: 3, eaves: 4, pillars: [0.08, 0.66] });
  face(f, { w: 1.0, front: 3.145, bumper: [0.34, 0.7], belt: 1.3, glassTop: [1.96, 2.8], door: [2.86, 1.8], mirror: [2.94, 1.4] });
  f.box('under', [-0.001, 0.82, 3.11], [0.6, 1.1, 3.175], 0.03);
  for (const y of [0.88, 0.96, 1.04]) f.box('chrome', [-0.001, y - 0.01, 3.14], [0.58, y + 0.015, 3.188], 0.006);
  f.box('reflect', [0.3, 2.2, 1.9], [0.52, 2.33, 2.12], 0.05);
  // The body, round over the top, with its ribs and a white band.
  const wall = { w: 1.08, front: 1.42, back: -1.98 };
  const crown = { y: 2.42, ...wall };
  shell(f, [{ y: 0.94, w: 0.98, front: 1.36, back: -1.98 }, { y: 1.06, ...wall }, { y: 1.44, ...wall }, { y: 1.62, ...wall }, crown, ...round(crown, 0.42).map((l) => ({ ...l, front: 1.42 - (l.y - 2.42) * 0.35, back: -1.98 }))],
    { rf: 0.14, rb: 0.03, bow: 0, cuts: [0.6, -0.4, -1.2], part: (i) => (i === 1 ? 'trim' : i === 3 ? 'white' : 'paint') });
  for (const z of [1.1, 0.2, -0.75, -1.72]) f.box('paint', [1.06, 1.02, z - 0.045], [1.105, 2.5, z + 0.045], 0.018);
  // The hopper: it leans back, its mouth dark, the blade's rams at its sides.
  shell(f, [{ y: 0.72, w: 0.98, front: -1.96, back: -2.86 }, { y: 0.84, w: 1.06, front: -1.94, back: -3.08 }, { y: 1.26, w: 1.08, front: -1.94, back: -3.18 }, { y: 1.34, w: 1.08, front: -1.94, back: -3.14 }, { y: 2.3, w: 1.08, front: -1.94, back: -2.66 }, { y: 2.6, w: 1.0, front: -1.94, back: -2.44 }, { y: 2.76, w: 0.82, front: -1.96, back: -2.24 }],
    { rf: 0.03, rb: 0.12, bow: 0, cuts: [-2.2], part: (i, at) => (i === 4 && at === 'back' ? 'hopper' : i === 2 ? 'trim' : 'paint') });
  f.quad('hopper', [0, 1.36, -3.142], [0.84, 1.36, -3.142], [0.84, 2.2, -2.725], [0, 2.2, -2.725], [0, 0.4, -1]);
  f.box('trim', [-0.001, 1.26, -3.24], [1.02, 1.35, -3.12], 0.03);
  rod(f, 'chrome', [1.1, 1.3, -2.3], [1.1, 2.3, -2.3], 0.035, 8);
  rod(f, 'trim', [1.1, 1.05, -2.3], [1.1, 1.75, -2.3], 0.055, 8);
  for (const y of [0.9, 1.5]) f.box('reflect', [0.86, y, -3.2 + (y > 1 ? 0.12 : 0)], [1.0, y + 0.05, -3.1 + (y > 1 ? 0.12 : 0)], 0.008);
  frame(f, { x: 0.28, w: 1.05, y: 0.92, front: 2.9, back: -2.6, guard: [1.2, -0.76] });
  f.box('trim', [0.6, 0.46, 0.5], [1.0, 0.86, 1.2], 0.08);
  stern(f, { w: 1.04, back: -3.2, y: 0.74 });
  wheelArch(f, 0.99, 2.24, 0.4, 0.58);
  spokedWheel(f, 0.88, 2.24, 0.4, 0.23, 8);
  spokedWheel(f, 0.83, -1.4, 0.4, 0.38, 8);
  mudguard(f, 'trim', 0.7, 1.015, 2.24, 0.4, 0.5, [0.06, 0.94]);
  mudguard(f, 'under', 0.6, 1.04, -1.4, 0.4, 0.47, [0.14, 0.86]);
  return toModel('garbage', f.parts, OWN);
}

/** The heavy vehicles by kind. @type {Record<string, () => ReturnType<typeof toModel>>} */
export const HEAVY = { truck, semi, bus, ambulance, firetruck: fireEngine, garbage };
