/**
 * Meshes for Route 1: the median barrier and guard rails in 180 m chunks (so they can be
 * culled like the road), and the toll plazas, after the Shuto Expressway's (Oi): a canopy with a
 * glass and blue fascia, red fins, lit lane signs (ETC専用, ETC/一般, 一般) and signals, chevron
 * boards over the islands, booths on islands with striped cushions, light masts on the median and
 * the ETC lanes painted blue. The sign gantries before the exits are in build-gantries.js.
 */

import * as THREE from 'three';
import { MeshBuilder } from '../render/builder.js';
import { psxBasic, psxLambert } from '../render/psx.js';
import { bakeGeometry } from '../render/bake.js';
import { barrierConcreteTexture, canvasTexture, concreteTexture, drawWornPaint, makeCanvas } from '../render/textures.js';
import { BARRIER, PLAZA_PARTS, RAIL } from './highway.js';
import { AREA_JP, PLAZA_ISLAND } from './layout.js';
import { FONT, heavyText } from '../render/fonts.js';
import { buildGantries } from './build-gantries.js';
import { taperedPost } from './fittings.js';

const CANOPY_Y = 5.9;
/** W-beam cross-section from bottom to top: [offsetTowardBack, y], 6 points. */
const W_BEAM = /** @type {const} */ ([
  [0.015, 0.55],
  [-0.045, 0.61],
  [0.012, 0.705],
  [-0.045, 0.8],
  [0.015, 0.85],
  [0.032, 0.86],
]);
const W_SHADE = [0x9ea6ac, 0xb8c0c6, 0x7c848a, 0xb8c0c6, 0xaab2b8];

/** How far barriers and posts go below the road's edge: the ground beside it lies up to 0.4 m lower, and they hung in the air. */
const FOOT = 0.45;
const _slant = new THREE.Matrix4();
const _shear = new THREE.Matrix4();
/** Where a piece of barrier or rail stands, climbing with its road. @param {import('./highway.js').Segment} s */
const slant = (s) => _slant.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z).multiply(_shear.makeShear(0, 0, 0, 0, 0, s.rise ?? 0));

/**
 * @param {ReturnType<typeof import('./highway.js').placeHighway>} highway
 * @param {import('../render/bake.js').LightGrid} grid
 */
