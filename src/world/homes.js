/**
 * The bodies of what people live in: houses, townhouses, machiya, walk-ups and apartment houses. Pure: which design a lot has, the volumes it is
 * made of, where its door is and where its car stands, so that what is drawn (`build-homes.js`), what is solid (`buildings.js`) and the plot round
 * it (`plots.js`) agree. All in the lot's own frame, x along the street, z toward it, y from its floor, before `m` mirrors x. The ground at the
 * front lies `GROUND` over y 0. A lot whose height was set to its `top` still has the same shape.
 */

/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {import('./scatter.js').BakeLight} BakeLight */
/** @typedef {{ x0: number, x1: number, z0: number, z1: number, y0: number, y1: number }} Vol */
/**
 * @typedef {{ kind: string, design: string, m: 1 | -1, vols: Record<string, Vol>, door: { x: number, z: number }, bay: { x0: number, x1: number, z: number } | null,
 *   floors: number, top: number, overhang?: number, yDeck?: number, roofTilt?: number, roofColor?: number, roofColor2?: number, wallColor?: number,
 *   blockColor?: number, sign?: string | null, tube?: 'green' | 'pink' | null, bulbAt?: { x: number, y: number, z: number },
 *   roofStrip?: 'greenTile' | 'goldTile', wallStrip?: 'redPlaster' | 'creamPlaster',
 *   floorH?: number, shopSign?: string, wallTint?: number, brickTint?: number, tankColor?: number, lightColor?: number[],
 *   wingSplit?: number, stepBack?: number, recess?: number, neonColors?: [number, number] }} HomeShape
 *   `bay` is the open place under the house or beside it where a car stands, `z` its back wall
 */

export const GROUND = 0.3;
/** The upper floor's level and the height of a floor. */
export const L1 = 3.05;
export const FLOOR = 2.6;
/** The floors of walk-ups and apartment houses. */
export const FLAT_FLOOR = 3;

export const TALA_KINDS = ['shanty', 'stilt', 'blockhouse', 'sari'];
export const TALA_DESIGNS = {
  shanty: ['lean', 'patchwork', 'shed', 'tower', 'loft', 'double'],
  stilt: ['fisher', 'veranda', 'longleg', 'twin', 'netloft', 'watch'],
  blockhouse: ['cantilever', 'staircase', 'unfinished', 'bunk', 'stepped', 'cornerblock'],
  sari: ['corner', 'kiosk', 'market', 'vulcan', 'mabuhay', 'bida'],
};
export const TALA_SIGNS = ['signMabuhay', 'signTindahan', 'signIsda', 'signVulcanizing', 'signLoadDito', 'signBida'];
export const TALA_OVERHANG = 0.6;
export const TALA_BULB_Y = 2.6;

export const RYUMON_KINDS = ['tang'];
export const TANG_DESIGNS = {
  tang: ['teahouse', 'pawnshop', 'restaurant', 'herbalist', 'guildhall', 'noodle'],
};
export const TANG_SIGNS = ['signTangTea', 'signTangPawn', 'signTangDuck', 'signTangHerb', 'signTangGuild', 'signTangNoodle'];
const TANG_SIGN_BY_DESIGN = /** @type {Record<string, string>} */ ({
  teahouse: 'signTangTea',
  pawnshop: 'signTangPawn',
  restaurant: 'signTangDuck',
  herbalist: 'signTangHerb',
  guildhall: 'signTangGuild',
  noodle: 'signTangNoodle',
});
const TANG_SET = new Set(RYUMON_KINDS);

export const HANBIT_KINDS = ['sangga', 'villa'];
export const HANBIT_DESIGNS = {
  sangga: ['corner', 'slab', 'twin', 'terrace', 'karaoke', 'clinic'],
  villa: ['arch', 'bay', 'split', 'gable', 'balcony', 'court'],
};
export const HANBIT_SHOP_TILES = ['hbShop0', 'hbShop1', 'hbShop2', 'hbShop3', 'hbShop4', 'hbShop5'];
export const HANBIT_FLOOR_TILES = Array.from({ length: 16 }, (_, i) => `hbFloor${i}`);
const HANBIT_SHOP_BY_DESIGN = /** @type {Record<string, string>} */ ({
  corner: 'hbShop0',
  slab: 'hbShop1',
  twin: 'hbShop2',
  terrace: 'hbShop3',
  karaoke: 'hbShop4',
  clinic: 'hbShop5',
});
const HANBIT_SHOP_LIGHTS = /** @type {Record<string, number[]>} */ ({
  corner: [1.65, 1.72, 1.85],
  slab: [1.8, 0.95, 0.55],
  twin: [1.72, 1.48, 1.1],
  terrace: [1.82, 1.42, 0.9],
  karaoke: [1.85, 0.48, 1.28],
  clinic: [0.55, 1.68, 1.78],
});
const HANBIT_BRICKS = [0xb85642, 0x8d6248, 0xd8c8a8];
const HANBIT_SANGGA_WALLS = [0xe8e6de, 0xcbd2d6, 0xddd4c4, 0xbfcad0];
const HANBIT_TANKS = [0xe6bc2c, 0x2c7ac4];
const HANBIT_SET = new Set(HANBIT_KINDS);
const SANGGA_RECESS = 0.8;

export const HANAMACHI_KINDS = ['ochaya', 'kura', 'sakagura'];
export const HANAMACHI_DESIGNS = {
  ochaya: ['lattice', 'gallery', 'corner', 'gate', 'long', 'tower'],
  kura: ['single', 'pair', 'shop', 'side', 'well'],
  sakagura: ['chimney', 'yard', 'twin', 'store'],
};
const HANAMACHI_LIGHTS = /** @type {Record<string, number[]>} */ ({
  'ochaya/lattice': [1.28, 0.8, 0.32],
  'ochaya/gallery': [1.45, 0.9, 0.36],
  'ochaya/corner': [1.36, 0.85, 0.34],
  'ochaya/gate': [1.18, 0.74, 0.3],
  'ochaya/long': [1.42, 0.88, 0.35],
  'ochaya/tower': [1.5, 0.94, 0.38],
  'kura/single': [0.95, 0.59, 0.24],
  'kura/pair': [1.05, 0.65, 0.26],
  'kura/shop': [1.34, 0.84, 0.33],
  'kura/side': [0.9, 0.56, 0.22],
  'kura/well': [1.12, 0.7, 0.28],
  'sakagura/chimney': [1.48, 0.92, 0.37],
  'sakagura/yard': [1.52, 0.95, 0.38],
  'sakagura/twin': [1.38, 0.86, 0.34],
  'sakagura/store': [1.44, 0.9, 0.36],
});
const HANAMACHI_NORENS = ['hmNoren0', 'hmNoren1', 'hmNoren2'];
const HANAMACHI_SET = new Set(HANAMACHI_KINDS);

