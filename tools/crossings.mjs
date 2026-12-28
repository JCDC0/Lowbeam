/**
 * Finds the fourth arm of Kuroshio's T junctions and writes `src/world/kuroshio/crossings.js`. A road that stops dead on another one goes on
 * across it: a street bends over to the one that ends opposite, two dead stops are joined by a link road, and what is left gets a short
 * spur into an open turning place. Run it again after a change to the roads, the lots or the land:
 *
 *   node tools/crossings.mjs [tries]
 *
 * It takes a minute. Bake the map photo after it (`tools/mapbake.js`).
 */

import './kuroshio-hook.mjs';
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/world/kuroshio/crossings.js', import.meta.url);
const HEAD = `/**
 * What makes four-way crossings of Kuroshio's T junctions, found and written by \`tools/crossings.mjs\`: do not edit by hand.
 * \`MOVES\` are street ends that go to another point of the road they stop on, \`LINKS\` the roads across, \`spur\` those that end in a turning place.
 */
`;
writeFileSync(OUT, `${HEAD}\n/** @type {[string, 0 | 1, number, number][]} */\nexport const MOVES = [];\n/** @type {{ id: string, of: string, spur?: boolean, points: number[][] }[]} */\nexport const LINKS = [];\n`);

const { Ground } = await import('../src/world/ground.js');
const { Path } = await import('../src/world/spline.js');
const { inland } = await import('../src/world/island.js');
const { makeRng } = await import('../src/core/rng.js');
const D = await import('../src/world/kuroshio/design.mjs');
const { HOT_POOLS } = await import('../src/world/kuroshio/landforms.js');

const g = new Ground();
const roads = g.roads.roads;
const TRIES = Number(process.argv[2]) || 400;
const HW = 6;
const [longest, cityLongest] = [1300, 420];

/** @typedef {{ i: number, x: number, z: number, dx: number, dz: number, road: any, end: 0 | 1, thru: any, s: number, room: number, by?: Map<any, boolean> }} Tee */
/** @type {Tee[]} */
const tees = [];
/** @param {any} road @param {0 | 1} end */
const arrival = (road, end) => {
  const q = { ...road.path.sample(end ? road.path.length : 0) };
  return end ? q : { ...q, tx: -q.tx, tz: -q.tz };
};
for (const j of g.junctions) {
  if (j.arms.length !== 3) continue;
  const once = j.arms.filter((a) => j.arms.filter((b) => b.road === a.road).length === 1);
  const through = j.arms.find((a) => !once.includes(a));
  if (once.length !== 1 || !through) continue;
  const road = once[0].road;
  const end = once[0].dir < 0 ? 1 : 0;
  const q = arrival(road, end);
  const h = through.road.path.nearest(q.x, q.z);
  const p = { ...through.road.path.sample(h.s) };
  const stops = g.junctions.flatMap((o) => (o === j ? [] : o.arms.filter((a) => a.road === road).map((a) => Math.abs(a.s - once[0].s))));
  tees.push({ i: tees.length, x: p.x, z: p.z, dx: q.tx, dz: q.tz, road, end, thru: through.road, s: h.s, room: Math.min(road.path.length, ...stops) });
}
for (const [id, end] of [['c1-r', 1], ['c1-f', 1]]) {
  const road = g.roads.byId.get(id);
  const q = arrival(road, end);
  const thru = roads.filter((r) => r.def.cls === 'arterial' || r.def.cls === 'mountain').map((r) => ({ r, h: r.path.nearest(q.x, q.z) })).sort((a, b) => Math.abs(a.h.d) - Math.abs(b.h.d))[0];
  const p = { ...thru.r.path.sample(thru.h.s) };
  tees.push({ i: tees.length, x: p.x, z: p.z, dx: q.tx, dz: q.tz, road, end, thru: thru.r, s: thru.h.s, room: 0 });
}

const pads = [...g.lots, ...g.pads, ...g.aprons];
const rounds = [
  ...D.LANDMARKS.map((l) => [l.at[0], l.at[1], Math.min(60, Math.max(...(l.size || [40])) / 2)]),
  ...D.JUMPS.map((l) => [l.at[0], l.at[1], 45]),
  ...D.LAKES.map((l) => [l.x, l.z, l.r + 30]),
  [HOT_POOLS.x, HOT_POOLS.z, 18],
  // HANAMACHI's pagoda and its yard.
  [-3290, 2371, 30],
];
const city = (x, z) => x < -1450 && z > 1150;

