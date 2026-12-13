// Memory (owner, 2026-12-01: in the sidebar's More), since 2026-12-11 a section of the settings screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("SM1 Memory is a settings section and opens the /settings/memory screen", () => {
  assert.match(src, /\['memory', 'Memory', 'memory'\]/);
  assert.match(src, /profile: showProfile, appearance: \(\) => showSettings\(\), memory: showMemory,/);
  assert.doesNotMatch(src, /cdSideMemory/);
});