const TALA_SET = new Set(TALA_KINDS);
const KINDS = new Set(['house', 'townhouse', 'machiya', 'walkup', 'apartment', ...TALA_KINDS, ...RYUMON_KINDS, ...HANBIT_KINDS, ...HANAMACHI_KINDS]);
/** A block this small is an apartment house too. */
const SMALL = { w: 14.1, d: 12.1, h: 18.9 };

const TALA_ROOFS = [0x9c4d32, 0x2e6496, 0x2f7556, 0x8a3d28, 0x3b78ab, 0x3b8a64, 0xb05f3a, 0x2a547a, 0x296348];
export const TALA_WALLS = [0x4e8ea8, 0x3f8f72, 0xd49c42, 0xc9624c, 0x7b96b0, 0xb58656, 0xc4b082, 0x5c7c4e];
const TALA_BLOCKS = [0xb6b4ac, 0xc4bfb2, 0xa4a8aa, 0xc8b8a4, 0xa8b0a8];
const SARI_SIGN_BY_DESIGN = /** @type {Record<string, string>} */ ({
  corner: 'signTindahan',
  kiosk: 'signLoadDito',
  market: 'signIsda',
  vulcan: 'signVulcanizing',
  mabuhay: 'signMabuhay',
  bida: 'signBida',
});
const PHI = 0.6180339887498949;
const frac = (/** @type {number} */ v) => v - Math.floor(v);

/** Whether a lot is one of the TALA harbor house kinds. @param {Building} b */
export const isTalaHome = (b) => TALA_SET.has(b.kind);

/** Whether a lot is a RYUMON Chinatown house. @param {Building} b */
export const isTangHome = (b) => TANG_SET.has(b.kind);

/** Whether a lot is a HANBIT Koreatown house (`sangga` or `villa`). @param {Building} b */
export const isHanbitHome = (b) => HANBIT_SET.has(b.kind);

/** Whether a lot is a HANAMACHI old-town building (`ochaya`, `kura`, or `sakagura`). @param {Building} b */
export const isHanamachiHome = (b) => HANAMACHI_SET.has(b.kind);

/** Whether people live in it. @param {Building} b */
export const isHome = (b) => KINDS.has(b.kind) || (b.kind === 'block' && b.w <= SMALL.w && b.d <= SMALL.d && b.h <= SMALL.h);

/**
 * What of a house is solid: its volumes and not its lot, so that one can drive in under an upper floor. The perimeter's fences are told the same:
 * one that was left out where the lot is would leave a way out under the carport.
 * @param {Building} b @returns {import('./scatter.js').Box[]}
 */
export function homeBoxes(b) {
  const { m, vols } = homeShape(b);
  const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  const pillars = isTangHome(b) || b.kind === 'sangga';
  return Object.values(vols).map((v) => {
    // Before a Chinatown house and before a Korean house of shops stand its pillars, up to the edge of its lot.
    const z1 = pillars && v.y0 === 0 ? b.d / 2 - 0.08 : v.z1;
    const [u, w] = [(m * (v.x0 + v.x1)) / 2, (v.z0 + z1) / 2];
    return { x: b.x + u * c + w * s, z: b.z - u * s + w * c, hx: (v.x1 - v.x0) / 2, hz: (z1 - v.z0) / 2, yaw: b.yaw, y0: b.y + (v.y0 || -(b.plinth || 0)), y1: b.y + v.y1 };
  });
}

/**
 * The lights hanging under a house's roof in the same `BakeLight` format as `buildings.js`.
 * @param {Building} b @returns {BakeLight[]}
 */
export function homeLights(b) {
  if (isHanamachiHome(b)) {
    const s = hanamachiShape(b);
    if (!s.bulbAt || !s.lightColor) return [];
    const [c, sn] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const [u, w] = [s.m * s.bulbAt.x, s.bulbAt.z];
    const range = b.kind === 'sakagura' ? 7.4 : b.kind === 'ochaya' ? 5.6 : 4.2;
    return [{
      x: b.x + u * c + w * sn,
      y: b.y + s.bulbAt.y,
      z: b.z - u * sn + w * c,
      c: [...s.lightColor],
      range,
      spot: 0,
    }];
  }
  if (isHanbitHome(b)) {
    const s = hanbitShape(b);
    if (!s.bulbAt || !s.lightColor) return [];
    const [c, sn] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const [u, w] = [s.m * s.bulbAt.x, s.bulbAt.z];
    return [{
      x: b.x + u * c + w * sn,
      y: b.y + s.bulbAt.y,
      z: b.z - u * sn + w * c,
      c: s.lightColor.map((v) => v * (b.kind === 'sangga' ? 1.25 : 1.1)),
      range: b.kind === 'sangga' ? 8.5 : 6.5,
      spot: 0,
    }];
  }
  if (isTangHome(b)) {
    const s = tangShape(b);
    if (!s.bulbAt) return [];
    const [c, sn] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const [u, w] = [s.m * s.bulbAt.x, s.bulbAt.z];
    const warm = (b.seed >>> 0) % 3 === 0 ? [1.72, 0.48, 0.24] : [1.62, 0.88, 0.34];
    return [{
      x: b.x + u * c + w * sn,
      y: b.y + s.bulbAt.y,
      z: b.z - u * sn + w * c,
      c: warm,
      range: 5.5,
      spot: 0,
    }];
  }
  if (!isTalaHome(b)) return [];
  const s = talaShape(b);
  if (!s.bulbAt) return [];
  const [c, sn] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  const [u, w] = [s.m * s.bulbAt.x, s.bulbAt.z];
  const color = s.tube === 'green' ? [0.42, 1.45, 0.72] : s.tube === 'pink' ? [1.45, 0.45, 0.92] : [1.18, 0.76, 0.38];
  const range = s.tube ? 7.5 : 6.5;
  const out = [{
    x: b.x + u * c + w * sn,
    y: b.y + s.bulbAt.y,
    z: b.z - u * sn + w * c,
    c: color,
    range,
    spot: 0,
    ...(s.tube || ((b.seed >>> 0) % 5 === 0) ? { flicker: (b.seed >>> 0) % 7 === 0 } : {}),
  }];
  return out;
}

