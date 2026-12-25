import test from 'node:test';
import assert from 'node:assert/strict';
import { BONUSES, RARITIES, Run, SKIP_YEN, noMods } from '../src/race/run.js';
import { CARS, carById } from '../src/vehicles/specs.js';
import { createVehicleState, placeVehicle, stepVehicle, DT } from '../src/vehicles/physics.js';
import { NITROUS, stepNitrous } from '../src/vehicles/nitrous.js';
import { crash, rise, total, spikeTires } from '../src/vehicles/damage.js';
import { Arsenal, MAX_BARS, WEAPONS } from '../src/weapons/arsenal.js';
import { applyEarn, setBars } from '../src/weapons/bridge.js';
import { chargeBarStates } from '../src/weapons/look.js';
import { Pursuit } from '../src/race/pursuit.js';
import { PoliceDirector } from '../src/police/director.js';
import { WeaponsHud, SKILL_ARC, skillArc } from '../src/ui/weapons-hud.js';

const near = (a, b, tol = 1e-6, msg = '') => {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
};

const flat = () => ({ h: 0, surface: 'asphalt' });

function forceBonus(run, id, heat = 1) {
  run.earn(0);
  const offer = run.open(heat);
  assert.ok(offer);
  offer.cards[0] = { id, rarity: BONUSES.find((b) => b.id === id).rarity, n: (run.stacks[id] || 0) + 1 };
  const picked = run.pick(0);
  assert.equal(picked?.id, id);
  return picked;
}

function makeScene(over = {}) {
  return {
    player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0 },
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

function makeFakeElement() {
  let html = '';
  const attrs = new Map();
  const classes = new Set();
  const childrenBySel = new Map();
  let barNodes = [];
  let slotNodes = [];
  let tagNodes = [];
  const el = {
    style: {},
    dataset: {},
    textContent: '',
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) classes.add(c);
        else classes.delete(c);
      },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    appendChild() {},
    remove() {},
    querySelector(sel) {
      if (!childrenBySel.has(sel)) childrenBySel.set(sel, makeFakeElement());
      return childrenBySel.get(sel);
    },
    querySelectorAll(sel) {
      if (sel === '.wh-bar') return barNodes;
      if (sel === '.wh-seg') return slotNodes;
      if (sel === '.wh-tag') return tagNodes;
      return [];
    },
    get innerHTML() { return html; },
    set innerHTML(val) {
      html = String(val);
      barNodes = [...html.matchAll(/data-bar="(\d+)"/g)].map(() => makeFakeElement());
      slotNodes = [...html.matchAll(/data-slot="(\d+)"/g)].map(() => makeFakeElement());
      tagNodes = [...html.matchAll(/data-tag="(\d+)"/g)].map(() => makeFakeElement());
    },
  };
  return el;
}

test('RARITIES, BONUSES and noMods match the design table and text length limit', () => {
  assert.deepEqual(RARITIES, [
    { id: 'street', name: 'STREET', jp: '一般', color: '#c8d0dc', weight: 54, slope: 0 },
    { id: 'tuned', name: 'TUNED', jp: '調整', color: '#44d97b', weight: 26, slope: 0.35 },
    { id: 'works', name: 'WORKS', jp: 'ワークス', color: '#38b6ff', weight: 12.5, slope: 0.75 },
    { id: 'prototype', name: 'PROTOTYPE', jp: '試作', color: '#c85cff', weight: 5.5, slope: 1.25 },
    { id: 'blackline', name: 'BLACKLINE', jp: '黒線', color: '#ffb43c', weight: 2, slope: 1.8 },
  ]);

  assert.deepEqual(noMods(), {
    n2oTime: 1,
    charge: 1,
    bounty: 1,
    turboTime: 0,
    slip: 1,
    hide: 1,
    heal: 0,
    mend: 0,
    empBack: 0,
    empDamage: 0,
    deflect: 0,
    bars: 0,
    overflow: false,
    burner: false,
    phoenix: false,
  });

  const expected = [
    ['coldBottle', 'NITROUS TANK', 0, 3],
    ['capacitor', 'QUICK CAPACITOR', 0, 4],
    ['streetCut', 'STREET CUT', 0, 4],
    ['longBurn', 'LONG BURN', 1, 3],
    ['slickTires', 'SLICK TIRES', 1, 3],
    ['darkBay', 'DARK BAY', 1, 2],
    ['scavenger', 'WRECK SCAVENGER', 2, 3],
    ['empCharge', 'EMP OVERCHARGE', 2, 2],
    ['deflector', 'SPIKE DEFLECTOR', 2, 1],
    ['kinetic', 'KINETIC CAPACITOR', 3, 2],
    ['afterburner', 'AFTERBURNER', 3, 1],
    ['phoenix', 'PHOENIX CHASSIS', 4, 1],
  ];
  assert.deepEqual(BONUSES.map((b) => [b.id, b.name, b.rarity, b.max]), expected);

  for (const b of BONUSES) {
    for (let n = 1; n <= b.max; n++) {
      const line = b.text(n);
      assert.equal(typeof line, 'string');
      assert.ok(line.length > 0 && line.length <= 44, `${b.id}(${n}) too long (${line.length}): ${line}`);
      assert.equal(line.includes('\n'), false, `${b.id}(${n}) must be one line`);
      assert.equal(line.includes('—'), false, `${b.id}(${n}) must not contain em dash`);
    }
  }
});

