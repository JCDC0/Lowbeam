/**
 * Rotating minimap, bottom left, after Most Wanted's radar: a dark disc with the sea and the lake in
 * blue and the roads in grey, the places as round badges, and the car at the center pointing up. It
 * zooms out with speed.
 *
 * The police heat sits on it as in the game: a flame with "x N" (the level) at the top left outside
 * the disc, and an arc in the level's color round the rim that fills with the heat's progress to the next level
 * (it empties again as the heat cools). Police cars are small chevrons flashing red and blue in a
 * pursuit (grey on patrol, amber while one watches the player), each with its sight drawn as a cone
 * in its own red or blue that fades out with distance; a unit that sees the player wears a white
 * ring. A helicopter is drawn from above with its rotors turning (`heli-icon.js`), and its searchlight's circle.
 */

import { GRID_STARTS } from '../race/grid.js';
import { RALLY, COAST, LAKES, QUARTERS, RIVERS } from '../world/layout.js';
import { ISLANDS } from '../world/island.js';
import { FONT } from '../render/fonts.js';
import { drawPoiIcon } from './map.js';
import { jobMarks } from '../race/job.js';
import { radarFrame, sightOf, radarBreakers } from './radar.js';
import { weatherLook, FOG_DRY } from '../render/weather.js';
import { ghostMark } from './ghost-mark.js';
import { heliIcon } from './heli-icon.js';
import { HEAT_MAX, heatColor } from '../police/heat.js';
import { splitRoadByBores } from '../world/bores.js';
import { hudBacking, hudPixels } from './pixel-hud.js';

const SIZE = 220;
const R = SIZE / 2;
const LOT_ICON = 0.8;
const RED = [255, 43, 61];
const BLUE = [43, 127, 255];
const AMBER = '#ffa62b';
const VIOLET = '#b060ff';
const CHASE_RADAR_MAX = 14;
const BOX_PULSE_PERIOD = 1.4;
const BOX_RIM_RANGE = 900;
const WEAPON_RIM_FALLBACK = 1500;
const BOX_RIM_MAX = 3;
const DEFAULT_BOX_COLOR = { box: '#ffb84a', weapon: '#ff3a22' };
const lowbeam = () => /** @type {any} */ (globalThis).window?.__lowbeam;

/**
 * Selects road boxes and weapon cases to draw on the minimap: all inside the disc, plus
 * nearby off-screen marks clamped to the rim (at most `BOX_RIM_MAX` per kind within
 * `BOX_RIM_RANGE`, and always the nearest weapon case within `WEAPON_RIM_FALLBACK`). Pure.
 * @param {readonly { x: number, z: number, kind: string, color?: string }[]} marks
 * @param {number} px @param {number} pz
 * @param {(wx: number, wz: number) => [number, number]} toScreen
 * @param {number} [radius]
 * @returns {{ x: number, z: number, sx: number, sy: number, kind: string, color: string, edge: boolean, d: number }[]}
 */
export function minimapBoxes(marks, px, pz, toScreen, radius = R) {
  const edgeR = radius - 10;
  /** @type {{ x: number, z: number, sx: number, sy: number, kind: string, color: string, edge: boolean, d: number }[]} */
  const out = [];
  /** @type {{ x: number, z: number, sx: number, sy: number, kind: string, color: string, edge: boolean, d: number }[]} */
  const sorted = [];
  for (const m of marks || []) {
    if (m.kind !== 'box' && m.kind !== 'weapon') continue;
    const [sx, sy] = toScreen(m.x, m.z);
    const d = Math.hypot(m.x - px, m.z - pz);
    sorted.push({
      x: m.x,
      z: m.z,
      sx,
      sy,
      kind: m.kind,
      color: m.color || DEFAULT_BOX_COLOR[m.kind],
      edge: false,
      d,
    });
  }
  sorted.sort((a, b) => a.d - b.d);
  let rimBox = 0;
  let rimWeapon = 0;
  for (const m of sorted) {
    const off = Math.hypot(m.sx - radius, m.sy - radius);
    if (off <= edgeR) {
      out.push(m);
      continue;
    }
    if (m.kind === 'box') {
      if (m.d > BOX_RIM_RANGE || rimBox >= BOX_RIM_MAX) continue;
      rimBox++;
    } else {
      const keep = rimWeapon === 0 ? m.d <= WEAPON_RIM_FALLBACK : (m.d <= BOX_RIM_RANGE && rimWeapon < BOX_RIM_MAX);
      if (!keep) continue;
      rimWeapon++;
    }
    out.push({
      ...m,
      sx: radius + ((m.sx - radius) / off) * edgeR,
      sy: radius + ((m.sy - radius) / off) * edgeR,
      edge: true,
    });
  }
  return out;
}

/**
 * Draws a box or weapon case badge with an outward-pulsing ring in its color.
 * @param {CanvasRenderingContext2D} g
 * @param {{ x: number, z: number, sx: number, sy: number, kind: string, color: string, edge: boolean }} m
 * @param {number} time
 */
function drawPulsingBox(g, m, time) {
  const phase = ((m.x * 0.017 + m.z * 0.013) % 1 + 1) % 1;
  const p = (time / BOX_PULSE_PERIOD + phase) % 1;
  const r = (m.edge ? 6 : 8) + p * (m.edge ? 14 : 34);
  const alpha = (1 - p) ** 1.4;
  g.save();
  g.translate(m.sx, m.sy);
  g.globalAlpha = alpha * 0.55;
  g.strokeStyle = '#05080e';
  g.lineWidth = 5.2 - p * 2;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = alpha;
  g.strokeStyle = m.color;
  g.lineWidth = 3.4 - p * 1.4;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  g.scale(LOT_ICON, LOT_ICON);
  drawPoiIcon(g, m.kind, 0, 0, m.color);
  g.restore();
}

