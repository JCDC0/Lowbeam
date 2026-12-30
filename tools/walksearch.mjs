// Searches Kuroshio Coast for pass stepways (10-14) and town passages (14-20) and prints WALKS entries.
//   node --import ./tools/kuroshio-hook.mjs tools/walksearch.mjs
import { Ground, padDistance } from '../src/world/ground.js';
import { baseHeight } from '../src/world/heightfield.js';
import { inland } from '../src/world/island.js';
import { inPolygon } from '../src/world/citygen.js';
import { TrafficNet } from '../src/traffic/net.js';
import { Path } from '../src/world/spline.js';
import { DISTRICTS, FALLS, LAKES, LANDMARKS, PORTS, QUARTERS, RIVERS } from '../src/world/kuroshio/design.mjs';

const g = new Ground();
const net = new TrafficNet(g.roads);

const MOUNTAIN_IDS = new Set(['kuro', 'dam', 'mori', 'yama', 'unkai', 'oku', 'shiramine', 'sora', 'kaede', 'hoshimi']);
const HILL_IDS = new Set([...MOUNTAIN_IDS, 'minato', 'minori', 'tani', 'chaya', 'shima', 'kaze', 'tanada', 'ohashi', 'misaki', 'sc-kohan', 'sc-dike', 'sc-cha', 'sc-ryoshi', 'sc-shiomi']);
const EXPRESS_IDS = new Set(['c1-f', 'c1-r', 'c2-f', 'c2-r']);
const PASS_MIN_ANGLE_COS = Math.cos((50.5 * Math.PI) / 180);
const TOWN_MIN_ANGLE_COS = Math.cos((54 * Math.PI) / 180);

/** @param {number} x @param {number} z @param {number[][]} pts */
function distToChain(x, z, pts) {
  let best = Infinity;
  let bestW = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
    const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (d < best) {
      best = d;
      bestW = (pts[i][3] || 0) + ((pts[i + 1][3] || 0) - (pts[i][3] || 0)) * t;
    }
  }
  return { d: best, w: bestW };
}

// Precompute existing junction centers so walk mouths stay well clear of intersections.
const junctions = [];
const vehicleRoads = g.roads.roads.filter((r) => !r.walkKind);
for (let i = 0; i < vehicleRoads.length; i++) {
  const a = vehicleRoads[i];
  for (let j = i + 1; j < vehicleRoads.length; j++) {
    const b = vehicleRoads[j];
    const pa = a.path;
    const pb = b.path;
    for (let s = 0; s <= pa.length; s += 8) {
      const q = pa.sample(Math.min(pa.length, s));
      const h = pb.nearest(q.x, q.z);
      if (Math.hypot(h.x - q.x, h.z - q.z) < a.hw + b.hw + 2) {
        if (!junctions.some((c) => Math.hypot(c[0] - q.x, c[1] - q.z) < 16)) {
          junctions.push([q.x, q.z]);
        }
      }
    }
  }
}

const allPads = [...g.lots, ...g.pads, ...g.aprons];
const keepDiscs = QUARTERS.flatMap((q) => q.keep || []);
const landmarkDiscs = LANDMARKS.map((lm) => {
  const r = lm.size ? Math.hypot(lm.size[0], lm.size[1]) * 0.5 + 12 : 34;
  return [lm.at[0], lm.at[1], r];
});
const portDiscs = PORTS.map((p) => {
  const cx = p.quay.reduce((a, q) => a + q[0], 0) / p.quay.length;
  const cz = p.quay.reduce((a, q) => a + q[1], 0) / p.quay.length;
  const r = Math.max(...p.quay.map((q) => Math.hypot(q[0] - cx, q[1] - cz))) + 18;
  return [cx, cz, r];
});

// Bounding boxes for roads to prune interior crossing checks quickly.
const roadBounds = vehicleRoads.map((r) => {
  const p = r.path;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.n; i++) {
    if (p.x[i] < x0) x0 = p.x[i];
    if (p.x[i] > x1) x1 = p.x[i];
    if (p.z[i] < z0) z0 = p.z[i];
    if (p.z[i] > z1) z1 = p.z[i];
  }
  const pad = r.hw + (r.walk || 0) + 20;
  return { r, x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad };
});