test('each bonus sets exact mods values for every stack count and payout caps at 1.5', () => {
  const checks = {
    coldBottle: (n, m) => near(m.n2oTime, 1 + 0.2 * n),
    capacitor: (n, m) => near(m.charge, 1 + 0.15 * n),
    streetCut: (n, m) => near(m.bounty, 1 + 0.15 * n),
    longBurn: (n, m) => near(m.turboTime, 0.6 * n),
    slickTires: (n, m) => near(m.slip, 1 / (1 + 0.45 * n)),
    darkBay: (n, m) => near(m.hide, 1 + 0.35 * n),
    scavenger: (n, m) => {
      near(m.heal, 0.12 * n);
      assert.equal(m.mend, Math.min(2, n));
    },
    empCharge: (n, m) => {
      near(m.empBack, 0.25 + 0.25 * n);
      assert.equal(m.empDamage, 25 * n);
    },
    deflector: (n, m) => assert.equal(m.deflect, n),
    kinetic: (n, m) => {
      assert.equal(m.bars, n);
      assert.equal(m.overflow, true);
    },
    afterburner: (_n, m) => assert.equal(m.burner, true),
    phoenix: (_n, m) => assert.equal(m.phoenix, true),
  };

  for (const b of BONUSES) {
    const run = new Run(null, 7);
    const ref = run.mods;
    assert.deepEqual(run.mods, noMods());
    for (let n = 1; n <= b.max; n++) {
      forceBonus(run, b.id);
      assert.equal(run.mods, ref, 'mods keeps object identity on pick');
      assert.equal(run.stacks[b.id], n);
      assert.equal(run.count, n);
      checks[b.id](n, run.mods);
    }
    run.reset();
    assert.equal(run.mods, ref, 'mods keeps object identity on reset');
    assert.deepEqual(run.mods, noMods());
  }

  const p = new Run(null, 3);
  near(p.payout(), 1);
  for (let i = 1; i <= 12; i++) {
    const bonus = BONUSES.find((b) => (p.stacks[b.id] || 0) < b.max);
    forceBonus(p, bonus.id);
    near(p.payout(), 1 + Math.min(0.5, 0.05 * i));
  }
  near(p.payout(), 1.5);
});

