/**
 * Loadout and hideout shop screen (P36 B3):
 * pauses the world, glides the camera to the car's low front quarter in 0.7 s (left third),
 * glows the car part that matches the focused card (nose, pipe, doors) with reusable additive
 * sprites and a floor pool (no new models, no extra scene lights), and shows WEAPONS (5 slots),
 * POWERUPS (all owned) and, inside a hideout, FOR SALE (4 deterministic daily offers).
 */

import * as THREE from 'three';
import { audio } from '../audio/audio.js';
import { keyLabel } from '../core/input.js';
import { ITEMS, ITEM_BY_ID, RARITIES } from '../race/items.js';
import {
  LOADOUT_CAM,
  LOADOUT_GLIDE,
  blendFlightPose,
  buyOffer,
  formatYen,
  glowPartOf,
  isOfferBought,
  itemSellPrice,
  loadoutCameraPose,
  offerPrice,
  lookAtQuat,
  rarityForPower,
  sellItem,
  sellWeapon,
  shopStock,
  weaponBuyPlan,
  weaponLiveText,
  weaponSellPrice,
} from '../race/loadout.js';
import { SLOTS } from '../race/run.js';
import { psxBasic } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';
import { WEAPON_INFO } from '../weapons/levels.js';
import { fromTo } from './case-view.js';
import { menuHead, screen } from './menus.js';
import { spriteHtml } from './sprites.js';

