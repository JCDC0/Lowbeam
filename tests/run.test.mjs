import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, ITEM_BY_ID, RARITIES, applyItems, noMods } from '../src/race/items.js';
import { BOXES, FACES, Run, SLOTS } from '../src/race/run.js';
import { LEVELS, TOP_LEVEL, WEAPON_IDS, WEAPON_INFO, levelOf } from '../src/weapons/levels.js';
import { CaseView, climbAt, fromTo, landsAt, locksAt, prizeText, reelAt, rungAt, runHtml } from '../src/ui/case-view.js';
import { SPRITES, spriteHtml } from '../src/ui/sprites.js';
import { PowersHud, powerBar } from '../src/ui/powers-hud.js';
import { CARS, carById } from '../src/vehicles/specs.js';
import { createVehicleState, placeVehicle, stepVehicle, DT } from '../src/vehicles/physics.js';
import { NITROUS, stepNitrous } from '../src/vehicles/nitrous.js';
import { POISON, addPoison, stepPoison } from '../src/vehicles/poison.js';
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

/** A run that owns these items. @param {Record<string, number>} stacks */
const owning = (stacks, seed = 1) => new Run({ stacks }, seed);

/** Five weapons, all at their best unless told otherwise: nothing is due then. */
const five = (level = TOP_LEVEL) => ['emp', 'shockwave', 'mine', 'turbo', 'jammer'].map((id) => ({ id, level }));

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

test('every item has a rarity, a picture, a text that fits and an effect of its own, and none touches the temperature', () => {
  assert.equal(ITEMS.length, 30);
  assert.deepEqual(RARITIES.map((r) => ITEMS.filter((i) => i.rarity === RARITIES.indexOf(r)).length), [8, 7, 6, 5, 4]);
  for (const i of ITEMS) {
    for (let n = 1; n <= i.max; n++) {
      assert.ok(i.text(n).length <= 64, `${i.id}: ${i.text(n)}`);
      const m = noMods();
      applyItems(m, { [i.id]: n });
      assert.notDeepEqual(m, noMods(), i.id);
      if (n > 1) {
        const before = noMods();
        applyItems(before, { [i.id]: n - 1 });
        assert.notDeepEqual(m, before, `${i.id} ${n}`);
      }
    }
    assert.ok(!/heat|temp|cool/i.test(i.text(1).replace('heat level', '')), i.text(1));
  }
  for (const id of WEAPON_IDS) assert.ok(SPRITES.includes(id) && WEAPON_INFO[id], id);
});

test('level 1 of a weapon is the weapon as it was, and every level is better', () => {
  for (const id of WEAPON_IDS) {
    const one = levelOf(id, 1);
    for (const [k, v] of Object.entries(one)) assert.equal(/** @type {any} */ (WEAPONS[id])[k], v, `${id} ${k}`);
    for (let l = 2; l <= TOP_LEVEL; l++) {
      assert.notDeepEqual(levelOf(id, l), levelOf(id, l - 1), `${id} ${l}`);
      assert.ok(WEAPON_INFO[id].text(levelOf(id, l)).length < 70);
    }
    for (const v of Object.values(LEVELS[id])) assert.equal(v.length, TOP_LEVEL);
  }
});

test('a box is opened, and its prize is only the players when they take it', () => {
  const run = new Run(null, 7);
  assert.equal(run.open(1), null);
  assert.deepEqual(run.slots, Array(SLOTS).fill(null), 'no weapon to begin with');
  run.slots = five();
  run.add('parts');
  const p = run.open(1);
  assert.equal(p.faces.length, FACES);
  assert.equal(p.faces[p.at].id, p.id);
  assert.equal(run.open(1), p, 'the same until it is answered');
  assert.equal(run.count, 0);
  run.take();
  assert.equal(run.stacks[p.id], 1);
  assert.equal(run.prize, null);

  run.add('parts');
  const luck = run.luck;
  const q = run.open(1);
  const had = run.stacks[q.id];
  run.reject();
  assert.equal(run.stacks[q.id], had);
  near(run.luck, luck + 0.1);
  assert.equal(run.take(), null);
});

