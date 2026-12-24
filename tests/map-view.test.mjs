import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BADGE_SNAP_PX,
  CLICK_MOVE_PX,
  CLOSE_DURATION,
  FLIGHT_CAM_END,
  FLIGHT_HEIGHT,
  FLIGHT_MAP_START,
  MAX_ZOOM,
  MIN_ZOOM,
  OPEN_DURATION,
  PAN_SPEED_PX,
  ROAD_CELL_SIZE,
  ROAD_SNAP_PX,
  START_SPAN,
  STREET_MIN_ZOOM,
  TOP_DOWN_QUAT,
  TOP_FOV,
  WORLD_EDGE_PAD,
  buildRoadCells,
  buildRoadLabels,
  clampCamera,
  clientToCanvas,
  flightPose,
  formatDist,
  isClickMove,
  LIVE,
  legendKinds,
  livePose,
  metersPerPixelAt,
  panDelta,
  photoAlpha,
  roadDrawClass,
  roadWidthPx,
  rotateByQuat,
  screenToWorld,
  snapCursor,
  startZoomFor,
  visibleCells,
  worldSpeed,
  worldToScreen,
  zoomAt,
  zoomForHeight,
} from '../src/ui/map-view.js';

const SIZES = [
  { width: 800, height: 600 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];
const DPRS = [1, 2];

const EPS = 1e-6;

function near(a, b, tol = EPS, msg = '') {
  assert.ok(Math.abs(a - b) <= tol, `${msg}: expected ${a} ~= ${b} (diff ${Math.abs(a - b)})`);
}

function quatFromYawPitchRoll(yaw, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
  const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
  const cr = Math.cos(roll * 0.5), sr = Math.sin(roll * 0.5);
  return [
    cy * sp * cr + sy * cp * sr,
    sy * cp * cr - cy * sp * sr,
    cy * cp * sr - sy * sp * cr,
    cy * cp * cr + sy * sp * sr,
  ];
}

function projectToScreen(point, pose, width, height, dpr) {
  const dx = point.x - pose.pos[0];
  const dy = point.y - pose.pos[1];
  const dz = point.z - pose.pos[2];
  const [qx, qy, qz, qw] = pose.quat;
  const inv = [-qx, -qy, -qz, qw];
  const [vx, vy, vz] = rotateByQuat([dx, dy, dz], inv);
  if (vz >= -0.05) return null;
  const f = 1 / Math.tan((pose.fov * Math.PI) / 360);
  const aspect = (width * dpr) / (height * dpr);
  const ndcX = (vx * f) / (aspect * -vz);
  const ndcY = (vy * f) / -vz;
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (-ndcY * 0.5 + 0.5) * height,
    ndcX,
    ndcY,
  };
}

test('worldToScreen and screenToWorld invert cleanly across three sizes and two pixel ratios', () => {
  for (const { width, height } of SIZES) {
    for (const dpr of DPRS) {
      const view = { width, height, camX: -420.5, camZ: 1280.25, zoom: 0.42 };
      const pts = [
        [0, 0],
        [-420.5, 1280.25],
        [-2350, 2590],
        [3600, -3190],
      ];
      for (const [wx, wz] of pts) {
        const sc = worldToScreen(wx, wz, view);
        const back = screenToWorld(sc.x, sc.y, view);
        near(back.x, wx, 1e-5, `x round-trip ${width}x${height}@${dpr}`);
        near(back.z, wz, 1e-5, `z round-trip ${width}x${height}@${dpr}`);

        const rect = { left: 10, top: 20, width, height };
        const clientX = rect.left + sc.x;
        const clientY = rect.top + sc.y;
        const cp = clientToCanvas(clientX, clientY, rect, width, height);
        near(cp.x, sc.x, 1e-6);
        near(cp.y, sc.y, 1e-6);
        const physRect = { left: 0, top: 0, width: width * dpr, height: height * dpr };
        const pcp = clientToCanvas(sc.x * dpr, sc.y * dpr, physRect, width, height);
        near(pcp.x, sc.x, 1e-6);
        near(pcp.y, sc.y, 1e-6);
      }
    }
  }
});

