import { mock, test } from 'node:test';
import assert from 'node:assert/strict';

const RARITIES = [
  { id: 'street', name: 'STREET', jp: '一般', color: '#c8d0dc', weight: 54, slope: 0 },
  { id: 'tuned', name: 'TUNED', jp: '調整', color: '#44d97b', weight: 26, slope: 0.35 },
  { id: 'works', name: 'WORKS', jp: 'ワークス', color: '#38b6ff', weight: 12.5, slope: 0.75 },
  { id: 'prototype', name: 'PROTOTYPE', jp: '試作', color: '#c85cff', weight: 5.5, slope: 1.25 },
  { id: 'blackline', name: 'BLACKLINE', jp: '黒線', color: '#ffb43c', weight: 2, slope: 1.8 },
];

const BONUSES = [
  { id: 'coldBottle', name: 'COLD BOTTLE', rarity: 0, max: 3, text: (n) => `Nitrous heats ${18 * n}% less.` },
  { id: 'longBurn', name: 'LONG BURN', rarity: 1, max: 3, text: (n) => `Turbo lasts ${(0.6 * n).toFixed(1)} s longer.` },
  { id: 'empCharge', name: 'EMP OVERCHARGE', rarity: 2, max: 2, text: (n) => `EMP hit: +${25 + 25 * n}% bar, +${25 * n} dmg.` },
  { id: 'phoenix', name: 'PHOENIX CHASSIS', rarity: 4, max: 1, text: () => 'Rise once from totaled with 3 s grace.' },
];

function installDom() {
  const makeClassList = (el) => {
    const read = () => new Set(el.className ? el.className.trim().split(/\s+/).filter(Boolean) : []);
    const write = (set) => { el.className = [...set].join(' '); };
    return {
      add(...names) {
        const set = read();
        for (const n of names) if (n) set.add(n);
        write(set);
      },
      remove(...names) {
        const set = read();
        for (const n of names) set.delete(n);
        write(set);
      },
      toggle(name, force) {
        const set = read();
        const on = force === undefined ? !set.has(name) : !!force;
        if (on) set.add(name);
        else set.delete(name);
        write(set);
        return on;
      },
      contains(name) { return read().has(name); },
    };
  };

  const makeStyle = () => ({
    vars: {},
    setProperty(k, v) { this.vars[k] = String(v); },
    getPropertyValue(k) { return this.vars[k] || ''; },
  });

  const makeEl = (tag = 'div') => {
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      textContent: '',
      _innerHTML: '',
      offsetWidth: 0,
      style: makeStyle(),
      dataset: {},
      children: [],
      parentNode: null,
      _bySelector: {},
      addEventListener() {},
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
      },
      remove() {
        if (this.parentNode) {
          this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
          this.parentNode = null;
        }
      },
      querySelector(sel) {
        if (sel.startsWith('.')) {
          const cls = sel.slice(1);
          const found = findByClass(this, cls);
          if (found) return found;
        }
        return (this._bySelector[sel] ??= makeEl('div'));
      },
      querySelectorAll(sel) {
        if (!sel.startsWith('.')) return [];
        const out = [];
        collectByClass(this, sel.slice(1), out);
        return out;
      },
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = String(v);
        this.children = [];
        this._bySelector = {};
      },
    };
    el.classList = makeClassList(el);
    return el;
  };

  const hasClass = (el, cls) => el.className.split(/\s+/).includes(cls) || el.classList.contains(cls);
  const findByClass = (node, cls) => {
    for (const c of node.children) {
      if (hasClass(c, cls)) return c;
      const deep = findByClass(c, cls);
      if (deep) return deep;
    }
    return null;
  };
  const collectByClass = (node, cls, out) => {
    for (const c of node.children) {
      if (hasClass(c, cls)) out.push(c);
      collectByClass(c, cls, out);
    }
  };

  const prevDoc = globalThis.document;
  globalThis.window ??= globalThis;
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  globalThis.document = { createElement: (tag) => makeEl(tag) };
  return {
    root: makeEl('div'),
    restore() { globalThis.document = prevDoc; },
  };
}

