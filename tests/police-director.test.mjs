import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASSIGNED_BY_HEAT, backupInterval, PoliceDirector, REPORT_TIME, RESUPPLY_TIME, unitSees, BUST_RANGE } from '../src/police/director.js';
import { Heat, HEAT_MAX, HEAT_STEP, heatColor } from '../src/police/heat.js';
import { roster, UNIT_BY_ID } from '../src/police/units.js';
import { loadFor } from '../src/police/carrier.js';

const DT = 1 / 30;

/**
 * A fake world for scripted chases: the player drives along +z, units stand where the story puts
 * them. `units` are { x, z, yaw, kind, clear }; distances are measured each frame.
 */
function world(player, units, extra = {}) {
  return {
    player,
    units: units.map((u, i) => ({ id: i + 1, yaw: 0, clear: true, kind: 'police', ...u, d: Math.hypot(u.x - player.x, u.z - player.z) })),
    patrols: 2,
    money: 1e6,
    ...extra,
  };
}

/** Runs `seconds` of frames, building the world each frame from `make(t)`; returns every order. */
function run(dir, seconds, make) {
  const all = [];
  for (let t = 0; t < seconds; t += DT) all.push(dir.update(DT, make(t)));
  return all;
}

const events = (orders, type) => orders.flatMap((o) => o.events).filter((e) => e.type === type);

/** A unit parked beside the road and a player passing it at `kmh`. */
function speedPast(dir, kmh = 170) {
  const v = kmh / 3.6;
  return run(dir, 3, (t) => world({ x: 0, z: -20 + v * t * 0.2, speed: v }, [{ x: 8, z: 0, yaw: Math.PI }]));
}

test('speeding past a unit starts a pursuit, and the units are sent to chase', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const orders = speedPast(dir);
  assert.equal(events(orders, 'start').length, 1, 'one pursuit starts');
  assert.ok(dir.active);
  assert.equal(dir.level, 1, 'at heat 1');
  const last = orders[orders.length - 1];
  assert.equal(last.chase, 'chase');
  assert.ok(last.view && last.view.state === 'pursuit', 'the HUD shows the pursuit');
});

test('a car within the limit passes a unit without a pursuit', () => {
  const dir = new PoliceDirector();
  const orders = speedPast(dir, 90);
  assert.equal(events(orders, 'start').length, 0);
  assert.equal(dir.active, false);
});

test('a unit behind a building sees nothing; a patrol sees all round, a search only ahead', () => {
  const dir = new PoliceDirector();
  const v = 170 / 3.6;
  const orders = run(dir, 3, () => world({ x: 0, z: 10, speed: v }, [{ x: 8, z: 0, clear: false }]));
  assert.equal(events(orders, 'start').length, 0, 'no line, no notice');
  const away = { id: 1, x: 0, z: 0, yaw: Math.PI, d: 40, clear: true };
  assert.ok(unitSees(away, { x: 0, z: 40 }, 'patrol'), 'a patrol notices a car 40 m behind it');
  assert.equal(unitSees(away, { x: 0, z: 40 }, 'search'), false, 'a searching unit facing away does not');
  assert.ok(unitSees({ ...away, yaw: 0 }, { x: 0, z: 40 }, 'search'), 'but facing the player it does');
  assert.equal(unitSees({ ...away, d: 80 }, { x: 0, z: 80 }, 'patrol'), false, 'a patrol only notices up close');
  assert.ok(unitSees({ ...away, d: 120 }, { x: 0, z: 120 }, 'chase'), 'once chasing it sees all round to 150 m');
});

test('out of sight the pursuit goes evading, cooldown, escaped; the bounty is paid and the units go home', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  speedPast(dir);
  assert.ok(dir.active);
  // The player gets away: the only unit is 500 m back with no line.
  const orders = run(dir, 90, () => world({ x: 0, z: 1000, speed: 40 }, [{ x: 0, z: 500, clear: false }]));
  const states = new Set(orders.map((o) => o.view?.state).filter(Boolean));
  assert.ok(states.has('evading'), 'evading first');
  assert.ok(states.has('cooldown'), 'then cooldown');
  assert.ok(states.has('escaped'), 'then escaped');
  const escaped = events(orders, 'escaped')[0];
  assert.ok(escaped && escaped.bounty > 0, 'the escape carries the bounty');
  const paid = orders.reduce((a, o) => a + o.money, 0);
  assert.equal(paid, escaped.bounty, 'and the bounty is paid once');
  const end = orders.find((o) => o.report);
  assert.ok(end.release, 'the units are released');
  assert.equal(end.heli, false, 'the helicopter goes home');
  const search = orders.find((o) => o.chase === 'search');
  assert.ok(search && search.search, 'in cooldown the units search the last known position');
  assert.equal(orders[orders.length - 1].view, null, `the report goes away after ${REPORT_TIME} s`);
  assert.equal(dir.pursuit, null, 'and there is no pursuit');
});

