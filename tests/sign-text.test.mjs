/** Japanese on signs: the font comes in pieces, and a piece nobody asked for before the signs are painted leaves empty boxes. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { JP_TEXT } from '../src/render/fonts.js';

test('every Japanese character written in the world is fetched before the signs are painted', () => {
  const root = new URL('../src/world/', import.meta.url);
  const files = readdirSync(root, { recursive: true }).map(String).filter((f) => /\.m?js$/.test(f)).map((f) => new URL(f.replace(/\\/g, '/'), root));
  files.push(new URL('../src/render/textures.js', import.meta.url), new URL('../src/render/big-screen.js', import.meta.url));
  const missing = new Set();
  for (const f of files) {
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const c of code.match(/[\u3005-\u30ff\u4e00-\u9fff]/g) ?? []) if (!JP_TEXT.includes(c)) missing.add(c);
  }
  assert.equal([...missing].join(''), '');
});
