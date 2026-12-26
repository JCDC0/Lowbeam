import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARS } from '../src/vehicles/specs.js';
import { BODIES, Kit } from '../src/vehicles/models.js';
import { STEER_RATIO, buildCockpit } from '../src/vehicles/cockpit.js';
import { DASH, DASHES } from '../src/vehicles/dash.js';

/** The picture from the driver's seat (`CameraRig`), at 16:9. */
function seat(c) {
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, 100);
  cam.position.set(c.x, c.y, c.z);
  cam.lookAt(c.x, c.y - Math.tan(c.pitch) * 10, c.z + 10);
  cam.updateMatrixWorld();
  return cam;
}

test('most of the picture is the road, with the instruments whole under it and the wheel square in the car', () => {
  for (const spec of CARS) {
    const id = spec.id;
    const def = BODIES[id];
    const kit = new Kit(spec, def);
    const bodyRoot = new THREE.Group();
    const cockpit = buildCockpit(/** @type {any} */ ({ kit, def, spec, bodyRoot }));
    bodyRoot.updateMatrixWorld(true);
    const cam = seat(cockpit.camera);
    const seen = (/** @type {THREE.Vector3} */ p) => p.clone().project(cam);

    const wheel = cockpit.wheel.parent;
    const rim = Array.from({ length: 72 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 36) * 0.2, Math.sin((i * Math.PI) / 36) * 0.2, 0).applyMatrix4(wheel.matrixWorld));
    assert.ok(Math.abs(wheel.position.x - cockpit.eye.x) < 1e-9 && wheel.rotation.y === 0 && wheel.rotation.z === 0, `${id}: the wheel is before the driver and not turned aside`);
    assert.ok(rim[18].z > rim[54].z + 0.08, `${id}: the top of the wheel leans away from the driver, as in any car`);

    const small = DASHES[id].pods ? 1 : 0;
    assert.equal(cockpit.group.children.length, 3 + small, `${id} interior has shell, binnacle, wheel and its small gauges`);
    const frame = cockpit.group.children[1];
    assert.deepEqual(frame.children.map((c) => c.name), ['', 'instruments'], `${id} binnacle holds its shell and the instruments`);
    const [u, v, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    frame.matrix.extractBasis(u, v, n);
    assert.ok(Math.abs(n.x) < 1e-9 && Math.abs(u.y) < 1e-9 && n.z < 0 && n.y > 0, `${id}: the instruments look straight back, and a little up`);
    const face = new THREE.Vector3().setFromMatrixPosition(frame.matrixWorld);
    const [top, dial, hub] = [seen(rim[18]).y, seen(face).y, seen(wheel.position.clone()).y];
    assert.ok(dial > top && top > -0.55, `${id}: the wheel's top shows under the dials: ${[top, dial].map((y) => y.toFixed(2))}`);
    // Jc, 0.65.0: the top and half of the wheel.
    assert.ok(hub > -1 && hub < -0.9 && Math.abs(seen(rim[0]).x) < 0.4, `${id}: the wheel's hub is at ${hub.toFixed(2)}`);
    assert.ok(cockpit.camera.hit < 12, `${id}: the road shows only from ${cockpit.camera.hit.toFixed(1)} m on`);

    cockpit.update({ rpm: 1000 }, 0.1);
    assert.equal(cockpit.group.visible, false, `${id} starts hidden until cockpit view`);
    assert.equal(STEER_RATIO, 4.5);
    assert.equal(wheel.children.length, 1);
    assert.equal(cockpit.wheel.children.length, 2, `${id} steering wheel has rim and spokes`);

    const shell = cockpit.group.children[0].geometry.getAttribute('position');
    const cowl = [kit.at(def.glass.front[1])[7], def.glass.front[1]];
    const eyeAt = cockpit.camera;
    // The round of the binnacle's hood may rise a little over the car's nose, as in any car: three degrees.
    const slope = Math.tan(Math.atan((cowl[0] - eyeAt.y) / (cowl[1] - eyeAt.z)) + 0.05);
    const header = kit.at(def.glass.front[0])[7] - 0.075;
    for (let i = 0; i < shell.count; i++) {
      const [y, z] = [shell.getY(i), shell.getZ(i)];
      // The door's top beside the pillar is the body's, and hides no road.
      if (z < eyeAt.z + 0.1 || y > header || Math.abs(shell.getX(i)) > kit.at(cowl[1])[6] - 0.13) continue;
      assert.ok(y <= eyeAt.y + slope * (z - eyeAt.z) + 0.01, `${id}: something at y ${y.toFixed(3)}, z ${z.toFixed(3)} stands in front of the road`);
    }
    // Nothing one has to read stands behind the rim: the warning lamps, the clock, and most of every dial.
    const plate = frame.children[1];
    const box = new THREE.Box3().setFromBufferAttribute(plate.geometry.getAttribute('position'));
    cockpit.group.visible = true;
    cockpit.group.updateMatrixWorld(true);
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) {
      const p = seen(new THREE.Vector3(x, y, box.max.z).applyMatrix4(frame.matrixWorld));
      assert.ok(Math.abs(p.x) < 1 && p.y > -1, `${id}: the instruments are cut off by the picture's edge`);
    }
    // Jc, 0.60.0: the outside is what one looks at, not the car; with half of the wheel in the picture (0.65.0) it is a little less.
    let free = 0;
    for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((i + 0.5) / 12 - 1, (j + 0.5) / 7 - 1), cam);
      if (!ray.intersectObject(cockpit.group, true).length) free++;
    }
    assert.ok(free / 336 >= 0.54, `${id}: only ${((free / 336) * 100).toFixed(0)} % of the picture is outside`);
    const hidden = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => {
      let n = 0;
      for (let k = 0; k < 9; k++) {
        const [px, py] = [x + (k ? Math.cos(k * 0.785) * r : 0), y + (k ? Math.sin(k * 0.785) * r : 0)];
        const to = new THREE.Vector3(box.min.x + ((box.max.x - box.min.x) * px) / DASH.w, box.max.y - ((box.max.y - box.min.y) * py) / DASH.face, box.max.z).applyMatrix4(frame.matrixWorld);
        const way = to.sub(cam.position);
        const far = way.length();
        if (new THREE.Raycaster(cam.position, way.normalize(), 0.05, far - 0.002).intersectObject(cockpit.group, true).some((h) => h.object !== plate)) n++;
      }
      return n / 9;
    };
    const st = DASHES[id];
    st.warn.forEach(([x, y], i) => assert.equal(hidden(x, y, 6), 0, `${id}: warning lamp ${i} is behind something`));
    if (st.clock) assert.equal(hidden(st.clock[0] + 30, st.clock[1] + 9, 8), 0, `${id}: the clock is behind something`);
    if (st.kind === 'tubes') assert.equal(hidden(329, 146, 8), 0, `${id}: the gear is behind something`);
    for (const d of st.dials ?? []) assert.ok(hidden(d.x * DASH.w, d.y, d.r * 0.8) <= 0.45, `${id}: the ${d.show} dial is ${(hidden(d.x * DASH.w, d.y, d.r * 0.8) * 100).toFixed(0)} % behind something`);
    cockpit.group.visible = false;
    const hood = frame.children[0].geometry.getAttribute('position');
    const at = new THREE.Vector3();
    for (let i = 0; i < hood.count; i++) {
      at.fromBufferAttribute(hood, i).applyMatrix4(frame.matrixWorld);
      assert.ok(at.y <= eyeAt.y + slope * (at.z - eyeAt.z), `${id}: the binnacle stands in front of the road`);
      assert.ok(at.z > rim[18].z + 0.01 || at.y < rim[18].y - 0.03, `${id}: the binnacle touches the wheel`);
    }
    let triangles = 0;
    cockpit.group.traverse((o) => { if (o instanceof THREE.Mesh) triangles += o.geometry.getAttribute('position').count / 3; });
    assert.ok(triangles < 9000, `${id} takes ${triangles} triangles`);

    cockpit.dispose();
  }
});
