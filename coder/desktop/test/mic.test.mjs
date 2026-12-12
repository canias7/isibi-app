// The microphone in the desktop app, for voice dictation only (2026-12-01): gofarther.dev's own top page may have it; nothing else.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { mayAllow } = createRequire(import.meta.url)("../links.js");
const wc = (u) => ({ getURL: () => u });

test("D-mic1 the microphone only, only for gofarther.dev's own top page", () => {
  const home = "https://gofarther.dev/";
  assert.equal(mayAllow("media", { mediaTypes: ["audio"], isMainFrame: true, requestingUrl: home }, wc(home), home), true);
  assert.equal(mayAllow("media", { mediaTypes: ["audio"], isMainFrame: true }, wc("https://gofarther.dev/gloopy"), "https://gofarther.dev/gloopy"), true);
  assert.equal(mayAllow("media", { mediaTypes: ["video"] }, wc(home), home), false, "never the camera");
  assert.equal(mayAllow("media", { mediaTypes: ["audio", "video"] }, wc(home), home), false);
  assert.equal(mayAllow("media", { mediaTypes: [] }, wc(home), home), false, "nor the screen");
  assert.equal(mayAllow("media", { mediaTypes: ["audio"], isMainFrame: false }, wc(home), home), false, "never a frame");
  assert.equal(mayAllow("media", { mediaTypes: ["audio"] }, wc(home), "https://gofarther.dev/page/AAAAAAAAAAAAAAAAAAAAAA"), false, "never a page's own link");
  for (const u of ["https://github.com/login", "https://evil.com/", "https://gofarther.dev.evil.com/", "http://gofarther.dev/"])
    assert.equal(mayAllow("media", { mediaTypes: ["audio"] }, wc(u), u), false, u);
  assert.equal(mayAllow("notifications", {}, wc(home), home), true);
  assert.equal(mayAllow("clipboard-sanitized-write", {}, wc(home), home), true);
  for (const p of ["geolocation", "midi", "pointerLock", "openExternal"]) assert.equal(mayAllow(p, {}, wc(home), home), false, p);
});

test("D-mic2 main.js asks links.js for every permission, and the Mac build says why it uses the microphone", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /setPermissionRequestHandler\(\(wc, permission, done, details\) => done\(mayAllow\(/);
  assert.match(main, /setPermissionCheckHandler\(/);
  assert.ok(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).build.mac.extendInfo.NSMicrophoneUsageDescription);
});

test("D-mic3 the permission check (2026-12-12): mediaType unknown or missing counts as audio on the app's page; video and other sites still never", () => {
  const { mayCheckMedia } = createRequire(import.meta.url)("../links.js");
  const home = "https://gofarther.dev/";
  for (const t of ["audio", "unknown", undefined, ""]) assert.equal(mayCheckMedia({ mediaType: t, requestingUrl: home }, wc(home), "https://gofarther.dev"), true, String(t));
  assert.equal(mayCheckMedia(undefined, wc(home), "https://gofarther.dev"), true, "no details at all");
  assert.equal(mayCheckMedia({ mediaType: "video", requestingUrl: home }, wc(home), home), false, "never the camera");
  assert.equal(mayCheckMedia({ mediaType: "unknown", isMainFrame: false, requestingUrl: home }, wc(home), home), false, "never a frame");
  assert.equal(mayCheckMedia({ mediaType: "unknown" }, wc("https://evil.com/"), "https://evil.com"), false);
  assert.equal(mayCheckMedia({ mediaType: "unknown", requestingUrl: "https://gofarther.dev/page/AAAAAAAAAAAAAAAAAAAAAA" }, wc(home), home), false);
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /setPermissionCheckHandler\(\(wc, permission, origin, details\) => permission !== "media" \|\| mayCheckMedia\(details, wc, origin\)\)/);
});