test('DraftView renders three slips with texts, keys, colors, NEW/stack tags, and footer', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const dom = installDom();
  try {
    const { DraftView } = await import('../src/ui/draft.js');
    const view = new DraftView(dom.root);
    const offer = {
      cards: [
        { id: 'coldBottle', rarity: 0, n: 1 },
        { id: 'empCharge', rarity: 2, n: 2 },
        { id: 'phoenix', rarity: 4, n: 1 },
      ],
      min: 0,
    };
    view.show(offer, {
      bonuses: BONUSES,
      rarities: RARITIES,
      stacks: { empCharge: 1 },
      rerolls: 2,
      keys: { pick: ['Z', 'X', 'C'], reroll: 'R', skip: 'BACKSPACE' },
      skipYen: 5000,
      calm: true,
    });

    assert.equal(view.headEl.textContent, 'PICK A BONUS');
    assert.equal(view.rerollEl.textContent, 'R REROLL (2)');
    assert.equal(view.rerollEl.classList.contains('dim'), false);
    assert.equal(view.skipEl.textContent, 'BACKSPACE SKIP  ¥5,000');
    assert.equal(view.slipsEl.children.length, 3);
    assert.equal(view.panelEl.style.display, 'flex');
    assert.equal(view.panelEl.classList.contains('in'), true);

    const s0 = view.slipEls[0];
    assert.equal(s0.dataset.rarity, 'street');
    assert.equal(s0.style.borderTopColor, '#c8d0dc');
    assert.equal(s0.style.borderBottomColor, '#c8d0dc');
    assert.equal(s0.querySelector('.draft-key').textContent, 'Z');
    assert.equal(s0.querySelector('.draft-rarity').style.color, '#c8d0dc');
    assert.equal(s0.querySelector('.draft-rarity-name').textContent, 'STREET');
    assert.equal(s0.querySelector('.draft-rarity-jp').textContent, '一般');
    assert.equal(s0.querySelector('.draft-name').classList.contains('heavy'), true);
    assert.equal(s0.querySelector('.draft-name').textContent, 'COLD BOTTLE');
    assert.equal(s0.querySelector('.draft-text').textContent, 'Nitrous heats 18% less.');
    assert.equal(s0.querySelector('.draft-tag').textContent, 'NEW');

    const s1 = view.slipEls[1];
    assert.equal(s1.dataset.rarity, 'works');
    assert.equal(s1.style.borderTopColor, '#38b6ff');
    assert.equal(s1.querySelector('.draft-key').textContent, 'X');
    assert.equal(s1.querySelector('.draft-rarity-jp').textContent, 'ワークス');
    assert.equal(s1.querySelector('.draft-text').textContent, 'EMP hit: +75% bar, +50 dmg.');
    assert.equal(s1.querySelector('.draft-tag').textContent, 'x 2');

    const s2 = view.slipEls[2];
    assert.equal(s2.dataset.rarity, 'blackline');
    assert.equal(s2.style.borderTopColor, '#ffb43c');
    assert.equal(s2.style.getPropertyValue('--rarity'), '#ffb43c');
    assert.equal(s2.querySelector('.draft-key').textContent, 'C');
    assert.equal(s2.querySelector('.draft-rarity-jp').textContent, '黒線');
    assert.equal(s2.querySelector('.draft-tag').textContent, 'NEW');

    view.show(offer, {
      bonuses: BONUSES,
      rarities: RARITIES,
      stacks: { empCharge: 1 },
      rerolls: 0,
      keys: { pick: ['1', '2', '3'], reroll: 'Q', skip: 'DEL' },
      skipYen: 5000,
    });
    assert.equal(view.rerollEl.textContent, 'Q REROLL (0)');
    assert.equal(view.rerollEl.classList.contains('dim'), true);
    assert.equal(view.skipEl.textContent, 'DEL SKIP  ¥5,000');
  } finally {
    dom.restore();
    mock.reset();
  }
});

