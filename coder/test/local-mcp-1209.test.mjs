// THIS COMPUTER'S CONNECTORS, ADDED AND MANAGED FROM THE PAGE (2026-12-09; Claude Code's MCP docs: `claude mcp add` and
// `remove`, the scopes local / project / user, /mcp, per-tool permissions, the approval of a project's .mcp.json servers and
// "Authenticate" for a remote server that needs it):
//  LM1 `/mcp add` parsing: a web address or a command, --scope, --transport, -e, -H, "--"
//  LM2 the right file for each scope (~/.coder.json under the project, .mcp.json in the folder, ~/.coder.json's own), other
//      keys kept; Remove takes it out again; names and addresses checked
//  LM3 the runner: add (from the form and from a typed line), the status's type ("web" / "computer") and where it is saved,
//      per-tool Ask / Always allow / Never (Never leaves the tool out), Remove
//  LM4 a folder's shared servers waiting for approval, read without starting them (?pending=1)
//  LM5 sign-in for a web server: discovery, registration, PKCE, the browser's answer on localhost, the token used as the
//      Authorization header, Clear sign-in
//  LM6-LM8 real Chromium: the Connectors page's "On this computer" (Web / This computer, never the transport words), its Add
//      form, tool permissions, Sign in opening the browser; /mcp's Add and /mcp add; the folder's question before the first
//      message (Use / Don't use). Screenshots (deviceScaleFactor 2, light and dark) to docs/screens/ with LM_SHOTS=1.
// No paid calls: no model is asked, the MCP servers and sign-in servers are faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { request } from "node:http";
import { createRequire } from "node:module";
import * as M from "../container/local-mcp-manage.mjs";
import * as O from "../container/local-mcp-oauth.mjs";
import * as L from "../container/local-mcp.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const PUB = join(here, "..", "public") + "/";
const SHOTS = join(here, "..", "..", "docs", "screens");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lm1209-")));
  const home = join(top, "home"), folder = join(top, "shop");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(folder);
  return { top, home, folder, choicesFile: join(top, "mem", "mcp-choices.json"), done: () => rmSync(top, { recursive: true, force: true }) };
}

/** A fake web MCP server with two tools; `needAuth`: answers 401 without "Bearer good". Records the headers it saw. */
function webServer({ needAuth = false } = {}) {
  const seen = [];
  const fetchFn = async (url, init = {}) => {
    const h = init.headers || {};
    seen.push({ url: String(url), auth: h.Authorization || h.authorization || "" });
    if (init.method === "DELETE") return new Response(null, { status: 200 });
    if (needAuth && (h.Authorization || "") !== "Bearer good") return new Response("no", { status: 401 });
    const msg = JSON.parse(init.body);
    if (!("id" in msg)) return new Response(null, { status: 202 });
    const result = msg.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } }
      : msg.method === "tools/list" ? { tools: [{ name: "list_tables", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }, { name: "delete_branch", inputSchema: { type: "object" } }] }
      : { content: [{ type: "text", text: "ran " + msg.params.name }] };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }), { headers: { "content-type": "application/json" } });
  };
  return { fetchFn, seen };
}

test("LM1 /mcp add: a web address or a command, with --scope, --transport, -e, -H and --", () => {
  assert.deepEqual(M.parseMcpAdd("docs https://example.com/mcp"), { name: "docs", scope: "local", kind: "web", url: "https://example.com/mcp", keys: {}, transport: "http" });
  const c = M.parseMcpAdd("--scope project -e API_KEY=abc files npx -y some-server --root \"/my dir\"");
  assert.equal(c.kind, "computer"); assert.equal(c.scope, "project"); assert.equal(c.command, "npx");
  assert.deepEqual(c.args, ["-y", "some-server", "--root", "/my dir"]); assert.deepEqual(c.keys, { API_KEY: "abc" });
  assert.deepEqual(M.parseMcpAdd("-s user -t sse -H \"Authorization: Bearer x\" feed https://f.dev/sse").keys, { Authorization: "Bearer x" });
  assert.equal(M.parseMcpAdd("-s user -t sse feed https://f.dev/sse").transport, "sse");
  assert.deepEqual(M.parseMcpAdd("tool -- node server.js --port 3").args, ["server.js", "--port", "3"]);
  assert.match(M.parseMcpAdd("only-a-name").error, /Use \/mcp add/);
  assert.match(M.parseMcpAdd("--scope team x https://a.dev").error, /local, project or user/);
  assert.match(M.parseMcpAdd("-t http x npx thing").error, /needs a web address/);
});

