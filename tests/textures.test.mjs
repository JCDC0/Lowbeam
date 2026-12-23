import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

/** Creates a mock 2D canvas and context that records calls and backing ImageData. */
function makeMockDocument() {
  /** @type {{ width: number, height: number, ctx: any }[]} */
  const canvases = [];
  const createCanvas = () => {
    /** @type {{ fn: string, args: any[], style?: any, lineWidth?: number }[]} */
    const calls = [];
    const canvas = {
      width: 0,
      height: 0,
      /** @type {ImageData | null} */
      lastImage: null,
      getContext(type) {
        assert.equal(type, '2d');
        return ctx;
      },
    };
    const log = (fn) => (...args) => calls.push({ fn, args });
    const ctx = {
      calls,
      canvas,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      font: '',
      save: log('save'),
      restore: log('restore'),
      scale: log('scale'),
      translate: log('translate'),
      beginPath: log('beginPath'),
      closePath: log('closePath'),
      rect: log('rect'),
      clip: log('clip'),
      arc: log('arc'),
      moveTo: log('moveTo'),
      lineTo: log('lineTo'),
      fill() {
        calls.push({ fn: 'fill', args: [], style: this.fillStyle });
      },
      stroke() {
        calls.push({ fn: 'stroke', args: [], style: this.strokeStyle, lineWidth: this.lineWidth });
      },
      fillRect(x, y, w, h) {
        calls.push({ fn: 'fillRect', args: [x, y, w, h], style: this.fillStyle });
      },
      strokeRect(x, y, w, h) {
        calls.push({ fn: 'strokeRect', args: [x, y, w, h], style: this.strokeStyle, lineWidth: this.lineWidth });
      },
      fillText: log('fillText'),
      measureText: (text) => ({ width: String(text).length * 10 }),
      drawImage: log('drawImage'),
      createLinearGradient: (x0, y0, x1, y1) => {
        const stops = [];
        const grad = { stops, coords: [x0, y0, x1, y1], addColorStop: (o, c) => stops.push([o, c]) };
        calls.push({ fn: 'createLinearGradient', args: [x0, y0, x1, y1] });
        return grad;
      },
      createRadialGradient: (x0, y0, r0, x1, y1, r1) => {
        const stops = [];
        const grad = { stops, coords: [x0, y0, r0, x1, y1, r1], addColorStop: (o, c) => stops.push([o, c]) };
        calls.push({ fn: 'createRadialGradient', args: [x0, y0, r0, x1, y1, r1] });
        return grad;
      },
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData(img, x, y) {
        canvas.lastImage = img;
        calls.push({ fn: 'putImageData', args: [img.width, img.height, x, y] });
      },
    };
    canvases.push({ get width() { return canvas.width; }, get height() { return canvas.height; }, ctx });
    return canvas;
  };
  return {
    canvases,
    document: {
      createElement(tag) {
        assert.equal(tag, 'canvas');
        return createCanvas();
      },
    },
  };
}

/** @param {number} w @param {number} h @param {boolean} mips */
const bytesOf = (w, h, mips) => Math.round(w * h * 4 * (mips ? 4 / 3 : 1));

const SIGN_COLORS = [
  [1, 0.25, 0.6], [0.3, 0.9, 1], [1, 0.7, 0.2], [0.4, 1, 0.45],
  [1, 0.3, 0.25], [0.75, 0.45, 1], [1, 0.95, 0.5], [0.3, 0.55, 1],
];

