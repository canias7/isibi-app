// PAGES, 2026-12-02: the last documented gaps against Claude Code's artifacts (docs/claude-code-vs-coder.xlsx, tab Artifacts).
// - each viewer's private rows under data/users/ (ArtifactData: "each viewer's subtree under it is private to that viewer, and
//   the segment `me` there ... resolves to the current user's own id when the published version declares the `user`
//   capability alongside `db`"), through the signed-in wrapper only; page_data's out_dir.
// - the database's errors: an update to a missing document, no database ("whether republishing helps"), the size limit and
//   what frees space, an ordered query that fills its page ("read the collection page by page and sort the results").
// - .docx asset uploads; an empty list of edits; the one-step update refused under an Edit/Write hook; a network share.
// - a typed prompt's new private page goes out without a card; a public page asks before changing it (each change: pages-1202c).
// - the publisher's name, or "Content is user-generated and unverified." for a signed-out viewer.
// - the sticky-header band rule; the views' links note; the page opening on its first publish; Ctrl+] reopening the latest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow, pageLinkInfo } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson } from "../src/coder-artifact-share.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";
import { dbChange, serveArtifactDb, withCapabilities } from "../src/gloopy-pages.mjs";
import { resolveCollection, collectionOk, orderedPageNote, seenBy } from "../src/coder-artifact-db.mjs";
import { typeOf, uploadAsset } from "../src/coder-artifact-files.mjs";
import { artifactDataCall, ARTIFACT_DATA_TOOL } from "../container/coder-artifact-data.mjs";
import { groupAProblem } from "../container/coder-artifact-edits.mjs";
import { PAGE_SKILLS } from "../container/coder-page-skills.mjs";
const R = await import("../container/coder-resources.mjs");

const KEY = "k".repeat(40);
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ANA = { id: "u1", email: "ana@test.dev" }, BO = { id: "u2", email: "bo@test.dev" };
async function fixture(caps = { db: {}, user: {} }) {
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" };
  for (const u of [ANA, BO]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); }
  const r = await artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><title>Deck</title><h1>Deck</h1>", title: "Deck", ...(caps ? { capabilities: caps } : {}) }, { chat: "chat-one" });
  assert.ok(r.ok, JSON.stringify(r));
  await setPerson(env, bucket, "u1", r.id, "bo", "viewer");
  return { bucket, env, id: r.id, link: String(r.pageLink).split("/page/")[1] };
}
async function cap(fx, user, op, args) {
  const url = new URL("https://gofarther.dev/api/coder/page-cap/" + fx.link);
  const req = new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cap: "db", op, args }) });
  const r = await pageLiveRoute(req, fx.env, fx.bucket, ["page-cap", fx.link], url, { who: async () => user });
  return { status: r.status, data: await r.json() };
}
const own = (fx, b) => artifactNow(fx.env, fx.bucket, "u1", {}, { op: "db", id: fx.id, ...b }, { chat: "chat-one" });

