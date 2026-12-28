/**
 * Draws what the pursuit puts on the road besides the units: the spike strip across a roadblock's
 * gap, from the Blender model (tools/blender/spike_strip.py), stretched to the gap it covers. The
 * roadblock cars themselves are traffic agents and draw with the traffic.
 */

import * as THREE from 'three';
import { meshOf } from './heli-view.js';
import { AIR_STRIP, AirStrips } from './air-strip.js';
import { psxBasic } from '../render/psx.js';
import { canvasTexture, makeCanvas } from '../render/textures.js';

/** The models World.create loads for it. */
export const PURSUIT_MODELS = ['spike_strip', 'police_barrier'];

/** The strip model's length across the road, meters (G1: 4.0). */
const STRIP_LENGTH = 4;
const BARRIER_WIDTH = 2.4;

/** The light over a strip: a red curtain with arrow heads that point down at it. A strip itself is a few dark pixels from the wheel, and light flat on the road one line. */
function stripLight() {
  const c = makeCanvas(256, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const up = g.createLinearGradient(0, 0, 0, 64);
  up.addColorStop(0, '#000');
  up.addColorStop(0.45, '#4a0d06');
  up.addColorStop(1, '#ff3a1c');
  g.fillStyle = up;
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = '#ffb08a';
  g.lineWidth = 8;
  for (let x = 26; x < 250; x += 41) {
    g.beginPath();
    g.moveTo(x - 13, 20);
    g.lineTo(x, 36);
    g.lineTo(x + 13, 20);
    g.stroke();
  }
  // Two posts of light say where it ends.
  g.fillStyle = '#ffd0b0';
  g.fillRect(0, 6, 5, 58);
  g.fillRect(251, 6, 5, 58);
  return canvasTexture(c);
}

export class PursuitView {
  /** @param {Record<string, import('../world/lots.js').ModelData>} models */
  constructor(models) {
    this.models = models;
    this.group = new THREE.Group();
    this.group.name = 'pursuit-props';
    const m = models.spike_strip;
    /** @type {THREE.Object3D} */
    this.strip = m ? meshOf(m) : new THREE.Mesh(new THREE.BoxGeometry(STRIP_LENGTH, 0.06, 0.3), new THREE.MeshBasicMaterial({ color: 0x404448 }));
    /** The strip's warning lamps, which blink. @type {any} */
    this.stripLamp = null;
    const lampAt = m ? m.materials.findIndex((mt) => mt.name === 'lamp') : -1;
    const strip = /** @type {THREE.Mesh} */ (this.strip);
    if (lampAt >= 0 && Array.isArray(strip.material)) {
      strip.material = [...strip.material];
      this.stripLamp = strip.material[lampAt] = strip.material[lampAt].clone();
    }
    this.strip.visible = false;
    this.group.add(this.strip);

    /** The strips from the air, falling, lying or still under a helicopter. @type {THREE.Object3D[]} */
    this.airMeshes = [];
    /** The light over them, made with the first one. @type {any} */
    this.lightMat = null;
    /** @type {any} */
    this.lightGeo = null;
    this.at = { x: 0, y: 0, z: 0 };

    this.barrierGroup = new THREE.Group();
    this.barrierGroup.name = 'barriers';
    this.group.add(this.barrierGroup);

    /** @type {THREE.Mesh[]} */
    this.barrierMeshes = [];
    this.time = 0;
  }

  /**
   * Shows the strip where the director laid it, or hides it.
   * @param {{ x: number, y: number, z: number, yaw: number, len: number } | null} strip
   */
  setStrip(strip) {
    this.strip.visible = !!strip;
    if (!strip) return;
    this.strip.position.set(strip.x, strip.y + 0.01, strip.z);
    this.strip.rotation.y = strip.yaw;
    this.strip.scale.set(strip.len / STRIP_LENGTH, 1, 1);
  }

  /** @param {import('./air-strip.js').AirStrip[]} strips @param {{ x: number, y: number, z: number, yaw: number }[]} carried by helicopters on their way to drop one */
  setAirStrips(strips, carried) {
    const n = strips.length + carried.length;
    if (n && !this.lightMat) {
      this.lightGeo = new THREE.PlaneGeometry(1, 1.4).translate(0, 0.7, 0);
      this.lightMat = psxBasic({ map: stripLight(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    }
    while (this.airMeshes.length < n) {
      const mesh = this.strip.clone();
      const light = new THREE.Mesh(this.lightGeo, this.lightMat);
      light.name = 'light';
      light.scale.x = STRIP_LENGTH;
      mesh.add(light);
      this.airMeshes.push(mesh);
      this.group.add(mesh);
    }
    this.airMeshes.forEach((mesh, i) => {
      mesh.visible = i < n;
      if (i >= n) return;
      const s = strips[i];
      const at = s ? AirStrips.at(s, this.at) : carried[i - strips.length];
      const lies = !!s && s.age >= AIR_STRIP.fall;
      mesh.position.set(at.x, at.y + (s ? (lies ? 0.01 : 0.1) : -2.1), at.z);
      mesh.rotation.set(0, s ? s.yaw : carried[i - strips.length].yaw, lies ? 0 : 0.16);
      mesh.scale.set((s ? s.len : 6) / STRIP_LENGTH, 1, 1);
      mesh.children[mesh.children.length - 1].visible = lies;
    });
  }

  /**
   * Draws barriers from the police_barrier model and flashes the lamp on top at ~2 Hz.
   * @param {number} dt
   * @param {any[]} [barriers]
   */
  step(dt, barriers = []) {
    this.time += dt;
    const lit = (this.time * 2) % 1 < 0.5;
    this.lightMat?.color.setScalar(this.time * 3 % 1 < 0.5 ? 1.6 : 0.55);
    this.stripLamp?.color.setHex((this.time * 4) % 1 < 0.5 ? 0xff2a14 : 0x2a0600);

    while (this.barrierMeshes.length < barriers.length) {
      const bm = this.models.police_barrier;
      let mesh;
      if (bm) {
        mesh = meshOf(bm);
        if (Array.isArray(mesh.material)) {
          const lampIdx = bm.materials.findIndex((mt) => mt && mt.name === 'lamp');
          if (lampIdx >= 0) {
            mesh.material = [...mesh.material];
            mesh.material[lampIdx] = mesh.material[lampIdx].clone();
            mesh.userData.lampMat = mesh.material[lampIdx];
          }
        }
      } else {
        const mat = new THREE.MeshBasicMaterial({ color: 0xd42418 });
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(BARRIER_WIDTH, 1.1, 0.55),
          mat
        );
        mesh.userData.lampMat = mat;
      }
      this.barrierGroup.add(mesh);
      this.barrierMeshes.push(mesh);
    }

    for (let i = 0; i < this.barrierMeshes.length; i++) {
      const mesh = this.barrierMeshes[i];
      if (i < barriers.length) {
        const bar = barriers[i];
        mesh.visible = true;
        mesh.position.set(bar.x, (bar.y || 0) + 0.01, bar.z);
        mesh.rotation.y = bar.yaw;
        if (bar.mode === 'knocked' || bar.flattened) {
          mesh.rotation.x = Math.min(Math.PI / 2, ((bar.knockAge || 0) + 0.05) * 8);
        } else {
          mesh.rotation.x = 0;
        }
        if (mesh.userData.lampMat) {
          mesh.userData.lampMat.color.setHex(lit ? 0xff9c14 : 0x221100);
        }
      } else {
        mesh.visible = false;
      }
    }
  }
}
