// Renders the turbo weapon (src/audio/turbo-samples.js) to WAVs, each act and whole firings in their room, to listen to it without the game.
//
//   node tools/render-turbo.mjs [folder]        writes turbo-<name>.wav (stereo) into tools/shots/audio/ or the folder
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blank, burst, room, windDown, windUp } from '../src/audio/turbo-samples.js';
import { ACTS } from '../src/audio/turbo-sounds.js';

const SR = 48000;
const OUT = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots', 'audio');

/** In place, `re` and `im` a power of two long. @param {Float64Array} re @param {Float64Array} im @param {number} sign */
function fft(re, im, sign) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let len = 2; len <= n; len *= 2) {
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((2 * Math.PI * k) / len);
      const s = sign * Math.sin((2 * Math.PI * k) / len);
      for (let a = k; a < n; a += len) {
        const b = a + len / 2;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

/** @param {Float32Array} a @param {Float32Array} b */
function convolve(a, b) {
  const n = 2 ** Math.ceil(Math.log2(a.length + b.length));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(a);
  im.set(b);
  // Both at once: the square of a + ib holds twice their product in its imaginary part.
  fft(re, im, 1);
  for (let i = 0; i < n; i++) {
    const [x, y] = [re[i], im[i]];
    re[i] = x * x - y * y;
    im[i] = 2 * x * y;
  }
  fft(re, im, -1);
  return im.map((x) => x / (2 * n));
}

/** @param {string} name @param {ArrayLike<number>[]} channels */
function writeWav(name, channels) {
  const [count, n] = [channels.length, channels[0].length];
  const data = Buffer.alloc(44 + n * count * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * count * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(count, 22);
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * count * 2, 28);
  data.writeUInt16LE(count * 2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * count * 2, 40);
  for (let i = 0; i < n; i++) channels.forEach((c, k) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, c[i])) * 32000), 44 + (i * count + k) * 2));
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `turbo-${name}.wav`), data);
  console.log(`turbo-${name}.wav`.padEnd(24), `${(n / SR).toFixed(1)} s`);
}

/** @param {Float32Array[]} out @param {Generator<number>} make */
function whole(out, make) {
  while (!make.next().done);
  return out;
}

const charge = (/** @type {number} */ seconds, sick = 0) => {
  const out = blank(SR, seconds);
  return whole(out, windUp(out, SR, 11, sick));
};
const fire = (/** @type {number} */ seconds, short = false) => {
  const out = blank(SR, seconds);
  return whole(out, burst(out, SR, 48, seconds, short));
};
const down = () => {
  const out = blank(SR, 2);
  return whole(out, windDown(out, SR, 85));
};

const hall = room(SR, 7);
/** Half as loud as in the game, so that nothing is cut off. @param {string} name @param {number} seconds @param {number} sick @param {number} length @param {boolean} short */
function firing(name, seconds, sick, length, short) {
  const acts = /** @type {const} */ ([['charge', charge(seconds, sick)], ['burst', fire(length, short)], ['tired', down()]]);
  const sum = blank(SR, seconds + length + 4.5);
  const send = blank(SR, seconds + length + 2);
  let at = 0;
  for (const [act, out] of acts) {
    const { gain, wet } = ACTS[act];
    out.forEach((a, c) => a.forEach((x, i) => {
      sum[c][at + i] += x * gain;
      send[c][at + i] += x * gain * wet;
    }));
    at += out[0].length;
  }
  send.forEach((a, c) => {
    const tail = convolve(a, hall[c]);
    for (let i = 0; i < sum[c].length; i++) sum[c][i] = (sum[c][i] + tail[i]) / 2;
  });
  writeWav(name, sum);
}

writeWav('charge', charge(2.4));
writeWav('charge-sick', charge(2.4, 1));
writeWav('burst-long', fire(4));
writeWav('burst-short', fire(1.3, true));
writeWav('tired', down());
firing('long-level1', 2.4, 1, 3, false);
firing('long-level4', 1.6, 0, 4, false);
firing('shot-level2', 1.4, 0.6, 1.3, true);
firing('shot-level5', 0.7, 0, 1.6, true);
