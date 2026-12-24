/** The shadows of the sun and the moon (`src/render/shadows.js`) and the light that throws them. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SunShadows, snapToTexels } from '../src/render/shadows.js';
import { skyLook } from '../src/render/daylight.js';

test('the light on the world never lies flat, whatever the hour', () => {
  for (let h = 0; h < 24; h += 0.1) {
    const { lightDir, keyDir } = skyLook(h);
    assert.ok(Math.abs(Math.hypot(...lightDir) - 1) < 1e-6 && lightDir[1] > 0.43, `${h.toFixed(1)}: ${lightDir}`);
    assert.ok(lightDir[0] * keyDir[0] >= -1e-9, 'it comes from the side the sun or the moon is on');
  }
});

test('a shadow map moves by whole pixels, so its edges stand still under a moving car', () => {
  const dir = new THREE.Vector3(...skyLook(17.5).lightDir);
  const [half, size] = [40, 2048];
  const texel = (half * 2) / size;
  const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  const first = snapToTexels(new THREE.Vector3(100, 5, -300), dir, half, size);
  for (let i = 1; i < 50; i++) {
    const at = new THREE.Vector3(100 + i * 0.37, 5 + i * 0.01, -300 + i * 0.21);
    const snapped = snapToTexels(at.clone(), dir, half, size);
    assert.ok(snapped.distanceTo(at) < texel, 'near where it was asked to be');
    const moved = snapped.clone().sub(first).dot(side) / texel;
    assert.ok(Math.abs(moved - Math.round(moved)) < 1e-3, `${moved} pixels`);
  }
});

test('the maps lie ahead of the car, and round the middle on the map screen as wide as it sees', () => {
  const key = new THREE.DirectionalLight();
  const shadows = new SunShadows(new THREE.Scene(), key);
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(10, 3, 20);
  cam.lookAt(10, 3, -100);
  cam.updateMatrixWorld();
  const light = skyLook(17.5).lightDir;
  shadows.update(cam, light, 0, 0);
  assert.ok(key.target.position.z < 5 && shadows.far.target.position.z < -80);
  assert.ok(shadows.far.shadow.camera.right > 4 * key.shadow.camera.right);
  shadows.update(cam, light, 0, 900);
  assert.equal(shadows.far.shadow.camera.right, 900);
  assert.ok(Math.hypot(shadows.far.target.position.x - 10, shadows.far.target.position.z - 20) < 2);
  shadows.on = false;
  assert.ok(!key.castShadow && !shadows.far.castShadow);
});
