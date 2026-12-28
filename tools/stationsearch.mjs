// Reusable search and spacing auditor for Kuroshio gas stations (`STATIONS` in design.mjs).
// Pure functions take a Kuroshio `Ground`; CLI mode loads Kuroshio via kuroshio-hook.mjs.
import { makePad, padDistance, padHeight, quayDistance } from '../src/world/ground.js';
import { inPolygon } from '../src/world/citygen.js';
import { inStretch } from '../src/world/merge.js';
import { LANDMARKS, QUARTERS, TOLLS, ZONES, LOOP } from '../src/world/kuroshio/design.mjs';

const LOT_MARGIN = 14;

export const STATION_W = 54;
export const STATION_D = 36;
export const MAIN_NET_IDS = [
  'c1-f', 'c1-r', 'c2-f', 'c2-r', 'minato', 'ohashi', 'tani', 'umi', 'hama', 'iso', 'chuo', 'misaki',
  'kaze', 'tanada', 'chaya', 'kuro', 'yama', 'dam', 'mori', 'unkai', 'oku', 'shiramine', 'minori',
  'shima', 'hoshi-oki', 'marina', 'hoshimi',
];
const MAIN_PICK_IDS = [
  'minato', 'ohashi', 'tani', 'umi', 'hama', 'chuo', 'misaki', 'kaze', 'tanada', 'chaya',
  'kuro', 'yama', 'dam', 'mori', 'unkai', 'oku', 'shiramine', 'minori', 'shima', 'hoshi-oki', 'hoshimi', 'iso',
];

const CELL = 24;
const STEP = 4;
const FLAT_TOL = 2.6;
const EXPRESS_TOL = 3.2;
/** Meters of open expressway between two lots on one side: a pit's lane, or the way a car that rams a breaker takes, needs them. */
const EXPRESS_GAP = 110;

/** Builds a fast spatial index of every road's sampled points. @param {import('../src/world/ground.js').Ground} ground */
export function buildRoadGrid(ground) {
  /** @type {Map<string, number[]>} */
  const grid = new Map();
  for (const road of ground.roads.roads) {
    const p = road.path;
    const reach = road.hw + road.walk;
    for (let i = 0; i < p.n; i++) {
      const key = `${Math.floor(p.x[i] / CELL)},${Math.floor(p.z[i] / CELL)}`;
      let cell = grid.get(key);
      if (!cell) grid.set(key, (cell = []));
      cell.push(p.x[i], p.z[i], reach, road.index, road.def.cls === 'street' ? 1 : 0);
    }
  }
  return (x, z, own, onPad) => {
    const reachMax = onPad ? 2 : LOT_MARGIN;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const span = Math.ceil((reachMax + 14) / CELL);
    for (let dz = -span; dz <= span; dz++) {
      for (let dx = -span; dx <= span; dx++) {
        const cell = grid.get(`${cx + dx},${cz + dz}`);
        if (!cell) continue;
        for (let k = 0; k < cell.length; k += 5) {
          if (cell[k + 3] === own.index) continue;
          const street = cell[k + 4] === 1;
          const dist = Math.hypot(cell[k] - x, cell[k + 1] - z);
          const bad = onPad ? dist - cell[k + 2] < 2.0 : street ? dist < LOT_MARGIN : dist - cell[k + 2] < 5.0;
          if (bad) return ground.roads.roads[cell[k + 3]].id;
        }
      }
    }
    return null;
  };
}

/** @param {number} x @param {number} z */
function hitsLandmark(x, z) {
  for (const l of LANDMARKS) {
    if (!l.at) continue;
    const rx = (l.size?.[0] ?? 24) * 0.5 + 22;
    const rz = (l.size?.[1] ?? 24) * 0.5 + 22;
    if (Math.abs(x - l.at[0]) < rx && Math.abs(z - l.at[1]) < rz) return l.id;
  }
  return null;
}

/** @param {number} x @param {number} z */
function inQuarter(x, z) {
  for (const q of QUARTERS) {
    if (inPolygon(q.polygon, x, z)) return q.id;
  }
  return null;
}

