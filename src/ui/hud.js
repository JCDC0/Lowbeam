/**
 * Driving HUD: area name, money, the interaction prompt, the minimap and the slot the
 * gauge cluster draws into. DOM text only changes when its value does.
 */

import { clamp } from '../core/mathx.js';
import { AREA_JP } from '../world/layout.js';

/**
 * Pure car status readout for the speedometer's hull arc, tire icon and engine text.
 * @param {{ hull?: number, tires?: readonly ('ok' | 'flat' | 'gone')[], engine?: 'on' | 'off' | 'dead', poison?: number, smoke?: number, tired?: boolean } | null | undefined} state
 */
export function statusView(state) {
  const hull = clamp(state?.hull ?? 1, 0, 1);
  const rawTires = state?.tires || [];
  /** @type {('ok' | 'flat' | 'gone')[]} */
  const tires = [0, 1, 2, 3].map((i) => {
    const t = rawTires[i];
    return t === 'flat' || t === 'gone' ? t : 'ok';
  });
  const engine = state?.engine === 'off' || state?.engine === 'dead' ? state.engine : 'on';
  const poison = clamp(state?.poison ?? 0, 0, 1);
  const showHull = hull < 0.98;
  const hullColor = hull > 0.6 ? '#ffffff' : hull >= 0.3 ? '#ffb43c' : '#ff3b2f';
  const hullBlink = showHull && hull < 0.3;
  const hullPctText = `${Math.round(hull * 100)}%`;
  const showTires = tires.some((t) => t !== 'ok');
  const engineText = engine === 'off' ? 'ENGINE OFF' : engine === 'dead' ? 'ENGINE DEAD' : poison > 0.02 ? ((state?.smoke ?? 0) > 0.01 ? `BURNS OIL +${Math.round((state?.smoke ?? 0) * 100)}%` : `OIL POISON ${Math.round(poison * 100)}%`) : state?.tired ? 'ENGINE TIRED' : '';
  const engineColor = engine === 'off' ? '#389bff' : engine === 'dead' ? '#ff3b2f' : poison > 0.02 ? ((state?.smoke ?? 0) > 0.01 ? '#ff8a1e' : POISON_COLOR) : state?.tired ? '#ffb43c' : '';
  return {
    hull,
    poison,
    burning: poison > 0.02 && (state?.smoke ?? 0) > 0.01,
    showHull,
    hullColor,
    hullBlink,
    hullPctText,
    tires,
    showTires,
    engine,
    engineText,
    engineColor,
  };
}

