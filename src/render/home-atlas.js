/**
 * The one picture all houses are made of: walls, roofs, windows, doors, lamps and what stands round them, so that a square of the town has them in
 * one draw call. A strip runs round the whole width (8 m) and is laid along a wall as often as it is long; a tile is one thing. Strips are pale and
 * take their color from the vertices, tiles have their own. Drawn in blocks of 4 texels, the size `psx.js` shows them in, 16 to a meter.
 */

import { makeCanvas, canvasTexture } from './textures.js';
import { makeRng } from '../core/rng.js';
import { FONT, heavyText, signFont } from './fonts.js';
import { HANBIT_FLOOR_SIGNS, HANBIT_SHOP_SIGNS, HANBIT_SIDE_SIGNS } from '../world/kuroshio/hanbit-signs.js';

/** Blocks across and down, and texels in a block. */
export const HOME_ATLAS = { w: 128, h: 1920, block: 4, span: 8 };

/** Strips: first row and rows, in blocks, and how many meters of wall, slope or ground their height is. @type {Record<string, [number, number, number]>} */
export const STRIPS = {
  plaster: [0, 28, 3], siding: [28, 32, 3], boards: [60, 32, 3], stone: [92, 32, 3], kawara: [124, 36, 5], seam: [160, 24, 5],
  lattice: [184, 28, 2.5], cblock: [212, 20, 1.5], slats: [232, 16, 1], gravel: [248, 16, 2], concrete: [264, 16, 2], drain: [280, 8, 0.5], glass: [494, 17, 1],
  tin: [512, 24, 3], plywood: [536, 24, 3], hollow: [560, 20, 2], planks: [580, 24, 3], tarp: [604, 12, 1.5],
  greenTile: [768, 24, 3], goldTile: [792, 24, 3], redLattice: [816, 22, 2.2], redPlaster: [838, 20, 3], creamPlaster: [858, 20, 3],
  hanbitWhiteTile: [1088, 24, 1.5], hanbitGreyTile: [1112, 24, 1.5], hanbitBrick: [1136, 24, 1.5], hanbitStone: [1160, 16, 2],
  hanbitGreenRoof: [1176, 16, 4], hanbitMetal: [1192, 16, 2], hanbitGlassBrick: [1208, 24, 3], hanbitConcrete: [1232, 16, 2],
  hanbitSanggaDark: [1248, 24, 3], hanbitTank: [1272, 16, 2],
  hmTimber: [1600, 24, 3], hmPlaster: [1624, 24, 3], hmDarkPlaster: [1648, 24, 3], hmTile: [1672, 24, 3],
  hmNamako: [1696, 24, 2], hmStone: [1720, 16, 1.5], hmSlat: [1736, 24, 2.5], hmBrick: [1760, 24, 2],
  hmStraw: [1784, 16, 1.5], hmGravel: [1800, 16, 2],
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
  hbShopLit0: [0, 1288, 64, 32], hbShopLit1: [64, 1288, 64, 32],
  hbBandLit: [0, 1320, 64, 24], hbBandDark: [64, 1320, 64, 24],
  hbWinDark0: [0, 1344, 32, 24], hbWinDark1: [32, 1344, 32, 24], hbWinWarm: [64, 1344, 32, 24], hbWinCold: [96, 1344, 32, 24],
  hbDoorGlass: [0, 1368, 16, 32], hbDoorVilla: [16, 1368, 16, 32], hbDoorKaraoke: [32, 1368, 16, 32], hbDoorClinic: [48, 1368, 16, 32],
  hbAc: [64, 1368, 16, 16], hbCross: [80, 1368, 16, 16], hbGlow: [96, 1368, 32, 16],
  hbBanner0: [64, 1384, 16, 48], hbBanner1: [80, 1384, 16, 48], hbBanner2: [96, 1384, 16, 48], hbBanner3: [112, 1384, 16, 48],
  hbLaundry: [0, 1400, 32, 16], hbKaraokeGlass: [32, 1400, 32, 24],
  hbStairLit: [0, 1416, 16, 16], hbMeter: [16, 1416, 16, 16], hbAwning: [32, 1424, 32, 8],
  hbShop0: [0, 1432, 64, 16], hbShop1: [64, 1432, 64, 16],
  hbShop2: [0, 1448, 64, 16], hbShop3: [64, 1448, 64, 16],
  hbShop4: [0, 1464, 64, 16], hbShop5: [64, 1464, 64, 16],
  hbFloor0: [0, 1480, 64, 14], hbFloor1: [64, 1480, 64, 14],
  hbFloor2: [0, 1494, 64, 14], hbFloor3: [64, 1494, 64, 14],
  hbFloor4: [0, 1508, 64, 14], hbFloor5: [64, 1508, 64, 14],
  hbFloor6: [0, 1522, 64, 14], hbFloor7: [64, 1522, 64, 14],
  hbFloor8: [0, 1536, 64, 14], hbFloor9: [64, 1536, 64, 14],
  hbFloor10: [0, 1550, 64, 14], hbFloor11: [64, 1550, 64, 14],
  hbFloor12: [0, 1564, 64, 14], hbFloor13: [64, 1564, 64, 14],
  hbFloor14: [0, 1578, 64, 14], hbFloor15: [64, 1578, 64, 14],
  hmShojiLit: [0, 1816, 32, 32], hmShojiDim: [32, 1816, 32, 32], hmShojiDark: [64, 1816, 32, 32], hmSlatLit: [96, 1816, 32, 32],
  hmMushiko: [0, 1848, 32, 24], hmMushikoLit: [32, 1848, 32, 24], hmSudare: [64, 1848, 32, 24],
  hmDoorSlide: [96, 1848, 16, 32], hmDoorKura: [112, 1848, 16, 32],
  hmNoren0: [0, 1872, 32, 24], hmNoren1: [32, 1872, 32, 24], hmNoren2: [64, 1872, 32, 24],
  hmSakeBarrel: [96, 1880, 32, 24], hmPine: [96, 1904, 16, 16], hmLanternPaper: [112, 1904, 16, 16],
  hmInuyarai: [0, 1896, 32, 16], hmBarrelEnd: [0, 1912, 8, 8], hmKuraCrate: [8, 1912, 16, 8], hmBrewGlow: [24, 1912, 8, 8],
  hmCedarBall: [32, 1896, 24, 24], hmWoodDoorWide: [56, 1896, 40, 24],
};

