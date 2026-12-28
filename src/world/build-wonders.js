// The meshes of the big buildings one steers by (kuroshio/wonders.js), on the islands' kit.
import { GeoAcc } from './build-temple.js';
import { ISLE_KIT, registerIsleBuilder } from './build-isles.js';

const { addBox: box, addCyl: cyl, makeMoverMesh } = ISLE_KIT;

/** @typedef {import('./build-isles.js').IsleBuildCtx} Ctx */
/** @typedef {[number, number, number]} V3 */

const STEEL = 0x4a535c;
const WHITE = 0xeef0f0;
const CONC = 0x9a968c;

/** @param {number} n */
const hash = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** @param {GeoAcc} g @param {V3} a @param {V3} b @param {number} r @param {number} hex @param {number} [sides] */
const bar = (g, a, b, r, hex, sides = 5) => g.loft([a, b], [r, r], sides, hex, false);

/** A ring of points. @param {number} n @param {number} rx @param {number} rz @param {number} [cx] @param {number} [cz] @returns {V3[]} */
const ring = (n, rx, rz, cx = 0, cz = 0) => Array.from({ length: n }, (_, i) => /** @type {V3} */ ([cx + Math.cos((i / n) * Math.PI * 2) * rx, 0, cz + Math.sin((i / n) * Math.PI * 2) * rz]));

/** What evens out the ground, with steps on both sides. @param {Ctx} ctx */
function foot({ g, farG, entry }) {
  const { hx, hz, foot: f } = entry.props;
  for (const acc of [g, farG]) box(acc, 0, -f / 2 - 0.02, 0, hx * 2, f, hz * 2, CONC);
  for (const k of [-1, 1]) for (let i = 0; i < 6; i++) box(g, k * (hx + 0.2 + i * 0.34), -0.25 - i * 0.24, 0, 0.7, 0.5, 9 + i * 0.4, 0xaaa69a, 1 - i * 0.02);
}

/** Lit windows between lines on a flat wall. @param {GeoAcc} g @param {V3} o a lower corner @param {[number, number]} along the way of the wall in x and z @param {number} len @param {number} h @param {number} cols @param {number} rows @param {number} seed @param {number} lit @param {number} [hex] */
function windows(g, o, [ax, az], len, h, cols, rows, seed, lit, hex = 0xffd898) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const q = hash(seed + r * 31 + c * 7);
      if (q > lit) continue;
      const [a, b] = [((c + 0.16) * len) / cols, ((c + 0.84) * len) / cols];
      const [y0, y1] = [o[1] + ((r + 0.24) * h) / rows, o[1] + ((r + 0.8) * h) / rows];
      g.quad([o[0] + ax * a, y0, o[2] + az * a], [o[0] + ax * b, y0, o[2] + az * b], [o[0] + ax * b, y1, o[2] + az * b], [o[0] + ax * a, y1, o[2] + az * a], q > lit * 0.8 ? 0xcfe6f2 : hex, 0.7 + 0.4 * hash(q * 99));
    }
  }
}