/** Whether a road of half width \`hw\` may lie at a point. */
const free = (x, z, hw, shore = 14) => {
  if (inland(x, z) < hw + shore) return false;
  for (const p of pads) {
    const [dx, dz] = [x - p.cx, z - p.cz];
    if (Math.abs(dx * p.ux + dz * p.uz) < p.hw + hw + 5 && Math.abs(dx * p.vx + dz * p.vz) < p.hd + hw + 5) return false;
  }
  for (const [rx, rz, r] of rounds) if (Math.hypot(rx - x, rz - z) < r + hw) return false;
  for (const f of D.FIELDS) if (f.crop === 'greenhouses' && Math.abs(x - f.at[0]) < f.size[0] / 2 + 12 && Math.abs(z - f.at[1]) < f.size[1] / 2 + 12) return false;
  for (const r of D.RIVERS) for (const [rx, rz, , w] of r.points) if (Math.hypot(rx - x, rz - z) < (w || 8) + 40) return false;
  return true;
};

/** Whether a road comes by so near a tee that a road across from it cannot help starting beside it. @param {Tee} t @param {any} r */
const beside = (t, r) => ((t.by ??= new Map()).has(r) ? t.by.get(r) : t.by.set(r, Math.abs(r.path.nearest(t.x, t.z).d) < 34).get(r));

/**
 * Whether a road may run along `pts` (every 4 m), and what it costs. `ends` are the tees it leaves from.
 * @param {number[][]} pts @param {Tee[]} ends @param {number} hw @param {number} steep @param {number} [shore] how near the sea, meters
 */
const check = (pts, ends, hw, steep, shore = 14) => {
  const n = pts.length;
  /** @type {{ road: any, s: number }[]} */
  const crossed = [];
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    const fromEnd = Math.min(i, ends.length > 1 ? n - 1 - i : Infinity) * 4;
    if (fromEnd > 10 && !free(x, z, hw, shore)) return null;
    if (i && i < n - 1) {
      const [a, b] = [pts[i - 1], pts[i + 1]];
      const bend = Math.abs(Math.atan2((x - a[0]) * (b[1] - z) - (z - a[1]) * (b[0] - x), (x - a[0]) * (b[0] - x) + (z - a[1]) * (b[1] - z)));
      if (bend > 4 / 17) return null;
    }
    for (const r of roads) {
      const box = r.box ??= (() => { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (let s = 0; s <= r.path.length; s += 10) { const q = r.path.sample(s); b = [Math.min(b[0], q.x), Math.min(b[1], q.z), Math.max(b[2], q.x), Math.max(b[3], q.z)]; } return b; })();
      if (x < box[0] - 30 || x > box[2] + 30 || z < box[1] - 30 || z > box[3] + 30) continue;
      const h = r.path.nearest(x, z);
      const d = Math.hypot(h.x - x, h.z - z);
      const clear = r.hw + hw + (r.def.cls === 'ramp' || r.def.cls === 'expressway' ? 9 : 6);
      if (d > clear) continue;
      if (r.liftAt(h.s) > 6.5) continue;
      const own = ends.filter((e) => e.thru === r || e.road === r || beside(e, r));
      if (own.length) {
        const from = Math.min(...own.map((e) => Math.hypot(e.x - x, e.z - z)));
        if (from < clear + 4 || (fromEnd < 34 && d > from * 0.68)) continue;
        return null;
      }
      if (r.def.cls !== 'street' && r.def.cls !== 'arterial') return null;
      const q = r.path.sample(h.s);
      const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(n - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (Math.abs(((b[0] - a[0]) / l) * q.tz - ((b[1] - a[1]) / l) * q.tx) < 0.85) return null;
      if (fromEnd < 38 || h.s < 40 || h.s > r.path.length - 40) return null;
      if (!crossed.some((c) => c.road === r && Math.abs(c.s - h.s) < 30)) crossed.push({ road: r, s: h.s });
    }
  }
  for (const c of crossed) if (g.junctions.some((j) => j.arms.some((a) => a.road === c.road && Math.abs(a.s - c.s) < 42))) return null;
  // The land along it, smoothed as the road will be: no steeper than its class allows, and no deep cut.
  const land = pts.map(([x, z]) => g.hf.at(x, z));
  const line = land.map((_, i) => { let sum = 0; let k = 0; for (let o = -5; o <= 5; o++) if (land[i + o] !== undefined) { sum += land[i + o]; k++; } return sum / k; });
  let climb = 0;
  for (let i = 1; i < n; i++) climb = Math.max(climb, Math.abs(line[i] - line[i - 1]) / 4);
  if (climb > steep) return null;
  return { cost: n * 4 + climb * 800 + crossed.length * 20, crossed };
};

