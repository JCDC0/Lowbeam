/** A car's body with its wheels as one plain shape in the car's own frame, for what lies over it or looks like it: the force field and the ghost. */

import * as THREE from 'three';

/** @param {import('../vehicles/models.js').CarModel} model @returns {{ position: Float32Array, normal: Float32Array }} */
export function carShape(model) {
  const body = model.body.geometry.attributes;
  const wheel = model.wheelGeo.attributes;
  const [nb, nw] = [body.position.count, wheel.position.count];
  const position = new Float32Array((nb + 4 * nw) * 3);
  const normal = new Float32Array(position.length);
  position.set(body.position.array);
  normal.set(body.normal.array);
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  model.wheels.forEach(({ pivot, spin }, k) => {
    // As they stand on level ground, not as they are turned now.
    m.makeRotationY(spin.children[0].rotation.y).setPosition(pivot.position.x, model.spec.wheelRadius, pivot.position.z);
    for (let i = 0; i < nw; i++) {
      const at = (nb + k * nw + i) * 3;
      v.fromBufferAttribute(wheel.position, i).applyMatrix4(m).toArray(position, at);
      v.fromBufferAttribute(wheel.normal, i).transformDirection(m).toArray(normal, at);
    }
  });
  return { position, normal };
}
