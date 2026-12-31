/**
 * Full-screen tactical map overlay with camera flight transition, crisp `Path2D` road cells,
 * cold-tinted satellite ground (with vector coast fallback), snapping crosshair, mouse/key/pad
 * controls, waypoint routing, police/helicopter/racer markers and dynamic legend.
 */

import { GRID_STARTS } from '../race/grid.js';
import { AREA_JP, FALLS, LAKE, LAKES, QUARTERS, RALLY, RIVERS, WORLD_HALF, ZONES } from '../world/layout.js';
import { COAST, ISLANDS } from '../world/island.js';
import { clamp, lerp } from '../core/mathx.js';
import { KEYS, keyLabel } from '../core/input.js';
import { FONT as FACES } from '../render/fonts.js';
import { splitRoadByBores } from '../world/bores.js';
import { routeTo } from './route.js';
import {
  CLOSE_DURATION,
  FLIGHT_CAM_END,
  FLIGHT_HEIGHT,
  FLIGHT_MAP_START,
  GROUND_BRIGHTNESS,
  GROUND_IMAGE_SIZE,
  GROUND_TINT,
  LIVE,
  MIN_ZOOM,
  MAX_ZOOM,
  OPEN_DURATION,
  PLAYER_CONE_HALF,
  ROAD_CLASS_ORDER,
  ROAD_LABEL_MIN_ZOOM,
  ROAD_STYLES,
  ROUTE_PREVIEW_INTERVAL,
  TOP_FOV,
  ZOOM_OUT_DURATION,
  buildRoadCells,
  buildRoadLabels,
  clampCamera,
  clientToCanvas,
  easeInOut,
  flightPose,
  formatDist,
  isClickMove,
  legendKinds,
  livePose,
  lensBetween,
  liveFov,
  panDelta,
  photoAlpha,
  playerMapY,
  roadWidthPx,
  screenToWorld,
  snapCursor,
  startZoomFor,
  visibleCells,
  worldSpeed,
  worldToScreen,
  zoomAt,
  zoomForHeight,
} from './map-view.js';
import { ghostMark } from './ghost-mark.js';
import { heliIcon } from './heli-icon.js';
import { jobMarks } from '../race/job.js';

const FONT = FACES.display;
const FONT_JP = FACES.jp;
const AMBER = '#ffb43c';
const RED = '#e04040';
const INK = '#e9edf2';
const DIM = '#8b96a6';
const CYAN = '#00e5ff';
const VIOLET = '#b060ff';
const ELEVATED = 2.0;
const GLIDE_RATE = 8;
const KEY_ZOOM_RATE = 1.9;
const HEADER_H = 32;
const FOOTER_H = 26;
const GROUND_IMAGE_SRC = 'assets/map/kuroshio.jpg';
const MAP_BG = 'rgba(4, 6, 12, 0.9)';

/**
 * Extracts contiguous lifted runs (overpasses/viaducts) from a real `Road` object.
 * @param {any} r
 * @returns {number[][][]}
 */