/** MINATO TOWER: a lattice of red and white steel, two decks, a mast. @param {Ctx} ctx */
function tower(ctx) {
  const { g, glow, farG, farGlow } = ctx;
  foot(ctx);
  const wide = (/** @type {number} */ y) => 15.5 * (1 - y / 150) ** 2.1 + 1.5;
  const legs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  let y = 0;
  for (let i = 0; y < 128; i++) {
    const y1 = Math.min(128, y + 13 - i * 0.55);
    const hex = i % 2 ? WHITE : 0xd2432a;
    const [a, b] = [wide(y), wide(y1)];
    legs.forEach(([sx, sz], k) => {
      const [tx, tz] = legs[(k + 1) % 4];
      const r = 0.75 - i * 0.035;
      bar(g, [sx * a, y, sz * a], [sx * b, y1, sz * b], Math.max(0.24, r), hex, 6);
      bar(farG, [sx * a, y, sz * a], [sx * b, y1, sz * b], Math.max(0.5, r * 1.2), hex, 4);
      const mid = /** @type {V3} */ ([((sx + tx) / 2) * ((a + b) / 2), (y + y1) / 2, ((sz + tz) / 2) * ((a + b) / 2)]);
      for (const [px, pz, w, py] of [[sx, sz, a, y], [tx, tz, a, y], [sx, sz, b, y1], [tx, tz, b, y1]]) bar(g, [px * w, py, pz * w], mid, 0.17, hex, 4);
      bar(g, [sx * b, y1, sz * b], [tx * b, y1, tz * b], 0.24, hex, 4);
      if (i % 2 === 0) glow.ellipsoid(sx * b, y1, sz * b, 0.4, 0.4, 0.4, 6, 4, 0xffb040);
    });
    y = y1;
  }
  // The arches between its feet, the house under them.
  legs.forEach(([sx, sz], k) => {
    const [tx, tz] = legs[(k + 1) % 4];
    for (let j = 0; j < 10; j++) {
      const p = (/** @type {number} */ u) => /** @type {V3} */ ([(sx + (tx - sx) * u) * 15.6, 1 + 11 * Math.sin(u * Math.PI), (sz + (tz - sz) * u) * 15.6]);
      bar(g, p(j / 10), p((j + 1) / 10), 0.34, 0xd2432a, 5);
    }
    box(g, sx * 16.4, 0.9, sz * 16.4, 4.2, 1.8, 4.2, CONC);
  });
  g.extrudeLoop(ring(8, 11, 11), 0, 7, 0xd8d4c8);
  glow.extrudeLoop(ring(8, 11.08, 11.08), 1, 4.6, 0xffe0a8, false);
  for (const p of ring(24, 11.3, 11.3)) bar(g, [p[0], 0, p[2]], [p[0], 7, p[2]], 0.2, 0x3a4046, 4);
  g.extrudeLoop(ring(8, 12, 12), 6.6, 7.4, WHITE);
  for (const [dy, r, h] of [[58, 9.4, 8], [104, 5, 5]]) {
    g.lathe(0, dy, 0, [[wide(dy), -2.5], [r, 0], [r, 1]], 20, 0x9aa2a8);
    glow.lathe(0, dy, 0, [[r + 0.02, 1], [r + 0.4, h - 1.6]], 20, 0x8fd8ea);
    farGlow.lathe(0, dy, 0, [[r + 0.02, 0.6], [r + 0.4, h - 1.2]], 8, 0x8fd8ea);
    g.lathe(0, dy, 0, [[r + 0.7, h - 1.6], [r + 0.7, h - 0.9], [r * 0.7, h], [0, h + 0.4]], 20, WHITE);
    for (const p of ring(20, r + 0.3, r + 0.3)) bar(g, [p[0], dy + 0.9, p[2]], [p[0], dy + h - 1.5, p[2]], 0.1, STEEL, 4);
  }
  g.loft([[0, 126, 0], [0, 140, 0], [0, 158, 0]], [1.3, 0.7, 0.15], 8, WHITE);
  bar(farG, [0, 126, 0], [0, 156, 0], 0.8, WHITE, 4);
  for (let k = 0; k < 4; k++) g.lathe(0, 129 + k * 5, 0, [[1.9 - k * 0.3, 0], [1.9 - k * 0.3, 0.5], [0, 0.5]], 10, k % 2 ? WHITE : 0xd2432a);
}

