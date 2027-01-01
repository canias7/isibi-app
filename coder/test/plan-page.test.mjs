// PLANS ON THE PAGE (2026-12-25; public/plans.js): every state of the Plans page and of Settings > Usage (Billing: billing-tab-1229.test.mjs), the notices above the box, what
// an account with no plan can and can't do; website, desktop app and phone app, light and dark. The real page and the real routes
// (src/plan-routes.mjs) with a pretend Stripe (plan-stripe-fake.mjs); the rest of Coder's server is a stand-in. No network.
//
//   PLAN_SHOTS=<folder> node --test test/plan-page.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { gate } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";
import { PLAN, monthOf } from "../src/plan-config.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { settled } from "./phone-site.mjs";

const PRO = '{"kind":"plan","plan":"pro","every":"month"}';
let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.PLAN_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@x.test', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
const DESK = `window.opened = []; window.open = (u) => { window.opened.push(u); return null; }; window.schedRan = []; window.schedFailed = []; window.gofartherDesktop = { scheduled: { ready: async () => {}, list: async () => [], runNow: async (n) => { window.schedRan.push(n); return {}; }, failed: async (o) => { window.schedFailed.push(o); return true; }, started: async () => true, onRun: (f) => { window.schedRun = f; }, onChanged: () => {} }, local: { info: async () => ({ computer: 'Studio', computerId: '0123456789abcdef0123456789abcdef', platform: 'darwin', signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: async () => ({ status: 200, body: {} }) } }; localStorage.setItem('gf_runs_on', '{"coder":"cloud"}');`;
let B = null;
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

