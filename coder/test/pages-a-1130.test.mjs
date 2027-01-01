// CODER'S PAGES, GROUP A: STORAGE AND EDITING (2026-11-30), made like Claude Code's Artifact tool: edits on publish,
// multi-file pages (files, root, limits, files left out kept), the asset store, read with path/paths/ver, versions kept for
// real with Restore, preflight.js, pin/unpin, the title fallback's first 8 KB, db query and batch, and the exact-version CDN
// check. No model is called; the browser checks use a stubbed API.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
const R = await import("../container/coder-resources.mjs");
const E = await import("../container/coder-artifact-edits.mjs");
const ART = await import("../src/coder-artifacts.mjs");
const F = await import("../src/coder-artifact-files.mjs");
const PG = await import("../src/gloopy-pages.mjs");
const DB = await import("../src/coder-artifact-db.mjs");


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
const b64 = (s) => Buffer.from(s).toString("base64");
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

/** One tool call straight through resourceToolCall, with the Worker's side on a memory bucket. */
function harness(files = {}) {
  const bucket = memBucket(), out = [], cards = [], written = {}, saved = {};
  const envApi = (b) => ART.artifactNow(KEY, bucket, "u1", { kind: "coder" }, b, { chat: "c1" });
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { envApi }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.isBuffer(files[p]) ? files[p].toString("base64") : b64(files[p]) } : { error: "no such file: " + p }),
    ownRules: {}, wholeRule: (_r, kind) => kind === "allow", canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "yes", saidReply: () => "", REJECTED: "no", askedWhy: () => "asked",
    approved: new Set(), seen: new Map(), writeFile: async (p, c) => { written[p] = c; files[p] = c; return {}; }, saveFile: async (n, d) => { saved[n] = d; return "/work/files/" + n; },
  };
  let n = 0;
  const call = async (args) => { const before = out.length; await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args }, h); const res = out.slice(before).find((e) => e.type === "result"); return res; };
  return { bucket, call, files, written, saved, cards, envApi };
}
const idOf = (res) => (/url (p[a-z0-9]{10})/.exec(res.output) || [])[1];

test("A1 edits on publish: applied in order, all or none; each old_str exactly once; a miss names the edit and publishes nothing; saved on disk", async () => {
  const t = harness({ "r.html": "<title>Report</title><p>one</p><p>two</p>" });
  const first = await t.call({ file_path: "r.html", icon: "chart" });
  assert.equal(first.code, 0);
  const id = idOf(first);
  const ok = await t.call({ file_path: "r.html", url: id, edits: [{ old_str: "one", new_str: "ONE" }, { old_str: "ONE</p>", new_str: "ONE!</p>" }] });
  assert.equal(ok.code, 0, ok.output);
  assert.match(t.written["r.html"], /ONE!<\/p><p>two/);
  assert.match((await t.envApi({ op: "read", id })).html, /ONE!/);
  const twice = await t.call({ file_path: "r.html", url: id, edits: [{ old_str: "two", new_str: "2" }, { old_str: "p>", new_str: "x" }] });
  assert.match(twice.output, /edit 2 of 2 failed: its old_str occurs more than once.*Nothing was changed or published/);
  const miss = await t.call({ file_path: "r.html", url: id, edits: [{ old_str: "nope", new_str: "" }] });
  assert.match(miss.output, /edit 1 of 1 failed: its old_str is not in the file/);
  assert.equal((await t.envApi({ op: "get", id })).version, 2, "nothing published on a miss");
  assert.equal(R.artifactInputProblem({ file_path: "a.html", edits: [] }), "", "an empty list is no edits (2026-12-02, v2.1.302)");
  assert.match(R.artifactInputProblem({ file_path: "a.html", edits: Array(65).fill({ old_str: "a", new_str: "" }) }), /1 to 64/);
  assert.match(R.artifactInputProblem({ file_path: "a.html", edits: [{ old_str: "a" }] }), /edit 1 must be/);
  assert.match(R.artifactInputProblem({ file_path: "a.html", edits: [{ old_str: "a", new_str: "b" }], files: {} }), /not with asset, files or root/);
  assert.deepEqual(E.applyEdits("abc", [{ old_str: "b", new_str: "" }]), { text: "ac" });
});

