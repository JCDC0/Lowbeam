/**
 * The one picture all houses are made of: walls, roofs, windows, doors, lamps and what stands round them, so that a square of the town has them in
 * one draw call. A strip runs round the whole width (8 m) and is laid along a wall as often as it is long; a tile is one thing. Strips are pale and
 * take their color from the vertices, tiles have their own. Drawn in blocks of 4 texels, the size `psx.js` shows them in, 16 to a meter.
 */

import { makeCanvas, canvasTexture } from './textures.js';
import { makeRng } from '../core/rng.js';
import { FONT, heavyText } from './fonts.js';

/** Blocks across and down, and texels in a block. */
export const HOME_ATLAS = { w: 128, h: 1088, block: 4, span: 8 };

/** Strips: first row and rows, in blocks, and how many meters of wall, slope or ground their height is. @type {Record<string, [number, number, number]>} */
export const STRIPS = {
  plaster: [0, 28, 3], siding: [28, 32, 3], boards: [60, 32, 3], stone: [92, 32, 3], kawara: [124, 36, 5], seam: [160, 24, 5],
  lattice: [184, 28, 2.5], cblock: [212, 20, 1.5], slats: [232, 16, 1], gravel: [248, 16, 2], concrete: [264, 16, 2], drain: [280, 8, 0.5], glass: [494, 17, 1],
  tin: [512, 24, 3], plywood: [536, 24, 3], hollow: [560, 20, 2], planks: [580, 24, 3], tarp: [604, 12, 1.5],
  greenTile: [768, 24, 3], goldTile: [792, 24, 3], redLattice: [816, 22, 2.2], redPlaster: [838, 20, 3], creamPlaster: [858, 20, 3],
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
  talaWinDark0: [0, 616, 32, 24], talaWinDark1: [32, 616, 32, 24], talaWinWarm: [64, 616, 32, 24], talaWinJalousie: [96, 616, 32, 24],
  talaDoorWood: [0, 640, 16, 34], talaDoorPly: [16, 640, 16, 34], talaDoorCurtain: [32, 640, 16, 34], talaDoorGrille: [48, 640, 16, 34], sariGrille: [64, 640, 64, 34],
  sachets0: [0, 674, 32, 28], sachets1: [32, 674, 32, 28], talaBarrel: [64, 674, 32, 28], talaDish: [96, 674, 16, 16], talaTire: [112, 674, 16, 16], talaBulbWarm: [96, 690, 32, 12],
  talaTubeGreen: [0, 702, 64, 6], talaTubePink: [64, 702, 64, 6],
  signMabuhay: [0, 708, 64, 20], signTindahan: [64, 708, 64, 20],
  signIsda: [0, 728, 64, 20], signVulcanizing: [64, 728, 64, 20],
  signLoadDito: [0, 748, 64, 20], signBida: [64, 748, 64, 20],
  shopGoods0: [0, 878, 64, 36], shopDucks: [64, 878, 64, 36],
  tangWinDark: [0, 914, 32, 30], tangWinWarm: [32, 914, 32, 30], tangWinShut: [64, 914, 32, 30],
  tangDoorRed: [96, 914, 16, 30], tangDoorOpen: [112, 914, 16, 30],
  tangLantern: [0, 944, 16, 16], tangAwning: [16, 944, 48, 16], tangHerbShelf: [64, 944, 32, 16], tangCounter: [96, 944, 32, 16],
  signTangTea: [0, 960, 64, 21], signTangPawn: [64, 960, 64, 21],
  signTangDuck: [0, 981, 64, 21], signTangHerb: [64, 981, 64, 21],
  signTangGuild: [0, 1002, 64, 21], signTangNoodle: [64, 1002, 64, 21],
  wallSign0: [0, 1024, 32, 32], wallSign1: [32, 1024, 32, 32], wallSign2: [64, 1024, 32, 32], wallSign3: [96, 1024, 32, 32],
  wallSign4: [0, 1056, 32, 32], wallSign5: [32, 1056, 32, 32], wallSign6: [64, 1056, 32, 32], wallSign7: [96, 1056, 32, 32],
};

export const WALL_SIGN_TEXTS = {
  wallSign0: '茶',
  wallSign1: '酒',
  wallSign2: '福',
  wallSign3: '麵',
  wallSign4: '藥堂',
  wallSign5: '當押',
  wallSign6: '烤鴨',
  wallSign7: '龍門',
};