/** AKANE: a store of brick and glass with a red wheel on its roof that turns. @param {Ctx} ctx */
function redWheel(ctx) {
  const { g, glow, farG, farGlow, movers } = ctx;
  foot(ctx);
  const [w, d] = [37, 25];
  for (const acc of [g, farG]) {
    box(acc, 0, 3, 0, w - 1.6, 6, d - 1.6, 0x3a3a40);
    box(acc, 0, 21, 0, w, 30, d, 0x9a4a3a);
    box(acc, 0, 37, 0, w - 5, 3, d - 4, 0x6a3a30);
  }
  for (const k of [-1, 1]) {
    for (let i = 0; i <= 8; i++) box(g, -w / 2 + (i * w) / 8, 19, k * (d / 2 + 0.25), 0.8, 32, 0.7, 0xc8b8a0);
    for (let i = 0; i <= 5; i++) box(g, k * (w / 2 + 0.25), 19, -d / 2 + (i * d) / 5, 0.7, 32, 0.8, 0xc8b8a0);
    for (let f = 0; f < 6; f++) { box(g, 0, 8 + f * 5, k * (d / 2 + 0.2), w, 0.5, 0.5, 0xc8b8a0); box(g, k * (w / 2 + 0.2), 8 + f * 5, 0, 0.5, 0.5, d, 0xc8b8a0); }
    windows(glow, [-w / 2, 8, k * (d / 2 + 0.06)], [1, 0], w, 30, 16, 6, 5 + k, 0.62);
    windows(glow, [k * (w / 2 + 0.06), 8, -d / 2], [0, 1], d, 30, 10, 6, 9 + k, 0.62);
    // The shop windows under a canopy.
    for (let i = 0; i < 6; i++) box(glow, -w / 2 + 3.6 + i * 5.96, 2.6, k * (d / 2 - 0.72), 5, 4, 0.1, [0xffe2b0, 0xffc0d0, 0xc8ecff][i % 3]);
    for (let i = 0; i < 4; i++) box(glow, k * (w / 2 - 0.72), 2.6, -d / 2 + 3.6 + i * 5.9, 0.1, 4, 5, [0xc8ecff, 0xffe2b0, 0xffc0d0][i % 3]);
    box(g, 0, 5.8, k * (d / 2 + 1), w + 2, 0.4, 3, WHITE);
    box(g, k * (w / 2 + 1), 5.8, 0, 3, 0.4, d + 2, WHITE);
    box(farGlow, 0, 20, k * (d / 2 + 0.1), w - 4, 14, 0.1, 0xb88a50);
    box(farGlow, k * (w / 2 + 0.1), 20, 0, 0.1, 14, d - 4, 0xb88a50);
    // The name down the corner, in the store's red.
    box(g, k * (w / 2 + 0.9), 24, d / 2 - 2, 1, 18, 3.4, 0x201c22);
    for (let i = 0; i < 4; i++) box(glow, k * (w / 2 + 1.44), 30 - i * 4.2, d / 2 - 2, 0.1, 3, 2.4, 0xff4438);
    // The garden on the roof.
    for (let i = 0; i < 5; i++) g.ellipsoid(-14 + i * 7, 39.4, k * 8.2, 1.7, 1.4, 1.2, 8, 5, [0x4a7038, 0x5c8040, 0x3e6034][i % 3]);
  }
  for (const k of [-1, 1]) for (const dx of [-9, 9]) g.loft([[dx, 38, k * 4], [0, 62, k * 1.8]], [0.7, 0.55], 7, WHITE);
  const acc = new GeoAcc();
  const R = 23;
  for (let i = 0; i < 24; i++) {
    const [a, b] = [(i / 24) * Math.PI * 2, ((i + 1) / 24) * Math.PI * 2];
    for (const k of [-1, 1]) {
      for (const r of [R, R - 2.2]) bar(acc, [Math.cos(a) * r, Math.sin(a) * r, k], [Math.cos(b) * r, Math.sin(b) * r, k], 0.2, 0xd22a2a, 5);
      if (i % 2 === 0) bar(acc, [0, 0, k * 1.4], [Math.cos(a) * R, Math.sin(a) * R, k], 0.12, 0xe05a4a, 4);
      bar(acc, [Math.cos(a) * R, Math.sin(a) * R, k], [Math.cos(b) * (R - 2.2), Math.sin(b) * (R - 2.2), k], 0.1, 0xd22a2a, 4);
    }
    if (i % 2 === 0) { acc.ellipsoid(Math.cos(a) * (R + 0.2), Math.sin(a) * (R + 0.2), 0, 1.15, 1.3, 0.95, 9, 6, 0xf0e8e0); acc.ellipsoid(Math.cos(a) * (R + 0.2), Math.sin(a) * (R + 0.2) + 0.1, 0, 1.2, 0.6, 1, 9, 4, 0x3a4a58); }
  }
  acc.ellipsoid(0, 0, 0, 1.8, 1.8, 2, 10, 8, WHITE);
  const wheel = makeMoverMesh(ctx, acc, 0, 63, 0);
  const lamps = new GeoAcc();
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; lamps.ellipsoid(Math.cos(a) * (R - 1), Math.sin(a) * (R - 1), 1.3 * (i % 2 ? 1 : -1), 0.32, 0.32, 0.32, 5, 4, i % 3 ? 0xff5a3a : 0xffe0a0); }
  const lit = makeMoverMesh(ctx, lamps, 0, 63, 0, true);
  movers.push({ obj: wheel, update: (t) => { wheel.rotation.z = t * 0.05; } }, { obj: lit, update: (t) => { lit.rotation.z = t * 0.05; } });
  for (let i = 0; i < 16; i++) {
    const [a, b] = [(i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2];
    bar(farG, [Math.cos(a) * R, 63 + Math.sin(a) * R, 0], [Math.cos(b) * R, 63 + Math.sin(b) * R, 0], 0.7, 0xd22a2a, 4);
    if (i % 2) bar(farG, [0, 63, 0], [Math.cos(a) * R, 63 + Math.sin(a) * R, 0], 0.3, 0xe05a4a, 3);
  }
}

