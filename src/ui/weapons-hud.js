/**
 * Weapons HUD: bottom-center three-slot weapon bar (EMP, shockwave, stun mine),
 * three shared charge bars, earn reason word, screen-space lock reticle,
 * armed-car overhead tags, threat edge brackets and stalled overlay.
 * Created once and updated in place; writes DOM nodes only when values change.
 */

import { WEAPONS } from '../weapons/arsenal.js';
import {
  HUD,
  blinkOn,
  chargeBarStates,
  pickEarnReason,
  reticleSize,
  stallOpacity,
  threatBlinkHz,
  threatInsetPx,
  threatLabel,
  tileCooldownFrac,
} from '../weapons/look.js';

/**
 * @typedef {{
 *   x: number,
 *   y: number,
 *   weapon: import('../weapons/arsenal.js').WeaponId,
 *   side: 'police' | 'racer',
 *   progress: number,
 *   timeLeft: number,
 *   alpha: number,
 * }} ArmedTagView
 */

/**
 * @typedef {import('../weapons/arsenal.js').ArsenalView & {
 *   keys?: [string, string, string],
 *   cockpit?: boolean,
 *   screen?: string,
 *   visible?: boolean,
 *   fx?: boolean,
 *   reasons?: readonly (string | { kind?: string, amount?: number })[],
 *   reason?: string | null,
 *   fired?: [boolean, boolean, boolean],
 *   reticle?: { x: number | null, y: number | null, progress?: number, kind?: string, locked?: boolean } | null,
 *   tags?: readonly ArmedTagView[],
 * }} WeaponsHudView
 */

const WEAPON_LABELS = {
  emp: 'EMP',
  shockwave: 'SHOCK',
  mine: 'MINE',
};

const WEAPON_ICONS = {
  emp: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M9.6 7.5A9.5 9.5 0 0 1 24.4 13.5"/><path d="M20.4 22.5A9.5 9.5 0 0 1 5.6 16.5"/><path d="M16.5 7.5L11.2 15.8h4.5L13.5 22.5L18.8 14.2h-4.5z"/></svg>',
  shockwave: '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="1.8" fill="currentColor" stroke="none"/><path d="M11 10.5a6.2 6.2 0 0 0 0 9"/><path d="M19 10.5a6.2 6.2 0 0 1 0 9"/><path d="M7.4 7a11 11 0 0 0 0 16"/><path d="M22.6 7a11 11 0 0 1 0 16"/></svg>',
  mine: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M4.5 22.5h21l-2.3-5.2H6.8z"/><path d="M12 17.3v-2h6v2"/><path d="M15 11.8V6.2"/><path d="M9.6 13.2L6.4 9.2"/><path d="M20.4 13.2l3.2-4"/></svg>',
};

const DEFAULT_KEYS = /** @type {[string, string, string]} */ (['1', '2', '3']);
const LOCK_RING_CIRC = 2 * Math.PI * 21;
const TAG_RING_CIRC = 2 * Math.PI * 12;
const SLOT_COUNT = 3;
const TAG_POOL = HUD.tagMaxCount;

/**
 * Mounts the weapons HUD overlay into `parent`.
 */