export const TANG_SIGN_TEXTS = {
  signTangTea: '福春茶樓',
  signTangPawn: '老王當押',
  signTangDuck: '中華酒家',
  signTangHerb: '廣東藥堂',
  signTangGuild: '龍門會館',
  signTangNoodle: '香味麵館',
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
  paintTala(g, ge);
}

/** Paints the TALA harbor strips, tiles, glowing tubes, sachet strips and hand-painted signs. @param {CanvasRenderingContext2D} g @param {CanvasRenderingContext2D} ge */
function paintTala(g, ge) {
  const B = HOME_ATLAS.block;
  const trng = makeRng(720);
  /** @param {CanvasRenderingContext2D} on @param {string} color @param {number} x @param {number} y @param {number} w @param {number} h */
  const on = (on, color, x, y, w, h) => {
    on.fillStyle = color;
    on.fillRect(x * B, y * B, w * B, h * B);
  };
  const grey = (/** @type {number} */ v) => { const k = Math.max(0, Math.min(255, Math.round(v))); return `rgb(${k},${k},${k})`; };
  /** @param {string} name @param {(x: number, y: number, rows: number) => number} f */
  const strip = (name, f) => {
    const [y0, rows] = STRIPS[name];
    for (let y = 0; y < rows; y++) for (let x = 0; x < HOME_ATLAS.w; x++) on(g, grey(f(x, y, rows)), x, y0 + y, 1, 1);
  };
  /** @param {string} name @param {(put: (c: string, x: number, y: number, w: number, h: number) => void, lit: (c: string, x: number, y: number, w: number, h: number) => void, w: number, h: number) => void} f */
  const tile = (name, f) => {
    const [x0, y0, w, h] = TILES[name];
    f((c, x, y, ww, hh) => on(g, c, x0 + x, y0 + y, ww, hh), (c, x, y, ww, hh) => on(ge, c, x0 + x, y0 + y, ww, hh), w, h);
  };

  strip('tin', (x, y) => {
    const rib = [242, 214, 152, 186][x % 4];
    const lap = y === 12 ? -42 : y === 11 ? 20 : 0;
    const rust = trng.chance(0.08) ? -28 : 0;
    const rivet = y === 10 && x % 8 === 2 ? -55 : 0;
    return rib + lap + rust + rivet + trng.range(-10, 8);
  });

  const sheets = Array.from({ length: 16 }, () => trng.range(-24, 18));
  strip('plywood', (x, y) => {
    const row = y >= 12 ? 1 : 0;
    const sx = (x + row * 11) % 32;
    const id = (Math.floor((x + row * 11) / 32) + row * 4) % 16;
    if (y === 12 || sx === 0) return 118;
    const grain = Math.sin(x * 0.5 + id * 3.1) * 9 + trng.range(-8, 8);
    const nail = ((sx === 2 || sx === 30) && (y % 6 === 2)) ? -62 : 0;
    const stain = (y > 20 || y === 13) ? -22 : 0;
    return 204 + sheets[id] + grain + nail + stain;
  });

  strip('hollow', (x, y, rows) => {
    const row = Math.floor(y / 4);
    const ox = (x + (row % 2) * 4) % 8;
    const oy = y % 4;
    if (oy === 3 || ox === 0) return 146 + trng.range(-10, 10);
    const block = Math.sin(row * 5.7 + Math.floor((x + (row % 2) * 4) / 8) * 2.9) * 16;
    const damp = y > rows - 5 ? (y - (rows - 5)) * 11 : 0;
    const smear = trng.chance(0.09) ? 18 : trng.chance(0.11) ? -24 : 0;
    return 196 + block - damp + smear + trng.range(-9, 9);
  });

  const boardTone = Array.from({ length: 24 }, () => trng.range(-28, 22));
  strip('planks', (x, y) => {
    const row = Math.floor(y / 3);
    const oy = y % 3;
    const seam = (x + row * 17) % 36 === 0;
    if (oy === 2 || seam) return 108;
    const tone = boardTone[(row * 3 + Math.floor((x + row * 17) / 36)) % 24];
    const peel = trng.chance(0.07) ? -34 : 0;
    return 204 + tone + (oy === 0 ? 14 : -4) + peel + trng.range(-10, 8);
  });

  strip('tarp', (x, y, rows) => {
    const stripe = Math.floor((x + y) / 4) % 2 === 0 ? 226 : 164;
    const fold = y === 5 || y === 6 ? -18 : 0;
    const grommet = y === rows - 2 && x % 12 === 6 ? -96 : 0;
    return stripe + fold + grommet + trng.range(-6, 6);
  });

  const drawGrille = (/** @type {(c: string, x: number, y: number, w: number, h: number) => void} */ put, /** @type {(c: string, x: number, y: number, w: number, h: number) => void} */ lit, w, h, bars = true, diamond = false) => {
    if (bars) {
      for (let x = 5; x < w - 3; x += 5) { put('#24282d', x, 2, 1, h - 4); lit('#000000', x, 2, 1, h - 4); }
      for (const y of [7, h - 8]) { put('#24282d', 2, y, w - 4, 1); lit('#000000', 2, y, w - 4, 1); }
    }
    if (diamond) {
      for (let x = 2; x < w - 2; x++) {
        for (const k of [0, 8, 16, 24]) {
          const y1 = 2 + ((x + k) % (h - 4));
          const y2 = h - 3 - ((x + k) % (h - 4));
          put('#262a2e', x, y1, 1, 1);
          put('#262a2e', x, y2, 1, 1);
          lit('#000000', x, y1, 1, 1);
          lit('#000000', x, y2, 1, 1);
        }
      }
    }
  };
  const talaWin = (name, { frame = '#5c4632', glass = '#1e2832', light = '', diamond = false, jalousie = false }) => tile(name, (put, lit, w, h) => {
    put(frame, 0, 0, w, h);
    put('#36281c', 1, h - 2, w - 2, 2);
    put(glass, 2, 2, w - 4, h - 4);
    if (light) lit(light, 2, 2, w - 4, h - 4);
    else for (let y = 3; y < h - 5; y += 5) put('#344858', 3, y, w - 8, 1);
    if (jalousie) {
      for (let y = 3; y < h - 3; y += 3) {
        put('#6a7c84', 2, y, w - 4, 1);
        put('#2a363c', 2, y + 1, w - 4, 1);
        if (light) lit('#ffb964', 2, y + 2, w - 4, 1);
      }
    }
    put(frame, Math.floor(w / 2) - 1, 2, 2, h - 4);
    lit('#000000', Math.floor(w / 2) - 1, 2, 2, h - 4);
    drawGrille(put, lit, w, h, !diamond, diamond);
  });
  talaWin('talaWinDark0', {});
  talaWin('talaWinDark1', { frame: '#4a5a68', diamond: true });
  talaWin('talaWinWarm', { frame: '#5c4028', glass: '#967244', light: '#ffbd5c' });
  talaWin('talaWinJalousie', { frame: '#70685a', glass: '#4c5e64', jalousie: true });

  tile('talaDoorWood', (put, _lit, w, h) => {
    put('#3a281c', 0, 0, w, h);
    for (let x = 1; x < w - 1; x += 3) put(trng.chance(0.5) ? '#784e30' : '#6a4428', x, 1, 2, h - 1);
    put('#4a301e', 1, 6, w - 2, 2);
    put('#4a301e', 1, h - 9, w - 2, 2);
    for (let i = 0; i < 12; i++) put('#4a301e', 2 + i, 8 + i * 1.4, 2, 2);
    put('#c0c4c6', w - 4, 16, 2, 3);
  });
  tile('talaDoorPly', (put, _lit, w, h) => {
    put('#3e4648', 0, 0, w, h);
    put('#8e7a56', 2, 2, w - 4, h - 2);
    put('#6e5c3e', 2, h - 7, w - 4, 5);
    for (let y = 4; y < 10; y += 2) put('#22262a', 3, y, w - 6, 1);
    put('#b8bcc0', 3, 18, 1, 4);
  });
  tile('talaDoorCurtain', (put, lit, w, h) => {
    put('#443226', 0, 0, w, h);
    put('#2c2218', 2, 2, w - 4, h - 2);
    lit('#a66e30', 2, 2, w - 4, h - 2);
    for (let x = 2; x < w - 2; x++) {
      const c = x % 4 < 2 ? '#c44c42' : '#e6a84c';
      put(c, x, 2, 1, h - 10 + (x % 3));
      ge.globalAlpha = 0.35;
      lit('#000000', x, 2, 1, h - 10 + (x % 3));
      ge.globalAlpha = 1;
    }
    put('#282220', 2, 2, w - 4, 2);
  });
  tile('talaDoorGrille', (put, lit, w, h) => {
    put('#2c3238', 0, 0, w, h);
    put('#161b20', 2, 2, w - 4, h - 2);
    lit('#382818', 2, 12, w - 4, 18);
    drawGrille(put, lit, w, h, true, true);
  });

  tile('sariGrille', (put, lit, w, h) => {
    put('#52402e', 0, 0, w, h);
    put('#261e16', 2, 2, w - 4, h - 4);
    lit('#d49a4c', 2, 2, w - 4, h - 4);
    const items = ['#d83c32', '#f0c432', '#349458', '#3074c4', '#f2e8d4', '#e0609a', '#e87c2c'];
    for (const sy of [9, 17, 25]) {
      put('#7a5838', 2, sy, w - 4, 2);
      lit('#000000', 2, sy, w - 4, 2);
      for (let x = 4; x < w - 6; x += 4) {
        const ch = trng.int(3, 5);
        const col = trng.pick(items);
        put(col, x, sy - ch, 3, ch);
        ge.globalAlpha = 0.25;
        lit(col, x, sy - ch, 3, ch);
        ge.globalAlpha = 1;
      }
    }
    for (let x = 4; x < w - 3; x += 6) { put('#1f2328', x, 2, 1, h - 4); lit('#000000', x, 2, 1, h - 4); }
    for (const y of [6, 13, 20, 27]) { put('#1f2328', 2, y, w - 4, 1); lit('#000000', 2, y, w - 4, 1); }
    put('#1c140e', 24, 19, 16, 11);
    lit('#ffcf78', 25, 20, 14, 9);
    put('#9a7248', 0, h - 3, w, 3);
    lit('#000000', 0, h - 3, w, 3);
  });

  const paintSachets = (name, palette) => tile(name, (put, lit, w, h) => {
    put('#1f2226', 0, 0, w, h);
    for (let s = 0; s < 4; s++) {
      const sx = 2 + s * 7;
      const colA = palette[s % palette.length];
      const colB = palette[(s + 2) % palette.length];
      for (let y = 1; y < h - 2; y += 5) {
        const c = (y / 5 | 0) % 2 ? colA : colB;
        put(c, sx, y, 6, 4);
        put('#f4f2ec', sx + 1, y + 1, 4, 1);
        put('#14161a', sx, y + 4, 6, 1);
        ge.globalAlpha = 0.14;
        lit(c, sx, y, 6, 4);
        ge.globalAlpha = 1;
      }
    }
  });
  paintSachets('sachets0', ['#dc362e', '#f2c82c', '#2e9c54', '#2e72c8', '#f2e8da', '#eb7a28']);
  paintSachets('sachets1', ['#e04c9a', '#2eb8d4', '#f2d43c', '#d83838', '#7c52cc', '#60c444']);

  tile('talaBarrel', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) {
      const shade = Math.sin(((y + 1) / h) * Math.PI) * 18;
      const rib = (y === 2 || y === 9 || y === 19 || y === h - 2) ? -42 : (y === 8 || y === 18) ? 26 : 0;
      const grime = y > h - 6 ? -26 : 0;
      for (let x = 0; x < w; x++) {
        const col = Math.sin((x / w) * Math.PI * 2) * 26;
        put(grey(188 + shade + col + rib + grime + trng.range(-5, 5)), x, y, 1, 1);
      }
    }
    put('#eae6dc', 8, 12, 16, 4);
    put('#304458', 10, 13, 12, 2);
  });

  tile('talaDish', (put, _lit, w, h) => {
    put('#7a8084', 0, 0, w, h);
    put('#c8ced2', 1, 1, w - 2, h - 2);
    put('#aeb4b8', 3, 3, w - 6, h - 6);
    put('#d8dcde', 5, 5, w - 10, h - 10);
    put('#2c5c9c', 4, 8, 8, 2);
    put('#c8382e', 5, 10, 6, 1);
  });

  tile('talaTire', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const tread = ((x + y) % 3 === 0) ? 14 : 0;
      const dust = trng.chance(0.1) ? 18 : 0;
      put(grey(36 + tread + dust + trng.range(-5, 6)), x, y, 1, 1);
    }
  });

  tile('talaBulbWarm', (put, lit, w, h) => {
    put('#ffe39c', 0, 0, w, h);
    lit('#ffbe58', 0, 0, w, h);
    put('#fff6d8', 4, 2, w - 8, h - 4);
    lit('#ffe49e', 4, 2, w - 8, h - 4);
  });

  tile('talaTubeGreen', (put, lit, w, h) => {
    put('#2c5438', 0, 0, w, h);
    put('#c8ffda', 2, 1, w - 4, h - 2);
    lit('#3cff82', 2, 1, w - 4, h - 2);
    put('#f2fff6', 4, 2, w - 8, h - 4);
    lit('#9cffbe', 4, 2, w - 8, h - 4);
  });

  tile('talaTubePink', (put, lit, w, h) => {
    put('#542442', 0, 0, w, h);
    put('#ffd2ec', 2, 1, w - 4, h - 2);
    lit('#ff46b4', 2, 1, w - 4, h - 2);
    put('#fff0f8', 4, 2, w - 8, h - 4);
    lit('#ffa6dc', 4, 2, w - 8, h - 4);
  });

  const paintSign = (name, text, bg, border, ink, shadow, glow, mark = '') => {
    const [x0, y0, w, h] = TILES[name];
    const px = x0 * B;
    const py = y0 * B;
    const pw = w * B;
    const ph = h * B;
    g.fillStyle = bg;
    g.fillRect(px, py, pw, ph);
    for (let i = 0; i < 18; i++) {
      g.fillStyle = trng.chance(0.5) ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
      g.fillRect(px + trng.range(0, pw - 16), py + trng.range(0, ph - 6), trng.range(6, 22), trng.range(2, 6));
    }
    g.strokeStyle = border;
    g.lineWidth = 5;
    g.strokeRect(px + 4, py + 4, pw - 8, ph - 8);
    g.fillStyle = border;
    g.fillRect(px + 10, py + ph - 14, pw - 20, 4);
    if (mark === 'fish') {
      g.fillStyle = border;
      g.fillRect(px + 14, py + ph / 2 - 6, 18, 10);
      g.fillRect(px + 10, py + ph / 2 - 9, 5, 16);
    } else if (mark === 'tire') {
      g.fillStyle = '#202226';
      g.fillRect(px + 12, py + ph / 2 - 12, 22, 22);
      g.fillStyle = border;
      g.fillRect(px + 18, py + ph / 2 - 6, 10, 10);
    } else if (mark === 'bars') {
      for (let b = 0; b < 3; b++) {
        g.fillStyle = border;
        g.fillRect(px + 12 + b * 7, py + ph / 2 + 4 - b * 6, 5, 8 + b * 6);
      }
    }
    const fontSize = text.length > 9 ? 23 : text.length > 7 ? 27 : 32;
    g.save();
    g.font = `${fontSize}px ${FONT.display}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tx = px + pw / 2 + (mark ? 12 : 0);
    const ty = py + ph / 2 - 1;
    g.fillStyle = shadow;
    heavyText(g, text, tx + 3, ty + 3, fontSize, pw - 36);
    g.fillStyle = ink;
    heavyText(g, text, tx, ty, fontSize, pw - 36);
    g.restore();
    ge.fillStyle = glow;
    ge.globalAlpha = 0.28;
    ge.fillRect(px + 4, py + 4, pw - 8, ph - 8);
    ge.globalAlpha = 1;
    ge.save();
    ge.font = `${fontSize}px ${FONT.display}`;
    ge.textAlign = 'center';
    ge.textBaseline = 'middle';
    ge.fillStyle = ink;
    heavyText(ge, text, tx, ty, fontSize, pw - 36);
    ge.restore();
  };

  paintSign('signMabuhay', 'MABUHAY', '#146854', '#f2e4bd', '#ffd84c', '#0b3027', '#1a7058');
  paintSign('signTindahan', 'TINDAHAN', '#e8be34', '#b82820', '#9c1b16', '#f7e698', '#ffc43e');
  paintSign('signIsda', 'ISDA', '#1e5ea0', '#e6f4fc', '#f8fcff', '#0d2c4e', '#2884d8', 'fish');
  paintSign('signVulcanizing', 'VULCANIZING', '#bf3722', '#f2c630', '#f7f3ea', '#3c100a', '#e05030', 'tire');
  paintSign('signLoadDito', 'LOAD DITO', '#1a8446', '#ffe458', '#fff4b0', '#0c3a20', '#2cc46c', 'bars');
  paintSign('signBida', 'BIDA', '#982060', '#ffe066', '#fff8ee', '#3c0b24', '#de4092');

  const colorStrip = (name, f) => {
    const [y0, rows] = STRIPS[name];
    for (let y = 0; y < rows; y++) for (let x = 0; x < HOME_ATLAS.w; x++) on(g, f(x, y, rows), x, y0 + y, 1, 1);
  };
  const rgb = (r, gr, bl) => `rgb(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(gr)))},${Math.max(0, Math.min(255, Math.round(bl)))})`;
  const rrng = makeRng(888);

  colorStrip('greenTile', (x, y) => {
    const rib = [1.14, 1.32, 0.88, 0.56][x % 4];
    const course = y % 4 === 3 ? 0.52 : y % 4 === 0 ? 1.12 : 0.94;
    const glaze = x % 4 === 1 && y % 4 === 0 ? 34 : 0;
    const n = rrng.range(-5, 5);
    return rgb(26 * rib * course + glaze + n, 118 * rib * course + glaze + n, 76 * rib * course + glaze * 0.7 + n);
  });
  colorStrip('goldTile', (x, y) => {
    const rib = [1.12, 1.3, 0.86, 0.58][x % 4];
    const course = y % 4 === 3 ? 0.54 : y % 4 === 0 ? 1.1 : 0.94;
    const glaze = x % 4 === 1 && y % 4 === 0 ? 28 : 0;
    const n = rrng.range(-6, 6);
    return rgb(206 * rib * course + glaze + n, 152 * rib * course + glaze * 0.8 + n, 38 * rib * course + glaze * 0.4 + n);
  });
  colorStrip('redLattice', (x, y, rows) => {
    if (y < 2 || y >= rows - 2 || y === Math.floor(rows / 2)) return rgb(158, 28, 24);
    const dx = x % 8;
    const dy = (y - 2) % 8;
    const bar = dx === 0 || dy === 0 || Math.abs(dx - dy) === 0 || dx + dy === 7;
    if (bar) return rgb(172 + rrng.range(-8, 8), 32, 26);
    return rgb(38, 12, 12);
  });
  colorStrip('redPlaster', (x, y, rows) => {
    const dado = y > rows - 4 ? 0.74 : 1;
    const band = y === 0 ? 1.14 : y === rows - 4 ? 0.82 : 1;
    const n = rrng.range(-7, 7);
    const stain = y > rows - 6 && (x * 7) % 19 === 0 ? -16 : 0;
    return rgb((156 + n + stain) * dado * band, (38 + n * 0.5) * dado * band, (32 + n * 0.4) * dado * band);
  });
  colorStrip('creamPlaster', (x, y, rows) => {
    const dado = y > rows - 4 ? 0.76 : 1;
    const band = y === rows - 4 ? 0.86 : 1;
    const n = rrng.range(-6, 6);
    return rgb((228 + n) * dado * band, (206 + n) * dado * band, (166 + n) * dado * band);
  });

  tile('shopGoods0', (put, lit, w, h) => {
    put('#5c1614', 0, 0, w, h);
    put('#321c12', 2, 2, w - 4, h - 4);
    lit('#d49644', 2, 2, w - 4, h - 4);
    const jars = ['#c82820', '#d8a62a', '#268468', '#2c649c', '#f2e8ce', '#b84220'];
    for (const sy of [11, 21, 30]) {
      put('#7a3e22', 2, sy, w - 4, 2);
      lit('#000000', 2, sy, w - 4, 2);
      for (let x = 4; x < w - 5; x += 5) {
        const jh = 4 + (x % 3);
        const col = jars[(x + sy) % jars.length];
        put(col, x, sy - jh, 3, jh);
        put('#f4d87a', x, sy - jh, 3, 1);
        ge.globalAlpha = 0.25;
        lit(col, x, sy - jh, 3, jh);
        ge.globalAlpha = 1;
      }
    }
    put('#d8a62a', 20, 2, 2, h - 4);
    put('#d8a62a', 42, 2, 2, h - 4);
    lit('#000000', 20, 2, 2, h - 4);
    lit('#000000', 42, 2, 2, h - 4);
    put('#8e1a18', 0, 0, w, 2);
    put('#8e1a18', 0, h - 2, w, 2);
    lit('#000000', 0, 0, w, 2);
    lit('#000000', 0, h - 2, w, 2);
  });

  tile('shopDucks', (put, lit, w, h) => {
    put('#6e1612', 0, 0, w, h);
    put('#2e1a12', 2, 2, w - 4, h - 4);
    lit('#ffb458', 2, 2, w - 4, h - 4);
    put('#d0d4d8', 2, 6, w - 4, 2);
    lit('#000000', 2, 6, w - 4, 2);
    for (let x = 6; x < w - 7; x += 9) {
      put('#d0d4d8', x + 2, 8, 1, 4);
      put('#8a2c12', x + 1, 12, 4, 3);
      put('#b84418', x, 14, 6, 9);
      put('#d96822', x + 1, 16, 3, 5);
      put('#7a220c', x + 2, 23, 2, 4);
      lit('#b84818', x, 14, 6, 9);
    }
    put('#8c6844', 2, 29, w - 4, 5);
    lit('#000000', 2, 29, w - 4, 5);
    put('#e2c8a2', 8, 28, 12, 2);
    put('#e2c8a2', 28, 28, 12, 2);
    put('#e2c8a2', 46, 28, 12, 2);
    put('#8e1a18', 2, 2, 1, h - 4);
    put('#8e1a18', w - 3, 2, 1, h - 4);
    put('#d8a62a', 31, 2, 2, h - 4);
    lit('#000000', 31, 2, 2, h - 4);
  });

  const tangWin = (name, litCol, shutters = false) => tile(name, (put, lit, w, h) => {
    put('#7c1814', 0, 0, w, h);
    if (shutters) {
      for (const sx of [2, 17]) {
        put('#5c341e', sx, 2, 13, h - 4);
        for (let y = 4; y < h - 4; y += 3) {
          put('#7c4c2e', sx + 1, y, 11, 1);
          put('#341c10', sx + 1, y + 1, 11, 1);
        }
      }
      put('#2a160c', 15, 2, 2, h - 4);
      return;
    }
    put(litCol ? '#8c5e28' : '#1c2026', 2, 2, w - 4, h - 4);
    if (litCol) lit(litCol, 2, 2, w - 4, h - 4);
    for (let x = 2; x < w - 2; x += 6) { put('#8c1e18', x, 2, 1, h - 4); lit('#000000', x, 2, 1, h - 4); }
    for (let y = 2; y < h - 2; y += 6) { put('#8c1e18', 2, y, w - 4, 1); lit('#000000', 2, y, w - 4, 1); }
    put('#a6261e', 15, 1, 2, h - 2);
    lit('#000000', 15, 1, 2, h - 2);
  });
  tangWin('tangWinDark', '', false);
  tangWin('tangWinWarm', '#ffad4c', false);
  tangWin('tangWinShut', '', true);

  tile('tangDoorRed', (put, _lit, w, h) => {
    put('#4a1210', 0, 0, w, h);
    put('#9c1e1a', 1, 1, w - 2, h - 1);
    put('#4a1210', 7, 1, 2, h - 1);
    for (const x of [3, 5, 10, 12]) for (const y of [4, 8, 22, 26]) put('#e8c03c', x, y, 1, 1);
    put('#e8c03c', 4, 15, 2, 2);
    put('#e8c03c', 10, 15, 2, 2);
  });
  tile('tangDoorOpen', (put, lit, w, h) => {
    put('#7c1614', 0, 0, w, h);
    put('#28160c', 2, 2, w - 4, h - 2);
    lit('#ffb85c', 2, 4, w - 4, h - 10);
    put('#b8241c', 2, 2, w - 4, 5);
    lit('#000000', 2, 2, w - 4, 5);
    put('#e8c03c', 3, 4, 10, 1);
    put('#6e3a20', 2, h - 9, w - 4, 9);
    lit('#000000', 2, h - 9, w - 4, 9);
  });
  tile('tangLantern', (put, lit, w, h) => {
    put('#c81c14', 0, 0, w, h);
    lit('#ff3e18', 0, 0, w, h);
    for (let x = 2; x < w; x += 3) {
      put('#8c120c', x, 0, 1, h);
      lit('#b81e0c', x, 0, 1, h);
    }
    put('#e8be34', 0, 0, w, 2);
    put('#e8be34', 0, h - 2, w, 2);
  });
  tile('tangAwning', (put, _lit, w, h) => {
    for (let x = 0; x < w; x += 6) {
      put('#b81e18', x, 0, 4, h);
      put('#e4b838', x + 4, 0, 2, h);
    }
    put('#8e1410', 0, h - 2, w, 2);
  });
  tile('tangHerbShelf', (put, lit, w, h) => {
    put('#3a2012', 0, 0, w, h);
    lit('#7a4822', 1, 1, w - 2, h - 2);
    for (let y = 1; y < h - 1; y += 3) for (let x = 1; x < w - 1; x += 4) {
      put('#6a3c20', x, y, 3, 2);
      put('#e0c482', x + 1, y, 1, 1);
    }
  });
  tile('tangCounter', (put, _lit, w, h) => {
    put('#5c1614', 0, 0, w, h);
    put('#8a201a', 1, 2, w - 2, h - 4);
    put('#e2b838', 1, 2, w - 2, 1);
    put('#e2b838', 1, h - 3, w - 2, 1);
    for (let x = 8; x < w; x += 8) put('#5c1614', x, 2, 1, h - 4);
  });

  const paintTangSign = (name, text, bg, border, ink, glow) => {
    const [x0, y0, w, h] = TILES[name];
    const px = x0 * B;
    const py = y0 * B;
    const pw = w * B;
    const ph = h * B;
    g.fillStyle = bg;
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = border;
    g.lineWidth = 5;
    g.strokeRect(px + 4, py + 4, pw - 8, ph - 8);
    g.save();
    g.font = `700 42px ${FONT.jp}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ink;
    g.fillText(text, px + pw / 2, py + ph / 2 + 2, pw - 28);
    g.restore();
    ge.fillStyle = glow;
    ge.globalAlpha = 0.28;
    ge.fillRect(px + 4, py + 4, pw - 8, ph - 8);
    ge.globalAlpha = 1;
    ge.save();
    ge.font = `700 42px ${FONT.jp}`;
    ge.textAlign = 'center';
    ge.textBaseline = 'middle';
    ge.fillStyle = ink;
    ge.fillText(text, px + pw / 2, py + ph / 2 + 2, pw - 28);
    ge.restore();
  };

  paintTangSign('signTangTea', TANG_SIGN_TEXTS.signTangTea, '#8c1414', '#e8be38', '#ffe074', '#b82018');
  paintTangSign('signTangPawn', TANG_SIGN_TEXTS.signTangPawn, '#1c1816', '#e2b838', '#ffd85c', '#584018');
  paintTangSign('signTangDuck', TANG_SIGN_TEXTS.signTangDuck, '#a81814', '#ffd854', '#fff0a4', '#d82e18');
  paintTangSign('signTangHerb', TANG_SIGN_TEXTS.signTangHerb, '#144c34', '#e2b838', '#ffe074', '#186844');
  paintTangSign('signTangGuild', TANG_SIGN_TEXTS.signTangGuild, '#d8a62a', '#7c1410', '#580c08', '#d49a22');
  paintTangSign('signTangNoodle', TANG_SIGN_TEXTS.signTangNoodle, '#9c1c14', '#f2c844', '#fff4cc', '#cc2e1a');

  const wallRng = makeRng(0x5a119);
  const paintWallSign = (name, text, bg, ink, border) => {
    const [x0, y0, w, h] = TILES[name];
    const px = x0 * B;
    const py = y0 * B;
    const pw = w * B;
    const ph = h * B;
    g.fillStyle = bg;
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = border;
    g.globalAlpha = 0.65;
    g.lineWidth = 4;
    g.strokeRect(px + 8, py + 8, pw - 16, ph - 16);
    g.globalAlpha = 0.82;
    g.save();
    g.font = `700 ${text.length === 1 ? 82 : 52}px ${FONT.jp}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ink;
    if (text.length === 2) {
      g.fillText(text[0], px + pw / 2, py + ph * 0.31, pw - 24);
      g.fillText(text[1], px + pw / 2, py + ph * 0.71, pw - 24);
    } else {
      g.fillText(text, px + pw / 2, py + ph / 2 + 2, pw - 22);
    }
    g.restore();
    for (let i = 0; i < 42; i++) {
      g.fillStyle = bg;
      g.globalAlpha = wallRng.range(0.12, 0.45);
      g.fillRect(px + wallRng.int(0, pw - 8), py + wallRng.int(0, ph - 6), wallRng.int(3, 12), wallRng.int(2, 6));
    }
    g.globalAlpha = 1;
    ge.fillStyle = '#000000';
    ge.fillRect(px, py, pw, ph);
  };

  paintWallSign('wallSign0', WALL_SIGN_TEXTS.wallSign0, '#d2c6b0', '#8c2820', '#8c2820');
  paintWallSign('wallSign1', WALL_SIGN_TEXTS.wallSign1, '#8e3028', '#e6dfd0', '#e6dfd0');
  paintWallSign('wallSign2', WALL_SIGN_TEXTS.wallSign2, '#cfc2aa', '#96241e', '#96241e');
  paintWallSign('wallSign3', WALL_SIGN_TEXTS.wallSign3, '#7c2a24', '#e4d8c4', '#e4d8c4');
  paintWallSign('wallSign4', WALL_SIGN_TEXTS.wallSign4, '#cfc6b4', '#86261e', '#86261e');
  paintWallSign('wallSign5', WALL_SIGN_TEXTS.wallSign5, '#7e3026', '#e6dfd0', '#e6dfd0');
  paintWallSign('wallSign6', WALL_SIGN_TEXTS.wallSign6, '#d4c8b2', '#942820', '#942820');
  paintWallSign('wallSign7', WALL_SIGN_TEXTS.wallSign7, '#8a2e26', '#e8dfd0', '#e8dfd0');
}
