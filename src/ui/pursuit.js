/**
 * The pursuit HUD without boxes:
 * - Bottom left around the minimap: two status halves (red BUSTED on the left, green ESCAPE on
 *   the right) with 4-degree top and bottom gaps, white-to-amber detection before a pursuit, and a
 *   full blue cooldown ring (9 px, easing from 5 px over 0.35 s, breathing while hidden).
 * - Right above the speedometer's small gauges: pursuit bounty counting up, kills with a bursting
 *   red hexagon, and elapsed chase time as MM:SS:CC.
 * - Bottom center above the skill arc: the unit kind row and counts, with a thin red resupply
 *   line above it when reinforcements are pending. Nothing of the pursuit stays at the top.
 */

import { clamp, lerp } from '../core/mathx.js';
import { isTieredUnit, tierColor, tierFor } from '../police/units.js';

/**
 * @typedef {{
 *   state: 'pursuit' | 'evading' | 'cooldown' | 'busted' | 'escaped',
 *   heat: number,
 *   evade: number,
 *   cooldown: number,
 *   bust: number,
 *   units: number,
 *   heli: boolean,
 *   bounty: number,
 *   time: number,
 *   helis?: number,
 *   nearby?: number,
 *   disabled?: number,
 *   report?: { fine?: number } | null,
 *   byKind?: Record<string, number>,
 *   assigned?: number | null,
 *   reinforcements?: boolean,
 *   seen?: string[],
 *   resupply?: number | null,
 *   heliFuel?: 'low' | 'leaving' | null,
 *   coming?: number,
 *   hide?: { strength?: number } | null,
 * }} PursuitView
 *
 * @typedef {{
 *   kind: 'police' | 'heli',
 *   x: number,
 *   z: number,
 *   yaw: number,
 *   search?: { x: number, z: number, r: number },
 *   active?: boolean,
 *   sees?: boolean,
 * }} PoliceMarker
 */

const yen = (n) => `¥ ${Math.round(n || 0).toLocaleString('en-US')}`;

/** The unit kinds in the row above the skills, in heat order. */
export const KIND_ROW = [
  'police',
  'police-fast',
  'police-int',
  'police-muscle',
  'police-heavy',
  'police-swat',
  'police-gt',
  'police-stealth',
  'police-apc',
  'police-shogun',
];
/** The seconds a resupply takes (B5: `RESUPPLY_TIME`), the full length of the reinforcements' bar. */
export const RESUPPLY_SECONDS = 60;
/** Seconds the bar, the clock and the label take to fade out once the clock has run out. */
export const RESUPPLY_FADE = 0.9;
/** Seconds an icon rests at 0 (the glitch plays out) before it fades out of the row. */
export const LEAVE_DELAY = 0.9;
/** Seconds the blue cooldown ring takes to ease in or out. */
export const COOLDOWN_TRANSITION = 0.35;
/** Geometry of the bottom-left status ring round the 220 px minimap (rim radius 110). */
export const STATUS_RING = {
  size: 280,
  cx: 140,
  cy: 140,
  radius: 118,
  gapDeg: 4,
  width: 5,
  coolWidth: 9,
  watchThreshold: 0.66,
};

/**
 * One step of an icon's life in the row: it is in while its kind has units, on camera or not (Jc), rests
 * `LEAVE_DELAY` seconds at 0 and then leaves.
 * @param {{ in: boolean, zero: number }} state @param {number} n @param {number} dt
 * @returns {{ in: boolean, zero: number }}
 */
export function iconStep(state, n, dt) {
  if (n > 0) return { in: true, zero: 0 };
  if (!state.in) return { in: false, zero: 0 };
  const zero = state.zero + dt;
  return zero >= LEAVE_DELAY ? { in: false, zero: 0 } : { in: true, zero };
}

/** The resupply clock as seconds and hundredths, 60:00 down to 00:00. @param {number} left */
export function clockText(left) {
  const cs = Math.min(9999, Math.floor(Math.max(0, left) * 100 + 1e-6));
  return `${String(Math.floor(cs / 100)).padStart(2, '0')}:${String(cs % 100).padStart(2, '0')}`;
}

/**
 * Formats the pursuit elapsed time as `MM:SS:CC` (minutes, seconds, hundredths).
 * @param {number} seconds
 * @returns {string}
 */