test('the row stops with the prize under the marker, runs one way and has cards on both sides of it', () => {
  for (let seed = 1; seed < 300; seed++) {
    const run = new Run(null, seed);
    run.add('parts');
    const p = run.open(1);
    assert.equal(Math.floor(reelAt(p, landsAt(p))), p.at);
    assert.equal(Math.floor(reelAt(p, landsAt(p) + 9)), p.at);
    assert.ok(p.at + 3.5 < FACES && Math.abs(p.off) < 0.4);
  }
  for (let rarity = 0; rarity < 5; rarity++) {
    const p = { rarity, at: 35, off: 0.2 };
    let last = 0;
    for (let t = 0; t <= landsAt(p); t += 0.02) {
      const a = reelAt(p, t);
      assert.ok(a >= last && a > 3.4, 'only one way, and never past its beginning');
      if (t < locksAt(p) + 0.44) assert.equal(a, 3.5, 'the row waits for the ladder');
      last = a;
    }
    near(landsAt(p) - locksAt(p), 0.45 + 1.9);
  }
});

test('the light climbs a rung at a time, each slower than the last, and stays on the rarity', () => {
  for (let rarity = 0; rarity < 5; rarity++) {
    let last = -1;
    for (let t = 0; t < landsAt({ rarity }); t += 0.01) {
      const h = climbAt({ rarity }, t);
      assert.ok(h >= last && h <= rarity, 'never back, never higher than the prize');
      last = h;
    }
    assert.equal(climbAt({ rarity }, locksAt({ rarity })), rarity);
    assert.equal(Math.floor(climbAt({ rarity: 4 }, rungAt(rarity) + 1e-9)), rarity);
    if (rarity) near(rungAt(rarity) - rungAt(rarity - 1), 0.26 + 0.05 * rarity);
  }
  assert.ok(landsAt({ rarity: 4 }) < 5);
});

/** As much of the page as the case and the strip touch. */
function fakePage() {
  const nodes = new Map();
  const node = () => {
    const classes = new Set();
    const el = {
      vars: {}, style: { setProperty: (/** @type {string} */ k, /** @type {string} */ v) => (el.vars[k] = v) }, dataset: {}, innerHTML: '', kids: [], played: 0,
      set className(v) { classes.clear(); v.split(' ').forEach((c) => c && classes.add(c)); },
      get className() { return [...classes].join(' '); },
      classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
      appendChild: (/** @type {any} */ c) => el.kids.push(c), animate: () => el.played++,
      querySelector: (/** @type {string} */ sel) => nodes.get(sel) ?? (nodes.set(sel, node()), nodes.get(sel)),
      querySelectorAll: () => [4, 3, 2, 1, 0].map(() => node()),
      get children() { return (el.cells ??= [...el.innerHTML.matchAll(/class="power"/g)].map(node)); },
    };
    return el;
  };
  return node();
}

