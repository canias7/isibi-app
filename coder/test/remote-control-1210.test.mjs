// REMOTE CONTROL, PHASE 1 (owner, 2026-12-10). The Worker's routes (src/coder-remote.mjs) with an in-memory bucket, the
// desktop relay (desktop/remote.js) with a fake fetch, and the page in Chromium with a fake desktop bridge and a fake phone app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { handleRemote, OFFLINE_MS, scrubText, commandOf, REMOTE_ERRORS } from "../src/coder-remote.mjs";
import { desktopCredential } from "../src/coder-local.mjs";

const require = createRequire(import.meta.url);
const { makeRemote, reasonOf, hideOnClose, loginItem, startedHidden, startMode } = require("../desktop/remote.js");

// ── The Worker ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function bucket() {
  const m = new Map();
  return {
    m,
    get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null),
    head: async (k) => (m.has(k) ? {} : null),
    // (A write "only if not there yet" (If-None-Match: *) is refused with null when it is there, as R2 does. 2026-12-18.)
    put: async (k, v, o = {}) => { if (o.onlyIf instanceof Headers && o.onlyIf.get("if-none-match") === "*" && m.has(k)) return null; m.set(k, String(v)); return { key: k }; },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }),
  };
}
const INST = "0123456789abcdef0123456789abcdef";
const KEYV = "test-only-key-material-not-a-real-secret-0123456789";
async function world() {
  const b = bucket();
  const env = { CODER_BUCKET: b, CODER_TOKEN_KEY: KEYV };
  for (const uid of ["ana", "bob"]) await b.put("coder/" + uid + "/desktop-installs.json", JSON.stringify([{ id: INST }]));
  const cred = { ana: await desktopCredential(env, "ana", INST), bob: await desktopCredential(env, "bob", INST) };
  const deps = { authUser: async (r) => { const a = r.headers.get("authorization") || ""; return a === "Bearer ana" ? { id: "ana", email: "ana@x" } : a === "Bearer bob" ? { id: "bob", email: "bob@x" } : null; }, coderAllowed: () => true };
  let t = 1_000_000;
  const go = (path, { who = "ana", method = "GET", body, headers = {}, at } = {}) => handleRemote(new Request("https://gofarther.dev/api/coder/remote/" + path, { method, headers: { authorization: "Bearer " + who, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, deps, { now: at ?? t }).then(async (r) => ({ status: r.status, data: await r.json() }));
  const sync = (body, o = {}) => go("sync", { method: "POST", body: { protocol: 1, computer: "ana-mac", version: "1.2.0", ...body }, headers: { "x-coder-desktop": cred[o.who || "ana"] }, ...o });
  return { b, env, cred, go, sync, tick: (ms) => { t += ms; }, now: () => t };
}
const SNAP = (o = {}) => ({ chat: "local-abc1", title: "Fix the cart", folder: "/Users/ana/shop", branch: "main", status: "working", mode: "default", events: [{ type: "user", text: "fix it", at: 1 }, { type: "done", text: "key ghp_" + "a".repeat(36) + " found", at: 2 }], cards: [{ pid: "p1", kind: "permission", tool: "bash", what: "npm test", options: [["yes", "Yes"], ["no", "No"]] }], ...o });

test("RC1 the owner's kill switch turns every route off at once", async () => {
  const w = await world();
  w.env.CODER_REMOTE_OFF = "on";
  for (const p of ["list", "chat?install=" + INST + "&chat=local-abc1", "sync"]) {
    const r = await w.go(p, { method: p === "sync" ? "POST" : "GET", body: p === "sync" ? {} : undefined });
    assert.equal(r.status, 403, p); assert.equal(r.data.code, "off"); assert.equal(r.data.error, "Remote control is turned off");
  }
});

test("RC2 sync: only the desktop app's main process (no Origin) with this account's credential; signed out is refused", async () => {
  const w = await world();
  assert.equal((await w.go("sync", { who: "nobody", method: "POST", body: {} })).status, 401);
  assert.equal((await w.sync({}, { headers: { "x-coder-desktop": w.cred.ana, origin: "https://gofarther.dev" } })).status, 403, "a page can't");
  assert.equal((await w.sync({}, { headers: { "x-coder-desktop": w.cred.bob } })).status, 403, "another account's credential");
  assert.equal((await w.sync({})).status, 200);
});

test("RC3 a connected chat is stored scrubbed, keeps one remote id, is listed by computer with an online dot, and goes offline within seconds", async () => {
  const w = await world();
  await w.sync({ chats: [SNAP({ remoteId: "aaaabbbbcccc" })] });
  const stored = JSON.parse(w.b.m.get("coder/ana/remote/" + INST + "/chat/local-abc1.json"));
  assert.equal(stored.remoteId, "aaaabbbbcccc");
  assert.doesNotMatch(JSON.stringify(stored), /ghp_a{36}/, "the token is scrubbed");
  assert.match(stored.events[1].text, /\[secret hidden\]/);
  await w.sync({ chats: [SNAP({ remoteId: "zzzzzzzzzzzz", title: "Again" })] });
  assert.equal(JSON.parse(w.b.m.get("coder/ana/remote/" + INST + "/chat/local-abc1.json")).remoteId, "aaaabbbbcccc", "reattached, no new id");
  let l = await w.go("list");
  assert.equal(l.data.computers.length, 1); assert.equal(l.data.computers[0].computer, "ana-mac"); assert.equal(l.data.computers[0].online, true);
  assert.equal(l.data.computers[0].chats.length, 1, "no duplicates"); assert.equal(l.data.computers[0].chats[0].waiting, true);
  w.tick(OFFLINE_MS + 1);
  l = await w.go("list");
  assert.equal(l.data.computers[0].online, false); assert.equal(l.data.computers[0].reason, "offline");
  // Quitting says goodbye: offline at once.
  await w.sync({});
  assert.equal((await w.go("list")).data.computers[0].online, true);
  await w.sync({ bye: "quit" });
  assert.equal((await w.go("list")).data.computers[0].online, false);
  // Another account sees nothing.
  assert.deepEqual((await w.go("list", { who: "bob" })).data.computers, []);
  assert.equal((await w.go("chat?install=" + INST + "&chat=local-abc1", { who: "bob" })).status, 404);
});

test("RC4 commands: the phone's message is queued when the computer is offline and pulled by the desktop when it is back; done ones go", async () => {
  const w = await world();
  await w.sync({ chats: [SNAP()] });
  w.tick(OFFLINE_MS + 1);
  const c = await w.go("command", { method: "POST", body: { install: INST, chat: "local-abc1", kind: "send", text: "add a test" } });
  assert.equal(c.status, 200); assert.equal(c.data.queued, true);
  assert.deepEqual((await w.go("chat?install=" + INST + "&chat=local-abc1")).data.queued.map((q) => q.text), ["add a test"]);
  assert.equal((await w.go("chat?install=" + INST + "&chat=local-abc1")).data.reason, "offline");
  const s = await w.sync({});
  assert.deepEqual(s.data.commands.map((x) => [x.kind, x.text]), [["send", "add a test"]]);
  const s2 = await w.sync({ done: [s.data.commands[0].id] });
  assert.deepEqual(s2.data.commands, []);
  // Only Manual, Plan and Auto; nothing else can be sent.
  for (const bad of [{ kind: "mode", mode: "bypassPermissions" }, { kind: "mode", mode: "acceptEdits" }, { kind: "shell", text: "rm -rf /" }, { kind: "send", text: "  " }])
    assert.equal((await w.go("command", { method: "POST", body: { install: INST, chat: "local-abc1", ...bad } })).status, 400, JSON.stringify(bad));
  assert.equal(commandOf({ kind: "mode", mode: "plan" }).mode, "plan");
});

test("RC5 a card: the first answer wins, and it is no longer shown as waiting", async () => {
  const w = await world();
  await w.sync({ chats: [SNAP()] });
  const a = await w.go("command", { method: "POST", body: { install: INST, chat: "local-abc1", kind: "answer", pid: "p1", choice: "yes" } });
  assert.equal(a.status, 200);
  const b = await w.go("command", { method: "POST", body: { install: INST, chat: "local-abc1", kind: "answer", pid: "p1", choice: "no" } });
  assert.equal(b.status, 409); assert.equal(b.data.code, "answered");
  assert.deepEqual((await w.go("chat?install=" + INST + "&chat=local-abc1")).data.chat.cards, []);
  // Answered on the computer first: the published card is gone, so a late phone answer is refused.
  await w.sync({ chats: [SNAP({ cards: [] })] });
  assert.equal((await w.go("command", { method: "POST", body: { install: INST, chat: "local-abc1", kind: "answer", pid: "p9", choice: "yes" } })).status, 409);
});

test("RC6 archive syncs both ways with no dead entries; a disconnected chat leaves the list; old desktop apps are told to update", async () => {
  const w = await world();
  await w.sync({ chats: [SNAP(), SNAP({ chat: "local-two2", title: "Two" })] });
  const a = await w.go("command", { method: "POST", body: { install: INST, chat: "local-two2", kind: "archive" } });
  assert.equal(a.status, 200);
  assert.deepEqual((await w.go("list")).data.computers[0].chats.map((c) => c.chat), ["local-abc1"], "gone from the phone at once");
  assert.ok((await w.sync({})).data.commands.some((c) => c.kind === "archive" && c.chat === "local-two2"), "the computer archives its copy");
  await w.sync({ gone: ["local-abc1"] });
  assert.deepEqual((await w.go("list")).data.computers, [], "no empty computer either");
  const old = await w.sync({ protocol: 0 });
  assert.equal(old.status, 426); assert.equal(old.data.code, "update");
  assert.equal(REMOTE_ERRORS.update.title, "Update the desktop app");
  assert.deepEqual(Object.values(REMOTE_ERRORS).map((e) => e.title), ["Signed out on the computer", "Computer offline", "Folder no longer exists", "Update the desktop app", "Remote control is turned off"]);
  assert.equal(scrubText("-----BEGIN RSA PRIVATE KEY-----\n" + "x".repeat(80) + "\n-----END RSA PRIVATE KEY-----"), "[secret hidden]");
});

test("RC7 the Worker routes remote control before the rest of the API", () => {
  const w = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.ok(w.indexOf("url.pathname.startsWith(REMOTE_PREFIX)") > 0 && w.indexOf("url.pathname.startsWith(REMOTE_PREFIX)") < w.indexOf('url.pathname.startsWith("/api/coder/")'));
});

// ── The desktop relay ───────────────────────────────────────────────────────────────────────────────────────────────────
test("RC8 desktop relay: a chat keeps its remote id across restarts; signed with the credential, no Origin; reasons are plain; Never allow disconnects all", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rc-"));
  const file = join(dir, "remote.json");
  const seen = [];
  const fetchFn = async (url, init) => { seen.push({ url, init, body: JSON.parse(init.body) }); return { status: 200, json: async () => ({ ok: true, commands: [{ id: "c1", chat: "local-abc1", kind: "stop" }, { id: "c2", chat: "local-old9", kind: "stop" }], poll: 3000 }) }; };
  const local = { credential: () => INST + ".credential-test-value" };
  const r1 = makeRemote({ server: "https://gofarther.dev", file, local, computer: "ana-mac", fetchFn });
  const id = r1.connect({ chat: "local-abc1", name: "Cart" }).remoteId;
  const r2 = makeRemote({ server: "https://gofarther.dev", file, local, fetchFn });
  assert.equal(r2.list()[0].remoteId, id, "the same id after a restart");
  r2.disconnect({ chat: "local-abc1" });
  assert.equal(r2.connect({ chat: "local-abc1" }).remoteId, id, "and after off and on again");
  const s = await r2.sync({ token: "tok", proof: "pf", chats: [{ chat: "local-abc1", events: [] }, { chat: "not-connected", events: [] }] });
  assert.equal(s.ok, true);
  assert.deepEqual(s.commands.map((c) => c.id), ["c1"], "only for chats connected here");
  const h = seen[0].init.headers;
  assert.equal(seen[0].url, "https://gofarther.dev/api/coder/remote/sync");
  assert.equal(h["x-coder-desktop"], INST + ".credential-test-value"); assert.equal(h.authorization, "Bearer tok"); assert.equal(h.origin, undefined);
  assert.deepEqual(seen[0].body.chats.map((c) => c.chat), ["local-abc1"]);
  await r2.sync({ token: "tok" });
  assert.ok(seen[1].body.done.includes("c2"), "a stale command is acknowledged");
  assert.equal((await makeRemote({ server: "x", file: join(dir, "n.json"), local: { credential: () => "" }, fetchFn }).sync({ token: "t" })).reason, "signedout");
  assert.equal(reasonOf(403, { code: "off" }), "off"); assert.equal(reasonOf(426, {}), "update"); assert.equal(reasonOf(401, {}), "signedout"); assert.equal(reasonOf(500, {}), "offline"); assert.equal(reasonOf(200, {}), "");
  r2.setSettings({ never: true });
  assert.deepEqual(r2.list(), []);
  assert.equal(r2.connect({ chat: "local-abc1" }).reason, "never");
  assert.equal((await r2.sync({ token: "t" })).reason, "never");
});

test("RC9 desktop: Keep running when window is closed, Open at login (hidden) and Manual while hidden", () => {
  assert.equal(hideOnClose({ keepRunning: true, connected: 1, quitting: false }), true);
  assert.equal(hideOnClose({ keepRunning: true, connected: 0, quitting: false }), false, "no remote chats: closes as before");
  assert.equal(hideOnClose({ keepRunning: false, connected: 2, quitting: false }), false);
  assert.equal(hideOnClose({ keepRunning: true, connected: 2, quitting: true }), false, "Quit really quits");
  assert.deepEqual(loginItem(true, "darwin"), { openAtLogin: true, openAsHidden: true });
  assert.deepEqual(loginItem(true, "win32"), { openAtLogin: true, args: ["--hidden"] });
  assert.deepEqual(loginItem(false, "win32"), { openAtLogin: false, args: [] });
  assert.equal(startedHidden(["app", "--hidden"]), true); assert.equal(startedHidden(["app"], { wasOpenedAsHidden: true }), true); assert.equal(startedHidden(["app"], {}), false);
  assert.equal(startMode(true, "auto"), "default"); assert.equal(startMode(true, "plan"), "default"); assert.equal(startMode(false, "plan"), "plan");
  const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
  for (const k of ["list", "connect", "disconnect", "settings", "setSettings", "sync"]) assert.match(main, new RegExp('ipcMain\\.handle\\("remote:' + k + '", allowed\\('), k);
  // (Only the window's own closing asks whether to hide to the tray.)
  assert.equal(main.split("hideOnClose(").length - 1, 1); assert.match(main, /function oneClosed\([^\n]*\n(?:[^\n]*\n){0,4}?[^\n]*hideOnClose\(/);
  assert.match(main, /app\.setLoginItemSettings\(loginItem\(o\.openAtLogin\)\)/);
  assert.match(main, /label: "Quit", accelerator: "CmdOrCtrl\+Q", click: \(\) => \{ quitting = true; app\.quit\(\); \}/);
  assert.ok(JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).build.files.includes("remote.js"));
});

test("RC10 nothing on the page says the vendor's names; the QR code is drawn here", () => {
  const vm = require("node:vm");
  const js = readFileSync(new URL("../public/coder-qr.js", import.meta.url), "utf8");
  const win = {}; vm.runInNewContext(js, { window: win, unescape, encodeURIComponent });
  const m = win.CoderQR.matrix("https://gofarther.dev/?remote=" + INST + ".local-abc1");
  assert.equal(m.length, 33, "version 4");
  assert.deepEqual(Array.from(m[0].slice(0, 7)), [1, 1, 1, 1, 1, 1, 1], "a finder pattern");
  assert.match(win.CoderQR.svg("hi"), /^<svg /);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const block = page.slice(page.indexOf("REMOTE CONTROL, PHASE 1"), page.indexOf("THE PHONE APP'S SIDE") + 2000);
  assert.doesNotMatch(block + readFileSync(new URL("../src/coder-remote.mjs", import.meta.url), "utf8").replace(/\/\/.*$/gm, ""), /Claude|Anthropic/);
});

// ── In the browser ──────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const FOLDER = "/Users/ana/work/shop-front";
const desktopBridge = (syncOk) => `(() => { window.__rc = []; window.__calls = [];
  let on = [];
  window.gofartherDesktop = {
    remote: { list: async () => on.map((c) => ({ chat: c, remoteId: 'r1r1r1r1r1' })), settings: async () => ({ never: false, explained: false, keepRunning: false, openAtLogin: false }),
      save: async (o) => { window.__rc.push(['set', o]); return { never: false, explained: true }; },
      connect: async (o) => { window.__rc.push(['connect', o.chat, o.name]); on.push(o.chat); return { ok: true, remoteId: 'r1r1r1r1r1' }; },
      disconnect: async (o) => { window.__rc.push(['disconnect', o.chat]); on = on.filter((x) => x !== o.chat); return { ok: true }; },
      sync: async (o) => { window.__rc.push(['sync', (o.chats || []).map((c) => c.chat), o.gone || []]); return ${syncOk ? "{ ok: true, commands: window.__cmd ? [window.__cmd] : [], poll: 1000 }" : "{ ok: false, reason: 'signedout', commands: [] }"}; } },
    local: { info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', name: 'shop-front', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { window.__calls.push([q.method, q.path.split('?')[0], q.body]); if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } }; if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } }; return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-rc1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: INST, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser, { init = "", phone = false, remote = null, projects = null, command = null, shown = true, start = "/" } = {}) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 800 } : { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: process.env.RUNS_SHOTS ? 2 : 1 });
  if (shown) await ctx.addInitScript(() => { window.gfRemoteShown = true; }); // (Remote Control is parked since 2026-12-24: shown here, for its own tests)
  if (init) await ctx.addInitScript(init);
  const errors = [], posted = [], renames = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname.startsWith("/api/coder/remote/")) {
        if (!remote) return j({ error: "no" }, 404);
        if (u.pathname.endsWith("/command")) { const b = JSON.parse(req.postData() || "{}"); posted.push(b); if (command) return command(b, j); return j({ ok: true, queued: false }); }
        return remote(u, j);
      }
      const P = "/api/coder/projects/local-rc1";
      if (m === "POST" && u.pathname === P) { const b = JSON.parse(req.postData() || "{}"); renames.push(b.title); return j({ ok: true, project: { ...LOCALP, title: b.title } }); }
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: LOCALP });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: projects || (phone ? [] : [{ id: "local-rc1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: INST, at: Date.now() }]) },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Fix the cart", at: 1 }, { type: "done", text: "Fixed it.", at: 2 }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test" + start, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000, state: "attached" });
  return { p, errors, posted, renames };
}

test("RC11 browser (desktop): the switch asks once (Esc is no), the pill goes on, the panel has a QR code and Disconnect; /rc connects with a name", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { init: desktopBridge(true) });
    await p.click('.gf-item[data-chat="local-rc1"]');
    await p.waitForSelector("#cdRcToggle");
    await p.click("#cdRcToggle");
    await p.waitForSelector(".cd-sure-box");
    assert.match(await p.textContent(".cd-sure-box"), /Your chat keeps running on this computer\. Your phone is only a window into it\./);
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".cd-sure-box"));
    assert.equal(await p.evaluate(() => window.__rc.filter((x) => x[0] === "connect").length), 0, "Esc is no");
    await p.click("#cdRcToggle");
    await p.click(".cd-sure-yes");
    await p.waitForSelector("#cdRcPill.is-on", { timeout: 10000 });
    assert.equal(await p.textContent("#cdRcPill"), "Remote on");
    assert.ok(await p.evaluate(() => window.__rc.some((x) => x[0] === "sync" && x[1].includes("local-rc1"))), "published");
    await p.click("#cdRcPill");
    await p.waitForSelector(".cd-rc-panel .cd-rc-qr svg");
    await p.click("#cdRcOff");
    await p.waitForFunction(() => !document.querySelector("#cdRcPill"));
    assert.ok(await p.evaluate(() => window.__rc.some((x) => x[0] === "disconnect")));
    // /rc with a name: explained already, so no card this time.
    await p.fill("#cdIn", "/rc Cart on phone"); await p.press("#cdIn", "Enter");
    await p.waitForSelector("#cdRcPill");
    assert.deepEqual(await p.evaluate(() => window.__rc.filter((x) => x[0] === "connect").at(-1)), ["connect", "local-rc1", "Cart on phone"]);
    // A command from the phone is applied through the runner's route: Manual | Plan | Auto.
    await p.evaluate(() => { window.__cmd = { id: "c-mode", chat: "local-rc1", kind: "mode", mode: "plan" }; });
    await p.waitForFunction(() => { const s = document.querySelector("#cdPlanSw"); return s && s.dataset.cur === "plan"; }, null, { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC12 browser (desktop): a failed connection shows its reason in red on the pill", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { init: desktopBridge(false) });
    await p.click('.gf-item[data-chat="local-rc1"]');
    await p.waitForSelector("#cdRcToggle");
    await p.fill("#cdIn", "/remote-control"); await p.press("#cdIn", "Enter");
    await p.click(".cd-sure-yes");
    await p.waitForSelector("#cdRcPill.is-failed", { timeout: 10000 });
    assert.equal(await p.textContent("#cdRcPill"), "Remote failed: Signed out on the computer");
    assert.equal(await p.$eval("#cdRcPill", (b) => getComputedStyle(b).color), "rgb(185, 28, 28)");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC12b browser (desktop): Open at login is in Settings, Coder settings, on its own while Remote Control is hidden, and is saved; not in a plain browser", skip, async () => {
  const browser = await chromium.launch();
  try {
    const kept = desktopBridge(true) + ";(() => { let st = { never: false, openAtLogin: false }; const d = window.gofartherDesktop; d.remote.settings = async () => st; d.remote.save = async (o) => { window.__rc.push(['set', o]); st = { ...st, ...o }; return st; }; d.awake = { get: async () => ({ on: false }), set: async (on) => ({ on, holding: on, saved: true }) }; })();";
    const { p, errors } = await site(browser, { init: kept, shown: false, start: "/settings/coder" });
    await p.waitForSelector("#cdSetRcLogin");
    assert.deepEqual(await p.$$eval("#cdSetRc, #cdSetRcNever, #cdSetRcKeep, #cdSetRcLauncher", (l) => l.length), 0);
    assert.equal(await p.$eval("#cdSetRcLogin", (e) => e.closest("label").innerText.replace(/\s+/g, " ").trim()), "Open at login Starts the app hidden when you sign in to this computer.");
    assert.equal(await p.$eval("#cdSetRcLogin", (e) => e.type + " " + e.getAttribute("role") + " " + e.className), "checkbox switch cd-switch");
    await p.click("#cdSetRcLogin"); await p.waitForFunction(() => document.querySelector("#cdSetRcLogin").checked);
    assert.deepEqual(await p.evaluate(() => window.__rc.filter((x) => x[0] === "set")), [["set", { openAtLogin: true }]]);
    await p.click("#cdSetRcLogin"); await p.waitForFunction(() => !document.querySelector("#cdSetRcLogin").checked);
    const web = await site(browser, { shown: false, start: "/settings/coder" }); await web.p.waitForSelector(".cd-set-page #cdSetStop");
    assert.equal(await web.p.locator("#cdSetRcLogin").count(), 0);
    assert.deepEqual([...errors, ...web.errors], []);
    if (process.env.RUNS_SHOTS) for (const c of ["light", "dark"]) { await p.evaluate((d) => localStorage.setItem("gf_theme", d), c); await p.reload(); await p.waitForSelector("#cdSetRcLogin"); await p.locator("#cdSetRcLogin").scrollIntoViewIfNeeded(); await p.waitForTimeout(400); await p.screenshot({ path: process.env.RUNS_SHOTS + "/open-at-login-" + c + ".png" }); }
  } finally { await browser.close(); }
});

const PHONE = "window.Capacitor = { isNativePlatform: () => true, Plugins: {} };";
const remoteApi = (state) => (u, j) => {
  if (u.pathname.endsWith("/list")) return j({ ok: true, computers: [{ install: INST, computer: "ana-mac", online: state.online, reason: state.online ? "" : "offline", chats: [{ chat: "local-rc1", title: "Fix the cart", folder: FOLDER, branch: "main", status: "working", waiting: true }] }] });
  return j({ ok: true, computer: "ana-mac", online: state.online, reason: state.online ? "" : "offline", error: state.online ? null : REMOTE_ERRORS.offline, queued: [],
    chat: { chat: "local-rc1", title: "Fix the cart", folder: FOLDER, branch: "main", status: "working", mode: "default", events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Working on it." }], cards: state.cards } });
};

test("RC13 browser (phone app): connected chats in Recents by computer; the chat shows its messages and card; the answer, Stop and the mode are sent; offline says so with one button", skip, async () => {
  const browser = await chromium.launch();
  try {
    const state = { online: true, cards: [{ pid: "p1", kind: "permission", tool: "bash", what: "npm test", options: [["yes", "Yes"], ["no", "No"]] }] };
    const { p, errors, posted } = await site(browser, { init: PHONE, phone: true, remote: remoteApi(state) });
    await p.click("#gfApp #cdMenu"); await p.waitForSelector(".gf-rc .gf-rc-comp", { timeout: 30000 });
    assert.match(await p.textContent(".gf-rc"), /ana-mac[\s\S]*Fix the cart[\s\S]*shop-front · main/);
    assert.ok(await p.$(".gf-rc-dot.is-on"));
    await p.evaluate(() => document.querySelector('[data-rc-open]').click());
    await p.waitForSelector(".cd-rcv-card");
    assert.match(await p.textContent(".cd-rcv"), /Working on it\./);
    // (No rebuild while nothing changed, 2026-12-12: a poll used to redraw the whole view, and a tap pressed on the old Send and
    // let go on the new one was lost. Across a poll the Send button stays the same node.)
    assert.equal(await p.evaluate(() => new Promise((ok) => { const b = document.querySelector(".cd-rcv-send"); setTimeout(() => ok(b.isConnected), 2000); })), true);
    const n = async (k) => { for (let i = 0; i < 100 && posted.length < k; i++) await new Promise((ok) => setTimeout(ok, 50)); };
    await p.click('[data-rcv-ans="yes"]'); await n(1);
    await p.click("#cdRcvStop"); await n(2);
    await p.click('[data-rcv-mode="plan"]'); await n(3);
    await p.fill("#cdRcvIn", "and add a test"); await p.click(".cd-rcv-send");
    for (let i = 0; i < 100 && posted.length < 4; i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.deepEqual(posted.map((x) => x.kind), ["answer", "stop", "mode", "send"]);
    assert.equal(posted[0].pid, "p1"); assert.equal(posted[2].mode, "plan"); assert.equal(posted[3].text, "and add a test");
    state.online = false;
    await p.waitForSelector(".cd-rc-error", { timeout: 10000 });
    assert.match(await p.textContent(".cd-rc-error"), /Computer offline[\s\S]*Try again/);
    assert.equal(await p.$$eval(".cd-rc-error button", (b) => b.length), 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC13b browser (phone app): a plan is the gray ask card, with the choices the computer gives; the answer is sent", skip, async () => {
  const browser = await chromium.launch();
  try {
    const plan = "# Fix the cart\n\n1. Take it off once\n2. Add a test", state = { online: true, cards: [{ pid: "p2", kind: "plan", tool: "plan", what: "", plan, options: [["clearAuto", "Yes, clear context (planning used 42%) and use Auto"], ["auto", "Yes, and use Auto"], ["acceptEdits", "Yes, and use Manual"], ["no", "No, keep planning"]] }] };
    const { p, errors, posted } = await site(browser, { init: PHONE, phone: true, remote: (u, j) => remoteApi(state)(u, (o) => { if (o.chat) o.chat.events = [...o.chat.events, { type: "permission", pid: "p2", tool: "plan", plan }]; return j(o); }) });
    await p.click("#gfApp #cdMenu"); await p.waitForSelector(".gf-rc .gf-rc-comp", { timeout: 30000 }); await p.evaluate(() => document.querySelector('[data-rc-open]').click()); await p.waitForSelector(".cd-rcv .gf-askc.is-plan");
    assert.deepEqual(await p.$eval(".cd-rcv .gf-askc", (k) => [k.querySelector(".gf-askc-q").innerText, k.querySelectorAll("[data-ask-in] ol > li").length, [...k.querySelectorAll(".gf-askc-b button")].map((b) => b.dataset.rcvAns), k.querySelectorAll("textarea, [data-plan-edit]").length, k.scrollWidth <= k.clientWidth + 1 && k.offsetWidth <= k.parentElement.offsetWidth]), ["Go ahead with this plan?", 2, ["no", "clearAuto", "auto", "acceptEdits"], 0, true]);
    assert.equal(await p.$(".cd-rcv .cd-plan"), null); await p.click('.cd-rcv [data-rcv-ans="auto"]'); for (let i = 0; i < 100 && !posted.length; i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.deepEqual([posted[0].kind, posted[0].pid, posted[0].choice], ["answer", "p2", "auto"]); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC14 browser (plain website): no remote chats are shown outside the phone app", skip, async () => {
  const browser = await chromium.launch();
  try {
    let asked = 0;
    const { p, errors } = await site(browser, { phone: true, remote: (u, j) => { asked++; return j({ ok: true, computers: [] }); } });
    await new Promise((ok) => setTimeout(ok, 800));
    assert.equal(await p.$(".gf-rc"), null);
    assert.equal(asked, 0, "not even asked");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── Live test fixes (2026-12-10) ──
const LISTED = [{ id: "local-rc1", title: "Fix the cart", repo: "", where: "local", computer: "ana-mac", computerId: "f".repeat(32), at: Date.now() }];
const wait = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((ok) => setTimeout(ok, 50)); };

test("RC15 browser (desktop): /rc <name> renames the chat (as /rename does), and the phone gets the new title", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, renames } = await site(browser, { init: desktopBridge(true) });
    await p.click('.gf-item[data-chat="local-rc1"]');
    await p.waitForSelector("#cdRcToggle");
    await p.fill("#cdIn", "/rc Cart on phone"); await p.press("#cdIn", "Enter");
    await p.click(".cd-sure-yes");
    await p.waitForSelector("#cdRcPill", { timeout: 10000 });
    await wait(() => renames.length > 0);
    assert.deepEqual(renames, ["Cart on phone"]);
    await p.waitForFunction(() => /Cart on phone/.test((document.querySelector(".cd-title, #cdTitle, .cd-head") || document.body).textContent), null, { timeout: 10000 });
    // Synced: the next publish carries the new title.
    await p.waitForFunction(() => window.__rc.some((x) => x[0] === "sync" && x[1].includes("local-rc1")), null, { timeout: 10000 });
    // Already on: /rc with another name renames again and opens the panel.
    await p.fill("#cdIn", "/rc Cart two"); await p.press("#cdIn", "Enter");
    await wait(() => renames.length > 1);
    assert.deepEqual(renames, ["Cart on phone", "Cart two"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC16 browser (phone app): a chat of a computer with Remote Control on opens in the remote view; offline, the footer offers it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const state = { online: true, cards: [] };
    const { p, errors } = await site(browser, { init: PHONE, phone: true, remote: remoteApi(state), projects: LISTED });
    await p.click("#gfApp #cdMenu"); await p.waitForSelector(".gf-rc .gf-rc-comp", { timeout: 30000 });
    await p.evaluate(() => document.querySelector('.gf-item[data-chat="local-rc1"]').click());
    await p.waitForSelector(".cd-rcv .cd-rcv-title", { timeout: 10000 });
    assert.match(await p.textContent(".cd-rcv"), /Working on it\./);
    // Offline: the normal view, its footer says where it lives and has the button.
    state.online = false;
    const ctx = p.context(); const q = await ctx.newPage();
    await q.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await q.click("#gfApp #cdMenu"); await q.waitForSelector(".gf-rc .gf-rc-comp", { timeout: 30000 });
    await q.evaluate(() => document.querySelector('.gf-item[data-chat="local-rc1"]').click());
    await q.waitForSelector("#cdLocalAway", { timeout: 10000 });
    await q.waitForSelector("#cdRcvOpenHere", { timeout: 10000 });
    assert.equal(await q.$(".cd-rcv"), null);
    await q.click("#cdRcvOpenHere");
    await q.waitForSelector(".cd-rcv", { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC17 browser (phone app): its own commands show at once and stay through a stale poll (mode, answered card, Stop)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const state = { online: true, cards: [{ pid: "p1", kind: "permission", tool: "bash", what: "npm test", options: [["yes", "Yes"], ["no", "No"]] }] };
    let asked = 0;
    const api = remoteApi(state);
    // (A slow computer: each command answers after 1.5 s; the card and Stop still go at once. Live test, 2026-12-10.)
    const { p, errors, posted } = await site(browser, { init: PHONE, phone: true, remote: (u, j) => { if (u.pathname.endsWith("/chat")) asked++; return api(u, j); }, command: async (b, j) => { await new Promise((ok) => setTimeout(ok, 1500)); return j({ ok: true, queued: false }); } });
    await p.click("#gfApp #cdMenu"); await p.waitForSelector(".gf-rc .gf-rc-comp", { timeout: 30000 });
    await p.evaluate(() => document.querySelector("[data-rc-open]").click());
    await p.waitForSelector(".cd-rcv-card");
    // The mode: highlighted at once, asked for again at once, and still Plan though the computer still says Manual.
    const before = asked;
    await p.click('[data-rcv-mode="plan"]');
    assert.match(await p.getAttribute('[data-rcv-mode="plan"]', "class"), /is-cur/);
    await wait(() => asked > before);
    assert.ok(asked > before, "asked again straight away");
    await new Promise((ok) => setTimeout(ok, 1800));
    assert.match(await p.getAttribute('[data-rcv-mode="plan"]', "class"), /is-cur/);
    // The answer: the card goes at once and does not come back from a stale copy.
    await p.click('[data-rcv-ans="yes"]');
    await p.waitForSelector(".cd-rcv-card", { state: "detached", timeout: 600 });
    await new Promise((ok) => setTimeout(ok, 1800));
    assert.equal(await p.$(".cd-rcv-card"), null);
    // Stop: the Stop button goes at once (working → stopped), and stays gone through the next poll.
    await p.click("#cdRcvStop");
    await p.waitForSelector("#cdRcvStop", { state: "detached", timeout: 600 });
    await new Promise((ok) => setTimeout(ok, 1800));
    assert.equal(await p.$("#cdRcvStop"), null);
    assert.deepEqual(posted.map((x) => x.kind), ["mode", "answer", "stop"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RC17b browser (phone app): an answer or Stop that fails puts the card or Stop back, with the error", skip, async () => {
  const browser = await chromium.launch();
  try {
    const state = { online: true, cards: [{ pid: "p1", kind: "permission", tool: "bash", what: "npm test", options: [["yes", "Yes"], ["no", "No"]] }] };
    const api = remoteApi(state);
    const { p, errors } = await site(browser, { init: PHONE, phone: true, remote: (u, j) => api(u, j), command: async (b, j) => { await new Promise((ok) => setTimeout(ok, 800)); return j({ error: "The computer didn't take that." }, 502); } });
    await p.click("#gfApp #cdMenu"); await p.waitForSelector(".gf-rc .gf-rc-comp", { timeout: 30000 });
    await p.evaluate(() => document.querySelector("[data-rc-open]").click());
    await p.waitForSelector(".cd-rcv-card");
    await p.click('[data-rcv-ans="yes"]');
    await p.waitForSelector(".cd-rcv-card", { state: "detached", timeout: 600 });
    await p.waitForSelector('.cd-rcv-card[data-rcv-pid="p1"]', { timeout: 5000 });
    assert.match(await p.textContent(".cd-rcv-note"), /didn't take that/);
    if (await p.$("#cdRcvStop")) {
      await p.click("#cdRcvStop");
      await p.waitForSelector("#cdRcvStop", { state: "detached", timeout: 600 });
      await p.waitForSelector("#cdRcvStop", { timeout: 5000 });
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
