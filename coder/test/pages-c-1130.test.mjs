// PAGES, GROUP C (2026-11-30): page types and design help. Claude Code's Artifact quickstart, type_url, scope "types" and
// the type filter, its design systems, and its artifact-design / -diagramming / -capabilities skills, in Coder's names:
// coder:type/<id> types (src/coder-page-types/), the artifact tool's quickstart (container/coder-page-quickstart.mjs), the
// built-in page skills and the /slides and /design commands (container/coder-page-skills.mjs), and /pages' type filter and
// "New from template" (public/coder.js).
//
// Screenshots (one per type, deviceScaleFactor 2) are written to docs/screens/pages-c-1130-*.png when PAGES_C_SCREENS=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import * as T from "../src/coder-page-types/index.mjs";
import { evalSheet } from "../src/coder-page-types/sheets.mjs";
import { parseCsv, fromFile } from "../src/coder-page-types/dashboard.mjs";
import * as ART from "../src/coder-artifacts.mjs";
import * as Q from "../container/coder-page-quickstart.mjs";
import * as R from "../container/coder-resources.mjs";
import { PAGE_SKILLS, PAGE_SKILL_NAMES, withPageSkills } from "../container/coder-page-skills.mjs";
import { slashSkill, skillsListing } from "../container/coder-skills.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };
const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } }; };
const meta = { kind: "coder" };
const SHOTS = process.env.PAGES_C_SCREENS === "1";
const shotDir = new URL("../../docs/screens/", import.meta.url).pathname;

test("PC1 the types: Coder's own ids, the same on the machine and the server; list with scope types; every sample normalizes", () => {
  assert.deepEqual([...T.TYPE_IDS], [...Q.PAGE_TYPE_IDS]);
  assert.deepEqual(T.TYPE_IDS, ["slides", "docs", "sheets", "dashboard", "whiteboard", "design", "design-system", "data", "motion"]);
  for (const id of T.TYPE_IDS) {
    assert.equal(T.typeIdOf("coder:type/" + id), id);
    assert.equal(T.typeIdOf(T.PAGE_TYPES[id].name), id);
    assert.ok(!T.PAGE_TYPES[id].normalize(T.PAGE_TYPES[id].sample).error, id);
    assert.ok(!/claude|anthropic/i.test(T.PAGE_TYPES[id].instructions + T.PAGE_TYPES[id].description), "no product names in " + id);
  }
  assert.equal(T.typeIdOf("https://elsewhere/x"), "");
  assert.deepEqual(T.typeRows().map((r) => r.type_url), T.TYPE_IDS.map((t) => "coder:type/" + t));
  assert.deepEqual(T.typeRows().filter((r) => r.takes_design_system).map((r) => r.id), ["slides", "design"]);
});

test("PC2 quickstart answers: document → Docs, slides → Slides with design systems, design → Design, other → the remaining types; design_systems false leaves them out; bad intent refused", async () => {
  const b = memBucket();
  const ds = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "coder:type/design-system", title: "Harbor" }, { now: 1000 });
  assert.ok(ds.ok, ds.error);
  const qs = async (intent, extra = {}) => { const r = await ART.artifactNow(KEY, b, "u1", meta, { op: "quickstart", intent, ...extra }); assert.ok(r.ok, r.error); return JSON.parse(r.text); };
  const doc = await qs("document");
  assert.equal(doc.start_from.type_url, "coder:type/docs");
  assert.match(doc.instructions, /"markdown"/);
  assert.match(doc.instructions, /How to start it: call the artifact tool with action publish, type_url "coder:type\/docs"/);
  assert.equal(doc.design_systems, undefined);
  const sl = await qs("slides");
  assert.equal(sl.start_from.type_url, "coder:type/slides");
  assert.deepEqual(sl.design_systems, [{ url: ds.id, title: "Harbor", default: true }]);
  assert.match(sl.skills, /page-design skill/);
  assert.equal((await qs("slides", { design_systems: false })).design_systems, undefined);
  assert.equal((await qs("design")).start_from.type_url, "coder:type/design");
  const other = await qs("other");
  assert.equal(other.start_from, null);
  assert.deepEqual(other.types.map((t) => t.id), ["sheets", "dashboard", "whiteboard", "design-system", "data", "motion"]);
  assert.ok(other.types.every((t) => t.instructions.length > 100));
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "quickstart", intent: "poster" })).error, /intent must be one of/);
  // (Read-only: nothing was written.)
  const before = b.m.size; await qs("slides"); assert.equal(b.m.size, before);
  // (No design system yet: the note says how to make one.)
  assert.match((await ART.artifactNow(KEY, memBucket(), "u2", meta, { op: "quickstart", intent: "design" })).text, /no design system yet/);
});

