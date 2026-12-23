/**
 * Kuroshio's Blacklist: eight named racers ranked from 8 up to 1, their saved progress,
 * eligibility checks, and map badge position. Pure except for the `store` helpers at the
 * bottom, matching `src/vehicles/upgrades.js`.
 */

import { store } from '../core/store.js';

/**
 * @typedef {{
 *   id: string,
 *   rank: number,
 *   name: string,
 *   jp: string,
 *   kind: string,
 *   car: string,
 *   road: string,
 *   place: string,
 *   pace: number,
 *   wins: number,
 *   bounty: number,
 *   prize: number,
 *   paint: number,
 * }} BlacklistEntry
 * @typedef {{ beaten: string[] }} BlacklistState
 * @typedef {{ wins: number, bounty: number }} BlacklistTotals
 * @typedef {{ kind: 'blacklist', rank: number, name: string, place: string, road: string, x: number, z: number, brand: string }} BlacklistBadge
 */

/** How close the player must be to a rival's road for them to appear, meters. */
export const BOSS_ROAD_RANGE = 200;
/** Spawn distance ahead of the player on the rival's road, meters. */
export const BOSS_SPAWN_MIN = 200;
/** Past the fog of a clear night (420 m), so one comes on a straight expressway too. */
export const BOSS_SPAWN_MAX = 460;
/** Share of a boss's full duel pace used while cruising before a challenge. */
export const BOSS_CRUISE_SCALE = 0.5;
/** Closing speed (m/s) of a hit by the player that puts a boss out: a real takedown, not a tap from behind. */
export const BOSS_WRECK_HIT = 26;
/** Distance and duration after which an unchallenged boss is removed out of sight. */
export const BOSS_DESPAWN_DIST = 600;
export const BOSS_DESPAWN_TIME = 10;

/** The eight Blacklist rivals, ordered from rank 8 up to rank 1. @type {readonly BlacklistEntry[]} */
export const BLACKLIST = [
  {
    id: 'bl-8',
    rank: 8,
    name: 'RENJI "SPARK" MORI',
    jp: '森 蓮司',
    kind: 'rv-kei',
    car: 'HOSHI KEI-S',
    road: 'hama',
    place: 'HAMA COAST ROAD',
    pace: 0.96,
    wins: 0,
    bounty: 0,
    prize: 25000,
    paint: 0xf2d23a,
  },
  {
    id: 'bl-7',
    rank: 7,
    name: 'AOI TACHIBANA',
    jp: '橘 葵',
    kind: 'rv-hothatch',
    car: 'KAGERO HOT-GT',
    road: 'tani',
    place: 'TANI VALLEY ROAD',
    pace: 0.99,
    wins: 1,
    bounty: 20000,
    prize: 40000,
    paint: 0x1f9a6a,
  },
  {
    id: 'bl-6',
    rank: 6,
    name: '"DOZER" KUMA',
    jp: '熊',
    kind: 'rv-rampart',
    car: 'RAMPART 440',
    road: 'minato',
    place: 'MINATO-DORI',
    pace: 1.02,
    wins: 2,
    bounty: 60000,
    prize: 60000,
    paint: 0xd1520f,
  },
  {
    id: 'bl-5',
    rank: 5,
    name: 'SHIORI HAYASE',
    jp: '早瀬 栞',
    kind: 'rv-boxer',
    car: 'KAGERO LANCER-X',
    road: 'kuro',
    place: 'TOUGE PASS',
    pace: 1.05,
    wins: 4,
    bounty: 120000,
    prize: 80000,
    paint: 0x2f6fd0,
  },
  {
    id: 'bl-4',
    rank: 4,
    name: 'THE TWINS: KAI',
    jp: '双子 海',
    kind: 'rv-v8drift',
    car: 'HALDEN DRIFTER',
    road: 'unkai',
    place: 'UNKAI SKYLINE',
    pace: 1.08,
    wins: 6,
    bounty: 200000,
    prize: 110000,
    paint: 0x6a2fa8,
  },
  {
    id: 'bl-3',
    rank: 3,
    name: 'THE TWINS: RIKU',
    jp: '双子 陸',
    kind: 'rv-vip',
    car: 'KAGERO ARISTO VIP',
    road: 'misaki',
    place: 'MISAKI CAPE ROAD',
    pace: 1.11,
    wins: 8,
    bounty: 320000,
    prize: 140000,
    paint: 0xc23a2a,
  },
  {
    id: 'bl-2',
    rank: 2,
    name: '"GHOST" SAEKI',
    jp: '佐伯',
    kind: 'rv-hikari',
    car: 'HIKARI 300ZR',
    road: 'c1-r',
    place: 'KUROSHIO EXPRESSWAY',
    pace: 1.14,
    wins: 11,
    bounty: 480000,
    prize: 200000,
    paint: 0xb8bcc2,
  },
  {
    id: 'bl-1',
    rank: 1,
    name: 'KUROSHIO NO ONI',
    jp: '黒潮の鬼',
    kind: 'rv-wedge',
    car: 'TSURUGI WEDGE',
    road: 'c1-f',
    place: 'KUROSHIO EXPRESSWAY',
    pace: 1.18,
    wins: 15,
    bounty: 700000,
    prize: 500000,
    paint: 0x111317,
  },
];

