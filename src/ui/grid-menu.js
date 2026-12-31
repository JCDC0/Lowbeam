/**
 * The menu of a grid start: four events side by side, each with its field, length, first prize, heat and the best so far. The world stands still behind it.
 */

import { audio } from '../audio/audio.js';
import { store } from '../core/store.js';
import { heatColor } from '../police/heat.js';
import { GRID, gridPrize } from '../race/grid.js';
import { hints } from './keycap.js';
import { menuHead, screen } from './menus.js';

const meters = (/** @type {import('../race/grid.js').GridEvent} */ e) => e.length[0] + (e.length[1] - e.length[0]) * 0.6;
const yen = (/** @type {number} */ v) => `¥${v.toLocaleString('en-US')}`;
const clock = (/** @type {number} */ t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** @param {HTMLElement} ui */
export function gridMenu(ui) {
  const s = screen(ui, 'gridmenu', '<div class="gm-shade"></div><div class="gm-body"></div>');
  const body = /** @type {HTMLElement} */ (s.el.querySelector('.gm-body'));
  /** @type {import('../race/grid.js').GridStart | null} */
  let start = null;
  let at = 0;
  let clicked = false;
  const render = () => {
    if (!start) return;
    const best = store.get('gridBest', {});
    body.innerHTML = `${menuHead('RACE EVENTS', start.name)}<div class="gm-cards">${GRID.events.map((e, i) => {
      const b = best[`${start?.id}:${e.id}`];
      const flames = Array.from({ length: e.heat[1] }, (_, h) => `<i style="background:${heatColor(h + 1)};opacity:${h < e.heat[0] ? 1 : 0.42}"></i>`).join('');
      return `<button class="gm-card${i === at ? ' on' : ''}" data-i="${i}">
        <b>${e.name}</b>
        <span class="gm-cars">${'<i></i>'.repeat(e.cars)}</span>
        <em>${(meters(e) / 1000).toFixed(1)} KM</em>
        <strong>${yen(gridPrize(e, 1, meters(e)))}</strong>
        <span class="gm-heat">HEAT ${e.heat[0]} TO ${e.heat[1]}<u>${flames}</u></span>
        <small>${b ? `BEST  ${b.place}${['ST', 'ND', 'RD'][b.place - 1] ?? 'TH'}   ${clock(b.time)}` : 'NOT RACED YET'}</small>
      </button>`;
    }).join('')}</div><div class="gm-foot">${hints([['menuLeft menuRight', 'CHOOSE'], ['confirm', 'START'], ['back', 'BACK']])}</div>`;
  };
  body.addEventListener('click', (e) => {
    const card = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('.gm-card'));
    if (!card) return;
    const i = Number(card.dataset.i);
    clicked = i === at;
    if (i !== at) audio.ui('move');
    at = i;
    render();
  });
  return {
    ...s,
    /** @param {import('../race/grid.js').GridStart} where */
    open(where) {
      start = where;
      clicked = false;
      render();
      s.show(true);
      audio.ui('select');
    },
    /** @param {import('../core/input.js').Input} input @returns {import('../race/grid.js').GridEvent | 'closed' | null} the event that was chosen */
    update(input) {
      if (input.pressed('back') || input.pressed('pause')) {
        audio.ui('back');
        return 'closed';
      }
      const step = (input.pressed('right') ? 1 : 0) - (input.pressed('left') ? 1 : 0);
      if (step) {
        at = (at + step + GRID.events.length) % GRID.events.length;
        audio.ui('move');
        render();
      }
      if (!input.pressed('confirm') && !clicked) return null;
      clicked = false;
      audio.ui('select');
      return GRID.events[at];
    },
  };
}
