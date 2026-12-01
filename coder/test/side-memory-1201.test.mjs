// The sidebar's More menu holds Memory (owner, 2026-12-01: "in the more thing with the dropdown lets put memory too there").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("SM1 More lists Memory, with an icon, and it opens the /memory screen", () => {
  assert.match(src, /const SIDE_MORE = \[\n\s+\['cdSideTools'[^\n]*\n\s+\['cdSideMemory', 'Memory', /);
  assert.match(src, /\n\s+memory: '<svg /);
  assert.match(src, /on\(sd\.tools, '#cdSideMemory', 'click', \(\) => showMemory\(\)\);/);
});