test("LM2 each scope's file, other keys kept; Remove; names and addresses checked", () => {
  const c = computer();
  try {
    writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ theme: "dark", projects: { [c.folder]: { allowedTools: ["x"] } } }));
    const web = M.checkServer({ name: "docs", kind: "web", url: "https://d.dev/mcp", keys: { "X-Key": "1" } }).config;
    assert.deepEqual(web, { type: "http", url: "https://d.dev/mcp", headers: { "X-Key": "1" } });
    const cmd = M.checkServer({ name: "files", kind: "computer", command: "npx", args: ["-y", "f"], keys: { TOKEN: "t" } }).config;
    assert.deepEqual(cmd, { type: "stdio", command: "npx", args: ["-y", "f"], env: { TOKEN: "t" } });
    assert.ok(M.addServer({ home: c.home, folder: c.folder, scope: "local", name: "docs", config: web }).ok);
    assert.ok(M.addServer({ home: c.home, folder: c.folder, scope: "user", name: "files", config: cmd }).ok);
    assert.ok(M.addServer({ home: c.home, folder: c.folder, scope: "project", name: "shared", config: web }).ok);
    const cj = JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8"));
    assert.equal(cj.theme, "dark"); assert.deepEqual(cj.projects[c.folder].allowedTools, ["x"]);
    assert.deepEqual(cj.projects[c.folder].mcpServers.docs, web); assert.deepEqual(cj.mcpServers.files, cmd);
    assert.deepEqual(JSON.parse(readFileSync(join(c.folder, ".mcp.json"), "utf8")).mcpServers.shared, web);
    assert.equal(statSync(join(c.home, ".coder.json")).mode & 0o077, 0, "~/.coder.json only the person can read");
    assert.ok(!existsSync(join(c.home, ".claude.json")) && !existsSync(join(c.home, ".claude")), "never a .claude path");
    assert.match(M.addServer({ home: c.home, folder: c.folder, scope: "local", name: "docs", config: web }).why, /already saved/);
    assert.ok(M.removeServer({ home: c.home, folder: c.folder, scope: "local", name: "docs" }).ok);
    assert.equal(JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")).projects[c.folder].mcpServers.docs, undefined);
    assert.match(M.checkServer({ name: "bad name", kind: "web", url: "https://a" }).error, /letters, digits/);
    assert.match(M.checkServer({ name: "workspace", kind: "web", url: "https://a.dev" }).error, /reserved/);
    assert.match(M.checkServer({ name: "a", kind: "web", url: "ftp://a.dev" }).error, /https:\/\//);
    assert.match(M.checkServer({ name: "a", kind: "computer", command: "" }).error, /command/);
    assert.equal(M.SAVED_IN.project, "This project, shared (.mcp.json in the folder)");
  } finally { c.done(); }
});

