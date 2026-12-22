// APP UPDATES AT THEIR LIMITS (2026-12-22; docs/features/settings-accounts-updates.md; updater.js, agent-ota.js, whats-new.js).
// Stand-ins only: nothing is published or fetched from outside.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeUpdater, plainWhy, menuWords } = require("../updater.js");
const { makeAgentOta } = require("../agent-ota.js");
const { makeWhatsNew } = require("../whats-new.js");
const temp = () => fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "upd-")));
const timers = { setInterval: () => 1, clearInterval: () => {} };
function fake(o = {}) {
  const u = new EventEmitter(); u.quits = 0; u.downloads = 0;
  u.checkForUpdates = async () => { if (o.offline) { const e = new Error("net::ERR_INTERNET_DISCONNECTED"); u.emit("error", e); throw e; } u.emit(o.none ? "update-not-available" : "update-available", { version: o.version || "0.1.9" }); };
  u.downloadUpdate = async () => { u.downloads++; u.emit("download-progress", { percent: 10 }); if (o.fail) { u.emit("error", o.fail); throw o.fail; } u.emit("update-downloaded", { version: o.version || "0.1.9" }); };
  u.quitAndInstall = () => { u.quits++; if (o.noFile) u.emit("error", new Error("No update filepath provided, can't quit and install")); };
  return { u, o };
}
const mk = (u, more = {}) => makeUpdater({ autoUpdater: u, platform: "win32", openExternal: () => {}, timers, ...more });

test("UP1 Check for Updates while offline says it couldn't check, not 'up to date'; the next good check clears that", async () => {
  const { u, o } = fake({ offline: true }), up = mk(u);
  let s = await up.check(); assert.equal(s.state, "none"); assert.equal(up.failed(), true);
  assert.match(menuWords(s, { failed: up.failed(), current: "0.1.8" }).message, /^Couldn’t check for updates/);
  o.offline = false; o.none = true; s = await up.check(); assert.equal(up.failed(), false);
  assert.equal(menuWords(s, { failed: up.failed(), current: "0.1.8" }).message, "Go Farther is up to date (0.1.8).");
});

test("UP2 the menu's words and buttons for every state", () => {
  assert.deepEqual(menuWords({ state: "available", version: "0.2.0" }), { message: "Go Farther 0.2.0 is available.", buttons: ["Download update", "Later"], go: true });
  assert.deepEqual(menuWords({ state: "available", version: "0.2.0", manual: true }).buttons, ["Download from the website", "Later"]);
  assert.deepEqual(menuWords({ state: "downloading", version: "0.2.0", percent: 40 }), { message: "Go Farther 0.2.0 is downloading (40%).", buttons: ["OK"], go: false });
  assert.deepEqual(menuWords({ state: "ready", version: "0.2.0" }), { message: "Go Farther 0.2.0 is ready.", buttons: ["Restart to update", "Later"], go: true });
});