export const HANBIT_BANNER_TEXTS = {
  hbBanner0: HANBIT_SIDE_SIGNS[0],
  hbBanner1: HANBIT_SIDE_SIGNS[1],
  hbBanner2: HANBIT_SIDE_SIGNS[3],
  hbBanner3: HANBIT_SIDE_SIGNS[8],
};

export const HANBIT_SIGN_TEXTS = {
  ...Object.fromEntries(HANBIT_SHOP_SIGNS.map((t, i) => [`hbShop${i}`, t])),
  ...Object.fromEntries(HANBIT_FLOOR_SIGNS.map((t, i) => [`hbFloor${i}`, t])),
  ...HANBIT_BANNER_TEXTS,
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
  paintHanbit(g, ge);
}

/** Paints the HANBIT Korean strips, brick, glass brick, lit shops, windows, banners and signs. @param {CanvasRenderingContext2D} g @param {CanvasRenderingContext2D} ge */
function paintHanbit(g, ge) {
  const B = HOME_ATLAS.block;
  const rng = makeRng(2005);
  /** @param {CanvasRenderingContext2D} on @param {string} color @param {number} x @param {number} y @param {number} w @param {number} h */
  const on = (on, color, x, y, w, h) => {
    on.fillStyle = color;
    on.fillRect(x * B, y * B, w * B, h * B);
  };
  const grey = (/** @type {number} */ v) => { const k = Math.max(0, Math.min(255, Math.round(v))); return `rgb(${k},${k},${k})`; };
  const rgb = (/** @type {number} */ r, /** @type {number} */ gr, /** @type {number} */ bl) => `rgb(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(gr)))},${Math.max(0, Math.min(255, Math.round(bl)))})`;
  /** @param {string} name @param {(x: number, y: number, rows: number) => string} f */
  const strip = (name, f) => {
    const [y0, rows] = STRIPS[name];
    for (let y = 0; y < rows; y++) for (let x = 0; x < HOME_ATLAS.w; x++) on(g, f(x, y, rows), x, y0 + y, 1, 1);
  };
  /** @param {string} name @param {(put: (c: string, x: number, y: number, w: number, h: number) => void, lit: (c: string, x: number, y: number, w: number, h: number) => void, w: number, h: number) => void} f */
  const tile = (name, f) => {
    const [x0, y0, w, h] = TILES[name];
    f((c, x, y, ww, hh) => on(g, c, x0 + x, y0 + y, ww, hh), (c, x, y, ww, hh) => on(ge, c, x0 + x, y0 + y, ww, hh), w, h);
  };

  strip('hanbitWhiteTile', (x, y) => {
    const grout = y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 3) % 6 === 0;
    if (grout) return grey(174 + rng.range(-5, 5));
    return grey(232 + rng.range(-8, 7));
  });
  strip('hanbitGreyTile', (x, y) => {
    const grout = y % 4 === 3 || x % 8 === 0;
    const block = Math.sin(Math.floor(y / 4) * 4.1 + Math.floor(x / 8) * 6.3) * 10;
    if (grout) return grey(148 + rng.range(-5, 4));
    return grey(206 + block + rng.range(-7, 7));
  });
  strip('hanbitBrick', (x, y) => {
    const row = Math.floor(y / 2);
    const odd = row % 2;
    if (y % 2 === 1) return grey(150 + rng.range(-10, 10));
    const tone = Math.sin(row * 3.7 + Math.floor((x + odd) / 2) * 5.9) * 26;
    return grey(((x + odd) % 2 ? 214 : 198) + tone + rng.range(-10, 10));
  });
  strip('hanbitStone', (x, y) => {
    const seam = x % 16 === 0 || y === 0 || y === 15;
    if (seam) return grey(156 + rng.range(-6, 6));
    const fleck = rng.chance(0.14) ? rng.range(-22, 16) : 0;
    return grey(224 + Math.sin(x * 0.3 + y * 0.7) * 6 + fleck + rng.range(-6, 6));
  });
  strip('hanbitGreenRoof', (x, y) => {
    const puddle = Math.sin(x * 0.14 + y * 0.25) + Math.cos(x * 0.08 - y * 0.32) > 1.15;
    const seam = x % 32 === 0 || y === 0;
    const n = rng.range(-8, 8);
    if (seam) return rgb(34 + n, 92 + n, 68 + n);
    if (puddle) return rgb(58 + n, 146 + n, 104 + n);
    return rgb(44 + n, 128 + n, 88 + n);
  });
  strip('hanbitMetal', (x, y) => {
    const brush = Math.sin(y * 1.9 + x * 0.12) * 9;
    const seam = x % 32 === 0 || y === 7 ? -22 : 0;
    const speck = rng.chance(0.06) ? -28 : rng.range(-7, 7);
    return grey(196 + brush + seam + speck);
  });
  const [gbY, gbRows] = STRIPS.hanbitGlassBrick;
  for (let y = 0; y < gbRows; y++) {
    for (let x = 0; x < HOME_ATLAS.w; x++) {
      const gx = x % 4;
      const gy = y % 4;
      if (gx === 0 || gy === 0) {
        on(g, '#b4bcc2', x, gbY + y, 1, 1);
        on(ge, '#000000', x, gbY + y, 1, 1);
      } else {
        const bright = gx === 2 && gy === 2;
        const glow = Math.sin(Math.floor(y / 4) * 1.3 + Math.floor(x / 4) * 0.9) > -0.2;
        on(g, bright ? '#e8f6ff' : '#a8c8da', x, gbY + y, 1, 1);
        on(ge, glow ? (bright ? '#ffdca8' : '#78b8d6') : '#385868', x, gbY + y, 1, 1);
      }
    }
  }
  strip('hanbitConcrete', (x, y, rows) => {
    const joint = x % 24 === 0 || y === rows - 1;
    const pit = rng.chance(0.08) ? -24 : 0;
    const damp = y > rows - 4 ? (y - (rows - 4)) * 8 : 0;
    return grey((joint ? 142 : 188) + pit - damp + rng.range(-9, 9));
  });
  strip('hanbitSanggaDark', (x, y, rows) => {
    const rib = [110, 128, 92, 82][x % 4];
    const band = y === 0 || y === rows - 1 ? 18 : y % 12 === 0 ? -16 : 0;
    return grey(rib + band + rng.range(-6, 6));
  });
  strip('hanbitTank', (x, y) => {
    const rib = (y === 3 || y === 7 || y === 11) ? -24 : (y === 2 || y === 6 || y === 10) ? 18 : 0;
    const sheen = Math.sin((x / HOME_ATLAS.w) * Math.PI * 6) * 12;
    return grey(214 + rib + sheen + rng.range(-6, 6));
  });

  const paintShopGlass = (name, tintBg, shelfPalette, glowBg) => tile(name, (put, lit, w, h) => {
    put('#2c323a', 0, 0, w, h);
    put(tintBg, 2, 2, w - 4, h - 4);
    lit(glowBg, 2, 2, w - 4, h - 4);
    put('#d8e0e4', 2, 2, w - 4, 3);
    lit('#fff4dc', 4, 3, w - 8, 2);
    for (const sy of [12, 20, 27]) {
      put('#3a3e46', 2, sy, w - 4, 2);
      lit('#000000', 2, sy, w - 4, 2);
      for (let x = 4; x < w - 5; x += 4) {
        const col = rng.pick(shelfPalette);
        const ih = rng.int(3, 6);
        put(col, x, sy - ih, 3, ih);
        ge.globalAlpha = 0.25;
        lit(col, x, sy - ih, 3, ih);
        ge.globalAlpha = 1;
      }
    }
    for (const mx of [2, 20, 42, w - 4]) {
      put('#343a42', mx, 0, 2, h);
      lit('#000000', mx, 0, 2, h);
    }
    put('#343a42', 0, h - 2, w, 2);
    lit('#000000', 0, h - 2, w, 2);
  });
  paintShopGlass('hbShopLit0', '#b8cdd8', ['#f24888', '#34c4e8', '#f6d438', '#f2f0ea', '#38a85e'], '#dceeff');
  paintShopGlass('hbShopLit1', '#c8a878', ['#e86a34', '#f4c83a', '#dc3a4c', '#f2e8d4', '#40b8a8'], '#ffd69a');

  const paintBand = (name, litBand) => tile(name, (put, lit, w, h) => {
    put('#3e464e', 0, 0, w, h);
    put(litBand ? '#a8bec8' : '#1e2832', 2, 2, w - 4, h - 4);
    if (litBand) {
      lit('#e8f4ff', 2, 2, w - 4, h - 4);
      for (let y = 3; y < 8; y += 2) {
        ge.globalAlpha = 0.25;
        lit('#000000', 2, y, w - 4, 1);
        ge.globalAlpha = 1;
      }
      for (let x = 2; x < w - 2; x += 16) {
        if (rng.chance(0.35)) {
          put('#ffe4aa', x + 2, 2, 12, h - 4);
          lit('#ffd078', x + 2, 2, 12, h - 4);
        }
      }
    } else {
      for (let i = 0; i < h - 6; i++) put(i < 5 ? '#485e70' : '#30404e', Math.max(2, w - 8 - i - 4), 2 + i, 4, 1);
    }
    for (let x = 0; x < w; x += 16) {
      put('#4a525a', x, 0, 2, h);
      lit('#000000', x, 0, 2, h);
    }
    put('#4a525a', 0, 0, w, 2);
    put('#383e46', 0, h - 2, w, 2);
    lit('#000000', 0, 0, w, 2);
    lit('#000000', 0, h - 2, w, 2);
  });
  paintBand('hbBandLit', true);
  paintBand('hbBandDark', false);

  const villaWin = (name, light, curtains, blinds) => tile(name, (put, lit, w, h) => {
    put('#464c52', 0, 0, w, h);
    put(light ? '#a69878' : '#1b242c', 2, 2, w - 4, h - 4);
    if (light) lit(light, 2, 2, w - 4, h - 4);
    else for (let i = 0; i < h - 6; i++) put('#3f5466', Math.max(2, w - 7 - i), 2 + i, 3, 1);
    if (blinds) {
      for (let y = 3; y < h - 6; y += 2) {
        put('#b4b8ba', 2, y, w - 4, 1);
        if (light) { ge.globalAlpha = 0.25; lit('#000000', 2, y, w - 4, 1); ge.globalAlpha = 1; }
      }
    }
    if (curtains) {
      put(curtains, 2, 2, 6, h - 4);
      put(curtains, w - 8, 2, 6, h - 4);
      if (light) {
        ge.globalAlpha = 0.35;
        lit('#000000', 2, 2, 6, h - 4);
        lit('#000000', w - 8, 2, 6, h - 4);
        ge.globalAlpha = 1;
      }
    }
    put('#464c52', w / 2 - 1, 1, 2, h - 2);
    lit('#000000', w / 2 - 1, 1, 2, h - 2);
    put('#30363c', 0, h - 2, w, 2);
    lit('#000000', 0, h - 2, w, 2);
  });
  villaWin('hbWinDark0', '', '#6e6458', false);
  villaWin('hbWinDark1', '', '', true);
  villaWin('hbWinWarm', '#ffc474', '#a8906e', false);
  villaWin('hbWinCold', '#b8dcff', '', true);

  tile('hbDoorGlass', (put, lit, w, h) => {
    put('#3e444c', 0, 0, w, h);
    put('#c4d8e4', 2, 2, w - 4, h - 4);
    lit('#e8f4ff', 2, 2, w - 4, h - 4);
    put('#3e444c', 7, 0, 2, h);
    lit('#000000', 7, 0, 2, h);
    put('#e2e4e6', 5, 14, 1, 6);
    put('#e2e4e6', 10, 14, 1, 6);
  });
  tile('hbDoorVilla', (put, lit, w, h) => {
    put('#2c3036', 0, 0, w, h);
    put('#525a62', 2, 2, w - 4, h - 2);
    put('#9cd4ec', 4, 5, 8, 12);
    lit('#ffdf9e', 4, 5, 8, 12);
    put('#1e2226', 11, 19, 2, 4);
    lit('#38e8ff', 11, 20, 2, 1);
  });
  tile('hbDoorKaraoke', (put, lit, w, h) => {
    put('#1c1824', 0, 0, w, h);
    put('#2d2038', 2, 2, w - 4, h - 2);
    put('#ff44aa', 2, 2, 1, h - 2);
    put('#36e4ff', w - 3, 2, 1, h - 2);
    lit('#ff44aa', 2, 2, 1, h - 2);
    lit('#36e4ff', w - 3, 2, 1, h - 2);
    put('#ff8ad2', 5, 6, 6, 10);
    lit('#ff52b8', 5, 6, 6, 10);
  });
  tile('hbDoorClinic', (put, lit, w, h) => {
    put('#d8e2e6', 0, 0, w, h);
    put('#cfe8ec', 2, 2, w - 4, h - 2);
    lit('#dcffff', 2, 2, w - 4, h - 2);
    put('#20b868', 3, 12, 10, 3);
    lit('#28dc78', 3, 12, 10, 3);
    put('#b8c4ca', 7, 0, 2, h);
    lit('#000000', 7, 0, 2, h);
  });
  tile('hbAc', (put, _lit, w, h) => {
    put('#d2d4ce', 0, 0, w, h);
    put('#545a5e', 2, 2, 9, 11);
    for (let y = 3; y < 13; y += 2) put('#8e9498', 2, y, 9, 1);
    put('#30363a', 4, 5, 5, 5);
    put('#b2b6b0', 12, 2, 3, 12);
    put('#3c4044', 12, 11, 3, 1);
  });
  tile('hbCross', (put, lit, w, h) => {
    put('#1e8e4c', 0, 0, w, h);
    put('#48ff8c', 2, 2, w - 4, h - 4);
    lit('#24f078', 0, 0, w, h);
    lit('#a8ffca', 3, 3, w - 6, h - 6);
  });
  tile('hbGlow', (put, lit, w, h) => {
    for (let y = 0; y < h; y++) {
      const k = 228 + Math.round(Math.sin((y / h) * Math.PI) * 26);
      put(grey(k), 0, y, w, 1);
      lit(grey(Math.min(255, k - 8)), 0, y, w, 1);
    }
    for (let x = 0; x < w; x += 8) {
      put('#e4e4e4', x, 0, 1, h);
      lit('#b8b8b8', x, 0, 1, h);
    }
  });
  tile('hbLaundry', (put, _lit, w, h) => {
    put('#b8b4ac', 0, 0, w, h);
    const items = ['#f2f2ee', '#5078a8', '#e88a98', '#689c7c', '#e8d878'];
    for (let i = 0; i < 5; i++) {
      const sx = 1 + i * 6;
      const sh = 11 + (i % 3) * 2;
      put(items[i], sx, 0, 5, sh);
      put('#22262a', sx + 5, 0, 1, h);
      put('#ffffff', sx + 1, 2, 3, 1);
    }
    put('#2c3036', 0, 0, w, 1);
  });
  tile('hbKaraokeGlass', (put, lit, w, h) => {
    put('#201c28', 0, 0, w, h);
    put('#32243c', 2, 2, w - 4, h - 4);
    lit('#9e2c72', 3, 3, w - 6, h - 6);
    put('#3ce8ff', 2, 2, w - 4, 2);
    lit('#3ce8ff', 2, 2, w - 4, 2);
    put('#ff4eb8', 2, h - 4, w - 4, 2);
    lit('#ff4eb8', 2, h - 4, w - 4, 2);
  });
  tile('hbStairLit', (put, lit, w, h) => {
    put('#4a5056', 0, 0, w, h);
    put('#c6d2c8', 2, 2, w - 4, h - 4);
    lit('#ffdfa0', 2, 2, w - 4, h - 4);
    put('#4a5056', 0, 7, w, 2);
    lit('#000000', 0, 7, w, 2);
  });
  tile('hbMeter', (put, _lit, w, h) => {
    put('#909698', 0, 0, w, h);
    put('#c8cecc', 2, 2, 12, 12);
    put('#282e34', 4, 4, 8, 4);
    put('#d84a38', 5, 10, 6, 2);
  });
  tile('hbAwning', (put, _lit, w, h) => {
    for (let x = 0; x < w; x += 4) {
      put((x / 4) % 2 === 0 ? '#cc4036' : '#f2ede2', x, 0, 4, h);
    }
    put('#7a221c', 0, h - 1, w, 1);
  });

  const paintHanbitSign = (name, text, bg, border, ink, glow) => {
    const [x0, y0, w, h] = TILES[name];
    const px = x0 * B;
    const py = y0 * B;
    const pw = w * B;
    const ph = h * B;
    g.fillStyle = bg;
    g.fillRect(px, py, pw, ph);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
      g.fillRect(px + rng.range(0, pw - 24), py + rng.range(0, ph - 8), rng.range(12, 34), rng.range(4, 10));
    }
    g.strokeStyle = border;
    g.lineWidth = 4;
    g.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
    const fs = Math.round(ph * 0.62);
    g.save();
    g.font = signFont(text, fs);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ink;
    g.fillText(text, px + pw / 2, py + ph / 2 + 2, pw - 24);
    g.restore();

    ge.fillStyle = glow;
    ge.globalAlpha = 0.65;
    ge.fillRect(px + 3, py + 3, pw - 6, ph - 6);
    ge.globalAlpha = 1;
    ge.save();
    ge.font = signFont(text, fs);
    ge.textAlign = 'center';
    ge.textBaseline = 'middle';
    ge.fillStyle = ink;
    ge.fillText(text, px + pw / 2, py + ph / 2 + 2, pw - 24);
    ge.restore();
  };

  const shopPalette = [
    ['#1d5fb8', '#e6f2ff', '#ffffff', '#287ce8'],
    ['#d42c38', '#ffe458', '#fff8d4', '#e83e4a'],
    ['#54284e', '#ff8ad6', '#ffe4f6', '#a8348e'],
    ['#f0b828', '#22262e', '#1a1e24', '#e8aa24'],
    ['#18182e', '#ff4ab4', '#3ef0ff', '#5c226e'],
    ['#f2f6f8', '#1ca864', '#167c4a', '#b8f0d4'],
  ];
  for (let i = 0; i < HANBIT_SHOP_SIGNS.length; i++) {
    const [bg, border, ink, glow] = shopPalette[i % shopPalette.length];
    paintHanbitSign(`hbShop${i}`, HANBIT_SHOP_SIGNS[i], bg, border, ink, glow);
  }

  const floorPalette = [
    ['#ff3898', '#ffd8ee', '#ffffff', '#ff4aa4'],
    ['#0e8eb8', '#9cf2ff', '#f2fdff', '#28c8f0'],
    ['#f0ca28', '#1f232b', '#1c2028', '#e8be24'],
    ['#f2f4f6', '#2874c4', '#143f82', '#d0e6ff'],
    ['#c82436', '#ffe67a', '#fff6dc', '#e83c4c'],
    ['#1e8a58', '#d4ffea', '#f4fff8', '#2ec878'],
    ['#1e2444', '#40e8ff', '#62f2ff', '#1c5c94'],
    ['#f06a24', '#fff0c8', '#fffcf0', '#f07834'],
  ];
  for (let i = 0; i < HANBIT_FLOOR_SIGNS.length; i++) {
    const [bg, border, ink, glow] = floorPalette[i % floorPalette.length];
    paintHanbitSign(`hbFloor${i}`, HANBIT_FLOOR_SIGNS[i], bg, border, ink, glow);
  }

  const bannerPalette = [
    ['hbBanner0', HANBIT_BANNER_TEXTS.hbBanner0, '#ff3a9e', '#3ef0ff', '#ffffff', '#ff3a9e'],
    ['hbBanner1', HANBIT_BANNER_TEXTS.hbBanner1, '#f2ca2a', '#d0282c', '#201818', '#e8be22'],
    ['hbBanner2', HANBIT_BANNER_TEXTS.hbBanner2, '#1c96c8', '#fff098', '#ffffff', '#28bce8'],
    ['hbBanner3', HANBIT_BANNER_TEXTS.hbBanner3, '#f2f6f4', '#1ca864', '#147a46', '#c6f4dc'],
  ];
  for (const [name, text, bg, border, ink, glow] of bannerPalette) {
    const [x0, y0, w, h] = TILES[name];
    const px = x0 * B;
    const py = y0 * B;
    const pw = w * B;
    const ph = h * B;
    g.fillStyle = bg;
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = border;
    g.lineWidth = 4;
    g.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
    ge.fillStyle = glow;
    ge.globalAlpha = 0.58;
    ge.fillRect(px + 3, py + 3, pw - 6, ph - 6);
    ge.globalAlpha = 1;
    const chars = [...text];
    const fs = Math.min(46, Math.floor((ph - 24) / Math.max(1, chars.length)));
    g.save();
    ge.save();
    g.font = ge.font = signFont(text, fs);
    g.textAlign = ge.textAlign = 'center';
    g.textBaseline = ge.textBaseline = 'middle';
    g.fillStyle = ge.fillStyle = ink;
    for (let k = 0; k < chars.length; k++) {
      const cy = py + ((k + 0.5) * ph) / chars.length;
      g.fillText(chars[k], px + pw / 2, cy, pw - 12);
      ge.fillText(chars[k], px + pw / 2, cy, pw - 12);
    }
    g.restore();
    ge.restore();
  }
  paintHanamachi(g, ge);
}