const HULL_ARC_D = 'M 172 396 A 106 106 0 0 1 172 184';
/** A band of its own left of the hull's arc, off the dial's marks, with a drop of oil on top. */
const POISON_ARC_D = 'M 89 374 A 118 118 0 0 1 61 250';
const DROP_D = 'M 0 -11 C 5 -4 7 0 7 4 A 7 7 0 0 1 -7 4 C -7 0 -5 -4 0 -11 Z';
const POISON_COLOR = '#b4d334';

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
      <div class="gain display bow-tr"></div>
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
      <div class="job bow-l">
        <div class="jobname heavy"></div>
        <div class="jobto"></div>
        <div class="jobbar"><span></span><i></i></div>
        <div class="jobrule"></div>
        <div class="jobpay"></div>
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
    this.gainEl = q('.gain');
    this.gained = 0;
    this.gainedAt = 0;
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
    this.jobEl = q('.job');
    this.jobEls = { name: q('.jobname'), to: q('.jobto'), bar: q('.jobbar span'), rule: q('.jobrule'), pay: q('.jobpay') };
    this.jobBarEl = q('.jobbar');
    this.jobFillEl = q('.jobbar i');
    this.rallyEl = q('.rally');
    this.rallyTimeEl = q('.rallytime');
    this.rallySplitEl = q('.rallysplit');
    this.rallyCountEl = q('.rallycount');
    this.rallyNoteEls = [q('.rallynote.first'), q('.rallynote.second')];
    this.rallyOffEl = q('.rallyoff');
    this.rallyEndEl = q('.rallyend');
    this.mapSlot = q('.mapslot');
    this.clusterSlot = q('.cluster');
    this._mountStatus();
    /** @type {Record<string, string>} */
    this.last = {};
    this.cockpit = false;
    this.inShot = false;
    /** @type {HTMLElement | null} */
    this.skillsEl = null;
    this.heightScale = typeof window !== 'undefined' ? (window.innerHeight || 720) / 720 : 1;
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        this.heightScale = (window.innerHeight || 720) / 720;
      });
    }
    this._lastMove = {
      cluster: { x: 0, y: 0, roll: 0, scale: 1, written: false },
      map: { x: 0, y: 0, roll: 0, scale: 1, written: false },
      skills: { x: 0, y: 0, roll: 0, scale: 1, written: false },
      rest: { x: 0, y: 0, roll: 0, scale: 1, written: false },
    };
  }

  /** The film bars of a takedown shot, everything else out of the picture. @param {boolean} on */
  shot(on) {
    if (on === this.inShot) return;
    this.inShot = on;
    this.el.parentElement?.classList.toggle('shot', on);
  }

  /**
   * Writes the `--move` transform variable on the cluster, the map slot, the skill bar and the rest (shared on
   * `#hud` and its parent `#ui` so pursuit, route, banner and toast follow without queries),
   * skipping updates smaller than 0.05 px and never reading layout.
   * @param {import('./hud-motion.js').HudMotion | null} m
   */
  motion(m) {
    // The skill bar mounts itself into the HUD after this is built.
    this.skillsEl ??= /** @type {HTMLElement | null} */ (this.el.querySelector?.('.wh-cluster') ?? null);
    const s = this.heightScale;
    const parts = /** @type {const} */ ([
      ['cluster', [this.clusterSlot]],
      ['map', [this.mapSlot]],
      ['skills', this.skillsEl ? [this.skillsEl] : []],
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

  /** Mounts the car status SVG over the speedometer cluster (aligned to MAIN 172,290,100 in 300x400). */
  _mountStatus() {
    const svg = document.createElement('div');
    svg.className = 'hud-status';
    svg.innerHTML = `
      <svg viewBox="0 0 300 400" aria-hidden="true">
        <path class="hs-track" d="${HULL_ARC_D}" />
        <path class="hs-fill" d="${HULL_ARC_D}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="0" />
        <g class="hs-oil">
          <path class="hs-oil-track" d="${POISON_ARC_D}" />
          <path class="hs-poison" d="${POISON_ARC_D}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" />
          <g transform="translate(64, 236)"><path class="hs-drop" d="${DROP_D}" /><path class="hs-shine" d="M -3.4 4 A 3.6 3.6 0 0 0 -0.6 7.4" /></g>
        </g>
        <text class="hs-pct heavy" x="126" y="399" text-anchor="end" dominant-baseline="middle" font-size="12"></text>
        <g class="hs-tires" transform="translate(46, 372) scale(1.5)">
          <rect class="hs-tire" data-tire="0" x="0" y="0" width="4" height="8" rx="0.8" />
          <rect class="hs-tire" data-tire="1" x="10" y="0" width="4" height="8" rx="0.8" />
          <rect class="hs-tire" data-tire="2" x="0" y="12" width="4" height="8" rx="0.8" />
          <rect class="hs-tire" data-tire="3" x="10" y="12" width="4" height="8" rx="0.8" />
        </g>
        <text class="hs-engine heavy" x="134" y="409" text-anchor="start" dominant-baseline="middle" font-size="10"></text>
      </svg>`;
    this.clusterSlot.appendChild(svg);
    this.statusEl = svg;
    this.statusTrackEl = /** @type {SVGPathElement | null} */ (svg.querySelector('.hs-track'));
    this.statusFillEl = /** @type {SVGPathElement | null} */ (svg.querySelector('.hs-fill'));
    this.statusOilEl = svg.querySelector('.hs-oil');
    this.statusPoisonEl = /** @type {SVGPathElement | null} */ (svg.querySelector('.hs-poison'));
    this.statusPctEl = /** @type {SVGTextElement | null} */ (svg.querySelector('.hs-pct'));
    this.statusTiresEl = /** @type {SVGGElement | null} */ (svg.querySelector('.hs-tires'));
    this.statusTireEls = svg.querySelectorAll ? Array.from(svg.querySelectorAll('.hs-tire')).map((n) => /** @type {SVGRectElement} */ (n)) : [];
    this.statusEngineEl = /** @type {SVGTextElement | null} */ (svg.querySelector('.hs-engine'));
    /** @type {Record<string, string>} */
    this._lastStatus = {};
    this.status(null);
  }

  /**
   * Updates the car's hull arc, flat/gone tire diagram and engine status beside/inside the dial.
   * @param {{ hull?: number, tires?: readonly ('ok' | 'flat' | 'gone')[], engine?: 'on' | 'off' | 'dead', poison?: number, smoke?: number, tired?: boolean } | null} state
   */
  status(state) {
    const v = statusView(state);
    const cache = (k, val, fn) => {
      if (this._lastStatus[k] === val) return;
      this._lastStatus[k] = val;
      fn();
    };
    const showHullStr = v.showHull ? '1' : '0';
    const offsetStr = (1 - v.hull).toFixed(3);
    const blinkStr = v.hullBlink ? '1' : '0';
    cache('showHull', showHullStr, () => {
      if (this.statusTrackEl) this.statusTrackEl.style.display = v.showHull ? '' : 'none';
      if (this.statusFillEl) this.statusFillEl.style.display = v.showHull ? '' : 'none';
      if (this.statusPctEl) this.statusPctEl.style.display = v.showHull ? '' : 'none';
    });
    cache('hullOffset', offsetStr, () => {
      this.statusFillEl?.setAttribute('stroke-dashoffset', offsetStr);
    });
    const poisonStr = (1 - v.poison).toFixed(2);
    cache('poison', poisonStr, () => {
      this.statusPoisonEl?.setAttribute('stroke-dashoffset', poisonStr);
      this.statusOilEl?.classList?.toggle?.('on', v.poison > 0.02);
      this.statusOilEl?.classList?.toggle?.('bad', v.poison > 0.55);
    });
    cache('burning', v.burning ? '1' : '0', () => {
      this.statusOilEl?.classList?.toggle?.('burning', v.burning);
    });
    cache('hullColor', v.hullColor, () => {
      if (this.statusFillEl) this.statusFillEl.style.stroke = v.hullColor;
      if (this.statusPctEl) this.statusPctEl.style.fill = v.hullColor;
    });
    cache('hullBlink', blinkStr, () => {
      this.statusFillEl?.classList?.toggle?.('blink', v.hullBlink);
    });
    cache('hullPct', v.hullPctText, () => {
      if (this.statusPctEl) this.statusPctEl.textContent = v.hullPctText;
    });
    cache('showTires', v.showTires ? '1' : '0', () => {
      if (this.statusTiresEl) this.statusTiresEl.style.display = v.showTires ? '' : 'none';
    });
    for (let i = 0; i < 4; i++) {
      const t = v.tires[i];
      cache(`tire${i}`, t, () => {
        const rect = this.statusTireEls[i];
        if (!rect) return;
        rect.dataset.state = t;
      });
    }
    cache('engineText', v.engineText, () => {
      if (this.statusEngineEl) {
        this.statusEngineEl.textContent = v.engineText;
        this.statusEngineEl.style.display = v.engineText ? '' : 'none';
      }
    });
    cache('engineColor', v.engineColor, () => {
      if (this.statusEngineEl && v.engineColor) this.statusEngineEl.style.fill = v.engineColor;
    });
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

  /** Money picked up off the road: what comes within a second and a half is added up. @param {number} yen */
  gain(yen) {
    const now = performance.now();
    this.gained = now - this.gainedAt < 1500 ? this.gained + yen : yen;
    this.gainedAt = now;
    this.gainEl.textContent = `+¥${this.gained.toLocaleString('en-US')}`;
    this.gainEl.classList.remove('pop');
    void this.gainEl.offsetWidth;
    this.gainEl.classList.add('pop');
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
   * The courier job the player has, or the one offered where they stand (`left` null): what it is, where to, what is left of it and the pay.
   * @param {{ name: string, to: string, rule: string, bar: string, left: number | null, pay: string, way: string } | null} job
   */
  jobPanel(job) {
    this.jobEl.style.display = job ? 'block' : 'none';
    if (!job) return;
    this.text(this.jobEls.name, 'jobname', job.name);
    this.text(this.jobEls.to, 'jobto', job.to);
    this.text(this.jobEls.rule, 'jobrule', job.rule);
    this.text(this.jobEls.pay, 'jobpay', job.way ? `${job.way}   ${job.pay}` : job.pay);
    this.jobBarEl.style.display = job.left === null ? 'none' : '';
    if (job.left === null) return;
    const pct = Math.round(job.left * 100);
    this.text(this.jobEls.bar, 'jobbar', `${job.bar} ${pct}%`);
    if (this.last.jobfill === String(pct)) return;
    this.last.jobfill = String(pct);
    this.jobFillEl.style.transform = `scaleX(${job.left.toFixed(3)})`;
    this.jobFillEl.style.background = job.left > 0.79 ? '#4dff9a' : job.left > 0.4 ? '#ffb43c' : '#ff4a3c';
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
