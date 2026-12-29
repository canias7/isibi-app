// The page with a stand-in server (2026-12-22): at a phone's width, or as the desktop app's page with a stand-in computer.
// Used by phone-page-1222.test.mjs and notify-page-1222.test.mjs. Nothing here reaches a real server.
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { SHOWN_TOOL_ROWS as TOOL_ROWS, SHOWN_TOOL_GROUPS as TOOL_CHOICE_GROUPS } from "../container/coder-toolchoices.mjs";

export let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
export const skip = { skip: !chromium && "playwright not installed" };
// (PAGE_PUBLIC: another copy of coder/public, to see a test fail on the page as it was.)
const PUB = process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname;
export const ORIGIN = "https://gofarther.test";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH_IN = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana.long-address.for-testing@example-company.dev', name: () => 'Ana Silva', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => { window.__out = 1; return true; }, verifyCode: async () => ({}) };";
const AUTH_OUT = "window.Auth = { isSignedIn: () => false, accessToken: async () => '', proof: () => '', email: () => '', end: () => {}, justEnded: () => false, refresh: async () => '', signOut: async () => true, sendCode: async () => ({ type: 'email' }), cleanEmail: (e) => String(e || '').trim().toLowerCase(), verifyCode: async () => ({}), oauthStart: async () => '/', oauthClaim: async () => ({}) };";
export const PHONE_UA = "Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 GoFartherApp/0.1.0";

const now = Date.now();
export const LONG = "src/components/checkout/summary/really/deeply/nested/folder/CartTotalWithDiscountsAndTaxes.test.tsx";
const project = { id: "c1", title: "Fix the cart total when a discount code and a gift card are used together", repo: "ana/shop", branch: "coder/c1-fix-the-cart-total", base: "main", status: "idle", mode: "default", turn: 2, at: now };
const events = [
  { type: "user", text: "Fix the cart total. The error is in " + LONG + " and says TypeError: cannot read properties of undefined", at: now - 9000 },
  { type: "bash", id: "s1", tool: "bash", command: "npm test -- --runInBand " + LONG, at: now - 8000 },
  { type: "result", id: "s1", code: 1, output: "FAIL " + LONG + "\n" + "x".repeat(300), at: now - 7900 },
  { type: "text", text: "## What I found\n\nThe total is wrong when **both** are used.\n\n| File | Before | After | Notes |\n|---|---|---|---|\n| `" + LONG + "` | 12.00 | 10.00 | rounding happens twice |\n| b.ts | 3 | 4 | ok |\n\n```js\nexport const total = (items, discount, giftCard) => Math.max(0, items.reduce((sum, x) => sum + x.price * x.count, 0) - discount - giftCard);\n```\n\n- one\n- two https://example.com/" + "a".repeat(120), at: now - 6000 },
  { type: "done", text: "Fixed. All tests pass.", at: now - 5000 },
];
const PAGES = [{ id: "pcanias00001", title: "Quarterly dashboard with a rather long name", type: "dashboard", version: 2, at: now, updated: now, link: ORIGIN + "/page/" + "a".repeat(22) }, { id: "pcanias00002", title: "Launch deck", type: "slides", version: 1, at: now, updated: now, link: ORIGIN + "/page/" + "b".repeat(22), shared: true, comments: 3 }];

export function answers(over = {}) {
  return {
    "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [{ full_name: "ana/shop", private: true }] },
    "GET /api/coder/projects": { projects: [project, ...Array.from({ length: 30 }, (_, i) => ({ id: "x" + i, title: "Older chat number " + i + " about something", repo: "ana/shop", at: now - i * 7e6 }))] },
    "GET /api/coder/projects/c1": { project, events, messages: [], queue: [] },
    "GET /api/coder/projects/c1/state": { running: false, events: [], next: events.length, project: { ...project, now } },
    "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [{ id: "k1", name: "Linear", url: "https://mcp.linear.app/sse", status: "connected", tools: [{ name: "list_issues", title: "List issues" }] }] },
    "GET /api/coder/push": { ok: true, key: "B".repeat(87), decides: true, actions: true, devices: 0 },
    "GET /api/coder/memory": { personal: "", personalRules: {}, memoryFiles: {} },
    "GET /api/coder/tool-choices": { ok: true, rows: TOOL_ROWS, groups: TOOL_CHOICE_GROUPS, choices: {} },
    "GET /api/coder/permissions": { rules: { allow: ["Bash(npm test *)"], ask: [], deny: ["Read(./.env)"], dirs: [] }, notices: {} },
    "GET /api/coder/schedules": { ok: true, tasks: [], chats: [], max: 10 },
    "GET /api/coder/pages": { ok: true, pages: PAGES, shared: [], types: [{ id: "slides", name: "Slides", description: "A deck" }] },
    ...over,
  };
}

/** The screens stand still (2026-12-29; phone-motion.js): none moves, and none began to in the last few frames. A press starts its move a frame later, so
 *  "nothing moves" once, right after it, is also true before it began. What a move left behind is the test's own to check. */
