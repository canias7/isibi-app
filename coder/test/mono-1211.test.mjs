// Every monospace font-family in the page starts with Geist Mono (2026-12-11).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../public/', import.meta.url);
test('MONO1: every monospace font-family starts with "Geist Mono"', () => {
  const bad = [];
  for (const f of readdirSync(dir).filter((n) => /\.(css|js)$/.test(n))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    const re = /(?:font-family\s*[:=]\s*|fontFamily\s*:\s*)(['"]?)([^;}\n]*monospace)/g;
    for (const m of src.matchAll(re)) {
      const v = m[2].replace(/^&quot;/, '"').replace(/^['"](?=")/, '');
      if (!/^["']?(?:&quot;)?Geist Mono/.test(m[2]) && !/^"Geist Mono/.test(v)) bad.push(f + ': ' + m[0].slice(0, 80));
    }
  }
  assert.deepEqual(bad, []);
});
