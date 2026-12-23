/**
 * The finish of the race the player is in: a checkered banner on two posts over the road and a checkered line on it. Nothing solid.
 */

import * as THREE from 'three';
import { psxBasic, psxLambert } from '../render/psx.js';
import { FONT } from '../render/fonts.js';
import { cachedTexture, canvasTexture, makeCanvas } from '../render/textures.js';

const HEIGHT = 5.6;
const DEPTH = 1.3;

/** @param {CanvasRenderingContext2D} g @param {number} x @param {number} w @param {number} h @param {number} cell */
function checks(g, x, w, h, cell) {
  for (let i = 0; i * cell < w; i++) {
    for (let j = 0; j * cell < h; j++) {
      g.fillStyle = (i + j) % 2 ? '#14161a' : '#f2f2ee';
      g.fillRect(x + i * cell, j * cell, cell, cell);
    }
  }
}

const banner = () => cachedTexture('race-banner', () => {
  const c = makeCanvas(1024, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  checks(g, 0, 1024, 128, 32);
  g.fillStyle = '#7a2bd6';
  g.fillRect(288, 0, 448, 128);
  g.fillStyle = '#fff';
  g.font = `bold 84px ${FONT.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('FINISH', 512, 68, 410);
  return canvasTexture(c, { smooth: true });
});

const line = () => cachedTexture('race-line', () => {
  const c = makeCanvas(512, 64);
  checks(/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), 0, 512, 64, 32);
  return canvasTexture(c, { smooth: true });
});

export class FinishView {
  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
    const post = new THREE.BoxGeometry(0.22, 1, 0.22);
    const steel = psxLambert({ color: 0x8e979e, local: true });
    this.posts = [new THREE.Mesh(post, steel), new THREE.Mesh(post, steel)];
    this.banner = new THREE.Mesh(new THREE.BoxGeometry(1, DEPTH, 0.08), psxBasic({ map: banner() }));
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.6), psxLambert({ map: line(), local: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.line.rotation.x = -Math.PI / 2;
    this.group.add(...this.posts, this.banner, this.line);
    /** @type {any} */
    this.shown = null;
  }

  /**
   * Shows the finish of `route`, or nothing.
   * @param {import('./street-race.js').RaceRoute | null} route
   */
  show(route) {
    if (route === this.shown) return;
    this.shown = route;
    this.group.visible = !!route;
    if (!route) return;
    const { lane } = route.legs[route.legs.length - 1];
    const { road } = lane;
    const at = road.path.nearest(route.finish.x, route.finish.z);
    const hw = road.hwAt(at.s);
    const mid = road.path.sample(at.s);
    const w = hw * 2 + 1.6;
    this.group.position.set(mid.x, road.heightAt(at.s), mid.z);
    // The word reads right for those who arrive.
    this.group.rotation.y = route.finish.yaw + Math.PI;
    this.posts.forEach((p, i) => {
      p.scale.y = HEIGHT + DEPTH / 2;
      p.position.set((i ? 1 : -1) * (w / 2), p.scale.y / 2, 0);
    });
    this.banner.scale.x = w;
    this.banner.position.y = HEIGHT;
    this.line.scale.x = hw * 2;
    this.line.position.y = 0.05;
  }
}
