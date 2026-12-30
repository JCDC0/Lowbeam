import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_UNIT_IDS,
  UNIT_BY_ID,
  UNIT_KINDS,
  UNIT_TIERS,
  canTakeAlley,
  canTakeWalk,
  health,
  isTieredUnit,
  isUnit,
  roster,
  spikeImmune,
  tierColor,
  tierFor,
  tierInfo,
  unitFor,
  unitMaxHp,
  unitTier,
} from '../src/police/units.js';
import { PoliceDirector } from '../src/police/director.js';
import { LOADS, loadFor } from '../src/police/carrier.js';
import { Dispatcher } from '../src/police/dispatch.js';
import { StationBoard } from '../src/police/stations.js';
import { TrafficNet } from '../src/traffic/net.js';
import { TrafficSim } from '../src/traffic/sim.js';
import { RoadNetwork } from '../src/world/roads.js';
import { Arsenal, POLICE_WEAPONS } from '../src/weapons/arsenal.js';
import { applyEffects, armedTagInfo, buildScene } from '../src/weapons/bridge.js';
import { threatLabel } from '../src/weapons/look.js';
import { fleetBody } from '../src/vehicles/bodies/fleet.js';
import { TIER_SPECS, tierAccessoryModel } from '../src/vehicles/bodies/police-tiers.js';
import { modelGeometry } from '../src/traffic/bodies.js';
import { stealthDark } from '../src/police/lights.js';
import { KIND_ROW, layoutPursuit } from '../src/ui/pursuit.js';
import { voiceOf } from '../src/audio/traffic-voices.js';
import { blastKindOf } from '../src/audio/damage-sounds.js';

/** Counts occurrences of each string in a list. @param {string[]} list */
function counts(list) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const k of list) out[k] = (out[k] ?? 0) + 1;
  return out;
}

/** Builds a simple straight two-way road network for pure sim tests. */
function makeSimpleNet() {
  const roads = new RoadNetwork([
    {
      id: 'main',
      name: 'Main',
      cls: 'arterial',
      hw: 7,
      lanes: 2,
      limit: 60,
      points: [[0, 0], [0, 600], [0, 1200]],
    },
  ]);
  return new TrafficNet(roads);
}

test('the five high-heat police kinds have the exact Part E numbers, paint, and roles', () => {
  assert.equal(UNIT_KINDS.length, 10);
  const spec = {
    'police-swat': { name: 'ONI', length: 6.3, mass: 4200, top: 225, hp: 420, rams: true, paint: 0xf4f4f2, accent: 0x14161c },
    'police-gt': { name: 'RAIJIN', length: 4.8, mass: 1600, top: 365, hp: 200, dualBar: true, paint: 0xf4f4f2, accent: 0x14161c },
    'police-stealth': { name: 'KAGE', length: 4.6, mass: 1450, top: 380, hp: 180, hidden: true, stealthRange: 60, paint: 0x101216, accent: 0x101216 },
    'police-apc': { name: 'KABUTO', length: 7.35, mass: 8500, top: 205, hp: 900, waitsAhead: true, wheels: 6, paint: 0xd8dadb, accent: 0x1a1d22 },
    'police-shogun': { name: 'SHOGUN', length: 4.9, mass: 1900, top: 390, hp: 650, unique: true, paint: 0x0c0d10, accent: 0xb8922a },
  };
  for (const [id, want] of Object.entries(spec)) {
    const k = UNIT_BY_ID.get(id);
    assert.ok(k, `missing kind ${id}`);
    assert.equal(isUnit(k), true);
    assert.equal(k.name, want.name);
    assert.equal(k.length, want.length);
    assert.equal(k.mass, want.mass);
    assert.equal(k.top, want.top);
    assert.equal(k.hp, want.hp);
    assert.equal(k.paint[0], want.paint);
    assert.equal(k.accent, want.accent);
    if (want.rams) assert.equal(k.rams, true);
    if (want.dualBar) assert.equal(k.dualBar, true);
    if (want.hidden) assert.equal(k.hidden, true);
    if (want.stealthRange) assert.equal(k.stealthRange, want.stealthRange);
    if (want.waitsAhead) assert.equal(k.waitsAhead, true);
    if (want.wheels) assert.equal(k.wheels, want.wheels);
    if (want.unique) assert.equal(k.unique, true);
  }
  assert.equal(canTakeAlley(UNIT_BY_ID.get('police-swat')), false, 'ONI stays out of alleys');
  assert.equal(canTakeAlley(UNIT_BY_ID.get('police-apc')), false, 'KABUTO stays out of alleys');
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-swat')), false, 'ONI stays off walks');
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-apc')), false, 'KABUTO stays off walks');
  assert.equal(canTakeWalk(UNIT_BY_ID.get('police-stealth')), true, 'KAGE fits on walks');
});