/** @param {number} x @param {number} z @param {boolean} isTown */
function blockedPoint(x, z, isTown) {
  if (inland(x, z) < (isTown ? 18 : 35)) return 'sea';
  if (baseHeight(x, z) < 2.2) return 'low';
  const padGap = isTown ? 8 : 14;
  for (const p of allPads) {
    if (padDistance(p, x, z) < padGap) return 'pad';
  }
  for (const [kx, kz, kr] of keepDiscs) {
    if (Math.hypot(x - kx, z - kz) < kr + 6) return 'keep';
  }
  for (const [lx, lz, lr] of landmarkDiscs) {
    if (Math.hypot(x - lx, z - lz) < lr) return 'landmark';
  }
  for (const [px, pz, pr] of portDiscs) {
    if (Math.hypot(x - px, z - pz) < pr) return 'port';
  }
  for (const rv of RIVERS) {
    const c = distToChain(x, z, rv.points);
    if (c.d < c.w + Math.max(10, rv.bank * 0.6)) return 'river';
  }
  for (const lk of LAKES) {
    if (Math.hypot(x - lk.x, z - lk.z) < (lk.r || 150) + 22) return 'lake';
  }
  for (const fl of FALLS) {
    if (Math.hypot(x - fl.at[0], z - fl.at[1]) < 70) return 'fall';
  }
  return null;
}

/** @param {import('../src/world/roads.js').Road} r @param {number} s @param {number} dx @param {number} dz @param {boolean} isTown */
function mouthOk(r, s, dx, dz, isTown) {
  const endMargin = isTown ? 14 : 18;
  if (!r.path.closed && (s < endMargin || s > r.path.length - endMargin)) return false;
  if (r.def.deck || r.def.cls === 'expressway' || r.def.cls === 'ramp') return false;
  if (r.surface !== 'asphalt' && (isTown || r.surface !== 'gravel')) return false;
  if (r.liftAt(s) > 0.35 || r.riverSpanAt(s)) return false;
  for (const b of r.bores) {
    if (s >= b.from - 35 && s <= b.to + 35) return false;
  }
  const q = r.path.sample(s);
  const cos = Math.abs(dx * q.tx + dz * q.tz);
  if (cos > (isTown ? TOWN_MIN_ANGLE_COS : PASS_MIN_ANGLE_COS)) return false;
  const jGap = isTown ? 18 : 24;
  for (const [jx, jz] of junctions) {
    if (Math.hypot(q.x - jx, q.z - jz) < jGap) return false;
  }
  if (blockedPoint(q.x, q.z, isTown)) return false;
  for (const rb of roadBounds) {
    const o = rb.r;
    if (o === r) continue;
    if (!EXPRESS_IDS.has(o.id) && o.def.cls !== 'ramp') continue;
    if (q.x < rb.x0 || q.x > rb.x1 || q.z < rb.z0 || q.z > rb.z1) continue;
    const h = o.path.nearest(q.x, q.z);
    if (Math.hypot(h.x - q.x, h.z - q.z) < o.hw + 20) return false;
  }
  return true;
}

/** Shortest vehicle drive distance between two road positions (min of both directions). */
function driveDistance(rA, sA, rB, sB, maxCost = 4000) {
  const lanesA = (net.byRoad.get(rA.id) || []).map((lane) => ({ lane, s: net.laneS(lane, sA) }));
  const lanesB = (net.byRoad.get(rB.id) || []).map((lane) => ({ lane, s: net.laneS(lane, sB) }));
  if (!lanesA.length || !lanesB.length) return 0;
  let best = Infinity;
  for (const a of lanesA) {
    const res = net.route(a.lane, a.s, lanesB, { maxCost, uturn: 40, chutes: false, alleys: true, fords: false });
    if (res && res.cost < best) best = res.cost;
  }
  for (const b of lanesB) {
    const res = net.route(b.lane, b.s, lanesA, { maxCost, uturn: 40, chutes: false, alleys: true, fords: false });
    if (res && res.cost < best) best = res.cost;
  }
  return best;
}

