// PAGES, ROUND 3 (2026-11-30): the parity check against Claude Code's ArtifactComments and ArtifactData tool definitions.
// - page_comments reply/resolve only on threads sent to Coder ("Replies land only on threads a writer has activated for
//   Claude ... an un-activated thread returns guidance, not an error"; "Resolve, like reply, works only on threads activated").
// - a second Coder reply after the same send is refused unless acknowledge_duplicate ("refused as a likely duplicate").
// - a resolved thread stays resolved ("A thread already marked resolved stays resolved").
// - page_data str_replace ("str_replace changes text inside one string field in place ... must occur exactly once ... or
//   pass replace_all: true") and removing a field with {"__delete__": true} in an update ("set rejects that value").
// - the Pages list sends sharedWith, so the B1 card's "Shared" label works.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { artifactNow, artifactPages } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson } from "../src/coder-artifact-share.mjs";
import { commentChange } from "../src/coder-artifact-comments.mjs";
import { commentsNow } from "../src/coder-artifact-live.mjs";
import { dbChange } from "../src/gloopy-pages.mjs";
import { ARTIFACT_COMMENTS_TOOL } from "../container/coder-artifact-comments.mjs";
import { ARTIFACT_DATA_TOOL, DATA_ACTIONS, DATA_WRITES, dataInputProblem, artifactDataCall } from "../container/coder-artifact-data.mjs";
import { screensDir } from "./shots.mjs";

const KEY = "k".repeat(40);
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { m.set(k, v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const envOf = (bucket) => ({ CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" });
async function fixture(caps) {
  const bucket = fakeBucket(), env = envOf(bucket);
  for (const u of [{ id: "u1", email: "ana@test.dev" }, { id: "u2", email: "bo@test.dev" }]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); }
  const r = await artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><title>Plan</title><h1>Plan</h1>", title: "Plan", ...(caps ? { capabilities: caps } : {}) }, { chat: "chat-one" });
  assert.equal(r.ok, true, JSON.stringify(r));
  return { bucket, env, id: r.id };
}
const threadsKey = (id) => "coder/u1/artifacts/comments/" + id + ".json";
async function markSent(fx, tid, at) { const v = JSON.parse(await (await fx.bucket.get(threadsKey(fx.id))).text()); v.threads.forEach((t) => { if (t.id === tid) t.sent = at; }); await fx.bucket.put(threadsKey(fx.id), JSON.stringify(v)); }

test("R3-1 Coder replies and resolves only in a thread sent to Coder; any other thread gets guidance and nothing is posted", async () => {
  const fx = await fixture();
  const t = (await commentChange(fx.bucket, "u1", fx.id, { uid: "u2", name: "bo" }, { op: "add", text: "Add Friday" }, { title: "Plan" })).thread;
  const rep = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: t.id, text: "Done" }, { chat: "chat-one" });
  assert.equal(rep.ok, true, "guidance, not an error");
  assert.match(rep.text, /NOT sent to Coder.*Nothing was posted.*Send to Coder/);
  const res = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "resolve", id: fx.id, thread: t.id }, { chat: "chat-one" });
  assert.match(res.text, /NOT sent to Coder/);
  const lst = JSON.parse((await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "list", id: fx.id })).text);
  assert.equal(lst[0].replies.length, 0);
  assert.equal(lst[0].resolved, false);
  assert.equal(lst[0].sentToCoder, false, "the list says which threads were sent");
});

test("R3-2 after Send to Coder: one reply lands; a second is refused as a likely duplicate unless acknowledge_duplicate; a new send allows one more", async () => {
  const fx = await fixture();
  const t = (await commentChange(fx.bucket, "u1", fx.id, { uid: "u2", name: "bo" }, { op: "add", text: "Add Friday" }, { title: "Plan" })).thread;
  await markSent(fx, t.id, Date.now() - 1000);
  assert.equal(JSON.parse((await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "list", id: fx.id })).text)[0].sentToCoder, true);
  const a = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: t.id, text: "Added Friday" }, { chat: "chat-one" });
  assert.match(a.text, /^Replied in thread/);
  const b = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: t.id, text: "Added Friday" }, { chat: "chat-one" });
  assert.match(b.error, /likely duplicate.*acknowledge_duplicate/);
  const c = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: t.id, text: "Also moved it up", acknowledge_duplicate: true }, { chat: "chat-one" });
  assert.match(c.text, /^Replied in thread/);
  await markSent(fx, t.id, Date.now() + 1000);
  const d = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "reply", id: fx.id, thread: t.id, text: "Next one" }, { chat: "chat-one" });
  assert.match(d.text, /^Replied in thread/);
  // Resolve, then resolve again: stays resolved, says so.
  assert.match((await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "resolve", id: fx.id, thread: t.id })).text, /^Resolved/);
  assert.match((await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "resolve", id: fx.id, thread: t.id })).text, /already resolved; it stays resolved/);
});