test('queue limit, open reuse, skip, reroll and odds follow A1', () => {
  const run = new Run(null, 123);
  const modsRef = run.mods;
  assert.equal(run.open(1), null);
  assert.equal(run.rerolls, 1);
  assert.equal(run.waiting, 0);

  assert.equal(run.earn(0), true);
  assert.equal(run.earn(2), true);
  assert.equal(run.waiting, 2);
  assert.equal(run.earn(0), false);
  assert.equal(run.waiting, 2);
  near(run.luck, 0.1);

  const o1 = run.open(1);
  assert.ok(o1 && o1.min === 0 && o1.cards.length === 3);
  assert.equal(run.open(5), o1, 'open returns the same offer while open');
  assert.equal(run.waiting, 1);
  assert.equal(new Set(o1.cards.map((c) => c.id)).size, 3, 'no doubles in offer');
  for (const c of o1.cards) assert.equal(c.n, 1);

  const r1 = run.reroll(1);
  assert.ok(r1 && r1.min === 0 && r1.cards.length === 3);
  assert.equal(run.rerolls, 0);
  assert.equal(run.reroll(1), null, 'cannot reroll with 0 rerolls');
  assert.equal(run.dry.works, 0, 'reroll does not increment pity before close');

  const yen = run.skip();
  assert.equal(yen, SKIP_YEN);
  assert.equal(yen, 5000);
  assert.equal(run.offer, null);
  near(run.luck, 0.2);
  assert.equal(run.mods, modsRef);

  const o2 = run.open(1);
  assert.ok(o2 && o2.min === 2);
  assert.ok(o2.cards.some((c) => c.rarity >= 2), 'earn(2) guarantees WORKS or better');

  const odds1 = run.odds(1);
  near(odds1.reduce((a, b) => a + b, 0), 1);
  const g1 = Math.min(2.5, 0.2 + 0);
  const w1 = RARITIES.map((r) => r.weight * (1 + r.slope * g1));
  const s1 = w1.reduce((a, b) => a + b, 0);
  odds1.forEach((share, i) => near(share, w1[i] / s1));

  const oddsHigh = run.odds(5);
  const gHigh = Math.min(2.5, 0.2 + 0.06 * 4);
  const wH = RARITIES.map((r) => r.weight * (1 + r.slope * gHigh));
  const sH = wH.reduce((a, b) => a + b, 0);
  oddsHigh.forEach((share, i) => near(share, wH[i] / sH));

  run.luck = 10;
  const oddsCap = run.odds(5);
  const wC = RARITIES.map((r) => r.weight * (1 + r.slope * 2.5));
  const sC = wC.reduce((a, b) => a + b, 0);
  oddsCap.forEach((share, i) => near(share, wC[i] / sC));
});

test('maxed bonuses are excluded, rarities fall back lower then higher, and empty pool clears queue with luck', () => {
  const maxAll = {};
  for (const b of BONUSES) maxAll[b.id] = b.max;

  const onlyStreet = { ...maxAll };
  onlyStreet.coldBottle = 2;
  onlyStreet.capacitor = 3;
  const r1 = new Run({ stacks: onlyStreet }, 5);
  r1.earn(4);
  const o1 = r1.open(1);
  assert.equal(o1.cards.length, 2, 'shorter offer when fewer than 3 left');
  assert.equal(new Set(o1.cards.map((c) => c.id)).size, 2);
  for (const c of o1.cards) assert.equal(c.rarity, 0, 'falls back to lower rarity');

  const onlyBlackline = { ...maxAll };
  onlyBlackline.phoenix = 0;
  const r2 = new Run({ stacks: onlyBlackline }, 9);
  r2.earn(0);
  const o2 = r2.open(1);
  assert.equal(o2.cards.length, 1);
  assert.equal(o2.cards[0].id, 'phoenix', 'falls back to higher rarity when lower empty');
  assert.equal(o2.cards[0].n, 1);

  const r3 = new Run({ stacks: maxAll }, 11);
  r3.earn(0);
  r3.earn(2);
  assert.equal(r3.open(1), null);
  assert.equal(r3.waiting, 0);
  near(r3.luck, 0.1);
});

