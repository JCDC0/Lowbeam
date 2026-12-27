import { test } from 'node:test';
import assert from 'node:assert/strict';

function installCanvasMock() {
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  const ctx = () => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: noop,
    clearRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    createLinearGradient: grad,
    createRadialGradient: grad,
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (_x, _y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: noop,
    measureText: (t) => ({ width: String(t).length * 8 }),
    fillText: noop,
    strokeText: noop,
  });
  globalThis.document = /** @type {any} */ ({
    createElement(tag) {
      if (tag !== 'canvas') return {};
      const c = { width: 64, height: 64, getContext: () => ctx() };
      return c;
    },
  });
}

installCanvasMock();

const { MeshBuilder } = await import('../src/render/builder.js');
const { LightGrid } = await import('../src/render/bake.js');
const { bentTube, boltRing, capsulePlate, chamferBox, halfTubeHood, loftRings, taperedPost } = await import('../src/world/fittings.js');
const { buildLamps } = await import('../src/world/props.js');
const { buildPoles } = await import('../src/world/build-poles.js');
const { POLE, POLE_LAMP } = await import('../src/world/poles.js');
const { SignalView } = await import('../src/world/build-signals.js');
const { SIGNAL } = await import('../src/world/signals.js');
const { buildVending } = await import('../src/world/build-vending.js');
const { VENDING } = await import('../src/world/vending.js');
const { buildGuideSigns } = await import('../src/world/build-guide-signs.js');
const { GUIDE } = await import('../src/world/guide-signs.js');
const { buildGantries } = await import('../src/world/build-gantries.js');
const { GANTRY } = await import('../src/world/gantries.js');
const { buildHighway } = await import('../src/world/build-highway.js');
const { BARRIER, RAIL } = await import('../src/world/highway.js');
const { buildFences } = await import('../src/world/build-fences.js');
const { LAMP_HEIGHT, LAMP_REACH } = await import('../src/world/scatter.js');
const THREE = await import('three');

const grid = new LightGrid([]);

/** @param {THREE.BufferGeometry} geo */
function trisOf(geo) {
  return geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
}

/** @param {THREE.BufferGeometry} geo @param {string} label */
function checkFinite(geo, label) {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.array.length; i++) {
    assert.ok(Number.isFinite(pos.array[i]), `${label} position[${i}] not finite`);
  }
  const nrm = geo.getAttribute('normal');
  if (nrm) {
    for (let i = 0; i < nrm.array.length; i++) {
      assert.ok(Number.isFinite(nrm.array[i]), `${label} normal[${i}] not finite`);
    }
  }
}

/** @param {THREE.BufferGeometry} geo @param {string} label @param {number} [tol] */
function checkClosedOutward(geo, label, tol = -1e-6) {
  const pos = geo.getAttribute('position');
  const count = pos.count;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < count; i++) {
    cx += pos.getX(i);
    cy += pos.getY(i);
    cz += pos.getZ(i);
  }
  cx /= count;
  cy /= count;
  cz /= count;
  for (let i = 0; i < count; i += 3) {
    const ax = pos.getX(i);
    const ay = pos.getY(i);
    const az = pos.getZ(i);
    const ux = pos.getX(i + 1) - ax;
    const uy = pos.getY(i + 1) - ay;
    const uz = pos.getZ(i + 1) - az;
    const vx = pos.getX(i + 2) - ax;
    const vy = pos.getY(i + 2) - ay;
    const vz = pos.getZ(i + 2) - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-8) continue;
    const mx = (ax + pos.getX(i + 1) + pos.getX(i + 2)) / 3 - cx;
    const my = (ay + pos.getY(i + 1) + pos.getY(i + 2)) / 3 - cy;
    const mz = (az + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 - cz;
    const d = (nx * mx + ny * my + nz * mz) / nl;
    assert.ok(d > tol, `${label} tri ${i / 3} faces inward (dot=${d.toFixed(6)})`);
  }
}

/** @param {THREE.BufferGeometry} geo @param {(x: number, y: number, z: number) => void} fn */
function eachVert(geo, fn) {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) fn(pos.getX(i), pos.getY(i), pos.getZ(i));
}

/** @param {THREE.Material | THREE.Material[]} mats */
function hasCacheKey(mats, needle) {
  const list = Array.isArray(mats) ? mats : [mats];
  return list.some((m) => typeof m.customProgramCacheKey === 'function' && m.customProgramCacheKey().includes(needle));
}

