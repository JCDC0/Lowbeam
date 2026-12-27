/**
 * PS1-style materials. Every lit material in the game comes from here so they all share:
 *  - blocky texels while the pixel picture is on (`uBlocky`),
 *  - optional per-vertex baked light (`bake` attribute) added on top of real lights,
 *  - optional local light: one color and direction for things that move (the player's
 *    car), sampled each frame from the same baked lights the world uses.
 */

import * as THREE from 'three';
import { CRUSH } from '../vehicles/crush.js';
import { SURFACE, surfaceTexels } from './surface.js';

/** Headlight beams the world shader takes from moving cars. */
export const BEAMS = 16;

/**
 * The key light with its two shadow maps read as one (`shadows.js`): the near map, the wide one from its edge on, and none past that. Nine
 * weighed samples of the hardware's own filter make an edge without grain. A scene with other lights keeps three's own loop.
 */
const DIR_BLOCK = /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/;
const SUN_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(DIR_BLOCK, (three) => `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 && defined( RE_Direct )
  getDirectionalLightInfo(directionalLights[0], directLight);
  if (receiveShadow) directLight.color *= sunShadow();
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
#else
${three}
#endif`)
  .replace('SpotLightShadow spotLightShadow;', 'float beamDark = receiveShadow ? beamShadow() : 1.0;')
  .replace(/#if defined\( USE_SHADOWMAP \) && \( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS \)[\s\S]*?#endif/, `#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
    directLight.color *= beamDark;
    #endif
    // A road takes the headlights at a graze and needs all of them; a wall that faces them burnt out white. Known by their falloff of 1 (\`car.js\`), so the garage's lamps stay.
    if (spotLight.decay < 1.5) directLight.color *= 0.3 / (saturate(dot(geometryNormal, directLight.direction)) + 0.25);`);
const SUN_SHADOW = /* glsl */ `
#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS == 2 || NUM_SPOT_LIGHT_SHADOWS > 0 )
float cleanShadow(sampler2DShadow map, vec2 size, float bias, vec3 at) {
  vec3 p = vec3(at.xy, at.z + bias);
  vec2 d = 1.0 / size;
  float middle = textureLod(map, p, 0.0);
  float sides = textureLod(map, p + vec3(d.x, 0.0, 0.0), 0.0) + textureLod(map, p - vec3(d.x, 0.0, 0.0), 0.0) + textureLod(map, p + vec3(0.0, d.y, 0.0), 0.0) + textureLod(map, p - vec3(0.0, d.y, 0.0), 0.0);
  float corners = textureLod(map, p + vec3(d, 0.0), 0.0) + textureLod(map, p - vec3(d, 0.0), 0.0) + textureLod(map, p + vec3(d.x, -d.y, 0.0), 0.0) + textureLod(map, p + vec3(-d.x, d.y, 0.0), 0.0);
  return (4.0 * middle + 2.0 * sides + corners) / 16.0;
}
#endif
#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
float beamShadow() {
  vec4 c = vSpotLightCoord[0];
  if (c.w < 0.5) return 1.0;
  vec3 at = c.xyz / c.w;
  float out0 = smoothstep(0.9, 0.99, 2.0 * max(abs(at.x - 0.5), abs(at.y - 0.5)));
  if (out0 >= 1.0 || at.z >= 1.0) return 1.0;
  return mix(cleanShadow(spotShadowMap[0], spotLightShadows[0].shadowMapSize, spotLightShadows[0].shadowBias * (1.0 + 0.06 * c.w) / (c.w * c.w), at), 1.0, out0);
}
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
uniform vec4 uWideMap;
float sunShadow() {
  vec3 a = vDirectionalShadowCoord[0].xyz;
  vec3 b = vDirectionalShadowCoord[1].xyz;
  float out0 = smoothstep(0.84, 0.97, 2.0 * max(abs(a.x - 0.5), abs(a.y - 0.5)));
  float out1 = smoothstep(0.8, 0.98, 2.0 * max(abs(b.x - 0.5), abs(b.y - 0.5)));
  float s0 = out0 < 1.0 ? cleanShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, a) : 1.0;
  float s1 = out0 > 0.0 && out1 < 1.0 ? mix(cleanShadow(directionalShadowMap[1], directionalLightShadows[1].shadowMapSize, directionalLightShadows[1].shadowBias, vec3(uWideMap.xy + b.xy * uWideMap.z, b.z)), 1.0, max(out1, 1.0 - uWideMap.w)) : 1.0;
  return mix(s0, s1, out0);
}
#endif`;