test('dry spells guarantee WORKS on 5th, PROTOTYPE on 10th, BLACKLINE on 20th, survive reset and use offered cards', () => {
  const rWorks = new Run(null, 1);
  rWorks.dry = { works: 4, prototype: 0, blackline: 0 };
  const slots = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const r = new Run({ dry: { works: 4, prototype: 0, blackline: 0 } }, seed);
    r.earn(0);
    const o = r.open(1);
    assert.ok(o.cards.some((c) => c.rarity >= 2), `seed ${seed}: 5th draft guarantees WORKS+`);
    const idx = o.cards.findIndex((c) => c.rarity >= 2);
    slots.add(idx);
  }
  assert.ok(slots.size > 1, 'guaranteed card is not always in the first slot');

  rWorks.earn(0);
  const oWorks = rWorks.open(1);
  const streetIdx = oWorks.cards.findIndex((c) => c.rarity < 2);
  if (streetIdx >= 0) rWorks.pick(streetIdx);
  else rWorks.pick(0);
  assert.equal(rWorks.dry.works, 0, 'dry counter resets from offered cards, not picked card');

  const rProto = new Run({ dry: { works: 0, prototype: 9, blackline: 0 } }, 2);
  rProto.earn(0);
  const oProto = rProto.open(1);
  assert.ok(oProto.cards.some((c) => c.rarity >= 3), '10th draft guarantees PROTOTYPE+');
  rProto.reroll(1);
  assert.ok(rProto.offer.cards.some((c) => c.rarity >= 3), 'reroll preserves active guarantee');
  rProto.skip();
  assert.equal(rProto.dry.prototype, 0);

  const rBlack = new Run({ dry: { works: 0, prototype: 0, blackline: 19 } }, 3);
  rBlack.earn(0);
  const oBlack = rBlack.open(1);
  assert.ok(oBlack.cards.some((c) => c.rarity === 4), '20th draft guarantees BLACKLINE');

  rBlack.reset();
  assert.equal(rBlack.dry.blackline, 19, 'reset keeps dry spells');
  assert.equal(rBlack.count, 0);
  assert.equal(rBlack.luck, 0);
  assert.equal(rBlack.rerolls, 1);
  assert.equal(rBlack.waiting, 0);
  assert.equal(rBlack.offer, null);

  let noBlack = 0;
  let maxSeen = 0;
  const rRun = new Run(null, 42);
  for (let i = 0; i < 60; i++) {
    rRun.earn(0);
    const o = rRun.open(1);
    const hasB = o.cards.some((c) => c.rarity === 4);
    if (hasB) {
      noBlack = 0;
    } else {
      noBlack++;
      maxSeen = Math.max(maxSeen, noBlack);
      assert.ok(noBlack <= 19, 'never more than 19 consecutive drafts without BLACKLINE');
    }
    rRun.skip();
  }
  assert.ok(maxSeen <= 19);
});

test('save and reload reproduce identical open offers, future offers and rerolls', () => {
  const a = new Run(null, 999);
  a.earn(0);
  const oa = a.open(3);
  const snapOpen = JSON.parse(JSON.stringify(a.save()));
  const b = new Run(snapOpen, 1);
  assert.deepEqual(b.open(3), oa);
  assert.deepEqual(b.reroll(3), a.reroll(3));

  a.pick(0);
  const snapClosed = JSON.parse(JSON.stringify(a.save()));
  const c = new Run(snapClosed, 1);
  a.earn(0);
  c.earn(0);
  assert.deepEqual(c.open(2), a.open(2));
});

test('broken saves drop invalid fields without throwing', () => {
  for (const garbage of [null, undefined, 42, 'bad', true, [], { stacks: 'no', dry: [], queue: 'x', offer: 5 }]) {
    const r = new Run(garbage, 7);
    assert.equal(r.count, 0);
    assert.equal(r.luck, 0);
    assert.equal(r.rerolls, 1);
    assert.equal(r.waiting, 0);
    assert.equal(r.offer, null);
    assert.deepEqual(r.mods, noMods());
  }

  const broken = new Run({
    seed: NaN,
    stacks: {
      unknownBonus: 2,
      coldBottle: NaN,
      capacitor: -2,
      streetCut: -1,
      longBurn: 1.5,
      darkBay: 2,
      phoenix: 1,
    },
    luck: -5,
    rerolls: NaN,
    queue: [0, NaN, 9, 2, 1],
    draft: -3,
    rerollCount: 2.2,
    dry: { works: NaN, prototype: -2, blackline: 7 },
    offer: {
      min: 99,
      cards: [
        { id: 'fake', rarity: 0, n: 1 },
        { id: 'darkBay', rarity: 1, n: 3 },
        { id: 'coldBottle', rarity: 0, n: 1 },
        { id: 'coldBottle', rarity: 0, n: 1 },
        { id: 'capacitor', rarity: 2, n: 1 },
        { id: 'streetCut', rarity: 0, n: 9 },
        { id: 'longBurn', rarity: 1, n: 1 },
      ],
    },
  }, 55);

  assert.equal(broken.seed, 55);
  assert.deepEqual(broken.stacks, { darkBay: 2, phoenix: 1 });
  assert.equal(broken.count, 3);
  assert.equal(broken.luck, 0);
  assert.equal(broken.rerolls, 1);
  assert.deepEqual(broken.queue, [0, 2]);
  assert.equal(broken.draft, 0);
  assert.equal(broken.rerollCount, 0);
  assert.deepEqual(broken.dry, { works: 0, prototype: 0, blackline: 7 });
  assert.deepEqual(broken.offer, {
    min: 0,
    cards: [
      { id: 'coldBottle', rarity: 0, n: 1 },
      { id: 'longBurn', rarity: 1, n: 1 },
    ],
  });
});

