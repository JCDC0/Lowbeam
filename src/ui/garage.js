/**
 * The garage: a dark showroom with a turntable, the chosen car on it and the Most
 * Wanted style card beside it (CAR and TUNING tabs). Left and right change the car,
 * up and down change the paint (or part on TUNING), T or gamepad Y switches tabs.
 */

import { hints } from './keycap.js';
import * as THREE from 'three';
import { CARS } from '../vehicles/specs.js';
import { CarModel } from '../vehicles/models.js';
import { MAX_LEVEL, MAX_RANK, UPGRADES, allFitted, barsOf, buy, levelOf, raise, rankOf, rankPrice, saveUpgrades, savedUpgrades, tuned } from '../vehicles/upgrades.js';
import { ECONOMY } from '../world/layout.js';
import { MeshBuilder } from '../render/builder.js';
import { HOURS, skyLook } from '../render/daylight.js';
import { psxBasic, psxLambert, psxPhong, psxUniforms } from '../render/psx.js';
import { setSrgb } from '../render/sky.js';
import { store } from '../core/store.js';
import { damp } from '../core/mathx.js';
import { menuHead } from './menus.js';

const BAR_LABELS = { topSpeed: 'TOP SPEED', handling: 'HANDLING', accel: 'ACCELERATION' };
const CAR_JP = {
  hayate: 'ハヤテ',
  rampart: 'ランパート',
  vespera: 'ヴェスペラ',
  tsurugi: 'ツルギ',
  hikari: 'ヒカリ',
  hachi: 'ハチ',
  senko: '閃光',
  suzaku: '朱雀',
};
const MONEY_COUNT_SEC = 0.4;
const carHints = () => `${hints([['menuLeft menuRight', 'CAR'], ['up down', 'PAINT'], ['tuning', 'TUNING']])}<span class="click" data-out="drive">${hints([['confirm', 'DRIVE']])}</span><span class="click" data-out="back">${hints([['back', 'BACK']])}</span>`;
const tuningHints = () => `${hints([['menuLeft menuRight', 'CAR'], ['up down', 'PART'], ['tuning', 'PAINT'], ['confirm', 'BUY']])}<span class="click" data-out="back">${hints([['back', 'BACK']])}</span>`;

/** @param {number} yen */
const fmtYen = (yen) => `¥ ${Math.round(yen).toLocaleString('en-US')}`;

/** The row under the parts: the winnings go here once they are all full. */
const PRESTIGE = { id: 'prestige', name: 'PRESTIGE' };

/** @param {number} rank @param {boolean} fitted @param {number} money @param {boolean} sel */
function prestigeRow(rank, fitted, money, sel) {
  const full = rank >= MAX_RANK;
  const cls = full ? 'max' : fitted && money >= rankPrice(rank) ? 'ok' : 'no';
  const pips = Array.from({ length: MAX_RANK }, (_, i) => `<i class="pip${i < rank ? ' on' : ''}"></i>`).join('');
  return `<div class="urow prow click${sel ? ' sel' : ''}${fitted ? '' : ' shut'}" data-part="${PRESTIGE.id}" data-idx="${UPGRADES.length}">
        <div class="uinfo"><div class="uname">${PRESTIGE.name}</div><div class="uline">${fitted ? 'A LITTLE MORE OF ALL FIVE' : 'FILL ALL FIVE PARTS FIRST'}</div></div>
        <div class="uright"><div class="pips">${pips}</div><div class="uprice ${cls}">${full ? 'MAX' : fmtYen(rankPrice(rank))}</div></div>
      </div>`;
}

function buildRoom() {
  const b = new MeshBuilder();
  b.cylinder('floor', 0, -0.05, 0, 16, 0.1, 24, 'y', { caps: true });
  b.cylinder('table', 0, 0.05, 0, 3.1, 0.1, 32, 'y');
  b.cylinder('trim', 0, 0.03, 0, 3.16, 0.06, 32, 'y', { caps: false });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.box('dot', Math.cos(a) * 3.165, 0.03, Math.sin(a) * 3.165, 0.07, 0.03, 0.07);
  }
  const room = b.mesh({
    floor: psxPhong({ color: 0x15171b, specular: 0x202428, shininess: 20 }),
    table: psxPhong({ color: 0x2a2e35, specular: 0x30343a, shininess: 30 }),
    trim: psxLambert({ color: 0x0c0d10 }),
    dot: psxBasic({ color: 0xffb43c }),
  });

  const w = new MeshBuilder();
  w.cylinder('wall', 0, 3.5, 0, 15, 7, 24, 'y', { caps: false });
  for (const [y, h] of [[0.5, 0.05], [2.6, 0.08], [2.75, 0.03]]) w.cylinder('neon', 0, y, 0, 14.95, h, 24, 'y', { caps: false });
  const wallMat = psxLambert({ color: 0x0d1015, side: THREE.BackSide });
  const neonMat = psxBasic({ color: 0x2aa8d8, side: THREE.BackSide });
  const walls = w.mesh({ wall: wallMat, neon: neonMat });
  const g = new THREE.Group();
  g.add(room, walls);
  return g;
}