/** Nearest named zone for station naming hints. @param {number} x @param {number} z */
export function nearestZoneName(x, z) {
  let best = 'KUROSHIO';
  let bestD = Infinity;
  for (const zDef of ZONES) {
    if (zDef.circle) {
      const d = Math.hypot(x - zDef.circle.x, z - zDef.circle.z) - zDef.circle.r;
      if (d < bestD) { bestD = d; best = zDef.name; }
    } else if (zDef.rect) {
      const { x0, x1, z0, z1 } = zDef.rect;
      const dx = Math.max(x0 - x, 0, x - x1);
      const dz = Math.max(z0 - z, 0, z - z1);
      const d = Math.hypot(dx, dz);
      if (d < bestD) { bestD = d; best = zDef.name; }
    }
  }
  return best;
}

/**
 * Checks whether a candidate station pad fits cleanly at `(road, s, side)`.
 * @param {import('../src/world/ground.js').Ground} ground
 * @param {ReturnType<typeof buildRoadGrid>} roadNear
 * @param {import('../src/world/ground.js').Pad[]} others
 * @param {import('../src/world/roads.js').Road} road
 * @param {number} s @param {'left' | 'right'} side
 * @returns {{ pad: import('../src/world/ground.js').Pad, near: [number, number] } | { why: string }}
 */
export function checkStationSpot(ground, roadNear, others, road, s, side) {
  const p = road.path;
  const hw = STATION_W / 2;
  if (!p.closed && (s < hw + 12 || s > p.length - hw - 12)) return { why: 'end' };
  const isExp = road.def.cls === 'expressway';
  for (let ds = -hw - 12; ds <= hw + 12; ds += 12) {
    const sw = p.wrapS(s + ds);
    if (road.bores.length && road.boreAt(sw)) return { why: 'bore' };
    if (road.lifted && road.liftAt(sw) > 0.5) return { why: 'viaduct' };
    if (road.riverSpans && road.riverSpanAt(sw) !== null) return { why: 'river-bridge' };
  }
  const spans = ground.junctionSpans.get(road) || [];
  if (spans.some(([a, b]) => s + hw + 18 > a && s - hw - 18 < b)) return { why: 'junction' };
  if (isExp) {
    for (const r of ground.roads.roads) {
      const g = r.def.slip;
      if (!g || g.carriageId !== road.id) continue;
      const range = g.kind === 'exit' ? [g.attach[0] - 42, g.nose + g.gore + 52] : [g.nose - g.gore - 52, g.attach[1] + 42];
      if (inStretch(p.wrapS(s), range, p.length, p.closed)) return { why: 'ramp' };
      if (inStretch(p.wrapS(s - hw - 20), range, p.length, p.closed)) return { why: 'ramp' };
      if (inStretch(p.wrapS(s + hw + 20), range, p.length, p.closed)) return { why: 'ramp' };
    }
    for (const t of TOLLS) {
      const q = p.sample(s);
      if (Math.hypot(q.x - t.at[0], q.z - t.at[1]) < 95) return { why: 'toll' };
    }
  }
  if (isExp) {
    for (const o of others) {
      if (o.road !== road) continue;
      const d = Math.abs(p.nearest(o.cx, o.cz).s - s);
      if (Math.min(d, p.closed ? p.length - d : d) < hw + o.hw + EXPRESS_GAP) return { why: `gap:${o.id}` };
    }
  }
  const q = p.sample(s);
  const near = /** @type {[number, number]} */ ([+q.x.toFixed(1), +q.z.toFixed(1)]);
  const pad = makePad(ground.roads, { id: 'cand', name: 'cand', road: road.id, near, side, w: STATION_W, d: STATION_D });
  const tol = isExp ? EXPRESS_TOL : FLAT_TOL;
  let worst = 0;
  const m = 6;
  for (let u = -pad.hw - m; u <= pad.hw + m; u += STEP) {
    for (let v = -pad.hd - m; v <= pad.hd + m; v += STEP) {
      const x = pad.cx + pad.ux * u + pad.vx * v;
      const z = pad.cz + pad.uz * u + pad.vz * v;
      const inside = Math.abs(u) <= pad.hw && Math.abs(v) <= pad.hd;
      const h = ground.hf.at(x, z);
      if (h < 1.8) return { why: 'water' };
      if (ground.waters?.covers(x, z)) return { why: 'river' };
      if (inside) {
        const edgeDist = v + pad.hd;
        if (edgeDist > 4) worst = Math.max(worst, Math.abs(h - padHeight(pad, x, z)));
        const lm = hitsLandmark(x, z);
        if (lm) return { why: `landmark:${lm}` };
        const qt = inQuarter(x, z);
        if (qt) return { why: `quarter:${qt}` };
        for (const qy of ground.quays || []) if (quayDistance(qy, x, z) < 12) return { why: `quay:${qy.id}` };
      }
      const nr = roadNear(x, z, road, inside);
      if (nr) return { why: `road:${nr}` };
      for (const o of others) {
        const minGap = inside ? (isExp ? 8 : LOT_MARGIN) : 2;
        if (padDistance(o, x, z) < minGap) return { why: `pad:${o.id}` };
      }
    }
  }
  if (worst > tol) return { why: `slope:${worst.toFixed(1)}` };
  // Check road edge elevation seam (mirrors kuroshio.test.mjs).
  for (let u = -pad.hw + 2; u <= pad.hw - 2; u += 6) {
    const x = pad.cx + pad.ux * u - pad.vx * pad.hd;
    const z = pad.cz + pad.uz * u - pad.vz * pad.hd;
    const h = ground.hf.at(x, z);
    if (Math.abs(h - padHeight(pad, x, z)) > 0.65) return { why: 'edge' };
  }
  return { pad, near };
}

