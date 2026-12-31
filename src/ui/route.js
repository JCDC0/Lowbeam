/**
 * GPS waypoint routing on the traffic network. Pure: no three.js, no DOM.
 * Snaps origin and destination to directed lanes, finds the shortest path
 * for the player along legal lanes and links with A*, and produces polyline
 * and segment geometry. Players may turn round on two-way roads (at
 * `GPS_UTURN_COST`), end on either side of a two-way road, and never revisit
 * the same piece of road; one-way roads stay one-way.
 * RouteTracker tracks the car, reports remaining distance, detects arrival
 * and re-plans when off course.
 */

/** @typedef {import('../traffic/net.js').TrafficNet} TrafficNet */
/** @typedef {import('../traffic/net.js').Lane} Lane */
/** @typedef {import('../traffic/net.js').Link} Link */
/**
 * @typedef {{
 *   lane: Lane, roadId: string, roadName: string, cls: string, dir: number,
 *   fromS: number, toS: number, startDist: number, endDist: number,
 *   linkKind: 'start' | 'end' | 'turn' | 'exit' | 'lane' | 'uturn',
 *   inTx: number, inTz: number, outTx: number, outTz: number
 * }} RouteSeg
 * @typedef {{
 *   points: [number, number][], length: number, lanes: Lane[], turns: number,
 *   segs: RouteSeg[], uturn: boolean, startTx: number, startTz: number
 * }} Route
 */

/**
 * Meters a turn costs on a GPS route on top of its length, so a route does not zigzag for nothing.
 * The same value as `TURN_COST` in `src/traffic/net.js`, which is not exported.
 */
export const GPS_TURN_COST = 8;
/** Meters turning round onto the opposite direction of a two-way road costs at the start. */
export const GPS_UTURN_COST = 60;
/** Overlap in meters on the same undirected road considered reusing a piece of road. */
const OVERLAP_TOL = 1.0;
/** Seconds between two searches for a way when there is none. */
const RETRY = 2;
/** Meters between two heights from which on it is another road, over or under this one. */
const OTHER_LEVEL = 5;
/** Cap on popped states during the non-overlapping fallback pass without lane dominance. */
const FALLBACK_MAX_POPS = 45000;

class MinHeap {
  constructor() {
    this.heap = [];
  }

  push(node) {
    this.heap.push(node);
    let i = this.heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.heap[p].f <= this.heap[i].f) break;
      const tmp = this.heap[p];
      this.heap[p] = this.heap[i];
      this.heap[i] = tmp;
      i = p;
    }
  }

  pop() {
    if (this.heap.length === 0) return null;
    const top = this.heap[0];
    const bot = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = bot;
      let i = 0;
      const len = this.heap.length;
      while (true) {
        const left = 2 * i + 1;
        const right = 2 * i + 2;
        let best = i;
        if (left < len && this.heap[left].f < this.heap[best].f) best = left;
        if (right < len && this.heap[right].f < this.heap[best].f) best = right;
        if (best === i) break;
        const tmp = this.heap[i];
        this.heap[i] = this.heap[best];
        this.heap[best] = tmp;
        i = best;
      }
    }
    return top;
  }

  get length() {
    return this.heap.length;
  }
}

/** @param {Lane} lane */
function isOneway(lane) {
  return Boolean(lane.oneway || lane.road?.def?.oneway);
}

/** @param {Lane} lane */
function roadLength(lane) {
  return lane.road?.path ? lane.road.path.length : lane.length;
}

/**
 * Converts lane arc length `s` to undirected road path arc length `ps`.
 * @param {Lane} lane
 * @param {number} s
 */
function pathS(lane, s) {
  if ((lane.dir ?? 1) > 0) return s;
  const len = roadLength(lane);
  return lane.closed ? ((len - s) % len + len) % len : Math.max(0, Math.min(len, len - s));
}

/**
 * Samples lane position and tangent at arc length s.
 * @param {TrafficNet} net
 * @param {Lane} lane
 * @param {number} s
 * @param {{ x: number, z: number, tx: number, tz: number, y: number }} out
 */
