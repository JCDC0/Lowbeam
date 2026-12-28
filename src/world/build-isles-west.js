// The meshes of the ocean line's western islands (kuroshio/isles-west.js says what stands where). They plug into build-isles.js.
import { GeoAcc } from './build-temple.js';
import { ISLE_KIT, registerIsleBuilder } from './build-isles.js';

const { rotPt, addBox: box, addCyl: cyl, addFlatQuad: flat, makeMoverMesh } = ISLE_KIT;

/** @typedef {import('./build-isles.js').IsleBuildCtx} Ctx */
/** @typedef {[number, number, number]} V3 */

const STEEL = 0x4a535c;
const WHITE = 0xeef0f0;
const CONC = 0x9a968c;
const RED = 0xc23a2c;

/** A number from 0 to 1 that is the same each time. @param {number} n */
const hash = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A round bar. @param {GeoAcc} g @param {V3} a @param {V3} b @param {number} r @param {number} hex @param {number} [sides] */
const bar = (g, a, b, r, hex, sides = 5) => g.loft([a, b], [r, r], sides, hex, false);

/** How wide a hull is from the stern to the bow. */
const LINES = [0.8, 0.95, 1, 1, 1, 0.95, 0.76, 0.42, 0.03];

/**
 * A ship's hull along z: red below, its color above, a deck that rises to the bow.
 * @param {GeoAcc} g @param {number} cx @param {number} cz @param {number} len @param {number} beam @param {number} y0 the water @param {number} y1 the deck
 * @param {number} hex @param {number} [deck]
 */
function hull(g, cx, cz, len, beam, y0, y1, hex, deck = 0x7a5a48) {
  const n = LINES.length - 1;
  const rise = (/** @type {number} */ i) => Math.max(0, i - 5) ** 2 * (y1 - y0) * 0.045;
  const at = (/** @type {number} */ i) => ({ z: cz - len / 2 + (len * i) / n + (i === n ? len * 0.02 : 0), w: (beam / 2) * LINES[i], y: y1 + rise(i) });
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i), at(i + 1)];
    const line = y0 + (y1 - y0) * 0.25;
    for (const k of [-1, 1]) {
      const shade = k > 0 ? 1 : 0.82;
      const flip = k > 0;
      g.quad([cx + k * a.w * 0.84, y0 - 1.5, a.z], [cx + k * b.w * 0.8, y0 - 1.5, b.z], [cx + k * b.w * 0.92, line, b.z], [cx + k * a.w * 0.93, line, a.z], 0x8a2c22, shade * 0.8, shade, flip);
      g.quad([cx + k * a.w * 0.93, line, a.z], [cx + k * b.w * 0.92, line, b.z], [cx + k * b.w, b.y, b.z], [cx + k * a.w, a.y, a.z], hex, shade * 0.88, shade * 1.06, flip);
      g.quad([cx + k * a.w, a.y, a.z], [cx + k * b.w, b.y, b.z], [cx + k * b.w * 0.97, b.y + 0.9, b.z], [cx + k * a.w * 0.97, a.y + 0.9, a.z], WHITE, shade, shade, flip);
    }
    g.quad([cx - a.w, a.y, a.z], [cx - b.w, b.y, b.z], [cx + b.w, b.y, b.z], [cx + a.w, a.y, a.z], deck, 0.95, 1.02);
  }
  const s = at(0);
  g.quad([cx - s.w * 0.84, y0 - 1.5, s.z], [cx + s.w * 0.84, y0 - 1.5, s.z], [cx + s.w, s.y + 0.9, s.z], [cx - s.w, s.y + 0.9, s.z], hex, 0.7, 0.95);
}

/** A ship's house: decks that step back, bands of lit windows, a bridge with wings, a funnel and masts. @param {GeoAcc} g @param {GeoAcc} glow @param {number} cx @param {number} cz @param {number} y @param {number} w @param {number} d @param {number} decks @param {number} funnel */
function shipHouse(g, glow, cx, cz, y, w, d, decks, funnel) {
  for (let i = 0; i < decks; i++) {
    const [dw, dd] = [w - i * 0.5, d - i * 0.9];
    box(g, cx, y + 1.4 + i * 2.8, cz, dw, 2.7, dd, WHITE, 0.94 + (i % 2) * 0.05);
    box(g, cx, y + 2.8 + i * 2.8, cz, dw + 0.8, 0.16, dd + 0.8, 0xc9cdd0);
    for (const k of [-1, 1]) {
      box(glow, cx, y + 1.7 + i * 2.8, cz + k * (dd / 2 + 0.03), dw * 0.8, 0.7, 0.06, i === decks - 1 ? 0xbfe6f2 : 0xffe2a8);
      box(glow, cx + k * (dw / 2 + 0.03), y + 1.7 + i * 2.8, cz, 0.06, 0.6, dd * 0.7, 0xffdc9c);
    }
  }
  const top = y + decks * 2.8;
  box(g, cx, top - 1.2, cz + d * 0.32, w + 5, 2, 2.6, WHITE);
  g.loft([[cx, top, cz - d * 0.22], [cx, top + 5.2, cz - d * 0.34]], [1.9, 1.6], 9, funnel);
  g.loft([[cx, top + 3.4, cz - d * 0.3], [cx, top + 4.4, cz - d * 0.32]], [1.85, 1.8], 9, WHITE);
  bar(g, [cx, top, cz + d * 0.2], [cx, top + 7, cz + d * 0.2], 0.16, STEEL);
  bar(g, [cx - 2, top + 5, cz + d * 0.2], [cx + 2, top + 5, cz + d * 0.2], 0.1, STEEL);
}

const BOX_COLORS = [0xb8402c, 0x2a5f8e, 0x3b7a52, 0xd08a2a, 0x8a8f94, 0xcfd2d0, 0x6b3a5c, 0x1f7d86];

/** One steel box 12.2 m long along z, its ribs and doors to be seen. @param {GeoAcc} g @param {number} x @param {number} y its foot @param {number} z @param {number} n @param {boolean} ribs */
function container(g, x, y, z, n, ribs) {
  const hex = BOX_COLORS[Math.floor(hash(n) * BOX_COLORS.length)];
  box(g, x, y + 1.29, z, 2.38, 2.52, 12.1, hex, 0.86 + 0.2 * hash(n + 9));
  if (!ribs) return;
  for (const k of [-1, 1]) {
    const px = x + k * 1.215;
    for (let i = 0; i < 9; i++) {
      const z0 = z - 5.7 + i * 1.27;
      g.quad([px, y + 0.25, z0], [px, y + 0.25, z0 + 0.62], [px, y + 2.35, z0 + 0.62], [px, y + 2.35, z0], hex, 0.62, 0.7, k > 0);
    }
  }
  for (const dx of [-0.75, -0.3, 0.3, 0.75]) box(g, x + dx, y + 1.3, z + 6.08, 0.07, 2.2, 0.07, 0xd8d8d0);
}

