/**
 * Landmark lots and the models standing on them (the police headquarters, the garages, the
 * hideouts, the hiding spots). Pure: where a model sits and faces, and its colliders and lights in world space, so
 * the scatter can add them before the light pools are built. The meshes are made in models.js.
 *
 * A model (assets/models/<name>.json, exported by tools/blender/kit.py) is authored with its front
 * toward +z; on its lot the front faces the road.
 */

/**
 * @typedef {{ name: string, size: number[], materials: { name: string, color: number, tex: string, emissive: boolean }[],
 *   groups: { material: number, start: number, count: number }[], position: number[], normal: number[], uv: number[],
 *   colliders: { x: number, z: number, hx: number, hz: number, y0: number, y1: number, yaw?: number, sight?: number }[],
 *   lights: { x: number, y: number, z: number, c: number[], range: number, spot: number, flicker?: boolean }[] }} ModelData
 *   a collider with `sight` only hides a car from the police: its y1 lies under the ground, where no car meets it
 * @typedef {import('./ground.js').Pad & { lot: import('./layout.js').Lot }} LotPad
 */

/** Where a lot's model stands: its origin, the yaw that turns its front to the road, and its climb a meter along the model's x. @param {LotPad} pad */
export function lotFrame(pad) {
  const yaw = Math.atan2(-pad.vx, -pad.vz);
  return { x: pad.cx, y: pad.h, z: pad.cz, yaw, rise: pad.rise ? pad.rise * (Math.cos(yaw) * pad.ux - Math.sin(yaw) * pad.uz) : 0 };
}

/** The height of a lot's floor `x` meters along its model. @param {{ y: number, rise: number }} f @param {number} x */
export const floorOf = (f, x) => f.y + f.rise * x;

/**
 * A point of the model in world space. @param {{ x: number, z: number, yaw: number }} f
 * @param {number} x @param {number} z
 */
export function toWorld(f, x, z) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.x + x * c + z * s, f.z - x * s + z * c];
}

/**
 * Colliders and lights of every lot whose model is loaded, in world space.
 * @param {LotPad[]} lots @param {Record<string, ModelData>} models
 */
export function lotContents(lots, models) {
  /** @type {import('./scatter.js').Box[]} */
  const boxes = [];
  /** @type {import('./scatter.js').BakeLight[]} */
  const lights = [];
  for (const pad of lots) {
    const m = models[pad.lot.model];
    if (!m) continue;
    addContents(lotFrame(pad), m, boxes, lights);
  }
  return { boxes, lights };
}

/**
 * Adds the colliders and lights of a model standing at `f`, in world space.
 * @param {{ x: number, y: number, z: number, yaw: number, rise?: number }} f @param {ModelData} m
 * @param {import('./scatter.js').Box[]} boxes @param {import('./scatter.js').BakeLight[]} lights
 */
export function addContents(f, m, boxes, lights) {
  const rise = f.rise || 0;
  for (const c of m.colliders) {
    const [x, z] = toWorld(f, c.x, c.z);
    const y = f.y + rise * c.x;
    /** @type {import('./scatter.js').Box} */
    const box = { x, z, hx: c.hx, hz: c.hz, yaw: f.yaw + (c.yaw || 0), y0: y + c.y0, y1: y + c.y1 };
    // A level box under a long wall on a slope left its lower end open. Roofs keep their headroom.
    if (rise && c.y0 < 2) box.y0 = y + c.y0 - Math.abs(rise) * (c.hx * Math.abs(Math.cos(c.yaw || 0)) + c.hz * Math.abs(Math.sin(c.yaw || 0)));
    if (c.sight !== undefined) box.sight = y + c.sight;
    boxes.push(box);
  }
  for (const l of m.lights) {
    const [x, z] = toWorld(f, l.x, l.z);
    lights.push({ x, y: f.y + rise * l.x + l.y, z, c: l.c, range: l.range, spot: l.spot || 0, ...(l.flicker && { flicker: true }) });
  }
}

/**
 * Where a police car stands in each bay of a station's forecourt, in the model's own coordinates
 * (x to the right, z toward the street; the cars face the street, backed against the wheel stops).
 * Read from `tools/blender/police_station.py` (three bays, x -11.6, -8.8, -6.0, z 4.0 to 10.0) and
 * `police_hq.py` (the five shutters of the motor pool at z -14, a car just outside each).
 * @type {Record<string, number[][]>}
 */
const POLICE_BAYS = {
  police_station: [[-11.6, 7.2], [-8.8, 7.2], [-6.0, 7.2]],
  police_hq: [26.4, 33.2, 40, 46.8, 53.6].map((x) => [x, -10.5]),
};

/**
 * The bays of a police lot in world space, each a car's center, ground height and the yaw that
 * points its nose at the street. Empty for a lot with no bays (a garage, a hideout). B5 dispatches
 * the units from them.
 * @param {LotPad} pad
 * @returns {{ x: number, y: number, z: number, yaw: number }[]}
 */
export function lotBays(pad) {
  const f = lotFrame(pad);
  return (POLICE_BAYS[pad.lot.model] || []).map(([bx, bz]) => {
    const [x, z] = toWorld(f, bx, bz);
    return { x, y: floorOf(f, bx), z, yaw: f.yaw };
  });
}

/** A garage and a hideout are seen from this far along their road, meters. */
export const LOT_SIGHT = 130;

/** Places along the road a pit is seen from, whatever way the road bends (m). */
const PIT_FROM = [-60, -50, -40, 40, 50, 60];

