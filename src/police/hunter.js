/**
 * The hunter helicopter's pursuit brain. Pure, no three.js, no DOM: cycles through
 * `stalk` -> `pass` -> `run` -> `break`, flies low along the road only when the corridor is clear
 * at -7, 0 and +7 m across now and 1.2 s ahead, drops lines of mines that always leave one lane
 * free, circles slow targets at 30 m / 18 m/s / 14 m, and breaks off for 6 s when EMP-blinded.
 *
 * Frame matches heli.js: yaw 0 faces +Z, forward is (sin yaw, cos yaw), left is (cos yaw, -sin yaw).
 */

import { planAirStrip } from './air-strip.js';
import { GUNSHIP } from './gunship.js';
import { TAU, clamp, wrapAngle } from '../core/mathx.js';
import { makeRng } from '../core/rng.js';
import { walkForward } from './carrier.js';
import { clearLine } from './sight.js';

/** Exact flight, phase, corridor and mine-line parameters for the hunter helicopter. */
export const HUNTER = {
  minSpeed: 16,
  stalkBehind: 26,
  stalkSide: 14,
  stalkHeight: 15,
  weaveSpan: 8,
  weavePeriod: 3.2,
  stalkMin: 3,
  stalkMax: 5,
  stalkMinH5: 2,
  stalkMaxH5: 3.5,
  stalkArrive: 35,
  locateReach: 12,
  passSide: 9,
  passHeight: 12,
  passBonus: 26,
  passLead: 1.6,
  passMin: 55,
  passMax: 80,
  passPitchBias: 0.16,
  runHeight: 9,
  runBonus: 4,
  runMinSpeed: 18,
  mineEvery: 0.28,
  minesByHeat: /** @type {Record<number, number>} */ ({ 3: 5, 4: 6, 5: 7, 6: 7, 7: 8, 8: 9, 9: 9, 10: 10 }),
  freeHoldDist: 25,
  edgeInset: 0.45,
  breakRadius: 60,
  breakMinByHeat: /** @type {Record<number, number>} */ ({ 3: 5, 4: 3.5, 5: 2.5, 6: 2.2, 7: 2, 8: 1.6, 9: 1.4, 10: 1.2 }),
  breakProbe: 80,
  climb: 18,
  descend: 12,
  vAccel: 36,
  rollMax: 0.75,
  pitchMax: 0.45,
  rollGain: 0.055,
  pitchGain: 0.04,
  corridorOffsets: /** @type {readonly number[]} */ ([-7, 0, 7]),
  corridorLook: 1.2,
  corridorStep: 0.1,
  groundPad: 2,
  /** How far its skids hang under its middle: they went through a ridge that the middle passed over. */
  belly: 1.5,
  slowSpeed: 12,
  orbitR: 30,
  orbitV: 18,
  orbitH: 14,
  orbitMineEvery: 2.5,
  /** Nearest and farthest from a player who stands that a mine falls (m). */
  orbitMineMin: 9,
  orbitMineMax: 45,
  /** A mine falls from the belly: only with the road's middle of its lane within `under` m of it and `over` m below. A run that is `lost` s without that ends. */
  under: 8,
  over: 25,
  lost: 1.2,
  /** From this heat on every second run lays a spike strip, `stripAhead` m before the player at least. */
  stripHeat: 4,
  stripAhead: 40,
  empAbortTime: 6,
  fallTime: 0.55,
  armTime: 0.35,
  mineLife: 11,
};

/** @typedef {'stalk' | 'pass' | 'run' | 'break'} HunterPhase */
/**
 * @typedef {{ freeIndex: number, freeSide: 1 | -1, lastS: number }} MineLaneEntry
 * @typedef {{
 *   phase: HunterPhase,
 *   phaseTime: number,
 *   stalkWait: number,
 *   sideSign: 1 | -1,
 *   breakSide: 1 | -1,
 *   breakMin: number,
 *   empCooldown: number,
 *   minesLeft: number,
 *   load: 'mines' | 'strip' | 'missile',
 *   gunship: boolean,
 *   turns: number,
 *   aim: number,
 *   orbitDrops: number,
 *   lostFor: number,
 *   mineTimer: number,
 *   mineAlt: number,
 *   orbitTimer: number,
 *   orbiting: boolean,
 *   runCount: number,
 *   runLane: any,
 *   runS: number,
 *   passLane: any,
 *   passS: number,
 *   mineLanes: Map<string, MineLaneEntry>,
 *   rng: { next: () => number },
 * }} HunterState
 * @typedef {{
 *   locate: (x: number, z: number, yaw: number, y?: number, reach?: number) => { lane: any, s: number } | null,
 *   sample: (lane: any, s: number, out: any) => any,
 *   next: (lane: any) => any,
 *   siblings: (lane: any) => any[],
 * }} HunterRoad
 */

