// WHAT MATE WATCHES AND WHAT IT MAKES, ON THE PAGE (2026-12-25; public/gloopy-watch.js, gloopy-made.js), in a real browser against
// made-up answers: no network, no model. SHOTS=<folder> keeps a picture of each place (PIC and CLIP: files to show as made ones).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url), SHOTS = process.env.SHOTS || "";
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here", LOOKS = SHOTS ? [["light", {}], ["dark", { dark: true }], ["phone", { width: 390, height: 844, on: false }], ["phone-dark", { width: 390, height: 844, on: false, dark: true }]] : [["light", {}], ["phone-dark", { width: 390, height: 844, on: false, dark: true }]];
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const IN = "gloopy-chat-inbox0000001", TR = "gloopy-chat-travel000001", now = Date.now(), DAY = 864e5;
const w = (n, o) => ({ id: "wabcdefgh0" + n, at: now, until: now + 30 * DAY, again: true, chat: MAIN, checked: now - 4 * 6e4, on: ["new"], minutes: 10, ...o });
const WATCHES = [w(1, { kind: "page", name: "Blue jacket", task: "Tell me the jacket is back, with the link.", url: "https://shop.example.com/jacket", on: ["appears"], text: "In stock", minutes: 15, again: false }), w(2, { kind: "mail", name: "Rent emails", task: "Tell me what it says.", from: "sam@example.com", chat: IN, paused: true }), w(3, { kind: "github", name: "Shop reviews", task: "Say what the review asks.", repo: "ana/shop", on: ["review", "comment"], minutes: undefined, checked: 0 }), w(4, { kind: "page", name: "Ticket prices", task: "Tell me the new price.", url: "https://tickets.example.com/", on: ["changed"], minutes: 60, chat: TR, trouble: "The page doesn't let Mate read it. It may need a sign-in." })];
const LOG = [{ at: now - DAY, id: "wabcdefgh01", name: "Blue jacket", kind: "event", result: "ran", outcome: "succeeded" }, { at: now - 36e5, id: "wabcdefgh01", name: "Blue jacket", kind: "event", result: "skipped", why: "Mate was paused" }];
const NEWS = [{ id: "s1", name: "Morning news", task: "Send me the news.", when: "every weekday at 7:00 AM", every: "weekday", time: "07:00", next: now + 5e7, chat: MAIN }];
async function open(o = {}, g = gloopys(o.g)) {
  browser = browser || await require(pw).chromium.launch();
  const x = await oneSite(browser, { dark: false, gloopy: {}, ...(SHOTS ? { scale: 2 } : {}), ...o }), { p } = x; p.setDefaultTimeout(15_000);
  await g.route(p); if (o.more) await o.more(p); await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm");
  const fits = async () => assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("#gfGloopyApp *, .gls-dlg *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).position !== "absolute" && !e.closest("svg, .gls-sr-only, .gls-list b, .gls-list span, .gls-list small") && r.right > innerWidth + 1; }).map((e) => e.className || e.tagName)), [], "nothing past the edge " + JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".cd-made, .cd-made-p, .cd-made-p img")].map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, r.x, r.width, r.height]; }))));
  return { ...x, g, fits, shot: async (n) => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: join(SHOTS, n + ".png") }); } }, sched: async () => { await p.evaluate(() => document.querySelector("#glsSched").click()); await p.waitForSelector(".gls-page #glsAdd"); }, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}