const esc = (/** @type {any} */ v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtPower = (/** @type {number} */ p) => (Number.isInteger(p) ? String(p) : p.toFixed(1));

const GLOW_LABELS = {
  nose: 'NOSE // WEAPON MOUNT',
  pipe: 'PIPE // ENGINE BAY',
  doors: 'DOORS // CHASSIS & ARMOR',
};

/** @type {import('../race/loadout.js').FlightPose} */
const _fromPose = { pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 62 };
/** @type {import('../race/loadout.js').FlightPose} */
const _toPose = { pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: LOADOUT_CAM.fov };
/** @type {import('../race/loadout.js').FlightPose} */
const _curPose = { pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 62 };
const _tmpColor = new THREE.Color();

/**
 * Reusable glow markers placed at the player car's nose, exhaust pipe, or doors while the
 * loadout screen is open. Avoids adding a PointLight to the world scene (no shader recompile).
 */
class LoadoutGlow {
  constructor() {
    this.tex = flareTexture();
    this.group = new THREE.Group();
    this.group.name = 'loadout-glow';
    this.group.visible = false;
    this.spriteMats = [0, 1].map(() => new THREE.SpriteMaterial({
      map: this.tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }));
    this.sprites = this.spriteMats.map((m) => {
      const sp = new THREE.Sprite(m);
      sp.renderOrder = 5;
      this.group.add(sp);
      return sp;
    });
    this.poolGeo = new THREE.PlaneGeometry(1, 1);
    this.poolMat = psxBasic({
      map: this.tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: false,
    });
    this.pool = new THREE.Mesh(this.poolGeo, this.poolMat);
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.renderOrder = 4;
    this.group.add(this.pool);
    /** @type {any} */
    this.owner = null;
    this.active = false;
    this.baseColor = new THREE.Color(0xffb43c);
    this.spriteBase = [1.5, 1.5];
    this.poolBase = 0.62;
  }

  /** @param {any} car @param {import('../race/loadout.js').GlowPart | null} part @param {string} hex */
  show(car, part, hex) {
    if (!car?.model?.bodyRoot || !part) {
      this.hide();
      return;
    }
    const parent = car.model.bodyRoot;
    if (this.owner !== parent) {
      this.group.parent?.remove(this.group);
      parent.add(this.group);
      this.owner = parent;
    }
    const kit = car.model.kit;
    const zMax = kit.zMax;
    const zMin = kit.zMin;
    const midZ = (zMax + zMin) * 0.5 - 0.05;
    const halfW = car.spec.width * 0.5;
    this.baseColor.set(hex || '#ffb43c');

    if (part === 'nose') {
      this.sprites[0].position.set(0.42, 0.56, zMax + 0.16);
      this.sprites[1].position.set(-0.42, 0.56, zMax + 0.16);
      this.spriteBase[0] = 1.6;
      this.spriteBase[1] = 1.6;
      this.pool.position.set(0, 0.07, zMax + 0.12);
      this.pool.scale.set(3.8, 3.0, 1);
      this.poolBase = 0.66;
    } else if (part === 'pipe') {
      const tips = car.fx?.tips;
      if (tips && tips.length >= 2) {
        const a = tips[0];
        const b = tips[tips.length - 1];
        this.sprites[0].position.set(a.x, a.y + 0.05, a.z - 0.16);
        this.sprites[1].position.set(b.x, b.y + 0.05, b.z - 0.16);
        this.spriteBase[0] = 1.5;
        this.spriteBase[1] = 1.5;
        this.pool.position.set((a.x + b.x) * 0.5, 0.07, Math.min(a.z, b.z) - 0.25);
      } else if (tips && tips.length === 1) {
        const a = tips[0];
        this.sprites[0].position.set(a.x, a.y + 0.04, a.z - 0.14);
        this.sprites[1].position.set(a.x, a.y + 0.08, a.z - 0.34);
        this.spriteBase[0] = 1.45;
        this.spriteBase[1] = 2.0;
        this.pool.position.set(a.x * 1.15, 0.07, a.z - 0.25);
      } else {
        this.sprites[0].position.set(0, 0.32, zMin - 0.15);
        this.sprites[1].position.set(0, 0.35, zMin - 0.3);
        this.spriteBase[0] = 1.5;
        this.spriteBase[1] = 1.9;
        this.pool.position.set(0, 0.07, zMin - 0.25);
      }
      this.pool.scale.set(4.8, 3.8, 1);
      this.poolBase = 0.72;
    } else {
      this.sprites[0].position.set(halfW + 0.18, 0.68, midZ);
      this.sprites[1].position.set(-halfW - 0.18, 0.68, midZ);
      this.spriteBase[0] = 1.9;
      this.spriteBase[1] = 1.9;
      this.pool.position.set(0, 0.07, midZ);
      this.pool.scale.set(car.spec.width * 2.7, 3.6, 1);
      this.poolBase = 0.62;
    }
    this.active = true;
    this.group.visible = true;
    this.pulse(0);
  }

  /** @param {number} t seconds @param {number} [fade] 0..1 */
  pulse(t, fade = 1) {
    if (!this.active) return;
    const wave = 0.84 + 0.16 * Math.sin(t * 4.2);
    const k = wave * fade;
    _tmpColor.copy(this.baseColor).multiplyScalar(1.35 * k);
    for (let i = 0; i < this.sprites.length; i++) {
      this.spriteMats[i].color.copy(_tmpColor);
      this.spriteMats[i].opacity = 0.85 * fade;
      const sz = this.spriteBase[i] * (0.94 + 0.08 * wave);
      this.sprites[i].scale.set(sz, sz, 1);
    }
    this.poolMat.color.copy(this.baseColor).multiplyScalar(1.2 * k);
    this.poolMat.opacity = this.poolBase * fade;
  }

  hide() {
    this.active = false;
    this.group.visible = false;
  }
}

/**
 * Picks an unobstructed front-quarter camera pose, trying front-right first then front-left,
 * and shortening the distance slightly if a garage wall stands within 5.5 m.
 * @param {any} drive
 * @param {number} aspect
 */
function pickLoadoutPose(drive, aspect) {
  const s = drive.car.lerped ?? drive.car.state;
  const car = { x: s.x, y: s.y, z: s.z, yaw: s.yaw };
  const clear = (/** @type {readonly [number, number, number]} */ pos) => {
    if (!drive.colliders?.solidAt) return true;
    for (let i = 1; i <= 7; i++) {
      const u = i / 8;
      const x = car.x + (pos[0] - car.x) * u;
      const y = car.y + 0.85 + (pos[1] - (car.y + 0.85)) * u;
      const z = car.z + (pos[2] - car.z) * u;
      if (drive.colliders.solidAt(x, z, y)) return false;
    }
    return true;
  };
  let best = null;
  for (const dist of [LOADOUT_CAM.dist, 4.7, 4.0, 3.5]) {
    for (const side of [-1, 1]) {
      const pose = loadoutCameraPose(car, aspect, side, dist);
      if (drive.ground) {
        const floor = drive.ground(pose.pos[0], pose.pos[2], pose.pos[1]).h + 0.45;
        if (pose.pos[1] < floor) pose.pos[1] = floor;
      }
      if (!best) best = pose;
      if (clear(pose.pos)) return pose;
    }
  }
  return best;
}

/**
 * @typedef {{
 *   drive: any,
 *   world: any,
 *   shopKey: string | null,
 *   shopName?: string,
 *   onSave: () => void,
 *   getMoney: () => number,
 *   setMoney: (money: number) => void,
 * }} LoadoutContext
 */

/**
 * Creates the loadout and hideout shop screen.
 * @param {HTMLElement} ui
 */
export function loadoutScreen(ui) {
  const s = screen(
    ui,
    'loadout',
    `<div class="lo-shade" aria-hidden="true"></div>
    ${menuHead('装備', 'LOADOUT')}
    <div class="lo-part-tag" aria-live="polite"></div>
    <div class="lo-panel">
      <div class="lo-top">
        <div class="lo-meta">
          <span class="lo-place"></span>
          <span class="lo-day"></span>
        </div>
        <div class="lo-money heavy"></div>
      </div>
      <div class="lo-notice" role="status"></div>
      <div class="lo-rows">
        <section class="lo-section" data-sec="weapons">
          <header class="lo-sec-head"><b class="heavy">WEAPONS</b><span>5 SLOTS</span></header>
          <div class="lo-grid lo-weapons"></div>
        </section>
        <section class="lo-section" data-sec="powerups">
          <header class="lo-sec-head"><b class="heavy">POWERUPS</b><span class="lo-pcount"></span></header>
          <div class="lo-grid lo-powerups"></div>
        </section>
        <section class="lo-section lo-shop-sec" data-sec="shop">
          <header class="lo-sec-head"><b class="heavy">FOR SALE</b><span class="lo-shop-sub">FIXED PRICES // NO CHANCE</span></header>
          <div class="lo-grid lo-shop"></div>
        </section>
      </div>
    </div>
    <footer class="lo-foot"><div class="hints lo-hints"></div></footer>`
  );
  const q = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (s.el.querySelector(sel));
  const moneyEl = q('.lo-money');
  const placeEl = q('.lo-place');
  const dayEl = q('.lo-day');
  const partTagEl = q('.lo-part-tag');
  const noticeEl = q('.lo-notice');
  const weaponsEl = q('.lo-weapons');
  const powerupsEl = q('.lo-powerups');
  const pCountEl = q('.lo-pcount');
  const shopSecEl = q('.lo-shop-sec');
  const shopEl = q('.lo-shop');
  const hintsEl = q('.lo-hints');
  const glow = new LoadoutGlow();

  /** @type {LoadoutContext | null} */
  let ctx = null;
  /** @type {'closed' | 'opening' | 'open' | 'closing'} */
  let phase = 'closed';
  let glideT = 0;
  let clock = 0;
  let prevCockpit = false;
  /** @type {import('../race/loadout.js').ShopOffer[]} */
  let offers = [];
  /** @type {{ row: 'weapons' | 'powerups' | 'shop', col: number }} */
  let focus = { row: 'weapons', col: 0 };
  /** @type {{ row: 'weapons' | 'powerups', col: number } | null} */
  let confirmSell = null;
  /** Index of the shop weapon waiting for the player to pick a replacement weapon slot. */
  let replaceOffer = -1;
  let noticeTimer = 0;
  /** @type {{ act: string, row?: string, col?: number } | null} */
  let clicked = null;
  let entered = false;
  let lastHints = '';

  const ownedItems = () => {
    const run = ctx?.drive?.run;
    if (!run) return [];
    return ITEMS.filter((item) => (run.stacks[item.id] ?? 0) > 0);
  };

  /** @param {'weapons' | 'powerups' | 'shop'} row */
  const rowLength = (row) => {
    if (row === 'weapons') return SLOTS;
    if (row === 'powerups') return ownedItems().length;
    return ctx?.shopKey ? offers.length : 0;
  };

  /** @returns {('weapons' | 'powerups' | 'shop')[]} */
  const availableRows = () => {
    /** @type {('weapons' | 'powerups' | 'shop')[]} */
    const list = ['weapons'];
    if (ownedItems().length > 0) list.push('powerups');
    if (ctx?.shopKey && offers.length > 0) list.push('shop');
    return list;
  };

  const clampFocus = () => {
    const rows = availableRows();
    if (!rows.includes(focus.row)) focus.row = rows[0] ?? 'weapons';
    const len = rowLength(focus.row);
    if (len <= 0) focus.col = 0;
    else focus.col = Math.max(0, Math.min(len - 1, focus.col));
  };

  /** @param {string} msg @param {string} [tone] */
  const say = (msg, tone = 'amber') => {
    noticeEl.textContent = msg;
    noticeEl.dataset.tone = tone;
    noticeTimer = msg ? 2.6 : 0;
  };

  const focusedGlow = () => {
    const run = ctx?.drive?.run;
    if (!run) return { part: null, color: '#ffb43c' };
    if (focus.row === 'weapons') {
      const slot = run.slots[focus.col];
      if (!slot) return { part: null, color: '#5a6170' };
      const r = RARITIES[Math.max(0, Math.min(RARITIES.length - 1, slot.level - 1))];
      return { part: glowPartOf('weapon', slot.id), color: r.color };
    }
    if (focus.row === 'powerups') {
      const item = ownedItems()[focus.col];
      if (!item) return { part: null, color: '#5a6170' };
      const ri = Math.max(0, rarityForPower(run.stacks[item.id] ?? 0));
      return { part: glowPartOf('item', item.id), color: RARITIES[ri].color };
    }
    const offer = offers[focus.col];
    if (!offer) return { part: null, color: '#5a6170' };
    return { part: glowPartOf(offer.type, offer.id), color: RARITIES[offer.rarity].color };
  };

  const syncGlow = () => {
    if (!ctx?.drive?.car) {
      glow.hide();
      partTagEl.classList.remove('on');
      return;
    }
    const { part, color } = focusedGlow();
    if (!part) {
      glow.hide();
      partTagEl.classList.remove('on');
      return;
    }
    partTagEl.style.setProperty('--rcol', color);
    partTagEl.textContent = GLOW_LABELS[part];
    partTagEl.classList.add('on');
    glow.show(ctx.drive.car, part, color);
  };

  const syncHints = (/** @type {import('../core/input.js').Input | null} */ input) => {
    const k = (/** @type {string} */ a) => (input ? keyLabel(input.bindings[a]?.find(Boolean) ?? '') : 'I');
    let html;
    if (replaceOffer >= 0) {
      html = '<b>&lt; &gt;</b> SLOT <b>ENTER / CLICK</b> REPLACE <b>ESC</b> CANCEL';
    } else if (confirmSell) {
      html = '<b>X / ENTER</b> CONFIRM SELL <b>ESC</b> CANCEL';
    } else if (focus.row === 'shop') {
      html = `<b>ARROWS</b> MOVE <b>ENTER</b> BUY <b>ESC / ${esc(k('loadout'))}</b> CLOSE`;
    } else {
      html = `<b>ARROWS</b> MOVE <b>X</b> SELL <b>ESC / ${esc(k('loadout'))}</b> CLOSE`;
    }
    if (html === lastHints) return;
    lastHints = html;
    hintsEl.innerHTML = html;
  };

  /** @param {boolean} slide true on initial open so cards stagger in by 40 ms */
  const render = (slide = false) => {
    if (!ctx?.drive) return;
    clampFocus();
    const { run, police } = ctx.drive;
    const heat = police?.level ?? 0;
    const money = ctx.getMoney();
    moneyEl.textContent = formatYen(money);
    placeEl.textContent = ctx.shopName || (ctx.shopKey ? 'HIDEOUT' : 'GARAGE BAY');
    dayEl.textContent = ctx.shopKey ? `DAY ${run.day + 1}` : 'LOADOUT';
    s.el.classList.toggle('slide', slide);
    s.el.classList.toggle('has-shop', !!ctx.shopKey);
    s.el.classList.toggle('is-replacing', replaceOffer >= 0);

    let seq = 0;
    weaponsEl.innerHTML = Array.from({ length: SLOTS }, (_, i) => {
      const slot = run.slots[i];
      const isFocus = focus.row === 'weapons' && focus.col === i;
      const isSell = confirmSell?.row === 'weapons' && confirmSell.col === i;
      const isReplaceTarget = replaceOffer >= 0;
      const delay = seq++;
      if (!slot) {
        return `<div class="lo-card lo-empty${isFocus ? ' focus' : ''}${isReplaceTarget ? ' replace-pick' : ''}" data-row="weapons" data-col="${i}" style="--i:${delay};--rcol:#525a6a">
          <div class="lo-head"><span>SLOT ${i + 1}</span><em>EMPTY</em></div>
          <div class="lo-empty-body"><span>${isReplaceTarget ? 'EMPTY' : 'OPEN MOUNT'}</span><small>${isReplaceTarget ? 'CLICK TO FIT' : 'WEAPON CASE'}</small></div>
        </div>`;
      }
      const info = WEAPON_INFO[slot.id];
      const r = RARITIES[Math.max(0, Math.min(RARITIES.length - 1, slot.level - 1))];
      const sell = weaponSellPrice(slot.level);
      const nums = weaponLiveText(slot.id, slot.level, run.mods, heat);
      const foot = isReplaceTarget
        ? `<div class="lo-actions"><button type="button" class="lo-btn lo-buy" data-act="pick-replace" data-col="${i}">REPLACE SLOT ${i + 1}</button></div>`
        : isSell
          ? `<div class="lo-confirm"><span>SELL +${esc(formatYen(sell))}?</span><div class="lo-actions"><button type="button" class="lo-btn lo-danger" data-act="sell-yes" data-row="weapons" data-col="${i}">YES</button><button type="button" class="lo-btn" data-act="sell-no">NO</button></div></div>`
          : `<div class="lo-actions"><button type="button" class="lo-btn lo-sell" data-act="sell-ask" data-row="weapons" data-col="${i}">X &nbsp; SELL ${esc(formatYen(sell))}</button></div>`;
      return `<div class="lo-card click${isFocus ? ' focus' : ''}${isSell ? ' confirming' : ''}${isReplaceTarget ? ' replace-pick' : ''}" data-row="weapons" data-col="${i}" style="--i:${delay};--rcol:${r.color}">
        <div class="lo-head"><span style="color:${r.color}">S${i + 1} &nbsp; ${r.name}</span><em>LV ${slot.level}</em></div>
        <div class="lo-body">
          <div class="lo-spr">${spriteHtml(slot.id)}</div>
          <div class="lo-txt">
            <div class="lo-name heavy">${esc(info.name)}</div>
            <div class="lo-stat">${esc(info.line)}</div>
            <div class="lo-more">${esc(nums)}</div>
          </div>
        </div>
        ${foot}
      </div>`;
    }).join('');

    const items = ownedItems();
    pCountEl.textContent = items.length ? `${items.length} OWNED` : 'NONE';
    if (!items.length) {
      powerupsEl.innerHTML = `<div class="lo-none">NO POWERUPS OWNED</div>`;
    } else {
      powerupsEl.innerHTML = items.map((item, i) => {
        const power = run.stacks[item.id];
        const count = run.found[item.id] ?? 1;
        const r = RARITIES[Math.max(0, rarityForPower(power))];
        const sell = itemSellPrice(power);
        const isFocus = focus.row === 'powerups' && focus.col === i;
        const isSell = confirmSell?.row === 'powerups' && confirmSell.col === i;
        const delay = seq++;
        const foot = isSell
          ? `<div class="lo-confirm"><span>SELL ALL +${esc(formatYen(sell))}?</span><div class="lo-actions"><button type="button" class="lo-btn lo-danger" data-act="sell-yes" data-row="powerups" data-col="${i}">YES</button><button type="button" class="lo-btn" data-act="sell-no">NO</button></div></div>`
          : `<div class="lo-actions"><button type="button" class="lo-btn lo-sell" data-act="sell-ask" data-row="powerups" data-col="${i}">X &nbsp; SELL ${esc(formatYen(sell))}</button></div>`;
        return `<div class="lo-card lo-item-card click${isFocus ? ' focus' : ''}${isSell ? ' confirming' : ''}" data-row="powerups" data-col="${i}" style="--i:${delay};--rcol:${r.color}">
          <div class="lo-head"><span style="color:${r.color}">${r.name} <i>${r.jp}</i></span><em>${count > 1 ? `x${count} ` : ''}PWR ${fmtPower(power)}</em></div>
          <div class="lo-body">
            <div class="lo-spr">${spriteHtml(item.id)}</div>
            <div class="lo-txt">
              <div class="lo-name heavy">${esc(item.name)}</div>
              <div class="lo-stat">${esc(item.stat(power))}</div>
              <div class="lo-more">${esc(item.more(power))}</div>
            </div>
          </div>
          ${foot}
        </div>`;
      }).join('');
    }

    if (ctx.shopKey) {
      shopSecEl.style.display = '';
      shopEl.innerHTML = offers.map((offer, i) => {
        const r = RARITIES[offer.rarity];
        const sold = isOfferBought(run, ctx.shopKey || '', i);
        const isFocus = focus.row === 'shop' && focus.col === i;
        const isPicking = replaceOffer === i;
        const price = offerPrice(run, offer);
        const afford = money >= price;
        const delay = seq++;
        if (offer.type === 'weapon') {
          const info = WEAPON_INFO[/** @type {import('../weapons/levels.js').WeaponId} */ (offer.id)];
          const plan = weaponBuyPlan(run, offer);
          const maxed = plan.mode === 'max';
          const levelTag = plan.mode === 'upgrade' ? `LV ${plan.from} > ${plan.to}` : `LV ${offer.level}`;
          const previewLvl = plan.mode === 'upgrade' ? plan.to : offer.level;
          const nums = weaponLiveText(/** @type {import('../weapons/levels.js').WeaponId} */ (offer.id), previewLvl, run.mods, heat);
          const outcome = sold
            ? 'PURCHASED'
            : maxed
              ? 'MAX LEVEL'
              : plan.mode === 'upgrade'
                ? `UPGRADES SLOT ${plan.slot + 1}`
                : plan.mode === 'empty'
                  ? `FITS SLOT ${plan.slot + 1}`
                  : 'REPLACE A SLOT';
          const btn = sold
            ? `<span class="lo-stamp">SOLD</span>`
            : maxed
              ? `<span class="lo-stamp">MAX</span>`
              : `<button type="button" class="lo-btn lo-buy${afford ? '' : ' short'}" data-act="buy" data-col="${i}">${isPicking ? 'PICK SLOT ABOVE' : `BUY ${esc(formatYen(price))}`}</button>`;
          return `<div class="lo-card lo-shop-card click${isFocus ? ' focus' : ''}${sold ? ' sold' : ''}${isPicking ? ' picking' : ''}" data-row="shop" data-col="${i}" style="--i:${delay};--rcol:${r.color}">
            <div class="lo-head"><span style="color:${r.color}">${r.name} <i>${r.jp}</i></span><em>${levelTag}</em></div>
            <div class="lo-body">
              <div class="lo-spr">${spriteHtml(offer.id)}</div>
              <div class="lo-txt">
                <div class="lo-name heavy">${esc(info.name)}</div>
                <div class="lo-stat">${esc(info.line)}</div>
                <div class="lo-more">${esc(nums)}</div>
                <div class="lo-outcome${plan.mode === 'replace' && !sold ? ' warn' : ''}">${esc(outcome)}</div>
              </div>
            </div>
            <div class="lo-actions">${btn}</div>
          </div>`;
        }
        const item = /** @type {import('../race/items.js').ItemDef} */ (ITEM_BY_ID.get(offer.id));
        const before = run.stacks[item.id] ?? 0;
        const after = before + offer.power;
        const headStat = before > 0 ? fromTo(item.stat(before), item.stat(after)) : item.stat(after);
        const btn = sold
          ? `<span class="lo-stamp">SOLD</span>`
          : `<button type="button" class="lo-btn lo-buy${afford ? '' : ' short'}" data-act="buy" data-col="${i}">BUY ${esc(formatYen(price))}</button>`;
        return `<div class="lo-card lo-shop-card click${isFocus ? ' focus' : ''}${sold ? ' sold' : ''}" data-row="shop" data-col="${i}" style="--i:${delay};--rcol:${r.color}">
          <div class="lo-head"><span style="color:${r.color}">${r.name} <i>${r.jp}</i></span><em>${before > 0 ? `${fmtPower(before)} > ${fmtPower(after)}` : `+${fmtPower(offer.power)}`} PWR</em></div>
          <div class="lo-body">
            <div class="lo-spr">${spriteHtml(item.id)}</div>
            <div class="lo-txt">
              <div class="lo-name heavy">${esc(item.name)}</div>
              <div class="lo-stat">${esc(headStat)}</div>
              <div class="lo-more">${esc(item.more(after))}</div>
              <div class="lo-outcome">${sold ? 'PURCHASED' : before > 0 ? 'ADDS POWER' : 'NEW POWERUP'}</div>
            </div>
          </div>
          <div class="lo-actions">${btn}</div>
        </div>`;
      }).join('');
    } else {
      shopSecEl.style.display = 'none';
      shopEl.innerHTML = '';
    }

    syncGlow();
  };

  /** Executes selling the card at `target`. @param {{ row: 'weapons' | 'powerups', col: number }} target */
  const doSell = (target) => {
    if (!ctx) return;
    const { run } = ctx.drive;
    if (target.row === 'weapons') {
      const res = sellWeapon(run, target.col, ctx.getMoney());
      if (!res.ok) {
        audio.ui('error');
        return;
      }
      ctx.setMoney(res.money);
      ctx.onSave();
      confirmSell = null;
      say(`SOLD ${res.removed ? WEAPON_INFO[res.removed.id].name : 'WEAPON'} FOR ${formatYen(res.price)}`, 'good');
      audio.ui('select');
      render();
      return;
    }
    const item = ownedItems()[target.col];
    if (!item) {
      confirmSell = null;
      audio.ui('error');
      return;
    }
    const res = sellItem(run, item.id, ctx.getMoney());
    if (!res.ok) {
      audio.ui('error');
      return;
    }
    ctx.setMoney(res.money);
    ctx.onSave();
    confirmSell = null;
    say(`SOLD ${item.name} FOR ${formatYen(res.price)}`, 'good');
    audio.ui('select');
    render();
  };

  /** Attempts to buy shop offer `col`, optionally replacing weapon slot `replaceSlot`. @param {number} col @param {number} [replaceSlot] */
  const doBuy = (col, replaceSlot = -1) => {
    if (!ctx?.shopKey) return;
    const res = buyOffer(ctx.drive.run, ctx.shopKey, offers, col, ctx.getMoney(), replaceSlot);
    if (!res.ok) {
      if (res.reason === 'chooseSlot') {
        replaceOffer = col;
        confirmSell = null;
        focus = { row: 'weapons', col: 0 };
        say('SLOTS FULL: PICK A WEAPON TO REPLACE', 'amber');
        audio.ui('select');
        render();
        return;
      }
      if (res.reason === 'funds') say('NOT ENOUGH MONEY', 'bad');
      else if (res.reason === 'sold') say('ALREADY SOLD', 'bad');
      else if (res.reason === 'max') say('ALREADY MAX LEVEL', 'bad');
      audio.ui('error');
      return;
    }
    ctx.setMoney(res.money);
    ctx.onSave();
    const backToShop = replaceOffer >= 0;
    replaceOffer = -1;
    confirmSell = null;
    if (backToShop) focus = { row: 'shop', col };
    const name = res.offer.type === 'weapon' ? WEAPON_INFO[res.offer.id].name : ITEM_BY_ID.get(res.offer.id)?.name ?? res.offer.id;
    say(`BOUGHT ${name} FOR ${formatYen(res.price)}`, 'good');
    audio.ui('select');
    render();
  };

  const askSell = (/** @type {'weapons' | 'powerups'} */ row, /** @type {number} */ col) => {
    if (!ctx?.drive) return;
    if (row === 'weapons' && !ctx.drive.run.slots[col]) {
      audio.ui('error');
      return;
    }
    if (row === 'powerups' && !ownedItems()[col]) {
      audio.ui('error');
      return;
    }
    if (confirmSell && confirmSell.row === row && confirmSell.col === col) {
      doSell(confirmSell);
      return;
    }
    confirmSell = { row, col };
    audio.ui('select');
    render();
  };

  const startClose = () => {
    if (phase === 'closing' || phase === 'closed') return;
    confirmSell = null;
    replaceOffer = -1;
    phase = 'closing';
    glideT = Math.min(LOADOUT_GLIDE, Math.max(0.01, glideT));
    s.el.classList.add('closing');
    audio.ui('back');
  };

  s.el.addEventListener('pointermove', (e) => {
    if (phase !== 'open' && phase !== 'opening') return;
    const card = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest?.('.lo-card'));
    if (!card || confirmSell) return;
    const row = /** @type {'weapons' | 'powerups' | 'shop'} */ (card.dataset.row);
    const col = Number(card.dataset.col);
    if (!row || Number.isNaN(col)) return;
    if (replaceOffer >= 0 && row !== 'weapons') return;
    if (focus.row === row && focus.col === col) return;
    focus = { row, col };
    render();
  });

  s.el.addEventListener('click', (e) => {
    if (phase !== 'open' && phase !== 'opening') return;
    const el = /** @type {HTMLElement} */ (e.target);
    const btn = /** @type {HTMLElement | null} */ (el.closest('[data-act]'));
    if (btn) {
      clicked = {
        act: btn.dataset.act || '',
        row: btn.dataset.row,
        col: btn.dataset.col !== undefined ? Number(btn.dataset.col) : undefined,
      };
      return;
    }
    const card = /** @type {HTMLElement | null} */ (el.closest('.lo-card'));
    if (!card) return;
    const row = /** @type {'weapons' | 'powerups' | 'shop'} */ (card.dataset.row);
    const col = Number(card.dataset.col);
    if (!row || Number.isNaN(col)) return;
    clicked = { act: 'card', row, col };
  });

  return {
    ...s,
    get phase() { return phase; },
    /** Opens the loadout screen and begins the 0.7 s camera glide to the car's front quarter. @param {LoadoutContext} nextCtx */
    open(nextCtx) {
      ctx = nextCtx;
      offers = nextCtx.shopKey ? shopStock(nextCtx.shopKey, nextCtx.drive.run.day) : [];
      const firstWeapon = nextCtx.drive.run.slots.findIndex(Boolean);
      focus = { row: 'weapons', col: firstWeapon >= 0 ? firstWeapon : 0 };
      confirmSell = null;
      replaceOffer = -1;
      clicked = null;
      noticeEl.textContent = '';
      noticeTimer = 0;
      lastHints = '';
      clock = 0;
      glideT = 0;
      entered = true;

      const cam = nextCtx.drive.rig.camera;
      prevCockpit = nextCtx.drive.rig.view === 'cockpit';
      nextCtx.drive.car.showCockpit(false);
      _fromPose.pos[0] = cam.position.x;
      _fromPose.pos[1] = cam.position.y;
      _fromPose.pos[2] = cam.position.z;
      _fromPose.quat[0] = cam.quaternion.x;
      _fromPose.quat[1] = cam.quaternion.y;
      _fromPose.quat[2] = cam.quaternion.z;
      _fromPose.quat[3] = cam.quaternion.w;
      _fromPose.fov = cam.fov;

      const aspect = cam.aspect || ((window.innerWidth || 1280) / Math.max(1, window.innerHeight || 720));
      const target = pickLoadoutPose(nextCtx.drive, aspect);
      _toPose.pos[0] = target.pos[0];
      _toPose.pos[1] = target.pos[1];
      _toPose.pos[2] = target.pos[2];
      const q = lookAtQuat(target.pos, target.target);
      _toPose.quat[0] = q[0];
      _toPose.quat[1] = q[1];
      _toPose.quat[2] = q[2];
      _toPose.quat[3] = q[3];
      _toPose.fov = target.fov;

      phase = 'opening';
      s.el.classList.remove('closing');
      s.show(true);
      render(true);
      audio.ui('select');
    },
    /** Immediately hides the screen and clears camera flight and glow (used when jumping straight to another state). */
    forceClose() {
      glow.hide();
      if (entered && ctx?.drive?.rig) {
        ctx.drive.rig.applyFlight(null);
        ctx.drive.car?.showCockpit(prevCockpit);
      }
      entered = false;
      phase = 'closed';
      confirmSell = null;
      replaceOffer = -1;
      clicked = null;
      s.el.classList.remove('closing', 'slide');
      s.show(false);
    },
    /**
     * Advances the glide, glow pulse, and menu input.
     * Returns `'closed'` once the closing glide finishes.
     * @param {import('../core/input.js').Input} input
     * @param {number} dt
     * @returns {'closed' | null}
     */
    update(input, dt) {
      if (!ctx || phase === 'closed') return 'closed';
      clock += dt;
      if (noticeTimer > 0) {
        noticeTimer -= dt;
        if (noticeTimer <= 0) noticeEl.textContent = '';
      }

      if (phase === 'opening') {
        glideT = Math.min(LOADOUT_GLIDE, glideT + dt);
        if (glideT >= LOADOUT_GLIDE) phase = 'open';
      } else if (phase === 'closing') {
        glideT = Math.max(0, glideT - dt);
        const u = glideT / LOADOUT_GLIDE;
        blendFlightPose(_fromPose, _toPose, u, _curPose);
        ctx.drive.rig.applyFlight(_curPose);
        glow.pulse(clock, u);
        if (glideT <= 0) {
          this.forceClose();
          return 'closed';
        }
        return null;
      }

      const u = glideT / LOADOUT_GLIDE;
      blendFlightPose(_fromPose, _toPose, u, _curPose);
      ctx.drive.rig.applyFlight(_curPose);
      glow.pulse(clock, u);

      if (clicked) {
        const c = clicked;
        clicked = null;
        if (c.act === 'sell-ask' && c.row && c.col !== undefined) {
          focus = { row: /** @type {'weapons' | 'powerups'} */ (c.row), col: c.col };
          askSell(/** @type {'weapons' | 'powerups'} */ (c.row), c.col);
        } else if (c.act === 'sell-yes' && c.row && c.col !== undefined) {
          doSell({ row: /** @type {'weapons' | 'powerups'} */ (c.row), col: c.col });
        } else if (c.act === 'sell-no') {
          confirmSell = null;
          audio.ui('back');
          render();
        } else if (c.act === 'buy' && c.col !== undefined) {
          focus = { row: 'shop', col: c.col };
          doBuy(c.col);
        } else if (c.act === 'pick-replace' && c.col !== undefined) {
          doBuy(replaceOffer, c.col);
        } else if (c.act === 'card' && c.row && c.col !== undefined) {
          if (replaceOffer >= 0 && c.row === 'weapons') {
            doBuy(replaceOffer, c.col);
          } else {
            if (confirmSell && (confirmSell.row !== c.row || confirmSell.col !== c.col)) confirmSell = null;
            focus = { row: /** @type {'weapons' | 'powerups' | 'shop'} */ (c.row), col: c.col };
            audio.ui('move');
            render();
          }
        }
        syncHints(input);
        return null;
      }

      if (input.pressed('back') || input.pressed('loadout')) {
        if (confirmSell) {
          confirmSell = null;
          audio.ui('back');
          render();
          syncHints(input);
          return null;
        }
        if (replaceOffer >= 0) {
          const backCol = replaceOffer;
          replaceOffer = -1;
          focus = { row: 'shop', col: backCol };
          audio.ui('back');
          render();
          syncHints(input);
          return null;
        }
        startClose();
        return null;
      }

      const sellKey = input.keyHit('KeyX') || input.padHit.has('weapon5');
      if (sellKey) {
        if (replaceOffer < 0 && (focus.row === 'weapons' || focus.row === 'powerups')) {
          askSell(focus.row, focus.col);
        }
        syncHints(input);
        return null;
      }

      if (input.pressed('up') || input.pressed('down')) {
        if (replaceOffer < 0) {
          const rows = availableRows();
          const curIdx = rows.indexOf(focus.row);
          const dir = input.pressed('down') ? 1 : -1;
          const nextRow = rows[(curIdx + dir + rows.length) % rows.length];
          if (nextRow !== focus.row) {
            confirmSell = null;
            focus = { row: nextRow, col: Math.min(focus.col, Math.max(0, rowLength(nextRow) - 1)) };
            audio.ui('move');
            render();
          }
        }
      } else if (input.pressed('left') || input.pressed('right')) {
        const len = rowLength(focus.row);
        if (len > 1) {
          confirmSell = null;
          const dir = input.pressed('right') ? 1 : -1;
          focus.col = (focus.col + dir + len) % len;
          audio.ui('move');
          render();
        }
      }

      if (input.pressed('confirm')) {
        if (confirmSell) doSell(confirmSell);
        else if (replaceOffer >= 0 && focus.row === 'weapons') doBuy(replaceOffer, focus.col);
        else if (focus.row === 'shop') doBuy(focus.col);
      }

      syncHints(input);
      return null;
    },
  };
}
