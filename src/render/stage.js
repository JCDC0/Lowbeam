/**
 * Renderer, multisampled scene target, bloom chain and the post pass.
 *
 * The scene renders into a 4x MSAA half-float target at native device resolution (or a cap of 1080
 * or 720, never below 720), or, for the pixel picture, at 540 lines or more. The post pass lays that out as
 * squares of canvas pixels: of about 360 lines near the camera and in the sky, of all it has in the distance and
 * wherever something near ends, and draws a fine line where the depth jumps. A half-res bright pass, four 13-tap halvings and four 3x3 tent
 * upsamples build the glow when enabled. The post pass applies radial speed blur, exposure, glow,
 * an ACES filmic shoulder anchored so 0.18 stays 0.18, saturation, luminance-neutral split tone,
 * contrast round 0.18, sRGB, vignette and half-step 8-bit noise (1/510) to prevent sky banding.
 */

import * as THREE from 'three';
import { psxUniforms } from './psx.js';
import { NIGHT_GRADE } from './daylight.js';
import { DEFAULT_CHOICE, farScale, pixelScale, renderLines, savedChoice } from './resolution.js';
import { MAX_TORN } from './torn.js';
import { MAX_WARPS } from './warp.js';

const BLOOM_DOWNSAMPLES = 4;
/** Input scale so the fitted ACES curve maps 0.18 middle grey back to 0.18 while highlights reach 1. */
const FILMIC_MID_SCALE = 0.7231708;

const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
varying vec2 vUv;

void main() {
  vec3 c = clamp(texture2D(tSrc, vUv).rgb, vec3(0.0), vec3(64.0));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float threshold = 0.8;
  float knee = 0.3;
  float soft = clamp(l - threshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 0.00001);
  float contrib = max(soft, l - threshold) / max(l, 0.00001);
  gl_FragColor = vec4(c * contrib, 1.0);
}
`;

const DOWN_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;

void main() {
  vec3 a = texture2D(tSrc, vUv + uTexel * vec2(-2.0, 2.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + uTexel * vec2(0.0, 2.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(2.0, 2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + uTexel * vec2(-2.0, 0.0)).rgb;
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + uTexel * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + uTexel * vec2(-2.0, -2.0)).rgb;
  vec3 h = texture2D(tSrc, vUv + uTexel * vec2(0.0, -2.0)).rgb;
  vec3 i = texture2D(tSrc, vUv + uTexel * vec2(2.0, -2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  vec3 k = texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  vec3 m = texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  vec3 res = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(res, 1.0);
}
`;

const UP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tBase;
uniform sampler2D tLow;
uniform vec2 uTexel;
varying vec2 vUv;

