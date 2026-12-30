/**
 * Scripted two-minute Node pursuit benchmark across heats 6 through 10 on Kuroshio Coast.
 * Counts police attacks (by weapon), hits on the player (weapons and rams), and wrecks
 * for 120 seconds at each heat level from 6 to 10.
 *
 *   node tools/pursuit610.mjs
 */

import './kuroshio-hook.mjs';

const { Ground } = await import('../src/world/ground.js');
const { scatterWorld } = await import('../src/world/scatter.js');
const { Colliders } = await import('../src/world/collision.js');
const { lotBays } = await import('../src/world/lots.js');
const { WORLD_HALF } = await import('../src/world/layout.js');
const { TrafficNet } = await import('../src/traffic/net.js');
const { TrafficSim } = await import('../src/traffic/sim.js');
const { isUnit } = await import('../src/traffic/kinds.js');
const { PoliceDirector, SIGHT_RANGE } = await import('../src/police/director.js');
const { StationBoard } = await import('../src/police/stations.js');
const { Dispatcher, createDropPlanner, onDropRoute, straightNext } = await import('../src/police/dispatch.js');
const { Carrier, planDrop } = await import('../src/police/carrier.js');
const { Skyline } = await import('../src/police/heli.js');
const { clearLine } = await import('../src/police/sight.js');
const { planRoadblock } = await import('../src/police/roadblock.js');
const { Arsenal } = await import('../src/weapons/arsenal.js');
const { applyEffects, buildScene } = await import('../src/weapons/bridge.js');
const { CARS } = await import('../src/vehicles/specs.js');
const { weatherLook, FOG_DRY } = await import('../src/render/weather.js');
const { makeRng } = await import('../src/core/rng.js');
const { clamp, wrapAngle } = await import('../src/core/mathx.js');

const DT = 1 / 30;
const DURATION = 120;
const STEPS = Math.round(DURATION / DT);
const WEATHER = 0;
const HEATS = [6, 7, 8, 9, 10];
const PLAYER_SPEC = CARS.find((c) => c.id === 'tsurugi') ?? CARS[0];

/**
 * Picks a closed or long expressway/arterial starting lane on the loaded map.
 * @param {InstanceType<typeof TrafficNet>} net
 */
function pickStartLane(net) {
  return (
    net.lane('c1-f', 1, 1) ||
    net.lane('c2-f', 1, 1) ||
    net.lane('c1-r', 1, 1) ||
    net.lanes.slice().sort((a, b) => b.length - a.length)[0]
  );
}

/**
 * Advances the scripted player along connected lanes at `dist` meters.
 * @param {any} lane @param {number} arc @param {number} dist @param {InstanceType<typeof TrafficNet>} net
 */
function advanceLane(lane, arc, dist, net) {
  let cur = lane;
  let s = arc + dist;
  let guard = 0;
  while (s > cur.length && guard++ < 6) {
    if (cur.closed) {
      s %= cur.length;
      break;
    }
    const next = straightNext(cur, net) || cur.ends[0];
    if (!next || !next.lane) {
      s = cur.length;
      break;
    }
    s = next.toS + (s - cur.length);
    cur = next.lane;
  }
  return { lane: cur, s: clamp(s, 0, cur.length) };
}

/**
 * Runs one 120-second scripted pursuit at `heat`.
 * @param {{ ground: any, net: any, colliders: any, policeLots: any[], skyline: any, heat: number }} ctx
 */
