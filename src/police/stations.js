/**
 * The police stations as a stock of cars (B5 part 1). Pure, no three.js: each station is one of
 * the police landmark lots (`LOTS` with `kind: 'police'`), with the car bays of its forecourt
 * (`lotBays` in `world/lots.js`) and a stock that falls as it dispatches and refills over time. A
 * call for a unit goes to the nearest station with stock, appears in a free bay, and a car sent
 * home is put away at the nearest station and returns to its stock.
 *
 * The Drive owns one of these and carries out its answers in the traffic sim: a call that finds no
 * free bay returns null and the call waits `CALL_WAIT` seconds before it is tried again.
 */

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number }} Bay
 * @typedef {{ ref: string, x: number, z: number, name: string, model: string, bays: Bay[] }} StationInput
 * @typedef {{ ref: string, x: number, z: number, name: string, model: string, capacity: number,
 *   stock: number, refill: number, bays: Bay[], busy: number[] }} Station
 */

/** Cars a station holds: twelve at the HQ, six at a district station. */
export const STATION_CAPACITY = { police_hq: 12, police_station: 6 };
/** Seconds a dispatched car needs to clear its bay before another may take it. */
export const BAY_CLEAR = 4;
/** Seconds a call with no free bay waits before it is tried again. */
export const CALL_WAIT = 1;
/** Seconds a station takes to put one car back on its roster. */
export const REFILL_EVERY = 60;

/**
 * The stations of the island and what each has in stock.
 */
export class StationBoard {
  /** @param {StationInput[]} inputs */
  constructor(inputs) {
    /** @type {Station[]} */
    this.stations = inputs.map((s) => ({
      ref: s.ref,
      x: s.x,
      z: s.z,
      name: s.name,
      model: s.model,
      capacity: STATION_CAPACITY[s.model] ?? STATION_CAPACITY.police_station,
      stock: STATION_CAPACITY[s.model] ?? STATION_CAPACITY.police_station,
      refill: 0,
      bays: s.bays,
      busy: s.bays.map(() => 0),
    }));
  }

  /**
   * One step: the bays clear as the cars drive out of them, and a station puts one car back on its
   * roster every `REFILL_EVERY` seconds up to its capacity.
   * @param {number} dt
   */
  update(dt) {
    for (const st of this.stations) {
      for (let i = 0; i < st.busy.length; i++) st.busy[i] = Math.max(0, st.busy[i] - dt);
      st.refill += dt;
      if (st.refill >= REFILL_EVERY) {
        st.refill -= REFILL_EVERY;
        if (st.stock < st.capacity) st.stock++;
      }
    }
  }

  /** The station record for `ref`, or null. @param {string} ref @returns {Station | null} */
  station(ref) {
    return this.stations.find((s) => s.ref === ref) || null;
  }

  /** Cars on the roster of the station `ref`. @param {string} ref */
  stockOf(ref) {
    return this.station(ref)?.stock ?? 0;
  }

  /** Sets the stock of the station `ref` (tests and the world's own bookkeeping). @param {string} ref @param {number} n */
  stock(ref, n) {
    const st = this.station(ref);
    if (st) st.stock = Math.max(0, Math.min(st.capacity, n));
  }

  /** Puts `n` cars back on the roster of the station `ref`, capped at its capacity. @param {string} ref @param {number} [n] */
  stow(ref, n = 1) {
    const st = this.station(ref);
    if (st) st.stock = Math.min(st.capacity, st.stock + n);
  }

  /**
   * The stations nearest (x, z) first, skipping those with nothing in stock.
   * @param {{ x: number, z: number }} at @returns {Station[]}
   */
  near(at) {
    return this.stations
      .filter((s) => s.stock > 0)
      .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
  }

  /**
   * The station a resupply would be dispatched from: the nearest with stock and a free bay, or
   * null when they are all dry.
   * @param {{ x: number, z: number }} player
   */
  pick(player) {
    const st = this.near(player).find((s) => s.busy.some((b) => b <= 0));
    return st ?? null;
  }

  /**
   * Takes the call for one unit at (x, z): the nearest station with stock hands out a free bay.
   * Occupied bays are skipped and with none free the call waits (null); a station out of stock
   * does not dispatch and the next nearest does.
   * @param {{ x: number, z: number }} player
   * @param {string} [preferred] the station a resupply batch is coming from, if any
   * @returns {{ station: Station, bay: Bay } | null}
   */
  dispatch(player, preferred = '') {
    const wanted = preferred ? this.station(preferred) : null;
    const st = wanted && wanted.stock > 0 ? wanted : this.near(player)[0];
    if (!st) return null;
    const i = st.busy.findIndex((b) => b <= 0);
    if (i < 0) return null;
    st.stock--;
    st.busy[i] = BAY_CLEAR;
    return { station: st, bay: st.bays[i] };
  }

  /**
   * Where a car going home is put away: the nearest station's nearest bay to (x, z). Null when
   * the island has no police station.
   * @param {number} x @param {number} z
   * @returns {{ ref: string, x: number, y: number, z: number, yaw: number } | null}
   */
  homeFor(x, z) {
    let best = null;
    let bd = Infinity;
    for (const st of this.stations) {
      for (const b of st.bays) {
        const d = Math.hypot(b.x - x, b.z - z);
        if (d < bd) {
          bd = d;
          best = { ref: st.ref, x: b.x, y: b.y, z: b.z, yaw: b.yaw };
        }
      }
    }
    return best;
  }
}