test("A2 multi-file pages: files map, root, null removes, files left out are kept, copy from another page, limits, served beside the page with relative URLs", async () => {
  const t = harness({ "site/index.html": "<title>Site</title><link rel=stylesheet href=style.css><img src=img/a.png><a href=about.html>About</a>", "site/style.css": "body{color:red}", "site/a.png": PNG, "site/about.html": "<!doctype html><title>About</title><p>about</p>", "site/data.json": "{\"n\":1}" });
  const res = await t.call({ file_path: "site/index.html", icon: "web", root: "site", files: { "style.css": "style.css", "img/a.png": "a.png", "about.html": "about.html", "data.json": { from: "data.json", contentType: "application/json" } } });
  assert.equal(res.code, 0, res.output);
  const id = idOf(res);
  const list = async () => (await t.envApi({ op: "files", id })).files.map((f) => f.path);
  assert.deepEqual(await list(), ["index.html", "about.html", "data.json", "img/a.png", "style.css"]);
  // Left out: kept. null: removed.
  t.files["site/index.html"] += "<p>v2</p>";
  assert.equal((await t.call({ file_path: "site/index.html", url: id, files: { "data.json": null } })).code, 0);
  assert.deepEqual(await list(), ["index.html", "about.html", "img/a.png", "style.css"]);
  // A list with scope files, through the tool.
  const lf = await t.call({ action: "list", scope: "files", url: id });
  assert.match(lf.output, /"path": "style.css"/);
  assert.match(R.artifactInputProblem({ action: "list", scope: "files" }), /takes url/);
  // Copy from another page's published file; an HTML document does not copy.
  t.files["b.html"] = "<title>B</title><p>b</p>";
  const b = await t.call({ file_path: "b.html", icon: "page", files: { "s.css": { artifact: id, path: "style.css" } } });
  assert.equal(b.code, 0, b.output);
  const bid = idOf(b);
  assert.deepEqual((await t.envApi({ op: "file", id: bid, path: "s.css" })).text, "body{color:red}");
  const html = await t.call({ file_path: "b.html", url: bid, files: { "x.html": { artifact: id, path: "about.html" } } });
  assert.match(html.output, /copies an HTML document/);
  // Bad paths and limits.
  assert.match((await t.call({ file_path: "b.html", url: bid, files: { "/abs.css": "site/style.css" } })).output, /not a published path/);
  assert.match((await t.call({ file_path: "b.html", url: bid, files: { "../up.css": "site/style.css" } })).output, /not a published path/);
  const many = Object.fromEntries(Array.from({ length: 256 }, (_, i) => ["f" + i + ".css", null]));
  assert.match((await t.call({ file_path: "b.html", url: bid, files: many })).output, /at most 255 files/);
  const big = new Uint8Array(15 * 1024 * 1024 + 1);
  const made = await F.nextManifest(t.bucket, "u1", null, "pzzzzzzzzzz", "<p>x</p>", { "big.png": { data: Buffer.from(big).toString("base64") } }, async () => null);
  assert.match(made.error, /binary file is at most 15 MB/);
  assert.equal(F.FILES_LIMITS.perVersion, 511);
  assert.equal(F.FILES_LIMITS.versionBytes, 256 * 1024 * 1024);
  assert.equal(F.FILES_LIMITS.text, 32 * 1024 * 1024); // (32 MiB since 2026-12-21, PG1: Claude Code 2.1.352's page limit)
  // Served beside the page: the owner's open address is the files route; relative files resolve under it.
  const open = await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ open: id }) }), KEY, t.bucket, "u1")).json();
  assert.match(open.url, new RegExp("^/api/coder/artifact-files/u1/" + id + "/e\\d+\\.[\\w-]+/index\\.html$"));
  const base = open.url.replace(/index\.html$/, "");
  const parts = base.split("/").filter(Boolean);
  const get = (p) => F.serveArtifactFile(KEY, t.bucket, "u1", id, parts[5], p, (u) => ART.artifactsOf(t.bucket, u));
  const page = await get("index.html");
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /script-src 'self' /);
  assert.match(page.headers.get("content-security-policy"), /^sandbox allow-scripts/);
  assert.doesNotMatch(page.headers.get("content-security-policy"), /allow-same-origin/);
  assert.equal((await get("style.css")).headers.get("content-type"), "text/css; charset=utf-8");
  assert.equal(await (await get("style.css")).text(), "body{color:red}");
  assert.equal((await get("img/a.png")).headers.get("content-type"), "image/png");
  assert.match(await (await get("about.html")).text(), /about/);
  assert.equal((await get("nope.css")).status, 404);
  assert.equal((await F.serveArtifactFile(KEY, t.bucket, "u1", id, "e1." + "x".repeat(43), "index.html", (u) => ART.artifactsOf(t.bucket, u))).status, 404, "a bad pass");
  // Not public: the k. pass is refused; once public it works.
  const k = (await F.filesAddress(KEY, "u1", id, { pub: true })).split("/k.")[1].split("/")[0];
  assert.equal((await F.serveArtifactFile(KEY, t.bucket, "u1", id, "k." + k, "index.html", (u) => ART.artifactsOf(t.bucket, u))).status, 404);
  await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ share: id, public: true }) }), KEY, t.bucket, "u1");
  assert.equal((await F.serveArtifactFile(KEY, t.bucket, "u1", id, "k." + k, "style.css", (u) => ART.artifactsOf(t.bucket, u))).status, 200);
  // A single-file page keeps its old address.
  const one = await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ open: bid }) }), KEY, t.bucket, "u1")).json();
  assert.match(one.url, /artifact-files/, "b has a supporting file");
  t.files["c.html"] = "<p>c</p>";
  const c = idOf(await t.call({ file_path: "c.html", icon: "x" }));
  assert.match((await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ open: c }) }), KEY, t.bucket, "u1")).json()).url, /^\/api\/coder\/artifact-page\//);
  // Deleting the page drops its versions and blobs.
  await t.envApi({ op: "delete", id });
  assert.equal([...t.bucket.m.keys()].filter((x) => x.includes("/" + id + "/")).length, 0);
});