test("PC3 the artifact tool's inputs: quickstart, type_url, type, scope types, design_system, a .json data file; old checks kept", () => {
  const p = R.ARTIFACT_TOOL.function.parameters.properties;
  assert.deepEqual(p.action.enum, ["publish", "list", "read", "delete", "open", "pin", "unpin", "quickstart"]);
  assert.deepEqual(p.scope.enum, ["mine", "shared", "all", "types", "files", "assets"]);
  for (const k of ["intent", "design_systems", "type_url", "type", "design_system"]) assert.ok(p[k], k);
  assert.deepEqual(p.intent.enum, ["document", "slides", "design", "other"]);
  assert.match(R.ARTIFACT_DESCRIPTION, /your first call is `action: "quickstart"`/);
  assert.match(R.ARTIFACT_DESCRIPTION, /load the page-design skill/);
  assert.ok(!/claude\.ai|Anthropic/.test(R.ARTIFACT_DESCRIPTION));
  const bad = R.artifactInputProblem;
  assert.equal(bad({ action: "quickstart", intent: "slides" }), "");
  assert.equal(bad({ action: "quickstart", intent: "other", design_systems: false }), "");
  assert.match(bad({ action: "quickstart" }), /quickstart takes intent/);
  assert.match(bad({ action: "quickstart", intent: "slides", title: "x" }), /only intent and design_systems/);
  assert.match(bad({ action: "list", intent: "slides" }), /for action quickstart only/);
  assert.equal(bad({ action: "list", scope: "types" }), "");
  assert.equal(bad({ action: "list", type: "coder:type/slides", limit: 5 }), "");
  assert.match(bad({ action: "list", type: "poster" }), /type must be one of Coder's page types/);
  assert.match(bad({ action: "list", scope: "types", type: "slides" }), /leave type out/);
  assert.equal(bad({ type_url: "coder:type/slides", title: "Deck" }), "");
  assert.equal(bad({ type_url: "coder:type/slides", title: "Deck", file_path: "deck.json", design_system: "pabcdefghij" }), "");
  assert.match(bad({ type_url: "coder:type/poster" }), /type_url must be one of/);
  assert.match(bad({ type_url: "coder:type/slides", url: "pabcdefghij" }), /leave url out/);
  assert.match(bad({ type_url: "coder:type/slides", file_path: "deck.html" }), /a \.json file/);
  assert.match(bad({ file_path: "deck.json" }), /pass url \(that page\)/);
  assert.equal(bad({ file_path: "deck.json", url: "pabcdefghij" }), "");
  assert.match(bad({ type_url: "coder:type/docs", capabilities: { db: {} } }), /capabilities its type gives it/);
  assert.match(bad({ action: "read", url: "pabcdefghij", type_url: "coder:type/docs" }), /for action publish/);
  assert.match(bad({ type: "slides", file_path: "a.html" }), /type is for action list only/);
  // (the old ones)
  assert.equal(bad({ action: "list", limit: 10, scope: "all" }), "");
  assert.equal(bad({ action: "pin", url: "pabcdefghij" }), ""); // (pin: group A)
  assert.match(bad({}), /publish takes file_path/);
  assert.equal(bad({ file_path: "a.html" }), "");
});

test("PC4 the server: a page from a type (sample or given data), its data kept and read back, updated with data not HTML, the type filter, delete drops the data", async () => {
  const b = memBucket();
  const s = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "slides", title: "Launch deck" }, { now: 1000, chat: "c1" });
  assert.ok(s.ok, s.error);
  assert.deepEqual(s.capabilities, {});
  assert.match(s.text, /made from the slides type \(coder:type\/slides\)/);
  const page = b.m.get("coder/u1/artifacts/pages/" + s.id + ".html");
  assert.match(page, /<title>Launch deck<\/title>/);
  assert.match(page, /<meta name="page-type" content="slides">/);
  const d = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "docs", data: { title: "Plan", markdown: "# Plan\n\nHi" } }, { now: 2000, chat: "c1" });
  assert.deepEqual(d.capabilities, { db: {}, downloads: {} }, "Docs gets its database and files");
  const read = await ART.artifactNow(KEY, b, "u1", meta, { op: "read", id: d.id });
  assert.equal(read.type, "coder:type/docs");
  assert.deepEqual(read.data, { title: "Plan", markdown: "# Plan\n\nHi" });
  const up = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", id: d.id, base: 1, data: { title: "Plan", markdown: "# Plan v2" } }, { now: 3000, chat: "c1" });
  assert.equal(up.version, 2);
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", id: d.id, base: 2, html: "<p>x</p>", title: "Plan" }, { chat: "c1" })).error, /viewer stays fixed\. Publish its data file/);
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", id: d.id, base: 2, type: "sheets", data: {} }, { chat: "c1" })).error, /a page keeps its type/);
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "slides", data: { slides: [] } })).error, /needs `slides`.*Nothing was published/);
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "poster" })).error, /not one of Coder's page types/);
  const plain = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", html: "<p>p</p>", title: "Plain" }, { now: 4000, chat: "c1" });
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", id: plain.id, base: 1, data: { a: 1 } }, { chat: "c1" })).error, /is a plain page/);
  const listed = await ART.artifactNow(KEY, b, "u1", meta, { op: "list", type: "coder:type/docs" });
  assert.deepEqual([listed.total, listed.artifacts[0].id, listed.artifacts[0].type], [1, d.id, "coder:type/docs"]);
  assert.equal((await ART.artifactNow(KEY, b, "u1", meta, { op: "list", scope: "types" })).types.length, 9);
  await ART.artifactNow(KEY, b, "u1", meta, { op: "delete", id: d.id });
  assert.ok(!b.m.has("coder/u1/artifacts/data/" + d.id + ".json"));
});