export function sampleLane(net, lane, s, out) {
  const l = /** @type {any} */ (lane);
  if (net && typeof net.sample === 'function') {
    return net.sample(lane, s, out);
  }
  if (typeof l.sample === 'function') {
    return l.sample(s, out);
  }
  if (l.points && l.points.length >= 2) {
    const pts = l.points;
    const len = lane.length;
    const clampedS = lane.closed
      ? ((s % len) + len) % len
      : Math.max(0, Math.min(len, s));
    let cum = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const p0x = Array.isArray(p0) ? p0[0] : p0.x;
      const p0z = Array.isArray(p0) ? p0[1] : p0.z;
      const p1x = Array.isArray(p1) ? p1[0] : p1.x;
      const p1z = Array.isArray(p1) ? p1[1] : p1.z;
      const segLen = Math.hypot(p1x - p0x, p1z - p0z) || 1e-4;
      if (cum + segLen >= clampedS || i === pts.length - 2) {
        const t = Math.max(0, Math.min(1, (clampedS - cum) / segLen));
        const tx = (p1x - p0x) / segLen;
        const tz = (p1z - p0z) / segLen;
        out.x = p0x + (p1x - p0x) * t;
        out.z = p0z + (p1z - p0z) * t;
        out.tx = tx;
        out.tz = tz;
        out.y = 0;
        return out;
      }
      cum += segLen;
    }
  }
  if (lane.road && lane.road.path) {
    const p = lane.road.path;
    const ps = lane.dir > 0 ? s : p.length - s;
    const q = { x: 0, z: 0, tx: 0, tz: 1 };
    p.sample(lane.closed ? p.wrapS(ps) : Math.max(0, Math.min(p.length, ps)), q);
    const tx = lane.dir * q.tx;
    const tz = lane.dir * q.tz;
    const off = lane.offset || 0;
    out.x = q.x + tz * off;
    out.z = q.z - tx * off;
    out.tx = tx;
    out.tz = tz;
    out.y = lane.road.heightAt
      ? lane.road.heightAt(lane.closed ? p.wrapS(ps) : Math.max(0, Math.min(p.length, ps)))
      : 0;
    return out;
  }
  out.x = 0;
  out.z = 0;
  out.tx = 0;
  out.tz = 1;
  out.y = 0;
  return out;
}

/**
 * Returns lane s from path s.
 * @param {TrafficNet} net
 * @param {Lane} lane
 * @param {number} ps
 */
function laneS(net, lane, ps) {
  if (net && typeof net.laneS === 'function') return net.laneS(lane, ps);
  return (lane.dir ?? 1) > 0 ? ps : (lane.road?.path ? lane.road.path.length - ps : lane.length - ps);
}

/**
 * Finds the nearest point along polyline points to (px, pz).
 * @param {({x: number, z: number} | number[])[]} pts
 * @param {number} px
 * @param {number} pz
 */
function nearestOnPoints(pts, px, pz) {
  let bestDist = Infinity;
  let bestS = 0;
  let cum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const p0x = Array.isArray(p0) ? p0[0] : p0.x;
    const p0z = Array.isArray(p0) ? p0[1] : p0.z;
    const p1x = Array.isArray(p1) ? p1[0] : p1.x;
    const p1z = Array.isArray(p1) ? p1[1] : p1.z;
    const dx = p1x - p0x;
    const dz = p1z - p0z;
    const l2 = dx * dx + dz * dz || 1e-4;
    const t = Math.max(0, Math.min(1, ((px - p0x) * dx + (pz - p0z) * dz) / l2));
    const qx = p0x + dx * t;
    const qz = p0z + dz * t;
    const d = Math.hypot(px - qx, pz - qz);
    const segLen = Math.sqrt(l2);
    if (d < bestDist) {
      bestDist = d;
      bestS = cum + segLen * t;
    }
    cum += segLen;
  }
  return { s: bestS, dist: bestDist };
}

/**
 * Snaps a 2D (or 3D when `pt.y` is given) world position to the nearest lane in the network.
 * @param {TrafficNet} net
 * @param {{ x: number, z: number, y?: number } | number[]} pt
 * @param {number} [yaw]
 * @param {boolean} [roads] only to what a route may lead over: no passages and stairs
 * @returns {{ lane: Lane, s: number, dist: number, x: number, z: number } | null}
 */
