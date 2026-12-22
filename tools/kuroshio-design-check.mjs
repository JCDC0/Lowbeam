/**
 * Proves the geometry of src/world/kuroshio/design.mjs before anyone builds it, and draws it from above.
 * `node tools/kuroshio-design-check.mjs` prints one line per road and per rule, exits 1 on a fault and
 * writes tools/shots/kuroshio-design.svg. `terrainAt` is the reference for terrain-shape.js.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Path } from '../src/world/spline.js';
import { diamond, dualCarriageway } from '../src/world/roadgen.js';
import { smoothstep, lerp } from '../src/core/mathx.js';
import { fbm } from '../src/core/rng.js';
import * as D from '../src/world/kuroshio/design.mjs';

const X = D.EXPRESSWAY;
const pathOf = (points) => new Path(points, { step: 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const faults = [];
const rule = (ok, text) => {
  console.log(`${ok ? 'ok   ' : 'FAULT'} ${text}`);
  if (!ok) faults.push(text);
};

/** Height of the `elev` knots at s. @param {number[][]} e @param {number} s */
export function elevAt(e, s) {
  let i = 0;
  while (i + 2 < e.length && s > e[i + 1][0]) i++;
  const [a, b] = [e[i], e[i + 1]];
  return lerp(a[1], b[1], Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0]))));
}

/** Signed distance to one polygon, positive inside. */
function polygon(poly, x, z) {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    best = Math.min(best, chain([poly[j], poly[i]], x, z).d);
  }
  return inside ? best : -best;
}

/** Distance to a chain of points and the third value interpolated along it. */
function chain(pts, x, z) {
  let d = Infinity;
  let v = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az, ah = 0] = pts[i];
    const [bx, bz, bh = 0] = pts[i + 1];
    const sx = bx - ax;
    const sz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz)));
    const e = Math.hypot(x - ax - sx * t, z - az - sz * t);
    if (e < d) {
      d = e;
      v = ah + (bh - ah) * t;
    }
  }
  return { d, v };
}
const inland = (x, z) => Math.max(...[D.COAST, ...D.ISLANDS].map((p) => polygon(p, x, z)));

/** The land before the road benches: TERRAIN's shapes in order, then the shore. */
export function terrainAt(x, z) {
  let h = D.TERRAIN.base;
  D.TERRAIN.shapes.forEach((s, i) => {
    const c = s.points ? chain(s.points, x, z) : { d: Math.hypot(x - s.x, z - s.z), v: s.height };
    let top = s.kind === 'ridge' ? c.v : s.height;
    if (s.noise) top += s.noise[0] * fbm(x / s.noise[1], z / s.noise[1], 11 + i, 3);
    if ((s.kind === 'ridge' || s.kind === 'peak') && top < h) return;
    h = lerp(h, top, 1 - smoothstep(s.core, s.core + s.fall, c.d));
  });
  const S = D.TERRAIN.shore;
  const shore = inland(x, z);
  if (shore <= 0) return lerp(S.beachHeight, S.seabed, smoothstep(0, S.seabedAt, -shore));
  const cape = Math.hypot(x - S.capeCliff.x, z - S.capeCliff.z) < S.capeCliff.r;
  return lerp(S.beachHeight, h, smoothstep(0, cape ? S.capeCliff.rise : S.rise, shore));
}

// Every road with its path, the expressway as its centre line.
const roads = [{ ...X, hw: X.hw * 2 + X.median / 2 }, ...D.ROADS, ...D.SHORTCUTS.map((s) => ({ ...s, shortcut: true, maxGrade: 0.14 }))]
  .map((r) => ({ ...r, path: pathOf(r.points) }));
const byId = new Map(roads.map((r) => [r.id, r]));
const mains = roads.filter((r) => !r.shortcut);
const lifted = (r, s) => {
  let up = 0;
  for (const l of r.lifts || []) {
    const u = Math.abs(s - r.path.nearest(l.at[0], l.at[1]).s) - l.flat / 2;
    up = Math.max(up, l.height * 0.5 * (1 + Math.cos(Math.PI * Math.max(0, Math.min(1, u / (l.half - l.flat / 2))))));
  }
  return up;
};
const every = (r, step, fn) => {
  for (let s = 0; s <= r.path.length; s += step) fn(s, r.path.sample(s));
};
/** Turn between two points of a path, radians, always positive. */
const turn = (p, a, b) => {
  const u = p.sample(Math.max(0, a));
  const v = p.sample(Math.min(p.length, b));
  return Math.abs(Math.atan2(u.tx * v.tz - u.tz * v.tx, u.tx * v.tx + u.tz * v.tz));
};