test('zoomAt pins the world point under the cursor and respects zoom limits', () => {
  for (const { width, height } of SIZES) {
    for (const dpr of DPRS) {
      const half = 4000;
      const view = { width, height, camX: 300, camZ: -200, zoom: 0.55 };
      const sx = width * 0.31;
      const sy = height * 0.67;
      const before = screenToWorld(sx, sy, view);
      const next = zoomAt(view, sx, sy, 1.85, half);
      assert.equal(next.zoom, 1.85);
      const after = screenToWorld(sx, sy, { width, height, ...next });
      near(after.x, before.x, 1e-5, `zoomAt x ${width}x${height}@${dpr}`);
      near(after.z, before.z, 1e-5, `zoomAt z ${width}x${height}@${dpr}`);

      const low = zoomAt(view, sx, sy, 0.01, half);
      assert.equal(low.zoom, MIN_ZOOM);
      const high = zoomAt(view, sx, sy, 10, half);
      assert.equal(high.zoom, MAX_ZOOM);
    }
  }
});

test('clampCamera stops at world edge plus 300 m', () => {
  assert.equal(WORLD_EDGE_PAD, 300);
  const clamped = clampCamera(5000, -4900, 4000);
  assert.deepEqual(clamped, { camX: 4300, camZ: -4300 });
  const inside = clampCamera(-1200, 800, 4000);
  assert.deepEqual(inside, { camX: -1200, camZ: 800 });
});

test('panDelta moves at 700 px/s and diagonals are not faster', () => {
  const straight = panDelta(1, 0, 0.5, 1);
  near(straight.dx * 0.5, PAN_SPEED_PX, 1e-6);
  near(straight.dz, 0, 1e-6);

  const diag = panDelta(1, 1, 0.5, 1);
  near(Math.hypot(diag.dx, diag.dz) * 0.5, PAN_SPEED_PX, 1e-6);

  const halfStick = panDelta(0.5, 0, 0.5, 1);
  near(halfStick.dx * 0.5, PAN_SPEED_PX * 0.5, 1e-6);
});

test('snapCursor prefers badges within 18 px over roads within 14 px', () => {
  const view = { width: 1280, height: 720, camX: 0, camZ: 0, zoom: 1 };
  const pois = [{ kind: 'station', name: 'Kitsune Oil', x: 12, z: 0 }];
  const roads = [{ id: 'r1', name: 'Route 1', cls: 'expressway', points: [[-100, 0], [100, 0]] }];

  const onBadge = snapCursor(640, 360, view, pois, roads);
  assert.equal(onBadge.kind, 'poi');
  assert.equal(onBadge.x, 12);
  assert.equal(onBadge.z, 0);
  assert.equal(onBadge.name, 'KITSUNE OIL');

  const outsideBadge = snapCursor(640 + 12 + BADGE_SNAP_PX + 1, 360 + ROAD_SNAP_PX - 1, view, pois, roads);
  assert.equal(outsideBadge.kind, 'road');
  near(outsideBadge.z, 0, 1e-6);
  assert.equal(outsideBadge.name, 'ROUTE 1');

  const openGround = snapCursor(640 + 100, 360 + ROAD_SNAP_PX + 1, view, pois, roads);
  assert.equal(openGround.kind, 'ground');
  assert.equal(openGround.name, '');

  const streetOnly = [{ id: 's1', name: 'Back Street', cls: 'street', points: [[-100, 0], [100, 0]] }];
  const hiddenStreet = snapCursor(640, 360, { ...view, zoom: STREET_MIN_ZOOM - 0.01 }, [], streetOnly);
  assert.equal(hiddenStreet.kind, 'ground');
});