test('fittings helpers wind closed convex solids outward', () => {
  const cases = [
    ['taperedPost', (b) => taperedPost(b, 'm', 0, 0, 0, 2, 0.4, 0.2, 8, { capBottom: true, capTop: true })],
    ['bentTube', (b) => bentTube(b, 'm', [[0, 0, 0], [0, 0, 2]], [0.3, 0.2], 8, { capStart: true, capEnd: true })],
    ['capsulePlate', (b) => capsulePlate(b, 'm', 0, 0, 0, 1.4, 0.45, 0.3, 6)],
    ['chamferBox', (b) => chamferBox(b, 'm', 0, 0, 0, 1, 1.8, 0.8, 0.05, { top: true, bottom: true, topBevel: 0.03, bottomBevel: 0.03 })],
    ['loftRings', (b) => {
      const sec = (z, hw, hh) => [
        [hw * 0.56, hh, z], [-hw * 0.56, hh, z], [-hw, 0, z],
        [-hw * 0.72, -hh, z], [hw * 0.72, -hh, z], [hw, 0, z],
      ];
      loftRings(b, 'm', [sec(-0.4, 0.1, 0.08), sec(0, 0.17, 0.12), sec(0.4, 0.07, 0.05)], { capStart: true, capEnd: true });
    }],
    ['boltRing', (b) => boltRing(b, 'm', 0, 0, 0, 0.2, 1, 0.04, 0.05, 6, { cap: true })],
  ];
  for (const [name, fn] of cases) {
    const b = new MeshBuilder();
    fn(b);
    const { geometry } = b.geometry();
    checkFinite(geometry, name);
    checkClosedOutward(geometry, name);
    geometry.dispose();
  }

  const hb = new MeshBuilder();
  halfTubeHood(hb, 'm', 0, 0, 0, 0.16, 0.28, 6, { dir: -1, thick: 0.02, taper: 1 });
  const hgeo = hb.geometry().geometry;
  checkFinite(hgeo, 'halfTubeHood');
  const pos = hgeo.getAttribute('position');
  let outerUp = 0;
  let innerDown = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
    const ux = pos.getX(i + 1) - ax, uy = pos.getY(i + 1) - ay, uz = pos.getZ(i + 1) - az;
    const vx = pos.getX(i + 2) - ax, vy = pos.getY(i + 2) - ay, vz = pos.getZ(i + 2) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const cy = (ay + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    if (ny > 0 && cy > 0.16) outerUp++;
    if (ny < 0 && cy > 0.1) innerDown++;
  }
  assert.ok(outerUp > 0 && innerDown > 0, `halfTubeHood expected outward outer/inner normals (${outerUp}, ${innerDown})`);
  hgeo.dispose();
});

test('street lamps stay within 170 tris, keep lens height, and stay inside outline', () => {
  const spots = [
    ['plain', 3000, -3000],
    ['downtown', 0, 1250],
    ['port', 0, 2250],
  ];
  for (const [label, x, z] of spots) {
    const lamp = { x, y: 0, z, yaw: 0, hx: x, hy: LAMP_HEIGHT, hz: z + LAMP_REACH, c: [4.4, 3.7, 2.6], h: LAMP_HEIGHT, back: null };
    const mesh = buildLamps([lamp], grid);
    const tris = trisOf(mesh.geometry);
    checkFinite(mesh.geometry, `lamp-${label}`);
    assert.ok(tris <= 170, `lamp-${label} tris ${tris} > 170`);
    assert.ok(hasCacheKey(mesh.material, '-skin'), 'lamp pole keeps skin');
    assert.ok(hasCacheKey(mesh.material, '-lit'), 'lamp lens stays lit');
    eachVert(mesh.geometry, (vx, vy, vz) => {
      if (vy < 4.5) {
        const r = Math.hypot(vx - x, vz - z);
        assert.ok(r <= 0.11 + 0.15 + 1e-4, `lamp-${label} below 4.5m left outline: r=${r.toFixed(3)} at y=${vy.toFixed(2)}`);
      }
    });
    const lensGroup = mesh.geometry.groups[1];
    assert.ok(lensGroup, `lamp-${label} missing lens group`);
    const pos = mesh.geometry.getAttribute('position');
    let lensHit = false;
    for (let i = lensGroup.start; i < lensGroup.start + lensGroup.count; i++) {
      if (Math.abs(pos.getY(i) - (LAMP_HEIGHT - 0.195)) < 0.01 && Math.hypot(pos.getX(i) - x, pos.getZ(i) - (z + LAMP_REACH)) < 0.5) lensHit = true;
    }
    assert.ok(lensHit, `lamp-${label} lens moved from LAMP_HEIGHT - 0.195`);
    console.log(`lamp ${label}: ${tris} tris`);
    mesh.geometry.dispose();
  }
});

