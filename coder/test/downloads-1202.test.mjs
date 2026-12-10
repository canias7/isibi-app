import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOWNLOADS } from "../src/coder-downloads.mjs";

test("DL1 gofarther.dev/download/mac and /download/windows send people to the newest public installers", () => {
  // Since 2026-12-10: to gofarther.dev's own latest-redirects (test/desktop-dl-1210.test.mjs).
  assert.equal(DOWNLOADS["/download/mac"], "/api/desktop/darwin/universal/dmg/latest/redirect");
  assert.equal(DOWNLOADS["/download/windows"], "/api/desktop/win32/x64/setup/latest/redirect");
  assert.equal(Object.keys(DOWNLOADS).length, 2);
  // The file names match what the desktop build publishes.
  const wf = readFileSync(new URL("../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  assert.match(wf, /GoFarther-mac\.dmg/); assert.match(wf, /GoFarther-windows\.exe/);
  const w = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(w, /DOWNLOADS\[url\.pathname\]\) \{\s*\/\/[^\n]*\n\s*res = new Response\(null, \{ status: 302, headers: \{ location: DOWNLOADS\[url\.pathname\]/);
});