// 1. Per road: length, tightest radius, grade, height range, on land or on a deck.
const MIN_RADIUS = { expressway: 650, arterial: 50, mountain: 12, gravel: 25 };
console.log('road            km   min R  max grade   height    over sea');
for (const r of roads) {
  const p = r.path;
  let R = Infinity;
  for (let s = 8; s < p.length - 8; s += 2) R = Math.min(R, 12 / Math.max(1e-6, turn(p, s - 6, s + 6)));
  let grade = 0, lo = Infinity, hi = -Infinity, sea = 0, wet = 0;
  every(r, 4, (s, q) => {
    const top = elevAt(r.elev, s) + lifted(r, s);
    lo = Math.min(lo, top);
    hi = Math.max(hi, top);
    if (s + 12 < p.length) grade = Math.max(grade, Math.abs(elevAt(r.elev, s + 12) + lifted(r, s + 12) - top) / 12);
    const shore = inland(q.x, q.z);
    if (shore < 0) sea += 4;
    // On the ground a road keeps its edge 6 m from the water; over it, it needs a deck clear of the waves.
    if (shore < r.hw + 6 ? lifted(r, s) < 1 || top < 1.5 : false) wet += 4;
  });
  console.log(`${r.id.padEnd(13)} ${(p.length / 1000).toFixed(2).padStart(5)}  ${R.toFixed(0).padStart(5)}   ${(grade * 100).toFixed(1).padStart(5)} %  ${lo.toFixed(0).padStart(3)}..${hi.toFixed(0).padEnd(4)}  ${sea} m`);
  if (R < (r.shortcut ? MIN_RADIUS.gravel : MIN_RADIUS[r.cls])) rule(false, `${r.id}: radius ${R.toFixed(1)} m`);
  if (grade > r.maxGrade + 0.02) rule(false, `${r.id}: grade ${(grade * 100).toFixed(1)} %`);
  if (wet) rule(false, `${r.id}: ${wet} m in or beside the sea without a deck`);
  if (Math.abs(r.elev.at(-1)[0] - p.length) > 1.5) rule(false, `${r.id}: elev ends at ${r.elev.at(-1)[0]}, the road at ${p.length.toFixed(0)}`);
  if (!r.shortcut && (r.closed || dist(p.sample(0), p.sample(p.length)) < 200)) rule(false, `${r.id} is a ring`);
}
console.log(`total ${(roads.reduce((a, r) => a + r.path.length, 0) / 1000).toFixed(1)} km (expressway counted once)`);

// 2. Hairpins on the pass and the dam road.
const hairpins = (r) => {
  const out = [];
  let run = null;
  for (let s = 8; s < r.path.length - 8; s += 2) {
    const R = 12 / Math.max(1e-6, turn(r.path, s - 6, s + 6));
    if (R < 34) {
      run ||= { s, sum: 0, R };
      run.sum += 2 / R;
      run.R = Math.min(run.R, R);
    } else if (run) {
      if (run.sum > 1.9 && run.R >= 12 && run.R <= 20) out.push(run);
      run = null;
    }
  }
  return out;
};
const pins = hairpins(byId.get('kuro'));
rule(pins.length >= 8, `${pins.length} hairpins (over 110 degrees, 12 to 20 m) on kuro (${pins.map((h) => h.R.toFixed(0)).join(' ')}), ${hairpins(byId.get('dam')).length} on dam`);