const _buf = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
const _buf2 = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
const _cBuf = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
const _cBuf2 = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };

/**
 * Creates per-helicopter hunter state with deterministic randomness.
 * @param {number} [slot]
 * @param {(() => number) | null} [rand]
 * @param {boolean} [gunship]
 * @returns {HunterState}
 */
export function createHunterState(slot = 0, rand = null, gunship = false) {
  const rng = rand ? { next: rand } : makeRng(4109 + slot * 97);
  return {
    phase: 'stalk',
    phaseTime: 0,
    stalkWait: 3.5,
    sideSign: slot % 2 ? -1 : 1,
    breakSide: slot % 2 ? -1 : 1,
    breakMin: HUNTER.breakMinByHeat[3],
    empCooldown: 0,
    minesLeft: 0,
    load: gunship ? GUNSHIP.loads[slot % 2 ? 0 : 2] : 'mines',
    gunship,
    turns: 0,
    aim: 0,
    orbitDrops: 0,
    lostFor: 0,
    mineTimer: 0,
    mineAlt: 0,
    orbitTimer: HUNTER.orbitMineEvery,
    orbiting: false,
    runCount: 0,
    runLane: null,
    runS: 0,
    passLane: null,
    passS: 0,
    mineLanes: new Map(),
    rng,
  };
}

/** @param {number} heat @param {{ next: () => number }} rng */
function pickStalkWait(heat, rng) {
  if (heat >= 5) return HUNTER.stalkMinH5 + rng.next() * (HUNTER.stalkMaxH5 - HUNTER.stalkMinH5);
  return HUNTER.stalkMin + rng.next() * (HUNTER.stalkMax - HUNTER.stalkMin);
}

/** @param {number} heat */
function minesForHeat(heat) {
  const h = Math.max(3, Math.min(10, Math.floor(heat || 3)));
  return HUNTER.minesByHeat[h];
}

/** @param {number} heat */
function breakMinForHeat(heat) {
  const h = Math.max(3, Math.min(10, Math.floor(heat || 3)));
  return HUNTER.breakMinByHeat[h];
}

/** @param {number} a @param {number} b @param {any} lane */
function arcDist(a, b, lane) {
  const d = Math.abs(a - b);
  if (lane?.closed && lane.length > 0) return Math.min(d, lane.length - d);
  return d;
}

/**
 * Picks a mine drop point on the player's side of the road that always keeps one lane free
 * (or at least 1.5 m clear beside the mine on a one-lane road) and never swaps the free lane
 * within `HUNTER.freeHoldDist` meters.
 * @param {any[]} siblings
 * @param {any} lane
 * @param {number} s
 * @param {(lane: any, s: number, out: any) => any} sample
 * @param {Map<string, MineLaneEntry>} mineLanes
 * @param {number} altIndex
 * @param {number} [preferFree]
 * @returns {{ x: number, y: number, z: number, lane: any, freeIndex: number, edgeOffset: number }}
 */
export function pickMineLane(siblings, lane, s, sample, mineLanes, altIndex, preferFree = 0) {
  const list = (siblings && siblings.length ? [...siblings] : [lane]).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const key = `${lane.road?.id ?? lane.id ?? 'r'}:${lane.dir ?? 1}`;
  let entry = mineLanes.get(key);
  if (!entry) {
    entry = {
      freeIndex: list.length >= 2 ? (list[Math.abs(preferFree) % list.length].index ?? 0) : -1,
      freeSide: preferFree % 2 === 0 ? 1 : -1,
      lastS: s,
    };
    mineLanes.set(key, entry);
  } else if (arcDist(entry.lastS, s, lane) >= HUNTER.freeHoldDist) {
    if (list.length >= 2) {
      const valid = list.some((l) => (l.index ?? 0) === entry.freeIndex);
      if (!valid) entry.freeIndex = list[Math.abs(preferFree) % list.length].index ?? 0;
    } else {
      entry.freeIndex = -1;
    }
  }
  entry.lastS = s;

  if (list.length >= 2) {
    if (!list.some((l) => (l.index ?? 0) === entry.freeIndex)) {
      entry.freeIndex = list[0].index ?? 0;
    }
    const eligible = list.filter((l) => (l.index ?? 0) !== entry.freeIndex);
    const chosen = eligible[Math.abs(altIndex) % eligible.length] || eligible[0] || list[0];
    const q = sample(chosen, s, _buf2) || _buf2;
    return { x: q.x, y: q.y, z: q.z, lane: chosen, freeIndex: entry.freeIndex, edgeOffset: 0 };
  }

  const single = list[0];
  const q = sample(single, s, _buf2) || _buf2;
  const width = single.width ?? 3.5;
  const edgeOff = Math.max(0, width * 0.5 - HUNTER.edgeInset);
  const leftOff = -entry.freeSide * edgeOff;
  return {
    x: q.x + q.tz * leftOff,
    y: q.y,
    z: q.z - q.tx * leftOff,
    lane: single,
    freeIndex: -1,
    edgeOffset: leftOff,
  };
}