/** MINATO DOME: a white roof of panes on a ring of arches. @param {Ctx} ctx */
function dome(ctx) {
  const { g, glow, farG, farGlow } = ctx;
  foot(ctx);
  const N = 32;
  g.lathe(0, 0, 0, [[52, 0], [52, 1.2], [50, 1.2], [50, 16], [53, 17.5], [53, 19.5], [50, 20]], N, 0xc8c2b4);
  farG.lathe(0, 0, 0, [[51, 0], [51, 19], [46, 24], [34, 33], [18, 40], [0, 42.5]], 14, 0xe4e2da);
  glow.lathe(0, 0, 0, [[50.1, 2.2], [50.1, 13]], N, 0xe0a860);
  farGlow.lathe(0, 0, 0, [[51.2, 3], [51.2, 11]], 14, 0xe0a860);
  for (const p of ring(N, 1, 1)) {
    g.loft([[p[0] * 54, 0, p[2] * 54], [p[0] * 53.6, 12, p[2] * 53.6], [p[0] * 51.6, 19, p[2] * 51.6]], [0.85, 0.7, 0.6], 6, WHITE);
    for (const y of [5.4, 9.4]) box(g, p[0] * 50.4, y, p[2] * 50.4, 1, 0.5, 1, 0x4a4640);
  }
  g.lathe(0, 0, 0, [[50.6, 7.2], [50.6, 7.8]], N, 0x4a4640);
  // The skin, cushion by cushion, the seams between them.
  const at = (/** @type {number} */ r, /** @type {number} */ a) => /** @type {V3} */ ([Math.cos(a) * r, 20 + 22.5 * Math.sqrt(Math.max(0, 1 - (r / 51) ** 2)), Math.sin(a) * r]);
  const rows = [50, 44, 36.5, 28, 19, 10, 0.01];
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < N; i++) {
      const [a, b] = [(i / N) * Math.PI * 2, ((i + 1) / N) * Math.PI * 2];
      const [r0, r1] = [rows[j], rows[j + 1]];
      const m = at((r0 + r1) / 2, (a + b) / 2);
      m[1] += 0.9;
      const [p, q, r, s] = [at(r0, a), at(r0, b), at(r1, b), at(r1, a)];
      const tone = 0.9 + 0.12 * hash(i * 3 + j * 17);
      g.tri(q, p, m, 0xeeeee8, tone * 0.92, tone * 0.92, tone);
      g.tri(r, q, m, 0xeeeee8, tone * 0.92, tone * 0.92, tone);
      g.tri(s, r, m, 0xeeeee8, tone * 0.92, tone * 0.92, tone);
      g.tri(p, s, m, 0xeeeee8, tone * 0.92, tone * 0.92, tone);
      bar(g, p, s, 0.16, 0x9aa2a8, 4);
      bar(g, p, q, 0.16, 0x9aa2a8, 4);
    }
  }
  // Four gates, each with its board.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI * 0.5;
    const yaw = -a + Math.PI / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    box(g, c * 53, 4, s * 53, 15, 8, 5, 0x2c3a4a, 1, yaw);
    box(glow, c * 55.6, 2.4, s * 55.6, 12, 3.6, 0.1, 0xffeac0, 1, yaw);
    box(glow, c * 55.6, 6.3, s * 55.6, 11, 1.8, 0.1, k % 2 ? 0xff5a48 : 0x4ab4ff, 1, yaw);
    for (let i = -3; i <= 3; i++) box(g, c * 55.8 - s * i * 2, 2.4, s * 55.8 + c * i * 2, 0.24, 3.8, 0.24, STEEL, 1, yaw);
  }
}