/** `state`: what the account has when the page opens. */
async function setUp(state, o = {}) {
  const env = planEnv(state === "off" ? "off" : "on"), S = fakeStripe(); env.APP_ORIGIN = "https://gofarther.test";
  const kept = new Map(); env.CODER_BUCKET = { get: async (k) => (kept.has(k) ? { text: async () => kept.get(k) } : null), put: async (k, v) => { kept.set(k, v); } };
  const email = state === "free" ? "owner@x.test" : "ana@x.test";
  const ask = async (what, m = "GET", body = null, ua = "") => handlePlan(new Request("https://gofarther.test/api/coder/plan" + what, { method: m, ...(m === "POST" ? { body: body || "{}" } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => ({ id: "u1", email }), coderAllowed: () => true }, { fetchFn: S.fetch });
  const rec = () => env.PLAN_ACCOUNT.all.get("u1").it, use = async (share, id = "x" + Math.random()) => { await account(env, "u1", "open", { id, est: 1, who: "coder" }); await account(env, "u1", "close", { id, ticks: Math.round(monthOf("pro") * share) }); };
  if (!["off", "free", "none"].includes(state)) {
    const r = await (await ask("/checkout", "POST", o.buy ? JSON.stringify({ kind: "plan", ...o.buy }) : PRO)).json(); const c = S.pay(r.url); await ask("?fresh=1");
    if (state === "used" || state === "gone") for (const [id, who, n] of [["a", "coder", 0.21], ["b", "mate", 0.09], ["c", "voice", 0.03]]) { await account(env, "u1", "open", { id, est: 1, who }); await account(env, "u1", "close", { id, ticks: Math.round(monthOf("pro") * n) }); }
    if (state === "used") await use(0.5); if (state === "gone") await use(0.7);
    if (state === "ending") await ask("/cancel", "POST");
    if (state === "past_due" || state === "unpaid") { const s = S.subs[0], i = s.items.data[0], now = Math.floor(Date.now() / 1000); i.current_period_start = now - (state === "unpaid" ? 16 : 2) * 86400; i.current_period_end = i.current_period_start + 30 * 86400; s.status = "past_due"; await ask("?fresh=1"); }
    if (state === "refunded") { c.refunded = true; await ask("?fresh=1"); }
    if (state === "disputed") { S.fight(c, "needs_response"); await ask("?fresh=1"); }
  }
  if (o.more) await ask("/more", "POST", JSON.stringify({ on: true, cap: 5000 }));
  return { env, S, ask, use, rec, email };
}
async function open(state, { where = "web", dark = false, at = "/", more = false, buy = null, height = 860, clock = false } = {}) {
  const k = await setUp(state, { more, buy }), phone = where === "phone", posts = [], errors = [], ctl = { down: false, hold: null };
  const chat = { id: "shop-aaaa1", name: "ana/shop", repo: "ana/shop", title: "Add a gift card page", base: "main", branch: "coder/shop-aaaa1", turn: 1, at: Date.now(), status: "idle", mode: "default" };
  const ua = "Mozilla/5.0 " + (phone ? "(iPhone) GoFartherApp/1.0" : "(Macintosh)");
  const ctx = await (await browser()).newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, userAgent: ua, locale: "en-US" });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (where === "desktop") await ctx.addInitScript(DESK);
  await ctx.route("https://gofarther.test/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method(), p = u.pathname.replace(/^\/api\/coder/, "");
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      if (m !== "GET") posts.push([m, p + u.search, JSON.parse(q.postData() || "null")]);
      if (p === "/plan" || p.startsWith("/plan/")) { if (ctl.hold) await ctl.hold; if (ctl.down) return route.abort(); const r = await k.ask(p.slice(5) + u.search, m, q.postData(), ua); return j(await r.json(), r.status); }
      if (/\/message$/.test(p)) { const no = await gate(k.env, "u1", k.email); return no ? j(await no.json(), no.status) : j({ ok: true, project: { ...chat, status: "running" }, events: [] }); }
      if (p === "/projects" && m === "GET") return j({ ok: true, projects: [chat], cloud: true });
      if (/^\/projects/.test(p)) return j({ ok: true, project: chat, events: [{ at: 1, type: "user", text: "Add a gift card page" }, { at: 2, type: "done", text: "The gift card page is in. It has an amount, a message and a send button." }], messages: [], queue: [], running: false, next: 2, rules: { allow: [] } });
      return j({ "/github": { ok: true, connected: true, login: "ana" }, "/github/repos": { ok: true, repos: [{ repo: "ana/shop" }] }, "/settings": { prefs: {} }, "/connectors": { connectors: [] } }[p] || { ok: true });
    }
    if (u.pathname === "/terms") return route.fulfill({ contentType: "text/html", body: "Terms" });
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route("https://checkout.stripe.com/**", (route) => route.fulfill({ contentType: "text/html", body: "PAY HERE" }));
  await ctx.route("https://billing.stripe.com/**", (route) => route.fulfill({ contentType: "text/html", body: "RECEIPTS" }));
  await ctx.route(/^(?!https:\/\/(gofarther\.test|checkout\.stripe\.com|billing\.stripe\.com)|data:|blob:).*/, (route) => route.abort());
  if (clock) await ctx.clock.install();
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".gf-item[data-chat]", { state: "attached" });
  const see = (t, sel = "body") => p.waitForFunction(([w, s]) => { const x = document.querySelector(s); return x && x.innerText.replace(/\s+/g, " ").includes(w); }, [t, sel], { timeout: 15000 }).catch(async () => { throw new Error("never saw: " + t + "\n" + (await p.innerText("body")).slice(-1500)); });
  const text = async () => (await p.innerText(".pl-page")).replace(/\s+/g, " ");
  const chatOpen = async () => { await p.evaluate(() => document.querySelector('.gf-item[data-chat]').click()); await p.waitForSelector("#cdIn"); await see("The gift card page is in"); };
  const send = async (t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
  return { ctx, p, posts, errors, ctl, see, text, chatOpen, send, k };
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, name + ".png") }); } };
const wide = (p) => p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll(".pl-page *, .pl-strip *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).map((e) => e.className + ":" + e.textContent.slice(0, 30)); });
const run = (name, state, o, f) => test(name, skip, async () => { const x = await open(state, o); try { await f(x); await settled(x.p); assert.deepEqual(await wide(x.p), []); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); } });
const LOOKS = [["web", false], ["web", true], ["desktop", false], ["phone", false], ["phone", true]];