test("A3 the asset store: upload one or several (text alone), url returned and served, copy with from_url + asset_ids, list scope assets, delete one by id", async () => {
  const t = harness({ "p.html": "<title>P</title>", "a.png": PNG, "b.png": PNG, "notes.md": "# n" });
  const id = idOf(await t.call({ file_path: "p.html", icon: "x" }));
  const up = await t.call({ action: "publish", url: id, asset: true, file_path: "a.png" });
  assert.equal(up.code, 0, up.output);
  const a = JSON.parse(up.output.split("\nReference")[0]);
  assert.match(a.id, /^[0-9a-f]{32}$/);
  assert.equal(a.url, "https://gofarther.dev/api/coder/artifact-asset/u1/" + id + "/" + a.id);
  assert.equal(a.contentType, "image/png");
  const served = await F.serveArtifactAsset(t.bucket, "u1", id, a.id);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");
  const many = await t.call({ url: id, asset: true, file_paths: ["b.png", "a.png"] });
  assert.equal(JSON.parse(many.output.split("\nReference")[0]).uploaded.length, 2);
  assert.match(R.artifactInputProblem({ url: id, asset: true, file_paths: ["notes.md", "a.png"] }), /call of its own with file_path/);
  assert.match(R.artifactInputProblem({ url: id, asset: true, file_paths: Array(26).fill("a.png") }), /1 to 25/);
  assert.match(R.artifactInputProblem({ asset: true, file_path: "a.png" }), /takes url/);
  assert.equal(R.artifactInputProblem({ url: id, asset: true, file_path: "notes.md" }), "");
  const la = await t.call({ action: "list", scope: "assets", url: id });
  assert.equal(JSON.parse(la.output).assets.length, 3);
  // A page with assets opens through the files route (its CSP lets it load them).
  assert.match((await (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify({ open: id }) }), KEY, t.bucket, "u1")).json()).url, /artifact-files/);
  // Copy into another page.
  t.files["q.html"] = "<title>Q</title>";
  const q = idOf(await t.call({ file_path: "q.html", icon: "x" }));
  const cp = await t.call({ url: q, asset: true, from_url: id, asset_ids: [a.id] });
  assert.equal(cp.code, 0, cp.output);
  assert.equal(JSON.parse(cp.output).copied[0].from, a.id);
  assert.match(R.artifactInputProblem({ url: q, asset: true, from_url: id, asset_ids: [a.id, a.id] }), /distinct/);
  // Delete one asset, with the owner's card.
  const del = await t.call({ action: "delete", url: id, path: a.id });
  assert.equal(del.code, 0, del.output);
  assert.ok(t.cards.some((c) => /Remove the asset/.test(c.what)));
  assert.equal((await F.serveArtifactAsset(t.bucket, "u1", id, a.id)).status, 404);
  assert.match(R.artifactInputProblem({ action: "delete", url: id, path: "index.html" }), /path is its id/);
});