/** GYOKO AQUARIUM: a whale of tiles and glass, its tail in the air. @param {Ctx} ctx */
function aquarium(ctx) {
  const { g, glow, farG, farGlow } = ctx;
  foot(ctx);
  g.extrudeLoop(ring(28, 31, 18), 0, 5, 0xd8dcd8);
  glow.extrudeLoop(ring(28, 31.1, 18.1), 0.9, 3.9, 0x4ac0d8, false);
  farGlow.extrudeLoop(ring(10, 31.1, 18.1), 0.9, 3.9, 0x4ac0d8, false);
  for (const p of ring(28, 31.3, 18.3)) bar(g, [p[0], 0, p[2]], [p[0], 5, p[2]], 0.24, WHITE, 5);
  g.extrudeLoop(ring(28, 32.4, 19.4), 4.8, 5.6, WHITE);
  const spine = /** @type {V3[]} */ ([[27, 8, 0], [24, 10, 0], [16, 12, 0], [4, 12.6, 0], [-9, 11, 0], [-19, 9.4, 0], [-26, 11.4, 0], [-29.6, 17, 0]]);
  const fat = [3, 8, 11.4, 12, 9.2, 5.6, 2.9, 1.3];
  g.loft(spine, fat, 18, 0x44789a);
  farG.loft(spine, fat, 8, 0x44789a);
  // A pale belly, grooved; eyes; the flukes.
  g.loft(/** @type {V3[]} */ (spine.slice(0, 5).map(([x, y]) => [x + 0.6, y - 2.6, 0])), fat.slice(0, 5).map((r) => r * 0.92), 18, 0xd8e2e0);
  for (const k of [-1, 1]) {
    g.ellipsoid(19.6, 10.4, k * 9.7, 0.9, 0.9, 0.5, 9, 6, 0x15181c);
    glow.ellipsoid(19.9, 10.8, k * 10.12, 0.24, 0.24, 0.12, 5, 4, 0xffffff);
    g.loft([[-29, 16.6, k * 0.6], [-30.6, 20.6, k * 4.6], [-29.4, 22.6, k * 9.4]], [1.5, 1.25, 0.16], 8, 0x2a5674);
    g.loft([[12, 8, k * 10], [7, 6.6, k * 15.4], [1, 6.4, k * 19]], [1.9, 1.4, 0.2], 8, 0x2a5674);
    // Portholes along the side, light from the tanks in them.
    for (let i = 0; i < 7; i++) {
      const x = 13 - i * 4.6;
      const j = spine.findIndex((p) => p[0] < x);
      const u = (spine[j - 1][0] - x) / (spine[j - 1][0] - spine[j][0]);
      const r = fat[j - 1] + (fat[j] - fat[j - 1]) * u;
      const y = spine[j - 1][1] + (spine[j][1] - spine[j - 1][1]) * u;
      const big = Math.min(1.25, r * 0.16);
      g.ellipsoid(x, y + r * 0.2, k * r * 0.97, big + 0.3, big + 0.3, 0.3, 12, 6, WHITE);
      glow.ellipsoid(x, y + r * 0.2, k * r * 0.99, big, big, 0.45, 12, 6, i % 2 ? 0x6ae0f0 : 0x3a9ae0);
    }
    // Tiles in bands along its back.
    for (let i = 1; i < 5; i++) for (const a of [0.5, 0.85, 1.2]) bar(g, [spine[i][0], spine[i][1] + Math.sin(a) * fat[i] * 1.005, k * Math.cos(a) * fat[i] * 1.005], [spine[i + 1][0], spine[i + 1][1] + Math.sin(a) * fat[i + 1] * 1.005, k * Math.cos(a) * fat[i + 1] * 1.005], 0.13, 0x5a8aa8, 4);
  }
  for (let i = 0; i < 5; i++) g.loft([[9, 24, 0], [8.4 - i * 0.6, 28 + (i % 2), (i - 2) * 0.9], [7 - i * 1.1, 27.4, (i - 2) * 2.1]], [0.32, 0.24, 0.08], 5, 0xd8f0f4);
}

