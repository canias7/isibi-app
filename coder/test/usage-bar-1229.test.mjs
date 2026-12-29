// THE MONTH'S USE AT THE TOP RIGHT ON A COMPUTER (2026-12-29; public/usage-bar.js and .css): in Coder's chat bar and Mate's, and in the same corner of
// the other pages; the panel under it; how it gives way in a narrow window; nothing on a phone, in Settings, in a voice call or with plans off;
// and nothing redrawn while a chat is. The real page and the real plan routes with a pretend payment service. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { planEnv, planSpace, member, KEYS } from "./plan-fakes.mjs";
import { matePage } from "./fixtures/mate-page.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 90000 };
const PUB = new URL("../public/", import.meta.url).pathname, TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@x.test', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
let B = null; const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const TITLE = "Add a gift card page with a message, an amount and a picture";
const spend = async (env, parts) => { for (const [who, n] of parts) { const id = who + Math.random(); await account(env, "u1", "open", { id, est: 1, who }); await account(env, "u1", "close", { id, ticks: Math.round(monthOf("pro") * n) }); } };
const ask = (env, u, q) => handlePlan(new Request("https://gofarther.test" + u.pathname + u.search, { method: q.method(), ...(q.method() === "POST" ? { body: q.postData() || "{}" } : {}) }), env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, {});

