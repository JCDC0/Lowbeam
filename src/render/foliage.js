/**
 * Procedural foliage atlases drawn on canvas: one 1024 by 512 sheet of eight 256 px leaf-clump
 * tiles (broad, zelkova, ginkgo, maple, cedar, pine, bamboo, grass) in five neutral grey-white
 * tones tinted by vertex color, plus a 1024 by 256 sheet of per-species silhouettes projected
 * from each species' real 3D geometry for far two-card crosses.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { cachedTexture, makeCanvas } from './textures.js';

/** Leaf-clump atlas dimensions, pixels. */
export const FOLIAGE_SIZE = { w: 1024, h: 512, tile: 256, cols: 4, rows: 2 };
/** Far-card silhouette atlas dimensions, pixels. */
export const FAR_SIZE = { w: 1024, h: 256, tile: 128, cols: 8, rows: 2, pad: 4 };
/** Eight tile names in atlas order (left to right, top row then bottom row). */
export const FOLIAGE_TILES = /** @type {const} */ ([
  'broad',
  'zelkova',
  'ginkgo',
  'maple',
  'cedar',
  'pine',
  'bamboo',
  'grass',
]);
/** @typedef {typeof FOLIAGE_TILES[number]} FoliageTile */

/** Five neutral grey-white leaf tones so vertex color carries the species hue cleanly. */
export const FOLIAGE_TONES = ['#9ea19e', '#b5b8b4', '#cccfca', '#e1e4df', '#f3f5f1'];
const TWIG_TONES = ['#5e605d', '#747673'];

/** @type {Record<FoliageTile, number>} */
const TILE_LEAVES = {
  broad: 82,
  zelkova: 92,
  ginkgo: 76,
  maple: 72,
  cedar: 86,
  pine: 94,
  bamboo: 80,
  grass: 72,
};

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