/** @param {Ctx} ctx */
function containerIsle({ g, glow, farG, farGlow, movers, entry, ...rest }) {
  const { cranes, stacks, ship } = entry.props;
  for (const s of stacks) {
    for (let r = 0; r < s.rows; r++) {
      for (let c = 0; c < 4; c++) {
        const n = s.seed + r * 17 + c * 5;
        const high = 1 + Math.floor(hash(n) * 3.6);
        for (let k = 0; k < high; k++) container(g, s.lx - 3.75 + c * 2.5, k * 2.6 + 0.05, s.lz + (r - (s.rows - 1) / 2) * 12.7, n + k * 31, c === 0 || c === 3 || k === high - 1);
      }
      box(farG, s.lx, 3.4, s.lz + (r - (s.rows - 1) / 2) * 12.7, 10, 6.8, 12, BOX_COLORS[(s.seed + r) % 8], 0.9);
    }
  }
  cranes.forEach((/** @type {[number, number]} */ [x, z], /** @type {number} */ i) => {
    const hex = i ? 0x2f6f9e : 0xd4542a;
    for (const k of [-1, 1]) {
      for (const dx of [-10, 10]) {
        g.loft([[x + dx, 0.8, z + k * 8], [x + dx * 0.86, 30, z + k * 6]], [0.95, 0.7], 6, hex);
        box(g, x + dx, 0.6, z + k * 8, 2.2, 1.2, 3.6, 0x2a2e33);
        bar(farG, [x + dx, 0, z + k * 8], [x + dx * 0.86, 30, z + k * 6], 0.9, hex, 4);
      }
      bar(g, [x - 9.6, 9, z + k * 7.4], [x + 9.6, 9, z + k * 7.4], 0.55, hex);
      bar(g, [x - 9.6, 9, z + k * 7.4], [x + 8.7, 29, z + k * 6.1], 0.34, hex);
      // The boom, out over the sea: two girders with their web.
      bar(g, [x - 22, 31, z + k * 2.6], [x + 58, 31, z + k * 2.6], 0.6, hex);
      bar(farG, [x - 22, 31, z + k * 2.6], [x + 58, 31, z + k * 2.6], 0.8, hex, 4);
      for (let j = 0; j < 10; j++) bar(g, [x - 22 + j * 8, 31, z - 2.6 * k], [x - 14 + j * 8, 31, z + 2.6 * k], 0.18, hex, 4);
      bar(g, [x + 8.6, 30, z + k * 6], [x + 4, 45, z], 0.5, hex);
      bar(g, [x - 8.6, 30, z + k * 6], [x + 4, 45, z], 0.4, hex);
      bar(g, [x + 4, 45, z], [x + 52, 31.4, z + k * 2.6], 0.16, 0x2b2f34, 4);
      bar(g, [x + 4, 45, z], [x - 21, 31.4, z + k * 2.6], 0.16, 0x2b2f34, 4);
    }
    box(g, x - 15, 33.4, z, 10, 4, 6.4, 0xd9dcda);
    box(glow, x - 9.9, 33.6, z, 0.1, 1.4, 4, 0xffe2a4);
    for (const dx of [-8, 8, 30, 54]) box(glow, x + dx, 30.1, z, 1, 0.24, 1.6, 0xfff2d0);
    // The trolley runs out and back with a box on its ropes.
    const acc = new GeoAcc();
    box(acc, 0, 0, 0, 3.4, 1.2, 4.6, 0x33383e);
    box(acc, 2.2, -1.6, 0, 1.8, 2, 2, 0xe6e8e6);
    for (const dx of [-0.9, 0.9]) for (const dz of [-2, 2]) bar(acc, [dx, -0.6, dz], [dx, -13, dz], 0.05, 0x1c1e20, 3);
    container(acc, 0, -16, 0, 40 + i, true);
    const obj = makeMoverMesh({ g, glow, farG, farGlow, movers, entry, ...rest }, acc, x, 29.8, z);
    movers.push({ obj, update: (t) => { obj.position.x = x + 20 + 28 * Math.sin(t * 0.11 + i * 2.4); } });
  });
  if (!ship) return;
  const y0 = -entry.y;
  hull(g, ship.lx, ship.lz, ship.len, ship.beam, y0, y0 + 9, 0x24405c);
  hull(farG, ship.lx, ship.lz, ship.len, ship.beam, y0, y0 + 9, 0x24405c);
  shipHouse(g, glow, ship.lx, ship.lz - ship.len * 0.34, y0 + 9, 16, 10, 5, RED);
  box(farG, ship.lx, y0 + 16, ship.lz - ship.len * 0.34, 16, 14, 10, WHITE);
  box(farGlow, ship.lx - 8.1, y0 + 17, ship.lz - ship.len * 0.34, 0.2, 6, 7, 0xffe2a8);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      const n = 900 + r * 13 + c * 3;
      const high = 2 + Math.floor(hash(n) * 3);
      for (let k = 0; k < high; k++) container(g, ship.lx - 6.3 + c * 2.52, y0 + 9.1 + k * 2.6, ship.lz - ship.len * 0.2 + 1 + r * 13, n + k * 7, (c === 0 && k > 0) || (c === 5 && k > 0));
    }
    box(farG, ship.lx, y0 + 13, ship.lz - ship.len * 0.2 + 1 + r * 13, 15, 8, 12, BOX_COLORS[r]);
  }
}