/** Shared uniforms. stage.js writes the target's height when it resizes. */
export const psxUniforms = {
  uLines: { value: 720 },
  /** 1 while textures show square texels (the pixel picture). */
  uBlocky: { value: 0 },
  /** Where the square the wide shadow map shows lies in its ring of tiles: its corner, its side, and how dark its shadows are (`shadows.js`). */
  uWideMap: { value: new THREE.Vector4(0, 0, 1, 1) },
  /** The sky at the horizon, all the way round (`sky.js` sets them). */
  uHorizon: { value: new THREE.Color() },
  uHorizonC: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uSunGlow: { value: 0 },
  uCity: { value: 1 },
  /** Baked light around the player, linear rgb. */
  uLocalColor: { value: new THREE.Color(0, 0, 0) },
  /** Direction toward that light in view space. */
  uLocalDir: { value: new THREE.Vector3(0, 1, 0) },
  /** Per-pixel light pools (pools.js): every light, and a grid of which lights reach each cell. */
  uPoolLights: { value: /** @type {THREE.DataTexture | null} */ (null) },
  uPoolCells: { value: /** @type {THREE.DataTexture | null} */ (null) },
  /** Grid origin x and z, cell size, cells per side. */
  uPoolGrid: { value: new THREE.Vector4(0, 0, 24, 0) },
  /** 1 once installPools has run; until then baked materials use the `bake` attribute. */
  uPoolsOn: { value: 0 },
  /** How wet the road surfaces are, 0 dry to 1 soaked (`render/weather.js`). */
  uWet: { value: 0 },
  /** How bright the world's lamps and the lit windows are, 1 at night to 0 by day (`render/daylight.js`). */
  uLamp: { value: 1 },
  uWindows: { value: 1 },
  /**
   * Thin air over the mountains: between the first two heights the fog grows thinner, by the third at the top, and leaves at least the fourth of what it
   * covers, however far it is. The peaks stand clear over a valley's haze; all 0 on a map without snow.
   */
  uHigh: { value: new THREE.Vector4(1e6, 2e6, 0, 0) },
  /** What glossy car paint mirrors (`gloss`): the sky overhead, the horizon and the road, linear rgb. */
  uEnvSky: { value: new THREE.Color(0, 0, 0) },
  uEnvHorizon: { value: new THREE.Color(0, 0, 0) },
  uEnvRoad: { value: new THREE.Color(0, 0, 0) },
  /**
   * Moving lights (traffic/render.js, heli-view.js): headlight beams, police light bars, lit
   * indicators, the searchlight. Position and range, then direction and the cosine where the cone
   * ends, then the color (rgb). A range of 0 ends the list; a black slot is a light that is off.
   */
  uBeamPos: { value: Array.from({ length: BEAMS }, () => new THREE.Vector4()) },
  uBeamDir: { value: Array.from({ length: BEAMS }, () => new THREE.Vector4()) },
  uBeamCol: { value: Array.from({ length: BEAMS }, () => new THREE.Vector4(1, 0.94, 0.8, 0)) },
};

const BEAM_FULL = 1.2;

/**
 * Adds the moving lights (the beams) at a point to a light color and direction, the way the world
 * shader lights a surface there, so the player's car takes the red and blue of a light bar beside
 * it. `dir` is a unit vector toward the light, blended by how much each beam adds. Together they add no more
 * than about `BEAM_FULL`: the lamps of a pack right behind the player made the car and its cabin glare white.
 * @param {number} x @param {number} y @param {number} z @param {THREE.Color} color @param {THREE.Vector3} dir
 */
export function addBeamLight(x, y, z, color, dir) {
  const pos = psxUniforms.uBeamPos.value;
  const bd = psxUniforms.uBeamDir.value;
  const col = psxUniforms.uBeamCol.value;
  const base = color.r + color.g + color.b;
  let wx = dir.x * base;
  let wy = dir.y * base;
  let wz = dir.z * base;
  let [red, green, blue] = [0, 0, 0];
  for (let b = 0; b < BEAMS; b++) {
    const B = pos[b];
    if (B.w <= 0) break;
    const dx = B.x - x;
    const dy = B.y - y;
    const dz = B.z - z;
    const d = Math.hypot(dx, dy, dz);
    if (d >= B.w || d < 1e-3) continue;
    const toward = -(dx * bd[b].x + dy * bd[b].y + dz * bd[b].z) / d;
    const lo = bd[b].w;
    const hi = lo + (1 - lo) * 0.45;
    const t = Math.min(1, Math.max(0, (toward - lo) / (hi - lo)));
    const r = d / B.w;
    const e = t * t * (3 - 2 * t) * (1 - r) * (1 - r) * 1.6;
    if (e <= 0) continue;
    red += col[b].x * e;
    green += col[b].y * e;
    blue += col[b].z * e;
    const k = e * (col[b].x + col[b].y + col[b].z) / d;
    wx += dx * k;
    wy += dy * k;
    wz += dz * k;
  }
  const held = 1 / (1 + Math.max(red, green, blue) / BEAM_FULL);
  color.r += red * held;
  color.g += green * held;
  color.b += blue * held;
  const n = Math.hypot(wx, wy, wz);
  if (n > 1e-6) dir.set(wx / n, wy / n, wz / n);
}

/** A soaked road mirrors the sky, the more the flatter it is looked at, so a wet evening is not a black road. */
const WET_SKY = /* glsl */ `
{
  vec3 seen = normalize(cameraPosition - vPoolPos);
  float flat_ = pow(1.0 - clamp(seen.y, 0.0, 1.0), 4.0);
  totalEmissiveRadiance += mix(uEnvSky, uEnvHorizon, flat_) * uWet * step(0.9, vPoolN.y) * (0.05 + 0.42 * flat_);
}`;