test('click vs drag threshold is strictly under 5 px', () => {
  assert.equal(CLICK_MOVE_PX, 5);
  assert.equal(isClickMove(0), true);
  assert.equal(isClickMove(4.99), true);
  assert.equal(isClickMove(5), false);
  assert.equal(isClickMove(12), false);
});

test('flightPose starts and ends exactly, keeps the car in view, and works for all headings and cockpit', () => {
  assert.equal(OPEN_DURATION, 0.9);
  assert.equal(CLOSE_DURATION, 0.5);
  assert.equal(FLIGHT_CAM_END, 0.65);
  assert.equal(FLIGHT_MAP_START, 0.45);
  assert.equal(FLIGHT_HEIGHT, 260);

  const carPos = { x: -1200, y: 12, z: 850 };
  const headings = [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.63];

  for (const yaw of headings) {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const chasePos = [carPos.x - fwdX * 6.2, carPos.y + 2.0, carPos.z - fwdZ * 6.2];
    const startQuat = quatFromYawPitchRoll(yaw + Math.PI, -0.14, 0);
    const chasePose = {
      pos: chasePos,
      quat: startQuat,
      fov: 66,
      near: 0.25,
      far: 1900,
      fogNear: 30,
      fogFar: 230,
    };

    const p0 = flightPose(0, chasePose, carPos);
    assert.deepEqual(p0.pos, chasePose.pos);
    assert.deepEqual(p0.quat, chasePose.quat);
    assert.equal(p0.fov, chasePose.fov);
    assert.equal(p0.far, 1900);
    assert.equal(p0.fogNear, 30);
    assert.equal(p0.fogFar, 230);
    assert.equal(p0.mapAlpha, 0);

    const pFadeStart = flightPose(FLIGHT_MAP_START, chasePose, carPos);
    near(pFadeStart.mapAlpha, 0, 1e-9);

    for (let i = 1; i <= 20; i++) {
      const u = (i / 20) * FLIGHT_CAM_END;
      const p = flightPose(u, chasePose, carPos);
      assert.ok(p.pos[1] >= carPos.y + 1.5, `above ground yaw=${yaw} u=${u}`);
      const qLen = Math.hypot(...p.quat);
      near(qLen, 1, 1e-5, `unit quat yaw=${yaw} u=${u}`);
      const proj = projectToScreen(carPos, p, 1280, 720, 1);
      assert.ok(proj && Math.abs(proj.ndcX) < 0.95 && Math.abs(proj.ndcY) < 0.95, `car stays in frame yaw=${yaw} u=${u}`);
    }

    const pCamEnd = flightPose(FLIGHT_CAM_END, chasePose, carPos);
    near(pCamEnd.pos[0], carPos.x, 1e-6);
    near(pCamEnd.pos[1], carPos.y + FLIGHT_HEIGHT, 1e-6);
    near(pCamEnd.pos[2], carPos.z, 1e-6);
    for (let k = 0; k < 4; k++) near(pCamEnd.quat[k], TOP_DOWN_QUAT[k], 1e-6);
    near(pCamEnd.fov, TOP_FOV, 1e-6);
    assert.ok(pCamEnd.far > 1900, 'far plane opened');
    assert.ok(pCamEnd.fogFar > 1000, 'fog opened');
    assert.ok(pCamEnd.mapAlpha > 0 && pCamEnd.mapAlpha < 1);

    const pEnd = flightPose(1, chasePose, carPos);
    near(pEnd.mapAlpha, 1, 1e-9);
    near(pEnd.pos[0], carPos.x, 1e-6);
    near(pEnd.pos[1], carPos.y + FLIGHT_HEIGHT, 1e-6);
    near(pEnd.pos[2], carPos.z, 1e-6);
    for (let k = 0; k < 4; k++) near(pEnd.quat[k], TOP_DOWN_QUAT[k], 1e-6);
    assert.equal(pEnd.hideCockpit, true);

    const fwdDown = rotateByQuat([0, 0, -1], pEnd.quat);
    const upNorth = rotateByQuat([0, 1, 0], pEnd.quat);
    near(fwdDown[1], -1, 1e-6, 'looks straight down');
    near(upNorth[2], -1, 1e-6, 'north is up');
  }

  const eyePose = {
    pos: [carPos.x + 0.35, carPos.y + 1.12, carPos.z - 0.1],
    quat: quatFromYawPitchRoll(Math.PI, -0.08, 0.04),
    fov: 72,
    near: 0.08,
    far: 1900,
    fogNear: 30,
    fogFar: 420,
  };
  const e0 = flightPose(0, eyePose, carPos);
  assert.deepEqual(e0.pos, eyePose.pos);
  assert.deepEqual(e0.quat, eyePose.quat);
  assert.equal(e0.hideCockpit, false);
  const eEnd = flightPose(1, eyePose, carPos);
  near(eEnd.pos[0], carPos.x, 1e-6);
  near(eEnd.pos[1], carPos.y + FLIGHT_HEIGHT, 1e-6);
  near(eEnd.pos[2], carPos.z, 1e-6);
  assert.equal(eEnd.hideCockpit, true);
});

