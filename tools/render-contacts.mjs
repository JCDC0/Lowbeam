// Renders crashes, scrapes and passing cars (src/audio/contact-samples.js) to WAVs, to listen to them without the game.
//
//   node tools/render-contacts.mjs        writes crash.wav, scrape.wav and passby.wav (stereo) into tools/shots/audio/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crash, passLead, scrape, whoosh } from '../src/audio/contact-samples.js';
import { passbyGain } from '../src/audio/passby.js';

const SR = 48000;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots', 'audio');

/** @param {string} name @param {Float32Array[]} channels */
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
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(`${name.padEnd(12)} ${(n / SR).toFixed(1)} s`);
}

/** @param {Float32Array[]} blocks @param {number} [gap] seconds between them */
function row(blocks, gap = 0.5) {
  const quiet = new Float32Array(Math.round(gap * SR));
  const parts = blocks.flatMap((b) => [b, quiet]);
  const out = new Float32Array(parts.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of parts) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

writeWav('crash.wav', [row([0.1, 0.5, 1].flatMap((force) => [crash(SR, 11, force), crash(SR, 48, force, true)]))]);
writeWav('scrape.wav', [row([scrape(SR, 11), scrape(SR, 48)])]);
const passes = [[8, false], [17, false], [33, false], [70, false], [17, true], [33, true]].map(([speed, heavy]) => {
  const gain = passbyGain(speed, 3, heavy);
  console.log(`  ${heavy ? 'truck' : 'car'} at ${(speed * 3.6).toFixed(0)} km/h: level with you after ${passLead(speed).toFixed(2)} s, gain ${gain.toFixed(2)}`);
  return whoosh(SR, 11, speed, 3, heavy).map((c) => c.map((x) => x * Math.min(1, gain)));
});
writeWav('passby.wav', [row(passes.map((p) => p[0])), row(passes.map((p) => p[1]))]);
