import '../tools/kuroshio-hook.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { LANDMARK_MODELS, LOTS, CITY_HULL } = await import('../src/world/layout.js');
const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { BAYS, bayAt, lotFrame, lotRoofs, toWorld } = await import('../src/world/lots.js');
const { coverAt, NONE } = await import('../src/world/rain-cover.js');
const { clearLine } = await import('../src/police/sight.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { DT, createVehicleState, placeVehicle, stepVehicle } = await import('../src/vehicles/physics.js');

const names = [...new Set([...LOTS, ...LANDMARK_MODELS].map((l) => l.model))];
const models = Object.fromEntries(names.map((m) => [m, JSON.parse(readFileSync(new URL(`../assets/models/${m}.json`, import.meta.url), 'utf8'))]));
const g = new Ground();
const w = scatterWorld(g, { models });
const solid = new Colliders(w.circles, w.boxes);
const byKind = (kind) => g.lots.filter((p) => p.lot.kind === kind);
const GARAGES = byKind('garage').filter((p) => p.lot.model === 'garage');
const PITS = byKind('garage').filter((p) => p.lot.model === 'garage_pit');
const HIDEOUTS = byKind('hideout');
const HIDES = byKind('hide');
const PLACES = [...GARAGES, ...HIDEOUTS, ...HIDES];

/** The lane beside a lot, in the lot's frame: how far toward the road its middle lies from the lot's. */
const laneZ = (pad) => pad.hd + 0.4 + pad.road.walk + (pad.road.def.cls === 'expressway' ? 1.87 : 1.6);

/** Points every half meter along a path of [x, z] from straight lines and arcs, in the lot's frame. */
function trail(x, z, heading, parts) {
  const out = [[x, z]];
  for (const [length, radius] of parts) {
    const n = Math.max(1, Math.round(length / 0.5));
    for (let i = 0; i < n; i++) {
      const ds = length / n;
      const h = heading + (radius ? ds / radius / 2 : 0);
      x += Math.cos(h) * ds;
      z -= Math.sin(h) * ds;
      if (radius) heading += ds / radius;
      out.push([x, z]);
    }
  }
  return out;
}

/** Off the lane in a bend of 25 m, through the garage and back onto the lane the same way. */
function throughGarage(pad) {
  const y = laneZ(pad) - BAYS.garage.z;
  const R = 25;
  const a = Math.acos(1 - y / (2 * R));
  const run = 2 * R * Math.sin(a);
  return trail(-13 - run - 12, laneZ(pad), 0, [[12, 0], [a * R, R], [a * R, -R], [26, 0], [a * R, -R], [a * R, R], [4, 0]]);
}

/** Off the near lane into a pit and out again, along the road's own bends: 45 m to come over, 17 m under the roof, 45 m back. */
function throughPit(pad) {
  const f = lotFrame(pad);
  const [c, n] = [Math.cos(f.yaw), Math.sin(f.yaw)];
  const way = Math.sign(c * pad.ux - n * pad.uz);
  const side = Math.sign(pad.vx * pad.uz - pad.vz * pad.ux);
  const out = [];
  for (let u = -60; u <= 60; u += 0.5) {
    const s = pad.s + way * u;
    if (s < 0 || s > pad.road.path.length) continue;
    const q = pad.road.path.sample(s);
    const t = Math.min(1, Math.max(0, (Math.abs(u) - 8.5) / 45));
    const d = (pad.road.hwAt(s) - 1.7 + 6.1 * 0.5 * (1 + Math.cos(Math.PI * t))) * side;
    const [dx, dz] = [q.x + q.tz * d - f.x, q.z - q.tx * d - f.z];
    out.push([dx * c - dz * n, dx * n + dz * c]);
  }
  return out;
}

/** Off the lane in one bend of 19 m and straight into the bay. */
function intoHide(pad) {
  const b = BAYS[pad.lot.model];
  const turn = Math.PI / 2 + b.out;
  const R = 19;
  const drop = laneZ(pad) - b.z;
  const straight = (drop - R * (1 - Math.cos(turn))) / Math.sin(turn);
  return trail(b.x - R * Math.sin(turn) - straight * Math.cos(turn) - 14, laneZ(pad), 0, [[14, 0], [R * turn, R], [straight + 0.6, 0]]);
}

/** In at the left door of a hideout, round the island and out at the right one. */
const throughHideout = (pad) => trail(-12.5, pad.hd + 1, Math.PI / 2, [[pad.hd + 1 + 2.6, 0], [9 * Math.PI, -9], [pad.hd + 1 + 2.6, 0]]);

/** Whether a circle of radius r meets anything on the way, and the highest step on it. */
function sweep(pad, path, r) {
  const f = lotFrame(pad);
  let step = 0;
  let last = null;
  for (const [x, z] of path) {
    const [wx, wz] = toWorld(f, x, z);
    const h = g.at(wx, wz, pad.h + 1).h;
    if (last !== null) step = Math.max(step, Math.abs(h - last));
    last = h;
    const hit = solid.probe(wx, wz, r, h);
    if (hit) return { hit: `${pad.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`, step };
  }
  return { hit: null, step };
}

/** Drives a car along a path by looking ahead, at `speed` m/s, and brakes when `stop`; returns the hardest hit and where it ended. */
function drive(pad, path, speed, stop) {
  const spec = CARS[0];
  const f = lotFrame(pad);
  const pts = path.map(([x, z]) => toWorld(f, x, z));
  const s = createVehicleState(spec);
  placeVehicle(s, spec, pts[0][0], pts[0][1], Math.atan2(pts[4][0] - pts[0][0], pts[4][1] - pts[0][1]), g.fn);
  s.vx = Math.sin(s.yaw) * speed;
  s.vz = Math.cos(s.yaw) * speed;
  let hit = 0;
  let k = 0;
  for (let t = 0; t < 14; t += DT) {
    while (k < pts.length - 1 && Math.hypot(pts[k + 1][0] - s.x, pts[k + 1][1] - s.z) < Math.hypot(pts[k][0] - s.x, pts[k][1] - s.z)) k++;
    const rest = (pts.length - 1 - k) * 0.5;
    if (rest < 1 && (!stop || s.speed < 0.4)) break;
    const v = Math.hypot(s.vx, s.vz);
    const ahead = pts[Math.min(pts.length - 1, k + Math.round(4 + v * 0.7))];
    let err = Math.atan2(ahead[0] - s.x, ahead[1] - s.z) - s.yaw;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const want = stop ? Math.min(speed, Math.sqrt(2 * 7.5 * Math.max(0, rest - 0.5))) : speed;
    stepVehicle(s, spec, { throttle: v < want ? 0.6 : 0, brake: v > want + 0.5 ? 1 : 0, steer: rest > 2 ? Math.max(-1, Math.min(1, -err * 3.2)) : 0, handbrake: 0 }, g.fn, DT);
    hit = Math.max(hit, solid.resolve(s, spec));
  }
  return { hit, x: s.x, z: s.z };
}

// TALA is a quarter to hide in: its own places stand closer together than those of the open country.
const inTala = (p) => p.id.startsWith('hide-tala') || p.id === 'hideout-tala';

test('12 garages, 10 hideouts and 51 hiding spots, 10 of them by the ocean line, none within 500 m of another of its kind, and TALA has five more', () => {
  const [hideouts, hides] = [HIDEOUTS, HIDES].map((l) => l.filter((p) => !inTala(p)));
  assert.deepEqual([GARAGES.length, hideouts.length, hides.length], [12, 10, 51]);
  const tala = HIDES.filter(inTala);
  assert.deepEqual([HIDEOUTS.length - hideouts.length, tala.length], [1, 4]);
  assert.ok(tala.filter((p) => p.road.def.alley).length >= 2);
  for (const a of tala) for (const b of tala) if (a !== b) assert.ok(Math.hypot(a.cx - b.cx, a.cz - b.cz) >= 60, `${a.id} and ${b.id}`);
  assert.equal(HIDES.filter((p) => /-oki$|^marina|^c2/.test(p.road.id)).length, 10);
  assert.ok(new Set(HIDES.map((p) => p.lot.model)).size >= 6);
  for (const list of [GARAGES, hideouts, hides]) {
    for (const a of list) for (const b of list) if (a !== b) assert.ok(Math.hypot(a.cx - b.cx, a.cz - b.cz) >= 500, `${a.id} and ${b.id}`);
  }
});

test('repair stations are about as many as gas stations and stand apart; help is never far', () => {
  const stations = g.pads.filter((p) => !p.lot);
  assert.ok(PITS.length + GARAGES.length <= stations.length * 1.75, `${PITS.length} pits and ${GARAGES.length} garages for ${stations.length} gas stations`);
  const way = (/** @type {any} */ p) => (p.road.def.cls === 'expressway' ? p.road.id : 'road');
  const help = [...GARAGES, ...PITS, ...stations];
  for (const p of PITS.filter((x) => !['pit-tala', 'pit-chuo-1'].includes(x.id))) {
    for (const o of help) if (o !== p && way(o) === way(p)) assert.ok(Math.hypot(o.cx - p.cx, o.cz - p.cz) > 1290, `${p.id} and ${o.id ?? o.name}`);
  }
  let worst = 0;
  for (const r of g.roads.roads) {
    if (['street', 'ramp', 'forest'].includes(r.def.cls) || r.surface === 'gravel') continue;
    for (let s = 0; s < r.path.length; s += 50) {
      const q = r.path.sample(s);
      const near = Math.min(...help.filter((p) => way(p) === (r.def.cls === 'expressway' ? r.id : 'road')).map((p) => Math.hypot(p.cx - q.x, p.cz - q.z)));
      worst = Math.max(worst, near);
    }
  }
  assert.ok(worst < 2600, `${worst.toFixed(0)} m from any`);
});

test('every pit tilts with its road, and a car takes it at 80 km/h, on a pass at 50, without touching a thing', () => {
  const bad = [];
  for (const pad of PITS) {
    for (let u = -17; u <= 17; u += 2) {
      const dh = pad.road.heightAt(pad.s + u) - pad.h - pad.rise * u;
      if (Math.abs(dh) > 0.36) bad.push(`${pad.id}: ${dh.toFixed(2)} m from the road at ${u}`);
    }
    const path = throughPit(pad);
    const { hit, step } = sweep(pad, path, 1.2);
    if (hit) bad.push(`${pad.id}: something stands in the way of ${hit}`);
    if (step > 0.32) bad.push(`${pad.id}: a step of ${step.toFixed(2)} m`);
    const f = lotFrame(pad);
    if (!path.some(([x, z]) => bayAt(g.lots, ...toWorld(f, x, z))?.pad === pad)) bad.push(`${pad.id}: the way never enters the bay`);
    const end = drive(pad, path, (pad.road.def.cls === 'mountain' ? 50 : 80) / 3.6, false);
    if (end.hit) bad.push(`${pad.id}: hit at ${end.hit.toFixed(1)} m/s`);
    if (bayAt(g.lots, end.x, end.z)) bad.push(`${pad.id}: still inside`);
  }
  assert.deepEqual(bad, []);
});

test('no main road is farther than 900 m from a hiding spot, but for 400 m, 800 on the ocean line', () => {
  const far = {};
  for (const road of g.roads.roads) {
    if (['street', 'ramp'].includes(road.def.cls) || road.surface === 'gravel') continue;
    for (let s = 0; s <= road.path.length; s += 25) {
      const q = road.path.sample(s);
      if (Math.min(...HIDES.map((p) => Math.hypot(p.cx - q.x, p.cz - q.z))) > 900) (far[road.id] ||= []).push(s);
    }
  }
  for (const [id, list] of Object.entries(far)) assert.ok(list.length * 25 < (/^c2/.test(id) ? 800 : 400), `${id} is far from a hiding spot for ${list.length * 25} m, at ${list[0]}`);
});

test('every place is flush with a road that is close to level there, and not at a junction', () => {
  for (const pad of PLACES) {
    const { road, s } = pad;
    const along = pad.lot.kind === 'hide' ? 8 : pad.hw;
    for (const u of [-along, -along / 2, 0, along / 2, along]) {
      const off = road.heightAt(s + u) - pad.h - pad.rise * u;
      assert.ok(Math.abs(off) < 0.36, `${pad.id}: ${off.toFixed(2)} m at ${u}`);
    }
    assert.ok(Math.abs(road.heightAt(s + 20) - road.heightAt(s - 20)) / 40 < 0.05, `${pad.id} is on a slope`);
    for (const [a, b] of g.junctionSpans.get(road) || []) assert.ok(s + pad.hw < a || s - pad.hw > b, `${pad.id} is at a junction`);
  }
});

test('a body of a car\'s width goes from the lane into every bay and out again, over no step of more than 0.26 m', () => {
  for (const pad of PLACES) {
    const [path, r] = pad.lot.kind === 'garage' ? [throughGarage(pad), 1.5] : pad.lot.kind === 'hide' ? [intoHide(pad), 1.25] : [throughHideout(pad), 1.7];
    const { hit, step } = sweep(pad, path, r);
    assert.equal(hit, null, `something stands in the way of ${hit}`);
    assert.ok(step < 0.26, `${pad.id}: a step of ${step.toFixed(2)} m`);
    const f = lotFrame(pad);
    assert.ok(path.some(([x, z]) => bayAt(g.lots, ...toWorld(f, x, z))?.pad === pad), `${pad.id}: the way never enters the bay`);
  }
});

test('a flood of 1 m steps by a body 1.1 m wide joins every bay to its road', () => {
  for (const pad of PLACES) {
    const f = lotFrame(pad);
    const b = BAYS[pad.lot.model];
    const q = pad.road.path.sample(pad.s);
    const seen = new Set();
    const stack = [[Math.round(q.x), Math.round(q.z)]];
    let found = false;
    while (stack.length && !found) {
      const [x, z] = stack.pop();
      const k = `${x},${z}`;
      if (seen.has(k) || Math.hypot(x - pad.cx, z - pad.cz) > 60) continue;
      seen.add(k);
      if (solid.probe(x, z, 0.55, g.at(x, z, pad.h + 1).h)) continue;
      // The middle of a hideout is its island: the car stops beside it.
      const [mx, mz] = pad.lot.kind === 'hideout' ? toWorld(f, -12.5, -4) : toWorld(f, b.x, b.z);
      if (Math.hypot(x - mx, z - mz) < 1.5) found = true;
      stack.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
    }
    assert.ok(found, `no way into ${pad.id}`);
  }
});

test('a car takes every garage at 60 km/h without touching a thing', () => {
  for (const pad of GARAGES) {
    const end = drive(pad, throughGarage(pad), 60 / 3.6, false);
    assert.equal(end.hit, 0, `${pad.id}: hit at ${end.hit.toFixed(1)} m/s`);
    assert.equal(bayAt(g.lots, end.x, end.z), null, `${pad.id}: still inside`);
  }
});

test('a car drives in at the left door of every hideout, round the island and out at the right one', () => {
  for (const pad of HIDEOUTS) {
    const end = drive(pad, throughHideout(pad), 6, true);
    assert.equal(end.hit, 0, `${pad.id}: hit at ${end.hit.toFixed(1)} m/s`);
    assert.equal(bayAt(g.lots, end.x, end.z), null, `${pad.id}: still inside`);
  }
});

test('a car leaves the road at 50 km/h and stands in every hiding spot unhurt', () => {
  for (const pad of HIDES) {
    const end = drive(pad, intoHide(pad), 50 / 3.6, true);
    // The floor of a spot climbs with its road and may lean the car on a wall; nothing under 2.4 m/s does harm.
    assert.ok(end.hit < 1, `${pad.id}: hit at ${end.hit.toFixed(1)} m/s`);
    assert.equal(bayAt(g.lots, end.x, end.z)?.kind, 'hide', `${pad.id}: stopped at ${end.x.toFixed(1)}, ${end.z.toFixed(1)}, outside`);
  }
});

test('a car in a hiding spot is seen from the road through the mouth only, and not from above', () => {
  const blocked = (x, z, y) => solid.solidAt(x, z, y);
  for (const pad of HIDES) {
    const b = BAYS[pad.lot.model];
    const f = lotFrame(pad);
    const [cx, cz] = toWorld(f, b.x, b.z);
    const car = { x: cx, y: pad.h, z: cz };
    const out = f.yaw + b.out;
    let seen = 0;
    let looked = 0;
    for (let u = -140; u <= 140; u += 4) {
      for (const d of [-0.75, -0.25, 0.25, 0.75]) {
        if (pad.s + u < 0 || pad.s + u > pad.road.path.length) continue;
        const q = pad.road.path.sample(pad.s + u);
        const at = { x: q.x + q.tz * d * pad.road.hw, y: pad.road.heightAt(pad.s + u), z: q.z - q.tx * d * pad.road.hw };
        const away = Math.atan2(at.x - cx, at.z - cz) - out;
        const angle = Math.abs(Math.atan2(Math.sin(away), Math.cos(away)));
        if (angle < 0.7) continue;
        looked++;
        if (clearLine(at, car, blocked)) seen++;
      }
    }
    assert.ok(looked > 50 && seen / looked < 0.04, `${pad.id}: seen from ${seen} of ${looked} places`);
    assert.ok(blocked(cx, cz, pad.h + 4) && blocked(cx, cz, pad.h + 7), `${pad.id}: nothing over the car`);
  }
});

test('the bays keep the rain out, and bayAt tells them apart', () => {
  const cover = coverAt(g, lotRoofs(g.lots, models));
  for (const pad of PLACES) {
    const b = BAYS[pad.lot.model];
    const [x, z] = toWorld(lotFrame(pad), b.x, b.z);
    assert.ok(cover(x, z) > pad.h + 3 && cover(x, z) !== NONE, `it rains in ${pad.id}`);
    assert.equal(bayAt(g.lots, x, z).kind, pad.lot.kind);
    const [rx, rz] = toWorld(lotFrame(pad), b.x, laneZ(pad));
    assert.equal(bayAt(g.lots, rx, rz), null, `${pad.id}: the road counts as inside`);
  }
  assert.equal(bayAt(g.lots, g.lots[0].cx, g.lots[0].cz), null, 'the police have no bay to hide in');
});

test('no tree or house stands between a garage or a hideout and a driver up to 120 m away on either side, 60 m for a pit', () => {
  const houses = new Colliders([], w.buildings.filter((b) => b.kind !== 'parking').map((b) => ({ x: b.x, z: b.z, hx: b.w / 2, hz: b.d / 2, yaw: b.yaw, y0: b.y, y1: b.y + b.h })));
  const cell = (/** @type {number} */ x, /** @type {number} */ z) => `${Math.floor(x / 3)},${Math.floor(z / 3)}`;
  const trees = new Set(w.trees.map((t) => cell(t.x, t.z)));
  const hidden = [];
  for (const pad of [...GARAGES, ...PITS, ...HIDEOUTS]) {
    const f = lotFrame(pad);
    const front = pad.lot.kind === 'hideout' ? [17, 7] : pad.lot.model === 'garage' ? [10, 10.5] : [8.5, 4.6];
    const way = Math.sign(Math.cos(f.yaw) * pad.ux - Math.sin(f.yaw) * pad.uz);
    for (let u = -120; u <= 120; u += 20) {
      const s = pad.s + way * u;
      if (Math.abs(u) < 40 || (pad.lot.slope && Math.abs(u) > 60) || s < 0 || s > pad.road.path.length) continue;
      const q = pad.road.path.sample(s);
      const [x1, z1] = toWorld(f, Math.sign(u) * front[0], front[1]);
      const n = Math.ceil(Math.hypot(x1 - q.x, z1 - q.z));
      for (let i = 0; i < n; i++) {
        const [x, z] = [q.x + ((x1 - q.x) * i) / n, q.z + ((z1 - q.z) * i) / n];
        if (houses.solidAt(x, z, pad.h + 5) || trees.has(cell(x, z))) hidden.push(`${pad.id}: from ${u} m by a ${trees.has(cell(x, z)) ? 'tree' : 'house'} ${i} m from the road`);
      }
    }
  }
  assert.deepEqual(hidden, []);
});

test('the city, the coast, the farmland, the mountains and the island each have their hiding spots', () => {
  const inside = (p, x, z) => p.reduce((c, [x0, z0], i) => {
    const [x1, z1] = p[(i + 1) % p.length];
    return (z0 > z) !== (z1 > z) && x < ((x1 - x0) * (z - z0)) / (z1 - z0) + x0 ? !c : c;
  }, false);
  const city = HIDES.filter((p) => inside(CITY_HULL, p.cx, p.cz) || ['futo', 'minato'].includes(p.lot.road) || (p.cx < -1480 && p.cz > 1450));
  const island = HIDES.filter((p) => p.cx > 900 && p.cz > 1050 && !/^c2/.test(p.road.id));
  const mountain = HIDES.filter((p) => p.h > 100 || p.lot.road === 'dam');
  assert.ok(city.length >= 9 && island.length >= 11 && mountain.length >= 4, `${city.length} city, ${island.length} island, ${mountain.length} mountain`);
});