test("R3-3 page_comments takes acknowledge_duplicate and passes it to the server; its instructions say reply/resolve need Send to Coder", async () => {
  const p = ARTIFACT_COMMENTS_TOOL.function.parameters.properties;
  assert.equal(p.acknowledge_duplicate.type, "boolean");
  assert.match(ARTIFACT_COMMENTS_TOOL.function.description, /only on threads sent to Coder/);
  assert.doesNotMatch(ARTIFACT_COMMENTS_TOOL.function.description, /Claude|Anthropic/);
  const { artifactCommentsCall } = await import("../container/coder-artifact-comments.mjs");
  let got = null;
  await artifactCommentsCall({ id: "x", args: { action: "reply", url: "pabcdefghij", thread: "cabcdefgh", text: "hi", acknowledge_duplicate: true } }, { emit() {}, reply() {}, deps: { envApi: async (b) => { got = b; return { ok: true, text: "ok" }; } } });
  assert.equal(got.acknowledge_duplicate, true);
});

test("R3-4 page_data str_replace: exactly once, or replace_all; nothing written otherwise; asks like a write", async () => {
  assert.ok(DATA_ACTIONS.includes("str_replace") && DATA_WRITES.includes("str_replace"));
  assert.deepEqual(ARTIFACT_DATA_TOOL.function.parameters.properties.action.enum, [...DATA_ACTIONS]);
  assert.match(dataInputProblem({ action: "str_replace", url: "pabcdefghij", collection: "rows", doc_id: "a", field: "html" }), /old_str/);
  assert.equal(dataInputProblem({ action: "str_replace", url: "pabcdefghij", collection: "rows", doc_id: "a", field: "html", old_str: "x", new_str: "" }), "");
  const fx = await fixture({ db: {} });
  await dbChange(fx.bucket, "u1", fx.id, { op: "set", collection: "notes", doc: "a", data: { html: "one two two", n: 1 } });
  assert.match((await dbChange(fx.bucket, "u1", fx.id, { op: "str_replace", collection: "notes", doc: "a", field: "html", old_str: "two", new_str: "2" })).error, /2 times.*replace_all/);
  assert.match((await dbChange(fx.bucket, "u1", fx.id, { op: "str_replace", collection: "notes", doc: "a", field: "html", old_str: "zzz", new_str: "2" })).error, /not in the field/);
  assert.match((await dbChange(fx.bucket, "u1", fx.id, { op: "str_replace", collection: "notes", doc: "a", field: "n", old_str: "1", new_str: "2" })).error, /not a string field/);
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "get", collection: "notes", doc: "a" })).doc.html, "one two two", "nothing was written");
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "str_replace", collection: "notes", doc: "a", field: "html", old_str: "one", new_str: "$& 1" })).ok, true);
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "str_replace", collection: "notes", doc: "a", field: "html", old_str: "two", new_str: "2", replace_all: true })).ok, true);
  assert.deepEqual((await dbChange(fx.bucket, "u1", fx.id, { op: "get", collection: "notes", doc: "a" })).doc, { html: "$& 1 2 2", n: 1 });
  // Through Coder's tool: the card asks first, then the server edits.
  const asked = [];
  const envApi = async (b) => artifactNow(fx.env, fx.bucket, "u1", {}, b, { chat: "chat-one" });
  await artifactDataCall({ id: "c1", args: { action: "str_replace", url: fx.id, collection: "notes", doc_id: "a", field: "html", old_str: "$& 1", new_str: "uno", if_version: 3 } }, { emit() {}, reply() {}, deps: { envApi }, scrub: (s) => s, askOwner: async (cd) => { asked.push(cd.what); return { ok: true }; }, answerOutcome: () => "go" });
  assert.match(asked[0], /^Update notes\/a/);
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "get", collection: "notes", doc: "a" })).doc.html, "uno 2 2");
});

