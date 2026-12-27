/**
 * Undercover cars waiting dark in roadside lay-bys: spot selection, spawn/removal ranges,
 * speeding/duel/ram detection, reaction delay and cooldown reuse. Pure: no three.js, no DOM.
 */

export const UNDERCOVER = { cars: 5, watch: 60, over: 1.3, react: 0.9, range: 700, again: 180 };
export const UNDERCOVER_KIND = 'police-fast';

const SAME_ROAD_GAP = 1500;
const REUSE_DIST = 1500;
const SPAWN_CLEAR_DIST = 250;
const REMOVE_MARGIN = 200;

/**
 * @typedef {{ id: string, x: number, y: number, z: number, yaw: number, road: string, s: number, side: 1 | -1 }} LaybySpot
 * @typedef {{
 *   player: { x: number, y?: number, z: number, speed: number, vx?: number, vz?: number },
 *   limit?: number,
 *   duel?: boolean,
 *   pursuit?: boolean,
 *   clear?: ((spot: LaybySpot, player: { x: number, y?: number, z: number }) => boolean) | null,
 *   rammed?: Iterable<string> | null,
 * }} UndercoverScene
 * @typedef {{
 *   type: 'spawn' | 'despawn' | 'launch',
 *   spot: LaybySpot,
 *   pursuit?: boolean,
 *   rammed?: boolean,
 *   startPursuit?: boolean,
 *   clockedKmh?: number,
 *   banner?: { text: string, sub: string, tone: 'police' } | null,
 * }} UndercoverOrder
 * @typedef {{
 *   spot: LaybySpot,
 *   active: boolean,
 *   spawned: boolean,
 *   usedAt: number | null,
 *   triggered: boolean,
 *   reactTimer: number,
 *   clockedKmh: number,
 * }} SpotEntry
 */

/**
 * Finds all lay-by waiting spots on a ground object: middle of each `layby: true` apron pad,
 * parallel to its road with the nose facing the direction that side of the road drives.
 * Returns `[]` on maps without lay-bys.
 * @param {import('../world/ground.js').Ground | any} ground
 * @returns {LaybySpot[]}
 */
export function laybySpots(ground) {
  /** @type {LaybySpot[]} */
  const out = [];
  for (const pad of ground?.aprons || []) {
    if (!pad.layby) continue;
    const road = pad.road;
    if (road.bores?.length && road.boreAt(pad.s)) continue;
    const p = road.path.sample(pad.s);
    const side = /** @type {1 | -1} */ (pad.vx * p.tz - pad.vz * p.tx >= 0 ? 1 : -1);
    const dir = road.def?.oneway ? 1 : side;
    const yaw = Math.atan2(p.tx * dir, p.tz * dir);
    out.push({
      id: pad.id,
      x: pad.cx,
      y: pad.h,
      z: pad.cz,
      yaw,
      road: road.id,
      s: pad.s,
      side,
    });
  }
  return out;
}

/**
 * True when two spots violate the same-road spacing rule.
 * @param {LaybySpot} a @param {LaybySpot} b
 */
function tooCloseOnRoad(a, b) {
  return a.road === b.road && Math.abs(a.s - b.s) < SAME_ROAD_GAP;
}

/**
 * Whether the player is going away from a spot: the car comes out behind, never across the nose of the one it is after.
 * @param {LaybySpot} spot @param {UndercoverScene['player']} p
 */
function hasPassed(spot, p) {
  return (p.x - spot.x) * (p.vx ?? 0) + (p.z - spot.z) * (p.vz ?? 0) >= 0;
}

export class Undercover {
  /**
   * @param {LaybySpot[]} [spots]
   * @param {() => number} [rand]
   */
  constructor(spots = [], rand = Math.random) {
    /** @type {LaybySpot[]} */
    this.spots = spots;
    this.rand = rand;
    this.time = 0;
    /** @type {SpotEntry[]} */
    this.entries = spots.map((spot) => ({
      spot,
      active: false,
      spawned: false,
      usedAt: null,
      triggered: false,
      reactTimer: 0,
      clockedKmh: 0,
    }));
    this.fill();
  }

  /** Currently selected waiting spots (active, whether spawned or not). */
  get activeSpots() {
    return this.entries.filter((e) => e.active).map((e) => e.spot);
  }

  /** Currently spawned waiting spots. */
  get spawnedSpots() {
    return this.entries.filter((e) => e.spawned).map((e) => e.spot);
  }

  /** Resets timers, usage and re-chooses active spots at random. */
  reset() {
    this.time = 0;
    for (const e of this.entries) {
      e.active = false;
      e.spawned = false;
      e.usedAt = null;
      e.triggered = false;
      e.reactTimer = 0;
      e.clockedKmh = 0;
    }
    this.fill();
  }

