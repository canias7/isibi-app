// READ AND READMCPRESOURCE, 2026-12-09 (owner's decisions): reads outside the working folders ran with no card (the reference
// desktop app) until 2026-12-14, when the owner had them ask again, as Claude Code's Manual mode does (RD1); /add-dir and "Add another folder…"; "Reading from network drives" (Ask or Always allow); a PDF pages list is
// refused; the Tools page's Connector files row; a ui:// resource read by URI; long connector answers saved to a file, a
// response over 16 MiB refused. No paid calls: Grok is faked.
import { openAllFolds } from "./pm-open-all.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join as pjoin } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { spawnSync } from "node:child_process";
const A = await import("../container/coder-agent.mjs");
const R = await import("../container/coder-resources.mjs");
const MCP = await import("../src/coder-mcp.mjs");
const ROUTES = await import("../src/coder-routes.mjs");
const SRV = await import("../container/server.mjs");
const TC = await import("../container/coder-toolchoices.mjs");
const P = await import("../container/coder-perms.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const TOOLS = new URL("../container/coder-tools.mjs", import.meta.url).pathname;

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

/** Coder's loop with its file tools run for real in `d`. */
async function loop(d, steps, { mode = "default", opts = {}, ask = null, env = {} } = {}) {
  const events = [], toolReqs = [];
  let n = 0;
  const r = await A.runCoder({
    send: async () => steps[Math.min(n++, steps.length - 1)],
    exec: async (x) => {
      const tm = /coder-tools\.mjs (\S+)$/.exec(String(x.command));
      if (!tm) return { code: 0, output: "ok\n" };
      const req = tm[1] === "@REQUEST" ? JSON.parse(x.payload) : JSON.parse(Buffer.from(tm[1], "base64").toString("utf8"));
      toolReqs.push(req);
      const out = spawnSync(process.execPath, ["--no-warnings", TOOLS, Buffer.from(JSON.stringify(req)).toString("base64")], { cwd: d, encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
      return { code: out.status, output: out.stdout };
    },
    emit: (e) => events.push(e), here: () => d, root: d, chatId: "rd-1209", where: (p) => (p.startsWith("/") ? p : d + "/" + p),
    ask: ask || (async () => ({ choice: "yes" })), toolSearch: "false",
  }, { searchTools: true, text: "go", mode, messages: [], rules: { allow: [], ask: [], deny: [] }, ...opts });
  const told = (id) => ((r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "").replace(/^\u0000coder-facts\u0000[^\n]*\n/, "");
  return { r, events, told, toolReqs, cards: events.filter((e) => e.type === "permission") };
}
async function tmpPair() {
  const { mkdtemp, mkdir, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const d = await mkdtemp(join(tmpdir(), "coder-rd1209-"));
  const proj = join(d, "proj"), out = join(d, "outside");
  await mkdir(proj); await mkdir(out);
  await writeFile(join(proj, "a.txt"), "inside\n");
  await writeFile(join(out, "b.txt"), "far away\n");
  return { proj, out, join, writeFile };
}

// (RD1 said "runs with no card (the reference desktop app)" from 2026-12-09 to 2026-12-14. The owner, 2026-12-14: "match
// Claude Code on that thing, on the whole thing, the env and the sites thing"; its docs: "File-access tools marked No,
// including Read, Grep, and Glob, still prompt for paths outside the working directory and additional directories". So the
// outside card is back for reads; the Yes reads there. fetchask-1214.test.mjs has the rest.)
test("RD1 a read, grep or glob outside the working folders asks on the outside card, and Yes runs it there", async () => {
  const { proj, out, join } = await tmpPair();
  const t = await loop(proj, [say("", [call("read", { path: join(out, "b.txt") }, "r1"), call("grep", { pattern: "far", path: out }, "g1"), call("glob", { pattern: "*.txt", path: out }, "l1")]), say("Done.")]);
  assert.deepEqual(t.cards.map((c) => c.tool).sort(), ["glob", "grep", "read"], "one card each");
  for (const c of t.cards) assert.match(c.why, /, which is outside the working folders\.$/);
  assert.match(t.told("r1"), /far away/);
  assert.match(t.told("g1"), /b\.txt/);
  assert.match(t.told("l1"), /b\.txt/);
});

test("RD2 a write outside the working folders still asks on a card", async () => {
  const { proj, out, join } = await tmpPair();
  const t = await loop(proj, [say("", [call("write", { path: join(out, "c.txt"), content: "x" }, "w1")]), say("Done.")], { ask: async () => ({ choice: "no" }) });
  assert.ok(t.cards.some((c) => c.tool === "write" && c.id === "w1"), JSON.stringify(t.cards));
  assert.doesNotMatch(t.told("w1"), /^File created/);
});

test("RD3 the read block still refuses outside reads, and names /add-dir", async () => {
  const { proj, out, join } = await tmpPair();
  const t = await loop(proj, [say("", [call("read", { path: join(out, "b.txt") }, "r1")]), say("Done.")], { opts: { readBlock: true } });
  assert.match(t.told("r1"), /CODER_BLOCK_READS_OUTSIDE_WORKING_DIRECTORIES setting blocks reads outside the working directories\. Ask the owner to add the directory with \/add-dir, or to remove that setting\./);
  assert.equal(t.cards.length, 0);
  assert.match(A.READ_BLOCKED("/x", ["/p"]), /\/add-dir/);
  assert.match(A.WRITE_BLOCKED("/x", ["/p"]), /\/add-dir/);
  assert.match(P.RB_OUTSIDE, /\/add-dir/);
  assert.doesNotMatch(readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8"), /Coder has no \/add-dir/);
});

test("RD4 a Read deny rule still wins outside the working folders", async () => {
  const { proj, out, join } = await tmpPair();
  const t = await loop(proj, [say("", [call("read", { path: join(out, "b.txt") }, "r1")]), say("Done.")], { opts: { rules: { allow: [], ask: [], deny: ["Read(/" + out + "/**)"] } } });
  assert.doesNotMatch(t.told("r1"), /far away/);
  assert.match(t.told("r1"), /denied/i);
});

test("RD5 a network path asks by default; with Reading from network drives set to Always allow it goes ahead", async () => {
  const { proj } = await tmpPair();
  const asked = await loop(proj, [say("", [call("read", { path: "//fileserver/share/notes.txt" }, "r1")]), say("Done.")], { ask: async () => ({ choice: "no" }) });
  assert.ok(asked.cards.some((c) => /network path/.test(c.why)), "asked");
  const ok = await loop(proj, [say("", [call("read", { path: "//fileserver/share/notes.txt" }, "r1")]), say("Done.")], { opts: { netReadsOk: true }, ask: async () => { throw new Error("no card expected"); } });
  assert.equal(ok.cards.length, 0);
  assert.ok(ok.toolReqs.some((q) => q.tool === "read"), "the read ran");
});

test("RD6 the network setting: saved, checked, and given to Coder's machine", () => {
  assert.equal(ROUTES.prefsOf({}).netReads, "ask");
  assert.equal(ROUTES.prefsOf({ netReads: "allow" }).netReads, "allow");
  assert.equal(ROUTES.prefsChange({}, { netReads: "allow" }).prefs.netReads, "allow");
  assert.match(ROUTES.prefsChange({}, { netReads: "sometimes" }).error, /network drives/);
  assert.equal(ROUTES.machinePrefs({ netReads: "allow" }).netReads, "allow");
  assert.equal(ROUTES.machinePrefs({}).netReads, undefined);
  assert.equal(SRV.prefsIn({ netReads: "allow" }).netReads, "allow");
  assert.equal(SRV.prefsIn({}).netReads, undefined);
  // (2026-12-15: the choice moved from Settings, General to the Permissions page's Folders, Ask or Always allow.)
  assert.match(PAGE, /data-pm-row="netReads"/);
  assert.match(PAGE, /prefSelHTML\('netReads', 'Reading from network drives', \['ask', 'allow'\]/);
  assert.match(PAGE, /if \(k === 'netReads'\) { await savePref\('netReads', v,/);
});

test("RD7 a PDF pages list such as 6,9 is refused; one failed read in a batch leaves the others", async () => {
  const { proj, join, writeFile } = await tmpPair();
  await writeFile(join(proj, "doc.pdf"), "%PDF-1.4\n");
  const t = await loop(proj, [say("", [call("read", { path: "doc.pdf", pages: "6,9" }, "p1"), call("read", { path: "missing.txt" }, "m1"), call("read", { path: "a.txt" }, "a1")]), say("Done.")]);
  assert.match(t.told("p1"), /Invalid pages parameter: "6,9"\. Give one page \("3"\) or one range \("1-5"\), not a list/);
  assert.match(t.told("m1"), /no such file|does not exist/i);
  assert.match(t.told("a1"), /inside/, "the batch's other read still ran");
});

test("RD8 /add-dir and Add another folder…: only the person adds folders, an untrusted one asks first, each listed with a remove button", () => {
  assert.match(PAGE, /async function localAddDir\(arg, \{ trusted = false \} = \{\}\)/);
  assert.match(PAGE, /askSure\('Trust this folder\?', dir \+ ': ' \+ TRUST_TEXT, 'Trust folder', true\)/);
  assert.match(PAGE, /async function localAddDirPick\(\)/);
  assert.match(PAGE, /id="cdDirAdd"><b aria-hidden="true">\+<\/b>Add another folder\\u2026/);
  assert.match(PAGE, /data-rmdir="/);
  assert.match(PAGE, /function localRemoveDir\(dir\)/);
  assert.match(CSS, /\.cd-rp-rmdir\{/);
  // (No tool of Coder's adds a working folder: none is named for it.)
  const names = A.CODER_TOOLS.map((t) => t.function.name);
  assert.ok(!names.some((n) => /add_?dir|working_?dir/i.test(n)), names.join(","));
});

test("RD9 the Tools page shows Connector files with Ask, Always allow and Never", () => {
  const row = TC.TOOL_ROWS.find((r) => r.id === "connector-files");
  assert.ok(row && !row.hidden, "shown");
  assert.equal(row.def, "allow");
  assert.ok(row.rules.includes("ReadMcpResourceTool") && row.rules.includes("read_mcp_resource"));
});

/** A fake MCP server whose resources/read answers with `contents`. */
function server(contents) {
  const fetchFn = async (url, init = {}) => {
    const msg = JSON.parse(init.body);
    if (!("id" in msg)) return new Response(null, { status: 202 });
    const result = msg.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {}, resources: {} }, serverInfo: { name: "fake", version: "1" } }
      : msg.method === "tools/list" ? { tools: [] }
      : msg.method === "resources/list" ? { resources: [{ uri: "ui://widget/x", name: "w" }, { uri: "file:///a.md", name: "a" }] }
      : msg.method === "resources/read" ? { contents: contents(msg.params.uri) } : null;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }), { headers: { "content-type": "application/json", "mcp-session-id": "s1" } });
  };
  return fetchFn;
}
const memBucket = () => { const m = new Map(); return { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } }; };
const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };

test("RD10 a ui:// resource is left out of the list but reads by its URI; no 5 MB or 200,000-character cap; over 16 MiB refused", async () => {
  const big = "x".repeat(300_000), blob = Buffer.alloc(6 * 1024 * 1024, 1).toString("base64");
  const f = server((uri) => (uri === "ui://widget/x" ? [{ uri, mimeType: "text/html;profile=mcp-app", text: "<p>w</p>" }] : uri === "file:///big" ? [{ uri, text: big }] : uri === "file:///blob" ? [{ uri, mimeType: "image/png", blob }] : [{ uri, text: "y".repeat(17 * 1024 * 1024) }]));
  const b = memBucket();
  await MCP.addConnector(KEY, b, "u1", { name: "Files", url: "https://mcp.example.com/mcp", fetchFn: f });
  const list = await MCP.resourceCall(KEY, b, "u1", {}, { op: "list" }, { fetchFn: f });
  assert.deepEqual(list.resources.map((x) => x.uri), ["file:///a.md"]);
  const ui = await MCP.resourceCall(KEY, b, "u1", {}, { op: "read", server: "Files", uri: "ui://widget/x" }, { fetchFn: f });
  assert.equal(ui.contents[0].text, "<p>w</p>");
  const t = await MCP.resourceCall(KEY, b, "u1", {}, { op: "read", server: "Files", uri: "file:///big" }, { fetchFn: f });
  assert.equal(t.contents[0].text.length, 300_000, "not cut");
  const bl = await MCP.resourceCall(KEY, b, "u1", {}, { op: "read", server: "Files", uri: "file:///blob" }, { fetchFn: f });
  assert.equal(bl.contents[0].blob, blob, "a 6 MB binary handed back to be saved");
  const huge = await MCP.resourceCall(KEY, b, "u1", {}, { op: "read", server: "Files", uri: "file:///huge" }, { fetchFn: f });
  assert.match(huge.error, /over the 16 MiB a response may be/);
  assert.equal(MCP.RESOURCE_BLOB_MAX, undefined);
});

test("RD11 a long resource read is saved to a file and Coder is told the path; short ones stay inline; the token limit can lower it", async () => {
  const run = async (text, env) => {
    const replies = [], saved = [];
    const deps = { envApi: async () => ({ ok: true, contents: [{ uri: "file:///a", text }] }), saveText: (t) => { saved.push(t); return "/scratch/out-1.txt"; } };
    await R.resourceToolCall({ id: "x1", name: "read_mcp_resource", args: { server: "Files", uri: "file:///a" } }, { emit: () => {}, reply: (t) => replies.push(t), deps, scrub: (s) => s, env });
    return { told: replies[0], saved };
  };
  const small = await run("short", {});
  assert.match(small.told, /"text": "short"/);
  assert.equal(small.saved.length, 0);
  // (A text of many lines, in a file that keeps them; one very long line is told apart: connectors-1222.test.mjs.)
  const lines = ("z".repeat(99) + "\n").repeat(600);
  const long = await run(lines, {});
  assert.match(long.told, /^Output too large \(.* characters, over the 50,000 .*saved to \/scratch\/out-1\.txt\. Read it in parts with the read tool/);
  assert.equal(long.saved.length, 1);
  assert.equal(long.saved[0], lines);
  const low = await run("z".repeat(30_000), { CODER_MAX_MCP_OUTPUT_TOKENS: "5000" });
  assert.match(low.told, /over the 20,000/);
  assert.equal(R.mcpInlineMax({}), 50_000);
  assert.equal(R.mcpInlineMax({ CODER_MAX_MCP_OUTPUT_TOKENS: "100000" }), 50_000, "the token limit never raises the 50,000 characters");
});

test("RD12 a connector tool's long text answer follows the same limits", () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /const inlineMax = t\.maxChars \? Math\.max\(CONNECTOR_INLINE_MAX, t\.maxChars\) : mcpInlineMax\(mcpEnv\);/);
});

test("RD13 nothing users see names the reference app", () => {
  for (const s of [PAGE, CSS]) assert.equal(/Claude|Anthropic/.test(s), false);
});

// ── In the browser (desktop bridge and runner stubbed) ──────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/shop-front";
const SHARED = "/Users/ana/work/shared-lib";
const bridge = () => `(() => { window.__calls = []; let ev = [], last = null, done = true, n = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
    choose: async () => ({ path: '${SHARED}', label: '${SHARED}', name: 'shared-lib', trusted: false }), trust: async (p) => { window.__trusted = p; return true; }, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; done = false; ev = []; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'main', add: 1, del: 0, files: [{ path: 'cart.js', add: 1, del: 0 }] } };
      if (path === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; if (!last) return { status: 200, body: { running: false, events: [], next: 0 } };
        if (!done) { push({ type: 'done', text: 'Done here.' }); done = true; }
        return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-shop1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 2, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: TC.SHOWN_TOOL_ROWS, groups: TC.SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total in cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = pjoin(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}
const openChat = async (p) => { await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("#cdIn"); };
const lastTurnDirs = (p) => p.evaluate(() => { const t = window.__calls.filter((c) => c[1] === "/turn").pop(); return t ? (t[2].rules && t[2].rules.dirs) || [] : null; });

test("RD20 in the browser: the folder chip's Add another folder… asks Trust this folder?, then the side panel lists it with ✕, the next turn carries it, and ✕ removes it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await openChat(p);
    await p.waitForSelector("#cdDirChip");
    assert.match(await p.textContent("#cdDirChip"), /shop-front/);
    await p.click("#cdDirChip");
    await p.waitForSelector("#cdDirAdd");
    assert.equal((await p.textContent("#cdDirAdd")).trim(), "+Add another folder…");
    await p.click("#cdDirAdd");
    await p.waitForSelector(".cd-sure-title");
    assert.equal((await p.textContent(".cd-sure-title")).trim(), "Trust this folder?");
    assert.match(await p.textContent(".cd-sure-text"), /\/Users\/ana\/work\/shared-lib/);
    await p.click(".cd-sure-yes");
    await p.waitForFunction(() => /\+1/.test(document.querySelector("#cdDirChip").textContent));
    assert.equal(await p.evaluate(() => window.__trusted), SHARED);
    assert.match(await p.textContent("#cdDirChip"), /shop-front \+1/);
    if (process.env.RD_SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.click("#cdDirChip"); await p.waitForSelector("#cdDirAdd"); await p.screenshot({ path: SHOTS + "add-dir-1209.png" }); await p.click("#cdDirChip"); }
    await p.fill("#cdIn", "check the lib"); await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn"));
    assert.ok((await lastTurnDirs(p)).includes(SHARED), "the turn carries the added folder");
    await p.waitForFunction(() => !!document.querySelector("#cdIn") && !document.querySelector("#cdStop") && document.body.textContent.includes("Done here."));
    await p.click("#cdDirChip"); // (the added folders and their ✕ are in the chip's menu since the side panel went, 2026-12-11)
    await p.click('[data-rmdir="' + SHARED + '"]');
    await p.waitForFunction((s) => !document.querySelector('[data-rmdir="' + s + '"]'), SHARED);
    assert.doesNotMatch(await p.textContent("#cdDirChip"), /\+1/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RD21 in the browser: /add-dir with a folder not yet trusted asks first; Cancel adds nothing", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await openChat(p);
    await p.fill("#cdIn", "/add-dir /Users/ana/other"); await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-sure-title");
    assert.equal((await p.textContent(".cd-sure-title")).trim(), "Trust this folder?");
    await p.click(".cd-sure-no");
    await p.waitForFunction(() => document.body.textContent.includes("Not added: /Users/ana/other was not trusted."));
    assert.equal(await p.$('[data-rmdir="/Users/ana/other"]'), null);
    await p.fill("#cdIn", "/add-dir /Users/ana/other"); await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-sure-yes");
    await p.click(".cd-sure-yes");
    await p.waitForFunction(() => /\+1/.test((document.querySelector("#cdDirChip") || {}).textContent || ""));
    await p.click("#cdDirChip");
    await p.waitForSelector('[data-rmdir="/Users/ana/other"]');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("RD22 in the browser: the Tools page shows Connector files with Ask, Always allow and Never", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
    await p.waitForFunction(() => document.body.textContent.includes("Connector files"));
    await openAllFolds(p); // (the page's groups fold since 2026-12-17)
    await p.waitForSelector('.cd-tl-row[data-tool="connector-files"] input:checked');
    const got = await p.evaluate(() => { const r = document.querySelector('.cd-tl-row[data-tool="connector-files"]'); r.scrollIntoView({ block: "center" }); return { text: r.textContent, opts: [...r.querySelectorAll("input[type=radio]")].map((o) => o.getAttribute("aria-label")) }; });
    assert.match(got.text, /List and read a connector's files/);
    assert.ok(["Ask", "Always allow", "Never"].every((w) => got.opts.some((o) => o.startsWith(w))), JSON.stringify(got.opts));
    if (process.env.RD_SHOTS) await p.screenshot({ path: SHOTS + "tools-connector-files-1209.png" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