/** A red bar over the badge of a hideout that is shut. @param {CanvasRenderingContext2D} g */
function shutBar(g) {
  g.fillStyle = '#000';
  g.fillRect(-7.5, -2.4, 15, 4.8);
  g.fillStyle = '#ff3a24';
  g.fillRect(-6.5, -1.4, 13, 2.8);
}

/**
 * Selects lot icons to draw on the minimap, gating hiding spots to heat/pursuit and clamping
 * the nearest two hiding spots and (in a pursuit) nearest garage and hideout to the rim. Pure.
 * @param {readonly { x: number, z: number, kind: string }[]} lots
 * @param {number} px @param {number} pz
 * @param {{ pursuit?: boolean, atRisk?: boolean, cooldown?: boolean, heatLevel?: number }} state
 * @param {(wx: number, wz: number) => [number, number]} toScreen
 * @param {number} [radius]
 * @returns {{ x: number, z: number, sx: number, sy: number, kind: string, edge: boolean, pulse: boolean, scale: number }[]}
 */
export function minimapLots(lots, px, pz, state, toScreen, radius = R) {
  const pursuit = !!state?.pursuit;
  const atRisk = !!state?.atRisk;
  const cooldown = !!state?.cooldown;
  const heatLevel = state?.heatLevel ?? 0;
  const showHide = pursuit || heatLevel > 0;
  const edgeR = radius - 10;

  /** @type {{ x: number, z: number, sx: number, sy: number, kind: string, edge: boolean, pulse: boolean, scale: number }[]} */
  const out = [];
  /** @type {{ lot: { x: number, z: number, kind: string }, sx: number, sy: number, wd: number, sd: number }[]} */
  const hides = [];
  /** @type {{ lot: { x: number, z: number, kind: string }, sx: number, sy: number, wd: number, sd: number } | null} */
  let bestGarage = null;
  /** @type {{ lot: { x: number, z: number, kind: string }, sx: number, sy: number, wd: number, sd: number } | null} */
  let bestHideout = null;

  for (const lot of lots || []) {
    const [sx, sy] = toScreen(lot.x, lot.z);
    const sd = Math.hypot(sx - radius, sy - radius);
    const wd = Math.hypot(lot.x - px, lot.z - pz);
    if (lot.kind === 'hide') {
      if (!showHide) continue;
      hides.push({ lot, sx, sy, wd, sd });
      continue;
    }
    if (lot.kind === 'garage' && pursuit && (!bestGarage || wd < bestGarage.wd)) {
      bestGarage = { lot, sx, sy, wd, sd };
    } else if (lot.kind === 'hideout' && (pursuit || atRisk) && (!bestHideout || wd < bestHideout.wd)) {
      bestHideout = { lot, sx, sy, wd, sd };
    }
    if (sd <= radius + 12) {
      out.push({ x: lot.x, z: lot.z, sx, sy, kind: lot.kind, edge: false, pulse: false, scale: LOT_ICON });
    }
  }

  const clampPos = (sx, sy) => {
    const ang = Math.atan2(sy - radius, sx - radius);
    return [radius + Math.cos(ang) * edgeR, radius + Math.sin(ang) * edgeR];
  };

  if (showHide && hides.length) {
    hides.sort((a, b) => a.wd - b.wd);
    const keepEdge = new Set(hides.slice(0, 2));
    for (const h of hides) {
      const inRange = h.sd <= edgeR;
      if (!inRange && !keepEdge.has(h)) continue;
      const [dx, dy] = inRange ? [h.sx, h.sy] : clampPos(h.sx, h.sy);
      out.push({
        x: h.lot.x,
        z: h.lot.z,
        sx: dx,
        sy: dy,
        kind: 'hide',
        edge: !inRange,
        pulse: cooldown,
        scale: cooldown ? LOT_ICON * 1.35 : LOT_ICON,
      });
    }
  }

  if (bestGarage && bestGarage.sd > edgeR) {
    const [dx, dy] = clampPos(bestGarage.sx, bestGarage.sy);
    out.push({ x: bestGarage.lot.x, z: bestGarage.lot.z, sx: dx, sy: dy, kind: 'garage', edge: true, pulse: false, scale: LOT_ICON });
  }
  if (bestHideout && bestHideout.sd > edgeR) {
    const [dx, dy] = clampPos(bestHideout.sx, bestHideout.sy);
    out.push({ x: bestHideout.lot.x, z: bestHideout.lot.z, sx: dx, sy: dy, kind: 'hideout', edge: true, pulse: false, scale: LOT_ICON });
  }

  return out;
}

/**
 * @typedef {{ kind: 'police' | 'heli', x: number, z: number, yaw: number, search?: { x: number, z: number, r: number },
 *   cone?: { r: number, half: number }, active?: boolean, sees?: boolean, type?: 'hunter' | 'spotter' | 'gunship' | 'carrier', chase?: number | null }} Marker
 * @typedef {{ level: number, value?: number, pursuit: boolean, shut?: boolean, atRisk?: boolean, cooldown?: boolean, state?: string, racerJam?: number, policeJam?: number }} HeatInfo
 */