export function snapToLane(net, pt, yaw, roads = false) {
  if (!net || !net.lanes || net.lanes.length === 0) return null;
  const px = Array.isArray(pt) ? pt[0] : pt.x;
  const pz = Array.isArray(pt) ? pt[1] : pt.z;
  const py = Array.isArray(pt) ? undefined : pt.y;
  const hasY = typeof py === 'number' && Number.isFinite(py);
  const hasYaw = typeof yaw === 'number' && !Number.isNaN(yaw);
  const fx = hasYaw ? Math.sin(yaw) : 0;
  const fz = hasYaw ? Math.cos(yaw) : 0;

  const out = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  let candidateLanes = roads ? net.lanes.filter((l) => !l.road?.walkKind) : net.lanes;

  if (net.network && typeof net.network.query === 'function') {
    const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
    if (net.network.query(px, pz, hit, 40, -Infinity, hasY ? py : -Infinity)) {
      const roadDef = /** @type {any} */ (hit.road.def);
      const roadId = roadDef?.rampLift && roadDef?.slideParent ? roadDef.slideParent : hit.road.id;
      const roadLanes = net.byRoad?.get(roadId);
      if (roadLanes && roadLanes.length > 0 && !(roads && hit.road.walkKind)) {
        if (hasYaw && roadDef?.oneway && roadDef?.twin) {
          const twinLanes = net.byRoad?.get(roadDef.twin);
          candidateLanes = twinLanes && twinLanes.length ? [...roadLanes, ...twinLanes] : roadLanes;
        } else {
          candidateLanes = roadLanes;
        }
      }
    }
  }

  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < candidateLanes.length; i++) {
    const lane = candidateLanes[i];
    const l = /** @type {any} */ (lane);
    let s = 0;
    if (lane.road?.path) {
      const hit = lane.road.path.nearest(px, pz);
      s = laneS(net, lane, hit.s);
    } else if (l.points && l.points.length >= 2) {
      s = nearestOnPoints(l.points, px, pz).s;
    } else {
      const steps = Math.max(2, Math.ceil(lane.length / 20));
      let minD = Infinity;
      let minS = 0;
      for (let k = 0; k <= steps; k++) {
        const curS = (k / steps) * lane.length;
        sampleLane(net, lane, curS, out);
        const d = Math.hypot(px - out.x, pz - out.z);
        if (d < minD) {
          minD = d;
          minS = curS;
        }
      }
      s = minS;
    }

    if (lane.closed) {
      s = ((s % lane.length) + lane.length) % lane.length;
    } else {
      s = Math.max(0, Math.min(lane.length, s));
    }

    sampleLane(net, lane, s, out);
    const dist = Math.hypot(px - out.x, pz - out.z);
    let score = dist;
    if (hasYaw) {
      const dot = fx * out.tx + fz * out.tz;
      if (dot < 0) score += 40;
    }

    if (score < bestScore) {
      bestScore = score;
      best = { lane, s, dist, x: out.x, z: out.z };
    }
  }

  return best;
}

/**
 * Writes 0, 2, or 4 floats (`[p0, p1, ...]`) representing the undirected road path intervals
 * covered by `(lane, fromS, toS)`.
 * @param {Lane} lane
 * @param {number} fromS
 * @param {number} toS
 * @param {number[]} out
 */
function roadIntervals(lane, fromS, toS, out) {
  out.length = 0;
  const len = roadLength(lane);
  const rev = (lane.dir ?? 1) < 0;
  const pushSpan = (a, b) => {
    if (b - a <= 1e-4) return;
    if (rev) out.push(len - b, len - a);
    else out.push(a, b);
  };
  if (lane.closed && toS < fromS) {
    pushSpan(fromS, len);
    pushSpan(0, toS);
  } else {
    pushSpan(fromS, toS);
  }
  return out;
}

const _ivA = [];
const _ivB = [];