/** Evaluates a straight segment between (ax, az) on rA and (bx, bz) on rB. */
function checkSegment(rA, sA, rB, sB, isTown, allowMidCross) {
  const qa = rA.path.sample(sA);
  const qb = rB.path.sample(sB);
  const vx = qb.x - qa.x;
  const vz = qb.z - qa.z;
  const len = Math.hypot(vx, vz);
  if (len < (isTown ? 42 : 36) || len > (isTown ? 136 : 149.5)) return null;
  const ux = vx / len;
  const uz = vz / len;
  if (!mouthOk(rA, sA, ux, uz, isTown)) return null;
  if (!mouthOk(rB, sB, ux, uz, isTown)) return null;

  const hA = rA.heightAt(sA);
  const hB = rB.heightAt(sB);
  const clearSpan = len - rA.hwAt(sA) - rB.hwAt(sB) - (rA.walk || 0) - (rB.walk || 0);
  if (clearSpan < (isTown ? 22 : 22)) return null;
  const dh = Math.abs(hB - hA);
  const rawGrade = dh / len;
  const rampGrade = dh / clearSpan;

  if (!isTown) {
    if (rawGrade < 0.101 || rawGrade > 0.335 || rampGrade < 0.103 || rampGrade > 0.348) return null;
    if (clearSpan <= 24 || dh / (clearSpan - 12) > 0.35) return null;
  } else {
    if (rampGrade > 0.30) return null;
  }

  const minX = Math.min(qa.x, qb.x);
  const maxX = Math.max(qa.x, qb.x);
  const minZ = Math.min(qa.z, qb.z);
  const maxZ = Math.max(qa.z, qb.z);
  const nearR = roadBounds.filter((rb) => rb.x1 >= minX && rb.x0 <= maxX && rb.z1 >= minZ && rb.z0 <= maxZ).map((rb) => rb.r);

  const crossed = [];
  let lastCrossId = null;
  const startT = rA.hwAt(sA) + (rA.walk || 0) + 2;
  const endT = len - rB.hwAt(sB) - (rB.walk || 0) - 2;
  for (let t = startT; t <= endT; t += 3) {
    const x = qa.x + ux * t;
    const z = qa.z + uz * t;
    const rampH = hA + (hB - hA) * (t / len);
    if (blockedPoint(x, z, isTown)) return null;
    const natH = baseHeight(x, z);
    if (Math.abs(natH - rampH) > (isTown ? 10 : 28)) return null;
    for (const o of nearR) {
      if (o === rA && t < 24) continue;
      if (o === rB && len - t < 24) continue;
      const h = o.path.nearest(x, z);
      const d = Math.hypot(h.x - x, h.z - z);
      if (EXPRESS_IDS.has(o.id) || o.def.cls === 'ramp') {
        if (d < o.hw + 16) return null;
        continue;
      }
      if (d < o.hw + (o.walk || 0) + 4) {
        if (!allowMidCross) return null;
        if (o === rA || o === rB) return null;
        if (o.surface !== 'asphalt' || o.liftAt(h.s) > 0.35 || o.def.deck || o.riverSpanAt(h.s)) return null;
        if (lastCrossId !== o.id) {
          if (crossed.some((c) => c.road === o)) return null;
          const qc = o.path.sample(h.s);
          const cos = Math.abs(ux * qc.tx + uz * qc.tz);
          if (cos > TOWN_MIN_ANGLE_COS) return null;
          for (const [jx, jz] of junctions) {
            if (Math.hypot(qc.x - jx, qc.z - jz) < 18) return null;
          }
          if (t < 24 || len - t < 24) return null;
          crossed.push({ road: o, s: h.s, t, h: o.heightAt(h.s) });
          lastCrossId = o.id;
        }
      } else if (lastCrossId === o.id) {
        lastCrossId = null;
      }
    }
  }
  if (crossed.length > 1) return null;
  if (crossed.length === 1) {
    const c = crossed[0];
    const g1 = Math.abs(c.h - hA) / Math.max(10, c.t - rA.hwAt(sA) - c.road.hwAt(c.s) - 4);
    const g2 = Math.abs(hB - c.h) / Math.max(10, len - c.t - rB.hwAt(sB) - c.road.hwAt(c.s) - 4);
    if (g1 > 0.28 || g2 > 0.28) return null;
  }

  const qaAngle = Math.acos(Math.min(1, Math.abs(ux * qa.tx + uz * qa.tz))) * (180 / Math.PI);
  const qbAngle = Math.acos(Math.min(1, Math.abs(ux * qb.tx + uz * qb.tz))) * (180 / Math.PI);
  return {
    rA, sA, rB, sB, qa: { ...qa }, qb: { ...qb }, len, clearSpan, hA, hB, rawGrade, rampGrade,
    minAng: Math.min(qaAngle, qbAngle),
    mid: [(qa.x + qb.x) * 0.5, (qa.z + qb.z) * 0.5],
    crossed,
  };
}