const BY_ID = new Map(BLACKLIST.map((r) => [r.id, r]));
const BY_RANK = new Map(BLACKLIST.map((r) => [r.rank, r]));

/** @param {string} id */
export function blacklistById(id) {
  return BY_ID.get(id) ?? null;
}

/** @param {number} rank */
export function blacklistByRank(rank) {
  return BY_RANK.get(rank) ?? null;
}

/**
 * Cleans saved blacklist progress: drops non-arrays, unknown ids, non-strings and duplicates.
 * @param {unknown} raw
 * @returns {BlacklistState}
 */
export function cleanBlacklist(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { beaten: [] };
  const list = /** @type {{ beaten?: unknown }} */ (raw).beaten;
  if (!Array.isArray(list)) return { beaten: [] };
  /** @type {Set<string>} */
  const seen = new Set();
  for (const item of list) {
    if (typeof item === 'string' && BY_ID.has(item)) seen.add(item);
  }
  return { beaten: BLACKLIST.filter((r) => seen.has(r.id)).map((r) => r.id) };
}

/** Reads and cleans the saved blacklist state from `store` key `blacklist`. @returns {BlacklistState} */
export function savedBlacklist() {
  return cleanBlacklist(store.get('blacklist', { beaten: [] }));
}

/** Cleans and saves blacklist state to `store` key `blacklist`. @param {unknown} state @returns {BlacklistState} */
export function saveBlacklist(state) {
  const clean = cleanBlacklist(state);
  store.set('blacklist', clean);
  return clean;
}

/**
 * Computes total wins (sum of `duelWins` plus `raceWins`) and banked bounty (`rapSheet.bounty`).
 * @param {unknown} duelWins
 * @param {unknown} raceWins
 * @param {unknown} rapSheet
 * @returns {BlacklistTotals}
 */
export function totalsOf(duelWins, raceWins, rapSheet) {
  let duels = 0;
  if (duelWins && typeof duelWins === 'object' && !Array.isArray(duelWins)) {
    for (const v of Object.values(duelWins)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) duels += Math.floor(v);
    }
  }
  const races = typeof raceWins === 'number' && Number.isFinite(raceWins) && raceWins > 0 ? Math.floor(raceWins) : 0;
  const rawBounty = rapSheet && typeof rapSheet === 'object' && !Array.isArray(rapSheet)
    ? /** @type {{ bounty?: unknown }} */ (rapSheet).bounty
    : 0;
  const bounty = typeof rawBounty === 'number' && Number.isFinite(rawBounty) && rawBounty > 0 ? rawBounty : 0;
  return { wins: duels + races, bounty };
}