test('rosters for heats 6 to 10 match the Part E counts exactly', () => {
  assert.deepEqual(counts(roster(6)), {
    police: 2, 'police-muscle': 3, 'police-fast': 2, 'police-heavy': 2, 'police-int': 3, 'police-swat': 2,
  });
  assert.deepEqual(counts(roster(7)), {
    'police-muscle': 3, 'police-fast': 2, 'police-heavy': 2, 'police-int': 3, 'police-swat': 2, 'police-gt': 3,
  });
  assert.deepEqual(counts(roster(8)), {
    'police-muscle': 2, 'police-heavy': 2, 'police-int': 3, 'police-swat': 2, 'police-gt': 4, 'police-stealth': 3,
  });
  assert.deepEqual(counts(roster(9)), {
    'police-muscle': 2, 'police-int': 3, 'police-swat': 2, 'police-gt': 4, 'police-stealth': 4, 'police-apc': 2,
  });
  assert.deepEqual(counts(roster(10)), {
    'police-int': 2, 'police-swat': 3, 'police-gt': 5, 'police-stealth': 4, 'police-apc': 2, 'police-shogun': 1,
  });
  assert.equal(unitFor(6).id, 'police-swat');
  assert.equal(unitFor(7).id, 'police-gt');
  assert.equal(unitFor(8).id, 'police-stealth');
  assert.equal(unitFor(9).id, 'police-apc');
  assert.equal(unitFor(10).id, 'police-shogun');
});

test('tiers scale base unit HP, push bar, roof pods, spike immunity, glowing red stripe, and counter color', () => {
  assert.equal(BASE_UNIT_IDS.length, 5);
  assert.equal(UNIT_TIERS.length, 4);
  for (const h of [1, 2, 3, 4, 5]) assert.equal(tierFor(h), 0);
  for (const h of [6, 7]) assert.equal(tierFor(h), 1);
  for (const h of [8, 9]) assert.equal(tierFor(h), 2);
  assert.equal(tierFor(10), 3);

  assert.equal(tierInfo(5).hp, 1);
  assert.equal(tierInfo(6).hp, 1.25);
  assert.equal(tierInfo(6).pushBar, true);
  assert.equal(tierInfo(6).pods, false);
  assert.equal(tierInfo(6).spikeImmune, false);
  assert.equal(tierInfo(8).hp, 1.5);
  assert.equal(tierInfo(8).pushBar, true);
  assert.equal(tierInfo(8).pods, true);
  assert.equal(tierInfo(8).spikeImmune, true);
  assert.equal(tierInfo(8).redStripe, false);
  assert.equal(tierInfo(10).hp, 1.8);
  assert.equal(tierInfo(10).redStripe, true);
  assert.equal(tierInfo(10).spikeImmune, true);

  assert.equal(tierColor(5), '');
  assert.ok(tierColor(6).startsWith('#'));
  assert.ok(tierColor(8).startsWith('#'));
  assert.ok(tierColor(10).startsWith('#'));
  assert.notEqual(tierColor(6), tierColor(8));
  assert.notEqual(tierColor(8), tierColor(10));

  const cruiser = UNIT_BY_ID.get('police');
  const oni = UNIT_BY_ID.get('police-swat');
  assert.equal(isTieredUnit(cruiser), true);
  assert.equal(isTieredUnit(oni), false);
  assert.equal(unitTier(cruiser, 6), 1);
  assert.equal(unitTier(oni, 10), 0);
  assert.equal(unitMaxHp(cruiser, 5), 100);
  assert.equal(unitMaxHp(cruiser, 6), 125);
  assert.equal(unitMaxHp(cruiser, 8), 150);
  assert.equal(unitMaxHp(cruiser, 10), 180);
  assert.equal(unitMaxHp(oni, 10), 420, 'high-heat special units keep their table HP');

  assert.equal(spikeImmune(cruiser, 7), false);
  assert.equal(spikeImmune(cruiser, 8), true);
  assert.equal(spikeImmune(cruiser, 10), true);
  assert.equal(health({ kind: cruiser, hp: 90, maxHp: 180 }), 0.5);
});