/**
 * True when traversing `(lane, fromS, toS)` overlaps any earlier segment on the same
 * undirected road (in either direction) by more than `OVERLAP_TOL` meters.
 * @param {any} prev
 * @param {Lane} lane
 * @param {number} fromS
 * @param {number} toS
 */
function overlapsPrior(prev, lane, fromS, toS) {
  if (!prev) return false;
  roadIntervals(lane, fromS, toS, _ivA);
  if (!_ivA.length) return false;
  const road = lane.road ?? lane;
  for (let walk = prev; walk; walk = walk.prev) {
    if ((walk.lane.road ?? walk.lane) !== road) continue;
    roadIntervals(walk.lane, walk.s, walk.exitS, _ivB);
    for (let i = 0; i < _ivA.length; i += 2) {
      const a0 = _ivA[i];
      const a1 = _ivA[i + 1];
      for (let j = 0; j < _ivB.length; j += 2) {
        const b0 = _ivB[j];
        const b1 = _ivB[j + 1];
        if (Math.min(a1, b1) - Math.max(a0, b0) > OVERLAP_TOL) return true;
      }
    }
  }
  return false;
}

/**
 * Runs one A* pass from `starts` to `target` (either direction on a two-way target road).
 * @param {TrafficNet} net
 * @param {{ lane: Lane, s: number, cost: number, uturn: boolean }[]} starts
 * @param {{ lane: Lane, s: number, ps: number, x: number, z: number }} target
 * @param {Map<Lane, number>} laneMap
 * @param {{ turnCost: number, most: number, useEntered: boolean, maxPops: number }} opts
 */