async function open({ at = "/", width = 1180, height = 720, dark = false, plans = "on", used = [["mate", 0.12], ["coder", 0.26]], touch = false } = {}) {
  const env = planEnv(plans), errors = []; if (plans === "on") { await member(env); await spend(env, used); }
  const chat = { id: "shop-aaaa1", name: "ana/shop", repo: "ana/shop", title: TITLE, base: "main", branch: "coder/shop-aaaa1", turn: 1, at: Date.now(), status: "idle", mode: "default" };
  const ctx = await (await browser()).newContext({ viewport: { width, height }, serviceWorkers: "block", locale: "en-US", hasTouch: touch }); if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  await ctx.route(/^(?!data:|blob:).*/, async (route) => {
    const q = route.request(), u = new URL(q.url()), p = u.pathname.replace(/^\/api\/coder/, ""), j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }); if (u.host !== "gofarther.test") return route.abort();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      if (p === "/plan" || p.startsWith("/plan/")) { const r = await ask(env, u, q); return j(await r.json(), r.status); }
      if (p === "/projects") return j({ ok: true, projects: [chat], cloud: true });
      if (p.startsWith("/projects")) return j({ ok: true, project: chat, events: [{ at: 1, type: "user", text: "Add it" }, { at: 2, type: "done", text: "The gift card page is in." }], messages: [], queue: [], running: false, next: 2, rules: { allow: [] } });
      return j({ "/github": { ok: true, connected: true, login: "ana" }, "/github/repos": { ok: true, repos: [{ repo: "ana/shop" }] }, "/settings": { prefs: {} }, "/connectors": { connectors: [] } }[p] || { ok: true });
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname); if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e))); await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" }); await p.waitForSelector(".gf-item[data-chat]", { state: "attached" });
  if (plans === "on") await p.waitForFunction(() => window.gfPlan && window.gfPlan.month && window.gfPlan.month());
  return { p, env, errors, end: async () => { assert.deepEqual(errors, []); await ctx.close(); } };
}
/** The ones a person can see and press: what is over them is found where they are. */
const seen = (p) => p.evaluate(() => [...document.querySelectorAll("[data-ut]")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map((b) => { const r = b.getBoundingClientRect(), i = b.querySelector(".ut-bar"); return { where: b.parentElement.className, text: b.innerText.trim(), says: b.getAttribute("aria-label"), bar: i.getClientRects().length ? i.offsetWidth : 0, left: r.left, right: r.right, top: r.top, full: b.classList.contains("is-full") }; }));
const inChat = (p) => p.waitForSelector("#gfApp #cdUse [data-ut]");
const size = async (p, width, height = 720) => { await p.setViewportSize({ width, height }); await p.waitForTimeout(250); };

for (const dark of [false, true]) test("in Coder's bar, left of its buttons; pressed, the panel; Escape, a click beside it, its link" + (dark ? ": dark" : ""), skip, async () => {
  const x = await open({ dark }), { p } = x; await inChat(p); let [b, ...more] = await seen(p); assert.deepEqual([more.length, b.where, b.text, b.bar, b.full], [0, "ut is-head", "38%", 84, false]); assert.equal(b.says, "Usage: 38% of this month’s amount is used");
  const see = await p.locator("#cdChanges").boundingBox(); assert.ok(b.right <= see.x && see.x - b.right < 40, JSON.stringify([b, see]));
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".ut-bar i")).backgroundColor), dark ? "rgb(239, 239, 239)" : "rgb(27, 27, 27)");
  await p.focus("#cdUse [data-ut]"); await p.keyboard.press("Enter"); await p.waitForSelector("#utPop"); assert.equal(await p.getAttribute("#cdUse [data-ut]", "aria-expanded"), "true");
  const words = (await p.innerText("#utPop")).replace(/\s+/g, " "); assert.match(words, /^This month 38% Resets on \w+ \d+ Mates 12% Coder 26% See usage$/);
  const g = await p.locator("#utPop").boundingBox(); assert.ok(g.y > b.top + 25 && g.x + g.width <= 1180, JSON.stringify(g));
  await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.className), "ut-go");
  await p.keyboard.press("Escape"); assert.equal(await p.locator("#utPop").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.hasAttribute("data-ut")), true); assert.equal(await p.getAttribute("#cdUse [data-ut]", "aria-expanded"), "false");
  await p.click("#cdUse [data-ut]"); await p.waitForSelector("#utPop"); await p.mouse.click(600, 420); assert.equal(await p.locator("#utPop").count(), 0); await p.click("#cdUse [data-ut]"); await p.click("#cdUse [data-ut]"); assert.equal(await p.locator("#utPop").count(), 0, "a second press closes it");
  await p.click("#cdUse [data-ut]"); await p.click("#utPop .ut-go"); await p.waitForSelector('.cd-page[data-page="plan"]'); assert.equal(new URL(p.url()).pathname, "/settings/plan"); assert.equal(await p.locator("#utPop").count(), 0); assert.deepEqual(await seen(p), [], "none in Settings");
  await x.end();
});
test("a narrow window: the name shortens first, then the bar goes, then all of it; nothing is ever pushed out or covered", skip, async () => {
  const x = await open(), { p } = x; await inChat(p); const got = [];
  const row = () => p.evaluate(() => { const h = document.querySelector("#gfApp .cd > .cd-head"), k = [...h.children].filter((e) => e.getBoundingClientRect().width > 1 && !e.matches(".gf-sr, .cd-head-sp")).map((e) => e.getBoundingClientRect()), end = h.getBoundingClientRect().right; return { title: Math.round(document.querySelector("#cdTitleBar").getBoundingClientRect().width), over: k.some((r, i) => r.right > end || (i && r.left < k[i - 1].right - 0.5)), dots: !!document.querySelector("#cdChatMore").getClientRects().length }; });
  const wide = (await row()).title;
  for (let w = 1180; w >= 762; w -= 19) { await size(p, w); const [b] = await seen(p), r = await row(); assert.equal(r.over, false, w + ": " + JSON.stringify(r)); assert.ok(r.dots); if (b && !b.bar) assert.ok(r.title < wide / 2, "the name gave way before the bar: " + JSON.stringify([w, r, wide])); got.push(!b ? 0 : b.bar ? 2 : 1); }
  assert.equal(got[0], 2); assert.ok(got.includes(1) && got.includes(0), got.join("")); assert.deepEqual(got, [...got].sort((a, b) => b - a), "it only gives way, never flickers: " + got.join(""));
  await size(p, 1180); assert.equal((await seen(p))[0].bar, 84);
  await p.click("#cdUse [data-ut]"); await p.waitForSelector("#utPop"); await size(p, 765); assert.equal(await p.locator("#utPop").count(), 0, "its button gone, the panel goes too"); await x.end();
});
test("the same corner of the start page and the other pages, clear of what is there; not on Plans or in Settings", skip, async () => {
  const x = await open(), { p } = x; await inChat(p);
  await p.evaluate(() => [...document.querySelectorAll("#gfSideWrap button")].find((b) => b.textContent.trim() === "New chat").click()); await p.waitForSelector("#cdUseTop [data-ut]"); const at = [["new", (await seen(p))[0]]]; assert.equal((await seen(p)).length, 1);
  for (const h of [330, 480, 640]) for (const w of [780, 1000]) { await size(p, w, h); const [b] = await seen(p); assert.ok(b, w + "x" + h); const hit = await p.evaluate((b) => [...document.querySelectorAll(".cd-nl-mid > *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > b.left && r.top < b.top + 30 && r.bottom > b.top; }).map((e) => e.className), b); assert.deepEqual(hit, [], w + "x" + h); } await size(p, 1180);
  for (const k of ["pages", "schedule", "plugins", "memory", "vault", "storage"]) {
    await p.goto("https://gofarther.test/" + k); await p.waitForSelector(".cd-page .cd-page-bar [data-ut]", { state: "attached", timeout: 2500 }).catch(() => {}); if (!(await p.locator(".cd-page").count())) continue; /* (Vault and Storage are Mate's, and Mate is not on for this account) */
    for (const w of [1180, 900, 770]) { await size(p, w); const l = await seen(p); if (w === 1180) { assert.equal(l.length, 1, k); assert.equal(l[0].where, "ut is-page"); at.push([k, l[0]]); } const hit = l[0] && await p.evaluate((b) => [...document.querySelectorAll(".cd-page-bar > :not(.ut):not([hidden])")].some((e) => { const r = e.getBoundingClientRect(); return r.width && r.left < b.right && r.right > b.left; }), l[0]); assert.ok(!hit, k + " at " + w); } await size(p, 1180);
  }
  assert.ok(at.length >= 5, "seen on: " + at.map((a) => a[0])); for (const [k, b] of at) { assert.ok(b.right > 1130 && b.top < 24, k + JSON.stringify(b)); assert.equal(b.bar, 84, k); } assert.ok(Math.max(...at.map((a) => a[1].right)) - Math.min(...at.map((a) => a[1].right)) < 30, JSON.stringify(at));
  for (const k of ["/plans", "/settings/billing", "/settings/general"]) { await p.goto("https://gofarther.test" + k); await p.waitForSelector(".cd-page"); await p.waitForFunction(() => window.gfPlan.month()); assert.deepEqual(await seen(p), [], k); } await x.end();
});
test("redrawn alone: while a chat is drawn again its button is the same one, untouched; new numbers change only it, with the focus and the panel kept; full is red", skip, async () => {
  const x = await open(), { p, env } = x; await inChat(p);
  await p.evaluate(() => { const b = document.querySelector("#cdUse [data-ut]"); window.was = b; window.hits = 0; new MutationObserver((l) => { window.hits += l.length; }).observe(document.querySelector("#cdUse"), { subtree: true, childList: true, attributes: true, characterData: true }); });
  for (let i = 0; i < 4; i++) { await p.fill("#gfApp #cdIn", "word ".repeat(i + 1)); await p.click("#cdChanges"); } await p.waitForTimeout(200); assert.deepEqual(await p.evaluate(() => [window.hits, document.querySelector("#cdUse [data-ut]") === window.was]), [0, true]);
  await p.click("#cdUse [data-ut]"); await p.focus("#utPop .ut-go"); await spend(env, [["coder", 0.7]]); await p.evaluate(() => { window.head = 0; new MutationObserver((l) => { window.head += l.filter((m) => !m.target.closest || !m.target.closest(".ut")).length; }).observe(document.querySelector("#gfApp .cd-head"), { childList: true }); });
  await p.evaluate(() => { const n = Date.now; Date.now = () => n() + 61000; window.dispatchEvent(new Event("focus")); }); await p.waitForFunction(() => /100%/.test(document.querySelector("#utPop").innerText));
  assert.deepEqual(await p.evaluate(() => [document.activeElement.className, document.querySelector("#cdUse [data-ut]") === window.was, window.head]), ["ut-go", true, 0]); const [b] = await seen(p); assert.deepEqual([b.text, b.full, b.bar], ["100%", true, 84]); await p.keyboard.press("Escape"); await x.end();
});
test("nothing with plans off, nor for an account with no month; a phone keeps its own short bar and has none of this", skip, async () => {
  const off = await open({ plans: "off" }); await off.p.waitForSelector("#gfApp .cd-head"); await off.p.waitForTimeout(500); assert.equal(await off.p.locator("[data-ut]").count(), 0); await off.end();
  const ph = await open({ width: 390, height: 844, touch: true }); await ph.p.waitForSelector("#acUse"); assert.equal(await ph.p.locator("[data-ut]:visible").count(), 0); assert.match(await ph.p.innerText("#acUse"), /38% used/); await size(ph.p, 1180); await ph.p.waitForSelector("[data-ut]:visible"); assert.equal(await ph.p.locator("#acUse").count(), 0); await ph.end();
});
test("the card over the name no longer has it", skip, async () => {
  const x = await open(), { p } = x; await inChat(p); await p.click("#gfEmail"); await p.waitForSelector("#acCard"); assert.match(await p.innerText("#acCard"), /Edit profile/); assert.doesNotMatch(await p.innerText("#acCard"), /%|This month|Resets/); await x.end();
});
test("in Mate's bar, by its computer; a full voice view hides it", skip, async () => {
  const x = await matePage(await browser()), { p, r } = x;
  try {
    Object.assign(r.env, KEYS, { CODER_PLANS: "on", PLAN_ACCOUNT: planSpace(), CODER_USERS: "everyone" }); await member(r.env); await spend(r.env, [["mate", 0.12], ["coder", 0.26]]);
    await p.route(/\/api\/coder\/plan(?:[/?]|$)/, async (route) => { const q = route.request(), a = await ask(r.env, new URL(q.url()), q); await route.fulfill({ status: a.status, contentType: "application/json", body: await a.text() }); });
    await size(p, 1180); await p.reload(); await p.waitForFunction(() => window.GloopyView && window.gfPlan.month()); await p.waitForSelector("#gfGloopyApp #cdUseTop [data-ut]:visible"); let [b] = await seen(p); assert.deepEqual([b.where, b.text, b.bar], ["ut is-corner", "38%", 84]); await p.evaluate(() => window.GloopyView.show("gloopy-main")); await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await p.fill("#gfGloopyApp #cdIn", "Hello"); await p.press("#gfGloopyApp #cdIn", "Enter"); await p.waitForSelector("#gfGloopyApp .gls-head [data-ut]");
    for (const w of [1180, 800, 765]) { await size(p, w); [b] = await seen(p); assert.ok(b, String(w)); assert.equal(b.where, "ut is-head"); const pc = await p.locator("#gfGloopyApp .gls-pc").boundingBox(), who = await p.locator("#gfGloopyApp .gls-chip").boundingBox(); assert.ok(b.right <= pc.x && b.left >= who.x + who.width && Math.abs(b.top + 15 - pc.y - pc.height / 2) < 4, JSON.stringify([w, b, pc, who])); }
    await size(p, 1180); await p.click("#gfGloopyApp .gls-head [data-ut]"); assert.match((await p.innerText("#utPop")).replace(/\s+/g, " "), /This month 38%.*Mates 12% Coder 26%/); await p.keyboard.press("Escape");
    await p.evaluate(() => document.documentElement.classList.add("mv-full")); assert.deepEqual(await seen(p), []);
  } finally { await x.end(); }
});