export function buildHighway(highway, grid) {
  const group = new THREE.Group();
  group.name = 'highway';
  /** @type {{ mesh: THREE.Mesh, x: number, z: number }[]} */
  const chunks = [];
  group.userData.chunks = chunks;

  const concrete = psxLambert({ map: concreteTexture(), baked: true, side: THREE.DoubleSide, skin: 'stone' });
  const barrier = psxLambert({ map: barrierConcreteTexture(), vertexColors: true, baked: true, side: THREE.DoubleSide, skin: 'stone' });
  const steel = psxLambert({ color: 0xffffff, vertexColors: true, baked: true, side: THREE.DoubleSide, skin: 'metal' });
  const post = psxLambert({ color: 0x555a60, baked: true, skin: 'metal' });
  const mats = { c: concrete, barrier, steel, post };

  /** @type {Map<number, { b: MeshBuilder, x: number, z: number, n: number }>} */
  const builders = new Map();
  const of = (key, x, z) => {
    let e = builders.get(key);
    if (!e) builders.set(key, (e = { b: new MeshBuilder(), x: 0, z: 0, n: 0 }));
    e.x += x;
    e.z += z;
    e.n++;
    return e.b;
  };

  const { halfBase: hb, halfTop: ht, height: H } = BARRIER;
  /** New Jersey barrier profile, 6 points per side from bottom-left over the top to bottom-right. */
  const nj = /** @type {const} */ ([
    [-hb, -FOOT], [-hb, 0], [-hb, 0.08], [-0.19, 0.33], [-ht, 0.78], [-ht + 0.02, H],
    [ht - 0.02, H], [ht, 0.78], [0.19, 0.33], [hb, 0.08], [hb, 0], [hb, -FOOT],
  ]);
  /** @param {MeshBuilder} b @param {number} z0 @param {number} z1 @param {number} pad @param {number} u0 @param {number} u1 */
  const drawNj = (b, z0, z1, pad, u0, u1) => {
    for (let i = 0; i < nj.length - 1; i++) {
      if (pad && (i === 0 || i === 10)) continue;
      const [x0, y0] = nj[i];
      const [x1, y1] = nj[i + 1];
      const s0 = x0 < 0 ? -1 : x0 > 0 ? 1 : 0;
      const s1 = x1 < 0 ? -1 : x1 > 0 ? 1 : 0;
      const px0 = x0 + s0 * pad;
      const py0 = y0 + (y0 >= H - 0.01 ? pad : 0);
      const px1 = x1 + s1 * pad;
      const py1 = y1 + (y1 >= H - 0.01 ? pad : 0);
      b.quad('barrier', [px0, py0, z0], [px0, py0, z1], [px1, py1, z1], [px1, py1, z0], [u0, i / 11, u1, (i + 1) / 11]);
    }
  };
  let runDist = 0;
  let prevB = null;
  for (const s of highway.barrier) {
    if (!prevB || Math.hypot(s.x - prevB.x, s.z - prevB.z) > s.len * 1.6) runDist = 0;
    const b = of(s.chunk, s.x, s.z);
    const L = s.len / 2;
    b.pushMatrix(slant(s));
    b.setColor(0xffffff);
    drawNj(b, -L, L, 0, 0, s.len / 4);
    b.setColor(0x52524e);
    const firstJ = Math.ceil(runDist / 4) * 4;
    for (let jd = firstJ; jd < runDist + s.len; jd += 4) {
      const jz = -L + (jd - runDist);
      if (jz > -L + 0.05 && jz < L - 0.05) drawNj(b, jz - 0.025, jz + 0.025, 0.006, 0, 0.05);
    }
    b.setColor(0x282824);
    b.quad('barrier', [-hb - 0.008, 0.01, -0.24], [-hb - 0.008, 0.01, 0.24], [-hb - 0.008, 0.09, 0.24], [-hb - 0.008, 0.09, -0.24]);
    b.quad('barrier', [hb + 0.008, 0.01, 0.24], [hb + 0.008, 0.01, -0.24], [hb + 0.008, 0.09, -0.24], [hb + 0.008, 0.09, 0.24]);
    const firstR = Math.ceil(runDist / 12) * 12;
    for (let rd = firstR; rd < runDist + s.len; rd += 12) {
      const rz = -L + (rd - runDist);
      b.setColor(0xffb428);
      taperedPost(b, 'steel', 0, H, rz, H + 0.1, 0.055, 0.032, 4, { capTop: true, yaw: Math.PI / 4 });
    }
    b.setColor(0xffffff);
    b.pop();
    runDist += s.len;
    prevB = s;
  }
  /** @param {MeshBuilder} b @param {number} z0 @param {number} yS0 @param {number} z1 @param {number} yS1 @param {number} out */
  const wSpan = (b, z0, yS0, z1, yS1, out) => {
    for (let i = 0; i < W_BEAM.length - 1; i++) {
      const [ox0, y0] = W_BEAM[i];
      const [ox1, y1] = W_BEAM[i + 1];
      b.setColor(W_SHADE[i]);
      const p0a = [out * ox0, y0 * yS0, z0];
      const p0b = [out * ox0, y0 * yS1, z1];
      const p1b = [out * ox1, y1 * yS1, z1];
      const p1a = [out * ox1, y1 * yS0, z0];
      if (out >= 0) b.quad('steel', p0a, p0b, p1b, p1a);
      else b.quad('steel', p0b, p0a, p1a, p1b);
    }
  };
  /** @param {MeshBuilder} b @param {number} z @param {number} out @param {number} dir */
  const endCap = (b, z, out, dir) => {
    b.setColor(0xf2c51c);
    b.box('steel', out * 0.01, 0.075, z + dir * -0.1, 0.09, 0.15, 0.2, { top: true, bottom: false });
    b.setColor(0x1c1e22);
    b.box('steel', out * 0.01, 0.075, z + dir * -0.26, 0.094, 0.154, 0.12, { top: true, bottom: false });
  };
  for (const s of highway.rails) {
    const b = of(s.chunk + 100000, s.x, s.z);
    const L = s.len / 2;
    const out = s.outDir || 1;
    b.pushMatrix(slant(s));
    const ends = s.ends || 0;
    const rLen = ends === 3 ? Math.min(1.6, s.len * 0.35) : Math.min(4, s.len);
    const zFlat0 = ends & 1 ? -L + rLen : -L;
    const zFlat1 = ends & 2 ? L - rLen : L;
    if (zFlat1 > zFlat0 + 0.02) wSpan(b, zFlat0, 1, zFlat1, 1, out);
    if (ends & 1) {
      wSpan(b, -L, 0.06, -L + rLen * 0.55, 0.72, out);
      wSpan(b, -L + rLen * 0.55, 0.72, -L + rLen, 1, out);
      endCap(b, -L, out, -1);
    }
    if (ends & 2) {
      wSpan(b, L - rLen, 1, L - rLen * 0.55, 0.72, out);
      wSpan(b, L - rLen * 0.55, 0.72, L, 0.06, out);
      endCap(b, L, out, 1);
    }
    b.setColor(0xffffff);
    taperedPost(b, 'post', out * 0.06, -FOOT, -L, RAIL.high - 0.04, 0.072, 0.068, 6, { capTop: true, topTilt: -out * 0.032 });
    b.pop();
  }
  for (const [, e] of builders) {
    const geo = e.b.geometry(['c', 'barrier', 'steel', 'post']);
    const mesh = new THREE.Mesh(bakeGeometry(geo.geometry, grid, { wrap: 0.6 }), geo.keys.map((k) => mats[k]));
    mesh.name = 'highway-furniture';
    group.add(mesh);
    chunks.push({ mesh, x: e.x / e.n, z: e.z / e.n });
  }

  for (const pl of highway.plazas) group.add(buildPlaza(pl, grid, mats));
  buildGantries(highway.gantries, grid, group, chunks);
  return group;
}