test('the case goes from the ladder to the lock to the row, in the color of the rung the light is on', () => {
  const had = globalThis.document;
  globalThis.document = /** @type {any} */ ({ createElement: fakePage });
  try {
    const view = new CaseView(/** @type {any} */ (fakePage()));
    const prize = /** @type {any} */ ({ type: 'weapon', id: 'emp', rarity: 2, box: 'parts', n: 3, was: 0, slot: 0, out: null, at: 1, off: 0, faces: [{ id: 'oil' }, { id: 'emp' }, { id: 'nobody' }] });
    view.show(prize, { take: '<', leave: 'J', more: 0 });
    assert.ok(view.slip.innerHTML.includes('&#60;') && !view.slip.innerHTML.includes('<b><'), 'written safely');
    const seen = [];
    for (let t = 0; t < landsAt(prize); t += 1 / 60) {
      view.move(t);
      const now = `${view.phase} ${view.box.vars['--rarity']}`;
      if (seen.at(-1) !== now) seen.push(now);
    }
    assert.deepEqual(seen, ['climb #5a6170', ...RARITIES.slice(0, 3).map((r) => `climb ${r.color}`), `lock ${RARITIES[2].color}`, `run ${RARITIES[2].color}`]);
    assert.equal(view.rungs[2].className, 'rung lit');
    view.land();
    assert.ok(view.box.classList.contains('landed'));
    view.hide('taken');
    view.move(9);
    assert.ok(!view.box.classList.contains('on'));

    const strip = new PowersHud(/** @type {any} */ (fakePage()));
    strip.update({ ram: 2, tesla: 0 }, { ram: 5 });
    assert.equal(strip.cells.length, 1, 'only what the player has');
    strip.update({ ram: 2 }, { ram: 5 });
    assert.equal(strip.cells[0].el.played, 0);
    strip.update({ ram: 2 }, { ram: 8 });
    strip.update({ ram: 2 }, { ram: 8.1 });
    assert.equal(strip.cells[0].el.played, 1, 'one jump at a time');
    strip.update({}, {});
    assert.equal(strip.el.innerHTML, '');
  } finally {
    globalThis.document = had;
  }
});

test('every powerup and weapon has a sprite, and a headline says what was there before', () => {
  assert.equal(new Set(SPRITES).size, 33);
  assert.ok(spriteHtml('nobody').includes('none'), 'one without a picture does no harm');
  assert.ok(powerBar(10) > powerBar(1) && powerBar(1000) < 1);
  assert.equal(fromTo('+10 % ENGINE POWER', '+28 % ENGINE POWER'), '+10\u00a0%\u00a0>\u00a0+28\u00a0% ENGINE POWER');
  assert.equal(fromTo('A HIT FREE EVERY 36 S', 'A HIT FREE EVERY 30 S'), 'A HIT FREE EVERY 36\u00a0>\u00a030 S');
  assert.equal(fromTo('NO SPIKES', 'NO SPIKES'), 'NO SPIKES');
});

test('nobody goes without a weapon, and no item comes that has nothing to work on', () => {
  const share = { armed: 0, full: 0 };
  let after6 = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const run = new Run(null, seed * 17);
    let row = 0;
    for (let i = 0; i < 14; i++) {
      const [had, empty] = [run.slots.filter(Boolean).map((s) => s.id), run.slots.includes(null)];
      run.add('parts');
      const p = run.open(1);
      if (!had.length) assert.equal(p.type, 'weapon', 'the first box arms');
      row = p.type === 'weapon' ? 0 : row + 1;
      if (empty) assert.ok(row <= 2, 'never more than two items in a row with an empty slot');
      for (const f of p.faces) {
        const { needs } = f.type === 'item' ? ITEM_BY_ID.get(f.id) : {};
        assert.ok(!needs || needs.some((id) => had.includes(id)), `${f.id} with ${had}`);
      }
      run.take();
      if (i === 5) after6 += run.slots.filter(Boolean).length;
    }
    const one = new Run({ slots: [{ id: 'jammer', level: 1 }] }, seed);
    one.add('parts');
    if (one.open(1).type === 'weapon') share.armed++;
    const all = new Run({ slots: five(1) }, seed);
    all.add('parts');
    if (all.open(1).type === 'weapon') share.full++;
    const best = new Run({ slots: five() }, seed);
    best.add('parts');
    assert.equal(best.open(1).type, 'item', 'nothing to better');
  }
  assert.ok(share.armed > 180 && share.armed < 300, `${share.armed} of 600`);
  assert.ok(share.full > 60 && share.full < 140, `${share.full} of 600`);
  assert.ok(after6 / 600 > 2, `${after6 / 600} weapons after six boxes`);
  for (const i of ITEMS) for (const id of i.needs ?? []) assert.ok(WEAPON_IDS.includes(id), `${i.id} needs ${id}`);
});

