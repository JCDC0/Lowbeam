import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PoliceDirector, RESUPPLY_TIME, SEEN_RANGE, HELI_SEEN_RANGE, VIEW_HALF, inSight } from '../src/police/director.js';
import { UNIT_BY_ID } from '../src/police/units.js';
import { fuelWarning, HELI } from '../src/police/heli.js';
import { TrafficSim } from '../src/traffic/sim.js';

const DT = 1 / 30;

/** A fake world for scripted chases: units stand where the story puts them. */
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

/** A pursuit at heat 1, running, with `units` on the scene and `assigned` in the pool. */
function low(dir, units, assigned) {
  const v = 170 / 3.6;
  run(dir, 3, (t) => world({ x: 0, z: -20 + v * t * 0.2, speed: v }, [{ x: 8, z: 0, yaw: Math.PI, pursuit: true }]));
  assert.ok(dir.active, 'the pursuit is on');
  dir.assigned = assigned;
  return dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units));
}

test('a low point starts the resupply clock, which runs the minute before anything arrives', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const units = [{ x: 0, z: -30, pursuit: true }, { x: 0, z: -50, pursuit: true }];
  const first = low(dir, units, 4);
  assert.equal(events([first], 'resupply').length, 1, 'the clock starts at the low point');
  assert.equal(events([first], 'reinforcements').length, 0, 'nothing is added at once');
  assert.ok(Math.abs(first.view.resupply - RESUPPLY_TIME) < 0.2, 'the HUD gets the seconds left');
  assert.equal(first.keep, 1, 'one car is held on the player');
  assert.equal(first.recruit, false, 'no patrol is pulled into the chase while it runs');
  const all = run(dir, 55, (t) => world({ x: 0, z: 30 * t, speed: 30 }, units.map((u) => ({ ...u, z: 30 * t + u.z }))));
  assert.equal(events(all, 'reinforcements').length, 0, 'nothing arrives while the clock runs');
  const middle = all[Math.floor(all.length / 2)];
  assert.ok(middle.view.resupply > 20 && middle.view.resupply < 35, 'the clock counts down');
  const done = run(dir, 8, (t) => world({ x: 0, z: 30 * (55 + t), speed: 30 }, units.map((u) => ({ ...u, z: 30 * (55 + t) + u.z }))));
  const sent = events(done, 'reinforcements');
  assert.equal(sent.length, 1, 'at 0:00 the cars are dispatched');
  assert.equal(sent[0].count, 3, 'the station sends 25 % of the heat 1 pool of 10');
  assert.equal(done[done.length - 1].view.resupply, null, 'the clock goes the moment the cars are dispatched');
  assert.equal(done[done.length - 1].recruit, true, 'and the chase is open again');
});

test('on an emptied road the player can escape while the resupply clock runs, and no batch comes', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  low(dir, [{ x: 0, z: -30, pursuit: true }], 4);
  const empty = run(dir, RESUPPLY_TIME, () => world({ x: 0, z: 0, speed: 30 }, []));
  for (const o of empty) if (o.view && o.view.state !== 'escaped') assert.deepEqual(o.spawn, [], 'no spawn fills the emptied road while the chase runs');
  assert.equal(events(empty, 'reinforcements').length, 0, 'no batch arrives after escaping');
  assert.equal(events(empty, 'escaped').length, 1, 'ESCAPE fills while unseen instead of being blocked by the clock');
  assert.equal(dir.resupply, 0, 'the clock stopped on escape');
});

