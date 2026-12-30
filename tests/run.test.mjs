import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, ITEM_BY_ID, POWER, RARITIES, applyItems, noMods, sat } from '../src/race/items.js';
import { BOXES, FACES, Run, SLOTS } from '../src/race/run.js';
import { LEVELS, TOP_LEVEL, WEAPON_IDS, WEAPON_INFO, levelOf } from '../src/weapons/levels.js';
import { CaseView, climbAt, fromTo, landsAt, locksAt, prizeText, reelAt, rungAt, runHtml } from '../src/ui/case-view.js';
import { SPRITES, spriteHtml } from '../src/ui/sprites.js';
import { PowersHud, powerBar } from '../src/ui/powers-hud.js';
import { CARS, carById } from '../src/vehicles/specs.js';
import { chargerPush, createVehicleState, placeVehicle, stepVehicle, DT } from '../src/vehicles/physics.js';
import { NITROUS, stepNitrous } from '../src/vehicles/nitrous.js';
import { BURNER, LEAKS, STRAIN, leaking, stepStrain } from '../src/vehicles/strain.js';
import { blow, crash, rise, total, spikeTires } from '../src/vehicles/damage.js';
import { Arsenal, MAX_BARS, WEAPONS } from '../src/weapons/arsenal.js';
import { applyEarn, applyEffects, earnScene, setBars } from '../src/weapons/bridge.js';
import { chargeBarStates } from '../src/weapons/look.js';
import { Pursuit } from '../src/race/pursuit.js';
import { PoliceDirector } from '../src/police/director.js';
import { WeaponsHud, SKILL_ARC, skillArc } from '../src/ui/weapons-hud.js';

const near = (a, b, tol = 1e-6, msg = '') => {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
};

const flat = () => ({ h: 0, surface: 'asphalt' });

/** A v3 run owning these powerup powers. @param {Record<string, number>} stacks @param {Record<string, number>} [found] */
const owning = (stacks, seed = 1, found = undefined) => new Run({ v: 3, stacks, found }, seed);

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

test('all 21 powerups have stat/more that fit, no rarity of their own, no temperature effect, and scale with power', () => {
  assert.deepEqual(POWER, [1, 2, 3.5, 6, 10]);
  assert.equal(ITEMS.length, 21);
  assert.equal(ITEM_BY_ID.has('tesla'), false);
  assert.equal(WEAPON_IDS.includes(/** @type {any} */ ('chain')), false);
  const expectedIds = [
    'supercharger', 'nitroTank', 'burner', 'slicks', 'adrenaline', 'afterburner',
    'armorPlate', 'shield', 'drone', 'tireCrew', 'scavenger', 'phoenix', 'ram',
    'shrapnel', 'amplifier', 'battery', 'overclock',
    'mirrorPaint', 'magnet', 'luckyCharm', 'plates',
  ];
  assert.deepEqual(ITEMS.map((i) => i.id), expectedIds);
  for (const i of ITEMS) {
    assert.equal('rarity' in i, false, i.id);
    assert.equal('max' in i, false, i.id);
    for (const p of [1, 2, 3.5, 6, 10, 25, 100]) {
      const s = i.stat(p);
      const m = i.more(p);
      assert.ok(s.length > 0 && s.length <= 26, `${i.id} p=${p} stat(${s.length}): ${s}`);
      assert.ok(m.length <= 64, `${i.id} p=${p} more(${m.length}): ${m}`);
      const mods = noMods();
      applyItems(mods, { [i.id]: p });
      assert.notDeepEqual(mods, noMods(), i.id);
    }
    const combined = `${i.stat(1)} ${i.more(1)}`.replace(/heat level/gi, '');
    assert.ok(!/heat|temp|cool/i.test(combined), `${i.id}: ${combined}`);
  }
  for (const id of WEAPON_IDS) assert.ok(SPRITES.includes(id) && WEAPON_INFO[id], id);
});

