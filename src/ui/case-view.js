/**
 * A box being opened (P32-1, Jc: first how good, then what): the lid lifts off a ladder of the five rarities, a light climbs it and locks where it
 * stays, then a row of sprites in that color runs past a marker and stops, and the slip says what it stopped on and waits until the player takes it or
 * leaves it. It hangs over the road and stops nothing. Also the list of the run for the pause screen.
 */

import { caps } from './keycap.js';
import { clamp } from '../core/mathx.js';
import { BOX_LIGHTS } from '../race/boxes.js';
import { ITEMS, ITEM_BY_ID, RARITIES } from '../race/items.js';
import { WEAPON_INFO, levelOf } from '../weapons/levels.js';
import { defaultAction } from './case-reveal.js';
import { spriteHtml } from './sprites.js';

/** Seconds in which the lid opens, that the light takes to the first rung, that each rung takes longer than the last, and that it stands before it locks. */
const LID = 0.3;
const RUNG = 0.26;
const SLOWER = 0.05;
const STAND = 0.24;
/** From the lock until the row runs, how long that runs, and the place in the row it begins at. */
const HOLD = 0.45;
const REEL = 1.9;
const FIRST = 3.5;

const esc = (/** @type {any} */ v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** When the light reaches a rung, in seconds since the case began to open. @param {number} rung */
export const rungAt = (rung) => LID + (rung + 1) * RUNG + (SLOWER * rung * (rung + 1)) / 2;
/** When it locks. @param {{ rarity: number }} prize */
export const locksAt = ({ rarity }) => rungAt(rarity) + STAND;
/** When the row stands. @param {{ rarity: number }} prize */
export const landsAt = (prize) => locksAt(prize) + HOLD + REEL;

/** How high the light is, in rungs: -1 below the first, and never above the prize's. @param {{ rarity: number }} prize @param {number} t seconds */
export function climbAt({ rarity }, t) {
  for (let k = 0; k <= rarity; k++) {
    if (t >= rungAt(k)) continue;
    const from = k ? rungAt(k - 1) : LID;
    return k - 1 + clamp((t - from) / (rungAt(k) - from), 0, 1) ** 2.2;
  }
  return rarity;
}

/** The place in the row, in cards, that lies under the marker so many seconds after the case began to open. @param {{ rarity: number, at: number, off: number }} prize @param {number} t seconds */
export function reelAt(prize, t) {
  const k = clamp((t - locksAt(prize) - HOLD) / REEL, 0, 1);
  return FIRST + (prize.at + 0.5 + prize.off - FIRST) * (1 - (1 - k) ** 3.4);
}

/** Two headlines of one powerup as one, with what was in it: "+10 % > +28 % ENGINE POWER". @param {string} was @param {string} now */
export function fromTo(was, now) {
  const words = (/** @type {string} */ s) => s.replace(/ %/g, '\u00a0%').split(' ');
  const [a, b] = [words(was), words(now)];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const old = a.slice(head, a.length - tail).join(' ');
  return [...b.slice(0, head), (old ? `${old}\u00a0>\u00a0` : '') + (b[head] ?? ''), ...b.slice(head + 1)].join(' ').trim();
}

/** What the slip and center reveal say about a prize. @param {import('../race/run.js').Prize} prize */
export function prizeText(prize) {
  const p = /** @type {any} */ (prize);
  if (p.type === 'item') {
    const item = /** @type {any} */ (ITEM_BY_ID.get(p.id));
    const now = item.stat(p.power);
    return { name: item.name, stat: p.before ? fromTo(item.stat(p.before), now) : now, more: item.more(p.power), nums: '', tag: p.n > 1 ? `x ${p.n}` : 'NEW', note: '' };
  }
  const info = WEAPON_INFO[/** @type {import('../weapons/levels.js').WeaponId} */ (p.id)];
  const now = info.text(levelOf(p.id, p.n));
  return {
    name: info.name, stat: p.was ? `LEVEL ${p.was} > ${p.n}` : `LEVEL ${p.n}`, more: info.line, nums: now, tag: p.was ? 'UPGRADE' : 'NEW',
    note: p.out ? `REPLACES ${WEAPON_INFO[p.out.id].name} LV ${p.out.level}` : p.was ? '' : `WEAPON SLOT ${p.slot + 1}`,
  };
}

const RUNGS = RARITIES.map((r, i) => `<div class="rung" data-rung="${i}" style="--rung:${r.color};--n:${i}"><b>${r.name}</b><i>${r.jp}</i></div>`).reverse().join('');

export class CaseView {
  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.id = 'case-hud';
    // The sprite in the empty row has the browser fetch the atlas before the first box.
    this.el.innerHTML = `<div class="case-backdrop" aria-hidden="true"></div><div class="case-box bow-t"><div class="case-body"><div class="case-row"><div class="case-strip">${spriteHtml('emp')}</div></div><i class="case-mark"></i>
      <div class="case-ladder"><div class="case-beam"><i></i></div>${RUNGS}</div><div class="case-name heavy"></div></div><div class="case-slip" role="status"></div>
      <svg class="case-lid" viewBox="0 0 300 160" preserveAspectRatio="none" aria-hidden="true"><path class="lid-shell" d="M24 0H276L300 24V136L276 160H24L0 136V24Z"/><path class="lid-rib" d="M34 16H112L124 34V126L112 144H34L18 128V32ZM188 16H266L282 32V128L266 144H188L176 126V34Z"/><path class="lid-core" d="M136 30H164L174 80L164 130H136L126 80Z"/><path class="lid-latch" d="M52 128H92V160H52ZM208 128H248V160H208Z"/></svg></div>`;
    parent.appendChild(this.el);
    const q = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (this.el.querySelector(sel));
    this.box = q('.case-box');
    this.strip = q('.case-strip');
    this.name = q('.case-name');
    this.slip = q('.case-slip');
    /** @type {HTMLElement | null} */
    this.autoLabel = null;
    this.autoVerb = 'TAKE';
    this.lastSec = -1;
    this.rungs = /** @type {HTMLElement[]} */ ([...this.el.querySelectorAll('.rung')]).reverse();
    /** @type {any} */
    this.prize = null;
    this.rung = -1;
    this.phase = '';
  }

  /** @param {import('../race/run.js').Prize} prize @param {{ take: string, leave: string, more: number }} info the actions' names (`keycap.js`), and how many boxes wait behind this one */
  show(prize, { take, leave, more }) {
    const r = RARITIES[prize.rarity];
    const auto = defaultAction(prize);
    this.autoVerb = auto === 'take' ? 'TAKE' : 'LEAVE';
    this.lastSec = -1;
    this.prize = prize;
    this.strip.innerHTML = prize.faces.map((f, i) => `<div class="case-card${i === prize.at ? ' won' : ''}">${spriteHtml(f.id)}</div>`).join('');
    this.name.innerHTML = `${r.name}<i>${r.jp}</i>`;
    const { name, stat, more: also, nums, tag, note } = prizeText(prize);
    this.slip.dataset.rarity = r.id;
    this.slip.dataset.auto = auto;
    this.slip.innerHTML = `<div class="reveal-stage"><i class="reveal-rays"></i><i class="reveal-halo"></i><i class="reveal-ring"></i><div class="reveal-spin">${spriteHtml(prize.id)}</div></div>`
      + `<div class="slip-what"><div class="slip-rarity">${r.name} <i>${r.jp}</i><span class="slip-tag">${esc(tag)}</span></div>`
      + `<div class="slip-name heavy">${esc(name)}</div>`
      + `<div class="slip-stat heavy">${esc(stat)}</div>`
      + `${nums ? `<div class="slip-nums">${esc(nums)}</div>` : ''}`
      + `${also ? `<div class="slip-text">${esc(also)}</div>` : ''}`
      + `${note ? `<div class="slip-note${prize.out ? ' warn' : ''}">${esc(note)}</div>` : ''}</div>`
      + `<div class="reveal-timer"><span class="reveal-auto"></span><div class="reveal-bar"><i></i></div></div>`
      + `<div class="slip-keys"><span class="slip-key${auto === 'take' ? ' auto' : ''}">${caps(take)} TAKE</span><span class="slip-key${auto === 'leave' ? ' auto' : ''}">${caps(leave)} LEAVE IT</span>${more ? `<small>${more} MORE ${more > 1 ? 'WAIT' : 'WAITS'}</small>` : ''}</div>`;
    this.autoLabel = /** @type {HTMLElement | null} */ (this.slip.querySelector?.('.reveal-auto') ?? null);
    this.box.style.setProperty('--glow', `#${BOX_LIGHTS[prize.box].toString(16).padStart(6, '0')}`);
    this.box.style.setProperty('--rarity', '#5a6170');
    this.box.style.setProperty('--left', '1');
    this.el.style.setProperty('--rarity', r.color);
    this.box.className = 'case-box bow-t on climb';
    this.rung = -1;
    this.phase = 'climb';
    for (const el of this.rungs) el.className = 'rung';
    this.move(0);
  }

  /** The case so many seconds after it began to open, up to where the row stands. @param {number} t */
  move(t) {
    const p = this.prize;
    if (!p) return;
    if (this.phase === 'climb') {
      const h = climbAt(p, t);
      this.box.style.setProperty('--climb', (h + 1).toFixed(3));
      const rung = Math.floor(h);
      if (rung !== this.rung) {
        this.rung = rung;
        this.rungs.forEach((el, i) => (el.className = `rung${i === rung ? ' lit' : i < rung ? ' past' : ''}`));
        if (rung >= 0) this.box.style.setProperty('--rarity', RARITIES[rung].color);
      }
      if (t < locksAt(p)) return;
      this.phase = 'lock';
      this.box.classList.add('lock');
    }
    if (this.phase === 'lock') {
      if (t < locksAt(p) + HOLD) return;
      this.phase = 'run';
      this.box.classList.remove('climb', 'lock');
      this.box.classList.add('run');
    }
    this.strip.style.setProperty('--at', reelAt(p, t).toFixed(3));
  }

  /** The row stands: the item opens large in the center reveal stage in its rarity's light. */
  land() {
    this.box.classList.add('landed');
    this.el.classList?.add('slow');
  }

  /** Updates the reveal countdown bar and whole-second label. @param {number} left @param {number} progress */
  revealTick(left, progress) {
    this.box.style.setProperty('--left', Math.max(0, Math.min(1, 1 - progress)).toFixed(3));
    const sec = Math.max(0, Math.ceil(left));
    if (sec !== this.lastSec && this.autoLabel) {
      this.lastSec = sec;
      this.autoLabel.textContent = `AUTO ${this.autoVerb} IN ${sec}S`;
    }
  }

  /** Keeps or hides the slowed-world rarity backdrop (kept on between waiting boxes). @param {boolean} on */
  setSlow(on) {
    this.el.classList?.toggle('slow', on);
  }

  /** @param {'taken' | 'left' | ''} [how] @param {boolean} [keepBackdrop] */
  hide(how = '', keepBackdrop = false) {
    this.prize = null;
    this.autoLabel = null;
    this.lastSec = -1;
    this.box.className = `case-box bow-t ${how}`;
    if (!keepBackdrop) this.el.classList?.remove('slow');
  }
}

