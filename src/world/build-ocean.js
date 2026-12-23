/**
 * Builds the single-draw-call ocean mesh and distant coast outline strips from `ocean.js`,
 * sharing the sky dome's horizon rule (`sky.js`) and the shared PSX uniforms (`psx.js`).
 */

import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { psxUniforms } from '../render/psx.js';
import { PSX_LINES } from '../render/resolution.js';
import { SKY_HORIZON_GLSL } from '../render/sky.js';
import { COAST, ISLANDS, inland } from './island.js';
import { WATER_LEVEL, WORLD_HALF, ZONES } from './layout.js';
import {
  BAND_COLORS,
  BAND_DITHER_WIDTH,
  DEPTH_BANDS,
  DEPTH_OUTSIDE,
  DEPTH_TEX_SIZE,
  FACET_RANGE,
  FACET_SLOPE,
  FACET_STEPS,
  FOAM_AMP,
  FOAM_BASE,
  FOAM_COLOR,
  FOAM_LINE2_ALPHA,
  FOAM_LINE2_OFFSET,
  FOAM_LINE2_WIDTH,
  FOAM_MIN_DEPTH,
  FOAM_NOISE_CUT,
  FOAM_NOISE_SIZE,
  FOAM_NOISE_TILE,
  FOAM_PERIOD,
  GLINT_CELL,
  GLINT_COLOR,
  GLINT_CUT,
  GLINT_DEG,
  GLINT_HZ,
  GLINT_MAX,
  GLINT_MIN,
  LAKE_INLAND,
  OCEAN_GRID,
  OUTLINE_FADE_IN_END,
  OUTLINE_FADE_IN_START,
  OUTLINE_GONE,
  OUTLINE_HALF_MIX,
  OUTLINE_INLAND,
  OUTLINE_MIN_HEIGHT,
  OUTLINE_STEP,
  RAIN_BAND_DIM,
  RAIN_RIPPLE_CELL,
  RAIN_RIPPLE_HZ,
  RAIN_RIPPLE_MAX,
  SMEAR_ALPHA,
  SMEAR_LENGTH,
  SMEAR_RANGE,
  SMEAR_WIDTH,
  SWELL,
  SWELL_DEPTH_MAX,
  SWELL_DEPTH_MIN,
  SWELL_FLAT_START,
  SWELL_SHALLOW,
  SWELL_STORM_ADD,
  TIME_WRAP,
  oceanGrid,
  seaFog,
  swellDir,
} from './ocean.js';

const SMEAR_CELL = 32;
const SMEAR_REACH = 20;
const SMEAR_SLOTS = 8;
const SMEAR_ROW = 512;
const BRIDGE_SAMPLE_STEP = 20;
const OUTLINE_MIX_START = 2 * OUTLINE_HALF_MIX - OUTLINE_GONE;

/** @param {number} hex */
function srgbColor(hex) {
  return new THREE.Color().setHex(hex, THREE.SRGBColorSpace);
}

function swellGlsl() {
  const lines = SWELL.map((w) => {
    const [dx, dz] = swellDir(w.yaw);
    const k = (2 * Math.PI) / w.length;
    const omega = k * w.speed;
    return `  s += ${w.amp.toFixed(4)} * sin(${k.toFixed(8)} * (xz.x * ${dx.toFixed(8)} + xz.y * ${dz.toFixed(8)}) - ${omega.toFixed(8)} * t);`;
  });
  return /* glsl */ `
float swellHeight(vec2 xz, float t, float depth, float storm) {
  float s = 0.0;
${lines.join('\n')}
  float depthScale = mix(${SWELL_SHALLOW.toFixed(4)}, 1.0, smoothstep(${SWELL_DEPTH_MIN.toFixed(2)}, ${SWELL_DEPTH_MAX.toFixed(2)}, depth));
  float stormScale = 1.0 + ${SWELL_STORM_ADD.toFixed(4)} * clamp(storm, 0.0, 1.0);
  return s * depthScale * stormScale;
}
`;
}

const SAMPLE_DEPTH_GLSL = /* glsl */ `
vec2 sampleDepth(vec2 xz) {
  vec2 uv = (xz + uMapHalf) / (uMapHalf * 2.0);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec2(${DEPTH_OUTSIDE.toFixed(1)}, -500.0);
  return texture2D(uDepth, uv).rg;
}
`;

