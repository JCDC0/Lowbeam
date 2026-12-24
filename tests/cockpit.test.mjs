import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARS } from '../src/vehicles/specs.js';
import { BODIES, Kit } from '../src/vehicles/models.js';
import { STEER_RATIO, buildCockpit } from '../src/vehicles/cockpit.js';
import { DASHES } from '../src/vehicles/dash.js';

/** Recorded from `buildCockpit` when the cabins were laid out: what stands in the binnacle must not move the view. */
const BASELINE = [
  {
    id: 'hayate',
    eye: { x: -0.34650000000000003, y: 1.19, z: -0.39999999999999997 },
    camera: { x: -0.34650000000000003, y: 1.2406015037593985, z: -0.14999999999999997, pitch: 0.17, hit: 5 },
    wheelPos: { x: -0.34650000000000003, y: 0.940391580601803, z: 0.12009530161555713 },
    binnaclePos: { x: -0.34650000000000003, y: 1.0155, z: 0.36000000000000004 },
    binnacleScale: 0.58,
  },
  {
    id: 'rampart',
    eye: { x: 0.38700000000000007, y: 1.1, z: -0.6 },
    camera: { x: 0.38700000000000007, y: 1.2106537530266344, z: -0.35, pitch: 0.17, hit: 5 },
    wheelPos: { x: 0.38700000000000007, y: 0.9286089804647281, z: -0.07990469838444288 },
    binnaclePos: { x: 0.38700000000000007, y: 1.0276, z: 0.16000000000000003 },
    binnacleScale: 0.58,
  },
  {
    id: 'vespera',
    eye: { x: 0.3824065602620443, y: 0.9099999999999999, z: -0.26 },
    camera: { x: 0.3824065602620443, y: 1.0499999999999998, z: -0.010000000000000009, pitch: 0.17, hit: 5.68584018372598 },
    wheelPos: { x: 0.3824065602620443, y: 0.7660331400951569, z: 0.2600953016155571 },
    binnaclePos: { x: 0.3824065602620443, y: 0.865367786399129, z: 0.5 },
    binnacleScale: 0.58,
  },
  {
    id: 'tsurugi',
    eye: { x: -0.38700000000000007, y: 1.08, z: -0.27999999999999997 },
    camera: { x: -0.38700000000000007, y: 1.1209068010075567, z: -0.02999999999999997, pitch: 0.17, hit: 5.000000000000001 },
    wheelPos: { x: -0.38700000000000007, y: 0.8326717113043502, z: 0.24009530161555714 },
    binnaclePos: { x: -0.38700000000000007, y: 0.9234545454545455, z: 0.48000000000000004 },
    binnacleScale: 0.58,
  },
  {
    id: 'hikari',
    eye: { x: -0.35100000000000003, y: 1.05, z: -0.39999999999999997 },
    camera: { x: -0.35100000000000003, y: 1.141025641025641, z: -0.14999999999999997, pitch: 0.17, hit: 5 },
    wheelPos: { x: -0.35100000000000003, y: 0.8438615677191711, z: 0.12009530161555713 },
    binnaclePos: { x: -0.35100000000000003, y: 0.9200315068493151, z: 0.36000000000000004 },
    binnacleScale: 0.58,
  },
  {
    id: 'hachi',
    eye: { x: -0.321750430982171, y: 1.07, z: -0.38 },
    camera: { x: -0.321750430982171, y: 1.0844884497009686, z: -0.13, pitch: 0.17, hit: 5.0000000000000036 },
    wheelPos: { x: -0.321750430982171, y: 0.8169762703697011, z: 0.1400953016155571 },
    binnaclePos: { x: -0.321750430982171, y: 0.9355231268062567, z: 0.38 },
    binnacleScale: 0.58,
  },
  {
    id: 'senko',
    eye: { x: -0.306, y: 0.94, z: -0.58 },
    camera: { x: -0.306, y: 1.0799999999999998, z: -0.32999999999999996, pitch: 0.17, hit: 5.0563636363636375 },
    wheelPos: { x: -0.306, y: 0.7894107278083884, z: -0.05990469838444286 },
    binnaclePos: { x: -0.306, y: 0.8770909090909091, z: 0.18000000000000005 },
    binnacleScale: 0.58,
  },
  {
    id: 'suzaku',
    eye: { x: -0.3105, y: 1, z: -0.62 },
    camera: { x: -0.3105, y: 1.1215538847117792, z: -0.37, pitch: 0.17, hit: 5.000000000000005 },
    wheelPos: { x: -0.3105, y: 0.8300110686335379, z: -0.0999046983844429 },
    binnaclePos: { x: -0.3105, y: 0.9164375, z: 0.14 },
    binnacleScale: 0.58,
  },
];