// 3. Ends, crossings, and where each road offers a choice.
const choice = new Map(roads.map((r) => [r.id, []]));
/** @type {{ a: string, sa: number, b: string, sb: number }[]} */
const nodes = [];
const meet = (a, sa, b, sb) => {
  choice.get(a.id).push(sa);
  choice.get(b.id).push(sb);
  nodes.push({ a: a.id, sa, b: b.id, sb });
};
const loose = [];
for (const r of roads) {
  for (const s of [0, r.path.length]) {
    const q = r.path.sample(s);
    let best = { d: Infinity };
    for (const o of mains) {
      if (o === r) continue;
      const h = o.path.nearest(q.x, q.z);
      const d = Math.hypot(h.x - q.x, h.z - q.z);
      if (d < best.d) best = { d, o, s: h.s };
    }
    const gap = r.shortcut ? best.d - best.o.hw : best.d;
    const dh = Math.abs(elevAt(r.elev, s) - elevAt(best.o.elev, best.s));
    if (r.shortcut ? gap < 0 || gap > 3.6 : gap > 1) loose.push(`${r.id} at ${s.toFixed(0)}: ${gap.toFixed(1)} m from ${best.o.id}`);
    if (dh > 0.8) loose.push(`${r.id} at ${s.toFixed(0)}: ${dh.toFixed(1)} m above or below ${best.o.id}`);
    if (r.shortcut && best.o.id !== (s ? r.to : r.from)) loose.push(`${r.id} meets ${best.o.id}`);
    meet(r, s, best.o, best.s);
  }
}
rule(!loose.length, `every road end meets another road at its height${loose.length ? ': ' + loose.join('; ') : ''}`);

const bad = [];
let junctions = 0, decks = 0;
for (let i = 0; i < roads.length; i++) {
  for (let j = i + 1; j < roads.length; j++) {
    const [a, b] = [roads[i], roads[j]];
    let last = -Infinity;
    let side = 0;
    every(a, 2, (s, q) => {
      const h = b.path.nearest(q.x, q.z);
      const near = Math.hypot(h.x - q.x, h.z - q.z);
      const now = Math.sign(h.d);
      const crossed = side && now && now !== side && near < 4 && h.s > 6 && h.s < b.path.length - 6 && s > 6 && s < a.path.length - 6;
      side = now;
      if (!crossed || s - last < 20) return;
      last = s;
      const t = b.path.sample(h.s);
      const angle = Math.asin(Math.min(1, Math.abs(q.tx * t.tz - q.tz * t.tx))) * 57.3;
      const gap = Math.abs(elevAt(a.elev, s) + lifted(a, s) - elevAt(b.elev, h.s) - lifted(b, h.s));
      const ic = D.INTERCHANGES.find((c) => a.id === 'c1' && c.road === b.id && Math.abs(c.s - s) < 15);
      if (a.id === 'c1' ? !ic || gap < 6.5 : gap > 0.8 || angle < 35 || b.shortcut || a.shortcut) bad.push(`${a.id} x ${b.id} at ${q.x.toFixed(0)}, ${q.z.toFixed(0)} (${angle.toFixed(0)} degrees, ${gap.toFixed(1)} m apart)`);
      if (gap > 6) decks++;
      else junctions++;
      meet(a, s, b, h.s);
    });
  }
}
rule(!bad.length, `${junctions} level crossings and ${decks} decks, each one planned${bad.length ? ': ' + bad.join('; ') : ''}`);

// 4. A choice ahead: the longest stretch between two ways off, for every main road.
for (const r of mains) {
  const at = [0, ...choice.get(r.id), r.path.length].sort((a, b) => a - b);
  let gap = 0, from = 0;
  for (let i = 0; i + 1 < at.length; i++) if (at[i + 1] - at[i] > gap) [gap, from] = [at[i + 1] - at[i], at[i]];
  // The two decks have none until the shore, and the city's own streets fill in MINATO-DORI and CHUO-DORI.
  // On the dam road the lakeside track is the other way for the whole of its longest stretch.
  const limit = r.id === 'c1' ? 1300 : /umi|ohashi|minato|chuo/.test(r.id) ? 2100 : r.id === 'dam' ? 1450 : 1100;
  rule(gap <= limit, `${r.id}: ${at.length - 2} choices, longest stretch without one ${gap.toFixed(0)} m from s ${from.toFixed(0)}`);
}

