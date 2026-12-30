/**
 * Roadblocks and spike strips, in the line of Most Wanted (2005). Pure, no three.js: the director
 * decides when, these functions decide where, the sim parks the units, the renderer draws the cars
 * and the strip. A roadblock is two or three units parked across the road a few hundred meters
 * ahead with a gap to aim for; a spike strip lies across that gap and flattens the tires.
 */

import { UNIT_BY_ID } from './units.js';


/** A roadblock goes in this far to `far` meters ahead of the player, along their lane. */
const NEAR = 250;
const FAR = 400;
/** Meters before a bore's entry portal where a roadblock may stand instead of inside it. */
const PORTAL_BACK = 40;
/** Half the width of a road (m) from which on a car fits by one that stands across it. */
const NARROW = 3.6;
/** How many units across a roadblock (the road is split into this many slots plus the gap). */
const ACROSS = [2, 3];
/** A roadblock is not set up where the player could watch it happen. */
const SETUP_RANGE = 150;
/** Half the depth of a strip along the road, plus a wheel's reach, meters. */
const STRIP_DEPTH = 1.4;

/** What parks in a roadblock, the worst first: its length (m) and the heat it comes from. */
const BLOCKERS = /** @type {[string, number][]} */ ([['police-apc', 9], ['police-swat', 6], ['police-heavy', 5]]);

/**
 * The kind for a planned block: the worst one of the heat that leaves room to drive past, `GAP_LEAST` m, and does not stand in the next car.
 * @param {number} heat @param {{ units: any[], halfW?: number }} block
 */
export function blockKind(heat, block) {
  const slot = ((block.halfW ?? 6) * 2) / (block.units.length + 1);
  for (const [id, from] of BLOCKERS) {
    if (heat < from) continue;
    const over = /** @type {import('./units.js').Kind} */ (UNIT_BY_ID.get(id)).length - slot;
    if (id === 'police-heavy' || (slot - over / 2 >= GAP_LEAST && over <= 1.4)) return id;
  }
  return 'police';
}
const GAP_LEAST = 2.8;

/**
 * Where a roadblock should stand: across the road of the player's lane a few hundred meters
 * ahead, the units spread over its whole width with a gap at one end. Returns the lane, the arc
 * length, the road's center there and one spot per unit, or null when the lane ends first.
 * @param {{ lane: any, s: number, sample: (lane: any, s: number, out: any) => any, groundAt?: (x: number, z: number, y: number) => number }} ctx the player's
 *   lane and arc length, the net's sample, and the ground: near a crossing on a slope one side of the road is higher than the other
 * @param {number} heat the roadblock appears at heat 4 and up
 * @param {() => number} [rand] 0..1, Math.random by default
 */
