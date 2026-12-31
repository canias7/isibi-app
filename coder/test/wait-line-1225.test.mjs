// THE WAITING LINE ON THE PAGE (2026-12-25; public/wait-line.js, src/cloud-line.mjs): Coder's cloud chats and Mate, in a real browser over
// the real routes, the real host door and its real pool. Only the computers and the model are pretended; no AI call.
//
//   LINE_SHOTS=<folder> node --test test/wait-line-1225.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { lineWords } from "../src/cloud-line.mjs";
import { cloudWaitWords } from "../src/coder-cloud.mjs";
import { waitWords } from "../src/gloopy-cloud.mjs";
import { chromium, world, openPage } from "./fixtures/cloud-page.mjs";
import { matePage } from "./fixtures/mate-page.mjs";
import { rig } from "./fixtures/cloud-rig.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 120_000 }, SHOTS = process.env.LINE_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] })); test.after(async () => { if (B) await B.close(); });
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
/** The words stand once: no grey line of the chat beside the pill, which is as wide as its longest line and not wider. */
const once = async (p) => { const s = await p.evaluate(() => { const w = document.querySelector(".wl"); return { grey: [...document.querySelectorAll(".cd-localnote")].filter((e) => e.getClientRects().length).map((e) => e.innerText), slack: w.getBoundingClientRect().right - Math.max(...[...w.querySelectorAll("b, small")].map((e) => { const q = document.createRange(); q.selectNodeContents(e); return Math.max(...[...q.getClientRects()].map((x) => x.right)); })), page: document.body.innerText.match(/goes out by itself|is kept/g), inLine: w.querySelectorAll(".cd-uav").length, beside: [...document.querySelectorAll(".cd-user")].at(-1).querySelectorAll(".cd-uav").length, wide: innerWidth > 640 }; }); assert.equal(s.inLine, 0, "the person's picture is not in the waiting line"); if (s.wide) assert.equal(s.beside, 1, "it is beside their message"); assert.deepEqual(s.grey, []); assert.ok(s.slack < 20, "wider than its words by " + s.slack); assert.equal((s.page || []).length, 1, "said once"); };
const has = (p, re) => p.waitForFunction((s) => { const e = document.querySelector(".wl"); return e && !e.hidden && new RegExp(s).test(e.textContent); }, re.source, { timeout: 20_000 });
/** Everything in use by others for `kind`, with `n` more in line; `open()` gives one back. */
async function crowd(pool, kind, n) {
  const id = (x) => x + (kind === "coder" ? ":coder" : ""), held = [];
  for (let i = 0; i < 9; i++) { const g = await pool.get(id("other" + i), { waitMs: 5000 }); if (!g.ok) { await pool.erase(id("other" + i)); break; } held.push(g); }
  for (let i = 0; i < n; i++) await pool.get(id("line" + i), { waitMs: 0 });
  return { open: () => held.forEach((g) => g.end()), leave: (i) => pool.erase(id("line" + i)) };
}

test("the words: a number that means something, turns said, and every reason the host gives has its own", () => {
  assert.deepEqual(lineWords({ why: "full", place: 2, of: 5 }), ["Number 2 of 5 in line", "Every computer is busy right now. Your message goes out by itself."]); assert.equal(lineWords({ why: "accounts", place: 1, of: 1 }, "Mate")[0], "You are next in line"); assert.match(lineWords({ why: "full", place: 3, of: 3, turn: true })[1], /everyone takes turns/);
  for (const w of ["full", "accounts", "back", "starting", "offline", "disk"]) for (const who of ["Coder", "Mate"]) { const [a, b] = lineWords({ why: w }, who); assert.ok(a && b && !/not ready yet/.test(a), w); if (who === "Coder") assert.ok(!/Mate/.test(a + b)); }
  for (const f of [waitWords, cloudWaitWords]) for (const why of ["turn", "back"]) assert.match(f({ why }), /Your message is kept/), assert.ok(!/could not be started/.test(f({ why }))); assert.match(cloudWaitWords({ why: "accounts", place: 4 }), /number 4 in line/);
});
test("the route: nothing waits, a number, one that was put away, the cloud off; and it wakes nothing", async () => {
  const r = await rig(); try {
    const id = await r.scratch(); assert.equal((await r.json("projects/" + id + "/line")).waiting, false);
    const c = await crowd(r.pool, "coder", 1), awake = r.pool.status().awake; await r.send(id, "Build it"); const l = await r.json("projects/" + id + "/line"); assert.deepEqual([l.waiting, l.why, l.place, l.of, l.title], [true, "full", 2, 2, "Number 2 of 2 in line"]); assert.equal(r.pool.status().awake, awake);
    assert.equal((await r.json("projects/" + id + "/line", { user: "u2" })).status, 404, "only its own account's");
    r.up = false; assert.equal((await r.json("projects/" + id + "/line")).why, "offline"); r.up = true;
    await c.leave(0); assert.equal((await r.json("projects/" + id + "/line")).place, 1); c.open();
  } finally { r.stop(); }
});

