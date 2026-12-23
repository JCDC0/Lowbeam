import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// One sat in the settings' HTML, inside a template string, where neither the browser nor the type check minds it.
test('no merge left its markers in the source', () => {
  const root = new URL('../', import.meta.url);
  const files = ['index.html', 'style.css', ...readdirSync(new URL('src/', root), { recursive: true }).map((f) => `src/${String(f).replaceAll('\\', '/')}`)];
  for (const f of files.filter((n) => /\.(js|mjs|css|html)$/.test(n))) {
    assert.ok(!/^(<{7}|>{7}) /m.test(readFileSync(new URL(f, root), 'utf8')), f);
  }
});