test("LM3 the runner: add, its type and where it is saved, per-tool Ask / Always allow / Never, Remove", async () => {
  const c = computer();
  const w = webServer();
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: O.authStore(join(c.top, "authhome")) });
  try {
    const r = await mcp.act({ action: "add", name: "db", kind: "web", url: "https://db.dev/mcp", scope: "local", keys: {} });
    assert.ok(r.ok, r.why);
    let s = mcp.status().find((x) => x.name === "db");
    assert.equal(s.status, "connected"); assert.equal(s.kind, "web"); assert.equal(s.saved, M.SAVED_IN.local); assert.equal(s.removable, true);
    assert.deepEqual(s.toolList.map((t) => [t.tool, t.perm, t.readOnly]), [["list_tables", "ask", true], ["delete_branch", "ask", false]]);
    // (A typed line, a command on this computer: saved, its type "computer" even though it can't start here.)
    const r2 = await mcp.act({ action: "add", line: "--scope user tool node /nowhere/server.js" });
    assert.ok(r2.ok, r2.why); assert.equal(r2.scope, "user");
    assert.equal(mcp.status().find((x) => x.name === "tool").kind, "computer");
    assert.match((await mcp.act({ action: "add", line: "db https://db.dev/mcp" })).why, /already saved/);
    // Per tool: Always allow, Never (left out of the chat's tools; a call says so).
    assert.ok((await mcp.act({ action: "tool", server: "db", tool: "list_tables", perm: "allow" })).ok);
    assert.ok((await mcp.act({ action: "tool", server: "db", tool: "delete_branch", perm: "block" })).ok);
    const tools = mcp.tools();
    assert.equal(tools.find((t) => t.tool === "list_tables").perm, "allow");
    assert.ok(!tools.some((t) => t.tool === "delete_branch"));
    assert.match((await mcp.call("mcp__db__delete_branch", {})).text, /Never/);
    s = mcp.status().find((x) => x.name === "db");
    assert.deepEqual(s.toolList.map((t) => t.perm), ["allow", "block"]);
    assert.deepEqual(JSON.parse(readFileSync(c.choicesFile, "utf8")).tools.db, { list_tables: "allow", delete_branch: "block" });
    assert.ok((await mcp.act({ action: "tool", server: "db", tool: "*", perm: "ask" })).ok);
    assert.deepEqual(mcp.status().find((x) => x.name === "db").toolList.map((t) => t.perm), ["ask", "ask"]);
    // Remove.
    assert.ok((await mcp.act({ action: "remove", server: "db" })).ok);
    assert.ok(!mcp.status().some((x) => x.name === "db"));
    assert.equal(JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")).projects[c.folder].mcpServers.db, undefined);
    assert.equal(JSON.parse(readFileSync(c.choicesFile, "utf8")).tools.db, undefined);
  } finally { await mcp.close(); c.done(); }
});

test("LM4 a folder's shared servers waiting for approval are read without starting them; approve", async () => {
  const c = computer();
  writeFileSync(join(c.folder, ".mcp.json"), JSON.stringify({ mcpServers: { team: { type: "http", url: "https://team.dev/mcp" }, tool: { command: "node", args: ["s.js"] } } }));
  const w = webServer();
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn: w.fetchFn, auth: O.authStore(join(c.top, "a")) });
  try {
    assert.deepEqual(mcp.pending(), [{ name: "team", kind: "web", shown: "https://team.dev/mcp" }, { name: "tool", kind: "computer", shown: "node s.js" }]);
    assert.equal(w.seen.length, 0, "nothing started");
    await mcp.sync();
    await mcp.act({ action: "approve", server: "team" });
    await mcp.act({ action: "reject", server: "tool" });
    assert.deepEqual(mcp.pending(), []);
    assert.equal(mcp.status().find((x) => x.name === "team").status, "connected");
    // A shared server the person adds themselves is theirs: approved.
    assert.ok((await mcp.act({ action: "add", line: "--scope project mine https://mine.dev/mcp" })).ok);
    assert.equal(mcp.status().find((x) => x.name === "mine").status, "connected");
  } finally { await mcp.close(); c.done(); }
});

/** The browser's visit to the sign-in's callback (plain http to localhost, no proxy). */
const visit = (u) => new Promise((ok, no) => { request(u, (res) => { res.resume(); res.on("end", () => ok(res.statusCode)); }).on("error", no).end(); });