function liftedRunsOf(r) {
  if (Array.isArray(r.lifted)) return r.lifted;
  if (!r.lifted || !r.lift || !r.path) return [];
  const runs = [];
  let cur = [];
  for (let i = 0; i < r.path.n; i++) {
    if (r.lift[i] > ELEVATED) {
      cur.push([r.path.x[i], r.path.z[i], r.h?.[i]]);
    } else if (cur.length) {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

/**
 * Extracts or builds map data structure from the world.
 * When `world.mapData` is present, it is returned directly.
 * @param {any} world
 */
export function mapDataOf(world) {
  if (world?.mapData) return world.mapData;

  const roads = [];
  if (world?.ground?.roads?.roads) {
    for (const r of world.ground.roads.roads) {
      const points = [];
      for (let i = 0; i < r.path.n; i++) {
        points.push([r.path.x[i], r.path.z[i], r.h?.[i]]);
      }
      if (r.path.closed) points.push([r.path.x[0], r.path.z[0], r.h?.[0]]);
      const isRally = r.surface === 'gravel' || r.surface === 'riverbed' || r.surface === 'ford';
      const isExpressway = r.hw >= 5 && !isRally;
      const isMountain = r.id === 'ss1' || r.id.startsWith('pass');
      const cls = r.def?.cls || (isRally ? 'rally' : isExpressway ? 'expressway' : isMountain ? 'mountain' : 'road');
      const name = r.name || r.id.toUpperCase();
      const lifted = liftedRunsOf(r);
      const boreSplit = r.bores?.length ? splitRoadByBores(r) : null;
      const boreRuns = boreSplit && world?.ground?.hf
        ? boreSplit.bores.map((run) => run.map((pt) => [pt[0], pt[1], Math.max(pt[2] ?? 0, world.ground.hf.at(pt[0], pt[1]))]))
        : boreSplit?.bores;
      roads.push({
        id: r.id,
        name,
        jp: r.def?.jp || AREA_JP[name] || '',
        cls,
        surface: r.surface,
        walk: r.walkKind || undefined,
        points,
        gravel: isRally,
        hw: r.hw,
        lifted: lifted.length ? lifted : undefined,
        open: boreSplit?.open,
        bores: boreRuns,
      });
    }
  }

  const pois = [];
  if (world?.scatter?.stations) {
    for (const s of world.scatter.stations) {
      pois.push({
        kind: 'station',
        name: s.pad.name,
        brand: s.brand,
        x: s.pad.cx,
        z: s.pad.cz,
      });
    }
  }

  if (world?.ground?.lots) {
    for (const p of world.ground.lots) {
      if (!p?.lot?.kind) continue;
      pois.push({
        kind: p.lot.kind,
        // A hundred roadside pits need no name each, and a smaller badge.
        name: p.lot.slope ? '' : p.lot.name || p.name,
        small: !!p.lot.slope,
        x: p.cx,
        z: p.cz,
      });
    }
  }

  if (world?.scatter?.highway?.plazas) {
    for (const plaza of world.scatter.highway.plazas) {
      pois.push({
        kind: 'toll',
        name: plaza.toll?.name || plaza.name || 'TOLL PLAZA',
        x: plaza.x,
        z: plaza.z,
      });
    }
  }

  if (world?.ground?.quays) {
    for (const q of world.ground.quays) {
      pois.push({
        kind: 'port',
        name: q.name,
        jp: q.jp || AREA_JP[q.name] || '',
        x: q.x0 + q.ux * (q.len * 0.5) + q.vx * (q.depth * 0.5),
        z: q.z0 + q.uz * (q.len * 0.5) + q.vz * (q.depth * 0.5),
      });
    }
  }

  if (world?.scatter?.breakers) {
    for (const b of world.scatter.breakers) {
      pois.push({
        kind: 'breaker',
        name: 'PURSUIT BREAKER',
        x: b.x,
        z: b.z,
        breaker: b,
      });
    }
  }

  if (world?.ground?.roads?.byId) {
    const ss1 = world.ground.roads.byId.get(RALLY.road);
    if (ss1) {
      const start = ss1.path.sample(RALLY.startS);
      pois.push({
        kind: 'start',
        name: RALLY.name || 'SS1 RALLY START',
        brand: 'rally',
        x: start.x,
        z: start.z,
      });
    }
  }

  if (world?.ground?.roads?.byId) {
    for (const st of GRID_STARTS) {
      const road = world.ground.roads.byId.get(st.road);
      if (!road) continue;
      const q = road.path.sample(st.dir > 0 ? st.s : road.path.length - st.s);
      pois.push({ kind: 'grid', name: `RACE EVENTS   ${st.name}`, x: q.x, z: q.z });
    }
  }

  // A port has its badge and name already.
  const zones = ZONES.filter((zn) => !pois.some((p) => p.name === zn.name)).map((zn) => {
    const jp = /** @type {any} */ (zn).jp || AREA_JP[zn.name] || '';
    return zn.circle
      ? { name: zn.name, jp, x: zn.circle.x, z: zn.circle.z, r: zn.circle.r }
      : { name: zn.name, jp, x: (zn.rect.x0 + zn.rect.x1) / 2, z: (zn.rect.z0 + zn.rect.z1) / 2, r: Math.min(zn.rect.x1 - zn.rect.x0, zn.rect.z1 - zn.rect.z0) / 2 };
  });

  // Rivers and falls carry their names on the map as the districts do.
  for (const r of /** @type {any[]} */ (RIVERS)) {
    const [x, z] = r.points[r.points.length >> 1];
    if (r.name) zones.push({ name: r.name, jp: r.jp, x, z, r: 90 });
  }
  for (const f of /** @type {any[]} */ (FALLS)) zones.push({ name: f.name, jp: f.jp, x: f.at[0], z: f.at[1], r: 90 });

  const half = world?.ground?.roads?.half || WORLD_HALF;
  return {
    bounds: { half },
    roads,
    pois,
    zones,
    water: { coast: COAST, islands: ISLANDS, lakes: LAKES },
  };
}

/**
 * Builds a `Path2D` for a list of polyline runs when `Path2D` is available.
 * @param {number[][][]} runs
 * @returns {Path2D | null}
 */
function pathOfRuns(runs) {
  if (typeof Path2D === 'undefined') return null;
  const p = new Path2D();
  for (const run of runs) {
    if (!run || run.length < 2) continue;
    p.moveTo(run[0][0], run[0][1]);
    for (let i = 1; i < run.length; i++) p.lineTo(run[i][0], run[i][1]);
  }
  return p;
}

/**
 * Strokes a cached cell bucket using `Path2D` in browsers or immediate calls in mock contexts.
 * @param {CanvasRenderingContext2D} g
 * @param {import('./map-view.js').RoadCell & { path?: Path2D | null }} cell
 * @param {import('./map-view.js').MapView} [view] under a lens each point is moved to where its height shows it
 */
function strokeCell(g, cell, view) {
  if (view?.lens) {
    g.beginPath();
    for (const run of cell.runs) {
      for (let i = 0; i < run.length; i++) {
        const p = worldToScreen(run[i][0], run[i][1], view, run[i][2]);
        const [x, z] = [view.camX + (p.x - view.width * 0.5) / view.zoom, view.camZ + (p.y - view.height * 0.5) / view.zoom];
        if (i) g.lineTo(x, z);
        else g.moveTo(x, z);
      }
    }
    g.stroke();
    return;
  }
  if (cell.path) {
    g.stroke(cell.path);
    return;
  }
  g.beginPath();
  for (const run of cell.runs) {
    if (!run || run.length < 2) continue;
    g.moveTo(run[0][0], run[0][1]);
    for (let i = 1; i < run.length; i++) g.lineTo(run[i][0], run[i][1]);
  }
  g.stroke();
}

/**
 * Draws the cold-tinted copy of the top-down ground image once on load.
 * @param {HTMLImageElement} img
 * @returns {HTMLCanvasElement | null}
 */
function tintGroundImage(img) {
  const cvs = document.createElement('canvas');
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  cvs.width = w;
  cvs.height = h;
  const cg = /** @type {CanvasRenderingContext2D | null} */ (cvs.getContext('2d'));
  if (!cg) return null;
  cg.fillStyle = '#000';
  cg.fillRect(0, 0, w, h);
  cg.globalAlpha = GROUND_BRIGHTNESS;
  cg.drawImage(img, 0, 0, w, h);
  cg.globalAlpha = 1;
  cg.globalCompositeOperation = 'multiply';
  cg.fillStyle = GROUND_TINT;
  cg.fillRect(0, 0, w, h);
  cg.globalCompositeOperation = 'source-over';
  return cvs;
}

export class MapScreen {
  /**
   * @param {HTMLElement} ui
   * @param {any} [world]
   * @param {() => Array<{ kind: 'police' | 'heli', x: number, z: number, yaw: number, active?: boolean, sees?: boolean, type?: 'hunter' | 'spotter' | 'gunship' | 'carrier', search?: { x: number, z: number, r: number } }>} [getMarkers]
   * @param {() => { route?: any, destination?: any, distance?: number, arrived?: boolean } | null} [getRoute]
   * @param {(pt: { x: number, y?: number, z: number }) => any} [setWaypoint]
   * @param {() => void} [clearWaypoint]
   * @param {{ getRacers?: () => Array<{ x: number, z: number, yaw: number, race?: { place: number, done?: boolean } | null }>, getRaces?: () => any[], getNet?: () => any }} [opts]
   */
  constructor(ui, world = null, getMarkers, getRoute, setWaypoint, clearWaypoint, opts = {}) {
    this.el = document.createElement('section');
    this.el.id = 'map';
    this.el.className = 'screen';
    ui.appendChild(this.el);

    this.canvas = document.createElement('canvas');
    this.el.appendChild(this.canvas);
    this.g = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));

    const lb = () => /** @type {any} */ (globalThis).window?.__lowbeam;
    this.world = world;
    this.getMarkers = getMarkers ?? (() => lb()?.getMarkers?.() ?? []);
    this.getRoute = getRoute ?? (() => lb()?.getRoute?.() ?? null);
    this.setWaypoint = setWaypoint ?? ((pt) => lb()?.setWaypoint?.(pt));
    this.clearWaypoint = clearWaypoint ?? (() => lb()?.clearWaypoint?.());
    this.getRacers = opts.getRacers ?? (() => {
      const agents = lb()?.drive?.traffic?.agents;
      if (!agents) return [];
      const out = [];
      for (const a of agents) {
        if (a?.kind?.id?.startsWith('rv-') && a.mode !== 'wreck' && (a.fade ?? 1) > 0) out.push(a);
      }
      return out;
    });
    this.getJobs = () => lb()?.drive?.jobs;
    this.getRaces = opts.getRaces ?? (() => lb()?.races?.list ?? []);
    this.getNet = opts.getNet ?? (() => lb()?.drive?.trafficNet ?? lb()?.tracker?.net ?? null);

    this.data = null;
    /** @type {Record<import('./map-view.js').RoadDrawClass, (import('./map-view.js').RoadCell & { path?: Path2D | null })[]>} */
    this.cellsByClass = { street: [], dirt: [], walk: [], avenue: [], ramp: [], expressway: [] };
    /** @type {(import('./map-view.js').RoadCell & { path?: Path2D | null })[]} */
    this.liftedCells = [];
    /** @type {(import('./map-view.js').RoadCell & { path?: Path2D | null })[]} */
    this.boreCells = [];
    /** @type {import('./map-view.js').RoadLabel[]} */
    this.roadLabels = [];
    /** @type {{ kind: string, label: string }[]} */
    this.legend = [];
    /** @type {{ sea: Path2D | null, land: Path2D | null, coast: Path2D | null, lakes: Path2D | null } | null} */
    this.waterPaths = null;

    /** @type {HTMLCanvasElement | null} */
    this.groundCanvas = null;
    this.groundTried = false;

    this.camX = 0;
    this.camZ = 0;
    this.zoom = 0.55;
    this.width = 800;
    this.height = 600;
    this.dpr = 1;

    /** @type {'closed' | 'opening' | 'open' | 'closing'} */
    this.phase = 'open';
    this.flightU = 1;
    this.mapAlpha = 1;
    this.flightCapable = false;
    /** @type {import('./map-view.js').CameraPose | null} */
    this.startPose = null;
    /** @type {{ x: number, y: number, z: number } | null} */
    this.carPos = null;
    /** @type {any} */
    this.driveRef = null;
    /** @type {any} */
    this.worldRef = null;
    /** @type {any} */
    this.carRef = null;
    /** @type {{ near: number, far: number } | null} */
    this.savedFog = null;
    this.savedCockpit = false;
    /** The ground's height under the live map's camera. */
    this.eyeY = 0;
    /** @type {HTMLCanvasElement | null} */
    this.roadLayer = null;
    /** @type {{ from: number, to: number, t: number, duration: number } | null} */
    this.autoZoom = null;
    /** @type {{ camX: number, camZ: number, zoom: number } | null} */
    this.closeFrom = null;

    /** @type {Set<string>} */
    this.pendingMapHits = new Set();
    /** @type {Set<string>} */
    this.pendingDriveHits = new Set();
    /** @type {Set<string>} */
    this.pendingDrivePadHits = new Set();
    this.wasEscDown = false;

    /** @type {'center' | 'mouse'} */
    this.cursorMode = 'center';
    this.mouseX = 400;
    this.mouseY = 300;
    this.dragging = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragMaxDist = 0;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.lastDragTime = 0;
    this.glideVX = 0;
    this.glideVZ = 0;
    this.hasMoved = false;

    this.previewKey = '';
    this.previewAt = -Infinity;
    /** @type {number | null} */
    this.previewDist = null;
    this.previewByRoad = false;

    this.bindEvents();
    this.resize();
    if (world) this.setWorld(world);
  }

  /** Attaches mouse, wheel, resize and focus-loss listeners. */
  bindEvents() {
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || this.phase !== 'open') return;
      const p = this.canvasPoint(e.clientX, e.clientY);
      this.dragging = true;
      this.dragStartX = p.x;
      this.dragStartY = p.y;
      this.lastMouseX = p.x;
      this.lastMouseY = p.y;
      this.dragMaxDist = 0;
      this.lastDragTime = performance.now();
      this.glideVX = 0;
      this.glideVZ = 0;
      this.mouseX = p.x;
      this.mouseY = p.y;
      this.cursorMode = 'mouse';
      this.autoZoom = null;
    });

    const onMove = (e) => {
      const p = this.canvasPoint(e.clientX, e.clientY);
      if (this.dragging) {
        const now = performance.now();
        const dx = p.x - this.lastMouseX;
        const dy = p.y - this.lastMouseY;
        const dtS = Math.max(0.008, (now - this.lastDragTime) / 1000);
        this.dragMaxDist = Math.max(this.dragMaxDist, Math.hypot(p.x - this.dragStartX, p.y - this.dragStartY));
        this.camX -= dx / this.zoom;
        this.camZ -= dy / this.zoom;
        this.clampView();
        const vx = (-dx / this.zoom) / dtS;
        const vz = (-dy / this.zoom) / dtS;
        this.glideVX = lerp(this.glideVX, vx, 0.45);
        this.glideVZ = lerp(this.glideVZ, vz, 0.45);
        this.lastMouseX = p.x;
        this.lastMouseY = p.y;
        this.lastDragTime = now;
        this.mouseX = p.x;
        this.mouseY = p.y;
        this.cursorMode = 'mouse';
        this.hasMoved = true;
      } else if (this.phase === 'open' || this.phase === 'opening') {
        if (p.x >= 0 && p.x <= this.width && p.y >= 0 && p.y <= this.height) {
          this.mouseX = p.x;
          this.mouseY = p.y;
          this.cursorMode = 'mouse';
        }
      }
    };

    const onUp = (e) => {
      if (!this.dragging || e.button !== 0) return;
      this.dragging = false;
      if (isClickMove(this.dragMaxDist)) {
        this.glideVX = 0;
        this.glideVZ = 0;
        if (this.phase === 'open') this.handleClick(e.clientX, e.clientY);
      } else if (performance.now() - this.lastDragTime > 80) {
        this.glideVX = 0;
        this.glideVZ = 0;
      }
    };

    const endDrag = () => {
      if (!this.dragging) return;
      this.dragging = false;
      this.glideVX = 0;
      this.glideVZ = 0;
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', endDrag);
    window.addEventListener('pointercancel', endDrag);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) endDrag();
      });
    }

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.phase === 'open' || this.phase === 'opening') {
        if (this.clearWaypoint) this.clearWaypoint();
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.phase !== 'open') return;
      const p = this.canvasPoint(e.clientX, e.clientY);
      this.mouseX = p.x;
      this.mouseY = p.y;
      this.cursorMode = 'mouse';
      this.autoZoom = null;
      this.glideVX = 0;
      this.glideVZ = 0;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const next = zoomAt(this.view(), p.x, p.y, this.zoom * factor, this.half());
      this.camX = next.camX;
      this.camZ = next.camZ;
      this.zoom = next.zoom;
    }, { passive: false });

    window.addEventListener('resize', () => this.resize());
  }

  /** What each key does here, the keys in boxes, round `x`. @param {CanvasRenderingContext2D} g @param {number} x @param {number} y */
  drawKeys(g, x, y) {
    const list = this.usingPad
      ? [['B', 'CLOSE'], ['L STICK', 'MOVE'], ['LT', ''], ['RT', 'ZOOM'], ['A', 'WAYPOINT']]
      : [[this.mapKey || 'TAB', 'CLOSE'], ['DRAG', 'MOVE'], ['WHEEL', 'ZOOM'], ['CLICK', 'WAYPOINT'], ['RIGHT CLICK', 'CLEAR']];
    const wide = (/** @type {string} */ t) => g.measureText?.(t)?.width ?? t.length * 6;
    const gap = (/** @type {string} */ what) => (what ? wide(what) + 24 : 0);
    let at = x - list.reduce((sum, [key, what]) => sum + wide(key) + 17 + gap(what), -18) / 2;
    g.textAlign = 'left';
    for (const [key, what] of list) {
      const w = wide(key) + 12;
      g.fillStyle = '#e9e4d6';
      g.fillRect(at, y - 8, w, 15);
      g.fillStyle = '#8d8777';
      g.fillRect(at, y + 5, w, 2);
      g.fillStyle = '#12151c';
      g.fillText(key, at + 6, y - 0.5);
      g.fillStyle = INK;
      if (what) g.fillText(what, at + w + 6, y);
      at += w + 5 + gap(what);
    }
  }

  /** @returns {import('./map-view.js').MapView} */
  view() {
    return { width: this.width, height: this.height, camX: this.camX, camZ: this.camZ, zoom: this.zoom, lens: this.lens };
  }

  half() {
    return this.data?.bounds?.half || WORLD_HALF;
  }

  clampView() {
    const c = clampCamera(this.camX, this.camZ, this.half());
    this.camX = c.camX;
    this.camZ = c.camZ;
  }

  /**
   * Maps browser client coordinates to CSS viewport coordinates on the canvas.
   * @param {number} clientX
   * @param {number} clientY
   */
  canvasPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect
      ? this.canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: this.width, height: this.height };
    return clientToCanvas(clientX, clientY, rect, this.width, this.height);
  }

  /** Active crosshair position in canvas CSS pixels. */
  cursorPoint() {
    return this.cursorMode === 'mouse'
      ? { x: this.mouseX, y: this.mouseY }
      : { x: this.width * 0.5, y: this.height * 0.5 };
  }

  /** Snaps a canvas point to the nearest badge (18 px) else road (14 px). @param {number} sx @param {number} sy */
  snapAt(sx, sy) {
    return snapCursor(sx, sy, this.view(), this.data?.pois || [], this.data?.roads || []);
  }

  /**
   * Places or removes the waypoint at the snapped cursor location.
   * @param {number} sx
   * @param {number} sy
   */
  toggleWaypointAt(sx, sy) {
    const snap = this.snapAt(sx, sy);
    const routeInfo = this.getRoute ? this.getRoute() : null;
    if (routeInfo?.destination) {
      const dest = routeInfo.destination;
      const dx = Array.isArray(dest) ? dest[0] : dest.x;
      const dz = Array.isArray(dest) ? dest[1] : dest.z;
      const wp = worldToScreen(dx, dz, this.view());
      if (Math.hypot(wp.x - snap.sx, wp.y - snap.sy) <= 18 || Math.hypot(wp.x - sx, wp.y - sy) <= 18) {
        if (this.clearWaypoint) this.clearWaypoint();
        return;
      }
    }
    if (this.setWaypoint) this.setWaypoint(snap.y === undefined ? { x: snap.x, z: snap.z } : { x: snap.x, y: snap.y, z: snap.z });
  }

  /**
   * Handles click on canvas to set or toggle waypoint at the snapped position.
   * @param {number} clientX
   * @param {number} clientY
   */
  handleClick(clientX, clientY) {
    const p = this.canvasPoint(clientX, clientY);
    this.toggleWaypointAt(p.x, p.y);
  }

  resize() {
    const w = Math.max(1, window.innerWidth || 800);
    const h = Math.max(1, window.innerHeight || 600);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    if (this.cursorMode === 'center') {
      this.mouseX = w * 0.5;
      this.mouseY = h * 0.5;
    }
  }

  /** @param {any} world */
  setWorld(world) {
    this.world = world;
    this.data = mapDataOf(world);
    this.buildVectors();
  }

  /** Builds per-class 1 km `Path2D` buckets, road labels, fallback water paths and legend list. */
  buildVectors() {
    this.cellsByClass = { street: [], dirt: [], walk: [], avenue: [], ramp: [], expressway: [] };
    this.liftedCells = [];
    this.boreCells = [];
    if (!this.data) return;

    const { cells, liftedCells, boreCells } = buildRoadCells(this.data.roads || []);
    for (const c of cells) {
      const entry = { ...c, path: pathOfRuns(c.runs) };
      this.cellsByClass[c.cls].push(entry);
    }
    for (const c of liftedCells) {
      this.liftedCells.push({ ...c, path: pathOfRuns(c.runs) });
    }
    for (const c of boreCells) {
      this.boreCells.push({ ...c, path: pathOfRuns(c.runs) });
    }
    this.roadLabels = buildRoadLabels(this.data.roads || [], AREA_JP);
    this.legend = [...legendKinds(this.data.pois || []), { kind: 'job', label: 'COURIER JOB' }, { kind: 'weapon', label: 'WEAPON CASE' }];
    if ((this.data.pois || []).some((p) => p?.kind === 'hide') && !this.legend.some((item) => item.kind === 'hide')) {
      this.legend.push({ kind: 'hide', label: 'HIDING SPOT' });
    }
    if (this.cellsByClass.walk.length && !this.legend.some((item) => item.kind === 'steps')) {
      this.legend.push({ kind: 'steps', label: 'STEPS' });
    }
    this.waterPaths = this.buildWaterPaths();
    this.previewKey = '';
  }

  /** Prebuilds world-space `Path2D` shapes for the fallback sea, land and lake layers. */
  buildWaterPaths() {
    if (typeof Path2D === 'undefined' || !this.data) return null;
    const half = this.half();
    const water = this.data.water;
    const landPolys = [
      ...(water?.coast && water.coast.length > 2 ? [water.coast] : []),
      ...(water?.islands || []).filter((p) => p && p.length > 2),
    ];
    let sea = null;
    let land = null;
    let coast = null;
    if (landPolys.length) {
      sea = new Path2D();
      sea.rect(-half - 1000, -half - 1000, (half + 1000) * 2, (half + 1000) * 2);
      land = new Path2D();
      coast = new Path2D();
      for (const poly of landPolys) {
        for (let i = 0; i < poly.length; i++) {
          const [px, pz] = poly[i];
          if (i === 0) {
            land.moveTo(px, pz);
            coast.moveTo(px, pz);
          } else {
            land.lineTo(px, pz);
            coast.lineTo(px, pz);
          }
        }
        land.closePath();
        coast.closePath();
      }
    }
    let lakes = null;
    const list = water?.lakes || (LAKE ? [LAKE] : []);
    if (list.length) {
      lakes = new Path2D();
      for (const lake of list) {
        lakes.moveTo(lake.x + lake.r, lake.z);
        lakes.arc(lake.x, lake.z, lake.r, 0, Math.PI * 2);
      }
    }
    return { sea, land, coast, lakes };
  }

  /** Loads `assets/map/kuroshio.jpg` once on first opening for Kuroshio-sized maps. */
  loadGroundOnce() {
    if (this.groundTried) return;
    this.groundTried = true;
    if (typeof Image === 'undefined' || this.half() < 4000) return;
    const img = new Image();
    img.onload = () => {
      this.groundCanvas = tintGroundImage(img);
    };
    img.onerror = () => {
      this.groundCanvas = null;
    };
    img.src = GROUND_IMAGE_SRC;
  }

  /**
   * Opens or closes the map overlay. Passing `{ drive, world }` starts the camera flight
   * from the exact driving view; without a drive the map simply fades in.
   * @param {boolean} on
   * @param {any} [car]
   * @param {{ drive?: any, world?: any }} [ctx]
   */
  show(on, car = null, ctx = {}) {
    if (!on) {
      this.cancelFlight();
      this.el.classList.remove('on');
      return;
    }
    this.el.classList.add('on');
    this.resize();
    if (!this.data && this.world) this.setWorld(this.world);
    this.loadGroundOnce();

    if (this.phase === 'closing') {
      this.phase = 'opening';
      this.pendingDriveHits.clear();
      this.pendingDrivePadHits.clear();
      return;
    }

    const drive = ctx.drive || null;
    const world = ctx.world || this.world;
    this.driveRef = drive;
    this.worldRef = world;
    this.carRef = car;
    this.dragging = false;
    this.glideVX = 0;
    this.glideVZ = 0;
    this.autoZoom = null;
    this.closeFrom = null;
    this.pendingMapHits.clear();
    this.pendingDriveHits.clear();
    this.pendingDrivePadHits.clear();
    this.cursorMode = 'center';
    this.mouseX = this.width * 0.5;
    this.mouseY = this.height * 0.5;
    this.hasMoved = false;

    const rig = drive?.rig;
    const cam = rig?.camera;
    const fog = world?.scene?.fog;
    if (car && cam && fog && typeof rig.applyFlight === 'function') {
      this.flightCapable = true;
      this.topY = undefined;
      this.savedFog = { near: fog.near, far: fog.far };
      this.readDrive();
      this.eyeY = car.state.y;
      this.savedCockpit = rig.view === 'cockpit';
      this.flightU = 0;
      this.mapAlpha = 0;
      this.phase = 'opening';
      this.camX = this.carPos.x;
      this.camZ = this.carPos.z;
      this.zoom = zoomForHeight(FLIGHT_HEIGHT, TOP_FOV, this.height);
    } else {
      this.flightCapable = false;
      this.lens = null;
      this.startPose = null;
      this.carPos = car ? { x: car.state.x, y: car.state.y, z: car.state.z } : null;
      this.savedFog = null;
      this.flightU = FLIGHT_MAP_START;
      this.mapAlpha = 0;
      this.phase = 'opening';
      if (car) {
        this.camX = car.state.x;
        this.camZ = car.state.z;
      }
      this.zoom = startZoomFor(this.width, this.height);
    }
  }

  /** Where the drive's own camera and the car are now: the flight's near end. */
  readDrive() {
    const cam = this.driveRef.rig.camera;
    const s = this.carRef.state;
    this.startPose = {
      pos: [cam.position.x, cam.position.y, cam.position.z],
      quat: [cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w],
      fov: cam.fov,
      near: cam.near,
      far: cam.far,
      fogNear: this.savedFog?.near ?? 1,
      fogFar: this.savedFog?.far ?? 1000,
    };
    this.carPos = { x: s.x, y: s.y, z: s.z };
  }

  /**
   * Lets the world go on slowly under the map, the car holding its road. The drive steps with its own camera, so the flight back lands where
   * the car is by then; the map follows the car until the player moves it.
   * @param {number} dt
   */
  stepWorld(dt) {
    if (!this.flightCapable || !this.carPos || typeof this.driveRef?.coast !== 'function') return;
    const { x, z } = this.carPos;
    this.driveRef.rig.applyFlight(null);
    this.driveRef.coast(Math.min(dt, 0.1) * worldSpeed(this.flightU));
    this.readDrive();
    if (this.phase === 'open' && !this.hasMoved && !this.dragging) {
      this.camX += this.carPos.x - x;
      this.camZ += this.carPos.z - z;
    }
  }

  /** Whether the photo hides the world whole, so that nobody has to draw it. */
  get covered() {
    return this.phase === 'open' && !!this.groundCanvas && (!this.flightCapable || photoAlpha(this.zoom, this.height) >= 1);
  }

  /** How much brighter the world is shown under the map: at night its streets are too dark to read from so high up. */
  get lift() {
    return 1 + 0.7 * this.mapAlpha * (this.worldRef?.look?.lamp ?? 0);
  }

  /** The camera the markers are drawn for, `h` meters over the plane at height `y`. @param {number} h @param {number} y */
  setLens(h, y) {
    this.lens = { h, y, at: (x, z) => Math.max(0, this.worldRef?.ground?.at?.(x, z, 1e4)?.h ?? y) };
  }

  /** Puts the camera over the map's middle. @param {number} dt @param {number} [fov] */
  applyLive(dt, fov = liveFov(this.zoom, this.height)) {
    if (!this.flightCapable) return;
    const height = (/** @type {number} */ x, /** @type {number} */ z) => Math.max(0, this.worldRef?.ground?.at?.(x, z, 1e4)?.h ?? this.eyeY);
    const keep = Math.exp(-4 * dt);
    this.eyeY = lerp(height(this.camX, this.camZ), this.eyeY, keep);
    let top = this.eyeY;
    const [a, b] = [this.width / this.zoom / 6, this.height / this.zoom / 6];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) top = Math.max(top, height(this.camX + i * a, this.camZ + j * b));
    this.topY = lerp(top, this.topY ?? top, keep);
    const pose = livePose(this.camX, this.camZ, this.eyeY, this.zoom, this.height, fov, this.topY);
    this.setLens(pose.pos[1] - this.eyeY, this.eyeY);
    this.driveRef?.rig?.applyFlight?.(pose);
    const fog = this.worldRef?.scene?.fog;
    if (fog) {
      fog.near = pose.fogNear;
      fog.far = pose.fogFar;
    }
    this.carRef?.showCockpit?.(false);
  }

  /** The end of the flight, from straight above on: the lens changes to the map's while the picture keeps its size. @param {number} dt */
  flightLens(dt) {
    if (this.flightU <= FLIGHT_CAM_END) return;
    const k = easeInOut((this.flightU - FLIGHT_CAM_END) / (1 - FLIGHT_CAM_END));
    if (k < 1 && !this.closeFrom) this.eyeY = this.carPos?.y ?? this.eyeY;
    this.applyLive(dt, lensBetween(TOP_FOV, liveFov(this.zoom, this.height), k));
  }

  /** Starts the reverse close transition from wherever the flight currently is. */
  requestClose() {
    if (this.phase === 'closed' || this.phase === 'closing') return;
    if (this.phase === 'open' || this.flightU >= FLIGHT_CAM_END) {
      this.closeFrom = { camX: this.camX, camZ: this.camZ, zoom: this.zoom };
    } else {
      this.closeFrom = null;
    }
    this.phase = 'closing';
    this.dragging = false;
    this.glideVX = 0;
    this.glideVZ = 0;
    this.autoZoom = null;
    this.pendingMapHits.clear();
  }

  /** Immediately restores camera, fog and cockpit state saved for the flight. */
  cancelFlight() {
    if (this.flightCapable) {
      this.driveRef?.rig?.applyFlight?.(null);
      const fog = this.worldRef?.scene?.fog;
      if (fog && this.savedFog) {
        fog.near = this.savedFog.near;
        fog.far = this.savedFog.far;
      }
      this.carRef?.showCockpit?.(this.savedCockpit);
    }
    this.flightCapable = false;
    this.lens = null;
    this.startPose = null;
    this.savedFog = null;
    this.closeFrom = null;
    this.autoZoom = null;
    this.dragging = false;
    this.glideVX = 0;
    this.glideVZ = 0;
    this.phase = 'closed';
    this.flightU = 0;
    this.mapAlpha = 0;
  }

  /** Returns and clears buffered drive key/pad presses collected during closing flight. */
  takeDriveHits() {
    const keys = [...this.pendingDriveHits];
    const pads = [...this.pendingDrivePadHits];
    this.pendingDriveHits.clear();
    this.pendingDrivePadHits.clear();
    return { keys, pads };
  }

  /** Applies buffered map key codes once the opening flight lands. @param {any} car */
  flushPendingMapHits(car) {
    if (!this.pendingMapHits.size) return;
    const hits = new Set(this.pendingMapHits);
    this.pendingMapHits.clear();
    if (hits.has('Backspace') && this.clearWaypoint) this.clearWaypoint();
    const panTap = hits.has('KeyW') || hits.has('KeyA') || hits.has('KeyS') || hits.has('KeyD')
      || hits.has('ArrowUp') || hits.has('ArrowLeft') || hits.has('ArrowDown') || hits.has('ArrowRight');
    const zoomIn = hits.has('Equal') || hits.has('NumpadAdd');
    const zoomOut = hits.has('Minus') || hits.has('NumpadSubtract');
    if (panTap || zoomIn || zoomOut) this.autoZoom = null;
    if (zoomIn || zoomOut) {
      const factor = zoomIn ? 1.15 : 1 / 1.15;
      const cp = this.cursorPoint();
      const next = zoomAt(this.view(), cp.x, cp.y, clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM), this.half());
      this.camX = next.camX;
      this.camZ = next.camZ;
      this.zoom = next.zoom;
    }
    if (hits.has('Home') && car) {
      this.camX = car.state.x;
      this.camZ = car.state.z;
      this.clampView();
      this.autoZoom = null;
      this.cursorMode = 'center';
      this.hasMoved = false;
    }
    if (hits.has('Enter') || hits.has('NumpadEnter')) {
      const cp = this.cursorPoint();
      this.toggleWaypointAt(cp.x, cp.y);
    }
  }

  /**
   * Advances camera flight and opacity. Returns `'closed'` when a close flight completes.
   * @param {number} dt
   * @param {any} car
   * @returns {'closed' | null}
   */
  stepFlight(dt, car) {
    const rig = this.driveRef?.rig;
    const fog = this.worldRef?.scene?.fog;
    if (this.phase === 'opening') {
      const span = this.flightCapable ? OPEN_DURATION : (1 - FLIGHT_MAP_START) * OPEN_DURATION;
      this.flightU = Math.min(1, this.flightU + dt / span);
      if (this.flightCapable && this.startPose && this.carPos) {
        const fp = flightPose(this.flightU, this.startPose, this.carPos);
        rig?.applyFlight?.(fp);
        if (fog) {
          fog.near = fp.fogNear;
          fog.far = fp.fogFar;
        }
        this.carRef?.showCockpit?.(!fp.hideCockpit && this.savedCockpit);
        this.mapAlpha = fp.mapAlpha;
        this.camX = this.carPos.x;
        this.camZ = this.carPos.z;
        this.zoom = zoomForHeight(Math.max(1, fp.heightAboveCar), fp.fov, this.height);
        this.setLens(Math.max(1, fp.heightAboveCar), this.carPos.y);
        this.flightLens(dt);
      } else {
        this.mapAlpha = easeInOut(clamp((this.flightU - FLIGHT_MAP_START) / (1 - FLIGHT_MAP_START), 0, 1));
      }
      if (this.flightU >= 1) {
        this.phase = 'open';
        this.mapAlpha = 1;
        if (this.flightCapable) {
          this.autoZoom = {
            from: this.zoom,
            to: this.height / LIVE.span,
            t: 0,
            duration: ZOOM_OUT_DURATION,
          };
        }
        this.flushPendingMapHits(car);
      }
      return null;
    }

    if (this.phase === 'closing') {
      this.flightU = Math.max(0, this.flightU - dt / CLOSE_DURATION);
      if (this.flightCapable && this.startPose && this.carPos) {
        const fp = flightPose(this.flightU, this.startPose, this.carPos);
        rig?.applyFlight?.(fp);
        if (fog) {
          fog.near = fp.fogNear;
          fog.far = fp.fogFar;
        }
        this.carRef?.showCockpit?.(!fp.hideCockpit && this.savedCockpit);
        this.mapAlpha = fp.mapAlpha;
        if (this.closeFrom && this.flightU > FLIGHT_CAM_END) {
          const k = easeInOut((this.flightU - FLIGHT_CAM_END) / (1 - FLIGHT_CAM_END));
          const fz = zoomForHeight(FLIGHT_HEIGHT, TOP_FOV, this.height);
          this.camX = lerp(this.carPos.x, this.closeFrom.camX, k);
          this.camZ = lerp(this.carPos.z, this.closeFrom.camZ, k);
          this.zoom = lerp(fz, this.closeFrom.zoom, k);
        } else {
          this.camX = this.carPos.x;
          this.camZ = this.carPos.z;
          this.zoom = zoomForHeight(Math.max(1, fp.heightAboveCar), fp.fov, this.height);
          this.setLens(Math.max(1, fp.heightAboveCar), this.carPos.y);
        }
        this.flightLens(dt);
      } else {
        this.mapAlpha = easeInOut(clamp((this.flightU - FLIGHT_MAP_START) / (1 - FLIGHT_MAP_START), 0, 1));
        if (this.flightU <= FLIGHT_MAP_START) this.flightU = 0;
      }
      if (this.flightU <= 0) {
        this.cancelFlight();
        return 'closed';
      }
    }
    return null;
  }

  /**
   * Updates map input, flight, panning, glide and zooming.
   * @param {import('../core/input.js').Input} input
   * @param {any} [car]
   * @param {number} [dt]
   * @returns {'closing' | 'opening' | 'closed' | 'close' | null}
   */
  update(input, car = null, dt = 1 / 60) {
    const stepDt = dt > 0 && dt < 0.25 ? dt : 1 / 60;
    const pad = typeof input.mapPad === 'function' ? input.mapPad() : null;
    const escDown = input.down?.has('Escape') || false;
    const escHit = (input.hit?.has('Escape') || false) || (escDown && !this.wasEscDown);
    this.wasEscDown = escDown;
    const toggleHit = input.pressed?.('map') || false;
    this.usingPad = !!input.usingPad;
    this.mapKey = keyLabel((input.bindings?.map ?? KEYS.map).find(Boolean) || '');
    const closeHit = escHit || !!pad?.close;

    if (this.phase === 'opening') {
      if (toggleHit || closeHit) {
        this.requestClose();
        return 'closing';
      }
      if (input.hit) {
        for (const code of input.hit) {
          if (code !== 'Tab' && code !== 'Escape') this.pendingMapHits.add(code);
        }
      }
      if (pad?.confirm) this.pendingMapHits.add('Enter');
      if (pad?.home) this.pendingMapHits.add('Home');
      this.stepFlight(stepDt, car);
      return null;
    }

    if (this.phase === 'closing') {
      if (toggleHit) {
        this.phase = 'opening';
        this.pendingDriveHits.clear();
        this.pendingDrivePadHits.clear();
        return 'opening';
      }
      if (input.hit) {
        for (const code of input.hit) {
          if (code !== 'Tab') this.pendingDriveHits.add(code);
        }
      }
      const padHit = /** @type {any} */ (input).padHit;
      if (padHit) {
        for (const action of padHit) {
          if (action !== 'map' && action !== 'mapConfirm' && action !== 'mapClose') {
            this.pendingDrivePadHits.add(action);
          }
        }
      }
      return this.stepFlight(stepDt, car);
    }

    if (this.phase === 'closed') return null;

    if (toggleHit || closeHit) {
      if (this.flightCapable) {
        this.requestClose();
        return 'closing';
      }
      return 'close';
    }

    if (this.autoZoom) {
      this.autoZoom.t += stepDt / this.autoZoom.duration;
      if (this.autoZoom.t >= 1) {
        this.zoom = this.autoZoom.to;
        this.autoZoom = null;
      } else {
        this.zoom = lerp(this.autoZoom.from, this.autoZoom.to, easeInOut(this.autoZoom.t));
      }
      this.clampView();
    }

    if (input.hit?.has('Backspace')) {
      if (this.clearWaypoint) this.clearWaypoint();
    }

    let keyX = 0;
    let keyY = 0;
    if (input.down?.has('KeyA') || input.down?.has('ArrowLeft')) keyX -= 1;
    if (input.down?.has('KeyD') || input.down?.has('ArrowRight')) keyX += 1;
    if (input.down?.has('KeyW') || input.down?.has('ArrowUp')) keyY -= 1;
    if (input.down?.has('KeyS') || input.down?.has('ArrowDown')) keyY += 1;

    const padX = pad?.panX || 0;
    const padY = pad?.panY || 0;
    const ix = keyX !== 0 ? keyX : padX;
    const iy = keyY !== 0 ? keyY : padY;
    if (keyX !== 0 || keyY !== 0 || Math.abs(padX) > 0 || Math.abs(padY) > 0) {
      // The keys move the map under the mouse, which stays where it is (Jc). A stick has no mouse.
      if (keyX === 0 && keyY === 0) this.cursorMode = 'center';
      this.autoZoom = null;
      this.glideVX = 0;
      this.glideVZ = 0;
      const d = panDelta(ix, iy, this.zoom, stepDt);
      this.camX += d.dx;
      this.camZ += d.dz;
      this.hasMoved = true;
      this.clampView();
    } else if (!this.dragging && (Math.abs(this.glideVX) > 0.2 || Math.abs(this.glideVZ) > 0.2)) {
      const oldX = this.camX;
      const oldZ = this.camZ;
      this.camX += this.glideVX * stepDt;
      this.camZ += this.glideVZ * stepDt;
      this.clampView();
      if (this.camX === oldX) this.glideVX = 0;
      if (this.camZ === oldZ) this.glideVZ = 0;
      const decay = Math.exp(-GLIDE_RATE * stepDt);
      this.glideVX *= decay;
      this.glideVZ *= decay;
    }

    let zoomDir = 0;
    if (input.down?.has('Equal') || input.down?.has('NumpadAdd')) zoomDir += 1;
    if (input.down?.has('Minus') || input.down?.has('NumpadSubtract')) zoomDir -= 1;
    if (pad && Math.abs(pad.zoom) > 0.05) zoomDir += pad.zoom;
    if (zoomDir !== 0) {
      zoomDir = clamp(zoomDir, -1, 1);
      if (pad && Math.abs(pad.zoom) > 0.05) this.cursorMode = 'center';
      this.autoZoom = null;
      const cp = this.cursorPoint();
      const next = zoomAt(this.view(), cp.x, cp.y, clamp(this.zoom * Math.exp(zoomDir * KEY_ZOOM_RATE * stepDt), MIN_ZOOM, MAX_ZOOM), this.half());
      this.camX = next.camX;
      this.camZ = next.camZ;
      this.zoom = next.zoom;
    }

    if ((input.down?.has('Home') || input.hit?.has('Home') || pad?.home) && car) {
      this.camX = car.state.x;
      this.camZ = car.state.z;
      this.clampView();
      this.glideVX = 0;
      this.glideVZ = 0;
      this.autoZoom = null;
      this.cursorMode = 'center';
      this.hasMoved = false;
    }

    if (input.hit?.has('Enter') || input.hit?.has('NumpadEnter') || pad?.confirm) {
      const cp = this.cursorPoint();
      this.toggleWaypointAt(cp.x, cp.y);
    }

    this.applyLive(stepDt);
    return null;
  }

  /**
   * Renders tactical map overlay.
   * @param {any} car
   */
  render(car) {
    // A change of the display's scale (another monitor, the browser's zoom) sends no resize event in every browser.
    if (window.innerWidth !== this.width || window.innerHeight !== this.height || Math.min(2, window.devicePixelRatio || 1) !== this.dpr) this.resize();
    if (!this.data) {
      if (car?.model?.group?.parent) this.setWorld(car.world || /** @type {any} */ (globalThis).window?.__lowbeam?.world);
      if (!this.data) return;
    }

    const g = this.g;
    const w = this.width;
    const h = this.height;
    const dpr = this.dpr;
    const alpha = this.phase === 'closed' ? 0 : this.phase === 'open' ? 1 : this.mapAlpha;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w * dpr, h * dpr);
    if (alpha <= 0.001) return;

    g.scale(dpr, dpr);
    g.save();
    g.globalAlpha = alpha;

    const cx = w * 0.5;
    const cy = h * 0.5;
    const z = this.zoom;
    const view = this.view();
    const toScreen = (/** @type {number} */ wx, /** @type {number} */ wz, /** @type {number} */ wy = undefined) => {
      const p = worldToScreen(wx, wz, view, wy);
      return [p.x, p.y];
    };

    const photo = this.flightCapable ? photoAlpha(z, h) : 1;
    if (photo <= 0.001) {
      // Nothing is painted over the world itself.
    } else if (this.groundCanvas) {
      g.globalAlpha = alpha * photo;
      g.fillStyle = '#07101c';
      const size = GROUND_IMAGE_SIZE * z;
      const [left, top] = [cx - size / 2 - this.camX * z, cy - size / 2 - this.camZ * z];
      // The sea beyond the photo, not under it: both let the same share of the live world through while they fade in.
      g.beginPath();
      g.rect(0, 0, w, h);
      g.rect(left, top, size, size);
      g.fill('evenodd');
      g.drawImage(this.groundCanvas, left, top, size, size);
    } else {
      g.fillStyle = MAP_BG;
      g.fillRect(0, 0, w, h);
      this.renderVectorGround(g, cx, cy, z, dpr);
    }
    g.globalAlpha = alpha;

    // From high up each quarter wears its color; near the ground its own lights tell it.
    for (const q of photo > 0.001 ? QUARTERS : []) {
      g.fillStyle = `rgba(${q.tint}, ${0.17 * photo})`;
      g.beginPath();
      for (const [x, y] of q.polygon.map(([px, pz]) => toScreen(px, pz))) g.lineTo(x, y);
      g.fill();
    }

    g.strokeStyle = 'rgba(255, 180, 60, 0.06)';
    g.lineWidth = 1;
    const gridStep = Math.max(48, 250 * z);
    const ox = ((cx - this.camX * z) % gridStep + gridStep) % gridStep;
    const oy = ((cy - this.camZ * z) % gridStep + gridStep) % gridStep;
    g.beginPath();
    for (let x = ox; x < w; x += gridStep) {
      g.moveTo(x, 0);
      g.lineTo(x, h);
    }
    for (let y = oy; y < h; y += gridStep) {
      g.moveTo(0, y);
      g.lineTo(w, y);
    }
    g.stroke();

    this.renderRoadLayer(g, view, cx, cy, z, dpr, alpha * lerp(lerp(LIVE.roads, LIVE.roadsNear, clamp((z - 1) / 1.5, 0, 1)), 1, photo));

    for (const race of this.getRaces()) {
      const racePts = race?.route?.points;
      if (!racePts || racePts.length < 2) continue;
      g.save();
      g.globalAlpha *= 0.85;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = VIOLET;
      g.lineWidth = 4;
      g.beginPath();
      for (let i = 0; i < racePts.length; i++) {
        const [rx, ry] = toScreen(racePts[i][0], racePts[i][1]);
        if (i === 0) g.moveTo(rx, ry);
        else g.lineTo(rx, ry);
      }
      g.stroke();
      g.restore();
      const fin = race.route.finish;
      if (fin) {
        const [fx, fy] = toScreen(fin.x, fin.z);
        if (fx >= -30 && fx <= w + 30 && fy >= -30 && fy <= h + 30) {
          g.save();
          g.translate(fx, fy);
          g.scale(0.85, 0.85);
          drawPoiIcon(g, 'start', 0, 0);
          g.restore();
        }
      }
    }

    const routeInfo = this.getRoute ? this.getRoute() : null;
    const route = routeInfo?.route;
    if (route && route.points && route.points.length >= 2) {
      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(0, 229, 255, 0.35)';
      g.lineWidth = Math.max(6, 7 * z);
      g.beginPath();
      for (let i = 0; i < route.points.length; i++) {
        const [rx, ry] = toScreen(route.points[i][0], route.points[i][1]);
        if (i === 0) g.moveTo(rx, ry);
        else g.lineTo(rx, ry);
      }
      g.stroke();

      g.strokeStyle = CYAN;
      g.lineWidth = Math.max(2.6, 3.8 * z);
      g.beginPath();
      for (let i = 0; i < route.points.length; i++) {
        const [rx, ry] = toScreen(route.points[i][0], route.points[i][1]);
        if (i === 0) g.moveTo(rx, ry);
        else g.lineTo(rx, ry);
      }
      g.stroke();
      g.restore();
    }

    if (routeInfo?.destination) {
      const dest = routeInfo.destination;
      const destX = Array.isArray(dest) ? dest[0] : dest.x;
      const destZ = Array.isArray(dest) ? dest[1] : dest.z;
      const [wpx, wpy] = toScreen(destX, destZ);
      if (wpx >= -60 && wpx <= w + 60 && wpy >= -60 && wpy <= h + 60) {
        g.save();
        const pulse = (Math.sin(performance.now() * 0.006) + 1) * 0.5;
        g.strokeStyle = 'rgba(0, 229, 255, 0.6)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(wpx, wpy, 11 + pulse * 4, 0, Math.PI * 2);
        g.stroke();

        g.fillStyle = CYAN;
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(wpx, wpy - 8, 6, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        g.beginPath();
        g.moveTo(wpx, wpy);
        g.lineTo(wpx - 4, wpy - 6);
        g.lineTo(wpx + 4, wpy - 6);
        g.closePath();
        g.fill();
        g.stroke();

        g.fillStyle = '#060a12';
        g.beginPath();
        g.arc(wpx, wpy - 8, 2.5, 0, Math.PI * 2);
        g.fill();

        const distStr = routeInfo.distance !== undefined ? formatDist(routeInfo.distance) : '';
        if (distStr) {
          g.fillStyle = CYAN;
          g.font = `bold 10px ${FONT}`;
          g.textAlign = 'center';
          g.fillText(`WAYPOINT // ${distStr}`, wpx, wpy - 20);
        }
        g.restore();
      }
    }

    if (z >= ROAD_LABEL_MIN_ZOOM) this.renderRoadLabels(g, view, toScreen);

    this.renderZones(g, w, h, z, toScreen);

    const cp = this.cursorPoint();
    const snap = this.snapAt(cp.x, cp.y);

    const pursuitOn = !!(this.driveRef?.police?.active ?? /** @type {any} */ (globalThis).window?.__lowbeam?.getHeat?.()?.pursuit);
    for (const poi of this.data.pois || []) {
      if (poi.kind === 'breaker' && poi.breaker && poi.breaker.t !== null) continue;
      const [px, py] = toScreen(poi.x, poi.z);
      if (px < -40 || px > w + 40 || py < -40 || py > h + 40) continue;
      if (poi.kind === 'breaker' && !pursuitOn) {
        g.save();
        g.globalAlpha *= 0.42;
        drawPoiIcon(g, poi.kind, px, py, poi.brand);
        g.restore();
      } else if (poi.small) {
        g.save();
        g.translate(px, py);
        g.scale(0.62, 0.62);
        drawPoiIcon(g, poi.kind, 0, 0);
        g.restore();
      } else {
        drawPoiIcon(g, poi.kind, px, py, poi.brand);
      }
      if (snap.kind === 'poi' && snap.poi === poi) {
        g.strokeStyle = CYAN;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(px, py, 12, 0, Math.PI * 2);
        g.stroke();
      }
      if (poi.name && ((poi.kind !== 'breaker' && (z >= 0.22 || poi.kind === 'start' || poi.kind === 'port')) || (snap.kind === 'poi' && snap.poi === poi))) {
        g.font = `9px ${FONT}`;
        g.textAlign = 'center';
        g.fillStyle = 'rgba(4, 6, 12, 0.85)';
        g.fillText(poi.name, px + 1, py + 15);
        g.fillStyle = poi.kind === 'start' ? AMBER : INK;
        g.fillText(poi.name, px, py + 14);
        if (poi.jp) {
          g.font = `9px ${FONT_JP}`;
          g.fillStyle = 'rgba(4, 6, 12, 0.85)';
          g.fillText(poi.jp, px + 1, py + 25);
          g.fillStyle = '#9fd8ec';
          g.fillText(poi.jp, px, py + 24);
        }
      }
    }

    // Jobs and cases wait at places that have an icon of their own, so they stand above it, side by side.
    for (const m of jobMarks(this.getJobs())) {
      const at = toScreen(m.x, m.z);
      const jx = at[0] + (m.kind === 'weapon' ? 16 : 0);
      const jy = at[1];
      if (jx < -30 || jx > w + 30 || jy < -30 || jy > h + 30) continue;
      g.save();
      g.translate(jx, jy - 19);
      g.scale(1.4, 1.4);
      drawPoiIcon(g, m.kind, 0, 0, /** @type {any} */ (m).color);
      g.restore();
    }

    // Near enough to see the cars themselves, a marker is only an outline round its car.
    const seeCars = photo < 0.5 && z >= 1;
    const carScale = Math.max(1.5, z * 0.7);
    const racers = (this.getRacers ? this.getRacers() : null) || [];
    for (const r of racers) {
      const [rx, ry] = toScreen(r.x, r.z);
      if (rx < -30 || rx > w + 30 || ry < -30 || ry > h + 30) continue;
      g.save();
      g.translate(rx, ry);
      g.rotate(-r.yaw);
      if (seeCars) g.scale(carScale, carScale);
      const color = /** @type {any} */ (r).hunts ? RED : VIOLET;
      g.fillStyle = color;
      g.strokeStyle = seeCars ? color : '#12081c';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, 7.5);
      g.lineTo(5.5, -5.5);
      g.lineTo(0, -2.5);
      g.lineTo(-5.5, -5.5);
      g.closePath();
      if (!seeCars) g.fill();
      g.stroke();
      g.restore();
      if (/** @type {any} */ (r).hunts) {
        g.save();
        g.font = `bold 11px ${FONT}`;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = 'rgba(4, 6, 12, 0.9)';
        g.fillText('HUNTER', rx + 10, ry + 1);
        g.fillStyle = RED;
        g.fillText('HUNTER', rx + 9, ry);
        g.restore();
      } else if (r.chase?.role === 'racer') {
        g.save();
        g.translate(rx + 12, ry);
        g.fillStyle = AMBER;
        g.strokeStyle = 'rgba(4, 6, 12, 0.9)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(0, -6);
        g.quadraticCurveTo(5, -1, 4.2, 3);
        g.arc(0, 2.6, 4.2, 0.1, Math.PI - 0.1);
        g.quadraticCurveTo(-5, -1, -2.5, -2.2);
        g.quadraticCurveTo(-1.2, 0, 0, 0);
        g.quadraticCurveTo(-0.8, -3, 0, -6);
        g.closePath();
        g.fill();
        g.stroke();
        g.font = `bold 11px ${FONT}`;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = 'rgba(4, 6, 12, 0.9)';
        g.fillText(String(r.chase.heat), 8, 1);
        g.fillStyle = AMBER;
        g.fillText(String(r.chase.heat), 7, 0);
        g.restore();
      } else if (r.race && !r.race.done && r.race.place) {
        g.save();
        g.font = `bold 11px ${FONT}`;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = 'rgba(4, 6, 12, 0.9)';
        g.fillText(String(r.race.place), rx + 10, ry + 1);
        g.fillStyle = VIOLET;
        g.fillText(String(r.race.place), rx + 9, ry);
        g.restore();
      }
    }

    const markers = (this.getMarkers ? this.getMarkers() : null) || [];
    const sirenRed = Math.floor(performance.now() / 200) % 2 === 0;
    for (const m of markers) {
      if (m.kind === 'heli' && m.search && m.search.r > 0) {
        const [spotX, spotY] = toScreen(m.search.x, m.search.z);
        const spotRadius = m.search.r * z;
        if (spotX + spotRadius >= -20 && spotX - spotRadius <= w + 20 && spotY + spotRadius >= -20 && spotY - spotRadius <= h + 20) {
          g.save();
          g.beginPath();
          g.arc(spotX, spotY, spotRadius, 0, Math.PI * 2);
          g.fillStyle = 'rgba(255, 255, 230, 0.22)';
          g.fill();
          g.strokeStyle = 'rgba(255, 255, 200, 0.55)';
          g.lineWidth = 1.5;
          g.stroke();
          g.restore();
        }
      }

      const [mx, my] = toScreen(m.x, m.z, m.y);
      if (mx < -40 || mx > w + 40 || my < -40 || my > h + 40) continue;

      if (m.kind === 'ghost') {
        g.save();
        g.translate(mx, my);
        ghostMark(g, Math.PI / 2 - m.yaw, 13, performance.now() / 1000);
        g.restore();
        continue;
      }
      g.save();
      g.translate(mx, my);
      g.rotate(-m.yaw);
      const outline = seeCars && m.kind !== 'heli';
      if (outline) g.scale(carScale, carScale);

      if (m.kind === 'heli') {
        g.rotate(Math.PI / 2);
        heliIcon(g, m.type, m.waits ? 8 : 12, performance.now() / 1000);
      } else {
        const colour = m.active === false
          ? (m.sees ? (sirenRed ? '#ffa62b' : '#7a5410') : '#9aa3b2')
          : (sirenRed ? '#ff2b3d' : '#2b7fff');
        g.fillStyle = colour;
        g.strokeStyle = outline ? colour : '#fff';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(0, 8);
        g.lineTo(6, -6);
        g.lineTo(0, -3);
        g.lineTo(-6, -6);
        g.closePath();
        if (!outline) g.fill();
        g.stroke();
      }
      g.restore();
    }

    if (car) {
      const s = car.state;
      const [px, py] = toScreen(s.x, s.z, playerMapY(this.worldRef?.ground, s));
      const heading = s.yaw;
      const canvasHeading = Math.atan2(Math.cos(heading), Math.sin(heading));

      g.save();
      const coneLen = 78;
      if (typeof g.createRadialGradient === 'function') {
        const grad = g.createRadialGradient(px, py, 0, px, py, coneLen);
        grad.addColorStop(0, 'rgba(255, 180, 60, 0.30)');
        grad.addColorStop(0.65, 'rgba(255, 180, 60, 0.10)');
        grad.addColorStop(1, 'rgba(255, 180, 60, 0)');
        g.fillStyle = grad;
      } else {
        g.fillStyle = 'rgba(255, 180, 60, 0.18)';
      }
      g.beginPath();
      g.moveTo(px, py);
      g.arc(px, py, coneLen, canvasHeading - PLAYER_CONE_HALF, canvasHeading + PLAYER_CONE_HALF);
      g.closePath();
      g.fill();

      const pulse = (performance.now() * 0.0009) % 1;
      g.strokeStyle = `rgba(255, 180, 60, ${(0.55 * (1 - pulse)).toFixed(3)})`;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(px, py, 9 + pulse * 15, 0, Math.PI * 2);
      g.stroke();

      g.translate(px, py);
      g.rotate(-heading);
      if (seeCars) g.scale(carScale, carScale);
      g.fillStyle = AMBER;
      g.strokeStyle = seeCars ? AMBER : '#000';
      g.lineWidth = seeCars ? 1.4 : 2;
      g.beginPath();
      g.moveTo(0, 10);
      g.lineTo(8, -8);
      g.lineTo(0, -4);
      g.lineTo(-8, -8);
      g.closePath();
      if (!seeCars) g.fill();
      g.stroke();
      g.restore();

      g.fillStyle = AMBER;
      g.font = `bold 10px ${FONT}`;
      g.textAlign = 'left';
      g.fillText(`${car.spec.name.toUpperCase()} // ${Math.round(s.speed * 3.6)} KM/H`, px + 14, py - 4);
      g.fillStyle = DIM;
      g.font = `9px ${FONT}`;
      g.fillText(`GEAR: ${s.gear < 0 ? 'R' : s.gear === 0 ? 'N' : s.gear}`, px + 14, py + 8);
    }

    this.renderFrame(g, w, h);
    if (this.phase === 'open' && (this.hasMoved || this.cursorMode === 'mouse' || !this.flightCapable)) this.renderCrosshair(g, w, h, cp, snap, car);
    g.restore();
  }

  /**
   * Draws fallback vector sea, land, coastline and lakes when `kuroshio.jpg` is absent or loading.
   * @param {CanvasRenderingContext2D} g
   * @param {number} cx @param {number} cy @param {number} z @param {number} dpr
   */
  renderVectorGround(g, cx, cy, z, dpr) {
    const wp = this.waterPaths;
    g.save();
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cx - this.camX * z), dpr * (cy - this.camZ * z));
    if (wp?.land && wp.sea) {
      g.fillStyle = 'rgba(10, 26, 46, 0.94)';
      g.fill(wp.sea);
      g.fillStyle = 'rgba(15, 20, 28, 0.96)';
      g.fill(wp.land);
      if (wp.coast) {
        g.strokeStyle = 'rgba(42, 168, 216, 0.65)';
        g.lineWidth = 2 / z;
        g.stroke(wp.coast);
      }
      if (wp.lakes) {
        g.fillStyle = 'rgba(20, 56, 86, 0.9)';
        g.fill(wp.lakes);
        g.strokeStyle = 'rgba(42, 168, 216, 0.55)';
        g.lineWidth = 1.5 / z;
        g.stroke(wp.lakes);
      }
      g.restore();
      return;
    }
    const water = this.data?.water;
    const landPolys = [
      ...(water?.coast && water.coast.length > 2 ? [water.coast] : []),
      ...(water?.islands || []).filter((p) => p && p.length > 2),
    ];
    if (landPolys.length) {
      const half = this.half();
      g.fillStyle = 'rgba(10, 26, 46, 0.94)';
      g.fillRect(-half - 1000, -half - 1000, (half + 1000) * 2, (half + 1000) * 2);
      g.fillStyle = 'rgba(15, 20, 28, 0.96)';
      for (const poly of landPolys) {
        g.beginPath();
        for (let i = 0; i < poly.length; i++) {
          if (i === 0) g.moveTo(poly[i][0], poly[i][1]);
          else g.lineTo(poly[i][0], poly[i][1]);
        }
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(42, 168, 216, 0.65)';
        g.lineWidth = 2 / z;
        g.stroke();
      }
    }
    const lakes = water?.lakes || (LAKE ? [LAKE] : []);
    if (lakes.length) {
      g.fillStyle = 'rgba(20, 56, 86, 0.9)';
      g.strokeStyle = 'rgba(42, 168, 216, 0.55)';
      g.lineWidth = 1.5 / z;
      for (const lake of lakes) {
        g.beginPath();
        g.arc(lake.x, lake.z, lake.r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
    g.restore();
  }

  /**
   * Draws only visible 1 km road cell buckets per class with dark casings and true widths.
   * @param {CanvasRenderingContext2D} g
   * @param {import('./map-view.js').MapView} view
   * @param {number} cx @param {number} cy @param {number} z @param {number} dpr
   */
  renderRoads(g, view, cx, cy, z, dpr) {
    g.save();
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cx - this.camX * z), dpr * (cy - this.camZ * z));
    g.lineCap = 'round';
    g.lineJoin = 'round';

    for (const cls of ROAD_CLASS_ORDER) {
      const style = ROAD_STYLES[cls];
      if (z < style.minZoom) continue;
      const list = visibleCells(this.cellsByClass[cls], view, view.lens ? 200 : 12);
      if (!list.length) continue;
      const fillPx = roadWidthPx(style.widthM, z);
      const fillW = fillPx / z;
      const caseW = (fillPx + (style.dotted ? 1.4 : 2.2)) / z;

      g.strokeStyle = style.casing;
      g.lineWidth = caseW;
      if (g.setLineDash) g.setLineDash(style.dotted ? [2 / z, 4.5 / z] : []);
      for (const cell of list) strokeCell(g, cell, view);

      g.strokeStyle = style.color;
      g.lineWidth = fillW;
      if (g.setLineDash) {
        if (style.dotted) g.setLineDash([2 / z, 4.5 / z]);
        else if (style.dashed) g.setLineDash([6 / z, 4 / z]);
      }
      for (const cell of list) strokeCell(g, cell, view);
      if ((style.dashed || style.dotted) && g.setLineDash) g.setLineDash([]);
    }

    const lifted = visibleCells(this.liftedCells, view, view.lens ? 200 : 12);
    if (lifted.length) {
      for (const cell of lifted) {
        const style = ROAD_STYLES[cell.cls];
        const fillPx = roadWidthPx(style.widthM, z);
        g.strokeStyle = 'rgba(4, 6, 12, 0.96)';
        g.lineWidth = (fillPx + 3.2) / z;
        strokeCell(g, cell, view);
        g.strokeStyle = style.color;
        g.lineWidth = fillPx / z;
        strokeCell(g, cell, view);
      }
    }

    const bores = visibleCells(this.boreCells, view, view.lens ? 200 : 12);
    if (bores.length) {
      for (const cell of bores) {
        const style = ROAD_STYLES[cell.cls];
        const fillPx = roadWidthPx(style.widthM, z);
        g.strokeStyle = style.casing;
        g.lineWidth = (fillPx + 2.2) / z;
        if (g.setLineDash) g.setLineDash([8 / z, 6 / z]);
        strokeCell(g, cell, view);
        g.strokeStyle = style.color;
        g.lineWidth = fillPx / z;
        strokeCell(g, cell, view);
      }
      if (g.setLineDash) g.setLineDash([]);
    }
    g.restore();
  }

  /**
   * The roads drawn whole on a sheet of their own and laid over the world at `alpha`: strokes that cross would show twice otherwise.
   * @param {CanvasRenderingContext2D} g @param {import('./map-view.js').MapView} view
   * @param {number} cx @param {number} cy @param {number} z @param {number} dpr @param {number} alpha
   */
  renderRoadLayer(g, view, cx, cy, z, dpr, alpha) {
    if (alpha > 0.99) {
      this.renderRoads(g, view, cx, cy, z, dpr);
      return;
    }
    if (!this.roadLayer) this.roadLayer = document.createElement('canvas');
    const sheet = this.roadLayer;
    if (sheet.width !== this.canvas.width || sheet.height !== this.canvas.height) {
      sheet.width = this.canvas.width;
      sheet.height = this.canvas.height;
    }
    const sg = /** @type {CanvasRenderingContext2D} */ (sheet.getContext('2d'));
    sg.setTransform(1, 0, 0, 1, 0, 0);
    sg.clearRect(0, 0, sheet.width, sheet.height);
    this.renderRoads(sg, view, cx, cy, z, dpr);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = alpha;
    g.drawImage(sheet, 0, 0);
    g.restore();
  }

  /**
   * Draws road names along visible roads from `0.25 px/m` on, spacing labels to avoid overlap.
   * @param {CanvasRenderingContext2D} g
   * @param {import('./map-view.js').MapView} view
   * @param {(wx: number, wz: number) => number[]} toScreen
   */
  renderRoadLabels(g, view, toScreen) {
    /** @type {[number, number][]} */
    const placed = [];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const lb of this.roadLabels) {
      if (lb.cls === 'street' && view.zoom < 0.65) continue;
      const [sx, sy] = toScreen(lb.x, lb.z);
      if (sx < -60 || sx > view.width + 60 || sy < HEADER_H || sy > view.height - FOOTER_H) continue;
      let tooClose = false;
      for (const [px, py] of placed) {
        if (Math.hypot(sx - px, sy - py) < 92) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      placed.push([sx, sy]);
      const size = lb.cls === 'expressway' ? 10 : lb.cls === 'street' ? 8 : 9;
      g.save();
      g.translate(sx, sy);
      g.rotate(lb.angle);
      g.font = `bold ${size}px ${FONT}`;
      g.strokeStyle = 'rgba(4, 6, 12, 0.92)';
      g.lineWidth = 3;
      if (typeof g.strokeText === 'function') g.strokeText(lb.text, 0, -size * 0.75);
      g.fillStyle = lb.cls === 'expressway' ? '#ffd080' : lb.cls === 'dirt' ? '#d8ad7e' : 'rgba(233, 237, 242, 0.92)';
      g.fillText(lb.text, 0, -size * 0.75);
      g.restore();
    }
  }

  /**
   * Draws area names with their Japanese name underneath.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w @param {number} h @param {number} z
   * @param {(wx: number, wz: number) => number[]} toScreen
   */
  renderZones(g, w, h, z, toScreen) {
    const enSize = clamp(Math.round(10 + z * 8), 10, 17);
    const jpSize = Math.max(9, Math.round(enSize * 0.78));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const zn of this.data.zones || []) {
      const [zx, zy] = toScreen(zn.x, zn.z);
      if (zx < -160 || zx > w + 160 || zy < -50 || zy > h + 50) continue;
      g.font = `bold ${enSize}px ${FONT}`;
      g.fillStyle = 'rgba(4, 6, 12, 0.65)';
      g.fillText(zn.name, zx + 1, zy + 1);
      g.fillStyle = 'rgba(233, 237, 242, 0.56)';
      g.fillText(zn.name, zx, zy);
      if (zn.jp) {
        g.font = `${jpSize}px ${FONT_JP}`;
        g.fillStyle = 'rgba(4, 6, 12, 0.65)';
        g.fillText(zn.jp, zx + 1, zy + enSize * 0.95 + 1);
        g.fillStyle = 'rgba(255, 180, 60, 0.58)';
        g.fillText(zn.jp, zx, zy + enSize * 0.95);
      }
    }
  }

  /**
   * Draws thin header, footer, legend (only present kinds), compass and scale bar.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w @param {number} h
   */
  renderFrame(g, w, h) {
    g.fillStyle = 'rgba(6, 10, 18, 0.78)';
    g.fillRect(0, 0, w, HEADER_H);
    g.strokeStyle = 'rgba(255, 180, 60, 0.4)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, HEADER_H);
    g.lineTo(w, HEADER_H);
    g.stroke();

    const title = this.half() >= 4000 ? '// KUROSHIO TACTICAL MAP' : '// KUROGANE TACTICAL MAP';
    g.fillStyle = AMBER;
    g.font = `bold 11px ${FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(title, 16, HEADER_H * 0.5);

    g.fillStyle = DIM;
    g.font = `9px ${FONT}`;
    g.textAlign = 'right';
    g.fillText(`SCALE ${(1 / this.zoom).toFixed(2)} M/PX`, w - 16, HEADER_H * 0.5);
    if (this.flightCapable) {
      g.textAlign = 'center';
      g.fillStyle = INK;
      g.fillText('SLOW MOTION', w * 0.5, HEADER_H * 0.5);
    }

    if (this.legend.length) {
      const legX = 16;
      const legY = HEADER_H + 8;
      const legH = 22 + this.legend.length * 18;
      g.fillStyle = 'rgba(6, 10, 18, 0.8)';
      g.fillRect(legX, legY, 162, legH);
      g.strokeStyle = 'rgba(255, 180, 60, 0.35)';
      g.lineWidth = 1;
      g.strokeRect(legX, legY, 162, legH);

      g.fillStyle = AMBER;
      g.font = `bold 8px ${FONT}`;
      g.textAlign = 'left';
      g.fillText('// LEGEND', legX + 10, legY + 12);

      let iy = legY + 28;
      for (const item of this.legend) {
        drawPoiIcon(g, item.kind, legX + 18, iy - 1);
        g.fillStyle = INK;
        g.font = `8px ${FONT}`;
        g.textAlign = 'left';
        g.fillText(item.label, legX + 34, iy);
        iy += 18;
      }
    }

    g.fillStyle = 'rgba(6, 10, 18, 0.78)';
    g.fillRect(0, h - FOOTER_H, w, FOOTER_H);
    g.strokeStyle = 'rgba(255, 180, 60, 0.4)';
    g.beginPath();
    g.moveTo(0, h - FOOTER_H);
    g.lineTo(w, h - FOOTER_H);
    g.stroke();

    g.fillStyle = DIM;
    g.font = `9px ${FONT}`;
    g.textBaseline = 'middle';
    this.drawKeys(g, w * 0.5, h - FOOTER_H * 0.5);

    const nX = w - 34;
    const nY = HEADER_H + 34;
    g.strokeStyle = 'rgba(255, 180, 60, 0.6)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(nX, nY, 15, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = RED;
    g.beginPath();
    g.moveTo(nX, nY - 11);
    g.lineTo(nX + 4, nY);
    g.lineTo(nX - 4, nY);
    g.closePath();
    g.fill();

    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(nX, nY + 11);
    g.lineTo(nX + 4, nY);
    g.lineTo(nX - 4, nY);
    g.closePath();
    g.fill();

    g.fillStyle = INK;
    g.font = `bold 8px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('N', nX, nY - 21);

    const sbX = 16;
    const sbY = h - FOOTER_H - 14;
    const mPerPx = 1 / this.zoom;
    let distM = 200;
    if (mPerPx * 100 > 1400) distM = 2000;
    else if (mPerPx * 100 > 700) distM = 1000;
    else if (mPerPx * 100 > 350) distM = 500;
    else if (mPerPx * 100 < 50) distM = 25;
    else if (mPerPx * 100 < 85) distM = 50;
    else if (mPerPx * 100 < 150) distM = 100;

    const barW = distM * this.zoom;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(sbX, sbY - 4);
    g.lineTo(sbX, sbY);
    g.lineTo(sbX + barW, sbY);
    g.lineTo(sbX + barW, sbY - 4);
    g.stroke();

    g.fillStyle = INK;
    g.font = `9px ${FONT}`;
    g.textAlign = 'left';
    g.fillText(distM >= 1000 ? `${distM / 1000} KM` : `${distM} M`, sbX + barW + 8, sbY - 2);
  }

  /**
   * Draws our own crosshair, snap ring, and throttled route/crow-flies tooltip.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w @param {number} h
   * @param {{ x: number, y: number }} cp
   * @param {import('./map-view.js').SnapResult} snap
   * @param {any} car
   */
  renderCrosshair(g, w, h, cp, snap, car) {
    if (snap.kind !== 'ground') {
      g.strokeStyle = CYAN;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(snap.sx, snap.sy, snap.kind === 'poi' ? 12 : 6, 0, Math.PI * 2);
      g.stroke();
      if (Math.hypot(snap.sx - cp.x, snap.sy - cp.y) > 2) {
        g.strokeStyle = 'rgba(0, 229, 255, 0.45)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(cp.x, cp.y);
        g.lineTo(snap.sx, snap.sy);
        g.stroke();
      }
    }

    g.strokeStyle = INK;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(cp.x - 10, cp.y);
    g.lineTo(cp.x - 3, cp.y);
    g.moveTo(cp.x + 3, cp.y);
    g.lineTo(cp.x + 10, cp.y);
    g.moveTo(cp.x, cp.y - 10);
    g.lineTo(cp.x, cp.y - 3);
    g.moveTo(cp.x, cp.y + 3);
    g.lineTo(cp.x, cp.y + 10);
    g.stroke();

    if (!car) return;
    const crow = Math.hypot(snap.x - car.state.x, snap.z - car.state.z);
    const key = `${Math.round(snap.x / 4)},${Math.round(snap.z / 4)}`;
    const now = performance.now() * 0.001;
    const net = this.getNet ? this.getNet() : null;
    if (net && key !== this.previewKey && now - this.previewAt >= ROUTE_PREVIEW_INTERVAL) {
      this.previewAt = now;
      this.previewKey = key;
      const rt = routeTo(net, { x: car.state.x, y: car.state.y, z: car.state.z, yaw: car.state.yaw }, { x: snap.x, y: snap.y, z: snap.z });
      if (rt) {
        this.previewDist = rt.length;
        this.previewByRoad = true;
      } else {
        this.previewDist = crow;
        this.previewByRoad = false;
      }
    }
    const useRoad = this.previewKey === key && this.previewByRoad && this.previewDist !== null;
    const dist = useRoad ? /** @type {number} */ (this.previewDist) : crow;
    const distText = `${formatDist(dist)}${useRoad ? ' BY ROAD' : ' DIRECT'}`;
    const nameText = snap.name || '';
    const line1 = nameText;
    const line2 = distText;

    g.font = `9px ${FONT}`;
    const w1 = line1 && typeof g.measureText === 'function' ? g.measureText(line1).width : line1.length * 6;
    const w2 = typeof g.measureText === 'function' ? g.measureText(line2).width : line2.length * 6;
    const boxW = Math.max(w1, w2) + 14;
    const boxH = line1 ? 30 : 18;
    let bx = snap.sx + 14;
    let by = snap.sy - boxH - 10;
    if (bx + boxW > w - 8) bx = snap.sx - boxW - 14;
    if (by < HEADER_H + 6) by = snap.sy + 14;

    g.fillStyle = 'rgba(6, 10, 18, 0.88)';
    g.fillRect(bx, by, boxW, boxH);
    g.strokeStyle = snap.kind === 'ground' ? 'rgba(255, 180, 60, 0.4)' : 'rgba(0, 229, 255, 0.65)';
    g.lineWidth = 1;
    g.strokeRect(bx, by, boxW, boxH);

    g.textAlign = 'left';
    g.textBaseline = 'top';
    if (line1) {
      g.fillStyle = INK;
      g.font = `bold 9px ${FONT}`;
      g.fillText(line1, bx + 7, by + 5);
      g.fillStyle = useRoad ? CYAN : AMBER;
      g.font = `8px ${FONT}`;
      g.fillText(line2, bx + 7, by + 17);
    } else {
      g.fillStyle = useRoad ? CYAN : AMBER;
      g.font = `8px ${FONT}`;
      g.fillText(line2, bx + 7, by + 5);
    }
  }
}