export class Minimap {
  /**
   * @param {HTMLElement} parent
   * @param {import('../world/ground.js').Ground} ground
   * @param {() => Marker[]} [getMarkers]
   * @param {() => { route?: any, destination?: any, distance?: number, arrived?: boolean } | null} [getRoute]
   * @param {() => HeatInfo | null} [getHeat]
   * @param {() => readonly { x: number, z: number, t: number | null }[]} [getBreakers]
   * @param {() => readonly { x: number, z: number, yaw: number, hunts?: boolean }[]} [getRacers] the cars the player races, and who hunts them
   */
  constructor(parent, ground, getMarkers, getRoute, getHeat, getBreakers, getRacers) {
    this.getRacers = getRacers ?? (() => []);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.version = -1;
    this.canvas.className = 'minimap';
    parent.appendChild(this.canvas);
    this.flame = document.createElement('div');
    this.flame.className = 'mm-heat heavy';
    if (this.flame.style) this.flame.style.display = 'none';
    parent.appendChild(this.flame);
    this.shownLevel = -1;
    this.shownHot = false;
    this.g = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));
    this.roads = ground.roads.roads.map((r) => {
      const pts = [];
      for (let i = 0; i < r.path.n; i += 3) pts.push(r.path.x[i], r.path.z[i]);
      if (r.path.closed) pts.push(r.path.x[0], r.path.z[0]);
      else pts.push(r.path.x[r.path.n - 1], r.path.z[r.path.n - 1]);
      const boreSplit = r.bores?.length ? splitRoadByBores(r) : null;
      return { pts, w: r.hw * 2, gravel: r.surface === 'gravel' || r.surface === 'wood' || r.surface === 'riverbed' || r.surface === 'ford', walk: !!r.walkKind, cls: r.def.cls, open: boreSplit?.open, bores: boreSplit?.bores };
    });
    this.pads = ground.pads.map((p) => ({
      corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.cx + p.ux * a * p.hw + p.vx * b * p.hd, p.cz + p.uz * a * p.hw + p.vz * b * p.hd]),
      x: p.cx,
      z: p.cz,
      brand: p.station.brand,
    }));
    this.lots = (ground.lots ?? []).map((p) => ({ x: p.cx, z: p.cz, kind: p.lot.kind }));
    for (const st of GRID_STARTS) {
      const road = ground.roads.byId.get(st.road);
      const q = road?.path.sample(st.dir > 0 ? st.s : road.path.length - st.s);
      if (q) this.lots.push({ x: q.x, z: q.z, kind: 'grid' });
    }
    this.ports = (ground.quays ?? []).map((q) => ({
      x: q.x0 + q.ux * (q.len * 0.5) + q.vx * (q.depth * 0.5),
      z: q.z0 + q.uz * (q.len * 0.5) + q.vz * (q.depth * 0.5),
      jp: q.jp,
    }));
    const ss1 = ground.roads.byId.get(RALLY.road);
    const start = ss1 ? ss1.path.sample(RALLY.startS) : null;
    this.flag = start ? { x: start.x, z: start.z } : null;
    this.scale = 0.55;
    this.time = 0;
    const lb = () => /** @type {any} */ (globalThis).window?.__lowbeam;
    this.getMarkers = getMarkers ?? (() => lb()?.getMarkers?.() ?? []);
    this.getRoute = getRoute ?? (() => lb()?.getRoute?.() ?? null);
    this.getHeat = getHeat ?? (() => lb()?.getHeat?.() ?? null);
    this.getJobs = () => lb()?.drive?.jobs;
    this.getBreakers = getBreakers ?? (() => lb()?.breakers?.list ?? []);
  }

  /**
   * @param {number} x @param {number} z @param {number} yaw @param {number} speed m/s
   * @param {number} dt
   * @param {HeatInfo} [heatArg] the police heat; `getHeat` wins when it answers (it carries the
   *   heat's `value`, whose fraction is the progress to the next level)
   */
  draw(x, z, yaw, speed, dt, heatArg = { level: 0, pursuit: false }) {
    const heat = this.getHeat() ?? heatArg;
    const g = this.g;
    const want = 0.62 - Math.min(0.3, speed * 0.006);
    this.scale += (want - this.scale) * Math.min(1, dt * 2);
    const s = this.scale;
    const { a, b, cc, d, e, f, toScreen, screenYaw } = radarFrame(x, z, yaw, s, R);
    const fogScale = weatherLook(lowbeam()?.world?.weather ?? 0).fogFar / FOG_DRY.far;
    this.time += dt;

    const px = hudPixels();
    if (px.version !== this.version) {
      this.version = px.version;
      this.canvas.width = this.canvas.height = hudBacking(this.canvas.clientWidth || SIZE, SIZE / (this.canvas.clientWidth || SIZE));
    }
    const k = this.canvas.width / SIZE;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath();
    g.arc(R, R, R - 2, 0, Math.PI * 2);
    g.clip();
    // The sea under everything, the island over it, the lake in it.
    g.fillStyle = 'rgba(14, 44, 70, 0.92)';
    g.fillRect(0, 0, SIZE, SIZE);
    g.setTransform(a * k, b * k, cc * k, d * k, e * k, f * k);
    g.fillStyle = 'rgba(12, 15, 21, 0.94)';
    g.beginPath();
    COAST.forEach(([px, pz], i) => (i ? g.lineTo(px, pz) : g.moveTo(px, pz)));
    g.closePath();
    g.fill();
    for (const poly of ISLANDS) {
      if (poly.length < 3) continue;
      g.beginPath();
      poly.forEach(([px, pz], i) => (i ? g.lineTo(px, pz) : g.moveTo(px, pz)));
      g.closePath();
      g.fill();
    }
    for (const q of QUARTERS) {
      g.fillStyle = `rgba(${q.tint}, 0.2)`;
      g.beginPath();
      q.polygon.forEach(([px, pz], i) => (i ? g.lineTo(px, pz) : g.moveTo(px, pz)));
      g.fill();
    }
    g.fillStyle = 'rgba(30, 92, 128, 0.9)';
    for (const lake of LAKES) {
      g.beginPath();
      g.arc(lake.x, lake.z, lake.r, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(30, 92, 128, 0.9)';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const r of /** @type {{ points: number[][] }[]} */ (RIVERS)) {
      g.lineWidth = Math.max(5 / s, r.points[r.points.length >> 1][3] * 2.2);
      g.beginPath();
      r.points.forEach(([px, pz], i) => (i ? g.lineTo(px, pz) : g.moveTo(px, pz)));
      g.stroke();
    }
    g.fillStyle = 'rgba(120, 128, 142, 0.3)';
    for (const p of this.pads) {
      g.beginPath();
      p.corners.forEach(([px, pz], i) => (i ? g.lineTo(px, pz) : g.moveTo(px, pz)));
      g.closePath();
      g.fill();
    }
    drawRoads(g, nearRoads(this.roads, x, z, (R / s) * 1.05 + 20), 2.4 / s, 'radar');

    const routeInfo = this.getRoute ? this.getRoute() : null;
    const route = routeInfo?.route;
    if (route && route.points && route.points.length >= 2) {
      g.strokeStyle = routeInfo.race ? VIOLET : '#00e5ff';
      g.lineWidth = 3.6 / s;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < route.points.length; i++) {
        const pt = route.points[i];
        const px = pt[0] ?? pt.x;
        const pz = pt[1] ?? pt.z;
        if (i === 0) g.moveTo(px, pz);
        else g.lineTo(px, pz);
      }
      g.stroke();
    }

    g.setTransform(k, 0, 0, k, 0, 0);
    for (const p of this.pads) {
      const [sx, sy] = toScreen(p.x, p.z);
      if (Math.hypot(sx - R, sy - R) > R + 12) continue;
      g.save();
      g.translate(sx, sy);
      g.scale(LOT_ICON, LOT_ICON);
      drawPoiIcon(g, 'station', 0, 0, p.brand);
      g.restore();
    }
    const level = Math.floor(heat.level || 0);
    const atRisk = !!(heat.atRisk ?? heatArg.atRisk);
    const shut = !!(heat.shut ?? heatArg.shut);
    const cooldown = !!(heat.cooldown ?? (heat.state === 'cooldown' || lowbeam()?.drive?.police?.pursuit?.pstate === 'cooldown'));
    const lotIcons = minimapLots(this.lots, x, z, { pursuit: !!heat.pursuit, atRisk, cooldown, heatLevel: level }, toScreen, R);
    for (const lot of lotIcons) {
      if (lot.edge) continue;
      g.save();
      g.translate(lot.sx, lot.sy);
      const pulseScale = lot.pulse ? lot.scale * (1 + 0.16 * Math.sin(this.time * 6)) : lot.scale;
      if (lot.pulse) {
        g.strokeStyle = `rgba(56, 155, 255, ${(0.35 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 6))).toFixed(2)})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, 8.5 + 1.5 * (0.5 + 0.5 * Math.sin(this.time * 6)), 0, Math.PI * 2);
        g.stroke();
      }
      g.scale(pulseScale, pulseScale);
      drawPoiIcon(g, lot.kind, 0, 0);
      if (lot.kind === 'hideout' && shut) shutBar(g);
      g.restore();
    }
    // The courier jobs and the boxes: boxes pulse outward in their color, inside and on the rim.
    const allJobMarks = jobMarks(this.getJobs());
    const jobs = allJobMarks.filter((m) => m.kind !== 'box' && m.kind !== 'weapon').map((m) => ({ ...m, d: Math.hypot(m.x - x, m.z - z) })).sort((a, b) => a.d - b.d);
    jobs.forEach((m) => {
      let [sx, sy] = toScreen(m.x, m.z);
      const off = Math.hypot(sx - R, sy - R);
      if (off > R - 9) {
        if (m.d > 1500 || m !== jobs.find((o) => o.kind === m.kind)) return;
        [sx, sy] = [R + ((sx - R) / off) * (R - 9), R + ((sy - R) / off) * (R - 9)];
      }
      g.save();
      g.translate(sx, sy);
      g.scale(LOT_ICON, LOT_ICON);
      drawPoiIcon(g, m.kind, 0, 0);
      g.restore();
    });
    const boxMarks = minimapBoxes(allJobMarks, x, z, toScreen, R);
    for (const m of boxMarks) {
      if (!m.edge) drawPulsingBox(g, m, this.time);
    }
    for (const port of this.ports) {
      const [px, py] = toScreen(port.x, port.z);
      if (Math.hypot(px - R, py - R) > R + 12) continue;
      g.save();
      g.translate(px, py);
      g.scale(LOT_ICON, LOT_ICON);
      drawPoiIcon(g, 'port', 0, 0);
      g.restore();
      if (port.jp) {
        g.font = `8px ${FONT.jp}`;
        g.textAlign = 'center';
        g.fillStyle = 'rgba(4, 6, 12, 0.85)';
        g.fillText(port.jp, px + 1, py + 13);
        g.fillStyle = '#9fd8ec';
        g.fillText(port.jp, px, py + 12);
      }
    }
    if (this.flag) {
      const [sx, sy] = toScreen(this.flag.x, this.flag.z);
      if (Math.hypot(sx - R, sy - R) <= R + 12) {
        g.save();
        g.translate(sx, sy);
        g.scale(LOT_ICON, LOT_ICON);
        drawPoiIcon(g, 'start', 0, 0);
        g.restore();
      }
    }

    /** Who hunts the player: which way on the rim, and how far. @type {{ a: number, d: number }[]} */
    const hunted = [];
    for (const r of this.getRacers()) {
      let [rx, ry] = toScreen(r.x, r.z);
      if (r.hunts) hunted.push({ a: Math.atan2(ry - R, rx - R), d: Math.hypot(r.x - x, r.z - z) });
      const out = Math.hypot(rx - R, ry - R) / (R - 12);
      if (out > 1) {
        // Who hunts the player stays in sight at the rim.
        if (!r.hunts) continue;
        rx = R + (rx - R) / out;
        ry = R + (ry - R) / out;
      }
      g.save();
      g.translate(rx, ry);
      if (r.hunts) {
        const beat = (this.time * 1.6) % 1;
        g.strokeStyle = `rgba(${RED}, ${(1 - beat).toFixed(2)})`;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(0, 0, 5 + 8 * beat, 0, Math.PI * 2);
        g.stroke();
      }
      g.rotate(screenYaw(r.yaw));
      chevron(g, r.hunts ? `rgb(${RED})` : VIOLET, r.hunts ? 6 : 5);
      g.restore();
    }

    // Police and helicopters (A13): sight first, under every marker.
    const flash = Math.floor(this.time / 0.2) % 2 === 0;
    const allMarkers = (this.getMarkers ? this.getMarkers() : null) || [];
    const ghost = allMarkers.find((m) => m.kind === 'ghost');
    const rawMarkers = ghost ? allMarkers.filter((m) => m !== ghost) : allMarkers;
    const chaseMarkers = rawMarkers
      .filter((m) => m.chase != null)
      .map((m) => ({ m, d: Math.hypot(m.x - x, m.z - z) }))
      .sort((p, q) => p.d - q.d)
      .slice(0, CHASE_RADAR_MAX)
      .map((e) => e.m);
    const markers = [...rawMarkers.filter((m) => m.chase == null), ...chaseMarkers];
    markers.forEach((m, i) => {
      if (m.kind === 'heli') {
        if (m.search && m.search.r > 0) {
          const [hx, hy] = toScreen(m.search.x, m.search.z);
          const r = Math.max(4, m.search.r * s);
          const grad = g.createRadialGradient(hx, hy, 0, hx, hy, r);
          grad.addColorStop(0, 'rgba(235, 245, 255, 0.4)');
          grad.addColorStop(1, 'rgba(235, 245, 255, 0)');
          g.fillStyle = grad;
          g.beginPath();
          g.arc(hx, hy, r, 0, Math.PI * 2);
          g.fill();
        }
        return;
      }
      if (m.chase != null) return;
      const [mx, my] = toScreen(m.x, m.z);
      const rgb = m.active === false ? (m.sees ? [255, 166, 43] : [150, 160, 176]) : i % 2 ? BLUE : RED;
      const sight = sightOf(m, fogScale);
      const alpha = m.active === false ? (m.sees ? 0.34 : 0.22) : sight.half >= Math.PI ? 0.24 : 0.42;
      drawSight(g, mx, my, sight.r * s, screenYaw(m.yaw), sight.half, rgb, alpha);
    });

    const edgeMarkers = [];
    markers.forEach((m, i) => {
      const [mx, my] = toScreen(m.x, m.z);
      const dist = Math.hypot(mx - R, my - R);
      if (dist > R - 6) {
        if (m.chase == null) edgeMarkers.push({ m, mx, my, i });
        return;
      }
      g.save();
      g.translate(mx, my);
      if (m.kind === 'police' && m.sees && m.active !== false) {
        g.beginPath();
        g.arc(0, 0, 8, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        g.lineWidth = 1.4;
        g.stroke();
      }
      g.rotate(screenYaw(m.yaw));
      if (m.kind === 'heli') {
        heliIcon(g, m.type, m.waits ? 4.6 : 8.5, this.time);
      } else {
        const colour = m.active === false
          ? (m.sees ? (flash ? AMBER : '#7a5410') : '#9aa3b2')
          : (flash !== (i % 2 === 1) ? `rgb(${RED})` : `rgb(${BLUE})`);
        chevron(g, colour, 5.5);
      }
      g.restore();
    });

    for (const { m, mx, my } of edgeMarkers) {
      const ang = Math.atan2(my - R, mx - R);
      const er = R - 7;
      g.save();
      g.translate(R + Math.cos(ang) * er, R + Math.sin(ang) * er);
      g.rotate(ang);
      if (m.kind === 'heli') {
        g.translate(-3, 0);
        g.rotate(screenYaw(m.yaw) - ang);
        heliIcon(g, m.type, 5.5, this.time);
      } else {
        chevron(g, m.active === false ? '#9aa3b2' : flash ? `rgb(${RED})` : `rgb(${BLUE})`, 4.5);
      }
      g.restore();
    }

    if (routeInfo?.destination) {
      const dest = routeInfo.destination;
      const destX = Array.isArray(dest) ? dest[0] : dest.x;
      const destZ = Array.isArray(dest) ? dest[1] : dest.z;
      const [sx, sy] = toScreen(destX, destZ);
      const distFromCenter = Math.hypot(sx - R, sy - R);
      g.save();
      if (distFromCenter <= R - 8) {
        g.fillStyle = '#00e5ff';
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(sx, sy, 4.5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else {
        const ang = Math.atan2(sy - R, sx - R);
        g.translate(R + Math.cos(ang) * (R - 7), R + Math.sin(ang) * (R - 7));
        g.rotate(ang);
        chevron(g, '#00e5ff', 5);
      }
      g.restore();
    }
    const breakers = radarBreakers(this.getBreakers(), x, z, !!heat.pursuit);
    for (const br of breakers) {
      const [bx, by] = toScreen(br.x, br.z);
      const dist = Math.hypot(bx - R, by - R);
      g.save();
      if (dist <= R - 7) {
        g.translate(bx, by);
      } else {
        const ang = Math.atan2(by - R, bx - R);
        g.translate(R + Math.cos(ang) * (R - 7), R + Math.sin(ang) * (R - 7));
      }
      triangle(g, `rgb(${RED})`, 5.5);
      g.restore();
    }
    for (const lot of lotIcons) {
      if (!lot.edge) continue;
      g.save();
      g.translate(lot.sx, lot.sy);
      const pulseScale = lot.pulse ? lot.scale * (1 + 0.16 * Math.sin(this.time * 6)) : lot.scale;
      if (lot.pulse) {
        g.strokeStyle = `rgba(56, 155, 255, ${(0.35 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 6))).toFixed(2)})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, 8.5 + 1.5 * (0.5 + 0.5 * Math.sin(this.time * 6)), 0, Math.PI * 2);
        g.stroke();
      }
      g.scale(pulseScale, pulseScale);
      drawPoiIcon(g, lot.kind, 0, 0);
      if (lot.kind === 'hideout' && shut) shutBar(g);
      g.restore();
    }
    g.restore();

    if (ghost) {
      // STEALTH: what the police take for the player. Never under the player's own arrow, and off the map's edge it waits there.
      const [gx, gy] = toScreen(ghost.x, ghost.z);
      const off = Math.max(1, Math.hypot(gx - R, gy - R));
      const k = Math.min(Math.max(off, 20), R - 11) / off;
      g.save();
      g.translate(R + (gx - R) * k, R + (gy - R) * k);
      ghostMark(g, screenYaw(ghost.yaw), 9, this.time);
      g.restore();
    }

    // The player's arrow.
    g.fillStyle = '#ffb43c';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(R, R - 8);
    g.lineTo(R + 6, R + 7);
    g.lineTo(R, R + 4);
    g.lineTo(R - 6, R + 7);
    g.closePath();
    g.fill();
    g.stroke();

    // The rim: a dark ring, and the arc of the heat's progress to its next level, in this one's color.
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(10, 12, 18, 0.9)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(R, R, R - 3, 0, Math.PI * 2);
    g.stroke();
    const value = heat.value ?? level;
    const progress = level >= HEAT_MAX ? 1 : level > 0 ? Math.max(0, Math.min(1, value - Math.floor(value))) : 0;
    g.strokeStyle = 'rgba(255, 166, 43, 0.28)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(R, R, R - 3, 0, Math.PI * 2);
    g.stroke();
    if (progress > 0) {
      g.strokeStyle = heatColor(level);
      g.beginPath();
      g.arc(R, R, R - 3, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      g.stroke();
    }
    drawHunted(g, R, this.time, hunted);
    for (const m of boxMarks) {
      if (m.edge) drawPulsingBox(g, m, this.time);
    }
    const jam = Math.max(heat.racerJam ?? heatArg.racerJam ?? 0, heat.policeJam ?? heatArg.policeJam ?? 0);
    if (jam > 0) drawRadarRush(g, R, SIZE, this.time, jam);
    // North is world -Z; put an N on the ring in that direction.
    const nl = Math.hypot(cc, d) || 1;
    g.fillStyle = '#e9edf2';
    g.font = `10px ${FONT.display}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', R + (-cc / nl) * (R - 13), R + (-d / nl) * (R - 13));

    const hot = !!heat.pursuit;
    if (level !== this.shownLevel || hot !== this.shownHot) {
      this.shownLevel = level;
      this.shownHot = hot;
      if (this.flame.style) this.flame.style.display = level > 0 ? 'block' : 'none';
      this.flame.textContent = level > 0 ? `${level} HEAT` : '';
      if (this.flame.style) this.flame.style.color = heatColor(level);
      this.flame.classList?.toggle?.('hot', hot);
    }
  }
}

/** A small upright red triangle marker for pursuit breakers. @param {CanvasRenderingContext2D} g @param {string} colour @param {number} size */
function triangle(g, colour, size) {
  g.fillStyle = colour;
  g.strokeStyle = 'rgba(0, 0, 0, 0.9)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size * 0.92, size * 0.72);
  g.lineTo(-size * 0.92, size * 0.72);
  g.closePath();
  g.fill();
  g.stroke();
}

/** Draws crisp interference bands across the minimap while a racer jammer is within 80 m. @param {CanvasRenderingContext2D} g @param {number} r @param {number} size @param {number} time @param {number} strength */
function drawRadarRush(g, r, size, time, strength) {
  const tick = Math.floor(time * 24);
  g.save();
  g.beginPath();
  g.arc(r, r, r - 6, 0, Math.PI * 2);
  g.clip();
  for (let i = 0; i < 10; i++) {
    const h = Math.sin(tick * 12.9898 + i * 78.233) * 43758.5453;
    const f = h - Math.floor(h);
    const h2 = Math.sin(tick * 93.989 + i * 19.371) * 19731.137;
    const f2 = h2 - Math.floor(h2);
    const y = Math.floor(f * size);
    const bh = 2 + Math.floor(f2 * 7);
    const x = Math.floor((f2 - 0.5) * 44);
    const w = Math.floor(size * (0.45 + 0.55 * f));
    g.fillStyle = i % 3 === 0
      ? `rgba(255, 255, 255, ${(0.18 + 0.22 * strength).toFixed(2)})`
      : `rgba(176, 96, 255, ${(0.22 + 0.28 * strength).toFixed(2)})`;
    g.fillRect(x, y, w, bh);
  }
  const scanY = Math.floor(((time * 3.5) % 1) * size);
  g.fillStyle = `rgba(216, 176, 255, ${(0.35 * strength).toFixed(2)})`;
  g.fillRect(0, scanY, size, 3);
  g.restore();
}

/**
 * Somebody hunts the player: the whole rim beats red, faster the nearer they are, and a wedge on it points at each of them. It takes the place of the banner (Jc).
 * @param {CanvasRenderingContext2D} g @param {number} R @param {number} time @param {{ a: number, d: number }[]} hunted
 */
export function drawHunted(g, R, time, hunted) {
  if (!hunted.length) return;
  const near = 1 - Math.min(1, Math.min(...hunted.map((h) => h.d)) / 400);
  const beat = (0.5 + 0.5 * Math.sin(time * (5 + 9 * near))) ** 1.5;
  g.save();
  g.lineCap = 'butt';
  for (const [width, alpha] of [[14, 0.16 + 0.22 * beat], [5, 0.45 + 0.55 * beat]]) {
    g.strokeStyle = `rgba(${RED}, ${alpha.toFixed(2)})`;
    g.lineWidth = width;
    g.beginPath();
    g.arc(R, R, R - 3 - width * 0.25, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = `rgb(${RED})`;
  g.strokeStyle = 'rgba(10, 12, 18, 0.9)';
  g.lineWidth = 1.5;
  for (const { a, d } of hunted) {
    const size = 11 + 7 * (1 - Math.min(1, d / 400));
    g.save();
    g.translate(R + Math.cos(a) * (R - 2), R + Math.sin(a) * (R - 2));
    g.rotate(a);
    g.beginPath();
    g.moveTo(1, -size * 0.75);
    g.lineTo(1, size * 0.75);
    g.lineTo(-size, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  g.restore();
}

/** A small arrowhead pointing along +x. @param {CanvasRenderingContext2D} g @param {string} colour @param {number} size */
function chevron(g, colour, size) {
  g.fillStyle = colour;
  g.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(size, 0);
  g.lineTo(-size * 0.8, -size * 0.8);
  g.lineTo(-size * 0.35, 0);
  g.lineTo(-size * 0.8, size * 0.8);
  g.closePath();
  g.fill();
  g.stroke();
}

/**
 * A unit's sight: a wedge `half` radians either side of `ang` (a full disc at half = PI) filled with
 * its colour, strongest at the unit and fading to nothing at its reach.
 * @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {number} r pixels
 * @param {number} ang @param {number} half @param {number[]} rgb @param {number} alpha
 */
function drawSight(g, x, y, r, ang, half, rgb, alpha) {
  if (r < 2) return;
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  grad.addColorStop(0.6, `rgba(${rgb}, ${alpha * 0.35})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = grad;
  g.beginPath();
  if (half >= Math.PI) g.arc(x, y, r, 0, Math.PI * 2);
  else {
    g.moveTo(x, y);
    g.arc(x, y, r, ang - half, ang + half);
    g.closePath();
  }
  g.fill();
}

