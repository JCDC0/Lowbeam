/**
 * What Route 1 has besides tarmac: the concrete barrier down the median, steel guard rails
 * along both outer edges, and the three toll plazas. Pure: positions, sizes and colliders
 * only; build-highway.js turns them into meshes. Walls and rails leave gaps where a ramp
 * or a forecourt meets the road, and nothing is built through a plaza.
 */

import { SKIRT } from './roads.js';
import { padDistance } from './ground.js';
import * as layout from './layout.js';
import { CITY, PLAZA_ISLAND, TOLLS } from './layout.js';
import { inStretch } from './merge.js';
import { placeGantries } from './gantries.js';

/** Meters of barrier or rail per segment (and per collider box). */
export const SEGMENT = 6;
/** Half the width of a plaza's canopy and the length of the stretch it replaces, meters. */
export const PLAZA = { half: 15.5, reach: 24, openRail: 52 };
/**
 * A plaza's islands, from the Shuto Expressway's: the island runs `island` meters each way from the
 * canopy with an impact cushion (`cushion` deep) on its approach nose; the median island is longer.
 * Light masts stand on the median `mast` meters out, `mastH` tall. ETC lanes are painted blue for
 * `paint` meters before the island nose.
 */
export const PLAZA_PARTS = { island: 11, cushion: 1.2, median: 13, mast: 18, mastH: 19, paint: [10, 46] };
export const BARRIER = { halfBase: 0.31, halfTop: 0.12, height: 0.82 };
export const RAIL = { offset: 0.9, low: 0.55, high: 0.86 };
/** Minimum surviving guard-rail run between two gaps, and maximum unblocked gap to close, meters. */
export const RAIL_MIN_RUN = 36;
export const RAIL_MAX_GAP = 48;
/** Lane width on Route 1 and the lanes in a carriageway. */
const LANES = 3;
/** Meters past the painted gore before the carriageway's rail starts again. */
const RAIL_GAP = 30;
/** A ramp's outer rail stops this far from the end where it meets an avenue. */
const RAMP_RAIL_END = 26;

/**
 * @typedef {{ x: number, z: number, y: number, yaw: number, len: number, chunk: number, rise?: number, ends?: number, outDir?: 1 | -1 }} Segment
 * `rise` is what the road climbs a meter there: the pieces are drawn along it, or a barrier on a climb is a staircase.
 * @typedef {{ x: number, z: number, y: number, yaw: number, len: number, chunk: number, want: boolean, blocked: boolean, outDir: 1 | -1, rise?: number }} RailSlot
 * @typedef {{
 *   toll: typeof TOLLS[number], x: number, z: number, y: number, yaw: number,
 *   carriageway: number, laneWidth: number, lanes: { u: number, cash: boolean, sign: 'etc' | 'mixed' | 'cash' }[],
 *   dividers: number[], paint: PaintStrip[]
 * }} Plaza
 * @typedef {{ hw: number, pts: { x: number, y: number, z: number, lx: number, lz: number, s: number, w: number }[] }} PaintStrip
 *   `w` is the painted half width at that point, narrowing with the lane as the plaza's widening eases off
 */

/**
 * Cleans one continuous rail line: closes unblocked gaps shorter than `maxGap` between two runs,
 * removes surviving runs shorter than `minRun`, and marks every free end (`1` at -Z, `2` at +Z).
 * @param {RailSlot[]} slots
 * @param {{ closed?: boolean, minRun?: number, maxGap?: number }} [opts]
 * @returns {Segment[]}
 */
