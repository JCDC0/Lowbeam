/**
 * The main menu, after ulolTris (Jc, 2026-12-25): a row of slanted tabs, the chosen tab's list of bars
 * under it, a panel that explains the bar in focus, and the garage's car on the open right side. The car,
 * its paint, the gearbox, the evening and the volumes change right here; the rest opens its own screen.
 */

import { audio } from '../audio/audio.js';
import { keyLabel } from '../core/input.js';
import { store } from '../core/store.js';
import { screen } from './menus.js';
import { TIME_LABELS, currentTime, currentWeather, nextTime, nextWeather, saveTime, saveWeather } from './weather-setting.js';

const TABS = /** @type {const} */ ([
  ['DRIVE', 'ドライブ'],
  ['GARAGE', 'ガレージ'],
  ['SETTINGS', '設定'],
  ['CONTROLS', '操作設定'],
]);

/**
 * One bar: `go` opens a screen, `step` changes its value by one, `gauge` (0 to 10) draws the value as a gauge, neither only informs.
 * @typedef {{ label: string, read?: () => string, go?: 'drive' | 'garage' | 'settings' | 'controls', step?: (by: number) => void,
 *   gauge?: () => number, text?: () => string, facts?: () => [string, string][] }} Bar
 * @typedef {{ tab: number, row: number }} Spot the tab, and the bar in focus or -1 for the row of tabs itself
 */

/**
 * Where a direction leads: up and down run through the tabs and the bars, left and right change a bar's
 * value (`by`) or, where there is none, the tab.
 * @param {Spot} at @param {'up' | 'down' | 'left' | 'right'} key @param {{ step?: unknown }[]} bars the bars that take focus
 * @returns {Spot & { by?: number }}
 */
export function moveMenu({ tab, row }, key, bars) {
  const n = bars.length + 1;
  if (key === 'up' || key === 'down') return { tab, row: ((row + (key === 'down' ? 2 : n)) % n) - 1 };
  const by = key === 'right' ? 1 : -1;
  if (row >= 0 && bars[row].step) return { tab, row, by };
  return { tab: (tab + by + TABS.length) % TABS.length, row: -1 };
}

const SKY_TEXT = {
  changing: 'Dry, with a shower now and then.',
  clear: 'Dry roads and stars.',
  drizzle: 'Damp roads that start to shine.',
  rain: 'Wet roads, less grip, and the police see less far.',
  storm: 'The thickest rain. Little grip, little to see.',
};
const TIME_TEXT = {
  cycle: 'Starts as the sun goes down and is night a quarter of an hour later.',
  dusk: 'The sun stays on the horizon.',
  night: 'Night from start to end.',
};

/** @param {string} s */
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
const manual = () => store.get('transmission', /** @type {string} */ ('auto')) === 'manual';

/** @param {'master' | 'engine' | 'music'} ch @param {string} label @param {string} text @returns {Bar} */
const volume = (ch, label, text) => ({
  label,
  gauge: () => (audio.settings[ch].on ? Math.round(audio.settings[ch].volume * 10) : 0),
  step(by) {
    const v = this.gauge?.() ?? 0;
    audio.setOn(ch, v + by > 0);
    // Muted it keeps its volume, for the switch in the settings.
    if (v + by > 0) audio.setVolume(ch, (v + by) / 10);
  },
  text: () => text,
});

