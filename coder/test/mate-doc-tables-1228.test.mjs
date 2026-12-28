// A READY-MADE DOCUMENT'S TABLES (2026-12-28, found live): drawn as tables, kept as tables by the first edit. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { docs } from "../src/coder-page-types/docs.mjs";
let chromium = null;
for (const at of [import.meta.url, "/opt/node-tools/"]) if (!chromium) try { chromium = createRequire(at)("playwright").chromium; } catch { /* not here */ }
const MD = "# Plan\n\nBefore:\n| Item | Price | Who |\n| --- | ---: | :---: |\n| Brownies | **$2** |  |\n| Salt \\| pepper | $3 | Ann |\n\nAfter. This | is not a table.\n\n---|\n";
test("a table is a table, its text comes back as it was, an edit keeps it, and it stays inside a phone's width", { skip: !chromium && "playwright not installed" }, async (t) => {
  const b = await chromium.launch(); t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 390, height: 700 } }), d = docs.normalize({ title: "Plan", markdown: MD }); await p.setContent(docs.render(d.data));
  assert.deepEqual(await p.$$eval("#doc tr", (r) => r.map((x) => [...x.cells].map((c) => c.tagName + ":" + c.innerText.trim() + ":" + c.style.textAlign).join("/"))), ["TH:Item:/TH:Price:right/TH:Who:center", "TD:Brownies:/TD:$2:right/TD::center", "TD:Salt | pepper:/TD:$3:right/TD:Ann:center"]);
  assert.equal(await p.$eval("#doc td b, #doc td strong", (x) => x.textContent), "$2");
  assert.match(await p.$eval("#doc", (x) => x.innerText), /This \| is not a table/); assert.equal(await p.locator("#doc table").count(), 1);
  const md = await p.evaluate(() => window.__doc.md()); assert.match(md, /\| Item \| Price \| Who \|\n\| --- \| ---: \| :---: \|\n\| Brownies \| \*\*\$2\*\* \|  \|\n\| Salt \\\| pepper \| \$3 \| Ann \|\n\nAfter/);
  await p.evaluate((m) => window.__doc.load(m), md); assert.equal(await p.evaluate(() => window.__doc.md()), md, "again the same");
  await p.click("#doc td >> nth=2"); await p.keyboard.type("Lee"); assert.match(await p.evaluate(() => window.__doc.md()), /\| Brownies \| \*\*\$2\*\* \| Lee \|/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