/** @param {Building} b @returns {HomeShape} */
function talaShape(b) {
  const s = b.seed >>> 0;
  const m = s & 1 ? 1 : -1;
  const [hw, hd] = [b.w / 2, b.d / 2];
  const vol = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ y0, /** @type {number} */ y1) => ({ x0, x1, z0, z1, y0, y1 });
  const list = TALA_DESIGNS[/** @type {keyof typeof TALA_DESIGNS} */ (b.kind)];
  const design = list[(s >> 1) % list.length];
  const spread = frac((s + 1) * PHI);
  const spread2 = frac((s * 0.3141592653589793) + 0.17);
  const roofIdx = Math.floor(frac(s * 0.7548776662) * TALA_ROOFS.length);
  const roofColor = TALA_ROOFS[roofIdx];
  const roofColor2 = TALA_ROOFS[(roofIdx + 1 + (s % 2)) % TALA_ROOFS.length];
  const wallColor = TALA_WALLS[(s >> 3) % TALA_WALLS.length];
  const blockColor = TALA_BLOCKS[(s >> 2) % TALA_BLOCKS.length];
  const signDir = ((s >> 4) & 1) ? 1 : -1;
  const roofTilt = signDir * (0.032 + spread2 * 0.038);
  const L = 2.8;
  const overZ = hd + TALA_OVERHANG;

  if (b.kind === 'shanty') {
    if (design === 'shed') {
      const top = 3.3 + spread * 1.08;
      const gTop = top - 0.52;
      return { kind: b.kind, design, m, floors: 1, top, overhang: 0, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: (s % 6 === 0) ? TALA_SIGNS[s % TALA_SIGNS.length] : null, tube: null,
        door: { x: hw * 0.25, z: hd - 0.9 }, bay: null, bulbAt: { x: -0.35, y: TALA_BULB_Y, z: hd - 0.45 },
        vols: { g: vol(-hw, hw, -hd, hd - 0.9, 0, gTop) } };
    }
    if (design === 'double') {
      const split = -hw + b.w * 0.48;
      const top = 3.32 + spread * 1.12;
      const leftTop = top - 0.42;
      const rightTop = Math.max(2.9, leftTop - 0.34);
      return { kind: b.kind, design, m, floors: 1, top, overhang: 0, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: split + (hw - split) * 0.5, z: hd - 0.55 }, bay: null, bulbAt: { x: split, y: TALA_BULB_Y, z: hd - 0.32 },
        vols: { left: vol(-hw, split, -hd, hd - 0.72, 0, leftTop), right: vol(split, hw, -hd, hd - 0.55, 0, rightTop) } };
    }
    const top = 5.75 + spread * 1.4;
    const uTop = top - 0.58;
    if (design === 'patchwork') {
      const stairX = hw - 1.05;
      return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: (-hw + stairX) / 2, z: hd - 0.2 }, bay: null, bulbAt: { x: -hw * 0.25, y: TALA_BULB_Y, z: hd + 0.22 },
        vols: { g: vol(-hw, stairX, -hd, hd - 0.2, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
    }
    if (design === 'tower') {
      const uTop2 = uTop - 0.4;
      const loftX = Math.max(1.2, hw * 0.58);
      return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: -hw * 0.28, z: hd - 0.64 }, bay: null, bulbAt: { x: 0.25, y: TALA_BULB_Y, z: hd + 0.22 },
        vols: { g: vol(-hw, hw, -hd, hd - 0.64, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop2), loft: vol(-loftX, loftX * 0.85, -hd + 0.6, hd - 0.6, uTop2, top - 0.35) } };
    }
    if (design === 'loft') {
      const nook = hw - 1.35;
      return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: (-hw + nook) * 0.45, z: hd - 0.2 }, bay: null, bulbAt: { x: -0.2, y: TALA_BULB_Y, z: hd + 0.2 },
        vols: { g: vol(-hw, nook, -hd, hd - 0.2, 0, L), back: vol(nook, hw, -hd, hd - 1.25, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
    }
    return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
      sign: null, tube: null,
      door: { x: hw * 0.32, z: hd - 0.64 }, bay: null, bulbAt: { x: 0.1, y: TALA_BULB_Y, z: hd + 0.22 },
      vols: { g: vol(-hw, hw, -hd, hd - 0.64, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
  }

  if (b.kind === 'stilt') {
    const yDeck = 1.55 + spread2 * 0.35;
    if (design === 'fisher' || design === 'longleg' || design === 'netloft') {
      const deckBase = design === 'longleg' ? Math.max(1.82, yDeck) : yDeck;
      const top = 4.48 + spread * 1.18;
      const cabTop = top - 0.56;
      const setback = design === 'netloft' ? 1.15 : 0.92;
      return { kind: b.kind, design, m, floors: 1, top, overhang: 0, yDeck: deckBase, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: hw * 0.22, z: hd - setback }, bay: null, bulbAt: { x: -0.2, y: Math.max(TALA_BULB_Y, cabTop - 0.18), z: hd - setback * 0.45 },
        vols: { cabin: vol(-hw + 0.18, hw - 0.18, -hd + 0.18, hd - setback, deckBase, cabTop) } };
    }
    const top = 7.35 + spread * 1.28;
    const midY = yDeck + 2.55;
    const uTop = top - 0.58;
    if (design === 'watch') {
      const side = hw - 0.95;
      return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: -hw * 0.2, z: hd - 0.85 }, bay: null, bulbAt: { x: -0.25, y: midY - 0.22, z: hd + 0.18 },
        vols: { g: vol(-hw + 0.15, side, -hd + 0.18, hd - 0.85, yDeck, midY), u: vol(-hw, hw, -hd + 0.1, overZ, midY, uTop) } };
    }
    return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck, roofTilt, roofColor, roofColor2, wallColor, blockColor,
      sign: null, tube: null,
      door: { x: hw * 0.25, z: hd - 0.85 }, bay: null, bulbAt: { x: 0.15, y: midY - 0.22, z: hd + 0.18 },
      vols: { g: vol(-hw + 0.15, hw - 0.15, -hd + 0.18, hd - 0.85, yDeck, midY), u: vol(-hw, hw, -hd + 0.1, overZ, midY, uTop) } };
  }

  if (b.kind === 'blockhouse') {
    if (design === 'bunk') {
      const top = 3.46 + spread * 1.08;
      const gTop = top - 0.55;
      return { kind: b.kind, design, m, floors: 1, top, overhang: 0, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: hw * 0.34, z: hd - 0.66 }, bay: null, bulbAt: { x: 0, y: TALA_BULB_Y, z: hd - 0.28 },
        vols: { g: vol(-hw, hw, -hd, hd - 0.66, 0, gTop) } };
    }
    const top = 6.06 + spread * 1.32;
    const uTop = top - 0.56;
    if (design === 'staircase') {
      const sx = hw - 1.1;
      return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: (-hw + sx) * 0.5, z: hd - 0.15 }, bay: null, bulbAt: { x: -0.35, y: TALA_BULB_Y, z: hd + 0.22 },
        vols: { g: vol(-hw, sx, -hd, hd - 0.15, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
    }
    if (design === 'stepped') {
      const split = -hw + b.w * 0.52;
      const leftTop = uTop;
      const rightTop = Math.max(L + 1.85, uTop - 0.45);
      return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
        sign: null, tube: null,
        door: { x: hw * 0.28, z: hd - 0.64 }, bay: null, bulbAt: { x: split * 0.5, y: TALA_BULB_Y, z: hd + 0.2 },
        vols: { g: vol(-hw, hw, -hd, hd - 0.64, 0, L), ul: vol(-hw, split, -hd, overZ, L, leftTop), ur: vol(split, hw, -hd, overZ, L, rightTop) } };
    }
    return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
      sign: design === 'cornerblock' && (s % 4 === 0) ? 'signMabuhay' : null, tube: null,
      door: { x: hw * 0.3, z: hd - 0.64 }, bay: null, bulbAt: { x: 0.2, y: TALA_BULB_Y, z: hd + 0.22 },
      vols: { g: vol(-hw, hw, -hd, hd - 0.64, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
  }

  const sign = SARI_SIGN_BY_DESIGN[design] ?? 'signTindahan';
  const tube = /** @type {'green' | 'pink'} */ (((s >> 2) & 1) ? 'pink' : 'green');
  if (design === 'kiosk' || design === 'vulcan') {
    const top = 3.4 + spread * 1.02;
    const gTop = top - 0.54;
    return { kind: b.kind, design, m, floors: 1, top, overhang: 0, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
      sign, tube,
      door: { x: hw * 0.42, z: hd - 0.85 }, bay: null, bulbAt: { x: -0.1, y: TALA_BULB_Y, z: hd - 0.42 },
      vols: { g: vol(-hw, hw, -hd, hd - 0.85, 0, gTop) } };
  }
  const top = 5.92 + spread * 1.26;
  const uTop = top - 0.56;
  if (design === 'bida') {
    const sx = hw - 1.05;
    return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
      sign, tube,
      door: { x: sx - 0.62, z: hd - 0.72 }, bay: null, bulbAt: { x: -0.35, y: TALA_BULB_Y, z: hd + 0.18 },
      vols: { g: vol(-hw, sx, -hd, hd - 0.72, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
  }
  return { kind: b.kind, design, m, floors: 2, top, overhang: TALA_OVERHANG, yDeck: 0, roofTilt, roofColor, roofColor2, wallColor, blockColor,
    sign, tube,
    door: { x: hw * 0.36, z: hd - 0.72 }, bay: null, bulbAt: { x: 0, y: TALA_BULB_Y, z: hd + 0.18 },
    vols: { g: vol(-hw, hw, -hd, hd - 0.72, 0, L), u: vol(-hw, hw, -hd, overZ, L, uTop) } };
}

/** @param {Building} b @returns {HomeShape} */
function tangShape(b) {
  const s = b.seed >>> 0;
  const m = s & 1 ? 1 : -1;
  const [hw, hd] = [b.w / 2, b.d / 2];
  const vol = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ y0, /** @type {number} */ y1) => ({ x0, x1, z0, z1, y0, y1 });
  const design = TANG_DESIGNS.tang[(s >> 1) % TANG_DESIGNS.tang.length];
  const spread = frac((s + 1) * PHI);
  const roofStrip = ((s >> 2) % 3 === 0) ? 'goldTile' : 'greenTile';
  const wallStrip = design === 'pawnshop' || ((s >> 3) & 1) ? 'creamPlaster' : 'redPlaster';
  const sign = TANG_SIGN_BY_DESIGN[design] ?? 'signTangTea';
  const gH = 3.2;

  if (design === 'teahouse') {
    const f2 = gH + 2.75 + 2.65 + spread * 0.25;
    const top = f2 + 1.35;
    return {
      kind: 'tang', design, m, floors: 3, top, roofStrip, wallStrip, sign, bay: null,
      door: { x: hw * 0.35, z: hd - 0.65 },
      bulbAt: { x: 0, y: 2.9, z: hd - 0.22 },
      vols: {
        g: vol(-hw, hw, -hd, hd - 0.65, 0, gH),
        u: vol(-hw, hw, -hd, hd - 0.95, gH, f2),
      },
    };
  }
  if (design === 'pawnshop') {
    const f3 = 3.0 + 2.55 + 2.55 + 2.45 + spread * 0.25;
    const top = f3 + 1.45;
    const sideIn = Math.min(0.45, Math.max(0.18, b.w * 0.06));
    return {
      kind: 'tang', design, m, floors: 4, top, roofStrip, wallStrip: 'creamPlaster', sign, bay: null,
      door: { x: 0, z: hd - 0.5 },
      bulbAt: { x: 0, y: 2.75, z: hd - 0.18 },
      vols: {
        g: vol(-hw + sideIn, hw - sideIn, -hd, hd - 0.5, 0, f3),
      },
    };
  }
  if (design === 'restaurant') {
    const mainTop = gH + 2.75 + 2.65 + spread * 0.2;
    const towerTop = mainTop + 1.95;
    const top = towerTop + 1.45;
    const tx0 = hw - Math.min(3.3, b.w * 0.44);
    return {
      kind: 'tang', design, m, floors: 3, top, roofStrip, wallStrip: 'redPlaster', sign, bay: null,
      door: { x: -hw * 0.32, z: hd - 0.62 },
      bulbAt: { x: -hw * 0.2, y: 2.9, z: hd - 0.2 },
      vols: {
        g: vol(-hw, hw, -hd, hd - 0.62, 0, gH),
        u: vol(-hw, tx0, -hd, hd - 0.62, gH, mainTop),
        tower: vol(tx0, hw, -hd, hd - 0.45, gH, towerTop),
      },
    };
  }
  if (design === 'herbalist') {
    const f1 = 3.1 + 2.65 + spread * 0.25;
    const top = f1 + 1.4;
    return {
      kind: 'tang', design, m, floors: 2, top, roofStrip, wallStrip, sign, bay: null,
      door: { x: 0, z: hd - 0.9 },
      bulbAt: { x: 0, y: 2.8, z: hd - 0.35 },
      vols: {
        g: vol(-hw, hw, -hd, hd - 0.9, 0, 3.1),
        u: vol(-hw, hw, -hd, hd - 0.6, 3.1, f1),
      },
    };
  }
  if (design === 'guildhall') {
    const f2 = 3.25 + 2.75 + 2.7 + spread * 0.22;
    const top = f2 + 1.45;
    const bx = Math.min(2.15, b.w * 0.28);
    return {
      kind: 'tang', design, m, floors: 3, top, roofStrip: 'goldTile', wallStrip: 'redPlaster', sign, bay: null,
      door: { x: 0, z: hd - 0.25 },
      bulbAt: { x: 0, y: 3.0, z: hd - 0.08 },
      vols: {
        main: vol(-hw, hw, -hd, hd - 0.8, 0, f2),
        portico: vol(-bx, bx, hd - 0.8, hd - 0.25, 0, f2 - 0.2),
      },
    };
  }
  const f1 = 3.15 + 2.65 + spread * 0.2;
  const top = f1 + 2.25;
  return {
    kind: 'tang', design: 'noodle', m, floors: 2, top, roofStrip, wallStrip, sign, bay: null,
    door: { x: hw * 0.32, z: hd - 0.6 },
    bulbAt: { x: 0, y: 2.85, z: hd - 0.2 },
    vols: {
      g: vol(-hw, hw, -hd, hd - 0.6, 0, 3.15),
      u: vol(-hw, hw, -hd, hd - 0.6, 3.15, f1),
      rear: vol(-hw + 0.1, hw - 0.1, -hd + 0.1, -hd + Math.min(3.4, b.d * 0.42), f1, f1 + 1.9),
    },
  };
}

/** @param {Building} b @returns {HomeShape} */
function hanbitShape(b) {
  const s = b.seed >>> 0;
  const m = s & 1 ? 1 : -1;
  const [hw, hd] = [b.w / 2, b.d / 2];
  const vol = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ y0, /** @type {number} */ y1) => ({ x0, x1, z0, z1, y0, y1 });
  const list = HANBIT_DESIGNS[/** @type {keyof typeof HANBIT_DESIGNS} */ (b.kind)];
  const design = list[(s >> 1) % list.length];
  const spread = frac((s + 1) * PHI);

  if (b.kind === 'sangga') {
    const floorH = 3.0;
    const floors = design === 'slab' ? 5 : Math.max(4, Math.min(6, Math.round(b.h / floorH)));
    const top = floors * floorH;
    const wallTint = design === 'clinic' ? 0xf2f6f4 : design === 'karaoke' ? 0x3b404c : HANBIT_SANGGA_WALLS[(s >> 3) % HANBIT_SANGGA_WALLS.length];
    const tankColor = HANBIT_TANKS[(s >> 2) % HANBIT_TANKS.length];
    const shopSign = HANBIT_SHOP_BY_DESIGN[design] ?? HANBIT_SHOP_TILES[0];
    const lightColor = HANBIT_SHOP_LIGHTS[design] ?? [1.65, 1.72, 1.85];
    const fz = hd - 0.12;
    const gz = fz - SANGGA_RECESS;
    if (design === 'twin') {
      const splitX = -hw + b.w * 0.5;
      const stepBack = 0.45;
      const fzR = fz - stepBack;
      const floorsR = Math.max(3, floors - 1);
      return {
        kind: 'sangga', design, m, floors, floorH, top, recess: SANGGA_RECESS, shopSign, wallTint, tankColor, lightColor,
        wingSplit: splitX, stepBack,
        door: { x: (splitX + hw - 0.1) * 0.5, z: fzR - SANGGA_RECESS },
        bay: null,
        bulbAt: { x: -hw * 0.35, y: 2.75, z: fz + 0.15 },
        vols: {
          gL: vol(-hw + 0.1, splitX - 0.06, -hd + 0.1, gz, 0, floorH),
          uL: vol(-hw + 0.1, splitX - 0.06, -hd + 0.1, fz, floorH, top),
          gR: vol(splitX + 0.06, hw - 0.1, -hd + 0.1, fzR - SANGGA_RECESS, 0, floorH),
          uR: vol(splitX + 0.06, hw - 0.1, -hd + 0.1, fzR, floorH, floorsR * floorH),
        },
      };
    }
    if (design === 'terrace') {
      /** @type {Record<string, Vol>} */
      const vols = {
        g: vol(-hw + 0.1, hw - 0.1, -hd + 0.1, gz, 0, floorH),
        f1: vol(-hw + 0.1, hw - 0.1, -hd + 0.1, fz, floorH, floorH * 2),
      };
      for (let fl = 2; fl < floors; fl++) {
        const back = Math.min(1.2 * (fl - 1), (b.d - 3.8));
        vols[`f${fl}`] = vol(-hw + 0.1, hw - 0.1, -hd + 0.1, fz - back, fl * floorH, (fl + 1) * floorH);
      }
      return {
        kind: 'sangga', design, m, floors, floorH, top, recess: SANGGA_RECESS, shopSign, wallTint, tankColor, lightColor,
        door: { x: hw * 0.22, z: gz },
        bay: null,
        bulbAt: { x: 0, y: 2.75, z: fz + 0.15 },
        vols,
      };
    }
    return {
      kind: 'sangga', design, m, floors, floorH, top, recess: SANGGA_RECESS, shopSign, wallTint, tankColor, lightColor,
      neonColors: design === 'karaoke' ? [0xff3ea8, 0x38ecff] : undefined,
      door: { x: hw * 0.22, z: gz },
      bay: null,
      bulbAt: { x: 0, y: 2.75, z: fz + 0.15 },
      vols: {
        g: vol(-hw + 0.1, hw - 0.1, -hd + 0.1, gz, 0, floorH),
        u: vol(-hw + 0.1, hw - 0.1, -hd + 0.1, fz, floorH, top),
      },
    };
  }

  const floorH = 2.8;
  const floors = Math.max(3, Math.min(5, Math.round(b.h / floorH)));
  const brickTint = HANBIT_BRICKS[(s >> 3) % HANBIT_BRICKS.length];
  const lightColor = ((s >> 4) & 1) ? [1.55, 1.38, 1.05] : [1.45, 1.56, 1.72];
  if (design === 'court') {
    const top = floors * floorH;
    const coreW = Math.min(2.6, Math.max(2.2, b.w * 0.24));
    const coreD = Math.min(3.2, Math.max(2.6, b.d * 0.28));
    const coreX0 = -coreW * 0.5;
    const coreX1 = coreW * 0.5;
    const coreZ1 = -hd + 0.15 + coreD;
    const cutZ = hd - 0.15 - Math.min(2.2, b.d * 0.22);
    return {
      kind: 'villa', design, m, floors, floorH, top, brickTint, tankColor: 0xe6bc2c, lightColor,
      door: { x: 0, z: coreZ1 },
      bay: { x0: coreX1 + 0.15, x1: hw - 0.45, z: coreZ1 + 0.2 },
      bulbAt: { x: 0, y: floorH - 0.22, z: cutZ - 0.1 },
      vols: {
        core: vol(coreX0, coreX1, -hd + 0.15, coreZ1, 0, floorH),
        uL: vol(-hw + 0.15, coreX0, -hd + 0.15, hd - 0.15, floorH, top),
        uMid: vol(coreX0, coreX1, -hd + 0.15, cutZ, floorH, top),
        uR: vol(coreX1, hw - 0.15, -hd + 0.15, hd - 0.15, floorH, top),
      },
    };
  }
  if (design === 'split') {
    const splitX = -hw + b.w * 0.5;
    const topL = floors * floorH;
    const topR = Math.max(floorH * 2.5, topL - floorH * 0.5);
    const coreW = Math.min(3.3, Math.max(2.6, b.w * 0.28));
    const coreD = Math.min(3.2, Math.max(2.7, b.d * 0.29));
    const coreX0 = -hw + 0.15;
    const coreX1 = coreX0 + coreW;
    const coreZ1 = -hd + 0.15 + coreD;
    return {
      kind: 'villa', design, m, floors, floorH, top: topL, brickTint, tankColor: 0xe6bc2c, lightColor,
      wingSplit: splitX,
      door: { x: (coreX0 + coreX1) / 2, z: coreZ1 },
      bay: { x0: Math.min(coreX1 + 0.25, hw - 3.15), x1: hw - 0.55, z: coreZ1 + 0.2 },
      bulbAt: { x: Math.min(0, -hw * 0.15 + spread * 0.4), y: floorH - 0.22, z: hd - 1.2 },
      vols: {
        core: vol(coreX0, coreX1, -hd + 0.15, coreZ1, 0, floorH),
        uL: vol(-hw + 0.15, splitX, -hd + 0.15, hd - 0.15, floorH, topL),
        uR: vol(splitX, hw - 0.15, -hd + 0.15, hd - 0.15, floorH, topR),
      },
    };
  }
  const top = floors * floorH;
  const coreW = Math.min(3.4, Math.max(2.7, b.w * 0.28));
  const coreD = Math.min(3.3, Math.max(2.8, b.d * 0.3));
  const coreX0 = -hw + 0.15;
  const coreX1 = coreX0 + coreW;
  const coreZ1 = -hd + 0.15 + coreD;
  const bayX0 = coreX1 + 0.25;
  const bayX1 = hw - 0.55;
  return {
    kind: 'villa', design, m, floors, floorH, top, brickTint, tankColor: 0xe6bc2c, lightColor,
    door: { x: (coreX0 + coreX1) / 2, z: coreZ1 },
    bay: { x0: Math.min(bayX0, bayX1 - 2.6), x1: bayX1, z: coreZ1 + 0.2 },
    bulbAt: { x: Math.min(0, -hw * 0.15 + spread * 0.4), y: floorH - 0.22, z: hd - 1.2 },
    vols: {
      core: vol(coreX0, coreX1, -hd + 0.15, coreZ1, 0, floorH),
      u: vol(-hw + 0.15, hw - 0.15, -hd + 0.15, hd - 0.15, floorH, top),
    },
  };
}

