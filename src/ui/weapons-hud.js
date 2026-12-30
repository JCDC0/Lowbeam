/**
 * Weapons HUD: bottom-center shallow arc of five skill lines (EMP, shockwave, stun mine, turbo,
 * jammer), one thin three-part shared charge curve above it, earn reason word, lock dot and
 * screen-space reticle, armed-car overhead tags, threat edge brackets and stalled overlay.
 * Created once and updated in place; writes DOM nodes only when values change.
 */

import { clamp } from '../core/mathx.js';
import { WEAPON_INFO } from '../weapons/levels.js';
import { PLAYER_SLOTS, WEAPONS } from '../weapons/arsenal.js';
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
} from '../weapons/look.js';

/**
 * @typedef {{
 *   x: number,
 *   y: number,
 *   weapon: import('../weapons/arsenal.js').AiWeaponId,
 *   side: 'police' | 'racer',
 *   progress: number,
 *   timeLeft: number,
 *   alpha: number,
 * }} ArmedTagView
 */

/**
 * @typedef {import('../weapons/arsenal.js').ArsenalView & {
 *   keys?: readonly string[],
 *   cockpit?: boolean,
 *   screen?: string,
 *   visible?: boolean,
 *   fx?: boolean,
 *   reasons?: readonly (string | { kind?: string, amount?: number })[],
 *   reason?: string | null,
 *   fired?: readonly boolean[],
 *   reticle?: { x: number | null, y: number | null, progress?: number, kind?: string, locked?: boolean } | null,
 *   tags?: readonly ArmedTagView[],
 *   jamming?: number,
 * }} WeaponsHudView
 */

/**
 * @typedef {{
 *   index: number,
 *   x0: number,
 *   y0: number,
 *   x1: number,
 *   y1: number,
 *   cx: number,
 *   cy: number,
 *   arcCx: number,
 *   radius: number,
 *   startAngle: number,
 *   endAngle: number,
 *   midAngle: number,
 *   angleDeg: number,
 *   length: number,
 *   points: { x: number, y: number }[],
 *   d: string,
 * }} ArcSegment
 */

export const SKILL_LABELS = /** @type {Record<import('../weapons/arsenal.js').WeaponId, string>} */ (Object.fromEntries(Object.entries(WEAPON_INFO).map(([id, w]) => [id, w.short])));

export const SKILL_COLORS = /** @type {Record<import('../weapons/arsenal.js').WeaponId, string>} */ (Object.fromEntries(Object.entries(WEAPON_INFO).map(([id, w]) => [id, w.color])));

export const SKILL_ARC = {
  width: 640,
  rise: 30,
  gap: 12,
  chargeOffset: 9,
  chargeGap: 6,
  maxLabelDeg: 6,
  fireDrain: 0.18,
  labelOffset: 20,
};

const TAG_ICONS = {
  emp: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M9.6 7.5A9.5 9.5 0 0 1 24.4 13.5"/><path d="M20.4 22.5A9.5 9.5 0 0 1 5.6 16.5"/><path d="M16.5 7.5L11.2 15.8h4.5L13.5 22.5L18.8 14.2h-4.5z"/></svg>',
  shockwave: '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="1.8" fill="currentColor" stroke="none"/><path d="M11 10.5a6.2 6.2 0 0 0 0 9"/><path d="M19 10.5a6.2 6.2 0 0 1 0 9"/><path d="M7.4 7a11 11 0 0 0 0 16"/><path d="M22.6 7a11 11 0 0 1 0 16"/></svg>',
  mine: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M4.5 22.5h21l-2.3-5.2H6.8z"/><path d="M12 17.3v-2h6v2"/><path d="M15 11.8V6.2"/><path d="M9.6 13.2L6.4 9.2"/><path d="M20.4 13.2l3.2-4"/></svg>',
  turbo: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 5c3.2 4.6 6 7.9 6 12a6 6 0 1 1-12 0c0-3 1.7-5.6 3.2-7.8.4 1.8 1.4 3 2.5 3.6C14.2 10.2 14.4 7.8 15 5z"/></svg>',
  oil: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 5.5C15 5.5 7.5 14 7.5 19a7.5 7.5 0 0 0 15 0c0-5-7.5-13.5-7.5-13.5z"/></svg>',
  jammer: '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="2.2" fill="currentColor" stroke="none"/><path d="M10.5 10.5a6.5 6.5 0 0 0 0 9"/><path d="M19.5 10.5a6.5 6.5 0 0 1 0 9"/><path d="M6.5 6.5l17 17"/></svg>',
  burst: '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="9.5" stroke-dasharray="4 3"/><path d="M16.5 7.5L11.2 15.8h4.5L13.5 22.5L18.8 14.2h-4.5z"/></svg>',
  pulse: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 22V8"/><path d="M15 22L7 10"/><path d="M15 22l8-12"/><path d="M8 22h14"/></svg>',
  flame: '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 4.5c4.5 5 7 8.5 7 13a7 7 0 1 1-14 0c0-3.2 1.8-6.4 3.8-8.8.4 2.1 1.5 3.4 2.7 4.2-.6-3 .2-6 .5-8.4z"/></svg>',
};

