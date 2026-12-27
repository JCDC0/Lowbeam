// @ts-check
/**
 * What stands at the water (pure): the weir where KUROGAWA leaves KUROSHIO DAM, the beach with its jetty and boat ramp, the drowned village, the
 * red footbridge over SUGI's gorge and the sluice gate at INAHO's mouth. Where each part stands, what of it is solid and what shines;
 * `src/world/build-waterside.js` draws them from the same numbers.
 */

/** @typedef {[number, number]} Spot */

/**
 * The weir: a horseshoe bent upstream. In its own frame +z is downstream and +x the left bank; `R` is the crest's radius, `spread` how far
 * round it goes to either side, `steps` its three terraces of `tread` meters. The arc's middle lies `mid` meters downstream of the chord.
 */
export const WEIR = { x: -626, z: -1064, yaw: Math.atan2(14, 66), R: 17, spread: 0.92, steps: 3, tread: 2.6, top: 10.3, piers: [-0.72, -0.36, 0, 0.36, 0.72] };
export const WEIR_MID = WEIR.R * Math.cos(WEIR.spread);

/** The jetty, its root on the beach and its heading out over the lake, and the boat ramp beside it. */
export const JETTY = { x: -613, z: -1190, yaw: Math.atan2(-0.66, -0.75), length: 34, half: 1.1 };
export const RAMP = { x: -629, z: -1173, yaw: JETTY.yaw, length: 24, half: 2.9 };
/** Rowing boats in the jetty's frame: [x, z, turn, afloat]. */
export const BOATS = [[2.3, 17, 0.06, 1], [-2.35, 21.5, -0.09, 1], [2.45, 25.5, -0.04, 1], [-7.5, -1.5, 1.1, 0], [-9.8, 0.6, 1.35, 0]];

/** The boathouse on the beach, open toward the lake and wide enough to drive through: posts at `half` and `deep`. */
export const SHED = { x: -583, z: -1201, yaw: JETTY.yaw, half: 3.9, deep: 3.4, eave: 3.3 };

/** What the lake left along its edge, half in the gravel: trunks [x, z, yaw, length, thickness] in the jetty's frame. */
export const DRIFT = [[8, -5, 1.2, 5.5, 0.42], [-12.5, -7, 1.75, 4.2, 0.34], [19, 3.5, 1.42, 6.5, 0.5], [-22, 1, 0.9, 3.4, 0.3]];

/** The drowned village: the torii faces the beach, the roofs and the fire watch tower stand round it, the poles walk in from the shore. */
export const TORII = { x: -668, z: -1226, yaw: Math.atan2(56, 30), half: 4.4 };
export const ROOFS = [
  { x: -694, z: -1205, yaw: 0.72, w: 13.5, d: 9.5, h: 5.6, y: -0.7, tilt: 0.035 },
  { x: -699, z: -1244, yaw: 1.95, w: 11, d: 8, h: 4.7, y: -2.5, tilt: -0.09 },
];
export const WATCH = { x: -655, z: -1247, yaw: 0.5, h: 7.4, lean: 0.13 };
export const POLES = { x: -574, z: -1222, dx: -13, dz: -4.6, n: 8, first: 7.6, last: 0.5 };

/** The footbridge over SUGI: its middle, its heading, half its span, and how far behind a tower its cables go into the ground. */
export const FOOTBRIDGE = { x: 1381, z: -1664, yaw: Math.atan2(0.745, -0.667), half: 17, sag: 1.1, tower: 7.6, back: 8.5, wide: 0.95 };
/** Its lanterns, meters along the deck from the middle. */
export const LANTERNS = [-14, -9.4, -4.7, 0, 4.7, 9.4, 14];

/** The sluice gate: `half` from the middle to a tower's, the leaf's lower and upper edge and the house's floor over the sea. */
export const GATE = { x: -892.95, z: 1823.5, yaw: Math.atan2(2, 17), half: 10.3, sill: 3.7, leaf: 7.7, floor: 15.4, top: 18.7, above: 6.6, below: 3, up: 13, down: 8 };

/**
 * @typedef {{
 *   level: number, low: number, ramp: number[][], jettyFeet: number[], shedY: number, boatsAt: number[], drift: number[][], stones: number[][], poles: { x: number, z: number, y0: number, y1: number, lean: number }[],
 *   bridge: { deck: number, feet: [number, number], anchors: [number, number] },
 *   circles: import('../scatter.js').Circle[], boxes: import('../scatter.js').Box[], lights: import('../scatter.js').BakeLight[],
 *   lamps: { hx: number, hy: number, hz: number, c: number[] }[], keep: number[][],
 * }} WatersideData
 */

