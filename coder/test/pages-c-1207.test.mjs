// Pages, group C (2026-12-07, owner-approved from the Pages tool review): marker files beside page data saved to files (5),
// big uploads sent compressed (9), uploads up to 32 MiB (24), the Settings row "Pages can change things in your connected
// apps" (18), database rules with the self level and a republish that would drop them refused (27), a read stating the
// capabilities and rules (28), and each saved entry's time (31).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { createRequire } from "node:module";
import { artifactNow, mcpToolsProblem } from "../src/coder-artifacts.mjs";
import { dbConfigProblem, dbAllows, levelFor, rulesDropProblem, dbRuleGate } from "../src/coder-artifact-db.mjs";
import { dbChange, serveArtifactDb, dbPass } from "../src/gloopy-pages.mjs";
import { dbViewerOp, ASSET_MAX } from "../src/coder-artifact-live.mjs";
import { FILES_LIMITS } from "../src/coder-artifact-files.mjs";
import { artifactDataCall, markerPath } from "../container/coder-artifact-data.mjs";
import { packBody, PACK_MIN, envCaller } from "../container/coder-servercall.mjs";
import { bodyText } from "../src/coder-envapi.mjs";
import { prefsOf, prefsChange } from "../src/coder-routes.mjs";
import { listKey } from "../src/coder-mcp.mjs";