/** @param {number} tile @param {number} [inset] */
export function farUv(tile, inset = 0.001) {
  const { cols, rows } = FAR_SIZE;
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
    const topY = minY + 12 * s;
    const sprays = 7;
    for (let i = 0; i < sprays; i++) {
      const frac = i / (sprays - 1);
      const a = (frac - 0.5) * 1.9 + rng.range(-0.14, 0.14);
      const len = (size * 0.44 - Math.abs(frac - 0.5) * size * 0.18) * rng.range(0.84, 1.06);
      const x1 = cx + Math.sin(a) * len * 1.1;
      const y1 = topY + Math.cos(a * 0.65) * len * 1.48;
      drawTwig(g, cx + (frac - 0.5) * 24 * s, topY + 6 * s, x1, y1, Math.max(1, 3.0 * s), TWIG_TONES[i % 2]);
      twigs++;
    }
    for (let i = 0; i < count; i++) {
      const spread = rng.range(-1, 1);
      const along = Math.pow(rng.next(), 0.78);
      const sx = cx + spread * (16 + along * 86) * s + rng.range(-8 * s, 8 * s);
      const sy = topY + (12 + along * 184) * s + Math.abs(spread) * 14 * s;
      const ang = spread * 0.68 + rng.range(-0.32, 0.32) + Math.PI * 0.5;
      const len = rng.range(24 * s, 44 * s) * (1 - along * 0.18);
      const wid = rng.range(8 * s, 14 * s);
      const toneIdx = Math.min(4, Math.max(0, Math.floor((rng.next() + (0.5 - along) * 0.6) * 5)));
      g.fillStyle = FOLIAGE_TONES[toneIdx];
      fillPoly(
        g,
        placeShape(
          [[0, -0.5], [0.22, -0.25], [0.46, -0.1], [0.22, 0.08], [0.38, 0.28], [0, 0.55], [-0.38, 0.28], [-0.22, 0.08], [-0.46, -0.1], [-0.22, -0.25]],
          sx, sy, ang, wid * 1.6, len,
        ),
        minX, minY, maxX, maxY,
      );
    }
    return { leaves: count, twigs };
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
    const hubs = 6;
    /** @type {[number, number][]} */
    const pts = [];
    for (let i = 0; i < hubs; i++) {
      const a = (i / hubs) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const r = size * rng.range(0.1, 0.25) * ragged(a, phase);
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
      const len = rng.range(30 * s, 58 * s);
      const wid = rng.range(3.2 * s, 5.4 * s);
      const tone = FOLIAGE_TONES[Math.min(4, Math.max(0, Math.floor((rng.next() + (0.5 - (sy - minY) / size) * 0.5) * 5)))];
      g.fillStyle = tone;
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
  const twigCount = name === 'zelkova' ? 7 : 6;
  /** @type {[number, number, number, number][]} */
  const branches = [];
  for (let i = 0; i < twigCount; i++) {
    const a = (i / twigCount) * Math.PI * 2 + rng.range(-0.28, 0.28);
    const len = size * 0.34 * ragged(a, phase);
    const x0 = cx + Math.cos(a + Math.PI) * 8 * s;
    const y0 = cy + Math.sin(a + Math.PI) * 8 * s;
    const x1 = cx + Math.cos(a) * len;
    const y1 = cy + Math.sin(a) * len;
    drawTwig(g, x0, y0, x1, y1, Math.max(1, 3.0 * s), TWIG_TONES[i % 2]);
    branches.push([x0, y0, x1, y1]);
    twigs++;
  }

  const leafLo = name === 'maple' ? 28 * s : name === 'ginkgo' ? 24 * s : name === 'zelkova' ? 22 * s : 26 * s;
  const leafHi = name === 'maple' ? 50 * s : name === 'ginkgo' ? 42 * s : name === 'zelkova' ? 40 * s : 46 * s;
  const maxR = size * 0.41;

  for (let i = 0; i < count; i++) {
    const useBranch = i < count * 0.6;
    let lx;
    let ly;
    let ang;
    if (useBranch) {
      const br = branches[i % branches.length];
      const t = rng.range(0.18, 1.05);
      lx = br[0] + (br[2] - br[0]) * t + rng.range(-20 * s, 20 * s);
      ly = br[1] + (br[3] - br[1]) * t + rng.range(-20 * s, 20 * s);
      ang = Math.atan2(br[3] - br[1], br[2] - br[0]) + Math.PI * 0.5 + rng.range(-1.25, 1.25);
    } else {
      const a = rng.range(0, Math.PI * 2);
      const r = maxR * Math.sqrt(rng.next()) * ragged(a, phase);
      lx = cx + Math.cos(a) * r;
      ly = cy + Math.sin(a) * r;
      ang = a + Math.PI * 0.5 + rng.range(-0.9, 0.9);
    }
    const radial = Math.min(1, Math.hypot(lx - cx, ly - cy) / maxR);
    const lift = 1 - (ly - minY) / size;
    const bias = (radial - 0.5) * 0.6 + (lift - 0.5) * 0.4;
    const toneIdx = Math.min(4, Math.max(0, Math.floor((rng.next() + bias) * 5)));
    const sz = rng.range(leafLo, leafHi);
    const aspect = name === 'zelkova' ? 1.18 : name === 'ginkgo' ? 0.94 : 1.0;
    g.fillStyle = FOLIAGE_TONES[toneIdx];
    fillPoly(g, placeShape(shape, lx, ly, ang, sz, sz * aspect), minX, minY, maxX, maxY);
  }
  return { leaves: count, twigs };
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

/** @param {THREE.CanvasTexture} tex */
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

/**
 * The shared 1024 by 512 leaf-clump atlas (8 tiles of 256 px, linear filtered with mipmaps).
 * @returns {THREE.Texture}
 */
export function foliageAtlas() {
  return cachedTexture('foliage-atlas', () => {
    const { w, h, tile, cols } = FOLIAGE_SIZE;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    if (typeof g.clearRect === 'function') g.clearRect(0, 0, w, h);
    FOLIAGE_TILES.forEach((name, idx) => {
      const ox = (idx % cols) * tile;
      const oy = Math.floor(idx / cols) * tile;
      drawLeafTile(g, name, ox, oy, tile, 5100 + idx * 137);
    });
    if (typeof g.getImageData === 'function') {
      const img = g.getImageData(0, 0, w, h);
      bleedAlphaRgb(img.data, w, h, tile, tile);
      g.putImageData(img, 0, 0);
    }
    return configureAtlas(new THREE.CanvasTexture(c));
  });
}

/**
 * @typedef {{
 *   index: number,
 *   tile: FoliageTile | null,
 *   wood: THREE.BufferGeometry | null,
 *   leaf: THREE.BufferGeometry | null,
 *   bounds: { minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, halfW: number },
 * }} FarTreeSpec
 */

/** @param {number} r @param {number} g @param {number} b @param {number} k */
function rgbStyle(r, g, b, k = 1) {
  const toByte = (/** @type {number} */ lin) => {
    const v = Math.min(1, Math.max(0, lin * k));
    return Math.round(Math.pow(v, 1 / 2.2) * 255);
  };
  return `rgb(${toByte(r)},${toByte(g)},${toByte(b)})`;
}

/** @type {[number, number][]} */
const CEDAR_LEAF = [
  [0, -0.58], [0.24, -0.26], [0.5, -0.06], [0.22, 0.14], [0.42, 0.36],
  [0, 0.6], [-0.42, 0.36], [-0.22, 0.14], [-0.5, -0.06], [-0.24, -0.26],
];
/** @type {[number, number][]} */
const PINE_LEAF = [
  [0, -0.68], [0.18, -0.24], [0.58, -0.32], [0.26, 0.04], [0.52, 0.38],
  [0.14, 0.22], [0, 0.62], [-0.14, 0.22], [-0.52, 0.38], [-0.26, 0.04],
  [-0.58, -0.32], [-0.18, -0.24],
];

/**
 * Projects one species' wood triangles and leaf cards onto a tile of `farTreeAtlas`.
 * @param {CanvasRenderingContext2D} g @param {FarTreeSpec} spec
 * @param {number} ox @param {number} oy @param {number} size @param {number} seed
 */
export function drawFarTile(g, spec, ox, oy, size, seed) {
  const rng = makeRng(seed);
  const pad = FAR_SIZE.pad;
  const inner = size - pad * 2;
  const minX = ox + pad;
  const maxX = ox + size - pad;
  const minY = oy + pad;
  const maxY = oy + size - pad;
  const { halfW, minY: by0, maxY: by1 } = spec.bounds;
  const spanW = Math.max(0.1, halfW * 2);
  const spanH = Math.max(0.1, by1 - by0);
  const sx = (/** @type {number} */ x) => minX + ((x + halfW) / spanW) * inner;
  const sy = (/** @type {number} */ y) => maxY - ((y - by0) / spanH) * inner;

  /** @type {{ z: number, draw: () => void }[]} */
  const items = [];
  if (spec.wood) {
    const pos = spec.wood.attributes.position;
    const col = spec.wood.attributes.color;
    for (let i = 0; i < pos.count; i += 3) {
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const r = (col.getX(i) + col.getX(i + 1) + col.getX(i + 2)) / 3;
      const gg = (col.getY(i) + col.getY(i + 1) + col.getY(i + 2)) / 3;
      const b = (col.getZ(i) + col.getZ(i + 1) + col.getZ(i + 2)) / 3;
      const shade = 0.85 + 0.15 * Math.min(1, Math.max(0, (pos.getY(i) - by0) / spanH));
      /** @type {[number, number][]} */
      const tri = [
        [sx(pos.getX(i)), sy(pos.getY(i))],
        [sx(pos.getX(i + 1)), sy(pos.getY(i + 1))],
        [sx(pos.getX(i + 2)), sy(pos.getY(i + 2))],
      ];
      const style = rgbStyle(r, gg, b, shade);
      items.push({
        z,
        draw: () => {
          g.fillStyle = style;
          fillPoly(g, tri, minX, minY, maxX, maxY);
        },
      });
    }
  }
  if (spec.leaf && spec.tile) {
    const pos = spec.leaf.attributes.position;
    const col = spec.leaf.attributes.color;
    const shape = spec.tile === 'zelkova'
      ? ZELKOVA_LEAF
      : spec.tile === 'ginkgo'
        ? GINKGO_LEAF
        : spec.tile === 'maple'
          ? MAPLE_LEAF
          : spec.tile === 'cedar'
            ? CEDAR_LEAF
            : spec.tile === 'pine'
              ? PINE_LEAF
              : spec.tile === 'bamboo'
                ? BAMBOO_LEAF
                : BROAD_LEAF;
    for (let i = 0; i < pos.count; i += 6) {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      let r = 0;
      let gg = 0;
      let b = 0;
      let lx0 = Infinity;
      let lx1 = -Infinity;
      let ly0 = Infinity;
      let ly1 = -Infinity;
      let lz0 = Infinity;
      let lz1 = -Infinity;
      for (let k = 0; k < 6; k++) {
        const px = pos.getX(i + k);
        const py = pos.getY(i + k);
        const pz = pos.getZ(i + k);
        cx += px;
        cy += py;
        cz += pz;
        lx0 = Math.min(lx0, px);
        lx1 = Math.max(lx1, px);
        ly0 = Math.min(ly0, py);
        ly1 = Math.max(ly1, py);
        lz0 = Math.min(lz0, pz);
        lz1 = Math.max(lz1, pz);
        r += col.getX(i + k);
        gg += col.getY(i + k);
        b += col.getZ(i + k);
      }
      cx /= 6;
      cy /= 6;
      cz /= 6;
      r /= 6;
      gg /= 6;
      b /= 6;
      const worldW = Math.max(lx1 - lx0, (lz1 - lz0) * 0.65);
      const cardW = Math.max(10, (worldW / spanW) * inner * 0.92);
      const cardH = Math.max(10, ((ly1 - ly0) / spanH) * inner * 0.92);
      const oxC = sx(cx);
      const oyC = sy(cy);
      const dots = 9;
      /** @type {{ x: number, y: number, a: number, sw: number, sh: number, style: string }[]} */
      const leaves = [];
      for (let d = 0; d < dots; d++) {
        const a = rng.range(0, Math.PI * 2);
        const rad = Math.sqrt(rng.next()) * 0.36;
        const tone = rng.range(0.76, 1.12);
        leaves.push({
          x: oxC + Math.cos(a) * cardW * rad,
          y: oyC + Math.sin(a) * cardH * rad,
          a: a + rng.range(-0.9, 0.9),
          sw: rng.range(cardW * 0.34, cardW * 0.58),
          sh: rng.range(cardH * 0.34, cardH * 0.58),
          style: rgbStyle(r, gg, b, tone),
        });
      }
      items.push({
        z: cz,
        draw: () => {
          for (const lf of leaves) {
            g.fillStyle = lf.style;
            fillPoly(g, placeShape(shape, lf.x, lf.y, lf.a, lf.sw, lf.sh), minX, minY, maxX, maxY);
          }
        },
      });
    }
  }
  items.sort((a, b) => a.z - b.z);
  for (const it of items) it.draw();
}

/**
 * The shared 1024 by 256 far-card silhouette atlas projected from each species' real geometry.
 * @param {FarTreeSpec[]} specs
 * @returns {THREE.Texture}
 */
export function farTreeAtlas(specs) {
  return cachedTexture('far-tree-atlas', () => {
    const { w, h, tile, cols } = FAR_SIZE;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    if (typeof g.clearRect === 'function') g.clearRect(0, 0, w, h);
    for (const spec of specs) {
      const ox = (spec.index % cols) * tile;
      const oy = Math.floor(spec.index / cols) * tile;
      drawFarTile(g, spec, ox, oy, tile, 7300 + spec.index * 193);
    }
    if (typeof g.getImageData === 'function') {
      const img = g.getImageData(0, 0, w, h);
      bleedAlphaRgb(img.data, w, h, tile, tile);
      g.putImageData(img, 0, 0);
    }
    return configureAtlas(new THREE.CanvasTexture(c));
  });
}