const OCEAN_VERT = /* glsl */ `
uniform sampler2D uDepth;
uniform float uMapHalf;
uniform float uWaterLevel;
uniform float uTime;
uniform float uStorm;
uniform vec2 uSnap;
uniform float uSnapOn;
varying vec3 vWorldPos;

${SAMPLE_DEPTH_GLSL}
${swellGlsl()}

void main() {
  vec4 worldBase = modelMatrix * vec4(position, 1.0);
  vec2 di = sampleDepth(worldBase.xz);
  float ringDist = max(abs(position.x), abs(position.z));
  float ringMask = 1.0 - smoothstep(${SWELL_FLAT_START.toFixed(1)}, ${OCEAN_GRID.midHalf.toFixed(1)}, ringDist);
  float lakeMask = di.y > ${LAKE_INLAND.toFixed(1)} ? 0.0 : 1.0;
  float h = swellHeight(worldBase.xz, uTime, di.x, uStorm) * ringMask * lakeMask;
  worldBase.y = uWaterLevel + h;
  vWorldPos = worldBase.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldBase;
  if (uSnapOn > 0.5 && gl_Position.w > 0.0) {
    vec2 grid = uSnap * 0.5;
    vec4 p = gl_Position;
    p.xy = floor(p.xy / p.w * grid + 0.5) / grid * p.w;
    gl_Position = p;
  }
}
`;