/**
 * True when the corridor around `(x, z, y)` is clear across `-7, 0, +7` m laterally now and
 * `HUNTER.corridorLook` s ahead (sampled every 0.1 s), with `covered` false and clear of ground.
 * @param {any} h
 * @param {any} w
 * @param {number} targetY
 * @param {number} vx
 * @param {number} vz
 * @param {number} dirX
 * @param {number} dirZ
 * @param {any} [lane]
 * @param {number} [s]
 * @returns {boolean}
 */
export function corridorFree(h, w, targetY, vx, vz, dirX, dirZ, lane = null, s = 0) {
  const road = w.road;
  const dLen = Math.hypot(dirX, dirZ) || 1;
  const ux = dirX / dLen;
  const uz = dirZ / dLen;
  const spd = Math.hypot(vx, vz);
  const steps = Math.round(HUNTER.corridorLook / HUNTER.corridorStep);
  const baseRoadY = road && lane ? (road.sample(lane, s, _cBuf)?.y ?? 0) : 0;

  if (w.covered && w.covered(h.x, h.z, Math.min(h.y, targetY))) return false;
  if (w.covered && w.covered(h.x, h.z, h.y)) return false;
  if (w.groundAt && w.groundAt(h.x, h.z) > Math.min(h.y, targetY) - HUNTER.groundPad) return false;
  {
    const hlx = uz;
    const hlz = -ux;
    for (const off of HUNTER.corridorOffsets) {
      const px = h.x + hlx * off;
      const pz = h.z + hlz * off;
      if (w.solid) {
        if (w.solid(px, pz, h.y - HUNTER.belly)) return false;
      } else if (w.skyline && w.skyline.at(px, pz) > h.y + 0.5) {
        return false;
      }
      if (w.groundAt && w.groundAt(px, pz) > h.y - HUNTER.groundPad) return false;
    }
  }

  for (let i = 0; i <= steps; i++) {
    const t = i * HUNTER.corridorStep;
    let cx = h.x + vx * t;
    let cz = h.z + vz * t;
    let tx = ux;
    let tz = uz;
    let py = targetY;

    if (road && lane) {
      const loc = walkForward(lane, s, spd * t, road.next);
      if (!loc) return false;
      const q = road.sample(loc.lane, loc.s, _cBuf2) || _cBuf2;
      cx = q.x;
      cz = q.z;
      const tl = Math.hypot(q.tx, q.tz) || 1;
      tx = q.tx / tl;
      tz = q.tz / tl;
      py = Math.max(targetY, q.y + (targetY - baseRoadY));
    }

    const lx = tz;
    const lz = -tx;
    const checkYs = h.y > py + 1 ? [py, h.y] : [py];
    for (const cy of checkYs) {
      if (w.covered && w.covered(cx, cz, cy)) return false;
      for (const off of HUNTER.corridorOffsets) {
        const px = cx + lx * off;
        const pz = cz + lz * off;
        if (w.solid) {
          if (w.solid(px, pz, cy - HUNTER.belly)) return false;
        } else if (w.skyline && w.skyline.at(px, pz) > cy + 0.5) {
          return false;
        }
        if (w.groundAt && w.groundAt(px, pz) > cy - HUNTER.groundPad) return false;
      }
    }
  }
  return true;
}