for (const [phone, dark] of [[false, false], [false, true], [true, false], [true, true]]) {
  const tag = (phone ? "phone" : "desktop") + (dark ? "-dark" : "");
  test("Coder: a cloud chat's number goes down by itself, and the message goes out, " + tag, skip, async () => {
    const R = await world(), id = await R.scratch(); let b = null; try {
      R.answer = () => ({ message: { role: "assistant", content: "The shop has a cart now." }, usage: { in: 1, out: 1 } });
      const c = await crowd(R.pool, "coder", 2); b = await openPage(await browser(), R, { phone, dark }); const p = b.p; await b.ctx.addInitScript(() => { window.__gfWaitMs = 300; });
      await p.goto("https://gofarther.test/?chat=" + id); await p.waitForSelector("#cdIn"); await p.fill("#cdIn", "Add a cart to the shop"); await p.click(".cd-send"); await has(p, /Number 3 of 3 in line/);
      assert.equal(await p.$eval(".wl", (e) => getComputedStyle(e).backgroundColor), dark ? "rgb(49, 49, 49)" : "rgb(239, 239, 239)", "the gray card's gray (2026-12-31)"); await once(p); assert.ok(await wide(p)); if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, "coder-1-line-" + tag + ".png") }); }
      await p.fill("#cdIn", "and also"); await c.leave(0); await has(p, /Number 2 of 2 in line/); assert.equal(await p.$eval("#cdIn", (e) => e.value), "and also", "what is typed stays"); await c.leave(1); await has(p, /You are next in line/);
      c.open(); R.skew += 2 * 60_000; await R.pool.sweep(); await R.settle(); await p.waitForFunction(() => /The shop has a cart now/.test(document.body.innerText) && !document.querySelector(".wl:not([hidden])"), null, { timeout: 30_000 }); assert.ok(!/busy right now/.test(await p.innerText("body")), "and once it has gone, no old line stays behind");
      if (SHOTS) await p.screenshot({ path: join(SHOTS, "coder-2-gone-out-" + tag + ".png") }); assert.deepEqual(b.errors, []);
    } finally { if (b) await b.ctx.close(); R.stop(); }
  });
  test("Mate: its number, its turn over, on its way back, off: each in its own words, " + tag, skip, async () => {
    const m = await matePage(await browser(), { dark, scale: 2, ...(phone ? { width: 390, height: 844 } : {}) }), { p, r } = m; try {
      await p.evaluate(() => { window.__gfWaitMs = 300; });
      const c = await crowd(r.pool, "gloopy", 1); await p.fill("#gfGloopyApp #cdIn", "Find me a flight to Rome"); await p.click("#gfGloopyApp .cd-send"); await has(p, /Number 2 of 2 in line/); await once(p); assert.ok(await wide(p)); if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, "mate-1-line-" + tag + ".png") }); }
      let say = null; await p.route(/\/projects\/gloopy-[^/]+\/line$/, (q) => { const [title, sub] = lineWords(say, "Mate"); return q.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, waiting: true, ...say, title, sub }) }); });
      for (const [n, w, re] of [["2-turn", { why: "full", place: 2, of: 4, turn: true }, /takes turns/], ["3-back", { why: "back" }, /on its way back/], ["4-off", { why: "offline" }, /off right now/]]) { say = w; await has(p, re); if (SHOTS) await p.screenshot({ path: join(SHOTS, "mate-" + n + "-" + tag + ".png") }); }
      await p.unroute(/\/projects\/gloopy-[^/]+\/line$/); 
      // (The line can't be asked: the chat's own grey line says it.)
      await p.route(/\/projects\/gloopy-[^/]+\/line$/, (q) => q.fulfill({ status: 500, body: "{}" })); await p.reload(); await p.click('.gf-place[data-place="assistant"]'); await p.waitForSelector(".wl-note", { state: "visible", timeout: 30_000 }); assert.equal(await p.locator(".wl:not([hidden])").count(), 0);
      c.open(); assert.deepEqual(m.errors.filter((e) => !/500/.test(e)), []);
    } finally { await m.end(); }
  });
}