test('a nitrous tank lasts longer, and afterburner runs afterburner free when pushing', () => {
  const spec = carById('hayate');
  const plain = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0 };
  const larger = { ...plain, run: { n2oTime: 1.4 } };
  const tPlain = stepNitrous(plain, spec, true, 1, 5000, 1);
  const tLarger = stepNitrous(larger, spec, true, 1, 5000, 1);
  assert.equal(tPlain, tLarger);
  near(plain.temp - 90, NITROUS.heat);
  near((1 - plain.n2o) / (1 - larger.n2o), 1.4);
  near((larger.temp - 90) / (1 - larger.n2o), (plain.temp - 90) / (1 - plain.n2o), 1e-9, 'no more heat a bottle');
  near(larger.damage / (1 - larger.n2o), plain.damage / (1 - plain.n2o), 1e-9, 'and no more wear');

  const burnState = {
    n2o: 0,
    n2oOn: false,
    engineOn: true,
    blown: false,
    gear: 3,
    temp: 90,
    damage: 0,
    push: 5,
    run: { burner: true, n2oTime: 1 },
  };
  const torque = stepNitrous(burnState, spec, false, 1, spec.engine.redline, 1);
  assert.equal(torque, spec.engine.peakTorque * NITROUS.torque * 2);
  assert.equal(burnState.n2oOn, true);
  assert.equal(burnState.n2o, 0);
  assert.equal(burnState.temp, 90);
  assert.equal(burnState.damage, 0);

  const heldHalf = { ...burnState, n2o: 0.5 };
  assert.ok(stepNitrous(heldHalf, spec, true, 1, spec.engine.redline, 1) > 0);
  assert.equal(heldHalf.n2o, 0.5, 'afterburner drains nothing even with key held');
  assert.equal(heldHalf.temp, 90);
  assert.equal(heldHalf.damage, 0);

  const noPush = { ...burnState, push: 0 };
  assert.equal(stepNitrous(noPush, spec, false, 1, 5000, 1), 0);
  assert.equal(noPush.n2oOn, false);
});

test('A2.2 physics oil hook scales tire slickness and stability hold loss', () => {
  const spec = CARS[0];
  const make = (run) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    s.vz = 25;
    s.speed = 25;
    s.vx = 4;
    s.yawRate = 0.6;
    s.oil = 1;
    if (run) s.run = run;
    stepVehicle(s, spec, { throttle: 0.4, brake: 0, steer: 0.6, handbrake: 0 }, flat, DT);
    return s;
  };
  const raw = make(null);
  const neutral = make(noMods());
  const slick = make({ slip: 1 / (1 + 0.45 * 3) });

  assert.equal(neutral.vx, raw.vx);
  assert.equal(neutral.vz, raw.vz);
  assert.equal(neutral.yawRate, raw.yawRate);
  assert.ok(Math.abs(slick.yawRate) < Math.abs(raw.yawRate), 'slick tires keep more stability hold');
  assert.ok(Math.abs(slick.vx) < Math.abs(raw.vx), 'slick tires keep more lateral grip');
});

