/**
 * The boxes on the road (0.61.0, Jc; `tasks/P29-1-item-boxes-and-weapons.md`): who loses one, the supply box the road owes a player who has had none
 * for a while, and the weapon cases that lie about the map. Driving through one opens it (`run.js`). Pure: no three.js, no DOM.
 */

import { makeRng } from '../core/rng.js';
import { thrown } from './cash.js';

/** The chance that a car the player wrecks loses a box, and which. A racer is `rv-`, a parked car `parked`. @type {Record<string, [number, string]>} */
const LOSES = {
  police: [0.2, 'parts'], 'police-fast': [0.3, 'parts'], 'police-muscle': [0.45, 'locker'], 'police-int': [0.5, 'locker'], 'police-heavy': [1, 'locker'],
  'police-swat': [1, 'locker'], 'police-gt': [0.6, 'locker'], 'police-stealth': [0.6, 'locker'], 'police-apc': [1, 'locker'], 'police-shogun': [1, 'black'],
  'rv-': [0.6, 'tool'], parked: [0.04, 'parts'],
};

/**
 * Seconds a box lies and how many may, `gap` between two that cars lose, meters it is taken from and kept clear above, `supply` seconds without one by
 * heat, `cases` on the map at a time, `again` seconds until a taken one lies somewhere else, and how near and far that may be, `stand` how high over the road one lies.
 */
export const BOX = { life: 25, max: 12, gap: 12, reach: 4.5, tall: 4, supply: [0, 90, 80, 70, 60, 50], cases: 12, again: 45, near: 150, far: 700, parked: 90, stand: 0.55 };
/** The weapon case the road lays before a player who has none: seconds of driving to the first and to those after, how many a run, from what speed (m/s), and how many seconds ahead. */
export const FIRST_WEAPON = { first: 25, again: 45, max: 3, speed: 8, ahead: 5 };
/** The light a box of each kind has in it, on the road and when it opens. @type {Record<string, number>} */
export const BOX_LIGHTS = { parts: 0xffb84a, tool: 0xff4a2c, locker: 0x4a8cff, black: 0xffc648, weapon: 0xff3a22 };
const BOX_HEX = Object.fromEntries(Object.entries(BOX_LIGHTS).map(([k, v]) => [k, `#${v.toString(16).padStart(6, '0')}`]));
const TOSS = { drag: 0.25, stand: BOX.stand };
const SEEN = 0.35;

/** @typedef {{ kind: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, yaw: number, tip: number, spin: number, age: number, down: boolean, place: any }} Box */

export class Boxes {
  /** @param {{ x: number, y: number, z: number }[]} places where a weapon case may lie @param {number} [seed] */
  constructor(places, seed = 1) {
    this.places = places;
    this.rng = makeRng(seed);
    /** @type {Box[]} */
    this.list = [];
    this.since = Infinity;
    this.parkedAt = -Infinity;
    this.dry = 0;
    this.time = 0;
    this.caseIn = 0;
    this.lead = 0;
    /** The first car wrecked in a run always loses one. */
    this.first = true;
  }

  /** Off the road with what the cars lost; the cases stay where they are. */
  clear() {
    this.list = this.list.filter((b) => b.place);
    this.since = Infinity;
    this.dry = 0;
    this.lead = 0;
  }

  /**
   * The cases laid out again and nothing else on the road. A new run has one near the player; one that goes on after a reload has not, or it could be fetched for ever.
   * @param {{ x: number, z: number }} player @param {boolean} [fresh]
   */
  reset(player, fresh = true) {
    this.list.length = 0;
    this.since = Infinity;
    this.dry = 0;
    this.lead = 0;
    this.first = fresh;
    const near = this.free(player, BOX.near).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
    if (near && fresh) this.lay(near);
    while (this.cases < BOX.cases && this.layFar(player));
    this.caseIn = BOX.again;
  }

  get cases() {
    return this.list.reduce((n, b) => n + (b.place ? 1 : 0), 0);
  }

