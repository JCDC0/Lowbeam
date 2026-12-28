import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HANBIT_TEXT } from '../src/world/kuroshio/hanbit-signs.js';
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

test('FONT exposes display (with jp fallback), jp, and kr for the signs of HANBIT', () => {
  assert.deepEqual(Object.keys(FONT).sort(), ['display', 'jp', 'kr']);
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

test('assets/fonts/fonts.css and tools/vendor-fonts.mjs keep no removed font', () => {
  for (const rel of ['assets/fonts/fonts.css', 'tools/vendor-fonts.mjs']) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const re of REMOVED_FAMILIES) {
      const m = text.match(re);
      assert.equal(m, null, `${rel} still references ${m?.[0]}`);
    }
  }
});

test('every sign of HANBIT can be painted: its characters are in the vendored pieces, and only signs use that typeface', () => {
  const css = fs.readFileSync(path.join(root, 'assets/fonts/fonts.css'), 'utf8');
  const ranges = (css.match(/@font-face \{[^}]+\}/g) ?? []).filter((r) => r.includes('Do Hyeon')).flatMap((r) => (r.match(/unicode-range:\s*([^;]+);/)?.[1] ?? '').split(',').map((u) => u.trim().slice(2).split('-').map((h) => parseInt(h, 16))));
  assert.ok(ranges.length > 0);
  for (const c of new Set(HANBIT_TEXT)) assert.ok(ranges.some(([a, b = a]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b), `${c} has no piece`);
  assert.ok(!fs.readFileSync(path.join(root, 'style.css'), 'utf8').includes('Do Hyeon'));
  const users = walk(path.join(root, 'src')).filter((f) => f.endsWith('.js') && /FONT\.kr/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.basename(f));
  assert.deepEqual(users, ['fonts.js'], 'signs ask signFont');
});