test("R3-5 page_data update removes a field given as {__delete__: true}; set rejects that value", async () => {
  const fx = await fixture({ db: {} });
  await dbChange(fx.bucket, "u1", fx.id, { op: "set", collection: "rows", doc: "a", data: { x: 1, y: 2 } });
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "update", collection: "rows", doc: "a", data: { y: { __delete__: true }, z: 3 } })).ok, true);
  assert.deepEqual((await dbChange(fx.bucket, "u1", fx.id, { op: "get", collection: "rows", doc: "a" })).doc, { x: 1, z: 3 });
  assert.match((await dbChange(fx.bucket, "u1", fx.id, { op: "set", collection: "rows", doc: "a", data: { x: { __delete__: true } } })).error, /set does not take/);
  assert.match(ARTIFACT_DATA_TOOL.function.description, /__delete__/);
});

test("R3-6 the Pages list sends sharedWith (name and role) for a page shared with people, so the card says Shared", async () => {
  const fx = await fixture();
  const before = await (await artifactPages(new Request("https://gofarther.dev/api/coder/artifacts"), fx.env, fx.bucket, "u1")).json();
  assert.equal(before.pages[0].sharedWith, undefined);
  assert.equal((await setPerson(fx.env, fx.bucket, "u1", fx.id, "bo@test.dev", "commenter")).ok, true);
  const after = await (await artifactPages(new Request("https://gofarther.dev/api/coder/artifacts"), fx.env, fx.bucket, "u1")).json();
  assert.deepEqual(after.pages[0].sharedWith.map((p) => p.role), ["commenter"]);
  assert.ok(after.pages[0].sharedWith[0].name);
  assert.equal(JSON.stringify(after.pages[0].sharedWith).includes("@"), false, "no email addresses in the list");
});

// ── Round 3, part 2: from the artifacts docs page and the saved sheet (row "Auto replies: 60 per artifact per hour"). ──
test("R3-8 page_comments watch with no url lists this chat's watches (own and shared pages), and nothing else's", async () => {
  const fx = await fixture();
  const { watchPage } = await import("../src/coder-artifact-share.mjs");
  const none = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "watch" }, { chat: "chat-two" });
  assert.equal(none.text, "This chat watches no pages.");
  const all = await commentsNow(fx.env, fx.bucket, "u1", {}, { op: "watch" }, { chat: "chat-one" });
  assert.match(all.text, /^This chat watches 1 page\./);
  assert.match(all.text, /“Plan” \(url https:\/\/gofarther\.dev\/page\/\w{22}\), watched since /);
  // A page shared with u2, watched from u2's chat.
  await setPerson(fx.env, fx.bucket, "u1", fx.id, "bo@test.dev", "viewer");
  await watchPage(fx.bucket, "u1", fx.id, "u2", "bo-chat");
  assert.match((await commentsNow(fx.env, fx.bucket, "u2", {}, { op: "watch" }, { chat: "bo-chat" })).text, /“Plan”.*shared with you/);
  const { commentsInputProblem, ARTIFACT_COMMENTS_TOOL: T } = await import("../container/coder-artifact-comments.mjs");
  assert.equal(commentsInputProblem({ action: "watch" }), "");
  assert.match(commentsInputProblem({ action: "list" }), /url/);
  assert.deepEqual(T.function.parameters.required, ["action"]);
});

test("R3-9 page_data list and query page with limit (default 100) and next_cursor; orderBy is one page with no cursor", async () => {
  const fx = await fixture({ db: {} });
  const writes = Array.from({ length: 120 }, (_, i) => ({ op: "set", collection: "rows", doc: "d" + String(i).padStart(3, "0"), data: { n: i } }));
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "batch", writes: writes.slice(0, 100) })).ok, true);
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "batch", writes: writes.slice(100) })).ok, true);
  assert.equal((await dbChange(fx.bucket, "u1", fx.id, { op: "list", collection: "rows" })).docs.length, 120, "the page's own list keeps every document");
  const q1 = await dbChange(fx.bucket, "u1", fx.id, { op: "query", collection: "rows", query: {} });
  assert.equal(q1.docs.length, 100);
  assert.equal(q1.next_cursor, "d099");
  const q2 = await dbChange(fx.bucket, "u1", fx.id, { op: "query", collection: "rows", query: { cursor: q1.next_cursor } });
  assert.deepEqual([q2.docs.length, q2.docs[0].id, q2.next_cursor], [20, "d100", undefined]);
  const l1 = await dbChange(fx.bucket, "u1", fx.id, { op: "list", collection: "rows", query: { limit: 50, cursor: "d059" } });
  assert.deepEqual([l1.docs[0].id, l1.docs.length, l1.next_cursor], ["d060", 50, "d109"]);
  const o = await dbChange(fx.bucket, "u1", fx.id, { op: "query", collection: "rows", query: { orderBy: { field: "n", dir: "desc" }, limit: 5 } });
  assert.deepEqual([o.docs.map((d) => d.data.n), o.next_cursor], [[119, 118, 117, 116, 115], undefined]);
  assert.match((await dbChange(fx.bucket, "u1", fx.id, { op: "query", collection: "rows", query: { cursor: 5 } })).error, /cursor/);
  // Through the server's tool answer: next_cursor is in the text Coder reads.
  const r = await artifactNow(fx.env, fx.bucket, "u1", {}, { op: "db", id: fx.id, dbOp: "list", collection: "rows", query: { limit: 10 } }, { chat: "chat-one" });
  assert.equal(JSON.parse(r.text).next_cursor, "d009");
  assert.match(ARTIFACT_DATA_TOOL.function.description, /next_cursor/);
});