/** The run for the pause screen: weapons and powerups, luck and what a box is likely to hold. @param {import('../race/run.js').Run} run @param {number} heat */
export function runHtml(run, heat) {
  const row = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ count, /** @type {string} */ stat, /** @type {string} */ text) =>
    `<div class="run-item">${spriteHtml(id)}<div><div class="run-item-top"><span class="run-item-name">${esc(name)}</span><span class="run-item-count">${esc(count)}</span></div>${stat ? `<div class="run-item-stat">${esc(stat)}</div>` : ''}${text ? `<div class="run-item-text">${esc(text)}</div>` : ''}</div></div>`;
  const { stacks, found } = /** @type {any} */ (run);
  const rows = [
    ...run.slots.flatMap((s) => (s ? [row(s.id, WEAPON_INFO[s.id].name, `LV ${s.level}`, '', WEAPON_INFO[s.id].text(levelOf(s.id, s.level)))] : [])),
    .../** @type {any[]} */ (ITEMS).flatMap((i) => (stacks[i.id] ? [row(i.id, i.name, found?.[i.id] > 1 ? `x ${found[i.id]}` : '', i.stat(stacks[i.id]), i.more(stacks[i.id]))] : [])),
  ];
  if (!rows.length) return '';
  const odds = run.odds(heat).map((p, i) => `<span style="color:${RARITIES[i].color}">${RARITIES[i].name} ${(p * 100).toFixed(p < 0.1 ? 1 : 0)} %</span>`).join(' ');
  return `<div class="run-list">${rows.join('')}</div><div class="run-meta">LUCK ${(run.luck + run.mods.luck).toFixed(1)} &nbsp; HUNTERS PAY +${Math.round((run.payout() - 1) * 100)} %</div><div class="run-odds">${odds}</div>`;
}
