// A MATE'S PAGE ON THE PAGE (2026-12-28), in a real browser over the real server side: its card in the chat, the window it opens in, comments
// and Share there, its live numbers and buttons, its versions in Storage, and which Mate made it. At 1280 and 390, light and dark. No AI call.
// (MATE_PAGE_SHOTS=<folder>: also takes the pictures.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { matePage } from "./fixtures/mate-page.mjs";
import { keepPages, call } from "./fixtures/mate-pages.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { servePageWrapper } from "../src/coder-page.mjs";
import { servePageContent } from "../src/coder-artifacts.mjs";
import { matePages } from "../src/mate-pages.mjs";
import { look, still, both, outside } from "./fixtures/window-look.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
const AT = "https://gofarther.test", SHOTS = process.env.MATE_PAGE_SHOTS || "", TWO = "gloopy-chat-0123456789ab", P = "pabcdefghij";
const HTML = (n) => "<!doctype html><title>Lisbon trip</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui;margin:28px;max-width:620px}h1{font-size:28px}li{margin:6px 0}.n{font-size:40px;font-weight:700}button{font:inherit;padding:8px 16px;border-radius:99px;border:1px solid #999}</style><h1>Lisbon trip</h1><p id=d>Four days in " + n + ".</p><ul><li>Friday: Belém and the tower</li><li>Saturday: Sintra by train</li><li>Sunday: the tile museum</li></ul>";
let browser = null; after(async () => { if (browser) await browser.close(); });
async function open(o = {}) {
  browser ||= await pw.chromium.launch(); const r = await rig(); r.env.APP_ORIGIN = AT;
  await r.json("gloopy"); await r.bucket.put("coder/u1/" + TWO + "/meta.json", JSON.stringify({ id: TWO, kind: "gloopy", name: "Travel", title: "Travel", look: { shape: "bunny", color: "blue" }, job: "Plans my trips", where: "cloud", status: "idle", turn: 0, saved: 0, repo: "", base: "", branch: "", pr: null, at: Date.now() }));
  await r.json("projects/gloopy-main/permissions", { method: "POST", body: { set: { t_write: "allow" } } });
  const x = await matePage(browser, { rig: r, width: o.phone ? 390 : 1280, height: o.phone ? 844 : 860, scale: SHOTS ? 2 : 1, dark: !!o.dark, ...(o.phone ? { on: false } : {}), ...(o.more || {}) });
  await x.ctx.route(AT + "/page/**", async (route) => {
    const u = new URL(route.request().url()), [, , l, content] = u.pathname.split("/"), res = content ? await servePageContent(r.env, r.bucket, l, u) : servePageWrapper();
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }).catch(() => {});
  });
  await x.ctx.route(new RegExp("/api/coder/(?:page-|pages|artifact|projects/gloopy-main/pages)"), async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method(), h = q.headers(); delete h["accept-encoding"];
    const res = await handleCoder(new Request("https://gofarther.dev" + u.pathname + u.search, { method: m, headers: { ...h, "x-user": "u1" }, ...(m === "GET" || m === "HEAD" ? {} : { body: q.postDataBuffer() || "" }) }), r.env, {}, r.deps);
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }).catch(() => {});
  });
  const name = (o.phone ? "phone" : "site") + (o.dark ? "-dark" : "");
  return { ...x, r, shot: async (n, on) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); const q = on || x.p; await q.waitForTimeout(500); await q.screenshot({ path: path.join(SHOTS, name + "-" + n + ".png") }); } }, end: async () => { await x.end(); r.stop(); } };
}
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const clean = (x) => assert.deepEqual(x.errors.filter((e) => !/sandboxed/.test(e)), []);
const two = async (r) => { for (const [n, at] of [["Lisbon", 3e5], ["Lisbon and Porto", 1e5]]) await keepPages(r.bucket, "u1", [{ id: P, title: "Lisbon trip", html: HTML(n), note: n === "Lisbon" ? "First plan" : "Added Porto" }], Date.now() - at, "", TWO); };
const storage = async (x, phone) => { const { p } = x; if (phone) { await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await p.waitForTimeout(400); await p.click("#gfSideBtn"); } else await p.click("#glsMore"); await p.locator("[role=menuitem]:visible, .ph-menu button:visible", { hasText: "Storage" }).first().click(); await p.click('.mm-page [data-tab="pages"], [data-tab="pages"]'); await p.waitForSelector(".mks-row"); };
const opt = { skip: pw ? false : "no browser here", timeout: 90_000 };

