import test from 'node:test';
import { levelOf } from '../src/weapons/levels.js';
import { noMods } from '../src/race/items.js';
import assert from 'node:assert/strict';
import {
  Arsenal,
  MAX_BARS,
  PLAYER_SLOTS,
  POLICE_WEAPONS,
  RACER_WEAPONS,
  START_BARS,
  WEAPONS,
  racerHas,
  racerKit,
  racerWeaponOf,
} from '../src/weapons/arsenal.js';

function findRacerId(want, forbid = [], start = 1) {
  for (let id = start; id < start + 10000; id++) {
    if (want && !racerHas(id, want)) continue;
    if (forbid.some((w) => racerHas(id, w))) continue;
    return id;
  }
  throw new Error(`no racer id with ${want}`);
}

const EMP_ID = findRacerId('emp', ['shockwave', 'pulse', 'jammer', 'turbo']);
const SW_ID = findRacerId('shockwave', ['emp', 'pulse', 'jammer', 'turbo']);
const MINE_ID = findRacerId('mine', ['emp', 'shockwave', 'pulse', 'oil', 'jammer']);
const MINE_ID2 = findRacerId('mine', ['emp', 'shockwave', 'pulse', 'oil', 'jammer'], MINE_ID + 1);
const TURBO_ID = findRacerId('turbo', ['emp', 'shockwave', 'pulse', 'oil', 'mine']);
const OIL_ID = findRacerId('oil', ['emp', 'shockwave', 'pulse', 'mine', 'turbo']);
const JAM_ID = findRacerId('jammer', ['emp', 'shockwave', 'pulse', 'oil', 'mine']);
const PULSE_ID = findRacerId('pulse', ['emp', 'shockwave', 'jammer', 'turbo']);

function makePlayer(over = {}) {
  return { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0, ...over };
}

function makeCar(id, over = {}) {
  return {
    id,
    x: 0,
    z: 30,
    vx: 0,
    vz: 0,
    yaw: 0,
    mass: 1500,
    unit: true,
    racer: false,
    kind: 'police',
    slot: null,
    clear: true,
    hostile: 0,
    quarry: null,
    chasedBy: null,
    ...over,
  };
}

function makeRacer(id, over = {}) {
  return makeCar(id, {
    unit: false,
    racer: true,
    kind: 'rv-hayate',
    ...over,
  });
}

function makeScene(over = {}) {
  return {
    player: makePlayer(),
    fire: [false, false, false, false, false],
    cars: [],
    helis: [],
    heat: 5,
    chase: 'pursuit',
    chaseTime: 20,
    rally: false,
    duel: null,
    duelTime: 0,
    ...over,
  };
}

function stepFor(arsenal, duration, dt, sceneFn) {
  const n = Math.round(duration / dt);
  const all = [];
  let view = null;
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    const res = arsenal.step(dt, sceneFn(i, t));
    for (const e of res.effects) all.push({ t: t + dt, ...e });
    view = res.view;
  }
  return { effects: all, view };
}

function near(a, b, tol = 1e-6, msg = '') {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
}

test('defaults carry all five weapons, cap charge at 3 and reset cleanly', () => {
  const a = new Arsenal();
  assert.deepEqual(a.slots, ['emp', 'shockwave', 'mine', 'turbo', 'jammer']);
  assert.deepEqual(PLAYER_SLOTS, ['emp', 'shockwave', 'mine', 'turbo', 'jammer']);
  assert.equal(a.bars, START_BARS);
  assert.equal(START_BARS, 1);
  assert.equal(MAX_BARS, 3);

  a.earn(1.5);
  near(a.bars, 2.5);
  a.earn(-5);
  near(a.bars, 2.5);
  a.earn(10);
  near(a.bars, 3);

  const res = a.step(1 / 60, makeScene({ fire: [false, false, true, false, false] }));
  assert.equal(res.view.slots.length, 5);
  assert.equal(res.view.mines.length, 1);
  near(res.view.bars, 2.5);

  a.reset();
  const after = a.step(1 / 60, makeScene());
  near(after.view.bars, 1);
  assert.equal(after.view.mines.length, 0);
  for (let i = 0; i < 5; i++) assert.equal(after.view.slots[i].rest, 0);
  assert.equal(after.view.slots[0].lock, null);
  assert.equal(after.view.stalled, false);
  assert.equal(after.playerBoost, 0);
  assert.equal(after.jam, 0);
  assert.equal(after.view.jamming, 0);
});

test('all three slots fire independently and share the charge pool safely', () => {
  const a = new Arsenal();
  a.earn(1);
  const unit = makeCar(1, { z: 20 });
  const r0 = a.step(1 / 60, makeScene({ fire: [true, false, false], cars: [unit] }));
  assert.equal(r0.view.slots[0].lock?.id, 1);
  assert.equal(r0.view.slots[1].ready, true);
  assert.equal(r0.view.slots[2].ready, true);

  const r1 = a.step(1 / 60, makeScene({ fire: [false, true, false], cars: [unit] }));
  assert.ok(r1.effects.some((e) => e.type === 'push' && e.id === 1 && e.by === 'player'));
  near(r1.view.bars, 1);
  assert.equal(r1.view.slots[0].lock?.id, 1);
  near(r1.view.slots[1].rest, WEAPONS.shockwave.rest);

  const r2 = a.step(1 / 60, makeScene({ fire: [false, false, true], cars: [unit] }));
  assert.equal(r2.view.mines.length, 1);
  near(r2.view.bars, 0.5);
  near(r2.view.slots[2].rest, WEAPONS.mine.rest);

  const run = stepFor(a, 1.0, 1 / 60, () => makeScene({ cars: [unit] }));
  assert.equal(run.effects.filter((e) => e.type === 'stall').length, 0);
  near(run.view.bars, 0.5);
});

test('player EMP range, cone, clear line, racer locking and duel rival priority', () => {
  const a = new Arsenal();
  const rad185 = (18.5 * Math.PI) / 180;
  const bad = [
    makeCar(1, { z: 90.5 }),
    makeCar(2, { x: Math.sin(rad185) * 40, z: Math.cos(rad185) * 40 }),
    makeCar(3, { z: 30, clear: false }),
    makeCar(5, { z: 15, unit: false, racer: false }),
  ];
  const miss = a.step(1 / 60, makeScene({ fire: [true, false, false], cars: bad }));
  assert.equal(miss.view.slots[0].lock, null);
  near(miss.view.bars, 1);
  near(miss.view.slots[0].rest, WEAPONS.emp.failRest);

  const restCheck = a.step(0.5, makeScene({ fire: [true, false, false], cars: [makeCar(9, { z: 30 })] }));
  assert.equal(restCheck.view.slots[0].lock, null);
  assert.equal(restCheck.view.slots[0].ready, false);

  a.step(0.2, makeScene({ cars: [makeCar(9, { z: 30 })] }));
  const far = makeCar(10, { z: 90 });
  const nearCar = makeCar(11, { x: Math.sin((17.5 * Math.PI) / 180) * 50, z: Math.cos((17.5 * Math.PI) / 180) * 50 });
  const lockStart = a.step(1 / 60, makeScene({ fire: [true, false, false], cars: [far, nearCar] }));
  assert.equal(lockStart.view.slots[0].lock?.id, 11);

  a.reset();
  const nonJamRacer = findRacerId(null, ['jammer'], 13);
  const nearUnit = makeCar(12, { z: 20 });
  const racer = makeRacer(nonJamRacer, { z: 30 });
  const lockUnit = a.step(1 / 60, makeScene({ fire: [true, false, false], cars: [nearUnit, racer] }));
  assert.equal(lockUnit.view.slots[0].lock?.id, 12);

  a.reset();
  const lockRacer = a.step(1 / 60, makeScene({ fire: [true, false, false], duel: nonJamRacer, duelTime: 5, cars: [nearUnit, racer] }));
  assert.equal(lockRacer.view.slots[0].lock?.id, nonJamRacer);
  const finish = stepFor(a, 0.95, 1 / 60, () => makeScene({ duel: nonJamRacer, duelTime: 5, cars: [nearUnit, racer] }));
  assert.ok(finish.effects.some((e) => e.type === 'stall' && e.id === nonJamRacer && e.by === 'player'));

  a.reset();
  const rotatedPlayer = makePlayer({ yaw: Math.PI / 2 });
  const eastTarget = makeCar(20, { x: 89.5, z: 0 });
  const rotLock = a.step(1 / 60, makeScene({ player: rotatedPlayer, fire: [true, false, false], cars: [eastTarget] }));
  assert.equal(rotLock.view.slots[0].lock?.id, 20);
});

test('player EMP lock time, grace period, auto fire and helicopter targeting', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const unit = makeCar(1, { z: 50 });

  const start = a.step(dt, makeScene({ fire: [true, false, false], cars: [unit] }));
  assert.equal(start.view.slots[0].lock?.id, 1);
  assert.ok(start.view.slots[0].lock.progress > 0);
  near(start.view.bars, 1);

  const mid = stepFor(a, 0.35, dt, () => makeScene({ cars: [{ ...unit, clear: false }] }));
  assert.equal(mid.view.slots[0].lock?.id, 1);

  const finish = stepFor(a, 0.6, dt, () => makeScene({ cars: [unit] }));
  const stall = finish.effects.find((e) => e.type === 'stall');
  const dmg = finish.effects.find((e) => e.type === 'damage');
  assert.ok(stall && stall.id === 1 && stall.time === 3.5 && stall.by === 'player');
  assert.ok(dmg && dmg.id === 1 && dmg.damage === 30 && dmg.by === 'player');
  near(finish.view.bars, 0);
  assert.equal(finish.view.slots[0].lock, null);

  a.reset();
  a.step(dt, makeScene({ fire: [true, false, false], cars: [unit] }));
  const broke = stepFor(a, 0.4, dt, () => makeScene({ cars: [{ ...unit, clear: false }] }));
  assert.equal(broke.view.slots[0].lock, null);
  near(broke.view.bars, 1);
  assert.ok(broke.view.slots[0].rest > 0.5 && broke.view.slots[0].rest <= 0.6);

  a.reset();
  const heli = { id: 'h1', x: 0, z: 115, clear: true };
  const lowHeat = a.step(dt, makeScene({ heat: 2, fire: [true, false, false], helis: [heli] }));
  assert.equal(lowHeat.view.slots[0].lock, null);

  a.reset();
  a.step(dt, makeScene({ heat: 3, fire: [true, false, false], helis: [heli] }));
  const heliRun = stepFor(a, 0.95, dt, () => makeScene({ heat: 3, helis: [heli] }));
  const hit = heliRun.effects.find((e) => e.type === 'heliHit');
  assert.ok(hit && hit.id === 'h1' && hit.time === 2.5 && hit.kill === false && hit.by === 'player');
  const heliFx = heliRun.effects.find((e) => e.type === 'fx' && e.kind === 'emp');
  assert.ok(heliFx && heliFx.to === 'h1' && heliFx.heli === true);
  near(heliRun.view.bars, 0);

  a.reset();
  a.step(dt, makeScene({ fire: [true, false, false], cars: [unit] }));
  const gone = a.step(dt, makeScene({ cars: [] }));
  assert.equal(gone.view.slots[0].lock, null);
  near(gone.view.bars, 1);
  near(gone.view.slots[0].rest, WEAPONS.emp.failRest);
});

