// @ts-check
/**
 * HANAMACHI's pagoda, 32 m, in a yard with a wall (0.84.0): where it stands, what of it is solid and what shines. Pure; `build-pagoda.js` draws it.
 */

/** Five storeys from the ground up: half the body, half the roof, the height of the eave and of the roof's top (m over the yard). */
export const STOREYS = [
  { body: 4.1, eave: 7.5, y0: 1.3, yEave: 5.7, yTop: 7.6 },
  { body: 3.6, eave: 6.8, y0: 7.3, yEave: 10.1, yTop: 11.8 },
  { body: 3.15, eave: 6.15, y0: 11.5, yEave: 14.1, yTop: 15.7 },
  { body: 2.75, eave: 5.5, y0: 15.4, yEave: 17.8, yTop: 19.3 },
  { body: 2.4, eave: 4.9, y0: 19, yEave: 21.3, yTop: 24.4 },
];
export const MAST_TOP = 32;
/** The yard's wall: half its side, its height, half the opening in front, a piece's length. */
export const YARD = { half: 18, wall: 1.9, gate: 3.6, piece: 3 };
const FLOOR_STEP = 3;

/**
 * @typedef {{ x: number, z: number, yaw: number, y0: number, y1: number, len: number }} WallPiece `y0` and `y1` the ground at its two ends
 * @typedef {{
 *   x: number, y: number, z: number, yaw: number, walls: WallPiece[], posts: [number, number, number][], floor: { n: number, step: number, y: number[] },
 *   circles: import('../scatter.js').Circle[], boxes: import('../scatter.js').Box[], lights: import('../scatter.js').BakeLight[], lamps: [number, number, number][]
 * }} PagodaData `floor.y` are the yard's heights on a lattice, row by row, in the pagoda's frame
 */

/** @param {import('../ground.js').Ground} ground @param {import('./quarter.js').QuarterDef} quarter @returns {PagodaData | null} */
export function placePagoda(ground, quarter) {
  if (!quarter.keep?.length) return null;
  const [x, z] = quarter.keep[0];
  let near = Infinity;
  let yaw = 0;
  for (const road of ground.roads.roads) {
    if (road.surface !== 'asphalt' || road.def.cls !== 'street') continue;
    const h = road.path.nearest(x, z);
    const d = Math.hypot(h.x - x, h.z - z);
    if (d < near) [near, yaw] = [d, Math.atan2(h.x - x, h.z - z)];
  }
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const at = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {[number, number]} */ ([x + u * c + v * s, z - u * s + v * c]);
  const land = (/** @type {number} */ u, /** @type {number} */ v) => ground.hf.at(...at(u, v));
  const y = Math.max(...[-7, 0, 7].flatMap((u) => [-7, 0, 7].map((v) => land(u, v))));

  /** @type {PagodaData} */
  const out = { x, y, z, yaw, walls: [], posts: [], floor: { n: 0, step: FLOOR_STEP, y: [] }, circles: [], boxes: [], lights: [], lamps: [] };
  const H = YARD.half;
  out.floor.n = Math.round((2 * H) / FLOOR_STEP) + 1;
  for (let j = 0; j < out.floor.n; j++) for (let i = 0; i < out.floor.n; i++) out.floor.y.push(land(-H + i * FLOOR_STEP, -H + j * FLOOR_STEP) - y);

  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (let k = 0; k < (2 * H) / YARD.piece; k++) {
      const m = -H + (k + 0.5) * YARD.piece;
      if (side === 0 && Math.abs(m) < YARD.gate + YARD.piece / 2 - 0.1) continue;
      const p = (/** @type {number} */ t) => [t * Math.cos(a) + H * Math.sin(a), -t * Math.sin(a) + H * Math.cos(a)];
      const [u, v] = p(m);
      const [y0, y1] = [land(...toPair(p(m - YARD.piece / 2))), land(...toPair(p(m + YARD.piece / 2)))];
      const [wx, wz] = at(u, v);
      out.walls.push({ x: u, z: v, yaw: a, y0: y0 - y, y1: y1 - y, len: YARD.piece });
      out.boxes.push({ x: wx, z: wz, hx: YARD.piece / 2, hz: 0.28, yaw: yaw + a, y0: Math.min(y0, y1) - 0.6, y1: Math.max(y0, y1) + YARD.wall });
    }
  }
  for (const e of [-1, 1]) {
    const [u, v] = [e * (YARD.gate + 0.6), H];
    const [wx, wz] = at(u, v);
    const h = land(u, v);
    out.posts.push([u, h - y, v]);
    out.circles.push({ x: wx, z: wz, r: 0.36, y0: h - 0.5, y1: h + 4.4 });
  }
  // The stone terrace, its steps and the body: nobody climbs up there.
  out.boxes.push({ x, z, hx: 6.2, hz: 6.2, yaw, y0: y - 1.5, y1: y + 1.3 }, { x, z, hx: STOREYS[0].body, hz: STOREYS[0].body, yaw, y0: y + 1.2, y1: y + 22 });
  const [sx, sz] = at(0, 7.1);
  out.boxes.push({ x: sx, z: sz, hx: 2, hz: 1, yaw, y0: y - 1, y1: y + 0.7 });
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    const [u, v] = [Math.sin(a) * 10.4, Math.cos(a) * 10.4];
    const [wx, wz] = at(u, v);
    const h = land(u, v);
    out.lamps.push([u, h - y, v]);
    out.circles.push({ x: wx, z: wz, r: 0.3, y0: h - 0.3, y1: h + 1.1 });
    out.lights.push({ x: wx, y: h + 1.7, z: wz, c: [1.9, 1.15, 0.5], range: 15 });
  }
  for (const [h, range] of [[8.6, 14], [16.6, 13]]) out.lights.push({ x: at(0, 6.4)[0], y: y + h, z: at(0, 6.4)[1], c: [1.3, 0.78, 0.36], range });
  return out;
}

/** @param {number[]} p @returns {[number, number]} */
const toPair = (p) => [p[0], p[1]];