/**
 * A place in the frame of something standing at (x, z) and turned by `yaw`.
 * @param {{ x: number, z: number, yaw: number }} at @param {number} lx @param {number} lz @returns {Spot}
 */
export function spot(at, lx, lz) {
  const c = Math.cos(at.yaw);
  const s = Math.sin(at.yaw);
  return [at.x + lx * c + lz * s, at.z - lx * s + lz * c];
}

/** The place on the weir `r` meters from the middle of its arc, `a` radians round from upstream, in its own frame. @param {number} r @param {number} a @returns {Spot} */
export const onArc = (r, a) => [r * Math.sin(a), WEIR_MID - r * Math.cos(a)];

/** The walkway over the weir: how high its planks lie at `a`. @param {number} a */
export const walkAt = (a) => WEIR.top + 0.75 * (1 - (a / WEIR.spread) ** 2);

/** The footbridge's planks `z` meters from its middle. @param {number} deck @param {number} z */
export const deckAt = (deck, z) => deck - FOOTBRIDGE.sag * (1 - (z / FOOTBRIDGE.half) ** 2);

/**
 * Everything at the water, or null where the lake has no level of its own.
 * @param {import('../ground.js').Ground} ground @returns {WatersideData | null}
 */
export function placeWaterside(ground) {
  const lake = ground.waters?.lakes.find((l) => l.id === 'reservoir');
  if (!lake) return null;
  const level = lake.level;
  const low = ground.waters.levelAt(...spot(WEIR, 0, 8));
  const hf = ground.hf;
  /** @type {WatersideData['circles']} */
  const circles = [];
  /** @type {WatersideData['boxes']} */
  const boxes = [];
  /** @type {WatersideData['lights']} */
  const lights = [];
  /** @type {WatersideData['lamps']} */
  const lamps = [];
  /** @type {number[][]} */
  const keep = [];
  const box = (/** @type {{ x: number, z: number, yaw: number }} */ at, /** @type {number} */ lx, /** @type {number} */ lz, /** @type {number} */ hx, /** @type {number} */ hz, /** @type {number} */ y0, /** @type {number} */ y1, turn = 0) => {
    const [x, z] = spot(at, lx, lz);
    boxes.push({ x, z, hx, hz, yaw: at.yaw + turn, y0, y1 });
  };
  const post = (/** @type {{ x: number, z: number, yaw: number }} */ at, /** @type {number} */ lx, /** @type {number} */ lz, /** @type {number} */ r, /** @type {number} */ y0, /** @type {number} */ y1) => {
    const [x, z] = spot(at, lx, lz);
    circles.push({ x, z, r, y0, y1 });
  };
  /** A lamp that lights what is round it and glows from afar. */
  const lamp = (/** @type {{ x: number, z: number, yaw: number }} */ at, /** @type {number} */ lx, /** @type {number} */ y, /** @type {number} */ lz, /** @type {number[]} */ c, /** @type {number} */ range, glow = true, spotted = 0) => {
    const [x, z] = spot(at, lx, lz);
    lights.push({ x, y, z, c, range, spot: spotted });
    // The glow hangs its lens 0.2 m under the head it is given.
    if (glow) lamps.push({ hx: x, hy: y + 0.2, hz: z, c });
  };

  const R = WEIR.R;
  const arcs = 9;
  for (let i = 0; i < arcs; i++) {
    const a = ((i + 0.5) / arcs) * 2 * WEIR.spread - WEIR.spread;
    const [lx, lz] = onArc(R - 1.2, a);
    box(WEIR, lx, lz, (R * WEIR.spread) / arcs + 0.1, 1.3, low - 3, level - 0.05, -a);
    const [wx, wz] = onArc(R + 0.75, a);
    box(WEIR, wx, wz, (R * WEIR.spread) / arcs + 0.2, 0.75, walkAt(a) - 0.4, walkAt(a) + 1.1, -a);
  }
  for (const side of [-1, 1]) {
    box(WEIR, side * 16, 5.6, 2.6, 9.6, low - 3, WEIR.top + 0.8);
    box(WEIR, side * 11, 10.2, 2.5, 5, low - 3, WEIR.top + 0.8);
    const [kx, kz] = spot(WEIR, side * 14, 5);
    keep.push([kx, kz, 13]);
  }
  // Down the river from the road's bridge one looks at the weir.
  for (const [x, z] of [[-592, -986], [-604, -996], [-601, -1012], [-606, -1028], [-611, -1044], [-632, -1042], [-629, -1022]]) keep.push([x, z, 10]);
  for (const a of WEIR.piers) {
    const [px, pz] = onArc(R + 0.75, a);
    post(WEIR, px, pz, 0.6, low - 3, walkAt(a));
    const [bx, bz] = onArc(R - 0.4, a);
    lamp(WEIR, bx, walkAt(a) - 0.75, bz, [2.1, 1.35, 0.62], 9.5, false);
  }
  post(WEIR, -15.6, 4.4, 2.5, low - 3, WEIR.top + 11);
  lamp(WEIR, -15.6, WEIR.top + 6.9, 4.4, [3.4, 2.2, 1.0], 24);

  /** @type {number[]} */
  const jettyFeet = [];
  for (let z = 2; z <= JETTY.length; z += 4) {
    const [x, zz] = spot(JETTY, 0, z);
    jettyFeet.push(Math.min(level - 1, hf.at(x, zz)) - 0.6);
  }
  box(JETTY, 0, JETTY.length / 2 + 1, JETTY.half, JETTY.length / 2 - 1, level - 3, level + 0.72);
  box(JETTY, 0, JETTY.length, 3.4, 1.6, level - 3, level + 0.72);
  post(JETTY, 2.9, JETTY.length + 1, 0.2, level - 3, level + 4);
  lamp(JETTY, 2.9, level + 3.55, JETTY.length + 0.35, [2.6, 1.55, 0.62], 15);
  /** The water or the gravel under each boat. @type {number[]} */
  const boatsAt = [];
  for (const [bx, bz, turn, afloat] of BOATS) {
    const [x, z] = spot(JETTY, bx, bz);
    const y = afloat ? level : hf.at(x, z);
    boatsAt.push(y);
    boxes.push({ x, z, hx: 0.75, hz: 2.1, yaw: JETTY.yaw + turn, y0: y - 0.4, y1: y + 0.65 });
  }
  const shedY = Math.max(...[-1, 1].flatMap((u) => [-1, 1].map((v) => hf.at(...spot(SHED, u * SHED.half, v * SHED.deep)))));
  for (const u of [-1, 1]) for (const v of [-1, 0, 1]) post(SHED, u * SHED.half, v * SHED.deep, 0.28, shedY - 2, shedY + SHED.eave);
  lamp(SHED, 0, shedY + 2.75, SHED.deep + 1.1, [3.4, 1.25, 0.5], 17);
  /** The ground under both ends of each trunk. */
  const drift = DRIFT.map(([x, z, turn, long]) => [-0.5, 0.5].map((k) => hf.at(...spot(JETTY, x + Math.sin(turn) * long * k, z + Math.cos(turn) * long * k))));
  DRIFT.forEach(([dx, dz, turn, long, thick], i) => {
    const [x, z] = spot(JETTY, dx, dz);
    boxes.push({ x, z, hx: thick / 2, hz: long / 2, yaw: JETTY.yaw + turn, y0: Math.min(...drift[i]) - 0.4, y1: Math.max(...drift[i]) + thick * 0.8 });
  });
  /** Stones along the water's edge: [x, z, ground, size, turn]. @type {number[][]} */
  const stones = [];
  for (let i = 0; i < 46; i++) {
    const [u, v] = [Math.sin(i * 12.9898) * 43758.5453, Math.sin(i * 78.233) * 24634.6345].map((s) => s - Math.floor(s));
    const [x, z] = spot(JETTY, u * 84 - 40, v * 9 - 2.5);
    const [rx, rz] = [Math.abs((x - RAMP.x) * Math.cos(RAMP.yaw) - (z - RAMP.z) * Math.sin(RAMP.yaw)), Math.abs(u * 84 - 40)];
    const h = hf.at(x, z);
    if (rx > RAMP.half + 0.8 && rz > JETTY.half + 0.5 && Math.abs(h - level) < 0.55) stones.push([x, z, h, 0.14 + 0.3 * u * v + 0.12 * v, i * 2.4]);
  }
  /** The ramp's concrete lies on the ground: its height across and along it. @type {number[][]} */
  const ramp = [];
  for (let i = 0; i <= 12; i++) {
    ramp.push([-1, 0, 1].map((k) => {
      const [x, z] = spot(RAMP, k * RAMP.half, (i / 12) * RAMP.length);
      return hf.at(x, z);
    }));
  }

  post(TORII, -TORII.half, 0, 0.7, level - 5, level + 3);
  post(TORII, TORII.half, 0, 0.7, level - 5, level + 3);
  lamp(TORII, 0, level + 1.05, 0, [4.6, 2.5, 0.85], 30);
  for (const r of ROOFS) {
    boxes.push({ x: r.x, z: r.z, hx: r.w * 0.38, hz: r.d * 0.32, yaw: r.yaw, y0: level - 5, y1: level + r.y + r.h * 0.7 });
  }
  circles.push({ x: WATCH.x, z: WATCH.z, r: 1.3, y0: level - 5, y1: level + WATCH.h });
  /** @type {WatersideData['poles']} */
  const poles = [];
  for (let i = 0; i < POLES.n; i++) {
    const t = i / (POLES.n - 1);
    const x = POLES.x + POLES.dx * i;
    const z = POLES.z + POLES.dz * i;
    const h = hf.at(x, z);
    const y1 = level + POLES.first + (POLES.last - POLES.first) * t ** 0.8;
    const y0 = Math.max(level - 2.5, h) - 0.8;
    poles.push({ x, z, y0, y1, lean: (i % 2 ? 1 : -1) * 0.02 * i });
    circles.push({ x, z, r: 0.2, y0, y1 });
  }
  if (lake.beach) keep.push([lake.beach.x + 8, lake.beach.z + 8, 34], [lake.beach.x + 16, lake.beach.z + 34, 24]);

  const towerFoot = (/** @type {number} */ z) => {
    const at = [-1.9, 0, 1.9].map((x) => hf.at(...spot(FOOTBRIDGE, x, z)));
    return /** @type {[number, number]} */ ([Math.min(...at), Math.max(...at)]);
  };
  const FB = FOOTBRIDGE;
  const [a, b] = [towerFoot(-FB.half), towerFoot(FB.half)];
  const deck = Math.max(a[1], b[1]) + 0.7;
  const anchors = /** @type {[number, number]} */ ([-1, 1].map((s) => hf.at(...spot(FB, 0, s * (FB.half + FB.back)))));
  [a, b].forEach((foot, i) => {
    const z = (i ? 1 : -1) * FB.half;
    for (const x of [-1.75, 1.75]) post(FB, x, z, 0.75, foot[0] - 2, deck + FB.tower);
    const [kx, kz] = spot(FB, 0, z * 1.3);
    keep.push([kx, kz, 9]);
    lamp(FB, 0, deck + 3.7, z, [2.4, 1.0, 0.42], 13);
  });
  LANTERNS.forEach((z, i) => lamp(FB, (i % 2 ? 1 : -1) * 0.9, deckAt(deck, z) - 1.35, z, i % 3 === 0 ? [4.2, 1.5, 0.55] : [2.2, 0.8, 0.3], i % 3 === 0 ? 25 : 10));

  const G = GATE;
  for (const side of [-1, 1]) {
    box(G, side * G.half, 0, 1.9, 2.3, -1, G.floor);
    box(G, side * (G.half - 0.9), -(G.up / 2 + 1), 0.55, G.up / 2, 1, G.above + 1);
    box(G, side * (G.half - 0.9), G.down / 2 + 1.6, 0.55, G.down / 2, 0, G.below + 2.6);
    const [kx, kz] = spot(G, side * 10, -4);
    keep.push([kx, kz, 11]);
    lamp(G, side * 4.2, G.floor - 0.75, 2.75, [4.6, 3.7, 2.3], 24, true, 1);
  }
  // And at the gate from the expressway.
  for (const [x, z] of [[-924, 1816], [-912, 1810], [-900, 1804], [-882, 1804], [-870, 1800], [-914, 1822]]) keep.push([x, z, 10]);
  box(G, 0, 0, G.half - 1.6, 0.8, G.sill - 0.6, G.leaf);
  lamp(G, 0, G.leaf + 2.4, 5, [3.0, 2.3, 1.3], 13, false);
  lamp(G, -G.half, G.top + 5.1, 0, [2.6, 0.16, 0.1], 7, false);

  return { level, low, ramp, jettyFeet, shedY, boatsAt, drift, stones, poles, bridge: { deck, feet: [a[0], b[0]], anchors }, circles, boxes, lights, lamps, keep };
}