/** @param {Ctx} ctx */
function gasTerminal(ctx) {
  const { g, glow, farG, movers, entry } = ctx;
  const { domes, balls, flare, ship } = entry.props;
  for (const [x, z] of domes) {
    const prof = /** @type {[number, number][]} */ ([[13.4, 0], [13.4, 1], [13, 1], [13, 15], [13.3, 15], [13.3, 16], [12.4, 16.5], [10.1, 19], [6.5, 21.1], [2.4, 22.2], [0, 22.4]]);
    g.lathe(x, 0, z, prof, 28, 0xe4e6e2);
    farG.lathe(x, 0, z, [[13, 0], [13, 15.5], [9.8, 19.3], [0, 22.4]], 12, 0xe4e6e2);
    g.lathe(x, 0, z, [[13.08, 9], [13.08, 11]], 28, 0x2a7a9c);
    // A stair climbs round it.
    for (let i = 0; i < 27; i++) {
      const a = -0.6 + i * 0.078;
      box(g, x + Math.cos(a) * 13.8, 0.7 + i * 0.57, z + Math.sin(a) * 13.8, 1.3, 0.14, 1.1, STEEL, 1, -a);
      if (i % 3 === 0) bar(g, [x + Math.cos(a) * 14.4, 0.7 + i * 0.57, z + Math.sin(a) * 14.4], [x + Math.cos(a + 0.234) * 14.4, 2.9 + i * 0.57, z + Math.sin(a + 0.234) * 14.4], 0.07, 0xd8b020, 4);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      bar(g, [x + Math.cos(a) * 13.1, 16, z + Math.sin(a) * 13.1], [x + Math.cos(a) * 13.1, 17.3, z + Math.sin(a) * 13.1], 0.07, 0xd8b020, 4);
      if (i % 2) box(glow, x + Math.cos(a) * 13.3, 16.7, z + Math.sin(a) * 13.3, 0.3, 0.3, 0.3, 0xfff0c8);
    }
    cyl(g, x, 22.1, z, 1.4, 1.2, 1.6, 8, STEEL);
  }
  balls.forEach((/** @type {[number, number]} */ [x, z], /** @type {number} */ i) => {
    const hex = i % 3 === 2 ? 0xa8cfb4 : 0xe9e9e2;
    g.ellipsoid(x, 12, z, 8.8, 8.8, 8.8, 20, 12, hex);
    farG.ellipsoid(x, 12, z, 8.8, 8.8, 8.8, 9, 6, hex);
    g.lathe(x, 12, z, [[8.85, -0.5], [9.7, -0.5], [9.7, -0.3], [8.85, -0.3]], 20, STEEL);
    g.lathe(x, 12, z, [[9.65, 0.75], [9.65, 0.9]], 20, 0xd8b020);
    for (let k = 0; k < 10; k++) {
      const [a, b] = [(k / 10) * Math.PI * 2, ((k + 1) / 10) * Math.PI * 2];
      const p = (/** @type {number} */ q, /** @type {number} */ y) => /** @type {V3} */ ([x + Math.cos(q) * 8.6, y, z + Math.sin(q) * 8.6]);
      bar(g, p(a, 0), p(a, 11.6), 0.34, 0xc9ccc8, 6);
      bar(g, p(a, 1), p(b, 9), 0.09, STEEL, 4);
      bar(g, p(b, 1), p(a, 9), 0.09, STEEL, 4);
    }
    cyl(g, x, 20.7, z, 0.9, 0.7, 1, 8, STEEL);
    box(glow, x, 22, z, 0.35, 0.35, 0.35, 0xff3a24);
  });
  // Pipes from tank to tank on trestles, one bundle each side.
  for (const k of [-1, 1]) {
    const own = [...domes, ...balls].filter(([x]) => Math.sign(x) === k);
    if (own.length < 2) continue;
    const x = own[0][0] - k * (domes.includes(own[0]) ? 16 : 12);
    const zs = own.map(([, z]) => z);
    const [z0, z1] = [Math.min(...zs), Math.max(...zs)];
    [0xd8b020, 0xc9ccc8, 0x2a7a9c].forEach((hex, i) => bar(g, [x + (i - 1) * 0.8, 1.3, z0], [x + (i - 1) * 0.8, 1.3, z1], 0.27, hex, 7));
    for (let z = z0; z <= z1; z += 9) box(g, x, 0.5, z, 3, 1, 0.5, CONC);
    for (const [px, pz] of own) bar(g, [x, 1.3, pz], [px, 1.3, pz], 0.25, 0xc9ccc8, 6);
  }
  if (flare) {
    const [x, z] = flare;
    for (let i = 0; i < 10; i++) {
      const [w0, w1] = [2.2 - i * 0.17, 2.2 - (i + 1) * 0.17];
      const [y0, y1] = [i * 5, (i + 1) * 5];
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const [tx, tz] = [-sz, sx];
        bar(g, [x + sx * w0, y0, z + sz * w0], [x + sx * w1, y1, z + sz * w1], 0.15, i % 2 ? WHITE : RED, 4);
        bar(g, [x + sx * w0, y0, z + sz * w0], [x + tx * w1, y1, z + tz * w1], 0.08, STEEL, 4);
      }
    }
    bar(g, [x, 0, z], [x, 52, z], 0.42, 0x8e9498, 8);
    bar(farG, [x, 0, z], [x, 52, z], 0.9, 0x9a5048, 4);
    const acc = new GeoAcc();
    acc.lathe(0, 0, 0, [[0.4, 0], [1.5, 1.8], [1.1, 4.4], [0, 8.5]], 8, 0xff8a22);
    acc.lathe(0, 0, 0, [[0.2, 0.2], [0.8, 1.7], [0, 4.6]], 7, 0xfff0b0);
    const obj = makeMoverMesh(ctx, acc, x, 52, z, true);
    movers.push({ obj, update: (t) => { obj.scale.set(1 + 0.12 * Math.sin(t * 17), 1 + 0.2 * Math.sin(t * 11) + 0.12 * Math.sin(t * 23), 1 + 0.12 * Math.cos(t * 14)); obj.rotation.set(0.12 * Math.sin(t * 1.7), t * 2.1, 0.16 + 0.1 * Math.sin(t * 2.3)); } });
  }
  if (!ship) return;
  const y0 = -entry.y;
  for (const acc of [g, farG]) hull(acc, ship.lx, ship.lz, ship.len, ship.beam, y0, y0 + 12, 0x1d5c50);
  for (let i = 0; i < 4; i++) {
    const z = ship.lz - ship.len * 0.16 + i * 25;
    g.ellipsoid(ship.lx, y0 + 12.5, z, 10.8, 10.8, 10.8, 18, 10, 0xe8e6da);
    farG.ellipsoid(ship.lx, y0 + 12.5, z, 10.8, 10.8, 10.8, 8, 5, 0xe8e6da);
    g.lathe(ship.lx, y0 + 12, z, [[11.3, 0], [11.3, 1.8], [10.6, 1.8]], 18, 0x9a4a36);
  }
  bar(g, [ship.lx, y0 + 23.6, ship.lz - ship.len * 0.26], [ship.lx, y0 + 23.6, ship.lz + ship.len * 0.36], 0.5, 0xc9ccc8, 6);
  shipHouse(g, glow, ship.lx, ship.lz - ship.len * 0.38, y0 + 12, 19, 12, 6, 0x1d5c50);
  box(farG, ship.lx, y0 + 20, ship.lz - ship.len * 0.38, 19, 16, 12, WHITE);
}

/** A deck's outline: straight sides, a round stern, a bow. @param {number} x @param {number} z @param {number} hw @param {number} hl @param {number} y @returns {V3[]} */
function deckLine(x, z, hw, hl, y) {
  const side = /** @type {[number, number][]} */ ([[0.55, -1], [0.88, -0.93], [1, -0.8], [1, 0.45], [0.86, 0.68], [0.55, 0.87], [0.12, 1]]);
  return /** @type {V3[]} */ ([...side.map(([a, b]) => [x + a * hw, y, z + b * hl]), ...[...side].reverse().map(([a, b]) => [x - a * hw, y, z + b * hl])]);
}

