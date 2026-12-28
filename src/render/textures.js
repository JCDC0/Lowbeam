/**
 * Textures drawn in code on canvases. No image files ship with the game.
 * Every texture is sRGB, mipmapped and cached by key; world surface textures opt into
 * linear filtering with anisotropy via `smooth`, the others show their texels.
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { FONT, heavyText } from './fonts.js';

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
 * @param {{ repeat?: boolean, smooth?: boolean }} [opts]
 */
export function canvasTexture(c, { repeat = false, smooth = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (smooth) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
  } else {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
  }
  t.generateMipmaps = true;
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
 * @param {'rally' | 'muscle' | 'exotic' | 'eight'} style @param {number} [size] pixels a side; past 64 it is filtered smooth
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
    const spokes = style === 'rally' ? 6 : style === 'muscle' ? 5 : style === 'eight' ? 8 : 10;
    const inner = style === 'muscle' ? rimR * 0.38 : rimR * 0.3;
    const outer = rimR * 0.86;
    const gap = style === 'rally' ? 0.55 : style === 'muscle' ? 0.42 : style === 'eight' ? 0.45 : 0.2;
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
    const t = canvasTexture(c);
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
    const size = 10;
    g.font = `${size}px ${FONT.display}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    heavyText(g, text, w / 2, h / 2 + 1, size, w - 6);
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

/** @param {number} v */
const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** @param {string} hex @param {number} a */
function hexAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * Tileable smooth value noise on a `gx` by `gy` grid over a `w` by `h` canvas.
 * @param {number} w @param {number} h @param {number} gx @param {number} gy
 * @param {ReturnType<typeof makeRng>} rng
 */
function tileNoise(w, h, gx, gy, rng) {
  const v = new Float32Array(gx * gy);
  for (let i = 0; i < v.length; i++) v[i] = rng.next() - 0.5;
  const kx = gx / w;
  const ky = gy / h;
  return (/** @type {number} */ x, /** @type {number} */ y) => {
    const sx = x * kx;
    const sy = y * ky;
    const i = Math.floor(sx);
    const j = Math.floor(sy);
    let fx = sx - i;
    let fy = sy - j;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const i0 = ((i % gx) + gx) % gx;
    const i1 = (i0 + 1) % gx;
    const j0 = (((j % gy) + gy) % gy) * gx;
    const j1 = (((j + 1) % gy) + gy) % gy * gx;
    const a = v[j0 + i0] * (1 - fx) + v[j0 + i1] * fx;
    const b = v[j1 + i0] * (1 - fx) + v[j1 + i1] * fx;
    return a * (1 - fy) + b * fy;
  };
}

/**
 * Precomputes a wrapped offset table for drawing features across tile edges.
 * @param {number} w @param {number} h @param {boolean} wrapX @param {boolean} wrapY
 * @returns {[number, number][]}
 */
function tileOffsets(w, h, wrapX, wrapY) {
  /** @type {[number, number][]} */
  const out = [];
  for (const ox of wrapX ? [-w, 0, w] : [0]) {
    for (const oy of wrapY ? [-h, 0, h] : [0]) out.push([ox, oy]);
  }
  return out;
}

/**
 * Draws a worn off-white paint rectangle (`0xc9c4b2`): 5 to 15 % eaten away by grain
 * and cracks, with edges ragged by 1 px.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {number} seed
 * @param {{ ragged?: boolean, color?: number }} [opts]
 */
export function drawWornPaint(g, x, y, w, h, seed, { ragged = true, color = 0xc9c4b2 } = {}) {
  const rng = makeRng(seed);
  const pad = ragged ? 1 : 0;
  const cw = w + pad * 2;
  const pc = makeCanvas(cw, h);
  const pg = pc.getContext('2d');
  const img = pg.createImageData(cw, h);
  const data = img.data;
  const r0 = (color >> 16) & 255;
  const g0 = (color >> 8) & 255;
  const b0 = color & 255;
  const patch = tileNoise(cw, h, Math.max(2, Math.round(cw / 5)), Math.max(2, Math.round(h / 18)), rng);
  let leftOff = 0;
  let rightOff = 0;
  for (let py = 0; py < h; py++) {
    if (ragged && py % 3 === 0) {
      leftOff = rng.int(-1, 1);
      rightOff = rng.int(-1, 1);
    }
    const x0 = Math.max(0, pad + leftOff);
    const x1 = Math.min(cw - 1, pad + w - 1 + rightOff);
    for (let px = x0; px <= x1; px++) {
      const wear = rng.next();
      const hole = patch(px, py) > 0.37;
      if (wear < 0.08 || hole) continue;
      const shade = 0.94 + rng.next() * 0.08;
      const o = (py * cw + px) * 4;
      data[o] = clampByte(r0 * shade);
      data[o + 1] = clampByte(g0 * shade);
      data[o + 2] = clampByte(b0 * shade);
      data[o + 3] = 255;
    }
  }
  pg.putImageData(img, 0, 0);
  pg.globalCompositeOperation = 'destination-out';
  pg.strokeStyle = 'rgba(0,0,0,1)';
  const crackCount = Math.max(2, Math.round(h / 85));
  for (let i = 0; i < crackCount; i++) {
    pg.lineWidth = rng.range(1, 2);
    let cy = rng.range(0, h);
    pg.beginPath();
    pg.moveTo(0, cy);
    for (let cx = 0; cx <= cw; cx += 4) {
      cy += rng.range(-3, 3);
      pg.lineTo(cx, cy);
    }
    pg.stroke();
  }
  pg.globalCompositeOperation = 'source-over';
  g.drawImage(pc, x - pad, y);
}

/**
 * Draws soft roadside dust (`0x6b6250` at 25 %) fading inward from both edges.
 * @param {CanvasRenderingContext2D} g @param {number} w @param {number} h @param {number} [edge]
 */
export function drawDustEdges(g, w, h, edge = 25) {
  const left = g.createLinearGradient(0, 0, edge, 0);
  left.addColorStop(0, 'rgba(107,98,80,0.25)');
  left.addColorStop(1, 'rgba(107,98,80,0)');
  g.fillStyle = left;
  g.fillRect(0, 0, edge, h);
  const right = g.createLinearGradient(w, 0, w - edge, 0);
  right.addColorStop(0, 'rgba(107,98,80,0.25)');
  right.addColorStop(1, 'rgba(107,98,80,0)');
  g.fillStyle = right;
  g.fillRect(w - edge, 0, edge, h);
}

/**
 * Draws the shared Most Wanted-inspired asphalt base: `0x5c5c60` fill, 1 px grain and soft
 * 3 px blobs at 6 % contrast, broad 60 to 160 px mottling at 8 %, rectangular tar-outlined
 * repairs (9 % darker), and wandering tar snakes (`0x26262a` at 45 %, one across full width).
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {number} h
 * @param {number} seed
 * @param {{ patches?: boolean, cracks?: boolean, wrapX?: boolean, wrapY?: boolean }} [opts]
 */
export function drawAsphaltBase(g, w, h, seed, { patches = true, cracks = true, wrapX = false, wrapY = true } = {}) {
  const rng = makeRng(seed);
  const blob = tileNoise(w, h, Math.max(2, Math.round(w / 3)), Math.max(2, Math.round(h / 3)), rng);
  const mottleBig = tileNoise(w, h, Math.max(2, Math.round(w / 140)), Math.max(2, Math.round(h / 140)), rng);
  const mottleMid = tileNoise(w, h, Math.max(3, Math.round(w / 64)), Math.max(3, Math.round(h / 64)), rng);
  const img = g.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const m = (mottleBig(x, y) * 0.65 + mottleMid(x, y) * 0.35) * 0.28;
      const b = blob(x, y) * 0.16;
      const f = (rng.next() - 0.5) * 0.12;
      const k = 1 + m + b + f;
      const o = row + x * 4;
      data[o] = clampByte(92 * k);
      data[o + 1] = clampByte(92 * k);
      data[o + 2] = clampByte(96 * k);
      data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const offsets = tileOffsets(w, h, wrapX, wrapY);

  if (patches) {
    const count = rng.int(2, 3);
    const margin = wrapX ? 0 : Math.round(w * 0.08);
    for (let i = 0; i < count; i++) {
      const pw = rng.int(Math.round(w * 0.14), Math.round(w * 0.3));
      const ph = rng.int(Math.round(h * 0.08), Math.round(h * 0.2));
      const px = rng.int(margin, Math.max(margin, w - (wrapX ? 1 : pw + margin)));
      const py = rng.int(0, h - 1);
      g.fillStyle = 'rgba(0,0,0,0.09)';
      g.strokeStyle = 'rgba(38,38,42,0.45)';
      g.lineWidth = 3;
      for (const [ox, oy] of offsets) {
        g.fillRect(px + ox, py + oy, pw, ph);
        g.strokeRect(px + ox, py + oy, pw, ph);
      }
    }
  }

  if (cracks) {
    const count = rng.int(3, 5);
    g.strokeStyle = 'rgba(38,38,42,0.45)';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < count; i++) {
      g.lineWidth = rng.range(3, 4);
      /** @type {[number, number][]} */
      const pts = [];
      if (i === 0) {
        const steps = 16;
        const y0 = rng.range(0, h);
        let y = y0;
        /** @type {number[]} */
        const raw = [y0];
        for (let s = 1; s <= steps; s++) {
          y += rng.range(-18, 18);
          raw.push(y);
        }
        const delta = raw[steps] - y0;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const py = wrapX ? raw[s] - delta * t : raw[s];
          pts.push([t * w, py]);
        }
      } else {
        let x = rng.range(wrapX ? 0 : 28, wrapX ? w : w - 28);
        let y = rng.range(0, h);
        pts.push([x, y]);
        const steps = rng.int(10, 16);
        const stepY = rng.range(h * 0.025, h * 0.048);
        const drift = rng.range(-10, 10);
        for (let s = 0; s < steps; s++) {
          x += drift + rng.range(-12, 12);
          y += stepY;
          if (!wrapX) x = Math.max(24, Math.min(w - 24, x));
          pts.push([x, y]);
        }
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
 * Draws soft wheel paths (10 % darker), a faint central oil line (12 % darker) per lane,
 * and an optional tapering skid mark pair (`0x1c1c1e` at 35 %).
 * @param {CanvasRenderingContext2D} g @param {number} w @param {number} h
 * @param {number} count @param {number} seed @param {boolean} withSkids
 */
function drawLaneWear(g, w, h, count, seed, withSkids) {
  const rng = makeRng(seed);
  const lane = w / count;
  for (let i = 0; i < count; i++) {
    const mid = lane * (i + 0.5);
    const track = lane * 0.22;
    const hw = Math.max(10, lane * 0.13);
    for (const cx of [mid - track, mid + track]) {
      const grad = g.createLinearGradient(cx - hw, 0, cx + hw, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.3, 'rgba(0,0,0,0.10)');
      grad.addColorStop(0.7, 'rgba(0,0,0,0.10)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(cx - hw, 0, hw * 2, h);
    }
    const oilW = Math.max(6, lane * 0.055);
    const oil = g.createLinearGradient(mid - oilW, 0, mid + oilW, 0);
    oil.addColorStop(0, 'rgba(0,0,0,0)');
    oil.addColorStop(0.5, 'rgba(0,0,0,0.12)');
    oil.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = oil;
    g.fillRect(mid - oilW, 0, oilW * 2, h);
    for (let k = 0; k < 5; k++) {
      const oy = rng.range(0, h);
      const r = rng.range(3, 8);
      for (const dy of [-h, 0, h]) {
        const drop = g.createRadialGradient(mid, oy + dy, 0, mid, oy + dy, r);
        drop.addColorStop(0, 'rgba(18,18,20,0.10)');
        drop.addColorStop(1, 'rgba(18,18,20,0)');
        g.fillStyle = drop;
        g.beginPath();
        g.arc(mid, oy + dy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  if (!withSkids) return;
  const pickLane = rng.int(0, count - 1);
  const mid = lane * (pickLane + 0.5);
  const track = lane * 0.22;
  const len = rng.range(h * 0.24, h * 0.36);
  const y0 = rng.range(24, h - len - 24);
  const drift = rng.range(-10, 10);
  const maxW = Math.max(5, lane * 0.032);
  const segs = 12;
  for (const dx of [-track, track]) {
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const tm = (t0 + t1) * 0.5;
      const env = Math.sin(tm * Math.PI);
      const alpha = 0.35 * Math.min(1, env * 1.35);
      const ax = mid + dx + drift * Math.sin(t0 * Math.PI * 0.85);
      const bx = mid + dx + drift * Math.sin(t1 * Math.PI * 0.85);
      g.strokeStyle = `rgba(28,28,30,${alpha.toFixed(3)})`;
      g.lineWidth = Math.max(1.5, maxW * env);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(ax, y0 + t0 * len);
      g.lineTo(bx, y0 + t1 * len);
      g.stroke();
    }
  }
}

/**
 * Plain tileable asphalt with no painted markings or wheel paths, used for junction patches
 * so they match the road ribbons in color, grain and wear.
 */
export function plainAsphaltTexture() {
  return cached('asphalt-plain', () => {
    const W = 512;
    const H = 768;
    const t = makeCanvas(W, H);
    const g = t.getContext('2d');
    drawAsphaltBase(g, W, H, 17, { wrapX: true, wrapY: true });
    return canvasTexture(t, { repeat: true, smooth: true });
  });
}

/**
 * Asphalt, 512 px across the road and 768 px along it. u spans the road edge to edge, one
 * tile is TILE meters long. Worn center dashes and solid edge lines are painted in.
 */
export function asphaltTexture() {
  return cached('asphalt', () => {
    const W = 512;
    const H = 768;
    const t = makeCanvas(W, H);
    const g = t.getContext('2d');
    drawAsphaltBase(g, W, H, 11);
    drawLaneWear(g, W, H, 2, 19, true);
    drawWornPaint(g, 16, 0, 16, H, 41);
    drawWornPaint(g, 480, 0, 16, H, 42);
    drawWornPaint(g, 248, 64, 16, 320, 43);
    drawDustEdges(g, W, H, 25);
    return canvasTexture(t, { repeat: true, smooth: true });
  });
}

/**
 * Asphalt for a carriageway of `lanes` lanes: solid worn edge lines, a dashed line between
 * lanes, wheel paths, an oil line and edge dust; two yellow lines down the middle of a two-way road. With `lanes` 0, only the edge lines (a ramp).
 * @param {number} lanes @param {boolean} [twoWay]
 */
export function laneAsphaltTexture(lanes, twoWay = false) {
  return cached(`asphalt-lanes-${lanes}${twoWay ? '-two-way' : ''}`, () => {
    const W = 512;
    const H = 768;
    const t = makeCanvas(W, H);
    const g = t.getContext('2d');
    drawAsphaltBase(g, W, H, 11);
    const count = Math.max(1, lanes || 2);
    // Skid pairs appear on odd lane counts so roughly half of carriageway variants carry them.
    drawLaneWear(g, W, H, count, 19 + lanes, lanes > 0 && lanes % 2 === 1);
    // The picture is stretched over the road: on six lanes a line of the same pixels would be 0.6 m wide.
    const line = count > 4 ? 11 : 16;
    drawWornPaint(g, 16, 0, line, H, 51 + lanes * 3);
    drawWornPaint(g, 496 - line, 0, line, H, 52 + lanes * 3);
    const lane = W / count;
    for (let i = 1; i < lanes; i++) {
      if (twoWay && i * 2 === lanes) {
        for (const x of count > 4 ? [-10, 3] : [-15, 5]) drawWornPaint(g, W / 2 + x, 0, count > 4 ? 7 : 10, H, 70 + x, { color: 0xd9a432 });
        continue;
      }
      drawWornPaint(g, Math.round(lane * i - line / 2), 64, line, 320, 60 + lanes * 7 + i);
    }
    drawDustEdges(g, W, H, 25);
    return canvasTexture(t, { repeat: true, smooth: true });
  });
}

/** Weathered boards laid across the way, forty to the tile, each its own gray brown, with gaps, nails and two paler wheel tracks. */
export function plankTexture() {
  return cached('planks', () => {
    const [W, H, N] = [256, 640, 40];
    const t = makeCanvas(W, H);
    const g = t.getContext('2d');
    const rng = makeRng(77);
    const tall = H / N;
    for (let i = 0; i < N; i++) {
      const y = i * tall;
      const k = rng.range(0.78, 1.14);
      g.fillStyle = `rgb(${Math.round(124 * k)},${Math.round(102 * k)},${Math.round(78 * k)})`;
      g.fillRect(0, y, W, tall);
      for (let j = 0; j < 9; j++) {
        g.fillStyle = rng.chance(0.5) ? 'rgba(46,34,24,0.2)' : 'rgba(190,172,146,0.14)';
        g.fillRect(rng.range(-30, W), y + rng.range(2, tall - 2), rng.range(30, 130), 1);
      }
      g.fillStyle = 'rgba(16,11,8,0.9)';
      g.fillRect(0, y, W, 2);
      if (rng.chance(0.3)) g.fillRect(rng.range(60, W - 60), y, 2, tall);
      for (const x of [14, 86, 170, 242]) g.fillRect(x, y + tall / 2, 2, 2);
    }
    for (const x of [64, 192]) {
      const worn = g.createLinearGradient(x - 26, 0, x + 26, 0);
      worn.addColorStop(0, 'rgba(206,192,168,0)');
      worn.addColorStop(0.5, 'rgba(206,192,168,0.22)');
      worn.addColorStop(1, 'rgba(206,192,168,0)');
      g.fillStyle = worn;
      g.fillRect(x - 26, 0, 52, H);
    }
    return canvasTexture(t, { repeat: true, smooth: true });
  });
}

/** Loose gravel (128 px) with two darker wheel ruts, loose-stone crown, pebbles and oil spots. */
export function gravelTexture() {
  return cached('gravel', () => {
    const S = 128;
    const t = makeCanvas(S, S);
    const g = t.getContext('2d');
    const rng = makeRng(12);
    const mottle = tileNoise(S, S, 8, 8, rng);
    const specks = [[112, 102, 88], [94, 85, 72], [126, 118, 104], [82, 74, 63]];
    const img = g.createImageData(S, S);
    const data = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const [r, gg, b] = rng.next() < 0.6 ? rng.pick(specks) : [107, 96, 80];
        const k = 1 + mottle(x, y) * 0.24 + (rng.next() - 0.5) * 0.2;
        const o = (y * S + x) * 4;
        data[o] = clampByte(r * k);
        data[o + 1] = clampByte(gg * k);
        data[o + 2] = clampByte(b * k);
        data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (const cx of [37, 91]) {
      const rut = g.createLinearGradient(cx - 14, 0, cx + 14, 0);
      rut.addColorStop(0, 'rgba(30,24,18,0)');
      rut.addColorStop(0.5, 'rgba(30,24,18,0.32)');
      rut.addColorStop(1, 'rgba(30,24,18,0)');
      g.fillStyle = rut;
      g.fillRect(cx - 14, 0, 28, S);
    }
    const crown = g.createLinearGradient(50, 0, 78, 0);
    crown.addColorStop(0, 'rgba(170,160,140,0)');
    crown.addColorStop(0.5, 'rgba(170,160,140,0.20)');
    crown.addColorStop(1, 'rgba(170,160,140,0)');
    g.fillStyle = crown;
    g.fillRect(50, 0, 28, S);
    g.fillStyle = 'rgba(170,160,140,0.18)';
    g.fillRect(0, 0, 10, S);
    g.fillRect(S - 10, 0, 10, S);
    for (let i = 0; i < 80; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(145,135,118,0.45)' : 'rgba(72,64,54,0.45)';
      g.beginPath();
      g.arc(rng.range(0, S), rng.range(0, S), rng.range(0.8, 2.0), 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 5; i++) {
      const ox = rng.range(54, 74);
      const oy = rng.range(8, S - 8);
      const r = rng.range(4, 9);
      const spot = g.createRadialGradient(ox, oy, 0, ox, oy, r);
      spot.addColorStop(0, 'rgba(24,20,16,0.34)');
      spot.addColorStop(1, 'rgba(24,20,16,0)');
      g.fillStyle = spot;
      g.beginPath();
      g.arc(ox, oy, r, 0, Math.PI * 2);
      g.fill();
    }
    return canvasTexture(t, { repeat: true, smooth: true });
  });
}

/** Wet riverbed stones and coarse gravel with no ruts, lines or asphalt. */
export function riverbedTexture() {
  return cached('riverbed', () => {
    const S = 128;
    const t = makeCanvas(S, S);
    const g = t.getContext('2d');
    const rng = makeRng(31);
    const mottle = tileNoise(S, S, 8, 8, rng);
    const specks = [[74, 78, 76], [62, 66, 68], [86, 84, 78], [52, 58, 62]];
    const img = g.createImageData(S, S);
    const data = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const [r, gg, b] = rng.next() < 0.7 ? rng.pick(specks) : [68, 72, 74];
        const k = 1 + mottle(x, y) * 0.28 + (rng.next() - 0.5) * 0.16;
        const o = (y * S + x) * 4;
        data[o] = clampByte(r * k);
        data[o + 1] = clampByte(gg * k);
        data[o + 2] = clampByte(b * k);
        data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 110; i++) {
      const r = rng.range(1.2, 3.4);
      g.fillStyle = rng.chance(0.5) ? 'rgba(98,104,102,0.52)' : 'rgba(42,48,52,0.55)';
      g.beginPath();
      g.arc(rng.range(0, S), rng.range(0, S), r, 0, Math.PI * 2);
      g.fill();
    }
    return canvasTexture(t, { repeat: true, smooth: true });
  });
}

/**
 * Shared 256 px concrete base: cloudy `0x8f8a7e`, form lines every 2 m, recessed tie holes
 * and dark streaks running down from the top edge.
 * @param {CanvasRenderingContext2D} g @param {number} S @param {number} seed
 */
function drawConcreteBase(g, S, seed) {
  const rng = makeRng(seed);
  const nBig = tileNoise(S, S, 4, 4, rng);
  const nMid = tileNoise(S, S, 10, 10, rng);
  const nFine = tileNoise(S, S, 32, 32, rng);
  const img = g.createImageData(S, S);
  const data = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = 1 + nBig(x, y) * 0.2 + nMid(x, y) * 0.14 + nFine(x, y) * 0.08 + (rng.next() - 0.5) * 0.06;
      const o = (y * S + x) * 4;
      data[o] = clampByte(143 * k);
      data[o + 1] = clampByte(138 * k);
      data[o + 2] = clampByte(126 * k);
      data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  for (const fy of [0, 128]) {
    g.fillStyle = 'rgba(52,49,44,0.45)';
    g.fillRect(0, fy, S, 2);
    g.fillStyle = 'rgba(210,205,192,0.18)';
    g.fillRect(0, fy + 2, S, 1);
  }
  for (const fx of [0, 128]) {
    g.fillStyle = 'rgba(52,49,44,0.28)';
    g.fillRect(fx, 0, 2, S);
  }

  for (const hy of [32, 96, 160, 224]) {
    for (const hx of [42, 86, 170, 214]) {
      g.fillStyle = 'rgba(42,39,35,0.75)';
      g.beginPath();
      g.arc(hx, hy, 2.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(200,194,182,0.25)';
      g.fillRect(hx - 2, hy + 2, 4, 1);
      if (rng.chance(0.55)) {
        const len = rng.range(10, 28);
        const drip = g.createLinearGradient(0, hy + 2, 0, hy + 2 + len);
        drip.addColorStop(0, 'rgba(60,48,36,0.24)');
        drip.addColorStop(1, 'rgba(60,48,36,0)');
        g.fillStyle = drip;
        g.fillRect(hx - 1.5, hy + 2, 3, len);
      }
    }
  }

  const topWash = g.createLinearGradient(0, 0, 0, 24);
  topWash.addColorStop(0, 'rgba(42,38,33,0.22)');
  topWash.addColorStop(1, 'rgba(42,38,33,0)');
  g.fillStyle = topWash;
  g.fillRect(0, 0, S, 24);

  for (let i = 0; i < 18; i++) {
    const sx = rng.range(0, S - 4);
    const sw = rng.range(2, 7);
    const len = rng.range(28, 145);
    const alpha = rng.range(0.18, 0.34);
    const streak = g.createLinearGradient(0, 0, 0, len);
    streak.addColorStop(0, `rgba(38,34,30,${alpha.toFixed(3)})`);
    streak.addColorStop(1, 'rgba(38,34,30,0)');
    g.fillStyle = streak;
    g.fillRect(sx, 0, sw, len);
  }
}

/** Cloudy concrete slabs with 2 m form lines, tie holes and top-edge streaks, one tile per 4 m. */
export function concreteTexture() {
  return cached('concrete', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    drawConcreteBase(g, S, 13);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/**
 * Concrete for highway barriers (height 0.82 m): the concrete base plus a black scuff band
 * 0.3 to 0.7 m up with tire marks along it.
 */
export function barrierConcreteTexture() {
  return cached('concrete-barrier', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    drawConcreteBase(g, S, 13);
    const rng = makeRng(19);
    const yTop = Math.round(S * (1 - 0.7 / 0.82));
    const yBot = Math.round(S * (1 - 0.3 / 0.82));
    const scuff = g.createLinearGradient(0, yTop - 8, 0, yBot + 8);
    scuff.addColorStop(0, 'rgba(18,18,20,0)');
    scuff.addColorStop(0.14, 'rgba(18,18,20,0.42)');
    scuff.addColorStop(0.86, 'rgba(18,18,20,0.42)');
    scuff.addColorStop(1, 'rgba(18,18,20,0)');
    g.fillStyle = scuff;
    g.fillRect(0, yTop - 8, S, yBot - yTop + 16);
    for (let i = 0; i < 12; i++) {
      const mx = rng.range(0, S);
      const my = rng.range(yTop + 4, yBot - 8);
      const ml = rng.range(35, 130);
      const mh = rng.range(3, 8);
      const dy = rng.range(-4, 4);
      const alpha = rng.range(0.32, 0.55);
      g.strokeStyle = `rgba(14,14,16,${alpha.toFixed(3)})`;
      g.lineWidth = mh;
      g.lineCap = 'round';
      for (const ox of [-S, 0, S]) {
        g.beginPath();
        g.moveTo(mx + ox, my);
        g.lineTo(mx + ox + ml, my + dy);
        g.stroke();
      }
    }
    for (let i = 0; i < 5; i++) {
      const mx = rng.range(0, S);
      const my = rng.range(yTop + 6, yBot - 6);
      const ml = rng.range(24, 90);
      g.strokeStyle = 'rgba(175,170,160,0.16)';
      g.lineWidth = 2;
      for (const ox of [-S, 0, S]) {
        g.beginPath();
        g.moveTo(mx + ox, my);
        g.lineTo(mx + ox + ml, my);
        g.stroke();
      }
    }
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/**
 * Sidewalk paving (256 px, one 4 m tile): 30 cm pavers with softened joints, a yellow tactile
 * strip along the middle, gum spots and a dirt line along the curb sides.
 */
export function sidewalkTexture() {
  return cached('sidewalk', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    g.fillStyle = '#7d7b75';
    g.fillRect(0, 0, S, S);
    const rng = makeRng(13);
    const at = (/** @type {number} */ i) => Math.round((i * S) / 13);
    for (let j = 0; j < 13; j++) {
      for (let i = 0; i < 13; i++) {
        const px = at(i) + 1;
        const py = at(j) + 1;
        const pw = at(i + 1) - at(i) - 1;
        const ph = at(j + 1) - at(j) - 1;
        g.fillStyle = rng.pick(['#8c8b86', '#898883', '#908f89']);
        g.fillRect(px, py, pw, ph);
        g.strokeStyle = 'rgba(92,89,82,0.22)';
        g.lineWidth = 1;
        g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
      }
    }
    g.fillStyle = '#b8a03c';
    g.fillRect(118, 0, 20, S);
    g.fillStyle = '#9c862c';
    for (let y = 2; y < S; y += 8) {
      for (let x = 120; x < 136; x += 6) g.fillRect(x, y, 4, 4);
    }
    for (let i = 0; i < 22; i++) {
      g.fillStyle = 'rgba(50,46,40,0.08)';
      g.beginPath();
      g.arc(rng.int(12, S - 12), rng.int(12, S - 12), rng.int(6, 16), 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 34; i++) {
      g.fillStyle = rng.pick(['rgba(60,58,55,0.52)', 'rgba(77,73,68,0.44)', 'rgba(102,98,90,0.38)', 'rgba(42,40,38,0.58)']);
      g.beginPath();
      g.arc(rng.range(6, S - 6), rng.range(6, S - 6), rng.range(1.2, 2.8), 0, Math.PI * 2);
      g.fill();
    }
    // Sidewalk u centers on 0.5 and spans 0.5 +- walk/8, so grime along both flanks meets the curb.
    const leftDirt = g.createLinearGradient(0, 0, 74, 0);
    leftDirt.addColorStop(0, 'rgba(46,42,35,0.36)');
    leftDirt.addColorStop(0.55, 'rgba(46,42,35,0.16)');
    leftDirt.addColorStop(1, 'rgba(46,42,35,0)');
    g.fillStyle = leftDirt;
    g.fillRect(0, 0, 74, S);
    const rightDirt = g.createLinearGradient(S, 0, S - 74, 0);
    rightDirt.addColorStop(0, 'rgba(46,42,35,0.36)');
    rightDirt.addColorStop(0.55, 'rgba(46,42,35,0.16)');
    rightDirt.addColorStop(1, 'rgba(46,42,35,0)');
    g.fillStyle = rightDirt;
    g.fillRect(S - 74, 0, 74, S);
    const t = canvasTexture(c, { repeat: true, smooth: true });
    t.repeat.set(1, 3);
    return t;
  });
}

/** Corrugated sheet metal (128 px) for warehouses and sheds: vertical ribs, rust runs, dents and oil spots. */
export function metalTexture() {
  return cached('metal', () => {
    const S = 128;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    g.fillStyle = '#9aa0a4';
    g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 8) {
      g.fillStyle = '#b4babd';
      g.fillRect(x, 0, 2, S);
      g.fillStyle = '#7c8286';
      g.fillRect(x + 4, 0, 2, S);
    }
    const rng = makeRng(31);
    for (let i = 0; i < 8; i++) {
      const dx = rng.range(10, S - 10);
      const dy = rng.range(12, S - 12);
      const r = rng.range(5, 11);
      g.fillStyle = 'rgba(36,38,42,0.22)';
      g.beginPath();
      g.arc(dx, dy, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(220,224,228,0.16)';
      g.beginPath();
      g.arc(dx - 1.5, dy - 1.5, r * 0.7, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 42; i++) {
      const rx = rng.int(0, S - 4);
      const ry = rng.int(0, S - 24);
      const rw = rng.int(1, 4);
      const rh = rng.int(12, 48);
      const rust = rng.chance(0.55);
      const run = g.createLinearGradient(0, ry, 0, ry + rh);
      run.addColorStop(0, rust ? 'rgba(128,68,36,0.34)' : 'rgba(36,38,40,0.22)');
      run.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = run;
      g.fillRect(rx, ry, rw, rh);
    }
    for (let i = 0; i < 6; i++) {
      const ox = rng.range(8, S - 8);
      const oy = rng.range(S * 0.6, S - 6);
      const r = rng.range(6, 14);
      const spot = g.createRadialGradient(ox, oy, 0, ox, oy, r);
      spot.addColorStop(0, 'rgba(26,24,22,0.32)');
      spot.addColorStop(1, 'rgba(26,24,22,0)');
      g.fillStyle = spot;
      g.beginPath();
      g.arc(ox, oy, r, 0, Math.PI * 2);
      g.fill();
    }
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** A roller shutter (64 px): horizontal slats, rust runs, dents and oil spots. One tile is one door. */
export function shutterTexture() {
  return cached('shutter', () => {
    const S = 64;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rng = makeRng(32);
    g.fillStyle = '#8a8e92';
    g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 4) {
      g.fillStyle = '#6a6e72';
      g.fillRect(0, y, S, 2);
      g.fillStyle = 'rgba(210,214,218,0.22)';
      g.fillRect(0, y + 2, S, 1);
    }
    for (let i = 0; i < 5; i++) {
      const dx = rng.range(8, S - 8);
      const dy = rng.range(10, S - 10);
      const dw = rng.range(8, 16);
      g.fillStyle = 'rgba(32,34,38,0.26)';
      g.fillRect(dx - dw / 2, dy, dw, 4);
      g.fillStyle = 'rgba(215,220,224,0.18)';
      g.fillRect(dx - dw / 2, dy + 4, dw, 1.5);
    }
    for (let i = 0; i < 14; i++) {
      const rx = rng.range(2, S - 5);
      const ry = rng.range(0, S - 20);
      const rh = rng.range(8, 28);
      const run = g.createLinearGradient(0, ry, 0, ry + rh);
      run.addColorStop(0, 'rgba(124,66,34,0.34)');
      run.addColorStop(1, 'rgba(124,66,34,0)');
      g.fillStyle = run;
      g.fillRect(rx, ry, rng.range(1.5, 3), rh);
    }
    for (let i = 0; i < 4; i++) {
      const ox = rng.range(8, S - 8);
      const oy = rng.range(S * 0.65, S - 4);
      const r = rng.range(4, 9);
      const spot = g.createRadialGradient(ox, oy, 0, ox, oy, r);
      spot.addColorStop(0, 'rgba(24,22,20,0.34)');
      spot.addColorStop(1, 'rgba(24,22,20,0)');
      g.fillStyle = spot;
      g.beginPath();
      g.arc(ox, oy, r, 0, Math.PI * 2);
      g.fill();
    }
    const grime = g.createLinearGradient(0, 44, 0, S);
    grime.addColorStop(0, 'rgba(0,0,0,0)');
    grime.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = grime;
    g.fillRect(0, 44, S, 20);
    g.fillStyle = '#3c3f42';
    g.fillRect(0, 0, 2, S);
    g.fillRect(S - 2, 0, 2, S);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** Gravel, dirt and dead leaves for road skirts (256 px), repeated three times over the road's own tile so a stone is a stone. */
export function shoulderTexture() {
  return cached('shoulder', () => {
    const S = 256;
    const t = makeCanvas(S, S);
    const g = t.getContext('2d');
    const rng = makeRng(14);
    const broad = tileNoise(S, S, 5, 5, rng);
    const fine = tileNoise(S, S, 32, 32, rng);
    const stones = [[104, 98, 86], [86, 80, 68], [122, 116, 104], [74, 68, 56]];
    const img = g.createImageData(S, S);
    const { data } = img;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dirt = Math.max(0, Math.min(1, 0.5 + broad(x, y) * 1.4));
        const [r, gg, b] = rng.pick(stones);
        const k = 0.94 + fine(x, y) * 0.2;
        const o = (y * S + x) * 4;
        data[o] = clampByte((r * (1 - dirt) + 82 * dirt) * k);
        data[o + 1] = clampByte((gg * (1 - dirt) + 74 * dirt) * k);
        data[o + 2] = clampByte((b * (1 - dirt) + 50 * dirt) * k);
        data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rng.pick(['#8a5a26', '#6b4a22', '#99702c', '#4c5528']);
      g.fillRect(rng.range(4, S - 6), rng.range(4, S - 6), rng.range(1.5, 3.5), rng.range(1, 2.4));
    }
    const tex = canvasTexture(t, { repeat: true, smooth: true });
    tex.repeat.set(3, 3);
    return tex;
  });
}

/**
 * Light grey (256 px) modulating terrain vertex colors: tileable grass and earth mottling
 * at three scales plus fine dry stalks.
 */
export function terrainTexture() {
  return cached('terrain', () => {
    const S = 256;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rng = makeRng(15);
    const broad = tileNoise(S, S, 8, 8, rng);
    const mid = tileNoise(S, S, 24, 24, rng);
    const fine = tileNoise(S, S, 64, 64, rng);
    const img = g.createImageData(S, S);
    const data = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const b = broad(x, y);
        const l = 208 + b * 46 + mid(x, y) * 34 + fine(x, y) * 28 + (rng.next() - 0.5) * 26;
        const earth = b < 0 ? -b : 0;
        const o = (y * S + x) * 4;
        data[o] = clampByte(l + earth * 16);
        data[o + 1] = clampByte(l + earth * 4);
        data[o + 2] = clampByte(l - earth * 16);
        data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    g.lineCap = 'round';
    for (let i = 0; i < 220; i++) {
      const sx = rng.range(0, S);
      const sy = rng.range(0, S);
      const len = rng.range(5, 14);
      const ang = rng.range(-Math.PI, Math.PI);
      const ex = sx + Math.cos(ang) * len;
      const ey = sy + Math.sin(ang) * len;
      g.strokeStyle = rng.chance(0.55) ? 'rgba(214,198,152,0.34)' : 'rgba(142,126,90,0.30)';
      g.lineWidth = rng.range(0.8, 1.3);
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          g.beginPath();
          g.moveTo(sx + ox, sy + oy);
          g.lineTo(ex + ox, ey + oy);
          g.stroke();
        }
      }
    }
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** Pixels of one bay (3 m) and one floor on a 512 px facade. */
const BAY = 64;
const FACADE_S = 512;
const WARM = ['#ffcf7a', '#ffd99a', '#ffbe5c', '#f0e0b0'];
const COOL = ['#bcd6ff', '#9ec2ff', '#d8e8ff'];
/** Share of windows lit at night, by front. */
const LIT = { wall: 0.38, wallBand: 0.22, wallTile: 0.45, wallFlat: 0.45 };

/** @typedef {'wall' | 'wallBand' | 'wallTile' | 'wallFlat'} Front */
/** @typedef {[number, number, number, number]} Pane x, y, width, height on the canvas */
/** @typedef {{ x: number, y: number, w: number }} Sill */

/**
 * Draws one bay of a front with its top left at (x, y) at 512 px scale and returns its glass
 * panes and the sills/balconies that collect soot streaks below them.
 * @param {CanvasRenderingContext2D} g @param {Front} kind @param {number} x @param {number} y
 * @param {number} i @param {number} j @param {ReturnType<typeof makeRng>} rng
 * @returns {{ panes: Pane[], sills: Sill[] }}
 */
function drawBay(g, kind, x, y, i, j, rng) {
  /** @param {string} c @param {number} px @param {number} py @param {number} w @param {number} h */
  const rect = (c, px, py, w, h) => {
    g.fillStyle = c;
    g.fillRect(x + px, y + py, w, h);
  };
  /** @param {number} px @param {number} py @param {number} w */
  const shadeUnder = (px, py, w) => rect('rgba(20,18,16,0.38)', px, py, w, 2);
  /** @param {Pane} p */
  const glass = ([px, py, w, h]) => {
    const grad = g.createLinearGradient(0, py, 0, py + h);
    grad.addColorStop(0, '#5c5a4e');
    grad.addColorStop(1, '#2a3036');
    g.fillStyle = grad;
    g.fillRect(px, py, w, h);
    if (rng.chance(0.25)) {
      g.strokeStyle = 'rgba(218,212,196,0.28)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(px + 2, py + h - 2);
      g.lineTo(px + w - 2, py + 2);
      g.stroke();
    }
  };
  /** @type {Pane[]} */
  let panes;
  /** @type {Sill[]} */
  const sills = [];
  if (kind === 'wallBand') {
    rect('#c9c6bc', 0, 0, 64, 64);
    if (j === 7) {
      rect('#4a4c50', 0, 12, 64, 36);
      for (let k = 16; k < 48; k += 8) rect('#2e3034', 0, k, 64, 4);
      shadeUnder(0, 48, 64);
      sills.push({ x, y: y + 48, w: 64 });
      return { panes: [], sills };
    }
    panes = [[x, y + 10, 64, 32]];
    panes.forEach(glass);
    rect('#8d918f', 0, 10, 2, 32);
    rect('#8d918f', 32, 10, 2, 32);
    rect('#a5a298', 0, 42, 64, 2);
    shadeUnder(0, 44, 64);
    sills.push({ x, y: y + 44, w: 64 });
  } else if (kind === 'wallTile') {
    rect('#f0eee8', 0, 0, 64, 64);
    for (let k = 0; k < 64; k += 4) rect('#e6e3dc', 0, k, 64, 2);
    for (let k = 0; k < 14; k++) rect('#dedad1', rng.int(0, 15) * 4, rng.int(0, 15) * 4, 4, 2);
    panes = [[x + 6, y + 6, 18, 40], [x + 46, y + 16, 12, 26]];
    for (const [px, py, w, h] of panes) {
      rect('#8a877f', px - x - 2, py - y - 2, w + 4, h + 4);
      shadeUnder(px - x - 2, py - y + h + 2, w + 4);
      sills.push({ x: px - 2, y: py + h + 2, w: w + 4 });
    }
    panes.forEach(glass);
    if ((i + j) % 2) {
      rect('#5a5a56', 26, 24, 18, 2);
      shadeUnder(26, 26, 18);
      rect(rng.pick(['#d8d4cc', '#7a92b0', '#b0686a']), 28, 26, 6, 14);
      rect(rng.pick(['#e8e4d8', '#6a8a6a']), 36, 26, 6, 10);
    } else {
      rect('#77756f', 34, 0, 4, 64);
    }
  } else if (kind === 'wallFlat') {
    rect('#d6d2c8', 0, 0, 64, 64);
    if (i % 4 === 3) {
      rect('#8f8c84', 18, 0, 28, 64);
      panes = [[x + 24, y + 8, 16, 44]];
      panes.forEach(glass);
      shadeUnder(24, 52, 16);
      sills.push({ x: x + 24, y: y + 52, w: 16 });
    } else {
      panes = [[x + 8, y + 10, 24, 50], [x + 34, y + 10, 22, 50]];
      rect('#8d918f', 6, 8, 52, 54);
      panes.forEach(glass);
      rect('#b4b0a6', 0, 40, 64, 4);
      shadeUnder(0, 44, 64);
      for (let k = 4; k < 64; k += 6) rect('#b4b0a6', k, 44, 2, 16);
      rect('#e8e5dc', 0, 60, 64, 4);
      sills.push({ x, y: y + 64, w: 64 });
    }
    rect('#f0ede4', 0, 0, 4, 64);
  } else {
    rect('#c9c5bb', 0, 0, 64, 64);
    panes = [[x + 14, y + 12, 16, 28], [x + 34, y + 12, 16, 28]];
    rect('#b9b6ac', 12, 10, 40, 32);
    panes.forEach(glass);
    rect('#a8a49a', 10, 42, 44, 4);
    shadeUnder(10, 46, 44);
    sills.push({ x: x + 10, y: y + 46, w: 44 });
    if (rng.chance(0.2)) {
      rect('#d8d8d0', 20, 46, 22, 14);
      rect('#55585c', 24, 48, 10, 10);
      shadeUnder(20, 60, 22);
    }
    rect('#a8a49a', 0, 60, 64, 4);
  }
  return { panes, sills };
}

/**
 * Building facades (512 px): 8 by 8 bays of 3 m for one kind of front. `map` carries warm-sky
 * glass gradients, 2 px shades, soot streaks under sills and lower-floor dirt; `emissive` keeps
 * the night lit window counts with soft edge falloff.
 * @param {Front} [kind]
 */
export function windowTextures(kind = 'wall') {
  const key = `facade-${kind}`;
  let map = cache.get(`${key}-map`);
  let emissive = cache.get(`${key}-emissive`);
  if (!map || !emissive) {
    const c = makeCanvas(FACADE_S, FACADE_S);
    const g = c.getContext('2d');
    const e = makeCanvas(FACADE_S, FACADE_S);
    const ge = e.getContext('2d');
    ge.fillStyle = '#000';
    ge.fillRect(0, 0, FACADE_S, FACADE_S);
    const rng = makeRng(21);
    const night = makeRng(22);
    const sootRng = makeRng(23 + ['wall', 'wallBand', 'wallTile', 'wallFlat'].indexOf(kind));
    /** @type {Sill[]} */
    const sills = [];
    for (let j = 0; j < 8; j++) {
      let run = 0;
      let tint = '';
      for (let i = 0; i < 8; i++) {
        const bay = drawBay(g, kind, i * BAY, j * BAY, i, j, rng);
        sills.push(...bay.sills);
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
        if (!lit || !bay.panes.length) continue;
        for (const [px, py, w, h] of bay.panes) {
          const r = Math.max(w, h) * 0.78;
          const grad = ge.createRadialGradient(px + w * 0.5, py + h * 0.48, 0, px + w * 0.5, py + h * 0.48, r);
          grad.addColorStop(0, tint);
          grad.addColorStop(0.55, hexAlpha(tint, 0.82));
          grad.addColorStop(1, hexAlpha(tint, 0.28));
          ge.fillStyle = grad;
          ge.fillRect(px, py, w, h);
        }
        if (!stair && night.chance(1 / 12)) {
          for (const [px, py, w, h] of bay.panes) {
            ge.fillStyle = 'rgba(0,0,0,0.7)';
            ge.fillRect(px, py, w, h / 2);
            g.fillStyle = '#8f8a7c';
            g.fillRect(px, py, w, h / 2);
          }
        }
      }
    }
    for (const s of sills) {
      const sy = s.y % FACADE_S;
      g.fillStyle = 'rgba(20,18,16,0.34)';
      g.fillRect(s.x, sy, s.w, 2);
      const count = Math.max(2, Math.round(s.w / 14));
      for (let k = 0; k < count; k++) {
        const sx = s.x + sootRng.range(1, Math.max(2, s.w - 4));
        const sw = sootRng.range(2, 5);
        const len = sootRng.range(15, 60);
        for (const oy of [0, -FACADE_S]) {
          const top = sy + oy;
          if (top + len < 0 || top > FACADE_S) continue;
          const soot = g.createLinearGradient(0, top, 0, top + len);
          soot.addColorStop(0, 'rgba(28,25,22,0.18)');
          soot.addColorStop(1, 'rgba(28,25,22,0)');
          g.fillStyle = soot;
          g.fillRect(sx, top, sw, len);
        }
      }
    }
    for (let k = 0; k < 28; k++) {
      const wx = sootRng.range(0, FACADE_S - 6);
      const wy = sootRng.range(0, FACADE_S - 40);
      const ww = sootRng.range(3, 10);
      const wh = sootRng.range(20, 64);
      const wash = g.createLinearGradient(0, wy, 0, wy + wh);
      wash.addColorStop(0, 'rgba(38,34,28,0.05)');
      wash.addColorStop(1, 'rgba(38,34,28,0)');
      g.fillStyle = wash;
      g.fillRect(wx, wy, ww, wh);
    }
    const dirt = g.createLinearGradient(0, FACADE_S, 0, FACADE_S - BAY);
    dirt.addColorStop(0, 'rgba(36,33,28,0.34)');
    dirt.addColorStop(1, 'rgba(36,33,28,0)');
    g.fillStyle = dirt;
    g.fillRect(0, FACADE_S - BAY, FACADE_S, BAY);

    map = canvasTexture(c, { repeat: true, smooth: true });
    emissive = canvasTexture(e, { repeat: true, smooth: true });
    cache.set(`${key}-map`, map);
    cache.set(`${key}-emissive`, emissive);
  }
  return { map, emissive };
}

const SIGN_WORDS = ['ラーメン', 'カラオケ', '居酒屋', 'スナック', '喫茶', '薬局', 'ホテル', '寿司'];

/**
 * Eight vertical neon signs side by side, 64 by 256 px each with 4 px padding around every tile.
 * Colors follow SIGN_COLORS in world/scatter.js.
 * @param {number[][]} colors linear rgb triples
 */
export function signAtlas(colors) {
  return cached('signs', () => {
    const c = makeCanvas(512, 256);
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 256);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    SIGN_WORDS.forEach((word, i) => {
      const [r, gg, b] = colors[i % colors.length].map((v) => Math.round(Math.min(1, v) * 255));
      const x = i * 64;
      g.fillStyle = `rgb(${Math.round(r * 0.18)},${Math.round(gg * 0.18)},${Math.round(b * 0.18)})`;
      g.fillRect(x + 4, 4, 56, 248);
      g.strokeStyle = `rgb(${r},${gg},${b})`;
      g.lineWidth = 4;
      g.strokeRect(x + 6, 6, 52, 244);
      g.fillStyle = '#fff6ee';
      const chars = [...word];
      const step = Math.min(56, 224 / chars.length);
      g.font = `bold ${Math.round(step * 0.82)}px ${FONT.jp}`;
      chars.forEach((ch, k) => g.fillText(ch, x + 32, 128 + (k - (chars.length - 1) / 2) * step));
    });
    return canvasTexture(c, { smooth: true });
  });
}

/**
 * Price sign panel for a gas station brand, 128 by 256 px.
 * @param {'kitsune' | 'hoshi' | 'kaze' | 'daruma'} brand
 */
export function brandTexture(brand) {
  return cached(`brand-${brand}`, () => {
    const c = makeCanvas(128, 256);
    const g = c.getContext('2d');
    const bg = brand === 'kitsune' ? '#e2561a' : brand === 'hoshi' ? '#1f4fb8' : brand === 'kaze' ? '#0b7ec8' : '#c82328';
    const label = brand === 'kitsune' ? 'KITSUNE' : brand === 'hoshi' ? 'HOSHI' : brand === 'kaze' ? 'KAZE' : 'DARUMA';
    g.fillStyle = bg;
    g.fillRect(0, 0, 128, 256);
    g.fillStyle = brand === 'daruma' ? '#f6efe0' : '#ffffff';
    if (brand === 'kitsune') {
      g.beginPath();
      g.moveTo(28, 28); g.lineTo(48, 60); g.lineTo(80, 60); g.lineTo(100, 28); g.lineTo(96, 80); g.lineTo(64, 108); g.lineTo(32, 80);
      g.closePath();
      g.fill();
      g.fillStyle = bg;
      g.fillRect(48, 72, 8, 8);
      g.fillRect(72, 72, 8, 8);
    } else if (brand === 'hoshi') {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 18 : 44;
        g.lineTo(64 + Math.cos(a) * r, 68 + Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    } else if (brand === 'kaze') {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 8;
      g.lineCap = 'round';
      for (const [y, x0, x1, curl] of [[44, 20, 96, -12], [68, 16, 108, 12], [92, 28, 86, 10]]) {
        g.beginPath();
        g.moveTo(x0, y);
        g.quadraticCurveTo((x0 + x1) * 0.55, y - 8, x1, y);
        g.quadraticCurveTo(x1 + 8, y + curl, x1 - 10, y + curl);
        g.stroke();
      }
    } else {
      g.beginPath();
      g.ellipse(64, 68, 42, 46, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#c82328';
      g.beginPath();
      g.ellipse(64, 58, 30, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f6efe0';
      g.beginPath();
      g.ellipse(64, 58, 26, 18, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#181414';
      g.fillRect(42, 48, 16, 5);
      g.fillRect(70, 48, 16, 5);
      g.beginPath();
      g.arc(50, 60, 5, 0, Math.PI * 2);
      g.arc(78, 60, 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e0b02c';
      g.fillRect(42, 92, 44, 6);
    }
    g.font = `15px ${FONT.display}`;
    g.textAlign = 'center';
    g.fillStyle = brand === 'daruma' ? '#f6efe0' : '#ffffff';
    heavyText(g, label, 64, 136, 15, 116);
    g.fillStyle = '#101010';
    g.fillRect(12, 156, 104, 84);
    g.font = `19px ${FONT.display}`;
    g.fillStyle = '#ff5a2a';
    heavyText(g, '168', 64, 190, 19, 96);
    g.fillStyle = '#7dff6a';
    heavyText(g, '179', 64, 228, 19, 96);
    return canvasTexture(c, { smooth: true });
  });
}

/** @param {string} hex @param {number} k */
function dimHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = clampByte(((n >> 16) & 255) * k);
  const gg = clampByte(((n >> 8) & 255) * k);
  const b = clampByte((n & 255) * k);
  return `#${((1 << 24) | (r << 16) | (gg << 8) | b).toString(16).slice(1)}`;
}

