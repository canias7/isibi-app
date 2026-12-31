// The real page with the real plan routes and the pretend Stripe, in any state and any place, for the tests of what a person sees of the money
// (money-seen-1231.test.mjs). `world(state)`: "active", "ending", "past_due" ... with "+used" (83%), "+gone" (100%), "+packs", "+late" (used since the
// renewal), "+free" (on the free list as well). `page(world, { where: "web" | "small" | "app" | "desktop" })`. No network.
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { gate } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { planEnv } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";
export let chromium = null; for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname, TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@x.test', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
const DESK = `window.opened = []; window.open = (u) => { window.opened.push(u); return null; }; window.gofartherDesktop = { addresses: ['/settings/plan', '/settings/billing'], local: { info: async () => ({ computer: 'Studio', computerId: '0123456789abcdef0123456789abcdef', platform: 'darwin', signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: async () => ({ status: 200, body: {} }) } }; localStorage.setItem('gf_runs_on', '{"coder":"cloud"}');`;
let B = null; export const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] })); export const end = async () => { if (B) await B.close(); };
export async function world(state, { managed = "off", plan = "pro", every = "month", form = false } = {}) {
  const env = planEnv("on", { STRIPE_MANAGED: managed, APP_ORIGIN: "https://gofarther.test", ...(form ? { STRIPE_PUBLISHABLE_KEY: "pk_test_fake" } : {}) }), S = fakeStripe(); let email = "ana@x.test";
  const ask = async (what, m = "GET", body = null, ua = "") => handlePlan(new Request("https://gofarther.test/api/coder/plan" + what, { method: m, ...(m === "POST" ? { body: body || "{}" } : {}), headers: { "user-agent": ua } }), env, null, { authUser: async () => ({ id: "u1", email }), coderAllowed: () => true }, { fetchFn: S.fetch });
  const post = async (what, body = {}) => (await ask(what, "POST", JSON.stringify(body))).json();
  const use = async (n, who = "coder") => { const id = "x" + Math.random(); await account(env, "u1", "open", { id, est: 1, who }); await account(env, "u1", "close", { id, ticks: Math.round(monthOf(plan) * n) }); };
  const parts = state.split("+"), st = parts[0], has = (x) => parts.includes(x);
  if (!["none", "free"].includes(st)) {
    const c = S.pay((await post("/checkout", { kind: "plan", plan, every })).url); await ask("?fresh=1");
    if (has("packs")) { await post("/more", { on: true, cap: 5000 }); S.pay((await post("/checkout", { kind: "pack" })).url); S.charges.at(-1).created += 5; await ask("?fresh=1"); }
    if (!has("late")) { await use(has("gone") ? 0.8 : has("used") ? 0.6 : 0.2); await use(has("gone") ? (has("packs") ? 0.4 : 0.25) : has("used") ? 0.23 : 0.1, "mate"); }
    if (st === "ending") await post("/cancel");
    if (st === "next") await post("/change", { plan: has("down") ? "pro" : plan, every: "month" });
    if (st === "past_due" || st === "unpaid") { const s = S.subs[0], i = s.items.data[0], now = Math.floor(Date.now() / 1000); i.current_period_start = now - (st === "unpaid" ? 16 : 2) * 86400; i.current_period_end = i.current_period_start + 30 * 86400; s.status = "past_due"; const inv = S.invoices[0]; S.invoices.unshift({ ...structuredClone(inv), id: "in_due", status: "open", amount_remaining: 2000, billing_reason: "subscription_cycle", created: i.current_period_start, status_transitions: { finalized_at: i.current_period_start } }); s.latest_invoice = "in_due"; await ask("?fresh=1"); if (has("late")) await use(has("gone") ? 0.5 : 0.31); }
    if (st === "refunded") { c.refunded = true; c.amount_refunded = c.amount; await ask("?fresh=1"); } if (st === "disputed") { S.fight(c, "needs_response"); await ask("?fresh=1"); } if (st === "ended") { S.subs[0].status = "canceled"; await ask("?fresh=1"); }
  }
  if (st === "free" || has("free")) email = "owner@x.test";
  return { env, S, ask, post, use, email: () => email, setEmail: (e) => { email = e; } };
}
export async function page(k, { where = "web", dark = false, at = "/", width = 0, height = 0, scale = 1, tz = "America/New_York", ctx: old = null, before = null, reduced = false, zoom = 0, touch = false } = {}) {
  const app = where === "app", small = app || where === "small", posts = [], errors = [], ctl = { down: false, delay: 0, hold: null };
  const ua = "Mozilla/5.0 " + (app ? "(iPhone) GoFartherApp/1.0" : small ? "(iPhone) Mobile" : "(Macintosh)");
  const chat = { id: "shop-aaaa1", name: "ana/shop", repo: "ana/shop", title: "Add a gift card page", base: "main", branch: "coder/shop-aaaa1", turn: 1, at: Date.now(), status: "idle", mode: "default" };
  const ctx = old || await (await browser()).newContext({ viewport: { width: width || (small ? 390 : 1280), height: height || (small ? 844 : 800) }, deviceScaleFactor: scale, serviceWorkers: "block", hasTouch: small || touch, isMobile: small, userAgent: ua, locale: "en-US", timezoneId: tz, reducedMotion: reduced ? "reduce" : "no-preference" });
  if (!old) {
    if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark")); if (where === "desktop") await ctx.addInitScript(DESK);
    if (before) await before(ctx);
    await ctx.route("https://gofarther.test/**", async (route) => {
      const q = route.request(), u = new URL(q.url()), m = q.method(), p = u.pathname.replace(/^\/api\/coder/, ""), j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (m !== "GET") posts.push([p, JSON.parse(q.postData() || "null")]);
        if (p === "/plan" || p.startsWith("/plan/")) { if (ctl.delay) await new Promise((r) => setTimeout(r, ctl.delay)); if (ctl.hold) await ctl.hold; if (ctl.down) return route.abort(); const r = await k.ask(p.slice(5) + u.search, m, q.postData(), ua); return j(await r.json(), r.status); }
        if (/\/message$/.test(p)) { const no = await gate(k.env, "u1", k.email()); return no ? j(await no.json(), no.status) : j({ ok: true, project: { ...chat, status: "running" }, events: [] }); }
        if (p === "/projects" && m === "GET") return j({ ok: true, projects: [chat], cloud: true });
        if (/^\/projects/.test(p)) return j({ ok: true, project: chat, events: [{ at: 1, type: "user", text: "Add a gift card page" }, { at: 2, type: "done", text: "The gift card page is in. It has an amount, a message and a send button." }], messages: [], queue: [], running: false, next: 2, rules: { allow: [] } });
        return j({ "/github": { ok: true, connected: true, login: "ana" }, "/github/repos": { ok: true, repos: [{ repo: "ana/shop" }] }, "/settings": { prefs: {} }, "/connectors": { connectors: [] } }[p] || { ok: true });
      }
      const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await ctx.route(/^https:\/\/(checkout|billing|invoice|pay)\.stripe\.com\//, (route) => route.fulfill({ contentType: "text/html", body: "STRIPE'S PAGE" }));
    await ctx.route(/^(?!https:\/\/(gofarther\.test|(checkout|billing|invoice|pay|js|api)\.stripe\.com)|data:|blob:).*/, (route) => route.abort());
  }
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" }); await p.waitForSelector(".gf-item[data-chat]", { state: "attached" });
  const text = async (q = ".pl-page") => ((await p.locator(q).count()) ? (await p.locator(q).first().innerText()).replace(/\s+/g, " ").trim() : "(none)");
  const chatOpen = async () => { await p.evaluate(() => document.querySelector('.gf-item[data-chat]').click()); await p.waitForSelector("#cdIn"); await p.waitForTimeout(400); };
  const send = async (t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); await p.waitForTimeout(500); };
  const wide = () => p.evaluate(() => { const W = document.documentElement.clientWidth, out = [...document.querySelectorAll(".pl-page *, .pl-strip *, .pay-page *, .ac-page *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== "hidden" && !e.closest(".gf-sr") && (r.left < -1 || r.right > W + 1); }).map((e) => e.className + ":" + e.textContent.slice(0, 30)); if (document.documentElement.scrollWidth > W + 1) out.push("page scrolls " + document.documentElement.scrollWidth + " > " + W); return out; });
  return { ctx, p, posts, errors, ctl, text, chatOpen, send, wide };
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