const OCEAN_FRAG = /* glsl */ `
uniform sampler2D uDepth;
uniform sampler2D uFoamNoise;
uniform sampler2D uSmearLights;
uniform sampler2D uSmearCells;
uniform vec4 uSmearGrid;
uniform float uSmearsOn;
uniform float uMapHalf;
uniform float uTime;
uniform float uLamp;
uniform float uRain;
uniform float uSnapOn;
uniform float uLines;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uGlintCol;
uniform vec3 uBandDay0;
uniform vec3 uBandDay1;
uniform vec3 uBandDay2;
uniform vec3 uBandDay3;
uniform vec3 uBandNight0;
uniform vec3 uBandNight1;
uniform vec3 uBandNight2;
uniform vec3 uBandNight3;
uniform vec3 uFoamDay;
uniform vec3 uFoamNight;
uniform float uFogNear;
uniform float uFogFar;
uniform vec3 uHorizon;
uniform vec3 uHorizonC;
uniform vec3 uGlow;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunGlow;
uniform float uCity;
varying vec3 vWorldPos;

${SKY_HORIZON_GLSL}
${SAMPLE_DEPTH_GLSL}

float bayer4(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int idx = clamp(i.x + i.y * 4, 0, 15);
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[idx]) + 0.5) / 16.0;
}

float hash21(vec2 p, float t) {
  vec3 p3 = fract(vec3(p.x, p.y, t) * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 smearLight(vec2 p) {
  vec3 best = vec3(0.0);
  if (uSmearsOn < 0.5 || uLamp < 0.01) return best;
  vec2 scf = floor((p - uSmearGrid.xy) / uSmearGrid.z);
  int dims = int(uSmearGrid.w);
  if (scf.x < 0.0 || scf.y < 0.0 || int(scf.x) >= dims || int(scf.y) >= dims) return best;
  int cx = int(scf.x);
  int cy = int(scf.y);
  for (int t = 0; t < 2; t++) {
    vec4 ids = texelFetch(uSmearCells, ivec2(cx * 2 + t, cy), 0);
    for (int k = 0; k < 4; k++) {
      float id = ids[k];
      if (id < 0.0) return best;
      int i = int(id + 0.5);
      ivec2 la = ivec2((i % ${SMEAR_ROW}) * 2, i / ${SMEAR_ROW});
      vec4 s0 = texelFetch(uSmearLights, la, 0);
      vec4 s1 = texelFetch(uSmearLights, la + ivec2(1, 0), 0);
      vec2 lp = s0.xy;
      vec2 view = lp - cameraPosition.xz;
      float vl = length(view);
      if (vl <= 1.0) continue;
      vec2 hv = view / vl;
      vec2 toLamp = lp - p;
      float a = dot(toLamp, hv);
      float c = abs(toLamp.x * hv.y - toLamp.y * hv.x);
      if (a >= 0.0 && a <= ${SMEAR_LENGTH.toFixed(1)} && c <= ${(SMEAR_WIDTH * 0.5).toFixed(2)}) {
        best = max(best, vec3(s0.z, s0.w, s1.x));
      }
    }
  }
  return best;
}

void main() {
  vec3 rawN = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  vec2 gCoord = vWorldPos.xz / ${GLINT_CELL.toFixed(1)};
  vec2 gFw = max(abs(dFdx(gCoord)) + abs(dFdy(gCoord)), vec2(1.0e-4));
  vec2 rCoord = vWorldPos.xz / ${RAIN_RIPPLE_CELL.toFixed(1)};
  vec2 rDx = dFdx(rCoord);
  vec2 rDy = dFdy(rCoord);

  vec3 toFrag = vWorldPos - cameraPosition;
  float dist = length(toFrag);
  vec3 viewDir = toFrag / max(dist, 0.001);

  vec2 di = sampleDepth(vWorldPos.xz);
  float depth = di.x;
  float isLake = di.y > ${LAKE_INLAND.toFixed(1)} ? 1.0 : 0.0;

  float cell = max(1.0, floor(uLines / ${PSX_LINES.toFixed(1)} + 0.5));
  float b = bayer4(floor(gl_FragCoord.xy / cell));

  vec3 col0 = mix(uBandDay0, uBandNight0, uLamp);
  vec3 col1 = mix(uBandDay1, uBandNight1, uLamp);
  vec3 col2 = mix(uBandDay2, uBandNight2, uLamp);
  vec3 col3 = mix(uBandDay3, uBandNight3, uLamp);

  float halfW = ${(BAND_DITHER_WIDTH * 0.5).toFixed(2)};
  vec3 col = col0;
  if (uSnapOn > 0.5) {
    if (clamp((depth - (${DEPTH_BANDS[0].toFixed(2)} - halfW)) / ${BAND_DITHER_WIDTH.toFixed(2)}, 0.0, 1.0) > b) col = col1;
    if (clamp((depth - (${DEPTH_BANDS[1].toFixed(2)} - halfW)) / ${BAND_DITHER_WIDTH.toFixed(2)}, 0.0, 1.0) > b) col = col2;
    if (clamp((depth - (${DEPTH_BANDS[2].toFixed(2)} - halfW)) / ${BAND_DITHER_WIDTH.toFixed(2)}, 0.0, 1.0) > b) col = col3;
  } else {
    col = mix(col, col1, smoothstep(${(DEPTH_BANDS[0] * 0.35).toFixed(2)}, ${(DEPTH_BANDS[0] * 1.7).toFixed(2)}, depth));
    col = mix(col, col2, smoothstep(${(DEPTH_BANDS[1] * 0.35).toFixed(2)}, ${(DEPTH_BANDS[1] * 1.7).toFixed(2)}, depth));
    col = mix(col, col3, smoothstep(${(DEPTH_BANDS[2] * 0.35).toFixed(2)}, ${(DEPTH_BANDS[2] * 1.7).toFixed(2)}, depth));
  }

  float rawLen = length(rawN);
  vec3 fn = rawLen > 1.0e-6 ? (rawN / rawLen) : vec3(0.0, 1.0, 0.0);
  if (fn.y < 0.0) fn = -fn;
  float rel = clamp((dot(fn, uKeyDir) - uKeyDir.y) / ${FACET_SLOPE.toFixed(3)}, -1.0, 1.0);
  float even = (rel * 0.5 + 0.5) * ${(FACET_STEPS - 1).toFixed(1)};
  float stepIdx = uSnapOn > 0.5 ? clamp(floor((rel * 0.5 + 0.5) * ${FACET_STEPS.toFixed(1)}), 0.0, ${(FACET_STEPS - 1).toFixed(1)}) : even;
  float facet = mix(${(-FACET_RANGE).toFixed(2)}, ${FACET_RANGE.toFixed(2)}, stepIdx / ${(FACET_STEPS - 1).toFixed(1)}) * (1.0 - isLake);
  float maxKey = max(max(uKeyCol.r, uKeyCol.g), max(uKeyCol.b, 0.001));
  vec3 keyTint = mix(vec3(1.0), uKeyCol / maxKey, 0.35);
  col *= 1.0 + facet * keyTint;
  col *= mix(1.0, ${RAIN_BAND_DIM.toFixed(2)}, uRain);

  vec3 foamCol = mix(uFoamDay, uFoamNight, uLamp);
  float fDepth = ${FOAM_BASE.toFixed(2)} + ${FOAM_AMP.toFixed(2)} * sin(${((2 * Math.PI) / FOAM_PERIOD).toFixed(6)} * uTime);
  float n = texture2D(uFoamNoise, vWorldPos.xz / ${FOAM_NOISE_TILE.toFixed(1)}).r;
  float foam = 0.0;
  if (isLake < 0.5 && n > ${FOAM_NOISE_CUT.toFixed(2)}) {
    if (depth > ${FOAM_MIN_DEPTH.toFixed(2)} && depth < fDepth) {
      foam = 1.0;
    } else {
      float d2 = fDepth + ${FOAM_LINE2_OFFSET.toFixed(2)};
      if (depth >= d2 && depth < d2 + ${FOAM_LINE2_WIDTH.toFixed(2)}) {
        foam = ${FOAM_LINE2_ALPHA.toFixed(2)};
      }
    }
  }
  col = mix(col, foamCol, foam);

  vec3 smear = smearLight(vWorldPos.xz);
  if (smear.r + smear.g + smear.b > 0.001) {
    col = mix(col, smear, ${SMEAR_ALPHA.toFixed(2)} * uLamp);
  }

  float vLen = length(viewDir.xz);
  float kLen = length(uKeyDir.xz);
  if (uRain < 0.01 && uKeyDir.y > 0.0 && dist >= ${GLINT_MIN.toFixed(1)} && dist <= ${GLINT_MAX.toFixed(1)} && vLen > 1.0e-3 && kLen > 1.0e-3) {
    float cosAng = dot(viewDir.xz / vLen, uKeyDir.xz / kLen);
    if (cosAng >= ${Math.cos((GLINT_DEG * Math.PI) / 180).toFixed(6)}) {
      float gTick = floor(uTime * ${GLINT_HZ.toFixed(1)});
      vec2 gCell = floor(gCoord);
      vec2 gFrac = fract(gCoord);
      if (hash21(gCell, gTick) > ${GLINT_CUT.toFixed(3)}) {
        vec2 dSpan = min(gFw, vec2(1.0));
        vec2 dotPos = vec2(
          hash21(gCell + vec2(17.0, 3.0), gTick),
          hash21(gCell + vec2(5.0, 29.0), gTick)
        ) * max(vec2(0.0), vec2(1.0) - dSpan);
        if (gFrac.x >= dotPos.x && gFrac.x <= dotPos.x + dSpan.x && gFrac.y >= dotPos.y && gFrac.y <= dotPos.y + dSpan.y) {
          col = uGlintCol;
        }
      }
    }
  }

  if (uRain > 0.01 && dist < ${RAIN_RIPPLE_MAX.toFixed(1)}) {
    vec2 rCell = floor(rCoord);
    vec2 rFrac = fract(rCoord);
    float rTick = floor(uTime * ${RAIN_RIPPLE_HZ.toFixed(1)});
    float rPhase = fract(uTime * ${RAIN_RIPPLE_HZ.toFixed(1)});
    float rh = hash21(rCell + vec2(37.0, 19.0), rTick);
    if (rh > mix(1.0, 0.72, uRain)) {
      vec2 center = vec2(
        0.25 + 0.5 * hash21(rCell, rTick + 11.0),
        0.25 + 0.5 * hash21(rCell, rTick + 23.0)
      );
      vec2 dv = rFrac - center;
      float rd = length(dv);
      float rad = 0.06 + rPhase * 0.22;
      vec2 rDir = rd > 1.0e-4 ? dv / rd : vec2(1.0, 0.0);
      float rdFw = max(abs(dot(rDir, rDx)) + abs(dot(rDir, rDy)), 0.002);
      if (abs(rd - rad) < rdFw * 0.6) {
        float rFade = (1.0 - rPhase) * (1.0 - smoothstep(${(RAIN_RIPPLE_MAX - 18).toFixed(1)}, ${RAIN_RIPPLE_MAX.toFixed(1)}, dist));
        col = mix(col, foamCol, 0.45 * rFade);
      }
    }
  }

  float fogAmt = clamp((dist - uFogNear) / max(uFogFar - uFogNear, 1.0), 0.0, 1.0);
  col = mix(col, skyHorizon(viewDir), fogAmt);
  gl_FragColor = vec4(col, 1.0);
}
`;