test('weapon cases fill the empty slots, raise what is there and replace the lowest when all are full', () => {
  let filled = 0;
  for (let seed = 1; seed < 80; seed++) {
    const run = new Run(null, seed);
    for (let i = 0; i < 14; i++) {
      run.add('weapon');
      const p = run.open(1);
      if (p.type === 'weapon') {
        assert.ok(p.rarity >= BOXES.weapon.floor);
        if (p.was) assert.equal(run.slots[p.slot].id, p.id);
        else assert.ok(!run.slots.some((s) => s?.id === p.id));
        if (p.out) assert.ok(run.slots.every((s) => s && s.level >= p.out.level));
        const { name, tag } = prizeText(p);
        assert.ok(name && tag);
      }
      run.take();
      if (i === 0) assert.equal(run.slots.filter(Boolean).length, 1, 'the first case always holds a weapon');
    }
    const ids = run.slots.filter(Boolean).map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, 'never two of a kind');
    for (const s of run.slots) assert.ok(!s || (s.level >= 1 && s.level <= TOP_LEVEL));
    filled += ids.length === SLOTS ? 1 : 0;
  }
  assert.ok(filled > 60, `${filled} runs with all slots full after 14 cases`);
});

test('boxes wait their turn, one too many is luck, and the good ones are kept', () => {
  const run = new Run(null, 3);
  for (let i = 0; i < 4; i++) assert.equal(run.add('parts'), true);
  assert.equal(run.add('black'), false);
  near(run.luck, 0.1);
  assert.deepEqual(run.queue, ['black', 'parts', 'parts', 'parts']);
  assert.ok(run.open(1).rarity >= 3);
  run.reset();
  assert.equal(run.waiting, 0);
});

test('what a box holds follows its odds, and the dry spells end', () => {
  const seen = [0, 0, 0, 0, 0];
  const N = 20000;
  for (let seed = 1; seed <= N; seed++) {
    const run = new Run({ opened: seed % 5, slots: five() }, seed * 131);
    run.add('parts');
    seen[run.open(1).rarity]++;
  }
  new Run(null, 1).odds(1).forEach((p, i) => near(seen[i] / N, p, 0.012, RARITIES[i].id));
  for (let seed = 1; seed < 40; seed++) {
    const run = new Run({ slots: five() }, seed);
    const dry = [0, 0, 0];
    for (let i = 0; i < 150; i++) {
      run.add('parts');
      const { rarity } = run.open(1);
      [2, 3, 4].forEach((r, k) => (dry[k] = rarity >= r ? 0 : dry[k] + 1));
      assert.ok(dry[0] < 8 && dry[1] < 20 && dry[2] < 60, `${dry}`);
      run.reject();
      run.luck = 0;
    }
  }
  const lucky = new Run({ luck: 2.5 }, 1).odds(1);
  assert.ok(lucky[4] > 2 * new Run(null, 1).odds(1)[4]);
});

test('LOCKSMITH keeps the better of two, and a full collection turns a box into luck', () => {
  let [one, two] = [0, 0];
  for (let seed = 1; seed < 3000; seed++) {
    for (const [stacks, add] of /** @type {const} */ ([[{}, 0], [{ locksmith: 1 }, 1]])) {
      const run = new Run({ stacks, slots: five() }, seed);
      run.add('parts');
      const { rarity } = run.open(1);
      if (add) two += rarity;
      else one += rarity;
    }
  }
  assert.ok(two > one * 1.4, `${one} and ${two}`);
  const all = new Run({ stacks: Object.fromEntries(ITEMS.map((i) => [i.id, i.max])), slots: five() }, 1);
  all.add('parts');
  assert.equal(all.open(9), null);
  assert.equal(all.opened, 1, 'the next one has a number of its own');
  near(all.luck, 0.1);
});

