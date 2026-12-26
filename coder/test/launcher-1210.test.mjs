// LET MY PHONE OPEN THE APP (owner, 2026-12-10). The Worker's helper routes (src/coder-remote.mjs) with an in-memory bucket
// that counts writes, the helper's loop (desktop/launcher/launcher.js) with a fake fetch and a fake spawn, its registration
// per platform (desktop/launcher-setup.js) with fs faked, and the phone's "Open the app on my computer" in Chromium.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { handleRemote, OFFLINE_MS, LAUNCHER_POLL_MS, LAUNCHER_SEEN_MS, LAUNCHER_ONLINE_MS, OPEN_TTL_MS, launcherParts } from "../src/coder-remote.mjs";
import { desktopCredential } from "../src/coder-local.mjs";

const require = createRequire(import.meta.url);
const { tick, openApp, POLL_MS } = require("../desktop/launcher/launcher.js");
const { makeLauncherSetup, registration } = require("../desktop/launcher-setup.js");

function bucket() {
  const m = new Map();
  const b = {
    m, writes: 0, reads: 0,
    get: async (k) => { b.reads++; return m.has(k) ? { text: async () => m.get(k) } : null; },
    head: async (k) => (m.has(k) ? {} : null),
    put: async (k, v) => { b.writes++; m.set(k, String(v)); },
    delete: async (k) => { if (m.has(k)) b.writes++; m.delete(k); },
    list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }),
  };
  return b;
}
const INST = "0123456789abcdef0123456789abcdef";
const UID = "ana-uid-0001";
async function world() {
  const b = bucket();
  const env = { CODER_BUCKET: b, CODER_TOKEN_KEY: "test-only-key-material-not-a-real-secret-0123456789" };
  await b.put("coder/" + UID + "/desktop-installs.json", JSON.stringify([{ id: INST }]));
  const cred = await desktopCredential(env, UID, INST);
  const deps = { authUser: async (r) => ((r.headers.get("authorization") || "") === "Bearer ana" ? { id: UID } : null), coderAllowed: () => true };
  let t = 10_000_000;
  const go = (path, { method = "GET", body, headers = {}, auth = "Bearer ana" } = {}) => handleRemote(new Request("https://gofarther.dev/api/coder/remote/" + path, { method, headers: { ...(auth ? { authorization: auth } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }), env, deps, { now: t }).then(async (r) => ({ status: r.status, data: await r.json() }));
  const key = (on) => go("launcher-key", { method: "POST", body: { on, computer: "ana-pc" }, headers: { "x-coder-desktop": cred } });
  const beat = (lcred, body) => go("launcher", { method: "POST", auth: "", body: body || { installId: INST }, headers: { "x-coder-launcher": lcred } });
  const sync = (body = {}) => go("sync", { method: "POST", body: { protocol: 1, computer: "ana-pc", version: "1", ...body }, headers: { "x-coder-desktop": cred } });
  return { b, env, go, key, beat, sync, tick: (ms) => { t += ms; } };
}

test("L1 the helper's secret: made only by the desktop app (sign-in + desktop credential, no Origin); only its hash is kept; off revokes it", async () => {
  const w = await world();
  assert.equal((await w.go("launcher-key", { method: "POST", body: { on: true } })).status, 403, "no desktop credential");
  assert.equal((await w.go("launcher-key", { method: "POST", body: { on: true }, headers: { "x-coder-desktop": "x" } })).status, 403);
  const k = await w.key(true);
  assert.equal(k.status, 200);
  const p = launcherParts(k.data.credential);
  assert.equal(p.uid, UID); assert.equal(p.install, INST);
  const rec = w.b.m.get("coder/" + UID + "/remote/" + INST + "/launcher.json");
  assert.doesNotMatch(rec, new RegExp(p.secret), "the secret itself is never stored");
  assert.equal((await w.beat(k.data.credential)).status, 200);
  assert.equal((await w.beat(k.data.credential.slice(0, -2) + "zz")).status, 401, "a wrong secret");
  assert.equal((await w.beat(k.data.credential, { installId: "f".repeat(32) })).status, 401, "another install");
  assert.equal((await w.go("launcher", { method: "POST", auth: "", body: { installId: INST }, headers: { "x-coder-launcher": k.data.credential, origin: "https://evil.example" } })).status, 403, "a page can't");
  await w.key(false);
  const r = await w.beat(k.data.credential);
  assert.equal(r.status, 401); assert.equal(r.data.code, "revoked");
  // A new turn-on gives a new secret; the old one stays dead.
  const k2 = await w.key(true);
  assert.notEqual(k2.data.credential, k.data.credential);
  assert.equal((await w.beat(k.data.credential)).status, 401);
  // The helper's secret can't sign in to anything else.
  assert.equal((await w.go("list", { auth: "", headers: { "x-coder-launcher": k2.data.credential } })).status, 401);
  assert.equal((await w.go("sync", { method: "POST", auth: "", body: {}, headers: { "x-coder-launcher": k2.data.credential } })).status, 401);
});

test("L2 the helper can only heartbeat and ack: any other field is refused; the only thing it is ever told is 'open'", async () => {
  const w = await world();
  const c = (await w.key(true)).data.credential;
  for (const bad of [{ installId: INST, command: "ls" }, { installId: INST, kind: "send", text: "hi" }, { installId: INST, file: "/etc/passwd" }, { installId: INST, ack: 5 }])
    assert.equal((await w.beat(c, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await w.go("launcher", { method: "GET", auth: "", headers: { "x-coder-launcher": c } })).status, 405);
  const r = await w.beat(c);
  assert.deepEqual(Object.keys(r.data).sort(), ["ok", "open", "poll"]);
  assert.equal(r.data.open, null);
});

test("L3 kill switch: CODER_REMOTE_OFF turns the helper's routes and the phone's open off too", async () => {
  const w = await world();
  const c = (await w.key(true)).data.credential;
  w.env.CODER_REMOTE_OFF = "on";
  assert.equal((await w.beat(c)).status, 403);
  assert.equal((await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } })).status, 403);
  assert.equal((await w.key(true)).status, 403);
});