/** Paints the HANAMACHI old-town timber, plaster, namako tile, brick, straw, screens, doors, barrels and warm yellow paper lights. @param {CanvasRenderingContext2D} g @param {CanvasRenderingContext2D} ge */
function paintHanamachi(g, ge) {
  const B = HOME_ATLAS.block;
  const rng = makeRng(1884);
  /** @param {CanvasRenderingContext2D} on @param {string} color @param {number} x @param {number} y @param {number} w @param {number} h */
  const on = (on, color, x, y, w, h) => {
    on.fillStyle = color;
    on.fillRect(x * B, y * B, w * B, h * B);
  };
  const rgb = (/** @type {number} */ r, /** @type {number} */ gr, /** @type {number} */ bl) => `rgb(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(gr)))},${Math.max(0, Math.min(255, Math.round(bl)))})`;
  /** @param {string} name @param {(x: number, y: number, rows: number) => string} f */
  const strip = (name, f) => {
    const [y0, rows] = STRIPS[name];
    for (let y = 0; y < rows; y++) for (let x = 0; x < HOME_ATLAS.w; x++) on(g, f(x, y, rows), x, y0 + y, 1, 1);
  };
  /** @param {string} name @param {(put: (c: string, x: number, y: number, w: number, h: number) => void, lit: (c: string, x: number, y: number, w: number, h: number) => void, w: number, h: number) => void} f */
  const tile = (name, f) => {
    const [x0, y0, w, h] = TILES[name];
    f((c, x, y, ww, hh) => on(g, c, x0 + x, y0 + y, ww, hh), (c, x, y, ww, hh) => on(ge, c, x0 + x, y0 + y, ww, hh), w, h);
  };

  const plankTone = Array.from({ length: 32 }, () => rng.range(-12, 12));
  strip('hmTimber', (x, y, rows) => {
    const seam = x % 4 === 0;
    const p = plankTone[Math.floor(x / 4) % 32];
    const grain = Math.sin(y * 0.65 + p * 0.4) * 5 + rng.range(-5, 5);
    const damp = y > rows - 6 ? (y - (rows - 6)) * 3.5 : 0;
    const base = (seam ? 36 : 74 + p) + grain - damp;
    return rgb(base * 1.12, base * 0.88, base * 0.66);
  });

  const runs = Array.from({ length: HOME_ATLAS.w }, () => (rng.chance(0.26) ? rng.range(4, 18) : 0));
  strip('hmPlaster', (x, y, rows) => {
    const streak = y < runs[x] ? (1 - y / runs[x]) * 18 : 0;
    const damp = y > rows - 5 ? (y - (rows - 5)) * 7 : 0;
    const patch = Math.sin(x * 0.19 + y * 0.14) * 6 + rng.range(-6, 6);
    const v = 224 + patch - streak - damp;
    return rgb(v, v * 0.96, v * 0.87);
  });

  strip('hmDarkPlaster', (x, y, rows) => {
    const damp = y > rows - 5 ? (y - (rows - 5)) * 5 : 0;
    const patch = Math.sin(x * 0.25 - y * 0.18) * 7 + rng.range(-5, 5);
    const v = 72 + patch - damp;
    return rgb(v * 0.96, v * 0.96, v * 1.02);
  });

  strip('hmTile', (x, y) => {
    const rib = [1.22, 1.05, 0.72, 0.56][x % 4];
    const course = y % 4 === 3 ? 0.58 : y % 4 === 0 ? 1.12 : 0.96;
    const sheen = x % 4 === 0 && y % 4 === 1 ? 14 : 0;
    const n = rng.range(-4, 4);
    const v = 78 * rib * course + sheen + n;
    return rgb(v * 0.92, v * 0.96, v * 1.08);
  });

  strip('hmNamako', (x, y) => {
    const u = x % 8;
    const v = y % 8;
    const d1 = Math.abs(u - v);
    const d2 = Math.abs(u + v - 7);
    const ridge = d1 === 0 || d2 === 0;
    const shoulder = d1 === 1 || d2 === 1;
    if (ridge) return rgb(224 + rng.range(-6, 6), 218 + rng.range(-6, 6), 202 + rng.range(-6, 6));
    if (shoulder) return rgb(156 + rng.range(-8, 8), 152 + rng.range(-8, 8), 144 + rng.range(-8, 8));
    const wet = y > 18 ? -10 : 0;
    const s = 44 + wet + rng.range(-5, 5);
    return rgb(s * 0.95, s * 0.98, s * 1.1);
  });

  strip('hmStone', (x, y, rows) => {
    const row = Math.floor(y / 4);
    const ox = (x + (row % 2) * 8) % 16;
    const oy = y % 4;
    if (oy === 3 || ox === 0) return rgb(42, 46, 42);
    const moss = y > rows - 5 && rng.chance(0.45) ? 1 : 0;
    const tone = Math.sin(row * 5.2 + Math.floor((x + (row % 2) * 8) / 16) * 3.3) * 14;
    const damp = y > rows - 6 ? -14 : 0;
    const v = 104 + tone + damp + rng.range(-7, 7);
    return moss ? rgb(v * 0.78, v * 0.96, v * 0.72) : rgb(v * 0.98, v * 0.96, v * 0.9);
  });

  strip('hmSlat', (x, y, rows) => {
    if (y < 2 || y >= rows - 2) return rgb(72, 50, 34);
    if (x % 2 === 0) {
      const n = rng.range(-6, 6);
      return rgb(92 + n, 64 + n * 0.8, 42 + n * 0.6);
    }
    return rgb(30, 22, 16);
  });

  strip('hmBrick', (x, y) => {
    const row = Math.floor(y / 3);
    const ox = (x + (row % 2) * 4) % 8;
    const oy = y % 3;
    if (oy === 2 || ox === 0) return rgb(138 + rng.range(-8, 8), 126 + rng.range(-8, 8), 108 + rng.range(-8, 8));
    const soot = rng.chance(0.14) ? -28 : 0;
    const shade = Math.sin(row * 4.7 + Math.floor((x + (row % 2) * 4) / 8) * 6.1) * 18;
    return rgb(136 + shade + soot + rng.range(-8, 8), 72 + shade * 0.6 + soot * 0.6 + rng.range(-6, 6), 54 + shade * 0.4 + soot * 0.5 + rng.range(-5, 5));
  });

  strip('hmStraw', (x, y, rows) => {
    const rope = y === 2 || y === 3 || y === rows - 3 || y === rows - 4;
    if (rope) return rgb(124 + ((x % 2) * 26) + rng.range(-6, 6), 96 + ((x % 2) * 20), 54);
    const weave = ((x + (y & 1)) % 2 === 0 ? 14 : -14) + Math.sin(x * 0.9) * 8;
    const base = 186 + weave + rng.range(-8, 8);
    return rgb(base * 1.04, base * 0.84, base * 0.48);
  });

  strip('hmGravel', (x, y) => {
    const rake = Math.sin(y * 1.57) * 18;
    const v = 132 + rake + rng.range(-12, 12);
    return rgb(v * 0.96, v * 0.95, v * 0.9);
  });

  const paintShoji = (name, paper, glow, frameCol) => tile(name, (put, lit, w, h) => {
    put(frameCol, 0, 0, w, h);
    for (let cx = 0; cx < 4; cx++) {
      for (let cy = 0; cy < 5; cy++) {
        const px = 2 + cx * 7;
        const py = 2 + cy * 6;
        if (cy === 4) {
          put('#4a3424', px, py, 6, 4);
        } else {
          put(paper, px, py, 6, 5);
          if (glow) {
            ge.globalAlpha = 0.72 + (cy === 1 || cy === 2 ? 0.16 : 0);
            lit(glow, px, py, 6, 5);
            ge.globalAlpha = 1;
          }
        }
      }
    }
    put('#2c1e14', w / 2 - 1, 0, 2, h);
    lit('#000000', w / 2 - 1, 0, 2, h);
  });
  paintShoji('hmShojiLit', '#e8be7a', '#ffcf8a', '#3d2a1c');
  paintShoji('hmShojiDim', '#caa062', '#d89b52', '#3d2a1c');
  paintShoji('hmShojiDark', '#9e8e74', '', '#3d2a1c');

  tile('hmSlatLit', (put, lit, w, h) => {
    put('#34241a', 0, 0, w, h);
    for (let x = 0; x < w; x++) {
      if (x % 2 === 0) {
        put('#523a28', x, 2, 1, h - 4);
        lit('#000000', x, 2, 1, h - 4);
      } else {
        put('#d8ad6a', x, 2, 1, h - 4);
        ge.globalAlpha = 0.85;
        lit('#ffcf8a', x, 2, 1, h - 4);
        ge.globalAlpha = 1;
      }
    }
    for (const ry of [0, 1, 10, 22, h - 2, h - 1]) {
      put('#3c291b', 0, ry, w, 1);
      lit('#000000', 0, ry, w, 1);
    }
  });

  const paintMushiko = (name, litCol) => tile(name, (put, lit, w, h) => {
    put('#ded6c4', 0, 0, w, h);
    put('#b8ae98', 2, 2, w - 4, h - 4);
    put('#241c16', 3, 4, w - 6, h - 8);
    if (litCol) {
      ge.globalAlpha = 0.72;
      lit(litCol, 3, 4, w - 6, h - 8);
      ge.globalAlpha = 1;
    }
    for (let x = 4; x < w - 4; x += 3) {
      put('#8b806c', x, 4, 2, h - 8);
      put('#d0c6b0', x, 4, 1, h - 8);
      lit('#000000', x, 4, 2, h - 8);
    }
    put('#52483c', 2, h - 3, w - 4, 2);
  });
  paintMushiko('hmMushiko', '');
  paintMushiko('hmMushikoLit', '#ffcf8a');

  tile('hmSudare', (put, lit, w, h) => {
    for (let y = 0; y < h; y++) {
      const reed = y % 2 === 0;
      put(reed ? '#8e6d40' : '#584122', 0, y, w, 1);
      if (!reed && y > 2 && y < h - 2) {
        ge.globalAlpha = 0.28;
        lit('#ffcf8a', 0, y, w, 1);
        ge.globalAlpha = 1;
      }
    }
    for (const x of [5, 12, 19, 26]) {
      put('#2c2016', x, 0, 1, h);
      lit('#000000', x, 0, 1, h);
    }
    put('#3a2a1c', 0, 0, w, 2);
    put('#3a2a1c', 0, h - 1, w, 1);
  });

  tile('hmDoorSlide', (put, lit, w, h) => {
    put('#322218', 0, 0, w, h);
    put('#4a3424', 1, 1, w - 2, h - 2);
    for (const px of [2, 9]) {
      put('#d4a766', px, 3, 5, 16);
      ge.globalAlpha = 0.72;
      lit('#ffcf8a', px, 3, 5, 16);
      ge.globalAlpha = 1;
      for (const x of [px + 1, px + 3]) {
        put('#3d2a1c', x, 3, 1, 16);
        lit('#000000', x, 3, 1, 16);
      }
      for (const y of [7, 11, 15]) {
        put('#3d2a1c', px, y, 5, 1);
        lit('#000000', px, y, 5, 1);
      }
      put('#422e1f', px, 21, 5, 9);
    }
    put('#261810', 7, 1, 2, h - 2);
    lit('#000000', 7, 1, 2, h - 2);
  });

  tile('hmDoorKura', (put, _lit, w, h) => {
    put('#1e2024', 0, 0, w, h);
    put('#2c3038', 1, 1, w - 2, h - 2);
    for (const y of [4, 15, 26]) {
      put('#14161a', 1, y, w - 2, 2);
      for (const x of [3, 6, 9, 12]) put('#5c5850', x, y, 1, 1);
    }
    put('#b89242', 11, 14, 2, 4);
    put('#7a6028', 12, 15, 1, 2);
  });

  const paintNoren = (name, bg, trim, slits, emblem) => tile(name, (put, _lit, w, h) => {
    put(bg, 0, 0, w, h);
    put('#3e2b1d', 0, 0, w, 2);
    for (let y = 2; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if ((x + y) % 5 === 0) {
          g.globalAlpha = 0.08;
          put('#000000', x, y, 1, 1);
          g.globalAlpha = 1;
        }
      }
    }
    for (const sx of slits) put('#14100d', sx, 5, 1, h - 5);
    put(trim, 0, h - 2, w, 1);
    const panelW = w / (slits.length + 1);
    for (let i = 0; i <= slits.length; i++) {
      const cx = Math.round((i + 0.5) * panelW);
      if (emblem === 'ring') {
        put(trim, cx - 2, 9, 5, 1);
        put(trim, cx - 2, 14, 5, 1);
        put(trim, cx - 3, 10, 1, 4);
        put(trim, cx + 3, 10, 1, 4);
      } else if (emblem === 'diamond') {
        put(trim, cx, 8, 1, 7);
        put(trim, cx - 2, 10, 5, 3);
        put(trim, cx - 3, 11, 7, 1);
      } else {
        put(trim, cx - 2, 9, 5, 1);
        put(trim, cx - 1, 12, 3, 1);
        put(trim, cx - 2, 15, 5, 1);
      }
    }
  });
  paintNoren('hmNoren0', '#1c2b48', '#dcd3bc', [10, 21], 'ring');
  paintNoren('hmNoren1', '#54261e', '#e2d2b0', [15], 'diamond');
  paintNoren('hmNoren2', '#26342a', '#d8cfba', [10, 21], 'wave');

  tile('hmSakeBarrel', (put, _lit, w, h) => {
    put('#c4a464', 0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const shade = Math.sin((y / h) * Math.PI) * 18;
      put(rgb(186 + shade, 150 + shade * 0.85, 92 + shade * 0.6), 0, y, w, 1);
    }
    put('#e6dcc4', 4, 4, w - 8, h - 8);
    put('#241c16', 5, 5, w - 10, 2);
    put('#241c16', 5, h - 7, w - 10, 2);
    put('#b23626', 11, 8, 10, 8);
    put('#e6dcc4', 13, 10, 6, 4);
    put('#241c16', 15, 11, 2, 2);
    for (const ry of [1, 2, h - 3, h - 2]) {
      for (let x = 0; x < w; x += 2) put('#6e522e', x, ry, 1, 1);
    }
  });

  tile('hmPine', (put, _lit, w, h) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tuft = rng.pick(['#1c3220', '#244028', '#2c4c30', '#182b1c', '#345636']);
        put(tuft, x, y, 1, 1);
      }
    }
  });

  tile('hmLanternPaper', (put, lit, w, h) => {
    put('#e8be7a', 0, 0, w, h);
    ge.globalAlpha = 0.92;
    lit('#ffcf8a', 0, 0, w, h);
    ge.globalAlpha = 1;
    for (let y = 2; y < h; y += 3) {
      put('#7a5430', 0, y, w, 1);
      ge.globalAlpha = 0.48;
      lit('#000000', 0, y, w, 1);
      ge.globalAlpha = 1;
    }
    put('#2c2018', 0, 0, w, 2);
    put('#2c2018', 0, h - 2, w, 2);
    lit('#000000', 0, 0, w, 2);
    lit('#000000', 0, h - 2, w, 2);
  });

  tile('hmInuyarai', (put, _lit, w, h) => {
    put('#2c2014', 0, 0, w, h);
    for (let x = 0; x < w; x += 2) {
      const n = rng.range(-10, 12);
      put(rgb(122 + n, 92 + n * 0.8, 52 + n * 0.5), x, 0, 1, h);
      put(rgb(88 + n, 64 + n * 0.8, 36 + n * 0.5), x + 1, 0, 1, h);
    }
    for (const ry of [1, 5, 11, h - 2]) {
      put('#1c140e', 0, ry, w, 1);
    }
  });

  tile('hmBarrelEnd', (put, _lit, w, h) => {
    put('#c4a466', 0, 0, w, h);
    put('#e6dcc4', 1, 1, w - 2, h - 2);
    put('#b23626', 2, 2, 4, 4);
    put('#e6dcc4', 3, 3, 2, 2);
  });

  tile('hmKuraCrate', (put, _lit, w, h) => {
    put('#6e5032', 0, 0, w, h);
    for (let y = 1; y < h - 1; y += 2) put('#8e6a44', 1, y, w - 2, 1);
    put('#4a3420', 0, 0, w, 1);
    put('#4a3420', 0, h - 1, w, 1);
    put('#4a3420', 0, 0, 1, h);
    put('#4a3420', w - 1, 0, 1, h);
  });

  tile('hmBrewGlow', (put, lit, w, h) => {
    put('#664628', 0, 0, w, h);
    put('#b88446', 1, 1, w - 2, h - 2);
    ge.globalAlpha = 0.65;
    lit('#d49a52', 1, 1, w - 2, h - 2);
    ge.globalAlpha = 1;
    put('#3c2614', 0, 0, w, 1);
    lit('#000000', 0, 0, w, 1);
  });

  tile('hmCedarBall', (put, _lit, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - cx, y - cy) / (w * 0.5);
        const shade = Math.max(0.55, 1.15 - d * 0.45);
        const v = rng.pick([[98, 66, 36], [118, 78, 42], [78, 52, 28], [134, 92, 48]]);
        put(rgb(v[0] * shade, v[1] * shade, v[2] * shade), x, y, 1, 1);
      }
    }
  });

  tile('hmWoodDoorWide', (put, lit, w, h) => {
    put('#2c2016', 0, 0, w, h);
    for (let x = 2; x < w - 2; x += 2) {
      const n = rng.range(-10, 10);
      put(rgb(76 + n, 54 + n * 0.75, 36 + n * 0.5), x, 2, 1, h - 4);
      put(rgb(56 + n, 38 + n * 0.75, 24 + n * 0.5), x + 1, 2, 1, h - 4);
    }
    for (const ry of [6, 12, 18]) put('#241a12', 1, ry, w - 2, 1);
    put('#c49654', w / 2 - 1, 4, 2, h - 6);
    ge.globalAlpha = 0.55;
    lit('#ffcf8a', w / 2 - 1, 5, 2, h - 8);
    ge.globalAlpha = 1;
    put('#1a1410', 0, 0, w, 2);
    put('#1a1410', 0, h - 2, w, 2);
  });
}