// 5. No single road whose loss cuts the map in two (shortcuts not counted).
const graph = () => {
  const key = (id, s) => `${id}@${s.toFixed(0)}`;
  const edges = [];
  for (const n of nodes) if (!byId.get(n.a).shortcut) edges.push({ u: key(n.a, n.sa), v: key(n.b, n.sb), len: 0, id: 'join' });
  for (const r of mains) {
    const at = [...new Set(nodes.filter((n) => !byId.get(n.a).shortcut).flatMap((n) => [n.a === r.id ? n.sa : null, n.b === r.id ? n.sb : null]).filter((s) => s !== null).map((s) => +s.toFixed(0)))].sort((a, b) => a - b);
    for (let i = 0; i + 1 < at.length; i++) edges.push({ u: key(r.id, at[i]), v: key(r.id, at[i + 1]), len: at[i + 1] - at[i], id: r.id });
  }
  return edges;
};
const edges = graph();
const reach = (skip, from = edges[0].u) => {
  const adj = new Map();
  edges.forEach((e, i) => {
    if (i === skip) return;
    for (const [u, v] of [[e.u, e.v], [e.v, e.u]]) adj.set(u, [...(adj.get(u) || []), [v, e.len]]);
  });
  const best = new Map([[from, 0]]);
  const open = [from];
  while (open.length) {
    const u = open.shift();
    for (const [v, l] of adj.get(u) || []) {
      if (best.has(v) && best.get(v) <= best.get(u) + l) continue;
      best.set(v, best.get(u) + l);
      open.push(v);
    }
  }
  return best;
};
const all = new Set(edges.flatMap((e) => [e.u, e.v])).size;
const cutting = edges.filter((e, i) => e.len && reach(i).size < all).map((e) => `${e.id} ${e.u} to ${e.v}`);
rule(reach(-1).size === all && !cutting.length, `every stretch of main road has a second way round${cutting.length ? ': not ' + cutting.join('; ') : ''}`);

// 6. What each shortcut saves against the shortest way on main roads.
const wayRound = (r) => {
  const [n0, n1] = nodes.filter((n) => n.a === r.id);
  const ends = (id, s) => edges.filter((e) => e.id === id).flatMap((e) => [e.u, e.v]).map((k) => [k, Math.abs(+k.split('@')[1] - s)]);
  if (n0.b === n1.b) return Math.abs(n0.sb - n1.sb);
  let best = Infinity;
  for (const [k, d] of ends(n0.b, n0.sb)) {
    const far = reach(-1, k);
    for (const [k1, d1] of ends(n1.b, n1.sb)) best = Math.min(best, d + (far.get(k1) ?? Infinity) + d1);
  }
  return best;
};
const cuts = roads.filter((r) => r.shortcut);
for (const r of cuts) console.log(`      ${r.id.padEnd(13)} ${r.path.length.toFixed(0).padStart(5)} m instead of ${wayRound(r).toFixed(0).padStart(5)} m, ${r.why}`);
rule(cuts.length >= 8, `${cuts.length} shortcuts`);

// 7. Roads side by side: level neighbours away from the places where they meet.
const tight = [];
const ramps = [];
const [F, B] = dualCarriageway(X.points, { id: 'c1', name: X.name, hw: X.hw, median: X.median });
for (const c of D.INTERCHANGES) {
  ramps.push(...diamond({
    id: c.id, arterial: byId.get(c.road).path, cross: c.at, fwd: pathOf(F.points), rev: pathOf(B.points), hw: 3.7,
    carriageHw: X.hw, reach: c.reach, before: c.before, ids: { arterial: c.road, fwd: 'c1-f', rev: 'c1-r' }, base: {},
  }).map((d) => ({ ...d, ic: c, path: pathOf(d.points), hw: 3.7 })));
}
const close = (a, b, skip) => {
  let best = Infinity, where = '';
  every(a, 6, (s, q) => {
    const h = b.path.nearest(q.x, q.z);
    if (skip(s, h.s, q)) return;
    const d = Math.hypot(h.x - q.x, h.z - q.z) - a.hw - b.hw;
    if (d < best) [best, where] = [d, `${q.x.toFixed(0)}, ${q.z.toFixed(0)}`];
  });
  return [best, where];
};
let narrow = Infinity;
for (let i = 0; i < roads.length; i++) {
  for (let j = i + 1; j < roads.length; j++) {
    const [a, b] = [roads[i], roads[j]];
    const at = nodes.map((n) => byId.get(n.a).path.sample(n.sa)).filter((p) => [a, b].every((r) => dist(r.path.nearest(p.x, p.z), p) < 20));
    const [d, where] = close(a, b, (s, t, q) => at.some((p) => dist(p, q) < 110));
    narrow = Math.min(narrow, d);
    if (d < 10) tight.push(`${a.id} and ${b.id} ${d.toFixed(1)} m at ${where}`);
  }
}
for (const r of ramps) {
  for (const o of roads) {
    if (o.id === 'c1' || o.id === r.ic.road) continue;
    const [d, where] = close(r, o, () => false);
    if (d < 4) tight.push(`ramp ${r.id} and ${o.id} ${d.toFixed(1)} m at ${where}`);
  }
}
for (const r of ramps) if (r.path.length > 700) tight.push(`ramp ${r.id} is ${r.path.length.toFixed(0)} m`);
const wetRamps = ramps.filter((r) => r.points.some(([x, z]) => inland(x, z) < 12));
rule(!wetRamps.length, `${ramps.length} ramps, all on land${wetRamps.length ? ': not ' + wetRamps.map((r) => r.id).join(', ') : ''}`);
rule(!tight.length, `closest neighbours ${narrow.toFixed(0)} m from edge to edge${tight.length ? ': ' + tight.join('; ') : ''}`);