export function cleanRailTrack(slots, { closed = false, minRun = RAIL_MIN_RUN, maxGap = RAIL_MAX_GAP } = {}) {
  const n = slots.length;
  if (!n) return [];
  const present = slots.map((s) => s.want && !s.blocked);
  if (!present.some(Boolean)) return [];

  /** @param {boolean} val */
  const runsOf = (val) => {
    /** @type {{ start: number, count: number, len: number, blocked: boolean }[]} */
    const out = [];
    if (closed && present.every((p) => p === val)) {
      let len = 0;
      let blocked = false;
      for (let i = 0; i < n; i++) {
        len += slots[i].len;
        if (slots[i].blocked) blocked = true;
      }
      return [{ start: 0, count: n, len, blocked }];
    }
    let shift = 0;
    if (closed) {
      const flip = present.findIndex((p) => p !== val);
      if (flip >= 0) shift = flip;
    }
    let runStart = -1;
    let count = 0;
    let len = 0;
    let blocked = false;
    for (let k = 0; k <= n; k++) {
      const i = (shift + k) % n;
      const match = k < n && present[i] === val;
      if (match) {
        if (runStart < 0) {
          runStart = i;
          count = 0;
          len = 0;
          blocked = false;
        }
        count++;
        len += slots[i].len;
        if (slots[i].blocked) blocked = true;
      } else if (runStart >= 0) {
        out.push({ start: runStart, count, len, blocked });
        runStart = -1;
      }
    }
    return out;
  };

  for (const gap of runsOf(false)) {
    if (gap.blocked || gap.len >= maxGap) continue;
    const end = (gap.start + gap.count - 1) % n;
    const internal = closed || (gap.start > 0 && end < n - 1);
    if (!internal) continue;
    for (let k = 0; k < gap.count; k++) present[(gap.start + k) % n] = true;
  }

  for (const run of runsOf(true)) {
    if (run.len >= minRun) continue;
    for (let k = 0; k < run.count; k++) present[(run.start + k) % n] = false;
  }

  /** @type {Segment[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!present[i]) continue;
    const hasPrev = closed ? present[(i - 1 + n) % n] : i > 0 && present[i - 1];
    const hasNext = closed ? present[(i + 1) % n] : i + 1 < n && present[i + 1];
    const ends = (hasPrev ? 0 : 1) | (hasNext ? 0 : 2);
    const s = slots[i];
    out.push({ x: s.x, z: s.z, y: s.y, yaw: s.yaw, len: s.len, chunk: s.chunk, ends, outDir: s.outDir, rise: s.rise });
  }
  return out;
}

/**
 * @param {import('./ground.js').Ground} ground
 * @param {import('./scatter.js').Box[]} boxes @param {import('./scatter.js').Circle[]} circles
 * @param {import('./scatter.js').BakeLight[]} lights
 */
export function placeHighway(ground, boxes, circles, lights, deadEnds = placeDeadEndBoards(ground)) {
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  // The carriageway's rail stops where a slip road runs along its edge and stays open past
  // the painted gore, until the ramp is far enough away for a rail to fit between them.
  const rampOpen = (roadId, s) => {
    const road = ground.roads.byId.get(roadId);
    if (!road) return false;
    const p = road.path;
    for (const r of ground.roads.roads) {
      const g = r.def.slip;
      if (!g || g.carriageId !== roadId) continue;
      const range = g.kind === 'exit' ? [g.attach[0] - 6, g.nose + g.gore + RAIL_GAP] : [g.nose - g.gore - RAIL_GAP, g.attach[1] + 6];
      if (inStretch(p.wrapS(s), range, p.length, p.closed)) return true;
    }
    return false;
  };

  // A road's last segment runs up to half its length past the road's end: at a T junction that is into
  // the road it meets, so there it is left out.
  const intoCross = (road, s, x, z, y, tx, tz) => !road.path.closed && s + SEGMENT > road.path.length
    && ground.roads.carriageway(x + (tx * SEGMENT) / 2, z + (tz * SEGMENT) / 2, 0.3, y, road, 2);

  /** @type {Plaza[]} */
  const plazas = TOLLS.map((toll) => {
    const roadId = toll.road ? `${toll.road}-f` : 'c1-f';
    const targetFwd = /** @type {import('./roads.js').Road} */ (ground.roads.byId.get(roadId));
    const h = targetFwd.path.nearest(toll.x, toll.z);
    const tHw = targetFwd.hwAt(h.s);
    const tHalf = /** @type {number} */ (targetFwd.def.median ?? 3.2) / 2 + tHw;
    const nLanes = targetFwd.def.lanes || LANES;
    const tLaneWidth = (tHw * 2) / nLanes;
    targetFwd.path.sample(h.s, q);
    const x = q.x - q.tz * tHalf;
    const z = q.z + q.tx * tHalf;
    const lanes = [];
    const paint = [];
    const exp = toll.road || 'c1';
    for (const side of [1, -1]) {
      const road = /** @type {import('./roads.js').Road} */ (ground.roads.byId.get(`${exp}-${side > 0 ? 'f' : 'r'}`));
      for (let i = 0; i < nLanes; i++) {
        const u = side * tHalf + (i - (nLanes - 1) / 2) * tLaneWidth;
        // k counts from the median out: the outer lane takes cash (一般), the one inside it both.
        const k = side > 0 ? i : nLanes - 1 - i;
        /** @type {'etc' | 'mixed' | 'cash'} */
        const sign = k === nLanes - 1 ? (nLanes > 2 ? 'cash' : 'mixed') : k === nLanes - 2 && nLanes > 2 ? 'mixed' : 'etc';
        lanes.push({ u, cash: k === nLanes - 1, sign });
        if (sign === 'etc') paint.push(paintStrip(road, x + Math.cos(Math.atan2(q.tx, q.tz)) * u, z - Math.sin(Math.atan2(q.tx, q.tz)) * u, tLaneWidth / 2 - 0.35));
      }
    }
    const dividers = [];
    for (const side of [1, -1]) for (let k = 1; k < nLanes; k++) dividers.push(side * tHalf + (k - nLanes / 2) * tLaneWidth);
    return {
      toll, x, z, y: targetFwd.heightAt(h.s), yaw: Math.atan2(q.tx, q.tz), carriageway: tHalf, laneWidth: tLaneWidth, lanes, dividers, paint,
      s: h.s,
    };
  });
  const inPlaza = (x, z, reach) => plazas.some((pl) => Math.hypot(pl.x - x, pl.z - z) < reach);

  /** @type {Segment[]} */
  const barrier = [];
  /** @type {Segment[]} */
  const rawRails = [];
  /** @type {Segment[]} */
  const rails = [];
  const onBridge = (road, s) => (road.lifted && road.liftAt(s) > 1.2) || (road.riverSpans !== null && road.riverSpanAt(s) !== null);
  const chunkOf = (s) => Math.floor(s / 180);
  const riseAt = (/** @type {import('./roads.js').Road} */ road, /** @type {number} */ s) => {
    const [a, b] = road.path.closed ? [s - SEGMENT / 2, s + SEGMENT / 2] : [Math.max(0, s - SEGMENT / 2), Math.min(road.path.length, s + SEGMENT / 2)];
    return (road.heightAt(b) - road.heightAt(a)) / (b - a);
  };
  /** @param {RailSlot[]} slots @param {boolean} closed */
  const commitTrack = (slots, closed) => {
    for (const seg of cleanRailTrack(slots, { closed })) rawRails.push(seg);
  };

  // The Kurogane Line (c3) needs its median barrier as much as Route 1: without it a car drove
  // onto the decked-over median and, where the ramps fork at its ends, fell through (0.9.81).
  for (const exp of ['c1', 'c2', 'c3']) {
    const fwd = /** @type {import('./roads.js').Road} */ (ground.roads.byId.get(`${exp}-f`));
    const rev = /** @type {import('./roads.js').Road} */ (ground.roads.byId.get(`${exp}-r`));
    if (!fwd || !rev) continue;
    const median = /** @type {number} */ (fwd.def.median ?? 3.2) / 2;
    const p = fwd.path;
    const chunkBase = { c1: 0, c2: 5000, c3: 7000 }[exp];
    /** @type {RailSlot[]} */
    const fwdSlots = [];
    /** @type {RailSlot[]} */
    const revSlots = [];

    for (let s = 0; s < p.length - SEGMENT / 2; s += SEGMENT) {
      const mid = s + SEGMENT / 2;
      p.sample(mid, q);
      const yaw = Math.atan2(q.tx, q.tz);
      const y = fwd.heightAt(mid);
      const chunk = chunkBase + chunkOf(mid);
      // hwAt, not hw: through a toll plaza the carriageway widens outward from the median.
      const half = median + fwd.hwAt(mid);
      const mx = q.x - q.tz * half;
      const mz = q.z + q.tx * half;
      if (!inPlaza(mx, mz, PLAZA.reach) && !intoCross(fwd, s, mx, mz, y, q.tx, q.tz) && !(fwd.bores.length && fwd.boreAt(mid))) {
        barrier.push({ x: mx, z: mz, y, yaw, len: SEGMENT, chunk, rise: riseAt(fwd, mid) });
        boxes.push({ x: mx, z: mz, hx: BARRIER.halfBase, hz: SEGMENT / 2, yaw, y0: y - 0.4, y1: y + BARRIER.height });
      }

      const edge = fwd.hwAt(mid) + RAIL.offset;
      const lx = q.tz;
      const lz = -q.tx;
      const rx = q.x + lx * edge;
      const rz = q.z + lz * edge;
      // On a viaduct the deck's parapet takes the rail's place.
      const onDeck = onBridge(fwd, mid);
      const inBoreF = fwd.bores.length > 0 && fwd.boreAt(mid);
      fwdSlots.push(makeRailSlot(ground, hit, rx, rz, y, yaw, chunk, true, onDeck || inBoreF || inPlaza(rx, rz, PLAZA.openRail) || rampOpen(`${exp}-f`, mid) || intoCross(fwd, s, rx, rz, y, q.tx, q.tz), 1, undefined, riseAt(fwd, mid)));
      const rp = rev.path.nearest(mx - q.tz * (median + rev.hw), mz + q.tx * (median + rev.hw));
      rev.path.sample(rp.s, q);
      const rEdge = rev.hwAt(rp.s) + RAIL.offset;
      const ox = q.x + q.tz * rEdge;
      const oz = q.z - q.tx * rEdge;
      const inBoreR = rev.bores.length > 0 && rev.boreAt(rp.s);
      revSlots.push(makeRailSlot(ground, hit, ox, oz, rev.heightAt(rp.s), Math.atan2(q.tx, q.tz), chunk + 10000, true, onBridge(rev, rp.s) || inBoreR || inPlaza(ox, oz, PLAZA.openRail) || rampOpen(`${exp}-r`, rp.s), 1, undefined, riseAt(rev, rp.s)));
    }
    commitTrack(fwdSlots, p.closed);
    revSlots.reverse();
    commitTrack(revSlots, rev.path.closed);

    // A deck that ends in the air, where its ramps fork, gets a nose: the barrier run to the very
    // end and on into the fork, so no car slips past its last segment and off the edge.
    if (!p.closed && fwd.lifted) {
      for (const [s, dir] of [[0, -1], [p.length, 1]]) {
        if (fwd.liftAt(s) < 2) continue;
        p.sample(s, q);
        const yaw = Math.atan2(q.tx, q.tz);
        const y = fwd.heightAt(s);
        const len = SEGMENT * 1.5;
        const along = dir * (len / 2 - SEGMENT / 2);
        const mx = q.x - q.tz * (median + fwd.hwAt(s)) + q.tx * along;
        const mz = q.z + q.tx * (median + fwd.hwAt(s)) + q.tz * along;
        barrier.push({ x: mx, z: mz, y, yaw, len, chunk: chunkBase + chunkOf(s) });
        boxes.push({ x: mx, z: mz, hx: BARRIER.halfBase, hz: len / 2, yaw, y0: y - 0.4, y1: y + BARRIER.height });
      }
    }
  }

  // Between a plaza's median island and the first piece of the barrier a car slipped over to the other side.
  for (const pl of plazas) {
    const [from, to] = [PLAZA_PARTS.median + PLAZA_PARTS.cushion, PLAZA.reach + SEGMENT / 2 + 1];
    for (const dir of [-1, 1]) {
      const at = (dir * (from + to)) / 2;
      const [x, z] = [pl.x + Math.sin(pl.yaw) * at, pl.z + Math.cos(pl.yaw) * at];
      barrier.push({ x, z, y: pl.y, yaw: pl.yaw, len: to - from, chunk: 9000 });
      boxes.push({ x, z, hx: BARRIER.halfBase, hz: (to - from) / 2, yaw: pl.yaw, y0: pl.y - 0.4, y1: pl.y + BARRIER.height });
    }
  }

  const inTown = (x, z) => x > CITY.x0 && x < CITY.x1 && z > CITY.z0 && z < CITY.z1;
  let ruralRoadIndex = 0;
  for (const road of ground.roads.roads) {
    if (road.def.cls !== 'mountain' && road.def.cls !== 'forest' && road.def.cls !== 'arterial') continue;
    if (road.walkKind || road.def.ford || road.surface === 'riverbed' || road.surface === 'ford' || road.def.lowBridge || /** @type {any} */ (road.def).rampLift) continue;
    const p = road.path;
    const hw = road.hw;
    const edge = hw + RAIL.offset;
    ruralRoadIndex++;
    const chunkBase = 20000 + ruralRoadIndex * 200;

    for (const side of /** @type {(1 | -1)[]} */ ([1, -1])) {
      /** @type {RailSlot[]} */
      const slots = [];
      for (let s = 0; s < p.length - SEGMENT / 2; s += SEGMENT) {
        const mid = s + SEGMENT / 2;
        p.sample(mid, q);
        const blocked = (road.def.cls === 'arterial' && inTown(q.x, q.z)) || onBridge(road, mid) || (road.bores.length > 0 && road.boreAt(mid)) || !!ground.waters?.inParapetSpan(road.id, mid);
        const y = road.heightAt(mid, side * edge);
        const yaw = Math.atan2(q.tx, q.tz);
        const chunk = chunkBase + chunkOf(mid) + (side > 0 ? 0 : 100);
        const lx = q.tz * side;
        const lz = -q.tx * side;
        const rx = q.x + lx * edge;
        const rz = q.z + lz * edge;
        const probeX = q.x + lx * (hw + 14);
        const probeZ = q.z + lz * (hw + 14);
        const gh = ground.hf.at(probeX, probeZ);
        slots.push(makeRailSlot(ground, hit, rx, rz, y, yaw, chunk, Math.abs(y - gh) > 1.5, blocked, side));
      }
      commitTrack(slots, p.closed);
    }
  }

  // Slip roads carry a rail on their outer edge, carrying on the carriageway's rail line as the
  // ramp widens out of it, up to where the ramp meets the avenue.
  let rampIndex = 0;
  for (const road of ground.roads.roads) {
    const g = road.def.slip;
    if (!g) continue;
    const p = road.path;
    const chunkBase = 40000 + rampIndex++ * 200;
    const [s0, s1] = g.kind === 'exit' ? [0, p.length - RAMP_RAIL_END] : [RAMP_RAIL_END, p.length];
    /** @type {RailSlot[]} */
    const slots = [];
    for (let s = s0; s < s1 - SEGMENT / 2; s += SEGMENT) {
      const mid = s + SEGMENT / 2;
      const onDeck = onBridge(road, mid);
      p.sample(mid, q);
      const edge = road.hwAt(mid) + RAIL.offset;
      const rx = q.x + q.tz * edge;
      const rz = q.z - q.tx * edge;
      slots.push(makeRailSlot(ground, hit, rx, rz, road.heightAt(mid), Math.atan2(q.tx, q.tz), chunkBase + chunkOf(mid), true, onDeck, 1, road, riseAt(road, mid)));
    }
    commitTrack(slots, false);
  }

  // Drop overlapping rails from adjacent expressway ends or ramps after all tracks are built.
  const cos25 = Math.cos((25 * Math.PI) / 180);
  /** @type {Map<string, Segment[]>} */
  const railGrid = new Map();
  for (const seg of rawRails) {
    const cx = Math.floor(seg.x / 4);
    const cz = Math.floor(seg.z / 4);
    let dup = false;
    for (let dz = -1; dz <= 1 && !dup; dz++) {
      for (let dx = -1; dx <= 1 && !dup; dx++) {
        const list = railGrid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const o of list) {
          if (Math.hypot(seg.x - o.x, seg.z - o.z) < 0.6 && Math.abs(seg.y - o.y) < 1 && Math.abs(Math.cos(seg.yaw - o.yaw)) > cos25) {
            dup = true;
            break;
          }
        }
      }
    }
    if (dup) continue;
    const k = `${cx},${cz}`;
    const list = railGrid.get(k);
    if (list) list.push(seg);
    else railGrid.set(k, [seg]);
    rails.push(seg);
    boxes.push({ x: seg.x, z: seg.z, hx: 0.16, hz: seg.len / 2, yaw: seg.yaw, y0: seg.y - 0.4, y1: seg.y + RAIL.high });
  }

  for (const db of deadEnds) {
    boxes.push({ x: db.x, z: db.z, hx: db.w / 2, hz: 0.14, yaw: db.yaw, y0: db.foot, y1: db.y + db.bottom + db.h });
  }

  for (const pl of plazas) {
    const c = Math.cos(pl.yaw);
    const sn = Math.sin(pl.yaw);
    const at = (u, v) => ({ x: pl.x + c * u + sn * v, z: pl.z - sn * u + c * v });
    const y1 = pl.y + 5.4;
    const P = PLAZA_PARTS;
    const half = (pl.carriageway * 2 + pl.laneWidth * 3 + 3) / 2;
    for (const u of [...pl.dividers, 0, -(half - 0.5), half - 0.5]) {
      const col = at(u, 0);
      circles.push({ x: col.x, z: col.z, r: 0.6, y1: y1 });
    }
    for (const u of pl.dividers) {
      const isl = at(u, 0);
      boxes.push({ x: isl.x, z: isl.z, hx: PLAZA_ISLAND / 2, hz: P.island + P.cushion, yaw: pl.yaw, y0: pl.y - 0.4, y1: pl.y + 3 });
    }
    const med = at(0, 0);
    boxes.push({ x: med.x, z: med.z, hx: 1.5, hz: P.median + P.cushion, yaw: pl.yaw, y0: pl.y - 0.4, y1: pl.y + 3 });
    for (const v of [-P.mast, P.mast]) {
      const m = at(0, v);
      circles.push({ x: m.x, z: m.z, r: 0.55 });
      const l = at(0, v * 0.86);
      lights.push({ x: l.x, y: pl.y + P.mastH, z: l.z, c: [1.5, 1.42, 1.25], range: 40 });
    }
    for (const v of [-4, 0, 4]) {
      for (let k = -3; k <= 3; k += 2) {
        const l = at((k * pl.carriageway) / 3.5 + 0, v);
        lights.push({ x: l.x, y: pl.y + 5.2, z: l.z, c: [1.1, 1.15, 1.2], range: 22, spot: 1 });
      }
    }
  }
  const gantries = placeGantries(ground, (x, z) => inPlaza(x, z, PLAZA.reach + 60), circles, besideLot);
  return { barrier, rails, plazas, gantries };
}