test("PC5 a design system attaches to Slides and Design: its tokens are in the page; refused on other types or a page that isn't one; kept on an update", async () => {
  const b = memBucket();
  const ds = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "design-system", data: { name: "Plum", tokens: { light: { accent: "#7a2f8f", bg: "#fffafc" }, dark: { accent: "#d59ae6" } }, font: { body: "Lora, serif", googleFonts: ["Lora"] }, radius: "4px" } }, { now: 1000 });
  assert.ok(ds.ok, ds.error);
  const sl = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "slides", designSystem: ds.id }, { now: 2000, chat: "c" });
  assert.ok(sl.ok, sl.error);
  let html = b.m.get("coder/u1/artifacts/pages/" + sl.id + ".html");
  assert.match(html, /--accent:#7a2f8f/);
  assert.match(html, /--accent:#d59ae6/);
  assert.match(html, /--font:Lora, serif/);
  assert.match(html, /fonts\.googleapis\.com\/css2\?family=Lora/);
  assert.match(html, /--radius:4px/);
  assert.match(sl.text, /with the design system/);
  const up = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", id: sl.id, base: 1, data: T.PAGE_TYPES.slides.sample }, { now: 3000, chat: "c" });
  assert.ok(up.ok);
  assert.match(b.m.get("coder/u1/artifacts/pages/" + sl.id + ".html"), /--accent:#7a2f8f/, "kept on an update that leaves it out");
  await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", id: sl.id, base: 2, designSystem: "" }, { now: 4000, chat: "c" });
  assert.doesNotMatch(b.m.get("coder/u1/artifacts/pages/" + sl.id + ".html"), /#7a2f8f/, "\"\" takes it off");
  const dz = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "design", designSystem: ds.id }, { now: 5000 });
  assert.match(b.m.get("coder/u1/artifacts/pages/" + dz.id + ".html"), /--accent:#7a2f8f/);
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "sheets", designSystem: ds.id })).error, /takes no design system/);
  assert.match((await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "slides", designSystem: sl.id })).error, /is not one of the owner's Design System pages/);
  // (A value that would break out of its CSS declaration is dropped.)
  const evil = await ART.artifactNow(KEY, b, "u1", meta, { op: "publish", type: "design-system", data: { tokens: { light: { accent: "red;}</style><script>x()</script>", bg: "#fff" } } } });
  assert.doesNotMatch(b.m.get("coder/u1/artifacts/pages/" + evil.id + ".html"), /<script>x\(\)/);
});