function searchRoute(net, starts, target, laneMap, { turnCost, most, useEntered, maxPops }) {
  const sampleBuf = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  const targetTwoWay = Boolean(target.lane.road && !isOneway(target.lane));
  const targetX = target.x;
  const targetZ = target.z;

  const nodeKey = (lane, s) => (laneMap.get(lane) ?? 0) * 100000 + (Math.round(s) | 0);
  const open = new MinHeap();
  const bestCost = new Map();
  /** @type {Map<Lane, number[]>} */
  const entered = new Map();

  for (const st of starts) {
    const k = nodeKey(st.lane, st.s);
    if (st.cost >= (bestCost.get(k) ?? Infinity)) continue;
    sampleLane(net, st.lane, st.s, sampleBuf);
    const h = Math.hypot(sampleBuf.x - targetX, sampleBuf.z - targetZ);
    if (st.cost + h > most) continue;
    bestCost.set(k, st.cost);
    open.push({
      lane: st.lane,
      s: st.s,
      g: st.cost,
      f: st.cost + h,
      prev: null,
      turns: 0,
      uturn: st.uturn,
      linkKind: st.uturn ? 'uturn' : 'start',
      goal: false,
      exitS: st.s,
    });
  }

  let pops = 0;
  while (open.length > 0 && pops++ < maxPops) {
    const curr = open.pop();
    if (curr.goal) return curr;

    const currK = nodeKey(curr.lane, curr.s);
    if (curr.g > (bestCost.get(currK) ?? Infinity)) continue;

    if (useEntered && !curr.lane.closed) {
      let seen = entered.get(curr.lane);
      if (!seen) entered.set(curr.lane, (seen = []));
      let behind = false;
      for (let i = 0; i < seen.length && !behind; i += 2) {
        behind = seen[i] <= curr.s && seen[i + 1] + curr.s - seen[i] <= curr.g;
      }
      if (behind) continue;
      seen.push(curr.s, curr.g);
    }

    const isTargetLane = curr.lane === target.lane;
    const isSameRoadTarget =
      curr.lane.road &&
      target.lane.road &&
      curr.lane.road === target.lane.road &&
      (targetTwoWay || curr.lane.dir === target.lane.dir);

    if (isTargetLane || isSameRoadTarget) {
      const ts = curr.lane.dir === target.lane.dir
        ? target.s
        : (curr.lane.closed
          ? ((laneS(net, curr.lane, target.ps) % curr.lane.length) + curr.lane.length) % curr.lane.length
          : Math.max(0, Math.min(curr.lane.length, laneS(net, curr.lane, target.ps))));
      let canReach = false;
      let distAlong = 0;
      if (curr.lane.closed) {
        canReach = true;
        distAlong = (ts - curr.s + curr.lane.length) % curr.lane.length;
      } else if (ts >= curr.s) {
        canReach = true;
        distAlong = ts - curr.s;
      }
      if (canReach && !overlapsPrior(curr.prev, curr.lane, curr.s, ts)) {
        const g = curr.g + distAlong;
        if (g <= most) {
          open.push({
            lane: curr.lane,
            s: curr.s,
            exitS: ts,
            g,
            f: g,
            prev: curr.prev,
            turns: curr.turns,
            uturn: curr.uturn,
            linkKind: curr.linkKind,
            goal: true,
          });
        }
      }
    }

    const links =
      curr.lane.links ||
      (curr.lane._allLinks ||
        (curr.lane._allLinks = [...(curr.lane.ends || []), ...(curr.lane.mids || [])]));

    for (let i = 0; i < links.length; i++) {
      const lk = links[i];
      let canTake = false;
      let distAlong = 0;
      if (curr.lane.closed) {
        canTake = true;
        distAlong = (lk.at - curr.s + curr.lane.length) % curr.lane.length;
      } else if (lk.at >= curr.s) {
        canTake = true;
        distAlong = lk.at - curr.s;
      }
      if (!canTake) continue;
      if (overlapsPrior(curr.prev, curr.lane, curr.s, lk.at)) continue;

      const isTurn = lk.kind === 'turn' || lk.kind === 'exit';
      const nextG = curr.g + distAlong + (isTurn ? turnCost : 0);
      const nextLane = lk.lane;
      const nextS = lk.toS;
      const k = nodeKey(nextLane, nextS);

      if (nextG < (bestCost.get(k) ?? Infinity)) {
        if (lk._wx === undefined) {
          sampleLane(net, nextLane, nextS, sampleBuf);
          lk._wx = sampleBuf.x;
          lk._wz = sampleBuf.z;
        }
        const h = Math.hypot(lk._wx - targetX, lk._wz - targetZ);
        if (nextG + h > most) continue;
        bestCost.set(k, nextG);
        open.push({
          lane: nextLane,
          s: nextS,
          g: nextG,
          f: nextG + h,
          prev: { lane: curr.lane, s: curr.s, exitS: lk.at, prev: curr.prev, linkKind: curr.linkKind },
          turns: curr.turns + (isTurn ? 1 : 0),
          uturn: curr.uturn,
          linkKind: lk.kind || 'end',
          goal: false,
          exitS: nextS,
        });
      }
    }

    if (curr.lane.road && net.byRoad) {
      const siblings = net.byRoad.get(curr.lane.road.id);
      if (siblings && siblings.length > 1) {
        for (let i = 0; i < siblings.length; i++) {
          const sib = siblings[i];
          if (sib === curr.lane || sib.dir !== curr.lane.dir) continue;
          const k = nodeKey(sib, curr.s);
          if (curr.g < (bestCost.get(k) ?? Infinity)) {
            sampleLane(net, sib, curr.s, sampleBuf);
            const h = Math.hypot(sampleBuf.x - targetX, sampleBuf.z - targetZ);
            if (curr.g + h > most) continue;
            bestCost.set(k, curr.g);
            open.push({
              lane: sib,
              s: curr.s,
              g: curr.g,
              f: curr.g + h,
              prev: { lane: curr.lane, s: curr.s, exitS: curr.s, prev: curr.prev, linkKind: curr.linkKind },
              turns: curr.turns,
              uturn: curr.uturn,
              linkKind: 'lane',
              goal: false,
              exitS: curr.s,
            });
          }
        }
      }
    }
  }

  return null;
}

/**
 * Computes an A* route from `from` to `to` along traffic lanes and links. A link of kind `'turn'`
 * or `'exit'` costs `turnCost` meters more than its length; a lane flowing on into the next (kind
 * `'end'`) costs nothing. On two-way roads the player may start either way (turning round costs
 * `uturnCost`) and end on either side; one-way roads stay one-way. No piece of road is used twice.
 * @param {TrafficNet} net
 * @param {{ x: number, z: number, y?: number, yaw?: number } | number[]} from
 * @param {{ x: number, z: number, y?: number } | number[]} to
 * @param {{ turnCost?: number, uturnCost?: number, most?: number }} [opts] `most`: no way longer than this is looked for, meters
 * @returns {Route | null}
 */