/**
 * Returns roads that touch the circle `(x, z, r)`, clipped to one run of `pts` from the first
 * touching point to the last with one more point at each end. A bounding box is cached on each
 * road object as `box` so far roads are skipped cheaply. Pure.
 * @template {{ pts?: number[], box?: { x0: number, z0: number, x1: number, z1: number } }} T
 * @param {readonly T[]} roads
 * @param {number} x @param {number} z @param {number} r
 * @returns {T[]}
 */
export function nearRoads(roads, x, z, r) {
  /** @type {T[]} */
  const out = [];
  if (!roads || !roads.length) return out;
  const r2 = r * r;
  for (let i = 0; i < roads.length; i++) {
    const road = roads[i];
    const pts = road.pts;
    if (!pts) continue;
    const n = pts.length & ~1;
    if (n < 2) continue;
    let box = road.box;
    if (!box) {
      let x0 = Infinity;
      let z0 = Infinity;
      let x1 = -Infinity;
      let z1 = -Infinity;
      for (let j = 0; j < n; j += 2) {
        const px = pts[j];
        const pz = pts[j + 1];
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (pz < z0) z0 = pz;
        if (pz > z1) z1 = pz;
      }
      box = { x0, z0, x1, z1 };
      road.box = box;
    }
    const dx = x < box.x0 ? box.x0 - x : x > box.x1 ? x - box.x1 : 0;
    const dz = z < box.z0 ? box.z0 - z : z > box.z1 ? z - box.z1 : 0;
    if (dx * dx + dz * dz > r2) continue;
    let first = -1;
    let last = -1;
    let ax = pts[0];
    let az = pts[1];
    let dpx = ax - x;
    let dpz = az - z;
    if (dpx * dpx + dpz * dpz <= r2) {
      first = 0;
      last = 0;
    }
    for (let j = 2; j < n; j += 2) {
      const bx = pts[j];
      const bz = pts[j + 1];
      dpx = bx - x;
      dpz = bz - z;
      if (dpx * dpx + dpz * dpz <= r2) {
        if (first < 0) first = j;
        last = j;
      } else {
        const abx = bx - ax;
        const abz = bz - az;
        const len2 = abx * abx + abz * abz;
        if (len2 > 0) {
          const t = ((x - ax) * abx + (z - az) * abz) / len2;
          if (t > 0 && t < 1) {
            const cx = ax + abx * t - x;
            const cz = az + abz * t - z;
            if (cx * cx + cz * cz <= r2) {
              if (first < 0) first = j - 2;
              last = j;
            }
          }
        }
      }
      ax = bx;
      az = bz;
    }
    if (first < 0) continue;
    const from = first > 0 ? first - 2 : 0;
    const to = last + 2 < n ? last + 2 : n - 2;
    if (from === 0 && to === n - 2) out.push(road);
    else out.push({ ...road, pts: pts.slice(from, to + 2) });
  }
  return out;
}

