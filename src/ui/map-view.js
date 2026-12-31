/**
 * Pure map math, flight curve, road cell bucketing, snapping and label layout.
 * No three.js, no DOM, no clock and no randomness.
 */

import { clamp, lerp, smoothstep } from '../core/mathx.js';

export const MIN_ZOOM = 0.08;
export const MAX_ZOOM = 3;
export const START_SPAN = 1600;
export const WORLD_EDGE_PAD = 300;
export const OPEN_DURATION = 0.9;
export const CLOSE_DURATION = 0.5;
export const FLIGHT_CAM_END = 0.65;
export const FLIGHT_MAP_START = 0.45;
export const FLIGHT_HEIGHT = 260;
export const TOP_FOV = 62;
export const ZOOM_OUT_DURATION = 0.6;
export const GROUND_IMAGE_SIZE = 9376;
export const GROUND_BRIGHTNESS = 0.85;
export const GROUND_TINT = '#9db0c6';
export const ROAD_CELL_SIZE = 1000;
export const STREET_MIN_ZOOM = 0.12;
export const ROAD_LABEL_MIN_ZOOM = 0.25;
export const MIN_ROAD_WIDTH_PX = 1.2;
export const BADGE_SNAP_PX = 18;
export const ROAD_SNAP_PX = 14;
export const CLICK_MOVE_PX = 5;
export const PAN_SPEED_PX = 700;
export const PLAYER_CONE_HALF = Math.PI / 6;
export const ROUTE_PREVIEW_INTERVAL = 0.25;
export const EXPRESSWAY_COLOR = '#ffb43c';

/** @type {readonly [number, number, number, number]} */
export const TOP_DOWN_QUAT = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];

/** @typedef {'expressway' | 'ramp' | 'avenue' | 'street' | 'dirt' | 'walk'} RoadDrawClass */
/** @typedef {{ h: number, y: number, at: (x: number, z: number) => number }} MapLens the live camera: `h` meters over the plane at height `y` that `zoom` is right for, and the ground's height */
/** @typedef {{ width: number, height: number, camX: number, camZ: number, zoom: number, lens?: MapLens | null }} MapView */
/** @typedef {{ pos: [number, number, number], quat: [number, number, number, number], fov: number, near: number, far: number, fogNear: number, fogFar: number }} CameraPose */
/** @typedef {{ kind: string, name?: string, brand?: string, x: number, z: number }} MapPoi */
/** @typedef {{ id?: string, name?: string, jp?: string, cls?: string, surface?: string, walk?: number | string, gravel?: boolean, hw?: number, points: number[][], lifted?: number[][][], open?: number[][][], bores?: number[][][] }} MapRoad */
/** @typedef {{ key: string, cx: number, cz: number, x0: number, z0: number, x1: number, z1: number, cls: RoadDrawClass, runs: number[][][] }} RoadCell */
/** @typedef {{ text: string, jp: string, x: number, z: number, angle: number, cls: RoadDrawClass }} RoadLabel */
/** @typedef {{ kind: 'poi' | 'road' | 'ground', x: number, y?: number, z: number, sx: number, sy: number, name: string, distPx: number, poi?: MapPoi, road?: MapRoad }} SnapResult */

/**
 * Draw order and visual parameters for each road class.
 * @type {Record<RoadDrawClass, { color: string, casing: string, widthM: number, minZoom: number, dashed: boolean, dotted?: boolean, order: number }>}
 */
export const ROAD_STYLES = {
  street: { color: '#8f99a8', casing: 'rgba(6, 9, 14, 0.88)', widthM: 12, minZoom: STREET_MIN_ZOOM, dashed: false, order: 0 },
  dirt: { color: '#b58450', casing: 'rgba(18, 12, 8, 0.85)', widthM: 6.4, minZoom: 0, dashed: true, order: 1 },
  walk: { color: '#dce6f2', casing: 'rgba(8, 12, 18, 0.82)', widthM: 3.4, minZoom: 0, dashed: false, dotted: true, order: 2 },
  avenue: { color: '#f0f4f8', casing: 'rgba(6, 9, 14, 0.92)', widthM: 12.8, minZoom: 0, dashed: false, order: 3 },
  ramp: { color: '#e6a235', casing: 'rgba(12, 9, 5, 0.92)', widthM: 7.4, minZoom: 0, dashed: false, order: 4 },
  expressway: { color: EXPRESSWAY_COLOR, casing: 'rgba(12, 9, 5, 0.94)', widthM: 11.2, minZoom: 0, dashed: false, order: 5 },
};