/** Still water: what WET_SKY does for a soaked road, stronger and in any weather. */
const MIRROR = WET_SKY.replace('uWet * ', '').replace('(0.05 + 0.42 * flat_)', '(0.1 + 0.46 * flat_)');

/**
 * The pools in the fragment shader. A light with `spot` 1 is a street lamp head: it lights a
 * cone under it, full inside about 50 degrees from straight down and fading out by 66, with a
 * faint spill beyond so the road between lamps is not black. The rest are round point lights.
 * Smooth falloff with a short toe avoids hard cutoff rings while wet streaks stay soft and compressed.
 */
const POOL_FRAGMENT = /* glsl */ `
uniform float uWet;
uniform float uLamp;
vec3 gWet = vec3(0.0);
void wetStreak(vec3 p, vec3 n, vec3 lp, float range, vec3 col, float e) {
  if (uWet <= 0.001 || n.y < 0.9 || e <= 0.0) return;
  vec2 view = lp.xz - cameraPosition.xz;
  float vl = length(view);
  if (vl < 1.0) return;
  vec2 hv = view / vl;
  vec2 toLamp = lp.xz - p.xz;
  float a = dot(toLamp, hv);
  float c = toLamp.x * hv.y - toLamp.y * hv.x;
  float along = smoothstep(-1.5, 1.0, a) * (1.0 - smoothstep(0.0, range * 0.9, a));
  float width = 0.7 + 0.08 * max(a, 0.0);
  float puddle = smoothstep(0.5 - uWet * 0.35, 0.8, 0.5 + 0.5 * sin(p.x * 0.13 + 2.0 * sin(p.z * 0.11)) * sin(p.z * 0.17 + 2.0 * sin(p.x * 0.09)));
  float s = exp(-(c * c) / (width * width)) * along * clamp(e * 6.0, 0.0, 1.0) * mix(0.5, 1.0, puddle) * smoothstep(3.0, 14.0, length(p - cameraPosition));
  gWet += col * s * uWet * 0.9 * uLamp * uLamp;
}
uniform sampler2D uPoolLights;
uniform sampler2D uPoolCells;
uniform vec4 uPoolGrid;
uniform float uPoolsOn;
uniform vec4 uBeamPos[BEAMS];
uniform vec4 uBeamDir[BEAMS];
uniform vec4 uBeamCol[BEAMS];
varying vec3 vPoolPos;
varying vec3 vPoolN;
vec3 beamLight(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int b = 0; b < BEAMS; b++) {
    vec4 B = uBeamPos[b];
    if (B.w <= 0.0) break;
    vec3 dv = B.xyz - p;
    float d = length(dv);
    if (d >= B.w) continue;
    vec3 l = dv / max(d, 0.001);
    float cone = smoothstep(uBeamDir[b].w, mix(uBeamDir[b].w, 1.0, 0.45), dot(-l, uBeamDir[b].xyz));
    float r = d / B.w;
    float e = cone * (1.0 - r) * (1.0 - r) * 1.6;
    e = e * smoothstep(0.0, 0.05, e);
    sum += uBeamCol[b].rgb * e * clamp((dot(n, l) + 0.3) / 1.3, 0.0, 1.0) * (0.3 + 0.7 * uLamp);
  }
  return sum;
}
vec3 poolLight(vec3 p, vec3 n) {
  vec3 sum = beamLight(p, n);
  vec2 c = floor((p.xz - uPoolGrid.xy) / uPoolGrid.z);
  if (c.x < 0.0 || c.y < 0.0 || c.x >= uPoolGrid.w || c.y >= uPoolGrid.w) return sum;
  for (int t = 0; t < 4; t++) {
    vec4 ids = texelFetch(uPoolCells, ivec2(int(c.x) * 4 + t, int(c.y)), 0);
    for (int k = 0; k < 4; k++) {
      float id = ids[k];
      if (id < 0.0) return sum;
      int i = int(id + 0.5);
      ivec2 a = ivec2((i % 1024) * 2, i / 1024);
      vec4 L0 = texelFetch(uPoolLights, a, 0);
      vec4 L1 = texelFetch(uPoolLights, a + ivec2(1, 0), 0);
      vec3 dv = L0.xyz - p;
      float d = length(dv);
      if (d >= L0.w) continue;
      vec3 l = dv / max(d, 0.001);
      float lam = clamp((dot(n, l) + 0.45) / 1.45, 0.0, 1.0);
      float r = d / L0.w;
      float e;
      if (L1.w > 0.5) {
        float cone = smoothstep(0.41, 0.66, l.y);
        e = mix(0.2, 1.0, cone) * (1.0 - r * r) * (1.0 - r * r) * 0.62;
      } else {
        e = (1.0 - r) * (1.0 - r);
      }
      e = e * smoothstep(0.0, 0.05, e);
      wetStreak(p, n, L0.xyz, L0.w, L1.rgb, e);
      sum += L1.rgb * e * lam * uLamp;
    }
  }
  return sum;
}
`;

/**
 * What a glossy panel mirrors, in place of an environment map: the road below, a bright horizon, the
 * sky, and the nearest lamp as a highlight. More at a glancing angle, as lacquer does.
 */