test('DraftView supports two cards, focus, badge, choose, and hide', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const dom = installDom();
  try {
    const { DraftView } = await import('../src/ui/draft.js');
    const view = new DraftView(dom.root);

    view.badge(1, 'U');
    assert.equal(view.badgeEl.textContent, 'BONUS READY  U');
    assert.equal(view.badgeEl.style.display, 'block');
    assert.equal(view.badgeEl.classList.contains('on'), true);

    view.badge(0, 'U');
    assert.equal(view.badgeEl.textContent, '');
    assert.equal(view.badgeEl.style.display, 'none');
    assert.equal(view.badgeEl.classList.contains('on'), false);

    view.show(
      { cards: [{ id: 'longBurn', rarity: 1, n: 2 }, { id: 'phoenix', rarity: 4, n: 1 }] },
      { bonuses: BONUSES, rarities: RARITIES, stacks: { longBurn: 1 }, rerolls: 1, keys: { pick: ['1', '2', '3'], reroll: 'R', skip: 'BACKSPACE' }, skipYen: 5000 }
    );
    assert.equal(view.slipsEl.children.length, 2);

    view.focus(1);
    assert.equal(view.slipEls[0].classList.contains('focused'), false);
    assert.equal(view.slipEls[1].classList.contains('focused'), true);
    view.focus(-1);
    assert.equal(view.slipEls[1].classList.contains('focused'), false);

    view.choose(0);
    assert.equal(view.panelEl.classList.contains('choosing'), true);
    assert.equal(view.slipEls[0].classList.contains('picked'), true);
    assert.equal(view.slipEls[1].classList.contains('dropped'), true);
    mock.timers.tick(399);
    assert.equal(view.panelEl.style.display, 'flex');
    mock.timers.tick(1);
    assert.equal(view.panelEl.style.display, 'none');
    assert.equal(view.panelEl.classList.contains('choosing'), false);

    view.show(
      { cards: [{ id: 'coldBottle', rarity: 0, n: 1 }] },
      { bonuses: BONUSES, rarities: RARITIES, stacks: {}, rerolls: 1, keys: { pick: ['1'], reroll: 'R', skip: 'BACKSPACE' }, skipYen: 5000 }
    );
    view.hide();
    assert.equal(view.panelEl.classList.contains('closing'), true);
    mock.timers.tick(119);
    assert.equal(view.panelEl.style.display, 'flex');
    mock.timers.tick(1);
    assert.equal(view.panelEl.style.display, 'none');
    assert.equal(view.panelEl.classList.contains('closing'), false);
  } finally {
    dom.restore();
    mock.reset();
  }
});