/** @param {import('./garage.js').Garage} garage @param {(action: string) => string} key the key of an action as it is bound now @returns {Bar[][]} the bars of every tab */
const barsOf = (garage, key) => [
  [
    {
      label: 'START DRIVING',
      go: 'drive',
      text: () => 'Race, deliver, outrun the police.',
      facts: () => {
        const { escapes = 0, busts = 0, destroyed = 0 } = store.get('rapSheet', /** @type {any} */ ({}));
        return [
          ['CAR', garage.spec.name],
          ['MONEY', `¥${Math.round(garage.getMoney()).toLocaleString('en-US')}`],
          ['ESCAPES / BUSTS', `${escapes} / ${busts}`],
          ['POLICE CARS WRECKED', `${destroyed}`],
        ];
      },
    },
    {
      label: 'GEARBOX',
      read: () => (manual() ? 'MANUAL' : 'AUTOMATIC'),
      step: () => store.set('transmission', manual() ? 'auto' : 'manual'),
      text: () => (manual() ? `You shift: ${key('shiftUp')} up, ${key('shiftDown')} down.` : 'The car shifts for you.'),
    },
    { label: 'WEATHER', read: () => currentWeather().toUpperCase(), step: (by) => saveWeather(nextWeather(by)), text: () => SKY_TEXT[currentWeather()] },
    { label: 'TIME OF DAY', read: () => TIME_LABELS[currentTime()], step: (by) => saveTime(nextTime(by)), text: () => TIME_TEXT[currentTime()] },
  ],
  [
    {
      label: 'CAR',
      read: () => garage.spec.name,
      step: (by) => garage.select(garage.index + by),
      text: () => garage.spec.blurb,
      facts: () => [['LAYOUT', garage.spec.layout], ['ENGINE', garage.spec.engineLabel], ['WEIGHT', `${garage.spec.mass.toLocaleString('en-US')} KG`]],
    },
    { label: 'PAINT', read: () => garage.spec.paints[garage.model.paintIndex].name.toUpperCase(), step: (by) => garage.paint(garage.model.paintIndex + by), text: () => 'Every car keeps its own paint.' },
    { label: 'UPGRADES AND DETAILS', go: 'garage', text: () => 'Look at the car up close and spend your money on it.', facts: () => [['MONEY', `¥${Math.round(garage.getMoney()).toLocaleString('en-US')}`]] },
  ],
  [
    { label: 'ALL SETTINGS', go: 'settings', text: () => 'The picture, the screen effects, every volume, and the music player with your own songs.' },
    volume('master', 'SOUND', 'Everything you hear.'),
    volume('music', 'MUSIC', 'The songs in the menus, on the road and in a chase.'),
    volume('engine', 'ENGINE', 'Your engine and exhaust.'),
  ],
  [
    { label: 'CHANGE KEYS', go: 'controls', text: () => 'Every key and gamepad button, and how to play.' },
    { label: 'DRIVE', read: () => ['throttle', 'left', 'brake', 'right'].map(key).join(' ') },
    { label: 'HANDBRAKE', read: () => key('handbrake') },
    { label: 'NITROUS', read: () => key('nitrous') },
    { label: 'SKILLS', read: () => `${key('weapon1')} TO ${key('weapon5')}` },
    { label: 'MAP', read: () => key('map') },
  ],
];

