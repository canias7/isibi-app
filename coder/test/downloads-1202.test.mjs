import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOWNLOADS } from "../src/coder-downloads.mjs";

test("DL1 gofarther.dev/download/mac and /download/windows send people to the newest public installers", () => {
  assert.equal(DOWNLOADS["/download/mac"], "https://github.com/canias7/isibi-app/releases/latest/download/GoFarther-mac.dmg");
  assert.equal(DOWNLOADS["/download/windows"], "https://github.com/canias7/isibi-app/releases/latest/download/GoFarther-windows.exe");
  assert.equal(Object.keys(DOWNLOADS).length, 2);
  // The file names match what the desktop build publishes.
  const wf = readFileSync(new URL("../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  assert.match(wf, /GoFarther-mac\.dmg/); assert.match(wf, /GoFarther-windows\.exe/);
  const w = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(w, /DOWNLOADS\[url\.pathname\]\) \{\s*\/\/[^\n]*\n\s*res = Response\.redirect\(DOWNLOADS\[url\.pathname\], 302\)/);
});
