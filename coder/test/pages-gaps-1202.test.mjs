// PAGES, THE REFERENCE TOOL'S GAPS, 2026-12-02: read page: true and out_dir; list paging (page_token / next_page_token, and
// after / next for assets); type_query; auto_open; page_data update from file_path; the browser-storage guidance; contract and
// capabilities described as they really work; Coder's capability list against the reference tool's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { ARTIFACT_CAPABILITIES } from "../src/gloopy-pages.mjs";
import * as P from "../src/coder-artifact-paging.mjs";
const R = await import("../container/coder-resources.mjs");
const D = await import("../container/coder-artifact-data.mjs");
const Q = await import("../container/coder-page-quickstart.mjs");
const SK = readFileSync(new URL("../container/coder-page-skills.mjs", import.meta.url), "utf8");

const KEY = "k".repeat(40);
function fakeBucket() {
  const m = new Map();
  return {
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), json: async () => JSON.parse(v), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v).buffer : v.buffer) }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
function harness(files, more = {}) {
  const bucket = fakeBucket(), out = [], cards = [], said = [], wrote = [];
  const envApi = (b) => artifactNow({ CODER_TOKEN_KEY: KEY }, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const h = {
    emit: (e) => out.push(e), reply: (t) => said.push(String(t)), deps: { envApi }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file" }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: () => "asked",
    approved: new Set(), seen: new Map(), writeFile: async (path, content) => { wrote.push({ path, content }); return {}; }, saveAt: async (path, data) => { wrote.push({ path, data }); return {}; }, ...more,
  };
  const call = async (args) => { said.length = 0; await R.resourceToolCall({ id: "t" + out.length, name: "artifact", args }, h); return said.join("\n"); };
  const data = async (args) => { said.length = 0; await D.artifactDataCall({ id: "d" + out.length, args }, h); return said.join("\n"); };
  return { bucket, out, cards, wrote, call, data, envApi };
}
const PAGE = (t) => "<!doctype html><html><head><title>" + t + "</title></head><body>x</body></html>";
const json = (s) => JSON.parse(s.slice(s.indexOf("{")));

test("GP1 list pages a page at a time: next_page_token, then page_token; a token from another scope is refused", async () => {
  const t = harness({ "a.html": PAGE("Alpha One"), "b.html": PAGE("Beta Two"), "c.html": PAGE("Gamma Three") });
  for (const f of ["a.html", "b.html", "c.html"]) assert.match(await t.call({ file_path: f, icon: "x" }), /"version":1/);
  const one = json(await t.call({ action: "list", limit: 2 }));
  assert.equal(one.artifacts.length, 2);
  assert.equal(one.truncated, true);
  assert.ok(one.next_page_token && P.TOKEN_RE.test(one.next_page_token));
  const two = json(await t.call({ action: "list", limit: 2, page_token: one.next_page_token }));
  assert.equal(two.artifacts.length, 1);
  assert.equal(two.next_page_token, undefined);
  assert.notEqual(two.artifacts[0].id, one.artifacts[0].id);
  assert.match(await t.call({ action: "list", scope: "all", page_token: one.next_page_token }), /another listing/);
  assert.match(await t.call({ action: "list", page_token: "not a token!" }), /page_token must be/);
  assert.match(await t.call({ action: "read", url: one.artifacts[0].id, page_token: one.next_page_token }), /page_token is for action list only/);
});

test("GP2 types: type_query narrows by name or description; limit and page_token page them", async () => {
  const t = harness({});
  const n = json(await t.call({ action: "list", scope: "types", type_query: "SLIDE deck" }));
  assert.deepEqual(n.types.map((x) => x.id), ["slides"]);
  assert.equal(n.narrowed, true);
  assert.equal(json(await t.call({ action: "list", scope: "types", type_query: "zzzz" })).types.length, 0);
  const a = json(await t.call({ action: "list", scope: "types", limit: 3 }));
  assert.equal(a.types.length, 3);
  const b = json(await t.call({ action: "list", scope: "types", limit: 3, page_token: a.next_page_token }));
  assert.ok(b.types.length >= 1 && !b.types.some((x) => a.types.find((y) => y.id === x.id)));
  assert.match(await t.call({ action: "list", type_query: "slides" }), /type_query is for list with scope 'types' only/);
  assert.ok(Q.PAGE_TYPE_PROPS.type_query && R.ARTIFACT_TOOL.function.parameters.properties.type_query);
});

test("GP3 assets: after continues a listing from its next; only with scope assets; the machine's shapes match the server's", async () => {
  const rows = Array.from({ length: P.ASSETS_PAGE + 5 }, (_, i) => ({ id: String(i) }));
  const p1 = P.onePage(rows, "assets:p1", 0, P.ASSETS_PAGE);
  assert.equal(p1.rows.length, P.ASSETS_PAGE);
  assert.ok(P.AFTER_RE.test(p1.next));
  const at = P.readToken(p1.next, "assets:p1");
  assert.equal(P.onePage(rows, "assets:p1", at.offset, P.ASSETS_PAGE).rows.length, 5);
  assert.match(P.readToken(p1.next, "assets:p2").error, /another listing/);
  assert.equal(String(R.TOKEN_RE), String(P.TOKEN_RE));
  assert.equal(String(R.AFTER_RE), String(P.AFTER_RE));
  const t = harness({ "a.html": PAGE("Alpha One") });
  const id = json(await t.call({ file_path: "a.html", icon: "x" })).id;
  const l = json(await t.call({ action: "list", scope: "assets", url: id }));
  assert.deepEqual(l.assets, []);
  assert.equal(l.next, undefined);
  assert.match(await t.call({ action: "list", scope: "files", url: id, after: p1.next }), /after is for list with scope 'assets' only/);
  assert.match(await t.call({ action: "list", scope: "assets", url: id, after: "bad token" }), /after must be/);
  assert.match(readFileSync(new URL("../src/coder-artifact-files.mjs", import.meta.url), "utf8"), /readToken\(body\.after, "assets:" \+ id\)/);
});

test("GP4 read: a typed page reads as its type and data; page: true gives the rendered page", async () => {
  const t = harness({});
  const made = json(await t.call({ type_url: "coder:type/docs", title: "Plan Notes" }));
  const id = [made.url, made.path].map((x) => (/\bp[a-z0-9]{10}\b/.exec(String(x)) || [])[0]).find(Boolean); assert.ok(id, JSON.stringify(made));
  const plain = await t.call({ action: "read", url: id });
  assert.match(plain, /made from the type coder:type\/docs/);
  assert.doesNotMatch(plain, /<html|<!doctype/i);
  const page = await t.call({ action: "read", url: id, page: true });
  assert.match(page, /<!doctype html|<html/i);
  assert.match(await t.call({ action: "list", page: true }), /page is for action read only/);
  assert.match(await t.call({ action: "read", url: id, page: true, path: "index.html" }), /leave path and paths out/);
});

test("GP5 read with out_dir saves at <out_dir>/<published path>, after asking the owner", async () => {
  const t = harness({ "a.html": PAGE("Alpha One") });
  const id = json(await t.call({ file_path: "a.html", icon: "x" })).id;
  const before = t.cards.length;
  const o = await t.call({ action: "read", url: id, path: "index.html", out_dir: "out/site/" });
  assert.equal(t.cards.length, before + 1);
  assert.match(t.cards.at(-1).what, /into out\/site/);
  assert.equal(t.wrote.at(-1).path, "out/site/index.html");
  assert.match(t.wrote.at(-1).content, /Alpha One/);
  assert.match(o, /"savedTo": "out\/site\/index.html"/);
  assert.match(await t.call({ action: "read", url: id, out_dir: "x" }), /out_dir is for read with path or paths/);
});

test("GP6 auto_open after_first_write: no card at create; only with type_url and no file_path", async () => {
  const t = harness({ "d.json": "{}" });
  const n = t.out.filter((e) => e.type === "page").length;
  const r = json(await t.call({ type_url: "coder:type/sheets", title: "Budget Sheet", auto_open: "after_first_write" }));
  assert.equal(r.opens, "after_first_write");
  assert.equal(t.out.filter((e) => e.type === "page").length, n);
  json(await t.call({ type_url: "coder:type/sheets", title: "Budget Two" }));
  assert.equal(t.out.filter((e) => e.type === "page").length, n + 1);
  assert.match(await t.call({ type_url: "coder:type/sheets", file_path: "d.json", auto_open: "after_first_write" }), /auto_open is only for a publish with type_url and no file_path/);
  assert.match(await t.call({ type_url: "coder:type/sheets", auto_open: "later" }), /'at_create' or 'after_first_write'/);
});

test("GP7 page_data update merges fields from a local JSON file (file_path)", async () => {
  const t = harness({ "a.html": PAGE("Tracker Page"), "patch.json": JSON.stringify({ done: true, note: "hi" }), "bad.json": "[1]" });
  const id = json(await t.call({ file_path: "a.html", icon: "x", capabilities: { db: {} } })).id;
  assert.doesNotMatch(await t.data({ action: "set", url: id, collection: "tasks", doc_id: "a", data: { name: "A", done: false } }), /^error/);
  const got0 = await t.data({ action: "get", url: id, collection: "tasks", doc_id: "a" });
  const version = Number((/"version":\s*(\d+)/.exec(got0) || [])[1]);
  assert.doesNotMatch(await t.data({ action: "update", url: id, collection: "tasks", doc_id: "a", file_path: "patch.json", if_version: version }), /^error/);
  const got = await t.data({ action: "get", url: id, collection: "tasks", doc_id: "a" });
  assert.match(got, /"done":\s*true/);
  assert.match(got, /"name":\s*"A"/);
  assert.match(await t.data({ action: "update", url: id, collection: "tasks", doc_id: "a", file_path: "bad.json" }), /one JSON object/);
  assert.match(await t.data({ action: "set", url: id, collection: "tasks", doc_id: "a", file_path: "patch.json" }), /file_path is for action update only/);
  assert.match(await t.data({ action: "update", url: id, collection: "tasks", doc_id: "a", file_path: "patch.json", data: {} }), /not both/);
  assert.ok(D.ARTIFACT_DATA_TOOL.function.parameters.properties.file_path);
});

test("GP8 the instructions: browser storage, contract and preflight as they really work; capabilities match what is served", () => {
  const d = R.ARTIFACT_DESCRIPTION;
  assert.match(d, /\*\*Browser storage\*\*: .*localStorage, sessionStorage and IndexedDB.*try\/catch.*per-viewer conveniences.*runtime capability/);
  assert.match(SK, /\*\*Storage\*\*: .*sessionStorage and IndexedDB.*try\/catch.*per-viewer conveniences/);
  assert.match(d, /an exact version pins or rolls back/);
  assert.match(R.ARTIFACT_TOOL.function.parameters.properties.contract.description, /pins or rolls back.*only when the owner explicitly intends/);
  assert.doesNotMatch(d, /it is not run/);
  assert.match(d, /Coder runs it before each publish/);
  const src = readFileSync(new URL("../container/coder-resources.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src.slice(0, 2000), /pages are static/);
  // (Every capability the machine offers is one the server serves, and the other way round.)
  assert.deepEqual([...R.ARTIFACT_CAPABILITY_NAMES].sort(), Object.keys(ARTIFACT_CAPABILITIES).sort());
  // (The reference tool's list: live or connected data, remembering what people do, shared state, who is viewing, asking a
  // question, storing files people add, a file to save; and its database.)
  for (const k of ["mcp", "artifact", "state", "user", "sample", "assets", "downloads", "db"]) assert.ok(R.ARTIFACT_CAPABILITY_NAMES.includes(k), k);
  for (const k of ["page", "out_dir", "page_token", "after"]) assert.ok(R.ARTIFACT_TOOL.function.parameters.properties[k], k);
  assert.ok(R.ARTIFACT_TOOL.function.parameters.properties.auto_open);
});