/**
 * The blue paint of an ETC lane on its approach to the plaza, as points along the lane's center.
 * @param {import('./roads.js').Road} road the carriageway the lane is on
 * @param {number} cx @param {number} cz the lane's center under the canopy
 * @param {number} hw half the painted width
 * @returns {PaintStrip}
 */
function paintStrip(road, cx, cz, hw) {
  const p = road.path;
  const h = p.nearest(cx, cz);
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  p.sample(h.s, q);
  // The lane's offset at the canopy, scaled back as the plaza's widening narrows behind it.
  const d0 = ((cx - q.x) * q.tz - (cz - q.z) * q.tx) / road.hwAt(h.s);
  const [a, b] = PLAZA_PARTS.paint;
  const pts = [];
  for (let back = b; back >= a - 0.01; back -= 3) {
    const s = p.wrapS(h.s - back);
    p.sample(s, q);
    const lx = q.tz;
    const lz = -q.tx;
    const k = road.hwAt(s) / road.hwAt(h.s);
    const d = d0 * road.hwAt(s);
    pts.push({ x: q.x + lx * d, y: road.heightAt(s) + 0.012 * road.priority + 0.006, z: q.z + lz * d, lx, lz, s: b - back, w: (hw + 0.35) * k - 0.35 });
  }
  return { hw, pts };
}

