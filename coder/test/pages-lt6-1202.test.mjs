// LIVE TEST 6 OF PAGES (2026-12-01): the Sheets type's empty grid (`__name is not defined`), Restore that kept the old version
// Current, the first comment sent to Coder that started no turn, Pause replies that showed no waiting line and dropped the
// watch from running tasks, the page viewer's bar at 390px, and the chat's page card naming a typed page's type.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const BASE = await import("../src/coder-page-types/base.mjs");
const TYPES = await import("../src/coder-page-types/index.mjs");
const ART = await import("../src/coder-artifacts.mjs");
const C = await import("../src/coder-artifact-comments.mjs");
const SH = await import("../src/coder-artifact-share.mjs");
const PAUSE = await import("../src/coder-page-pause.mjs");
const PAGE = await import("../src/coder-page.mjs");

const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };
const memBucket = () => {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer.slice(0) }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
};
const json = async (b, k) => { const o = await b.get(k); return o ? JSON.parse(await o.text()) : null; };
const CODER_JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

test("LT6-1 a page type's script survives the bundler's __name helper (Sheets' grid was empty)", () => {
  const html = TYPES.PAGE_TYPES.sheets.render({ title: "S", cells: { A1: "1", A2: "=A1+1" } });
  const script = /<script>\(function\(\)\{([\s\S]*?)\}\)\(\);<\/script>/.exec(html)[1];
  assert.ok(script.startsWith(BASE.NAME_SHIM), "the stand-in comes first, before any function put in with toString()");
  // What Wrangler's esbuild (keepNames) makes of evalSheet: calls to __name inside the function's text.
  const bundled = "var f=function(){var g=__name(function(a){return a+1},'g');return g(1)};f();";
  assert.throws(() => vm.runInNewContext(bundled), /__name is not defined/);
  assert.equal(vm.runInNewContext(BASE.NAME_SHIM + bundled), 2);
  assert.ok(TYPES.PAGE_TYPES.dashboard.render({ title: "D" }).includes(BASE.NAME_SHIM));
});

test("LT6-2 Restore publishes a real new version, kept even when the list was written meanwhile, and tells the watchers", async () => {
  const bucket = memBucket();
  const api = (b) => ART.artifactNow(KEY, bucket, "u1", { kind: "coder" }, b, { chat: "chat-aaa" });
  const id = (await api({ op: "publish", title: "V", html: "<title>V</title><p>one</p>" })).id;
  await api({ op: "publish", id, title: "V", html: "<title>V</title><p>two</p>" });
  await SH.watchPage(bucket, "u1", id, "u1", "chat-bbb");
  // Another page published while the restore runs: its row must survive the restore's save.
  const realGet = bucket.get.bind(bucket);
  let once = true;
  bucket.get = async (k) => { const r = await realGet(k); if (once && /\/blob\//.test(k)) { once = false; await api({ op: "publish", title: "Other", html: "<title>O</title>" }); } return r; };
  const post = async (body) => (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), KEY, bucket, "u1")).json();
  const r = await post({ restore: id, version: 1 });
  bucket.get = realGet;
  assert.equal(r.version, 3);
  const vs = await post({ versions: id });
  assert.equal(vs.version, 3);
  assert.deepEqual(vs.versions.map((v) => v.version), [3, 2, 1]);
  assert.equal(vs.versions[0].label, "Restored version 1");
  const list = await json(bucket, "coder/u1/artifacts/pages.json");
  assert.ok(list.some((p) => p.title === "Other"), "the page published meanwhile is kept");
  const row = r.pages.find((p) => p.id === id);
  assert.equal(row.version, 3);
  assert.ok(row.updated >= list.find((p) => p.id === id).at);
  assert.match(JSON.stringify(await json(bucket, "coder/u1/chat-bbb/page-notices.json")), /new version, 3: the owner restored version 1/);
  assert.match((await api({ op: "read", id })).html, /<p>one<\/p>/);
});

test("LT6-2b the Pages screen refreshes Versions, the card and an open share box after Restore", () => {
  const i = CODER_JS.indexOf("data-pg-restore]').forEach");
  const block = CODER_JS.slice(i, i + 1600);
  assert.match(block, /post\(\{ versions: id \}\)/);
  assert.match(block, /verView = null; verDiff = null/);
  assert.match(block, /GFShare\.refresh/);
  const share = readFileSync(new URL("../public/page-share.js", import.meta.url), "utf8");
  assert.match(share, /window\.GFShare = \{ open: open, refresh: refresh \}/);
});