/** Evaluates a 1-bend curved pass step [A, M + bend * leftNormal, B] to lengthen steep flights. */
function checkBentPass(rA, sA, rB, sB, bend) {
  const qa = rA.path.sample(sA);
  const qb = rB.path.sample(sB);
  const vx = qb.x - qa.x;
  const vz = qb.z - qa.z;
  const chord = Math.hypot(vx, vz);
  if (chord < 36 || chord > 142) return null;
  const ux = vx / chord;
  const uz = vz / chord;
  const mx = (qa.x + qb.x) * 0.5 + uz * bend;
  const mz = (qa.z + qb.z) * 0.5 - ux * bend;
  const path = new Path([[qa.x, qa.z], [mx, mz], [qb.x, qb.z]], { closed: false, step: 2 });
  const len = path.length;
  if (len < 36 || len > 149.5) return null;
  const p0 = path.sample(0);
  const p1 = path.sample(len);
  if (!mouthOk(rA, sA, p0.tx, p0.tz, false)) return null;
  if (!mouthOk(rB, sB, p1.tx, p1.tz, false)) return null;
  const hA = rA.heightAt(sA);
  const hB = rB.heightAt(sB);
  const clearSpan = len - rA.hwAt(sA) - rB.hwAt(sB);
  if (clearSpan <= 26) return null;
  const dh = Math.abs(hB - hA);
  const rawGrade = dh / len;
  const rampGrade = dh / clearSpan;
  if (rawGrade < 0.101 || rawGrade > 0.335 || rampGrade < 0.103 || rampGrade > 0.348) return null;
  if (dh / (clearSpan - 10) > 0.348) return null;

  const minX = Math.min(qa.x, qb.x, mx) - 10;
  const maxX = Math.max(qa.x, qb.x, mx) + 10;
  const minZ = Math.min(qa.z, qb.z, mz) - 10;
  const maxZ = Math.max(qa.z, qb.z, mz) + 10;
  const nearR = roadBounds.filter((rb) => rb.x1 >= minX && rb.x0 <= maxX && rb.z1 >= minZ && rb.z0 <= maxZ).map((rb) => rb.r);
  const startT = rA.hwAt(sA) + 2;
  const endT = len - rB.hwAt(sB) - 2;
  for (let t = startT; t <= endT; t += 3) {
    const q = path.sample(t);
    const rampH = hA + (hB - hA) * (t / len);
    if (blockedPoint(q.x, q.z, false)) return null;
    if (Math.abs(baseHeight(q.x, q.z) - rampH) > 28) return null;
    for (const o of nearR) {
      if (o === rA && t < 24) continue;
      if (o === rB && len - t < 24) continue;
      const h = o.path.nearest(q.x, q.z);
      const d = Math.hypot(h.x - q.x, h.z - q.z);
      if (d < o.hw + (o.walk || 0) + (EXPRESS_IDS.has(o.id) || o.def.cls === 'ramp' ? 16 : 4)) return null;
    }
  }
  const qaAngle = Math.acos(Math.min(1, Math.abs(p0.tx * qa.tx + p0.tz * qa.tz))) * (180 / Math.PI);
  const qbAngle = Math.acos(Math.min(1, Math.abs(p1.tx * qb.tx + p1.tz * qb.tz))) * (180 / Math.PI);
  return {
    rA, sA, rB, sB, qa: { ...qa }, qb: { ...qb }, len, clearSpan, hA, hB, rawGrade, rampGrade,
    minAng: Math.min(qaAngle, qbAngle),
    mid: [mx, mz],
    crossed: [],
  };
}