test("LM5 sign-in: discovery, registration, PKCE, the browser's answer, the token as Authorization; Clear sign-in", async () => {
  const c = computer();
  const w = webServer({ needAuth: true });
  const asked = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("/.well-known/oauth-protected-resource")) return Response.json({ resource: "https://sec.dev/mcp", authorization_servers: ["https://auth.dev"], scopes_supported: ["read"] });
    if (u === "https://auth.dev/.well-known/oauth-authorization-server") return Response.json({ authorization_endpoint: "https://auth.dev/authorize", token_endpoint: "https://auth.dev/token", registration_endpoint: "https://auth.dev/register" });
    if (u === "https://auth.dev/register") { asked.push(["register", JSON.parse(init.body)]); return Response.json({ client_id: "cid-1" }); }
    if (u === "https://auth.dev/token") { asked.push(["token", Object.fromEntries(new URLSearchParams(init.body))]); return Response.json({ access_token: "good", refresh_token: "r1", expires_in: 3600 }); }
    if (u.includes(".well-known")) return new Response("", { status: 404 });
    return w.fetchFn(url, init);
  };
  const store = O.authStore(c.home);
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn, auth: store });
  try {
    await mcp.act({ action: "add", name: "sec", kind: "web", url: "https://sec.dev/mcp", scope: "user" });
    let s = mcp.status().find((x) => x.name === "sec");
    assert.equal(s.status, "needs authentication"); assert.equal(s.signedIn, false);
    const r = await mcp.act({ action: "signin", server: "sec" });
    assert.ok(r.ok, r.why);
    const au = new URL(r.signIn);
    assert.equal(au.origin + au.pathname, "https://auth.dev/authorize");
    assert.equal(au.searchParams.get("client_id"), "cid-1"); assert.equal(au.searchParams.get("code_challenge_method"), "S256");
    assert.equal(au.searchParams.get("scope"), "read"); assert.equal(au.searchParams.get("resource"), "https://sec.dev/mcp");
    const redirect = au.searchParams.get("redirect_uri");
    // (2026-12-15: http://localhost:<port>/callback, as Claude Code's redirect; loauth-1215.test.mjs.)
    assert.match(redirect, /^http:\/\/localhost:\d+\/callback$/);
    assert.deepEqual(asked[0][1].redirect_uris, [redirect]);
    assert.equal(mcp.status().find((x) => x.name === "sec").signingIn, true);
    assert.equal(await visit(redirect + "?code=abc&state=" + au.searchParams.get("state")), 200);
    for (let i = 0; i < 50 && mcp.status().find((x) => x.name === "sec").status !== "connected"; i++) await sleep(40);
    s = mcp.status().find((x) => x.name === "sec");
    assert.equal(s.status, "connected"); assert.equal(s.signedIn, true);
    const tok = asked.find((x) => x[0] === "token")[1];
    assert.equal(tok.code, "abc"); assert.ok(tok.code_verifier.length >= 43); assert.equal(tok.client_id, "cid-1");
    assert.ok(w.seen.some((x) => x.auth === "Bearer good"), "the token was sent as Authorization");
    assert.equal(statSync(store.file).mode & 0o077, 0, "~/.coder/mcp-auth.json only the person can read");
    assert.ok(store.file.endsWith(join(".coder", "mcp-auth.json")));
    // Clear sign-in.
    assert.ok((await mcp.act({ action: "signout", server: "sec" })).ok);
    s = mcp.status().find((x) => x.name === "sec");
    assert.equal(s.signedIn, false); assert.equal(s.status, "needs authentication");
    // A wrong state is refused.
    const r2 = await mcp.act({ action: "signin", server: "sec" });
    await visit(new URL(r2.signIn).searchParams.get("redirect_uri") + "?code=x&state=nope");
    await sleep(100);
    assert.equal(mcp.status().find((x) => x.name === "sec").signedIn, false);
    // A stdio server does not sign in.
    await mcp.act({ action: "add", line: "cmd node x.js" });
    assert.match((await mcp.act({ action: "signin", server: "cmd" })).why, /Only a web connector/);
  } finally { await mcp.close(); c.done(); }
});