test("PC6 the formulas: references, ranges, SUM, AVERAGE, MIN, MAX, COUNT, ROUND, precedence, errors and cycles", () => {
  const v = evalSheet({ A1: "2", A2: "3", A3: "5", B1: "=A1+A2*A3", B2: "=SUM(A1:A3)", B3: "=AVERAGE(A1:A3)", B4: "=(A1+A2)*2^2", B5: "=MIN(A1:A3)+MAX(A1:A3)+COUNT(A1:A3)", B6: "=ROUND(10/3, 2)", C1: "=1/0", C2: "=C3", C3: "=C2", C4: "=FOO(1)", C5: "=A1+", C6: "=$A$1*-1", C7: "=C1+1", D1: "hello", D2: "=D1&\" world\"", D3: "=a1*10", D4: "=SUM(B1:B2)" });
  assert.deepEqual([v.B1, v.B2, v.B3, v.B4, v.B5, v.B6], [17, 10, 10 / 3 === v.B3 ? v.B3 : Math.round(10 / 3 * 1e10) / 1e10, 20, 10, 3.33]);
  assert.deepEqual([v.C1, v.C2, v.C4, v.C5, v.C6, v.C7], ["#DIV/0!", "#CYCLE!", "#NAME?", "#ERROR!", -2, "#DIV/0!"]);
  assert.deepEqual([v.D1, v.D2, v.D3, v.D4], ["hello", "hello world", 20, 27]);
  const n = T.PAGE_TYPES.sheets.normalize({ table: [["a", 1], ["b", 2]], cells: { c1: "=SUM(B1:B2)" } });
  assert.deepEqual(n.data.cells, { A1: "a", B1: "1", A2: "b", B2: "2", C1: "=SUM(B1:B2)" });
  assert.match(T.PAGE_TYPES.sheets.normalize({ cells: { AA1: "x" } }).error, /not one of A1 to Z500/);
});

test("PC7 the dashboard: every number shows its source; numbers worked out from the page's own files; a number with no source is refused", () => {
  const rows = parseCsv('day,amount\n"Mon, early",10\nTue,"1,200"\n');
  assert.deepEqual(rows, [{ day: "Mon, early", amount: "10" }, { day: "Tue", amount: "1,200" }]);
  assert.deepEqual(fromFile({ "s.csv": rows }, { file: "s.csv", column: "amount", op: "sum" }), { value: 1210, how: "Sum of amount in s.csv (2 rows)" });
  const D = T.PAGE_TYPES.dashboard;
  assert.match(D.normalize({ numbers: [{ label: "Revenue", value: 5 }] }).error, /needs `source`/);
  assert.match(D.normalize({ numbers: [{ label: "R", from: { file: "x.csv", column: "a" } }] }).error, /not in `files`/);
  assert.match(D.normalize({ files: { "s.csv": "a\n1" }, numbers: [{ label: "R", from: { file: "s.csv", column: "b" } }] }).error, /no column b/);
  assert.ok(!D.normalize({ sources: [{ id: "s", name: "S" }], numbers: [{ label: "R", value: 5, source: "s" }] }).error);
});