// 1. PASS STEPS
console.log('=== SEARCHING PASS STEPS ===');
const passRoads = g.roads.roads.filter((r) =>
  (r.surface === 'asphalt' || r.surface === 'gravel') && r.def.cls !== 'expressway' && r.def.cls !== 'ramp' && !r.def.deck && !r.def.ford
  && (HILL_IDS.has(r.id) || r.id.startsWith('saka-') || r.id.startsWith('hotels-'))
);
const passSamples = [];
const pGrid = new Map();
for (const r of passRoads) {
  const step = MOUNTAIN_IDS.has(r.id) ? 8 : 14;
  for (let s = 20; s <= r.path.length - 20; s += step) {
    const q = r.path.sample(s);
    const idx = passSamples.length;
    const item = { r, s, x: q.x, z: q.z, h: r.heightAt(s), idx };
    passSamples.push(item);
    const k = `${Math.floor(q.x / 150)},${Math.floor(q.z / 150)}`;
    let list = pGrid.get(k);
    if (!list) pGrid.set(k, (list = []));
    list.push(item);
  }
}

const rawPass = [];
for (const a of passSamples) {
  const cx = Math.floor(a.x / 150);
  const cz = Math.floor(a.z / 150);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const list = pGrid.get(`${cx + dx},${cz + dz}`);
      if (!list) continue;
      for (const b of list) {
        if (b.idx <= a.idx) continue;
        if (!MOUNTAIN_IDS.has(a.r.id) && !MOUNTAIN_IDS.has(b.r.id) && !(HILL_IDS.has(a.r.id) && HILL_IDS.has(b.r.id))) continue;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 36 || len > 149.5) continue;
        if (a.r === b.r && Math.abs(b.s - a.s) < 240) continue;
        const dh = Math.abs(b.h - a.h);
        if (dh / len < 0.101 || dh / len > 0.44) continue;
        const seg = checkSegment(a.r, a.s, b.r, b.s, false, false);
        if (seg && dh / (seg.clearSpan - 10) <= 0.348) {
          rawPass.push(seg);
        } else if (dh / len > 0.20 && len < 135) {
          for (const bend of [10, -10, 15, -15]) {
            const bseg = checkBentPass(a.r, a.s, b.r, b.s, bend);
            if (bseg) {
              rawPass.push(bseg);
              break;
            }
          }
        }
      }
    }
  }
}
// Deduplicate nearby raw pass candidates (35 m grid) before running route queries.
const passBuckets = new Map();
for (const seg of rawPass) {
  const key = `${seg.rA.id}:${seg.rB.id}:${Math.round(seg.mid[0] / 35)},${Math.round(seg.mid[1] / 35)}`;
  const prev = passBuckets.get(key);
  const rank = (c) => c.minAng * 2 - Math.abs(c.rampGrade - 0.21) * 260 - Math.abs(c.len - 95) * 0.5;
  if (!prev || rank(seg) > rank(prev)) passBuckets.set(key, seg);
}