test("R3-10 the 60-an-hour cap is per page, and hitting it leaves one 'Comments are waiting on Page' notice (no wake)", async () => {
  const fx = await fixture();
  const r2 = await artifactNow(fx.env, fx.bucket, "u1", {}, { html: "<!doctype html><title>Other</title>", title: "Other" }, { chat: "chat-one" });
  const { takeAuto, AUTO_MAX, WAITING } = await import("../src/coder-artifact-comments.mjs");
  const { takeNotices } = await import("../src/coder-artifact-share.mjs");
  await takeNotices(fx.bucket, "u1", "chat-one");
  const now = Date.now();
  for (let i = 0; i < AUTO_MAX; i++) assert.equal(await takeAuto(fx.bucket, "u1", now, fx.id, "Plan"), true);
  assert.equal(await takeAuto(fx.bucket, "u1", now, fx.id, "Plan"), false);
  assert.equal(await takeAuto(fx.bucket, "u1", now + 1, fx.id, "Plan"), false);
  assert.equal(await takeAuto(fx.bucket, "u1", now, r2.id, "Other"), true, "another page has its own hour");
  const n = await takeNotices(fx.bucket, "u1", "chat-one");
  assert.equal(n.split(WAITING).length - 1, 1, "said once");
  assert.match(n, /Comments are waiting on Page: “Plan”/);
  assert.equal([...fx.bucket.m.keys()].some((k) => k.includes("page-wakes")), false, "no wake was queued");
  assert.equal(await takeAuto(fx.bucket, "u1", now + 3600e3 + 1, fx.id, "Plan"), true, "picks up again as the hour ages out");
});

// ── The card in the browser: the server's real list (sharedWith) makes it say Shared. ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
test("R3-7 browser: a page shared with someone (not public) shows Shared on its card, from the server's own list", { skip: !chromium && "playwright not installed" }, async () => {
  const fx = await fixture();
  await artifactNow(fx.env, fx.bucket, "u1", {}, { html: "<!doctype html><title>Notes</title><h1>Notes</h1>", title: "Notes" }, { chat: "chat-one" });
  await setPerson(fx.env, fx.bucket, "u1", fx.id, "bo@test.dev", "editor");
  const list = await (await artifactPages(new Request("https://gofarther.dev/api/coder/artifacts"), fx.env, fx.bucket, "u1")).json();
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 700 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await ctx.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url());
      const j = (o) => route.fulfill({ contentType: "application/json", body: JSON.stringify(o) });
      if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin:0;font-family:Georgia,serif;padding:60px'><h1 style='font-size:60px'>Page</h1></body>" });
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname === "/api/coder/pages") return j({ ...list, pages: list.pages.map((p) => ({ ...p, link: String(p.link || "").replace("https://gofarther.dev", "https://gofarther.test") })) });
      if (u.pathname === "/api/coder/github") return j({ connected: true, login: "ana" });
      if (u.pathname.startsWith("/api/")) return j({});
      const file = path.join(PUB, ["/", "/pages"].includes(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/pages", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-pages-box .cd-pgc-grid .cd-pgc", { timeout: 15000 });
    const metas = await page.$$eval(".cd-pages-box .cd-pgc", (l) => l.map((c) => c.querySelector(".cd-pgc-name").textContent + " | " + c.querySelector(".cd-pgc-meta").textContent));
    assert.ok(metas.some((m) => /^Plan \| Page · Shared · /.test(m)), metas.join("\n"));
    assert.ok(metas.some((m) => /^Notes \| Page · Private · /.test(m)), metas.join("\n"));
    await page.waitForTimeout(600);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, "pages-round3-1130-shared.png") });
  } finally { await browser.close(); }
});