test('when the resupply clock ends outside pursuit, no batch comes and resupplyArmed resets', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const units = [{ x: 0, z: -30, pursuit: true }, { x: 0, z: -50, pursuit: true }];
  low(dir, units, 4);
  assert.equal(dir.resupplyArmed, false);
  // Stay seen for 55 s, then slip out of sight so the clock hits 0 during evading.
  run(dir, 55, () => world({ x: 0, z: 0, speed: 30 }, units));
  const tail = run(dir, 6, () => world({ x: 0, z: 1000, speed: 30 }, [{ x: 0, z: 500, clear: false, pursuit: true }]));
  assert.equal(events(tail, 'reinforcements').length, 0, 'no batch dispatched outside pursuit');
  assert.equal(dir.resupply, 0, 'clock finished');
  assert.equal(dir.pursuit.pstate, 'evading', 'still evading when the clock ended');
  assert.equal(dir.resupplyArmed, true, 'resupplyArmed is true again');
  // Once seen long enough to drain evade back to pursuit, a new resupply clock starts.
  const back = run(dir, 3, () => world({ x: 0, z: 0, speed: 30 }, units));
  assert.equal(events(back, 'resupply').length, 1, 'later low point starts a new resupply clock');
});

test('a last car is never counted out of the chase by the pool', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const sim = new TrafficSim(/** @type {any} */ (null), { seed: 1, target: 0, rivals: 0, patrols: 0 });
  const last = {
    kind: UNIT_BY_ID.get('police'), mode: 'drive', pursuit: 'chase', leave: false,
    quarry: null, free: false, x: 0, y: 0, z: 0,
  };
  sim.agents.push(/** @type {any} */ (last));
  low(dir, [{ x: 0, z: -30, pursuit: true }], 0);
  for (let t = 0; t < 20; t += DT) {
    const o = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, [{ x: 0, z: -30, pursuit: true }]));
    sim.command(o.chase === 'search' ? 'search' : 'chase', { keep: o.keep, recruit: o.recruit });
    assert.equal(o.keep, 1, 'the pool at zero still holds one car');
    assert.equal(last.leave, false, 'the last car is never recalled');
    assert.equal(last.pursuit, 'chase', 'and it keeps chasing');
    assert.deepEqual(o.spawn, [], 'while nothing new is sent for it');
  }
});

test('a chase that ends stops the clock and the pool is not refilled', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  low(dir, [{ x: 0, z: -30, pursuit: true, clear: false }], 4);
  const before = dir.assigned;
  const gone = run(dir, 95, () => world({ x: 0, z: 9000, speed: 40 }, [{ x: 0, z: 8000, clear: false, pursuit: true }]));
  assert.equal(events(gone, 'reinforcements').length, 0, 'nothing is dispatched after the chase ends');
  assert.equal(events(gone, 'escaped').length, 1, 'the player got away');
  assert.equal(dir.assigned, before, 'and the pool keeps what it had');
  assert.equal(dir.resupply, 0, 'the clock is stopped');
});

test('the clock does not start again until the new cars have been on the scene', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const units = [{ x: 0, z: -30, pursuit: true }, { x: 0, z: -50, pursuit: true }];
  low(dir, units, 4);
  run(dir, RESUPPLY_TIME + 1, () => world({ x: 0, z: 0, speed: 30 }, units));
  assert.equal(dir.resupplyDue, 3, 'the batch is out');
  const again = run(dir, 30, () => world({ x: 0, z: 0, speed: 30 }, units));
  assert.equal(events(again, 'resupply').length, 0, 'no new clock while the new cars are still coming');
  for (let i = 0; i < 3; i++) dir.unitSpawned();
  const fresh = run(dir, 5, () => world({ x: 0, z: 0, speed: 30 }, units));
  assert.equal(events(fresh, 'resupply').length, 1, 'once they have been on the scene a new low starts a new clock');
});

test('the kinds in the player\'s sight are marked seen, and the mark resets at the end', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  run(dir, 3, (t) => world({ x: 0, z: -20 + (170 / 3.6) * t * 0.2, speed: 170 / 3.6 }, [{ x: 8, z: 0, yaw: Math.PI, pursuit: true, kind: 'police-fast' }]));
  assert.ok(dir.active);
  const o = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, [
    { x: 40, z: 0, kind: 'police-heavy', off: 0.2, pursuit: true },
    { x: 40, z: 500, kind: 'police-int', off: 0, pursuit: true },
    { x: 50, z: 0, kind: 'police-fast', off: 1.8, pursuit: true },
  ], { heliSights: [{ d: 200, off: 0.2, covered: false }] }));
  assert.deepEqual([...o.view.seen].sort(), ['heli', 'police-heavy'], 'only what is in view, and the helicopter');
  run(dir, 95, () => world({ x: 0, z: 9000, speed: 40 }, [{ x: 0, z: 8000, clear: false, pursuit: true }]));
  assert.equal(dir.seenKinds.size, 0, 'the sight mark resets when the chase ends');
});

