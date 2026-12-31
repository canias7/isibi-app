// THE SAME WORDS IN SEVERAL PLACES OF A PAGE (2026-12-31; container/gloopy-watch.mjs pageLines, pageDiff): each line of a page was kept once. A shop
// that has "In stock" beside the S already was the same page when the M came back too, so the alert never looked closer; and the alert's reading was
// shown sizes without their words. The real Worker on stand-ins; no network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig } from "./fixtures/mate-rig.mjs";
import { d1, alertsOf } from "./fixtures/d1.mjs";
import { watchesKey, WATCH_DUE } from "../src/gloopy-watches.mjs";
import { pageLines, pageDiff, calm, eachOnce } from "../container/gloopy-watch.mjs";
import { lookOwn } from "../src/mate-judge.mjs";
import { CODER_ENDPOINT } from "../container/coder-model.mjs";

const G = "gloopy-main", SHOP = "https://shop.example.com/jacket";
const page = (sizes) => "<html><body><h1>Blue jacket</h1><table>" + Object.entries(sizes).map(([k, v]) => "<tr><td>" + k + "</td><td>" + v + "</td></tr>").join("") + "</table></body></html>";
const was = { S: "In stock", M: "Sold out", L: "Sold out" }, is = { S: "In stock", M: "In stock", L: "Sold out" };

test("PS1 one more \"In stock\" and one \"Sold out\" less is a change; the same again is none, nor is a clock or a viewer more", () => {
  const a = pageLines(page(was)), b = pageLines(page(is)); assert.deepEqual(a, ["Blue jacket", "S", "In stock", "M", "Sold out", "L", "Sold out"]);
  for (const how of [undefined, calm]) { assert.deepEqual(pageDiff(a, b, "", how), { added: ["In stock"], gone: ["Sold out"] }); assert.deepEqual(pageDiff(b, b, "", how), { added: [], gone: [] }); }
  assert.deepEqual(pageDiff(a, b, "in stock"), { added: ["In stock"], gone: [] }); assert.deepEqual(pageDiff([...a, "3 minutes ago"], [...a, "5 minutes ago", "1 hour ago"]), { added: [], gone: [] });
  // (A page kept before, each line once: how often is not known, so it is no change by itself.)
  const old = [...new Set(a)]; assert.ok(eachOnce(old)); assert.deepEqual(pageDiff(old, a), { added: [], gone: [] }); assert.deepEqual(pageDiff(old, [...a, "New"]), { added: ["New"], gone: [] });
  assert.equal(pageLines("<p>x</p>".repeat(20_000)).length, 9000); assert.equal(pageLines(Array.from({ length: 5000 }, (_, i) => "<p>" + i + "</p>").join("")).length, 3000);
});
for (const DB of [false, true]) test("PS2 waiting for the M: seen the moment it is back, with the page as it stands" + (DB ? " (database)" : ""), async () => {
  const r = await rig({ worker: true }); try {
    let sizes = was; const asked = []; r.env.XAI_API_KEY = "test-only";
    r.world = async (u, init = {}) => {
      if (u === SHOP) return new Response(page(sizes), { headers: { "content-type": "text/html" } });
      if (u !== CODER_ENDPOINT) return null;
      const said = JSON.parse(init.body).input[1].content; asked.push(said); const so = /\nM\nIn stock\n/.test(said);
      return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: JSON.stringify({ so, new: so, what: "The M is back", title: "Blue jacket" }) }] }] }), { headers: { "content-type": "application/json" } });
    };
    const kept = alertsOf(r, { db: DB ? d1() : null, key: watchesKey("u1"), due: WATCH_DUE }), later = async () => { await kept.now(); await r.tick(); await r.settle(); };
    await r.json("gloopy"); await r.bucket.put("coder/u1/profile.json", JSON.stringify({ email: "me@x.y" }));
    const list = async () => (await r.json("projects/" + G + "/watches")).watches, add = await r.json("projects/" + G + "/watches", { method: "POST", body: { action: "add", chat: G, kind: "page", url: SHOP, when: "The jacket in M is back in stock" } }); assert.equal(add.status, 200, add.error);
    assert.equal(asked.length, 1); assert.match(asked[0], /S\nIn stock\nM\nSold out\nL\nSold out/); await later(); assert.equal(asked.length, 1, "the same page: no reading");
    sizes = is; await later(); assert.equal(asked.length, 2); assert.equal((await list())[0].times, 1); await later(); assert.equal(asked.length, 2); assert.equal((await list())[0].times, 1);
  } finally { r.stop(); }
});
test("PS3 an alert from before, its page kept with each line once: kept as it stands at the next look, with no reading; then as any other", async () => {
  const look = (kept, now) => lookOwn({}, "u1", { kind: "page", url: SHOP, when: "x" }, { now: Date.now(), lines: async () => kept, read: async () => ({ lines: now }), count: { take: async () => { throw new Error("read"); } } });
  const a = pageLines(page(was)), old = [...new Set(a)], x = await look(old, a); assert.deepEqual([x.news, x.page], [null, a]); assert.equal((await look(a, a)).page, undefined); await assert.rejects(look(a, pageLines(page(is))), /read/);
});