/**
 * @typedef {{
 *   getMoney?: () => number,
 *   setMoney?: (money: number) => void,
 *   hasDrive?: () => boolean,
 *   hunted?: () => boolean,
 * }} GarageHooks
 */

export class Garage {
  /** @param {HTMLElement} ui @param {GarageHooks} [hooks] */
  constructor(ui, hooks = {}) {
    this.hunted = hooks.hunted || (() => false);
    this.getMoney = hooks.getMoney || (() => store.get('money', ECONOMY.startMoney));
    this.setMoney = hooks.setMoney || ((m) => store.set('money', m));
    this.hasDrive = hooks.hasDrive || (() => false);
    this.upgrades = savedUpgrades();
    /** @type {'car' | 'tuning'} */
    this.tab = 'car';
    this.partIndex = 0;
    this.pendingBuy = false;
    this.boughtPending = false;
    this.moneyShown = this.getMoney();
    this.moneyFrom = this.moneyShown;
    this.moneyTo = this.moneyShown;
    this.moneyAnim = 1;
    this.lastMoneyText = '';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020306);
    this.scene.fog = new THREE.Fog(0x020306, 9, 22);
    const night = skyLook(HOURS.night, 0);
    const color = (/** @type {number[]} */ c) => setSrgb(new THREE.Color(), c);
    this.night = { uHorizon: color(night.horizon), uHorizonC: color(night.horizonCool), uGlow: color(night.glow), uSunGlow: 0, uCity: night.city, uEnvSky: color(night.mid), uEnvHorizon: color(night.horizon), uEnvRoad: color(night.below), uLamp: 1, uWindows: 1 };
    this.camera = new THREE.PerspectiveCamera(36, 4 / 3, 0.1, 60);
    this.scene.add(buildRoom());

    this.scene.add(new THREE.HemisphereLight(0x8696b8, 0x0a0a0c, 0.7));
    const spot = new THREE.SpotLight(0xfff2de, 140, 0, 0.55, 0.65, 2);
    spot.position.set(0.4, 7.5, 1.2);
    spot.target.position.set(0, 0, 0);
    this.scene.add(spot, spot.target);
    const key = new THREE.DirectionalLight(0xffe8cc, 0.9);
    key.position.set(4, 3, 5);
    this.scene.add(key);
    const rimA = new THREE.PointLight(0x46c8ff, 26, 0, 2);
    rimA.position.set(-4.5, 1.6, -3.5);
    const rimB = new THREE.PointLight(0xffa040, 20, 0, 2);
    rimB.position.set(4.5, 1.2, -4);
    this.scene.add(rimA, rimB);

    this.table = new THREE.Group();
    this.scene.add(this.table);
    /** @type {Record<string, number>} */
    this.paints = store.get('paints', {});
    this.models = CARS.map((spec) => {
      const m = new CarModel(spec, this.paints[spec.id] || 0);
      const mid = (m.kit.zMin + m.kit.zMax) / 2;
      m.group.position.z = -mid;
      m.group.visible = false;
      this.table.add(m.group);
      return m;
    });
    this.index = Math.min(store.get('car', 0), CARS.length - 1);
    this.models[this.index].group.visible = true;
    this.spin = 0.6;
    this.spinRate = 0.32;
    this.orbit = 0;
    this.focus = 1;
    this.aside = 0;