test("A4 read with path / paths: a published file or an asset; small text inline, binary saved to a file", async () => {
  const t = harness({ "p.html": "<title>P</title><p>hi</p>", "s.css": "a{}", "a.png": PNG });
  const id = idOf(await t.call({ file_path: "p.html", icon: "x", files: { "s.css": "s.css", "a.png": "a.png" } }));
  const one = await t.call({ action: "read", url: id, path: "s.css" });
  assert.equal(JSON.parse(one.output.split("\n").slice(1).join("\n")).text, "a{}");
  const two = await t.call({ action: "read", url: id, paths: ["index.html", "a.png", "missing.js"] });
  const got = JSON.parse(two.output.split("\n").slice(1).join("\n")).files;
  assert.match(got[0].text, /<p>hi<\/p>/);
  assert.match(got[1].savedTo, /^\/work\/files\/page-/);
  assert.match(got[2].error, /no published file missing.js/);
  const up = JSON.parse((await t.call({ url: id, asset: true, file_path: "a.png" })).output.split("\nReference")[0]);
  const asset = await t.call({ action: "read", url: id, path: up.id });
  assert.match(asset.output, /savedTo/);
  assert.match(R.artifactInputProblem({ action: "open", url: id, path: "x" }), /path/);
});

test("A5 versions kept for real: read an older version (ver), restore it as the newest, the Pages page's Versions and Restore", async () => {
  const t = harness({ "v.html": "<title>V</title><p>one</p>", "s.css": "a{color:red}" });
  const id = idOf(await t.call({ file_path: "v.html", icon: "x", files: { "s.css": "s.css" } }));
  t.files["v.html"] = "<title>V</title><p>two</p>"; t.files["s.css"] = "a{color:blue}";
  await t.call({ file_path: "v.html", url: id, files: { "s.css": "s.css" }, label: "Blue" });
  const old = await t.call({ action: "read", url: id, ver: 1 });
  assert.match(old.output, /version 1 of 2/);
  assert.match(old.output, /<p>one<\/p>/);
  assert.equal((await t.envApi({ op: "file", id, path: "s.css", ver: 1 })).text, "a{color:red}");
  assert.match((await t.call({ action: "read", url: id, ver: 9 })).output, /has no version 9/);
  // The Pages page: versions, then Restore version 1.
  const post = async (body) => (await ART.artifactPages(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), KEY, t.bucket, "u1")).json();
  const vs = await post({ versions: id });
  assert.deepEqual(vs.versions.map((v) => [v.version, v.files]), [[2, true], [1, true]]);
  assert.equal(vs.versions[0].label, "Blue");
  const r = await post({ restore: id, version: 1 });
  assert.equal(r.version, 3);
  assert.match((await t.envApi({ op: "read", id })).html, /<p>one<\/p>/);
  assert.equal((await t.envApi({ op: "file", id, path: "s.css" })).text, "a{color:red}");
  assert.equal((await post({ versions: id })).versions[0].label, "Restored version 1");
});

