/**
 * A box being opened (0.65.0, Jc: a briefcase as in CS:GO; before, a wheel): the lid lifts, a row of cards in the colors of their rarity runs past a
 * marker, slows down and stops, and the slip says what it stopped on and waits until the player takes it or leaves it. It hangs over the road and stops
 * nothing. Also the list of the run for the pause screen.
 */

import { BOX_LIGHTS } from '../race/boxes.js';
import { ITEMS, ITEM_BY_ID, RARITIES } from '../race/items.js';
import { WEAPON_INFO, levelOf } from '../weapons/levels.js';

/** Seconds until the row stands, those of them in which the lid opens, and the place in the row it begins at. */
export const SPIN = 3;
const LID = 0.3;
const FIRST = 3.5;

/** Outlines on a 24 square, drawn with a line. @type {Record<string, string>} */
export const ICONS = {
  bottle: 'M9 9v11h6V9l-1.5-3h-3zM10.5 6V3h3v3M9 13h6', plate: 'M4 5h16v14H4zM7 8h.1M17 8h.1M7 16h.1M17 16h.1M9 12h6', battery: 'M3 8h18v11H3zM6 8V5h3v3M15 8V5h3v3M7 13h3M14 13h4M16 11v4',
  tire: 'M12 3a9 9 0 1 0 .1 0M12 8a4 4 0 1 0 .1 0M12 3v5M12 16v5M3 12h5M16 12h5', scoop: 'M4 18c0-7 5-11 13-11l3-2v7c-7 0-10 2-10 6zM8 18h13', magnet: 'M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4zM5 8h4M15 8h4',
  star: 'M12 3l2.7 6 6.3.6-4.8 4.2 1.5 6.4L12 16.800l-5.700 3.400 1.500-6.400L3 9.600 9.300 9z', coin: 'M12 3a9 9 0 1 0 .1 0M8 7l4 5 4-5M12 12v5M9 13h6M9 15.500h6', flask: 'M9 3h6M10 3v6l-5 10h14L14 9V3M7.500 14h9',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 7v10', ram: 'M4 7h9l7 5-7 5H4zM4 7v10M8 7v10', moon: 'M15 3a9 9 0 1 0 6 13A8 8 0 0 1 15 3z', cuffs: 'M7 9a4 4 0 1 0 .1 0M17 9a4 4 0 1 0 .1 0M10.500 11l3 0',
  antenna: 'M12 21V9M12 5a2 2 0 1 0 .1 0M7 11a6 6 0 0 1 0-8M17 11a6 6 0 0 0 0-8M4 13.500a10 10 0 0 1 0-13M20 13.500a10 10 0 0 0 0-13', coil: 'M3 12h3c0-6 4-6 4 0s4 6 4 0 4-6 4 0h3', wrench: 'M14 6a5 5 0 0 1 6-2l-3 3 .500 2.500 2.500.5 1.500-1.500a5 5 0 0 1-6.500 4L7 20l-3-3 8-8a5 5 0 0 1 2-3z',
  spikes: 'M3 18h18M5 18l2-9 2 9M11 18l2-9 2 9M17 18l1.500-7 1.500 7', spark: 'M13 2L5 13h6l-1 9 9-12h-6z', flame: 'M12 21c-5 0-7-4-6-8 1 1 2 2 3 2-1-5 1-9 5-12 0 4 5 6 5 11 0 4-3 7-7 7z', eye: 'M2 12c5-7 15-7 20 0-5 7-15 7-20 0zM12 9a3 3 0 1 0 .1 0',
  crane: 'M6 21V4h13M6 8l5-4M19 4v7M17 11h4v4h-4zM3 21h7', mirror: 'M12 2l7 5v10l-7 5-7-5V7zM8 15l7-8M11 17l5-6', key: 'M8 8a4 4 0 1 0 .1 0M11.500 13.500L21 13.500M18 13.500v4M21 13.500v3', siren: 'M5 19h14M7 19v-6a5 5 0 0 1 10 0v6M12 3v2M4 6l2 2M20 6l-2 2',
  emp: 'M13 3L6 13h5l-1 8 8-11h-5zM4 6a10 10 0 0 0 0 12M20 6a10 10 0 0 1 0 12', shockwave: 'M12 11a1.500 1.500 0 1 0 .1 0M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M4.500 5a11 11 0 0 0 0 14M19.500 5a11 11 0 0 1 0 14', mine: 'M3 18h18l-2-5H5zM9 13v-2h6v2M12 8V3M8 9L5 5M16 9l3-4',
  chain: 'M3 5l5 5-3 1 5 5M10 16l-3 .5 4 4.500M13 4l3 5-3 1 4 5-3 1 4 5', radio: 'M12 12a1.500 1.500 0 1 0 .1 0M12 13v8M7 8a7 7 0 0 0 0 8M17 8a7 7 0 0 1 0 8M4 5a11 11 0 0 0 0 14M20 5a11 11 0 0 1 0 14', ghost: 'M5 21V11a7 7 0 0 1 14 0v10l-2.300-2-2.300 2-2.400-2-2.400 2-2.300-2zM9.500 11h.1M14.500 11h.1', scrap: 'M4 8l5-3 2 5-5 2zM13 4l6 2-2 5-5-2zM6 15l6-1 1 6-6 1zM15 14l5 1-1 5-4-1z',
  oil: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 15a3 3 0 0 0 3 3', dump: 'M4 12h9M9 7l5 5-5 5M16 5c3 2 4 4 4 7s-1 5-4 7M4 7h2M4 17h2',
  turbo: 'M12 6a6 6 0 1 0 .1 0M12 9a3 3 0 1 0 .1 0M18 12h4V5h-9', sprint: 'M10 7a5 5 0 1 0 .1 0M10 10a2 2 0 1 0 .1 0M15 12h3l-2 4h5l-6 6M13 4l9-1', jammer: 'M12 21v-9M8 21h8M12 9a2 2 0 1 0 .1 0M4 4l16 14M6 13a8 8 0 0 1 0-9M18 13a8 8 0 0 0 0-9',
};

