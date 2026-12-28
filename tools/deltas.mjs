/**
 * Finds the curves at Kuroshio's T junctions and writes `src/world/kuroshio/deltas.js`. Where a road ends on another one after a long
 * straight, a short road leaves it before the end on either side and swings into the other, so that one need not stop to turn.
 * Run it again after a change to the roads, the lots or the land, after `tools/crossings.mjs`; it takes half a minute:
 *
 *   node tools/deltas.mjs
 */

import './kuroshio-hook.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const OUT = new URL('../src/world/kuroshio/deltas.js', import.meta.url);
const HEAD = `/**
 * The curves at Kuroshio's T junctions, found and written by \`tools/deltas.mjs\`: do not edit by hand.
 */
`;
writeFileSync(OUT, `${HEAD}\n/** @type {{ id: string, of: string, points: number[][] }[]} */\nexport const DELTAS = [];\n`);

const { Ground } = await import('../src/world/ground.js');
const { inland } = await import('../src/world/island.js');
const { scatterWorld } = await import('../src/world/scatter.js');

const g = new Ground();
const { roads } = g.roads;
/** Places that stand where they are. Houses, fences and lamps make room by themselves. */
const w = scatterWorld(g);
const fixed = [...w.landmarks, ...(w.harbors?.isles?.wonders ?? [])];
/** Half the width of a curve, as in `layout.js`. */
const HW = 5.5;
/** By here it is clear of the road it left: a crossing's pavement goes no farther (m). */
const PATCH = 23;
/** A straight this long before the end asks for curves: on a main road, and on a street (m). */
const LONG = { arterial: 160, mountain: 160, street: 400 };
/** How far from the junction a curve may leave, the widest first (m). */
const REACH = [84, 72, 62, 54, 47];
const STEEP = 0.12;

/** @param {any} road @param {number} s where along it other roads meet it */
const alone = (road, s, but) => g.junctions.every((j) => j === but || j.arms.every((a) => a.road !== road || Math.abs(a.s - s) > 26));

const out = [];
const missed = [];
let k = 0;
for (const j of g.junctions) {
  if (j.arms.length !== 3) continue;
  const once = j.arms.filter((a) => j.arms.filter((b) => b.road === a.road).length === 1);
  const through = j.arms.find((a) => !once.includes(a));
  if (once.length !== 1 || !through) continue;
  const { road } = once[0];
  const long = LONG[/** @type {keyof typeof LONG} */ (road.def.cls)];
  if (!long || road.def.surface !== 'asphalt' || through.road.def.surface !== 'asphalt' || road.def.spur) continue;
  const p = road.path;
  const far = once[0].dir < 0;
  const at = (/** @type {number} */ d) => p.sample(far ? p.length - d : d);
  const tip = { ...at(0) };
  const yaw = Math.atan2(tip.tx, tip.tz);
  let run = 0;
  for (let d = 10; d < p.length; d += 10) {
    const q = at(d);
    const t = Math.atan2(q.tx, q.tz) - yaw;
    if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > 0.5) break;
    run = d;
  }
  if (run < long) continue;
  const over = through.road.path;
  const s0 = over.nearest(tip.x, tip.z).s;
  const c = { ...over.sample(s0) };
  for (const side of [-1, 1]) {
    let found = null;
    let why = '';
    for (const R of REACH) {
      const s1 = s0 + side * R;
      if (!over.closed && (s1 < 20 || s1 > over.length - 20)) { why = 'end'; continue; }
      const a = { ...at(R) };
      const b = { ...over.sample(over.wrapS ? over.wrapS(s1) : s1) };
      if (!alone(road, p.nearest(a.x, a.z).s, j) || !alone(through.road, s1, j)) { why = 'crossing'; continue; }
      const m = [c.x + 0.46 * (a.x - c.x + b.x - c.x), c.z + 0.46 * (a.z - c.z + b.z - c.z)];
      const n = 10;
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const u = i / n;
        return [(1 - u) ** 2 * a.x + 2 * u * (1 - u) * m[0] + u * u * b.x, (1 - u) ** 2 * a.z + 2 * u * (1 - u) * m[1] + u * u * b.z];
      });
      const len = pts.slice(1).reduce((q, w, i) => q + Math.hypot(w[0] - pts[i][0], w[1] - pts[i][1]), 0);
      const [ya, yb] = [road.heightAt(p.nearest(a.x, a.z).s), through.road.heightAt(over.nearest(b.x, b.z).s)];
      if (Math.abs(ya - yb) / (len - 16) > STEEP) { why = `steep ${((ya - yb) / len).toFixed(2)}`; continue; }
      why = '';
      let along = 0;
      for (let i = 1; i <= 60 && !why; i++) {
        const u = i / 60;
        const [x, z] = [(1 - u) ** 2 * a.x + 2 * u * (1 - u) * m[0] + u * u * b.x, (1 - u) ** 2 * a.z + 2 * u * (1 - u) * m[1] + u * u * b.z];
        along = u * len;
        for (const [r, d] of /** @type {[any, number][]} */ ([[road, along], [through.road, len - along]])) {
          const h = r.path.nearest(x, z);
          if (d > PATCH && Math.hypot(h.x - x, h.z - z) < r.hwAt(h.s) + (r.walk || 0) + HW + 0.5) why = `beside ${r.id}`;
        }
        for (const o of fixed) if (Math.hypot(o.x - x, o.z - z) < 30) why = `${o.id ?? o.model} stands there`;
      }
      for (let i = 1; i < n && !why; i++) {
        const [x, z] = pts[i];
        const y = ya + ((yb - ya) * i) / n;
        if (inland(x, z) < 14 || g.waters?.covers(x, z)) why = 'water';
        const h = g.hf.at(x, z);
        if (Math.abs(h - y) > 5) why = `land ${(h - y).toFixed(1)}`;
        for (const r of roads) {
          if (r === road || r === through.road) continue;
          const q = r.path.nearest(x, z);
          if (Math.hypot(q.x - x, q.z - z) < r.hwAt(q.s) + (r.walk || 0) + HW + 5) why = `road ${r.id}`;
        }
        for (const f of i === 1 ? [...g.flats, ...g.lots, ...g.pads] : []) {
          if (f.road !== road && f.road !== through.road) continue;
          const s = f.road.path.nearest(f.cx, f.cz).s;
          const from = f.road === road ? p.nearest(a.x, a.z).s : over.nearest(b.x, b.z).s;
          if (Math.abs(s - from) < f.hw + 34) why = `the way into ${f.id}`;
        }
        for (const f of g.flats) {
          const [dx, dz] = [x - f.cx, z - f.cz];
          if (Math.abs(dx * f.ux + dz * f.uz) < f.hw + HW + 6 && Math.abs(dx * f.vx + dz * f.vz) < f.hd + HW + 6) why = `lot ${f.id}`;
        }
      }
      if (!why) { found = pts; break; }
    }
    if (found) out.push({ id: `d-${++k}`, of: road.id, points: found.map((q) => q.map((v) => Math.round(v * 10) / 10)) });
    else missed.push(`${road.id} on ${through.road.id} (${side > 0 ? 'onward' : 'back'}): ${why}`);
  }
}
console.log(`${out.length} curves: ${[...new Set(out.map((o) => o.of))].join(', ')}`);
for (const m of missed) console.log(`  none for ${m}`);
const write = (/** @type {typeof out} */ list) => writeFileSync(OUT, `${HEAD}\n/** @type {{ id: string, of: string, points: number[][] }[]} */\nexport const DELTAS = [\n${list.map((o) => `  { id: '${o.id}', of: '${o.of}', points: ${JSON.stringify(o.points)} },`).join('\n')}\n];\n`);