test('a unit counts as seen within its range, clear of obstructions and in the view', () => {
  assert.ok(inSight(119, 1, true, SEEN_RANGE));
  assert.equal(inSight(SEEN_RANGE + 1, 0, true, SEEN_RANGE), false, 'a unit past 120 m is not seen');
  assert.equal(inSight(50, 0, false, SEEN_RANGE), false, 'behind a building it is not seen');
  assert.equal(inSight(50, VIEW_HALF + 0.1, true, SEEN_RANGE), false, 'behind the camera it is not seen');
  assert.ok(inSight(399, 0, true, HELI_SEEN_RANGE), 'the helicopter is seen to 400 m');
  assert.equal(inSight(200, 0, false, HELI_SEEN_RANGE), false, 'a helicopter under a roof is not seen');
});

test('a bust in the middle of the clock stops it and the pool is not refilled', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  low(dir, [{ x: 0, z: -30, pursuit: true }], 4);
  const before = dir.assigned;
  const bust = run(dir, 5, () => world({ x: 0, z: 0, speed: 0 }, [{ x: 0, z: -8, pursuit: true }]));
  assert.equal(events(bust, 'busted').length, 1, 'the stopped player is busted');
  assert.equal(events(bust, 'reinforcements').length, 0, 'nothing is dispatched');
  assert.equal(dir.resupply, 0, 'the clock is stopped');
  assert.equal(dir.assigned, before, 'and the pool keeps what it had');
});

test('the kinds in view at the low point are marked seen', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const units = [{ x: 0, z: -30, pursuit: true, off: 0 }, { x: 0, z: -50, pursuit: true, off: 0.4 }];
  const first = low(dir, units, 4);
  assert.deepEqual([...first.view.seen].sort(), ['police'], 'the cruisers in view are marked');
});

test('the pump by the helicopter: low on fuel, then leaving, then nothing', () => {
  assert.equal(fuelWarning([{ fuel: 60, refueling: false }]), null);
  assert.equal(fuelWarning([{ fuel: HELI.fuelBreak - 1, refueling: false }]), 'low');
  assert.equal(fuelWarning([{ fuel: 60, refueling: true }]), 'leaving');
  assert.equal(fuelWarning([{ fuel: 100, refueling: false }, { fuel: 4, refueling: true }]), 'leaving');
});

test('at 0:00 the named station sends its cars one every 1.5 s', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const units = [{ x: 0, z: -30, pursuit: true }, { x: 0, z: -50, pursuit: true }];
  const station = { ref: 'st-kitamachi', name: 'KITAMACHI POLICE' };
  low(dir, units, 4);
  let first = null;
  let pending = 0;
  let event = null;
  const later = [];
  for (let i = 0; i < 70 * 30; i++) {
    const t = i * DT;
    const o = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units, { pickStation: () => station }));
    const sent = o.events.find((e) => e.type === 'reinforcements');
    if (sent) {
      first = t;
      event = sent;
      pending = dir.resupplyPending;
      assert.equal(o.station, station.ref, 'the first car leaves from the named station');
      assert.ok(o.spawn.length >= 1, 'the first car is sent at 0:00');
    } else if (first != null && dir.resupplyPending < pending) {
      later.push(t);
      pending = dir.resupplyPending;
      assert.ok(o.spawn.length >= 1, 'the car of the batch is sent');
      assert.equal(o.station, station.ref, 'and every later car from the same station');
    }
    if (first != null && later.length === 2) break;
  }
  assert.ok(first != null, 'the clock ran out');
  assert.ok(Math.abs(first - RESUPPLY_TIME) < 0.2, `the first car leaves at 0:00 (${first.toFixed(2)} s)`);
  assert.equal(event.count, 3, 'the station sends 25 % of the heat 1 pool');
  assert.equal(event.station, station.name, 'and the event names it for the banner');
  assert.equal(later.length, 2, 'the other two cars leave');
  assert.ok(Math.abs(later[0] - first - 1.5) < 0.1, `the second is 1.5 s behind (${(later[0] - first).toFixed(2)} s)`);
  assert.ok(Math.abs(later[1] - later[0] - 1.5) < 0.1, `the third is 1.5 s behind that (${(later[1] - later[0]).toFixed(2)} s)`);
});