for (const [where, dark] of LOOKS) {
  const tag = where + (dark ? "-dark" : ""), phone = where === "phone";
  run("no plan: looks around; sending opens the card with the words kept, and Compare plans the Plans page: " + tag, "none", { where, dark }, async ({ p, see, chatOpen, send, text, posts }) => {
    await chatOpen(); assert.equal(await p.locator(".pl-strip").count(), 0, "nothing nags while only looking");
    await send("Make it blue"); await p.waitForSelector(".gf-lock-card"); await shot(p, "card-" + tag); const card = (await p.innerText(".gf-lock-card")).replace(/\s+/g, " ").trim();
    // (No price, nothing to buy and nothing that points to it in the phone apps: the stores' rules.)
    if (phone) { assert.equal(card, "No plan on this account Mates and Coder need a plan to work. Got it"); await p.click(".gf-lock-go"); await p.waitForSelector(".gf-lock", { state: "detached" }); await p.evaluate(() => window.gfPlan.show("plans")); }
    else { assert.match(card, /^Get Pro Do more with your Mates and Coder Compare plans .*Upgrade for \$20 Renews every month\. Cancel anytime\.$/); await p.click('[data-l="plans"]'); }
    await p.waitForSelector(".pl-page.pl-plans"); await see(phone ? "No plan on this account" : "Get Pro"); await shot(p, "plans-" + tag); assert.equal(posts.filter((x) => /message$/.test(x[1])).length, 0, "nothing was sent");
    const t = await text(); assert.doesNotMatch(t, /trial/i);
    if (phone) assert.doesNotMatch(t, /\$|website|gofarther\.dev|Get |upgrade/i); else { assert.match(t, /Choose your plan Personal Business Monthly Yearly Save 17% .*Pro For everyday work .*\$20 \/ month Coder builds and fixes your apps Mates do tasks for you Usage for everyday work Max Recommended .*\$100 \/ month .*5x the usage of Pro Ultra .*\$200 \/ month .*10x the usage of Pro Ultra Max .*\$500 \/ month .*25x the usage of Pro Every plan has the same features\. Only the usage changes\. Without one, your chats and files stay readable\. Plus tax where it applies/); assert.doesNotMatch(t, /popular|Free/i); }
    await p.click(".cd-page-back"); await see("The gift card page is in"); assert.equal(await p.inputValue("#cdIn"), "Make it blue"); assert.equal(await p.locator(".cd-errbar").count(), 0); await shot(p, "limit-noplan-" + tag);
  });
  run("Usage, in use: " + tag, "used", { where, dark, at: "/settings/plan", more: !phone }, async ({ p, see, text }) => {
    await see("This month", ".pl-page"); const t = await text(); await shot(p, "usage-" + tag);
    assert.match(t, /This month 83% .*Resets on /); assert.match(t, /Mates 12% Coder 71%/); assert.doesNotMatch(t, /week|today/i);
    if (phone) assert.doesNotMatch(t, /\$|Buy|pack|receipts/i); else { assert.match(t, /Buy more usage/); assert.doesNotMatch(t, /Payment method|Invoices|Cancel|\$/, "paying is on Billing"); await p.click('.pl-page [data-pl="buymore"]'); await see("Buy for $10", ".pl-page"); await see("$10 plus tax"); assert.equal(await p.getAttribute("#bl_extra", "aria-expanded"), "true"); if (SHOTS) await shot(p, "usage-more-" + tag); await p.click("#bl_cancel"); }
    if (phone) await p.click('[data-pl="sure"]'); await see("then stops"); await shot(p, "cancel-" + tag); await p.click('[data-pl="cancel"]'); await see("won’t renew"); await p.click('[data-pl="resume"]'); await see("Renews on");
  });
  run("the month is used up: said above the box with when it starts again: " + tag, "gone", { where, dark }, async ({ p, see, chatOpen, send }) => {
    await chatOpen(); await see("You’ve used all of"); await send("And a red one"); await see("gift card page is in"); await p.waitForTimeout(300);
    assert.equal(await p.locator(".pl-page").count(), 0, "no Plans page for someone who has a plan"); assert.equal(await p.inputValue("#cdIn"), "And a red one"); assert.equal(await p.locator(".pl-strip").count(), 1); assert.equal(await p.textContent(".pl-strip .pl-link"), phone ? "Usage" : "Buy more"); await shot(p, "limit-month-" + tag);
  });
}
run("at 80% a small notice, once for that month", "used", {}, async ({ p, see, chatOpen }) => {
  await chatOpen(); await see("You’ve used 83%"); await shot(p, "notice-web"); await p.click(".pl-x"); await p.waitForFunction(() => !document.querySelector(".pl-strip")); await p.reload(); await p.waitForSelector(".gf-item[data-chat]", { state: "attached" }); await chatOpen(); await p.waitForTimeout(500); assert.equal(await p.locator(".pl-strip").count(), 0);
});
run("buying on the website: the payment page, back, You're in, and the chat works", "none", { at: "/plans" }, async ({ p, see, k, chatOpen, send, posts }) => {
  await see("Get Pro"); await p.click('[data-pl="get:pro"]'); await p.waitForURL("https://checkout.stripe.com/**"); assert.deepEqual(posts.at(-1)[2], { kind: "plan", plan: "pro", every: "month", app: false });
  await p.goto("https://gofarther.test/plans?paid=pro-month"); await see("Checking your payment"); await shot(p, "checking-web"); k.S.pay(k.S.sessions[0].id); await see("You’re in"); await shot(p, "youre-in-web"); assert.equal(new URL(p.url()).search, "");
  await p.click('[data-pl="start"]'); await chatOpen(); await send("Go on"); await p.waitForTimeout(300); assert.ok(posts.some((x) => /message$/.test(x[1]))); assert.equal(await p.locator(".pl-strip").count(), 0);
});
run("buying from the desktop app: the browser opens, and the app shows You're in by itself", "none", { at: "/plans", where: "desktop" }, async ({ p, see, k }) => {
  await see("Get Pro"); await p.click('[data-pl="get:pro"]'); await see("Finish paying in your browser"); await shot(p, "paying-desktop"); assert.match((await p.evaluate(() => window.opened))[0], /^https:\/\/checkout\.stripe\.com\//); assert.match(k.S.sessions[0].asked.success_url, /\/plan-done$/);
  k.S.pay(k.S.sessions[0].id); await see("You’re in"); await shot(p, "youre-in-desktop");
});
run("buying from the card in the desktop app: Pro by the month in the browser, and the app waits for it", "none", { where: "desktop" }, async ({ p, see, k, chatOpen, send }) => {
  await chatOpen(); await send("Make it blue"); await p.click('[data-l="buy"]'); await see("Finish paying in your browser"); assert.equal(await p.locator(".gf-lock").count(), 0); assert.match((await p.evaluate(() => window.opened))[0], /^https:\/\/checkout\.stripe\.com\//);
  k.S.pay(k.S.sessions[0].id); await see("You’re in"); await p.click('[data-pl="start"]'); assert.equal(await p.evaluate(() => window.gfPlanLock.on()), false);
});
run("a scheduled task on this computer pauses, says so, and runs once when it can again", "none", { where: "desktop" }, async ({ p, k }) => {
  await p.waitForFunction(() => window.schedRun); await p.evaluate(() => { window.schedRun({ id: "r1", name: "morning-news", prompt: "x", folder: "/a" }); window.schedRun({ id: "r2", name: "morning-news", prompt: "x", folder: "/a" }); });
  await p.waitForFunction(() => window.schedFailed.length === 2); assert.match((await p.evaluate(() => window.schedFailed))[0].why, /^Paused: This account has no plan yet.*It runs once when it can again\./); assert.equal(await p.locator(".pl-page").count(), 0, "a task on a timer changes no screen");
  const r = await (await k.ask("/checkout", "POST", PRO)).json(); k.S.pay(r.url); await k.ask("?fresh=1"); await p.evaluate(() => window.gfPlan.show("plan")); await p.waitForFunction(() => window.schedRan.length); await p.waitForTimeout(300); assert.deepEqual(await p.evaluate(() => window.schedRan), ["morning-news"]);
});
run("the desktop app left alone: the task that waited runs once there is a plan, though nobody looks at it", "none", { where: "desktop", clock: true }, async ({ p, k }) => {
  await p.waitForFunction(() => window.schedRun); await p.evaluate(() => { window.schedRun({ id: "r1", name: "morning-news", prompt: "x", folder: "/a" }); }); await p.waitForFunction(() => window.schedFailed.length === 1);
  const r = await (await k.ask("/checkout", "POST", PRO)).json(); k.S.pay(r.url); await k.ask("?fresh=1"); assert.deepEqual(await p.evaluate(() => window.schedRan), []); // (on the phone)
  await p.clock.runFor(6 * 60000); await p.waitForFunction(() => window.schedRan.length); assert.deepEqual(await p.evaluate(() => [window.schedRan, window.gfPlan.stopped()]), [["morning-news"], null]);
});
run("a task that was switched off while it waited for the plan stays off", "none", { where: "desktop" }, async ({ p, k }) => {
  await p.waitForFunction(() => window.schedRun); await p.evaluate(() => { window.gofartherDesktop.scheduled.list = async () => [{ name: "news", enabled: true, schedule: { kind: "daily" } }, { name: "stopped", enabled: false, schedule: { kind: "daily" } }, { name: "one-time", enabled: false, completed: true, schedule: { kind: "once" } }]; for (const name of ["stopped", "news", "one-time"]) window.schedRun({ id: "r-" + name, name, prompt: "x", folder: "/a" }); });
  await p.waitForFunction(() => window.schedFailed.length === 3); const r = await (await k.ask("/checkout", "POST", PRO)).json(); k.S.pay(r.url); await k.ask("?fresh=1"); await p.evaluate(() => window.gfPlan.show("plan"));
  await p.waitForFunction(() => window.schedRan.length === 2); await p.waitForTimeout(400); assert.deepEqual((await p.evaluate(() => window.schedRan)).sort(), ["news", "one-time"]);
});
run("a task that waited for the plan is its account's own: another account on the same computer doesn't start it", "none", { where: "desktop" }, async ({ p, k }) => {
  await p.waitForFunction(() => window.schedRun); await p.evaluate(() => { window.gofartherDesktop.scheduled.list = async () => [{ name: "news", enabled: true, schedule: { kind: "daily" } }]; window.schedRun({ id: "r1", name: "news", prompt: "x", folder: "/a" }); }); await p.waitForFunction(() => window.schedFailed.length === 1);
  const r = await (await k.ask("/checkout", "POST", PRO)).json(); k.S.pay(r.url); await k.ask("?fresh=1"); await p.evaluate(async () => { window.meNow = window.Auth.userId; window.Auth.userId = () => "somebody-else"; await window.gfPlan.stoppedNow(); }); await p.waitForTimeout(400); assert.deepEqual(await p.evaluate(() => [window.schedRan, window.gfPlan.stopped()]), [[], null]);
  await p.evaluate(async () => { window.Auth.userId = window.meNow; await window.gfPlan.stoppedNow(); }); await p.waitForFunction(() => window.schedRan.join() === "news");
});
run("a one-time task given a new time while it waited for the plan runs then, not now too", "none", { where: "desktop" }, async ({ p, k }) => {
  await p.waitForFunction(() => window.schedRun);
  await p.evaluate(() => {
    const at = Date.now() + 86400000, held = (via) => [{ status: "failed", via, why: "Paused: no plan. It runs once when it can again." }], once = { kind: "once", at }, S = window.gofartherDesktop.scheduled;
    S.list = async () => [{ name: "moved", enabled: true, schedule: once, nextRunAt: at, history: held("schedule") }, { name: "pressed", enabled: true, schedule: once, nextRunAt: at, history: held("run") }, { name: "daily", enabled: true, schedule: { kind: "daily" }, history: held("schedule") }];
    for (const name of ["moved", "pressed", "daily"]) window.schedRun({ id: "r-" + name, name, prompt: "x", folder: "/a" });
  });
  await p.waitForFunction(() => window.schedFailed.length === 3); const r = await (await k.ask("/checkout", "POST", PRO)).json(); k.S.pay(r.url); await k.ask("?fresh=1"); await p.evaluate(() => window.gfPlan.show("plan"));
  await p.waitForFunction(() => window.schedRan.length >= 2); await p.waitForTimeout(400); assert.deepEqual((await p.evaluate(() => window.schedRan)).sort(), ["daily", "pressed"]);
});
run("more tasks waited for the plan than can run at once: the others get their turn, and none is lost", "none", { where: "desktop", clock: true }, async ({ p, k }) => {
  await p.waitForFunction(() => window.schedRun);
  await p.evaluate(() => {
    const on = window.schedOn = new Set(), names = ["a", "b", "c", "d", "e"], S = window.gofartherDesktop.scheduled; window.schedFull = 0;
    S.list = async () => names.map((name) => ({ name, enabled: true, running: on.has(name), schedule: { kind: "daily" } }));
    S.runNow = async (n) => { if (on.size > 2) { window.schedFull++; return { skipped: "Other scheduled tasks were already running" }; } on.add(n); window.schedRan.push(n); return { ok: true }; };
    for (const name of names) window.schedRun({ id: "r-" + name, name, prompt: "x", folder: "/a" });
  });
  await p.waitForFunction(() => window.schedFailed.length === 5); const r = await (await k.ask("/checkout", "POST", PRO)).json(); k.S.pay(r.url); await k.ask("?fresh=1"); await p.evaluate(() => window.gfPlan.show("plan"));
  const ran = async (n) => { await p.waitForFunction((x) => window.schedRan.length === x, n); return p.evaluate(() => window.schedRan.join("")); };
  assert.equal(await ran(3), "abc"); await p.waitForFunction(() => window.schedFull === 2);
  await p.clock.runFor(3 * 60000); await p.waitForTimeout(300); assert.deepEqual(await p.evaluate(() => [window.schedRan.length, window.schedFull]), [3, 2], "it waits, and its History says so once");
  await p.evaluate(() => window.schedOn.delete("b")); await p.clock.runFor(61000); await ran(4); await p.evaluate(() => window.schedOn.clear()); await p.clock.runFor(61000); assert.equal((await ran(5)).split("").sort().join(""), "abcde");
  await p.clock.runFor(3 * 60000); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => window.schedRan.length), 5);
});
run("Buy more: off until switched on, the person's own limit, a pack", "gone", { at: "/settings/plan" }, async ({ p, see, k }) => {
  await see("Buy more usage"); await p.click('.pl-page [data-pl="buymore"]'); await see("Nothing is ever bought by itself"); assert.equal(await p.locator('[data-pl="pack"]').count(), 0); await p.click('[data-plsw="on"]'); await see("Buy for $10"); await p.selectOption('[data-plsw="cap"]', "5000"); await see("$0 of $50 spent"); await shot(p, "buymore-web");
  await p.click('[data-pl="pack"]'); await p.waitForURL("https://checkout.stripe.com/**"); k.S.pay(k.S.sessions.at(-1).id); await p.goto("https://gofarther.test/plans?paid=pack"); await see("Your pack is added"); await p.click('.pl-page [data-pl="buymore"]'); await see("100% of your extra usage left"); await shot(p, "pack-web");
});
for (const [state, words] of [["past_due", "Your plan keeps running, with less use, until"], ["unpaid", "your plan is paused"], ["ending", "This month"], ["disputed", "looked into with your bank"], ["refunded", "See plans"], ["free", "no limit"], ["none", "This account has no plan"]]) for (const where of ["web", "phone"]) run("Usage, " + state + ": " + where, state, { at: "/settings/plan", where }, async ({ p, see, text }) => { await see(where === "phone" && state === "ending" ? "Keep my plan" : where === "phone" && state === "refunded" ? "has ended" : words, ".pl-page"); if (where === "phone") assert.doesNotMatch(await text(), /\$|See plans|card/i); await shot(p, "usage-" + state + "-" + where); });
run("a smaller plan waits, in the phone app: said with no price, and no button the app can't answer", "active", { at: "/", where: "phone", buy: { plan: "max", every: "month" } }, async ({ p, see, k, posts }) => {
  assert.equal((await k.ask("/change", "POST", PRO)).status, 200); await p.goto("https://gofarther.test/settings/plan"); await see("You go to Pro on", ".pl-page"); assert.equal(await p.locator('[data-pl="stay"]').count(), 0); assert.doesNotMatch(await p.innerText(".pl-page"), /\$/); assert.equal(await p.locator('[data-pl="sure"]').count(), 1, "it can still be cancelled there"); assert.equal(posts.length, 0);
});
run("Contact sales: the form, what is missing, sent", "none", { at: "/plans?for=business" }, async ({ p, see }) => {
  await see("Contact sales"); await p.click('[data-pl="sales"]'); await p.fill("#pl_name", "Ana"); await p.click('[data-pl="send"]'); await see("Say in a few words"); assert.equal(await p.inputValue("#pl_name"), "Ana"); await p.fill("#pl_message", "Forty people, one bill."); await shot(p, "sales-web"); await p.click('[data-pl="send"]'); await see("We’ll answer by email");
});
run("Contact sales on a narrow screen of the website", "none", { at: "/plans" }, async ({ p, see }) => { await p.setViewportSize({ width: 390, height: 844 }); await see("Get Pro"); await shot(p, "plans-narrow-web"); await p.click('[data-pl="side:business"]'); await p.click('[data-pl="sales"]'); await see("What do you need?"); await shot(p, "sales-narrow-web"); });
run("loading, then the server away, then back", "used", {}, async ({ p, see, ctl }) => {
  await p.waitForTimeout(300); let go; ctl.hold = new Promise((ok) => { go = ok; }); await p.goto("https://gofarther.test/settings/plan"); await see("Loading…", ".pl-page"); await shot(p, "loading-web"); ctl.down = true; ctl.hold = null; go(); await see("Try again", ".pl-page"); await shot(p, "error-web"); ctl.down = false; await p.click('[data-pl="again"]'); await see("This month", ".pl-page");
});
run("switched off: nothing in the menu, nothing above the box, and the addresses say it is free", "off", { at: "/settings/plan" }, async ({ p, see, chatOpen, send }) => {
  await see("free for now"); await p.goto("https://gofarther.test/settings/general"); await p.waitForSelector(".cd-set-item"); await p.waitForTimeout(400); assert.ok(!(await p.innerText(".cd-set-nav")).includes("Usage")); await p.click(".cd-set-back"); await chatOpen(); await send("Hello"); await p.waitForTimeout(300); assert.equal(await p.locator(".pl-strip, .pl-page").count(), 0);
});
run("switched on: Usage is in the settings menu", "used", { at: "/settings/general" }, async ({ p, see }) => { await p.waitForFunction(() => window.gfPlan.on()); await p.goto("https://gofarther.test/settings/plan"); await see("This month"); await p.click('[data-set="general"]'); await p.waitForTimeout(200); await p.click('[data-set="plan"]'); await see("This month", ".pl-page"); });

