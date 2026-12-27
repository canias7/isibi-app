// GLOOPY'S SCREENS WHILE IT IS NOT SWITCHED ON (2026-12-24; public/gloopys.js off, one-view.js, coder.js), in a real browser: the
// desktop app's first place shows them, each thing that would need Gloopy says so, and nothing of it reaches the server. And the
// Worker refuses all of it by itself.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, PLUGINS } from "./fixtures/gloopys-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const G = "#gfGloopyApp ", SAID = "Mate isn’t switched on yet", sq = (id) => '.gf-place[data-place="' + id + '"]';
async function open(o = {}) {
  browser = browser || await require(pw).chromium.launch();
  const x = await oneSite(browser, { dark: false, open: "c1", ...o }), { p, ctx } = x, sent = [], bad = [];
  p.setDefaultTimeout(10_000);
  if (o.plugins) await p.route(/\/api\/coder\/plugins\/from-github$/, (r) => r.fulfill({ json: { ok: true, installed: [{ id: "notes@acme", name: "notes", title: "notes", by: "Acme", description: "Notes", enabled: true }], list: [] } }));
  if (o.plugins) await p.route(/\/api\/coder\/(plugins|owner-skills)$/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { ok: true, ...(/plugins$/.test(r.request().url()) ? PLUGINS : PLUGINS.skills) } }) : r.fulfill({ json: { ok: true } })));
  p.on("request", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/")) sent.push([r.method(), u.pathname.slice("/api/coder".length)]); });
  p.on("console", (m) => { if (m.type() === "error") bad.push(m.text()); });
  await p.waitForTimeout(300); sent.length = 0;
  if (o.go !== false) { await p.click(sq("assistant")); await p.waitForSelector(G + "#cdForm"); }
  /** What was asked of Gloopy, and what would have changed anything. */
  const wrong = () => sent.filter(([m, at]) => m !== "GET" || /^\/(gloopy|projects\/gloopy|transcribe|voice)/.test(at));
  const tip = async () => { const t = await p.waitForSelector(".gls-tip"); assert.equal(await t.innerText(), SAID); assert.equal(await p.locator(".gls-tip").count(), 1); return t.boundingBox(); };
  return { ...x, sent, wrong, tip, end: async () => { assert.deepEqual(wrong(), []); assert.deepEqual(bad, []); assert.deepEqual(x.errors, []); await ctx.close(); } };
}
const near = (a, b) => Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 120 && Math.min(Math.abs(a.y + a.height - b.y), Math.abs(b.y + b.height - a.y)) < 20;