test("A6 preflight.js: at most 8 KiB, a module whose default export is a function, else refused", async () => {
  assert.equal(F.preflightProblem("export default function (page) { return true; }"), "");
  assert.equal(F.preflightProblem("export default async (p) => 1"), "");
  assert.match(F.preflightProblem("module.exports = () => 1"), /default export is a function/);
  assert.match(F.preflightProblem("export default 42"), /default export is a function/);
  assert.match(F.preflightProblem("export default function(){}" + "//".padEnd(9000, "x")), /at most 8 KiB/);
  const t = harness({ "p.html": "<title>P</title>", "pf.js": "const x = 1;", "ok.js": "export default function (page) {}" });
  assert.match((await t.call({ file_path: "p.html", icon: "x", files: { "preflight.js": "pf.js" } })).output, /preflight\.js must be a JavaScript module/);
  const ok = await t.call({ file_path: "p.html", icon: "x", files: { "preflight.js": "ok.js" } });
  assert.equal(ok.code, 0, ok.output);
  assert.match((await t.envApi({ op: "file", id: idOf(ok), path: "preflight.js" })).text, /export default/);
});

test("A7 pin / unpin and pin: true on publish; pinned pages first with a marker on the Pages page", async () => {
  const t = harness({ "a.html": "<title>A</title>", "b.html": "<title>B</title>" });
  const a = idOf(await t.call({ file_path: "a.html", icon: "x", pin: true }));
  const b = idOf(await t.call({ file_path: "b.html", icon: "x" }));
  const list = async () => (await ART.artifactNow(KEY, t.bucket, "u1", {}, { op: "list" })).artifacts;
  assert.equal((await list()).find((x) => x.id === a).pinned, true);
  assert.equal((await t.call({ action: "unpin", url: a })).code, 0);
  assert.equal((await list()).find((x) => x.id === a).pinned, undefined);
  assert.match((await t.call({ action: "pin", url: b })).output, /Pinned the page “B”/);
  const pages = (await (await ART.artifactPages(new Request("https://x/"), KEY, t.bucket, "u1")).json()).pages;
  assert.equal(pages.find((p) => p.id === b).pinned, true);
  assert.match(R.artifactInputProblem({ action: "read", url: a, pin: true }), /pin is for action publish only/);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /\(b\.pinned \? 1 : 0\) - \(a\.pinned \? 1 : 0\)/);
});

test("A8 the title fallback: the HTML's own <title> counts only in its first 8 KB", () => {
  assert.equal(R.artifactPageOf("x.html", b64("<title>Own</title><p>"), "Fallback").title, "Own");
  assert.equal(R.artifactPageOf("x.html", b64("<p>" + "a".repeat(9000) + "</p><title>Late</title>"), "Fallback").title, "Fallback");
  assert.equal(R.artifactPageOf("x.html", b64("<p>no title</p>"), "Fallback").title, "Fallback");
});