for (const [phone, dark] of [[false, false], [true, false], [false, true], [true, true]]) test("PV1 a Mate makes a page: its card, the window, a comment sent to it (" + (phone ? "390" : "1280") + (dark ? ", dark" : "") + ")", opt, async () => {
  const x = await open({ phone, dark }), { p, r } = x; try {
    let n = 0; r.answer = (q) => ((q.tools || []).length ? [say("", [call("write", { path: "pages/lisbon.html", content: HTML("Lisbon") }, "w1")]), say("", [call("page", { file_path: "pages/lisbon.html", label: "First plan" }, "p1")]), say("Here is your trip. Press it to open it.")][Math.min(n++, 2)] : say('{"decision":"allow","kind":"none","why":""}'));
    await p.fill("#gfGloopyApp #cdIn", "Make a page of my trip to Lisbon"); await p.press("#gfGloopyApp #cdIn", "Enter"); await p.waitForSelector("#gfGloopyApp .cd-pagecard"); await p.waitForFunction(() => /Press it to open it/.test(document.querySelector("#gfGloopyApp").innerText));
    // (Version 1 opens by itself, as Coder's does.)
    await p.waitForSelector("#cdPageWin .cd-pwin-frame"); const w = p.frameLocator("#cdPageWin .cd-pwin-frame"), inner = w.frameLocator(".pv-frame"); await inner.locator("h1").waitFor(); assert.equal(await inner.locator("h1").innerText(), "Lisbon trip");
    await p.click("#cdPageWin [data-pwin-x]"); assert.doesNotMatch(await p.innerText("#gfGloopyApp .cd-pagecard"), /Coder|artifact/i); assert.match(await p.innerText("#gfGloopyApp .cd-pagecard"), /Lisbon trip/); // Drawn as Coder's: a small picture, and nothing past the card's edge.
    const box = await p.$eval("#gfGloopyApp .cd-pagecard", (c) => { const t = c.querySelector(".cd-pagecard-thumb"), r = c.getBoundingClientRect(); return { thumb: t ? Math.round(t.getBoundingClientRect().width) : 0, in: [...c.children].every((x) => x.getBoundingClientRect().right <= r.right + 1), words: c.querySelector("b").scrollWidth <= c.querySelector("b").clientWidth + 1 }; }); assert.deepEqual(box, { thumb: 64, in: true, words: true }); assert.equal(await fits(p), true); await p.locator("#gfGloopyApp .cd-pagecard").scrollIntoViewIfNeeded(); await x.shot("1-chat");
    assert.doesNotMatch(await p.innerText("#gfGloopyApp"), /\bCoder\b|\bartifact\b/i);
    await p.locator("#gfGloopyApp .cd-pagecard").getByText("Open in chat").click(); await inner.locator("h1").waitFor(); await x.shot("2-open");
    // (Its own tab has the comments and Share, as for Coder's.)
    const t = await x.ctx.newPage(); t.setDefaultTimeout(30_000); await t.goto(await p.getAttribute("#cdPageWin .cd-pwin-frame", "src")); await t.frameLocator(".pv-frame").locator("h1").waitFor();
    await t.locator("#pvComments").click(); await t.locator(".pv-new .pv-ta").fill("Can you add the hotel?"); await t.locator(".pv-new .pv-go").click(); await t.locator(".pv-th").waitFor(); const send = t.locator("[data-send]"); assert.equal(await send.innerText(), "Send to Travel");
    let k = 0; r.answer = (q) => { if (!(q.tools || []).length) return say("ok"); const m = /thread ([a-z0-9]+), sent by/.exec(q.messages.map((y) => String(y.content)).join("\n")); return [say("", [call("page_comments", { action: "reply", url: "https://x/page/none", thread: m[1], comment_id: m[1], text: "Added: Casa Azul, Friday to Monday." }, "c1")]), say("Done.")][Math.min(k++, 1)]; };
    const id = (await matePages(r.bucket, "u1"))[0].id, ans = r.answer; r.answer = (q) => { const a = ans(q), c = a.message.tool_calls; if (c) c[0].function.arguments = c[0].function.arguments.replace("https://x/page/none", id); return a; };
    await send.click(); await t.locator('[data-send]:has-text("Sent to Travel")').waitFor(); await r.until(TWO); await t.locator(".pv-c.is-coder").waitFor({ timeout: 30_000 }); assert.match(await t.locator(".pv-c.is-coder").innerText(), /^Travel[\s\S]*Casa Azul/); assert.doesNotMatch(await t.locator("body").innerText(), /\bCoder\b/); await x.shot("3-comments", t); assert.equal(await fits(t), true);
    clean(x);
  } finally { await x.end(); }
});
for (const [phone, dark] of [[false, false], [true, false], [true, true]]) test("PV2 its versions in Storage: which Mate made it, View, Compare, Restore; opened from there; deleted (" + (phone ? "390" : "1280") + (dark ? ", dark" : "") + ")", opt, async () => {
  const x = await open({ phone, dark }), { p, r } = x; try {
    await two(r); await storage(x, phone); assert.match(await p.innerText(".mks-row"), /Lisbon trip[\s\S]*Travel/); await x.shot("4-storage");
    await p.click('.mks-row [data-do="menu"]'); await p.click('[data-m="vers"]'); await p.waitForSelector(".mm-vers .cd-list-ver"); const V = await p.innerText(".mm-vers"); assert.match(V, /Versions of Lisbon trip/); assert.match(V, /Version 2 · Added Porto[\s\S]*Version 1 · First plan/); assert.equal(await fits(p), true);
    await p.click(".mm-vers [data-pg-cmp]"); await p.waitForSelector(".mm-vers .cd-list-diff"); assert.match(await p.innerText(".mm-vers .cd-list-diff"), /Porto/);
    await p.click('.mm-vers [data-pg-view="1"]'); const f = p.frameLocator(".mm-vers .cd-list-vframe"); await f.locator("#d").waitFor(); assert.equal(await f.locator("#d").innerText(), "Four days in Lisbon."); await x.shot("5-versions");
    await p.click('.mm-vers [data-pg-restore="1"]'); await p.locator(':is([role=dialog], [role=alertdialog]) button:has-text("Restore"):visible').last().click(); await p.waitForFunction(() => /Version 3/.test((document.querySelector(".mm-vers") || {}).innerText || "")); assert.equal((await matePages(r.bucket, "u1"))[0].version, 3);
    await p.click(".mm-vers [data-x]"); assert.equal(await p.locator(".mm-vers").count(), 0); await p.click('.mks-row [data-do="open"]'); await p.frameLocator("#cdPageWin .cd-pwin-frame").frameLocator(".pv-frame").locator("#d").waitFor(); assert.ok(await p.evaluate(() => { const b = document.querySelector("#cdPageWin [data-pwin-x]").getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest("#cdPageWin"); }), "over Storage"); await p.click("#cdPageWin [data-pwin-x]");
    await p.click('.mks-row [data-do="menu"]'); await p.click('[data-m="bin"]'); await p.locator('.mks-box button:has-text("Delete")').click(); await p.waitForFunction(() => /No pages yet/.test(document.body.innerText)); assert.equal((await matePages(r.bucket, "u1")).length, 0); clean(x);
  } finally { await x.end(); }
});
/** A page with a number that keeps itself up to date and a button that runs a task, in Storage. */
async function livePage(r) {
  const job = { id: "s1a2b3c4d5", name: "Morning brief", task: "Tell me what is on today.", every: "day", time: "08:00", tz: "UTC", next: Date.now() + 9e6, made: Date.now() }; await r.bucket.put("coder/u1/gloopy/schedules.json", JSON.stringify({ items: [job], day: "", runs: 0 }));
  await keepPages(r.bucket, "u1", [{ id: P, title: "Lisbon trip", html: HTML("Lisbon") + '<p><span class="n" data-live="open">…</span> open orders</p><button data-run="go">Morning brief</button>', live: { values: [{ id: "open", name: "Open orders", plugin: "c1", tool: "count", input: {}, pick: "" }], buttons: [{ id: "go", name: "Morning brief", routine: job.id }] } }], Date.now(), "", TWO);
  await r.bucket.put("coder/u1/gloopy/live/" + P + ".json", JSON.stringify({ values: [{ id: "open", name: "Open orders", plugin: "c1", tool: "count", input: {}, pick: "" }], buttons: [{ id: "go", name: "Morning brief", routine: job.id }], now: { open: { text: "12", at: Date.now(), tried: Date.now() } } }));
}
test("PV3 a live page in the same window: its number, a button that asks each time, comments and Share beside them; not in Coder's Pages", opt, async () => {
  const x = await open(), { p, r } = x, L = "#cdPageWin .cd-pwin-frame"; try {
    await livePage(r);
    await storage(x); await p.click('.mks-row [data-do="open"]'); const w = p.frameLocator(L), f = w.frameLocator(".pv-frame"); await f.locator('[data-live]:text-is("12")').waitFor(); await w.locator(".ml-bar").waitFor();
    for (let i = 0; i < 2; i++) { await p.waitForTimeout(1100); await f.locator('[data-run="go"]').click(); await w.locator(".ml-dlg").waitFor(); if (!i) await x.shot("6-live-button"); assert.match(await w.locator(".ml-dlg").innerText(), /Run “Morning brief”\?[\s\S]*from your Schedule now[\s\S]*Tell me what is on today/); await w.locator(".ml-dlg [data-no]").click(); assert.equal(await w.locator(".ml-dlg").count(), 0); }
    await p.click("#cdPageWin [data-pwin-x]"); await p.click('.mks-row [data-do="menu"]'); const [t] = await Promise.all([x.ctx.waitForEvent("page"), p.click('[data-m="tab"]')]); t.setDefaultTimeout(30_000);
    await t.frameLocator(".pv-frame").locator('[data-live]:text-is("12")').waitFor(); await t.locator(".pv-bar .ml-bar").waitFor(); await t.locator("#pvComments").click(); await t.locator(".pv-new .pv-ta").waitFor(); assert.equal(await t.locator("#pvShare").isVisible(), true); await t.close();
    await p.click('.mks-row [data-do="menu"]'); await p.click('[data-m="share"]'); await p.waitForSelector(".gfs-host .gfs-pub"); assert.doesNotMatch(await p.innerText(".gfs-box"), /\bCoder\b/); assert.ok(await p.$eval(".gfs-pub input", (e) => e.matches(".cd-switch"))); await x.shot("7-share");
    await p.click(".gfs-pub input"); await p.waitForFunction(() => /Anyone with the link/.test(document.querySelector(".gfs-pub").innerText)); assert.equal((await matePages(r.bucket, "u1"))[0].public, true); await p.click(".gfs-x"); assert.equal(await p.locator(".gfs-box").count(), 0);
    assert.equal((await r.json("pages")).pages.length, 0, "Coder's list stays its own"); clean(x);
  } finally { await x.end(); }
});

