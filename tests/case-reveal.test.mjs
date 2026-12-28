import assert from 'node:assert/strict';
import test from 'node:test';
import { CaseReveal, REVEAL, defaultAction } from '../src/ui/case-reveal.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `expected ${b}, got ${a}`);

test('defaultAction takes powerups, empty-slot weapons and upgrades, and leaves replacing weapons', () => {
  assert.equal(defaultAction({ type: 'item', out: null }), 'take');
  assert.equal(defaultAction({ type: 'weapon', out: null }), 'take');
  assert.equal(defaultAction({ type: 'weapon', out: { id: 'emp', level: 2 } }), 'leave');
  assert.equal(defaultAction(null), 'leave');
});

test('single box runs at normal speed while spinning, slows to 15 % on reveal, auto-resolves at 7 s, and resumes', () => {
  const r = new CaseReveal();
  assert.equal(r.phase, 'idle');
  assert.equal(r.slowing, false);
  assert.equal(r.step(0.5).scale, 1);

  r.startSpin(false);
  assert.equal(r.phase, 'spin');
  assert.equal(r.slowing, false);
  assert.equal(r.step(1.0).scale, 1);

  r.land();
  assert.equal(r.phase, 'reveal');
  assert.equal(r.showing, true);
  assert.equal(r.slowing, true);
  const entry = r.step(REVEAL.enter * 0.5, { type: 'item', out: null });
  assert.ok(entry.scale < 1 && entry.scale > REVEAL.slow);
  assert.equal(entry.action, null);

  const slow = r.step(REVEAL.enter, { type: 'item', out: null });
  near(slow.scale, REVEAL.slow);
  assert.equal(slow.action, null);

  const beforeEnd = r.step(REVEAL.hold - REVEAL.enter * 1.5 - 0.1, { type: 'item', out: null });
  assert.equal(beforeEnd.action, null);
  assert.ok(r.left > 0 && r.left < 0.2);

  const expired = r.step(0.2, { type: 'item', out: null });
  assert.equal(expired.action, 'take');

  const replacing = r.step(0, { type: 'weapon', out: { id: 'mine', level: 1 } });
  assert.equal(replacing.action, 'leave');

  r.answer(false);
  assert.equal(r.phase, 'resume');
  assert.equal(r.showing, false);
  const mid = r.step(REVEAL.resume * 0.5);
  assert.ok(mid.scale > REVEAL.slow && mid.scale < 1);
  const done = r.step(REVEAL.resume);
  assert.equal(done.scale, 1);
  assert.equal(r.phase, 'idle');
  assert.equal(r.slowing, false);
});

test('queued boxes keep the world at 15 % between them and through the next spin until the last box ends', () => {
  const r = new CaseReveal();
  r.startSpin(false);
  r.land();
  r.step(REVEAL.enter);
  near(r.scale, REVEAL.slow);

  r.answer(true);
  assert.equal(r.phase, 'between');
  assert.equal(r.slowing, true);
  const wait1 = r.step(REVEAL.rest * 0.5);
  near(wait1.scale, REVEAL.slow);
  assert.equal(wait1.openNext, false);
  const wait2 = r.step(REVEAL.rest);
  near(wait2.scale, REVEAL.slow);
  assert.equal(wait2.openNext, true);

  r.startSpin(true);
  assert.equal(r.slowing, true);
  near(r.step(2.0).scale, REVEAL.slow);

  r.land();
  near(r.step(0.05).scale, REVEAL.slow);
  r.answer(false);
  assert.equal(r.phase, 'resume');
  assert.equal(r.step(REVEAL.resume).scale, 1);
  assert.equal(r.phase, 'idle');
});

test('reset immediately restores full speed and idle phase', () => {
  const r = new CaseReveal();
  r.startSpin(false);
  r.land();
  r.step(1.0);
  r.reset();
  assert.equal(r.phase, 'idle');
  assert.equal(r.scale, 1);
  assert.equal(r.slowing, false);
  assert.equal(r.left, 0);
});