test("PC8 the skills: page-design, page-diagramming and page-capabilities load for Coder; /slides and /design are the owner's commands; a repository's skill of the same name wins", () => {
  assert.deepEqual(PAGE_SKILL_NAMES, ["page-design", "page-diagramming", "page-capabilities", "slides", "design", "design-sync", "whiteboard", "motion"]);
  const by = Object.fromEntries(PAGE_SKILLS.map((s) => [s.name, s]));
  for (const n of ["page-design", "page-diagramming", "page-capabilities"]) assert.ok(by[n].model && by[n].description, n);
  for (const n of ["slides", "design"]) assert.ok(by[n].user && !by[n].model, n);
  const pd = by["page-design"].body;
  for (const rule of [/<title>/, /cdnjs\.cloudflare\.com/, /prefers-color-scheme: dark/, /data-theme="dark"/, /400 px/, /alert\(\), confirm\(\) and prompt\(\) never show/, /window\.print\(\) does nothing/, /exact version/]) assert.match(pd, rule);
  assert.match(by["page-capabilities"].body, /window\.claude\.db\.get/);
  assert.match(by["page-capabilities"].body, /window\.claude\.download/);
  for (const n of ["user", "state", "artifact", "sample", "assets", "mcp", "device"]) assert.ok(by["page-capabilities"].body.includes(n + " ("), n); // (group B capabilities, after the merge)
  for (const s of PAGE_SKILLS) assert.ok(!/claude code|anthropic|claude\.ai/i.test(s.body + s.description), s.name);
  const mine = [{ name: "design", description: "the repo's own", user: true, model: true, body: "x" }];
  const all = withPageSkills(mine);
  assert.equal(all.filter((s) => s.name === "design").length, 1);
  assert.equal(all.find((s) => s.name === "design").description, "the repo's own");
  assert.ok(all.some((s) => s.name === "page-design"));
  const run = slashSkill("/slides our Q4 launch", withPageSkills([]));
  assert.equal(run.skill.name, "slides");
  assert.equal(run.args, "our Q4 launch");
  assert.match(run.skill.body, /intent "slides"/);
  assert.match(slashSkill("/design a sign-in screen", withPageSkills([])).skill.body, /type_url "coder:type\/design"/);
  assert.match(skillsListing(withPageSkills([])), /page-design/);
  // (The machine adds them, and its image has the files.)
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.equal((server.match(/withPageSkills\(withMcpSkills\(/g) || []).length, 2);
  const docker = readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8");
  assert.match(docker, / coder-page-quickstart\.mjs coder-page-skills\.mjs /);
});

test("PC9 the page: /slides and /design in the commands; /pages has a type filter and New from template, which asks the server to create", async () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /\['\/slides', 'Start a slide deck as a page/);
  assert.match(js, /\['\/design', 'Design screens or pages, shown as a page/);
  assert.match(js, /New from template/);
  assert.match(js, /JSON\.stringify\(\{ create: b\.dataset\.pgNew \}\)/);
  assert.match(js, /data-pg-type=/);
  assert.ok(!/Claude|Anthropic/.test(js.slice(js.indexOf("async function showPagesList"), js.indexOf("async function showSchedule"))));
  const css = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
  assert.match(css, /cd-pg-chip/);
  // (The server's side of it.)
  const b = memBucket();
  const req = (method, body) => new Request("https://x/api/coder/pages", { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const got = await (await ART.artifactPages(req("GET"), KEY, b, "u1")).json();
  assert.equal(got.types.length, 9);
  const made = await (await ART.artifactPages(req("POST", { create: "whiteboard" }), KEY, b, "u1")).json();
  assert.ok(made.ok && made.id);
  assert.equal(made.pages[0].type, "whiteboard");
  assert.equal(made.pages[0].title, "Sprint retro");
  assert.equal((await ART.artifactPages(req("POST", { create: "poster" }), KEY, b, "u1")).status, 400);
  await ART.artifactPages(req("POST", { remove: made.id }), KEY, b, "u1");
  assert.ok(![...b.m.keys()].some((k) => k.includes("/data/")));
});

test("PC10 the tool end to end on the machine: quickstart, then a deck started from a .json data file, then listed by type", async () => {
  const b = memBucket();
  const emitted = [], replies = [];
  const files = { "/w/deck.json": Buffer.from(JSON.stringify({ title: "Q4", slides: [{ layout: "title", title: "Q4" }, { title: "Wins", bullets: ["One"] }] })).toString("base64"), "/w/bad.json": Buffer.from("{nope").toString("base64") };
  const h = {
    emit: (e) => emitted.push(e), reply: (t) => replies.push(t), deps: { envApi: (body) => ART.artifactNow(KEY, b, "u1", meta, body, { chat: "c1" }) },
    readFile: async (_d, p) => (files[p] ? { name: p, data: files[p] } : { error: "no such file" }), scrub: (x) => x, plain: (x) => x,
    ownRules: { allow: ["Artifact"] }, wholeRule: (rules, kind, tool) => (rules[kind] || []).includes(tool) ? tool : "", approved: new Set(), seen: new Map(),
  };
  const call = (args) => R.resourceToolCall({ id: "t" + replies.length, name: "artifact", args }, h);
  await call({ action: "quickstart", intent: "slides" });
  assert.match(replies.at(-1), /"type_url": "coder:type\/slides"/);
  await call({ type_url: "coder:type/slides", title: "Q4 review", file_path: "/w/deck.json", icon: "slides" });
  assert.match(replies.at(-1), /Published the artifact “Q4 review”/);
  const pg = emitted.find((e) => e.type === "page");
  assert.ok(pg && pg.id);
  await call({ url: pg.id, file_path: "/w/bad.json" });
  assert.match(replies.at(-1), /not valid JSON/);
  await call({ action: "list", type: "slides" });
  assert.match(replies.at(-1), /"type": "coder:type\/slides"/);
  await call({ action: "list", scope: "types" });
  assert.match(replies.at(-1), /coder:type\/design-system/);
});

// ── IN CHROMIUM: each type renders with its sample data, and works ──
const STUBS = "<script>window.__dl=[];window.__db={};window.claude={download:function(n,d,t){window.__dl.push({name:n,type:t,data:d});return Promise.resolve({offered:true})},db:{get:function(c,d){return Promise.resolve(window.__db[c+'/'+d]||null)},set:function(c,d,v){window.__db[c+'/'+d]=v;return Promise.resolve({ok:true})},list:function(){return Promise.resolve([])},update:function(){return Promise.resolve({})},delete:function(){return Promise.resolve({})}}};</script>";
const withStubs = (html) => html.replace("<head>", "<head>" + STUBS);
async function open(browser, id, { data, ds = null, w = 1280, h = 800, dark = false } = {}) {
  const t = T.PAGE_TYPES[id];
  const n = t.normalize(data || t.sample);
  assert.ok(!n.error, n.error);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light" });
  if (dark) await page.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // (Only the .xlsx maker loads from the network: a small stand-in here, so the test needs no network.)
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (u === "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js") return r.fulfill({ contentType: "text/javascript", body: "window.XLSX={utils:{aoa_to_sheet:function(a){var ws={'!aoa':a};a.forEach(function(row,r){row.forEach(function(v,c){ws[String.fromCharCode(65+c)+(r+1)]={v:v}})});return ws},book_new:function(){return{s:[]}},book_append_sheet:function(b,ws,n){b.s.push([n,ws])}},write:function(b){window.__wb=b;return new Uint8Array([80,75,3,4]).buffer}};" });
    return u.startsWith("http") ? r.abort() : r.continue();
  });
  await page.setContent(withStubs(t.render(n.data, { ds, title: n.data.title || n.data.name })), { waitUntil: "load" });
  await page.waitForTimeout(150);
  return { page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; mkdirSync(shotDir, { recursive: true }); await page.screenshot({ path: shotDir + "pages-c-1130-" + name + ".png" }); };

test("PC11 in Chromium: Slides — arrow keys, the counter, presenter notes, the address keeps the slide; a design system colors it", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "slides");
    assert.equal(await page.textContent("#count"), "1 / 5");
    await shot(page, "slides");
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
    assert.equal(await page.textContent("#count"), "3 / 5");
    assert.equal(await page.textContent(".slide .value"), "42%");
    await page.keyboard.press("s");
    assert.ok(await page.evaluate(() => document.body.classList.contains("presenter")));
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.textContent("#notesText"), "Spend a minute on each.");
    assert.equal(await page.evaluate(() => location.hash), "#2");
    await page.keyboard.press("End");
    assert.equal(await page.textContent("#count"), "5 / 5");
    const box = await page.evaluate(([s_, a_]) => ((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; })(document.querySelector(s_), a_), ["#stage", null]);
    assert.ok(Math.abs(box[0] / box[1] - 16 / 9) < 0.01, "16:9");
    assert.deepEqual(errors, []);
    await page.close();
    // (A design system attached: its accent is the deck's.)
    const ds = T.PAGE_TYPES["design-system"].normalize(T.PAGE_TYPES["design-system"].sample).data;
    const d = await open(browser, "slides", { ds });
    assert.equal(await d.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()), "#1f6feb");
    await d.page.close();
    // (Phone width: no sideways scroll.)
    const ph = await open(browser, "slides", { w: 390, h: 844 });
    assert.ok(await ph.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await ph.page.close();
  } finally { await browser.close(); }
});

test("PC12 in Chromium: Docs — the sample as rich text, typing saves Markdown to the page's database, Save .md hands the file over", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "docs");
    assert.equal(await page.textContent("#doc h1"), "Project plan");
    assert.equal(await page.textContent("#doc strong"), "phone app");
    await shot(page, "docs");
    await page.click("#doc p");
    await page.keyboard.press("End");
    await page.keyboard.type(" Added.");
    await page.waitForTimeout(900);
    const saved = await page.evaluate(() => window.__db["doc/main"]);
    assert.match(saved.markdown, /^# Project plan\n\nA short plan for the next month\. Added\.\n\n## Goals\n\n- Ship the \*\*phone app\*\*\n- Make sign-in take two steps/);
    assert.match(saved.markdown, /> Who owns the launch email\?/);
    assert.equal(await page.textContent("#status"), "Saved");
    await page.click("#md");
    const dl = await page.evaluate(() => window.__dl.map((x) => [x.name, x.type, String(x.data).slice(0, 14)]));
    assert.deepEqual(dl, [["Project plan.md", "text/markdown", "# Project plan"]]);
    assert.deepEqual(errors, []);
    await page.close();
    // (The database's copy wins over the data file.)
    const again = await browser.newPage();
    await again.setContent(withStubs(T.PAGE_TYPES.docs.render(T.PAGE_TYPES.docs.normalize(T.PAGE_TYPES.docs.sample).data, {})).replace("window.__db={}", "window.__db={'doc/main':{markdown:'# From the database'}}"));
    await again.waitForTimeout(150);
    assert.equal(await again.textContent("#doc h1"), "From the database");
    await again.close();
  } finally { await browser.close(); }
});

