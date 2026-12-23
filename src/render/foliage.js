/**
 * Procedural foliage atlases. One 1024 by 1024 sheet of sixteen 256 px tiles painted on canvas: eight cutout
 * leaf clumps, a fern, two opaque leaf masses for the dark heart of a crown and five barks, all in neutral greys
 * tinted by vertex color. And the far trees: every shape of every species rasterized from its own geometry and
 * the first sheet, so that the two-card cross has the color, height and outline of the tree it stands for.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { cachedTexture, makeCanvas } from './textures.js';

/** Leaf and bark atlas dimensions, pixels. */
export const FOLIAGE_SIZE = { w: 1024, h: 1024, tile: 256, cols: 4, rows: 4 };
/** Far-card atlas dimensions, pixels: a tile for each of four shapes of eleven species. */
export const FAR_SIZE = { w: 1024, h: 1536, tileW: 128, tileH: 256, cols: 8, rows: 6, pad: 3 };
/** Tile names in atlas order (left to right, top row first). */
export const FOLIAGE_TILES = /** @type {const} */ ([
  'broad', 'zelkova', 'ginkgo', 'maple',
  'cedar', 'pine', 'bamboo', 'grass',
  'fern', 'mass', 'needles', 'culm',
  'bark', 'barkSugi', 'barkBirch', 'barkPine',
]);
/** @typedef {typeof FOLIAGE_TILES[number]} FoliageTile */

/** The tiles without a hole in them. */
export const OPAQUE_TILES = new Set(['mass', 'needles', 'culm', 'bark', 'barkSugi', 'barkBirch', 'barkPine']);

/** Five neutral leaf tones, dark to light, so vertex color carries the species hue cleanly. */
export const FOLIAGE_TONES = ['#8b8e8a', '#a8aba6', '#c4c7c1', '#dcdfd9', '#f3f5f1'];
/** The leaves behind the lit ones: they close the clump and give it depth. */
const DEEP_TONES = ['#5e615b', '#70736d', '#83867f'];
const TWIG_TONES = ['#5e605d', '#747673'];

/** @type {Partial<Record<FoliageTile, number>>} */
const TILE_LEAVES = { broad: 720, zelkova: 760, ginkgo: 700, maple: 560, cedar: 560, pine: 260, bamboo: 170, grass: 72 };

/** @param {number} tile @param {number} [inset] */
export function foliageUv(tile, inset = 0.002) {
  const { cols, rows } = FOLIAGE_SIZE;
  const col = tile % cols;
  const row = Math.floor(tile / cols);
  const u0 = col / cols + inset;
  const u1 = (col + 1) / cols - inset;
  const v1 = 1 - row / rows - inset;
  const v0 = 1 - (row + 1) / rows + inset;
  return [u0, v0, u1, v1];
}

/** @param {CanvasRenderingContext2D} g @param {[number, number][]} pts @param {number} minX @param {number} minY @param {number} maxX @param {number} maxY */
function fillPoly(g, pts, minX, minY, maxX, maxY) {
  const cl = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => (v < lo ? lo : v > hi ? hi : v);
  g.beginPath();
  g.moveTo(cl(pts[0][0], minX, maxX), cl(pts[0][1], minY, maxY));
  for (let i = 1; i < pts.length; i++) g.lineTo(cl(pts[i][0], minX, maxX), cl(pts[i][1], minY, maxY));
  g.closePath();
  g.fill();
}

/** @param {[number, number][]} shape @param {number} cx @param {number} cy @param {number} ang @param {number} sx @param {number} sy @returns {[number, number][]} */
function placeShape(shape, cx, cy, ang, sx, sy) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return shape.map(([lx, ly]) => {
    const px = lx * sx;
    const py = ly * sy;
    return [cx + px * c - py * s, cy + px * s + py * c];
  });
}