export function routeTo(net, from, to, { turnCost = GPS_TURN_COST, uturnCost = GPS_UTURN_COST, most = Infinity } = {}) {
  if (!net || !net.lanes || net.lanes.length === 0) return null;
  const fromYaw = Array.isArray(from) ? undefined : from.yaw;
  const hasFromYaw = typeof fromYaw === 'number' && !Number.isNaN(fromYaw);
  const fx = hasFromYaw ? Math.sin(fromYaw) : 0;
  const fz = hasFromYaw ? Math.cos(fromYaw) : 0;

  const start = snapToLane(net, from, fromYaw);
  // No route leads over a passage: to the road beside it.
  const target = snapToLane(net, to, undefined, true);
  if (!start || !target) return null;

  const sampleBuf = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  sampleLane(net, target.lane, target.s, sampleBuf);
  const targetInfo = {
    lane: target.lane,
    s: target.s,
    ps: pathS(target.lane, target.s),
    x: sampleBuf.x,
    z: sampleBuf.z,
  };

  /** @type {{ lane: Lane, s: number, cost: number, uturn: boolean }[]} */
  const starts = [];
  if (start.lane.road && net.byRoad) {
    const startPs = pathS(start.lane, start.s);
    const twoWay = !isOneway(start.lane);
    const roadLanes = net.byRoad.get(start.lane.road.id) || [start.lane];
    for (let i = 0; i < roadLanes.length; i++) {
      const l = roadLanes[i];
      if (!twoWay && l.dir !== start.lane.dir) continue;
      let s = laneS(net, l, startPs);
      s = l.closed ? ((s % l.length) + l.length) % l.length : Math.max(0, Math.min(l.length, s));
      sampleLane(net, l, s, sampleBuf);
      const back = hasFromYaw && fx * sampleBuf.tx + fz * sampleBuf.tz < -0.05;
      starts.push({ lane: l, s, cost: back ? uturnCost : 0, uturn: back });
    }
  } else {
    starts.push({ lane: start.lane, s: start.s, cost: 0, uturn: false });
  }

  let laneMap = net.order;
  if (!laneMap || laneMap.size !== net.lanes.length) {
    laneMap = new Map();
    for (let i = 0; i < net.lanes.length; i++) laneMap.set(net.lanes[i], i);
  }

  let foundGoal = searchRoute(net, starts, targetInfo, laneMap, {
    turnCost,
    most,
    useEntered: true,
    maxPops: Infinity,
  });
  // Whoever sets a limit asks often (the jobs' board): no is an answer.
  if (!foundGoal && most === Infinity) {
    foundGoal = searchRoute(net, starts, targetInfo, laneMap, {
      turnCost,
      most,
      useEntered: false,
      maxPops: FALLBACK_MAX_POPS,
    });
  }
  if (!foundGoal) return null;

  const segments = [];
  let walk = foundGoal;
  while (walk) {
    segments.push(walk);
    walk = walk.prev;
  }
  segments.reverse();

  const points = [];
  const STEP = 10;
  const usedLanes = [];
  /** @type {RouteSeg[]} */
  const segs = [];
  let totalLength = 0;

  function addPoint(x, z) {
    if (points.length > 0) {
      const last = points[points.length - 1];
      const d = Math.hypot(x - last[0], z - last[1]);
      if (d < 0.2) return;
      totalLength += d;
    }
    const pt = [x, z];
    /** @type {any} */ (pt).x = x;
    /** @type {any} */ (pt).z = z;
    points.push(/** @type {any} */ (pt));
  }

  let startTx = 0;
  let startTz = 1;
  let gotStart = false;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!usedLanes.includes(seg.lane)) usedLanes.push(seg.lane);
    const lane = seg.lane;
    const fromS = seg.s;
    const toS = seg.exitS;

    sampleLane(net, lane, fromS, sampleBuf);
    const inTx = sampleBuf.tx;
    const inTz = sampleBuf.tz;
    addPoint(sampleBuf.x, sampleBuf.z);
    const startDist = totalLength;
    if (!gotStart && (lane.closed ? toS !== fromS : toS - fromS > 0.01)) {
      startTx = inTx;
      startTz = inTz;
      gotStart = true;
    }

    if (lane.closed && toS < fromS) {
      for (let s = fromS; s < lane.length; s += STEP) {
        sampleLane(net, lane, s, sampleBuf);
        addPoint(sampleBuf.x, sampleBuf.z);
      }
      for (let s = 0; s < toS; s += STEP) {
        sampleLane(net, lane, s, sampleBuf);
        addPoint(sampleBuf.x, sampleBuf.z);
      }
      sampleLane(net, lane, toS, sampleBuf);
      addPoint(sampleBuf.x, sampleBuf.z);
    } else {
      const span = toS - fromS;
      if (span > 0.01) {
        const count = Math.max(1, Math.ceil(span / STEP));
        for (let k = 0; k <= count; k++) {
          const s = fromS + (k / count) * span;
          sampleLane(net, lane, s, sampleBuf);
          addPoint(sampleBuf.x, sampleBuf.z);
        }
      }
    }

    sampleLane(net, lane, toS, sampleBuf);
    const outTx = sampleBuf.tx;
    const outTz = sampleBuf.tz;
    const endDist = totalLength;
    segs.push({
      lane,
      roadId: lane.road?.id ?? lane.id,
      roadName: lane.road?.name ?? '',
      cls: lane.cls ?? lane.road?.def?.cls ?? 'street',
      dir: lane.dir ?? 1,
      fromS,
      toS,
      startDist,
      endDist,
      linkKind: seg.linkKind || 'end',
      inTx,
      inTz,
      outTx,
      outTz,
    });
  }

  const endSeg = segments[segments.length - 1];
  sampleLane(net, endSeg.lane, endSeg.exitS, sampleBuf);
  addPoint(sampleBuf.x, sampleBuf.z);
  if (segs.length) segs[segs.length - 1].endDist = totalLength;
  if (!gotStart) {
    sampleLane(net, endSeg.lane, endSeg.exitS, sampleBuf);
    startTx = sampleBuf.tx;
    startTz = sampleBuf.tz;
  }

  return {
    points,
    length: totalLength,
    lanes: usedLanes,
    turns: foundGoal.turns,
    segs,
    uturn: Boolean(foundGoal.uturn),
    startTx,
    startTz,
  };
}

