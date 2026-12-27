/**
 * How things blow up, as lists of what comes out when. Pure: `DamageFx.burst` (damage-fx.js) runs them and owns what they throw into the
 * picture. A car has five ways to go, never the same twice in a row, each of its own shape in the first tenth of a second.
 */

/**
 * One explosion under way. `y` is its middle, `ground` the road under it, which climbs by `gx` and `gz`; `yaw` is the way the vehicle points.
 * @typedef {{ live: boolean, shape: BlastShape, x: number, y: number, z: number, ground: number, gx: number, gz: number, yaw: number, size: number, vx: number, vz: number, age: number, done: Uint8Array }} Blast
 * What draws it. Everything is one call a piece: smoke, a lick of flame, a glowing point, a flash, a mark on the road, a streak that flies
 * straight, a crumb that falls, a drop of burning fuel that lies where it lands and burns for `burn` seconds.
 * @typedef {{
 *   rand: () => number,
 *   smoke: (o: any) => void, fire: (o: any) => void, ember: (o: any) => void,
 *   flash: (x: number, y: number, z: number, size: number, life: number, white: number) => void,
 *   scorch: (b: Blast, r: number) => void,
 *   streak: (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, b: Blast) => void,
 *   crumb: (x: number, y: number, z: number, vx: number, vy: number, vz: number, b: Blast) => void,
 *   drop: (x: number, y: number, z: number, vx: number, vy: number, vz: number, burn: number, b: Blast) => void,
 * }} Painter
 * `n` things between `from` and `to` seconds; `make` gets which of them it is and a painter.
 * @typedef {{ from: number, to: number, n: number, make: (p: Painter, b: Blast, i: number) => void }} Emitter
 * `glow` is its light on the road and the cars: when, how strong, for how long.
 * @typedef {{ lasts: number, glow: [number, number, number][], parts: Emitter[] }} Recipe
 * @typedef {'mushroom' | 'jets' | 'fountain' | 'double' | 'soot' | 'fuel' | 'mine' | 'engine' | 'shrapnel'} BlastShape
 * @typedef {'car' | 'tank' | 'heavy' | 'mine' | 'engine' | 'shrapnel'} BlastKind
 */

/** The ways a car goes up. */
export const CAR_SHAPES = /** @type {const} */ (['mushroom', 'jets', 'fountain', 'double', 'soot']);
/** The most emitters a recipe has. */
export const MOST_PARTS = 9;

const BLACK = [0.03, 0.026, 0.028];
const SOOT = [0.016, 0.016, 0.018];
const GREY = [0.13, 0.13, 0.14];
const PALE = [0.24, 0.22, 0.2];
const DUST = [0.42, 0.38, 0.32];
const DUST_THIN = [0.3, 0.28, 0.25];
const DIRT = [0.085, 0.066, 0.048];
const DIRT_THIN = [0.17, 0.145, 0.115];
const WHITE_HOT = [1.5, 1.35, 1.1];
const PLAIN = [1, 1, 1];
const DEEP = [1.05, 0.62, 0.4];

const TURN = Math.PI * 2;
const GOLDEN = 2.39996;

// One object of each, filled anew for every piece: an explosion makes a hundred in half a second.
const S = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: 1, s1: 1, alpha: 1, c0: BLACK, c1: SOOT, groundY: 0, fire: 0, drag: 1.2, brake: 0, fall: 0 };
const F = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, w0: 1, w1: 1, h0: 1, h1: 1, alpha: 1, tint: PLAIN, groundY: 0 };
const E = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 0.1, spread: 0 };

/**
 * Puts a piece `r` meters from the middle toward `a` and `h` over it, flying out and up at those speeds. A larger blast is larger in all of it.
 * @param {any} o @param {Blast} b @param {number} a @param {number} r @param {number} h @param {number} out @param {number} up
 */
function put(o, b, a, r, h, out, up) {
  const [s, c, k] = [Math.sin(a), Math.cos(a), b.size];
  o.x = b.x + s * r * k;
  o.y = b.y + h * k;
  o.z = b.z + c * r * k;
  o.vx = b.vx + s * out * k;
  o.vy = up * k;
  o.vz = b.vz + c * out * k;
  o.groundY = b.ground;
  return o;
}

/**
 * @param {Painter} p @param {Blast} b @param {number} life @param {number} s0 @param {number} s1 @param {number} alpha
 * @param {{ c0?: number[], c1?: number[], fire?: number, drag?: number, brake?: number, fall?: number }} [o]
 */