test("LT6-3 a comment sent to Coder goes as its own turn (Queue for later), with one message id across retries", async () => {
  const bucket = memBucket();
  const page = { id: "pabcdefghij", title: "Doc", chat: "chat-aaa" };
  const add = await C.commentChange(bucket, "u1", page.id, { uid: "u1", name: "me" }, { op: "add", text: "say BANANA" });
  const seen = [];
  let n = 0;
  const r = await C.sendToCoder(bucket, "u1", page, "https://gofarther.dev/page/x", add.thread.id, "me", async (at, msg) => { seen.push(msg); return ++n === 1 ? { status: 503 } : { status: 200, data: {} }; }, 1000, { wait: async () => {} });
  assert.equal(r.ok, true);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].later, true);
  assert.match(seen[0].mid, /^[A-Za-z0-9_-]{8,64}$/);
  assert.equal(seen[0].mid, seen[1].mid);
});

test("LT6-4 paused replies: no turn, the watch stays, and an idle watching chat shows the waiting line once", async () => {
  const bucket = memBucket();
  const page = { id: "pabcdefghij", title: "Doc", chat: "chat-aaa" };
  await SH.watchPage(bucket, "u1", page.id, "u1", "chat-aaa");
  await bucket.put("coder/u1/chat-aaa/meta.json", JSON.stringify({ id: "chat-aaa", status: "idle", turn: 3 }));
  await PAUSE.setPagePause(bucket, "u1", page.id, true, 500);
  const t1 = (await C.commentChange(bucket, "u1", page.id, { uid: "u1", name: "me" }, { op: "add", text: "one" })).thread;
  const t2 = (await C.commentChange(bucket, "u1", page.id, { uid: "u1", name: "me" }, { op: "add", text: "two" })).thread;
  let calls = 0;
  const send = (t, now) => C.sendToCoder(bucket, "u1", page, "L", t.id, "me", async () => { calls++; return { status: 200 }; }, now);
  assert.deepEqual(await send(t1, 1000), { ok: true, waiting: true });
  assert.deepEqual(await send(t2, 2000), { ok: true, waiting: true });
  assert.equal(calls, 0, "no turn while paused");
  const lines = (await json(bucket, "coder/u1/chat-aaa/events.json")).filter((e) => e.pageWaiting);
  assert.equal(lines.length, 1, "shown once per pause");
  assert.match(lines[0].text, /^Comments are waiting on Page: “Doc”/);
  assert.equal((await json(bucket, "coder/u1/chat-aaa/meta.json")).noteAt, 1000, "an open chat's idle look sees it");
  assert.equal((await SH.watchersOf(bucket, "u1", page.id)).length, 1, "pausing keeps the watch");
  // A chat that is working keeps it as a notice for its next message instead.
  await bucket.put("coder/u1/chat-aaa/meta.json", JSON.stringify({ id: "chat-aaa", status: "running" }));
  await SH.lineInWatchers(bucket, "u1", page.id, "x", 3000);
  assert.equal((await json(bucket, "coder/u1/chat-aaa/page-notices.json")).at(-1).text, "x");
  // Running tasks keep the paused page's row, marked, with no Stop.
  assert.match(CODER_JS, /when: off \? 'replies paused' : 'replies to comments'/);
  assert.match(CODER_JS, /b\.ended \|\| b\.paused \? ''/);
  assert.match(CODER_JS, /Number\(p\.noteAt\)/);
});

test("LT6-5 the page viewer's bar keeps Copy link whole at phone width", () => {
  const html = PAGE.pageWrapperHtml();
  assert.match(html, /\.pv-copy\{white-space:nowrap;flex:0 0 auto\}/);
  assert.match(html, /@media \(max-width:560px\)\{\.pv-bar\{flex-wrap:wrap/);
});

test("LT6-6 the chat's page card names a typed page's type, as the Pages screen does", async () => {
  const names = JSON.parse(/const PAGE_TYPE_NAMES = (\{[^}]+\})/.exec(CODER_JS)[1].replace(/'/g, '"').replace(/(\w+):/g, '"$1":').replace(/""/g, '"'));
  assert.deepEqual(names, Object.fromEntries(TYPES.TYPE_IDS.map((k) => [k, TYPES.PAGE_TYPES[k].name])));
  assert.match(CODER_JS, /const kind = PAGE_TYPE_NAMES\[e\.pageType\] \|\| 'Page'/);
  const bucket = memBucket();
  const api = (b) => ART.artifactNow(KEY, bucket, "u1", { kind: "coder" }, b, { chat: "chat-aaa" });
  const r = await api({ op: "publish", type: "sheets", title: "Budget" });
  assert.equal(r.pageType, "sheets");
  assert.equal((await api({ op: "get", id: r.id })).pageType, "sheets");
  assert.equal((await api({ op: "publish", title: "Plain", html: "<title>P</title>" })).pageType, undefined);
  const res = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.equal((res.match(/r\.pageType \? \{ pageType:/g) || []).length, 2);
});