test('a reload shows the same prize, and what a save cannot mean is dropped', () => {
  for (let seed = 1; seed < 60; seed++) {
    const run = new Run(null, seed);
    for (const b of ['weapon', 'parts', 'locker']) run.add(b);
    run.open(1);
    run.take();
    const p = run.open(4);
    const again = new Run(JSON.parse(JSON.stringify(run.save())), 999);
    assert.deepEqual(again.open(1), p);
    assert.deepEqual(again.slots, run.slots);
    assert.deepEqual(again.queue, run.queue);
    for (let i = 0; i < 6; i++) run.add('parts');
    assert.ok(run.luck > 0);
    assert.deepEqual(new Run(JSON.parse(JSON.stringify(run.save())), 999).open(1), p, 'luck that came later does not change it');
  }
  for (const junk of [null, 5, [], 'x', { stacks: 3, slots: 'no', queue: {}, prize: 7, luck: -1 }, { slots: [{ id: 'nuke', level: 2 }, { id: 'emp', level: 99 }], stacks: { nitroTank: 99, toString: 2, shield: 1.5 }, queue: ['parts', 'what', 4], prize: { box: 'gold' } }]) {
    const run = new Run(junk, 5);
    assert.equal(run.prize, null);
    assert.ok(run.luck >= 0);
  }
  const mixed = new Run({ slots: [{ id: 'nuke', level: 2 }, { id: 'emp', level: 99 }], stacks: { nitroTank: 99 } }, 5);
  assert.deepEqual(mixed.slots.slice(0, 2), [null, { id: 'emp', level: TOP_LEVEL }]);
  assert.equal(mixed.stacks.nitroTank, 4);
});

test('a run saved before the boxes keeps what it had', () => {
  const run = new Run({ seed: 4, stacks: { coldBottle: 3, capacitor: 2, slickTires: 1, longBurn: 2, phoenix: 1 }, luck: 0.2, queue: [0, 3], offer: { cards: [] } });
  assert.deepEqual(run.stacks, { nitroTank: 3, battery: 2, rainTires: 1, phoenix: 1 });
  near(run.luck, 0.4);
  assert.deepEqual(run.queue, ['parts', 'parts']);
});

test('the bank pays 2 % an item, half more at most, and the pause screen lists the run', () => {
  assert.equal(owning({ battery: 6 }).payout(), 1.12);
  assert.equal(owning(Object.fromEntries(ITEMS.map((i) => [i.id, i.max]))).payout(), 1.5);
  const crew1 = owning({ tireCrew: 1 }).mods;
  const crew2 = owning({ tireCrew: 2 }).mods;
  const crew3 = owning({ tireCrew: 3 }).mods;
  assert.deepEqual(crew1.crew, { flat: 14, gone: 30 });
  assert.deepEqual(crew2.crew, { flat: 9, gone: 20 });
  assert.deepEqual(crew3.crew, { flat: 5, gone: 12 });
  near(crew1.recover, 0.88);
  near(crew2.recover, 0.76);
  near(crew3.recover, 0.64);
  const run = owning({ battery: 2 });
  run.slots[1] = { id: 'mine', level: 3 };
  const html = runHtml(run, 2);
  for (const s of ['SPARE BATTERY', 'STUN MINE', 'LV 3', '+4 %']) assert.ok(html.includes(s), s);
  assert.equal(runHtml(new Run(null, 1), 1), '');
});

test('the items change what they say: armor, shield, push, grip, a slower bust', () => {
  const spec = CARS[0];
  const hullAfter = (/** @type {any} */ run, hits = 1) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    if (run) s.run = run;
    for (let i = 0; i < hits; i++) crash(s, 0, -30);
    return s.hull;
  };
  const plain = 1 - hullAfter(null);
  assert.ok(plain > 0);
  near(1 - hullAfter(owning({ metalPlate: 8 }).mods), plain / 1.8, 1e-9);
  assert.equal(hullAfter(owning({ shield: 1 }).mods), 1, 'the first hard hit does nothing');
  near(1 - hullAfter(owning({ shield: 1 }).mods, 2), plain, 1e-9, 'the second does');
  const n2o = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0 };
  near(stepNitrous({ ...n2o, run: owning({ potentRecipe: 2 }).mods }, spec, true, 1, 5000, 0.1) / stepNitrous({ ...n2o }, spec, true, 1, 5000, 0.1), 0.61 / 0.45);
  const bust = (/** @type {number} */ slack) => {
    const p = new Pursuit();
    p.setHeat(1);
    p.update(1, { seen: true, close: true, speed: 0, units: 1, slack });
    return p.bust;
  };
  near(bust(0), 0.2);
  near(bust(owning({ getaway: 3 }).mods.bust), 1 / 8);
});

