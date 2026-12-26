/**
 * The bodies of what people live in: houses, townhouses, machiya, walk-ups and apartment houses. Pure: which design a lot has, the volumes it is
 * made of, where its door is and where its car stands, so that what is drawn (`build-homes.js`), what is solid (`buildings.js`) and the plot round
 * it (`plots.js`) agree. All in the lot's own frame, x along the street, z toward it, y from its floor, before `m` mirrors x. The ground at the
 * front lies `GROUND` over y 0. A lot whose height was set to its `top` still has the same shape.
 */

/** @typedef {import('./scatter.js').Building} Building */
/** @typedef {{ x0: number, x1: number, z0: number, z1: number, y0: number, y1: number }} Vol */
/**
 * @typedef {{ kind: string, design: string, m: 1 | -1, vols: Record<string, Vol>, door: { x: number, z: number }, bay: { x0: number, x1: number, z: number } | null,
 *   floors: number, top: number }} HomeShape `bay` is the open place under the house or beside it where a car stands, `z` its back wall
 */

export const GROUND = 0.3;
/** The upper floor's level and the height of a floor. */
export const L1 = 3.05;
export const FLOOR = 2.6;
/** The floors of walk-ups and apartment houses. */
export const FLAT_FLOOR = 3;

const KINDS = new Set(['house', 'townhouse', 'machiya', 'walkup', 'apartment']);
/** A block this small is an apartment house too. */
const SMALL = { w: 14.1, d: 12.1, h: 18.9 };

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
  return Object.values(vols).map((v) => {
    const [u, w] = [(m * (v.x0 + v.x1)) / 2, (v.z0 + v.z1) / 2];
    return { x: b.x + u * c + w * s, z: b.z - u * s + w * c, hx: (v.x1 - v.x0) / 2, hz: (v.z1 - v.z0) / 2, yaw: b.yaw, y0: b.y + (v.y0 || -(b.plinth || 0)), y1: b.y + v.y1 };
  });
}

/** @param {Building} b @returns {HomeShape} */
export function homeShape(b) {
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
