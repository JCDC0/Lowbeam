/**
 * Police pursuit pressure bench. Runs in Node with the real `Ground`, `TrafficNet`, `Colliders`,
 * `TrafficSim`, `PoliceDirector`, `StationBoard` and `Dispatcher` against a lane-following player
 * at a constant speed (no physics, never stopped by a hit).
 *
 *   node tools/chasebench.mjs
 */

import { Ground } from '../src/world/ground.js';
import { scatterWorld } from '../src/world/scatter.js';
import { Colliders } from '../src/world/collision.js';
import { lotBays } from '../src/world/lots.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim } from '../src/traffic/sim.js';
import { isUnit } from '../src/traffic/kinds.js';
import { PoliceDirector, SIGHT_RANGE, inSight } from '../src/police/director.js';
import { StationBoard } from '../src/police/stations.js';
import { Dispatcher, createDropPlanner, onDropRoute } from '../src/police/dispatch.js';
import { Carrier, planDrop } from '../src/police/carrier.js';
import { Skyline } from '../src/police/heli.js';
import { WORLD_HALF } from '../src/world/layout.js';
import { clearLine } from '../src/police/sight.js';
import { planRoadblock } from '../src/police/roadblock.js';
import { weatherLook, FOG_DRY } from '../src/render/weather.js';
import { makeRng } from '../src/core/rng.js';
import { wrapAngle } from '../src/core/mathx.js';

const DT = 1 / 30;
const DURATION = 60;
const STEPS = Math.round(DURATION / DT);
const WEATHER = 0;

const ROUTES = [
  { id: 'c1-r', speed: 50, index: 1 },
  { id: 'c1-f', speed: 33, index: 1 },
  { id: 'sotokan', speed: 25, index: 0 },
  { id: 'tani', speed: 25, index: 0 },
];
const HEATS = [3, 5];
const SEEDS = [1, 2, 3];

/**
 * Percentile of a sorted numeric array.
 * @param {number[]} sorted
 * @param {number} p
 */
function pct(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[i];
}

/**
 * Runs one 60 s pursuit on a route, heat and seed.
 * @param {{ ground: Ground, net: TrafficNet, colliders: Colliders, policeLots: any[], skyline: Skyline, route: { id: string, speed: number, index: number }, heat: number, seed: number }} opts
 */