/**
 * Tracks the car along a route, detects arrival and wrong turns.
 */
export class RouteTracker {
  /**
   * @param {TrafficNet} net
   * @param {{ x: number, y?: number, z: number } | number[] | null} [destination]
   * @param {{ x: number, z: number, y?: number, yaw?: number } | null} [car]
   */
  constructor(net, destination = null, car = null) {
    this.net = net;
    this.destination = destination;
    /** @type {Route | null} */
    this.route = null;
    this.distance = 0;
    /** Meters traveled along the current route polyline from its start. */
    this.along = 0;
    /** The farthest `along` has been on this route. */
    this.farthest = 0;
    this.arrived = false;
    this.offTimer = 0;
    /** Seconds until a way is looked for again after none was found: the search goes over the whole map. */
    this.wait = 0;

    if (destination && car) {
      this.plan(car);
    }
  }

  /**
   * Sets a new destination, clears previous arrival state and plans route if car is given.
   * @param {{ x: number, z: number, y?: number } | number[] | null} dest `y` where one road lies over another
   * @param {{ x: number, z: number, y?: number, yaw?: number }} [car]
   */
  setDestination(dest, car) {
    this.destination = dest;
    this.arrived = false;
    this.offTimer = 0;
    this.wait = 0;
    this.along = 0;
    // The way to the last place is not the way to this one.
    this.route = null;
    if (!dest) {
      this.clear();
      return;
    }
    if (car) {
      this.plan(car);
    }
  }

