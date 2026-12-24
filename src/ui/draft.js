/**
 * Run bonus draft overlay and pause-list formatter: three flat dark-ink slips above the skill
 * lines with rarity-colored top and bottom rules (double for BLACKLINE), queued badge, and
 * owned-bonus HTML builder for the pause screen's RUN section.
 */

/**
 * @typedef {{ id: string, name: string, jp: string, color: string, weight?: number, slope?: number }} RarityInfo
 * @typedef {{ id: string, name: string, rarity: number, max?: number, text: (n: number) => string }} BonusInfo
 * @typedef {{ id: string, rarity: number, n?: number }} DraftCard
 * @typedef {{ cards: readonly DraftCard[], min?: number }} DraftOffer
 * @typedef {{
 *   bonuses: readonly BonusInfo[],
 *   rarities: readonly RarityInfo[],
 *   stacks?: Record<string, number>,
 *   rerolls?: number,
 *   keys?: { pick?: readonly string[], reroll?: string, skip?: string },
 *   skipYen?: number,
 *   calm?: boolean,
 * }} DraftInfo
 */

const ENTER_MS = 180;
const HIDE_MS = 120;
const CHOOSE_MS = 400;

/** @param {unknown} v */
function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** @param {number} yen */
function formatYen(yen) {
  return `¥${Math.round(Number(yen) || 0).toLocaleString('en-US')}`;
}

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function make(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export class DraftView {
  /** @param {HTMLElement} hudRoot */
  constructor(hudRoot) {
    this.el = make('div', 'draft-root');
    this.el.id = 'draft-hud';
    this.el.innerHTML =
      '<div class="draft-badge bow-b" style="display:none"></div>' +
      '<div class="draft-panel bow-b" style="display:none">' +
      '<div class="draft-head">PICK A BONUS</div>' +
      '<div class="draft-slips"></div>' +
      '<div class="draft-foot"><span class="draft-reroll"></span><span class="draft-skip"></span></div>' +
      '</div>';
    hudRoot.appendChild(this.el);

    this.badgeEl = /** @type {HTMLElement} */ (this.el.querySelector('.draft-badge'));
    this.panelEl = /** @type {HTMLElement} */ (this.el.querySelector('.draft-panel'));
    this.headEl = /** @type {HTMLElement} */ (this.el.querySelector('.draft-head'));
    this.slipsEl = /** @type {HTMLElement} */ (this.el.querySelector('.draft-slips'));
    this.rerollEl = /** @type {HTMLElement} */ (this.el.querySelector('.draft-reroll'));
    this.skipEl = /** @type {HTMLElement} */ (this.el.querySelector('.draft-skip'));

    /** @type {HTMLElement[]} */
    this.slipEls = [];
    this._focused = -1;
    this._open = false;
    /** @type {ReturnType<typeof setTimeout> | 0} */
    this._timer = 0;
  }

  /**
   * Shows a draft offer of up to three slips at once.
   * @param {DraftOffer | null} offer
   * @param {DraftInfo} info
   */
  show(offer, info) {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = 0;
    }
    const cards = offer?.cards || [];
    if (!cards.length) {
      this._open = false;
      this.panelEl.style.display = 'none';
      this.panelEl.classList.remove('in', 'closing', 'choosing');
      this.slipEls = [];
      this._focused = -1;
      return;
    }

    const bonuses = info?.bonuses || [];
    const rarities = info?.rarities || [];
    const stacks = info?.stacks || {};
    const rerolls = Math.max(0, Math.floor(Number(info?.rerolls) || 0));
    const pickKeys = info?.keys?.pick || ['1', '2', '3'];
    const rerollKey = info?.keys?.reroll ?? 'R';
    const skipKey = info?.keys?.skip ?? 'BACKSPACE';
    const skipYen = info?.skipYen ?? 5000;
    const byId = new Map(bonuses.map((b) => [b.id, b]));

    this.headEl.textContent = 'PICK A BONUS';
    this.rerollEl.textContent = `${rerollKey} REROLL (${rerolls})`;
    this.rerollEl.classList.toggle('dim', rerolls <= 0);
    this.skipEl.textContent = `${skipKey} SKIP  ${formatYen(skipYen)}`;

    this.slipsEl.innerHTML = '';
    this.slipEls = [];
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const bonus = byId.get(card.id);
      const rarityIdx = card.rarity ?? bonus?.rarity ?? 0;
      const rarity = rarities[rarityIdx] || { id: 'street', name: 'STREET', jp: '', color: '#c8d0dc' };
      const owned = Math.max(0, Math.floor(Number(stacks[card.id]) || 0));
      const nextN = Math.max(1, Math.floor(Number(card.n ?? owned + 1) || 1));
      const tag = owned > 0 || nextN > 1 ? `x ${nextN}` : 'NEW';
      const desc = bonus ? bonus.text(nextN) : '';
      const keyText = pickKeys[i] ?? String(i + 1);

      const slip = make('div', 'draft-slip');
      slip.dataset.index = String(i);
      slip.dataset.id = card.id;
      slip.dataset.rarity = rarity.id;
      slip.style.setProperty?.('--rarity', rarity.color);
      slip.style.borderTopColor = rarity.color;
      slip.style.borderBottomColor = rarity.color;

      const top = make('div', 'draft-slip-top');
      const keyEl = make('span', 'draft-key', keyText);
      const rarWrap = make('span', 'draft-rarity');
      rarWrap.style.color = rarity.color;
      const rarName = make('span', 'draft-rarity-name', rarity.name);
      const rarJp = make('span', 'draft-rarity-jp', rarity.jp);
      rarWrap.appendChild(rarName);
      if (rarity.jp) rarWrap.appendChild(rarJp);
      const tagEl = make('span', nextN > 1 || owned > 0 ? 'draft-tag stack' : 'draft-tag new', tag);
      top.appendChild(keyEl);
      top.appendChild(rarWrap);
      top.appendChild(tagEl);

      const nameEl = make('div', 'draft-name heavy', bonus ? bonus.name : card.id.toUpperCase());
      const textEl = make('div', 'draft-text', desc);

      slip.appendChild(top);
      slip.appendChild(nameEl);
      slip.appendChild(textEl);
      this.slipsEl.appendChild(slip);
      this.slipEls.push(slip);
    }

    this._focused = -1;
    this._open = true;
    this.panelEl.dataset.calm = info?.calm ? '1' : '0';
    this.panelEl.dataset.count = String(cards.length);
    this.panelEl.style.display = 'flex';
    this.panelEl.classList.remove('in', 'closing', 'choosing');
    void this.panelEl.offsetWidth;
    this.panelEl.classList.add('in');
    this._timer = setTimeout(() => {
      this._timer = 0;
    }, ENTER_MS);
  }

  /**
   * Marks one slip as focused for gamepad or arrow-key navigation (4 px rules).
   * Pass `-1` or `null` to clear focus.
   * @param {number | null} i
   */
  focus(i) {
    const idx = typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < this.slipEls.length ? i : -1;
    this._focused = idx;
    for (let j = 0; j < this.slipEls.length; j++) {
      const on = j === idx;
      this.slipEls[j].classList.toggle('focused', on);
      if (on) this.slipEls[j].dataset.focused = '1';
      else delete this.slipEls[j].dataset.focused;
    }
  }

  /**
   * Plays the pick animation: chosen slip jumps up 14 px and fades over 0.4 s, others drop out
   * in 0.12 s.
   * @param {number} i
   */
  choose(i) {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = 0;
    }
    if (!this._open || i < 0 || i >= this.slipEls.length) {
      this.hide();
      return;
    }
    this._open = false;
    this.panelEl.classList.remove('in', 'closing');
    this.panelEl.classList.add('choosing');
    for (let j = 0; j < this.slipEls.length; j++) {
      const slip = this.slipEls[j];
      slip.classList.remove('picked', 'dropped');
      slip.classList.add(j === i ? 'picked' : 'dropped');
    }
    this._timer = setTimeout(() => {
      this._timer = 0;
      this.panelEl.style.display = 'none';
      this.panelEl.classList.remove('choosing', 'in', 'closing');
      this._focused = -1;
    }, CHOOSE_MS);
  }

  /** Fades out the entire offer over 0.12 s. */
  hide() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = 0;
    }
    if (!this._open && this.panelEl.style.display === 'none') return;
    this._open = false;
    this.panelEl.classList.remove('in', 'choosing');
    this.panelEl.classList.add('closing');
    this._timer = setTimeout(() => {
      this._timer = 0;
      this.panelEl.style.display = 'none';
      this.panelEl.classList.remove('closing', 'in', 'choosing');
      this._focused = -1;
    }, HIDE_MS);
  }

  /**
   * Shows or clears the slowly breathing badge over the skill lines.
   * @param {number} waiting
   * @param {string} [key]
   */
  badge(waiting, key = 'U') {
    const count = Math.max(0, Math.floor(Number(waiting) || 0));
    if (count <= 0) {
      this.badgeEl.textContent = '';
      this.badgeEl.style.display = 'none';
      this.badgeEl.classList.remove('on');
      delete this.badgeEl.dataset.waiting;
      return;
    }
    const labelKey = key ? String(key) : 'U';
    this.badgeEl.textContent = `BONUS READY${count > 1 ? ` x${count}` : ''}  ${labelKey}`;
    this.badgeEl.dataset.waiting = String(count);
    this.badgeEl.style.display = 'block';
    this.badgeEl.classList.add('on');
  }

  /**
   * Formats the owned bonuses list for the pause screen's RUN section.
   * Returns an empty string when the player owns none.
   * @param {Record<string, number> | null | undefined} stacks
   * @param {readonly BonusInfo[]} bonuses
   * @param {readonly RarityInfo[]} rarities
   * @returns {string}
   */
  owned(stacks, bonuses, rarities) {
    if (!stacks || !bonuses?.length) return '';
    /** @type {string[]} */
    const rows = [];
    for (const bonus of bonuses) {
      const n = Math.floor(Number(stacks[bonus.id]) || 0);
      if (n <= 0) continue;
      const rarity = rarities?.[bonus.rarity] || { color: '#c8d0dc' };
      const text = typeof bonus.text === 'function' ? bonus.text(n) : '';
      rows.push(
        `<div class="run-item">` +
          `<div class="run-item-top">` +
            `<span class="run-item-name" style="color:${esc(rarity.color)}">${esc(bonus.name)}</span>` +
            `<span class="run-item-count">x ${n}</span>` +
          `</div>` +
          `<div class="run-item-text">${esc(text)}</div>` +
        `</div>`
      );
    }
    if (!rows.length) return '';
    return `<div class="run-list">${rows.join('')}</div>`;
  }

  /** Removes timers and the root element. */
  dispose() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = 0;
    }
    this.el.remove();
  }
}
