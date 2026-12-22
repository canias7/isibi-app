// THE CONNECTORS PAGE AS THE PERSON USES IT (2026-12-22; docs/features/connectors-hooks-sandbox.md): the real page in Chromium over
// the real code on each side: Coder's Worker routes for web connectors, and the computer's own connector code (local-mcp.mjs) with
// real programs and a stand-in web server with a sign-in. No network. CHS_SHOT=<dir> saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";
import * as L from "../container/local-mcp.mjs";
import * as O from "../container/local-mcp-oauth.mjs";
import * as W from "../src/coder-mcp.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 240_000 };
const PUB = process.env.CHS_PUB || new URL("../public/", import.meta.url).pathname; // (CHS_PUB: another copy of the page, to see a check fail on the old one)
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}), resend: async () => ({}), sendReset: async () => ({}), handleUrl: () => {}, needsProof: () => false };";
const CID = "0123456789abcdef0123456789abcdef", ID = "local-hk1";
const SRV = (name, tools) => `const T=${JSON.stringify(tools)};let b="";const out=(o)=>process.stdout.write(JSON.stringify(o)+"\\n");process.stdin.on("data",(d)=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const l=b.slice(0,i).trim();b=b.slice(i+1);if(!l)continue;const m=JSON.parse(l);if(m.id===undefined)continue;if(m.method==="initialize")out({jsonrpc:"2.0",id:m.id,result:{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"${name}",version:"1"}}});else if(m.method==="tools/list")out({jsonrpc:"2.0",id:m.id,result:{tools:T}});else out({jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"no"}});}});`;
const TOOLS = [{ name: "look", description: "Looks", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }, { name: "save", description: "Saves", inputSchema: { type: "object" } }];

/** A stand-in web server with a sign-in, for both sides. `w.down`: nobody answers; `w.token`: what its sign-in gives. */
function stand() {
  const w = { down: false, token: 200, seen: [], good: "good" };
  w.fetchFn = async (url, init = {}) => {
    const u = String(url), h = new Headers(init.headers || {}); w.seen.push({ u, auth: h.get("authorization") || "", team: h.get("x-team") || "" });
    if (w.down) throw new TypeError("fetch failed");
    if (u.includes("/.well-known/oauth-protected-resource") && u.includes("sec.dev")) return Response.json({ resource: "https://sec.dev/mcp", authorization_servers: ["https://auth.dev"], scopes_supported: ["read"] });
    if (u === "https://auth.dev/.well-known/oauth-authorization-server") return Response.json({ issuer: "https://auth.dev", authorization_endpoint: "https://auth.dev/authorize", token_endpoint: "https://auth.dev/token", registration_endpoint: "https://auth.dev/register" });
    if (u === "https://auth.dev/register") return Response.json({ client_id: "cid-1" }, { status: 201 });
    if (u === "https://auth.dev/token") return w.token === 200 ? Response.json({ access_token: w.good, refresh_token: "r1", expires_in: 3600 }) : Response.json({ error: "invalid_grant" }, { status: 400 });
    if (/^https:\/\/(sec|open)\.dev\/mcp$/.test(u)) {
      if (u.includes("sec.dev") && h.get("authorization") !== "Bearer " + w.good) return new Response("no", { status: 401, headers: { "www-authenticate": "Bearer resource_metadata=\"https://sec.dev/.well-known/oauth-protected-resource/mcp\"" } });
      if ((init.method || "GET") !== "POST") return new Response("", { status: 405 });
      const m = JSON.parse(init.body);
      if (m.id === undefined) return new Response(null, { status: 202 });
      if (m.method === "initialize") return Response.json({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "web", version: "1" } } });
      if (m.method === "tools/list") return Response.json({ jsonrpc: "2.0", id: m.id, result: { tools: TOOLS } });
      return Response.json({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "no" } });
    }
    return new Response("not found", { status: 404 });
  };
  return w;
}
const memBucket = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; };
const ENV = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://gofarther.test" };