test('TrafficSim applies tier HP, upgrades on heat climb, and protects tier 2+ units from spikes', () => {
  const net = makeSimpleNet();
  const sim = new TrafficSim(net, { seed: 1, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lanes[0];

  sim.heat = 6;
  const t1 = sim.spawnUnitOn('police-int', { lane, s: 100, speed: 30 });
  assert.equal(t1.tier, 1);
  assert.equal(t1.maxHp, 150);
  assert.equal(t1.hp, 150);
  const strip = { x: t1.x, z: t1.z, nx: 1, nz: 0, len: 6 };
  assert.equal(sim.spike(t1, strip), true, 'tier 1 can still be spiked');

  sim.heat = 8;
  const t2 = sim.spawnUnitOn('police-int', { lane, s: 250, speed: 30 });
  assert.equal(t2.tier, 2);
  assert.equal(t2.maxHp, 180);
  assert.equal(sim.spike(t2, { x: t2.x, z: t2.z, nx: 1, nz: 0, len: 6 }), false, 'tier 2 loses no speed to spikes');
  assert.equal(t2.wheels ?? 0, 0);

  sim.heat = 10;
  sim.syncUnitTiers();
  assert.equal(t2.tier, 3);
  assert.equal(t2.maxHp, 216);
  assert.equal(t2.hp, 216);
});

test('SHOGUN spawns one at a time across director, resupply, and carrier, and brings a gunship', () => {
  const d = new PoliceDirector({ rand: () => 0.5 });
  d.heat.value = 10;
  const player = { x: 0, z: 0, speed: 30, vx: 0, vz: 30 };
  const start = d.update(0.1, { player, units: [], hitPolice: 100 });
  assert.equal(d.active, true);
  assert.ok(start.spawn.filter((k) => k === 'police-shogun').length <= 1);

  // Even if SHOGUN is far beyond ROSTER_RANGE, rosterLeft must not request a second one.
  const farShogun = [{ id: 1, x: 0, z: 900, yaw: 0, d: 900, clear: false, kind: 'police-shogun', pursuit: true }];
  assert.equal(d.rosterLeft({ player, units: farShogun }).includes('police-shogun'), false);

  // Resupply fallback must never duplicate SHOGUN.
  d.dispatchResupply({ player, units: farShogun }, start);
  assert.equal(d.resupplyKinds.includes('police-shogun'), false);

  // Even at lower heat, SHOGUN on scene calls at least 4 helis (slot 3 is the first gunship).
  d.heat.value = 5;
  const nearShogun = [{ id: 1, x: 0, z: 40, yaw: 0, d: 40, clear: true, kind: 'police-shogun', pursuit: true }];
  const withShogun = d.update(0.1, { player, units: nearShogun });
  assert.equal(withShogun.shogunGunship, true);
  assert.ok(withShogun.helis >= 4, `expected gunship slot (>=4), got ${withShogun.helis}`);

  // Carrier loads cover heats 6..10 and never carry SHOGUN.
  for (let h = 6; h <= 10; h++) {
    assert.ok(LOADS[h], `missing carrier load for heat ${h}`);
    for (let turn = 0; turn < 6; turn++) {
      const load = loadFor(h, turn, 4);
      assert.ok(load.length > 0);
      assert.equal(load.includes('police-shogun'), false, `carrier must not drop SHOGUN at heat ${h}`);
    }
  }
});

test('Dispatcher prefers ahead spots for KABUTO and blocks duplicate SHOGUN calls', () => {
  const net = makeSimpleNet();
  const sim = new TrafficSim(net, { seed: 7, target: 0, rivals: 0, patrols: 0 });
  sim.heat = 9;
  const police = new PoliceDirector({ rand: () => 0.5 });
  police.heat.value = 9;
  const stations = new StationBoard([]);
  const disp = new Dispatcher({ police, stations, traffic: sim, clear: () => false });
  const lane = net.lanes.find((l) => l.dir === 1);
  const q = net.sample(lane, 200, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  const player = { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), speed: 35 };

  const spot = disp.pickNearSpot(player, { fogFar: 220, clear: () => false, minDist: 120, viewYaw: player.yaw }, undefined, 'police-apc');
  assert.ok(spot, 'KABUTO found a spawn spot');
  assert.equal(spot.mode, 'ahead', 'KABUTO prefers spawning ahead on the player road');

  // Unique SHOGUN guard in Dispatcher (live and toppled).
  const first = sim.spawnUnitOn('police-shogun', { lane, s: 100, speed: 30 });
  assert.ok(first);
  const before = sim.agents.filter((a) => a.kind.id === 'police-shogun').length;
  disp.dispatchCall({ kind: 'police-shogun', mode: 'chase', ref: '' }, player, { fogFar: 220, clear: () => false, minDist: 120 });
  assert.equal(sim.agents.filter((a) => a.kind.id === 'police-shogun').length, before, 'Dispatcher will not spawn a second live SHOGUN');
  first.mode = 'wreck';
  first.toppled = { t: 0, right: 0, from: 0, pursuit: 'chase', ask: 0 };
  disp.dispatchCall({ kind: 'police-shogun', mode: 'chase', ref: '' }, player, { fogFar: 220, clear: () => false, minDist: 120 });
  assert.equal(sim.agents.filter((a) => a.kind.id === 'police-shogun').length, before, 'Dispatcher will not duplicate a toppled SHOGUN');
});

/** Makes a minimal Arsenal scene for high-heat weapon unit tests. */
function makeWeaponScene({ heat = 6, player = {}, cars = [], chaseTime = 15, fire = [false, false, false, false, false] } = {}) {
  return {
    player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 30, speed: 30, ...player },
    fire,
    cars,
    helis: [],
    heat,
    chase: 'pursuit',
    chaseTime,
    rally: false,
  };
}

/** Makes a CarEntry for a police unit. */
function policeCar(id, kind, x, z, yaw = 0, extra = {}) {
  return {
    id,
    x,
    z,
    vx: Math.sin(yaw) * 30,
    vz: Math.cos(yaw) * 30,
    yaw,
    mass: UNIT_BY_ID.get(kind)?.mass ?? 1800,
    unit: true,
    racer: false,
    kind,
    slot: null,
    clear: true,
    ...extra,
  };
}

test('ONI fires PULSE WAVE to the front within 14 m with 9 m/s push and obeys heat 6 gate', () => {
  const arsenal = new Arsenal({ rand: () => 0.5 });
  const oni = policeCar('oni1', 'police-swat', 0, -12, 0);

  // Heat 5: gated off.
  let res = arsenal.step(0.1, makeWeaponScene({ heat: 5, cars: [oni] }));
  assert.equal(res.view.threat, null);

  // Heat 6, beyond 14 m: out of range.
  res = arsenal.step(0.1, makeWeaponScene({ heat: 6, cars: [policeCar('oni1', 'police-swat', 0, -18, 0)] }));
  assert.equal(res.view.threat, null);

  // Heat 6, 12 m behind facing player: starts pulse charge.
  res = arsenal.step(0.1, makeWeaponScene({ heat: 6, cars: [oni] }));
  assert.equal(res.view.threat?.kind, 'pulse');
  assert.equal(res.view.threat?.by, 'police');
  assert.equal(threatLabel(res.view.threat), 'POLICE PULSE');
  assert.ok(res.effects.some((e) => e.type === 'fx' && e.kind === 'pulseCharge' && e.by === 'police'));

  // Finish 0.45 s charge -> fires playerPulse with 9 m/s push.
  let pulse = null;
  for (let i = 0; i < 6 && !pulse; i++) {
    res = arsenal.step(0.1, makeWeaponScene({ heat: 6, cars: [oni] }));
    pulse = res.effects.find((e) => e.type === 'playerPulse') ?? null;
  }
  assert.ok(pulse, 'ONI fired playerPulse');
  assert.equal(pulse.by, 'police');
  assert.ok(Math.abs(Math.hypot(pulse.dvx, pulse.dvz) - POLICE_WEAPONS.pulse.push) < 1e-6);
  assert.equal(pulse.hull, POLICE_WEAPONS.pulse.hull);
});

test('RAIJIN locks burst EMP within 40 m in 1.2 s and uses turbo burst when over 35 m behind', () => {
  const arsenal = new Arsenal({ rand: () => 0.5 });
  const farRaijin = policeCar('gt1', 'police-gt', 0, -50, 0, { straight: true });

  // Over 35 m behind: turbo wind-up then burst (1.35x).
  let res = arsenal.step(0.1, makeWeaponScene({ heat: 7, cars: [farRaijin] }));
  assert.ok(res.effects.some((e) => e.type === 'turbo' && e.id === 'gt1' && e.phase === 'charge' && e.by === 'police'));
  let burst = null;
  for (let i = 0; i < 12 && !burst; i++) {
    res = arsenal.step(0.1, makeWeaponScene({ heat: 7, cars: [farRaijin] }));
    burst = res.effects.find((e) => e.type === 'turbo' && e.id === 'gt1' && e.phase === 'burst') ?? null;
  }
  assert.ok(burst, 'RAIJIN entered turbo burst');
  assert.equal(burst.factor, POLICE_WEAPONS.turbo.burstFactor);

  const closeRaijin = policeCar('gt1', 'police-gt', 0, -32, 0, { straight: false });
  const nearRacer = { id: 'r1', x: 8, z: 0, vx: 0, vz: 30, yaw: 0, mass: 1400, unit: false, racer: true, kind: 'rv-coupe', slot: null, clear: true };
  res = arsenal.step(0.1, makeWeaponScene({ heat: 7, cars: [closeRaijin, nearRacer] }));
  assert.equal(res.view.threat?.kind, 'burst');
  assert.equal(res.view.threat?.by, 'police');
  assert.equal(threatLabel(res.view.threat), 'POLICE EMP');
  assert.ok(res.view.threat.timeLeft > 1.0 && res.view.threat.timeLeft < 1.2);

  let hitEffects = [];
  for (let i = 0; i < 15; i++) {
    res = arsenal.step(0.1, makeWeaponScene({ heat: 7, cars: [closeRaijin, nearRacer] }));
    if (res.effects.some((e) => e.type === 'playerStall')) {
      hitEffects = res.effects;
      break;
    }
  }
  assert.ok(hitEffects.some((e) => e.type === 'playerStall' && e.by === 'police'), 'RAIJIN burst stalled player');
  assert.ok(hitEffects.some((e) => e.type === 'stall' && e.id === 'r1' && e.by === 'police'), 'RAIJIN burst jumped to nearby racer');
  const primaryFx = hitEffects.find((e) => e.type === 'fx' && e.kind === 'emp' && e.to === null);
  const spreadFx = hitEffects.find((e) => e.type === 'fx' && e.kind === 'emp' && e.to === 'r1');
  assert.equal(primaryFx?.spreadRange, POLICE_WEAPONS.burst.jumpRange);
  assert.equal(spreadFx?.spread, true);
  assert.equal(spreadFx?.from, undefined);
});

test('KAGE jams minimap for 5 s, breaks player lock, and follows with EMP behind the jam', () => {
  const arsenal = new Arsenal({ rand: () => 0.5 });
  const kage = policeCar('kage1', 'police-stealth', 0, -30, 0);

  let res = arsenal.step(0.1, makeWeaponScene({ heat: 8, cars: [kage] }));
  assert.ok(res.effects.some((e) => e.type === 'fx' && e.kind === 'jammer' && e.by === 'police'), 'KAGE fired jammer');
  assert.equal(res.view.policeJam, 1, 'policeJam active within HUD range');
  assert.equal(res.view.threat?.kind, 'emp', 'EMP starts behind the jam');
  assert.equal(res.view.threat?.by, 'police');

  // While KAGE jams, player cannot lock EMP onto KAGE.
  res = arsenal.step(0.1, makeWeaponScene({ heat: 8, cars: [policeCar('kage1', 'police-stealth', 0, 30, 0)], fire: [true, false, false, false, false] }));
  assert.equal(res.view.slots[0].lock, null);

  // Keeping KAGE aimed behind player completes the follow-up EMP lock (1.5 s).
  const arsenal2 = new Arsenal({ rand: () => 0.5 });
  let stalled = false;
  let jamActiveAt4s = 0;
  for (let i = 0; i < 55; i++) {
    res = arsenal2.step(0.1, makeWeaponScene({ heat: 8, cars: [kage] }));
    if (res.effects.some((e) => e.type === 'playerStall' && e.by === 'police')) stalled = true;
    if (i === 40) jamActiveAt4s = res.view.policeJam;
  }
  assert.equal(stalled, true, 'KAGE landed EMP behind the jam');
  assert.equal(jamActiveAt4s, 1, 'minimap jam still active at 4 s');
  assert.equal(res.view.policeJam, 0, 'minimap jam ends after 5 s');
});

test('KABUTO fires 16 m front/side flamethrower with afterburn and bridge damages player hull', () => {
  const arsenal = new Arsenal({ rand: () => 0.5 });
  // Directly behind KABUTO: outside the 105-deg front/side cone.
  const apcAheadFacingAway = policeCar('apc1', 'police-apc', 0, 10, 0);
  let res = arsenal.step(0.1, makeWeaponScene({ heat: 9, cars: [apcAheadFacingAway] }));
  assert.equal(arsenal.flaming.police.length, 0);

  // Player 12 m off KABUTO's side (90 deg from KABUTO's nose): inside front/side 16 m cone!
  const apcBeside = policeCar('apc1', 'police-apc', -12, 0, 0);
  res = arsenal.step(0.1, makeWeaponScene({ heat: 9, cars: [apcBeside] }));
  assert.ok(res.effects.some((e) => e.type === 'fx' && e.kind === 'flame' && e.by === 'police'));
  assert.ok(arsenal.flaming.police.includes('apc1'));
  assert.equal(arsenal.flaming.playerBurn, true);

  let directHull = 0;
  for (const e of res.effects) if (e.type === 'playerFlame') directHull += e.hull;
  for (let i = 0; i < 4; i++) {
    res = arsenal.step(0.1, makeWeaponScene({ heat: 9, cars: [apcBeside] }));
    for (const e of res.effects) if (e.type === 'playerFlame') directHull += e.hull;
  }
  assert.ok(directHull > 0.015, `expected direct flame hull burn, got ${directHull}`);

  // Move out of range: afterburn keeps ticking for 2 s.
  let afterHull = 0;
  for (let i = 0; i < 25; i++) {
    res = arsenal.step(0.1, makeWeaponScene({ heat: 9, cars: [policeCar('apc1', 'police-apc', -50, 0, 0)] }));
    for (const e of res.effects) if (e.type === 'playerFlame') afterHull += e.hull;
  }
  assert.ok(afterHull > 0.01, `expected afterburn hull damage, got ${afterHull}`);
  assert.equal(arsenal.flaming.playerBurn, false, 'afterburn finishes cleanly');

  // Bridge applyEffects damages player hull on playerFlame.
  const net = makeSimpleNet();
  const sim = new TrafficSim(net, { seed: 2, target: 0, rivals: 0, patrols: 0 });
  const pState = { hull: 1, x: 0, z: 0, vx: 0, vz: 20, speed: 20 };
  applyEffects([{ type: 'playerFlame', x: 0, z: 0, hull: 0.05, by: 'police', from: 'apc1' }], sim, pState);
  assert.ok(pState.hull < 1, 'playerFlame reduced player hull');
});

test('SHOGUN cycles through all high-heat weapons in turn, 7 s apart, and respects fairness', () => {
  const arsenal = new Arsenal({ rand: () => 0.5 });
  const shogun = policeCar('sho1', 'police-shogun', 0, -10, 0, { straight: true });
  /** @type {string[]} */
  const order = [];
  /** @type {number[]} */
  const times = [];

  for (let step = 0; step < 450; step++) {
    const t = step * 0.1;
    const res = arsenal.step(0.1, makeWeaponScene({ heat: 10, cars: [shogun], chaseTime: 15 + t }));
    for (const e of res.effects) {
      if (e.type === 'fx' && e.by === 'police' && e.from === 'sho1') {
        if (e.kind === 'pulseCharge') { order.push('pulse'); times.push(t); }
        else if (e.kind === 'jammer') { order.push('jammer'); times.push(t); }
        else if (e.kind === 'flame') { order.push('flame'); times.push(t); }
      }
      if (e.type === 'turbo' && e.id === 'sho1' && e.phase === 'charge' && e.by === 'police') {
        order.push('turbo');
        times.push(t);
      }
    }
    if (res.view.threat && res.view.threat.from === 'sho1' && res.view.threat.progress <= 0.11) {
      const k = res.view.threat.kind;
      if ((k === 'burst' || k === 'emp') && order[order.length - 1] !== k) {
        order.push(k);
        times.push(t);
      }
    }
    if (order.length >= 6) break;
  }

  assert.deepEqual(order.slice(0, 6), ['pulse', 'burst', 'jammer', 'emp', 'flame', 'turbo']);
  for (let i = 1; i < 6; i++) {
    const gap = times[i] - times[i - 1];
    assert.ok(gap >= 6.8 && gap <= 7.5, `expected ~7 s between ${order[i - 1]} and ${order[i]}, got ${gap.toFixed(2)} s`);
  }

  const fair = new Arsenal({ rand: () => 0.5 });
  const res = fair.step(0.1, makeWeaponScene({
    heat: 7,
    cars: [policeCar('oni1', 'police-swat', 0, -10, 0), policeCar('gt1', 'police-gt', 0, -25, 0)],
  }));
  assert.equal(res.view.threat?.kind, 'pulse');
  assert.equal(res.view.charges.filter((c) => c.kind === 'pulse' || c.kind === 'burst').length, 1);

  const net = makeSimpleNet();
  const sim = new TrafficSim(net, { seed: 3, target: 0, rivals: 0, patrols: 0 });
  const lane = net.lanes[0];
  for (const [id, heat, expected] of [
    ['police-swat', 6, 'pulse'],
    ['police-gt', 7, 'burst'],
    ['police-stealth', 8, 'jammer'],
    ['police-apc', 9, 'flame'],
    ['police-shogun', 10, 'burst'],
  ]) {
    const a = sim.spawnUnitOn(id, { lane, s: 100, speed: 20 });
    a.pursuit = 'chase';
    const tag = armedTagInfo(a, /** @type {number} */ (heat), null, null);
    assert.equal(tag?.weapon, expected, `armedTagInfo for ${id} at heat ${heat}`);
    assert.equal(tag?.side, 'police');
  }
  const sc = buildScene({ player: { x: 0, z: 0, yaw: 0, speed: 20 }, agents: sim.agents, net });
  assert.equal(typeof sc.cars.find((c) => c.kind === 'police-gt')?.straight, 'boolean');
});

/** Computes bounds, finiteness, triangle count and signed volume of a ModelData triangle soup. */
function inspectModel(data) {
  const pos = data.position;
  assert.equal(pos.length % 9, 0, `${data.name}: position length must be a multiple of 9`);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let vol6 = 0;
  for (let i = 0; i < pos.length; i++) {
    assert.ok(Number.isFinite(pos[i]), `${data.name}: non-finite vertex at ${i}`);
    const c = i % 3;
    if (pos[i] < lo[c]) lo[c] = pos[i];
    if (pos[i] > hi[c]) hi[c] = pos[i];
  }
  const mid = [(lo[0] + hi[0]) * 0.5, (lo[1] + hi[1]) * 0.5, (lo[2] + hi[2]) * 0.5];
  let outwardArea = 0;
  let totalArea = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
    const bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5];
    const cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
    vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const area2 = Math.hypot(nx, ny, nz);
    totalArea += area2;
    const ox = (ax + bx + cx) / 3 - mid[0];
    const oy = (ay + by + cy) / 3 - mid[1];
    const oz = (az + bz + cz) / 3 - mid[2];
    if (nx * ox + ny * oy + nz * oz > 0) outwardArea += area2;
  }
  return {
    tris: pos.length / 9,
    lo,
    hi,
    size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    volume: vol6 / 6,
    outwardShare: totalArea > 0 ? outwardArea / totalArea : 0,
  };
}