/** The highest roof under it now and on its way in the next second: one it only sees when it is over its edge it has already clipped. @param {any} h @param {any} w */
function roofAhead(h, w) {
  let top = w.skyline.at(h.x, h.z);
  for (const t of [0.35, 0.7, 1]) top = Math.max(top, w.skyline.at(h.x + h.vx * t, h.z + h.vz * t));
  return top;
}

/**
 * Transitions the hunter into `break`, choosing the lower-skyline side for the wide turn back.
 * @param {any} h @param {any} w @param {HunterState} hs @param {number} heat @param {number} lx @param {number} lz
 */
function enterBreak(h, w, hs, heat, lx, lz) {
  const leftSky = w.skyline ? w.skyline.at(h.x + lx * HUNTER.breakProbe, h.z + lz * HUNTER.breakProbe) : 0;
  const rightSky = w.skyline ? w.skyline.at(h.x - lx * HUNTER.breakProbe, h.z - lz * HUNTER.breakProbe) : 0;
  if (leftSky !== rightSky) hs.breakSide = rightSky < leftSky ? -1 : 1;
  else hs.breakSide = hs.sideSign;
  hs.phase = 'break';
  hs.phaseTime = 0;
  hs.breakMin = breakMinForHeat(heat);
  hs.minesLeft = 0;
  hs.runLane = null;
  nextLoad(h, hs, heat);
}

/** What it carries next. @param {any} h @param {HunterState} hs @param {number} heat */
function nextLoad(h, hs, heat) {
  hs.turns++;
  hs.aim = 0;
  if (hs.gunship) hs.load = GUNSHIP.loads[(hs.turns + (h.slot ?? 0)) % GUNSHIP.loads.length];
  else if (hs.runCount > 0) hs.load = heat >= HUNTER.stripHeat && hs.load === 'mines' ? 'strip' : 'mines';
}

/**
 * A gunship takes aim from where it flies: only what hides the player from it helps, or speed at the last moment. True when the missile is away.
 * @param {any} h @param {number} dt @param {any} w @param {HunterState} hs @param {any[]} events @param {any} t @param {boolean} ready
 */
function takeAim(h, dt, w, hs, events, t, ready) {
  const sees = ready && hs.empCooldown <= 0 && h.blindTime <= 0 && !w.hidden && Math.hypot(h.x - t.x, h.z - t.z) < GUNSHIP.reach
    && !(w.covered && w.covered(t.x, t.z, t.y ?? 0)) && (!w.solid || clearLine({ x: h.x, y: h.y, z: h.z }, { x: t.x, y: (t.y ?? 0) + 1, z: t.z }, w.solid));
  hs.aim = sees ? hs.aim + dt : Math.max(0, hs.aim - dt * 2);
  if (hs.aim < GUNSHIP.aim) return false;
  events.push({ type: 'gunshipMissile', from: h.slot ?? 0 });
  return true;
}

/** The lane a strip leaves open: the free one if it is at an edge, else the outer one next to it. @param {any[]} sibs @param {number} free */
function outerIndex(sibs, free) {
  const all = sibs.map((l) => l.index ?? 0).sort((a, b) => a - b);
  return free === all[0] || free === all[all.length - 1] ? free : all[0];
}

/**
 * Checks whether the player is currently on or within `HUNTER.locateReach` m of a road lane.
 * @param {any} t @param {HunterRoad | undefined} road
 */
function locatePlayerRoad(t, road) {
  if (!road) return null;
  const sp = Math.hypot(t.vx, t.vz);
  const yaw = sp > 1 ? Math.atan2(t.vx, t.vz) : (t.yaw ?? 0);
  return road.locate(t.x, t.z, yaw, (t.y ?? 0) + 0.5, HUNTER.locateReach);
}

/**
 * One substep of the hunter helicopter while in `'chase'`.
 * Returns any events emitted (mine drops and run starts) via `events`.
 * @param {any} h
 * @param {number} dt
 * @param {any} w
 * @param {HunterState} hs
 * @param {{ type: string, [k: string]: any }[]} events
 * @param {(dt: number, w: any, gx: number, gy: number, gz: number, face: any, opts: any) => void} fly
 * @param {number} clearHeight
 * @param {number} maxSpeed
 */