/** @type {readonly RoadDrawClass[]} */
export const ROAD_CLASS_ORDER = ['street', 'dirt', 'walk', 'avenue', 'ramp', 'expressway'];

/** Canonical legend order and display labels. @type {readonly { kind: string, label: string }[]} */
export const LEGEND_ORDER = [
  { kind: 'station', label: 'GAS STATION' },
  { kind: 'start', label: 'RALLY START' },
  { kind: 'grid', label: 'RACE EVENTS' },
  { kind: 'toll', label: 'TOLL PLAZA' },
  { kind: 'police', label: 'POLICE' },
  { kind: 'garage', label: 'GARAGE' },
  { kind: 'hideout', label: 'HIDEOUT' },
  { kind: 'port', label: 'FISHING PORT' },
  { kind: 'breaker', label: 'PURSUIT BREAKER' },
  { kind: 'steps', label: 'STEPS' },
];

/**
 * Returns only the legend items whose kind appears in `pois`.
 * @param {readonly { kind: string }[] | null | undefined} pois
 * @returns {{ kind: string, label: string }[]}
 */
export function legendKinds(pois) {
  const present = new Set();
  if (pois) for (const p of pois) if (p?.kind) present.add(p.kind);
  return LEGEND_ORDER.filter((item) => present.has(item.kind));
}

/**
 * Ease in and out curve on [0, 1].
 * @param {number} t
 */
export function easeInOut(t) {
  return smoothstep(0, 1, t);
}

/**
 * Ground meters per CSS pixel for a straight-down perspective camera at height `heightM`.
 * @param {number} heightM
 * @param {number} fovDeg
 * @param {number} viewportHeight
 */
export function metersPerPixelAt(heightM, fovDeg, viewportHeight) {
  const h = Math.max(1, viewportHeight);
  const halfRad = (fovDeg * Math.PI) / 360;
  return (2 * heightM * Math.tan(halfRad)) / h;
}

/**
 * CSS pixels per ground meter matching `metersPerPixelAt`.
 * @param {number} heightM
 * @param {number} fovDeg
 * @param {number} viewportHeight
 */
export function zoomForHeight(heightM, fovDeg, viewportHeight) {
  const mpp = metersPerPixelAt(heightM, fovDeg, viewportHeight);
  return mpp > 0 ? 1 / mpp : MIN_ZOOM;
}

/**
 * Starting map zoom: 1.6 km across the shorter viewport side, clamped to zoom limits.
 * @param {number} width
 * @param {number} height
 */
export function startZoomFor(width, height) {
  return clamp(Math.min(width, height) / START_SPAN, MIN_ZOOM, MAX_ZOOM);
}

/** How much larger than on the plane something at height `y` is drawn, being nearer to the camera. @param {MapLens} lens @param {number} y */
const nearness = (lens, y) => lens.h / Math.max(lens.h * 0.1, lens.h - (y - lens.y));

/**
 * Converts world `(wx, wz)` to viewport CSS pixels `(x, y)`.
 * @param {number} wx
 * @param {number} wz
 * @param {MapView} view
 * @param {number} [wy] its height, the ground there when left out; it only counts under a lens
 * @returns {{ x: number, y: number }}
 */
export function worldToScreen(wx, wz, view, wy) {
  const k = view.lens ? nearness(view.lens, wy ?? view.lens.at(wx, wz)) : 1;
  return {
    x: view.width * 0.5 + (wx - view.camX) * view.zoom * k,
    y: view.height * 0.5 + (wz - view.camZ) * view.zoom * k,
  };
}

/**
 * Converts viewport CSS pixels `(sx, sy)` to world `(x, z)`.
 * @param {number} sx
 * @param {number} sy
 * @param {MapView} view
 * @returns {{ x: number, z: number }}
 */
export function screenToWorld(sx, sy, view) {
  const dx = (sx - view.width * 0.5) / view.zoom;
  const dz = (sy - view.height * 0.5) / view.zoom;
  let k = 1;
  // Which ground lies under the point depends on how high it is: a few steps settle it.
  if (view.lens) for (let i = 0; i < 5; i++) k = nearness(view.lens, view.lens.at(view.camX + dx / k, view.camZ + dz / k));
  return { x: view.camX + dx / k, z: view.camZ + dz / k };
}

/**
 * Converts browser client coordinates into logical canvas pixels using `getBoundingClientRect`.
 * @param {number} clientX
 * @param {number} clientY
 * @param {{ left: number, top: number, width: number, height: number }} rect
 * @param {number} viewWidth
 * @param {number} viewHeight
 * @returns {{ x: number, y: number }}
 */
