import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT } from '../src/render/fonts.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const REMOVED_FAMILIES = [
  /Teko/i,
  /Orbitron/i,
  /Share\s+Tech\s+Mono/i,
  /DSEG7/i,
  /DSEG14/i,
  /Dela\s+Gothic\s+One/i,
];

const REMOVED_KEYS = [
  /\bFONT\.(seg7|seg14|mono|impact|tech|race)\b/,
  /\bFACES\.(seg7|seg14|mono|impact|tech|race)\b/,
  /--font-(seg7|seg14|mono|impact|tech|race)\b/,
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

test('FONT exposes only display (with jp fallback) and jp', () => {
  assert.deepEqual(Object.keys(FONT).sort(), ['display', 'jp']);
  assert.ok(FONT.display.includes('Lowbeam Display'));
  assert.ok(FONT.display.includes('M PLUS 1p'));
  assert.ok(FONT.jp.includes('M PLUS 1p'));
});

test('no file in src/ or style.css names a removed font family or removed FONT key', () => {
  const files = [...walk(path.join(root, 'src')), path.join(root, 'style.css')];
  const hits = [];
  for (const file of files) {
    if (!/\.(js|mjs|css|html)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file).replace(/\\/g, '/');
    for (const re of [...REMOVED_FAMILIES, ...REMOVED_KEYS]) {
      const m = text.match(re);
      if (m) hits.push(`${rel}: ${m[0]}`);
    }
  }
  assert.deepEqual(hits, [], `removed fonts found:\n${hits.join('\n')}`);
});

test('assets/fonts/fonts.css and tools/vendor-fonts.mjs keep only M PLUS 1p', () => {
  for (const rel of ['assets/fonts/fonts.css', 'tools/vendor-fonts.mjs']) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const re of REMOVED_FAMILIES) {
      const m = text.match(re);
      assert.equal(m, null, `${rel} still references ${m?.[0]}`);
    }
  }
});
