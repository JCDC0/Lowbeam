import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fuelWarning, Heli, HELI, HELI_PARTS, HUNTER_PARTS, Skyline } from '../src/police/heli.js';
import { AIR_STRIP, AirStrips } from '../src/police/air-strip.js';
import { HUNTER, pickMineLane } from '../src/police/hunter.js';
import { CARRIER, Carrier, planRunningDrop } from '../src/police/carrier.js';
import { Arsenal, HELI_MINE, POLICE_WEAPONS } from '../src/weapons/arsenal.js';
import { RoadNetwork } from '../src/world/roads.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim, LAND_DIP, LAND_TIME } from '../src/traffic/sim.js';
import { wrapAngle } from '../src/core/mathx.js';

const PAD = { x: 0, y: 13, z: 0, yaw: 0 };
const DT = 1 / 30;

function makeRoad(id, lanes = 4, hw = 6.4, oneway = false, length = 12000) {
  const roads = new RoadNetwork([{
    id,
    name: id,
    cls: oneway ? 'expressway' : 'arterial',
    surface: 'asphalt',
    hw,
    lanes,
    oneway,
    priority: 1,
    limit: 100,
    points: [[0, 0], [0, length]],
  }]);
  const net = new TrafficNet(roads);
  const road = {
    locate: (x, z, yaw, y, reach) => net.locate(x, z, yaw, y, reach),
    sample: (l, s, out) => net.sample(l, s, out),
    next: () => null,
    siblings: (l) => (net.byRoad.get(l.road.id) || []).filter((sib) => sib.dir === l.dir),
  };
  return { roads, net, road };
}

function flatWorld(target, road = null, extra = {}) {
  const skyline = extra.skyline || new Skyline(() => 0, [], 2000);
  return {
    target,
    skyline,
    groundAt: extra.groundAt || (() => 0),
    covered: extra.covered || (() => false),
    solid: extra.solid,
    heat: extra.heat ?? 3,
    road,
    mineLanes: extra.mineLanes || new Map(),
  };
}

function makeMovingCar(net, laneId, speed, s0 = 100) {
  const lane = net.lane(laneId, 1, 0);
  let s = s0;
  const q = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
  net.sample(lane, s, q);
  return {
    x: q.x,
    y: q.y,
    z: q.z,
    vx: q.tx * speed,
    vz: q.tz * speed,
    yaw: Math.atan2(q.tx, q.tz),
    speed,
    get s() { return s; },
    move(dt) {
      s = Math.min(lane.length - 5, s + speed * dt);
      net.sample(lane, s, q);
      this.x = q.x;
      this.y = q.y;
      this.z = q.z;
      this.vx = q.tx * speed;
      this.vz = q.tz * speed;
      this.yaw = Math.atan2(q.tx, q.tz);
    },
  };
}

test('over 60 s at player speeds 0, 15, 40 and 70 m/s neither spotter nor hunter drops below 16 m/s after 3 s', () => {
  assert.equal(HELI.maxSpeed, 100);
  assert.equal(HELI.accel, 16);
  assert.equal(HELI.yawRate, 1.6);
  assert.deepEqual(Object.keys(HELI_PARTS).filter((k) => !(k in HUNTER_PARTS)), []);

  for (const role of ['spotter', 'hunter']) {
    for (const speed of [0, 15, 40, 70]) {
      const { net, road } = makeRoad('r', 4, 6.4, false, 10000);
      const target = makeMovingCar(net, 'r', speed, 1000);
      const w = flatWorld(target, road, { heat: 5 });
      const h = new Heli({ x: target.x - 20, y: 26, z: target.z - 25, yaw: 0 }, { slot: role === 'hunter' ? 0 : 1, sky: true, role });
      h.launch();
      h.vx = 0;
      h.vz = Math.max(20, speed);
      h.fuel = 1000;

      let minSpeed = Infinity;
      for (let t = 0; t < 60; t += DT) {
        target.move(DT);
        h.update(DT, w);
        if (t >= 3 && h.state === 'chase') {
          const sp = Math.hypot(h.vx, h.vz);
          minSpeed = Math.min(minSpeed, sp);
        }
      }
      assert.ok(minSpeed >= 16 - 1e-6, `${role} at player ${speed} m/s fell to ${minSpeed.toFixed(2)} m/s`);
    }
  }
});