test("A9 the page's database: query (where / orderBy / limit) and batch (all or none), from the tool and from the page", async () => {
  const col = { a: { n: 3, tags: ["x"] }, b: { n: 1 }, c: { n: 2, tags: ["y"] }, d: { m: 1 } };
  assert.deepEqual(DB.runQuery(col, { where: [["n", ">=", 2]] }).map((d) => d.id), ["a", "c"]);
  assert.deepEqual(DB.runQuery(col, { orderBy: { field: "n", dir: "desc" }, limit: 2 }).map((d) => d.id), ["a", "c"]);
  assert.deepEqual(DB.runQuery(col, { orderBy: ["n"] }).map((d) => d.id), ["b", "c", "a", "d"], "missing the field sorts last");
  assert.deepEqual(DB.runQuery(col, { where: [["tags", "array-contains", "y"]] }).map((d) => d.id), ["c"]);
  assert.deepEqual(DB.runQuery(col, { where: [["n", "in", [1, 3]]] }).map((d) => d.id), ["a", "b"]);
  assert.match(DB.queryProblem({ where: [["n", "~", 1]] }), /op is one of/);
  assert.match(DB.queryProblem({ limit: 0 }), /1 to 1000/);
  const b = memBucket();
  const p = await ART.artifactNow(KEY, b, "u1", { kind: "coder" }, { html: "<html><head></head><body></body></html>", title: "T", capabilities: { db: {} } });
  const db = (x) => ART.artifactNow(KEY, b, "u1", {}, { op: "db", id: p.id, ...x });
  const w = await db({ dbOp: "batch", writes: [{ op: "set", collection: "t", doc: "a", data: { n: 2 } }, { op: "set", collection: "t", doc: "b", data: { n: 5 } }, { op: "update", collection: "t", doc: "a", data: { done: true }, if_version: 1 }] });
  assert.equal(w.written, 3);
  assert.deepEqual((await db({ dbOp: "query", collection: "t", query: { where: [["n", ">", 1]], orderBy: { field: "n", dir: "desc" } } })).docs.map((d) => [d.id, d.data]), [["b", { n: 5 }], ["a", { n: 2, done: true }]]);
  const bad = await db({ dbOp: "batch", writes: [{ op: "delete", collection: "t", doc: "a", if_version: 2 }, { op: "set", collection: "t", doc: "c", data: [1] }] });
  assert.match(bad.error, /write 2: .*nothing was written/);
  assert.equal((await db({ dbOp: "get", collection: "t", doc: "a" })).doc.n, 2, "all or none: the delete did not happen");
  // From the page: POST query / batch at its signed address; the runtime script has query and batch.
  const k = await PG.dbPass(KEY, "u1", p.id);
  const u = new URL("https://x/api/coder/artifact-db/u1/" + p.id + "?k=" + k);
  const post = async (body) => (await PG.serveArtifactDb(new Request(u, { method: "POST", body: JSON.stringify(body) }), KEY, b, "u1", p.id, u)).json();
  // (2026-12-07: the signed address only reads by default; a batch there is refused, a query answers.)
  assert.match((await post({ op: "batch", writes: [{ op: "set", collection: "t", doc: "z", data: { n: 9 } }] })).error, /not found/);
  assert.deepEqual((await post({ op: "query", collection: "t", query: { where: [["n", "==", 5]] } })).docs.map((d) => d.id), ["b"]);
  const page = await PG.withCapabilities(KEY, b, "u1", p.id, "<html><head></head><body></body></html>");
  assert.match(page.html, /query:function\(c,o\)/);
  assert.match(page.html, /batch:function\(w\)/);
});

test("A10 scripts from the allowed CDNs must name an exact version", async () => {
  for (const ok of ["https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js", "https://unpkg.com/@babel/standalone@7.24.7/babel.min.js", "https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js", "https://cdn.tailwindcss.com/3.4.17", "https://code.jquery.com/jquery-3.7.1.min.js"]) assert.equal(E.cdnUrlProblem(ok), "", ok);
  for (const bad of ["https://cdn.jsdelivr.net/npm/react/umd/react.js", "https://unpkg.com/react@18", "https://unpkg.com/react@latest", "https://unpkg.com/react@^18.2.0", "https://cdnjs.cloudflare.com/ajax/libs/react/18/react.js", "https://cdn.tailwindcss.com", "https://code.jquery.com/jquery-latest.min.js"]) assert.notEqual(E.cdnUrlProblem(bad), "", bad);
  const t = harness({ "p.html": "<title>P</title><script src=\"https://unpkg.com/react@18/umd/react.js\"></script>", "ok.html": "<title>P</title><script src=\"https://unpkg.com/react@18.3.1/umd/react.js\"></script>", "m.js": "import x from 'https://cdn.jsdelivr.net/npm/lodash/lodash.js'" });
  const r = await t.call({ file_path: "p.html", icon: "x" });
  assert.match(r.output, /does not name an exact version: https:\/\/unpkg\.com\/react@18\/umd\/react\.js names the version "18", not an exact one.*Nothing was published/);
  assert.equal((await t.call({ file_path: "ok.html", icon: "x" })).code, 0);
  assert.match((await t.call({ file_path: "ok.html", icon: "x", files: { "m.js": "m.js" } })).output, /m\.js loads a script/);
  assert.match(R.ARTIFACT_DESCRIPTION, /never react, react@18 or @latest/);
});

