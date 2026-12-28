/**
 * HUD waypoint distance readout under the minimap, plus the top-center rally-style
 * next-turn panel with beveled arrow sprite, distance, road name and optional follow-up icon.
 */

import { buildTurnNotes, formatTurnDist, nextTurn } from './turn-notes.js';
import { TURN_COLS, TURN_ROWS, turnAtlasUrl, turnSpritePos } from './turn-sprites.js';

/** @param {HTMLElement} ui */
export function routeHud(ui) {
  const el = document.createElement('div');
  el.className = 'route-hud bow-bl';
  ui.appendChild(el);

  const turnEl = document.createElement('div');
  const hasTurnDom = turnEl !== el && typeof turnEl.appendChild === 'function' && typeof turnEl.classList?.toggle === 'function';
  /** @type {HTMLElement | null} */
  let sprEl = null;
  /** @type {HTMLElement | null} */
  let distEl = null;
  /** @type {HTMLElement | null} */
  let roadEl = null;
  /** @type {HTMLElement | null} */
  let thenEl = null;

  if (hasTurnDom) {
    turnEl.className = 'turn-hud bow-t';
    sprEl = document.createElement('i');
    sprEl.className = 'turn-spr';
    sprEl.setAttribute?.('aria-hidden', 'true');
    const infoEl = document.createElement('div');
    infoEl.className = 'turn-info';
    distEl = document.createElement('div');
    distEl.className = 'turn-dist heavy';
    roadEl = document.createElement('div');
    roadEl.className = 'turn-road';
    infoEl.appendChild(distEl);
    infoEl.appendChild(roadEl);
    thenEl = document.createElement('i');
    thenEl.className = 'turn-then';
    thenEl.setAttribute?.('aria-hidden', 'true');
    turnEl.appendChild(sprEl);
    turnEl.appendChild(infoEl);
    turnEl.appendChild(thenEl);
    ui.appendChild(turnEl);

    const atlas = turnAtlasUrl();
    const bgSize = `${TURN_COLS * 100}% ${TURN_ROWS * 100}%`;
    if (atlas) {
      sprEl.style.backgroundImage = `url("${atlas}")`;
      sprEl.style.backgroundSize = bgSize;
      thenEl.style.backgroundImage = `url("${atlas}")`;
      thenEl.style.backgroundSize = bgSize;
    }
  }

  let arrivedTimer = 0;
  let wasArrived = false;
  let shown = true;
  /** @type {any} */
  let lastRoute = null;
  /** @type {import('./turn-notes.js').TurnPlan | null} */
  let plan = null;
  /** @type {import('./turn-notes.js').ActiveTurn} */
  const active = { kind: 'goal', meters: 0, road: '', then: null };

  let lastDistText = '';
  let lastTurnOn = false;
  let lastKind = '';
  let lastTurnDist = '';
  let lastRoad = '';
  let lastThen = '';
  let lastNear = false;

  function hideTurn() {
    if (!hasTurnDom || !lastTurnOn) return;
    lastTurnOn = false;
    lastNear = false;
    lastKind = '';
    turnEl.classList.remove('on', 'uturn', 'goal', 'near');
  }

  return {
    el,
    turnEl: hasTurnDom ? turnEl : null,
    /**
     * @param {import('./route.js').RouteTracker | null} tracker
     * @param {number} [dt]
     * @param {{ showTurn?: boolean, carYaw?: number }} [opts]
     */
    update(tracker, dt = 1 / 60, opts = {}) {
      if (!tracker) {
        if (lastDistText) {
          lastDistText = '';
          el.textContent = '';
          el.classList.remove('on', 'arrived');
        }
        hideTurn();
        return;
      }

      if (tracker.arrived) {
        if (!wasArrived) {
          wasArrived = true;
          arrivedTimer = 3.0;
        }
      } else if (tracker.destination) {
        wasArrived = false;
        arrivedTimer = 0;
      }

      if (arrivedTimer > 0) {
        arrivedTimer -= dt;
        if (lastDistText !== 'ARRIVED') {
          lastDistText = 'ARRIVED';
          el.textContent = 'ARRIVED';
          el.classList.add('on', 'arrived');
        }
        hideTurn();
        return;
      }

      if (tracker.route && tracker.destination) {
        const d = tracker.distance;
        const text = d >= 1000 ? `${(d / 1000).toFixed(1)} KM` : `${Math.round(d)} M`;
        if (lastDistText !== text) {
          lastDistText = text;
          el.textContent = text;
          el.classList.remove('arrived');
          el.classList.add('on');
        }
      } else if (tracker.destination) {
        if (lastDistText !== 'NO ROUTE') {
          lastDistText = 'NO ROUTE';
          el.textContent = 'NO ROUTE';
          el.classList.remove('arrived');
          el.classList.add('on');
        }
        hideTurn();
        return;
      } else {
        if (lastDistText) {
          lastDistText = '';
          el.textContent = '';
          el.classList.remove('on', 'arrived');
        }
        hideTurn();
        return;
      }

      const allowTurn = hasTurnDom && shown && (opts.showTurn ?? true);
      if (!allowTurn || !sprEl || !distEl || !roadEl || !thenEl) {
        hideTurn();
        return;
      }

      if (tracker.route !== lastRoute) {
        lastRoute = tracker.route;
        plan = tracker.route ? buildTurnNotes(tracker.route) : null;
      }

      const note = nextTurn(plan, tracker.along ?? 0, opts.carYaw, active);
      if (!note) {
        hideTurn();
        return;
      }

      if (!lastTurnOn) {
        lastTurnOn = true;
        turnEl.classList.add('on');
      }
      if (note.kind !== lastKind) {
        lastKind = note.kind;
        sprEl.style.backgroundPosition = turnSpritePos(note.kind);
        turnEl.classList.toggle('uturn', note.kind === 'uturn');
        turnEl.classList.toggle('goal', note.kind === 'goal');
      }
      const near = note.meters < 45;
      if (near !== lastNear) {
        lastNear = near;
        turnEl.classList.toggle('near', near);
      }
      const tDist = formatTurnDist(note.meters);
      if (tDist !== lastTurnDist) {
        lastTurnDist = tDist;
        distEl.textContent = tDist;
      }
      if (note.road !== lastRoad) {
        lastRoad = note.road;
        roadEl.textContent = note.road;
      }
      const thenKey = note.then || '';
      if (thenKey !== lastThen) {
        lastThen = thenKey;
        if (thenKey) {
          thenEl.style.backgroundPosition = turnSpritePos(/** @type {import('./turn-notes.js').TurnKind} */ (thenKey));
          thenEl.classList.add('on');
        } else {
          thenEl.classList.remove('on');
        }
      }
    },
    /**
     * @param {boolean} on
     * @param {boolean} [showTurn]
     */
    show(on, showTurn = on) {
      shown = showTurn;
      el.style.display = on ? '' : 'none';
      if (hasTurnDom) turnEl.style.display = on && showTurn ? '' : 'none';
      if (!showTurn) hideTurn();
    },
  };
}