const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix } = {}) { return { objects: [...m.keys()].filter((k) => !prefix || k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const env = (b) => ({ CODER_ON: "on", CODER_BUCKET: b, CODER_TOKEN_KEY: "k".repeat(40), APP_ORIGIN: "https://gofarther.dev" });
const html = "<!doctype html><html><head><title>Votes</title></head><body>votes</body></html>";
const VOTES = [{ path: "votes", read: "view", write: "owner" }, { path: "votes/{self}", read: "view", write: "interact" }];
const SIGNOFFS = [{ path: "signoffs", read: "view", write: "self" }, { path: "signoffs/{self}", read: "view", write: "interact" }];
async function publishWith(b, rules) {
  const r = await artifactNow(env(b), b, "u1", {}, { html, title: "Votes", capabilities: { db: rules ? { rules } : {}, user: {} } }, { chat: "c" });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.id;
}

test("PC1 (27) db rules are checked as Claude Code's: levels, {self} only last with a prefix rule setting both, self only on that prefix", () => {
  assert.equal(dbConfigProblem({}), "");
  assert.equal(dbConfigProblem({ rules: VOTES }), "");
  assert.equal(dbConfigProblem({ rules: SIGNOFFS }), "");
  assert.match(dbConfigProblem({ rules: [{ path: "votes", read: "boss" }] }), /one of view, interact, admin, owner, self/);
  assert.match(dbConfigProblem({ rules: [{ path: "votes/{self}", read: "view", write: "interact" }] }), /needs a rule for votes that sets both/);
  assert.match(dbConfigProblem({ rules: [{ path: "votes", write: "self" }] }), /only on a rule that has a votes\/\{self\} rule/);
  assert.match(dbConfigProblem({ rules: [{ path: "votes", read: "view", write: "owner" }, { path: "votes/{self}", write: "interact" }] }), /must set both/);
  assert.match(dbConfigProblem({ rules: [{ path: "{self}/x", read: "view" }] }), /collection path/);
  assert.match(dbConfigProblem({ other: 1 }), /takes \{\} or \{ rules/);
});

test("PC2 (27) who may write: each writes their own vote, the owner tidies; with self nobody else, not even the owner", () => {
  assert.equal(dbAllows(VOTES, { collection: "votes", doc: "u2", kind: "write", level: "interact", me: "u2" }), true);
  assert.equal(dbAllows(VOTES, { collection: "votes", doc: "u3", kind: "write", level: "interact", me: "u2" }), false);
  assert.equal(dbAllows(VOTES, { collection: "votes", doc: "u3", kind: "write", level: "owner", me: "u1" }), true);
  assert.equal(dbAllows(SIGNOFFS, { collection: "signoffs", doc: "u2", kind: "write", level: "owner", me: "u1" }), false);
  assert.equal(dbAllows(SIGNOFFS, { collection: "signoffs", doc: "u2", kind: "write", level: "interact", me: "u2" }), true);
  assert.equal(levelFor([], "notes", "a", "write", ""), "owner", "2026-12-07: with no rules only the owner writes");
  assert.equal(levelFor([], "notes", "a", "read", ""), "view");
  assert.equal(dbRuleGate([{ path: "secret", read: "admin", write: "admin" }, { path: "secret/{self}", read: "view", write: "interact" }], { op: "get", collection: "secret", doc: "x" }, "interact", "u2").empty, true);
});

test("PC3 (27) Coder's own database calls follow the rules: as owner a self row is refused, quoting the rules; as_level interact can't write another's vote", async () => {
  const b = memBucket();
  const id = await publishWith(b, [...VOTES, ...SIGNOFFS]);
  const own = await artifactNow(env(b), b, "u1", {}, { op: "db", id, dbOp: "set", collection: "signoffs", doc: "u2", data: { ok: true } }, { chat: "c" });
  assert.match(own.error, /not found \(the page's database rules let owner not write signoffs\/u2: .*signoffs: read view, write self/);
  const vote = await artifactNow(env(b), b, "u1", {}, { op: "db", id, dbOp: "set", collection: "votes", doc: "u2", data: { v: 1 } }, { chat: "c" });
  assert.equal(vote.ok, true, JSON.stringify(vote));
  const low = await artifactNow(env(b), b, "u1", {}, { op: "db", id, dbOp: "update", asLevel: "interact", collection: "votes", doc: "u2", data: { v: 2 }, if_version: 1 }, { chat: "c" });
  assert.match(low.error, /not found/);
});

test("PC4 (27) a republish that sends capabilities without the stored rules is refused, quoting them; leaving capabilities out keeps them", async () => {
  const b = memBucket();
  const id = await publishWith(b, VOTES);
  const drop = await artifactNow(env(b), b, "u1", {}, { id, html, title: "Votes", capabilities: { db: {} } }, { chat: "c" });
  assert.match(drop.error, /would drop the page's database rules \(votes: read view, write owner; votes\/\{self\}: read view, write interact\)\. Nothing was published/);
  assert.equal(rulesDropProblem({ db: { rules: VOTES } }, undefined), "");
  const keep = await artifactNow(env(b), b, "u1", {}, { id, html, title: "Votes" }, { chat: "c" });
  assert.equal(keep.ok, true, JSON.stringify(keep));
});

test("PC5 (28) a read and a get state the capabilities and database rules the page holds", async () => {
  const b = memBucket();
  const id = await publishWith(b, VOTES);
  for (const op of ["read", "get"]) {
    const r = await artifactNow(env(b), b, "u1", {}, { op, id }, { chat: "c" });
    assert.deepEqual(r.capabilities, { db: { rules: VOTES }, user: {} });
    assert.match(r.dbRules, /votes: read view, write owner/);
  }
  const res = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.match(res, /Capabilities held for the page: /);
  assert.ok((res.match(/capsLine\(r\)/g) || []).length >= 3);
});

test("PC6 (27) the page's own signed address acts at view; a signed-in viewer through the wrapper writes only their own vote", async () => {
  const b = memBucket(), e = env(b);
  const id = await publishWith(b, VOTES);
  const k = await dbPass(e, "u1", id);
  const put = (doc) => serveArtifactDb(new Request("https://gofarther.dev/x", { method: "PUT", body: JSON.stringify({ v: 1 }) }), e, b, "u1", id, new URL("https://gofarther.dev/x?k=" + k + "&collection=votes&doc=" + doc));
  const r1 = await put("u9");
  assert.equal(r1.status, 400);
  assert.match((await r1.json()).error, /not found/);
  const caps = { db: { rules: VOTES }, user: {} };
  const a = (uid, role) => ({ f: { uid: "u1", page: { id } }, user: { id: uid }, role, caps });
  assert.equal((await dbViewerOp(b, a("u2", "viewer"), "set", { collection: "votes", doc: "u2", data: { v: 1 } })).status, 200);
  assert.equal((await dbViewerOp(b, a("u2", "viewer"), "set", { collection: "votes", doc: "u3", data: { v: 1 } })).status, 404);
  assert.equal((await dbViewerOp(b, a("u1", "owner"), "delete", { collection: "votes", doc: "u2" })).status, 200);
  const page = readFileSync(new URL("../src/gloopy-pages.mjs", import.meta.url), "utf8");
  assert.match(page, /RW=" \+ \(viaWrapper \? "1" : "0"\)/);
  assert.match(page, /const viaWrapper = true;/);
  assert.match(readFileSync(new URL("../src/coder-artifact-caps.mjs", import.meta.url), "utf8"), /C\._ready=hello;/);
});

test("PC7 (31) every saved entry records when it was written: get, list and the write itself give updated_at", async () => {
  const b = memBucket();
  const before = Date.now();
  const w = await dbChange(b, "u1", "pabcdefghij", { op: "set", collection: "log", doc: "d1", data: { dose: 5 } });
  assert.ok(Date.parse(w.updated_at) >= before - 1000, JSON.stringify(w));
  const g = await dbChange(b, "u1", "pabcdefghij", { op: "get", collection: "log", doc: "d1" });
  assert.equal(g.updated_at, w.updated_at);
  const l = await dbChange(b, "u1", "pabcdefghij", { op: "list", collection: "log" });
  assert.equal(l.docs[0].updated_at, w.updated_at);
  await dbChange(b, "u1", "pabcdefghij", { op: "delete", collection: "log", doc: "d1" });
  assert.equal((await dbChange(b, "u1", "pabcdefghij", { op: "get", collection: "log", doc: "d1" })).updated_at, undefined);
  assert.match(readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8"), /saves the time of the entry itself/);
});

test("PC8 (5) rows saved to files get a hidden marker; a file already there without one is left alone and reported", async () => {
  const files = new Map([["out/votes/a.json", "mine\n"], ["out/votes/b.json", "old\n"], ["out/votes/.b.json.page-data", "{}"]]);
  const h = {
    emit: () => {}, reply: () => {}, deps: { envApi: async () => ({ ok: true, docs: [{ id: "a", data: { v: 1 }, version: 1 }, { id: "b", data: { v: 2 }, version: 3 }, { id: "c", data: { v: 3 }, version: 1 }] }) },
    readFile: async (_d, p) => (files.has(p) ? { name: p, data: Buffer.from(files.get(p)).toString("base64") } : { error: "no such file" }),
    writeFile: async (p, c) => { files.set(p, c); return {}; },
  };
  let out = "";
  h.reply = (t) => { out = t; };
  await artifactDataCall({ id: "x", args: { action: "list", url: "pabcdefghij", collection: "votes", out_dir: "out" } }, h);
  assert.equal(files.get("out/votes/a.json"), "mine\n");
  assert.match(out, /Left alone \(1\)[^]*out\/votes\/a\.json/);
  assert.match(files.get("out/votes/b.json"), /"v": 2/);
  assert.ok(files.has("out/votes/.c.json.page-data") && files.has("out/votes/c.json"));
  assert.equal(JSON.parse(files.get("out/votes/.c.json.page-data")).page, "pabcdefghij");
  assert.equal(markerPath("a/b/x.json"), "a/b/.x.json.page-data");
});

test("PC9 (9) big uploads go gzipped and the server unpacks them; small ones go as they are", async () => {
  assert.equal((await packBody("{}")).headers["x-coder-body"], undefined);
  const big = JSON.stringify({ action: "artifact", html: "x".repeat(PACK_MIN + 10) });
  const p = await packBody(big);
  assert.equal(p.headers["x-coder-body"], "gzip");
  assert.ok(p.body.length < big.length / 10);
  assert.equal(gunzipSync(Buffer.from(p.body)).toString(), big);
  assert.equal(await bodyText(new Request("https://x/", { method: "POST", headers: p.headers, body: p.body })), big);
  assert.equal(await bodyText(new Request("https://x/", { method: "POST", body: "{\"a\":1}" })), "{\"a\":1}");
  let sent = null;
  await envCaller({ url: "https://x/api/coder/model", headers: {} }, async (_u, o) => { sent = o; return { json: async () => ({ ok: true, text: "ok" }) }; })({ action: "guide_share", text: "y".repeat(PACK_MIN) });
  assert.equal(sent.headers["x-coder-body"], "gzip");
  // (A page goes as its own bytes in the gzip since 2026-12-22, PG14: gap-pages-sched-1222 GA5.)
  await envCaller({ url: "https://x/api/coder/model", headers: {} }, async (_u, o) => { sent = o; return { json: async () => ({ ok: true, text: "ok" }) }; })({ action: "artifact", html: "y".repeat(PACK_MIN) });
  assert.equal(sent.headers["x-coder-body"], "frame");
  assert.ok(gunzipSync(Buffer.from(sent.body)).toString().endsWith("y".repeat(PACK_MIN)));
});

test("PC10 (24) uploads up to 32 MiB, for Coder and for people", () => {
  assert.equal(FILES_LIMITS.assetBytes, 32 * 1024 * 1024);
  assert.equal(ASSET_MAX, 32 * 1024 * 1024);
  assert.match(readFileSync(new URL("../container/coder-artifact-edits.mjs", import.meta.url), "utf8"), /max: 32 \* 1024 \* 1024/);
  assert.match(readFileSync(new URL("../src/coder-artifact-files.mjs", import.meta.url), "utf8"), /an asset is at most 32 MiB/);
});

test("PC11 (18) the setting: only marked pages by default; Any page lets a page publish and call a tool that changes things", async () => {
  assert.equal(prefsOf({}).pagesWriteApps, "marked");
  assert.equal(prefsChange({}, { pagesWriteApps: "any" }).prefs.pagesWriteApps, "any");
  assert.match(prefsChange({}, { pagesWriteApps: "all" }).error, /marked, any/);
  const b = memBucket();
  await b.put(listKey("u1"), JSON.stringify([{ id: "c1", name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", tools: [{ name: "read_wiki_structure", readOnly: false }] }]));
  const caps = { mcp: { servers: [{ server: "DeepWiki", tools: ["read_wiki_structure"] }] } };
  assert.ok((await mcpToolsProblem(b, "u1", caps)).error);
  await b.put("coder/u1/settings.json", JSON.stringify({ pagesWriteApps: "any" }));
  assert.deepEqual(await mcpToolsProblem(b, "u1", caps), { warnings: [] });
  assert.match(readFileSync(new URL("../src/coder-artifact-live.mjs", import.meta.url), "utf8"), /pagesWriteApps === "any"/);
});

// ── The Settings row, in the browser ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const ORIGIN = "https://gofarther.test";

test("PC12 browser: Settings' row Pages can change things in your connected apps, Only marked pages by default, saves Any page", skip, async () => {
  const at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const events = [{ type: "user", text: "hi", at }, { type: "text", text: "Hello.", at }];
  const settings = { prefs: { pagesWriteApps: "marked" } };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, deviceScaleFactor: 2, serviceWorkers: "block" });
    const page = await ctx.newPage();
    const errors = [], posts = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        const body = route.request().postData() || "", p = u.pathname;
        if (m !== "GET") posts.push(m + " " + p + " " + body);
        let data = {};
        if (p === "/api/coder/github") data = { connected: true, login: "ana" };
        else if (p === "/api/coder/projects") data = { projects: [project] };
        else if (p === "/api/coder/projects/c1") data = { project, events, queue: [] };
        else if (p === "/api/coder/settings") data = m === "POST" ? { prefs: { ...settings.prefs, ...((JSON.parse(body || "{}").prefs) || {}) } } : settings;
        else if (p === "/api/coder/projects/c1/state") data = { running: false, events: [], next: events.length, project, queue: [] };
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
      }
      const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdIn");
    await page.fill("#cdIn", "/config");
    await page.keyboard.press("Enter");
    const sel = page.locator("#cdSetPagesWrite");
    await sel.waitFor();
    assert.equal(await sel.inputValue(), "marked");
    assert.deepEqual(await sel.locator("option").allTextContents(), ["Only marked pages (default)", "Any page"]);
    const row = page.locator("label.cd-set-row", { has: sel });
    await row.scrollIntoViewIfNeeded();
    if (process.env.PAGES_C_SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, "pages-c-1207-settings.png") }); }
    await sel.selectOption("any");
    await page.waitForFunction(() => /Saved/.test((document.querySelector(".cd-settings") || {}).textContent || ""));
    assert.ok(posts.some((p) => p.startsWith("POST /api/coder/settings") && p.includes('"pagesWriteApps":"any"')), posts.join("\n"));
    if (process.env.PAGES_C_SHOTS) await page.screenshot({ path: path.join(SHOTS, "pages-c-1207-settings-any.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