/** Where a panel was pushed in the paint is off in scratches along the car, in the picture's squares: a dent alone does not show on a door from behind the car. `vBent`: the place on the body, and how far it was pushed. */
const SCUFF = /* glsl */ `
if (gl_FrontFacing && vBent.w > 0.015) {
  float torn = fract(sin(dot(floor(vBent.xyz * vec3(9.0, 27.0, 3.0)), vec3(12.99, 78.23, 37.72))) * 43758.55);
  float patchy = fract(sin(dot(floor(vBent.xyz * vec3(2.0, 6.0, 1.3)), vec3(39.35, 11.14, 83.16))) * 24634.63);
  float bare = dot(diffuseColor.rgb, vec3(0.33)) > 0.2 ? 0.06 : 0.2;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(bare), 0.8 * step(1.0 - 0.75 * smoothstep(0.015, 0.2, vBent.w) * step(0.5, patchy), torn));
}
`;

const GLOSS_FRAGMENT = /* glsl */ `
{
  vec3 gv = normalize(vViewPosition);
  vec3 gr = inverseTransformDirection(reflect(-gv, normal), viewMatrix);
  vec3 env = mix(uEnvHorizon, uEnvSky, smoothstep(0.02, 0.55, gr.y));
  env = mix(uEnvRoad, env, smoothstep(-0.07, 0.03, gr.y));
  float fres = pow(1.0 - clamp(dot(gv, normal), 0.0, 1.0), 3.0);
  float lampSpot = max(dot(reflect(-gv, normal), uLocalDir), 0.0);
  totalEmissiveRadiance += env * uGloss * (0.16 + 0.84 * fres);
  totalEmissiveRadiance += uLocalColor * uGloss * (pow(lampSpot, 24.0) * 0.5 + pow(lampSpot, 220.0) * 2.5);
}
`;

/** The sky's color at the horizon in a direction, by the uniforms below. */
export const SKY_HORIZON_GLSL = /* glsl */ `
vec3 skyHorizon(vec3 d) {
  float dLen = length(d.xz);
  vec2 toward = dLen > 1.0e-4 ? d.xz / dLen : vec2(0.0, 1.0);
  float sLen = length(uSunDir.xz);
  vec2 sunward = sLen > 1.0e-4 ? uSunDir.xz / sLen : vec2(0.0, 1.0);
  float side = pow(max(clamp(0.5 + 0.5 * dot(toward, sunward), 0.0, 1.0), 1.0e-5), 1.6);
  vec3 c = mix(uHorizonC, uHorizon, side);
  vec3 flatDir = vec3(toward.x, 0.0, toward.y);
  float south = max(0.0, flatDir.z);
  c = mix(c, uGlow, south * 0.45 * max(0.0, 1.0 - abs(flatDir.x) * 0.6) * uCity);
  float sd = max(dot(flatDir, uSunDir), 0.0);
  c += uSunCol * (pow(max(sd, 1.0e-5), 6.0) * 0.22 + pow(max(sd, 1.0e-5), 48.0) * 0.55) * uSunGlow;
  return c;
}
`;

const HORIZON = ['uHorizon', 'uHorizonC', 'uGlow', 'uSunDir', 'uSunCol', 'uSunGlow', 'uCity'];
const HORIZON_PARS = `uniform vec3 uHorizon;\nuniform vec3 uHorizonC;\nuniform vec3 uGlow;\nuniform vec3 uSunDir;\nuniform vec3 uSunCol;\nuniform float uSunGlow;\nuniform float uCity;\n${SKY_HORIZON_GLSL}`;
/** From the first to the second, as parts of the distance where the haze is thick, it goes from its own color to that of the sky behind it: ridge behind ridge, each paler, and nothing ends in a line. */
const HAZE = [0.2, 0.8];

/** The line that thins the fog by height, for a material that has to know a truer place than its vertex. */
export const HIGH_FOG = `vHigh = smoothstep(uHigh.x, uHigh.y, (modelMatrix * highP).y);
vFogDepth *= 1.0 - uHigh.z * vHigh;`;
const HIGH_FOG_VERTEX = /* glsl */ `
#include <fog_vertex>
#ifdef USE_FOG
vec4 highP = vec4(transformed, 1.0);
#ifdef USE_BATCHING
highP = batchingMatrix * highP;
#endif
#ifdef USE_INSTANCING
highP = instanceMatrix * highP;
#endif
${HIGH_FOG}
vAir = (modelMatrix * highP).xyz - cameraPosition;
#endif
`;
const HIGH_FOG_FRAGMENT = THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', `fogFactor = min(fogFactor, 1.0 - uHigh.w * vHigh);\n\tgl_FragColor.rgb = mix(`)
  .replace('fogColor, fogFactor )', `mix(fogColor, skyHorizon(normalize(vAir)), smoothstep(fogFar * ${HAZE[0].toFixed(1)}, fogFar * ${HAZE[1].toFixed(1)}, vFogDepth)), fogFactor )`);

/**
 * A smooth texture in square texels. Not by its filter: the graphics card gives up nearest texels where a texture is also filtered
 * by the angle it is seen at (anisotropy), and without that the lane lines blur away 30 m ahead. So the place is moved to the
 * middle of its block, and no finer level is read than the one whose texel is a block; from afar it is the smooth texture again.
 */