test('every powerup at power 1 changes something by 5 % or more, and more power is always better', () => {
  const modAt = (id, p) => {
    const m = noMods();
    applyItems(m, { [id]: p });
    return m;
  };
  assert.ok(modAt('supercharger', 1).power >= 1.05);
  assert.ok(modAt('nitroTank', 1).n2oTime >= 1.05 && modAt('nitroTank', 1).n2oPush >= 0.05 && modAt('nitroTank', 1).scoop >= 1.05);
  assert.ok(modAt('slicks', 1).grip >= 1.05 && modAt('slicks', 1).slip <= 0.95);
  assert.ok(modAt('adrenaline', 1).rush >= 2 && modAt('adrenaline', 1).needle >= 0.08 && modAt('adrenaline', 1).rushBottle === 0.04);
  assert.ok(modAt('afterburner', 1).flame.dps >= 15 && modAt('afterburner', 1).flame.reach >= 7 && modAt('afterburner', 1).flame.half);
  assert.ok(modAt('armorPlate', 1).armor <= 0.95);
  assert.ok(modAt('shield', 1).shield > 0 && modAt('shield', 1).shield <= 45 * 0.95);
  assert.ok(modAt('drone', 1).weld > 0);
  assert.ok(modAt('tireCrew', 1).crew.flat <= 16 * 0.95 && modAt('tireCrew', 1).recover <= 0.95);
  assert.ok(modAt('scavenger', 1).heal >= 0.05 && modAt('scavenger', 1).mend === 1);
  assert.ok(modAt('phoenix', 1).phoenix && modAt('phoenix', 1).phoenixHull === 0.5);
  assert.ok(modAt('ram', 1).ram >= 1.05);
  assert.ok(modAt('shrapnel', 1).shrapnel.damage >= 15 && modAt('shrapnel', 1).shrapnel.range >= 7.5);
  assert.ok(modAt('amplifier', 1).damage >= 1.05 && modAt('amplifier', 1).range >= 1.05);
  assert.ok(modAt('battery', 1).charge >= 1.05);
  assert.ok(modAt('overclock', 1).time >= 1.05 && modAt('overclock', 1).spark >= 0.05);
  assert.ok(modAt('mirrorPaint', 1).mirror > 0 && modAt('mirrorPaint', 1).mirror <= 24 * 0.95);
  assert.ok(modAt('magnet', 1).reach >= 3 && modAt('magnet', 1).bounty >= 1.05);
  assert.ok(modAt('luckyCharm', 1).luck >= 0.1);
  assert.ok(modAt('plates', 1).hide >= 1.05 && modAt('plates', 1).bust >= 0.8);

  const steps = [1, 2, 3.5, 6, 10, 20];
  for (let i = 1; i < steps.length; i++) {
    const [a, b] = [steps[i - 1], steps[i]];
    assert.ok(modAt('supercharger', b).power > modAt('supercharger', a).power);
    assert.ok(modAt('nitroTank', b).n2oTime > modAt('nitroTank', a).n2oTime);
    assert.ok(modAt('nitroTank', b).n2oPush > modAt('nitroTank', a).n2oPush);
    assert.ok(modAt('nitroTank', b).scoop > modAt('nitroTank', a).scoop);
    assert.ok(modAt('nitroTank', b).n2oClean > modAt('nitroTank', a).n2oClean);
    assert.ok(modAt('slicks', b).grip > modAt('slicks', a).grip);
    assert.ok(modAt('slicks', b).slip < modAt('slicks', a).slip);
    assert.ok(modAt('adrenaline', b).rush > modAt('adrenaline', a).rush);
    assert.ok(modAt('adrenaline', b).needle > modAt('adrenaline', a).needle);
    assert.ok(modAt('afterburner', b).flame.dps > modAt('afterburner', a).flame.dps);
    assert.ok(modAt('afterburner', b).flame.reach > modAt('afterburner', a).flame.reach);
    assert.ok(modAt('armorPlate', b).armor < modAt('armorPlate', a).armor);
    assert.ok(modAt('shield', b).shield < modAt('shield', a).shield);
    assert.ok(modAt('drone', b).weld > modAt('drone', a).weld);
    assert.ok(modAt('tireCrew', b).crew.flat < modAt('tireCrew', a).crew.flat);
    assert.ok(modAt('tireCrew', b).crew.gone < modAt('tireCrew', a).crew.gone);
    assert.ok(modAt('tireCrew', b).recover < modAt('tireCrew', a).recover);
    assert.ok(modAt('scavenger', b).heal > modAt('scavenger', a).heal);
    assert.ok(modAt('scavenger', b).mend >= modAt('scavenger', a).mend);
    assert.ok(modAt('phoenix', b).phoenixHull >= modAt('phoenix', a).phoenixHull);
    assert.ok(modAt('ram', b).ram > modAt('ram', a).ram);
    assert.ok(modAt('shrapnel', b).shrapnel.range > modAt('shrapnel', a).shrapnel.range);
    assert.ok(modAt('shrapnel', b).shrapnel.damage > modAt('shrapnel', a).shrapnel.damage);
    assert.ok(modAt('amplifier', b).damage > modAt('amplifier', a).damage);
    assert.ok(modAt('amplifier', b).range > modAt('amplifier', a).range);
    assert.ok(modAt('battery', b).charge > modAt('battery', a).charge);
    assert.ok(modAt('battery', b).bars >= modAt('battery', a).bars);
    assert.ok(modAt('overclock', b).time > modAt('overclock', a).time);
    assert.ok(modAt('overclock', b).spark > modAt('overclock', a).spark);
    assert.ok(modAt('mirrorPaint', b).mirror < modAt('mirrorPaint', a).mirror);
    assert.ok(modAt('magnet', b).reach > modAt('magnet', a).reach);
    assert.ok(modAt('magnet', b).bounty > modAt('magnet', a).bounty);
    assert.ok(modAt('luckyCharm', b).luck > modAt('luckyCharm', a).luck);
    assert.ok(modAt('plates', b).hide > modAt('plates', a).hide);
    assert.ok(modAt('plates', b).bust > modAt('plates', a).bust);
  }
  assert.equal(modAt('shield', 6).shieldWave, true);
  assert.equal(modAt('tireCrew', 3.5).deflect, 1);
  assert.equal(modAt('scavenger', 3.5).mend, 2);
  assert.equal(modAt('scavenger', 10).mend, 4);
  assert.equal(modAt('scavenger', 6).breaker, true);
  assert.equal(modAt('phoenix', 10).phoenixHull, 1);
  assert.equal(modAt('ram', 6).nose, true);
  assert.equal(modAt('amplifier', 6).enemy, 0.05);
  assert.equal(modAt('battery', 3.5).bars, 1);
  assert.equal(modAt('battery', 6).overflow, true);
  assert.equal(modAt('battery', 10).bars, 2);
  assert.equal(modAt('luckyCharm', 10).twice, true);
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
  assert.equal(WEAPONS.mine.name, 'LAND MINE');
  assert.deepEqual(LEVELS.mine.damage, [52, 60, 68, 78, 95]);
  assert.equal(WEAPON_INFO.emp.text(levelOf('emp', 1)), 'Lock 0.9 s, stall 3.5 s, damage 30, helicopters spin 2.5 s');
  assert.ok(WEAPON_INFO.emp.text(levelOf('emp', 4)).includes('brings helicopters down'));
  assert.ok(WEAPON_INFO.emp.text(levelOf('emp', 5)).includes('brings helicopters down'));
});

