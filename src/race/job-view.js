/**
 * The rings of the courier jobs (`job.js`): on the ground where something waits or has to go, with light standing over them that is seen
 * from down the road. Nothing solid.
 */

import * as THREE from 'three';
import { psxBasic } from '../render/psx.js';
import { cachedTexture, canvasTexture, makeCanvas } from '../render/textures.js';
import { JOB } from './job.js';

const PICKUP = 0xffb43c;
const DROP = 0x4dff9a;
/** Meters: the light round the ring, the beam in its middle, and how far away one is shown. */
const WALL = 5;
const BEAM = { r: 0.9, h: 90 };
const FAR = 1400;

/** White at the foot, nothing at the top. */
export const fade = () => cachedTexture('job-fade', () => {
  const c = makeCanvas(4, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const up = g.createLinearGradient(0, 64, 0, 0);
  up.addColorStop(0, 'rgba(255,255,255,0.85)');
  up.addColorStop(0.35, 'rgba(255,255,255,0.3)');
  up.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = up;
  g.fillRect(0, 0, 4, 64);
  return canvasTexture(c, { smooth: true });
});

export class JobView {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'jobs';
    const light = { map: fade(), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false };
    const ring = new THREE.RingGeometry(JOB.ring - 0.45, JOB.ring, 36).rotateX(-Math.PI / 2);
    const wall = new THREE.CylinderGeometry(JOB.ring, JOB.ring, WALL, 36, 1, true).translate(0, WALL / 2, 0);
    const beam = new THREE.CylinderGeometry(BEAM.r, BEAM.r, BEAM.h, 8, 1, true).translate(0, BEAM.h / 2, 0);
    this.marks = Array.from({ length: JOB.offers + 1 }, () => {
      const mats = [psxBasic({ transparent: true, opacity: 0.9, depthWrite: false, fog: false }), psxBasic(light)];
      const mark = new THREE.Group();
      mark.add(new THREE.Mesh(ring, mats[0]), new THREE.Mesh(wall, mats[1]), new THREE.Mesh(beam, mats[1]));
      mark.children[0].matrixAutoUpdate = false;
      mark.visible = false;
      this.group.add(mark);
      return { mark, mats };
    });
  }

  /** @param {import('./job.js').JobBoard} board @param {{ x: number, z: number }} player @param {number} time */
  update(board, player, time) {
    const places = board.job ? [{ at: board.job.to, color: DROP }] : board.offers.map((o) => ({ at: o.from, color: PICKUP }));
    const pulse = 0.75 + 0.25 * Math.sin(time * 4);
    this.marks.forEach(({ mark, mats }, i) => {
      const p = places[i];
      const far = p ? Math.hypot(p.at.x - player.x, p.at.z - player.z) : Infinity;
      mark.visible = far < FAR;
      if (!mark.visible) return;
      mark.position.set(p.at.x, p.at.y + 0.08, p.at.z);
      const [along, over] = p.at.lean ?? [0, 0];
      mark.children[0].matrix.makeShear(along, 0, 0, 0, 0, over);
      // Who is there needs no beacon, and would see nothing for it.
      const near = Math.min(1, Math.max(0.06, (far - JOB.ring) / 45));
      mats[0].color.setHex(p.color).multiplyScalar(pulse);
      mats[1].color.setHex(p.color).multiplyScalar(pulse * near);
    });
  }
}
