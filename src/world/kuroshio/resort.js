/**
 * What Hoshi Island has besides its roads and town: the circuit's kerbs, start line, gantry, grandstands and pit building, and the Ferris
 * wheel on the shore of the resort. Pure lists, with their colliders and lights; `src/world/build-resort.js` draws them.
 */

/** Where the circuit's start line is, and a point on the coast road the wheel stands beside, toward the sea. */
const START = [1590, 2197];
const SHORE = [4180, 1950];
/** Meters: a kerb's width and the length of one of its blocks, and the widest bend that has kerbs. */
const KERB = { w: 1.1, block: 2, bend: 190, up: 0.05 };
/** The stands, on the right of the straight: how far their middle is from the road's edge, their size and their places from the start line. */
const STAND = { off: 21, deep: 14, long: 34, tall: 11, at: [-62, -24, 14, 52] };
const PITS = { off: 19, deep: 11, long: 72, tall: 8, at: 30 };
const GANTRY = { off: 1.6, post: 0.45, under: 6.4, tall: 2.2 };
export const WHEEL = { r: 27, hub: 31, off: 72, cabins: 18, leg: 12, deep: 7 };

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number }} Place
 * @typedef {{ start: Place & { hw: number }, stands: Place[], pits: Place, wheel: Place, kerbs: number[][], size: { stand: typeof STAND, pits: typeof PITS, gantry: typeof GANTRY },
 *   covers: (x: number, z: number) => boolean }} Resort `kerbs` are flat blocks, four corners each and 1 for a red one
 */

/**
 * @param {import('../ground.js').Ground} ground
 * @param {import('../scatter.js').Circle[]} circles @param {import('../scatter.js').Box[]} boxes @param {import('../scatter.js').BakeLight[]} lights
 * @returns {Resort}
 */
export function placeResort(ground, circles, boxes, lights) {
  const road = ground.roads.byId.get('circuit');
  const p = road.path;
  /** @param {number} s @param {number} d @param {number} [up] */
  const spot = (s, d, up = 0) => {
    const q = p.sample(p.wrapS(s));
    return { x: q.x + q.tz * d, y: road.heightAt(p.wrapS(s)) + up, z: q.z - q.tx * d, yaw: Math.atan2(q.tx, q.tz) };
  };
  const s0 = p.nearest(START[0], START[1]).s;
  const solid = (/** @type {Place} */ at, /** @type {number} */ hx, /** @type {number} */ hz, /** @type {number} */ tall) => boxes.push({ x: at.x, z: at.z, hx, hz, yaw: at.yaw, y0: at.y - 2, y1: at.y + tall });

  const start = { ...spot(s0, 0), hw: road.hw };
  for (const side of [1, -1]) {
    const post = spot(s0, side * (road.hw + GANTRY.off));
    circles.push({ x: post.x, z: post.z, r: GANTRY.post, y0: post.y - 1, y1: post.y + GANTRY.under + GANTRY.tall });
    const lamp = spot(s0 - 3, side * road.hw * 0.5);
    lights.push({ x: lamp.x, y: lamp.y + GANTRY.under - 0.4, z: lamp.z, c: [2.2, 2.5, 2.8], range: 24, spot: 0 });
  }
  const stands = STAND.at.map((s) => spot(s0 + s, -(road.hw + STAND.off)));
  for (const at of stands) {
    solid(at, STAND.deep / 2, STAND.long / 2, STAND.tall);
    lights.push({ x: at.x, y: at.y + STAND.tall - 2.2, z: at.z, c: [1.9, 1.7, 1.3], range: 24, spot: 0 });
  }
  const pits = spot(s0 + PITS.at, road.hw + PITS.off);
  solid(pits, PITS.deep / 2, PITS.long / 2, PITS.tall);
  for (const s of [-24, 0, 24]) {
    const lamp = spot(s0 + PITS.at + s, road.hw + PITS.off - PITS.deep / 2 - 3);
    lights.push({ x: lamp.x, y: lamp.y + 4, z: lamp.z, c: [2.2, 2.3, 2.1], range: 20, spot: 0 });
  }

  /** @type {number[][]} */
  const kerbs = [];
  const others = ground.roads.roads.filter((r) => r.id === 'paddock');
  for (let k = 0; k * KERB.block < p.length; k++) {
    const s = k * KERB.block;
    const [ax, az] = [p.sample(p.wrapS(s - 12)).tx, p.sample(p.wrapS(s - 12)).tz];
    const b = p.sample(p.wrapS(s + 12));
    if (24 / Math.max(1e-6, Math.acos(Math.min(1, ax * b.tx + az * b.tz))) > KERB.bend) continue;
    for (const side of [1, -1]) {
      const [near, far] = [side * (road.hw - 0.15), side * (road.hw - 0.15 + KERB.w)];
      const c = [spot(s, near, KERB.up), spot(s + KERB.block, near, KERB.up), spot(s + KERB.block, far, KERB.up), spot(s, far, KERB.up)];
      if (others.some((r) => { const h = r.path.nearest(c[2].x, c[2].z); return Math.hypot(h.x - c[2].x, h.z - c[2].z) < r.hw + 3; })) continue;
      kerbs.push([...(side > 0 ? c : c.reverse()).flatMap((v) => [v.x, v.y, v.z]), (k >> 1) % 2]);
    }
  }

  const shore = ground.roads.byId.get('shima');
  const at = shore.path.nearest(SHORE[0], SHORE[1]).s;
  const q = shore.path.sample(at);
  const [x, z] = [q.x - q.tz * WHEEL.off, q.z + q.tx * WHEEL.off];
  const wheel = { x, y: ground.at(x, z).h, z, yaw: Math.atan2(q.tx, q.tz) };
  const [sin, cos] = [Math.sin(wheel.yaw), Math.cos(wheel.yaw)];
  for (const u of [-1, 1]) {
    for (const v of [-1, 1]) {
      const [lx, lz] = [u * WHEEL.deep, v * WHEEL.leg];
      circles.push({ x: x + lx * cos + lz * sin, z: z - lx * sin + lz * cos, r: 0.8, y0: wheel.y - 2, y1: wheel.y + WHEEL.hub });
    }
  }
  lights.push({ x, y: wheel.y + 6, z, c: [2.6, 0.7, 2.4], range: 40, spot: 0 });

  const keep = [...stands.map((s) => [s.x, s.z, 24]), [pits.x, pits.z, 42], [x, z, 34]];
  return {
    start, stands, pits, wheel, kerbs, size: { stand: STAND, pits: PITS, gantry: GANTRY },
    covers: (cx, cz) => keep.some((k) => (k[0] - cx) ** 2 + (k[1] - cz) ** 2 < k[2] ** 2),
  };
}