const esc = (/** @type {any} */ v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (/** @type {{ type: string, id: string }} */ f) => ICONS[f.type === 'weapon' ? f.id : 'star'] ?? ICONS.star;

/** What the slip says about a prize. @param {import('../race/run.js').Prize} p */
export function prizeText(p) {
  if (p.type === 'item') {
    const item = /** @type {import('../race/items.js').ItemDef} */ (ITEM_BY_ID.get(p.id));
    const more = item.more(p.power);
    return { name: item.name, text: more ? `${item.stat(p.power)}. ${more}` : item.stat(p.power), tag: p.n > 1 ? `x ${p.n}` : 'NEW', note: '' };
  }
  const info = WEAPON_INFO[/** @type {import('../weapons/levels.js').WeaponId} */ (p.id)];
  const now = info.text(levelOf(/** @type {any} */ (p.id), p.n));
  return {
    name: info.name, text: p.was ? now : `${info.line}. ${now}`, tag: p.was ? `LV ${p.was} > ${p.n}` : `NEW  LV ${p.n}`,
    note: p.out ? `REPLACES ${WEAPON_INFO[p.out.id].name} LV ${p.out.level}` : p.was ? '' : `WEAPON SLOT ${p.slot + 1}`,
  };
}

/** The place in the row, in cards, that lies under the marker so many seconds after the case began to open. @param {{ at: number, off: number }} prize @param {number} t seconds */
export function reelAt({ at, off }, t) {
  const k = Math.min(1, Math.max(0, (t - LID) / (SPIN - LID)));
  return FIRST + (at + 0.5 + off - FIRST) * (1 - (1 - k) ** 3.4);
}

export class CaseView {
  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.id = 'case-hud';
    this.el.innerHTML = `<div class="case-box bow-t"><div class="case-body"><div class="case-row"><div class="case-strip"></div></div><i class="case-mark"></i><div class="case-slip" role="status"></div></div>
      <svg class="case-lid" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path class="lid-shell" d="M26 0H574L600 26V94L574 120H26L0 94V26Z"/><path class="lid-rib" d="M60 14H214L228 28V92L214 106H60L46 92V28ZM386 14H540L554 28V92L540 106H386L372 92V28Z"/><path class="lid-core" d="M268 24H332L352 60L332 96H268L248 60Z"/><path class="lid-latch" d="M96 92H150V120H96ZM450 92H504V120H450Z"/></svg></div>`;
    parent.appendChild(this.el);
    const q = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (this.el.querySelector(sel));
    this.box = q('.case-box');
    this.strip = q('.case-strip');
    this.slip = q('.case-slip');
  }

  /** @param {import('../race/run.js').Prize} prize @param {{ take: string, leave: string, more: number }} info the keys, and how many boxes wait behind this one */
  show(prize, { take, leave, more }) {
    this.strip.innerHTML = prize.faces.map((f, i) => `<div class="case-card${i === prize.at ? ' won' : ''}" style="--rarity:${RARITIES[f.rarity].color}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon(f)}"/></svg></div>`).join('');
    const r = RARITIES[prize.rarity];
    const { name, text, tag, note } = prizeText(prize);
    this.box.style.setProperty('--glow', `#${BOX_LIGHTS[prize.box].toString(16).padStart(6, '0')}`);
    this.slip.style.setProperty('--rarity', r.color);
    this.slip.dataset.rarity = r.id;
    this.slip.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon(prize)}"/></svg>`
      + `<div class="slip-what"><div class="slip-top"><span class="slip-rarity">${r.name} <i>${r.jp}</i></span><span class="slip-tag">${esc(tag)}</span></div><div class="slip-name heavy">${esc(name)}</div><div class="slip-text">${esc(text)}</div>${note ? `<div class="slip-note">${esc(note)}</div>` : ''}</div>`
      + `<div class="slip-keys"><span><b>${esc(take)}</b> TAKE</span><span><b>${esc(leave)}</b> LEAVE IT</span>${more ? `<small>${more} MORE ${more > 1 ? 'WAIT' : 'WAITS'}</small>` : ''}</div>`;
    this.box.className = 'case-box bow-t on';
    this.move(0);
  }

  /** Runs the row on to this place. @param {number} at in cards */
  move(at) {
    this.strip.style.setProperty('--at', at.toFixed(3));
  }

  /** The row stands: the card it stopped on is held up, then the slip says what it is. */
  land() {
    this.box.classList.add('landed');
  }

  /** @param {'taken' | 'left' | ''} [how] */
  hide(how = '') {
    this.box.className = `case-box bow-t ${how}`;
  }
}

