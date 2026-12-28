/**
 * Blue GPS ribbon laid 4 cm over the road surface for the next 260 m along the active route.
 * One fixed-size mesh, depth tested with `polygonOffset`; vertices are rewritten only when
 * the route changes or the car moves at least 2 m. Running chevron arrows and near/far fades
 * update every frame via uniforms only, with zero per-frame allocations.
 */

import * as THREE from 'three';

/** Forward reach of the ribbon in meters. */
export const RIBBON_LEN = 260;
/** Meters the car must travel before vertex buffers are rewritten. */
export const REWRITE_DIST = 2.0;
/** Distance ahead of the car where the ribbon begins to appear (m). */
export const NEAR_FADE = 8.0;
/** Height of the ribbon above `road.heightAt(s, d)` (m). */
export const RIBBON_LIFT = 0.04;

const HALF_W = 1.45;
const STEP = 2.5;
const EXTRA = 4.0;
const MAX_PTS = 160;
const MAX_VERTS = MAX_PTS * 2;
const MAX_INDICES = (MAX_PTS - 1) * 6;
const TURN_MAX_GAP = 32;
const TURN_STUB = 4;

const VERT = /* glsl */ `
attribute float aRouteS;
varying vec2 vUv;
varying float vRouteS;
varying float vFogDepth;

void main() {
  vUv = uv;
  vRouteS = aRouteS;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uAlong;
uniform float uLen;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying vec2 vUv;
varying float vRouteS;
varying float vFogDepth;

void main() {
  float d = vRouteS - uAlong;
  float nearFade = smoothstep(${NEAR_FADE.toFixed(1)}, ${(NEAR_FADE + 10).toFixed(1)}, d);
  float farFade = 1.0 - smoothstep(${(RIBBON_LEN - 75).toFixed(1)}, ${RIBBON_LEN.toFixed(1)}, d);
  float endFade = 1.0 - smoothstep(uLen - 6.0, uLen + 0.5, vRouteS);
  float distFade = nearFade * farFade * endFade;
  if (distFade <= 0.005) discard;

  float u = vUv.x;
  float edgeDist = abs(u - 0.5) * 2.0;
  float bodyMask = 1.0 - smoothstep(0.92, 1.0, edgeDist);
  float outerDark = smoothstep(0.84, 0.94, edgeDist) * (1.0 - smoothstep(0.96, 1.0, edgeDist));
  float rail = smoothstep(0.70, 0.80, edgeDist) * (1.0 - smoothstep(0.84, 0.92, edgeDist));
  float innerShade = 1.0 - smoothstep(0.0, 0.78, edgeDist);

  float sweep = (1.0 - edgeDist) * 0.42;
  float cell = fract((vRouteS * 0.1111111) - sweep - uTime * 1.65);
  float chevBody = smoothstep(0.46, 0.62, cell) * (1.0 - smoothstep(0.84, 0.92, cell)) * (1.0 - smoothstep(0.72, 0.86, edgeDist));
  float chevRim = smoothstep(0.76, 0.83, cell) * (1.0 - smoothstep(0.86, 0.92, cell)) * (1.0 - smoothstep(0.72, 0.84, edgeDist));
  float chevTail = smoothstep(0.22, 0.52, cell) * (1.0 - smoothstep(0.52, 0.68, cell)) * (1.0 - smoothstep(0.68, 0.86, edgeDist));
  float pulse = 0.85 + 0.15 * sin(uTime * 3.0 - vRouteS * 0.08);

  vec3 bedCol = mix(vec3(0.02, 0.28, 0.78), vec3(0.04, 0.56, 0.96), innerShade);
  vec3 col = bedCol;
  col = mix(col, vec3(0.01, 0.06, 0.16), outerDark * 0.85);
  col = mix(col, vec3(0.26, 0.92, 1.0) * pulse, rail);
  col += vec3(0.06, 0.42, 0.62) * chevTail * 0.55;
  col = mix(col, vec3(0.16, 0.88, 1.0), chevBody * 0.92);
  col = mix(col, vec3(0.92, 0.99, 1.0), chevRim * 0.95);

  float alpha = bodyMask * (0.28 + 0.14 * innerShade + 0.48 * rail + 0.42 * chevBody + 0.26 * chevRim + 0.16 * outerDark) * distFade;
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth) * 0.45;
  col = mix(col, fogColor, fogFactor);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

const _q = { x: 0, z: 0, tx: 0, tz: 1 };
const _pa = { x: 0, y: 0, z: 0, tx: 0, tz: 1, lx: 1, lz: 0 };
const _pb = { x: 0, y: 0, z: 0, tx: 0, tz: 1, lx: 1, lz: 0 };

/**
 * Samples lane center, forward tangent, left normal and exact height at arc length `s`.
 * Uses `road.heightAt(ps, d)` for left/right edge heights directly when writing vertices.
 * @param {any} lane
 * @param {number} s
 * @param {number} side
 * @param {{ x: number, y: number, z: number, tx: number, tz: number, lx: number, lz: number }} out
 */
function sampleSegPoint(lane, s, side, out) {
  const road = lane.road;
  const p = road.path;
  const dir = lane.dir ?? 1;
  const ps = dir > 0 ? s : p.length - s;
  const at = lane.closed ? p.wrapS(ps) : Math.max(0, Math.min(p.length, ps));
  p.sample(at, _q);
  const tx = dir * _q.tx;
  const tz = dir * _q.tz;
  const lx = tz;
  const lz = -tx;
  const off = road.widen && road.widen.length ? (lane.offset * road.hwAt(at)) / road.hw : (lane.offset || 0);
  const totalOff = off + side;
  out.x = _q.x + lx * totalOff;
  out.z = _q.z + lz * totalOff;
  out.tx = tx;
  out.tz = tz;
  out.lx = lx;
  out.lz = lz;
  out.y = road.heightAt(at, dir * totalOff) + RIBBON_LIFT;
  return out;
}

/** How long the ribbon takes to go over to the lane beside it (m). */
const LANE_CHANGE = 26;

/**
 * How far beside its lane segment `i` begins, when the route came over from another lane of the same road there; 0 otherwise.
 * @param {any[]} segs @param {number} i
 */
export function laneShift(segs, i) {
  let shift = 0;
  for (let j = i; j > 0; j--) {
    const [a, b] = [segs[j - 1], segs[j]];
    if (a.lane === b.lane || a.lane.road !== b.lane.road || a.lane.dir !== b.lane.dir || segs[i].startDist - b.startDist > 0.5) break;
    shift += a.lane.offset - b.lane.offset;
  }
  return shift;
}

/**
 * Returns whether the car moved enough to rewrite the ribbon's vertex buffer.
 * @param {boolean} routeChanged
 * @param {number} x @param {number} y @param {number} z
 * @param {number} lastX @param {number} lastY @param {number} lastZ
 */
export function needsRibbonRewrite(routeChanged, x, y, z, lastX, lastY, lastZ) {
  if (routeChanged) return true;
  if (Math.hypot(x - lastX, z - lastZ) >= REWRITE_DIST) return true;
  return Math.abs(y - lastY) >= 1.5;
}

export class WayRibbon {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.pos = new Float32Array(MAX_VERTS * 3);
    this.uv = new Float32Array(MAX_VERTS * 2);
    this.routeS = new Float32Array(MAX_VERTS);
    const index = new Uint16Array(MAX_INDICES);
    for (let i = 0; i < MAX_PTS - 1; i++) {
      const v = i * 2;
      const o = i * 6;
      index[o] = v;
      index[o + 1] = v + 1;
      index[o + 2] = v + 2;
      index[o + 3] = v + 1;
      index[o + 4] = v + 3;
      index[o + 5] = v + 2;
    }

    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage);
    this.sAttr = new THREE.BufferAttribute(this.routeS, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('uv', this.uvAttr);
    this.geo.setAttribute('aRouteS', this.sAttr);
    this.geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.geo.setDrawRange(0, 0);

    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uAlong: { value: 0 },
          uLen: { value: 0 },
        },
      ]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      fog: true,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'way-ribbon';
    this.mesh.visible = false;
    parent.add(this.mesh);

    /** @type {any} */
    this.lastRoute = null;
    this.lastX = NaN;
    this.lastY = NaN;
    this.lastZ = NaN;
    this.count = 0;
    this.rewrites = 0;
  }

  /**
   * Appends one ribbon cross-section `(left, right)` at distance `rs` along the route.
   * @param {number} idx
   * @param {number} lx @param {number} ly @param {number} lz
   * @param {number} rx @param {number} ry @param {number} rz
   * @param {number} rs
   */
  _writePair(idx, lx, ly, lz, rx, ry, rz, rs) {
    const v = idx * 2;
    const po = v * 3;
    this.pos[po] = lx;
    this.pos[po + 1] = ly;
    this.pos[po + 2] = lz;
    this.pos[po + 3] = rx;
    this.pos[po + 4] = ry;
    this.pos[po + 5] = rz;

    const uo = v * 2;
    this.uv[uo] = 0;
    this.uv[uo + 1] = rs;
    this.uv[uo + 2] = 1;
    this.uv[uo + 3] = rs;

    this.routeS[v] = rs;
    this.routeS[v + 1] = rs;
  }

  /**
   * Rewrites vertex buffers for `[fromAlong, toAlong]` directly from `route.segs` using
   * `road.heightAt(ps, d) + RIBBON_LIFT` on both edges.
   * @param {any} route
   * @param {number} along
   * @param {number} fallbackY
   */
  _rebuild(route, along, fallbackY) {
    const fromAlong = Math.max(0, along);
    const toAlong = Math.min(route.length, along + RIBBON_LEN + EXTRA);
    let count = 0;
    let lastCx = NaN;
    let lastCz = NaN;

    const segs = route.segs;
    if (segs && segs.length && segs[0].lane?.road?.path) {
      let startIdx = 0;
      for (let i = 0; i < segs.length; i++) {
        const nextStart = i + 1 < segs.length ? segs[i + 1].startDist : segs[i].endDist;
        if (nextStart >= fromAlong) {
          startIdx = i;
          break;
        }
      }
      for (let i = startIdx; i < segs.length && count < MAX_PTS; i++) {
        const seg = segs[i];
        if (seg.startDist > toAlong) break;
        const lane = seg.lane;
        const span = lane.closed && seg.toS < seg.fromS
          ? (lane.length - seg.fromS) + seg.toS
          : seg.toS - seg.fromS;
        if (span > 0.05 && seg.endDist >= fromAlong) {
          const distSpan = Math.max(0.05, seg.endDist - seg.startDist);
          const uStart = Math.max(0, Math.min(1, (fromAlong - seg.startDist) / distSpan));
          const uEnd = Math.max(0, Math.min(1, (toAlong - seg.startDist) / distSpan));
          if (uEnd > uStart) {
            const s0 = uStart * span;
            const s1 = uEnd * span;
            const segDist = s1 - s0;
            const steps = Math.max(1, Math.min(MAX_PTS - count - 1, Math.ceil(segDist / STEP)));
            const shift = laneShift(segs, i);
            const over = Math.min(LANE_CHANGE, distSpan);
            for (let k = 0; k <= steps && count < MAX_PTS; k++) {
              const u = k / steps;
              const localS = s0 + (s1 - s0) * u;
              const laneS = lane.closed ? (seg.fromS + localS) % lane.length : seg.fromS + localS;
              const rs = seg.startDist + (localS / span) * distSpan;
              const c = shift ? Math.min(1, (rs - seg.startDist) / over) : 1;
              const beside = shift * (1 - c * c * (3 - 2 * c));
              sampleSegPoint(lane, laneS, beside + HALF_W, _pa);
              sampleSegPoint(lane, laneS, beside - HALF_W, _pb);
              const cx = (_pa.x + _pb.x) * 0.5;
              const cz = (_pa.z + _pb.z) * 0.5;
              if (count > 0 && Math.hypot(cx - lastCx, cz - lastCz) < 0.25) continue;
              lastCx = cx;
              lastCz = cz;
              this._writePair(count++, _pa.x, _pa.y, _pa.z, _pb.x, _pb.y, _pb.z, rs);
            }
          }
        }

        const next = segs[i + 1];
        if (!next || next.startDist > toAlong || count >= MAX_PTS - 1) continue;
        if (next.lane === lane || (next.lane.road === lane.road && next.lane.dir === lane.dir)) continue;
        sampleSegPoint(lane, seg.toS, 0, _pa);
        sampleSegPoint(next.lane, next.fromS, 0, _pb);
        const gap = Math.hypot(_pb.x - _pa.x, _pb.z - _pa.z);
        if (gap < 0.6 || gap > TURN_MAX_GAP) continue;
        const handle = Math.min(TURN_STUB + gap * 0.3, gap * 0.45);
        const c1x = _pa.x + _pa.tx * handle;
        const c1z = _pa.z + _pa.tz * handle;
        const c2x = _pb.x - _pb.tx * handle;
        const c2z = _pb.z - _pb.tz * handle;
        const steps = Math.max(2, Math.min(MAX_PTS - count - 1, Math.ceil(gap / STEP)));
        const rs0 = seg.endDist;
        const rs1 = next.startDist > rs0 ? next.startDist : rs0 + gap;
        for (let k = 1; k < steps && count < MAX_PTS; k++) {
          const t = k / steps;
          const rs = rs0 + (rs1 - rs0) * t;
          if (rs < fromAlong || rs > toAlong) continue;
          const t1 = 1 - t;
          const w0 = t1 * t1 * t1;
          const w1 = 3 * t1 * t1 * t;
          const w2 = 3 * t1 * t * t;
          const w3 = t * t * t;
          const cx = w0 * _pa.x + w1 * c1x + w2 * c2x + w3 * _pb.x;
          const cz = w0 * _pa.z + w1 * c1z + w2 * c2z + w3 * _pb.z;
          const cy = _pa.y + (_pb.y - _pa.y) * t;
          const d0 = 3 * t1 * t1;
          const d1 = 6 * t1 * t;
          const d2 = 3 * t * t;
          let tx = d0 * (c1x - _pa.x) + d1 * (c2x - c1x) + d2 * (_pb.x - c2x);
          let tz = d0 * (c1z - _pa.z) + d1 * (c2z - c1z) + d2 * (_pb.z - c2z);
          const tl = Math.hypot(tx, tz) || 1;
          tx /= tl;
          tz /= tl;
          const lx = tz * HALF_W;
          const lz = -tx * HALF_W;
          if (count > 0 && Math.hypot(cx - lastCx, cz - lastCz) < 0.25) continue;
          lastCx = cx;
          lastCz = cz;
          this._writePair(count++, cx + lx, cy, cz + lz, cx - lx, cy, cz - lz, rs0 + (rs1 - rs0) * t);
        }
      }
    } else if (route.points && route.points.length >= 2) {
      const pts = route.points;
      let cum = 0;
      for (let i = 0; i < pts.length - 1 && count < MAX_PTS; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.05) continue;
        const nextCum = cum + segLen;
        if (nextCum >= fromAlong && cum <= toAlong) {
          const tx = dx / segLen;
          const tz = dz / segLen;
          const lx = tz * HALF_W;
          const lz = -tx * HALF_W;
          const a = Math.max(cum, fromAlong);
          const b = Math.min(nextCum, toAlong);
          const steps = Math.max(1, Math.min(MAX_PTS - count - 1, Math.ceil((b - a) / STEP)));
          for (let k = 0; k <= steps && count < MAX_PTS; k++) {
            const rs = a + ((b - a) * k) / steps;
            const u = (rs - cum) / segLen;
            const cx = p0[0] + dx * u;
            const cz = p0[1] + dz * u;
            if (count > 0 && Math.hypot(cx - lastCx, cz - lastCz) < 0.25) continue;
            lastCx = cx;
            lastCz = cz;
            const y = fallbackY + RIBBON_LIFT;
            this._writePair(count++, cx + lx, y, cz + lz, cx - lx, y, cz - lz, rs);
          }
        }
        cum = nextCum;
      }
    }

    this.count = count;
    this.geo.setDrawRange(0, count >= 2 ? (count - 1) * 6 : 0);
    if (count >= 2) {
      this.posAttr.needsUpdate = true;
      this.uvAttr.needsUpdate = true;
      this.sAttr.needsUpdate = true;
    }
    this.rewrites++;
  }

  /**
   * Updates the ribbon for the current frame. Pass `null` to hide (no goal, map, pause, shot,
   * race or time attack).
   * @param {{ route: any, along?: number } | null} info
   * @param {{ x: number, y: number, z: number } | null} car
   * @param {number} time seconds
   */
  update(info, car, time) {
    const route = info?.route ?? null;
    if (!route || !car || !route.points || route.points.length < 2) {
      this.mesh.visible = false;
      this.lastRoute = null;
      return;
    }

    const along = info?.along ?? 0;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uAlong.value = along;
    this.mat.uniforms.uLen.value = route.length ?? 0;

    if (needsRibbonRewrite(route !== this.lastRoute, car.x, car.y, car.z, this.lastX, this.lastY, this.lastZ)) {
      this.lastRoute = route;
      this.lastX = car.x;
      this.lastY = car.y;
      this.lastZ = car.z;
      this._rebuild(route, along, car.y);
    }

    this.mesh.visible = this.count >= 2;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}
