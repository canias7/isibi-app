// Memory (owner, 2026-12-01: in the sidebar's More), 2026-12-11 a section of the settings screen, since 2026-12-13 back in
// the sidebar as its own page (owner: "put memory in left side bar instead of settings"; memside-1213.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("SM1 Memory is a sidebar item that opens its own /memory page, not a settings section", () => {
  assert.doesNotMatch(src, /\['memory', 'Memory', 'memory'\]/);
  assert.match(src, /profile: \(\) => \(DESKTOP_VOICE && !window\.gfOne \? showSettings\(\) : showProfile\(\)\), appearance: \(\) => showSettings\(\), memory: showMemory,/); // (changed 2026-12-19: no Profile page in the desktop app)
  assert.match(src, /on\(sd\.tools, '#cdSideMemory', 'click', \(\) => showMemory\(\)\);/);
});