/** @param {Ctx} ctx */
function umihotaru(ctx) {
  const { g, glow, farG, farGlow, movers, entry } = ctx;
  const { liner, cutter, deck, towers } = entry.props;
  if (liner) {
    const [x, z] = liner;
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const [hw, hl, h] = [13 - i * 1.5, 52 - i * 6.5, i ? 3.6 : 5];
      const cz = z - i * 2;
      g.extrudeLoop(deckLine(x, cz, hw - 1.2, hl - 1.6, 0), y, y + h, i ? 0xe9e6dc : 0xb9b4a6);
      glow.extrudeLoop(deckLine(x, cz, hw - 1.12, hl - 1.5, 0), y + h * 0.34, y + h * 0.74, i % 2 ? 0xffd892 : 0xcdeaf0, false);
      g.extrudeLoop(deckLine(x, cz, hw, hl, 0), y + h - 0.25, y + h + 0.2, WHITE);
      farG.extrudeLoop(deckLine(x, cz, hw - 1, hl - 1.5, 0), y, y + h, 0xe4e1d6);
      farGlow.extrudeLoop(deckLine(x, cz, hw - 0.9, hl - 1.4, 0), y + h * 0.36, y + h * 0.7, 0xffd892, false);
      // Posts between the windows, and a rail round each deck.
      const line = deckLine(x, cz, hw - 0.3, hl - 0.5, y + h + 0.2);
      line.forEach((p, k) => {
        const q = line[(k + 1) % line.length];
        const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 4.5));
        for (let j = 0; j < n; j++) {
          const [px, pz] = [p[0] + ((q[0] - p[0]) * j) / n, p[2] + ((q[2] - p[2]) * j) / n];
          bar(g, [px, y + h + 0.2, pz], [px, y + h + 1.3, pz], 0.06, 0xd4d8d8, 4);
          if (i) bar(g, [px, y - 0.1, pz], [px, y + h, pz], 0.13, 0xc9ccc8, 4);
        }
        bar(g, [p[0], p[1] + 1.1, p[2]], [q[0], q[1] + 1.1, q[2]], 0.07, 0xd4d8d8, 4);
      });
      y += h;
    }
    g.loft([[x, y, z - 6], [x, y + 9, z - 9]], [3.1, 2.4], 12, 0x24708c);
    g.loft([[x, y + 5, z - 7.7], [x, y + 7, z - 8.35]], [2.86, 2.66], 12, WHITE);
    bar(g, [x, y, z + 8], [x, y + 20, z + 8], 0.28, WHITE, 6);
    for (const d of [8, 13]) bar(g, [x - 4, y + d, z + 8], [x + 4, y + d, z + 8], 0.12, WHITE, 4);
    // Stairs climb to the first deck on the side of the road.
    for (let i = 0; i < 16; i++) box(g, x - 13.6, 0.15 + i * 0.31, z - 14 + i * 0.6, 2.8, 0.3, 0.62, CONC);
  }
  if (cutter) {
    const [x, z] = cutter;
    box(g, x, 0.7, z, 17, 1.4, 4.6, 0x77736a);
    const acc = new GeoAcc();
    const ring = (/** @type {number} */ r, /** @type {number} */ w) => {
      for (let i = 0; i < 28; i++) {
        const [a, b] = [(i / 28) * Math.PI * 2, ((i + 1) / 28) * Math.PI * 2];
        bar(acc, [Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(b) * r, Math.sin(b) * r, 0], w, 0xa8632e, 6);
      }
    };
    ring(7.1, 0.5);
    ring(3.9, 0.28);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      acc.loft([[0, 0, 0], [c * 7, s * 7, 0]], [0.8, 0.5], 6, 0xb87038);
      for (let k = 1; k < 7; k++) for (const e of [-1, 1]) acc.loft([[c * k * 1.05 - s * e * 0.6, s * k * 1.05 + c * e * 0.6, -0.3], [c * k * 1.05 - s * e * 1.05, s * k * 1.05 + c * e * 1.05, -1.1]], [0.24, 0.06], 5, 0xd8d2c0);
    }
    acc.ellipsoid(0, 0, -0.2, 1.4, 1.4, 1, 12, 8, 0x8a4c22);
    const obj = makeMoverMesh(ctx, acc, x, 9, z);
    movers.push({ obj, update: (t) => { obj.rotation.z = t * 0.12; } });
    for (const k of [-1, 1]) g.loft([[x + k * 6, 1.2, z + 1.4], [x, 9, z + 1]], [0.7, 0.6], 6, STEEL);
    box(farG, x, 8.5, z, 12, 13, 1, 0xa8632e);
  }
  if (deck) {
    for (let i = 0; i < 8; i++) {
      const [px, pz] = [deck[0] + (i % 2 ? 6 : -6), deck[1] - 27 + (i >> 1) * 17];
      cyl(g, px, 0.1, pz, 0.07, 0.07, 2.9, 5, WHITE);
      g.lathe(px, 2.4, pz, [[2.3, 0], [1.3, 0.5], [0, 0.85]], 8, [0xd84a52, 0xf0ece2, 0x24708c, 0xe0a030][i % 4]);
      g.lathe(px, 0.1, pz, [[0.1, 0.72], [1, 0.72], [1, 0.8], [0, 0.8]], 8, 0xe8e2d2);
      for (const a of [0.6, 2.7, 4.8]) g.lathe(px + Math.cos(a) * 1.6, 0.1, pz + Math.sin(a) * 1.6, [[0.36, 0], [0.28, 0.45], [0, 0.47]], 6, 0xc9a070);
    }
  }
  towers.forEach((/** @type {[number, number]} */ [x, z], /** @type {number} */ i) => {
    const y0 = -entry.y;
    const [r, h] = i ? [11, 58] : [15, 80];
    g.lathe(x, y0, z, [[r + 9, -2], [r + 9, 3.4], [r + 7.5, 4.2], [0, 4.2]], 24, CONC);
    farG.lathe(x, y0, z, [[r + 9, -2], [r + 9, 4.2], [0, 4.2]], 10, CONC);
    for (let k = 0; k < 10; k++) {
      const [a, b] = [k / 10, (k + 1) / 10];
      const at = (/** @type {number} */ u) => r * (1 - 0.72 * u ** 1.3);
      for (const [acc, segs] of /** @type {[GeoAcc, number][]} */ ([[g, 24], [farG, 9]])) acc.lathe(x, y0 + 4, z, [[at(a), h * a], [at(b), h * b]], segs, k % 2 ? 0x2f86b8 : WHITE);
    }
    g.lathe(x, y0 + 4, z, [[r * 0.28, h], [0, h + 1.5]], 14, STEEL);
    for (let k = 0; k < 8; k++) box(glow, x + Math.cos(k * 0.785) * (r + 8), y0 + 4.9, z + Math.sin(k * 0.785) * (r + 8), 0.6, 0.9, 0.6, 0xffe8b4);
  });
}

const PASTELS = [0xe8c8a4, 0xd89a84, 0x9ec4c0, 0xe6dcc2, 0xb8c89a, 0xc8a8c0, 0xe0b860, 0xa8bcd4];
const SIGNS = [0xff5a78, 0x3ad0ff, 0xffc830, 0x7aff9a, 0xff8a3a, 0xf0f4ff];

/** A row of shops side by side, their fronts to +z. @param {Ctx} ctx @param {number} cx @param {number} cz @param {number} len @param {number} d @param {number} yaw @param {number} seed */
function shopRow({ g, glow, farG, farGlow }, cx, cz, len, d, yaw, seed) {
  const n = Math.round(len / 8.5);
  const w = len / n;
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => rotPt(cx, cz, yaw, x, y, z);
  const put = (/** @type {GeoAcc} */ acc, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ sx, /** @type {number} */ sy, /** @type {number} */ sz, /** @type {number} */ hex) => {
    const p = at(x, y, z);
    box(acc, p[0], p[1], p[2], sx, sy, sz, hex, 1, yaw);
  };
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * w;
    const q = seed + i * 3;
    const h = 5.6 + hash(q) * 2.6;
    const hex = PASTELS[Math.floor(hash(q + 1) * 8)];
    const sign = SIGNS[Math.floor(hash(q + 2) * 6)];
    const f = d / 2;
    put(g, x, h / 2, 0, w - 0.15, h, d, hex);
    put(g, x, 0.25, f + 0.06, w - 0.1, 0.5, 0.2, 0x7c766a);
    put(farG, x, h / 2, 0, w, h, d, hex);
    put(farGlow, x, 1.9, f + 0.1, w - 1.6, 2.4, 0.1, 0xffe4b0);
    // The shop window: lit, with goods before the light and bars round the panes.
    put(glow, x - 1, 1.85, f + 0.05, w - 3.4, 2.5, 0.06, 0xffe6b8);
    for (let k = 0; k < 4; k++) put(g, x - w / 2 + 1.5 + k * 1.15, 1.05 + 0.3 * hash(q + k), f + 0.12, 0.42, 0.9 + 0.7 * hash(q + k + 4), 0.12, PASTELS[(q + k * 3) % 8]);
    for (const k of [0, 0.5, 1]) put(g, x - w / 2 + 0.75 + k * (w - 3.5), 1.85, f + 0.14, 0.12, 2.7, 0.14, 0x33302c);
    put(g, x + w / 2 - 1.25, 1.35, f + 0.08, 1.3, 2.6, 0.12, 0x3a2c22);
    put(glow, x + w / 2 - 1.25, 1.7, f + 0.15, 0.8, 1.5, 0.04, 0xffd898);
    // A striped awning, the name above it.
    for (let k = 0; k < 8; k++) {
      const [a, b] = [x - w / 2 + 0.4 + (k * (w - 0.8)) / 8, x - w / 2 + 0.4 + ((k + 1) * (w - 0.8)) / 8];
      g.quad(at(a, 2.75, f + 1.6), at(b, 2.75, f + 1.6), at(b, 3.5, f + 0.1), at(a, 3.5, f + 0.1), k % 2 ? WHITE : hash(q + 6) > 0.5 ? 0xb83a34 : 0x2c6a7c, 0.9, 1.05);
    }
    put(g, x, 4.1, f + 0.12, w - 1.4, 0.95, 0.2, 0x2a2a30);
    put(glow, x, 4.1, f + 0.25, w * (0.35 + 0.3 * hash(q + 7)), 0.42, 0.05, sign);
    if (hash(q + 8) > 0.45) {
      const [a, b, c] = [at(x - w / 2, h, f + 0.2), at(x + w / 2, h, f + 0.2), at(x, h + 2.3, f + 0.2)];
      const [a2, b2, c2] = [at(x - w / 2, h, -f), at(x + w / 2, h, -f), at(x, h + 2.3, -f)];
      g.tri(a, b, c, hex, 1);
      g.tri(b2, a2, c2, hex, 0.8);
      g.quad(b, b2, c2, c, 0x8a4a38, 0.9, 1.1);
      g.quad(a2, a, c, c2, 0x8a4a38, 0.8, 1);
      g.ellipsoid(...at(x, h + 0.85, f + 0.24), 0.5, 0.5, 0.12, 8, 6, 0x4a3a30);
    } else {
      put(g, x, h + 0.35, f - 0.1, w, 0.8, 0.5, WHITE);
      put(g, x, h + 0.1, 0, w, 0.2, d, 0x6a665e);
      put(g, x + 1.5, h + 0.8, -f * 0.4, 2, 1.2, 1.4, 0x9aa0a4);
    }
  }
}