const ATLAS_W = 1024;
const ATLAS_H = 512;
/** Where each picture sits in a plaza's atlas, in canvas pixels: x, y, w, h. */
const TILE = {
  etc: [0, 0, 256, 96], cash: [256, 0, 256, 96], mixed: [512, 0, 256, 96], name: [768, 0, 256, 96],
  go: [0, 104, 64, 64], amber: [128, 104, 32, 32], chevron: [256, 104, 256, 48],
  fee: [512, 104, 128, 96], cam: [640, 104, 128, 64], hazard: [768, 104, 64, 64], rw: [832, 104, 64, 64],
  bannerFee: [0, 208, 512, 64], bannerCard: [512, 208, 512, 64], bannerTrap: [0, 280, 512, 64],
  window: [512, 280, 64, 32],
};
/** A tile's uv rect for `MeshBuilder.quad`, inset half a pixel to avoid bleed. @param {keyof typeof TILE} name */
function uvOf(name) {
  const [x, y, w, h] = TILE[name];
  return [(x + 0.5) / ATLAS_W, 1 - (y + h - 0.5) / ATLAS_H, (x + w - 0.5) / ATLAS_W, 1 - (y + 0.5) / ATLAS_H];
}
/** @type {Record<string, string>} */
const KANJI = { KITA: '北', HIGASHI: '東', MINATO: '港', BAYSHORE: '湾岸' };
const JP = FONT.jp;

