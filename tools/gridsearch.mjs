/**
 * Finds where a grid race can start (`GRID_STARTS` in `src/race/grid.js`):
 *   node --import ./tools/kuroshio-hook.mjs tools/gridsearch.mjs [road ids]
 * Two lanes a direction or more, straight and level, no junction, tunnel or walk's mouth from 120 m before the line to 220 m after it, a route for
 * every event, 1.2 km apart. Prints lines for the list, four on expressways at most.
 */
import { island, trafficNet } from '../tests/island.mjs';
import { GRID, gridRoute } from '../src/race/grid.js';

const ground = island();
const net = trafficNet();
/** @type {any[]} */
const found = [];
const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
for (const lane of net.lanes) {
  const { road } = lane;
  const d = road.def;
  if (lane.index !== 0 || !['expressway', 'arterial', 'mountain'].includes(lane.cls) || road.surface !== 'asphalt' || road.walkKind || d.tight || d.slip) continue;
  if ((net.byRoad.get(road.id) || []).filter((l) => l.dir === lane.dir).length < 2) continue;
  const links = [...lane.mids, ...lane.ends].map((l) => l.at);
  const spans = (ground.junctionSpans.get(road) || []).map((/** @type {any} */ j) => (Array.isArray(j) ? j : [j.a ?? j.s0 ?? j.from, j.b ?? j.s1 ?? j.to]));
  for (let s = 140; s < lane.length - 240; s += 20) {
    if (links.some((at) => at > s - 120 && at < s + 220)) continue;
    const ps = lane.dir > 0 ? s : road.path.length - s;
    const [p0, p1] = lane.dir > 0 ? [ps - 120, ps + 220] : [ps - 220, ps + 120];
    if (spans.some(([a, b]) => b > p0 && a < p1)) continue;
    if ((road.bores || d.bores || []).some((/** @type {any} */ b) => b.to > p0 - 40 && b.from < p1 + 40)) continue;
    net.sample(lane, s, q);
    const [x, z, y, tx, tz] = [q.x, q.z, q.y, q.tx, q.tz];
    let turn = 0;
    let slope = 0;
    for (let o = -120; o <= 220; o += 20) {
      net.sample(lane, s + o, q);
      turn = Math.max(turn, Math.acos(Math.min(1, q.tx * tx + q.tz * tz)) * (o < 0 ? 1.5 : 0.6));
      if (o) slope = Math.max(slope, Math.abs(q.y - y) / Math.max(40, Math.abs(o)));
    }
    if (turn > 0.16 || slope > 0.04) continue;
    found.push({ lane, s, x, z, cls: lane.cls, cost: turn * 5 + slope * 10 + (lane.cls === 'expressway' ? 0.6 : 0) });
  }
}
found.sort((a, b) => a.cost - b.cost);
/** @type {any[]} */
const kept = [];
// With road ids after the command: only these, the best of each.
const only = process.argv.slice(2);
for (const f of found) {
  if (only.length && (!only.includes(f.lane.road.id) || kept.some((k) => k.lane.road === f.lane.road && k.lane.dir === f.lane.dir))) continue;
  if (!only.length && kept.length >= 14) break;
  if (!only.length && f.cls === 'expressway' && kept.filter((k) => k.cls === 'expressway').length >= 4) continue;
  if (kept.some((k) => Math.hypot(k.x - f.x, k.z - f.z) < 1200) || kept.filter((k) => k.lane.road === f.lane.road).length >= 2) continue;
  const start = { id: '', name: '', jp: '', road: f.lane.road.id, dir: f.lane.dir, s: Math.round(f.s) };
  const lengths = GRID.events.map((e) => gridRoute(net, start, e)?.length);
  if (lengths.some((l) => !l)) continue;
  // A field of 16 that meets its first corner in a pack stands in it: it needs a road to string out on.
  if ((gridRoute(net, start, GRID.events[3])?.legs[0].len ?? 0) < 1500) continue;
  kept.push(f);
  console.log(`{ road: '${start.road}', dir: ${start.dir}, s: ${start.s} }, // ${f.cls} at ${f.x.toFixed(0)}, ${f.z.toFixed(0)}; ${f.lane.road.name || ''}; routes ${lengths.map((l) => ((/** @type {number} */ (l) - GRID.back) / 1000).toFixed(1)).join(' ')}`);
}
console.log(`${found.length} places, ${kept.length} kept`);
