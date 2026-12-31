// The big buildings one steers by, one or two a region: which, where they would like to stand, and the free ground they find there. Pure.
// Their meshes are in ../build-wonders.js, on the islands' kit.
import { QUARTERS } from './design.mjs';
import { addLocalBox, addLocalCircle, addLocalGlow, addLocalLight, isleToWorld, makeClearChecker } from './isles.js';

/** @typedef {import('./isles.js').IsleEntry} IsleEntry */

/**
 * `hx`, `hz`: half its ground, m. `tol`: how uneven that ground may be, a foundation evens it out. `reach`: how far from the wish it may end up.
 * @type {{ id: string, name: string, jp: string, at: [number, number], hx: number, hz: number, h: number, tol: number, reach: number, style: import('./isles.js').IsleSign['style'] }[]}
 */
export const WONDERS = [
  { id: 'minato-tower', name: 'MINATO TOWER', jp: '湊タワー', at: [-2480, 1980], hx: 20, hz: 20, h: 158, tol: 3, reach: 420, style: 'port' },
  { id: 'red-wheel', name: 'AKANE DEPARTMENT STORE', jp: '茜百貨店', at: [-2150, 2060], hx: 21, hz: 15, h: 88, tol: 3, reach: 420, style: 'park' },
  { id: 'minato-dome', name: 'MINATO DOME', jp: '湊ドーム', at: [-1250, 1700], hx: 56, hz: 56, h: 44, tol: 7, reach: 560, style: 'park' },
  { id: 'aquarium', name: 'GYOKO AQUARIUM', jp: '漁港水族館', at: [2080, -900], hx: 34, hz: 22, h: 24, tol: 5, reach: 420, style: 'harbor' },
  { id: 'cedar-lookout', name: 'SUGI LOOKOUT', jp: '杉展望台', at: [420, -980], hx: 11, hz: 11, h: 52, tol: 4, reach: 420, style: 'shrine' },
  { id: 'hoshi-crown', name: 'HOSHI CROWN', jp: '星島クラウン', at: [3100, 1500], hx: 44, hz: 16, h: 128, tol: 5, reach: 520, style: 'park' },
  { id: 'observatory', name: 'CHAYA OBSERVATORY', jp: '茶屋天文台', at: [700, 60], hx: 21, hz: 15, h: 22, tol: 5, reach: 520, style: 'park' },
];

