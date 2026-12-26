/**
 * The one picture all houses are made of: walls, roofs, windows, doors, lamps and what stands round them, so that a square of the town has them in
 * one draw call. A strip runs round the whole width (8 m) and is laid along a wall as often as it is long; a tile is one thing. Strips are pale and
 * take their color from the vertices, tiles have their own. Drawn in blocks of 4 texels, the size `psx.js` shows them in, 16 to a meter.
 */

import { makeCanvas, canvasTexture } from './textures.js';
import { makeRng } from '../core/rng.js';

/** Blocks across and down, and texels in a block. */
export const HOME_ATLAS = { w: 128, h: 512, block: 4, span: 8 };

/** Strips: first row and rows, in blocks, and how many meters of wall, slope or ground their height is. @type {Record<string, [number, number, number]>} */
export const STRIPS = {
  plaster: [0, 28, 3], siding: [28, 32, 3], boards: [60, 32, 3], stone: [92, 32, 3], kawara: [124, 36, 5], seam: [160, 24, 5],
  lattice: [184, 28, 2.5], cblock: [212, 20, 1.5], slats: [232, 16, 1], gravel: [248, 16, 2], concrete: [264, 16, 2], drain: [280, 8, 0.5], glass: [494, 17, 1],
};

/** Tiles: column, row, columns and rows, in blocks. @type {Record<string, [number, number, number, number]>} */
export const TILES = {
  winDark0: [0, 288, 32, 22], winDark1: [32, 288, 32, 22], winDark2: [64, 288, 32, 22], winDark3: [96, 288, 32, 22],
  winWarm0: [0, 310, 32, 22], winWarm1: [32, 310, 32, 22], winCold: [64, 310, 32, 22], winWarm2: [96, 310, 32, 22],
  tallDark0: [0, 332, 32, 32], tallDark1: [32, 332, 32, 32], tallWarm: [64, 332, 32, 32], tallCold: [96, 332, 32, 32],
  shojiDark: [0, 364, 32, 32], shojiWarm: [32, 364, 32, 32], mushiko: [64, 364, 32, 32], shutter: [96, 364, 32, 32],
  doorWood: [0, 396, 16, 34], doorSlit: [16, 396, 16, 34], genkan: [32, 396, 16, 34], genkanLit: [48, 396, 16, 34],
  doorBlue: [64, 396, 16, 34], doorGreen: [80, 396, 16, 34], doorSand: [96, 396, 16, 34], lobby: [112, 396, 16, 34],
  bathDark: [0, 430, 16, 22], bathLit: [16, 430, 16, 22], futon0: [32, 430, 16, 22], futon1: [48, 430, 16, 22], noren: [64, 430, 32, 22], sudare: [96, 430, 32, 22],
  ac: [0, 452, 16, 16], meter: [16, 452, 16, 16], lampWarm: [32, 452, 16, 16], lampCold: [48, 452, 16, 16],
  lantern: [64, 452, 16, 16], paper: [80, 452, 16, 16], post: [96, 452, 16, 16], plain: [112, 452, 16, 16],
  stairLit: [0, 468, 16, 24], frosted: [16, 468, 16, 24], screen: [32, 468, 32, 24], namako: [64, 468, 32, 24], futon2: [96, 468, 16, 24], leaves: [112, 468, 16, 24],
};

/** Where a strip's height `t` (0 its foot, 1 its top) lies in the texture. @param {string} name @param {number} t */
export function stripV(name, t) {
  const [row, rows] = STRIPS[name];
  return 1 - (row + rows - 0.3 - (rows - 0.6) * t) / HOME_ATLAS.h;
}

/** The rectangle of a tile: u0, v0, u1, v1. @param {string} name @returns {[number, number, number, number]} */
export function tileUv(name) {
  const [x, y, w, h] = TILES[name];
  // Leaves are laid side by side: no light rim of a neighbor may show between them.
  const e = name === 'leaves' ? 1.5 : 0.2;
  return [(x + e) / HOME_ATLAS.w, 1 - (y + h - e) / HOME_ATLAS.h, (x + w - e) / HOME_ATLAS.w, 1 - (y + e) / HOME_ATLAS.h];
}

/** @type {{ map: import('three').Texture, emissive: import('three').Texture } | null} */
let made = null;