async function open(browser, { user = {}, shared = null, dark = false, W: width = 1300, H = 900, web = [] } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "chs-page-"))), home = join(top, "home"), folder = join(top, "calc");
  mkdirSync(home); mkdirSync(folder);
  const w = stand(), srv = (name, tools = TOOLS) => { const f = join(top, name + ".mjs"); writeFileSync(f, SRV(name, tools)); return { command: process.execPath, args: [f] }; };
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: typeof user === "function" ? user(srv) : user }));
  if (shared) writeFileSync(join(folder, ".mcp.json"), JSON.stringify({ mcpServers: shared(srv) }));
  const mcp = L.makeLocalMcp({ home, folder, choicesFile: join(top, "choices.json"), fetchFn: w.fetchFn, auth: O.authStore(home), env: { PATH: process.env.PATH, HOME: home } });
  mcp.setTrusted(true);
  const bucket = memBucket(), s = { mcp, w, home, folder, srv, bucket, top, acts: [], fail: false, off: false };
  for (const c of web) await W.addConnector(ENV, bucket, "u1", { ...c, later: c.later === true, nonce: "browser-nonce-123456", fetchFn: w.fetchFn }).catch(() => null);
  const ctx = await browser.newContext({ viewport: { width, height: H }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) { /* none */ } });
  await ctx.exposeFunction("__mcp", async (method, path, body) => {
    if (s.off) return null;
    if (method === "POST") { s.acts.push(body); const r = await mcp.act(body || {}); return { status: r.ok ? 200 : 400, body: { ...r, servers: mcp.status() } }; }
    if (/pending=1/.test(path)) return { status: 200, body: { pending: mcp.pending() } };
    if (/importable=1/.test(path)) return { status: 200, body: mcp.importable() };
    return { status: 200, body: { servers: await mcp.sync() } };
  });
  await ctx.addInitScript(`window.open = (u) => { (window.__opened = window.__opened || []).push(u); return null; };
    window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: ${JSON.stringify(folder)}, label: 'calc', name: 'calc', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (q) => { const p = q.path.split('?')[0]; if (p === '/mcp') return window.__mcp(q.method, q.path, q.body || null); if (p === '/state') return { status: 200, body: { running: false, events: [], next: 0 } }; return { status: 200, body: { ok: true } }; } } };`);
  const P = { id: ID, name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder, mode: "default", turn: 1, at: Date.now(), status: "idle" };
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), parts = u.pathname.split("/").slice(3);
    const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/coder/connectors")) {
      if (s.fail) return s.fail === "down" ? route.abort() : j({ error: "The server is having trouble. Try again." }, 500);
      const cid = parts[1] || "", body = JSON.parse(req.postData() || "{}");
      if (m === "GET") return j({ connectors: (await W.readConnectors(bucket, "u1")).map(W.connectorOut), catalog: W.CATALOG, later: [], callback: "https://gofarther.test/api/coder/connectors/callback" });
      if (m === "DELETE") return (await W.removeConnector(bucket, "u1", cid)) ? j({ ok: true }) : j({ error: "no such connector" }, 404);
      if (parts[2] === "state") return j({ ok: true, connector: W.connectorOut(await W.setConnectorState(bucket, "u1", cid, { disabled: typeof body.disabled === "boolean" ? body.disabled : undefined, seen: body.seen === true })) });
      if (parts[2] === "perms") { const c = await W.setPerms(bucket, "u1", cid, { tool: String(body.tool || ""), group: String(body.group || ""), perm: body.perm }); return c ? j({ ok: true, connector: W.connectorOut(c) }) : j({ error: "not changed" }, 400); }
      s.posts = [...(s.posts || []), body];
      try { const r = await W.addConnector(ENV, bucket, "u1", { ...body, key: "", id: cid, nonce: "browser-nonce-123456", fetchFn: w.fetchFn }); s.signIn = r.signIn || ""; return j({ ok: true, connector: W.connectorOut(r.connector) }); } catch (e) { return j({ error: String((e && e.message) || e).slice(0, 300) }, 400); }
    }
    if (u.pathname.startsWith("/api/")) {
      const at = u.pathname.slice("/api/coder".length);
      if (at === "/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (at === "/projects/" + ID) return j({ project: P, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked." }], messages: [], queue: [] });
      if (at === "/projects") return j({ projects: [{ id: ID, title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now(), folder }] });
      if (at === "/github") return j({ connected: false });
      if (at === "/settings") return j({ prefs: {} });
      return j({ ok: true, project: P, toolsPage: {}, rules: { allow: [] }, mode: "default" });
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 20_000 });
  if (width > 700) await p.click('.gf-item[data-chat="' + ID + '"]');
  await p.evaluate(() => { history.pushState(null, "", "/plugins/connectors"); dispatchEvent(new PopStateEvent("popstate")); });
  await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"] .cx-one', { timeout: 20_000 });
  return { ...s, s, p, errors, done: async () => { await ctx.close(); await mcp.close(); rmSync(top, { recursive: true, force: true }); } };
}
const row = (p, name) => p.locator(".cx-one .cx-row:not(.cx-head)", { has: p.locator(".cx-name span span, .cx-name > span", { hasText: new RegExp("^" + name + "$") }) }).first();
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const until = async (f, why, ms = 15_000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f(); if (v) return v; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail("waited for: " + why); };
const shot = async (p, n) => { if (process.env.CHS_SHOT) await p.screenshot({ path: join(process.env.CHS_SHOT, n) }); };
const press = (p, name) => p.locator(".cx-dacts button", { hasText: new RegExp("^" + name + "$") }).click();
const note = (p) => p.locator(".cx-note").first().innerText();