function runHeat({ ground, net, colliders, policeLots, skyline, heat }) {
  const startLane = pickStartLane(net);
  if (!startLane) throw new Error('No traffic lane available');
  const terrain = ground.hf;
  /** @param {number} x @param {number} z @param {number} y */
  const solid = (x, z, y) => colliders.solidAt(x, z, y) || terrain.at(x, z) > y + 0.5;

  const seed = 600 + heat * 17;
  const sim = new TrafficSim(net, { seed, target: 34, rivals: 4, patrols: 2 });
  sim.clear = (a, b) => clearLine(a, { x: b.x, y: b.y ?? a.y, z: b.z }, solid, ground.roads);
  sim.groundAt = (x, z, y) => ground.at(x, z, y + 1).h;
  sim.hitWorld = (x, z, r, y) => {
    const c = colliders.probe(x, z, r, y);
    return c && { nx: c.nx, nz: c.nz, depth: c.depth, px: c.px, pz: c.pz };
  };

  const stations = new StationBoard(policeLots.map((p) => ({
    ref: p.lot.id,
    x: p.cx,
    z: p.cz,
    name: p.lot.sign ?? p.lot.name,
    model: p.lot.model,
    bays: lotBays(p),
  })));
  const rng = makeRng(seed + 101);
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
  const arsenal = new Arsenal({ rand: () => rng.next() });

  let lane = startLane;
  let arc = Math.min(lane.length * 0.2, 1200);
  const q = { x: 0, z: 0, tx: 0, tz: 1, y: 0 };
  net.sample(lane, arc, q);
  const player = {
    x: q.x,
    y: q.y,
    z: q.z,
    yaw: Math.atan2(q.tx, q.tz),
    vx: q.tx * 42,
    vz: q.tz * 42,
    vy: 0,
    yawRate: 0,
    speed: 42,
    hull: 1,
    totaled: false,
    stallTime: 0,
    air: false,
    tires: ['ok', 'ok', 'ok', 'ok'],
  };
  sim.populate(player);
  police.heat.value = heat;

  const fogFar = weatherLook(WEATHER).fogFar;
  const sightRange = SIGHT_RANGE * (fogFar / FOG_DRY.far);
  /** @param {number} x @param {number} z */
  const offOf = (x, z) => wrapAngle(Math.atan2(x - player.x, z - player.z) - player.yaw);

  /** @type {Record<string, number>} */
  const attacks = { emp: 0, mine: 0, shockwave: 0, pulse: 0, chain: 0, jammer: 0, flame: 0, turbo: 0 };
  /** @type {Record<string, number>} */
  const hits = { emp: 0, mine: 0, shockwave: 0, pulse: 0, flame: 0, ram: 0 };
  /** @type {Record<string, number>} */
  const kindsSeen = {};
  let jamSec = 0;
  let flameHull = 0;
  let policeWrecks = 0;
  let selfWrecks = 0;
  let playerWrecks = 0;
  let maxShogun = 0;
  let shogunGunship = false;
  let nearSum = 0;
  let fireCd = 16;
  let flameHitActive = false;
  let nonFinite = 0;
  /** @type {any[]} */
  let blockUnits = [];
  /** @type {any[]} */
  let blockBarriers = [];

  for (let step = 0; step < STEPS; step++) {
    const t = step * DT;
    // Vary speed across 30..50 m/s so interceptors close up and heavy units engage in range.
    const cruise = 39 + 10 * Math.sin(t * 0.21) + 4 * Math.cos(t * 0.53);
    const stalled = player.stallTime > 0;
    if (stalled) player.stallTime = Math.max(0, player.stallTime - DT);
    const targetSpeed = stalled ? Math.max(14, player.speed * Math.exp(-DT * 0.9)) : cruise;
    player.speed += (targetSpeed - player.speed) * Math.min(1, DT * 2.5);

    const moved = advanceLane(lane, arc, player.speed * DT, net);
    lane = moved.lane;
    arc = moved.s;
    net.sample(lane, arc, q);
    player.x = q.x;
    player.y = q.y;
    player.z = q.z;
    player.yaw = Math.atan2(q.tx, q.tz);
    player.vx = q.tx * player.speed;
    player.vz = q.tz * player.speed;

    // Lock heat at the tested level so each 2-minute window measures that exact heat tier.
    police.heat.value = heat;
    sim.update(DT, player, WEATHER);

    const bang = sim.collideWithPlayer(player, PLAYER_SPEC);
    if (bang > 2.5) hits.ram++;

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
        const dropped = sim.spawnDropped(ev.kind, ev);
        if (dropped && !police.active) {
          dropped.pursuit = false;
          dropped.leave = true;
        }
        police.unitSpawned();
        if (dropped && police.active) police.pursuit?.involve();
      }
    }

    const happened = sim.takeEvents();
    policeWrecks += (happened.destroyed || []).length;
    selfWrecks += (happened.selfWrecks || []).length;

    const liveUnits = sim.units().filter((a) => a.mode !== 'wreck');
    let shogunNow = 0;
    let nearNow = 0;
    for (const u of liveUnits) {
      kindsSeen[u.kind.id] = (kindsSeen[u.kind.id] ?? 0) + 1;
      if (u.kind.id === 'police-shogun') shogunNow++;
      if (Math.hypot(u.x - player.x, u.z - player.z) < 150) nearNow++;
      if (!Number.isFinite(u.x) || !Number.isFinite(u.z) || !Number.isFinite(u.speed)) nonFinite++;
    }
    if (shogunNow > maxShogun) maxShogun = shogunNow;
    nearSum += nearNow;

    const units = liveUnits.map((a) => {
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      const clear = d < sightRange && Math.abs(a.y - player.y) < 6 && clearLine(a, player, solid, ground.roads);
      return {
        id: a.id, x: a.x, z: a.z, yaw: a.yaw, d, off: offOf(a.x, a.z), clear,
        kind: a.kind.id, vx: a.vx, vz: a.vz, pursuit: !!a.pursuit, leave: !!a.leave, parked: a.mode === 'parked',
      };
    });

    const orders = police.update(DT, {
      player,
      units,
      limit: lane.limit * 3.6,
      patrols: sim.patrolTarget,
      hitPolice: step === 0 || !police.active ? 3000 : 0,
      wrecked: happened.civilWrecks,
      destroyed: happened.destroyed,
      pickStation: (p) => {
        const st = stations.pick(p);
        return st ? { ref: st.ref, name: st.name } : null;
      },
      planBlock: (level) => {
        const at = net.locate(player.x, player.z, player.yaw, player.y + 0.5);
        return at ? planRoadblock({ lane: at.lane, s: at.s, sample: (l, x, o) => net.sample(l, x, o) }, level, () => rng.next()) : null;
      },
      weather: WEATHER,
      carrierBusy: carrier.state !== 'gone',
    });
    if (orders.shogunGunship) shogunGunship = true;

    for (let i = 0; i < (happened.selfWrecks?.length || 0); i++) police.unitRecycled();
    dispatcher.step(DT, player, orders, { putAway: happened.putAway, recycled: happened.recycled, viewYaw: player.yaw, weather: WEATHER });
    if (orders.airDrop) {
      const ctx = dropPlanner(player);
      const spot = ctx ? planDrop(ctx) : null;
      if (!spot) police.dropSchedule.failed();
      else carrier.order(spot, player, fogFar, orders.airDropLoad);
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
    sim.heat = police.active ? heat : 0;

    if (orders.roadblock) {
      const b = orders.roadblock;
      const kind = heat >= 9 && (b.halfW ?? 0) >= 6.5 ? 'police-apc' : heat >= 6 ? 'police-swat' : 'police-heavy';
      blockUnits = b.units.map((u) => sim.spawnParked(kind, u, b.lane, b.s));
      for (const a of blockUnits) police.pursuit?.involve();
      for (const a of blockBarriers) a.fade = 0;
      blockBarriers = (b.barriers || []).map((spot) => sim.spawnBarrier(spot, b.lane, b.s));
    }
    if (orders.clearRoadblock) {
      for (const a of blockUnits) {
        if (a.mode === 'parked') {
          a.mode = 'drive';
          a.free = true;
          a.pursuit = police.active ? 'chase' : false;
        }
      }
      blockUnits = [];
      for (const a of blockBarriers) a.fade = 0;
      blockBarriers = [];
    }

    // Periodically fire player shockwave when surrounded to generate realistic takedowns and wrecks.
    arsenal.earn(DT * 0.14);
    fireCd -= DT;
    const closePolice = liveUnits.filter((u) => Math.hypot(u.x - player.x, u.z - player.z) < 16).length;
    const fireShock = fireCd <= 0 && closePolice >= 2 && arsenal.bars >= 1;
    if (fireShock) fireCd = 14;

    const scene = buildScene({
      player,
      agents: sim.agents,
      helis: [],
      fire: [false, fireShock, false, false, false],
      heat,
      chase: police.active ? (police.pursuit?.pstate ?? 'pursuit') : 'pursuit',
      chaseTime: t,
      rally: false,
      net,
      clear: (a, b) => clearLine(a, b, solid, ground.roads),
    });
    const res = arsenal.step(DT, scene);
    applyEffects(res.effects, sim, player, []);

    if (res.view.policeJam > 0) jamSec += DT;
    let chainCounted = false;
    let flamedThisStep = false;
    for (const e of res.effects) {
      if (e.by !== 'police') continue;
      if (e.type === 'fx') {
        if (e.kind === 'pulse') attacks.pulse++;
        else if (e.kind === 'shockwave') attacks.shockwave++;
        else if (e.kind === 'mineDrop') attacks.mine++;
        else if (e.kind === 'jammer') attacks.jammer++;
        else if (e.kind === 'flame') attacks.flame++;
        else if (e.kind === 'emp') {
          if (e.chain) {
            if (!chainCounted) {
              attacks.chain++;
              chainCounted = true;
            }
          } else {
            attacks.emp++;
          }
        }
      } else if (e.type === 'turbo' && e.phase === 'burst') {
        attacks.turbo++;
      } else if (e.type === 'playerStall') {
        hits.emp++;
      } else if (e.type === 'playerPush') {
        hits.shockwave++;
      } else if (e.type === 'playerBlast') {
        hits.mine++;
      } else if (e.type === 'playerPulse') {
        hits.pulse++;
      } else if (e.type === 'playerFlame') {
        flameHull += e.hull;
        flamedThisStep = true;
      }
    }
    if (flamedThisStep && !flameHitActive) hits.flame++;
    flameHitActive = flamedThisStep || arsenal.flaming.playerBurn;

    if (player.totaled || player.hull <= 0) {
      playerWrecks++;
      player.hull = 1;
      player.totaled = false;
    }
    if (!Number.isFinite(player.x) || !Number.isFinite(player.z) || !Number.isFinite(player.hull)) nonFinite++;
  }

  const totalAttacks = Object.values(attacks).reduce((a, b) => a + b, 0);
  const weaponHits = hits.emp + hits.mine + hits.shockwave + hits.pulse + hits.flame;
  const totalWrecks = policeWrecks + selfWrecks;
  return {
    heat,
    totalAttacks,
    attacks,
    weaponHits,
    ramHits: hits.ram,
    hits,
    totalWrecks,
    policeWrecks,
    selfWrecks,
    playerWrecks,
    jamSec: +jamSec.toFixed(1),
    flameHull: +flameHull.toFixed(3),
    avgNear: +(nearSum / STEPS).toFixed(1),
    maxShogun,
    shogunGunship,
    kindsSeen: Object.keys(kindsSeen).sort(),
    nonFinite,
  };
}