/** @returns {{ map: import('three').Texture, emissive: import('three').Texture }} */
export function homeAtlas() {
  if (made) return made;
  const B = HOME_ATLAS.block;
  const c = makeCanvas(HOME_ATLAS.w * B, HOME_ATLAS.h * B);
  const e = makeCanvas(HOME_ATLAS.w * B, HOME_ATLAS.h * B);
  paintHomes(/** @type {any} */ (c.getContext('2d')), /** @type {any} */ (e.getContext('2d')));
  made = { map: canvasTexture(c, { repeat: true, smooth: true }), emissive: canvasTexture(e, { repeat: true, smooth: true }) };
  return made;
}

/** Paints the picture and its lights. @param {CanvasRenderingContext2D} g @param {CanvasRenderingContext2D} ge */
export function paintHomes(g, ge) {
  const B = HOME_ATLAS.block;
  const rng = makeRng(330);
  /** @param {CanvasRenderingContext2D} on @param {string} color @param {number} x @param {number} y @param {number} w @param {number} h */
  const on = (on, color, x, y, w, h) => {
    on.fillStyle = color;
    on.fillRect(x * B, y * B, w * B, h * B);
  };
  const grey = (/** @type {number} */ v) => { const k = Math.max(0, Math.min(255, Math.round(v))); return `rgb(${k},${k},${k})`; };
  /** A strip filled block by block with a grey. @param {string} name @param {(x: number, y: number, rows: number) => number} f */
  const strip = (name, f) => {
    const [y0, rows] = STRIPS[name];
    for (let y = 0; y < rows; y++) for (let x = 0; x < HOME_ATLAS.w; x++) on(g, grey(f(x, y, rows)), x, y0 + y, 1, 1);
  };
  on(ge, '#000', 0, 0, HOME_ATLAS.w, HOME_ATLAS.h);
  on(g, '#808080', 0, 0, HOME_ATLAS.w, HOME_ATLAS.h);

  // Soot runs down the plaster in streaks, a different length each.
  const runs = Array.from({ length: HOME_ATLAS.w }, () => (rng.chance(0.2) ? rng.range(4, 20) : 0));
  strip('plaster', (x, y) => 226 + rng.range(-7, 7) - (y < runs[x] ? 13 * (1 - y / runs[x]) : 0) - (y > 24 ? (y - 24) * 7 : 0));
  strip('siding', (x, y) => (y % 4 === 3 ? 158 : y % 4 === 0 ? 240 : 222) + rng.range(-4, 4) - ((x + (y >> 2) * 37) % 64 === 0 ? 46 : 0));
  const planks = Array.from({ length: 43 }, () => rng.range(-20, 20));
  strip('boards', (x, y) => (x % 3 === 0 ? 140 : 208 + planks[Math.floor(x / 3) % 43]) + rng.range(-9, 9) - (y > 26 ? (y - 26) * 6 : 0));
  strip('stone', (x, y) => {
    const row = y >> 2;
    const at = (x + row * 5) % 8;
    return y % 4 === 3 || at === 0 ? 178 : 212 + Math.sin(row * 7.3 + Math.floor((x + row * 5) / 8) * 3.1) * 13 + rng.range(-4, 4);
  });
  // Pantiles: ribs down the slope, a dark step under every course.
  strip('kawara', (x, y) => [232, 205, 160, 118][x % 4] * (y % 3 === 2 ? 0.62 : y % 3 === 0 ? 1.06 : 0.95) + rng.range(-9, 9));
  strip('seam', (x, y) => (x % 6 === 0 ? 246 : x % 6 === 1 ? 128 : 192) + rng.range(-4, 4) - (y % 12 === 0 ? 18 : 0));
  strip('lattice', (x, y, rows) => (y < 2 || y >= rows - 2 || y === 13 ? 208 : x % 2 ? 36 : 200 + rng.range(-20, 20)));
  strip('cblock', (x, y) => {
    const row = Math.floor((y - 2) / 3);
    if (y < 2) return 236;
    if (row === 1 && Math.floor(x / 6) % 4 === 1 && x % 6 > 1 && (y - 2) % 3 < 2) return 62;
    return (y - 2) % 3 === 2 || (x + (row % 2) * 3) % 6 === 0 ? 152 : 204 + rng.range(-14, 10) - (y > 15 ? 18 : 0);
  });
  strip('slats', (x, y, rows) => (y < 2 || y >= rows - 1 ? 230 : x % 3 === 0 ? 214 : 52));
  strip('gravel', () => 176 + rng.range(-52, 46));
  strip('concrete', (x, y) => (x % 32 === 0 || y === 15 ? 138 : 196 + rng.range(-8, 8)));
  strip('drain', (x, y) => (y === 0 || y === 7 ? 206 : x % 16 < 2 ? 190 : x % 2 ? 92 : 40));

  // Panels of milk glass between posts, a balcony's rail.
  const [glass, tall] = STRIPS.glass;
  for (let x = 0; x < HOME_ATLAS.w; x += 20) {
    on(g, '#a8b8ba', x, glass, 20, tall);
    for (let i = 0; i < 8; i++) on(g, '#bccaca', x + 3 + i, glass + 4 + i, 4, 1);
    on(g, '#d8dcda', x, glass, 1, tall);
    on(g, '#d8dcda', x, glass, 20, 2);
    on(g, '#7e8a8c', x, glass + tall - 1, 20, 1);
  }

  /** @param {string} name @param {(on: (color: string, x: number, y: number, w: number, h: number) => void, light: (color: string, x: number, y: number, w: number, h: number) => void, w: number, h: number) => void} f */
  const tile = (name, f) => {
    const [x0, y0, w, h] = TILES[name];
    f((color, x, y, ww, hh) => on(g, color, x0 + x, y0 + y, ww, hh), (color, x, y, ww, hh) => on(ge, color, x0 + x, y0 + y, ww, hh), w, h);
  };
  const FRAME = '#c9ccca';
  const WARM = ['#ffc46a', '#ffb452', '#ffd894'];
  /**
   * Sliding panes in a metal frame, the curtains behind them, and a sky that the upper corner mirrors.
   * @param {string} name @param {{ frame?: string, glass?: string, curtain?: [string, number, number][], light?: string, dim?: number, lace?: boolean }} o
   *   `curtain`: color, from, to, as shares of the width
   */
  const panes = (name, { frame = FRAME, glass = '#26333d', curtain = [], light = '', lace = false }) => tile(name, (put, lit, w, h) => {
    put(frame, 0, 0, w, h);
    put('#6d7274', 0, h - 1, w, 1);
    put(glass, 2, 2, w - 4, h - 4);
    if (light) lit(light, 2, 2, w - 4, h - 4);
    else for (let i = 0; i < h - 6; i++) put(i < 5 ? '#6f8796' : '#475a66', Math.max(2, w - 6 - i - 4), 2 + i, 3, 1);
    if (lace) for (let x = 2; x < w - 2; x++) put(x % 3 ? '#a9b0ae' : '#8b9492', x, 2, 1, h - 4);
    for (const [color, a, b] of curtain) {
      const [x0, x1] = [Math.round(2 + a * (w - 4)), Math.round(2 + b * (w - 4))];
      for (let x = x0; x < x1; x++) {
        put(color, x, 2, 1, h - 4);
        if (x % 3 === 0) { g.globalAlpha = 0.25; put('#000000', x, 2, 1, h - 4); g.globalAlpha = 1; }
        if (light) { ge.globalAlpha = x % 3 ? 0.34 : 0.5; lit('#000000', x, 2, 1, h - 4); ge.globalAlpha = 1; }
      }
    }
    if (light) { ge.globalAlpha = 0.3; lit('#000000', 2, h - 7, w - 4, 5); ge.globalAlpha = 1; }
    const mid = w / 2 - 1;
    put(frame, mid, 1, 2, h - 2);
    lit('#000000', mid, 1, 2, h - 2);
  });
  panes('winDark0', { lace: true });
  panes('winDark1', { curtain: [['#8d7a62', 0, 0.24], ['#8d7a62', 0.76, 1]] });
  panes('winDark2', {});
  panes('winDark3', { curtain: [['#5d7284', 0, 0.62]] });
  panes('winWarm0', { glass: '#8a7650', light: WARM[0], curtain: [['#a8906c', 0, 0.2], ['#a8906c', 0.8, 1]] });
  panes('winWarm1', { glass: '#8a7650', light: WARM[1], curtain: [['#b09a78', 0, 0.98]] });
  panes('winCold', { glass: '#7f8f96', light: '#d4e8ff', curtain: [['#8aa0b0', 0.62, 1]] });
  panes('winWarm2', { glass: '#8a7650', light: WARM[2] });
  panes('tallDark0', { lace: true });
  panes('tallDark1', { curtain: [['#7a6a5a', 0, 0.3]] });
  panes('tallWarm', { glass: '#8a7650', light: WARM[0], curtain: [['#a8906c', 0, 0.26], ['#a8906c', 0.86, 1]] });
  panes('tallCold', { glass: '#7f8f96', light: '#dcecff', curtain: [['#90a4b0', 0, 0.18]] });

  /** @param {string} name @param {string} paper @param {string} light */
  const shoji = (name, paper, light) => tile(name, (put, lit, w, h) => {
    put('#4a3424', 0, 0, w, h);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 5; y++) {
      const at = /** @type {const} */ ([2 + x * 7, 2 + y * 5, 6, 4]);
      put(y === 4 ? '#6a4e36' : paper, ...at);
      if (light && y < 4) lit(light, ...at);
    }
    put('#3a281c', w / 2 - 1, 0, 2, h);
    lit('#000000', w / 2 - 1, 0, 2, h);
  });
  shoji('shojiDark', '#b9b4a2', '');
  shoji('shojiWarm', '#d9c79c', '#ffbe66');
  tile('mushiko', (put, _lit, w, h) => {
    put('#cfc9ba', 0, 0, w, h);
    put('#a9a394', 3, 7, w - 6, h - 14);
    for (let x = 4; x < w - 5; x += 3) put('#1c1a18', x, 9, 1, h - 18);
  });
  tile('shutter', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) put(y % 3 === 0 ? '#74797c' : y % 3 === 1 ? '#b0b4b5' : '#989d9f', 0, y, w, 1);
    put('#6a6f72', 0, h - 2, w, 2);
    put('#50565a', w / 2 - 2, h - 6, 4, 2);
  });

  const door = (/** @type {string} */ name, /** @type {string} */ frame, /** @type {string} */ leaf, /** @type {string} */ slit, /** @type {string} */ light) => tile(name, (put, lit, w, h) => {
    put(frame, 0, 0, w, h);
    put(leaf, 2, 2, w - 4, h - 2);
    for (let y = 6; y < h; y += 6) { g.globalAlpha = 0.18; put('#000000', 2, y, w - 4, 1); g.globalAlpha = 1; }
    if (slit) put(slit, w - 7, 5, 2, h - 12);
    if (light) lit(light, w - 7, 5, 2, h - 12);
    put('#d6d2c4', 3, 18, 1, 5);
  });
  door('doorWood', '#33302c', '#7a4c2c', '#2c3a42', '');
  door('doorSlit', '#33302c', '#5c3a26', '#d8b070', '#ffc878');
  door('doorBlue', '#8f9496', '#45606e', '', '');
  door('doorGreen', '#8f9496', '#4c6656', '', '');
  door('doorSand', '#8f9496', '#a08c72', '', '');
  const genkan = (/** @type {string} */ name, /** @type {string} */ glass, /** @type {string} */ light) => tile(name, (put, lit, w, h) => {
    put('#4a3222', 0, 0, w, h);
    put(glass, 1, 2, w - 2, h - 9);
    if (light) lit(light, 1, 2, w - 2, h - 9);
    for (let x = 1; x < w; x += 2) { put('#5a3e2a', x, 2, 1, h - 9); lit('#000000', x, 2, 1, h - 9); }
    for (const y of [2, 14, 27]) { put('#5a3e2a', 1, y, w - 2, 1); lit('#000000', 1, y, w - 2, 1); }
    put('#2e2018', 7, 0, 2, h);
  });
  genkan('genkan', '#8f948c', '');
  genkan('genkanLit', '#d8b878', '#ffc470');
  tile('lobby', (put, lit, w, h) => {
    put('#565b5e', 0, 0, w, h);
    put('#b8b090', 1, 2, w - 2, h - 3);
    lit('#ffe2b0', 1, 2, w - 2, h - 3);
    put('#565b5e', 7, 0, 2, h);
    lit('#000000', 7, 0, 2, h);
  });

  for (const [name, glass, light] of [['bathDark', '#7f8c8c', ''], ['bathLit', '#d6cfae', '#ffe4ac']]) tile(name, (put, lit, w, h) => {
    put(FRAME, 0, 0, w, h);
    put(glass, 2, 2, w - 4, h - 4);
    if (light) lit(light, 2, 2, w - 4, h - 4);
    for (let x = 3; x < w - 2; x += 3) { put('#aeb2b0', x, 1, 1, h - 2); lit('#000000', x, 1, 1, h - 2); }
  });
  const futon = (/** @type {string} */ name, /** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ hem) => tile(name, (put, _lit, w, h) => {
    put(a, 0, 0, w, h);
    for (let x = 1; x < w; x += 4) put(b, x, 0, 2, h);
    put(hem, 0, h - 3, w, 3);
    put(hem, 0, 0, w, 2);
  });
  futon('futon0', '#e8e4dc', '#c8d4e4', '#f6f4ee');
  futon('futon1', '#d88a94', '#f0d4cc', '#f4ece4');
  futon('futon2', '#5a78a8', '#d8dce4', '#e8e4dc');
  tile('noren', (put, _lit, w, h) => {
    put('#1e2c50', 0, 0, w, h);
    put('#6a4c30', 0, 0, w, 1);
    for (const x of [8, 16, 24]) put('#0c1020', x - 1, 5, 1, h - 5);
    for (const x of [3, 11, 19, 27]) { put('#e4e0d2', x, 8, 3, 1); put('#e4e0d2', x + 1, 6, 1, 7); put('#e4e0d2', x, 12, 3, 1); }
  });
  tile('sudare', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) put(y % 2 ? '#a88850' : '#7c6236', 0, y, w, 1);
    for (const x of [4, 15, 27]) put('#5a4426', x, 0, 1, h);
  });
  tile('ac', (put, _lit, w, h) => {
    put('#d9dad3', 0, 0, w, h);
    put('#5a5f62', 1, 2, 11, 12);
    for (let y = 3; y < 14; y += 2) put('#8d9294', 1, y, 11, 1);
    put('#3e4346', 5, 6, 3, 4);
    put('#b4b6b0', 13, 2, 2, 12);
  });
  tile('meter', (put, _lit, w, h) => {
    put('#8d9290', 0, 0, w, h);
    put('#c8ccca', 2, 2, 12, 12);
    put('#2a3034', 4, 4, 8, 4);
    put('#a43228', 6, 10, 4, 2);
  });
  for (const [name, paint, light] of [['lampWarm', '#f4e2b8', '#ffdc9a'], ['lampCold', '#e8eef2', '#e8f4ff'], ['paper', '#eadfc4', '#ffd698'], ['lantern', '#c23a26', '#ff5a2c']]) tile(name, (put, lit, w, h) => {
    put(paint, 0, 0, w, h);
    lit(light, 0, 0, w, h);
    if (name === 'lantern' || name === 'paper') for (let y = 2; y < h; y += 3) { g.globalAlpha = ge.globalAlpha = 0.3; put('#000000', 0, y, w, 1); lit('#000000', 0, y, w, 1); g.globalAlpha = ge.globalAlpha = 1; }
  });
  tile('post', (put, _lit, w, h) => {
    put('#b03a2a', 0, 0, w, h);
    put('#e8e4da', 2, 3, w - 4, 2);
    put('#5c1c14', 2, 4, w - 4, 1);
  });
  tile('plain', (put, _lit, w, h) => put('#ffffff', 0, 0, w, h));
  tile('stairLit', (put, lit, w, h) => {
    put(FRAME, 0, 0, w, h);
    put('#a8b0a8', 2, 2, w - 4, h - 4);
    lit('#cfe4e0', 2, 2, w - 4, h - 4);
    put(FRAME, 0, 11, w, 2);
    lit('#000000', 0, 11, w, 2);
  });
  tile('frosted', (put, _lit, w, h) => {
    put('#a8b8ba', 0, 0, w, h);
    for (let i = 0; i < 9; i++) put('#bccaca', 2 + i, 4 + i, 3, 1);
    put('#d8dcda', 0, 0, w, 2);
    put('#d8dcda', 0, 0, 1, h);
    put('#7e8a8c', 0, h - 1, w, 1);
  });
  tile('screen', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) put(y % 3 === 2 ? '#2a1c12' : ['#8c5e38', '#9a6a42', '#80542f'][(y / 3 | 0) % 3], 0, y, w, 1);
    for (const x of [0, 15, 31]) put('#5c3c24', x, 0, 1, h);
  });
  tile('namako', (put, _lit, w, h) => {
    put('#2b2f36', 0, 0, w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x + y) % 8 < 2 || (x - y + 64) % 8 < 2) put('#d8d6cc', x, y, 1, 1);
  });
  tile('leaves', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(rng.pick(['#2c4a22', '#3a5e2a', '#24401c', '#48702f']), x, y, 1, 1);
  });
}
