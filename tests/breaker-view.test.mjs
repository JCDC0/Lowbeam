import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BREAKER_KINDS, FALL } from '../src/world/breakers.js';
import { MAX_PIECES, breakerBody, breakerPower, landing, piecePose } from '../src/world/breaker-view.js';

const KINDS = /** @type {(keyof typeof BREAKER_KINDS)[]} */ (Object.keys(BREAKER_KINDS));

/** Every corner of a body at `t`, with its piece. */
function corners(kind, reach, slope, t) {
  const { geo, pieces } = breakerBody(kind);
  const at = landing(kind, reach, slope);
  const mats = pieces.map((p, i) => piecePose(p, at[i], BREAKER_KINDS[kind].d / 2, slope, t, new THREE.Matrix4()));
  const pos = geo.attributes.position;
  const of = geo.attributes.aPiece;
  return Array.from({ length: pos.count }, (_, i) => ({
    piece: pieces[of.getX(i)], v: new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mats[of.getX(i)]),
  }));
}

test('each breaker stands in its measures, on the ground, in few triangles', () => {
  for (const kind of KINDS) {
    const { w, h, d } = BREAKER_KINDS[kind];
    const { geo, pieces } = breakerBody(kind);
    assert.ok(pieces.length <= MAX_PIECES, `${kind} has ${pieces.length} pieces`);
    assert.ok(geo.attributes.position.count / 3 < 4000, `${kind} has ${geo.attributes.position.count / 3} triangles`);
    const { min, max } = new THREE.Box3().setFromBufferAttribute(/** @type {THREE.BufferAttribute} */ (geo.attributes.position));
    assert.ok(Math.abs(min.y) < 0.08 && Math.abs(max.y - h) < 0.5, `${kind} stands from ${min.y.toFixed(2)} to ${max.y.toFixed(2)} m`);
    assert.ok(max.x <= w / 2 + 0.3 && min.x >= -w / 2 - 0.3 && max.z <= d / 2 + 0.3 && min.z >= -d / 2 - 0.5, `${kind}: ${min.toArray()} to ${max.toArray()}`);
  }
});

test('a breaker stands still until the lag, and is as it was once its clock is null', () => {
  for (const kind of KINDS) {
    const { geo } = breakerBody(kind);
    const pos = geo.attributes.position;
    for (const [t, most] of /** @type {[number | null, number][]} */ ([[null, 0], [FALL.lag, 0.6]])) {
      corners(kind, 14, 0.05, t).forEach(({ v }, i) => assert.ok(v.distanceTo(new THREE.Vector3().fromBufferAttribute(pos, i)) <= most, `${kind} moved by ${t}`));
    }
    assert.equal(breakerPower(kind, null), 1);
  }
});

test('at `land` all of it is on the road, inside the zone and along the whole of it; it lies there, then sinks', () => {
  for (const kind of KINDS) {
    const half = BREAKER_KINDS[kind].w / 2 + 1;
    for (const [reach, slope] of [[9, 0], [16, 0.08], [12, -0.08]]) {
      const all = corners(kind, reach, slope, FALL.land).filter((c) => c.piece.how !== 'stay');
      const lift = 0.09 * half;
      const zone = reach + BREAKER_KINDS[kind].d / 2;
      for (const { v } of all) {
        assert.ok(Math.abs(v.x) <= half + 0.25, `${kind} ${reach}: x ${v.x.toFixed(2)}`);
        assert.ok(v.z >= -0.4 && v.z <= zone + 0.4, `${kind} ${reach}: z ${v.z.toFixed(2)}`);
        assert.ok(v.y > v.x * slope - lift && v.y < 3.2 + lift, `${kind} ${reach}: y ${v.y.toFixed(2)}`);
      }
      for (let z = 1; z < zone; z += 2) assert.ok(all.some(({ v }) => Math.abs(v.z - z) < 1.1), `${kind}: a gap at ${z} m of ${reach}`);
      const [a, b] = [FALL.land + 0.5, FALL.gone].map((t) => corners(kind, reach, slope, t));
      a.forEach(({ v }, i) => assert.ok(v.distanceTo(b[i].v) < 0.02, `${kind} moves while it lies`));
      for (const { v } of corners(kind, reach, slope, FALL.gone + 2)) assert.ok(v.y < 1.2, `${kind} is still there`);
    }
  }
});

test('nothing sweeps the camera of the car that leaves at 40 m/s', () => {
  for (const kind of KINDS) {
    const { w, d } = BREAKER_KINDS[kind];
    for (let t = FALL.lag; t < FALL.land; t += 0.05) {
      const cam = new THREE.Vector3(-(w / 2 + 2.2) + 40 * t - 6.5, 2, d / 2 + 1.6);
      for (const { v } of corners(kind, 14, 0, t)) assert.ok(v.distanceTo(cam) > 0.5, `${kind} at ${t.toFixed(2)} s`);
    }
  }
});

test('every face has a direction: one of length 0 glows white by day', () => {
  for (const kind of KINDS) {
    const n = breakerBody(kind).geo.attributes.normal;
    for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.01, `${kind} corner ${i}`);
  }
});