/** @param {Ctx} ctx */
function outlets(ctx) {
  const { g, glow, farG, farGlow, entry } = ctx;
  const { squares, mall, pylon } = entry.props;
  for (const { lx, lz, clock, seed } of squares) {
    shopRow(ctx, lx, lz + 32, 92, 12, Math.PI, seed);
    shopRow(ctx, lx - 40, lz - 8, 60, 12, Math.PI / 2, seed + 50);
    shopRow(ctx, lx + 40, lz - 8, 60, 12, -Math.PI / 2, seed + 90);
    for (let i = 0; i < 7; i++) flat(g, lx, lz - 32 + i * 9, 62, 0.5, 0.11, 0xb86a4a);
    // The fountain, and over it the clock tower or an arbor.
    g.lathe(lx, 0, lz, [[4.6, 0], [4.6, 0.8], [4, 0.8], [4, 0.5]], 18, 0xc8bea8);
    g.lathe(lx, 0, lz, [[4, 0.62], [0, 0.62]], 18, 0x2f86a8);
    if (clock) {
      const tier = (/** @type {number} */ y, /** @type {number} */ h, /** @type {number} */ w, /** @type {number} */ hex) => { box(g, lx, y + h / 2, lz, w, h, w, hex); box(farG, lx, y + h / 2, lz, w, h, w, hex); box(g, lx, y + h, lz, w + 0.7, 0.4, w + 0.7, WHITE); };
      tier(0, 13, 3.6, 0xe6dcc2);
      tier(13, 4.6, 4.2, 0xd89a84);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        box(glow, lx + dx * 2.14, 15.3, lz + dz * 2.14, dx ? 0.08 : 2.8, 2.8, dz ? 0.08 : 2.8, 0xfff2cc);
        box(g, lx + dx * 2.2, 15.8, lz + dz * 2.2, 0.14, 1.1, 0.14, 0x20201e);
        for (const k of [-1, 1]) box(g, lx + dx * 1.84 + dz * k * 1.6, 6.5, lz + dz * 1.84 + dx * k * 1.6, 0.3, 13, 0.3, WHITE);
      }
      g.lathe(lx, 17.8, lz, [[3.4, 0], [1.2, 3.4], [0.3, 6], [0, 7.4]], 8, 0x3c7a70);
      farG.lathe(lx, 17.8, lz, [[3.4, 0], [0, 7.4]], 5, 0x3c7a70);
    } else {
      for (let k = 0; k < 6; k++) cyl(g, lx + Math.cos(k * 1.047) * 3.4, 0.6, lz + Math.sin(k * 1.047) * 3.4, 0.22, 0.18, 5, 6, WHITE);
      g.lathe(lx, 5.5, lz, [[4.4, 0], [4.4, 0.4], [2.6, 2], [0, 3]], 12, 0x9a4a38);
    }
    // Strings of lamps from side to side.
    for (let k = 0; k < 5; k++) {
      const z = lz - 28 + k * 11;
      const p = (/** @type {number} */ u) => /** @type {V3} */ ([lx - 33 + u * 66, 7 - 3.6 * u * (1 - u), z]);
      for (let i = 0; i < 10; i++) {
        bar(g, p(i / 10), p((i + 1) / 10), 0.03, 0x24262a, 3);
        const q = p((i + 0.5) / 10);
        glow.ellipsoid(q[0], q[1] - 0.2, q[2], 0.17, 0.22, 0.17, 5, 4, SIGNS[(i + k) % 3 === 0 ? 2 : 5]);
      }
    }
    for (const [dx, dz] of [[-16, 8], [16, 8], [-16, -12], [16, -12]]) {
      g.lathe(lx + dx, 0, lz + dz, [[1.8, 0], [2, 0.7], [1.5, 0.7], [0, 0.55]], 8, 0xa8583c);
      g.ellipsoid(lx + dx, 1.7, lz + dz, 1.4, 1.2, 1.4, 8, 5, 0x4a7038);
      box(g, lx + dx, 0.45, lz + dz + 3.4, 2.6, 0.14, 0.7, 0x8a5c38);
    }
  }
  if (mall) {
    const [x, z] = mall;
    const f = z + 23;
    for (const acc of [g, farG]) {
      box(acc, x, 8, z - 1, 102, 16, 44, 0xd9d2c4);
      box(acc, x - 32, 9.4, z, 34, 18.8, 46.6, 0xc8b49a);
      box(acc, x + 32, 9.4, z, 34, 18.8, 46.6, 0xb8c4c6);
    }
    for (let k = -1; k <= 1; k += 2) {
      for (let i = 0; i < 9; i++) box(g, x + k * 32 - 15 + i * 3.75, 10.4, f + 0.8, 0.5, 15, 0.9, k < 0 ? 0x8a5c40 : 0x5c7480);
      for (let i = 0; i < 4; i++) box(glow, x + k * 32 - 11.5 + i * 7.6, 2.1, f + 0.42, 6.2, 3, 0.1, [0xc89a60, 0xe0b878, 0xa8c0c4, 0xd8a870][(i + k + 1) % 4]);
      box(g, x + k * 32, 4.3, f + 1.6, 34, 0.5, 3.4, WHITE);
      box(glow, x + k * 32, 4, f + 1.8, 32, 0.12, 0.3, 0xfff4dc);
      box(g, x + k * 32, 15.6, f + 1.4, 20, 4.4, 0.5, 0x23262c);
      box(glow, x + k * 32, 15.6, f + 1.7, k < 0 ? 15 : 12, 1.9, 0.1, k < 0 ? 0xff4a78 : 0x3ad0ff);
      box(farGlow, x + k * 32, 15.6, f + 1.7, 14, 2, 0.1, k < 0 ? 0xff4a78 : 0x3ad0ff);
    }
    // The glass hall: a round vault, lit from inside, its ribs before the light.
    for (let i = 0; i < 12; i++) {
      const p = (/** @type {number} */ u, /** @type {number} */ r, /** @type {number} */ pz) => /** @type {V3} */ ([x + Math.cos(u) * r, Math.sin(u) * r * 1.42, pz]);
      const [a, b] = [(i / 12) * Math.PI, ((i + 1) / 12) * Math.PI];
      // Panes in three rows, each lit a little otherwise, the floors of the hall behind them.
      for (let k = 0; k < 3; k++) {
        const [r0, r1] = [k * 4.87, (k + 1) * 4.87];
        const warm = 0.34 + 0.4 * hash(i * 7 + k * 13);
        glow.quad(p(a, r0, f + 5), p(b, r0, f + 5), p(b, r1, f + 5), p(a, r1, f + 5), k === 2 ? 0x7fb4c4 : 0xe8b878, warm, warm * 0.72);
        bar(g, p(a, r1, f + 5.15), p(b, r1, f + 5.15), 0.12, WHITE, 4);
      }
      glow.quad(p(a, 14.6, z - 20), p(a, 14.6, f + 5), p(b, 14.6, f + 5), p(b, 14.6, z - 20), 0x9adbe6, 0.55, 0.7);
      farGlow.tri([x, 0, f + 5], p(a, 14.6, f + 5), p(b, 14.6, f + 5), 0xffe2b0);
      farG.quad(p(a, 14.6, z - 20), p(a, 14.6, f + 5), p(b, 14.6, f + 5), p(b, 14.6, z - 20), 0x7ab0ba, 0.8, 1);
      for (const pz of [-18, -8, 2, 12, 27.6]) bar(g, p(a, 14.9, z + pz), p(b, 14.9, z + pz), 0.3, WHITE, 5);
      bar(g, p(a, 14.8, z - 20), p(a, 14.8, f + 5), 0.16, WHITE, 4);
      bar(g, [x + Math.cos(a) * 2.6, Math.sin(a) * 3.7, f + 5.15], p(a, 14.6, f + 5.15), 0.13, WHITE, 4);
    }
    for (const y of [6.2, 11.4]) {
      box(g, x, y, f + 5.2, 2 * 14.4 * Math.sqrt(1 - (y / 20.7) ** 2), 0.5, 0.5, 0x3a4650);
      for (let k = -4; k <= 4; k++) box(g, x + k * 2.3 + 0.8 * hash(k + y), y + 1, f + 5.2, 0.42, 1.5, 0.2, 0x2a2e34);
    }
    box(g, x, 22.6, f + 4.6, 17, 2.8, 0.6, 0x23262c);
    box(glow, x, 22.6, f + 4.95, 14, 1.5, 0.1, 0xffd23c);
    box(g, x, 3.4, f + 6.6, 15, 0.4, 4, STEEL);
    box(glow, x, 1.6, f + 5.3, 9, 3, 0.1, 0xfff4e0);
    for (const dx of [-4.5, -1.5, 1.5, 4.5]) box(g, x + dx, 1.6, f + 5.4, 0.2, 3.2, 0.2, STEEL);
  }
  if (pylon) {
    const [x, z] = pylon;
    for (const k of [-1, 1]) box(g, x + k * 1.9, 13, z, 0.6, 26, 0.6, STEEL);
    [0xff4a78, 0x3ad0ff, 0xffc830, 0x7aff9a].forEach((hex, i) => {
      box(g, x, 23.4 - i * 4, z, 5.4, 3.4, 0.8, 0xf4f2ec);
      for (const k of [-1, 1]) box(glow, x, 23.4 - i * 4, z + k * 0.44, 4.6, 2.5, 0.06, hex);
      box(farGlow, x, 23.4 - i * 4, z, 5.2, 3.2, 0.8, hex);
    });
  }
}