test("PC13 in Chromium: Sheets — formulas computed, editing a cell recomputes and saves, .csv and .xlsx exports", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "sheets");
    const cell = (r) => page.textContent('td[data-r="' + r + '"]');
    assert.deepEqual([await cell("D2"), await cell("B5"), await cell("C5"), await cell("C6")], ["0", "1750", "1642.5", "547.5"]);
    await shot(page, "sheets");
    await page.dblclick('td[data-r="C2"]');
    await page.keyboard.press("Control+A");
    await page.keyboard.type("1000");
    await page.keyboard.press("Enter");
    assert.deepEqual([await cell("C2"), await cell("D2"), await cell("C5")], ["1000", "200", "1442.5"]);
    assert.equal(await page.textContent("#addr"), "C3", "Enter moves down");
    await page.fill("#fxIn", "=C2/0");
    await page.press("#fxIn", "Enter");
    assert.equal(await cell("C3"), "#DIV/0!");
    await page.waitForTimeout(700);
    assert.equal((await page.evaluate(() => window.__db["sheet/cells"])).cells.C2, "1000");
    await page.click("#csv");
    const csv = await page.evaluate(() => window.__dl[0]);
    assert.equal(csv.name, "Monthly budget.csv");
    assert.equal(csv.data.split("\r\n")[0], "Item,Planned,Spent,Left");
    assert.equal(csv.data.split("\r\n")[1], "Rent,1200,1000,200");
    await page.click("#xlsx");
    const x = await page.evaluate(() => ({ name: window.__dl[1].name, type: window.__dl[1].type, f: window.__wb.s[0][1].B5.f, v: window.__wb.s[0][1].B5.v }));
    assert.deepEqual(x, { name: "Monthly budget.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", f: "SUM(B2:B4)", v: 1750 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PC14 in Chromium: Dashboard — numbers from its files with their sources, bar and line charts, the table", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "dashboard");
    const nums = await page.$$eval(".nums .card", (cs) => cs.map((c) => [c.querySelector(".n-value").textContent, c.querySelector(".src").textContent]));
    assert.equal(nums.length, 4);
    assert.match(nums[0][0], /12,156/);
    assert.equal(nums[0][1], "Source: Sum of revenue in orders.csv (7 rows)");
    assert.deepEqual(nums[1], ["291", "Source: Sum of orders in orders.csv (7 rows)"]);
    assert.equal(nums[3][1], "Source: Customer survey · 48 answers");
    assert.equal(await page.$$eval("#charts svg rect", (r) => r.length), 7);
    assert.equal(await page.$$eval("#charts svg path", (r) => r.length), 1);
    assert.equal(await page.$$eval("#tables tbody tr", (r) => r.length), 7);
    await shot(page, "dashboard");
    assert.deepEqual(errors, []);
    await page.close();
    const ph = await open(browser, "dashboard", { w: 390, h: 844, dark: true });
    assert.ok(await ph.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await ph.page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(22, 22, 21)", "dark tokens");
    await ph.page.close();
  } finally { await browser.close(); }
});

