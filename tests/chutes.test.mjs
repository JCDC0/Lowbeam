import '../tools/kuroshio-hook.mjs';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Ground, PORTAL } = await import('../src/world/ground.js');
const { LANDMARK_MODELS } = await import('../src/world/kuroshio/layout.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { UNIT_BY_ID, canTakeChute } = await import('../src/police/units.js');
const { buildRaceRoute } = await import('../src/race/street-race.js');
const { createVehicleState, placeVehicle, stepVehicle, DT } = await import('../src/vehicles/physics.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { wrapAngle, clamp } = await import('../src/core/mathx.js');

const CHUTE_IDS = ['sc-kiri3', 'sc-kasumi', 'sc-yuki1', 'sc-yuki2', 'sc-kaze2', 'sc-dam1'];
const SNOW_IDS = new Set(['sc-yuki1', 'sc-yuki2']);
const UP_IDS = ['hayate', 'hachi'];
const TABLE = {
  'sc-kiri3': { a: [-2640, 970], b: [-2588, 659] },
  'sc-kasumi': { a: [-2405, -603], b: [-2372, -914] },
  'sc-yuki1': { a: [-2958, -1838], b: [-3020, -2148] },
  'sc-yuki2': { a: [-3049, -2150], b: [-2993, -2453] },
  'sc-kaze2': { a: [959, -2809], b: [1228, -2745] },
  'sc-dam1': { a: [-812, -2129], b: [-788, -1877] },
};

const ground = new Ground();
const net = new TrafficNet(ground.roads);
const allModels = Object.fromEntries(LANDMARK_MODELS.map(({ model }) => [
  model, JSON.parse(readFileSync(new URL(`../assets/models/${model}.json`, import.meta.url), 'utf8')),
]));
const world = scatterWorld(ground, { models: allModels });
const col = new Colliders(world.circles, world.boxes);
const fenceCount = world.fences.stats.steps;
const fenceBoxes = world.boxes.slice(world.boxes.length - fenceCount);
const fenceCol = new Colliders([], fenceBoxes);

const chutes = ground.roads.roads.filter((r) => /** @type {any} */ (r.def).chute && !(/** @type {any} */ (r.def).rampLift));

function nearestOther(road, sAt) {
  const q = road.path.sample(sAt);
  let best = null;
  let bestD = Infinity;
  for (const r of ground.roads.roads) {
    if (r === road || r.def.chute) continue;
    const h = r.path.nearest(q.x, q.z);
    const d = Math.hypot(h.x - q.x, h.z - q.z);
    if (d < bestD) {
      bestD = d;
      best = { road: r, s: h.s, d, x: h.x, z: h.z, h: r.heightAt(h.s) };
    }
  }
  return best;
}

function crossingsOf(chute) {
  const p = chute.path;
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const groups = [];
  let cur = null;
  for (let i = 0; i < p.n; i++) {
    const on = ground.roads.query(p.x[i], p.z[i], hit, 0, chute.priority)
      && hit.road !== chute
      && hit.road.def.cls !== 'ramp'
      && hit.edge <= 0;
    if (on) {
      if (cur && cur.road === hit.road && i - cur.i1 <= Math.ceil(16 / p.step)) {
        cur.i1 = i;
        cur.hs.push(hit.road.heightAt(hit.s));
        cur.rs.push(hit.s);
      } else {
        if (cur) groups.push(cur);
        cur = { road: hit.road, i0: i, i1: i, hs: [hit.road.heightAt(hit.s)], rs: [hit.s] };
      }
    } else if (cur && i - cur.i1 > Math.ceil(16 / p.step)) {
      groups.push(cur);
      cur = null;
    }
  }
  if (cur) groups.push(cur);
  return groups.map((g) => ({
    road: g.road,
    s0: g.i0 * p.step,
    s1: g.i1 * p.step,
    sMid: ((g.i0 + g.i1) * 0.5) * p.step,
    roadS: g.rs[Math.floor(g.rs.length / 2)],
    h: g.hs.reduce((a, b) => a + b, 0) / g.hs.length,
    end: g.i0 <= Math.ceil(10 / p.step) || g.i1 >= p.n - 1 - Math.ceil(10 / p.step),
  }));
}

function pointToSegDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

test('chutes meet grade, flat crossings, jump landings and snow paint rules', () => {
  assert.equal(chutes.length, CHUTE_IDS.length, `expected ${CHUTE_IDS.length} chutes, got ${chutes.length}`);
  const errs = [];
  for (const chute of chutes) {
    const def = /** @type {any} */ (chute.def);
    assert.equal(def.chute, true);
    assert.equal(def.hw, 3.2, `${chute.id} hw`);
    assert.equal(def.maxGrade, 0.24, `${chute.id} maxGrade`);
    assert.equal(chute.surface, 'gravel', `${chute.id} surface`);
    assert.equal(Boolean(def.snow), SNOW_IDS.has(chute.id), `${chute.id} snow flag`);

    const a = nearestOther(chute, 0);
    const b = nearestOther(chute, chute.path.length);
    if (!a || a.d > 12) errs.push(`${chute.id} start off road by ${a?.d?.toFixed(1)} m`);
    if (!b || b.d > 12) errs.push(`${chute.id} end off road by ${b?.d?.toFixed(1)} m`);
    const saves = a && b && a.road === b.road ? Math.abs(b.s - a.s) - chute.path.length : 0;

    const tbl = TABLE[chute.id];
    const startOff = Math.hypot(chute.path.x[0] - tbl.a[0], chute.path.z[0] - tbl.a[1]);
    const endOff = Math.hypot(chute.path.x[chute.path.n - 1] - tbl.b[0], chute.path.z[chute.path.n - 1] - tbl.b[1]);
    let maxMidOff = 0;
    for (let i = 0; i < chute.path.n; i++) {
      maxMidOff = Math.max(maxMidOff, pointToSegDist(chute.path.x[i], chute.path.z[i], tbl.a[0], tbl.a[1], tbl.b[0], tbl.b[1]));
    }

    const xs = crossingsOf(chute);
    const midXs = xs.filter((x) => !x.end);
    const xInfo = midXs.map((x) => `${x.road.id}[${x.s0.toFixed(0)}..${x.s1.toFixed(0)}@${x.h.toFixed(1)}m]`).join(',');
    for (const x of midXs) {
      const hMid = chute.heightAt(x.sMid);
      if (Math.abs(hMid - x.h) > 0.5) errs.push(`${chute.id} crossing ${x.road.id}@s=${x.sMid.toFixed(0)} dh=${(hMid - x.h).toFixed(2)}`);
      const f0 = Math.max(0, x.s0 - 12);
      const f1 = Math.min(chute.path.length, x.s1 + 12);
      let flatWorst = 0;
      for (let s = f0; s < f1 - 2; s += 2) {
        flatWorst = Math.max(flatWorst, Math.abs(chute.grade(s, s + 2)));
      }
      if (flatWorst > 0.01) errs.push(`${chute.id} flat at s=${x.sMid.toFixed(0)} grade ${(flatWorst * 100).toFixed(2)}%`);
    }

    const bumpSpans = (chute.def.bumps || []).map((bm) => {
      const bh = chute.path.nearest(bm.at[0], bm.at[1]);
      return { bm, s: bh.s, half: bm.half };
    });
    assert.equal(bumpSpans.length, 1, `${chute.id} expected 1 jump`);
    for (const bs of bumpSpans) {
      if (Math.abs(bs.bm.height - 1.5) > 0.15) errs.push(`${chute.id} jump height ${bs.bm.height}`);
      if (bs.s <= 60 || bs.s >= chute.path.length - 60) errs.push(`${chute.id} jump too close to end s=${bs.s.toFixed(0)}`);
      const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
      let clearLand = 0;
      for (const dir of [1, -1]) {
        let clear = 0;
        for (let ds = 2; ds <= 36; ds += 2) {
          const at = bs.s + dir * ds;
          if (at < 0 || at > chute.path.length) break;
          const q = chute.path.sample(at);
          if (ground.roads.query(q.x, q.z, hit, 0, chute.priority) && hit.road !== chute && hit.edge <= 0) break;
          clear = ds;
        }
        clearLand = Math.min(clearLand === 0 ? clear : clearLand, clear);
        if (clear < bs.half + 10) errs.push(`${chute.id} jump dir=${dir} only ${clear} m clear`);
      }
    }

    let maxG = 0;
    let maxGS = 0;
    for (let s = 0; s < chute.path.length - 4; s += 2) {
      if (bumpSpans.some((bs) => Math.abs(s + 2 - bs.s) < bs.half + 4)) continue;
      const gr = Math.abs(chute.grade(s, s + 4));
      if (gr > maxG) {
        maxG = gr;
        maxGS = s;
      }
    }
    if (maxG > 0.242) errs.push(`${chute.id} maxGrade ${(maxG * 100).toFixed(2)}% > 24% @s=${maxGS}`);

    const ha = a ? a.h : 0;
    const hb = b ? b.h : 0;
    console.log(
      `${chute.id}: len=${chute.path.length.toFixed(1)}m, maxG=${(maxG * 100).toFixed(2)}% @s=${maxGS}, `
      + `saves=${saves.toFixed(0)}m, midCross=${midXs.length}(${xInfo}), `
      + `endOff=(${startOff.toFixed(0)},${endOff.toFixed(0)})m maxLineOff=${maxMidOff.toFixed(0)}m, `
      + `from=${a?.road.id}@${a?.s.toFixed(0)}[${a?.x.toFixed(1)},${a?.z.toFixed(1)}] h=${ha.toFixed(1)} -> `
      + `to=${b?.road.id}@${b?.s.toFixed(0)}[${b?.x.toFixed(1)},${b?.z.toFixed(1)}] h=${hb.toFixed(1)}`,
    );
  }
  assert.equal(errs.length, 0, errs.join('; '));
});

test('chutes are clear of lots, pits, breakers, lay-bys, tunnel mouths, fences and guard rails', () => {
  const errs = [];
  for (const chute of chutes) {
    const p = chute.path;
    for (let i = 0; i < p.n; i++) {
      const x = p.x[i];
      const z = p.z[i];
      const y = chute.h[i];
      for (const pad of ground.flats) {
        if (pad.road === chute) continue;
        const dx = x - pad.cx;
        const dz = z - pad.cz;
        const u = Math.abs(dx * pad.ux + dz * pad.uz);
        const v = Math.abs(dx * pad.vx + dz * pad.vz);
        if (u < pad.hw + chute.hw + 1 && v < pad.hd + chute.hw + 1 && Math.abs(y - pad.h) < 12) {
          errs.push(`${chute.id}@s=${(i * p.step).toFixed(0)} overlaps ${pad.id}`);
          break;
        }
      }
      for (const pt of ground.portals) {
        const d = Math.hypot(x - pt.x, z - pt.z);
        if (d < PORTAL.clear) errs.push(`${chute.id}@s=${(i * p.step).toFixed(0)} within ${d.toFixed(1)} m of portal ${pt.road.id}`);
      }
      if (fenceCol.probe(x, z, 1.0, y)) {
        errs.push(`${chute.id}@s=${(i * p.step).toFixed(0)} blocked by perimeter fence`);
        break;
      }
    }

    const xs = crossingsOf(chute).filter((x) => !x.end);
    for (const x of xs) {
      const q = p.sample(x.sMid);
      if (col.probe(q.x, q.z, 1.0, x.h + 0.3)) {
        errs.push(`${chute.id} crossing ${x.road.id}@s=${x.sMid.toFixed(0)} blocked by collider`);
      }
      const roadQ = x.road.path.sample(x.roadS);
      for (const side of [1, -1]) {
        const rx = q.x + roadQ.tz * side * 0;
        const rz = q.z - roadQ.tx * side * 0;
        const dEdge = x.road.hw + 0.9;
        const cx = roadQ.x + roadQ.tz * side * dEdge;
        const cz = roadQ.z - roadQ.tx * side * dEdge;
        if (col.probe(cx, cz, 1.0, x.h + 0.3)) {
          errs.push(`${chute.id} crossing edge ${side} at ${x.road.id}@s=${x.roadS.toFixed(0)} blocked near (${rx.toFixed(0)},${rz.toFixed(0)})`);
        }
      }
    }
  }
  assert.equal(errs.length, 0, errs.slice(0, 12).join('; '));
});

function driveChute(chute, spec, down) {
  const p = chute.path;
  const h0 = chute.heightAt(0);
  const h1 = chute.heightAt(p.length);
  const forward = down ? h1 < h0 : h1 >= h0;
  const dir = forward ? 1 : -1;
  const sStart = forward ? 14 : p.length - 14;
  const sGoal = forward ? p.length - 14 : 14;
  const st = p.sample(sStart);
  const yaw = Math.atan2(st.tx * dir, st.tz * dir);
  const s = createVehicleState(spec);
  placeVehicle(s, spec, st.x, st.z, yaw, ground.fn, chute.heightAt(sStart) + 0.5);
  s.vx = st.tx * dir * 4;
  s.vz = st.tz * dir * 4;
  s.speed = 4;

  const maxSpeed = down ? 22 : 34;
  const latMu = 0.38;
  const decel = down ? 2.8 : 4.5;
  let maxD = 0;
  let time = 0;
  let reached = false;
  let lastS = sStart;
  const maxSteps = 120 * 110;
  for (let k = 0; k < maxSteps; k++) {
    const near = p.nearest(s.x, s.z);
    lastS = near.s;
    maxD = Math.max(maxD, Math.abs(near.d));
    if (forward ? near.s >= sGoal : near.s <= sGoal) {
      reached = true;
      break;
    }
    let bendCap = maxSpeed;
    for (let d = 0; d <= 60; d += 4) {
      const s1 = clamp(near.s + dir * d, 0, p.length);
      const s2 = clamp(near.s + dir * (d + 8), 0, p.length);
      if (Math.abs(s2 - s1) < 2) continue;
      const q1 = p.sample(s1);
      const q2 = p.sample(s2);
      const turn = Math.abs(wrapAngle(Math.atan2(q2.tx, q2.tz) - Math.atan2(q1.tx, q1.tz)));
      if (turn < 0.04) continue;
      const r = Math.abs(s2 - s1) / turn;
      const vBend = Math.max(4.0, Math.sqrt(latMu * 9.81 * r));
      const vAllow = Math.sqrt(vBend * vBend + 2 * decel * Math.max(0, d - 3));
      if (vAllow < bendCap) bendCap = vAllow;
    }
    const lookDist = clamp(s.speed * 0.45, 5, 12);
    const tgt = p.sample(clamp(near.s + dir * lookDist, 0, p.length));
    const wantYaw = Math.atan2(tgt.x - s.x, tgt.z - s.z);
    const err = wrapAngle(wantYaw - s.yaw);
    const steer = clamp(-err * 2.8, -1, 1);
    const brake = s.speed > bendCap + 0.8 ? clamp((s.speed - bendCap) * 0.45, 0.25, 1) : 0;
    const throttle = s.speed < bendCap - 0.3 && brake === 0 ? 1 : 0;
    stepVehicle(s, spec, { throttle, brake, steer, handbrake: 0 }, ground.fn, DT);
    col.resolve(s, spec);
    time += DT;
    if (s.totaled || s.blown) break;
    if (Math.abs(near.d) > 6.5) break;
  }
  return { reached, time, maxD, lastS, totaled: s.totaled, blown: s.blown };
}

test('every chute drives down with all eight cars and up with Hayate and Hachi without a wreck', () => {
  const errs = [];
  const summary = [];
  for (const chute of chutes) {
    const downTimes = [];
    for (const spec of CARS) {
      const res = driveChute(chute, spec, true);
      downTimes.push(`${spec.id}:${res.time.toFixed(1)}s`);
      if (!res.reached || res.totaled || res.blown || res.maxD > 6.5) {
        errs.push(`${chute.id} down ${spec.id} failed (reached=${res.reached}, t=${res.time.toFixed(1)}, maxD=${res.maxD.toFixed(1)}, s=${res.lastS.toFixed(0)}/${chute.path.length.toFixed(0)}, totaled=${res.totaled}, blown=${res.blown})`);
      }
    }
    const upTimes = [];
    for (const id of UP_IDS) {
      const spec = CARS.find((c) => c.id === id);
      const res = driveChute(chute, spec, false);
      upTimes.push(`${id}:${res.time.toFixed(1)}s`);
      if (!res.reached || res.totaled || res.blown || res.maxD > 6.5) {
        errs.push(`${chute.id} up ${id} failed (reached=${res.reached}, t=${res.time.toFixed(1)}, maxD=${res.maxD.toFixed(1)}, s=${res.lastS.toFixed(0)}/${chute.path.length.toFixed(0)}, totaled=${res.totaled}, blown=${res.blown})`);
      }
    }
    summary.push(`${chute.id} down=[${downTimes.join(', ')}] up=[${upTimes.join(', ')}]`);
  }
  console.log(summary.join('\n'));
  assert.equal(errs.length, 0, errs.join('; '));
});

test('only ramming units and interceptor follow over chutes; civilians and racers never use one', () => {
  assert.equal(canTakeChute(UNIT_BY_ID.get('police')), false);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-fast')), false);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-heavy')), true);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-muscle')), true);
  assert.equal(canTakeChute(UNIT_BY_ID.get('police-int')), true);

  for (const lane of net.lanes) {
    for (const link of [...lane.mids, ...lane.ends]) {
      if (link.lane.road.def.chute && !lane.road.def.chute) {
        assert.equal(link.weight, 0, `link ${lane.id} -> ${link.lane.id} must have weight 0`);
      }
    }
  }

  for (const chute of chutes) {
    const a = nearestOther(chute, 0);
    const b = nearestOther(chute, chute.path.length);
    const startCandidates = (net.byRoad.get(a.road.id) || []).map((l) => ({ lane: l, s: Math.max(0, net.laneS(l, a.s) - 40) }));
    const goalCandidates = (net.byRoad.get(b.road.id) || []).map((l) => ({ lane: l, s: Math.min(l.length, net.laneS(l, b.s) + 40) }));
    const st = startCandidates.find((cand) => {
      const w0 = net.route(cand.lane, cand.s, goalCandidates, { maxCost: 4000, uturn: 45, chutes: false });
      const w1 = net.route(cand.lane, cand.s, goalCandidates, { maxCost: 4000, uturn: 45, chutes: true });
      return w0 && w1 && w1.cost < w0.cost - 100;
    }) || startCandidates[0];
    const without = net.route(st.lane, st.s, goalCandidates, { maxCost: 4000, uturn: 45, chutes: false });
    const withChute = net.route(st.lane, st.s, goalCandidates, { maxCost: 4000, uturn: 45, chutes: true });
    assert.ok(without && withChute, `${chute.id} should be routable both ways`);
    assert.ok(withChute.cost < without.cost - 100, `${chute.id} route with chute (${withChute.cost.toFixed(0)}) should beat road (${without.cost.toFixed(0)})`);

    const midChute = net.lane(chute.id, 1, 0);
    const sim = new TrafficSim(net, { seed: 9, target: 0, rivals: 0, patrols: 0 });
    const qMid = net.sample(midChute, midChute.length * 0.5, { x: 0, z: 0, tx: 0, tz: 1, y: 0 });
    const player = { x: qMid.x, y: qMid.y, z: qMid.z, speed: 0, yaw: 0 };
    sim.playerHistory.push({ t: 0, ...player, vx: 0, vz: 0 });
    for (const [kindId, expectChute] of [['police', false], ['police-fast', false], ['police-heavy', true], ['police-muscle', true], ['police-int', true]]) {
      const a0 = sim.spawnUnitOn(kindId, { lane: st.lane, s: st.s, speed: 12 });
      a0.pursuit = 'chase';
      sim.planRoute(a0, [{ lane: midChute, s: midChute.length * 0.5 }]);
      const picked = a0.plan?.lane || a0.end?.lane;
      const tookChute = Boolean(picked?.road.def.chute);
      if (expectChute) {
        const direct = net.route(st.lane, st.s, [{ lane: midChute, s: midChute.length * 0.5 }], { maxCost: 2000, uturn: 45, chutes: true });
        assert.ok(direct, `${chute.id} ${kindId} should have route into chute`);
        const firstLink = direct.first && 'link' in direct.first ? direct.first.link : null;
        assert.equal(Boolean(firstLink?.lane.road.def.chute || (direct.cost < 800)), true, `${chute.id} ${kindId} should route via chute (cost=${direct.cost.toFixed(0)})`);
      } else {
        assert.equal(tookChute, false, `${chute.id} ${kindId} must not plan onto chute`);
      }
      a0.x = qMid.x + 10;
      a0.z = qMid.z;
      a0.y = qMid.y;
      a0.free = false;
      sim.stepPursuit(a0, 1 / 30, player, [{ lane: midChute, s: midChute.length * 0.5 }]);
      assert.equal(Boolean(a0.free), expectChute, `${chute.id} ${kindId} free-chase on chute mismatch`);
    }

    let civOnChute = 0;
    for (let i = 0; i < 60; i++) {
      const c = sim.spawn(player, 20, 400);
      if (c && c.lane.road.def.chute) civOnChute++;
    }
    assert.equal(civOnChute, 0, `${chute.id} spawned civilians on chute`);

    for (const l of net.byRoad.get(a.road.id) || []) {
      const r = buildRaceRoute(net, l, Math.max(0, net.laneS(l, a.s) - 200), 2200, () => 0.1);
      if (r) assert.equal(r.legs.some((leg) => leg.lane.road.def.chute), false, `${chute.id} racer route used chute`);
    }
  }
});
