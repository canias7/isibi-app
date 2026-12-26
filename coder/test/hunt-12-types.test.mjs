// PAGES MADE FROM A TYPE, IN USE (2026-12-26): a save that fails, a store that can't be read, a phone, and the data's odd forms.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./pages-harness-1222.mjs";
const T = await import("../src/coder-page-types/index.mjs");
const make = (id, data, ds = null) => { const t = T.PAGE_TYPES[id], n = t.normalize(data); assert.ok(!n.error, n.error); return t.render(n.data, { ds }); };
// (The page's shared store: `fail` "get" or "set" makes that call fail.)
const DB = "<script>window.S={fail:'',docs:{},sets:0};window.claude={db:{get:function(c,d){return new Promise(function(ok,no){setTimeout(function(){S.fail==='get'?no(new Error('offline')):ok(S.docs[c+'/'+d]||null)},60)})},set:function(c,d,v){S.sets++;if(S.fail==='set')return Promise.reject(new Error('offline'));S.docs[c+'/'+d]=JSON.parse(JSON.stringify(v));return Promise.resolve({})}}};</script>";
const web = (name, fn) => test(name, { timeout: 120_000, skip: chromium ? false : "Playwright is not here" }, async () => {
  const b = await chromium.launch(); try { await fn(async (html, { pre = "", ...o } = {}) => { const p = await (await b.newContext(o)).newPage(); await p.setContent(html.replace("<head>", "<head>" + DB + "<script>" + pre + "</script>")); return p; }); } finally { await b.close(); }
});
const until = async (what, fn, ms = 15_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error("never: " + what); };
const status = (p) => p.textContent("#status");

test("TY1 a CSV file saved with a byte-order mark, as Excel saves it, has the column it names", () => {
  const d = T.PAGE_TYPES.dashboard.normalize({ files: { "s.csv": "\ufeffday,amount\n1,120\n2,90" }, numbers: [{ label: "Days", from: { file: "s.csv", column: "day", op: "max" } }], tables: [{ from: { file: "s.csv" } }] });
  assert.ok(!d.error, d.error); assert.deepEqual(d.data.tables[0].columns, ["day", "amount"]);
});
test("TY2 a chart that names a column the file does not have is refused, never drawn as zeros", () => {
  const chart = (from) => T.PAGE_TYPES.dashboard.normalize({ files: { "s.csv": "day,amount\n1,120" }, charts: [{ title: "C", from: { file: "s.csv", ...from } }] });
  assert.match(chart({ x: "day", y: ["amonut"] }).error || "", /no column amonut/);
  assert.match(chart({ x: "dya", y: ["amount"] }).error || "", /no column dya/);
  assert.deepEqual(chart({ x: "day", y: "amount" }).data.charts[0].series[0].values, [120]);
  assert.ok(!chart({ y: ["amount"] }).error);
});
test("TY3 a table longer than the page shows says how many rows it shows", () => {
  const d = T.PAGE_TYPES.dashboard.normalize({ files: { "s.csv": "a\n" + Array.from({ length: 501 }, (_, i) => i).join("\n") }, tables: [{ from: { file: "s.csv" } }] }).data.tables[0];
  assert.equal(d.rows.length, 500); assert.match(d.how, /First 500 of 501 rows/);
});
web("TY4 a design's buttons and inputs take the design system's corners when the layer names none", async (open) => {
  const p = await open(make("design", { artboards: [{ layers: [{ kind: "button", text: "Go" }, { kind: "input", text: "Email" }, { kind: "button", text: "Sq", radius: 0 }, { kind: "rect" }] }] }, { tokens: {}, radius: "13px" }));
  assert.deepEqual(await p.$$eval(".ly", (l) => l.map((n) => getComputedStyle(n).borderTopLeftRadius)), ["13px", "13px", "0px", "0px"]);
  assert.deepEqual((await p.evaluate(() => window.__design.toData())).artboards[0].layers.map((l) => l.radius), [undefined, undefined, 0, undefined]);
});
web("TY5 a whiteboard change that could not be saved stays on the board", async (open) => {
  const p = await open(make("whiteboard", { items: [{ id: "a", text: "A" }] }));
  await until("loaded", async () => (await status(p)) === "Saved");
  await p.evaluate(() => { S.docs["board/main"] = window.__board.state(); S.docs["board/main"] = JSON.parse(JSON.stringify(S.docs["board/main"])); S.fail = "set"; });
  await p.click("#addNote");
  await until("not saved", async () => /Not saved/.test(await status(p)));
  await p.waitForTimeout(5000);
  assert.equal((await p.evaluate(() => window.__board.state().items.length)), 2);
});
web("TY6 on a phone the whiteboard can be moved around by its empty part", async (open) => {
  const p = await open(make("whiteboard", { items: [{ id: "a", text: "A" }] }), { viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
  assert.notEqual(await p.$eval("#view", (n) => getComputedStyle(n).touchAction), "none");
  assert.equal(await p.$eval(".it", (n) => getComputedStyle(n).touchAction), "none");
});
for (const [id, data, change, key] of [["docs", { markdown: "# Old" }, async (p) => { await p.click("#doc"); await p.keyboard.type("x"); }, "doc/main"], ["sheets", { cells: { A1: "old" } }, async (p) => { await p.click('td[data-r="A1"]'); await p.keyboard.type("x"); await p.keyboard.press("Enter"); }, "sheet/cells"], ["whiteboard", { items: [{ id: "a", text: "A" }] }, (p) => p.click("#addNote"), "board/main"]])
  web("TY7 " + id + ": when the saved copy can't be read, the first text never replaces it", async (open) => {
    const p = await open(make(id, data), { pre: "S.fail='get';S.docs[" + JSON.stringify(key) + "]={markdown:'# Everyone’s work',cells:{A1:'theirs'},items:[]}" });
    await until("read failed", async () => /Could not read/.test(await status(p)));
    await change(p); await p.waitForTimeout(1200);
    assert.equal(await p.evaluate(() => S.sets), 0);
  });
web("TY8 in a table of records, (empty) shows the rows with nothing there", async (open) => {
  const p = await open(make("data", { columns: ["n", "who"], rows: [["1", "Ana"], ["2", ""], ["3", "Bo"]] }));
  await p.selectOption("#fcol", "1"); await p.selectOption("#fval", { label: "(empty)" });
  assert.deepEqual(await p.$$eval("#body tr", (l) => l.map((r) => r.firstChild.textContent)), ["2"]);
  await p.selectOption("#fval", { label: "Bo" });
  assert.deepEqual(await p.$$eval("#body tr", (l) => l.map((r) => r.firstChild.textContent)), ["3"]);
  await p.selectOption("#fval", { label: "Any value" });
  assert.equal((await p.$$("#body tr")).length, 3);
});