  /** @param {{ x: number, z: number }} player @param {number} from meters */
  free(player, from) {
    return this.places.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) > from && !this.list.some((b) => b.place && Math.hypot(b.x - p.x, b.z - p.z) < 300));
  }

  /** @param {{ x: number, z: number }} player */
  layFar(player) {
    const free = this.free(player, BOX.far);
    if (free.length) this.lay(this.rng.pick(free));
    return free.length > 0;
  }

  /** @param {{ x: number, y: number, z: number }} place */
  lay(place) {
    this.put('weapon', { ...place, y: place.y + TOSS.stand }, place);
  }

  /** A box that stands still. @param {string} kind @param {{ x: number, y: number, z: number }} at @param {any} [place] */
  put(kind, at, place = null) {
    const loose = this.list.filter((b) => !b.place);
    if (!place && loose.length >= BOX.max) this.list.splice(this.list.indexOf(loose[0]), 1);
    const box = { kind, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, yaw: 0, tip: 0, spin: 0, age: 0, down: true, place };
    this.list.push(box);
    return box;
  }

  /** A box thrown on ahead with the car it comes out of, so that the player drives up to it. @param {string} kind @param {any} a */
  toss(kind, a) {
    const speed = Math.hypot(a.vx ?? 0, a.vz ?? 0);
    const side = (this.rng.next() * 2 - 1) * Math.min(3, speed);
    const [fx, fz] = speed > 0.5 ? [a.vx / speed, a.vz / speed] : [Math.sin(a.yaw ?? 0), Math.cos(a.yaw ?? 0)];
    const on = Math.max(5, speed * 1.35);
    return Object.assign(this.put(kind, { x: a.x, y: (a.y ?? 0) + 1.4, z: a.z }), { vx: fx * on + fz * side, vy: 6, vz: fz * on - fx * side, spin: 5, down: false });
  }

  /** The player wrecked a car: maybe it loses a box. @param {any} a @returns {Box | null} */
  wrecked(a) {
    const id = a.empty ? 'parked' : a.kind.id.startsWith('rv-') ? 'rv-' : a.kind.id;
    const [chance, kind] = LOSES[id] ?? [0, ''];
    if (!chance) return null;
    const lucky = this.rng.next() < chance;
    if (id === 'parked') {
      if (!lucky || this.time - this.parkedAt < BOX.parked) return null;
      this.parkedAt = this.time;
    } else if (!lucky && !this.first) return null;
    if (this.since < BOX.gap) return null;
    this.since = 0;
    if (id !== 'parked') this.first = false;
    return this.toss(kind, a);
  }

  /**
   * Lets the boxes fall and gives the player those they drive through.
   * @param {number} dt @param {{ x: number, y: number, z: number, vx?: number, vz?: number }} player
   * @param {{ groundAt?: ((x: number, z: number, y: number) => number) | null, hitWorld?: any, reach?: number, heat?: number, ahead?: () => { x: number, y: number, z: number } | null }} world
   *   `heat` is 0 without a pursuit, `ahead` a place on the player's road some seconds on
   * @returns {Box[]} the ones taken
   */
  step(dt, player, { groundAt = null, hitWorld = null, reach = 0, heat = 0, ahead = () => null }) {
    this.time += dt;
    this.since += dt;
    /** @type {Box[]} */
    const got = [];
    // Where the player was a step ago: at 90 m/s a frame is 1.5 m, on a slow computer much more.
    const [bx, bz] = [(player.vx ?? 0) * dt, (player.vz ?? 0) * dt];
    const long = bx * bx + bz * bz;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      b.age += dt;
      b.yaw += 1.1 * dt;
      if (!b.down) thrown(b, dt, groundAt, hitWorld, TOSS);
      const [dx, dz] = [b.x - player.x, b.z - player.z];
      const k = long > 0 ? Math.min(1, Math.max(0, -(dx * bx + dz * bz) / long)) : 0;
      if (b.age > SEEN && Math.hypot(dx + bx * k, dz + bz * k) < BOX.reach + reach && Math.abs(b.y - player.y) < BOX.tall) got.push(b);
      else if (b.place || b.age < BOX.life) continue;
      this.list.splice(i, 1);
    }
    if (got.length) this.dry = 0;
    // The road owes a hunted player a box now and then, or a clean getaway would find nothing.
    if (heat >= 1) this.dry += dt;
    if (this.dry > BOX.supply[Math.min(5, Math.floor(heat))] && heat >= 1) {
      const at = ahead();
      if (at) {
        this.put('parts', { ...at, y: at.y + TOSS.stand });
        this.dry = Math.max(0, this.dry - BOX.life);
      }
    }
    if (this.cases < BOX.cases && (this.caseIn -= dt) <= 0) {
      this.caseIn = BOX.again;
      this.layFar(player);
    }
    return got;
  }

  /**
   * Counts eligible driving seconds toward an early weapon case for an unarmed player.
   * @param {number} dt @param {boolean} ready @param {number} dropped
   */
  leadDue(dt, ready, dropped) {
    if (!ready || dropped >= FIRST_WEAPON.max) {
      if (dropped >= FIRST_WEAPON.max) this.lead = 0;
      return false;
    }
    this.lead += dt;
    return this.lead >= (dropped === 0 ? FIRST_WEAPON.first : FIRST_WEAPON.again);
  }

  /** For the maps. */
  marks() {
    return this.list.map((b) => ({
      x: b.x,
      z: b.z,
      kind: b.place ? /** @type {const} */ ('weapon') : /** @type {const} */ ('box'),
      boxKind: b.kind,
      color: BOX_HEX[b.kind] ?? BOX_HEX.parts,
    }));
  }
}
