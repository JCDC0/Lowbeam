/**
 * The traffic network: every road as directed lanes, and how a car on one lane can get to
 * another. Pure, no three.js. Traffic keeps left (a lane's offset is positive to the left of
 * its travel), roads with `oneway` have a single direction, and two-way roads give one set
 * of lanes per direction.
 *
 * A lane is parameterised by `s`, meters along its own direction of travel. Links say where
 * a car on that lane may move to another: at the lane's end (continuing round a bend, a
 * ramp that meets an avenue) or part-way along it (an exit ramp, a turn at a crossing).
 * Crossings of city streets also get traffic lights.
 */

import { clamp, wrapAngle } from '../core/mathx.js';
import { crossClear } from '../world/junctions.js';

/** @typedef {import('../world/roads.js').Road} Road */
/**
 * @typedef {{ lane: Lane, at: number, toS: number, kind: 'end' | 'exit' | 'turn', weight: number, x?: number, z?: number, top?: number, yield?: { lanes: Lane[], at: number, mouths?: { lane: Lane, s: number }[] } }} Link
 * @typedef {{
 *   id: string, road: Road, dir: 1 | -1, index: number, offset: number, length: number, limit: number,
 *   cls: string, oneway: boolean, closed: boolean, width: number,
 *   ends: Link[], mids: Link[], links?: Link[], stops: Stop[], out?: number
 * }} Lane
 * @typedef {{ s: number, node?: LightNode, axis?: 0 | 1, box?: number, yield?: { lanes: Lane[], at: number, mouths?: { lane: Lane, s: number }[] } }} Stop
 *   `box` is how far it is to the other side of the crossing, where a car may only go in when it can get out
 * @typedef {{
 *   x: number, z: number, offset: number,
 *   _axes?: Map<string, 0 | 1>,
 *   _dirs?: Map<0 | 1, { tx: number, tz: number }>
 * }} LightNode
 */

const LANE_WIDTH = 3.5;
/** How near an end of a road must be to another road to join it, meters. */
const JOIN = 12;
/** Meters before its landing on an exit ramp that a car leaves the carriageway, so the move is a lane change, not a jog. */
const EXIT_LEAD = 30;
/** A ramp this near the dead end of the road it leaves is the only way on, meters. */
const LAST_RAMP = 90;
/** Cars go from one expressway over the lights into the next one no faster than this, m/s. */
const CROSS_TOP = 12;
/** Seconds of green, of yellow, and of red for both sides while the last cars clear the crossing. */
const CYCLE = { green: 12, yellow: 2.2, clear: 2.4 };
/** Whether a road definition is a pedestrian stepway or passage. @param {import('../world/layout.js').RoadDef} [def] */
const isWalk = (def) => typeof def?.walk === 'string';

/** Light phase for an axis at time t: 'green', 'yellow' or 'red'. @param {LightNode} [node] @param {0 | 1} [axis] @param {number} [t] */
export function lightState(node, axis, t = 0) {
  if (!node || axis === undefined) return 'green';
  const period = 2 * (CYCLE.green + CYCLE.yellow + CYCLE.clear);
  let u = (t + node.offset) % period;
  if (axis === 1) u = (u + period / 2) % period;
  if (u < CYCLE.green) return 'green';
  if (u < CYCLE.green + CYCLE.yellow) return 'yellow';
  return 'red';
}

export class TrafficNet {
  /** @param {import('../world/roads.js').RoadNetwork} network */
  constructor(network) {
    this.network = network;
    /** @type {Lane[]} */
    this.lanes = [];
    /** @type {Map<string, Lane[]>} */
    this.byRoad = new Map();
    /** @type {LightNode[]} */
    this.nodes = [];
    /** @type {{ through: Road, s: number, lanes: { lane: Lane, s: number }[] }[]} */
    this.mouthsAt = [];
    /** Every road one can drive along: a jump beside another road is none, who stands on it stands on that road (`lanesAt`). */
    this.roads = network.roads.filter((r) => !(/** @type {any} */ (r.def).rampLift));
    for (const road of this.roads) this.addLanes(road);
    for (const road of this.roads) this.linkRoadEnds(road);
    for (const road of this.roads) if (road.def.link) this.linkRamp(road);
    this.linkCrossings();
    for (const lane of this.lanes) if (!lane.closed && !lane.ends.length && !lane.road.def.spur) this.lastWayOut(lane);
    // Nor does anybody turn into the piece behind it.
    const behind = (/** @type {Link} */ l) => l.toS > (l.lane.out ?? Infinity);
    for (const lane of this.lanes) {
      for (const m of lane.mids) if (behind(m)) m.weight = 0;
      if (lane.ends.some((e) => e.weight > 0 && !behind(e))) for (const e of lane.ends) if (behind(e)) e.weight = 0;
      // GPS routing reads `lane.links`; omitting walks keeps GPS strictly on vehicle roads.
      lane.links = [...lane.ends, ...lane.mids].filter((l) => !isWalk(l.lane.road.def));
    }
    /** Each lane's number, for the keys of `route`. @type {Map<Lane, number>} */
    this.order = new Map(this.lanes.map((l, i) => [l, i]));
    /** Total lane length, meters. */
    this.length = this.lanes.reduce((a, l) => a + l.length, 0);
  }

  /**
   * A street that just stops: every car takes the last crossing before that. It drove to the end and vanished there (0.55.0).
   * `out` is where that is; no car starts past it.
   * @param {Lane} lane
   */
  lastWayOut(lane) {
    const ways = lane.mids.filter((m) => !isWalk(m.lane.road.def));
    lane.out = Math.max(-1, ...ways.map((m) => m.at));
    const last = ways.filter((m) => m.at > /** @type {number} */ (lane.out) - 15);
    const own = last.filter((m) => m.weight > 0);
    for (const m of own.length ? own : last) {
      m.weight = 1;
      // Whoever missed it comes back the other way, so a turn across that side gives way, onto a ramp too.
      if (!lane.oneway) m.yield ??= this.crossing(lane, m.at, m.lane, m.toS, lane.dir > 0 ? m.at : lane.length - m.at);
    }
  }