test('a second pursuit starts after the first, at the heat the first left', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  speedPast(dir);
  // Run long enough to reach heat 2 in sight, then escape.
  run(dir, HEAT_STEP + 2, (t) => world({ x: 0, z: 40 * t, speed: 40 }, [{ x: 0, z: 40 * t - 30 }]));
  assert.equal(dir.level, 2);
  run(dir, 90, () => world({ x: 0, z: 9000, speed: 40 }, [{ x: 0, z: 8000, clear: false }]));
  assert.equal(dir.pursuit, null, 'the first one is over');
  const held = dir.level;
  const orders = speedPast(dir);
  assert.equal(events(orders, 'start').length, 1, 'a second pursuit starts');
  assert.equal(events(orders, 'start')[0].heat, Math.max(1, held), 'at the heat the police still hold');
});

test('one toll trap at 180 km/h is a warning that fades; a second soon after is a pursuit', () => {
  const dir = new PoliceDirector();
  const quiet = (seconds) => run(dir, seconds, () => world({ x: 0, z: 0, speed: 30 }, []));
  dir.update(DT, world({ x: 0, z: 0, speed: 50 }, [], { toll: 180 }));
  assert.equal(dir.active, false, 'one trap is not a pursuit');
  assert.ok(dir.heat.attention > 0, 'but the police have noticed');
  quiet(40);
  assert.equal(dir.heat.attention, 0, 'and forget it after the quiet time');
  dir.update(DT, world({ x: 0, z: 0, speed: 50 }, [], { toll: 180 }));
  quiet(3);
  dir.update(DT, world({ x: 0, z: 0, speed: 50 }, [], { toll: 185 }));
  assert.ok(dir.active, 'two traps in a row start a pursuit');
  const slow = new PoliceDirector();
  slow.update(DT, world({ x: 0, z: 0, speed: 40 }, [], { toll: 140 }));
  assert.equal(slow.heat.attention, 0, 'a legal pass is nothing');
});

test('a duel nobody sees adds no heat; one a unit watches starts a pursuit', () => {
  const unseen = new PoliceDirector();
  run(unseen, 10, (t) => world({ x: 0, z: 50 * t, speed: 50 }, [{ x: 0, z: -400, clear: false }], { duel: true }));
  assert.equal(unseen.heat.attention, 0);
  assert.equal(unseen.active, false);
  const seen = new PoliceDirector();
  run(seen, 3, () => world({ x: 0, z: 30, speed: 25 }, [{ x: 4, z: 0 }], { duel: true }));
  assert.ok(seen.active, 'a race in front of a unit is a pursuit');
});

test('stopping beside a unit for five seconds is a bust: the fine is taken and the heat wiped', () => {
  const dir = new PoliceDirector();
  speedPast(dir);
  const early = run(dir, 4, () => world({ x: 0, z: 0, speed: 0 }, [{ x: BUST_RANGE / 2, z: 0 }], { money: 20000 }));
  assert.equal(events(early, 'busted').length, 0, '4 s stopped is no bust');
  const rest = run(dir, 1.5, () => world({ x: 0, z: 0, speed: 0 }, [{ x: BUST_RANGE / 2, z: 0 }], { money: 20000 }));
  const bust = events(rest, 'busted')[0];
  assert.ok(bust, 'busted');
  assert.equal(bust.fine, 10000, 'the fine at heat 1 is ten thousand');
  assert.equal(rest.reduce((a, o) => a + o.money, 0), -10000, 'the player pays the flat fine');
  assert.equal(dir.level, 0, 'the heat is wiped');
  const far = new PoliceDirector();
  speedPast(far);
  const o2 = run(far, 5.5, () => world({ x: 0, z: 0, speed: 0 }, [{ x: 60, z: 0 }]));
  assert.equal(events(o2, 'busted').length, 0, 'a unit watching from 60 m cannot cuff a stopped car');
});

