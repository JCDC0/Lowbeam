import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARS, carById } from '../src/vehicles/specs.js';
import { createGauges } from '../src/vehicles/gauges.js';
import { blowRpmOf } from '../src/vehicles/thermal.js';
import { VIEWS } from '../src/render/cameras.js';
import * as clusterMod from '../src/ui/cluster.js';
import {
  CLUSTER_H,
  CLUSTER_W,
  Cluster,
  LAMP_AMBER,
  MAIN,
  LAMP_BLOCK,
  N2O_BLUE,
  N2O_RIM,
  TACH_END,
  arcSpot,
  drawCluster,
  maxRpmOf,
  paintNitrous,
  tachAngle,
  warningLamps,
} from '../src/ui/cluster.js';

/** Mock 2D canvas context for pure Node testing. */
function createMockContext() {
  const calls = [];
  const log = (fn) => (...args) => calls.push({ fn, args });
  return {
    calls,
    stroke() {
      calls.push({ fn: 'stroke', args: [], style: this.strokeStyle });
    },
    save: log('save'),
    restore: log('restore'),
    clearRect: log('clearRect'),
    translate: log('translate'),
    setTransform: log('setTransform'),
    transform: log('transform'),
    scale: log('scale'),
    beginPath: log('beginPath'),
    closePath: log('closePath'),
    arc: log('arc'),
    fill: log('fill'),
    strokeRect: log('strokeRect'),
    fillRect: log('fillRect'),
    moveTo: log('moveTo'),
    lineTo: log('lineTo'),
    fillText: log('fillText'),
    createRadialGradient: () => ({ addColorStop: log('addColorStop') }),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
    textAlign: '',
    textBaseline: '',
    font: '',
    lineCap: '',
    lineJoin: '',
  };
}

