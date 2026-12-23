import test from 'node:test';
import assert from 'node:assert/strict';
import { island } from '../island.mjs';
import { auditSeams, byKind } from '../../tools/seamaudit.mjs';

const found = auditSeams(island());

/**
 * Gate 3 of the bug board: what the seam audit finds today (658 at 0.10.46, 108 at 0.11.0), each kind seen in the game
 * (R-01). A fix lowers its number here; nothing may raise one. In 0.26.2 a street's tip came to belong to its junction: 40 curbs
 * fewer across a road, two bare spots of under a meter more.
 */
const KNOWN = { walk: 21, overlap: 7, hole: 9, step: 6 };

test('the road seams are no worse than the known R-01 faults', () => {
  const n = byKind(found);
  for (const kind of Object.keys(n)) assert.ok(kind in KNOWN, `a new kind of seam fault: ${kind}`);
  for (const [kind, most] of Object.entries(KNOWN)) assert.ok((n[kind] || 0) <= most, `${n[kind]} ${kind} faults, ${most} known`);
});

test('at the slanted kogyo crossing the sidewalk stops short of the other road and the patch holds both', () => {
  // The fault the audit was built on (0.10.45), cleared when each arm's patch runs as far as the
  // other road stays under it (`armReach`, 0.11.0).
  const at = found.filter((f) => f.road === 'kogyo-a275' && f.other === 'kogyo-b270');
  assert.ok(!at.some((f) => f.kind === 'walk'), 'its sidewalk drawn on the other road');
  assert.ok(!at.some((f) => f.kind === 'overlap'), 'the two carriageways over each other outside the patch');
});

test('a slip road meeting its carriageway is a shared edge, never an overlap', () => {
  const g = island();
  for (const f of found.filter((f) => f.kind === 'overlap')) {
    const a = g.roads.byId.get(f.road);
    const b = g.roads.byId.get(f.other);
    assert.notEqual(a.def.slip?.carriageId, b.id, `${f.road} on ${f.other}`);
    assert.notEqual(b.def.slip?.carriageId, a.id, `${f.road} on ${f.other}`);
  }
});