/**
 * Meters of rail left out before a breaker's lot, or a landmark lot on the expressway, and after it. A car leaves the lot at full speed, so the rail does not start again with a
 * blunt end: over `FLARE.run` meters it comes in from the fence, `FLARE.out` farther out than the rail's own line.
 */
const LOT_IN = 12;
/** A roadside pit is taken at speed: more of the rail is left out before it. */
const PIT_IN = 30;
const LOT_OUT = 36;
const FLARE = { run: 24, out: 2.1 };

/** @param {import('./ground.js').Pad & { lot?: import('./layout.js').Lot }} pad @param {number} x @param {number} z */
function besideLot(pad, x, z) {
  const dx = x - pad.cx;
  const dz = z - pad.cz;
  const u = dx * pad.ux + dz * pad.uz;
  return Math.abs(dx * pad.vx + dz * pad.vz) < pad.hd + 3 && u > -pad.hw - (pad.lot?.slope || pad.station?.serviceArea ? PIT_IN : LOT_IN) && u < pad.hw + LOT_OUT;
}

/** Turns the first rails after a breaker's lot in from the fence. @param {RailSlot} slot @param {import('./ground.js').Pad[]} aprons */
function flare(slot, aprons) {
  for (const pad of aprons) {
    if (!pad.breaker && !('lot' in pad && pad.road.def.cls === 'expressway') && !(pad.station?.serviceArea && pad.road.def.cls === 'expressway')) continue;
    const dx = slot.x - pad.cx;
    const dz = slot.z - pad.cz;
    const t = (dx * pad.ux + dz * pad.uz - pad.hw - LOT_OUT) / FLARE.run;
    if (t < 0 || t >= 1 || Math.abs(dx * pad.vx + dz * pad.vz) > pad.hd + 3) continue;
    const out = FLARE.out * (1 - t);
    slot.x += pad.vx * out;
    slot.z += pad.vz * out;
    slot.yaw = Math.atan2(pad.ux - (pad.vx * FLARE.out) / FLARE.run, pad.uz - (pad.vz * FLARE.out) / FLARE.run);
  }
  return slot;
}

