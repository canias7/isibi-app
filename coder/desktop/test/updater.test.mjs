// Automatic updates (2026-12-03; updater.js).
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { makeUpdater, RELEASES, EVERY } = createRequire(import.meta.url)("../updater.js");

function fake({ downloadFails = false } = {}) {
  const u = new EventEmitter();
  u.checks = 0; u.installed = null;
  u.checkForUpdates = async () => { u.checks++; u.emit("update-available", { version: "0.1.9" }); };
  u.downloadUpdate = async () => {
    u.emit("download-progress", { percent: 45.7 });
    if (downloadFails) { u.emit("error", new Error("net")); throw new Error("net"); }
    u.emit("update-downloaded", { version: "0.1.9" });
  };
  u.quitAndInstall = (...a) => { u.installed = a; };
  return u;
}
const timers = { setInterval: (f, ms) => ({ f, ms }), clearInterval: () => {} };

test("U1 Windows: available, then click downloads with %, then ready and restarts into the new version", async () => {
  const au = fake(); const seen = [];
  const up = makeUpdater({ autoUpdater: au, platform: "win32", openExternal: () => assert.fail("no page"), onChange: (s) => seen.push(s), timers });
  assert.equal(au.autoDownload, false, "downloads only on click");
  assert.deepEqual(up.status(), { state: "none" });
  await up.check();
  assert.deepEqual(up.status(), { state: "available", version: "0.1.9", manual: false });
  await up.install();
  assert.ok(seen.some((s) => s.state === "downloading" && s.percent === 45));
  assert.equal(up.status().state, "ready");
  assert.deepEqual(au.installed, [false, true]);
});

test("U2 unsigned Mac: never downloads; the item opens the release download page", async () => {
  const au = fake(); const opened = [];
  au.downloadUpdate = async () => assert.fail("Squirrel.Mac needs a signed app");
  const up = makeUpdater({ autoUpdater: au, platform: "darwin", openExternal: async (u) => opened.push(u), timers });
  await up.check();
  assert.equal(up.status().manual, true);
  await up.install();
  assert.deepEqual(opened, [RELEASES]);
  assert.equal(RELEASES, "https://github.com/canias7/isibi-app/releases/latest");
  assert.equal(au.autoInstallOnAppQuit, false);
});

test("U3 a failed download goes back to available; checks run on launch and every four hours", async () => {
  const au = fake({ downloadFails: true });
  const up = makeUpdater({ autoUpdater: au, platform: "win32", openExternal: () => {}, timers: { setInterval: (f, ms) => { assert.equal(ms, EVERY); return 1; }, clearInterval: () => {} } });
  up.start(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(au.checks, 1);
  assert.equal(EVERY, 4 * 60 * 60 * 1000);
  await up.install();
  assert.equal(up.status().state, "available");
  assert.equal(au.installed, null);
});

test("U4 wiring: menu item, bridge only for the app's page, GitHub releases, files the updater needs", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const pre = readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  assert.match(main, /label: "Check for Updates…"/);
  // (changed 2026-12-19: the voice view is the app) updates belong to Go Farther: the voice view's menu has them; the page gets no update bridge.
  assert.match(main, /ipcMain\.handle\("voice:updateInstall", voiceOnly\(/);
  assert.match(main, /const sendStatus = \(s\) => \{ toVoice\("voice:update", s\); if \(ONE && /);
  assert.doesNotMatch(pre, /"update:status"|"update:install"/); { const b = /\.\.\.\(Array\.isArray\(process\.argv\) && process\.argv\.includes\("--gf-one-view"\) \? \{([^]*?)\n  \} : \{\}\),/.exec(pre); assert.ok(b && b[1].includes("\n    update: {"), "only in the new layout: inside its own block"); }
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(pkg.build.publish, [{ provider: "github", owner: "canias7", repo: "isibi-app", releaseType: "release" }]);
  assert.ok(pkg.build.mac.target.some((t) => t.target === "zip"), "the Mac updater reads a zip");
  assert.ok(pkg.build.files.includes("updater.js"));
  assert.match(pkg.dependencies["electron-updater"], /^\d+\.\d+\.\d+$/);
  const wf = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  for (const f of ["latest.yml", "latest-mac.yml", "GoFarther-mac.zip", "GoFarther-mac.zip.blockmap", "GoFarther-mac.dmg.blockmap", "GoFarther-windows.exe.blockmap"]) assert.ok(wf.includes("out/" + f), f);
  assert.match(wf, /npm version "0\.1\.\$\{\{ github\.run_number \}\}"/);
});

test("U5 signing: a signed Mac updates in place; each signing part is skipped without its secrets", async () => {
  const au = fake();
  const up = makeUpdater({ autoUpdater: au, platform: "darwin", signed: true, openExternal: () => assert.fail("no page"), timers });
  await up.check(); await up.install();
  assert.equal(up.status().state, "ready"); assert.deepEqual(au.installed, [false, true]);
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /signed: require\("\.\/package\.json"\)\.gofartherSigned === true/);
  const wf = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  for (const k of ["CSC_LINK", "CSC_KEY_PASSWORD", "WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD", "APPLE_TEAM_ID", "APPLE_API_KEY_ID", "APPLE_API_ISSUER_ID", "APPLE_API_KEY_P8"]) assert.ok(wf.includes("secrets." + k + " }}"), k);
  assert.doesNotMatch(wf, /APPLE_ID\b|APPLE_APP_SPECIFIC_PASSWORD/, "notarized with the existing API key, no Apple ID");
  assert.match(wf, /\[ "\$OS" = mac \] && \[ -n "\$A" \] && \[ -n "\$B" \]/);
  assert.match(wf, /\[ "\$OS" = windows \] && \[ -n "\$C" \] && \[ -n "\$D" \]/);
  assert.match(wf, /building unsigned\.[\s\S]*CSC_IDENTITY_AUTO_DISCOVERY=false/);
  assert.match(readFileSync(new URL("../build/entitlements.mac.plist", import.meta.url), "utf8"), /com\.apple\.security\.device\.audio-input/);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.gofartherSigned, undefined, "unsigned unless the build signs it");
});

test("U-quit1 Restart tells the app it is quitting before the updater closes the windows (a kept window hid itself: owner's Mac, 2026-12-18)", async () => {
  const au = fake(); const order = [];
  au.quitAndInstall = () => order.push("install");
  const up = makeUpdater({ autoUpdater: au, platform: "win32", openExternal: () => {}, onQuit: () => order.push("quitting"), timers });
  await up.check(); await up.install();
  assert.deepEqual(order, ["quitting", "install"]);
  order.length = 0; await up.install(); // (ready: the Restart button again)
  assert.deepEqual(order, ["quitting", "install"]);
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /onQuit: \(\) => \{ quitting = true; \}/);
});