/**
 * Draws roads onto any 2D canvas context. `style` 'map' is the Tab map's bright roads, 'radar' the
 * minimap's greys.
 * @param {CanvasRenderingContext2D} g
 * @param {Array<{ pts?: number[], points?: number[][], w?: number, hw?: number, gravel?: boolean, walk?: boolean, cls?: string, lifted?: number[][][], open?: number[][][], bores?: number[][][] }>} roads
 * @param {number} [minWidth]
 * @param {'map' | 'radar'} [style]
 */
export function drawRoads(g, roads, minWidth = 0, style = 'map') {
  const radar = style === 'radar';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const r of roads) {
    if (r.walk) {
      g.strokeStyle = radar ? 'rgba(218, 228, 240, 0.88)' : 'rgba(220, 230, 242, 0.92)';
      g.lineWidth = Math.max(2.6, minWidth * 0.72);
      if (g.setLineDash) g.setLineDash([Math.max(2, minWidth * 0.8), Math.max(4.5, minWidth * 1.8)]);
      g.beginPath();
      if (r.pts) {
        for (let i = 0; i < r.pts.length; i += 2) {
          if (i) g.lineTo(r.pts[i], r.pts[i + 1]);
          else g.moveTo(r.pts[i], r.pts[i + 1]);
        }
      } else if (r.points) {
        for (let i = 0; i < r.points.length; i++) {
          if (i) g.lineTo(r.points[i][0], r.points[i][1]);
          else g.moveTo(r.points[i][0], r.points[i][1]);
        }
      }
      g.stroke();
      if (g.setLineDash) g.setLineDash([]);
      continue;
    }
    if (r.cls === 'expressway') {
      g.strokeStyle = radar ? 'rgba(196, 202, 212, 0.95)' : 'rgba(255, 255, 255, 0.95)';
    } else if (r.gravel || r.cls === 'rally') {
      g.strokeStyle = radar ? 'rgba(150, 120, 86, 0.85)' : 'rgba(196, 150, 96, 0.9)';
    } else if (r.cls === 'mountain') {
      g.strokeStyle = radar ? 'rgba(136, 142, 154, 0.85)' : 'rgba(180, 190, 205, 0.85)';
    } else {
      g.strokeStyle = radar ? 'rgba(148, 154, 166, 0.9)' : 'rgba(205, 212, 226, 0.9)';
    }
    const baseW = r.w ?? (r.hw ? r.hw * 2 : 6);
    g.lineWidth = Math.max(baseW, minWidth);
    if (r.bores && r.bores.length) {
      if (g.setLineDash) g.setLineDash([]);
      for (const run of r.open || []) {
        if (!run || run.length < 2) continue;
        g.beginPath();
        for (let i = 0; i < run.length; i++) {
          if (i) g.lineTo(run[i][0], run[i][1]);
          else g.moveTo(run[i][0], run[i][1]);
        }
        g.stroke();
      }
      if (g.setLineDash) g.setLineDash([Math.max(8, minWidth * 2.4), Math.max(6, minWidth * 1.8)]);
      for (const run of r.bores) {
        if (!run || run.length < 2) continue;
        g.beginPath();
        for (let i = 0; i < run.length; i++) {
          if (i) g.lineTo(run[i][0], run[i][1]);
          else g.moveTo(run[i][0], run[i][1]);
        }
        g.stroke();
      }
      if (g.setLineDash) g.setLineDash([]);
      continue;
    }
    g.beginPath();
    if (r.pts) {
      for (let i = 0; i < r.pts.length; i += 2) {
        if (i) g.lineTo(r.pts[i], r.pts[i + 1]);
        else g.moveTo(r.pts[i], r.pts[i + 1]);
      }
    } else if (r.points) {
      for (let i = 0; i < r.points.length; i++) {
        if (i) g.lineTo(r.points[i][0], r.points[i][1]);
        else g.moveTo(r.points[i][0], r.points[i][1]);
      }
    }
    g.stroke();
  }

  for (const r of roads) {
    if (!r.lifted || !r.lifted.length) continue;
    const baseW = (r.w ?? (r.hw ? r.hw * 2 : 6)) + 2;
    for (const run of r.lifted) {
      if (!run || run.length < 2) continue;
      g.strokeStyle = 'rgba(10, 15, 25, 0.95)';
      g.lineWidth = Math.max(baseW + 5, minWidth + 4);
      g.beginPath();
      for (let i = 0; i < run.length; i++) {
        if (i === 0) g.moveTo(run[i][0], run[i][1]);
        else g.lineTo(run[i][0], run[i][1]);
      }
      g.stroke();

      g.strokeStyle = r.cls === 'expressway' ? 'rgba(255, 255, 255, 0.98)' : 'rgba(230, 235, 245, 0.95)';
      g.lineWidth = Math.max(baseW, minWidth + 1);
      g.beginPath();
      for (let i = 0; i < run.length; i++) {
        if (i === 0) g.moveTo(run[i][0], run[i][1]);
        else g.lineTo(run[i][0], run[i][1]);
      }
      g.stroke();
    }
  }
}