test('backup arrives one car at a time, from the roster for the heat', () => {
  const dir = new PoliceDirector();
  speedPast(dir);
  const units = [{ x: 0, z: -30 }];
  const sent = [];
  for (let t = 0; t < 10; t += DT) {
    const o = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units));
    for (const k of o.spawn) {
      sent.push(k);
      units.push({ x: 0, z: -60 - units.length * 10, kind: k });
    }
  }
  assert.equal(units.length, roster(1).length, 'heat 1 fields its roster');
  assert.ok(sent.every((k) => k === 'police'), 'cruisers only at heat 1');
});

test('at heat 4 a roadblock is set out of sight; passing it is dodged, its strip flattens the tires', () => {
  const dir = new PoliceDirector({ rand: () => 0.9 });
  speedPast(dir);
  dir.heat.value = 5.2;
  // A straight road along +z; the planner puts the block 300 m ahead of the player.
  const plan = (p) => (level) => {
    const z = p.z + 300;
    return {
      x: 0, z, y: 0, tx: 0, tz: 1, halfW: 5, s: z, lane: null,
      units: [{ x: -2, z, y: 0, yaw: 0 }, { x: 1.5, z, y: 0, yaw: 0 }],
      gap: { side: 1, half: 1.5 },
    };
  };
  let z = 0;
  const v = 40;
  const orders = [];
  let block = null;
  for (let t = 0; t < 30 && !block; t += DT) {
    z += v * DT;
    const p = { x: 3.5, z, speed: v };
    const o = dir.update(DT, world(p, [{ x: 0, z: z - 20 }], { planBlock: plan(p) }));
    orders.push(o);
    if (o.roadblock) block = o.roadblock;
  }
  assert.ok(block, 'a roadblock goes up');
  assert.ok(block.z - z > 150, 'out of the player\'s sight');
  const strip = dir.spikes;
  assert.ok(strip, 'heat 5 lays a strip');
  // Drive straight through the gap, over the strip.
  for (let t = 0; t < 15; t += DT) {
    z += v * DT;
    orders.push(dir.update(DT, world({ x: strip.x, z, speed: v }, [{ x: 0, z: z - 20 }])));
  }
  assert.equal(events(orders, 'spiked').length, 1, 'the strip got the tires');
  assert.equal(events(orders, 'roadblockDodged').length, 1, 'the roadblock was passed');
  assert.ok(orders.some((o) => o.clearRoadblock), 'and it comes down behind the player');
  assert.equal(dir.pursuit.roadblocks, 1);
  assert.equal(dir.pursuit.spikes, 0, 'a strip that bit is not dodged');
  assert.equal(events(orders, 'spiked')[0].strip, strip, 'the car learns which strip it crossed');
});

test('hitting a police car is an instant pursuit and a ram on the sheet', () => {
  const dir = new PoliceDirector();
  const o = run(dir, 0.5, (t) => world({ x: 0, z: 0, speed: 20 }, [{ x: 3, z: 0 }], { hitPolice: t < DT ? 3000 : 0 }));
  assert.equal(events(o, 'start').length, 1);
  assert.ok(dir.pursuit.infractions.includes('ram'));
  assert.ok(dir.pursuit.cost >= 3000, 'the damage is a cost to the state');
});

test('assigned pool falls as units go out, destroyed units do not come back', () => {
  const dir = new PoliceDirector();
  const oStart = dir.update(DT, world({ x: 0, z: 0, speed: 20 }, [{ x: 3, z: 0 }], { hitPolice: 3000 }));
  assert.ok(dir.active, 'pursuit starts');
  assert.equal(oStart.spawn.length, 2, 'opening pair dispatched at once');
  dir.unitSpawned();
  dir.unitSpawned();
  assert.equal(dir.assigned, 8, 'assigned pool falls from 10 to 8 when the opening pair goes out');

  const units = [{ x: 8, z: 0 }];
  let spawned = false;
  for (let t = 0; t < 1.6; t += DT) {
    const o = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units));
    if (o.spawn.length > 0) {
      spawned = true;
      dir.unitSpawned();
      units.push({ x: 0, z: -60, kind: o.spawn[0] });
    }
  }
  assert.ok(spawned, 'next backup unit went out');
  assert.equal(dir.assigned, 7, 'assigned pool is now 7');

  const oDestroy = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units, { destroyed: ['police'] }));
  assert.equal(dir.assigned, 7, 'destroyed unit does not come back to the pool');
  assert.ok(oDestroy.events.some((e) => e.type === 'destroyed'), 'destroyed event emitted');
});

test('failed spawns leave the pool alone', () => {
  const dir = new PoliceDirector();
  speedPast(dir);
  assert.ok(dir.active, 'pursuit active');
  assert.equal(dir.assigned, 10, 'assigned pool starts at 10');
  const units = [{ x: 0, z: -30 }];
  for (let t = 0; t < 6; t += DT) {
    dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units));
  }
  assert.equal(dir.assigned, 10, 'failed spawns leave assigned pool alone');
});