test("P12-1 private rows: data/users/me is each viewer's own; others' read as empty, writes as not found; the plain page address refuses them", async () => {
  const fx = await fixture();
  assert.equal((await cap(fx, BO, "set", { collection: "data/users/me", doc: "deck", data: { cards: 3 } })).status, 200);
  assert.equal((await cap(fx, ANA, "set", { collection: "data/users/me", doc: "deck", data: { cards: 9 } })).status, 200);
  assert.deepEqual((await cap(fx, BO, "get", { collection: "data/users/me", doc: "deck" })).data.value.doc, { cards: 3 });
  assert.deepEqual((await cap(fx, ANA, "get", { collection: "data/users/me", doc: "deck" })).data.value.doc, { cards: 9 });
  // (Someone else's id: empty to read, not found to write.)
  assert.deepEqual((await cap(fx, BO, "list", { collection: "data/users/u1" })).data.value.docs, []);
  assert.equal((await cap(fx, BO, "set", { collection: "data/users/u1", doc: "deck", data: { x: 1 } })).status, 404);
  assert.equal((await cap(fx, null, "get", { collection: "data/users/me", doc: "deck" })).status, 404, "a signed-out viewer of a private page reaches nothing");
  // (The page's plain signed address never serves data/users/.)
  const page = await withCapabilities(fx.env, fx.bucket, "u1", fx.id, "<head></head>");
  const k = /\?k=([^"]+)"/.exec(page.html)[1];
  const at = new URL("https://gofarther.dev/api/coder/artifact-db/u1/" + fx.id + "?k=" + k + "&collection=" + encodeURIComponent("data/users/u2") + "&doc=deck");
  assert.equal((await serveArtifactDb(new Request(at), fx.env, fx.bucket, "u1", fx.id, at)).status, 404);
  // (The page's own window.claude.db sends data/users/ through the wrapper, C._cap.)
  assert.match(page.html, /indexOf\('data\/users\/'\)===0/);
  assert.match(page.html, /C\._cap=call/);
});

test("P12-2 data/users/me needs the user capability alongside db; collection names; who sees a write", async () => {
  assert.match(resolveCollection("data/users/me", "u1", false).error, /user capability alongside db/);
  assert.deepEqual(resolveCollection("data/users/me/decks", "u1", true), { collection: "data/users/u1/decks" });
  assert.deepEqual(resolveCollection("data/users/u9", "u1", true), { hidden: true });
  assert.deepEqual(resolveCollection("rows", "u1", false), { collection: "rows" });
  assert.ok(collectionOk("rows") && collectionOk("data/users/u1") && collectionOk("data/users/u1/decks/d1/cards"));
  assert.ok(!collectionOk("data/users/../x") && !collectionOk("a/b"));
  assert.match(seenBy("data/users/u1"), /Only that person sees this write/);
  assert.match(seenBy("rows"), /Everyone who can open the page/);
  const fx = await fixture({ db: {} });
  const r = await own(fx, { dbOp: "set", collection: "data/users/me", doc: "a", data: { n: 1 } });
  assert.match(r.error, /user capability alongside db/);
});

test("P12-3 page_data: me is the owner; someone else's rows are private; a write result says who sees it", async () => {
  const fx = await fixture();
  await cap(fx, BO, "set", { collection: "data/users/me", doc: "deck", data: { cards: 3 } });
  const mine = await own(fx, { dbOp: "set", collection: "data/users/me", doc: "deck", data: { cards: 1 } });
  assert.ok(mine.ok, JSON.stringify(mine));
  assert.match(mine.note, /Only that person sees this write/);
  assert.deepEqual(JSON.parse((await own(fx, { dbOp: "list", collection: "data/users/u2" })).text), { docs: [] });
  assert.match((await own(fx, { dbOp: "set", collection: "data/users/u2", doc: "deck", data: { x: 1 } })).error, /not found/);
  const shared = await own(fx, { dbOp: "set", collection: "rows", doc: "r1", data: { n: 1 } });
  assert.match(shared.note, /Everyone who can open the page sees this write/);
});

test("P12-4 database errors: update to a missing document; no database says republishing helps; no page says it doesn't", async () => {
  const fx = await fixture();
  assert.match((await own(fx, { dbOp: "update", collection: "rows", doc: "nope", data: { n: 1 } })).error, /does not exist.*use set to create it/);
  // (The page's own window.claude.db update still creates a document: not pinned.)
  assert.ok((await dbChange(fx.bucket, "u1", fx.id, { op: "update", collection: "rows", doc: "fresh", data: { n: 1 } })).ok);
  const plain = await fixture(null);
  assert.match((await own(plain, { dbOp: "get", collection: "rows", doc: "a" })).error, /Republishing helps: publish it again with capabilities \{ db: \{\} \}/);
  const none = await artifactNow(fx.env, fx.bucket, "u1", {}, { op: "db", id: "pzzzzzzzzzz", dbOp: "get", collection: "rows", doc: "a" }, { chat: "chat-one" });
  assert.match(none.error, /Republishing does not help/);
});

test("P12-5 the size limit says the limit and what frees space; an ordered query that fills its page says how to read the rest", async () => {
  const fx = await fixture();
  const big = "x".repeat(60 * 1024);
  let last;
  for (let i = 0; i < 20; i++) { last = await dbChange(fx.bucket, "u1", fx.id, { op: "set", collection: "rows", doc: "d" + i, data: { big } }); if (last.error) break; }
  assert.match(last.error, /at most 1 MB \(its size limit; this write would make it \d+ KB\)\. Delete documents or fields no longer needed to free space/);
  assert.match(orderedPageNote({ orderBy: { field: "n" }, limit: 2 }, 2), /one page.*read the collection page by page with cursor and sort the results/);
  assert.equal(orderedPageNote({ orderBy: { field: "n" }, limit: 5 }, 2), "");
  assert.equal(orderedPageNote({ limit: 2 }, 2), "");
  const r = await own(fx, { dbOp: "query", collection: "rows", query: { orderBy: { field: "big" }, limit: 2 } });
  assert.match(r.note, /This is one page/);
});

test("P12-6 page_data out_dir saves each document as <out_dir>/<collection>/<doc_id>.json and lists the files", async () => {
  const out = [], written = {};
  const h = { emit: (e) => out.push(e), reply: () => {}, github: false, writeFile: async (p, c) => { written[p] = c; return {}; },
    deps: { envApi: async () => ({ ok: true, docs: [{ id: "a", data: { n: 1 }, version: 2 }, { id: "b", data: { n: 2 }, version: 1 }], text: "{}" }) } };
  await artifactDataCall({ id: "c1", args: { action: "list", url: "pabcdefghij", collection: "rows", out_dir: "/work/out" } }, h);
  assert.deepEqual(JSON.parse(written["/work/out/rows/a.json"]), { n: 1 });
  const res = out.find((e) => e.type === "result");
  assert.equal(res.code, 0);
  assert.match(res.output, /Saved 2 documents, each with a hidden marker file beside it:\n\/work\/out\/rows\/a\.json \(version 2\)/);
  assert.ok(ARTIFACT_DATA_TOOL.function.parameters.properties.out_dir);
  assert.match(ARTIFACT_DATA_TOOL.function.description, /data\/users\//);
  assert.doesNotMatch(ARTIFACT_DATA_TOOL.function.description, /Claude|Anthropic/);
});

test("P12-7 .docx assets: accepted by the tool and the store", async () => {
  assert.equal(groupAProblem("publish", { asset: true, url: "pabcdefghij", file_path: "brief.docx" }), "");
  assert.match(groupAProblem("publish", { asset: true, url: "pabcdefghij", file_path: "a.exe" }), /\.docx/);
  assert.equal(typeOf("brief.docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  const fx = await fixture();
  const r = await uploadAsset(fx.env, fx.bucket, "u1", fx.id, { name: "brief.docx", data: Buffer.from("PK\u0003\u0004").toString("base64") });
  assert.ok(r.ok, JSON.stringify(r));
});

// ── The publish, through the tool (the harness of pages-a-1130) ──
function harness(files = {}, more = {}) {
  const bucket = fakeBucket(), out = [], cards = [];
  const envApi = (b) => artifactNow({ CODER_TOKEN_KEY: KEY }, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { envApi }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file: " + p }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: () => "asked",
    approved: new Set(), seen: new Map(), writeFile: async (p, c) => { files[p] = c; return {}; }, ...more,
  };
  let n = 0;
  const call = async (args) => { const before = out.length; await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args }, h); return out.slice(before).find((e) => e.type === "result"); };
  return { call, cards, files, h };
}
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";

test("P12-8 a new private page from a typed prompt goes out without a card; capabilities, public and plan mode still ask", async () => {
  const t = harness({ "a.html": PAGE });
  const r = await t.call({ file_path: "a.html" });
  assert.equal(r.code, 0, r.output);
  assert.equal(t.cards.length, 0);
  await t.call({ file_path: "a.html", capabilities: { downloads: {} } });
  assert.equal(t.cards.length, 1, "capabilities ask");
  const p = harness({ "a.html": PAGE }, { modeNow: () => "plan" });
  await p.call({ file_path: "a.html" });
  assert.equal(p.cards.length, 1, "plan mode asks before the first publish");
});

test("P12-9 a public page asks before it is changed (each change since 2026-12-02: pages-1202c)", async () => {
  const t = harness({ "a.html": PAGE });
  const first = await t.call({ file_path: "a.html", public: true });
  assert.equal(t.cards.length, 1);
  const id = (/url (p[a-z0-9]{10})/.exec(first.output) || [])[1];
  t.h.approved.clear();
  await t.call({ file_path: "a.html", url: id });
  assert.equal(t.cards.length, 2, "a change to a public page asks");
  assert.match(t.cards[1].what, /new version/);
});

test("P12-10 an empty list of edits publishes; edits under an Edit/Write hook are refused with the docs' message; a network share is never read", async () => {
  const t = harness({ "a.html": PAGE });
  assert.equal((await t.call({ file_path: "a.html", edits: [] })).code, 0);
  const hooked = harness({ "a.html": PAGE }, { editHooked: () => true });
  const r = await hooked.call({ file_path: "a.html", edits: [{ old_str: "one", new_str: "two" }] });
  assert.equal(r.output, "Refusing to apply edits to a.html: a hook is configured for file edits in this session, so a publish can't apply edits here. Edit the file, then publish it without edits. Nothing was published.");
  assert.equal(hooked.files["a.html"], PAGE, "the file is unchanged");
  const n = harness({ "//srv/share/a.html": PAGE });
  assert.equal((await n.call({ file_path: "//srv/share/a.html" })).output, "Not published: that file is on a network share. Publish a file from this session's folders instead.");
  assert.ok(R.networkSharePath("\\\\srv\\share\\a.html") && R.networkSharePath("/net/host/a.html") && !R.networkSharePath("/tmp/a.html"));
});

test("P12-11 who published it: a signed-in viewer sees the name; a signed-out viewer of a public page sees the label", async () => {
  const fx = await fixture();
  await artifactNow(fx.env, fx.bucket, "u1", {}, { html: "<!doctype html><title>Deck</title>", title: "Deck", id: fx.id, public: true }, { chat: "chat-one" });
  const bo = await (await pageLinkInfo(fx.env, fx.bucket, fx.link, async () => BO)).json();
  assert.equal(bo.publisher, "ana");
  const anon = await (await pageLinkInfo(fx.env, fx.bucket, fx.link, async () => null)).json();
  assert.equal(anon.unverified, "Content is user-generated and unverified.");
  assert.equal(anon.publisher, undefined);
  const me = await (await pageLinkInfo(fx.env, fx.bucket, fx.link, async () => ANA)).json();
  assert.equal(me.publisher, undefined, "not for the owner");
  const view = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
  assert.match(view, /'By ' \+ d\.publisher : d\.unverified/);
});

test("P12-12 the page rules: sticky header band, views' links; the chat opens a first publish and Ctrl+] reopens the latest", () => {
  const pd = PAGE_SKILLS.find((s) => s.name === "page-design").body;
  assert.match(pd, /Sticky header.*env\(safe-area-inset-top, 0px\)/);
  assert.match(pd, /address bar stays the same as they switch views/);
  assert.doesNotMatch(pd, /Claude|Anthropic/);
  assert.match(R.ARTIFACT_TOOL.function.description, /sticky header/);
  const docs = readFileSync(new URL("../src/coder-page-types/docs.mjs", import.meta.url), "utf8");
  assert.match(docs, /padding-top:calc\(10px \+ env\(safe-area-inset-top,0px\)\)/);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /function firstPublishOpen\(fresh\)/);
  assert.equal((js.match(/firstPublishOpen\(fresh\);/g) || []).length, 2);
  assert.match(js, /e\.ctrlKey && !e\.altKey && !e\.metaKey && e\.key === '\]'/);
});

test("P12-13 the publish card offers 'don't ask again' (an Artifact rule), but not in a helper, after a note or a compaction; the rule never skips plan mode's card", async () => {
  const t = harness({ "a.html": PAGE }, { modeNow: () => "plan" });
  await t.call({ file_path: "a.html" });
  assert.deepEqual(t.cards[0].rules, ["Artifact"]);
  const no = harness({ "a.html": PAGE }, { modeNow: () => "plan", noAlways: () => true });
  await no.call({ file_path: "a.html" });
  assert.equal(no.cards[0].rules, undefined);
  const ruled = harness({ "a.html": PAGE }, { modeNow: () => "plan", wholeRule: (_r, k) => k === "allow" });
  await ruled.call({ file_path: "a.html" });
  assert.equal(ruled.cards.length, 1, "an Artifact allow rule never skips plan mode's first publish");
  const js = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(js, /noAlways: \(\) => asHelper \|\| !!subagent \|\| opening === "note" \|\| compactions > 0/);
});

test("P12-14 auto mode: the checker reviews a publish that would ask, instead of the card; a block refuses; no verdict shows the card", async () => {
  const seen = [];
  const ok = harness({ "a.html": PAGE }, { autoReview: async (w) => { seen.push(w); return { allow: true }; } });
  assert.equal((await ok.call({ file_path: "a.html", public: true })).code, 0);
  assert.equal(ok.cards.length, 0); assert.match(seen[0], /public link/);
  const blocked = harness({ "a.html": PAGE }, { autoReview: async () => ({ block: "Blocked by the safety check: [x] no" }) });
  const r = await blocked.call({ file_path: "a.html", public: true });
  assert.equal(r.code, -1); assert.match(r.output, /Blocked by the safety check/);
  const none = harness({ "a.html": PAGE }, { autoReview: async () => null });
  await none.call({ file_path: "a.html", public: true });
  assert.equal(none.cards.length, 1);
});

test("P12-15 edits in Manual mode ask before publishing, even with an Artifact allow rule", async () => {
  const t = harness({ "a.html": PAGE }, { modeNow: () => "default", wholeRule: (_r, k) => k === "allow" });
  await t.call({ file_path: "a.html", edits: [{ old_str: "one", new_str: "two" }] });
  assert.equal(t.cards.length, 1);
  assert.match(t.cards[0].what, /Also makes 1 edit to that file on disk\./);
  const acc = harness({ "a.html": PAGE }, { modeNow: () => "acceptEdits" });
  await acc.call({ file_path: "a.html", edits: [{ old_str: "one", new_str: "two" }] });
  assert.equal(acc.cards.length, 0);
});

test("P12-16 the Background tasks panel lists the pages the chat watches; Stop pauses that page's replies", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /sched: 'watch', pageId: String\(e\.id\)/);
  assert.match(js, /b\.sched === 'watch' \? 'Watching page'/);
  assert.match(js, /row\.sched === 'watch'\) r = await call\('\/pages', \{ method: 'POST', body: JSON\.stringify\(\{ pauseReplies: row\.pageId, on: true \}\) \}\)/);
});