const BLOCKY = /* glsl */ `
uniform float uBlocky;
vec4 blocky(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(t, 0));
  vec2 blocks = size / clamp(floor(min(size.x, size.y) / 128.0), 1.0, TEXEL_BLOCK);
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  if (uBlocky < 0.5) return texture2D(t, uv);
  dx *= max(1.0, 1.0 / max(length(dx * blocks), 1.0e-6));
  dy *= max(1.0, 1.0 / max(length(dy * blocks), 1.0e-6));
  return textureGrad(t, (floor(uv * blocks) + 0.5) / blocks, dx, dy);
}
`;
const BLOCKY_MAP = THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'blocky(map, vMapUv)');
const BLOCKY_EMISSIVE = THREE.ShaderChunk.emissivemap_fragment.replace('texture2D( emissiveMap, vEmissiveMapUv )', 'blocky(emissiveMap, vEmissiveMapUv)');

/** @type {THREE.DataTexture | null} */
let skinTile = null;

/** The four materials of `surface.js`, made when the first model asks. */
function skinTexture() {
  if (skinTile) return skinTile;
  skinTile = new THREE.DataTexture(surfaceTexels(), SURFACE.size, SURFACE.size, THREE.RGBAFormat);
  skinTile.wrapS = skinTile.wrapT = THREE.RepeatWrapping;
  skinTile.magFilter = THREE.NearestFilter;
  skinTile.minFilter = THREE.LinearMipmapLinearFilter;
  skinTile.generateMipmaps = true;
  skinTile.anisotropy = 4;
  skinTile.needsUpdate = true;
  return skinTile;
}

/**
 * A model without a picture gets its surface from the tile, laid on from the side it faces (in its own meters, so it moves with it). What it is made
 * of goes by its color unless `skin` names it: brown is wood, green and dark soft things are cloth, grey is stone, the rest painted metal with rust.
 */
const SKIN_VERTEX = `#include <begin_vertex>
vSkinP = position;
vSkinN = normal;
#ifdef USE_INSTANCING
vSkinP *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vSkinP += fract(instanceMatrix[3].xzx * 0.137) * ${SURFACE.meters.toFixed(1)};
#endif`;
const SKIN_FRAGMENT = /* glsl */ `
{
  vec3 side = abs(vSkinN);
  vec2 lie = side.y > max(side.x, side.z) * 1.02 ? vSkinP.xz : side.x > side.z ? vSkinP.zy : vSkinP.xy;
  vec4 made = texture2D(uSkin, lie / ${SURFACE.meters.toFixed(1)});
  float wide = texture2D(uSkin, lie / ${(SURFACE.meters * 7.3).toFixed(2)} + 0.31).r - 0.5;
  vec3 c = diffuseColor.rgb;
  float top = max(c.r, max(c.g, c.b)) + 1e-4;
  float full = (top - min(c.r, min(c.g, c.b))) / top;
  float brown = step(c.b, c.g) * step(c.g, c.r) * smoothstep(0.30, 0.42, full) * (1.0 - smoothstep(0.80, 0.92, full)) * (1.0 - smoothstep(0.22, 0.34, top));
  float green = step(c.r, c.g) * step(c.b, c.g) * smoothstep(0.22, 0.4, full) * (1.0 - smoothstep(0.2, 0.3, top));
  float grey = 1.0 - smoothstep(0.14, 0.26, full);
  vec4 is = vec4(grey, 0.0, brown, green * (1.0 - brown));
  is.y = max(0.0, 1.0 - is.x - is.z - is.w);
  is = mix(is, uSkinIs, step(0.5, uSkinIs.x + uSkinIs.y + uSkinIs.z + uSkinIs.w));
  float mark = dot(made, is) / max(dot(is, vec4(1.0)), 0.001) - 0.5;
  diffuseColor.rgb *= max(0.0, 1.0 + uSkinOn * (1.75 * mark + 0.5 * wide));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.052, 0.024) * (0.7 + made.r * 0.6), uSkinOn * uSkinOn * is.y * smoothstep(0.17, 0.33, -mark) * 0.7);
}`;

/** How many texels of a material's texture make one block at the most (a tile keeps 128 of them across, or a shutter would lose its slats): surfaces that tile are drawn finer than signs and pictures; 0 for one that is square already. @param {any} mat */
function texelBlock(mat) {
  const t = mat.map || mat.emissiveMap;
  if (!t || t.magFilter !== THREE.LinearFilter) return 0;
  return t.wrapS === THREE.RepeatWrapping ? 4 : 2;
}