/** The run for the pause screen: weapons and items, luck and what a box is likely to hold. @param {import('../race/run.js').Run} run @param {number} heat */
export function runHtml(run, heat) {
  const row = (/** @type {string} */ color, /** @type {string} */ name, /** @type {string} */ count, /** @type {string} */ text) =>
    `<div class="run-item"><div class="run-item-top"><span class="run-item-name" style="color:${color}">${esc(name)}</span><span class="run-item-count">${count}</span></div><div class="run-item-text">${esc(text)}</div></div>`;
  const rows = [
    ...run.slots.flatMap((s) => (s ? [row(WEAPON_INFO[s.id].color, WEAPON_INFO[s.id].name, `LV ${s.level}`, WEAPON_INFO[s.id].text(levelOf(s.id, s.level)))] : [])),
    ...ITEMS.flatMap((i) => (run.stacks[i.id] ? [row('#c8d0dc', i.name, `P ${Number(run.stacks[i.id].toFixed(1))}`, i.more(run.stacks[i.id]) ? `${i.stat(run.stacks[i.id])}. ${i.more(run.stacks[i.id])}` : i.stat(run.stacks[i.id]))] : [])),
  ];
  if (!rows.length) return '';
  const odds = run.odds(heat).map((p, i) => `<span style="color:${RARITIES[i].color}">${RARITIES[i].name} ${(p * 100).toFixed(p < 0.1 ? 1 : 0)} %</span>`).join(' ');
  return `<div class="run-list">${rows.join('')}</div><div class="run-meta">LUCK ${(run.luck + run.mods.luck).toFixed(1)} &nbsp; THE BANK PAYS +${Math.round((run.payout() - 1) * 100)} %</div><div class="run-odds">${odds}</div>`;
}