test('shockwave push falloff, mass clamping, lean spin, civilians and radius', () => {
  const a = new Arsenal();
  const cars = [
    makeCar('near', { x: 0, z: 0, yaw: 0.2, mass: 1500 }),
    makeCar('mid', { x: 0, z: 11, yaw: -0.2, mass: 1500 }),
    makeCar('edge', { x: 0, z: 22, yaw: 0.1, mass: 1500 }),
    makeCar('out', { x: 0, z: 22.1, mass: 1500 }),
    makeCar('light', { x: 0, z: 11, mass: 500 }),
    makeCar('heavy', { x: 0, z: 11, mass: 4000 }),
    makeCar('civ', { x: 0, z: 11, unit: false, racer: false, mass: 1500 }),
    makeCar('racer', { x: 0, z: 11, unit: false, racer: true, mass: 1500 }),
  ];

  const res = a.step(1 / 60, makeScene({ fire: [false, true, false], cars }));
  near(res.view.bars, 0);
  near(res.view.slots[1].rest, WEAPONS.shockwave.rest);

  const byId = new Map(res.effects.filter((e) => e.type === 'push').map((e) => [e.id, e]));
  assert.equal(byId.has('out'), false);
  near(byId.get('near').dvz, 14, 1e-6, 'near push');
  near(byId.get('near').damage, 45, 1e-6, 'near damage');
  near(byId.get('near').spin, 2.5, 1e-6, 'near spin left');
  near(byId.get('mid').dvz, 9, 1e-6, 'mid push');
  near(byId.get('mid').damage, 27.5, 1e-6, 'mid damage');
  assert.ok(byId.get('mid').spin < 0, 'negative lean spins negative');
  near(byId.get('edge').dvz, 4, 1e-6, 'edge push');
  near(byId.get('edge').damage, 10, 1e-6, 'edge damage');
  near(byId.get('light').dvz, 9 * 1.4, 1e-6, 'light mass clamped to 1.4');
  near(byId.get('heavy').dvz, 9 * 0.5, 1e-6, 'heavy mass clamped to 0.5');
  near(byId.get('civ').dvz, 9 * 0.4, 1e-6, 'civilian gets 40% push');
  assert.equal(byId.get('civ').damage, 0, 'civilian takes no damage');
  near(byId.get('racer').dvz, 9, 1e-6, 'racer gets full push');
  near(byId.get('racer').damage, 27.5, 1e-6, 'racer takes full damage');
});

test('player stun mine placement, arming, cap, life, trigger and splash', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  a.earn(2);

  const drop = a.step(dt, makeScene({ fire: [false, false, true], player: makePlayer({ x: 10, z: 20, yaw: Math.PI / 2 }) }));
  assert.equal(drop.view.mines.length, 1);
  near(drop.view.mines[0].x, 6);
  near(drop.view.mines[0].z, 20);
  assert.equal(drop.view.mines[0].armed, false);
  assert.equal(drop.view.mines[0].by, 'player');
  near(drop.view.bars, 2.5);
  near(drop.view.slots[2].rest, WEAPONS.mine.rest);

  const preArm = stepFor(a, 0.5, dt, () => makeScene({
    cars: [makeCar('u', { x: 6, z: 20 })],
  }));
  assert.equal(preArm.effects.filter((e) => e.type === 'slow').length, 0);
  assert.equal(preArm.view.mines[0].armed, false);

  const armed = a.step(0.15, makeScene({
    player: makePlayer({ x: 6, z: 20 }),
    cars: [makeCar('civ', { x: 6, z: 20, unit: false, racer: false })],
  }));
  assert.equal(armed.effects.filter((e) => e.type === 'slow').length, 0);
  assert.equal(armed.view.mines.length, 1);
  assert.equal(armed.view.mines[0].armed, true);

  const boom = a.step(dt, makeScene({
    cars: [
      makeCar('hit', { x: 8.5, z: 20 }),
      makeCar('splash', { x: 12, z: 20, unit: false, racer: true }),
      makeCar('civ', { x: 7, z: 20, unit: false, racer: false }),
      makeCar('far', { x: 12.2, z: 20 }),
    ],
  }));
  const pushes = boom.effects.filter((e) => e.type === 'push');
  const direct = pushes.find((e) => e.id === 'hit');
  const splash = pushes.find((e) => e.id === 'splash');
  assert.equal(boom.effects.filter((e) => e.type === 'slow').length, 0);
  assert.equal(boom.effects.filter((e) => e.type === 'stall').length, 0);
  assert.ok(direct && direct.damage === WEAPONS.mine.damage && direct.lift === 11 && direct.by === 'player');
  near(direct.dvx, 3, 1e-6);
  near(direct.dvz, 0, 1e-6);
  assert.ok(splash && splash.damage === 25 && splash.by === 'player');
  near(splash.dvx, 7, 1e-6);
  near(splash.dvz, 0, 1e-6);
  assert.equal(pushes.length, 2);
  assert.equal(boom.view.mines.length, 0);

  a.reset();
  a.earn(2);
  for (let i = 0; i < 5; i++) {
    a.step(0.5, makeScene({ fire: [false, false, true], player: makePlayer({ x: i * 10, z: 0 }) }));
  }
  assert.equal(a.step(dt, makeScene()).view.mines.length, 4);
  const xs = a.step(dt, makeScene()).view.mines.map((m) => m.x);
  assert.deepEqual(xs, [10, 20, 30, 40]);

  const expired = stepFor(a, 25, 0.5, () => makeScene());
  assert.equal(expired.view.mines.length, 0);
});