test("OF1 the place shows Mate's own screens: the sidebar, its hello, the box with +, mic and voice, the computer icon, one quiet line; nothing made up, nothing past the edge", { skip }, async () => {
  for (const o of [{}, { dark: true }, { width: 640, height: 760 }]) {
    const { p, end } = await open(o);
    assert.equal(await p.isVisible("#gfSoon"), false); assert.equal(await p.getAttribute(sq("assistant"), "aria-label"), "Mates"); assert.equal(await p.locator(".gf-place-g").count(), 0, "its square as it was");
    for (const s of ["#cdAttach", "#cdMic", "#cdVoiceMode"]) assert.equal(await p.isVisible(G + s), true, s);
    assert.ok(await p.innerText(G + ".gls-line")); assert.equal(await p.locator(G + ".cd-ai, " + G + ".cd-start").count(), 0); assert.equal(await p.innerText(G + ".gls-wh"), SAID); assert.equal(await p.locator(G + ".gls-head").count(), 0, "no bar");
    assert.deepEqual(await p.$$eval("[data-gl]", (l) => l.map((b) => b.innerText.trim())), ["Mate"]);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const bar = await p.locator(G + ".gls-hi").boundingBox(), squares = await p.locator(sq("coder")).boundingBox();
    if (o.width) assert.ok(bar.y >= squares.y + squares.height, "the squares are not over its figure");
    else { const ys = []; for (const s of ["#glsNew", "#glsSched", "#glsPlug", "[data-gl]", ".gf-me"]) ys.push((await p.locator(s).boundingBox()).y); assert.deepEqual([...ys].sort((a, b) => a - b), ys); }
    await p.click(sq("coder")); assert.equal(await p.isVisible("#gfApp #cdForm"), true); assert.equal(await p.locator("#glsNew").count(), 0); assert.equal(await p.isVisible(G), false);
    await end();
  }
});
test("OF2 sending, +, a pasted file, the mic, the voice and the computer each say so beside what was pressed; the words stay, also after a visit to Coder", { skip }, async () => {
  const { p, tip, end } = await open(), at = (s) => p.locator(G + s).first().boundingBox();
  await p.fill(G + "#cdIn", "Find me a dentist"); await p.click(G + ".cd-main-send"); assert.ok(near(await tip(), await at(".cd-main-send"))); assert.equal(await p.inputValue(G + "#cdIn"), "Find me a dentist");
  await p.locator(G + "#cdIn").press("Enter"); await tip(); assert.equal(await p.inputValue(G + "#cdIn"), "Find me a dentist"); assert.equal(await p.locator(G + ".cd-user").count(), 0, "nothing shown as sent");
  await p.click(sq("coder")); await p.click(sq("assistant")); assert.equal(await p.inputValue(G + "#cdIn"), "Find me a dentist"); assert.equal(await p.locator(".gls-tip").count(), 0);
  await p.fill(G + "#cdIn", ""); let picker = 0; p.on("filechooser", () => { picker++; });
  for (const s of ["#cdAttach", "#cdMic", "#cdVoiceMode"]) { await p.click(G + s); assert.ok(near(await tip(), await at(s)), s); }
  assert.equal(picker, 0); assert.equal(await p.locator("#cdScr").count(), 0); assert.equal(await p.locator(".cd-vrow").count(), 0);
  await p.$eval(G + "#cdIn", (e) => { const d = new DataTransfer(); d.items.add(new File(["x"], "a.png", { type: "image/png" })); e.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }); await tip(); assert.equal(await p.locator(G + ".cd-boxatt").count(), 0);
  await p.waitForSelector(".gls-tip", { state: "detached" });
  await end();
});
test("OF3 New Mate, its name's window and Schedule open and can be filled in; Create, Save and Clear say so there, and what was typed stays", { skip }, async () => {
  const { p, end } = await open(), err = (t) => p.waitForFunction((x) => [...document.querySelectorAll(".gls-dlg .gls-err")].some((e) => !e.hidden && e.textContent === x), t);
  await p.click("#glsNew"); assert.equal(await p.locator('[name="glsShape"]').count(), 30); await p.fill("#glsName", "Inbox"); await p.fill("#glsJob", "Read my email"); await p.click('.gls-dlg [type="submit"]'); await err(SAID + ".");
  assert.deepEqual([await p.inputValue("#glsName"), await p.inputValue("#glsJob")], ["Inbox", "Read my email"]); await p.click(".gls-x"); assert.equal(await p.locator("[data-gl]").count(), 1);
  await p.hover("[data-gl]"); await p.click(".gls-more"); await p.click('[data-do="edit"]'); await p.click('.gls-dlg [type="submit"]'); await err(SAID + "."); await p.click(".gls-dlg [data-del]"); await p.click('.gls-dlg.is-small [type="submit"]'); await err(SAID + "."); await p.click(".gls-x");
  await p.click("#glsSched"); assert.match(await p.innerText(".gls-page"), /^Schedule\s+New[\s\S]*Mate isn’t switched on yet\. Its schedules will be listed here\.$/); assert.equal(await p.locator(".gls-list").count(), 0);
  await p.click("#glsAdd"); await p.fill("#glsTask", "Read my email"); await p.click('.gls-dlg [type="submit"]'); await err(SAID + "."); assert.equal(await p.inputValue("#glsTask"), "Read my email"); await p.click(".gls-x");
  await p.click(sq("assistant")); await p.waitForSelector(".gls-page", { state: "detached" }); assert.equal(await p.isVisible(G + "#cdForm"), true); assert.equal(new URL(p.url()).pathname, "/");
  await end();
});
test("OF4 Plugins shows Mates' skills and the account's connectors; a change from here says so and is not sent; the same page in Coder goes through", { skip }, async () => {
  const { p, sent, wrong, end } = await open({ plugins: true });
  await p.click("#glsPlug"); await p.waitForSelector(".mks-tabs"); await p.click('[data-mks-top="connectors"]'); await p.waitForFunction(() => { const e = document.querySelector("#gfGloopyApp .mcx"); return e && !/Loading/.test(e.innerText) && /Discover/.test(e.innerText); }); assert.doesNotMatch(await p.innerText("#gfGloopyApp .mcx"), /GitHub/, "GitHub is Coder's"); await p.click('[data-mks-top="skills"]');
  await p.click(".mks-new"); await p.fill("#mks-name", "Trip"); await p.fill("#mks-text", "Plan it."); await p.click("[data-save]"); await p.waitForFunction((t) => document.querySelector(".is-new .mks-err").textContent.includes(t), SAID); assert.equal(await p.inputValue("#mks-text"), "Plan it."); assert.deepEqual(wrong(), []); await p.click(".is-new [data-x]"); await p.click("[data-yes]");
  const sw = ".fg-row .mks-sw"; await p.click(sq("coder")); await p.click("#cdSidePlugins"); await p.click('.pgx-body [data-mks-top="github"], [data-mks-top="github"]'); await p.waitForSelector(sw, { state: "attached" }); await p.$eval(sw, (e) => e.click());
  for (let i = 0; i < 40 && !/enabled/.test(JSON.stringify(wrong())); i++) await p.waitForTimeout(50); assert.match(JSON.stringify(wrong().filter((x) => !/from-github\/check$/.test(x[1]))), /^\[\["POST","\/plugins\/[^"]+\/enabled"\]\]$/); // (the page's own look for new versions goes out too)
  sent.length = 0;
  await end();
});
test("OF5 the gear and its keys open the app's own Settings, and closing it is Mate's place again", { skip }, async () => {
  const { p, end } = await open();
  await p.click("#glsSched"); await p.waitForSelector(".gls-page");
  // (Out of Settings, the page they were opened from is there again: 2026-12-26.)
  const at = new URL(p.url()).pathname; await p.click("#gfGear"); await p.waitForSelector(".cd-set-page"); await p.click(".cd-set-back"); await p.waitForSelector(".gls-page"); assert.equal(await p.locator(".cd-set-page").count(), 0); assert.equal(new URL(p.url()).pathname, at); await p.click(".gls-page .gls-back, .gls-page .cd-page-back, .cd-page-back"); await p.waitForSelector(G + "#cdForm");
  for (const [press, page] of [["#gfGear", "general"], ["keys", "general"]]) {
    if (press === "keys") await p.keyboard.press("Control+,"); else await p.click(press);
    await p.waitForSelector('.cd-set-page[data-page="' + page + '"]'); assert.equal(await p.isVisible(".cd-set-page"), true); await p.click(".cd-set-back");
    await p.waitForSelector(G + "#cdForm"); assert.equal(await p.isVisible("#gfApp"), false); assert.equal(await p.isVisible("#glsNew"), true); assert.equal(await p.getAttribute(sq("assistant"), "aria-current"), "page"); assert.equal(new URL(p.url()).pathname, "/");
  }
  await p.click("#gfGear"); await p.waitForSelector(".cd-set-page"); await p.click(".cd-set-back"); await p.waitForSelector(G + "#cdForm"); await p.click(sq("coder")); assert.equal(await p.isVisible("#gfApp #cdForm"), true); assert.equal(await p.isVisible(G), false);
  await end();
});
test("OF6 it is not asked again and again: with the place open, the server hears nothing about Mate", { skip }, async () => {
  const { p, sent, end } = await open(); await p.waitForTimeout(1000); sent.length = 0;
  await p.clock.install(); await p.clock.runFor(120_000); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(300);
  assert.deepEqual(sent.filter(([, at]) => /gloopy/.test(at)), []); await end();
});
test("OF7 on, nothing of this shows and a message goes out; in a browser nothing of Mate is offered while it is off", { skip }, async () => {
  const g = gloopys({ empty: true }), a = await open({ gloopy: {}, go: false }); await g.route(a.p); await a.p.evaluate(() => window.GloopyView.attention());
  await a.p.click(sq("assistant")); await a.p.waitForSelector(G + "#cdForm"); assert.equal(await a.p.locator(".gls-off").count(), 0); assert.ok(await a.p.innerText(G + ".gls-line")); assert.equal(await a.p.locator(".gf-place-g").count(), 1);
  await a.p.fill(G + "#cdIn", "Hello"); await a.p.click(G + ".cd-main-send"); for (let i = 0; i < 40 && !g.posts.length; i++) await a.p.waitForTimeout(50); assert.match(JSON.stringify(g.posts[0]), /gloopy-main[\s\S]*Hello/); assert.equal(await a.p.locator(".gls-tip").count(), 0); await a.ctx.close();
  const b = await open({ on: false, go: false }); assert.equal(await b.p.isVisible('.gf-tab[data-agent="gloopy"]'), false); assert.equal(await b.p.locator(".gf-place").count(), 0); await b.end();
});
test("OF8 the Worker refuses it by itself while Mate is off: a message, a new one, a change, a schedule, a file, its screen, clearing; no machine called, nothing written", async () => {
  const { handleCoder } = await import("../src/coder-routes.mjs");
  const m = new Map([["coder/u1/gloopy-main/meta.json", JSON.stringify({ id: "gloopy-main", kind: "gloopy", title: "Mate", status: "idle", turn: 1, at: 1 })]]), wrote = [], calls = [];
  const bucket = { get: async (k) => (m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), etag: "e", httpEtag: '"e"' } : null), head: async () => null, put: async (k) => { wrote.push(k); return { etag: "e" }; }, delete: async (k) => { wrote.push(k); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
  const env = { CODER_ON: "on", CODER_USERS: "a@b.c", CODER_BUCKET: bucket, GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", CODER_TOKEN_KEY: "k".repeat(44) };
  const deps = { cloudPaused: true, authUser: async () => ({ id: "u1", email: "a@b.c" }), container: () => ({ fetch: async (r) => { calls.push(r.url); return new Response("{}"); } }), dropMachine: async () => { calls.push("mushroom"); }, fetchFn: async (u) => { calls.push(String(u)); return new Response("{}"); } };
  const M = "/projects/gloopy-main";
  for (const [method, path, body] of [["GET", "/gloopy"], ["GET", "/gloopy/chats"], ["POST", "/gloopy/chats", { name: "Inbox" }], ["POST", "/gloopy/chats/gloopy-main", { name: "X" }], ["POST", "/gloopy/notes", { notes: "x" }], ["POST", M + "/message", { text: "hi" }], ["POST", M + "/queue", { text: "hi" }], ["GET", M + "/schedules"], ["POST", M + "/schedules", { add: { task: "x", every: "day", time: "08:00" } }], ["PUT", M + "/files", { a: 1 }], ["GET", M + "/screen"], ["POST", M + "/screen", { take: true }], ["GET", M + "/browser"], ["POST", M + "/route", { ticket: true }], ["GET", M + "/state"], ["DELETE", M]]) {
    const r = await handleCoder(new Request("https://gofarther.dev/api/coder" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer t" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, null, deps);
    assert.ok(r.status === 503 || r.status === 404, method + " " + path + " " + r.status);
  }
  assert.deepEqual([wrote.filter((k) => !k.startsWith("coder/people/")), calls], [[], []]); // (who the account is: written at any request)
});