const DEFAULT_KEYS = PLAYER_SLOTS.map((_, i) => String(i + 1));
const SLOT_COUNT = PLAYER_SLOTS.length;
const TAG_RING_CIRC = 2 * Math.PI * 12;
const TAG_POOL = HUD.tagMaxCount;

/**
 * Splits a shallow circular arc (`width` chord, `rise` center lift above ends) into `n`
 * equal-length segments separated by `gap` px along the arc. Pure; safe in Node.
 * @param {number} n
 * @param {number} [width]
 * @param {number} [rise]
 * @param {number} [gap]
 * @returns {ArcSegment[]}
 */
export function skillArc(n, width = SKILL_ARC.width, rise = SKILL_ARC.rise, gap = SKILL_ARC.gap) {
  const count = Math.max(0, Math.floor(n));
  if (count === 0) return [];
  const halfW = width * 0.5;
  const arcCx = halfW;
  const samples = 8;
  /** @type {ArcSegment[]} */
  const out = [];

  if (rise <= 1e-6) {
    const segLen = (width - Math.max(0, count - 1) * gap) / count;
    for (let i = 0; i < count; i++) {
      const x0 = i * (segLen + gap);
      const x1 = x0 + segLen;
      const points = [];
      for (let s = 0; s <= samples; s++) {
        points.push({ x: x0 + ((x1 - x0) * s) / samples, y: 0 });
      }
      out.push({
        index: i,
        x0,
        y0: 0,
        x1,
        y1: 0,
        cx: (x0 + x1) * 0.5,
        cy: 0,
        arcCx,
        radius: 0,
        startAngle: 0,
        endAngle: 0,
        midAngle: 0,
        angleDeg: 0,
        length: segLen,
        points,
        d: `M ${x0.toFixed(2)} 0.00 L ${x1.toFixed(2)} 0.00`,
      });
    }
    return out;
  }

  const radius = (halfW * halfW + rise * rise) / (2 * rise);
  const halfAngle = Math.asin(clamp(halfW / radius, -1, 1));
  const totalLen = 2 * radius * halfAngle;
  const segLen = (totalLen - Math.max(0, count - 1) * gap) / count;
  const dSeg = segLen / radius;
  const dGap = gap / radius;
  const pt = (a) => ({ x: arcCx + Math.sin(a) * radius, y: radius * (1 - Math.cos(a)) });

  for (let i = 0; i < count; i++) {
    const startAngle = -halfAngle + i * (dSeg + dGap);
    const endAngle = startAngle + dSeg;
    const midAngle = (startAngle + endAngle) * 0.5;
    const p0 = pt(startAngle);
    const p1 = pt(endAngle);
    const pm = pt(midAngle);
    const points = [];
    for (let s = 0; s <= samples; s++) {
      points.push(pt(startAngle + ((endAngle - startAngle) * s) / samples));
    }
    const angleDeg = clamp((midAngle * 180) / Math.PI, -SKILL_ARC.maxLabelDeg, SKILL_ARC.maxLabelDeg);
    out.push({
      index: i,
      x0: p0.x,
      y0: p0.y,
      x1: p1.x,
      y1: p1.y,
      cx: pm.x,
      cy: pm.y,
      arcCx,
      radius,
      startAngle,
      endAngle,
      midAngle,
      angleDeg,
      length: segLen,
      points,
      d: `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 0 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    });
  }
  return out;
}

/**
 * Interpolates a point along an `ArcSegment` for normalized progress `t` in [0, 1].
 * @param {ArcSegment} seg
 * @param {number} t
 * @returns {{ x: number, y: number }}
 */
export function arcPoint(seg, t) {
  const u = clamp(t, 0, 1);
  if (seg.radius <= 1e-6) {
    return { x: seg.x0 + (seg.x1 - seg.x0) * u, y: seg.y0 + (seg.y1 - seg.y0) * u };
  }
  const a = seg.startAngle + (seg.endAngle - seg.startAngle) * u;
  return { x: seg.arcCx + Math.sin(a) * seg.radius, y: seg.radius * (1 - Math.cos(a)) };
}

/**
 * Mounts the weapons HUD overlay into `parent`.
 */
export class WeaponsHud {
  /** @param {HTMLElement} parent */
  constructor(parent) {
    this.skillSegs = skillArc(SLOT_COUNT, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.gap);
    this.chargeSegs = [];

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
              <div class="wh-tag-name"></div>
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
          <svg class="wh-svg" viewBox="-16 -24 ${SKILL_ARC.width + 32} ${SKILL_ARC.rise + 60}" aria-hidden="true">
            <defs>
              <filter id="wh-glow" x="-30%" y="-80%" width="160%" height="260%">
                <feGaussianBlur stdDeviation="3.2" />
              </filter>
            </defs>
            <g class="wh-bars" transform="translate(0, -${SKILL_ARC.chargeOffset})"></g>
            <g class="wh-skills">
              ${this.skillSegs.map((seg, i) => {
                const rad = (seg.angleDeg * Math.PI) / 180;
                const lx = seg.cx - Math.sin(rad) * SKILL_ARC.labelOffset;
                const ly = seg.cy + Math.cos(rad) * SKILL_ARC.labelOffset;
                return `
                  <g class="wh-seg" data-slot="${i}">
                    <path class="wh-seg-glow" d="${seg.d}" filter="url(#wh-glow)" />
                    <path class="wh-seg-bg" d="${seg.d}" />
                    <path class="wh-seg-fg" d="${seg.d}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="0" />
                    <circle class="wh-lock-dot" cx="${seg.x0.toFixed(2)}" cy="${seg.y0.toFixed(2)}" r="4" />
                    <g class="wh-seg-label" transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)}) rotate(${seg.angleDeg.toFixed(2)})">
                      <text text-anchor="middle" dominant-baseline="middle"><tspan class="wh-key heavy"></tspan><tspan class="wh-name"></tspan><tspan class="wh-level" dx="3"></tspan></text>
                    </g>
                  </g>`;
              }).join('')}
            </g>
          </svg>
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

    this.slotEls = Array.from(this.el.querySelectorAll('.wh-seg')).map((node) => {
      const root = /** @type {SVGGElement} */ (node);
      return {
        root,
        glow: /** @type {SVGPathElement} */ (root.querySelector('.wh-seg-glow')),
        fg: /** @type {SVGPathElement} */ (root.querySelector('.wh-seg-fg')),
        dot: /** @type {SVGCircleElement} */ (root.querySelector('.wh-lock-dot')),
        key: /** @type {SVGTSpanElement} */ (root.querySelector('.wh-key')),
        level: /** @type {SVGTSpanElement} */ (root.querySelector('.wh-level')),
        name: /** @type {SVGTSpanElement} */ (root.querySelector('.wh-name')),
      };
    });

    this.tagEls = Array.from(this.el.querySelectorAll('.wh-tag')).map((node) => {
      const root = /** @type {HTMLElement} */ (node);
      return {
        root,
        ring: /** @type {SVGCircleElement} */ (root.querySelector('.wh-tag-ring .fg')),
        icon: /** @type {HTMLElement} */ (root.querySelector('.wh-tag-icon')),
        name: /** @type {HTMLElement} */ (root.querySelector('.wh-tag-name')),
      };
    });

    this.barsGroupEl = /** @type {SVGGElement} */ (this.el.querySelector('.wh-bars'));
    /** @type {{ root: SVGGElement, fill: SVGPathElement }[]} */
    this.barEls = [];
    this._slots = Array.from({ length: SLOT_COUNT }, () => ({ prevRest: 0, maxRest: 0, wasLock: false, flash: 0, wasJam: false }));
    this._prevBars = null;
    this._barCount = 0;
    /** @type {boolean[]} */
    this._barFull = [];
    /** @type {number[]} */
    this._barPulse = [];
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
    this._buildBars(3);
  }

  /** @param {number} count */
  _buildBars(count) {
    const prevCount = this._barCount;
    this._barCount = count;
    this.chargeSegs = skillArc(count, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.chargeGap);
    this.barsGroupEl.innerHTML = this.chargeSegs.map((seg, i) => `
      <g class="wh-bar" data-bar="${i}">
        <path class="wh-charge-bg" d="${seg.d}" />
        <path class="wh-charge-fg" d="${seg.d}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" />
      </g>`).join('');
    this.barEls = Array.from(this.barsGroupEl.querySelectorAll('.wh-bar')).map((node) => ({
      root: /** @type {SVGGElement} */ (node),
      fill: /** @type {SVGPathElement} */ (node.querySelector('.wh-charge-fg')),
    }));
    this._barFull = Array.from({ length: count }, () => false);
    this._barPulse = Array.from({ length: count }, () => 0);
    for (let i = 0; i < Math.max(prevCount, count); i++) {
      delete this._last[`b${i}fill`];
      delete this._last[`b${i}full`];
      delete this._last[`b${i}pulse`];
    }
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
    const jamming = clamp(view.jamming ?? 0, 0, 1);
    let empFired = false;

    for (let i = 0; i < SLOT_COUNT; i++) {
      const sv = view.slots?.[i];
      const st = this._slots[i];
      const els = this.slotEls[i];
      const seg = this.skillSegs[i];
      if (!sv) {
        this._set(`s${i}vis`, false, () => {
          els.root.style.display = 'none';
        });
        continue;
      }
      this._set(`s${i}vis`, true, () => {
        els.root.style.display = '';
      });

      const weapon = sv.id ? WEAPONS[sv.id] : null;
      const cost = weapon ? weapon.cost : 1;
      const locking = sv.lock !== null && sv.lock !== undefined;
      const rest = Math.max(0, sv.rest || 0);
      const work = sv.work ?? (sv.id === 'jammer' ? jamming : 0);
      const isJam = work > 1e-4;

      if (rest > st.prevRest + 1e-4) {
        st.maxRest = rest;
        if (st.prevRest <= 1e-4 && sv.id !== 'emp') st.flash = SKILL_ARC.fireDrain;
      }
      if (isJam && !st.wasJam) st.flash = SKILL_ARC.fireDrain;
      if (rest <= 1e-6) st.maxRest = 0;

      if (st.wasLock && !locking && prevBars !== null && bars < prevBars - 1e-4) {
        st.flash = SKILL_ARC.fireDrain;
        if (sv.id === 'emp') empFired = true;
      }
      if (view.fired?.[i]) {
        st.flash = SKILL_ARC.fireDrain;
        if (sv.id === 'emp') empFired = true;
      } else if (st.flash > 0) {
        st.flash = Math.max(0, st.flash - stepDt);
      }

      st.prevRest = rest;
      st.wasLock = locking;
      st.wasJam = isJam;

      const fired = st.flash > 0;
      const resting = !isJam && rest > 1e-6;
      // HEAT DUMP in a cool engine fills up with its temperature.
      const cold = !isJam && !resting && (sv.warm ?? 1) < 1;
      const lowCharge = cold || (!isJam && !locking && !resting && !sv.ready && bars + 1e-6 < cost);
      const state = !sv.id ? 'empty' : isJam ? 'active' : locking ? 'locking' : resting ? 'resting' : lowCharge ? 'low' : 'ready';
      const color = sv.id ? SKILL_COLORS[sv.id] : '#8a93a3';

      let fillFrac = 1;
      if (!sv.id) fillFrac = 0;
      else if (fired) {
        fillFrac = clamp(st.flash / SKILL_ARC.fireDrain, 0, 1);
      } else if (isJam) {
        fillFrac = work;
      } else if (resting) {
        fillFrac = clamp(1 - rest / (st.maxRest || rest), 0, 1);
      } else if (lowCharge) {
        fillFrac = clamp(Math.min(bars / cost, sv.warm ?? 1), 0, 1);
      } else {
        fillFrac = 1;
      }

      const showGlow = !fired && (state === 'ready' || state === 'locking');
      const dashOffset = (1 - fillFrac).toFixed(3);
      const stroke = fired ? '#ffffff' : color;
      const keyText = keys[i] ?? DEFAULT_KEYS[i] ?? '';
      const labelName = !sv.id ? 'EMPTY' : SKILL_LABELS[sv.id];
      const level = sv.id && sv.level > 1 ? `LV${sv.level}` : '';
      const lockFrac = locking ? clamp(sv.lock.progress, 0, 1) : 0;
      const dotPt = arcPoint(seg, lockFrac);
      const dotX = dotPt.x.toFixed(2);
      const dotY = dotPt.y.toFixed(2);

      this._set(`s${i}id`, labelName, () => {
        els.root.dataset.weapon = sv.id ?? '';
        els.name.textContent = ` ${labelName}`;
        els.glow.style.stroke = color;
      });
      this._set(`s${i}lv`, level + color, () => {
        els.level.textContent = level;
        els.level.style.fill = color;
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
      this._set(`s${i}stroke`, stroke, () => {
        els.fg.style.stroke = stroke;
      });
      this._set(`s${i}fill`, dashOffset, () => {
        els.fg.setAttribute('stroke-dashoffset', dashOffset);
      });
      this._set(`s${i}glow`, showGlow, () => {
        els.glow.style.opacity = showGlow ? '0.45' : '0';
      });
      this._set(`s${i}dotVis`, locking, () => {
        els.dot.style.display = locking ? '' : 'none';
      });
      if (locking) {
        this._set(`s${i}dotX`, dotX, () => {
          els.dot.setAttribute('cx', dotX);
        });
        this._set(`s${i}dotY`, dotY, () => {
          els.dot.setAttribute('cy', dotY);
        });
      }
    }

    const maxBars = Math.max(1, Math.floor(Number.isFinite(view.maxBars) ? view.maxBars : 3));
    if (maxBars !== this._barCount) this._buildBars(maxBars);
    const barStates = chargeBarStates(bars, maxBars);
    for (let i = 0; i < maxBars; i++) {
      const bs = barStates[i];
      if (bs.full && !this._barFull[i]) {
        this._barPulse[i] = HUD.barPulseTime;
      } else if (this._barPulse[i] > 0) {
        this._barPulse[i] = Math.max(0, this._barPulse[i] - stepDt);
      }
      this._barFull[i] = bs.full;
      const offset = (1 - bs.fill).toFixed(3);
      const pulsing = this._barPulse[i] > 0;
      const be = this.barEls[i];
      this._set(`b${i}fill`, offset, () => {
        be.fill.setAttribute('stroke-dashoffset', offset);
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
      const offset = (TAG_RING_CIRC * (1 - clamp(t.progress, 0, 1))).toFixed(2);
      const lx = `${Math.round(t.x)}px`;
      const ly = `${Math.round(t.y)}px`;
      const op = clamp(t.alpha, 0, 1).toFixed(2);

      this._set(`t${i}show`, true, () => {
        te.root.style.display = 'block';
      });
      this._set(`t${i}side`, t.side, () => {
        te.root.dataset.side = t.side;
      });
      this._set(`t${i}w`, t.weapon, () => {
        te.icon.innerHTML = TAG_ICONS[t.weapon] || '';
        const info = WEAPON_INFO[/** @type {import('../weapons/arsenal.js').WeaponId} */ (t.weapon)];
        te.name.textContent = info ? info.short : t.weapon === 'burst' ? 'EMP' : t.weapon.toUpperCase();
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