test('police EMP heat, cone, threat, shockwave break, stall, peace and cooldown', () => {
  const dt = 1 / 60;
  const unmarked = (over = {}) => makeCar('u1', { kind: 'police-fast', x: 0, z: -40, yaw: 0, ...over });

  const a = new Arsenal();
  assert.equal(a.step(dt, makeScene({ heat: 2, cars: [unmarked()] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, chaseTime: 9.9, cars: [unmarked()] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, chase: 'cooldown', cars: [unmarked()] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, rally: true, cars: [unmarked()] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, cars: [makeCar('c1', { kind: 'police', x: 0, z: -40 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, cars: [unmarked({ z: 40, yaw: Math.PI })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, cars: [unmarked({ z: -61 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 3, cars: [unmarked({ z: -40, clear: false })] })).view.threat, null);
  const rad15 = (15 * Math.PI) / 180;
  assert.equal(a.step(dt, makeScene({ heat: 3, cars: [unmarked({ x: Math.sin(rad15) * 40, z: -Math.cos(rad15) * 40 })] })).view.threat, null);

  const u1 = unmarked({ id: 'u1' });
  const u2 = unmarked({ id: 'u2', z: -50 });
  const first = a.step(dt, makeScene({ heat: 3, cars: [u1, u2] }));
  assert.ok(first.view.threat);
  assert.equal(first.view.threat.kind, 'emp');
  assert.equal(first.view.threat.from, 'u1');
  assert.equal(first.view.threat.by, 'police');

  const grace = stepFor(a, 0.25, dt, () => makeScene({ heat: 3, cars: [{ ...u1, clear: false }, u2] }));
  assert.equal(grace.view.threat?.from, 'u1');

  const brokeBySw = a.step(dt, makeScene({ heat: 3, fire: [false, true, false], cars: [u1, u2] }));
  assert.equal(brokeBySw.view.threat, null);

  a.reset();
  a.step(dt, makeScene({ heat: 3, fire: [true, false, false], cars: [makeCar('t', { z: 30 }), u1] }));
  const hit = stepFor(a, 1.8, dt, () => makeScene({ heat: 3, cars: [makeCar('t', { z: 30 }), u1] }));
  const pStall = hit.effects.find((e) => e.type === 'playerStall');
  assert.ok(pStall && pStall.time === 3.4 && pStall.by === 'police');
  assert.equal(hit.view.stalled, true);
  assert.equal(hit.view.slots[0].lock, null);
  assert.equal(hit.view.slots[0].ready, false);
  assert.equal(hit.view.slots[1].ready, false);
  assert.equal(hit.view.slots[2].ready, false);

  const blocked = a.step(dt, makeScene({ heat: 3, fire: [false, true, false], cars: [makeCar('t', { z: 30 })] }));
  assert.equal(blocked.effects.filter((e) => e.type === 'push').length, 0);

  const afterStall = stepFor(a, 3.5, dt, () => makeScene({ heat: 3, cars: [u1] }));
  assert.equal(afterStall.view.stalled, false);
  assert.equal(afterStall.view.threat, null);

  const cdRun = stepFor(a, 10.3, 0.1, () => makeScene({ heat: 3, cars: [u1] }));
  assert.equal(cdRun.view.threat, null);
  const relock = a.step(0.3, makeScene({ heat: 3, cars: [u1] }));
  assert.equal(relock.view.threat?.kind, 'emp');
});

test('police stun mines obey heat, slot, 45 m or 1.2 s rule, cap, cooldown and peace', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const frontUnit = (id, z, over = {}) => makeCar(id, { slot: 'front', x: 0, z, yaw: 0, ...over });

  assert.equal(a.step(dt, makeScene({ heat: 3, cars: [frontUnit('f1', 70)] })).view.mines.length, 0);
  assert.equal(a.step(dt, makeScene({ heat: 4, cars: [frontUnit('f1', 70, { slot: 'row' })] })).view.mines.length, 0);
  assert.equal(a.step(dt, makeScene({ heat: 4, cars: [frontUnit('f1', 48)] })).view.mines.length, 0);
  assert.equal(
    a.step(dt, makeScene({ heat: 4, player: makePlayer({ speed: 50 }), cars: [frontUnit('f1', 63)] })).view.mines.length,
    0,
  );

  const dropped1 = a.step(dt, makeScene({ heat: 4, player: makePlayer({ speed: 50 }), cars: [frontUnit('f1', 64)] }));
  assert.equal(dropped1.view.mines.length, 1);
  assert.equal(dropped1.view.mines[0].by, 'police');
  near(dropped1.view.mines[0].z, 60);

  const tooSoon = stepFor(a, 8.8, 0.1, () => makeScene({ heat: 4, cars: [frontUnit('f2', 80)] }));
  assert.equal(tooSoon.view.mines.length, 1);

  const dropped2 = a.step(0.3, makeScene({ heat: 4, cars: [frontUnit('f2', 80)] }));
  assert.equal(dropped2.view.mines.length, 2);

  const capped = stepFor(a, 10, 0.5, () => makeScene({ heat: 4, cars: [frontUnit('f3', 100)] }));
  assert.equal(capped.view.mines.length, 2);

  const paused = a.step(dt, makeScene({ heat: 4, chase: 'cooldown', player: makePlayer({ x: 0, z: 60 }) }));
  assert.equal(paused.effects.filter((e) => e.type === 'playerSlow').length, 0);
  assert.equal(paused.view.mines.length, 2);

  const rallyPaused = a.step(dt, makeScene({ heat: 4, rally: true, player: makePlayer({ x: 0, z: 60 }) }));
  assert.equal(rallyPaused.effects.filter((e) => e.type === 'playerSlow').length, 0);
  assert.equal(rallyPaused.view.mines.length, 2);

  const ended = a.step(dt, makeScene({ heat: 4, chase: null, player: makePlayer({ x: 0, z: 60 }) }));
  assert.equal(ended.view.mines.length, 0);

  a.reset();
  a.step(dt, makeScene({ heat: 4, player: makePlayer({ speed: 0 }), cars: [frontUnit('f1', 50)] }));
  const hit = a.step(0.6, makeScene({ heat: 5, player: makePlayer({ x: 0, z: 46 }), cars: [makeCar('u', { kind: 'police-fast', z: 10 })] }));
  const blast = hit.effects.find((e) => e.type === 'playerBlast');
  assert.ok(blast && blast.hull === 0.03 && blast.by === 'police');
  assert.equal(hit.effects.filter((e) => e.type === 'playerSlow').length, 0);
  assert.equal(hit.view.threat, null);

  const peace = stepFor(a, 4.9, 0.1, () => makeScene({ heat: 5, player: makePlayer({ x: 0, z: 46 }), cars: [makeCar('u', { kind: 'police-fast', z: 10 })] }));
  assert.equal(peace.view.threat, null);

  const resume = a.step(0.2, makeScene({ heat: 5, player: makePlayer({ x: 0, z: 46 }), cars: [makeCar('u', { kind: 'police-fast', z: 10 })] }));
  assert.equal(resume.view.threat?.kind, 'emp');
});

test('police Rhino shockwave requires heat 5 and 13 m, breaks after 0.45 s or as the player leaves, reaches 18 m and rests 16 s', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const rhino = (over = {}) => makeCar('r1', { kind: 'police-heavy', slot: 'door', x: -6, z: 0, yaw: 0, ...over });

  assert.equal(a.step(dt, makeScene({ heat: 4, cars: [rhino()] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 5, cars: [rhino({ kind: 'police' })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 5, cars: [rhino({ x: -13.5 })] })).view.threat, null);

  const charge = a.step(dt, makeScene({ heat: 5, cars: [rhino()] }));
  assert.equal(charge.view.threat?.kind, 'shockwave');
  assert.equal(charge.view.threat?.from, 'r1');
  assert.equal(charge.view.threat?.by, 'police');

  const blast = stepFor(a, 0.45, dt, () => makeScene({ heat: 5, cars: [rhino()] }));
  const push = blast.effects.find((e) => e.type === 'playerPush');
  assert.ok(push && push.by === 'police');
  near(push.dvx, 8, 1e-6);
  near(push.dvz, 0, 1e-6);
  assert.equal(blast.view.threat, null);

  const noRepeat = stepFor(a, 15.8, 0.1, () => makeScene({ heat: 5, cars: [rhino({ slot: 'bumper' })] }));
  assert.equal(noRepeat.view.threat, null);
  const again = a.step(0.3, makeScene({ heat: 5, cars: [rhino({ slot: 'bumper' })] }));
  assert.equal(again.view.threat?.kind, 'shockwave');

  a.reset();
  a.step(dt, makeScene({ heat: 5, cars: [rhino()] }));
  const dodged = stepFor(a, 0.75, dt, () => makeScene({
    heat: 5,
    player: makePlayer({ x: 20, z: 0 }),
    cars: [rhino(), makeCar('u', { kind: 'police-fast', x: 20, z: -30 })],
  }));
  assert.equal(dodged.effects.filter((e) => e.type === 'playerPush').length, 0);
  assert.equal(dodged.view.threat?.kind, 'emp');
});

test('racerKit deals two distinct weapons across all seven and racer EMP checks hostility, range, cone, lock, stall, break and rest', () => {
  assert.equal('chain' in WEAPONS, false);
  assert.equal('chain' in RACER_WEAPONS, false);
  assert.deepEqual(RACER_WEAPONS.list, ['emp', 'shockwave', 'mine', 'turbo', 'oil', 'jammer', 'pulse']);
  const counts = Object.fromEntries(RACER_WEAPONS.list.map((w) => [w, 0]));
  for (let id = 0; id < 200; id++) {
    const kit = racerKit(id);
    assert.equal(kit.length, 2);
    assert.notEqual(kit[0], kit[1], `duplicate weapon on racer ${id}`);
    assert.equal(racerWeaponOf(id), kit[0]);
    counts[kit[0]]++;
    counts[kit[1]]++;
  }
  for (const w of RACER_WEAPONS.list) {
    const share = counts[w] / 200;
    assert.ok(share >= 0.18 && share <= 0.42, `${w} share ${share} out of [0.18, 0.42]`);
  }

  const dt = 1 / 60;
  const a = new Arsenal();
  const empRacer = (over = {}) => makeRacer(EMP_ID, { x: 0, z: -30, yaw: 0, hostile: 25, ...over });

  assert.equal(a.step(dt, makeScene({ chase: null, cars: [empRacer({ hostile: 0 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [empRacer({ z: -7 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [empRacer({ z: -56 })] })).view.threat, null);
  const rad15 = (15 * Math.PI) / 180;
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [empRacer({ x: Math.sin(rad15) * 30, z: -Math.cos(rad15) * 30 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [empRacer({ clear: false })] })).view.threat, null);

  const lock = a.step(dt, makeScene({ chase: null, cars: [empRacer()] }));
  assert.equal(lock.view.threat?.kind, 'emp');
  assert.equal(lock.view.threat?.by, 'racer');
  assert.equal(lock.view.threat?.from, EMP_ID);

  const broke = a.step(dt, makeScene({ chase: null, fire: [false, true, false], cars: [empRacer()] }));
  assert.equal(broke.view.threat, null);

  const resting = stepFor(a, 13.8, 0.1, () => makeScene({ chase: null, cars: [empRacer()] }));
  assert.equal(resting.view.threat, null);
  const relock = a.step(0.3, makeScene({ chase: null, cars: [empRacer()] }));
  assert.equal(relock.view.threat?.kind, 'emp');

  a.reset();
  const hit = stepFor(a, 1.65, dt, () => makeScene({ chase: null, cars: [empRacer()] }));
  const stall = hit.effects.find((e) => e.type === 'playerStall');
  assert.ok(stall && stall.time === 3.4 && stall.by === 'racer');
  const fx = hit.effects.find((e) => e.type === 'fx' && e.kind === 'emp');
  assert.ok(fx && fx.by === 'racer');
  assert.equal(hit.view.stalled, true);

  const cdWait = stepFor(a, 13.8, 0.1, () => makeScene({ chase: null, cars: [empRacer()] }));
  assert.equal(cdWait.view.threat, null);
  assert.equal(a.step(0.3, makeScene({ chase: null, cars: [empRacer()] })).view.threat?.by, 'racer');
});

test('racer shockwave triggers at 13 m, charges 0.45 s, pushes 8 m/s within 18 m and rests 16 s', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const swRacer = (over = {}) => makeRacer(SW_ID, { x: -10, z: 0, yaw: 0, hostile: 25, ...over });

  assert.equal(a.step(dt, makeScene({ chase: null, cars: [swRacer({ x: -13.5 })] })).view.threat, null);
  const start = a.step(dt, makeScene({ chase: null, cars: [swRacer()] }));
  assert.equal(start.view.threat?.kind, 'shockwave');
  assert.equal(start.view.threat?.by, 'racer');
  assert.ok(start.effects.some((e) => e.type === 'fx' && e.kind === 'shockwaveCharge' && e.by === 'racer'));

  const blast = stepFor(a, 0.47, dt, () => makeScene({ chase: null, cars: [swRacer({ x: -12 })] }));
  const push = blast.effects.find((e) => e.type === 'playerPush');
  assert.ok(push && push.by === 'racer');
  near(push.dvx, 8, 1e-6);
  near(push.dvz, 0, 1e-6);

  const cd = stepFor(a, 15.8, 0.1, () => makeScene({ chase: null, cars: [swRacer()] }));
  assert.equal(cd.view.threat, null);
  assert.equal(a.step(0.3, makeScene({ chase: null, cars: [swRacer()] })).view.threat?.kind, 'shockwave');

  a.reset();
  a.step(dt, makeScene({ chase: null, cars: [swRacer()] }));
  const escaped = stepFor(a, 0.65, dt, () => makeScene({ chase: null, player: makePlayer({ x: 9, z: 0 }), cars: [swRacer()] }));
  assert.equal(escaped.effects.filter((e) => e.type === 'playerPush').length, 0);
});

test('racer mines check 30..120 m behind same way, drop 4 m behind, cap 2, live 20 s and rest 10 s', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const mineRacer = (id, z, over = {}) => makeRacer(id, { x: 0, z, yaw: 0, hostile: 25, ...over });

  assert.equal(a.step(dt, makeScene({ chase: null, cars: [mineRacer(MINE_ID, 29)] })).view.mines.length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [mineRacer(MINE_ID, 121)] })).view.mines.length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, player: makePlayer({ yaw: Math.PI }), cars: [mineRacer(MINE_ID, 60)] })).view.mines.length, 0);

  const drop1 = a.step(dt, makeScene({ chase: null, cars: [mineRacer(MINE_ID, 60)] }));
  assert.equal(drop1.view.mines.length, 1);
  assert.equal(drop1.view.mines[0].by, 'racer');
  near(drop1.view.mines[0].z, 56);

  const rest = stepFor(a, 9.8, 0.1, () => makeScene({ chase: null, cars: [mineRacer(MINE_ID, 80)] }));
  assert.equal(rest.view.mines.length, 1);

  const drop2 = a.step(0.3, makeScene({ chase: null, cars: [mineRacer(MINE_ID, 80)] }));
  assert.equal(drop2.view.mines.length, 2);

  const capped = a.step(dt, makeScene({ chase: null, cars: [mineRacer(MINE_ID2, 100)] }));
  assert.equal(capped.view.mines.length, 2);

  const gone = stepFor(a, 10.5, 0.5, () => makeScene({ chase: null }));
  assert.equal(gone.view.mines.length, 1);
  const allGone = stepFor(a, 10.5, 0.5, () => makeScene({ chase: null }));
  assert.equal(allGone.view.mines.length, 0);

  a.reset();
  a.step(dt, makeScene({ chase: null, cars: [mineRacer(MINE_ID, 60)] }));
  const hit = a.step(0.65, makeScene({ chase: null, player: makePlayer({ z: 56 }), cars: [] }));
  const blast = hit.effects.find((e) => e.type === 'playerBlast');
  assert.ok(blast && blast.hull === 0.03 && blast.by === 'racer');
  assert.equal(hit.effects.filter((e) => e.type === 'playerSlow').length, 0);
});

test('one incoming attack at a time and shared hitPeace across police and racers', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const policeEmp = makeCar(10, { kind: 'police-fast', x: 0, z: -40, yaw: 0 });
  const racerEmp = makeRacer(EMP_ID, { x: 0, z: -30, yaw: 0, hostile: 25 });

  const start = a.step(dt, makeScene({ heat: 3, cars: [policeEmp, racerEmp] }));
  assert.equal(start.view.threat?.by, 'police');
  assert.equal(start.view.charges.length, 1);

  const hit = stepFor(a, 1.85, dt, () => makeScene({ heat: 3, cars: [policeEmp, racerEmp] }));
  assert.ok(hit.effects.some((e) => e.type === 'playerStall' && e.by === 'police'));

  const peace = stepFor(a, 4.8, 0.1, () => makeScene({ heat: 3, cars: [policeEmp, racerEmp] }));
  assert.equal(peace.view.threat, null);

  const resume = a.step(0.3, makeScene({ heat: 3, cars: [policeEmp, racerEmp] }));
  assert.equal(resume.view.threat?.by, 'racer');
});

test('no racer or police weapon runs in a rally or in the first 3 s of a duel', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const racer = makeRacer(EMP_ID, { x: 0, z: -30, yaw: 0, hostile: 0 });
  const police = makeCar(10, { kind: 'police-fast', x: 0, z: -40, yaw: 0 });

  assert.equal(a.step(dt, makeScene({ rally: true, duel: EMP_ID, duelTime: 5, cars: [racer, police] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ duel: EMP_ID, duelTime: 0, cars: [racer, police] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ duel: EMP_ID, duelTime: 2.9, cars: [racer, police] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ heat: 2, chase: null, duel: EMP_ID, duelTime: 3.1, cars: [racer] })).view.threat?.by, 'racer');
});

test('racers and police fight each other with no damage or credit', () => {
  const dt = 1 / 60;
  const a = new Arsenal();

  const empRacer = makeRacer(EMP_ID, { x: 0, z: 0, yaw: 0, hostile: 0, chasedBy: 20 });
  const cop = makeCar(20, { kind: 'police', x: 0, z: 30, yaw: 0, quarry: EMP_ID });
  const r1 = stepFor(a, 1.65, dt, () => makeScene({ chase: null, cars: [empRacer, cop] }));
  const unitStall = r1.effects.find((e) => e.type === 'stall' && e.id === 20);
  assert.ok(unitStall && unitStall.time === 2.5 && unitStall.by === 'racer');
  assert.equal(r1.effects.filter((e) => e.type === 'damage').length, 0);

  a.reset();
  const swRacer = makeRacer(SW_ID, { x: 0, z: 0, yaw: 0, hostile: 0, chasedBy: 21 });
  const uNear = makeCar(21, { x: 0, z: 8, quarry: SW_ID });
  const uSide = makeCar(22, { x: 11, z: 0 });
  const r2 = stepFor(a, 0.65, dt, () => makeScene({ chase: null, cars: [swRacer, uNear, uSide] }));
  const pushes = r2.effects.filter((e) => e.type === 'push');
  assert.equal(pushes.length, 2);
  for (const p of pushes) {
    assert.equal(p.by, 'racer');
    assert.equal(p.damage, 0);
    near(Math.hypot(p.dvx, p.dvz), 8, 1e-6);
  }

  a.reset();
  const mineRacer = makeRacer(MINE_ID, { x: 0, z: 60, yaw: 0, hostile: 0, chasedBy: 23 });
  const chaser = makeCar(23, { x: 0, z: 10, yaw: 0, quarry: MINE_ID });
  const drop = a.step(dt, makeScene({ chase: null, cars: [mineRacer, chaser] }));
  assert.equal(drop.view.mines.length, 1);
  assert.equal(drop.view.mines[0].by, 'racer');
  const mineHit = a.step(0.65, makeScene({ chase: null, cars: [mineRacer, { ...chaser, z: 56 }] }));
  const mPush = mineHit.effects.find((e) => e.type === 'push' && e.id === 23);
  assert.ok(mPush && mPush.lift === 11 && mPush.damage === 0 && mPush.by === 'racer');
  near(Math.hypot(mPush.dvx, mPush.dvz), 3, 1e-6);
  assert.equal(mineHit.effects.filter((e) => e.type === 'slow').length, 0);

  a.reset();
  const unmarked = makeCar(30, { kind: 'police-fast', x: 0, z: 0, yaw: 0, quarry: MINE_ID });
  const tailed = makeRacer(MINE_ID, { x: 0, z: 40, yaw: 0, chasedBy: 30 });
  const tailHit = stepFor(a, 1.85, dt, () => makeScene({ chase: null, heat: 0, cars: [unmarked, tailed] }));
  const racerStall = tailHit.effects.find((e) => e.type === 'stall' && e.id === MINE_ID);
  assert.ok(racerStall && racerStall.time === 2 && racerStall.by === 'police');
  assert.equal(tailHit.effects.filter((e) => e.type === 'damage').length, 0);
});

test('1/30 and 1/120 steps agree within one step and share deterministic output', () => {
  function runScenario(dt) {
    const a = new Arsenal({ rand: () => 0.25 });
    a.earn(2);
    const target = makeCar('c1', { x: 0, z: 40 });
    const unmarked = makeCar('u1', { kind: 'police-fast', x: 0, z: -40 });
    const times = {};
    const total = 4.0;
    const steps = Math.round(total / dt);
    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      const fire = /** @type {[boolean, boolean, boolean]} */ ([i === 0, false, i === 0]);
      const res = a.step(dt, makeScene({
        heat: 5,
        chaseTime: 15,
        fire,
        cars: [target, unmarked],
      }));
      for (const e of res.effects) {
        if (!times[e.type]) times[e.type] = t + dt;
      }
      if (!times.mineArmed && res.view.mines[0]?.armed) times.mineArmed = t + dt;
    }

    a.reset();
    const rhino = makeCar('r1', { kind: 'police-heavy', slot: 'door', x: -8, z: 0 });
    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      const res = a.step(dt, makeScene({
        heat: 5,
        chaseTime: 15,
        cars: [rhino],
      }));
      for (const e of res.effects) {
        if (e.type === 'playerPush' && !times.playerPush) times.playerPush = t + dt;
      }
    }

    a.reset();
    const empRacer = makeRacer(EMP_ID, { x: 0, z: -30, yaw: 0, hostile: 25 });
    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      const res = a.step(dt, makeScene({
        chase: null,
        cars: [empRacer],
      }));
      for (const e of res.effects) {
        if (e.type === 'playerStall' && e.by === 'racer' && !times.racerStall) times.racerStall = t + dt;
      }
    }
    return times;
  }

  const t30 = runScenario(1 / 30);
  const t120 = runScenario(1 / 120);
  const tol = 1 / 30 + 1e-9;

  for (const key of ['stall', 'mineArmed', 'playerPush', 'playerStall', 'racerStall']) {
    assert.ok(key in t30 && key in t120, `missing ${key}`);
    assert.ok(Math.abs(t30[key] - t120[key]) <= tol, `${key}: 1/30=${t30[key]} vs 1/120=${t120[key]}`);
  }

  assert.deepEqual(runScenario(1 / 60), runScenario(1 / 60));
});