/** Every sign, signal and stripe of one plaza on one canvas. @param {import('./highway.js').Plaza} pl */
function plazaAtlas(pl) {
  const c = makeCanvas(ATLAS_W, ATLAS_H);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  /** @param {keyof typeof TILE} tile @param {string} fill @param {string} text */
  const panel = (tile, fill, text) => {
    const [x, y, w, h] = TILE[tile];
    g.fillStyle = '#202226';
    g.fillRect(x, y, w, h);
    g.fillStyle = fill;
    g.fillRect(x + 6, y + 6, w - 12, h - 12);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 3;
    g.strokeRect(x + 11, y + 11, w - 22, h - 22);
    g.fillStyle = '#ffffff';
    g.font = `bold 50px ${JP}`;
    g.fillText(text, x + w / 2, y + h / 2 + 2);
  };
  panel('etc', '#4a3aa8', 'ETC専用');
  panel('cash', '#14894a', '一　般');
  {
    const [x, y, w, h] = TILE.mixed;
    g.fillStyle = '#202226';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#4a3aa8';
    g.fillRect(x + 6, y + 6, w / 2 - 6, h - 12);
    g.fillStyle = '#14894a';
    g.fillRect(x + w / 2, y + 6, w / 2 - 6, h - 12);
    g.fillStyle = '#ffffff';
    g.font = `bold 46px ${JP}`;
    g.fillText('ETC', x + w / 4 + 3, y + h / 2 + 2);
    g.fillText('一般', x + (w * 3) / 4 - 3, y + h / 2 + 2);
  }
  const base = pl.toll.name.replace(/ TOLL$/, '');
  {
    const [x, y, w, h] = TILE.name;
    const kanji = KANJI[base] || (AREA_JP[pl.toll.name] || '').replace(/料金所$/, '');
    g.fillStyle = '#3e4146';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#eef0f2';
    g.textAlign = 'left';
    g.font = `bold 48px ${FONT.jp}`;
    g.fillText(kanji, x + 18, y + h / 2 + 2);
    const kw = g.measureText(kanji).width;
    g.font = `20px ${FONT.display}`;
    heavyText(g, base[0] + base.slice(1).toLowerCase(), x + 30 + kw, y + h / 2 + 6, 20, w - 42 - kw);
    g.textAlign = 'center';
  }
  {
    const [x, y] = TILE.go;
    g.fillStyle = '#0c0d0f';
    g.fillRect(x, y, 64, 64);
    g.strokeStyle = '#46ffc8';
    g.lineWidth = 8;
    g.beginPath();
    g.arc(x + 32, y + 32, 19, 0, Math.PI * 2);
    g.stroke();
  }
  {
    const [x, y] = TILE.amber;
    g.fillStyle = '#0c0d0f';
    g.fillRect(x, y, 32, 32);
    g.fillStyle = '#ffb02e';
    g.fillRect(x + 8, y + 9, 16, 14);
  }
  {
    const [x, y, w, h] = TILE.chevron;
    g.fillStyle = '#f2f2ee';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#d42a24';
    for (let k = 0; k < w; k += 32) {
      g.beginPath();
      g.moveTo(x + k, y);
      g.lineTo(x + k + 16, y);
      g.lineTo(x + k + 32, y + h / 2);
      g.lineTo(x + k + 16, y + h);
      g.lineTo(x + k, y + h);
      g.lineTo(x + k + 16, y + h / 2);
      g.closePath();
      g.fill();
    }
  }
  {
    const [x, y, w, h] = TILE.fee;
    g.fillStyle = '#1c4a8e';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#e8eef6';
    g.lineWidth = 3;
    g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    g.fillStyle = '#ffffff';
    g.font = `bold 21px ${JP}`;
    g.fillText(`普通 ${pl.toll.fee}円`, x + w / 2, y + 30);
    g.fillText(`大型 ${pl.toll.fee * 2}円`, x + w / 2, y + 66);
  }
  {
    const [x, y, w] = TILE.cam;
    g.fillStyle = '#100806';
    g.fillRect(x, y, w, 64);
    g.fillStyle = '#ff6a12';
    g.font = `bold 24px ${JP}`;
    g.fillText('カメラ', x + w / 2, y + 18);
    g.fillText('稼働中', x + w / 2, y + 46);
  }
  /** @param {keyof typeof TILE} tile @param {string} a @param {string} b2 */
  const stripes = (tile, a, b2) => {
    const [x, y, w, h] = TILE[tile];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = a;
    g.fillRect(x, y, w, h);
    g.fillStyle = b2;
    for (let k = -h; k < w; k += 16) {
      g.beginPath();
      g.moveTo(x + k, y + h);
      g.lineTo(x + k + 8, y + h);
      g.lineTo(x + k + 8 + h, y);
      g.lineTo(x + k + h, y);
      g.closePath();
      g.fill();
    }
    g.restore();
  };
  stripes('hazard', '#f2c51c', '#141414');
  stripes('rw', '#f0f0ec', '#d02a22');
  /** @param {keyof typeof TILE} tile @param {string} fill @param {[string, string, number, string?][]} parts */
  const banner = (tile, fill, parts) => {
    const [x, y, w, h] = TILE[tile];
    g.fillStyle = '#2a2c30';
    g.fillRect(x, y, w, h);
    g.fillStyle = fill;
    g.fillRect(x + 3, y + 3, w - 6, h - 6);
    g.textAlign = 'left';
    let cx = x + 14;
    for (const [text, color, size, box] of parts) {
      g.font = `bold ${size}px ${JP}`;
      const tw = g.measureText(text).width;
      if (box) {
        g.fillStyle = box;
        g.fillRect(cx - 4, y + 12, tw + 8, h - 24);
      }
      g.fillStyle = color;
      g.fillText(text, cx, y + h / 2 + 2);
      cx += tw + 14;
    }
    g.textAlign = 'center';
  };
  banner('bannerFee', '#f4f4f0', [['ETC', '#ffffff', 26, '#4a3aa8'], ['普通車', '#1a3f8a', 30], [`${pl.toll.fee}円`, '#d42a24', 40], ['黒鉄高速', '#1a1a1a', 26]]);
  banner('bannerCard', '#e2b63a', [['ETC', '#ffffff', 26, '#4a3aa8'], ['パーソナルカード', '#1a1a1a', 32], ['受付中', '#a01818', 32]]);
  banner('bannerTrap', '#f4f4f0', [['速度違反', '#d42a24', 38], ['取締中', '#1a1a1a', 38], [`${base} TOLL`, '#1a3f8a', 26]]);
  {
    const [x, y, w, h] = TILE.window;
    g.fillStyle = '#2c3a44';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#e8f0d8';
    g.fillRect(x + 3, y + 3, w / 2 - 5, h - 6);
    g.fillRect(x + w / 2 + 2, y + 3, w / 2 - 5, h - 6);
  }
  return canvasTexture(c, { smooth: true });
}