test("LM5b an expired token is refreshed before it is used", async () => {
  const c = computer();
  const store = O.authStore(c.home);
  store.set("url:https://x.dev/mcp", { access_token: "old", refresh_token: "r", expires_at: 1000, token_endpoint: "https://auth.dev/token", client_id: "c" });
  const fetchFn = async (u, init) => { assert.equal(new URLSearchParams(init.body).get("grant_type"), "refresh_token"); return Response.json({ access_token: "new", expires_in: 60 }); };
  try {
    assert.equal(await O.tokenFor("url:https://x.dev/mcp", store, fetchFn, 5000), "new");
    assert.equal(store.get("url:https://x.dev/mcp").refresh_token, "r");
  } finally { c.done(); }
});

// ── THE PAGE IN REAL CHROMIUM ──────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 180000 };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const CID = "11111111-2222-4333-8444-555555555555", FOLDER = "/Users/ana/shop";
const authJs = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, start: async () => {}, init: async () => true, onChange: () => {} };";
const chatOf = (id, more = {}) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle", ...more });
const BRIDGE = `(() => {
  window.__opened = [];
  window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => window.__runner({ op: 'start', chat: o.chat }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }), onWake: () => {},
      call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) },
    scheduled: { list: async () => [], ready: async () => true, onRun: () => () => {} } };
})();`;

/** The chat's runner as the page sees it: /mcp from a real makeLocalMcp on a temporary computer, the rest stubbed. */
function runnerFor(mcp, { pending = [] } = {}) {
  const calls = [];
  const handler = async (o) => {
    if (o.op !== "call") return { ok: true };
    const [p, qs] = String(o.path || "").split("?");
    calls.push([o.method, o.path, o.body]);
    if (p === "/mcp") {
      if (/pending=1/.test(qs || "")) return { status: 200, body: { pending } };
      if (o.method === "POST") { if (o.body && /^(approve|reject)$/.test(o.body.action)) pending = []; const r = await mcp.act(o.body || {}); return { status: r.ok ? 200 : 400, body: { ...r, servers: mcp.status() } }; }
      return { status: 200, body: { servers: await mcp.sync() } };
    }
    if (p === "/turn") return { status: 200, body: { ok: true } };
    if (p === "/state") return { status: 200, body: { running: false, events: [], next: 0, background: [] } };
    if (p === "/git/changes") return { status: 200, body: { ok: true, repo: false } };
    if (p === "/bgstate") return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
    return { status: 200, body: { ok: true } };
  };
  return { handler, calls };
}

async function site(browser, runner, { scale = 1, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: scale, colorScheme: dark ? "dark" : "light", userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.exposeBinding("__runner", (_s, o) => runner(o));
  const chat = { meta: chatOf("local-shop1"), events: [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs });
    if (u.pathname.startsWith("/api/")) {
      if (u.pathname === "/api/coder/projects/local-shop1") return j({ ok: true, project: chat.meta, events: chat.events, messages: [], queue: [] });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/projects/local-shop1/local-save") return j({ ok: true, project: chat.meta });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { cloudPaused: true, projects: [{ ...chat.meta }] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [{ id: "neon", name: "Neon", url: "https://mcp.neon.tech/mcp", status: "ok", tools: [{ name: "run_sql", perm: "ask" }], auth: "oauth" }], catalog: [], later: [] },
        "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors };
}
const withBrowser = async (f) => { const b = await chromium.launch(); try { await f(b); } finally { await b.close(); } };
const shot = async (p, name, sel) => { if (!process.env.LM_SHOTS) return; mkdirSync(SHOTS, { recursive: true }); const el = sel ? await p.$(sel) : null; await (el || p).screenshot({ path: join(SHOTS, name) }); };
const openChat = async (p) => { await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await sleep(250); };

/** A temporary computer with one connector of each kind, a signed-out web one, and the folder's shared one. */
function pageComputer() {
  const c = computer();
  writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { notion: { type: "http", url: "https://notion.dev/mcp" } }, projects: { [c.folder]: { mcpServers: { "supabase-local": { type: "http", url: "https://db.dev/mcp" } } } } }));
  writeFileSync(join(c.folder, ".mcp.json"), JSON.stringify({ mcpServers: { "my-script": { command: "/nowhere/never-there" } } }));
  mkdirSync(dirname(c.choicesFile), { recursive: true });
  writeFileSync(c.choicesFile, JSON.stringify({ approved: ["my-script"] }));
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith("https://notion.dev")) return new Response("no", { status: 401 });
    if (u.includes(".well-known")) return new Response("", { status: 404 });
    return webServer().fetchFn(url, init);
  };
  const spawn = () => { throw new Error("not on this test computer"); };
  const mcp = L.makeLocalMcp({ home: c.home, folder: c.folder, choicesFile: c.choicesFile, fetchFn, spawn, auth: O.authStore(c.home), signIn: async () => ({ url: "https://notion.dev/authorize?client_id=x", finished: new Promise(() => {}) }) });
  return { c, mcp };
}