export function pursuitClockText(seconds) {
  const cs = Math.max(0, Math.floor((seconds || 0) * 100 + 1e-6));
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(c).padStart(2, '0')}`;
}

/**
 * Formats the cooldown label, switching to `HIDDEN xN` (one decimal, no trailing zero) above 1.
 * @param {number} [strength]
 * @returns {string}
 */
export function hiddenLabel(strength = 1) {
  if (!(strength > 1)) return 'COOLDOWN';
  const n = Number(strength).toFixed(1).replace(/\.0$/, '');
  return `HIDDEN x${n}`;
}

/**
 * Interpolates the detection ring color from white (0) to amber (1).
 * @param {number} level
 * @returns {{ color: string, track: string }}
 */
export function detectColor(level) {
  const t = clamp(level || 0, 0, 1);
  const r = 255;
  const g = Math.round(lerp(255, 166, t));
  const b = Math.round(lerp(255, 43, t));
  return {
    color: `rgb(${r}, ${g}, ${b})`,
    track: `rgba(${r}, ${g}, ${b}, 0.18)`,
  };
}

/**
 * Computes SVG path strings for the left (BUSTED) and right (ESCAPE) halves of the status ring,
 * both starting at the bottom gap and sweeping upward to the top gap.
 * @param {number} [radius]
 * @param {number} [gapDeg]
 * @param {number} [cx]
 * @param {number} [cy]
 */
export function statusRingGeometry(
  radius = STATUS_RING.radius,
  gapDeg = STATUS_RING.gapDeg,
  cx = STATUS_RING.cx,
  cy = STATUS_RING.cy,
) {
  const halfGap = gapDeg * 0.5;
  const polar = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius];
  };
  const [lbx, lby] = polar(90 + halfGap);
  const [ltx, lty] = polar(270 - halfGap);
  const [rbx, rby] = polar(90 - halfGap);
  const [rtx, rty] = polar(270 + halfGap);
  return {
    cx,
    cy,
    radius,
    gapDeg,
    leftD: `M ${lbx.toFixed(2)} ${lby.toFixed(2)} A ${radius} ${radius} 0 0 1 ${ltx.toFixed(2)} ${lty.toFixed(2)}`,
    rightD: `M ${rbx.toFixed(2)} ${rby.toFixed(2)} A ${radius} ${radius} 0 0 0 ${rtx.toFixed(2)} ${rty.toFixed(2)}`,
  };
}

/**
 * Computes pure status ring fills, colors, transition width and labels around the minimap.
 * @param {PursuitView | null} view
 * @param {{ level?: number } | null} [detect]
 * @param {number} [coolBlend] 0 (halves) to 1 (full blue cooldown ring)
 */
export function statusRingState(view, detect = null, coolBlend = 0) {
  const blend = clamp(coolBlend || 0, 0, 1);
  if (!view) {
    const level = clamp(detect?.level || 0, 0, 1);
    const visible = level > 0.01;
    const dc = detectColor(level);
    return {
      visible,
      mode: /** @type {'hidden' | 'detect' | 'pursuit' | 'cooldown'} */ (visible ? 'detect' : 'hidden'),
      leftFill: level,
      rightFill: level,
      leftColor: dc.color,
      leftTrack: dc.track,
      rightColor: dc.color,
      rightTrack: dc.track,
      coolFill: 0,
      coolWidth: STATUS_RING.width,
      coolOpacity: 0,
      breathing: false,
      upperLeftText: level > STATUS_RING.watchThreshold ? 'WATCHED' : '',
      upperLeftTone: /** @type {'amber' | 'busted' | 'cooldown' | 'hidden' | ''} */ (level > STATUS_RING.watchThreshold ? 'amber' : ''),
      lowerRightText: '',
      hideStrength: 1,
    };
  }

  const state = view.state || 'pursuit';
  const isCooldown = state === 'cooldown';
  const isTerminal = state === 'busted' || state === 'escaped';
  const bustFill = clamp(view.bust || 0, 0, 1);
  const evadeFill = clamp(view.evade || 0, 0, 1);
  const coolFill = clamp(view.cooldown || 0, 0, 1);
  const hideStrength = Number(view.hide?.strength ?? 1);
  const breathing = isCooldown && hideStrength > 1;
  const coolActive = isCooldown || blend > 0.001;
  const showCoolLabel = isCooldown || blend > 0.5;
  const coolWidth = lerp(STATUS_RING.width, STATUS_RING.coolWidth, blend);
  const coolOpacity = blend;

  let upperLeftText = '';
  /** @type {'amber' | 'busted' | 'cooldown' | 'hidden' | ''} */
  let upperLeftTone = '';
  let lowerRightText = '';

  if (showCoolLabel && !isTerminal) {
    upperLeftText = hiddenLabel(hideStrength);
    upperLeftTone = breathing ? 'hidden' : 'cooldown';
  } else if (isTerminal) {
    upperLeftText = state === 'busted' ? 'BUSTED' : '';
    upperLeftTone = state === 'busted' ? 'busted' : '';
    lowerRightText = state === 'escaped' ? 'ESCAPE' : '';
  } else {
    if (state === 'evading' && hideStrength > 1) {
      upperLeftText = hiddenLabel(hideStrength);
      upperLeftTone = 'hidden';
    } else {
      upperLeftText = 'BUSTED';
      upperLeftTone = 'busted';
    }
    lowerRightText = 'ESCAPE';
  }

  return {
    visible: true,
    mode: /** @type {'hidden' | 'detect' | 'pursuit' | 'cooldown'} */ (coolActive && isCooldown ? 'cooldown' : 'pursuit'),
    leftFill: bustFill,
    rightFill: evadeFill,
    leftColor: '#ff2b3d',
    leftTrack: 'rgba(255, 43, 61, 0.18)',
    rightColor: '#4ce07a',
    rightTrack: 'rgba(76, 224, 122, 0.18)',
    coolFill,
    coolWidth,
    coolOpacity,
    breathing,
    upperLeftText,
    upperLeftTone,
    lowerRightText,
    hideStrength,
  };
}

/**
 * The kinds whose icon should glitch between two layouts: units were destroyed (the tally rose) and
 * the kind's count fell. A unit that merely went home does not glitch.
 * @param {{ destroyed: number, kinds: { kind: string, n: number }[] } | null} prev
 * @param {{ destroyed: number, kinds: { kind: string, n: number }[] } | null} next
 * @returns {string[]}
 */
export function lostKinds(prev, next) {
  if (!prev || !next || next.destroyed <= prev.destroyed) return [];
  return next.kinds.filter((k, i) => k.n < (prev.kinds[i]?.n ?? 0)).map((k) => k.kind);
}

/**
 * The icons whose count rose between two layouts (reinforcements added under their symbols), by kind
 * id and `'heli'`.
 * @param {{ kinds: { kind: string, n: number }[], helis: number } | null} prev
 * @param {{ kinds: { kind: string, n: number }[], helis: number } | null} next
 * @returns {string[]}
 */
export function risenKinds(prev, next) {
  if (!prev || !next) return [];
  const out = next.kinds.filter((k, i) => k.n > (prev.kinds[i]?.n ?? 0)).map((k) => k.kind);
  if (next.helis > prev.helis) out.push('heli');
  return out;
}

/**
 * Pure layout / data formatting helper for unit tests and rendering.
 * @param {PursuitView | null} view
 */
export function layoutPursuit(view) {
  if (!view) return null;
  const state = view.state || 'pursuit';
  const stateText = state.toUpperCase();
  const heat = Math.max(1, Math.min(10, view.heat || 1));
  const isCooldown = state === 'cooldown';
  const isTerminal = state === 'busted' || state === 'escaped';

  const barType = isCooldown ? 'cooldown' : 'evade';
  const barFill = clamp(isCooldown ? view.cooldown : view.evade, 0, 1);
  const bustFill = clamp(view.bust || 0, 0, 1);
  const showBust = bustFill > 0;

  const bountyText = yen(view.bounty);
  const timeText = pursuitClockText(view.time || 0);
  const hideStrength = Number(view.hide?.strength ?? 1);
  const tier = tierFor(heat);
  const tColor = tierColor(heat);

  return {
    state,
    stateText,
    heat,
    tier,
    tierColor: tColor,
    barType,
    barFill,
    bustFill,
    showBust,
    isCooldown,
    units: view.units || 0,
    heli: !!view.heli,
    helis: Math.max(0, Math.min(99, view.helis ?? (view.heli ? 1 : 0))),
    nearby: view.nearby || 0,
    destroyed: view.disabled || 0,
    destroyedText: String(Math.min(99, view.disabled || 0)),
    kinds: KIND_ROW.map((kind) => {
      const n = Math.max(0, view.byKind?.[kind] ?? 0);
      const tiered = isTieredUnit(kind);
      return { kind, n, tier: tiered ? tier : 0, color: tiered ? tColor : '' };
    }),
    resupply: typeof view.resupply === 'number' ? { left: view.resupply, fill: clamp(view.resupply / RESUPPLY_SECONDS, 0, 1), text: clockText(view.resupply) } : null,
    fuel: view.heliFuel === 'low' || view.heliFuel === 'leaving' ? view.heliFuel : null,
    assignedText: view.assigned == null ? '--' : String(Math.max(0, Math.round(view.assigned))),
    reinforcements: !!view.reinforcements,
    /** The four numbers over the speedometer; null is not shown. */
    tally: {
      coming: typeof view.resupply === 'number' && view.coming ? view.coming : null,
      ready: view.assigned == null ? null : Math.max(0, Math.min(99, Math.round(view.assigned))),
      scene: Math.min(99, view.units || 0),
      kills: Math.min(99, view.disabled || 0),
    },
    bountyText,
    fineText: yen(view.report?.fine || 0),
    timeText,
    hideStrength,
    hiding: isCooldown && hideStrength > 1,
    isTerminal,
  };
}

const HELI_ICON = '<svg viewBox="0 0 24 14" aria-hidden="true"><path d="M2 2h20M12 2v3"/><path d="M6 7c0-1.5 2-2.5 6-2.5s6 1 6 3.5-2 3-6 3H8z"/><path d="M18 7.5h5M22 6v3M9 11.5v2M14 11.5v2M7 13.5h9"/></svg>';
const FUEL_ICON = '<svg viewBox="0 0 16 18" aria-hidden="true"><path d="M2 17V3a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 11 3v14M1 17h11M4 4.5h5v4H4zM11 6l2.5 1.5v5a1.2 1.2 0 0 0 2.4 0V6L13.5 3.5"/></svg>';
const KIND_ICONS = {
  police: '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M11 2.2h3v1.4h-3z"/><path class="r" d="M14 2.2h3v1.4h-3z"/><path d="M2 11V8l4-1 3-3.4h9l4 3.4 4 1v3z"/><circle cx="8" cy="11.4" r="2"/><circle cx="20" cy="11.4" r="2"/></svg>',
  'police-fast': '<svg viewBox="0 0 28 14" aria-hidden="true"><path d="M2 11V8l4-1 3-3.4h9l4 3.4 4 1v3z"/><path class="r" d="M23 8h2v1.2h-2z"/><circle cx="8" cy="11.4" r="2"/><circle cx="20" cy="11.4" r="2"/></svg>',
  'police-int': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M12 3.6h2.4v1.2H12z"/><path class="r" d="M14.4 3.6h2.4v1.2h-2.4z"/><path d="M1.5 11.2V9.4l5-1.6 4-3h7l5.5 3 3.5 1v2.4z"/><circle cx="7.5" cy="11.5" r="1.9"/><circle cx="21" cy="11.5" r="1.9"/></svg>',
  'police-muscle': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M13 2.6h2.6v1.3H13z"/><path class="r" d="M15.6 2.6h2.6v1.3h-2.6z"/><path d="M1.5 11.4V7.2l6-0.6 4-2.7h7l3 2.8 5.2 0.7v4z"/><circle cx="7.6" cy="11.5" r="2.2"/><circle cx="21" cy="11.5" r="2.2"/></svg>',
  'police-heavy': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M10 0.8h3.5v1.4H10z"/><path class="r" d="M13.5 0.8H17v1.4h-3.5z"/><path d="M2 11.4V6.5l3-0.5 2-3.6h13l3 3.6 3 0.5v4.9z"/><circle cx="8" cy="11.6" r="2.2"/><circle cx="20" cy="11.6" r="2.2"/></svg>',
  'police-swat': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M14.5 1.4h2.5v1.2h-2.5z"/><path class="r" d="M17 1.4h2.5v1.2H17z"/><path d="M9.5 1.2h4l1.2-0.7v2.4l-1.2-0.7h-4z"/><path d="M2 11.4V3h15l3.2 3.2h3.4l2.4 5.2h-2.5l-1-1.2H2z"/><circle cx="7.4" cy="11.6" r="2.2"/><circle cx="19.6" cy="11.6" r="2.2"/></svg>',
  'police-gt': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M9.6 3.5h2v1.1h-2z"/><path class="r" d="M11.6 3.5h2v1.1h-2z"/><path class="r" d="M14.6 3.5h2v1.1h-2z"/><path class="b" d="M16.6 3.5h2v1.1h-2z"/><path d="M1.2 6.8h3.4l-0.6 1.6h-2.8zM1.6 11.2V8.8l5-1.4 3.6-2.8h7.4l4.8 2.8 4.4 1.1v2.7z"/><circle cx="7.6" cy="11.5" r="2"/><circle cx="21" cy="11.5" r="2"/></svg>',
  'police-stealth': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="d" d="M1.2 11.2V9.2l7-1.4 4.4-2.6h5.6l6.2 2.9 2.4 1.1v2z"/><path class="b" d="M23.6 9.3h1.6v1h-1.6z"/><path class="r" d="M25.2 9.3h1.5v1h-1.5z"/><circle cx="7.6" cy="11.5" r="1.9"/><circle cx="21" cy="11.5" r="1.9"/></svg>',
  'police-apc': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M17.5 2.4h2.2v1.1h-2.2z"/><path class="r" d="M19.7 2.4h2.2v1.1h-2.2z"/><path d="M9 3.6V1.8h5.5v0.8h5.2v1H14.5v0.6H9z"/><path d="M1.6 11.2l1.2-6.8h18.4l5.4 3.4-1.2 3.4z"/><circle cx="6.2" cy="11.6" r="2"/><circle cx="14" cy="11.6" r="2"/><circle cx="21.6" cy="11.6" r="2"/></svg>',
  'police-shogun': '<svg viewBox="0 0 28 14" aria-hidden="true"><path class="b" d="M11.6 2.8h2.6v1.2h-2.6z"/><path class="r" d="M14.2 2.8h2.6v1.2h-2.6z"/><path class="g" d="M1.2 6.6h3.6l-0.6 1.6h-3z"/><path d="M1.6 11.2V8.6l5-1.4 3.6-3h7.6l4.8 3 4.2 1.1v2.9z"/><path class="g" d="M2.2 9.4h23.8v1.2H2.2z"/><circle cx="7.6" cy="11.5" r="2"/><circle cx="21" cy="11.5" r="2"/></svg>',
};

const HEX_POINTS = '20,2.37 37,12.19 37,31.81 20,41.63 3,31.81 3,12.19';

const CAR_D = 'M3 17v-4l5-1.5 3.5-4.5h9l4 4.5 4.5 1.5v4z';
const WHEELS = '<circle cx="9.5" cy="17.4" r="2.3" /><circle cx="22.5" cy="17.4" r="2.3" />';

/** The police in numbers, from left to right: what comes, what waits, what is here, what is no more. Each has its color in style.css. */
const TALLIES = [
  { id: 'coming', label: 'COMING', icon: `<path d="${CAR_D}" />${WHEELS}<path class="x" d="M16 -9v10M11 -4h10" />` },
  { id: 'ready', label: 'READY', icon: `<path d="${CAR_D}" />${WHEELS}<path class="x" d="M5 -3l11 5 11 -5" />` },
  { id: 'scene', label: 'ON SCENE', icon: `<path d="${CAR_D}" />${WHEELS}<path class="b" d="M10 -1h5.4v5H10z" /><path class="r" d="M16.6 -1H22v5h-5.4z" />` },
  { id: 'kills', label: 'WRECKED', icon: `<path d="${CAR_D}" />${WHEELS}<path class="x" d="M9 2.5l14 12M23 2.5L9 14.5" />` },
];

/** @param {(typeof TALLIES)[number]} t */
const tallyHtml = ({ id, label, icon }) => `
      <div class="ph-count ph-${id}" aria-label="${label}">
        <em class="heavy">0</em>
        <span class="ph-hex"><svg viewBox="0 0 40 44" aria-hidden="true">
          <polygon class="ph-hex-back" points="${HEX_POINTS}" />
          <polygon class="ph-hex-burst" points="${HEX_POINTS}" />
          <polygon class="ph-hex-rim" points="${HEX_POINTS}" pathLength="1" />
          <g class="ph-hex-car" transform="translate(8.8, 15.2) scale(0.7)">${icon}</g>
        </svg></span>
        <small>${label}</small>
      </div>`;

/**
 * Mounts the pursuit HUD into `parent` (and attaches the status ring to `#hud .mapslot` when present so it shares the
 * map's motion).
 * @param {HTMLElement} parent
 * @returns {{ update: (view: PursuitView | null, dt: number, detect?: { level: number } | null) => void, hide: () => void, el: HTMLElement }}
 */