/** @param {HTMLElement} ui @param {import('./garage.js').Garage} garage @param {import('../core/input.js').Input} input */
export function mainMenuScreen(ui, garage, input) {
  const s = screen(
    ui,
    'menu',
    `<div class="mn-shade"></div>
    <header class="mn-head">
      <div class="mn-logo">LOW<b>BEAM</b></div>
      <div class="mn-crumbs">MAIN MENU <i>//</i> <b></b></div>
    </header>
    <div class="mn-stage">
      <nav class="mn-tabs" role="tablist">${TABS.map(([name], i) => `<div class="mn-tab click" role="tab" data-tab="${i}" style="--i:${i}"><small>0${i + 1}</small>${name}</div>`).join('')}</nav>
      <div class="mn-body"><section class="mn-list"></section><aside class="mn-info"></aside></div>
    </div>
    <footer class="mn-foot"><div class="hints"></div><div class="mn-sky"></div></footer>`
  );
  const q = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (s.el.querySelector(sel));
  const list = q('.mn-list');
  const tabs = /** @type {HTMLElement[]} */ ([...s.el.querySelectorAll('.mn-tab')]);
  const all = barsOf(garage, (action) => keyLabel(input.bindings[action]?.find(Boolean) ?? ''));
  /** @type {Spot} */
  let at = { tab: 0, row: 0 };
  /** The bars of a tab that take focus; those that only inform stand after them. */
  const bars = () => all[at.tab].filter((b) => b.go || b.step);
  /** The bar clicked since the last frame, to start or change by `by`, or to set to `to`. @type {{ row: number, by: number, to?: number } | null} */
  let clicked = null;

  /** @param {Bar} b @param {number} i */
  const barHtml = (b, i) => {
    const value = b.gauge
      ? `<span class="mn-gauge">${Array.from({ length: 10 }, (_, k) => `<i class="${k < (b.gauge?.() ?? 0) ? 'on' : ''}" data-to="${k + 1}"></i>`).join('')}</span>`
      : `<span class="mn-read">${esc(b.read?.() ?? '')}</span>`;
    return `<div class="mn-bar ${b.go || b.step ? 'click' : 'plain'}" data-row="${i}" style="--i:${i}"><small>0${i + 1}</small><span class="mn-label">${b.label}</span>${
      b.step ? `<span class="mn-step" data-by="-1">◀</span>${value}<span class="mn-step" data-by="1">▶</span>` : value}${b.go ? '<span class="mn-go">▶</span>' : ''}</div>`;
  };

  /** Draws the state. @param {boolean} [slide] true when the list is a new one and slides in */
  const draw = (slide = false) => {
    const [name, jp] = TABS[at.tab];
    const bar = bars()[at.row];
    tabs.forEach((t, i) => {
      t.classList.toggle('on', i === at.tab);
      t.classList.toggle('focus', i === at.tab && at.row < 0);
      t.setAttribute('aria-selected', String(i === at.tab));
    });
    q('.mn-crumbs b').textContent = name;
    list.classList.toggle('slide', slide);
    list.innerHTML = all[at.tab].map(barHtml).join('');
    mark();
    // On the tabs the panel speaks for the tab's first bar.
    const about = bar ?? bars()[0];
    q('.mn-info').innerHTML = `<h3>${bar ? bar.label : name}<span>${jp}</span></h3><p>${esc(about.text?.() ?? '')}</p>${
      (about.facts?.() ?? []).map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}`;
    q('.mn-sky').textContent = `${TIME_LABELS[currentTime()]} / ${currentWeather().toUpperCase()}`;
    q('.hints').innerHTML = `<b>W / S</b> CHOOSE <b>A / D</b> ${bar?.step ? 'CHANGE' : 'TAB'} <b>ENTER</b> ${bar?.step ? 'NEXT' : 'OPEN'} <b>ESC</b> TITLE`;
  };
  const mark = () => [...list.children].forEach((el, i) => el.classList.toggle('focus', i === at.row));

  s.el.addEventListener('pointermove', (e) => {
    const row = Number(/** @type {HTMLElement} */ (e.target).closest?.('.mn-bar.click')?.getAttribute('data-row') ?? -1);
    if (row < 0 || row === at.row) return;
    at.row = row;
    draw();
  });
  s.el.addEventListener('click', (e) => {
    const el = /** @type {HTMLElement} */ (e.target);
    const tab = /** @type {HTMLElement | null} */ (el.closest('.mn-tab'));
    const bar = /** @type {HTMLElement | null} */ (el.closest('.mn-bar.click'));
    if (tab) {
      at = { tab: Number(tab.dataset.tab), row: -1 };
      clicked = null;
      audio.ui('move');
      draw(true);
    } else if (bar) {
      clicked = { row: Number(bar.dataset.row), by: Number(el.dataset.by ?? 1), to: el.dataset.to ? Number(el.dataset.to) : undefined };
    }
  });

  /** Starts the bar in focus, or changes it. @param {number} by @param {number} [to] */
  const use = (by, to) => {
    const bar = bars()[at.row];
    audio.ui(bar.go ? 'select' : 'move');
    bar.step?.(to === undefined ? by : to - (bar.gauge?.() ?? 0));
    draw();
    return bar.go ?? null;
  };

  return {
    ...s,
    /** @param {boolean} on */
    show(on) {
      if (on) {
        at = { tab: at.tab, row: 0 };
        clicked = null;
        draw(true);
      }
      s.show(on);
    },
    /**
     * @param {import('../core/input.js').Input} input
     * @returns {'drive' | 'garage' | 'settings' | 'controls' | 'title' | null}
     */
    update(input) {
      // First and with its own bar: the mouse or a key may have moved the focus since.
      if (clicked) {
        const { row, by, to } = clicked;
        clicked = null;
        at.row = row;
        return use(by, to);
      }
      if (input.pressed('back')) {
        at = { tab: 0, row: 0 };
        audio.ui('back');
        return 'title';
      }
      for (const dir of /** @type {const} */ (['up', 'down', 'left', 'right'])) {
        if (!input.pressed(dir)) continue;
        const to = moveMenu(at, dir, bars());
        const slide = to.tab !== at.tab;
        at = { tab: to.tab, row: to.row };
        if (to.by) bars()[at.row].step?.(to.by);
        audio.ui('move');
        draw(slide);
        // One a frame: a key may be bound to steering and choose a bar as well.
        break;
      }
      if (!input.pressed('confirm')) return null;
      if (at.row >= 0) return use(1);
      at.row = 0;
      audio.ui('select');
      draw();
      return null;
    },
  };
}
