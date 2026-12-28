/**
 * Gold coins (0.60.0, Jc; yen bills before) that fly out of the cars the player hits, bounce, stand on the road turning and belong to whoever drives through them first: the player into the
 * money, everybody else into a wallet of their own, which the next hit shakes out again. Pure: no three.js, no DOM.
 */

import { makeRng } from '../core/rng.js';
import { WATER_LEVEL } from '../world/layout.js';

/** What one coin is worth, yen. */
export const COIN = 1000;

/**
 * `wallet` is what a car starts with, `rate` the coins a hit shakes loose for each m/s, `least` and `most` how many at once; what it picked up on
 * the road comes out on top, all of it. A hit under `min` m/s shakes nothing loose. A car wrecked by the player loses everything.
 */
export const CASH = {
  min: 4,
  racer: { wallet: 20, rate: 0.9, least: 3, most: 16 },
  police: { wallet: 3, rate: 0.12, least: 1, most: 2 },
  civilian: { wallet: 1, rate: 0.1, least: 1, most: 1 },
  parked: { wallet: 3, rate: 0.3, least: 1, most: 3 },
  max: 160,
  life: 16,
  reach: 3.4,
  theirs: 1.7,
};

/** Seconds before the player, and anybody else, may take a coin: it has to be seen first. */
const SEEN = 0.45;
const THEIR_WAIT = 0.8;
/** Gravity a little over the real one, how much of a fall comes back up, and how high over the ground a coin's middle stands. */
const FALL = 13;
const BOUNCE = 0.42;
const TOSS = { stand: 0.36, drag: 0.9 };

/** @typedef {{ x: number, y: number, z: number, vx: number, vy: number, vz: number, yaw: number, tip: number, spin: number, age: number, down: boolean, from: any }} Coin */

/** @param {{ kind: any, empty?: boolean }} a */
export const cashKind = (a) => (a.empty ? CASH.parked : a.kind.id.startsWith('rv-') ? CASH.racer : a.kind.id.startsWith('police') ? CASH.police : CASH.civilian);

/** The coins a car carries. @param {any} a */
export const walletOf = (a) => a.wallet ?? cashKind(a).wallet;

/** How many coins a hit of `hit` m/s shakes out of a car. @param {any} a @param {number} hit @param {boolean} [wrecked] */
export function coinsFor(a, hit, wrecked = false) {
  const has = walletOf(a);
  if (hit < CASH.min || !has) return 0;
  if (wrecked) return has;
  const c = cashKind(a);
  return Math.min(has, Math.min(c.most, Math.max(c.least, Math.round(hit * c.rate))) + Math.max(0, has - c.wallet));
}

/**
 * One step of something thrown out of a car, until it lies (`down`): coins here, the boxes of `boxes.js`.
 * @param {any} b @param {number} dt @param {((x: number, z: number, y: number) => number) | null} groundAt @param {any} hitWorld
 * @param {{ stand: number, drag: number }} toss how high its middle stands, and what the air takes off its speed
 */
export function thrown(b, dt, groundAt, hitWorld, { stand, drag }) {
  const slow = Math.exp(-drag * dt);
  b.vx *= slow;
  b.vz *= slow;
  b.vy -= FALL * dt;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  b.y += b.vy * dt;
  b.tip += b.spin * dt;
  const wall = hitWorld?.(b.x, b.z, 0.2, b.y);
  if (wall) {
    b.x += wall.nx * wall.depth;
    b.z += wall.nz * wall.depth;
    b.vx = b.vz = 0;
  }
  // The Drive looks a meter up from the height it is asked for and the roads 1.6 more (`DECK_REACH`): a deck overhead must not count.
  const h = Math.max(WATER_LEVEL, groundAt ? groundAt(b.x, b.z, b.y - 1) : 0);
  if (b.y > h + stand || b.vy >= 0) return;
  b.y = h + stand;
  b.vy *= -BOUNCE;
  b.vx *= 0.6;
  b.vz *= 0.6;
  b.spin *= 0.5;
  if (b.vy < 1.2) {
    b.tip = 0;
    b.down = true;
  }
}