/** @type {[number, number][]} */
const BROAD_LEAF = [
  [0, -0.55], [0.28, -0.22], [0.34, 0.14], [0.2, 0.42], [0, 0.56],
  [-0.2, 0.42], [-0.34, 0.14], [-0.28, -0.22],
];
/** @type {[number, number][]} */
const ZELKOVA_LEAF = [
  [0, -0.6], [0.22, -0.34], [0.16, -0.24], [0.28, -0.05], [0.2, 0.08],
  [0.24, 0.24], [0.11, 0.42], [0, 0.58], [-0.11, 0.42], [-0.24, 0.24],
  [-0.2, 0.08], [-0.28, -0.05], [-0.16, -0.24], [-0.22, -0.34],
];
/** @type {[number, number][]} */
const GINKGO_LEAF = [
  [0, 0.5], [-0.14, 0.12], [-0.52, -0.18], [-0.4, -0.46], [-0.14, -0.5],
  [0, -0.24], [0.14, -0.5], [0.4, -0.46], [0.52, -0.18], [0.14, 0.12],
];
/** @type {[number, number][]} */
const MAPLE_LEAF = [
  [0, 0.48], [-0.08, 0.12], [-0.44, 0.22], [-0.22, 0.02], [-0.54, -0.18],
  [-0.18, -0.18], [-0.28, -0.48], [-0.08, -0.28], [0, -0.62], [0.08, -0.28],
  [0.28, -0.48], [0.18, -0.18], [0.54, -0.18], [0.22, 0.02], [0.44, 0.22],
  [0.08, 0.12],
];
/** @type {[number, number][]} */
const CEDAR_LEAF = [
  [0, -0.58], [0.24, -0.26], [0.5, -0.06], [0.22, 0.14], [0.42, 0.36],
  [0, 0.6], [-0.42, 0.36], [-0.22, 0.14], [-0.5, -0.06], [-0.24, -0.26],
];
/** @type {[number, number][]} */
const BAMBOO_LEAF = [
  [0, -0.78], [0.11, -0.34], [0.14, 0.06], [0.09, 0.46], [0, 0.72],
  [-0.09, 0.46], [-0.14, 0.06], [-0.11, -0.34],
];

/**
 * Radial ragged envelope multiplier per angle so leaf clusters never read as circles or squares.
 * @param {number} a @param {number} phase
 */
function ragged(a, phase) {
  return 0.66 + 0.18 * Math.sin(a * 3 + phase) + 0.12 * Math.sin(a * 5 - phase * 1.4) + 0.08 * Math.cos(a * 7 + phase * 0.7);
}

