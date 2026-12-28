import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TURN_KINDS, buildTurnNotes, classifyTurn, formatTurnDist, nextTurn } from '../src/ui/turn-notes.js';
import { TURN_CELL, TURN_COLS, TURN_ROWS, drawTurnAtlas, turnSpritePos } from '../src/ui/turn-sprites.js';
import { BOX_LIGHTS, Boxes } from '../src/race/boxes.js';
import { minimapBoxes } from '../src/ui/minimap.js';
import { RIBBON_LIFT, WayRibbon, needsRibbonRewrite } from '../src/render/way-ribbon.js';
import { Path } from '../src/world/spline.js';

function mockCanvas() {
  const calls = { grad: 0, fill: 0, stroke: 0, translate: 0 };
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => (calls.grad++, grad);
      if (k === 'fill') return () => calls.fill++;
      if (k === 'stroke') return () => calls.stroke++;
      if (k === 'translate') return () => calls.translate++;
      if (k === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  });
  return { width: 0, height: 0, getContext: () => ctx, calls };
}

test('classifyTurn covers all turn angles, ramps, and U-turns', () => {
  assert.equal(classifyTurn(0.1, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'ahead');
  assert.equal(classifyTurn(0.5, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'bear-left');
  assert.equal(classifyTurn(-0.5, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'bear-right');
  assert.equal(classifyTurn(1.5, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'left');
  assert.equal(classifyTurn(-1.5, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'right');
  assert.equal(classifyTurn(2.2, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'sharp-left');
  assert.equal(classifyTurn(-2.2, { roadId: 'a', dir: 1 }, { roadId: 'b', dir: 1 }), 'sharp-right');
  assert.equal(classifyTurn(Math.PI, { roadId: 'a', dir: 1 }, { roadId: 'a', dir: -1 }), 'uturn');
  assert.equal(classifyTurn(0.4, { roadId: 'a', dir: 1, cls: 'expressway' }, { roadId: 'r', dir: 1, cls: 'ramp', linkKind: 'exit' }), 'ramp');
});

test('buildTurnNotes merges lane changes, keeps road-name straight transitions, adds goal, and handles live U-turn', () => {
  const route = {
    length: 420,
    startTx: 0,
    startTz: 1,
    segs: [
      { roadId: 'a', roadName: 'MINATO-DORI', cls: 'arterial', dir: 1, startDist: 0, endDist: 100, linkKind: 'start', inTx: 0, inTz: 1, outTx: 0, outTz: 1 },
      { roadId: 'a', roadName: 'MINATO-DORI', cls: 'arterial', dir: 1, startDist: 100, endDist: 100, linkKind: 'lane', inTx: 0, inTz: 1, outTx: 0, outTz: 1 },
      { roadId: 'a', roadName: 'MINATO-DORI', cls: 'arterial', dir: 1, startDist: 100, endDist: 180, linkKind: 'lane', inTx: 0, inTz: 1, outTx: 0, outTz: 1 },
      { roadId: 'b', roadName: 'CHUO-DORI', cls: 'arterial', dir: 1, startDist: 188, endDist: 260, linkKind: 'turn', inTx: 1, inTz: 0, outTx: 1, outTz: 0 },
      { roadId: 'c', roadName: 'HARBOR WAY', cls: 'street', dir: 1, startDist: 266, endDist: 340, linkKind: 'turn', inTx: 0, inTz: 1, outTx: 0, outTz: 1 },
      { roadId: 'd', roadName: 'BAY ROAD', cls: 'street', dir: 1, startDist: 340, endDist: 420, linkKind: 'end', inTx: 0, inTz: 1, outTx: 0, outTz: 1 },
    ],
  };

  const plan = buildTurnNotes(route);
  assert.equal(plan.notes.length, 4);
  assert.equal(plan.notes[0].kind, 'left');
  assert.equal(plan.notes[0].road, 'CHUO-DORI');
  assert.equal(plan.notes[1].kind, 'right');
  assert.equal(plan.notes[1].road, 'HARBOR WAY');
  assert.equal(plan.notes[2].kind, 'ahead');
  assert.equal(plan.notes[2].road, 'BAY ROAD');
  assert.equal(plan.notes[3].kind, 'goal');
  assert.equal(plan.notes[3].at, 420);

  const out = { kind: 'goal', meters: 0, road: '', then: null };
  const rev = nextTurn(plan, 5, Math.PI, out);
  assert.equal(rev?.kind, 'uturn');
  assert.equal(rev?.meters, 0);

  const fwd = nextTurn(plan, 100, 0, out);
  assert.equal(fwd?.kind, 'left');
  assert.equal(fwd?.meters, 80);
  assert.equal(fwd?.then, 'right');

  const fin = nextTurn(plan, 380, 0, out);
  assert.equal(fin?.kind, 'goal');
  assert.equal(fin?.meters, 40);
  assert.equal(fin?.then, null);

  assert.equal(formatTurnDist(10), 'NOW');
  assert.equal(formatTurnDist(32), '30 M');
  assert.equal(formatTurnDist(144), '140 M');
  assert.equal(formatTurnDist(1260), '1.3 KM');
});

test('buildTurnNotes falls back to polyline bends when segs are absent', () => {
  const pts = [
    [0, 0], [0, 20], [0, 40], [0, 60], [0, 80],
    [20, 80], [40, 80], [60, 80],
  ];
  const plan = buildTurnNotes({ points: pts, length: 140 });
  assert.ok(plan.notes.some((n) => n.kind === 'left' || n.kind === 'sharp-left'), 'detects left bend');
  assert.equal(plan.notes.at(-1)?.kind, 'goal');
});

test('turn-sprites paints all 10 arrow kinds onto a 5x2 atlas with unique slots and gradients', () => {
  const cvs = mockCanvas();
  drawTurnAtlas(/** @type {any} */ (cvs));
  assert.equal(cvs.width, TURN_COLS * TURN_CELL);
  assert.equal(cvs.height, TURN_ROWS * TURN_CELL);
  assert.ok(cvs.calls.grad >= TURN_KINDS.length * 2, 'depth gradients painted per sprite');
  assert.ok(cvs.calls.fill >= TURN_KINDS.length * 5, 'shadow, bevel wall, face and sheen layers painted');
  const slots = new Set(TURN_KINDS.map((k) => turnSpritePos(k)));
  assert.equal(slots.size, TURN_KINDS.length);
});

test('Boxes.marks includes boxKind and hex color, and minimapBoxes selects inner and nearby rim marks', () => {
  const boxes = new Boxes([{ x: 500, y: 0, z: 0 }], 7);
  boxes.put('parts', { x: 20, y: 0, z: 0 });
  boxes.put('locker', { x: 300, y: 0, z: 0 });
  boxes.put('tool', { x: 400, y: 0, z: 0 });
  boxes.put('black', { x: 1100, y: 0, z: 0 });
  boxes.lay({ x: 1300, y: 0, z: 0 });
  const marks = boxes.marks();
  assert.equal(marks.length, 5);
  assert.equal(marks.find((m) => m.boxKind === 'parts')?.color, `#${BOX_LIGHTS.parts.toString(16).padStart(6, '0')}`);
  assert.equal(marks.find((m) => m.boxKind === 'locker')?.color, `#${BOX_LIGHTS.locker.toString(16).padStart(6, '0')}`);
  assert.equal(marks.find((m) => m.boxKind === 'weapon')?.kind, 'weapon');
  assert.equal(marks.find((m) => m.boxKind === 'weapon')?.color, `#${BOX_LIGHTS.weapon.toString(16).padStart(6, '0')}`);

  const toScreen = (wx, wz) => [110 + wx * 0.5, 110 + wz * 0.5];
  const shown = minimapBoxes(marks, 0, 0, toScreen, 110);
  const parts = shown.find((m) => m.x === 20);
  const locker = shown.find((m) => m.x === 300);
  const tool = shown.find((m) => m.x === 400);
  const farBlack = shown.find((m) => m.x === 1100);
  const weapon = shown.find((m) => m.x === 1300);
  assert.equal(parts?.edge, false);
  assert.equal(locker?.edge, true);
  assert.equal(tool?.edge, true);
  assert.equal(farBlack, undefined, 'loose box past 900 m stays off rim');
  assert.equal(weapon?.edge, true, 'nearest weapon case stays on rim within 1500 m');
  assert.equal(Math.round(Math.hypot(weapon.sx - 110, weapon.sy - 110)), 100);
});

test('WayRibbon is fixed-size, depth-tested with polygonOffset, rewrites every 2 m, and sits 4 cm over heightAt(s, d)', () => {
  assert.equal(needsRibbonRewrite(false, 1.9, 0, 0, 0, 0, 0), false);
  assert.equal(needsRibbonRewrite(false, 2.0, 0, 0, 0, 0, 0), true);
  assert.equal(needsRibbonRewrite(true, 0, 0, 0, 0, 0, 0), true);
  assert.equal(needsRibbonRewrite(false, 0, 2.0, 0, 0, 0, 0), true);

  const path = new Path([[0, 0], [0, 300]], { closed: false, step: 2 });
  const road = {
    id: 'test-road',
    hw: 6,
    widen: [],
    path,
    heightAt(s, d = 0) {
      return 12 + s * 0.02 + d * 0.1;
    },
  };
  const lane = { id: 'test-road:f0', road, dir: 1, index: 0, offset: 2, length: path.length, closed: false };
  const route = {
    length: path.length,
    points: [[2, 0], [2, 300]],
    segs: [{ lane, fromS: 0, toS: path.length, startDist: 0, endDist: path.length, linkKind: 'start', inTx: 0, inTz: 1, outTx: 0, outTz: 1 }],
  };

  const parent = new THREE.Group();
  const ribbon = new WayRibbon(parent);
  try {
    assert.equal(ribbon.mat.depthTest, true);
    assert.equal(ribbon.mat.depthWrite, false);
    assert.equal(ribbon.mat.polygonOffset, true);
    const maxVerts = ribbon.pos.length;

    ribbon.update({ route, along: 0 }, { x: 2, y: 12.2, z: 0 }, 0.1);
    assert.equal(ribbon.mesh.visible, true);
    assert.equal(ribbon.rewrites, 1);

    const lx = ribbon.pos[0];
    const ly = ribbon.pos[1];
    const lz = ribbon.pos[2];
    const rx = ribbon.pos[3];
    const ry = ribbon.pos[4];
    const rz = ribbon.pos[5];
    assert.ok(Math.abs(ly - (road.heightAt(0, lx) + RIBBON_LIFT)) < 1e-4, `left edge ${ly} vs ${road.heightAt(0, lx) + RIBBON_LIFT}`);
    assert.ok(Math.abs(ry - (road.heightAt(0, rx) + RIBBON_LIFT)) < 1e-4, `right edge ${ry} vs ${road.heightAt(0, rx) + RIBBON_LIFT}`);
    assert.ok(Math.abs(lz) < 1e-4 && Math.abs(rz) < 1e-4);

    ribbon.update({ route, along: 1.5 }, { x: 2, y: 12.23, z: 1.5 }, 0.2);
    assert.equal(ribbon.rewrites, 1, 'no rewrite under 2 m');
    assert.equal(ribbon.pos.length, maxVerts, 'buffer size stays fixed');
    assert.equal(ribbon.mat.uniforms.uAlong.value, 1.5);

    ribbon.update({ route, along: 2.2 }, { x: 2, y: 12.25, z: 2.2 }, 0.3);
    assert.equal(ribbon.rewrites, 2, 'rewrites once car moves >= 2 m');
    assert.equal(ribbon.pos.length, maxVerts, 'buffer size stays fixed');

    ribbon.update(null, { x: 2, y: 12.25, z: 2.2 }, 0.4);
    assert.equal(ribbon.mesh.visible, false);
  } finally {
    ribbon.dispose();
  }
});

test('the ribbon knows how far beside its lane it begins after a change of lanes, and only there', async () => {
  const { laneShift } = await import('../src/render/way-ribbon.js');
  const road = {};
  const [a, b, c] = [5.25, 1.75, -1.75].map((offset) => ({ road, dir: 1, offset }));
  const other = { road: {}, dir: 1, offset: 1.75 };
  const segs = [{ lane: a, startDist: 0 }, { lane: b, startDist: 20 }, { lane: c, startDist: 20 }, { lane: other, startDist: 90 }];
  assert.deepEqual(segs.map((_, i) => laneShift(segs, i)), [0, 3.5, 7, 0]);
});