/**
 * @param {THREE.Material} mat
 * @param {{ baked?: boolean, local?: boolean | number, lamp?: boolean, paint?: boolean, wet?: boolean, lit?: boolean, gloss?: number, leaf?: boolean, wheels?: boolean, mirror?: boolean, crush?: { uDent: { value: THREE.Vector4 }, uHalf: { value: THREE.Vector3 }, uBurnt: { value: number } } | null, skin?: string | false }} opts `skin` is what a model without a `map` is made of ('stone', 'metal', 'wood', 'cloth'; by its color if left out, `false` for none).
 *   `lit` is for a light that goes out by day (a street lamp's lens, a shop window): it dims to 12 %
 *   with `uLamp`. `mirror` (with `wet`) is still water, which shows the sky in any weather. `wet` (with `baked`) makes the surface darken and shine in the rain: it mirrors every light in
 *   it, sharply in puddles (`uWet`). `lamp` reads a `lamp` vertex color that is added as emissive light, scaled up on red
 *   lamps by an instanced `aBrake` attribute (brake lights). `paint` limits the instance
 *   color to the vertices whose `aPaint` attribute is 1, so glass and trim keep their color. `gloss`
 *   (Phong, with `local`) is how much of its surroundings a car's panel mirrors, 0 to 1. With `paint` (the traffic) the
 *   `aGloss` attribute scales it part by part. `leaf` lights both sides of a card by the normal it was given, since a
 *   crown's normals point out of the crown and not off the card. `wheels` turns the vertices with an `aHub` (the wheel's middle, and
 *   whether it steers) by the instanced `aRoll`: the meters rolled, the steering angle and the wheels' `wheelCode` (a flat one sits down, one that is
 *   gone is not drawn), and crushes the rest by the instanced `aDent`; there `aHub` holds the half sizes of the body. `crush` does that for one car,
 *   by uniforms, chars it, and shows the back of its panels (the cabin's pillars and roof) as dark trim, which does not shine.
 */