test('utility poles stay within 420 tris (wires apart) and inside outline', () => {
  const pole = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    transformer: true,
    foot: -0.2,
    lamp: { hx: -POLE_LAMP.arm, hy: POLE_LAMP.h, hz: 0, arm: POLE_LAMP.arm, dir: /** @type {const} */ (-1), c: POLE_LAMP.c, range: POLE_LAMP.range, spot: POLE_LAMP.spot },
  };
  const nextFar = { x: 0, y: 0, z: 800, yaw: 0, transformer: false, foot: -0.2 };
  const grp = buildPoles({ poles: [pole, nextFar], spans: [[0, 1]] }, grid);
  const poleMesh = /** @type {THREE.Mesh} */ (grp.children.find((o) => o.name === 'pole-chunk'));
  const plainGrp = buildPoles({ poles: [{ x: 0, y: 0, z: 0, yaw: 0, transformer: false, foot: -0.2 }], spans: [] }, grid);
  const plainMesh = /** @type {THREE.Mesh} */ (plainGrp.children.find((o) => o.name === 'pole-chunk'));
  const worstTris = trisOf(poleMesh.geometry);
  checkFinite(poleMesh.geometry, 'poles');
  assert.ok(worstTris <= 420, `pole worst-case tris ${worstTris} > 420`);
  assert.ok(hasCacheKey(poleMesh.material, '-skin'), 'pole keeps skin');
  assert.ok(hasCacheKey(poleMesh.material, '-lit'), 'pole lamp lens stays lit');
  eachVert(poleMesh.geometry, (vx, vy, vz) => {
    if (vy < 4.5) {
      assert.ok(Math.hypot(vx, vz) <= POLE.r + 0.15 + 1e-4, `pole vertex left outline at y=${vy.toFixed(2)}: (${vx.toFixed(3)}, ${vz.toFixed(3)})`);
    }
  });
  console.log(`pole plain: ${trisOf(plainMesh.geometry)} tris, full+drum: ${worstTris} tris`);
  poleMesh.geometry.dispose();
  plainMesh.geometry.dispose();
});

test('traffic signals stay within 380 tris per way in and inside outline', () => {
  const node = /** @type {any} */ ({ x: 0, z: 0, cycle: 30, green: 12, yellow: 3 });
  const sig = { x: 0, y: SIGNAL.height, z: 0, yaw: 0, px: 3, py: -0.4, pz: 0, arm: 3.625, node, axis: /** @type {const} */ (0), road: 'r', dir: /** @type {const} */ (1) };
  const view = new SignalView([sig], grid);
  const mesh = view.chunks[0].mesh;
  const tris = trisOf(mesh.geometry);
  checkFinite(mesh.geometry, 'signal');
  assert.ok(tris <= 380, `signal tris ${tris} > 380`);
  assert.ok(hasCacheKey(mesh.material, '-skin'), 'signal keeps skin');
  eachVert(mesh.geometry, (vx, vy, vz) => {
    if (vy < 4.5) {
      const r = Math.hypot(vx - sig.px, vz - sig.pz);
      assert.ok(r <= SIGNAL.pole + 0.15 + 1e-4, `signal below 4.5m left outline: r=${r.toFixed(3)} at y=${vy.toFixed(2)}`);
    }
  });
  console.log(`signal: ${tris} tris`);
  mesh.geometry.dispose();
});

test('vending machines stay within 220 tris and machine body inside outline', () => {
  const single = [{ x: 0, y: 0, z: 0, yaw: 0, design: 0 }];
  const g1 = buildVending(single, grid);
  const m1 = /** @type {THREE.Mesh} */ (g1.children[0]);
  const tris1 = trisOf(m1.geometry);
  checkFinite(m1.geometry, 'vending-1');
  assert.ok(tris1 <= 220, `vending single tris ${tris1} > 220`);
  assert.ok(hasCacheKey(m1.material, '-skin'), 'vending body keeps skin');
  eachVert(m1.geometry, (vx, vy, vz) => {
    assert.ok(Math.abs(vx) <= VENDING.w / 2 + 0.15 + 1e-4, `vending x out of outline: ${vx}`);
    assert.ok(Math.abs(vz) <= VENDING.d / 2 + 0.15 + 1e-4, `vending z out of outline: ${vz}`);
    assert.ok(vy >= -0.01 && vy <= VENDING.h + 0.01, `vending y out of range: ${vy}`);
  });
  const cluster = [
    { x: 0, y: 0, z: 0, yaw: 0, design: 0 },
    { x: 1.01, y: 0, z: 0, yaw: 0, design: 1 },
    { x: 2.02, y: 0, z: 0, yaw: 0, design: 2 },
  ];
  const g3 = buildVending(cluster, grid);
  const m3 = /** @type {THREE.Mesh} */ (g3.children[0]);
  const tris3 = trisOf(m3.geometry);
  checkFinite(m3.geometry, 'vending-3');
  assert.ok(tris3 - 2 * tris1 <= 220, `vending+bin tris ${tris3 - 2 * tris1} > 220`);
  console.log(`vending single: ${tris1} tris, with bin: ${tris3 - 2 * tris1} tris`);
  m1.geometry.dispose();
  m3.geometry.dispose();
});