export const settled = (page, timeout = 10000) => page.evaluate((most) => new Promise((done, no) => {
  const began = performance.now(); let n = 0, from = began;
  const look = () => {
    const now = performance.now(); if (document.querySelector(".phm-run")) { n = 0; from = now; } else if (++n >= 5 && now - from >= 100) return done();
    if (now - began > most) return no(new Error("the screens were still moving after " + most + " ms")); requestAnimationFrame(look);
  };
  look();
}), timeout);

/** Opens the page. `api(key, body)`: an answer of the test's own ([status, body] or a body), before the stand-ins above. */
export async function site(browser, { width = 390, height = 844, dark = false, ua = "", touch = true, start = "/", signedOut = false, init = "", api = null, ready = true, reduced = false, scale = 1, list = false, who = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: "block", deviceScaleFactor: scale, ...(ua ? { userAgent: ua } : {}), ...(reduced ? { reducedMotion: "reduce" } : {}) });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) { /* none */ } });
  if (init) await ctx.addInitScript(init);
  const errors = [], posts = [], std = answers();
  await ctx.route(ORIGIN + "/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), key = m + " " + u.pathname;
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: signedOut ? AUTH_OUT : AUTH_IN + (who ? "window.Auth.userId = () => " + JSON.stringify(who) + ";" : "") });
    if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><h1>A page</h1>" });
    if (u.pathname.startsWith("/api/")) {
      let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch { body = {}; }
      if (m !== "GET") posts.push([key, body]);
      let a = api ? await api(key, body, u) : undefined;
      if (a === undefined) a = std[key] || {};
      if (a === "offline") return route.abort();
      if (a && a.bytes !== undefined) return route.fulfill({ status: 200, contentType: "application/octet-stream", body: a.bytes });
      const [status, data] = Array.isArray(a) ? a : [200, a];
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname === "/docs" ? "docs.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!/Service worker is disabled/.test(String(e))) errors.push(String(e)); });
  await page.goto(ORIGIN + start, { waitUntil: "domcontentloaded" });
  if (ready && !signedOut && start !== "/docs") await page.waitForSelector("#cdSideNew:not([disabled])", { state: "attached", timeout: 20000 });
  // (New chat works before the list of chats has come: the list is waited for, or a slow machine opened no chat at all. 2026-12-26.)
  if (ready && !signedOut && !list && start === "/") await page.waitForFunction(() => document.querySelector("#gfRecents .gf-item[data-chat]") || (document.querySelector("#gfRecents .gf-none") && !document.querySelector("#gfRecents .gf-loading")) || !document.documentElement.classList.contains("ph"), null, { timeout: 5000 }).catch(() => {});
  // (A phone opens on New chat, 2026-12-25: its newest chat is opened from the menu, as a person does; `list: true`: left as it opens.)
  if (ready && !signedOut && !list && start === "/" && (await page.evaluate(() => !!(window.gfPhoneUI && window.gfPhoneUI.on()) && !!document.querySelector("#gfRecents .gf-item[data-chat]")))) {
    await page.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); document.querySelector("#gfRecents .gf-item[data-chat]").click(); });
    await page.waitForFunction(() => !window.gfPhoneUI.listOpen()); await settled(page);
  }
  return { page, ctx, errors, posts };
}

/** What doesn't fit: things that stick out of the screen's sides (not inside a box that scrolls sideways), and typing boxes a phone zooms into. Measured once the screens stand still. */
export const misfits = async (page) => { await settled(page); return misfitsNow(page); };
const misfitsNow = (page) => page.evaluate(() => {
  const W = document.documentElement.clientWidth, out = [], small = [];
  const inScroller = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === "auto" || o === "scroll" || o === "hidden" || o === "clip") && p.getBoundingClientRect().right <= W + 1) return true; } return false; };
  const side = document.getElementById("gfSideWrap"), open = document.body.classList.contains("gf-side-open");
  for (const n of document.body.querySelectorAll("*")) {
    if (n.closest("svg") && n.tagName.toLowerCase() !== "svg") continue;
    if (side && side.contains(n) && !open) continue;
    if (!n.checkVisibility || !n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = n.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0) continue;
    if ((r.right > W + 1 || r.left < -1) && !inScroller(n)) out.push((n.id ? "#" + n.id : n.tagName.toLowerCase() + "." + String(n.className && n.className.baseVal === undefined ? n.className : "").split(" ").join(".")) + " " + Math.round(r.left) + ".." + Math.round(r.right));
    if (/^(TEXTAREA|INPUT|SELECT)$/.test(n.tagName) && !/^(checkbox|radio|range|color|file|hidden|button|submit)$/.test(n.type) && parseFloat(getComputedStyle(n).fontSize) < 16) small.push((n.id ? "#" + n.id : n.tagName + "." + n.className) + " " + getComputedStyle(n).fontSize);
  }
  return { wide: document.documentElement.scrollWidth > W ? document.documentElement.scrollWidth : 0, out: out.slice(0, 12), small: [...new Set(small)] };
});