// ── THE PLANS PAGE ITSELF ──
for (const [where, dark] of LOOKS.slice(0, 2)) {
  const tag = where + (dark ? "-dark" : "");
  run("the Plans page: a year, then Business: " + tag, "none", { dark, at: "/plans", height: 1000 }, async ({ p, see, text }) => {
    await see("Get Pro"); await shot(p, "personal-" + tag); await p.click('[data-pl="every:year"]'); let t = await text(); assert.match(t, /\$200 \/ year.*\$1,000 \/ year.*\$2,000 \/ year.*\$5,000 \/ year/); assert.doesNotMatch(t, /\$\d+ \/ month/, "a year's price is the year's"); assert.match(t, /Renews every year until you cancel/); await shot(p, "personal-year-" + tag);
    await p.click('[data-pl="side:business"]'); t = await text(); assert.match(t, /\$1,500 \/ year Standard seat \$250 a year each, the usage of Pro Premium seat \$1,250 a year each, the usage of Max Custom/, "a team can't be made yet: only its prices"); assert.match(t, /Coming soon/); assert.match(t, /A team is up to 100 people/); await shot(p, "business-year-" + tag);
    await p.click('[data-pl="every:month"]'); t = await text(); assert.match(t, /\$150 \/ month Standard seat \$25 each, the usage of Pro Premium seat \$125 each, the usage of Max/); await shot(p, "business-" + tag); assert.ok(await p.isDisabled(".pl-card[data-plan=team] .pl-btn"));
  });
}
run("on a narrow screen of the website: both sides", "none", { at: "/plans?for=business" }, async ({ p, see }) => {
  await p.setViewportSize({ width: 390, height: 844 }); await see("For your company"); assert.equal(new URL(p.url()).search, ""); await shot(p, "business-narrow-web"); await p.click('[data-pl="side:personal"]'); await see("Get Ultra"); await p.click('[data-pl="every:year"]'); await see("$2,000"); await shot(p, "personal-year-narrow-web");
});
run("a team can be made: Create a team opens the team's own page, by the month or the year", "none", { at: "/plans" }, async ({ p, see }) => {
  await see("Get Pro"); await p.evaluate(() => { window.gfTeam = { create: (o) => { window.made = o; }, label: () => "", strip: () => "" }; window.gfPlan.show("plans", "business"); }); await see("For your company"); assert.ok(await p.isDisabled(".pl-card[data-plan=team] .pl-btn"), "not while it isn't open");
});
run("with a plan: which card is yours, going up on Stripe's page, back, it is so", "used", { at: "/plans" }, async ({ p, see, k, posts }) => {
  await see("Your plan", ".pl-card[data-plan=pro]"); await shot(p, "have-pro-web"); await p.click('[data-pl="up:max"]'); await p.waitForURL("https://billing.stripe.com/**"); assert.deepEqual(posts.at(-1)[2], { plan: "max", every: "month", app: false });
  await p.goto("https://gofarther.test/plans?paid=max-month"); await see("Checking your payment"); k.S.confirm(k.S.confirms[0].url); await see("Your Max plan is on"); await shot(p, "went-up-web");
});
run("going down: asked first, waits for the end of what is paid, can be taken back", "active", { at: "/plans", buy: { plan: "max", every: "year" } }, async ({ p, see, k }) => {
  await see("Your plan", ".pl-card[data-plan=max]"); assert.equal(await p.getAttribute('[data-pl="every:year"]', "aria-pressed"), "true", "opens on how they pay"); await p.click('[data-pl="every:month"]'); await see("Pay monthly", ".pl-card[data-plan=max]"); await p.click('[data-pl="down:pro"]'); await see("Go to Pro?"); await see("Nothing is charged now"); await shot(p, "go-down-ask-web");
  await p.click('[data-pl="nomove"]'); await see("Choose your plan"); assert.equal(k.S.schedules.length, 0); await p.click('[data-pl="every:month"]'); await p.click('[data-pl="down:pro"]'); await p.click('[data-pl="move"]'); await see("Then you go to Pro, $20 a month"); await shot(p, "go-down-waits-web"); assert.ok(await p.isDisabled('[data-pl="up:ultra"], [data-pl="down:ultra"]'));
  await p.goto("https://gofarther.test/settings/billing"); await p.click("#bl_plan"); await see("You go to Pro, $20 a month, on"); await see("$1,000 a year"); await shot(p, "usage-next-web"); await p.click('[data-pl="stay"]'); await see("Renews on");
});
