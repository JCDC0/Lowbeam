import test from 'node:test';
import assert from 'node:assert/strict';
import { skillArc, arcPoint, SKILL_ARC, SKILL_COLORS } from '../src/ui/weapons-hud.js';
import { statusView } from '../src/ui/hud.js';

function near(a, b, tol = 1e-4, msg = '') {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
}

test('skillArc builds 5 equal-length segments across the whole width with its rise and gaps', () => {
  const segs = skillArc(5, SKILL_ARC.width, SKILL_ARC.rise, SKILL_ARC.gap);
  assert.equal(segs.length, 5);
  near(segs[0].x0, 0, 1e-2, 'left end x');
  near(segs[4].x1, SKILL_ARC.width, 1e-2, 'right end x');
  near(segs[0].y0, SKILL_ARC.rise, 1e-2, 'left end y');
  near(segs[4].y1, SKILL_ARC.rise, 1e-2, 'right end y');
  near(segs[2].cx, SKILL_ARC.width / 2, 1e-2, 'middle segment centered');
  near(segs[2].cy, 0, 1e-2, 'the middle is the top of the arc');
  near(segs[2].angleDeg, 0, 1e-2, 'middle label is level');

  for (let i = 0; i < segs.length; i++) {
    near(segs[i].length, segs[0].length, 1e-4, `equal length seg ${i}`);
    assert.ok(segs[i].points.length >= 2);
    assert.ok(Math.abs(segs[i].angleDeg) <= 6, `label angle clamped to 6 deg at seg ${i}`);
    assert.ok(segs[i].d.startsWith('M '));
    const pMid = arcPoint(segs[i], 0.5);
    near(pMid.x, segs[i].cx, 1e-3);
    near(pMid.y, segs[i].cy, 1e-3);
  }
  for (let i = 0; i + 1 < segs.length; i++) {
    const chordGap = Math.hypot(segs[i + 1].x0 - segs[i].x1, segs[i + 1].y0 - segs[i].y1);
    near(chordGap, SKILL_ARC.gap, 0.1, `gap between seg ${i} and ${i + 1}`);
  }
  assert.equal(SKILL_COLORS.emp, '#38e1ff');
  assert.equal(SKILL_COLORS.shockwave, '#b48cff');
  assert.equal(SKILL_COLORS.mine, '#ffb43c');
  assert.equal(SKILL_COLORS.turbo, '#ff6a3d');
  assert.equal(SKILL_COLORS.jammer, '#59e08a');
});

test('statusView evaluates hull arc thresholds, blink, tires and engine messages', () => {
  const healthy = statusView({ hull: 0.99, tires: ['ok', 'ok', 'ok', 'ok'], engine: 'on' });
  assert.equal(healthy.showHull, false);
  assert.equal(healthy.showTires, false);
  assert.equal(healthy.engineText, '');

  const white = statusView({ hull: 0.75 });
  assert.equal(white.showHull, true);
  assert.equal(white.hullColor, '#ffffff');
  assert.equal(white.hullBlink, false);
  assert.equal(white.hullPctText, '75%');

  const amber = statusView({ hull: 0.45, tires: ['flat', 'ok', 'ok', 'gone'] });
  assert.equal(amber.hullColor, '#ffb43c');
  assert.equal(amber.hullBlink, false);
  assert.equal(amber.showTires, true);
  assert.deepEqual(amber.tires, ['flat', 'ok', 'ok', 'gone']);

  const crit = statusView({ hull: 0.2, engine: 'dead' });
  assert.equal(crit.hullColor, '#ff3b2f');
  assert.equal(crit.hullBlink, true);
  assert.equal(crit.hullPctText, '20%');
  assert.equal(crit.engineText, 'ENGINE DEAD');
  assert.equal(crit.engineColor, '#ff3b2f');

  const off = statusView({ engine: 'off' });
  assert.equal(off.engineText, 'ENGINE OFF');
  assert.equal(off.engineColor, '#389bff');
});