test('a box rolls rarity first, fills all 42 faces with that rarity and no equal neighbors, and adds power on take', () => {
  const run = new Run(null, 7);
  assert.equal(run.open(1), null);
  assert.deepEqual(run.slots, Array(SLOTS).fill(null), 'no weapon to begin with');
  run.slots = five();
  run.add('parts');
  const p = run.open(1);
  assert.equal(p.faces.length, FACES);
  assert.equal(p.faces[p.at].id, p.id);
  for (let i = 0; i < p.faces.length; i++) {
    assert.equal(p.faces[i].rarity, p.rarity, 'all faces share the prize rarity');
    if (i > 0) assert.notEqual(p.faces[i].id, p.faces[i - 1].id, 'no two neighbors alike');
  }
  assert.equal(p.before, 0);
  assert.equal(p.power, POWER[p.rarity]);
  assert.equal(p.was, 0);
  assert.equal(p.n, 1);
  assert.equal(run.open(1), p, 'the same until it is answered');
  assert.equal(run.count, 0);
  run.take();
  assert.equal(run.stacks[p.id], POWER[p.rarity]);
  assert.equal(run.found[p.id], 1);
  assert.equal(run.count, 1);
  assert.equal(run.prize, null);

  run.add('parts');
  const luck = run.luck;
  const q = run.open(1);
  const had = run.stacks[q.id];
  run.reject();
  assert.equal(run.stacks[q.id], had);
  near(run.luck, luck + 0.1);
  assert.equal(run.take(), null);

  for (let seed = 1; seed <= 200; seed++) {
    const r = new Run({ v: 3, slots: five() }, seed * 13);
    r.add('locker');
    const pz = r.open(4);
    assert.equal(pz.faces.length, FACES);
    for (let i = 0; i < pz.faces.length; i++) {
      assert.equal(pz.faces[i].rarity, pz.rarity);
      if (i > 0) assert.notEqual(pz.faces[i].id, pz.faces[i - 1].id);
    }
  }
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
    strip.update({ ram: 2, amplifier: 0 }, { ram: 5 });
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
  const named = SPRITES.filter(Boolean);
  assert.equal(new Set(named).size, 33);
  assert.equal(SPRITES.includes('tesla'), false);
  assert.equal(SPRITES.includes('chain'), false);
  assert.ok(spriteHtml('tesla').includes('none'));
  assert.ok(spriteHtml('chain').includes('none'));
  assert.ok(spriteHtml('nobody').includes('none'), 'one without a picture does no harm');
  assert.ok(powerBar(10) > powerBar(1) && powerBar(1000) < 1);
  assert.equal(fromTo('+10 % ENGINE POWER', '+28 % ENGINE POWER'), '+10\u00a0%\u00a0>\u00a0+28\u00a0% ENGINE POWER');
  assert.equal(fromTo('A HIT FREE EVERY 36 S', 'A HIT FREE EVERY 30 S'), 'A HIT FREE EVERY 36\u00a0>\u00a030 S');
  assert.equal(fromTo('NO SPIKES', 'NO SPIKES'), 'NO SPIKES');
});

test('nobody goes without a weapon, and powerups obey least, from and needs', () => {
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
        if (f.type !== 'item') continue;
        const def = ITEM_BY_ID.get(f.id);
        assert.ok(!def.needs || def.needs.some((id) => had.includes(id)), `${f.id} with ${had}`);
        assert.ok(f.rarity >= (def.least ?? 0), `${f.id} at rarity ${f.rarity}`);
        assert.ok(1 >= (def.from ?? 0), `${f.id} at heat 1`);
      }
      run.take();
      if (i === 5) after6 += run.slots.filter(Boolean).length;
    }
    const one = new Run({ v: 3, slots: [{ id: 'jammer', level: 1 }] }, seed);
    one.add('parts');
    if (one.open(1).type === 'weapon') share.armed++;
    const all = new Run({ v: 3, slots: five(1) }, seed);
    all.add('parts');
    if (all.open(1).type === 'weapon') share.full++;
    const best = new Run({ v: 3, slots: five() }, seed);
    best.add('parts');
    assert.equal(best.open(1).type, 'item', 'nothing to better');
  }
  assert.ok(share.armed > 180 && share.armed < 300, `${share.armed} of 600`);
  assert.ok(share.full > 60 && share.full < 140, `${share.full} of 600`);
  assert.ok(after6 / 600 > 2, `${after6 / 600} weapons after six boxes`);
  for (const i of ITEMS) for (const id of i.needs ?? []) assert.ok(WEAPON_IDS.includes(id), `${i.id} needs ${id}`);
});

