/**
 * Pure specs and deterministic selection for Kuroshio city ground floors (0 to 4.2 m).
 * No three.js, no DOM: consumed by `props.js`, `textures.js`, tests, and the viewer.
 */

export const BASE_HEIGHT = 4.2;
export const PLINTH_HEIGHT = 0.5;
export const PLINTH_OUT = 0.12;
export const LEDGE_OUT = 0.25;
export const LEDGE_HEIGHT = 0.22;
export const SLAB_SHADE = 0.75;
export const MAX_BASE_PROP_OUT = 0.35;
export const MAX_FRONT_OUT = 0.58;
export const SHOPFRONT_TILES = 16;

/** @typedef {'konbini' | 'ramen' | 'arcade' | 'pachinko' | 'bank' | 'lobby' | 'carpark' | 'izakaya' | 'showroom' | 'pharmacy' | 'shutter' | 'gate'} GroundFrontKind */
/** @typedef {'door' | 'louvre' | 'shutter' | 'meters' | 'poster' | 'barred' | 'bikes' | 'airunit' | 'crates'} BasePropKind */

/** @type {GroundFrontKind[]} */
export const NEW_FRONT_KINDS = [
  'konbini',
  'ramen',
  'arcade',
  'pachinko',
  'bank',
  'lobby',
  'carpark',
  'izakaya',
  'showroom',
  'pharmacy',
];

/** @type {GroundFrontKind[]} */
export const GROUND_FRONT_KINDS = [...NEW_FRONT_KINDS, 'shutter', 'gate'];

/** @type {BasePropKind[]} */
export const BASE_PROP_KINDS = [
  'door',
  'louvre',
  'shutter',
  'meters',
  'poster',
  'barred',
  'bikes',
  'airunit',
  'crates',
];

/**
 * Per-front recess depth (0.55 to 1.2 m), tile index in the 16-row `shopfrontAtlas(true)`,
 * awning tint, blade tint, and whether a sign/canopy matches the front.
 * @type {Record<GroundFrontKind, { depth: number, tile: number, awning: number, blade: number, signRow: number }>}
 */
export const FRONT_SPECS = {
  konbini: { depth: 0.7, tile: 4, awning: 0x1aa04a, blade: 0x2a6ad8, signRow: 2 },
  ramen: { depth: 0.8, tile: 5, awning: 0xc0281e, blade: 0xd83220, signRow: 0 },
  arcade: { depth: 0.95, tile: 6, awning: 0x262042, blade: 0xff2fa6, signRow: 3 },
  pachinko: { depth: 1.0, tile: 7, awning: 0xc89a24, blade: 0xffd23a, signRow: 7 },
  bank: { depth: 0.9, tile: 8, awning: 0x5c6066, blade: 0x3b4d63, signRow: 3 },
  lobby: { depth: 1.15, tile: 9, awning: 0x34383e, blade: 0x8a7250, signRow: 4 },
  carpark: { depth: 1.2, tile: 10, awning: 0x1d4fa6, blade: 0x1d4fa6, signRow: 8 },
  izakaya: { depth: 0.85, tile: 11, awning: 0x5a2e1c, blade: 0xc42e20, signRow: 1 },
  showroom: { depth: 1.2, tile: 12, awning: 0xd8dce0, blade: 0x2f5a8a, signRow: 5 },
  pharmacy: { depth: 0.65, tile: 13, awning: 0x1d7a3a, blade: 0x28b85a, signRow: 2 },
  shutter: { depth: 0.55, tile: 3, awning: 0x484c52, blade: 0x484c52, signRow: 5 },
  gate: { depth: 0.65, tile: 14, awning: 0x44484e, blade: 0x44484e, signRow: 8 },
};

/**
 * Place weights summing to 100, each keeping shutter at 10 (1 in 10 shut).
 * @type {Record<'downtown' | 'midtown' | 'elsewhere', [GroundFrontKind, number][]>}
 */