/** A yacht on the water at y, its bow to `yaw`. @param {GeoAcc} g @param {GeoAcc} glow @param {number} x @param {number} y @param {number} z @param {number} k which way @param {number} n */
function yacht(g, glow, x, y, z, k, n) {
  const L = 11 + 4 * hash(n);
  const own = new GeoAcc();
  const lit = new GeoAcc();
  hull(own, 0, 0, L, L * 0.3, 0, 1.3, hash(n + 1) > 0.6 ? 0x24405c : WHITE, 0xb08858);
  own.ellipsoid(0, 1.5, -L * 0.02, L * 0.095, 0.9, L * 0.2, 10, 6, WHITE);
  lit.ellipsoid(0, 1.66, L * 0.03, L * 0.1, 0.42, L * 0.165, 10, 4, 0x5c8a9c);
  if (hash(n + 2) > 0.35) {
    bar(own, [0, 1.3, L * 0.08], [0, 1.3 + L * 1.15, L * 0.08], 0.09, 0xd8dcdc);
    own.loft([[0, 2.6, L * 0.06], [0, 2.5, -L * 0.36]], [0.26, 0.2], 6, [0x24405c, 0xb83a34, 0xf0ece2][n % 3]);
    bar(own, [0, 1.3 + L * 1.1, L * 0.08], [0, 2.1, L * 0.5], 0.025, 0x3a3e42, 3);
    bar(own, [0, 1.3 + L * 1.1, L * 0.08], [0, 1.5, -L * 0.48], 0.025, 0x3a3e42, 3);
  } else {
    own.ellipsoid(0, 2.7, -L * 0.06, L * 0.085, 0.75, L * 0.12, 9, 5, WHITE);
    lit.ellipsoid(0, 2.85, -L * 0.03, L * 0.089, 0.32, L * 0.11, 9, 4, 0x5c8a9c);
  }
  for (const [from, to] of [[own, g], [lit, glow]]) {
    const at = to.pos.length;
    for (let i = 0; i < from.pos.length; i += 3) to.pos.push(x + k * from.pos[i], y + from.pos[i + 1], z + k * from.pos[i + 2]);
    for (let i = 0; i < from.nrm.length; i += 3) to.nrm.push(k * from.nrm[i], from.nrm[i + 1], k * from.nrm[i + 2]);
    to.col.push(...from.col);
    if (to.pos.length - at !== from.pos.length) throw new Error('yacht');
  }
}