test('3D picture and drawn map match scale and place at the fade across three sizes and two pixel ratios', () => {
  const carPos = { x: 250, y: 18, z: -640 };
  const startPose = {
    pos: [carPos.x, carPos.y + 2, carPos.z - 6.2],
    quat: quatFromYawPitchRoll(Math.PI, -0.1, 0),
    fov: 62,
    near: 0.25,
    far: 1900,
    fogNear: 30,
    fogFar: 420,
  };
  const p = flightPose(FLIGHT_CAM_END, startPose, carPos);
  const worldPoints = [
    { x: carPos.x, y: carPos.y, z: carPos.z },
    { x: carPos.x + 80, y: carPos.y, z: carPos.z - 60 },
    { x: carPos.x - 110, y: carPos.y, z: carPos.z + 45 },
  ];

  for (const { width, height } of SIZES) {
    for (const dpr of DPRS) {
      const mpp = metersPerPixelAt(FLIGHT_HEIGHT, p.fov, height);
      const expectedMpp = (2 * FLIGHT_HEIGHT * Math.tan((p.fov * Math.PI) / 360)) / height;
      near(mpp, expectedMpp, 1e-9);
      const zoom = zoomForHeight(FLIGHT_HEIGHT, p.fov, height);
      near(1 / zoom, mpp, 1e-9);

      const mapView = { width, height, camX: carPos.x, camZ: carPos.z, zoom };
      for (const wp of worldPoints) {
        const pic = projectToScreen(wp, p, width, height, dpr);
        const map = worldToScreen(wp.x, wp.z, mapView);
        assert.ok(pic);
        near(map.x, pic.x, 1e-5, `x match ${width}x${height}@${dpr}`);
        near(map.y, pic.y, 1e-5, `y match ${width}x${height}@${dpr}`);
      }

      const startZ = startZoomFor(width, height);
      const shorterSideMeters = Math.min(width, height) / startZ;
      near(shorterSideMeters, START_SPAN, 1e-6, `start scale ${width}x${height}@${dpr}`);
    }
  }
});