/**
 * Builds an undirected driving-distance graph sampled along all roads at `NODE_STEP` m,
 * joining endpoints and junctions within `JOIN_R` m.
 * @param {import('../src/world/ground.js').Ground} ground
 */
export function buildDriveGraph(ground) {
  const NODE_STEP = 120;
  /** @type {{ x: number, y: number, z: number, road: string, s: number, adj: [number, number][] }[]} */
  const nodes = [];
  /** @type {Map<string, number[]>} */
  const byRoad = new Map();
  for (const road of ground.roads.roads) {
    if (road.surface === 'riverbed' || road.surface === 'ford') continue;
    const p = road.path;
    const nSeg = Math.max(1, Math.round(p.length / NODE_STEP));
    /** @type {number[]} */
    const ids = [];
    for (let i = 0; i <= nSeg; i++) {
      const s = (p.length * i) / nSeg;
      const q = p.sample(s);
      const id = nodes.length;
      nodes.push({ x: q.x, y: road.heightAt(s), z: q.z, road: road.id, s, adj: [] });
      ids.push(id);
      if (i > 0) {
        const w = s - (p.length * (i - 1)) / nSeg;
        const prev = ids[i - 1];
        nodes[prev].adj.push([id, w]);
        nodes[id].adj.push([prev, w]);
      }
    }
    if (p.closed && ids.length > 2) {
      const a = ids[ids.length - 1];
      const b = ids[0];
      const w = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
      nodes[a].adj.push([b, w]);
      nodes[b].adj.push([a, w]);
    }
    byRoad.set(road.id, ids);
  }
  const GCELL = 32;
  /** @type {Map<string, number[]>} */
  const spatial = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const nd = nodes[i];
    const key = `${Math.floor(nd.x / GCELL)},${Math.floor(nd.z / GCELL)}`;
    let list = spatial.get(key);
    if (!list) spatial.set(key, (list = []));
    list.push(i);
  }
  const linkPair = (a, b, d) => {
    nodes[a].adj.push([b, d]);
    nodes[b].adj.push([a, d]);
  };
  for (const j of ground.junctions) {
    /** @type {number[]} */
    const nearIds = [];
    for (const arm of j.arms) {
      const ids = byRoad.get(arm.road.id);
      if (!ids) continue;
      let best = ids[0];
      let bestD = Infinity;
      for (const id of ids) {
        const d = Math.abs(nodes[id].s - arm.s);
        if (d < bestD) { bestD = d; best = id; }
      }
      if (!nearIds.includes(best)) nearIds.push(best);
    }
    for (let i = 0; i < nearIds.length; i++) {
      for (let k = i + 1; k < nearIds.length; k++) {
        const a = nearIds[i];
        const b = nearIds[k];
        linkPair(a, b, Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z) + 1);
      }
    }
  }
  // Link ramp/stub ends to nearby nodes at matching height.
  for (const road of ground.roads.roads) {
    if (road.def.cls !== 'ramp' && !road.def.slip) continue;
    const ids = byRoad.get(road.id);
    if (!ids) continue;
    for (const id of [ids[0], ids[ids.length - 1]]) {
      const nd = nodes[id];
      const cx = Math.floor(nd.x / GCELL);
      const cz = Math.floor(nd.z / GCELL);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (const o of spatial.get(`${cx + dx},${cz + dz}`) || []) {
            if (o === id || nodes[o].road === nd.road) continue;
            const d = Math.hypot(nodes[o].x - nd.x, nodes[o].z - nd.z);
            if (d < 28 && Math.abs(nodes[o].y - nd.y) < 3.5) linkPair(id, o, d + 1);
          }
        }
      }
    }
  }
  // Link dual carriageway crossings at expressway station access? NO: keep c1-f/c1-r and c2-f/c2-r separate!
  return { nodes, byRoad };
}