void main() {
  vec3 tent =
    texture2D(tLow, vUv + uTexel * vec2(-1.0, 1.0)).rgb +
    texture2D(tLow, vUv + uTexel * vec2(0.0, 1.0)).rgb * 2.0 +
    texture2D(tLow, vUv + uTexel * vec2(1.0, 1.0)).rgb +
    texture2D(tLow, vUv + uTexel * vec2(-1.0, 0.0)).rgb * 2.0 +
    texture2D(tLow, vUv).rgb * 4.0 +
    texture2D(tLow, vUv + uTexel * vec2(1.0, 0.0)).rgb * 2.0 +
    texture2D(tLow, vUv + uTexel * vec2(-1.0, -1.0)).rgb +
    texture2D(tLow, vUv + uTexel * vec2(0.0, -1.0)).rgb * 2.0 +
    texture2D(tLow, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  vec3 base = texture2D(tBase, vUv).rgb;
  gl_FragColor = vec4(base + (tent / 16.0) * 0.7, 1.0);
}
`;

/** Meters from the camera at which the small squares begin, and over how many they come in. */
const FAR_FROM = 26;
const FAR_WAVER = 14;

export const POST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tBloom;
uniform vec2 uRes;
uniform float uPixel;
uniform float uFine;
uniform vec2 uSpan;
uniform vec2 uClip;
uniform sampler2D tDepth;
uniform float uFade;
uniform float uVig;
uniform float uBlur;
uniform float uMotion;
uniform mat4 uWas;
uniform float uCarMask;
uniform float uLens;
uniform int uWarpN;
uniform vec4 uWarpAt[${MAX_WARPS}];
uniform vec4 uWarpHow[${MAX_WARPS}];
uniform int uTornN;
uniform vec4 uTornAt[${MAX_TORN}];
uniform vec4 uTornTo[${MAX_TORN}];
uniform vec3 uTornTint[${MAX_TORN}];
uniform vec4 uTornAll;
uniform float uTornBeat;
uniform vec3 uEye;
uniform vec3 uRay0;
uniform vec3 uRayX;
uniform vec3 uRayY;
uniform float uExposure;
uniform float uBloom;
uniform float uSat;
uniform float uContrast;
uniform vec3 uGradeLow;
uniform vec3 uGradeHigh;
varying vec2 vUv;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 filmic(vec3 x) {
  vec3 s = max(x, vec3(0.0)) * ${FILMIC_MID_SCALE.toFixed(7)};
  return clamp((s * (2.51 * s + 0.03)) / (s * (2.43 * s + 0.59) + 0.14), 0.0, 1.0);
}

vec3 toSRGB(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// A hit bulges the picture like a fisheye: the middle comes nearer, the corners stay where they are.
vec2 lens(vec2 uv) {
  vec2 q = uv - 0.5;
  return 0.5 + q * (1.0 - uLens * (1.0 - dot(q, q) * 2.0));
}

/** The middle of the square of that many canvas pixels this one lies in, so that everything below comes out the same all over it. */
vec2 square(float size) {
  return (floor(gl_FragCoord.xy / size) + 0.5) * size / uSpan;
}

/** Meters to what is seen there; the sky is beyond the far plane. */
float meters(vec2 at) {
  float d = texture2D(tDepth, at).r;
  return d > 0.99999 ? 1e6 : uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
}

/** 0 for near things, 2 for the sky, which both have big squares, 1 for the distance. The step wavers from square to square, or it would be a line on the road. */
float layer(float m, float waver) {
  return m > 9e5 ? 2.0 : step(${FAR_FROM.toFixed(1)} + waver * ${FAR_WAVER.toFixed(1)}, m);
}

/** The bright edge of pressed air a little ahead of a front, and the thin dark air behind it; 0 is the front itself. */
float crestAt(float ed) {
  float e = (ed - 0.75) * 3.4;
  return exp(-e * e);
}
float wakeAt(float ed) {
  return smoothstep(-2.4, -0.7, ed) * (1.0 - smoothstep(-0.7, 0.45, ed));
}

float chance(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

/** How broken the picture is here (a), in what color, and how far (a share of the width) its strips may slip: all of it, or the balls and lines of interference in the air. */
vec4 tornHere(float unit, out float slip) {
  vec4 torn = vec4(uTornAll.rgb, uTornAll.a);
  slip = 0.09;
  if (uTornN == 0) return torn;
  // In blocks: its edge is no circle.
  vec2 size = vec2(5.0, 2.0) * unit;
  vec2 block = floor(gl_FragCoord.xy / size);
  vec2 mid = lens((block + 0.5) * size / uSpan);
  vec3 look = uRay0 + mid.x * uRayX + mid.y * uRayY;
  float len = length(look);
  look /= len;
  float seen = min(meters(mid), 1e5) * len;
  float ragged = chance(block + uTornBeat) - 0.5;
  for (int i = 0; i < ${MAX_TORN}; i++) {
    if (i >= uTornN) break;
    // The nearest that the ray and the line (of no length, for a ball) come to each other.
    float r = uTornAt[i].w;
    vec3 v = uTornTo[i].xyz - uTornAt[i].xyz;
    vec3 w = uEye - uTornAt[i].xyz;
    float b = dot(look, v);
    float c = dot(v, v);
    float d = dot(look, w);
    // From far off a ball is wider, or nobody would see it.
    if (c < 0.0001) r *= max(1.0, length(w) * (0.03 + 0.035 * uTornTo[i].w));
    float t = c > 0.0001 ? clamp((dot(v, w) - b * d) / max(c - b * b, 0.0001), 0.0, 1.0) : 0.0;
    float s = max(b * t - d, 0.0);
    float off = length(w + look * s - v * t) / r + ragged * 0.4;
    if (off > 1.0 || s - r > seen) continue;
    float k = uTornTo[i].w * smoothstep(1.0, 0.75, off);
    // One round the eye itself would hide the road.
    if (c < 0.0001) k *= mix(0.25, 1.0, smoothstep(0.7, 1.8, length(w) / r));
    if (k > torn.a) {
      torn = vec4(uTornTint[i], k);
      slip = min(0.8 * r / (max(s, r) * length(uRayX)), 0.12);
    }
  }
  return torn;
}

void main() {
  vec2 uv = vUv;
  vec2 at = lens(uv);
  float rim = 0.0;
  float far = 0.0;
  if (uPixel > 0.5) {
    vec2 big = square(uPixel);
    vec2 small = square(uFine);
    vec2 atSmall = lens(small);
    float m = meters(atSmall);
    float waver = ign(floor(gl_FragCoord.xy / uPixel) * 1.7);
    float mine = layer(m, waver);
    // A big square only where all of it is the same layer as this spot: what is near ends on a fine edge.
    bool whole = mine != 1.0 && layer(meters(lens(big)), waver) == mine;
    uv = whole ? big : small;
    at = lens(uv);
    if (mine == 1.0) {
      // 1 / depth runs straight over anything flat, so only a jump in depth bends it: the ground gets no lines.
      vec2 e = uFine / uSpan;
      float w = 1.0 / m;
      float bend = 4.0 * w - 1.0 / meters(atSmall + vec2(e.x, 0.0)) - 1.0 / meters(atSmall - vec2(e.x, 0.0)) - 1.0 / meters(atSmall + vec2(0.0, e.y)) - 1.0 / meters(atSmall - vec2(0.0, e.y));
      far = smoothstep(${FAR_FROM.toFixed(1)}, ${(80).toFixed(1)}, m) * (1.0 - smoothstep(500.0, 900.0, m));
      rim = smoothstep(0.08, 0.35, bend * m) * far;
    }
  }
  vec3 lin;
  vec3 gleam = vec3(0.0);
  float shade = 1.0;
  vec4 torn = vec4(0.0);
  float unit = max(uPixel, uSpan.y / 240.0);
  if (uTornN > 0 || uTornAll.a > 0.0) {
    float slip;
    torn = tornHere(unit, slip);
    if (torn.a > 0.01) {
      // Strips of two heights slip to the side, more of them and further the more it is broken.
      float broad = floor(gl_FragCoord.y / (unit * 9.0));
      float thin = floor(gl_FragCoord.y / (unit * 2.0));
      float go = (chance(vec2(broad, uTornBeat)) - 0.5) * step(chance(vec2(broad + 31.0, uTornBeat)), torn.a * 0.75);
      go += (chance(vec2(thin, uTornBeat + 7.0)) - 0.5) * step(chance(vec2(thin + 17.0, uTornBeat)), torn.a * 0.45);
      at.x = clamp(1.0 - abs(1.0 - abs(at.x + go * 2.0 * slip * torn.a)), 0.001, 0.999);
    }
  }
  if (uWarpN > 0) {
    float wm = meters(at);
    float dist = wm > 9e5 ? 400.0 : wm;
    vec3 ray = uRay0 + at.x * uRayX + at.y * uRayY;
    float rayLen = max(length(ray), 0.0001);
    vec3 rayDir = ray / rayLen;
    vec3 p = uEye + ray * dist;
    vec3 fwd = uRay0 + 0.5 * uRayX + 0.5 * uRayY;
    float rx2 = max(dot(uRayX, uRayX), 0.0001);
    float ry2 = max(dot(uRayY, uRayY), 0.0001);
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 shift = vec2(0.0);
    vec2 chroma = vec2(0.0);
    vec2 glance = vec2(0.0);
    float crest = 0.0;
    float wake = 0.0;
    for (int i = 0; i < ${MAX_WARPS}; i++) {
      if (i >= uWarpN) break;
      vec3 center = uWarpAt[i].xyz;
      float r = uWarpAt[i].w;
      float w = max(uWarpHow[i].x, 0.001);
      // Where the front meets what is seen here, stands in the air before it, or (from within) runs away over the road: k is how much it bends there.
      float light = uWarpHow[i].w;
      float ed = (distance(p, center) - r) / w;
      float k = exp(-ed * ed);
      float c = crestAt(ed);
      float dark = wakeAt(ed);
      vec3 toC = center - uEye;
      float cz = dot(toC, fwd);
      float along = dot(toC, rayDir);
      float reach = dist * rayLen;
      // Never behind the eye: with the center beside the camera the picture would tear where the nearest point of the ray gets there.
      float proj = max(along, 0.0);
      if (proj < reach) {
        float b = (length(toC - rayDir * proj) - r) / w;
        k = max(k, 0.85 * exp(-b * b));
        c = max(c, crestAt(b));
        dark = max(dark, wakeAt(b));
      }
      // Seen from within, the front is a low wall of pressed air: where the ray leaves the ball, and how high over the road.
      float room = r * r - dot(toC, toC);
      if (room > 0.0) {
        float leave = along + sqrt(room + along * along);
        float high = (uEye.y + rayDir.y * leave - center.y) / (1.2 + 0.09 * r);
        float wall = 0.9 * exp(-high * high) * step(-0.2, high) * step(leave, reach);
        k = max(k, wall);
        c = max(c, wall * crestAt(high * 1.1));
      }
      vec2 cUv = cz > 0.01 ? vec2(0.5 + dot(toC, uRayX) / (rx2 * cz), 0.5 + dot(toC, uRayY) / (ry2 * cz)) : vec2(0.5);
      vec2 delta = (at - cUv) * vec2(aspect, 1.0);
      float dl = length(delta);
      // Round its own middle it would pinch the picture to a point.
      vec2 dir = dl > 0.0001 ? (delta / dl) / vec2(aspect, 1.0) * smoothstep(0.0, cz <= 0.01 ? 0.3 : 0.05, dl) : vec2(0.0);
      // Never past the middle, or the picture would fold over itself.
      shift += dir * max(uWarpHow[i].y * k, -0.55 * dl);
      // What stands in the middle, the car it comes from, keeps its colors.
      chroma += dir * max(uWarpHow[i].z * k, -0.06 * dl) * smoothstep(3.0, 8.0, distance(p, center));
      crest += light * c;
      glance += dir * (light * c);
      wake += light * dark;
    }
    // Several at once, or one that starts at the camera, stay within what the eye can follow.
    shift *= min(1.0, 0.08 / max(length(shift), 0.0001));
    chroma *= min(1.0, 0.008 / max(length(chroma), 0.0001));
    // The outline of a far thing was found where it stood before.
    rim *= 1.0 - smoothstep(0.0, 0.004, length(shift));
    // Past the picture's edge it goes back in: the last row alone would smear.
    vec2 from = at;
    at = clamp(1.0 - abs(1.0 - abs(at + shift)), vec2(0.001), vec2(0.999));
    lin = texture2D(tColor, at).rgb;
    if (length(chroma) > 0.0005) {
      lin.r = texture2D(tColor, clamp(at + chroma, vec2(0.001), vec2(0.999))).r;
      lin.b = texture2D(tColor, clamp(at - chroma, vec2(0.001), vec2(0.999))).b;
    }
    // Pressed air is a lens: its edge gathers the light of all that is round it, and what is behind the edge goes without.
    crest = min(crest, 1.2);
    if (crest > 0.01) {
      vec2 there = clamp(1.0 - abs(1.0 - abs(from + glance * 0.10)), vec2(0.001), vec2(0.999));
      vec2 back = clamp(1.0 - abs(1.0 - abs(from - glance * 0.16)), vec2(0.001), vec2(0.999));
      vec3 bent = min(max(texture2D(tColor, there).rgb, texture2D(tColor, back).rgb), vec3(1.5));
      gleam = crest * (lin * 1.4 + bent * 0.8 + texture2D(tBloom, from).rgb * 0.8 * step(0.001, uBloom));
    }
    shade = 1.0 - 0.6 * min(wake, 1.0);
  } else {
    lin = texture2D(tColor, at).rgb;
  }
  if (far > 0.0) {
    // What little there is of a far thing stands out from what is round it.
    vec2 e = uFine / uSpan;
    vec3 round4 = (texture2D(tColor, at + vec2(e.x, 0.0)).rgb + texture2D(tColor, at - vec2(e.x, 0.0)).rgb + texture2D(tColor, at + vec2(0.0, e.y)).rgb + texture2D(tColor, at - vec2(0.0, e.y)).rgb) * 0.25;
    lin = max(lin * 0.5, lin + (lin - round4) * 0.55 * far);
    lin *= 1.0 - 0.45 * rim;
  }
  if (uMotion > 0.001) {
    // Where this point stood a frame ago: what goes by smears a little, what goes along with the camera does not.
    float z = meters(at);
    vec4 was = uWas * vec4(uEye + (uRay0 + uRayX * at.x + uRayY * at.y) * z, 1.0);
    vec2 step4 = (at - (was.xy / max(was.w, 0.01) * 0.5 + 0.5)) * uMotion;
    step4 *= min(1.0, 0.014 / max(length(step4), 0.00001)) * 0.25;
    if (uCarMask > 0.5) step4 *= smoothstep(1.0, 1.45, length((at - vec2(0.5, 0.33)) / vec2(0.16, 0.14)));
    if (length(step4) > 0.0002) lin = (lin * 2.0 + texture2D(tColor, at - step4).rgb + texture2D(tColor, at - step4 * 2.0).rgb + texture2D(tColor, at - step4 * 3.0).rgb) / 5.0;
  }
  if (uBlur > 0.001) {
    vec2 dir = at - vec2(0.5, 0.45);
    float b = uBlur * smoothstep(0.12, 0.38, length(dir));
    if (uCarMask > 0.5) {
      vec2 e = (at - vec2(0.5, 0.33)) / vec2(0.16, 0.14);
      b *= smoothstep(1.0, 1.45, length(e));
    }
    if (b > 0.001) {
      vec3 acc = lin;
      for (int i = 1; i < 8; i++) acc += texture2D(tColor, at - dir * (float(i) / 7.0) * b * 0.045).rgb;
      lin = acc / 8.0;
    }
  }
  // After the speed blur, which would smear the light of a front away.
  lin = (lin + gleam / (1.0 + 2.5 * dot(lin, LUMA))) * shade;
  if (torn.a > 0.01) {
    vec2 split = vec2(3.0 * unit * torn.a / uSpan.x, 0.0);
    lin.r = mix(lin.r, texture2D(tColor, clamp(at + split, vec2(0.001), vec2(0.999))).r, torn.a);
    lin.b = mix(lin.b, texture2D(tColor, clamp(at - split, vec2(0.001), vec2(0.999))).b, torn.a);
    lin = mix(lin, dot(lin, LUMA) * (0.25 + torn.rgb), min(1.0, torn.a * 1.2));
    // Long streaks are lost, and lines of noise run through it, as bright by day as by night.
    float line = floor(gl_FragCoord.y / unit);
    float row = chance(vec2(floor(line / 2.0), uTornBeat + 5.0));
    float lost = floor(gl_FragCoord.x / (unit * (14.0 + 60.0 * row)) + row * 9.0);
    lin *= 1.0 - 0.7 * step(chance(vec2(lost, row * 91.0)), torn.a * 0.3);
    float grain = chance(vec2(floor(gl_FragCoord.x / (unit * 2.0)) + uTornBeat * 3.0, line));
    lin += torn.rgb * step(chance(vec2(line, uTornBeat + 3.0)), torn.a * 0.24) * step(0.4, grain) * grain * 0.5 / uExposure;
  }
  lin *= uExposure;
  if (uBloom > 0.001) lin += texture2D(tBloom, at).rgb * uBloom;
  lin = filmic(lin);
  float satL = dot(lin, LUMA);
  lin = max(vec3(0.0), mix(vec3(satL), lin, uSat));
  float toneT = clamp(dot(lin, LUMA) / 0.6, 0.0, 1.0);
  lin *= mix(uGradeLow, uGradeHigh, toneT);
  // In stops round middle grey: a straight line would push a night's darks to black.
  lin = 0.18 * pow(lin / 0.18, vec3(uContrast));
  vec3 c = toSRGB(lin);
  if (uVig > 0.001) {
    vec2 d = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
    c *= 1.0 - uVig * 0.78 * smoothstep(0.3, 0.98, length(d));
  }
  c = clamp(c + (ign(gl_FragCoord.xy) * 2.0 - 1.0) / 510.0, 0.0, 1.0);
  c *= uFade;
  gl_FragColor = vec4(c, 1.0);
}
`;

/** @param {number} w @param {number} h */
function makeBloomTarget(w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    type: THREE.HalfFloatType,
  });
  rt.texture.wrapS = THREE.ClampToEdgeWrapping;
  rt.texture.wrapT = THREE.ClampToEdgeWrapping;
  return rt;
}

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 4 / 3, 0.25, 3400);

  const target = new THREE.WebGLRenderTarget(320, 240, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    type: THREE.HalfFloatType,
    samples: 4,
  });
  target.depthTexture = new THREE.DepthTexture(320, 240, THREE.UnsignedIntType);

  const bloom = Array.from({ length: BLOOM_DOWNSAMPLES + 1 }, () => makeBloomTarget(160, 120));
  const up = Array.from({ length: BLOOM_DOWNSAMPLES }, () => makeBloomTarget(160, 120));

  const brightMat = new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: BRIGHT_FRAG,
    uniforms: { tSrc: { value: target.texture } },
    depthTest: false,
    depthWrite: false,
  });
  const downMats = Array.from({ length: BLOOM_DOWNSAMPLES }, (_, i) => new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: DOWN_FRAG,
    uniforms: { tSrc: { value: bloom[i].texture }, uTexel: { value: new THREE.Vector2(1 / 160, 1 / 120) } },
    depthTest: false,
    depthWrite: false,
  }));
  const upMats = Array.from({ length: BLOOM_DOWNSAMPLES }, (_, i) => new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: UP_FRAG,
    uniforms: {
      tBase: { value: bloom[i].texture },
      tLow: { value: (i === BLOOM_DOWNSAMPLES - 1 ? bloom[BLOOM_DOWNSAMPLES] : up[i + 1]).texture },
      uTexel: { value: new THREE.Vector2(1 / 160, 1 / 120) },
    },
    depthTest: false,
    depthWrite: false,
  }));

  let bloomStrength = NIGHT_GRADE.bloom;
  /** The motion blur's share of a frame, and the last frame's camera. */
  let motion = 0;
  const was = new THREE.Matrix4();
  const wasAt = new THREE.Vector3();
  const post = new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: POST_FRAG,
    uniforms: {
      tColor: { value: target.texture },
      tBloom: { value: up[0].texture },
      uRes: { value: new THREE.Vector2(320, 240) },
      uPixel: { value: 0 },
      uFine: { value: 1 },
      uSpan: { value: new THREE.Vector2(320, 240) },
      uClip: { value: new THREE.Vector2(camera.near, camera.far) },
      tDepth: { value: target.depthTexture },
      uFade: { value: 1 },
      uVig: { value: 0 },
      uBlur: { value: 0 },
      uMotion: { value: 0 },
      uWas: { value: new THREE.Matrix4() },
      uCarMask: { value: 0 },
      uLens: { value: 0 },
      uWarpN: { value: 0 },
      uWarpAt: { value: Array.from({ length: MAX_WARPS }, () => new THREE.Vector4()) },
      uWarpHow: { value: Array.from({ length: MAX_WARPS }, () => new THREE.Vector4()) },
      uTornN: { value: 0 },
      uTornAt: { value: Array.from({ length: MAX_TORN }, () => new THREE.Vector4()) },
      uTornTo: { value: Array.from({ length: MAX_TORN }, () => new THREE.Vector4()) },
      uTornTint: { value: Array.from({ length: MAX_TORN }, () => new THREE.Vector3()) },
      uTornAll: { value: new THREE.Vector4(0, 0, 0, 0) },
      uTornBeat: { value: 0 },
      uEye: { value: new THREE.Vector3() },
      uRay0: { value: new THREE.Vector3() },
      uRayX: { value: new THREE.Vector3() },
      uRayY: { value: new THREE.Vector3() },
      uExposure: { value: NIGHT_GRADE.exposure },
      uBloom: { value: bloomStrength },
      uSat: { value: NIGHT_GRADE.sat },
      uContrast: { value: NIGHT_GRADE.contrast },
      uGradeLow: { value: new THREE.Vector3(...NIGHT_GRADE.low) },
      uGradeHigh: { value: new THREE.Vector3(...NIGHT_GRADE.high) },
    },
    depthTest: false,
    depthWrite: false,
  });

  const postScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /** @type {{ lines: import('./resolution.js').RenderChoice, pixels: boolean, glow: boolean }} */
  const settings = { lines: DEFAULT_CHOICE, pixels: false, glow: true };

  function resize() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const cw = Math.max(1, Math.round(w * dpr));
    const ch = Math.max(1, Math.round(h * dpr));
    renderer.setSize(cw, ch, false);
    const pixel = settings.pixels ? pixelScale(ch) : 0;
    const fine = farScale(ch);
    const th = pixel ? Math.ceil(ch / fine) : renderLines(settings.lines, h, dpr);
    const tw = pixel ? Math.ceil(cw / fine) : Math.max(1, Math.round((th * cw) / ch));
    target.setSize(tw, th);
    // From the full height when that is low already, or the glow would swell to three times its size.
    let bw = pixel ? Math.ceil(cw / pixel) : Math.max(1, Math.floor(tw / 2));
    let bh = pixel ? Math.ceil(ch / pixel) : Math.max(1, Math.floor(th / 2));
    let prevW = bw;
    let prevH = bh;
    for (let i = 0; i < bloom.length; i++) {
      bloom[i].setSize(bw, bh);
      if (i < up.length) up[i].setSize(bw, bh);
      if (i > 0) downMats[i - 1].uniforms.uTexel.value.set(1 / prevW, 1 / prevH);
      prevW = bw;
      prevH = bh;
      bw = Math.max(1, Math.floor(bw / 2));
      bh = Math.max(1, Math.floor(bh / 2));
    }
    for (let i = upMats.length - 1; i >= 0; i--) {
      upMats[i].uniforms.uTexel.value.set(1 / bloom[i + 1].width, 1 / bloom[i + 1].height);
    }
    post.uniforms.uRes.value.set(tw, th);
    post.uniforms.uPixel.value = pixel;
    post.uniforms.uFine.value = fine;
    post.uniforms.uSpan.value.set(tw * fine, th * fine);
    psxUniforms.uLines.value = th;
    camera.aspect = pixel ? tw / th : cw / ch;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  // The world's meshes live on the graphics card only (`leaveToCard` in world.js): after a lost context the page starts over.
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  resize();

  /** @param {{ lines?: import('./resolution.js').RenderChoice | number, pixels?: boolean, glow?: boolean }} s */
  function configure(s) {
    let needResize = false;
    if (s.lines !== undefined) {
      settings.lines = savedChoice(s.lines);
      needResize = true;
    }
    if (s.pixels !== undefined && Boolean(s.pixels) !== settings.pixels) {
      settings.pixels = Boolean(s.pixels);
      psxUniforms.uBlocky.value = settings.pixels ? 1 : 0;
      needResize = true;
    }
    if (s.glow !== undefined) settings.glow = Boolean(s.glow);
    post.uniforms.uBloom.value = settings.glow ? bloomStrength : 0;
    if (needResize) resize();
  }

  /**
   * The color grade for the next frames, produced by `skyLook` in `render/daylight.js`.
   * @param {import('./daylight.js').Grade} grade
   */
  function setGrade(grade) {
    if (!grade) return;
    bloomStrength = grade.bloom;
    post.uniforms.uExposure.value = grade.exposure;
    post.uniforms.uBloom.value = settings.glow ? bloomStrength : 0;
    post.uniforms.uSat.value = grade.sat;
    post.uniforms.uContrast.value = grade.contrast;
    post.uniforms.uGradeLow.value.set(grade.low[0], grade.low[1], grade.low[2]);
    post.uniforms.uGradeHigh.value.set(grade.high[0], grade.high[1], grade.high[2]);
  }

  /** @type {[THREE.Scene, THREE.Camera]} */
  let last = [scene, camera];

  /** @param {THREE.Scene} [sc] @param {THREE.Camera} [cam] */
  function render(sc = scene, cam = camera) {
    last = [sc, cam];
    const lensed = /** @type {THREE.PerspectiveCamera} */ (cam);
    post.uniforms.uClip.value.set(lensed.near, lensed.far);
    lensed.updateMatrixWorld();
    const e = lensed.matrixWorld.elements;
    // A camera that jumped has no way behind it.
    const jumped = Math.hypot(e[12] - wasAt.x, e[13] - wasAt.y, e[14] - wasAt.z) > 6;
    wasAt.set(e[12], e[13], e[14]);
    post.uniforms.uMotion.value = jumped ? 0 : motion;
    post.uniforms.uWas.value.copy(was);
    was.multiplyMatrices(lensed.projectionMatrix, lensed.matrixWorldInverse);
    if (post.uniforms.uWarpN.value > 0 || post.uniforms.uTornN.value > 0 || motion > 0) {
      const rx = e[0], ry = e[1], rz = e[2];
      const ux = e[4], uy = e[5], uz = e[6];
      const fx = -e[8], fy = -e[9], fz = -e[10];
      const tanY = Math.tan(THREE.MathUtils.degToRad(lensed.fov * 0.5)) / (lensed.zoom || 1);
      const tanX = tanY * lensed.aspect;
      post.uniforms.uEye.value.set(e[12], e[13], e[14]);
      post.uniforms.uRay0.value.set(fx - rx * tanX - ux * tanY, fy - ry * tanX - uy * tanY, fz - rz * tanX - uz * tanY);
      post.uniforms.uRayX.value.set(rx * 2 * tanX, ry * 2 * tanX, rz * 2 * tanX);
      post.uniforms.uRayY.value.set(ux * 2 * tanY, uy * 2 * tanY, uz * 2 * tanY);
    }
    renderer.setRenderTarget(target);
    renderer.render(sc, cam);
    if (settings.glow && bloomStrength > 0.001) {
      quad.material = brightMat;
      renderer.setRenderTarget(bloom[0]);
      renderer.render(postScene, postCam);
      for (let i = 0; i < downMats.length; i++) {
        quad.material = downMats[i];
        renderer.setRenderTarget(bloom[i + 1]);
        renderer.render(postScene, postCam);
      }
      for (let i = upMats.length - 1; i >= 0; i--) {
        quad.material = upMats[i];
        renderer.setRenderTarget(up[i]);
        renderer.render(postScene, postCam);
      }
      quad.material = post;
    }
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  /**
   * Renders the last drawn scene again and posts it to the dev server, which writes
   * tools/shots/<name>.png.
   * @param {string} name
   */
  async function shot(name = 'shot') {
    render(...last);
    const data = canvas.toDataURL('image/png');
    const res = await fetch('/__shot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, data, png: true }),
    });
    return res.json();
  }

  /**
   * The speed effects for the next frames (`ui/screen-fx.js` decides them). `blur` runs 0 to 1
   * normally and up to 1.5 while nitrous is on; `carMask` keeps the car sharp in chase and car views.
   * `lens` is the bulge of a hit (`render/impact.js`).
   * @param {{ vignette: number, blur: number, carMask?: boolean | number, lens?: number, motion?: number }} fx
   */
  function setSpeedFx(fx) {
    post.uniforms.uVig.value = fx.vignette;
    post.uniforms.uBlur.value = fx.blur;
    motion = fx.motion ?? 0;
    post.uniforms.uCarMask.value = fx.carMask ? 1 : 0;
    post.uniforms.uLens.value = fx.lens ?? 0;
  }

  /**
   * Fills the screen-warp shader uniforms from the active `Warps.list`.
   * @param {readonly import('./warp.js').WarpItem[] | null | undefined} list
   */
  function setWarps(list) {
    const n = list ? Math.min(MAX_WARPS, list.length) : 0;
    post.uniforms.uWarpN.value = n;
    const atArr = post.uniforms.uWarpAt.value;
    const howArr = post.uniforms.uWarpHow.value;
    for (let i = 0; i < n; i++) {
      const w = list[i];
      atArr[i].set(w.x, w.y, w.z, w.r);
      howArr[i].set(w.width, w.push, w.split, w.light);
    }
  }

  /** Where the picture is broken (`torn.js`); null for nowhere. @param {import('./torn.js').Torn | null} torn */
  function setTorn(torn) {
    const u = post.uniforms;
    const n = torn ? Math.min(MAX_TORN, torn.list.length) : 0;
    u.uTornN.value = n;
    u.uTornAll.value.w = torn ? torn.whole : 0;
    if (!torn) return;
    u.uTornBeat.value = torn.beat;
    u.uTornAll.value.set(torn.tint[0], torn.tint[1], torn.tint[2], torn.whole);
    for (let i = 0; i < n; i++) {
      const t = torn.list[i];
      u.uTornAt.value[i].set(t.x, t.y, t.z, t.r);
      u.uTornTo.value[i].set(t.bx, t.by, t.bz, t.power);
      u.uTornTint.value[i].set(t.tint[0], t.tint[1], t.tint[2]);
    }
  }

  return { renderer, scene, camera, target, post, render, resize, configure, shot, settings, setSpeedFx, setGrade, setWarps, setTorn };
}