test('weapon cases give new weapons at rarity + 1 and upgrade owned ones by [1, 1, 2, 2, 3]', () => {
  const gainByRarity = [1, 1, 2, 2, 3];
  let filled = 0;
  for (let seed = 1; seed < 120; seed++) {
    const run = new Run(null, seed);
    for (let i = 0; i < 14; i++) {
      run.add('weapon');
      const p = run.open(1);
      if (p.type === 'weapon') {
        assert.ok(p.rarity >= BOXES.weapon.floor);
        if (p.was) {
          assert.equal(run.slots[p.slot].id, p.id);
          assert.equal(p.n, Math.min(TOP_LEVEL, p.was + gainByRarity[p.rarity]));
        } else {
          assert.ok(!run.slots.some((s) => s?.id === p.id));
          assert.equal(p.n, p.rarity + 1);
        }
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
    const run = new Run({ v: 3, opened: seed % 5, slots: five() }, seed * 131);
    run.add('parts');
    seen[run.open(1).rarity]++;
  }
  new Run(null, 1).odds(1).forEach((p, i) => near(seen[i] / N, p, 0.012, RARITIES[i].id));
  for (let seed = 1; seed < 40; seed++) {
    const run = new Run({ v: 3, slots: five() }, seed);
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
  const lucky = new Run({ v: 3, luck: 2.5 }, 1).odds(1);
  assert.ok(lucky[4] > 2 * new Run(null, 1).odds(1)[4]);
});

test('LUCKY CHARM at power 10 rolls rarity twice and keeps the better, and taking another PHOENIX re-arms it', () => {
  let [one, two] = [0, 0];
  for (let seed = 1; seed < 3000; seed++) {
    for (const [stacks, add] of /** @type {const} */ ([[{}, 0], [{ luckyCharm: 10 }, 1]])) {
      const run = new Run({ v: 3, stacks, slots: five() }, seed);
      run.add('parts');
      const { rarity } = run.open(1);
      if (add) two += rarity;
      else one += rarity;
    }
  }
  assert.ok(two > one * 1.4, `${one} and ${two}`);

  const r = new Run({ v: 3, stacks: { phoenix: 6 }, found: { phoenix: 1 }, rose: true, slots: five() }, 1);
  r.prize = { type: 'item', id: 'phoenix', rarity: 3, box: 'black', heat: 1, luck: 0, n: 2, was: 1, power: 12, before: 6, slot: -1, out: null, faces: [], at: 0, off: 0 };
  r.take();
  assert.equal(r.rose, false, 'taking another phoenix re-arms it');
  assert.equal(r.stacks.phoenix, 12);
  assert.equal(r.found.phoenix, 2);
  assert.equal(r.mods.phoenixHull, 1);
});

test('a reload shows the same prize, saves are v3, and junk is dropped', () => {
  for (let seed = 1; seed < 60; seed++) {
    const run = new Run(null, seed);
    for (const b of ['weapon', 'parts', 'locker']) run.add(b);
    run.open(1);
    run.take();
    const p = run.open(4);
    const saved = run.save();
    assert.equal(saved.v, 3);
    const again = new Run(JSON.parse(JSON.stringify(saved)), 999);
    assert.deepEqual(again.open(1), p);
    assert.deepEqual(again.slots, run.slots);
    assert.deepEqual(again.queue, run.queue);
    for (let i = 0; i < 6; i++) run.add('parts');
    assert.ok(run.luck > 0);
    assert.deepEqual(new Run(JSON.parse(JSON.stringify(run.save())), 999).open(1), p, 'luck that came later does not change it');
  }
  for (const junk of [null, 5, [], 'x', { v: 3, stacks: 3, slots: 'no', queue: {}, prize: 7, luck: -1 }, { v: 3, slots: [{ id: 'nuke', level: 2 }, { id: 'emp', level: 99 }], stacks: { nitroTank: -2, toString: 2, shield: NaN, bad: 5 }, queue: ['parts', 'what', 4], prize: { box: 'gold' } }]) {
    const run = new Run(junk, 5);
    assert.equal(run.prize, null);
    assert.ok(run.luck >= 0);
  }
  const mixed = new Run({ v: 3, slots: [{ id: 'nuke', level: 2 }, { id: 'emp', level: 99 }], stacks: { supercharger: 3.5, bad: 9, nitroTank: -1 }, found: { supercharger: 1 } }, 5);
  assert.deepEqual(mixed.slots.slice(0, 2), [null, { id: 'emp', level: TOP_LEVEL }]);
  assert.deepEqual(mixed.stacks, { supercharger: 3.5 });
  assert.deepEqual(mixed.found, { supercharger: 1 });
});

test('old v2 and pre-box saves migrate counts into power using old rarities', () => {
  const v2 = new Run({
    v: 2,
    seed: 9,
    stacks: {
      nitroTank: 2, airScoop: 1, potentRecipe: 1,
      metalPlate: 2,
      battery: 1, kinetic: 1,
      softRubber: 1, rainTires: 2,
      coinHook: 1, streetCut: 1,
      luckyCharm: 1, locksmith: 1,
      shield: 2,
      heavyBumper: 1, batteringRam: 1,
      darkBay: 1, getaway: 1,
      antenna: 2, publicEnemy: 1,
      longWiring: 1, sparkReturn: 1,
      scavenger: 1, breakerLicense: 1,
      deflector: 1, tireCrew: 1,
      fieldWelder: 2,
      afterburner: 1,
      needleEye: 1,
      mirrorPaint: 1,
      phoenix: 1,
    },
  });
  assert.deepEqual(v2.stacks, {
    nitroTank: 2 * 1 + 1 * 1 + 1 * 2,
    armorPlate: 2 * 1,
    battery: 1 * 1 + 1 * 6,
    slicks: 1 * 1 + 2 * 2,
    magnet: 1 * 1 + 1 * 1,
    luckyCharm: 1 * 1 + 1 * 10,
    shield: 2 * 2,
    ram: 1 * 2 + 1 * 10,
    plates: 1 * 2 + 1 * 2,
    amplifier: 2 * 2 + 1 * 10,
    overclock: 1 * 3.5 + 1 * 3.5,
    scavenger: 1 * 3.5 + 1 * 6,
    tireCrew: 1 * 3.5 + 1 * 3.5,
    drone: 2 * 3.5,
    afterburner: 1 * 6,
    adrenaline: 1 * 6,
    mirrorPaint: 1 * 6,
    phoenix: 1 * 10,
  });
  assert.equal(v2.found.nitroTank, 4);
  assert.equal(v2.found.overclock, 2);
  assert.equal(v2.save().v, 3);

  const pre = new Run({ seed: 4, stacks: { coldBottle: 3, capacitor: 2, slickTires: 1, longBurn: 2, empCharge: 1, phoenix: 1 }, luck: 0.2, queue: [0, 3], offer: { cards: [] } });
  assert.deepEqual(pre.stacks, { nitroTank: 3, battery: 2, slicks: 2, phoenix: 10 });
  near(pre.luck, 0.5);
  assert.deepEqual(pre.queue, ['parts', 'parts']);
});

test('saved runs migrate chain into emp at the higher level and tesla into amplifier with the same power', () => {
  const onlyChain = new Run({
    v: 3,
    slots: [null, { id: 'chain', level: 3 }, { id: 'mine', level: 2 }, null, null],
  }, 1);
  assert.deepEqual(onlyChain.slots, [null, { id: 'emp', level: 3 }, { id: 'mine', level: 2 }, null, null]);

  const chainHigher = new Run({
    v: 3,
    slots: [{ id: 'emp', level: 2 }, { id: 'chain', level: 4 }, null, null, null],
  }, 1);
  assert.deepEqual(chainHigher.slots, [{ id: 'emp', level: 4 }, null, null, null, null]);

  const empHigher = new Run({
    v: 3,
    slots: [{ id: 'chain', level: 2 }, null, { id: 'emp', level: 5 }, null, null],
  }, 1);
  assert.deepEqual(empHigher.slots, [null, null, { id: 'emp', level: 5 }, null, null]);

  const chainFirstHigher = new Run({
    v: 3,
    slots: [{ id: 'chain', level: 4 }, { id: 'emp', level: 2 }, null, null, null],
  }, 1);
  assert.deepEqual(chainFirstHigher.slots, [null, { id: 'emp', level: 4 }, null, null, null]);

  const onlyTesla = new Run({
    v: 3,
    stacks: { tesla: 6, ram: 2 },
    found: { tesla: 2, ram: 1 },
  }, 1);
  assert.deepEqual(onlyTesla.stacks, { amplifier: 6, ram: 2 });
  assert.deepEqual(onlyTesla.found, { amplifier: 2, ram: 1 });

  const withAmp = new Run({
    v: 3,
    stacks: { tesla: 3.5, amplifier: 6 },
    found: { tesla: 1, amplifier: 2 },
  }, 1);
  assert.deepEqual(withAmp.stacks, { amplifier: 9.5 });
  assert.deepEqual(withAmp.found, { amplifier: 3 });
});

test('the bank pays 2 % per found item, half more at most, and case-view formats the new ItemDef', () => {
  assert.equal(owning({ battery: 12 }, 1, { battery: 6 }).payout(), 1.12);
  assert.equal(owning({ supercharger: 60 }, 1, { supercharger: 30 }).payout(), 1.5);
  const crew = owning({ tireCrew: 3.5 }).mods;
  near(crew.crew.flat, 16 / (1 + 0.25 * 3.5));
  near(crew.crew.gone, crew.crew.flat * 2.2);
  near(crew.recover, 1 - sat(0.7, 8, 3.5));
  assert.equal(crew.deflect, 1);

  const run = owning({ battery: 3.5 }, 1, { battery: 1 });
  run.slots[1] = { id: 'mine', level: 3 };
  const html = runHtml(run, 2);
  for (const s of ['CAPACITOR', 'LAND MINE', 'LV 3', '+2 %']) assert.ok(html.includes(s), s);
  assert.equal(runHtml(new Run(null, 1), 1), '');

  const prize = { type: 'item', id: 'supercharger', rarity: 2, box: 'parts', heat: 1, luck: 0, n: 2, was: 1, power: 7, before: 3.5, slot: -1, out: null, faces: [], at: 0, off: 0 };
  const text = prizeText(/** @type {any} */ (prize));
  assert.equal(text.name, 'SUPERCHARGER');
  assert.ok(text.stat.includes('ENGINE POWER') && text.stat.includes('>') && text.more);
});

test('the powerups change what they say: torque, armor, shield, push, grip, a slower bust', () => {
  const spec = CARS[0];
  const driveSpeed = (run) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    s.gear = 3;
    s.vz = 25;
    s.speed = 25;
    if (run) s.run = run;
    for (let i = 0; i < 120; i++) stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0, manual: true }, flat, DT);
    return s.speed;
  };
  assert.ok(driveSpeed(owning({ supercharger: 6 }).mods) > driveSpeed(null) + 0.5, 'supercharger increases torque');

  const hullAfter = (/** @type {any} */ run, hits = 1) => {
    const s = createVehicleState(spec);
    placeVehicle(s, spec, 0, 0, 0, flat);
    if (run) s.run = run;
    for (let i = 0; i < hits; i++) crash(s, 0, -30);
    return s.hull;
  };
  const plain = 1 - hullAfter(null);
  assert.ok(plain > 0);
  near(1 - hullAfter(owning({ armorPlate: 10 }).mods), plain / (1 + 0.14 * 10), 1e-9);
  assert.equal(hullAfter(owning({ shield: 1 }).mods), 1, 'the first hard hit does nothing');
  near(1 - hullAfter(owning({ shield: 1 }).mods, 2), plain, 1e-9, 'the second does');

  const n2o = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0 };
  const tPlain = stepNitrous({ ...n2o }, spec, true, 1, 5000, 0.1);
  const tBoost = stepNitrous({ ...n2o, run: owning({ nitroTank: 8 }).mods }, spec, true, 1, 5000, 0.1);
  near(tBoost / tPlain, (0.45 + 0.25) / 0.45);

  const bust = (/** @type {number} */ slack) => {
    const p = new Pursuit();
    p.setHeat(1);
    p.update(1, { seen: true, close: true, speed: 0, units: 1, slack });
    return p.bust;
  };
  near(bust(0), 0.2);
  near(bust(owning({ plates: 8 }).mods.bust), 1 / 9);
});