test('guide signs and gantries build cleanly within outline below 4.5 m', () => {
  const gs = [{ x: 0, y: GUIDE.low + GUIDE.h / 2, z: 0, yaw: 0, px: 4, py: 0.16, pz: 0.2, arm: 5.9, ways: [{ angle: 0, jp: '北', en: 'NORTH' }], road: 'r' }];
  const gGrp = buildGuideSigns(gs, grid);
  const gMesh = /** @type {THREE.Mesh} */ (gGrp.children[0]);
  checkFinite(gMesh.geometry, 'guide-sign');
  assert.ok(hasCacheKey(gMesh.material, '-skin'), 'guide sign steel keeps skin');
  eachVert(gMesh.geometry, (vx, vy, vz) => {
    if (vy < 4.5) {
      assert.ok(Math.hypot(vx - gs[0].px, vz - gs[0].pz) <= GUIDE.pole + 0.15 + 1e-4, `guide sign left outline at y=${vy.toFixed(2)}`);
    }
  });
  console.log(`guide sign: ${trisOf(gMesh.geometry)} tris`);
  gMesh.geometry.dispose();

  const gt = [{
    x: 0, z: 0, y: 0, yaw: 0, hw: 5.6, median: 7.2, outer: 0.4, inner: 0.4, post: GANTRY.post,
    exit: { jp: '港', en: 'HARBOR', sub: null, jct: false, distance: 500 },
    loop: { jp: '外回り', en: 'OUTER LOOP' }, near: false, carriage: 'c1-f', s: 100, ramp: 'r1',
  }];
  const gtGrp = new THREE.Group();
  const gtChunks = [];
  buildGantries(gt, grid, gtGrp, gtChunks);
  const gtMesh = gtChunks[0].mesh;
  checkFinite(gtMesh.geometry, 'gantry');
  assert.ok(hasCacheKey(gtMesh.material, '-skin'), 'gantry steel keeps skin');
  assert.ok(hasCacheKey(gtMesh.material, '-lit'), 'gantry lamps stay lit');
  eachVert(gtMesh.geometry, (vx, vy, vz) => {
    if (vy < 4.5) {
      const okOuter = Math.abs(vx - (gt[0].hw + GANTRY.post)) <= 0.45 + 0.15 + 1e-4;
      const okInner = Math.abs(vx - -gt[0].median) <= 0.45 + 0.15 + 1e-4;
      assert.ok(okOuter || okInner, `gantry x=${vx.toFixed(3)} y=${vy.toFixed(2)} left post footprints`);
      assert.ok(Math.abs(vz - 0.45) <= 0.45 + 0.15 + 1e-4, `gantry z=${vz.toFixed(3)} left post footprint`);
    }
  });
  console.log(`gantry: ${trisOf(gtMesh.geometry)} tris`);
  gtMesh.geometry.dispose();
});