function smoke(p, b, life, s0, s1, alpha, { c0 = BLACK, c1 = SOOT, fire = 0, drag = 1.2, brake = 0, fall = 0 } = PUFF) {
  S.life = life;
  S.s0 = s0 * b.size;
  S.s1 = s1 * b.size;
  S.alpha = alpha;
  S.c0 = c0;
  S.c1 = c1;
  S.fire = fire;
  S.drag = drag;
  S.brake = brake;
  S.fall = fall;
  p.smoke(S);
}

/** @param {Painter} p @param {Blast} b @param {number} life @param {number} w0 @param {number} w1 @param {number} h0 @param {number} h1 @param {number[]} [tint] @param {number} [alpha] */
function flame(p, b, life, w0, w1, h0, h1, tint = PLAIN, alpha = 1) {
  F.life = life;
  F.w0 = w0 * b.size;
  F.w1 = w1 * b.size;
  F.h0 = h0 * b.size;
  F.h1 = h1 * b.size;
  F.tint = tint;
  F.alpha = alpha;
  p.fire(F);
}

const PUFF = {};
const BURNING = { fire: 1.1, drag: 1.4, brake: 1.1 };
const CAP = { fire: 1.2, drag: 1.5, brake: 1.35 };
const DRIFT = { fire: 0.9, drag: 2.4 };
const RING = { c0: DUST, c1: DUST_THIN, fire: 0.5, drag: 2.8 };
const EARTH = { c0: DIRT, c1: DIRT_THIN, fall: 15, drag: 0.5 };
const THIN = { c0: PALE, c1: GREY, fire: 0.8, drag: 1.2, brake: 0.6 };

/** A ring of dust that runs out over the road. @param {number} n @param {number} out m/s @param {number} [from] @returns {Emitter} */
const dustRing = (n, out, from = 0) => ({
  from, to: from + 0.05, n, make: (p, b, i) => {
    put(S, b, (i / n) * TURN + p.rand() * 0.3, 0.9, 0.15, out * (0.75 + 0.5 * p.rand()), 0.35 + 0.4 * p.rand());
    smoke(p, b, 0.9 + 0.5 * p.rand(), 0.7, 2.2, 0.55, RING);
  },
});
/** @param {number} n @param {number} up @param {number} out @param {number} [from] @returns {Emitter} */
const embers = (n, up, out, from = 0) => ({
  from, to: from + 0.08, n, make: (p, b, i) => {
    put(E, b, i * GOLDEN, 0.4, 0.6, out * (0.4 + p.rand()), up * (0.5 + p.rand()));
    E.life = 0.7 + 1.1 * p.rand();
    E.size = 0.09 + 0.08 * p.rand();
    p.ember(E);
  },
});
/** @param {number} at @param {number} size @param {number} life @param {number} white 0 warm to 1 @param {number} [h] @returns {Emitter} */
const flash = (at, size, life, white, h = 0.6) => ({ from: at, to: at, n: 1, make: (p, b) => p.flash(b.x, b.y + h * b.size, b.z, size * b.size, life, white) });
/** @param {number} r @param {number} [at] @returns {Emitter} */
const scorch = (r, at = 0) => ({ from: at, to: at, n: 1, make: (p, b) => p.scorch(b, r * b.size) });

/** Which way something goes that shoots out of both sides of the car. @param {Painter} p @param {Blast} b @param {number} i @param {number} fan */
const sideways = (p, b, i, fan) => b.yaw + (i % 2 ? 1 : -1) * (Math.PI / 2 + (p.rand() - 0.5) * fan);