export function clientToCanvas(clientX, clientY, rect, viewWidth, viewHeight) {
  const sx = rect.width > 0 ? viewWidth / rect.width : 1;
  const sy = rect.height > 0 ? viewHeight / rect.height : 1;
  return {
    x: (clientX - rect.left) * sx,
    y: (clientY - rect.top) * sy,
  };
}

/**
 * Clamps map camera center to the world bounds plus `pad` meters.
 * @param {number} camX
 * @param {number} camZ
 * @param {number} half
 * @param {number} [pad]
 * @returns {{ camX: number, camZ: number }}
 */
export function clampCamera(camX, camZ, half, pad = WORLD_EDGE_PAD) {
  const limit = Math.max(0, half + pad);
  return {
    camX: clamp(camX, -limit, limit),
    camZ: clamp(camZ, -limit, limit),
  };
}

/**
 * Zooms to `nextZoom` while keeping the world point under screen `(sx, sy)` fixed.
 * @param {MapView} view
 * @param {number} sx
 * @param {number} sy
 * @param {number} nextZoom
 * @param {number} half
 * @returns {{ camX: number, camZ: number, zoom: number }}
 */
export function zoomAt(view, sx, sy, nextZoom, half) {
  const zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
  const w = screenToWorld(sx, sy, view);
  const k = view.lens ? nearness({ ...view.lens, h: (view.lens.h * view.zoom) / zoom }, view.lens.at(w.x, w.z)) : 1;
  const rawX = w.x - (sx - view.width * 0.5) / (zoom * k);
  const rawZ = w.z - (sy - view.height * 0.5) / (zoom * k);
  const clamped = clampCamera(rawX, rawZ, half);
  return { camX: clamped.camX, camZ: clamped.camZ, zoom };
}

/**
 * True when pointer travel stays strictly under the click threshold (5 px).
 * @param {number} distPx
 */
export function isClickMove(distPx) {
  return distPx < CLICK_MOVE_PX;
}

/**
 * Converts pan axes into world delta at `speedPx` screen pixels per second,
 * normalizing magnitude > 1 so diagonals are never faster.
 * @param {number} ix
 * @param {number} iy
 * @param {number} zoom
 * @param {number} dt
 * @param {number} [speedPx]
 * @returns {{ dx: number, dz: number }}
 */
export function panDelta(ix, iy, zoom, dt, speedPx = PAN_SPEED_PX) {
  const len = Math.hypot(ix, iy);
  if (len <= 1e-6 || zoom <= 0 || dt <= 0) return { dx: 0, dz: 0 };
  const s = len > 1 ? 1 / len : 1;
  const step = (speedPx * dt) / zoom;
  return { dx: ix * s * step, dz: iy * s * step };
}

/**
 * Formats a distance in meters as `420 M` or `1.4 KM`.
 * @param {number} meters
 */