    this.el = document.createElement('section');
    this.el.id = 'garage';
    this.el.className = 'screen';
    ui.appendChild(this.el);
    this.el.innerHTML = `
      ${menuHead('車庫', 'GARAGE <span class="count"></span>')}
      <button class="arrow l display" data-go="-1">&lt;</button>
      <button class="arrow r display" data-go="1">&gt;</button>
      <div class="card">
        <div class="maker"></div>
        <div class="name"></div>
        <div class="name-jp"></div>
        <div class="prestige"></div>
        <div class="tabs">
          <button type="button" class="tab click" data-tab="car">CAR</button>
          <button type="button" class="tab click" data-tab="tuning">TUNING</button>
          <span class="gmoney"></span>
        </div>
        <div class="klass"></div>
        <div class="blurb"></div>
        <div class="bars"></div>
        <div class="spec"></div>
        <div class="paint"></div>
        <div class="tuning"></div>
        <div class="fitted-note">FITTED AT THE NEXT START</div>
      </div>
      <div class="hints">${carHints()}</div>`;
    /** @type {string | null} */
    this.clicked = null;
    this.el.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      const tabBtn = target.closest('[data-tab]');
      if (tabBtn) {
        const next = /** @type {HTMLElement} */ (tabBtn).dataset.tab;
        if (next === 'car' || next === 'tuning') this.setTab(next);
        return;
      }
      const out = /** @type {HTMLElement | null} */ (target.closest('[data-out]'));
      if (out) this.clicked = out.dataset.out ?? null;
      const partRow = target.closest('[data-part]');
      if (partRow) {
        const idx = Number(/** @type {HTMLElement} */ (partRow).dataset.idx);
        if (idx === this.partIndex) this.pendingBuy = true;
        else {
          this.partIndex = idx;
          this.fill();
        }
        return;
      }
      const t = target.closest('[data-go],[data-paint]');
      if (!t) return;
      const el = /** @type {HTMLElement} */ (t);
      if (el.dataset.go) this.select(this.index + Number(el.dataset.go));
      if (el.dataset.paint) this.paint(Number(el.dataset.paint));
    });
    this.fill();
  }

  get model() {
    return this.models[this.index];
  }

  get spec() {
    return CARS[this.index];
  }

  /** Returns the selected car's spec with its saved upgrades applied. */
  tunedSpec() {
    return tuned(this.spec, this.upgrades[this.spec.id]);
  }

  /** Clears the pending fit notice once a new drive starts. */
  clearPendingNotice() {
    this.boughtPending = false;
    const note = this.el.querySelector('.fitted-note');
    if (note) note.classList.remove('on');
  }

  /** @param {'car' | 'tuning'} tab */
  setTab(tab) {
    if (this.tab === tab) return;
    this.tab = tab;
    this.pendingBuy = false;
    this.fill();
  }

  /** @param {number} i */
  select(i) {
    const n = CARS.length;
    this.model.group.visible = false;
    this.index = ((i % n) + n) % n;
    this.model.group.visible = true;
    this.spinRate = 2.4;
    store.set('car', this.index);
    this.fill();
  }

  /** @param {number} i */
  paint(i) {
    const n = this.spec.paints.length;
    const p = ((i % n) + n) % n;
    this.model.setPaint(p);
    this.paints[this.spec.id] = p;
    store.set('paints', this.paints);
    this.fill();
  }

  /** Updates the formatted yen display only when it changes. */
  updateMoneyText() {
    const el = /** @type {HTMLElement} */ (this.el.querySelector('.gmoney'));
    const text = fmtYen(this.moneyShown);
    if (text === this.lastMoneyText) return;
    this.lastMoneyText = text;
    el.textContent = text;
  }

  /** Attempts to buy the next level of the chosen row: a part's, or a rank of prestige in the last one. @returns {'bought' | 'refused'} */
  tryBuy() {
    const part = UPGRADES[this.partIndex] ?? PRESTIGE;
    const carId = this.spec.id;
    const money = this.getMoney();
    // What is spent now would be missing from the fine for leaving the pursuit.
    const res = this.hunted() ? { ok: false, all: this.upgrades, money, cost: 0 } : part === PRESTIGE ? raise(this.upgrades, carId, money) : buy(this.upgrades, carId, /** @type {any} */ (part.id), money);
    if (!res.ok) {
      const priceEl = /** @type {HTMLElement | null} */ (this.el.querySelector(`.urow[data-part="${part.id}"] .uprice`));
      if (priceEl) {
        priceEl.classList.remove('shake');
        void priceEl.offsetWidth;
        priceEl.classList.add('shake');
      }
      return 'refused';
    }
    const oldShown = this.moneyShown;
    this.upgrades = res.all;
    saveUpgrades(this.upgrades);
    this.setMoney(res.money);
    this.moneyFrom = oldShown;
    this.moneyTo = res.money;
    this.moneyAnim = 0;
    if (this.hasDrive()) this.boughtPending = true;
    const levels = this.upgrades[carId];
    const newLevel = part === PRESTIGE ? rankOf(levels) : levelOf(levels, /** @type {any} */ (part.id));
    this.fill();
    const pipEl = /** @type {HTMLElement | null} */ (this.el.querySelector(`.urow[data-part="${part.id}"] .pip:nth-child(${newLevel})`));
    if (pipEl) {
      pipEl.classList.remove('flash');
      void pipEl.offsetWidth;
      pipEl.classList.add('flash');
    }
    return 'bought';
  }

  fill() {
    const s = this.spec;
    const q = (sel) => /** @type {HTMLElement} */ (this.el.querySelector(sel));
    const isTuning = this.tab === 'tuning';
    const isManual = store.get('transmission', /** @type {string} */ ('auto')) === 'manual';
    const trans = isManual ? 'MANUAL' : 'AUTO';
    const levels = this.upgrades[s.id] || {};
    const money = this.getMoney();
    const card = q('.card');
    card.classList.toggle('is-tuning', isTuning);

    q('.count').textContent = `${this.index + 1} / ${CARS.length}`;
    q('.maker').textContent = s.maker;
    q('.name').textContent = s.name;
    const jpEl = q('.name-jp');
    if (jpEl) jpEl.textContent = CAR_JP[s.id] || '';
    for (const btn of this.el.querySelectorAll('.tab')) {
      btn.classList.toggle('on', /** @type {HTMLElement} */ (btn).dataset.tab === this.tab);
    }
    this.updateMoneyText();

    q('.klass').textContent = s.klass;
    q('.blurb').textContent = s.blurb;

    const curBars = barsOf(s, levels);
    const rank = rankOf(levels);
    const fitted = allFitted(levels);
    const selPart = UPGRADES[this.partIndex];
    const selLvl = selPart ? levelOf(levels, selPart.id) : rank;
    const nextBars = isTuning && (selPart ? selLvl < MAX_LEVEL : fitted && rank < MAX_RANK)
      ? barsOf(s, { ...levels, [selPart ? selPart.id : PRESTIGE.id]: selLvl + 1 })
      : curBars;
    q('.prestige').textContent = rank ? `PRESTIGE ${rank}` : '';

    q('.bars').innerHTML = Object.entries(BAR_LABELS)
      .map(([k, label]) => {
        const cur = curBars[k];
        const next = nextBars[k];
        const cells = Array.from({ length: 10 }, (_, i) => {
          const cls = i < cur ? 'on' : i < next ? 'next' : '';
          return `<i class="${cls}"></i>`;
        }).join('');
        return `<div class="bar"><span class="k">${label}</span><span class="v">${cells}</span></div>`;
      })
      .join('');

    q('.spec').innerHTML = `
      <span class="k">LAYOUT</span><span>${s.layout}</span>
      <span class="k">ENGINE</span><span>${s.engineLabel}</span>
      <span class="k">GEARBOX</span><span>${s.gears.length}-SPEED ${trans}</span>
      <span class="k">WEIGHT</span><span>${s.mass.toLocaleString('en-US')} kg</span>`;
    const pi = this.model.paintIndex;
    const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
    q('.paint').innerHTML =
      s.paints.map((p, i) => `<span class="sw click${i === pi ? ' sel' : ''}" data-paint="${i}" style="background:${hex(p.color)}"></span>`).join('') +
      `<span class="pname">${s.paints[pi].name}</span>`;

    q('.tuning').innerHTML = UPGRADES.map((u, idx) => {
      const lvl = levelOf(levels, u.id);
      const pips = Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="pip${i < lvl ? ' on' : ''}"></i>`).join('');
      const maxed = lvl >= MAX_LEVEL;
      const price = maxed ? 0 : u.prices[lvl];
      const priceCls = maxed ? 'max' : money >= price ? 'ok' : 'no';
      const priceText = maxed ? 'MAX' : fmtYen(price);
      return `<div class="urow click${idx === this.partIndex ? ' sel' : ''}" data-part="${u.id}" data-idx="${idx}">
        <div class="uinfo"><div class="uname">${u.name}</div><div class="uline">${u.line}</div></div>
        <div class="uright"><div class="pips">${pips}</div><div class="uprice ${priceCls}">${priceText}</div></div>
      </div>`;
    }).join('') + prestigeRow(rank, fitted, money, this.partIndex === UPGRADES.length);

    const hunted = this.hunted();
    q('.fitted-note').textContent = hunted ? 'NOTHING IS SOLD DURING A PURSUIT' : 'FITTED AT THE NEXT START';
    q('.fitted-note').classList.toggle('on', hunted || (this.boughtPending && this.hasDrive()));
    q('.hints').innerHTML = isTuning ? tuningHints() : carHints();
  }

  /** @param {boolean} on */
  show(on) {
    if (on) {
      this.tab = 'car';
      this.pendingBuy = false;
      this.upgrades = savedUpgrades();
      this.moneyShown = this.moneyFrom = this.moneyTo = this.getMoney();
      this.moneyAnim = 1;
      this.lastMoneyText = '';
      this.fill();
    }
    this.el.classList.toggle('on', on);
  }

  /**
   * @param {number} dt
   * @param {import('../core/input.js').Input | null} input null on the title screen
   * @param {boolean} [aside] true in the main menu: the car stands on the right, clear of the bars
   * @returns {'drive' | 'back' | 'bought' | 'refused' | null}
   */
  update(dt, input, aside = false) {
    this.spinRate = damp(this.spinRate, 0.32, 2.5, dt);
    this.spin += this.spinRate * dt;
    this.table.rotation.y = this.spin;
    this.orbit += dt;
    this.focus = damp(this.focus, input ? 1 : 0, 3, dt);
    this.aside = damp(this.aside, aside ? 1 : 0, 4, dt);
    if (!input) return null;

    if (this.moneyAnim < 1) {
      this.moneyAnim = Math.min(1, this.moneyAnim + dt / MONEY_COUNT_SEC);
      this.moneyShown = this.moneyFrom + (this.moneyTo - this.moneyFrom) * this.moneyAnim;
      this.updateMoneyText();
    }

    if (this.pendingBuy) {
      this.pendingBuy = false;
      if (this.tab === 'tuning') return this.tryBuy();
    }

    const out = this.clicked;
    this.clicked = null;
    if (input.keyHit?.('KeyT') || input.pressed('camera')) {
      this.setTab(this.tab === 'car' ? 'tuning' : 'car');
    } else if (input.pressed('left')) this.select(this.index - 1);
    else if (input.pressed('right')) this.select(this.index + 1);

    if (this.tab === 'tuning') {
      const n = UPGRADES.length + 1;
      if (input.pressed('up')) {
        this.partIndex = (this.partIndex + n - 1) % n;
        this.fill();
      }
      if (input.pressed('down')) {
        this.partIndex = (this.partIndex + 1) % n;
        this.fill();
      }
      if (input.pressed('confirm')) return this.tryBuy();
      if (input.pressed('back') || out === 'back') {
        this.setTab('car');
        return null;
      }
      return null;
    }

    if (input.pressed('up')) this.paint(this.model.paintIndex - 1);
    if (input.pressed('down')) this.paint(this.model.paintIndex + 1);
    if (input.pressed('confirm') || out === 'drive') return 'drive';
    if (input.pressed('back') || out === 'back') return 'back';
    return null;
  }

  /** @param {ReturnType<typeof import('../render/stage.js').createStage>} stage */
  render(stage) {
    const cam = this.camera;
    if (cam.aspect !== stage.camera.aspect) {
      cam.aspect = stage.camera.aspect;
      cam.updateProjectionMatrix();
    }
    // Title: a slow low orbit with the car centered. Garage: fixed three-quarter view
    // with the car pushed left of the card.
    const f = this.focus;
    const a = 0.75 + Math.sin(this.orbit * 0.15) * 0.3 * (1 - f);
    // In the main menu from further back, so the turning car fits beside the bars.
    const d = 11 - 1.4 * f + 3 * this.aside;
    cam.position.set(Math.sin(a) * d, 0.9 + 0.9 * f, Math.cos(a) * d);
    // Center the car in the part of the screen the card leaves free.
    const w = window.innerWidth;
    const card = w > 720 ? Math.min(400, 0.38 * w) / w : 0;
    const side = (card * f - 0.57 * this.aside) * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    cam.lookAt(Math.cos(a) * side, 1.9 - 1.4 * f, -Math.sin(a) * side);
    psxUniforms.uLocalColor.value.setRGB(0, 0, 0);
    // The walls fade into the sky's color, and after a drive that is the evening's: the garage keeps its own night.
    /** @type {Record<string, any>} */
    const kept = {};
    for (const [name, value] of Object.entries(this.night)) {
      kept[name] = psxUniforms[name].value;
      psxUniforms[name].value = value;
    }
    stage.render(this.scene, cam);
    for (const name in kept) psxUniforms[name].value = kept[name];
  }
}
