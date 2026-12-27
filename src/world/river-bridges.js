/**
 * River bridge crossings discovered directly from road paths and river polylines.
 * Pure: no three.js, no DOM, no imports from layout.js or ground.js.
 */

export const BRIDGE_CELL = 16;
/** Vertical distance from the road surface down to a beam bridge's underside (SINK + SLAB). */
export const SLAB_DROP = 1.5;
/** Thickness of a chinkabashi (`lowBridge`) concrete slab, meters. */
export const LOW_SLAB = 0.45;
/** Deck surface height above water for a `lowBridge` crossing, meters. */
export const LOW_HEIGHT = 0.35;
/** Extra span kept clear of road carving beyond each river bank, meters. */
export const BANK_EXTRA = 3;
/** Minimum clearance under a deck before the river beneath is closed to cars, meters. */
export const CLEARANCE_MIN = 3.0;
const HASH_STRIDE = 100003;
const GROUP_REACH = 80;

const cellKey = (/** @type {number} */ cx, /** @type {number} */ cz) => cx * HASH_STRIDE + cz;

/**
 * @typedef {{
 *   roadId: string,
 *   s0: number,
 *   s1: number,
 *   sMid: number,
 *   level: number,
 *   deckY: number,
 *   height: number,
 *   bedY: number,
 *   clearance: number,
 *   river: string,
 *   riverDepth: number,
 *   riverHalf: number,
 *   riverBank: number,
 *   riverCenter: [number, number],
 *   riverDir: [number, number],
 *   kind: 'beam' | 'low',
 *   crossingId: string,
 *   face0?: number, face1?: number,
 * }} RiverSpan
 *
 * @typedef {{
 *   id: string,
 *   river: string,
 *   riverName: string,
 *   riverDepth: number,
 *   riverHalf: number,
 *   riverBank: number,
 *   riverCenter: [number, number],
 *   riverDir: [number, number],
 *   roads: string[],
 *   road: string,
 *   s0: number,
 *   s1: number,
 *   level: number,
 *   deckY: number,
 *   height: number,
 *   clearance: number,
 *   kind: 'beam' | 'low',
 *   spans: RiverSpan[],
 * }} RiverCrossing
 */

/**
 * Shortest distance from `(x, z)` to a river polyline `[x, z, level, halfBed]`.
 * @param {number[][]} pts @param {number} x @param {number} z
 */
function nearestRiverPoint(pts, x, z) {
  let d2 = Infinity;
  let level = 0;
  let halfBed = 0;
  let cx = 0;
  let cz = 0;
  let tx = 0;
  let tz = 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah = 0, aw = 0] = pts[i];
    const [bx, bz, bh = 0, bw = 0] = pts[i + 1];
    const sx = bx - ax;
    const sz = bz - az;
    const len2 = sx * sx + sz * sz;
    const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / len2)) : 0;
    const px = ax + sx * t;
    const pz = az + sz * t;
    const e2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (e2 < d2) {
      d2 = e2;
      level = ah + (bh - ah) * t;
      halfBed = aw + (bw - aw) * t;
      cx = px;
      cz = pz;
      const len = Math.sqrt(len2) || 1;
      tx = sx / len;
      tz = sz / len;
    }
  }
  return { d: Math.sqrt(d2), level, halfBed, cx, cz, tx, tz };
}

/**
 * Bounding box `[x0, x1, z0, z1]` of a river polyline expanded by `pad`.
 * @param {any} river @param {number} pad
 */
function riverBounds(river, pad) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of river.points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0 - pad, x1 + pad, z0 - pad, z1 + pad];
}

/**
 * Whether two roads belong to the same carriageway or slip-road deck group.
 * @param {any} a @param {any} b
 */
function sameDeckGroup(a, b) {
  if (!a || !b) return false;
  if (a.def.twin === b.id || b.def.twin === a.id) return true;
  if (a.def.slip?.carriageId === b.id || b.def.slip?.carriageId === a.id) return true;
  if (a.def.slip?.carriageId && a.def.slip.carriageId === b.def.slip?.carriageId) return true;
  return false;
}

/**
 * Finds whether `(x, z)` lies inside any ford declared on `river`.
 * @param {any} river @param {number} x @param {number} z
 */
function inRiverFord(river, x, z) {
  if (!river.fords) return false;
  for (const f of river.fords) {
    if (Math.hypot(x - f.at[0], z - f.at[1]) <= f.half) return true;
  }
  return false;
}

/**
 * Discovers every place where a road passes over a river. Dual carriageways running side by side
 * and slip roads beside them are grouped into one crossing with one deck.
 * Roads marked `ford: true`, bore spans, and gravel crossings inside a river's `fords` are skipped.
 * @param {import('./roads.js').RoadNetwork | import('./roads.js').Road[]} roadsOrNet
 * @param {any[]} rivers
 * @returns {RiverCrossing[]}
 */