test("A11 the tool's description and inputs name everything, with no other product's name", () => {
  const props = R.ARTIFACT_TOOL.function.parameters.properties;
  for (const k of ["edits", "files", "root", "asset", "file_paths", "from_url", "asset_ids", "path", "paths", "ver", "pin"]) assert.ok(props[k], k);
  assert.deepEqual(props.action.enum, ["publish", "list", "read", "delete", "open", "pin", "unpin", "quickstart"]); // (quickstart: group C)
  assert.ok(props.scope.enum.includes("files") && props.scope.enum.includes("assets"));
  for (const w of ["**Supporting files**", "preflight.js", "asset store", "`edits`", "**pin** / **unpin**", "`ver`"]) assert.ok(R.ARTIFACT_DESCRIPTION.includes(w), w);
  assert.match(R.artifactInputProblem({ action: "nope" }), /action must be one of/);
  for (const src of ["../container/coder-artifact-edits.mjs", "../src/coder-artifact-files.mjs", "../src/coder-artifact-db.mjs"]) {
    const code = readFileSync(new URL(src, import.meta.url), "utf8");
    // Strings a user can see (error lines) never name another product.
    for (const m of code.matchAll(/"error: [^"]*"/g)) assert.doesNotMatch(m[0], /Claude|Anthropic/, m[0]);
  }
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";

test("browser: /pages shows pinned pages first with a marker, Pin/Unpin, Versions and Restore", { skip: !chromium && "playwright not installed" }, async () => {
  const data = { pages: [
    { id: "pweekly00001", title: "Weekly numbers", version: 3, at: Date.now() - 5 * 86400e3, updated: Date.now() - 2 * 3600e3 },
    { id: "pcartflow001", title: "Cart checkout flow", version: 2, at: Date.now() - 86400e3, updated: Date.now() - 86400e3, pinned: true },
  ], versions: { pweekly00001: [{ version: 3, at: new Date(Date.now() - 2 * 3600e3).toISOString(), label: "Blue chart", files: true }, { version: 2, at: new Date(Date.now() - 86400e3).toISOString(), files: true }, { version: 1, at: new Date(Date.now() - 3 * 86400e3).toISOString(), files: false }] } };
  const posts = [];
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      const j = (o) => route.fulfill({ contentType: "application/json", body: JSON.stringify(o) });
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/coder/pages" && m === "POST") {
          const body = JSON.parse(route.request().postData() || "{}"); posts.push(body);
          if (body.pin || body.unpin) { const p = data.pages.find((x) => x.id === (body.pin || body.unpin)); if (body.pin) p.pinned = true; else delete p.pinned; return j({ ok: true, pages: data.pages }); }
          if (body.versions) { const vs = data.versions[body.versions] || []; return j({ ok: true, version: vs[0] ? vs[0].version : 1, versions: vs }); }
          if (body.restore) { const vs = data.versions[body.restore]; const n = vs[0].version + 1; vs.unshift({ version: n, at: new Date().toISOString(), label: "Restored version " + body.version, files: true }); data.pages.find((x) => x.id === body.restore).updated = Date.now(); return j({ ok: true, version: n, pages: data.pages }); }
        }
        if (u.pathname === "/api/coder/pages") return j({ ok: true, pages: data.pages });
        if (u.pathname === "/api/coder/github") return j({ connected: true, login: "ana" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        return j({});
      }
      const isApp = ["/", "/pages"].includes(u.pathname);
      const file = path.join(PUB, isApp ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/pages", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-pages-box .cd-pgc", { timeout: 15000 });
    const titles = await page.$$eval(".cd-pages-box .cd-pgc b", (l) => l.map((b) => b.textContent));
    assert.deepEqual(titles, ["Pinned Cart checkout flow", "Weekly numbers"], "pinned first, with its marker");
    mkdirSync(SHOTS, { recursive: true });
    await page.locator(".cd-pages-box").screenshot({ path: path.join(SHOTS, "pages-a-1130-pinned.png") });
    // Pin the other one.
    await page.click('[data-pg-more="pweekly00001"]');
    await page.click('[data-pg-pin="pweekly00001"]');
    await page.waitForFunction(() => document.querySelectorAll(".cd-pages-box .is-pinned").length === 2);
    assert.deepEqual(posts.at(-1), { pin: "pweekly00001" });
    await page.click('[data-pg-more="pweekly00001"]');
    await page.click('[data-pg-pin="pweekly00001"]');
    await page.waitForFunction(() => document.querySelectorAll(".cd-pages-box .is-pinned").length === 1);
    // Versions, then Restore version 2.
    await page.click('[data-pg-more="pweekly00001"]');
    await page.click('[data-pg-vers="pweekly00001"]');
    await page.waitForSelector(".cd-list-ver");
    assert.deepEqual(await page.$$eval(".cd-list-ver b", (l) => l.map((b) => b.textContent)), ["Version 3", "Version 2", "Version 1"]);
    assert.equal(await page.locator(".cd-list-ver").nth(0).locator(".cd-list-tag").textContent(), "Current");
    assert.equal(await page.locator(".cd-list-ver").nth(2).locator(".cd-list-tag").textContent(), "Not kept");
    await page.locator(".mm-vers .mks-box").screenshot({ path: path.join(SHOTS, "pages-a-1130-versions.png") });
    await page.click('[data-pg-restore="2"]');
    await page.waitForSelector(".cd-sure-box >> text=Restore version 2");
    await page.locator(".cd-sure-box:has-text('Restore version 2')").screenshot({ path: path.join(SHOTS, "pages-a-1130-restore-ask.png") });
    await page.locator(".cd-sure-box:has-text('Restore version 2') button:has-text('Restore')").last().click();
    await page.waitForFunction(() => [...document.querySelectorAll(".cd-list-ver b")].some((b) => b.textContent === "Version 4"));
    assert.deepEqual(posts.find((p) => p.restore), { restore: "pweekly00001", version: 2 });
    assert.match(await page.locator(".cd-list-ver").nth(0).textContent(), /Restored version 2/);
    await page.locator(".mm-vers .mks-box").screenshot({ path: path.join(SHOTS, "pages-a-1130-restored.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: a multi-file page loads its stylesheet, script and image by relative URL inside the sandboxed frame", { skip: !chromium && "playwright not installed" }, async () => {
  const t = harness({ "s/index.html": "<!doctype html><title>Multi</title><link rel=stylesheet href=style.css><script src=app.js></script><body><h1 id=h>Hello</h1><img id=i src=img/dot.svg></body>", "s/style.css": "h1{color:rgb(200, 0, 0)}", "s/app.js": "addEventListener('DOMContentLoaded',()=>{document.getElementById('h').dataset.js='ran'})", "s/dot.svg": "<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><rect width='10' height='10'/></svg>" });
  const id = idOf(await t.call({ file_path: "s/index.html", icon: "x", root: "s", files: { "style.css": "style.css", "app.js": "app.js", "img/dot.svg": "dot.svg" } }));
  const addr = await F.filesAddress(KEY, "u1", id);
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/host.html") return route.fulfill({ contentType: "text/html", body: "<iframe id=f sandbox='allow-scripts' src='" + addr + "' width=400 height=300></iframe>" });
      const parts = u.pathname.replace(/^\/api\/coder\//, "").split("/");
      const res = await F.serveArtifactFile(KEY, t.bucket, parts[1], parts[2], parts[3], parts.slice(4).join("/"), (x) => ART.artifactsOf(t.bucket, x));
      return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
    });
    await page.goto("https://gofarther.test/host.html");
    const f = page.frameLocator("#f");
    await f.locator("h1[data-js=ran]").waitFor({ timeout: 10000 });
    assert.equal(await f.locator("h1").evaluate((e) => getComputedStyle(e).color), "rgb(200, 0, 0)");
    assert.equal(await f.locator("#i").evaluate((e) => e.naturalWidth), 10);
  } finally { await browser.close(); }
});