/**
 * Draws the shelf shopfront tile (128 by 128) with its top at `oy`.
 * @param {CanvasRenderingContext2D} g @param {number} oy @param {boolean} seamless
 */
function drawShopShelves(g, oy, seamless) {
  const S = 128;
  const rng = makeRng(37);
  const wall = g.createLinearGradient(0, oy, 0, oy + S);
  wall.addColorStop(0, '#fff5dc');
  wall.addColorStop(0.7, '#eadbc0');
  wall.addColorStop(1, '#c8b89a');
  g.fillStyle = wall;
  g.fillRect(0, oy, S, S);
  g.fillStyle = 'rgba(255,255,240,0.85)';
  g.fillRect(10, oy + 10, S - 20, 6);
  const palettes = [
    ['#c84232', '#f0e6cc'],
    ['#2f62a6', '#e4ecf4'],
    ['#d6a838', '#422f1a'],
    ['#46884a', '#edf0dc'],
    ['#d8d2c4', '#9e322a'],
  ];
  for (const baseSy of [34, 60, 86, 112]) {
    const sy = oy + baseSy;
    g.fillStyle = '#7a6e58';
    g.fillRect(4, sy + 4, S - 8, 2);
    g.fillStyle = '#baa88c';
    g.fillRect(4, sy, S - 8, 4);
    let x = 8;
    while (x < S - 14) {
      const [body, label] = rng.pick(palettes);
      const kind = rng.int(0, 2);
      if (kind === 0) {
        const bw = rng.int(5, 7);
        const bh = rng.int(14, 18);
        g.fillStyle = body;
        g.fillRect(x, sy - bh, bw, bh);
        g.fillRect(x + 1, sy - bh - 3, bw - 2, 3);
        g.fillStyle = label;
        g.fillRect(x, sy - bh + 5, bw, 5);
        x += bw + rng.int(1, 3);
      } else if (kind === 1) {
        const bw = rng.int(9, 13);
        const bh = rng.int(12, 16);
        g.fillStyle = body;
        g.fillRect(x, sy - bh, bw, bh);
        g.fillStyle = label;
        g.fillRect(x + 1, sy - bh + 3, bw - 2, 4);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(x + bw - 2, sy - bh, 2, bh);
        x += bw + rng.int(2, 3);
      } else {
        const cw = 6;
        const ch = 10;
        for (let stack = 0; stack < 2; stack++) {
          const cy = sy - ch * (stack + 1);
          g.fillStyle = body;
          g.fillRect(x, cy, cw, ch);
          g.fillStyle = label;
          g.fillRect(x, cy + 3, cw, 3);
          g.fillStyle = '#c8cccf';
          g.fillRect(x, cy, cw, 1);
        }
        x += cw + rng.int(2, 3);
      }
    }
    g.fillStyle = '#f2efe6';
    for (let tx = 10; tx < S - 14; tx += 18) g.fillRect(tx, sy + 1, 7, 2);
  }
  g.save();
  if (seamless) {
    g.beginPath();
    g.rect(0, oy, S, S);
    g.clip();
  }
  g.strokeStyle = 'rgba(255,255,245,0.20)';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(28, oy);
  g.lineTo(4, oy + S);
  g.stroke();
  g.restore();
  g.fillStyle = '#3a3e44';
  if (seamless) {
    g.fillRect(0, oy, 2, S);
    g.fillRect(S - 2, oy, 2, S);
  } else {
    g.fillRect(0, oy, 4, S);
  }
  g.fillRect(0, oy, S, 8);
  g.fillRect(62, oy, 4, S);
  g.fillRect(0, oy + S - 6, S, 6);
}