/** SUGI LOOKOUT: logs that wind round each other up to a roofed deck. @param {Ctx} ctx */
function lookout(ctx) {
  const { g, glow, farG } = ctx;
  foot(ctx);
  const H = 42;
  const at = (/** @type {number} */ u, /** @type {number} */ a, /** @type {number} */ dir) => {
    const r = 8.4 - 9.6 * u + 7.4 * u * u;
    const q = a + dir * u * 2.1;
    return /** @type {V3} */ ([Math.cos(q) * r, u * H, Math.sin(q) * r]);
  };
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    for (const dir of [-1, 1]) {
      g.loft(Array.from({ length: 11 }, (_, i) => at(i / 10, a, dir)), Array.from({ length: 11 }, (_, i) => 0.36 - i * 0.012), 6, dir > 0 ? 0x8a5a34 : 0x74492a);
      if (k % 3 === 0) farG.loft(Array.from({ length: 5 }, (_, i) => at(i / 4, a, dir)), [0.7, 0.6, 0.6, 0.6, 0.6], 4, 0x7e5230);
    }
  }
  for (const u of [0.2, 0.4, 0.6, 0.8]) for (let k = 0; k < 24; k++) bar(g, at(u, (k / 24) * Math.PI * 2, 0), at(u, ((k + 1) / 24) * Math.PI * 2, 0), 0.16, 0xa8794a, 5);
  for (let i = 0; i < 110; i++) { const a = i * 0.24; box(g, Math.cos(a) * 2.6, 0.3 + (i * (H - 1)) / 110, Math.sin(a) * 2.6, 2, 0.16, 0.8, 0xa07a50, 1, -a); }
  bar(g, [0, 0, 0], [0, H, 0], 0.8, 0x5e3c24, 9);
  for (const acc of [g, farG]) acc.lathe(0, H, 0, [[3, -1.2], [8.6, -0.2], [8.6, 0.4], [0, 0.4]], acc === g ? 20 : 8, 0x8a6238);
  for (const p of ring(16, 8.2, 8.2)) { bar(g, [p[0], H, p[2]], [p[0], H + 5, p[2]], 0.17, 0x6a4226, 5); }
  for (const y of [0.9, 1.5]) for (let k = 0; k < 16; k++) { const [p, q] = [ring(16, 8.2, 8.2)[k], ring(16, 8.2, 8.2)[(k + 1) % 16]]; bar(g, [p[0], H + y, p[2]], [q[0], H + y, q[2]], 0.09, 0xa8794a, 4); }
  for (const acc of [g, farG]) acc.lathe(0, H + 4.8, 0, [[10.6, -0.5], [10.6, 0], [5.6, 2.1], [2, 4.2], [0, 6]], acc === g ? 20 : 8, 0x34423a);
  for (const p of ring(8, 6.2, 6.2)) { g.lathe(p[0], H + 3.2, p[2], [[0.1, 0.9], [0.44, 0.7], [0.44, 0], [0, 0]], 7, 0x2a221c); glow.ellipsoid(p[0], H + 3.4, p[2], 0.36, 0.36, 0.36, 7, 5, 0xffb858); }
}