  /** @param {Road} road */
  addLanes(road) {
    const def = road.def;
    const oneway = !!def.oneway;
    const total = def.lanes || (oneway ? 1 : 2);
    const per = oneway ? total : Math.max(1, Math.round(total / 2));
    /** @type {Lane[]} */
    const list = [];
    for (const dir of /** @type {(1 | -1)[]} */ (oneway ? [1] : [1, -1])) {
      for (let i = 0; i < per; i++) {
        const width = oneway ? (2 * road.hw) / per : road.hw / per;
        let offset = road.hw - (i + 0.5) * width;
        if (!oneway && per === 1) offset = Math.min(offset, road.hw - 0.3 - 1.25);
        list.push({
          id: `${road.id}:${dir > 0 ? 'f' : 'r'}${i}`,
          road, dir, index: i, offset, width,
          length: road.path.length,
          limit: (def.limit || 50) / 3.6,
          cls: def.cls || 'street',
          oneway,
          closed: road.path.closed,
          ends: [], mids: [], stops: [],
        });
      }
    }
    this.byRoad.set(road.id, list);
    this.lanes.push(...list);
  }

  /** @param {string} roadId @param {1 | -1} dir @param {number} [index] */
  lane(roadId, dir, index = 0) {
    return (this.byRoad.get(roadId) || []).find((l) => l.dir === dir && l.index === index);
  }

  /**
   * Position, unit travel tangent and height of a lane at arc length s.
   * @param {Lane} lane @param {number} s
   * @param {{ x: number, z: number, tx: number, tz: number, y: number }} out
   */
  sample(lane, s, out) {
    const p = lane.road.path;
    const ps = lane.dir > 0 ? s : p.length - s;
    const q = _q;
    p.sample(lane.closed ? p.wrapS(ps) : clamp(ps, 0, p.length), q);
    const tx = lane.dir * q.tx;
    const tz = lane.dir * q.tz;
    const road = lane.road;
    const at = lane.closed ? p.wrapS(ps) : clamp(ps, 0, p.length);
    // Where the road widens (a toll plaza) its lanes spread with it.
    const offset = road.widen.length ? (lane.offset * road.hwAt(at)) / road.hw : lane.offset;
    out.x = q.x + tz * offset;
    out.z = q.z - tx * offset;
    out.tx = tx;
    out.tz = tz;
    out.y = road.heightAt(at, lane.dir * offset);
    return out;
  }

  /** Lane arc length for a position `ps` along the road's own path. @param {Lane} lane @param {number} ps */
  laneS(lane, ps) {
    return lane.dir > 0 ? ps : lane.road.path.length - ps;
  }

  /**
   * Every lane of the road under (x, z), with its arc length there: where a car standing at that
   * point could be met. `y` keeps a car under a deck from finding the road on top; `reach` lets a
   * point just off the road find it. Empty when no road is near.
   * @param {number} x @param {number} z @param {number} [y] @param {number} [reach]
   * @returns {{ lane: Lane, s: number }[]}
   */
  lanesAt(x, z, y = -Infinity, reach = 0) {
    if (!this.network.query(x, z, _hit, reach, -Infinity, y)) return [];
    const jump = /** @type {any} */ (_hit.road.def).rampLift && this.network.byId.get(/** @type {any} */ (_hit.road.def).slideParent);
    const ps = jump ? jump.path.nearest(x, z).s : _hit.s;
    return (this.byRoad.get((jump || _hit.road).id) || []).map((lane) => ({ lane, s: this.laneS(lane, ps) }));
  }