export function patchPsx(mat, { baked = false, local = false, lamp = false, paint = false, wet = false, lit = false, gloss = 0, leaf = false, wheels = false, mirror = false, crush = null, skin = 'auto' } = {}) {
  const made = skin && !mat.map && !mat.transparent && !leaf && /** @type {any} */ (mat).isMeshBasicMaterial !== true ? skin : '';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHigh = psxUniforms.uHigh;
    shader.uniforms.uWideMap = psxUniforms.uWideMap;
    for (const k of HORIZON) shader.uniforms[k] = /** @type {any} */ (psxUniforms)[k];
    let vs = 'uniform vec4 uHigh;\nvarying float vHigh;\nvarying vec3 vAir;\n' + shader.vertexShader.replace('#include <fog_vertex>', HIGH_FOG_VERTEX);
    let fs = 'uniform vec4 uHigh;\nvarying float vHigh;\nvarying vec3 vAir;\n' + HORIZON_PARS + shader.fragmentShader.replace('#include <fog_fragment>', HIGH_FOG_FRAGMENT).replace('#include <shadowmap_pars_fragment>', SUN_SHADOW).replace('#include <lights_fragment_begin>', SUN_LIGHTS);
    const block = texelBlock(mat);
    if (block) {
      shader.uniforms.uBlocky = psxUniforms.uBlocky;
      fs = `#define TEXEL_BLOCK ${block.toFixed(1)}\n${BLOCKY}${fs}`.replace('#include <map_fragment>', BLOCKY_MAP);
    }
    let extra = '';
    if (baked) {
      for (const k of ['uPoolLights', 'uPoolCells', 'uPoolGrid', 'uPoolsOn', 'uBeamPos', 'uBeamDir', 'uBeamCol', 'uWet', 'uLamp']) shader.uniforms[k] = psxUniforms[k];
      vs = 'attribute vec3 bake;\nvarying vec3 vBake;\nvarying vec3 vPoolPos;\nvarying vec3 vPoolN;\n' + vs;
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
vBake = bake;
vec4 poolW = vec4(transformed, 1.0);
vec3 poolN = objectNormal;
#ifdef USE_BATCHING
poolW = batchingMatrix * poolW;
poolN = mat3(batchingMatrix) * poolN;
#endif
#ifdef USE_INSTANCING
poolW = instanceMatrix * poolW;
poolN = mat3(instanceMatrix) * poolN;
#endif
poolW = modelMatrix * poolW;
vPoolPos = poolW.xyz;
vPoolN = normalize(mat3(modelMatrix) * poolN);`);
      fs = `varying vec3 vBake;\n#define BEAMS ${BEAMS}\n${POOL_FRAGMENT}${fs}`;
      if (wet) extra += '\ndiffuseColor.rgb *= 1.0 - 0.4 * uWet;';
      extra += '\ntotalEmissiveRadiance += (uPoolsOn > 0.5 ? poolLight(vPoolPos, normalize(vPoolN)) : vBake) * diffuseColor.rgb;';
      if (wet) {
        for (const k of ['uEnvSky', 'uEnvHorizon']) shader.uniforms[k] = psxUniforms[k];
        fs = 'uniform vec3 uEnvSky;\nuniform vec3 uEnvHorizon;\n' + fs;
        extra += '\ntotalEmissiveRadiance += gWet / (1.0 + dot(gWet, vec3(0.33)));' + (mirror ? MIRROR : WET_SKY);
      }
    }
    if (wheels) {
      vs = 'attribute vec4 aHub;\nattribute vec3 aRoll;\nattribute vec4 aDent;\nvarying vec4 vBent;\n' + CRUSH + vs;
      fs = 'varying vec4 vBent;\n' + fs.replace('#include <color_fragment>', '#include <color_fragment>' + SCUFF);
      vs = vs.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
mat3 wheelTurn = mat3(1.0);
if (aHub.w > 0.5) {
  float roll = aRoll.x / max(aHub.y, 0.1);
  float cr = cos(roll), sr = sin(roll);
  float st = aHub.w < 1.5 ? aRoll.y : 0.0;
  float cs = cos(st), ss = sin(st);
  wheelTurn = mat3(cs, 0.0, -ss, 0.0, 1.0, 0.0, ss, 0.0, cs) * mat3(1.0, 0.0, 0.0, 0.0, cr, sr, 0.0, -sr, cr);
  objectNormal = wheelTurn * objectNormal;
} else if (aHub.z > 0.0) objectNormal = crushN(objectNormal, position, aHub.xyz, aDent);`);
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
vBent = vec4(0.0);
if (aHub.w > 0.5) {
  float which = (aHub.x > 0.0 ? 1.0 : 3.0) * (aHub.w < 1.5 ? 1.0 : 9.0);
  float tire = mod(floor(aRoll.z / which + 0.001), 3.0);
  transformed = wheelTurn * (transformed - aHub.xyz);
  if (tire > 1.5) transformed = vec3(0.0);
  else if (tire > 0.5) transformed.y = max(transformed.y, -aHub.y * 0.72);
  transformed += aHub.xyz;
  if (tire > 0.5) transformed.y -= aHub.y * 0.26;
} else if (aHub.z > 0.0) {
  transformed = crush(transformed, aHub.xyz, aDent);
  vBent = vec4(position, distance(transformed, position));
}`);
    }
    if (crush) {
      Object.assign(shader.uniforms, crush);
      vs = 'uniform vec4 uDent;\nuniform vec3 uHalf;\nvarying vec4 vBent;\n' + CRUSH + vs;
      vs = vs.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = crushN(objectNormal, position, uHalf, uDent);');
      vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = crush(transformed, uHalf, uDent);\nvBent = vec4(position, distance(transformed, position));');
      fs = 'uniform float uBurnt;\nvarying vec4 vBent;\n' + fs;
      fs = fs.replace('#include <color_fragment>', '#include <color_fragment>' + SCUFF + '\ndiffuseColor.rgb *= 1.0 - 0.86 * uBurnt;\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.1, 0.096, 0.094);');
    }
    if (lamp) {
      vs = 'attribute vec3 lamp;\nattribute float aBrake;\nvarying vec3 vLamp;\n' + vs;
      vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat tailLamp = step(0.2, lamp.r - lamp.g - lamp.b);\nvLamp = lamp * (1.0 + tailLamp * 2.6 * aBrake) * step(-0.5, aBrake);\n#ifdef USE_INSTANCING_COLOR\nvLamp *= step(0.0, instanceColor.r);\n#endif');
      fs = 'varying vec3 vLamp;\n' + fs;
      extra += '\ntotalEmissiveRadiance += vLamp;';
    }
    if (paint) {
      vs = 'attribute float aPaint;\n' + vs;
      vs = vs.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color * mix(vec3(1.0), abs(instanceColor.rgb), max(aPaint, step(instanceColor.r + instanceColor.g + instanceColor.b, -1e-4)));\n#endif');
    }
    if (local) {
      shader.uniforms.uLocalColor = psxUniforms.uLocalColor;
      shader.uniforms.uLocalDir = psxUniforms.uLocalDir;
      fs = 'uniform vec3 uLocalColor;\nuniform vec3 uLocalDir;\n' + fs;
      extra += `\ntotalEmissiveRadiance += ${Number(local).toFixed(2)} * uLocalColor * diffuseColor.rgb * (0.3 + 0.7 * max(dot(normal, uLocalDir), 0.0));`;
    }
    if (gloss && local) {
      for (const k of ['uEnvSky', 'uEnvHorizon', 'uEnvRoad']) shader.uniforms[k] = psxUniforms[k];
      shader.uniforms.uGloss = { value: gloss };
      fs = 'uniform vec3 uEnvSky;\nuniform vec3 uEnvHorizon;\nuniform vec3 uEnvRoad;\nuniform float uGloss;\n' + fs;
      extra += paint ? GLOSS_FRAGMENT.replaceAll('uGloss', '(uGloss * vGloss)') : crush ? GLOSS_FRAGMENT.replaceAll('uGloss', '(gl_FrontFacing ? uGloss : 0.0)') : GLOSS_FRAGMENT;
      if (paint) {
        vs = 'attribute float aGloss;\nvarying float vGloss;\n' + vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = aGloss;');
        fs = 'varying float vGloss;\n' + fs;
      }
    }
    if (leaf) fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    if (lit) {
      shader.uniforms.uLamp = psxUniforms.uLamp;
      if (!baked) fs = 'uniform float uLamp;\n' + fs;
      fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.12 + 0.88 * uLamp;');
    }
    if (mat.emissiveMap) {
      shader.uniforms.uWindows = psxUniforms.uWindows;
      fs = 'uniform float uWindows;\n' + fs;
      extra = '\ntotalEmissiveRadiance *= uWindows;' + extra;
    }
    fs = fs.replace('#include <emissivemap_fragment>', (block ? BLOCKY_EMISSIVE : '#include <emissivemap_fragment>') + extra);
    if (made) {
      const is = [0, 0, 0, 0];
      if (made !== 'auto') is[/** @type {any} */ (SURFACE)[made]] = 1;
      shader.uniforms.uSkin = { value: skinTexture() };
      shader.uniforms.uSkinIs = { value: new THREE.Vector4(...is) };
      shader.uniforms.uSkinOn = { value: gloss ? 0.3 : 1 };
      vs = 'varying vec3 vSkinP;\nvarying vec3 vSkinN;\n' + vs.replace('#include <begin_vertex>', SKIN_VERTEX);
      fs = 'uniform sampler2D uSkin;\nuniform vec4 uSkinIs;\nuniform float uSkinOn;\nvarying vec3 vSkinP;\nvarying vec3 vSkinN;\n' + fs.replace('#include <color_fragment>', '#include <color_fragment>' + SKIN_FRAGMENT);
    }
    shader.vertexShader = vs;
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `psx${baked ? '-baked' : ''}${local ? `-local${Number(local)}` : ''}${lamp ? '-lamp' : ''}${paint ? '-paint' : ''}${wet ? '-wet' : ''}${mirror ? '-mirror' : ''}${lit ? '-lit' : ''}${leaf ? '-leaf' : ''}${wheels ? '-wheels' : ''}${gloss ? '-gloss' : ''}${crush ? '-crush' : ''}${made ? '-skin' : ''}${mat.emissiveMap ? '-win' : ''}-${texelBlock(mat)}`;
  return mat;
}

