/**
 * The glow round a street lamp's head: an additive flare on every lamp of the map, all in one draw call that never changes, so a lamp reads
 * from far down a street and a road across the bay is a string of lights. It is off by day with the lamps (`look.lamp`) and swells in rain
 * and fog, where a lamp wears a halo.
 */

import * as THREE from 'three';
import { psxFlare } from '../render/psx.js';
import { flareTexture } from '../render/textures.js';

/** How far from the camera a lamp glows, dry and in the wet, meters. */
const RANGE = 1400;
const RANGE_WET = 420;
/** A sodium lamp's color, and its flare's size at a meter (before the distance growth) and in the wet. */
const COLOR = new THREE.Color(1.0, 0.68, 0.32);
const SIZE = 1.5;
const HALO = 1.1;
/** How far under the head's top the lens is, meters. */
const LENS = 0.2;

export class LampGlow {
  /** @param {{ hx: number, hy: number, hz: number, c?: number[], back?: { hx: number, hy: number, hz: number } | null }[]} lamps */
  constructor(lamps) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const mat = psxFlare(flareTexture(), RANGE);
    this.size = { value: SIZE };
    mat.uniforms.uSize = this.size;
    // A lamp hangs over the road and glows every way alike.
    mat.vertexShader = `uniform float uSize;\n${mat.vertexShader}`.replace('attribute vec3 aDir;\n', '')
      .replace('length(instanceMatrix[0].xyz)', 'length(instanceMatrix[0].xyz) * uSize')
      .replace(/float facing = [^;]+;/, 'float facing = 1.0;');
    this.uniforms = mat.uniforms;
    const count = lamps.reduce((n, l) => n + (l.back ? 2 : 1), 0);
    this.mesh = new THREE.InstancedMesh(quad, mat, count);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    let idx = 0;
    for (const l of lamps) {
      const c = l.c;
      const cool = !!(c && c[2] > c[0]);
      if (!c || c[0] > c[1] * 1.6) col.copy(COLOR);
      else {
        const mx = Math.max(c[0], c[1], c[2], 1e-4);
        col.setRGB(c[0] / mx, c[1] / mx, c[2] / mx);
      }
      const s = cool ? 0.6 : 1.0;
      m.makeScale(s, s, s).setPosition(l.hx, l.hy - LENS, l.hz);
      this.mesh.setMatrixAt(idx, m);
      this.mesh.setColorAt(idx, col);
      idx++;
      if (l.back) {
        m.makeScale(s, s, s).setPosition(l.back.hx, l.back.hy - LENS, l.back.hz);
        this.mesh.setMatrixAt(idx, m);
        this.mesh.setColorAt(idx, col);
        idx++;
      }
    }
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'lamp-glow';
  }

  /** @param {number} lamp 1 at night to 0 by day @param {number} wet 0 to 1 */
  update(lamp, wet) {
    this.mesh.visible = lamp > 0.02;
    this.size.value = SIZE * (1 + wet * HALO);
    this.uniforms.uFar.value = RANGE + (RANGE_WET - RANGE) * wet;
  }
}