/** @param {Ctx} ctx */
function marinaBay({ g, glow, farG, farGlow, entry }) {
  const { basin, water: y, hotel, light } = entry.props;
  if (basin) {
    const [x, z] = basin;
    for (const k of [-1, 1]) { box(g, x + k * 39, y / 2, z, 3, y + 1.6, 60, CONC); box(g, x, y / 2, z + k * 29, 81, y + 1.6, 3, CONC, 0.95); }
    box(g, x, y + 0.45, z, 74, 0.35, 2.6, 0x9a7248);
    for (let i = 0; i < 9; i++) {
      const px = x - 33 + i * 8.2;
      for (const k of [-1, 1]) {
        box(g, px, y + 0.4, z + k * 9, 1, 0.25, 15, 0x9a7248);
        cyl(g, px, y, z + k * 16.6, 0.24, 0.2, 2.2, 6, 0x5a4a3a);
        box(glow, px, y + 0.95, z + k * 2.4, 0.22, 0.7, 0.22, 0xffeab8);
        if (i < 8 && hash(i * 5 + k) > 0.12) yacht(g, glow, px + 4.1, y + 0.02, z + k * 10.5, k, i * 7 + k + 3);
      }
      box(farG, px, y + 1, z, 2, 1.6, 34, WHITE);
    }
  }
  if (hotel) {
    // A sail: straight at the back, its front swells out and thins to the top.
    const [x, z] = hotel;
    const H = 116;
    const N = 32;
    const wide = (/** @type {number} */ u) => 23 * Math.cos(u * 1.42) ** 0.62 + 1;
    const deep = (/** @type {number} */ u) => 10 * Math.cos(u * 1.3) ** 0.7 + 1;
    const plan = (/** @type {number} */ u, /** @type {number} */ grow) => {
      /** @type {V3[]} */
      const out = [];
      const [w, d] = [wide(u) + grow, deep(u) + grow];
      const right = x + 21 + grow;
      for (let i = 0; i <= 9; i++) {
        const a = (i / 9) * Math.PI;
        out.push([right - w * 2 * (0.5 - 0.5 * Math.cos(a)), 0, z + d * Math.sin(a) ** 0.8]);
      }
      for (let i = 1; i < 9; i++) {
        const a = Math.PI - (i / 9) * Math.PI;
        out.push([right - w * 2 * (0.5 - 0.5 * Math.cos(a)), 0, z - d * 0.62 * Math.sin(a) ** 0.8]);
      }
      return out;
    };
    for (let f = 0; f < N; f++) {
      const [u, y, h] = [f / N, 6 + (f * (H - 6)) / N, (H - 6) / N];
      const line = plan(u, 0);
      g.extrudeLoop(plan(u, 0.35), y - 0.35, y + 0.35, WHITE);
      g.extrudeLoop(line, y + 0.3, y + h, 0x6a8494, f === N - 1);
      if (f % 4 === 0) {
        farG.extrudeLoop(line, y, y + h * 4, 0x8fa4b0, f === N - 4);
        farGlow.extrudeLoop(plan(u, 0.3), y + 1, y + 2.6, 0xffdc9c, false);
      }
      for (let i = 0; i < line.length; i++) {
        const [a, b] = [line[i], line[(i + 1) % line.length]];
        const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const n = Math.floor(len / 2.3);
        for (let k = 0; k < n; k++) {
          if (hash(f * 91 + i * 7 + k * 3) > 0.42) continue;
          const at = (/** @type {number} */ t, /** @type {number} */ yy) => /** @type {V3} */ ([a[0] + (b[0] - a[0]) * t + ((b[2] - a[2]) / len) * 0.1, yy, a[2] + (b[2] - a[2]) * t - ((b[0] - a[0]) / len) * 0.1]);
          const [t0, t1] = [(k + 0.14) / n, (k + 0.86) / n];
          glow.quad(at(t0, y + 0.8), at(t1, y + 0.8), at(t1, y + h - 0.5), at(t0, y + h - 0.5), hash(f + i + k * 11) > 0.75 ? 0xcfeaf4 : 0xffd898, 0.8 + 0.3 * hash(k + f), 1);
        }
      }
    }
    const mast = x + 20.5;
    g.loft([[mast, 0, z], [mast, H, z], [mast, H + 12, z]], [1.5, 1.2, 0.25], 10, WHITE);
    farG.loft([[mast, 0, z], [mast, H + 10, z]], [1.6, 0.6], 5, WHITE);
    // The hall at its foot, and a roof over the way in.
    g.extrudeLoop(plan(0, 2.4), 0, 0.9, CONC);
    glow.extrudeLoop(plan(0, -0.6), 0.9, 5.4, 0xffdca0, false);
    for (const p of plan(0, 0.6)) cyl(g, p[0], 0.8, p[2], 0.5, 0.42, 5, 7, WHITE);
    farG.extrudeLoop(plan(0, 0), 0, 6, 0xd8c8a0, false);
    g.lathe(x, 4.4, z + 15, [[7, 0], [7, 0.5], [3, 1.3], [0, 1.5]], 16, WHITE);
    for (const k of [-1, 1]) cyl(g, x + k * 4.6, 0, z + 18, 0.3, 0.26, 4.5, 7, STEEL);
  }
  if (light) {
    const [x, z] = light;
    for (const [acc, segs] of /** @type {[GeoAcc, number][]} */ ([[g, 16], [farG, 7]])) for (let k = 0; k < 5; k++) acc.lathe(x, 0.6, z, [[3.2 - k * 0.24, k * 3.5], [2.96 - k * 0.24, (k + 1) * 3.5]], segs, k % 2 ? WHITE : RED);
    g.lathe(x, 0, z, [[4.6, 0], [4.6, 0.6], [0, 0.6]], 16, CONC);
    g.lathe(x, 18, z, [[1.9, 0], [3.1, 0.4], [3.1, 0.7], [0, 0.7]], 16, STEEL);
    glow.lathe(x, 18.7, z, [[1.5, 0], [1.5, 2.6]], 12, 0xfff2c0);
    for (let k = 0; k < 8; k++) bar(g, [x + Math.cos(k * 0.785) * 1.6, 18.7, z + Math.sin(k * 0.785) * 1.6], [x + Math.cos(k * 0.785) * 1.6, 21.3, z + Math.sin(k * 0.785) * 1.6], 0.07, STEEL, 4);
    g.lathe(x, 21.3, z, [[2, 0], [1.2, 1], [0, 1.9]], 12, RED);
  }
}

/** An outrigger boat, its keel at y, along x. @param {GeoAcc} g @param {number} x @param {number} y @param {number} z @param {number} n */
function bangka(g, x, y, z, n) {
  const hex = [0x2f8ab0, 0xd84a3a, 0xf0c040, 0x3a9a6a][n % 4];
  g.loft([[x - 5.6, y + 1.5, z], [x - 4, y + 0.75, z], [x, y + 0.55, z], [x + 4, y + 0.75, z], [x + 5.8, y + 1.9, z]], [0.08, 0.5, 0.66, 0.5, 0.06], 8, hex);
  box(g, x, y + 1.06, z, 8.4, 0.16, 1.16, 0xe8dcc0);
  for (const k of [-1, 1]) {
    g.loft([[x - 4, y + 0.42, z + k * 3.1], [x, y + 0.3, z + k * 3.2], [x + 4.2, y + 0.55, z + k * 3.1]], [0.1, 0.15, 0.08], 5, 0xc8a868);
    for (const dx of [-2.4, 2.2]) g.loft([[x + dx, y + 1.2, z], [x + dx, y + 1.35, z + k * 1.8], [x + dx, y + 0.42, z + k * 3.15]], [0.09, 0.09, 0.08], 4, 0xb89458);
  }
  for (const dx of [-1.8, 1.6]) for (const k of [-1, 1]) bar(g, [x + dx, y + 1, z + k * 0.6], [x + dx, y + 2.7, z + k * 0.6], 0.05, 0xc8a868, 4);
  g.quad([x - 2.2, y + 2.6, z - 0.9], [x + 2, y + 2.6, z - 0.9], [x + 2, y + 2.85, z], [x - 2.2, y + 2.85, z], [0x3a78b0, 0xe06a3a, 0x4a9a5a][n % 3]);
  g.quad([x - 2.2, y + 2.85, z], [x + 2, y + 2.85, z], [x + 2, y + 2.6, z + 0.9], [x - 2.2, y + 2.6, z + 0.9], [0x3a78b0, 0xe06a3a, 0x4a9a5a][n % 3], 0.85);
}