/** @param {CanvasRenderingContext2D} g @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} w @param {string} style */
function drawTwig(g, x0, y0, x1, y1, w, style) {
  g.strokeStyle = style;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

/**
 * Draws one leaf-clump tile inside `[ox, oy, size, size]` using only portable canvas primitives.
 * Nothing touches the tile border (at least 5.5 % margin on all four edges).
 * @param {CanvasRenderingContext2D} g
 * @param {FoliageTile} name
 * @param {number} ox @param {number} oy @param {number} size @param {number} seed
 * @returns {{ leaves: number, twigs: number }}
 */
export function drawLeafTile(g, name, ox, oy, size, seed) {
  const rng = makeRng(seed);
  const pad = Math.max(2, Math.round(size * 0.055));
  const minX = ox + pad;
  const minY = oy + pad;
  const maxX = ox + size - pad;
  const maxY = oy + size - pad;
  const cx = ox + size * 0.5;
  const cy = oy + size * 0.5;
  const phase = rng.range(0, Math.PI * 2);
  const count = TILE_LEAVES[name];
  const s = size / 256;
  let twigs = 0;

  if (name === 'grass') {
    const baseY = maxY - 2 * s;
    const stems = 5;
    for (let i = 0; i < stems; i++) {
      const bx = cx + rng.range(-size * 0.24, size * 0.24);
      const tx = bx + rng.range(-26 * s, 26 * s);
      const ty = minY + rng.range(24 * s, 68 * s);
      drawTwig(g, bx, baseY, tx, ty, Math.max(1, 2.2 * s), TWIG_TONES[i % TWIG_TONES.length]);
      twigs++;
    }
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const bx = cx + rng.range(-size * 0.34, size * 0.34);
      const h = rng.range(size * 0.34, size * 0.84) * (0.72 + 0.28 * Math.sin(t * Math.PI));
      const sway = (bx - cx) * rng.range(0.2, 0.72) + rng.range(-28 * s, 28 * s);
      const midX = bx + sway * 0.42;
      const midY = baseY - h * 0.56;
      const tipX = bx + sway;
      const tipY = baseY - h;
      const bw = rng.range(4.2 * s, 9.0 * s);
      const tone = FOLIAGE_TONES[Math.min(4, Math.max(0, Math.floor((rng.next() + (h / size - 0.55) * 0.6) * 5)))];
      g.fillStyle = tone;
      fillPoly(
        g,
        [
          [bx - bw, baseY],
          [midX - bw * 0.55, midY],
          [tipX, tipY],
          [midX + bw * 0.55, midY],
          [bx + bw, baseY],
        ],
        minX, minY, maxX, maxY,
      );
    }
    return { leaves: count, twigs };
  }

  if (name === 'cedar') {
    const topY = minY + 8 * s;
    const sprays = 13;
    for (const deep of [true, false]) {
      for (let i = 0; i < sprays; i++) {
        const frac = i / (sprays - 1);
        const a = (frac - 0.5) * 1.7 + rng.range(-0.08, 0.08);
        const len = size * (0.86 - Math.abs(frac - 0.5) * 0.62) * rng.range(0.9, 1.02);
        const x0 = cx + (frac - 0.5) * 70 * s;
        const x1 = x0 + Math.sin(a) * len * 0.62;
        const y1 = topY + Math.cos(a) * len;
        if (deep) {
          drawTwig(g, x0, topY + 4 * s, x1, y1, Math.max(1, 3 * s), TWIG_TONES[i % 2]);
          twigs++;
        }
        const n = Math.round(count / sprays / 2);
        for (let k = 0; k < n; k++) {
          const t = (k + rng.next()) / n;
          const side = k % 2 ? 1 : -1;
          const px = x0 + (x1 - x0) * t;
          const py = topY + (y1 - topY) * t;
          const along = Math.atan2(y1 - topY, x1 - x0) - Math.PI / 2;
          const ang = along + side * rng.range(0.35, 0.9);
          const l = rng.range(19, 31) * s * (1 - t * 0.35);
          g.fillStyle = deep ? rng.pick(DEEP_TONES) : FOLIAGE_TONES[Math.min(4, Math.floor(rng.next() * 3.2 + t * 2))];
          fillPoly(g, placeShape(CEDAR_LEAF, px + side * l * 0.2, py + l * 0.3, ang, l * (deep ? 0.62 : 0.42), l), minX, minY, maxX, maxY);
        }
      }
    }
    return { leaves: count, twigs };
  }

  if (name === 'fern') {
    const fronds = 7;
    let leaves = 0;
    for (let i = 0; i < fronds; i++) {
      const a = (i / (fronds - 1) - 0.5) * 2.3 + rng.range(-0.1, 0.1);
      const len = size * rng.range(0.6, 0.84) * (1 - Math.abs(a) * 0.14);
      let px = cx;
      let py = maxY - 4 * s;
      const steps = 13;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const bend = a * (0.55 + t * 0.75);
        const nx = Math.min(maxX, Math.max(minX, px + (Math.sin(bend) * len) / steps));
        const ny = Math.min(maxY, py - (Math.cos(bend) * len) / steps);
        drawTwig(g, px, py, nx, ny, Math.max(1, 2.4 * s), TWIG_TONES[0]);
        const l = 40 * s * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.16));
        for (const side of [-1, 1]) {
          g.fillStyle = FOLIAGE_TONES[Math.min(4, Math.floor(rng.next() * 3 + t * 2))];
          fillPoly(g, placeShape(BAMBOO_LEAF, nx + Math.cos(bend) * side * l * 0.45, ny + Math.sin(bend) * side * l * 0.45, bend + side * 1.15, 26 * s, l * 0.8), minX, minY, maxX, maxY);
          leaves++;
        }
        px = nx;
        py = ny;
      }
      twigs++;
    }
    return { leaves, twigs };
  }

  if (name === 'bamboo') {
    const stems = 5;
    for (let i = 0; i < stems; i++) {
      const sx = cx + (i - 2) * 24 * s;
      const sy0 = minY + 10 * s + rng.range(0, 18 * s);
      const ex = sx + rng.range(-34 * s, 34 * s);
      const ey = sy0 + rng.range(84 * s, 152 * s);
      drawTwig(g, sx, sy0, ex, ey, Math.max(1, 2.2 * s), TWIG_TONES[i % 2]);
      twigs++;
    }
    for (let i = 0; i < count; i++) {
      const group = rng.int(0, stems - 1);
      const gx = cx + (group - 2) * 22 * s + rng.range(-26 * s, 26 * s);
      const gy = minY + 26 * s + rng.range(0, size * 0.56);
      const ang = rng.range(-0.62, 0.62) + (group - 2) * 0.1;
      const len = rng.range(48 * s, 96 * s);
      const wid = rng.range(16 * s, 28 * s);
      const lift = 1 - (gy - minY) / size;
      g.fillStyle = FOLIAGE_TONES[Math.min(4, Math.max(0, Math.floor((rng.next() + (lift - 0.5) * 0.6) * 5)))];
      fillPoly(g, placeShape(BAMBOO_LEAF, gx, gy, ang, wid, len), minX, minY, maxX, maxY);
    }
    return { leaves: count, twigs };
  }

  if (name === 'pine') {
    const hubs = 26;
    /** @type {[number, number][]} */
    const pts = [];
    for (let i = 0; i < hubs; i++) {
      const a = i * 2.39996 + rng.range(-0.3, 0.3);
      const r = size * 0.36 * Math.sqrt(rng.next()) * (0.4 + ragged(a, phase));
      const hx = cx + Math.cos(a) * r;
      const hy = cy + Math.sin(a) * r;
      pts.push([hx, hy]);
      drawTwig(g, cx, cy, hx, hy, Math.max(1, 3.0 * s), TWIG_TONES[i % 2]);
      twigs++;
    }
    for (let i = 0; i < count; i++) {
      const hub = pts[i % hubs];
      const a = rng.range(0, Math.PI * 2);
      const dist = rng.range(0, 16 * s);
      const sx = hub[0] + Math.cos(a) * dist;
      const sy = hub[1] + Math.sin(a) * dist;
      const na = a + rng.range(-0.5, 0.5);
      const len = rng.range(18 * s, 34 * s);
      const wid = rng.range(3 * s, 5 * s);
      g.fillStyle = i < count * 0.35 ? rng.pick(DEEP_TONES) : FOLIAGE_TONES[Math.min(4, Math.max(0, Math.floor((rng.next() + (0.5 - (sy - minY) / size) * 0.5) * 5)))];
      for (const delta of [-0.14, 0, 0.14]) {
        const ca = na + delta;
        const ex = sx + Math.cos(ca) * len;
        const ey = sy + Math.sin(ca) * len;
        const nx = -Math.sin(ca) * wid * 0.45;
        const ny = Math.cos(ca) * wid * 0.45;
        fillPoly(g, [[sx - nx, sy - ny], [sx + nx, sy + ny], [ex, ey]], minX, minY, maxX, maxY);
      }
    }
    return { leaves: count, twigs };
  }

  const shape = name === 'zelkova' ? ZELKOVA_LEAF : name === 'ginkgo' ? GINKGO_LEAF : name === 'maple' ? MAPLE_LEAF : BROAD_LEAF;
  const maxR = size * 0.43;
  const reach = (/** @type {number} */ a) => maxR * Math.min(1, ragged(a, phase) + 0.24);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rng.range(-0.28, 0.28);
    drawTwig(g, cx, cy, cx + Math.cos(a) * reach(a) * 0.95, cy + Math.sin(a) * reach(a) * 0.95, Math.max(1, 3 * s), TWIG_TONES[i % 2]);
    twigs++;
  }
  const big = name === 'maple' ? 1.25 : name === 'zelkova' ? 0.9 : 1;
  const deep = Math.round(count * 0.4);
  for (let i = 0; i < count; i++) {
    const dark = i < deep;
    const a = i * 2.39996 + rng.range(-0.3, 0.3);
    const r = reach(a) * Math.sqrt(dark ? (i + 0.5) / deep : rng.next()) * (dark ? 0.9 : 1);
    const lx = cx + Math.cos(a) * r;
    const ly = cy + Math.sin(a) * r;
    const lift = 0.5 - (ly - minY) / size;
    const sz = (dark ? rng.range(19, 28) : rng.range(9, 17)) * s * big;
    g.fillStyle = dark ? rng.pick(DEEP_TONES) : FOLIAGE_TONES[Math.min(4, Math.max(0, Math.floor((rng.next() + lift * 0.8) * 5)))];
    fillPoly(g, placeShape(shape, lx, ly, a + rng.range(-1.2, 1.2), sz, sz * (name === 'zelkova' ? 1.3 : 1)), minX, minY, maxX, maxY);
  }
  return { leaves: count, twigs };
}