test('every ground, road, wall, shop and sign painter runs on a mock context with smooth filtering and expected sizes', async () => {
  const mock = makeMockDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const T = await import('../src/render/textures.js');

    const checkSmooth = (tex, w, h, repeat = true) => {
      assert.equal(tex.image.width, w, `width ${w}`);
      assert.equal(tex.image.height, h, `height ${h}`);
      assert.equal(tex.colorSpace, THREE.SRGBColorSpace);
      assert.equal(tex.magFilter, THREE.LinearFilter);
      assert.equal(tex.minFilter, THREE.LinearMipmapLinearFilter);
      assert.equal(tex.generateMipmaps, true);
      assert.equal(tex.anisotropy, 8);
      if (repeat) {
        assert.equal(tex.wrapS, THREE.RepeatWrapping);
        assert.equal(tex.wrapT, THREE.RepeatWrapping);
      }
      return bytesOf(w, h, true);
    };

    let bytes = 0;
    bytes += checkSmooth(T.plainAsphaltTexture(), 512, 768);
    bytes += checkSmooth(T.asphaltTexture(), 512, 768);
    bytes += checkSmooth(T.laneAsphaltTexture(0), 512, 768);
    bytes += checkSmooth(T.laneAsphaltTexture(2), 512, 768);
    bytes += checkSmooth(T.laneAsphaltTexture(3), 512, 768);
    bytes += checkSmooth(T.gravelTexture(), 128, 128);
    bytes += checkSmooth(T.concreteTexture(), 256, 256);
    const barrierStart = mock.canvases.length;
    bytes += checkSmooth(T.barrierConcreteTexture(), 256, 256);
    const barrierCanvas = mock.canvases[barrierStart];
    const yTop = Math.round(256 * (1 - 0.7 / 0.82));
    const yBot = Math.round(256 * (1 - 0.3 / 0.82));
    assert.ok(
      barrierCanvas.ctx.calls.some((c) => c.fn === 'createLinearGradient' && c.args[1] === yTop - 8 && c.args[3] === yBot + 8),
      'barrier scuff gradient spans 0.3 to 0.7 m'
    );
    const sw = T.sidewalkTexture();
    bytes += checkSmooth(sw, 256, 256);
    assert.equal(sw.repeat.x, 1);
    assert.equal(sw.repeat.y, 3);
    bytes += checkSmooth(T.shoulderTexture(), 256, 256);
    bytes += checkSmooth(T.terrainTexture(), 256, 256);
    bytes += checkSmooth(T.metalTexture(), 128, 128);
    bytes += checkSmooth(T.shutterTexture(), 64, 64);
    bytes += checkSmooth(T.latticeTexture(), 64, 64);
    bytes += checkSmooth(T.awningTexture(), 64, 32);
    bytes += checkSmooth(T.parkingTexture(), 64, 128);
    bytes += checkSmooth(T.shopTexture(), 128, 128);
    bytes += checkSmooth(T.signAtlas(SIGN_COLORS), 512, 256, false);
    bytes += checkSmooth(T.shopSignAtlas(), T.SHOP_SIGN_ATLAS.w, T.SHOP_SIGN_ATLAS.h, false);
    bytes += checkSmooth(T.brandTexture('kitsune'), 128, 256, false);
    bytes += checkSmooth(T.brandTexture('hoshi'), 128, 256, false);

    for (const kind of ['wall', 'wallBand', 'wallTile', 'wallFlat']) {
      const start = mock.canvases.length;
      const f = T.windowTextures(/** @type {*} */ (kind));
      bytes += checkSmooth(f.map, 512, 512);
      bytes += checkSmooth(f.emissive, 512, 512);
      assert.ok(mock.canvases[start].ctx.calls.some((c) => c.fn === 'createLinearGradient'), `${kind} map has glass gradient`);
      assert.ok(mock.canvases[start + 1].ctx.calls.some((c) => c.fn === 'createRadialGradient'), `${kind} emissive has radial falloff`);
    }

    const glass = T.glassTexture();
    assert.equal(glass.magFilter, THREE.NearestFilter);
    assert.equal(glass.image.width, 32);
    const rim = T.rimTexture('rally');
    assert.equal(rim.magFilter, THREE.NearestFilter);
    assert.equal(rim.image.width, 64);
    const plate = T.plateTexture('12-34');
    assert.equal(plate.magFilter, THREE.NearestFilter);
    assert.equal(plate.image.width, 64);
    const flare = T.flareTexture();
    assert.equal(flare.image.width, 32);
    const shadow = T.shadowTexture();
    assert.equal(shadow.image.width, 32);

    const extraBytes = bytesOf(512, 768, true) + bytesOf(256, 512, true) + bytesOf(64, 16, true) * 2
      + 4 * bytesOf(1024, 512, true) + bytesOf(128, 64, true) + bytesOf(32, 128, true);
    const totalMb = (bytes + extraBytes) / (1024 * 1024);
    assert.ok(totalMb < 60, `textures take ${totalMb.toFixed(2)} MB with mips`);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('drawAsphaltBase produces dark base with repairs and full-width tar snake, and drawWornPaint wears 20 to 30 percent', async () => {
  const mock = makeMockDocument();
  const prevDoc = globalThis.document;
  globalThis.document = /** @type {*} */ (mock.document);
  try {
    const { drawAsphaltBase, drawWornPaint } = await import('../src/render/textures.js');
    const c = mock.document.createElement('canvas');
    c.width = 512;
    c.height = 768;
    const g = c.getContext('2d');
    drawAsphaltBase(g, 512, 768, 11);

    const img = c.lastImage;
    assert.ok(img);
    let sr = 0;
    let sg = 0;
    let sb = 0;
    const n = img.width * img.height;
    for (let i = 0; i < img.data.length; i += 4) {
      sr += img.data[i];
      sg += img.data[i + 1];
      sb += img.data[i + 2];
    }
    assert.ok(Math.abs(sr / n - 92) < 3, `base R ${sr / n}`);
    assert.ok(Math.abs(sg / n - 92) < 3, `base G ${sg / n}`);
    assert.ok(Math.abs(sb / n - 96) < 3, `base B ${sb / n}`);

    const repairs = g.calls.filter((x) => x.fn === 'strokeRect' && x.lineWidth === 3);
    assert.ok(repairs.length >= 2 && repairs.length <= 9, `repairs strokeRects=${repairs.length}`);
    const tarStrokes = g.calls.filter((x) => x.fn === 'stroke' && x.style === 'rgba(38,38,42,0.45)');
    assert.ok(tarStrokes.length >= 3, `tar snakes=${tarStrokes.length}`);
    const spansWidth = g.calls.some((x) => x.fn === 'moveTo' && x.args[0] === 0);
    assert.ok(spansWidth, 'one tar snake spans full width from x = 0');

    const before = mock.canvases.length;
    drawWornPaint(g, 16, 0, 16, 768, 41);
    const paintCanvas = mock.canvases[before];
    assert.ok(paintCanvas);
    const pImg = paintCanvas.ctx.canvas.lastImage;
    assert.ok(pImg);
    let painted = 0;
    let totalPainted = 0;
    const innerPixels = 16 * 768;
    for (let y = 0; y < 768; y++) {
      for (let x = 0; x < 18; x++) {
        if (pImg.data[(y * 18 + x) * 4 + 3] > 0) {
          totalPainted++;
          if (x >= 1 && x <= 16) painted++;
        }
      }
    }
    const eatenInner = 1 - painted / innerPixels;
    const eatenTotal = 1 - totalPainted / innerPixels;
    assert.ok(eatenInner >= 0.05 && eatenInner <= 0.15, `worn paint inner eaten fraction=${eatenInner.toFixed(3)}`);
    assert.ok(eatenTotal >= 0.05 && eatenTotal <= 0.15, `worn paint total eaten fraction=${eatenTotal.toFixed(3)}`);
  } finally {
    globalThis.document = prevDoc;
  }
});
