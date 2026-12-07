// PAGES, LIVE TEST 2026-12-02: what a live test of Pages on gofarther.dev found.
// A. a page's database calls from its origin-null sandbox: the artifact-db route answers its own preflight (worker.js no longer
//    answers every OPTIONS with gofarther.dev's CORS before routing); the rest of the API keeps gofarther.dev's rules.
// B. a db-only page gets the bridge (window.claude._cap) its data/users/ rows go through.
// C. the publish card lists each declared capability with its meaning, and offers no "don't ask again" where it never applies.
// D. a changed #anchor in an open page tab switches the view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { corsHeaders, PAGE_RUNTIME_PATH } from "../src/coder-cors.mjs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { withCapabilities, serveArtifactDb } from "../src/gloopy-pages.mjs";
const R = await import("../container/coder-resources.mjs");

const KEY = "k".repeat(40);
function fakeBucket() {
  const m = new Map();
  return {
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => v, json: async () => JSON.parse(v) }; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
async function page(caps) {
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: KEY, APP_ORIGIN: "https://gofarther.dev" };
  const r = await artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><title>T</title>", title: "T", capabilities: caps }, { chat: "c" });
  assert.ok(r.ok, JSON.stringify(r));
  return { env, bucket, id: r.id };
}

test("PL-A a page's database preflight reaches the db route (any origin); other API preflights keep gofarther.dev's CORS", async () => {
  const fx = await page({ db: {} });
  const html = (await withCapabilities(fx.env, fx.bucket, "u1", fx.id, "<head></head>")).html;
  const at = /var A="([^"]+)"/.exec(html)[1];
  assert.ok(PAGE_RUNTIME_PATH.test(new URL(at).pathname));
  const u = new URL(at + "&collection=notes&doc=a");
  const pre = await serveArtifactDb(new Request(u, { method: "OPTIONS", headers: { origin: "null" } }), fx.env, fx.bucket, "u1", fx.id, u);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  assert.match(pre.headers.get("access-control-allow-methods") || "", /PUT/);
  assert.match(pre.headers.get("access-control-allow-headers") || "", /content-type/);
  const put = await serveArtifactDb(new Request(u, { method: "PUT", headers: { origin: "null", "content-type": "application/json" }, body: JSON.stringify({ x: 1 }) }), fx.env, fx.bucket, "u1", fx.id, u);
  // (2026-12-07: the signed address reaches the route but only reads by default; only the owner writes.)
  assert.equal(put.status, 400, await put.clone().text());
  assert.match(await put.text(), /only the owner writes/);
  // (worker.js: those routes skip the API's CORS and its blanket preflight; the rest keep gofarther.dev only.)
  const w = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(w, /const ownCors = PAGE_RUNTIME_PATH\.test\(url\.pathname\);\n\s+const cors = ownCors \? \{\} : corsHeaders\(request, env\);\n\s+if \(request\.method === "OPTIONS" && !ownCors\)/);
  assert.deepEqual(corsHeaders(new Request("https://gofarther.dev/api/coder/chats", { headers: { origin: "null" } }), fx.env), {});
  assert.ok(!PAGE_RUNTIME_PATH.test("/api/coder/artifact-dbx") && !PAGE_RUNTIME_PATH.test("/api/coder/chats"));
});

test("PL-B a page declaring only db gets the bridge its data/users/ rows need", async () => {
  const fx = await page({ db: {} });
  const html = (await withCapabilities(fx.env, fx.bucket, "u1", fx.id, "<head></head>")).html;
  assert.match(html, /gfBridge/);
  assert.match(html, /C\._cap\?C\._cap\('db'/);
  const none = await page({ downloads: {} });
  assert.doesNotMatch((await withCapabilities(none.env, none.bucket, "u1", none.id, "<head></head>")).html, /gfBridge/);
});

function harness(files, more = {}) {
  const bucket = fakeBucket(), out = [], cards = [];
  const envApi = (b) => artifactNow({ CODER_TOKEN_KEY: KEY }, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { envApi }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file" }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: () => "asked",
    approved: new Set(), seen: new Map(), writeFile: async () => ({}), ...more,
  };
  return { cards, call: (args) => R.resourceToolCall({ id: "t1", name: "artifact", args }, h) };
}
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";

test("PL-C the capabilities card names each with its meaning and offers no 'don't ask again'; a plain plan-mode card still does", async () => {
  const t = harness({ "a.html": PAGE });
  await t.call({ file_path: "a.html", capabilities: { db: {}, downloads: {} } });
  assert.equal(t.cards.length, 1);
  assert.deepEqual(t.cards[0].caps.map((c) => c.name), ["db", "downloads"]);
  assert.match(t.cards[0].caps[0].meaning, /database/);
  assert.equal(t.cards[0].rules, undefined);
  const p = harness({ "a.html": PAGE }, { modeNow: () => "plan" });
  await p.call({ file_path: "a.html" });
  assert.deepEqual(p.cards[0].rules, ["Artifact"]);
  // (Coder's one-line card shows the list without opening it.)
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /const more = permCapsHTML\(e\) \+/);
});

test("PL-D a changed #anchor in an open page tab goes on to the page", () => {
  const v = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
  assert.match(v, /addEventListener\('hashchange'/);
  assert.match(v, /frame\.src = shownContent \+ location\.hash/);
});