test('the five new police bodies have finite bounds, outward winding, dual RAIJIN bars, hidden KAGE strobes, and glowing signs', () => {
  const expected = {
    'police-swat': { minL: 5.9, maxL: 6.5, minW: 2.1, maxW: 3.0, minH: 2.5, maxH: 3.5 },
    'police-gt': { minL: 4.7, maxL: 5.1, minW: 1.9, maxW: 2.4, minH: 1.2, maxH: 1.6 },
    'police-stealth': { minL: 4.5, maxL: 4.9, minW: 1.9, maxW: 2.4, minH: 1.0, maxH: 1.3 },
    'police-apc': { minL: 6.9, maxL: 7.6, minW: 2.3, maxW: 2.9, minH: 2.5, maxH: 3.5 },
    'police-shogun': { minL: 4.8, maxL: 5.2, minW: 1.95, maxW: 2.5, minH: 1.2, maxH: 1.65 },
  };
  for (const [id, want] of Object.entries(expected)) {
    const data = fleetBody(id);
    assert.ok(data, `fleetBody(${id}) missing`);
    const info = inspectModel(data);
    assert.ok(info.tris >= 500 && info.tris <= 30000, `${id} tri count ${info.tris}`);
    assert.ok(info.size[2] >= want.minL && info.size[2] <= want.maxL, `${id} length ${info.size[2].toFixed(2)}`);
    assert.ok(info.size[0] >= want.minW && info.size[0] <= want.maxW, `${id} width ${info.size[0].toFixed(2)}`);
    assert.ok(info.size[1] >= want.minH && info.size[1] <= want.maxH, `${id} height ${info.size[1].toFixed(2)}`);
    assert.ok(info.outwardShare > 0.65, `${id} outward share ${info.outwardShare.toFixed(2)}`);

    const geo = modelGeometry(data);
    const lamp = geo.getAttribute('lamp');
    const mask = geo.userData.lampMask;
    assert.ok(mask && mask.length === geo.getAttribute('position').count);
    let heads = 0;
    let tails = 0;
    let signs = 0;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 1) heads++;
      else if (mask[i] === 2) tails++;
      else if (lamp.getX(i) + lamp.getY(i) + lamp.getZ(i) > 0.2) signs++;
    }
    assert.ok(heads > 0 && tails > 0, `${id} must have head and tail lamps`);
    if (id === 'police-gt') {
      assert.equal(geo.userData.bars?.length, 2, 'RAIJIN must have two light bars');
      assert.ok(Math.abs(geo.userData.bars[0][2] - geo.userData.bars[1][2]) > 0.35, 'RAIJIN bars must be separated');
    } else if (id === 'police-stealth') {
      assert.equal(geo.userData.bars?.length, 1, 'KAGE has hidden grille strobe lenses');
      assert.ok(geo.userData.bars[0][1] < 0.5, 'KAGE lenses sit in the grille, not on the roof');
    } else if (id === 'police-swat' || id === 'police-apc') {
      assert.ok(signs > 0, `${id} glowing weapon sign vertices must write into lamp attribute`);
    }
    geo.dispose();
  }
});

