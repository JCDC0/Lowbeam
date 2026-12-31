/**
 * Driving HUD: area name, money, the interaction prompt, the minimap and the slot the
 * gauge cluster draws into. DOM text only changes when its value does.
 */

import { withCaps } from './keycap.js';
import { clamp } from '../core/mathx.js';
import { AREA_JP } from '../world/layout.js';

/**
 * Pure car status readout for the speedometer's hull arc, tire icon and engine text.
 * @param {{ hull?: number, tires?: readonly ('ok' | 'flat' | 'gone')[], engine?: 'on' | 'off' | 'dead', hurt?: boolean, smoke?: number, tired?: boolean } | null | undefined} state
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
  const burning = (state?.smoke ?? 0) > 0.01;
  const showHull = hull < 0.98;
  const hullColor = hull > 0.6 ? '#ffffff' : hull >= 0.3 ? '#ffb43c' : '#ff3b2f';
  const hullBlink = showHull && hull < 0.3;
  const hullPctText = `${Math.round(hull * 100)}%`;
  const showTires = tires.some((t) => t !== 'ok');
  const engineText = engine === 'off' ? 'ENGINE OFF' : engine === 'dead' ? 'ENGINE DEAD' : state?.hurt ? 'ENGINE WEAK' : burning ? 'BURNS OIL' : state?.tired ? 'ENGINE TIRED' : '';
  const engineColor = engine === 'off' ? '#389bff' : engine === 'dead' || state?.hurt ? '#ff3b2f' : burning ? '#ff8a1e' : state?.tired ? '#ffb43c' : '';
  return {
    hull,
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

/** Of a sum on its way: jumps are at least `beat` ms apart, it waits `stay` ms for more, goes `into` the wallet in so many, which shows `after` it a while in a pursuit too. */
const FLOW = { beat: 180, stay: 900, into: 340, after: 1200 };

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
      <div class="flow gain heavy"></div>
      <div class="flow loss heavy"></div>
      <div class="veil heavy bow-t"></div>
      <div class="prompt display bow-b"></div>
      <div class="duel bow-t">
        <div class="duelrow"><span class="duelname duelplayer">YOU</span><span class="duelbar duelplayergauge"><i></i></span></div>
        <div class="duelcount display"></div>
        <div class="duelrow"><span class="duelname duelrival"></span><span class="duelbar duelrivalgauge"><i></i></span></div>
        <div class="duelend display"></div>
      </div>
      <div class="raceresults"></div>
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
    /** What goes into the wallet and out of it: the sum shown, when it last changed, and since when it leaves (ms). */
    this.flows = { gain: { el: q('.gain'), sum: 0, at: 0, leaves: 0 }, loss: { el: q('.loss'), sum: 0, at: 0, leaves: 0 } };
    this.fedAt = 0;
    this.picked = 0;
    /** The money last shown. @type {number | undefined} */
    this.had = undefined;
    this.veilEl = q('.veil');
    this.atRiskEl = q('.atrisk');
    this.promptEl = q('.prompt');
    this.duelEl = q('.duel');
    this.duelRivalNameEl = q('.duelrival');
    this.duelPlayerBarEl = q('.duelplayergauge i');
    this.duelRivalBarEl = q('.duelrivalgauge i');
    this.duelCountEl = q('.duelcount');
    this.duelEndEl = q('.duelend');
    this.raceEl = q('.race');
    this.resultsEl = q('.raceresults');
    this.resultsEl.addEventListener('animationend', () => this.resultsEl.classList.remove('on'));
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
   * @param {{ hull?: number, tires?: readonly ('ok' | 'flat' | 'gone')[], engine?: 'on' | 'off' | 'dead', hurt?: boolean, smoke?: number, tired?: boolean } | null} state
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
    // Its animation would run again whenever the HUD comes back.
    if (!on) this.resultsEl.classList.remove('on');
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

  /**
   * The wallet, and what goes in and out of it: each way has its line and its sum, which jumps at every change, stays for as long as more comes, and then
   * shrinks into the wallet (Jc). Both look alike and never lie on each other.
   * @param {number} yen
   */
  money(yen) {
    const now = Math.round(yen);
    this.text(this.moneyEl, 'money', `¥ ${now.toLocaleString('en-US')}`);
    const at = performance.now();
    if (this.had !== undefined) {
      // What was picked up and paid for in the same moment is told apart.
      const rest = now - this.had - this.picked;
      this.flow('gain', this.picked + Math.max(0, rest), at);
      this.flow('loss', Math.max(0, -rest), at);
    }
    this.picked = 0;
    this.had = now;
  }

  /** Money picked up off the road. @param {number} yen */
  gain(yen) {
    this.picked += yen;
  }

  /** @param {'gain' | 'loss'} way @param {number} yen that went this way since the last frame @param {number} at ms */
  flow(way, yen, at) {
    const f = this.flows[way];
    if (yen > 0) {
      const fresh = !f.sum || f.leaves;
      f.sum = (fresh ? 0 : f.sum) + yen;
      f.el.textContent = `${way === 'gain' ? '+' : '-'}¥${f.sum.toLocaleString('en-US')}`;
      // At a pump it runs by the frame: it jumps once and then counts.
      if (fresh || at - f.at > FLOW.beat) this.play(f.el, fresh ? 'slam' : 'bump');
      f.at = at;
      f.leaves = 0;
      this.el.classList.add('paid');
    } else if (f.sum && !f.leaves && at - f.at > FLOW.stay) {
      f.leaves = at;
      this.play(f.el, 'into');
    } else if (f.leaves && at - f.leaves > FLOW.into) {
      f.sum = f.leaves = 0;
      f.el.classList.remove('into');
      this.play(this.moneyEl, way === 'gain' ? 'fed' : 'bled');
      this.fedAt = at;
    } else if (!this.flows.gain.sum && !this.flows.loss.sum && at - this.fedAt > FLOW.after) this.el.classList.remove('paid');
  }

  /** Starts one of an element's animations anew. @param {HTMLElement} el @param {string} cls */
  play(el, cls) {
    el.classList.remove('slam', 'bump', 'into', 'fed', 'bled');
    void el.offsetWidth;
    el.classList.add(cls);
  }

  /** Whether STEALTH hides the car, and for how many times the money. @param {{ hidden: boolean, bonus: number } | null} v */
  veil(v) {
    this.text(this.veilEl, 'veil', v ? (v.hidden ? `HIDDEN  x${v.bonus}` : 'SEEN') : '');
    this.veilEl.classList.toggle('seen', !!v && !v.hidden);
  }

  /** The wanted value, and what the next escape is multiplied by; blank with none. @param {number} yen @param {number} multiplier */
  atRisk(yen, multiplier) {
    this.text(this.atRiskEl, 'atRisk', yen ? `WANTED ¥ ${yen.toLocaleString('en-US')}${multiplier > 1 ? `   x${multiplier}` : ''}` : '');
  }

  /**
   * @param {string} text empty to hide; `{action}` is drawn as its key
   * @param {boolean} [cockpit] true while the camera is in the cockpit, where the prompt
   *   moves up out of the way of the dash and steering wheel
   */
  prompt(text, cockpit) {
    if (this.last.prompt !== text) {
      this.last.prompt = text;
      this.promptEl.innerHTML = withCaps(text);
    }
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

  /** The result list of a grid race, for some seconds; it fades by itself. @param {{ place: number, name: string, text: string, me?: boolean }[] | null} rows @param {string} title */
  results(rows, title) {
    this.resultsEl.classList.remove('on');
    this.resultsEl.innerHTML = rows ? `<b>${title}</b>${rows.map((r) => `<div class="${r.me ? 'me' : ''}"><i>${r.place}</i><span>${r.name}</span><em>${r.text}</em></div>`).join('')}` : '';
    if (!rows) return;
    void this.resultsEl.offsetWidth;
    this.resultsEl.classList.add('on');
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