/** A lit shop front seen through the glass (128 px): shelves with bottles, boxes, cans and labels. */
export function shopTexture() {
  return cached('shopfront', () => {
    const S = 128;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    drawShopShelves(g, 0, false);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/**
 * Draws the 12 new ground-floor tiles (rows 4..15) for Kuroshio's extended `shopfrontAtlas(true)`.
 * Every tile is 128 by 128 px and wraps cleanly left-to-right.
 * @param {CanvasRenderingContext2D} g @param {number} S
 */
function drawExtendedShopfronts(g, S) {
  const rng = makeRng(807);
  const mullions = (oy, col, count = 4, top = 0, bot = S) => {
    g.fillStyle = col;
    g.fillRect(0, oy + top, 2, bot - top);
    g.fillRect(S - 2, oy + top, 2, bot - top);
    for (let i = 1; i < count; i++) g.fillRect(Math.round((S * i) / count) - 1, oy + top, 2, bot - top);
  };
  const sheen = (oy, x0, x1) => {
    g.save();
    g.beginPath();
    g.rect(0, oy, S, S);
    g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(x0, oy);
    g.lineTo(x1, oy + S);
    g.stroke();
    g.restore();
  };

  // 4: konbini (bright cool white interior, green/white/blue band, shelves & magazines)
  {
    const oy = 4 * S;
    g.fillStyle = '#f2f7fa';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#1aa04a';
    g.fillRect(0, oy, S, 8);
    g.fillStyle = '#ffffff';
    g.fillRect(0, oy + 8, S, 5);
    g.fillStyle = '#2a6ad8';
    g.fillRect(0, oy + 13, S, 7);
    for (const ly of [30, 52]) {
      g.fillStyle = '#dff2ff';
      g.fillRect(8, oy + ly, S - 16, 4);
    }
    const cols = ['#d8422c', '#2b6ec2', '#e4b82c', '#3c9a4c', '#e6e8ec'];
    for (const sy of [68, 86, 104]) {
      g.fillStyle = '#b4c0c8';
      g.fillRect(4, oy + sy, S - 8, 3);
      for (let x = 8; x < S - 10; x += 8) {
        g.fillStyle = cols[rng.int(0, cols.length - 1)];
        g.fillRect(x, oy + sy - 11, 6, 11);
      }
    }
    g.fillStyle = '#c8d2d8';
    g.fillRect(0, oy + 108, S, 20);
    mullions(oy, '#5a646c', 3);
    sheen(oy, 36, 8);
  }

  // 5: ramen (warm cream kitchen back, wooden counter, red menu slips)
  {
    const oy = 5 * S;
    g.fillStyle = '#f5e2ba';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#4c2c18';
    g.fillRect(0, oy, S, 28);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#fff4d8' : '#d83220';
      g.fillRect(10 + i * 19, oy + 34, 13, 24);
      g.fillStyle = i % 2 ? '#2a1a10' : '#fff0c8';
      g.fillRect(15 + i * 19, oy + 38, 3, 16);
    }
    g.fillStyle = '#9a6838';
    g.fillRect(0, oy + 76, S, 18);
    g.fillStyle = '#6c4422';
    g.fillRect(0, oy + 94, S, 34);
    for (let x = 8; x < S; x += 16) g.fillRect(x, oy + 94, 2, 34);
    g.fillStyle = '#ffeed0';
    for (const bx of [22, 58, 94]) g.fillRect(bx, oy + 68, 12, 8);
    mullions(oy, '#3a2414', 3);
  }

  // 6: arcade (dark hall, magenta/cyan neon lines, cabinet screens)
  {
    const oy = 6 * S;
    g.fillStyle = '#120f24';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#ff2fa6';
    g.fillRect(0, oy + 10, S, 6);
    g.fillStyle = '#1ce8ff';
    g.fillRect(0, oy + 20, S, 4);
    for (let i = 0; i < 4; i++) {
      const cx = 8 + i * 30;
      g.fillStyle = '#26243d';
      g.fillRect(cx, oy + 36, 22, 86);
      g.fillStyle = i % 2 ? '#1ce8ff' : '#ff2fa6';
      g.fillRect(cx + 3, oy + 40, 16, 8);
      g.fillStyle = i % 2 ? '#c0faff' : '#ffc0e8';
      g.fillRect(cx + 3, oy + 54, 16, 22);
      g.fillStyle = '#3a3758';
      g.fillRect(cx + 2, oy + 80, 18, 6);
    }
    mullions(oy, '#080614', 2);
  }

  // 7: pachinko (gold frame, glowing jewel rows, dazzling lamps)
  {
    const oy = 7 * S;
    g.fillStyle = '#261408';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#e0b02c';
    g.fillRect(0, oy, S, 10);
    g.fillRect(0, oy + S - 8, S, 8);
    for (let x = 6; x < S; x += 14) {
      g.fillStyle = x % 28 === 6 ? '#fff2a0' : '#ff5a90';
      g.fillRect(x, oy + 14, 8, 8);
    }
    for (let r = 0; r < 3; r++) {
      const ry = oy + 32 + r * 28;
      for (let i = 0; i < 5; i++) {
        g.fillStyle = '#d49a20';
        g.fillRect(6 + i * 24, ry, 20, 22);
        g.fillStyle = (i + r) % 2 ? '#fff0c0' : '#ff90c8';
        g.fillRect(9 + i * 24, ry + 3, 14, 10);
      }
    }
    sheen(oy, 20, 74);
  }

  // 8: bank (pale travertine stone, bronze window grille & frosted teller bay)
  {
    const oy = 8 * S;
    g.fillStyle = '#cfc9be';
    g.fillRect(0, oy, S, S);
    for (let y = 0; y < S; y += 22) {
      g.fillStyle = '#b4aea2';
      g.fillRect(0, oy + y, S, 2);
    }
    g.fillStyle = '#2b3238';
    g.fillRect(10, oy + 20, S - 20, 88);
    g.fillStyle = '#8fa0a8';
    g.fillRect(16, oy + 26, S - 32, 46);
    g.fillStyle = '#7c5d32';
    g.fillRect(10, oy + 72, S - 20, 8);
    for (let x = 22; x < S - 16; x += 20) g.fillRect(x, oy + 20, 3, 88);
    sheen(oy, 30, 12);
  }

  // 9: lobby (warm architectural glass, dark frames, amber elevator core)
  {
    const oy = 9 * S;
    const bg = g.createLinearGradient(0, oy, 0, oy + S);
    bg.addColorStop(0, '#443422');
    bg.addColorStop(0.55, '#d4b47e');
    bg.addColorStop(1, '#786248');
    g.fillStyle = bg;
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#ffe9be';
    g.fillRect(18, oy + 12, 34, 96);
    g.fillRect(76, oy + 12, 34, 96);
    g.fillStyle = '#5c4228';
    g.fillRect(0, oy + 96, S, 32);
    for (let x = 0; x < S; x += 32) {
      g.fillStyle = '#262a30';
      g.fillRect(x, oy, 3, S);
    }
    sheen(oy, 44, 6);
  }

  // 10: carpark (deep dark concrete mouth, yellow/black caution stripe, ceiling tube)
  {
    const oy = 10 * S;
    g.fillStyle = '#121316';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#282a2e';
    g.fillRect(0, oy, S, 18);
    g.fillStyle = '#f2c51c';
    for (let x = 0; x < S; x += 24) g.fillRect(x, oy + 12, 12, 6);
    g.fillStyle = '#202226';
    g.fillRect(0, oy + 86, S, 42);
    g.fillStyle = '#626468';
    g.fillRect(26, oy + 108, 76, 3);
    g.fillStyle = '#9aa8b4';
    g.fillRect(42, oy + 26, 44, 4);
    g.fillStyle = '#36383e';
    g.fillRect(0, oy, 8, S);
    g.fillRect(S - 8, oy, 8, S);
  }

  // 11: izakaya (dark charred timber slats, glowing warm shoji & bottle wall)
  {
    const oy = 11 * S;
    g.fillStyle = '#241810';
    g.fillRect(0, oy, S, S);
    for (let x = 0; x < S; x += 6) {
      g.fillStyle = x % 12 ? '#342216' : '#1b120b';
      g.fillRect(x, oy, 5, S);
    }
    g.fillStyle = '#ffb85c';
    g.fillRect(10, oy + 36, 108, 50);
    g.fillStyle = '#2b1b12';
    for (let x = 10; x <= 118; x += 18) g.fillRect(x, oy + 36, 3, 50);
    for (let y = 52; y < 86; y += 17) g.fillRect(10, oy + y, 108, 2);
    g.fillStyle = '#6c321c';
    g.fillRect(16, oy + 62, 6, 16);
    g.fillRect(28, oy + 66, 6, 12);
    g.fillStyle = '#2e6838';
    g.fillRect(40, oy + 60, 6, 18);
    g.fillStyle = '#f0c478';
    g.fillRect(80, oy + 64, 6, 14);
  }

  // 12: showroom (bright white auto gallery, glossy floor tiles, overhead strip lights)
  {
    const oy = 12 * S;
    g.fillStyle = '#eef2f6';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#c8d2dc';
    g.fillRect(0, oy + 88, S, 40);
    g.fillStyle = '#ffffff';
    g.fillRect(14, oy + 12, 38, 6);
    g.fillRect(76, oy + 12, 38, 6);
    g.fillStyle = '#8fa4b8';
    for (let x = 0; x < S; x += 32) g.fillRect(x, oy + 88, 2, 40);
    g.fillStyle = '#2f5a8a';
    g.fillRect(0, oy + 26, S, 4);
    mullions(oy, '#9aa8b4', 2);
    sheen(oy, 60, 18);
  }

  // 13: pharmacy (bright white/mint wall, green header, neat pill boxes & cross)
  {
    const oy = 13 * S;
    g.fillStyle = '#f2faf6';
    g.fillRect(0, oy, S, S);
    g.fillStyle = '#1d7a3a';
    g.fillRect(0, oy, S, 18);
    g.fillStyle = '#ffffff';
    g.fillRect(58, oy + 3, 12, 12);
    g.fillStyle = '#1d7a3a';
    g.fillRect(62, oy + 5, 4, 8);
    g.fillRect(60, oy + 7, 8, 4);
    const pcols = ['#28a862', '#ffffff', '#3a86d8', '#e86a42'];
    for (const sy of [46, 70, 94]) {
      g.fillStyle = '#c8dcd0';
      g.fillRect(6, oy + sy, S - 12, 3);
      for (let x = 10; x < S - 12; x += 10) {
        g.fillStyle = pcols[rng.int(0, pcols.length - 1)];
        g.fillRect(x, oy + sy - 13, 8, 12);
      }
    }
    mullions(oy, '#4e7a62', 3);
    sheen(oy, 24, 2);
  }

  // 14: service gate (dark louvered steel service door with hazard stripe)
  {
    const oy = 14 * S;
    g.fillStyle = '#484c52';
    g.fillRect(0, oy, S, S);
    for (let y = 0; y < S; y += 8) {
      g.fillStyle = '#32353a';
      g.fillRect(0, oy + y, S, 2);
      g.fillStyle = '#5c6066';
      g.fillRect(0, oy + y + 2, S, 2);
    }
    g.fillStyle = '#d4a820';
    g.fillRect(0, oy + S - 14, S, 8);
    g.fillStyle = '#1c1d20';
    for (let x = 0; x < S; x += 16) g.fillRect(x, oy + S - 14, 8, 8);
  }

  // 15: neutral concrete backing
  {
    const oy = 15 * S;
    g.fillStyle = '#686a6c';
    g.fillRect(0, oy, S, S);
    for (let y = 0; y < S; y += 32) {
      g.fillStyle = '#525456';
      g.fillRect(0, oy + y, S, 2);
    }
    for (let x = 0; x < S; x += 42) {
      g.fillStyle = '#525456';
      g.fillRect(x, oy, 2, S);
    }
  }
}

/**
 * Four 128 by 128 shopfront tiles stacked vertically (128 by 512), each seamless left-to-right:
 * 0 shelves, 1 izakaya (0.8 brightness), 2 cafe/barber, 3 closed shutter (0.35 brightness).
 * When `extended` is true, stacks 16 tiles (128 by 2048) adding Kuroshio's 10 ground-floor fronts and gate.
 * @param {boolean} [extended]
 */
export function shopfrontAtlas(extended = false) {
  return cached(extended ? 'shopfront-atlas-ex' : 'shopfront-atlas', () => {
    const S = 128;
    const rows = extended ? 16 : 4;
    const c = makeCanvas(S, S * rows);
    const g = c.getContext('2d');

    drawShopShelves(g, 0, true);

    {
      const oy = S;
      const d = (hex) => dimHex(hex, 0.8);
      g.fillStyle = d('#3a2618');
      g.fillRect(0, oy, S, S);
      g.fillStyle = d('#26180f');
      for (let y = 8; y < S; y += 12) g.fillRect(0, oy + y, S, 1);
      g.fillStyle = d('#ffca7a');
      g.fillRect(0, oy + 40, S, 52);
      g.fillStyle = d('#3a2618');
      g.fillRect(32, oy + 40, 2, 52);
      g.fillRect(64, oy + 40, 2, 52);
      g.fillRect(96, oy + 40, 2, 52);
      g.fillStyle = d('#2c1c12');
      g.fillRect(0, oy + 92, S, 4);
      for (let i = 0; i < 5; i++) {
        const nx = 3 + i * 25;
        g.fillStyle = d('#7c1f1c');
        g.fillRect(nx, oy + 34, 22, 28);
        g.fillStyle = d('#f0e2c8');
        g.fillRect(nx + 7, oy + 43, 8, 2);
        g.fillRect(nx + 10, oy + 41, 2, 12);
        g.fillRect(nx + 6, oy + 49, 10, 2);
      }
      for (const lx of [12, 104]) {
        g.fillStyle = d('#1e1410');
        g.fillRect(lx + 2, oy + 56, 8, 2);
        g.fillRect(lx + 2, oy + 74, 8, 2);
        g.fillStyle = d('#e2482c');
        g.fillRect(lx, oy + 58, 12, 16);
        g.fillStyle = d('#ff9e70');
        g.fillRect(lx + 2, oy + 62, 8, 8);
      }
    }

    {
      const oy = S * 2;
      g.fillStyle = '#1f3a30';
      g.fillRect(0, oy, S, S);
      g.fillStyle = '#e9d9b4';
      g.fillRect(3, oy + 14, S - 6, 86);
      g.fillStyle = '#8a6a44';
      g.fillRect(3, oy + 84, S - 6, 16);
      g.fillStyle = '#6b5030';
      g.fillRect(3, oy + 84, S - 6, 3);
      for (const lx of [26, 64, 102]) {
        g.fillStyle = '#2a2a2a';
        g.fillRect(lx - 1, oy + 14, 2, 20);
        g.fillStyle = 'rgba(255,240,200,0.35)';
        g.fillRect(lx - 10, oy + 32, 20, 14);
        g.fillStyle = '#fff0c8';
        g.fillRect(lx - 5, oy + 32, 10, 6);
      }
      for (const px of [12, 104]) {
        g.fillStyle = '#5e3c28';
        g.fillRect(px + 2, oy + 86, 8, 12);
        g.fillStyle = '#233b27';
        g.fillRect(px + 5, oy + 60, 2, 26);
        for (const [lx, ly, lw] of [[-6, 74, 11], [7, 70, 11], [-8, 62, 13], [7, 58, 13], [-3, 50, 9], [6, 48, 8]]) g.fillRect(px + lx, oy + ly, lw, 5);
      }
      g.fillStyle = '#162821';
      g.fillRect(0, oy + 100, S, 3);
      g.fillRect(0, oy + 124, S, 4);
    }

    {
      const oy = S * 3;
      const d = (hex) => dimHex(hex, 0.35);
      g.fillStyle = d('#6d7074');
      g.fillRect(0, oy, S, S);
      for (let y = 0; y < S; y += 6) {
        g.fillStyle = d('#4c4f53');
        g.fillRect(0, oy + y, S, 1);
        g.fillStyle = d('#808488');
        g.fillRect(0, oy + y + 1, S, 1);
      }
      const foot = g.createLinearGradient(0, oy + 88, 0, oy + S);
      foot.addColorStop(0, 'rgba(0,0,0,0)');
      foot.addColorStop(1, 'rgba(0,0,0,0.45)');
      g.fillStyle = foot;
      g.fillRect(0, oy + 88, S, 40);
      g.fillStyle = d('#d8d2c0');
      g.fillRect(57, oy + 62, 14, 18);
      g.fillStyle = d('#4a4842');
      g.fillRect(59, oy + 66, 10, 2);
      g.fillRect(59, oy + 70, 8, 2);
      g.fillRect(59, oy + 74, 10, 2);
      g.fillStyle = 'rgba(255,216,144,0.16)';
      g.fillRect(42, oy + 11, 44, 16);
      g.fillStyle = d('#ffd890');
      g.fillRect(54, oy + 6, 20, 5);
    }

    if (extended) drawExtendedShopfronts(g, S);

    const t = canvasTexture(c, { smooth: true });
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Words on the shop signboards, one per row of `shopSignAtlas`; the last row is the parking sign. */
export const SHOP_SIGNS = ['ラーメン', '居酒屋', '薬局', '書店', '喫茶', '理容', '酒', '寿司'];
/** Layout of the padded `shopSignAtlas` canvas (9 rows, 4 px padding on every side of each tile). */
export const SHOP_SIGN_ATLAS = { w: 264, h: 648, pad: 4, tileW: 256, tileH: 64, slot: 72 };

/** Nine horizontal signboards at 2x size (256 by 64 px each) inside 4 px per-tile padding. */
export function shopSignAtlas() {
  return cached('shop-signs', () => {
    const { w, h, pad, tileW, slot } = SHOP_SIGN_ATLAS;
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    const bg = ['#c81e1e', '#7a1414', '#1d7a3a', '#1d4fa6', '#5a3a22', '#2a2a2e', '#f2e8d0', '#f4f4f0'];
    const fg = ['#fff4d0', '#ffe08a', '#ffffff', '#ffffff', '#ffd9a0', '#ff5a5a', '#8a1414', '#c81e1e'];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    SHOP_SIGNS.forEach((word, i) => {
      const sy = i * slot;
      const ty = sy + pad;
      g.fillStyle = bg[i];
      g.fillRect(0, sy, w, slot);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(pad + 4, ty + 4, tileW - 8, 4);
      g.fillStyle = fg[i];
      g.font = `bold 44px ${FONT.jp}`;
      g.fillText(word, pad + tileW / 2, ty + 34);
    });
    const sy = 8 * slot;
    const ty = sy + pad;
    g.fillStyle = '#1d4fa6';
    g.fillRect(0, sy, w, slot);
    g.fillStyle = '#ffffff';
    g.fillRect(pad + 8, ty + 6, 52, 52);
    g.fillStyle = '#1d4fa6';
    g.font = `32px ${FONT.display}`;
    heavyText(g, 'P', pad + 34, ty + 34, 32, 48);
    g.fillStyle = '#ffd23a';
    g.font = `20px ${FONT.display}`;
    heavyText(g, '24H  ¥300', pad + 160, ty + 34, 20, 176);
    return canvasTexture(c, { smooth: true });
  });
}

/** Awning cloth (64 by 32 px): stripes tinted by vertex color, weave lines, rain grime and a dark hem. */
export function awningTexture() {
  return cached('awning', () => {
    const W = 64;
    const H = 32;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rng = makeRng(33);
    for (let x = 0; x < W; x += 16) {
      g.fillStyle = '#ffffff';
      g.fillRect(x, 0, 8, H);
      g.fillStyle = '#b8b8b8';
      g.fillRect(x + 8, 0, 8, H);
    }
    g.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
    for (let i = 0; i < 10; i++) {
      const rx = rng.range(0, W - 3);
      const rh = rng.range(10, 26);
      const run = g.createLinearGradient(0, 0, 0, rh);
      run.addColorStop(0, rng.chance(0.3) ? 'rgba(116,66,36,0.24)' : 'rgba(42,38,32,0.18)');
      run.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = run;
      g.fillRect(rx, 0, rng.range(1, 3), rh);
    }
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 26, W, 6);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** Dark timber lattice (koshi, 64 px) for a machiya's front: vertical slats, grain, rust dots and grime. */
export function latticeTexture() {
  return cached('lattice', () => {
    const S = 64;
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    const rng = makeRng(34);
    g.fillStyle = '#1a120c';
    g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 8) {
      g.fillStyle = '#c8b090';
      g.fillRect(x, 0, 4, S);
      g.fillStyle = '#9a8266';
      g.fillRect(x + 3, 0, 1, S);
      g.fillStyle = 'rgba(48,32,20,0.32)';
      g.fillRect(x + 1, rng.range(4, 24), 1, rng.range(8, 28));
    }
    g.fillStyle = '#c8b090';
    g.fillRect(0, 0, S, 4);
    g.fillStyle = 'rgba(116,62,32,0.45)';
    for (let x = 2; x < S; x += 8) g.fillRect(x - 1, 2, 2, 4);
    const grime = g.createLinearGradient(0, 42, 0, S);
    grime.addColorStop(0, 'rgba(20,16,12,0)');
    grime.addColorStop(1, 'rgba(20,16,12,0.36)');
    g.fillStyle = grime;
    g.fillRect(0, 42, S, 22);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}

/** One parking bay (64 by 128 px, 2.5 m by 5 m): mottled asphalt, worn line, oil spots and wheel stop. */
export function parkingTexture() {
  return cached('parking', () => {
    const W = 64;
    const H = 128;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const rng = makeRng(7);
    const mottle = tileNoise(W, H, 4, 8, rng);
    const img = g.createImageData(W, H);
    const data = img.data;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = 1 + mottle(x, y) * 0.2 + (rng.next() - 0.5) * 0.14;
        const o = (y * W + x) * 4;
        data[o] = clampByte(62 * k);
        data[o + 1] = clampByte(63 * k);
        data[o + 2] = clampByte(67 * k);
        data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (const tx of [18, 46]) {
      const rut = g.createLinearGradient(tx - 6, 0, tx + 6, 0);
      rut.addColorStop(0, 'rgba(18,18,20,0)');
      rut.addColorStop(0.5, 'rgba(18,18,20,0.18)');
      rut.addColorStop(1, 'rgba(18,18,20,0)');
      g.fillStyle = rut;
      g.fillRect(tx - 6, 0, 12, H);
    }
    for (let i = 0; i < 4; i++) {
      const ox = rng.range(24, 40);
      const oy = rng.range(30, 68);
      const r = rng.range(5, 11);
      const spot = g.createRadialGradient(ox, oy, 0, ox, oy, r);
      spot.addColorStop(0, 'rgba(18,18,20,0.48)');
      spot.addColorStop(1, 'rgba(18,18,20,0)');
      g.fillStyle = spot;
      g.beginPath();
      g.arc(ox, oy, r, 0, Math.PI * 2);
      g.fill();
    }
    drawWornPaint(g, 0, 0, 4, H, 71, { ragged: false });
    g.fillStyle = 'rgba(20,18,16,0.38)';
    g.fillRect(16, 18, 32, 2);
    g.fillStyle = '#d8b030';
    g.fillRect(16, 12, 32, 6);
    g.fillStyle = 'rgba(120,64,34,0.35)';
    g.fillRect(20, 18, 2, 7);
    g.fillRect(42, 18, 2, 6);
    g.fillStyle = 'rgba(30,28,24,0.28)';
    g.fillRect(22, 13, 6, 3);
    g.fillRect(36, 14, 5, 3);
    return canvasTexture(c, { repeat: true, smooth: true });
  });
}