export function planRoadblock(ctx, heat, rand = Math.random) {
  if (heat < 4) return null;
  const { lane, s, sample } = ctx;
  // Nobody parks across an alley, a plank way, a chute or a track: there is no room for a gap beside a car, and no Rhino goes into an alley.
  if (!lane || lane.road.hw < NARROW) return null;
  let ahead = s + NEAR + rand() * (FAR - NEAR);
  if (lane.closed) ahead %= lane.length;
  else if (ahead >= lane.length - 20) return null;
  const bores = lane.road?.bores;
  if (bores?.length) {
    const psOf = (/** @type {number} */ ls) => (lane.dir > 0 ? ls : (lane.closed ? (lane.length - ls) % lane.length : lane.length - ls));
    const lsOf = (/** @type {number} */ ps) => (lane.dir > 0 ? ps : (lane.closed ? (lane.length - ps) % lane.length : lane.length - ps));
    const ps = psOf(ahead);
    const inBore = bores.find((/** @type {{ from: number, to: number }} */ b) => (lane.dir > 0 ? ps >= b.from - PORTAL_BACK && ps <= b.to : ps >= b.from && ps <= b.to + PORTAL_BACK));
    if (inBore) {
      const targetPs = lane.dir > 0 ? inBore.from - PORTAL_BACK : inBore.to + PORTAL_BACK;
      ahead = lsOf(targetPs);
      if (lane.closed) ahead = ((ahead % lane.length) + lane.length) % lane.length;
      else if (ahead < 0 || ahead >= lane.length - 20 || ahead <= s) return null;
      const checkPs = psOf(ahead);
      if (bores.some((/** @type {{ from: number, to: number }} */ b) => checkPs >= b.from && checkPs <= b.to)) return null;
    }
  }
  const q = sample(lane, ahead, {});
  if (!q || q.tx === undefined) return null;
  // The lane sample sits `offset` to the left of the road's center: step back to the center.
  const off = lane.offset || 0;
  const cx = q.x - q.tz * off;
  const cz = q.z + q.tx * off;
  const count = ACROSS[Math.floor(rand() * ACROSS.length)];
  const halfW = lane.road.hw;
  const slots = count + 1;
  const step = (halfW * 2) / slots;
  // Lateral runs to the right of travel; the gap is the leftmost or the rightmost slot.
  const gapAtLeft = rand() < 0.5;
  const units = [];
  for (let i = 0; i < slots; i++) {
    if (gapAtLeft ? i === 0 : i === slots - 1) continue;
    const lateral = -halfW + (i + 0.5) * step;
    units.push({
      x: cx - q.tz * lateral,
      z: cz + q.tx * lateral,
      y: q.y,
      // Parked across the road, nose to the side of the gap.
      yaw: Math.atan2(q.tx, q.tz) + (gapAtLeft ? -Math.PI / 2 : Math.PI / 2),
      index: units.length,
    });
  }
  const gap = { side: gapAtLeft ? -1 : 1, half: step / 2 };

  // Barriers: 2.4 m wide folding sawhorse barriers across the road (axis nx, nz),
  // positioned at the edge of the gap and between units, clearing the gap and units.
  const BARRIER_W = 2.4;
  const halfBW = BARRIER_W / 2;
  const nx = -q.tz;
  const nz = q.tx;
  const yaw = Math.atan2(q.tx, q.tz);
  const ds = -2.2;
  const barriers = [];

  if (gapAtLeft) {
    const lat1 = -halfW + step + halfBW;
    if (lat1 + halfBW <= halfW + 0.05) {
      barriers.push({
        x: cx + nx * lat1 + q.tx * ds,
        z: cz + nz * lat1 + q.tz * ds,
        y: q.y,
        yaw, nx, nz, w: BARRIER_W, lateral: lat1, ds, index: 0,
      });
    }
    const lat2 = -halfW + 2 * step;
    if (lat2 - lat1 >= BARRIER_W - 0.1 && lat2 + halfBW <= halfW + 0.05) {
      barriers.push({
        x: cx + nx * lat2 + q.tx * ds,
        z: cz + nz * lat2 + q.tz * ds,
        y: q.y,
        yaw, nx, nz, w: BARRIER_W, lateral: lat2, ds, index: 1,
      });
    }
  } else {
    const lat1 = halfW - step - halfBW;
    if (lat1 - halfBW >= -halfW - 0.05) {
      barriers.push({
        x: cx + nx * lat1 + q.tx * ds,
        z: cz + nz * lat1 + q.tz * ds,
        y: q.y,
        yaw, nx, nz, w: BARRIER_W, lateral: lat1, ds, index: 0,
      });
    }
    const lat2 = halfW - 2 * step;
    if (lat1 - lat2 >= BARRIER_W - 0.1 && lat2 - halfBW >= -halfW - 0.05) {
      barriers.push({
        x: cx + nx * lat2 + q.tx * ds,
        z: cz + nz * lat2 + q.tz * ds,
        y: q.y,
        yaw, nx, nz, w: BARRIER_W, lateral: lat2, ds, index: 1,
      });
    }
  }

  if (ctx.groundAt) for (const o of [...units, ...barriers]) o.y = ctx.groundAt(o.x, o.z, q.y);
  return { lane, s: ahead, x: cx, z: cz, y: q.y, groundAt: ctx.groundAt, units, gap, barriers, tx: q.tx, tz: q.tz, halfW };
}

/**
 * Whether a roadblock should be laid right now: at heat 4 and up, none standing, and the last
 * one long enough ago.
 * @param {{ x: number, z: number }} player @param {{ x: number, z: number } | null} existing
 * @param {number} heat @param {number} minGap seconds left before another may go up
 */
export function shouldSetRoadblock(player, existing, heat, minGap) {
  if (heat < 4) return false;
  if (existing) return false;
  if (minGap > 0) return false;
  return true;
}

/** Whether the player is close enough to watch a roadblock being set up. @param {any} block @param {{x:number,z:number}} player */
export function tooNearBlock(block, player) {
  if (!block) return true;
  return Math.hypot(block.x - player.x, block.z - player.z) < SETUP_RANGE;
}

/**
 * Lays a spike strip across a roadblock's gap. Returns its center, its axis across the road
 * (`nx`, `nz`, pointing right of travel), its length, and the yaw of the road there: a model
 * turned by it faces along the road with its x axis across.
 * @param {any} block the roadblock @param {number} heat heat 4 and up get a strip
 */
export function planSpikes(block, heat) {
  if (!block || !block.gap) return null;
  if (heat < 4) return null;
  const halfW = block.halfW ?? (block.lane ? block.lane.road.hw : 5);
  const lateral = block.gap.side * (halfW - block.gap.half);
  const nx = -block.tz;
  const nz = block.tx;
  const len = block.gap.half * 2;
  return {
    x: block.x + nx * lateral,
    z: block.z + nz * lateral,
    y: block.groundAt ? block.groundAt(block.x + nx * lateral, block.z + nz * lateral, block.y) : block.y,
    nx, nz, len,
    yaw: Math.atan2(block.tx, block.tz),
  };
}

/** Whether the car is over the strip: within its length across the road and its depth along it. @param {any} strip @param {{x:number,z:number}} s */
export function hitSpikes(strip, s) {
  if (!strip) return false;
  const dx = s.x - strip.x;
  const dz = s.z - strip.z;
  const across = dx * strip.nx + dz * strip.nz;
  const along = -dx * strip.nz + dz * strip.nx;
  return Math.abs(across) < strip.len / 2 + 0.9 && Math.abs(along) < STRIP_DEPTH;
}