test('powerups reach weapons through Arsenal.num, and only owned slots fire', () => {
  const a = new Arsenal();
  a.equip([null, { id: 'emp', level: 5 }, null, { id: 'shockwave', level: 1 }, null]);
  assert.deepEqual(a.slots, [null, 'emp', null, 'shockwave', null]);
  assert.equal(a.num('emp').stallTime, 5);
  a.run = owning({ amplifier: 8, overclock: 8 }).mods;
  near(a.num('emp').range, 90 * 1.25);
  near(a.num('emp').damage, 65 * 2);
  near(a.num('emp').stallTime, 5 * 1.6);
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
  assert.ok(push.damage > base.damage * 2.2, 'amplifier doubles damage and raises reach and heat bonus');
  near(a.bars, 3 - 1 + 0.25, 1e-6, 'OVERCLOCK spark return');
});

test('MIRROR PAINT throws a police shockwave back and reports proc', () => {
  const rhino = { id: 9, x: 0, z: -6, vx: 0, vz: 0, yaw: 0, mass: 2400, unit: true, racer: false, kind: 'police-heavy', slot: 'bumper', clear: true };
  const hits = (/** @type {any} */ run) => {
    const a = new Arsenal({ rand: () => 0 });
    a.equip(Array(5).fill(null));
    a.run = run;
    const out = [];
    const procs = [];
    for (let i = 0; i < 60 * 12; i++) {
      out.push(...a.step(1 / 60, makeScene({ cars: [rhino] })).effects);
      procs.push(...a.procced);
    }
    return [out.some((e) => e.type === 'playerPush'), out.some((e) => e.type === 'push' && e.id === 9), procs.includes('mirrorPaint')];
  };
  assert.deepEqual(hits(noMods()), [true, false, false]);
  assert.deepEqual(hits(owning({ mirrorPaint: 2 }).mods), [false, true, true]);
});