  /** Randomly fills active slots up to `UNDERCOVER.cars`, skipping same-road pairs under 1,500 m. */
  fill() {
    const active = this.entries.filter((e) => e.active);
    let need = UNDERCOVER.cars - active.length;
    if (need <= 0) return;
    const pool = this.entries.filter((e) => !e.active && e.usedAt === null);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    for (const e of pool) {
      if (need <= 0) break;
      if (active.some((a) => tooCloseOnRoad(a.spot, e.spot))) continue;
      e.active = true;
      active.push(e);
      need--;
    }
  }

  /**
   * Advances spot reuse, spawn/despawn, detection and reaction timers, returning orders for Drive.
   * @param {number} dt @param {UndercoverScene} scene
   * @returns {UndercoverOrder[]}
   */
  step(dt, scene) {
    const stepDt = Math.max(0, dt);
    this.time += stepDt;
    /** @type {UndercoverOrder[]} */
    const orders = [];
    const p = scene.player;
    const limit = scene.limit ?? 100;
    const speedKmh = (p.speed ?? 0) * 3.6;
    const pursuit = !!scene.pursuit;
    const rammed = scene.rammed ? new Set(scene.rammed) : null;
    const removeDist = UNDERCOVER.range + REMOVE_MARGIN;

    let released = false;
    for (const e of this.entries) {
      if (e.usedAt === null) continue;
      const d = Math.hypot(e.spot.x - p.x, e.spot.z - p.z);
      if (this.time - e.usedAt >= UNDERCOVER.again && d > REUSE_DIST) {
        e.usedAt = null;
        released = true;
      }
    }
    if (released) this.fill();

    for (const e of this.entries) {
      if (!e.active) continue;
      const d = Math.hypot(e.spot.x - p.x, e.spot.z - p.z);

      if (e.spawned && rammed?.has(e.spot.id)) {
        e.active = false;
        e.spawned = false;
        e.usedAt = this.time;
        e.triggered = false;
        e.reactTimer = 0;
        e.clockedKmh = 0;
        orders.push({
          type: 'launch',
          spot: e.spot,
          pursuit,
          rammed: true,
          startPursuit: !pursuit,
          clockedKmh: Math.round(speedKmh),
          banner: null,
        });
        continue;
      }

      if (e.spawned && d > removeDist) {
        e.spawned = false;
        e.triggered = false;
        e.reactTimer = 0;
        e.clockedKmh = 0;
        orders.push({ type: 'despawn', spot: e.spot });
        continue;
      }

      if (!e.spawned) {
        if (d <= UNDERCOVER.range) {
          const clear = scene.clear ? !!scene.clear(e.spot, p) : true;
          if (d >= SPAWN_CLEAR_DIST || !clear) {
            e.spawned = true;
            orders.push({ type: 'spawn', spot: e.spot });
          }
        }
        continue;
      }

      if (pursuit) {
        if (d <= UNDERCOVER.watch && hasPassed(e.spot, p) && (!scene.clear || scene.clear(e.spot, p))) {
          e.active = false;
          e.spawned = false;
          e.usedAt = this.time;
          e.triggered = false;
          e.reactTimer = 0;
          e.clockedKmh = 0;
          orders.push({
            type: 'launch',
            spot: e.spot,
            pursuit: true,
            rammed: false,
            startPursuit: false,
            clockedKmh: Math.round(speedKmh),
            banner: null,
          });
        }
        continue;
      }

      if (!e.triggered) {
        const speeding = speedKmh > UNDERCOVER.over * limit;
        if (d <= UNDERCOVER.watch && (speeding || !!scene.duel) && (!scene.clear || scene.clear(e.spot, p))) {
          e.triggered = true;
          e.clockedKmh = speedKmh;
        }
      }

      if (e.triggered) {
        e.clockedKmh = Math.max(e.clockedKmh, speedKmh);
        e.reactTimer += stepDt;
        if (e.reactTimer + 1e-9 >= UNDERCOVER.react && hasPassed(e.spot, p)) {
          const clocked = Math.round(e.clockedKmh);
          e.active = false;
          e.spawned = false;
          e.usedAt = this.time;
          e.triggered = false;
          e.reactTimer = 0;
          e.clockedKmh = 0;
          orders.push({
            type: 'launch',
            spot: e.spot,
            pursuit: false,
            rammed: false,
            startPursuit: true,
            clockedKmh: clocked,
            banner: {
              text: 'UNDERCOVER UNIT',
              sub: `YOU WERE CLOCKED AT ${clocked} KM/H`,
              tone: 'police',
            },
          });
        }
      }
    }

    return orders;
  }
}