/**
 * Lambert material with the PSX patch.
 * @param {THREE.MeshLambertMaterialParameters & { baked?: boolean, local?: boolean | number, lamp?: boolean, paint?: boolean, wet?: boolean, leaf?: boolean, mirror?: boolean, crush?: any, skin?: string | false }} params
 */
export function psxLambert(params = {}) {
  const { baked, local, lamp, paint, wet, leaf, mirror, crush, skin, ...rest } = params;
  return patchPsx(new THREE.MeshLambertMaterial(rest), { baked, local, lamp, paint, wet, leaf, mirror, crush, skin });
}

/**
 * Phong material with the PSX patch, for car paint, glass and chrome.
 * @param {THREE.MeshPhongMaterialParameters & { baked?: boolean, local?: boolean | number, lamp?: boolean, paint?: boolean, gloss?: number, wheels?: boolean, crush?: any, skin?: string | false }} params
 */
export function psxPhong(params = {}) {
  const { baked, local, lamp, paint, gloss, wheels, crush, skin, ...rest } = params;
  return patchPsx(new THREE.MeshPhongMaterial(rest), { baked, local, lamp, paint, gloss, wheels, crush, skin });
}

/**
 * Unlit material with the PSX patch, for signs, lamps and anything that glows. `lit` marks a light
 * that goes out by day.
 * @param {THREE.MeshBasicMaterialParameters & { lit?: boolean, crush?: any }} params
 */
export function psxBasic(params = {}) {
  const { lit, crush, ...rest } = params;
  return patchPsx(new THREE.MeshBasicMaterial(rest), { lit, crush });
}

/**
 * One-pixel lines, fogged, for overhead wires: a wire is far thinner than a pixel at the low line
 * count, and as triangles it flickers in and out, where a line holds one pixel at any distance.
 * @param {THREE.LineBasicMaterialParameters} params
 */
export function psxLine(params = {}) {
  return new THREE.LineBasicMaterial({ fog: true, ...params });
}

/**
 * Additive camera-facing flares for lamps that should read from a distance: traffic head and
 * tail lights. One quad per instance; the instance matrix gives the center and the size (its x
 * scale), `instanceColor` the color and `aDir` the way the lamp faces, so a headlight flares from
 * the front and shrinks to a dot from the side. They fade out toward the fog distance `far`.
 * @param {THREE.Texture} map a radial glow
 * @param {number} far
 */
export function psxFlare(map, far) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uFar: { value: far }, uLamp: psxUniforms.uLamp },
    vertexShader: /* glsl */ `
      uniform float uFar;
      uniform float uLamp;
      attribute vec3 aDir;
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float size = length(instanceMatrix[0].xyz);
        vec3 toCam = cameraPosition - center;
        float dist = length(toCam);
        float facing = smoothstep(-0.15, 0.55, dot(toCam / max(dist, 0.001), aDir));
        float fade = 1.0 - smoothstep(uFar * 0.55, uFar, dist);
        vec4 mv = viewMatrix * vec4(center, 1.0);
        mv.xy += position.xy * size * (0.35 + 0.65 * facing) * (1.0 + dist * 0.012);
        // Drawn a little nearer along its own rays, so the road does not cut the glow off in a straight line.
        mv.xyz *= max(0.3, 1.0 - size * 1.2 / max(dist, 0.001));
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vTint = instanceColor * (0.25 + 0.75 * facing) * fade * (0.3 + 0.7 * uLamp);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        gl_FragColor = vec4(vTint * texture2D(map, vUv).r, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}