const passCands = [];
for (const seg of passBuckets.values()) {
  const drive = driveDistance(seg.rA, seg.sA, seg.rB, seg.sB, 4500);
  const saves = drive - seg.len;
  if (saves < 205 || !Number.isFinite(saves)) continue;
  const maxH = Math.max(seg.hA, seg.hB);
  const coastal = seg.rA.id === 'hoshimi' || seg.rB.id === 'hoshimi' || seg.rA.id === 'shima' || seg.rB.id === 'shima' || seg.rA.id.startsWith('hotels-') || seg.rB.id.startsWith('hotels-');
  const style = coastal
    ? 'shiosai'
    : (maxH > 275 || seg.rA.id === 'shiramine' || seg.rB.id === 'shiramine' || (seg.rA.id === 'unkai' && maxH > 240))
      ? 'alpine'
      : 'ishidan';
  const mtnBonus = (MOUNTAIN_IDS.has(seg.rA.id) || MOUNTAIN_IDS.has(seg.rB.id)) ? 300 : 0;
  passCands.push({ ...seg, drive, saves, style, score: mtnBonus + saves + seg.minAng * 4 + (seg.rampGrade >= 0.14 && seg.rampGrade <= 0.29 ? 200 : 0) });
}
passCands.sort((a, b) => b.score - a.score);

  // Also check 1-bend (gentle 10 m offset) or direct pass steps across mountain roads, and inspect near-misses.
  const tooClosePass = (a, b) => Math.hypot(a.mid[0] - b.mid[0], a.mid[1] - b.mid[1]) < 405;

  // Print per-road-pair best outer candidates on dam, kuro, shiramine, sora, unkai, oku, kaede, mori, hoshimi.
  const byBand = new Map();
  for (const c of passCands) {
    const k = `${c.rA.id}:${c.rB.id}:${Math.round(c.mid[0] / 80)},${Math.round(c.mid[1] / 80)}`;
    const prev = byBand.get(k);
    if (!prev || c.score > prev.score) byBand.set(k, c);
  }
  console.log(`All ${byBand.size} 80m pass bands:`);
  for (const c of [...byBand.values()].sort((a, b) => a.mid[1] - b.mid[1])) {
    console.log(`  band ${c.rA.id}@${Math.round(c.sA)}->${c.rB.id}@${Math.round(c.sB)} len=${c.len.toFixed(0)}m dh=${(c.hB - c.hA).toFixed(1)} g=${c.rawGrade.toFixed(2)}/${c.rampGrade.toFixed(2)} ang=${c.minAng.toFixed(0)} saves=${Math.round(c.saves)}m mid=[${c.mid[0].toFixed(0)},${c.mid[1].toFixed(0)}]`);
  }

  // Exact max-cardinality independent set on 80 m bands (small graph, instant).
  const nodes = [...byBand.values()].sort((a, b) => b.score - a.score);
  const chosenPass = [];
  // Try adding greedily after prioritizing outer-most nodes of multi-node regions (dam, kuro-mid, shiramine).
  const adj = nodes.map((a, i) => nodes.reduce((acc, b, j) => (i !== j && tooClosePass(a, b) ? acc + 1 : acc), 0));
  const order = nodes.map((_, i) => i).sort((i, j) => adj[i] - adj[j] || nodes[j].score - nodes[i].score);
  // Also run a quick 2-opt / swap improvement to maximize count then score.
  let best = [];
  for (const seed of [-1, ...order.slice(0, 12)]) {
    const cur = [];
    if (seed >= 0) cur.push(nodes[seed]);
    for (const i of order) {
      if (cur.length >= 14) break;
      if (cur.every((o) => !tooClosePass(o, nodes[i]))) cur.push(nodes[i]);
    }
    const sc = (s) => s.length * 1e6 + s.reduce((a, c) => a + c.score, 0);
    if (sc(cur) > sc(best)) best = cur;
  }
  chosenPass.push(...best);

// Also log any road pairs that had valid candidates but weren't picked (for inspection).
const seenPairs = new Set();
console.log('Distinct pass clusters (>220m apart):');
const clusters = [];
for (const c of passCands) {
  if (clusters.some((o) => Math.hypot(o.mid[0] - c.mid[0], o.mid[1] - c.mid[1]) < 220)) continue;
  clusters.push(c);
  console.log(`  cluster ${c.rA.id}@${Math.round(c.sA)}->${c.rB.id}@${Math.round(c.sB)} len=${c.len.toFixed(0)}m g=${c.rawGrade.toFixed(2)}/${c.rampGrade.toFixed(2)} saves=${Math.round(c.saves)}m mid=[${c.mid[0].toFixed(0)},${c.mid[1].toFixed(0)}]`);
}