  /** Clears the current route and destination. */
  clear() {
    this.destination = null;
    this.route = null;
    this.distance = 0;
    this.along = 0;
    this.offTimer = 0;
  }

  /**
   * Plans route from car to current destination.
   * @param {{ x: number, z: number, y?: number, yaw?: number }} car
   */
  plan(car) {
    if (!this.destination || !car) return null;
    this.route = routeTo(this.net, car, this.destination);
    this.along = 0;
    this.farthest = 0;
    this.distance = this.route ? this.route.length : 0;
    return this.route;
  }

  /**
   * Updates tracking along the route.
   * Returns distance left in meters.
   * @param {{ x?: number, z?: number, y?: number, yaw?: number, state?: { x: number, z: number, y?: number, yaw: number } }} car
   * @param {number} [dt]
   * @returns {number}
   */
  update(car, dt = 1 / 60) {
    if (!this.destination) {
      this.distance = 0;
      this.along = 0;
      return 0;
    }

    const cx = car.x ?? car.state?.x ?? 0;
    const cz = car.z ?? car.state?.z ?? 0;
    const cy = car.y ?? car.state?.y;
    const cyaw = car.yaw ?? car.state?.yaw ?? 0;

    const destX = Array.isArray(this.destination) ? this.destination[0] : this.destination.x;
    const destZ = Array.isArray(this.destination) ? this.destination[1] : this.destination.z;
    const distToDest = Math.hypot(cx - destX, cz - destZ);

    const destY = Array.isArray(this.destination) ? undefined : this.destination.y;
    if (distToDest < 25 && !(Math.abs((cy ?? destY ?? 0) - (destY ?? cy ?? 0)) > OTHER_LEVEL)) {
      this.clear();
      this.arrived = true;
      this.distance = 0;
      return 0;
    }

    if (!this.route) {
      this.wait -= dt;
      if (this.wait <= 0) this.plan({ x: cx, z: cz, y: cy, yaw: cyaw });
      if (!this.route) {
        if (this.wait <= 0) this.wait = RETRY;
        this.distance = 0;
        this.along = 0;
        return 0;
      }
    }

    const pts = this.route.points;
    let minD = Infinity;
    let sAtMin = 0;
    let cum = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const p0x = p0[0];
      const p0z = p0[1];
      const p1x = p1[0];
      const p1z = p1[1];
      const dx = p1x - p0x;
      const dz = p1z - p0z;
      const l2 = dx * dx + dz * dz || 1e-4;
      const t = Math.max(0, Math.min(1, ((cx - p0x) * dx + (cz - p0z) * dz) / l2));
      const qx = p0x + dx * t;
      const qz = p0z + dz * t;
      const d = Math.hypot(cx - qx, cz - qz);
      const segLen = Math.sqrt(l2);
      if (d < minD) {
        minD = d;
        sAtMin = cum + segLen * t;
      }
      cum += segLen;
    }

    this.along = sAtMin;
    this.distance = Math.max(0, this.route.length - sAtMin);

    const stepDt = typeof dt === 'number' && dt > 0 ? dt : 1 / 60;
    this.farthest = Math.max(this.farthest, sAtMin);
    // The other carriageway lies nearer than that: whoever drives back along the route is off it too.
    if (minD > 40 || this.farthest - sAtMin > 100) {
      this.offTimer += stepDt;
      if (this.offTimer >= 2.0) {
        this.offTimer = 0;
        this.plan({ x: cx, z: cz, y: cy, yaw: cyaw });
      }
    } else {
      this.offTimer = 0;
    }

    return this.distance;
  }

  /**
   * Returns current route info for rendering on map and minimap.
   * @returns {{ route: Route | null, destination: { x: number, z: number } | null, distance: number, along: number, arrived: boolean }}
   */
  getRouteInfo() {
    return {
      route: this.route,
      destination: this.destination ? {
        x: Array.isArray(this.destination) ? this.destination[0] : this.destination.x,
        z: Array.isArray(this.destination) ? this.destination[1] : this.destination.z,
      } : null,
      distance: this.distance,
      along: this.along,
      arrived: this.arrived,
    };
  }
}