/** Runs a weapon of the engine for some seconds and keeps what it orders. */
function runEngine(slot, seconds, { level = 1, player = {} } = {}) {
  const a = new Arsenal();
  a.equip([null, null, null, { id: slot, level }, null]);
  const scene = (fire) => makeScene({ fire: [false, false, false, fire, false], player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 40, speed: 40, temp: 100, ...player } });
  const log = [];
  for (let i = 0; i < seconds * 60; i++) {
    const { view } = a.step(1 / 60, scene(i === 0));
    log.push({ t: (i + 1) / 60, ...a.engine, slot: view.slots[3], dumped: a.dumped });
  }
  return { a, log };
}

test('both turbos wind up and leak, burst, are cut off and leave the engine tired', () => {
  for (const [id, level] of /** @type {const} */ ([['turbo', 1], ['turbo', 5], ['sprint', 1], ['sprint', 5]])) {
    const w = levelOf(id, level);
    const { a, log } = runEngine(id, w.charge + w.duration + w.tired + 0.5, { level });
    const of = (phase) => log.filter((l) => l.phase === phase);
    near(of('charge').length / 60, w.charge, 0.05);
    near(of('burst').length / 60, w.duration, 0.05);
    near(of('tired').length / 60, w.tired, 0.05);
    near(log.reduce((sum, l) => sum + l.leak / 60, 0), w.leak, 0.02, 'the oil of a burst');
    assert.ok(of('charge').every((l) => l.push === 0 && l.short === (id === 'sprint') && l.seconds <= w.charge));
    near(of('charge')[0].seconds, w.charge, 0.02);
    if (level === 5) assert.ok(of('charge').every((l) => l.torque === 1 && !l.sick));
    else {
      assert.ok(Math.min(...of('charge').map((l) => l.torque)) < 0.2 && of('charge').at(-2).torque === 1, 'it nearly dies, and catches in the end');
      assert.equal(a.engine.coughs, 3);
      // The clutch slips, the engine shoots up three times and sinks back, and holds again when it catches.
      const revs = of('charge').map((l) => l.revs);
      const peaks = revs.flatMap((r, i) => (i && i < revs.length - 1 && r > revs[i - 1] && r >= revs[i + 1] ? [r] : []));
      assert.ok(peaks.length === 3 && peaks[0] > 0.6 && peaks[1] > peaks[0] && peaks[2] > peaks[1] && peaks[2] <= 0.9, peaks.join());
      assert.ok(Math.max(...of('charge').map((l) => l.slip)) === w.sick && of('charge').at(-3).slip === 0);
      const holes = of('burst').filter((l) => l.gap);
      near(holes.length / 60, 0.24, 0.05, 'two gaps in the burst');
      assert.ok(holes.every((l) => l.push === 0));
    }
    if (level === 5) assert.ok(log.every((l) => l.slip === 0 && !l.gap));
    assert.equal(Math.max(...of('burst').map((l) => l.push)), WEAPONS[id].push);
    assert.equal(of('burst').at(-3).push, WEAPONS[id].push, 'cut off, not eased out');
    near(Math.min(...of('tired').map((l) => l.torque)), w.weak, 1e-6);
    assert.equal(log.at(-1).torque, 1, 'and gets over it');
    assert.ok(!of('tired')[3].slot.ready && log.at(-1).slot.rest === 0);
    assert.equal(a.engine.phase, '');
  }
  assert.equal(levelOf('turbo', 5).leak, 0, 'the best one is clean');
  const gain = (id) => runEngine(id, 12).log.reduce((sum, l) => sum + l.push / 60, 0);
  assert.ok(WEAPONS.sprint.push > 1.8 * WEAPONS.turbo.push && gain('turbo') > gain('sprint') * 1.2, 'one is hard, the other long');
});