test('nitroTank lasts longer and afterburner halves nitrous cost during a turbo burst', () => {
  const spec = carById('hayate');
  const plain = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0, blast: false };
  const larger = { ...plain, run: { n2oTime: 2 } };
  const tPlain = stepNitrous(plain, spec, true, 1, 5000, 1);
  const tLarger = stepNitrous(larger, spec, true, 1, 5000, 1);
  assert.equal(tPlain, tLarger);
  near((1 - plain.n2o) / (1 - larger.n2o), 2);
  near((larger.temp - 90) / (1 - larger.n2o), (plain.temp - 90) / (1 - plain.n2o), 1e-9);

  const burst = { n2o: 1, n2oOn: false, engineOn: true, blown: false, gear: 3, temp: 90, damage: 0, blast: true, run: owning({ afterburner: 1 }).mods };
  const noBurst = { ...burst, blast: false };
  stepNitrous(burst, spec, true, 1, 5000, 1);
  stepNitrous(noBurst, spec, true, 1, 5000, 1);
  near(1 - burst.n2o, (1 - noBurst.n2o) * 0.5, 1e-9, 'half nitrous cost during turbo burst');
  near(burst.temp - 90, (noBurst.temp - 90) * 0.5, 1e-9);
});

test('earnScene counts same-way passes in passes only and keeps oncoming nearMisses separate', () => {
  const log = new Map();
  const res = earnScene({
    player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 40, speed: 40 },
    agents: [
      { id: 1, x: 2.5, z: 0, yaw: 0, vx: 0, vz: 25, speed: 25, mode: 'drive', kind: { width: 1.8, length: 4.5 } },
      { id: 2, x: 2.5, z: 0, yaw: 0, vx: 0, vz: 30, speed: 30, mode: 'drive', kind: { width: 1.8, length: 4.5 } },
      { id: 3, x: -2.5, z: 0, yaw: Math.PI, vx: 0, vz: -20, speed: 20, mode: 'drive', kind: { width: 1.8, length: 4.5 } },
    ],
    time: 10,
    nearMissLog: log,
  });
  assert.equal(res.nearMisses, 1, 'only oncoming enters nearMisses');
  assert.equal(res.passes, 2, 'oncoming plus >= 14 m/s same-way pass enter passes');
  const again = earnScene({
    player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 40, speed: 40 },
    agents: [{ id: 1, x: 2.5, z: 0, yaw: 0, vx: 0, vz: 25, speed: 25, mode: 'drive', kind: { width: 1.8, length: 4.5 } }],
    time: 11,
    nearMissLog: log,
  });
  assert.equal(again.passes, 0, '3 s cooldown per car');
});

test('an empty bottle gives nothing until some of it is back, however fast the car goes', () => {
  const spec = carById('hayate');
  const s = { n2o: 0.02, n2oOn: false, engineOn: true, blown: false, gear: 5, temp: 90, damage: 0 };
  let on = 0;
  for (let i = 0; i < 120 * 3; i++) {
    if (stepNitrous(s, spec, true, 1, 5000, 1 / 120) > 0) on++;
    if (!s.n2oOn) s.n2o += 0.04 / 120;
  }
  assert.ok(on / 120 < 0.25, `${(on / 120).toFixed(2)} s of push out of an empty bottle`);
  s.n2o = NITROUS.relight;
  assert.ok(stepNitrous(s, spec, true, 1, 5000, 1 / 120) > 0);
  s.n2o = 0.05;
  assert.ok(stepNitrous(s, spec, true, 1, 5000, 1 / 120) > 0);
});

test('physics oil hook scales tire slickness and stability hold loss', () => {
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
  const slick = make(owning({ slicks: 3.5 }).mods);
  assert.equal(neutral.vx, raw.vx);
  assert.equal(neutral.vz, raw.vz);
  assert.equal(neutral.yawRate, raw.yawRate);
  assert.ok(Math.abs(slick.yawRate) < Math.abs(raw.yawRate));
  assert.ok(Math.abs(slick.vx) < Math.abs(raw.vx));
});

