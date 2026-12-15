// PAGES, GROUP D (2026-12-07): Claude Code's /whiteboard and /motion commands, its Data and Motion templates, and
// /design-sync's size limits ("At most 4,080 published files and 256 MiB in total. Count up to two files per component").
// Coder's side: the Data and Motion page types (src/coder-page-types/data.mjs, motion.mjs), the /whiteboard and /motion
// commands (container/coder-page-skills.mjs), the / list (public/coder.js) and coder-design-sync.mjs's limits.
//
// Screenshots (deviceScaleFactor 2) are written to docs/screens/pages-d-1207-*.png when PAGES_D_SCREENS=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import * as T from "../src/coder-page-types/index.mjs";
import { frameAt, colorOf } from "../src/coder-page-types/motion.mjs";
import * as Q from "../container/coder-page-quickstart.mjs";
import { PAGE_SKILL_TEXTS, PAGE_SKILL_NAMES } from "../container/coder-page-skills.mjs";
import * as DS from "../container/coder-design-sync.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const SHOTS = process.env.PAGES_D_SCREENS === "1";
const shotDir = new URL("../../docs/screens/", import.meta.url).pathname;
const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } }; };

test("PD1 the Data and Motion types are Coder's types on the server and the machine; quickstart's 'other' offers them", async () => {
  assert.deepEqual([...T.TYPE_IDS], [...Q.PAGE_TYPE_IDS]);
  for (const id of ["data", "motion", "whiteboard"]) assert.ok(T.TYPE_IDS.includes(id), id);
  assert.equal(T.typeIdOf("coder:type/data"), "data");
  assert.equal(T.typeIdOf("Motion"), "motion");
  const q = T.quickstartAnswer("other", []).answer;
  const ids = q.types.map((t) => t.id);
  assert.ok(ids.includes("data") && ids.includes("motion") && ids.includes("whiteboard"));
  assert.match(q.types.find((t) => t.id === "motion").instructions, /coder:type\/motion/);
  for (const id of ["data", "motion"]) {
    const r = await T.typedPublish(memBucket(), "u1", { type: "coder:type/" + id }, null, []);
    assert.equal(r.type, id);
    assert.match(r.html, new RegExp('<meta name="page-type" content="' + id + '">'));
    assert.match(r.html, /prefers-color-scheme: dark/);
  }
  assert.deepEqual((await T.typedPublish(memBucket(), "u1", { type: "data" }, null, [])).capabilities, { downloads: {} });
  const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(ui, /data: 'Data', motion: 'Motion' \};/);
});

test("PD2 Data: columns from the first row when left out, rows as lists or objects, numbers cleaned, the chart checked, limits", () => {
  const t = T.PAGE_TYPES.data;
  const a = t.normalize({ rows: [{ name: "A", n: "1,200" }, { name: "B", n: 3 }] }).data;
  assert.deepEqual(a.columns.map((c) => c.key), ["name", "n"]);
  assert.deepEqual(a.rows, [["A", "1,200"], ["B", "3"]], "text columns keep text");
  const b = t.normalize({ columns: [{ key: "k" }, { key: "v", type: "number" }], rows: [["x", "$1,200"], { k: "y", v: "" }], chart: { x: "k", y: "v", kind: "line" } }).data;
  assert.deepEqual(b.rows, [["x", 1200], ["y", null]]);
  assert.deepEqual(b.chart, { kind: "line", x: "k", y: "v" });
  assert.match(t.normalize({ columns: [{ key: "k" }], rows: [], chart: { x: "k", y: "k" } }).error, /number column/);
  assert.match(t.normalize({ columns: [{ key: "k" }], rows: [], chart: { x: "k", y: "zz" } }).error, /column keys/);
  assert.match(t.normalize({ rows: new Array(5001).fill({ a: 1 }) }).error, /5000 rows/);
  assert.match(t.normalize({ columns: new Array(51).fill(0).map((_, i) => ({ key: "c" + i })), rows: [] }).error, /50 columns/);
  assert.match(t.normalize({ rows: "x" }).error, /rows/);
  assert.match(t.normalize({ rows: [] }).error, /columns/);
  assert.ok(!t.normalize(t.sample).error);
});