test("CHP1 this computer's connectors on their own page: turned off and on, the folder's question answered there, one that isn't used says so", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const x = await open(b, { dark, user: (srv) => ({ files: srv("files") }), shared: (srv) => ({ team: srv("team"), odd: { url: "", type: "http" } }) });
      const { p } = x;
      try {
        await until(async () => /Running/.test(await txt(row(p, "files"))), "files runs");
        assert.match(await txt(row(p, "team")), /Waiting for approval Manage$/);
        assert.match(await txt(row(p, "odd")), /Not set up Manage$|Waiting for approval Manage$/);
        await row(p, "files").click();
        await press(p, "Turn off"); await p.waitForSelector('[data-act="lenable"]');
        assert.equal(await note(p), "files is off.");
        assert.equal(x.mcp.status().find((y) => y.name === "files").status, "disabled");
        await shot(p, "local-connector-off" + (dark ? "-dark" : "") + ".png");
        await press(p, "Turn on"); await p.waitForSelector('[data-act="ldisable"]');
        await until(() => x.mcp.status().find((y) => y.name === "files").status === "connected", "files on again");
        await p.click('[data-act="back"]');
        await row(p, "team").click();
        await shot(p, "local-connector-waiting" + (dark ? "-dark" : "") + ".png");
        await press(p, "Don’t use"); await p.waitForFunction(() => /don’t use team/.test(document.querySelector(".cx-note")?.textContent || ""));
        await p.click('[data-act="back"]');
        assert.match(await txt(row(p, "team")), /Not used Manage$/, "refused: said so, not \"Not working\"");
        await row(p, "team").click();
        await press(p, "Use"); await until(() => x.mcp.status().find((y) => y.name === "team").status === "connected", "team runs");
        // Its tools: one, a group, all.
        await p.waitForSelector(".cx-perms");
        await p.click('[data-tool="look"][data-perm="allow"]'); await p.waitForSelector('[data-tool="look"][data-perm="allow"].on');
        await p.selectOption('.cx-gsel[data-group="write"]', "block"); await p.waitForSelector('[data-tool="save"][data-perm="block"].on');
        assert.deepEqual(x.mcp.tools().filter((t) => t.connector === "team" || /team/.test(t.name)).map((t) => [t.name, t.perm]), [["mcp__team__look", "allow"]], "Never is not offered");
        await p.selectOption('.cx-gsel[data-group="all"]', "ask"); await p.waitForSelector('[data-tool="save"][data-perm="ask"].on'); await p.waitForSelector('[data-tool="look"][data-perm="ask"].on');
        assert.deepEqual([x.s.acts.at(-1).tool, x.s.acts.at(-1).perm, x.s.acts.filter((y) => y.perm === "ask").length], ["*", "ask", 1], "all at once, in one go");
        assert.deepEqual(x.errors, []);
      } finally { await x.done(); }
    }
  } finally { await b.close(); }
});