test('one turbo at a time', () => {
  const a = new Arsenal();
  a.equip([{ id: 'turbo', level: 3 }, { id: 'sprint', level: 3 }, null, null, null]);
  a.bars = 3;
  a.step(1 / 60, makeScene({ fire: [true, false, false, false, false] }));
  const { view } = a.step(1 / 60, makeScene({ fire: [false, true, false, false, false] }));
  assert.ok(!view.slots[1].ready && a.bars === 2 && !a.engine.short);
  // Nor in the weak phase of the first: that is its price.
  a._charge = a._turboLeft = 0;
  a._tired = 3;
  const { view: weak } = a.step(1 / 60, makeScene({ fire: [false, true, false, false, false] }));
  assert.ok(!weak.slots[1].ready && a.bars === 2 && a._tired > 2.9 && weak.slots[1].warm < 1);
});

test('a turbo keeps its level when its slot goes to another weapon, and an EMP or a dead engine ends its burst', () => {
  const burst = () => {
    const a = new Arsenal();
    a.equip([{ id: 'turbo', level: 5 }, null, null, null, null]);
    a.bars = 3;
    a.step(1 / 60, makeScene({ fire: [true, false, false, false, false] }));
    a.equip([{ id: 'emp', level: 1 }, null, null, null, null]);
    for (let i = 0; i < 90; i++) {
      a.step(1 / 60, makeScene());
      assert.equal(a.engine.sick, 0);
    }
    assert.equal(a.engine.phase, 'burst');
    assert.ok(a._turboLeft > 6, `${a._turboLeft}`);
    return a;
  };
  const hit = burst();
  hit.run = /** @type {any} */ ({ ...noMods(), recover: 0.64 });
  hit._playerStall = 1;
  hit.step(1 / 60, makeScene());
  assert.equal(hit.engine.phase, 'tired');
  near(hit._tired, hit._blown.tired * 0.64, 0.05);
  const dead = burst();
  dead.quench(true);
  dead.step(1 / 60, makeScene());
  assert.ok(dead.engine.phase === '' && dead.engine.torque === 1);
});

test('a burst has a top speed of its own', () => {
  const fast = runEngine('turbo', 3, { player: { speed: 40 } }).a;
  assert.equal(fast._cap, WEAPONS.turbo.floor);
  const scene = makeScene({ player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 61, speed: 61 } });
  fast.step(1 / 60, scene);
  assert.equal(fast.engine.push, 0);
});

test('HEAT DUMP needs a hot engine, and turns its heat and tiredness into speed and strain', () => {
  const cold = runEngine('dump', 0.5, { player: { temp: 86 } });
  assert.ok(cold.log.every((l) => l.push === 0 && !l.slot.ready) && !cold.a.dumped);
  assert.equal(cold.a.bars, 1, 'and costs nothing');
  assert.ok(cold.log.every((l) => !l.hot), 'nothing burns');
  const warm = runEngine('dump', 3, { player: { temp: 100 } });
  const hot = runEngine('dump', 3, { player: { temp: 118 } });
  const pushed = (r) => r.log.reduce((sum, l) => sum + l.push / 60, 0);
  assert.ok(pushed(hot) > pushed(warm) * 1.5 && pushed(warm) > 8, `${pushed(warm)} and ${pushed(hot)}`);
  assert.equal(hot.a.dumped.cool, WEAPONS.dump.cool);
  near(hot.a.dumped.load, 0.5);
  assert.ok(hot.log.some((l) => l.hot) && !hot.log.at(-1).hot, 'its flame lasts as long as the push');
  const a = new Arsenal();
  a.equip([{ id: 'turbo', level: 1 }, { id: 'dump', level: 1 }, null, null, null]);
  a._tired = 6;
  a.step(1 / 60, makeScene({ player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 40, speed: 40, temp: 110 }, fire: [false, true, false, false, false] }));
  a.step(1 / 60, makeScene());
  assert.equal(a.engine.torque, 1);
});

test('OIL TRAIL pours wider, longer and stickier oil the better it is', () => {
  const poured = [1, 5].map((level) => {
    const { log } = runEngine('oil', 5, { level });
    const on = log.filter((l) => l.oil);
    return [on.length / 60, on[0].oil.width, on[0].oil.hold];
  });
  near(poured[0][0], 1.6, 0.05);
  near(poured[1][0], 3.2, 0.05);
  assert.ok(poured[1][1] > poured[0][1] && poured[1][2] === 8);
});

test('jammer lasts 9 s, sets jam/jamming, breaks police locks, blocks new ones, blinds helis within 260 m, rests 4 s', () => {
  const a = new Arsenal();
  a.earn(1);
  const unmarked = makeCar('u1', { kind: 'police-fast', x: 0, z: -40, yaw: 0 });
  const heliNear = { id: 'h-near', x: 0, z: 260, clear: true };
  const heliFar = { id: 'h-far', x: 0, z: 261, clear: true };
  const heliLater = { id: 'h-later', x: 0, z: 180, clear: true };

  const locked = a.step(0.1, makeScene({ heat: 5, cars: [unmarked], helis: [heliNear, heliFar] }));
  assert.equal(locked.view.threat?.kind, 'emp');
  assert.equal(locked.view.threat?.by, 'police');

  const fire = a.step(0.5, makeScene({
    heat: 5,
    fire: [false, false, false, false, true],
    cars: [unmarked],
    helis: [heliNear, heliFar],
  }));
  near(fire.view.bars, 1);
  assert.equal(fire.jam, 1);
  near(fire.view.jamming, 8.5 / 9, 1e-6);
  assert.equal(fire.view.threat, null, 'active police lock broken immediately');
  assert.ok(fire.effects.some((e) => e.type === 'fx' && e.kind === 'jammer' && e.by === 'player'));
  const blinds = fire.effects.filter((e) => e.type === 'heliBlind');
  assert.equal(blinds.length, 1);
  assert.equal(blinds[0].id, 'h-near');
  near(blinds[0].time, 9, 1e-6);

  const mid = a.step(4.0, makeScene({ heat: 5, cars: [unmarked], helis: [heliNear, heliFar, heliLater] }));
  assert.equal(mid.jam, 1);
  near(mid.view.jamming, 4.5 / 9, 1e-6);
  assert.equal(mid.view.threat, null, 'new police locks blocked while jammed');
  const midBlinds = mid.effects.filter((e) => e.type === 'heliBlind');
  assert.equal(midBlinds.length, 1);
  assert.equal(midBlinds[0].id, 'h-later');
  near(midBlinds[0].time, 8.5, 1e-6);

  const end = a.step(4.5, makeScene({ heat: 5, cars: [unmarked], helis: [heliNear] }));
  assert.equal(end.jam, 0);
  near(end.view.jamming, 0, 1e-6);
  near(end.view.slots[4].rest, 4.0, 1e-6);

  const resting = a.step(3.9, makeScene());
  assert.equal(resting.view.slots[4].ready, false);
  const ready = a.step(0.11, makeScene());
  assert.equal(ready.view.slots[4].ready, true);

  for (let i = 0; i < 30; i++) {
    const kit = racerKit(i);
    assert.ok(RACER_WEAPONS.list.includes(kit[0]) && RACER_WEAPONS.list.includes(kit[1]));
    assert.notEqual(kit[0], kit[1]);
  }
});

test('racer turbo obeys behind distance, straight flag, wind-up, burst, tired and cooldown', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const r = (over = {}) => makeRacer(TURBO_ID, { x: 0, z: -50, yaw: 0, hunts: true, straight: true, ...over });

  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ hunts: false, hostile: 0 })] })).effects.filter((e) => e.type === 'turbo').length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ z: -40 })] })).effects.filter((e) => e.type === 'turbo').length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ straight: false })] })).effects.filter((e) => e.type === 'turbo').length, 0);

  const start = a.step(dt, makeScene({ chase: null, cars: [r()] }));
  const chargeFx = start.effects.find((e) => e.type === 'turbo');
  assert.ok(chargeFx && chargeFx.phase === 'charge' && chargeFx.factor === 1);
  assert.equal(start.view.charges.find((c) => c.id === TURBO_ID)?.kind, 'turbo');

  const burst = stepFor(a, 1.22, dt, () => makeScene({ chase: null, cars: [r()] }));
  const burstFx = burst.effects.find((e) => e.type === 'turbo' && e.phase === 'burst');
  assert.ok(burstFx && burstFx.factor === 1.35);

  const tired = stepFor(a, 3.02, dt, () => makeScene({ chase: null, cars: [r()] }));
  const tiredFx = tired.effects.find((e) => e.type === 'turbo' && e.phase === 'tired');
  assert.ok(tiredFx && tiredFx.factor === 0.9);

  const done = stepFor(a, 5.05, dt, () => makeScene({ chase: null, cars: [r()] }));
  assert.ok(done.effects.some((e) => e.type === 'turbo' && e.phase === ''));

  const resting = stepFor(a, 17.8, 0.1, () => makeScene({ chase: null, cars: [r()] }));
  assert.equal(resting.effects.filter((e) => e.type === 'turbo').length, 0);
  const again = a.step(0.3, makeScene({ chase: null, cars: [r()] }));
  assert.ok(again.effects.some((e) => e.type === 'turbo' && e.phase === 'charge'));

  a.reset();
  const raceStart = a.step(dt, makeScene({ chase: null, cars: [r({ hunts: false, raceId: 7, raceGap: 45 })] }));
  assert.ok(raceStart.effects.some((e) => e.type === 'turbo' && e.phase === 'charge'));
});