// 8. The sea from the expressway, on the right of c1-f. 235 m, since the game's 24 m coast grid blurs the shore.
const fwd = { path: pathOf(F.points) };
let seen = 0, total = 0;
every(fwd, 20, (s, q) => {
  total++;
  for (let d = 20; d <= 235; d += 5) {
    if (inland(q.x - q.tz * d, q.z + q.tx * d) > 0) continue;
    seen++;
    break;
  }
});
rule(seen / total >= 0.6, `sea within 250 m (235 here) along ${((100 * seen) / total).toFixed(0)} % of the expressway`);

// 9. Jumps: clear of junctions and near straight for the run up and the landing.
for (const j of D.JUMPS) {
  const r = byId.get(j.road);
  const s = r.path.nearest(j.at[0], j.at[1]).s;
  const bend = turn(r.path, s - 40, s + j.landing) * 57.3;
  const gap = Math.min(...choice.get(r.id).map((c) => Math.abs(c - s)));
  rule(bend < 22 && gap > 80 && s > 80 && s < r.path.length - j.landing, `jump on ${j.road} at s ${s.toFixed(0)}: bends ${bend.toFixed(0)} degrees, ${gap.toFixed(0)} m from a junction`);
}

// 10. Lots and stations: on land, clear of every road, on ground flat enough, clear of each other.
const boxes = [...D.LOTS, ...D.STATIONS].map((l) => {
  const r = byId.get(l.road);
  const s = r.path.nearest(l.near[0], l.near[1]).s;
  const q = r.path.sample(s);
  const k = l.side === 'left' ? 1 : -1;
  const off = r.hw + 0.4 + l.d / 2;
  const grid = [];
  for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) grid.push({ x: q.x + q.tz * k * (off + (v * l.d) / 2) + (q.tx * u * l.w) / 2, z: q.z - q.tx * k * (off + (v * l.d) / 2) + (q.tz * u * l.w) / 2 });
  return { l, r, s, grid, slope: Math.abs(elevAt(r.elev, s + l.w / 2) - elevAt(r.elev, s - l.w / 2)) };
});
for (const b of boxes) {
  const why = [];
  for (const o of [...roads, ...ramps]) {
    if (o === b.r) continue;
    const d = Math.min(...b.grid.map((p) => { const h = o.path.nearest(p.x, p.z); return Math.hypot(h.x - p.x, h.z - p.z); })) - o.hw;
    if (d < 8) why.push(`${d.toFixed(0)} m from ${o.id}`);
  }
  if (Math.min(...b.grid.map((p) => { const h = b.r.path.nearest(p.x, p.z); return Math.hypot(h.x - p.x, h.z - p.z); })) < b.r.hw) why.push('on its own road');
  if (lifted(b.r, b.s) > 0.3) why.push('beside a deck');
  if (Math.min(...b.grid.map((p) => inland(p.x, p.z))) < 12) why.push('in the sea');
  if (b.slope > 3.5) why.push(`${b.slope.toFixed(1)} m of slope`);
  for (const o of boxes) if (o !== b && Math.min(...b.grid.map((p) => Math.min(...o.grid.map((t) => dist(p, t))))) < 20) why.push(`beside ${o.l.id}`);
  if (why.length) rule(false, `${b.l.id}: ${why.join(', ')}`);
}
rule(true, `${boxes.length} lots and stations checked`);