/**
 * Builds one rail slot, marking it blocked when a forecourt, another road, a plaza or a deck
 * leaves the edge open (an expressway's own skirt, or the skirt of the road the rail belongs to, is fine).
 * @param {import('./ground.js').Ground} ground @param {import('./roads.js').RoadHit} hit
 * @param {number} x @param {number} z @param {number} y @param {number} yaw @param {number} chunk
 * @param {boolean} want @param {boolean} open @param {1 | -1} outDir
 * @param {import('./roads.js').Road} [own] @param {number} [rise]
 * @returns {RailSlot}
 */
function makeRailSlot(ground, hit, x, z, y, yaw, chunk, want, open, outDir, own, rise = 0) {
  let blocked = open;
  if (!blocked) {
    blocked = ground.pads.some((pad) => (pad.road.def.cls === 'expressway' ? besideLot(pad, x, z) : padDistance(pad, x, z) < 7)) || ground.aprons.some((pad) => besideLot(pad, x, z)) || ground.lots.some((pad) => (pad.road.def.cls === 'expressway' ? besideLot(pad, x, z) : padDistance(pad, x, z) < 2));
  }
  if (!blocked) {
    const nz = ground.roads.query(x, z, hit, SKIRT);
    if (nz && hit.road !== own && hit.road.def.cls !== 'expressway') blocked = true;
  }
  return flare(flare(flare({ x, z, y, yaw, len: SEGMENT, chunk, want, blocked, outDir, rise }, ground.aprons), ground.lots), ground.pads);
}

