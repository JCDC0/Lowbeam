/**
 * Driving HUD: area name, money, the interaction prompt, the minimap and the slot the
 * gauge cluster draws into. DOM text only changes when its value does.
 */

import { AREA_JP } from '../world/layout.js';

export class Hud {
  /** @param {HTMLElement} ui */
  constructor(ui) {
    this.el = document.createElement('section');
    this.el.id = 'hud';
    this.el.className = 'screen';
    this.el.innerHTML = `
      <div class="area display bow-tl"></div>
      <div class="money display bow-tr"></div>
      <div class="atrisk display bow-tr"></div>
      <div class="prompt display bow-b"></div>
      <div class="duel bow-t">
        <div class="duelrow"><span class="duelname duelplayer">YOU</span><span class="duelbar duelplayergauge"><i></i></span></div>
        <div class="duelcount display"></div>
        <div class="duelrow"><span class="duelname duelrival"></span><span class="duelbar duelrivalgauge"><i></i></span></div>
        <div class="duelend display"></div>
      </div>
      <div class="race bow-l">
        <div class="racepos"><b></b><span></span></div>
        <div class="raceleft"></div>
        <div class="racegap"></div>
        <div class="raceoff"></div>
        <div class="raceend"></div>
      </div>
      <div class="rally bow-t">
        <div class="rallytime display"></div>
        <div class="rallysplit display"></div>
        <div class="rallycount display"></div>
        <div class="rallynotes"><span class="rallynote first"></span><span class="rallynote second"></span></div>
        <div class="rallyoff display"></div>
        <div class="rallyend display"></div>
      </div>
      <div class="mapslot bow-bl"></div>
      <div class="cluster bow-br"></div>`;
    ui.appendChild(this.el);
    const q = (s) => /** @type {HTMLElement} */ (this.el.querySelector(s));
    this.areaEl = q('.area');
    this.moneyEl = q('.money');
    this.atRiskEl = q('.atrisk');
    this.promptEl = q('.prompt');
    this.duelEl = q('.duel');
    this.duelRivalNameEl = q('.duelrival');
    this.duelPlayerBarEl = q('.duelplayergauge i');
    this.duelRivalBarEl = q('.duelrivalgauge i');
    this.duelCountEl = q('.duelcount');
    this.duelEndEl = q('.duelend');
    this.raceEl = q('.race');
    this.raceEls = { place: q('.racepos b'), total: q('.racepos span'), left: q('.raceleft'), gap: q('.racegap'), off: q('.raceoff'), end: q('.raceend') };
    this.rallyEl = q('.rally');
    this.rallyTimeEl = q('.rallytime');
    this.rallySplitEl = q('.rallysplit');
    this.rallyCountEl = q('.rallycount');
    this.rallyNoteEls = [q('.rallynote.first'), q('.rallynote.second')];
    this.rallyOffEl = q('.rallyoff');
    this.rallyEndEl = q('.rallyend');
    this.mapSlot = q('.mapslot');
    this.clusterSlot = q('.cluster');
    /** @type {Record<string, string>} */
    this.last = {};
    this.cockpit = false;
    this.heightScale = typeof window !== 'undefined' ? (window.innerHeight || 720) / 720 : 1;
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        this.heightScale = (window.innerHeight || 720) / 720;
      });
    }
    this._lastMove = {
      cluster: { x: 0, y: 0, roll: 0, scale: 1, written: false },
      map: { x: 0, y: 0, roll: 0, scale: 1, written: false },
      rest: { x: 0, y: 0, roll: 0, scale: 1, written: false },
    };
  }

  /**
   * Writes the `--move` transform variable on the cluster, the map slot and the rest (shared on
   * `#hud` and its parent `#ui` so pursuit, route, banner and toast follow without queries),
   * skipping updates smaller than 0.05 px and never reading layout.
   * @param {import('./hud-motion.js').HudMotion | null} m
   */
  motion(m) {
    const s = this.heightScale;
    const parts = /** @type {const} */ ([
      ['cluster', [this.clusterSlot]],
      ['map', [this.mapSlot]],
      ['rest', this.el.parentElement ? [this.el, this.el.parentElement] : [this.el]],
    ]);
    for (const [name, nodes] of parts) {
      const v = m ? m.get(name) : { x: 0, y: 0, roll: 0, scale: 1 };
      const x = v.x * s;
      const y = v.y * s;
      const roll = v.roll;
      const scale = v.scale;
      const prev = this._lastMove[name];
      const zero = x === 0 && y === 0 && roll === 0 && scale === 1;
      const changed = !prev.written ||
        (zero && (prev.x !== 0 || prev.y !== 0 || prev.roll !== 0 || prev.scale !== 1)) ||
        Math.abs(x - prev.x) >= 0.05 ||
        Math.abs(y - prev.y) >= 0.05 ||
        Math.abs(roll - prev.roll) >= 0.05 ||
        Math.abs(scale - prev.scale) >= 0.002;
      if (!changed) continue;
      prev.x = x;
      prev.y = y;
      prev.roll = roll;
      prev.scale = scale;
      prev.written = true;
      const val = zero ? 'translateZ(0)' : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${roll.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      for (const node of nodes) node.style.setProperty('--move', val);
    }
  }

  /** @param {boolean} on */
  show(on) {
    this.el.classList.toggle('on', on);
  }

  /** @param {HTMLElement} el @param {string} key @param {string} text */
  text(el, key, text) {
    if (this.last[key] === text) return;
    this.last[key] = text;
    el.textContent = text;
  }

  /** @param {string} name */
  area(name) {
    if (this.last.area === name) return;
    this.last.area = name;
    const jp = AREA_JP[name];
    if (jp) {
      this.areaEl.innerHTML = `<span class="area-main">${name}</span><span class="area-jp">${jp}</span>`;
    } else {
      this.areaEl.textContent = name;
    }
    this.areaEl.classList.remove('fade');
    void this.areaEl.offsetWidth;
    this.areaEl.classList.add('fade');
  }

  /** @param {number} yen */
  money(yen) {
    this.text(this.moneyEl, 'money', `¥ ${Math.round(yen).toLocaleString('en-US')}`);
  }

  /** The bounty not banked yet, and what the next escape is multiplied by; blank with none. @param {number} yen @param {number} multiplier */
  atRisk(yen, multiplier) {
    this.text(this.atRiskEl, 'atRisk', yen ? `AT RISK ¥ ${yen.toLocaleString('en-US')}, NEXT x${multiplier}` : '');
  }

  /**
   * @param {string} text empty to hide
   * @param {boolean} [cockpit] true while the camera is in the cockpit, where the prompt
   *   moves up out of the way of the dash and steering wheel
   */
  prompt(text, cockpit) {
    this.text(this.promptEl, 'prompt', text);
    this.promptEl.style.display = text ? 'block' : 'none';
    if (this.cockpit !== !!cockpit) {
      this.cockpit = !!cockpit;
      this.promptEl.classList.toggle('cockpit', this.cockpit);
      this.promptEl.classList.toggle('bow-t', this.cockpit);
      this.promptEl.classList.toggle('bow-b', !this.cockpit);
    }
  }

  /**
   * The duel readout: two gauge bars, the countdown digits and the result line.
   * @param {{ rival: string, player: number, rivalGauge: number, count: number, end: string } | null} duel
   */
  duelPanel(duel) {
    this.duelEl.style.display = duel ? 'block' : 'none';
    if (!duel) return;
    this.text(this.duelRivalNameEl, 'duelrival', duel.rival);
    this.duelPlayerBarEl.style.width = `${Math.max(0, Math.min(1, duel.player)) * 100}%`;
    this.duelRivalBarEl.style.width = `${Math.max(0, Math.min(1, duel.rivalGauge)) * 100}%`;
    this.text(this.duelCountEl, 'duelcount', duel.count > 0 ? String(duel.count) : '');
    this.text(this.duelEndEl, 'duelend', duel.end);
  }

  /**
   * The street race the player is in: place, meters to go, the gap, a warning off the route, or how it ended.
   * @param {{ place: string, total: string, left: string, gap: string, off: string, end: string } | null} race
   */
  racePanel(race) {
    this.raceEl.style.display = race ? 'block' : 'none';
    if (!race) return;
    for (const k of /** @type {('place' | 'total' | 'left' | 'gap' | 'off' | 'end')[]} */ (Object.keys(this.raceEls))) this.text(this.raceEls[k], `race${k}`, race[k]);
  }

  /**
   * The rally readout: the running time, the last split, the next two pace notes and the
   * result card. It sits at the top of the screen so it stays clear of the gauges in the
   * cockpit view, like the duel panel and the prompt.
   * @param {{ time: string, split: { delta: number, ahead: boolean } | null,
   *           notes: { text: string }[], count: number, end: string, off?: number } | null} rally
   */
  rallyPanel(rally) {
    this.rallyEl.style.display = rally ? 'block' : 'none';
    if (!rally) return;
    this.text(this.rallyTimeEl, 'rallytime', rally.time);
    this.text(this.rallyCountEl, 'rallycount', rally.count > 0 ? String(rally.count) : '');
    this.text(this.rallyEndEl, 'rallyend', rally.end);
    this.text(this.rallyOffEl, 'rallyoff', rally.off ? `OFF COURSE  ${rally.off}` : '');
    if (rally.split) {
      const sign = rally.split.ahead ? '-' : '+';
      this.text(this.rallySplitEl, 'rallysplit', `${sign}${Math.abs(rally.split.delta).toFixed(2)}`);
      this.rallySplitEl.classList.toggle('ahead', rally.split.ahead);
      this.rallySplitEl.classList.toggle('behind', !rally.split.ahead);
    } else {
      this.text(this.rallySplitEl, 'rallysplit', '');
    }
    for (let i = 0; i < this.rallyNoteEls.length; i++) {
      this.text(this.rallyNoteEls[i], `rallynote${i}`, rally.notes[i] ? rally.notes[i].text : '');
    }
  }
}