/** @param {Building} b @returns {HomeShape} */
function hanamachiShape(b) {
  const s = b.seed >>> 0;
  const m = s & 1 ? 1 : -1;
  const [hw, hd] = [b.w / 2, b.d / 2];
  const vol = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ y0, /** @type {number} */ y1) => ({ x0, x1, z0, z1, y0, y1 });
  const list = HANAMACHI_DESIGNS[/** @type {keyof typeof HANAMACHI_DESIGNS} */ (b.kind)];
  const design = list[(s >> 1) % list.length];
  const spread = frac((s + 1) * PHI);
  const lightColor = HANAMACHI_LIGHTS[`${b.kind}/${design}`] ?? [1.28, 0.8, 0.32];
  const shopSign = HANAMACHI_NORENS[(s >> 3) % HANAMACHI_NORENS.length];

  if (b.kind === 'ochaya') {
    const gH = design === 'long' ? 2.75 : 2.95;
    const uH = design === 'long' ? 2.1 : 2.35;
    const gz = hd - 0.5;
    const uz = hd - 0.15;
    if (design === 'gate') {
      const courtD = Math.min(3.4, Math.max(2.6, b.d * 0.28));
      const hFront = hd - courtD;
      const top = gH + uH + 1.65 + spread * 0.2;
      const gGap = 1.1;
      return {
        kind: 'ochaya', design, m, floors: 2, floorH: gH, top, recess: 0.5, shopSign, lightColor,
        door: { x: -0.35, z: hFront - 0.35 },
        bay: null,
        bulbAt: { x: 0.0, y: 2.35, z: hd - 0.25 },
        vols: {
          wallL: vol(-hw + 0.12, -gGap, hd - 0.38, hd - 0.12, 0, 2.05),
          wallR: vol(gGap, hw - 0.12, hd - 0.38, hd - 0.12, 0, 2.05),
          g: vol(-hw + 0.12, hw - 0.12, -hd + 0.12, hFront - 0.35, 0, gH),
          u: vol(-hw + 0.12, hw - 0.12, -hd + 0.12, hFront, gH, gH + uH),
        },
      };
    }
    if (design === 'tower') {
      const baseRidge = gH + uH + 1.55;
      const tw = Math.min(3.6, b.w * 0.48);
      const td = Math.min(3.4, b.d * 0.34);
      const twTop = gH + uH + 2.35;
      const top = twTop + 1.55 + spread * 0.2;
      return {
        kind: 'ochaya', design, m, floors: 3, floorH: gH, top, recess: 0.5, shopSign, lightColor,
        door: { x: hw * 0.34, z: gz },
        bay: null,
        bulbAt: { x: hw * 0.34 - 0.9, y: 2.3, z: hd - 0.18 },
        vols: {
          g: vol(-hw + 0.12, hw - 0.12, -hd + 0.12, gz, 0, gH),
          u: vol(-hw + 0.12, hw - 0.12, -hd + 0.12, uz, gH, gH + uH),
          lookout: vol(-tw * 0.5, tw * 0.5, uz - td - 0.65, uz - 0.65, baseRidge - 0.85, twTop),
        },
      };
    }
    const top = design === 'long' ? gH + uH + 1.32 + spread * 0.16 : gH + uH + 1.65 + spread * 0.25;
    return {
      kind: 'ochaya', design, m, floors: 2, floorH: gH, top, recess: 0.5, shopSign, lightColor,
      door: { x: design === 'long' ? -hw * 0.36 : hw * 0.34, z: gz },
      bay: null,
      bulbAt: { x: design === 'long' ? 0 : hw * 0.34 - 0.9, y: 2.3, z: hd - 0.18 },
      vols: {
        g: vol(-hw + 0.12, hw - 0.12, -hd + 0.12, gz, 0, gH),
        u: vol(-hw + 0.12, hw - 0.12, -hd + 0.12, uz, gH, gH + uH),
      },
    };
  }

  if (b.kind === 'kura') {
    const wallTop = 5.55 + spread * 0.2;
    const top = wallTop + 2.35;
    if (design === 'pair') {
      const gap = 0.28;
      return {
        kind: 'kura', design, m, floors: 2, floorH: 2.75, top: top + 0.15, shopSign, lightColor,
        door: { x: -hw * 0.5, z: hd - 0.32 },
        bay: null,
        bulbAt: { x: 0, y: 2.35, z: hd - 0.12 },
        vols: {
          left: vol(-hw + 0.18, -gap * 0.5, -hd + 0.2, hd - 0.32, 0, wallTop),
          right: vol(gap * 0.5, hw - 0.18, -hd + 0.2, hd - 0.32, 0, wallTop),
        },
      };
    }
    if (design === 'well') {
      const kx1 = hw - Math.min(2.5, b.w * 0.36);
      return {
        kind: 'kura', design, m, floors: 2, floorH: 2.75, top, shopSign, lightColor,
        door: { x: (-hw + 0.18 + kx1) * 0.5, z: hd - 0.32 },
        bay: null,
        bulbAt: { x: kx1 + (hw - kx1) * 0.5, y: 2.15, z: 0.2 },
        vols: {
          main: vol(-hw + 0.18, kx1, -hd + 0.2, hd - 0.32, 0, wallTop),
        },
      };
    }
    return {
      kind: 'kura', design, m, floors: 2, floorH: 2.75, top, shopSign, lightColor,
      door: { x: 0, z: hd - 0.32 },
      bay: null,
      bulbAt: { x: 0, y: 2.35, z: hd - 0.15 },
      vols: {
        main: vol(-hw + 0.2, hw - 0.2, -hd + 0.2, hd - 0.32, 0, wallTop),
      },
    };
  }

  const wallTop = 6.2 + spread * 0.3;
  const top = wallTop + 2.85;
  if (design === 'yard') {
    const bayH = 3.9;
    const bayW = Math.min(5.0, Math.max(4.4, b.w * 0.3));
    const bx0 = -bayW * 0.5;
    const bx1 = bayW * 0.5;
    const bayDepth = Math.min(6.4, Math.max(5.2, b.d * 0.55));
    const bz = hd - 0.35 - bayDepth;
    return {
      kind: 'sakagura', design, m, floors: 2, floorH: 3.1, top, shopSign, lightColor,
      door: { x: 0, z: bz },
      bay: { x0: bx0, x1: bx1, z: bz },
      bulbAt: { x: 0, y: bayH - 0.25, z: hd - 0.15 },
      vols: {
        left: vol(-hw + 0.3, bx0, -hd + 0.3, hd - 0.35, 0, bayH),
        right: vol(bx1, hw - 0.3, -hd + 0.3, hd - 0.35, 0, bayH),
        back: vol(bx0, bx1, -hd + 0.3, bz, 0, bayH),
        upper: vol(-hw + 0.3, hw - 0.3, -hd + 0.3, hd - 0.35, bayH, wallTop),
      },
    };
  }
  return {
    kind: 'sakagura', design, m, floors: 2, floorH: 3.1, top, shopSign, lightColor,
    door: { x: design === 'store' ? 0 : -hw * 0.18, z: hd - 0.35 },
    bay: null,
    bulbAt: { x: design === 'store' ? 0 : -hw * 0.18, y: 3.3, z: hd - 0.05 },
    vols: {
      main: vol(-hw + 0.3, hw - 0.3, -hd + 0.3, hd - 0.35, 0, wallTop),
    },
  };
}