/** @type {THREE.Texture | null} */
let _fasciaTex = null;
/** The glass band of the fascia (128 by 64): panes with a blue panel every fourth, repeating. */
function fasciaTexture() {
  if (_fasciaTex) return _fasciaTex;
  const c = makeCanvas(128, 64);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#26323c';
  g.fillRect(0, 0, 128, 64);
  for (let k = 0; k < 4; k++) {
    g.fillStyle = k === 3 ? '#2552b0' : '#8cc2d0';
    g.fillRect(k * 32 + 2, 2, 28, 60);
    if (k < 3) {
      const grad = g.createLinearGradient(0, 2, 0, 62);
      grad.addColorStop(0, '#b4dce4');
      grad.addColorStop(1, '#587886');
      g.fillStyle = grad;
      g.fillRect(k * 32 + 2, 2, 28, 60);
    }
    const grime = g.createLinearGradient(0, 2, 0, 16);
    grime.addColorStop(0, 'rgba(20,22,26,0.3)');
    grime.addColorStop(1, 'rgba(20,22,26,0)');
    g.fillStyle = grime;
    g.fillRect(k * 32 + 2, 2, 28, 14);
  }
  _fasciaTex = canvasTexture(c, { repeat: true, smooth: true });
  return _fasciaTex;
}