test("L4 App closed: the phone sees it, asks once, the helper gets 'open' and acks; a request not acked in 5 minutes is dropped", async () => {
  const w = await world();
  const c = (await w.key(true)).data.credential;
  // Before the helper's first heartbeat it doesn't count as running.
  assert.equal((await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } })).status, 409);
  await w.beat(c);
  let l = await w.go("list");
  assert.equal(l.data.computers.length, 1, "shown even with no connected chats");
  assert.equal(l.data.computers[0].appClosed, true); assert.equal(l.data.computers[0].reason, "appclosed"); assert.equal(l.data.computers[0].computer, "ana-pc");
  const o = await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } });
  assert.equal(o.status, 200);
  assert.equal((await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } })).data.id, o.data.id, "one pending request");
  assert.equal((await w.go("list")).data.computers[0].opening, true);
  const h = await w.beat(c);
  assert.deepEqual(h.data.open, { kind: "open", id: o.data.id });
  await w.beat(c, { installId: INST, ack: o.data.id });
  assert.equal((await w.beat(c)).data.open, null, "acked");
  // The app is open: not "App closed", and the phone's ask is a no-op.
  await w.sync({});
  l = await w.go("list");
  assert.equal(l.data.computers.length, 0, "online with no chats: nothing to show (as before)");
  assert.equal((await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } })).data.already, true);
  // Closed again; an ask that is never acked goes stale.
  w.tick(OFFLINE_MS + 1);
  const o2 = await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } });
  w.tick(OPEN_TTL_MS + 1);
  assert.equal((await w.beat(c)).data.open, null, "stale");
  assert.equal(w.b.m.has("coder/" + UID + "/remote/" + INST + "/open.json"), false);
  assert.ok(o2.data.id);
  // The helper stops: after LAUNCHER_ONLINE_MS the computer is just offline (and with no chats, not listed).
  w.tick(LAUNCHER_ONLINE_MS + 1);
  assert.equal((await w.go("list")).data.computers.length, 0);
  assert.equal((await w.go("command", { method: "POST", body: { kind: "openApp", install: INST } })).data.code, "nohelper");
  // Another account can't ask this computer.
  assert.equal((await w.go("command", { method: "POST", auth: "Bearer bob", body: { kind: "openApp", install: INST } })).status, 401);
});

