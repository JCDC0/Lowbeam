/** What the player owns, over the map: a small sprite a powerup with a bar for its power, that flashes and jumps when the powerup works (P32-1). */

import { spriteHtml } from './sprites.js';

/** How full the bar is: half at a power of 8, like most of what the powerups do. @param {number} power */
export const powerBar = (power) => power / (power + 8);

export class PowersHud {
  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'powers bow-l';
    parent.appendChild(this.el);
    this.key = '';
    /** @type {{ id: string, el: HTMLElement, at: number | undefined }[]} */
    this.cells = [];
  }

  /** @param {Record<string, number> | null} stacks the power owned of each @param {Record<string, number>} [procs] when each worked last, in the Drive's time */
  update(stacks, procs = {}) {
    const own = Object.entries(stacks ?? {}).filter(([, power]) => power > 0);
    const key = own.join();
    if (key !== this.key) {
      this.key = key;
      // Three rows at most, or it would reach the race's panel.
      this.el.classList.toggle('many', own.length > 10);
      this.el.innerHTML = own.map(([id, power]) => `<div class="power">${spriteHtml(id)}<b style="width:${(powerBar(power) * 100).toFixed(0)}%"></b></div>`).join('');
      this.cells = own.map(([id], i) => ({ id, el: /** @type {HTMLElement} */ (this.el.children[i]), at: procs[id] }));
    }
    for (const c of this.cells) {
      // The afterburner works ten times a second: one jump at a time.
      const at = procs[c.id];
      // A new drive has forgotten all of them.
      if (at === undefined) c.at = at;
      if (at === c.at || at - /** @type {number} */ (c.at) < 0.9) continue;
      c.at = at;
      c.el.animate(
        [
          { transform: 'translateY(0) scale(1)', filter: 'brightness(1)', opacity: 1 },
          { transform: 'translateY(-34%) scale(1.5)', filter: 'brightness(2.6)', opacity: 1, offset: 0.16 },
          { transform: 'translateY(0) scale(1.28)', filter: 'brightness(1.5)', opacity: 1, offset: 0.4 },
          { transform: 'translateY(0) scale(1.28)', filter: 'brightness(1.25)', opacity: 1, offset: 0.75 },
          { transform: 'translateY(0) scale(1)', filter: 'brightness(1)', opacity: 1 },
        ],
        { duration: 900, easing: 'ease-out' },
      );
    }
  }
}