for (const [phone, dark] of [[false, false], [false, true], [true, false], [true, true]]) test("PV3b the question before a page runs something is Are you sure's window, and only an answer of the person's runs it (" + (phone ? "390" : "1280") + (dark ? ", dark" : "") + ")", opt, async () => {
  const x = await open({ phone, dark }), { p, r } = x; try {
    await livePage(r); await storage(x, phone); await p.evaluate(() => { void window.MateSkills.ui.ask("Run this?", "It runs now.", "Run", "Cancel"); }); await p.waitForSelector(".mks-veil.is-ask"); await still(p); const ref = await look(p, ".mks-veil.is-ask .mks-box"); await p.click(".mks-veil.is-ask [data-no]");
    await p.click('.mks-row [data-do="open"]'); const frame = async (q) => (await (await p.waitForSelector(q)).contentFrame()), w = await frame("#cdPageWin .cd-pwin-frame"), f = await (await w.waitForSelector(".pv-frame")).contentFrame(), asked = []; p.on("request", (q) => { if (q.method() === "POST" && /page-live|live/.test(q.url())) asked.push(q.postData() || ""); });
    await w.waitForSelector(".ml-bar"); await p.waitForTimeout(1100); await f.click('[data-run="go"]'); await w.waitForSelector(".ml-dlg"); await still(w); const l = await look(w, ".ml-dlg"), wide = await w.evaluate(() => innerWidth >= 432); const [a, b] = both(l, ref, ["foot", ...(wide ? [] : ["box"])]); assert.deepEqual(a, b); assert.deepEqual(await outside(w, ".ml-dlg"), []); await x.shot("10-run-asks");
    const ran = () => asked.filter((q) => /"(?:run|yes|token)"/.test(q)).length, n = ran(); await p.keyboard.press("Escape"); await w.waitForSelector(".ml-dlg", { state: "detached" }); assert.equal(ran(), n, "Escape runs nothing"); clean(x);
  } finally { await x.end(); }
});