function runCase({ ground, net, colliders, policeLots, skyline, route, heat, seed }) {
  const lane = net.lane(route.id, 1, route.index);
  if (!lane) throw new Error(`Missing lane for route ${route.id}`);
  const terrain = ground.hf;
  /** @param {number} x @param {number} z @param {number} y */
  const solid = (x, z, y) => colliders.solidAt(x, z, y) || terrain.at(x, z) > y + 0.5;

  const sim = new TrafficSim(net, { seed, target: 38, rivals: 5, patrols: 2 });
  sim.clear = (a, b) => clearLine(a, { x: b.x, y: b.y ?? a.y, z: b.z }, solid);
  sim.groundAt = (x, z, y) => ground.at(x, z, y + 1).h;
  sim.hitWorld = (x, z, r, y) => {
    const c = colliders.probe(x, z, r, y);
    return c && { nx: c.nx, nz: c.nz, depth: c.depth, px: c.px, pz: c.pz };
  };

  const stations = new StationBoard(policeLots.map((p) => ({
    ref: p.lot.id, x: p.cx, z: p.cz, name: p.lot.sign ?? p.lot.name, model: p.lot.model, bays: lotBays(p),
  })));
  const rng = makeRng(seed + 100);
  const police = new PoliceDirector({ rand: () => rng.next() });
  const dispatcher = new Dispatcher({ police, stations, traffic: sim });
  const deck = { road: null, s: 0, d: 0, h: 0, edge: 0, lift: 0 };
  const dropPlanner = createDropPlanner({
    ground,
    net,
    traffic: sim,
    police,
    skyline,
    covered: (x, z, y) => ground.roads.query(x, z, deck, 0, -Infinity, Infinity) && (deck.lift || 0) > 2 && deck.h > y + 2.5,
  });
  const carrier = new Carrier();

  let arc = ((seed - 1) * lane.length) / SEEDS.length;
  const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  net.sample(lane, arc, q);
  const player = {
    x: q.x, y: q.y, z: q.z,
    yaw: Math.atan2(q.tx, q.tz),
    speed: route.speed,
    vx: q.tx * route.speed,
    vz: q.tz * route.speed,
  };
  sim.populate(player);

  police.heat.value = heat;
  const fogFar = weatherLook(WEATHER).fogFar;
  const sightRange = SIGHT_RANGE * (fogFar / FOG_DRY.far);
  /** @param {number} x @param {number} z */
  const offOf = (x, z) => wrapAngle(Math.atan2(x - player.x, z - player.z) - player.yaw);

  let first50 = Infinity;
  let sum50 = 0;
  let sum150 = 0;
  let timeWith50 = 0;
  let sumScene = 0;
  let seenSpawns = 0;
  let totalSpawns = 0;
  let escaped = false;
  /** @type {Record<string, number>} */
  const modes = { station: 0, behind: 0, side: 0, oncoming: 0, ahead: 0, other: 0 };
  let sumFree50 = 0;
  let sumFree150 = 0;
  let sumLine150 = 0;
  let sumRecycled = 0;
  let sumLost = 0;
  let sumDestroyed = 0;
  let sumSelfWrecks = 0;
  let sumWallDestroyed = 0;
  let sumDrops = 0;
  let sumBendTicks = 0;
  let sumBendSlow = 0;
  /** @type {number[]} */
  const simTimes = [];
  /** @type {any[]} */
  let blockUnits = [];
  /** @type {any[]} */
  let blockBarriers = [];

  for (let step = 0; step < STEPS; step++) {
    const t = step * DT;
    arc += route.speed * DT;
    if (lane.closed) arc %= lane.length;
    else arc = Math.min(lane.length, arc);
    net.sample(lane, arc, q);
    player.x = q.x;
    player.y = q.y;
    player.z = q.z;
    player.yaw = Math.atan2(q.tx, q.tz);
    player.vx = q.tx * route.speed;
    player.vz = q.tz * route.speed;

    const t0 = performance.now();
    sim.update(DT, player, WEATHER);
    simTimes.push(performance.now() - t0);

    const carrierEvents = carrier.update(DT, {
      player,
      fogFar,
      skyline,
      onRoute: (spot) => onDropRoute(spot, player, net),
      replan: () => {
        const ctx = dropPlanner(player);
        return ctx ? planDrop(ctx) : null;
      },
    });
    for (const ev of carrierEvents) {
      if (ev.type === 'dropped') {
        const dropped = sim.spawnDropped(ev.kind, { ...ev, lane: carrier.spot?.lane, s: carrier.spot?.s });
        if (dropped && !police.active) {
          dropped.pursuit = false;
          dropped.leave = true;
        }
        police.unitSpawned();
        if (dropped && police.active) police.pursuit?.involve();
        sumDrops++;
      }
    }

    const happened = sim.takeEvents();
    const units = sim.units().filter((a) => a.mode !== 'wreck').map((a) => {
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      const clear = d < sightRange && Math.abs(a.y - player.y) < 6 && clearLine(a, player, solid);
      return { id: a.id, x: a.x, z: a.z, yaw: a.yaw, d, off: offOf(a.x, a.z), clear, kind: a.kind.id, vx: a.vx, vz: a.vz, pursuit: !!a.pursuit, leave: !!a.leave, parked: a.mode === 'parked' };
    });

    const orders = police.update(DT, {
      player,
      units,
      limit: lane.limit * 3.6,
      patrols: sim.patrolTarget,
      hitPolice: step === 0 ? 3000 : 0,
      wrecked: happened.civilWrecks,
      destroyed: happened.destroyed,
      pickStation: (p) => {
        const st = stations.pick(p);
        return st ? { ref: st.ref, name: st.name } : null;
      },
      planBlock: (level) => {
        const at = net.locate(player.x, player.z, player.yaw, player.y + 0.5);
        return at ? planRoadblock({ lane: at.lane, s: at.s, sample: (l, x, o) => net.sample(l, x, o) }, level) : null;
      },
      weather: WEATHER,
      carrierBusy: carrier.state !== 'gone',
    });

    if (orders.events.some((e) => e.type === 'escaped')) escaped = true;

    const beforeIds = new Set(sim.agents.filter((a) => isUnit(a.kind)).map((a) => a.id));
    sumRecycled += happened.recycled || 0;
    sumLost += happened.lost || 0;
    sumDestroyed += (happened.destroyed || []).length;
    sumSelfWrecks += (happened.selfWrecks || []).length;
    sumWallDestroyed += happened.wallDestroyed || 0;
    sumBendTicks += happened.bendTicks || 0;
    sumBendSlow += happened.bendSlow || 0;
    for (let i = 0; i < (happened.selfWrecks?.length || 0); i++) police.unitRecycled();
    dispatcher.step(DT, player, orders, { putAway: happened.putAway, recycled: happened.recycled, viewYaw: player.yaw, weather: WEATHER });
    if (orders.airDrop) {
      const ctx = dropPlanner(player);
      const spot = ctx ? planDrop(ctx) : null;
      if (!spot) police.dropSchedule.failed();
      else carrier.order(spot, player, fogFar, orders.airDropKind || 'police');
    }
    for (const a of sim.agents) {
      if (!isUnit(a.kind) || beforeIds.has(a.id)) continue;
      totalSpawns++;
      const m = dispatcher.lastMode || 'other';
      modes[m] = (modes[m] || 0) + 1;
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      const off = offOf(a.x, a.z);
      const clear = d < fogFar && Math.abs(a.y - player.y) < 6 && clearLine(a, player, solid);
      if (inSight(d, off, clear, fogFar)) seenSpawns++;
    }

    if (orders.release) {
      sim.command(false, { keep: sim.patrolTarget, unpark: true });
      blockUnits = [];
      for (const a of blockBarriers) a.fade = 0;
      blockBarriers = [];
      if (carrier.state === 'inbound') carrier.enterOutbound(skyline);
    }
    for (const a of sim.units()) {
      if (!a.leave || a.home || a.mode === 'wreck') continue;
      a.home = stations.homeFor(a.x, a.z);
    }
    sim.search = orders.search;
    if (police.active) sim.command(orders.chase === 'search' ? 'search' : 'chase', { keep: orders.keep, recruit: orders.recruit });
    sim.heat = police.active ? police.level : 0;

    if (orders.roadblock) {
      const b = orders.roadblock;
      const kind = police.level >= 5 ? 'police-heavy' : 'police';
      blockUnits = b.units.map((u) => sim.spawnParked(kind, u, b.lane, b.s));
      for (const a of blockUnits) police.pursuit?.involve();
      for (const a of blockBarriers) a.fade = 0;
      blockBarriers = (b.barriers || []).map((spot) => sim.spawnBarrier(spot, b.lane, b.s));
    }
    if (orders.clearRoadblock) {
      for (const a of blockUnits) if (a.mode === 'parked') {
        a.mode = 'drive';
        a.free = true;
        a.pursuit = police.active ? 'chase' : false;
        if (!police.active) a.leave = true;
      }
      blockUnits = [];
      for (const a of blockBarriers) a.fade = 0;
      blockBarriers = [];
    }
    blockBarriers = blockBarriers.filter((b) => sim.agents.includes(b));

    let n50 = 0;
    let n150 = 0;
    let onScene = 0;
    for (const a of sim.agents) {
      if (!isUnit(a.kind) || a.mode === 'wreck') continue;
      onScene++;
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      if (d <= 50) {
        n50++;
        if (a.free) sumFree50++;
      }
      if (d <= 150) {
        n150++;
        if (a.free) sumFree150++;
        else sumLine150++;
      }
    }
    if (n50 > 0 && first50 === Infinity) first50 = t;
    if (n50 > 0) timeWith50++;
    sum50 += n50;
    sum150 += n150;
    sumScene += onScene;
  }

  return {
    first50,
    avg50: sum50 / STEPS,
    avg150: sum150 / STEPS,
    share50: (timeWith50 / STEPS) * 100,
    avgScene: sumScene / STEPS,
    seenSpawns,
    totalSpawns,
    escaped,
    modes,
    free50: sumFree50 / STEPS,
    free150: sumFree150 / STEPS,
    line150: sumLine150 / STEPS,
    recycled: sumRecycled,
    lost: sumLost,
    destroyed: sumDestroyed,
    selfWrecks: sumSelfWrecks,
    wallDestroyed: sumWallDestroyed,
    drops: sumDrops,
    bendTicks: sumBendTicks,
    bendSlow: sumBendSlow,
    simTimes,
  };
}