export class Cash {
  constructor() {
    /** @type {Coin[]} */
    this.coins = [];
    this.rng = makeRng(1000);
  }

  clear() {
    this.coins.length = 0;
  }

  /**
   * Shakes the coins of a hit out of a car, up and away from it, with most of its speed.
   * @param {any} a the car @param {number} hit m/s @param {{ x: number, z: number }} by who hit it @param {boolean} [wrecked]
   * @returns {number} how many
   */
  burst(a, hit, by, wrecked = false) {
    const n = Math.min(CASH.max, coinsFor(a, hit, wrecked));
    if (!n) return 0;
    a.wallet = walletOf(a) - n;
    const d = Math.hypot(by.x - a.x, by.z - a.z) || 1;
    const x = a.x + ((by.x - a.x) / d) * 1.2;
    const z = a.z + ((by.z - a.z) / d) * 1.2;
    for (let i = 0; i < n; i++) {
      const way = this.rng.next() * Math.PI * 2;
      const out = 2 + this.rng.next() * 7;
      this.coins.push({
        x, y: (a.y ?? 0) + 1.3, z, vx: (a.vx ?? 0) * 0.8 + Math.sin(way) * out, vy: 4 + this.rng.next() * 5, vz: (a.vz ?? 0) * 0.8 + Math.cos(way) * out,
        yaw: way, tip: 0, spin: (this.rng.next() - 0.5) * 16, age: 0, down: false, from: a,
      });
    }
    if (this.coins.length > CASH.max) this.coins.splice(0, this.coins.length - CASH.max);
    return n;
  }

  /**
   * Drops a single coin into the world, for example when roadside clutter breaks.
   * @param {number} x @param {number} y @param {number} z @param {number} [vx] @param {number} [vz]
   */
  drop(x, y, z, vx = 0, vz = 0) {
    const way = this.rng.next() * Math.PI * 2;
    const out = 1 + this.rng.next() * 2.5;
    this.coins.push({
      x, y, z,
      vx: vx * 0.4 + Math.sin(way) * out,
      vy: 4 + this.rng.next() * 2.5,
      vz: vz * 0.4 + Math.cos(way) * out,
      yaw: way, tip: 0, spin: (this.rng.next() - 0.5) * 16,
      age: 0, down: false, from: null,
    });
    if (this.coins.length > CASH.max) this.coins.splice(0, this.coins.length - CASH.max);
  }

  /**
   * Lets the coins fall and gives them to whoever is there.
   * @param {number} dt @param {((x: number, z: number, y: number) => number) | null} groundAt
   * @param {{ x: number, y: number, z: number }} player @param {any[]} agents
   * @param {((x: number, z: number, r: number, y: number) => { nx: number, nz: number, depth: number } | null) | null} [hitWorld]
   * @param {number} [reach] meters more for the player
   * @returns {number} the yen the player picked up
   */
  step(dt, groundAt, player, agents, hitWorld = null, reach = 0) {
    let got = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const b = this.coins[i];
      b.age += dt;
      b.yaw += 3.2 * dt;
      if (!b.down) thrown(b, dt, groundAt, hitWorld, TOSS);
      let taken = b.age > CASH.life;
      if (!taken && b.age > SEEN && Math.hypot(b.x - player.x, b.z - player.z) < CASH.reach + reach && Math.abs(b.y - player.y) < 3.4) {
        got += COIN;
        taken = true;
      }
      if (!taken && b.age > THEIR_WAIT) {
        for (const a of agents) {
          if (Math.abs(a.x - b.x) > CASH.theirs || Math.abs(a.z - b.z) > CASH.theirs || Math.abs((a.y ?? 0) - b.y) > 2.5) continue;
          if (a.barrier || a.mode === 'wreck' || a.mode === 'parked' || Math.hypot(a.vx ?? 0, a.vz ?? 0) < 1) continue;
          a.wallet = walletOf(a) + 1;
          taken = true;
          break;
        }
      }
      if (taken) this.coins.splice(i, 1);
    }
    return got;
  }
}