test('tier accessory meshes for all five base kinds are finite, outward-wound, bounded, and grow across tiers 1..3', () => {
  assert.equal(tierAccessoryModel('police', 0), null);
  assert.equal(tierAccessoryModel('police-swat', 3), null);

  for (const id of BASE_UNIT_IDS) {
    const spec = TIER_SPECS[id];
    assert.ok(spec, `missing TIER_SPECS for ${id}`);
    const m1 = tierAccessoryModel(id, 1);
    const m2 = tierAccessoryModel(id, 2);
    const m3 = tierAccessoryModel(id, 3);
    assert.ok(m1 && m2 && m3);

    const i1 = inspectModel(m1);
    const i2 = inspectModel(m2);
    const i3 = inspectModel(m3);

    assert.ok(i1.tris > 100 && i1.tris < i2.tris && i2.tris < i3.tris && i3.tris < 3000, `${id} tris ${i1.tris}/${i2.tris}/${i3.tris}`);
    assert.ok(i1.volume > 0 && i2.volume > 0 && i3.volume > 0, `${id} closed boxes must have positive outward volume`);
    assert.ok(i1.hi[2] > spec.halfZ + 0.1, `${id} push bar extends ahead of nose`);
    assert.ok(i1.lo[1] >= 0.15, `${id} push bar stays off ground`);
    assert.ok(i2.hi[1] > spec.roofY + 0.1 && i2.hi[1] > i1.hi[1], `${id} tier 2 adds roof pods`);
    assert.ok(i3.hi[0] >= spec.stripeX, `${id} tier 3 red stripe reaches flank width`);

    const g3 = modelGeometry(m3);
    const lamp = g3.getAttribute('lamp');
    const mask = g3.userData.lampMask;
    let redGlow = 0;
    for (let i = 0; i < mask.length; i++) {
      assert.equal(mask[i], 0, 'tier accessory must not register as head/tail lamp');
      if (lamp.getX(i) > 0.8 && lamp.getY(i) < 0.3) redGlow++;
    }
    assert.ok(redGlow > 0, `${id} tier 3 red stripe must glow in lamp attribute`);
    g3.dispose();
  }
});