test('the resupply clock fires once per low point, and the cars come once at 0:00', () => {
  const dir = new PoliceDirector();
  speedPast(dir);
  assert.ok(dir.active);

  dir.assigned = 4;
  const units = [{ x: 0, z: -30 }, { x: 0, z: -50 }];
  const o1 = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units));
  assert.equal(events([o1], 'resupply').length, 1, 'the clock starts at the low point');
  assert.equal(events([o1], 'reinforcements').length, 0, 'and no car comes at once');
  assert.equal(o1.keep, 1, 'one car is held on the player');

  dir.assigned = 4;
  const o2 = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units));
  assert.equal(events([o2], 'resupply').length, 0, 'the clock does not start again while it runs');

  const rest = run(dir, RESUPPLY_TIME, () => world({ x: 0, z: 0, speed: 30 }, units));
  const sent = events(rest, 'reinforcements');
  assert.equal(sent.length, 1, 'at 0:00 the cars are dispatched, once');
  assert.equal(sent[0].count, 3, 'heat 1 gains 25% of 10 = 3 units');
  assert.equal(dir.assigned, 7, 'the pool gained those 3 units (4 + 3 = 7)');
  assert.equal(dir.resupply, 0, 'and the clock is done');
});

test('director pauses backup while evading after 15 s, keeps sending at 5 s, slows interval to 3 s, and forwards evading events', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  speedPast(dir);
  assert.ok(dir.active);
  const unseen = dir.update(DT, world({ x: 0, z: 1000, speed: 40 }, [{ x: 0, z: 500, clear: false }]));
  assert.equal(events([unseen], 'evading').length, 1, 'director passes evading event through');
  dir.opening = 0;
  dir.pursuit.time = 5;
  dir.pursuit.pstate = 'evading';
  dir.backupTimer = 0;
  const early = dir.backup(DT, world({ x: 0, z: 0, speed: 30 }, [{ x: 0, z: -30 }]), 3);
  assert.equal(early.length, 1, 'backup still spawns while evading at 5 s');
  assert.equal(dir.backupTimer, 1.5, 'uses heat interval before 15 s');

  dir.pursuit.time = 20;
  dir.pursuit.pstate = 'evading';
  dir.backupTimer = 0;
  const paused = dir.backup(DT, world({ x: 0, z: 0, speed: 30 }, [{ x: 0, z: -30 }]), 3);
  assert.deepEqual(paused, [], 'no spawn while evading at 20 s');

  dir.pursuit.time = 20;
  dir.pursuit.pstate = 'pursuit';
  dir.backupTimer = 0;
  const late = dir.backup(DT, world({ x: 0, z: 0, speed: 30 }, [{ x: 0, z: -30 }]), 3);
  assert.equal(late.length, 1, 'backup spawns again in pursuit at 20 s');
  assert.equal(dir.backupTimer, 3, 'backup interval slows to 3 s after 15 s');
});

