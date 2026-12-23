/**
 * Textures drawn in code on small canvases. No image files ship with the game.
 * Every texture is sRGB, nearest-filtered when magnified, and cached by key.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { FONT } from './fonts.js';

/** @type {Map<string, THREE.Texture>} */
const cache = new Map();

/** @param {number} w @param {number} h */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Wraps a canvas as a texture.
 * @param {HTMLCanvasElement} c
 * @param {{ repeat?: boolean, mips?: boolean }} [opts]
 */
export function canvasTexture(c, { repeat = false, mips = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = mips ? THREE.NearestMipmapLinearFilter : THREE.NearestFilter;
  t.generateMipmaps = mips;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * @param {string} key
 * @param {() => THREE.Texture} make
 */
function cached(key, make) {
  let t = cache.get(key);
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

/** Dark tinted glass with two diagonal highlight streaks. */
export function glassTexture() {
  return cached('glass', () => {
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 32);
    grad.addColorStop(0, '#2a3442');
    grad.addColorStop(1, '#0e131b');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    g.strokeStyle = 'rgba(190, 210, 230, 0.55)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(10, -2);
    g.lineTo(-6, 34);
    g.stroke();
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(19, -2);
    g.lineTo(3, 34);
    g.stroke();
    return canvasTexture(c);
  });
}

/**
 * Wheel face: black sidewall ring around a light rim with dark gaps between spokes.
 * The rim material color tints the light parts, so one texture serves gold, chrome and
 * dark rims. uv (0.5, 0.5) is the wheel center and radius 0.5 is the tire edge.
 * @param {'rally' | 'muscle' | 'exotic'} style @param {number} [size] pixels a side; past 64 it is filtered smooth
 */
export function rimTexture(style, size = 64) {
  return cached(`rim-${style}-${size}`, () => {
    const S = 64;
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.scale(size / S, size / S);
    const m = S / 2;
    g.fillStyle = '#0c0c0c';
    g.fillRect(0, 0, S, S);
    const rimR = m * (style === 'muscle' ? 0.66 : 0.72);
    g.fillStyle = '#e6e6e6';
    g.beginPath();
    g.arc(m, m, rimR, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1a1a1a';
    const spokes = style === 'rally' ? 6 : style === 'muscle' ? 5 : 10;
    const inner = style === 'muscle' ? rimR * 0.38 : rimR * 0.3;
    const outer = rimR * 0.86;
    const gap = style === 'rally' ? 0.55 : style === 'muscle' ? 0.42 : 0.2;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + Math.PI / spokes;
      const span = (Math.PI / spokes) * gap * 2;
      g.beginPath();
      g.moveTo(m + Math.cos(a - span * 0.5) * inner, m + Math.sin(a - span * 0.5) * inner);
      g.arc(m, m, outer, a - span, a + span);
      g.lineTo(m + Math.cos(a + span * 0.5) * inner, m + Math.sin(a + span * 0.5) * inner);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#9a9a9a';
    g.beginPath();
    g.arc(m, m, rimR * 0.2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#555';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(m, m, rimR - 0.5, 0, Math.PI * 2);
    g.stroke();
    const t = canvasTexture(c, { mips: size > S });
    if (size > S) t.magFilter = THREE.LinearFilter;
    return t;
  });
}

/**
 * License plate with a short text. Wide plates are the long European shape.
 * @param {string} text @param {boolean} [wide] @param {string} [bg] @param {string} [ink]
 */
export function plateTexture(text, wide = false, bg = '#e8e6d8', ink = '#1d3a24') {
  return cached(`plate-${text}-${wide}-${bg}-${ink}`, () => {
    const w = wide ? 96 : 64;
    const h = wide ? 22 : 32;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2);
    g.fillStyle = ink;
    g.font = `bold ${wide ? 14 : 15}px ${FONT.mono}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
    return canvasTexture(c);
  });
}

/** A lamp flare: a hot core and a soft halo, in the red channel (psxFlare tints it). */
export function flareTexture() {
  return cached('flare', () => {
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgb(255,0,0)');
    grad.addColorStop(0.22, 'rgb(240,0,0)');
    grad.addColorStop(0.45, 'rgb(80,0,0)');
    grad.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const t = canvasTexture(c);
    t.magFilter = THREE.LinearFilter;
    return t;
  });
}

/** Soft dark ellipse for the blob shadow under a car. */
export function shadowTexture() {
  return cached('shadow', () => {
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 2, 16, 16, 16);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const t = canvasTexture(c);
    t.magFilter = THREE.LinearFilter;
    return t;
  });
}

/**
 * Speckled noise, used under road and terrain detail.
 * @param {string} key @param {number} size @param {string} base @param {[number, number, number][]} specks rgb triples
 * @param {number} density specks per pixel @param {number} seed
 */
export function noiseCanvas(key, size, base, specks, density, seed) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const rng = makeRng(seed);
  const n = Math.round(size * size * density);
  for (let i = 0; i < n; i++) {
    const [r, gg, b] = rng.pick(specks);
    const k = rng.range(0.8, 1.2);
    g.fillStyle = `rgb(${Math.min(255, r * k) | 0},${Math.min(255, gg * k) | 0},${Math.min(255, b * k) | 0})`;
    g.fillRect(rng.int(0, size - 1), rng.int(0, size - 1), 1, 1);
  }
  return c;
}

export { cached as cachedTexture };

/**
 * Draws the shared stylized asphalt base onto a canvas context: flat #55565b fill, low-contrast
 * 1 px aggregate specks (about half the contrast of the old 64 px noise), optional faint patches
 * and long hairline cracks wrapped across the tile edges.
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {number} h
 * @param {number} seed
 * @param {{ patches?: boolean, cracks?: boolean, wrapX?: boolean, wrapY?: boolean }} [opts]
 */
export function drawAsphaltBase(g, w, h, seed, { patches = true, cracks = true, wrapX = false, wrapY = true } = {}) {
  const rng = makeRng(seed);
  const img = g.createImageData(w, h);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 85;
    data[i + 1] = 86;
    data[i + 2] = 91;
    data[i + 3] = 255;
  }
  const specks = [[90, 91, 95], [80, 81, 86], [96, 95, 98], [75, 76, 81]];
  const n = Math.round(w * h * 0.48);
  for (let i = 0; i < n; i++) {
    const [r, gg, b] = rng.pick(specks);
    const k = rng.range(0.94, 1.06);
    const px = rng.int(0, w - 1);
    const py = rng.int(0, h - 1);
    const o = (py * w + px) * 4;
    data[o] = Math.min(255, r * k) | 0;
    data[o + 1] = Math.min(255, gg * k) | 0;
    data[o + 2] = Math.min(255, b * k) | 0;
  }
  g.putImageData(img, 0, 0);

  const offsets = [];
  for (const ox of wrapX ? [-w, 0, w] : [0]) {
    for (const oy of wrapY ? [-h, 0, h] : [0]) offsets.push([ox, oy]);
  }

  if (patches) {
    const count = Math.max(2, Math.round((w * h) / 28000));
    for (let i = 0; i < count; i++) {
      const pw = rng.int(Math.round(w * 0.14), Math.round(w * 0.34));
      const ph = rng.int(Math.round(h * 0.12), Math.round(h * 0.28));
      const px = rng.int(wrapX ? 0 : 12, Math.max(12, w - (wrapX ? 1 : pw + 12)));
      const py = rng.int(0, h - 1);
      g.fillStyle = rng.chance(0.55) ? 'rgba(66,67,72,0.18)' : 'rgba(104,105,110,0.12)';
      for (const [ox, oy] of offsets) {
        g.fillRect(px + ox, py + oy, pw, ph);
      }
    }
  }

  if (cracks) {
    const count = Math.max(2, Math.round(w / 110));
    g.strokeStyle = 'rgba(36,37,42,0.34)';
    g.lineWidth = 1;
    for (let i = 0; i < count; i++) {
      let x = rng.range(wrapX ? 0 : 20, wrapX ? w : w - 20);
      let y = rng.range(0, h);
      const pts = [[x, y]];
      const steps = rng.int(8, 14);
      const stepY = rng.range(h * 0.05, h * 0.1);
      const drift = rng.range(-3.5, 3.5);
      for (let s = 0; s < steps; s++) {
        x += drift + rng.range(-4, 4);
        y += stepY;
        if (!wrapX) x = Math.max(18, Math.min(w - 18, x));
        pts.push([x, y]);
      }
      for (const [ox, oy] of offsets) {
        g.beginPath();
        g.moveTo(pts[0][0] + ox, pts[0][1] + oy);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0] + ox, pts[k][1] + oy);
        g.stroke();
      }
    }
  }
}

/**
 * Plain tileable asphalt with no painted markings, used for junction patches so they match
 * the road ribbons in color, grain and wear.
 */
export function plainAsphaltTexture() {
  return cached('asphalt-plain', () => {
    const t = makeCanvas(256, 256);
    const g = t.getContext('2d');
    drawAsphaltBase(g, 256, 256, 17, { wrapX: true, wrapY: true });
    return canvasTexture(t, { repeat: true, mips: true });
  });
}

/**
 * Asphalt, 256 px across the road and 384 px along it. u spans the road edge to edge, one
 * tile is TILE meters long. Center line dashes and solid edge lines are painted in.
 */
export function asphaltTexture() {
  return cached('asphalt', () => {
    const W = 256;
    const H = 384;
    const t = makeCanvas(W, H);
    const g = t.getContext('2d');
    drawAsphaltBase(g, W, H, 11);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(56, 0, 32, H);
    g.fillRect(168, 0, 32, H);
    g.fillStyle = '#d8d6cc';
    g.fillRect(8, 0, 8, H);
    g.fillRect(240, 0, 8, H);
    g.fillStyle = '#e8e4d8';
    g.fillRect(124, 32, 8, 160);
    return canvasTexture(t, { repeat: true, mips: true });
  });
}

/**
 * Asphalt for a carriageway of `lanes` lanes: solid edge lines, a dashed line between
 * lanes and a darker band where the tires run. With `lanes` 0, only the edge lines (a ramp).
 * @param {number} lanes
 */
export function laneAsphaltTexture(lanes) {
  return cached(`asphalt-lanes-${lanes}`, () => {
    const W = 256;
    const H = 384;
    const t = makeCanvas(W, H);
    const g = t.getContext('2d');
    drawAsphaltBase(g, W, H, 11);
    const count = Math.max(1, lanes || 2);
    const lane = W / count;
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < count; i++) {
      const mid = lane * (i + 0.5);
      g.fillRect(mid - 36, 0, 20, H);
      g.fillRect(mid + 16, 0, 20, H);
    }
    g.fillStyle = '#d8d6cc';
    g.fillRect(8, 0, 8, H);
    g.fillRect(240, 0, 8, H);
    g.fillStyle = '#e8e4d8';
    for (let i = 1; i < lanes; i++) g.fillRect(Math.round(lane * i) - 4, 32, 8, 160);
    return canvasTexture(t, { repeat: true, mips: true });
  });
}

/** Loose gravel with two darker wheel ruts and a lighter crown of loose stones. */
export function gravelTexture() {
  return cached('gravel', () => {
    const t = noiseCanvas('gravel', 64, '#6b6050', [[112, 102, 88], [94, 85, 72], [126, 118, 104], [82, 74, 63]], 0.6, 12);
    const g = t.getContext('2d');
    g.fillStyle = 'rgba(30,24,18,0.28)';
    g.fillRect(14, 0, 9, 64);
    g.fillRect(41, 0, 9, 64);
    g.fillStyle = 'rgba(170,160,140,0.18)';
    g.fillRect(27, 0, 10, 64);
    g.fillRect(0, 0, 5, 64);
    g.fillRect(59, 0, 5, 64);
    return canvasTexture(t, { repeat: true, mips: true });
  });
}

/** Concrete slabs with joints, one tile per 4 m. */
export function concreteTexture() {
  return cached('concrete', () => {
    const t = noiseCanvas('concrete', 32, '#8c8b86', [[150, 148, 142], [120, 118, 112], [100, 98, 94]], 0.4, 13);
    const g = t.getContext('2d');
    g.fillStyle = '#5c5b58';
    g.fillRect(0, 0, 32, 1);
    g.fillRect(0, 0, 1, 32);
    return canvasTexture(t, { repeat: true, mips: true });
  });
}

/**
 * Sidewalk paving, one 4 m tile: 30 cm pavers in three close greys with darker joints, a yellow
 * tactile strip along the middle and faint stains. u runs across the sidewalk; the road ribbons
 * lay v at 12 m a unit, so it repeats three times.
 */
export function sidewalkTexture() {
  return cached('sidewalk', () => {
    const c = makeCanvas(128, 128);
    const g = c.getContext('2d');
    g.fillStyle = '#74736f';
    g.fillRect(0, 0, 128, 128);
    const rng = makeRng(13);
    const at = (/** @type {number} */ i) => Math.round((i * 128) / 13);
    for (let j = 0; j < 13; j++) {
      for (let i = 0; i < 13; i++) {
        g.fillStyle = rng.pick(['#8c8b86', '#898883', '#908f89']);
        g.fillRect(at(i) + 1, at(j) + 1, at(i + 1) - at(i) - 1, at(j + 1) - at(j) - 1);
      }
    }
    g.fillStyle = '#b8a03c';
    g.fillRect(59, 0, 10, 128);
    g.fillStyle = '#9c862c';
    for (let y = 1; y < 128; y += 4) for (let x = 60; x < 68; x += 3) g.fillRect(x, y, 2, 2);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = 'rgba(50,46,40,0.07)';
      g.beginPath();
      g.arc(rng.int(8, 120), rng.int(8, 120), rng.int(3, 8), 0, Math.PI * 2);
      g.fill();
    }
    const t = canvasTexture(c, { repeat: true, mips: true });
    t.repeat.set(1, 3);
    return t;
  });
}

/** Corrugated sheet metal for warehouses and sheds: vertical ribs, a little rust and grime. */
export function metalTexture() {
  return cached('metal', () => {
    const c = makeCanvas(64, 64);
    const g = c.getContext('2d');
    g.fillStyle = '#9aa0a4';
    g.fillRect(0, 0, 64, 64);
    for (let x = 0; x < 64; x += 4) {
      g.fillStyle = '#b4babd';
      g.fillRect(x, 0, 1, 64);
      g.fillStyle = '#7c8286';
      g.fillRect(x + 2, 0, 1, 64);
    }
    const rng = makeRng(31);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(120,80,50,0.25)' : 'rgba(40,40,40,0.2)';
      g.fillRect(rng.int(0, 63), rng.int(20, 63), rng.int(1, 3), rng.int(4, 18));
    }
    return canvasTexture(c, { repeat: true, mips: true });
  });
}

/** A roller shutter: horizontal slats, darker at the bottom. One tile is one door. */
export function shutterTexture() {
  return cached('shutter', () => {
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    g.fillStyle = '#8a8e92';
    g.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y += 2) {
      g.fillStyle = '#6a6e72';
      g.fillRect(0, y, 32, 1);
    }
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 26, 32, 6);
    g.fillStyle = '#3c3f42';
    g.fillRect(0, 0, 1, 32);
    g.fillRect(31, 0, 1, 32);
    return canvasTexture(c, { repeat: true, mips: true });
  });
}

/** Gravel and dirt for road skirts. */
export function shoulderTexture() {
  return cached('shoulder', () => canvasTexture(noiseCanvas('shoulder', 32, '#57503f', [[90, 82, 66], [70, 62, 50], [110, 104, 92]], 0.6, 14), { repeat: true, mips: true }));
}

/**
 * Light grey that modulates the terrain vertex colors: soft mottling at two scales and a fine
 * grain, tileable, so green ground reads as grass and grey as packed earth.
 */
export function terrainTexture() {
  return cached('terrain', () => {
    const S = 128;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rng = makeRng(15);
    /** Smooth tileable value noise on a grid of `n` cells across the texture. @param {number} n */
    const layer = (n) => {
      const v = Array.from({ length: n * n }, () => rng.next() - 0.5);
      const k = n / S;
      const ease = (/** @type {number} */ t) => t * t * (3 - 2 * t);
      return (/** @type {number} */ x, /** @type {number} */ y) => {
        const i = Math.floor(x * k);
        const j = Math.floor(y * k);
        const fx = ease(x * k - i);
        const fy = ease(y * k - j);
        const q = (/** @type {number} */ a, /** @type {number} */ b) => v[((j + b) % n) * n + ((i + a) % n)];
        return (q(0, 0) * (1 - fx) + q(1, 0) * fx) * (1 - fy) + (q(0, 1) * (1 - fx) + q(1, 1) * fx) * fy;
      };
    };
    const broad = layer(8);
    const fine = layer(32);
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const l = 208 + broad(x, y) * 44 + fine(x, y) * 36 + (rng.next() - 0.5) * 30;
        const o = (y * S + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = l;
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return canvasTexture(c, { repeat: true, mips: true });
  });
}

/** Pixels of one bay (3 m) and one floor on a 256 px facade. */
const BAY = 32;
const WARM = ['#ffcf7a', '#ffd99a', '#ffbe5c', '#f0e0b0'];
const COOL = ['#bcd6ff', '#9ec2ff', '#d8e8ff'];
/** Share of windows lit at night, by front. */
const LIT = { wall: 0.38, wallBand: 0.22, wallTile: 0.45, wallFlat: 0.45 };

/** @typedef {'wall' | 'wallBand' | 'wallTile' | 'wallFlat'} Front */
/** @typedef {[number, number, number, number]} Pane x, y, width, height on the canvas */

/**
 * Draws one bay of a front with its top left at (x, y) and returns its glass, floor line at
 * y + 32 and the sill a third of the floor above it.
 * @param {CanvasRenderingContext2D} g @param {Front} kind @param {number} x @param {number} y
 * @param {number} i @param {number} j @param {ReturnType<typeof makeRng>} rng
 * @returns {Pane[]}
 */
function drawBay(g, kind, x, y, i, j, rng) {
  /** @param {string} c @param {number} px @param {number} py @param {number} w @param {number} h */
  const rect = (c, px, py, w, h) => {
    g.fillStyle = c;
    g.fillRect(x + px, y + py, w, h);
  };
  /** @param {Pane} p */
  const glass = ([px, py, w, h]) => {
    g.fillStyle = '#1c2733';
    g.fillRect(px, py, w, h);
    if (rng.chance(0.25)) {
      g.strokeStyle = '#4a5c70';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(px + 1, py + h - 1);
      g.lineTo(px + w - 1, py + 1);
      g.stroke();
    }
  };
  /** @type {Pane[]} */
  let panes;
  if (kind === 'wallBand') {
    rect('#c9c6bc', 0, 0, 32, 32);
    if (j === 7) {
      rect('#4a4c50', 0, 6, 32, 18);
      for (let k = 8; k < 24; k += 4) rect('#2e3034', 0, k, 32, 2);
      return [];
    }
    panes = [[x, y + 5, 32, 16]];
    panes.forEach(glass);
    rect('#8d918f', 0, 5, 1, 16);
    rect('#8d918f', 16, 5, 1, 16);
    rect('#a5a298', 0, 21, 32, 1);
  } else if (kind === 'wallTile') {
    rect('#f0eee8', 0, 0, 32, 32);
    for (let k = 0; k < 32; k += 2) rect('#e6e3dc', 0, k, 32, 1);
    for (let k = 0; k < 14; k++) rect('#dedad1', rng.int(0, 15) * 2, rng.int(0, 15) * 2, 2, 1);
    panes = [[x + 3, y + 3, 9, 20], [x + 23, y + 8, 6, 13]];
    for (const [px, py, w, h] of panes) rect('#8a877f', px - x - 1, py - y - 1, w + 2, h + 2);
    panes.forEach(glass);
    if ((i + j) % 2) {
      rect('#5a5a56', 13, 12, 9, 1);
      rect(rng.pick(['#d8d4cc', '#7a92b0', '#b0686a']), 14, 13, 3, 7);
      rect(rng.pick(['#e8e4d8', '#6a8a6a']), 18, 13, 3, 5);
    } else rect('#77756f', 17, 0, 2, 32);
  } else if (kind === 'wallFlat') {
    rect('#d6d2c8', 0, 0, 32, 32);
    if (i % 4 === 3) {
      rect('#8f8c84', 9, 0, 14, 32);
      panes = [[x + 12, y + 4, 8, 22]];
      panes.forEach(glass);
    } else {
      panes = [[x + 4, y + 5, 12, 25], [x + 17, y + 5, 11, 25]];
      rect('#8d918f', 3, 4, 26, 27);
      panes.forEach(glass);
      rect('#b4b0a6', 0, 20, 32, 2);
      for (let k = 2; k < 32; k += 3) rect('#b4b0a6', k, 22, 1, 8);
      rect('#e8e5dc', 0, 30, 32, 2);
    }
    rect('#f0ede4', 0, 0, 2, 32);
  } else {
    rect('#c9c5bb', 0, 0, 32, 32);
    panes = [[x + 7, y + 6, 8, 14], [x + 17, y + 6, 8, 14]];
    rect('#b9b6ac', 6, 5, 20, 16);
    panes.forEach(glass);
    rect('#a8a49a', 5, 21, 22, 2);
    if (rng.chance(0.2)) {
      rect('#d8d8d0', 10, 23, 11, 7);
      rect('#55585c', 12, 24, 5, 5);
    }
    rect('#a8a49a', 0, 30, 32, 2);
  }
  return panes;
}

/**
 * Building facades: 8 by 8 bays of 3 m for one kind of front. `map` is the wall with dark glass,
 * `emissive` holds the windows that are lit tonight. Both are drawn in one pass so they line up.
 * @param {Front} [kind]
 */
export function windowTextures(kind = 'wall') {
  const key = `facade-${kind}`;
  let map = cache.get(`${key}-map`);
  let emissive = cache.get(`${key}-emissive`);
  if (!map || !emissive) {
    const c = makeCanvas(256, 256);
    const g = c.getContext('2d');
    const e = makeCanvas(256, 256);
    const ge = e.getContext('2d');
    ge.fillStyle = '#000';
    ge.fillRect(0, 0, 256, 256);
    const rng = makeRng(21);
    const night = makeRng(22);
    for (let j = 0; j < 8; j++) {
      let run = 0;
      let tint = '';
      for (let i = 0; i < 8; i++) {
        const panes = drawBay(g, kind, i * BAY, j * BAY, i, j, rng);
        const stair = kind === 'wallFlat' && i % 4 === 3;
        let lit;
        if (kind === 'wallBand') {
          if (run === 0 && night.chance(0.07)) {
            run = night.int(2, 6);
            tint = night.chance(0.75) ? night.pick(WARM) : night.pick(COOL);
          }
          lit = run > 0;
          if (run > 0) run--;
        } else {
          lit = stair || night.chance(LIT[kind]);
          tint = night.chance(0.75) && !stair ? night.pick(WARM) : night.pick(COOL);
        }
        if (!lit || !panes.length) continue;
        ge.fillStyle = tint;
        for (const p of panes) ge.fillRect(...p);
        if (!stair && night.chance(1 / 12)) {
          for (const [px, py, w, h] of panes) {
            ge.fillStyle = 'rgba(0,0,0,0.7)';
            ge.fillRect(px, py, w, h / 2);
            g.fillStyle = '#8f8a7c';
            g.fillRect(px, py, w, h / 2);
          }
        }
      }
    }
    map = canvasTexture(c, { repeat: true, mips: true });
    emissive = canvasTexture(e, { repeat: true, mips: true });
    cache.set(`${key}-map`, map);
    cache.set(`${key}-emissive`, emissive);
  }
  return { map, emissive };
}

const SIGN_WORDS = ['ラーメン', 'カラオケ', '居酒屋', 'スナック', '喫茶', '薬局', 'ホテル', '寿司'];

/**
 * Eight vertical neon signs side by side, 32 by 128 px each. Colors follow
 * SIGN_COLORS in world/scatter.js.
 * @param {number[][]} colors linear rgb triples
 */
export function signAtlas(colors) {
  return cached('signs', () => {
    const c = makeCanvas(256, 128);
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 128);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    SIGN_WORDS.forEach((word, i) => {
      const [r, gg, b] = colors[i % colors.length].map((v) => Math.round(Math.min(1, v) * 255));
      const x = i * 32;
      g.fillStyle = `rgb(${r * 0.18},${gg * 0.18},${b * 0.18})`;
      g.fillRect(x + 2, 2, 28, 124);
      g.strokeStyle = `rgb(${r},${gg},${b})`;
      g.lineWidth = 2;
      g.strokeRect(x + 3, 3, 26, 122);
      g.fillStyle = '#fff6ee';
      const chars = [...word];
      const step = Math.min(28, 112 / chars.length);
      g.font = `bold ${Math.round(step * 0.82)}px ${FONT.jp}`;
      chars.forEach((ch, k) => g.fillText(ch, x + 16, 64 + (k - (chars.length - 1) / 2) * step));
    });
    return canvasTexture(c);
  });
}

/**
 * Price sign panel for a gas station brand, 64 by 128 px.
 * @param {'kitsune' | 'hoshi'} brand
 */
export function brandTexture(brand) {
  return cached(`brand-${brand}`, () => {
    const c = makeCanvas(64, 128);
    const g = c.getContext('2d');
    const kitsune = brand === 'kitsune';
    g.fillStyle = kitsune ? '#e2561a' : '#1f4fb8';
    g.fillRect(0, 0, 64, 128);
    g.fillStyle = '#ffffff';
    if (kitsune) {
      g.beginPath();
      g.moveTo(14, 14); g.lineTo(24, 30); g.lineTo(40, 30); g.lineTo(50, 14); g.lineTo(48, 40); g.lineTo(32, 54); g.lineTo(16, 40);
      g.closePath();
      g.fill();
      g.fillStyle = '#e2561a';
      g.fillRect(24, 36, 4, 4);
      g.fillRect(36, 36, 4, 4);
    } else {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 9 : 22;
        g.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    }
    g.font = `bold 11px ${FONT.display}`;
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.fillText(kitsune ? 'KITSUNE' : 'HOSHI', 32, 68);
    g.fillStyle = '#101010';
    g.fillRect(6, 78, 52, 42);
    g.font = `bold 14px ${FONT.seg7}`;
    g.fillStyle = '#ff5a2a';
    g.fillText('168', 32, 95);
    g.fillStyle = '#7dff6a';
    g.fillText('179', 32, 114);
    return canvasTexture(c);
  });
}

/** A lit shop front seen through the glass: shelves of goods and a frame, repeating every 4 m. */
export function shopTexture() {
  return cached('shopfront', () => {
    const c = makeCanvas(64, 64);
    const g = c.getContext('2d');
    g.fillStyle = '#fff2d6';
    g.fillRect(0, 0, 64, 64);
    for (let y = 16; y < 56; y += 13) {
      g.fillStyle = '#c8b89a';
      g.fillRect(2, y, 60, 3);
      for (let x = 4; x < 60; x += 7) {
        g.fillStyle = ['#d84a3a', '#3a7ad8', '#e8c040', '#5ab05a'][(x + y) % 4];
        g.fillRect(x, y - 7, 5, 7);
      }
    }
    g.fillStyle = '#3a3e44';
    g.fillRect(0, 0, 2, 64);
    g.fillRect(0, 0, 64, 4);
    return canvasTexture(c, { repeat: true });
  });
}

/** Words on the shop signboards, one per row of `shopSignAtlas`; the last row is the parking sign. */
export const SHOP_SIGNS = ['ラーメン', '居酒屋', '薬局', '書店', '喫茶', '理容', '酒', '寿司'];

/** Nine horizontal signboards, 128 by 32 px each, one per row: the shops, then a coin parking sign. */
export function shopSignAtlas() {
  return cached('shop-signs', () => {
    const c = makeCanvas(128, 288);
    const g = c.getContext('2d');
    const bg = ['#c81e1e', '#7a1414', '#1d7a3a', '#1d4fa6', '#5a3a22', '#2a2a2e', '#f2e8d0', '#f4f4f0'];
    const fg = ['#fff4d0', '#ffe08a', '#ffffff', '#ffffff', '#ffd9a0', '#ff5a5a', '#8a1414', '#c81e1e'];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    SHOP_SIGNS.forEach((word, i) => {
      g.fillStyle = bg[i];
      g.fillRect(0, i * 32, 128, 32);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(2, i * 32 + 2, 124, 2);
      g.fillStyle = fg[i];
      g.font = `bold 22px ${FONT.jp}`;
      g.fillText(word, 64, i * 32 + 17);
    });
    g.fillStyle = '#1d4fa6';
    g.fillRect(0, 256, 128, 32);
    g.fillStyle = '#ffffff';
    g.fillRect(4, 259, 26, 26);
    g.fillStyle = '#1d4fa6';
    g.font = `24px ${FONT.impact}`;
    g.fillText('P', 17, 273);
    g.fillStyle = '#ffd23a';
    g.font = `bold 16px ${FONT.mono}`;
    g.fillText('24H  ¥300', 80, 273);
    return canvasTexture(c);
  });
}

/** Awning cloth: stripes that the vertex color tints, with a darker hem. */
export function awningTexture() {
  return cached('awning', () => {
    const c = makeCanvas(32, 16);
    const g = c.getContext('2d');
    for (let x = 0; x < 32; x += 8) {
      g.fillStyle = '#ffffff';
      g.fillRect(x, 0, 4, 16);
      g.fillStyle = '#b8b8b8';
      g.fillRect(x + 4, 0, 4, 16);
    }
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 13, 32, 3);
    return canvasTexture(c, { repeat: true });
  });
}

/** Dark timber lattice (koshi) for a machiya's front: close vertical slats over a dark gap. */
export function latticeTexture() {
  return cached('lattice', () => {
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    g.fillStyle = '#1a120c';
    g.fillRect(0, 0, 32, 32);
    for (let x = 0; x < 32; x += 4) {
      g.fillStyle = '#c8b090';
      g.fillRect(x, 0, 2, 32);
    }
    g.fillStyle = '#c8b090';
    g.fillRect(0, 0, 32, 2);
    return canvasTexture(c, { repeat: true });
  });
}

/** One parking bay, 2.5 m by 5 m: asphalt, a white line down its left side and a wheel stop. */
export function parkingTexture() {
  return cached('parking', () => {
    const c = makeCanvas(32, 64);
    const g = c.getContext('2d');
    g.fillStyle = '#3e3f43';
    g.fillRect(0, 0, 32, 64);
    const rng = makeRng(7);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = rng.chance(0.5) ? '#46474b' : '#36373a';
      g.fillRect(rng.int(0, 31), rng.int(0, 63), 1, 1);
    }
    g.fillStyle = '#e8e8e2';
    g.fillRect(0, 0, 2, 64);
    g.fillStyle = '#d8b030';
    g.fillRect(8, 6, 16, 3);
    return canvasTexture(c, { repeat: true });
  });
}
