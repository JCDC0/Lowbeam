/**
 * Utility poles and their overhead wires along the town's back streets, the way every Japanese
 * residential, port and industrial street has them (downtown and midtown run theirs underground):
 * concrete poles about 30 m apart on one side of the street at the sidewalk's outer edge, a crossarm
 * with three power lines near the top, two telephone lines lower down, a transformer on some. Poles
 * step aside from the street lamps and stay out of the junctions; the wires carry on across them.
 * Poles are solid. Pure.
 */

import { makeRng } from '../core/rng.js';
import { cityStyle, SEED } from './layout.js';
import { nearPortal, padDistance } from './ground.js';
import { hamletAt } from './fields.js';
import { inRunIn } from './lots.js';
import { SKIRT } from './roads.js';
import { walkMouthSpans } from './junctions.js';

/** Meters: the pole's height and foot radius, the spacing, the longest span a wire makes. */
export const POLE = { h: 11.5, r: 0.18, every: 30, maxSpan: 48, arm: 10.4, phone: 6.6 };
/** Street lamp carried on every second utility pole in residential, port, industrial streets and hamlets. */
export const POLE_LAMP = { h: 5.4, arm: 1.2, range: 22, spot: 1, c: [4.0, 4.2, 4.4] };
/** The wires across the pole, in its frame (x across the road, positive to the left; y up), meters. */
export const WIRES = [[-0.75, 10.45], [0, 10.45], [0.75, 10.45], [0.22, 6.6], [0.22, 6.2]];
/** How far each wire sags at the middle of a span per meter of span. */
export const SAG = 0.018;

/**
 * @typedef {{ hx: number, hy: number, hz: number, arm: number, dir: 1 | -1, c: number[], range: number, spot: number }} PoleLamp
 * @typedef {{ x: number, y: number, z: number, yaw: number, transformer: boolean, foot?: number, lamp?: PoleLamp }} Pole
 * @typedef {{ poles: Pole[], spans: [number, number][] }} PoleLine
 */

/**
 * @param {import('./ground.js').Ground} ground
 * @param {import('./scatter.js').Circle[]} circles the lamp posts so far; the poles' own circles are added
 * @param {{ x: number, z: number }[]} [avoid] extra obstacles (such as vending machines) kept clear without adding to `circles`
 * @returns {PoleLine}
 */