/** A cubic from one tee's far side to another's, every 4 m. */
const curve = (a, b, k0, k1) => {
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  const c0 = [a.x + a.dx * d * k0, a.z + a.dz * d * k0];
  const c1 = [b.x + b.dx * d * k1, b.z + b.dz * d * k1];
  const raw = Array.from({ length: 81 }, (_, i) => {
    const t = i / 80;
    const [p, q, r, s] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    return [p * a.x + q * c0[0] + r * c1[0] + s * b.x, p * a.z + q * c0[1] + r * c1[1] + s * b.z];
  });
  const path = new Path(raw, { step: 2 });
  const n = Math.max(6, Math.round(path.length / 4));
  return Array.from({ length: n + 1 }, (_, i) => { const q = path.sample((path.length * i) / n); return [q.x, q.z]; });
};

const near = (/** @type {number[][]} */ a, /** @type {number[][]} */ b, /** @type {number} */ m) => a.some(([x, z]) => b.some(([u, v]) => Math.abs(u - x) < m && Math.abs(v - z) < m && Math.hypot(u - x, v - z) < m));

/** @type {{ kind: 'move' | 'link', a: Tee, b: Tee, cost: number, pts: number[][], move?: any[] }[]} */
const options = [];
for (const a of tees) {
  for (const b of tees) {
    if (b.i <= a.i) continue;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    const facing = a.dx * b.dx + a.dz * b.dz;
    if (a.thru === b.thru && facing < -0.6 && d < 78) {
      // They end on the two sides of the same road: the street that has the room goes to the other's place, or both to the middle.
      const st = (/** @type {Tee} */ t) => t.road.def.cls === 'street' && t.room > Math.max(46, d * 0.9);
      const at = st(a) && st(b) && a.room > d * 0.5 + 30 && b.room > d * 0.5 + 30 ? (a.s + b.s) / 2 : st(a) ? b.s : st(b) ? a.s : null;
      if (at === null) continue;
      const p = { ...a.thru.path.sample(at) };
      if (g.junctions.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < 27 && Math.hypot(j.x - a.x, j.z - a.z) > 6 && Math.hypot(j.x - b.x, j.z - b.z) > 6)) continue;
      const move = [a, b].filter((t) => Math.abs(t.s - at) > 0.5).map((t) => [t.road.id, t.end, Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]);
      options.push({ kind: 'move', a, b, cost: d * 0.6, pts: [[p.x, p.z]], move });
      continue;
    }
    const inCity = city(a.x, a.z) && city(b.x, b.z);
    // Whoever comes off the expressway comes fast: a road that curls back at once is no way on.
    if (d < (a.road.def.cls === 'expressway' || b.road.def.cls === 'expressway' ? 260 : 44) || d > (inCity ? cityLongest : longest)) continue;
    // Each has the other somewhere on its far side.
    if (((b.x - a.x) * a.dx + (b.z - a.z) * a.dz) / d < -0.35 || ((a.x - b.x) * b.dx + (a.z - b.z) * b.dz) / d < -0.35) continue;
    const high = a.road.def.cls === 'mountain' || b.road.def.cls === 'mountain';
    let best = null;
    for (const k0 of [0.35, 0.5, 0.7, 0.95]) {
      for (const k1 of [0.35, 0.5, 0.7, 0.95]) {
        const pts = curve(a, b, k0, k1);
        const ok = check(pts, [a, b], HW, high ? 0.13 : 0.1);
        if (ok && (!best || ok.cost < best.cost)) best = { kind: /** @type {const} */ ('link'), a, b, cost: ok.cost, pts };
      }
    }
    if (best) options.push(best);
  }
}
console.log(`${tees.length} dead stops, ${options.filter((o) => o.kind === 'move').length} pairs face each other, ${options.filter((o) => o.kind === 'link').length} links possible`);