test('stealth blackout at 60 m, 10-kind HUD counter with tier colors, voices, and heavy blasts', () => {
  const kage = { kind: UNIT_BY_ID.get('police-stealth'), x: 0, z: 61 };
  assert.equal(stealthDark(kage, { x: 0, z: 0 }), true, 'KAGE dark past 60 m');
  assert.equal(stealthDark({ ...kage, z: 60 }, { x: 0, z: 0 }), false, 'KAGE lights on at 60 m');
  assert.equal(stealthDark({ ...kage, z: 25 }, { x: 0, z: 0 }), false, 'KAGE lights on inside 60 m');
  assert.equal(stealthDark({ kind: UNIT_BY_ID.get('police-gt'), x: 0, z: 200 }, { x: 0, z: 0 }), false, 'non-stealth never blacks out');

  assert.equal(KIND_ROW.length, 10);
  const hud6 = layoutPursuit({ state: 'pursuit', heat: 6, evade: 0, cooldown: 0, bust: 0, units: 5, heli: false, bounty: 0, time: 10, byKind: { police: 2, 'police-swat': 2 } });
  assert.equal(hud6.tier, 1);
  assert.equal(hud6.kinds.find((k) => k.kind === 'police').tier, 1);
  assert.ok(hud6.kinds.find((k) => k.kind === 'police').color.startsWith('#'));
  assert.equal(hud6.kinds.find((k) => k.kind === 'police-swat').tier, 0);
  assert.equal(hud6.kinds.find((k) => k.kind === 'police-swat').color, '');

  const hud10 = layoutPursuit({ state: 'pursuit', heat: 10, evade: 0, cooldown: 0, bust: 0, units: 10, heli: true, bounty: 0, time: 10, byKind: { 'police-int': 2, 'police-shogun': 1 } });
  assert.equal(hud10.tier, 3);
  assert.equal(hud10.kinds.find((k) => k.kind === 'police-int').tier, 3);
  assert.notEqual(hud10.kinds.find((k) => k.kind === 'police-int').color, hud6.kinds.find((k) => k.kind === 'police').color);
  assert.equal(hud10.kinds.find((k) => k.kind === 'police-shogun').n, 1);
  assert.equal(hud10.kinds.find((k) => k.kind === 'police-shogun').tier, 0);

  assert.equal(voiceOf('police-swat').engine, 'diesel');
  assert.equal(voiceOf('police-gt').engine, 'i6tt');
  assert.equal(voiceOf('police-stealth').engine, 'rotary');
  assert.equal(voiceOf('police-apc').engine, 'diesel');
  assert.equal(voiceOf('police-shogun').engine, 'v8');
  assert.equal(blastKindOf('police-swat'), 'heavy');
  assert.equal(blastKindOf('police-apc'), 'heavy');
});