export const FRONT_WEIGHTS = {
  downtown: [
    ['lobby', 26],
    ['bank', 18],
    ['showroom', 16],
    ['carpark', 16],
    ['konbini', 14],
    ['shutter', 10],
  ],
  midtown: [
    ['izakaya', 22],
    ['ramen', 20],
    ['arcade', 18],
    ['pachinko', 14],
    ['pharmacy', 16],
    ['shutter', 10],
  ],
  elsewhere: [
    ['konbini', 35],
    ['pharmacy', 30],
    ['gate', 25],
    ['shutter', 10],
  ],
};

/** Deterministic 32-bit mix. @param {number} n */
export function mixSeed(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** @param {string | null | undefined} style @returns {'downtown' | 'midtown' | 'elsewhere'} */
export function frontPlaceBucket(style) {
  if (style === 'downtown') return 'downtown';
  if (style === 'midtown' || style === 'ryumon' || style === 'hanbit' || style === 'hanamachi' || style === 'tala') return 'midtown';
  return 'elsewhere';
}

/**
 * Selects a front kind deterministically for a building face and district style.
 * @param {number} seed @param {string | null | undefined} style @param {number} [faceIndex]
 * @returns {GroundFrontKind}
 */
export function selectGroundFront(seed, style, faceIndex = 0) {
  const bucket = frontPlaceBucket(style);
  const table = FRONT_WEIGHTS[bucket];
  const r = mixSeed((seed | 0) + Math.imul(faceIndex | 0, 7919)) % 100;
  let acc = 0;
  for (const [kind, weight] of table) {
    acc += weight;
    if (r < acc) return kind;
  }
  return table[0][0];
}

/**
 * UV rectangle for tile `k` inside the vertically stacked 16-row `shopfrontAtlas(true)`.
 * @param {number} tile @param {number} u0 @param {number} u1
 */
export function extendedShopfrontUv(tile, u0, u1) {
  const t = Math.max(0, Math.min(SHOPFRONT_TILES - 1, tile | 0));
  const v0 = (SHOPFRONT_TILES - 1 - t) / SHOPFRONT_TILES + 0.001;
  const v1 = (SHOPFRONT_TILES - t) / SHOPFRONT_TILES - 0.001;
  return [u0, v0, u1, v1];
}

/**
 * Deterministic slots every 4 to 6 m along one non-front wall segment of length `len`.
 * @param {number} len @param {number} seed @param {number} edgeIndex @param {number} maxCount
 * @returns {{ u: number, kind: BasePropKind, width: number, depth: number }[]}
 */
export function planBaseProps(len, seed, edgeIndex, maxCount) {
  if (len < 3.6 || maxCount <= 0) return [];
  /** @type {{ u: number, kind: BasePropKind, width: number, depth: number }[]} */
  const out = [];
  let h = mixSeed((seed | 0) ^ Math.imul(edgeIndex + 1, 2654435761));
  const next = () => {
    h = mixSeed(h + 0x6d2b79f5);
    return h / 4294967296;
  };
  let pos = 2.0 + next() * 1.4;
  while (pos < len - 1.6 && out.length < maxCount) {
    const kind = BASE_PROP_KINDS[Math.floor(next() * BASE_PROP_KINDS.length)];
    const width = kind === 'shutter' ? 3.0 : kind === 'louvre' ? 2.0 : kind === 'bikes' ? 2.2 : kind === 'meters' ? 1.4 : kind === 'crates' ? 1.5 : 1.1;
    const depth = kind === 'airunit' ? 0.34 : kind === 'bikes' ? 0.34 : kind === 'crates' ? 0.34 : kind === 'meters' ? 0.28 : kind === 'door' ? 0.2 : 0.16;
    if (pos - width * 0.5 >= 0.45 && pos + width * 0.5 <= len - 0.45) {
      out.push({ u: pos, kind, width, depth: Math.min(MAX_BASE_PROP_OUT, depth) });
    }
    pos += 4.0 + next() * 2.0;
  }
  return out;
}