test('A2.3 arsenal maxBars, turboTime, EMP overcharge and reset keeping run', () => {
  const a = new Arsenal();
  const baseView = a.step(1 / 60, makeScene()).view;
  assert.equal(a.maxBars, MAX_BARS);
  assert.equal(baseView.maxBars, 3);
  a.earn(10);
  assert.equal(a.bars, 3);

  const modRun = new Run(null, 1);
  forceBonus(modRun, 'kinetic');
  forceBonus(modRun, 'longBurn');
  forceBonus(modRun, 'empCharge');
  a.run = modRun.mods;
  assert.equal(a.maxBars, 4);
  a.earn(10);
  assert.equal(a.bars, 4);
  assert.equal(a.step(1 / 60, makeScene()).view.maxBars, 4);

  a.reset();
  assert.equal(a.run, modRun.mods, 'reset keeps run');
  assert.equal(a.maxBars, 4);
  assert.equal(a.bars, 1);

  setBars(a, 4);
  assert.equal(a.bars, 4);
  const target = {
    id: 1, x: 0, z: 30, vx: 0, vz: 0, yaw: 0, mass: 1500,
    unit: true, racer: false, kind: 'police', slot: null, clear: true,
  };
  a.step(0.05, makeScene({ fire: [true, false, false, false, false], cars: [target] }));
  let empEffects = [];
  for (let i = 0; i < 25; i++) {
    const res = a.step(0.05, makeScene({ cars: [target] }));
    empEffects.push(...res.effects);
  }
  const dmg = empEffects.find((e) => e.type === 'damage');
  assert.equal(dmg?.damage, WEAPONS.emp.damage + 25);
  near(a.bars, 4 - WEAPONS.emp.cost + 0.5, 1e-6, 'EMP refunds empBack after paying cost');

  a.reset();
  setBars(a, 2);
  a.step(0.05, makeScene({ heat: 3, fire: [true, false, false, false, false], helis: [{ id: 'h1', x: 0, z: 80, clear: true }] }));
  let heliEffects = [];
  for (let i = 0; i < 25; i++) {
    const res = a.step(0.05, makeScene({ heat: 3, helis: [{ id: 'h1', x: 0, z: 80, clear: true }] }));
    heliEffects.push(...res.effects);
  }
  assert.ok(heliEffects.some((e) => e.type === 'heliBlind'));
  near(a.bars, 2 - WEAPONS.emp.cost + 0.5, 1e-6, 'EMP heli hit also refunds empBack');

  a.reset();
  setBars(a, 1);
  a.step(0.1, makeScene({ fire: [false, false, false, true, false] }));
  let left = 0;
  for (let t = 0.1; t < WEAPONS.turbo.duration + 0.6 + 0.3; t += 0.1) {
    const res = a.step(0.1, makeScene());
    if (res.playerBoost > 0) left = t;
  }
  assert.ok(left > WEAPONS.turbo.duration + 0.4 && left < WEAPONS.turbo.duration + 0.65, `turbo ran ${left.toFixed(2)}s`);
});