// 11. The hillside: how far the land before the benches is from each road (m, mean and worst).
const cutFill = mains.map((r) => {
  let sum = 0, n = 0, worst = 0, at = '';
  every(r, 20, (s, q) => {
    if (inland(q.x, q.z) < 30) return;
    const e = terrainAt(q.x, q.z) - elevAt(r.elev, s);
    sum += Math.abs(e);
    n++;
    if (Math.abs(e) > Math.abs(worst)) [worst, at] = [e, `${q.x.toFixed(0)},${q.z.toFixed(0)}`];
  });
  return { id: r.id, mean: sum / n, worst, at };
});
rule(cutFill.every((c) => Math.abs(c.worst) < 75), `land against the road profiles, mean and worst: ${cutFill.map((c) => `${c.id} ${c.mean.toFixed(0)}/${c.worst.toFixed(0)} (${c.at})`).join(', ')}`);
for (const d of D.DISTRICTS) if (d.polygon.some(([x, z]) => inland(x, z) < 20)) rule(false, `district ${d.id} reaches the sea`);

// The top view.
const shade = [];
for (let z = -3700; z < 3500; z += 80) for (let x = -3900; x < 3900; x += 80) {
  if (inland(x + 40, z + 40) < 0) continue;
  const t = Math.min(1, Math.max(0, terrainAt(x + 40, z + 40) / 420));
  shade.push(`<rect x="${x}" y="${z}" width="81" height="81" fill="hsl(${(105 - 70 * t).toFixed(0)} 32% ${(78 - 38 * t).toFixed(0)}%)"/>`);
}
const line = (pts, color, w, extra = '') => `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(0)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" ${extra}/>`;
const smooth = (p) => Array.from({ length: Math.ceil(p.length / 10) + 1 }, (_, i) => { const q = p.sample(Math.min(p.length, i * 10)); return [q.x, q.z]; });
const label = (x, z, t, size = 70, color = '#123') => `<text x="${x.toFixed(0)}" y="${z.toFixed(0)}" font-size="${size}" fill="${color}">${t}</text>`;
const COLORS = { c1: '#d3126f', kuro: '#c23b00', tani: '#7a5200', hama: '#0a63a8', iso: '#0a63a8', misaki: '#0a63a8', ohashi: '#5b2fa8', umi: '#5b2fa8' };
const svg = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4000 -3900 8000 7600" width="1600" height="1520" font-family="sans-serif"><rect x="-4000" y="-3900" width="8000" height="7600" fill="#9cc7dc"/>`,
  ...shade,
  ...[D.COAST, ...D.ISLANDS].map((p) => line([...p, p[0]], '#33617a', 8)),
  ...D.LAKES.map((l) => `<circle cx="${l.x}" cy="${l.z}" r="${l.r}" fill="#9cc7dc" stroke="#33617a" stroke-width="8"/>`),
  ...D.DISTRICTS.map((d) => `<polygon points="${d.polygon.map((p) => p.join(',')).join(' ')}" fill="#555" fill-opacity="0.25"/>`),
  ...cuts.map((r) => line(smooth(r.path), '#2c7d2c', 10, 'stroke-dasharray="34 18"')),
  ...ramps.map((r) => line(smooth(r.path), '#d3126f', 7)),
  ...mains.map((r) => line(smooth(r.path), COLORS[r.id] || '#333', r.id === 'c1' ? 30 : 16)),
  ...mains.map((r) => { const q = r.path.sample(r.path.length * 0.45); return label(q.x + 40, q.z - 20, r.id, 80, COLORS[r.id] || '#111'); }),
  ...cuts.map((r) => { const q = r.path.sample(r.path.length / 2); return label(q.x + 15, q.z, r.id, 46, '#1d5c1d'); }),
  ...D.JUMPS.map((j) => `<circle cx="${j.at[0]}" cy="${j.at[1]}" r="32" fill="#ffd400" stroke="#000" stroke-width="6"/>`),
  ...boxes.map((b) => `<rect x="${b.grid[40].x - 35}" y="${b.grid[40].z - 35}" width="70" height="70" fill="${{ police: '#1746d1', garage: '#e08a00', hideout: '#6a6a6a' }[b.l.kind] || '#c00'}"/>`),
  ...D.LANDMARKS.map((l) => label(l.at[0], l.at[1], `+ ${l.name}`, 44, '#400')),
  '</svg>'];
const out = fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(out, { recursive: true });
writeFileSync(`${out}kuroshio-design.svg`, svg.join('\n'));
console.log(faults.length ? `${faults.length} faults` : 'the design holds');
process.exitCode = faults.length ? 1 : 0;