/**
 * Draws one tile without holes: a mass of leaves or needles, or a bark, in greys.
 * @param {CanvasRenderingContext2D} g
 * @param {FoliageTile} name
 * @param {number} ox @param {number} oy @param {number} size @param {number} seed
 */
export function drawSolidTile(g, name, ox, oy, size, seed) {
  const rng = makeRng(seed);
  const s = size / 256;
  const x1 = ox + size;
  const y1 = oy + size;
  const grey = (/** @type {number} */ v) => `rgb(${v | 0},${v | 0},${(v * 0.97) | 0})`;
  g.fillStyle = grey(name === 'mass' || name === 'needles' ? 62 : name === 'barkBirch' ? 226 : 150);
  g.fillRect(ox, oy, size, size);
  const put = (/** @type {[number, number][]} */ pts, /** @type {string} */ style) => {
    g.fillStyle = style;
    fillPoly(g, pts, ox, oy, x1, y1);
  };
  if (name === 'mass' || name === 'needles') {
    for (let i = 0; i < 1500; i++) {
      const lit = i / 1500;
      const sz = rng.range(12, 22) * s;
      const shape = name === 'mass' ? BROAD_LEAF : CEDAR_LEAF;
      put(placeShape(shape, ox + rng.next() * size, oy + rng.next() * size, rng.range(0, 6.28), sz * (name === 'mass' ? 1 : 0.6), sz * 1.2), grey(64 + lit * rng.range(30, 170)));
    }
    return;
  }
  if (name === 'barkBirch') {
    for (let i = 0; i < 90; i++) {
      const x = ox + rng.next() * size;
      const y = oy + rng.next() * size;
      const w = rng.range(10, 60) * s;
      const h = rng.range(1.5, i % 9 ? 4 : 14) * s;
      put([[x - w, y], [x, y - h], [x + w, y + h * 0.3], [x, y + h]], grey(rng.range(40, 130)));
    }
    return;
  }
  if (name === 'culm') {
    for (let i = 0; i < 8; i++) {
      const y = oy + ((i + 0.5) / 8) * size;
      put([[ox, y - 3 * s], [x1, y - 3 * s], [x1, y + 2 * s], [ox, y + 2 * s]], grey(236));
      put([[ox, y + 2 * s], [x1, y + 2 * s], [x1, y + 6 * s], [ox, y + 6 * s]], grey(84));
    }
    return;
  }
  if (name === 'barkPine') {
    for (let i = 0; i < 260; i++) {
      const x = ox + rng.next() * size;
      const y = oy + rng.next() * size;
      const w = rng.range(9, 20) * s;
      const h = rng.range(14, 34) * s;
      const plate = /** @type {[number, number][]} */ ([[x - w, y - h * 0.5], [x, y - h], [x + w, y - h * 0.4], [x + w * 0.8, y + h * 0.6], [x, y + h], [x - w, y + h * 0.5]]);
      put(plate.map(([a, b]) => /** @type {[number, number]} */ ([a + 3 * s, b + 4 * s])), grey(52));
      put(plate, grey(rng.range(120, 220)));
    }
    return;
  }
  const strands = name === 'barkSugi' ? 230 : 130;
  for (let i = 0; i < strands; i++) {
    const x = ox + rng.next() * size;
    const y = oy + rng.range(-0.2, 1) * size;
    const w = rng.range(1.5, name === 'barkSugi' ? 4 : 8) * s;
    const h = rng.range(50, 150) * s;
    const lean = rng.range(-10, 10) * s;
    put([[x - w, y], [x + w * 0.4, y - 6 * s], [x + w + lean, y + h], [x + lean, y + h + 8 * s]], grey(i % 3 ? rng.range(140, 226) : rng.range(44, 84)));
  }
}