/**
 * Creates MapScreen instance.
 * @param {HTMLElement} ui
 * @param {any} [world]
 * @param {() => Array<{ kind: 'police' | 'heli', x: number, z: number, yaw: number, active?: boolean, sees?: boolean, type?: 'hunter' | 'spotter' | 'gunship' | 'carrier', search?: { x: number, z: number, r: number } }>} [getMarkers]
 * @param {() => { route?: any, destination?: any, distance?: number, arrived?: boolean } | null} [getRoute]
 * @param {(pt: { x: number, y?: number, z: number }) => any} [setWaypoint]
 * @param {() => void} [clearWaypoint]
 * @param {{ getRacers?: () => Array<{ x: number, z: number, yaw: number }>, getNet?: () => any }} [opts]
 */
export function mapScreen(ui, world = null, getMarkers, getRoute, setWaypoint, clearWaypoint, opts) {
  return new MapScreen(ui, world, getMarkers, getRoute, setWaypoint, clearWaypoint, opts);
}

/**
 * Draws the icon of a place onto a 2D canvas, as Most Wanted's radar does: a round badge in the
 * place's colour with a dark rim and a white glyph (a pump, a star, a wrench, a door, a gate, a
 * flag). The same icons on the minimap and the Tab map.
 * @param {CanvasRenderingContext2D} g
 * @param {string} kind
 * @param {number} px
 * @param {number} py
 * @param {string} [brand]
 */