const tBuild = performance.now();
const ground = new Ground();
const net = new TrafficNet(ground.roads);
const scatter = scatterWorld(ground);
const colliders = new Colliders(scatter.circles, scatter.boxes);
const policeLots = ground.lots.filter((p) => p.lot.kind === 'police');
const skyline = new Skyline((x, z) => ground.hf.at(x, z), scatter.buildings, WORLD_HALF);
const buildMs = performance.now() - tBuild;

console.log(`Built world in ${(buildMs / 1000).toFixed(2)} s | ${DURATION} s per run | seeds ${SEEDS.join(',')} | dt ${(DT * 1000).toFixed(1)} ms`);
console.log('route    speed  heat  first50   avg50   avg150  time50   scene  seen/sp  wall  esc  drop/m  simP50ms  simP99ms');
console.log('-------  -----  ----  -------  ------  -------  ------  ------  -------  ----  ---  ------  --------  --------');

const tRuns = performance.now();
for (const route of ROUTES.filter((r) => ground.roads.byId.has(r.id))) {
  for (const heat of HEATS) {
    const runs = SEEDS.map((seed) => runCase({ ground, net, colliders, policeLots, skyline, route, heat, seed }));
    const hitFirst = runs.filter((r) => Number.isFinite(r.first50));
    const firstStr = hitFirst.length
      ? `${(hitFirst.reduce((a, r) => a + r.first50, 0) / hitFirst.length).toFixed(1)}s${hitFirst.length < SEEDS.length ? `(${hitFirst.length}/${SEEDS.length})` : ''}`
      : 'never';
    const avg50 = runs.reduce((a, r) => a + r.avg50, 0) / runs.length;
    const avg150 = runs.reduce((a, r) => a + r.avg150, 0) / runs.length;
    const share50 = runs.reduce((a, r) => a + r.share50, 0) / runs.length;
    const avgScene = runs.reduce((a, r) => a + r.avgScene, 0) / runs.length;
    const seen = runs.reduce((a, r) => a + r.seenSpawns, 0);
    const total = runs.reduce((a, r) => a + r.totalSpawns, 0);
    const esc = runs.filter((r) => r.escaped).length;
    const allTimes = runs.flatMap((r) => r.simTimes).sort((a, b) => a - b);
    const p50 = pct(allTimes, 0.5);
    const p99 = pct(allTimes, 0.99);
    const mSum = { station: 0, behind: 0, side: 0, oncoming: 0, ahead: 0, other: 0 };
    for (const r of runs) for (const k of Object.keys(mSum)) mSum[k] += r.modes[k] || 0;
    const free150 = runs.reduce((a, r) => a + r.free150, 0) / runs.length;
    const line150 = runs.reduce((a, r) => a + r.line150, 0) / runs.length;
    const rec = runs.reduce((a, r) => a + r.recycled, 0);
    const lost = runs.reduce((a, r) => a + r.lost, 0);
    const dest = runs.reduce((a, r) => a + r.destroyed, 0);
    const self = runs.reduce((a, r) => a + r.selfWrecks, 0);
    const wall = runs.reduce((a, r) => a + r.wallDestroyed, 0);
    const dropsPerMin = runs.reduce((a, r) => a + r.drops / (DURATION / 60), 0) / runs.length;
    const bendTicks = runs.reduce((a, r) => a + r.bendTicks, 0);
    const bendSlow = runs.reduce((a, r) => a + r.bendSlow, 0);
    const bendPct = bendTicks ? (bendSlow / bendTicks) * 100 : 0;
    console.log(
      `${route.id.padEnd(7)}  ${String(route.speed).padStart(3)}ms  ${String(heat).padStart(4)}  ${firstStr.padStart(7)}  `
      + `${avg50.toFixed(2).padStart(6)}  ${avg150.toFixed(2).padStart(7)}  ${(share50.toFixed(1) + '%').padStart(6)}  `
      + `${avgScene.toFixed(2).padStart(6)}  ${`${seen}/${total}`.padStart(7)}  ${String(wall).padStart(4)}  ${String(esc).padStart(3)}  `
      + `${dropsPerMin.toFixed(2).padStart(6)}  ${p50.toFixed(3).padStart(8)}  ${p99.toFixed(3).padStart(8)}`
    );
    console.log(`         modes st=${mSum.station} beh=${mSum.behind} side=${mSum.side} onc=${mSum.oncoming} ahd=${mSum.ahead} | rec=${rec} lost=${lost} dest=${dest} self=${self} | bend=${bendPct.toFixed(1)}% | 150m free=${free150.toFixed(2)} lane=${line150.toFixed(2)}`);
  }
}
console.log(`Total bench time: ${((performance.now() - tRuns) / 1000).toFixed(2)} s`);