const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-12, `${label}: ${a} vs ${b}`);

test('every car keeps its exact cockpit camera, binnacle and steering wheel positions, a clear view of the road, and its instruments in the binnacle', () => {
  assert.equal(CARS.length, BASELINE.length);
  for (const exp of BASELINE) {
    const spec = CARS.find((c) => c.id === exp.id);
    assert.ok(spec, `missing spec ${exp.id}`);
    const def = BODIES[spec.id];
    const kit = new Kit(spec, def);
    const bodyRoot = new THREE.Group();
    const cockpit = buildCockpit(/** @type {any} */ ({ kit, def, spec, bodyRoot }));

    near(cockpit.eye.x, exp.eye.x, `${exp.id} eye.x`);
    near(cockpit.eye.y, exp.eye.y, `${exp.id} eye.y`);
    near(cockpit.eye.z, exp.eye.z, `${exp.id} eye.z`);

    near(cockpit.camera.x, exp.camera.x, `${exp.id} camera.x`);
    near(cockpit.camera.y, exp.camera.y, `${exp.id} camera.y`);
    near(cockpit.camera.z, exp.camera.z, `${exp.id} camera.z`);
    near(cockpit.camera.pitch, exp.camera.pitch, `${exp.id} camera.pitch`);
    near(cockpit.camera.hit, exp.camera.hit, `${exp.id} camera.hit`);

    const wheel = cockpit.wheel.parent;
    near(wheel.position.x, exp.wheelPos.x, `${exp.id} wheel.x`);
    near(wheel.position.y, exp.wheelPos.y, `${exp.id} wheel.y`);
    near(wheel.position.z, exp.wheelPos.z, `${exp.id} wheel.z`);

    const small = DASHES[exp.id].pods ? 1 : 0;
    assert.equal(cockpit.group.children.length, 3 + small, `${exp.id} interior has shell, binnacle, wheel and its small gauges`);
    const binnacleFrame = cockpit.group.children[1];
    assert.deepEqual(binnacleFrame.children.map((c) => c.name), ['', 'instruments'], `${exp.id} binnacle holds its shell and the instruments`);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    binnacleFrame.matrix.decompose(pos, new THREE.Quaternion(), scl);
    near(pos.x, exp.binnaclePos.x, `${exp.id} binnacle.x`);
    near(pos.y, exp.binnaclePos.y, `${exp.id} binnacle.y`);
    near(pos.z, exp.binnaclePos.z, `${exp.id} binnacle.z`);
    near(scl.x, exp.binnacleScale, `${exp.id} binnacle.scale`);

    cockpit.update({ rpm: 1000 }, 0.1);
    assert.equal(cockpit.group.visible, false, `${exp.id} starts hidden until cockpit view`);
    assert.equal(STEER_RATIO, 4.5);
    assert.equal(wheel.children.length, 1);
    assert.equal(cockpit.wheel.children.length, 2, `${exp.id} steering wheel has rim and spokes`);

    const shell = cockpit.group.children[0].geometry.getAttribute('position');
    const cowl = [kit.at(def.glass.front[1])[7], def.glass.front[1]];
    const eyeAt = cockpit.camera;
    const slope = (cowl[0] - eyeAt.y) / (cowl[1] - eyeAt.z);
    const header = kit.at(def.glass.front[0])[7] - 0.075;
    for (let i = 0; i < shell.count; i++) {
      const [y, z] = [shell.getY(i), shell.getZ(i)];
      // The door's top beside the pillar is the body's, and hides no road.
      if (z < eyeAt.z + 0.1 || y > header || Math.abs(shell.getX(i)) > kit.at(cowl[1])[6] - 0.13) continue;
      assert.ok(y <= eyeAt.y + slope * (z - eyeAt.z) + 0.01, `${exp.id}: something at y ${y.toFixed(3)}, z ${z.toFixed(3)} stands in front of the road`);
    }
    let triangles = 0;
    cockpit.group.traverse((o) => { if (o instanceof THREE.Mesh) triangles += o.geometry.getAttribute('position').count / 3; });
    assert.ok(triangles < 8000, `${exp.id} takes ${triangles} triangles`);

    cockpit.dispose();
  }
});