/** @type {THREE.Texture | null} */
let _etcPaintTex = null;
/** Blue ETC lane paint (32 by 128) with a worn off-white bar every 4 m. */
function etcPaintTexture() {
  if (_etcPaintTex) return _etcPaintTex;
  const c = makeCanvas(32, 128);
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#2b62c4';
  g.fillRect(0, 0, 32, 128);
  for (const cx of [8, 24]) {
    const wear = g.createLinearGradient(cx - 5, 0, cx + 5, 0);
    wear.addColorStop(0, 'rgba(18,24,38,0)');
    wear.addColorStop(0.5, 'rgba(18,24,38,0.22)');
    wear.addColorStop(1, 'rgba(18,24,38,0)');
    g.fillStyle = wear;
    g.fillRect(cx - 5, 0, 10, 128);
  }
  drawWornPaint(g, 0, 0, 32, 28, 91, { ragged: false });
  _etcPaintTex = canvasTexture(c, { repeat: true, smooth: true });
  return _etcPaintTex;
}

/**
 * A box whose sides and top all show one atlas tile.
 * @param {MeshBuilder} b @param {string} key @param {number} x @param {number} y @param {number} z
 * @param {number} sx @param {number} sy @param {number} sz @param {keyof typeof TILE} tile
 */
function tileBox(b, key, x, y, z, sx, sy, sz, tile) {
  const r = uvOf(tile);
  const x0 = x - sx / 2, x1 = x + sx / 2, y0 = y - sy / 2, y1 = y + sy / 2, z0 = z - sz / 2, z1 = z + sz / 2;
  b.quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], r);
  b.quad(key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], r);
  b.quad(key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], r);
  b.quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], r);
  b.quad(key, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], r);
}

/**
 * A flat picture standing across the road at `v`, seen from -z (`f` -1, traffic on the forward
 * carriageway coming up to the plaza) or from +z (`f` 1).
 * @param {MeshBuilder} b @param {string} key @param {number} u @param {number} y0 @param {number} y1
 * @param {number} v @param {number} w @param {number} f @param {number[]} [uv]
 */
function facing(b, key, u, y0, y1, v, w, f, uv) {
  const l = u - w / 2;
  const r = u + w / 2;
  if (f < 0) b.quad(key, [r, y0, v], [l, y0, v], [l, y1, v], [r, y1, v], uv);
  else b.quad(key, [l, y0, v], [r, y0, v], [r, y1, v], [l, y1, v], uv);
}

/**
 * One toll plaza in its own frame: x is across (positive to the left of the forward
 * carriageway), z is along the road. The forward carriageway's lanes (x > 0) come up to the
 * face at -z, the other carriageway's to the face at +z.
 * @param {import('./highway.js').Plaza} pl @param {import('../render/bake.js').LightGrid} grid
 * @param {Record<string, THREE.Material>} shared
 */