/** A sidewalk's edge gets a rail where the ground beside it lies more than `drop` meters lower, in pieces of `len`. */
const LEDGE = { drop: 0.6, len: 4, in: 0.12 };

/**
 * Guard rails on the hill towns' sidewalks: where two streets run close together at different heights the upper one ends in a step of up
 * to 1.9 m. Left out where the perimeter fence stands already.
 * @param {import('./ground.js').Ground} ground @param {{ ax: number, az: number, bx: number, bz: number }[]} fence
 * @param {Segment[]} rails @param {import('./scatter.js').Box[]} boxes
 */
export function placeLedgeRails(ground, fence, rails, boxes) {
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const key = (/** @type {number} */ x, /** @type {number} */ z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  const fenced = new Set(fence.map((f) => key((f.ax + f.bx) / 2, (f.az + f.bz) / 2)));
  ground.roads.roads.forEach((road, n) => {
    if (!road.walk || road.path.closed) return;
    const spans = ground.junctionSpans.get(road) || [];
    for (const side of [1, -1]) {
      /** @type {Segment | null} */
      let last = null;
      for (let s = LEDGE.len / 2 + 2; s < road.path.length - LEDGE.len; s += LEDGE.len) {
        road.path.sample(s, q);
        const edge = road.hwAt(s) + road.walk;
        const [lx, lz] = [q.tz * side, -q.tx * side];
        const y = road.heightAt(s, side * edge);
        const below = ground.at(q.x + lx * (edge + 1.35), q.z + lz * (edge + 1.35), y + 0.3);
        const [x, z] = [q.x + lx * (edge - LEDGE.in), q.z + lz * (edge - LEDGE.in)];
        const open = (road.bores.length > 0 && road.boreAt(s)) || y - below.h < LEDGE.drop || below.pad || road.liftAt(s) > 1.2 || (road.riverSpans !== null && road.riverSpanAt(s) !== null) || spans.some(([a, b]) => s > a - 2 && s < b + 2)
          || (below.road && below.road !== road) || [-3, 0, 3].some((u) => [-3, 0, 3].some((v) => fenced.has(key(x + u, z + v))));
        if (open) {
          last = null;
          continue;
        }
        const yaw = Math.atan2(q.tx, q.tz);
        const rise = (road.heightAt(s + LEDGE.len / 2, side * edge) - road.heightAt(s - LEDGE.len / 2, side * edge)) / LEDGE.len;
        if (last) last.ends = /** @type {number} */ (last.ends) & 1;
        last = { x, z, y: y + 0.16, yaw, len: LEDGE.len, chunk: 60000 + n * 40 + Math.floor(s / 180), ends: last ? 2 : 3, outDir: side > 0 ? 1 : -1, rise };
        rails.push(last);
        boxes.push({ x, z, hx: 0.1, hz: LEDGE.len / 2, yaw, y0: y - 0.4, y1: y + 0.16 + RAIL.high });
      }
    }
  });
}

/** Japanese red-and-white chevron barrier board behind every dead-end spur's turning bulb. */
export const DEAD_END = { w: 4, h: 0.7, bottom: 0.55, back: 1.6, post: 0.12 };

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number, w: number, h: number, bottom: number, foot: number }} DeadEndBoard
 * Centered behind the turning bulb's end; `yaw` faces away from the spur so its painted face looks back down the road (-Z).
 */