/**
 * Floods RGB from opaque pixels into adjacent transparent (alpha === 0) pixels within each tile
 * so linear mipmaps never darken cutout edges. Leaves alpha strictly untouched.
 * @param {Uint8ClampedArray} data @param {number} w @param {number} h @param {number} tileW @param {number} tileH
 */
export function bleedAlphaRgb(data, w, h, tileW, tileH) {
  const cols = Math.floor(w / tileW);
  const rows = Math.floor(h / tileH);
  const dist = new Int32Array(tileW * tileH);
  const sr = new Uint8Array(tileW * tileH);
  const sg = new Uint8Array(tileW * tileH);
  const sb = new Uint8Array(tileW * tileH);
  const INF = 1 << 20;

  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const ox = tx * tileW;
      const oy = ty * tileH;
      let any = false;
      for (let y = 0; y < tileH; y++) {
        for (let x = 0; x < tileW; x++) {
          const i = y * tileW + x;
          const o = ((oy + y) * w + (ox + x)) * 4;
          if (data[o + 3] > 0) {
            dist[i] = 0;
            sr[i] = data[o];
            sg[i] = data[o + 1];
            sb[i] = data[o + 2];
            any = true;
          } else {
            dist[i] = INF;
          }
        }
      }
      if (!any) continue;
      for (let y = 0; y < tileH; y++) {
        for (let x = 0; x < tileW; x++) {
          const i = y * tileW + x;
          let d = dist[i];
          if (x > 0 && dist[i - 1] + 1 < d) {
            d = dist[i - 1] + 1;
            sr[i] = sr[i - 1];
            sg[i] = sg[i - 1];
            sb[i] = sb[i - 1];
          }
          if (y > 0 && dist[i - tileW] + 1 < d) {
            d = dist[i - tileW] + 1;
            sr[i] = sr[i - tileW];
            sg[i] = sg[i - tileW];
            sb[i] = sb[i - tileW];
          }
          dist[i] = d;
        }
      }
      for (let y = tileH - 1; y >= 0; y--) {
        for (let x = tileW - 1; x >= 0; x--) {
          const i = y * tileW + x;
          let d = dist[i];
          if (x < tileW - 1 && dist[i + 1] + 1 < d) {
            d = dist[i + 1] + 1;
            sr[i] = sr[i + 1];
            sg[i] = sg[i + 1];
            sb[i] = sb[i + 1];
          }
          if (y < tileH - 1 && dist[i + tileW] + 1 < d) {
            d = dist[i + tileW] + 1;
            sr[i] = sr[i + tileW];
            sg[i] = sg[i + tileW];
            sb[i] = sb[i + tileW];
          }
          dist[i] = d;
          const o = ((oy + y) * w + (ox + x)) * 4;
          if (data[o + 3] === 0 && d < INF) {
            data[o] = sr[i];
            data[o + 1] = sg[i];
            data[o + 2] = sb[i];
          }
        }
      }
    }
  }
}