test("L5 cost: the helper checks every 2 minutes; heartbeats are reads only; 'last seen' is written at most every 5 minutes", async () => {
  const w = await world();
  const c = (await w.key(true)).data.credential;
  assert.equal(LAUNCHER_POLL_MS, 120_000); assert.equal(POLL_MS, 120_000);
  assert.equal((await w.beat(c)).data.poll, 120_000); // (the first one writes "seen")
  const before = w.b.writes;
  w.tick(120_000); await w.beat(c); w.tick(120_000); await w.beat(c); // 4 minutes
  assert.equal(w.b.writes, before, "no writes for 2 heartbeats");
  w.tick(120_000); await w.beat(c);
  assert.equal(w.b.writes, before + 1, "one write after 6 minutes (every third check)");
  // A month (30 days) at one check every 2 minutes: 21,600 requests; "last seen" every third check: 7,200 writes.
  let writes = 0, seen = 0;
  for (let t = 0; t < 30 * 24 * 3600_000; t += LAUNCHER_POLL_MS) if (t - seen >= LAUNCHER_SEEN_MS || t === 0) { writes++; seen = t; }
  assert.equal(30 * 24 * 3600_000 / LAUNCHER_POLL_MS, 21_600);
  assert.equal(writes, 7_200);
  // The helper still counts as running between two writes (the phone's button doesn't flicker).
  assert.ok(LAUNCHER_ONLINE_MS > LAUNCHER_SEEN_MS + LAUNCHER_POLL_MS);
});

// ── The helper's loop ───────────────────────────────────────────────────────────────────────────────────────────────────
function cfg(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "launcher-"));
  const file = join(dir, "launcher.json");
  writeFileSync(file, JSON.stringify({ server: "https://gofarther.dev", installId: INST, credential: UID + "." + INST + "." + "s".repeat(43), exe: "/Apps/Go Farther", args: ["--hidden"], ...extra }));
  return file;
}
test("L6 helper loop: heartbeat with only installId; on 'open' it starts the app hidden (not as its child) and acks; nothing else is acted on", async () => {
  const file = cfg();
  const calls = [], spawned = [];
  let answer = { ok: true, open: { kind: "open", id: "r1" }, poll: 120000 };
  const fetchFn = async (url, init) => { calls.push([url, init.headers["x-coder-launcher"], JSON.parse(init.body)]); const a = answer; return { ok: true, status: 200, json: async () => a }; };
  const spawnFn = (exe, args, o) => { spawned.push([exe, args, o.detached, o.env.ELECTRON_RUN_AS_NODE]); return { unref() {}, on() {} }; };
  const r = await tick({ file, fetchFn, spawnFn });
  assert.equal(r.wait, 120000);
  assert.deepEqual(spawned, [["/Apps/Go Farther", ["--hidden"], true, undefined]]);
  assert.deepEqual(calls.map((x) => x[2]), [{ installId: INST }, { installId: INST, ack: "r1" }]);
  assert.ok(calls.every((x) => x[0] === "https://gofarther.dev/api/coder/remote/launcher" && x[1].startsWith(UID + ".")));
  // Anything but "open" is ignored.
  answer = { ok: true, open: { kind: "run", id: "r2", command: "rm -rf /" }, poll: 30000 };
  spawned.length = 0; calls.length = 0;
  await tick({ file, fetchFn, spawnFn });
  assert.deepEqual(spawned, []); assert.equal(calls.length, 1);
});
test("L7 helper loop: stops when turned off (401) or its settings are gone; backs off when the server can't be reached", async () => {
  const file = cfg();
  assert.equal((await tick({ file, fetchFn: async () => ({ ok: false, status: 401, json: async () => ({}) }), spawnFn: () => assert.fail() })).stop, "turned off");
  assert.equal((await tick({ file: file + ".gone", fetchFn: () => assert.fail(), spawnFn: () => assert.fail() })).stop, "no settings");
  const state = { fails: 0 };
  const a = await tick({ file, state, fetchFn: async () => { throw new Error("offline"); }, spawnFn: () => assert.fail() });
  const b = await tick({ file, state, fetchFn: async () => { throw new Error("offline"); }, spawnFn: () => assert.fail() });
  assert.ok(b.wait > a.wait && a.wait > 120000);
  let env = null;
  openApp({ exe: "x", args: ["--hidden"] }, (e, a2, o) => { env = o.env; return { unref() {}, on() {} }; });
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined, "the app starts as the app, not as Node");
});