/** @type {(number[][] | null)[]} */
const spurs = tees.map((t) => {
  const fast = t.road.def.cls === 'expressway';
  for (const len of fast ? [190, 160, 130, 110] : [110, 90, 74, 60, 50, 42, 36]) {
    for (const turn of fast ? [0, 0.15, -0.15, 0.3, -0.3] : [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) {
      const pts = [];
      let [x, z, yaw] = [t.x, t.z, Math.atan2(t.dx, t.dz)];
      for (let s = 0; s <= len; s += 4) {
        pts.push([x, z]);
        if (s > 16) yaw += (turn * 4) / (len - 16);
        x += Math.sin(yaw) * 4;
        z += Math.cos(yaw) * 4;
      }
      const [ex, ez] = pts[pts.length - 1];
      const place = [0, 1, 2, 3, 4, 5, 6, 7].every((k) => free(ex + Math.cos(k * 0.785) * 12, ez + Math.sin(k * 0.785) * 12, 2, 4))
        && roads.every((r) => { const h = r.path.nearest(ex, ez); return Math.hypot(h.x - ex, h.z - ez) > r.hw + r.walk + 14 || r.liftAt(h.s) > 6.5; });
      if (place && check(pts, [t], HW, 0.15, 6)) return pts;
    }
  }
  return null;
});
console.log(`${spurs.filter(Boolean).length} could have a spur`);

const rng = makeRng(77);
let best = null;
for (let n = 0; n < TRIES; n++) {
  const order = options.map((o) => ({ o, k: o.cost * (n ? rng.range(0.4, 1.8) : 1) + (spurs[o.a.i] ? 40 : 0) + (spurs[o.b.i] ? 40 : 0) })).sort((p, q) => p.k - q.k);
  const taken = new Set();
  /** @type {typeof options} */
  const picks = [];
  let cost = 0;
  for (const { o } of order) {
    if (taken.has(o.a.i) || taken.has(o.b.i)) continue;
    if (picks.some((p) => near(p.pts, o.pts, o.kind === 'move' || p.kind === 'move' ? 30 : 2 * HW + 10))) continue;
    picks.push(o);
    taken.add(o.a.i).add(o.b.i);
    cost += o.cost;
  }
  const extra = [];
  for (const t of tees) {
    const s = spurs[t.i];
    if (taken.has(t.i) || !s || picks.some((p) => near(p.pts, s, 2 * HW + 14)) || extra.some((e) => near(e.pts, s, 2 * HW + 26))) continue;
    extra.push({ t, pts: s });
    cost += 420;
  }
  const left = tees.length - taken.size - extra.length;
  const total = left * 900 + cost + tees.filter((t) => t.road.def.cls === 'expressway' && !taken.has(t.i) && !extra.some((e) => e.t === t)).length * 9000;
  if (!best || total < best.total) best = { total, picks, extra, left, missing: tees.filter((t) => !taken.has(t.i) && !extra.some((e) => e.t === t)) };
}

const round = (/** @type {number[][]} */ pts) => {
  const out = pts.filter((_, i) => i % 4 === 0 && i < pts.length - 2);
  out.push(pts[pts.length - 1]);
  return out.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
};
const moves = best.picks.filter((p) => p.kind === 'move').flatMap((p) => p.move);
let k = 0;
const links = [
  ...best.picks.filter((p) => p.kind === 'link').map((p) => ({ id: `x-${++k}`, of: p.a.road.id, points: round(p.pts) })),
  ...best.extra.map((e) => ({ id: `x-${++k}`, of: e.t.road.def.cls === 'expressway' ? e.t.thru.id : e.t.road.id, spur: true, points: round(e.pts) })),
];
console.log(`${best.picks.filter((p) => p.kind === 'move').length} pairs brought together, ${links.filter((l) => !l.spur).length} links, ${links.filter((l) => l.spur).length} spurs, ${best.left} left:`);
for (const t of best.missing) console.log(`  ${t.road.id} on ${t.thru.id} at ${Math.round(t.x)}, ${Math.round(t.z)}`);
writeFileSync(OUT, `${HEAD}\n/** @type {[string, 0 | 1, number, number][]} */\nexport const MOVES = [\n${moves.map((m) => `  ${JSON.stringify(m).replaceAll(',', ', ').replaceAll('"', "'")},`).join('\n')}\n];\n\n/** @type {{ id: string, of: string, spur?: boolean, points: number[][] }[]} */\nexport const LINKS = [\n${links.map((l) => `  { id: '${l.id}', of: '${l.of}',${l.spur ? ' spur: true,' : ''} points: ${JSON.stringify(l.points)} },`).join('\n')}\n];\n`);