  /**
   * The lane a car at (x, z) heading `yaw` is driving in: on the road under it, the direction
   * that matches its heading and the lane nearest its offset. Null off the road.
   * @param {number} x @param {number} z @param {number} yaw @param {number} [y] @param {number} [reach]
   * @returns {{ lane: Lane, s: number } | null}
   */
  locate(x, z, yaw, y = -Infinity, reach = 0) {
    let best = null;
    let bd = Infinity;
    const hx = Math.sin(yaw);
    const hz = Math.cos(yaw);
    for (const c of this.lanesAt(x, z, y, reach)) {
      this.sample(c.lane, c.s, _s);
      const back = _s.tx * hx + _s.tz * hz < 0 ? 100 : 0;
      const d = Math.hypot(_s.x - x, _s.z - z) + back;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /**
   * The shortest drive on the lanes from (lane, s) to any of `goals`: A* over the links (a
   * turn, an exit, the end of a lane), with a U-turn onto the other direction of a two-way road
   * costing `uturn` meters when it is given. Returns the cost in meters and the first move: the
   * link to take, a U-turn, or null when the goal is straight ahead on this lane. Null when no
   * goal is within `maxCost`.
   * @param {Lane} lane @param {number} s @param {{ lane: Lane, s: number }[]} goals
   * @param {{ maxCost?: number, uturn?: number, chutes?: boolean, alleys?: boolean, fords?: boolean, walks?: boolean }} [opts]
   * @returns {{ cost: number, first: null | { link: Link } | { uturn: Lane, s: number } } | null}
   */
  route(lane, s, goals, { maxCost = 2500, uturn = 0, chutes = false, alleys = true, fords = false, walks = false } = {}) {
    if (!goals.length) return null;
    const shut = (/** @type {import('../world/layout.js').RoadDef} */ to, /** @type {import('../world/layout.js').RoadDef} */ from) => (!chutes && to.chute && !from.chute) || (!alleys && to.alley && !from.alley) || (!fords && to.ford && !from.ford) || (!walks && isWalk(to) && !isWalk(from));
    // No way is shorter than the straight line.
    const { x, z } = this.sample(lane, s, _ra);
    if (goals.every((g) => Math.hypot(this.sample(g.lane, g.s, _rb).x - x, _rb.z - z) > maxCost + 60)) return null;
    /** @type {Map<Lane, number[]>} */
    const goalAt = new Map();
    for (const g of goals) {
      const list = goalAt.get(g.lane);
      if (list) list.push(g.s);
      else goalAt.set(g.lane, [g.s]);
    }
    // What is at least still to drive: most of the straight line to the circle round the goals. Without it a search over 2 km looked at every
    // lane within 2 km and took 5 ms, twice in some steps of a pursuit.
    let gx = 0;
    let gz = 0;
    for (const g of goals) {
      this.sample(g.lane, g.s, _rb);
      gx += _rb.x / goals.length;
      gz += _rb.z / goals.length;
    }
    let round = SHORT_CUT;
    for (const g of goals) round = Math.max(round, SHORT_CUT + Math.hypot(this.sample(g.lane, g.s, _rb).x - gx, _rb.z - gz));
    const left = (/** @type {number} */ px, /** @type {number} */ pz) => Math.max(0, STRAIGHT * Math.hypot(px - gx, pz - gz) - round);
    const heap = new MinHeap();
    /** @type {Map<number, number>} */
    const best = new Map();
    /** @type {Map<Lane, number[]>} */
    const entered = new Map();
    // Asked before a state is put on the heap: without it four in five that came off it were old news.
    const cheaper = (/** @type {Lane} */ l, /** @type {number} */ at, /** @type {number} */ g) => {
      const key = this.order.get(l) * 4096 + Math.round(at / 15);
      if ((best.get(key) ?? Infinity) <= g) return false;
      best.set(key, g);
      return true;
    };
    const take = (/** @type {Link} */ link, /** @type {number} */ g, /** @type {any} */ first) => {
      if (link.x === undefined) {
        this.sample(link.lane, link.toS, _rb);
        link.x = _rb.x;
        link.z = _rb.z;
      }
      const h = left(link.x, /** @type {number} */ (link.z));
      if (g + h <= maxCost && cheaper(link.lane, link.toS, g)) heap.push(g + h, { lane: link.lane, s: link.toS, g, h, first: first || { link }, done: false });
    };
    heap.push(0, { lane, s, g: 0, h: left(x, z), first: null, done: false });
    let pops = 0;
    while (heap.size && pops++ < ROUTE_POPS) {
      const st = heap.pop()[1];
      const cost = st.g;
      if (st.done) return cost > maxCost ? null : { cost, first: st.first };
      const L = st.lane;
      if (/** @type {number} */ (best.get(this.order.get(L) * 4096 + Math.round(st.s / 15))) < cost) continue;
      // Who came onto this lane earlier and farther back drives by here for less: everything ahead is theirs, only turning round here is not.
      let seen = entered.get(L);
      if (!seen) entered.set(L, (seen = []));
      let behind = false;
      if (!L.closed) for (let i = 0; i < seen.length && !behind; i += 2) behind = seen[i] <= st.s && seen[i + 1] + st.s - seen[i] <= cost;
      if (!behind) seen.push(st.s, cost);
      const ahead = (at) => {
        let ds = at - st.s;
        if (L.closed && ds < 0) ds += L.length;
        return ds;
      };
      for (const gs of (!behind && goalAt.get(L)) || []) {
        const ds = ahead(gs);
        const g = cost + Math.max(0, ds);
        if (ds >= -3) heap.push(g, { lane: L, s: gs, g, h: 0, first: st.first, done: true });
      }
      for (const link of behind ? [] : L.mids) {
        if (shut(link.lane.road.def, L.road.def)) continue;
        const ds = ahead(link.at);
        if (ds >= 0) take(link, cost + ds + TURN_COST, st.first);
      }
      for (const link of behind ? [] : L.ends) {
        if (shut(link.lane.road.def, L.road.def)) continue;
        const ds = ahead(link.at);
        if (ds >= 0) take(link, cost + ds + TURN_COST, st.first);
      }
      if (uturn && !L.oneway) {
        const ps = L.dir > 0 ? st.s : (L.closed ? (L.length - st.s) % L.length : L.length - st.s);
        if (!L.road.bores.length || !L.road.boreAt(ps)) {
          const back = this.lane(L.road.id, L.dir > 0 ? -1 : 1, 0);
          const bs = L.length - st.s;
          if (back && cheaper(back, bs, cost + uturn)) {
            heap.push(cost + uturn + st.h, { lane: back, s: bs, g: cost + uturn, h: st.h, first: st.first || { uturn: back, s: bs }, done: false });
          }
        }
      }
    }
    return null;
  }

  /** The lanes that can be entered from a point on another road's centerline, near `ps`. */
  joinTargets(road, ps, arrive, limit = -0.3) {
    const out = [];
    for (const lane of this.byRoad.get(road.id) || []) {
      if (lane.index !== 0) continue;
      const s = this.laneS(lane, ps);
      // A lane that ends right here leads nowhere: only lanes with road ahead can be entered.
      if (!lane.closed && lane.length - s < 15) continue;
      this.sample(lane, s, _s);
      if (_s.tx * arrive.tx + _s.tz * arrive.tz < limit) continue;
      out.push({ lane, s });
    }
    return out;
  }

  /** The index of the lane next to the middle of the road. @param {Lane} lane */
  inner(lane) {
    return (this.byRoad.get(lane.road.id) || []).reduce((m, l) => (l.dir === lane.dir ? Math.max(m, l.index) : m), 0);
  }

  /** The lane a turn is made from and into: the inner one to the right, across the road, the outer one to the left. @param {Lane} lane @param {boolean} right */
  turnLane(lane, right) {
    return right ? this.inner(lane) : 0;
  }

  /** The cosine between the ways of two lanes at two places. @param {Lane} from @param {number} s @param {Lane} to @param {number} toS */
  bends(from, s, to, toS) {
    const a = this.sample(from, s, _ra);
    const b = this.sample(to, toS, _rb);
    return a.tx * b.tx + a.tz * b.tz;
  }

  /** Whether going from (from, s) on to (to, toS) is a turn to the right. @param {Lane} from @param {number} s @param {Lane} to @param {number} toS */
  turnsRight(from, s, to, toS) {
    const a = this.sample(from, s, _ra);
    const b = this.sample(to, toS, _rb);
    return b.tz * a.tx - b.tx * a.tz > 0;
  }

  /**
   * What a turn has to give way to: a right turn crosses the lanes of its own road that come the other way (traffic keeps left).
   * @param {Lane} from @param {number} s where the turn leaves it @param {Lane} to @param {number} toS where the turn lands
   * @param {number} at the crossing's place along `from`'s road @param {{ lane: Lane, s: number }[]} [mouths] the side roads that end there
   * @returns {Link['yield']}
   */
  crossing(from, s, to, toS, at, mouths) {
    const { tx, tz } = this.sample(from, s, { x: 0, z: 0, tx: 0, tz: 0, y: 0 });
    const out = this.sample(to, toS, { x: 0, z: 0, tx: 0, tz: 0, y: 0 });
    if (out.tx * tz - out.tz * tx > 0) return undefined;
    return { lanes: (this.byRoad.get(from.road.id) || []).filter((l) => l.dir !== from.dir), at, mouths };
  }

  /**
   * The lights where an expressway ends on the side of a road: its lanes came to a give-way there that three of them had to pass in turn, and
   * stood in a queue the length of a block. The through road's stops are added here, the end's own are returned.
   * @param {Road} road @param {number} s @param {Road} through @param {number} at
   * @returns {{ node: LightNode, axis: 1 }}
   */
  endLight(road, s, through, at) {
    const q = { ...through.path.sample(at) };
    const e = { ...road.path.sample(s) };
    let node = this.nodes.find((n) => Math.hypot(n.x - q.x, n.z - q.z) < 26);
    if (!node) {
      node = {
        x: q.x, z: q.z, offset: (this.nodes.length * 5.3) % 30,
        _axes: new Map([[through.id, 0], [road.id, 1]]),
        _dirs: new Map([[0, { tx: q.tx, tz: q.tz }], [1, { tx: e.tx, tz: e.tz }]]),
      };
      this.nodes.push(node);
    }
    const back = crossClear(road.hw, through.hw, q.tx * e.tz - q.tz * e.tx) + 3.5;
    for (const lane of this.byRoad.get(through.id) || []) {
      const [from, to] = [this.laneS(lane, at) - back, this.laneS(lane, at) + back];
      const line = lane.stops.find((st) => st.node === node);
      if (!line) lane.stops.push({ s: from, node, axis: 0, box: to - from });
      else if (line.box) {
        // The two carriageways of an expressway end side by side: the line is before the first of them, and the way out behind the last.
        const end = Math.max(line.s + line.box, to);
        line.s = Math.min(line.s, from);
        line.box = end - line.s;
      }
    }
    return { node, axis: 1 };
  }

  /**
   * The side road lanes that end at one place of a through road, `mouth` among them: they take turns.
   * @param {Road} through @param {number} s @param {{ lane: Lane, s: number }} mouth
   */
  mouths(through, s, mouth) {
    let list = this.mouthsAt.find((m) => m.through === through && Math.abs(m.s - s) < JOIN);
    if (!list) this.mouthsAt.push((list = { through, s, lanes: [] }));
    list.lanes.push(mouth);
    return list.lanes;
  }

  /**
   * The road that ends or begins on the other side of a through road, opposite an end of `road`: together they are one way straight across.
   * An expressway goes on into the first meters of another one.
   * @param {Road} road @param {{ x: number, z: number }} at @param {{ tx: number, tz: number }} arrive the way out of `road` there
   * @returns {{ road: Road, far: boolean } | null} `far` when it is that road's end and not its beginning
   */
  facing(road, at, arrive) {
    for (const other of this.roads) {
      const starts = road.def.cls === 'expressway' && other.def.cls === 'ramp' && other.def.link?.to.s === 0;
      // Who turns off by a curve needs no light, and nobody comes at one across it.
      if (other === road || road.def.delta || other.def.delta || other.path.closed || !(starts || LIT.has(other.def.cls || 'street')) || other.surface !== 'asphalt') continue;
      for (const far of [false, true]) {
        const q = other.path.sample(far ? other.path.length : 0, _q);
        if (Math.hypot(q.x - at.x, q.z - at.z) > FACING) continue;
        if ((q.tx * arrive.tx + q.tz * arrive.tz) * (far ? -1 : 1) > 0.6) return { road: other, far };
      }
    }
    return null;
  }

  /** Whether a through road runs between the ends of two roads that face each other: cars go over it, not past it. @param {Road} road @param {Road} other @param {{ x: number, z: number }} at */
  betweenEnds(road, other, at) {
    if (!LIT.has(other.def.cls || 'street') || !(LIT.has(road.def.cls || 'street') || road.def.cls === 'expressway')) return false;
    return this.roads.some((r) => {
      if (r === road || r === other || !LIT.has(r.def.cls || 'street')) return false;
      const h = r.path.nearest(at.x, at.z);
      return Math.hypot(h.x - at.x, h.z - at.z) < JOIN && h.s >= JOIN && r.path.length - h.s >= JOIN && Math.abs(r.heightAt(h.s) - road.heightAt(road.path.nearest(at.x, at.z).s)) <= 2;
    });
  }

  /** Joins at the ends of a road to other roads that start, end or pass nearby. @param {Road} road */
  linkRoadEnds(road) {
    if (road.path.closed) {
      for (const lane of this.byRoad.get(road.id) || []) lane.ends.push({ lane, at: lane.length, toS: 0, kind: 'end', weight: 1 });
      return;
    }
    const cls = road.def.cls;
    for (const lane of this.byRoad.get(road.id) || []) {
      this.sample(lane, lane.length, _a);
      const arrive = { tx: _a.tx, tz: _a.tz };
      const endS = lane.dir > 0 ? road.path.length : 0;
      const pEnd = road.path.sample(endS, _q2);
      const hEnd = road.heightAt(endS);
      for (const other of this.roads) {
        if (other === road || other.id === road.def.twin || other.def.cls === 'expressway') continue;
        if (cls === 'ramp' && road.def.link && other.id === road.def.link.from.id) continue;
        const hit = other.path.nearest(pEnd.x, pEnd.z);
        // Heights, not lifts: a road ending under a deck must not join it, but an elevated road
        // ending on a ramp lifted to meet it (the Kurogane Line) must.
        if (Math.hypot(pEnd.x - hit.x, pEnd.z - hit.z) > JOIN || Math.abs(other.heightAt(hit.s) - hEnd) > 2) continue;
        const nearEnd = hit.s < JOIN || other.path.length - hit.s < JOIN;
        if (!nearEnd && other.def.cls !== 'ramp') {
          const throughLanes = this.byRoad.get(other.id) || [];
          const ot = other.path.sample(hit.s);
          const stopS = Math.max(0, lane.length - (crossClear(other.hw, road.hw, pEnd.tx * ot.tz - pEnd.tz * ot.tx) + 3.5));
          const mouths = this.mouths(other, hit.s, { lane, s: stopS });
          const across = !isWalk(road.def) && (LIT.has(cls || 'street') || cls === 'expressway') ? this.facing(road, { x: ot.x, z: ot.z }, arrive) : null;
          const lit = !isWalk(road.def) && !isWalk(other.def) && (cls === 'expressway' || !!across || (!road.def.delta && MAIN.has(cls || '') && MAIN.has(other.def.cls || '')));
          if (!lane.stops.some((st) => st.yield && Math.abs(st.s - stopS) < 5)) {
            lane.stops.push({ s: stopS, yield: { lanes: throughLanes, at: hit.s, mouths }, ...(lit ? this.endLight(road, endS, other, hit.s) : {}) });
          }
          for (const tl of throughLanes) {
            const targetS = this.laneS(tl, hit.s);
            const right = this.turnsRight(lane, lane.length, tl, targetS);
            // Where two expressways run on into each other nobody turns right, across the other's cars.
            const noRight = right && across?.road.def.cls === 'ramp';
            if (tl.index !== this.turnLane(tl, right) || lane.ends.some((e) => e.lane === tl)) continue;
            const ends = this.turnEnds(lane, lane.length, tl, targetS, stopS);
            lane.ends.push({ lane: tl, ...ends, kind: 'turn', weight: !noRight && !isWalk(other.def) && !other.def.chute && !other.def.ford && !other.def.spur && (lane.index === this.turnLane(lane, right) || !right === lane.index < this.inner(lane)) ? 0.5 : 0 });
          }
          // After the turns: a car that changed lanes late takes the first way on, which must not be a dead end.
          if (across) {
            const away = across.far ? -1 : 1;
            const on = this.lane(across.road.id, away, Math.min(lane.index, this.inner(/** @type {Lane} */ (this.lane(across.road.id, away, 0)))));
            if (on && !lane.ends.some((e) => e.lane === on)) {
              /** @type {Link} */
              const over = { lane: on, ...this.turnEnds(lane, lane.length, on, 0, stopS), kind: 'turn', weight: across.road.def.spur || across.road.def.chute || across.road.def.ford ? 0 : 1 };
              if (across.road.def.cls === 'ramp') lane.ends.unshift({ ...over, top: CROSS_TOP });
              else lane.ends.push(over);
            }
          }
          for (const tl of throughLanes) {
            const throughS = this.laneS(tl, hit.s);
            const back = lane.dir > 0 ? -1 : 1;
            const depart0 = this.lane(road.id, back, 0);
            if (!depart0) break;
            const right = this.turnsRight(tl, throughS, depart0, 3);
            const departLane = this.lane(road.id, back, this.turnLane(depart0, right));
            if (!departLane || tl.mids.some((m) => m.lane === departLane && Math.abs(m.at - (throughS - 2)) < 15)) continue;
            const mid = Math.max(0, throughS - 2);
            tl.mids.push({ lane: departLane, ...this.turnEnds(tl, mid, departLane, 3, Math.max(0, mid - TURN_EARLY)), kind: 'turn', weight: tl.index === this.turnLane(tl, right) && throughS > 8 && !road.def.spur && !road.def.chute && !road.def.ford && !isWalk(road.def) && this.bends(tl, throughS, departLane, 3) > TOO_SHARP ? 0.14 : 0, yield: this.crossing(tl, throughS, departLane, 3, hit.s, mouths) });
          }
        } else if (!this.betweenEnds(road, other, pEnd)) {
          const turnLimit = Math.hypot(pEnd.x - hit.x, pEnd.z - hit.z) < 2 && (hit.s < 3 || other.path.length - hit.s < 3) ? -0.95 : -0.3;
          for (const t of this.joinTargets(other, hit.s, arrive, turnLimit)) {
            // Two roads that meet at a corner: round it, not through its point.
            const ends = cls !== 'ramp' && other.def.cls !== 'ramp' ? this.turnEnds(lane, lane.length, t.lane, t.s, Math.max(0, lane.length - TURN_EARLY)) : { at: lane.length, toS: t.s };
            lane.ends.push({ lane: t.lane, ...ends, kind: 'end', weight: other.def.spur || other.def.chute || other.def.ford || isWalk(other.def) ? 0 : 1 });
          }
        }
      }
    }
  }

  /**
   * A ramp's two joins: the exit ramp leaves the left lane of its carriageway part-way along it,
   * the entry ramp merges into that lane at the end.
   * @param {Road} ramp
   */
  linkRamp(ramp) {
    const link = /** @type {NonNullable<typeof ramp.def.link>} */ (ramp.def.link);
    const rl = this.lane(ramp.id, 1, 0);
    if (!rl) return;
    const from = this.network.byId.get(link.from.id);
    const to = this.network.byId.get(link.to.id);
    if (!from || !to) return;
    if (from.def.cls === 'expressway') {
      const cl = this.lane(from.id, 1, 0);
      const atEnd = !from.path.closed && link.from.s >= from.path.length - 1;
      if (cl && !atEnd) {
        const hasSlip = ramp.def.slip && ramp.def.slip.carriageId === from.id;
        const toS = hasSlip && ramp.def.taper && ramp.def.taper.from < ramp.def.taper.to ? ramp.def.taper.s1 : 0;
        // The car leaves its lane EXIT_LEAD meters before the station it lands on: leaving beside
        // it made the curve a sideways jog (7.4 m across in 9 m onto a two-lane ramp), which swung
        // a tanker's tail into the ramp's rail (T-01).
        const lead = hasSlip ? Math.min(EXIT_LEAD, toS) : 0;
        const fromS = hasSlip ? ramp.def.slip.attach[0] + (toS - lead - ramp.def.slip.rampAttach[0]) : link.from.s;
        cl.mids.push({ lane: rl, at: this.laneS(cl, fromS), toS, kind: 'exit', weight: 0.22 });
      }
    } else {
      for (const dir of /** @type {const} */ ([1, -1])) {
        const al = this.lane(from.id, dir, 0);
        if (!al) continue;
        const at = this.laneS(al, link.from.s) - 6;
        // The last ramp before a road stops on an island in the sea: everybody takes it, from either lane.
        const last = al.length - at < LAST_RAMP && !al.ends.length;
        for (const l of last ? this.byRoad.get(from.id).filter((o) => o.dir === dir) : [al]) {
          l.mids.push({ lane: rl, ...this.turnEnds(l, at, rl, 0, Math.max(0, at - TURN_EARLY)), kind: 'turn', weight: last ? 1 : 0.2 });
        }
      }
    }
    if (to.def.cls === 'expressway') {
      const cl = this.lane(to.id, 1, 0);
      if (cl) {
        rl.ends.length = 0;
        const hasSlip = ramp.def.slip && ramp.def.slip.carriageId === to.id;
        const at = hasSlip && ramp.def.taper && ramp.def.taper.to < ramp.def.taper.from ? ramp.def.taper.s0 : rl.length;
        const toS = hasSlip ? ramp.def.slip.attach[0] + (at - ramp.def.slip.rampAttach[0]) : link.to.s;
        rl.length = at;
        rl.ends.push({ lane: cl, at, toS: this.laneS(cl, toS), kind: 'end', weight: 1 });
        // The first meters of a carriageway have all its lanes.
        if (!hasSlip) {
          for (const l of this.byRoad.get(ramp.id) || []) {
            const on = l === rl ? null : this.lane(to.id, 1, l.index);
            if (on) l.ends = [{ lane: on, at: l.length, toS: this.laneS(on, toS), kind: 'end', weight: 1 }];
          }
        }
      }
    }
  }

  /** Turns and traffic lights where city streets and surface arterials cross. */
  linkCrossings() {
    // A curve at a T only joins the two roads: its ends reach their middle and would pass for crossings.
    const surfaceRoads = this.roads.filter(
      (r) => !r.def.oneway && !r.def.delta && LIT.has(r.def.cls || 'street')
    );
    const pts = surfaceRoads.map((r) => {
      const a = [];
      for (let s = 0; s < r.path.length; s += 8) {
        const q = r.path.sample(s);
        a.push([q.x, q.z, s]);
      }
      if (a.length === 0 || a[a.length - 1][2] < r.path.length) {
        const q = r.path.sample(r.path.length);
        a.push([q.x, q.z, r.path.length]);
      }
      return a;
    });
    const boxes = pts.map((a) => a.reduce((q, [x, z]) => [Math.min(q[0], x), Math.max(q[1], x), Math.min(q[2], z), Math.max(q[3], z)], [Infinity, -Infinity, Infinity, -Infinity]));
    const ccw = (a, b, c) => (c[1] - a[1]) * (b[0] - a[0]) > (b[1] - a[1]) * (c[0] - a[0]);
    const cross = (a, b, c, d) => ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);

    /** @type {{ ra: Road, sa: number, rb: Road, sb: number, x: number, z: number }[]} */
    const intersections = [];

    for (let a = 0; a < surfaceRoads.length; a++) {
      for (let b = a + 1; b < surfaceRoads.length; b++) {
        const ra = surfaceRoads[a];
        const rb = surfaceRoads[b];
        const q = boxes[b];
        if (boxes[a][0] > q[1] + 20 || boxes[a][1] < q[0] - 20 || boxes[a][2] > q[3] + 20 || boxes[a][3] < q[2] - 20) continue;
        for (let i = 0; i + 1 < pts[a].length; i++) {
          if (pts[a][i][0] < q[0] - 20 || pts[a][i][0] > q[1] + 20 || pts[a][i][1] < q[2] - 20 || pts[a][i][1] > q[3] + 20) continue;
          for (let j = 0; j + 1 < pts[b].length; j++) {
            const A = pts[a][i];
            const B = pts[a][i + 1];
            const C = pts[b][j];
            const D = pts[b][j + 1];
            if (Math.abs(A[0] - C[0]) > 20 || Math.abs(A[1] - C[1]) > 20 || !cross(A, B, C, D)) continue;
            const hitA = ra.path.nearest(A[0], A[1], undefined, Math.round((A[2] - 12) / 2), Math.round((A[2] + 20) / 2));
            const hitB = rb.path.nearest(C[0], C[1], undefined, Math.round((C[2] - 12) / 2), Math.round((C[2] + 20) / 2));
            if (ra.liftAt(hitA.s) > 2 || rb.liftAt(hitB.s) > 2 || Math.abs(ra.heightAt(hitA.s) - rb.heightAt(hitB.s)) > 3) continue;
            if ((ra.bores.length && ra.boreAt(hitA.s)) || (rb.bores.length && rb.boreAt(hitB.s))) continue;
            intersections.push({ ra, sa: hitA.s, rb, sb: hitB.s, x: hitA.x, z: hitA.z });
          }
        }
      }
    }

    for (const ix of intersections) {
      // Nobody hangs a traffic light where two alleys meet or where a pedestrian walk crosses a street.
      if (ix.ra.def.alley && ix.rb.def.alley) continue;
      if (isWalk(ix.ra.def) || isWalk(ix.rb.def)) {
        const arms = [
          { road: ix.ra, ps: ix.sa, crossRoad: ix.rb, cps: ix.sb },
          { road: ix.rb, ps: ix.sb, crossRoad: ix.ra, cps: ix.sa },
        ];
        for (const { road, ps, crossRoad, cps } of arms) {
          for (const lane of this.byRoad.get(road.id) || []) {
            const s = this.laneS(lane, ps);
            const ct = crossRoad.path.sample(cps);
            const rt = road.path.sample(ps);
            const stopS = s - (crossClear(crossRoad.hw, road.hw, rt.tx * ct.tz - rt.tz * ct.tx) + 3.5);
            for (const other of this.byRoad.get(crossRoad.id) || []) {
              const so = this.laneS(other, cps);
              const right = this.turnsRight(lane, s, other, so);
              if (other.index !== this.turnLane(other, right)) continue;
              this.sample(lane, s, _a);
              this.sample(other, so, _s);
              const dot = _a.tx * _s.tx + _a.tz * _s.tz;
              if (Math.abs(dot) > 0.85) continue;
              if (!lane.mids.some((m) => m.lane === other && Math.abs(m.at - (s - 2)) < 25)) {
                const { at, toS } = this.turnEnds(lane, s - 2, other, so + 3, stopS);
                lane.mids.push({ lane: other, at, toS, kind: 'turn', weight: 0, yield: this.crossing(lane, s, other, toS, ps) });
              }
            }
          }
        }
        continue;
      }
      let node = this.nodes.find((n) => Math.hypot(n.x - ix.x, n.z - ix.z) < 26);
      if (!node) {
        node = {
          x: ix.x,
          z: ix.z,
          offset: (this.nodes.length * 5.3) % 30,
          _axes: new Map(),
          _dirs: new Map(),
        };
        this.nodes.push(node);
      }
      if (!node._axes) {
        node._axes = new Map();
        node._dirs = new Map();
      }

      const getAxis = (road, s) => {
        if (node._axes.has(road.id)) return node._axes.get(road.id);
        const q = road.path.sample(s);
        if (node._axes.size === 0) {
          node._axes.set(road.id, 0);
          node._dirs.set(0, { tx: q.tx, tz: q.tz });
          return 0;
        }
        if (!node._dirs.has(1)) {
          node._axes.set(road.id, 1);
          node._dirs.set(1, { tx: q.tx, tz: q.tz });
          return 1;
        }
        const d0 = node._dirs.get(0);
        const d1 = node._dirs.get(1);
        const dot0 = Math.abs(d0.tx * q.tx + d0.tz * q.tz);
        const dot1 = Math.abs(d1.tx * q.tx + d1.tz * q.tz);
        const axis = dot0 >= dot1 ? 0 : 1;
        node._axes.set(road.id, axis);
        return axis;
      };

      const axisA = getAxis(ix.ra, ix.sa);
      const axisB = getAxis(ix.rb, ix.sb);

      const arms = [
        { road: ix.ra, ps: ix.sa, axis: axisA, crossRoad: ix.rb, cps: ix.sb },
        { road: ix.rb, ps: ix.sb, axis: axisB, crossRoad: ix.ra, cps: ix.sa },
      ];
      for (const { road, ps, axis, crossRoad, cps } of arms) {
        for (const lane of this.byRoad.get(road.id) || []) {
          const s = this.laneS(lane, ps);
          const ct = crossRoad.path.sample(cps);
          const rt = road.path.sample(ps);
          const stopS = s - (crossClear(crossRoad.hw, road.hw, rt.tx * ct.tz - rt.tz * ct.tx) + 3.5);
          if (!lane.stops.some((st) => st.node === node && (Math.abs(st.s - stopS) < 15 || (st.box && stopS > st.s && stopS < st.s + st.box)))) {
            lane.stops.push({ s: stopS, node, axis });
          }
          this.sample(lane, s, _a);
          for (const other of this.byRoad.get(crossRoad.id) || []) {
            const so = this.laneS(other, cps);
            const right = this.turnsRight(lane, s, other, so);
            if (other.index !== this.turnLane(other, right)) continue;
            this.sample(lane, s, _a);
            this.sample(other, so, _s);
            // Where a road ends at the crossing, the lane that comes in has no road left to turn onto, and the one that leaves none behind it:
            // a link for the routes, never a driver's choice; so is a turn from the wrong lane.
            const stub = (!other.closed && other.length - so < 8) || (!lane.closed && s < 3) || lane.index !== this.turnLane(lane, right);
            const dot = _a.tx * _s.tx + _a.tz * _s.tz;
            if (Math.abs(dot) > 0.85) continue;
            // Reached already from the side road's end, perhaps a little way off: a second one there would be a kink.
            if (!lane.mids.some((m) => m.lane === other && Math.abs(m.at - (s - 2)) < 25)) {
              const { at, toS } = this.turnEnds(lane, s - 2, other, so + 3, stopS);
              const back = dot < TOO_SHARP;
              lane.mids.push({ lane: other, at, toS, kind: 'turn', weight: stub || back || other.road.def.spur ? 0 : 0.14, yield: this.crossing(lane, s, other, toS, ps) });
            }
          }
        }
      }
    }

    for (const lane of this.lanes) lane.stops.sort((a, b) => a.s - b.s);
  }

  /**
   * Where a turn leaves its lane and lands on the other: far enough from the point where the two lanes' lines meet for a curve a car can
   * drive (`TURN_WANT`), and never before the lane's stop line. `at` and `toS` are the nearest it may be to the crossing's middle.
   * @param {Lane} lane @param {number} at @param {Lane} other @param {number} toS @param {number} stopS
   */
  turnEnds(lane, at, other, toS, stopS) {
    const a = this.sample(lane, at, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const b = this.sample(other, toS, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const c = corner(a, b);
    // Back almost the way it came: nobody drives that in one go, so the ends stay by the corner and the car goes round there. And from one road
    // onto another that runs on nearly the same way it is a long, easy swing.
    if (a.tx * b.tx + a.tz * b.tz > 0.87) return { at: Math.min(at, Math.max(stopS + 0.5, at - TURN_EASE)), toS: other.closed ? toS + TURN_EASE : Math.min(other.length, toS + TURN_EASE) };
    if (!c || Math.cos(c.bend) < TOO_SHARP) return { at, toS };
    // The sharper the corner, the farther a circle cuts across its inside.
    const narrow = isWalk(lane.road.def) || isWalk(other.road.def);
    const [want, cut] = narrow
      ? (c.right ? [4.5, 0.7] : [3.0, 0.35])
      : (c.right ? TURN_WANT.right : TURN_WANT.left);
    const need = Math.min(want, cut / (1 / Math.cos(c.bend / 2) - 1)) * Math.tan(c.bend / 2);
    const leave = Math.min(at, Math.max(stopS + 0.5, at - Math.max(0, need - c.t)));
    const land = toS + Math.max(0, need - c.u);
    return { at: leave, toS: other.closed ? land : Math.min(other.length, land) };
  }
}

/** Road classes with traffic lights where they cross or face each other, and those that have them at a T too. */
const LIT = new Set(['street', 'arterial', 'mountain']);
const MAIN = new Set(['arterial', 'mountain']);
/** Two road ends this near to the same place on a through road are one crossing (m). */
const FACING = 12;

/** The radius a turn is laid out for where the crossing has room (m): a left one hugs the corner, a right one goes across. The second number is
 * how far it may cut inside the corner. */
const TURN_WANT = { left: [6.5, 2.5], right: [11, 5] };
/** The most a turn off a road without a stop line begins before its crossing (m). */
const TURN_EARLY = 11;
/** How far before and after the meeting point a car moves over onto a road that runs on nearly the same way (m). */
const TURN_EASE = 9;
/** Ways that point back harder than this (the cosine between them) are no driver's choice. */
const TOO_SHARP = -0.7;
/** No turn is wider than this, so a car drives straight up to it (m). */
const TURN_WIDEST = 18;

/** Meters a turn costs on top of its length, so a route does not zigzag for nothing. */
const TURN_COST = 8;
/** The share of the straight line a way takes at least, and the meters a link may jump ahead for free: what keeps a route's search honest. */
const STRAIGHT = 0.95;
const SHORT_CUT = 30;
/** States a route search may expand before it gives up. */
const ROUTE_POPS = 2000;

/** A binary min-heap of [cost, item] pairs. */
class MinHeap {
  constructor() {
    /** @type {[number, any][]} */
    this.a = [];
  }

  get size() {
    return this.a.length;
  }

  /** @param {number} cost @param {any} item */
  push(cost, item) {
    const a = this.a;
    a.push([cost, item]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  /** @returns {[number, any]} */
  pop() {
    const a = this.a;
    const top = a[0];
    const last = /** @type {[number, any]} */ (a.pop());
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** @type {import('../world/roads.js').RoadHit} */
const _hit = { road: /** @type {any} */ (null), s: 0, d: 0, h: 0, edge: 0 };
const _q = { x: 0, z: 0, tx: 0, tz: 1 };
const _q2 = { x: 0, z: 0, tx: 0, tz: 1 };
const _ra = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
const _rb = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
const _a = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
const _s = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };

/**
 * Where the lines of two lanes meet: `t` meters ahead of the first point, `u` before the second, and how far the way bends there.
 * Null when they run nearly the same way or straight back.
 * @param {{ x: number, z: number, tx: number, tz: number }} a @param {{ x: number, z: number, tx: number, tz: number }} b
 */
function corner(a, b) {
  const cross = b.tx * a.tz - b.tz * a.tx;
  if (Math.abs(cross) < 0.08) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return {
    t: (dz * b.tx - dx * b.tz) / cross,
    u: (a.tz * dx - a.tx * dz) / cross,
    bend: Math.abs(wrapAngle(Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz))),
    right: cross < 0,
  };
}

/**
 * A turn as a car drives it: straight up to the corner, round on one circle, straight out of it. Null when the two lines do not meet between the points.
 * @param {{ x: number, z: number, tx: number, tz: number, y?: number }} from
 * @param {{ x: number, z: number, tx: number, tz: number, y?: number }} to
 */
function arcTurn(from, to) {
  const c = corner(from, to);
  if (!c || c.t < 0.8 || c.u < 0.8 || c.bend > 2.7) return null;
  // Copies: the points handed in are scratch objects, and the curve outlives them.
  const q0 = { ...from };
  const q1 = { ...to };
  const tan = Math.tan(c.bend / 2);
  const reach = Math.min(c.t, c.u, TURN_WIDEST * tan);
  const minR = reach / tan;
  const arc = minR * c.bend;
  const into = c.t - reach;
  const out = c.u - reach;
  const length = into + arc + out;
  const way = Math.atan2(q0.tx, q0.tz);
  // Yaw grows to the left, so a right turn takes from it.
  const sign = Math.sign(wrapAngle(Math.atan2(q1.tx, q1.tz) - way));
  const y0 = q0.y ?? 0;
  const y1 = q1.y ?? 0;
  const [sx, sz] = [q0.x + q0.tx * into, q0.z + q0.tz * into];
  return {
    length,
    minR,
    at(/** @type {number} */ u) {
      const d = Math.max(0, Math.min(1, u)) * length;
      const y = y0 + (y1 - y0) * (length > 0 ? d / length : 1);
      if (d <= into) return { x: q0.x + q0.tx * d, y, z: q0.z + q0.tz * d, tx: q0.tx, tz: q0.tz, yaw: way };
      if (d >= into + arc) {
        const back = length - d;
        return { x: q1.x - q1.tx * back, y, z: q1.z - q1.tz * back, tx: q1.tx, tz: q1.tz, yaw: Math.atan2(q1.tx, q1.tz) };
      }
      const turned = (d - into) / minR;
      const ahead = Math.sin(turned) * minR;
      const aside = (1 - Math.cos(turned)) * minR * sign;
      const yaw = way + turned * sign;
      return { x: sx + q0.tx * ahead + q0.tz * aside, y, z: sz + q0.tz * ahead - q0.tx * aside, tx: Math.sin(yaw), tz: Math.cos(yaw), yaw };
    },
  };
}

/**
 * The curve a car takes between two lane points: a circle between two straights (`arcTurn`), or, where the lanes run side by side, a cubic Bezier.
 * Traffic keeps left: a left turn follows a tight arc inside the corner,
 * while a right turn follows a wide arc across the junction.
 * @param {{ x: number, z: number, tx: number, tz: number, y?: number }} q0
 * @param {{ x: number, z: number, tx: number, tz: number, y?: number }} q1
 */
export function buildTurn(q0, q1) {
  const round = arcTurn(q0, q1);
  if (round) return round;
  const dx = q1.x - q0.x;
  const dz = q1.z - q0.z;
  const dist = Math.hypot(dx, dz);
  const cross = q1.tx * q0.tz - q1.tz * q0.tx;

  let d0 = dist * 0.4;
  let d1 = dist * 0.4;

  if (Math.abs(cross) > 0.05) {
    const t = (dz * q1.tx - dx * q1.tz) / cross;
    const u = (q0.tz * dx - q0.tx * dz) / cross;
    if (t > 0 && u > 0) {
      if (cross < 0) {
        d0 = Math.min(t * 0.55, dist * 0.5);
        d1 = Math.min(u * 0.55, dist * 0.5);
      } else {
        d0 = Math.min(t * 0.65, dist * 0.75);
        d1 = Math.min(u * 0.65, dist * 0.75);
      }
    } else if (cross < 0) {
      d0 = dist * 0.35;
      d1 = dist * 0.35;
    } else {
      d0 = dist * 0.55;
      d1 = dist * 0.45;
    }
  }

  const p0 = { x: q0.x, z: q0.z, y: q0.y ?? 0 };
  const p1 = { x: q0.x + q0.tx * d0, z: q0.z + q0.tz * d0, y: q0.y ?? 0 };
  const p2 = { x: q1.x - q1.tx * d1, z: q1.z - q1.tz * d1, y: q1.y ?? 0 };
  const p3 = { x: q1.x, z: q1.z, y: q1.y ?? 0 };

  let length = 0;
  let minR = Infinity;
  let prevX = p0.x;
  let prevZ = p0.z;
  let way = Math.atan2(q0.tx, q0.tz);
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    const u1 = 1 - u;
    const x = u1 * u1 * u1 * p0.x + 3 * u1 * u1 * u * p1.x + 3 * u1 * u * u * p2.x + u * u * u * p3.x;
    const z = u1 * u1 * u1 * p0.z + 3 * u1 * u1 * u * p1.z + 3 * u1 * u * u * p2.z + u * u * u * p3.z;
    const step = Math.hypot(x - prevX, z - prevZ);
    length += step;
    if (step > 0.01) {
      const now = Math.atan2(x - prevX, z - prevZ);
      const bend = Math.abs(wrapAngle(now - way));
      if (bend > 0.02) minR = Math.min(minR, step / bend);
      way = now;
    }
    prevX = x;
    prevZ = z;
  }

  return {
    length, minR,
    at(u) {
      const u1 = 1 - u;
      const c0 = u1 * u1 * u1;
      const c1 = 3 * u1 * u1 * u;
      const c2 = 3 * u1 * u * u;
      const c3 = u * u * u;

      const x = c0 * p0.x + c1 * p1.x + c2 * p2.x + c3 * p3.x;
      const z = c0 * p0.z + c1 * p1.z + c2 * p2.z + c3 * p3.z;
      const y = u1 * p0.y + u * p3.y;

      const d0 = 3 * u1 * u1;
      const d1 = 6 * u1 * u;
      const d2 = 3 * u * u;
      const tx = d0 * (p1.x - p0.x) + d1 * (p2.x - p1.x) + d2 * (p3.x - p2.x);
      const tz = d0 * (p1.z - p0.z) + d1 * (p2.z - p1.z) + d2 * (p3.z - p2.z);
      const yaw = Math.atan2(tx, tz);

      return { x, y, z, tx, tz, yaw };
    },
  };
}
