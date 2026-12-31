// SETTINGS > BILLING ON THE PAGE (2026-12-29; public/billing.js, drawn in public/plans.js): the rows open in place, one at a time, by mouse and by
// keys; every state of a plan can be seen and acted on; the card, the backup card and the invoices; the website, a phone's width, dark, the desktop
// app (also one from before the page), and never in the phone app. The real page and routes with a pretend Stripe. No network.
//
//   BILLING_SHOTS=<folder> saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
import { settled } from "./phone-site.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 90000 }, SHOTS = process.env.BILLING_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PUB = new URL("../public/", import.meta.url).pathname, TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@x.test', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
const DESK = (known) => `window.opened = []; window.open = (u) => { window.opened.push(u); return null; }; window.gofartherDesktop = { ${known ? "addresses: ['/settings/plan', '/settings/billing']," : ""} local: { info: async () => ({ computer: 'Studio', computerId: '0123456789abcdef0123456789abcdef', platform: 'darwin', signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: async () => ({ status: 200, body: {} }) } }; localStorage.setItem('gf_runs_on', '{"coder":"cloud"}');`;
let B = null; const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

async function open(state, { where = "web", dark = false, at = "/settings/billing", managed = "off", more = false, known = true, backup = false } = {}) {
  const env = planEnv("on", { STRIPE_MANAGED: managed, APP_ORIGIN: "https://gofarther.test" }), S = fakeStripe(), email = state === "free" || state === "free-pays" ? "owner@x.test" : "ana@x.test", app = where === "app", small = app || where === "small"; let who = "ana@x.test";
  const ask = async (what, m = "GET", body = null, ua = "") => handlePlan(new Request("https://gofarther.test/api/coder/plan" + what, { method: m, ...(m === "POST" ? { body: body || "{}" } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => ({ id: "u1", email: who }), coderAllowed: () => true }, { fetchFn: S.fetch });
  const post = async (what, body = {}) => (await ask(what, "POST", JSON.stringify(body))).json();
  if (!["none", "free"].includes(state)) {
    const c = S.pay((await post("/checkout", { kind: "plan", plan: "pro", every: "month" })).url); await ask("?fresh=1"); await account(env, "u1", "open", { id: "a", est: 1, who: "coder" }); await account(env, "u1", "close", { id: "a", ticks: Math.round(monthOf("pro") * 0.3) });
    if (state === "ending") await post("/cancel"); if (state === "next") await post("/more", { on: false });
    if (state === "past_due" || state === "unpaid") { const s = S.subs[0], i = s.items.data[0], now = Math.floor(Date.now() / 1000); i.current_period_start = now - (state === "unpaid" ? 16 : 2) * 86400; i.current_period_end = i.current_period_start + 30 * 86400; s.status = "past_due"; await ask("?fresh=1"); }
    if (state === "refunded") { c.refunded = true; await ask("?fresh=1"); } if (state === "disputed") { S.fight(c, "needs_response"); await ask("?fresh=1"); } if (state === "ended") { S.subs[0].status = "canceled"; await ask("?fresh=1"); }
  }
  if (backup) S.pay((await post("/backup")).url);
  if (more) { await post("/more", { on: true, cap: 5000 }); S.pay((await post("/checkout", { kind: "pack" })).url); S.charges.at(-1).created += 5; await ask("?fresh=1"); env.PLAN_ACCOUNT.all.get("u1").it.s.packs[0].left *= 0.6; }
  who = email;
  const ua = "Mozilla/5.0 " + (app ? "(iPhone) GoFartherApp/1.0" : "(Macintosh)"), posts = [], errors = [];
  const ctx = await (await browser()).newContext({ viewport: small ? { width: 390, height: 844 } : { width: 1180, height: 760 }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: small, isMobile: app, userAgent: ua, locale: "en-US" });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark")); if (where === "desktop") await ctx.addInitScript(DESK(known));
  await ctx.route("https://gofarther.test/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method(), p = u.pathname.replace(/^\/api\/coder/, ""), j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      if (m !== "GET") posts.push([p, JSON.parse(q.postData() || "null")]);
      if (p === "/plan" || p.startsWith("/plan/")) { const r = await ask(p.slice(5) + u.search, m, q.postData(), ua); return j(await r.json(), r.status); }
      return j({ "/projects": { ok: true, projects: [], cloud: true }, "/github": { ok: true, connected: true, login: "ana" }, "/github/repos": { ok: true, repos: [] }, "/settings": { prefs: {} }, "/connectors": { connectors: [] } }[p] || { ok: true });
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^https:\/\/(checkout|billing)\.stripe\.com\//, (route) => route.fulfill({ contentType: "text/html", body: "STRIPE'S PAGE" }));
  await ctx.route(/^(?!https:\/\/(gofarther\.test|checkout\.stripe\.com|billing\.stripe\.com)|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e))); await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  const text = async () => (await p.innerText(".pl-page")).replace(/\s+/g, " "), see = (t) => p.waitForFunction((w) => { const x = document.querySelector(".pl-page"); return x && x.innerText.replace(/\s+/g, " ").includes(w); }, t, { timeout: 15000 }).catch(async () => { throw new Error("never saw: " + t + "\n" + (await p.innerText("body")).slice(-1200)); });
  const rows = () => p.$$eval(".bl-h", (l) => l.map((b) => b.querySelector(".bl-n").textContent + ": " + b.querySelector(".bl-v").textContent + (b.getAttribute("aria-expanded") === "true" ? " OPEN" : "")));
  const row = async (k) => { await p.click("#bl_" + k); await p.waitForSelector("#blp_" + k); }, inside = async () => (await p.innerText(".bl-in")).replace(/\s+/g, " ");
  return { ctx, p, S, env, posts, errors, text, see, rows, row, inside, ask, post };
}
const run = (name, state, o, f) => test(name, skip, async () => { const x = await open(state, o); try { await f(x); await settled(x.p); assert.deepEqual(await x.p.evaluate(() => [...document.querySelectorAll(".pl-page *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > document.documentElement.clientWidth + 1); }).map((e) => e.className)), [], "nothing is wider than the screen"); assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); } });
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, n + ".png") }); } };

for (const [where, dark] of [["web", false], ["web", true], ["small", false], ["small", true]]) { const tag = where + (dark ? "-dark" : ""); run("the five rows, each opened in place, one at a time: " + tag, "active", { where, dark, more: true, backup: true }, async ({ p, see, rows, row, inside }) => {
  await see("Last: $"); await see("•••• 4242"); assert.deepEqual(await rows(), ["Plan: Pro, $20 a month", "Payment method: Visa •••• 4242", "Extra usage: 60% left", "Invoices: Last: $10.00", "Cancel plan: "]); assert.equal(await p.locator(".bl-in").count(), 0); await shot(p, "closed-" + tag);
  await row("plan"); assert.match(await inside(), /^Pro, \$20 a month Renews on .* Manage plan$/); await shot(p, "plan-" + tag);
  await row("card"); assert.equal(await p.locator(".bl-in").count(), 1); assert.match(await inside(), /Visa ending in •*\s?4242|Visa •••• ending in 4242/); assert.match(await inside(), /Expires 04\/2030 Update Backup card Mastercard .*5454\. Expires 04\/2030 Used only if your main card is declined\. Remove$/); await shot(p, "card-" + tag);
  await row("extra"); assert.match(await inside(), /60% of your extra usage left .*Buy for \$10 .*Nothing is ever bought by itself\. Most to spend a month \$10 of \$50 spent/); assert.equal(await p.locator('.bl-in input[type="checkbox"]:not(.cd-switch)').count(), 0, "a sliding switch"); assert.equal(await p.locator(".bl-in .cd-switch[role=switch]").count(), 1); await shot(p, "extra-" + tag);
  await row("bills"); assert.equal(await p.locator(".bl-i").count(), 2); assert.match(await p.getAttribute(".bl-i a", "href"), /^https:\/\/pay\.stripe\.com\//); assert.equal(await p.getAttribute(".bl-i a", "rel"), "noopener"); await shot(p, "bills-" + tag);
  await row("cancel"); assert.match(await inside(), /then stops\. You won’t be charged again\. Your chats, files and settings stay\. Keep plan Cancel plan$/); await shot(p, "cancel-" + tag);
  await p.click("#bl_cancel"); assert.equal(await p.locator(".bl-in").count(), 0, "the same press closes it");
  const c = await p.evaluate(() => { document.querySelector("#bl_plan").click(); const f = (s) => getComputedStyle(document.querySelector(s)).backgroundColor; return [f(".bl-box"), f(".bl-in")]; }); assert.deepEqual(c, dark ? ["rgb(42, 42, 42)", "rgb(31, 31, 31)"] : ["rgb(245, 245, 245)", "rgb(255, 255, 255)"]);
}); }
run("with the keys alone: Tab, Enter, Space, and the place is kept", "active", {}, async ({ p, see, rows }) => {
  await see("•••• 4242"); await p.focus("#bl_plan"); await p.keyboard.press("Enter"); assert.match((await rows())[0], /OPEN$/); assert.equal(await p.evaluate(() => document.activeElement.id), "bl_plan"); assert.equal(await p.getAttribute("#bl_plan", "aria-controls"), "blp_plan"); assert.equal(await p.getAttribute("#blp_plan", "aria-labelledby"), "bl_plan");
  await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.dataset.pl), "plans"); await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.id), "bl_card"); await p.keyboard.press("Space"); assert.deepEqual((await rows()).map((x) => /OPEN$/.test(x)), [false, true, false, false, false]); await p.keyboard.press("Space"); assert.equal(await p.locator(".bl-in").count(), 0);
});
const ALL = "Plan,Payment method,Extra usage,Invoices,Cancel plan";
for (const [state, value, seen, names, button] of [
  ["ending", /^Pro, until /, "", "Plan,Payment method,Extra usage,Invoices", "Keep my plan"], ["past_due", /^Payment needed$/, "Your last payment didn’t go through. Your plan keeps running, with less use, until", ALL, ""], ["unpaid", /^Paused$/, "so your plan is paused", "Plan,Payment method,Invoices,Cancel plan", ""],
  ["disputed", /^Paused$/, "looked into with your bank", "Plan,Payment method,Invoices,Cancel plan", ""], ["refunded", /^Ended$/, "", "Plan,Payment method,Invoices", "See plans"], ["ended", /^Ended$/, "", "Plan,Payment method,Invoices", "See plans"], ["none", /^No plan$/, "", "Plan", "See plans"], ["free", /^Free$/, "", "Plan", ""], ["free-pays", /^Free$/, "You still pay for Pro. It renews until you cancel it.", "Plan,Payment method,Invoices,Cancel plan", ""],
]) for (const where of ["web", "small"]) run("each state is shown, and a payment problem with no row open: " + state + ", " + where, state, { where, dark: where === "small" }, async ({ p, see, rows }) => {
  await p.waitForSelector(".bl-h"); await p.waitForTimeout(250); const l = await rows(); assert.equal(l.map((x) => x.split(":")[0]).join(), names); assert.match(l[0].slice(6).replace(/ OPEN$/, ""), value);
  if (seen) { assert.ok(!l.some((x) => /OPEN/.test(x)) || state.startsWith("free") || state === "unpaid" || state === "disputed"); assert.ok((await p.innerText(".bl-alarm")).includes(seen)); } else assert.equal(await p.locator(".bl-alarm").count(), 0);
  if (state === "past_due" || state === "unpaid") await p.waitForSelector('.bl-alarm [data-pl="card"]');
  if (!(await p.locator("#blp_plan").count())) await p.click("#bl_plan"); if (button) await see(button); await shot(p, state + "-" + where);
});
run("cancel, then keep it: the words are in the Plan row", "active", {}, async ({ p, row, see, S, rows }) => {
  await p.waitForSelector("#bl_cancel"); await row("cancel"); await p.click('.bl-in [data-pl="keep"]'); assert.equal(await p.locator(".bl-in").count(), 0); assert.equal(S.subs[0].cancel_at_period_end, false); await row("cancel"); await p.click('.bl-in [data-pl="cancel"]'); await see("Cancelled. It runs until"); assert.equal(S.subs[0].cancel_at_period_end, true); assert.match((await rows())[0], /^Plan: Pro, until .* OPEN$/);
  await p.click('[data-pl="resume"]'); await see("Renews on"); assert.equal(S.subs[0].cancel_at_period_end, false);
});
run("the card is changed on Stripe's page, and the row it was pressed in is open with the new one after", "active", {}, async ({ p, row, see, S, rows }) => {
  await see("•••• 4242"); await row("card"); await p.click('.bl-in [data-pl="card"]'); await p.waitForURL("https://billing.stripe.com/**"); S.newCard(S.confirms.at(-1).url); await p.goto(S.confirms.at(-1).asked.flow_data.after_completion.redirect.return_url); await see("0005"); assert.equal(new URL(p.url()).search, ""); assert.match((await rows())[1], /American Express •••• 0005 OPEN/); assert.equal(S.subs[0].default_payment_method, S.customers[S.subs[0].customer].theirs);
});
run("a backup card: added on Stripe's page, shown, removed", "active", { where: "small" }, async ({ p, row, see, S, inside }) => {
  await see("•••• 4242"); await row("card"); await p.click('[data-pl="backup"]'); await p.waitForURL("https://checkout.stripe.com/**"); const s = S.sessions.at(-1); assert.equal(s.mode, "setup"); S.pay(s.id); await p.goto(s.asked.success_url); await see("5454"); await p.click('[data-pl="unbackup"]'); await p.waitForSelector('[data-pl="backup"]'); assert.doesNotMatch(await inside(), /5454/); assert.match(await inside(), /4242/);
});
run("a renewal the backup card paid for is said; sold by Stripe, there is no backup card", "active", { backup: true }, async ({ p, row, see, S, env, inside, rows }) => {
  S.subs[0].status = "past_due"; Object.assign(S.invoices[0], { status: "open", billing_reason: "subscription_cycle", amount_remaining: 2000 }); await handlePlan(await S.news(S.invoices[0]), env, null, {}, { fetchFn: S.fetch }); await p.reload(); await see("•••• 4242"); assert.match((await rows())[0], /Pro, \$20/); await row("card"); await see("so your backup card was used."); await shot(p, "backup-used");
  env.STRIPE_MANAGED = ""; await p.reload(); await see("•••• 4242"); await row("card"); assert.doesNotMatch(await inside(), /backup/i); assert.equal(await p.locator('[data-pl="backup"], [data-pl="unbackup"]').count(), 0);
});
run("many invoices: a few, then more; one not paid says so", "active", {}, async ({ p, row, see, S }) => {
  for (let i = 1; i < 9; i++) S.invoices.push({ ...S.invoices[0], id: "in_x" + i, status: i === 1 ? "open" : "paid", status_transitions: { finalized_at: S.invoices[0].created - i * 2592000 } }); await p.reload(); await see("Last: $20.00"); await row("bills"); assert.equal(await p.locator(".bl-i").count(), 4); assert.match(await p.locator(".bl-i").nth(1).innerText(), /Not paid/); await p.click('[data-pl="bills-more"]'); assert.equal(await p.locator(".bl-i").count(), 9); assert.equal(await p.locator('[data-pl="bills-more"]').count(), 0); await p.click('[data-pl="portal"]'); await p.waitForURL("https://billing.stripe.com/**");
});
run("Stripe not answering: a calm line in that row, the rest works, and Try again", "active", {}, async ({ p, row, see, S, rows }) => {
  S.no = /^\/invoices|payment_methods/; await p.reload(); await p.waitForSelector("#bl_bills"); await row("bills"); await see("Your invoices couldn’t be loaded just now."); await row("card"); await see("Your card couldn’t be loaded just now."); await shot(p, "stripe-down"); assert.equal((await rows())[0], "Plan: Pro, $20 a month"); S.no = null; await p.click('[data-pl="billing-again"]'); await see("•••• 4242");
});
run("what goes wrong is said in the row it was pressed in", "active", {}, async ({ p, row, see, S }) => { await see("•••• 4242"); await row("card"); S.no = /billing_portal/; await p.click('.bl-in [data-pl="card"]'); await see("could not be reached"); assert.equal(await p.locator(".bl-in .pl-err").count(), 1); });
run("Usage: the month and Buy more usage, which opens Extra usage; packs are off until switched on", "active", { at: "/settings/plan" }, async ({ p, see, text, rows }) => {
  await see("This month"); const t = await text(); assert.match(t, /^This month 30% Resets on .* Mates 0% Coder 30% Buy more usage$/); assert.deepEqual(await p.$$eval(".cd-set-item span:last-child", (l) => l.map((x) => x.textContent).slice(0, 4)), ["Billing", "Usage", "General", "Help"]); await shot(p, "usage");
  await p.click('[data-pl="buymore"]'); await see("Nothing is ever bought by itself"); assert.equal(new URL(p.url()).pathname, "/settings/billing"); assert.equal((await rows())[2], "Extra usage: Off OPEN"); assert.equal(await p.locator('[data-pl="pack"]').count(), 0); await p.click('[data-plsw="on"]'); await see("Buy for $10"); await p.click('[data-pl="pack"]'); await p.waitForURL("https://checkout.stripe.com/**"); await p.goBack(); await p.goto("https://gofarther.test/settings/billing?open=extra"); await see("Buy for $10"); assert.equal(new URL(p.url()).search, "");
});
run("the list on a phone's width has both", "active", { where: "small", at: "/settings" }, async ({ p }) => { await p.waitForSelector('.ac-row[data-ac="billing"]'); assert.deepEqual((await p.$$eval(".ac-row .ac-n", (l) => l.map((x) => x.textContent))).slice(0, 3), ["Billing", "Usage", "General"]); await p.click('[data-ac="billing"]'); await p.waitForSelector("#bl_plan"); });
run("the phone app: no Billing, no price, and the plan can still be cancelled and kept", "active", { where: "app", at: "/settings/billing" }, async ({ p, see, text, S }) => {
  await see("This month"); assert.equal(new URL(p.url()).pathname, "/settings/plan"); assert.doesNotMatch(await text(), /\$|Billing|Buy|card|invoice/i); await p.click('[data-pl="sure"]'); await p.click('[data-pl="cancel"]'); await see("won’t renew"); assert.equal(S.subs[0].cancel_at_period_end, true); await p.click('[data-pl="resume"]'); await see("Renews on"); await p.goto("https://gofarther.test/settings"); await p.waitForSelector('.ac-row[data-ac="plan"]'); assert.equal(await p.locator('[data-ac="billing"]').count(), 0);
});
for (const known of [true, false]) run("the desktop app" + (known ? "" : " from before this page, which answers nothing at its address") + ": opens, reloads and goes back", "active", { where: "desktop", known, at: "/settings/plan" }, async ({ p, see, S, row }) => {
  await see("This month"); await p.click('[data-set="billing"]'); await see("•••• 4242"); const u = new URL(p.url()); assert.equal(u.pathname + u.search, known ? "/settings/billing" : "/settings/plan?tab=billing"); await p.reload(); await see("•••• 4242"); await row("card"); await p.click('.bl-in [data-pl="card"]'); await p.waitForFunction(() => window.opened.length); assert.equal(S.confirms.at(-1).asked.return_url, "https://gofarther.test/plan-done?back=1"); S.newCard(S.confirms.at(-1).url); await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await see("0005");
  await p.click('[data-set="plan"]'); await see("This month"); assert.equal(new URL(p.url()).search, ""); await p.goBack(); await see("0005"); await p.click('[data-set="general"]'); await p.waitForSelector('.ac-row[data-ac="notifications"]'); assert.equal(new URL(p.url()).search, "");
});
// A NEW CARD AFTER A DECLINED RENEWAL (2026-12-31): paid at once, and the page says how it went.
for (const [end, words] of [["paid", /Paid\. The payment that was declined went through with this card\./], ["no", /This card was declined too\. Try another card\./], ["ask", /Your bank wants to check that it’s you before it pays\. Check and pay/]]) run("back with another card after a declined renewal: " + end, "past_due", { where: end === "ask" ? "small" : "web" }, async ({ p, S, see, row, rows, inside, text }) => {
  const s = S.subs[0], now = Math.floor(Date.now() / 1000), i = S.invoices[0]; S.invoices.unshift({ ...structuredClone(i), id: "in_due", status: "open", amount_remaining: 2000, billing_reason: "subscription_cycle", created: now, status_transitions: { finalized_at: now } }); s.latest_invoice = "in_due"; s.status = "past_due";
  await see("Your last payment didn’t go through."); await p.click('.bl-alarm [data-pl="card"]'); await p.waitForURL("https://billing.stripe.com/**"); const c = S.newCard(S.confirms.at(-1).url, "visa", "1111"); c.created += 60; if (end === "no") S.bad.add(c.id); if (end === "ask") S.asks = c.id;
  await p.goto("https://gofarther.test/settings/billing?card=1"); await see("1111"); await p.waitForFunction(() => /Paid\. The|declined too|Your bank/.test(document.querySelector(".pl-page").innerText)); assert.match(await inside(), words); await shot(p, "newcard-" + end);
  if (end === "paid") { await p.waitForFunction(() => !document.querySelector(".bl-alarm")); assert.match((await rows())[0], /Plan: Pro, \$20 a month/); assert.equal(S.charges.at(-1).pm, c.id); }
  else { assert.match(await text(), /Your last payment didn’t go through/); if (end === "ask") assert.match(await p.getAttribute(".bl-in .pl-err a", "href"), /^https:\/\/invoice\.stripe\.com\//); await row("bills"); assert.equal(await p.innerText(".bl-i a"), "Pay"); }
});