export function formatDist(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '';
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} KM` : `${Math.round(meters)} M`;
}

/**
 * Drawn pixel width of a road: never narrower than 1.2 px.
 * @param {number} widthM
 * @param {number} zoom
 */
export function roadWidthPx(widthM, zoom) {
  return Math.max(MIN_ROAD_WIDTH_PX, widthM * zoom);
}

/**
 * Maps a map road entry to its visual draw class.
 * @param {MapRoad} road
 * @returns {RoadDrawClass}
 */
export function roadDrawClass(road) {
  if (typeof road.walk === 'string' || road.surface === 'stone') return 'walk';
  if (road.gravel || road.surface === 'gravel' || road.surface === 'wood' || road.surface === 'riverbed' || road.surface === 'ford' || road.cls === 'rally' || road.cls === 'forest') return 'dirt';
  if (road.cls === 'expressway') return 'expressway';
  if (road.cls === 'ramp') return 'ramp';
  if (road.cls === 'street') return 'street';
  return 'avenue';
}

/**
 * @param {readonly [number, number, number]} a
 * @param {readonly [number, number, number]} b
 */
function cross3(a, b) {
  return /** @type {[number, number, number]} */ ([
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]);
}

/**
 * @param {readonly [number, number, number]} a
 * @param {readonly [number, number, number]} b
 */
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * @param {readonly [number, number, number]} v
 * @returns {[number, number, number]}
 */
function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * @param {readonly [number, number, number]} v
 * @param {readonly [number, number, number, number]} q
 * @returns {[number, number, number]}
 */
export function rotateByQuat(v, q) {
  const [vx, vy, vz] = v;
  const [qx, qy, qz, qw] = q;
  const ix = qw * vx + qy * vz - qz * vy;
  const iy = qw * vy + qz * vx - qx * vz;
  const iz = qw * vz + qx * vy - qy * vx;
  const iw = -qx * vx - qy * vy - qz * vz;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

/**
 * @param {readonly [number, number, number, number]} a
 * @param {readonly [number, number, number, number]} b
 * @returns {[number, number, number, number]}
 */
function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/**
 * @param {readonly [number, number, number, number]} q
 * @returns {[number, number, number, number]}
 */
function qConj(q) {
  return [-q[0], -q[1], -q[2], q[3]];
}

/**
 * @param {readonly [number, number, number, number]} q
 * @returns {[number, number, number, number]}
 */
function qNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/**
 * @param {readonly [number, number, number, number]} a
 * @param {readonly [number, number, number, number]} b
 * @param {number} t
 * @returns {[number, number, number, number]}
 */
function qSlerp(a, b, t) {
  let bx = b[0];
  let by = b[1];
  let bz = b[2];
  let bw = b[3];
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    return qNorm([
      lerp(a[0], bx, t),
      lerp(a[1], by, t),
      lerp(a[2], bz, t),
      lerp(a[3], bw, t),
    ]);
  }
  const theta0 = Math.acos(clamp(dot, -1, 1));
  const sin0 = Math.sin(theta0);
  const s0 = Math.sin((1 - t) * theta0) / sin0;
  const s1 = Math.sin(t * theta0) / sin0;
  return [
    a[0] * s0 + bx * s1,
    a[1] * s0 + by * s1,
    a[2] * s0 + bz * s1,
    a[3] * s0 + bw * s1,
  ];
}

/**
 * Converts orthonormal camera basis columns `(right, up, back)` into a unit quaternion.
 * @param {readonly [number, number, number]} r
 * @param {readonly [number, number, number]} u
 * @param {readonly [number, number, number]} b
 * @returns {[number, number, number, number]}
 */
function basisToQuat(r, u, b) {
  const m00 = r[0], m01 = u[0], m02 = b[0];
  const m10 = r[1], m11 = u[1], m12 = b[1];
  const m20 = r[2], m21 = u[2], m22 = b[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return qNorm([(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return qNorm([0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return qNorm([(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return qNorm([(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]);
}

/**
 * Builds an unrolled camera orientation looking along `dir` with horizontal right anchored
 * to `horizRight`, then twists around `dir` by `twist` radians toward north-up.
 * @param {readonly [number, number, number]} dir
 * @param {readonly [number, number, number]} horizRight
 * @param {readonly [number, number, number]} fallbackRight
 * @param {number} twist
 */
function frameQuat(dir, horizRight, fallbackRight, twist) {
  const proj = dot3(horizRight, dir);
  const rx = horizRight[0] - dir[0] * proj;
  const ry = horizRight[1] - dir[1] * proj;
  const rz = horizRight[2] - dir[2] * proj;
  const rLen = Math.hypot(rx, ry, rz);
  const r0 = rLen > 1e-4 ? /** @type {[number, number, number]} */ ([rx / rLen, ry / rLen, rz / rLen]) : norm3(fallbackRight);
  const u0 = norm3(cross3(r0, dir));
  const ct = Math.cos(twist);
  const st = Math.sin(twist);
  const r = /** @type {[number, number, number]} */ ([
    r0[0] * ct + u0[0] * st,
    r0[1] * ct + u0[1] * st,
    r0[2] * ct + u0[2] * st,
  ]);
  const u = /** @type {[number, number, number]} */ ([
    u0[0] * ct - r0[0] * st,
    u0[1] * ct - r0[1] * st,
    u0[2] * ct - r0[2] * st,
  ]);
  return basisToQuat(r, u, [-dir[0], -dir[1], -dir[2]]);
}

/**
 * Computes camera pose, fog and map opacity at normalized transition progress `u` in `[0, 1]`.
 * Camera moves along one smooth quadratic Bezier from `startPose` to 260 m straight over `carPos`
 * (north up) over `u` in `[0, 0.65]`; the drawn map fades in over `u` in `[0.45, 1]`.
 * @param {number} rawU
 * @param {CameraPose} startPose
 * @param {{ x: number, y: number, z: number }} carPos
 * @param {{ height?: number, topFov?: number, fogNear?: number, fogFar?: number, far?: number }} [opts]
 */
export function flightPose(rawU, startPose, carPos, opts = {}) {
  const u = clamp(rawU, 0, 1);
  const height = opts.height ?? FLIGHT_HEIGHT;
  const topFov = opts.topFov ?? TOP_FOV;
  const openFogNear = Math.max(startPose.fogNear, opts.fogNear ?? 1200);
  const openFogFar = Math.max(startPose.fogFar, opts.fogFar ?? 2400);
  const openFar = Math.max(startPose.far, opts.far ?? 2600);
  const camT = easeInOut(clamp(u / FLIGHT_CAM_END, 0, 1));
  const mapAlpha = easeInOut(clamp((u - FLIGHT_MAP_START) / (1 - FLIGHT_MAP_START), 0, 1));

  if (camT <= 0) {
    return {
      u,
      camT: 0,
      mapAlpha,
      pos: /** @type {[number, number, number]} */ ([startPose.pos[0], startPose.pos[1], startPose.pos[2]]),
      quat: /** @type {[number, number, number, number]} */ ([startPose.quat[0], startPose.quat[1], startPose.quat[2], startPose.quat[3]]),
      fov: startPose.fov,
      near: startPose.near,
      far: startPose.far,
      fogNear: startPose.fogNear,
      fogFar: startPose.fogFar,
      heightAboveCar: startPose.pos[1] - carPos.y,
      hideCockpit: false,
    };
  }

  const endPos = /** @type {[number, number, number]} */ ([carPos.x, carPos.y + height, carPos.z]);
  if (camT >= 1) {
    return {
      u,
      camT: 1,
      mapAlpha,
      pos: endPos,
      quat: /** @type {[number, number, number, number]} */ ([TOP_DOWN_QUAT[0], TOP_DOWN_QUAT[1], TOP_DOWN_QUAT[2], TOP_DOWN_QUAT[3]]),
      fov: topFov,
      near: Math.max(startPose.near, 1),
      far: openFar,
      fogNear: openFogNear,
      fogFar: openFogFar,
      heightAboveCar: height,
      hideCockpit: true,
    };
  }

  const p0 = startPose.pos;
  const p1 = /** @type {[number, number, number]} */ ([p0[0], p0[1] + (endPos[1] - p0[1]) * 0.45, p0[2]]);
  const omt = 1 - camT;
  const pos = /** @type {[number, number, number]} */ ([
    omt * omt * p0[0] + 2 * omt * camT * p1[0] + camT * camT * endPos[0],
    omt * omt * p0[1] + 2 * omt * camT * p1[1] + camT * camT * endPos[1],
    omt * omt * p0[2] + 2 * omt * camT * p1[2] + camT * camT * endPos[2],
  ]);

  const startFwd = rotateByQuat([0, 0, -1], startPose.quat);
  const startRight = rotateByQuat([1, 0, 0], startPose.quat);
  const hLen = Math.hypot(startFwd[0], startFwd[2]);
  const yaw0 = hLen > 1e-4 ? Math.atan2(startFwd[0], -startFwd[2]) : 0;
  const horizRight = /** @type {[number, number, number]} */ ([Math.cos(yaw0), 0, Math.sin(yaw0)]);

  const lookDist = Math.max(2, Math.hypot(carPos.x - p0[0], carPos.y + 1 - p0[1], carPos.z - p0[2]));
  const startTarget = /** @type {[number, number, number]} */ ([
    p0[0] + startFwd[0] * lookDist,
    p0[1] + startFwd[1] * lookDist,
    p0[2] + startFwd[2] * lookDist,
  ]);
  const target = /** @type {[number, number, number]} */ ([
    lerp(startTarget[0], carPos.x, camT),
    lerp(startTarget[1], carPos.y, camT),
    lerp(startTarget[2], carPos.z, camT),
  ]);
  const dir = norm3([target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]]);
  const qBase = frameQuat(dir, horizRight, startRight, yaw0 * camT);
  const q0 = frameQuat(norm3(startFwd), horizRight, startRight, 0);
  const deltaQ = qMul(startPose.quat, qConj(q0));
  const quat = qMul(qSlerp(deltaQ, [0, 0, 0, 1], camT), qBase);

  return {
    u,
    camT,
    mapAlpha,
    pos,
    quat,
    fov: lerp(startPose.fov, topFov, camT),
    near: lerp(startPose.near, Math.max(startPose.near, 1), camT),
    far: lerp(startPose.far, openFar, camT),
    fogNear: lerp(startPose.fogNear, openFogNear, camT),
    fogFar: lerp(startPose.fogFar, openFogFar, camT),
    heightAboveCar: pos[1] - carPos.y,
    hideCockpit: camT > 0.08,
  };
}

/**
 * Simplifies a 2D polyline by keeping vertices where perpendicular deviation exceeds `tolM`
 * or spacing exceeds 18 m, preserving endpoints.
 * @param {number[][]} pts
 * @param {number} [tolM]
 * @returns {number[][]}
 */
export function simplifyPolyline(pts, tolM = 0.35) {
  if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
  const out = [pts[0]];
  let last = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const next = pts[i + 1];
    const dx = next[0] - last[0];
    const dz = next[1] - last[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const err = Math.abs((p[0] - last[0]) * dz - (p[1] - last[1]) * dx) / len;
    if (err >= tolM || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 18) {
      out.push(p);
      last = p;
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Adds a polyline's segments into 1 km cell buckets keyed by `${cls}:${cx},${cz}`.
 * @param {Map<string, RoadCell>} map
 * @param {RoadDrawClass} cls
 * @param {number[][]} pts
 * @param {number} cellSize
 */
function bucketPolyline(map, cls, pts, cellSize) {
  /** @type {Map<string, number>} */
  const lastIndex = new Map();
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const c0 = Math.floor(Math.min(a[0], b[0]) / cellSize);
    const c1 = Math.floor(Math.max(a[0], b[0]) / cellSize);
    const r0 = Math.floor(Math.min(a[1], b[1]) / cellSize);
    const r1 = Math.floor(Math.max(a[1], b[1]) / cellSize);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cz = r0; cz <= r1; cz++) {
        const key = `${cls}:${cx},${cz}`;
        let cell = map.get(key);
        if (!cell) {
          cell = {
            key,
            cx,
            cz,
            x0: cx * cellSize,
            z0: cz * cellSize,
            x1: (cx + 1) * cellSize,
            z1: (cz + 1) * cellSize,
            cls,
            runs: [],
          };
          map.set(key, cell);
        }
        if (lastIndex.get(key) === i && cell.runs.length) {
          cell.runs[cell.runs.length - 1].push(b);
        } else {
          cell.runs.push([a, b]);
        }
        lastIndex.set(key, i + 1);
      }
    }
  }
}

/**
 * Buckets ground, lifted, and bore road polylines into `(class, 1 km cell)` chunks for fast culling and `Path2D` caching.
 * @param {readonly MapRoad[]} roads
 * @param {number} [cellSize]
 * @returns {{ cells: RoadCell[], liftedCells: RoadCell[], boreCells: RoadCell[] }}
 */
export function buildRoadCells(roads, cellSize = ROAD_CELL_SIZE) {
  /** @type {Map<string, RoadCell>} */
  const ground = new Map();
  /** @type {Map<string, RoadCell>} */
  const lifted = new Map();
  /** @type {Map<string, RoadCell>} */
  const boreMap = new Map();
  for (const r of roads) {
    const cls = roadDrawClass(r);
    if (r.bores && r.bores.length) {
      for (const run of r.open || []) {
        if (run && run.length >= 2) bucketPolyline(ground, cls, simplifyPolyline(run, 0.35), cellSize);
      }
      for (const run of r.bores) {
        if (run && run.length >= 2) bucketPolyline(boreMap, cls, simplifyPolyline(run, 0.35), cellSize);
      }
    } else if (r.points && r.points.length >= 2) {
      bucketPolyline(ground, cls, simplifyPolyline(r.points, 0.35), cellSize);
    }
    if (r.lifted && r.lifted.length) {
      for (const run of r.lifted) {
        if (run && run.length >= 2) bucketPolyline(lifted, cls, simplifyPolyline(run, 0.35), cellSize);
      }
    }
  }
  return {
    cells: [...ground.values()],
    liftedCells: [...lifted.values()],
    boreCells: [...boreMap.values()],
  };
}

/**
 * Projection height for the player's marker on the live map: when inside a bore, project onto
 * the mountain surface above it so the marker stays on top of the dashed bore line.
 * @param {any} ground
 * @param {{ x: number, y: number, z: number }} state
 */
export function playerMapY(ground, state) {
  if (ground?.roads?.hasBores && ground.roads.boreAt(state.x, state.z, state.y)) {
    return Math.max(state.y, ground.hf.at(state.x, state.z));
  }
  return state.y;
}

/**
 * Returns the cells whose world bounds overlap the current viewport (padded by `padPx`).
 * @param {readonly RoadCell[]} cells
 * @param {MapView} view
 * @param {number} [padPx]
 * @returns {RoadCell[]}
 */
export function visibleCells(cells, view, padPx = 12) {
  const tl = screenToWorld(-padPx, -padPx, view);
  const br = screenToWorld(view.width + padPx, view.height + padPx, view);
  const out = [];
  for (const c of cells) {
    if (c.x1 >= tl.x && c.x0 <= br.x && c.z1 >= tl.z && c.z0 <= br.z) out.push(c);
  }
  return out;
}

/**
 * Computes upright road label anchors along roads, avoiding duplicate dual-carriageway labels.
 * @param {readonly MapRoad[]} roads
 * @param {Record<string, string>} [areaJp]
 * @returns {RoadLabel[]}
 */
export function buildRoadLabels(roads, areaJp = {}) {
  /** @type {RoadLabel[]} */
  const labels = [];
  /** @type {Set<string>} */
  const seenDual = new Set();
  for (const r of roads) {
    const cls = roadDrawClass(r);
    if (cls === 'ramp' || !r.name || !r.points || r.points.length < 2) continue;
    if (cls === 'expressway' && r.id && r.id.endsWith('-r')) continue;
    const text = r.name.toUpperCase();
    if (cls === 'expressway' && seenDual.has(text)) continue;
    if (cls === 'expressway') seenDual.add(text);

    let total = 0;
    const cum = [0];
    for (let i = 1; i < r.points.length; i++) {
      total += Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]);
      cum.push(total);
    }
    if (cls === 'street' && total < 180) continue;
    if (total < 110) continue;

    const step = cls === 'expressway' ? 1100 : cls === 'avenue' ? 750 : cls === 'dirt' ? 600 : 420;
    const count = Math.max(1, Math.floor(total / step));
    const jp = r.jp || areaJp[r.name] || areaJp[text] || '';
    for (let k = 0; k < count; k++) {
      const targetS = (total * (k + 0.5)) / count;
      let idx = 1;
      while (idx < cum.length - 1 && cum[idx] < targetS) idx++;
      const a = r.points[idx - 1];
      const b = r.points[idx];
      const seg = Math.max(1e-4, cum[idx] - cum[idx - 1]);
      const t = clamp((targetS - cum[idx - 1]) / seg, 0, 1);
      const x = lerp(a[0], b[0], t);
      const z = lerp(a[1], b[1], t);
      const i0 = Math.max(0, idx - 3);
      const i1 = Math.min(r.points.length - 1, idx + 2);
      const dx = r.points[i1][0] - r.points[i0][0];
      const dz = r.points[i1][1] - r.points[i0][1];
      let angle = Math.atan2(dz, dx);
      if (angle > Math.PI / 2) angle -= Math.PI;
      else if (angle < -Math.PI / 2) angle += Math.PI;
      labels.push({ text, jp, x, z, angle, cls });
    }
  }
  return labels;
}

/**
 * Snaps screen point `(sx, sy)` to a badge within 18 px, else to the nearest visible road within 14 px.
 * @param {number} sx
 * @param {number} sy
 * @param {MapView} view
 * @param {readonly MapPoi[]} pois
 * @param {readonly MapRoad[]} roads
 * @returns {SnapResult}
 */
export function snapCursor(sx, sy, view, pois, roads) {
  /** @type {MapPoi | null} */
  let bestPoi = null;
  let bestPoiD = BADGE_SNAP_PX;
  let bestPoiSX = sx;
  let bestPoiSY = sy;
  for (const poi of pois || []) {
    const p = worldToScreen(poi.x, poi.z, view);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d <= bestPoiD) {
      bestPoiD = d;
      bestPoi = poi;
      bestPoiSX = p.x;
      bestPoiSY = p.y;
    }
  }
  if (bestPoi) {
    return {
      kind: 'poi',
      x: bestPoi.x,
      z: bestPoi.z,
      sx: bestPoiSX,
      sy: bestPoiSY,
      name: (bestPoi.name || bestPoi.kind || '').toUpperCase(),
      distPx: bestPoiD,
      poi: bestPoi,
    };
  }

  const world = screenToWorld(sx, sy, view);
  const maxWorld = ROAD_SNAP_PX / Math.max(1e-4, view.zoom);
  let bestWorldD = maxWorld;
  /** @type {MapRoad | null} */
  let bestRoad = null;
  let bestX = world.x;
  let bestZ = world.z;
  /** @type {number | undefined} */
  let bestY;

  for (const r of roads || []) {
    const cls = roadDrawClass(r);
    if (cls === 'street' && view.zoom < STREET_MIN_ZOOM) continue;
    const pts = r.points;
    if (!pts || pts.length < 2) continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      if (world.x < Math.min(ax, bx) - bestWorldD || world.x > Math.max(ax, bx) + bestWorldD) continue;
      if (world.z < Math.min(az, bz) - bestWorldD || world.z > Math.max(az, bz) + bestWorldD) continue;
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? clamp(((world.x - ax) * dx + (world.z - az) * dz) / l2, 0, 1) : 0;
      const qx = ax + dx * t;
      const qz = az + dz * t;
      const d = Math.hypot(world.x - qx, world.z - qz);
      if (d <= bestWorldD) {
        bestWorldD = d;
        bestRoad = r;
        bestX = qx;
        bestZ = qz;
        bestY = pts[i][2] === undefined ? undefined : pts[i][2] + ((pts[i + 1][2] ?? pts[i][2]) - pts[i][2]) * t;
      }
    }
  }

  if (bestRoad) {
    const sp = worldToScreen(bestX, bestZ, view);
    return {
      kind: 'road',
      x: bestX,
      y: bestY,
      z: bestZ,
      sx: sp.x,
      sy: sp.y,
      name: (bestRoad.name || bestRoad.id || '').toUpperCase(),
      distPx: bestWorldD * view.zoom,
      road: bestRoad,
    };
  }

  return {
    kind: 'ground',
    x: world.x,
    z: world.z,
    sx,
    sy,
    name: '',
    distPx: 0,
  };
}

/**
 * The live map: the world itself from straight above, through a lens (`fov`) that leaves the buildings standing. What is drawn over it is put
 * at its own height (`MapLens`), so that the drawn roads lie on the real ones, hills included. As the photo comes in the lens grows as long as
 * `flat`, since the photo has no depth. `span` is the meters from top to bottom it opens with, about what the traffic lives in round the player; between
 * `photoFrom` and `photoFull` it gives way to the photo. `speed` is how fast the world goes on.
 */
export const LIVE = { fov: 50, flat: 8, span: 520, photoFrom: 950, photoFull: 1250, speed: 0.12, roads: 0.34, roadsNear: 0.18 };

/** How much of the photo covers the live world at a zoom, 0 to 1. @param {number} zoom @param {number} viewportHeight */
export function photoAlpha(zoom, viewportHeight) {
  return easeInOut(clamp((viewportHeight / zoom - LIVE.photoFrom) / (LIVE.photoFull - LIVE.photoFrom), 0, 1));
}

/** A lens between two, `t` of the way, the picture changing evenly. @param {number} a @param {number} b degrees @param {number} t */
export function lensBetween(a, b, t) {
  const [ta, tb] = [Math.tan((a * Math.PI) / 360), Math.tan((b * Math.PI) / 360)];
  return (2 * Math.atan(ta * (tb / ta) ** t) * 180) / Math.PI;
}

/** The live map's lens at a zoom. @param {number} zoom @param {number} viewportHeight */
export const liveFov = (zoom, viewportHeight) => lensBetween(LIVE.fov, LIVE.flat, photoAlpha(zoom, viewportHeight));

/** Meters the camera keeps over the highest ground in sight: towers and trees stand on it. */
const OVER_TOPS = 160;

/**
 * The camera over (x, z) that shows the ground at height `y` at the map's own scale.
 * @param {number} x @param {number} z @param {number} y @param {number} zoom px/m @param {number} viewportHeight px @param {number} [fov]
 * @param {number} [top] the highest ground in sight: over mountains the camera goes up, its lens longer
 */
export function livePose(x, z, y, zoom, viewportHeight, fov = LIVE.fov, top = y) {
  const span = Math.min(LIVE.photoFull, viewportHeight / zoom);
  const height = Math.max(span / (2 * Math.tan((fov * Math.PI) / 360)), top - y + OVER_TOPS);
  return {
    pos: /** @type {[number, number, number]} */ ([x, y + height, z]),
    quat: TOP_DOWN_QUAT,
    fov: (2 * Math.atan(span / 2 / height) * 180) / Math.PI,
    near: Math.max(1, height - 500),
    far: height + 700,
    fogNear: height + 1000,
    fogFar: height + 2000,
  };
}

/** How fast the world goes on under the map, by the flight's progress: full in the car, slow above it. @param {number} u */
export function worldSpeed(u) {
  return lerp(1, LIVE.speed, easeInOut(clamp(u / FLIGHT_CAM_END, 0, 1)));
}