export function drawPoiIcon(g, kind, px, py, brand) {
  if (kind === 'hide') {
    g.save();
    g.translate(px, py);
    g.beginPath();
    g.arc(0, 0, 7.2, 0, Math.PI * 2);
    g.fillStyle = 'rgba(8, 16, 28, 0.78)';
    g.fill();
    g.lineWidth = 3.2;
    g.strokeStyle = 'rgba(8, 10, 14, 0.92)';
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = '#389bff';
    g.stroke();
    g.strokeStyle = '#e9edf2';
    g.lineWidth = 1.4;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-4.8, 2.2);
    g.lineTo(-4.0, 0.2);
    g.lineTo(-2.6, -2.5);
    g.lineTo(2.6, -2.5);
    g.lineTo(4.0, 0.2);
    g.lineTo(4.8, 2.2);
    g.stroke();
    g.beginPath();
    g.moveTo(-3.6, 0.4);
    g.lineTo(3.6, 0.4);
    g.stroke();
    g.restore();
    return;
  }
  if (kind === 'steps') {
    g.save();
    g.translate(px, py);
    g.strokeStyle = '#dce6f2';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    if (g.setLineDash) g.setLineDash([1.6, 3.6]);
    g.beginPath();
    g.moveTo(-7, 0);
    g.lineTo(7, 0);
    g.stroke();
    if (g.setLineDash) g.setLineDash([]);
    g.restore();
    return;
  }
  if (kind === 'breaker') {
    g.save();
    g.translate(px, py);
    g.fillStyle = '#ff2b3d';
    g.strokeStyle = 'rgba(8, 10, 14, 0.95)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, -6.5);
    g.lineTo(6.2, 5.2);
    g.lineTo(-6.2, 5.2);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    return;
  }
  if (kind === 'grid') {
    g.save();
    g.translate(px, py);
    g.beginPath();
    g.arc(0, 0, 8, 0, Math.PI * 2);
    g.fillStyle = '#ffb21e';
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = 'rgba(8, 10, 14, 0.95)';
    g.stroke();
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        g.fillStyle = (i + j) % 2 ? '#14161a' : '#fff';
        g.fillRect(-3.4 + i * 2.2, -4.4 + j * 2.2, 2.2, 2.2);
      }
    }
    g.fillStyle = '#14161a';
    g.fillRect(-4.6, -4.8, 1.3, 9.6);
    g.restore();
    return;
  }
  if (kind === 'start') {
    g.fillStyle = '#fff';
    g.fillRect(px - 3, py - 9, 2, 17);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        g.fillStyle = (i + j) % 2 ? '#111' : '#fff';
        g.fillRect(px - 1 + i * 3, py - 9 + j * 3, 3, 3);
      }
    }
    return;
  }
  const colour = (kind === 'box' || kind === 'weapon') && brand
    ? brand
    : { station: brand === 'hoshi' ? '#2f6fe0' : '#ef6a1f', police: '#2456c8', garage: '#21a564', hideout: '#8a4fd8', toll: '#e09a20', port: '#1888a8', job: '#e8981c', drop: '#1fae62', weapon: '#d8412a', box: '#8f7434' }[kind] ?? '#6b7280';
  g.save();
  g.translate(px, py);
  g.beginPath();
  g.arc(0, 0, 7.5, 0, Math.PI * 2);
  g.fillStyle = colour;
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(8, 10, 14, 0.95)';
  g.stroke();
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  if (kind === 'station') {
    g.fillRect(-3.5, -4, 5, 8);
    g.fillStyle = colour;
    g.fillRect(-2.5, -3, 3, 2.4);
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(1.5, -2);
    g.lineTo(3.5, 0);
    g.lineTo(3.5, 3);
    g.stroke();
  } else if (kind === 'police') {
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? 2.2 : 5;
      const t = -Math.PI / 2 + (k * Math.PI) / 5;
      if (k) g.lineTo(Math.cos(t) * r, Math.sin(t) * r);
      else g.moveTo(Math.cos(t) * r, Math.sin(t) * r);
    }
    g.closePath();
    g.fill();
  } else if (kind === 'garage') {
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-3.5, 3.5);
    g.lineTo(2, -2);
    g.stroke();
    g.beginPath();
    g.arc(2.6, -2.6, 2.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = colour;
    g.beginPath();
    g.arc(3.4, -3.4, 1.2, 0, Math.PI * 2);
    g.fill();
  } else if (kind === 'hideout') {
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(5, -0.5);
    g.lineTo(3.5, -0.5);
    g.lineTo(3.5, 4.5);
    g.lineTo(-3.5, 4.5);
    g.lineTo(-3.5, -0.5);
    g.lineTo(-5, -0.5);
    g.closePath();
    g.fill();
    g.fillStyle = colour;
    g.fillRect(-1.2, 1, 2.4, 3.5);
  } else if (kind === 'job' || kind === 'drop') {
    g.fillRect(-4, -3.2, 8, 7);
    g.fillStyle = colour;
    g.fillRect(-0.9, -3.2, 1.8, 3.4);
  } else if (kind === 'box') {
    g.fillRect(-3.4, -3.4, 6.8, 6.8);
    g.fillStyle = colour;
    g.fillRect(-3.4, -0.6, 6.8, 1.2);
  } else if (kind === 'weapon') {
    g.fillRect(-5, -2.4, 10, 5);
    g.fillRect(-1.6, -4, 3.2, 1.8);
    g.fillStyle = colour;
    g.fillRect(-0.9, -0.8, 1.8, 2);
  } else if (kind === 'toll') {
    g.fillRect(-4.5, -1, 9, 2);
    g.fillRect(-4.5, -4, 2, 8);
  } else if (kind === 'port') {
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(0, -4.4);
    g.lineTo(0, 3.8);
    g.moveTo(-2.6, -2.1);
    g.lineTo(2.6, -2.1);
    g.stroke();
    g.beginPath();
    g.arc(0, 0.8, 3.4, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
    g.beginPath();
    g.arc(0, -4.5, 1.0, 0, Math.PI * 2);
    g.fill();
  } else {
    g.beginPath();
    g.arc(0, 0, 2.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