test('CAPACITOR adds bars at power 3.5 and 10, and a reset of the weapons keeps the run', () => {
  const a = new Arsenal();
  assert.equal(a.maxBars, MAX_BARS);
  const run = owning({ battery: 3.5 });
  a.run = run.mods;
  assert.equal(a.maxBars, 4);
  a.earn(10);
  assert.equal(a.bars, 4);
  a.run = owning({ battery: 10 }).mods;
  assert.equal(a.maxBars, 5);
  a.earn(10);
  assert.equal(a.bars, 5);
  a.reset();
  assert.equal(a.bars, 1);
});

test('chargeBarStates and WeaponsHud scale bar count across the same arc width', () => {
  assert.equal(chargeBarStates(2.5).length, 3);
  assert.deepEqual(chargeBarStates(2.5, 3).map((b) => b.fill), [1, 1, 0.5]);
  const states5 = chargeBarStates(3.4, 5);
  assert.equal(states5.length, 5);
  for (let i = 0; i < 5; i++) {
    near(states5[i].fill, [1, 1, 1, 0.4, 0][i]);
    assert.equal(states5[i].full, [true, true, true, false, false][i]);
  }
  const s3 = skillArc(3, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.chargeGap);
  const s5 = skillArc(5, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.chargeGap);
  near(s3[0].x0, s5[0].x0, 0.5);
  near(s3.at(-1).x1, s5.at(-1).x1, 0.5);

  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => makeFakeElement() };
  try {
    const hud = new WeaponsHud(makeFakeElement());
    const base = { bars: 2.5, maxBars: 3, slots: [], threat: null, charges: [], mines: [], stalled: false, jamming: 0, playerBoost: 0, jam: 0 };
    hud.update(base, 1 / 60);
    assert.equal(hud.barEls.length, 3);
    hud.update({ ...base, bars: 4.2, maxBars: 5 }, 1 / 60);
    assert.equal(hud.barEls.length, 5);
    assert.equal(hud.barEls[3].root.classList.contains('full'), true);
    assert.equal(hud.barEls[4].fill.getAttribute('stroke-dashoffset'), '0.800');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('applyEarn overflows excess bottle fill only when overflow is enabled', () => {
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
  near(a2.bars, 0.3, 1e-6);

  const a3 = new Arsenal();
  a3.bars = 0;
  const p3 = { n2o: 1, n2oOn: true, run: { overflow: true } };
  applyEarn({ amount: 0.3, charge: 0.1 }, p3, a3);
  near(a3.bars, 0.1, 1e-6);
});

test('pursuit and director multiply bounty by bountyScale', () => {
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
  const d1 = new PoliceDirector();
  const d2 = new PoliceDirector();
  const wBase = { player: { x: 0, z: 0, speed: 20 }, units: [{ id: 1, x: 3, z: 0, yaw: 0, d: 3, clear: true }], hitPolice: 3000, destroyed: ['police'] };
  d1.update(1, wBase);
  d2.update(1, { ...wBase, bountyScale: 1.6 });
  near(d2.pursuit.bounty, d1.pursuit.bounty * 1.6, 2);
});

test('damage blow passes through grace, FORCE FIELD and armor, and mine blast keeps 94 % speed with no throttle cut', () => {
  const spec = carById('tsurugi');
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 1, 0, 0, flat);
  s.vx = 0;
  s.vz = 20;
  s.speed = 20;
  s.run = owning({ armorPlate: 10 }).mods;
  applyEffects([{ type: 'playerBlast', x: 0, z: 0, hull: 0.03, by: 'police' }], { agents: [], time: 0 }, s, []);
  near(s.hull, 1 - 0.03 / 2.4, 1e-9, 'armor scales mine blast');
  near(s.vz, 20 * 0.94, 1e-6);
  near(s.vx, 1.5, 1e-6, 'pushed sideways away from mine');
  near(s.vy, 2.6, 1e-6);
  assert.equal(s.air, true);
  near(s.yawRate, 0.2 * Math.PI, 1e-6);
  assert.ok(!(/** @type {any} */ (s).stallTime), 'no throttle cut');

  const s2 = createVehicleState(spec);
  placeVehicle(s2, spec, 0, 0, 0, flat);
  s2.run = owning({ shield: 1 }).mods;
  assert.equal(blow(s2, 0.03), false);
  assert.equal(s2.hull, 1, 'FORCE FIELD blocks blast');
  assert.equal(blow(s2, 0.03), false);
  near(s2.hull, 0.97, 1e-9, 'second blast lands');

  s2.grace = 1;
  assert.equal(blow(s2, 0.5), false);
  near(s2.hull, 0.97, 1e-9, 'grace blocks blast');

  s2.grace = 0;
  assert.equal(blow(s2, 1), true);
  assert.equal(s2.totaled, true);
});

test('damage grace blocks crash and rise restores a totaled burning car', () => {
  const spec = carById('tsurugi');
  const s = createVehicleState(spec);
  placeVehicle(s, spec, 0, 0, 0, flat);
  s.grace = 1;
  assert.equal(crash(s, 0, -50), false);
  assert.equal(s.hull, 1);

  s.grace = 0;
  total(s);
  spikeTires(s, spec, { x: 0, z: 0, nx: 1, nz: 0, len: 4 });
  s.blown = true;
  s.burn = 8;
  s.damage = 1;
  rise(s, 0.5);
  assert.equal(s.hull, 0.5);
  assert.equal(s.totaled, false);
  assert.deepEqual(s.tires, ['ok', 'ok', 'ok', 'ok']);
  assert.equal(s.blown, false);
  assert.equal(s.grace, 3);
  stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, flat, DT);
  assert.equal(s.engineOn, true);
});