for (const [phone, dark] of [[false, false], [true, true]]) test("PV4 a number that can't be read again: why and what to do can be read without a mouse (" + (phone ? "390, dark" : "1280") + ")", opt, async () => {
  const x = await open({ phone, dark }), { p, r } = x; try {
    await r.bucket.put("connectors/u1.json", JSON.stringify([{ id: "c1", name: "Shop", url: "https://shop.example/mcp", status: "ok", tools: [{ name: "count", title: "Count orders", readOnly: true, inputSchema: {} }] }]));
    const values = [{ id: "open", name: "Open orders", plugin: "c1", tool: "count", input: {}, pick: "" }]; await keepPages(r.bucket, "u1", [{ id: P, title: "Orders", html: HTML("Lisbon") + '<p><span class="n" data-live="open">…</span> open orders</p>', live: { values, buttons: [] } }], Date.now(), "", TWO);
    await r.bucket.put("coder/u1/gloopy/live/" + P + ".json", JSON.stringify({ values, buttons: [], now: { open: { text: "12", at: Date.now() - 9e6, tried: Date.now() - 9e6 } } }));
    await storage(x, phone); await p.click('.mks-row [data-do="open"]'); const w = p.frameLocator("#cdPageWin .cd-pwin-frame"), why = w.getByRole("button", { name: "Why?" });
    await why.waitFor(); assert.match(await w.locator(".ml-bar").innerText(), /Not refreshed/); await w.frameLocator(".pv-frame").locator('[data-live]:text-is("12")').waitFor(); await x.shot("8-not-refreshed");
    await why.focus(); await p.keyboard.press("Enter"); await w.locator(".ml-dlg").waitFor(); assert.match(await w.locator(".ml-dlg").innerText(), /Open orders: Shop: Count orders is set to Ask in Permissions[\s\S]*Set it to Always allow there/); await x.shot("9-why"); await p.keyboard.press("Escape"); assert.equal(await w.locator(".ml-dlg").count(), 0); clean(x);
  } finally { await x.end(); }
});
test("PV9 a page deleted in the chat: its open window closes", opt, async () => {
  const x = await open({}), { p, r } = x; try {
    let n = 0, id = "";
    r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); n++; if (n === 1) return say("", [call("write", { path: "pages/a.html", content: HTML("Lisbon") }, "w1")]); if (n === 2) return say("", [call("page", { file_path: "pages/a.html" }, "p1")]); if (n === 3) return say("Made it."); if (n < 6) { id = id || /url (p[a-z0-9]{10})/.exec(JSON.stringify(q.messages))[1]; return say("", [call("page", { action: "delete", url: id }, "d" + n)]); } return say("It is gone now."); };
    const words = (t) => p.waitForFunction((s) => document.querySelector("#gfGloopyApp").innerText.includes(s), t);
    await p.fill("#gfGloopyApp #cdIn", "Make a page"); await p.press("#gfGloopyApp #cdIn", "Enter"); await p.waitForSelector("#cdPageWin .cd-pwin-frame"); await words("Made it.");
    await p.fill("#gfGloopyApp #cdIn", "Delete it"); await p.press("#gfGloopyApp #cdIn", "Enter"); await words("Delete this page?"); assert.ok(await p.isVisible("#cdPageWin"), "open until it is deleted");
    await p.locator("#gfGloopyApp button:visible", { hasText: /^Allow$/ }).last().click(); await words("It is gone now."); await p.waitForSelector("#cdPageWin", { state: "detached" }); clean(x);
  } finally { await x.end(); }
});
