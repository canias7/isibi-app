// THE MEMORY ITEM'S ICON IS A BRAIN (owner, 2026-12-16: "change the logo of the memory tab for a brain").
// The left sidebar's Memory item drew a book; it now draws a line brain in the same style as New chat, Pages, Schedule
// and Plugins (inline SVG, 18x18, 24 viewBox, currentColor, stroke 2). Only the sidebar uses SIDE_ICON.memory.
//  BR1: the source. BR2: the page, in a real browser, light and dark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const PUB = new URL("../public/", import.meta.url).pathname;
const SRC = readFileSync(path.join(PUB, "coder.js"), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const BRAIN = 'M12 5a3 3 0 1 0-5.997.125';

test("BR1 SIDE_ICON.memory is the brain, in the sidebar icons' style; the old book is gone", () => {
  const m = SRC.match(/\n\s*memory: '(<svg[^']*<\/svg>)',/);
  assert.ok(m, "SIDE_ICON.memory is in coder.js");
  const svg = m[1];
  assert.ok(svg.includes(BRAIN), "the brain's left half");
  assert.ok(svg.includes('M12 5a3 3 0 1 1 5.997.125'), "the brain's right half");
  for (const a of ['width="18"', 'height="18"', 'viewBox="0 0 24 24"', 'fill="none"', 'stroke="currentColor"', 'stroke-width="2"', 'stroke-linecap="round"', 'stroke-linejoin="round"', 'aria-hidden="true"']) assert.ok(svg.includes(a), a);
  assert.ok(!SRC.includes('M6.5 2H20v20H6.5'), "the book icon is not used any more");
  assert.match(SRC, /id="cdSideMemory"[^\n]*SIDE_ICON\.memory \+ 'Memory<\/button>'/);
});

test("BR2 the page: the Memory item draws the brain, the same size and colour as Pages, light and dark", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = () => ({ id: "c1", title: "Notes", repo: "isibi/app", base: "main", branch: "fix/notes", status: "idle", mode: "default", turn: 1, at });
  const api = (m, p) => ({ "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project()] }, "GET /api/coder/settings": { prefs: {} } }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const browser = await chromium.launch();
  try {
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" });
      if (theme === "dark") await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch {} });
      const page = await ctx.newPage();
      await page.route(ORIGIN + "/**", async (route) => {
        const u = new URL(route.request().url());
        if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
        if (u.pathname.startsWith("/api/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname)) });
        const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
        if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
      });
      await page.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
      await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#cdSideMemory svg", { timeout: 15000 });
      const look = (sel) => page.locator(sel + " svg").evaluate((s) => { const r = s.getBoundingClientRect(), cs = getComputedStyle(s); return { w: r.width, h: r.height, color: cs.color, d: [...s.querySelectorAll("path")].map((p) => p.getAttribute("d")).join(" ") }; });
      const mem = await look("#cdSideMemory"), pages = await look("#cdSidePages");
      assert.ok(mem.d.includes(BRAIN), theme + ": the brain is drawn");
      assert.equal(mem.w, pages.w, theme + ": same width as Pages");
      assert.equal(mem.h, pages.h, theme + ": same height as Pages");
      assert.equal(mem.color, pages.color, theme + ": same colour as Pages");
      assert.equal(await page.locator("#cdSideMemory").innerText(), "Memory");
      await ctx.close();
    }
  } finally { await browser.close(); }
});