test("CHP2 Add local connector: wrong addresses, a line of keys that can't be read, the headers sent, pressed twice, the app not answering, Escape", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b), { p } = x, said = () => p.locator(".cx-lmadd .cx-addnote").innerText();
    try {
      const openAdd = async () => { await p.click(".cx-add"); await p.click('[data-act="addlocal"]'); await p.waitForSelector("#lmUrl"); };
      const go = () => p.click(".cx-lmadd [type=submit]");
      await openAdd(); await go(); assert.equal(await said(), "Type the server’s address.");
      for (const bad of ["my server", "日本語", "http://", "https://"]) { await p.fill("#lmUrl", bad); await go(); await until(async () => /must start with https/.test(await said()), "said for " + bad); }
      assert.equal(x.s.acts.length, 0, "none was sent");
      for (const bad of ["ftp://open.dev/mcp", "javascript:alert(1)//x"]) { await p.fill("#lmUrl", bad); await p.evaluate(() => { document.querySelector(".cx-lmadd .cx-addnote").textContent = ""; }); await go(); await until(async () => /https/.test(await said()), "said for " + bad); }
      await p.fill("#lmUrl", "https://open.dev/mcp");
      await p.click(".cx-lmadd summary");
      await p.fill("#lmKeys", "X-Team: blue\n\nAuthorization Bearer hush"); await go();
      assert.equal(await said(), "Line 3 of Keys isn’t written as Name: value.", "said by its number, its text (a key) not shown");
      await p.fill("#lmKeys", "X-Team: blue");
      const n = x.s.acts.length;
      await p.evaluate(() => { const f = document.querySelector(".cx-lmadd"); f.requestSubmit(); if (!f.querySelector("[type=submit]").disabled) f.requestSubmit(); });
      await p.waitForSelector(".cx-lmadd", { state: "detached" });
      assert.equal(x.s.acts.length, n + 1, "pressed twice, added once");
      assert.match(await note(p), /^open was added: connected\.$/);
      assert.ok(x.w.seen.some((y) => y.team === "blue"), "the header went with the request");
      // The same one again: refused, the box stays with what was typed.
      await openAdd(); await p.fill("#lmUrl", "https://open.dev/mcp"); await go(); await until(async () => /already saved there/.test(await said()), "twice");
      assert.equal(await p.inputValue("#lmUrl"), "https://open.dev/mcp");
      x.s.off = true; await go(); await until(async () => /did not answer/.test(await said()), "no answer"); x.s.off = false;
      await p.click('[data-kind="computer"]'); await p.fill("#lmCmd", "no-such-program-1222 --x"); await p.click(".cx-lmadd summary"); await p.fill("#lmKeys", "TOKEN hush"); await go();
      assert.equal(await said(), "Line 1 of Keys isn’t written as NAME=value.");
      await p.fill("#lmKeys", ""); await go(); await p.waitForSelector(".cx-lmadd", { state: "detached" });
      assert.match(await txt(row(p, "no-such-program-1222")), /Not working Reconnect$/);
      await openAdd(); await p.keyboard.press("Escape"); assert.equal(await p.locator(".cx-lmadd").count(), 0);
      await p.click(".cx-add"); await p.click('[data-act="limport"]'); await p.waitForSelector(".cx-lmimp .cd-sure-no"); await p.keyboard.press("Escape");
      assert.equal(await p.locator(".cx-lmimp").count(), 0, "Escape closes the import box too");
      assert.equal(await p.locator('.pgx-pane[data-hub-pane="connectors"] .cx-one').count(), 1, "and not the page");
      assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});