/** @type {Record<BlastShape, Recipe>} */
export const RECIPES = {
  // A fireball that rolls up into a black mushroom.
  mushroom: {
    lasts: 1.1, glow: [[0, 5, 0.9]], parts: [
      flash(0, 9, 0.16, 0.3), scorch(3), dustRing(12, 5), embers(16, 5, 3),
      { from: 0, to: 0.16, n: 14, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.2 + 0.9 * p.rand(), 0.6 * p.rand(), 2.2, 3 + 3 * p.rand()); flame(p, b, 0.42 + 0.25 * p.rand(), 2.2, 2.6, 2.5, 2.4); } },
      { from: 0.12, to: 0.55, n: 14, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.7 * p.rand(), 1.2 + i * 0.14, 1.6, 5.5); flame(p, b, 0.42 + 0.2 * p.rand(), 1.9, 2.4, 2.1, 2.2, DEEP); } },
      { from: 0.1, to: 1.05, n: 20, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.45 * p.rand(), 0.3 + 0.06 * i, 0.3, 4.2); smoke(p, b, 2.6 + p.rand(), 1.3, 2.4, 0.95, BURNING); } },
      { from: 0.22, to: 0.62, n: 18, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.8 + 0.5 * p.rand(), 2.6 + 0.8 * p.rand(), 3.6 + 1.5 * p.rand(), 5 + 1.2 * p.rand()); smoke(p, b, 3 + 1.2 * p.rand(), 1.9, 4.2, 0.96, CAP); } },
    ],
  },
  // Flat, out of both sides, low over the road.
  jets: {
    lasts: 0.8, glow: [[0, 6, 0.45]], parts: [
      flash(0, 8, 0.12, 0.7, 0.1), scorch(2.6), dustRing(14, 9), embers(14, 2, 9),
      { from: 0, to: 0.2, n: 30, make: (p, b, i) => { put(F, b, sideways(p, b, i, 0.5), 0.6 + 1.6 * p.rand(), -0.25 + 0.2 * p.rand(), 11 + 11 * p.rand(), 0.3 + 0.5 * p.rand()); flame(p, b, 0.26 + 0.2 * p.rand(), 2.3, 3.2, 1.15, 1); } },
      { from: 0.04, to: 0.34, n: 22, make: (p, b, i) => { put(S, b, sideways(p, b, i, 0.7), 1 + 2 * p.rand(), -0.1 + 0.3 * p.rand(), 9 + 9 * p.rand(), 0.5 + 0.7 * p.rand()); smoke(p, b, 1.8 + p.rand(), 1.1, 3.3, 0.88, DRIFT); } },
      { from: 0.05, to: 0.7, n: 10, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.9 * p.rand(), 0, 0.3, 2.4); flame(p, b, 0.36 + 0.2 * p.rand(), 1.1, 0.7, 1.6, 1.2); } },
    ],
  },
  // A white flash, and burning drops that fall all round.
  fountain: {
    lasts: 0.7, glow: [[0, 8, 0.3], [0.3, 2.4, 0.4]], parts: [
      flash(0, 15, 0.12, 1, 0.9), scorch(2.4), embers(40, 9, 5),
      { from: 0, to: 0.14, n: 34, make: (p, b, i) => { put(E, b, i * GOLDEN, 0.3, 0.5, 1.4 + 5 * p.rand(), 7 + 5.5 * p.rand()); p.drop(E.x, E.y, E.z, E.vx, E.vy, E.vz, 2.4 + 1.2 * p.rand(), b); } },
      { from: 0, to: 0.22, n: 14, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.35 * p.rand(), 0.2, 1.1, 7 + 7 * p.rand()); flame(p, b, 0.3 + 0.12 * p.rand(), 1.2, 1.5, 2.4, 1.8, WHITE_HOT); } },
      { from: 0.1, to: 0.5, n: 10, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.6, 0.6, 1, 3.4); smoke(p, b, 1.7 + p.rand(), 1, 2.9, 0.62, THIN); } },
    ],
  },
  // It blooms slowly, and then goes off for real, higher up.
  double: {
    lasts: 1.2, glow: [[0, 2.2, 0.5], [0.35, 7, 0.55]], parts: [
      scorch(2.8, 0.35),
      { from: 0, to: 0.26, n: 12, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.9 * p.rand(), 0.1 + 0.5 * p.rand(), 1.4, 1.3); flame(p, b, 0.55 + 0.2 * p.rand(), 1.5, 3, 1.7, 2.6, DEEP, 0.85); } },
      flash(0.35, 12, 0.17, 0.6, 2.4), dustRing(14, 8, 0.36), embers(26, 6, 7, 0.36),
      { from: 0.35, to: 0.47, n: 16, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.4 + 1.1 * p.rand(), 1.6 + 1.4 * p.rand(), 5.5, 3.5 + 4 * p.rand()); flame(p, b, 0.4 + 0.24 * p.rand(), 2, 2.9, 2.2, 2.6); } },
      { from: 0.35, to: 0.38, n: 16, make: (p, b, i) => { put(E, b, i * GOLDEN, 0.4, 1.8, 7 + 9 * p.rand(), 3 + 8 * p.rand()); p.streak(E.x, E.y, E.z, E.vx, E.vy, E.vz, 0.4 + 0.3 * p.rand(), b); } },
      { from: 0.42, to: 0.9, n: 20, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.6 + p.rand(), 2.2 + 1.3 * p.rand(), 3.2, 2.6 + 1.6 * p.rand()); smoke(p, b, 2.6 + p.rand(), 1.6, 3.9, 0.94, BURNING); } },
    ],
  },
  // Hardly a flash: thick black smoke that fire flickers in.
  soot: {
    lasts: 2.1, glow: [[0, 2.6, 0.4], [0.3, 1.5, 1.7]], parts: [
      flash(0, 8, 0.1, 0), scorch(3), dustRing(8, 4), embers(18, 4, 2, 0.2),
      { from: 0, to: 0.1, n: 10, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.3 + 0.7 * p.rand(), 0.2 * p.rand(), 2.4, 2 + 2 * p.rand()); flame(p, b, 0.3 + 0.2 * p.rand(), 1.6, 2.2, 1.7, 1.9, DEEP); } },
      { from: 0, to: 0.3, n: 16, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.4 + 0.9 * p.rand(), 0.2 + 0.7 * p.rand(), 4.5, 2.2 + 1.6 * p.rand()); smoke(p, b, 2.8 + p.rand(), 1.7, 4, 1, BURNING); } },
      { from: 0.25, to: 1.5, n: 24, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.9 * p.rand(), 0.9, 0.8, 3.6 + 1.6 * p.rand()); smoke(p, b, 2.7 + p.rand(), 1.5, 4.4, 1, BURNING); } },
      { from: 0.04, to: 2, n: 46, make: (p, b, i) => { put(F, b, i * GOLDEN, 1.3 * p.rand(), 2.6 * p.rand(), 0.4, 2.4); flame(p, b, 0.12 + 0.16 * p.rand(), 1.2, 0.7, 1.7, 1.2, i % 3 ? DEEP : PLAIN); } },
    ],
  },
  // What a tanker leaves on the road.
  fuel: {
    lasts: 0.6, glow: [[0.2, 2.5, 2.5]], parts: [
      { from: 0.1, to: 0.35, n: 26, make: (p, b, i) => { put(E, b, i * GOLDEN, 0.6, 0.4, 2 + 6 * p.rand(), 3 + 5 * p.rand()); p.drop(E.x, E.y, E.z, E.vx, E.vy, E.vz, 4 + 2.5 * p.rand(), b); } },
    ],
  },
  // Small, hard, and full of dirt.
  mine: {
    lasts: 0.35, glow: [[0, 6, 0.22]], parts: [
      flash(0, 7, 0.045, 1, 0.3), scorch(2),
      { from: 0, to: 0.03, n: 10, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.2 + 0.5 * p.rand(), 0, 4.5, 2 + 4 * p.rand()); flame(p, b, 0.15 + 0.1 * p.rand(), 1.3, 1.9, 1.5, 1.7, WHITE_HOT); } },
      { from: 0, to: 0.1, n: 30, make: (p, b, i) => { const up = p.rand(); put(S, b, i * GOLDEN, 0.4 * p.rand(), 0.1, 0.3 + 1.9 * p.rand() * (1 - up * 0.6), 4 + 7.5 * up); smoke(p, b, 0.95 + 0.45 * p.rand(), 0.7, 1.9, 1, EARTH); } },
      { from: 0, to: 0.06, n: 34, make: (p, b, i) => { put(E, b, i * GOLDEN, 0.3, 0.1, 0.8 + 3.6 * p.rand(), 5 + 6.5 * p.rand()); p.crumb(E.x, E.y, E.z, E.vx, E.vy, E.vz, b); } },
      { from: 0, to: 0.04, n: 18, make: (p, b, i) => { put(S, b, (i / 18) * TURN, 0.5, 0.05, 7.5 + 2.5 * p.rand(), 0.3); smoke(p, b, 0.7 + 0.3 * p.rand(), 0.6, 2, 0.45, RING); } },
      { from: 0, to: 0.02, n: 10, make: (p, b, i) => { put(E, b, i * GOLDEN, 0.2, 0.2, 8 + 8 * p.rand(), 4 + 8 * p.rand()); p.streak(E.x, E.y, E.z, E.vx, E.vy, E.vz, 0.2 + 0.2 * p.rand(), b); } },
    ],
  },
  // Out of the hood, forward and up.
  engine: {
    lasts: 1, glow: [[0, 4, 0.7]], parts: [
      flash(0, 5, 0.12, 0.5, 0.5), embers(20, 6, 3),
      { from: 0, to: 0.55, n: 26, make: (p, b, i) => { put(F, b, b.yaw + (p.rand() - 0.5) * 1.1, 0.4 * p.rand(), 0.2, 3 + 5 * p.rand(), 4 + 4.5 * p.rand()); flame(p, b, 0.3 + 0.2 * p.rand(), 0.9, 1.5, 1.6, 1.9, i % 2 ? PLAIN : DEEP); } },
      { from: 0.05, to: 0.9, n: 18, make: (p, b) => { put(S, b, b.yaw + (p.rand() - 0.5) * 1.6, 0.4 * p.rand(), 0.7, 1.5, 4 + 2 * p.rand()); smoke(p, b, 1.6 + p.rand(), 0.8, 3, 0.92, BURNING); } },
    ],
  },
  // Sparks in straight lines, all round.
  shrapnel: {
    lasts: 0.3, glow: [[0, 5, 0.2]], parts: [
      flash(0, 7, 0.08, 1), dustRing(10, 11),
      { from: 0, to: 0.03, n: 56, make: (p, b, i) => { const lift = p.rand(); put(E, b, i * GOLDEN, 0.5, 0.2, 30 + 14 * p.rand(), 1 + 13 * lift * lift); p.streak(E.x, E.y, E.z, E.vx, E.vy, E.vz, 0.24 + 0.16 * p.rand(), b); if (i % 2) { E.life = 0.3; E.size = 0.2; p.ember(E); } } },
      { from: 0, to: 0.05, n: 8, make: (p, b, i) => { put(F, b, i * GOLDEN, 0.4 * p.rand(), 0.1, 3, 3); flame(p, b, 0.16 + 0.1 * p.rand(), 1.1, 1.6, 1.3, 1.4, WHITE_HOT); } },
      { from: 0.02, to: 0.2, n: 8, make: (p, b, i) => { put(S, b, i * GOLDEN, 0.5, 0.4, 2, 2.4); smoke(p, b, 1.2 + 0.6 * p.rand(), 0.8, 2.4, 0.7, BURNING); } },
    ],
  },
};