/** @template {THREE.Texture} T @param {T} tex */
function configureAtlas(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Bytes of sRGB as linear light. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));

/** The leaf atlas shrunk to 64 px a tile (linear color, alpha), what the far trees are painted from. @type {Float32Array | null} */
let small = null;
const SMALL = 64;

/**
 * Averages the painted atlas down to `SMALL` px a tile, colors weighted by their alpha.
 * @param {Uint8ClampedArray} data @param {number} w @param {number} h
 */
function shrink(data, w, h) {
  const k = FOLIAGE_SIZE.tile / SMALL;
  const sw = w / k;
  const sh = h / k;
  const out = new Float32Array(sw * sh * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const o = (Math.floor(y / k) * sw + Math.floor(x / k)) * 4;
      const a = data[i + 3] / 255;
      for (let c = 0; c < 3; c++) out[o + c] += LINEAR[data[i + c]] * a;
      out[o + 3] += a;
    }
  }
  for (let o = 0; o < out.length; o += 4) {
    const a = out[o + 3];
    if (a > 0) for (let c = 0; c < 3; c++) out[o + c] /= a;
    out[o + 3] = a / (k * k);
  }
  return out;
}

/**
 * The shared leaf and bark atlas (linear filtered with mipmaps).
 * @returns {THREE.Texture}
 */