test('racer oil obeys rear box, lasts 1.6 s with hold 3, rests 16 s and hits police behind', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const r = (over = {}) => makeRacer(OIL_ID, { x: 0, z: 20, yaw: 0, hostile: 25, ...over });

  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ hostile: 0 })] })).effects.filter((e) => e.type === 'oil').length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ z: 7 })] })).effects.filter((e) => e.type === 'oil').length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ z: 36 })] })).effects.filter((e) => e.type === 'oil').length, 0);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ x: 4.5 })] })).effects.filter((e) => e.type === 'oil').length, 0);

  const first = a.step(dt, makeScene({ chase: null, cars: [r()] }));
  const oil = first.effects.find((e) => e.type === 'oil');
  assert.ok(oil && oil.hold === 3 && oil.width === 1.9 && oil.by === 'racer');

  const active = stepFor(a, 1.5, dt, () => makeScene({ chase: null, cars: [r()] }));
  assert.ok(active.effects.some((e) => e.type === 'oil'));
  stepFor(a, 0.2, dt, () => makeScene({ chase: null, cars: [r()] }));
  const ended = a.step(dt, makeScene({ chase: null, cars: [r()] }));
  assert.equal(ended.effects.filter((e) => e.type === 'oil').length, 0);

  const resting = stepFor(a, 15.7, 0.1, () => makeScene({ chase: null, cars: [r()] }));
  assert.equal(resting.effects.filter((e) => e.type === 'oil').length, 0);
  assert.ok(a.step(0.4, makeScene({ chase: null, cars: [r()] })).effects.some((e) => e.type === 'oil'));

  a.reset();
  const cop = makeCar(90, { kind: 'police', x: 0, z: 0, yaw: 0, quarry: OIL_ID });
  const vsCop = a.step(dt, makeScene({ chase: null, cars: [r({ hostile: 0 }), cop] }));
  assert.ok(vsCop.effects.some((e) => e.type === 'oil' && e.id === OIL_ID));
});

test('racer jammer breaks player and police locks, holds 6 s, sets racerJam within 80 m and rests 22 s', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const r = (over = {}) => makeRacer(JAM_ID, { x: 0, z: 30, yaw: 0, ...over });

  const playerBreak = a.step(dt, makeScene({ chase: null, fire: [true, false, false, false, false], cars: [r()] }));
  assert.equal(playerBreak.view.slots[0].lock, null);
  assert.equal(playerBreak.view.racerJam, 1);
  assert.ok(playerBreak.effects.some((e) => e.type === 'fx' && e.kind === 'jammer' && e.by === 'racer'));

  const blocked = a.step(dt, makeScene({ chase: null, fire: [true, false, false, false, false], cars: [r()] }));
  assert.equal(blocked.view.slots[0].lock, null);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ z: 85 })] })).view.racerJam, 0);

  const unmarked = makeCar(91, { kind: 'police-fast', x: 0, z: 0, yaw: 0, quarry: JAM_ID });
  const copBlocked = a.step(dt, makeScene({ chase: null, cars: [r({ z: 40 }), unmarked] }));
  assert.equal(copBlocked.view.charges.filter((c) => c.id === 91).length, 0);

  const expired = stepFor(a, 6.1, 0.1, () => makeScene({ chase: null, cars: [r()] }));
  assert.equal(expired.view.racerJam, 0);
  const restLock = a.step(dt, makeScene({ chase: null, fire: [true, false, false, false, false], cars: [r()] }));
  assert.equal(restLock.view.slots[0].lock?.id, JAM_ID);

  a.reset();
  const copJam = a.step(dt, makeScene({ chase: null, cars: [r({ z: 40 }), unmarked] }));
  assert.equal(copJam.view.racerJam, 1);
  assert.equal(copJam.view.charges.filter((c) => c.id === 91).length, 0);

  const restWait = stepFor(a, 27.8, 0.1, () => makeScene({ chase: null, cars: [r()] }));
  assert.equal(restWait.view.racerJam, 0);
  const again = a.step(0.3, makeScene({ chase: null, fire: [true, false, false, false, false], cars: [r()] }));
  assert.equal(again.view.racerJam, 1);
});

test('racer pulse checks 6..26 m 22 deg cone, charges 0.45 s, deals 4% hull + push and rests 16 s', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const r = (over = {}) => makeRacer(PULSE_ID, { x: 0, z: -15, yaw: 0, hostile: 25, ...over });
  const wide = (24 * Math.PI) / 180;

  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ z: -5 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ z: -27 })] })).view.threat, null);
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [r({ x: Math.sin(wide) * 15, z: -Math.cos(wide) * 15 })] })).view.threat, null);

  const start = a.step(dt, makeScene({ chase: null, cars: [r()] }));
  assert.equal(start.view.threat?.kind, 'pulse');
  assert.ok(start.effects.some((e) => e.type === 'fx' && e.kind === 'pulseCharge' && e.by === 'racer'));

  const hit = stepFor(a, 0.47, dt, () => makeScene({ chase: null, cars: [r()] }));
  const pulse = hit.effects.find((e) => e.type === 'playerPulse');
  assert.ok(pulse && pulse.hull === 0.04 && pulse.by === 'racer');
  near(Math.hypot(pulse.dvx, pulse.dvz), 9, 1e-6);

  const resting = stepFor(a, 15.8, 0.1, () => makeScene({ chase: null, cars: [r()] }));
  assert.equal(resting.view.threat, null);
  assert.equal(a.step(0.3, makeScene({ chase: null, cars: [r()] })).view.threat?.kind, 'pulse');
});

test('single incoming attack gate, mirror paint, ghost signal and 30 vs 144 fps parity across new racer weapons', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const empR = makeRacer(EMP_ID, { x: 0, z: -20, yaw: 0, hostile: 25 });
  const pulseR = makeRacer(PULSE_ID, { x: 0, z: -12, yaw: 0, hostile: 25 });
  const first = a.step(dt, makeScene({ chase: null, cars: [empR, pulseR] }));
  assert.equal(first.view.threat?.kind, 'emp');
  assert.equal(first.view.charges.filter((c) => c.kind === 'emp' || c.kind === 'pulse').length, 1);

  a.reset();
  a.run = { ...noMods(), mirror: 10 };
  const reflected = stepFor(a, 1.65, dt, () => makeScene({ chase: null, cars: [empR] }));
  assert.ok(reflected.effects.some((e) => e.type === 'stall' && e.id === EMP_ID && e.by === 'player'));
  assert.equal(reflected.effects.filter((e) => e.type === 'playerStall').length, 0);

  a.reset();
  a.run = { ...noMods(), mirror: 10 };
  const refPulse = stepFor(a, 0.85, dt, () => makeScene({ chase: null, cars: [pulseR] }));
  assert.ok(refPulse.effects.some((e) => e.type === 'push' && e.id === PULSE_ID && e.by === 'player'));
  assert.equal(refPulse.effects.filter((e) => e.type === 'playerPulse').length, 0);

  a.reset();
  assert.equal(a.step(dt, makeScene({ chase: null, cars: [{ ...empR, fooled: true }, { ...pulseR, fooled: true }] })).view.threat, null);

  function timings(stepDt) {
    const ar = new Arsenal();
    const out = {};
    const n = Math.round(6 / stepDt);
    const tR = makeRacer(TURBO_ID, { x: 0, z: -50, yaw: 0, hunts: true, straight: true });
    for (let i = 0; i < n; i++) {
      for (const e of ar.step(stepDt, makeScene({ chase: null, cars: [tR] })).effects) {
        if (e.type === 'turbo' && e.phase && !out[`turbo_${e.phase}`]) out[`turbo_${e.phase}`] = (i + 1) * stepDt;
      }
    }
    ar.reset();
    for (let i = 0; i < n; i++) {
      for (const e of ar.step(stepDt, makeScene({ chase: null, cars: [empR] })).effects) {
        if (e.type === 'playerStall' && !out.empHit) out.empHit = (i + 1) * stepDt;
      }
    }
    ar.reset();
    for (let i = 0; i < n; i++) {
      for (const e of ar.step(stepDt, makeScene({ chase: null, cars: [pulseR] })).effects) {
        if (e.type === 'playerPulse' && !out.pulseHit) out.pulseHit = (i + 1) * stepDt;
      }
    }
    return out;
  }
  const t30 = timings(1 / 30);
  const t144 = timings(1 / 144);
  for (const k of ['turbo_burst', 'turbo_tired', 'empHit', 'pulseHit']) {
    assert.ok(t30[k] && t144[k], `missing ${k}`);
    assert.ok(Math.abs(t30[k] - t144[k]) <= 1 / 30 + 1e-4, `${k}: 30fps=${t30[k]} 144fps=${t144[k]}`);
  }
});

/** Fires one weapon at some cars at a police heat and returns what it did. */
function shoot(id, { level = 1, heat = 5, cars = [], run = null, seconds = 1.2 } = {}) {
  const a = new Arsenal();
  a.equip([{ id, level }, null, null, null, null]);
  a.run = run;
  a.bars = 3;
  const effects = [];
  for (let i = 0; i < seconds * 60; i++) effects.push(...a.step(1 / 60, makeScene({ heat, chase: heat ? 'pursuit' : null, chaseTime: 0, fire: [i === 0, false, false, false, false], cars })).effects);
  const hits = (type) => effects.filter((e) => e.type === type && e.by === 'player');
  return { a, effects, hits, hurt: hits('damage').concat(hits('slow'), hits('push')).map((e) => e.damage) };
}
const row = (n, gap = 12) => Array.from({ length: n }, (_, i) => makeCar(`c${i}`, { kind: 'police', x: 0, z: 15 + i * gap, yaw: 0 }));

