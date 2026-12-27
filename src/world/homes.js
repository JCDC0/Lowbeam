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
 *   roofStrip?: 'greenTile' | 'goldTile', wallStrip?: 'redPlaster' | 'creamPlaster' }} HomeShape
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

const TALA_SET = new Set(TALA_KINDS);
const KINDS = new Set(['house', 'townhouse', 'machiya', 'walkup', 'apartment', ...TALA_KINDS, ...RYUMON_KINDS]);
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
  const pillars = isTangHome(b);
  return Object.values(vols).map((v) => {
    // Before a Chinatown house stand its pillars, up to the edge of its lot.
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
export function homeShape(b) {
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