/** Reads current duel wins, race wins and banked bounty from `store`. @returns {BlacklistTotals} */
export function blacklistTotals() {
  return totalsOf(store.get('duelWins', {}), store.get('raceWins', 0), store.get('rapSheet', null));
}

/**
 * Whether the rival with `id` has been beaten in `state`.
 * @param {BlacklistState} state @param {string} id
 */
export function hasBeaten(state, id) {
  return cleanBlacklist(state).beaten.includes(id);
}

/**
 * Returns the lowest-ranked (highest rank number, 8 down to 1) rival not yet beaten, or null if all are beaten.
 * @param {BlacklistState} state
 * @returns {BlacklistEntry | null}
 */
export function nextRival(state) {
  const beaten = new Set(cleanBlacklist(state).beaten);
  for (const r of BLACKLIST) {
    if (!beaten.has(r.id)) return r;
  }
  return null;
}

/**
 * Whether `totals` meets the wins and bounty needs of `rival`.
 * @param {BlacklistEntry | null | undefined} rival
 * @param {BlacklistTotals | null | undefined} totals
 */
export function ready(rival, totals) {
  if (!rival || !totals) return false;
  return totals.wins >= rival.wins && totals.bounty >= rival.bounty;
}

/**
 * Describes what is still needed to challenge `rival`, e.g. `2 MORE WINS, ¥40,000 MORE BOUNTY`.
 * Returns an empty string when ready or when `rival` is null.
 * @param {BlacklistEntry | null | undefined} rival
 * @param {BlacklistTotals | null | undefined} totals
 * @returns {string}
 */
export function lacks(rival, totals) {
  if (!rival) return '';
  const wins = totals?.wins ?? 0;
  const bounty = totals?.bounty ?? 0;
  /** @type {string[]} */
  const parts = [];
  const needWins = Math.max(0, Math.ceil(rival.wins - wins));
  if (needWins > 0) parts.push(`${needWins} MORE ${needWins === 1 ? 'WIN' : 'WINS'}`);
  const needBounty = Math.max(0, Math.ceil(rival.bounty - bounty));
  if (needBounty > 0) parts.push(`¥${needBounty.toLocaleString('en-US')} MORE BOUNTY`);
  return parts.join(', ');
}

/**
 * Marks a rival as beaten once and returns the prize to pay (0 if already beaten or invalid).
 * @param {BlacklistState} state
 * @param {BlacklistEntry | null | undefined} rival
 * @returns {{ state: BlacklistState, paid: number, first: boolean }}
 */
export function awardBossWin(state, rival) {
  const clean = cleanBlacklist(state);
  if (!rival || !BY_ID.has(rival.id) || clean.beaten.includes(rival.id)) {
    return { state: clean, paid: 0, first: false };
  }
  return {
    state: cleanBlacklist({ beaten: [...clean.beaten, rival.id] }),
    paid: rival.prize,
    first: true,
  };
}

/**
 * Returns the amber round badge for the next ready rival at the middle of their road, or null.
 * @param {BlacklistState} state
 * @param {BlacklistTotals} totals
 * @param {{ get: (id: string) => { path: { length: number, sample: (s: number) => { x: number, z: number } } } | undefined } | null | undefined} byId
 * @returns {BlacklistBadge | null}
 */
export function blacklistBadge(state, totals, byId) {
  const rival = nextRival(state);
  if (!rival || !ready(rival, totals)) return null;
  const road = byId?.get(rival.road);
  if (!road) return null;
  const q = road.path.sample(road.path.length * 0.5);
  return {
    kind: 'blacklist',
    rank: rival.rank,
    name: `#${rival.rank} ${rival.name}`,
    place: rival.place,
    road: rival.road,
    x: q.x,
    z: q.z,
    brand: String(rival.rank),
  };
}