test('highway barrier and guard rails stay within triangle budgets and outlines', () => {
  const barriers = [0, 6, 12, 18].map((z) => ({ x: 0, z, y: 0, yaw: 0, len: 6, chunk: 1, rise: 0 }));
  const bGrp = buildHighway({ barrier: barriers, rails: [], plazas: [], gantries: [] }, grid);
  const bMesh = /** @type {THREE.Mesh} */ (bGrp.userData.chunks[0].mesh);
  const bTrisPerM = trisOf(bMesh.geometry) / (barriers.length * 6);
  checkFinite(bMesh.geometry, 'barrier');
  assert.ok(bTrisPerM <= 20, `barrier tris/m ${bTrisPerM.toFixed(2)} > 20`);
  eachVert(bMesh.geometry, (vx, vy) => {
    assert.ok(Math.abs(vx) <= BARRIER.halfBase + 0.15 + 1e-4, `barrier x=${vx.toFixed(3)} left outline`);
    assert.ok(vy <= BARRIER.height + 0.15 + 1e-4, `barrier y=${vy.toFixed(3)} too high`);
  });
  console.log(`barrier: ${bTrisPerM.toFixed(2)} tris/m (${trisOf(bMesh.geometry)} total for 24 m)`);
  bMesh.geometry.dispose();

  const railsMid = [{ x: 0, z: 0, y: 0, yaw: 0, len: 6, chunk: 2, ends: 0, outDir: /** @type {const} */ (1), rise: 0 }];
  const rGrp = buildHighway({ barrier: [], rails: railsMid, plazas: [], gantries: [] }, grid);
  const rMesh = /** @type {THREE.Mesh} */ (rGrp.userData.chunks[0].mesh);
  const rTris = trisOf(rMesh.geometry);
  checkFinite(rMesh.geometry, 'highway-rail');
  assert.ok(rTris <= 26, `highway rail tris per post length ${rTris} > 26`);
  eachVert(rMesh.geometry, (vx, vy, vz) => {
    assert.ok(vx >= -0.035 - 0.15 - 1e-4 && vx <= 0.13 + 0.15 + 1e-4, `rail x=${vx.toFixed(3)} left outline`);
    assert.ok(Math.abs(vz) <= 3 + 0.15 + 1e-4, `rail z=${vz.toFixed(3)} left outline`);
    assert.ok(vy <= RAIL.high + 0.15 + 1e-4, `rail y=${vy.toFixed(3)} too high`);
  });
  console.log(`highway rail (mid): ${rTris} tris/post`);
  rMesh.geometry.dispose();

  const railsEnd = [{ x: 0, z: 0, y: 0, yaw: 0, len: 6, chunk: 3, ends: 1, outDir: /** @type {const} */ (1), rise: 0 }];
  const reGrp = buildHighway({ barrier: [], rails: railsEnd, plazas: [], gantries: [] }, grid);
  const reMesh = /** @type {THREE.Mesh} */ (reGrp.userData.chunks[0].mesh);
  checkFinite(reMesh.geometry, 'highway-rail-end');
  eachVert(reMesh.geometry, (vx, vy, vz) => {
    assert.ok(vx >= -0.035 - 0.15 - 1e-4 && vx <= 0.13 + 0.15 + 1e-4, `rail end x=${vx.toFixed(3)} left outline`);
    assert.ok(Math.abs(vz) <= 3 + 0.15 + 1e-4, `rail end z=${vz.toFixed(3)} left outline`);
  });
  console.log(`highway rail (end): ${trisOf(reMesh.geometry)} tris`);
  reMesh.geometry.dispose();

  const mkStep = (i) => ({
    ax: 0, ay: 0, az: i * 3.6, bx: 0, by: 0, bz: (i + 1) * 3.6,
    inx: 1, inz: 0, nxA: 1, nzA: 0, nxB: 1, nzB: 0, len: 3.6,
    kind: /** @type {const} */ ('rail'), postA: i > 0, postB: false,
    thickA: false, thickB: false, leanA: 0, leanB: 0,
    reflectorA: false, reflectorB: false, chainId: 1,
  });
  const fGrp = buildFences({ steps: [mkStep(0), mkStep(1), mkStep(2)], yards: [], stats: /** @type {any} */ ({}) }, grid);
  const fMesh = /** @type {THREE.Mesh} */ (fGrp.userData.chunks[0].mesh);
  checkFinite(fMesh.geometry, 'fence-rail');
  const midOnly = buildFences({
    steps: [
      { ...mkStep(0), postA: false, postB: false },
      { ...mkStep(1), postA: true, postB: false },
      { ...mkStep(2), postA: false, postB: false },
    ],
    yards: [], stats: /** @type {any} */ ({}),
  }, grid);
  const midStep = buildFences({
    steps: [{ ...mkStep(1), postA: true, postB: false, chainId: 2 }],
    yards: [], stats: /** @type {any} */ ({}),
  }, grid);
  const fMid = /** @type {THREE.Mesh} */ (midOnly.userData.chunks[0].mesh);
  console.log(`fence rail (3 steps w/ 2 ends): ${trisOf(fMesh.geometry)} tris`);
  assert.ok(trisOf(fMid.geometry) <= 120, `fence rail 3 steps unexpected tris: ${trisOf(fMid.geometry)}`);
  fMesh.geometry.dispose();
  fMid.geometry.dispose();
  midStep.userData.chunks[0].mesh.geometry.dispose();
});