test('spotter weaves at speed and orbits a stopped player at 38 m and 20 m/s', () => {
  const { net, road } = makeRoad('r', 4, 6.4, false, 8000);
  const still = makeMovingCar(net, 'r', 0, 1000);
  const h = new Heli({ x: still.x + 38, y: 55, z: still.z, yaw: 0 }, { slot: 1, sky: true, role: 'spotter' });
  h.launch();
  h.fuel = 1000;
  const w = flatWorld(still, road);
  for (let t = 0; t < 8; t += DT) h.update(DT, w);
  let rMin = Infinity;
  let rMax = 0;
  let vAvg = 0;
  let n = 0;
  for (let t = 0; t < 12; t += DT) {
    h.update(DT, w);
    const r = Math.hypot(h.x - still.x, h.z - still.z);
    rMin = Math.min(rMin, r);
    rMax = Math.max(rMax, r);
    vAvg += Math.hypot(h.vx, h.vz);
    n++;
  }
  vAvg /= n;
  assert.ok(rMin > 30 && rMax < 46, `orbit radius ${rMin.toFixed(1)}..${rMax.toFixed(1)} m`);
  assert.ok(Math.abs(vAvg - 20) < 3, `orbit speed ${vAvg.toFixed(1)} m/s`);

  const fast = makeMovingCar(net, 'r', 30, 1000);
  const h2 = new Heli({ x: fast.x, y: 55, z: fast.z - 20, yaw: 0 }, { slot: 1, sky: true, role: 'spotter' });
  h2.launch();
  h2.fuel = 1000;
  const w2 = flatWorld(fast, road);
  for (let t = 0; t < 4; t += DT) {
    fast.move(DT);
    h2.update(DT, w2);
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (let t = 0; t < 9.5; t += DT) {
    fast.move(DT);
    h2.update(DT, w2);
    minLat = Math.min(minLat, h2.x - fast.x);
    maxLat = Math.max(maxLat, h2.x - fast.x);
  }
  assert.ok(maxLat - minLat > 18, `spotter weaves across the road (${(maxLat - minLat).toFixed(1)} m)`);
});

test('hunter lays a line within 14 s of arriving, scales mine count by heat, and keeps a free lane', () => {
  for (const [heat, wantCount] of [[3, 5], [4, 6], [5, 7]]) {
    const { net, road } = makeRoad('exp', 3, 5.25, true, 10000);
    const target = makeMovingCar(net, 'exp', 40, 1000);
    const h = new Heli({ x: target.x + 14, y: 15, z: target.z - 26, yaw: 0 }, { slot: 2, sky: true, role: 'hunter' });
    h.launch();
    h.vx = target.vx;
    h.vz = target.vz;
    h.fuel = 1000;
    const mineLanes = new Map();
    const w = flatWorld(target, road, { heat, mineLanes, solid: () => false });

    const phases = new Set();
    const mines = [];
    let runs = 0;
    let firstMineAt = null;
    for (let t = 0; t < 14; t += DT) {
      target.move(DT);
      const evs = h.update(DT, w);
      phases.add(h.phase);
      for (const e of evs) {
        if (e.type === 'hunterRun') runs++;
        if (e.type === 'hunterMine') {
          if (firstMineAt === null) firstMineAt = t + DT;
          mines.push(e);
        }
      }
      if (mines.length === wantCount && h.phase === 'break') break;
    }
    assert.ok(firstMineAt !== null && firstMineAt < 14, `heat ${heat}: first mine at ${firstMineAt} s`);
    assert.equal(runs, 1);
    assert.equal(mines.length, wantCount, `heat ${heat}: laid ${mines.length} mines`);
    assert.ok(phases.has('stalk') && phases.has('pass') && phases.has('run') && phases.has('break'));

    const entry = mineLanes.get('exp:1');
    assert.ok(entry && entry.freeIndex >= 0);
    const freeLane = net.lane('exp', 1, entry.freeIndex);
    const q = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
    for (const m of mines) {
      net.sample(freeLane, m.z, q);
      assert.ok(Math.abs(m.x - q.x) > freeLane.width * 0.5, `mine hit free lane (${m.x.toFixed(2)} vs ${q.x.toFixed(2)})`);
    }
  }

  const { net } = makeRoad('narrow', 2, 3.5, false, 1000);
  const single = net.lane('narrow', 1, 0);
  const map = new Map();
  const sample = (l, s, out) => net.sample(l, s, out);
  const drop1 = pickMineLane([single], single, 100, sample, map, 0, 0);
  const drop2 = pickMineLane([single], single, 110, sample, map, 1, 1);
  assert.equal(Math.sign(drop1.edgeOffset), Math.sign(drop2.edgeOffset), 'free side does not flip within 25 m');
  const clearSideWidth = single.width * 0.5 + Math.abs(drop1.edgeOffset) - 0.45;
  assert.ok(clearSideWidth >= 1.5, `one-lane road leaves ${clearSideWidth.toFixed(2)} m beside mine`);
});

test('hunter circles stopped player at 30 m / 18 m/s / 14 m and drops mines only from over the road', () => {
  const { net, road } = makeRoad('r', 4, 6.4, false, 4000);
  const still = makeMovingCar(net, 'r', 0, 1000);
  const h = new Heli({ x: still.x + 30, y: still.y + 14, z: still.z, yaw: 0 }, { slot: 0, sky: true, role: 'hunter' });
  h.launch();
  h.fuel = 1000;
  const w = flatWorld(still, road, { groundAt: () => still.y, solid: () => false });

  const drops = [];
  let minR = Infinity;
  let maxR = 0;
  let avgH = 0;
  let minH = Infinity;
  let maxH = -Infinity;
  let n = 0;
  for (let t = 0; t < 24; t += DT) {
    const evs = h.update(DT, w);
    for (const e of evs) if (e.type === 'hunterMine') drops.push({ t, e, off: Math.hypot(h.x - e.x, h.z - e.z) });
    if (t >= 2) {
      const r = Math.hypot(h.x - still.x, h.z - still.z);
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
      avgH += h.y;
      minH = Math.min(minH, h.y);
      maxH = Math.max(maxH, h.y);
      n++;
    }
  }
  avgH /= n;
  assert.ok(minR > 22 && maxR < 38, `hunter orbit radius ${minR.toFixed(1)}..${maxR.toFixed(1)} m`);
  assert.ok(Math.abs(avgH - (still.y + HUNTER.orbitH)) < 2, `hunter orbit height avg=${avgH.toFixed(1)} min=${minH.toFixed(1)} max=${maxH.toFixed(1)} targetY=${still.y}`);
  assert.ok(drops.length >= 3 && drops.length <= 9, `${drops.length} mines in 24 s`);
  for (const d of drops) assert.ok(d.off <= HUNTER.under, `a mine came down ${d.off.toFixed(1)} m beside the helicopter`);
});

test('hunter climbs and aborts run when corridor is blocked or EMP-blinded', () => {
  const { net, road } = makeRoad('r', 4, 6.4, false, 8000);
  const target = makeMovingCar(net, 'r', 35, 1000);
  const h = new Heli({ x: target.x + 14, y: 15, z: target.z - 26, yaw: 0 }, { slot: 0, sky: true, role: 'hunter' });
  h.launch();
  h.vx = target.vx;
  h.vz = target.vz;
  h.fuel = 1000;
  let blockNow = false;
  const w = flatWorld(target, road, { solid: () => blockNow, heat: 5 });

  let startedRun = false;
  for (let t = 0; t < 12 && !startedRun; t += DT) {
    target.move(DT);
    h.update(DT, w);
    if (h.phase === 'run') startedRun = true;
  }
  assert.ok(startedRun, 'entered run phase');
  blockNow = true;
  const yBefore = h.y;
  for (let t = 0; t < 0.8; t += DT) {
    target.move(DT);
    h.update(DT, w);
  }
  assert.equal(h.phase, 'break', 'aborted run when corridor blocked');
  assert.ok(h.y > yBefore, `climbed away (${yBefore.toFixed(1)} -> ${h.y.toFixed(1)})`);

  const hEmp = new Heli({ x: target.x + 14, y: 15, z: target.z - 26, yaw: 0 }, { slot: 0, sky: true, role: 'hunter' });
  hEmp.launch();
  hEmp.vx = target.vx;
  hEmp.vz = target.vz;
  hEmp.fuel = 1000;
  const wEmp = flatWorld(target, road, { solid: () => false, heat: 5 });
  startedRun = false;
  for (let t = 0; t < 12 && !startedRun; t += DT) {
    target.move(DT);
    hEmp.update(DT, wEmp);
    if (hEmp.phase === 'run') startedRun = true;
  }
  assert.ok(startedRun);
  hEmp.blindTime = 6;
  let minesDuringBlind = 0;
  for (let t = 0; t < 5.5; t += DT) {
    target.move(DT);
    const evs = hEmp.update(DT, wEmp);
    if (t < 0.1) assert.equal(hEmp.phase, 'break', 'EMP immediately breaks off run');
    minesDuringBlind += evs.filter((e) => e.type === 'hunterMine').length;
  }
  assert.equal(minesDuringBlind, 0, 'lays no mines during 6 s EMP abort');
});

test('30 fps and 144 fps agree within 15 percent on the time of the first mine', () => {
  const firstMineAt = (hz) => {
    const dt = 1 / hz;
    const { net, road } = makeRoad('exp', 3, 5.25, true, 10000);
    const target = makeMovingCar(net, 'exp', 40, 1000);
    const h = new Heli({ x: target.x + 14, y: 15, z: target.z - 26, yaw: 0 }, { slot: 0, sky: true, role: 'hunter' });
    h.launch();
    h.vx = target.vx;
    h.vz = target.vz;
    h.fuel = 1000;
    const w = flatWorld(target, road, { heat: 3, solid: () => false });
    for (let i = 0; i < Math.ceil(15 * hz); i++) {
      target.move(dt);
      const evs = h.update(dt, w);
      if (evs.some((e) => e.type === 'hunterMine')) return (i + 1) * dt;
    }
    return null;
  };
  const t30 = firstMineAt(30);
  const t144 = firstMineAt(144);
  assert.ok(t30 !== null && t144 !== null);
  const rel = Math.abs(t30 - t144) / Math.max(t30, t144);
  assert.ok(rel <= 0.15, `30 fps (${t30.toFixed(3)} s) vs 144 fps (${t144.toFixed(3)} s) diff ${(rel * 100).toFixed(1)}%`);
});

test('Arsenal.addPoliceMine keeps cap 24 separate from front slot, falls, arms, expires and enforces 2.5 s immunity', () => {
  const a = new Arsenal();
  for (let i = 0; i < 26; i++) a.addPoliceMine({ x: i * 10, z: 0, y: 10, from: 0 });
  const baseScene = (playerX = 500, cars = []) => ({
    player: { x: playerX, z: 0, yaw: 0, vx: 0, vz: 30, speed: 30 },
    fire: /** @type {[boolean, boolean, boolean]} */ ([false, false, false]),
    cars,
    helis: [],
    heat: 4,
    chase: 'pursuit',
    chaseTime: 20,
    rally: false,
  });

  const v0 = a.step(0.05, baseScene()).view;
  assert.equal(v0.mines.filter((m) => m.heli).length, HELI_MINE.maxCount);
  assert.equal(v0.mines[0].falling, true);
  assert.equal(v0.mines[0].armed, false);

  const carMineRes = a.step(0.05, baseScene(500, [{
    id: 'f1', x: 500, z: 80, vx: 0, vz: 30, yaw: 0, mass: 1500,
    unit: true, racer: false, kind: 'police', slot: 'front', clear: true,
  }]));
  assert.equal(carMineRes.view.mines.filter((m) => !m.heli).length, 1, 'front-slot cap untouched by heli mines');
  assert.equal(POLICE_WEAPONS.mine.maxCount, 2);

  a.reset();
  a.addPoliceMine({ x: 0, z: 0, y: 9, from: 0 });
  a.addPoliceMine({ x: 0, z: 0, y: 9, from: 0 });
  const preLand = a.step(0.5, baseScene(0, [{
    id: 'cop', x: 0, z: 0, vx: 0, vz: 0, yaw: 0, mass: 1500,
    unit: true, racer: false, kind: 'police', slot: null, clear: true,
  }]));
  assert.equal(preLand.effects.length, 0, 'does not hit while falling or hit police');

  const preArm = a.step(0.35, baseScene(0));
  assert.equal(preArm.effects.length, 0, 'does not hit before 0.35 s after landing');

  const hit1 = a.step(0.1, baseScene(0));
  assert.ok(hit1.effects.some((e) => e.type === 'playerBlast' && e.hull === 0.018 && e.by === 'police'));
  assert.equal(hit1.effects.filter((e) => e.type === 'playerSlow').length, 0);
  assert.ok(hit1.effects.some((e) => e.type === 'fx' && e.kind === 'mine' && e.heli));
  assert.equal(hit1.effects.filter((e) => e.type === 'slow').length, 0, 'never hits traffic/police');

  const safe = a.step(2.0, baseScene(0));
  assert.equal(safe.effects.filter((e) => e.type === 'playerBlast').length, 0, 'safe for 2.5 s after hit');

  const hit2 = a.step(0.6, baseScene(0));
  assert.ok(hit2.effects.some((e) => e.type === 'playerBlast' && e.hull === 0.018), 'second mine hits after 2.5 s');

  a.reset();
  a.addPoliceMine({ x: 100, z: 0, y: 9, from: 0 });
  assert.equal(a.step(11.4, baseScene(500)).view.mines.length, 1);
  assert.equal(a.step(0.25, baseScene(500)).view.mines.length, 0, 'expires 11 s after landing');
});

test('running drop overtakes, lets two cars go into two lanes 45 to 110 m ahead facing player way, and they land rolling', () => {
  const { net, road } = makeRoad('exp', 3, 5.25, true, 12000);
  const sim = new TrafficSim(net, { seed: 9, target: 0, rivals: 0, patrols: 0 });
  for (const speed of [35, 60]) {
    const player = makeMovingCar(net, 'exp', speed, 500);
    const lane = net.lane('exp', 1, 0);
    const ctx = {
      lane,
      s: player.s,
      speed,
      sample: (l, s, out) => net.sample(l, s, out),
      next: () => null,
      siblings: road.siblings,
      covered: () => false,
      skyline: new Skyline(() => 0, [], 15000),
      bad: () => false,
      blocked: () => false,
      runningClear: () => true,
    };
    const spot = planRunningDrop(ctx);
    assert.ok(spot && spot.mode === 'running');
    const c = new Carrier();
    c.order(spot, player, 420, ['police-int', 'police-int'], { skyline: ctx.skyline });
    let dropped = null;
    const lanes = new Set();
    for (let t = 0; t < 20 && lanes.size < 2; t += DT) {
      player.move(DT);
      const evs = c.update(DT, { player, fogFar: 420, skyline: ctx.skyline, road, runningClear: () => true });
      assert.ok(c.speed <= CARRIER.runningMaxSpeed + 0.01);
      for (const e of evs) if (e.type === 'dropped') {
        dropped = e;
        lanes.add(e.lane);
        const q = net.sample(e.lane, e.s, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
        assert.ok(Math.hypot(q.x - e.x, q.z - e.z) < 0.3, 'lands in the middle of its lane');
      }
    }
    assert.equal(lanes.size, 2, 'each its own lane');
    assert.ok(dropped, `running drop finished at ${speed} m/s`);
    const ahead = (dropped.x - player.x) * Math.sin(player.yaw) + (dropped.z - player.z) * Math.cos(player.yaw);
    assert.ok(ahead >= 45 && ahead <= 110, `dropped ${ahead.toFixed(1)} m ahead`);
    assert.ok(Math.abs(dropped.speed - speed * 0.92) < 0.01, `drop speed ${dropped.speed.toFixed(2)}`);
    assert.ok(Math.abs(wrapAngle(dropped.yaw - player.yaw)) < 0.05, 'faces the same way as player');

    const a = sim.spawnDropped(dropped.kind, dropped);
    assert.ok(a && Math.abs(a.speed - dropped.speed) < 1e-6);
    const z0 = a.z;
    let minDip = 0;
    for (let t = 0; t < LAND_TIME; t += DT) {
      sim.update(DT, player, 0);
      minDip = Math.min(minDip, a.landY || 0);
    }
    assert.ok(Math.abs(minDip + LAND_DIP) < 0.03, `keeps 0.12 m landing bounce (${minDip.toFixed(3)})`);
    assert.ok(a.z > z0 + dropped.speed * (LAND_TIME - 0.08), 'keeps moving during bounce');
  }
});

test('ahead drop never has carrier under 10 m/s before releasing', () => {
  const { net } = makeRoad('r', 4, 6.4, false, 4000);
  const lane = net.lane('r', 1, 0);
  const q = net.sample(lane, 400, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  const spot = { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(-q.tx, -q.tz), lane, s: 400, dist: 350, tx: q.tx, tz: q.tz };
  const player = { x: q.x, y: q.y, z: 50, speed: 15 };
  const c = new Carrier();
  c.order(spot, player, 420, ['police', 'police', 'police', 'police']);
  let minSpeed = Infinity;
  let dropped = false;
  const skyline = new Skyline(() => 0, [], 2000);
  for (let t = 0; t < 35 && !dropped; t += DT) {
    player.z += player.speed * DT;
    const evs = c.update(DT, { player, fogFar: 420, skyline });
    minSpeed = Math.min(minSpeed, c.speed);
    if (evs.some((e) => e.type === 'dropped')) dropped = true;
  }
  assert.ok(dropped, 'ahead drop released');
  assert.ok(minSpeed >= 10, `carrier dropped to ${minSpeed.toFixed(2)} m/s`);
});

test('a run lays its mines under the helicopter, also when it cannot keep up, and never where none is', () => {
  for (const slow of [1, 0.55]) {
    const { net, road } = makeRoad('exp', 3, 5.25, true, 12000);
    const target = makeMovingCar(net, 'exp', 52, 1000);
    const h = new Heli({ x: target.x + 14, y: 15, z: target.z - 26, yaw: 0 }, { slot: 2, sky: true, role: 'hunter' });
    h.launch();
    h.vx = target.vx;
    h.vz = target.vz;
    h.fuel = 1000;
    const w = flatWorld(target, road, { heat: 5, solid: () => false });
    let n = 0;
    for (let t = 0; t < 40; t += DT) {
      target.move(DT);
      const [x, z] = [h.x, h.z];
      const evs = h.update(DT, w);
      // Something holds it back: wind, a hit, a bend it cannot fly.
      if (h.phase === 'run') {
        h.x = x + (h.x - x) * slow;
        h.z = z + (h.z - z) * slow;
      }
      for (const e of evs) {
        if (e.type === 'hunterMine') {
          n++;
          assert.ok(Math.hypot(e.x - h.x, e.z - h.z) < HUNTER.under + 8, `a mine ${Math.hypot(e.x - h.x, e.z - h.z).toFixed(1)} m from the helicopter`);
          assert.ok(h.y - e.y <= HUNTER.over + 1);
        }
        if (e.type === 'hunterStrip') {
          n++;
          const across = Math.abs((h.x - e.strip.x) * e.strip.nx + (h.z - e.strip.z) * e.strip.nz);
          assert.ok(across < 12, 'the strip is under it');
          assert.ok(e.strip.len < 3 * 5.25 * 2 - 3, `a lane stays free beside ${e.strip.len.toFixed(1)} m of strip`);
        }
      }
    }
    if (slow === 1) assert.ok(n > 3, `it laid ${n}`);
  }
});

test('a strip from the air falls, catches the player once at its own height, and is gone after its time', () => {
  const strips = new AirStrips();
  strips.drop({ x: 0, y: 5, z: 0, nx: 1, nz: 0, len: 6, yaw: 0 }, { x: 1, y: 14, z: -3 });
  assert.equal(strips.step(0.3, { x: 0, y: 5, z: 0 }), null, 'still in the air');
  assert.equal(strips.step(0.4, { x: 0, y: -1, z: 0 }), null, 'under the bridge');
  assert.ok(strips.step(0.1, { x: 1, y: 5, z: 0 }));
  assert.equal(strips.step(0.1, { x: 1, y: 5, z: 0 }), null, 'once');
  strips.step(AIR_STRIP.life + 1, { x: 90, y: 5, z: 0 });
  assert.equal(strips.list.length, 0);
});

test('the fuel sign comes before a helicopter retires and goes when it is off, not while it refuels at home', () => {
  assert.equal(fuelWarning([{ fuel: HELI.fuelBreak + HELI.fuelEarly + 1, refueling: false }]), null);
  assert.equal(fuelWarning([{ fuel: HELI.fuelBreak + 1, refueling: false }]), 'low');
  assert.equal(fuelWarning([{ fuel: 10, refueling: true, awayFor: 1 }]), 'leaving');
  assert.equal(fuelWarning([{ fuel: 10, refueling: true, awayFor: HELI.fuelSign + 1 }]), null);
});

test('from heat 4 the leading hunter opens with a strip that leaves a lane, its wingman with mines', () => {
  const first = (slot, heat) => {
    const { net, road } = makeRoad('exp', 3, 5.25, true, 12000);
    const target = makeMovingCar(net, 'exp', 40, 1000);
    const h = new Heli({ x: target.x + 14, y: 15, z: target.z - 26, yaw: 0 }, { slot, sky: true, role: 'hunter' });
    h.launch();
    Object.assign(h, { vx: target.vx, vz: target.vz, fuel: 1000 });
    const w = flatWorld(target, road, { heat, solid: () => false });
    for (let t = 0; t < 25; t += DT) {
      target.move(DT);
      const e = h.update(DT, w).find((x) => x.type === 'hunterMine' || x.type === 'hunterStrip');
      if (e) return e;
    }
    return null;
  };
  assert.equal(first(0, 4)?.type, 'hunterStrip');
  assert.equal(first(2, 4)?.type, 'hunterMine');
  assert.equal(first(0, 3)?.type, 'hunterMine');
});