test("PD3 Motion: layers and keys cleaned and sorted, colors as tokens or hex only, values eased between keys", () => {
  const t = T.PAGE_TYPES.motion;
  const d = t.normalize({ duration: 4, layers: [{ kind: "nope", color: "red;}body{x", keys: [{ t: 3, x: 100 }, { t: 1, x: 0, opacity: 0 }, { t: 9, opacity: 1 }] }, { kind: "text", text: "Hi", color: "accentText" }] }).data;
  assert.equal(d.layers[0].kind, "rect");
  assert.equal(d.layers[0].color, "var(--accent)", "an unsafe color falls back");
  assert.equal(d.layers[1].color, "var(--accent-text)");
  assert.deepEqual(d.layers[0].keys.map((k) => k.t), [1, 3, 4], "sorted, cut to the duration");
  assert.deepEqual(d.layers[1].keys, [{ t: 0, x: d.width / 2, y: d.height / 2 }], "a layer with no keys sits in the middle");
  assert.equal(colorOf("#12abef", ""), "#12abef");
  const l = { ease: "linear", keys: [{ t: 1, x: 0, opacity: 0 }, { t: 3, x: 100 }, { t: 4, opacity: 1 }] };
  assert.equal(frameAt(l, 0).x, 0, "before the first key: its value");
  assert.equal(frameAt(l, 2).x, 50);
  assert.equal(frameAt(l, 5).x, 100, "after the last: its value");
  assert.equal(frameAt(l, 2.5).opacity, 0.5, "each property between its own keys");
  assert.equal(frameAt({ ease: "ease-in", keys: [{ t: 0, x: 0 }, { t: 1, x: 100 }] }, 0.5).x, 25);
  assert.match(t.normalize({ layers: new Array(101).fill({}) }).error, /100 layers/);
  assert.match(t.normalize([]).error, /JSON object/);
  assert.equal(t.normalize({ duration: 999, layers: [] }).data.duration, 120);
});

test("PD4 /whiteboard and /motion: built-in commands like /slides and /design (Claude Code's '/whiteboard [brief]', '/motion [brief]'), in the / list", () => {
  assert.ok(PAGE_SKILL_NAMES.includes("whiteboard") && PAGE_SKILL_NAMES.includes("motion"));
  for (const [n, type] of [["whiteboard", "coder:type/whiteboard"], ["motion", "coder:type/motion"]]) {
    const s = PAGE_SKILL_TEXTS[n];
    assert.match(s, new RegExp("^---\\nname: " + n + "\\n"));
    assert.match(s, /disable-model-invocation: true/);
    assert.match(s, /\$ARGUMENTS/);
    assert.ok(s.includes('type_url "' + type + '"'));
    assert.match(s, /action "quickstart" and intent "other"/);
  }
  const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(ui, /\['\/model', [^\]]+\], \['\/motion', 'Start an animation as a page \(add what it shows\)'\], (?:\['\/output-style', [^\]]+\], )?\['\/permissions'/);
  assert.match(ui, /\['\/voice', [^\]]+\], \['\/whiteboard', 'Start a whiteboard of boxes, arrows and sticky notes as a page \(add what it maps\)'\], \['\/workflows'/);
  for (const n of ["whiteboard", "motion"]) assert.doesNotMatch(PAGE_SKILL_TEXTS[n], /Claude|Anthropic/);
});

const FAKE_REACT = `"use strict";exports.createElement=function(type,props){var p=Object.assign({},props||{});return{type:type,props:p}};`;
const FAKE_SERVER = `"use strict";exports.renderToStaticMarkup=function(n){return typeof n.type==="function"?"<b>x</b>":"<"+n.type+"></"+n.type+">"};`;
function repo(nComponents, extra = 0) {
  const dir = mkdtempSync(join(tmpdir(), "coder-ds-limits-"));
  const files = { "package.json": "{\"name\":\"big\"}", "node_modules/react/package.json": "{\"name\":\"react\",\"main\":\"index.js\"}", "node_modules/react/index.js": FAKE_REACT, "node_modules/react-dom/package.json": "{\"name\":\"react-dom\"}", "node_modules/react-dom/server.js": FAKE_SERVER };
  for (let i = 0; i < nComponents; i++) files["src/C" + i + ".js"] = "export function C" + i + "() { return null; }\n";
  for (let i = 0; i < extra; i++) files["docs/n" + i + ".txt"] = "x";
  for (const [f, s] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), s); }
  return dir;
}

test("PD5 /design-sync's limits: 4,080 published files (two per component) and 256 MiB; over either is refused with a clear message, nothing written", async () => {
  assert.equal(DS.MAX_PUBLISHED_FILES, 4080);
  assert.equal(DS.MAX_TOTAL_BYTES, 256 * 1024 * 1024);
  assert.equal(DS.overLimits({ components: 2040 }), "");
  assert.match(DS.overLimits({ components: 2041 }), /^Too big to sync: 2041 components make up to 4082 published files, over the limit of 4,080 \(two per component\)\. Nothing was published\./);
  assert.match(DS.overLimits({ components: 1, bytes: 257 * 1048576 }), /257\.0 MiB, over the limit of 256 MiB/);
  // (The old silent stop at 400 files is gone: a repository with 600 other files still finds its components.)
  const small = repo(3, 600);
  try {
    assert.equal(DS.componentFiles(DS.repoFiles(small)).length, 3);
    assert.ok(DS.repoFiles(small).length > 600);
  } finally { rmSync(small, { recursive: true, force: true }); }
  const big = repo(2041);
  try {
    const logs = [];
    const code = await DS.main(["scan"], { cwd: big, log: (s) => logs.push(s) });
    assert.equal(code, 1);
    const report = JSON.parse(logs.join("\n"));
    assert.match(report.problems[0], /^Too big to sync: 2041 components/);
    assert.deepEqual(report.components, [], "nothing rendered");
    assert.throws(() => readFileSync(join(big, DS.DATA_FILE)), "no data file written");
  } finally { rmSync(big, { recursive: true, force: true }); }
  assert.match(PAGE_SKILL_TEXTS["design-sync"], /too big \(over 4,080 published files, two per component, or 256 MiB\), show the owner that message and stop/);
});