/** HOSHI CROWN: three curved towers that carry one long deck with a garden and a pool. @param {Ctx} ctx */
function crown(ctx) {
  const { g, glow, farG, farGlow } = ctx;
  foot(ctx);
  const H = 112;
  for (const acc of [g, farG]) box(acc, 0, 4, 0, 80, 8, 26, 0xd8d0c0);
  for (const k of [-1, 1]) {
    box(glow, 0, 3.6, k * 13.06, 74, 4.4, 0.08, 0xffd8a0);
    for (let i = 0; i <= 20; i++) box(g, -39 + i * 3.9, 4, k * 13.3, 0.5, 8, 0.6, WHITE);
  }
  for (let t = -1; t <= 1; t++) {
    const x = t * 27;
    const F = 28;
    // Two leaves that lean on each other: wide apart at the foot, one from the middle up.
    for (const k of [-1, 1]) {
      const zAt = (/** @type {number} */ u) => k * (2.6 + 7.2 * (1 - Math.min(1, u / 0.62)) ** 1.8);
      for (let f = 0; f < F; f++) {
        const [u0, u1] = [f / F, (f + 1) / F];
        const [y0, y1] = [8 + u0 * (H - 8), 8 + u1 * (H - 8)];
        const [z0, z1] = [zAt(u0), zAt(u1)];
        const o = k * 2.7;
        const w = 9.4 - Math.abs(u0 - 0.5) * 1.6;
        g.quad([x - w, y0, z0 + o], [x + w, y0, z0 + o], [x + w, y1, z1 + o], [x - w, y1, z1 + o], 0x5f7f90, 0.8, 0.95, k < 0);
        for (const sx of [-1, 1]) g.quad([x + sx * w, y0, z0 - o], [x + sx * w, y0, z0 + o], [x + sx * w, y1, z1 + o], [x + sx * w, y1, z1 - o], WHITE, 0.82, 0.95, sx * k > 0);
        box(g, x, y1, z1 + o + k * 0.35, w * 2 + 0.6, 0.4, 1, WHITE);
        for (let i = 0; i < 8; i++) {
          if (hash(f * 13 + i * 5 + t * 71 + k) > 0.46) continue;
          const [a, b] = [x - w + ((i + 0.14) * w) / 4, x - w + ((i + 0.86) * w) / 4];
          glow.quad([a, y0 + 0.8, z0 + o + k * 0.08], [b, y0 + 0.8, z0 + o + k * 0.08], [b, y1 - 0.5, z1 + o + k * 0.08], [a, y1 - 0.5, z1 + o + k * 0.08], hash(f + i * 3) > 0.76 ? 0xcfe8f4 : 0xffd494, 0.75 + 0.35 * hash(i + f * 3));
        }
        if (f % 7 === 0) {
          const [y7, z7] = [8 + Math.min(1, u0 + 0.25) * (H - 8), zAt(Math.min(1, u0 + 0.25))];
          farG.quad([x - w, y0, z0 + o], [x + w, y0, z0 + o], [x + w, y7, z7 + o], [x - w, y7, z7 + o], 0x6f8fa0, 0.9);
          for (const sx of [-1, 1]) farG.quad([x + sx * w, y0, z0 - o], [x + sx * w, y0, z0 + o], [x + sx * w, y7, z7 + o], [x + sx * w, y7, z7 - o], WHITE, 0.9);
          farGlow.quad([x - w + 1, y0 + 2, z0 + o + k * 0.3], [x + w - 1, y0 + 2, z0 + o + k * 0.3], [x + w - 1, y0 + 7, z0 + o + k * 0.3], [x - w + 1, y0 + 7, z0 + o + k * 0.3], 0xffd494);
        }
      }
    }
  }
  // The deck like a ship, longer than what carries it.
  const line = (/** @type {number} */ s) => /** @type {V3[]} */ ([[-44, 0, -4 * s], [-38, 0, -7.4 * s], [30, 0, -8 * s], [44, 0, -5.4 * s], [52, 0, 0], [44, 0, 5.4 * s], [30, 0, 8 * s], [-38, 0, 7.4 * s], [-44, 0, 4 * s]]);
  for (const acc of [g, farG]) { acc.extrudeLoop(line(0.72), H, H + 2, 0xb8c0c4, false, true); acc.extrudeLoop(line(1), H + 2, H + 5, WHITE); }
  glow.extrudeLoop(line(1.012), H + 3, H + 3.7, 0x6ad8ff, false);
  box(glow, -8, H + 5.1, 4.6, 52, 0.12, 4, 0x2aa8d8);
  box(g, -8, H + 5.2, 2.4, 53, 0.4, 0.4, WHITE);
  for (let i = 0; i < 9; i++) {
    const px = -36 + i * 8;
    cyl(g, px, H + 5, -4, 0.2, 0.14, 4, 5, 0x7a5c3c);
    for (let k = 0; k < 6; k++) { const a = k * 1.047 + i; g.loft([[px, H + 9, -4], [px + Math.cos(a) * 1.5, H + 9.6, -4 + Math.sin(a) * 1.5], [px + Math.cos(a) * 2.7, H + 8.5, -4 + Math.sin(a) * 2.7]], [0.3, 0.26, 0.05], 4, 0x4f7a3a); }
    box(glow, px + 3, H + 5.6, -6, 0.3, 1.2, 0.3, 0xffe0a0);
  }
  g.lathe(36, H + 5, 0, [[4.6, 0], [4.6, 3.6], [5.6, 4], [0, 5.4]], 16, 0xd8d0c0);
  glow.lathe(36, H + 5, 0, [[4.66, 0.6], [4.66, 3]], 16, 0xffd8a0);
  bar(g, [36, H + 10, 0], [36, H + 16, 0], 0.16, WHITE, 5);
}