/** @param {ReturnType<typeof buildDriveGraph>} graph @param {string} roadId @param {number} s */
function nearestNode(graph, roadId, s) {
  const ids = graph.byRoad.get(roadId) || [];
  let best = ids[0] ?? 0;
  let bestD = Infinity;
  for (const id of ids) {
    const d = Math.abs(graph.nodes[id].s - s);
    if (d < bestD) { bestD = d; best = id; }
  }
  return best;
}

/** Multi-source Dijkstra returning distances from `sources` (node indices). */
function dijkstra(graph, sources) {
  const n = graph.nodes.length;
  const dist = new Float64Array(n);
  dist.fill(Infinity);
  /** @type {[number, number][]} [distance, nodeId] */
  const heap = [];
  const push = (id, d) => {
    dist[id] = d;
    heap.push([d, id]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      const t = heap[p]; heap[p] = heap[i]; heap[i] = t;
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length && last !== undefined) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        const t = heap[m]; heap[m] = heap[i]; heap[i] = t;
        i = m;
      }
    }
    return top;
  };
  for (const s of sources) if (s >= 0 && s < n && dist[s] > 0) push(s, 0);
  while (heap.length) {
    const [du, u] = pop();
    if (du > dist[u]) continue;
    for (const [v, w] of graph.nodes[u].adj) {
      const nd = du + w;
      if (nd < dist[v]) push(v, nd);
    }
  }
  return dist;
}

/**
 * Computes driving distance metrics from every main road and expressway sample to the nearest station.
 * @param {import('../src/world/ground.js').Ground} ground
 * @param {{ road: string, near: number[] }[]} stations
 */
export function stationDistanceReport(ground, stations) {
  const graph = buildDriveGraph(ground);
  const sources = stations.map((st) => {
    const r = ground.roads.byId.get(st.road);
    return nearestNode(graph, st.road, r.path.nearest(st.near[0], st.near[1]).s);
  });
  const dist = dijkstra(graph, sources);
  let maxNearest = 0;
  let worst = null;
  /** @type {Record<string, number>} */
  const byRoadMax = {};
  for (const rid of MAIN_NET_IDS) {
    const ids = graph.byRoad.get(rid) || [];
    let rm = 0;
    for (const id of ids) {
      const d = dist[id];
      if (!Number.isFinite(d)) continue;
      if (d > rm) rm = d;
      if (d > maxNearest) {
        maxNearest = d;
        worst = { road: rid, s: Math.round(graph.nodes[id].s), x: Math.round(graph.nodes[id].x), z: Math.round(graph.nodes[id].z), d: Math.round(d) };
      }
    }
    byRoadMax[rid] = Math.round(rm);
  }
  // Consecutive max station gap along a single carriageway/main road that contains >= 1 station
  const maxSpan = {};
  for (const rid of MAIN_NET_IDS) {
    const r = ground.roads.byId.get(rid);
    const ss = stations
      .filter((st) => st.road === rid)
      .map((st) => r.path.nearest(st.near[0], st.near[1]).s)
      .sort((a, b) => a - b);
    if (!ss.length) continue;
    let gap = Math.max(ss[0], r.path.length - ss[ss.length - 1]);
    for (let i = 1; i < ss.length; i++) gap = Math.max(gap, ss[i] - ss[i - 1]);
    maxSpan[rid] = Math.round(gap);
  }
  return { maxNearest: Math.round(maxNearest), worst, byRoadMax, maxSpan };
}

/**
 * Finds 12 new station spots (6 expressway service areas: 3 on c1, 3 on c2 rests including Umihotaru;
 * 6 main-road stations) minimizing max driving distance across all main roads and expressways.
 * @param {import('../src/world/ground.js').Ground} ground
 * @param {any[]} existing
 */