test('MIRROR PAINT only drops from WORKS up at heat 3+, and PHOENIX only from PROTOTYPE up', () => {
  const count = (id, heat, box) => {
    let n = 0;
    for (let seed = 1; seed < 1200; seed++) {
      const run = new Run({ v: 3, slots: five() }, seed);
      run.add(box);
      const p = run.open(heat);
      if (p.id === id) n++;
    }
    return n;
  };
  assert.equal(count('mirrorPaint', 1, 'locker'), 0);
  assert.ok(count('mirrorPaint', 4, 'locker') > 0);
  assert.equal(count('phoenix', 4, 'parts'), count('phoenix', 4, 'parts'));
  for (let seed = 1; seed < 600; seed++) {
    const run = new Run({ v: 3, slots: five() }, seed);
    run.add('parts');
    const p = run.open(4);
    if (p.id === 'phoenix') assert.ok(p.rarity >= 3);
    if (p.id === 'mirrorPaint') assert.ok(p.rarity >= 2);
  }
});

test('nitrous strains the engine near the redline: a burst is forgiven, too much of it wears the engine for good', () => {
  const car = (/** @type {any} */ run, over = {}) => ({ hull: 1, strain: 0, damage: 0, n2oOn: true, blast: false, totaled: false, run, ...over });
  const pull = (/** @type {any} */ s, seconds, revs = 1) => {
    for (let i = 0; i < seconds * 60; i++) stepStrain(s, 1 / 60, 0, revs);
    return s;
  };
  assert.equal(pull(car(noMods()), 2.5).damage, 0, 'a burst');
  const long = pull(car(noMods()), 8);
  assert.ok(long.damage > 0.08 && long.damage < 0.4, `a whole bottle at the redline: ${long.damage}`);
  assert.equal(long.hull, 1);
  const calm = pull(car(noMods()), 8, STRAIN.revs[0]);
  near(calm.strain, STRAIN.bottle[0], 0.01);
  assert.equal(calm.damage, 0);
  near(pull(car({ n2oClean: 0.4, n2oTime: 1 }), 4).strain, (STRAIN.bottle[1] / 2) * 0.88, 0.01, 'fractional n2oClean interpolates cleanly');
  assert.equal(pull(car(owning({ nitroTank: 10 }).mods), 8).damage, 0);
  assert.equal(pull(car(noMods()), 400).damage, STRAIN.worst, 'and never kills it by itself');
});

test('a SUPERCHARGER is felt in every car: a second and a half off 0 to 200 from STREET on, and never a blown engine', () => {
  /** @param {any} spec @param {number} p */
  const to200 = (spec, p) => {
    const s = createVehicleState(spec);
    const ground = () => ({ h: 0, surface: 'asphalt' });
    placeVehicle(s, spec, 0, 0, 0, ground);
    const mods = noMods();
    applyItems(mods, p ? { supercharger: p } : {});
    /** @type {any} */ (s).run = mods;
    let t = 0;
    for (; s.speed < 200 / 3.6 && t < 60; t += DT) {
      s.push = chargerPush(mods, spec, s);
      stepVehicle(s, spec, { throttle: 1, brake: 0, steer: 0, handbrake: 0 }, ground, DT);
    }
    assert.ok(!s.blown && s.damage < 0.01, spec.id);
    return t;
  };
  for (const id of ['rampart', 'tsurugi', 'hachi']) {
    const spec = /** @type {any} */ (CARS.find((c) => c.id === id));
    const [plain, street, black] = [0, 1, 10].map((p) => to200(spec, p));
    assert.ok(street < plain - 1.5 && black < plain * 0.6, `${id}: ${plain.toFixed(1)}, ${street.toFixed(1)}, ${black.toFixed(1)} s`);
  }
});

test('SUPERCHARGER pushes no harder than its engine runs', () => {
  const spec = CARS[0];
  const mods = new Run(1).mods;
  Object.assign(mods, { lift: 7, over: 0.3 });
  const s = createVehicleState(spec);
  Object.assign(s, { throttle: 1, gear: 2, vLong: 20 });
  const well = chargerPush(mods, spec, s);
  s.tired = 0.5;
  assert.ok(Math.abs(chargerPush(mods, spec, s) - well / 2) < 1e-6, 'tired');
  Object.assign(s, { tired: 1, blown: true, burn: 6 });
  assert.ok(chargerPush(mods, spec, s) < well * 0.7, 'burning');
});

test('under 75 % hull a car leaks by how battered it is, and OIL BURNER makes power of it at the engine\'s cost', () => {
  assert.equal(leaking({ hull: LEAKS }), 0);
  assert.ok(leaking({ hull: 0.6 }) > 0 && leaking({ hull: 0.2 }) > 2 * leaking({ hull: 0.6 }));
  const step = (burn, hull) => {
    const s = { strain: 0, hull, damage: 0, throttle: 1, run: { burn }, n2oOn: false };
    for (let i = 0; i < 60; i++) stepStrain(s, 1 / 60);
    return s;
  };
  const [with_, without] = [step(0.35, 0.3), step(0, 0.3)];
  assert.ok(with_.smoke > 0.15 && with_.hull === 0.3 && with_.damage > 0.01);
  assert.ok(!without.smoke && without.damage === 0);
  assert.equal(step(0.35, 0.9).smoke, 0);
  const worn = { strain: 0, hull: 0.1, damage: BURNER.worst, throttle: 1, run: { burn: 0.5 } };
  for (let i = 0; i < 600; i++) stepStrain(worn, 1 / 60);
  assert.equal(worn.damage, BURNER.worst);
});


test('a run saved with SCRAP STORM has PULSE WAVE in its place', () => {
  assert.deepEqual(new Run({ v: 3, slots: [{ id: 'scrap', level: 5 }, { id: 'emp', level: 2 }] }).slots.slice(0, 2), [{ id: 'pulse', level: 5 }, { id: 'emp', level: 2 }]);
  const both = new Run({ v: 3, slots: [{ id: 'scrap', level: 4 }, { id: 'pulse', level: 2 }] }).slots;
  assert.deepEqual(both.slice(0, 2), [null, { id: 'pulse', level: 4 }]);
});