// (2026-12-14: the page's one list. This computer's connectors are rows of type Local beside the web ones; + Add's menu opens
// "Add local connector": one Command field, the name, keys and save for under Advanced.)
test("LM6 the Connectors page: this computer's connectors in the one list (Local), Add local connector, tool permissions, Sign in, Remove", skip, async () => {
  const { c, mcp } = pageComputer();
  const run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      for (const dark of [false, true]) {
        const { ctx, p, errors } = await site(browser, run.handler, { scale: 2, dark });
        await openChat(p);
        await p.evaluate(() => { history.pushState(null, '', '/plugins/connectors'); dispatchEvent(new PopStateEvent('popstate')); });
        await p.waitForSelector(".cx-one .cx-row[data-lrow]", { timeout: 15000 });
        const text = await p.textContent(".cx-in");
        assert.doesNotMatch(text, /On this computer/); assert.match(text, /Neon/);
        for (const n of dark ? ["notion", "my-script", "files"] : ["supabase-local", "notion", "my-script"]) assert.match(text, new RegExp(n));
        const lm = (await p.$$eval(".cx-one .cx-row[data-lrow]", (rs) => rs.map((r) => r.textContent))).join(" | ");
        assert.deepEqual([...new Set(await p.$$eval(".cx-one .cx-row[data-lrow] .cx-tcol", (xs) => xs.map((x) => x.textContent)))], ["Local"]);
        assert.doesNotMatch(lm, /\bstdio\b|\bhttp\b|\bsse\b/i, "never the transport words");
        if (!dark) assert.match(lm, /For chats in shop/); assert.match(lm, /All your projects/); assert.match(lm, /For chats in shop, shared/);
        assert.doesNotMatch(await p.textContent("body"), /Claude|Anthropic/);
        assert.ok(await p.$('.cx-one .cx-row[data-lrow] [data-act="lsignin"]'), "Sign in on the signed-out web connector");
        assert.ok(await p.$('.cx-one .cx-row[data-lrow] [data-act="lreconnect"]'), "Reconnect on the one that failed");
        await shot(p, "local-connectors-1209-" + (dark ? "dark" : "light") + ".png");
        if (!dark) {
          // Sign in: the browser opened at the sign-in page.
          await p.click('.cx-one .cx-row[data-lrow] [data-act="lsignin"]');
          await p.waitForFunction(() => window.__opened.length > 0);
          assert.match(await p.evaluate(() => window.__opened[0]), /^https:\/\/notion\.dev\/authorize/);
          // (2026-12-15: the sign-in pop-up with its paste box, closed here; loauth-1215.test.mjs tries it.)
          await p.waitForSelector(".cx-lmsign"); await p.click(".cx-lmsign .cd-sure-no"); await p.waitForFunction(() => !document.querySelector(".cx-lmsign"));
          // Add local connector: a command, shared (name, save for and keys under Advanced).
          await p.click(".cx-add"); await p.click('.cx-addmenu [data-act="addlocal"]');
          await p.waitForSelector(".cx-lmadd");
          await p.click('.cx-lmadd [data-kind="computer"]');
          await p.fill("#lmCmd", "npx -y files-server \"/my dir\"");
          await p.click(".cx-lmadd .cx-adv2 summary");
          await p.fill("#lmName", "files");
          await p.selectOption("#lmScope", "project");
          await p.fill("#lmKeys", "TOKEN=abc");
          await shot(p, "local-connectors-add-1209-light.png", ".cx-lmadd");
          await p.click('.cx-lmadd [type=submit]');
          await p.waitForFunction(() => !document.querySelector(".cx-lmadd"));
          const mj = JSON.parse(readFileSync(join(c.folder, ".mcp.json"), "utf8"));
          assert.deepEqual(mj.mcpServers.files, { type: "stdio", command: "npx", args: ["-y", "files-server", "/my dir"], env: { TOKEN: "abc" } });
          await p.waitForSelector("text=files was added");
          // A connector's tools: Never on one.
          await p.click('.cx-one .cx-row[data-lrow]:has-text("supabase-local")');
          await p.waitForSelector('[data-perm="block"][data-tool="delete_branch"]');
          await p.click('[data-perm="block"][data-tool="delete_branch"]');
          await p.waitForSelector('[data-perm="block"][data-tool="delete_branch"].on');
          assert.deepEqual(JSON.parse(readFileSync(c.choicesFile, "utf8")).tools["supabase-local"], { delete_branch: "block" });
          assert.match(await p.textContent(".cx-in"), /Saved for: This project, just you/);
          await shot(p, "local-connectors-detail-1209-light.png");
          // Remove (asks first).
          await p.click('[data-act="lremove"]');
          await p.click(".cd-sure .cd-sure-yes, .cd-sure button:has-text('Remove')");
          await p.waitForSelector("text=supabase-local was removed.");
          assert.equal(JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")).projects[c.folder].mcpServers["supabase-local"], undefined);
        } else {
          await p.click(".cx-add"); await p.click('.cx-addmenu [data-act="addlocal"]');
          await p.waitForSelector(".cx-lmadd");
          await shot(p, "local-connectors-add-1209-dark.png", ".cx-lmadd");
          await p.keyboard.press("Escape");
        }
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    });
  } finally { await mcp.close(); c.done(); }
});