test('RADIO BURST grows with the heat, in width and in harm, and leaves civilians alone', () => {
  const ring = [8, 14, 19, 24].map((d, i) => makeCar(`r${i}`, { kind: 'police', x: d, z: 0, yaw: 0 }));
  const at = (heat, level = 1) => shoot('radio', { heat, level, cars: [...ring, makeCar('civil', { unit: false, kind: 'sedan', x: 3, z: 0 })] }).hits('slow');
  assert.deepEqual(at(0).map((e) => e.id), ['r0']);
  assert.deepEqual(at(5).map((e) => e.id), ['r0', 'r1', 'r2']);
  assert.equal(at(1)[0].damage, 29);
  assert.equal(at(5, 3)[0].damage, 75);
  assert.equal(shoot('radio', { cars: ring }).a.bars, 1.5);
});

test('a shockwave catches a player who drives past at speed, and none starts that would come too late', () => {
  const dt = 1 / 60;
  const pass = (/** @type {number} */ rel, /** @type {string} */ who) => {
    const a = new Arsenal();
    const v = 40;
    const car = who === 'police' ? makeCar('r1', { kind: 'police-heavy', x: 3, z: 0, yaw: 0, vz: v }) : makeRacer(SW_ID, { x: 3, z: 0, yaw: 0, hostile: 25, vz: v });
    const out = [];
    for (let i = 0; i < 120; i++) {
      const t = i * dt;
      const res = a.step(dt, makeScene({ heat: 5, chase: who === 'police' ? 'pursuit' : null, chaseTime: 99, player: makePlayer({ x: 0, z: -20 + (v + rel) * t, vz: v + rel, speed: v + rel }), cars: [{ ...car, z: v * t }] }));
      out.push(...res.effects);
    }
    return { charged: out.some((e) => e.type === 'fx' && e.kind === 'shockwaveCharge'), hit: out.some((e) => e.type === 'playerPush') };
  };
  for (const who of ['police', 'racer']) {
    for (const rel of [8, 15, 25, 35, 45]) assert.deepEqual(pass(rel, who), { charged: true, hit: true }, `${who} passed at ${rel} m/s`);
    const fast = pass(110, who);
    assert.ok(!fast.charged || fast.hit, 'never charged for nothing');
  }
});

test('PULSE WAVE throws what is in front down the road and clears the mines there', () => {
  const cars = [makeCar('ahead', { kind: 'police', x: 1, z: 20 }), makeCar('beside', { kind: 'police', x: 15, z: 2 }), makeCar('behind', { kind: 'police', x: 0, z: -9 }), makeCar('far', { kind: 'police', x: 0, z: 34 }), makeCar('civil', { unit: false, kind: 'sedan', x: -1, z: 10 })];
  const { hits } = shoot('pulse', { cars });
  assert.deepEqual(hits('push').map((e) => [e.id, e.damage]), [['ahead', 32], ['civil', 0]]);
  const [cop, civil] = hits('push');
  assert.ok(cop.dvz > 8 && cop.dvx > 0 && civil.dvz > 5 && civil.dvx < 0, 'forward, each to its side');
  assert.equal(shoot('pulse', { cars: [makeCar('far', { kind: 'police', x: 0, z: 44 })], level: 5 }).hurt[0], 62);
  const a = new Arsenal();
  a.equip([{ id: 'pulse', level: 1 }, null, null, null, null]);
  a.bars = 3;
  const mine = (/** @type {number} */ z) => ({ x: 0, z, age: 1, armed: true, by: /** @type {const} */ ('police') });
  a._policeMines = [mine(15), mine(-15)];
  a.step(1 / 60, makeScene({ fire: [true, false, false, false, false], chase: 'pursuit', chaseTime: 0 }));
  assert.deepEqual(a._policeMines.map((m) => m.z), [-15]);
});

test('FLAMETHROWER burns who is in front for as long as it lasts, and a while after; a racer brakes once', () => {
  const cars = [makeCar('front', { kind: 'police', x: 0, z: 9 }), makeCar('side', { kind: 'police', x: 9, z: 2 }), makeRacer(77, { x: 1, z: 12 })];
  const on = shoot('flame', { cars, seconds: 2.4 });
  const sum = (/** @type {any} */ r, /** @type {any} */ id) => r.hits('damage').filter((/** @type {any} */ e) => e.id === id).reduce((/** @type {number} */ s, /** @type {any} */ e) => s + e.damage, 0);
  assert.ok(Math.abs(sum(on, 'front') - WEAPONS.flame.dps * 2.4) < 6, `${sum(on, 'front')}`);
  assert.equal(sum(on, 'side'), 0);
  assert.equal(on.hits('slow').length, 1);
  const after = shoot('flame', { cars, seconds: 7 });
  const burnt = sum(after, 'front') - WEAPONS.flame.dps * 2.4;
  assert.ok(Math.abs(burnt - WEAPONS.flame.after * WEAPONS.flame.afterDps) < 7, `${burnt}`);
  assert.ok(!after.a.flaming.on && !after.a.flaming.cars.size);
});

test('STEALTH hides from a distance at first, wholly from level 3 on, and with a ghost car from level 4 on', () => {
  const at = (/** @type {number} */ level) => shoot('ghost', { level }).a;
  assert.deepEqual(at(1).haunt, { time: 6, decoy: false });
  assert.deepEqual(at(4).haunt, { time: 9, decoy: true });
  assert.deepEqual([1, 2, 3, 4, 5].map((l) => at(l).stealth?.near), [18, 13, 0, 0, 0]);
  assert.deepEqual([1, 5].map((l) => at(l).stealth?.bonus), [1.5, 2.5]);
  assert.equal(shoot('ghost', { seconds: 6.2 }).a.stealth, null);
});

test('no shot gives back more than half of what it costs', () => {
  const run = { spark: 0.4, range: 1.24, time: 1.3, enemy: 0.08 };
  for (const [id, level] of [['emp', 5], ['shockwave', 5], ['radio', 5], ['pulse', 5], ['flame', 5]]) {
    const { a } = shoot(id, { level, run, cars: row(3, 6) });
    assert.ok(3 - a.bars >= WEAPONS[id].cost / 2 - 1e-9, `${id}: ${3 - a.bars}`);
  }
  const a = new Arsenal();
  a.run = run;
  a.equip([{ id: 'shockwave', level: 5 }, { id: 'radio', level: 5 }, null, null, null]);
  assert.equal(a.num('shockwave').radius, 36);
});

test('two mines of one press share what they may give back, and an EMP ends a turbo that winds up', () => {
  const mines = shoot('mine', { level: 5, run: { spark: 0.4 }, cars: [makeCar('a', { z: -4 }), makeCar('b', { x: 2.6, z: -4 })], seconds: 3 });
  assert.equal(mines.hits('push').filter((e) => e.lift === 11).length, 2);
  assert.ok(Math.abs(mines.a.bars - 2.75) < 1e-9, `${mines.a.bars}`);
  const a = new Arsenal();
  a.equip([{ id: 'turbo', level: 1 }, null, null, null, null]);
  a.step(1 / 60, makeScene({ fire: [true, false, false, false, false] }));
  assert.equal(a.engine.phase, 'charge');
  a._playerStall = 1;
  for (let i = 0; i < 300; i++) {
    a.step(1 / 60, makeScene());
    assert.equal(a.engine.push, 0);
  }
});

test('a police car that is after a ghost does not lock on to the player', () => {
  const locks = (fooled) => {
    const a = new Arsenal();
    const car = makeCar('u', { kind: 'police-fast', z: -30, fooled });
    let stalled = false;
    for (let i = 0; i < 400; i++) stalled ||= a.step(1 / 60, makeScene({ heat: 4, chase: 'pursuit', chaseTime: 60, cars: [car] })).effects.some((e) => e.type === 'playerStall');
    return stalled;
  };
  assert.equal(locks(false), true);
  assert.equal(locks(true), false);
});

test('SHRAPNEL blasts nearby police and racers on wreck, falls off to half at the rim, and chains 0.18 s later', () => {
  const a = new Arsenal();
  a.equip(Array(5).fill(null));
  a.bars = 0;
  const shrapnel = { range: 11, damage: 75, push: 6, delay: 0.18 };
  a.run = { shrapnel };
  const cars = [
    makeCar('civ', { x: 2, z: 0, unit: false, racer: false }),
    makeCar('c1', { x: 6, z: 0, hp: 40 }),
    makeCar('rim', { x: 11, z: 0, hp: 100 }),
    makeCar('c2', { x: 14, z: 0, hp: 20 }),
  ];
  a.wreckedAt(0, 0, 'dead');
  const first = a.step(1 / 60, makeScene({ cars }));
  assert.equal(first.effects.filter((e) => e.type === 'fx' && e.kind === 'shrapnel').length, 1);
  const pushes = first.effects.filter((e) => e.type === 'push');
  assert.equal(pushes.some((e) => e.id === 'civ'), false, 'never touches civilians');
  assert.equal(pushes.some((e) => e.id === 'c2'), false, 'out of range of first blast');
  near(pushes.find((e) => e.id === 'c1').damage, 75 * (1 - 0.5 * 6 / 11), 1e-6);
  near(pushes.find((e) => e.id === 'rim').damage, 37.5, 1e-6, 'half at rim');
  near(pushes.find((e) => e.id === 'rim').dvx, 6, 1e-6);
  assert.equal(a.bars, 0, 'never grants charge');

  // c1 (hp 40) died of ~54.5 damage -> chains 0.18 s later and hits c2 (8 m away).
  const waiting = stepFor(a, 0.15, 1 / 60, () => makeScene({ cars: [cars[3]] }));
  assert.equal(waiting.effects.filter((e) => e.type === 'fx' && e.kind === 'shrapnel').length, 0);
  const chained = stepFor(a, 0.05, 1 / 60, () => makeScene({ cars: [cars[3]] }));
  assert.equal(chained.effects.filter((e) => e.type === 'fx' && e.kind === 'shrapnel').length, 1);
  assert.ok(chained.effects.some((e) => e.type === 'push' && e.id === 'c2' && e.by === 'player'));
});

