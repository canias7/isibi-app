// Gloopy's browser, through this computer (the owner, 2026-11-11: "Yes do that"; Grok Bot's "Route traffic through
// this computer"): the desktop app's end of the link (route.js), its bridge to the page (preload.js), and who may use it.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { makeRoute, isClosedAddress, okHost } = require("../route.js");

const listen = (srv) => new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv.address().port)));
const until = async (f, ms = 3000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; ) { if (f()) return true; await new Promise((ok) => setTimeout(ok, 25)); } return f(); };

test("D7 this computer's private and VPN addresses are never opened for Mate; only names a site can have", () => {
  for (const a of ["10.1.2.3", "192.168.1.10", "172.16.0.1", "172.31.255.255", "127.0.0.1", "169.254.169.254", "100.64.0.1", "100.100.100.100", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1", "::1", "::", "fd12:3456::1", "fc00::1", "fe80::1", "ff02::1", "::ffff:10.0.0.1", "::ffff:192.168.0.1", "64:ff9b::10.0.0.1", "2001:db8::1", "not an address"])
    assert.equal(isClosedAddress(a), true, a);
  for (const a of ["93.184.216.34", "8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::6810:85e5", "::ffff:93.184.216.34", "1.1.1.1"])
    assert.equal(isClosedAddress(a), false, a);
  // An IPv4 address inside an IPv6 one is judged as the IPv4 one, in every way it is written (a browser writes it in hex).
  for (const a of ["::ffff:7f00:1", "[::ffff:c0a8:10a]", "0:0:0:0:0:ffff:7f00:1", "::ffff:192.168.1.10", "::7f00:1", "::10.0.0.1", "64:ff9b::7f00:1", "64:ff9b::192.168.1.1", "2002:c0a8:101::1", "fec0::1", "fe80::1%en0", "2001:db8::1"])
    assert.equal(isClosedAddress(a), true, a);
  for (const a of ["::ffff:5db8:d822", "64:ff9b::5db8:d822", "2001:4860:4860::8888", "2606:4700:4700:0:0:0:0:1111"])
    assert.equal(isClosedAddress(a), false, a);
  for (const h of ["example.com", "www.shop.example", "a-b.c_d.example", "93.184.216.34", "[2606:4700::1]", "localhost"]) assert.equal(okHost(h), true, h);
  for (const h of ["", "a b", "x".repeat(254), "exa mple.com", "http://x", "a/b", 5]) assert.equal(okHost(h), false, String(h));
});

test("D8 the link: only to Go Farther's own address; each connection Mate's browser asks for is opened from this computer (or through the office's proxy, when this computer has one); a private address is refused and counted; stopping closes it all", async () => {
  // Only a link to Go Farther.
  const r0 = makeRoute({ WebSocket: function () { throw new Error("not called"); } });
  for (const url of ["wss://evil.example/api/coder/gloopy-route", "ws://gofarther.dev/api/coder/gloopy-route", "wss://gofarther.dev.evil.com/api/coder/gloopy-route", "wss://gofarther.dev/other"])
    assert.throws(() => r0.start({ url, ticket: "t" }), /not a link to Mate's computer/, url);
  assert.throws(() => r0.start({ url: "wss://gofarther.dev/api/coder/gloopy-route", ticket: "" }), /not a link/);
  // The machine's end (Gloopy's computer), from its own module.
  const { makeTunnel, makeRouteProxy, wsAccept } = await import("../../container/gloopy-route.mjs");
  const site = http.createServer((q, r) => r.end("hello " + q.url));
  const SITE = await listen(site);
  const tunnel = makeTunnel();
  const machine = http.createServer((q, r) => r.end());
  const tickets = [];
  machine.on("upgrade", (req, socket, head) => { tickets.push(new URL(req.url, "http://x").searchParams.get("t")); const ws = wsAccept(req, socket, head); if (ws) tunnel.attach(ws); });
  const M = await listen(machine);
  // (Who a connection came from is read from Linux's /proc, where this proxy runs, on Gloopy's machine; a Mac has no
  // /proc, so the test says who it is, else every connection was turned away there: the Mac build, 2026-11-30.)
  const proxy = makeRouteProxy({ tunnel, direct: async () => { throw new Error("not straight out"); }, uid: 0, uidOf: () => 0 });
  const P = Number(new URL((await proxy.listen()).server).port);
  const get = (path) => new Promise((ok) => { http.get({ host: "127.0.0.1", port: P, path, headers: { host: new URL(path).host } }, (r) => { const b = []; r.on("data", (d) => b.push(d)); r.on("end", () => ok([r.statusCode, Buffer.concat(b).toString()])); }).on("error", (e) => ok([0, e.message])); });
  // This computer's own "office proxy" (as HTTPS_PROXY says): CONNECTs go through it, by the site's name.
  const connects = [];
  const office = http.createServer();
  office.on("connect", (req, client) => { connects.push(req.url); const s = net.connect(SITE, "127.0.0.1", () => { client.write("HTTP/1.1 200 Connection Established\r\n\r\n"); s.pipe(client); client.pipe(s); }); });
  const OFFICE = await listen(office);
  const lookups = [];
  const route = makeRoute({ anyUrl: true, device: "Test Mac", proxy: "http://127.0.0.1:" + OFFICE,
    lookup: async (h) => { lookups.push(h); return h === "site.example" ? [{ address: "93.184.216.34" }] : [{ address: "192.168.1.20" }]; } });
  try {
    assert.equal(route.status().on, false);
    route.start({ url: "ws://127.0.0.1:" + M + "/api/coder/gloopy-route", ticket: "tick et" });
    assert.ok(await until(() => tunnel.connected), "linked");
    assert.deepEqual(tickets, ["tick et"], "with its ticket");
    // The computer's name arrives just after the link opens; slower build machines need a moment (2026-12-01).
    assert.ok(await until(() => tunnel.status().device === "Test Mac"), "the computer's name arrived");
    assert.equal(tunnel.status().device, "Test Mac");
    let first = await get("http://site.example/one");
    for (let i = 0; i < 20 && first[0] === 0; i++) { await new Promise((ok) => setTimeout(ok, 100)); first = await get("http://site.example/one"); }
    assert.deepEqual(first, [200, "hello /one"]);
    assert.deepEqual(connects, ["site.example:80"], "through the office's proxy, by name");
    // A private address on this computer's network: refused, counted, never opened.
    const [st, body] = await get("http://printer.home/");
    assert.equal(st, 502);
    assert.match(body, /blocked: printer\.home is a private or VPN address on this computer's network/);
    assert.deepEqual(connects, ["site.example:80"]);
    const s = route.status();
    assert.deepEqual([s.on, s.connected, s.opened, s.blocked, s.lastBlocked, s.viaProxy], [true, true, 1, 1, "printer.home", true]);
    // Nudged while linked: nothing changes. Stopped: the link closes, and it stays closed.
    route.kick();
    assert.equal(tunnel.status().connected, true);
    route.stop();
    assert.ok(await until(() => !tunnel.connected), "the link closed");
    assert.equal(route.status().on, false);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.deepEqual(tickets, ["tick et"], "not opened again");
  } finally { route.stop(); await proxy.close(); machine.close(); site.close(); office.close(); }
});

test("D9 the page may ask the app only this: start, stop or nudge the link and read how it is doing, and only from gofarther.dev's own pages; the test copy only by a gofarther.dev address; the files go in the app", () => {
  const preload = readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  assert.match(preload, /contextBridge\.exposeInMainWorld\("gofartherDesktop", \{\n(?:  \/\/ [^\n]+\n)?  addresses: \[\.\.\.APP_PATHS\],\n  route: \{/);
  assert.deepEqual([...preload.matchAll(/ipcRenderer\.invoke\("([^"]+)"/g)].map((m) => m[1]), ["route:start", "route:stop", "route:kick", "route:status", "key:get", "person:check", "account:page", "account:pageRefresh", "account:pageSignOut", "account:pagePlace", "account:pageMfa", "one:signin", "one:place", "one:go", "one:voice", "one:squares", "one:setLook", "one:twoFactor", "one:twoFactorEnroll", "one:twoFactorEnable", "one:twoFactorDisable", "one:deleteAccount", "one:news", "one:newsAll", "one:newsOpened", "one:newsShown", "one:wipe", "one:update", "one:updateInstall", "remote:list", "remote:connect", "remote:disconnect", "remote:settings", "remote:setSettings", "remote:sync", "remote:launcher", "local:info", "local:recent", "local:choose", "local:scratch", "local:trust", "local:readOnly", "local:forget", "local:inspect", "local:memory", "local:activity", "local:instructions", "local:memorySave", "local:memwrite", "local:memdelete", "local:signin", "local:start", "local:envs", "local:envSave", "local:envVars", "local:envDelete", "local:settings", "local:setSettings", "local:pluginSync", "local:setPluginSync", "local:connectorSecrets", "local:setConnectorSecrets", "local:plugins", "local:pluginMarketAdd", "local:pluginMarketRefresh", "local:pluginMarketRemove", "local:pluginProjectMarkets", "local:pluginInstall", "local:pluginUpdate", "local:pluginRemove", "local:pluginEnable", "local:pluginPrune", "local:pluginValidate", "local:chatWorktree", "local:dropWorktree", "local:claimWorktree", "local:worktreeState", "local:removeWorktree", "local:gloopy", "local:background", "local:setBackground", "local:gloopyRemove", "local:gloopyFiles", "local:gloopyFile", "local:gloopySignins", "local:gloopySignOut", "local:gloopyOpen", "local:cronsLoad", "local:cronsSave", "local:waitingGet", "local:waitingSet", "local:modesGet", "local:modesSet", "local:archived", "local:call", "local:stop", "local:dropPrivate", "local:retention", "local:chats", "desk:apps", "desk:open", "desk:filesList", "desk:fileRead", "desk:changes", "desk:fileWrite", "desk:reveal", "desk:handoffLook", "desk:handoffPack", "desk:handoffPart", "desk:handoffDone", "desk:termStart", "desk:termInput", "desk:termResize", "desk:termBuffer", "desk:termStop", "desk:termPop", "desk:termDock", "desk:previewList", "desk:previewStart", "desk:previewStop", "desk:previewLog", "desk:paneBounds", "desk:paneNav", "desk:paneFile", "desk:paneTab", "desk:paneClear", "desk:panePick", "desk:focus", "sent:read", "sent:open", "sent:show", "sent:check", "awake:get", "awake:set", "voice:settings", "voice:setSettings", "voice:showWin", "voice:reply", "voice:event", "voice:pageLook", "sched:connectors", "sched:list", "sched:create", "sched:edit", "sched:enabled", "sched:remove", "sched:run", "sched:started", "sched:failed", "sched:needs", "sched:ended", "sched:ready", "sched:git", "sched:allow", "sched:revoke"]); // (local:cronsLoad, local:cronsSave 2026-12-21: a chat's timers kept across a restart, session-crons-1221.test.mjs) // (voice:pageLook 2026-12-20: the voice view's Settings, voice-settings-1220.test.mjs) // (no news:pending, news:shown, news:all 2026-12-20: What's new and All updates are the voice view's; What's new after an update is the voice view's, whatsnew-voice-1220.test.mjs) // (no wipe:run 2026-12-20: Delete data on this computer moved to the voice view, voice:wipe, wipe-voice-1220.test.mjs) // (account:pageMfa 2026-12-19: two-factor, twofactor-1219.test.mjs) // (local:retention 2026-12-19: chat-retention-1219.test.mjs) // (local:readOnly 2026-12-19: readonly-1219.test.mjs) // (local:activity 2026-12-19: Settings, Activity, ../test/activity-1219.test.mjs) // (local:dropPrivate 2026-12-19: private-1219.test.mjs) // (account:* 2026-12-19, stage 2: the app's one sign-in, signin-1219.test.mjs) // (changed 2026-12-19: the voice view is the app) no update:* (updates are in the voice view) and no voice:askAccess, voice:toggle (no voice key) // (voice:* 2026-12-17: voice-1217.test.mjs) // (computer:* 2026-12-17: computer-1217.test.mjs) // (desk:paneTab 2026-12-17: browser-tabs-1217.test.mjs) // (local:memwrite, local:memdelete 2026-12-16: memedit-1216.test.mjs) // (desk:panePick 2026-12-15: ../test/ui-1215.test.mjs) // (sched:git, sched:allow, sched:revoke and awake:* 2026-12-15: sched-1215.test.mjs) // (sched:event 2026-12-10: GitHub-event tasks, ../test/gh-auto-1210.test.mjs) // (local scheduled tasks 2026-12-02: scheduled-1202.test.mjs) // (saved local environments 2026-12-02: envs.js) // (local mode, 2026-11-30: folders.test.mjs; local:inspect 2026-12-03; updates 2026-12-03: updater.test.mjs) // (each GitHub chat its own worktree 2026-12-11: chat-worktree-1211.test.mjs)
  // Every one of them answers this app's own pages only (2026-12-25): allowed itself, or one of the two made from it.
  const desk = readFileSync(new URL("../main.js", import.meta.url), "utf8"); for (const w of ["plugCall", "oneOnly"]) assert.match(desk, new RegExp("const " + w + " = \\([^\\n]{1,60} => allowed\\("), w);
  for (const m of preload.matchAll(/ipcRenderer\.invoke\("([^"]+)"/g)) if (!/^desk:handoff/.test(m[1])) assert.match(desk, new RegExp('ipcMain\\.handle\\("' + m[1] + '", (?:allowed|plugCall|oneOnly)\\('), m[1]);
  assert.match(desk, /ipcMain\.handle\("desk:handoff" \+ [^\n]{1,60}, allowed\(/);
  for (const k of ["list", "create", "edit", "enabled", "remove", "run", "started", "failed", "ended", "ready"]) assert.match(readFileSync(new URL("../main.js", import.meta.url), "utf8"), new RegExp('ipcMain\\.handle\\("sched:' + k + '", allowed\\('), k);
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /preload: path\.join\(__dirname, "preload\.js"\) \}/);
  assert.match(main, /contextIsolation: true, sandbox: true, nodeIntegration: false/);
  assert.match(main, /const fromApp = \(e\) => !placeLeft && fromAppFrame\(e, win\);/); // (2026-11-30: the top frame of the app's window only, local.test.mjs LD5)
  assert.match(main, /const allowed = \(f\) => guardIpc\(fromApp, f\);/);
  for (const k of ["start", "stop", "kick", "status"]) assert.match(main, new RegExp('ipcMain\\.handle\\("route:' + k + '", allowed\\('));
  assert.match(main, /ipcMain\.handle\("local:chats", allowed\(async \(o\) => \{ const r = await chatStore\(\)\.run\(o\);/, "this computer's chats, only for the app's own pages (2026-12-24)");
  for (const k of ["connectorSecrets", "setConnectorSecrets"]) assert.match(main, new RegExp('ipcMain\\.handle\\("local:' + k + '", allowed\\(')); // (2026-12-19)
  assert.match(main, /ipcMain\.handle\("key:get", allowed\(\(o\) => keys\.get\(o\)\)\);/, "your key, only for the app's own pages too");
  const { isAppPage } = require("../links.js");
  for (const u of ["https://gofarther.dev/", "https://www.gofarther.dev/gloopy"]) assert.equal(isAppPage(u), true, u);
  for (const u of ["https://github.com/login", "https://evil.example/", "http://gofarther.dev/", "https://gofarther.dev.evil.com/", "https://u:p@gofarther.dev/", "file:///x", null]) assert.equal(isAppPage(u), false, String(u));
  // The test copy: only a gofarther.dev address (anything else is ignored).
  const homeOf = (v) => spawnSync(process.execPath, ["-e", "process.stdout.write(require('./links.js').HOME + ' ' + require('./links.js').isAppPage('https://test.gofarther.dev/'))"], { cwd: fileURLToPath(new URL("..", import.meta.url)), env: { ...process.env, GOFARTHER_HOME: v } }).stdout.toString();
  assert.equal(homeOf("https://test.gofarther.dev/"), "https://test.gofarther.dev/ true");
  assert.equal(homeOf("https://evil.example/"), "https://gofarther.dev/ false");
  assert.equal(homeOf("http://test.gofarther.dev/"), "https://gofarther.dev/ false");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const f of ["main.js", "links.js", "route.js", "preload.js", "key.js"]) assert.ok(pkg.build.files.includes(f), f);
});

test("D10 live test (2026-11-11): a link refused while Mate's computer is asleep is asked for again, though Node's WebSocket then says only \"error\" and never \"close\"", async () => {
  const made = [];
  class FakeWS {
    constructor(url) { this.url = url; made.push(this); const first = made.length === 1; setTimeout(() => (first ? this.onerror && this.onerror({}) : this.onopen && this.onopen()), 10); }
    send() {}
    close() { this.closed = true; }
  }
  const r = makeRoute({ WebSocket: FakeWS, anyUrl: true, retryMs: 50, device: "Test Mac" });
  r.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "t" });
  assert.ok(await until(() => r.status().connected), "linked on the next try");
  assert.equal(made.length, 2);
  assert.equal(made[0].closed, true, "the refused one is let go");
  assert.equal(made[1].url, "ws://127.0.0.1:1/api/coder/gloopy-route?t=t");
  r.stop();
  assert.equal(r.status().connected, false);
});

test("D11 live test (2026-11-11): when the link closes, the close's own code is said with it (1006 cut off, 1009 too big…), so one cut can be told from another, also when Node says \"error\" before \"close\"; a plain close says nothing more; the link is asked for again", async () => {
  const made = [];
  class FakeWS {
    constructor(url) { this.url = url; made.push(this); setTimeout(() => this.onopen && this.onopen(), 5); }
    send() {}
    close() { this.closed = true; }
  }
  const r = makeRoute({ WebSocket: FakeWS, anyUrl: true, retryMs: 50, device: "Test Mac" });
  try {
    r.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "t" });
    assert.ok(await until(() => r.status().connected), "linked");
    made[0].onclose({ code: 1006, reason: "" });
    assert.equal(r.status().error, "the link was cut (1006)");
    assert.ok(await until(() => r.status().connected, 5000), "asked for again");
    made[made.length - 1].onclose({ code: 1009, reason: "message too big" });
    assert.equal(r.status().error, "the link was cut (1009: message too big)");
    assert.ok(await until(() => r.status().connected, 5000));
    made[made.length - 1].onclose({ code: 1000 });
    assert.equal(r.status().error, "the link was cut");
    assert.ok(await until(() => r.status().connected, 5000));
    // Node's own order when a link is cut off: "error", then "close" with the code (seen live in the app): the code is kept.
    made[made.length - 1].onerror({});
    made[made.length - 1].onclose({ code: 1006, reason: "" });
    assert.equal(r.status().error, "the link was cut (1006)");
    assert.ok(await until(() => r.status().connected, 5000));
    // An "error" with no "close" after it: the link is still given up, a moment later.
    made[made.length - 1].onerror({});
    assert.equal(r.status().connected, true, "a moment to hear the close");
    assert.ok(await until(() => r.status().error === "the link was cut", 3000));
  } finally { r.stop(); }
});

test("D12 live test (2026-11-11): nothing at all from Mate's computer for a while (this computer slept, or its network changed: no goodbye comes) ends the link, and a new one is asked for; a link that hears from it stays", async () => {
  const made = [];
  class FakeWS {
    constructor(url) { this.url = url; this.sent = 0; made.push(this); setTimeout(() => this.onopen && this.onopen(), 5); }
    send() { this.sent++; }
    close() { this.closed = true; }
  }
  const r = makeRoute({ WebSocket: FakeWS, anyUrl: true, keepMs: 30, deadMs: 120, sureMs: 0, device: "Test Mac" });
  try {
    r.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "t" });
    assert.ok(await until(() => r.status().connected), "linked");
    // Hearing from it (its keepalives): it stays.
    const keep = Buffer.from([9, 0, 0, 0, 0]);
    const beat = setInterval(() => made[0].onmessage && made[0].onmessage({ data: keep.buffer.slice(keep.byteOffset, keep.byteOffset + 5) }), 25);
    await new Promise((ok) => setTimeout(ok, 400));
    clearInterval(beat);
    assert.equal(r.status().connected, true, "a link that hears from Mate's computer stays");
    assert.ok(made[0].sent >= 5, "and sends its own keepalives");
    // Nothing more from it: given up, and asked for again.
    assert.ok(await until(() => !r.status().connected, 2000), "a quiet link is given up");
    assert.equal(r.status().error, "Mate's computer stopped answering");
    assert.equal(made[0].closed, true);
    assert.ok(await until(() => made.length === 2 && r.status().connected, 5000), "a new link is asked for");
  } finally { r.stop(); }
});

test("D13 live test (2026-11-11): a link Go Farther refuses says why (its own close codes, since a refused handshake's status can't be read): asleep is asked again later; turned off, a ticket run out or no Mate stop asking until the page gives a new ticket", async () => {
  const run = async (code) => {
    const made = [];
    class FakeWS {
      constructor(url) { this.url = url; made.push(this); setTimeout(() => { this.onopen && this.onopen(); setTimeout(() => this.onclose && this.onclose({ code, reason: "" }), 5); }, 5); }
      send() {}
      close() { this.closed = true; }
    }
    const r = makeRoute({ WebSocket: FakeWS, anyUrl: true, retryMs: 60, device: "Test Mac" });
    r.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "t" });
    assert.ok(await until(() => made.length >= 1 && !r.status().connected && r.status().error !== ""), "refused");
    await new Promise((ok) => setTimeout(ok, 250));
    // Read between tries: while a retry is being opened its error is blank (Windows' coarser timers landed there).
    await until(() => r.status().error !== "");
    const s = r.status();
    r.stop();
    return { tries: made.length, on: s.on, error: s.error };
  };
  const asleep = await run(4409);
  assert.ok(asleep.tries >= 2, "asleep: asked again later");
  assert.equal(asleep.on, true);
  assert.equal(asleep.error, "Mate's computer is asleep: the link comes when Mate starts work or you take over");
  for (const [code, words] of [[4403, "Sending Mate's browser through this computer was turned off"], [4401, "The link's ticket ran out; Go Farther gives a new one while it is open"], [4404, "There is no Mate on this account"]]) {
    const x = await run(code);
    assert.deepEqual([x.tries, x.on, x.error], [1, false, words], String(code));
  }
  // The link's own answer is waited for longer than a site's (Gloopy's computer may be starting: live test).
  const src = readFileSync(new URL("../route.js", import.meta.url), "utf8");
  assert.match(src, /const RETRY_MS = 20_000, CONNECT_MS = 15_000;/);
  assert.match(src, /const LINK_MS = 45_000;/);
  assert.match(src, /const guard = later\(\(\) => \{ if \(!up\) failed\("Mate's computer didn't answer yet \(it may be starting\): trying again"\); \}, LINK_MS\);/, "said for what it most likely is (live test: a start took 80 seconds)");
  // A new ticket from the page starts it again.
  const made = [];
  class OkWS { constructor(url) { this.url = url; made.push(this); setTimeout(() => this.onopen && this.onopen(), 5); } send() {} close() {} }
  const r = makeRoute({ WebSocket: OkWS, anyUrl: true, device: "Test Mac" });
  r.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "new" });
  assert.ok(await until(() => r.status().connected));
  r.stop();
});

test("D14 your security key for Mate's browser (2026-11-11; Grok Bot's \"Use hardware security keys\"): only a sign-in, only for a site with a name over https and only its own domain; a small window of the app at the site's own address, whose page the app makes (nothing is fetched from the site), asks your key to sign that very request; one at a time; the window and its session go after", async () => {
  const { makeKeys, keyAskOf, KEY_PATH, KEY_PAGE } = require("../key.js");
  const ch = Buffer.alloc(32, 3).toString("base64url");
  assert.deepEqual(keyAskOf("https://github.com", { challenge: ch, allowCredentials: [{ id: "abc", transports: ["usb", "x"] }], userVerification: "required", timeout: 9e9 }),
    { origin: "https://github.com", host: "github.com", request: { challenge: ch, rpId: "github.com", timeout: 120000, userVerification: "required", allowCredentials: [{ id: "abc", transports: ["usb"] }] } });
  assert.equal(keyAskOf("https://login.example.com", { challenge: ch, rpId: "example.com" }).request.rpId, "example.com");
  for (const [o, r, why] of [["http://github.com", { challenge: ch }, /not a site/], ["https://10.0.0.1", { challenge: ch }, /not a site/], ["https://github.com/x", { challenge: ch }, /not a site/], ["https://github.com", { challenge: "x" }, /not a sign-in request/],
    ["https://github.com", { challenge: ch, rpId: "gitlab.com" }, /not a sign-in for this site/], ["https://example.com", { challenge: ch, rpId: "com" }, /not a sign-in for this site/], ["https://github.com", { challenge: ch, allowCredentials: [{ id: "a b" }] }, /not a sign-in request/]])
    assert.throws(() => keyAskOf(o, r), why, o);
  // Electron, as far as it is used: a session of its own, a window, the page it is shown.
  const seen = { loaded: [], scripts: [], closed: 0, unhandled: 0, made: [] };
  let handler = null, answer = null;
  const session = { fromPartition: (name) => { seen.made.push(name); return { protocol: { handle: (scheme, f) => { assert.equal(scheme, "https"); handler = f; }, unhandle: () => { seen.unhandled++; } } }; } };
  class BrowserWindow {
    constructor(o) { this.o = o; this.gone = false; this.webContents = { executeJavaScript: async (code, gesture) => { seen.scripts.push([code, gesture]); return answer; } }; }
    async loadURL(u) { seen.loaded.push(u); }
    once() {}
    isDestroyed() { return this.gone; }
    close() { this.gone = true; seen.closed++; }
  }
  const keys = makeKeys({ BrowserWindow, session });
  answer = { credential: { id: "abc", rawId: "abc", response: { clientDataJSON: "e30", authenticatorData: "AA", signature: "AA", userHandle: "" }, authenticatorAttachment: "cross-platform", clientExtensionResults: {} } };
  const r = await keys.get({ origin: "https://github.com", request: { challenge: ch, allowCredentials: [{ id: "abc" }] } });
  assert.deepEqual(r, answer);
  assert.deepEqual(seen.loaded, ["https://github.com" + KEY_PATH]);
  assert.equal(KEY_PATH, "/.well-known/gofarther-security-key");
  assert.equal(seen.scripts[0][1], true, "as your own gesture");
  assert.match(seen.scripts[0][0], /^\(async function signIn\(o\) \{[\s\S]*\}\)\(\{"site":"github.com","request":\{"challenge":"[A-Za-z0-9_-]+","rpId":"github.com","timeout":120000,"userVerification":"preferred","allowCredentials":\[\{"id":"abc","transports":\[\]\}\]\}\}\)$/);
  assert.equal(seen.closed, 1, "the window goes");
  assert.equal(seen.unhandled, 1);
  assert.match(seen.made[0], /^gofarther-security-key$/, "a session kept nowhere (no persist:)");
  // Only that one page, made by the app; anything else the window asks for is not found (never fetched from the site).
  const page = await handler({ url: "https://github.com" + KEY_PATH });
  assert.equal(await page.text(), KEY_PAGE);
  assert.equal((await handler({ url: "https://github.com/login" })).status, 404);
  assert.match(KEY_PAGE, /<span id="who">Mate<\/span>’s browser wants to sign in to <b id="site"><\/b>\./);
  // In the app's font, which the app gives too; in the dark look when the app is; and with the Mate's own name (2026-12-31; a page from before sends none).
  assert.match(KEY_PAGE, /font:15px\/1\.45 "DM Sans"/); const font = await handler({ url: "https://github.com" + /url\("([^"]+)"\)/.exec(KEY_PAGE)[1] }); assert.equal(font.headers.get("content-type"), "font/woff2"); assert.equal(Buffer.from(await font.arrayBuffer()).subarray(0, 4).toString(), "wOF2");
  for (const [dark, cls, back] of [[true, '<html class="dark">', "#1b1b1b"], [false, "<html>", "#fbfbfb"]]) {
    let w = null; class Look extends BrowserWindow { constructor(o) { super(o); w = o; } }
    await makeKeys({ BrowserWindow: Look, session, dark: async () => dark }).get({ origin: "https://github.com", request: { challenge: ch }, name: " Travel\n" });
    assert.ok((await (await handler({ url: "https://github.com" + KEY_PATH })).text()).includes(cls)); assert.equal(w.backgroundColor, back); assert.match(seen.scripts.at(-1)[0], /\(\{"site":"github\.com","name":"Travel","request":/);
  }
  seen.loaded.length = 1;
  // Not a sign-in it may do: nothing is opened.
  assert.deepEqual(await keys.get({ origin: "https://github.com", request: { challenge: ch, rpId: "evil.com" } }), { error: "SecurityError", message: "not a sign-in for this site" });
  assert.equal(seen.loaded.length, 1);
  // One at a time.
  let release;
  const slow = new Promise((ok) => { release = ok; });
  class SlowWindow extends BrowserWindow { constructor(o) { super(o); this.webContents.executeJavaScript = () => slow; } }
  const keys2 = makeKeys({ BrowserWindow: SlowWindow, session });
  const first = keys2.get({ origin: "https://github.com", request: { challenge: ch } });
  await new Promise((ok) => setTimeout(ok, 20));
  assert.deepEqual(await keys2.get({ origin: "https://github.com", request: { challenge: ch } }), { error: "InvalidStateError", message: "Your key is in use for another sign-in." });
  release({ error: "NotAllowedError", message: "" });
  assert.deepEqual(await first, { error: "NotAllowedError", message: "" });
});

test("D15 live test (2026-11-11): a link is said to be up only once it has lasted a moment or heard from Mate's computer, so a refused one (opened and closed again at once) never shows as linked", async () => {
  const made = [];
  class FakeWS { constructor(url) { this.url = url; made.push(this); setTimeout(() => this.onopen && this.onopen(), 5); } send() {} close() {} }
  const r = makeRoute({ WebSocket: FakeWS, anyUrl: true, sureMs: 300, device: "Test Mac" });
  try {
    r.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "t" });
    assert.ok(await until(() => made.length === 1 && r.status().since > 0), "open");
    assert.equal(r.status().connected, false, "not yet: it may be a refusal");
    assert.ok(await until(() => r.status().connected, 2000), "after a moment");
    // Hearing from it says so at once.
    const r2 = makeRoute({ WebSocket: FakeWS, anyUrl: true, sureMs: 60_000, device: "Test Mac" });
    r2.start({ url: "ws://127.0.0.1:1/api/coder/gloopy-route", ticket: "t" });
    assert.ok(await until(() => made.length === 2 && r2.status().since > 0));
    assert.equal(r2.status().connected, false);
    made[1].onmessage({ data: new Uint8Array([9, 0, 0, 0, 0]).buffer });
    assert.equal(r2.status().connected, true);
    r2.stop();
  } finally { r.stop(); }
});