const OUTLINE_VERT = /* glsl */ `
uniform vec2 uSnap;
uniform float uSnapOn;
varying vec3 vWorldPos;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorldPos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  if (uSnapOn > 0.5 && gl_Position.w > 0.0) {
    vec2 grid = uSnap * 0.5;
    vec4 p = gl_Position;
    p.xy = floor(p.xy / p.w * grid + 0.5) / grid * p.w;
    gl_Position = p;
  }
}
`;

const OUTLINE_FRAG = /* glsl */ `
uniform vec3 uLandFog;
uniform vec3 uHorizon;
uniform vec3 uHorizonC;
uniform vec3 uGlow;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunGlow;
uniform float uCity;
uniform float uFogNear;
uniform float uFogFar;
varying vec3 vWorldPos;

${SKY_HORIZON_GLSL}

void main() {
  vec3 toFrag = vWorldPos - cameraPosition;
  float dist = length(toFrag);
  if (dist < ${OUTLINE_FADE_IN_START.toFixed(1)} || dist > ${OUTLINE_GONE.toFixed(1)}) discard;
  float fadeIn = smoothstep(${OUTLINE_FADE_IN_START.toFixed(1)}, ${OUTLINE_FADE_IN_END.toFixed(1)}, dist);
  float baseMix = clamp((dist - ${OUTLINE_MIX_START.toFixed(1)}) / ${(OUTLINE_GONE - OUTLINE_MIX_START).toFixed(1)}, 0.0, 1.0);
  float seaMix = clamp((dist - uFogNear) / max(uFogFar - uFogNear, 1.0), 0.0, 1.0);
  float fogT = max(baseMix, seaMix);
  float fadeOut = 1.0 - clamp((dist - (uFogFar - 180.0)) / 180.0, 0.0, 1.0);
  float alpha = fadeIn * fadeOut;
  if (alpha <= 0.005) discard;
  vec3 viewDir = toFrag / max(dist, 0.001);
  vec3 col = mix(uLandFog, skyHorizon(viewDir), fogT);
  gl_FragColor = vec4(col, alpha);
}
`;