test('the resupply order holds the chase and pulls no patrol into it', () => {
  const sim = new TrafficSim(/** @type {any} */ (null), { seed: 1, target: 0, rivals: 0, patrols: 0 });
  const base = { mode: 'drive', leave: false, quarry: null, free: false, x: 0, y: 0, z: 0 };
  const patrol = { ...base, kind: UNIT_BY_ID.get('police'), pursuit: false };
  const first = { ...base, kind: UNIT_BY_ID.get('police'), pursuit: 'chase' };
  const second = { ...base, kind: UNIT_BY_ID.get('police'), pursuit: 'chase' };
  sim.agents.push(/** @type {any} */ (patrol), /** @type {any} */ (first), /** @type {any} */ (second));
  sim.command('chase', { keep: 1, recruit: false });
  assert.equal(patrol.pursuit, false, 'a patrol is not pulled into the chase');
  assert.equal(patrol.leave, false, 'and stays on patrol');
  assert.equal(first.pursuit, 'chase', 'the first car in the chase keeps it');
  assert.equal(first.leave, false, 'and is not recalled');
  assert.equal(second.leave, true, 'the cars past the held one go home');
  assert.equal(second.pursuit, false, 'and leave the chase');
  sim.command('chase');
  assert.equal(patrol.pursuit, 'chase', 'with the clock over a patrol may join again');
});

test('the view carries the helicopters\' fuel warning', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const units = [{ x: 0, z: -30, pursuit: true }, { x: 0, z: -50, pursuit: true }];
  low(dir, units, 4);
  assert.equal(dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units, { heliFuel: 'low' })).view.heliFuel, 'low');
  assert.equal(dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units, { heliFuel: 'leaving' })).view.heliFuel, 'leaving');
  assert.equal(dir.update(DT, world({ x: 0, z: 0, speed: 30 }, units)).view.heliFuel, null, 'no warning with full tanks');
});

test('the HUD still gets the clock and the bar on an emptied road', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  low(dir, [{ x: 0, z: -30, pursuit: true }], 4);
  const empty = run(dir, 10, () => world({ x: 0, z: 0, speed: 30 }, []));
  const last = empty[empty.length - 1];
  assert.ok(last.view, 'the view stays up while the clock runs');
  assert.equal(last.view.units, 0, 'with every unit gone');
  assert.ok(last.view.resupply > 40 && last.view.resupply < 55, 'and the seconds left on the clock');
});

test('a kind once in sight stays seen after it leaves the view', () => {
  const dir = new PoliceDirector({ rand: () => 0.3 });
  const v = 170 / 3.6;
  run(dir, 3, (t) => world({ x: 0, z: -20 + v * t * 0.2, speed: v }, [{ x: 40, z: 0, off: 0, pursuit: true, kind: 'police-heavy' }]));
  assert.ok(dir.active);
  const gone = dir.update(DT, world({ x: 0, z: 0, speed: 30 }, [{ x: 40, z: 0, off: 3, pursuit: true, kind: 'police-heavy' }]));
  assert.deepEqual(gone.view.seen, ['police-heavy'], 'the mark stays after the unit leaves the camera');
});