test("UP3 a failed download says why and can be tried again: no space, a bad checksum or signature, no connection, anything else", async () => {
  for (const [e, want] of [[Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" }), "Not enough space on this computer."], [new Error("sha512 checksum mismatch, expected a, got b"), "The file didn’t pass its check, so it wasn’t installed."],
    [new Error("New version 0.1.9 is not signed by the application owner"), "The file didn’t pass its check, so it wasn’t installed."], [new Error("net::ERR_CONNECTION_RESET"), "No connection. Try again."], [new Error("HttpError: 404"), "The download didn’t finish. Try again."]]) {
    const { u, o } = fake({ fail: e }), up = mk(u); await up.check(); await up.install();
    assert.deepEqual(up.status(), { state: "available", version: "0.1.9", error: want, manual: false }); assert.equal(u.quits, 0);
    o.fail = null; await up.install(); assert.equal(up.status().state, "ready"); assert.equal(up.status().error, undefined); assert.equal(u.quits, 1);
  }
  assert.equal(plainWhy(null), "The download didn’t finish. Try again.");
});

test("UP4 Restart with its file gone: back to Download, and the app is not left quitting", async () => {
  const { u } = fake({ noFile: true }); let quitting = false;
  const up = mk(u, { onQuit: () => { quitting = true; }, onStay: () => { quitting = false; } });
  await up.check(); await up.install(); assert.equal(quitting, false); assert.equal(up.status().state, "available"); assert.match(up.status().error, /install didn’t finish/);
  u.quitAndInstall = () => { throw new Error("spawn UNKNOWN"); }; await up.install(); assert.equal(quitting, false); assert.equal(up.status().state, "available");
});

test("UP5 clicked twice, checked during a download, a newer version found before the click, one taken back", async () => {
  const { u, o } = fake(); let done; u.downloadUpdate = () => { u.downloads++; return new Promise((r) => { done = () => { u.emit("update-downloaded", { version: "0.1.10" }); r(); }; }); };
  const up = mk(u); await up.check(); o.version = "0.1.10"; await up.check(); assert.equal(up.status().version, "0.1.10", "the newest, two versions on");
  const a = up.install(), b = up.install(); await b; const c = await up.check(); assert.equal(c.state, "downloading"); assert.equal(u.downloads, 1);
  done(); await a; assert.equal(up.status().version, "0.1.10"); assert.equal(u.quits, 1);
  const y = fake(), z = mk(y.u); await z.check(); y.o.none = true; await z.check(); assert.equal(z.status().state, "none");
});

// ── The agent's code over the air, from a stand-in site ──
function bundle(version, files = { "coder-local.mjs": "export const v = '" + version + "';" }) {
  const gz = zlib.gzipSync(JSON.stringify({ version, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString("base64")])) }));
  return { gz, m: { version, file: "agent-" + version + ".json.gz", sha256: crypto.createHash("sha256").update(gz).digest("hex"), size: gz.length } };
}
async function siteOf(t, b) {
  const st = { b, manifest: null, cut: false, wait: 0, hits: [] };
  const srv = createServer((q, s) => { st.hits.push(q.url); setTimeout(() => { if (q.url.includes("manifest")) return s.end(st.manifest !== null ? st.manifest : JSON.stringify(st.b.m)); if (st.cut) { s.writeHead(200, { "content-length": st.b.gz.length }); s.write(st.b.gz.subarray(0, 10)); return setTimeout(() => s.destroy(), 20); } s.end(st.b.gz); }, st.wait); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); t.after(() => { srv.closeAllConnections(); srv.close(); });
  const dir = join(temp(), "agent");
  return { st, dir, ota: makeAgentOta({ dir, bundled: "/packed/coder-local.mjs", server: "http://127.0.0.1:" + srv.address().port, publicKey: "", log: () => {} }) };
}
test("UP6 agent update: every odd manifest keeps what is here", async (t) => {
  const { st, ota } = await siteOf(t, bundle("v1")); assert.equal((await ota.check()).updated, true);
  const m = bundle("v2").m;
  for (const bad of ["", "null", "[]", "5", "\"x\"", "{", "<html>busy</html>", JSON.stringify({ ...m, version: "../v2" }), JSON.stringify({ ...m, version: 2 }), JSON.stringify({ ...m, file: "other.gz" }), JSON.stringify({ ...m, size: 0 }), JSON.stringify({ ...m, size: 31 * 1024 * 1024 }), JSON.stringify({ ...m, size: "9" }), JSON.stringify({ ...m, sha256: m.sha256.toUpperCase() })]) {
    st.manifest = bad; const r = await ota.check(); assert.equal(r.updated, false, bad); assert.ok(r.error, bad); assert.equal(ota.script().version, "v1");
  }
});
test("UP7 agent update: the download cut halfway, then whole; no space on the disk leaves no half version", async (t) => {
  const { st, dir, ota } = await siteOf(t, bundle("v1")); st.cut = true;
  assert.ok((await ota.check()).error); assert.equal(ota.script().from, "bundled"); st.cut = false;
  const w = fs.writeFileSync;
  for (const which of [/coder-local/, /current\.json\.tmp$/]) {
    fs.writeFileSync = (f, ...a) => { if (which.test(String(f))) { w(f, "half"); throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }); } return w(f, ...a); };
    let r; try { r = await ota.check(); } finally { fs.writeFileSync = w; }
    assert.match(r.error, /ENOSPC/); assert.equal(ota.script().from, "bundled"); assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith(".") || n.endsWith(".tmp")), []);
  }
  assert.equal((await ota.check()).updated, true); assert.equal(ota.script().version, "v1");
});
test("UP8 agent update: a file held for a moment (a virus scanner on Windows) is waited for", async (t) => {
  const { ota } = await siteOf(t, bundle("v1")); const ren = fs.renameSync; let n = 0;
  fs.renameSync = (...a) => { if (n++ < 2) throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" }); return ren(...a); };
  try { assert.equal((await ota.check()).updated, true); } finally { fs.renameSync = ren; } assert.equal(ota.script().version, "v1");
});
test("UP9 agent update during a running chat: its version stays; the next chat gets the new one; versions in between are skipped", async (t) => {
  const { st, dir, ota } = await siteOf(t, bundle("v1")); await ota.check(); const free = ota.hold(ota.script().script);
  for (const v of ["v4", "v5", "v6"]) { st.b = bundle(v); await ota.check(); await new Promise((r) => setTimeout(r, 15)); }
  assert.equal(ota.script().version, "v6"); assert.ok(fs.existsSync(join(dir, "v1", "coder-local.mjs"))); free(); assert.equal(fs.existsSync(join(dir, "v1")), false);
  st.wait = 60; st.b = bundle("v7"); const hits = st.hits.length; const [a, b] = await Promise.all([ota.check(), ota.check()]); assert.equal(a, b, "asked twice at once: one check"); assert.equal(st.hits.length, hits + 2);
});

test("UP10 What's new after several versions were skipped, a damaged record, and no notes", () => {
  const d = temp(), dir = join(d, "notes"), file = join(d, "w.json"); fs.mkdirSync(dir); for (const v of ["0.1.5", "0.1.8", "0.1.12"]) fs.writeFileSync(join(dir, v + ".md"), "New: thing " + v + "\n");
  const at = (version) => makeWhatsNew({ file, version, dir });
  fs.writeFileSync(file, JSON.stringify({ lastVersionSeen: "0.1.5" })); let w = at("0.1.12"); assert.deepEqual(w.pending(), { version: "0.1.12", fixed: [], new: ["thing 0.1.12"], auto: true });
  assert.deepEqual(w.all().versions.map((x) => x.version), ["0.1.12", "0.1.8", "0.1.5"], "the skipped ones are in All updates");
  w.opened(); assert.equal(at("0.1.12").pending().auto, false); w.shown(); assert.equal(at("0.1.12").pending(), null);
  for (const bad of ["", "null", "[]", "{\"lastVersionSeen\":7}"]) { fs.writeFileSync(file, bad); assert.equal(at("0.1.12").pending(), null, bad); assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).lastVersionSeen, "0.1.12"); }
});