/** @param {Building} b @returns {HomeShape} */
export function homeShape(b) {
  if (HANAMACHI_SET.has(b.kind)) return hanamachiShape(b);
  if (HANBIT_SET.has(b.kind)) return hanbitShape(b);
  if (TANG_SET.has(b.kind)) return tangShape(b);
  if (TALA_SET.has(b.kind)) return talaShape(b);
  const s = b.seed >>> 0;
  const m = s & 1 ? 1 : -1;
  const [hw, hd] = [b.w / 2, b.d / 2];
  const pick = (/** @type {string[]} */ list) => list[(s >> 1) % list.length];
  const vol = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ y0, /** @type {number} */ y1) => ({ x0, x1, z0, z1, y0, y1 });
  const E = L1 + FLOOR;

  if (b.kind === 'house') {
    if (s % 10 < 3) {
      const design = pick(['irimoya', 'wing']);
      if (design === 'irimoya') {
        return { kind: b.kind, design, m, floors: 1, top: 3.1 + (hd - 0.5) * 0.56, door: { x: hw * 0.45, z: hd - 0.3 }, bay: null,
          vols: { g: vol(-hw, hw, -hd, hd - 1.2, 0, 3.1), porch: vol(hw * 0.45 - 1.05, hw * 0.45 + 1.05, hd - 1.2, hd - 0.3, 0, 2.7) } };
      }
      const x = -hw + b.w * 0.42;
      return { kind: b.kind, design, m, floors: 1, top: 5.4, door: { x: x + 0.85, z: hd - 2.2 }, bay: { x0: hw - 2.7, x1: hw, z: hd - 2.2 },
        vols: { wing: vol(-hw, x, -hd, hd, 0, 3.1), g: vol(x, hw, -hd, hd - 2.2, 0, 3.1) } };
    }
    const design = pick(['skirt', 'cross', 'overhang', 'salt']);
    if (design === 'skirt') {
      return { kind: b.kind, design, m, floors: 2, top: E + 1.9, door: { x: hw - 1.6, z: hd - 1.25 }, bay: null,
        vols: { g: vol(-hw, hw - 2.9, -hd, hd, 0, L1), porch: vol(hw - 2.9, hw, -hd, hd - 1.25, 0, L1), u: vol(-hw, hw - 1.7, -hd, hd - 1.9, L1, E) } };
    }
    if (design === 'cross') {
      const x = -hw + b.w * 0.45;
      return { kind: b.kind, design, m, floors: 2, top: E + 2, door: { x: x + 1.0, z: hd - 1.6 }, bay: b.w > 9.2 ? { x0: hw - 2.6, x1: hw, z: hd - 1.6 } : null,
        vols: { wing: vol(-hw, x, -hd, hd, 0, E), g: vol(x, hw, -hd, hd - 1.6, 0, E) } };
    }
    if (design === 'overhang') {
      const x = hw - 2.9;
      return { kind: b.kind, design, m, floors: 2, top: E + 1.25, door: { x: x - 0.75, z: hd - 0.85 }, bay: { x0: x, x1: hw, z: hd - 3.2 },
        vols: { g: vol(-hw, x, -hd, hd - 0.85, 0, L1), back: vol(x, hw, -hd, hd - 3.2, 0, L1), u: vol(-hw, x, -hd, hd, L1 - 0.2, E + 0.4), side: vol(x, hw, -hd, hd - 1.35, L1 - 0.2, E - 0.2) } };
    }
    return { kind: b.kind, design, m, floors: 2, top: 7.3, door: { x: hw - 1.5, z: hd - 0.95 }, bay: null,
      vols: { g: vol(-hw, hw, -hd, hd - 0.95, 0, L1 + 0.1), dormer: vol(-hw * 0.62, hw * 0.3, -hd + b.d * 0.3, hd - 2.3, L1 + 0.1, 5.75) } };
  }

  if (b.kind === 'townhouse') {
    const floors = s % 5 < 3 ? 3 : 2;
    const top = L1 + FLOOR * (floors - 1);
    const design = pick(['cut', 'split', 'gable', 'black']);
    const x = hw - 2.55;
    if (design === 'split') {
      const at = -hw + Math.max(b.w * 0.5, b.w - 2.7);
      return { kind: b.kind, design, m, floors, top: top + 0.7, door: { x: at - 0.75, z: hd - 0.7 }, bay: { x0: at, x1: hw, z: hd - 3 },
        vols: { g: vol(-hw, at, -hd, hd - 0.7, 0, L1), back: vol(at, hw, -hd, hd - 3, 0, L1), u: vol(-hw, at, -hd, hd, L1 - 0.2, top), side: vol(at, hw, -hd, hd - 0.35, L1 - 0.2, Math.max(L1 + 0.4, top - FLOOR)) } };
    }
    if (design === 'gable') {
      return { kind: b.kind, design, m, floors, top: top + hw * 0.62, door: { x: hw - 1.0, z: hd - 0.9 }, bay: null,
        vols: { g: vol(-hw, hw - 1.9, -hd, hd, 0, L1), porch: vol(hw - 1.9, hw, -hd, hd - 0.9, 0, L1), u: vol(-hw, hw, -hd, hd - 1.15, L1, top) } };
    }
    return { kind: b.kind, design, m, floors, top: design === 'cut' ? top + 0.5 : top + 0.9, door: { x: x - 0.7, z: hd - 0.9 }, bay: { x0: x, x1: hw, z: hd - 3.2 },
      vols: { g: vol(-hw, x, -hd, hd - 0.9, 0, L1), back: vol(x, hw, -hd, hd - 3.2, 0, L1), u: vol(-hw, hw, -hd, hd, L1 - 0.2, design === 'cut' ? top - FLOOR + 0.35 : top) } };
  }

  if (b.kind === 'machiya') {
    const design = pick(['classic', 'udatsu', 'tsuma', 'kura']);
    const eave = L1 + 1.95;
    if (design === 'kura') {
      const x = -hw + b.w * 0.56;
      return { kind: b.kind, design, m, floors: 2, top: 6.9, door: { x: x - 0.85, z: hd - 0.25 }, bay: null,
        vols: { g: vol(-hw, x, -hd, hd, 0, L1), u: vol(-hw, x, -hd, hd - 1.1, L1, eave), kura: vol(x + 0.15, hw, -hd, hd - 1.3, 0, 5.3) } };
    }
    return { kind: b.kind, design, m, floors: 2, top: design === 'tsuma' ? eave + hw * 0.5 : eave + 1.9, door: { x: hw - 1.0, z: hd - 0.25 }, bay: null,
      vols: { g: vol(-hw, hw, -hd, hd, 0, L1), u: vol(-hw, hw, -hd, hd - 1.1, L1, eave) } };
  }

  if (b.kind === 'walkup') {
    const floors = Math.max(2, Math.round(b.h / FLAT_FLOOR));
    const h = GROUND + floors * FLAT_FLOOR;
    const design = pick(floors > 2 ? ['gallery', 'core', 'step', 'towers'] : ['gallery', 'core', 'gallery', 'towers']);
    if (design === 'core') {
      return { kind: b.kind, design, m, floors, top: h + 0.5, door: { x: 0, z: hd - 2.2 }, bay: null,
        vols: { left: vol(-hw, -1.5, -hd, hd - 1.3, 0, h), right: vol(1.5, hw, -hd, hd - 1.3, 0, h), core: vol(-1.5, 1.5, -hd, hd - 2.2, 0, h + 0.9) } };
    }
    if (design === 'towers') {
      return { kind: b.kind, design, m, floors, top: h + 0.5, door: { x: -hw * 0.38, z: hd - 0.4 }, bay: null,
        vols: { g: vol(-hw, hw, -hd, hd - 1.3, 0, h), stair: vol(-hw * 0.38 - 1.25, -hw * 0.38 + 1.25, hd - 1.3, hd - 0.4, 0, h + 0.8) } };
    }
    const low = design === 'step' ? b.w * 0.36 : 0;
    /** @type {Record<string, Vol>} */
    const vols = { stairs: vol(-hw, -hw + 2.7, -hd, hd - 2.7, 0, h), g: vol(-hw + 2.7, hw - low, -hd, hd - 1.35, 0, h) };
    if (low) vols.low = vol(hw - low, hw, -hd, hd - 1.35, 0, h - FLAT_FLOOR);
    return { kind: b.kind, design, m, floors, top: h + 0.5, door: { x: -hw + 3.6, z: hd - 1.35 }, bay: null, vols };
  }

  const floors = Math.max(2, Math.round(b.h / FLAT_FLOOR));
  const h = GROUND + floors * FLAT_FLOOR;
  const design = pick(floors > 2 ? ['slab', 'step', 'rhythm', 'corner'] : ['slab', 'rhythm']);
  const tw = Math.min(1.7, b.w * 0.16);
  const tx = design === 'corner' ? -hw + tw + 0.3 : -hw * (b.w > 20 ? 0.24 : 0.42);
  const low = design === 'step' ? Math.max(3, b.w * 0.3) : 0;
  /** @type {Record<string, Vol>} */
  const vols = { g: vol(-hw, hw - low, -hd, hd - 1.3, 0, h), tower: vol(tx - tw, tx + tw, hd - 1.3, hd - 0.1, 0, h + 2.1) };
  if (low) vols.low = vol(hw - low, hw, -hd, hd - 1.3, 0, h - FLAT_FLOOR * (floors > 4 ? 2 : 1));
  return { kind: b.kind === 'block' ? 'apartment' : b.kind, design, m, floors, top: h + 0.5, door: { x: tx, z: hd - 0.1 }, bay: null, vols };
}