test("CHP3 signing in to a web address on this computer: opened, the wrong address pasted, cancelled in the browser, finished; expired; cleared; removed", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, { user: { sec: { type: "http", url: "https://sec.dev/mcp" } } }), { p } = x, st = () => x.mcp.status().find((y) => y.name === "sec");
    const auth = async () => new URL((await p.evaluate(() => window.__opened || [])).at(-1));
    try {
      await until(async () => /Needs sign-in Sign in$/.test(await txt(row(p, "sec"))), "needs sign-in");
      await row(p, "sec").locator('[data-act="lsignin"]').click(); await p.waitForSelector(".cx-lmsign");
      const a1 = await auth(); assert.equal(a1.origin, "https://auth.dev");
      const say = () => p.locator(".cx-lmsign .cx-addnote").innerText(), paste = async (v) => { await p.fill("#lmPaste", v); await p.click(".cx-lmsign [type=submit]"); await p.waitForFunction(() => { const q = document.querySelector(".cx-lmsign [type=submit]"); return !q || !q.disabled; }); };
      await p.click(".cx-lmsign [type=submit]"); assert.match(await say(), /Paste the address/);
      await paste("hello"); assert.ok((await say()).length > 5); assert.equal(st().signedIn, false);
      await paste(a1.searchParams.get("redirect_uri") + "?code=x&state=someone-elses"); assert.ok(await p.locator(".cx-lmsign").count(), "another sign-in's answer: refused, still open"); assert.equal(st().signedIn, false);
      // Cancelled in the browser: said, and it can be started again.
      await fetch(a1.searchParams.get("redirect_uri") + "?error=access_denied&state=" + a1.searchParams.get("state")).catch(() => null);
      await until(() => !st().signingIn, "the sign-in ended");
      await p.click(".cx-lmsign .cd-sure-no"); assert.equal(st().status, "needs authentication");
      // The sign-in server refuses the code; then it goes through.
      x.w.token = 400; await row(p, "sec").locator('[data-act="lsignin"]').click(); await p.waitForSelector(".cx-lmsign");
      let a2 = await auth(); await paste(a2.searchParams.get("redirect_uri") + "?code=c&state=" + a2.searchParams.get("state")); assert.match(await say(), /did not finish/); await p.click(".cx-lmsign .cd-sure-no");
      x.w.token = 200; await row(p, "sec").locator('[data-act="lsignin"]').click(); await p.waitForSelector(".cx-lmsign");
      a2 = await auth(); await p.fill("#lmPaste", a2.searchParams.get("redirect_uri") + "?code=c&state=" + a2.searchParams.get("state")); await p.click(".cx-lmsign [type=submit]");
      await p.waitForSelector(".cx-lmsign", { state: "detached" }); assert.match(await note(p), /sec is signed in and connected/);
      // Nothing of the sign-in on the page.
      assert.doesNotMatch(await p.content(), /Bearer good|"r1"/);
      // No longer good at the server, and it can't be renewed: asks to sign in again.
      x.w.good = "newer"; x.w.token = 400; await row(p, "sec").click(); await press(p, "Reconnect"); await until(() => st().status === "needs authentication", "expired");
      await p.waitForSelector('.cx-dacts [data-act="lsignin"]');
      x.w.down = true; await press(p, "Reconnect"); await until(() => st().status === "failed", "nobody answers"); await p.waitForSelector(".cx-warnbox"); x.w.down = false;
      await press(p, "Remove"); await p.waitForSelector(".cd-sure-box"); await p.click(".cd-sure-no"); assert.ok(st(), "kept");
      await press(p, "Remove"); await p.click(".cd-sure-yes, .cd-sure-row button:last-child"); await p.waitForFunction(() => /sec was removed/.test(document.querySelector(".cx-note")?.textContent || ""));
      assert.equal(JSON.parse(readFileSync(join(x.home, ".coder.json"), "utf8")).mcpServers.sec, undefined);
      assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});