test('A2.4 chargeBarStates and WeaponsHud scale bar count across the same arc width', () => {
  assert.equal(chargeBarStates(2.5).length, 3);
  assert.deepEqual(chargeBarStates(2.5, 3).map((b) => b.fill), [1, 1, 0.5]);
  const states5 = chargeBarStates(3.4, 5);
  assert.equal(states5.length, 5);
  const expFill = [1, 1, 1, 0.4, 0];
  const expFull = [true, true, true, false, false];
  for (let i = 0; i < 5; i++) {
    near(states5[i].fill, expFill[i]);
    assert.equal(states5[i].full, expFull[i]);
  }

  const s3 = skillArc(3, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.chargeGap);
  const s5 = skillArc(5, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.chargeGap);
  near(s3[0].x0, s5[0].x0, 0.5);
  near(s3.at(-1).x1, s5.at(-1).x1, 0.5);

  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => makeFakeElement() };
  try {
    const hud = new WeaponsHud(makeFakeElement());
    const base = {
      bars: 2.5,
      maxBars: 3,
      slots: [],
      threat: null,
      charges: [],
      mines: [],
      stalled: false,
      jamming: 0,
      playerBoost: 0,
      jam: 0,
    };
    hud.update(base, 1 / 60);
    assert.equal(hud.barEls.length, 3);
    hud.update({ ...base, bars: 4.2, maxBars: 5 }, 1 / 60);
    assert.equal(hud.barEls.length, 5);
    assert.equal(hud.barEls[3].root.classList.contains('full'), true);
    assert.equal(hud.barEls[4].fill.getAttribute('stroke-dashoffset'), '0.800');
    hud.update({ ...base, bars: 1, maxBars: 3 }, 1 / 60);
    assert.equal(hud.barEls.length, 3);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('A2.5 applyEarn overflows excess bottle fill only when overflow is enabled', () => {
  const a1 = new Arsenal();
  a1.bars = 0;
  const p1 = { n2o: 0.9, n2oOn: false };
  applyEarn({ amount: 0.3, charge: 0.1 }, p1, a1);
  near(p1.n2o, 1);
  near(a1.bars, 0.1);

  const a2 = new Arsenal();
  a2.bars = 0;
  const p2 = { n2o: 0.9, n2oOn: false, run: { overflow: true } };
  applyEarn({ amount: 0.3, charge: 0.1 }, p2, a2);
  near(p2.n2o, 1);
  near(a2.bars, 0.3, 1e-6, '0.2 overflow + 0.1 charge = 0.3');

  const a3 = new Arsenal();
  a3.bars = 0;
  const p3 = { n2o: 1, n2oOn: true, run: { overflow: true } };
  applyEarn({ amount: 0.3, charge: 0.1 }, p3, a3);
  near(a3.bars, 0.1, 1e-6, 'burning does not overflow bottle');
});

test('A2.6 pursuit and director multiply time and disable bounty by bountyScale', () => {
  const pPlain = new Pursuit();
  pPlain.setHeat(2);
  pPlain.update(1, { units: 1, seen: true, damage: 500, events: ['speeding'] });
  const baseDisable = pPlain.bounty;
  pPlain.disable(1000);
  near(pPlain.bounty - baseDisable, 1000);

  const pScaled = new Pursuit();
  pScaled.setHeat(2);
  pScaled.update(1, { units: 1, seen: true, damage: 500, events: ['speeding'], bountyScale: 1.45 });
  near(pScaled.bounty, (pPlain.bounty - 1000) * 1.45, 1);
  const beforeDisable = pScaled.bounty;
  pScaled.update(1, { units: 1, seen: true });
  near(pScaled.bounty - beforeDisable, (12 + 8 * 2) * 1.45, 1e-6, 'bountyScale persists between updates');
  const beforeHit = pScaled.bounty;
  pScaled.disable(1000);
  near(pScaled.bounty - beforeHit, 1450);

  const d1 = new PoliceDirector();
  const d2 = new PoliceDirector();
  const wBase = { player: { x: 0, z: 0, speed: 20 }, units: [{ id: 1, x: 3, z: 0, yaw: 0, d: 3, clear: true }], hitPolice: 3000, destroyed: ['police'] };
  d1.update(1, wBase);
  d2.update(1, { ...wBase, bountyScale: 1.6 });
  near(d2.pursuit.bounty, d1.pursuit.bounty * 1.6, 2, 'every yen of the first frame is scaled');
});

test('A2.7 damage grace blocks crash and rise restores a totaled burning car', () => {
  const spec = carById('tsurugi');
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  s.grace = 1;
  assert.equal(crash(s, 0, -50), false);
  assert.equal(s.hull, 1);
  assert.deepEqual(s.dent, [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(s.tires, ['ok', 'ok', 'ok', 'ok']);

  s.grace = 0;
  total(s);
  spikeTires(s, spec, { x: 0, z: 0, nx: 1, nz: 0, len: 4 });
  s.blown = true;
  s.burn = 8;
  s.damage = 1;
  rise(s, 0.45);
  assert.equal(s.hull, 0.45);
  assert.equal(s.totaled, false);
  assert.deepEqual(s.tires, ['ok', 'ok', 'ok', 'ok']);
  assert.equal(s.blown, false);
  assert.equal(s.burn, 0);
  assert.ok(s.damage < 1);
  assert.equal(s.grace, 3);
  assert.equal(crash(s, 0, -60), false);
  assert.equal(s.hull, 0.45);

  stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, flat, DT);
  assert.equal(s.engineOn, true);
  assert.equal(s.blown, false);
});

test('a guaranteed pick is not lost when two are waiting already', () => {
  const run = new Run(null, 3);
  run.earn();
  run.earn();
  assert.equal(run.earn(3), false);
  assert.deepEqual(run.queue, [0, 3]);
});

test('a spike deflector is only offered where spike strips lie, and a lowered maximum keeps the bonus', () => {
  const seen = (/** @type {number} */ heat) => {
    let n = 0;
    for (let seed = 1; seed < 400; seed++) {
      const run = new Run(null, seed);
      run.earn(2);
      if (run.open(heat).cards.some((c) => c.id === 'deflector')) n++;
    }
    return n;
  };
  assert.equal(seen(1), 0);
  assert.ok(seen(4) > 40);
  assert.equal(new Run({ stacks: { deflector: 3 } }, 1).stacks.deflector, 1);
});

test('three turbos in top gear leave the engine of every car whole', () => {
  for (const spec of CARS) {
    for (const kmh of [144, 198, 234]) {
      const s = createVehicleState(spec);
      placeVehicle(s, spec, 0, 0, 0, flat);
      Object.assign(s, { vz: kmh / 3.6, speed: kmh / 3.6, ignition: true, engineOn: true });
      for (let i = 0; i < 120 * 21; i++) {
        s.push = i % 840 < 528 ? 14 : 0;
        stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false }, flat, 1 / 120);
      }
      assert.ok(!s.blown && s.damage < 0.3, `${spec.id} from ${kmh}: ${s.damage.toFixed(2)}${s.blown ? ' blown' : ''}`);
    }
  }
});