/** Whether (x, z) lies on the line from the road, `ahead` m along it, to a pit. @param {LotPad} pad @param {number} ahead @param {number} x @param {number} z */
function between(pad, ahead, x, z) {
  const s = pad.s + ahead;
  if (s < 0 || s > pad.road.path.length) return false;
  const q = pad.road.path.sample(s);
  const side = Math.sign((q.x - pad.cx) * pad.ux + (q.z - pad.cz) * pad.uz) || 1;
  const [ex, ez] = [pad.cx + pad.ux * side * 9 - q.x, pad.cz + pad.uz * side * 9 - q.z];
  const t = Math.min(1, Math.max(0, ((x - q.x) * ex + (z - q.z) * ez) / (ex * ex + ez * ez)));
  return Math.hypot(x - q.x - ex * t, z - q.z - ez * t) < 7;
}

/** The way into a hiding spot begins this far beside its yard, meters. */
const RUN_IN = 22;

/** Whether (x, z) lies between a lot and its road, or beside that, where a car turns in. @param {LotPad} pad @param {number} x @param {number} z */
export function inRunIn(pad, x, z) {
  const v = (x - pad.cx) * pad.vx + (z - pad.cz) * pad.vz;
  return Math.abs((x - pad.cx) * pad.ux + (z - pad.cz) * pad.uz) < pad.hw + RUN_IN && v > -pad.hd - 6 && v < 0;
}

/**
 * Whether a tree or a house at (x, z) would hide a garage or a hideout from a driver on its road (a wedge from the lot that narrows to the road's
 * edge), or stand in the way into a hiding spot.
 * @param {LotPad[]} lots @param {number} x @param {number} z
 */
export function hidesLot(lots, x, z) {
  return lots.some((pad) => {
    if (pad.lot.kind !== 'garage' && pad.lot.kind !== 'hideout' && pad.lot.kind !== 'hide') return false;
    const dx = x - pad.cx;
    const dz = z - pad.cz;
    if (pad.lot.kind === 'hide') return inRunIn(pad, x, z);
    if (pad.lot.slope && Math.hypot(dx, dz) < 75 && PIT_FROM.some((s) => between(pad, s, x, z))) return true;
    const u = Math.abs(dx * pad.ux + dz * pad.uz);
    if (u > LOT_SIGHT) return false;
    const v = dx * pad.vx + dz * pad.vz;
    return v > -pad.hd - 6 && v < pad.hd * (1 - u / LOT_SIGHT) + 2;
  });
}

/** A box of a model that begins this high over its ground is a roof: a car drives under it, and nothing sees it from above. */
const ROOF_FROM = 2;

/**
 * The roofs of the lots, for the rain (`rain-cover.js`).
 * @param {LotPad[]} lots @param {Record<string, ModelData>} models
 * @returns {import('./rain-cover.js').Roof[]}
 */
export function lotRoofs(lots, models) {
  return lots.flatMap((pad) => {
    const f = lotFrame(pad);
    return (models[pad.lot.model]?.colliders ?? []).filter((c) => c.y0 > ROOF_FROM).map((c) => {
      const [x, z] = toWorld(f, c.x, c.z);
      const yaw = f.yaw + (c.yaw || 0);
      return { x, z, ax: Math.cos(yaw), az: -Math.sin(yaw), bx: Math.sin(yaw), bz: Math.cos(yaw), ha: c.hx, hb: c.hz, top: f.y + f.rise * c.x + c.y1 };
    });
  });
}

/** A hiding spot's bay: all eight models of `tools/blender/hiding_spots.py` share one plan, turned 50 degrees off the road. */
const HIDE_BAY = { x: 4.45, z: -2.14, hx: 2.5, hz: 3.3, out: (-40 * Math.PI) / 180 };

/**
 * The space inside each model where a car counts as in it, in the lot's own frame (x along the road the way its near lane goes, z
 * toward the road): the middle, `out` the heading that leads out (0 faces the road), and the half sizes across that heading (hx) and
 * along it (hz). A garage is open at both ends, along x either way.
 * @type {Record<string, { x: number, z: number, hx: number, hz: number, out: number }>}
 */
export const BAYS = {
  garage: { x: 0, z: 7, hx: 3.4, hz: 10, out: Math.PI / 2 },
  garage_pit: { x: 0, z: 0.9, hx: 4.3, hz: 8.5, out: Math.PI / 2 },
  hideout: { x: -4, z: -4.25, hx: 14, hz: 11.2, out: 0 },
  hideout_barn: { x: -4, z: -4.25, hx: 14, hz: 11.2, out: 0 },
  hide_containers: HIDE_BAY,
  hide_carwash: HIDE_BAY,
  hide_barn: HIDE_BAY,
  hide_boatshed: HIDE_BAY,
  hide_tarp: HIDE_BAY,
  hide_carport: HIDE_BAY,
  hide_timber: HIDE_BAY,
  hide_petrol: HIDE_BAY,
};

/**
 * The bay a car at (x, z) stands in, or null. `kind` is the lot's: 'garage', 'hideout' or 'hide'.
 * @param {LotPad[]} lots @param {number} x @param {number} z
 * @returns {{ pad: LotPad, lot: import('./layout.js').Lot, kind: string } | null}
 */
export function bayAt(lots, x, z) {
  for (const pad of lots) {
    const b = BAYS[pad.lot.model];
    if (!b || Math.abs(x - pad.cx) > 40 || Math.abs(z - pad.cz) > 40) continue;
    const f = lotFrame(pad);
    const [bx, bz] = toWorld(f, b.x, b.z);
    const yaw = f.yaw + b.out;
    const [dx, dz] = [x - bx, z - bz];
    if (Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) <= b.hx && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) <= b.hz) return { pad, lot: pad.lot, kind: pad.lot.kind };
  }
  return null;
}