test('road cells bucket into 1 km tiles, cull cleanly, enforce 1.2 px min width, build labels and legend', () => {
  const roads = [
    { id: 'c1-f', name: 'Kuroshio Expressway', cls: 'expressway', hw: 5.6, points: [[-1200, 100], [1200, 100]] },
    { id: 'c1-r', name: 'Kuroshio Expressway', cls: 'expressway', hw: 5.6, points: [[1200, 120], [-1200, 120]] },
    { id: 'sc-1', name: 'Canal Track', cls: 'forest', surface: 'gravel', hw: 3.2, points: [[100, 200], [500, 200]] },
  ];
  assert.equal(roadDrawClass(roads[0]), 'expressway');
  assert.equal(roadDrawClass(roads[2]), 'dirt');
  assert.equal(roadWidthPx(11.2, 0.08), 1.2);
  near(roadWidthPx(11.2, 1.0), 11.2, 1e-6);

  const { cells } = buildRoadCells(roads, ROAD_CELL_SIZE);
  assert.ok(cells.some((c) => c.cx === -2 && c.cz === 0 && c.cls === 'expressway'));
  assert.ok(cells.some((c) => c.cx === 1 && c.cz === 0 && c.cls === 'expressway'));
  const vis = visibleCells(cells, { width: 400, height: 400, camX: 1300, camZ: 100, zoom: 1 });
  assert.ok(vis.every((c) => c.cx === 1));
  assert.ok(vis.some((c) => c.cx === 1 && c.cz === 0 && c.cls === 'expressway'));
  assert.ok(!vis.some((c) => c.cls === 'dirt'));

  const labels = buildRoadLabels(roads);
  assert.equal(labels.filter((l) => l.cls === 'expressway' && l.text === 'KUROSHIO EXPRESSWAY').length, 2);
  assert.ok(!labels.some((l) => l.x > 1200));

  const legend = legendKinds([{ kind: 'station' }, { kind: 'hideout' }, { kind: 'station' }]);
  assert.deepEqual(legend.map((l) => l.kind), ['station', 'hideout']);

  assert.equal(formatDist(420.4), '420 M');
  assert.equal(formatDist(1460), '1.5 KM');
});

test('the live map: the camera and the drawn map agree at every height, and the photo takes over far out', () => {
  const cam = { x: 400, z: -900 };
  for (const zoom of [3, 720 / LIVE.span, 1]) {
    const pose = livePose(cam.x, cam.z, 20, zoom, 720);
    const ground = (x) => 20 + (x - cam.x) * 0.3;
    const view = { camX: cam.x, camZ: cam.z, zoom, width: 1280, height: 720, lens: { h: pose.pos[1] - 20, y: 20, at: ground } };
    for (const [dx, dz] of [[0, 0], [100, 60], [-90, -110]]) {
      const on = (y) => {
        const p = projectToScreen({ x: cam.x + dx, y, z: cam.z + dz }, pose, 1280, 720, 1);
        return [p.x, p.y];
      };
      const flat = worldToScreen(cam.x + dx, cam.z + dz, view, 20);
      const [x, y] = on(20);
      const fx = Array.isArray(flat) ? flat[0] : flat.x;
      const fy = Array.isArray(flat) ? flat[1] : flat.y;
      assert.ok(Math.hypot(x - fx, y - fy) < 0.5, `zoom ${zoom}: ${x},${y} against ${fx},${fy}`);
      const [hx, hy] = on(60);
      const high = worldToScreen(cam.x + dx, cam.z + dz, view, 60);
      assert.ok(Math.hypot(hx - high.x, hy - high.y) < 0.5, 'a hill of 40 m');
      if (dx) assert.ok(Math.hypot(hx - x, hy - y) > 3, 'what stands up leans outward');
      const there = worldToScreen(cam.x + dx, cam.z + dz, view);
      const back = screenToWorld(there.x, there.y, view);
      assert.ok(Math.hypot(back.x - cam.x - dx, back.z - cam.z - dz) < 0.5, 'the cursor finds its ground on a slope');
    }
  }
  assert.ok(livePose(0, 0, 0, 720 / LIVE.span, 720, LIVE.fov, 900).pos[1] > 1000, 'over mountains it goes up');
  assert.equal(photoAlpha(720 / LIVE.span, 720), 0);
  assert.equal(photoAlpha(MIN_ZOOM, 720), 1);
  assert.equal(worldSpeed(0), 1);
  near(worldSpeed(1), LIVE.speed, 1e-9);
});