/** @param {number} x @param {number} z @param {[number, number][]} poly */
function within(x, z, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [[ax, az], [bx, bz]] = [poly[i], poly[j]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

/**
 * Stands them on the nearest free ground to their wish, square to the street, and takes away the houses there.
 * @param {any} ground @param {import('../buildings.js').Building[]} buildings
 * @param {{ circles: any[], boxes: any[], solidBoxes: any[], lights: any[] }} into @returns {IsleEntry[]}
 */
export function placeWonders(ground, buildings, into) {
  /** @type {IsleEntry[]} */
  const out = [];
  for (const def of WONDERS) {
    const { hx, hz } = def;
    /** The street it faces. @type {{ d: number, yaw: number }} */
    const best = { d: Infinity, yaw: 0 };
    for (const r of ground.roads.roads) {
      if (r.def.cls === 'ramp' || r.def.cls === 'expressway') continue;
      const h = r.path.nearest(def.at[0], def.at[1]);
      const d = Math.hypot(h.x - def.at[0], h.z - def.at[1]);
      if (d < best.d) {
        const q = r.path.sample(h.s);
        [best.d, best.yaw] = [d, Math.atan2(q.tx, q.tz)];
      }
    }
    const [s, c] = [Math.sin(best.yaw), Math.cos(best.yaw)];
    const frame = { x: def.at[0], z: def.at[1], y: 0, yaw: best.yaw, ux: s, uz: c, vx: c, vz: -s };
    /** @type {{ lx: number, lz: number, y: number, low: number } | null} */
    let spot = null;
    const { isRectClear } = makeClearChecker(ground, frame);
    const steps = [];
    for (let lx = -def.reach; lx <= def.reach; lx += 12) for (let lz = -def.reach; lz <= def.reach; lz += 12) if (Math.hypot(lx, lz) <= def.reach) steps.push([lx, lz]);
    steps.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
    for (const [lx, lz] of steps) {
      let [low, high, dry] = [Infinity, -Infinity, true];
      for (let i = -2; i <= 2 && dry; i++) {
        for (let j = -2; j <= 2 && dry; j++) {
          const [x, z] = isleToWorld(frame, lx + (i * hx) / 2, lz + (j * hz) / 2);
          const h = ground.hf.at(x, z);
          low = Math.min(low, h);
          high = Math.max(high, h);
          dry = h > 2 && !ground.waters?.covers(x, z) && !QUARTERS.some((q) => within(x, z, /** @type {any} */ (q.polygon)));
        }
      }
      if (!dry || high - low > def.tol) continue;
      const [wx, wz] = isleToWorld(frame, lx, lz);
      if (into.solidBoxes.some((b) => Math.hypot(b.x - wx, b.z - wz) < Math.hypot(hx, hz) + Math.hypot(b.hx, b.hz))) continue;
      if (out.some((e) => Math.hypot(e.x - wx, e.z - wz) < 160)) continue;
      if (!isRectClear(lx, lz, hx + 2, hz + 2, 0, 3)) continue;
      spot = { lx, lz, y: high + 0.12, low };
      break;
    }
    if (!spot) continue;
    const [x, z] = isleToWorld(frame, spot.lx, spot.lz);
    for (let i = buildings.length - 1; i >= 0; i--) {
      const b = buildings[i];
      const dx = b.x - x;
      const dz = b.z - z;
      const r = Math.hypot(b.w, b.d) / 2;
      if (Math.abs(dx * c - dz * s) < hx + 3 + r && Math.abs(dx * s + dz * c) < hz + 3 + r) buildings.splice(i, 1);
    }
    /** @type {IsleEntry} */
    const e = /** @type {any} */ ({
      ...frame, id: def.id, name: def.name, jp: def.jp, group: 'west', kind: 'rest', waterMode: 'ocean', x, z, y: spot.y, halfLong: hz + 6, halfWide: hx + 6, landArea: 4 * hx * hz,
      shore: [], shoreLength: 1, seawallLength: 1, seawall: [], buildings: [], lamps: [], trees: [], boats: [], glows: [], lights: [], circles: [], boxes: [],
      pads: [{ lx: 0, lz: 0, w: hx * 2, d: hz * 2, yaw: 0, y: 0, kind: 'concrete' }],
      sign: { lx: hx - 1, lz: 0, y: 0, yaw: Math.PI / 2, title: def.name, jp: def.jp, style: def.style },
      props: { taken: [[0, 0, hx + 1, hz + 1]], hx, hz, h: def.h, foot: spot.y - spot.low + 0.6 },
    });
    // What stands on the foundation is solid as a whole; the dome and the tower are round.
    if (def.id === 'minato-dome') addLocalCircle(e, 0, 0, 52, e.y - e.props.foot, e.y + 30);
    else addLocalBox(e, 0, 0, hx - 1.5, hz - 1.5, 0, e.y - e.props.foot, e.y + (def.id === 'minato-tower' ? 24 : def.h * 0.6));
    // The foundation's edge as it is drawn, but only where it is a step: a box counts up to 0.3 m over its top.
    addLocalBox(e, 0, 0, hx, hz, 0, e.y - e.props.foot, e.y - 0.6);
    for (const k of [-1, 1]) {
      addLocalLight(e, k * (hx + 1), e.y + 5, hz * 0.5, [2.2, 1.9, 1.4], 26);
      addLocalLight(e, k * (hx + 1), e.y + 5, -hz * 0.5, [2.2, 1.9, 1.4], 26);
    }
    if (def.h > 60) addLocalGlow(e, 0, def.h + 1, 0, 0xff2a18, 2);
    into.circles.push(...e.circles);
    into.boxes.push(...e.boxes);
    into.solidBoxes.push(...e.boxes);
    into.lights.push(...e.lights);
    out.push(e);
  }
  return out;
}