console.log(`Found ${rawPass.length} raw / ${passBuckets.size} bucketed / ${passCands.length} valid pass cands, chose ${chosenPass.length}:`);
for (const c of chosenPass) {
  console.log(
    `  ${c.rA.id}@${Math.round(c.sA)} -> ${c.rB.id}@${Math.round(c.sB)} | len=${c.len.toFixed(1)}m clear=${c.clearSpan.toFixed(1)}m `
    + `dh=${(c.hB - c.hA).toFixed(1)}m g=${c.rawGrade.toFixed(3)}/${c.rampGrade.toFixed(3)} ang=${c.minAng.toFixed(0)}deg saves=${Math.round(c.saves)}m style=${c.style} `
    + `pts=[[${c.qa.x.toFixed(1)}, ${c.qa.z.toFixed(1)}], [${c.mid[0].toFixed(1)}, ${c.mid[1].toFixed(1)}], [${c.qb.x.toFixed(1)}, ${c.qb.z.toFixed(1)}]]`
  );
}

// 2. TOWN PASSAGES
console.log('\n=== SEARCHING TOWN PASSAGES ===');
const distOf = (id) => DISTRICTS.find((d) => d.id === id);
const qOf = (id) => QUARTERS.find((q) => q.id === id);

const AREAS = [
  { id: 'chuo', style: 'machi', target: 2, inside: (x, z) => inPolygon(distOf('downtown').polygon, x, z) && !inPolygon(qOf('hanbit').polygon, x, z) },
  { id: 'midtown', style: 'machi', target: 2, inside: (x, z) => inPolygon(distOf('oldtown').polygon, x, z) && !inPolygon(qOf('ryumon').polygon, x, z) && !inPolygon(qOf('hanamachi').polygon, x, z) },
  { id: 'harbor', style: 'machi', target: 2, inside: (x, z) => inPolygon(distOf('port').polygon, x, z) },
  { id: 'ryumon', style: 'ryumon', target: 2, inside: (x, z) => inPolygon(qOf('ryumon').polygon, x, z) },
  { id: 'hanbit', style: 'hanbit', target: 2, inside: (x, z) => x > -1856 && inPolygon(qOf('hanbit').polygon, x, z) },
  { id: 'hanamachi', style: 'hanamachi', target: 2, inside: (x, z) => inPolygon(qOf('hanamachi').polygon, x, z) },
  { id: 'tala', style: 'tala', target: 2, inside: (x, z) => inPolygon(qOf('tala').polygon, x, z) },
  { id: 'gyoko', style: 'shiosai', target: 2, inside: (x, z) => inPolygon(distOf('gyoson').polygon, x, z) },
  { id: 'resort', style: 'shiosai', target: 1, inside: (x, z) => inPolygon(distOf('resort').polygon, x, z) },
  { id: 'hotels', style: 'shiosai', target: 1, inside: (x, z) => inPolygon(distOf('hotels').polygon, x, z) },
];