const tStart = performance.now();
const ground = new Ground();
const scattered = scatterWorld(ground);
const colliders = new Colliders(scattered.circles, scattered.boxes);
const net = new TrafficNet(ground.roads);
const policeLots = ground.lots.filter((p) => p.lot.kind === 'police');
const skyline = new Skyline((x, z) => ground.hf.at(x, z), scattered.buildings, WORLD_HALF);

console.log(`Pursuit bench (heats 6..10, ${DURATION}s each on Kuroshio Coast, dt=${DT.toFixed(4)}s)`);
console.log('heat | atk | wHit | ram | wrk (ply/slf) | plyWrk | near | jamS | atk breakdown');
console.log('-----+-----+------+-----+---------------+--------+------+------+------------------------------------------');

let anyBad = false;
for (const heat of HEATS) {
  const r = runHeat({ ground, net, colliders, policeLots, skyline, heat });
  const brk = Object.entries(r.attacks)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k}:${n}`)
    .join(' ');
  const extra = heat === 10
    ? ` [shogunMax:${r.maxShogun} gunship:${r.shogunGunship ? 'yes' : 'no'}]`
    : heat === 9
      ? ` [flameHull:${r.flameHull}]`
      : '';
  console.log(
    `${String(r.heat).padStart(4)} | ${String(r.totalAttacks).padStart(3)} | ${String(r.weaponHits).padStart(4)} | ${String(r.ramHits).padStart(3)} | ${String(r.totalWrecks).padStart(3)} (${String(r.policeWrecks).padStart(2)}/${String(r.selfWrecks).padStart(3)}) | ${String(r.playerWrecks).padStart(6)} | ${String(r.avgNear).padStart(4)} | ${String(r.jamSec).padStart(4)} | ${brk}${extra}`,
  );
  if (r.nonFinite > 0 || r.maxShogun > 1) anyBad = true;
}

const elapsed = ((performance.now() - tStart) / 1000).toFixed(1);
console.log(`Done in ${elapsed}s.`);
if (anyBad) {
  console.error('FAILED: non-finite values or duplicate SHOGUN detected.');
  process.exit(1);
}