export function pursuitHud(parent) {
  const geom = statusRingGeometry();
  const el = document.createElement('div');
  el.id = 'pursuit-hud';
  el.style.display = 'none';
  el.innerHTML = `
    <div class="ph-police bow-b">
      <div class="ph-resupply">
        <div class="ph-rs-row">
          <div class="ph-rs-bar"><i></i></div>
          <span class="ph-rs-time heavy"></span>
        </div>
        <div class="ph-rs-label">REINFORCEMENTS</div>
      </div>
      <div class="ph-kinds">${KIND_ROW.map((k) => `<span class="ph-kind" data-kind="${k}">${KIND_ICONS[k]}<em class="heavy">0</em></span>`).join('')}<span class="ph-kind ph-heli-count">${HELI_ICON}<span class="ph-fuel">${FUEL_ICON}</span><em class="heavy">0</em></span></div>
    </div>
  `;
  parent.appendChild(el);

  const ringWrap = document.createElement('div');
  ringWrap.className = 'mm-status-wrap';
  ringWrap.style.display = 'none';
  ringWrap.innerHTML = `
    <svg class="mm-status-svg" viewBox="0 0 ${STATUS_RING.size} ${STATUS_RING.size}" width="${STATUS_RING.size}" height="${STATUS_RING.size}" aria-hidden="true">
      <path class="mm-arc-track mm-left-track" d="${geom.leftD}" />
      <path class="mm-arc-fill mm-left-fill" d="${geom.leftD}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" />
      <path class="mm-arc-track mm-right-track" d="${geom.rightD}" />
      <path class="mm-arc-fill mm-right-fill" d="${geom.rightD}" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" />
      <g class="mm-cool-group">
        <circle class="mm-cool-track" cx="${geom.cx}" cy="${geom.cy}" r="${geom.radius}" />
        <circle class="mm-cool-fill" cx="${geom.cx}" cy="${geom.cy}" r="${geom.radius}" transform="rotate(-90 ${geom.cx} ${geom.cy})" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" />
      </g>
    </svg>
    <div class="mm-label mm-label-ul heavy"></div>
    <div class="mm-label mm-label-lr heavy"></div>
  `;
  const mapSlot = typeof parent.querySelector === 'function' ? /** @type {HTMLElement | null} */ (parent.querySelector('.mapslot')) : null;
  if (mapSlot) {
    mapSlot.appendChild(ringWrap);
  } else {
    ringWrap.classList.add('standalone', 'bow-bl');
    el.appendChild(ringWrap);
  }

  const rightEl = document.createElement('div');
  rightEl.className = 'ph-right';
  rightEl.style.display = 'none';
  rightEl.innerHTML = `
    <div class="ph-bounty-block">
      <div class="ph-bounty-val heavy">¥ 0</div>
      <div class="ph-bounty-lbl">WANTED VALUE</div>
    </div>
    <div class="ph-tally">${TALLIES.map(tallyHtml).join('')}</div>
    <div class="ph-time">00:00:00</div>
  `;
  // Over the speedometer, but not in it: its numbers must stay readable when the dial shakes.
  rightEl.classList.add('standalone', 'bow-br');
  el.appendChild(rightEl);

  const q = (root, sel) => /** @type {HTMLElement} */ (root.querySelector(sel));
  const policeEl = q(el, '.ph-police');
  const bountyEl = q(rightEl, '.ph-bounty-val');
  const timeEl = q(rightEl, '.ph-time');
  const tallyEls = TALLIES.map(({ id }) => {
    const root = q(rightEl, `.ph-${id}`);
    return { id, root, num: q(root, 'em'), burst: q(root, '.ph-hex-burst'), was: /** @type {number | null} */ (null) };
  });
  const comingRim = q(rightEl, '.ph-coming .ph-hex-rim');
  const kindEls = KIND_ROW.map((k) => /** @type {HTMLElement} */ (el.querySelector(`.ph-kind[data-kind="${k}"]`)));
  const heliCountEl = q(el, '.ph-heli-count');
  const fuelEl = q(el, '.ph-fuel');
  const resupplyEl = q(el, '.ph-resupply');
  const rsFill = q(el, '.ph-rs-bar i');
  const rsTime = q(el, '.ph-rs-time');

  const leftTrack = /** @type {SVGPathElement} */ (ringWrap.querySelector('.mm-left-track'));
  const leftFill = /** @type {SVGPathElement} */ (ringWrap.querySelector('.mm-left-fill'));
  const rightTrack = /** @type {SVGPathElement} */ (ringWrap.querySelector('.mm-right-track'));
  const rightFill = /** @type {SVGPathElement} */ (ringWrap.querySelector('.mm-right-fill'));
  const coolGroup = /** @type {SVGGElement} */ (ringWrap.querySelector('.mm-cool-group'));
  const coolTrack = /** @type {SVGCircleElement} */ (ringWrap.querySelector('.mm-cool-track'));
  const coolFill = /** @type {SVGCircleElement} */ (ringWrap.querySelector('.mm-cool-fill'));
  const ulLabel = q(ringWrap, '.mm-label-ul');
  const lrLabel = q(ringWrap, '.mm-label-lr');

  const cells = [...kindEls, heliCountEl];
  const CELL_IDS = [...KIND_ROW, 'heli'];
  for (const cell of cells) {
    cell.addEventListener?.('animationend', (e) => {
      if (e.target === cell) cell.classList.remove('glitch');
      else /** @type {HTMLElement} */ (e.target).classList.remove('pop');
    });
  }
  for (const { root, burst } of tallyEls) {
    root.addEventListener?.('animationend', () => root.classList.remove('bump'));
    burst.addEventListener?.('animationend', () => burst.classList.remove('go'));
  }
  fuelEl.addEventListener?.('animationend', () => fuelEl.classList.remove('pop-in'));
  leftFill.addEventListener?.('animationend', () => leftFill.classList.remove('flash'));
  rightFill.addEventListener?.('animationend', () => rightFill.classList.remove('flash'));

  let shownBounty = 0;
  const icons = cells.map(() => ({ in: false, zero: 0 }));
  /** @type {ReturnType<typeof layoutPursuit>} */
  let prev = null;
  let rsFade = 0;
  let fuelWas = null;
  let coolBlend = 0;
  let prevLeftFill = 0;
  let prevRightFill = 0;
  let prevRingMode = 'hidden';

  /** Plays a CSS animation again from the start. @param {Element} node @param {string} cls */
  const play = (node, cls) => {
    node.classList.remove(cls);
    void /** @type {HTMLElement} */ (node).offsetWidth;
    node.classList.add(cls);
  };

  /** @param {boolean} on */
  const setParentClass = (cls, on) => {
    parent.classList?.toggle?.(cls, on);
  };

  const clear = () => {
    for (const node of [el, policeEl, rightEl]) node.style.display = 'none';
    for (const cls of ['in-pursuit', 'ph-police-on', 'ph-resupply-on']) setParentClass(cls, false);
  };

  /** Out of the picture, with everything it knows kept: for the map and the pause, after which the bounty counted up from nothing. */
  const hide = () => {
    clear();
    ringWrap.style.display = 'none';
  };

  /**
   * @param {PursuitView | null} view the pursuit, or null when there is none
   * @param {number} dt
   * @param {{ level: number } | null} [detect] the detection ring before a pursuit
   */
  function update(view, dt, detect = null) {
    const stepDt = dt > 0 ? dt : 0;
    const layout = layoutPursuit(view);

    const targetCool = layout && layout.isCooldown ? 1 : 0;
    if (stepDt > 0) {
      const rate = stepDt / COOLDOWN_TRANSITION;
      if (coolBlend < targetCool) coolBlend = Math.min(targetCool, coolBlend + rate);
      else if (coolBlend > targetCool) coolBlend = Math.max(targetCool, coolBlend - rate);
    } else {
      coolBlend = targetCool;
    }

    const ring = statusRingState(view, detect, coolBlend);
    ringWrap.style.display = ring.visible ? 'block' : 'none';
    if (ring.visible) {
      leftTrack.style.stroke = ring.leftTrack;
      leftFill.style.stroke = ring.leftColor;
      leftFill.setAttribute('stroke-dashoffset', (1 - ring.leftFill).toFixed(3));
      rightTrack.style.stroke = ring.rightTrack;
      rightFill.style.stroke = ring.rightColor;
      rightFill.setAttribute('stroke-dashoffset', (1 - ring.rightFill).toFixed(3));

      const halvesOp = (1 - ring.coolOpacity).toFixed(3);
      leftTrack.style.opacity = halvesOp;
      leftFill.style.opacity = halvesOp;
      rightTrack.style.opacity = halvesOp;
      rightFill.style.opacity = halvesOp;

      coolGroup.style.display = ring.coolOpacity > 0.001 ? '' : 'none';
      coolGroup.style.opacity = ring.coolOpacity.toFixed(3);
      coolGroup.classList.toggle('breathing', ring.breathing);
      coolTrack.setAttribute('stroke-width', ring.coolWidth.toFixed(2));
      coolFill.setAttribute('stroke-width', ring.coolWidth.toFixed(2));
      coolFill.setAttribute('stroke-dashoffset', (1 - ring.coolFill).toFixed(3));

      if (prevRingMode === ring.mode || (prevRingMode === 'pursuit' && ring.mode === 'cooldown')) {
        if (prevLeftFill < 0.999 && ring.leftFill >= 0.999) play(leftFill, 'flash');
        if (prevRightFill < 0.999 && ring.rightFill >= 0.999) play(rightFill, 'flash');
      }

      ulLabel.textContent = ring.upperLeftText;
      ulLabel.dataset.tone = ring.upperLeftTone;
      ulLabel.style.display = ring.upperLeftText ? 'block' : 'none';
      lrLabel.textContent = ring.lowerRightText;
      lrLabel.style.display = ring.lowerRightText ? 'block' : 'none';
    } else {
      leftFill.classList.remove('flash');
      rightFill.classList.remove('flash');
      coolGroup.classList.remove('breathing');
    }
    prevLeftFill = ring.leftFill;
    prevRightFill = ring.rightFill;
    prevRingMode = ring.mode;

    if (!layout) {
      clear();
      shownBounty = 0;
      prev = null;
      rsFade = 0;
      fuelWas = null;
      icons.forEach((_, i) => { icons[i] = { in: false, zero: 0 }; });
      for (const cell of cells) cell.classList.remove('in', 'none', 'glitch', 'fuel-low', 'fuel-out');
      resupplyEl.classList.remove('timed', 'closing');
      return;
    }

    el.style.display = 'block';
    const active = !layout.isTerminal;
    setParentClass('in-pursuit', active);
    policeEl.style.display = active ? 'block' : 'none';
    rightEl.style.display = active ? 'flex' : 'none';

    const target = view?.bounty || 0;
    shownBounty = stepDt > 0 ? shownBounty + (target - shownBounty) * Math.min(1, stepDt * 5) : target;
    if (Math.abs(target - shownBounty) < 1) shownBounty = target;
    bountyEl.textContent = yen(shownBounty);
    timeEl.textContent = layout.timeText;
    for (const t of tallyEls) {
      const n = layout.tally[/** @type {keyof typeof layout.tally} */ (t.id)];
      t.root.classList.toggle('off', n === null);
      if (n === t.was) continue;
      if (n !== null) t.num.textContent = `${t.id === 'coming' ? '+' : ''}${n}`;
      // Cars that arrive or fall are worth a look, cars that leave the yard one by one are not.
      if (prev && n !== null && n > (t.was ?? 0)) {
        play(t.root, 'bump');
        play(t.burst, 'go');
      }
      t.was = n;
    }
    comingRim.style.strokeDashoffset = String(1 - (layout.resupply?.fill ?? 1));

    [...layout.kinds.map((k) => k.n), layout.helis].forEach((n, i) => {
      icons[i] = iconStep(icons[i], n, stepDt);
      const cell = cells[i];
      /** @type {HTMLElement} */ (cell.querySelector('em')).textContent = String(n);
      cell.classList.toggle('in', icons[i].in);
      cell.classList.toggle('none', n === 0);
      if (i < layout.kinds.length) {
        const k = layout.kinds[i];
        cell.dataset.tier = String(k.tier);
        cell.style.setProperty('--tier', k.color);
      }
    });
    for (const kind of lostKinds(prev, layout)) play(kindEls[KIND_ROW.indexOf(kind)], 'glitch');
    for (const id of risenKinds(prev, layout)) play(/** @type {HTMLElement} */ (cells[CELL_IDS.indexOf(id)].querySelector('em')), 'pop');

    heliCountEl.classList.toggle('fuel-low', layout.fuel === 'low');
    heliCountEl.classList.toggle('fuel-out', layout.fuel === 'leaving');
    if (layout.fuel && !fuelWas) play(fuelEl, 'pop-in');
    fuelWas = layout.fuel;

    const clock = layout.resupply;
    if (clock) {
      rsFade = 0;
      rsFill.style.width = `${(clock.fill * 100).toFixed(1)}%`;
      rsTime.textContent = clock.text;
    } else if (prev?.resupply && active) {
      rsFade = RESUPPLY_FADE;
      rsFill.style.width = '0';
      rsTime.textContent = clockText(0);
    } else if (rsFade > 0) {
      rsFade = Math.max(0, rsFade - stepDt);
    }
    const rsOn = !!clock || rsFade > 0;
    resupplyEl.classList.toggle('timed', rsOn);
    resupplyEl.classList.toggle('closing', !clock && rsFade > 0);
    setParentClass('ph-police-on', active && icons.some((ic) => ic.in));
    setParentClass('ph-resupply-on', active && rsOn);

    prev = layout;
  }

  return { update, hide, el };
}