export function searchStations(ground, existing) {
  const roadNear = buildRoadGrid(ground);
  const graph = buildDriveGraph(ground);
  const others = [...ground.lots, ...ground.aprons, ...ground.pads];
  /** @type {{ road: string, s: number, side: 'left' | 'right', near: [number, number], pad: import('../src/world/ground.js').Pad, zone: string, serviceArea: boolean }[]} */
  const picked = [];

  const gather = (roadIds, sides, step, restOnly = false) => {
    /** @type {typeof picked} */
    const cands = [];
    for (const rid of roadIds) {
      const road = ground.roads.byId.get(rid);
      if (!road) continue;
      for (let s = 50; s < road.path.length - 50; s += step) {
        if (restOnly) {
          const q = road.path.sample(s);
          if (!LOOP.rests.some(([rx, rz]) => Math.hypot(q.x - rx, q.z - rz) < 165)) continue;
        }
        for (const side of sides) {
          const res = checkStationSpot(ground, roadNear, [...others, ...picked.map((p) => p.pad)], road, s, side);
          if ('why' in res) continue;
          cands.push({
            road: rid,
            s,
            side,
            near: res.near,
            pad: res.pad,
            zone: nearestZoneName(res.pad.cx, res.pad.cz),
            serviceArea: road.def.cls === 'expressway',
          });
        }
      }
    }
    return cands;
  };

  const sourceNodes = () => [
    ...existing.map((st) => nearestNode(graph, st.road, ground.roads.byId.get(st.road).path.nearest(st.near[0], st.near[1]).s)),
    ...picked.map((st) => nearestNode(graph, st.road, st.s)),
  ];

  const pickBest = (cands, minGap = 280) => {
    const dist = dijkstra(graph, sourceNodes());
    let best = null;
    let bestScore = -1;
    for (const c of cands) {
      if (picked.some((p) => padDistance(p.pad, c.pad.cx, c.pad.cz) < 14 || Math.hypot(p.pad.cx - c.pad.cx, p.pad.cz - c.pad.cz) < minGap)) continue;
      if (existing.some((st) => Math.hypot(st.near[0] - c.near[0], st.near[1] - c.near[1]) < minGap)) continue;
      const d = dist[nearestNode(graph, c.road, c.s)];
      const score = Number.isFinite(d) ? d : 0;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  };

  // 1. Umihotaru service area on c2 rest [-65, 2997] (left side).
  const c2RestCands = gather(['c2-f', 'c2-r'], ['left'], 18, true);
  const umiTarget = c2RestCands
    .filter((c) => Math.hypot(c.near[0] - (-65), c.near[1] - 2997) < 180)
    .sort((a, b) => Math.hypot(a.near[0] - (-65), a.near[1] - 2997) - Math.hypot(b.near[0] - (-65), b.near[1] - 2997))[0];
  if (umiTarget) picked.push(umiTarget);

  // 2. Two more c2 rest-island service areas.
  while (picked.filter((p) => p.road.startsWith('c2-')).length < 3) {
    const next = pickBest(c2RestCands, 900);
    if (!next) break;
    picked.push(next);
  }

  // 3. Three c1 service areas (left side, mix of c1-f and c1-r).
  const c1Cands = gather(['c1-f', 'c1-r'], ['left'], 60, false);
  while (picked.filter((p) => p.road.startsWith('c1-')).length < 3) {
    const wantF = picked.filter((p) => p.road === 'c1-f').length <= picked.filter((p) => p.road === 'c1-r').length;
    const pool = c1Cands.filter((c) => c.road === (wantF ? 'c1-f' : 'c1-r'));
    const next = pickBest(pool.length ? pool : c1Cands, 600);
    if (!next) break;
    picked.push(next);
  }

  // 4. Six main-road stations minimizing max graph distance.
  const mainCands = gather(MAIN_PICK_IDS, ['left', 'right'], 96, false);
  while (picked.length < 12) {
    const next = pickBest(mainCands, 750);
    if (!next) break;
    picked.push(next);
  }

  const all = [...existing, ...picked];
  const report = stationDistanceReport(ground, all);
  return { picked, report, c2RestCount: c2RestCands.length, c1Count: c1Cands.length, mainCount: mainCands.length };
}
