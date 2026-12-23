/**
 * Full-screen Blacklist ladder page, styled after the garage card and tactical menus.
 * Shows rank 1 at the top down to rank 8, hiding rivals above the next challenger as `? ? ?`
 * and crossing beaten entries with a thin red line. Supports up, down, Esc, mouse and gamepad.
 */

import { audio } from '../audio/audio.js';
import {
  BLACKLIST,
  blacklistTotals,
  lacks,
  nextRival,
  ready,
  savedBlacklist,
} from '../race/blacklist.js';
import { screen } from './menus.js';

const ORDERED = [...BLACKLIST].sort((a, b) => a.rank - b.rank);

/**
 * Pure row view builder for the Blacklist page, ordered from rank 1 to rank 8.
 * @param {import('../race/blacklist.js').BlacklistState} state
 * @param {import('../race/blacklist.js').BlacklistTotals} totals
 */
export function blacklistRows(state, totals) {
  const beaten = new Set(state.beaten);
  const next = nextRival(state);
  return ORDERED.map((r) => {
    const isBeaten = beaten.has(r.id);
    const isNext = !!next && next.id === r.id;
    const isLocked = !isBeaten && !isNext;
    const isReady = isNext && ready(r, totals);
    const status = isBeaten
      ? 'BEATEN'
      : isNext
        ? (isReady ? `WAITING ON ${r.place}` : lacks(r, totals))
        : '';
    return {
      id: r.id,
      rank: r.rank,
      name: isLocked ? '? ? ?' : r.name,
      jp: isLocked ? '' : r.jp,
      sub: isLocked ? '' : `${r.car} // ${r.place}`,
      status,
      tone: isBeaten ? 'beaten' : isNext ? 'next' : 'locked',
      beaten: isBeaten,
      next: isNext,
      locked: isLocked,
      ready: isReady,
    };
  });
}

/**
 * Creates the full-screen Blacklist page attached to `ui`.
 * @param {HTMLElement} ui
 */
export function blacklistScreen(ui) {
  const s = screen(
    ui,
    'blacklist',
    `<div class="ac-frame bl-frame">
      <div class="ac-header bl-header">
        <div class="bl-head-left">
          <div class="ac-tag">// KUROSHIO COAST // MOST WANTED LADDER</div>
          <div class="ac-title">BLACKLIST</div>
        </div>
        <div class="bl-totals">
          <span class="bl-stat" id="bl-beaten">0 / 8 BEATEN</span>
          <span class="bl-stat" id="bl-wins">0 WINS</span>
          <span class="bl-stat" id="bl-bounty">¥0 BOUNTY</span>
          <span class="ac-pill click" data-act="back">BACK</span>
        </div>
        <div class="ac-line bl-line"></div>
      </div>
      <div class="bl-list">
        ${ORDERED.map((r, i) => `
          <div class="bl-row click" data-idx="${i}" data-rank="${r.rank}">
            <div class="bl-rank heavy">${r.rank}</div>
            <div class="bl-info">
              <div class="bl-name-line">
                <span class="bl-name heavy"></span>
                <span class="bl-jp"></span>
              </div>
              <div class="bl-sub"></div>
            </div>
            <div class="bl-status"></div>
          </div>
        `).join('')}
      </div>
      <div class="hints">
        <b>W / S</b> ROW <b>ESC / CLICK BACK</b> RETURN
      </div>
    </div>`
  );

  const rowEls = /** @type {HTMLElement[]} */ ([...s.el.querySelectorAll('.bl-row')]);
  const beatenEl = /** @type {HTMLElement} */ (s.el.querySelector('#bl-beaten'));
  const winsEl = /** @type {HTMLElement} */ (s.el.querySelector('#bl-wins'));
  const bountyEl = /** @type {HTMLElement} */ (s.el.querySelector('#bl-bounty'));
  let sel = ORDERED.length - 1;
  let clickedBack = false;

  const mark = () => rowEls.forEach((el, i) => el.classList.toggle('sel', i === sel));

  function sync(pickNext = false) {
    const state = savedBlacklist();
    const totals = blacklistTotals();
    const rows = blacklistRows(state, totals);
    beatenEl.textContent = `${state.beaten.length} / ${BLACKLIST.length} BEATEN`;
    winsEl.textContent = `${totals.wins} ${totals.wins === 1 ? 'WIN' : 'WINS'}`;
    bountyEl.textContent = `¥${Math.round(totals.bounty).toLocaleString('en-US')} BOUNTY`;
    rows.forEach((row, i) => {
      const el = rowEls[i];
      el.classList.toggle('beaten', row.beaten);
      el.classList.toggle('next', row.next);
      el.classList.toggle('locked', row.locked);
      el.classList.toggle('ready', row.ready);
      const nameEl = /** @type {HTMLElement} */ (el.querySelector('.bl-name'));
      const jpEl = /** @type {HTMLElement} */ (el.querySelector('.bl-jp'));
      const subEl = /** @type {HTMLElement} */ (el.querySelector('.bl-sub'));
      const statusEl = /** @type {HTMLElement} */ (el.querySelector('.bl-status'));
      nameEl.textContent = row.name;
      jpEl.textContent = row.jp;
      subEl.textContent = row.sub;
      statusEl.textContent = row.status;
    });
    if (pickNext) {
      const nextIdx = rows.findIndex((r) => r.next);
      sel = nextIdx >= 0 ? nextIdx : 0;
    }
    mark();
  }

  s.el.addEventListener('click', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    if (target.closest('[data-act="back"]')) {
      clickedBack = true;
      return;
    }
    const row = target.closest('.bl-row');
    if (row) {
      const idx = Number(/** @type {HTMLElement} */ (row).dataset.idx);
      if (Number.isInteger(idx) && idx >= 0 && idx < rowEls.length && idx !== sel) {
        sel = idx;
        audio.ui('move');
        mark();
      }
    }
  });

  s.el.addEventListener('mouseover', (e) => {
    const row = /** @type {HTMLElement} */ (e.target).closest('.bl-row');
    if (!row) return;
    const idx = Number(/** @type {HTMLElement} */ (row).dataset.idx);
    if (Number.isInteger(idx) && idx >= 0 && idx < rowEls.length && idx !== sel) {
      sel = idx;
      mark();
    }
  });

  sync(true);
  return {
    ...s,
    refresh() {
      sync(false);
    },
    /** @param {boolean} on */
    show(on) {
      clickedBack = false;
      if (on) sync(true);
      s.show(on);
    },
    /**
     * @param {import('../core/input.js').Input} input
     * @returns {'back' | null}
     */
    update(input) {
      if (clickedBack) {
        clickedBack = false;
        audio.ui('back');
        return 'back';
      }
      if (input.pressed('back')) {
        audio.ui('back');
        return 'back';
      }
      if (input.pressed('up')) {
        sel = (sel + rowEls.length - 1) % rowEls.length;
        audio.ui('move');
        mark();
      }
      if (input.pressed('down')) {
        sel = (sel + 1) % rowEls.length;
        audio.ui('move');
        mark();
      }
      return null;
    },
  };
}