/** CHAYA OBSERVATORY: two silver domes, one of them open to the sky. @param {Ctx} ctx */
function observatory(ctx) {
  const { g, glow, farG, movers } = ctx;
  foot(ctx);
  for (const acc of [g, farG]) box(acc, 0, 2.6, 0, 36, 5.2, 10, 0xd8d2c4);
  for (const k of [-1, 1]) windows(glow, [-15, 0.9, k * 5.06], [1, 0], 30, 3.6, 12, 1, 3 + k, 0.8);
  box(g, 0, 5.4, 0, 37.4, 0.5, 11.4, 0x6a665e);
  for (const [x, r, h] of [[-9.6, 8.4, 9], [11, 6, 6.6]]) {
    g.lathe(x, 0, 0, [[r + 0.4, 0], [r + 0.4, 0.8], [r, 0.8], [r, h]], 24, 0xe6e2d6);
    farG.lathe(x, 0, 0, [[r, 0], [r, h], [r * 0.7, h + r * 0.72], [0, h + r]], 9, 0xc4ccd2);
    for (const p of ring(12, r + 0.1, r + 0.1, x)) box(g, p[0], h / 2, p[2], 0.6, h, 0.6, 0xc8bea8);
    g.lathe(x, h, 0, [[r + 0.7, -0.4], [r + 0.7, 0.3], [r, 0.3]], 24, STEEL);
    const acc = new GeoAcc();
    const open = r > 7;
    for (let i = 0; i < 24; i++) {
      const [a, b] = [(i / 24) * Math.PI * 2, ((i + 1) / 24) * Math.PI * 2];
      for (let j = 0; j < 6; j++) {
        if (open && (i === 0 || i === 23) && j < 6 && j > 0) continue;
        const [v0, v1] = [(j / 6) * Math.PI * 0.5, ((j + 1) / 6) * Math.PI * 0.5];
        const p = (/** @type {number} */ q, /** @type {number} */ v) => /** @type {V3} */ ([Math.cos(q) * Math.cos(v) * r, Math.sin(v) * r, Math.sin(q) * Math.cos(v) * r]);
        acc.quad(p(b, v0), p(a, v0), p(a, v1), p(b, v1), 0xc4ccd2, 0.84 + 0.1 * (i % 2), 1);
      }
      bar(acc, [Math.cos(a) * r, 0.05, Math.sin(a) * r], [Math.cos(a) * r * 0.71, r * 0.71, Math.sin(a) * r * 0.71], 0.08, 0x8e989e, 4);
    }
    if (open) {
      acc.loft([[-1.6, 1.4, 0], [6, 7, 0]], [1.1, 1.3], 12, WHITE);
      acc.loft([[5.2, 6.4, 0], [5.8, 6.84, 0]], [1.42, 1.42], 12, 0x2a5674);
      for (const k of [-1, 1]) acc.loft([[0.6, 0, k * 1.8], [1, 3.2, k * 1.5]], [0.5, 0.4], 7, STEEL);
      glow.ellipsoid(x, h - 0.6, 0, r * 0.8, 0.3, r * 0.8, 14, 4, 0xa84a2a);
    }
    const obj = makeMoverMesh(ctx, acc, x, h + 0.3, 0);
    movers.push({ obj, update: (t) => { obj.rotation.y = (open ? 0.9 * Math.sin(t * 0.03) : 0); } });
  }
}

registerIsleBuilder('minato-tower', tower);
registerIsleBuilder('red-wheel', redWheel);
registerIsleBuilder('minato-dome', dome);
registerIsleBuilder('aquarium', aquarium);
registerIsleBuilder('cedar-lookout', lookout);
registerIsleBuilder('hoshi-crown', crown);
registerIsleBuilder('observatory', observatory);