async function open(browser, id, { data, w = 1280, h = 800, dark = false, reduced = false } = {}) {
  const t = T.PAGE_TYPES[id];
  const n = t.normalize(data || t.sample);
  assert.ok(!n.error, n.error);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light", reducedMotion: reduced ? "reduce" : "no-preference" });
  if (dark) await page.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => r.abort());
  await page.setContent(t.render(n.data, {}));
  return { page, errors };
}
async function shot(page, name) { if (!SHOTS) return; mkdirSync(shotDir, { recursive: true }); await page.screenshot({ path: shotDir + "pages-d-1207-" + name + ".png" }); }

test("PD6 in Chromium: Data — the table, search, sort by a column, filter a value, the chart follows, Save .csv hands over the rows shown", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "data");
    assert.equal(await page.textContent("#count"), "7 of 7 rows");
    assert.equal(await page.locator("#chart rect.bar").count(), 7);
    await shot(page, "data");
    await page.click("th:nth-child(4)"); await page.click("th:nth-child(4)");
    assert.equal(await page.textContent("tbody tr:first-child td:first-child"), "A-1004", "largest amount first");
    assert.equal(await page.getAttribute("th:nth-child(4)", "aria-sort"), "descending");
    await page.fill("#q", "north");
    assert.equal(await page.textContent("#count"), "2 of 7 rows");
    assert.equal(await page.locator("#chart rect.bar").count(), 2);
    await page.fill("#q", "");
    await page.selectOption("#fcol", "1"); await page.selectOption("#fval", "South");
    assert.equal(await page.textContent("#count"), "2 of 7 rows");
    const p2 = await open(browser, "data");
    await p2.page.evaluate(() => { window.claude = { download: (n, d, t) => { window.__dl = [n, d, t]; return Promise.resolve(); } }; });
    await p2.page.fill("#q", "east");
    await p2.page.click("#csv");
    assert.deepEqual(await p2.page.evaluate(() => window.__dl), ["open-orders.csv", "Order,Region,Placed,Amount\nA-1004,East,2026-12-01,510\nA-1007,East,2026-12-04,240\n", "text/csv"]);
    await p2.page.close();
    const ph = await open(browser, "data", { w: 390, h: 844, dark: true });
    assert.ok(await ph.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll at phone width");
    await shot(ph.page, "data-phone-dark");
    await ph.page.close();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PD7 in Chromium: Motion — it plays on open, pause and the scrubber move every layer to that time; reduce motion opens paused", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "motion");
    await page.waitForTimeout(300);
    const s1 = await page.evaluate(() => window.__motion.state());
    assert.ok(s1.playing && s1.t > 0, "playing");
    await page.click("#play");
    assert.equal(await page.textContent("#play"), "Play");
    await page.evaluate(() => window.__motion.seek(2.6));
    const dot = await page.evaluate(() => { const n = document.querySelectorAll(".ly")[7]; return [n.style.transform, n.style.opacity]; });
    assert.match(dot[0], /^translate\(480px, 390px\)/, "the dot is at the middle box at 2.6 s");
    assert.equal(dot[1], "1");
    assert.equal(await page.textContent("#time"), "2.6 / 6.0 s");
    await page.evaluate(() => window.__motion.seek(4));
    await shot(page, "motion");
    assert.deepEqual(errors, []);
    await page.close();
    const r = await open(browser, "motion", { reduced: true, dark: true });
    assert.equal((await r.page.evaluate(() => window.__motion.state())).playing, false);
    assert.match(await r.page.textContent("#status"), /reduce motion/);
    await r.page.evaluate(() => window.__motion.seek(4));
    await shot(r.page, "motion-dark");
    await r.page.close();
    const ph = await open(browser, "motion", { w: 390, h: 844 });
    assert.ok(await ph.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the stage scales down to a phone");
    await ph.page.close();
  } finally { await browser.close(); }
});

test("PD8 in Chromium: Whiteboard (what /whiteboard starts) — the sample board draws its notes and arrow", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, "whiteboard");
    assert.equal(await page.locator(".it").count(), 7);
    assert.equal(await page.locator("#lk path:not(.hit)").count(), 1);
    await shot(page, "whiteboard");
    assert.deepEqual(errors, []);
    await page.close();
  } finally { await browser.close(); }
});