export function foliageAtlas() {
  return cachedTexture('foliage-atlas', () => {
    const { w, h, tile, cols } = FOLIAGE_SIZE;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d', { willReadFrequently: true });
    if (typeof g.clearRect === 'function') g.clearRect(0, 0, w, h);
    FOLIAGE_TILES.forEach((name, idx) => {
      const draw = OPAQUE_TILES.has(name) ? drawSolidTile : drawLeafTile;
      draw(g, name, (idx % cols) * tile, Math.floor(idx / cols) * tile, tile, 5100 + idx * 137);
    });
    if (typeof g.getImageData === 'function') {
      const img = g.getImageData(0, 0, w, h);
      small = shrink(img.data, w, h);
      bleedAlphaRgb(img.data, w, h, tile, tile);
      g.putImageData(img, 0, 0);
    }
    return configureAtlas(new THREE.CanvasTexture(c));
  });
}

/**
 * @typedef {{
 *   geo: THREE.BufferGeometry,
 *   bounds: { minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, halfW: number },
 * }} FarTreeSpec
 */

/**
 * Paints one tree, seen from +z, into its tile of `data`: every triangle with a depth test, textured from the
 * shrunk leaf atlas (plain white without one, as in Node).
 * @param {Uint8ClampedArray} data the far atlas, RGBA
 * @param {number} index tile index
 * @param {FarTreeSpec} spec
 */