export function stepHunter(h, dt, w, hs, events, fly, clearHeight, maxSpeed) {
  const t = w.target;
  const heat = Math.max(3, Math.min(10, Math.floor(w.heat ?? 3)));
  const sp = Math.hypot(t.vx, t.vz);
  const fx = sp > 3 ? t.vx / sp : Math.sin(t.yaw ?? h.yaw);
  const fz = sp > 3 ? t.vz / sp : Math.cos(t.yaw ?? h.yaw);
  const lx = fz;
  const lz = -fx;
  const road = w.road;
  const mineLanes = w.mineLanes || hs.mineLanes;

  if (hs.empCooldown > 0) hs.empCooldown = Math.max(0, hs.empCooldown - dt);
  if (h.blindTime > 0) {
    hs.empCooldown = Math.max(hs.empCooldown, HUNTER.empAbortTime);
    if (hs.phase !== 'break') enterBreak(h, w, hs, heat, lx, lz);
  }

  const baseFly = {
    maxSpeed,
    minSpeed: HUNTER.minSpeed,
    vClimb: HUNTER.climb,
    vDescend: HUNTER.descend,
    vAccel: HUNTER.vAccel,
    pitchMax: HUNTER.pitchMax,
    rollMax: HUNTER.rollMax,
    pitchGain: HUNTER.pitchGain,
    rollGain: HUNTER.rollGain,
    pitchBias: 0,
    useLowFloor: false,
  };

  if (sp < HUNTER.slowSpeed) {
    if (!hs.orbiting) {
      hs.orbiting = true;
      hs.orbitTimer = HUNTER.orbitMineEvery;
      hs.phase = 'stalk';
      hs.phaseTime = 0;
      hs.minesLeft = 0;
    }
    const rx = h.x - t.x;
    const rz = h.z - t.z;
    const r = Math.hypot(rx, rz) || 1;
    const ux = rx / r;
    const uz = rz / r;
    const dir = hs.sideSign;
    const tx = -uz * dir;
    const tz = ux * dir;
    const vr = clamp((HUNTER.orbitR - r) * 0.9, -18, 18);
    let wvx = tx * HUNTER.orbitV + ux * vr + t.vx;
    let wvz = tz * HUNTER.orbitV + uz * vr + t.vz;
    const ws = Math.hypot(wvx, wvz);
    if (r > HUNTER.orbitR + 25) {
      const gx = t.x + ux * HUNTER.orbitR;
      const gz = t.z + uz * HUNTER.orbitR;
      const gy = (t.y ?? w.groundAt(gx, gz)) + HUNTER.orbitH;
      const ok = corridorFree(h, w, gy, h.vx, h.vz, h.vx, h.vz);
      fly(dt, w, gx, ok ? gy : roofAhead(h, w) + clearHeight, gz, t, { ...baseFly, useLowFloor: ok });
    } else {
      if (ws > maxSpeed) {
        wvx *= maxSpeed / ws;
        wvz *= maxSpeed / ws;
      }
      const gy = (t.y ?? w.groundAt(h.x, h.z)) + HUNTER.orbitH;
      const ok = corridorFree(h, w, gy, wvx, wvz, wvx, wvz);
      fly(dt, w, h.x + wvx, ok ? gy : roofAhead(h, w) + clearHeight, h.z + wvz, t, {
        ...baseFly,
        vx: wvx,
        vz: wvz,
        useLowFloor: ok,
      });
    }

    hs.phaseTime += dt;
    if (hs.load === 'missile') {
      if (takeAim(h, dt, w, hs, events, t, hs.phaseTime >= hs.stalkWait)) {
        nextLoad(h, hs, heat);
        hs.phaseTime = 0;
        hs.orbitDrops = 0;
      }
      return;
    }
    if (h.blindTime <= 0 && hs.empCooldown <= 0 && road) {
      hs.orbitTimer -= dt;
      if (hs.orbitTimer <= 0) {
        const pRoad = locatePlayerRoad(t, road);
        // It waits until its circle takes it over the road itself.
        const mLoc = pRoad ? road.locate(h.x, h.z, Math.atan2(h.vx, h.vz), (t.y ?? 0) + 0.5, HUNTER.under) : null;
        const off = Math.hypot(h.x - t.x, h.z - t.z);
        hs.orbitTimer = 0;
        if (mLoc && off >= HUNTER.orbitMineMin && off <= HUNTER.orbitMineMax) {
          hs.orbitTimer = HUNTER.orbitMineEvery;
          if (mLoc.lane) {
            const sibs = road.siblings(mLoc.lane);
            // Of the lanes that may have one, that under it.
            const drop = sibs.map((_, k) => pickMineLane(sibs, mLoc.lane, mLoc.s, road.sample, mineLanes, k, hs.runCount))
              .reduce((best, d) => (Math.hypot(d.x - h.x, d.z - h.z) < Math.hypot(best.x - h.x, best.z - h.z) ? d : best));
            if (Math.hypot(drop.x - h.x, drop.z - h.z) > HUNTER.under) {
              hs.orbitTimer = 0;
              return;
            }
            if (hs.runCount === 0) {
              hs.runCount++;
              events.push({ type: 'hunterRun' });
            }
            events.push({
              type: 'hunterMine',
              x: drop.x,
              y: drop.y,
              z: drop.z,
              dropY: Math.max(h.y, drop.y + 1),
              dropX: h.x,
              dropZ: h.z,
              from: h.slot ?? 0,
              fallTime: HUNTER.fallTime,
              armTime: HUNTER.armTime,
              life: HUNTER.mineLife,
            });
            if (++hs.orbitDrops >= GUNSHIP.orbitMines) {
              hs.orbitDrops = 0;
              hs.phaseTime = 0;
              nextLoad(h, hs, heat);
            }
          }
        }
      }
    }
    return;
  }

  if (hs.orbiting) {
    hs.orbiting = false;
    hs.phase = 'stalk';
    hs.phaseTime = 0;
    hs.stalkWait = pickStalkWait(heat, hs.rng);
  }

  const pRoad = locatePlayerRoad(t, road);
  const along = (h.x - t.x) * fx + (h.z - t.z) * fz;

  if (hs.phase === 'stalk') {
    const weave = (HUNTER.weaveSpan * 0.5) * Math.sin((TAU * h.time) / HUNTER.weavePeriod);
    const behind = HUNTER.stalkBehind + (h.place ?? 0) * 16;
    const gx = t.x - fx * behind + lx * (hs.sideSign * HUNTER.stalkSide + weave);
    const gz = t.z - fz * behind + lz * (hs.sideSign * HUNTER.stalkSide + weave);
    const gyRoad = (pRoad ? road.sample(pRoad.lane, pRoad.s, _buf).y : w.groundAt(gx, gz)) + HUNTER.stalkHeight;
    const stalkOk = corridorFree(h, w, gyRoad, h.vx, h.vz, h.vx, h.vz) && corridorFree(h, w, gyRoad, t.vx, t.vz, fx, fz);
    const arrived = Math.hypot(h.x - gx, h.z - gz) < HUNTER.stalkArrive;
    if (arrived) hs.phaseTime += dt;

    const wvx = t.vx + (gx - h.x) * 0.9;
    const wvz = t.vz + (gz - h.z) * 0.9;
    fly(dt, w, gx, stalkOk ? gyRoad : roofAhead(h, w) + clearHeight, gz, t, {
      ...baseFly,
      vx: wvx,
      vz: wvz,
      useLowFloor: stalkOk,
    });

    if (hs.load === 'missile') {
      if (takeAim(h, dt, w, hs, events, t, hs.phaseTime >= hs.stalkWait)) enterBreak(h, w, hs, heat, lx, lz);
      return;
    }

    if (hs.phaseTime >= hs.stalkWait && hs.empCooldown <= 0 && h.blindTime <= 0 && pRoad && road) {
      const passTarget = clamp(sp * HUNTER.passLead, HUNTER.passMin, HUNTER.passMax);
      const aheadCheck = walkForward(pRoad.lane, pRoad.s, passTarget, road.next);
      const runY = (aheadCheck ? road.sample(aheadCheck.lane, aheadCheck.s, _buf).y : gyRoad - HUNTER.stalkHeight) + HUNTER.runHeight;
      if (aheadCheck && corridorFree(h, w, runY, fx * sp, fz * sp, fx, fz, pRoad.lane, pRoad.s)) {
        hs.phase = 'pass';
      // The first run is the one a player is sure to see: the leader opens with a strip, its wingman with mines.
      if (!hs.runCount && !hs.gunship) hs.load = heat >= HUNTER.stripHeat && !h.slot ? 'strip' : 'mines';
        hs.phaseTime = 0;
        hs.passLane = pRoad.lane;
        hs.passS = pRoad.s;
      }
    }
    return;
  }

  if (hs.phase === 'pass') {
    hs.phaseTime += dt;
    if (!pRoad || !road) {
      hs.phase = 'stalk';
      hs.phaseTime = 0;
      hs.stalkWait = pickStalkWait(heat, hs.rng);
      return;
    }
    const passDist = clamp(sp * HUNTER.passLead, HUNTER.passMin, HUNTER.passMax);
    const targetSpeed = Math.min(maxSpeed, Math.max(HUNTER.minSpeed, sp + HUNTER.passBonus));
    const aheadLoc = walkForward(pRoad.lane, pRoad.s, Math.max(12, along + 35), road.next);
    if (!aheadLoc) {
      enterBreak(h, w, hs, heat, lx, lz);
      return;
    }
    const q = road.sample(aheadLoc.lane, aheadLoc.s, _buf) || _buf;
    const tl = Math.hypot(q.tx, q.tz) || 1;
    const rtx = q.tx / tl;
    const rtz = q.tz / tl;
    const rlx = rtz;
    const rlz = -rtx;
    const gx = q.x + rlx * (hs.sideSign * HUNTER.passSide);
    const gz = q.z + rlz * (hs.sideSign * HUNTER.passSide);
    const gy = q.y + HUNTER.passHeight;
    const wvx = rtx * targetSpeed + rlx * clamp(((gx - h.x) * rlx + (gz - h.z) * rlz) * 1.4, -18, 18);
    const wvz = rtz * targetSpeed + rlz * clamp(((gx - h.x) * rlx + (gz - h.z) * rlz) * 1.4, -18, 18);

    const passOk = corridorFree(h, w, gy, wvx, wvz, rtx, rtz, aheadLoc.lane, aheadLoc.s);
    if (!passOk) {
      enterBreak(h, w, hs, heat, lx, lz);
      fly(dt, w, gx, roofAhead(h, w) + clearHeight, gz, null, { ...baseFly, vx: wvx, vz: wvz, useLowFloor: false });
      return;
    }

    // It swings in from the side: down only once its own way is clear, not just the road's.
    const down = corridorFree(h, w, gy, h.vx, h.vz, h.vx, h.vz);
    fly(dt, w, gx, down ? gy : roofAhead(h, w) + clearHeight, gz, null, {
      ...baseFly,
      vx: wvx,
      vz: wvz,
      pitchBias: HUNTER.passPitchBias,
      useLowFloor: down,
    });

    if (along >= passDist) {
      const startLoc = walkForward(pRoad.lane, pRoad.s, Math.max(passDist, along), road.next);
      if (!startLoc) {
        enterBreak(h, w, hs, heat, lx, lz);
        return;
      }
      hs.phase = 'run';
      hs.phaseTime = 0;
      hs.runLane = startLoc.lane;
      hs.runS = startLoc.s;
      hs.minesLeft = hs.load === 'strip' ? 1 : minesForHeat(heat);
      hs.mineTimer = 0;
      hs.lostFor = 0;
      hs.runCount++;
      events.push({ type: 'hunterRun', load: hs.load });
    }
    return;
  }

  if (hs.phase === 'run') {
    hs.phaseTime += dt;
    if (!road || !hs.runLane) {
      enterBreak(h, w, hs, heat, lx, lz);
      return;
    }
    const runSpeed = Math.min(maxSpeed, Math.max(HUNTER.runMinSpeed, sp + HUNTER.runBonus));
    const adv = walkForward(hs.runLane, hs.runS, runSpeed * dt, road.next);
    if (!adv) {
      enterBreak(h, w, hs, heat, lx, lz);
      return;
    }
    hs.runLane = adv.lane;
    hs.runS = adv.s;
    const hereQ = road.sample(hs.runLane, hs.runS, _buf) || _buf;
    const lookLoc = walkForward(hs.runLane, hs.runS, clamp(runSpeed * 0.45, 10, 28), road.next) || adv;
    const lookQ = road.sample(lookLoc.lane, lookLoc.s, _buf2) || hereQ;
    const tl = Math.hypot(hereQ.tx, hereQ.tz) || 1;
    const rtx = hereQ.tx / tl;
    const rtz = hereQ.tz / tl;
    const rlx = rtz;
    const rlz = -rtx;
    const latOff = (h.x - hereQ.x) * rlx + (h.z - hereQ.z) * rlz;
    // The point on the lane goes with the helicopter and not by itself, or mines came down where none was.
    const lonOff = (h.x - hereQ.x) * rtx + (h.z - hereQ.z) * rtz;
    hs.runS = clamp(hs.runS + clamp(lonOff, -runSpeed * dt, runSpeed * dt), 0, hs.runLane.length ?? Infinity);
    const above = Math.abs(latOff) <= HUNTER.under / 2 && Math.abs(lonOff) <= HUNTER.under && h.y - hereQ.y <= HUNTER.over;
    hs.lostFor = above ? 0 : hs.lostFor + dt;
    const vLat = clamp(-latOff * 1.8, -16, 16);
    const wvx = rtx * runSpeed + rlx * vLat;
    const wvz = rtz * runSpeed + rlz * vLat;
    const gy = hereQ.y + HUNTER.runHeight;

    const runOk = corridorFree(h, w, gy, wvx, wvz, rtx, rtz, hs.runLane, hs.runS);
    if (!runOk) {
      enterBreak(h, w, hs, heat, lx, lz);
      fly(dt, w, lookQ.x, roofAhead(h, w) + clearHeight, lookQ.z, null, { ...baseFly, vx: wvx, vz: wvz, useLowFloor: false });
      return;
    }

    fly(dt, w, lookQ.x, gy, lookQ.z, null, {
      ...baseFly,
      vx: wvx,
      vz: wvz,
      useLowFloor: true,
    });

    hs.mineTimer -= dt;
    if (hs.lostFor > HUNTER.lost) {
      enterBreak(h, w, hs, heat, lx, lz);
      return;
    }
    if (hs.minesLeft > 0 && hs.mineTimer <= 0 && above && (hs.load !== 'strip' || along >= HUNTER.stripAhead)) {
      hs.minesLeft--;
      hs.mineTimer = HUNTER.mineEvery;
      const sibs = road.siblings(hs.runLane);
      const drop = pickMineLane(sibs, hs.runLane, hs.runS, road.sample, mineLanes, hs.mineAlt++, hs.runCount);
      const strip = hs.load === 'strip' ? planAirStrip([...sibs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)), hs.runS, outerIndex(sibs, drop.freeIndex), road.sample) : null;
      if (strip) {
        events.push({ type: 'hunterStrip', strip, from: h.slot ?? 0 });
        enterBreak(h, w, hs, heat, lx, lz);
        return;
      }
      events.push({
        type: 'hunterMine',
        x: drop.x,
        y: drop.y,
        z: drop.z,
        dropY: Math.max(h.y, drop.y + 1),
        dropX: h.x,
        dropZ: h.z,
        from: h.slot ?? 0,
        fallTime: HUNTER.fallTime,
        armTime: HUNTER.armTime,
        life: HUNTER.mineLife,
      });
    }
    if (hs.minesLeft <= 0) {
      enterBreak(h, w, hs, heat, lx, lz);
    }
    return;
  }

  hs.phaseTime += dt;
  const lat = (h.x - t.x) * lx + (h.z - t.z) * lz;
  const swingOut = along > -15 ? hs.breakSide * HUNTER.breakRadius : hs.breakSide * HUNTER.stalkSide;
  const goalX = t.x - fx * HUNTER.stalkBehind + lx * swingOut;
  const goalZ = t.z - fz * HUNTER.stalkBehind + lz * swingOut;
  const goalY = Math.max(w.groundAt(goalX, goalZ) + 28, roofAhead(h, w) + clearHeight);
  const curSpd = Math.max(HUNTER.minSpeed, Math.hypot(h.vx, h.vz));
  let wantSpd;
  if (along > -12) {
    wantSpd = clamp(Math.max(20, sp - 28), HUNTER.minSpeed, maxSpeed);
  } else {
    wantSpd = clamp(sp + (along < -50 ? 22 : 4), HUNTER.minSpeed, maxSpeed);
  }
  const dx = goalX - h.x;
  const dz = goalZ - h.z;
  const dGoal = Math.hypot(dx, dz) || 1;
  const wvx = (dx / dGoal) * wantSpd;
  const wvz = (dz / dGoal) * wantSpd;
  const radiusYawMax = Math.max(0.25, curSpd / HUNTER.breakRadius);

  fly(dt, w, goalX, goalY, goalZ, t, {
    ...baseFly,
    vx: wvx,
    vz: wvz,
    yawRateMax: Math.min(1.6, radiusYawMax),
    useLowFloor: false,
  });

  if (hs.phaseTime >= hs.breakMin && along < -10 && hs.empCooldown <= 0 && h.blindTime <= 0 && Math.abs(lat) < HUNTER.breakRadius + 40) {
    hs.phase = 'stalk';
    hs.phaseTime = 0;
    hs.sideSign = hs.breakSide;
    hs.stalkWait = pickStalkWait(heat, hs.rng);
  }
}