test('the items reach the weapons, and only those that are there', () => {
  const a = new Arsenal();
  a.equip([null, { id: 'emp', level: 5 }, null, { id: 'shockwave', level: 1 }, null]);
  assert.deepEqual(a.slots, [null, 'emp', null, 'shockwave', null]);
  assert.equal(a.num('emp').stallTime, 5);
  a.run = owning({ antenna: 4, longWiring: 3, sparkReturn: 2, publicEnemy: 1 }).mods;
  near(a.num('emp').range, 90 * 1.24);
  near(a.num('emp').stallTime, 6.5);
  setBars(a, 3);
  const cop = { id: 1, x: 0, z: 10, vx: 0, vz: 0, yaw: 0, mass: 1500, unit: true, racer: false, kind: 'police', slot: null, clear: true };
  const none = a.step(1 / 60, makeScene({ fire: [true, false, true, false, true], cars: [cop] }));
  assert.equal(none.effects.filter((e) => e.by === 'player').length, 0, 'an empty slot does nothing');
  assert.deepEqual(none.view.slots.map((s) => s.ready), [false, true, false, true, false]);
  const { effects } = a.step(1 / 60, makeScene({ fire: [false, false, false, true, false], cars: [cop] }));
  const push = effects.find((e) => e.type === 'push');
  const calm = new Arsenal();
  setBars(calm, 3);
  const base = calm.step(1 / 60, makeScene({ heat: 0, chase: null, fire: [false, true, false, false, false], cars: [cop] })).effects.find((e) => e.type === 'push');
  assert.ok(push.damage > base.damage * 1.39, 'eight percent a heat level, five levels, and more reach');
  near(a.bars, 3 - 1 + 0.4, 1e-6, 'SPARK RETURN');
});