test("CHP4 web connectors: every field of the custom box, wrong addresses, sign-in put off, off and on, tool settings, a server in trouble, disconnect", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b), { p } = x, said = () => p.locator(".cx-addweb .cx-addnote").innerText();
    try {
      const openAdd = async () => { await p.click(".cx-add"); await p.click('[data-act="addweb"]'); await p.waitForSelector("#cxUrl"); };
      const go = async () => { await p.click(".cx-addweb [type=submit]"); await p.waitForFunction(() => { const q = document.querySelector(".cx-addweb [type=submit]"); return !q || !q.disabled; }); };
      await openAdd();
      for (const bad of ["http://open.dev/mcp", "open.dev", "https://ana:pw@open.dev/mcp", "https://nobody.dev/mcp", "https://" + "a".repeat(3000) + ".dev/"]) { await p.fill("#cxUrl", bad); await go(); assert.ok((await said()).length > 8, "said for " + bad.slice(0, 40)); assert.equal((await W.readConnectors(x.bucket, "u1")).length, 0); }
      await p.fill("#cxUrl", "https://sec.dev/mcp"); await p.click(".cx-addweb summary");
      await p.fill("#cxName", "My <b>tool</b>"); await p.check("input[name=cxWhen][value=later]"); await p.fill("#cxCid", "my-client"); await p.fill("#cxCsec", "hush-hush"); await p.fill("#cxScopes", "read write"); await go();
      await p.waitForSelector(".cx-addweb", { state: "detached" });
      const post = x.s.posts.at(-1); assert.deepEqual([post.name, post.later, post.clientId, post.clientSecret, post.scopes], ["My <b>tool</b>", true, "my-client", "hush-hush", "read write"]);
      const [c] = await W.readConnectors(x.bucket, "u1"); assert.equal(c.status, "auth");
      assert.ok(![...x.bucket.m.values()].some((v) => v.includes("hush-hush")), "the secret is sealed");
      assert.doesNotMatch(await p.content(), /hush-hush/);
      assert.equal(await p.locator(".cx-one .cx-name b").count(), 0, "its name is text, not markup");
      assert.match(await txt(p.locator(".cx-row[data-row]").first()), /Needs sign-in Sign in$/);
      // One with no sign-in: connected at once.
      await openAdd(); await p.fill("#cxUrl", "https://open.dev/mcp"); await go(); await p.waitForSelector(".cx-addweb", { state: "detached" }); assert.match(await note(p), /is connected: 2 tools\./);
      const id = (await W.readConnectors(x.bucket, "u1")).find((y) => /open/.test(y.url)).id, now = async () => (await W.readConnectors(x.bucket, "u1")).find((y) => y.id === id);
      await p.click('.cx-row[data-row="' + id + '"]'); await p.waitForSelector(".cx-perms");
      assert.ok(await p.locator('[data-tool="look"][data-perm="allow"].on').count(), "a tool that only reads starts on Always allow"); assert.ok(await p.locator('[data-tool="save"][data-perm="ask"].on').count(), "one that changes things on Needs approval");
      await p.click('[data-tool="save"][data-perm="block"]'); await p.waitForSelector('[data-tool="save"][data-perm="block"].on');
      x.s.fail = "down"; await p.click('[data-tool="look"][data-perm="block"]'); await p.waitForSelector(".cx-note"); assert.ok((await note(p)).length > 5); assert.ok(await p.locator('[data-tool="look"][data-perm="allow"].on').count(), "not saved, and not shown as saved");
      x.s.fail = true; await press(p, "Turn off"); await p.waitForFunction(() => /having trouble/.test(document.querySelector(".cx-note").textContent)); x.s.fail = false;
      await press(p, "Turn off"); await p.waitForSelector('.cx-dacts button:has-text("Turn on")'); assert.equal((await now()).disabled, true);
      await press(p, "Turn on"); await p.waitForSelector('.cx-dacts button:has-text("Turn off")');
      x.w.down = true; await press(p, "Check again"); await p.waitForSelector('.cx-dacts button:has-text("Reconnect")'); await p.click('[data-act="back"]'); await p.waitForSelector('.cx-row[data-row="' + id + '"] [data-act="check"]'); assert.match(await txt(p.locator('.cx-row[data-row="' + id + '"]')), /Not working Reconnect$/);
      x.w.down = false; await p.click('.cx-row[data-row="' + id + '"] [data-act="check"]'); await p.waitForFunction((i) => /Connected/.test(document.querySelector('.cx-row[data-row="' + i + '"]').textContent), id);
      assert.equal((await now()).tools.length, 2);
      await p.click('.cx-row[data-row="' + id + '"]'); await press(p, "Disconnect"); await p.waitForSelector(".cd-sure-box"); await p.keyboard.press("Escape"); await p.click(".cd-sure-no").catch(() => null); assert.ok(await now());
      if (!(await p.locator(".cx-dacts").count())) await p.click('.cx-row[data-row="' + id + '"]');
      await press(p, "Disconnect"); await p.click(".cd-sure-row button:last-child"); await p.waitForFunction(() => /was disconnected/.test(document.querySelector(".cx-note")?.textContent || "")); assert.equal(await now(), undefined);
      assert.deepEqual(x.errors, []);
    } finally { await x.done(); }
  } finally { await b.close(); }
});

