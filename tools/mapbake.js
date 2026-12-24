/**
 * Photographs the whole map from straight above, for the map screen (`src/ui/map.js`): the real terrain, fields, woods, roofs and
 * roads, 9,376 m square with its middle at 0, 0 and north up. Run it in the game's own page after any change to the map, on a
 * dev server (`POST /__file`), from the console:
 *
 *   (await import('/tools/mapbake.js')).bake()
 *
 * and move `tools/shots/kuroshio.jpg` to `assets/map/kuroshio.jpg`.
 */

import * as THREE from 'three';
import { inland } from '../src/world/island.js';
import { LAKES, WATER_LEVEL } from '../src/world/layout.js';
import { uRealTo } from '../src/world/build-trees.js';

/** Meters across the picture, tiles a side and pixels a tile. */
const SPAN = 9376;
const TILES = 8;
const PX = 448;
/** The sea by its depth, from the shore out, sRGB. */
const SHALLOW = [44, 92, 104];
const DEEP = [16, 34, 54];

/** @param {number} [quality] */
export async function bake(quality = 0.82) {
  const L = /** @type {any} */ (window).__lowbeam;
  await L.enterWorld();
  L.setState('pause');
  L.weather('clear');
  L.time(15);
  const world = L.world;
  const renderer = L.drive.stage.renderer;
  const size = TILES * PX;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const target = new THREE.WebGLRenderTarget(PX, PX, { samples: 4 });
  const half = SPAN / TILES / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2600);
  cam.up.set(0, 0, -1);
  const { fog } = world.scene;
  const was = [fog.near, fog.far];
  const lods = [];
  world.root.traverse((/** @type {any} */ o) => { if (o.setDistance) lods.push([o, o.update]); });
  const bytes = new Uint8Array(PX * PX * 4);
  for (let tz = 0; tz < TILES; tz++) {
    for (let tx = 0; tx < TILES; tx++) {
      const cx = -SPAN / 2 + (tx * 2 + 1) * half;
      const cz = -SPAN / 2 + (tz * 2 + 1) * half;
      cam.position.set(cx, 1300, cz);
      cam.lookAt(cx, 0, cz);
      cam.updateMatrixWorld(true);
      world.update(cam, new THREE.Vector3(cx, 0, cz));
      // Shadows over the whole tile: this camera has no lens the world could tell its reach from.
      world.shadows.on = true;
      world.shadows.update(cam, world.look.lightDir, world.ground.at(cx, cz).h, half * 1.7);
      world.skyView.group.visible = false;
      // The coarse mountains for the horizon would lie over the roads.
      if (world.range) world.range.visible = false;
      for (const c of [...world.groundChunks, ...world.treeChunks]) c.mesh.visible = Math.hypot(c.x - cx, c.z - cz) < half * 2.4 + 200;
      for (const [o] of lods) {
        o.update = () => {};
        uRealTo.value = 1e6;
        o.setDistance(o.visible ? 0 : Infinity);
      }
      [fog.near, fog.far] = [1e5, 2e5];
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(world.scene, cam);
      renderer.readRenderTargetPixels(target, 0, 0, PX, PX, bytes);
      const img = g.createImageData(PX, PX);
      for (let y = 0; y < PX; y++) {
        for (let x = 0; x < PX; x++) {
          const i = ((PX - 1 - y) * PX + x) * 4;
          const o = (y * PX + x) * 4;
          for (let k = 0; k < 3; k++) img.data[o + k] = 255 * (bytes[i + k] / 255) ** (1 / 2.2);
          img.data[o + 3] = 255;
          const wx = cx - half + ((x + 0.5) / PX) * half * 2;
          const wz = cz - half + ((y + 0.5) / PX) * half * 2;
          const out = Math.max(-inland(wx, wz), ...LAKES.map((l) => l.r + 40 - Math.hypot(wx - l.x, wz - l.z)));
          if (out <= 0 || world.ground.hf.at(wx, wz) > WATER_LEVEL - 0.1) continue;
          // The sky's mirror image would hide the water: it is painted by its distance from the shore, decks and boats stay.
          const hit = world.ground.at(wx, wz, 60);
          if (hit.road) continue;
          const t = Math.min(1, out / 260);
          for (let k = 0; k < 3; k++) img.data[o + k] = SHALLOW[k] + (DEEP[k] - SHALLOW[k]) * t;
        }
      }
      g.putImageData(img, tx * PX, tz * PX);
    }
  }
  renderer.setRenderTarget(null);
  target.dispose();
  [fog.near, fog.far] = was;
  world.skyView.group.visible = true;
  for (const [o, update] of lods) o.update = update;
  const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
  await fetch('/__file', { method: 'POST', body: JSON.stringify({ name: 'kuroshio', ext: 'jpg', data }) });
  return Math.round((data.length * 3) / 4 / 1024);
}