/** @param {import('./ground.js').Ground} ground */
function buildDepthTexture(ground) {
  const S = DEPTH_TEX_SIZE;
  const hf = ground.hf;
  const half = hf.half;
  const span = half * 2;
  const data = new Uint16Array(S * S * 2);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < S; j++) {
    const z = -half + ((j + 0.5) / S) * span;
    for (let i = 0; i < S; i++) {
      const x = -half + ((i + 0.5) / S) * span;
      const depth = Math.max(-50, Math.min(50, WATER_LEVEL - hf.at(x, z)));
      const inVal = Math.max(-500, Math.min(2000, inland(x, z)));
      const o = (j * S + i) * 2;
      data[o] = toHalf(depth);
      data[o + 1] = toHalf(inVal);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

function buildFoamNoise() {
  const S = FOAM_NOISE_SIZE;
  const rng = makeRng(409);
  const G = 16;
  const lattice = new Float32Array(G * G);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();
  const samplePeriodic = (/** @type {number} */ u, /** @type {number} */ v) => {
    const x = ((u % G) + G) % G;
    const y = ((v % G) + G) % G;
    const i0 = Math.floor(x);
    const j0 = Math.floor(y);
    const i1 = (i0 + 1) % G;
    const j1 = (j0 + 1) % G;
    const fx = x - i0;
    const fy = y - j0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = lattice[j0 * G + i0];
    const b = lattice[j0 * G + i1];
    const c = lattice[j1 * G + i0];
    const d = lattice[j1 * G + i1];
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  };
  const raw = new Float32Array(S * S);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const n = 0.72 * samplePeriodic((i / S) * G, (j / S) * G) + 0.28 * rng.next();
      raw[j * S + i] = n;
      if (n < lo) lo = n;
      if (n > hi) hi = n;
    }
  }
  const span = Math.max(hi - lo, 1e-4);
  const bytes = new Uint8Array(S * S);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(((raw[i] - lo) / span) * 255);
  const tex = new THREE.DataTexture(bytes, S, S, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * @param {ReturnType<typeof import('./scatter.js').scatterWorld>} scatter
 * @param {number} half
 */
function buildSmearTextures(scatter, half) {
  const harbors = ZONES.filter((z) => z.kind === 'harbor');
  const nearHarbor = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    for (const h of harbors) {
      if (h.rect) {
        const dx = Math.max(h.rect.x0 - x, 0, x - h.rect.x1);
        const dz = Math.max(h.rect.z0 - z, 0, z - h.rect.z1);
        if (Math.hypot(dx, dz) <= r) return true;
      } else if (h.circle) {
        if (Math.hypot(x - h.circle.x, z - h.circle.z) <= h.circle.r + r) return true;
      }
    }
    return false;
  };

  /** @type {Map<number, number[]>} */
  const bridgeBuckets = new Map();
  const bucketSize = 64;
  const bKey = (/** @type {number} */ cx, /** @type {number} */ cz) => (cx + 256) * 1024 + (cz + 256);
  for (const b of scatter?.bridges || []) {
    const p = b.road.path;
    const s0 = b.i0 * p.step;
    const s1 = b.i1 * p.step;
    for (let s = s0; s <= s1; s += BRIDGE_SAMPLE_STEP) {
      const q = p.sample(s);
      if (inland(q.x, q.z) >= SMEAR_RANGE) continue;
      const key = bKey(Math.floor(q.x / bucketSize), Math.floor(q.z / bucketSize));
      let list = bridgeBuckets.get(key);
      if (!list) bridgeBuckets.set(key, (list = []));
      list.push(q.x, q.z);
    }
  }
  const nearBridge = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r) => {
    if (!bridgeBuckets.size) return false;
    const r2 = r * r;
    const cx = Math.floor(x / bucketSize);
    const cz = Math.floor(z / bucketSize);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = bridgeBuckets.get(bKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 2) {
          const ex = list[k] - x;
          const ez = list[k + 1] - z;
          if (ex * ex + ez * ez <= r2) return true;
        }
      }
    }
    return false;
  };

  /** @type {{ x: number, z: number, r: number, g: number, b: number }[]} */
  const filtered = [];
  for (const l of scatter?.lights || []) {
    if (inland(l.x, l.z) >= SMEAR_RANGE) continue;
    if (!nearHarbor(l.x, l.z, SMEAR_RANGE) && !nearBridge(l.x, l.z, SMEAR_RANGE)) continue;
    const maxC = Math.max(l.c[0], l.c[1], l.c[2], 1e-4);
    const k = Math.min(1, maxC) / maxC;
    filtered.push({ x: l.x, z: l.z, r: l.c[0] * k, g: l.c[1] * k, b: l.c[2] * k });
  }

  if (!filtered.length) {
    const emptyL = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    const emptyC = new THREE.DataTexture(new Float32Array([-1, -1, -1, -1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    for (const t of [emptyL, emptyC]) {
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    }
    return { lightTex: emptyL, cellTex: emptyC, dims: 0, on: 0 };
  }

  const rows = Math.max(1, Math.ceil(filtered.length / SMEAR_ROW));
  const L = new Float32Array(SMEAR_ROW * 2 * rows * 4);
  filtered.forEach((l, i) => {
    const o = (Math.floor(i / SMEAR_ROW) * SMEAR_ROW * 2 + (i % SMEAR_ROW) * 2) * 4;
    L[o] = l.x;
    L[o + 1] = l.z;
    L[o + 2] = l.r;
    L[o + 3] = l.g;
    L[o + 4] = l.b;
  });
  const lightTex = new THREE.DataTexture(L, SMEAR_ROW * 2, rows, THREE.RGBAFormat, THREE.FloatType);

  const dims = Math.ceil((half * 2) / SMEAR_CELL);
  const x0 = -half;
  /** @type {Map<number, { i: number, d: number }[]>} */
  const lists = new Map();
  filtered.forEach((l, i) => {
    const c0 = Math.max(0, Math.floor((l.x - SMEAR_REACH - x0) / SMEAR_CELL));
    const c1 = Math.min(dims - 1, Math.floor((l.x + SMEAR_REACH - x0) / SMEAR_CELL));
    const r0 = Math.max(0, Math.floor((l.z - SMEAR_REACH - x0) / SMEAR_CELL));
    const r1 = Math.min(dims - 1, Math.floor((l.z + SMEAR_REACH - x0) / SMEAR_CELL));
    for (let cz = r0; cz <= r1; cz++) {
      for (let cx = c0; cx <= c1; cx++) {
        const mx = x0 + (cx + 0.5) * SMEAR_CELL;
        const mz = x0 + (cz + 0.5) * SMEAR_CELL;
        const nx = Math.max(Math.abs(l.x - mx) - SMEAR_CELL * 0.5, 0);
        const nz = Math.max(Math.abs(l.z - mz) - SMEAR_CELL * 0.5, 0);
        const d = Math.hypot(nx, nz);
        if (d > SMEAR_REACH) continue;
        const key = cz * dims + cx;
        let list = lists.get(key);
        if (!list) lists.set(key, (list = []));
        list.push({ i, d: Math.hypot(l.x - mx, l.z - mz) });
      }
    }
  });

  const C = new Float32Array(dims * 2 * dims * 4).fill(-1);
  for (const [key, list] of lists) {
    list.sort((a, b) => a.d - b.d);
    const cz = Math.floor(key / dims);
    const cx = key % dims;
    const base = (cz * dims * 2 + cx * 2) * 4;
    const count = Math.min(SMEAR_SLOTS, list.length);
    for (let k = 0; k < count; k++) C[base + k] = list[k].i;
  }
  const cellTex = new THREE.DataTexture(C, dims * 2, dims, THREE.RGBAFormat, THREE.FloatType);
  for (const t of [lightTex, cellTex]) {
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
  }
  return { lightTex, cellTex, dims, on: 1 };
}

/**
 * Resamples a closed coast polygon every `OUTLINE_STEP` meters into a vertical silhouette strip.
 * @param {number[][]} poly
 * @param {import('./ground.js').Ground} ground
 */
function outlineGeometry(poly, ground) {
  /** @type {{ ax: number, az: number, bx: number, bz: number, len: number, sum: number }[]} */
  const segs = [];
  let total = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-4) continue;
    segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], len, sum: total });
    total += len;
  }
  const count = Math.max(3, Math.ceil(total / OUTLINE_STEP));
  const pos = new Float32Array((count + 1) * 2 * 3);
  const idx = new Uint16Array(count * 6);
  let segIdx = 0;
  for (let k = 0; k <= count; k++) {
    const s = k === count ? 0 : (k * total) / count;
    while (segIdx + 1 < segs.length && s > segs[segIdx].sum + segs[segIdx].len) segIdx++;
    if (k === count) segIdx = 0;
    const seg = segs[segIdx];
    const t = Math.max(0, Math.min(1, (s - seg.sum) / seg.len));
    const px = seg.ax + (seg.bx - seg.ax) * t;
    const pz = seg.az + (seg.bz - seg.az) * t;
    const tx = (seg.bx - seg.ax) / seg.len;
    const tz = (seg.bz - seg.az) / seg.len;
    let nx = tz;
    let nz = -tx;
    if (inland(px - nx * 6, pz - nz * 6) > inland(px + nx * 6, pz + nz * 6)) {
      nx = -nx;
      nz = -nz;
    }
    const top = Math.max(OUTLINE_MIN_HEIGHT, ground.hf.at(px + nx * OUTLINE_INLAND, pz + nz * OUTLINE_INLAND));
    const o = k * 6;
    pos[o] = px;
    pos[o + 1] = WATER_LEVEL - 1;
    pos[o + 2] = pz;
    pos[o + 3] = px;
    pos[o + 4] = top;
    pos[o + 5] = pz;
  }
  for (let k = 0; k < count; k++) {
    const b0 = k * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    idx.set([b0, b1, t1, b0, t1, t0], k * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the ocean sheet and distant coast outline strips.
 * @param {import('./ground.js').Ground} ground
 * @param {ReturnType<typeof import('./scatter.js').scatterWorld>} scatter
 * @param {import('../render/sky.js').SkyView} skyView
 * @param {THREE.Fog} landFog
 */
export function buildOcean(ground, scatter, skyView, landFog) {
  const depthTex = buildDepthTexture(ground);
  const foamNoise = buildFoamNoise();
  const half = ground.hf.half || WORLD_HALF;
  const smears = buildSmearTextures(scatter, half);
  const skyU = skyView.uniforms;
  const fogInit = seaFog(0);

  const uniforms = {
    uDepth: { value: depthTex },
    uFoamNoise: { value: foamNoise },
    uSmearLights: { value: smears.lightTex },
    uSmearCells: { value: smears.cellTex },
    uSmearGrid: { value: new THREE.Vector4(-half, -half, SMEAR_CELL, smears.dims) },
    uSmearsOn: { value: smears.on },
    uMapHalf: { value: half },
    uWaterLevel: { value: WATER_LEVEL },
    uTime: { value: 0 },
    uStorm: { value: 0 },
    uRain: { value: 0 },
    uSnap: psxUniforms.uSnap,
    uSnapOn: psxUniforms.uSnapOn,
    uLamp: psxUniforms.uLamp,
    uLines: psxUniforms.uLines,
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyCol: { value: new THREE.Color(1, 1, 1) },
    uGlintCol: { value: srgbColor(GLINT_COLOR.moon) },
    uBandDay0: { value: srgbColor(BAND_COLORS.day[0]) },
    uBandDay1: { value: srgbColor(BAND_COLORS.day[1]) },
    uBandDay2: { value: srgbColor(BAND_COLORS.day[2]) },
    uBandDay3: { value: srgbColor(BAND_COLORS.day[3]) },
    uBandNight0: { value: srgbColor(BAND_COLORS.night[0]) },
    uBandNight1: { value: srgbColor(BAND_COLORS.night[1]) },
    uBandNight2: { value: srgbColor(BAND_COLORS.night[2]) },
    uBandNight3: { value: srgbColor(BAND_COLORS.night[3]) },
    uFoamDay: { value: srgbColor(FOAM_COLOR.day) },
    uFoamNight: { value: srgbColor(FOAM_COLOR.night) },
    uFogNear: { value: fogInit.near },
    uFogFar: { value: fogInit.far },
    uHorizon: skyU.uHorizon,
    uHorizonC: skyU.uHorizonC,
    uGlow: skyU.uGlow,
    uSunDir: skyU.uSunDir,
    uSunCol: skyU.uSunCol,
    uSunGlow: skyU.uSunGlow,
    uCity: skyU.uCity,
  };

  const grid = oceanGrid();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(grid.positions, 3));
  geo.setIndex(new THREE.BufferAttribute(grid.indices, 1));
  geo.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    fog: false,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'water';
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  const outlineMat = new THREE.ShaderMaterial({
    uniforms: {
      uSnap: psxUniforms.uSnap,
      uSnapOn: psxUniforms.uSnapOn,
      uLandFog: { value: landFog.color },
      uHorizon: skyU.uHorizon,
      uHorizonC: skyU.uHorizonC,
      uGlow: skyU.uGlow,
      uSunDir: skyU.uSunDir,
      uSunCol: skyU.uSunCol,
      uSunGlow: skyU.uSunGlow,
      uCity: skyU.uCity,
      uFogNear: uniforms.uFogNear,
      uFogFar: uniforms.uFogFar,
    },
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    fog: false,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const group = new THREE.Group();
  group.name = 'ocean';
  group.add(mesh);

  /** @type {THREE.Mesh[]} */
  const outlines = [];
  for (const poly of [COAST, ...ISLANDS]) {
    if (!poly || poly.length < 3) continue;
    const strip = new THREE.Mesh(outlineGeometry(poly, ground), outlineMat);
    strip.renderOrder = 2;
    strip.matrixAutoUpdate = false;
    group.add(strip);
    outlines.push(strip);
  }

  const glintSun = srgbColor(GLINT_COLOR.sun);
  const glintMoon = srgbColor(GLINT_COLOR.moon);
  let time = 0;

  /**
   * Updates key light, glint color, rain level and sea fog from the sky look and weather.
   * @param {ReturnType<typeof import('../render/daylight.js').skyLook>} look
   * @param {number} weather
   */
  function setLook(look, weather) {
    uniforms.uKeyDir.value.set(look.keyDir[0], look.keyDir[1], look.keyDir[2]).normalize();
    uniforms.uKeyCol.value.setRGB(look.keyColor[0], look.keyColor[1], look.keyColor[2], THREE.SRGBColorSpace);
    const sunDot = look.keyDir[0] * look.sunDir[0] + look.keyDir[1] * look.sunDir[1] + look.keyDir[2] * look.sunDir[2];
    uniforms.uGlintCol.value.copy(sunDot > 0.5 ? glintSun : glintMoon);
    uniforms.uStorm.value = weather;
    uniforms.uRain.value = weather;
    const fog = seaFog(weather);
    uniforms.uFogNear.value = fog.near;
    uniforms.uFogFar.value = fog.far;
  }

  /** @param {number} dt */
  function step(dt) {
    time = (time + dt) % TIME_WRAP;
    uniforms.uTime.value = time;
  }

  /**
   * Moves the grid in `midCell` steps to stay centered on the camera without swimming vertices.
   * @param {THREE.Camera} camera
   * @param {ReturnType<typeof import('../render/daylight.js').skyLook>} look
   * @param {number} weather
   */
  function update(camera, look, weather) {
    const p = camera.position;
    const snap = OCEAN_GRID.midCell;
    mesh.position.set(Math.round(p.x / snap) * snap, WATER_LEVEL, Math.round(p.z / snap) * snap);
    setLook(look, weather);
  }

  return { group, mesh, outlines, uniforms, setLook, step, update };
}