test('what a review found: roadblocks one gets past, no fire on top of a lock, no empty boxes, dark means quiet', async () => {
  const { blockKind } = await import('../src/police/roadblock.js');
  const { sirenVoices } = await import('../src/audio/siren.js');
  const { blow } = await import('../src/vehicles/damage.js');
  const { UNIT_KINDS: all, UNIT_BY_ID: byId } = await import('../src/police/units.js');
  const { readFileSync } = await import('node:fs');
  for (const heat of [5, 6, 9, 10]) {
    for (const halfW of [5.6, 6, 6.4, 7, 10.2]) {
      for (const n of [2, 3]) {
        const id = blockKind(heat, { units: Array(n).fill({}), halfW });
        const slot = (halfW * 2) / (n + 1);
        const { length } = byId.get(id);
        if (id !== 'police-heavy') assert.ok(slot - (length - slot) / 2 >= 2.8 && length - slot <= 1.41, `${id} by ${n} on ${halfW}`);
      }
    }
  }
  assert.equal(blockKind(9, { units: [{}, {}], halfW: 10.2 }), 'police-apc');
  assert.equal(blockKind(6, { units: [{}, {}, {}], halfW: 10.2 }), 'police-swat');
  const boxes = readFileSync(new URL('../src/race/boxes.js', import.meta.url), 'utf8');
  for (const k of all) assert.ok(new RegExp(`'?${k.id}'?: \\[`).test(boxes), `${k.id} may lose a box`);
  const kage = { id: 1, kind: byId.get('police-stealth'), pursuit: 'chase', mode: 'drive', x: 0, z: -150, vx: 0, vz: 40 };
  const me = { x: 0, z: 0, vx: 0, vz: 40, yaw: 0 };
  assert.equal(sirenVoices([kage], me, 1).length, 0);
  assert.equal(sirenVoices([{ ...kage, z: -40 }], me, 1).length, 1);
  const s = { x: 0, z: 0, hull: 1, run: { shield: 45, armor: 1 }, shieldIn: 0 };
  blow(s, 0.0045, true);
  assert.equal(s.shieldIn, 0, 'fire does not cost the shield');
  assert.ok(s.hull < 1);
});