for (const [look, o] of LOOKS) test("WP1 " + look + ": the Schedule page lists what Mates watch, with a switch, Change, Delete, when it was last checked and what is wrong", { skip }, async () => {
  const { p, g, fits, shot, sched, end } = await open({ ...o, g: { schedules: NEWS, watches: WATCHES, log: LOG } }); await sched(); await p.waitForSelector("[data-watch]"); await fits(); await shot("schedule-watching-" + look);
  const row = (n) => p.innerText('[data-watch="wabcdefgh0' + n + '"]');
  assert.match(await row(1), /^Blue jacket\s+Mate · When shop\.example\.com says “In stock”, checked every 15 minutes\s+Last checked 4 minutes ago · until /); assert.match(await row(2), /Inbox · New email from sam@example\.com, checked every 10 minutes\s+Off/); assert.match(await row(3), /Starts as soon as it happens · until/); assert.match(await row(4), /may need a sign-in/);
  assert.equal(await p.getAttribute('[data-watch="wabcdefgh02"] .cd-switch', "role"), "switch"); const sent = async (n) => { await p.waitForFunction(() => true); for (let i = 0; i < 60 && g.posts.length < n; i++) await p.waitForTimeout(40); return g.posts[n - 1][2]; };
  await p.click('[data-watch="wabcdefgh02"] .cd-switch'); assert.deepEqual(await sent(1), { action: "resume", id: "wabcdefgh02" }); await p.waitForFunction(() => document.querySelector('[data-watch="wabcdefgh02"] .cd-switch').checked);
  await p.click('[data-watch="wabcdefgh01"] [data-edit]'); await p.waitForSelector("#glwText"); assert.equal(await p.inputValue("#glwText"), "In stock"); assert.equal(await p.locator("#glsEvery").isVisible(), false); await p.click(".glw-runs summary"); assert.match(await p.innerText(".glw-runs"), /Skipped\s+Mate was paused[\s\S]*Done/); await fits(); await shot("watch-change-" + look);
  await p.fill("#glwText", "Available"); await p.click('.gls-dlg [type="submit"]'); const b = await sent(2); assert.deepEqual([b.action, b.id, b.text, b.days, b.minutes, b.again, b.kind], ["edit", "wabcdefgh01", "Available", undefined, 15, false, undefined]); await p.waitForFunction(() => /^Blue jacket[^]*Available/.test(document.querySelector('[data-watch="wabcdefgh01"]').innerText));
  await p.click('[data-watch="wabcdefgh04"] [data-del]'); assert.match(await p.innerText(".gls-dlg.is-small"), /Stop watching “Ticket prices”\?/); await p.click(".is-bad"); assert.deepEqual(await sent(3), { action: "remove", id: "wabcdefgh04" }); await p.waitForFunction(() => document.querySelectorAll("[data-watch]").length === 3);
  await end();
});

for (const [look, o] of LOOKS) test("WP2 " + look + ": New offers a time or something that happens; each kind asks only what it needs, says what is missing, and a refusal keeps the window", { skip }, async () => {
  const { p, g, fits, shot, sched, end } = await open({ ...o, g: {} }); await sched(); await p.waitForSelector(".gls-page .gls-none"); assert.match(await p.innerText(".gls-page"), /Nothing here yet[\s\S]*tell me when this is back in stock/); await shot("schedule-empty-" + look);
  await p.click("#glsAdd"); assert.deepEqual(await p.$$eval("#glwKind option", (l) => l.map((e) => e.textContent)), ["At a time", "A web page changes", "New email", "Calendar event", "GitHub", "Linear issue", "Sentry error", "PagerDuty incident"]); await shot("new-time-" + look);
  await p.fill("#glsTask", "Tell me it is back, with the link."); await p.selectOption("#glsWho", IN); const kind = (k) => p.selectOption("#glwKind", k), save = () => p.click('.gls-dlg [type="submit"]'), err = () => p.innerText(".gls-dlg .gls-err");
  await kind("page"); assert.equal(await p.locator("#glsEvery").isVisible(), false); assert.equal(await p.isChecked("#glwAgain"), false); await save(); assert.match(await err(), /whole address/); await p.fill("#glwUrl", "shop.example.com/jacket"); await save(); assert.match(await err(), /Say which words/); await p.fill("#glwText", "In stock"); await fits(); await shot("new-page-" + look);
  await p.selectOption("#glwOn", "changed"); assert.equal(await p.isChecked("#glwAgain"), true); await p.selectOption("#glwOn", "appears"); 
  await kind("mail"); await p.fill("#glwFrom", "sam@example.com"); await fits(); await shot("new-email-" + look);
  await kind("github"); await p.fill("#glwRepo", "shop"); await save(); assert.match(await err(), /name\/project/); await p.fill("#glwRepo", "ana/shop"); await p.click('.glw-on label:has([value="ci_failed"])'); await fits(); await shot("new-github-" + look);
  await kind("linear"); assert.match(await p.innerText(".glw-ready"), /Connect Linear in Plugins first\.\s+Open Plugins/); await shot("new-not-connected-" + look);
  await kind("page"); await p.fill("#glwUrl", "shop.example.com/jacket"); await p.fill("#glwText", "In stock"); g.answer = (m, path, b) => (b.action === "add" ? { status: 400, body: { error: "The page says “In stock” already." } } : null); await save(); await p.waitForFunction(() => /already/.test(document.querySelector(".gls-dlg .gls-err").textContent)); assert.equal(await p.innerText('.gls-dlg [type="submit"]'), "Create"); await shot("new-refused-" + look);
  g.answer = null; await save(); await p.waitForSelector("[data-watch]"); assert.equal(await p.locator(".gls-dlg").count(), 0); const [w1] = g.watches; assert.deepEqual([w1.chat, w1.kind, w1.url, w1.on, w1.text, w1.again, w1.minutes], [IN, "page", "https://shop.example.com/jacket", ["appears"], "In stock", false, 15]);
  await p.click("#glsAdd"); await p.fill("#glsTask", "News"); await kind("github"); await kind("time"); assert.equal(await p.locator("#glsEvery").isVisible(), true); await save(); await p.waitForSelector('li[data-id]'); assert.equal(g.schedules.length, 1, "a time still works");
  await end();
});

