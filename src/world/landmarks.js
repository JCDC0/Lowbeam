/**
 * Landmark models that stand on no lot: a map lists them as `LANDMARK_MODELS` in its layout (the old
 * island lists none) and this finds the height and heading of each. Pure.
 */

import { padHeight } from './ground.js';
import { lotFrame } from './lots.js';
import { WATER_LEVEL } from './layout.js';

/**
 * @typedef {{ model: string, x: number, z: number, yaw?: number | 'road', y?: number | 'ground' | 'water' | 'road', road?: string, pad?: string, wide?: number, clear: number }} LandmarkDef
 *   `yaw` turns the model's +z front, or 'road' lays its z along `road`, whose middle it then stands on; with `pad` it stands on that paved lot, x along
 *   the road and z away from it, its front to the road unless `yaw` says otherwise;
 *   `wide` stretches it along its x, for a gate over a road that is wider than the one it was made for; `clear` is the radius no tree grows in
 * @typedef {{ model: string, x: number, y: number, z: number, yaw: number, clear: number, rise?: number, wide?: number }} Landmark
 * `rise` is what the floor under it climbs a meter along the model's x: it slants with it, its walls upright (0.55.0)
 */

/**
 * @param {import('./ground.js').Ground} ground @param {LandmarkDef[]} defs
 * @param {(x: number, z: number) => number | null} [floorAt] the top of a slab laid over the ground, if there is one
 * @returns {Landmark[]}
 */
export function placeLandmarks(ground, defs, floorAt = () => null) {
  return defs.map((d) => {
    let { x, z } = d;
    let yaw = typeof d.yaw === 'number' ? d.yaw : 0;
    let rise = 0;
    let y = typeof d.y === 'number' ? d.y : d.y === 'water' ? WATER_LEVEL : 0;
    const pad = d.pad && ground.aprons.find((a) => a.id === d.pad);
    if (pad) {
      x = pad.cx + pad.ux * d.x + pad.vx * d.z;
      z = pad.cz + pad.uz * d.x + pad.vz * d.z;
      y = padHeight(pad, x, z);
      if (d.yaw === undefined) {
        yaw = Math.atan2(-pad.vx, -pad.vz);
        if (pad.level === undefined) rise = lotFrame(pad).rise;
      }
    }
    if (d.road) {
      const road = ground.roads.byId.get(d.road);
      const { s } = road.path.nearest(x, z);
      const q = road.path.sample(s);
      x = q.x;
      z = q.z;
      if (d.yaw === 'road') yaw = Math.atan2(q.tx, q.tz);
      if (d.y === 'road') y = road.heightAt(s);
    }
    if (d.y === 'ground') y = floorAt(x, z) ?? ground.at(x, z).h;
    return { model: d.model, x, y, z, yaw, clear: d.clear, rise, ...(d.wide && { wide: d.wide }) };
  });
}

/** What of a model is solid or shines, stretched as the landmark is. @param {{ wide?: number }} l @param {import('./lots.js').ModelData} model @returns {import('./lots.js').ModelData} */
export function stretched(l, model) {
  const k = l.wide;
  if (!k) return model;
  return { ...model, colliders: model.colliders.map((c) => ({ ...c, x: c.x * k })), lights: (model.lights || []).map((c) => ({ ...c, x: c.x * k })) };
}

/**
 * True where a landmark keeps the trees away. @param {Landmark[]} list
 * @param {number} x @param {number} z @param {number} margin
 */
export function nearLandmark(list, x, z, margin) {
  return list.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < Math.max(0, l.clear + margin) ** 2);
}