test('AFTERBURNER burns police and hostile racers behind in 0.1 s steps while nitrous or turbo burns', () => {
  const a = new Arsenal();
  a.equip(Array(5).fill(null));
  a.bars = 0;
  const reach = 5 + (16 * 6) / 12;
  const dps = (120 * 6) / 12;
  a.run = { flame: { reach, width: 1.6, dps, half: true } };
  const cars = [
    makeCar('hit', { x: 1.2, z: -10 }),
    makeCar('wide', { x: 2.0, z: -10 }),
    makeCar('ahead', { x: 0, z: 5 }),
    makeCar('civ', { x: 0, z: -5, unit: false, racer: false }),
    makeRacer('calm', { x: 0, z: -6, hostile: 0 }),
    makeRacer('hostile', { x: -1.0, z: -8, hostile: 10 }),
  ];
  const off = stepFor(a, 0.5, 0.05, () => makeScene({ player: makePlayer({ n2oOn: false }), cars }));
  assert.equal(off.effects.filter((e) => e.type === 'damage').length, 0);

  const on = stepFor(a, 1.0, 0.05, () => makeScene({ player: makePlayer({ n2oOn: true }), cars }));
  const hits = on.effects.filter((e) => e.type === 'damage');
  const byId = new Map();
  for (const h of hits) byId.set(h.id, (byId.get(h.id) ?? 0) + h.damage);
  near(byId.get('hit'), dps, 1e-6);
  near(byId.get('hostile'), dps, 1e-6);
  assert.equal(byId.has('wide'), false);
  assert.equal(byId.has('ahead'), false);
  assert.equal(byId.has('civ'), false);
  assert.equal(byId.has('calm'), false);
  assert.equal(a.bars, 0, 'never grants charge');
});

test('helicopter mine deals 0.018 hull via playerBlast', () => {
  const a = new Arsenal();
  a.addPoliceMine({ x: 0, z: 0, y: 10, from: 'h0' });
  const hit = a.step(1.0, makeScene({ heat: 5, player: makePlayer({ x: 0, z: 0 }) }));
  const blast = hit.effects.find((e) => e.type === 'playerBlast');
  assert.ok(blast && blast.hull === 0.018 && blast.by === 'police');
});

test('PULSE WAVE and FLAMETHROWER reach nobody on a deck above or behind a house', () => {
  for (const id of ['pulse', 'flame']) {
    const { hits } = shoot(id, { cars: [makeCar('hid', { kind: 'police', x: 0, z: 9, clear: false })], seconds: 1 });
    assert.equal(hits('push').length + hits('damage').length, 0, id);
  }
});

test('a missile hits at once, in a cooldown too, and one that follows on its heels does nothing', () => {
  const a = new Arsenal();
  const scene = () => makeScene({ chase: 'cooldown', chaseTime: 30 });
  const stalls = (/** @type {any} */ r) => r.effects.filter((/** @type {any} */ e) => e.type === 'playerStall').length;
  a.missileHit = { from: 3, stall: 2.6 };
  assert.equal(stalls(a.step(1 / 60, scene())), 1);
  assert.ok(a.peace);
  a.missileHit = { from: 4, stall: 2.6 };
  assert.equal(stalls(a.step(1 / 60, scene())), 0);
  assert.equal(a.missileHit, null);
});

test('EMP spreads at levels 2..5 to police and hostile racers in the same step for 0.6 stall and damage', () => {
  const fireEmp = (level, cars, over = {}) => {
    const a = new Arsenal();
    a.equip([{ id: 'emp', level }, null, null, null, null]);
    a.bars = 3;
    const dt = 1 / 60;
    let hitStep = null;
    for (let i = 0; i < 90; i++) {
      const res = a.step(dt, makeScene({ fire: [i === 0, false, false, false, false], cars, ...over }));
      if (res.effects.some((e) => e.type === 'stall' && e.by === 'player')) {
        assert.equal(hitStep, null, 'all hits land in one step');
        hitStep = res.effects;
      }
    }
    return hitStep ?? [];
  };

  const chain7 = row(7, 14);
  const expectedCounts = [1, 2, 3, 4, 6];
  for (let level = 1; level <= 5; level++) {
    const effs = fireEmp(level, chain7);
    const stalls = effs.filter((e) => e.type === 'stall');
    const dmgs = effs.filter((e) => e.type === 'damage');
    const fxs = effs.filter((e) => e.type === 'fx' && e.kind === 'emp');
    assert.equal(stalls.length, expectedCounts[level - 1], `level ${level} total targets`);
    assert.equal(dmgs.length, expectedCounts[level - 1]);
    const w = levelOf('emp', level);
    near(stalls[0].time, w.stallTime, 1e-6);
    near(dmgs[0].damage, w.damage, 1e-6);
    assert.equal(fxs[0].spreadRange, level === 1 ? undefined : w.spreadRange);
    for (let i = 1; i < stalls.length; i++) {
      near(stalls[i].time, w.stallTime * WEAPONS.emp.spreadShare, 1e-6);
      near(dmgs[i].damage, w.damage * WEAPONS.emp.spreadShare, 1e-6);
      assert.equal(fxs[i].spread, true);
      assert.equal(fxs[i].from, undefined, 'no car-to-car bolt');
    }
  }

  assert.deepEqual(
    fireEmp(2, [makeCar('a', { z: 20 }), makeCar('b', { z: 35 }), makeCar('c', { z: 36 })]).filter((e) => e.type === 'stall').map((e) => e.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    fireEmp(2, [makeCar('a', { z: 20 }), makeCar('far', { z: 35.5 })]).filter((e) => e.type === 'stall').map((e) => e.id),
    ['a'],
  );
  assert.deepEqual(
    fireEmp(5, [makeCar('a', { z: 20 }), makeCar('b', { z: 42 }), makeCar('c', { z: 64.5 })]).filter((e) => e.type === 'stall').map((e) => e.id),
    ['a', 'b'],
  );

  const mixed = [
    makeCar('p0', { x: 0, z: 20 }),
    makeCar('civ', { x: 4, z: 20, unit: false, racer: false }),
    makeRacer('calm', { x: -4, z: 20, hostile: 0 }),
    makeRacer('angry', { x: 8, z: 20, hostile: 5 }),
    makeRacer('rival', { x: -8, z: 20, hostile: 0 }),
    makeRacer('hunter', { x: 0, z: 28, hostile: 0, hunts: true }),
  ];
  const mixedIds = fireEmp(5, mixed, { duel: 'rival' }).filter((e) => e.type === 'stall').map((e) => e.id).sort();
  assert.deepEqual(mixedIds, ['angry', 'hunter', 'p0', 'rival']);

  const line = [makeCar('a', { z: 20 }), makeCar('wall', { z: 30 }), makeCar('b', { x: 10, z: 20 }), makeCar('c', { x: 10, z: 30 })];
  const blocked = fireEmp(4, line, {
    clearPair: (u, v) => !((u === 'a' && v === 'wall') || (u === 'wall' && v === 'a') || (u === 'b' && v === 'wall') || (u === 'wall' && v === 'b') || (u === 'c' && v === 'wall') || (u === 'wall' && v === 'c')),
  }).filter((e) => e.type === 'stall').map((e) => e.id);
  assert.deepEqual(blocked, ['a', 'b', 'c']);
});

test('EMP targets helicopters all round, prioritizes airLock.from over cars, and scales heliRange, heliSpin and heliKill', () => {
  const dt = 1 / 60;
  const a = new Arsenal();
  const carInCone = makeCar('cop', { x: 0, z: 70 });
  const heliNear = { id: 0, x: 0, z: 20, y: 30, clear: true, state: 'chase' };
  const gunshipBehind = { id: 3, x: -40, z: -90, y: 35, clear: true, state: 'chase' };

  const carFirst = a.step(dt, makeScene({ heat: 5, fire: [true, false, false], cars: [carInCone], helis: [heliNear, gunshipBehind] }));
  assert.equal(carFirst.view.slots[0].lock?.id, 'cop', 'car in cone beats closer helicopter without airLock');

  a.reset();
  a.airLock = { progress: 0.4, timeLeft: 1.1, from: 3 };
  const airFirst = a.step(dt, makeScene({ heat: 5, fire: [true, false, false], cars: [carInCone], helis: [heliNear, gunshipBehind] }));
  assert.equal(airFirst.view.slots[0].lock?.id, 3, 'airLock gunship beats car in cone even behind player');

  a.reset();
  const behindHeli = { id: 2, x: 0, z: -100, y: 28, clear: true };
  const farHeli = { id: 4, x: 110, z: 0, y: 28, clear: true };
  assert.equal(a.step(dt, makeScene({ heat: 2, fire: [true, false, false], helis: [behindHeli] })).view.slots[0].lock, null);
  a.reset();
  const allRound = a.step(dt, makeScene({ heat: 3, fire: [true, false, false], helis: [farHeli, behindHeli] }));
  assert.equal(allRound.view.slots[0].lock?.id, 2, 'nearest clear heli all round with no car in cone');
  const turned = stepFor(a, 0.95, dt, () => makeScene({
    heat: 3,
    player: makePlayer({ yaw: Math.PI / 2 }),
    helis: [behindHeli],
  }));
  const hit1 = turned.effects.find((e) => e.type === 'heliHit');
  assert.ok(hit1 && hit1.id === 2 && hit1.time === 2.5 && hit1.kill === false);
  assert.equal(turned.effects.filter((e) => e.type === 'heliBlind').length, 0);

  const ranges = [120, 130, 140, 155, 175];
  const spins = [2.5, 3, 3.6, 4.2, 5];
  for (let level = 1; level <= 5; level++) {
    a.reset();
    a.equip([{ id: 'emp', level }, null, null, null, null]);
    a.bars = 3;
    const tooFar = { id: 1, x: 0, z: -(ranges[level - 1] + 1), clear: true };
    assert.equal(a.step(dt, makeScene({ heat: 5, fire: [true, false, false], helis: [tooFar] })).view.slots[0].lock, null);

    a.reset();
    a.equip([{ id: 'emp', level }, null, null, null, null]);
    a.bars = 3;
    const edge = { id: 1, x: 0, z: -ranges[level - 1], clear: true };
    a.step(dt, makeScene({ heat: 5, fire: [true, false, false], helis: [edge] }));
    const run = stepFor(a, 1.0, dt, () => makeScene({ heat: 5, helis: [edge] }));
    const hh = run.effects.find((e) => e.type === 'heliHit');
    assert.ok(hh, `level ${level} heliHit`);
    near(hh.time, spins[level - 1], 1e-6);
    assert.equal(hh.kill, level >= 4);
    assert.ok(run.effects.some((e) => e.type === 'fx' && e.kind === 'emp' && e.to === 1 && e.heli === true));
  }

  a.reset();
  a.run = { ...noMods(), mirror: 10 };
  a.missileHit = { from: 3, stall: 2.6 };
  const ref = a.step(dt, makeScene({ heat: 5 }));
  assert.ok(ref.effects.some((e) => e.type === 'heliBlind' && e.id === 3 && e.by === 'player'));
  assert.equal(ref.effects.filter((e) => e.type === 'heliHit').length, 0);
});