function buildPlaza(pl, grid, shared) {
  const P = PLAZA_PARTS;
  const b = new MeshBuilder();
  const Y = CANOPY_Y;
  const D = 6.5;
  b.push(pl.x, pl.y, pl.z, pl.yaw);
  const span = pl.carriageway * 2 + pl.laneWidth * 3 + 3;
  const half = span / 2;
  const columns = [...pl.dividers, 0, -(half - 0.5), half - 0.5];

  b.box('steel', 0, Y + 0.35, 0, span, 0.7, D * 2, { bottom: true });
  for (const v of [-4, 0, 4]) for (let k = -3; k <= 3; k += 2) b.box('lamp', (k * pl.carriageway) / 3.5, Y - 0.03, v, 1.4, 0.08, 0.5);
  for (const u of columns) b.box('blue', u, Y / 2, 0, 0.7, Y, 0.7);

  for (const f of [-1, 1]) {
    const vf = f * (D + 0.2);
    b.box('steel', 0, 6.3, vf, span, 0.8, 0.4);
    b.box('gray', 0, 7.3, vf, span, 1.2, 0.4);
    b.box('steel', 0, 8.55, f * (D + 0.1), span, 1.3, 0.2);
    facing(b, 'glass', 0, 7.9, 9.2, f * (D + 0.41), span, f, [0, 0, span / 3.2, 1]);
    b.box('steel', 0, 9.3, vf, span + 0.2, 0.2, 0.5);
    for (const u of columns) {
      b.box('red', u, 7.7, f * (D + 0.55), 0.32, 3.4, 0.5);
      b.box('red', u, 9.55, f * (D + 0.25), 0.32, 0.3, 1.0);
    }
    /** @param {number} u */
    const mine = (u) => (u > 0) === (f < 0);
    for (const lane of pl.lanes) {
      if (!mine(lane.u)) continue;
      facing(b, 'sign', lane.u, 6.88, 7.73, f * (D + 0.43), 2.7, f, uvOf(lane.sign));
      b.box('steel', lane.u, 6.3, f * (D + 0.5), 0.75, 0.75, 0.25);
      facing(b, 'sign', lane.u, 6.04, 6.56, f * (D + 0.64), 0.52, f, uvOf('go'));
      for (const du of [-0.95, 0.95]) facing(b, 'sign', lane.u + du, 6.2, 6.42, f * (D + 0.42), 0.22, f, uvOf('amber'));
    }
    for (const u of [...pl.dividers.filter(mine), 0]) facing(b, 'tex', u, 5.3, 5.85, f * (D + 0.42), u === 0 ? 3.2 : 2.6, f, uvOf('chevron'));
    const nu = f < 0 ? half - 2.6 : -(half - 2.6);
    facing(b, 'sign', nu, 7.98, 8.9, f * (D + 0.43), 3.8, f, uvOf('name'));
  }

  const bw = Math.min(9, span / 3 - 0.6);
  /** @type {(keyof typeof TILE)[]} */
  const banners = ['bannerCard', 'bannerFee', 'bannerTrap'];
  for (const f of [-1, 1]) {
    banners.forEach((tile, i) => {
      const u = (i - 1) * (span / 3) * -f;
      facing(b, 'sign', u, 9.5, 11.0, f * (D - 0.2), bw, f, uvOf(tile));
      for (const du of [-bw / 2 + 0.4, bw / 2 - 0.4]) b.box('steel', u + du, 10.1, f * (D - 0.32), 0.18, 1.6, 0.18);
    });
  }

  for (const u of pl.dividers) {
    const a = u > 0 ? -1 : 1;
    b.box('c', u, 0.13, 0, PLAZA_ISLAND, 0.26, P.island * 2);
    tileBox(b, 'tex', u, 0.6, a * (P.island + P.cushion / 2), 1.15, 1.1, P.cushion, 'rw');
    b.box('booth', u, 1.41, 0, 1.25, 2.3, 3.0);
    b.box('steel', u, 2.66, 0, 1.6, 0.2, 3.5);
    for (const side of [-1, 1]) {
      const x = u + side * 0.63;
      if (side > 0) b.quad('sign', [x, 1.45, 1.2], [x, 1.45, -1.2], [x, 2.25, -1.2], [x, 2.25, 1.2], uvOf('window'));
      else b.quad('sign', [x, 1.45, -1.2], [x, 1.45, 1.2], [x, 2.25, 1.2], [x, 2.25, -1.2], uvOf('window'));
    }
    tileBox(b, 'tex', u, 1.86, a * (P.island - 1.4), 0.16, 3.2, 0.16, 'hazard');
    const fv = a * (P.island - 3.4);
    b.box('post', u, 1.6, fv, 0.1, 2.7, 0.1);
    b.box('steel', u, 2.7, fv - a * 0.04, 1.12, 0.86, 0.08);
    facing(b, 'tex', u, 2.3, 3.1, fv + a * 0.01, 1.05, a, uvOf('fee'));
    const cv = a * (P.island - 0.6);
    b.box('steel', u, 1.15, cv, 0.95, 0.65, 0.3);
    facing(b, 'sign', u, 0.9, 1.4, cv + a * 0.16, 0.85, a, uvOf('cam'));
    b.box('booth', u, 0.8, -a * 3.4, 0.42, 1.1, 0.42);
    tileBox(b, 'tex', u, 2.85, -a * 3.4, 0.09, 3.0, 0.09, 'rw');
  }
  b.box('c', 0, 0.13, 0, 3.0, 0.26, P.median * 2);
  for (const a of [-1, 1]) {
    tileBox(b, 'tex', 0, 0.6, a * (P.median + P.cushion / 2), 2.6, 1.1, P.cushion, 'rw');
    const mv = a * P.mast;
    b.box('c', 0, 0.3, mv, 1.2, 0.6, 1.2);
    b.box('post', 0, P.mastH / 2, mv, 0.42, P.mastH, 0.42);
    b.box('steel', 0, P.mastH - 0.4, mv, 2.4, 0.22, 2.4);
    for (const du of [-0.75, -0.25, 0.25, 0.75]) b.box('lamp', du, P.mastH - 0.05, mv - a * 0.95, 0.42, 0.4, 0.3);
    b.box('post', 0, P.mastH + 1.2, mv, 0.12, 2.4, 0.12);
  }
  b.pop();

  const atlas = plazaAtlas(pl);
  const glassMap = fasciaTexture();
  /** @type {Record<string, THREE.Material>} */
  const mats = {
    c: shared.c,
    post: shared.post,
    steel: psxLambert({ color: 0x3e434a, baked: true }),
    gray: psxLambert({ color: 0x72777d, baked: true }),
    blue: psxLambert({ color: 0x2c62aa, baked: true }),
    red: psxLambert({ color: 0xc8302a, baked: true }),
    booth: psxLambert({ color: 0xdadee1, baked: true }),
    tex: psxLambert({ map: atlas, baked: true, side: THREE.DoubleSide }),
    sign: psxLambert({ map: atlas, emissiveMap: atlas, emissive: 0x8c8c8c, baked: true, side: THREE.DoubleSide }),
    glass: psxLambert({ map: glassMap, emissiveMap: glassMap, color: 0x8a96a4, emissive: 0x5a626c, baked: true, side: THREE.DoubleSide }),
    lamp: psxBasic({ color: 0xf4f8ff, lit: true }),
  };
  const geo = b.geometry(['c', 'post', 'steel', 'gray', 'blue', 'red', 'booth', 'tex', 'sign', 'glass', 'lamp']);
  const group = new THREE.Group();
  group.name = `plaza-${pl.toll.id}`;
  group.add(new THREE.Mesh(bakeGeometry(geo.geometry, grid, { wrap: 0.6 }), geo.keys.map((k) => mats[k])));

  const paint = new MeshBuilder();
  for (const strip of pl.paint) {
    for (let i = 1; i < strip.pts.length; i++) {
      const p0 = strip.pts[i - 1];
      const p1 = strip.pts[i];
      const w0 = p0.w;
      const w1 = p1.w;
      paint.quad('paint', [p0.x - p0.lx * w0, p0.y, p0.z - p0.lz * w0], [p1.x - p1.lx * w1, p1.y, p1.z - p1.lz * w1],
        [p1.x + p1.lx * w1, p1.y, p1.z + p1.lz * w1], [p0.x + p0.lx * w0, p0.y, p0.z + p0.lz * w0], [0, p0.s / 4, 1, p1.s / 4]);
    }
  }
  if (!paint.isEmpty()) {
    const pg = paint.geometry(['paint']);
    const paintMat = psxLambert({ map: etcPaintTexture(), baked: true, side: THREE.DoubleSide });
    group.add(new THREE.Mesh(bakeGeometry(pg.geometry, grid, { wrap: 0.6 }), paintMat));
  }
  return group;
}