/**
 * What one explosion of a kind is made of: shapes, each some meters along the vehicle, later, and larger or smaller. `last` is the shape or shapes a car
 * blew up in before and are not drawn again.
 * @param {BlastKind} kind @param {() => number} rand @param {string | readonly string[]} last @param {number} length of the vehicle, meters
 * @returns {{ shape: BlastShape, along: number, wait: number, size: number }[]}
 */
export function planBlast(kind, rand, last, length) {
  const skip = typeof last === 'string' ? (last ? [last] : []) : last;
  const one = (/** @type {readonly string[]} */ not) => {
    const deck = CAR_SHAPES.filter((s) => !not.includes(s));
    return deck[Math.min(deck.length - 1, Math.floor(rand() * deck.length))];
  };
  if (kind === 'car') return [{ shape: one(skip), along: 0, wait: 0, size: 0.85 + 0.4 * rand() }];
  if (kind === 'tank') {
    return [
      { shape: 'mushroom', along: 0, wait: 0, size: 1.7 + 0.3 * rand() },
      { shape: 'fuel', along: 0, wait: 0, size: 1.2 },
      { shape: 'double', along: length * 0.25, wait: 0.12, size: 1.7 },
    ];
  }
  if (kind === 'heavy') {
    // Three along it, no two alike.
    const first = CAR_SHAPES.indexOf(one(skip));
    const step = rand() < 0.5 ? 1 : 2;
    const shape = (/** @type {number} */ i) => CAR_SHAPES[(first + i * step) % CAR_SHAPES.length];
    return [
      { shape: shape(0), along: length * 0.32, wait: 0, size: 1.15 },
      { shape: shape(1), along: 0, wait: 0.19, size: 1.3 },
      { shape: shape(2), along: -length * 0.32, wait: 0.42, size: 1.5 },
    ];
  }
  return [{ shape: kind, along: 0, wait: 0, size: 0.9 + 0.2 * rand() }];
}

/** How strongly a blast lights what is round it. @param {Blast} b */
export function glowOf(b) {
  let most = 0;
  for (const [at, power, seconds] of RECIPES[b.shape].glow) {
    const u = (b.age - at) / seconds;
    if (u >= 0 && u < 1) most = Math.max(most, power * (1 - u) * (1 - u));
  }
  return most * b.size;
}

/** Throws out what is due by now, and says whether anything is still to come. @param {Blast} b @param {number} dt @param {Painter} p */
export function stepBlast(b, dt, p) {
  b.age += dt;
  if (b.age < 0) return true;
  // What burns in a moving car goes on with it a while.
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  const slow = Math.exp(-2.2 * dt);
  b.vx *= slow;
  b.vz *= slow;
  const { parts, lasts } = RECIPES[b.shape];
  for (let i = 0; i < parts.length; i++) {
    const { from, to, n, make } = parts[i];
    if (b.age < from) continue;
    const due = b.age >= to ? n : Math.max(1, Math.floor((n * (b.age - from)) / (to - from)));
    while (b.done[i] < due) make(p, b, b.done[i]++);
  }
  return b.age < lasts;
}