export class WeaponsHud {
  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.id = 'weapons-hud';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="wh-layer">
        <div class="wh-tags">
          ${Array.from({ length: TAG_POOL }, (_, i) => `
            <div class="wh-tag" data-tag="${i}">
              <svg class="wh-tag-ring" viewBox="0 0 28 28" aria-hidden="true">
                <circle class="bg" cx="14" cy="14" r="12" />
                <circle class="fg" cx="14" cy="14" r="12" stroke-dasharray="${TAG_RING_CIRC.toFixed(3)}" stroke-dashoffset="${TAG_RING_CIRC.toFixed(3)}" />
              </svg>
              <div class="wh-tag-icon"></div>
            </div>`).join('')}
        </div>
        <div class="wh-threat">
          <div class="wh-tb wh-tb-l"></div>
          <div class="wh-tb wh-tb-r"></div>
          <div class="wh-threat-label"></div>
        </div>
        <div class="wh-reticle">
          <i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>
          <span class="wh-reticle-tag">LOCKED</span>
        </div>
        <div class="wh-cluster bow-b">
          <div class="wh-reason"></div>
          <div class="wh-bars">
            ${[0, 1, 2].map(() => '<div class="wh-bar"><i></i></div>').join('')}
          </div>
          <div class="wh-tiles">
            ${[0, 1, 2].map((i) => `
              <div class="wh-tile" data-slot="${i}">
                <svg class="wh-frame" viewBox="0 0 76 76" preserveAspectRatio="none" aria-hidden="true">
                  <polygon class="wh-frame-bg" points="10,0.5 75.5,0.5 66,75.5 0.5,75.5" />
                </svg>
                <div class="wh-wipe"></div>
                <div class="wh-flash"></div>
                <span class="wh-key"></span>
                <div class="wh-icon">
                  <svg class="wh-lock-ring" viewBox="0 0 48 48" aria-hidden="true">
                    <circle class="bg" cx="24" cy="24" r="21" />
                    <circle class="fg" cx="24" cy="24" r="21" stroke-dasharray="${LOCK_RING_CIRC.toFixed(3)}" stroke-dashoffset="${LOCK_RING_CIRC.toFixed(3)}" />
                  </svg>
                  <div class="wh-glyph"></div>
                </div>
                <div class="wh-rest"></div>
                <div class="wh-name"></div>
                <div class="wh-cost"><i></i><i></i></div>
              </div>`).join('')}
          </div>
        </div>
      </div>
      <div class="wh-down">SYSTEMS DOWN</div>
    `;
    parent.appendChild(this.el);

    const q = (sel) => /** @type {HTMLElement} */ (this.el.querySelector(sel));
    this.layerEl = q('.wh-layer');
    this.downEl = q('.wh-down');
    this.threatEl = q('.wh-threat');
    this.tbLeftEl = q('.wh-tb-l');
    this.tbRightEl = q('.wh-tb-r');
    this.threatLabelEl = q('.wh-threat-label');
    this.reticleEl = q('.wh-reticle');
    this.reticleTagEl = q('.wh-reticle-tag');
    this.reasonEl = q('.wh-reason');

    this.slotEls = [0, 1, 2].map((i) => {
      const root = q(`.wh-tile[data-slot="${i}"]`);
      return {
        root,
        wipe: /** @type {HTMLElement} */ (root.querySelector('.wh-wipe')),
        key: /** @type {HTMLElement} */ (root.querySelector('.wh-key')),
        glyph: /** @type {HTMLElement} */ (root.querySelector('.wh-glyph')),
        lockRing: /** @type {SVGCircleElement} */ (root.querySelector('.wh-lock-ring .fg')),
        restText: /** @type {HTMLElement} */ (root.querySelector('.wh-rest')),
        name: /** @type {HTMLElement} */ (root.querySelector('.wh-name')),
        pips: Array.from(root.querySelectorAll('.wh-cost i')).map((n) => /** @type {HTMLElement} */ (n)),
      };
    });

    this.tagEls = Array.from(this.el.querySelectorAll('.wh-tag')).map((node) => {
      const root = /** @type {HTMLElement} */ (node);
      return {
        root,
        ring: /** @type {SVGCircleElement} */ (root.querySelector('.wh-tag-ring .fg')),
        icon: /** @type {HTMLElement} */ (root.querySelector('.wh-tag-icon')),
      };
    });

    this.barEls = Array.from(this.el.querySelectorAll('.wh-bar')).map((node) => ({
      root: /** @type {HTMLElement} */ (node),
      fill: /** @type {HTMLElement} */ (node.querySelector('i')),
    }));

    this._slots = [
      { prevRest: 0, maxRest: 0, wasLock: false, flash: 0 },
      { prevRest: 0, maxRest: 0, wasLock: false, flash: 0 },
      { prevRest: 0, maxRest: 0, wasLock: false, flash: 0 },
    ];
    this._prevBars = null;
    this._barFull = [false, false, false];
    this._barPulse = [0, 0, 0];
    this._reasonText = '';
    this._reasonTimer = 0;
    this._lockClock = 0;
    this._threatPhase = 0;
    this._stallTime = 0;
    this._lockedTimer = 0;
    this._reticleX = /** @type {number | null} */ (null);
    this._reticleY = /** @type {number | null} */ (null);
    this._reticleProgress = 0;
    this._reticleKind = 'emp';
    /** @type {Record<string, string | number | boolean>} */
    this._last = {};
  }

  /** @param {string} k @param {string | number | boolean} v @param {() => void} fn */
  _set(k, v, fn) {
    if (this._last[k] === v) return;
    this._last[k] = v;
    fn();
  }

  /**
   * Updates the HUD from the current view; writes DOM only when values changed.
   * @param {WeaponsHudView | null} view
   * @param {number} [dt]
   */
  update(view, dt = 0) {
    const stepDt = dt > 0 ? dt : 0;
    const hidden =
      !view ||
      view.visible === false ||
      (view.screen !== undefined && view.screen !== 'drive');

    this._set('display', hidden ? 'none' : 'block', () => {
      this.el.style.display = hidden ? 'none' : 'block';
    });
    if (hidden) {
      this._stallTime = 0;
      this._threatPhase = 0;
      this._lockedTimer = 0;
      this._reticleX = null;
      this._reticleY = null;
      return;
    }

    const fxOn = view.fx !== false;
    this._set('noFx', !fxOn, () => {
      this.el.classList.toggle('no-fx', !fxOn);
    });

    this._lockClock += stepDt;
    if (this._lockedTimer > 0) this._lockedTimer = Math.max(0, this._lockedTimer - stepDt);
    if (this._reasonTimer > 0) {
      this._reasonTimer = Math.max(0, this._reasonTimer - stepDt);
      if (this._reasonTimer === 0) this._reasonText = '';
    }

    const bars = Number.isFinite(view.bars) ? view.bars : 0;
    const prevBars = this._prevBars;
    this._prevBars = bars;

    const hasAir = view.reasons
      ? view.reasons.some((r) => !!r && (typeof r === 'string'
        ? r.toLowerCase() === 'air'
        : (r.kind || '').toLowerCase() === 'air' && (typeof r.amount !== 'number' || r.amount > 0)))
      : typeof view.reason === 'string' && view.reason.toLowerCase() === 'air';
    const picked = view.reasons
      ? pickEarnReason(view.reasons)
      : view.reason
        ? pickEarnReason([view.reason])
        : null;
    const incoming = picked === 'TAKEDOWN' || picked === 'HIT' ? picked : (hasAir ? 'AIR' : picked);
    if (incoming) {
      this._reasonText = incoming;
      this._reasonTimer = HUD.reasonTime;
    }

    const keys = view.keys || DEFAULT_KEYS;
    let empFired = false;

    for (let i = 0; i < SLOT_COUNT; i++) {
      const sv = view.slots[i];
      const st = this._slots[i];
      const els = this.slotEls[i];
      if (!sv) {
        this._set(`s${i}vis`, false, () => {
          els.root.style.display = 'none';
        });
        continue;
      }
      this._set(`s${i}vis`, true, () => {
        els.root.style.display = '';
      });

      const weapon = WEAPONS[sv.id];
      const cost = weapon ? weapon.cost : 1;
      const pipCount = Math.round(cost * 2);
      const locking = sv.lock !== null && sv.lock !== undefined;
      const rest = Math.max(0, sv.rest || 0);

      if (rest > st.prevRest + 1e-4) {
        st.maxRest = rest;
        if (st.prevRest <= 1e-4 && sv.id !== 'emp') st.flash = HUD.fireFlashTime;
      }
      if (rest <= 1e-6) st.maxRest = 0;

      if (st.wasLock && !locking && prevBars !== null && bars < prevBars - 1e-4) {
        st.flash = HUD.fireFlashTime;
        if (sv.id === 'emp') empFired = true;
      }
      if (view.fired?.[i]) {
        st.flash = HUD.fireFlashTime;
        if (sv.id === 'emp') empFired = true;
      } else if (st.flash > 0) {
        st.flash = Math.max(0, st.flash - stepDt);
      }

      st.prevRest = rest;
      st.wasLock = locking;

      const resting = rest > 1e-6;
      const lowCharge = !locking && !resting && !sv.ready && bars + 1e-6 < cost;
      const state = locking ? 'locking' : resting ? 'resting' : lowCharge ? 'low' : 'ready';
      const frac = resting ? tileCooldownFrac(rest, st.maxRest || rest) : 0;
      const clearedDeg = ((1 - frac) * 360).toFixed(1);
      const restLabel = resting && rest > 0.3 ? rest.toFixed(1) : '';
      const lockFrac = locking ? Math.max(0, Math.min(1, sv.lock.progress)) : 0;
      const lockOffset = (LOCK_RING_CIRC * (1 - lockFrac)).toFixed(2);
      const fired = st.flash > 0;
      const keyText = keys[i] ?? DEFAULT_KEYS[i] ?? '';

      this._set(`s${i}id`, sv.id, () => {
        els.root.dataset.weapon = sv.id;
        els.glyph.innerHTML = WEAPON_ICONS[sv.id] || '';
        els.name.textContent = WEAPON_LABELS[sv.id] || sv.id.toUpperCase();
        for (let p = 0; p < els.pips.length; p++) {
          els.pips[p].classList.toggle('on', p < pipCount);
        }
      });
      this._set(`s${i}key`, keyText, () => {
        els.key.textContent = keyText;
      });
      this._set(`s${i}state`, state, () => {
        els.root.dataset.state = state;
      });
      this._set(`s${i}fired`, fired, () => {
        els.root.classList.toggle('fired', fired);
      });
      this._set(`s${i}wipe`, resting ? clearedDeg : 'off', () => {
        if (resting) {
          els.wipe.style.background = `conic-gradient(transparent 0deg, transparent ${clearedDeg}deg, rgba(4, 6, 12, 0.8) ${clearedDeg}deg, rgba(4, 6, 12, 0.8) 360deg)`;
        } else {
          els.wipe.style.background = 'none';
        }
      });
      this._set(`s${i}rest`, restLabel, () => {
        els.restText.textContent = restLabel;
      });
      this._set(`s${i}lock`, lockOffset, () => {
        els.lockRing.style.strokeDashoffset = lockOffset;
      });
    }

    const barStates = chargeBarStates(bars);
    for (let i = 0; i < 3; i++) {
      const bs = barStates[i];
      if (bs.full && !this._barFull[i]) {
        this._barPulse[i] = HUD.barPulseTime;
      } else if (this._barPulse[i] > 0) {
        this._barPulse[i] = Math.max(0, this._barPulse[i] - stepDt);
      }
      this._barFull[i] = bs.full;
      const fillPct = `${(bs.fill * 100).toFixed(1)}%`;
      const pulsing = this._barPulse[i] > 0;
      const be = this.barEls[i];
      this._set(`b${i}fill`, fillPct, () => {
        be.fill.style.width = fillPct;
      });
      this._set(`b${i}full`, bs.full, () => {
        be.root.classList.toggle('full', bs.full);
      });
      this._set(`b${i}pulse`, pulsing, () => {
        be.root.classList.toggle('pulse', pulsing);
      });
    }

    const showReason = this._reasonTimer > 0 && this._reasonText !== '';
    this._set('reasonText', this._reasonText, () => {
      this.reasonEl.textContent = this._reasonText;
    });
    this._set('reasonShow', showReason, () => {
      this.reasonEl.classList.toggle('on', showReason);
    });

    if (empFired) this._lockedTimer = HUD.reticleLockedTime;
    if (view.reticle !== undefined) {
      if (view.reticle) {
        this.reticle(
          view.reticle.x,
          view.reticle.y,
          view.reticle.progress ?? 0,
          view.reticle.locked ? 'locked' : (view.reticle.kind ?? 'emp'),
        );
      } else {
        this.reticle(null, null, 0, 'emp');
      }
    } else {
      this._paintReticle();
    }

    this._paintTags(view.tags || null);

    const threat = view.threat;
    if (threat) {
      const hz = threatBlinkHz(threat.progress);
      this._threatPhase += stepDt * hz;
      const on = blinkOn(this._threatPhase, 1, 0.5);
      const inset = `${Math.round(16 + threatInsetPx(threat.progress))}px`;
      const label = threatLabel(threat);
      const isRacer = threat.by === 'racer';
      const alpha = on ? '1' : '0.12';
      this._set('threatShow', true, () => {
        this.threatEl.style.display = 'block';
      });
      this._set('threatRacer', isRacer, () => {
        this.threatEl.classList.toggle('racer', isRacer);
      });
      this._set('threatText', label, () => {
        this.threatLabelEl.textContent = label;
      });
      this._set('threatInset', inset, () => {
        this.tbLeftEl.style.left = inset;
        this.tbRightEl.style.right = inset;
      });
      this._set('threatAlpha', alpha, () => {
        this.threatEl.style.opacity = alpha;
      });
    } else {
      this._threatPhase = 0;
      this._set('threatShow', false, () => {
        this.threatEl.style.display = 'none';
      });
    }

    if (view.stalled) {
      this._stallTime += stepDt;
      const op = fxOn ? stallOpacity(this._stallTime).toFixed(2) : '1';
      this._set('layerOp', op, () => {
        this.layerEl.style.opacity = op;
      });
      this._set('downShow', true, () => {
        this.downEl.style.display = 'block';
      });
    } else {
      this._stallTime = 0;
      this._set('layerOp', '1', () => {
        this.layerEl.style.opacity = '1';
      });
      this._set('downShow', false, () => {
        this.downEl.style.display = 'none';
      });
    }
  }

  /** @param {readonly ArmedTagView[] | null} tags */
  _paintTags(tags) {
    const count = tags ? Math.min(TAG_POOL, tags.length) : 0;
    for (let i = 0; i < TAG_POOL; i++) {
      const te = this.tagEls[i];
      if (i >= count || !tags) {
        this._set(`t${i}show`, false, () => {
          te.root.style.display = 'none';
        });
        continue;
      }
      const t = tags[i];
      const charging = t.progress > 1e-4;
      const blink = charging && t.timeLeft <= HUD.tagBlinkTail ? blinkOn(this._lockClock, HUD.tagBlinkHz) : true;
      const offset = (TAG_RING_CIRC * (1 - Math.max(0, Math.min(1, t.progress)))).toFixed(2);
      const lx = `${Math.round(t.x)}px`;
      const ly = `${Math.round(t.y)}px`;
      const op = Math.max(0, Math.min(1, t.alpha)).toFixed(2);

      this._set(`t${i}show`, true, () => {
        te.root.style.display = 'block';
      });
      this._set(`t${i}side`, t.side, () => {
        te.root.dataset.side = t.side;
      });
      this._set(`t${i}w`, t.weapon, () => {
        te.icon.innerHTML = WEAPON_ICONS[t.weapon] || '';
      });
      this._set(`t${i}x`, lx, () => {
        te.root.style.left = lx;
      });
      this._set(`t${i}y`, ly, () => {
        te.root.style.top = ly;
      });
      this._set(`t${i}op`, op, () => {
        te.root.style.opacity = op;
      });
      this._set(`t${i}chg`, charging, () => {
        te.root.classList.toggle('charging', charging);
      });
      this._set(`t${i}blink`, blink, () => {
        te.root.classList.toggle('blink-off', !blink);
      });
      this._set(`t${i}ring`, offset, () => {
        te.ring.style.strokeDashoffset = offset;
      });
    }
  }

  /**
   * Positions the target reticle in screen pixels; hides when `x` or `y` is null.
   * @param {number | null} x
   * @param {number | null} y
   * @param {number} [progress]
   * @param {string} [kind]
   */
  reticle(x, y, progress = 0, kind = 'emp') {
    if (x == null || y == null) {
      this._reticleX = null;
      this._reticleY = null;
      this._paintReticle();
      return;
    }
    this._reticleX = x;
    this._reticleY = y;
    this._reticleProgress = progress;
    this._reticleKind = kind;
    if (kind === 'locked') this._lockedTimer = HUD.reticleLockedTime;
    this._paintReticle();
  }

  _paintReticle() {
    const show = this._reticleX !== null && this._reticleY !== null;
    this._set('retShow', show, () => {
      this.reticleEl.style.display = show ? 'block' : 'none';
    });
    if (!show) return;
    const locked = this._lockedTimer > 0 || this._reticleKind === 'locked';
    const size = `${Math.round(locked ? HUD.reticleEndPx : reticleSize(this._reticleProgress))}px`;
    const lx = `${Math.round(this._reticleX)}px`;
    const ly = `${Math.round(this._reticleY)}px`;
    this._set('retX', lx, () => {
      this.reticleEl.style.left = lx;
    });
    this._set('retY', ly, () => {
      this.reticleEl.style.top = ly;
    });
    this._set('retSize', size, () => {
      this.reticleEl.style.width = size;
      this.reticleEl.style.height = size;
    });
    this._set('retLocked', locked, () => {
      this.reticleEl.classList.toggle('locked', locked);
      this.reticleTagEl.style.display = locked ? 'block' : 'none';
    });
  }

  /** Removes the weapons HUD root element. */
  dispose() {
    this.el.remove();
  }
}
