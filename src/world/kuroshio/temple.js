// @ts-check
/**
 * Placement descriptor for the RYUMON temple inside its keep disc (pure):
 * world position, facing yaw toward the nearest street, colliders, lamp glows and burner smoke anchor.
 */

export const TEMPLE_RADIUS = 18;
export const TEMPLE_WALL_R = 15.0;
export const TEMPLE_MOON_R = 1.45;
export const TEMPLE_HALL = { w: 13, d: 9, zOff: -1.1 };

/**
 * @typedef {{
 *   x: number, y: number, z: number, yaw: number, radius: number,
 *   burnerAt: [number, number, number],
 *   circles: import('../scatter.js').Circle[],
 *   boxes: import('../scatter.js').Box[],
 *   lights: import('../scatter.js').BakeLight[],
 *   glows: { x: number, y: number, z: number, size: number, color: number[], far: number }[],
 * }} TempleData
 */

/**
 * @param {number} x @param {number} z @param {number} yaw
 * @param {number} lx @param {number} lz
 * @returns {[number, number]}
 */
function toWorld(x, z, yaw, lx, lz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

/**
 * @param {import('../ground.js').Ground} ground
 * @param {import('./quarter.js').QuarterDef} quarter
 * @returns {TempleData | null}
 */
export function placeTemple(ground, quarter) {
  if (!quarter.keep?.length) return null;
  const [kx, kz, kr] = quarter.keep[0];
  let bestD = Infinity;
  let yaw = 0;
  for (const road of ground.roads.roads) {
    const cls = road.def.cls || 'street';
    if (road.surface !== 'asphalt' || (cls !== 'street' && cls !== 'arterial')) continue;
    const h = road.path.nearest(kx, kz);
    const d = Math.hypot(h.x - kx, h.z - kz);
    if (d < bestD) {
      bestD = d;
      yaw = Math.atan2(h.x - kx, h.z - kz);
    }
  }
  const y = Math.max(
    ground.hf.at(kx, kz),
    ground.hf.at(kx + 8, kz),
    ground.hf.at(kx - 8, kz),
    ground.hf.at(kx, kz + 8),
    ground.hf.at(kx, kz - 8),
  );
  const radius = Math.min(TEMPLE_RADIUS, kr);

  /** @type {import('../scatter.js').Circle[]} */
  const circles = [];
  /** @type {import('../scatter.js').Box[]} */
  const boxes = [];
  /** @type {import('../scatter.js').BakeLight[]} */
  const lights = [];
  /** @type {{ x: number, y: number, z: number, size: number, color: number[], far: number }[]} */
  const glows = [];

  const [hx, hz] = toWorld(kx, kz, yaw, 0, TEMPLE_HALL.zOff);
  boxes.push({ x: hx, z: hz, hx: 6.0, hz: 4.0, yaw, y0: y - 1.0, y1: y + 7.4 });

  boxes.push({ x: hx, z: hz, hx: 8.4, hz: 6.1, yaw, y0: y - 1.0, y1: y + 1.0 });

  const [sx, sz] = toWorld(kx, kz, yaw, 0, 5.2);
  boxes.push({ x: sx, z: sz, hx: 2.3, hz: 1.5, yaw, y0: y - 0.5, y1: y + 1.0 });

  for (const cz of [TEMPLE_HALL.zOff + 4.2, TEMPLE_HALL.zOff - 4.2]) {
    for (const cx of [-6.15, -2.05, 2.05, 6.15]) {
      const [wx, wz] = toWorld(kx, kz, yaw, cx, cz);
      circles.push({ x: wx, z: wz, r: 0.34, y0: y + 0.8, y1: y + 5.2 });
    }
  }

  const [bx, bz] = toWorld(kx, kz, yaw, 0, 9.6);
  circles.push({ x: bx, z: bz, r: 0.92, y0: y - 0.3, y1: y + 1.55 });
  lights.push({ x: bx, y: y + 1.55, z: bz, c: [1.1, 0.55, 0.25], range: 5.5, spot: 0 });

  for (const lx of [-3.1, 3.1]) {
    const [wx, wz] = toWorld(kx, kz, yaw, lx, 10.2);
    circles.push({ x: wx, z: wz, r: 0.76, y0: y - 0.3, y1: y + 2.3 });
  }

  const moonHalfAng = Math.asin((TEMPLE_MOON_R + 0.15) / TEMPLE_WALL_R);
  const segs = 44;
  for (let i = 0; i < segs; i++) {
    const ang = -Math.PI + ((i + 0.5) / segs) * Math.PI * 2;
    if (Math.abs(ang) < moonHalfAng) continue;
    const lx = Math.sin(ang) * TEMPLE_WALL_R;
    const lz = Math.cos(ang) * TEMPLE_WALL_R;
    const [wx, wz] = toWorld(kx, kz, yaw, lx, lz);
    circles.push({ x: wx, z: wz, r: 0.65, y0: y - 0.8, y1: y + 1.9 });
  }

  for (const lx of [-2.05, 2.05]) {
    const [wx, wz] = toWorld(kx, kz, yaw, lx, TEMPLE_WALL_R);
    circles.push({ x: wx, z: wz, r: 0.55, y0: y - 0.8, y1: y + 3.7 });
  }

  for (const lz of [TEMPLE_HALL.zOff + 4.2, TEMPLE_HALL.zOff - 4.2]) {
    for (const lx of [-4.1, 0, 4.1]) {
      const [wx, wz] = toWorld(kx, kz, yaw, lx, lz);
      glows.push({ x: wx, y: y + 3.82, z: wz, size: 1.0, color: [1.0, 0.34, 0.14], far: 220 });
      if (lz > TEMPLE_HALL.zOff || lx === 0) {
        lights.push({ x: wx, y: y + 3.7, z: wz, c: [1.5, 0.48, 0.18], range: 7.5, spot: 0 });
      }
    }
  }

  const [mx, mz] = toWorld(kx, kz, yaw, 0, TEMPLE_WALL_R);
  lights.push({ x: mx, y: y + 3.4, z: mz, c: [1.35, 1.05, 0.55], range: 8.5, spot: 0 });

  return {
    x: kx, y, z: kz, yaw, radius,
    burnerAt: [bx, y + 1.48, bz],
    circles, boxes, lights, glows,
  };
}