/** @param {Ctx} ctx */
function islaTala({ g, glow, farG, farGlow, entry }) {
  const { chapel, court, huts, racks, afloat } = entry.props;
  for (const [i, [x, z, k]] of huts.entries()) {
    // Bamboo legs, a floor, walls of woven mat, a steep roof of palm leaves in three layers.
    for (const dx of [-3, 0, 3]) for (const dz of [-2.6, 2.6]) bar(g, [x + dx, 0, z + dz], [x + dx, 4.6, z + dz], 0.13, 0xb08a50, 5);
    box(g, x, 1.7, z, 7, 0.2, 6, 0x8a6238);
    box(g, x, 3, z, 5.8, 2.5, 5, [0xc8a468, 0xb8945a, 0xd0b078][i % 3]);
    for (let q = 0; q < 6; q++) for (const s of [-1, 1]) box(g, x - 2.5 + q, 3, z + s * 2.54, 0.1, 2.5, 0.06, 0x8a6a3c);
    for (const s of [-1, 1]) box(glow, x + s * 1.4, 3.1, z + 2.56, 1.1, 1.1, 0.05, 0xffc470);
    box(glow, x + k * 2.93, 2.9, z, 0.05, 2, 1.2, 0xe8a050);
    for (let q = 0; q < 5; q++) box(g, x + k * (3.8 + q * 0.42), 1.5 - q * 0.33, z, 0.42, 0.12, 1.5, 0x9a7040);
    for (let q = 0; q < 3; q++) {
      const [y0, y1, w0, w1] = [3.9 + q * 1.05, 5.5 + q * 0.95, 4.3 - q * 1.15, 2.7 - q * 1.15];
      for (const s of [-1, 1]) {
        g.quad([x - w0, y0, z + s * (3.9 - q * 1.05)], [x + w0, y0, z + s * (3.9 - q * 1.05)], [x + Math.max(0.6, w1), y1, z + s * Math.max(0, 2.2 - q * 1.1)], [x - Math.max(0.6, w1), y1, z + s * Math.max(0, 2.2 - q * 1.1)], 0x8a7444, 0.72 + q * 0.12, 0.95 + q * 0.05, s < 0);
        g.quad([x + s * w0, y0, z - 3.9 + q * 1.05], [x + s * w0, y0, z + 3.9 - q * 1.05], [x + s * Math.max(0.6, w1), y1, z + Math.max(0, 2.2 - q * 1.1)], [x + s * Math.max(0.6, w1), y1, z - Math.max(0, 2.2 - q * 1.1)], 0x7c683c, 0.72 + q * 0.12, 0.95, s > 0);
      }
    }
    box(farG, x, 3.6, z, 7, 4.6, 6, 0x9a7e48);
  }
  if (chapel) {
    const [x, z] = chapel;
    for (const acc of [g, farG]) {
      box(acc, x, 3.6, z + 1, 11, 7.2, 20, 0xe8dcc0);
      acc.quad([x - 6.2, 6.8, z - 9.4], [x - 6.2, 6.8, z + 11.6], [x, 10.6, z + 11.6], [x, 10.6, z - 9.4], 0xa8483a, 0.85, 1);
      acc.quad([x + 6.2, 6.8, z + 11.6], [x + 6.2, 6.8, z - 9.4], [x, 10.6, z - 9.4], [x, 10.6, z + 11.6], 0xa8483a, 0.95, 1.08);
      box(acc, x, 7, z - 10.4, 4.4, 14, 4, 0xe0d2b0);
      acc.lathe(x, 14, z - 10.4, [[2.9, 0], [2.9, 0.4], [2, 1.4], [0.9, 2.6], [0, 3.2]], acc === g ? 12 : 6, 0xa8483a);
    }
    // The stepped front, its round window, the bell in its arch, a cross.
    for (const [w, y, h] of [[13, 3.9, 7.8], [10, 8.6, 1.8], [7, 10.2, 1.6]]) box(g, x, y, z - 9.5, w, h, 0.9, 0xf0e6cc);
    for (const k of [-1, 1]) {
      for (const dx of [2.8, 5.8]) cyl(g, x + k * dx, 0, z - 10.1, 0.42, 0.36, 7.4, 8, 0xd8c8a0);
      g.lathe(x + k * 6, 7.8, z - 9.5, [[0.5, 0], [0.5, 1], [0, 2.2]], 6, 0xd8c8a0);
      for (let i = 0; i < 4; i++) { box(glow, x + k * 5.55, 4, z - 4 + i * 4, 0.1, 2.6, 1.2, [0xff9a50, 0x6ac8e0, 0xffd860, 0xe07aa0][i]); box(g, x + k * 5.8, 2.6, z - 6 + i * 4, 0.9, 5.2, 0.8, 0xd8c8a0); }
    }
    box(g, x, 1.9, z - 12.5, 2.4, 3.8, 0.2, 0x5a3822);
    glow.ellipsoid(x, 7.2, z - 12.46, 0.9, 0.9, 0.1, 12, 6, 0xffc860);
    box(g, x, 11.6, z - 12.45, 1.6, 2.4, 0.1, 0x2a221c);
    g.lathe(x, 10.8, z - 12.7, [[0.6, 0], [0.42, 0.5], [0.3, 1], [0, 1.2]], 9, 0xb88a3a);
    box(g, x, 18.4, z - 10.4, 0.2, 2.6, 0.2, 0xf4ecd8);
    box(g, x, 18.7, z - 10.4, 1.3, 0.2, 0.2, 0xf4ecd8);
    box(farGlow, x, 4, z + 1, 11.2, 2, 16, 0xe0a050);
  }
  if (court) {
    const [x, z] = court;
    const mark = (/** @type {number} */ dx, /** @type {number} */ dz, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ hex) => flat(g, x + dx, z + dz, w, d, 0.1, hex);
    mark(0, 0, 14.4, 27, 0x3a7a5a);
    for (const k of [-1, 1]) {
      flat(g, x, z + k * 10.6, 4.8, 5.8, 0.12, 0xb84a38);
      flat(g, x + k * 7.2, z, 0.12, 27, 0.14, WHITE);
      flat(g, x, z + k * 13.5, 14.4, 0.12, 0.14, WHITE);
      bar(g, [x, 0, z + k * 14.6], [x, 3.6, z + k * 14.2], 0.16, STEEL, 6);
      box(g, x, 3.8, z + k * 13.2, 1.9, 1.2, 0.08, WHITE);
      box(g, x, 3.6, z + k * 13.15, 0.7, 0.5, 0.1, 0xd84a3a);
      for (let i = 0; i < 10; i++) { const [a, b] = [i * 0.628, (i + 1) * 0.628]; const p = (/** @type {number} */ q, /** @type {number} */ r, /** @type {number} */ y) => /** @type {V3} */ ([x + Math.cos(q) * r, y, z + k * 12.85 + Math.sin(q) * r]); bar(g, p(a, 0.24, 3.3), p(b, 0.24, 3.3), 0.025, 0xff6a2a, 4); bar(g, p(a, 0.24, 3.3), p(b, 0.15, 2.9), 0.012, WHITE, 3); }
      bar(g, [x + k * 8.6, 0, z], [x + k * 8.6, 8.6, z], 0.14, STEEL, 6);
      box(glow, x + k * 8.2, 8.6, z, 0.5, 0.3, 1.6, 0xfff6e0);
      for (let i = 0; i < 3; i++) box(g, x + k * 8.4, 0.4 + i * 0.4, z - 7 + i * 7, 0.7, 0.14, 4.6, 0x9a7040);
    }
    flat(g, x, z, 14.4, 0.12, 0.14, WHITE);
  }
  racks.forEach((/** @type {[number, number]} */ [x, z], /** @type {number} */ i) => {
    for (const dx of [-2.6, 2.6]) for (const k of [-1, 1]) bar(g, [x + dx, 0, z + k * 0.8], [x + dx, 1, z - k * 0.4], 0.1, 0x8a6a3c, 4);
    bangka(g, x, 0.55, z, i);
  });
  afloat.forEach((/** @type {[number, number]} */ [x, z], /** @type {number} */ i) => bangka(g, x, -entry.y - 0.35, z, i + 1));
  // Strings of little flags between the huts.
  for (let i = 0; i + 1 < huts.length; i++) {
    const [a, b] = [huts[i], huts[i + 1]];
    if (Math.sign(a[0]) !== Math.sign(b[0]) || Math.hypot(a[0] - b[0], a[1] - b[1]) > 40) continue;
    const p = (/** @type {number} */ u) => /** @type {V3} */ ([a[0] + (b[0] - a[0]) * u, 6 - 5 * u * (1 - u), a[1] + (b[1] - a[1]) * u]);
    for (let j = 0; j < 14; j++) {
      const [q, r] = [p(j / 14), p((j + 1) / 14)];
      bar(g, q, r, 0.02, 0x2a2a2a, 3);
      const m = p((j + 0.5) / 14);
      g.tri([q[0], q[1], q[2]], [r[0], r[1], r[2]], [m[0], m[1] - 0.6, m[2]], [0xe8483a, 0xf0c040, 0x3a8ac0, 0x4aa860, 0xe87ab0][j % 5]);
    }
  }
}

registerIsleBuilder('isla-tala', islaTala);
registerIsleBuilder('container-isle', containerIsle);
registerIsleBuilder('gas-terminal', gasTerminal);
registerIsleBuilder('umihotaru', umihotaru);
registerIsleBuilder('shirahama-outlets', outlets);
registerIsleBuilder('marina-bay', marinaBay);
