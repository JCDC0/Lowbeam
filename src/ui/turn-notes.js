/**
 * Rally-style turn notes derived from a GPS route. Pure: no three.js, no DOM.
 * Produces a list of upcoming maneuvers with kind, meters along the route,
 * road name after the maneuver, and signed bend angle (positive = left).
 */

import { wrapAngle } from '../core/mathx.js';

/** Canonical order of turn arrow kinds, matching the `turn-sprites.js` atlas. */
export const TURN_KINDS = /** @type {const} */ ([
  'ahead',
  'bear-left',
  'bear-right',
  'left',
  'right',
  'sharp-left',
  'sharp-right',
  'uturn',
  'ramp',
  'goal',
]);

/** @typedef {(typeof TURN_KINDS)[number]} TurnKind */
/** @typedef {{ kind: TurnKind, at: number, meters: number, road: string, angle: number }} TurnNote */
/** @typedef {{ notes: TurnNote[], startTx: number, startTz: number, firstRoad: string }} TurnPlan */
/** @typedef {{ kind: TurnKind, meters: number, road: string, then: TurnKind | null }} ActiveTurn */

const MERGE_DIST = 18;
const THEN_DIST = 120;
const UTURN_HEADING = 2.15;
const START_CHECK_DIST = 45;

/** @param {string | undefined} name */
function cleanRoad(name) {
  return (name || '').trim().toUpperCase();
}

/**
 * Classifies a maneuver between two consecutive route segments.
 * Positive `angle` is a left turn (yaw increases left in Lowbeam).
 * @param {number} angle signed radians from outgoing tangent to incoming tangent
 * @param {{ roadId?: string, dir?: number, cls?: string }} prev
 * @param {{ roadId?: string, dir?: number, cls?: string, linkKind?: string }} next
 * @returns {TurnKind}
 */
export function classifyTurn(angle, prev, next) {
  const abs = Math.abs(angle);
  if ((prev.roadId && prev.roadId === next.roadId && prev.dir !== next.dir) || next.linkKind === 'uturn' || abs > 2.35) {
    return 'uturn';
  }
  if (next.linkKind === 'exit' || (next.cls === 'ramp' && prev.cls !== 'ramp')) {
    return 'ramp';
  }
  if (abs < 0.30) return 'ahead';
  if (abs < 0.90) return angle > 0 ? 'bear-left' : 'bear-right';
  if (abs < 2.05) return angle > 0 ? 'left' : 'right';
  return angle > 0 ? 'sharp-left' : 'sharp-right';
}

/** @param {TurnKind} kind */
function turnRank(kind) {
  if (kind === 'uturn' || kind === 'ramp') return 4;
  if (kind === 'sharp-left' || kind === 'sharp-right') return 3;
  if (kind === 'left' || kind === 'right') return 2;
  if (kind === 'bear-left' || kind === 'bear-right') return 1;
  return 0;
}

/**
 * Builds the maneuver list from a route produced by `routeTo` (or any polyline fallback).
 * @param {{ points?: [number, number][], length?: number, segs?: any[], startTx?: number, startTz?: number } | null | undefined} route
 * @returns {TurnPlan}
 */