export function riverCrossings(roadsOrNet, rivers) {
  const roads = Array.isArray(roadsOrNet) ? roadsOrNet : roadsOrNet?.roads ?? [];
  if (!roads.length || !rivers?.length) return [];
  /** @type {Map<string, any>} */
  const byId = new Map();
  for (const r of roads) byId.set(r.id, r);

  const riverInfos = rivers
    .filter((r) => r.points?.length >= 2)
    .map((r) => {
      const maxHalf = Math.max(...r.points.map((p) => p[3] ?? 0));
      const pad = maxHalf + (r.bank ?? 0) + BANK_EXTRA + 4;
      return { river: r, bounds: riverBounds(r, pad), bank: r.bank ?? 0, depth: r.depth ?? 0 };
    });

  /** @type {RiverSpan[]} */
  const allSpans = [];

  for (const road of roads) {
    if (road.def?.ford && !road.def.lowBridge) continue;
    const p = road.path;
    const step = p.step;
    const kind = road.def?.lowBridge && road.surface === 'gravel' ? 'low' : 'beam';
    const slabDrop = kind === 'low' ? LOW_SLAB : SLAB_DROP;
    let rx0 = Infinity;
    let rx1 = -Infinity;
    let rz0 = Infinity;
    let rz1 = -Infinity;
    for (let i = 0; i < p.n; i++) {
      if (p.x[i] < rx0) rx0 = p.x[i];
      if (p.x[i] > rx1) rx1 = p.x[i];
      if (p.z[i] < rz0) rz0 = p.z[i];
      if (p.z[i] > rz1) rz1 = p.z[i];
    }

    for (const info of riverInfos) {
      const [bx0, bx1, bz0, bz1] = info.bounds;
      if (rx1 < bx0 || rx0 > bx1 || rz1 < bz0 || rz0 > bz1) continue;
      const r = info.river;
      const pts = r.points;
      const inBed = new Uint8Array(p.n);
      const near = new Array(p.n);
      for (let i = 0; i < p.n; i++) {
        const s = i * step;
        if (road.bores?.length && road.boreAt(s)) continue;
        const x = p.x[i];
        const z = p.z[i];
        if (x < bx0 || x > bx1 || z < bz0 || z > bz1) continue;
        const h = nearestRiverPoint(pts, x, z);
        near[i] = h;
        if (h.d <= h.halfBed + 0.5) inBed[i] = 1;
      }

      /** @type {RiverSpan[]} */
      const local = [];
      let i = 0;
      while (i < p.n) {
        if (!inBed[i]) {
          i++;
          continue;
        }
        const iBed0 = i;
        while (i + 1 < p.n && inBed[i + 1]) i++;
        const iBed1 = i;
        i++;

        let bestI = iBed0;
        let bestD = Infinity;
        for (let k = iBed0; k <= iBed1; k++) {
          if (near[k] && near[k].d < bestD) {
            bestD = near[k].d;
            bestI = k;
          }
        }
        const hit = near[bestI];
        if (!hit) continue;
        if (road.surface === 'gravel' && inRiverFord(r, p.x[bestI], p.z[bestI])) continue;

        const reach = hit.halfBed + info.bank + BANK_EXTRA;
        let i0 = iBed0;
        while (i0 > 0) {
          const prev = i0 - 1;
          if (road.bores?.length && road.boreAt(prev * step)) break;
          const h = near[prev] ?? nearestRiverPoint(pts, p.x[prev], p.z[prev]);
          if (h.d > reach) break;
          i0 = prev;
        }
        let i1 = iBed1;
        while (i1 + 1 < p.n) {
          const nxt = i1 + 1;
          if (road.bores?.length && road.boreAt(nxt * step)) break;
          const h = near[nxt] ?? nearestRiverPoint(pts, p.x[nxt], p.z[nxt]);
          if (h.d > reach) break;
          i1 = nxt;
        }

        const s0 = i0 * step;
        const s1 = Math.min(p.length, i1 * step);
        const sMid = bestI * step;
        const deckY = road.heightAt(sMid);
        const level = hit.level;
        const bedY = level - info.depth;
        const height = deckY - level;
        const clearance = deckY - slabDrop - bedY;
        local.push({
          roadId: road.id,
          s0,
          s1,
          sMid,
          level,
          deckY,
          height,
          bedY,
          clearance,
          river: r.id,
          riverDepth: info.depth,
          riverHalf: hit.halfBed,
          riverBank: info.bank,
          riverCenter: [hit.cx, hit.cz],
          riverDir: [hit.tx, hit.tz],
          kind,
          crossingId: '',
        });
      }

      if (!local.length) continue;
      local.sort((a, b) => a.s0 - b.s0);
      /** @type {RiverSpan[]} */
      const merged = [local[0]];
      for (let k = 1; k < local.length; k++) {
        const cur = local[k];
        const prev = merged[merged.length - 1];
        if (cur.s0 <= prev.s1) {
          prev.s1 = Math.max(prev.s1, cur.s1);
          if (cur.level > prev.level) prev.level = cur.level;
          prev.riverHalf = Math.max(prev.riverHalf, cur.riverHalf);
          prev.clearance = Math.min(prev.clearance, cur.clearance);
        } else {
          merged.push(cur);
        }
      }
      allSpans.push(...merged);
    }
  }

  if (!allSpans.length) return [];

  // Group adjacent twin carriageways and slip roads on the same river into one crossing.
  const parent = allSpans.map((_, idx) => idx);
  const find = (/** @type {number} */ x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const unite = (/** @type {number} */ a, /** @type {number} */ b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let a = 0; a < allSpans.length; a++) {
    const sa = allSpans[a];
    const roadA = byId.get(sa.roadId);
    for (let b = a + 1; b < allSpans.length; b++) {
      const sb = allSpans[b];
      if (sa.river !== sb.river) continue;
      if (Math.hypot(sa.riverCenter[0] - sb.riverCenter[0], sa.riverCenter[1] - sb.riverCenter[1]) > GROUP_REACH) continue;
      if (sameDeckGroup(roadA, byId.get(sb.roadId))) unite(a, b);
    }
  }

  /** @type {Map<number, RiverSpan[]>} */
  const groups = new Map();
  for (let i = 0; i < allSpans.length; i++) {
    const root = find(i);
    let list = groups.get(root);
    if (!list) groups.set(root, (list = []));
    list.push(allSpans[i]);
  }

  /** @type {RiverCrossing[]} */
  const out = [];
  for (const spans of groups.values()) {
    spans.sort((a, b) => {
      const pa = byId.get(a.roadId)?.priority ?? 0;
      const pb = byId.get(b.roadId)?.priority ?? 0;
      if (pb !== pa) return pb - pa;
      return a.roadId.localeCompare(b.roadId);
    });
    const primary = spans[0];
    const id = `${primary.river}:${primary.roadId}:${Math.round(primary.sMid)}`;
    for (const sp of spans) sp.crossingId = id;
    const riverDef = rivers.find((r) => r.id === primary.river);
    out.push({
      id,
      river: primary.river,
      riverName: riverDef?.name ?? primary.river,
      riverDepth: primary.riverDepth,
      riverHalf: Math.max(...spans.map((s) => s.riverHalf)),
      riverBank: primary.riverBank,
      riverCenter: primary.riverCenter,
      riverDir: primary.riverDir,
      roads: spans.map((s) => s.roadId),
      road: primary.roadId,
      s0: primary.s0,
      s1: primary.s1,
      level: primary.level,
      deckY: primary.deckY,
      height: primary.height,
      clearance: Math.min(...spans.map((s) => s.clearance)),
      kind: spans.every((s) => s.kind === 'low') ? 'low' : 'beam',
      spans,
    });
  }
  return out;
}

/**
 * Attaches discovered river spans onto their `Road` objects and builds the 16 m cell set
 * covering all bridge footprints for fast rejection away from rivers.
 * @param {import('./roads.js').RoadNetwork} roads
 * @param {RiverCrossing[]} crossings
 * @returns {Set<number>}
 */
export function attachRiverBridges(roads, crossings) {
  for (const r of roads.roads) r.riverSpans = null;
  /** @type {Set<number>} */
  const cells = new Set();
  if (!crossings.length) return cells;
  for (const c of crossings) {
    for (const sp of c.spans) {
      const road = roads.byId.get(sp.roadId);
      if (!road) continue;
      if (!road.riverSpans) road.riverSpans = [];
      road.riverSpans.push(sp);
      const p = road.path;
      for (let s = sp.s0; s <= sp.s1; s += 4) {
        const q = p.sample(Math.min(sp.s1, s));
        const r = road.hwAt(s) + road.walk + road.skirt + 2;
        const i0 = Math.floor((q.x - r) / BRIDGE_CELL);
        const i1 = Math.floor((q.x + r) / BRIDGE_CELL);
        const j0 = Math.floor((q.z - r) / BRIDGE_CELL);
        const j1 = Math.floor((q.z + r) / BRIDGE_CELL);
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) cells.add(cellKey(i, j));
        }
      }
    }
  }
  return cells;
}

/**
 * Tests whether `(x, z)` lies within the cell set around any river bridge deck.
 * @param {Set<number> | null | undefined} cells @param {number} x @param {number} z
 */
export function nearRiverBridge(cells, x, z) {
  return !!cells && cells.size > 0 && cells.has(cellKey(Math.floor(x / BRIDGE_CELL), Math.floor(z / BRIDGE_CELL)));
}