test('MIRROR PAINT throws a police shockwave back, once in a while', () => {
  const rhino = { id: 9, x: 0, z: -6, vx: 0, vz: 0, yaw: 0, mass: 2400, unit: true, racer: false, kind: 'police-heavy', slot: 'bumper', clear: true };
  const hits = (/** @type {any} */ run) => {
    const a = new Arsenal({ rand: () => 0 });
    a.equip(Array(5).fill(null));
    a.run = run;
    const out = [];
    for (let i = 0; i < 60 * 12; i++) out.push(...a.step(1 / 60, makeScene({ cars: [rhino] })).effects);
    return [out.some((e) => e.type === 'playerPush'), out.some((e) => e.type === 'push' && e.id === 9)];
  };
  assert.deepEqual(hits(noMods()), [true, false]);
  assert.deepEqual(hits(owning({ mirrorPaint: 1 }).mods), [false, true]);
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
  assert.equal(torque, spec.engine.peakTorque * NITROUS.torque);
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

test('an empty bottle gives nothing until some of it is back, however fast the car goes', () => {
  const spec = carById('hayate');
  const s = { n2o: 0.02, n2oOn: false, engineOn: true, blown: false, gear: 5, temp: 90, damage: 0 };
  let on = 0;
  for (let i = 0; i < 120 * 3; i++) {
    if (stepNitrous(s, spec, true, 1, 5000, 1 / 120) > 0) on++;
    // What driving at 250 km/h earns while it does not flow.
    if (!s.n2oOn) s.n2o += 0.04 / 120;
  }
  assert.ok(on / 120 < 0.25, `${(on / 120).toFixed(2)} s of push out of an empty bottle`);
  s.n2o = NITROUS.relight;
  assert.ok(stepNitrous(s, spec, true, 1, 5000, 1 / 120) > 0);
  s.n2o = 0.05;
  assert.ok(stepNitrous(s, spec, true, 1, 5000, 1 / 120) > 0, 'one that has not run dry gives its last');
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

test('KINETIC CAPACITOR adds a bar, and a reset of the weapons keeps the run', () => {
  const a = new Arsenal();
  assert.equal(a.maxBars, MAX_BARS);
  const run = owning({ kinetic: 1 });
  a.run = run.mods;
  assert.equal(a.maxBars, 4);
  a.earn(10);
  assert.equal(a.bars, 4);
  a.reset();
  assert.equal(a.run, run.mods);
  assert.equal(a.bars, 1);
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

test('a spike deflector is only offered where spike strips lie', () => {
  const seen = (/** @type {number} */ heat) => {
    let n = 0;
    for (let seed = 1; seed < 900; seed++) {
      const run = new Run({ dry: { works: 7 }, slots: five() }, seed);
      run.add('locker');
      if (run.open(heat).id === 'deflector') n++;
    }
    return n;
  };
  assert.equal(seen(1), 0);
  assert.ok(seen(4) > 60);
  assert.equal(ITEM_BY_ID.get('deflector').max, 1);
});

test('burst after burst in top gear leaves the engine of every car whole', () => {
  for (const spec of CARS) {
    for (const kmh of [144, 198, 234]) {
      const s = createVehicleState(spec);
      placeVehicle(s, spec, 0, 0, 0, flat);
      Object.assign(s, { vz: kmh / 3.6, speed: kmh / 3.6, ignition: true, engineOn: true });
      for (let i = 0; i < 120 * 24; i++) {
        s.push = i % 960 < 864 ? 14 : 22;
        if (s.speed > 95) s.push = 0;
        stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0, shiftUp: false, shiftDown: false, manual: false }, flat, 1 / 120);
      }
      assert.ok(!s.blown && s.damage < 0.3, `${spec.id} from ${kmh}: ${s.damage.toFixed(2)}${s.blown ? ' blown' : ''}`);
    }
  }
});

test('oil poison builds up with a weak nitrous system, eats the hull and fades, and never ends the car', () => {
  const car = (/** @type {any} */ run, over = {}) => ({ hull: 1, poison: 0, n2oOn: true, push: 0, totaled: false, run, ...over });
  const bottle = (/** @type {any} */ s) => {
    let drip = 0;
    for (let i = 0; i < 8 * 60; i++) drip = Math.max(drip, stepPoison(s, 1 / 60));
    return drip;
  };
  const weak = car(noMods());
  assert.ok(bottle(weak) > 0.9, 'it drips');
  near(weak.poison, POISON.bottle, 0.01);
  assert.ok(weak.hull < 0.99 && weak.hull > 0.95, `${weak.hull}`);
  weak.n2oOn = false;
  for (let i = 0; i < 60 * 12; i++) stepPoison(weak, 1 / 60);
  assert.equal(weak.poison, 0);
  const { hull } = weak;
  stepPoison(weak, 1);
  assert.equal(weak.hull, hull, 'over is over');

  const garage = car(noMods(), { tune: { bottle: 13 } });
  for (let i = 0; i < 13 * 60; i++) stepPoison(garage, 1 / 60);
  near(garage.poison, POISON.bottle * POISON.clean[3], 0.01, 'the best bottle of the garage leaks least');

  const clean = car(owning({ nitroTank: 2, potentRecipe: 2 }).mods);
  assert.equal(bottle(clean), 0);
  assert.equal(clean.hull, 1);

  const bad = car(noMods(), { hull: 0.2, n2oOn: false });
  for (let i = 0; i < 60 * 200; i++) {
    addPoison(bad, 0.01);
    stepPoison(bad, 1 / 60);
  }
  assert.equal(bad.hull, POISON.floor);
});