export function buildTurnNotes(route) {
  /** @type {TurnNote[]} */
  const notes = [];
  if (!route) return { notes, startTx: 0, startTz: 1, firstRoad: '' };

  const totalLen = route.length ?? 0;
  let startTx = route.startTx ?? 0;
  let startTz = route.startTz ?? 1;
  let firstRoad = '';
  let lastRoad = '';

  const rawSegs = route.segs;
  if (rawSegs && rawSegs.length) {
    /** @type {any[]} */
    const runs = [];
    for (let i = 0; i < rawSegs.length; i++) {
      const seg = rawSegs[i];
      const len = (seg.endDist ?? 0) - (seg.startDist ?? 0);
      if (seg.linkKind === 'lane' && len < 0.05 && runs.length) continue;
      const prev = runs[runs.length - 1];
      if (prev && prev.roadId === seg.roadId && prev.dir === seg.dir) {
        prev.endDist = seg.endDist;
        prev.outTx = seg.outTx;
        prev.outTz = seg.outTz;
        if (!prev.roadName && seg.roadName) prev.roadName = seg.roadName;
        continue;
      }
      runs.push({
        roadId: seg.roadId,
        roadName: seg.roadName || seg.roadId || '',
        cls: seg.cls || 'street',
        dir: seg.dir ?? 1,
        linkKind: seg.linkKind || 'end',
        startDist: seg.startDist ?? 0,
        endDist: seg.endDist ?? 0,
        inTx: seg.inTx ?? 0,
        inTz: seg.inTz ?? 1,
        outTx: seg.outTx ?? 0,
        outTz: seg.outTz ?? 1,
      });
    }

    if (runs.length) {
      firstRoad = cleanRoad(runs[0].roadName);
      lastRoad = cleanRoad(runs[runs.length - 1].roadName);
      if (route.startTx === undefined && route.startTz === undefined) {
        startTx = runs[0].inTx;
        startTz = runs[0].inTz;
      }
      for (let i = 0; i < runs.length - 1; i++) {
        const a = runs[i];
        const b = runs[i + 1];
        const angle = wrapAngle(Math.atan2(b.inTx, b.inTz) - Math.atan2(a.outTx, a.outTz));
        const kind = classifyTurn(angle, a, b);
        const roadA = cleanRoad(a.roadName);
        const roadB = cleanRoad(b.roadName);
        if (kind === 'ahead' && roadA === roadB) continue;
        const at = a.endDist;
        const prevNote = notes[notes.length - 1];
        if (prevNote && at - prevNote.at < MERGE_DIST) {
          if (turnRank(kind) > turnRank(prevNote.kind)) {
            prevNote.kind = kind;
            prevNote.angle = angle;
          }
          if (roadB) prevNote.road = roadB;
          continue;
        }
        notes.push({ kind, at, meters: at, road: roadB || roadA, angle });
      }
    }
  } else if (route.points && route.points.length >= 3) {
    const pts = route.points;
    const n = pts.length;
    const cum = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    const dx0 = pts[1][0] - pts[0][0];
    const dz0 = pts[1][1] - pts[0][1];
    const l0 = Math.hypot(dx0, dz0) || 1;
    startTx = dx0 / l0;
    startTz = dz0 / l0;

    let bestI = -1;
    let bestAbs = 0;
    let bestAng = 0;
    for (let i = 1; i < n - 1; i++) {
      const a0 = pts[Math.max(0, i - 2)];
      const a1 = pts[i];
      const b1 = pts[Math.min(n - 1, i + 2)];
      const ax = a1[0] - a0[0];
      const az = a1[1] - a0[1];
      const bx = b1[0] - a1[0];
      const bz = b1[1] - a1[1];
      if (Math.hypot(ax, az) < 4 || Math.hypot(bx, bz) < 4) continue;
      const ang = wrapAngle(Math.atan2(bx, bz) - Math.atan2(ax, az));
      const abs = Math.abs(ang);
      if (abs > 0.55) {
        if (bestI < 0 || cum[i] - cum[bestI] < 30) {
          if (abs > bestAbs) {
            bestI = i;
            bestAbs = abs;
            bestAng = ang;
          }
        } else {
          notes.push({
            kind: classifyTurn(bestAng, {}, {}),
            at: cum[bestI],
            meters: cum[bestI],
            road: '',
            angle: bestAng,
          });
          bestI = i;
          bestAbs = abs;
          bestAng = ang;
        }
      } else if (bestI >= 0 && cum[i] - cum[bestI] >= 25) {
        notes.push({
          kind: classifyTurn(bestAng, {}, {}),
          at: cum[bestI],
          meters: cum[bestI],
          road: '',
          angle: bestAng,
        });
        bestI = -1;
        bestAbs = 0;
        bestAng = 0;
      }
    }
    if (bestI >= 0) {
      notes.push({
        kind: classifyTurn(bestAng, {}, {}),
        at: cum[bestI],
        meters: cum[bestI],
        road: '',
        angle: bestAng,
      });
    }
  }

  notes.push({
    kind: 'goal',
    at: totalLen,
    meters: totalLen,
    road: lastRoad || 'DESTINATION',
    angle: 0,
  });

  return { notes, startTx, startTz, firstRoad };
}

/**
 * Selects the active turn note for the car's current distance `along` the route.
 * Pass `out` to avoid per-frame object allocations.
 * @param {TurnPlan | null | undefined} plan
 * @param {number} along
 * @param {number} [carYaw]
 * @param {ActiveTurn} [out]
 * @returns {ActiveTurn | null}
 */
export function nextTurn(plan, along, carYaw, out) {
  if (!plan || !plan.notes || !plan.notes.length) return null;
  const notes = plan.notes;
  let idx = -1;
  for (let i = 0; i < notes.length; i++) {
    if (notes[i].at >= along - 8) {
      idx = i;
      break;
    }
  }
  if (idx < 0) idx = notes.length - 1;
  const note = notes[idx];

  const target = out ?? { kind: 'goal', meters: 0, road: '', then: null };

  if (along < START_CHECK_DIST && typeof carYaw === 'number' && Number.isFinite(carYaw)) {
    const startYaw = Math.atan2(plan.startTx, plan.startTz);
    if (Math.abs(wrapAngle(startYaw - carYaw)) > UTURN_HEADING) {
      target.kind = 'uturn';
      target.meters = 0;
      target.road = plan.firstRoad || 'TURN AROUND';
      target.then = note.kind !== 'ahead' && note.at - along <= 220 ? note.kind : null;
      return target;
    }
  }

  target.kind = note.kind;
  target.meters = Math.max(0, note.at - along);
  target.road = note.road;
  const next = notes[idx + 1];
  target.then = next && next.kind !== 'ahead' && next.at - note.at <= THEN_DIST ? next.kind : null;
  return target;
}

/**
 * Formats a distance to the next maneuver for the top turn panel.
 * @param {number} meters
 * @returns {string}
 */
export function formatTurnDist(meters) {
  const m = Math.max(0, meters || 0);
  if (m < 15) return 'NOW';
  if (m < 50) return `${Math.round(m / 5) * 5} M`;
  if (m < 200) return `${Math.round(m / 10) * 10} M`;
  if (m < 1000) return `${Math.round(m / 20) * 20} M`;
  return `${(m / 1000).toFixed(1)} KM`;
}