// ── Registration per platform ───────────────────────────────────────────────────────────────────────────────────────────
test("L8 registration: Mac LaunchAgent, Windows Startup script, Linux autostart; each runs the app's program as Node with the helper", () => {
  const mac = registration({ platform: "darwin", home: "/Users/ana", exe: "/Applications/Go Farther.app/Contents/MacOS/Go Farther", script: "/Applications/Go Farther.app/Contents/Resources/launcher/launcher.js", config: "/Users/ana/Library/Application Support/Go Farther/launcher.json" });
  assert.equal(mac.file, "/Users/ana/Library/LaunchAgents/dev.gofarther.launcher.plist");
  assert.match(mac.body, /<key>ELECTRON_RUN_AS_NODE<\/key><string>1<\/string>/);
  assert.match(mac.body, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(mac.body, /<string>\/Applications\/Go Farther\.app\/Contents\/MacOS\/Go Farther<\/string><string>[^<]*launcher\.js<\/string>/);
  const win = registration({ platform: "win32", appData: "C:\\Users\\ana\\AppData\\Roaming", exe: "C:\\Users\\ana\\AppData\\Local\\Programs\\Go Farther\\Go Farther.exe", script: "C:\\x\\resources\\launcher\\launcher.js", config: "C:\\Users\\ana\\AppData\\Roaming\\Go Farther\\launcher.json" });
  assert.equal(win.file, "C:\\Users\\ana\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Go Farther helper.vbs");
  assert.match(win.body, /ELECTRON_RUN_AS_NODE"\) = "1"/);
  assert.match(win.body, /sh\.Run """C:\\Users\\ana\\AppData\\Local\\Programs\\Go Farther\\Go Farther\.exe"" ""C:\\x\\resources\\launcher\\launcher\.js"" ""[^"]+launcher\.json""", 0, False/);
  const lin = registration({ platform: "linux", home: "/home/ana", exe: "/opt/gf/gofarther", script: "/opt/gf/launcher.js", config: "/home/ana/.config/Go Farther/launcher.json" });
  assert.equal(lin.file, "/home/ana/.config/autostart/gofarther-launcher.desktop");
  assert.match(lin.body, /Exec=env ELECTRON_RUN_AS_NODE=1 '\/opt\/gf\/gofarther' '\/opt\/gf\/launcher\.js' '\/home\/ana\/\.config\/Go Farther\/launcher\.json'/);
});

function fakeFs() {
  const files = new Map(), modes = new Map();
  return { files, modes,
    existsSync: (f) => files.has(f), readFileSync: (f) => { if (!files.has(f)) throw new Error("ENOENT"); return files.get(f); },
    writeFileSync: (f, v, o) => { files.set(f, String(v)); if (o && o.mode) modes.set(f, o.mode); }, mkdirSync: () => {}, chmodSync: (f, m) => modes.set(f, m), unlinkSync: (f) => files.delete(f) };
}
test("L9 turning it on: the secret comes from the server and is written only to the 0600 settings file; registration written; helper started; off removes all and revokes", async () => {
  for (const platform of ["darwin", "win32", "linux"]) {
    const fsx = fakeFs(), spawned = [], exec = [], fetched = [];
    const fetchFn = async (u, init) => { fetched.push([u, init.headers["x-coder-desktop"], JSON.parse(init.body)]); return { ok: true, json: async () => (JSON.parse(init.body).on ? { ok: true, credential: UID + "." + INST + "." + "s".repeat(43) } : { ok: true }) }; };
    const L = makeLauncherSetup({ server: "https://gofarther.dev", userData: "/data", exe: "/app/gf", script: "/app/launcher.js", platform, home: "/home/ana", appData: "C:\\R", computer: "pc", local: { credential: () => "desk-cred" }, fsx,
      spawnFn: (e, a, o) => { spawned.push([e, a, o.env.ELECTRON_RUN_AS_NODE]); return { on() {}, unref() {} }; }, execFn: (c, a, cb) => { exec.push([c, ...a]); if (cb) cb(); }, fetchFn, getuid: () => 501 });
    assert.equal(L.isOn(), false);
    assert.equal((await L.enable({})).ok, false, "signed out: nothing");
    const r = await L.enable({ token: "t", proof: "p" });
    assert.deepEqual(r, { ok: true, on: true }, platform + ": the page never gets the secret");
    assert.equal(fetched[0][0], "https://gofarther.dev/api/coder/remote/launcher-key"); assert.equal(fetched[0][1], "desk-cred");
    const conf = JSON.parse(fsx.files.get(L.config));
    assert.equal(conf.installId, INST); assert.equal(fsx.modes.get(L.config), 0o600);
    assert.ok(fsx.files.has(L.registration().file));
    assert.equal(L.isOn(), true);
    if (platform === "darwin") assert.deepEqual(exec.at(-1), ["launchctl", "bootstrap", "gui/501", "/home/ana/Library/LaunchAgents/dev.gofarther.launcher.plist"]);
    else assert.deepEqual(spawned, [["/app/gf", ["/app/launcher.js", L.config], "1"]]);
    const off = await L.disable({ token: "t", proof: "p" });
    assert.equal(off.serverOff, true); assert.deepEqual(fetched.at(-1)[2], { on: false, computer: "pc" });
    assert.equal(fsx.files.size, 0, platform + ": everything removed"); assert.equal(L.isOn(), false);
  }
});

test("L10 the app: the helper ships as an extra resource; uninstall on Windows removes it; Quit and stop the helper; the IPC carries no secret back", () => {
  const pkg = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
  assert.ok(pkg.build.extraResources.some((r) => r.from === "launcher" && r.to === "launcher" && r.filter.includes("launcher.js")));
  assert.ok(pkg.build.files.includes("launcher-setup.js"));
  assert.equal(pkg.build.nsis.include, "build/installer.nsh");
  assert.match(readFileSync(new URL("../desktop/build/installer.nsh", import.meta.url), "utf8"), /customUnInstall[\s\S]*Startup\\Go Farther helper\.vbs/);
  const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
  assert.match(main, /label: "Quit and stop the helper"/);
  assert.match(main, /ipcMain\.handle\("remote:launcher", allowed\(/);
  const helper = readFileSync(new URL("../desktop/launcher/launcher.js", import.meta.url), "utf8");
  assert.doesNotMatch(helper, /require\("electron"\)|exec\(|execSync|readdir|child_process"\)\.exec\b/, "the helper runs nothing but the app");
});

// ── The phone ───────────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const PHONE = "window.Capacitor = { isNativePlatform: () => true, Plugins: {} };";

test("L11 browser (phone app): an App closed computer has 'Open the app on my computer'; pressing it shows Opening… then the computer's chats online", skip, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: "block" });
    await ctx.addInitScript(() => { window.gfRemoteShown = true; }); // (Remote Control is parked since 2026-12-24: shown here, for its own tests)
    await ctx.addInitScript(PHONE);
    const state = { open: false, asked: [] };
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url());
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname === "/api/coder/remote/list") return j({ ok: true, computers: [state.open
        ? { install: INST, computer: "ana-pc", online: true, reason: "", chats: [{ chat: "local-rc1", title: "Fix the cart", folder: "/x/shop", branch: "main", status: "idle" }] }
        : { install: INST, computer: "ana-pc", online: false, reason: "appclosed", appClosed: true, opening: state.asked.length > 0, chats: [{ chat: "local-rc1", title: "Fix the cart", folder: "/x/shop", branch: "main", status: "idle" }] }] });
      if (u.pathname === "/api/coder/remote/command") { state.asked.push(JSON.parse(req.postData() || "{}")); setTimeout(() => { state.open = true; }, 1500); return j({ ok: true, id: "r1" }); }
      if (u.pathname === "/api/coder/projects") return j({ projects: [] });
      if (u.pathname === "/api/coder/github") return j({ connected: true, login: "ana" });
      if (u.pathname.startsWith("/api/")) return j({});
      const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
    });
    await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    const errors = [];
    ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
    const p = await ctx.newPage();
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#gfApp #cdMenu", { timeout: 30000 }); await p.click("#gfApp #cdMenu"); // (a phone opens on New chat; its chats are in the menu)
    await p.waitForSelector(".gf-rc-open", { timeout: 30000 });
    assert.match(await p.textContent(".gf-rc-comp"), /ana-pc[\s\S]*App closed/);
    assert.equal(await p.textContent(".gf-rc-open"), "Open the app on my computer");
    if (process.env.LAUNCHER_SHOT) await p.screenshot({ path: process.env.LAUNCHER_SHOT + "-closed.png" });
    await p.evaluate(() => document.querySelector(".gf-rc-open").click());
    await p.waitForFunction(() => { const b = document.querySelector(".gf-rc-open"); return b && b.textContent === "Opening…" && b.disabled; }, null, { timeout: 5000 });
    if (process.env.LAUNCHER_SHOT) await p.screenshot({ path: process.env.LAUNCHER_SHOT + "-opening.png" });
    assert.deepEqual(state.asked, [{ kind: "openApp", install: INST }]);
    await p.waitForSelector(".gf-rc-dot.is-on", { timeout: 15000 });
    assert.equal(await p.$(".gf-rc-open"), null, "the button goes once the computer is online");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// APP OPEN, NO CHATS CONNECTED (live test 2026-12-10: the phone said "App closed" while the app was open).
test("L12 app presence: an open app with no chats beats with `app: true`; the phone sees it online with no Open button; quitting says bye at once", async () => {
  const { APP_BEAT_MS, APP_SEEN_MS, APP_ONLINE_MS } = await import("../src/coder-remote.mjs");
  assert.equal(APP_BEAT_MS, 60_000); assert.equal(APP_SEEN_MS, 5 * 60_000); assert.ok(APP_ONLINE_MS > APP_SEEN_MS + APP_BEAT_MS);
  const w = await world();
  const c = (await w.key(true)).data.credential;
  await w.beat(c);
  const r = await w.sync({ app: true });
  assert.equal(r.status, 200); assert.equal(r.data.poll, APP_BEAT_MS); assert.deepEqual(r.data.commands, []);
  let l = (await w.go("list")).data.computers;
  assert.equal(l.length, 1); assert.equal(l[0].online, true); assert.equal(l[0].appOpen, true);
  assert.ok(!l[0].appClosed, "no Open the app button"); assert.deepEqual(l[0].chats, []);
  // Still online 6 minutes later with beats every minute.
  for (let i = 0; i < 6; i++) { w.tick(APP_BEAT_MS); await w.sync({ app: true }); }
  l = (await w.go("list")).data.computers;
  assert.equal(l[0].online, true);
  // Quit: bye -> closed at once, and the helper offers to open it.
  await w.sync({ bye: "quit" });
  l = (await w.go("list")).data.computers;
  assert.equal(l[0].online, false); assert.equal(l[0].appClosed, true);
  // A crash (no bye): closed after APP_ONLINE_MS.
  await w.sync({ app: true });
  w.tick(APP_ONLINE_MS + 1000); await w.beat(c);
  l = (await w.go("list")).data.computers;
  assert.equal(l[0].appClosed, true);
});

test("L13 app presence cost: an hour of beats is 120 reads (the credential check and computer.json) and at most 13 writes, with no lists; a connected chat still uses the fast beat", async () => {
  const w = await world();
  await w.sync({ app: true });
  let lists = 0; const list = w.b.list; w.b.list = async (o) => { lists++; return list(o); };
  const w0 = w.b.writes, r0 = w.b.reads;
  for (let i = 0; i < 60; i++) { w.tick(60_000); await w.sync({ app: true }); }
  assert.ok(w.b.writes - w0 <= 13, "writes " + (w.b.writes - w0));
  assert.equal(w.b.reads - r0, 120); assert.equal(lists, 0);
  // A chat's sync (no `app`) switches back to the 15-second rule.
  const r = await w.sync({ chats: [] });
  assert.equal(r.data.poll, 3000);
  w.tick(20_000);
  assert.equal((await w.go("list")).data.computers.length, 0, "no chats, no helper, past 15 s: not listed");
  // `app` with chats/gone/done is an ordinary sync.
  const r2 = await w.sync({ app: true, done: ["abcdef1"] });
  assert.equal(r2.data.poll, 3000);
});

test("L14 desktop: sync passes `app: true`; bye() sends `bye: quit` with the last beat's sign-in and never waits long", async () => {
  const { makeRemote } = require("../desktop/remote.js");
  const dir = mkdtempSync(join(tmpdir(), "rc-app-"));
  const sent = [];
  let hang = false;
  const fetchFn = async (url, o) => { sent.push({ url, headers: o.headers, body: JSON.parse(o.body) }); if (hang) await new Promise(() => {}); return { status: 200, json: async () => ({ ok: true, commands: [], poll: 60000 }) }; };
  const r = makeRemote({ server: "https://gofarther.dev", file: join(dir, "remote.json"), local: { credential: () => "cred" }, computer: "ana-pc", fetchFn });
  assert.deepEqual(await r.bye(), { ok: false, reason: "none" }, "nothing to say before a beat");
  const s = await r.sync({ token: "tok", proof: "pf", app: true });
  assert.equal(s.ok, true); assert.equal(sent[0].body.app, true); assert.deepEqual(sent[0].body.chats, []);
  await r.bye();
  assert.equal(sent[1].body.bye, "quit"); assert.equal(sent[1].headers.authorization, "Bearer tok");
  await r.sync({ token: "tok", proof: "pf", app: true });
  hang = true;
  const t0 = Date.now(); const b = await r.bye(200);
  assert.equal(b.ok, false); assert.ok(Date.now() - t0 < 1500);
  const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
  assert.match(main, /before-quit[\s\S]*remoteCtl\.bye\(\)/);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(page, /rcPresence\(\)[\s\S]*app: true/);
  assert.match(page, /No chats connected/);
});