export function placePoles(ground, circles, avoid = []) {
  const rng = makeRng(SEED ^ 0x5017);
  /** @type {Pole[]} */
  const poles = [];
  /** @type {[number, number][]} */
  const spans = [];
  const q = { x: 0, z: 0, tx: 0, tz: 1 };
  const hit = { road: null, s: 0, d: 0, h: 0, edge: 0 };
  const index = new Map();
  for (const c of circles) {
    const k = `${Math.floor(c.x / 20)},${Math.floor(c.z / 20)}`;
    const list = index.get(k);
    if (list) list.push(c);
    else index.set(k, [c]);
  }
  for (const a of avoid) {
    const k = `${Math.floor(a.x / 20)},${Math.floor(a.z / 20)}`;
    const c = { x: a.x, z: a.z, r: 0.7 };
    const list = index.get(k);
    if (list) list.push(c);
    else index.set(k, [c]);
  }
  const taken = (x, z, room) => {
    const cx = Math.floor(x / 20);
    const cz = Math.floor(z / 20);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const c of index.get(`${cx + dx},${cz + dz}`) || []) if (Math.hypot(c.x - x, c.z - z) < c.r + room) return true;
      }
    }
    return false;
  };
  const wired = new Set(['residential', 'port', 'industrial', 'tala']);
  const kuroshio = ground.roads.roads.some((r) => r.def.cls === 'street' && r.def.lines === 'lanes');
  const walkSpans = walkMouthSpans(ground.roads.roads);
  const lotCell = 64;
  const lotGrid = new Map();
  for (const pad of ground.lots) {
    const r = pad.hw + pad.hd + 24;
    for (let dz = Math.floor((pad.cz - r) / lotCell); dz <= Math.floor((pad.cz + r) / lotCell); dz++) {
      for (let dx = Math.floor((pad.cx - r) / lotCell); dx <= Math.floor((pad.cx + r) / lotCell); dx++) {
        const k = dx * 50021 + dz;
        let list = lotGrid.get(k);
        if (!list) lotGrid.set(k, (list = []));
        list.push(pad);
      }
    }
  }
  const blockedByLot = (cx, cz, checkPad) => {
    const list = lotGrid.get(Math.floor(cx / lotCell) * 50021 + Math.floor(cz / lotCell));
    if (!list) return false;
    for (const pad of list) {
      if ((checkPad ? padDistance(pad, cx, cz) < 0 : false) || inRunIn(pad, cx, cz)) return true;
    }
    return false;
  };
  const mergeSpans = (raw, len) => {
    if (!raw.length) return [];
    const sorted = raw
      .map(([a, b]) => [Math.max(0, a), Math.min(len, b)])
      .filter(([a, b]) => b > a)
      .sort((u, v) => u[0] - v[0]);
    const out = [];
    for (const [a, b] of sorted) {
      const prev = out[out.length - 1];
      if (prev && a <= prev[1] + 1) prev[1] = Math.max(prev[1], b);
      else out.push([a, b]);
    }
    return out;
  };
  const planPoleSlots = (len, merged) => {
    const slots = [];
    const s0 = 4;
    const s1 = len - 4;
    if (!merged.length) {
      for (let s = rng.range(4, POLE.every); s < s1; s += POLE.every) slots.push({ s, toward: 0 });
      return slots;
    }
    const gaps = [];
    let cursor = s0;
    let fromJct = false;
    for (const [a, b] of merged) {
      if (a > cursor) gaps.push({ L: cursor, R: Math.min(a, s1), startJct: fromJct, endJct: true });
      cursor = Math.max(cursor, b);
      fromJct = true;
      if (cursor >= s1) break;
    }
    if (cursor < s1) gaps.push({ L: cursor, R: s1, startJct: fromJct, endJct: false });
    const back = 6;
    for (const g of gaps) {
      if (g.startJct && g.endJct) {
        const p0 = g.L + back;
        const p1 = g.R - back;
        if (p1 < p0) {
          if (g.R - g.L >= 10) slots.push({ s: (g.L + g.R) / 2, toward: 0 });
        } else if (p1 - p0 < 6) {
          slots.push({ s: (p0 + p1) / 2, toward: 0 });
        } else {
          const n = Math.max(1, Math.ceil((p1 - p0) / POLE.every));
          for (let i = 0; i <= n; i++) {
            slots.push({ s: p0 + ((p1 - p0) * i) / n, toward: i === 0 ? -1 : i === n ? 1 : 0 });
          }
        }
      } else if (g.startJct) {
        const p0 = g.L + back;
        if (p0 <= g.R) {
          const span = g.R - p0;
          const n = span < 6 ? 0 : Math.ceil(span / POLE.every);
          for (let i = 0; i <= n; i++) slots.push({ s: n ? p0 + (span * i) / n : p0, toward: i === 0 ? -1 : 0 });
        }
      } else if (g.endJct) {
        const p1 = g.R - back;
        if (p1 >= g.L) {
          const span = p1 - g.L;
          const n = span < 6 ? 0 : Math.ceil(span / POLE.every);
          for (let i = 0; i <= n; i++) slots.push({ s: n ? g.L + (span * i) / n : p1, toward: i === n ? 1 : 0 });
        }
      }
    }
    return slots;
  };

  for (const road of ground.roads.roads) {
    const p = road.path;
    const town = road.def.cls === 'street' && road.walk && !road.lifted;
    const cls = road.def.cls;
    const rural = cls !== 'expressway' && cls !== 'ramp' && !road.walkKind && p.x.some((x, i) => hamletAt(x, p.z[i]));
    if (!town && !rural) continue;
    const side = rng.next() < 0.5 ? 1 : -1;
    const junctions = [...(ground.junctionSpans.get(road) || []), ...(walkSpans.get(road) || [])];
    const slots = kuroshio
      ? planPoleSlots(p.length, mergeSpans(junctions, p.length))
      : (() => {
        const arr = [];
        for (let s = rng.range(4, POLE.every); s < p.length - 4; s += POLE.every) arr.push({ s, toward: 0 });
        return arr;
      })();
    /** @type {{ pole: Pole, ps: number, lx: number, lz: number }[]} */
    const roadPoles = [];
    let last = -1;
    let lastS = -Infinity;
    for (const slot of slots) {
      const { s, toward } = slot;
      const shifts = kuroshio && toward ? [0, toward * 1.5, -toward * 3, -toward * 6] : [0, 3, -3, 6];
      let placed = false;
      for (const shift of shifts) {
        const ps = s + shift;
        if (ps < 2 || ps > p.length - 2) continue;
        if (road.bores.length && road.boreAt(ps)) continue;
        if (junctions.some(([a, b]) => ps > a - 4 && ps < b + 4)) continue;
        p.sample(ps, q);
        const hamlet = hamletAt(q.x, q.z);
        if (hamlet ? road.liftAt(ps) > 0.3 : !town || !wired.has(/** @type {string} */ (cityStyle(q.x, q.z)))) {
          if (kuroshio) continue;
          break;
        }
        const lx = q.tz * side;
        const lz = -q.tx * side;
        const hw = road.hwAt(ps);
        const stdOff = hw + (road.walk ? road.walk - 0.3 : SKIRT + 0.6);
        const offs = road.walk > 0 && road.walk < 1.2 ? [hw + road.walk + 0.35, stdOff] : [stdOff];
        let spot = null;
        for (const off of offs) {
          const cx = q.x + lx * off;
          const cz = q.z + lz * off;
          if (nearPortal(ground.portals, cx, cz) || taken(cx, cz, 1.8) || blockedByLot(cx, cz, off > hw + road.walk)) continue;
          if (ground.roads.query(cx, cz, hit, 0) && hit.road !== road) continue;
          const gh = ground.hf.at(cx, cz);
          if (ground.waters?.covers(cx, cz)) continue;
          if (off > hw + road.walk && gh < ground.waterLevelAt(cx, cz)) continue;
          const cy = road.walk ? road.heightAt(ps) + 0.16 : ground.at(cx, cz).h;
          if (ground.roads.carriageway(cx, cz, POLE.r + 0.3, cy)) continue;
          spot = { x: cx, y: cy, z: cz, foot: Math.min(cy, gh) - 0.2 };
          break;
        }
        if (!spot) continue;
        const { x, y, z, foot } = spot;
        if (last >= 0 && ps - lastS < POLE.maxSpan) spans.push([last, poles.length]);
        last = poles.length;
        lastS = ps;
        /** @type {Pole} */
        const pole = { x, y, z, yaw: Math.atan2(q.tx, q.tz), transformer: rng.next() < 0.18, foot };
        poles.push(pole);
        roadPoles.push({ pole, ps, lx, lz });
        const circle = { x, z, r: POLE.r + 0.04 };
        circles.push(circle);
        const k = `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
        const list = index.get(k);
        if (list) list.push(circle);
        else index.set(k, [circle]);
        placed = true;
        break;
      }
      if (!placed && s - lastS > POLE.maxSpan) last = -1;
    }
    if (kuroshio && roadPoles.length) {
      const nearJct = new Uint8Array(roadPoles.length);
      for (const [a, b] of junctions) {
        let before = -1;
        let after = -1;
        for (let i = 0; i < roadPoles.length; i++) {
          const ps = roadPoles[i].ps;
          if (ps <= a && a - ps <= POLE.every + 6) before = i;
          if (after < 0 && ps >= b && ps - b <= POLE.every + 6) after = i;
        }
        if (before >= 0) nearJct[before] = 1;
        if (after >= 0) nearJct[after] = 1;
      }
      let sinceLamp = 1;
      const dir = /** @type {1 | -1} */ (-side);
      for (let i = 0; i < roadPoles.length; i++) {
        const entry = roadPoles[i];
        if (nearJct[i] || sinceLamp >= 1) {
          entry.pole.lamp = {
            hx: entry.pole.x - entry.lx * POLE_LAMP.arm,
            hy: entry.pole.y + POLE_LAMP.h,
            hz: entry.pole.z - entry.lz * POLE_LAMP.arm,
            arm: POLE_LAMP.arm,
            dir,
            c: POLE_LAMP.c,
            range: POLE_LAMP.range,
            spot: POLE_LAMP.spot,
          };
          sinceLamp = 0;
        } else {
          sinceLamp++;
        }
      }
    }
  }
  return { poles, spans };
}