/** Whether a road just stops there: no other road, no lot and no water within a few car lengths. @param {import('./ground.js').Ground} ground @param {import('./roads.js').Road} road @param {number} dir */
function bareEnd(ground, road, dir) {
  const q = road.path.sample(dir > 0 ? road.path.length : 0);
  if (ground.flats.some((pad) => padDistance(pad, q.x, q.z) < 25)) return false;
  return ground.roads.roads.every((o) => {
    if (o === road) return true;
    const h = o.path.nearest(q.x, q.z);
    return Math.hypot(h.x - q.x, h.z - q.z) > o.hwAt(h.s) + 25;
  });
}

/**
 * Places a 4 m barrier board at the back of every spur's turning place that leads nowhere, and at every bare end of a road,
 * keeping at least 1 m clear of the asphalt.
 * @param {import('./ground.js').Ground} ground
 * @returns {DeadEndBoard[]}
 */
export function placeDeadEndBoards(ground) {
  /** @type {DeadEndBoard[]} */
  const out = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const D = DEAD_END;
  /** @type {[import('./roads.js').Road, number, number][]} */
  const ends = [];
  /** @type {[import('./roads.js').Road, number, number][]} */
  const bare = [];
  for (const road of ground.roads.roads) {
    if (road.path.closed) continue;
    if (road.def.spur && road.def.taper) ends.push([road, road.path.length, 1]);
    // On the old map hundreds of streets end short of the next one on purpose.
    else if (/** @type {any} */ (layout).FENCED && !road.walkKind && road.surface !== 'gravel' && road.surface !== 'riverbed' && road.surface !== 'ford' && !['expressway', 'ramp'].includes(road.def.cls)) {
      for (const dir of [-1, 1]) if (bareEnd(ground, road, dir)) bare.push([road, dir > 0 ? road.path.length : 0, dir]);
    }
  }
  for (const [road, s, dir] of [...ends, ...bare]) {
    road.path.sample(s, q);
    q.tx *= dir;
    q.tz *= dir;
    const ry = road.heightAt(s);
    const lx = q.tz;
    const lz = -q.tx;
    // Behind a bare end there is no turning place: whoever turns round there needs the room.
    for (const back of road.def.spur && road.def.taper ? [D.back, 2.2, 2.8, 3.4].map((b) => b + Math.max(0, road.hw - 6)) : [8.5, 6]) {
      const x = q.x + q.tx * back;
      const z = q.z + q.tz * back;
      const ok = [-D.w / 2, -D.w / 4, 0, D.w / 4, D.w / 2].every((u) => !ground.roads.carriageway(x + lx * u, z + lz * u, 1.0, ry, road));
      if (!ok) continue;
      const fy = Math.min(ry, ground.hf.at(x - lx * (D.w * 0.35), z - lz * (D.w * 0.35)), ground.hf.at(x + lx * (D.w * 0.35), z + lz * (D.w * 0.35))) - 0.2;
      out.push({ x, y: ry, z, yaw: Math.atan2(q.tx, q.tz), w: D.w, h: D.h, bottom: D.bottom, foot: fy });
      break;
    }
  }
  return out;
}