test('DraftView.owned and pauseScreen.run format and toggle the RUN section', async () => {
  const dom = installDom();
  try {
    const { DraftView } = await import('../src/ui/draft.js');
    const { pauseScreen } = await import('../src/ui/menus.js');
    const view = new DraftView(dom.root);
    const pause = pauseScreen(dom.root);

    assert.equal(view.owned({}, BONUSES, RARITIES), '');
    assert.equal(view.owned({ coldBottle: 0, unknown: 2 }, BONUSES, RARITIES), '');

    const html = view.owned({ coldBottle: 2, phoenix: 1, unknown: 3 }, BONUSES, RARITIES);
    assert.match(html, /color:#c8d0dc/);
    assert.match(html, /COLD BOTTLE/);
    assert.match(html, /x 2/);
    assert.match(html, /Nitrous heats 36% less\./);
    assert.match(html, /color:#ffb43c/);
    assert.match(html, /PHOENIX CHASSIS/);
    assert.match(html, /x 1/);
    assert.doesNotMatch(html, /unknown/);

    pause.run(html);
    assert.equal(pause.el.querySelector('.run').style.display, 'block');
    assert.equal(pause.el.querySelector('.run-body').innerHTML, html);

    pause.run('');
    assert.equal(pause.el.querySelector('.run').style.display, 'none');
    assert.equal(pause.el.querySelector('.run-body').innerHTML, '');
  } finally {
    dom.restore();
    mock.reset();
  }
});

test('audio.draft plays exact tones, routes through ui/effects bus, and shifts rerolls by 5%', async () => {
  const { audio } = await import('../src/audio/audio.js');
  const calls = [];
  const prevBuilt = audio.built;
  const prevBus = audio.bus;
  const prevCtx = audio.ctx;
  const prevRerolls = audio.draftRerolls;
  const prevNoise = audio.noiseBurst;
  const prevBlip = audio.blip;
  const uiBus = { id: 'ui' };

  audio.built = true;
  audio.bus = { ui: uiBus };
  audio.ctx = { currentTime: 10 };
  audio.draftRerolls = 0;
  audio.noiseBurst = (t, o) => calls.push({ kind: 'noise', t, ...o });
  audio.blip = (t, o) => calls.push({ kind: 'blip', t, ...o });

  try {
    audio.draft('open', 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].dest, uiBus);
    assert.equal(calls[0].type, 'highpass');
    assert.equal(calls[0].f, 2800);
    assert.equal(calls[0].dur, 0.025);

    calls.length = 0;
    audio.draft('reroll', 2);
    audio.draft('reroll', 3);
    assert.equal(calls.length, 4);
    assert.equal(Math.round((calls[1].t - calls[0].t) * 1000), 60);
    assert.ok(Math.abs(calls[2].f / calls[0].f - 1.05) < 1e-6);
    assert.ok(Math.abs(calls[3].f / calls[1].f - 1.05) < 1e-6);

    calls.length = 0;
    audio.draft('skip', 3.5);
    assert.equal(audio.draftRerolls, 0);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].dest, uiBus);
    assert.equal(calls[0].type, 'lowpass');
    assert.equal(calls[1].type, 'triangle');

    calls.length = 0;
    audio.draft('street', 4);
    assert.deepEqual(calls.map((c) => [c.f, c.dur, c.type]), [
      [220, 0.14, 'triangle'],
      [330, 0.14, 'triangle'],
    ]);

    calls.length = 0;
    audio.draft('tuned', 5);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].f, 262);
    assert.equal(calls[0].f2, 392);
    assert.equal(calls[0].dur, 0.2);

    calls.length = 0;
    audio.draft('works', 6);
    assert.equal(calls[0].f, 65);
    assert.deepEqual(calls.slice(1).map((c) => c.f), [294, 440, 587]);
    assert.ok(Math.abs(calls.at(-1).t + calls.at(-1).dur - 6.26) < 1e-6);

    calls.length = 0;
    audio.draft('prototype', 7);
    assert.deepEqual(calls.map((c) => c.f), [330, 494, 659, 988]);
    assert.ok(Math.abs(calls.at(-1).t + calls.at(-1).dur - 7.36) < 1e-6);

    calls.length = 0;
    audio.draft('blackline', 8);
    assert.ok(Math.abs(calls[0].t - 8.11) < 1e-6);
    assert.equal(calls[0].f, 52);
    assert.deepEqual(calls.slice(1).map((c) => c.f), [294, 440, 587, 740, 880]);
    assert.equal(calls[1].dur, 0.52);

    assert.equal(audio.draftRerolls, 0);
  } finally {
    audio.built = prevBuilt;
    audio.bus = prevBus;
    audio.ctx = prevCtx;
    audio.draftRerolls = prevRerolls;
    audio.noiseBurst = prevNoise;
    audio.blip = prevBlip;
  }
});