export function bakeFarTile(data, index, spec) {
  const { w, tileW, tileH, cols, pad } = FAR_SIZE;
  const ox = (index % cols) * tileW;
  const oy = Math.floor(index / cols) * tileH;
  const iw = tileW - pad * 2;
  const ih = tileH - pad * 2;
  const { halfW, minY, maxY } = spec.bounds;
  const pos = spec.geo.attributes.position.array;
  const col = spec.geo.attributes.color.array;
  const uv = spec.geo.attributes.uv.array;
  const depth = new Float32Array(tileW * tileH).fill(-Infinity);
  const sw = (FOLIAGE_SIZE.w / FOLIAGE_SIZE.tile) * SMALL;
  const sh = (FOLIAGE_SIZE.h / FOLIAGE_SIZE.tile) * SMALL;
  const px = [0, 0, 0];
  const py = [0, 0, 0];
  for (let t = 0; t < pos.length / 9; t++) {
    for (let k = 0; k < 3; k++) {
      px[k] = pad + ((pos[t * 9 + k * 3] + halfW) / (halfW * 2)) * iw;
      py[k] = pad + ((maxY - pos[t * 9 + k * 3 + 1]) / (maxY - minY)) * ih;
    }
    const area = (px[1] - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (py[1] - py[0]);
    if (Math.abs(area) < 1e-6) continue;
    const xa = Math.max(0, Math.floor(Math.min(px[0], px[1], px[2])));
    const xb = Math.min(tileW - 1, Math.ceil(Math.max(px[0], px[1], px[2])));
    const ya = Math.max(0, Math.floor(Math.min(py[0], py[1], py[2])));
    const yb = Math.min(tileH - 1, Math.ceil(Math.max(py[0], py[1], py[2])));
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const qx = x + 0.5;
        const qy = y + 0.5;
        const b1 = ((qx - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (qy - py[0])) / area;
        const b2 = ((px[1] - px[0]) * (qy - py[0]) - (qx - px[0]) * (py[1] - py[0])) / area;
        const b0 = 1 - b1 - b2;
        if (b0 < 0 || b1 < 0 || b2 < 0) continue;
        const z = b0 * pos[t * 9 + 2] + b1 * pos[t * 9 + 5] + b2 * pos[t * 9 + 8];
        const d = y * tileW + x;
        if (z <= depth[d]) continue;
        let r = 1;
        let g = 1;
        let b = 1;
        if (small) {
          const u = b0 * uv[t * 6] + b1 * uv[t * 6 + 2] + b2 * uv[t * 6 + 4];
          const v = b0 * uv[t * 6 + 1] + b1 * uv[t * 6 + 3] + b2 * uv[t * 6 + 5];
          const o = (Math.min(sh - 1, Math.floor((1 - v) * sh)) * sw + Math.min(sw - 1, Math.floor(u * sw))) * 4;
          if (small[o + 3] < 0.4) continue;
          r = small[o];
          g = small[o + 1];
          b = small[o + 2];
        }
        depth[d] = z;
        const o = ((oy + y) * w + ox + x) * 4;
        data[o] = 255 * Math.pow(Math.min(1, r * (b0 * col[t * 9] + b1 * col[t * 9 + 3] + b2 * col[t * 9 + 6])), 1 / 2.2);
        data[o + 1] = 255 * Math.pow(Math.min(1, g * (b0 * col[t * 9 + 1] + b1 * col[t * 9 + 4] + b2 * col[t * 9 + 7])), 1 / 2.2);
        data[o + 2] = 255 * Math.pow(Math.min(1, b * (b0 * col[t * 9 + 2] + b1 * col[t * 9 + 5] + b2 * col[t * 9 + 8])), 1 / 2.2);
        data[o + 3] = 255;
      }
    }
  }
}

/**
 * The far trees' atlas, one tile a spec in their order.
 * @param {FarTreeSpec[]} specs
 * @returns {THREE.Texture}
 */
export function farTreeAtlas(specs) {
  foliageAtlas();
  return cachedTexture('far-tree-atlas', () => {
    const { w, h, tileW, tileH } = FAR_SIZE;
    const data = new Uint8ClampedArray(w * h * 4);
    specs.forEach((spec, i) => bakeFarTile(data, i, spec));
    bleedAlphaRgb(data, w, h, tileW, tileH);
    const tex = new THREE.DataTexture(new Uint8Array(data.buffer), w, h);
    tex.needsUpdate = true;
    return configureAtlas(tex);
  });
}
