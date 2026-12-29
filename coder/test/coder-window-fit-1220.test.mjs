// THE MESSAGE BOX WHOLE IN A SMALL WINDOW (2026-12-20, found live: in a small window the new-chat screen showed the "Connect your
// GitHub account" card, then the message box cut off at the bottom with its send button half hidden). The page keeps the box
// whole: centred while it fits, from the top when it doesn't, the box pinned at the bottom while what is above it scrolls
// (coder.css "THE NEW-CHAT SCREEN IN A SHORT WINDOW").
//   WF-1 the CSS
//   WF-2 in a browser, at the app's default and least size and in small browser windows, light and dark: the message box's
//        bottom and its send button are inside the page; the title can be scrolled to; the send button is the thing under its
//        own centre (nothing covers it). FIT_SHOTS=<folder> keeps a screenshot of each.
// No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const WS = require("../desktop/window-state.js");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const SHOTS = process.env.FIT_SHOTS || "";

// (2026-12-24: the box is always at the bottom and the middle scrolls by itself; pinned only in a very short window.)
test("WF-1 the CSS: the middle takes the free height and scrolls, the box and its row never shrink, a very short window pins the box at the bottom", () => {
  assert.match(CSS, /#gfApp \.cd-center\.cd-nl \{ justify-content: flex-start;/);
  assert.match(CSS, /#gfApp \.cd-nl-mid \{ flex: 1 1 0; min-height: 0;[^}]*justify-content: safe center;[^}]*overflow-y: auto/);
  assert.match(CSS, /#gfApp \.cd-nl > \.cd-nl-form, #gfApp \.cd-nl > \.cd-nl-row \{ flex-shrink: 0; \}/);
  const short = CSS.slice(CSS.indexOf("THE NEW-CHAT SCREEN IN A SHORT WINDOW"));
  assert.match(short, /#gfApp \.cd-nl > \.cd-nl-form \{ position: sticky; bottom: 0; z-index: 2; box-shadow: 0 0 0 12px #fbfbfb/);
  assert.match(short, /#gfApp \.cd-nl-form textarea \{ min-height: 40px; margin-bottom: 0; \}/);
  assert.ok(DARK.includes(".cd-nl > .cd-nl-form"), "the dark sheet has the band in the dark page's colour");
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const DESK = "window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '0123456789abcdef0123456789abcdef', platform: 'linux', signedIn: true }), recent: async () => [], clone: async () => ({ path: '/x' }), choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) } };";

/** The page in a window of this size. */
async function page(browser, width, height, dark, cloud) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: "block" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  await ctx.addInitScript(DESK);
  if (cloud) await ctx.addInitScript(() => { try { localStorage.setItem("gf_runs_on", '{"coder":"cloud"}'); } catch (e) {} });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github") return j({ ok: true, connected: false });
      if (u.pathname === "/api/coder/projects") return j({ projects: [], cloud: true });
      if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
      return j({});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdNlForm", { timeout: 15000 });
  await p.waitForSelector(cloud ? "#cdNlGhCard" : "#cdNlOpenFolder", { timeout: 10000 });
  await p.waitForTimeout(200);
  return { p, ctx, errors };
}
const look = (p) => p.evaluate(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const form = document.getElementById("cdNlForm"), send = form.querySelector(".cd-send"), sc = document.querySelector(".cd-center.cd-nl");
  const s = box(send), hit = document.elementFromPoint((s.left + s.right) / 2, (s.top + s.bottom) / 2);
  const out = { H: innerHeight, W: innerWidth, form: box(form), send: s, sendHit: !!hit && send.contains(hit) };
  sc.scrollTop = 0; document.querySelector(".cd-nl-mid").scrollTop = 0;
  out.titleTop = box(document.querySelector(".cd-nl-ptitle")).top - box(sc).top;
  return out;
});

test("WF-2 at the app's default and least size, and in small windows: the message box and its send button are whole", skip, async () => {
  const browser = await chromium.launch();
  try {
    const sizes = [["default", WS.DEFAULT_W, WS.DEFAULT_H], ["least", WS.MIN_W, WS.MIN_H], ["small", 420, 368], ["short", 420, 288], ["smallest", 384, 208], ["wide and short", 900, 208]];
    for (const cloud of [false, true]) for (const dark of [false, true]) for (const [name, w, h] of sizes) {
      const label = name + " " + w + "x" + h + (dark ? " dark" : "") + (cloud ? " cloud" : "");
      const { p, ctx, errors } = await page(browser, w, h, dark, cloud);
      const m = await look(p);
      assert.ok(m.form.top >= 0 && m.form.bottom <= m.H, label + ": the box is inside the page (" + m.form.top + ".." + m.form.bottom + " of " + m.H + ")");
      assert.ok(m.send.top >= 0 && m.send.bottom <= m.H && m.send.right <= m.W, label + ": the send button is inside the page");
      assert.equal(m.sendHit, true, label + ": nothing covers the send button");
      assert.ok(m.titleTop >= 0, label + ": the title can be scrolled to (never above the top)");
      assert.deepEqual(errors, []);
      if (SHOTS) await p.screenshot({ path: join(SHOTS, "page-" + name.replace(/ /g, "-") + (dark ? "-dark" : "") + (cloud ? "-cloud" : "") + ".png") });
      await ctx.close();
    }
  } finally { await browser.close(); }
});