test("WP3 offline: the list says so, and the watch that could not be changed stays as it was", { skip }, async () => {
  const { p, g, sched, end } = await open({ g: { schedules: NEWS, watches: WATCHES } }); g.answer = (m, path) => (path.endsWith("/watches") ? { status: 503, body: { error: "Coder's server could not be reached." } } : null);
  await sched(); await p.waitForSelector(".gls-page .gls-err"); assert.match(await p.innerText(".gls-page"), /Watching\s+Coder's server could not be reached/); assert.equal(await p.locator("li[data-id]").count(), 1, "the jobs with a time are still there"); await end();
});

test("WP4 the Permissions page has a row for each", { skip }, async () => {
  const { p, g, shot, end } = await open(); await p.click("#glsPerm"); await p.waitForSelector(".gls-perm"); const t = await p.innerText(".gls-page"); for (const s of ["Create pictures", "Create videos", "Watch for changes"]) assert.ok(t.includes(s), s);
  const row = p.locator("li", { hasText: "Watch for changes" }).first(); await row.scrollIntoViewIfNeeded(); await shot("permissions-watch"); await p.locator("li", { hasText: "Create videos" }).first().scrollIntoViewIfNeeded(); await shot("permissions-pictures"); await row.locator("label", { hasText: "Never" }).click(); for (let i = 0; i < 50 && !g.posts.length; i++) await p.waitForTimeout(40); assert.deepEqual(g.posts[0][2], { set: { t_watch: "deny" } }); await end();
});

const PIC = process.env.PIC ? readFileSync(process.env.PIC) : Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"), CLIP = process.env.CLIP ? readFileSync(process.env.CLIP) : Buffer.alloc(0);
for (const [look, o] of LOOKS) test("WP5 " + look + ": a made picture and a made video float in the chat with their name and Download; one that is gone says so", { skip }, async () => {
  const g = gloopys({}), f = (id, name, made, prompt) => ({ type: "file", id, name, made, size: 5000, prompt, at: now });
  g.events[TR] = [{ type: "user", at: now - 6e4, text: "Draw the beach at sunset, then make it move" }, { type: "bash", id: "m1", tool: "create_image", verb: "Create a picture", command: "The beach at sunset" }, { type: "result", id: "m1", code: 0, output: "Made", label: "Created a picture" }, f("fpic000000001", "beach.png", "picture", "The beach at sunset"), { type: "text", text: "Here is the beach. Now the video." }, f("fvid000000001", "beach.mp4", "video", "Waves at sunset"), { type: "text", text: "It is 6 seconds long." }, f("fgone00000001", "old.png", "picture", "An old one"), { type: "done", text: "Want it wider?" }]; delete g.chats.find((c) => c.id === TR).pending;
  const { p, fits, shot, end } = await open({ ...o, more: async (q) => { await q.route(/\/files\/f\w+\/view/, (r) => { const id = /files\/(\w+)/.exec(r.request().url())[1]; return r.fulfill(id.startsWith("fgone") ? { status: 404, contentType: "application/json", body: '{"error":"gone"}' } : { status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, url: "/api/coder/made/" + id, type: id.startsWith("fvid") ? "video/mp4" : "image/png" }) }); }); await q.route(/\/api\/coder\/made\//, (r) => r.fulfill(r.request().url().includes("fvid") ? { status: 200, contentType: "video/mp4", body: CLIP } : { status: 200, contentType: "image/png", body: PIC })); } }, g);
  await p.$eval('[data-gl="' + TR + '"]', (e) => e.click()); await p.waitForSelector("#cdMade-fpic000000001 img"); if (o.on === false) await p.evaluate(() => { const s = document.querySelector("#gfScrim, .gf-scrim"); if (s && s.offsetParent) s.click(); });
  assert.match(await p.innerText("#cdMade-fpic000000001"), /beach\.png\s*Download/); assert.match(await p.innerText("#cdMade-fgone00000001"), /This picture is no longer kept\./);
  assert.deepEqual(await p.$eval("#cdMade-fpic000000001", (e) => { const s = getComputedStyle(e); return [s.borderTopWidth, s.boxShadow, s.backgroundColor]; }), ["0px", "none", "rgba(0, 0, 0, 0)"], "no card around it");
  await fits(); await p.waitForTimeout(SHOTS ? 800 : 0); await shot("chat-video-" + look); await p.$eval("#cdMade-fpic000000001", (e) => e.scrollIntoView({ block: "center" })); await shot("chat-picture-" + look);
  await end();
});