test('start event records the cause for every pursuit trigger', () => {
  const speeding = new PoliceDirector();
  const speedOrders = speedPast(speeding, 184);
  const speedStart = events(speedOrders, 'start')[0];
  assert.equal(speedStart.why, 'speeding');
  assert.equal(speedStart.speed, 184);

  const cam = new PoliceDirector();
  cam.update(DT, world({ x: 0, z: 0, speed: 50 }, [], { toll: 180 }));
  const camOrders = [cam.update(DT, world({ x: 0, z: 0, speed: 50 }, [], { toll: 185 }))];
  assert.equal(events(camOrders, 'start')[0].why, 'camera');

  const racing = new PoliceDirector();
  const raceOrders = run(racing, 3, () => world({ x: 0, z: 30, speed: 25 }, [{ x: 4, z: 0 }], { duel: true }));
  assert.equal(events(raceOrders, 'start')[0].why, 'racing');

  const ram = new PoliceDirector();
  const ramOrders = [ram.update(DT, world({ x: 0, z: 0, speed: 20 }, [{ x: 3, z: 0 }], { hitPolice: 3000 }))];
  assert.equal(events(ramOrders, 'start')[0].why, 'ram');

  const near = new PoliceDirector();
  const nearOrders = [near.update(DT, world({ x: 0, z: 0, speed: 30, vx: 0, vz: 30 }, [{ x: 2.5, z: 0, vx: 0, vz: 0 }], { limit: 200 }))];
  assert.equal(events(nearOrders, 'start')[0].why, 'nearMiss');

  const breaker = new PoliceDirector();
  const breakerOrders = [breaker.update(DT, world({ x: 0, z: 0, speed: 20 }, [{ x: 10, z: 0 }], { hitPolice: 1, hitWhy: 'property' }))];
  assert.equal(events(breakerOrders, 'start')[0].why, 'property');

  const crate = new PoliceDirector();
  const crateOrders = [crate.update(DT, world({ x: 0, z: 0, speed: 20 }, [], { provoke: true, provokeWhy: 'crate' }))];
  assert.equal(events(crateOrders, 'start')[0].why, 'crate');

  const hot = new PoliceDirector();
  const hotOrders = [hot.update(DT, world({ x: 0, z: 0, speed: 20 }, [], { provoke: true, provokeWhy: 'hotCar' }))];
  assert.equal(events(hotOrders, 'start')[0].why, 'hotCar');

  const unknown = new PoliceDirector();
  const unknownOrders = [unknown.update(DT, world({ x: 0, z: 0, speed: 20 }, [], { provoke: true }))];
  assert.equal(events(unknownOrders, 'start')[0].why, '');

  const known = new PoliceDirector();
  known.heat.value = 2;
  known.heat.attention = 0.999;
  known.heat.cause = '';
  const knownOrders = [known.update(DT, world({ x: 0, z: 0, speed: 20 }, [{ x: 10, z: 0 }], { hitCivilian: false }))];
  assert.equal(knownOrders[0].events.length, 0);
  const out = { spawn: [], station: '', chase: 'patrol', search: null, heli: false, helis: 0, airDrop: false, airDropLoad: [], roadblock: null, spikes: null, clearRoadblock: false, release: false, money: 0, report: null, events: [], view: null, detect: { level: 0, watchers: [] }, keep: Infinity, recruit: true };
  known.begin(out, known.heat.cause || (known.heat.value >= 1 ? 'known' : ''));
  assert.equal(out.events[0].why, 'known');
});

test('heat climbs to 10 in one unbroken pursuit, faster from 5 on, and an escape brings it back to 5', () => {
  const h = new Heat();
  h.startPursuit();
  const at = [];
  for (let t = 0; t < 1200; t += 0.5) {
    const was = h.level;
    h.update(0.5, { pursuit: true });
    if (h.level > was) at[h.level] = t;
  }
  assert.equal(h.level, HEAT_MAX);
  assert.ok(at[7] - at[6] < at[4] - at[3]);
  h.update(0.5, { pursuit: false });
  assert.equal(h.level, 5);
  h.startPursuit();
  assert.equal(h.level, 5);
});

test('every heat level is at least as hard as the one below it', () => {
  const worth = (heat) => roster(heat).reduce((n, id) => n + UNIT_BY_ID.get(id).hp, 0);
  for (let l = 2; l <= HEAT_MAX; l++) {
    assert.ok(worth(l) > worth(l - 1), `roster at ${l}`);
    assert.ok(roster(l).length <= 20, 'the frame has to bear them');
    assert.ok(ASSIGNED_BY_HEAT[l] > ASSIGNED_BY_HEAT[l - 1]);
    assert.ok(backupInterval(l) > 0 && backupInterval(l) <= backupInterval(l - 1));
    assert.notEqual(heatColor(l), heatColor(l - 1));
  }
  for (let l = 3; l <= HEAT_MAX; l++) for (let k = 0; k < 4; k++) assert.ok(loadFor(l, k).length >= 2 || loadFor(l, k)[0] === 'police-apc');
});

test('ramming a police car while the card of an escape still shows starts the next pursuit at once; after a bust it does not', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  speedPast(dir);
  const away = () => world({ x: 0, z: 1000, speed: 40 }, [{ x: 0, z: 500, clear: false }]);
  for (let t = 0; t < 90 && dir.pursuit?.pstate !== 'escaped'; t += DT) dir.update(DT, away());
  assert.equal(dir.pursuit.pstate, 'escaped');
  dir.update(DT, away());
  const o = dir.update(DT, world({ x: 0, z: 1000, speed: 40 }, [{ x: 4, z: 1000 }], { hitPolice: 8 }));
  assert.equal(o.events.filter((e) => e.type === 'start').length, 1);
  assert.ok(dir.active);
  dir.pursuit.pstate = 'busted';
  dir.update(DT, world({ x: 0, z: 1000, speed: 0 }, [{ x: 4, z: 1000 }], { hitPolice: 8 }));
  assert.equal(dir.active, false);
});