test("CHP5 many connectors, long and odd names, on a wide page and a phone's width, light and dark; a folder with 30 to approve", skip, async () => {
  const b = await chromium.launch();
  try {
    const web = Array.from({ length: 60 }, (_, i) => ({ name: i === 0 ? "W".repeat(40) : "ツール " + i, url: "https://sec.dev/mcp", later: true }));
    for (const [width, dark] of [[1300, false], [390, false], [390, true]]) {
      const x = await open(b, { W: width, H: 780, dark, user: (srv) => ({ ["l".repeat(48)]: srv("long") }), shared: (srv) => Object.fromEntries(Array.from({ length: 30 }, (_, i) => ["s" + i, srv("s" + i)])) });
      const { p } = x;
      try {
        const [one] = await W.addConnector(ENV, x.bucket, "u1", { ...web[0], nonce: "browser-nonce-123456", fetchFn: x.w.fetchFn }).then((r) => [r.connector]);
        await x.bucket.put(W.listKey("u1"), JSON.stringify(JSON.parse(x.bucket.m.get(W.listKey("u1"))).constructor === Array ? web.map((w, i) => ({ ...one, id: "cabcdef" + String(i).padStart(4, "0"), name: w.name, url: "https://s" + i + ".dev/mcp" })) : { ...JSON.parse(x.bucket.m.get(W.listKey("u1"))), connectors: web.map((w, i) => ({ ...one, id: "cabcdef" + String(i).padStart(4, "0"), name: w.name, url: "https://s" + i + ".dev/mcp" })) }));
        await p.evaluate(() => { history.pushState(null, "", "/plugins/skills"); dispatchEvent(new PopStateEvent("popstate")); }); await p.evaluate(() => { history.pushState(null, "", "/plugins/connectors"); dispatchEvent(new PopStateEvent("popstate")); });
        await p.waitForFunction(() => document.querySelectorAll('.pgx-pane[data-hub-pane="connectors"] .cx-one [data-row]').length >= 60, null, { timeout: 20_000 });
        await shot(p, "connectors-many-" + width + (dark ? "-dark" : "") + ".png");
        const wide = await p.evaluate(() => { const w = innerWidth; return { page: document.documentElement.scrollWidth - w, out: [...document.querySelectorAll(".cx-one .cx-row, .cx-one .cx-row button")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).length,
          thin: [...document.querySelectorAll(".cx-one [data-row], .cx-one [data-lrow]")].filter((e) => e.querySelector(".cx-name").getBoundingClientRect().width < 160).length }; }); // (a name has room to be read)
        assert.deepEqual(wide, { page: 0, out: 0, thin: 0 }, width + (dark ? " dark" : "") + ": nothing runs off the side");
        await p.fill("#cxQ", "ツール 59"); await p.waitForFunction(() => document.querySelectorAll(".cx-one [data-row]").length === 1);
        assert.deepEqual(x.errors, []);
      } finally { await x.done(); }
    }
    // The folder's question, before the first message, with 30 servers: its buttons can be reached.
    const x = await open(b, { H: 700, shared: (srv) => Object.fromEntries(Array.from({ length: 30 }, (_, i) => ["s" + i, srv("s" + i)])) }), { p } = x;
    try {
      await p.click(".gf-item[data-chat=\"" + ID + "\"]"); await p.waitForSelector("#cdIn"); await p.fill("#cdIn", "Hi"); await p.press("#cdIn", "Enter"); await p.waitForSelector(".cx-lmask");
      await shot(p, "connectors-ask-30.png");
      const r = await p.locator('.cx-lmask [data-use="1"]').boundingBox(); assert.ok(r && r.y >= 0 && r.y + r.height <= 700, "Use is on the screen: " + JSON.stringify(r));
      await p.click('.cx-lmask [data-use="0"]'); await until(() => x.mcp.pending().length === 0, "all answered"); assert.ok(x.mcp.status().every((y) => y.status === "rejected"));
    } finally { await x.done(); }
  } finally { await b.close(); }
});