// Built with them, those go that have a kink or a steep place, cross a third road, or leave something standing in a lane.
const check = `const { Ground } = await import('./src/world/ground.js');
const { TrafficNet } = await import('./src/traffic/net.js');
const { scatterWorld } = await import('./src/world/scatter.js');
const { auditProps } = await import('./tools/propaudit.mjs');
const g = new Ground();
const bad = auditProps(g, new TrafficNet(g.roads), scatterWorld(g)).flatMap((f) => f.where.match(/d-[0-9]+/g) ?? []);
for (const r of g.roads.roads) {
  if (!/^d-/.test(r.id)) continue;
  let worst = 0;
  for (let s = 0; s + 8 <= r.path.length; s += 2) {
    const [a, b, c] = [r.heightAt(s), r.heightAt(s + 4), r.heightAt(s + 8)];
    worst = Math.max(worst, Math.abs(c - 2 * b + a) / 4 / 0.085, Math.abs(b - a) / 4 / 0.15);
  }
  if (worst > 1 || g.junctions.filter((j) => j.arms.some((a) => a.road === r)).length !== 2) bad.push(r.id);
}
const { junctionPatch } = await import('./src/world/junctions.js');
for (const j of g.junctions) {
  const own = j.arms.map((a) => a.road.id).filter((id) => /^d-/.test(id));
  if (own.length && (junctionPatch(j)?.tris ?? []).some((t) => {
    const [x, y, z] = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);
    return y - g.at(x, z, y + 2).h > 0.4;
  })) bad.push(...own);
}
console.log(JSON.stringify(bad));`;
let list = out;
for (let pass = 0; pass < 4; pass++) {
  write(list);
  const bad = new Set(JSON.parse(execFileSync(process.execPath, ['--import', './tools/kuroshio-hook.mjs', '--input-type=module', '-e', check, 'deltas'], { encoding: 'utf8' }).trim().split('\n').pop() ?? '[]'));
  if (!bad.size) break;
  console.log(`dropped: ${list.filter((o) => bad.has(o.id)).map((o) => `${o.id} of ${o.of}`).join(', ')}`);
  list = list.filter((o) => !bad.has(o.id));
}
console.log(`${list.length} curves written`);