test("LM7 /mcp: + Add a connector, Sign in, type labels; /mcp add typed in the chat", skip, async () => {
  const { c, mcp } = pageComputer();
  const run = runnerFor(mcp);
  try {
    await withBrowser(async (browser) => {
      for (const dark of [false, true]) {
        const { ctx, p, errors } = await site(browser, run.handler, { scale: 2, dark });
        await openChat(p);
        if (!dark) {
          await p.fill("#cdIn", "/mcp add docs https://docs.dev/mcp"); await p.press("#cdIn", "Enter");
          await p.waitForSelector("text=Added docs", { timeout: 15000 });
          assert.ok(JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")).projects[c.folder].mcpServers.docs);
        }
        await p.fill("#cdIn", "/mcp"); await p.press("#cdIn", "Enter");
        await p.waitForSelector(".cd-mcp-list", { timeout: 15000 });
        const t = await p.textContent(".cd-mcp");
        assert.match(t, /Local · Web/); assert.match(t, /Project · This computer/); assert.doesNotMatch(t, /stdio|admin sandbox/i); assert.match(t, /This computer.s connector failed to start/); assert.match(t, /\+ Add a connector/);
        assert.ok(await p.$('.cd-mcp [data-mcpa="signin"]')); assert.ok(await p.$('.cd-mcp [data-mcpa="remove"]'));
        await shot(p, "local-mcp-panel-1209-" + (dark ? "dark" : "light") + ".png", ".cd-mcp");
        if (!dark) {
          await p.click(".cd-mcp [data-mcpadd]");
          await p.waitForSelector(".cx-lmadd");
          await p.fill("#lmUrl", "https://api.dev/mcp"); await p.click(".cx-lmadd .cx-adv2 summary"); await p.fill("#lmName", "api"); await p.selectOption("#lmScope", "user");
          await p.click('.cx-lmadd [type=submit]');
          await p.waitForSelector('.cd-mcp-row:has-text("api")');
          assert.ok(JSON.parse(readFileSync(join(c.home, ".coder.json"), "utf8")).mcpServers.api);
        }
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    });
  } finally { await mcp.close(); c.done(); }
});

test("LM8 a folder's shared connectors are asked about once before the first message: Use / Don't use", skip, async () => {
  const { c, mcp } = pageComputer();
  try {
    await withBrowser(async (browser) => {
      for (const [dark, choice] of [[false, "1"], [true, "0"]]) {
        const run = runnerFor(mcp, { pending: [{ name: "team-db", kind: "web", shown: "https://team.dev/mcp" }, { name: "lint", kind: "computer", shown: "node lint-server.js" }] });
        const { ctx, p, errors } = await site(browser, run.handler, { scale: 2, dark });
        await openChat(p);
        await p.fill("#cdIn", "hello"); await p.press("#cdIn", "Enter");
        await p.waitForSelector(".cx-lmask", { timeout: 15000 });
        const t = await p.textContent(".cx-lmask");
        assert.match(t, /team-db/); assert.match(t, /Web/); assert.match(t, /This computer/); assert.match(t, /Don’t use/);
        assert.ok(!run.calls.some(([m, pth]) => pth === "/turn"), "the message waits for the answer");
        await shot(p, "local-mcp-approve-1209-" + (dark ? "dark" : "light") + ".png", ".cx-lmask");
        await p.click('.cx-lmask [data-use="' + choice + '"]');
        await p.waitForFunction(() => !document.querySelector(".cx-lmask"));
        for (let i = 0; i < 100 && !run.calls.some(([, pth]) => pth === "/turn"); i++) await sleep(50);
        const acts = run.calls.filter(([m, pth, b]) => pth === "/mcp" && m === "POST").map(([, , b]) => b.action + ":" + b.server);
        assert.deepEqual(acts, choice === "1" ? ["approve:team-db", "approve:lint"] : ["reject:team-db", "reject:lint"]);
        assert.ok(run.calls.some(([, pth]) => pth === "/turn"), "then the message goes");
        // Asked once: the next message does not ask again.
        const before = run.calls.filter(([, pth]) => String(pth).includes("pending=1")).length;
        await sleep(300);
        await p.fill("#cdIn", "again"); await p.press("#cdIn", "Enter");
        await sleep(800);
        assert.equal(run.calls.filter(([, pth]) => String(pth).includes("pending=1")).length, before);
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    });
  } finally { await mcp.close(); c.done(); }
});

test("LM9 the page's words: no transport names shown, .coder paths, the /mcp line mentions add", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  assert.match(js, /const MCP_KIND = \{ web: 'Web', computer: 'This computer' \}/);
  assert.match(js, /\(add, reconnect, enable or disable a server or all[;)]/);
  const block = js.slice(js.indexOf("const MCP_KIND"), js.indexOf("async function mcpCmd"));
  assert.doesNotMatch(block, /\.claude/);
  const css = readFileSync(join(PUB, "coder-dark.css"), "utf8");
  assert.match(css, /cx-lm-pend/, "coder-dark.css made again");
});

test("LM10 plain words: Ask / Always allow / Never on every connector's tools; a command connector's failure without stdio or the sandbox", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  assert.match(js, /const PERM_WORDS = \{ allow: 'Always allow', ask: 'Ask', block: 'Never' \};/);
  // (Settings › Activity's results and filters, 2026-12-19, say what happened to a step, "Blocked", not a connector's setting.)
  const words = js.split("\n").filter((l) => !/^  const ACT_(RES|FILTERS) = /.test(l)).join("\n");
  assert.doesNotMatch(words, /'Needs approval'|'Blocked'/);
  for (const e of ["the stdio server x was not started: Coder's admin sandbox is not running", "the stdio server x was not started: this chat's machine can't start it", "the stdio server x could not be reached: spawn ENOENT"]) {
    const t = L.startError(e);
    assert.match(t, /^This computer's connector failed to start: /);
    assert.doesNotMatch(t, /stdio|admin sandbox/i);
  }
});