const chosenTown = [];
for (const area of AREAS) {
  const stepS = area.id === 'resort' || area.id === 'hotels' ? 36 : 12;
  const samples = [];
  for (const r of g.roads.roads) {
    if (r.surface !== 'asphalt' || r.def.cls === 'expressway' || r.def.cls === 'ramp' || r.def.deck) continue;
    for (let s = 14; s <= r.path.length - 14; s += stepS) {
      const q = r.path.sample(s);
      if (!area.inside(q.x, q.z)) continue;
      samples.push({ r, s, x: q.x, z: q.z, h: r.heightAt(s) });
    }
  }
  const buckets = new Map();
  let maxGradeSeen = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    for (let j = i + 1; j < samples.length; j++) {
      const b = samples[j];
      if (a.r === b.r && Math.abs(b.s - a.s) < 120) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 42 || len > 136) continue;
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      if (!area.inside(mx, mz)) continue;
      const seg = checkSegment(a.r, a.s, b.r, b.s, true, true);
      if (!seg) continue;
      if (seg.rampGrade > maxGradeSeen) maxGradeSeen = seg.rampGrade;
      const key = `${a.r.id}:${b.r.id}:${Math.round(mx / 30)},${Math.round(mz / 30)}`;
      const prev = buckets.get(key);
      const rank = (c) => c.minAng * 2 + c.rampGrade * 400 + (c.crossed.length ? 30 : 0);
      if (!prev || rank(seg) > rank(prev)) buckets.set(key, seg);
    }
  }
  const cands = [];
  for (const seg of buckets.values()) {
    const drive = driveDistance(seg.rA, seg.sA, seg.rB, seg.sB, 1400);
    const saves = Number.isFinite(drive) ? drive - seg.len : 0;
    if (saves < 25) continue;
    const walk = seg.rampGrade >= 0.04 ? 'steps' : 'lane';
    const score = saves + seg.minAng + (seg.crossed.length ? 40 : 0) + (walk === 'steps' ? 60 : 0);
    cands.push({ ...seg, drive, saves, walk, area: area.id, style: area.style, score });
  }
  cands.sort((a, b) => b.score - a.score);
  const picked = [];
  const farEnough = (o, c, midGap) =>
    Math.hypot(o.mid[0] - c.mid[0], o.mid[1] - c.mid[1]) >= midGap
    && Math.hypot(o.qa.x - c.qa.x, o.qa.z - c.qa.z) >= 35
    && Math.hypot(o.qa.x - c.qb.x, o.qa.z - c.qb.z) >= 35
    && Math.hypot(o.qb.x - c.qa.x, o.qb.z - c.qa.z) >= 35
    && Math.hypot(o.qb.x - c.qb.x, o.qb.z - c.qb.z) >= 35;

  for (const c of cands) {
    if (picked.length >= area.target) break;
    const minGap = area.id === 'tala' || area.id === 'hanbit' || area.id === 'ryumon' ? 65 : 95;
    if (picked.some((o) => !farEnough(o, c, minGap))) continue;
    if (chosenTown.some((o) => !farEnough(o, c, 70))) continue;
    if (picked.some((o) => (o.rA === c.rA && o.rB === c.rB) || (o.rA === c.rB && o.rB === c.rA)) && cands.length > 10) continue;
    picked.push(c);
  }
  for (const c of cands) {
    if (picked.length >= area.target) break;
    if (picked.includes(c)) continue;
    if (picked.some((o) => !farEnough(o, c, 45))) continue;
    if (chosenTown.some((o) => !farEnough(o, c, 50))) continue;
    picked.push(c);
  }
  chosenTown.push(...picked);
  console.log(`Area ${area.id.padEnd(10)}: ${buckets.size} buckets, ${cands.length} valid, maxG=${maxGradeSeen.toFixed(3)}, picked ${picked.length}`);
  for (const c of picked) {
    const crossTxt = c.crossed.length ? ` cross=${c.crossed[0].road.id}@t=${c.crossed[0].t.toFixed(0)}` : '';
    console.log(
      `  ${c.rA.id}@${Math.round(c.sA)} -> ${c.rB.id}@${Math.round(c.sB)} | len=${c.len.toFixed(1)}m `
      + `dh=${(c.hB - c.hA).toFixed(1)}m g=${c.rampGrade.toFixed(3)} ang=${c.minAng.toFixed(0)}deg walk=${c.walk} saves=${Math.round(c.saves)}m${crossTxt} `
      + `pts=[[${c.qa.x.toFixed(1)}, ${c.qa.z.toFixed(1)}], [${c.mid[0].toFixed(1)}, ${c.mid[1].toFixed(1)}], [${c.qb.x.toFixed(1)}, ${c.qb.z.toFixed(1)}]]`
    );
  }
}

console.log(`\nTotal: ${chosenPass.length} pass steps + ${chosenTown.length} town passages = ${chosenPass.length + chosenTown.length}`);