/** Runs `fn` with minimal DOM globals so `Cluster` can mount in Node. */
function withMockDom(fn) {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const ctxs = [];
  globalThis.window = /** @type {any} */ ({ devicePixelRatio: 1 });
  globalThis.document = /** @type {any} */ ({
    createElement(tag) {
      if (tag === 'canvas') {
        const ctx = createMockContext();
        ctxs.push(ctx);
        return { className: '', width: 0, height: 0, style: { display: '' }, getContext: () => ctx };
      }
      return { className: '', style: { display: '' }, appendChild() {} };
    },
  });
  const parent = /** @type {any} */ ({
    children: [],
    appendChild(el) {
      this.children.push(el);
    },
  });
  try {
    return fn(parent, ctxs);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
}

test('the tach scale is the redline plus 1,000 rounded up, and never reaches the blow rpm', () => {
  const expected = { hayate: 9000, rampart: 8000, vespera: 10000, tsurugi: 9000 };
  for (const car of CARS) {
    const max = maxRpmOf(car);
    const red = car.engine.redline;
    if (expected[car.id]) assert.equal(max, expected[car.id], car.id);
    assert.equal(max % 1000, 0, `${car.id} scale ends on a whole 1,000`);
    assert.ok(max >= red + 1000 && max < red + 2000, `${car.id} scale ${max} for redline ${red}`);
    assert.ok(max < blowRpmOf(car), `${car.id} scale ${max} reaches the blow rpm`);
  }
});

test('no tach numeral or band is drawn at or past the blow rpm', () => {
  for (const spec of CARS) {
    const gs = createGauges(spec);
    for (const cockpit of [false, true]) {
      const ctx = createMockContext();
      drawCluster(/** @type {*} */ (ctx), gs, spec, 0, 400, 300, cockpit);
      const top = maxRpmOf(spec) / 1000;
      const numerals = ctx.calls.filter((c) => c.fn === 'fillText' && /^\d+$/.test(c.args[0])).map((c) => Number(c.args[0]));
      assert.ok(numerals.includes(top), `${spec.id} shows its top numeral ${top}`);
      assert.ok(!numerals.includes(blowRpmOf(spec) / 1000), `${spec.id} draws the blow rpm numeral`);
      assert.ok(numerals.every((n) => n <= top), `${spec.id} numeral past the scale`);
    }
  }
});

test('the needle pins at the end stop past the scale and never wraps', () => {
  for (const spec of CARS) {
    const max = maxRpmOf(spec);
    assert.equal(tachAngle(max, spec), TACH_END);
    assert.equal(tachAngle(max + 500, spec), TACH_END);
    assert.equal(tachAngle(blowRpmOf(spec) + 4000, spec), TACH_END);
    assert.ok(tachAngle(max - 100, spec) < TACH_END);
    assert.ok(tachAngle(-300, spec) === tachAngle(0, spec));
  }
});

test('drawCluster renders both HUD and cockpit layouts for every car and gear 1..7', () => {
  for (const spec of CARS) {
    const gs = createGauges(spec);
    gs.gear = '7';
    gs.kmh = 120;
    gs.rpm = 9500;
    gs.overrev = 0.5;
    gs.damage = 0.4;
    gs.blown = true;

    gs.temp = 90;
    const ctxHudNorm = createMockContext();
    drawCluster(/** @type {*} */ (ctxHudNorm), gs, spec, 0.5, 400, 300, false);
    assert.ok(ctxHudNorm.calls.some((c) => c.fn === 'fillText' && c.args[0] === 'TEMP'), 'HUD should display TEMP dial');

    gs.temp = 116;
    const ctxHud = createMockContext();
    drawCluster(/** @type {*} */ (ctxHud), gs, spec, 0.5, 400, 300, false);
    assert.ok(ctxHud.calls.some((c) => c.fn === 'fillText' && c.args[0] === 'HOT'), 'HUD should display HOT when temp >= 115');
    assert.ok(!ctxHud.calls.some((c) => c.fn === 'fillText' && c.args[0] === 'CHECK ENGINE'), 'HUD warnings are symbols, not words');
    assert.ok(ctxHud.calls.some((c) => c.fn === 'stroke' && c.style === LAMP_AMBER), 'HUD lights the check-engine symbol when blown');

    for (const [w, h] of [[400, 300], [420, 300]]) {
      const ctxCockpit = createMockContext();
      drawCluster(/** @type {*} */ (ctxCockpit), gs, spec, 0.5, w, h, true);
      assert.ok(ctxCockpit.calls.some((c) => c.fn === 'fillText' && c.args[0] === 'HOT'), 'Cockpit should display HOT when temp >= 115');
      assert.ok(ctxCockpit.calls.some((c) => c.fn === 'fillText' && c.args[0] === 'CHECK ENGINE'), 'Cockpit should display CHECK ENGINE when blown');
      assert.ok(ctxCockpit.calls.some((c) => c.fn === 'fillText' && c.args[0] === '7'), 'Cockpit gear box should render gear 7');
      assert.ok(ctxCockpit.calls.some((c) => c.fn === 'fillText' && c.args[0] === '120'), 'Cockpit should render speed');
    }
  }
});

test('warningLamps evaluates correctly across gauge states', () => {
  const spec = carById('hayate');
  const gs = createGauges(spec);

  let lamps = warningLamps(gs, 0);
  assert.equal(lamps.find((l) => l.label === 'CHECK').on, false);
  assert.equal(lamps.find((l) => l.label === 'DMG').on, false);
  assert.equal(lamps.find((l) => l.label === 'REV').on, false);
  assert.equal(lamps.find((l) => l.label === 'ENG OFF').on, false);
  assert.equal(lamps.find((l) => l.label === 'HOT').on, false);

  gs.damage = 0.5;
  gs.blown = true;
  gs.engineOn = false;
  gs.overrev = 1.0;
  gs.temp = 120;
  lamps = warningLamps(gs, 0);
  assert.equal(lamps.find((l) => l.label === 'CHECK').on, true);
  assert.equal(lamps.find((l) => l.label === 'DMG').on, true);
  assert.equal(lamps.find((l) => l.label === 'REV').on, true);
  assert.equal(lamps.find((l) => l.label === 'ENG OFF').on, true);
  assert.equal(lamps.find((l) => l.label === 'HOT').on, true);
});

test('the nitrous fills the right rim of the dial piece by piece, and the warnings stand clear of every dial', () => {
  const spec = carById('hayate');
  const gs = createGauges(spec);
  gs.n2o = 0.5;
  const ctx = createMockContext();
  paintNitrous(/** @type {*} */ (ctx), gs, 0);
  const arcs = ctx.calls.filter((c) => c.fn === 'arc' && c.args[2] === N2O_RIM.r);
  const strokes = ctx.calls.filter((c) => c.fn === 'stroke');
  assert.equal(strokes.slice(0, arcs.length).filter((c) => c.style === N2O_BLUE).length, N2O_RIM.pieces / 2, 'half a bottle lights half the pieces');
  for (const { args: [x, y, r, a, b] } of arcs) {
    assert.ok(x === MAIN.x && y === MAIN.y && r > MAIN.r + 4);
    assert.ok(a > -Math.PI / 2 && b < Math.PI / 2, 'the left half is the hull arc');
  }
  const half = LAMP_BLOCK.size / 2;
  for (let i = 0; i < warningLamps(gs, 0).length; i++) {
    const x = LAMP_BLOCK.x + (i % 2) * LAMP_BLOCK.across;
    const y = LAMP_BLOCK.y + Math.floor(i / 2) * LAMP_BLOCK.down;
    assert.ok(x + half <= CLUSTER_W && y - half >= 0);
    assert.ok(Math.hypot(x - MAIN.x, y - MAIN.y) > N2O_RIM.r + half, 'off the rim');
    const exh = arcSpot(286, 42);
    assert.ok(Math.hypot(x - exh.x, y - exh.y) > 31 + half * 0.9, 'off the EXH dial');
  }
});

test('only the classic cluster exists and no car spec carries a dash style', () => {
  assert.equal('CLUSTER_STYLES' in clusterMod, false);
  assert.equal('clusterStyleOf' in clusterMod, false);
  assert.equal('drawStyled' in clusterMod, false);
  assert.equal('shiftLightsLit' in clusterMod, false);
  for (const spec of CARS) {
    assert.equal('dash' in spec, false, `${spec.id} must not carry a dash HUD style`);
  }
});

test('an old save with clusterStyle vfd starts cleanly and Cluster renders classic without reading or writing it', async () => {
  const prevStorage = globalThis.localStorage;
  const writes = [];
  const reads = [];
  globalThis.localStorage = /** @type {any} */ ({
    getItem(k) {
      reads.push(k);
      return k === 'lowbeam.v1' ? JSON.stringify({ clusterStyle: 'vfd', car: 2 }) : null;
    },
    setItem(k, v) {
      writes.push([k, v]);
    },
  });
  try {
    const { store } = await import('../src/core/store.js');
    assert.equal(store.get('car', 0), 2);
    assert.equal(store.get('clusterStyle', null), 'vfd');
    withMockDom((parent, ctxs) => {
      for (const spec of CARS) {
        const cluster = new Cluster(parent, spec);
        const ctx = ctxs[ctxs.length - 1];
        const gs = createGauges(spec);
        gs.kmh = 142;
        gs.gear = '3';
        cluster.show(true);
        cluster.draw(gs, 1 / 60);
        const texts = ctx.calls.filter((c) => c.fn === 'fillText').map((c) => c.args[0]);
        assert.ok(texts.includes('FUEL') && texts.includes('TEMP') && texts.includes('x1000 r/min'), `${spec.id} draws classic`);
        assert.ok(texts.includes('142') && texts.includes('3'), `${spec.id} draws speed and gear`);
      }
    });
    assert.equal(writes.length, 0, 'Cluster must never write clusterStyle or any save key');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('the cluster is drawn once per frame, and hidden from the driver\'s seat only', () => {
  assert.deepEqual([...VIEWS], ['chase', 'car', 'hood', 'bumper', 'cockpit']);
  withMockDom((parent, ctxs) => {
    const spec = carById('hayate');
    const cluster = new Cluster(parent, spec);
    const ctx = ctxs[0];
    const gs = createGauges(spec);
    const classes = new Map();
    cluster.slot = /** @type {any} */ ({ classList: { toggle: (c, on) => classes.set(c, on) } });
    for (const view of VIEWS) {
      ctx.calls.length = 0;
      cluster.show(view !== 'cockpit');
      assert.equal(classes.get('no-dials'), view === 'cockpit', view);
      cluster.draw(gs, 1 / 60);
      const clears = ctx.calls.filter((c) => c.fn === 'clearRect');
      assert.equal(clears.length, 1, `cluster cleared and drawn once in ${view}`);
      const texts = ctx.calls.filter((c) => c.fn === 'fillText').map((c) => c.args[0]);
      assert.ok(texts.includes('x1000 r/min'), `classic tach drawn in ${view}`);
    }
  });
  const driveSrc = readFileSync(new URL('../src/drive.js', import.meta.url), 'utf8');
  // The cabin's own instruments stand in for the cluster in the cockpit view, and only there (0.59.0, Jc).
  assert.equal(driveSrc.split('cockpit.update(').length, 2, 'drive.js moves the cabin instruments once per frame');
  assert.equal(driveSrc.includes('clusterStyle'), false, 'drive.js must not read clusterStyle');
  assert.ok(driveSrc.includes('this.cluster.show(!cockpit);'), 'drive.js shows the cluster in every view but the cockpit');
  assert.ok(driveSrc.includes('if (!cockpit) this.cluster.draw(this.gauges, dt);'), 'drive.js draws the cluster once per frame');
  const mainSrc = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.equal(mainSrc.includes('clusterStyle'), false, 'main.js must not read clusterStyle');
  const menusSrc = readFileSync(new URL('../src/ui/menus.js', import.meta.url), 'utf8');
  assert.equal(menusSrc.includes('data-row="cluster"'), false, 'menus.js removes the SPEEDOMETER row');
  assert.equal(menusSrc.includes('SPEEDOMETER'), false, 'menus.js removes SPEEDOMETER help text');
  assert.equal(menusSrc.includes('clusterStyle'), false, 'menus.js must not read or write clusterStyle');
  assert.equal(menusSrc.includes('cluster-styles'), false, 'menus.js must not import cluster-styles.js');
  const garageSrc = readFileSync(new URL('../src/ui/garage.js', import.meta.url), 'utf8');
  assert.equal(garageSrc.includes('cluster-styles'), false, 'garage.js must not import cluster-styles.js');
  assert.equal(garageSrc.includes('>CLUSTER<'), false, 'garage.js removes the CLUSTER row');
});

test('the cluster stands upright: the main dial at the bottom right, the small gauges climbing an arc round it', () => {
  assert.ok(CLUSTER_H > CLUSTER_W, 'taller than wide');
  assert.ok(MAIN.y + MAIN.r < CLUSTER_H && MAIN.x + MAIN.r < CLUSTER_W, 'the main dial fits');
  assert.ok(MAIN.y > CLUSTER_H / 2, 'and sits in the lower half');
  const spots = [196, 226, 256, 286].map((deg) => arcSpot(deg, 42));
  for (let i = 1; i < spots.length; i++) {
    assert.ok(spots[i].y < spots[i - 1].y + 1e-9 || spots[i].x > spots[i - 1].x, 'each gauge is further round the arc than the last');
    assert.ok(Math.hypot(spots[i].x - spots[i - 1].x, spots[i].y - spots[i - 1].y) > 62, 'and clear of it');
  }
  for (const p of spots) assert.ok(p.x - 31 > -2 && p.y - 31 > 0 && p.x + 31 < CLUSTER_W, 'inside the canvas');
});