test("PC15 in Chromium: Whiteboard — items and arrows, drag saves to the board, add a note, connect two items, delete", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "whiteboard");
    assert.equal(await page.$$eval(".it", (n) => n.length), 7);
    assert.equal(await page.$$eval("#lk path:not(.hit)", (n) => n.length), 1);
    await shot(page, "whiteboard");
    const b = await page.$('.it[data-id="b1"]');
    const box = await b.boundingBox();
    await page.mouse.move(box.x + 30, box.y + 30); await page.mouse.down(); await page.mouse.move(box.x + 130, box.y + 230, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(600);
    const saved = await page.evaluate(() => window.__db["board/main"].items.find((i) => i.id === "b1"));
    assert.deepEqual([saved.x, saved.y], [700, 290]);
    await page.click("#addNote");
    assert.equal(await page.$$eval(".it", (n) => n.length), 8);
    await page.click("#connect");
    await page.click('.it[data-id="h2"]'); await page.click('.it[data-id="h3"]');
    assert.equal(await page.evaluate(() => window.__board.state().arrows.length), 2);
    await page.click("#connect");
    await page.click('.it[data-id="h2"]'); await page.click("#del");
    assert.deepEqual(await page.evaluate(() => [window.__board.state().items.length, window.__board.state().arrows.length]), [7, 1]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PC16 in Chromium: Design — artboards side by side with their layers, zoom and fit; Design System — swatches, type, components, the dark toggle", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "design");
    assert.equal(await page.$$eval(".ab", (n) => n.length), 2);
    assert.equal(await page.textContent(".ab .k-button"), "Sign in");
    const z0 = await page.textContent("#zoom");
    await page.click("#in");
    assert.notEqual(await page.textContent("#zoom"), z0);
    await page.click("#fit");
    assert.equal(await page.textContent("#zoom"), z0);
    await shot(page, "design");
    assert.deepEqual(errors, []);
    await page.close();
    const s = await open(browser, "design-system");
    assert.equal(await s.page.$$eval(".swc", (n) => n.length), 10);
    assert.equal(await s.page.$$eval(".ty .row", (n) => n.length), 5);
    assert.equal(await s.page.$$eval(".comp", (n) => n.length), 6);
    assert.equal(await s.page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(247, 246, 242)");
    await shot(s.page, "design-system");
    await s.page.click("#th");
    assert.equal(await s.page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(15, 21, 35)");
    assert.deepEqual(s.errors, []);
    await s.page.close();
  } finally { await browser.close(); }
});
